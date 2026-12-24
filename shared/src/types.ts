/** Ce que le hub sert à l'interface. Les dates sont en millisecondes depuis l'époque Unix. */

import type { Humain } from './humain.ts';
import type { Case, Colonne, Note } from './suivi.ts';

export interface Commit {
	date: number;
	hash: string;
	sujet: string;
}

export interface Checkout {
	chemin: string;
	/** `null` : HEAD détachée. */
	branche: string | null;
	/** Le checkout d'où viennent les documents ; les autres sont des worktrees ou des clones. */
	principal: boolean;
	genre: 'principal' | 'worktree' | 'clone';
	amont: string | null;
	avance: number;
	retard: number;
	/** Fichiers modifiés ou non suivis. */
	modifies: number;
	dernierCommit: Commit | null;
}

export interface Depot {
	/** Le dossier du checkout principal. */
	chemin: string;
	origine: string | null;
	brancheDefaut: string | null;
	checkouts: Checkout[];
	nonFusionnees: { nom: string; date: number }[];
}

export type GenreDocument = 'contexte' | 'plan' | 'runbook' | 'doc' | 'memoria' | 'etude' | 'autre';

export interface Document {
	chemin: string;
	/** Relatif au dossier du projet. */
	relatif: string;
	titre: string;
	genre: GenreDocument;
	/** La date « État au » de l'en-tête, en AAAA-MM-JJ. */
	etatAu: string | null;
	modifie: number;
	taille: number;
	ouvertes: number;
	faites: number;
}

export interface Action extends Case {
	geste: boolean;
	bloquant: boolean;
	source: 'suivi' | 'document';
	fichier: string;
	/** Relatif au dossier du projet. */
	relatif: string;
	/** Date de modification du fichier : une case d'un vieux runbook est peut-être caduque. */
	modifie: number;
	projet: string;
}

export interface Souvenir {
	chemin: string;
	nom: string;
	description: string;
	type: string | null;
	modifie: number;
}

/** Les agents que Jean-Claude sait lancer et suivre. */
export type IdAgent = 'claude' | 'opencode';

export interface AgentPresent {
	id: IdAgent;
	nom: string;
}

/** Un modèle à qui confier une session : `id` est ce que l'agent attend, `nom` ce qu'on en montre. */
export interface Modele {
	id: string;
	nom: string;
}

export interface Transcript {
	agent: IdAgent;
	sessionId: string;
	/** Son fichier ; pour OpenCode, qui les range dans une base, `opencode:<id>`. */
	chemin: string;
	debut: number | null;
	modifie: number;
	/** 0 : la taille ne se sait pas (OpenCode). */
	taille: number;
	premierMessage: string | null;
	dernierMessage: string | null;
	plateforme: string | null;
	/** Le dossier de ~/.claude/projects d'où il vient ; pour OpenCode, son dossier de travail. */
	dossierClaude: string;
}

/** Ce qu'une session demande la permission de faire, quand l'agent accepte une réponse d'ici. */
export interface Permission {
	id: string;
	/** `bash`, `edit`… */
	outil: string;
	/** La commande, le fichier. */
	detail: string;
}

export interface SessionVive {
	agent: IdAgent;
	/** 0 : pas de processus à elle (OpenCode les fait vivre dans un seul serveur). */
	pid: number;
	/** `interactive` (un terminal, l'app Claude) ou `bg` (d'arrière-plan, lancée par Jean-Claude). */
	kind: string | null;
	/** L'identifiant d'une session d'arrière-plan : son terminal s'ouvre, elle s'arrête. */
	jobId: string | null;
	/** Pour une session d'arrière-plan, son état : `working`, `blocked`, `done`… */
	etatAgent: string | null;
	permission: Permission | null;
	sessionId: string;
	nom: string | null;
	cwd: string;
	projet: string | null;
	/** `busy`, `idle`… tel que l'agent l'écrit. */
	statut: string | null;
	depuis: number | null;
	debut: number | null;
	/** Identifiant Remote Control, et le lien pour l'ouvrir dans Claude. */
	bridge: string | null;
	lien: string | null;
	dernierMessage: string | null;
}

export interface DossierClaude {
	nom: string;
	chemin: string;
	souvenirs: number;
	transcripts: number;
	modifie: number;
}

export interface Compteurs {
	documents: number;
	actionsOuvertes: number;
	gestes: number;
	bloquants: number;
	souvenirs: number;
	transcripts: number;
	sessionsVives: number;
	nonFusionnees: number;
	modifies: number;
	nonPousses: number;
	checkouts: number;
}

export interface ResumeProjet {
	id: string;
	nom: string;
	groupe: string;
	dossier: string;
	archive: boolean;
	versionne: boolean;
	/** Depuis l'en-tête du suivi, s'il existe. */
	etat: string | null;
	resume: string | null;
	aUnSuivi: boolean;
	derniereActivite: number | null;
	compteurs: Compteurs;
}

export interface SuiviLu {
	meta: Record<string, string>;
	/** Toutes les cases du suivi, faites comprises. */
	cases: Case[];
	journal: Note[];
	modifie: number;
}

/** Une ligne de la main courante : une note du journal d'un projet. */
export interface NoteProjet extends Note {
	projet: string;
	nom: string;
	/** La date en millisecondes, pour trier (minuit UTC). */
	jour: number;
}

export interface Projet extends ResumeProjet {
	suivi: SuiviLu | null;
	depots: Depot[];
	documents: Document[];
	actions: Action[];
	souvenirs: Souvenir[];
	transcripts: Transcript[];
	sessions: SessionVive[];
	dossiersClaude: string[];
	/** Le chemin du fichier de suivi, qu'il existe ou non. */
	fichierSuivi: string;
}

export interface Sante {
	ok: true;
	version: string;
	passage: number | null;
	duree: number | null;
	projets: number;
}

/** Ce que l'interface sait du registre et des réglages du hub : à qui elle parle, ce qu'elle peut. */
export interface Reglages extends Humain {
	/** Le dossier des suivis, tel qu'on l'affiche : `~/documents/suivi`. */
	suivi: string;
	/** Le hub peut lancer des sessions. */
	sessions: boolean;
	/** Les agents installés sur sa machine ; le premier est celui d'office. */
	agents: AgentPresent[];
}

/** Ce que Jean-Claude lancerait pour une action : à relire avant de lancer. */
export interface Lancement {
	projet: string;
	action: string | null;
	agent: IdAgent;
	/** Le dossier choisi, ou `null` si aucun ne va (sans la confiance de Claude Code, disparu). */
	dossier: string | null;
	/** Les dossiers essayés, dans l'ordre (le worktree de la branche, le projet). */
	candidats: string[];
	branche: string | null;
	nom: string;
	consigne: string;
	modes: string[];
	mode: string;
	/** Ceux que l'agent propose ; sans choix, il prend le sien. */
	modeles: Modele[];
}

/** Une action du suivi, telle que le tableau la montre. */
export interface TicketTableau {
	/** `null` : une case écrite à la main, pas encore identifiée ; elle se lit mais ne se déplace pas. */
	id: string | null;
	ligne: number;
	texte: string;
	colonne: Colonne;
	geste: boolean;
	bloquant: boolean;
	branche: string | null;
	/** Son lien mène à une section précise d'un runbook. */
	marche: boolean;
}

/** Une ligne du tableau : un projet et ses actions. */
export interface VoieTableau {
	id: string;
	nom: string;
	groupe: string;
	/** La dernière écriture de son suivi. */
	modifie: number;
	tickets: TicketTableau[];
	/** Les actions faites, dont `tickets` ne porte que les dernières. */
	faites: number;
	/** Parmi elles, les gestes humains. */
	gestesFaits: number;
}

export interface SectionDocument {
	titre: string;
	ancre: string;
	niveau: number;
	ligne: number;
}

/** Le détail d'une action : la section du runbook que son lien désigne. */
export interface Marche {
	lien: string | null;
	/**
	 * `section` : la marche à suivre ; `runbook` : le lien mène au fichier entier, ou à une ancre
	 * qui n'y est plus ; `perdu` : aucun fichier ; `url` ; `sans-lien`.
	 */
	sorte: 'section' | 'runbook' | 'perdu' | 'url' | 'sans-lien';
	source: {
		chemin: string;
		relatif: string;
		/** La branche du worktree où il a été lu, s'il ne vient pas du checkout principal. */
		branche: string | null;
		modifie: number;
		/** L'interface peut ouvrir le fichier entier. */
		ouvrable: boolean;
	} | null;
	titre: SectionDocument | null;
	markdown: string | null;
	/** La section continue dans le fichier. */
	suite: boolean;
	/** Pour `runbook` : les sections où chercher. */
	sections: SectionDocument[];
}

/**
 * Ce qu'une session est lancée pour faire : mener l'action, en écrire la marche à suivre, ou écrire le
 * premier suivi d'un projet.
 */
export type ButLancement = 'mener' | 'marche' | 'amorcer';
