import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Marche, VoieTableau } from '@jc/shared/types.ts';
import { Ecrivain } from '../src/ecrivain.ts';
import { Etat } from '../src/etat.ts';
import { ancre, lireTitres, trouverTitre } from '@jc/shared/titres.ts';
import { creerServeur } from '../src/serveur.ts';
import { configEssai } from './config-essai.ts';

test('l’ancre d’un titre, comme GitHub', () => {
	assert.equal(
		ancre('Renouveler le kubeconfig, avant le 30/12/2026'),
		'renouveler-le-kubeconfig-avant-le-30122026'
	);
	assert.equal(ancre('Lot 2 — ce qui reste en `0x01`'), 'lot-2--ce-qui-reste-en-0x01');
	assert.equal(ancre('Les [gestes](x.md) de Camille'), 'les-gestes-de-camille');
});

test('les titres : hors du code, étendue jusqu’au suivant de même rang, ancres en double', () => {
	const lignes = ['# Doc', '## A', '### A1', '```sh', '# pas un titre', '```', '## B — c', '## A'];
	const t = lireTitres(lignes);
	assert.deepEqual(
		t.map((x) => [x.ancre, x.ligne, x.fin]),
		[
			['doc', 1, 8],
			['a', 2, 6],
			['a1', 3, 6],
			['b--c', 7, 7],
			['a-1', 8, 8]
		]
	);
	assert.equal(trouverTitre(t, 'b-c')?.ancre, 'b--c', 'les tirets répétés ne comptent pas');
	assert.equal(trouverTitre(t, 'absente'), null);
});

async function monter(t: { after: (f: () => void) => void }) {
	const env = {
		GIT_AUTHOR_NAME: 't',
		GIT_AUTHOR_EMAIL: 't@t',
		GIT_COMMITTER_NAME: 't',
		GIT_COMMITTER_EMAIL: 't@t'
	};
	Object.assign(process.env, env);
	const d = await mkdtemp(join(tmpdir(), 'jc-'));
	const racine = join(d, 'projets');
	const alpha = join(racine, 'alpha');
	const git = (dossier: string, ...args: string[]) =>
		execFileSync('git', ['-C', dossier, ...args], { stdio: 'pipe' }).toString();

	await mkdir(join(alpha, 'runbooks'), { recursive: true });
	await writeFile(
		join(alpha, 'runbooks', 'a.md'),
		'# A\n\n## Déployer\n\nPourquoi.\n\n```sh\n# 1. Pousser\ngit push\n```\n\n## Après\n\nRien.\n'
	);
	git(alpha, 'init', '-q', '-b', 'main');
	git(alpha, 'add', '.');
	git(alpha, 'commit', '-q', '-m', 'init');
	// Un worktree, une branche pas fusionnée : un runbook neuf, et une section de plus dans a.md.
	const arbre = join(alpha, '.claude', 'worktrees', 'neuf');
	git(alpha, 'worktree', 'add', '-q', '-b', 'feat/neuf', arbre);
	await writeFile(join(arbre, 'runbooks', 'b.md'), '## La clé\n\nLa changer.\n');
	await writeFile(join(arbre, 'runbooks', 'a.md'), '# A\n\n## Déployer\n\n## Nouvelle\n\nIci.\n');
	git(arbre, 'add', '.');
	git(arbre, 'commit', '-q', '-m', 'neuf');

	await writeFile(join(d, 'secret.md'), '## Clé\n\nnon\n');
	await symlink(join(d, 'secret.md'), join(alpha, 'runbooks', 'lien.md'));

	const suivi = join(d, 'suivi');
	await mkdir(suivi);
	await writeFile(
		join(suivi, 'projets.yaml'),
		`humains: [camille]\nracines:\n  - chemin: ${racine}\n    groupe: perso\n`
	);
	const depart = [
		'---',
		'projet: alpha',
		'etat: en-cours',
		'---',
		'',
		'# Alpha',
		'',
		'## En cours',
		'- [ ] Écrire @agent ^aaa1',
		'',
		'## Gestes de Camille',
		'- [ ] Déployer @camille !bloquant → runbooks/a.md#déployer ^bbb1',
		'- [ ] Changer la clé @camille → runbooks/b.md#la-clé ^bbb2',
		'- [ ] Lire la nouvelle @camille → runbooks/a.md#nouvelle ^bbb3',
		'- [ ] Au runbook entier @camille → runbooks/a.md ^bbb4',
		'- [ ] Ancre partie @camille → runbooks/a.md#absente ^bbb5',
		'- [ ] Perdue @camille → runbooks/z.md ^bbb6',
		'- [ ] Dehors @camille → ../../secret.md#clé ^bbb7',
		'- [ ] Dehors par un lien symbolique @camille → runbooks/lien.md#clé ^bbb8',
		'- [ ] Trancher @camille ^bbb9',
		'- [ ] Depuis le mauvais dossier @camille → ../alpha/runbooks/b.md#la-clé ^bbba',
		'- [ ] Depuis un autre mauvais dossier @camille → ../../../alpha/runbooks/a.md#déployer ^bbbc',
		'',
		'## Fait',
		'- [x] Vieille (24/11/2026, abc) @camille ^ccc1',
		''
	].join('\n');
	await writeFile(join(suivi, 'alpha.md'), depart);
	git(suivi, 'init', '-q', '-b', 'main');
	git(suivi, 'add', '.');
	git(suivi, 'commit', '-q', '-m', 'init');

	const claudeJson = join(d, 'claude.json');
	await writeFile(
		claudeJson,
		JSON.stringify({ projects: { [alpha]: { hasTrustDialogAccepted: true } } })
	);
	const config = configEssai(d, { claudeJson });
	const etat = new Etat(config);
	await etat.rafraichir();
	const serveur = creerServeur(etat, new Ecrivain(etat, { pousser: false }), 'le-jeton', '0.0.0');
	await new Promise<void>((ok) => serveur.listen(0, '127.0.0.1', ok));
	t.after(() => serveur.close());
	const base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
	const appeler = async <T>(methode: string, chemin: string, corps?: unknown) => {
		const r = await fetch(base + chemin, {
			method: methode,
			headers: { Authorization: 'Bearer le-jeton' },
			body: corps === undefined ? undefined : JSON.stringify(corps)
		});
		return { statut: r.status, corps: (await r.json()) as T };
	};
	const action = (id: string) => `/api/projets/alpha/suivi/actions/${id}`;
	const outil = async (name: string, args: unknown) => {
		const r = await fetch(`${base}/mcp`, {
			method: 'POST',
			body: JSON.stringify({
				jsonrpc: '2.0',
				id: 1,
				method: 'tools/call',
				params: { name, arguments: args }
			})
		});
		const j = (await r.json()) as { result: { content: { text: string }[] } };
		return j.result.content[0].text;
	};
	const lireSuivi = () => readFile(join(suivi, 'alpha.md'), 'utf8');
	const log = () => git(suivi, 'log', '--format=%s').trim().split('\n');
	return { base, depart, appeler, action, outil, lireSuivi, log, suivi };
}

test('la marche à suivre : la section du lien, dans le dossier ou dans un worktree', async (t) => {
	const { base, appeler, action } = await monter(t);
	const marche = async (id: string, suite = '') =>
		(await appeler<Marche>('GET', `${action(id)}/marche${suite}`)).corps;

	const a = await marche('bbb1');
	assert.equal(a.sorte, 'section');
	assert.equal(a.titre?.titre, 'Déployer');
	assert.equal(a.markdown, 'Pourquoi.\n\n```sh\n# 1. Pousser\ngit push\n```');
	assert.equal(a.source?.relatif, 'runbooks/a.md');
	assert.equal(a.source?.branche, null);
	assert.equal(a.source?.ouvrable, true);

	const b = await marche('bbb2');
	assert.equal(b.markdown, 'La changer.', 'un runbook qui n’existe que dans un worktree');
	assert.equal(b.source?.branche, 'feat/neuf');
	assert.equal(b.source?.relatif, 'runbooks/b.md', 'son chemin dans le worktree');
	assert.equal(b.source?.ouvrable, false, 'pas indexé : l’interface ne l’ouvre pas en entier');

	const c = await marche('bbb3');
	assert.equal(c.markdown, 'Ici.', 'une section qui n’existe que dans un worktree');

	const entier = await marche('bbb4');
	assert.equal(entier.sorte, 'runbook');
	assert.deepEqual(
		entier.sections.map((s) => s.ancre),
		['a', 'déployer', 'après']
	);
	assert.equal((await marche('bbb4', '?ancre=apr%C3%A8s')).markdown, 'Rien.', 'à l’essai');
	assert.equal((await marche('bbb5')).sorte, 'runbook', 'l’ancre n’y est plus');
	assert.equal((await marche('bbb6')).sorte, 'perdu');
	assert.equal((await marche('bbb9')).sorte, 'sans-lien');

	assert.equal((await marche('bbba')).source?.branche, 'feat/neuf');
	assert.equal((await marche('bbbc')).sorte, 'section', 'le dossier du projet, par son nom');

	assert.equal((await marche('bbb7')).sorte, 'perdu', 'hors des dossiers connus');
	assert.equal((await marche('bbb8')).sorte, 'perdu', 'un lien symbolique qui en sort');

	assert.equal((await fetch(`${base}${action('bbb1')}/marche`)).status, 401);
	assert.equal((await appeler('GET', `${action('zzzz')}/marche`)).statut, 404);
});

test('le tableau : les étapes, les gestes, les marches à suivre, les faites comptées', async (t) => {
	const { appeler } = await monter(t);
	const { corps } = await appeler<VoieTableau[]>('GET', '/api/tableau');
	assert.equal(corps.length, 1);
	const [voie] = corps;
	assert.deepEqual([voie.id, voie.groupe, voie.faites, voie.gestesFaits], ['alpha', 'perso', 1, 1]);
	const par = Object.fromEntries(voie.tickets.map((k) => [k.id, k]));
	assert.equal(par.aaa1.colonne, 'en-cours');
	assert.equal(par.aaa1.geste, false);
	assert.equal(par.bbb1.colonne, 'a-toi');
	assert.equal(par.bbb1.bloquant, true);
	assert.equal(par.ccc1.colonne, 'fait');
	assert.deepEqual(
		voie.tickets.filter((k) => k.marche).map((k) => k.id),
		['bbb1', 'bbb2', 'bbb3', 'bbba', 'bbbc']
	);
});

test('déplacer un ticket, l’annuler, et ne pas écraser ce qu’une session a changé', async (t) => {
	const { appeler, action, outil, lireSuivi, log, depart } = await monter(t);
	const deplacer = (id: string, vers: string, preuve?: string) =>
		appeler<{ annulation: string }>('POST', `${action(id)}/deplacer`, { vers, preuve });

	const r = await deplacer('bbb1', 'fait', 'MR !12');
	assert.equal(r.statut, 200);
	assert.match(
		await lireSuivi(),
		/## Fait\n- \[x\] Déployer @camille !bloquant → runbooks\/a\.md#déployer \(\d\d\/\d\d\/\d{4}, MR !12\) \^bbb1/
	);
	assert.equal(log()[0], 'docs(alpha): déplacer ^bbb1 dans « Fait »');

	const { annulation } = r.corps;
	assert.equal((await appeler('POST', `${action('bbb2')}/annuler`, { annulation })).statut, 400);
	assert.equal((await appeler('POST', `${action('bbb1')}/annuler`, { annulation })).statut, 200);
	assert.equal(await lireSuivi(), depart, 'le fichier d’avant, à l’octet près');
	assert.equal(
		(await appeler('POST', `${action('bbb1')}/annuler`, { annulation })).statut,
		400,
		'une seule fois'
	);

	const autre = await deplacer('bbb2', 'en-cours');
	await outil('cocher', { projet: 'alpha', id: 'bbb2', preuve: 'abc' });
	const refus = await appeler<{ erreur: string }>('POST', `${action('bbb2')}/annuler`, {
		annulation: autre.corps.annulation
	});
	assert.equal(refus.statut, 400);
	assert.match(refus.corps.erreur, /a changé depuis/);

	assert.equal((await deplacer('bbb2', 'ailleurs')).statut, 400);
	assert.equal((await deplacer('zzzz', 'fait')).statut, 400);
	assert.equal((await appeler('GET', `${action('bbb1')}/deplacer`)).statut, 405);
});

test('lier : depuis l’interface, et par une session qui apprend ce qui manque', async (t) => {
	const { appeler, action, outil, lireSuivi } = await monter(t);
	const lien = 'runbooks/a.md#après';
	assert.equal((await appeler('POST', `${action('bbb4')}/lien`, { lien })).statut, 200);
	assert.match(await lireSuivi(), /Au runbook entier @camille → runbooks\/a\.md#après \^bbb4/);
	assert.equal((await appeler('POST', `${action('bbb4')}/lien`, { lien: 'x y' })).statut, 400);

	const nu = await outil('ajouter', { projet: 'alpha', texte: 'Signer', qui: ['camille'] });
	assert.match(nu, /^Ajoutée : \^\w{4}\nCe geste n'a pas de marche à suivre \(pas de lien\)/);
	const bien = await outil('ajouter', {
		projet: 'alpha',
		texte: 'Signer',
		qui: ['camille'],
		lien: 'runbooks/a.md#déployer'
	});
	assert.match(bien, /^Ajoutée : \^\w{4}$/);
	assert.match(
		await outil('ajouter', { projet: 'alpha', texte: 'Coder', qui: ['agent'] }),
		/^Ajoutée : \^\w{4}$/
	);
	assert.match(
		await outil('lier', { projet: 'alpha', id: 'bbb9', lien: 'runbooks/a.md#nulle-part' }),
		/pas de section `#nulle-part`/
	);
	assert.match(
		await outil('lier', { projet: 'alpha', id: 'bbb9', lien: 'runbooks/b.md#la-clé' }),
		/La section se lit/
	);
});

test('faire écrire la marche à suivre : une consigne à elle, qui ne fait pas le geste', async (t) => {
	const { appeler } = await monter(t);
	type L = { nom: string; consigne: string };
	const lancement = '/api/projets/alpha/lancement';
	const r = await appeler<L>('GET', `${lancement}?action=bbb9&but=marche`);
	assert.equal(r.corps.nom, 'alpha · Marche à suivre : Trancher');
	assert.match(r.corps.consigne, /sans le faire : « Trancher » \(\^bbb9\)/);
	assert.match(r.corps.consigne, /`lier`, projet `alpha`, id `bbb9`/);
	assert.match((await appeler<L>('GET', `${lancement}?action=bbb9`)).corps.consigne, /Mène-la/);
	assert.equal((await appeler('GET', `${lancement}?but=marche`)).statut, 400);
});
