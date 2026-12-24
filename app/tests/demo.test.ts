import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lireSuivi } from '@jc/shared/suivi.ts';
import type {
	Lancement,
	Marche,
	NoteProjet,
	Projet,
	Reglages,
	ResumeProjet,
	SessionVive,
	VoieTableau
} from '@jc/shared/types.ts';
import { HubDemo, plier } from '../src/lib/demo/hub.ts';

async function lire<T>(h: HubDemo, chemin: string): Promise<T> {
	const r = await h.repondre(chemin);
	assert.equal(r.status, 200, `${chemin} : ${await r.clone().text()}`);
	return r.json() as Promise<T>;
}

async function poster<T>(h: HubDemo, chemin: string, corps: unknown): Promise<T> {
	const r = await h.repondre(chemin, { method: 'POST', body: JSON.stringify(corps) });
	assert.equal(r.status, 200, `${chemin} : ${await r.clone().text()}`);
	return r.json() as Promise<T>;
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('chaque route que l’interface lit répond', async () => {
	const h = new HubDemo();
	const { projets } = await lire<{ projets: ResumeProjet[] }>(h, '/api/projets');
	assert.ok(projets.length >= 10);
	assert.deepEqual(
		new Set(projets.map((p) => p.id)).size,
		projets.length,
		'des identifiants uniques'
	);
	const r = await lire<Reglages>(h, '/api/reglages');
	assert.equal(r.gestes, 'Gestes d’Alice');
	assert.equal(r.sessions, true);
	for (const c of ['sante', 'sessions', 'journal', 'orphelins', 'actions?bloquant=1']) {
		await lire(h, `/api/${c}`);
	}
	for (const { id } of projets) {
		const p = await lire<Projet>(h, `/api/projets/${id}`);
		for (const d of [...p.documents, ...p.souvenirs]) {
			const f = await h.repondre(`/api/fichier?chemin=${encodeURIComponent(d.chemin)}`);
			assert.equal(f.status, 200, d.chemin);
		}
	}
	assert.equal((await h.repondre('/api/rien')).status, 404);
	assert.equal((await h.repondre('/api/projets/rien')).status, 404);
	assert.equal((await h.repondre('/api/fichier?chemin=/etc/passwd')).status, 404);
});

test('les suivis inventés sont justes : identifiants uniques, dates écrites, liens qui mènent à leur section', async () => {
	const h = new HubDemo();
	const voies = await lire<VoieTableau[]>(h, '/api/tableau');
	let liees = 0;
	for (const v of voies) {
		const t = await (await h.repondre(`/api/projets/${v.id}/suivi`)).text();
		assert.doesNotMatch(t, /\{[+-]?\d+\}/, 'une date relative oubliée');
		const { cases } = lireSuivi(t);
		assert.ok(
			cases.every((c) => c.id),
			v.id
		);
		assert.equal(new Set(cases.map((c) => c.id)).size, cases.length, v.id);
		for (const c of cases) {
			if (!c.lien || /^https:/.test(c.lien)) continue;
			const m = await lire<Marche>(h, `/api/projets/${v.id}/suivi/actions/${c.id}/marche`);
			assert.equal(m.sorte, 'section', `${v.id} ^${c.id} → ${c.lien}`);
			liees++;
		}
	}
	assert.ok(liees >= 5);
});

test('ranger une fiche s’écrit, et s’annule', async () => {
	const h = new HubDemo();
	const suivi = async () => (await h.repondre('/api/projets/potager/suivi')).text();
	const avant = await suivi();
	const evenements: string[] = [];
	h.abonner((e) => evenements.push(e));
	const actions = '/api/projets/potager/suivi/actions';
	const { annulation } = await poster<{ annulation: string }>(h, `${actions}/p2a1/deplacer`, {
		vers: 'fait',
		preuve: '1.2.0'
	});
	assert.match(await suivi(), /- \[x\] Publier la 1\.2 .*1\.2\.0.*\^p2a1/);
	assert.deepEqual(evenements, ['deplacement']);
	await poster(h, `${actions}/p2a1/annuler`, { annulation });
	assert.equal(await suivi(), avant);
	const r = await h.repondre(`${actions}/p2a1/annuler`, {
		method: 'POST',
		body: JSON.stringify({ annulation: 'rien' })
	});
	assert.equal(r.status, 400);
});

test('la première fiche d’un projet sans suivi le crée', async () => {
	const h = new HubDemo();
	const url = '/api/projets/recettes-du-serveur/suivi';
	assert.equal((await h.repondre(url)).status, 404);
	const { id } = await poster<{ id: string }>(h, `${url}/actions`, {
		texte: 'Écrire le départ à zéro',
		section: 'Gestes d’Alice',
		qui: ['alice']
	});
	const voies = await lire<VoieTableau[]>(h, '/api/tableau');
	const t = voies.find((v) => v.id === 'recettes-du-serveur')?.tickets.find((x) => x.id === id);
	assert.equal(t?.colonne, 'a-toi');
});

test('une session lancée travaille, range sa fiche dans « À vérifier », puis t’attend', async () => {
	const h = new HubDemo({ rythme: 5 });
	const fiche = 'action=g4w1&but=mener';
	const prep = await lire<Lancement>(h, `/api/projets/carnet-velo/lancement?${fiche}`);
	assert.match(prep.consigne, /\^g4w1/);
	const { jobId } = await poster<{ jobId: string }>(h, '/api/sessions', {
		projet: 'carnet-velo',
		action: 'g4w1',
		but: 'mener',
		mode: 'auto',
		consigne: prep.consigne
	});
	const sienne = async () =>
		(await lire<SessionVive[]>(h, '/api/sessions')).find((s) => s.jobId === jobId);
	assert.equal((await sienne())?.statut, 'busy');
	await pause(60);
	assert.equal((await sienne())?.statut, 'idle');
	const voies = await lire<VoieTableau[]>(h, '/api/tableau');
	const v = voies.find((x) => x.id === 'carnet-velo')!;
	assert.equal(v.tickets.find((t) => t.id === 'g4w1')?.colonne, 'a-verifier');
	const journal = await lire<NoteProjet[]>(h, '/api/journal');
	assert.ok(journal.some((n) => n.projet === 'carnet-velo' && /tests verts/.test(n.texte)));

	const ecran: string[] = [];
	const liaison = h.attacher(jobId, (t) => ecran.push(t))!;
	liaison.envoyer('merci\r');
	assert.equal((await sienne())?.statut, 'busy');
	await pause(20);
	assert.match(ecran.join(''), /merci[\s\S]*s’arrête là/);
	liaison.fermer();
	await poster(h, `/api/sessions/${jobId}/arreter`, {});
	assert.equal(await sienne(), undefined);
	assert.equal(
		h.attacher(jobId, () => {}),
		null
	);
});

test('une session écrit la marche à suivre d’un geste, et y lie la fiche', async () => {
	const h = new HubDemo({ rythme: 5 });
	const base = '/api/projets/serveur-maison/suivi/actions/j8h4/marche';
	assert.equal((await lire<Marche>(h, base)).sorte, 'sans-lien');
	await poster(h, '/api/sessions', { projet: 'serveur-maison', action: 'j8h4', but: 'marche' });
	await pause(40);
	const m = await lire<Marche>(h, base);
	assert.equal(m.sorte, 'section');
	assert.match(m.markdown ?? '', /# 1\. /);
});

test('une session écrit le premier suivi d’un projet, d’après ses documents et ses branches', async () => {
	const h = new HubDemo({ rythme: 5 });
	const prep = await lire<Lancement>(h, '/api/projets/recettes-du-serveur/lancement?but=amorcer');
	assert.match(prep.consigne, /ecrire_suivi[\s\S]*« Gestes d’Alice »[\s\S]*@alice/);
	await poster(h, '/api/sessions', { projet: 'recettes-du-serveur', but: 'amorcer' });
	assert.equal((await h.repondre('/api/projets/recettes-du-serveur/suivi')).status, 404);
	await pause(40);
	const voies = await lire<VoieTableau[]>(h, '/api/tableau');
	const v = voies.find((x) => x.id === 'recettes-du-serveur');
	assert.deepEqual(
		v?.tickets.map((t) => t.colonne),
		['en-cours', 'ensuite', 'ensuite']
	);
});

test('le terminal de la démonstration coupe entre les mots', () => {
	assert.equal(plier('un deux trois', 80), 'un deux trois');
	assert.equal(plier('un deux trois', 8), 'un deux \r\n  trois');
	// Les couleurs ne comptent pas, un mot trop long reste entier.
	assert.equal(plier('\x1b[1m❯\x1b[0m interminable', 6), '\x1b[1m❯\x1b[0m \r\n  interminable');
	assert.equal(plier('a\r\nb', 3), 'a\r\nb');
});

test('une session demande une permission : la réponse la remet au travail ; l’agent se choisit', async () => {
	const h = new HubDemo({ rythme: 1 });
	const demande = (await lire<SessionVive[]>(h, '/api/sessions')).find((s) => s.permission)!;
	assert.equal(demande.agent, 'opencode');
	assert.equal(demande.etatAgent, 'blocked');
	await poster(h, `/api/sessions/${demande.jobId}/permission`, { id: 'per_1', accorder: true });
	const relire = async () =>
		(await lire<SessionVive[]>(h, '/api/sessions')).find((s) => s.jobId === demande.jobId)!;
	assert.deepEqual([(await relire()).statut, (await relire()).permission], ['busy', null]);
	await pause(20);
	assert.equal((await relire()).statut, 'idle');

	const p = await lire<Lancement>(h, '/api/projets/potager/lancement?agent=opencode');
	assert.deepEqual([p.agent, p.mode], ['opencode', 'ask']);
	const corps = { projet: 'potager', agent: 'opencode', modele: 'ollama/gemma' };
	const { jobId } = await poster<{ jobId: string }>(h, '/api/sessions', corps);
	assert.match(jobId, /^ses_/);
	const suivi = await (await h.repondre('/api/projets/potager/suivi')).text();
	assert.match(suivi, /lancée \(OpenCode, modèle ollama\/gemma, mode ask\)/);
});
