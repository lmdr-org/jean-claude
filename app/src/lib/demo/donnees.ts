import type { IdAgent } from '@jc/shared/types.ts';

/**
 * Les projets inventés de la démonstration : ceux d'Alice, qui mène de front des applications, un
 * serveur et deux sites. Aucun n'existe. `{-3}` dans un texte est la date d'il y a trois jours.
 */

export interface ProjetInvente {
	id: string;
	nom: string;
	groupe: string;
	/** Heures depuis la dernière activité. */
	touche: number;
	archive?: boolean;
	/** Le suivi, tel qu'Alice l'ouvrirait ; absent, le projet n'en a pas encore. */
	suivi?: string;
	/** Les Markdown du projet, par chemin relatif. */
	documents?: Record<string, string>;
	/** Les branches en plus de main, avec leur worktree s'il existe. */
	branches?: { nom: string; jours: number; sujet: string; worktree?: boolean }[];
	/** Fichiers modifiés et commits pas poussés dans le checkout principal. */
	modifies?: number;
	avance?: number;
	souvenirs?: { nom: string; description: string; type: string }[];
}

export interface SessionInventee {
	projet: string;
	nom: string;
	statut: 'busy' | 'idle';
	/** `blocked` : elle attend une permission. */
	etat: 'working' | 'blocked' | 'done';
	/** Minutes depuis son dernier changement. */
	depuis: number;
	message: string;
	/** Sans précision, Claude Code. */
	agent?: IdAgent;
	/** Ce qu'elle demande la permission de lancer. */
	commande?: string;
}

export const PROJETS: ProjetInvente[] = [
	{
		id: 'potager',
		nom: 'Potager',
		groupe: 'applications',
		touche: 1,
		suivi: `---
projet: potager
etat: en-cours
resume: Le carnet de semis et d’arrosage, sur le téléphone
---

# Potager

## En cours
- [ ] Trier les semis par date de levée @agent ~feat/tri-des-semis ^k3f9
- [~] Les rappels d’arrosage sur Android 15 : écrits, jamais vus sonner sur un vrai téléphone @agent ({-1}, \`b81c04e\`) ^r7md

## Gestes d’Alice
- [ ] Publier la 1.2 sur le magasin : la clé de signature n’est que sur ton ordinateur @alice !bloquant → runbooks/publier.md#publier-une-version ^p2a1
- [ ] Choisir l’icône parmi les trois essais @alice → https://example.org/potager/icones ^c4e8

## Ensuite
- [ ] Exporter le carnet de l’année en PDF ^w7b3
- [ ] Partager une parcelle à plusieurs → docs/partage.md#ce-quil-reste-à-trancher ^h2n6

## Fait
- [x] La carte des parcelles, dessinée au doigt @agent ({-4}, \`7d20fe1\`, vue marcher sur la tablette) ^m8c0
- [x] Ouvrir le compte du magasin @alice ({-9}) ^b1q5
- [x] Le catalogue de 140 légumes et ses dates de semis @agent ({-12}, \`e90a7c3\`) ^t6x2

## Journal
- {-1} : Rappels d’arrosage écrits, tests verts ; reste à les voir sonner sur un téléphone
- {-4} : Carte des parcelles fusionnée et essayée sur la tablette
`,
		documents: {
			'README.md': `# Potager

> État au **{-4}** : la carte des parcelles est dans \`main\`.

Un carnet de semis et d’arrosage. Hors ligne d’abord, une synchronisation ensuite.
`,
			'runbooks/publier.md': `# Publier Potager

## Publier une version

La clé de signature ne quitte pas l’ordinateur d’Alice : aucune session ne peut le faire à sa place.

\`\`\`sh
# 1. Se placer sur la version à publier
git switch main && git pull --ff-only
git describe --tags

# 2. Construire et signer (la phrase secrète est demandée)
pnpm android:signer --version 1.2.0

# 3. Envoyer au magasin, à 10 % des téléphones d’abord
pnpm magasin:envoyer --piste production --part 10
\`\`\`

C’est fait quand la fiche du magasin dit « 1.2.0 · en cours de déploiement ». Le lendemain, sans plainte :
\`pnpm magasin:envoyer --piste production --part 100\`.

## Revenir en arrière

\`\`\`sh
# 1. Arrêter le déploiement ; les téléphones déjà à jour le restent
pnpm magasin:arreter --piste production
\`\`\`
`,
			'docs/partage.md': `# Partager une parcelle

## Ce qu’il reste à trancher

- Un lien d’invitation, ou un code à taper ?
- Qui peut effacer un semis : tout le monde, ou seulement qui l’a noté ?

Le plus simple à écrire est le code à six chiffres, valable une heure.
`
		},
		branches: [
			{
				nom: 'feat/tri-des-semis',
				jours: 0,
				sujet: 'feat: trier par date de levée',
				worktree: true
			}
		],
		souvenirs: [
			{
				nom: 'pas-de-compte-obligatoire',
				description: 'Potager doit marcher sans compte ni réseau ; la synchronisation est un plus',
				type: 'project'
			}
		]
	},
	{
		id: 'marmite',
		nom: 'Marmite',
		groupe: 'applications',
		touche: 5,
		suivi: `---
projet: marmite
etat: en-ligne
resume: Les recettes de la famille, à plusieurs mains
---

# Marmite

## En cours
- [ ] Importer une recette depuis une photo @agent ~feat/photo → docs/photo.md#où-en-est-limport ^f5k2

## Gestes d’Alice
- [ ] Relire la page « tes données » avant la mise en ligne @alice ^d3r7

## Ensuite
- [ ] Un minuteur par étape, qui sonne écran éteint ^n9v4
- [ ] Les quantités pour un autre nombre de personnes ^y1s8

## Fait
- [x] La recherche ignore les accents @agent ({-2}, \`31bb9f0\`, en ligne et essayée) ^z8c5
- [x] Passer la base sur la nouvelle version @alice ({-15}, sauvegarde relue avant) ^a6j3

## Journal
- {0} : L’import lit le titre et les ingrédients ; les étapes manuscrites restent à faire
- {-2} : Recherche sans accents en ligne
`,
		documents: {
			'README.md': '# Marmite\n\n> État au **{-2}** : la recherche ignore les accents.\n',
			'docs/photo.md': `# L’import d’une photo

## Où en est l’import

- [x] Le titre et les ingrédients d’une page imprimée
- [ ] Les étapes écrites à la main
- [ ] Demander quand un mot est illisible, plutôt que deviner

Vingt recettes d’essai sont dans \`essais/photos/\`.
`
		},
		branches: [
			{ nom: 'feat/photo', jours: 0, sujet: 'feat(photo): lire les ingrédients', worktree: true }
		]
	},
	{
		id: 'carnet-velo',
		nom: 'Carnet de vélo',
		groupe: 'applications',
		touche: 52,
		avance: 3,
		suivi: `---
projet: carnet-velo
etat: en-cours
resume: Les sorties, et l’usure de chaque pièce
---

# Carnet de vélo

## En cours
- [ ] Reconnaître deux fois la même sortie, importée de deux montres @agent ^g4w1

## Gestes d’Alice
- [ ] Pousser les trois commits restés sur l’ordinateur @alice → runbooks/pousser.md#pousser-et-vérifier ^u2p9

## Ensuite
- [ ] Prévenir avant que la chaîne soit usée ^e7t3

## Fait
- [x] L’import des traces GPX @agent ({-6}, \`c55e1a8\`) ^q3b6

## Journal
- {-2} : Import GPX repris : les pauses ne comptent plus dans la moyenne
`,
		documents: {
			'runbooks/pousser.md': `# Pousser

## Pousser et vérifier

\`\`\`sh
# 1. Voir ce qui part
git log --oneline origin/main..main

# 2. Pousser
git push origin main
\`\`\`

C’est fait quand le dossier du projet ne dit plus « 3 commits pas poussés ».
`
		}
	},
	{
		id: 'serveur-maison',
		nom: 'Serveur de la maison',
		groupe: 'infra',
		touche: 9,
		suivi: `---
projet: serveur-maison
etat: en-ligne
resume: La petite machine sous l’escalier, et ce qu’elle fait tourner
---

# Serveur de la maison

## En cours
- [ ] Ranger les journaux dans un seul endroit @agent ~journaux ^s1d7

## Gestes d’Alice
- [ ] Renouveler le certificat avant le {+6} : il faut le jeton du registraire @alice !bloquant → runbooks/certificat.md#renouveler-à-la-main ^x5g2
- [ ] Acheter un disque : le plus vieux annonce des secteurs réalloués @alice ^j8h4

## Ensuite
- [ ] Mettre à jour le noyau, puis redémarrer un dimanche matin ^i6y9

## Fait
- [x] L’alerte quand un disque dépasse 85 % @agent ({-3}, \`0fa77d2\`, reçue sur le téléphone) ^l2m5

## Journal
- {-3} : Alerte disque essayée pour de vrai avec un fichier de 40 Go
`,
		documents: {
			'runbooks/certificat.md': `# Le certificat

## Renouveler à la main

Le renouvellement automatique échoue depuis que le registraire a changé d’adresse. Le jeton est dans ton
gestionnaire de mots de passe, à « registraire » ; il ne doit pas entrer dans une session.

\`\`\`sh
# 1. Voir la date de fin
ssh maison 'openssl x509 -enddate -noout -in /etc/certificats/maison.pem'

# 2. Renouveler ; le jeton est demandé, il ne s’affiche pas
ssh -t maison 'sudo renouveler-certificat maison.example.org'

# 3. Recharger, puis vérifier de l’extérieur
ssh maison 'sudo systemctl reload mandataire'
curl -sI https://maison.example.org | head -1
\`\`\`

C’est fait quand l’étape 1 donne une date dans trois mois.
`
		},
		branches: [
			{ nom: 'journaux', jours: 1, sujet: 'feat: un seul journal pour tous les services' }
		],
		souvenirs: [
			{
				nom: 'jamais-de-redemarrage-en-semaine',
				description: 'La maison entière dépend de cette machine : redémarrer le dimanche matin',
				type: 'feedback'
			}
		]
	},
	{
		id: 'sauvegardes',
		nom: 'Sauvegardes',
		groupe: 'infra',
		touche: 30,
		suivi: `---
projet: sauvegardes
etat: en-cours
resume: Trois copies, deux supports, une hors de la maison
---

# Sauvegardes

## En cours
- [~] La copie hors de la maison : elle part chaque nuit, personne n’a encore rien restauré @agent ({-1}, \`9be3310\`) ^v4z8

## Gestes d’Alice
- [ ] Restaurer un dossier au hasard, et le relire @alice → runbooks/restaurer.md#un-dossier-au-hasard ^o3k6

## Ensuite
- [ ] Un essai de restauration chaque mois, sans personne ^b9u1

## Fait
- [x] Chiffrer avant d’envoyer @agent ({-8}, \`44d1c0b\`) ^w5e4

## Journal
- {-1} : Première copie hors de la maison : 212 Go en 9 h
`,
		documents: {
			'runbooks/restaurer.md': `# Restaurer

## Un dossier au hasard

Une sauvegarde qu’on n’a jamais relue n’en est pas une.

\`\`\`sh
# 1. Choisir un dossier de la dernière copie
sauvegarde lister derniere | shuf -n 1

# 2. Le restaurer à côté, jamais par-dessus
sauvegarde restaurer derniere --dossier "$CHOISI" --vers /tmp/relu

# 3. Comparer
diff -r "$CHOISI" /tmp/relu && echo identique
\`\`\`
`
		}
	},
	{
		id: 'librairie-du-port',
		nom: 'Librairie du port',
		groupe: 'sites',
		touche: 3,
		suivi: `---
projet: librairie-du-port
etat: en-cours
resume: Le site d’une librairie : ses rencontres et ses coups de cœur
---

# Librairie du port

## En cours
- [ ] Le calendrier des rencontres, à remplir par la libraire elle-même @agent ~feat/rencontres ^r2c7
- [ ] Des images trois fois plus légères @agent ^t9f5

## Gestes d’Alice
- [ ] Montrer la page d’accueil à la libraire et noter ce qu’elle change @alice !bloquant ^k6l3

## Ensuite
- [ ] Une lettre d’information, sans pisteur ^m1w8

## Fait
- [x] La maquette de l’accueil @agent ({-5}, \`d4e8821\`) ^n7a2
- [x] Le nom de domaine, à son nom à elle @alice ({-20}) ^c8i9

## Journal
- {0} : Les images passent de 4,1 Mo à 1,3 Mo sur l’accueil
`,
		documents: {
			'README.md': '# Librairie du port\n\nUn site statique, une page par rencontre.\n'
		},
		branches: [
			{ nom: 'feat/rencontres', jours: 0, sujet: 'feat: ajouter une rencontre', worktree: true }
		],
		modifies: 4
	},
	{
		id: 'agenda-du-quartier',
		nom: 'Agenda du quartier',
		groupe: 'sites',
		touche: 75,
		suivi: `---
projet: agenda-du-quartier
etat: en-ligne
resume: Ce qui se passe à dix minutes à pied
---

# Agenda du quartier

## Gestes d’Alice
- [ ] Répondre à la maison des associations, qui voudrait publier elle-même @alice ^h5q1

## Ensuite
- [ ] Un flux de calendrier à ajouter à son téléphone ^f3s6

## Fait
- [x] Retirer les événements passés chaque nuit @agent ({-10}, \`a02b9d7\`) ^y4n8

## Journal
- {-10} : Ménage de nuit en ligne, vu passer deux fois
`
	},
	{
		id: 'tri-photos',
		nom: 'Tri de photos',
		groupe: 'outils',
		touche: 26,
		suivi: `---
projet: tri-photos
etat: en-cours
resume: Retrouver les doublons de vingt ans de photos, sans rien effacer
---

# Tri de photos

## En cours
- [ ] Comparer deux photos presque pareilles @agent ^d7x4

## Ensuite
- [ ] Proposer un album par voyage ^p9o2
- [ ] Une page pour choisir au clavier ^a3g8

## Fait
- [x] Lire les dates même quand l’appareil les a perdues @agent ({-7}, \`6c1f5e2\`) ^j5v1

## Journal
- {-1} : 38 000 photos lues en 11 minutes
`,
		avance: 1
	},
	{
		id: 'meteo-du-balcon',
		nom: 'Météo du balcon',
		groupe: 'outils',
		touche: 900,
		suivi: `---
projet: meteo-du-balcon
etat: en-pause
resume: Trois capteurs et un petit écran
---

# Météo du balcon

## Ensuite
- [ ] Reprendre quand le capteur d’humidité sera remplacé ^e2k7

## Fait
- [x] L’écran s’éteint la nuit @agent ({-38}, \`8a7d3b6\`) ^u6r4
`
	},
	{
		id: 'mots-fleches',
		nom: 'Mots fléchés',
		groupe: 'outils',
		touche: 40,
		suivi: `---
projet: mots-fleches
etat: idee
resume: Une grille neuve chaque dimanche, à imprimer
---

# Mots fléchés

## Ensuite
- [ ] Trouver un dictionnaire libre avec des définitions courtes ^i1t5
- [ ] Essayer une grille de 10 sur 10 ^s8b3
`
	},
	{
		id: 'recettes-du-serveur',
		nom: 'Recettes du serveur',
		groupe: 'infra',
		touche: 20,
		documents: {
			'README.md': `# Recettes du serveur

- [ ] Écrire ce qu’il faut pour repartir d’une machine vide
- [ ] Ranger les vieux scripts
`
		},
		branches: [{ nom: 'depart-a-zero', jours: 2, sujet: 'docs: repartir d’une machine vide' }]
	},
	{
		id: 'vieux-blog',
		nom: 'Vieux blog',
		groupe: 'sites',
		touche: 9000,
		archive: true
	}
];

export const SESSIONS: SessionInventee[] = [
	{
		projet: 'librairie-du-port',
		nom: 'Le calendrier des rencontres',
		statut: 'idle',
		etat: 'done',
		depuis: 14,
		message:
			'Une rencontre peut-elle durer plusieurs jours, comme un festival ? Je m’arrête là en attendant.'
	},
	{
		projet: 'serveur-maison',
		nom: 'Ranger les journaux',
		statut: 'idle',
		etat: 'blocked',
		depuis: 3,
		message: 'Je voudrais redémarrer le service de journaux.',
		agent: 'opencode',
		commande: 'systemctl --user restart journaux'
	},
	{
		projet: 'potager',
		nom: 'Trier les semis par date de levée',
		statut: 'busy',
		etat: 'working',
		depuis: 2,
		message: 'Le tri marche, j’écris les tests des semis sans date.'
	}
];
