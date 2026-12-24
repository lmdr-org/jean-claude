import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, realpath, rename, rm, rmdir, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { isDeepStrictEqual, parseEnv } from 'node:util';
import { humain, type Humain } from '@jc/shared/humain.ts';
import { LANGUES, selon, type Langue } from '@jc/shared/langue.ts';
import { court } from './config.ts';
import {
	adresseMcp,
	commandeHook,
	DEBUT,
	ENTETE_PLUGIN,
	ENTETE_UNITE,
	FIN,
	groupeHook,
	NOM_SKILL,
	pluginOpenCode,
	registreNeuf,
	regle,
	skill,
	TITRE_REGLE,
	unite,
	type Pour
} from './modeles.ts';

/**
 * L'installation, étape par étape : chacune dit où elle écrit et quoi, avant de le faire. Ce qui est déjà
 * en place (une installation faite à la main) est gardé tel quel. Ce qui est écrit est noté dans un
 * manifeste, que le retrait défait à l'envers ; ce que quelqu'un a changé depuis est laissé, et dit.
 *
 * C'est la seule partie de Jean-Claude qui écrit dans la configuration d'un agent, et seulement après
 * accord. Le hub, lui, n'y écrit jamais.
 */

export interface Lieux {
	/** Le dossier de Jean-Claude. */
	depot: string;
	/** La configuration de Claude Code : `~/.claude` et `~/.claude.json`. */
	claude: string;
	claudeJson: string;
	claudeBin: string;
	/** La configuration d'OpenCode : `~/.config/opencode`. */
	opencode: string;
	reglages: string;
	jeton: string;
	manifeste: string;
	/** L'unité systemd ; son nom est celui du service. */
	unite: string;
	node: string;
	/** Les dossiers du PATH que l'unité donnera au hub, et ce qu'elle ne peut pas deviner. */
	chemins: string[];
	environnement: Record<string, string>;
}

export interface Choix {
	/** La langue des suivis, et de tout ce que l'installation écrit. */
	langue: Langue;
	/** La marque des gestes (`alice`) et le nom affiché (`Alice`). */
	marque: string;
	nom: string;
	suivi: string;
	racines: { chemin: string; groupe: string }[];
	port: number;
	hote: string;
	sessions: boolean;
	service: boolean;
	/** Brancher Claude Code : le MCP, le hook, la règle, le skill. */
	brancher: boolean;
	/** Brancher OpenCode : son plugin, qui donne le MCP et le contexte de démarrage. */
	opencode: boolean;
}

/** Ce qu'une étape a laissé, pour le défaire. */
export type Trace =
	| { genre: 'fichier'; chemin: string; empreinte: string }
	| { genre: 'bloc'; chemin: string; cree: boolean }
	| { genre: 'hook'; chemin: string; commande: string; cree: boolean }
	| { genre: 'mcp'; url: string }
	| { genre: 'service'; chemin: string; empreinte: string }
	| { genre: 'suivi'; chemin: string };

export interface Etape {
	titre: string;
	/** Où : un fichier, ou la commande lancée. */
	ou: string;
	/** `garder` : déjà en place, rien ne change ; `bloquee` : à faire à la main, `note` dit pourquoi. */
	sorte: 'creer' | 'ajouter' | 'remplacer' | 'lancer' | 'garder' | 'bloquee';
	/** Exactement ce qui sera écrit. */
	apercu: string | null;
	note?: string;
	faire?: () => Promise<Trace | null>;
}

const empreinte = (s: string) => createHash('sha256').update(s).digest('hex');
const lire = (f: string) => readFile(f, 'utf8').catch(() => null);

export function executer(
	bin: string,
	args: string[],
	cwd?: string
): Promise<{ ok: boolean; sortie: string }> {
	return new Promise((ok) => {
		execFile(bin, args, { cwd, timeout: 60_000 }, (err, stdout, stderr) =>
			ok({ ok: !err, sortie: `${stdout}${stderr}`.trim() || (err?.message ?? '') })
		);
	});
}

/**
 * L'identité git de la personne, lue depuis son dossier personnel : lue d'ici, ce serait celle que le
 * dossier de Jean-Claude se donne peut-être, et elle ne vaut pas pour le suivi.
 */
export async function identiteGit(
	cle: 'user.name' | 'user.email',
	dossier = homedir()
): Promise<string | null> {
	const r = await executer('git', ['config', cle], dossier);
	return (r.ok && r.sortie) || null;
}

async function exiger(bin: string, args: string[], cwd?: string): Promise<void> {
	const r = await executer(bin, args, cwd);
	if (!r.ok) throw new Error(`${basename(bin)} ${args.join(' ')} : ${r.sortie}`);
}

/** Écrit d'un coup, à travers un lien symbolique s'il y en a un (des dotfiles), en gardant ses droits. */
async function poser(fichier: string, texte: string, mode = 0o644): Promise<void> {
	await mkdir(dirname(fichier), { recursive: true });
	const vrai = await realpath(fichier).catch(() => fichier);
	const droits = await stat(vrai).then(
		(s) => s.mode & 0o777,
		() => mode
	);
	const temporaire = `${vrai}.${process.pid}.tmp`;
	await writeFile(temporaire, texte, { mode: droits });
	await rename(temporaire, vrai);
}

const copieDe = (fichier: string) => `${fichier}.avant-jean-claude`;

/** Avant de toucher à un fichier de quelqu'un : une copie à côté, la première fois. */
async function copier(fichier: string, texte: string): Promise<void> {
	if ((await lire(copieDe(fichier))) === null)
		await writeFile(copieDe(fichier), texte, { mode: 0o600 });
}

/** `KEY=valeur`, entre guillemets si besoin : lu par `util.parseEnv` et par un shell. */
export function ecrireEnv(valeurs: Record<string, string>): string {
	return Object.entries(valeurs)
		.map(([k, v]) => `${k}=${/^[\w./:@~+%-]*$/.test(v) ? v : JSON.stringify(v)}\n`)
		.join('');
}

export function humainDe(c: Pick<Choix, 'marque' | 'nom' | 'langue'>): Humain {
	return humain({ humains: [c.marque], nom: c.nom, langue: c.langue });
}

type Reglages = { hooks?: Record<string, { hooks?: { command?: string }[] }[]> } & Record<
	string,
	unknown
>;

/** Le retrait du fichier (deux espaces, une tabulation…), pour ne pas le réécrire en entier. */
function retraitDe(json: string): string {
	return /\n([ \t]+)"/.exec(json)?.[1] ?? '  ';
}

const enJson = (v: unknown, commeDans: string) =>
	JSON.stringify(v, null, retraitDe(commeDans)) +
	(commeDans.endsWith('\n') || !commeDans ? '\n' : '');

/** Les étapes, d'après ce qui est déjà là. Rien n'est écrit ici. */
export async function preparerInstallation(l: Lieux, c: Choix): Promise<Etape[]> {
	const h = humainDe(c);
	const pour: Pour = { h, suivi: court(c.suivi), port: c.port };
	const etapes: Etape[] = [await etapeSuivi(c, h), await etapeReglages(l, c)];
	if (c.brancher) {
		etapes.push(
			await etapeMcp(l, c),
			await etapeHook(l, c),
			await etapeRegle(l, pour),
			await etapeSkill(l, pour)
		);
	}
	if (c.opencode) etapes.push(await etapeOpenCode(l, c));
	if (c.service) etapes.push(await etapeService(l, c.langue));
	return etapes;
}

async function etapeSuivi(c: Choix, h: Humain): Promise<Etape> {
	const t = selon(c.langue);
	const fichier = join(c.suivi, 'projets.yaml');
	const base = {
		titre: t(
			'Le suivi : son dépôt git et son registre',
			'The tracking files: their git repository and their registry'
		),
		ou: court(fichier)
	};
	if ((await lire(fichier)) !== null) {
		return {
			...base,
			sorte: 'garder',
			apercu: null,
			note: t('le registre existe déjà', 'the registry already exists')
		};
	}
	const texte = registreNeuf(h, c.racines);
	return {
		...base,
		sorte: 'creer',
		apercu: texte,
		faire: async () => {
			await mkdir(c.suivi, { recursive: true });
			if (!(await stat(join(c.suivi, '.git')).catch(() => null))) {
				await exiger('git', ['init', '-q', '-b', 'main', c.suivi]);
			}
			await poser(fichier, texte);
			await exiger('git', ['-C', c.suivi, 'add', '--', 'projets.yaml']);
			// Sans identité git, le premier commit échoue : le hub ne pourrait pas écrire non plus.
			const message = t('chore: le registre de Jean-Claude', "chore: Jean-Claude's registry");
			const args = ['commit', '-q', '-m', message, '--', 'projets.yaml'];
			await exiger('git', ['-C', c.suivi, ...args]);
			return { genre: 'suivi', chemin: c.suivi };
		}
	};
}

async function etapeReglages(l: Lieux, c: Choix): Promise<Etape> {
	const avant = await lire(l.reglages);
	const deja = avant === null ? {} : { ...(parseEnv(avant) as Record<string, string>) };
	const valeurs = {
		...deja,
		JC_SUIVI: court(c.suivi),
		JC_PORT: String(c.port),
		JC_HOTE: c.hote,
		JC_SESSIONS: c.sessions ? '1' : '0'
	};
	const t = selon(c.langue);
	const entete = t(
		'# Les réglages de Jean-Claude (la liste : docs/fonctionnement.md, « Lancer »).',
		'# The settings of Jean-Claude (the list: README.md, "Settings").'
	);
	const texte = `${entete}\n${ecrireEnv(valeurs)}`;
	const base = {
		titre: t('Les réglages du hub', 'The settings of the hub'),
		ou: court(l.reglages)
	};
	if (isDeepStrictEqual(deja, valeurs)) return { ...base, sorte: 'garder', apercu: null };
	return {
		...base,
		sorte: avant === null ? 'creer' : 'remplacer',
		apercu: texte,
		faire: async () => {
			await poser(l.reglages, texte, 0o600);
			return { genre: 'fichier', chemin: l.reglages, empreinte: empreinte(texte) };
		}
	};
}

async function etapeMcp(l: Lieux, { port, langue }: Choix): Promise<Etape> {
	const t = selon(langue);
	const url = adresseMcp(port);
	const args = ['mcp', 'add', '--scope', 'user', '--transport', 'http', 'suivi', url];
	const base = {
		titre: t(
			'Le serveur MCP « suivi » : les sessions lisent et tiennent le suivi',
			'The MCP server "suivi": the sessions read and keep the tracking'
		),
		ou: court(l.claudeJson)
	};
	const deja = JSON.parse((await lire(l.claudeJson)) ?? '{}') as {
		mcpServers?: Record<string, { url?: string }>;
	};
	const la = deja.mcpServers?.suivi;
	if (la) {
		const autre = la.url !== url;
		const note = autre
			? t(
					`il mène à ${la.url ?? 'une commande'}, pas à ${url}`,
					`it points to ${la.url ?? 'a command'}, not to ${url}`
				)
			: undefined;
		return { ...base, sorte: autre ? 'bloquee' : 'garder', apercu: null, note };
	}
	return {
		...base,
		sorte: 'lancer',
		apercu: `claude ${args.join(' ')}`,
		faire: async () => {
			await exiger(l.claudeBin, args);
			return { genre: 'mcp', url };
		}
	};
}

async function etapeHook(l: Lieux, { port, langue }: Choix): Promise<Etape> {
	const t = selon(langue);
	const fichier = join(l.claude, 'settings.json');
	const commande = commandeHook(port);
	const base = {
		titre: t(
			'Le hook de démarrage : chaque session reçoit le reste à faire de son projet',
			'The start hook: each session gets what is left to do in its project'
		),
		ou: court(fichier)
	};
	const texte = await lire(fichier);
	let reglages: Reglages;
	try {
		reglages = JSON.parse(texte?.trim() || '{}') as Reglages;
	} catch {
		const apercu = JSON.stringify({ hooks: { SessionStart: [groupeHook(port, langue)] } }, null, 2);
		const note = t('ce fichier n’est pas du JSON lisible', 'this file is not readable JSON');
		return { ...base, sorte: 'bloquee', apercu, note };
	}
	const groupes = reglages.hooks?.SessionStart ?? [];
	const la = groupes
		.flatMap((g) => g.hooks ?? [])
		.find((x) => x.command?.includes('/local/contexte'))?.command;
	if (la) {
		const autre = !la.includes(`:${port}/`);
		const note = autre
			? t(`il appelle un autre port : ${la}`, `it calls another port: ${la}`)
			: undefined;
		return { ...base, sorte: autre ? 'bloquee' : 'garder', apercu: null, note };
	}
	return {
		...base,
		sorte: 'ajouter',
		apercu: JSON.stringify({ hooks: { SessionStart: [groupeHook(port, langue)] } }, null, 2),
		note:
			texte === null
				? undefined
				: t(
						'ajouté aux hooks déjà là, le reste ne change pas',
						'added to the hooks already there, the rest does not change'
					),
		faire: async () => {
			if (texte !== null) await copier(fichier, texte);
			const hooks = { ...reglages.hooks, SessionStart: [...groupes, groupeHook(port, langue)] };
			await poser(fichier, enJson({ ...reglages, hooks }, texte ?? ''));
			return { genre: 'hook', chemin: fichier, commande, cree: texte === null };
		}
	};
}

async function etapeRegle(l: Lieux, pour: Pour): Promise<Etape> {
	const { langue } = pour.h;
	const t = selon(langue);
	const fichier = join(l.claude, 'CLAUDE.md');
	const base = {
		titre: t(
			'La règle : le suivi ne ment pas, « fait » veut dire vu marcher',
			'The rule: the tracking does not lie, "done" means seen working'
		),
		ou: court(fichier)
	};
	const texte = await lire(fichier);
	const bloc = `${DEBUT[langue]}\n${regle(pour)}${FIN[langue]}\n`;
	if (texte?.includes(bloc)) return { ...base, sorte: 'garder', apercu: null };
	const ancien = texte === null ? null : blocDans(texte);
	if (!ancien && LANGUES.some((x) => texte?.includes(TITRE_REGLE[x]))) {
		return {
			...base,
			sorte: 'garder',
			apercu: null,
			note: t(
				'la règle est déjà là, écrite à la main',
				'the rule is already there, written by hand'
			)
		};
	}
	return {
		...base,
		sorte: ancien ? 'remplacer' : 'ajouter',
		apercu: bloc,
		note:
			texte === null || ancien
				? undefined
				: t(
						'ajoutée à la fin, le reste ne change pas',
						'added at the end, the rest does not change'
					),
		faire: async () => {
			// Un bloc à remplacer : la copie du fichier d'avant nous est déjà faite, s'il y en avait un.
			if (texte !== null && !ancien) await copier(fichier, texte);
			const neuf = ancien
				? texte!.replace(ancien, () => bloc)
				: `${texte ? texte.replace(/\n*$/, '\n\n') : ''}${bloc}`;
			await poser(fichier, neuf);
			return { genre: 'bloc', chemin: fichier, cree: texte === null };
		}
	};
}

/** Notre bloc, de sa marque de début à sa marque de fin, dans une langue ou l'autre. */
function blocDans(texte: string): string | null {
	for (const x of LANGUES) {
		const i = texte.indexOf(DEBUT[x]);
		const j = texte.indexOf(FIN[x], i);
		if (i < 0 || j < 0) continue;
		const fin = j + FIN[x].length;
		return texte.slice(i, fin + (texte[fin] === '\n' ? 1 : 0));
	}
	return null;
}

async function etapeSkill(l: Lieux, pour: Pour): Promise<Etape> {
	const t = selon(pour.h.langue);
	const nom = NOM_SKILL[pour.h.langue];
	const fichier = join(l.claude, 'skills', nom, 'SKILL.md');
	const base = {
		titre: t(
			'Le skill /suivi : faire le point, ou amorcer un suivi',
			'The skill /tracking: bring a tracking file up to date, or write the first one'
		),
		ou: court(fichier)
	};
	const texte = skill(pour);
	const la = await lire(fichier);
	if (la !== null) {
		const note =
			la === texte
				? undefined
				: t(
						`un skill /${nom} est déjà là, il est gardé tel quel`,
						`a skill /${nom} is already there, it is kept as it is`
					);
		return { ...base, sorte: 'garder', apercu: null, note };
	}
	return {
		...base,
		sorte: 'creer',
		apercu: texte,
		faire: async () => {
			await poser(fichier, texte);
			return { genre: 'fichier', chemin: fichier, empreinte: empreinte(texte) };
		}
	};
}

async function etapeOpenCode(l: Lieux, { port, langue }: Choix): Promise<Etape> {
	const t = selon(langue);
	const fichier = join(l.opencode, 'plugins', 'jean-claude.js');
	const base = {
		titre: t(
			'Le plugin OpenCode : le serveur MCP « suivi », et le reste à faire au démarrage',
			'The OpenCode plugin: the MCP server "suivi", and what is left to do at the start'
		),
		ou: court(fichier)
	};
	const texte = pluginOpenCode(port, langue);
	const la = await lire(fichier);
	if (la === texte) return { ...base, sorte: 'garder', apercu: null };
	if (la !== null && !LANGUES.some((x) => la.startsWith(ENTETE_PLUGIN[x]))) {
		return {
			...base,
			sorte: 'garder',
			apercu: null,
			note: t('un plugin écrit à la main est déjà là', 'a plugin written by hand is already there')
		};
	}
	return {
		...base,
		sorte: la === null ? 'creer' : 'remplacer',
		apercu: texte,
		faire: async () => {
			await poser(fichier, texte);
			return { genre: 'fichier', chemin: fichier, empreinte: empreinte(texte) };
		}
	};
}

const nomDuService = (chemin: string) => basename(chemin, '.service');

async function etapeService(l: Lieux, langue: Langue): Promise<Etape> {
	const t = selon(langue);
	const texte = unite(l, langue);
	const nom = nomDuService(l.unite);
	const base = {
		titre: t(
			'Le service : le hub démarre avec ta session',
			'The service: the hub starts when you log in'
		),
		ou: court(l.unite)
	};
	const la = await lire(l.unite);
	if (la !== null && la !== texte && !LANGUES.some((x) => la.startsWith(ENTETE_UNITE[x]))) {
		return {
			...base,
			sorte: 'garder',
			apercu: null,
			note: t('une unité écrite à la main est déjà là', 'a unit written by hand is already there')
		};
	}
	return {
		...base,
		sorte: la === null ? 'creer' : 'remplacer',
		apercu: `${texte}\n# ${t('puis :', 'then:')} systemctl --user enable --now ${nom}`,
		faire: async () => {
			await poser(l.unite, texte);
			await exiger('systemctl', ['--user', 'daemon-reload']);
			await exiger('systemctl', ['--user', 'enable', nom]);
			// `restart` démarre un service arrêté, et relit les réglages d'un service qui tourne.
			await exiger('systemctl', ['--user', 'restart', nom]);
			return { genre: 'service', chemin: l.unite, empreinte: empreinte(texte) };
		}
	};
}

export async function lireManifeste(fichier: string): Promise<Trace[]> {
	const t = await lire(fichier);
	return t === null ? [] : (JSON.parse(t) as { traces: Trace[] }).traces;
}

const memeTrace = (a: Trace, b: Trace) =>
	a.genre === b.genre && ('chemin' in a ? a.chemin : '') === ('chemin' in b ? b.chemin : '');

/** Fait les étapes dans l'ordre ; le manifeste s'écrit après chacune, une panne ne perd rien. */
export async function installer(
	l: Lieux,
	etapes: Etape[],
	dire: (e: Etape) => void = () => {}
): Promise<void> {
	let traces = await lireManifeste(l.manifeste);
	for (const e of etapes) {
		if (!e.faire) continue;
		const t = await e.faire();
		if (t) {
			// Refaite : un fichier que nous avions créé reste « créé par nous ».
			const avant = traces.find((x) => memeTrace(x, t));
			if (avant && 'cree' in avant && 'cree' in t) t.cree = avant.cree || t.cree;
			traces = [...traces.filter((x) => !memeTrace(x, t)), t];
			await poser(l.manifeste, JSON.stringify({ traces }, null, 2) + '\n', 0o600);
		}
		dire(e);
	}
}

export interface Retrait {
	titre: string;
	ou: string;
	/** `false` : laissé en place, et pourquoi. */
	retire: boolean;
	note?: string;
	faire?: () => Promise<void>;
}

/** Le retrait : le manifeste à l'envers. Le dépôt du suivi n'est jamais effacé. */
export async function preparerRetrait(l: Lieux, langue: Langue = 'fr'): Promise<Retrait[]> {
	const t = selon(langue);
	const traces = (await lireManifeste(l.manifeste)).reverse();
	const retraits: Retrait[] = [];
	for (const trace of traces) retraits.push(await retrait(l, trace, t));
	if (traces.length && (await lire(l.jeton)) !== null) {
		retraits.push({
			titre: t('Le jeton d’accès à l’interface', 'The access token of the interface'),
			ou: court(l.jeton),
			retire: true,
			faire: () => rm(l.jeton)
		});
	}
	return retraits;
}

async function retrait(l: Lieux, trace: Trace, t: ReturnType<typeof selon>): Promise<Retrait> {
	if (trace.genre === 'suivi') {
		return {
			titre: t('Tes suivis', 'Your tracking files'),
			ou: court(trace.chemin),
			retire: false,
			note: t(
				'ils sont à toi : des listes à cocher, lisibles sans Jean-Claude',
				'they are yours: checklists, readable without Jean-Claude'
			)
		};
	}
	if (trace.genre === 'mcp') {
		return {
			titre: t('Le serveur MCP « suivi »', 'The MCP server "suivi"'),
			ou: court(l.claudeJson),
			retire: true,
			faire: () => exiger(l.claudeBin, ['mcp', 'remove', '--scope', 'user', 'suivi'])
		};
	}
	const ou = court(trace.chemin);
	const texte = await lire(trace.chemin);
	if (trace.genre === 'service') {
		const nom = nomDuService(trace.chemin);
		return {
			titre: t('Le service', 'The service'),
			ou,
			retire: true,
			faire: async () => {
				await executer('systemctl', ['--user', 'disable', '--now', nom]);
				if (texte !== null && empreinte(texte) === trace.empreinte) await rm(trace.chemin);
				await executer('systemctl', ['--user', 'daemon-reload']);
			},
			note:
				texte !== null && empreinte(texte) !== trace.empreinte
					? t(
							'arrêté ; son fichier a changé depuis, il reste',
							'stopped; its file has changed since, it stays'
						)
					: undefined
		};
	}
	if (texte === null) return { titre: t('Déjà retiré', 'Already removed'), ou, retire: false };
	if (trace.genre === 'fichier') {
		if (empreinte(texte) !== trace.empreinte) {
			return {
				titre: t('Un fichier que tu as changé', 'A file you have changed'),
				ou,
				retire: false,
				note: t('laissé en place', 'left in place')
			};
		}
		return {
			titre: t('Un fichier écrit par l’installation', 'A file written by the installation'),
			ou,
			retire: true,
			faire: async () => {
				await rm(trace.chemin);
				// Son dossier s'il ne contenait que lui (`skills/suivi`).
				await rmdir(dirname(trace.chemin)).catch(() => {});
			}
		};
	}
	if (trace.genre === 'bloc') {
		const bloc = blocDans(texte);
		if (!bloc)
			return {
				titre: t('La règle', 'The rule'),
				ou,
				retire: false,
				note: t('ses marques n’y sont plus', 'its marks are gone')
			};
		return {
			titre: t('La règle', 'The rule'),
			ou,
			retire: true,
			faire: () => rendre(trace.chemin, sansBloc(texte, bloc), trace.cree)
		};
	}
	let reglages: Reglages | null = null;
	try {
		reglages = JSON.parse(texte) as Reglages;
	} catch {
		// Plus bas : laissé.
	}
	const groupes = reglages?.hooks?.SessionStart;
	if (!reglages || !groupes?.some((g) => g.hooks?.some((x) => x.command === trace.commande))) {
		return {
			titre: t('Le hook de démarrage', 'The start hook'),
			ou,
			retire: false,
			note: t('il n’y est plus, ou a changé', 'it is gone, or has changed')
		};
	}
	return {
		titre: t('Le hook de démarrage', 'The start hook'),
		ou,
		retire: true,
		faire: () => {
			const restent = groupes
				.map((g) => ({ ...g, hooks: g.hooks?.filter((x) => x.command !== trace.commande) }))
				.filter((g) => g.hooks?.length);
			const { SessionStart: _, ...autres } = reglages.hooks!;
			const hooks = restent.length ? { ...reglages.hooks, SessionStart: restent } : autres;
			const { hooks: __, ...reste } = reglages;
			const neuf = Object.keys(hooks).length ? { ...reglages, hooks } : reste;
			return rendre(trace.chemin, Object.keys(neuf).length ? enJson(neuf, texte) : '', trace.cree);
		}
	};
}

function memeContenu(a: string, b: string): boolean {
	if (a.trim() === b.trim()) return true;
	try {
		return isDeepStrictEqual(JSON.parse(a || '{}'), JSON.parse(b || '{}'));
	} catch {
		return false;
	}
}

function sansBloc(texte: string, bloc: string): string {
	const i = texte.indexOf(bloc);
	const avant = texte.slice(0, i).replace(/\n+$/, '\n');
	const apres = texte.slice(i + bloc.length).replace(/^\n+/, '');
	return apres ? `${avant.trim() ? avant + '\n' : ''}${apres}` : avant.trim() ? avant : '';
}

/** Rend un fichier sans notre part ; vide et créé par nous, il s'en va. Sa copie part si elle est pareille. */
async function rendre(fichier: string, texte: string, cree: boolean): Promise<void> {
	if (!texte.trim() && cree) await rm(fichier);
	else await poser(fichier, texte);
	const copie = await lire(copieDe(fichier));
	if (copie === null || !memeContenu(copie, texte)) return;
	// Rien d'autre n'a changé depuis : le fichier d'avant revient à l'octet près.
	await poser(fichier, copie);
	await rm(copieDe(fichier));
}

export async function retirer(
	l: Lieux,
	retraits: Retrait[],
	dire: (r: Retrait) => void = () => {}
): Promise<void> {
	for (const r of retraits) {
		await r.faire?.();
		dire(r);
	}
	await rm(l.manifeste, { force: true });
	await rmdir(dirname(l.manifeste)).catch(() => {});
}
