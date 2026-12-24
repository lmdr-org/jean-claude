import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AgentPresent, IdAgent, Modele } from '@jc/shared/types.ts';
import { court, type Config } from './config.ts';
import { OpenCode } from './opencode.ts';
import { trouver } from './outils.ts';
import {
	arreter,
	choisirDossier,
	dossiersDeConfiance,
	ErreurLancement,
	lancer,
	listerAgents,
	MODES
} from './sessions.ts';

/**
 * Les agents que le hub sait lancer : Claude Code (`sessions.ts`) et OpenCode (`opencode.ts`), qui parle à
 * n'importe quel modèle, chez un fournisseur ou sur la machine. Le reste du hub ne connaît que cette
 * interface ; tenir le suivi, lui, ne demande qu'un client MCP, quel que soit l'agent.
 */

export interface Depart {
	dossier: string;
	nom: string;
	mode: string;
	/** `null` : celui de l'agent. */
	modele: string | null;
	consigne: string;
}

/** Ce qu'il faut lancer dans un pseudo-terminal pour entrer dans une session. */
export interface CommandeTerminal {
	bin: string;
	args: string[];
	env?: Record<string, string>;
}

export type Reponse = 'once' | 'reject';

export interface Agent extends AgentPresent {
	readonly modes: readonly string[];
	/** Celui d'office. */
	readonly mode: string;
	/** À quoi se reconnaissent les identifiants de ses sessions. */
	readonly forme: RegExp;
	present(): boolean;
	modeles(dossier: string | null): Promise<Modele[]>;
	/** Le dossier où lancer, parmi les candidats dans l'ordre ; `null` si aucun ne va. */
	choisirDossier(candidats: string[], projets: string[]): Promise<string | null>;
	sansDossier(candidat: string): ErreurLancement;
	lancer(depart: Depart): Promise<{ jobId: string; nom: string }>;
	arreter(jobId: string): Promise<void>;
	terminal(jobId: string): Promise<CommandeTerminal | null>;
	/** Répond à ce qu'elle demande la permission de faire, si l'agent le permet d'ici. */
	repondre?(jobId: string, permission: string, reponse: Reponse): Promise<void>;
}

const ALIAS = ['fable', 'opus', 'sonnet', 'haiku'];

/**
 * Des réglages de Claude Code gardés à côté de ceux du hub, un fichier par modèle : `qwen-local.json`, avec
 * dans `env` l'adresse d'un serveur au format Anthropic (llama.cpp, Ollama, LM Studio, une passerelle).
 * Claude Code les lit lui-même (`--settings`) : le hub ne montre que le modèle et la machine.
 */
export async function modelesRanges(dossier: string): Promise<Modele[]> {
	const noms = await readdir(dossier).catch(() => []);
	const modeles: Modele[] = [];
	for (const n of noms.filter((x) => /^[\w.-]+\.json$/.test(x)).sort()) {
		const id = n.replace(/\.json$/, '');
		let detail = '';
		try {
			const { env } = JSON.parse(await readFile(join(dossier, n), 'utf8')) as {
				env?: Record<string, string>;
			};
			const hote = env?.ANTHROPIC_BASE_URL && new URL(env.ANTHROPIC_BASE_URL).host;
			detail = [env?.ANTHROPIC_MODEL, hote].filter(Boolean).join(', ');
		} catch {
			// Illisible : Claude Code le dira au lancement.
		}
		modeles.push({ id, nom: detail || id });
	}
	return modeles;
}

function claudeCode(config: Config): Agent {
	return {
		id: 'claude',
		nom: 'Claude Code',
		modes: MODES,
		mode: 'auto',
		forme: /^[0-9a-f]{6,16}$/,
		present: () => trouver(config.claudeBin) !== null,
		modeles: async () => [
			...ALIAS.map((id) => ({ id, nom: id })),
			...(await modelesRanges(config.modeles))
		],
		choisirDossier: async (candidats, projets) =>
			choisirDossier(candidats, projets, await dossiersDeConfiance(config.claudeJson)),
		sansDossier: (candidat) =>
			new ErreurLancement(
				`Aucun dossier de ce projet n'a la confiance de Claude Code : lance \`claude\` une fois dans ${court(candidat)} et accepte.`,
				`Claude Code trusts no folder of this project: run \`claude\` once in ${court(candidat)} and accept.`,
				409
			),
		async lancer(depart) {
			const range = (await modelesRanges(config.modeles)).some((m) => m.id === depart.modele);
			const reglages = range ? join(config.modeles, `${depart.modele}.json`) : null;
			return lancer(config, { ...depart, modele: range ? null : depart.modele, reglages });
		},
		arreter: (jobId) => arreter(config.claudeBin, jobId),
		async terminal(jobId) {
			const agents = await listerAgents(config.claudeBin);
			if (!agents.some((a) => a.id === jobId)) return null;
			return { bin: config.claudeBin, args: ['attach', jobId] };
		}
	};
}

export class Agents {
	readonly opencode: OpenCode;
	private readonly tous: Agent[];

	constructor(config: Config) {
		this.opencode = new OpenCode(config);
		this.tous = [claudeCode(config), this.opencode];
	}

	/** Ceux qui sont installés ici, le premier d'office. */
	get presents(): Agent[] {
		return this.tous.filter((a) => a.present());
	}

	get noms(): AgentPresent[] {
		return this.presents.map(({ id, nom }) => ({ id, nom }));
	}

	/** Celui qu'on demande, ou le premier présent. */
	choisir(id: string | null | undefined): Agent {
		const presents = this.presents;
		const a = id ? presents.find((x) => x.id === id) : presents[0];
		if (a) return a;
		if (id && this.tous.some((x) => x.id === (id as IdAgent)))
			throw new ErreurLancement(`${id} n'est pas installé ici`, `${id} is not installed here`, 409);
		throw id
			? new ErreurLancement(`agent inconnu « ${id} »`, `unknown agent "${id}"`)
			: new ErreurLancement(
					'ni Claude Code ni OpenCode ne sont installés ici',
					'neither Claude Code nor OpenCode is installed here',
					409
				);
	}

	/** Celui à qui est une session, d'après la forme de son identifiant. */
	de(jobId: string): Agent | null {
		return this.tous.find((a) => a.forme.test(jobId)) ?? null;
	}
}
