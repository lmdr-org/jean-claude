# Le format du suivi

([In English](format.en.md))

Un dossier git, à part des projets : un registre, `projets.yaml`, et un fichier Markdown par projet,
`<id>.md`. Le hub est seul à y écrire, un commit par écriture, mais tout se lit et se corrige à la main.
Sans Jean-Claude, il reste des listes à cocher.

## Un suivi

```markdown
---
projet: potager
etat: en-cours
resume: Le carnet de semis, sur le téléphone
---

# Potager

## En cours

- [ ] Trier les semis par date @agent ~feat/tri ^k3f9

## Gestes d’Alice

- [ ] Publier la 1.2 sur le magasin @alice !bloquant → runbooks/publier.md#publier ^p2a1

## Ensuite

- [ ] Exporter en PDF ^w7b3

## Fait

- [x] Les rappels d’arrosage (22/11/2026, `04e7f73`) ^m8c0

## Journal

- 22/11/2026 : Rappels d’arrosage écrits et essayés sur le téléphone
```

**L'en-tête** : `projet` (l'identifiant), `etat` (`idee`, `en-cours`, `en-pause`, `en-ligne`, `archive`)
et `resume` (une phrase).

**La case** dit où en est l'action :

| Case    | Sens                                                                                      |
| ------- | ----------------------------------------------------------------------------------------- |
| `- [ ]` | à faire                                                                                   |
| `- [x]` | faite, et vue marcher                                                                     |
| `- [~]` | écrite, **pas vue marcher** (compilée, pas essayée sur l'appareil ; écrite, pas déployée) |

**Les marques**, dans le texte, que l'interface retire de l'affichage :

| Marque        | Sens                                                                                  |
| ------------- | ------------------------------------------------------------------------------------- |
| `@alice`      | qui doit agir : la marque du registre pour un geste humain, `@agent` pour une session |
| `!bloquant`   | bloque le reste du projet : remonte en tête de Maintenant                             |
| `~branche`    | la branche ou le worktree où se fait le travail                                       |
| `→ chemin.md` | le détail, relatif au dossier du projet, avec sa section (`#publier`), ou une URL     |
| `^k3f9`       | l'identifiant, en fin de ligne ; le hub le pose                                       |

Une marque dans du code (`` `@types/node` ``) n'en est pas une.

**Les sections** `##` sont libres. Quatre sont connues : « En cours », « Ensuite », « Fait », et celle des
gestes, dont le titre vient du registre. Une case sous un titre qui contient « geste » ou le nom de
quelqu'un du registre est un geste, même sans marque.

## En anglais

Avec `langue: en` (ou `language: en`) dans le registre, le hub écrit ses suivis en anglais, et parle anglais aux
sessions. À la lecture, les deux langues se comprennent toujours, même mêlées dans un fichier : changer de langue
ne réécrit rien.

| En français                                                 | En anglais                                          |
| ----------------------------------------------------------- | --------------------------------------------------- |
| `projet`, `etat`, `resume`                                  | `project`, `status`, `summary`                      |
| `idee`, `en-cours`, `en-pause`, `en-ligne`, `archive`       | `idea`, `in-progress`, `paused`, `live`, `archived` |
| En cours, Ensuite, Fait, Journal                            | In progress, Next, Done, Log                        |
| Gestes d’Alice                                              | For Alice                                           |
| `!bloquant`                                                 | `!blocking`                                         |
| `24/11/2026`                                                | `2026-11-24`                                        |
| `racines`, `chemin`, `groupe`, `projets`                    | `roots`, `path`, `group`, `projects`                |
| `humains`, `nom`, `gestes`                                  | `humans`, `name`, `steps`                           |
| `archive`, `anciens_chemins`                                | `archived`, `former_paths`                          |
| les outils `lire`, `ajouter`, `cocher`, `noter`, `retirer`… | `read`, `add`, `check`, `note`, `remove`…           |

## Le registre

```yaml
langue: fr # celle des suivis et de ce que lisent les sessions (fr, en) ; fr par défaut

# Qui fait les gestes : les marques d'une action (`@alice`), la première est celle qu'on écrit.
humains: [alice]
nom: Alice # le nom affiché ; par défaut, la marque avec une majuscule
gestes: Gestes d’Alice # le titre de la section ; par défaut, « Gestes de … »

# Où chercher les projets : chaque dossier d'une racine en est un. À nom égal, la première gagne.
racines:
  - chemin: ~/projets
    groupe: perso

# Les dossiers de ~/.claude/projects à ne pas signaler comme sans projet (préfixes).
claude_ignores: [-tmp-]

# Ce que la découverte ne devine pas, par identifiant (`pnpm decouvrir` les liste).
projets:
  potager:
    nom: Le potager
    groupe: maison
    archive: false # true : caché des plannings
    anciens_chemins: [~/essais/potager] # leur mémoire Claude et leurs sessions lui reviennent
```

Changer `gestes` ne renomme pas la section des suivis déjà écrits : la renommer dans chaque fichier, ou
garder l'ancien titre.
