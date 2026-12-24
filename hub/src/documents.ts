import { readdir, readFile, stat } from 'node:fs/promises';
import { basename, join, relative } from 'node:path';
import { genreDe, lireEtatAu, lireTitre } from '@jc/shared/documents.ts';
import { extraireCases, type Case } from '@jc/shared/suivi.ts';
import type { Document } from '@jc/shared/types.ts';
import { dans } from './outils.ts';

/** Les Markdown d'un projet : runbooks, plans, docs, `.memoria/`, et leurs cases à cocher. */

const IGNORES = new Set([
	'node_modules',
	'target',
	'build',
	'dist',
	'out',
	'coverage',
	'vendor',
	'venv',
	'__pycache__',
	'playwright-report',
	'test-results',
	'bower_components'
]);
const CACHES_VISIBLES = new Set(['.memoria']);
const PROFONDEUR = 8;
const MAX_FICHIERS = 4000;
const MAX_OCTETS = 2 * 1024 * 1024;

export interface DocumentLu {
	document: Document;
	cases: Case[];
}

export interface Indexation {
	documents: DocumentLu[];
	/** Le plafond de fichiers a été atteint. */
	tronque: boolean;
}

/**
 * `exclus` : les dossiers des autres projets et des checkouts qui ne sont pas lus ici
 * (les worktrees, les clones, les dépôts rangés dans un autre, vus depuis sa racine).
 */
export async function indexerDocuments(
	dossier: string,
	exclus: string[],
	racinesDepots: string[]
): Promise<Indexation> {
	const racines = new Set(
		racinesDepots.map((r) => relative(dossier, r)).filter((r) => r && !r.startsWith('..'))
	);
	const fichiers: string[] = [];
	let tronque = false;

	async function parcourir(d: string, profondeur: number): Promise<void> {
		if (fichiers.length >= MAX_FICHIERS) {
			tronque = true;
			return;
		}
		let entrees;
		try {
			entrees = await readdir(d, { withFileTypes: true });
		} catch {
			return;
		}
		for (const e of entrees) {
			const chemin = join(d, e.name);
			if (e.isDirectory()) {
				if (profondeur >= PROFONDEUR) continue;
				if (e.name.startsWith('.') && !CACHES_VISIBLES.has(e.name)) continue;
				if (IGNORES.has(e.name)) continue;
				if (e.name === 'gen' && basename(d) === 'src-tauri') continue;
				if (exclus.some((x) => dans(chemin, x))) continue;
				await parcourir(chemin, profondeur + 1);
			} else if (e.isFile() && /\.(md|markdown)$/i.test(e.name)) {
				if (fichiers.length >= MAX_FICHIERS) {
					tronque = true;
					return;
				}
				fichiers.push(chemin);
			}
		}
	}
	await parcourir(dossier, 0);

	const documents: DocumentLu[] = [];
	for (const chemin of fichiers) {
		let s;
		try {
			s = await stat(chemin);
		} catch {
			continue;
		}
		if (s.size > MAX_OCTETS) continue;
		const texte = await readFile(chemin, 'utf8').catch(() => null);
		if (texte === null) continue;
		const rel = relative(dossier, chemin);
		const cases = extraireCases(texte);
		documents.push({
			document: {
				chemin,
				relatif: rel,
				titre: lireTitre(texte, chemin),
				genre: genreDe(rel, racines),
				etatAu: lireEtatAu(texte),
				modifie: s.mtimeMs,
				taille: s.size,
				ouvertes: cases.filter((c) => c.etat !== 'fait').length,
				faites: cases.filter((c) => c.etat === 'fait').length
			},
			cases
		});
	}
	documents.sort((a, b) => a.document.relatif.localeCompare(b.document.relatif));
	return { documents, tronque };
}
