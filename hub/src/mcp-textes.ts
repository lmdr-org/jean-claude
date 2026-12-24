import { de, type Humain } from '@jc/shared/humain.ts';
import type { Langue } from '@jc/shared/langue.ts';
import { ecrireEtat, ETATS_PROJET, nomsDeCases } from '@jc/shared/rubriques.ts';

/**
 * Ce que le serveur MCP `suivi` dit de lui aux sessions, dans la langue des suivis. Les noms anglais des
 * outils et de leurs champs sont des alias : un appel se comprend dans les deux langues, quelle que soit
 * celle du registre (une session a pu lire l'ancienne liste).
 */

export const OUTILS = {
	projets: 'projects',
	lire: 'read',
	ajouter: 'add',
	cocher: 'check',
	lier: 'link',
	retirer: 'remove',
	etat: 'status',
	noter: 'note',
	ecrire_suivi: 'write_tracking'
} as const;
export type Outil = keyof typeof OUTILS;

const CHAMPS: Record<string, string> = {
	projet: 'project',
	groupe: 'group',
	texte: 'text',
	qui: 'who',
	bloquant: 'blocking',
	branche: 'branch',
	lien: 'link',
	preuve: 'proof',
	raison: 'reason',
	resume: 'summary',
	remplacer: 'replace'
};
/** `state` d'une case, `status` d'un projet : le même champ `etat` en français. */
const ALIAS: Record<string, string> = {
	...Object.fromEntries(Object.entries(CHAMPS).map(([fr, en]) => [en, fr])),
	state: 'etat',
	status: 'etat'
};

export function outilDe(nom: string): Outil | null {
	if (Object.hasOwn(OUTILS, nom)) return nom as Outil;
	return (Object.entries(OUTILS).find(([, en]) => en === nom)?.[0] as Outil | undefined) ?? null;
}

export function champsDe(args: Record<string, unknown>): Record<string, unknown> {
	return Object.fromEntries(
		Object.entries(args).map(([k, v]) => [Object.hasOwn(ALIAS, k) ? ALIAS[k] : k, v])
	);
}

/** Le nom d'un outil ou d'un champ tel que la session le connaît. */
export const nomme = (mot: string, langue: Langue): string =>
	langue === 'en' ? (OUTILS[mot as Outil] ?? CHAMPS[mot] ?? mot) : mot;

const ecrit = {
	readOnlyHint: false,
	destructiveHint: false,
	idempotentHint: false,
	openWorldHint: false
};
const lecture = { readOnlyHint: true, openWorldHint: false };
const refait = { ...ecrit, idempotentHint: true };
const detruit = { ...ecrit, destructiveHint: true };

export interface TextesMcp {
	/** Le titre du serveur. */
	titre: string;
	/** Ce que chaque session lit en se branchant : à qui sont les gestes, et où vit le suivi. */
	instructions: string;
	outils: unknown[];
}

function francais(h: Humain, suivi: string): TextesMcp {
	const projet = {
		type: 'string',
		description:
			"L'identifiant du projet (`projets` les liste ; le hook de démarrage donne celui du projet courant)."
	};
	return {
		titre: 'Jean-Claude, le suivi des projets',
		instructions: `Jean-Claude tient le suivi des projets de cette machine : l'état de chacun et ce qu'il reste à faire, une case par action, dans ${suivi}/<projet>.md. Le hook de démarrage donne l'identifiant du projet courant et son reste à faire.

- Quand une action est finie : \`cocher\` avec sa preuve (commit, MR, date de mise en ligne). \`fait\` seulement pour ce qu'on a vu marcher ; écrit mais pas essayé (compilé, pas lancé sur l'appareil, pas déployé) : \`a-verifier\`.
- Ce qui reste, ce qu'on découvre : \`ajouter\`, une action par ligne, le détail dans un runbook (\`lien\`). Un geste réservé à ${h.nom} (fusionner, déployer, un secret, une décision) : \`qui: ["${h.humains[0]}"]\`, avec dans \`lien\` la section du runbook qui dit comment (\`runbooks/x.md#la-section\`, les commandes exactes en blocs \`sh\`) : c'est ce que ${h.nom} lit en ouvrant le ticket. Le lien d'une action se change avec \`lier\`.
- En fin de session : \`noter\` ce qui a été fait, en une phrase.
- N'écris jamais dans ${suivi} à la main : passe par ces outils, qui commitent.`,
		outils: [
			{
				name: 'projets',
				title: 'Les projets suivis',
				description:
					'Les projets suivis, une ligne chacun (identifiant, nom, groupe, état, suivi ou non). Avec `cwd` : le projet de ce dossier seulement.',
				inputSchema: {
					type: 'object',
					properties: {
						cwd: { type: 'string', description: 'Un dossier : rend le projet qui le contient.' },
						groupe: { type: 'string', description: 'Un groupe du registre.' }
					}
				},
				annotations: lecture
			},
			{
				name: 'lire',
				title: 'Lire un suivi',
				description:
					"Le suivi d'un projet, puis ce qui sert à l'écrire ou à le tenir : l'état git (branches non fusionnées, non commité, non poussé), les cases ouvertes des runbooks et des plans, les documents et leur date « État au », la mémoire de Claude Code, les dernières sessions.",
				inputSchema: { type: 'object', properties: { projet }, required: ['projet'] },
				annotations: lecture
			},
			{
				name: 'ajouter',
				title: 'Ajouter une action',
				description: 'Ajoute une action au suivi (le crée s’il manque) et rend son identifiant.',
				inputSchema: {
					type: 'object',
					properties: {
						projet,
						texte: {
							type: 'string',
							description: 'Une ligne : ce qu’il faut faire, à l’infinitif.'
						},
						section: {
							type: 'string',
							description: `« En cours » (défaut), « ${h.gestes} », « Ensuite », ou une autre.`
						},
						qui: {
							type: 'array',
							items: { type: 'string' },
							description: `["${h.humains[0]}"] pour un geste humain, ["agent"] pour une session.`
						},
						bloquant: { type: 'boolean', description: 'Bloque le reste du projet.' },
						branche: {
							type: 'string',
							description: 'La branche ou le worktree où se fait le travail.'
						},
						lien: {
							type: 'string',
							description: `Le détail : un chemin relatif au dossier du projet (runbooks/x.md#section) ou une URL. Pour un geste ${de(h.nom)}, la section exacte : l'interface l'affiche avec ses commandes à copier.`
						}
					},
					required: ['projet', 'texte']
				},
				annotations: ecrit
			},
			{
				name: 'cocher',
				title: 'Cocher une action',
				description:
					'Marque une action : `fait` (vu marcher ; elle descend dans « Fait », datée, avec sa preuve), `a-verifier` (écrite, pas vue marcher), ou `ouvert` (la rouvrir).',
				inputSchema: {
					type: 'object',
					properties: {
						projet,
						id: { type: 'string', description: "L'identifiant de l'action, sans le ^." },
						etat: { type: 'string', enum: nomsDeCases('fr'), description: 'Défaut : fait.' },
						preuve: {
							type: 'string',
							description: 'Le commit, la MR, la version : ce qui prouve que c’est fait.'
						}
					},
					required: ['projet', 'id']
				},
				annotations: refait
			},
			{
				name: 'lier',
				title: "Changer le lien d'une action",
				description:
					"Pose ou remplace le lien d'une action vers sa marche à suivre : la section d'un runbook (`runbooks/x.md#la-section`). Dit si la section se lit.",
				inputSchema: {
					type: 'object',
					properties: {
						projet,
						id: { type: 'string', description: "L'identifiant de l'action, sans le ^." },
						lien: {
							type: 'string',
							description: 'Un chemin relatif au dossier du projet, avec son ancre, ou une URL.'
						}
					},
					required: ['projet', 'id', 'lien']
				},
				annotations: refait
			},
			{
				name: 'retirer',
				title: 'Retirer une action',
				description:
					'Retire une action ajoutée par erreur ou devenue sans objet. Une action faite se coche, elle ne se retire pas.',
				inputSchema: {
					type: 'object',
					properties: { projet, id: { type: 'string' }, raison: { type: 'string' } },
					required: ['projet', 'id', 'raison']
				},
				annotations: detruit
			},
			{
				name: 'etat',
				title: "L'état d'un projet",
				description: `Change l'état du projet (${ETATS_PROJET.join(', ')}) ou son résumé d'une phrase.`,
				inputSchema: {
					type: 'object',
					properties: {
						projet,
						etat: { type: 'string', enum: ETATS_PROJET },
						resume: { type: 'string', description: 'Une phrase : ce qu’est le projet.' }
					},
					required: ['projet']
				},
				annotations: refait
			},
			{
				name: 'noter',
				title: 'Noter dans le journal',
				description: 'Une ligne datée en tête du journal du projet : ce que la session a fait.',
				inputSchema: {
					type: 'object',
					properties: { projet, texte: { type: 'string' } },
					required: ['projet', 'texte']
				},
				annotations: ecrit
			},
			{
				name: 'ecrire_suivi',
				title: 'Écrire un suivi entier',
				description: `Enregistre un suivi complet en Markdown (l'amorçage). Le format : un en-tête \`---\` avec \`projet\`, \`etat\` et \`resume\`, un titre \`# Nom\`, puis les sections \`## En cours\`, \`## ${h.gestes}\`, \`## Ensuite\`, \`## Fait\`, chaque action sur une ligne \`- [ ] texte @qui !bloquant ~branche → lien\`. Les identifiants sont posés par Jean-Claude. Refuse d'écraser un suivi existant sans \`remplacer\`.`,
				inputSchema: {
					type: 'object',
					properties: {
						projet,
						markdown: { type: 'string' },
						remplacer: { type: 'boolean', description: 'Écraser le suivi existant. Défaut : non.' }
					},
					required: ['projet', 'markdown']
				},
				annotations: detruit
			}
		]
	};
}

function anglais(h: Humain, suivi: string): TextesMcp {
	const project = {
		type: 'string',
		description:
			"The project's id (`projects` lists them; the start-up hook gives the current project's)."
	};
	const id = { type: 'string', description: "The action's id, without the ^." };
	const etats = ETATS_PROJET.map((e) => ecrireEtat(e, 'en'));
	return {
		titre: 'Jean-Claude, project tracking',
		instructions: `Jean-Claude tracks the projects on this machine: where each one stands and what is left to do, one checkbox per action, in ${suivi}/<project>.md. The start-up hook gives the current project's id and what is left to do in it.

- When an action is finished: \`check\` it with its proof (commit, merge request, release date). \`done\` only for what you have seen working; written but not tried (compiled, not run on the device, not deployed): \`to-verify\`.
- What is left, what you discover: \`add\`, one action per line, the details in a runbook (\`link\`). A step only ${h.nom} can do (merge, deploy, a secret, a decision): \`who: ["${h.humains[0]}"]\`, with in \`link\` the runbook section that says how (\`runbooks/x.md#the-section\`, the exact commands in \`sh\` blocks): that is what ${h.nom} reads when opening the card. Change an action's link with \`link\`.
- At the end of a session: \`note\` what was done, in one sentence.
- Never write in ${suivi} by hand: use these tools, which commit.`,
		outils: [
			{
				name: 'projects',
				title: 'Tracked projects',
				description:
					'The projects, one line each (id, name, group, status, tracked or not). With `cwd`: only the project of that folder.',
				inputSchema: {
					type: 'object',
					properties: {
						cwd: { type: 'string', description: 'A folder: returns the project that contains it.' },
						group: { type: 'string', description: 'A group from the registry.' }
					}
				},
				annotations: lecture
			},
			{
				name: 'read',
				title: "Read a project's tracking file",
				description:
					"A project's tracking file, then what helps to write it or keep it true: the git state (unmerged branches, uncommitted and unpushed work), the open checkboxes of the runbooks and plans, the documents and their “As of” date, the agent's memory, the latest sessions.",
				inputSchema: { type: 'object', properties: { project }, required: ['project'] },
				annotations: lecture
			},
			{
				name: 'add',
				title: 'Add an action',
				description:
					'Adds an action to the tracking file (creates the file if it is missing) and returns its id.',
				inputSchema: {
					type: 'object',
					properties: {
						project,
						text: {
							type: 'string',
							description: 'One line: what to do, starting with a verb.'
						},
						section: {
							type: 'string',
							description: `"In progress" (default), "${h.gestes}", "Next", or another one.`
						},
						who: {
							type: 'array',
							items: { type: 'string' },
							description: `["${h.humains[0]}"] for a step only a human can do, ["agent"] for a session.`
						},
						blocking: { type: 'boolean', description: 'Blocks the rest of the project.' },
						branch: {
							type: 'string',
							description: 'The branch or worktree where the work happens.'
						},
						link: {
							type: 'string',
							description: `The details: a path relative to the project folder (runbooks/x.md#section) or a URL. For a step only ${h.nom} can do, the exact section: the interface shows it with its commands ready to copy.`
						}
					},
					required: ['project', 'text']
				},
				annotations: ecrit
			},
			{
				name: 'check',
				title: 'Check an action off',
				description:
					'Marks an action: `done` (seen working; it moves to “Done”, dated, with its proof), `to-verify` (written, not seen working), or `open` (reopens it).',
				inputSchema: {
					type: 'object',
					properties: {
						project,
						id,
						state: { type: 'string', enum: nomsDeCases('en'), description: 'Default: done.' },
						proof: {
							type: 'string',
							description: 'The commit, the merge request, the release: what proves it is done.'
						}
					},
					required: ['project', 'id']
				},
				annotations: refait
			},
			{
				name: 'link',
				title: "Change an action's link",
				description:
					'Sets or replaces the link from an action to its instructions: a section of a runbook (`runbooks/x.md#the-section`). Says whether the section can be read.',
				inputSchema: {
					type: 'object',
					properties: {
						project,
						id,
						link: {
							type: 'string',
							description: 'A path relative to the project folder, with its anchor, or a URL.'
						}
					},
					required: ['project', 'id', 'link']
				},
				annotations: refait
			},
			{
				name: 'remove',
				title: 'Remove an action',
				description:
					'Removes an action added by mistake or no longer relevant. A finished action is checked off, not removed.',
				inputSchema: {
					type: 'object',
					properties: { project, id: { type: 'string' }, reason: { type: 'string' } },
					required: ['project', 'id', 'reason']
				},
				annotations: detruit
			},
			{
				name: 'status',
				title: "A project's status",
				description: `Changes the project's status (${etats.join(', ')}) or its one-sentence summary.`,
				inputSchema: {
					type: 'object',
					properties: {
						project,
						status: { type: 'string', enum: etats },
						summary: { type: 'string', description: 'One sentence: what the project is.' }
					},
					required: ['project']
				},
				annotations: refait
			},
			{
				name: 'note',
				title: 'Write in the log',
				description: "A dated line at the top of the project's log: what the session did.",
				inputSchema: {
					type: 'object',
					properties: { project, text: { type: 'string' } },
					required: ['project', 'text']
				},
				annotations: ecrit
			},
			{
				name: 'write_tracking',
				title: 'Write a whole tracking file',
				description: `Saves a complete tracking file in Markdown (the first one of a project). The format: a \`---\` front matter with \`project\`, \`status\` and \`summary\`, a title \`# Name\`, then the sections \`## In progress\`, \`## ${h.gestes}\`, \`## Next\`, \`## Done\`, each action on one line \`- [ ] text @who !blocking ~branch → link\`. Jean-Claude sets the ids. Refuses to overwrite an existing file without \`replace\`.`,
				inputSchema: {
					type: 'object',
					properties: {
						project,
						markdown: { type: 'string' },
						replace: { type: 'boolean', description: 'Overwrite the existing file. Default: no.' }
					},
					required: ['project', 'markdown']
				},
				annotations: detruit
			}
		]
	};
}

export const textesMcp = (h: Humain, suivi: string): TextesMcp =>
	h.langue === 'en' ? anglais(h, suivi) : francais(h, suivi);
