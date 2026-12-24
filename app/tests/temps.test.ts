import { test } from 'node:test';
import assert from 'node:assert/strict';
import { court, dateCourte, ilya } from '../src/lib/temps.ts';

const MAINTENANT = Date.UTC(2026, 10, 24, 12);

// Intl sépare le nombre de l'unité par une espace insécable : on la compare comme une espace.
const lu = (ms: number | null) => ilya(ms, MAINTENANT).replace(/\s/g, ' ');

test('le temps écoulé, en français', () => {
	assert.equal(lu(MAINTENANT - 20_000), 'à l’instant');
	assert.equal(lu(MAINTENANT - 5 * 60_000), 'il y a 5 min');
	assert.equal(lu(MAINTENANT - 3 * 24 * 3600_000), 'il y a 3 j');
	assert.equal(lu(MAINTENANT - 24 * 3600_000), 'hier');
	assert.equal(lu(null), '—');
});

test('les petites mises en forme', () => {
	assert.equal(dateCourte('2026-11-23'), '23/11/2026');
	assert.equal(dateCourte(null), '');
	assert.equal(court('/home/alice/projets/x'), '~/projets/x');
	assert.equal(court('/Users/alice/projets/x'), '~/projets/x');
	assert.equal(court('/srv/x'), '/srv/x');
});

test('le code en ligne d’une action', async () => {
	const { segments } = await import('../src/lib/temps.ts');
	assert.deepEqual(segments('Fusionner `feat/x` dans `main`'), [
		{ code: false, texte: 'Fusionner ' },
		{ code: true, texte: 'feat/x' },
		{ code: false, texte: ' dans ' },
		{ code: true, texte: 'main' }
	]);
	assert.deepEqual(segments('Un ` seul'), [{ code: false, texte: 'Un ` seul' }]);
	assert.deepEqual(segments('rien'), [{ code: false, texte: 'rien' }]);
	// Le gras d'un titre de runbook ne se lit pas avec ses astérisques.
	assert.deepEqual(segments('`node x.mjs` (port **8086**)'), [
		{ code: true, texte: 'node x.mjs' },
		{ code: false, texte: ' (port ' },
		{ code: false, texte: '8086', gras: true },
		{ code: false, texte: ')' }
	]);
	assert.deepEqual(segments('a ** b'), [{ code: false, texte: 'a ** b' }]);
});

test('jours et heures courts', async () => {
	const { jourCourt } = await import('../src/lib/temps.ts');
	assert.equal(jourCourt('24/11/2026', new Date(2026, 10, 24)), '24/11');
	assert.equal(jourCourt('24/11/2025', new Date(2026, 10, 24)), '24/11/2025');
});

test('les états en français', async () => {
	const { libelleEtat } = await import('../src/lib/temps.ts');
	assert.equal(libelleEtat('idee'), 'idée');
	assert.equal(libelleEtat('en-pause'), 'en pause');
	assert.equal(libelleEtat(null), '—');
	assert.equal(libelleEtat('autre'), 'autre');
});
