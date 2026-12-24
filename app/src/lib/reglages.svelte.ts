import { humain, type Humain } from '@jc/shared/humain.ts';
import type { Langue } from '@jc/shared/langue.ts';
import type { AgentPresent, IdAgent, Reglages } from '@jc/shared/types.ts';

/**
 * Ce que le hub dit de son registre : à qui sont les gestes, où vit le suivi, s'il peut lancer des
 * sessions. Lu par la mise en page à chaque relecture ; avant, des valeurs neutres.
 */
export const NOMS: Record<IdAgent, string> = { claude: 'Claude', opencode: 'OpenCode' };

class LesReglages implements Reglages {
	humains = $state.raw<string[]>([]);
	nom = $state('');
	gestes = $state('');
	/** La langue des suivis ; celle de l'interface se choisit à part. */
	langue = $state<Langue>('fr');
	suivi = $state('le dossier du suivi');
	sessions = $state(false);
	/** Les agents installés sur la machine du hub ; le premier est celui d'office. */
	agents = $state.raw<AgentPresent[]>([]);

	constructor() {
		Object.assign(this, humain({}));
	}

	prendre(r: Reglages): void {
		this.humains = r.humains;
		this.nom = r.nom;
		this.gestes = r.gestes;
		this.langue = r.langue;
		this.suivi = r.suivi;
		this.sessions = r.sessions;
		this.agents = r.agents;
	}

	/** Le nom de l'agent d'une session, si ce n'est pas celui d'office : là, il va sans dire. */
	autreAgent(id: IdAgent): string | null {
		return id === this.agents[0]?.id ? null : NOMS[id];
	}

	/** De quoi lire un Markdown avec ses marques, hors des composants. */
	get humain(): Humain {
		return { humains: this.humains, nom: this.nom, gestes: this.gestes, langue: this.langue };
	}
}

export const reglages = new LesReglages();
