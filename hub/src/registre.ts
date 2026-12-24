import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { humain, type Humain } from '@jc/shared/humain.ts';
import { ErreurDite } from '@jc/shared/langue.ts';
import { parse } from 'yaml';
import { developper } from './config.ts';

/** `projets.yaml` du dépôt de suivi : ce que la découverte ne devine pas. */

export interface Racine {
	chemin: string;
	groupe: string;
}

export interface Surcharge {
	nom?: string;
	groupe?: string;
	archive?: boolean;
	anciensChemins: string[];
}

/** Avec qui fait les gestes, et la langue des suivis (`humains`, `nom`, `gestes`, `langue`). */
export interface Registre extends Humain {
	racines: Racine[];
	claudeIgnores: string[];
	projets: Map<string, Surcharge>;
}

export const REGISTRE_VIDE: Registre = {
	...humain({}),
	racines: [],
	claudeIgnores: [],
	projets: new Map()
};

function tableau(v: unknown): unknown[] {
	return Array.isArray(v) ? v : v == null ? [] : [v];
}

function texte(v: unknown): string | undefined {
	return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}

/** Les clés du registre se lisent dans les deux langues : `racines` ou `roots`. */
const cle = (o: Record<string, unknown>, fr: string, en: string) => o[fr] ?? o[en];
const objet = (v: unknown) => (v ?? {}) as Record<string, unknown>;

export function analyserRegistre(source: string): Registre {
	const brut = objet(parse(source));
	const racines: Racine[] = [];
	for (const r of tableau(cle(brut, 'racines', 'roots')).map(objet)) {
		const chemin = texte(cle(r, 'chemin', 'path'));
		if (!chemin) {
			throw new ErreurDite(
				'projets.yaml : une racine sans `chemin`',
				'projets.yaml: a root without a `path`'
			);
		}
		racines.push({
			chemin: developper(chemin),
			groupe: texte(cle(r, 'groupe', 'group')) ?? 'autre'
		});
	}
	const projets = new Map<string, Surcharge>();
	for (const [id, valeur] of Object.entries(objet(cle(brut, 'projets', 'projects')))) {
		const o = objet(valeur);
		projets.set(id, {
			nom: texte(cle(o, 'nom', 'name')),
			groupe: texte(cle(o, 'groupe', 'group')),
			archive: cle(o, 'archive', 'archived') === true,
			anciensChemins: tableau(cle(o, 'anciens_chemins', 'former_paths'))
				.filter((c) => typeof c === 'string')
				.map((c) => developper(c as string))
		});
	}
	return {
		...humain({
			humains: tableau(cle(brut, 'humains', 'humans')).filter(
				(h) => typeof h === 'string'
			) as string[],
			nom: texte(cle(brut, 'nom', 'name')),
			gestes: texte(cle(brut, 'gestes', 'steps')),
			langue: texte(cle(brut, 'langue', 'language'))
		}),
		racines,
		claudeIgnores: tableau(brut.claude_ignores).filter((c) => typeof c === 'string') as string[],
		projets
	};
}

export async function lireRegistre(dossierSuivi: string): Promise<Registre> {
	let source: string;
	try {
		source = await readFile(join(dossierSuivi, 'projets.yaml'), 'utf8');
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code === 'ENOENT') return REGISTRE_VIDE;
		throw e;
	}
	return analyserRegistre(source);
}
