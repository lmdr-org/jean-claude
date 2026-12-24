import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { genreDe, lireEtatAu, lireTitre } from '@jc/shared/documents.ts';
import { indexerDocuments } from '../src/documents.ts';

test('le genre d’un document, d’après son chemin', () => {
	const racines = new Set(['atelier-console']);
	assert.equal(genreDe('README.md', racines), 'contexte');
	assert.equal(genreDe('atelier-console/README.md', racines), 'contexte');
	assert.equal(genreDe('runbooks/verger.md', racines), 'runbook');
	assert.equal(genreDe('devops/runbooks/x.md', racines), 'runbook');
	assert.equal(genreDe('.memoria/overview.md', racines), 'memoria');
	assert.equal(genreDe('etudes/cartes.md', racines), 'etude');
	assert.equal(genreDe('PLAN.md', racines), 'plan');
	assert.equal(genreDe('plan-v2.md', racines), 'plan');
	assert.equal(genreDe('ROADMAP.md', racines), 'plan');
	assert.equal(genreDe('docs/api.md', racines), 'doc');
	assert.equal(genreDe('src/lib/notes.md', racines), 'autre');
	assert.equal(genreDe('planete.md', racines), 'contexte', '« planete » n’est pas un plan');
});

test('la date « État au »', () => {
	assert.equal(lireEtatAu('# X\n\n> État au **23/11/2026** (la 0.6.0)'), '2026-11-23');
	assert.equal(lireEtatAu('> état au 1/2/2026'), '2026-02-01');
	assert.equal(lireEtatAu('# Rien'), null);
});

test('le titre : le premier # hors code, sinon l’en-tête, sinon le nom', () => {
	assert.equal(lireTitre('```\n# pas lui\n```\n# Le *vrai* titre\n', 'a.md'), 'Le vrai titre');
	assert.equal(lireTitre('---\nname: souvenir\n---\ntexte', 'a.md'), 'souvenir');
	assert.equal(lireTitre('texte', '/x/mon-fichier.md'), 'mon-fichier');
});

test('l’indexation saute node_modules, les caches et les dossiers exclus, garde .memoria', async () => {
	const d = await mkdtemp(join(tmpdir(), 'jc-'));
	const ecrire = async (rel: string, texte = '# t\n') => {
		await mkdir(join(d, rel, '..'), { recursive: true });
		await writeFile(join(d, rel), texte);
	};
	await ecrire('README.md', '# Projet\n- [ ] une @camille\n- [x] deux\n');
	await ecrire('runbooks/a.md');
	await ecrire('.memoria/overview.md');
	await ecrire('node_modules/x/README.md');
	await ecrire('.svelte-kit/x.md');
	await ecrire('src-tauri/gen/android/x.md');
	await ecrire('autre-projet/README.md');
	const { documents } = await indexerDocuments(d, [join(d, 'autre-projet')], [d]);
	assert.deepEqual(
		documents.map((x) => x.document.relatif),
		['.memoria/overview.md', 'README.md', 'runbooks/a.md']
	);
	const readme = documents.find((x) => x.document.relatif === 'README.md')!;
	assert.equal(readme.document.ouvertes, 1);
	assert.equal(readme.document.faites, 1);
	assert.deepEqual(readme.cases[0].qui, ['camille']);
});
