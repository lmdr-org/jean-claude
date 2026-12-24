import { lireEntete } from './suivi.ts';
import type { GenreDocument } from './types.ts';

/** Ce qu'un Markdown de projet dit de lui-même : son genre, son titre, sa date. */

/** `racinesDepots` : les dossiers des dépôts du projet, relatifs au sien. */
export function genreDe(rel: string, racinesDepots: Set<string>): GenreDocument {
	const segments = rel.split('/');
	const nom = segments[segments.length - 1].toLowerCase();
	if (segments.includes('.memoria')) return 'memoria';
	if (segments.includes('runbooks')) return 'runbook';
	if (segments.includes('etudes')) return 'etude';
	if (/(^|[-_.])(plan|plans|roadmap|todo)([-_.]|$)/.test(nom)) return 'plan';
	if (segments.includes('docs') || segments.includes('doc')) return 'doc';
	const parent = segments.slice(0, -1).join('/');
	if (parent === '' || racinesDepots.has(parent)) return 'contexte';
	return 'autre';
}

/** « État au **23/11/2026** », ou « As of **2026-11-23** », en tête d'un fichier → `2026-11-23`. */
export function lireEtatAu(texte: string): string | null {
	const tete = texte.slice(0, 4000);
	const iso = /\b(?:status )?as of:?\s*\**\s*(\d{4}-\d{2}-\d{2})/i.exec(tete);
	if (iso) return iso[1];
	const m = /[ÉE]tat au\s*\**\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/i.exec(tete);
	if (!m) return null;
	return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

export function lireTitre(texte: string, chemin: string): string {
	const { meta, corps } = lireEntete(texte);
	let cloture = false;
	for (const ligne of corps.split('\n', 80)) {
		if (/^\s*(```|~~~)/.test(ligne)) cloture = !cloture;
		if (cloture) continue;
		const m = /^#\s+(.+?)\s*#*\s*$/.exec(ligne);
		if (m) return m[1].replace(/[*_`]/g, '');
	}
	const nom = chemin
		.split('/')
		.pop()!
		.replace(/\.(md|markdown)$/i, '');
	return meta.title ?? meta.name ?? nom;
}
