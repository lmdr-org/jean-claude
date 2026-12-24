import { homedir, tmpdir } from 'node:os';
import { basename, dirname } from 'node:path';
import { dossierDeTravail, listerDossiers } from './claude.ts';
import { dossierCommun, principalDe } from './git.ts';
import { dans, existe, identifiant, parallele } from './outils.ts';

/**
 * Où sont les projets de quelqu'un ? Ses agents le savent : chaque dossier où Claude Code a travaillé a
 * laissé un transcript, et OpenCode garde le sien dans sa base (`autres`). On remonte à leur dépôt, puis au dossier qui les range : ce sont les racines à proposer.
 */

export interface RacineReperee {
	chemin: string;
	groupe: string;
	/** Les projets où un agent a travaillé, le plus récent d'abord. */
	projets: string[];
	modifie: number;
}

export async function reperer(
	claude: string,
	autres: { cwd: string; modifie: number }[] = [],
	maison = homedir()
): Promise<RacineReperee[]> {
	const dossiers = await parallele(await listerDossiers(claude), 8, (d) =>
		dossierDeTravail(d.chemin)
	);
	const vus = new Map<string, number>();
	await parallele([...dossiers, ...autres], 8, async (t) => {
		if (!t || !(await existe(t.cwd))) return;
		const commun = await dossierCommun(t.cwd);
		const depot = commun && principalDe(commun);
		// Des dotfiles versionnés font du dossier personnel un dépôt : il ne range pas les projets.
		const projet = depot && !dans(maison, depot) ? depot : t.cwd;
		// Le dossier personnel et ce qui est jetable ne sont pas des projets ; un dossier caché non plus.
		if (projet === maison || projet === '/' || dans(projet, tmpdir()) || dans(projet, '/tmp'))
			return;
		if (projet.slice(maison.length).includes('/.')) return;
		vus.set(projet, Math.max(vus.get(projet) ?? 0, t.modifie));
	});

	const racines = new Map<string, RacineReperee>();
	for (const [projet, modifie] of [...vus].sort((a, b) => b[1] - a[1])) {
		const chemin = dirname(projet);
		// Un dépôt rangé directement dans le dossier personnel : le proposer ferait de tout un projet.
		if (chemin === maison || chemin === '/') continue;
		const r = racines.get(chemin);
		if (r) r.projets.push(basename(projet));
		else {
			const groupe = identifiant(basename(chemin)) || 'autre';
			racines.set(chemin, { chemin, groupe, projets: [basename(projet)], modifie });
		}
	}
	return [...racines.values()].sort(
		(a, b) => b.projets.length - a.projets.length || b.modifie - a.modifie
	);
}
