import type { Reglages, Sante } from '@jc/shared/types.ts';
import { capturerJeton, jeton } from '#lib/acces.ts';
import { DONNEES } from '#lib/api.ts';
import { demander } from '#lib/hub.ts';
import { choisirLangue } from '#lib/i18n/index.ts';
import { reglages } from '#lib/reglages.svelte.ts';
import type { LayoutLoad } from './$types';

// Une SPA : rien ne se rend côté serveur, rien ne se pré-rend.
export const ssr = false;
export const prerender = false;

/** L'état du hub, sans jeton : l'heure du dernier passage ; puis ses réglages, avec le jeton. */
export const load: LayoutLoad = async ({ fetch, depends }) => {
	depends(DONNEES);
	// Avant tout rendu, et avant le hub de la démonstration, qui parle la langue de l'interface.
	choisirLangue(null);
	capturerJeton();
	const j = jeton();
	const json = <T>(chemin: string, init?: RequestInit): Promise<T | null> =>
		demander(fetch, chemin, init).then(
			(r) => (r.ok ? (r.json() as Promise<T>) : null),
			() => null
		);
	// Un jeton refusé se dit dans la page (un 401) ; ici, on garde les valeurs neutres.
	const [sante, r] = await Promise.all([
		json<Sante>('/api/sante'),
		j ? json<Reglages>('/api/reglages', { headers: { Authorization: `Bearer ${j}` } }) : null
	]);
	if (r) {
		reglages.prendre(r);
		if (!__DEMO__) choisirLangue(r.langue);
	}
	return { sante };
};
