import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { lireSessionsVives } from '../src/claude.ts';
import { lireConfig } from '../src/config.ts';
import { aSystemd, descendance, lireMemoire } from '../src/isolation.ts';
import { lancer } from '../src/sessions.ts';

test('le plafond de mémoire se dit en octets, en part de la machine, ou pas du tout', () => {
	assert.equal(lireMemoire('4G'), 4 * 1024 ** 3);
	assert.equal(lireMemoire('512m'), 512 * 1024 ** 2);
	assert.equal(lireMemoire('50%', 8000), 4000);
	assert.equal(lireMemoire('0'), null);
	assert.equal(lireMemoire('beaucoup'), undefined);
	const env = { JC_REGLAGES: '/nulle/part' };
	assert.throws(() => lireConfig({ ...env, JC_SESSION_MEMOIRE: 'beaucoup' }), /JC_SESSION_MEMOIRE/);
	assert.equal(lireConfig({ ...env, JC_ISOLER: '0' }).isoler, false);
	assert.equal(lireConfig(env).isoler, false, 'sans XDG_RUNTIME_DIR, pas de systemd');
});

const cgroupe = async (pid: number) =>
	(await readFile(`/proc/${pid}/cgroup`, 'utf8')).trim().split('::')[1];
const jusqua = async <T>(
	f: () => T | null | undefined | false | Promise<T | null | undefined | false>
) => {
	for (let i = 0; i < 150; i++) {
		const r = await f();
		if (r) return r;
		await new Promise((ok) => setTimeout(ok, 100));
	}
	throw new Error('trop long');
};

test(
	'une session vit hors du hub, plafonnée : un test glouton meurt seul, elle et le démon continuent',
	{ skip: !aSystemd() && 'pas de systemd ici' },
	async (t) => {
		const d = await mkdtemp(join(tmpdir(), 'jc-'));
		process.env.FAUX_DOSSIER = d;
		const claudeBin = new URL('./faux-demon.py', import.meta.url).pathname;
		const config = { claude: d, claudeBin, isoler: true, memoireSession: 64 * 1024 ** 2 };
		const r = await lancer(config, { dossier: d, nom: 'essai', mode: 'auto', consigne: 'rien' });
		assert.deepEqual(r, { jobId: 'abc12345', nom: 'essai' });

		const demon = Number(
			await jusqua(() => readFile(join(d, 'demon.pid'), 'utf8').catch(() => null))
		);
		t.after(async () => {
			for (const pid of (await descendance(demon)).reverse()) {
				try {
					process.kill(pid, 'SIGKILL');
				} catch {
					// Déjà fini.
				}
			}
		});
		const ici = await cgroupe(process.pid);
		assert.notEqual(await cgroupe(demon), ici, 'le démon est né hors du groupe du hub');

		const s = await jusqua(async () => (await lireSessionsVives(d))[0]);
		const unite = 'jean-claude-session-abc12345.scope';
		const chez = await jusqua(async () => {
			const c = await cgroupe(s.pid);
			return c.endsWith(unite) && c;
		});
		assert.equal((await readFile(`/sys/fs/cgroup${chez}/memory.max`, 'utf8')).trim(), '67108864');
		const echange = await readFile(`/sys/fs/cgroup${chez}/memory.swap.max`, 'utf8').catch(
			() => '0'
		);
		assert.equal(echange.trim(), '0', 'pas de swap où déborder');

		await writeFile(join(d, 'mange'), '');
		await jusqua(() => existsSync(join(d, 'fini')));
		assert.equal(await readFile(join(d, 'fini'), 'utf8'), '-9', 'le noyau a tué le glouton');
		await new Promise((ok) => setTimeout(ok, 500));
		assert.ok(await cgroupe(s.pid), 'la session vit encore');
		assert.ok(await cgroupe(demon), 'le démon aussi');
		const etat = execFileSync('systemctl', ['--user', 'show', '-p', 'ActiveState', unite]);
		assert.match(etat.toString(), /=active/);
	}
);
