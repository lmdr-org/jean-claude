import { createHash, timingSafeEqual } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { ErreurSuivi } from '@jc/shared/ecriture.ts';
import { ErreurDite, langueDe, messageDe } from '@jc/shared/langue.ts';
import { COLONNES, type Colonne, type EtatCase } from '@jc/shared/suivi.ts';
import type { ButLancement, Reglages, Sante } from '@jc/shared/types.ts';
import { encoderChemin, rattacher } from './claude.ts';
import { court } from './config.ts';
import { contexteSession } from './contexte.ts';
import type { Ecrivain } from './ecrivain.ts';
import type { Etat } from './etat.ts';
import { lireMarche } from './marche.ts';
import { traiterMcp } from './mcp.ts';
import { auteurInterface, lancerDepuis, preparer } from './lanceur.ts';
import { dans } from './outils.ts';
import { ErreurLancement } from './sessions.ts';
import { creerTerminaux } from './terminal.ts';

/**
 * - `/api/*` : l'API de l'interface, avec le jeton (`Authorization: Bearer …`).
 * - `/mcp` et `/local/*` : le serveur MCP et le hook de démarrage, pour les sessions de ce
 *   node seulement (boucle locale, sans `Origin`), sans jeton.
 * - le reste : l'interface, une page statique sans données.
 */

const TYPES: Record<string, string> = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.json': 'application/json; charset=utf-8',
	'.svg': 'image/svg+xml',
	'.png': 'image/png',
	'.ico': 'image/x-icon',
	'.webmanifest': 'application/manifest+json',
	'.woff2': 'font/woff2',
	'.txt': 'text/plain; charset=utf-8'
};

const ENTETES = {
	'X-Content-Type-Options': 'nosniff',
	'Referrer-Policy': 'no-referrer',
	'X-Frame-Options': 'DENY'
};

const BOUCLE = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

function empreinte(s: string): Buffer {
	return createHash('sha256').update(s).digest();
}

class ErreurHttp extends ErreurDite {
	readonly statut: number;
	constructor(statut: number, fr: string, en: string) {
		super(fr, en);
		this.statut = statut;
	}
}

const refusee = () => new ErreurHttp(405, 'méthode refusée', 'method not allowed');
const routeInconnue = () => new ErreurHttp(404, 'route inconnue', 'unknown route');
const projetInconnu = () => new ErreurHttp(404, 'projet inconnu', 'unknown project');
const introuvable = () => new ErreurHttp(404, 'introuvable', 'not found');

function json(res: ServerResponse, statut: number, corps: unknown): void {
	res.writeHead(statut, {
		...ENTETES,
		'Content-Type': TYPES['.json'],
		'Cache-Control': 'no-store'
	});
	res.end(JSON.stringify(corps));
}

function texte(
	res: ServerResponse,
	statut: number,
	corps: string,
	type = 'text/plain; charset=utf-8'
): void {
	res.writeHead(statut, { ...ENTETES, 'Content-Type': type, 'Cache-Control': 'no-store' });
	res.end(corps);
}

async function lireCorps(req: IncomingMessage, max: number): Promise<string> {
	const morceaux: Buffer[] = [];
	let taille = 0;
	for await (const m of req) {
		taille += (m as Buffer).length;
		if (taille > max) throw new ErreurHttp(413, 'requête trop grosse', 'request too large');
		morceaux.push(m as Buffer);
	}
	return Buffer.concat(morceaux).toString('utf8');
}

async function lireJson(req: IncomingMessage, max = 64 * 1024): Promise<Record<string, unknown>> {
	const brut = await lireCorps(req, max);
	if (!brut.trim()) return {};
	try {
		const v = JSON.parse(brut) as unknown;
		if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
	} catch {
		// plus bas
	}
	throw new ErreurHttp(400, 'JSON attendu', 'JSON expected');
}

const chaine = (x: unknown) => (typeof x === 'string' ? x : undefined);
const but = (x: unknown): ButLancement => (x === 'marche' || x === 'amorcer' ? x : 'mener');

export function creerServeur(
	etat: Etat,
	ecrivain: Ecrivain,
	jeton: string,
	version: string
): Server {
	const attendu = empreinte(jeton);
	const autorise = (req: IncomingMessage) => {
		const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? '');
		return !!m && timingSafeEqual(empreinte(m[1]), attendu);
	};
	const auteur = () => auteurInterface(etat.registre.langue);
	/** L'interface dit dans quelle langue on la lit ; sans elle, celle des suivis. */
	const langueLue = (req: IncomingMessage) =>
		langueDe(req.headers['accept-language']) ?? etat.registre.langue;

	/** Une session de ce node : la boucle locale, pas de navigateur (pas d'`Origin`), le bon hôte. */
	function local(req: IncomingMessage): void {
		const port = (req.socket.localPort ?? 0).toString();
		const hote = req.headers.host ?? '';
		const bonHote =
			hote === `127.0.0.1:${port}` || hote === `localhost:${port}` || hote === `[::1]:${port}`;
		if (!BOUCLE.has(req.socket.remoteAddress ?? '') || req.headers.origin || !bonHote) {
			throw new ErreurHttp(
				403,
				'réservé aux sessions de ce node',
				'only for sessions on this machine'
			);
		}
	}

	async function routesLocales(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
		local(req);
		if (url.pathname === '/mcp') {
			if (req.method !== 'POST') {
				res.writeHead(405, { Allow: 'POST' });
				return void res.end('POST avec un message JSON-RPC.\n');
			}
			let message: unknown;
			try {
				message = JSON.parse(await lireCorps(req, 1024 * 1024));
			} catch (e) {
				if (e instanceof ErreurHttp) throw e;
				return json(res, 400, {
					jsonrpc: '2.0',
					id: null,
					error: { code: -32700, message: 'JSON illisible' }
				});
			}
			const client = req.headers['user-agent'] ?? '';
			const r = await traiterMcp(etat, ecrivain, version, client, message);
			if (!r) {
				res.writeHead(202);
				return void res.end();
			}
			return json(res, r.statut, r.corps);
		}
		if (url.pathname === '/local/contexte') {
			// Le JSON que Claude Code passe au hook SessionStart : `cwd`, `session_id`, `source`… ; le plugin
			// d'OpenCode, lui, met le dossier dans l'adresse.
			const entree =
				req.method === 'POST'
					? await lireJson(req).catch(() => ({}) as Record<string, unknown>)
					: { cwd: url.searchParams.get('cwd') };
			const cwd = chaine(entree.cwd);
			if (!cwd) return texte(res, 200, '');
			const cibles = etat.projets.map((p) => ({
				id: p.id,
				chemins: [
					p.dossier,
					...p.depots.flatMap((d) => d.checkouts.map((c) => c.chemin)),
					...(etat.registre.projets.get(p.id)?.anciensChemins ?? [])
				]
			}));
			const id = rattacher(encoderChemin(cwd.replace(/\/+$/, '')), cibles);
			const p = id ? etat.projet(id, []) : null;
			return texte(res, 200, p ? contexteSession(p, etat.registre) : '');
		}
		throw routeInconnue();
	}

	/** Le tableau : lire la marche à suivre d'une action, la déplacer, l'annuler, changer son lien. */
	async function surAction(
		req: IncomingMessage,
		res: ServerResponse,
		url: URL,
		id: string,
		action: string,
		geste: string
	): Promise<void> {
		if (geste === 'marche') {
			if (req.method !== 'GET') throw refusee();
			const p = etat.parId.get(id)!;
			const c = p.suivi?.cases.find((x) => x.id === action);
			if (!c)
				throw new ErreurHttp(
					404,
					`aucune action ^${action} dans ce suivi`,
					`no action ^${action} in this tracking file`
				);
			const essai = url.searchParams.get('ancre');
			return json(res, 200, await lireMarche(etat.contexteMarche, p, c, essai));
		}
		if (req.method !== 'POST') throw refusee();
		const b = await lireJson(req);
		if (geste === 'deplacer') {
			const vers = chaine(b.vers) as Colonne;
			if (!COLONNES.includes(vers))
				throw new ErreurHttp(400, `étape inconnue « ${vers} »`, `unknown stage "${vers}"`);
			const preuve = chaine(b.preuve) ?? null;
			const annulation = await ecrivain.deplacer(id, action, vers, preuve, auteur());
			return json(res, 200, { annulation });
		}
		if (geste === 'annuler') {
			await ecrivain.annuler(id, action, chaine(b.annulation) ?? '', auteur());
			return json(res, 200, { ok: true });
		}
		await ecrivain.lier(id, action, chaine(b.lien) ?? null, auteur());
		json(res, 200, { ok: true });
	}

	async function ecritures(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
		const m =
			/^\/api\/projets\/([a-z0-9-]+)\/suivi(?:\/(actions|etat|noter)(?:\/([a-z0-9]{3,12})(?:\/(deplacer|annuler|lien|marche))?)?)?$/.exec(
				url.pathname
			);
		if (!m) return false;
		const [, id, quoi, action, geste] = m;
		if (!etat.parId.has(id)) throw projetInconnu();

		if (!quoi && req.method === 'GET') {
			const p = etat.parId.get(id)!;
			const t = await readFile(p.fichierSuivi, 'utf8').catch(() => null);
			if (t === null) throw new ErreurHttp(404, 'pas encore de suivi', 'no tracking file yet');
			texte(res, 200, t, 'text/markdown; charset=utf-8');
			return true;
		}
		if (geste) {
			if (quoi !== 'actions') throw routeInconnue();
			await surAction(req, res, url, id, action, geste);
			return true;
		}
		if (quoi === 'actions' && !action && req.method === 'POST') {
			const b = await lireJson(req);
			const nouvel = await ecrivain.ajouter(
				id,
				{
					texte: chaine(b.texte) ?? '',
					section: chaine(b.section),
					qui: Array.isArray(b.qui) ? b.qui.filter((q): q is string => typeof q === 'string') : [],
					drapeaux: b.bloquant === true ? ['bloquant'] : [],
					branche: chaine(b.branche),
					lien: chaine(b.lien)
				},
				auteur()
			);
			json(res, 201, { id: nouvel });
			return true;
		}
		if (quoi === 'actions' && action && req.method === 'POST') {
			const b = await lireJson(req);
			const e = (chaine(b.etat) ?? 'fait') as EtatCase;
			if (!['fait', 'a-verifier', 'ouvert'].includes(e))
				throw new ErreurHttp(400, `état inconnu « ${e} »`, `unknown state "${e}"`);
			await ecrivain.cocher(id, action, e, chaine(b.preuve) ?? null, auteur());
			json(res, 200, { ok: true });
			return true;
		}
		if (quoi === 'actions' && action && req.method === 'DELETE') {
			await ecrivain.retirer(
				id,
				action,
				url.searchParams.get('raison') ||
					(etat.registre.langue === 'en' ? 'from the interface' : 'depuis l’interface'),
				auteur()
			);
			json(res, 200, { ok: true });
			return true;
		}
		if (quoi === 'etat' && req.method === 'POST') {
			const b = await lireJson(req);
			await ecrivain.changerEtat(id, { etat: chaine(b.etat), resume: chaine(b.resume) }, auteur());
			json(res, 200, { ok: true });
			return true;
		}
		if (quoi === 'noter' && req.method === 'POST') {
			const b = await lireJson(req);
			await ecrivain.noter(id, chaine(b.texte) ?? '', auteur());
			json(res, 200, { ok: true });
			return true;
		}
		throw refusee();
	}

	async function api(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
		const chemin = url.pathname;
		if (chemin === '/api/sante') {
			const s: Sante = {
				ok: true,
				version,
				passage: etat.passage,
				duree: etat.duree,
				projets: etat.projets.length
			};
			return json(res, 200, s);
		}
		if (!autorise(req))
			throw new ErreurHttp(401, 'jeton manquant ou faux', 'missing or wrong token');

		if (req.method === 'GET' && chemin === '/api/reglages') {
			const { humains, nom, gestes, langue } = etat.registre;
			const r: Reglages = {
				humains,
				nom,
				gestes,
				langue,
				suivi: court(etat.config.suivi),
				sessions: etat.config.sessions && etat.agents.presents.length > 0,
				agents: etat.agents.noms
			};
			return json(res, 200, r);
		}

		if (req.method === 'POST' && chemin === '/api/rafraichir') {
			await etat.rafraichir();
			return json(res, 200, {
				passage: etat.passage,
				duree: etat.duree,
				erreur: etat.erreur?.[langueLue(req)] ?? null
			});
		}
		if (await ecritures(req, res, url)) return;

		// Les sessions : préparer, lancer, arrêter — sauf si le hub ne tient que le suivi.
		if (
			!etat.config.sessions &&
			(chemin.endsWith('/lancement') ||
				(chemin.startsWith('/api/sessions') && req.method !== 'GET'))
		) {
			throw new ErreurHttp(
				403,
				'ce hub ne lance pas de session (JC_SESSIONS=0)',
				'this hub does not start sessions (JC_SESSIONS=0)'
			);
		}
		const lancement = /^\/api\/projets\/([a-z0-9-]+)\/lancement$/.exec(chemin);
		if (lancement && req.method === 'GET') {
			return json(
				res,
				200,
				await preparer(
					etat,
					lancement[1],
					url.searchParams.get('action'),
					but(url.searchParams.get('but')),
					url.searchParams.get('agent')
				)
			);
		}
		if (chemin === '/api/sessions' && req.method === 'POST') {
			const b = await lireJson(req);
			const r = await lancerDepuis(etat, ecrivain, {
				projet: chaine(b.projet) ?? '',
				action: chaine(b.action) ?? null,
				but: but(b.but),
				agent: chaine(b.agent),
				mode: chaine(b.mode),
				modele: chaine(b.modele),
				consigne: chaine(b.consigne)
			});
			return json(res, 201, r);
		}
		const surSession = /^\/api\/sessions\/(\w{6,60})\/(arreter|permission)$/.exec(chemin);
		if (surSession && req.method === 'POST') {
			const [, jobId, geste] = surSession;
			const agent = etat.agents.de(jobId);
			if (!agent) throw new ErreurHttp(404, 'session inconnue', 'unknown session');
			if (geste === 'arreter') await agent.arreter(jobId);
			else {
				const b = await lireJson(req);
				if (!agent.repondre)
					throw new ErreurHttp(
						409,
						`${agent.nom} n'accepte cette réponse que dans son terminal`,
						`${agent.nom} only takes this answer in its terminal`
					);
				await agent.repondre(jobId, chaine(b.id) ?? '', b.accorder === true ? 'once' : 'reject');
			}
			return json(res, 200, { ok: true });
		}
		if (req.method !== 'GET') throw refusee();

		if (chemin === '/api/projets') {
			const sessions = await etat.sessions();
			return json(res, 200, {
				passage: etat.passage,
				erreur: etat.erreur?.[langueLue(req)] ?? null,
				projets: etat.resumes(sessions)
			});
		}
		const m = /^\/api\/projets\/([a-z0-9-]+)$/.exec(chemin);
		if (m) {
			const p = etat.projet(m[1], await etat.sessions());
			if (!p) throw projetInconnu();
			return json(res, 200, p);
		}
		if (chemin === '/api/sessions') return json(res, 200, await etat.sessions());
		if (chemin === '/api/actions') {
			const g = url.searchParams.get('geste');
			return json(
				res,
				200,
				etat.actions({
					geste: g === null ? undefined : g === '1',
					bloquant: url.searchParams.get('bloquant') === '1' ? true : undefined,
					archives: url.searchParams.get('archives') === '1'
				})
			);
		}
		if (chemin === '/api/tableau') return json(res, 200, await etat.tableau());
		if (chemin === '/api/orphelins') return json(res, 200, etat.orphelins);
		if (chemin === '/api/journal') return json(res, 200, etat.journal());
		if (chemin === '/api/fichier') {
			const f = url.searchParams.get('chemin') ?? '';
			// Seulement ce que le passage a indexé : jamais un chemin arbitraire.
			if (!etat.fichiers.has(f)) throw new ErreurHttp(404, 'fichier inconnu', 'unknown file');
			return texte(res, 200, await readFile(f, 'utf8'), 'text/markdown; charset=utf-8');
		}
		throw routeInconnue();
	}

	async function statique(res: ServerResponse, url: URL): Promise<void> {
		const racine = etat.config.app;
		let fichier = normalize(join(racine, decodeURIComponent(url.pathname)));
		if (!dans(fichier, racine)) throw introuvable();
		let s = await stat(fichier).catch(() => null);
		if (!s?.isFile()) {
			// Une route de l'application : la page d'entrée, et le routeur fait le reste.
			if (extname(fichier) && !url.pathname.endsWith('.html')) throw introuvable();
			fichier = join(racine, 'index.html');
			s = await stat(fichier).catch(() => null);
			if (!s)
				throw new ErreurHttp(
					503,
					'interface pas encore construite : pnpm build',
					'the interface is not built yet: pnpm build'
				);
		}
		const immuable = url.pathname.startsWith('/_app/immutable/');
		res.writeHead(200, {
			...ENTETES,
			'Content-Type': TYPES[extname(fichier)] ?? 'application/octet-stream',
			'Content-Length': s.size,
			'Cache-Control': immuable ? 'public, max-age=31536000, immutable' : 'no-cache'
		});
		res.end(await readFile(fichier));
	}

	const serveur = createServer(async (req, res) => {
		try {
			const url = new URL(req.url ?? '/', 'http://jc');
			if (url.pathname.startsWith('/api/')) await api(req, res, url);
			else if (url.pathname === '/mcp' || url.pathname.startsWith('/local/'))
				await routesLocales(req, res, url);
			else if (req.method === 'GET' || req.method === 'HEAD') await statique(res, url);
			else throw refusee();
		} catch (e) {
			const statut =
				e instanceof ErreurHttp || e instanceof ErreurLancement
					? e.statut
					: e instanceof ErreurSuivi
						? 400
						: 500;
			if (statut === 500) console.error(req.method, req.url, e);
			const langue = langueLue(req);
			if (!res.headersSent) json(res, statut, { erreur: messageDe(e, langue) });
			else res.end();
		}
	});

	// Le terminal d'une session d'arrière-plan : une WebSocket, le jeton en sous-protocole.
	const terminaux = creerTerminaux({
		agents: etat.agents,
		jetonValide: (candidat) => timingSafeEqual(empreinte(candidat), attendu)
	});
	serveur.on('upgrade', (req, socket, tete) =>
		etat.config.sessions
			? terminaux(req, socket, tete)
			: void socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
	);
	return serveur;
}
