import { networkInterfaces } from 'node:os';
import { messageDe, selon } from '@jc/shared/langue.ts';
import { court, langueDuTerminal, lireConfig, lireJeton } from './config.ts';
import { Etat } from './etat.ts';
import { lireRegistre } from './registre.ts';

/**
 * pnpm installer     installer, en montrant tout ce qui sera écrit (`--aide`)
 * pnpm desinstaller  tout retirer, sauf les suivis
 * pnpm lien       le lien de l'interface, jeton compris, aux adresses où le hub répond
 * pnpm decouvrir  les projets trouvés, leurs identifiants, et les dossiers .claude sans projet
 *
 * Les mêmes en anglais : `uninstaller`, `url`, `discover`.
 */

const ANGLAIS: Record<string, string> = {
	uninstaller: 'desinstaller',
	url: 'lien',
	discover: 'decouvrir'
};
const nomDonne = process.argv[2] ?? '';
const commande = ANGLAIS[nomDonne] ?? nomDonne;
const config = lireConfig();
/** Celle des suivis ; sans registre lisible, celle du terminal. */
const langue = await lireRegistre(config.suivi).then(
	(r) => (r.racines.length ? r.langue : langueDuTerminal()),
	() => langueDuTerminal()
);
const t = selon(langue);

// Une erreur prévue se dit en une ligne, sans la pile.
process.on('uncaughtException', (e) => {
	console.error(messageDe(e, langue));
	process.exit(1);
});

/** Le hub répond-il à cette adresse ? Le service a pu être lancé avec un autre réseau que le nôtre. */
async function repond(adresse: string): Promise<boolean> {
	try {
		const r = await fetch(`http://${adresse}:${config.port}/api/sante`, {
			signal: AbortSignal.timeout(1500)
		});
		return r.ok && ((await r.json()) as { ok?: boolean }).ok === true;
	} catch {
		return false;
	}
}

if (commande === 'installer') {
	await (await import('./installer.ts')).commandeInstaller(process.argv.slice(3));
} else if (commande === 'desinstaller') {
	await (await import('./installer.ts')).commandeDesinstaller(process.argv.slice(3));
} else if (commande === 'lien') {
	const jeton = await lireJeton(config.fichierJeton);
	const reseau = Object.values(networkInterfaces())
		.flat()
		.filter((a) => a && a.family === 'IPv4' && !a.internal)
		.map((a) => a!.address);
	const enVie = await Promise.all(reseau.map(repond));
	let adresses = reseau.filter((_, i) => enVie[i]);
	if (!adresses.length) {
		adresses = [config.hote === '0.0.0.0' ? '127.0.0.1' : config.hote];
		if (!(await repond(adresses[0]))) {
			console.error(
				t(
					`Le hub ne répond pas sur le port ${config.port} : lance-le (pnpm hub).`,
					`The hub does not answer on port ${config.port}: start it (pnpm hub).`
				)
			);
		}
	}
	for (const a of adresses) console.log(`http://${a}:${config.port}/#jeton=${jeton}`);
} else if (commande === 'decouvrir') {
	const etat = new Etat(config);
	await etat.rafraichir();
	if (etat.erreur) {
		console.error(etat.erreur[langue]);
		process.exit(1);
	}
	const lignes = etat.projets.map((p) => [
		p.id,
		p.groupe + (p.archive ? t(' (archivé)', ' (archived)') : ''),
		court(p.dossier),
		String(p.compteurs.checkouts),
		String(p.compteurs.documents),
		String(p.compteurs.actionsOuvertes),
		String(p.compteurs.gestes),
		String(p.compteurs.souvenirs),
		String(p.compteurs.transcripts)
	]);
	const tete = t(
		'id groupe dossier checkouts docs actions gestes souvenirs transcripts',
		'id group folder checkouts docs actions steps memories transcripts'
	).split(' ');
	const largeurs = tete.map((t, i) => Math.max(t.length, ...lignes.map((l) => l[i].length)));
	for (const l of [tete, ...lignes]) console.log(l.map((c, i) => c.padEnd(largeurs[i])).join('  '));
	const n = etat.projets.length;
	console.log(t(`\n${n} projets en ${etat.duree} ms.`, `\n${n} projects in ${etat.duree} ms.`));
	if (etat.orphelins.length) {
		console.log(
			t(
				'\nDossiers de ~/.claude/projects sans projet (à rattacher par `anciens_chemins`, ou à ignorer) :',
				'\nFolders of ~/.claude/projects without a project (attach them with `former_paths`, or ignore them):'
			)
		);
		for (const o of etat.orphelins) {
			const souvenirs = t('souvenirs', 'memories');
			console.log(`  ${o.nom}  (${o.souvenirs} ${souvenirs}, ${o.transcripts} transcripts)`);
		}
	}
} else {
	console.error(
		t(
			'usage : node hub/src/cli.ts installer | desinstaller | lien | decouvrir',
			'usage: node hub/src/cli.ts installer | uninstaller | url | discover'
		)
	);
	process.exit(2);
}
