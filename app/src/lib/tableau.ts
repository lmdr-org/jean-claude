import type { Humain } from '@jc/shared/humain.ts';
import { TITRES } from '@jc/shared/rubriques.ts';
import { COLONNES, type Colonne } from '@jc/shared/suivi.ts';
import type { TicketTableau, VoieTableau } from '@jc/shared/types.ts';
import { m } from './i18n/index.ts';

/**
 * Le planning d'un projet : ses fiches, rangées par étape. Tout ce qui se calcule sans DOM, pour le
 * planning d'un projet comme pour Maintenant, qui les croise tous.
 */

export interface Etape {
	id: Colonne;
	/** Dans la langue de l'interface, lue au moment de l'afficher. */
	readonly titre: string;
	/** On y ajoute une fiche ; « À vérifier » et « Fait » se gagnent. */
	ajout: boolean;
}

export const etape = (id: Colonne): Etape => ({
	id,
	ajout: id !== 'a-verifier' && id !== 'fait',
	get titre() {
		return m.etapes[id];
	}
});
export const ETAPES: Etape[] = COLONNES.map(etape);

/** La section du suivi où s'écrit une fiche ajoutée à une étape, dans la langue du suivi. */
export const sectionDe = (id: Colonne, h: Humain): string =>
	id === 'a-toi' ? h.gestes : TITRES[id === 'ensuite' ? id : 'en-cours'][h.langue];

/** Les fiches qu'on regarde : toutes, seulement tes gestes, ou seulement ce qui bloque. */
export type Vue = 'tout' | 'toi' | 'bloquant';
export const VUES: Vue[] = ['tout', 'toi', 'bloquant'];

/** La bande d'une fiche dit où elle en est ; ce qui bloque passe avant l'étape. */
export type Bande = 'bloque' | 'toi' | 'cours' | 'verifier' | 'ensuite' | 'fait';

export function bande(t: TicketTableau): Bande {
	if (t.colonne === 'fait') return 'fait';
	if (t.bloquant) return 'bloque';
	return (
		{ 'a-toi': 'toi', 'en-cours': 'cours', 'a-verifier': 'verifier', ensuite: 'ensuite' } as const
	)[t.colonne];
}

/** Le carton d'une fiche dit qui agit : toi (un geste), Claude, ou personne (c'est fait). */
export type Carton = 'toi' | 'claude' | 'fait';

export function carton(t: TicketTableau): Carton {
	if (t.colonne === 'fait') return 'fait';
	return t.geste ? 'toi' : 'claude';
}

/** « Été » et « ete » se trouvent l'un l'autre. */
const plat = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function retenue(t: TicketTableau, vue: Vue, recherche: string): boolean {
	if (vue === 'toi' && !t.geste) return false;
	if (vue === 'bloquant' && !(t.bloquant && t.colonne !== 'fait')) return false;
	if (!recherche.trim()) return true;
	const q = plat(recherche.trim().replace(/^\^/, ''));
	return plat(t.texte).includes(q) || (t.id !== null && t.id.startsWith(q));
}

export interface Filtre {
	vue?: Vue;
	recherche?: string;
}

/**
 * Les fiches d'une colonne : ce qui bloque en tête, puis l'ordre du fichier. Dans « Fait », l'ordre du
 * hub : les dernières cochées.
 */
export function fiches(
	voie: VoieTableau,
	colonne: Colonne,
	{ vue = 'tout', recherche = '' }: Filtre = {}
): TicketTableau[] {
	const ici = voie.tickets.filter((t) => t.colonne === colonne && retenue(t, vue, recherche));
	if (colonne === 'fait') return ici;
	return ici.toSorted((a, b) => Number(b.bloquant) - Number(a.bloquant) || a.ligne - b.ligne);
}

/**
 * Combien de fiches une colonne porte. « Fait » compte toutes les faites, dont le hub ne donne que
 * les dernières ; une recherche ne compte que ce qu'elle trouve.
 */
export function compter(voie: VoieTableau, colonne: Colonne, filtre: Filtre = {}): number {
	const { vue = 'tout', recherche = '' } = filtre;
	if (colonne === 'fait' && !recherche.trim() && vue !== 'bloquant')
		return vue === 'toi' ? voie.gestesFaits : voie.faites;
	return fiches(voie, colonne, filtre).length;
}

/** La voie telle qu'elle sera une fois la fiche déplacée, en attendant que le hub l'ait écrit. */
export function deplacer(voie: VoieTableau, id: string, vers: Colonne): VoieTableau {
	const t = voie.tickets.find((x) => x.id === id);
	if (!t || t.colonne === vers) return voie;
	const fait = Number(vers === 'fait') - Number(t.colonne === 'fait');
	const geste = t.geste || vers === 'a-toi';
	return {
		...voie,
		faites: voie.faites + fait,
		gestesFaits: voie.gestesFaits + (geste ? fait : 0),
		tickets: voie.tickets.map((x) => (x === t ? { ...t, colonne: vers, geste } : x))
	};
}

export function trouver(voie: VoieTableau | null, id: string | null): TicketTableau | null {
	if (!voie || !id) return null;
	return voie.tickets.find((t) => t.id === id) ?? null;
}

const bloque = (voie: VoieTableau) => voie.tickets.some((t) => t.bloquant && t.colonne !== 'fait');

/** Ce qui bloque en tête, même touché il y a longtemps ; puis les plus récemment touchés. */
export function ordonner(voies: VoieTableau[]): VoieTableau[] {
	return voies.toSorted((a, b) => Number(bloque(b)) - Number(bloque(a)) || b.modifie - a.modifie);
}

/** Une fiche, et le planning où elle est. */
export interface FicheDe {
	voie: VoieTableau;
	ticket: TicketTableau;
}

/** Tout ce qui bloque, dans tous les plannings : les plannings qui bloquent, du plus récent au plus ancien. */
export function bloquants(voies: VoieTableau[]): FicheDe[] {
	return ordonner(voies).flatMap((voie) =>
		voie.tickets
			.filter((t) => t.bloquant && t.colonne !== 'fait')
			.map((ticket) => ({ voie, ticket }))
	);
}

/** Les gestes d'un planning : combien sont à toi, sur combien de fiches ouvertes, et le premier. */
export interface Rack {
	voie: VoieTableau;
	aToi: number;
	ouvertes: number;
	premiere: TicketTableau;
}

/** Les plannings où quelque chose n'attend que toi, ceux qui bloquent d'abord. */
export function racks(voies: VoieTableau[]): Rack[] {
	return ordonner(voies).flatMap((voie) => {
		const aToi = fiches(voie, 'a-toi', { vue: 'toi' });
		if (!aToi.length) return [];
		const ouvertes = voie.tickets.filter((t) => t.colonne !== 'fait').length;
		return [{ voie, aToi: aToi.length, ouvertes, premiere: aToi[0] }];
	});
}
