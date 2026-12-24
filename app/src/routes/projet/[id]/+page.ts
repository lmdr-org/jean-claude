import { error } from '@sveltejs/kit';
import type { ResumeProjet, SessionVive, VoieTableau } from '@jc/shared/types.ts';
import { DONNEES, lire } from '#lib/api.ts';
import { m } from '#lib/i18n/index.ts';
import type { PageLoad } from './$types';

/** Le planning d'un projet : ses fiches (le tableau du hub), son en-tête, ses sessions ouvertes. */
export const load: PageLoad = async ({ fetch, params, depends }) => {
	depends(DONNEES);
	const [voies, liste, sessions] = await Promise.all([
		lire<VoieTableau[]>(fetch, '/api/tableau'),
		lire<{ projets: ResumeProjet[] }>(fetch, '/api/projets'),
		lire<SessionVive[]>(fetch, '/api/sessions')
	]);
	const projet = liste.projets.find((p) => p.id === params.id);
	if (!projet) error(404, m.erreurs.projetInconnu(params.id));
	return {
		projet,
		voie: voies.find((v) => v.id === params.id) ?? null,
		sessions: sessions.filter((s) => s.projet === params.id)
	};
};
