import { langueDe, type Langue } from '@jc/shared/langue.ts';
import { en } from './en.ts';
import { fr, type Textes } from './fr.ts';

/**
 * La langue de l'interface. Elle se fixe avant le premier rendu (`routes/+layout.ts`) et se change en
 * rechargeant la page : `m` est donc une simple liaison vive, sans rune. Rien ne la lit à l'import, sinon
 * un module chargé trop tôt garderait le français.
 *
 * Dans l'ordre : le choix fait dans ce navigateur, la langue des suivis (le registre du hub), celle du
 * navigateur, puis l'anglais.
 */
export let m: Textes = fr;
export let langue: Langue = 'fr';
/** Pour les dates et les heures : le français de France, ou l'anglais que parle ce navigateur. */
export let locale = 'fr-FR';

const CHOISIE = 'jc.langue';
/** La dernière langue des suivis connue : la page d'erreur n'a pas encore le hub pour la demander. */
const DU_SUIVI = 'jc.langue-suivi';

const TEXTES: Record<Langue, Textes> = { fr, en };

function garder(cle: string, valeur: string): void {
	try {
		localStorage.setItem(cle, valeur);
	} catch {
		// Pas de stockage : le choix tient le temps de l'onglet.
	}
}

function gardee(cle: string): Langue | null {
	try {
		return langueDe(localStorage.getItem(cle));
	} catch {
		return null;
	}
}

const langues = (): readonly string[] =>
	typeof navigator === 'undefined' ? [] : (navigator.languages ?? [navigator.language]);

export function parler(l: Langue): void {
	langue = l;
	m = TEXTES[l];
	locale = l === 'fr' ? 'fr-FR' : (langues().find((x) => langueDe(x) === 'en') ?? 'en-US');
	if (typeof document !== 'undefined') document.documentElement.lang = l;
}

/** Au chargement : `duSuivi` est la langue du registre, dès que le hub l'a dite. */
export function choisirLangue(duSuivi: Langue | null): void {
	if (duSuivi) garder(DU_SUIVI, duSuivi);
	const duNavigateur = langues().map(langueDe).find(Boolean) ?? null;
	parler(gardee(CHOISIE) ?? duSuivi ?? gardee(DU_SUIVI) ?? duNavigateur ?? 'en');
}

/** Le bouton de la barre : l'autre langue, gardée dans ce navigateur, puis la page se recharge. */
export function changerLangue(): void {
	garder(CHOISIE, langue === 'fr' ? 'en' : 'fr');
	location.reload();
}
