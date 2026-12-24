import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { lstat, mkdir, mkdtemp, readdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { lireSuivi } from '@jc/shared/suivi.ts';
import { lireConfig } from '../src/config.ts';
import {
	ecrireEnv,
	identiteGit,
	installer,
	preparerInstallation,
	preparerRetrait,
	retirer,
	type Choix,
	type Lieux
} from '../src/installation.ts';
import { enFrancais } from '../src/installer.ts';
import { commandeHook, unite } from '../src/modeles.ts';
import { lireRegistre } from '../src/registre.ts';
import { reperer } from '../src/reperage.ts';

Object.assign(process.env, {
	GIT_AUTHOR_NAME: 't',
	GIT_AUTHOR_EMAIL: 't@t',
	GIT_COMMITTER_NAME: 't',
	GIT_COMMITTER_EMAIL: 't@t'
});

async function maison(): Promise<{ d: string; l: Lieux; c: Choix }> {
	const d = await mkdtemp(join(tmpdir(), 'jc-'));
	process.env.FAUX_CLAUDE_JSON = join(d, '.claude.json');
	const l: Lieux = {
		depot: join(d, 'jean-claude'),
		claude: join(d, '.claude'),
		claudeJson: join(d, '.claude.json'),
		claudeBin: new URL('./faux-claude-mcp.mjs', import.meta.url).pathname,
		opencode: join(d, '.config/opencode'),
		reglages: join(d, '.config/jean-claude/reglages.env'),
		jeton: join(d, '.config/jean-claude/jeton'),
		manifeste: join(d, '.config/jean-claude/installation.json'),
		unite: join(d, '.config/systemd/user/jean-claude.service'),
		node: '/opt/node/bin/node',
		chemins: ['/opt/node/bin', '/usr/bin'],
		environnement: {}
	};
	const c: Choix = {
		langue: 'fr',
		marque: 'alice',
		nom: 'Alice',
		suivi: join(d, 'suivi'),
		racines: [{ chemin: join(d, 'projets'), groupe: 'projets' }],
		port: 4791,
		hote: '127.0.0.1',
		sessions: false,
		// Le service touche au vrai systemd de la machine : essayé à part.
		service: false,
		brancher: true,
		opencode: true
	};
	return { d, l, c };
}

const lire = (f: string) => readFile(f, 'utf8');
/** Tous les fichiers d'un dossier et leur contenu, hors git. */
async function photo(d: string): Promise<Record<string, string>> {
	const noms = (await readdir(d, { recursive: true, withFileTypes: true }))
		.filter((e) => e.isFile() && !e.parentPath.includes('/.git'))
		.map((e) => join(e.parentPath, e.name));
	return Object.fromEntries(
		await Promise.all(noms.sort().map(async (n) => [n.slice(d.length), await lire(n)]))
	);
}

test('une installation neuve : rien avant l’accord, tout y est, et le hub lit ses réglages', async () => {
	const { d, l, c } = await maison();
	const etapes = await preparerInstallation(l, c);
	assert.deepEqual(
		etapes.map((e) => e.sorte),
		['creer', 'creer', 'lancer', 'ajouter', 'ajouter', 'creer', 'creer']
	);
	assert.deepEqual(await readdir(d), [], 'préparer n’écrit rien');

	await installer(l, etapes);
	const registre = await lireRegistre(c.suivi);
	assert.deepEqual(registre.humains, ['alice']);
	assert.equal(registre.gestes, 'Gestes d’Alice');
	assert.equal(registre.racines[0].chemin, join(d, 'projets'));
	assert.match(
		execFileSync('git', ['-C', c.suivi, 'log', '--format=%s']).toString(),
		/le registre de Jean-Claude/
	);
	const config = lireConfig({ JC_REGLAGES: l.reglages });
	assert.deepEqual(
		[config.suivi, config.port, config.hote, config.sessions],
		[c.suivi, 4791, '127.0.0.1', false]
	);

	const reglages = JSON.parse(await lire(join(l.claude, 'settings.json')));
	assert.equal(reglages.hooks.SessionStart[0].hooks[0].command, commandeHook(4791));
	const regle = await lire(join(l.claude, 'CLAUDE.md'));
	assert.match(regle, /qui: \["alice"\]/);
	assert.doesNotMatch(regle, /Camille/);
	const skill = await lire(join(l.claude, 'skills/suivi/SKILL.md'));
	assert.match(skill, /^---\nname: suivi\n/);
	// Le modèle de suivi que le skill donne se lit avec la grammaire du hub.
	const modele = /```markdown\n([\s\S]*?)```/.exec(skill)![1];
	assert.equal(lireSuivi(modele).cases.length, 4);

	// Refaite, elle ne change rien.
	const avant = await photo(d);
	const encore = await preparerInstallation(l, c);
	assert.ok(
		encore.every((e) => e.sorte === 'garder'),
		encore.map((e) => e.sorte).join()
	);
	assert.deepEqual(await photo(d), avant);

	// Retirée, il ne reste que les suivis.
	await writeFile(l.jeton, 'x');
	await retirer(l, await preparerRetrait(l));
	const reste = Object.keys(await photo(d));
	assert.deepEqual(reste, ['/.claude.json', '/suivi/projets.yaml']);
	assert.deepEqual(JSON.parse(await lire(l.claudeJson)).mcpServers, {});
	assert.ok(!existsSync(join(l.claude, 'skills/suivi')));
});

test('la configuration de quelqu’un d’autre : on ajoute à la suite, et le retrait la rend à l’octet près', async () => {
	const { d, l, c } = await maison();
	await mkdir(join(d, 'dotfiles'));
	await mkdir(l.claude);
	// Un `settings.json` rangé dans des dotfiles, indenté à sa façon, avec un autre hook.
	const sien =
		'{\n    "model": "opus",\n    "permissions": { "allow": ["Bash(ls:*)", "Read"] },\n    "hooks": {\n        "SessionStart": [{ "hooks": [{ "type": "command", "command": "echo bonjour" }] }]\n    }\n}\n';
	await writeFile(join(d, 'dotfiles/settings.json'), sien);
	await symlink(join(d, 'dotfiles/settings.json'), join(l.claude, 'settings.json'));
	await writeFile(join(l.claude, 'CLAUDE.md'), '# Mes règles\n\nTutoie-moi.\n');
	await writeFile(l.claudeJson, '{"mcpServers":{"autre":{"command":"x"}},"projects":{}}');
	const avant = await photo(d);

	await installer(l, await preparerInstallation(l, c));
	assert.ok(
		(await lstat(join(l.claude, 'settings.json'))).isSymbolicLink(),
		'le lien reste un lien'
	);
	const reglages = JSON.parse(await lire(join(d, 'dotfiles/settings.json')));
	assert.equal(reglages.model, 'opus');
	assert.deepEqual(
		reglages.hooks.SessionStart.map((g: { hooks: { command: string }[] }) => g.hooks[0].command),
		['echo bonjour', commandeHook(4791)]
	);
	const regles = await lire(join(l.claude, 'CLAUDE.md'));
	assert.ok(regles.startsWith('# Mes règles\n\nTutoie-moi.\n\n<!-- jean-claude'));

	await retirer(l, await preparerRetrait(l));
	const apres = await photo(d);
	delete apres['/suivi/projets.yaml'];
	assert.deepEqual(apres, avant);
});

test('ce qui a changé depuis l’installation est laissé, et le reste se retire', async () => {
	const { l, c } = await maison();
	await installer(l, await preparerInstallation(l, c));
	const skill = join(l.claude, 'skills/suivi/SKILL.md');
	await writeFile(skill, (await lire(skill)) + '\nMa phrase.\n');
	const regles = join(l.claude, 'CLAUDE.md');
	await writeFile(regles, `# Avant\n\n${await lire(regles)}\n# Après\n`);
	const reglages = join(l.claude, 'settings.json');
	const lus = JSON.parse(await lire(reglages));
	await writeFile(reglages, JSON.stringify({ ...lus, model: 'opus' }, null, 2));

	const retraits = await preparerRetrait(l);
	assert.match(retraits.find((r) => r.ou.includes('SKILL'))!.note!, /laissé/);
	await retirer(l, retraits);
	assert.match(await lire(skill), /Ma phrase/);
	assert.equal(await lire(regles), '# Avant\n\n# Après\n');
	assert.deepEqual(JSON.parse(await lire(reglages)), { model: 'opus' });
	assert.deepEqual(await preparerRetrait(l), []);
});

test('une installation faite à la main est reconnue et gardée', async () => {
	const { l, c } = await maison();
	await mkdir(join(l.claude, 'skills/suivi'), { recursive: true });
	await mkdir(c.suivi);
	await writeFile(join(c.suivi, 'projets.yaml'), 'humains: [alice]\n');
	await writeFile(join(l.claude, 'skills/suivi/SKILL.md'), 'le mien');
	await writeFile(
		join(l.claude, 'CLAUDE.md'),
		'# Le suivi des projets (Jean-Claude)\n\nÀ ma façon.\n'
	);
	await writeFile(
		join(l.claude, 'settings.json'),
		JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ command: commandeHook(4791) }] }] } })
	);
	await writeFile(
		l.claudeJson,
		JSON.stringify({ mcpServers: { suivi: { type: 'http', url: 'http://127.0.0.1:4791/mcp' } } })
	);
	await mkdir(join(l.unite, '..'), { recursive: true });
	await writeFile(l.unite, '[Unit]\nDescription=à la main\n');
	const etapes = await preparerInstallation(l, { ...c, service: true });
	assert.deepEqual(
		etapes.map((e) => e.sorte),
		['garder', 'creer', 'garder', 'garder', 'garder', 'garder', 'creer', 'garder']
	);

	// Un autre hub déjà branché : on le dit, on ne le remplace pas.
	const autre = await preparerInstallation(l, { ...c, port: 4999 });
	assert.deepEqual(autre.filter((e) => e.sorte === 'bloquee').length, 2);
	assert.match(autre.find((e) => e.titre.includes('MCP'))!.note!, /4791/);

	// Un `settings.json` illisible : le morceau à coller, et rien d'écrit.
	await writeFile(join(l.claude, 'settings.json'), '{ // des commentaires\n}');
	const [, , , hook] = await preparerInstallation(l, c);
	assert.equal(hook.sorte, 'bloquee');
	assert.equal(hook.faire, undefined);
	assert.match(hook.apercu!, /local\/contexte/);
});

test('les réglages et l’unité : des valeurs avec des espaces, le node de la machine', async () => {
	assert.equal(
		ecrireEnv({ A: '~/suivi', B: 'mes suivis "à moi"' }),
		'A=~/suivi\nB="mes suivis \\"à moi\\""\n'
	);
	const u = unite(
		{
			depot: '/d/100% jc',
			node: '/opt/n 24/node',
			chemins: ['/opt/n 24', '/bin'],
			environnement: { JC_REGLAGES: '/r' }
		},
		'fr'
	);
	assert.match(u, /^Environment="JC_REGLAGES=\/r"$/m);
	assert.match(u, /^WorkingDirectory=\/d\/100%% jc$/m);
	assert.match(u, /^ExecStart="\/opt\/n 24\/node" hub\/src\/main\.ts$/m);
	assert.match(u, /^Environment="PATH=\/opt\/n 24:\/bin"$/m);
	assert.doesNotMatch(u, /0\.0\.0\.0/);
});

test('les projets se trouvent d’après les dossiers où un agent a travaillé', async () => {
	// Hors de /tmp, que le repérage écarte : un dossier personnel d'essai sous le dossier de test.
	const base = join(import.meta.dirname, '.essai-reperage');
	await mkdir(base, { recursive: true });
	const m = await mkdtemp(join(base, 'm-'));
	const { rm } = await import('node:fs/promises');
	try {
		const claude = join(m, '.claude');
		const travail = async (cwd: string, nom: string) => {
			await mkdir(join(claude, 'projects', nom), { recursive: true });
			await mkdir(cwd, { recursive: true });
			await writeFile(
				join(claude, 'projects', nom, 's.jsonl'),
				`{"type":"file-history-snapshot"}\n${JSON.stringify({ type: 'user', cwd })}\n`
			);
		};
		for (const p of ['potager', 'marmite']) {
			await mkdir(join(m, 'projets', p), { recursive: true });
			execFileSync('git', ['init', '-q', join(m, 'projets', p)]);
		}
		await travail(join(m, 'projets/potager/src'), 'a');
		await travail(join(m, 'projets/potager/.claude/worktrees/x'), 'b');
		await travail(join(m, 'projets/marmite'), 'c');
		await travail(m, 'd');
		await travail(join(m, 'clients/librairie'), 'e');
		execFileSync('git', ['init', '-q', join(m, 'clients/librairie')]);
		// Ce qu'OpenCode a gardé compte autant : ici, un projet que Claude Code n'a jamais ouvert.
		await mkdir(join(m, 'projets/fleuriste'));
		const chezOpenCode = [
			{ cwd: join(m, 'projets/fleuriste'), modifie: 1 },
			{ cwd: join(m, 'effacé'), modifie: 2 }
		];
		const r = await reperer(claude, chezOpenCode, m);
		assert.deepEqual(
			r.map((x) => [x.chemin.slice(m.length), x.groupe, x.projets.toSorted()]),
			[
				['/projets', 'projets', ['fleuriste', 'marmite', 'potager']],
				['/clients', 'clients', ['librairie']]
			]
		);
	} finally {
		await rm(base, { recursive: true, force: true });
	}
});

test('l’identité git est celle de la personne, pas celle du dossier de Jean-Claude', async () => {
	const { d, l } = await maison();
	const ici = process.cwd();
	execFileSync('git', ['init', '-q', l.depot]);
	execFileSync('git', ['-C', l.depot, 'config', 'user.name', 'Un Dépôt']);
	process.env.GIT_CONFIG_GLOBAL = join(d, '.gitconfig');
	await writeFile(process.env.GIT_CONFIG_GLOBAL, '[user]\n\tname = Alice Martin\n');
	try {
		process.chdir(l.depot);
		assert.equal(await identiteGit('user.name', d), 'Alice Martin');
		assert.equal(await identiteGit('user.email', d), null);
	} finally {
		process.chdir(ici);
		delete process.env.GIT_CONFIG_GLOBAL;
	}
});

test('en anglais : ce qui s’écrit, ce que le hub en relit, et le retrait', async () => {
	const { d, l, c } = await maison();
	const en: Choix = { ...c, langue: 'en' };
	const etapes = await preparerInstallation(l, en);
	const dit = etapes.map((e) => `${e.titre} ${e.note ?? ''} ${e.apercu ?? ''}`).join('\n');
	assert.doesNotMatch(dit, /[éèàêç]|\b(les|des|une)\b/);
	await installer(l, etapes);

	const registre = await lireRegistre(c.suivi);
	assert.deepEqual(
		[registre.langue, registre.nom, registre.gestes, registre.humains, registre.racines],
		['en', 'Alice', 'For Alice', ['alice'], c.racines]
	);
	const skill = await lire(join(l.claude, 'skills/tracking/SKILL.md'));
	const modele = /```markdown\n([\s\S]*?)```/.exec(skill)![1];
	assert.equal(lireSuivi(modele).cases.length, 4);
	assert.equal(lireSuivi(modele).meta.etat, 'en-cours');

	assert.ok((await preparerInstallation(l, en)).every((e) => e.sorte === 'garder'));
	// Changer de langue remplace notre bloc, au lieu d'en poser un second.
	await installer(l, await preparerInstallation(l, c));
	const regles = await lire(join(l.claude, 'CLAUDE.md'));
	assert.equal(regles.match(/<!-- jean-claude/g)!.length, 2);
	assert.match(regles, /Le suivi des projets/);

	const retraits = await preparerRetrait(l, 'en');
	assert.doesNotMatch(retraits.map((r) => `${r.titre} ${r.note ?? ''}`).join(), /[éèàêç]/);
	await retirer(l, retraits);
	assert.deepEqual(Object.keys(await photo(d)), ['/.claude.json', '/suivi/projets.yaml']);
});

test('les options de l’installateur se disent aussi en anglais', () => {
	assert.deepEqual(
		enFrancais(['--dry-run', '--name', 'Ann', '--root=~/projects', '--port', '4790', '--essai']),
		['--essai', '--nom', 'Ann', '--racine=~/projects', '--port', '4790', '--essai']
	);
});

test('OpenCode seul : un plugin pour ses deux versions, qui donne le MCP et un contexte stable', async (t) => {
	const { d, l, c } = await maison();
	const demandes: string[] = [];
	const hub = createServer((req, res) => {
		demandes.push(req.url!);
		res.end(`contexte ${demandes.length}`);
	});
	await new Promise<void>((ok) => hub.listen(0, '127.0.0.1', ok));
	t.after(() => hub.close());
	const { port } = hub.address() as AddressInfo;
	const seul: Choix = { ...c, port, brancher: false };
	await installer(l, await preparerInstallation(l, seul));
	const fichier = join(l.opencode, 'plugins/jean-claude.js');
	assert.deepEqual(
		Object.keys(await photo(d)).filter((f) => !f.startsWith('/.config/jean-claude')),
		['/.config/opencode/plugins/jean-claude.js', '/suivi/projets.yaml'],
		'rien chez Claude Code'
	);

	// Le plugin, tel qu'OpenCode le charge.
	const { default: module } = (await import(fichier)) as {
		default: {
			id: string;
			server: (x: { directory: string }) => Promise<{
				config: (c: object) => Promise<void>;
				'experimental.chat.system.transform': (
					x: { sessionID?: string },
					y: { system: string[] }
				) => Promise<void>;
			}>;
			setup: (ctx: object) => Promise<void>;
		};
	};
	const plugin = await module.server({ directory: '/d/mon projet' });
	const suivi = { type: 'remote', url: `http://127.0.0.1:${port}/mcp` };
	const neuve = { model: 'x/y' };
	await plugin.config(neuve);
	assert.deepEqual(neuve, { model: 'x/y', mcp: { suivi } });
	const reglee = { mcp: { suivi: { type: 'local' }, autre: {} } };
	await plugin.config(reglee);
	assert.deepEqual(reglee.mcp, { suivi: { type: 'local' }, autre: {} });

	const dire = async (sessionID?: string) => {
		const system = ['base'];
		await plugin['experimental.chat.system.transform']({ sessionID }, { system });
		return system.slice(1);
	};
	assert.deepEqual(await dire('ses_1'), ['contexte 1']);
	assert.deepEqual(await dire('ses_1'), ['contexte 1'], 'le même tout au long de la session');
	assert.deepEqual(await dire('ses_2'), ['contexte 2']);
	assert.deepEqual(await dire(), []);
	assert.equal(demandes[0], '/local/contexte?cwd=%2Fd%2Fmon%20projet');

	// La version 2 : les mêmes choses, par ses propres crochets.
	assert.equal(module.id, 'jean-claude');
	const serveurs = new Map<string, object>();
	let crochet = async (_: object) => {};
	await module.setup({
		location: { directory: '/d/mon projet' },
		mcp: { transform: async (f: (m: Map<string, object>) => void) => f(serveurs) },
		session: { hook: async (_: string, f: typeof crochet) => void (crochet = f) }
	});
	assert.deepEqual(serveurs.get('suivi'), { ...suivi, oauth: false, codemode: false });
	const dire2 = async (sessionID: string) => {
		const system: object[] = [];
		await crochet({ sessionID, system });
		return system;
	};
	assert.deepEqual(await dire2('ses_3'), [{ type: 'text', text: 'contexte 3' }]);
	assert.deepEqual(await dire2('ses_3'), [{ type: 'text', text: 'contexte 3' }]);

	// Un autre port remplace notre plugin ; un plugin changé à la main est gardé, et reste au retrait.
	const [change] = (await preparerInstallation(l, { ...seul, port: 4799 })).filter((e) =>
		e.ou.includes('opencode')
	);
	assert.equal(change.sorte, 'remplacer');
	await writeFile(fichier, 'export const LeMien = 1;\n');
	const etapes = await preparerInstallation(l, seul);
	assert.ok(etapes.every((e) => e.sorte === 'garder'));
	await retirer(l, await preparerRetrait(l));
	assert.match(await lire(fichier), /LeMien/);
});
