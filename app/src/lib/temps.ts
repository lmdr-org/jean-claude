import { lireDate } from '@jc/shared/rubriques.ts';
import { langue, locale, m } from './i18n/index.ts';

/** Fait au premier usage : la langue ne se connaît pas encore à l'import. */
let relatif: Intl.RelativeTimeFormat | null = null;
function relative(): Intl.RelativeTimeFormat {
	if (relatif?.resolvedOptions().locale.startsWith(langue)) return relatif;
	// « il y a 3 j », « 3d ago » : en anglais, le style court écrit « 3 days ago ».
	relatif = new Intl.RelativeTimeFormat(langue, {
		numeric: 'auto',
		style: langue === 'fr' ? 'short' : 'narrow'
	});
	return relatif;
}

const PAS: [Intl.RelativeTimeFormatUnit, number][] = [
	['year', 365 * 24 * 3600_000],
	['month', 30 * 24 * 3600_000],
	['week', 7 * 24 * 3600_000],
	['day', 24 * 3600_000],
	['hour', 3600_000],
	['minute', 60_000]
];

/** « il y a 3 j », « à l’instant ». `maintenant` pour les tests. */
export function ilya(date: number | null | undefined, maintenant = Date.now()): string {
	if (!date) return '—';
	const ecart = date - maintenant;
	for (const [unite, ms] of PAS) {
		if (Math.abs(ecart) >= ms) return relative().format(Math.round(ecart / ms), unite);
	}
	return m.temps.instant;
}

/** `2026-11-23` → `23/11/2026` ; en anglais, telle quelle. */
export function dateCourte(iso: string | null): string {
	if (!iso) return '';
	if (langue === 'en') return iso;
	const [a, m, j] = iso.split('-');
	return `${j}/${m}/${a}`;
}

/** `/home/alice/projets/x` → `~/projets/x` ; de même sous macOS, `/Users/alice`. */
export function court(chemin: string): string {
	return chemin.replace(/^\/(?:home|Users)\/[^/]+/, '~');
}

export interface Segment {
	code: boolean;
	texte: string;
	/** Du gras (`**…**`) hors du code ; absent quand le morceau ne l'est pas. */
	gras?: true;
}

/** Les morceaux qu'un marqueur ouvre et ferme, en alternance ; un marqueur orphelin reste du texte. */
function alterner(texte: string, marque: string): string[] {
	const parties = texte.split(marque);
	return parties.length % 2 === 1
		? parties
		: [...parties.slice(0, -2), parties.slice(-2).join(marque)];
}

/**
 * « Fusionner `feat/x` dans **main** » → du texte, du code en ligne et du gras, dans l'ordre : les
 * titres des runbooks et les actions écrivent du Markdown, qui ne doit pas se lire tel quel.
 */
export function segments(texte: string): Segment[] {
	const sortie: Segment[] = [];
	alterner(texte, '`').forEach((t, i) => {
		if (!t) return;
		if (i % 2 === 1) {
			sortie.push({ code: true, texte: t });
			return;
		}
		alterner(t, '**').forEach((g, j) => {
			if (g)
				sortie.push(
					j % 2 === 1 ? { code: false, texte: g, gras: true } : { code: false, texte: g }
				);
		});
	});
	return sortie;
}

/** Un jour sans son année : « 24/11 », « Nov 24 ». */
const jourEtMois = (d: Date): string =>
	d.toLocaleDateString(
		locale,
		langue === 'fr' ? { day: '2-digit', month: '2-digit' } : { day: 'numeric', month: 'short' }
	);
const heureEtMinutes = (d: Date): string =>
	d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });

/** Le jour d'une note de journal (« 24/11/2026 », `2026-11-24`), court si c'est cette année. */
export function jourCourt(date: string, maintenant = new Date()): string {
	const { a, m: mois, j } = lireDate(date);
	const jour = jourEtMois(new Date(a, mois - 1, j));
	if (a === maintenant.getFullYear()) return jour;
	return langue === 'fr' ? `${jour}/${a}` : `${jour}, ${a}`;
}

/** L'heure d'un instant : « 19:47 », ou « 24/11 19:47 » si ce n'est pas aujourd'hui. */
export function heure(ms: number | null | undefined, maintenant = Date.now()): string {
	if (!ms) return '—';
	const d = new Date(ms);
	const memeJour = new Date(maintenant).toDateString() === d.toDateString();
	return memeJour ? heureEtMinutes(d) : dateHeure(ms);
}

/** L'âge, court, pour une colonne : « 3 j », « 2 h », « à l’instant ». */
export function age(date: number | null | undefined, maintenant = Date.now()): string {
	return ilya(date, maintenant).replace(m.temps.ilya, '');
}

/** L'état d'un projet, en toutes lettres : `en-pause` → « en pause ». */
export function libelleEtat(etat: string | null | undefined): string {
	if (!etat) return '—';
	return m.etats[etat] ?? etat;
}

/** « 24/11 20:19 » : la date et l'heure, courtes. */
export function dateHeure(ms: number | null | undefined): string {
	if (!ms) return '—';
	const d = new Date(ms);
	return `${jourEtMois(d)} ${heureEtMinutes(d)}`;
}
