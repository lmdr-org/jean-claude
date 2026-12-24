import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ajouterAction, cocherAction, deplacerAction, nouveauSuivi } from '../src/ecriture.ts';
import { de, humain, marqueDe } from '../src/humain.ts';
import { colonneDe, estGeste, lireCase, lireSuivi } from '../src/suivi.ts';

const graine = () => {
	let x = 1;
	return () => (x = (x * 16807) % 2147483647) / 2147483647;
};

test('un registre qui ne donne que la marque : le nom, le titre et le suivi en viennent', () => {
	const h = humain({ humains: ['camille'] });
	assert.deepEqual(h, {
		humains: ['camille'],
		nom: 'Camille',
		gestes: 'Gestes de Camille',
		langue: 'fr'
	});
	assert.equal(
		nouveauSuivi({ projet: 'x', nom: 'X' }, h),
		'---\nprojet: x\netat: en-cours\n---\n\n# X\n\n## En cours\n\n## Gestes de Camille\n\n## Ensuite\n\n## Fait\n'
	);
	// La section manque : elle se crée à sa place, sous ce titre, et l'action prend `@camille`.
	const sans = '---\nprojet: x\n---\n# X\n\n## En cours\n- [ ] Fusionner @agent ^aaa1\n\n## Fait\n';
	assert.equal(
		deplacerAction(sans, 'aaa1', 'a-toi', h),
		'---\nprojet: x\n---\n# X\n\n## En cours\n\n## Gestes de Camille\n- [ ] Fusionner @camille ^aaa1\n\n\n## Fait\n'
	);
});

test('quelqu’un d’autre : son nom, sa marque, sa section, et le même format', () => {
	const h = humain({ humains: ['alice'] });
	assert.deepEqual(h, { humains: ['alice'], nom: 'Alice', gestes: 'Gestes d’Alice', langue: 'fr' });
	let t = nouveauSuivi({ projet: 'x', nom: 'X' }, h);
	assert.match(t, /^## Gestes d’Alice$/m);
	const r = ajouterAction(t, { texte: 'Signer', section: h.gestes, qui: h.humains }, h, graine());
	t = r.texte;
	const c = lireSuivi(t).cases[0];
	assert.equal(c.section, 'Gestes d’Alice');
	assert.equal(colonneDe(c, h.humains), 'a-toi');
	// Faite puis rouverte : elle revient à Alice, pas dans une section au nom d'un autre.
	t = cocherAction(cocherAction(t, r.id, 'fait', h), r.id, 'ouvert', h);
	assert.equal(lireSuivi(t).cases[0].section, 'Gestes d’Alice');
	assert.doesNotMatch(t, /camille/i);
	// Une apostrophe droite, écrite à la main, est la même section.
	const main = t.replace('d’Alice', "d'Alice");
	assert.equal((deplacerAction(main, r.id, 'a-toi', h).match(/## Gestes/g) ?? []).length, 1);
});

test('le registre peut tout dire, ou rien', () => {
	assert.deepEqual(
		humain({ humains: ['@Zoé'], nom: 'Zoé', gestes: 'À faire par Zoé', langue: 'fr' }),
		{
			humains: ['zoé'],
			nom: 'Zoé',
			gestes: 'À faire par Zoé',
			langue: 'fr'
		}
	);
	assert.deepEqual(humain({ nom: 'Jean Dupont' }).humains, ['jean-dupont']);
	assert.deepEqual(humain({}), {
		humains: ['moi'],
		nom: 'moi',
		gestes: 'Mes gestes',
		langue: 'fr'
	});
	assert.equal(marqueDe('Zoé  Le Gall'), 'zoe-le-gall');
	assert.deepEqual(['Camille', 'Alice', 'Élise', 'Hugo', 'Yves', 'Yann'].map(de), [
		'de Camille',
		'd’Alice',
		'd’Élise',
		'd’Hugo',
		'd’Yves',
		'de Yann'
	]);
});

test('un nom court ne se trouve pas dans un autre mot', () => {
	const geste = (section: string, qui: string) => estGeste(lireCase('- [ ] x', 1, section)!, [qui]);
	assert.ok(geste('Ce que fait Eva', 'eva'));
	assert.ok(!geste('Évaluation et evaluer', 'eva'));
	assert.ok(geste('Moi (à la main)', 'moi'));
	assert.ok(!geste('Le mois prochain', 'moi'));
	assert.ok(geste('Ce que fait Camille', 'camille'));
});
