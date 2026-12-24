import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { totalmem } from 'node:os';
import { join } from 'node:path';
import { lireSessionsVives } from './claude.ts';

/**
 * Les sessions hors du service du hub, chacune dans son enclos.
 *
 * `claude --bg` réveille un démon commun, et les sessions naissent dans le groupe de contrôle (cgroup)
 * de ce démon. Réveillé par le hub, il vivait dans `jean-claude.service` : le 29/11/2026, un test trop
 * gourmand lancé par une session a fait tuer le service entier, le hub et toutes les autres avec.
 *
 * - `horsDuService` : la commande part dans un scope à elle ; le démon qu'elle réveille aussi. Arrêter
 *   ou redémarrer le hub ne touche plus aux sessions.
 * - `isolerSession` : une fois la session née, ses processus passent dans leur propre scope, avec un
 *   plafond de mémoire. Au-delà, le noyau tue ce qui y consomme le plus : le test, pas les voisines.
 *
 * OpenCode, lui, fait vivre ses sessions dans un seul serveur : un seul enclos (`enclore`), de la même façon.
 *
 * Sans systemd (macOS, un conteneur), rien de ceci ne s'applique et les sessions se lancent comme avant.
 */

/** Le systemd de l'utilisateur répond ici ; `systemd-run --user` a besoin de son bus. */
export function aSystemd(env: NodeJS.ProcessEnv = process.env): boolean {
	return (
		process.platform === 'linux' &&
		!!env.XDG_RUNTIME_DIR &&
		existsSync(join(env.XDG_RUNTIME_DIR, 'systemd/private'))
	);
}

/** La commande, dans un scope à part : le même dossier, le même environnement, la même sortie. */
export function horsDuService(bin: string, args: string[]): { bin: string; args: string[] } {
	return {
		bin: 'systemd-run',
		args: [
			'--user',
			'--scope',
			'--quiet',
			'--collect',
			'--description=Sessions lancées par Jean-Claude',
			'--',
			bin,
			...args
		]
	};
}

/** `4G`, `512M`, `50%` (de la mémoire de la machine), `0` : pas de plafond ; `undefined` si illisible. */
export function lireMemoire(texte: string, total = totalmem()): number | null | undefined {
	const m = /^(\d+(?:\.\d+)?)\s*([KMGT%]?)$/i.exec(texte.trim());
	if (!m) return undefined;
	const n = Number(m[1]);
	if (n === 0) return null;
	if (m[2] === '%') return Math.round((total * n) / 100);
	return Math.round(n * 1024 ** ' KMGT'.indexOf(m[2].toUpperCase() || ' '));
}

/** Un processus et tous ses descendants, d'après `/proc`. */
export async function descendance(pid: number): Promise<number[]> {
	const enfants = new Map<number, number[]>();
	const pids = (await readdir('/proc')).filter((n) => /^\d+$/.test(n));
	await Promise.all(
		pids.map(async (n) => {
			const stat = await readFile(`/proc/${n}/stat`, 'utf8').catch(() => '');
			// `pid (nom) état ppid …` : le nom peut contenir des espaces et des parenthèses.
			const parent = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]);
			if (parent) enfants.set(parent, [...(enfants.get(parent) ?? []), Number(n)]);
		})
	);
	const tous = [pid];
	for (let i = 0; i < tous.length; i++) tous.push(...(enfants.get(tous[i]) ?? []));
	return tous;
}

function busctl(args: string[]): Promise<{ ok: boolean; sortie: string }> {
	return new Promise((ok) => {
		execFile('busctl', ['--user', ...args], { timeout: 10_000 }, (err, stdout, stderr) =>
			ok({ ok: !err, sortie: `${stdout}${stderr}`.trim() })
		);
	});
}

/** Range des processus déjà nés dans un scope neuf (`StartTransientUnit`, avec leurs `PIDs`). */
export async function mettreEnScope(
	unite: string,
	description: string,
	pids: number[],
	memoire: number | null
): Promise<void> {
	const creer = (proprietes: string[][]) =>
		busctl([
			'call',
			'org.freedesktop.systemd1',
			'/org/freedesktop/systemd1',
			'org.freedesktop.systemd1.Manager',
			'StartTransientUnit',
			'ssa(sv)a(sa(sv))',
			unite,
			'fail',
			String(proprietes.length),
			...proprietes.flat(),
			'0'
		]);
	// `MemoryMax` ne compte pas le swap : sans l'autre plafond, un test glouton y déborde au lieu de mourir.
	const plafond =
		memoire === null
			? []
			: [
					['MemoryMax', 't', String(memoire)],
					['MemorySwapMax', 't', '0']
				];
	const base = [
		['Description', 's', description],
		['PIDs', 'au', String(pids.length), ...pids.map(String)],
		['CollectMode', 's', 'inactive-or-failed'],
		...plafond
	];
	// systemd 253 et suivants arrêtent tout un scope dès qu'un de ses processus manque de mémoire ;
	// on garde la session. Avant, la propriété n'existe pas pour un scope, et ce n'est pas le cas.
	const avec = await creer([...base, ['OOMPolicy', 's', 'continue']]);
	if (avec.ok) return;
	const sans = await creer(base);
	if (!sans.ok) throw new Error(sans.sortie || avec.sortie);
}

/**
 * Un processus et sa descendance, dans un scope à eux. L'un d'eux peut finir pendant qu'on les range :
 * systemd refuse alors tout, on recommence.
 */
export async function enclore(
	nom: string,
	description: string,
	pid: number,
	memoire: number | null
): Promise<string> {
	const unite = `jean-claude-${nom}.scope`;
	for (let essai = 1; ; essai++) {
		try {
			const pids = await descendance(pid);
			await mettreEnScope(unite, description, pids, memoire);
			return unite;
		} catch (e) {
			if (essai === 3) throw e;
		}
	}
}

/**
 * Attend que la session se soit annoncée (`sessions/<pid>.json`), puis l'enclôt. Rend l'unité créée,
 * ou `null` si elle ne s'est pas montrée à temps : elle tourne alors sans plafond, hors du hub.
 */
export async function isolerSession(
	claude: string,
	jobId: string,
	memoire: number | null,
	{ essais = 40, pause = 500 } = {}
): Promise<string | null> {
	for (let i = 0; i < essais; i++) {
		const s = (await lireSessionsVives(claude)).find((x) => x.jobId === jobId);
		if (s) {
			return enclore(`session-${jobId}`, `Session Claude Code ${jobId}`, s.pid, memoire);
		}
		await new Promise((r) => setTimeout(r, pause));
	}
	return null;
}
