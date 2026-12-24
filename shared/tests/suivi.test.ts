import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	colonneDe,
	estGeste,
	extraireCases,
	lireCase,
	lireEntete,
	lireJournal,
	lireSuivi
} from '../src/suivi.ts';

test('une case et toutes ses marques', () => {
	const c = lireCase(
		'- [ ] Ajouter `- verger` au kustomization @camille !bloquant ~verger-branchement → runbooks/verger.md#lot-2 ^p2a1',
		7,
		'Gestes'
	);
	assert.ok(c);
	assert.equal(c.etat, 'ouvert');
	assert.equal(c.texte, 'Ajouter `- verger` au kustomization');
	assert.deepEqual(c.qui, ['camille']);
	assert.deepEqual(c.drapeaux, ['bloquant']);
	assert.equal(c.branche, 'verger-branchement');
	assert.equal(c.lien, 'runbooks/verger.md#lot-2');
	assert.equal(c.id, 'p2a1');
	assert.equal(c.ligne, 7);
	assert.equal(c.section, 'Gestes');
});

test('les trois états', () => {
	assert.equal(lireCase('- [x] fait', 1, null)?.etat, 'fait');
	assert.equal(lireCase('* [X] fait', 1, null)?.etat, 'fait');
	assert.equal(lireCase('- [~] écrit, pas vu marcher', 1, null)?.etat, 'a-verifier');
	assert.equal(lireCase('- [ ] à faire', 1, null)?.etat, 'ouvert');
	assert.equal(lireCase('- pas une case', 1, null), null);
	assert.equal(lireCase('- [] pas une case', 1, null), null);
});

test('une marque dans du code ou dans la prose n’en est pas une', () => {
	const c = lireCase(
		'- [ ] Mettre à jour `@types/node` (~50 Go, ~/documents) → l’ajouter',
		1,
		null
	);
	assert.ok(c);
	assert.deepEqual(c.qui, []);
	assert.equal(c.branche, null);
	assert.equal(c.lien, null);
	assert.equal(c.texte, 'Mettre à jour `@types/node` (~50 Go, ~/documents) → l’ajouter');
});

test('une adresse e-mail n’est pas un humain', () => {
	assert.deepEqual(lireCase('- [ ] Écrire à quelquun@exemple.fr', 1, null)?.qui, []);
});

test('un point d’exclamation à la française n’est pas un drapeau', () => {
	assert.deepEqual(lireCase('- [ ] Attention ! Relire', 1, null)?.drapeaux, []);
	const mr = lireCase('- [x] Fusionner (24/11/2026, MR !12)', 1, null);
	assert.deepEqual(mr?.drapeaux, []);
	assert.equal(mr?.texte, 'Fusionner (24/11/2026, MR !12)');
});

test('les cases suivent leur section et ignorent les blocs de code', () => {
	const md = [
		'# Titre',
		'- [ ] a',
		'## Gestes de Camille',
		'```sh',
		'- [ ] dans le code',
		'```',
		'  - [x] b',
		'~~~',
		'- [ ] encore du code',
		'~~~',
		'### Ensuite ###',
		'- [ ] c'
	].join('\n');
	const cases = extraireCases(md);
	assert.deepEqual(
		cases.map((c) => [c.texte, c.section, c.ligne, c.niveau]),
		[
			['a', 'Titre', 2, 0],
			['b', 'Gestes de Camille', 7, 1],
			['c', 'Ensuite', 12, 0]
		]
	);
});

test('l’en-tête, à plat et imbriqué', () => {
	const e = lireEntete(
		[
			'---',
			'name: ui-ux',
			'description: "Une description: avec deux points"',
			'metadata:',
			'  node_type: memory',
			'  type: feedback',
			'etat: en-cours   # un commentaire',
			'---',
			'corps'
		].join('\n')
	);
	assert.equal(e.meta.name, 'ui-ux');
	assert.equal(e.meta.description, 'Une description: avec deux points');
	assert.equal(e.meta['metadata.type'], 'feedback');
	assert.equal(e.meta.etat, 'en-cours');
	assert.equal(e.corps, 'corps');
	assert.equal(e.lignes, 8);
});

test('sans en-tête', () => {
	const e = lireEntete('# Juste un titre\n');
	assert.deepEqual(e.meta, {});
	assert.equal(e.lignes, 0);
});

test('un suivi garde les numéros de ligne du fichier', () => {
	const s = lireSuivi(
		['---', 'projet: verger', 'etat: en-cours', '---', '', '## En cours', '- [ ] x ^ab12'].join(
			'\n'
		)
	);
	assert.equal(s.meta.projet, 'verger');
	assert.equal(s.cases[0].ligne, 7);
	assert.equal(s.cases[0].id, 'ab12');
});

test('un geste : nommé, ou rangé sous un titre de gestes', () => {
	const humains = ['camille'];
	assert.ok(estGeste(lireCase('- [ ] x @camille', 1, null)!, humains));
	assert.ok(estGeste(lireCase('- [ ] x', 1, 'Gestes de Camille')!, humains));
	assert.ok(estGeste(lireCase('- [ ] x', 1, 'Ce que fait Camille')!, humains));
	assert.ok(!estGeste(lireCase('- [ ] x @agent', 1, 'Gestes de Camille')!, humains));
	assert.ok(!estGeste(lireCase('- [ ] x', 1, 'En cours')!, humains));
});

test('un lien vers un autre dossier, ou vers une ancre accentuée', () => {
	assert.equal(
		lireCase('- [ ] Brancher → ~/documents/espace/runbooks/verger.md#où-en-est ^ab12', 1, null)
			?.lien,
		'~/documents/espace/runbooks/verger.md#où-en-est'
	);
	assert.equal(lireCase('- [ ] Voir → ../runbooks/x.md', 1, null)?.lien, '../runbooks/x.md');
	assert.equal(
		lireCase('- [ ] Voir → https://git.example.org/app/verger/-/merge_requests/3', 1, null)?.lien,
		'https://git.example.org/app/verger/-/merge_requests/3'
	);
});

test('le journal : les lignes datées de la section Journal, et rien d’autre', () => {
	const md =
		'## En cours\n- 24/11/2026 : pas une note\n## Journal\n- 24/11/2026 : Lot 1 fait\n- 23/11/2026 : Début\n- une ligne sans date\n## Après\n- 22/11/2026 : hors journal\n';
	assert.deepEqual(lireJournal(md), [
		{ date: '24/11/2026', texte: 'Lot 1 fait' },
		{ date: '23/11/2026', texte: 'Début' }
	]);
	assert.equal(lireSuivi(md).journal.length, 2);
});

test('l’étape d’une action : sa case, puis la section `##` qui la contient', () => {
	const md = [
		'## En cours',
		'- [ ] a ^aaa1',
		'### Un sous-titre',
		'- [ ] b @camille ^aaa2',
		'## Gestes de Camille',
		'- [ ] c ^aaa3',
		'- [~] d @camille ^aaa4',
		'## Ensuite',
		'- [ ] e @camille ^aaa5',
		'## La mise en ligne',
		'- [ ] f ^aaa6',
		'- [ ] g @camille ^aaa7',
		'## Fait',
		'- [x] h ^aaa8',
		'- [~] i ^aaa9'
	].join('\n');
	assert.deepEqual(
		lireSuivi(md).cases.map((c) => colonneDe(c, ['camille'])),
		[
			'en-cours',
			'en-cours',
			'a-toi',
			'a-verifier',
			'ensuite',
			'ensuite',
			'a-toi',
			'fait',
			'a-verifier'
		]
	);
});
