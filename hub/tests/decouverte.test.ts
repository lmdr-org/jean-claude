import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decouvrir } from '../src/decouverte.ts';
import { normaliserOrigine } from '../src/git.ts';
import { REGISTRE_VIDE, type Registre } from '../src/registre.ts';

function git(dossier: string, ...args: string[]) {
	execFileSync('git', ['-C', dossier, ...args], {
		stdio: 'ignore',
		env: {
			...process.env,
			GIT_AUTHOR_NAME: 't',
			GIT_AUTHOR_EMAIL: 't@t',
			GIT_COMMITTER_NAME: 't',
			GIT_COMMITTER_EMAIL: 't@t'
		}
	});
}

async function depot(dossier: string, origine?: string) {
	await mkdir(dossier, { recursive: true });
	git(dossier, 'init', '-q', '-b', 'main');
	await writeFile(join(dossier, 'README.md'), '# x\n');
	git(dossier, 'add', '.');
	git(dossier, 'commit', '-q', '-m', 'init');
	if (origine) git(dossier, 'remote', 'add', 'origin', origine);
}

test('les projets : dépôts, worktrees, clones, dossiers de dépôts, racine-dépôt', async () => {
	const d = await mkdtemp(join(tmpdir(), 'jc-'));
	const ws = join(d, 'ws');
	const devops = join(d, 'devops');
	const perso = join(d, 'perso');

	// Une racine qui est un dépôt, avec un dossier de contexte et deux dépôts dedans.
	await depot(ws);
	await mkdir(join(ws, 'runbooks'));
	await depot(join(ws, 'carnet'), 'ssh://git@forge:30022/app/carnet.git');
	await depot(join(ws, 'verger'));
	// Un dépôt et ses worktrees, rangés à côté de lui.
	await depot(join(devops, 'infra'));
	git(join(devops, 'infra'), 'worktree', 'add', '-q', '-b', 'b1', join(devops, 'infra-b1'));
	git(join(devops, 'infra'), 'worktree', 'add', '-q', '-b', 'b2', join(devops, 'infra-b2'));
	// Un clone de carnet ailleurs, un dossier de dépôts, un dossier sans git, un homonyme.
	await depot(join(perso, 'carnet.app'), 'git@forge:app/carnet');
	await depot(join(perso, 'atelier', 'console'));
	await depot(join(perso, 'atelier', 'carbon'));
	await mkdir(join(perso, 'brouillon'));
	await depot(join(perso, 'verger'), 'git@forge:perso/verger');

	const registre: Registre = {
		...REGISTRE_VIDE,
		racines: [
			{ chemin: ws, groupe: 'espace' },
			{ chemin: devops, groupe: 'devops' },
			{ chemin: perso, groupe: 'perso' }
		],
		projets: new Map([
			['atelier', { nom: 'L’atelier', archive: true, anciensChemins: ['/ailleurs'] }]
		])
	};
	const origineDe = async (principal: string) => {
		try {
			return normaliserOrigine(
				execFileSync('git', ['-C', principal, 'remote', 'get-url', 'origin']).toString()
			);
		} catch {
			return null;
		}
	};
	const projets = await decouvrir(registre, origineDe);
	const parId = new Map(projets.map((p) => [p.id, p]));

	assert.deepEqual(
		projets.map((p) => p.id),
		['ws', 'carnet', 'verger', 'infra', 'atelier', 'brouillon', 'verger-perso']
	);

	// La racine-dépôt garde runbooks/ ; ses dépôts sont des projets à part.
	assert.equal(parId.get('ws')!.dossier, ws);

	// Les worktrees sous leur dépôt, pas comme projets.
	const infra = parId.get('infra')!;
	assert.deepEqual(
		infra.depots[0].checkouts.map((c) => [c.chemin.slice(devops.length + 1), c.genre]),
		[
			['infra', 'principal'],
			['infra-b1', 'worktree'],
			['infra-b2', 'worktree']
		]
	);

	// Le clone de carnet, de même origine sous une autre forme d'URL, rejoint carnet.
	const carnet = parId.get('carnet')!;
	assert.equal(carnet.depots.length, 2);
	assert.equal(carnet.depots[1].checkouts[0].genre, 'clone');
	assert.ok(!parId.has('carnet-app'));

	// Un dossier de dépôts, avec ce qu'en dit le registre.
	const atelier = parId.get('atelier')!;
	assert.equal(atelier.nom, 'L’atelier');
	assert.equal(atelier.archive, true);
	assert.deepEqual(atelier.anciensChemins, ['/ailleurs']);
	assert.equal(atelier.depots.length, 2);

	// Sans git.
	assert.equal(parId.get('brouillon')!.versionne, false);
});

test('les formes d’une même origine', () => {
	const attendu = 'git.example.org/app/carnet';
	assert.equal(normaliserOrigine('ssh://git@git.example.org:30022/app/carnet.git'), attendu);
	assert.equal(normaliserOrigine('git@git.example.org:app/carnet.git'), attendu);
	assert.equal(normaliserOrigine('https://git.example.org/app/carnet/'), attendu);
	assert.notEqual(normaliserOrigine('git@git.example.org:app/carnet.app.git'), attendu);
});
