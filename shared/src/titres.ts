import type { SectionDocument } from './types.ts';

/** Les sections d'un Markdown : leurs titres, leurs ancres, et celle que désigne un lien. */

/** Au-delà, la fin d'une section se lit dans le fichier. */
const MAX_LIGNES = 400;

export interface Titre extends SectionDocument {
	/** La première ligne après la section, à partir de 0. */
	fin: number;
}

const CLOTURE = /^\s*(`{3,}|~{3,})/;

/** L'ancre d'un titre, comme GitHub : minuscules, sans ponctuation, les espaces en tirets. */
export function ancre(titre: string): string {
	return titre
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
		.toLowerCase()
		.replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '')
		.trim()
		.replace(/\s/g, '-');
}

/** Les titres d'un Markdown, hors blocs de code, avec leur ancre et l'étendue de leur section. */
export function lireTitres(lignes: string[]): Titre[] {
	const titres: Titre[] = [];
	const vues = new Map<string, number>();
	let cloture: string | null = null;
	lignes.forEach((ligne, i) => {
		const c = CLOTURE.exec(ligne);
		if (c) {
			if (cloture === null) cloture = c[1][0];
			else if (c[1][0] === cloture) cloture = null;
			return;
		}
		if (cloture !== null) return;
		const m = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(ligne);
		if (!m) return;
		const niveau = m[1].length;
		for (const t of titres) if (t.fin === lignes.length && t.niveau >= niveau) t.fin = i;
		const base = ancre(m[2]);
		const n = vues.get(base) ?? 0;
		vues.set(base, n + 1);
		titres.push({
			titre: m[2],
			ancre: n ? `${base}-${n}` : base,
			niveau,
			ligne: i + 1,
			fin: lignes.length
		});
	});
	return titres;
}

/** GitLab et les agents n'écrivent pas tous la même ancre : les tirets répétés ne comptent pas. */
const tolerante = (a: string) =>
	a.normalize('NFC').toLowerCase().replace(/-{2,}/g, '-').replace(/^-|-$/g, '');

export function trouverTitre(titres: Titre[], voulue: string): Titre | null {
	return (
		titres.find((t) => t.ancre === voulue) ??
		titres.find((t) => tolerante(t.ancre) === tolerante(voulue)) ??
		null
	);
}

/** `runbooks/x.md#la-section` : le fichier, et l'ancre voulue. */
export function decouperLien(lien: string): { chemin: string; voulue: string | null } {
	const i = lien.indexOf('#');
	return i < 0
		? { chemin: lien, voulue: null }
		: { chemin: lien.slice(0, i), voulue: lien.slice(i + 1) || null };
}

const sansFin = ({ titre, ancre, niveau, ligne }: Titre): SectionDocument => ({
	titre,
	ancre,
	niveau,
	ligne
});

/** Les sections où chercher une marche à suivre. */
export function sommaire(titres: Titre[]): SectionDocument[] {
	return titres.filter((t) => t.niveau <= 3).map(sansFin);
}

/** Le corps d'une section, sans son titre, borné. */
export function sectionDeMarche(
	lignes: string[],
	titre: Titre
): { titre: SectionDocument; markdown: string; suite: boolean } {
	const corps = lignes.slice(titre.ligne, titre.fin);
	return {
		titre: sansFin(titre),
		markdown: corps.slice(0, MAX_LIGNES).join('\n').trim(),
		suite: corps.length > MAX_LIGNES
	};
}
