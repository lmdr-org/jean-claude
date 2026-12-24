import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	ajouterAction,
	cocherAction,
	deplacerAction,
	ErreurSuivi,
	modifierEntete,
	noter,
	nouveauSuivi,
	placeAction,
	remettreAction,
	verifierSuivi
} from '../src/ecriture.ts';
import { lireEtatAu } from '../src/documents.ts';
import { humain } from '../src/humain.ts';
import { messageDe } from '../src/langue.ts';
import { colonneDe, estGeste, lireSuivi } from '../src/suivi.ts';
import { mainCourante } from '../src/vues.ts';
import type { Projet } from '../src/types.ts';

const alice = humain({ nom: 'Alice', langue: 'en' });
const suite =
	(...n: number[]) =>
	() =>
		n.shift()! / 36;

test('un registre en anglais : la section des gestes, et `@me` sans personne', () => {
	assert.deepEqual(alice, { humains: ['alice'], nom: 'Alice', gestes: 'For Alice', langue: 'en' });
	assert.deepEqual(humain({ langue: 'en' }), {
		humains: ['me'],
		nom: 'me',
		gestes: 'For me',
		langue: 'en'
	});
	assert.equal(humain({ nom: 'Alice', langue: 'klingon' }).langue, 'fr');
});

test('un suivi neuf s’écrit en anglais, et se lit aux mêmes noms qu’en français', () => {
	let t = nouveauSuivi({ projet: 'orchard', nom: 'Orchard', resume: 'Fruit trees.' }, alice);
	assert.equal(
		t,
		'---\nproject: orchard\nstatus: in-progress\nsummary: Fruit trees.\n---\n\n# Orchard\n\n## In progress\n\n## For Alice\n\n## Next\n\n## Done\n'
	);
	verifierSuivi(t, 'orchard');
	const a = ajouterAction(
		t,
		{ texte: 'Sign the lease', section: 'For Alice', qui: ['alice'], drapeaux: ['bloquant'] },
		alice,
		suite(1, 1, 1, 1)
	);
	t = noter(a.texte, 'Lease found', alice, '2026-12-24');
	assert.match(t, new RegExp(`- \\[ \\] Sign the lease @alice !blocking \\^${a.id}`));
	assert.match(t, /## Log\n- 2026-12-24: Lease found\n/);

	const s = lireSuivi(t);
	assert.deepEqual(s.meta, { projet: 'orchard', etat: 'en-cours', resume: 'Fruit trees.' });
	assert.deepEqual(s.cases[0].drapeaux, ['bloquant']);
	assert.equal(colonneDe(s.cases[0], alice.humains), 'a-toi');
	assert.ok(estGeste(s.cases[0], alice.humains));
	assert.deepEqual(s.journal, [{ date: '2026-12-24', texte: 'Lease found' }]);
});

test('cocher, rouvrir, déplacer et annuler en anglais : les sections et la preuve datée', () => {
	const depart =
		'---\nproject: x\n---\n\n## In progress\n- [ ] Prune ^a111\n\n## Next\n- [ ] Graft ^b222\n\n## Done\n';
	const fait = cocherAction(depart, 'a111', 'fait', alice, 'c0ffee', '2026-12-24');
	assert.match(fait, /## Done\n- \[x\] Prune \(2026-12-24, c0ffee\) \^a111\n/);
	const rouvert = cocherAction(fait, 'a111', 'ouvert', alice);
	assert.match(rouvert, /## In progress\n\n?- \[ \] Prune \^a111\n/);

	const place = placeAction(depart, 'b222');
	const bouge = deplacerAction(depart, 'b222', 'a-toi', alice);
	assert.match(bouge, /## For Alice\n\n?- \[ \] Graft @alice \^b222/);
	assert.equal(colonneDe(lireSuivi(bouge).cases[1], alice.humains), 'a-toi');
	assert.match(remettreAction(bouge, 'b222', place, alice), /## Next\n- \[ \] Graft \^b222/);
});

test('un suivi garde ses titres et ses clés quand le registre change de langue', () => {
	const francais =
		"---\nprojet: x\netat: en-pause\n---\n\n## En cours\n- [ ] Tailler ^a111\n\n## Gestes d'Alice\n- [ ] Signer @alice ^b222\n\n## Fait\n\n## Journal\n- 23/12/2026 : Hier\n";
	let t = ajouterAction(
		francais,
		{ texte: 'Pay', section: 'For Alice' },
		alice,
		suite(2, 2, 2, 2)
	).texte;
	t = cocherAction(t, 'a111', 'fait', alice, null, '2026-12-24');
	t = noter(t, 'Today', alice, '2026-12-24');
	t = modifierEntete(t, { etat: 'en-ligne', resume: 'A garden.' }, 'en');
	assert.equal(t.match(/^## /gm)?.length, 4, t);
	assert.match(t, /^etat: en-ligne$/m);
	assert.match(t, /^summary: A garden\.$/m);
	assert.match(t, /Signer @alice \^b222\n- \[ \] Pay/);
	assert.deepEqual(
		lireSuivi(t).journal.map((n) => n.date),
		['2026-12-24', '23/12/2026']
	);
	assert.equal(lireSuivi(t).meta.resume, 'A garden.');
});

test('la main courante trie des dates écrites dans les deux langues', () => {
	const p = (id: string, journal: { date: string; texte: string }[]) =>
		({ id, nom: id, suivi: { journal } }) as unknown as Projet;
	const notes = mainCourante([
		p('a', [{ date: '23/12/2026', texte: 'hier' }]),
		p('b', [
			{ date: '2026-12-24', texte: 'aujourd’hui' },
			{ date: '2026-12-01', texte: 'avant' }
		])
	]);
	assert.deepEqual(
		notes.map((n) => n.texte),
		['aujourd’hui', 'hier', 'avant']
	);
});

test('une erreur se dit dans la langue de qui la lit', () => {
	try {
		verifierSuivi('---\nproject: x\nstatus: asleep\n---\n', 'x');
		assert.fail();
	} catch (e) {
		assert.ok(e instanceof ErreurSuivi);
		assert.match(messageDe(e, 'fr'), /état inconnu « asleep » \(idee, en-cours/);
		assert.match(messageDe(e, 'en'), /unknown status "asleep" \(idea, in-progress, paused/);
	}
});

test('la date d’un document en anglais', () => {
	assert.equal(lireEtatAu('# Runbook\n\n> As of **2026-12-24**: ready.'), '2026-12-24');
	assert.equal(lireEtatAu('> Status as of 2026-01-02'), '2026-01-02');
	assert.equal(lireEtatAu('as of today'), null);
});
