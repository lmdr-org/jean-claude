/**
 * Les langues. Deux choix distincts : ce qu'une personne lit dans l'interface se change d'un bouton ; ce
 * qui s'écrit dans un suivi, et ce que les sessions lisent, suit le registre (`langue: en`).
 */
export const LANGUES = ['fr', 'en'] as const;
export type Langue = (typeof LANGUES)[number];

export type Bilingue = Record<Langue, string>;

export const estLangue = (x: unknown): x is Langue => LANGUES.includes(x as Langue);

/** `en-GB`, `fr_FR.UTF-8` → la langue, si on la parle. */
export function langueDe(code: string | null | undefined): Langue | null {
	const l = code?.slice(0, 2).toLowerCase();
	return estLangue(l) ? l : null;
}

/** Une erreur que quelqu'un lira : elle porte son texte dans chaque langue, qui la montre choisit. */
export class ErreurDite extends Error {
	readonly dit: Bilingue;
	constructor(fr: string, en: string) {
		super(fr);
		this.dit = { fr, en };
	}
}

export function messageDe(e: unknown, langue: Langue): string {
	if (e instanceof ErreurDite) return e.dit[langue];
	return e instanceof Error ? e.message : String(e);
}

/** Pour un texte court écrit sur place : `t('Noté.', 'Noted.')`. */
export const selon =
	(langue: Langue) =>
	(fr: string, en: string): string =>
		langue === 'en' ? en : fr;
