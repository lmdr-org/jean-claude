import { de } from '@jc/shared/humain.ts';

/**
 * L'interface en français. L'anglais (`en.ts`) a la même forme : une phrase de plus ici ne se compile
 * qu'une fois traduite là-bas. Les phrases qui dépendent d'un nombre ou d'un nom sont des fonctions.
 */

/** « 1 geste », « 3 gestes ». */
const n = (x: number, mot: string, motPluriel = mot + 's') => `${x} ${x > 1 ? motPluriel : mot}`;

export const fr = {
	langue: { nom: 'français', autre: 'Read in English', sigle: 'EN' },
	fermer: 'Fermer',
	annuler: 'Annuler',
	/** Un titre d'onglet : la page, puis l'outil. */
	cite: (texte: string) => `« ${texte} »`,

	nav: {
		vues: 'Les vues',
		maintenant: 'Maintenant',
		plannings: 'Plannings',
		allerAu: 'Aller au planning d’un projet',
		allerPlace: 'Aller au planning…',
		fiche: 'Fiche',
		etatAu: (date: string) => `État au ${date}`,
		relu: (quand: string) => `relu ${quand}`,
		injoignable: 'hub injoignable',
		relire: 'Relire maintenant',
		relecture: 'Relecture en cours',
		theme: (libelle: string) => `Changer de thème (${libelle})`,
		themes: { systeme: 'thème du système', clair: 'thème clair', sombre: 'thème sombre' },
		ficheNeuve: 'Une fiche neuve'
	},

	erreurs: {
		lien: 'Il faut le lien',
		titre: (statut: number) => `Erreur ${statut}`,
		sansJeton: 'Il faut le lien avec le jeton.',
		jetonRefuse: 'Le jeton a été refusé.',
		passage: (erreur: string) => `Le dernier passage du hub a échoué : ${erreur}`,
		projetInconnu: (id: string) => `Aucun projet « ${id} » dans la liste du hub.`,
		quelFichier: 'Quel fichier ?',
		aide: [
			'Sur la machine où tourne Jean-Claude, dans son dossier, ',
			' donne l’adresse de l’interface avec son jeton. Ouvre-la une fois : ce navigateur le garde ensuite.'
		],
		commandeLien: 'pnpm lien'
	},

	etapes: {
		ensuite: 'Ensuite',
		'en-cours': 'En cours',
		'a-toi': 'À toi',
		'a-verifier': 'À vérifier',
		fait: 'Fait'
	},
	etats: {
		idee: 'idée',
		'en-cours': 'en cours',
		'en-pause': 'en pause',
		'en-ligne': 'en ligne',
		archive: 'archivé'
	} as Record<string, string>,

	temps: {
		instant: 'à l’instant',
		/** Ce qu'une colonne étroite n'a pas la place de dire. */
		ilya: /^il y a /
	},

	maintenant: {
		attendent: 'Sessions qui t’attendent',
		aucuneSession: 'Aucune session n’attend de réponse.',
		bloque: 'Ce qui bloque',
		autres: (x: number) => (x === 1 ? 'l’autre' : `les ${x} autres`),
		rienNeBloque: 'Rien ne bloque, nulle part.',
		travaillent: 'Les sessions qui travaillent',
		travaille: (agent: string) => `${agent} travaille :`,
		gestes: 'Tes gestes, par planning',
		aToiSur: (aToi: number, sur: number) => `${aToi} à toi sur ${sur}`,
		autresPlannings: (x: number) => `les ${x} autres plannings`,
		aucunGeste: 'Aucun geste ne t’attend.'
	},

	commencer: {
		titre: 'Pour commencer',
		trouves: (x: number, sessions: boolean) =>
			(x > 1
				? `${x} projets trouvés, et aucun n’a encore de suivi`
				: 'Un projet trouvé, sans suivi pour l’instant') +
			'\u00a0: ce qu’il reste à y faire, une fiche par action. Ouvre celui que tu as en tête' +
			(sessions
				? ' : une session peut écrire son suivi d’après le code et l’historique, ou tu poses la première fiche.'
				: ' et pose sa première fiche.'),
		voir: (x: number) => `Voir les ${n(x, 'projet')}`,
		aucun: ['Aucun projet trouvé. Les dossiers où chercher sont les ', ' de '],
		aucunFin: '\u00a0: corrige-les, puis relis.',
		racines: 'racines'
	},

	plannings: {
		filtrer: 'Filtrer les projets',
		projet: 'Projet',
		etat: 'État',
		activite: 'Activité',
		bloquant: 'bloquant',
		bloque: 'bloqué',
		sessionOuverte: 'session ouverte',
		aucun: (filtre: string) => `Aucun projet ne répond à « ${filtre} ».`,
		archives: (vues: boolean, x: number) => `${vues ? 'Cacher' : 'Voir'} les archives (${x})`,
		mainCourante: 'Main courante',
		douze: 'Les douze dernières',
		toutes: (x: number) => `Toutes (${x})`,
		journalVide: 'Les sessions n’ont encore rien noté au journal.',
		horsProjet: 'Hors projet',
		horsProjetAide: [
			'Des dossiers de Claude Code qui ne tombent dans aucun projet : des sessions ouvertes à la racine. Pour en rattacher un : ',
			' dans '
		],
		anciensChemins: 'anciens_chemins',
		sessions: (x: number) => `${x} sessions`,
		projets: (x: number) => `${x} projets`
	},

	projet: {
		touche: (quand: string) => `touché ${quand}`,
		branches: (x: number) => n(x, 'branche pas fusionnée', 'branches pas fusionnées'),
		tAttend: (nom: string | null) => `${nom ?? 'une session'} t’attend`,
		travaillent: (x: number) => n(x, 'session travaille', 'sessions travaillent'),
		onglets: 'Le projet',
		planning: 'Planning',
		dossier: 'Dossier'
	},

	planning: {
		vues: { tout: 'Tout', toi: 'À toi', bloquant: 'Bloquant' },
		quelles: 'Quelles fiches',
		chercher: 'Chercher une fiche',
		vide: {
			ensuite: 'Rien d’attendu pour plus tard.',
			'en-cours': 'Rien en cours.',
			'a-toi': 'Rien n’attend que toi ici.',
			'a-verifier': 'Rien à vérifier.',
			fait: 'Rien de fait pour l’instant.'
		},
		aucuneFiche: 'Aucune fiche ne répond.',
		toutesFaites: (x: number) => `les ${x} faites, dans le dossier`,
		ajouterDans: (etape: string) => `Ajouter une fiche dans « ${etape} »`,
		colonne: 'La colonne à montrer',
		estDans: (id: string, etape: string) => `^${id} est dans « ${etape} ».`,
		revenue: (id: string, etape: string | null) =>
			`^${id} est revenue${etape ? ` dans « ${etape} »` : ''}.`,
		ajoutee: (id: string, etape: string | null) =>
			`^${id} est ajoutée${etape ? ` dans « ${etape} »` : ''}.`,
		disparue: 'Cette fiche n’est plus dans le planning.',
		fermerAvis: 'Fermer cet avis',
		archive: 'Projet archivé',
		archiveAide: 'Son planning est rangé. Son dossier reste lisible.',
		ouvrirDossier: 'Ouvrir le dossier',
		pasEncore: 'Pas encore de planning',
		pasEncoreAide: (sessions: boolean) =>
			'Ce projet n’a pas encore de suivi. ' +
			(sessions
				? 'Une session peut l’écrire d’après le code, les documents et l’historique ; sinon, ta première fiche le crée'
				: 'La première fiche le crée') +
			', dans ',
		faireEcrire: 'Faire écrire le suivi'
	},

	fiche: {
		marcheAttend: 'Une marche à suivre l’attend',
		sansId: 'Écrite à la main, pas encore identifiée par le hub',
		faite: 'faite',
		geste: (nom: string) => `geste ${de(nom)}`,
		pourSession: 'pour une session',
		remettre: 'Remettre (Échap)',
		remettreLong: 'Remettre la fiche dans sa colonne',
		bloque: 'elle bloque le reste',
		branche: 'branche',
		preuve: 'La preuve, si tu en as une : commit, MR, version',
		fait: 'Fait, vu marcher',
		pasVu: 'Pas vu marcher',
		rouvrir: 'Rouvrir',
		ranger: 'Ranger',
		rouvrirDans: 'Rouvrir dans',
		rangerDans: 'Ranger dans',
		dans: (etape: string) => `dans ${etape}`,
		session: 'Session',
		sessionAide: 'Lancer une session sur cette fiche',
		ecrireMarche: 'Faire écrire la marche',
		ecrireMarcheAide: 'Faire écrire la marche à suivre par une session'
	},

	marche: {
		titre: 'La marche à suivre',
		touchee: (quand: string) => `touchée ${quand}`,
		worktree: ['· lue dans le worktree ', ', pas fusionné'],
		lecture: 'Lecture du runbook…',
		cestElle: 'C’est la marche à suivre ?',
		garder: 'Garder ce lien',
		autre: 'Une autre section',
		continue: 'La section continue',
		lireFin: 'lire la fin dans le fichier',
		dansFichier: ' dans le fichier',
		deuxPoints: '\u00a0:',
		ancreAbsente: ['La section ', ' n’est plus dans ce runbook.'],
		entier: 'Le lien mène au runbook entier. ',
		quelle: 'Quelle section est la marche à suivre ?',
		sansSection: 'Ce fichier n’a pas de section : il se lit en entier.',
		perdu: ['Le lien ', ' ne mène à aucun fichier.'],
		pasPlus: 'Pas d’autre détail que cette fiche.',
		pasEcrite: (sessions: boolean) =>
			`Pas encore écrite : tout ce qu’on sait est sur la fiche.${sessions ? ' Une session peut l’écrire.' : ''}`,
		pasPourToi: 'Une action pour une session, pas pour toi.',
		tableau: 'Tableau',
		copier: 'copier',
		copie: 'copié',
		copiee: 'Commande copiée',
		copieRefusee: 'Le navigateur refuse la copie : la commande est sélectionnée, fais Ctrl+C.'
	},

	nouvelle: {
		planning: 'Planning',
		choisir: 'choisir un projet',
		lecture: 'lecture des projets…',
		fiche: 'La fiche',
		place: 'Une action, à l’infinitif',
		etape: 'Étape',
		bloque: 'Elle bloque le reste',
		ecriture: 'Écriture…',
		ajouter: 'Ajouter la fiche'
	},

	lanceur: {
		lancee: (dossier: string) => `lancée dans ${dossier}`,
		terminal: 'Terminal',
		ouvrir: 'Ouvrir dans Claude',
		lienArrive: 'le lien Claude arrive…',
		preparation: 'Préparation…',
		agent: 'Agent',
		mode: 'Mode de permissions',
		modele: 'Modèle',
		modeleDoffice: 'par défaut',
		/** Ce que veut dire chaque mode d'OpenCode ; ceux de Claude Code portent leur propre nom. */
		modes: {
			plan: 'Il lit et propose, sans rien écrire.',
			ask: 'Il demande avant d’écrire ou de lancer une commande : tu réponds d’ici.',
			build: 'Il suit les permissions de ta configuration d’OpenCode.'
		} as Record<string, string>,
		dans: (dossier: string) => `dans ${dossier}`,
		brancheConsigne: ['· branche ', ' nommée dans la consigne'],
		sansConfiance: [
			'Aucun dossier de ce projet n’a la confiance de Claude Code. Lance ',
			' une fois dans ',
			' et accepte, puis reviens.'
		],
		dossierPerdu: (dossier: string) => `Le dossier du projet n’est plus là : ${dossier}`,
		consigne: 'Consigne de départ',
		lancement: 'Lancement…',
		lancer: 'Lancer'
	},

	action: {
		retirerQuestion: (texte: string) =>
			`Retirer « ${texte} » ? Une action faite se coche, elle ne se retire pas.`,
		cocher: (texte: string) => `Cocher « ${texte} »`,
		bloquant: '!bloquant',
		pasVu: 'pas vu marcher',
		fichierTouche: (quand: string) => `fichier touché ${quand}`,
		lancer: 'lancer',
		lancerAide: 'Lancer une session sur cette action',
		retirer: 'Retirer',
		retirerCelle: (texte: string) => `Retirer « ${texte} »`
	},

	session: {
		permission: 'attend une permission',
		attend: 't’attend',
		travaille: 'travaille',
		aucunMessage: 'aucun message',
		demande: (outil: string) =>
			outil === 'edit'
				? 'Elle veut écrire dans'
				: outil === 'bash'
					? 'Elle veut lancer'
					: `Elle demande : ${outil}`,
		autoriser: 'Autoriser',
		refuser: 'Refuser',
		ouvrir: 'Ouvrir dans Claude',
		ouvrirCelle: (nom: string) => `Ouvrir ${nom} dans Claude`,
		terminal: 'Terminal',
		terminalDe: (nom: string) => `Le terminal de ${nom}`,
		sansNom: (id: string) => `Session ${id}`,
		introuvable: 'session d’arrière-plan introuvable : elle est peut-être arrêtée',
		relie: 'terminal relié',
		connexion: 'connexion…',
		ferme: 'terminal fermé',
		coupee: 'La connexion au terminal s’est fermée.',
		rebrancher: 'Rebrancher',
		arreter: 'Arrêter la session',
		arreterQuestion: 'Arrêter cette session ? Elle s’arrête pour de bon ; son transcript reste.',
		terminalDeLaSession: 'Terminal de la session',
		note: 'Fermer cette page détache le terminal ; la session continue en arrière-plan.',
		noteClaude: 'Au téléphone, l’app Claude est plus confortable pour lui répondre.'
	},

	suivi: {
		titre: 'Le suivi',
		etat: 'État',
		resume: 'Résumé',
		resumePlace: 'Ce qu’est le projet, en une phrase',
		fichier: 'Fichier',
		ecritA: (heure: string) => `écrit à ${heure}`,
		pasEncore: 'pas encore de suivi : il se crée au premier enregistrement',
		enregistrer: 'Enregistrer',
		creer: 'Créer le suivi',
		sessionLibre: 'Une session sur ce projet, sans fiche',
		fait: 'Fait'
	},

	dossier: {
		page: (nom: string) => `${nom}, le dossier`,
		pasDeResume: 'pas encore de résumé',
		pasSousGit: ' · pas sous git',
		journal: 'Journal',
		sessions: 'Sessions ouvertes',
		aucuneSession: 'Aucune session ouverte. Une fiche en lance une, comme le suivi ci-contre.',
		sansOrigine: 'sans origine',
		parDefaut: '· par défaut ',
		detachee: 'HEAD détachée',
		nonCommites: (x: number) => n(x, 'fichier non commité', 'fichiers non commités'),
		aPousser: (x: number) => `${x} à pousser`,
		enRetard: (x: number) => `${x} en retard`,
		checkouts: { principal: 'principal', worktree: 'worktree', clone: 'clone' },
		pasFusionnees: (branche: string) => `Pas fusionnées dans ${branche}`,
		cases: 'Cases des runbooks',
		casesAide:
			'Lues dans les runbooks, les plans et les études : elles se cochent dans leur fichier.',
		aucuneCase: 'Aucune case ouverte dans les fichiers du projet.',
		documents: 'Documents',
		genres: {
			contexte: 'Contexte',
			plan: 'Plans',
			runbook: 'Runbooks',
			etude: 'Études',
			doc: 'Docs',
			memoria: 'Memoria',
			autre: 'Autres'
		},
		cochees: (faites: number, total: number) => `${faites}/${total} cochées`,
		etatAu: (date: string) => `état au ${date}`,
		aucunDocument: 'Aucun Markdown dans le dossier.',
		memoire: 'Mémoire de Claude Code',
		souvenir: 'souvenir',
		lueDans: (dossiers: string) => `Lue dans : ${dossiers}`,
		aucunSouvenir: 'Aucun souvenir.',
		passees: 'Sessions passées',
		ko: (x: number) => `${x} Ko`,
		dernierMessage: (texte: string) => `dernier message : « ${texte} »`,
		huit: 'Les huit dernières',
		toutes: (x: number) => `Toutes (${x})`,
		aucunePassee: 'Aucune session enregistrée.'
	},

	fichier: {
		retour: 'Retour',
		lignes: (x: number) => `${x} lignes · la source, telle qu’écrite`
	}
};

/** Ce que chaque langue doit dire. */
export type Textes = typeof fr;
