import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	aCopier,
	commandesDuTexte,
	commentaires,
	enLigne,
	etapes,
	lireBlocs
} from '../src/lib/markdown.ts';

test('une ligne : code, gras, italique, liens', () => {
	assert.deepEqual(enLigne('Lancer `pnpm build`, **puis `x`** et *voir*'), [
		{ texte: 'Lancer ' },
		{ texte: 'pnpm build', code: true },
		{ texte: ', ' },
		{ texte: 'puis ', fort: true },
		{ texte: 'x', fort: true, code: true },
		{ texte: ' et ' },
		{ texte: 'voir', italique: true }
	]);
	assert.deepEqual(enLigne('[la doc](https://a.b/c) et [le plan](plans/x.md)'), [
		{ texte: 'la doc', href: 'https://a.b/c' },
		{ texte: ' et ' },
		{ texte: 'le plan' }
	]);
	assert.deepEqual(enLigne('voir https://a.b/c.'), [
		{ texte: 'voir ' },
		{ texte: 'https://a.b/c', href: 'https://a.b/c' },
		{ texte: '.' }
	]);
	// Ni un lien javascript:, ni une multiplication prise pour de l'italique.
	assert.deepEqual(
		enLigne('[x](javascript:alert(1))').some((b) => b.href),
		false
	);
	assert.deepEqual(enLigne('2 * 3 * 4'), [{ texte: '2 * 3 * 4' }]);
	assert.deepEqual(enLigne('`a * b` et `c * d`').length, 3);
});

test('un bloc de shell se découpe en étapes commentées', () => {
	assert.deepEqual(etapes('# 1. un\na\n\n# 2. deux\nb\nc'), ['# 1. un\na', '# 2. deux\nb\nc']);
	// Un morceau sans commentaire, un heredoc : rien ne se coupe.
	assert.equal(etapes('# 1. un\na\n\nb').length, 1);
	assert.equal(etapes("# un\ncat > f <<'EOF'\nx\n\n# deux\nEOF").length, 1);
	assert.equal(etapes('a && b').length, 1);
});

test('ce qui se copie : la commande, sans ses annonces', () => {
	assert.equal(aCopier('# 1. Renouveler\n# (deux lignes)\nssh x y\n  | z'), 'ssh x y\n  | z');
	// Ni commentaire de fin de ligne, ni commentaire entre deux commandes : zsh les exécuterait.
	assert.equal(aCopier('a | b \\\n  | c   # doit finir\n# puis\n\nd'), 'a | b \\\n  | c\n\nd');
	assert.equal(aCopier("echo 'un # deux\n# trois'  # quatre"), "echo 'un # deux\n# trois'");
	assert.equal(aCopier("echo l\\'un # deux"), "echo l\\'un");
	assert.equal(aCopier("cat > f <<'FIN'\n# garde\nFIN"), "cat > f <<'FIN'\n# garde\nFIN");
	assert.equal(aCopier('$ ls -l\ntotal 0\n$ pwd'), 'ls -l\npwd');
	assert.equal(aCopier('#!/bin/sh\necho'), '#!/bin/sh\necho');
	assert.equal(aCopier('# 5. Le poste : même manipulation'), '');
});

test('les commentaires d’une commande', () => {
	assert.deepEqual(commentaires('# un\nls   # voir\necho "a # b"'), [
		['# un\n', true],
		['ls   ', false],
		['# voir\n', true],
		['echo "a # b"', false]
	]);
	assert.deepEqual(commentaires('sed s#a#b#'), [['sed s#a#b#', false]]);
});

test('les blocs d’une section de runbook', () => {
	const blocs = lireBlocs(
		[
			'Le certificat expire le **30/12**.',
			'Avant, vérifier.',
			'',
			'### Depuis le poste',
			'',
			'1. Copier la clé',
			'   puis la ranger :',
			'   ```sh',
			'   bao kv get x',
			'     --suite',
			'   ```',
			'2. Finir',
			'   - [ ] relire',
			'',
			'> À savoir : rien.',
			'',
			'```yaml',
			'# a',
			'x: 1',
			'',
			'# b',
			'y: 2',
			'```',
			'',
			'| hôte | port |',
			'|---|---|',
			'| `a|b` | 1 |'
		].join('\n')
	);
	assert.deepEqual(
		blocs.map((b) => b.genre),
		['paragraphe', 'titre', 'liste', 'code', 'liste', 'citation', 'code', 'tableau']
	);
	const [para, , liste, sh, suite, , yaml, tableau] = blocs;
	assert.equal(
		para.genre === 'paragraphe' && para.bouts.map((b) => b.texte).join(''),
		'Le certificat expire le 30/12. Avant, vérifier.'
	);
	assert.deepEqual(liste.genre === 'liste' && liste.points, [
		{ marque: '1.', niveau: 0, bouts: [{ texte: 'Copier la clé puis la ranger :' }] }
	]);
	// Le retrait de la liste est ôté, celui de la commande reste.
	assert.deepEqual(sh, { genre: 'code', shell: true, etapes: ['bao kv get x\n  --suite'] });
	assert.deepEqual(suite.genre === 'liste' && suite.points.map((p) => [p.marque, p.niveau]), [
		['2.', 0],
		['[ ]', 1]
	]);
	// Un YAML commenté n'est pas une suite d'étapes.
	assert.equal(yaml.genre === 'code' && yaml.etapes.length, 1);
	assert.deepEqual(tableau.genre === 'tableau' && tableau.lignes, [
		[[{ texte: 'a|b', code: true }], [{ texte: '1' }]]
	]);
	assert.equal(tableau.genre === 'tableau' && tableau.entete.length, 2);
});

test('un bloc jamais fermé, un Markdown vide', () => {
	assert.deepEqual(lireBlocs('```sh\nls'), [{ genre: 'code', shell: true, etapes: ['ls'] }]);
	assert.deepEqual(lireBlocs(''), []);
	assert.deepEqual(lireBlocs('<!-- caché -->'), []);
});

test('les commandes écrites dans une action', () => {
	assert.deepEqual(
		commandesDuTexte('Fusionner `feat/x`, lancer `pnpm -r build` puis `./deploy.sh prod` ; `OK`'),
		['pnpm -r build', './deploy.sh prod']
	);
});
