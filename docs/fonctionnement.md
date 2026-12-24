# Comment Jean-Claude fonctionne

Pour qui veut le régler, le comprendre ou le changer. L'installation et la démonstration sont dans le
[README](../README.md), le format des suivis dans [format.md](format.md)
([in English](format.en.md)).

## Le principe : trois couches

```
 Sources (lecture seule, restent en place)        Suivi (écrit, git)
 ─ runbooks, PLAN/ROADMAP, docs, .memoria         ~/suivi/
 ─ ~/.claude : memory, transcripts, sessions        projets.yaml, <id>.md
 ─ git : branches, worktrees, non poussé
            │                                                ▲
            ▼                                                │ seul écrivain, un commit par écriture
 ┌──────────────────── hub (sur ta machine) ─────────────────┴──┐
 │ découverte · indexation · API · MCP « suivi » · contexte      │
 └───────┬─────────────────────────┬─────────────────────────────┘
   Claude Code, OpenCode      navigateur, téléphone
```

1. **Les sources** restent où elles sont et ne sont jamais écrites : les runbooks suivent
   le code, et `~/.claude` est le format interne de Claude Code.
2. **Le suivi**, son propre dépôt, dit pour chaque projet son état et ce qu'il reste à faire, dans un
   Markdown à cases ([le format](format.md)).
3. **Le hub** découvre les projets, lit tout, et sert l'API et l'interface. Il est le seul
   à écrire le suivi : une écriture à la fois, un commit par écriture, les pushs regroupés
   (30 s après le dernier commit).

`/mcp` et `/local/*` n'écoutent que la boucle locale, refusent une requête qui porte un
`Origin` (un navigateur) ou un autre `Host` (un rebinding DNS) : seules les sessions de la machine
les atteignent, sans jeton.

## Lancer

```sh
pnpm build          # l'interface, dans app/build
pnpm hub            # le hub : http://127.0.0.1:4780
pnpm lien           # l'adresse de l'interface avec son jeton, là où le hub répond
pnpm decouvrir      # les projets trouvés, et les dossiers .claude sans projet
```

En anglais : `pnpm url`, `pnpm discover`, `pnpm uninstaller`, et les options `--dry-run`, `--network`…
(`pnpm installer --help`).

Le service s'arrête à la déconnexion, sauf avec `loginctl enable-linger`. Ses messages :
`journalctl --user -u jean-claude -f`.

Les réglages se lisent dans l'environnement, puis dans `~/.config/jean-claude/reglages.env` (des lignes
`JC_PORT=4780`), puis viennent les défauts :

| Variable             | Défaut                                       |                                                                                         |
| -------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------- |
| `JC_PORT`            | `4780`                                       |                                                                                         |
| `JC_HOTE`            | `127.0.0.1`                                  | cette machine seulement ; `0.0.0.0` : le réseau local (IPv4)                            |
| `JC_SESSIONS`        | `1`                                          | `0` : le hub tient le suivi, il ne lance ni n'ouvre aucune session                      |
| `JC_SESSION_MEMOIRE` | `50%`                                        | le plafond de mémoire d'une session : `4G`, `512M`, une part de la machine, `0` : aucun |
| `JC_ISOLER`          | `1` avec systemd                             | `0` : les sessions restent dans le service du hub                                       |
| `JC_SUIVI`           | `~/documents/suivi`                          | le dépôt de suivi ; à qui sont les gestes se dit dans son `projets.yaml`                |
| `JC_POUSSER`         | `1`                                          | `0` : les commits du suivi restent en local                                             |
| `JC_CLAUDE`          | `$CLAUDE_CONFIG_DIR`, `~/.claude`            |                                                                                         |
| `JC_CLAUDE_JSON`     | `~/.claude.json`                             | lu pour savoir quels dossiers sont de confiance                                         |
| `JC_CLAUDE_BIN`      | `~/.local/bin/claude`                        | hors du PATH de systemd                                                                 |
| `JC_OPENCODE_BIN`    | `~/.opencode/bin/opencode`, sinon `opencode` |                                                                                         |
| `JC_JETON`           | `~/.config/jean-claude/jeton`                | créé au premier lancement, en 0600                                                      |
| `JC_INTERVALLE`      | `120`                                        | secondes entre deux passages                                                            |
| `JC_REGLAGES`        | `~/.config/jean-claude/reglages.env`         | le fichier lui-même ; les modèles de Claude Code sont à côté, dans `modeles/`           |

Toute autre ligne de `reglages.env` (une clé d'API, `ANTHROPIC_API_KEY=…`) est passée à OpenCode, et à lui seul.
Le fichier est en 0600.

### Les sessions, hors du hub

`claude --bg` réveille un démon commun à toutes les sessions d'arrière-plan. Avec systemd, le hub le lance
dans un scope à part, puis range chaque session dans le sien (`jean-claude-session-<job>.scope`), plafonné en
mémoire. Un test trop gourmand est tué seul ; redémarrer le hub n'arrête plus les sessions.

OpenCode, lui, sert toutes ses sessions d'un seul processus : le hub le lance dans son propre scope
(`jean-claude-opencode-<pid>.scope`), sous le même plafond, et l'arrête avec la dernière session.

```sh
systemctl --user list-units 'jean-claude-*'
```

### Mettre à jour le service

Le service sert `app/build` tel quel : une nouvelle version n'est en service qu'une fois construite, et le hub
redémarré.

```sh
git pull --ff-only && pnpm install --frozen-lockfile && pnpm build
systemctl --user restart jean-claude
curl -s http://127.0.0.1:4780/api/sante
```

Après un changement de Node, relancer `pnpm installer` : l'unité nomme le binaire.

### Retirer à la main

`pnpm desinstaller` ne défait que ce que `pnpm installer` a noté. Branché à la main :
`claude mcp remove --scope user suivi`, puis enlever le hook `SessionStart` de `~/.claude/settings.json`, la
règle de `~/.claude/CLAUDE.md` et `~/.claude/skills/suivi`, et `systemctl --user disable --now jean-claude`.
Pour OpenCode : supprimer `~/.config/opencode/plugins/jean-claude.js`.

## Les agents et les modèles

Le hub ne parle à aucun modèle : il lance un **agent**, qui parle au modèle. Il en connaît deux, et propose ceux
qu'il trouve sur la machine. Quand les deux y sont, le lanceur demande lequel, et retient le dernier choisi.

|                                             | Claude Code                                                                                         | OpenCode                                                                               |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Les modèles                                 | ceux d'Anthropic, ou un serveur qui parle son format (llama.cpp, Ollama, LM Studio, une passerelle) | tout ce que liste `opencode models` : Anthropic, OpenAI, Mistral…, ou un serveur local |
| Les modes                                   | `auto` (d'office), `plan`, `default`, `acceptEdits`                                                 | `ask` (d'office), `plan`, `build`                                                      |
| Où il démarre                               | un dossier que Claude Code a déjà en confiance                                                      | le dossier du projet, ou le worktree de l'action                                       |
| Une permission                              | se donne dans le terminal                                                                           | se donne dans la page de la session, ou dans le terminal                               |
| Une session ouverte ailleurs que par le hub | se voit en direct                                                                                   | se voit une fois écrite dans l'historique                                              |

Les modes d'OpenCode : `ask` demande avant une commande, une écriture ou un sous-agent ; `plan` n'écrit pas ;
`build` suit les permissions de ta configuration OpenCode.

### Un modèle local

**Avec OpenCode**, le serveur se déclare dans `~/.config/opencode/opencode.json`, comme pour OpenCode seul ; ses
modèles paraissent alors dans le lanceur. Cet exemple est écrit comme pour la version 1, et la version 2 le lit
aussi ; elle a depuis sa propre écriture ([sa documentation](https://opencode.ai/docs/providers/)) :

```json
{
	"provider": {
		"llamacpp": {
			"npm": "@ai-sdk/openai-compatible",
			"options": { "baseURL": "http://127.0.0.1:8080/v1" },
			"models": { "qwen": {} }
		}
	}
}
```

**Avec Claude Code**, un fichier par modèle dans `~/.config/jean-claude/modeles/` : des réglages de Claude Code, que
le hub lui passe par `--settings`. `qwen-local.json` ajoute « qwen-local » au lanceur :

```json
{
	"env": {
		"ANTHROPIC_BASE_URL": "http://127.0.0.1:8080",
		"ANTHROPIC_AUTH_TOKEN": "local",
		"ANTHROPIC_MODEL": "qwen",
		"ENABLE_TOOL_SEARCH": "false"
	}
}
```

Le serveur doit parler le format d'Anthropic (`/v1/messages`) :
[llama.cpp](https://huggingface.co/blog/ggml-org/anthropic-messages-api-in-llamacpp),
[Ollama](https://docs.ollama.com/api/anthropic-compatibility) et
[LM Studio](https://lmstudio.ai/docs/developer/anthropic-compat) le font. `ENABLE_TOOL_SEARCH` donne au modèle les
outils `suivi` d'emblée ; sans lui, il doit penser à les chercher. Pour que **toutes** les sessions de Claude Code
aillent au même serveur, le même `env` va dans `~/.claude/settings.json`.

Il faut un modèle qui sait appeler des outils, et de la place : avant toute réponse, la première requête d'une
session pèse déjà 30 000 caractères avec OpenCode, et de 50 000 à 90 000 avec Claude Code (mesuré ici ; compter
environ quatre caractères par jeton).

### Un autre agent

Tenir le suivi ne demande qu'un client MCP. Codex, ou tout autre, le lit et l'écrit sans que le hub le lance :

```sh
# 1. Lui donner le serveur (ici Codex, d'après sa documentation ; pas essayé)
codex mcp add suivi --url http://127.0.0.1:4780/mcp

# 2. Le texte que Claude Code et OpenCode reçoivent au démarrage, à lui donner aussi
curl -sG http://127.0.0.1:4780/local/contexte --data-urlencode "cwd=$PWD"
```

Pour que le hub le **lance**, il lui faut un module qui remplit l'interface `Agent` de `hub/src/agents.ts`
(`opencode.ts` en est un exemple).

### Ce qui peut casser

OpenCode a changé d'interface en passant à la version 2, le 17/12/2026 : le hub regarde laquelle est installée et
lui parle dans la sienne (`hub/src/opencode-dialectes.ts`), et le plugin sert aux deux. Vu marcher sur OpenCode
1.18.19 et 2.6.7, et sur Claude Code 2.1.358. La base où OpenCode garde ses sessions n'est pas une interface
promise : si elle change, l'historique manque ; le suivi, lui, reste.

## Les langues

La langue des suivis, des outils MCP et de ce que lisent les sessions vient du registre (`langue: en`,
[format.md](format.md#en-anglais)) ; sans rien, le français. L'interface suit la même, et le bouton « EN » (ou
« FR ») de l'en-tête la change dans ce navigateur, sans toucher aux suivis. La démonstration, sans registre, suit
le navigateur.

## Le planning à fiches

Quatre pages, et un bouton « + Fiche » partout (en bas de l'écran au téléphone) :

- **Maintenant** (`/`) : les sessions qui t'attendent, ce qui bloque dans tous les projets, ce que
  les agents font, et tes gestes rangés par planning — de quoi choisir quoi faire ;
- **Plannings** (`/plannings`) : tous les projets par groupe, leurs comptes par étape, la main
  courante ;
- **le planning d'un projet** (`/projet/<id>`) : une colonne par étape, une fiche par action ;
- **son dossier** (`/projet/<id>/dossier`) : l'état et le résumé du suivi, les fiches faites, git,
  les documents, la mémoire, les sessions, le journal.

`/tableau` renvoie vers ces pages (`?projet=x` vers le planning de x, `?ticket=x.id` vers la fiche).
Rien de neuf à tenir : l'étape se déduit de la case et de la section.

| Étape      | Dans le suivi                                                        |
| ---------- | -------------------------------------------------------------------- |
| Ensuite    | `[ ]` dans « Ensuite », ou dans une section à part sans geste humain |
| En cours   | `[ ]` dans « En cours »                                              |
| À toi      | `[ ]` dans « Gestes d’Alice », ou `@alice` dans une section à part   |
| À vérifier | `[~]`                                                                |
| Fait       | `[x]`                                                                |

Les fiches bloquantes viennent en tête de leur colonne ; le carton dit qui agit (orangé : toi ; blanc :
l'agent). Une fiche tirée (`?fiche=<id>`) s'ouvre sur place, sa colonne s'élargit ; au téléphone elle
prend l'écran, ses boutons sous le pouce. Elle montre **la marche à suivre** : la section du runbook
que son lien désigne (`→ runbooks/x.md#la-section`), lue sur place, y compris dans un worktree pas
encore fusionné. Un bloc de shell dont chaque morceau commence par un commentaire (`# 1. …`), séparés
par une ligne vide, se découpe en étapes à copier une à une, sans leurs commentaires. Quand le lien
manque, on choisit la section ou on fait écrire la marche par une session. Ranger une fiche (« Fait,
vu marcher », « Pas vu marcher », « Ranger », ou en la glissant d'une colonne à l'autre) fait un
commit du suivi, annulable tant que la ligne n'a pas changé et que le hub n'a pas redémarré.

## Le code

| Dossier                                                                | Quoi                                                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shared/`                                                              | la grammaire des cases et des suivis (`suivi.ts`), leur écriture ligne à ligne (`ecriture.ts`), les mots du format dans les deux langues (`rubriques.ts`, `langue.ts`), à qui sont les gestes (`humain.ts`), ce que l'interface en montre (`vues.ts`), les consignes des sessions (`consignes.ts`), les types de l'API (`types.ts`) ; rien n'y touche au disque, la démonstration s'en sert aussi |
| `hub/`                                                                 | Node 24 + TypeScript sans build (les types sont effacés à l'exécution), pour dépendances `yaml` et `ws`                                                                                                                                                                                                                                                                                           |
| `hub/src/decouverte.ts`                                                | les projets sous les racines : dépôts, worktrees, clones de même `origin`, dossiers de dépôts                                                                                                                                                                                                                                                                                                     |
| `hub/src/documents.ts`                                                 | les Markdown d'un projet, leur genre, leur « État au », leurs cases                                                                                                                                                                                                                                                                                                                               |
| `hub/src/claude.ts`                                                    | `~/.claude` : mémoire, transcripts, sessions ouvertes (le seul module qui connaît ce format)                                                                                                                                                                                                                                                                                                      |
| `hub/src/git.ts`                                                       | l'état des checkouts et des branches, en lecture seule (`GIT_OPTIONAL_LOCKS=0`) ; une branche déjà intégrée par squash, rebase ou cherry-pick ne compte plus comme ouverte                                                                                                                                                                                                                        |
| `hub/src/etat.ts`                                                      | un passage complet (environ 2 s pour 76 projets), gardé en mémoire                                                                                                                                                                                                                                                                                                                                |
| `hub/src/marche.ts`                                                    | la marche à suivre d'une action : la section du runbook de son lien, cherchée aussi dans les worktrees                                                                                                                                                                                                                                                                                            |
| `hub/src/ecrivain.ts`                                                  | le seul à écrire le suivi : verrou, écriture atomique, commit, push regroupé, surveillance des retouches à la main                                                                                                                                                                                                                                                                                |
| `hub/src/mcp.ts`, `mcp-textes.ts`                                      | le serveur MCP `suivi`, en JSON-RPC sans état ; ce qu'il dit de ses outils, en français et en anglais (`cocher`, `check`)                                                                                                                                                                                                                                                                         |
| `hub/src/contexte.ts`                                                  | le texte du hook de démarrage et de l'outil `lire`                                                                                                                                                                                                                                                                                                                                                |
| `hub/src/serveur.ts`                                                   | l'API, `/mcp`, `/local/contexte`, le terminal (WebSocket) et les fichiers de l'interface                                                                                                                                                                                                                                                                                                          |
| `hub/src/agents.ts`                                                    | les agents que le hub sait lancer, derrière une seule interface (`Agent`)                                                                                                                                                                                                                                                                                                                         |
| `hub/src/sessions.ts`                                                  | Claude Code : `claude --bg`, `claude agents --json`, `claude stop` ; les dossiers de confiance de `~/.claude.json`, lus sans être écrits                                                                                                                                                                                                                                                          |
| `hub/src/opencode.ts`, `opencode-dialectes.ts`, `opencode-base.ts`     | OpenCode : son serveur, lancé et arrêté au besoin, ses sessions et leurs permissions ; les routes des versions 1 et 2 ; sa base, en lecture seule                                                                                                                                                                                                                                                 |
| `hub/src/isolation.ts`                                                 | les sessions hors du service du hub, chacune dans son scope systemd, plafonnée en mémoire                                                                                                                                                                                                                                                                                                         |
| `hub/src/installer.ts`, `installation.ts`, `modeles.ts`, `reperage.ts` | l'installation : les questions, les étapes et leur retrait, les textes écrits, les projets trouvés d'après les sessions passées                                                                                                                                                                                                                                                                   |
| `hub/src/lanceur.ts`                                                   | d'une action à une session : le dossier (celui que l'agent accepte), le nom, la consigne, la trace au journal                                                                                                                                                                                                                                                                                     |
| `hub/src/terminal.ts`, `relais-pty.py`                                 | le terminal d'une session : WebSocket ↔ pseudo-terminal Python ↔ `claude attach` ou `opencode attach`                                                                                                                                                                                                                                                                                             |
| `app/`                                                                 | SvelteKit 3 en SPA statique, Svelte 5 en runes ; le planning à fiches (Archivo Narrow, Public Sans et CaskaydiaCove Nerd Font auto-hébergées, `app/src/polices/`), xterm.js pour le terminal                                                                                                                                                                                                      |
| `app/src/lib/i18n/`                                                    | les textes de l'interface, en français et en anglais ; le compilateur vérifie qu'il n'en manque aucun                                                                                                                                                                                                                                                                                             |
| `app/src/lib/demo/`                                                    | la démonstration : les projets inventés, et un hub en mémoire qui répond aux mêmes routes ; absent de la construction normale                                                                                                                                                                                                                                                                     |

## L'API

Toutes les routes sauf `sante` demandent `Authorization: Bearer <jeton>`.

| Route                                                   |                                                                                                                                                   |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/sante`                                        | version, dernier passage                                                                                                                          |
| `GET /api/reglages`                                     | à qui sont les gestes, le dossier du suivi, si le hub lance des sessions, et avec quels agents                                                    |
| `GET /api/projets`                                      | les projets, avec leurs compteurs                                                                                                                 |
| `GET /api/projets/:id`                                  | un projet : dépôts, documents, actions, mémoire, transcripts, sessions                                                                            |
| `GET /api/actions?geste=1`                              | les cases ouvertes de tous les projets ; `geste=1` : celles d'un humain                                                                           |
| `GET /api/tableau`                                      | les actions de tous les suivis, par projet et par étape                                                                                           |
| `GET /api/projets/:id/suivi/actions/:aid/marche?ancre=` | la marche à suivre ; `ancre` : une autre section, sans l'écrire                                                                                   |
| `POST /api/projets/:id/suivi/actions/:aid/deplacer`     | `{vers, preuve}` → `{annulation}`                                                                                                                 |
| `POST /api/projets/:id/suivi/actions/:aid/annuler`      | `{annulation}` : remettre la ligne où elle était                                                                                                  |
| `POST /api/projets/:id/suivi/actions/:aid/lien`         | `{lien}` : changer ou retirer son lien                                                                                                            |
| `GET /api/sessions`                                     | les sessions ouvertes de chaque agent, et la permission que l'une demande, relues à chaque appel                                                  |
| `GET /api/orphelins`                                    | les dossiers de `~/.claude/projects` sans projet                                                                                                  |
| `GET /api/fichier?chemin=`                              | un fichier, **seulement s'il a été indexé**                                                                                                       |
| `POST /api/rafraichir`                                  | un passage tout de suite                                                                                                                          |
| `GET /api/projets/:id/suivi`                            | le suivi brut                                                                                                                                     |
| `POST /api/projets/:id/suivi/actions`                   | ajouter `{texte, section, qui, bloquant, branche, lien}` → `{id}`                                                                                 |
| `POST /api/projets/:id/suivi/actions/:aid`              | cocher `{etat: fait \| a-verifier \| ouvert, preuve}`                                                                                             |
| `DELETE /api/projets/:id/suivi/actions/:aid?raison=`    | retirer                                                                                                                                           |
| `POST /api/projets/:id/suivi/etat`                      | `{etat, resume}` (crée le suivi s'il manque)                                                                                                      |
| `POST /api/projets/:id/suivi/noter`                     | `{texte}`                                                                                                                                         |
| `GET /api/projets/:id/lancement?action=&but=&agent=`    | ce qui serait lancé : agent, dossier, nom, consigne, modes, modèles ; `but=marche` : écrire la marche à suivre ; `but=amorcer` : le premier suivi |
| `POST /api/sessions`                                    | lancer `{projet, action, but, agent, mode, modele, consigne}` → `{jobId, nom, dossier}`                                                           |
| `POST /api/sessions/:jobId/arreter`                     | l'arrêter                                                                                                                                         |
| `POST /api/sessions/:jobId/permission`                  | `{id, accorder}` : répondre à ce qu'elle demande (OpenCode)                                                                                       |
| `GET /api/journal`                                      | la main courante : les notes des journaux de tous les suivis                                                                                      |
| `GET /api/actions?bloquant=1`                           | les actions bloquantes                                                                                                                            |
| `WS /api/terminal/:jobId?c=&r=`                         | le terminal ; jeton en sous-protocole (`['jean-claude', jeton]`), même origine                                                                    |
| `POST /mcp`                                             | le serveur MCP `suivi` ; boucle locale, sans jeton                                                                                                |
| `GET /local/contexte?cwd=`                              | le reste à faire du projet de ce dossier, en texte ; boucle locale, sans jeton                                                                    |

## Sécurité

- Le hub n'écrit que dans le dépôt du suivi, jamais dans les projets ni dans `~/.claude`. Seule
  l'installation touche à la configuration de Claude Code, après l'avoir montré.
- **Il n'écoute que cette machine** tant qu'on ne lui demande pas le réseau. Sur le réseau, tout passe en
  clair : un tunnel ou un VPN entre toi et ton téléphone ([SECURITY.md](../SECURITY.md)).
- **Il lance des sessions, donc du code.** Réseau local au plus, jeton obligatoire ;
  jamais hors du LAN sans authentification forte. Les modes de Claude Code
  proposés sont `auto`, `plan`, `default`, `acceptEdits` : jamais `bypassPermissions` ni
  `dontAsk`. Il ne démarre que dans un dossier qu'il a déjà en confiance.
- OpenCode n'a pas de dossiers de confiance : il démarre dans tout projet que le hub connaît, d'office en `ask`.
  Son serveur n'écoute que la boucle locale, avec un mot de passe tiré au hasard, gardé en 0600
  (`~/.config/jean-claude/opencode.json`). Les commandes d'une session le voient dans leur environnement.
- Le terminal passe par une WebSocket qui exige le jeton (en sous-protocole) et la même origine
  que la page ; il ne s'attache qu'aux sessions que l'agent dit ouvertes.
- Un jeton de 256 bits, comparé en temps constant ; il passe une fois dans l'URL
  (`#jeton=`, jamais envoyé au serveur), puis reste dans le navigateur.
- `GET /api/fichier` ne sert que ce que le passage a indexé, jamais un chemin arbitraire.
- La marche à suivre ne se lit que dans un `.md` d'un dossier de projet (ou d'un de ses checkouts) ou
  déjà indexé, liens symboliques résolus ; l'interface la pose bloc par bloc, sans HTML injecté.
- L'interface porte une CSP par empreintes (`script-src 'self'` + hashes).
