import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	ajouterAction,
	assurerIds,
	cocherAction,
	deplacerAction,
	ErreurSuivi,
	lierAction,
	ligneAction,
	modifierEntete,
	noter,
	nouveauSuivi,
	nouvelId,
	placeAction,
	remettreAction,
	retirerAction,
	sansPreuve,
	verifierSuivi
} from '../src/ecriture.ts';
import { humain } from '../src/humain.ts';
import { lireEntete, lireSuivi } from '../src/suivi.ts';

/** Le registre de Camille, tel qu'il est écrit : `humains: [camille]`, sans `nom` ni `gestes`. */
const CAMILLE = humain({ humains: ['camille'] });

/** Un générateur déterministe : les identifiants des tests ne changent pas. */
function graine(n = 1) {
	let x = n;
	return () => {
		x = (x * 16807) % 2147483647;
		return (x - 1) / 2147483646;
	};
}

const BASE = `---
projet: verger
etat: en-cours
---

# Verger

Un paragraphe écrit à la main.

## En cours
- [ ] Brancher l'image ^aaa1

### Un sous-titre gardé
- [ ] Sous le sous-titre ^aaa2

## Gestes de Camille
- [ ] Fusionner @camille ^aaa3

## Fait
- [x] Les trajets (22/11/2026, \`04e7f73\`) ^aaa4
`;

test('une ligne d’action et ses marques', () => {
	assert.equal(
		ligneAction(
			{
				texte: ' Créer le dépôt\n GitLab ',
				qui: ['Camille'],
				drapeaux: ['bloquant'],
				branche: 'feat/x',
				lien: 'runbooks/verger.md'
			},
			'k3f9'
		),
		'- [ ] Créer le dépôt GitLab @camille !bloquant ~feat/x → runbooks/verger.md ^k3f9'
	);
	assert.throws(() => ligneAction({ texte: '  ' }, 'k3f9'), ErreurSuivi);
});

test('un identifiant neuf : une lettre puis trois signes, jamais pris', () => {
	const pris = new Set<string>();
	const alea = graine();
	for (let i = 0; i < 200; i++) {
		const id = nouvelId(pris, alea);
		assert.match(id, /^[a-z][a-z0-9]{3}$/);
		assert.ok(!pris.has(id));
		pris.add(id);
	}
});

test('ajouter en fin de section, sans toucher au reste', () => {
	const { texte, id } = ajouterAction(
		BASE,
		{ texte: 'Écrire les tests', section: 'en cours' },
		CAMILLE,
		graine()
	);
	const lignes = texte.split('\n');
	// À la fin de la section, après le sous-titre qui en fait partie.
	assert.equal(
		lignes[lignes.indexOf('- [ ] Sous le sous-titre ^aaa2') + 1],
		`- [ ] Écrire les tests ^${id}`
	);
	assert.ok(texte.includes('Un paragraphe écrit à la main.'));
	assert.equal(lireSuivi(texte).cases.length, 5);
});

test('ajouter dans une section absente la crée à sa place', () => {
	const { texte, id } = ajouterAction(
		BASE,
		{ texte: 'Plus tard', section: 'Ensuite' },
		CAMILLE,
		graine()
	);
	const titres = texte.split('\n').filter((l) => l.startsWith('## '));
	assert.deepEqual(titres, ['## En cours', '## Gestes de Camille', '## Ensuite', '## Fait']);
	const c = lireSuivi(texte).cases.find((x) => x.id === id)!;
	assert.equal(c.section, 'Ensuite');
});

test('cocher : l’action descend en tête de Fait, datée, avec sa preuve', () => {
	const texte = cocherAction(BASE, 'aaa1', 'fait', CAMILLE, 'commit `9f2c1a0`', '24/11/2026');
	const s = lireSuivi(texte);
	const c = s.cases.find((x) => x.id === 'aaa1')!;
	assert.equal(c.etat, 'fait');
	assert.equal(c.section, 'Fait');
	assert.equal(c.texte, "Brancher l'image (24/11/2026, commit `9f2c1a0`)");
	const fait = texte
		.split('\n')
		.slice(texte.split('\n').indexOf('## Fait') + 1, -1)
		.filter(Boolean);
	assert.equal(fait[0], "- [x] Brancher l'image (24/11/2026, commit `9f2c1a0`) ^aaa1");
});

test('pas vu marcher : reste en place, marqué ~', () => {
	const texte = cocherAction(BASE, 'aaa3', 'a-verifier', CAMILLE, null, '24/11/2026');
	const c = lireSuivi(texte).cases.find((x) => x.id === 'aaa3')!;
	assert.equal(c.etat, 'a-verifier');
	assert.equal(c.section, 'Gestes de Camille');
	assert.ok(texte.includes('- [~] Fusionner @camille (24/11/2026) ^aaa3'));
});

test('décocher une action faite la remonte dans En cours', () => {
	const texte = cocherAction(BASE, 'aaa4', 'ouvert', CAMILLE);
	const c = lireSuivi(texte).cases.find((x) => x.id === 'aaa4')!;
	assert.equal(c.etat, 'ouvert');
	assert.equal(c.section, 'Un sous-titre gardé', 'en fin de la section En cours');
	assert.equal(c.texte, 'Les trajets', 'la preuve du « fait » ne tient plus');
});

test('rouvrir un geste fait le rend à Camille, pas à une session', () => {
	const faite = cocherAction(
		BASE,
		'aaa3',
		'fait',
		CAMILLE,
		'main abc (pipeline 12 vert)',
		'24/11/2026'
	);
	const c = lireSuivi(cocherAction(faite, 'aaa3', 'ouvert', CAMILLE)).cases.find(
		(x) => x.id === 'aaa3'
	)!;
	assert.equal(c.section, 'Gestes de Camille');
	assert.equal(c.texte, 'Fusionner');
});

test('la preuve retirée : la dernière mention datée seulement, parenthèses imbriquées comprises', () => {
	assert.equal(sansPreuve('A (24/11/2026)'), 'A');
	assert.equal(sansPreuve('A (24/11/2026, `x` (vu (bien)))'), 'A');
	assert.equal(sansPreuve('A (23/11/2026, x) (24/11/2026, y)'), 'A (23/11/2026, x)');
	assert.equal(sansPreuve('A (17/11), pas fusionnée'), 'A (17/11), pas fusionnée');
	assert.equal(sansPreuve('Lire la doc (en anglais)'), 'Lire la doc (en anglais)');
	assert.equal(sansPreuve('Une parenthèse seule )'), 'Une parenthèse seule )');
});

const trouver = (texte: string, id: string) => lireSuivi(texte).cases.find((x) => x.id === id)!;

test('déplacer : en tête de la section visée, créée à sa place au besoin', () => {
	const t = deplacerAction(BASE, 'aaa2', 'en-cours', CAMILLE);
	assert.equal(trouver(t, 'aaa2').section, 'En cours', 'sorti du sous-titre');
	assert.ok(
		t.includes("## En cours\n- [ ] Sous le sous-titre ^aaa2\n- [ ] Brancher l'image ^aaa1")
	);

	const e = deplacerAction(BASE, 'aaa1', 'ensuite', CAMILLE);
	assert.equal(trouver(e, 'aaa1').rubrique, 'Ensuite');
	const titres = e.split('\n').filter((l) => l.startsWith('## '));
	assert.deepEqual(titres, ['## En cours', '## Gestes de Camille', '## Ensuite', '## Fait']);
	assert.ok(e.includes('Un paragraphe écrit à la main.'));
});

test('déplacer vers « À toi » confie l’action, et un geste rangé ailleurs en reste un', () => {
	const agent = BASE.replace("Brancher l'image ^aaa1", 'Brancher `@agent` @agent ~feat/x ^aaa1');
	const t = deplacerAction(agent, 'aaa1', 'a-toi', CAMILLE);
	assert.ok(t.includes('- [ ] Brancher `@agent` @camille ~feat/x ^aaa1'));
	assert.equal(trouver(t, 'aaa1').section, 'Gestes de Camille');
	assert.ok(
		deplacerAction(BASE, 'aaa1', 'a-toi', CAMILLE).includes("Brancher l'image @camille ^aaa1")
	);

	// Sans `@camille`, c'est sa section qui en fait un geste : la marque s'écrit avant d'en sortir.
	const parSection = BASE.replace('Fusionner @camille', 'Fusionner');
	assert.deepEqual(trouver(deplacerAction(parSection, 'aaa3', 'en-cours', CAMILLE), 'aaa3').qui, [
		'camille'
	]);
});

test('déplacer une action faite la rouvre sans sa preuve ; vers « Fait », elle la prend', () => {
	const t = deplacerAction(BASE, 'aaa4', 'ensuite', CAMILLE);
	assert.equal(trouver(t, 'aaa4').etat, 'ouvert');
	assert.equal(trouver(t, 'aaa4').texte, 'Les trajets');
	const f = deplacerAction(BASE, 'aaa3', 'fait', CAMILLE, 'MR !12', '24/11/2026');
	assert.equal(trouver(f, 'aaa3').texte, 'Fusionner (24/11/2026, MR !12)');
	assert.equal(trouver(f, 'aaa3').section, 'Fait');
	assert.equal(
		trouver(deplacerAction(BASE, 'aaa3', 'a-verifier', CAMILLE), 'aaa3').etat,
		'a-verifier'
	);
});

test('annuler un déplacement rend le fichier tel qu’il était, même s’il a bougé autour', () => {
	for (const id of ['aaa1', 'aaa2', 'aaa3', 'aaa4']) {
		const place = placeAction(BASE, id);
		for (const vers of ['ensuite', 'en-cours', 'a-toi', 'a-verifier', 'fait'] as const) {
			const t = remettreAction(
				deplacerAction(BASE, id, vers, CAMILLE, 'preuve'),
				id,
				place,
				CAMILLE
			);
			// Une section créée au passage reste, vide : tout le reste est identique.
			const sansEnsuite = (x: string) => x.replace('\n## Ensuite\n', '').replace(/\n+/g, '\n');
			assert.equal(sansEnsuite(t), sansEnsuite(BASE), `${id} → ${vers}`);
		}
	}
	const place = placeAction(BASE, 'aaa3');
	const autour = ajouterAction(
		deplacerAction(BASE, 'aaa3', 'fait', CAMILLE),
		{ texte: 'Arrivée entre-temps', section: 'Gestes de Camille' },
		CAMILLE,
		graine()
	).texte;
	const t = remettreAction(autour, 'aaa3', place, CAMILLE);
	assert.ok(t.includes('- [ ] Fusionner @camille ^aaa3\n- [ ] Arrivée entre-temps'));
});

test('le lien d’une action : posé, remplacé, retiré, refusé s’il ne se relit pas', () => {
	const pose = lierAction(BASE, 'aaa3', 'runbooks/x.md#les-gestes');
	assert.ok(pose.includes('- [ ] Fusionner @camille → runbooks/x.md#les-gestes ^aaa3'));
	const change = lierAction(pose, 'aaa3', '~/documents/y.md');
	assert.ok(change.includes('- [ ] Fusionner @camille → ~/documents/y.md ^aaa3'));
	assert.ok(lierAction(change, 'aaa3', null).includes('- [ ] Fusionner @camille ^aaa3'));
	assert.throws(() => lierAction(BASE, 'aaa3', 'un fichier.txt'), /lien illisible/);
	// Un lien écrit dans du code n'en est pas un.
	const code = BASE.replace('Fusionner @camille', 'Lire `→ a.md` @camille');
	assert.ok(lierAction(code, 'aaa3', 'b.md').includes('Lire `→ a.md` @camille → b.md ^aaa3'));
});

test('une action inconnue est une erreur', () => {
	assert.throws(() => cocherAction(BASE, 'zzzz', 'fait', CAMILLE), /aucune action \^zzzz/);
	assert.throws(() => retirerAction(BASE, 'zzzz'), ErreurSuivi);
});

test('retirer', () => {
	const texte = retirerAction(BASE, 'aaa3');
	assert.ok(!texte.includes('aaa3'));
	assert.equal(lireSuivi(texte).cases.length, 3);
});

test('le journal : la note la plus récente en tête, en dernière section', () => {
	let texte = noter(BASE, 'Première séance', CAMILLE, '23/11/2026');
	texte = noter(texte, 'Deuxième\nséance', CAMILLE, '24/11/2026');
	const lignes = texte.trimEnd().split('\n');
	const i = lignes.indexOf('## Journal');
	assert.deepEqual(lignes.slice(i + 1, i + 3), [
		'- 24/11/2026 : Deuxième séance',
		'- 23/11/2026 : Première séance'
	]);
	assert.equal(lignes.filter((l) => l.startsWith('## ')).at(-1), '## Journal');
	assert.equal(lireSuivi(texte).cases.length, 4, 'une note n’est pas une case');
});

test('l’en-tête : changer, ajouter, retirer, créer', () => {
	let texte = modifierEntete(BASE, {
		etat: 'en-pause',
		resume: 'La carte: et le carnet',
		projet: undefined
	});
	const { meta } = lireEntete(texte);
	assert.equal(meta.etat, 'en-pause');
	assert.equal(meta.resume, 'La carte: et le carnet');
	assert.equal(meta.projet, 'verger');
	texte = modifierEntete(texte, { resume: null });
	assert.equal(lireEntete(texte).meta.resume, undefined);
	const neuf = modifierEntete('# Sans en-tête\n', { projet: 'x' });
	assert.equal(lireEntete(neuf).meta.projet, 'x');
	assert.ok(neuf.includes('# Sans en-tête'));
});

test('poser les identifiants manquants, hors du code', () => {
	const texte = '## En cours\n- [ ] sans id\n- [ ] avec ^abcd\n```\n- [ ] dans le code\n```\n';
	const r = assurerIds(texte, graine());
	assert.equal(r.ajoutes, 1);
	const cases = lireSuivi(r.texte).cases;
	assert.ok(cases.every((c) => c.id));
	assert.ok(r.texte.includes('- [ ] dans le code\n'));
	assert.equal(assurerIds(r.texte).ajoutes, 0);
});

test('un suivi neuf, et ce qu’on vérifie avant d’écrire', () => {
	const t = nouveauSuivi(
		{ projet: 'jean-claude', nom: 'Jean-Claude', resume: 'Le suivi des projets' },
		CAMILLE
	);
	assert.deepEqual(lireEntete(t).meta, {
		projet: 'jean-claude',
		etat: 'en-cours',
		resume: 'Le suivi des projets'
	});
	verifierSuivi(t, 'jean-claude');
	assert.throws(() => verifierSuivi(t, 'autre'), /projet: autre/);
	assert.throws(
		() => verifierSuivi(modifierEntete(t, { etat: 'fini' }), 'jean-claude'),
		/état inconnu/
	);
	assert.throws(
		() => verifierSuivi(t + '- [ ] a ^abcd\n- [ ] b ^abcd\n', 'jean-claude'),
		/en double/
	);
});
