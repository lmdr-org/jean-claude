import { test } from 'node:test';
import assert from 'node:assert/strict';
import { humain } from '@jc/shared/humain.ts';
import type { TicketTableau, VoieTableau } from '@jc/shared/types.ts';
import {
	bande,
	bloquants,
	carton,
	compter,
	deplacer,
	ETAPES,
	fiches,
	ordonner,
	racks,
	sectionDe,
	trouver
} from '../src/lib/tableau.ts';

const JOUR = 24 * 3600_000;

const ticket = (id: string, t: Partial<TicketTableau> = {}): TicketTableau => ({
	id,
	ligne: 1,
	texte: id,
	colonne: 'ensuite',
	geste: false,
	bloquant: false,
	branche: null,
	marche: false,
	...t
});
const voie = (id: string, v: Partial<VoieTableau> = {}): VoieTableau => ({
	id,
	nom: id,
	groupe: 'a',
	modifie: 0,
	tickets: [ticket(`${id}1`)],
	faites: 0,
	gestesFaits: 0,
	...v
});
const ids = (ts: TicketTableau[]) => ts.map((t) => t.id).join(' ');

test('les étapes, dans l’ordre du travail, et où s’écrit une fiche ajoutée', () => {
	assert.deepEqual(
		ETAPES.map((e) => e.titre),
		['Ensuite', 'En cours', 'À toi', 'À vérifier', 'Fait']
	);
	assert.deepEqual(
		ETAPES.filter((e) => e.ajout).map((e) => sectionDe(e.id, humain({ humains: ['camille'] }))),
		['Ensuite', 'En cours', 'Gestes de Camille']
	);
	// La section suit la langue du suivi, pas celle de l'interface.
	assert.equal(sectionDe('en-cours', humain({ humains: ['ann'], langue: 'en' })), 'In progress');
});

test('la bande dit où en est la fiche, le carton qui agit', () => {
	const cas: [Partial<TicketTableau>, string, string][] = [
		[{ colonne: 'a-toi', geste: true }, 'toi', 'toi'],
		[{ colonne: 'a-toi', geste: true, bloquant: true }, 'bloque', 'toi'],
		[{ colonne: 'en-cours' }, 'cours', 'claude'],
		[{ colonne: 'ensuite', geste: true }, 'ensuite', 'toi'],
		[{ colonne: 'a-verifier' }, 'verifier', 'claude'],
		// Ce qui est fait ne bloque plus rien.
		[{ colonne: 'fait', bloquant: true, geste: true }, 'fait', 'fait']
	];
	for (const [t, b, c] of cas) {
		assert.equal(bande(ticket('x', t)), b);
		assert.equal(carton(ticket('x', t)), c);
	}
});

test('une colonne : ce qui bloque en tête, puis l’ordre du fichier', () => {
	const v = voie('v', {
		tickets: [
			ticket('c', { ligne: 30 }),
			ticket('a', { ligne: 10 }),
			ticket('b', { ligne: 20, bloquant: true, geste: true }),
			ticket('f2', { colonne: 'fait', ligne: 50 }),
			ticket('f1', { colonne: 'fait', ligne: 40, geste: true })
		]
	});
	assert.equal(ids(fiches(v, 'ensuite')), 'b a c');
	assert.equal(ids(fiches(v, 'ensuite', { vue: 'toi' })), 'b');
	assert.equal(ids(fiches(v, 'ensuite', { vue: 'bloquant' })), 'b');
	// « Fait » garde l'ordre du hub : les dernières cochées d'abord.
	assert.equal(ids(fiches(v, 'fait')), 'f2 f1');
	assert.equal(ids(fiches(v, 'a-toi')), '');
});

test('chercher une fiche par ses mots, sans accents, ou par son ^id', () => {
	const v = voie('v', {
		tickets: [
			ticket('k3f9', { texte: 'Vérifier le déploiement' }),
			ticket('zz01', { texte: 'Pousser `feat/x`' })
		]
	});
	assert.equal(ids(fiches(v, 'ensuite', { recherche: 'deploiement' })), 'k3f9');
	assert.equal(ids(fiches(v, 'ensuite', { recherche: 'VÉRIF' })), 'k3f9');
	assert.equal(ids(fiches(v, 'ensuite', { recherche: '^zz' })), 'zz01');
	assert.equal(ids(fiches(v, 'ensuite', { recherche: '  ' })), 'k3f9 zz01');
});

test('« Fait » compte toutes les faites, dont le hub ne donne que les dernières', () => {
	const v = voie('v', {
		faites: 12,
		gestesFaits: 4,
		tickets: [ticket('a'), ticket('f', { colonne: 'fait', texte: 'fusionner' })]
	});
	assert.equal(compter(v, 'fait'), 12);
	assert.equal(compter(v, 'fait', { vue: 'toi' }), 4);
	assert.equal(compter(v, 'fait', { vue: 'bloquant' }), 0);
	assert.equal(compter(v, 'fait', { recherche: 'fusion' }), 1);
	assert.equal(compter(v, 'ensuite'), 1);
});

test('déplacer une fiche change sa colonne et les comptes', () => {
	const v = voie('v', { faites: 3, gestesFaits: 1, tickets: [ticket('a', { geste: true })] });
	const faite = deplacer(v, 'a', 'fait');
	assert.deepEqual([faite.tickets[0].colonne, faite.faites, faite.gestesFaits], ['fait', 4, 2]);
	const rouverte = deplacer(faite, 'a', 'a-toi');
	assert.deepEqual([rouverte.tickets[0].colonne, rouverte.faites], ['a-toi', 3]);
	assert.equal(deplacer(v, 'a', 'ensuite'), v);
	assert.equal(deplacer(v, 'inconnu', 'fait'), v);
	// Rangée dans « À toi », elle devient un geste.
	assert.equal(deplacer(voie('w'), 'w1', 'a-toi').tickets[0].geste, true);
});

test('la fiche de l’adresse', () => {
	const v = voie('jean-claude', { tickets: [ticket('g520')] });
	assert.equal(trouver(v, 'g520')?.id, 'g520');
	for (const id of [null, '', 'autre']) assert.equal(trouver(v, id), null);
	assert.equal(trouver(null, 'g520'), null);
});

test('Maintenant : ce qui bloque et tes gestes, les plannings bloqués d’abord', () => {
	const calme = voie('calme', {
		modifie: 9 * JOUR,
		tickets: [
			ticket('c1', { colonne: 'a-toi', geste: true }),
			ticket('c2', { colonne: 'a-toi', geste: true, ligne: 2 }),
			ticket('c3', { colonne: 'en-cours' })
		]
	});
	const bloque = voie('bloque', {
		modifie: 1 * JOUR,
		tickets: [
			ticket('b1', { colonne: 'a-toi', geste: true, ligne: 5 }),
			ticket('b2', { colonne: 'a-toi', geste: true, bloquant: true, ligne: 9 }),
			ticket('b3', { colonne: 'fait', bloquant: true })
		]
	});
	const rien = voie('rien', { modifie: 20 * JOUR });
	assert.deepEqual(
		ordonner([calme, rien, bloque]).map((v) => v.id),
		['bloque', 'rien', 'calme']
	);
	assert.deepEqual(
		bloquants([calme, rien, bloque]).map((f) => f.ticket.id),
		['b2']
	);
	assert.deepEqual(
		racks([calme, rien, bloque]).map((r) => [r.voie.id, r.aToi, r.ouvertes, r.premiere.id]),
		[
			['bloque', 2, 2, 'b2'],
			['calme', 2, 3, 'c1']
		]
	);
});
