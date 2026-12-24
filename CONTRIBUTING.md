# Contributing

Issues and pull requests are welcome, in English or in French. For anything larger than a fix, open an issue
first: this is a small tool with a clear idea of what it is not (no multi-user hub, no cloud).

The code comments and the identifiers are in French; a pull request with English comments is fine. Anything a
person or a session reads exists in both languages: the interface in `app/src/lib/i18n/` (the compiler tells you
what is missing), the rest next to where it is used. If you do not speak French, write the English and say so.

## Getting started

You need Node 24, pnpm, git and `python3`.

```sh
pnpm install
pnpm check          # types, for the three packages
pnpm test           # node --test, no network
pnpm demo           # the interface with invented projects
```

`shared/` holds the grammar of the tracking files and has no side effects, `hub/` is the server, `app/` is the
interface. The map of the code is in [docs/fonctionnement.md](docs/fonctionnement.md) (French).

## Rules that matter

- **Never try your changes on real tracking.** Run a second hub with its own folder:

  ```sh
  mkdir -p /tmp/jc && git init -q /tmp/jc/suivi
  JC_PORT=4790 JC_SUIVI=/tmp/jc/suivi JC_JETON=/tmp/jc/jeton JC_POUSSER=0 pnpm hub
  ```

- The hub writes to the tracking repository only: never to the projects, never to `~/.claude`. The installer is
  the one exception. It shows what it writes, asks, and must be able to undo it.
- Everything that reads `~/.claude` goes through `hub/src/claude.ts`, everything that reads OpenCode's database
  through `hub/src/opencode-base.ts`, and both cope with what they do not know.
- Another agent is a module that fills in the `Agent` interface of `hub/src/agents.ts`. The rest of the hub does
  not know which one it talks to.
- Sessions never start in `bypassPermissions` or `dontAsk` mode.
- The hub runs without a build: erasable TypeScript only, imports with their `.ts` extension.
- The demo answers the same routes as the hub: a new route or field goes there too
  (`app/src/lib/demo/`, `app/tests/demo.test.ts`).
- Visual changes follow [app/DESIGN.md](app/DESIGN.md), in light and dark, at 390 px and on a desktop.

`pnpm check` and `pnpm test` must pass. Commit messages follow
[Conventional Commits](https://www.conventionalcommits.org).

Security problems go through [SECURITY.md](SECURITY.md), not through an issue.
