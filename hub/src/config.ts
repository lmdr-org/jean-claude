import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { ErreurDite, langueDe, type Langue } from '@jc/shared/langue.ts';
import { aSystemd, lireMemoire } from './isolation.ts';

export interface Config {
	/** Le dépôt de suivi : `projets.yaml` et un `<id>.md` par projet. */
	suivi: string;
	/** Le dossier de Claude Code. */
	claude: string;
	hote: string;
	port: number;
	/** La build statique de l'interface. */
	app: string;
	fichierJeton: string;
	/** Secondes entre deux passages complets. */
	intervalle: number;
	/** Pousser les commits du suivi vers son dépôt distant, s'il en a un. */
	pousser: boolean;
	/** Lancer, piloter et arrêter des sessions ; sinon le hub ne tient que le suivi. */
	sessions: boolean;
	/** Lancer les sessions hors du service du hub, chacune dans son scope systemd. */
	isoler: boolean;
	/** Le plafond de mémoire d'une session, en octets ; `null` : aucun. */
	memoireSession: number | null;
	/** Le binaire `claude` (hors du PATH de systemd : `~/.local/bin/claude`). */
	claudeBin: string;
	/** La configuration de Claude Code, lue pour savoir quels dossiers sont de confiance. */
	claudeJson: string;
	/** Des réglages de Claude Code à choisir au lancement, un fichier par modèle (`qwen-local.json`). */
	modeles: string;
	opencodeBin: string;
	/** La base où OpenCode garde ses sessions, lue seulement. */
	opencodeBase: string;
	/** Le serveur OpenCode que le hub a lancé : son port, son mot de passe, ses sessions. */
	opencodeServeur: string;
	/** Ce que `reglages.env` donne d'autre que nos réglages (une clé d'API) : passé à OpenCode. */
	environnement: Record<string, string>;
}

/** Le dossier de Jean-Claude lui-même. */
export const DEPOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** Les réglages écrits par l'installation : des lignes `JC_PORT=4780`, que systemd lit aussi. */
export function fichierReglages(env: NodeJS.ProcessEnv = process.env): string {
	return developper(env.JC_REGLAGES ?? '~/.config/jean-claude/reglages.env');
}

function lireReglages(fichier: string): NodeJS.Dict<string> {
	try {
		return parseEnv(readFileSync(fichier, 'utf8'));
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code === 'ENOENT') return {};
		throw e;
	}
}

/** Les réglages : l'environnement d'abord, puis le fichier, puis les valeurs par défaut. */
export function lireConfig(environnement: NodeJS.ProcessEnv = process.env): Config {
	const reglages = lireReglages(fichierReglages(environnement));
	const env = { ...reglages, ...environnement };
	const maison = homedir();
	// Claude Code range sa configuration dans CLAUDE_CONFIG_DIR quand on le lui demande.
	const claude = env.JC_CLAUDE ?? env.CLAUDE_CONFIG_DIR;
	const claudeJson =
		env.JC_CLAUDE_JSON ??
		(env.CLAUDE_CONFIG_DIR ? join(env.CLAUDE_CONFIG_DIR, '.claude.json') : '~/.claude.json');
	const memoireSession = lireMemoire(env.JC_SESSION_MEMOIRE ?? '50%');
	if (memoireSession === undefined) {
		throw new ErreurDite(
			`JC_SESSION_MEMOIRE=${env.JC_SESSION_MEMOIRE} : attendu 4G, 512M, 50% ou 0 (sans plafond)`,
			`JC_SESSION_MEMOIRE=${env.JC_SESSION_MEMOIRE}: expected 4G, 512M, 50% or 0 (no cap)`
		);
	}
	const fichierJeton = developper(env.JC_JETON ?? '~/.config/jean-claude/jeton');
	const opencodeIci = join(maison, '.opencode/bin/opencode');
	return {
		suivi: developper(env.JC_SUIVI ?? '~/documents/suivi'),
		claude: developper(claude ?? '~/.claude'),
		// Cette machine seulement : le hub lance du code, l'ouvrir au réseau se décide.
		hote: env.JC_HOTE ?? '127.0.0.1',
		port: Number(env.JC_PORT ?? 4780),
		app: env.JC_APP ? developper(env.JC_APP) : join(DEPOT, 'app/build'),
		fichierJeton,
		intervalle: Number(env.JC_INTERVALLE ?? 120),
		pousser: env.JC_POUSSER !== '0',
		sessions: env.JC_SESSIONS !== '0',
		isoler: env.JC_ISOLER !== '0' && aSystemd(environnement),
		memoireSession,
		claudeBin:
			env.JC_CLAUDE_BIN ??
			(existsSync(join(maison, '.local/bin/claude'))
				? join(maison, '.local/bin/claude')
				: 'claude'),
		claudeJson: developper(claudeJson),
		modeles: join(dirname(fichierReglages(environnement)), 'modeles'),
		opencodeBin: env.JC_OPENCODE_BIN ?? (existsSync(opencodeIci) ? opencodeIci : 'opencode'),
		opencodeBase: join(
			developper(env.XDG_DATA_HOME ?? '~/.local/share'),
			'opencode',
			'opencode.db'
		),
		opencodeServeur: join(dirname(fichierJeton), 'opencode.json'),
		environnement: Object.fromEntries(
			Object.entries(reglages).filter((e): e is [string, string] => !!e[1] && !/^JC_/.test(e[0]))
		)
	};
}

/** La langue du terminal, tant qu'aucun registre ne dit celle des suivis. */
export function langueDuTerminal(env: NodeJS.ProcessEnv = process.env): Langue {
	return langueDe(env.LC_ALL || env.LC_MESSAGES || env.LANG) ?? 'en';
}

/** `/home/…/x` → `~/x`, pour l'affichage. */
export function court(chemin: string): string {
	const maison = homedir();
	return chemin === maison || chemin.startsWith(maison + '/')
		? '~' + chemin.slice(maison.length)
		: chemin;
}

/** `~/x` → `/home/…/x`. */
export function developper(chemin: string): string {
	if (chemin === '~') return homedir();
	if (chemin.startsWith('~/')) return join(homedir(), chemin.slice(2));
	return resolve(chemin);
}

/** Le jeton d'accès à l'API : lu, ou créé au premier lancement (lisible par l'utilisateur seul). */
export async function lireJeton(fichier: string): Promise<string> {
	try {
		const jeton = (await readFile(fichier, 'utf8')).trim();
		if (jeton.length >= 32) return jeton;
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
	}
	const jeton = randomBytes(32).toString('base64url');
	await mkdir(dirname(fichier), { recursive: true, mode: 0o700 });
	await writeFile(fichier, jeton + '\n', { mode: 0o600 });
	return jeton;
}
