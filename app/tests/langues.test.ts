import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import type { Marche, Projet, ResumeProjet, VoieTableau } from '@jc/shared/types.ts';
import { HubDemo } from '../src/lib/demo/hub.ts';
import { textesDe } from '../src/lib/demo/textes.ts';
import { en } from '../src/lib/i18n/en.ts';
import { fr } from '../src/lib/i18n/fr.ts';
import * as i18n from '../src/lib/i18n/index.ts';
import { etape } from '../src/lib/tableau.ts';
import {
	age,
	dateCourte,
	dateHeure,
	heure,
	ilya,
	jourCourt,
	libelleEtat
} from '../src/lib/temps.ts';

after(() => i18n.parler('fr'));

/** Toutes les phrases d'un dictionnaire, ses fonctions appelées avec des valeurs d'essai. */
function phrases(x: unknown, chemin = ''): [string, string][] {
	if (typeof x === 'string') return [[chemin, x]];
	if (typeof x === 'function') {
		// Un nombre, ou un nom : `'3'` vaut pour les deux.
		return ['1', '3'].map((v) => [chemin, String(x(...Array(x.length).fill(v)))]);
	}
	if (!x || typeof x !== 'object' || x instanceof RegExp) return [];
	return Object.entries(x).flatMap(([k, v]) => phrases(v, `${chemin}.${k}`));
}

/** Ce qui trahit du français resté dans l'anglais. */
const FRANCAIS = /[éèàêçôû«»]|\b(le|la|les|des|une|dans|sur|pas|est)\b/i;
const ADMIS = ['.langue.autre'];

test('l’anglais dit tout, et ne dit rien en français', () => {
	const tout = [...phrases(en), ...phrases(textesDe('en'), 'demo')];
	assert.ok(tout.length > 200);
	const restes = tout.filter(([c, t]) => !ADMIS.includes(c) && FRANCAIS.test(t));
	assert.deepEqual(restes, []);
	const vides = [...tout, ...phrases(fr)].filter(([, t]) => !t.trim());
	assert.deepEqual(vides, []);
});

test('les dates et les âges, en anglais', () => {
	i18n.parler('en');
	const maintenant = Date.UTC(2026, 10, 24, 12);
	assert.equal(ilya(maintenant - 1000, maintenant), 'just now');
	assert.equal(ilya(maintenant - 3 * 3600_000, maintenant), '3h ago');
	assert.equal(age(maintenant - 3 * 24 * 3600_000, maintenant), '3d');
	assert.equal(ilya(maintenant - 24 * 3600_000, maintenant), 'yesterday');
	assert.equal(dateCourte('2026-11-23'), '2026-11-23');
	const cetteAnnee = new Date(2026, 11, 1);
	// Un mois en lettres : 11/12 ne se lit pas pareil des deux côtés de l'Atlantique.
	assert.match(jourCourt('2026-11-24', cetteAnnee), /Nov/);
	assert.match(jourCourt('24/11/2025', cetteAnnee), /Nov.*2025/, 'un suivi français se lit aussi');
	assert.match(dateHeure(maintenant), /Nov 24|24 Nov/);
	assert.doesNotMatch(heure(maintenant, maintenant), /Nov/);
	assert.equal(libelleEtat('en-pause'), 'paused');
	assert.equal(etape('a-toi').titre, 'Yours');
	i18n.parler('fr');
	assert.equal(etape('a-toi').titre, 'À toi');
	assert.equal(jourCourt('2026-11-24', cetteAnnee), '24/11', 'un suivi anglais se lit aussi');
});

test('la langue : le choix, puis celle des suivis, puis celle du navigateur', (t) => {
	const stock = new Map<string, string>();
	const avant = Object.getOwnPropertyDescriptor(globalThis, 'navigator')!;
	const naviguer = (languages: string[]) =>
		Object.defineProperty(globalThis, 'navigator', { value: { languages }, configurable: true });
	Object.assign(globalThis, {
		localStorage: {
			getItem: (k: string) => stock.get(k) ?? null,
			setItem: (k: string, v: string) => void stock.set(k, v)
		}
	});
	t.after(() => {
		Object.defineProperty(globalThis, 'navigator', avant);
		delete (globalThis as { localStorage?: unknown }).localStorage;
	});
	const lue = (navigateur: string[], suivi: 'fr' | 'en' | null) => {
		naviguer(navigateur);
		i18n.choisirLangue(suivi);
		return i18n.langue;
	};
	assert.equal(lue(['de-DE', 'fr-CA', 'en'], null), 'fr', 'la première qu’on parle');
	assert.equal(lue(['de-DE'], null), 'en', 'aucune : l’anglais');
	assert.equal(lue(['en-GB'], 'fr'), 'fr', 'des suivis en français : l’interface aussi');
	assert.equal(lue(['en-GB'], null), 'fr', 'et la page d’erreur s’en souvient');
	stock.set('jc.langue', 'en');
	assert.equal(lue(['en-GB'], 'fr'), 'en', 'un choix passe avant tout');
	assert.equal(i18n.locale, 'en-GB');
	assert.equal(i18n.m, en);
});

test('la démonstration en anglais : les mêmes fiches, aux mêmes étapes, sans un mot de français', async () => {
	const [hub, hubFr] = [new HubDemo({ langue: 'en' }), new HubDemo()];
	const lire = async <T>(h: HubDemo, chemin: string) =>
		(await h.repondre(chemin)).json() as Promise<T>;
	const texte = async (h: HubDemo, chemin: string) => (await h.repondre(chemin)).text();

	const cartes = async (h: HubDemo) =>
		(await lire<VoieTableau[]>(h, '/api/tableau')).map((v) =>
			v.tickets.map((x) => [x.id, x.colonne, x.bloquant, x.marche].join(' ')).sort()
		);
	assert.deepEqual(await cartes(hub), await cartes(hubFr));

	const { projets } = await lire<{ projets: ResumeProjet[] }>(hub, '/api/projets');
	for (const { id, aUnSuivi } of projets) {
		const p = await lire<Projet>(hub, `/api/projets/${id}`);
		assert.doesNotMatch(JSON.stringify(p), FRANCAIS, id);
		if (!aUnSuivi) continue;
		const source = await texte(hub, `/api/projets/${id}/suivi`);
		assert.match(source, /^---\nproject: /);
		assert.doesNotMatch(source, FRANCAIS, id);
		for (const c of p.suivi!.cases.filter((x) => x.lien)) {
			const m = await lire<Marche>(hub, `/api/projets/${id}/suivi/actions/${c.id}/marche`);
			assert.ok(['section', 'url'].includes(m.sorte), `${id} ^${c.id} : ${m.sorte}`);
			assert.doesNotMatch(m.markdown ?? '', FRANCAIS, `${id} ^${c.id}`);
		}
	}
	for (const chemin of ['/api/sessions', '/api/journal', '/api/orphelins', '/api/reglages']) {
		assert.doesNotMatch(await texte(hub, chemin), FRANCAIS, chemin);
	}
	const refus = await hub.repondre('/api/projets/nowhere');
	assert.deepEqual(await refus.json(), { erreur: 'unknown project' });
});
