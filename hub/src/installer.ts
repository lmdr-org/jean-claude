import { existsSync } from 'node:fs';
import { homedir, networkInterfaces, userInfo } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { spawn } from 'node:child_process';
import { de } from '@jc/shared/humain.ts';
import { ErreurDite, estLangue, selon, type Bilingue, type Langue } from '@jc/shared/langue.ts';
import {
	court,
	DEPOT,
	developper,
	fichierReglages,
	langueDuTerminal,
	lireConfig
} from './config.ts';
import {
	humainDe,
	identiteGit,
	installer,
	preparerInstallation,
	preparerRetrait,
	retirer,
	type Choix,
	type Etape,
	type Lieux
} from './installation.ts';
import { aSystemd } from './isolation.ts';
import { BaseOpenCode } from './opencode-base.ts';
import { identifiant, trouver } from './outils.ts';
import { lireRegistre } from './registre.ts';
import { reperer } from './reperage.ts';

/**
 * `pnpm installer` et `pnpm desinstaller` : des questions avec une réponse d'office, puis tout ce qui sera
 * écrit, puis un accord. Rien n'est écrit avant. En français ou en anglais (`--langue`).
 */

const AIDE_FR = `pnpm installer      les questions, ce qui sera écrit, puis l'installation
pnpm desinstaller   ce qui sera retiré, puis le retrait ; tes suivis restent

  --essai             tout montrer, ne rien écrire
  --oui               les réponses d'office, sans question
  --langue fr         la langue des suivis et de l'installation (fr ou en)
  --nom Alice         à qui sont les gestes
  --suivi ~/suivi     le dossier des suivis
  --racine ~/projets  un dossier de projets (à répéter)
  --port 4780         le port du hub
  --reseau            ouvrir le hub au réseau local (sinon : cette machine seulement)
  --sans-sessions     le hub ne lancera pas de session
  --sans-service      pas de service systemd : le hub se lance à la main
  --sans-claude       ne rien écrire dans la configuration de Claude Code
  --sans-opencode     ne rien écrire dans la configuration d'OpenCode`;

const AIDE_EN = `pnpm installer      the questions, what will be written, then the installation
pnpm uninstaller    what will be removed, then the removal; your tracking files stay

  --dry-run           show everything, write nothing
  --yes               the default answers, without questions
  --language en       the language of the tracking files and of the installation (fr or en)
  --name Alice        whose steps they are
  --tracking ~/work   the folder of the tracking files
  --root ~/projects   a folder of projects (can be repeated)
  --port 4780         the port of the hub
  --network           open the hub to the local network (otherwise: this machine only)
  --no-sessions       the hub will not start sessions
  --no-service        no systemd service: the hub is started by hand
  --no-claude         write nothing in the configuration of Claude Code
  --no-opencode       write nothing in the configuration of OpenCode`;

/** Les options en anglais, et celles qu'elles veulent dire. */
const OPTIONS: Record<string, string> = {
	help: 'aide',
	'dry-run': 'essai',
	yes: 'oui',
	language: 'langue',
	name: 'nom',
	tracking: 'suivi',
	root: 'racine',
	network: 'reseau',
	'no-sessions': 'sans-sessions',
	'no-service': 'sans-service',
	'no-claude': 'sans-claude',
	'no-opencode': 'sans-opencode'
};

export const enFrancais = (args: string[]) =>
	args.map((a) =>
		a.replace(/^--([\w-]+)/, (tout, nom: string) => (OPTIONS[nom] ? `--${OPTIONS[nom]}` : tout))
	);

let langue: Langue = 'fr';
let t = selon(langue);

/** La langue d'un registre déjà là : elle décide de ce qui s'écrit. */
async function langueDuSuivi(suivi: string): Promise<Langue | null> {
	return existsSync(join(suivi, 'projets.yaml')) ? (await lireRegistre(suivi)).langue : null;
}

/** La langue demandée, sinon celle du registre déjà là, sinon celle du terminal. */
async function parler(demandee: string | undefined): Promise<void> {
	if (demandee !== undefined && !estLangue(demandee)) {
		throw new ErreurDite(
			`langue inconnue : ${demandee} (fr ou en)`,
			`unknown language: ${demandee} (fr or en)`
		);
	}
	langue = demandee ?? (await langueDuSuivi(lireConfig().suivi)) ?? langueDuTerminal();
	t = selon(langue);
}

const aide = () => dire(t(AIDE_FR, AIDE_EN));

const gras = (s: string) => (process.stdout.isTTY ? `\x1b[1m${s}\x1b[0m` : s);
const pale = (s: string) => (process.stdout.isTTY ? `\x1b[2m${s}\x1b[0m` : s);
const dire = (s = '') => console.log(s);

function lieux(): Lieux {
	const config = lireConfig();
	const claudeBin = isAbsolute(config.claudeBin)
		? config.claudeBin
		: (trouver(config.claudeBin) ?? config.claudeBin);
	const outils = [
		process.execPath,
		claudeBin,
		...[config.opencodeBin, 'git', 'python3', 'curl'].map(trouver)
	];
	const reglages = fichierReglages();
	const configurations = process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config');
	return {
		depot: DEPOT,
		claude: config.claude,
		claudeJson: config.claudeJson,
		claudeBin,
		reglages,
		jeton: config.fichierJeton,
		manifeste: join(dirname(reglages), 'installation.json'),
		opencode: join(configurations, 'opencode'),
		unite: join(
			configurations,
			'systemd/user',
			`${process.env.JC_SERVICE ?? 'jean-claude'}.service`
		),
		node: process.execPath,
		// Le service ne voit pas l'environnement du shell : ce qui y déplace les configurations le suit.
		environnement: Object.fromEntries(
			['JC_REGLAGES', 'CLAUDE_CONFIG_DIR', 'OPENCODE_CONFIG', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME']
				.filter((k) => process.env[k])
				.map((k) => [k, process.env[k]!])
		),
		chemins: [
			...new Set([
				...outils.filter((o) => o !== null && isAbsolute(o)).map((o) => dirname(o!)),
				'/usr/local/bin',
				'/usr/bin',
				'/bin'
			])
		]
	};
}

/** Ce qu'il faut, et ce qui manque : le nécessaire arrête, le reste se dit. */
async function verifier(brancher: { claude: boolean; opencode: boolean }): Promise<void> {
	const manque: string[] = [];
	if (Number(process.versions.node.split('.')[0]) < 24) {
		const ici = process.versions.node;
		manque.push(t(`Node 24 ou plus (ici ${ici})`, `Node 24 or later (here ${ici})`));
	}
	if (!trouver('git')) manque.push('git');
	else if (!(await identiteGit('user.email'))) {
		manque.push(
			t(
				'une identité git (git config --global user.name et user.email)',
				'a git identity (git config --global user.name and user.email)'
			)
		);
	}
	// Chacun peut manquer, ou se refuser ; pas les deux sans l'avoir demandé.
	const { claudeBin, opencodeBin } = lireConfig();
	const sansAgent = ![claudeBin, opencodeBin].some(trouver);
	if ((brancher.claude || brancher.opencode) && sansAgent) {
		manque.push(
			t(
				'un agent dans le PATH : claude (Claude Code) ou opencode (sinon, --sans-claude --sans-opencode : le hub sert alors le suivi à tout client MCP)',
				'an agent in the PATH: claude (Claude Code) or opencode (otherwise --no-claude --no-opencode: the hub then serves the tracking to any MCP client)'
			)
		);
	}
	if (manque.length) {
		console.error(t(`Il manque : ${manque.join(', ')}.`, `Missing: ${manque.join(', ')}.`));
		process.exit(1);
	}
	if (brancher.claude && trouver(claudeBin) && !trouver('curl')) {
		dire(
			t(
				'Sans curl, le hook de démarrage ne dira rien.',
				'Without curl, the start hook stays silent.'
			)
		);
	}
	if (!trouver('python3')) {
		dire(
			t(
				'Sans python3, le terminal d’une session ne s’ouvrira pas.',
				'Without python3, the terminal of a session will not open.'
			)
		);
	}
}

async function questions(l: Lieux, options: Record<string, unknown>): Promise<Choix> {
	const config = lireConfig();
	const oui = options.oui === true;
	const rl = oui ? null : createInterface({ input: process.stdin, output: process.stdout });
	const demander = async (question: string, office: string): Promise<string> => {
		if (!rl) return office;
		return (await rl.question(`${gras(question)} ${pale(`[${office}]`)} `)).trim() || office;
	};
	const ouiNon = async (question: string, office: boolean): Promise<boolean> =>
		/^[oy]/i.test(await demander(`${question} (${t('o/n', 'y/n')})`, office ? t('o', 'y') : 'n'));

	try {
		const prenom = (await identiteGit('user.name'))?.split(/\s+/)[0] || userInfo().username;
		const nom =
			(options.nom as string) ??
			(await demander(
				t('Ton nom, sur tes gestes ?', 'Your name, for the steps only you can do?'),
				prenom
			));

		const neuf = !existsSync(l.reglages) && !existsSync(join(config.suivi, 'projets.yaml'));
		const office = neuf ? t('~/suivi', '~/tracking') : court(config.suivi);
		const suivi =
			(options.suivi as string) ??
			(await demander(
				t(
					'Le dossier des suivis (un dépôt git) ?',
					'The folder of the tracking files (a git repository)?'
				),
				office
			));

		const racines = await choisirRacines(l, options.racine as string[] | undefined, demander);
		const port = Number(
			options.port ??
				(await demander(t('Le port du hub ?', 'The port of the hub?'), String(config.port)))
		);
		if (!Number.isInteger(port) || port < 1 || port > 65535)
			throw new ErreurDite('port invalide', 'invalid port');

		if (rl) {
			dire(
				pale(
					t(
						'\nLe hub peut lancer des sessions, donc du code. Sur le réseau local, le jeton de\n' +
							'son lien suffit pour ça, et il passe en clair : à réserver à un réseau où tu connais tout le monde.',
						'\nThe hub can start sessions, and so run code. On the local network, the token in its\n' +
							'link is enough for that, and it travels unencrypted: only for a network where you know everyone.'
					)
				)
			);
		}
		const reseau =
			options.reseau === true ||
			(await ouiNon(
				t(
					'L’ouvrir au réseau local, pour ton téléphone ?',
					'Open it to the local network, for your phone?'
				),
				config.hote === '0.0.0.0'
			));
		const sessions =
			options['sans-sessions'] !== true &&
			(await ouiNon(
				t('Pouvoir lancer des sessions depuis une fiche ?', 'Allow starting sessions from a card?'),
				config.sessions
			));
		const service =
			options['sans-service'] !== true &&
			aSystemd() &&
			(await ouiNon(
				t(
					'Le lancer comme service, à l’ouverture de ta session ?',
					'Run it as a service, when you log in?'
				),
				true
			));
		return {
			langue: (await langueDuSuivi(developper(suivi))) ?? langue,
			marque: identifiant(nom) || t('moi', 'me'),
			nom,
			suivi: developper(suivi),
			racines,
			port,
			hote: reseau ? '0.0.0.0' : '127.0.0.1',
			sessions,
			service,
			brancher: options['sans-claude'] !== true && trouver(l.claudeBin) !== null,
			opencode: options['sans-opencode'] !== true && trouver(config.opencodeBin) !== null
		};
	} finally {
		rl?.close();
	}
}

async function choisirRacines(
	l: Lieux,
	donnees: string[] | undefined,
	demander: (q: string, office: string) => Promise<string>
): Promise<Choix['racines']> {
	const racine = (chemin: string) => {
		const vrai = developper(chemin);
		return {
			chemin: court(vrai),
			groupe: identifiant(vrai.split('/').pop() ?? '') || t('autre', 'other')
		};
	};
	if (donnees?.length) return donnees.map(racine);
	const chezOpenCode = await new BaseOpenCode(lireConfig().opencodeBase).transcripts();
	const reperees = await reperer(
		l.claude,
		chezOpenCode.map((s) => ({ cwd: s.dossierClaude, modifie: s.modifie }))
	);
	if (!reperees.length) {
		return [
			racine(
				await demander(
					t('Le dossier qui range tes projets ?', 'The folder your projects are in?'),
					t('~/projets', '~/projects')
				)
			)
		];
	}
	dire(t('\nTes projets, d’après tes sessions :', '\nYour projects, according to your sessions:'));
	for (const [i, r] of reperees.entries()) {
		const noms = r.projets.slice(0, 4).join(', ') + (r.projets.length > 4 ? '…' : '');
		dire(`  ${i + 1}. ${court(r.chemin)}  ${pale(`${r.projets.length}${t(' :', ':')} ${noms}`)}`);
	}
	const office = reperees
		.map((r, i) => (r.projets.length > 1 ? i + 1 : 0))
		.filter(Boolean)
		.join(' ');
	const reponse = await demander(
		t(
			'Lesquels suivre ? (des numéros, ou des chemins ; tous leurs dossiers seront des projets)',
			'Which ones to track? (numbers, or paths; every folder in them will be a project)'
		),
		office || '1'
	);
	return reponse.split(/[\s,]+/).map((x) => {
		const r = /^\d+$/.test(x) ? reperees[Number(x) - 1] : undefined;
		if (/^\d+$/.test(x) && !r) {
			throw new ErreurDite(`pas de dossier ${x} dans la liste`, `no folder ${x} in the list`);
		}
		return r ? { chemin: court(r.chemin), groupe: r.groupe } : racine(x);
	});
}

const SORTES: Record<Etape['sorte'], Bilingue> = {
	creer: { fr: 'écrit', en: 'write' },
	ajouter: { fr: 'ajoute', en: 'add' },
	remplacer: { fr: 'remplace', en: 'replace' },
	lancer: { fr: 'lance', en: 'run' },
	garder: { fr: 'garde', en: 'keep' },
	bloquee: { fr: 'à toi', en: 'for you' }
};

function montrer(etapes: Etape[]): void {
	for (const e of etapes) {
		dire(`\n${gras(`${SORTES[e.sorte][langue].padEnd(8)} ${e.ou}`)}`);
		dire(`         ${e.titre}${e.note ? ` (${e.note})` : ''}`);
		if (e.apercu) dire(e.apercu.trimEnd().replace(/^/gm, pale('       │ ')));
	}
}

async function accord(question: string): Promise<boolean> {
	const rl = createInterface({ input: process.stdin, output: process.stdout });
	try {
		return /^[oy]/i.test((await rl.question(`\n${gras(question)} (${t('o/n', 'y/n')}) `)).trim());
	} finally {
		rl.close();
	}
}

const lancer = (bin: string, args: string[]) =>
	new Promise<boolean>((ok) => {
		spawn(bin, args, { cwd: DEPOT, stdio: 'inherit' })
			.on('error', () => ok(false))
			.on('exit', (code) => ok(code === 0));
	});

async function repond(port: number): Promise<boolean> {
	for (let i = 0; i < 30; i++) {
		const r = await fetch(`http://127.0.0.1:${port}/api/sante`).catch(() => null);
		if (r?.ok) return true;
		await new Promise((ok) => setTimeout(ok, 500));
	}
	return false;
}

export async function commandeInstaller(args: string[]): Promise<void> {
	const { values: options } = parseArgs({
		args: enFrancais(args),
		options: {
			aide: { type: 'boolean' },
			essai: { type: 'boolean' },
			oui: { type: 'boolean' },
			langue: { type: 'string' },
			nom: { type: 'string' },
			suivi: { type: 'string' },
			racine: { type: 'string', multiple: true },
			port: { type: 'string' },
			reseau: { type: 'boolean' },
			'sans-sessions': { type: 'boolean' },
			'sans-service': { type: 'boolean' },
			'sans-claude': { type: 'boolean' },
			'sans-opencode': { type: 'boolean' }
		}
	});
	await parler(options.langue);
	if (options.aide) return aide();
	const l = lieux();
	await verifier({ claude: !options['sans-claude'], opencode: !options['sans-opencode'] });
	const c = await questions(l, options);
	const etapes = await preparerInstallation(l, c);
	dire(
		t(
			'\nVoici tout ce qui sera écrit. Les projets, eux, ne sont jamais modifiés.',
			'\nHere is everything that will be written. The projects themselves are never changed.'
		)
	);
	montrer(etapes);

	if (options.essai) {
		return dire(
			t('\nC’était un essai : rien n’est écrit.', '\nThis was a dry run: nothing is written.')
		);
	}
	if (!etapes.some((e) => e.faire)) {
		dire(t('\nTout est déjà en place.', '\nEverything is already in place.'));
	} else {
		if (!options.oui && !(await accord(t('On y va ?', 'Go ahead?')))) {
			return dire(t('Rien n’est écrit.', 'Nothing is written.'));
		}
		await installer(l, etapes, (e) => dire(`  ✓ ${e.ou}`));
	}

	if (!existsSync(join(DEPOT, 'app/build/index.html'))) {
		dire(
			t(
				'\nL’interface n’est pas encore construite : pnpm build',
				'\nThe interface is not built yet: pnpm build'
			)
		);
		if (!(await lancer('pnpm', ['build']))) {
			dire(
				t(
					'La construction a échoué : relance pnpm build.',
					'The build failed: run pnpm build again.'
				)
			);
		}
	}
	dire();
	if (c.service && (await repond(c.port))) {
		dire(
			gras(
				t(
					'Le hub tourne. Ouvre ce lien une fois par appareil, il porte ton jeton :',
					'The hub is running. Open this link once on each device, it carries your token:'
				)
			)
		);
		await lancer(process.execPath, ['hub/src/cli.ts', 'lien']);
		dire(
			pale(
				t(
					'\nAprès une déconnexion, le service s’arrête ; pour l’éviter : loginctl enable-linger',
					'\nAfter you log out, the service stops; to avoid that: loginctl enable-linger'
				)
			)
		);
	} else {
		if (c.service) {
			dire(
				t(
					'Le service ne répond pas encore : journalctl --user -u jean-claude -n 30',
					'The service does not answer yet: journalctl --user -u jean-claude -n 30'
				)
			);
		}
		dire(
			t(
				'Le hub se lance avec `pnpm hub`, et `pnpm lien` donne l’adresse de l’interface.',
				'`pnpm hub` starts the hub, and `pnpm url` gives the address of the interface.'
			)
		);
	}
	if (
		c.hote === '0.0.0.0' &&
		!Object.values(networkInterfaces())
			.flat()
			.some((a) => !a?.internal)
	) {
		dire(
			t(
				'Aucun réseau local n’est visible d’ici pour l’instant.',
				'No local network can be seen from here for now.'
			)
		);
	}
	dire(
		t(
			`Les sessions déjà ouvertes verront le suivi ${de(humainDe(c).nom)} à leur prochain démarrage.`,
			`Sessions already open will see ${humainDe(c).nom}'s tracking the next time they start.`
		)
	);
	dire(t('Pour tout retirer : pnpm desinstaller', 'To remove everything: pnpm uninstaller'));
}

export async function commandeDesinstaller(args: string[]): Promise<void> {
	const { values: options } = parseArgs({
		args: enFrancais(args),
		options: {
			aide: { type: 'boolean' },
			essai: { type: 'boolean' },
			oui: { type: 'boolean' },
			langue: { type: 'string' }
		}
	});
	await parler(options.langue);
	if (options.aide) return aide();
	const l = lieux();
	const retraits = await preparerRetrait(l, langue);
	if (!retraits.length) {
		return dire(
			t(
				`Aucune installation guidée n’est notée dans ${court(l.manifeste)}. Une installation faite à la main\n` +
					'se retire à la main : docs/fonctionnement.md, « Retirer à la main ».',
				`No guided installation is recorded in ${court(l.manifeste)}. An installation made by hand is\n` +
					'removed by hand: README.md, "Remove it".'
			)
		);
	}
	for (const r of retraits) {
		dire(
			`${gras(r.retire ? t('retire ', 'remove') : t('laisse ', 'leave '))} ${r.ou}  ${r.titre}${r.note ? ` (${r.note})` : ''}`
		);
	}
	if (options.essai) {
		return dire(
			t('\nC’était un essai : rien n’est retiré.', '\nThis was a dry run: nothing is removed.')
		);
	}
	if (!options.oui && !(await accord(t('On retire ?', 'Remove?')))) {
		return dire(t('Rien n’est retiré.', 'Nothing is removed.'));
	}
	await retirer(l, retraits, (r) => r.retire && dire(`  ✓ ${r.ou}`));
	dire(
		t(
			'\nC’est retiré. Il reste le dossier de Jean-Claude, et tes suivis.',
			"\nRemoved. What is left: Jean-Claude's folder, and your tracking files."
		)
	);
}
