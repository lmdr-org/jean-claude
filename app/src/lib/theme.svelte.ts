import { m } from './i18n/index.ts';

/**
 * Système, clair ou sombre. Le choix vit dans ce navigateur (`jc.theme`) ; `static/theme.js`
 * l'applique avant le premier affichage, cette classe le change ensuite.
 */

export type ChoixTheme = 'systeme' | 'clair' | 'sombre';

const CLE = 'jc.theme';
const ORDRE: ChoixTheme[] = ['systeme', 'clair', 'sombre'];

function lire(): ChoixTheme {
	try {
		const t = localStorage.getItem(CLE);
		return t === 'clair' || t === 'sombre' ? t : 'systeme';
	} catch {
		return 'systeme';
	}
}

class Theme {
	choix = $state<ChoixTheme>(typeof localStorage === 'undefined' ? 'systeme' : lire());

	get libelle(): string {
		return m.nav.themes[this.choix];
	}

	suivant(): void {
		this.choix = ORDRE[(ORDRE.indexOf(this.choix) + 1) % ORDRE.length];
		const racine = document.documentElement;
		if (this.choix === 'systeme') delete racine.dataset.theme;
		else racine.dataset.theme = this.choix;
		try {
			if (this.choix === 'systeme') localStorage.removeItem(CLE);
			else localStorage.setItem(CLE, this.choix);
		} catch {
			// Pas de stockage : le choix tient le temps de l'onglet.
		}
	}
}

export const theme = new Theme();
