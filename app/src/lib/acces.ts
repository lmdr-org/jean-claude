/**
 * Le jeton de l'API. Il arrive une fois par le lien de `pnpm lien` (`/#jeton=…`), puis reste
 * dans ce navigateur. Le stockage peut manquer (navigation privée) : on garde alors le jeton
 * en mémoire, le temps de l'onglet.
 */

const CLE = 'jc.jeton';
/** La démonstration n'a pas de hub à qui prouver quoi que ce soit. */
const FACTICE = 'demonstration';
let enMemoire: string | null = null;

function lireStockage(): string | null {
	try {
		return localStorage.getItem(CLE);
	} catch {
		return null;
	}
}

function ecrireStockage(jeton: string | null): void {
	try {
		if (jeton) localStorage.setItem(CLE, jeton);
		else localStorage.removeItem(CLE);
	} catch {
		// Pas de stockage : la mémoire suffit.
	}
}

/** Prend le jeton du lien s'il y en a un, et l'efface de la barre d'adresse. */
export function capturerJeton(): void {
	const m = /(?:^#|&)jeton=([\w-]+)/.exec(location.hash);
	if (!m) return;
	enMemoire = m[1];
	ecrireStockage(m[1]);
	history.replaceState(history.state, '', location.pathname + location.search);
}

export function jeton(): string | null {
	if (__DEMO__) return FACTICE;
	enMemoire ??= lireStockage();
	return enMemoire;
}

export function oublierJeton(): void {
	enMemoire = null;
	ecrireStockage(null);
}
