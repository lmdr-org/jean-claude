import type { Action, ResumeProjet, SessionVive, VoieTableau } from '@jc/shared/types.ts';
import { DONNEES, lire } from '#lib/api.ts';
import type { PageLoad } from './$types';

/** Maintenant : les sessions, les plannings (le tableau du hub) et ce qui bloque dans les runbooks. */
export const load: PageLoad = async ({ fetch, depends }) => {
	depends(DONNEES);
	const [projets, sessions, voies, bloquants] = await Promise.all([
		lire<{ passage: number | null; erreur: string | null; projets: ResumeProjet[] }>(
			fetch,
			'/api/projets'
		),
		lire<SessionVive[]>(fetch, '/api/sessions'),
		lire<VoieTableau[]>(fetch, '/api/tableau'),
		lire<Action[]>(fetch, '/api/actions?bloquant=1')
	]);
	return {
		...projets,
		sessions,
		voies,
		// Ceux du suivi sont des fiches, dans les plannings ; restent ceux des runbooks.
		bloquantsRunbooks: bloquants.filter((a) => a.source !== 'suivi')
	};
};
