import { error } from '@sveltejs/kit';
import { DONNEES, lireTexte } from '#lib/api.ts';
import { m } from '#lib/i18n/index.ts';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, url, depends }) => {
	depends(DONNEES);
	const chemin = url.searchParams.get('chemin');
	if (!chemin) error(400, m.erreurs.quelFichier);
	const texte = await lireTexte(fetch, `/api/fichier?chemin=${encodeURIComponent(chemin)}`);
	return { chemin, lignes: texte.split(/\r?\n/) };
};
