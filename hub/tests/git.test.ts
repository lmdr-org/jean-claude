import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { etatDepot } from '../src/git.ts';

const ENV = {
	...process.env,
	GIT_AUTHOR_NAME: 't',
	GIT_AUTHOR_EMAIL: 't@t',
	GIT_COMMITTER_NAME: 't',
	GIT_COMMITTER_EMAIL: 't@t'
};
const git = (d: string, ...a: string[]) =>
	execFileSync('git', ['-C', d, ...a], { env: ENV, stdio: 'pipe' }).toString();

test('une branche fusionnée dans origin/main ne compte pas, même si main local est en retard', async () => {
	const d = await mkdtemp(join(tmpdir(), 'jc-'));
	const distant = join(d, 'distant.git');
	const ici = join(d, 'ici');
	const ailleurs = join(d, 'ailleurs');
	execFileSync('git', ['init', '-q', '--bare', '-b', 'main', distant]);
	execFileSync('git', ['clone', '-q', distant, ici], { env: ENV, stdio: 'pipe' });
	await writeFile(join(ici, 'a'), 'a');
	git(ici, 'add', '.');
	git(ici, 'commit', '-q', '-m', 'a');
	git(ici, 'push', '-q', 'origin', 'main');

	// Ici : deux branches. L'une sera fusionnée ailleurs (sur le distant), l'autre non.
	git(ici, 'switch', '-q', '-c', 'fusionnee');
	await writeFile(join(ici, 'b'), 'b');
	git(ici, 'add', '.');
	git(ici, 'commit', '-q', '-m', 'b');
	git(ici, 'push', '-q', 'origin', 'fusionnee');
	git(ici, 'switch', '-q', '-c', 'ouverte', 'main');
	await writeFile(join(ici, 'c'), 'c');
	git(ici, 'add', '.');
	git(ici, 'commit', '-q', '-m', 'c');
	git(ici, 'switch', '-q', 'main');

	// Ailleurs, quelqu'un fusionne `fusionnee` dans main et pousse ; ici, on récupère sans avancer main.
	execFileSync('git', ['clone', '-q', distant, ailleurs], { env: ENV, stdio: 'pipe' });
	git(ailleurs, 'merge', '-q', '--no-ff', '-m', 'fusion', 'origin/fusionnee');
	git(ailleurs, 'push', '-q', 'origin', 'main');
	git(ici, 'fetch', '-q', 'origin');

	const e = await etatDepot(ici);
	assert.equal(e.brancheDefaut, 'main');
	assert.deepEqual(
		e.nonFusionnees.map((b) => b.nom),
		['ouverte']
	);
});

test('une branche intégrée sans fusion (squash, rebase, cherry-pick) ne compte plus', async () => {
	const d = await mkdtemp(join(tmpdir(), 'jc-'));
	execFileSync('git', ['init', '-q', '-b', 'main', d]);
	let jour = 0;
	/** Écrit et commite ; chaque commit a sa date d'auteur, comme dans la vie. */
	const commit = async (fichier: string, contenu: string, sujet = fichier) => {
		await writeFile(join(d, fichier), contenu);
		git(d, 'add', '.');
		const date = `2026-01-${String(++jour).padStart(2, '0')}T12:00:00Z`;
		git(d, 'commit', '-q', '-m', sujet, `--date=${date}`);
	};
	const vingt = (n: number, mot = 'ligne') =>
		Array.from({ length: 20 }, (_, i) => (i === n ? `${mot} changée` : `ligne ${i}`)).join('\n');
	await commit('texte', vingt(-1));
	await commit('autre', vingt(-1));

	// Squash : deux commits deviennent un seul, puis main retouche la même ligne.
	git(d, 'switch', '-q', '-c', 'squash');
	await commit('texte', vingt(3));
	await commit('neuf', 'neuf\n');
	git(d, 'switch', '-q', 'main');
	git(d, 'merge', '-q', '--squash', 'squash');
	git(d, 'commit', '-q', '-m', 'squash des deux');
	await commit('texte', vingt(3, 'encore'));

	// Rebase : les mêmes changements, d'autres commits.
	git(d, 'switch', '-q', '-c', 'rebase', 'main~2');
	await commit('r1', 'r1\n');
	await commit('r2', 'r2\n');
	git(d, 'switch', '-q', 'main');
	git(d, 'cherry-pick', 'rebase~1', 'rebase');

	// Cherry-pick avec un conflit : le changement n'est plus le même, le commit est bien rejoué.
	git(d, 'switch', '-q', '-c', 'conflit', 'main');
	await commit('autre', vingt(5, 'version de la branche'));
	git(d, 'switch', '-q', 'main');
	await commit('autre', vingt(5, 'version de main'));
	assert.throws(() => git(d, 'cherry-pick', 'conflit'));
	await writeFile(join(d, 'autre'), vingt(5, 'les deux'));
	git(d, 'add', '.');
	git(d, '-c', 'core.editor=true', 'cherry-pick', '--continue');

	// À moitié : un commit repris, l'autre pas. Et une branche qui n'a rien donné.
	git(d, 'switch', '-q', '-c', 'moitie', 'main');
	await commit('m1', 'm1\n');
	await commit('m2', 'm2\n');
	git(d, 'switch', '-q', '-c', 'ouverte', 'main');
	await commit('o', 'o\n');
	git(d, 'switch', '-q', 'main');
	git(d, 'cherry-pick', 'moitie~1');

	const objets = () => git(d, 'count-objects', '-v');
	const avant = objets();
	const e = await etatDepot(d);
	assert.deepEqual(e.nonFusionnees.map((b) => b.nom).sort(), ['moitie', 'ouverte']);
	assert.equal(objets(), avant, 'rien ne s’écrit dans le dépôt');
	assert.deepEqual(await etatDepot(d), e);
});
