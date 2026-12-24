import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Ecrivain } from '../src/ecrivain.ts';
import { Etat } from '../src/etat.ts';
import { creerServeur } from '../src/serveur.ts';
import { configEssai } from './config-essai.ts';

test('l’API : le jeton, les fichiers indexés seulement, la page d’entrée', async (t) => {
	const d = await mkdtemp(join(tmpdir(), 'jc-'));
	const racine = join(d, 'projets');
	await mkdir(join(racine, 'alpha'), { recursive: true });
	await writeFile(
		join(racine, 'alpha', 'README.md'),
		'# Alpha\n## Gestes de Camille\n- [ ] Signer\n'
	);
	await writeFile(join(d, 'secret.md'), 'non');
	const suivi = join(d, 'suivi');
	await mkdir(suivi);
	await writeFile(
		join(suivi, 'projets.yaml'),
		`humains: [camille]\nracines:\n  - chemin: ${racine}\n    groupe: perso\n`
	);
	await writeFile(
		join(suivi, 'alpha.md'),
		'---\netat: en-cours\n---\n## En cours\n- [ ] Finir !bloquant ^ab12\n'
	);
	const app = join(d, 'build');
	await mkdir(app);
	await writeFile(join(app, 'index.html'), '<!doctype html><title>JC</title>');

	const config = configEssai(d);
	const etat = new Etat(config);
	await etat.rafraichir();
	const serveur = creerServeur(etat, new Ecrivain(etat, { pousser: false }), 'le-jeton', '0.0.0');
	await new Promise<void>((ok) => serveur.listen(0, '127.0.0.1', ok));
	t.after(() => serveur.close());
	const base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
	const avec = { headers: { Authorization: 'Bearer le-jeton' } };

	assert.equal((await fetch(`${base}/api/sante`)).status, 200);
	assert.equal((await fetch(`${base}/api/projets`)).status, 401);
	assert.equal(
		(await fetch(`${base}/api/projets`, { headers: { Authorization: 'Bearer faux' } })).status,
		401
	);

	const { projets } = (await (await fetch(`${base}/api/projets`, avec)).json()) as {
		projets: { id: string; etat: string }[];
	};
	assert.deepEqual(
		projets.map((p) => [p.id, p.etat]),
		[['alpha', 'en-cours']]
	);

	// Le suivi passe avant les documents, le bloquant en tête.
	const actions = (await (await fetch(`${base}/api/actions`, avec)).json()) as {
		texte: string;
		geste: boolean;
		source: string;
	}[];
	assert.deepEqual(
		actions.map((a) => [a.texte, a.source, a.geste]),
		[
			['Finir', 'suivi', false],
			['Signer', 'document', true]
		]
	);

	const lire = (chemin: string) =>
		fetch(`${base}/api/fichier?chemin=${encodeURIComponent(chemin)}`, avec);
	assert.equal((await lire(join(racine, 'alpha', 'README.md'))).status, 200);
	assert.equal((await lire(join(d, 'secret.md'))).status, 404, 'un fichier non indexé');
	assert.equal(
		(await lire(join(racine, 'alpha', '..', '..', 'secret.md'))).status,
		404,
		'une remontée'
	);

	// Ce que l'interface sait de qui fait les gestes : le registre de Camille ne donne que la marque.
	assert.equal((await fetch(`${base}/api/reglages`)).status, 401);
	assert.deepEqual(await (await fetch(`${base}/api/reglages`, avec)).json(), {
		humains: ['camille'],
		nom: 'Camille',
		gestes: 'Gestes de Camille',
		langue: 'fr',
		suivi,
		sessions: true,
		agents: [{ id: 'claude', nom: 'Claude Code' }]
	});

	assert.equal(
		(await fetch(`${base}/projet/alpha`)).status,
		200,
		'une route de l’app sert la page d’entrée'
	);
	assert.equal((await fetch(`${base}/..%2fsecret.md`)).status, 404);
	assert.equal((await fetch(`${base}/absent.js`)).status, 404);
	assert.equal((await fetch(`${base}/api/projets/inconnu`, avec)).status, 404);
});
