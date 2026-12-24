import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { request } from 'node:http';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Ecrivain } from '../src/ecrivain.ts';
import { Etat } from '../src/etat.ts';
import { creerServeur } from '../src/serveur.ts';
import { configEssai } from './config-essai.ts';

const ENV_GIT = {
	...process.env,
	GIT_AUTHOR_NAME: 't',
	GIT_AUTHOR_EMAIL: 't@t',
	GIT_COMMITTER_NAME: 't',
	GIT_COMMITTER_EMAIL: 't@t'
};

async function monter(t: { after: (f: () => void) => void }, humains = 'humains: [camille]') {
	const d = await mkdtemp(join(tmpdir(), 'jc-'));
	const racine = join(d, 'projets');
	await mkdir(join(racine, 'alpha'), { recursive: true });
	await writeFile(join(racine, 'alpha', 'README.md'), '# Alpha\n');
	const suivi = join(d, 'suivi');
	await mkdir(suivi);
	await writeFile(
		join(suivi, 'projets.yaml'),
		`${humains}\nracines:\n  - chemin: ${racine}\n    groupe: perso\n`
	);
	execFileSync('git', ['-C', suivi, 'init', '-q', '-b', 'main'], { env: ENV_GIT });
	execFileSync('git', ['-C', suivi, 'add', '.'], { env: ENV_GIT });
	execFileSync('git', ['-C', suivi, 'commit', '-q', '-m', 'init'], { env: ENV_GIT });
	Object.assign(process.env, {
		GIT_AUTHOR_NAME: 't',
		GIT_AUTHOR_EMAIL: 't@t',
		GIT_COMMITTER_NAME: 't',
		GIT_COMMITTER_EMAIL: 't@t'
	});

	const config = configEssai(d);
	const etat = new Etat(config);
	await etat.rafraichir();
	const ecrivain = new Ecrivain(etat, { pousser: false });
	const serveur = creerServeur(etat, ecrivain, 'le-jeton', '0.0.0');
	await new Promise<void>((ok) => serveur.listen(0, '127.0.0.1', ok));
	t.after(() => serveur.close());
	const base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
	let n = 0;
	const mcp = async (method: string, params: unknown = {}) => {
		const r = await fetch(`${base}/mcp`, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Accept: 'application/json, text/event-stream'
			},
			body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method, params })
		});
		return (await r.json()) as {
			result?: { content?: { text: string }[]; isError?: boolean; [k: string]: unknown };
			error?: unknown;
		};
	};
	const outil = async (name: string, args: Record<string, unknown>) => {
		const r = await mcp('tools/call', { name, arguments: args });
		return { texte: r.result?.content?.[0]?.text ?? '', erreur: !!r.result?.isError };
	};
	const log = () =>
		execFileSync('git', ['-C', suivi, 'log', '--format=%s'], { env: ENV_GIT })
			.toString()
			.trim()
			.split('\n');
	return { d, suivi, etat, base, mcp, outil, log };
}

test('le MCP : la poignée de main, les outils, un suivi amorcé puis tenu, chaque écriture commitée', async (t) => {
	const { suivi, etat, mcp, outil, log, base } = await monter(t);

	const init = await mcp('initialize', {
		protocolVersion: '2025-06-18',
		capabilities: {},
		clientInfo: { name: 't', version: '0' }
	});
	assert.equal(init.result?.protocolVersion, '2025-06-18');
	assert.match(String(init.result?.instructions), /cocher/);
	const notif = await fetch(`${base}/mcp`, {
		method: 'POST',
		body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })
	});
	assert.equal(notif.status, 202);
	const outils = (await mcp('tools/list')).result?.tools as { name: string }[];
	assert.deepEqual(
		outils.map((o) => o.name),
		['projets', 'lire', 'ajouter', 'cocher', 'lier', 'retirer', 'etat', 'noter', 'ecrire_suivi']
	);

	assert.match(
		(await outil('projets', { cwd: join(etat.projets[0].dossier, 'src') })).texte,
		/^alpha — alpha \[perso\]/
	);
	assert.match((await outil('lire', { projet: 'alpha' })).texte, /Pas encore de suivi/);

	// L'amorçage : l'en-tête est corrigé (projet), les identifiants posés.
	const amorce = await outil('ecrire_suivi', {
		projet: 'alpha',
		markdown:
			'---\netat: en-cours\nresume: Un projet de test\n---\n\n# Alpha\n\n## En cours\n- [ ] Écrire les tests\n\n## Gestes de Camille\n- [ ] Fusionner @camille !bloquant\n'
	});
	assert.equal(amorce.erreur, false, amorce.texte);
	assert.match(amorce.texte, /2 actions/);
	assert.match(
		(await outil('ecrire_suivi', { projet: 'alpha', markdown: '---\n---\n' })).texte,
		/déjà un suivi/
	);

	const p = etat.parId.get('alpha')!;
	assert.equal(p.etat, 'en-cours');
	assert.equal(p.compteurs.gestes, 1);
	assert.equal(p.compteurs.bloquants, 1);
	const [ecrire, fusionner] = p.suivi!.cases;
	assert.ok(ecrire.id && fusionner.id);

	const ajout = await outil('ajouter', {
		projet: 'alpha',
		texte: 'Documenter',
		section: 'Ensuite',
		lien: 'docs/x.md'
	});
	assert.match(ajout.texte, /^Ajoutée : \^[a-z][a-z0-9]{3}$/);
	assert.equal(
		(await outil('cocher', { projet: 'alpha', id: ecrire.id, preuve: '`abc1234`' })).erreur,
		false
	);
	assert.equal(
		(await outil('cocher', { projet: 'alpha', id: fusionner.id, etat: 'a-verifier' })).erreur,
		false
	);
	assert.equal((await outil('noter', { projet: 'alpha', texte: 'Tests écrits' })).erreur, false);
	assert.equal((await outil('etat', { projet: 'alpha', etat: 'en-pause' })).erreur, false);

	const erreurs = [
		await outil('cocher', { projet: 'alpha', id: 'zzzz' }),
		await outil('ajouter', { projet: 'inconnu', texte: 'x' }),
		await outil('etat', { projet: 'alpha', etat: 'fini' }),
		await outil('ajouter', { projet: 'alpha' })
	];
	assert.ok(
		erreurs.every((e) => e.erreur),
		JSON.stringify(erreurs)
	);

	const fichier = await readFile(join(suivi, 'alpha.md'), 'utf8');
	assert.match(fichier, /^projet: alpha$/m);
	assert.match(fichier, /^etat: en-pause$/m);
	assert.match(
		fichier,
		new RegExp(
			`## Fait\\n- \\[x\\] Écrire les tests \\(\\d\\d/\\d\\d/\\d{4}, \`abc1234\`\\) \\^${ecrire.id}`
		)
	);
	assert.match(fichier, /- \[~\] Fusionner @camille !bloquant/);
	assert.match(fichier, /## Journal\n- \d\d\/\d\d\/\d{4} : Tests écrits/);

	// L'état en mémoire suit sans attendre un passage.
	const apres = etat.parId.get('alpha')!;
	assert.equal(apres.etat, 'en-pause');
	assert.equal(apres.compteurs.actionsOuvertes, 2);

	assert.deepEqual(log().slice(0, 6), [
		'docs(alpha): état en-pause',
		'docs(alpha): noter « Tests écrits »',
		`docs(alpha): à vérifier ^${fusionner.id}`,
		`docs(alpha): cocher ^${ecrire.id}`,
		'docs(alpha): ajouter « Documenter »',
		'docs(alpha): amorcer le suivi'
	]);
});

test('le hook de démarrage : le reste à faire du projet du dossier, rien ailleurs', async (t) => {
	const { etat, outil, base } = await monter(t);
	await outil('ajouter', { projet: 'alpha', texte: 'Brancher', qui: ['camille'] });
	const hook = (cwd: string) =>
		fetch(`${base}/local/contexte`, {
			method: 'POST',
			body: JSON.stringify({ session_id: 's', cwd, source: 'startup' })
		}).then((r) => r.text());
	const dans = await hook(join(etat.parId.get('alpha')!.dossier, 'src', 'lib'));
	assert.match(dans, /Projet `alpha`/);
	assert.match(dans, /- \[ \] Brancher @camille \^[a-z0-9]{4} \(En cours\)/);
	assert.match(dans, /outils MCP `suivi`/);
	assert.equal(await hook('/ailleurs'), '');
	// Le plugin d'OpenCode demande la même chose, le dossier dans l'adresse.
	const cwd = encodeURIComponent(etat.parId.get('alpha')!.dossier);
	assert.equal(await (await fetch(`${base}/local/contexte?cwd=${cwd}`)).text(), dans);
});

test('les routes locales refusent un navigateur et un autre hôte', async (t) => {
	const { base } = await monter(t);
	const corps = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' });
	assert.equal((await fetch(`${base}/mcp`, { method: 'POST', body: corps })).status, 200);
	const origine = await fetch(`${base}/mcp`, {
		method: 'POST',
		body: corps,
		headers: { Origin: 'http://evil.example' }
	});
	assert.equal(origine.status, 403);
	// `fetch` ignore un en-tête Host : une requête brute, comme après un rebinding DNS.
	const { port } = new URL(base);
	const statut = await new Promise<number | undefined>((ok, ko) => {
		const req = request(
			{
				host: '127.0.0.1',
				port,
				path: '/mcp',
				method: 'POST',
				headers: { Host: `evil.example:${port}` }
			},
			(res) => {
				res.resume();
				ok(res.statusCode);
			}
		);
		req.on('error', ko);
		req.end(corps);
	});
	assert.equal(statut, 403);
	assert.equal((await fetch(`${base}/mcp`)).status, 405);
});

test('l’API écrit aussi, avec le jeton', async (t) => {
	const { base, etat, log } = await monter(t);
	const avec = (method: string, body?: unknown) => ({
		method,
		headers: { Authorization: 'Bearer le-jeton', 'Content-Type': 'application/json' },
		body: body === undefined ? undefined : JSON.stringify(body)
	});
	assert.equal(
		(await fetch(`${base}/api/projets/alpha/suivi/actions`, { method: 'POST', body: '{}' })).status,
		401
	);
	const r = await fetch(
		`${base}/api/projets/alpha/suivi/actions`,
		avec('POST', { texte: 'Depuis l’interface', bloquant: true })
	);
	assert.equal(r.status, 201);
	const { id } = (await r.json()) as { id: string };
	assert.equal(
		(await fetch(`${base}/api/projets/alpha/suivi/actions/${id}`, avec('POST', { etat: 'fait' })))
			.status,
		200
	);
	assert.equal(
		(await fetch(`${base}/api/projets/alpha/suivi/actions/zzzz`, avec('POST', { etat: 'fait' })))
			.status,
		400
	);
	assert.equal(
		(
			await fetch(
				`${base}/api/projets/alpha/suivi/etat`,
				avec('POST', { etat: 'en-ligne', resume: 'Résumé' })
			)
		).status,
		200
	);
	assert.equal(
		(await fetch(`${base}/api/projets/alpha/suivi/etat`, avec('POST', { etat: 'n-importe' })))
			.status,
		400
	);
	assert.equal(
		(await fetch(`${base}/api/projets/inconnu/suivi/etat`, avec('POST', { etat: 'en-ligne' })))
			.status,
		404
	);
	const md = await (await fetch(`${base}/api/projets/alpha/suivi`, avec('GET'))).text();
	assert.match(md, /^resume: Résumé$/m);
	assert.equal(etat.parId.get('alpha')!.etat, 'en-ligne');
	assert.match(log()[0], /^docs\(alpha\): état en-ligne, résumé$/);
	// Le même résumé renvoyé avec un nouvel état : le message ne parle que de l'état.
	assert.equal(
		(
			await fetch(
				`${base}/api/projets/alpha/suivi/etat`,
				avec('POST', { etat: 'en-pause', resume: 'Résumé' })
			)
		).status,
		200
	);
	assert.equal(log()[0], 'docs(alpha): état en-pause');
	assert.match(log()[2], new RegExp(`^docs\\(alpha\\): cocher \\^${id}$`));
});

test('une retouche à la main est relue sans attendre le passage', async (t) => {
	const { suivi, etat } = await monter(t);
	const ecrivain = new Ecrivain(etat, { pousser: false });
	ecrivain.surveiller();
	t.after(() => ecrivain.arreter());
	await writeFile(
		join(suivi, 'alpha.md'),
		'---\nprojet: alpha\netat: idee\n---\n## En cours\n- [ ] À la main\n'
	);
	for (let i = 0; i < 40 && etat.parId.get('alpha')!.etat !== 'idee'; i++)
		await new Promise((r) => setTimeout(r, 50));
	assert.equal(etat.parId.get('alpha')!.etat, 'idee');
	assert.equal(etat.parId.get('alpha')!.suivi!.cases[0].texte, 'À la main');
});

test('le registre d’Alice : ses gestes portent son nom partout, et celui de personne d’autre', async (t) => {
	const { suivi, etat, mcp, outil, base, log } = await monter(t, 'humains: [alice]');
	const init = JSON.stringify(await mcp('initialize', {}));
	const outils = JSON.stringify(await mcp('tools/list'));
	assert.match(init, /Un geste réservé à Alice/);
	assert.match(outils, /Gestes d’Alice/);
	assert.match(outils, /\[\\"alice\\"\] pour un geste humain/);

	const { texte } = await outil('ajouter', { projet: 'alpha', texte: 'Signer', qui: ['alice'] });
	const id = /\^([a-z0-9]{4})/.exec(texte)![1];
	const r = await fetch(`${base}/api/projets/alpha/suivi/actions/${id}/deplacer`, {
		method: 'POST',
		headers: { Authorization: 'Bearer le-jeton' },
		body: JSON.stringify({ vers: 'a-toi' })
	});
	assert.equal(r.status, 200);
	assert.equal(log()[0], `docs(alpha): déplacer ^${id} dans « Gestes d’Alice »`);
	const fichier = await readFile(join(suivi, 'alpha.md'), 'utf8');
	assert.match(fichier, new RegExp(`## Gestes d’Alice\\n- \\[ \\] Signer @alice \\^${id}`));
	assert.equal(etat.parId.get('alpha')!.compteurs.gestes, 1);
	const hook = await (
		await fetch(`${base}/local/contexte`, {
			method: 'POST',
			body: JSON.stringify({ cwd: etat.parId.get('alpha')!.dossier })
		})
	).text();
	assert.match(hook, /`qui: \["alice"\]` pour un geste humain/);
	assert.doesNotMatch(init + outils + fichier + hook + texte, /camille/i);
});

test('un registre en anglais : les outils, le fichier, les commits et le contexte le suivent', async (t) => {
	const { suivi, base, mcp, outil, log, d } = await monter(t, 'language: en\nhumans: [alice]');
	const init = JSON.stringify(await mcp('initialize', {}));
	assert.match(init, /Alice/);
	assert.doesNotMatch(init, /Gestes|réservé|jamais/);
	const outils = (await mcp('tools/list')).result?.tools as { name: string }[];
	assert.deepEqual(outils.map((o) => o.name).slice(0, 4), ['projects', 'read', 'add', 'check']);

	const ajout = await outil('add', {
		project: 'alpha',
		text: 'Sign the contract',
		who: ['alice'],
		section: 'For Alice',
		blocking: true
	});
	assert.equal(ajout.erreur, false, ajout.texte);
	const id = /\^([a-z0-9]{4})/.exec(ajout.texte)![1];
	const lire = () => readFile(join(suivi, 'alpha.md'), 'utf8');
	assert.match(await lire(), /## For Alice\n- \[ \] Sign the contract @alice !blocking \^/);

	// Une session qui a appris les noms français est comprise aussi.
	const coche = await outil('cocher', { projet: 'alpha', id, etat: 'fait', preuve: 'abc1234' });
	assert.equal(coche.erreur, false, coche.texte);
	assert.match(await lire(), /## Done\n- \[x\] Sign the contract/);
	assert.match(await outil('status', { project: 'alpha', status: 'paused' }).then(lire), /paused/);

	const refus = await outil('check', { project: 'alpha', id: 'zzzz' });
	assert.equal(refus.erreur, true);
	assert.doesNotMatch(refus.texte, /inconnue|aucune/);
	assert.ok(
		log().every((l) => !/[éèà]|\bune\b|\bsession \(MCP\).*de\b/.test(l)),
		log().join('\n')
	);

	const contexte = await fetch(`${base}/local/contexte`, {
		method: 'POST',
		body: JSON.stringify({ cwd: join(d, 'projets', 'alpha') })
	}).then((r) => r.text());
	assert.match(contexte, /this project's tracking/);
	assert.doesNotMatch(contexte, /[éèàê]/);
});

test('une erreur se lit dans la langue de l’interface, pas dans celle du registre', async (t) => {
	const { base } = await monter(t);
	const erreur = async (langue?: string) => {
		const headers: Record<string, string> = { Authorization: 'Bearer le-jeton' };
		if (langue) headers['Accept-Language'] = langue;
		const r = await fetch(`${base}/api/projets/inconnu`, { headers });
		return ((await r.json()) as { erreur: string }).erreur;
	};
	const fr = await erreur('fr');
	const en = await erreur('en-GB,en;q=0.9');
	assert.notEqual(fr, en);
	assert.match(en, /unknown|no project/i);
	assert.equal(await erreur('de'), fr, 'une langue qu’on ne parle pas : celle du registre');
});
