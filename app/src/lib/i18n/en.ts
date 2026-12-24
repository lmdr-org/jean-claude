import type { Textes } from './fr.ts';

/** The interface in English: the same shape as `fr.ts`, checked by the compiler. */

const n = (x: number, one: string, many = one + 's') => `${x} ${x === 1 ? one : many}`;

export const en: Textes = {
	langue: { nom: 'English', autre: 'Lire en français', sigle: 'FR' },
	fermer: 'Close',
	annuler: 'Cancel',
	cite: (text) => `“${text}”`,

	nav: {
		vues: 'Views',
		maintenant: 'Now',
		plannings: 'Boards',
		allerAu: 'Go to a project’s board',
		allerPlace: 'Go to a board…',
		fiche: 'Card',
		etatAu: (date) => `As of ${date}`,
		relu: (when) => `read ${when}`,
		injoignable: 'hub unreachable',
		relire: 'Read again now',
		relecture: 'Reading again',
		theme: (label) => `Change theme (${label})`,
		themes: { systeme: 'system theme', clair: 'light theme', sombre: 'dark theme' },
		ficheNeuve: 'A new card'
	},

	erreurs: {
		lien: 'You need the link',
		titre: (status) => `Error ${status}`,
		sansJeton: 'You need the link that carries the token.',
		jetonRefuse: 'The token was refused.',
		passage: (error) => `The hub’s last pass failed: ${error}`,
		projetInconnu: (id) => `No project “${id}” in the hub’s list.`,
		quelFichier: 'Which file?',
		aide: [
			'On the machine where Jean-Claude runs, in its folder, ',
			' gives the address of the interface with its token. Open it once: this browser keeps it from then on.'
		],
		commandeLien: 'pnpm url'
	},

	etapes: {
		ensuite: 'Next',
		'en-cours': 'In progress',
		'a-toi': 'Yours',
		'a-verifier': 'To verify',
		fait: 'Done'
	},
	etats: {
		idee: 'idea',
		'en-cours': 'in progress',
		'en-pause': 'paused',
		'en-ligne': 'live',
		archive: 'archived'
	},

	temps: { instant: 'just now', ilya: / ago$/ },

	maintenant: {
		attendent: 'Sessions waiting for you',
		aucuneSession: 'No session is waiting for an answer.',
		bloque: 'What is blocking',
		autres: (x) => (x === 1 ? 'the other one' : `the ${x} others`),
		rienNeBloque: 'Nothing is blocking, anywhere.',
		travaillent: 'Sessions at work',
		travaille: (agent) => `${agent} is working:`,
		gestes: 'Your steps, by board',
		aToiSur: (yours, of) => `${yours} yours of ${of}`,
		autresPlannings: (x) => (x === 1 ? 'the other board' : `the ${x} other boards`),
		aucunGeste: 'No step is waiting for you.'
	},

	commencer: {
		titre: 'To start',
		trouves: (x, sessions) =>
			(x === 1 ? 'One project found, not tracked yet' : `${x} projects found, none tracked yet`) +
			': a tracking file says what is left to do, one card per action. Open the one you have in mind' +
			(sessions
				? ': a session can write its tracking file from the code and the history, or you add the first card.'
				: ' and add its first card.'),
		voir: (x) => `See ${x === 1 ? 'the project' : `all ${x} projects`}`,
		aucun: ['No project found. The folders to look in are the ', ' of '],
		aucunFin: ': fix them, then read again.',
		racines: 'roots'
	},

	plannings: {
		filtrer: 'Filter projects',
		projet: 'Project',
		etat: 'Status',
		activite: 'Activity',
		bloquant: 'blocking',
		bloque: 'blocked',
		sessionOuverte: 'open session',
		aucun: (filter) => `No project matches “${filter}”.`,
		archives: (shown, x) => `${shown ? 'Hide' : 'Show'} the archives (${x})`,
		mainCourante: 'Log',
		douze: 'The last twelve',
		toutes: (x) => `All (${x})`,
		journalVide: 'The sessions have noted nothing in the log yet.',
		horsProjet: 'Outside projects',
		horsProjetAide: [
			'Claude Code folders that belong to no project: sessions opened at the root. To attach one: ',
			' in '
		],
		anciensChemins: 'former_paths',
		sessions: (x) => n(x, 'session'),
		projets: (x) => n(x, 'project')
	},

	projet: {
		touche: (when) => `touched ${when}`,
		branches: (x) => n(x, 'unmerged branch', 'unmerged branches'),
		tAttend: (name) => `${name ?? 'a session'} is waiting for you`,
		travaillent: (x) => n(x, 'session at work', 'sessions at work'),
		onglets: 'The project',
		planning: 'Board',
		dossier: 'Details'
	},

	planning: {
		vues: { tout: 'All', toi: 'Yours', bloquant: 'Blocking' },
		quelles: 'Which cards',
		chercher: 'Find a card',
		vide: {
			ensuite: 'Nothing planned for later.',
			'en-cours': 'Nothing in progress.',
			'a-toi': 'Nothing here is waiting for you alone.',
			'a-verifier': 'Nothing to verify.',
			fait: 'Nothing done yet.'
		},
		aucuneFiche: 'No card matches.',
		toutesFaites: (x) => `all ${x} done, in the details`,
		ajouterDans: (stage) => `Add a card in “${stage}”`,
		colonne: 'The column to show',
		estDans: (id, stage) => `^${id} is in “${stage}”.`,
		revenue: (id, stage) => `^${id} is back${stage ? ` in “${stage}”` : ''}.`,
		ajoutee: (id, stage) => `^${id} is added${stage ? ` in “${stage}”` : ''}.`,
		disparue: 'This card is no longer on the board.',
		fermerAvis: 'Close this notice',
		archive: 'Archived project',
		archiveAide: 'Its board is put away. Its details can still be read.',
		ouvrirDossier: 'Open the details',
		pasEncore: 'No board yet',
		pasEncoreAide: (sessions) =>
			'This project is not tracked yet. ' +
			(sessions
				? 'A session can write its tracking file from the code, the documents and the history; otherwise, your first card creates it'
				: 'The first card creates its tracking file') +
			', in ',
		faireEcrire: 'Have a session write it'
	},

	fiche: {
		marcheAttend: 'It comes with instructions',
		sansId: 'Written by hand, not yet given an id by the hub',
		faite: 'done',
		geste: (name) => `for ${name}`,
		pourSession: 'for a session',
		remettre: 'Put back (Esc)',
		remettreLong: 'Put the card back in its column',
		bloque: 'it blocks the rest',
		branche: 'branch',
		preuve: 'The proof, if you have one: commit, pull request, version',
		fait: 'Done, seen working',
		pasVu: 'Not seen working',
		rouvrir: 'Reopen',
		ranger: 'Move',
		rouvrirDans: 'Reopen in',
		rangerDans: 'Move to',
		dans: (stage) => `to ${stage}`,
		session: 'Session',
		sessionAide: 'Start a session on this card',
		ecrireMarche: 'Write the instructions',
		ecrireMarcheAide: 'Have a session write the instructions'
	},

	marche: {
		titre: 'Instructions',
		touchee: (when) => `touched ${when}`,
		worktree: ['· read in the worktree ', ', not merged'],
		lecture: 'Reading the runbook…',
		cestElle: 'Are these the instructions?',
		garder: 'Keep this link',
		autre: 'Another section',
		continue: 'The section goes on',
		lireFin: 'read the rest in the file',
		dansFichier: ' in the file',
		deuxPoints: ':',
		ancreAbsente: ['The section ', ' is no longer in this runbook.'],
		entier: 'The link leads to the whole runbook. ',
		quelle: 'Which section holds the instructions?',
		sansSection: 'This file has no section: read it as a whole.',
		perdu: ['The link ', ' leads to no file.'],
		pasPlus: 'Nothing more than what is on this card.',
		pasEcrite: (sessions) =>
			`Not written yet: all we know is on the card.${sessions ? ' A session can write them.' : ''}`,
		pasPourToi: 'An action for a session, not for you.',
		tableau: 'Table',
		copier: 'copy',
		copie: 'copied',
		copiee: 'Command copied',
		copieRefusee: 'The browser refuses to copy: the command is selected, press Ctrl+C.'
	},

	nouvelle: {
		planning: 'Board',
		choisir: 'choose a project',
		lecture: 'reading the projects…',
		fiche: 'The card',
		place: 'One action, starting with a verb',
		etape: 'Stage',
		bloque: 'It blocks the rest',
		ecriture: 'Writing…',
		ajouter: 'Add the card'
	},

	lanceur: {
		lancee: (folder) => `started in ${folder}`,
		terminal: 'Terminal',
		ouvrir: 'Open in Claude',
		lienArrive: 'the Claude link is on its way…',
		preparation: 'Preparing…',
		agent: 'Agent',
		mode: 'Permission mode',
		modele: 'Model',
		modeleDoffice: 'default',
		modes: {
			plan: 'It reads and proposes, and writes nothing.',
			ask: 'It asks before writing or running a command: you answer from here.',
			build: 'It follows the permissions of your OpenCode configuration.'
		},
		dans: (folder) => `in ${folder}`,
		brancheConsigne: ['· branch ', ' named in the prompt'],
		sansConfiance: [
			'Claude Code trusts no folder of this project. Run ',
			' once in ',
			' and accept, then come back.'
		],
		dossierPerdu: (folder) => `The folder of the project is gone: ${folder}`,
		consigne: 'First prompt',
		lancement: 'Starting…',
		lancer: 'Start'
	},

	action: {
		retirerQuestion: (text) =>
			`Remove “${text}”? An action that is done gets checked off, not removed.`,
		cocher: (text) => `Check off “${text}”`,
		bloquant: '!blocking',
		pasVu: 'not seen working',
		fichierTouche: (when) => `file touched ${when}`,
		lancer: 'start',
		lancerAide: 'Start a session on this action',
		retirer: 'Remove',
		retirerCelle: (text) => `Remove “${text}”`
	},

	session: {
		permission: 'waiting for a permission',
		attend: 'waiting for you',
		travaille: 'working',
		aucunMessage: 'no message',
		demande: (tool) =>
			tool === 'edit'
				? 'It wants to write in'
				: tool === 'bash'
					? 'It wants to run'
					: `It asks for: ${tool}`,
		autoriser: 'Allow',
		refuser: 'Refuse',
		ouvrir: 'Open in Claude',
		ouvrirCelle: (name) => `Open ${name} in Claude`,
		terminal: 'Terminal',
		terminalDe: (name) => `The terminal of ${name}`,
		sansNom: (id) => `Session ${id}`,
		introuvable: 'background session not found: it may have been stopped',
		relie: 'terminal connected',
		connexion: 'connecting…',
		ferme: 'terminal closed',
		coupee: 'The connection to the terminal was closed.',
		rebrancher: 'Reconnect',
		arreter: 'Stop the session',
		arreterQuestion: 'Stop this session? It stops for good; its transcript stays.',
		terminalDeLaSession: 'Terminal of the session',
		note: 'Closing this page detaches the terminal; the session goes on in the background.',
		noteClaude: 'On a phone, the Claude app is more comfortable to answer it.'
	},

	suivi: {
		titre: 'Tracking',
		etat: 'Status',
		resume: 'Summary',
		resumePlace: 'What the project is, in one sentence',
		fichier: 'File',
		ecritA: (time) => `written ${time}`,
		pasEncore: 'not tracked yet: the file is created the first time you save',
		enregistrer: 'Save',
		creer: 'Create the tracking file',
		sessionLibre: 'A session on this project, without a card',
		fait: 'Done'
	},

	dossier: {
		page: (name) => `${name}, details`,
		pasDeResume: 'no summary yet',
		pasSousGit: ' · not under git',
		journal: 'Log',
		sessions: 'Open sessions',
		aucuneSession: 'No open session. A card can start one, and so can the tracking section.',
		sansOrigine: 'no origin',
		parDefaut: '· default ',
		detachee: 'detached HEAD',
		nonCommites: (x) => n(x, 'uncommitted file'),
		aPousser: (x) => `${x} to push`,
		enRetard: (x) => `${x} behind`,
		checkouts: { principal: 'main checkout', worktree: 'worktree', clone: 'clone' },
		pasFusionnees: (branch) => `Not merged into ${branch}`,
		cases: 'Runbook checkboxes',
		casesAide: 'Read in the runbooks, the plans and the studies: they are checked in their file.',
		aucuneCase: 'No open checkbox in the project’s files.',
		documents: 'Documents',
		genres: {
			contexte: 'Context',
			plan: 'Plans',
			runbook: 'Runbooks',
			etude: 'Studies',
			doc: 'Docs',
			memoria: 'Memoria',
			autre: 'Others'
		},
		cochees: (done, total) => `${done}/${total} checked`,
		etatAu: (date) => `as of ${date}`,
		aucunDocument: 'No Markdown in the folder.',
		memoire: 'Claude Code memory',
		souvenir: 'memory',
		lueDans: (folders) => `Read in: ${folders}`,
		aucunSouvenir: 'No memory.',
		passees: 'Past sessions',
		ko: (x) => `${x} KB`,
		dernierMessage: (text) => `last message: “${text}”`,
		huit: 'The last eight',
		toutes: (x) => `All (${x})`,
		aucunePassee: 'No recorded session.'
	},

	fichier: {
		retour: 'Back',
		lignes: (x) => `${n(x, 'line')} · the source, as written`
	}
};
