import {
	consigneDAmorcage,
	consigneDeDepart,
	consigneDeMarche,
	nomDAmorcage,
	nomDeMarche,
	nomDeSession
} from '@jc/shared/consignes.ts';
import { genreDe, lireEtatAu, lireTitre } from '@jc/shared/documents.ts';
import {
	ajouterAction,
	assurerIds,
	aujourdhui,
	cocherAction,
	deplacerAction,
	ErreurSuivi,
	lierAction,
	modifierEntete,
	noter,
	nouveauSuivi,
	placeAction,
	remettreAction,
	retirerAction,
	verifierSuivi,
	type Place
} from '@jc/shared/ecriture.ts';
import { humain, type Humain } from '@jc/shared/humain.ts';
import { messageDe, type Langue } from '@jc/shared/langue.ts';
import { TITRES } from '@jc/shared/rubriques.ts';
import {
	COLONNES,
	extraireCases,
	type Case,
	type Colonne,
	type EtatCase
} from '@jc/shared/suivi.ts';
import {
	ancre,
	decouperLien,
	lireTitres,
	sectionDeMarche,
	sommaire,
	trouverTitre
} from '@jc/shared/titres.ts';
import type {
	Action,
	ButLancement,
	Checkout,
	Document,
	DossierClaude,
	IdAgent,
	Lancement,
	Marche,
	Projet,
	SessionVive,
	Transcript
} from '@jc/shared/types.ts';
import {
	appliquerSuivi,
	mainCourante,
	resumer,
	trier,
	versAction,
	voieDe
} from '@jc/shared/vues.ts';
import { PROJETS_EN, SESSIONS_EN } from './donnees.en.ts';
import { PROJETS, SESSIONS, type ProjetInvente } from './donnees.ts';
import { textesDe, type TextesDemo } from './textes.ts';

/**
 * Le hub de la démonstration : il répond aux mêmes routes que le vrai, depuis la mémoire de l'onglet.
 * Les suivis inventés y sont de vrais suivis, lus et écrits par la grammaire de `shared/`. Les sessions,
 * elles, sont jouées : aucun modèle ne répond. Recharger la page recommence tout. En anglais, ce sont les
 * mêmes projets, et leurs suivis sont écrits en anglais (`langue: en`).
 */

const MINUTE = 60_000;
const HEURE = 60 * MINUTE;
const JOUR = 24 * HEURE;
const MAISON = '/home/alice';

/** Ce qui vient de se passer, pour l'interface : relire, et cocher la visite. */
export type Evenement = 'marche' | 'deplacement' | 'session' | 'change';

class ErreurDemo extends Error {
	readonly statut: number;
	constructor(statut: number, message: string) {
		super(message);
		this.statut = statut;
	}
}

interface Fichier {
	texte: string;
	modifie: number;
}

/** Une session jouée : ce que son terminal a montré, et ce qu'elle fera encore. */
interface Jouee {
	session: SessionVive;
	ecran: string[];
	saisie: string;
	liaisons: Set<(texte: string) => void>;
	minuteries: Set<ReturnType<typeof setTimeout>>;
}

/** Des identifiants qui se ressemblent d'une démonstration à l'autre : pas besoin de vrai hasard. */
function empreinte(texte: string, longueur: number): string {
	let h = 0x811c9dc5;
	let sortie = '';
	for (let tour = 0; sortie.length < longueur; tour++) {
		for (const c of `${tour}${texte}`) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193);
		sortie += (h >>> 0).toString(16).padStart(8, '0');
	}
	return sortie.slice(0, longueur);
}

/** Les deux agents, comme si les deux étaient installés ; aucun modèle ne répond pour de vrai. */
const AGENTS = {
	claude: {
		id: 'claude',
		nom: 'Claude Code',
		modes: ['auto', 'plan', 'default', 'acceptEdits'],
		mode: 'auto',
		modeles: ['fable', 'opus', 'sonnet', 'haiku']
	},
	opencode: {
		id: 'opencode',
		nom: 'OpenCode',
		modes: ['plan', 'ask', 'build'],
		mode: 'ask',
		modeles: ['llama.cpp/qwen-local', 'ollama/gemma', 'anthropic/claude-sonnet-5-6']
	}
} as const;

const agentDe = (x: unknown): IdAgent => (x === 'opencode' ? x : 'claude');
const but = (x: unknown): ButLancement => (x === 'marche' || x === 'amorcer' ? x : 'mener');
const texte = (x: unknown): string | null => (typeof x === 'string' && x.trim() ? x : null);

export class HubDemo {
	readonly humain: Humain;
	private readonly dit: TextesDemo;
	private readonly debut: number;
	/** Le temps d'un pas de session, en millisecondes. */
	private readonly rythme: number;
	private readonly fichiers = new Map<string, Fichier>();
	private readonly projets = new Map<string, Projet>();
	private readonly jouees = new Map<string, Jouee>();
	private readonly deplacements = new Map<
		string,
		{ projet: string; action: string; avant: Place; apres: string }
	>();
	private readonly abonnes = new Set<(e: Evenement) => void>();
	private passage: number;

	constructor({ rythme = 3500, maintenant = Date.now(), langue = 'fr' as Langue } = {}) {
		this.humain = humain({ humains: ['alice'], langue });
		this.dit = textesDe(langue);
		const [projets, sessions] = langue === 'en' ? [PROJETS_EN, SESSIONS_EN] : [PROJETS, SESSIONS];
		this.rythme = rythme;
		this.debut = maintenant;
		this.passage = maintenant;
		for (const p of projets) this.projets.set(p.id, this.construire(p));
		for (const s of sessions) {
			const cwd = this.dossierDe(this.projets.get(s.projet)!, null);
			const jouee = this.ouvrir(s.projet, s.nom, cwd, s.depuis, s.agent);
			Object.assign(jouee.session, {
				statut: s.statut,
				etatAgent: s.etat,
				depuis: maintenant - s.depuis * MINUTE,
				dernierMessage: s.message
			});
			this.dire(jouee, s.message);
			if (!s.commande) continue;
			jouee.session.permission = { id: 'per_1', outil: 'bash', detail: s.commande };
			this.montrer(jouee, `$ ${s.commande}\n${this.dit.permission}`);
		}
	}

	/** Prévenu à chaque changement ; rend de quoi se désabonner. */
	abonner(f: (e: Evenement) => void): () => void {
		this.abonnes.add(f);
		return () => this.abonnes.delete(f);
	}

	private prevenir(e: Evenement): void {
		for (const f of this.abonnes) f(e);
	}

	/** Le point d'entrée : une requête de l'interface, une réponse comme celle du hub. */
	async repondre(chemin: string, init: RequestInit = {}): Promise<Response> {
		const url = new URL(chemin, 'http://demonstration');
		const methode = init.method ?? 'GET';
		const corps =
			typeof init.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};
		try {
			const r = this.router(methode, url, corps);
			if (typeof r === 'string') {
				return new Response(r, { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
			}
			return Response.json(r);
		} catch (e) {
			const statut = e instanceof ErreurDemo ? e.statut : e instanceof ErreurSuivi ? 400 : 500;
			if (statut === 500) console.error(e);
			return Response.json({ erreur: messageDe(e, this.humain.langue) }, { status: statut });
		}
	}

	private router(methode: string, url: URL, b: Record<string, unknown>): unknown {
		const chemin = url.pathname;
		const q = url.searchParams;
		const lire = methode === 'GET';
		if (chemin === '/api/sante') {
			return {
				ok: true,
				version: this.dit.version,
				passage: this.passage,
				duree: 1,
				projets: this.projets.size
			};
		}
		if (chemin === '/api/reglages') {
			const agents = Object.values(AGENTS).map(({ id, nom }) => ({ id, nom }));
			return { ...this.humain, suivi: `~/${this.dit.suivi}`, sessions: true, agents };
		}
		if (chemin === '/api/rafraichir') {
			this.passage = Date.now();
			return { passage: this.passage, duree: 1, erreur: null };
		}
		const tous = [...this.projets.values()];
		if (lire && chemin === '/api/projets') {
			return {
				passage: this.passage,
				erreur: null,
				projets: tous.map((p) => resumer(p, this.sessions))
			};
		}
		if (lire && chemin === '/api/tableau') {
			return tous
				.filter((p) => p.suivi && !p.archive)
				.map((p) => voieDe(p, this.humain.humains, (c) => this.marche(p, c).sorte === 'section'));
		}
		if (lire && chemin === '/api/sessions') return this.sessions;
		if (lire && chemin === '/api/journal') return mainCourante(tous);
		if (lire && chemin === '/api/orphelins') return this.orphelins();
		if (lire && chemin === '/api/actions') {
			const actions = tous.filter((p) => !p.archive).flatMap((p) => p.actions);
			return trier(actions.filter((a) => q.get('bloquant') !== '1' || a.bloquant));
		}
		if (lire && chemin === '/api/fichier') {
			const f = this.fichiers.get(q.get('chemin') ?? '');
			if (!f) throw new ErreurDemo(404, this.dit.erreurs.fichier);
			return f.texte;
		}
		if (chemin === '/api/sessions' && methode === 'POST') return this.lancer(b);

		const surSession = /^\/api\/sessions\/(\w+)\/(arreter|permission)$/.exec(chemin);
		if (surSession && methode === 'POST') {
			const [, job, geste] = surSession;
			if (geste === 'arreter') this.arreter(job);
			else this.permettre(job, b.accorder === true);
			return { ok: true };
		}
		const m = /^\/api\/projets\/([a-z0-9-]+)(?:\/(.+))?$/.exec(chemin);
		if (!m) throw new ErreurDemo(404, this.dit.erreurs.route);
		const p = this.projets.get(m[1]);
		if (!p) throw new ErreurDemo(404, this.dit.erreurs.projet);
		if (!m[2] && lire) {
			const siennes = this.sessions.filter((s) => s.projet === p.id);
			return {
				...p,
				sessions: siennes,
				compteurs: { ...p.compteurs, sessionsVives: siennes.length }
			};
		}
		if (m[2] === 'lancement' && lire) {
			return this.preparer(p, q.get('action'), but(q.get('but')), agentDe(q.get('agent')));
		}
		if (m[2]?.startsWith('suivi')) {
			return this.surSuivi(methode, p, m[2].split('/').slice(1), q, b);
		}
		throw new ErreurDemo(404, this.dit.erreurs.route);
	}

	/** `suivi`, `suivi/actions/…`, `suivi/etat`, `suivi/noter` : les mêmes écritures que le hub. */
	private surSuivi(
		methode: string,
		p: Projet,
		[quoi, id, geste]: string[],
		q: URLSearchParams,
		b: Record<string, unknown>
	): unknown {
		if (methode === 'GET') {
			if (!quoi) {
				const f = this.fichiers.get(p.fichierSuivi);
				if (!f) throw new ErreurDemo(404, this.dit.erreurs.sansSuivi);
				return f.texte;
			}
			if (geste !== 'marche') throw new ErreurDemo(405, this.dit.erreurs.methode);
			const r = this.marche(p, this.action(p, id), q.get('ancre'));
			if (r.sorte === 'section') this.prevenir('marche');
			return r;
		}
		const h = this.humain;
		if (quoi === 'noter') {
			this.ecrire(p, (t) => noter(t, texte(b.texte) ?? '', h));
			return { ok: true };
		}
		if (quoi === 'etat') {
			this.ecrire(p, (t) =>
				modifierEntete(
					t,
					{
						etat: texte(b.etat) ?? undefined,
						resume: typeof b.resume === 'string' ? b.resume : undefined
					},
					h.langue
				)
			);
			return { ok: true };
		}
		if (quoi !== 'actions') throw new ErreurDemo(404, this.dit.erreurs.route);
		if (!id) {
			let neuf = '';
			this.ecrire(p, (t) => {
				const r = ajouterAction(
					t,
					{
						texte: texte(b.texte) ?? '',
						section: texte(b.section) ?? undefined,
						qui: Array.isArray(b.qui) ? b.qui.filter((x) => typeof x === 'string') : [],
						drapeaux: b.bloquant === true ? ['bloquant'] : [],
						branche: texte(b.branche) ?? undefined,
						lien: texte(b.lien) ?? undefined
					},
					h
				);
				neuf = r.id;
				return r.texte;
			});
			return { id: neuf };
		}
		if (methode === 'DELETE') {
			this.ecrire(p, (t) => retirerAction(t, id));
			return { ok: true };
		}
		if (geste === 'deplacer') return { annulation: this.deplacer(p, id, b) };
		if (geste === 'annuler') {
			this.annuler(p, id, texte(b.annulation) ?? '');
			return { ok: true };
		}
		if (geste === 'lien') {
			this.ecrire(p, (t) => lierAction(t, id, texte(b.lien)));
			return { ok: true };
		}
		this.ecrire(p, (t) =>
			cocherAction(t, id, (texte(b.etat) ?? 'fait') as EtatCase, h, texte(b.preuve))
		);
		return { ok: true };
	}

	private deplacer(p: Projet, action: string, b: Record<string, unknown>): string {
		const vers = b.vers as Colonne;
		if (!COLONNES.includes(vers)) throw new ErreurDemo(400, this.dit.erreurs.etape(String(vers)));
		const cle = `${p.id}.${action}.${this.deplacements.size}`;
		this.ecrire(p, (t) => {
			const avant = placeAction(t, action);
			const neuf = deplacerAction(t, action, vers, this.humain, texte(b.preuve));
			const apres = placeAction(neuf, action).ligne;
			this.deplacements.set(cle, { projet: p.id, action, avant, apres });
			return neuf;
		});
		this.prevenir('deplacement');
		return cle;
	}

	private annuler(p: Projet, action: string, cle: string): void {
		const d = this.deplacements.get(cle);
		if (!d || d.projet !== p.id || d.action !== action) {
			throw new ErreurSuivi(
				'ce déplacement ne s’annule plus : déplace l’action à la main',
				'this move can no longer be undone: move the action by hand'
			);
		}
		this.ecrire(p, (t) => {
			if (placeAction(t, action).ligne !== d.apres) {
				throw new ErreurSuivi(
					`^${action} a changé depuis : déplace-la à la main`,
					`^${action} has changed since: move it by hand`
				);
			}
			return remettreAction(t, action, d.avant, this.humain);
		});
	}

	// Les projets et leurs fichiers.

	/** Les dates relatives : `{-3}` devient la date d'il y a trois jours. */
	private dater(t: string): string {
		return t.replace(/\{([+-]?\d+)\}/g, (_, n) =>
			aujourdhui(new Date(this.debut + Number(n) * JOUR), this.humain.langue)
		);
	}

	private construire(p: ProjetInvente): Projet {
		const dossier = `${MAISON}/${this.dit.racine}/${p.id}`;
		const touche = this.debut - p.touche * HEURE;
		const fichierSuivi = `${MAISON}/${this.dit.suivi}/${p.id}.md`;
		for (const [relatif, t] of Object.entries(p.documents ?? {})) {
			this.fichiers.set(`${dossier}/${relatif}`, { texte: this.dater(t), modifie: touche });
		}
		if (p.suivi) this.fichiers.set(fichierSuivi, { texte: this.dater(p.suivi), modifie: touche });

		const dossierClaude = `-home-alice-${this.dit.racine}-${p.id}`;
		const claude = `${MAISON}/.claude/projects/${dossierClaude}`;
		const souvenirs = (p.souvenirs ?? []).map((s) => ({
			...s,
			chemin: `${claude}/memory/${s.nom}.md`,
			modifie: touche - 3 * JOUR
		}));
		for (const s of souvenirs) {
			this.fichiers.set(s.chemin, {
				texte: `---\nname: ${s.nom}\ndescription: ${s.description}\n---\n\n${s.description}.\n`,
				modifie: s.modifie
			});
		}

		const checkout = (c: Partial<Checkout> & { branche: string }): Checkout => ({
			chemin: dossier,
			principal: false,
			genre: 'worktree',
			amont: `origin/${c.branche}`,
			avance: 0,
			retard: 0,
			modifies: 0,
			dernierCommit: null,
			...c
		});
		const commit = (sujet: string, date: number) => ({
			date,
			hash: empreinte(sujet + p.id, 7),
			sujet
		});
		const branches = p.branches ?? [];
		const checkouts = [
			checkout({
				branche: 'main',
				principal: true,
				genre: 'principal',
				modifies: p.modifies ?? 0,
				avance: p.avance ?? 0,
				dernierCommit: commit(this.dit.commit, touche)
			}),
			...branches
				.filter((b) => b.worktree)
				.map((b) =>
					checkout({
						chemin: `${dossier}/.claude/worktrees/${b.nom.split('/').pop()}`,
						branche: b.nom,
						dernierCommit: commit(b.sujet, touche - b.jours * JOUR)
					})
				)
		];
		return this.recomposer({
			id: p.id,
			nom: p.nom,
			groupe: p.groupe,
			dossier,
			archive: p.archive ?? false,
			versionne: true,
			etat: null,
			resume: null,
			aUnSuivi: false,
			suivi: null,
			derniereActivite: touche,
			compteurs: {
				documents: 0,
				actionsOuvertes: 0,
				gestes: 0,
				bloquants: 0,
				souvenirs: souvenirs.length,
				transcripts: 0,
				sessionsVives: 0,
				nonFusionnees: branches.length,
				modifies: p.modifies ?? 0,
				nonPousses: p.avance ?? 0,
				checkouts: checkouts.length
			},
			depots: [
				{
					chemin: dossier,
					origine: `git.example.org/alice/${p.id}`,
					brancheDefaut: 'main',
					checkouts,
					nonFusionnees: branches.map((b) => ({ nom: b.nom, date: touche - b.jours * JOUR }))
				}
			],
			documents: [],
			actions: [],
			souvenirs,
			transcripts: [],
			sessions: [],
			dossiersClaude: [dossierClaude],
			fichierSuivi
		});
	}

	/** Relit les fichiers d'un projet : ses documents, leurs cases, son suivi. */
	private recomposer(p: Projet): Projet {
		const documents: Document[] = [];
		const actions: Action[] = [];
		for (const [chemin, f] of this.fichiers) {
			if (!chemin.startsWith(`${p.dossier}/`)) continue;
			const relatif = chemin.slice(p.dossier.length + 1);
			const cases = extraireCases(f.texte);
			const ouvertes = cases.filter((c) => c.etat !== 'fait');
			documents.push({
				chemin,
				relatif,
				titre: lireTitre(f.texte, chemin),
				genre: genreDe(relatif, new Set()),
				etatAu: lireEtatAu(f.texte),
				modifie: f.modifie,
				taille: f.texte.length,
				ouvertes: ouvertes.length,
				faites: cases.length - ouvertes.length
			});
			actions.push(
				...ouvertes.map((c) =>
					versAction(c, 'document', chemin, relatif, f.modifie, p.id, this.humain.humains)
				)
			);
		}
		const suivi = this.fichiers.get(p.fichierSuivi) ?? null;
		const neuf = appliquerSuivi({ ...p, documents }, actions, suivi, this.humain.humains);
		const transcripts = this.transcripts(neuf);
		return {
			...neuf,
			transcripts,
			compteurs: { ...neuf.compteurs, documents: documents.length, transcripts: transcripts.length }
		};
	}

	/** Une session passée par action qu'une session a faite. */
	private transcripts(p: Projet): Transcript[] {
		const [dossierClaude] = p.dossiersClaude;
		return (p.suivi?.cases ?? [])
			.filter((c) => c.etat !== 'ouvert' && !c.qui.includes('alice'))
			.map((c, i) => {
				const sessionId = empreinte(p.id + c.id, 32);
				const modifie = (p.derniereActivite ?? this.debut) - (i * 2 + 1) * JOUR;
				return {
					agent: 'claude',
					sessionId,
					chemin: `${MAISON}/.claude/projects/${dossierClaude}/${sessionId}.jsonl`,
					debut: modifie - 40 * MINUTE,
					modifie,
					taille: 180_000 + i * 46_000,
					premierMessage: this.dit.premier(c.texte),
					dernierMessage: this.dit.dernier,
					plateforme: 'cli',
					dossierClaude
				};
			});
	}

	private orphelins(): DossierClaude[] {
		const nom = this.dit.orphelin;
		return [
			{
				nom,
				chemin: `${MAISON}/.claude/projects/${nom}`,
				souvenirs: 0,
				transcripts: 3,
				modifie: this.debut - 11 * JOUR
			}
		];
	}

	private action(p: Projet, id: string): Case {
		const c = p.suivi?.cases.find((x) => x.id === id);
		if (!c) throw new ErreurDemo(404, this.dit.erreurs.action(id));
		return c;
	}

	/** Une écriture du suivi, par le même chemin que le hub : transformer, identifier, vérifier. */
	private ecrire(p: Projet, transformer: (t: string) => string): void {
		const avant =
			this.fichiers.get(p.fichierSuivi)?.texte ??
			nouveauSuivi({ projet: p.id, nom: p.nom }, this.humain);
		let t = modifierEntete(transformer(avant), { projet: p.id }, this.humain.langue);
		t = assurerIds(t).texte;
		verifierSuivi(t, p.id);
		this.poser(p, p.fichierSuivi, t);
	}

	private poser(p: Projet, chemin: string, t: string): void {
		this.fichiers.set(chemin, { texte: t, modifie: Date.now() });
		this.projets.set(p.id, this.recomposer(this.projets.get(p.id)!));
	}

	private marche(p: Projet, c: Case, essai: string | null = null): Marche {
		const vide = { source: null, titre: null, markdown: null, suite: false, sections: [] };
		if (!c.lien) return { ...vide, lien: null, sorte: 'sans-lien' };
		if (/^https?:/.test(c.lien)) return { ...vide, lien: c.lien, sorte: 'url' };
		const { chemin: relatif, voulue } = decouperLien(c.lien);
		const chemin = `${p.dossier}/${relatif}`;
		const f = this.fichiers.get(chemin);
		if (!f) return { ...vide, lien: c.lien, sorte: 'perdu' };
		const source = { chemin, relatif, branche: null, modifie: f.modifie, ouvrable: true };
		const lignes = f.texte.split('\n');
		const titres = lireTitres(lignes);
		const a = essai ?? voulue;
		const titre = a ? trouverTitre(titres, a) : null;
		return titre
			? { lien: c.lien, sorte: 'section', source, sections: [], ...sectionDeMarche(lignes, titre) }
			: { ...vide, lien: c.lien, sorte: 'runbook', source, sections: sommaire(titres) };
	}

	// Les sessions, jouées.

	private get sessions(): SessionVive[] {
		return [...this.jouees.values()].map((j) => ({ ...j.session }));
	}

	/** Le worktree de la branche d'une action, sinon le dossier du projet. */
	private dossierDe(p: Projet, branche: string | null): string {
		const w = branche && p.depots[0]?.checkouts.find((c) => c.branche === branche);
		return w ? w.chemin : p.dossier;
	}

	private preparer(
		p: Projet,
		id: string | null,
		but: ButLancement,
		idAgent: IdAgent = 'claude'
	): Lancement {
		const agent = AGENTS[idAgent];
		const c = id ? this.action(p, id) : null;
		const court = (chemin: string) => chemin.replace(MAISON, '~');
		const dossier = this.dossierDe(p, c?.branche ?? null);
		const pour = { id: p.id, nom: p.nom, fichierSuivi: court(p.fichierSuivi) };
		const aLancer = c && {
			id: c.id!,
			texte: c.texte,
			section: c.section,
			lien: c.lien,
			branche: c.branche
		};
		const ecrite = but === 'marche' ? aLancer : null;
		const horsDossier = c?.branche && dossier === p.dossier ? c.branche : null;
		return {
			projet: p.id,
			action: id,
			agent: agent.id,
			dossier,
			candidats: dossier === p.dossier ? [dossier] : [dossier, p.dossier],
			branche: c?.branche ?? null,
			nom: nomDeSession(
				p.id,
				but === 'amorcer'
					? nomDAmorcage(this.humain.langue)
					: ecrite
						? nomDeMarche(ecrite.texte, this.humain.langue)
						: (c?.texte ?? null)
			),
			consigne:
				but === 'amorcer'
					? consigneDAmorcage(pour, court(dossier), this.humain)
					: ecrite
						? consigneDeMarche(pour, ecrite, court(dossier), this.humain)
						: consigneDeDepart(pour, aLancer, court(dossier), horsDossier, this.humain.langue),
			modes: [...agent.modes],
			mode: agent.mode,
			modeles: agent.modeles.map((x) => ({ id: x, nom: x }))
		};
	}

	private lancer(b: Record<string, unknown>): { jobId: string; nom: string; dossier: string } {
		const p = this.projets.get(texte(b.projet) ?? '');
		if (!p) throw new ErreurDemo(404, this.dit.erreurs.projet);
		const agent = agentDe(b.agent);
		const prep = this.preparer(p, texte(b.action), but(b.but), agent);
		const dossier = prep.dossier!;
		const jouee = this.ouvrir(p.id, prep.nom, dossier, 0, agent);
		this.montrer(jouee, `\x1b[1m❯\x1b[0m ${texte(b.consigne) ?? prep.consigne}`);
		const sur = prep.action ? this.dit.sur(prep.action) : '';
		const modele = texte(b.modele);
		const ou = [
			agent === 'claude' ? null : AGENTS[agent].nom,
			modele && this.dit.modele(modele),
			`mode ${texte(b.mode) ?? prep.mode}`
		];
		const note = this.dit.lancee(prep.nom, sur, ou.filter(Boolean).join(', '));
		if (p.suivi) this.ecrire(p, (t) => noter(t, note, this.humain));
		this.jouer(jouee, p.id, prep.action, but(b.but));
		this.prevenir('session');
		return { jobId: jouee.session.jobId!, nom: prep.nom, dossier };
	}

	private ouvrir(
		projet: string,
		nom: string,
		cwd: string,
		depuis: number,
		agent: IdAgent = 'claude'
	): Jouee {
		const rang = this.jouees.size;
		const cle = `${projet}${nom}${rang}`;
		const jobId = agent === 'claude' ? empreinte(cle, 8) : `ses_${empreinte(cle, 24)}`;
		const debut = Date.now() - depuis * MINUTE - 25 * MINUTE * Math.sign(depuis);
		const jouee: Jouee = {
			session: {
				agent,
				permission: null,
				pid: agent === 'claude' ? 40_000 + rang : 0,
				kind: 'bg',
				jobId,
				etatAgent: 'working',
				sessionId: empreinte(jobId, 32),
				nom,
				cwd,
				projet,
				statut: 'busy',
				depuis: Date.now(),
				debut,
				bridge: null,
				lien: null,
				dernierMessage: null
			},
			ecran: [`\x1b[2m${this.dit.jouee}\x1b[0m`],
			saisie: '',
			liaisons: new Set(),
			minuteries: new Set()
		};
		this.jouees.set(jobId, jouee);
		return jouee;
	}

	private montrer(j: Jouee, bloc: string): void {
		j.ecran.push(bloc);
		for (const f of j.liaisons)
			f(`\r\x1b[K\r\n${bloc.replace(/\n/g, '\r\n')}\r\n\r\n❯ ${j.saisie}`);
	}

	/** Un message de la session : dans son terminal, et sur sa ligne dans Maintenant. */
	private dire(j: Jouee, message: string): void {
		j.session.dernierMessage = message;
		this.montrer(j, `\x1b[35m●\x1b[0m ${message}`);
	}

	private apres(j: Jouee, pas: number, f: () => void): void {
		const minuterie = setTimeout(() => {
			j.minuteries.delete(minuterie);
			f();
			this.prevenir('change');
		}, pas * this.rythme);
		j.minuteries.add(minuterie);
	}

	private finir(j: Jouee, message: string): void {
		this.dire(j, message);
		Object.assign(j.session, { statut: 'idle', etatAgent: 'done', depuis: Date.now() });
	}

	/** Le déroulé d'une session lancée : elle lit, elle écrit, elle tient le suivi, elle s'arrête. */
	private jouer(j: Jouee, projet: string, id: string | null, but: ButLancement): void {
		const p = () => this.projets.get(projet)!;
		if (but === 'amorcer') {
			this.apres(j, 1, () => this.dire(j, this.dit.jeLis));
			this.apres(j, 3, () => {
				if (!p().suivi) this.amorcer(p());
				this.finir(j, this.dit.suiviEcrit);
			});
			return;
		}
		if (!id) {
			this.apres(j, 1, () => {
				this.finir(j, this.dit.ouvertes(p().actions.length));
			});
			return;
		}
		this.apres(j, 1, () => this.dire(j, this.dit.jeLisLaction));
		if (but === 'marche') {
			this.apres(j, 3, () => {
				const c = this.action(p(), id);
				const { fichier: chemin, titre } = this.dit.gestes;
				const deja = this.fichiers.get(`${p().dossier}/${chemin}`)?.texte ?? titre;
				this.poser(p(), `${p().dossier}/${chemin}`, `${deja}\n${this.dit.marche(c.texte)}`);
				this.ecrire(p(), (t) => lierAction(t, id, `${chemin}#${ancre(c.texte)}`));
				this.finir(j, this.dit.marcheEcrite(chemin));
			});
			return;
		}
		this.apres(j, 2, () => this.dire(j, this.dit.tests));
		this.apres(j, 4, () => {
			const c = p().suivi?.cases.find((x) => x.id === id);
			if (c?.etat !== 'ouvert') {
				this.finir(j, this.dit.bougee);
				return;
			}
			const commit = empreinte(id + projet, 7);
			this.ecrire(p(), (t) => {
				const preuve = this.dit.verts(commit);
				const coche = cocherAction(t, id, 'a-verifier', this.humain, preuve);
				return noter(coche, this.dit.resteAVoir(id), this.humain);
			});
			this.finir(j, this.dit.pasVu);
		});
	}

	/** Le premier suivi d'un projet : ses branches ouvertes, puis les cases de ses documents. */
	private amorcer(p: Projet): void {
		const ouvertes = p.actions.map((a) => a.texte);
		const { langue } = this.humain;
		const [enCours, ensuite] = [TITRES['en-cours'][langue], TITRES.ensuite[langue]];
		this.ecrire(p, (t) => {
			let neuf = modifierEntete(t, { etat: 'en-cours' }, this.humain.langue);
			for (const b of p.depots[0]?.nonFusionnees ?? []) {
				const action = {
					texte: this.dit.finirBranche(b.nom),
					section: enCours,
					branche: b.nom
				};
				neuf = ajouterAction(neuf, action, this.humain).texte;
			}
			for (const o of ouvertes) {
				neuf = ajouterAction(neuf, { texte: o, section: ensuite }, this.humain).texte;
			}
			return noter(neuf, this.dit.suiviAmorce, this.humain);
		});
	}

	private permettre(jobId: string, accord: boolean): void {
		const j = this.jouees.get(jobId);
		if (!j) throw new ErreurDemo(404, this.dit.erreurs.session);
		const etat = { permission: null, statut: 'busy', etatAgent: 'working', depuis: Date.now() };
		Object.assign(j.session, etat);
		this.apres(j, 1, () => this.finir(j, accord ? this.dit.accordee : this.dit.refusee));
		this.prevenir('change');
	}

	private arreter(jobId: string): void {
		const j = this.jouees.get(jobId);
		if (!j) throw new ErreurDemo(404, this.dit.erreurs.session);
		for (const m of j.minuteries) clearTimeout(m);
		this.jouees.delete(jobId);
	}

	/** Le terminal d'une session : ce qu'il a déjà montré, puis la suite ; `null` si elle n'existe pas. */
	attacher(
		jobId: string,
		recu: (texte: string) => void,
		colonnes = 80
	): { envoyer: (saisie: string) => void; fermer: () => void } | null {
		const j = this.jouees.get(jobId);
		if (!j) return null;
		const plie = (texte: string) => recu(plier(texte, colonnes));
		plie(`${j.ecran.join('\n\n').replace(/\n/g, '\r\n')}\r\n\r\n❯ ${j.saisie}`);
		j.liaisons.add(plie);
		return {
			envoyer: (saisie) => this.taper(j, saisie),
			fermer: () => j.liaisons.delete(plie)
		};
	}

	private taper(j: Jouee, saisie: string): void {
		const echo = (t: string) => j.liaisons.forEach((f) => f(t));
		for (const c of saisie) {
			if (c === '\r') {
				const dit = j.saisie.trim();
				j.saisie = '';
				if (!dit) continue;
				this.montrer(j, `\x1b[1m❯\x1b[0m ${dit}`);
				for (const m of j.minuteries) clearTimeout(m);
				j.minuteries.clear();
				const etat = { permission: null, statut: 'busy', etatAgent: 'working', depuis: Date.now() };
				Object.assign(j.session, etat);
				this.apres(j, 1, () => this.finir(j, this.dit.suite));
				this.prevenir('change');
			} else if (c === '\x7f') {
				if (!j.saisie) continue;
				j.saisie = j.saisie.slice(0, -1);
				echo('\b \b');
			} else if (c >= ' ') {
				j.saisie += c;
				echo(c);
			}
		}
	}
}

/** Coupe entre les mots, comme le vrai terminal de Claude Code ; la suite d'une ligne est en retrait. */
export function plier(texte: string, colonnes: number): string {
	const largeur = (s: string) => s.replace(/\x1b\[[\d;]*[A-Za-z]|\r/g, '').length;
	return texte
		.split('\r\n')
		.map((ligne) => {
			const lignes = [''];
			for (const mot of ligne.split(/(?<= )/)) {
				const courante = lignes.at(-1)!;
				if (courante.trim() && largeur(courante + mot.trimEnd()) > colonnes)
					lignes.push(`  ${mot}`);
				else lignes[lignes.length - 1] += mot;
			}
			return lignes.join('\r\n');
		})
		.join('\r\n');
}
