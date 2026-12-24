import { jeton } from './acces.ts';

/**
 * Le seul endroit qui parle au hub : ses routes, et le terminal d'une session. Dans la démonstration
 * (`__DEMO__`, voir `vite.config.ts`), un hub en mémoire répond à sa place ; sinon, rien de la
 * démonstration n'entre dans la construction.
 */

export async function demander(
	f: typeof fetch,
	chemin: string,
	init?: RequestInit
): Promise<Response> {
	if (__DEMO__) return (await import('./demo/ici.ts')).hub.repondre(chemin, init);
	return f(chemin, init);
}

export interface Liaison {
	envoyer(saisie: string): void;
	taille(colonnes: number, rangees: number): void;
	fermer(): void;
}

interface Ecoute {
	ouverte: () => void;
	recu: (morceau: Uint8Array | string) => void;
	/** `propre` : fermée d'un côté ou de l'autre, sans panne. */
	fermee: (propre: boolean) => void;
}

/** Relie un terminal à une session : `claude attach`, de l'autre côté d'une WebSocket. */
export async function relier(
	job: string,
	colonnes: number,
	rangees: number,
	ecoute: Ecoute
): Promise<Liaison> {
	if (__DEMO__) {
		const { hub } = await import('./demo/ici.ts');
		const l = hub.attacher(job, ecoute.recu, colonnes);
		if (l) ecoute.ouverte();
		else ecoute.fermee(false);
		return { envoyer: (s) => l?.envoyer(s), taille: () => {}, fermer: () => l?.fermer() };
	}
	const schema = location.protocol === 'https:' ? 'wss' : 'ws';
	const ws = new WebSocket(
		`${schema}://${location.host}/api/terminal/${job}?c=${colonnes}&r=${rangees}`,
		['jean-claude', jeton() ?? '']
	);
	ws.binaryType = 'arraybuffer';
	ws.onopen = ecoute.ouverte;
	ws.onmessage = (e) => ecoute.recu(new Uint8Array(e.data as ArrayBuffer));
	ws.onclose = (e) => ecoute.fermee(e.code === 1000);
	const encodeur = new TextEncoder();
	const pret = () => ws.readyState === WebSocket.OPEN;
	return {
		envoyer: (s) => void (pret() && ws.send(encodeur.encode(s))),
		taille: (c, r) => void (pret() && ws.send(JSON.stringify({ t: 'taille', c, r }))),
		fermer: () => ws.close(1000)
	};
}
