/**
 * La grammaire des cases à cocher et des fichiers de suivi (voir docs/format.md).
 *
 * Une même ligne se lit dans un suivi et dans n'importe quel Markdown (runbook, plan) : les
 * runbooks portent déjà des `- [ ]` et des sections « Gestes de … ».
 */

import { DATE, drapeauDe, normaliserMeta, rubriqueDe } from './rubriques.ts';

export type EtatCase = 'ouvert' | 'fait' | 'a-verifier';

export interface Case {
	etat: EtatCase;
	/** Le libellé, sans les marques. */
	texte: string;
	/** La ligne après la case, telle qu'écrite. */
	brut: string;
	/** `@camille`, `@agent` : en minuscules, sans l'arobase. */
	qui: string[];
	/** `!bloquant` (ou `!blocking`) : sans le point d'exclamation. */
	drapeaux: string[];
	/** `~feat/x` : la branche ou le worktree. */
	branche: string | null;
	/** `→ runbooks/x.md` ou une URL. */
	lien: string | null;
	/** `^k3f9` en fin de ligne. */
	id: string | null;
	/** Numéro de ligne dans le fichier, à partir de 1. */
	ligne: number;
	/** Le titre le plus proche au-dessus. */
	section: string | null;
	/** La section `##` qui la contient, même sous un sous-titre : celle du tableau et des écritures. */
	rubrique: string | null;
	/** 0 à la racine, 1 pour une sous-case, etc. */
	niveau: number;
}

export interface Note {
	/** « 24/11/2026 » ou `2026-11-24`, tel qu'écrit. */
	date: string;
	texte: string;
}

export interface Suivi {
	meta: Record<string, string>;
	cases: Case[];
	/** La section « Journal » : une ligne datée par session, la plus récente en tête. */
	journal: Note[];
}

const NOTE = new RegExp(String.raw`^\s*[-*]\s+(${DATE})\s*:\s*(.+)$`);

/** Les lignes `- JJ/MM/AAAA : texte` de la section « Journal ». */
export function lireJournal(texte: string): Note[] {
	const notes: Note[] = [];
	let dedans = false;
	for (const ligne of texte.split(/\r?\n/)) {
		const t = /^(#{1,2})\s+(.+?)\s*#*\s*$/.exec(ligne);
		if (t) {
			dedans = t[1] === '##' && rubriqueDe(t[2]) === 'journal';
			continue;
		}
		if (!dedans) continue;
		const m = NOTE.exec(ligne);
		if (m) notes.push({ date: m[1], texte: m[2].trim() });
	}
	return notes;
}

const CASE = /^(\s*)[-*+] \[([ xX~])\] (.+)$/;
const TITRE = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
const CLOTURE = /^\s*(`{3,}|~{3,})/;

const ID = /\s\^([a-z0-9]{3,12})\s*$/;
const QUI = /(^|\s)@([\p{L}\p{N}_-]+)/gu;
// Un drapeau commence par une lettre : « MR !12 » est une MR de GitLab, pas une marque.
const DRAPEAU = /(^|\s)!(\p{L}[\p{L}\p{N}_-]*)/gu;
const BRANCHE = /(^|\s)~([A-Za-z][\w./-]*)/g;
const LIEN = /(^|\s)→\s*((?:~\/)?[\w./-]+\.md(?:#[\p{L}\p{N}_-]+)?|https?:\/\/\S+)/gu;

/**
 * Les marques d'une case, pour qui les lit ailleurs : la vue d'un fichier les colore comme
 * l'accueil. Sauf pour `id` (en fin de ligne, son seul groupe est l'identifiant), le groupe 1 est
 * le blanc qui précède la marque et le groupe 2 la marque sans son signe.
 */
export const MARQUES = {
	id: ID,
	qui: QUI,
	drapeau: DRAPEAU,
	branche: BRANCHE,
	lien: LIEN
} as const;

/** Les marques ne comptent pas dans le code : on les cherche sur une copie où il est blanchi. */
export function masquerCode(texte: string): string {
	return texte.replace(/`[^`]*`/g, (m) => ' '.repeat(m.length));
}

interface Plage {
	debut: number;
	fin: number;
}

function chercher(masque: string, motif: RegExp, plages: Plage[]): string[] {
	const trouves: string[] = [];
	for (const m of masque.matchAll(motif)) {
		const debut = (m.index ?? 0) + m[1].length;
		plages.push({ debut, fin: (m.index ?? 0) + m[0].length });
		trouves.push(m[2]);
	}
	return trouves;
}

function retirer(texte: string, plages: Plage[]): string {
	let sortie = '';
	let curseur = 0;
	for (const p of [...plages].sort((a, b) => a.debut - b.debut)) {
		if (p.debut < curseur) continue;
		sortie += texte.slice(curseur, p.debut);
		curseur = p.fin;
	}
	sortie += texte.slice(curseur);
	return sortie.replace(/\s{2,}/g, ' ').trim();
}

/** Lit une ligne ; `null` si ce n'est pas une case. */
export function lireCase(
	ligne: string,
	numero: number,
	section: string | null,
	rubrique: string | null = section
): Case | null {
	const m = CASE.exec(ligne);
	if (!m) return null;
	const [, retrait, marque, brut] = m;
	const etat: EtatCase = marque === ' ' ? 'ouvert' : marque === '~' ? 'a-verifier' : 'fait';

	let corps = brut;
	let id: string | null = null;
	const mId = ID.exec(' ' + corps);
	if (mId) {
		id = mId[1];
		corps = (' ' + corps).slice(0, mId.index).trim();
	}

	const masque = masquerCode(corps);
	const plages: Plage[] = [];
	const qui = chercher(masque, QUI, plages).map((q) => q.toLowerCase());
	const drapeaux = chercher(masque, DRAPEAU, plages).map((d) => drapeauDe(d.toLowerCase()));
	const branches = chercher(masque, BRANCHE, plages);
	const liens = chercher(masque, LIEN, plages);

	return {
		etat,
		texte: retirer(corps, plages),
		brut,
		qui,
		drapeaux,
		branche: branches[0] ?? null,
		lien: liens[0] ?? null,
		id,
		ligne: numero,
		section,
		rubrique,
		niveau: Math.floor(retrait.replace(/\t/g, '  ').length / 2)
	};
}

/**
 * Toutes les cases d'un Markdown, hors blocs de code.
 * `decalage` : le nombre de lignes avant `texte` dans le fichier (un en-tête retiré).
 */
export function extraireCases(texte: string, decalage = 0): Case[] {
	const cases: Case[] = [];
	let section: string | null = null;
	let rubrique: string | null = null;
	let cloture: string | null = null;
	const lignes = texte.split(/\r?\n/);
	for (let i = 0; i < lignes.length; i++) {
		const ligne = lignes[i];
		const c = CLOTURE.exec(ligne);
		if (c) {
			if (cloture === null) cloture = c[1][0];
			else if (c[1][0] === cloture) cloture = null;
			continue;
		}
		if (cloture !== null) continue;
		const t = TITRE.exec(ligne);
		if (t) {
			section = t[2];
			if (t[1].length <= 2) rubrique = t[2];
			continue;
		}
		const k = lireCase(ligne, i + 1 + decalage, section, rubrique);
		if (k) cases.push(k);
	}
	return cases;
}

export interface Entete {
	meta: Record<string, string>;
	corps: string;
	/** Lignes occupées par l'en-tête, délimiteurs compris. */
	lignes: number;
}

/**
 * L'en-tête entre deux `---` : une clé par ligne, et un niveau d'imbrication
 * (`metadata:` puis `  type: x` donne `metadata.type`), comme dans la mémoire de Claude Code.
 */
export function lireEntete(texte: string): Entete {
	const lignes = texte.split(/\r?\n/);
	if (lignes[0]?.trim() !== '---') return { meta: {}, corps: texte, lignes: 0 };
	const fin = lignes.indexOf('---', 1);
	if (fin < 0) return { meta: {}, corps: texte, lignes: 0 };

	const meta: Record<string, string> = {};
	let parent: string | null = null;
	for (const ligne of lignes.slice(1, fin)) {
		if (!ligne.trim() || ligne.trimStart().startsWith('#')) continue;
		const m = /^(\s*)([\w.-]+):\s*(.*)$/.exec(ligne);
		if (!m) continue;
		const [, retrait, cle, brute] = m;
		const valeur = nettoyer(brute);
		if (retrait.length === 0) {
			parent = valeur === '' ? cle : null;
			if (valeur !== '') meta[cle] = valeur;
		} else if (parent) {
			meta[`${parent}.${cle}`] = valeur;
		}
	}
	return { meta, corps: lignes.slice(fin + 1).join('\n'), lignes: fin + 1 };
}

function nettoyer(valeur: string): string {
	let v = valeur.trim();
	if (/^["']/.test(v)) {
		const q = v[0];
		const fin = v.lastIndexOf(q);
		if (q === '"' && fin > 0) {
			try {
				return JSON.parse(v.slice(0, fin + 1)) as string;
			} catch {
				// Pas du JSON : on retire les guillemets, simplement.
			}
		}
		return fin > 0 ? v.slice(1, fin) : v.slice(1);
	}
	v = v.replace(/\s+#.*$/, '');
	return v.trim();
}

export function lireSuivi(texte: string): Suivi {
	const { meta, corps, lignes } = lireEntete(texte);
	return {
		meta: normaliserMeta(meta),
		cases: extraireCases(corps, lignes),
		journal: lireJournal(corps)
	};
}

/** Un geste humain : un humain nommé, ou une section qui parle de gestes ou de lui. */
export function estGeste(c: Case, humains: string[]): boolean {
	if (c.qui.some((q) => humains.includes(q))) return true;
	if (c.qui.includes('agent')) return false;
	const s = c.section?.toLowerCase() ?? '';
	// Le nom en mot entier : « Eva » n'est pas dans « Évaluation », « Moi » pas dans « le mois ».
	const mots = s.split(/[^\p{L}\p{N}_-]+/u);
	return s.includes('geste') || s.includes('manual step') || humains.some((h) => mots.includes(h));
}

/** Les étapes d'une action, dans l'ordre du tableau. */
export const COLONNES = ['ensuite', 'en-cours', 'a-toi', 'a-verifier', 'fait'] as const;
export type Colonne = (typeof COLONNES)[number];

/**
 * L'étape d'une action du suivi : la case le dit d'abord (`[x]`, `[~]`), puis la section `##` qui la
 * contient. Dans une section à part, un geste humain attend l'humain, le reste attend son tour.
 */
export function colonneDe(c: Case, humains: string[]): Colonne {
	if (c.etat === 'fait') return 'fait';
	if (c.etat === 'a-verifier') return 'a-verifier';
	const r = c.rubrique ? rubriqueDe(c.rubrique) : null;
	if (r === 'en-cours' || r === 'ensuite') return r;
	return estGeste({ ...c, section: c.rubrique }, humains) ? 'a-toi' : 'ensuite';
}
