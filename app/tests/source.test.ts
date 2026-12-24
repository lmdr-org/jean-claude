import { test } from 'node:test';
import assert from 'node:assert/strict';
import { humain } from '@jc/shared/humain.ts';
import { lireSource, marquer, teinteSection, type Morceau } from '../src/lib/source.ts';

const CAMILLE = humain({ humains: ['camille'] });

const SUIVI = `---
etat: en-cours
resume: Le plugin Tauri qui relie une application à capteur.
projet: tauri-plugin-capteur
---

# tauri-plugin-capteur

## En cours
- [ ] Publier la 0.11.0 : \`transcript\` et \`marks\` → README.md ^rrca

## Gestes de Camille
- [ ] Tagger \`v0.11.0\` et pousser @camille !bloquant → ~/.claude/x/capteur.md ^fafu
- [~] Essayer sur l'appareil @agent ~feat/marks ^k3f9

## Fait
- [x] Voix et tableaux !bloquant (11/10/2026, \`6cf485e\`) ^ou5v

## Journal
- 25/11/2026 : Publié la \`0.10.0\`

| clé | valeur |
| --- | --- |
| a | \`b|c\` |

\`\`\`sh
echo "@camille !bloquant"
\`\`\`

> Une citation @camille`.split('\n');

const lu = lireSource(SUIVI, CAMILLE);
const genres = (ms: Morceau[]) => ms.filter((x) => x.genre !== 'texte').map((x) => x.genre);
const ligne = (debut: string) => lu[SUIVI.findIndex((l) => l.startsWith(debut))];

test('rien ne se perd : les morceaux redonnent chaque ligne telle qu’écrite', () => {
	lu.forEach((l, i) => assert.equal(l.morceaux.map((x) => x.texte).join(''), SUIVI[i]));
});

test('l’en-tête : les clés et l’état du projet', () => {
	assert.deepEqual(
		lu.slice(0, 5).map((l) => l.sorte),
		['entete', 'entete', 'entete', 'entete', 'entete']
	);
	assert.deepEqual(genres(lu[1].morceaux), ['cle', 'signe', 'etat']);
	assert.equal(lu[1].morceaux.at(-1)?.texte, 'en-cours');
	assert.deepEqual(genres(lu[2].morceaux), ['cle', 'signe']);
	assert.equal(lu[5].sorte, 'texte');
});

test('les sections prennent l’encre de ce dont elles parlent', () => {
	assert.equal(ligne('# tauri').teinte, undefined);
	assert.equal(ligne('## En cours').teinte, 'vert');
	assert.equal(ligne('## Gestes').teinte, 'orange');
	assert.equal(ligne('## Fait').teinte, 'vert');
	assert.equal(ligne('## Journal').teinte, 'violet');
	assert.equal(ligne('## Gestes').niveau, 2);
	assert.equal(teinteSection('Ensuite', CAMILLE), undefined);
	assert.equal(teinteSection('Ce qui bloque', CAMILLE), 'rouge');
	assert.equal(teinteSection('Gestes de Camille — déploiement', CAMILLE), 'orange');
});

test('les cases et leurs marques', () => {
	const ouverte = ligne('- [ ] Publier');
	assert.equal(ouverte.sorte, 'case');
	assert.deepEqual(genres(ouverte.morceaux), ['signe', 'tampon', 'code', 'code', 'lien', 'id']);

	const geste = ligne('- [ ] Tagger');
	assert.equal(geste.bloquant, true);
	assert.deepEqual(genres(geste.morceaux), [
		'signe',
		'tampon',
		'code',
		'humain',
		'bloquant',
		'lien',
		'id'
	]);
	assert.equal(geste.morceaux.find((x) => x.genre === 'lien')?.texte, '→ ~/.claude/x/capteur.md');
	assert.equal(geste.morceaux.find((x) => x.genre === 'id')?.texte, '^fafu');

	const avoir = ligne('- [~]');
	assert.equal(avoir.sorte, 'case');
	assert.deepEqual(genres(avoir.morceaux), [
		'signe',
		'tampon',
		'verifier',
		'tampon',
		'qui',
		'branche',
		'id'
	]);

	const faite = ligne('- [x]');
	assert.equal(faite.sorte, 'faite');
	assert.equal(faite.bloquant, false);
});

test('le journal, les tableaux, le code et les citations', () => {
	const note = ligne('- 25/11/2026');
	assert.equal(note.sorte, 'journal');
	assert.deepEqual(genres(note.morceaux), ['signe', 'date', 'signe', 'code']);

	assert.equal(ligne('| clé').entete, true);
	assert.deepEqual(genres(ligne('| --- ').morceaux), ['signe']);
	assert.equal(ligne('| a').entete, false);

	const code = ligne('echo');
	assert.equal(code.sorte, 'code');
	assert.deepEqual(genres(code.morceaux), []);
	assert.equal(ligne('```sh').sorte, 'cloture');

	const citation = ligne('> Une');
	assert.equal(citation.sorte, 'citation');
	assert.deepEqual(genres(citation.morceaux), ['signe', 'humain']);
});

test('les marques ne comptent ni dans le code, ni collées à un mot', () => {
	assert.deepEqual(genres(marquer('écrire `@camille !bloquant` à quelqu.un@exemple.fr', CAMILLE)), [
		'code'
	]);
	assert.deepEqual(genres(marquer('Attention ! ~/documents 2^10 près', CAMILLE)), []);
	assert.deepEqual(genres(marquer('!bloquant en tête @Camille', CAMILLE)), ['bloquant', 'humain']);
});

test('les gestes de quelqu’un d’autre prennent la même encre', () => {
	const alice = humain({ humains: ['alice'] });
	assert.equal(teinteSection('Gestes d’Alice', alice), 'orange');
	assert.equal(teinteSection('Gestes de Camille', alice), undefined);
	assert.equal(teinteSection('À la main', humain({ nom: 'Zoé', gestes: 'À la main' })), 'orange');
	assert.deepEqual(genres(marquer('Signer @alice @camille', alice)), ['humain', 'qui']);
});

test('un suivi en anglais se colore comme un suivi en français', () => {
	const ann = humain({ humains: ['ann'], langue: 'en' });
	const [, statut, , enCours, bloquante, , pourAnn, , journal, note] = lireSource(
		[
			'---',
			'status: paused',
			'---',
			'## In progress',
			'- [ ] Sign !blocking @ann ^k3f9',
			'',
			'## For Ann',
			'',
			'## Log',
			'- 2026-11-24: signed'
		],
		ann
	);
	assert.deepEqual(genres(statut.morceaux), ['cle', 'signe', 'etat']);
	assert.equal(enCours.teinte, 'vert');
	assert.equal(bloquante.bloquant, true);
	assert.equal(pourAnn.teinte, 'orange');
	assert.equal(teinteSection('For Ann — launch', ann), 'orange');
	assert.equal(journal.teinte, 'violet');
	assert.deepEqual(genres(note.morceaux).slice(0, 2), ['signe', 'date']);
});
