import { de, type Humain } from './humain.ts';
import type { Langue } from './langue.ts';

/**
 * Ce qu'on demande à une session lancée depuis le suivi : son nom et sa consigne, à relire avant de
 * lancer. Une session les lit, donc dans la langue des suivis. Les chemins sont déjà écrits comme on les
 * affiche (`~/projets/x`).
 */

/** Un nom de session lisible et court : `verger · Brancher la première image`. */
export function nomDeSession(projet: string, texte: string | null): string {
	const t = (texte ?? 'session').replace(/\s+/g, ' ').trim();
	const coupe = t.length > 48 ? t.slice(0, 47).trimEnd() + '…' : t;
	return `${projet} · ${coupe}`;
}

export const nomDAmorcage = (l: Langue): string =>
	l === 'en' ? 'Write the tracking file' : 'Écrire le suivi';
export const nomDeMarche = (texte: string, l: Langue): string =>
	l === 'en' ? `Instructions: ${texte}` : `Marche à suivre : ${texte}`;

export interface ActionALancer {
	id: string;
	texte: string;
	section: string | null;
	lien: string | null;
	branche: string | null;
}

export interface ProjetALancer {
	id: string;
	nom: string;
	fichierSuivi: string;
}

/** La consigne de départ : l'action, son détail, et la règle du suivi. */
export function consigneDeDepart(
	projet: ProjetALancer,
	action: ActionALancer | null,
	dossier: string,
	brancheHorsDossier: string | null,
	langue: Langue
): string {
	const l: string[] = [];
	if (langue === 'en') {
		l.push(
			`Project "${projet.nom}" (\`${projet.id}\`), Jean-Claude tracking file: ${projet.fichierSuivi}.`
		);
		if (!action) {
			l.push(
				'Read its tracking file with the MCP server `suivi` (tool `read`) and tell me where it stands before you start.'
			);
			return l.join('\n');
		}
		l.push(
			`The action to carry out: "${action.texte}" (^${action.id}${action.section ? `, section ${action.section}` : ''}).`
		);
		if (action.lien) l.push(`Details: ${action.lien}`);
		if (brancheHorsDossier) {
			l.push(`The work happens on the branch \`${brancheHorsDossier}\`; you are in ${dossier}.`);
		}
		l.push(
			`See it through. Once it is done and you have seen it work, check it off with the MCP server \`suivi\` (tool \`check\`, project \`${projet.id}\`, id \`${action.id}\`, with the proof); written but not seen working: \`to-verify\`. Otherwise, say where you stopped and what is missing.`
		);
		return l.join('\n');
	}
	l.push(
		`Projet « ${projet.nom} » (\`${projet.id}\`), suivi Jean-Claude : ${projet.fichierSuivi}.`
	);
	if (!action) {
		l.push(
			'Lis son suivi avec l’outil MCP `suivi` (`lire`) et dis-moi où il en est avant de commencer.'
		);
		return l.join('\n');
	}
	l.push(
		`L'action à mener : « ${action.texte} » (^${action.id}${action.section ? `, section ${action.section}` : ''}).`
	);
	if (action.lien) l.push(`Le détail : ${action.lien}`);
	if (brancheHorsDossier) {
		l.push(`Le travail se fait sur la branche \`${brancheHorsDossier}\` ; tu es dans ${dossier}.`);
	}
	l.push(
		`Mène-la à bien. Quand elle est faite et vue marcher, coche-la avec l'outil MCP \`suivi\` (\`cocher\`, projet \`${projet.id}\`, id \`${action.id}\`, avec la preuve) ; écrite mais pas vue marcher : \`a-verifier\`. Sinon, dis où tu t'arrêtes et ce qui manque.`
	);
	return l.join('\n');
}

/**
 * La consigne d'une session qui écrit la marche à suivre d'un geste, sans le faire : une section
 * d'un runbook, des commandes prêtes à copier, puis le lien posé dans le suivi.
 */
export function consigneDeMarche(
	projet: ProjetALancer,
	action: ActionALancer,
	dossier: string,
	{ nom, langue }: Humain
): string {
	if (langue === 'en') {
		return [
			`Project "${projet.nom}" (\`${projet.id}\`), Jean-Claude tracking file: ${projet.fichierSuivi}. You are in ${dossier}.`,
			`Write the instructions for this step, which only ${nom} can do, without doing it: "${action.texte}" (^${action.id}).`,
			action.lien
				? `Its current link: ${action.lien} (it may be the right runbook without the right section).`
				: 'It has no link yet.',
			'Look for what you need in the code, the runbooks and the history, read-only: do not run anything that deploys, merges, pushes or changes a secret.',
			'In a runbook of the project, give it a section of its own: why, then the steps in order. Put the exact commands in ```sh blocks, each step starting with a comment `# 1. …` and separated by a blank line: the interface shows one "copy" button per step. End with what proves it is done. Say in the text what you could not check.',
			`Then set the link with the MCP server \`suivi\`: \`link\`, project \`${projet.id}\`, id \`${action.id}\`, link \`runbooks/x.md#the-section\`. Do not check the action off: it is for ${nom} to do.`
		].join('\n');
	}
	return [
		`Projet « ${projet.nom} » (\`${projet.id}\`), suivi Jean-Claude : ${projet.fichierSuivi}. Tu es dans ${dossier}.`,
		`Écris la marche à suivre de ce geste ${de(nom)}, sans le faire : « ${action.texte} » (^${action.id}).`,
		action.lien
			? `Son lien actuel : ${action.lien} (le runbook est peut-être le bon, sans la bonne section).`
			: 'Il n’a pas encore de lien.',
		'Cherche ce qu’il faut dans le code, les runbooks et l’historique, en lecture seule : ne lance rien qui déploie, fusionne, pousse ou change un secret.',
		'Dans un runbook du projet, une section à elle : pourquoi, puis les étapes dans l’ordre. Les commandes exactes dans des blocs ```sh, chaque étape commencée par un commentaire `# 1. …` et séparée par une ligne vide : l’interface donne un bouton « copier » par étape. Finis par ce qui prouve que c’est fait. Ce que tu n’as pas pu vérifier, dis-le dans le texte.',
		`Puis pose le lien avec l’outil MCP \`suivi\` : \`lier\`, projet \`${projet.id}\`, id \`${action.id}\`, lien \`runbooks/x.md#la-section\`. Ne coche pas l’action : c’est à ${nom} de la faire.`
	].join('\n');
}

/** La consigne d'une session qui écrit le premier suivi d'un projet, d'après ce qu'il contient. */
export function consigneDAmorcage(projet: ProjetALancer, dossier: string, h: Humain): string {
	if (h.langue === 'en') {
		return [
			`Project "${projet.nom}" (\`${projet.id}\`). You are in ${dossier}. It has no Jean-Claude tracking file yet: write it.`,
			`Start with the MCP server \`suivi\`, tool \`read\` (project \`${projet.id}\`): the git state, the checkboxes of the runbooks and plans, the memory, the latest sessions. Then look in the project for whatever is still unclear, read-only: change no file, run nothing that deploys or pushes.`,
			`Then save it with \`write_tracking\`: a front matter (\`status\`, and \`summary\` in one sentence) and the sections "In progress", "${h.gestes}", "Next", "Done". One action per line, starting with a verb; what only ${h.nom} can do carries \`@${h.humains[0]}\`, and \`!blocking\` if the rest depends on it.`,
			'Few actions, and true ones: an unmerged branch is work in progress, unpushed commits are a step for a human, a checkbox in an old document may be out of date. Invent nothing; write a doubt as "to check" in the text.',
			'End by saying in three lines where the project stands and what looked doubtful.'
		].join('\n');
	}
	return [
		`Projet « ${projet.nom} » (\`${projet.id}\`). Tu es dans ${dossier}. Il n’a pas encore de suivi Jean-Claude : écris-le.`,
		`Lis d’abord l’outil MCP \`suivi\` \`lire\` (projet \`${projet.id}\`) : l’état git, les cases des runbooks et des plans, la mémoire, les dernières sessions. Regarde ensuite dans le projet ce qui reste flou, en lecture seule : ne change aucun fichier, ne lance rien qui déploie ou pousse.`,
		`Puis enregistre avec \`ecrire_suivi\` : un en-tête (\`etat\`, \`resume\` en une phrase) et les sections « En cours », « ${h.gestes} », « Ensuite », « Fait ». Une action par ligne, à l’infinitif ; ce que seul ${h.nom} peut faire porte \`@${h.humains[0]}\`, et \`!bloquant\` si le reste en dépend.`,
		'Peu d’actions, et vraies : une branche pas fusionnée est du travail en cours, du non poussé est un geste, une case d’un vieux document est peut-être caduque. Rien d’inventé ; un doute s’écrit « à vérifier » dans le texte.',
		'Finis en disant en trois lignes où en est le projet et ce qui t’a paru douteux.'
	].join('\n');
}
