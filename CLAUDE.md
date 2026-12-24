# Jean-Claude — pour un agent

Lire d'abord [README.md](README.md), puis [docs/fonctionnement.md](docs/fonctionnement.md) (les trois couches,
le code, l'API) et [CONTRIBUTING.md](CONTRIBUTING.md) (les règles).

- **Le hub n'écrit que dans le dépôt du suivi**, jamais dans `~/.claude` ni dans les projets suivis : ce sont
  des sources. Seule exception : `pnpm installer`, qui montre tout, demande, et note ce qu'il écrit pour que
  `pnpm desinstaller` le défasse.
- **Pour essayer, jamais le vrai suivi** : un hub à part (`JC_PORT`, `JC_HOTE=127.0.0.1`, `JC_SUIVI` et
  `JC_JETON` dans un dossier d'essai, `JC_POUSSER=0`), et pour l'installation un `HOME` et un
  `CLAUDE_CONFIG_DIR` temporaires.
- Aucun nom, chemin ou réseau de quelqu'un dans le code. À qui sont les gestes vient du registre
  (`shared/src/humain.ts`), le reste des réglages (`hub/src/config.ts`).
- La démonstration (`app/src/lib/demo/`) répond aux mêmes routes que le hub : une route de plus, ou un champ de
  plus, s'y ajoute aussi (`app/tests/demo.test.ts`). `__DEMO__` se teste là où l'on importe : rien de la
  démonstration ne doit entrer dans la construction du hub.
- Le format de `~/.claude` n'est pas documenté : tout ce qui le lit passe par `hub/src/claude.ts`,
  défensivement. De même la base d'OpenCode, par `hub/src/opencode-base.ts`.
- Les agents (Claude Code, OpenCode) sont derrière l'interface `Agent` de `hub/src/agents.ts` : le reste du hub ne
  sait pas à qui il parle. OpenCode 1 et 2 n'ont pas les mêmes routes : `hub/src/opencode-dialectes.ts`, et un
  test qui joue les deux.
- Tout texte lu par une personne ou une session existe en français et en anglais (`app/src/lib/i18n/`,
  `hub/src/mcp-textes.ts`, `selon(langue)`). La langue vient du registre ; dans l'interface, un bouton en change.
- L'interface suit `app/DESIGN.md` : le planning à fiches, les couleurs Flexoki avec une teinte par sens, des
  angles droits, clair et sombre, 390 px et bureau.
- Lancer une session (`hub/src/sessions.ts`) exécute du code : jamais de mode `bypassPermissions` ou `dontAsk`,
  jamais hors du réseau local sans authentification forte.
- SvelteKit 3 (`#lib/…ts`, configuration dans `vite.config.ts`), Svelte 5 en runes seulement. Le hub tourne sans
  build : du TypeScript effaçable (`erasableSyntaxOnly`), des imports avec leur extension `.ts`.
- `pnpm check` et `pnpm test` verts avant chaque commit, Conventional Commits.
