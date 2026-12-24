import { de, type Humain } from '@jc/shared/humain.ts';
import { selon, type Bilingue, type Langue } from '@jc/shared/langue.ts';

/**
 * Ce que l'installation écrit hors de Jean-Claude : la règle et le skill donnés à Claude Code, le hook,
 * l'unité systemd, le registre. Des textes purs, montrés avant d'être écrits, dans la langue des suivis.
 */

/** Pour qui, et où : `suivi` tel qu'on l'affiche (`~/suivi`). */
export interface Pour {
	h: Humain;
	suivi: string;
	port: number;
}

/** Les marques de notre bloc dans le CLAUDE.md, reconnues dans les deux langues. */
export const DEBUT: Bilingue = {
	fr: '<!-- jean-claude : début (écrit par `pnpm installer`, retiré par `pnpm desinstaller`) -->',
	en: '<!-- jean-claude: start (written by `pnpm installer`, removed by `pnpm uninstaller`) -->'
};
export const FIN: Bilingue = { fr: '<!-- jean-claude : fin -->', en: '<!-- jean-claude: end -->' };

/** Le titre de la règle, écrite par l'installation ou à la main : on le reconnaît dans les deux cas. */
export const TITRE_REGLE: Bilingue = {
	fr: '# Le suivi des projets (Jean-Claude)',
	en: '# Project tracking (Jean-Claude)'
};

/** Le nom du skill, donc de sa commande : `/suivi`, `/tracking`. */
export const NOM_SKILL: Bilingue = { fr: 'suivi', en: 'tracking' };

export function regle(pour: Pour): string {
	return pour.h.langue === 'en' ? regleEn(pour) : regleFr(pour);
}

function regleEn({ h, suivi }: Pour): string {
	const [marque] = h.humains;
	return `${TITRE_REGLE.en}

Jean-Claude keeps the tracking of every project: its status and what is left to do, in
\`${suivi}/<project>.md\`. When a session starts, a hook gives it the id of its project and what is left
to do there.

- **The tracking does not lie.** When an action moves forward, say so with the tools of the MCP server
  \`suivi\`, along with the commit: \`check\` with the proof (commit, merge request, version), \`add\` what
  is left or what you discover, \`note\` at the end of the session what was done.
- \`done\` only for what you have seen working; written but not tried (compiled, not run on the device,
  not deployed): \`to-verify\`.
- A step only ${h.nom} can do (merging, deploying, a secret, a decision): \`add\` with
  \`who: ["${marque}"]\`, and the exact command in the runbook \`link\` points to.
- An action fits on one line; the details go in a runbook of the project.
- Never write in \`${suivi}\` by hand from a session: use the tools, which commit and keep the ids.
- The rules of a project (its \`AGENTS.md\`, its \`CLAUDE.md\`) add to these.
`;
}

function regleFr({ h, suivi }: Pour): string {
	const [marque] = h.humains;
	return `${TITRE_REGLE.fr}

Jean-Claude tient le suivi de chaque projet : son état et ce qu'il reste à faire, dans
\`${suivi}/<projet>.md\`. Au démarrage, un hook donne à la session l'identifiant de son projet et son
reste à faire.

- **Le suivi ne ment pas.** Quand une action avance, le dire avec les outils MCP \`suivi\`, dans le même
  mouvement que le commit : \`cocher\` avec la preuve (commit, MR, version), \`ajouter\` ce qui reste ou ce
  qu'on découvre, \`noter\` en fin de session ce qui a été fait.
- \`fait\` seulement pour ce qu'on a vu marcher ; écrit mais pas essayé (compilé, pas lancé sur
  l'appareil, pas déployé) : \`a-verifier\`.
- Un geste que seul ${h.nom} peut faire (fusionner, déployer, un secret, une décision) : \`ajouter\` avec
  \`qui: ["${marque}"]\`, la commande exacte dans le runbook pointé par \`lien\`.
- Une action tient en une ligne ; le détail va dans un runbook du projet.
- Ne jamais écrire dans \`${suivi}\` à la main depuis une session : passer par les outils, qui
  commitent et gardent les identifiants.
- Les règles d'un projet (son \`AGENTS.md\`, son \`CLAUDE.md\`) s'ajoutent à celles-ci.
`;
}

export function skill(pour: Pour): string {
	return pour.h.langue === 'en' ? skillEn(pour) : skillFr(pour);
}

function skillEn({ h, suivi }: Pour): string {
	const [marque] = h.humains;
	return `---
name: ${NOM_SKILL.en}
description: Brings the Jean-Claude tracking of the current project (${suivi}/<project>.md) up to date: checks off what the session finished with its proof, adds what is left and the steps only ${h.nom} can do, notes the session in the log; or writes the tracking file of a project that has none. Use when the user says /${NOM_SKILL.en}, "update the tracking", "where does this project stand", or asks to set up a project's tracking.
---

# Bring the tracking up to date

For each project, Jean-Claude keeps its status and what is left to do. Write only with the tools of the
MCP server \`suivi\` (they commit in \`${suivi}\` and keep the ids).

## 1. Find the project

Its id is in the context given at the start ("Project \`x\`"). Otherwise: \`projects\` with \`cwd\` set to
the current folder.

## 2. Read

\`read\` with the project: the tracking file, then the git state (unmerged branches, uncommitted and
unpushed work), the open checkboxes of the runbooks and plans, the agent's memory, the latest sessions.

## 3a. The project has a tracking file: keep it true

Compare it with what the session really did (the conversation, \`git log\` on the branches it touched):

- an action finished and **seen working** → \`check\` with \`proof\` (the short commit, the merge request,
  the version); written but not tried → \`check\` with \`state: "to-verify"\`;
- what is left, what was discovered → \`add\`, one line starting with a verb, the details in a runbook
  through \`link\`; a step only ${h.nom} can do → \`who: ["${marque}"]\`, \`section: "${h.gestes}"\`;
- an action that no longer makes sense → \`remove\` with the reason;
- the project changed status (live, paused) → \`status\`;
- last, \`note\` in one sentence what the session did.

Check nothing off on a guess: without proof, leave it open and say so.

## 3b. The project has no tracking file: write it

Write the whole file, then \`write_tracking\`:

\`\`\`markdown
---
status: in-progress        # idea · in-progress · paused · live · archived
summary: One sentence that says what the project is.
---

# Project name

## In progress
- [ ] What has been started (an open branch, a batch under way) ~the-branch → runbooks/x.md

## ${h.gestes}
- [ ] What only ${h.nom} can do @${marque} !blocking

## Next
- [ ] What is planned but not started

## Done
- [x] The last two or three milestones, dated, with their commit
\`\`\`

The sources, most trusted first: the git state (an unmerged branch is work in progress; unpushed work is
a step for a human), the recent runbooks and plans (their open checkboxes, their "As of" date), the
agent's memory, the latest sessions. A checkbox in an old runbook may be out of date: take it only if
nothing says it is settled. Invent nothing: a doubt is written "to check" in the action's text. A project
without activity for months: \`status: paused\` and few actions.
`;
}

function skillFr({ h, suivi }: Pour): string {
	const [marque] = h.humains;
	return `---
name: ${NOM_SKILL.fr}
description: Fait le point du suivi Jean-Claude du projet courant (${suivi}/<projet>.md) — coche ce que la session a fini avec sa preuve, ajoute ce qui reste et les gestes ${de(h.nom)}, note la session dans le journal ; ou amorce le suivi d'un projet qui n'en a pas. Use when the user says /suivi, « fais le point », « mets le suivi à jour », « où en est ce projet », or asks to seed a project's suivi.
---

# Faire le point du suivi

Jean-Claude tient, pour chaque projet, son état et ce qu'il reste à faire. On n'écrit qu'avec les outils
MCP \`suivi\` (ils commitent dans \`${suivi}\` et gardent les identifiants).

## 1. Trouver le projet

L'identifiant est dans le contexte de démarrage (« Projet \`x\` »). Sinon : \`projets\` avec \`cwd\` égal au
dossier courant.

## 2. Lire

\`lire\` avec le projet : le suivi, puis l'état git (branches non fusionnées, non commité, non poussé),
les cases ouvertes des runbooks et des plans, la mémoire de Claude Code, les dernières sessions.

## 3a. Le projet a un suivi : le tenir

Comparer avec ce que la session a réellement fait (la conversation, \`git log\` des branches touchées) :

- une action finie et **vue marcher** → \`cocher\` avec \`preuve\` (le commit court, la MR, la version) ;
  écrite mais pas essayée → \`cocher\` avec \`etat: "a-verifier"\` ;
- ce qui reste, ce qu'on a découvert → \`ajouter\`, une ligne à l'infinitif, le détail dans un runbook
  via \`lien\` ; un geste que seul ${h.nom} peut faire → \`qui: ["${marque}"]\`, \`section: "${h.gestes}"\` ;
- une action devenue sans objet → \`retirer\` avec la raison ;
- l'état du projet a changé (mis en ligne, en pause) → \`etat\` ;
- en dernier, \`noter\` en une phrase ce que la session a fait.

Ne rien cocher par supposition : sans preuve, laisser ouvert et le dire.

## 3b. Le projet n'a pas de suivi : l'amorcer

Écrire le suivi entier, puis \`ecrire_suivi\` :

\`\`\`markdown
---
etat: en-cours        # idee · en-cours · en-pause · en-ligne · archive
resume: Une phrase : ce qu'est le projet.
---

# Nom du projet

## En cours
- [ ] Ce qui est commencé (une branche ouverte, un lot en cours) ~la-branche → runbooks/x.md

## ${h.gestes}
- [ ] Ce que seul ${h.nom} peut faire @${marque} !bloquant

## Ensuite
- [ ] Ce qui est prévu sans être commencé

## Fait
- [x] Les deux ou trois derniers jalons, datés, avec leur commit
\`\`\`

Les sources, par ordre de confiance : l'état git (une branche non fusionnée est du travail en cours ;
du non poussé, un geste), les runbooks et plans récents (leurs cases ouvertes, leur date « État au »),
la mémoire de Claude Code, les dernières sessions. Une case d'un vieux runbook peut être caduque : la
reprendre seulement si rien ne dit qu'elle est réglée. Rien d'inventé : un doute s'écrit « à vérifier »
dans le texte de l'action. Un projet sans activité depuis des mois : \`etat: en-pause\` et peu d'actions.
`;
}

export const adresseMcp = (port: number) => `http://127.0.0.1:${port}/mcp`;

/** Le hook de démarrage : muet si le hub ne tourne pas, deux secondes au plus. */
export const commandeHook = (port: number) =>
	`curl -sf --max-time 2 -X POST --data-binary @- http://127.0.0.1:${port}/local/contexte || true`;

export function groupeHook(port: number, langue: Langue) {
	return {
		hooks: [
			{
				type: 'command',
				command: commandeHook(port),
				timeout: 5,
				statusMessage: selon(langue)(
					'Jean-Claude : le suivi du projet',
					'Jean-Claude: the tracking of the project'
				)
			}
		]
	};
}

/** La première ligne du plugin : à elle, on reconnaît le nôtre. */
export const ENTETE_PLUGIN: Bilingue = {
	fr: '// Écrit par `pnpm installer` (Jean-Claude), retiré par `pnpm desinstaller`.',
	en: '// Written by `pnpm installer` (Jean-Claude), removed by `pnpm uninstaller`.'
};

/**
 * Le branchement d'OpenCode : un plugin à lui, sans toucher à `opencode.json`. Le contexte se lit une fois
 * par session, comme le hook de Claude Code : s'il changeait à chaque case cochée, un modèle local relirait
 * tout ce qui le suit. Un seul fichier pour les deux versions : la 1 appelle `server`, la 2 `setup`.
 */
export function pluginOpenCode(port: number, langue: Langue): string {
	const t = selon(langue);
	return `${ENTETE_PLUGIN[langue]}
const HUB = 'http://127.0.0.1:${port}';

${t('// Ce qui reste à faire dans le projet, demandé au hub ; rien s’il ne tourne pas.', '// What is left to do in the project, asked from the hub; nothing if it is not running.')}
const contexte = (dossier) =>
	fetch(\`\${HUB}/local/contexte?cwd=\${encodeURIComponent(dossier)}\`, {
		signal: AbortSignal.timeout(2000)
	}).then(
		(r) => (r.ok ? r.text() : ''),
		() => ''
	);

${t('// Une fois par session : un texte qui change ferait tout relire au modèle.', '// Once per session: a text that changes would make the model read everything again.')}
const contextes = new Map();
const pour = (session, dossier) => {
	if (!contextes.has(session)) contextes.set(session, contexte(dossier));
	return contextes.get(session);
};

${t('// Le serveur MCP « suivi » ; un serveur de ce nom déjà réglé passe devant.', '// The MCP server "suivi"; a server of that name already set up comes first.')}
const suivi = { type: 'remote', url: \`\${HUB}/mcp\` };

// OpenCode 1
const server = async ({ directory }) => ({
	config: async (config) => {
		config.mcp = { suivi, ...config.mcp };
	},
	'experimental.chat.system.transform': async ({ sessionID }, { system }) => {
		const texte = sessionID && (await pour(sessionID, directory));
		if (texte) system.push(texte);
	}
});

// OpenCode 2
const setup = async (ctx) => {
	await ctx.mcp.transform((mcp) => {
		if (!mcp.get('suivi')) mcp.set('suivi', { ...suivi, oauth: false, codemode: false });
	});
	await ctx.session.hook('context', async (event) => {
		const texte = event.sessionID && (await pour(event.sessionID, ctx.location.directory));
		if (texte) event.system.push({ type: 'text', text: texte });
	});
};

export default { id: 'jean-claude', server, setup };
`;
}

/** Une chaîne YAML entre guillemets : du JSON en est toujours une. */
const yaml = (s: string) => (/^[\p{L}\p{N}_~/.-]+$/u.test(s) ? s : JSON.stringify(s));

export function registreNeuf(h: Humain, racines: { chemin: string; groupe: string }[]): string {
	const dossiers = (chemin: string, groupe: string) =>
		racines
			.map((r) => `  - ${chemin}: ${yaml(r.chemin)}\n    ${groupe}: ${yaml(r.groupe)}`)
			.join('\n');
	if (h.langue === 'en') {
		return `# Jean-Claude's registry: who does the human steps, and where the projects are.
# The format: docs/format.en.md, in Jean-Claude's folder.
# The language of the tracking files, and of what the sessions read.
language: en
humans: [${h.humains.map(yaml).join(', ')}]
name: ${yaml(h.nom)}
# The section where the steps for a human are written.
steps: ${yaml(h.gestes)}

# Every folder in a root is a project.
roots:
${dossiers('path', 'group')}

# The folders of ~/.claude/projects not to report as having no project (prefixes).
claude_ignores: [-tmp-]

# What the discovery cannot guess, by project id (\`pnpm discover\` lists them).
projects: {}
`;
	}
	return `# Le registre de Jean-Claude : qui fait les gestes, et où sont les projets.
# Le format : docs/format.md, dans le dossier de Jean-Claude.
humains: [${h.humains.map(yaml).join(', ')}]
nom: ${yaml(h.nom)}
gestes: ${yaml(h.gestes)}

# Chaque dossier d'une racine est un projet.
racines:
${dossiers('chemin', 'groupe')}

# Les dossiers de ~/.claude/projects à ne pas signaler comme sans projet (préfixes).
claude_ignores: [-tmp-]

# Ce que la découverte ne devine pas, par identifiant (\`pnpm decouvrir\` les liste).
projets: {}
`;
}

/** La première ligne de l'unité : à elle, on reconnaît la nôtre. */
export const ENTETE_UNITE: Bilingue = {
	fr: '# Écrite par `pnpm installer` : la relancer après un changement de Node ou de dossier.',
	en: '# Written by `pnpm installer`: run it again after a change of Node or of folder.'
};

/** Pour une valeur entre guillemets d'une unité systemd : `%` et `"` y ont un sens. */
const unitaire = (s: string) => `"${s.replace(/%/g, '%%').replace(/(["\\])/g, '\\$1')}"`;

export function unite(
	o: {
		depot: string;
		node: string;
		chemins: string[];
		environnement: Record<string, string>;
	},
	langue: Langue
): string {
	const t = selon(langue);
	const plus = Object.entries(o.environnement)
		.map(([k, v]) => `Environment=${unitaire(`${k}=${v}`)}\n`)
		.join('');
	return `${ENTETE_UNITE[langue]}
[Unit]
Description=${t('Jean-Claude, le suivi des projets', 'Jean-Claude, project tracking')}
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=${o.depot.replace(/%/g, '%%')}
ExecStart=${unitaire(o.node)} hub/src/main.ts
${t("# Le PATH de systemd est court : le hub a besoin de node, git, python3 et de l'agent.", '# The PATH of systemd is short: the hub needs node, git, python3 and the agent.')}
Environment=${unitaire(`PATH=${o.chemins.join(':')}`)}
${plus}${t("# Les réglages (port, réseau, dossier du suivi) sont dans ~/.config/jean-claude/reglages.env.\n# Un manque de mémoire dans une commande du hub n'arrête pas le hub.", '# The settings (port, network, tracking folder) are in ~/.config/jean-claude/reglages.env.\n# Running out of memory in a command of the hub does not stop the hub.')}
OOMPolicy=continue
Restart=on-failure
RestartSec=5
NoNewPrivileges=yes

[Install]
WantedBy=default.target
`;
}
