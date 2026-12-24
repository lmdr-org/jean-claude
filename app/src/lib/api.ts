import { error } from '@sveltejs/kit';
import { capturerJeton, jeton, oublierJeton } from './acces.ts';
import { demander } from './hub.ts';
import { langue, m } from './i18n/index.ts';

/** Un appel à l'API du hub ; un 401 efface le jeton et remonte à la page d'erreur. */
async function appeler(f: typeof fetch, chemin: string, init: RequestInit = {}): Promise<Response> {
	capturerJeton();
	const j = jeton();
	if (!j) error(401, m.erreurs.sansJeton);
	const res = await demander(f, chemin, {
		...init,
		headers: { ...init.headers, Authorization: `Bearer ${j}`, 'Accept-Language': langue }
	});
	if (res.status === 401) {
		oublierJeton();
		error(401, m.erreurs.jetonRefuse);
	}
	if (!res.ok) {
		const corps = (await res.json().catch(() => null)) as { erreur?: string } | null;
		error(res.status, corps?.erreur ?? res.statusText);
	}
	return res;
}

export async function lire<T>(f: typeof fetch, chemin: string): Promise<T> {
	return (await appeler(f, chemin)).json() as Promise<T>;
}

export async function lireTexte(f: typeof fetch, chemin: string): Promise<string> {
	return (await appeler(f, chemin)).text();
}

export async function rafraichir(): Promise<void> {
	await appeler(fetch, '/api/rafraichir', { method: 'POST' });
}

/**
 * Une écriture dans le suivi. Une erreur remonte en `Error` ordinaire, avec le message du hub,
 * pour que le composant l'affiche sur place plutôt que de quitter la page.
 */
export async function ecrire<T = unknown>(
	chemin: string,
	methode: 'POST' | 'DELETE',
	corps?: unknown
): Promise<T> {
	const j = jeton();
	if (!j) throw new Error(m.erreurs.sansJeton);
	const res = await demander(fetch, chemin, {
		method: methode,
		headers: {
			Authorization: `Bearer ${j}`,
			'Accept-Language': langue,
			'Content-Type': 'application/json'
		},
		body: corps === undefined ? undefined : JSON.stringify(corps)
	});
	const r = (await res.json().catch(() => null)) as (T & { erreur?: string }) | null;
	if (!res.ok) throw new Error(r?.erreur ?? res.statusText);
	return r as T;
}

/** Ce que chaque page déclare, pour que le rafraîchissement périodique la recharge. */
export const DONNEES = 'jc:donnees';

/** Le message d'une erreur, qu'elle vienne de `ecrire` (Error) ou de `lire` (erreur SvelteKit). */
export function message(e: unknown): string {
	if (e instanceof Error) return e.message;
	const corps = (e as { body?: { message?: string } } | null)?.body;
	return corps?.message ?? String(e);
}
