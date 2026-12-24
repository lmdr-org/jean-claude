import type { Projet } from '@jc/shared/types.ts';
import { DONNEES, lire } from '#lib/api.ts';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, params, depends }) => {
	depends(DONNEES);
	return { projet: await lire<Projet>(fetch, `/api/projets/${encodeURIComponent(params.id)}`) };
};
