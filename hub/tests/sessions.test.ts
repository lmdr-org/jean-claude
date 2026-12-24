import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { consigneDeDepart, nomDeSession } from '@jc/shared/consignes.ts';
import WebSocket from 'ws';
import { Ecrivain } from '../src/ecrivain.ts';
import { Etat } from '../src/etat.ts';
import { creerServeur } from '../src/serveur.ts';
import { configEssai } from './config-essai.ts';
import { choisirDossier, oublierAgents } from '../src/sessions.ts';

const ENV_GIT = {
	GIT_AUTHOR_NAME: 't',
	GIT_AUTHOR_EMAIL: 't@t',
	GIT_COMMITTER_NAME: 't',
	GIT_COMMITTER_EMAIL: 't@t'
};

test('le dossier de lancement : le premier de confiance, sinon l’ancêtre projet de confiance', () => {
	const confiance = new Set(['/d/ws', '/d/projets/alpha']);
	const projets = ['/d/ws', '/d/ws/verger', '/d/projets/alpha', '/d/projets/beta'];
	assert.equal(
		choisirDossier(['/d/devops/infra-x', '/d/projets/alpha'], projets, confiance),
		'/d/projets/alpha'
	);
	assert.equal(
		choisirDossier(['/d/ws/verger'], projets, confiance),
		'/d/ws',
		'l’outil se lance depuis le workspace'
	);
	assert.equal(
		choisirDossier(['/d/projets/beta'], projets, confiance),
		null,
		'/d/projets n’est pas un projet'
	);
});

test('le nom et la consigne d’une session', () => {
	assert.equal(
		nomDeSession('verger', 'Brancher la première image'),
		'verger · Brancher la première image'
	);
	assert.equal(nomDeSession('x', 'a'.repeat(80)).length, 'x · '.length + 48);
	const c = consigneDeDepart(
		{ id: 'verger', nom: 'Verger', fichierSuivi: '/home/u/documents/suivi/verger.md' },
		{
			id: 'k3f9',
			texte: 'Brancher',
			section: 'En cours',
			lien: 'runbooks/verger.md',
			branche: 'feat/x'
		},
		'/d/ws',
		'feat/x',
		'fr'
	);
	assert.match(c, /« Brancher » \(\^k3f9, section En cours\)/);
	assert.match(c, /Le détail : runbooks\/verger\.md/);
	assert.match(c, /branche `feat\/x`/);
	assert.match(c, /`cocher`, projet `verger`, id `k3f9`/);
});

async function monter(t: { after: (f: () => void) => void }, confiance: boolean, sessions = true) {
	oublierAgents();
	const d = await mkdtemp(join(tmpdir(), 'jc-'));
	const racine = join(d, confiance ? 'projets' : 'pas-confiance');
	await mkdir(join(racine, 'alpha'), { recursive: true });
	const suivi = join(d, 'suivi');
	await mkdir(suivi);
	await writeFile(
		join(suivi, 'projets.yaml'),
		`racines:\n  - chemin: ${racine}\n    groupe: perso\n`
	);
	await writeFile(
		join(suivi, 'alpha.md'),
		'---\nprojet: alpha\n---\n## En cours\n- [ ] Écrire les tests → docs/x.md ^ab12\n'
	);
	execFileSync('git', ['-C', suivi, 'init', '-q', '-b', 'main']);
	execFileSync('git', ['-C', suivi, 'add', '.']);
	execFileSync('git', ['-C', suivi, 'commit', '-q', '-m', 'init'], {
		env: { ...process.env, ...ENV_GIT }
	});
	Object.assign(process.env, ENV_GIT);
	const claudeJson = join(d, 'claude.json');
	await writeFile(
		claudeJson,
		JSON.stringify({ projects: { [join(racine, 'alpha')]: { hasTrustDialogAccepted: confiance } } })
	);
	const journal = join(d, 'faux-claude.log');
	process.env.FAUX_CLAUDE_JOURNAL = journal;

	const config = configEssai(d, { claudeJson, sessions });
	const etat = new Etat(config);
	await etat.rafraichir();
	const serveur = creerServeur(etat, new Ecrivain(etat, { pousser: false }), 'le-jeton', '0.0.0');
	await new Promise<void>((ok) => serveur.listen(0, '127.0.0.1', ok));
	t.after(() => serveur.close());
	const base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
	const avec = (method: string, body?: unknown) => ({
		method,
		headers: { Authorization: 'Bearer le-jeton', 'Content-Type': 'application/json' },
		body: body === undefined ? undefined : JSON.stringify(body)
	});
	return { d, suivi, racine, base, avec, journal };
}

test('lancer une session depuis une action : la commande, le dossier, la trace au journal', async (t) => {
	const { suivi, racine, base, avec, journal } = await monter(t, true);

	const prep = (await (
		await fetch(`${base}/api/projets/alpha/lancement?action=ab12`, avec('GET'))
	).json()) as {
		dossier: string;
		nom: string;
		consigne: string;
		mode: string;
	};
	assert.equal(prep.dossier, join(racine, 'alpha'));
	assert.equal(prep.nom, 'alpha · Écrire les tests');
	assert.equal(prep.mode, 'auto');
	assert.match(prep.consigne, /Le détail : docs\/x\.md/);

	assert.equal((await fetch(`${base}/api/sessions`, { method: 'POST', body: '{}' })).status, 401);
	assert.equal(
		(
			await fetch(
				`${base}/api/sessions`,
				avec('POST', { projet: 'alpha', action: 'ab12', mode: 'bypassPermissions' })
			)
		).status,
		400,
		'un mode hors liste est refusé'
	);
	const r = await fetch(
		`${base}/api/sessions`,
		avec('POST', { projet: 'alpha', action: 'ab12', mode: 'plan' })
	);
	assert.equal(r.status, 201);
	assert.deepEqual(await r.json(), {
		jobId: 'abc12345',
		nom: 'alpha · Écrire les tests',
		dossier: join(racine, 'alpha')
	});

	// Ce que le faux claude a reçu : son dossier, puis ses arguments, la consigne en dernier.
	const [cwd, ...args] = (await readFile(journal, 'utf8')).trim().split('\n');
	assert.equal(cwd, join(racine, 'alpha'));
	assert.deepEqual(args.slice(0, 7), [
		'--bg',
		'--remote-control',
		'alpha · Écrire les tests',
		'-n',
		'alpha · Écrire les tests',
		'--permission-mode',
		'plan'
	]);
	assert.match(args.slice(7).join('\n'), /^Projet « alpha »/);

	assert.match(
		await readFile(join(suivi, 'alpha.md'), 'utf8'),
		/## Journal\n- .+ : Session « alpha · Écrire les tests » lancée sur \^ab12 \(mode plan,/
	);

	assert.equal((await fetch(`${base}/api/sessions/abc12345/arreter`, avec('POST'))).status, 200);
	assert.equal(
		(await fetch(`${base}/api/projets/alpha/lancement?action=zzzz`, avec('GET'))).status,
		404
	);
});

test('amorcer : la session écrit le suivi elle-même, le hub ne crée pas un suivi vide avant elle', async (t) => {
	const { suivi, racine, base, avec, journal } = await monter(t, true);
	const refus = await fetch(`${base}/api/projets/alpha/lancement?but=amorcer`, avec('GET'));
	assert.equal(refus.status, 409, 'alpha a déjà un suivi');

	await mkdir(join(racine, 'neuf'));
	const claudeJson = join(suivi, '../claude.json');
	const confiance = { projects: { [join(racine, 'neuf')]: { hasTrustDialogAccepted: true } } };
	await writeFile(claudeJson, JSON.stringify(confiance));
	await fetch(`${base}/api/rafraichir`, avec('POST'));
	const r = await fetch(`${base}/api/sessions`, avec('POST', { projet: 'neuf', but: 'amorcer' }));
	assert.equal(r.status, 201, await r.clone().text());
	assert.match(
		await readFile(journal, 'utf8'),
		/`ecrire_suivi`[\s\S]*ne change aucun fichier|ne change aucun fichier[\s\S]*`ecrire_suivi`/
	);
	assert.equal((await fetch(`${base}/api/projets/neuf/suivi`, avec('GET'))).status, 404);
});

test('un dossier sans la confiance de Claude Code : 409 et la marche à suivre', async (t) => {
	const { base, avec } = await monter(t, false);
	const prep = (await (
		await fetch(`${base}/api/projets/alpha/lancement?action=ab12`, avec('GET'))
	).json()) as { dossier: string | null };
	assert.equal(prep.dossier, null);
	const r = await fetch(`${base}/api/sessions`, avec('POST', { projet: 'alpha', action: 'ab12' }));
	assert.equal(r.status, 409);
	assert.match(
		((await r.json()) as { erreur: string }).erreur,
		/lance `claude` une fois dans .+ et accepte/
	);
});

test('le terminal : le jeton en sous-protocole, l’origine, et les octets qui passent', async (t) => {
	const { base } = await monter(t, true);
	const ws = base.replace('http', 'ws');
	const ouvrir = (chemin: string, protocoles: string[], origine?: string) =>
		new Promise<{ ws: WebSocket | null; statut: number | null }>((ok) => {
			const s = new WebSocket(`${ws}${chemin}`, protocoles, origine ? { origin: origine } : {});
			s.on('open', () => ok({ ws: s, statut: null }));
			s.on('unexpected-response', (_req, res) => ok({ ws: null, statut: res.statusCode ?? null }));
			s.on('error', () => ok({ ws: null, statut: -1 }));
		});

	assert.equal((await ouvrir('/api/terminal/abc12345', ['jean-claude', 'faux'])).statut, 401);
	assert.equal(
		(await ouvrir('/api/terminal/abc12345', ['jean-claude', 'le-jeton'], 'http://evil.example'))
			.statut,
		403
	);
	assert.equal(
		(await ouvrir('/api/terminal/def00000', ['jean-claude', 'le-jeton'])).statut,
		404,
		'une session inconnue'
	);

	const { ws: s } = await ouvrir(
		'/api/terminal/abc12345?c=90&r=20',
		['jean-claude', 'le-jeton'],
		base
	);
	assert.ok(s);
	t.after(() => s.close());
	let recu = '';
	const attendre = (motif: RegExp) =>
		new Promise<void>((ok, ko) => {
			const fin = setTimeout(
				() => ko(new Error(`pas reçu ${motif} ; reçu : ${JSON.stringify(recu)}`)),
				5000
			);
			const verifier = () => {
				if (motif.test(recu)) {
					clearTimeout(fin);
					ok();
				}
			};
			s.on('message', (d: Buffer) => {
				recu += d.toString();
				verifier();
			});
			verifier();
		});
	await attendre(/attaché à abc12345/);
	s.send(JSON.stringify({ t: 'taille', c: 120, r: 40 }));
	s.send(Buffer.from('bonjour jean-claude\r'), { binary: true });
	await attendre(/bonjour jean-claude/);
});

test('un hub sans sessions refuse de lancer, d’arrêter et d’ouvrir un terminal', async (t) => {
	const { base, avec, racine } = await monter(t, true, false);
	const statut = async (chemin: string, methode: string, corps?: unknown) =>
		(await fetch(`${base}${chemin}`, avec(methode, corps))).status;
	assert.equal(await statut('/api/projets/alpha/lancement?action=ab12', 'GET'), 403);
	assert.equal(await statut('/api/sessions', 'POST', { projet: 'alpha' }), 403);
	assert.equal(await statut('/api/sessions/abc12345/arreter', 'POST'), 403);
	assert.equal(await statut('/api/sessions', 'GET'), 200, 'les voir reste permis');
	const reglages = (await (await fetch(`${base}/api/reglages`, avec('GET'))).json()) as {
		sessions: boolean;
	};
	assert.equal(reglages.sessions, false);
	assert.ok(racine);

	const ws = new WebSocket(`${base.replace('http', 'ws')}/api/terminal/abc12345`, [
		'jean-claude',
		'le-jeton'
	]);
	const code = await new Promise<number | undefined>((ok) => {
		ws.on('unexpected-response', (_req, res) => ok(res.statusCode));
		ws.on('error', () => ok(undefined));
	});
	assert.equal(code, 403);
});
