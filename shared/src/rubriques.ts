import type { Bilingue, Langue } from './langue.ts';

/**
 * Les mots du format : les titres des sections, l'en-tête, les états, les marques. Un suivi se lit dans
 * les deux langues, même mêlées ; il s'écrit dans celle du registre. Le code, lui, ne connaît que les
 * noms de gauche.
 */

export type Rubrique = 'en-cours' | 'ensuite' | 'fait' | 'journal';

export const TITRES: Record<Rubrique, Bilingue> = {
	'en-cours': { fr: 'En cours', en: 'In progress' },
	ensuite: { fr: 'Ensuite', en: 'Next' },
	fait: { fr: 'Fait', en: 'Done' },
	journal: { fr: 'Journal', en: 'Log' }
};

/** L'en-tête : `etat: en-cours` ou `status: in-progress`. */
export const CLES = {
	projet: { fr: 'projet', en: 'project' },
	etat: { fr: 'etat', en: 'status' },
	resume: { fr: 'resume', en: 'summary' }
} as const satisfies Record<string, Bilingue>;
export type Cle = keyof typeof CLES;

const ETATS: Record<string, Bilingue> = {
	idee: { fr: 'idee', en: 'idea' },
	'en-cours': { fr: 'en-cours', en: 'in-progress' },
	'en-pause': { fr: 'en-pause', en: 'paused' },
	'en-ligne': { fr: 'en-ligne', en: 'live' },
	archive: { fr: 'archive', en: 'archived' }
};
export const ETATS_PROJET = Object.keys(ETATS);

const CASES: Record<string, Bilingue> = {
	fait: { fr: 'fait', en: 'done' },
	'a-verifier': { fr: 'a-verifier', en: 'to-verify' },
	ouvert: { fr: 'ouvert', en: 'open' }
};

const BLOQUANT: Bilingue = { fr: 'bloquant', en: 'blocking' };

/** Pour comparer deux titres : sans accents, sans casse, l'apostrophe droite. */
export const plat = (s: string): string =>
	s.normalize('NFD').replace(/\p{M}/gu, '').replace(/’/g, "'").toLowerCase().trim();

function chercher<T extends string>(table: Record<T, Bilingue>, mot: string): T | null {
	const m = plat(mot);
	for (const [cle, noms] of Object.entries(table) as [T, Bilingue][]) {
		if (m === plat(noms.fr) || m === plat(noms.en)) return cle;
	}
	return null;
}

/** « En cours », « In progress » → `en-cours`. */
export const rubriqueDe = (titre: string): Rubrique | null => chercher(TITRES, titre);

/** `paused` → `en-pause` ; un état inconnu reste tel qu'écrit. */
export const etatDe = (etat: string): string => chercher(ETATS, etat) ?? etat;
export const ecrireEtat = (etat: string, langue: Langue): string => ETATS[etat]?.[langue] ?? etat;

/** L'état d'une case, tel qu'une session le nomme : `done` → `fait`. */
export const etatDeCase = (etat: string): string => chercher(CASES, etat) ?? etat;
export const ecrireCase = (etat: string, langue: Langue): string => CASES[etat]?.[langue] ?? etat;
export const nomsDeCases = (langue: Langue): string[] => Object.values(CASES).map((c) => c[langue]);

/** `!blocking` se lit `bloquant`. */
export const drapeauDe = (d: string): string => (d === BLOQUANT.en ? BLOQUANT.fr : d);
export const ecrireDrapeau = (d: string, langue: Langue): string =>
	d === BLOQUANT.fr ? BLOQUANT[langue] : d;

/** L'en-tête d'un suivi, aux noms que le code connaît ; ce qu'il ne connaît pas reste tel quel. */
export function normaliserMeta(meta: Record<string, string>): Record<string, string> {
	const sortie = { ...meta };
	for (const [cle, noms] of Object.entries(CLES)) {
		if (sortie[noms.en] === undefined) continue;
		sortie[cle] ??= sortie[noms.en];
		delete sortie[noms.en];
	}
	if (sortie.etat) sortie.etat = etatDe(sortie.etat);
	return sortie;
}

/** Une date de suivi : « 24/11/2026 » en français, `2026-11-24` en anglais (24/11 s'y lit à l'envers). */
export const DATE = String.raw`(?:\d{2}\/\d{2}\/\d{4}|\d{4}-\d{2}-\d{2})`;

export function lireDate(date: string): { a: number; m: number; j: number } {
	const [x, y, z] = date.split(/[/-]/).map(Number);
	return date.includes('/') ? { j: x, m: y, a: z } : { a: x, m: y, j: z };
}

export function ecrireDate(date: Date, langue: Langue): string {
	const deux = (n: number) => String(n).padStart(2, '0');
	const [j, m, a] = [deux(date.getDate()), deux(date.getMonth() + 1), date.getFullYear()];
	return langue === 'en' ? `${a}-${m}-${j}` : `${j}/${m}/${a}`;
}
