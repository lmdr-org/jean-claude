import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	pourAffichage,
	encoderChemin,
	lireSessionsVives,
	lireSouvenirs,
	lireTranscript,
	rattacher,
	texteHumain
} from '../src/claude.ts';

test('un chemin encodé comme Claude Code le fait', () => {
	assert.equal(
		encoderChemin('/home/alice/projets/espace_commun'),
		'-home-alice-projets-espace-commun'
	);
	assert.equal(encoderChemin('/home/alice/projets/carnet.app'), '-home-alice-projets-carnet-app');
});

test('le rattachement prend le chemin le plus long', () => {
	const cibles = [
		{ id: 'portail', chemins: ['/d/projects/portail'] },
		{ id: 'portail-site', chemins: ['/d/projects/portail-site'] },
		{ id: 'carnet', chemins: ['/d/espace/carnet', '/d/projects/notes'] }
	];
	assert.equal(rattacher('-d-projects-portail', cibles), 'portail');
	assert.equal(rattacher('-d-projects-portail-site', cibles), 'portail-site');
	assert.equal(rattacher('-d-projects-portail-site-src', cibles), 'portail-site');
	assert.equal(rattacher('-d-projects-notes', cibles), 'carnet');
	assert.equal(rattacher('-d-projects', cibles), null);
	assert.equal(rattacher('-d-projects-wake', cibles), null);
});

test('seuls les vrais messages humains comptent', () => {
	assert.equal(texteHumain({ type: 'user', message: { content: 'Bonjour' } }), 'Bonjour');
	assert.equal(
		texteHumain({ type: 'user', message: { content: [{ type: 'text', text: 'Salut' }] } }),
		'Salut'
	);
	assert.equal(
		texteHumain({ type: 'user', message: { content: [{ type: 'tool_result', content: 'x' }] } }),
		null
	);
	assert.equal(texteHumain({ type: 'user', isMeta: true, message: { content: 'méta' } }), null);
	assert.equal(
		texteHumain({ type: 'user', message: { content: '<command-name>/clear</command-name>' } }),
		null
	);
	assert.equal(texteHumain({ type: 'assistant', message: { content: 'non' } }), null);
});

test('un transcript : début, premier et dernier message, plateforme', async () => {
	const d = await mkdtemp(join(tmpdir(), 'jc-'));
	const chemin = join(d, 'abc.jsonl');
	const lignes = [
		{ type: 'session-owner' },
		{
			type: 'user',
			timestamp: '2026-11-24T10:00:00.000Z',
			clientPlatform: 'android',
			message: { content: 'Premier' }
		},
		{ type: 'assistant', message: { content: 'ok' } },
		{ type: 'user', message: { content: [{ type: 'tool_result', content: 'x' }] } },
		{ type: 'last-prompt', lastPrompt: 'Dernier' },
		{ type: 'assistant', message: { content: 'fin' } }
	];
	await writeFile(chemin, lignes.map((l) => JSON.stringify(l)).join('\n') + '\n');
	const cache = new Map();
	const t = await lireTranscript(chemin, 'dossier', cache, true);
	assert.ok(t);
	assert.equal(t.sessionId, 'abc');
	assert.equal(t.debut, Date.parse('2026-11-24T10:00:00.000Z'));
	assert.equal(t.premierMessage, 'Premier');
	assert.equal(t.dernierMessage, 'Dernier');
	assert.equal(t.plateforme, 'android');
	assert.equal(await lireTranscript(chemin, 'dossier', cache, true), t, 'relu depuis le cache');
});

test('la mémoire : l’en-tête imbriqué, sans MEMORY.md', async () => {
	const d = await mkdtemp(join(tmpdir(), 'jc-'));
	await mkdir(join(d, 'memory'));
	await writeFile(join(d, 'memory', 'MEMORY.md'), '- [x](x.md)\n');
	await writeFile(
		join(d, 'memory', 'x.md'),
		'---\nname: x\ndescription: "Une règle"\nmetadata:\n  type: feedback\n---\n\nCorps\n'
	);
	const s = await lireSouvenirs(d);
	assert.equal(s.length, 1);
	assert.equal(s[0].nom, 'x');
	assert.equal(s[0].type, 'feedback');
	assert.equal(s[0].description, 'Une règle');
});

test('une session dont le processus est mort est ignorée', async () => {
	const d = await mkdtemp(join(tmpdir(), 'jc-'));
	await mkdir(join(d, 'sessions'));
	// Ce processus-ci est vivant ; un pid démesuré ne l'est pas.
	await writeFile(
		join(d, 'sessions', `${process.pid}.json`),
		JSON.stringify({ pid: process.pid, sessionId: 's1', cwd: '/x', status: 'idle' })
	);
	await writeFile(
		join(d, 'sessions', '999999999.json'),
		JSON.stringify({ pid: 999999999, sessionId: 's2', cwd: '/x' })
	);
	// Un pid recyclé : vivant, mais pas démarré au même instant.
	await writeFile(
		join(d, 'sessions', '1.json'),
		JSON.stringify({ pid: process.pid, sessionId: 's3', cwd: '/x', procStart: '1' })
	);
	const s = await lireSessionsVives(d);
	assert.deepEqual(
		s.map((x) => x.sessionId),
		['s1']
	);
});

test('un message collé depuis un terminal perd ses codes de couleur', () => {
	assert.equal(
		pourAffichage('Check fail:\x1b[0K\x1b[36;1mRunning\x1b[0;m\n\n  with   runner\x07'),
		'Check fail:Running with runner'
	);
	assert.equal(pourAffichage('x'.repeat(600)).length, 500);
});
