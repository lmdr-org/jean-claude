import { readFile } from 'node:fs/promises';
import { selon } from '@jc/shared/langue.ts';
import { lireConfig, lireJeton } from './config.ts';
import { Ecrivain } from './ecrivain.ts';
import { Etat } from './etat.ts';
import { creerServeur } from './serveur.ts';

const config = lireConfig();
const jeton = await lireJeton(config.fichierJeton);
const { version } = JSON.parse(
	await readFile(new URL('../package.json', import.meta.url), 'utf8')
) as { version: string };

const etat = new Etat(config);
await etat.rafraichir();
const { langue } = etat.registre;
const t = selon(langue);
const [projets, orphelins] = [etat.projets.length, etat.orphelins.length];
console.log(
	t(
		`${projets} projets, ${orphelins} dossiers .claude sans projet, en ${etat.duree} ms`,
		`${projets} projects, ${orphelins} .claude folders without a project, in ${etat.duree} ms`
	) + (etat.erreur ? t(' — erreur : ', ', error: ') + etat.erreur[langue] : '')
);

// Le seul à écrire dans le dépôt de suivi ; `JC_POUSSER=0` garde les commits en local.
const ecrivain = new Ecrivain(etat, { pousser: config.pousser });
ecrivain.surveiller();
const enAvance = await ecrivain.rattraper();
if (enAvance)
	console.log(
		t(
			`${enAvance} commits du suivi à pousser, envoyés dans ${ecrivain.delaiPush / 1000} s`,
			`${enAvance} tracking commits to push, sent in ${ecrivain.delaiPush / 1000} s`
		)
	);

const minuterie = setInterval(() => void etat.rafraichir(), config.intervalle * 1000);
const serveur = creerServeur(etat, ecrivain, jeton, version);
serveur.listen(config.port, config.hote, () => {
	const ou = `http://${config.hote}:${config.port}`;
	console.log(
		t(
			`Jean-Claude écoute sur ${ou} (le lien : pnpm lien)`,
			`Jean-Claude is listening on ${ou} (the link: pnpm url)`
		)
	);
});

function arreter() {
	clearInterval(minuterie);
	ecrivain.arreter();
	serveur.close(() => process.exit(0));
	setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGTERM', arreter);
process.on('SIGINT', arreter);
