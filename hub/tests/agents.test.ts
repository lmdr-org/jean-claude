import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import type { Lancement, Projet, Reglages, SessionVive } from '@jc/shared/types.ts';
import WebSocket from 'ws';
import { modelesRanges } from '../src/agents.ts';
import type { Config } from '../src/config.ts';
import { Ecrivain } from '../src/ecrivain.ts';
import { Etat } from '../src/etat.ts';
import { creerServeur } from '../src/serveur.ts';
import { verifierModele } from '../src/sessions.ts';
import { configEssai } from './config-essai.ts';

Object.assign(process.env, {
	GIT_AUTHOR_NAME: 't',
	GIT_AUTHOR_EMAIL: 't@t',
	GIT_COMMITTER_NAME: 't',
	GIT_COMMITTER_EMAIL: 't@t'
});

const FAUX = new URL('./faux-opencode.mjs', import.meta.url).pathname;

async function maison(plus: (d: string) => Partial<Config> = () => ({})) {
	const d = await mkdtemp(join(tmpdir(), 'jc-'));
	const alpha = join(d, 'projets/alpha');
	const suivi = join(d, 'suivi');
	await mkdir(alpha, { recursive: true });
	await mkdir(suivi);
	await writeFile(
		join(suivi, 'projets.yaml'),
		`racines:\n  - chemin: ${join(d, 'projets')}\n    groupe: perso\n`
	);
	await writeFile(
		join(suivi, 'alpha.md'),
		'---\nprojet: alpha\n---\n## En cours\n- [ ] Écrire les tests ^ab12\n'
	);
	for (const args of [
		['init', '-q', '-b', 'main'],
		['add', '.'],
		['commit', '-q', '-m', 'init']
	])
		execFileSync('git', ['-C', suivi, ...args]);
	process.env.FAUX_OPENCODE_JOURNAL = join(d, 'opencode.jsonl');
	const config = configEssai(d, {
		opencodeBin: FAUX,
		environnement: { CLE_D_API: 'une-cle' },
		...plus(d)
	});
	return { d, alpha, suivi, config };
}

async function monter(t: { after: (f: () => void) => void }, config: Config) {
	const etat = new Etat(config);
	await etat.rafraichir();
	const serveur = creerServeur(etat, new Ecrivain(etat, { pousser: false }), 'le-jeton', '0.0.0');
	await new Promise<void>((ok) => serveur.listen(0, '127.0.0.1', ok));
	t.after(() => serveur.close());
	const base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
	const demander = async <T>(chemin: string, method = 'GET', corps?: unknown) => {
		const r = await fetch(base + chemin, {
			method,
			headers: { Authorization: 'Bearer le-jeton', 'Content-Type': 'application/json' },
			body: corps === undefined ? undefined : JSON.stringify(corps)
		});
		return { statut: r.status, corps: (await r.json()) as T & { erreur?: string } };
	};
	return { etat, base, demander };
}

const journalDe = async (d: string) =>
	(await readFile(join(d, 'opencode.jsonl'), 'utf8'))
		.trim()
		.split('\n')
		.map((l) => JSON.parse(l) as { cle?: string; chemin?: string; ou?: string; b?: unknown });

/** Ce que chaque version d'OpenCode reçoit : la même chose, dans ses mots. */
const ATTENDU = {
	1: {
		permissions: (b: any) => b.permission.map((r: any) => `${r.permission} ${r.action}`),
		regles: ['question deny', 'bash ask', 'edit ask', 'task ask'],
		modele: (_: any, message: any) => message.model,
		deuxNoms: { providerID: 'maison', modelID: 'grand:q4' },
		consigne: (message: any) => message.parts[0].text,
		oui: { reply: 'once' }
	},
	2: {
		permissions: (b: any) => b.permissions.map((r: any) => `${r.action} ${r.effect}`),
		regles: ['question deny', 'shell ask', 'edit ask', 'subagent ask', 'execute ask'],
		modele: (session: any) => session.model,
		deuxNoms: { providerID: 'maison', id: 'grand:q4' },
		consigne: (message: any) => message.text,
		oui: { decision: 'once' }
	}
};

for (const version of [1, 2] as const)
	test(`OpenCode ${version} : lancer, voir la permission demandée, y répondre, arrêter`, async (t) => {
		const attendu = ATTENDU[version];
		const { d, alpha, suivi, config } = await maison(() => ({
			environnement: { CLE_D_API: 'une-cle', FAUX_OPENCODE_VERSION: String(version) }
		}));
		const { demander, base } = await monter(t, config);

		const { corps: reglages } = await demander<Reglages>('/api/reglages');
		assert.deepEqual(
			reglages.agents.map((a) => a.id),
			['claude', 'opencode']
		);
		const { corps: prep } = await demander<Lancement>(
			'/api/projets/alpha/lancement?action=ab12&agent=opencode'
		);
		// Pas de confiance à donner : le dossier du projet convient.
		assert.deepEqual([prep.agent, prep.dossier, prep.mode], ['opencode', alpha, 'ask']);
		assert.deepEqual(
			prep.modeles.map((m) => m.id),
			['maison/petit', 'maison/grand:q4']
		);
		assert.ok(!existsSync(config.opencodeServeur), 'préparer ne lance pas de serveur');

		const lancer = (plus: object) =>
			demander<{ jobId: string }>('/api/sessions', 'POST', {
				projet: 'alpha',
				action: 'ab12',
				agent: 'opencode',
				...plus
			});
		assert.equal((await lancer({ modele: 'maison/inconnu' })).statut, 400);
		assert.equal((await lancer({ mode: 'auto' })).statut, 400, 'un mode de Claude Code');
		const { statut, corps } = await lancer({ modele: 'maison/grand:q4' });
		assert.equal(statut, 201, corps.erreur);
		const { jobId } = corps;

		assert.equal((await stat(config.opencodeServeur)).mode & 0o777, 0o600);
		const [depart, creee, message] = await journalDe(d);
		assert.equal(depart.cle, 'une-cle', 'les clés de reglages.env arrivent à OpenCode');
		assert.equal(creee.ou, alpha);
		assert.deepEqual(attendu.permissions(creee.b), attendu.regles);
		assert.deepEqual(attendu.modele(creee.b, message.b), attendu.deuxNoms);
		assert.match(attendu.consigne(message.b), /^Projet « alpha »/);
		assert.match(
			await readFile(join(suivi, 'alpha.md'), 'utf8'),
			/lancée sur \^ab12 \(OpenCode, modèle maison\/grand:q4, mode ask, /
		);

		// La demande vient d'un sous-agent : elle remonte à la session lancée d'ici.
		const [s] = (await demander<SessionVive[]>('/api/sessions')).corps;
		assert.deepEqual(
			[s.agent, s.jobId, s.projet, s.statut, s.etatAgent],
			['opencode', jobId, 'alpha', 'waiting', 'blocked']
		);
		assert.deepEqual(s.permission, {
			id: `per_${jobId}`,
			outil: 'bash',
			detail: 'git push origin main'
		});

		// Un autre hub (redémarré) retrouve le même serveur et ses sessions.
		const second = await monter(t, config);
		assert.equal((await second.demander<SessionVive[]>('/api/sessions')).corps[0].jobId, jobId);

		const permission = `/api/sessions/${jobId}/permission`;
		assert.equal((await demander(permission, 'POST', { id: 'per_autre' })).statut, 409);
		const oui = { id: `per_${jobId}`, accorder: true };
		assert.equal((await demander(permission, 'POST', oui)).statut, 200);
		assert.deepEqual((await journalDe(d)).at(-1)?.b, attendu.oui);
		const [apres] = (await demander<SessionVive[]>('/api/sessions')).corps;
		assert.deepEqual([apres.statut, apres.permission], ['idle', null]);

		const ws = new WebSocket(`${base.replace('http', 'ws')}/api/terminal/${jobId}`, [
			'jean-claude',
			'le-jeton'
		]);
		let recu = '';
		await new Promise<void>((ok, non) => {
			const fin = setTimeout(() => non(new Error(`reçu : ${recu}`)), 5000);
			ws.on('message', (m: Buffer) => {
				recu += m.toString();
				if (!recu.includes(`attaché à ${jobId}, avec mot de passe`)) return;
				clearTimeout(fin);
				ok();
			});
		});
		ws.close();

		const { pid } = JSON.parse(await readFile(config.opencodeServeur, 'utf8')) as { pid: number };
		assert.equal((await demander(`/api/sessions/${jobId}/arreter`, 'POST')).statut, 200);
		assert.deepEqual((await demander<SessionVive[]>('/api/sessions')).corps, []);
		assert.ok(!existsSync(config.opencodeServeur));
		const enVie = () => {
			try {
				return process.kill(pid, 0);
			} catch {
				return false;
			}
		};
		for (let i = 0; i < 40 && enVie(); i++) await new Promise((r) => setTimeout(r, 50));
		assert.ok(!enVie(), 'la dernière session arrêtée, son serveur aussi');
		assert.equal((await demander(`/api/sessions/${jobId}/arreter`, 'POST')).statut, 404);
		assert.equal((await demander('/api/sessions/pas_une_session/arreter', 'POST')).statut, 404);
	});

test('OpenCode seul : il est l’agent d’office ; ni l’un ni l’autre : rien ne se lance', async (t) => {
	const { config } = await maison((d) => ({ claudeBin: join(d, 'pas-de-claude') }));
	const { demander } = await monter(t, config);
	const { corps } = await demander<Lancement>('/api/projets/alpha/lancement');
	assert.equal(corps.agent, 'opencode');
	const refus = await demander('/api/projets/alpha/lancement?agent=claude');
	assert.deepEqual([refus.statut, refus.corps.erreur], [409, "claude n'est pas installé ici"]);

	const sans = await monter(t, { ...config, opencodeBin: config.claudeBin });
	const { corps: r } = await sans.demander<Reglages>('/api/reglages');
	assert.deepEqual([r.sessions, r.agents], [false, []]);
	assert.equal((await sans.demander('/api/projets/alpha/lancement')).statut, 409);
});

test('les sessions d’OpenCode dans l’historique d’un projet, d’après sa base', async (t) => {
	const { alpha, config } = await maison();
	const db = new DatabaseSync(config.opencodeBase);
	db.exec(`
		create table session (id text, parent_id text, directory text, title text, time_created integer, time_updated integer);
		create table message (id text, session_id text, time_created integer, data text);
		create table part (id text, message_id text, session_id text, data text);`);
	const session = db.prepare('insert into session values (?, ?, ?, ?, ?, ?)');
	session.run('ses_un', null, join(alpha, 'src'), 'Le titre', 1000, 5000);
	session.run('ses_sous', 'ses_un', alpha, 'Un sous-agent', 1000, 6000);
	session.run('ses_ailleurs', null, '/nulle/part', 'Ailleurs', 1000, 7000);
	const dire = (id: string, role: string, quand: number, texte: string, plus = {}) => {
		const m = `msg_${quand}`;
		const ajoute = db.prepare('insert into message values (?, ?, ?, ?)');
		ajoute.run(m, id, quand, JSON.stringify({ role }));
		const part = JSON.stringify({ type: 'text', text: texte, ...plus });
		db.prepare('insert into part values (?, ?, ?, ?)').run(`prt_${quand}`, m, id, part);
	};
	dire('ses_un', 'user', 1, 'Répare le bouton');
	dire('ses_un', 'assistant', 2, 'C’est fait.');
	dire('ses_un', 'user', 3, 'Et son test ?');
	dire('ses_un', 'user', 4, 'ajouté par OpenCode', { synthetic: true });
	db.close();

	const { demander, etat } = await monter(t, config);
	const lire = async () => (await demander<Projet>('/api/projets/alpha')).corps.transcripts;
	const [seule, ...autres] = await lire();
	assert.equal(autres.length, 0, 'ni le sous-agent ni le projet d’ailleurs');
	assert.deepEqual(
		[seule.agent, seule.premierMessage, seule.dernierMessage, seule.modifie],
		['opencode', 'Répare le bouton', 'Et son test ?', 5000]
	);

	// Passée à la version 2 : la même session, reprise, et une neuve.
	const deux = new DatabaseSync(config.opencodeBase);
	deux.exec(`
		create table session_v2 (id text, parent_id text, directory text, title text, time_created integer, time_updated integer);
		create table session_message (session_id text, type text, seq integer, data text);`);
	const neuve = deux.prepare('insert into session_v2 values (?, ?, ?, ?, ?, ?)');
	neuve.run('ses_un', null, alpha, 'Le titre', 1000, 8000);
	neuve.run('ses_deux', null, alpha, 'Une autre', 2000, 9000);
	const message = deux.prepare('insert into session_message values (?, ?, ?, ?)');
	message.run('ses_un', 'user', 1, JSON.stringify({ text: 'Répare le bouton' }));
	message.run('ses_deux', 'user', 1, JSON.stringify({ text: 'Range la remise' }));
	message.run('ses_deux', 'assistant', 2, JSON.stringify({ content: [] }));
	message.run('ses_deux', 'user', 3, JSON.stringify({ text: 'Et le balai ?' }));
	deux.close();
	await etat.rafraichir();
	assert.deepEqual(
		(await lire()).map((x) => [x.sessionId, x.premierMessage, x.dernierMessage]),
		[
			['ses_deux', 'Range la remise', 'Et le balai ?'],
			['ses_un', 'Répare le bouton', 'Répare le bouton']
		]
	);

	// Une base d'un format inconnu ne fait rien tomber.
	const casse = new DatabaseSync(config.opencodeBase);
	casse.exec('drop table session; drop table session_v2');
	casse.close();
	await etat.rafraichir();
	assert.equal(etat.erreur, null);
	assert.deepEqual(await lire(), []);
});

test('un modèle de Claude Code : son nom, ou un fichier de réglages rangé à côté', async (t) => {
	const { d, alpha, config } = await maison();
	await writeFile(
		config.claudeJson,
		JSON.stringify({ projects: { [alpha]: { hasTrustDialogAccepted: true } } })
	);
	await mkdir(config.modeles);
	await writeFile(
		join(config.modeles, 'qwen-local.json'),
		JSON.stringify({
			env: {
				ANTHROPIC_BASE_URL: 'http://127.0.0.1:8080',
				ANTHROPIC_AUTH_TOKEN: 'secret',
				ANTHROPIC_MODEL: 'qwen'
			}
		})
	);
	await writeFile(join(config.modeles, 'casse.json'), '{');
	assert.deepEqual(await modelesRanges(config.modeles), [
		{ id: 'casse', nom: 'casse' },
		{ id: 'qwen-local', nom: 'qwen, 127.0.0.1:8080' }
	]);

	const journal = join(d, 'claude.log');
	process.env.FAUX_CLAUDE_JOURNAL = journal;
	const { demander } = await monter(t, config);
	const lancer = async (modele: string) => {
		const corps = { projet: 'alpha', action: 'ab12', agent: 'claude', modele };
		const { statut } = await demander('/api/sessions', 'POST', corps);
		const args = (await readFile(journal, 'utf8').catch(() => '')).split('\n');
		return [statut, ...args.slice(6, 8)];
	};
	assert.deepEqual(await lancer('opus'), [201, '--model', 'opus']);
	assert.deepEqual(await lancer('qwen-local'), [
		201,
		'--settings',
		join(config.modeles, 'qwen-local.json')
	]);
	assert.equal((await lancer('--dangerously-skip-permissions'))[0], 400);
	assert.throws(() => verifierModele('a\nb'));
	verifierModele('openrouter/z-ai/glm-5:free');
});
