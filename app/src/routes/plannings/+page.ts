import type { DossierClaude, NoteProjet, ResumeProjet, VoieTableau } from '@jc/shared/types.ts';
import { DONNEES, lire } from '#lib/api.ts';
import type { PageLoad } from './$types';

/** Les plannings : tous les projets, leurs fiches par étape, la main courante, ce qui est hors projet. */
export const load: PageLoad = async ({ fetch, depends }) => {
	depends(DONNEES);
	const [projets, voies, journal, orphelins] = await Promise.all([
		lire<{ passage: number | null; erreur: string | null; projets: ResumeProjet[] }>(
			fetch,
			'/api/projets'
		),
		lire<VoieTableau[]>(fetch, '/api/tableau'),
		lire<NoteProjet[]>(fetch, '/api/journal'),
		lire<DossierClaude[]>(fetch, '/api/orphelins')
	]);
	return { ...projets, voies, journal, orphelins };
};
