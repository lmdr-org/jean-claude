import { readFile, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, relative, resolve } from 'node:path';
import type { Case } from '@jc/shared/suivi.ts';
import {
	decouperLien,
	lireTitres,
	sectionDeMarche,
	sommaire,
	trouverTitre,
	type Titre
} from '@jc/shared/titres.ts';
import type { Marche, Projet } from '@jc/shared/types.ts';
import { dans } from './outils.ts';

/**
 * La marche à suivre d'une action : la section du runbook que son lien désigne
 * (`→ runbooks/x.md#les-gestes`), lue sur place. Un runbook écrit sur une branche pas encore
 * fusionnée n'existe que dans son worktree : on l'y cherche aussi, et on le dit.
 */

const MAX_OCTETS = 2 * 1024 * 1024;

interface Lu {
	modifie: number;
	lignes: string[];
	titres: Titre[];
}

/** Les runbooks lus, gardés tant que leur date ne change pas : le tableau les redemande souvent. */
const cache = new Map<string, Lu>();

async function lireRunbook(chemin: string): Promise<Lu | null> {
	const s = await stat(chemin).catch(() => null);
	if (!s?.isFile() || s.size > MAX_OCTETS) return null;
	const garde = cache.get(chemin);
	if (garde?.modifie === s.mtimeMs) return garde;
	const texte = await readFile(chemin, 'utf8').catch(() => null);
	if (texte === null) return null;
	const lignes = texte.split(/\r?\n/);
	const lu = { modifie: s.mtimeMs, lignes, titres: lireTitres(lignes) };
	cache.set(chemin, lu);
	return lu;
}

interface Racine {
	chemin: string;
	branche: string | null;
	/** Un worktree ou un clone : ce qu'on y lit n'est peut-être pas fusionné. */
	annexe: boolean;
	depot: string;
	date: number;
}

/** Les dossiers que le hub connaît : ceux des projets et tous leurs checkouts. */
function racinesConnues(projets: Projet[]): Racine[] {
	return projets.flatMap((p) => [
		{ chemin: p.dossier, branche: null, annexe: false, depot: p.dossier, date: 0 },
		...p.depots.flatMap((d) =>
			d.checkouts.map((c) => ({
				chemin: c.chemin,
				branche: c.branche,
				annexe: c.genre !== 'principal',
				depot: d.chemin,
				date: c.dernierCommit?.date ?? 0
			}))
		)
	]);
}

/** La racine la plus profonde qui contient un chemin. */
function racineDe(chemin: string, racines: Racine[]): Racine | null {
	let mieux: Racine | null = null;
	for (const r of racines) {
		if (!dans(chemin, r.chemin)) continue;
		// À chemin égal, le checkout (il porte la branche) passe devant le dossier du projet.
		if (
			!mieux ||
			r.chemin.length > mieux.chemin.length ||
			(r.chemin === mieux.chemin && r.branche !== null)
		)
			mieux = r;
	}
	return mieux;
}

interface Trouve {
	chemin: string;
	/** Le chemin dans son checkout, comme le lien l'écrit. */
	relatif: string;
	branche: string | null;
	lu: Lu;
	titre: Titre | null;
}

/** Où chercher, et ce que le hub a indexé (la mémoire de Claude Code n'est dans aucun projet). */
interface Contexte {
	projets: Projet[];
	indexe: (chemin: string) => boolean;
}

/**
 * Les chemins à essayer pour un lien : là où il dit ; sinon au même endroit dans les autres
 * checkouts du dépôt, la branche de l'action d'abord, puis la plus récente ; sinon, pour
 * `../potager/runbooks/x.md` écrit du mauvais dossier, dans celui qui porte ce nom.
 */
function candidats(relatif: string, projet: Projet, branche: string | null, racines: Racine[]) {
	const vise = relatif.startsWith('~/')
		? resolve(homedir(), relatif.slice(2))
		: resolve(projet.dossier, relatif);
	const vises = [vise];
	const nomme = /^(?:\.\.\/)+([^/]+)\/(.+)$/.exec(relatif);
	if (nomme) {
		const r = racines.find((x) => !x.annexe && basename(x.chemin) === nomme[1]);
		if (r) vises.push(resolve(r.chemin, nomme[2]));
	}
	return vises.flatMap((v) => {
		const chez = racineDe(v, racines);
		if (!chez) return [v];
		const dedans = relative(chez.chemin, v);
		const autres = racines
			.filter((r) => r.depot === chez.depot && r.chemin !== chez.chemin)
			.sort(
				(a, b) => Number(b.branche === branche) - Number(a.branche === branche) || b.date - a.date
			);
		return [v, ...autres.map((r) => resolve(r.chemin, dedans))];
	});
}

/**
 * Le fichier d'un lien. Un fichier sans l'ancre voulue cède la place à celui qui l'a. Rien n'est lu
 * hors des dossiers connus et des fichiers indexés, liens symboliques suivis compris.
 */
async function trouver(
	{ projets, indexe }: Contexte,
	projet: Projet,
	action: Pick<Case, 'branche'>,
	relatif: string,
	voulue: string | null
): Promise<Trouve | null> {
	if (!/\.(md|markdown)$/i.test(relatif)) return null;
	const racines = racinesConnues(projets);
	let defaut: Trouve | null = null;
	for (const chemin of candidats(relatif, projet, action.branche, racines)) {
		const r = racineDe(chemin, racines);
		if (!r && !indexe(chemin)) continue;
		const reel = await realpath(chemin).catch(() => null);
		if (!reel || (!racineDe(reel, racines) && !indexe(reel))) continue;
		const lu = await lireRunbook(chemin);
		if (!lu) continue;
		const titre = voulue === null ? null : trouverTitre(lu.titres, voulue);
		const annexe = r?.annexe ? r : null;
		const ici = {
			chemin,
			relatif: relative(annexe?.chemin ?? projet.dossier, chemin),
			branche: annexe?.branche ?? null,
			lu,
			titre
		};
		if (voulue === null || titre) return ici;
		defaut ??= ici;
	}
	return defaut;
}

const VIDE = { source: null, titre: null, markdown: null, suite: false, sections: [] };

/**
 * `essai` : une ancre à montrer sans l'écrire, quand on choisit la section dans l'interface.
 */
export async function lireMarche(
	contexte: Contexte,
	projet: Projet,
	action: Pick<Case, 'lien' | 'branche'>,
	essai: string | null = null
): Promise<Marche> {
	const { lien } = action;
	if (!lien) return { ...VIDE, lien, sorte: 'sans-lien' };
	if (/^https?:/.test(lien)) return { ...VIDE, lien, sorte: 'url' };
	const { chemin, voulue } = decouperLien(lien);
	const t = await trouver(contexte, projet, action, chemin, essai ?? voulue);
	if (!t) return { ...VIDE, lien, sorte: 'perdu' };

	const source = {
		chemin: t.chemin,
		relatif: t.relatif,
		branche: t.branche,
		modifie: t.lu.modifie,
		ouvrable: contexte.indexe(t.chemin)
	};
	if (!t.titre) {
		return { ...VIDE, lien, sorte: 'runbook', source, sections: sommaire(t.lu.titres) };
	}
	return { lien, sorte: 'section', source, sections: [], ...sectionDeMarche(t.lu.lignes, t.titre) };
}

/** L'action mène-t-elle à une section précise ? Le tableau le dit sur le ticket. */
export async function aUneMarche(
	contexte: Contexte,
	projet: Projet,
	action: Pick<Case, 'lien' | 'branche'>
): Promise<boolean> {
	if (!action.lien?.includes('#') || /^https?:/.test(action.lien)) return false;
	const { chemin, voulue } = decouperLien(action.lien);
	return !!voulue && !!(await trouver(contexte, projet, action, chemin, voulue))?.titre;
}
