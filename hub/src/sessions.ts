import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { ErreurDite } from '@jc/shared/langue.ts';
import { court, type Config } from './config.ts';
import { horsDuService, isolerSession } from './isolation.ts';

/**
 * Lancer et piloter des sessions Claude Code d'arrière-plan, par la commande `claude` elle-même
 * (des interfaces documentées : `claude --bg`, `claude agents --json`, `stop`, `attach`).
 *
 * - Une session d'arrière-plan ne démarre que dans un dossier « de confiance » pour Claude Code
 *   (`~/.claude.json`, `projects.<chemin>.hasTrustDialogAccepted`), lu ici sans jamais l'écrire.
 * - Elle démarre avec Remote Control : elle a un lien claude.ai et se suit depuis l'app Claude. Sans
 *   compte Claude (un serveur local, une clé d'API), l'option ne fait rien : vu sur la 2.1.358.
 */

export const MODES = ['auto', 'plan', 'default', 'acceptEdits'];

export class ErreurLancement extends ErreurDite {
	readonly statut: number;
	constructor(fr: string, en: string, statut = 400) {
		super(fr, en);
		this.statut = statut;
	}
}

export function verifierMode(mode: string, modes: readonly string[]): void {
	if (!modes.includes(mode))
		throw new ErreurLancement(`mode inconnu « ${mode} »`, `unknown mode "${mode}"`);
}

/** Un nom de modèle entre dans une ligne de commande : jamais une option. */
export function verifierModele(modele: string): void {
	if (!/^[A-Za-z0-9@][\w.:/@[\]+ -]{0,199}$/.test(modele))
		throw new ErreurLancement(`modèle illisible « ${modele} »`, `unreadable model "${modele}"`);
}

export function lancerCommande(
	bin: string,
	args: string[],
	options: { cwd?: string; timeout?: number; env?: NodeJS.ProcessEnv } = {}
): Promise<{ ok: boolean; sortie: string; absente: boolean }> {
	return new Promise((ok) => {
		execFile(
			bin,
			args,
			{ timeout: 30_000, maxBuffer: 4 * 1024 * 1024, ...options },
			(err, stdout, stderr) =>
				ok({ ok: !err, sortie: `${stdout}${stderr}`, absente: err?.code === 'ENOENT' })
		);
	});
}

export interface Agent {
	id: string | null;
	sessionId: string;
	cwd: string;
	kind: string;
	name: string | null;
	status: string | null;
	/** Pour une session d'arrière-plan : `working`, `blocked`, `done`… */
	state: string | null;
	startedAt: number | null;
}

let cacheAgents: { quand: number; agents: Agent[] } | null = null;

/** `claude agents --json`, gardé deux secondes : l'interface le demande à chaque rafraîchissement. */
export async function listerAgents(bin: string): Promise<Agent[]> {
	if (cacheAgents && Date.now() - cacheAgents.quand < 2000) return cacheAgents.agents;
	const r = await lancerCommande(bin, ['agents', '--json'], { timeout: 15_000 });
	let agents: Agent[] = [];
	if (r.ok) {
		try {
			const brut = JSON.parse(r.sortie.slice(r.sortie.indexOf('['))) as Record<string, unknown>[];
			agents = brut
				.filter((a) => typeof a.sessionId === 'string')
				.map((a) => ({
					id: typeof a.id === 'string' ? a.id : null,
					sessionId: a.sessionId as string,
					cwd: typeof a.cwd === 'string' ? a.cwd : '',
					kind: typeof a.kind === 'string' ? a.kind : 'inconnu',
					name: typeof a.name === 'string' ? a.name : null,
					status: typeof a.status === 'string' ? a.status : null,
					state: typeof a.state === 'string' ? a.state : null,
					startedAt: typeof a.startedAt === 'number' ? a.startedAt : null
				}));
		} catch {
			// Une sortie inattendue : on fait sans, la liste de ~/.claude/sessions suffit.
		}
	}
	cacheAgents = { quand: Date.now(), agents };
	return agents;
}

export function oublierAgents(): void {
	cacheAgents = null;
}

/** Les dossiers où Claude Code accepte de travailler sans demander. */
export async function dossiersDeConfiance(
	fichier = join(homedir(), '.claude.json')
): Promise<Set<string>> {
	try {
		const d = JSON.parse(await readFile(fichier, 'utf8')) as {
			projects?: Record<string, { hasTrustDialogAccepted?: boolean }>;
		};
		return new Set(
			Object.entries(d.projects ?? {})
				.filter(([, v]) => v?.hasTrustDialogAccepted === true)
				.map(([k]) => k)
		);
	} catch {
		return new Set();
	}
}

/**
 * Le dossier où lancer : le premier candidat de confiance, dans l'ordre donné (le worktree de la
 * branche de l'action, le dossier du projet), puis l'ancêtre le plus proche qui est lui-même un
 * projet suivi (un espace de travail pour ses dépôts). `null` si aucun.
 */
export function choisirDossier(
	candidats: string[],
	projetsConnus: string[],
	confiance: Set<string>
): string | null {
	for (const c of candidats) if (confiance.has(c)) return c;
	const base = candidats[candidats.length - 1];
	if (!base) return null;
	let d = dirname(base);
	while (d !== dirname(d)) {
		if (confiance.has(d) && projetsConnus.some((p) => p === d)) return d;
		d = dirname(d);
	}
	return null;
}

/** `claude --bg` : rend l'identifiant de la session d'arrière-plan, hors du service du hub. */
export async function lancer(
	config: Pick<Config, 'claude' | 'claudeBin' | 'isoler' | 'memoireSession'>,
	options: {
		dossier: string;
		nom: string;
		mode: string;
		consigne: string;
		modele?: string | null;
		/** Un fichier de réglages de plus : un autre serveur de modèles, pour cette session seulement. */
		reglages?: string | null;
	}
): Promise<{ jobId: string; nom: string }> {
	verifierMode(options.mode, MODES);
	if (options.modele) verifierModele(options.modele);
	const args = [
		'--bg',
		'--remote-control',
		options.nom,
		'-n',
		options.nom,
		...(options.reglages ? ['--settings', options.reglages] : []),
		...(options.modele ? ['--model', options.modele] : []),
		'--permission-mode',
		options.mode,
		options.consigne
	];
	const ou = { cwd: options.dossier, timeout: 60_000 };
	const enclos = config.isoler ? horsDuService(config.claudeBin, args) : null;
	let r = enclos && (await lancerCommande(enclos.bin, enclos.args, ou));
	// systemd-run n'a pas pu créer le scope : la commande n'est pas partie, on la lance sans lui.
	if (!r || r.absente || (!r.ok && /^Failed to /m.test(r.sortie))) {
		if (r) console.error('session lancée sans enclos :', r.sortie.trim());
		r = await lancerCommande(config.claudeBin, args, ou);
	}
	if (/not trusted/i.test(r.sortie)) {
		throw new ErreurLancement(
			`Claude Code ne fait pas confiance à ${court(options.dossier)} : lance \`claude\` une fois dans ce dossier et accepte.`,
			`Claude Code does not trust ${court(options.dossier)}: run \`claude\` once in that folder and accept.`,
			409
		);
	}
	const m = /backgrounded\s*·\s*([0-9a-f]{6,})\s*·\s*(.+)/.exec(r.sortie);
	if (!m)
		throw new ErreurLancement(
			`claude n'a pas lancé la session : ${r.sortie.trim().slice(0, 300) || 'aucune sortie'}`,
			`claude did not start the session: ${r.sortie.trim().slice(0, 300) || 'no output'}`,
			502
		);
	oublierAgents();
	const jobId = m[1];
	if (config.isoler) {
		void isolerSession(config.claude, jobId, config.memoireSession).then(
			(unite) => unite ?? console.error(`session ${jobId} : pas annoncée, donc sans plafond`),
			(e) => console.error(`session ${jobId} : pas d'enclos à elle :`, e)
		);
	}
	return { jobId, nom: m[2].trim() };
}

export async function arreter(bin: string, jobId: string): Promise<void> {
	if (!/^[0-9a-f]{6,16}$/.test(jobId))
		throw new ErreurLancement('identifiant de session invalide', 'invalid session id');
	const r = await lancerCommande(bin, ['stop', jobId]);
	oublierAgents();
	if (!r.ok)
		throw new ErreurLancement(
			`claude stop a échoué : ${r.sortie.trim().slice(0, 200)}`,
			`claude stop failed: ${r.sortie.trim().slice(0, 200)}`,
			502
		);
}
