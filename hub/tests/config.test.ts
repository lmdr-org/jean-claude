import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { court, developper, lireConfig } from '../src/config.ts';
import { analyserRegistre } from '../src/registre.ts';

const RIEN = { JC_REGLAGES: '/nulle/part.env' };

test('sans réglage : cette machine seulement, et les chemins d’origine', () => {
	const c = lireConfig(RIEN);
	assert.equal(c.hote, '127.0.0.1');
	assert.equal(c.port, 4780);
	assert.equal(c.suivi, join(homedir(), 'documents/suivi'));
	assert.equal(c.claude, join(homedir(), '.claude'));
	assert.equal(c.claudeJson, join(homedir(), '.claude.json'));
	assert.equal(c.pousser, true);
	assert.equal(c.sessions, true);
});

test('le réseau local et le port se demandent, le reste garde ses défauts', () => {
	const c = lireConfig({ ...RIEN, JC_HOTE: '0.0.0.0', JC_PORT: '4780' });
	assert.deepEqual([c.hote, c.port, c.sessions, c.pousser], ['0.0.0.0', 4780, true, true]);
	assert.equal(c.fichierJeton, join(homedir(), '.config/jean-claude/jeton'));
});

test('le fichier de réglages, puis l’environnement qui passe devant', async () => {
	const d = await mkdtemp(join(tmpdir(), 'jc-'));
	const f = join(d, 'reglages.env');
	await writeFile(f, '# écrit par l’installation\nJC_PORT=4999\nJC_SUIVI=~/suivi\nJC_SESSIONS=0\n');
	const c = lireConfig({ JC_REGLAGES: f });
	assert.deepEqual([c.port, c.suivi, c.sessions], [4999, join(homedir(), 'suivi'), false]);
	assert.equal(lireConfig({ JC_REGLAGES: f, JC_PORT: '5000' }).port, 5000);
});

test('la configuration de Claude Code rangée ailleurs', () => {
	const c = lireConfig({ ...RIEN, CLAUDE_CONFIG_DIR: '/x/claude' });
	assert.equal(c.claude, '/x/claude');
	assert.equal(c.claudeJson, '/x/claude/.claude.json');
});

test('un chemin du dossier personnel, dans les deux sens', () => {
	const x = join(homedir(), 'projets/x');
	assert.equal(court(x), '~/projets/x');
	assert.equal(developper('~/projets/x'), x);
	assert.equal(court('/ailleurs/x'), '/ailleurs/x');
	assert.equal(court(homedir() + '-autre'), homedir() + '-autre');
});

test('le registre : la marque seule, ou le nom et le titre', () => {
	const r = analyserRegistre('humains: [camille]\nracines: []\n');
	assert.deepEqual([r.humains, r.nom, r.gestes], [['camille'], 'Camille', 'Gestes de Camille']);
	const z = analyserRegistre('humains: [zoe]\nnom: Zoé\ngestes: À faire par Zoé\n');
	assert.deepEqual([z.humains, z.nom, z.gestes], [['zoe'], 'Zoé', 'À faire par Zoé']);
	assert.equal(analyserRegistre('racines: []\n').gestes, 'Mes gestes');
});
