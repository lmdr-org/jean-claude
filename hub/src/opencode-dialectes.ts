import type { Depart, Reponse } from './agents.ts';

/**
 * OpenCode a changé d'interface en passant de la 1 à la 2 (17/12/2026) : autres routes, autres noms pour
 * les permissions, autre façon d'entrer dans une session. Chaque dialecte dit la sienne ; ce qui est commun
 * (le serveur, son mot de passe, ses sessions) est dans `opencode.ts`. Vu marcher sur la 1.18.19 et la 2.6.7.
 */

export type Appeler = <T>(
	method: string,
	chemin: string,
	corps?: unknown,
	delai?: number
) => Promise<T>;

/** Ce qu'une session demande la permission de faire, aux noms de la version 1 (`bash`, `edit`, `task`). */
export interface Demande {
	id: string;
	session: string;
	outil: string;
	detail: string;
}

export interface Vue {
	titre: string | null;
	parent: string | null;
	debut: number | null;
	depuis: number | null;
}

/** Une consigne à faire partir, le modèle déjà coupé en deux. */
export interface Envoi extends Depart {
	fournisseur: { id: string; modele: string } | null;
}

export interface Dialecte {
	/** Lister les modèles, sans réveiller de service. */
	readonly modeles: string[];
	/** Une route que seul le bon mot de passe ouvre. */
	readonly sante: string;
	attacher(adresse: string, id: string, dossier: string): string[];
	/** Ouvre la session, sans rien lui dire encore ; rend son identifiant. */
	creer(appeler: Appeler, envoi: Envoi): Promise<string>;
	parler(appeler: Appeler, id: string, envoi: Envoi): Promise<unknown>;
	interrompre(appeler: Appeler, id: string, dossier: string): Promise<unknown>;
	voir(appeler: Appeler, id: string, dossier: string): Promise<Vue>;
	/** Les sessions au travail. */
	occupees(appeler: Appeler, dossier: string): Promise<Set<string>>;
	demandes(appeler: Appeler, dossier: string): Promise<Demande[]>;
	repondre(appeler: Appeler, demande: Demande, reponse: Reponse, dossier: string): Promise<unknown>;
}

/** Le premier appel dans un dossier peut attendre qu'OpenCode installe ses propres outils. */
const PATIENCE = 180_000;
const ENVOI = 60_000;

/** `plan` : l'agent d'OpenCode qui n'écrit rien. */
const agentDe = (mode: string) => (mode === 'plan' ? { agent: 'plan' } : {});

/**
 * Une question posée par l'outil d'OpenCode resterait sans réponse tant que le terminal est fermé : sans
 * lui, la session écrit sa question et attend. En `ask`, ce qui agit se demande ; un sous-agent n'hérite pas
 * toujours des « demander » : son lancement se demande aussi.
 */
function regles<T>(mode: string, agissent: string[], regle: (quoi: string, effet: string) => T) {
	return [
		regle('question', 'deny'),
		...(mode === 'ask' ? agissent.map((quoi) => regle(quoi, 'ask')) : [])
	];
}

interface Session1 {
	id: string;
	title?: string;
	parentID?: string;
	time?: { created?: number; updated?: number };
}

const vue = (s: Session1): Vue => ({
	titre: s.title ?? null,
	parent: s.parentID ?? null,
	debut: s.time?.created ?? null,
	depuis: s.time?.updated ?? null
});

const texte = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

const dans = (chemin: string, dossier: string) =>
	`${chemin}?${new URLSearchParams({ directory: dossier })}`;

const V1: Dialecte = {
	modeles: ['models'],
	sante: '/global/health',
	attacher: (adresse, id, dossier) => ['attach', adresse, '--session', id, '--dir', dossier],
	creer: async (appeler, e) =>
		(
			await appeler<Session1>(
				'POST',
				dans('/session', e.dossier),
				{
					title: e.nom,
					permission: regles(e.mode, ['bash', 'edit', 'task'], (permission, action) => ({
						permission,
						pattern: '*',
						action
					}))
				},
				PATIENCE
			)
		).id,
	parler: (appeler, id, e) =>
		appeler(
			'POST',
			dans(`/session/${id}/prompt_async`, e.dossier),
			{
				...agentDe(e.mode),
				...(e.fournisseur
					? { model: { providerID: e.fournisseur.id, modelID: e.fournisseur.modele } }
					: {}),
				parts: [{ type: 'text', text: e.consigne }]
			},
			ENVOI
		),
	interrompre: (appeler, id, dossier) => appeler('POST', dans(`/session/${id}/abort`, dossier)),
	voir: async (appeler, id, dossier) =>
		vue(await appeler<Session1>('GET', dans(`/session/${id}`, dossier))),
	occupees: async (appeler, dossier) => {
		const statuts = await appeler<Record<string, { type?: string }>>(
			'GET',
			dans('/session/status', dossier)
		);
		return new Set(Object.keys(statuts).filter((id) => (statuts[id].type ?? 'idle') !== 'idle'));
	},
	demandes: async (appeler, dossier) =>
		(
			await appeler<
				{
					id: string;
					sessionID: string;
					permission: string;
					patterns?: string[];
					metadata?: { command?: unknown };
				}[]
			>('GET', dans('/permission', dossier))
		).map((d) => ({
			id: d.id,
			session: d.sessionID,
			outil: d.permission,
			detail: texte(d.metadata?.command) ?? (d.patterns ?? []).join(' ')
		})),
	repondre: (appeler, demande, reponse, dossier) =>
		appeler('POST', dans(`/permission/${demande.id}/reply`, dossier), { reply: reponse })
};

/** Les noms de la version 2, dits comme ceux de la 1 : l'interface n'en connaît qu'un jeu. */
const NOMS_V2: Record<string, string> = { shell: 'bash', subagent: 'task' };

const V2: Dialecte = {
	// Sans `--standalone`, la commande réveillerait le service d'OpenCode, qui resterait après elle.
	modeles: ['models', '--standalone'],
	sante: '/api/info',
	attacher: (adresse, id, dossier) => ['--server', adresse, '--session', id, dossier],
	creer: async (appeler, e) =>
		(
			await appeler<{ data: Session1 }>(
				'POST',
				'/api/session',
				{
					title: e.nom,
					location: { directory: e.dossier },
					...agentDe(e.mode),
					...(e.fournisseur
						? { model: { providerID: e.fournisseur.id, id: e.fournisseur.modele } }
						: {}),
					// `execute` : des programmes qui appellent les autres outils.
					permissions: regles(
						e.mode,
						['shell', 'edit', 'subagent', 'execute'],
						(action, effect) => ({ action, resource: '*', effect })
					)
				},
				PATIENCE
			)
		).data.id,
	parler: (appeler, id, e) =>
		appeler('POST', `/api/session/${id}/prompt`, { text: e.consigne }, ENVOI),
	interrompre: (appeler, id) => appeler('POST', `/api/session/${id}/interrupt`),
	voir: async (appeler, id) =>
		vue((await appeler<{ data: Session1 }>('GET', `/api/session/${id}`)).data),
	occupees: async (appeler) =>
		new Set(
			Object.keys((await appeler<{ data: object }>('GET', '/api/session/active')).data ?? {})
		),
	demandes: async (appeler, dossier) =>
		(
			await appeler<{
				data: {
					id: string;
					sessionID: string;
					action: string;
					resources?: string[];
					message?: string;
				}[];
			}>(
				'GET',
				`/api/permission/request?${new URLSearchParams({ 'location[directory]': dossier })}`
			)
		).data.map((d) => ({
			id: d.id,
			session: d.sessionID,
			outil: NOMS_V2[d.action] ?? d.action,
			detail: (d.resources ?? []).filter((r) => r !== '*').join(' ') || (texte(d.message) ?? '')
		})),
	repondre: (appeler, demande, reponse) =>
		appeler('POST', `/api/session/${demande.session}/permission/${demande.id}/reply`, {
			decision: reponse
		})
};

export type Version = 1 | 2;

/** `1.18.19`, `opencode v2.6.7` ; une version illisible se traite comme la dernière connue. */
export const versionDe = (sortie: string): Version =>
	Number(/\b[v ]?(\d+)\.\d+\.\d+/.exec(sortie)?.[1] ?? 2) >= 2 ? 2 : 1;

export const dialecte = (version: Version): Dialecte => (version === 1 ? V1 : V2);
