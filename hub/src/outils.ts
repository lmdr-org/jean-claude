import { existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { delimiter, isAbsolute, join } from 'node:path';

/** Une commande : son chemin s'il existe, sinon ce qu'en donne le PATH, sinon `null`. */
export function trouver(nom: string): string | null {
	if (isAbsolute(nom)) return existsSync(nom) ? nom : null;
	for (const d of (process.env.PATH ?? '').split(delimiter)) {
		if (d && existsSync(join(d, nom))) return join(d, nom);
	}
	return null;
}

/** `f` sur chaque élément, `n` à la fois, dans l'ordre d'entrée. */
export async function parallele<T, R>(
	elements: T[],
	n: number,
	f: (e: T) => Promise<R>
): Promise<R[]> {
	const sorties = new Array<R>(elements.length);
	let suivant = 0;
	async function ouvrier() {
		while (suivant < elements.length) {
			const i = suivant++;
			sorties[i] = await f(elements[i]);
		}
	}
	await Promise.all(Array.from({ length: Math.min(n, elements.length) }, ouvrier));
	return sorties;
}

export async function existe(chemin: string): Promise<boolean> {
	try {
		await stat(chemin);
		return true;
	} catch {
		return false;
	}
}

/** `Mon Projet.app` → `mon-projet-app`. */
export function identifiant(nom: string): string {
	return nom
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
}

/** `chemin` est `dossier` ou se trouve dessous. */
export function dans(chemin: string, dossier: string): boolean {
	return chemin === dossier || chemin.startsWith(dossier.endsWith('/') ? dossier : dossier + '/');
}
