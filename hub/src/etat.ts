import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { messageDe, type Bilingue } from '@jc/shared/langue.ts';
import type { Case } from '@jc/shared/suivi.ts';
import type {
	Action,
	Checkout,
	Compteurs,
	Depot,
	DossierClaude,
	NoteProjet,
	Projet,
	ResumeProjet,
	SessionVive,
	Transcript,
	VoieTableau
} from '@jc/shared/types.ts';
import {
	appliquerSuivi,
	mainCourante,
	resumer,
	trier,
	versAction,
	voieDe
} from '@jc/shared/vues.ts';
import {
	lireSessionsVives,
	lireSouvenirs,
	lireTranscript,
	lireTranscripts,
	listerDossiers,
	encoderChemin,
	rattacher,
	type CacheTranscripts,
	type Cible
} from './claude.ts';
import { Agents } from './agents.ts';
import type { Config } from './config.ts';
import { decouvrir, type ProjetDecouvert } from './decouverte.ts';
import { listerAgents } from './sessions.ts';
import { indexerDocuments } from './documents.ts';
import { aUneMarche } from './marche.ts';
import { etatCheckout, etatDepot, normaliserOrigine, origine } from './git.ts';
import { dans, parallele } from './outils.ts';
import { lireRegistre, REGISTRE_VIDE, type Registre } from './registre.ts';

/** L'image de tous les projets, refaite à chaque passage et gardée en mémoire. */
export class Etat {
	readonly config: Config;
	readonly agents: Agents;
	registre: Registre = REGISTRE_VIDE;
	projets: Projet[] = [];
	parId = new Map<string, Projet>();
	orphelins: DossierClaude[] = [];
	/** Les fichiers que l'API accepte de servir : ceux que le passage a indexés. */
	fichiers = new Set<string>();
	passage: number | null = null;
	duree: number | null = null;
	erreur: Bilingue | null = null;

	private enCours: Promise<void> | null = null;
	private cache: CacheTranscripts = new Map();
	/** Les cases ouvertes des documents, par projet : le suivi relu seul s'y recombine. */
	private docsActions = new Map<string, Action[]>();

	constructor(config: Config) {
		this.config = config;
		this.agents = new Agents(config);
	}

	rafraichir(): Promise<void> {
		this.enCours ??= this.passer().finally(() => {
			this.enCours = null;
		});
		return this.enCours;
	}

	private async passer(): Promise<void> {
		const t0 = Date.now();
		try {
			const registre = await lireRegistre(this.config.suivi);
			const decouverts = await decouvrir(registre, async (principal) => {
				const o = await origine(principal);
				return o ? normaliserOrigine(o) : null;
			});
			const fichiers = new Set<string>();

			// Ce que chaque dossier de projet et chaque checkout exclut des autres.
			const tousDossiers = decouverts.flatMap((p) => [
				p.dossier,
				...p.depots.flatMap((d) => d.checkouts.map((c) => c.chemin))
			]);

			// Les dossiers de ~/.claude/projects et leur projet.
			const cibles: Cible[] = decouverts.map((p) => ({
				id: p.id,
				chemins: [
					p.dossier,
					...p.depots.flatMap((d) => d.checkouts.map((c) => c.chemin)),
					...p.anciensChemins
				]
			}));
			const dossiersClaude = await listerDossiers(this.config.claude);
			const parProjet = new Map<string, string[]>();
			const orphelins: DossierClaude[] = [];
			for (const d of dossiersClaude) {
				const id = rattacher(d.nom, cibles);
				if (id) {
					parProjet.set(id, [...(parProjet.get(id) ?? []), d.nom]);
				} else if (!registre.claudeIgnores.some((p) => d.nom.startsWith(p))) {
					const [souvenirs, transcripts] = await Promise.all([
						lireSouvenirs(d.chemin),
						lireTranscripts(d.chemin, d.nom, this.cache, 0)
					]);
					orphelins.push({
						nom: d.nom,
						chemin: d.chemin,
						souvenirs: souvenirs.length,
						transcripts: transcripts.length,
						modifie: Math.max(
							0,
							...souvenirs.map((s) => s.modifie),
							...transcripts.map((t) => t.modifie)
						)
					});
				}
			}

			// Celles d'OpenCode, rangées dans une seule base : par leur dossier de travail.
			const chezOpenCode = new Map<string, Transcript[]>();
			for (const t of await this.agents.opencode.base.transcripts()) {
				const id = rattacher(encoderChemin(t.dossierClaude), cibles);
				if (id) chezOpenCode.set(id, [...(chezOpenCode.get(id) ?? []), t]);
			}

			const docsActions = new Map<string, Action[]>();
			const projets = await parallele(decouverts, 4, (p) =>
				this.construire(
					p,
					registre,
					tousDossiers,
					parProjet.get(p.id) ?? [],
					chezOpenCode.get(p.id) ?? [],
					fichiers,
					docsActions
				)
			);

			this.registre = registre;
			this.projets = projets;
			this.parId = new Map(projets.map((p) => [p.id, p]));
			this.orphelins = orphelins.sort((a, b) => b.modifie - a.modifie);
			this.fichiers = fichiers;
			this.docsActions = docsActions;
			this.passage = Date.now();
			this.duree = Date.now() - t0;
			this.erreur = null;
		} catch (e) {
			this.erreur = { fr: messageDe(e, 'fr'), en: messageDe(e, 'en') };
			console.error('passage échoué :', e);
		}
	}

	private async construire(
		p: ProjetDecouvert,
		registre: Registre,
		tousDossiers: string[],
		nomsClaude: string[],
		autresTranscripts: Transcript[],
		fichiers: Set<string>,
		docsActions: Map<string, Action[]>
	): Promise<Projet> {
		// Git : chaque dépôt, chaque checkout.
		const depots: Depot[] = await parallele(p.depots, 2, async (d) => {
			const [e, checkouts] = await Promise.all([
				etatDepot(d.principal),
				parallele(d.checkouts, 4, async (c): Promise<Checkout> => {
					const ec = await etatCheckout(c.chemin);
					return { chemin: c.chemin, genre: c.genre, principal: c.chemin === p.dossier, ...ec };
				})
			]);
			return {
				chemin: d.principal,
				origine: e.origine,
				brancheDefaut: e.brancheDefaut,
				checkouts,
				nonFusionnees: e.nonFusionnees
			};
		});

		// Les documents du dossier du projet, sans entrer chez les autres ni dans ses propres worktrees.
		const exclus = tousDossiers.filter(
			(x) => x !== p.dossier && dans(x, p.dossier) && !p.depots.some((d) => d.principal === x)
		);
		const racinesDepots = p.depots.map((d) => d.principal);
		const { documents } = await indexerDocuments(p.dossier, exclus, racinesDepots);

		// Les cases des documents ; celles du suivi s'y ajoutent dans `appliquerSuivi`.
		const actionsDocs: Action[] = [];
		for (const { document, cases } of documents) {
			fichiers.add(document.chemin);
			for (const c of cases) {
				if (c.etat === 'fait') continue;
				actionsDocs.push(
					versAction(
						c,
						'document',
						document.chemin,
						document.relatif,
						document.modifie,
						p.id,
						registre.humains
					)
				);
			}
		}
		docsActions.set(p.id, actionsDocs);

		// La mémoire et les transcripts de Claude Code.
		const souvenirs = [];
		const transcripts: Transcript[] = [...autresTranscripts];
		for (const nom of nomsClaude) {
			const chemin = join(this.config.claude, 'projects', nom);
			const [s, t] = await Promise.all([
				lireSouvenirs(chemin),
				lireTranscripts(chemin, nom, this.cache)
			]);
			souvenirs.push(...s);
			transcripts.push(...t);
		}
		for (const s of souvenirs) fichiers.add(s.chemin);
		souvenirs.sort((a, b) => b.modifie - a.modifie);
		transcripts.sort((a, b) => b.modifie - a.modifie);

		const checkouts = depots.flatMap((d) => d.checkouts);
		const derniereActivite = Math.max(
			0,
			...checkouts.map((c) => c.dernierCommit?.date ?? 0),
			...transcripts.slice(0, 1).map((t) => t.modifie),
			...souvenirs.slice(0, 1).map((s) => s.modifie)
		);

		const compteurs: Compteurs = {
			documents: documents.length,
			actionsOuvertes: 0,
			gestes: 0,
			bloquants: 0,
			souvenirs: souvenirs.length,
			transcripts: transcripts.length,
			sessionsVives: 0,
			nonFusionnees: depots.reduce((n, d) => n + d.nonFusionnees.length, 0),
			modifies: checkouts.reduce((n, c) => n + c.modifies, 0),
			nonPousses: checkouts.reduce((n, c) => n + c.avance, 0),
			checkouts: checkouts.length
		};

		const fichierSuivi = join(this.config.suivi, `${p.id}.md`);
		const suivi = await lireFichierSuivi(fichierSuivi);
		if (suivi) fichiers.add(fichierSuivi);
		return appliquerSuivi(
			{
				id: p.id,
				nom: p.nom,
				groupe: p.groupe,
				dossier: p.dossier,
				archive: p.archive,
				versionne: p.versionne,
				etat: null,
				resume: null,
				aUnSuivi: false,
				suivi: null,
				derniereActivite: derniereActivite || null,
				compteurs,
				depots,
				documents: documents.map((d) => d.document),
				actions: [],
				souvenirs,
				transcripts,
				sessions: [],
				dossiersClaude: nomsClaude,
				fichierSuivi
			},
			actionsDocs,
			suivi,
			registre.humains
		);
	}

	/** Relit le suivi d'un projet seul : après une écriture du hub, ou une retouche à la main. */
	async relireSuivi(id: string): Promise<void> {
		const p = this.parId.get(id);
		if (!p) return;
		const suivi = await lireFichierSuivi(p.fichierSuivi);
		if (suivi) this.fichiers.add(p.fichierSuivi);
		const neuf = appliquerSuivi(p, this.docsActions.get(id) ?? [], suivi, this.registre.humains);
		this.parId.set(id, neuf);
		this.projets = this.projets.map((x) => (x.id === id ? neuf : x));
	}

	/** Les sessions ouvertes, lues à chaque appel : elles changent d'une seconde à l'autre. */
	async sessions(): Promise<SessionVive[]> {
		const [brutes, agents, chezOpenCode] = await Promise.all([
			lireSessionsVives(this.config.claude),
			listerAgents(this.config.claudeBin),
			this.agents.opencode.sessions()
		]);
		const etatAgent = new Map(agents.map((a) => [a.sessionId, a.state]));
		const cibles: Cible[] = this.projets.map((p) => ({
			id: p.id,
			chemins: [
				p.dossier,
				...p.depots.flatMap((d) => d.checkouts.map((c) => c.chemin)),
				...(this.registre.projets.get(p.id)?.anciensChemins ?? [])
			]
		}));
		const deClaude = await Promise.all(
			brutes.map(async (s): Promise<SessionVive> => {
				const transcript = await lireTranscript(
					join(this.config.claude, 'projects', encoderChemin(s.cwd), `${s.sessionId}.jsonl`),
					encoderChemin(s.cwd),
					this.cache,
					true
				);
				return {
					...s,
					agent: 'claude',
					permission: null,
					projet: rattacher(encoderChemin(s.cwd), cibles),
					lien: s.bridge ? `https://claude.ai/code/${s.bridge}` : null,
					etatAgent: etatAgent.get(s.sessionId) ?? null,
					dernierMessage: transcript?.dernierMessage ?? null
				};
			})
		);
		return [
			...deClaude,
			...chezOpenCode.map((s) => ({ ...s, projet: rattacher(encoderChemin(s.cwd), cibles) }))
		];
	}

	resumes(sessions: SessionVive[]): ResumeProjet[] {
		return this.projets.map((p) => resumer(p, sessions));
	}

	projet(id: string, sessions: SessionVive[]): Projet | null {
		const p = this.parId.get(id);
		if (!p) return null;
		const siennes = sessions.filter((s) => s.projet === id);
		return {
			...p,
			sessions: siennes,
			compteurs: { ...p.compteurs, sessionsVives: siennes.length }
		};
	}

	actions(filtre: { geste?: boolean; bloquant?: boolean; archives?: boolean }): Action[] {
		const toutes = this.projets
			.filter((p) => filtre.archives || !p.archive)
			.flatMap((p) => p.actions)
			.filter((a) => filtre.geste === undefined || a.geste === filtre.geste)
			.filter((a) => filtre.bloquant === undefined || a.bloquant === filtre.bloquant);
		return trier(toutes);
	}

	/** De quoi lire la marche à suivre d'une action : les dossiers connus et les fichiers indexés. */
	get contexteMarche() {
		return { projets: this.projets, indexe: (f: string) => this.fichiers.has(f) };
	}

	/** Le tableau : les actions du suivi de chaque projet, par étape. */
	async tableau(): Promise<VoieTableau[]> {
		const { humains } = this.registre;
		const suivis = this.projets.filter((p) => p.suivi && !p.archive);
		return parallele(suivis, 8, async (p): Promise<VoieTableau> => {
			const avecMarche = new Set<Case>();
			await parallele(
				p.suivi!.cases.filter((c) => c.etat !== 'fait'),
				8,
				async (c) => {
					if (await aUneMarche(this.contexteMarche, p, c)) avecMarche.add(c);
				}
			);
			return voieDe(p, humains, (c) => avecMarche.has(c));
		});
	}

	/** La main courante : les notes des journaux de tous les projets, les plus récentes d'abord. */
	journal(max = 30): NoteProjet[] {
		return mainCourante(this.projets, max);
	}
}

async function lireFichierSuivi(
	chemin: string
): Promise<{ texte: string; modifie: number } | null> {
	try {
		const [texte, s] = await Promise.all([readFile(chemin, 'utf8'), stat(chemin)]);
		return { texte, modifie: s.mtimeMs };
	} catch {
		return null;
	}
}
