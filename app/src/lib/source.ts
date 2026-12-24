import { de, type Humain } from '@jc/shared/humain.ts';
import { DATE, drapeauDe, etatDe, ETATS_PROJET, rubriqueDe } from '@jc/shared/rubriques.ts';
import { MARQUES } from '@jc/shared/suivi.ts';
import type { Teinte } from './Para.svelte';

/**
 * La source d'un Markdown, lue ligne à ligne pour être colorée comme l'accueil : les sections aux
 * encres de leur rubrique, les marques du suivi (`!bloquant`, `@qui`, `~branche`, `→ lien`,
 * `^id`) en jetons, les tampons `[ ]` `[x]` `[~]`, l'état d'un projet. Rien n'est retiré : les
 * morceaux d'une ligne, mis bout à bout, redonnent la ligne telle qu'écrite.
 */

/** Ce que dit un morceau de ligne ; la vue en tire sa classe. */
export type Genre =
	/** La ponctuation du Markdown : `##`, `-`, `>`, `|`, `---`, le `:` de l'en-tête. */
	| 'signe'
	| 'texte'
	| 'code'
	/** `[ ]`, `[x]` : la case. */
	| 'tampon'
	/** Le `~` d'une case pas vue marcher. */
	| 'verifier'
	| 'bloquant'
	/** Un autre `!drapeau`. */
	| 'drapeau'
	/** `@camille` : le nom de qui fait les gestes. */
	| 'humain'
	/** Un autre `@qui`. */
	| 'qui'
	| 'branche'
	| 'lien'
	| 'id'
	/** La date d'une note de journal. */
	| 'date'
	/** Une clé de l'en-tête YAML. */
	| 'cle'
	/** La valeur de `etat:` (`status:`) dans l'en-tête, quand c'est un état connu. */
	| 'etat';

export interface Morceau {
	genre: Genre;
	texte: string;
}

export type Sorte =
	| 'entete'
	| 'titre'
	| 'case'
	| 'faite'
	| 'liste'
	| 'journal'
	| 'citation'
	| 'cloture'
	| 'code'
	| 'tableau'
	| 'filet'
	| 'texte';

export interface Ligne {
	sorte: Sorte;
	morceaux: Morceau[];
	/** Le niveau d'un titre, de 1 à 6. */
	niveau?: number;
	/** L'encre d'une section qui dit quelque chose. */
	teinte?: Teinte;
	/** Une case `!bloquant` encore ouverte. */
	bloquant?: boolean;
	/** La ligne d'en-tête d'un tableau. */
	entete?: boolean;
}

/**
 * L'encre d'une section d'après son titre, une teinte par sens (`DESIGN.md`) : rouge ce qui bloque,
 * orange tes gestes, vert ce qui avance ou est fait, violet le journal. Les autres
 * sections ne disent rien de plus et restent à l'encre.
 */
export function teinteSection(titre: string, h: Humain): Teinte | undefined {
	const t = titre.trim().toLowerCase();
	if (/^(ce qui bloque|bloquants?|what is blocking|blockers?)$/.test(t)) return 'rouge';
	const nom = de(h.nom)
		.toLowerCase()
		.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	if (
		t === h.gestes.toLowerCase() ||
		new RegExp(`\\bgestes? ${nom}(?![\\p{L}\\p{N}_])`, 'u').test(t) ||
		(h.langue === 'en' && t.startsWith(`${h.gestes.toLowerCase()} `))
	)
		return 'orange';
	const rubrique = rubriqueDe(titre);
	if (rubrique === 'en-cours' || rubrique === 'fait') return 'vert';
	if (rubrique === 'journal' || t === 'main courante') return 'violet';
	return undefined;
}

interface Plage {
	debut: number;
	fin: number;
	genre: Genre;
}

/** Le texte d'une ligne, avec son code en ligne et ses marques ; les marques ne comptent pas dans le code. */
export function marquer(texte: string, h: Humain): Morceau[] {
	const plages: Plage[] = [];
	const masque = texte.replace(/`[^`]*`/g, (m: string, i: number) => {
		plages.push({ debut: i, fin: i + m.length, genre: 'code' });
		return ' '.repeat(m.length);
	});

	const chercher = (motif: RegExp, genre: (marque: string) => Genre) => {
		for (const m of masque.matchAll(motif)) {
			const debut = m.index + m[1].length;
			plages.push({ debut, fin: m.index + m[0].length, genre: genre(m[2].toLowerCase()) });
		}
	};
	chercher(MARQUES.qui, (q) => (h.humains.includes(q) ? 'humain' : 'qui'));
	chercher(MARQUES.drapeau, (d) => (drapeauDe(d) === 'bloquant' ? 'bloquant' : 'drapeau'));
	chercher(MARQUES.branche, () => 'branche');
	chercher(MARQUES.lien, () => 'lien');
	const id = MARQUES.id.exec(masque);
	if (id) plages.push({ debut: id.index + 1, fin: id.index + id[0].trimEnd().length, genre: 'id' });

	const morceaux: Morceau[] = [];
	const pousser = (genre: Genre, t: string) => {
		if (t) morceaux.push({ genre, texte: t });
	};
	let curseur = 0;
	for (const p of plages.sort((a, b) => a.debut - b.debut)) {
		if (p.debut < curseur) continue;
		pousser('texte', texte.slice(curseur, p.debut));
		pousser(p.genre, texte.slice(p.debut, p.fin));
		curseur = p.fin;
	}
	pousser('texte', texte.slice(curseur));
	return morceaux;
}

/** Un morceau, ou rien s'il est vide. */
const bout = (genre: Genre, texte: string): Morceau[] => (texte ? [{ genre, texte }] : []);

const ENTETE_CLE = /^(\s*)([\w.-]+)(:\s*)(.*)$/;
const CLOTURE = /^\s*(`{3,}|~{3,})/;
const TITRE = /^(#{1,6}\s+)(.*?)(\s+#+\s*)?$/;
const CASE = /^(\s*[-*+] )\[([ xX~])\](.*)$/;
const NOTE = new RegExp(String.raw`^(\s*[-*]\s+)(${DATE})(\s*:\s*)(.*)$`);
const LISTE = /^(\s*(?:[-*+]|\d+[.)])\s)(.*)$/;
const CITATION = /^(\s*>+\s?)(.*)$/;
const FILET = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const TABLEAU = /^\s*\|/;
const SEPARATION = /^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*(?::?-{3,}:?\s*)?$/;

function cellules(ligne: string, h: Humain): Morceau[] {
	return ligne.split(/(\|)/).flatMap((t) => (t === '|' ? bout('signe', t) : marquer(t, h)));
}

/** Lit un Markdown, ligne à ligne. */
export function lireSource(lignes: string[], h: Humain): Ligne[] {
	let code = false;
	let entete = lignes[0]?.trim() === '---';
	return lignes.map((ligne, i): Ligne => {
		if (entete) {
			if (ligne.trim() === '---') {
				if (i > 0) entete = false;
				return { sorte: 'entete', morceaux: bout('signe', ligne) };
			}
			const c = ENTETE_CLE.exec(ligne);
			if (!c) return { sorte: 'entete', morceaux: bout('texte', ligne) };
			const [, retrait, cle, deux, valeur] = c;
			const etat = /^(etat|status)$/.test(cle) && ETATS_PROJET.includes(etatDe(valeur.trim()));
			return {
				sorte: 'entete',
				morceaux: [
					...bout('texte', retrait),
					...bout('cle', cle),
					...bout('signe', deux),
					...bout(etat ? 'etat' : 'texte', valeur)
				]
			};
		}
		if (CLOTURE.test(ligne)) {
			code = !code;
			return { sorte: 'cloture', morceaux: bout('signe', ligne) };
		}
		if (code) return { sorte: 'code', morceaux: bout('texte', ligne) };

		const t = TITRE.exec(ligne);
		if (t) {
			const [, signe, titre, fin = ''] = t;
			return {
				sorte: 'titre',
				niveau: signe.trim().length,
				teinte: teinteSection(titre, h),
				morceaux: [...bout('signe', signe), ...marquer(titre, h), ...bout('signe', fin)]
			};
		}

		const c = CASE.exec(ligne);
		if (c) {
			const [, puce, marque, reste] = c;
			const morceaux = marquer(reste, h);
			const faite = marque === 'x' || marque === 'X';
			return {
				sorte: faite ? 'faite' : 'case',
				bloquant: !faite && morceaux.some((x) => x.genre === 'bloquant'),
				morceaux: [
					...bout('signe', puce),
					...(marque === '~'
						? [...bout('tampon', '['), ...bout('verifier', '~'), ...bout('tampon', ']')]
						: bout('tampon', `[${marque}]`)),
					...morceaux
				]
			};
		}

		const n = NOTE.exec(ligne);
		if (n) {
			const [, puce, date, deux, reste] = n;
			return {
				sorte: 'journal',
				morceaux: [
					...bout('signe', puce),
					...bout('date', date),
					...bout('signe', deux),
					...marquer(reste, h)
				]
			};
		}

		if (FILET.test(ligne)) return { sorte: 'filet', morceaux: bout('signe', ligne) };

		const l = LISTE.exec(ligne);
		if (l) return { sorte: 'liste', morceaux: [...bout('signe', l[1]), ...marquer(l[2], h)] };

		const q = CITATION.exec(ligne);
		if (q) return { sorte: 'citation', morceaux: [...bout('signe', q[1]), ...marquer(q[2], h)] };

		if (TABLEAU.test(ligne)) {
			if (SEPARATION.test(ligne)) return { sorte: 'tableau', morceaux: bout('signe', ligne) };
			const suivante = lignes[i + 1] ?? '';
			return {
				sorte: 'tableau',
				entete: TABLEAU.test(suivante) && SEPARATION.test(suivante),
				morceaux: cellules(ligne, h)
			};
		}

		return { sorte: 'texte', morceaux: marquer(ligne, h) };
	});
}
