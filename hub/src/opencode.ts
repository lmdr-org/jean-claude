import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { createServer, type AddressInfo } from 'node:net';
import { homedir } from 'node:os';
import { dirname } from 'node:path';
import type { Modele, SessionVive } from '@jc/shared/types.ts';
import type { Agent, CommandeTerminal, Depart, Reponse } from './agents.ts';
import { court, type Config } from './config.ts';
import { enclore, horsDuService } from './isolation.ts';
import { BaseOpenCode } from './opencode-base.ts';
import { dialecte, versionDe, type Appeler, type Version, type Vue } from './opencode-dialectes.ts';
import { trouver } from './outils.ts';
import { ErreurLancement, lancerCommande, verifierModele, verifierMode } from './sessions.ts';

/**
 * Lancer et piloter des sessions OpenCode, par son serveur (`opencode serve`, une interface documentée ;
 * les routes de chaque version : `opencode-dialectes.ts`).
 *
 * - Un seul serveur, lancé au premier besoin, sur la boucle locale, derrière un mot de passe tiré au hasard.
 *   Il vit hors du service du hub : redémarrer le hub ne touche pas aux sessions. Il s'arrête avec la
 *   dernière d'entre elles.
 * - `opencode.json`, à côté du jeton, garde son port, son mot de passe et les sessions lancées d'ici : ce
 *   sont elles les sessions ouvertes. Une session ouverte ailleurs (un terminal, l'app OpenCode) vit dans
 *   un autre processus : elle ne se voit que dans l'historique (`opencode-base.ts`).
 * - Une permission demandée avant qu'on ouvre le terminal ne s'y affiche pas (vu sur la 1.18.19) : le hub
 *   la montre lui-même, et y répond.
 */

interface Serveur {
	version: Version;
	port: number;
	motDePasse: string;
	pid: number;
	sessions: { id: string; dossier: string }[];
}

/** `plan` : l'agent d'OpenCode qui n'écrit rien ; `ask` : tout demander ; `build` : les règles de la personne. */
const MODES_OPENCODE = ['plan', 'ask', 'build'];

class ErreurServeur extends Error {
	readonly statut: number;
	constructor(statut: number, texte: string) {
		super(`${statut} ${texte}`);
		this.statut = statut;
	}
}

const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

function enVie(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

function portLibre(): Promise<number> {
	return new Promise((ok, non) => {
		const s = createServer();
		s.on('error', non);
		s.listen(0, '127.0.0.1', () => {
			const { port } = s.address() as AddressInfo;
			s.close(() => ok(port));
		});
	});
}

export class OpenCode implements Agent {
	readonly id = 'opencode';
	readonly nom = 'OpenCode';
	readonly modes = MODES_OPENCODE;
	readonly mode = 'ask';
	readonly forme = /^ses_[A-Za-z0-9]{10,40}$/;
	readonly base: BaseOpenCode;

	private readonly config: Config;
	/** `undefined` : pas encore lu. */
	private serveur: Serveur | null | undefined;
	private demarrage: Promise<Serveur> | null = null;
	private vues: { quand: number; sessions: Promise<SessionVive[]> } | null = null;
	/** Quand chacune est partie : OpenCode met un instant à la dire occupée. */
	private readonly departs = new Map<string, number>();
	private readonly parents = new Map<string, string | null>();
	private readonly listes = new Map<string, { quand: number; modeles: Modele[] }>();
	private versionVue: { binaire: string; version: Version } | null = null;

	constructor(config: Config) {
		this.config = config;
		this.base = new BaseOpenCode(config.opencodeBase);
	}

	present(): boolean {
		return trouver(this.config.opencodeBin) !== null;
	}

	private get environnement(): NodeJS.ProcessEnv {
		return { ...process.env, ...this.config.environnement };
	}

	/** La version installée, redemandée quand le binaire change (OpenCode se met à jour seul). */
	private async version(): Promise<Version> {
		const chemin = trouver(this.config.opencodeBin) ?? this.config.opencodeBin;
		const { mtimeMs, size } = await stat(chemin).catch(() => ({ mtimeMs: 0, size: 0 }));
		const binaire = `${chemin} ${mtimeMs} ${size}`;
		if (this.versionVue?.binaire !== binaire) {
			const r = await lancerCommande(chemin, ['--version'], { env: this.environnement });
			this.versionVue = { binaire, version: versionDe(r.sortie) };
		}
		return this.versionVue.version;
	}

	/** `opencode models`, sans serveur : un `fournisseur/modèle` par ligne, gardés cinq minutes. */
	async modeles(dossier: string | null): Promise<Modele[]> {
		const cwd = dossier ?? homedir();
		const connus = this.listes.get(cwd);
		if (connus && Date.now() - connus.quand < 300_000) return connus.modeles;
		const args = dialecte(await this.version()).modeles;
		const r = await lancerCommande(this.config.opencodeBin, args, {
			cwd,
			env: this.environnement
		});
		const modeles = r.sortie
			.split('\n')
			.map((l) => l.trim())
			.filter((l) => /^[\w.@-]+\/\S+$/.test(l))
			.map((id) => ({ id, nom: id }));
		if (r.ok && modeles.length) this.listes.set(cwd, { quand: Date.now(), modeles });
		return modeles;
	}

	async choisirDossier(candidats: string[]): Promise<string | null> {
		return candidats.find((c) => existsSync(c)) ?? null;
	}

	sansDossier(candidat: string): ErreurLancement {
		return new ErreurLancement(
			`le dossier du projet n'est plus là : ${court(candidat)}`,
			`the folder of the project is gone: ${court(candidat)}`,
			409
		);
	}

	async lancer(d: Depart): Promise<{ jobId: string; nom: string }> {
		verifierMode(d.mode, this.modes);
		if (d.modele) verifierModele(d.modele);
		const barre = d.modele?.indexOf('/') ?? -1;
		if (d.modele && barre < 1)
			throw new ErreurLancement(
				`un modèle d'OpenCode s'écrit fournisseur/modèle, pas « ${d.modele} »`,
				`an OpenCode model is written provider/model, not "${d.modele}"`
			);
		const connus = d.modele ? await this.modeles(d.dossier) : [];
		if (d.modele && connus.length && !connus.some((m) => m.id === d.modele))
			throw new ErreurLancement(
				`OpenCode ne connaît pas le modèle « ${d.modele} » (la liste : opencode models)`,
				`OpenCode does not know the model "${d.modele}" (the list: opencode models)`
			);
		const s = await this.assurer();
		try {
			const { creer, parler } = dialecte(s.version);
			const envoi = {
				...d,
				fournisseur: d.modele
					? { id: d.modele.slice(0, barre), modele: d.modele.slice(barre + 1) }
					: null
			};
			const id = await creer(this.vers(s), envoi);
			s.sessions.push({ id, dossier: d.dossier });
			await this.ecrire(s);
			await parler(this.vers(s), id, envoi);
			this.departs.set(id, Date.now());
			this.vues = null;
			return { jobId: id, nom: d.nom };
		} catch (e) {
			const raison = (e as Error).message;
			throw new ErreurLancement(
				`OpenCode n'a pas lancé la session : ${raison}`,
				`OpenCode did not start the session: ${raison}`,
				502
			);
		}
	}

	/** Interrompt la session et l'oublie ; sa conversation reste dans OpenCode. */
	async arreter(jobId: string): Promise<void> {
		const { s, dossier } = await this.trouver(jobId);
		await dialecte(s.version)
			.interrompre(this.vers(s), jobId, dossier)
			.catch(() => {});
		s.sessions = s.sessions.filter((x) => x.id !== jobId);
		this.vues = null;
		if (s.sessions.length) return this.ecrire(s);
		// La dernière : son serveur ne sert plus à rien. Il vient de répondre avec notre mot de passe.
		if (enVie(s.pid)) process.kill(s.pid, 'SIGTERM');
		await this.oublier();
	}

	async terminal(jobId: string): Promise<CommandeTerminal | null> {
		const la = await this.trouver(jobId).catch(() => null);
		if (!la) return null;
		return {
			bin: this.config.opencodeBin,
			args: dialecte(la.s.version).attacher(adresse(la.s), jobId, la.dossier),
			env: identifiants(la.s)
		};
	}

	async repondre(jobId: string, permission: string, reponse: Reponse): Promise<void> {
		const { s, dossier } = await this.trouver(jobId);
		const { demandes, repondre } = dialecte(s.version);
		const demande = (await demandes(this.vers(s), dossier)).find((d) => d.id === permission);
		if (!demande)
			throw new ErreurLancement(
				'cette permission n’est plus demandée',
				'this permission is no longer requested',
				409
			);
		await repondre(this.vers(s), demande, reponse, dossier);
		this.vues = null;
	}

	/** Les sessions lancées d'ici et pas encore arrêtées, gardées deux secondes. */
	sessions(): Promise<SessionVive[]> {
		if (!this.vues || Date.now() - this.vues.quand > 2000) {
			const avant = this.vues?.sessions;
			this.vues = {
				quand: Date.now(),
				// Un serveur occupé qui tarde à répondre n'a pas perdu ses sessions.
				sessions: this.lireSessions().catch(() => avant ?? [])
			};
		}
		return this.vues.sessions;
	}

	private async lireSessions(): Promise<SessionVive[]> {
		const s = await this.joindre();
		if (!s?.sessions.length) return [];
		const d = dialecte(s.version);
		const vers = this.vers(s);
		const parDossier = new Map<string, { id: string; dossier: string }[]>();
		for (const x of s.sessions)
			parDossier.set(x.dossier, [...(parDossier.get(x.dossier) ?? []), x]);
		const listes = await Promise.all(
			[...parDossier].map(async ([dossier, siennes]) => {
				const [occupees, demandes] = await Promise.all([
					d.occupees(vers, dossier),
					d.demandes(vers, dossier)
				]);
				const racines = await Promise.all(demandes.map((x) => this.racine(s, x.session, dossier)));
				return Promise.all(
					siennes.map(async ({ id }): Promise<SessionVive | null> => {
						const travaille = occupees.has(id);
						if (travaille) this.departs.delete(id);
						const occupee = travaille || Date.now() - (this.departs.get(id) ?? 0) < 3000;
						// Une demande survit à une session interrompue : elle n'attend plus de réponse.
						const demande = occupee ? demandes.find((_, i) => racines[i] === id) : undefined;
						const [vue, dernierMessage] = await Promise.all([
							d.voir(vers, id, dossier).catch((e): Vue | null => {
								// Effacée depuis OpenCode.
								if ((e as ErreurServeur).statut === 404) return null;
								throw e;
							}),
							this.base.dernierMessage(id)
						]);
						if (!vue) return null;
						return {
							agent: 'opencode',
							pid: 0,
							kind: 'bg',
							jobId: id,
							etatAgent: demande ? 'blocked' : occupee ? 'working' : 'done',
							permission: demande
								? { id: demande.id, outil: demande.outil, detail: demande.detail }
								: null,
							sessionId: id,
							nom: vue.titre,
							cwd: dossier,
							projet: null,
							statut: demande ? 'waiting' : occupee ? 'busy' : 'idle',
							depuis: vue.depuis,
							debut: vue.debut,
							bridge: null,
							lien: null,
							dernierMessage
						};
					})
				);
			})
		);
		return listes
			.flat()
			.filter((x) => x !== null)
			.sort((a, b) => (b.depuis ?? 0) - (a.depuis ?? 0));
	}

	/** Un sous-agent demande pour la session qui l'a lancé. */
	private async racine(s: Serveur, id: string, dossier: string): Promise<string> {
		for (let ici = id; ;) {
			if (!this.parents.has(ici)) {
				const { parent } = await dialecte(s.version).voir(this.vers(s), ici, dossier);
				this.parents.set(ici, parent);
			}
			const parent = this.parents.get(ici);
			if (!parent) return ici;
			ici = parent;
		}
	}

	private async trouver(jobId: string): Promise<{ s: Serveur; dossier: string }> {
		const s = await this.joindre();
		const la = s?.sessions.find((x) => x.id === jobId);
		if (!s || !la) throw new ErreurLancement('session inconnue', 'unknown session', 404);
		return { s, dossier: la.dossier };
	}

	/** Le serveur de la dernière fois, s'il vit encore. */
	private async joindre(): Promise<Serveur | null> {
		if (this.serveur === undefined) {
			this.serveur = await readFile(this.config.opencodeServeur, 'utf8').then(
				(t) => JSON.parse(t) as Serveur,
				() => null
			);
			// Un pid se recycle : au premier contact, il doit répondre avec notre mot de passe.
			if (this.serveur && !(await this.repond(this.serveur))) await this.oublier();
		}
		if (this.serveur && !enVie(this.serveur.pid)) await this.oublier();
		return this.serveur;
	}

	private async oublier(): Promise<void> {
		this.serveur = null;
		this.parents.clear();
		await rm(this.config.opencodeServeur, { force: true });
	}

	private repond(s: Serveur): Promise<boolean> {
		return this.vers(s)('GET', dialecte(s.version).sante).then(
			() => true,
			() => false
		);
	}

	private assurer(): Promise<Serveur> {
		this.demarrage ??= this.demarrer().finally(() => (this.demarrage = null));
		return this.demarrage;
	}

	private async demarrer(): Promise<Serveur> {
		const la = await this.joindre();
		if (la) return la;
		const { isoler, memoireSession, opencodeBin, opencodeServeur } = this.config;
		const s: Serveur = {
			version: await this.version(),
			port: await portLibre(),
			motDePasse: randomBytes(24).toString('base64url'),
			pid: 0,
			sessions: []
		};
		const args = ['serve', '--hostname', '127.0.0.1', '--port', String(s.port)];
		await mkdir(dirname(opencodeServeur), { recursive: true, mode: 0o700 });
		const journal = opencodeServeur.replace(/\.json$/, '.log');
		const lancerServeur = async (enclos: boolean): Promise<boolean> => {
			const c = enclos ? horsDuService(opencodeBin, args) : { bin: opencodeBin, args };
			const sortie = await open(journal, 'w', 0o600);
			let fini = false;
			const enfant = spawn(c.bin, c.args, {
				cwd: homedir(),
				detached: true,
				stdio: ['ignore', sortie.fd, sortie.fd],
				env: { ...this.environnement, ...identifiants(s) }
			});
			enfant.on('error', () => (fini = true)).on('exit', () => (fini = true));
			enfant.unref();
			await sortie.close();
			// `systemd-run --scope` devient la commande : c'est bien le pid du serveur.
			s.pid = enfant.pid ?? 0;
			for (let i = 0; i < 120 && !fini; i++) {
				if (await this.repond(s)) return true;
				await pause(250);
			}
			if (!fini) enfant.kill();
			return false;
		};
		if (!((isoler && (await lancerServeur(true))) || (await lancerServeur(false)))) {
			throw new ErreurLancement(
				`le serveur d'OpenCode n'a pas démarré : voir ${court(journal)}`,
				`the OpenCode server did not start: see ${court(journal)}`,
				502
			);
		}
		if (isoler)
			await enclore(`opencode-${s.pid}`, 'Sessions OpenCode', s.pid, memoireSession).catch((e) =>
				console.error("le serveur d'OpenCode n'a pas d'enclos à lui :", e)
			);
		this.serveur = s;
		await this.ecrire(s);
		return s;
	}

	private async ecrire(s: Serveur): Promise<void> {
		const temporaire = `${this.config.opencodeServeur}.tmp`;
		await writeFile(temporaire, JSON.stringify(s), { mode: 0o600 });
		await rename(temporaire, this.config.opencodeServeur);
	}

	/** Un appel au serveur, borné : une réponse qui tarde ne doit pas figer l'interface. */
	private vers(s: Serveur): Appeler {
		const { OPENCODE_SERVER_USERNAME: nom, OPENCODE_SERVER_PASSWORD: mdp } = identifiants(s);
		return async <T>(method: string, chemin: string, corps?: unknown, delai = 5000) => {
			const r = await fetch(new URL(chemin, adresse(s)), {
				method,
				headers: {
					Authorization: `Basic ${Buffer.from(`${nom}:${mdp}`).toString('base64')}`,
					...(corps === undefined ? {} : { 'Content-Type': 'application/json' })
				},
				body: corps === undefined ? undefined : JSON.stringify(corps),
				signal: AbortSignal.timeout(delai)
			});
			const texte = await r.text();
			if (!r.ok) throw new ErreurServeur(r.status, texte.slice(0, 300));
			return (texte ? JSON.parse(texte) : null) as T;
		};
	}
}

const adresse = (s: Serveur) => `http://127.0.0.1:${s.port}`;
const identifiants = (s: Serveur) => ({
	OPENCODE_SERVER_USERNAME: 'opencode',
	OPENCODE_SERVER_PASSWORD: s.motDePasse
});
