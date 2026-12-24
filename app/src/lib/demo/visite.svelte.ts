import type { Bilingue } from '@jc/shared/langue.ts';
import type { Evenement } from './hub.ts';

/** Ce que la visite propose d'essayer (ses phrases : `textes().visite`) ; une étape se coche quand le geste est vraiment fait. */
export interface Etape {
	id: 'marche' | 'deplacement' | 'session';
	projet: Bilingue;
	fiche?: string;
}

export const ETAPES: Etape[] = [
	{
		id: 'marche',
		projet: { fr: 'potager', en: 'vegetable-patch' },
		fiche: 'p2a1'
	},
	{
		id: 'deplacement',
		projet: { fr: 'serveur-maison', en: 'home-server' }
	},
	{
		id: 'session',
		projet: { fr: 'carnet-velo', en: 'bike-log' },
		fiche: 'g4w1'
	}
];

class Visite {
	faites = $state<Evenement[]>([]);
	rangee = $state(false);

	voir(e: Evenement): void {
		if (ETAPES.some((x) => x.id === e) && !this.faites.includes(e)) this.faites.push(e);
	}
}

export const visite = new Visite();
