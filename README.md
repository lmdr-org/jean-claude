# Jean-Claude

**Where does each of your projects stand, and what is waiting for you alone?** Jean-Claude keeps a tracking
file for every project you run with a coding agent, [Claude Code](https://code.claude.com/docs) or
[OpenCode](https://opencode.ai/docs/), on any model, hosted or local: one card per action, sorted by stage.
Sessions tick off what they finish, with proof. What they cannot do (publish, set a secret, decide) waits for
you, with the commands ready to copy.

![The Now page: sessions waiting for an answer, what blocks, and your own actions by project](docs/images/now.png)

> **The interface, the tracking files and the commands exist in English and in French.** The code comments and
> the documentation for contributors are in French. This page, [the tracking format](docs/format.en.md),
> [SECURITY.md](SECURITY.md) and [CONTRIBUTING.md](CONTRIBUTING.md) are in English.

Jean-Claude is an independent project, neither made nor endorsed by Anthropic or by OpenCode. "Claude" and
"Claude Code" are Anthropic's trademarks.

## Try it without installing anything

You need Node 24 and [pnpm](https://pnpm.io/installation).

```sh
pnpm install
pnpm demo           # http://localhost:4173
```

The demo is the real interface with invented projects, entirely in your browser. Pull a card, file it, undo,
start a session: only the sessions are acted out, no model answers. Reloading the page starts over. It opens in
the language of your browser; the button at the top right switches. It is made of static files
(`pnpm build:demo` puts them in `app/build-demo`).

## What makes it different

- It starts from **what only you can do** across all your projects, not from the sessions that are running.
- One of your cards opens on **its instructions**: the right section of the project's runbook, each command
  with its copy button.
- **"Done" means "seen working".** Written but not tried has its own column, and a card is filed with its
  proof: a commit, a merge request, a version.
- Sessions keep the tracking up to date themselves, through an MCP server and a short rule.
- **Any model.** Anthropic's, another provider's, or a llama.cpp on your own machine: [see below](#any-model).
- **Nothing is added to your projects.** The tracking is a separate git repository of plain Markdown
  checklists, which you can still read without Jean-Claude.

## Install it

You need Node 24, pnpm, git, and Claude Code or OpenCode (or both), plus `curl` for Claude Code's start-up hook
and `python3` for the terminal. On Linux with systemd, the hub can run as a user service.

```sh
pnpm install
pnpm installer --dry-run   # shows everything it would write, writes nothing
pnpm installer             # asks a few questions, shows everything, asks again, then writes
```

It speaks the language of your terminal (`--language en` or `fr` to choose), and finds your projects from the
folders where your agent has already worked. It writes this, and nothing else:

| Where                                                         | What                                                                                                          |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `~/tracking/` (you choose)                                    | your own git repository: `projets.yaml`, then one Markdown file per project ([the format](docs/format.en.md)) |
| `~/.config/jean-claude/`                                      | the settings, the access token, and the list of what the installer wrote                                      |
| `~/.config/systemd/user/jean-claude.service`                  | the service, if you want it                                                                                   |
| Claude Code: `~/.claude.json`, through `claude mcp add`       | the MCP server `suivi` ("tracking"), which sessions use to read and update the tracking                       |
| Claude Code: `~/.claude/settings.json`, a `SessionStart` hook | gives each session what is left to do in its project; silent if the hub is stopped                            |
| Claude Code: `~/.claude/CLAUDE.md`, between two markers       | the rule: the tracking does not lie, `done` means "seen working", the rest is `to-verify`                     |
| Claude Code: `~/.claude/skills/tracking/SKILL.md`             | `/tracking`: take stock of the project, or write its first tracking file                                      |
| OpenCode: `~/.config/opencode/plugins/jean-claude.js`         | the same MCP server, and what is left to do; your `opencode.json` is not touched                              |

What is already there is kept, and your own files are copied next to the original (`….avant-jean-claude`)
before being touched. Then open the link printed at the end, pick a project and press "Have a session write
it": a session reads the code, the documents and the history, and proposes the first cards.

### Remove it

```sh
pnpm uninstaller --dry-run   # what would be removed
pnpm uninstaller
```

Everything the installer wrote goes away and your files come back as they were. Anything you changed since is
left in place, and listed. Your tracking files stay.

### Update it

```sh
git pull --ff-only && pnpm install --frozen-lockfile && pnpm build
systemctl --user restart jean-claude   # or stop and start `pnpm hub`
```

After a change of Node version, run `pnpm installer` again.

## Any model

Jean-Claude talks to no model itself. It starts an **agent**, and the agent talks to the model. When you start a
session from a card, you pick the agent, its mode and its model.

**OpenCode** offers every model it knows: the ones listed by `opencode models`, from any provider, or from a local
server. For a llama.cpp on port 8080, in `~/.config/opencode/opencode.json`:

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

OpenCode 2 reads this too, and has since adopted [its own spelling](https://opencode.ai/docs/providers/). API keys
stay where OpenCode keeps them. If the hub runs as a service and your key is only in your shell, add it to
`~/.config/jean-claude/reglages.env`.

**Claude Code** offers Anthropic's models, and any server that speaks Anthropic's API:
[llama.cpp](https://huggingface.co/blog/ggml-org/anthropic-messages-api-in-llamacpp),
[Ollama](https://docs.ollama.com/api/anthropic-compatibility),
[LM Studio](https://lmstudio.ai/docs/developer/anthropic-compat) or
[a gateway](https://code.claude.com/docs/en/llm-gateway). Write one file per model in
`~/.config/jean-claude/modeles/`, for instance `qwen-local.json`, and "qwen-local" appears in the list:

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

The last line hands the tracking tools to the model straight away, which spares a small model from having to
search for them first.

**Any other agent** that speaks MCP (Codex, for instance) can keep the tracking too, even if the hub cannot start
it: point it at `http://127.0.0.1:4780/mcp`.

A local model needs to know how to call tools, and room to do it: the first request of a session, before any
answer, weighs about 30,000 characters with OpenCode and 50,000 to 90,000 with Claude Code (roughly four
characters per token).

## Security, plainly

**The hub runs code on your machine.** It reads your projects and your conversations with the agents, and it can
start a session in one of your folders with any prompt. Whoever holds its token has, in practice, your account.

- It listens on `127.0.0.1` only. Opening it to your local network is a choice (`--network`), and traffic is
  then **not encrypted**, token included: put an SSH tunnel or a VPN between you and your phone.
- Never expose it to the internet.
- Claude Code sessions start only in folders it already trusts, never with permissions bypassed. OpenCode has no
  such list: its sessions start in any of your projects, and by default ask before each command and each edit.
  You can answer from the page.
- `--no-sessions` gives you a hub that only keeps the tracking and starts nothing.

[SECURITY.md](SECURITY.md) lists what protects you, what is missing, and how to report a problem.

## How it works

```
 Sources (read only, left in place)               Tracking (written, git)
 - runbooks, plans, docs                          ~/tracking/
 - agents: memory, transcripts, sessions            projets.yaml, <id>.md
 - git: branches, worktrees, unpushed work
            |                                                ^
            v                                                | the only writer, one commit per write
 +--------------------- hub (on your machine) ---------------+--+
 | discovery - indexing - API - MCP server - start-up context    |
 +-------+-------------------------+-----------------------------+
   Claude Code, OpenCode      browser, phone
```

The hub is TypeScript run directly by Node, without a build step and with two dependencies (`yaml`, `ws`). The
interface is a static SvelteKit app that the hub serves. More, in French: [how it works](docs/fonctionnement.md)
(code map, API).

## Settings

Read from the environment, then from `~/.config/jean-claude/reglages.env` (lines such as `JC_PORT=4780`). Restart
the hub after a change.

| Variable             | Default                                    |                                                                                 |
| -------------------- | ------------------------------------------ | ------------------------------------------------------------------------------- |
| `JC_PORT`            | `4780`                                     |                                                                                 |
| `JC_HOTE`            | `127.0.0.1`                                | this machine only; `0.0.0.0`: the local network (IPv4)                          |
| `JC_SESSIONS`        | `1`                                        | `0`: the hub keeps the tracking and starts no session                           |
| `JC_SESSION_MEMOIRE` | `50%`                                      | the memory cap of a session: `4G`, `512M`, a share of the machine, `0` for none |
| `JC_ISOLER`          | `1` with systemd                           | `0`: sessions stay inside the hub's service                                     |
| `JC_SUIVI`           | set by the installer                       | the tracking repository                                                         |
| `JC_POUSSER`         | `1`                                        | `0`: tracking commits are not pushed, even if the repository has a remote       |
| `JC_CLAUDE_BIN`      | `~/.local/bin/claude`, or your `PATH`      |                                                                                 |
| `JC_OPENCODE_BIN`    | `~/.opencode/bin/opencode`, or your `PATH` |                                                                                 |
| `JC_JETON`           | `~/.config/jean-claude/jeton`              | the access token, created on first start                                        |
| `JC_INTERVALLE`      | `120`                                      | seconds between two readings of your projects                                   |

Any other line of `reglages.env` (an API key) is given to OpenCode, and only to it. `pnpm url` prints the link to
the interface with its token, and `pnpm discover` lists the projects found.

`language: en` (or `fr`) in `projets.yaml` sets the language of the tracking files, of what the sessions read and
of the interface. The button at the top right changes the interface alone, in that browser.

## Where it stands

In service on its author's Linux machine, for about eighty projects, in French and with Claude Code. English,
OpenCode and the installer are recent: tried end to end on Debian, with OpenCode 1.18.19 and 2.6.7 and Claude Code
2.1.358, against a stand-in for the local model. macOS has never been tried.

Neither the layout of `~/.claude` nor OpenCode's database is documented: an update can break what reads them,
which sits in `hub/src/claude.ts` and `hub/src/opencode-base.ts`. You would lose the history or the memory shown
for a project, not its tracking.

## Licence

See [LICENSE](LICENSE). The fonts and icons keep their own licences: [app/CREDITS.md](app/CREDITS.md).
