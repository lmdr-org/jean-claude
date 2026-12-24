/**
 * Copie un texte. Le hub se sert en HTTP sur le réseau local : `navigator.clipboard` n'y existe pas
 * (il faut HTTPS ou localhost), d'où la copie par une zone de texte. `pres` : l'élément cliqué ; la
 * zone se pose à côté de lui, parce qu'un `<dialog>` modal rend inerte tout ce qui est dehors.
 */
export async function copier(texte: string, pres: HTMLElement): Promise<boolean> {
	if (navigator.clipboard) {
		try {
			await navigator.clipboard.writeText(texte);
			return true;
		} catch {
			// Refusé : la zone de texte, elle, n'a pas besoin de permission.
		}
	}
	const zone = document.createElement('textarea');
	zone.value = texte;
	zone.readOnly = true;
	zone.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
	pres.after(zone);
	zone.select();
	try {
		return document.execCommand('copy');
	} catch {
		return false;
	} finally {
		zone.remove();
		pres.focus({ preventScroll: true });
	}
}
