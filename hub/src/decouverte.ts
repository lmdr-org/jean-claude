import { execFile } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { dossierCommun, principalDe } from './git.ts';
import { existe, identifiant, parallele } from './outils.ts';
import type { Registre } from './registre.ts';

/**
 * Trouver les projets sous les racines du registre.
 *
 * - Chaque dossier d'une racine est un projet : un dépôt git, ou un dossier qui en contient
 *   (atelier : atelier-console, carbon…), ou un dossier sans git.
 * - Une racine qui est elle-même un dépôt (un espace de travail) est un projet ; ses dossiers
 *   sans `.git` lui appartiennent.
 * - Les worktrees d'un dépôt sont rangés sous lui (`x`, `x-correctif`… sous `x`).
 * - Deux dépôts de même `origin` sont un seul projet : le second est un clone.
 */

export type GenreCheckout = 'principal' | 'worktree' | 'clone';

export interface CheckoutDecouvert {
	chemin: string;
	genre: GenreCheckout;
}

export interface DepotDecouvert {
	principal: string;
	checkouts: CheckoutDecouvert[];
}

export interface ProjetDecouvert {
	id: string;
	nom: string;
	groupe: string;
	dossier: string;
	archive: boolean;
	versionne: boolean;
	depots: DepotDecouvert[];
	anciensChemins: string[];
}

interface Unite {
	dossier: string;
	groupe: string;
	genre: 'depot' | 'dossier';
	checkouts: string[];
}

async function sousDossiers(dossier: string): Promise<string[]> {
	try {
		const entrees = await readdir(dossier, { withFileTypes: true });
		return entrees
			.filter((e) => e.isDirectory() && !e.name.startsWith('.'))
			.map((e) => join(dossier, e.name))
			.sort();
	} catch {
		return [];
	}
}

const estCheckout = (dossier: string) => existe(join(dossier, '.git'));

/** Les worktrees vivants d'un dépôt, principal compris. */
function worktrees(principal: string): Promise<string[]> {
	return new Promise((ok) => {
		execFile(
			'git',
			['-C', principal, 'worktree', 'list', '--porcelain'],
			{ timeout: 15_000 },
			(err, stdout) => {
				if (err) return ok([principal]);
				const chemins: string[] = [];
				let courant: string | null = null;
				let perime = false;
				for (const ligne of (stdout + '\n').split('\n')) {
					if (ligne.startsWith('worktree ')) {
						courant = ligne.slice(9);
						perime = false;
					} else if (ligne.startsWith('prunable')) {
						perime = true;
					} else if (ligne === '' && courant) {
						if (!perime) chemins.push(courant);
						courant = null;
					}
				}
				ok(chemins.length ? chemins : [principal]);
			}
		);
	});
}

async function unites(registre: Registre): Promise<Unite[]> {
	const toutes: Unite[] = [];
	for (const racine of registre.racines) {
		if (!(await existe(racine.chemin))) continue;
		const racineDepot = await estCheckout(racine.chemin);
		if (racineDepot) {
			toutes.push({
				dossier: racine.chemin,
				groupe: racine.groupe,
				genre: 'depot',
				checkouts: [racine.chemin]
			});
		}
		for (const enfant of await sousDossiers(racine.chemin)) {
			if (await estCheckout(enfant)) {
				toutes.push({
					dossier: enfant,
					groupe: racine.groupe,
					genre: 'depot',
					checkouts: [enfant]
				});
			} else if (!racineDepot) {
				const depots: string[] = [];
				for (const d of await sousDossiers(enfant)) if (await estCheckout(d)) depots.push(d);
				toutes.push({
					dossier: enfant,
					groupe: racine.groupe,
					genre: 'dossier',
					checkouts: depots
				});
			}
		}
	}
	return toutes;
}

export async function decouvrir(
	registre: Registre,
	origineDe: (principal: string) => Promise<string | null>
): Promise<ProjetDecouvert[]> {
	const liste = await unites(registre);

	// Le dossier commun de chaque checkout, et les worktrees de chaque dépôt.
	const tousCheckouts = [...new Set(liste.flatMap((u) => u.checkouts))];
	const communs = new Map<string, string>();
	await parallele(tousCheckouts, 8, async (c) => {
		const commun = await dossierCommun(c);
		if (commun) communs.set(c, commun);
	});
	const depots = new Map<string, DepotDecouvert>();
	await parallele([...new Set(communs.values())], 8, async (commun) => {
		const principal = principalDe(commun);
		const chemins = await worktrees(principal);
		depots.set(commun, {
			principal,
			checkouts: chemins.map((chemin) => ({
				chemin,
				genre: chemin === principal ? 'principal' : 'worktree'
			}))
		});
	});

	// Les unités deviennent des projets ; un worktree dont le principal est déjà un projet s'efface.
	const principaux = new Set(liste.filter((u) => u.genre === 'depot').map((u) => u.dossier));
	const reclames = new Set<string>();
	const bruts: Omit<ProjetDecouvert, 'id' | 'archive' | 'anciensChemins'>[] = [];
	for (const u of liste) {
		const siens: DepotDecouvert[] = [];
		for (const c of u.checkouts) {
			const commun = communs.get(c);
			const depot = commun ? depots.get(commun) : undefined;
			if (!commun || !depot || reclames.has(commun)) continue;
			if (u.genre === 'depot' && c !== depot.principal && principaux.has(depot.principal)) continue;
			reclames.add(commun);
			siens.push(depot);
		}
		if (u.genre === 'depot' && siens.length === 0) continue;
		bruts.push({
			nom: basename(u.dossier),
			groupe: u.groupe,
			dossier: u.genre === 'depot' ? siens[0].principal : u.dossier,
			versionne: siens.length > 0,
			depots: siens
		});
	}

	// Deux dépôts de même origine : le second devient un clone du premier.
	type Brut = (typeof bruts)[number];
	const origines = await parallele(bruts, 8, (p) =>
		p.depots.length === 1 ? origineDe(p.depots[0].principal) : Promise.resolve(null)
	);
	const parOrigine = new Map<string, Brut>();
	const fusionnes = new Set<Brut>();
	for (const [i, p] of bruts.entries()) {
		const origine = origines[i];
		if (!origine) continue;
		const premier = parOrigine.get(origine);
		if (!premier) {
			parOrigine.set(origine, p);
			continue;
		}
		premier.depots.push(
			...p.depots.map((d) => ({
				...d,
				checkouts: d.checkouts.map((c) => ({ ...c, genre: 'clone' as const }))
			}))
		);
		fusionnes.add(p);
	}

	// Les identifiants, puis ce que dit le registre.
	const pris = new Set<string>();
	const projets: ProjetDecouvert[] = [];
	for (const p of bruts) {
		if (fusionnes.has(p)) continue;
		const base = identifiant(p.nom) || 'projet';
		let id = base;
		if (pris.has(id)) id = `${base}-${identifiant(p.groupe)}`;
		for (let n = 2; pris.has(id); n++) id = `${base}-${n}`;
		pris.add(id);
		const s = registre.projets.get(id);
		projets.push({
			id,
			nom: s?.nom ?? p.nom,
			groupe: s?.groupe ?? p.groupe,
			dossier: p.dossier,
			archive: s?.archive ?? false,
			versionne: p.versionne,
			depots: p.depots,
			anciensChemins: s?.anciensChemins ?? []
		});
	}
	return projets;
}
