import { join } from 'node:path';
import type { Config } from '../src/config.ts';

/** Les réglages d'un hub d'essai, tout entier sous le dossier `d`. */
export function configEssai(d: string, plus: Partial<Config> = {}): Config {
	return {
		suivi: join(d, 'suivi'),
		claude: join(d, 'claude'),
		hote: '127.0.0.1',
		port: 0,
		app: join(d, 'build'),
		fichierJeton: join(d, 'jeton'),
		intervalle: 120,
		pousser: false,
		sessions: true,
		isoler: false,
		memoireSession: null,
		claudeBin: new URL('./faux-claude.sh', import.meta.url).pathname,
		claudeJson: join(d, 'claude.json'),
		modeles: join(d, 'modeles'),
		// Jamais le vrai OpenCode de la machine, ni sa base.
		opencodeBin: join(d, 'pas-d-opencode'),
		opencodeBase: join(d, 'opencode.db'),
		opencodeServeur: join(d, 'opencode.json'),
		environnement: {},
		...plus
	};
}
