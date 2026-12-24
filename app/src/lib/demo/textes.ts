import type { Langue } from '@jc/shared/langue.ts';
import { langue } from '../i18n/index.ts';

/**
 * Ce que dit la démonstration, dans les deux langues : son bandeau, sa visite, et ce que disent ses
 * sessions jouées. À part de l'interface, pour ne rien laisser d'elle dans la construction du hub.
 */
const fr = {
	titre: 'Démonstration',
	ou: '\u00a0: des projets inventés, dans ton navigateur',
	fin: '. Rien n’est envoyé.',
	recommencer: 'Recommencer',
	essayer: 'À essayer',
	toutVu: 'tout est vu',
	essaye: ' (essayé)',
	rangerVisite: 'Ranger ces fiches',
	visite: {
		marche: 'Tire la fiche qui bloque Potager : ses commandes se copient, étape par étape',
		deplacement: 'Range une fiche du Serveur de la maison : glisse-la, ou ouvre-la ; ça s’annule',
		session: 'Lance une session sur une fiche, et regarde-la passer dans « À vérifier »'
	},

	version: 'démonstration',
	racine: 'projets',
	suivi: 'suivi',
	commit: 'docs: tenir le README à jour',
	orphelin: '-home-alice-essais-gravure',
	permission: 'Autoriser ? La réponse se donne ici, ou au-dessus du terminal.',
	accordee: 'C’est lancé, et le service répond. Les journaux sont rangés.',
	refusee: 'D’accord, je n’y touche pas. Dis-moi comment tu préfères faire.',
	jouee: 'Démonstration : cette session est jouée, aucun modèle n’y répond.',
	premier: (action: string) => `L’action à mener : « ${action} »`,
	dernier: 'C’est écrit, les tests passent, et la fiche est à jour.',
	lancee: (nom: string, sur: string, ou: string) => `Session « ${nom} » lancée${sur} (${ou})`,
	modele: (nom: string) => `modèle ${nom}`,
	sur: (id: string) => ` sur ^${id}`,
	jeLis: 'Je lis les documents, les branches et l’historique.',
	suiviEcrit:
		'Le suivi est écrit. Je n’ai rien changé dans le projet. Relis-le : j’ai pu me tromper d’étape.',
	ouvertes: (n: number) => `J’ai lu le suivi : ${n} actions ouvertes. Par laquelle je commence ?`,
	jeLisLaction: 'Je lis le suivi, puis le code autour de cette action.',
	gestes: { fichier: 'runbooks/gestes.md', titre: '# Les gestes\n' },
	marcheEcrite: (chemin: string) =>
		`La marche à suivre est écrite dans ${chemin}, et la fiche y mène. À toi de la faire.`,
	tests: 'C’est écrit. Je lance les tests.',
	bougee: 'La fiche a bougé pendant que je travaillais : je m’arrête là.',
	verts: (commit: string) => `\`${commit}\`, tests verts`,
	resteAVoir: (id: string) => `^${id} écrit par une session, tests verts ; reste à le voir marcher`,
	pasVu:
		'Écrit, les tests passent. Je ne l’ai pas vu marcher : la fiche est dans « À vérifier », avec le commit.',
	finirBranche: (branche: string) => `Finir la branche ${branche}`,
	suiviAmorce: 'Suivi écrit par une session, d’après les documents et les branches',
	suite: 'Ici, une vraie session reprendrait avec ta réponse. Celle-ci s’arrête là.',
	/** Ce qu'écrit une session jouée quand on lui demande la marche à suivre d'un geste. */
	marche: (action: string) => `## ${action}

Écrite par une session jouée. Une vraie aurait cherché les commandes dans le code et l’historique du
projet, sans rien lancer.

\`\`\`sh
# 1. Voir où en est le projet
git status --short && git log --oneline -5

# 2. Faire le geste
echo "la commande exacte serait ici"
\`\`\`

C’est fait quand la fiche peut dire à quoi on le voit.
`,
	erreurs: {
		fichier: 'fichier inconnu',
		route: 'route inconnue',
		projet: 'projet inconnu',
		sansSuivi: 'pas encore de suivi',
		methode: 'méthode refusée',
		etape: (vers: string) => `étape inconnue « ${vers} »`,
		action: (id: string) => `aucune action ^${id} dans ce suivi`,
		session: 'session inconnue'
	}
};

export type TextesDemo = typeof fr;

const en: TextesDemo = {
	titre: 'Demo',
	ou: ': made-up projects, in your browser',
	fin: '. Nothing is sent.',
	recommencer: 'Start over',
	essayer: 'Try this',
	toutVu: 'all seen',
	essaye: ' (tried)',
	rangerVisite: 'Put these cards away',
	visite: {
		marche: 'Pull out the card blocking Vegetable patch: its commands copy, one step at a time',
		deplacement: 'Move a card of Home server: drag it, or open it; it can be undone',
		session: 'Start a session on a card, and watch the card move to “To verify”'
	},

	version: 'demo',
	racine: 'projects',
	suivi: 'tracking',
	commit: 'docs: keep the README up to date',
	orphelin: '-home-alice-engraving-tests',
	permission: 'Allow it? Answer here, or above the terminal.',
	accordee: 'Done, and the service answers. The logs are tidy.',
	refusee: 'All right, I leave it alone. Tell me how you would rather do it.',
	jouee: 'Demo: this session is played, no model answers here.',
	premier: (action) => `The action to carry out: “${action}”`,
	dernier: 'It is written, the tests pass, and the card is up to date.',
	lancee: (name, on, how) => `Session "${name}" started${on} (${how})`,
	modele: (name) => `model ${name}`,
	sur: (id) => ` on ^${id}`,
	jeLis: 'I am reading the documents, the branches and the history.',
	suiviEcrit:
		'The tracking file is written. I changed nothing in the project. Read it over: I may have put a card in the wrong stage.',
	ouvertes: (n) => `I read the tracking file: ${n} open actions. Which one do I start with?`,
	jeLisLaction: 'I am reading the tracking file, then the code around this action.',
	gestes: { fichier: 'runbooks/steps.md', titre: '# Steps for a human\n' },
	marcheEcrite: (path) =>
		`The instructions are written in ${path}, and the card leads to them. The rest is yours.`,
	tests: 'It is written. I am running the tests.',
	bougee: 'The card moved while I was working: I stop here.',
	verts: (commit) => `\`${commit}\`, tests green`,
	resteAVoir: (id) => `^${id} written by a session, tests green; still to be seen working`,
	pasVu:
		'Written, and the tests pass. I have not seen it working: the card is in “To verify”, with the commit.',
	finirBranche: (branch) => `Finish the branch ${branch}`,
	suiviAmorce: 'Tracking file written by a session, from the documents and the branches',
	suite: 'Here, a real session would go on with your answer. This one stops there.',
	marche: (action) => `## ${action}

Written by a played session. A real one would have looked for the commands in the project's code and
history, without running anything.

\`\`\`sh
# 1. See where the project stands
git status --short && git log --oneline -5

# 2. Do the step
echo "the exact command would be here"
\`\`\`

It is done when the card can say how you can tell.
`,
	erreurs: {
		fichier: 'unknown file',
		route: 'unknown route',
		projet: 'unknown project',
		sansSuivi: 'not tracked yet',
		methode: 'method refused',
		etape: (to) => `unknown stage "${to}"`,
		action: (id) => `no action ^${id} in this tracking file`,
		session: 'unknown session'
	}
};

export const textesDe = (l: Langue): TextesDemo => (l === 'en' ? en : fr);
/** Dans la langue de l'interface : la démonstration n'a pas d'autre registre. */
export const textes = (): TextesDemo => textesDe(langue);
