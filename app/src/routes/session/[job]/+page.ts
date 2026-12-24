import type { SessionVive } from '@jc/shared/types.ts';
import { DONNEES, lire } from '#lib/api.ts';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, params, depends }) => {
	depends(DONNEES);
	const sessions = await lire<SessionVive[]>(fetch, '/api/sessions');
	return { job: params.job, session: sessions.find((s) => s.jobId === params.job) ?? null };
};
