import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import type { Commit } from '@jc/shared/types.ts';
import { parallele } from './outils.ts';

/** Lecture seule : aucune commande ici ne change un dépôt. */

function git(
	dossier: string,
	args: string[],
	{ env = {}, entree }: { env?: Record<string, string>; entree?: string } = {}
): Promise<string | null> {
	return new Promise((ok) => {
		const enfant = execFile(
			'git',
			['-C', dossier, ...args],
			{
				timeout: 15_000,
				maxBuffer: 32 * 1024 * 1024,
				env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', LC_ALL: 'C', ...env }
			},
			(err, stdout) => ok(err ? null : stdout)
		);
		// git peut finir avant d'avoir tout lu : l'erreur d'écriture ne dit rien de plus que la sienne.
		enfant.stdin?.on('error', () => {});
		enfant.stdin?.end(entree ?? '');
	});
}

const lignes = (s: string | null) => (s ?? '').split('\n').filter(Boolean);

/** Le dossier `.git` commun à un dépôt et à ses worktrees ; `null` hors d'un dépôt. */
export async function dossierCommun(dossier: string): Promise<string | null> {
	const s = await git(dossier, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
	return s?.trim() || null;
}

/** Le checkout principal d'un dépôt, d'après son dossier commun. */
export function principalDe(commun: string): string {
	return basename(commun) === '.git' ? dirname(commun) : commun;
}

export interface EtatCheckout {
	branche: string | null;
	amont: string | null;
	avance: number;
	retard: number;
	modifies: number;
	dernierCommit: Commit | null;
}

export async function etatCheckout(dossier: string): Promise<EtatCheckout> {
	const [statut, log] = await Promise.all([
		git(dossier, ['status', '--porcelain=v2', '--branch', '--untracked-files=normal']),
		git(dossier, ['log', '-1', '--format=%ct%x09%h%x09%s'])
	]);
	const etat: EtatCheckout = {
		branche: null,
		amont: null,
		avance: 0,
		retard: 0,
		modifies: 0,
		dernierCommit: null
	};
	for (const ligne of (statut ?? '').split('\n')) {
		if (ligne.startsWith('# branch.head ')) {
			const b = ligne.slice(14);
			etat.branche = b === '(detached)' ? null : b;
		} else if (ligne.startsWith('# branch.upstream ')) {
			etat.amont = ligne.slice(18);
		} else if (ligne.startsWith('# branch.ab ')) {
			const m = /\+(\d+) -(\d+)/.exec(ligne);
			if (m) {
				etat.avance = Number(m[1]);
				etat.retard = Number(m[2]);
			}
		} else if (ligne && !ligne.startsWith('#')) {
			etat.modifies++;
		}
	}
	const [date, hash, ...sujet] = (log ?? '').trim().split('\t');
	if (hash) etat.dernierCommit = { date: Number(date) * 1000, hash, sujet: sujet.join('\t') };
	return etat;
}

export async function origine(principal: string): Promise<string | null> {
	return (await git(principal, ['remote', 'get-url', 'origin']))?.trim() || null;
}

export interface EtatDepot {
	origine: string | null;
	brancheDefaut: string | null;
	nonFusionnees: { nom: string; date: number }[];
}

/** Au-delà, une branche se compare trop lentement : on la laisse « ouverte ». */
const MAX_FICHIERS = 300;

/** Déjà répondu : le résultat ne dépend que des deux commits comparés. */
const integrees = new Map<string, boolean>();

/**
 * La branche par défaut contient-elle déjà ce travail, sans l'avoir fusionné ? Un squash, un rebase
 * ou un cherry-pick laissent la branche « pas fusionnée » pour git, alors qu'il n'y a plus rien à en
 * tirer. Quatre indices, du moins cher au plus cher ; dans le doute, elle reste ouverte.
 */
export async function estIntegree(
	principal: string,
	branche: string,
	defaut: string
): Promise<boolean> {
	const cle = `${principal}\0${branche}\0${defaut}`;
	const deja = integrees.get(cle);
	if (deja !== undefined) return deja;
	const r = await comparer(principal, branche, defaut);
	integrees.set(cle, r);
	return r;
}

async function comparer(principal: string, branche: string, defaut: string): Promise<boolean> {
	const base = (await git(principal, ['merge-base', defaut, branche]))?.trim();
	if (!base) return false;

	// 1. Chaque commit a son jumeau, au même changement près (rebase, cherry-pick sans conflit).
	const cherry = lignes(await git(principal, ['cherry', defaut, branche]));
	if (!cherry.length) return false;
	if (cherry.every((l) => l.startsWith('-'))) return true;

	// 2. Chaque commit y a été rejoué : même date d'auteur et même sujet, malgré un conflit résolu.
	const signatures = async (portee: string) =>
		lignes(await git(principal, ['log', '--no-merges', '--format=%at %s', portee]));
	const [siens, siennes] = await Promise.all([
		signatures(`${base}..${branche}`),
		signatures(`${base}..${defaut}`)
	]);
	const connues = new Set(siennes);
	if (siens.length && siens.every((c) => connues.has(c))) return true;

	// 3. La fusionner ne changerait rien : l'arbre obtenu est celui de la branche par défaut.
	if (await fusionVide(principal, branche, defaut)) return true;

	// 4. Un seul commit porte tout son changement (squash), et la suite a retouché les mêmes lignes.
	const fichiers = lignes(
		await git(principal, ['diff', '--name-only', '--no-renames', base, branche])
	);
	if (!fichiers.length || fichiers.length > MAX_FICHIERS) return false;
	const changement = ['--no-renames', '--no-color', '--no-ext-diff'];
	const chemins = fichiers.map((f) => `:(top,literal)${f}`);
	const [sien, ceux] = await Promise.all([
		git(principal, ['diff', ...changement, base, branche]),
		git(principal, [
			'log',
			'-p',
			'--no-merges',
			...changement,
			`${base}..${defaut}`,
			'--',
			...chemins
		])
	]);
	if (!sien || !ceux) return false;
	const ids = async (entree: string) =>
		lignes(await git(principal, ['patch-id', '--stable'], { entree })).map((l) => l.split(' ')[0]);
	const [[id], leurs] = await Promise.all([ids(sien), ids(ceux)]);
	return !!id && leurs.includes(id);
}

/** Une fusion à blanc (git 2.38) : ses objets vont dans un dossier jetable, jamais dans le dépôt. */
async function fusionVide(principal: string, branche: string, defaut: string): Promise<boolean> {
	const objets = (
		await git(principal, ['rev-parse', '--path-format=absolute', '--git-path', 'objects'])
	)?.trim();
	const arbre = (await git(principal, ['rev-parse', `${defaut}^{tree}`]))?.trim();
	if (!objets || !arbre) return false;
	const jetable = await mkdtemp(join(tmpdir(), 'jc-objets-'));
	try {
		const s = await git(principal, ['merge-tree', '--write-tree', defaut, branche], {
			env: { GIT_OBJECT_DIRECTORY: jetable, GIT_ALTERNATE_OBJECT_DIRECTORIES: objets }
		});
		return s?.trim() === arbre;
	} finally {
		await rm(jetable, { recursive: true, force: true });
	}
}

export async function etatDepot(principal: string): Promise<EtatDepot> {
	const [origine, tete, refs] = await Promise.all([
		git(principal, ['remote', 'get-url', 'origin']),
		git(principal, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']),
		git(principal, [
			'for-each-ref',
			'--format=%(refname:short)%09%(objectname)%09%(committerdate:unix)',
			'refs/heads'
		])
	]);
	const locales = lignes(refs).map((l) => {
		const [nom, commit, date] = l.split('\t');
		return { nom, commit, date: Number(date) * 1000 };
	});
	const existe = (nom: string) => locales.some((b) => b.nom === nom);
	let defaut = tete?.trim().replace(/^origin\//, '') || null;
	if (!defaut || !existe(defaut)) defaut = ['main', 'master'].find(existe) ?? defaut;

	let nonFusionnees: EtatDepot['nonFusionnees'] = [];
	if (defaut && existe(defaut)) {
		// Fusionnée ici ou sur le distant : un `main` local en retard sur `origin/main` ne doit pas
		// faire passer pour ouverte une branche que le distant a déjà fusionnée.
		const sur = [`refs/heads/${defaut}`, `refs/remotes/origin/${defaut}`];
		const [dansLocal, dansDistant, ...commits] = await Promise.all([
			...sur.map((ref) =>
				git(principal, [
					'for-each-ref',
					'--format=%(refname:short)',
					`--merged=${ref}`,
					'refs/heads'
				])
			),
			...sur.map((ref) => git(principal, ['rev-parse', '--verify', '-q', `${ref}^{commit}`]))
		]);
		const fusionnees = new Set([...lignes(dansLocal), ...lignes(dansDistant)]);
		const cibles = [...new Set(commits.map((c) => c?.trim()).filter((c) => !!c))] as string[];
		const restantes = locales.filter((b) => !fusionnees.has(b.nom));
		const deja = await parallele(restantes, 4, async (b) => {
			for (const cible of cibles) if (await estIntegree(principal, b.commit, cible)) return true;
			return false;
		});
		nonFusionnees = restantes
			.filter((_, i) => !deja[i])
			.map(({ nom, date }) => ({ nom, date }))
			.sort((a, b) => b.date - a.date);
	}
	return { origine: origine?.trim() || null, brancheDefaut: defaut, nonFusionnees };
}

/** Pour reconnaître deux clones d'un même dépôt : `ssh://git@hote:30022/app/x.git` ≡ `git@hote:app/x`. */
export function normaliserOrigine(url: string): string {
	let u = url
		.trim()
		.replace(/\.git$/, '')
		.replace(/\/+$/, '');
	u = u.replace(/^[a-z+]+:\/\//, '').replace(/^[^@/]+@/, '');
	u = u.replace(/^([^/:]+):\d+\//, '$1/').replace(/^([^/:]+):/, '$1/');
	return u.toLowerCase();
}
