import { estLangue, type Langue } from './langue.ts';

/**
 * Qui fait les gestes humains : ses marques dans une action (`@alice`), son nom, et le titre de la
 * section où ils s'écrivent. Le registre (`projets.yaml`) le dit ; rien d'autre ne nomme quelqu'un.
 */
export interface Humain {
	/** Les marques d'un geste, en minuscules, sans l'arobase ; la première est celle qu'on écrit. */
	humains: string[];
	/** Le nom tel qu'on l'affiche. */
	nom: string;
	/** Le titre de la section `##` des gestes : « Gestes d’Alice ». */
	gestes: string;
	/** La langue où s'écrivent les suivis, et que lisent les sessions. */
	langue: Langue;
}

/** « de Camille », « d’Alice ». Un titre qui sonne mal se règle : `gestes` dans le registre. */
export function de(nom: string): string {
	return /^(?:[aeiouh]|y(?![aeiou]))/i.test(nom.normalize('NFD')) ? `d’${nom}` : `de ${nom}`;
}

/** Le titre des gestes de quelqu'un, dans une langue : « Gestes d’Alice », « For Alice ». */
export function titreGestes(nom: string, langue: Langue): string {
	return langue === 'en' ? `For ${nom}` : `Gestes ${de(nom)}`;
}

/** Un nom en marque : « Jean Dupont » → `jean-dupont`. */
export function marqueDe(nom: string): string {
	return nom
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, '-')
		.replace(/^-+|-+$/g, '');
}

const PERSONNE: Record<Langue, Omit<Humain, 'langue'>> = {
	fr: { humains: ['moi'], nom: 'moi', gestes: 'Mes gestes' },
	en: { humains: ['me'], nom: 'me', gestes: 'For me' }
};

/** Complète ce que le registre ne dit pas. Sans personne, l'outil parle à son utilisateur : `@moi`. */
export function humain(r: {
	humains?: string[];
	nom?: string | null;
	gestes?: string | null;
	langue?: unknown;
}): Humain {
	const langue = estLangue(r.langue) ? r.langue : 'fr';
	const marques = (r.humains ?? []).map((h) => h.replace(/^@/, '').toLowerCase()).filter(Boolean);
	const nom = r.nom?.trim() || null;
	if (!marques.length && nom) marques.push(marqueDe(nom));
	const [premiere] = marques;
	if (!premiere) {
		const p = PERSONNE[langue];
		return { ...p, gestes: r.gestes?.trim() || p.gestes, langue };
	}
	const affiche = nom ?? premiere.charAt(0).toUpperCase() + premiere.slice(1);
	return {
		humains: marques,
		nom: affiche,
		gestes: r.gestes?.trim() || titreGestes(affiche, langue),
		langue
	};
}
