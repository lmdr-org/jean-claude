# Security

## Reporting a vulnerability

Please report it privately, not in an issue: on the repository's GitHub page, open the **Security** tab, then
**Report a vulnerability**. Say what an attacker could do, and how to reproduce it. There is no bounty, and one
person maintains this project: an answer may take a few days.

Only the latest commit of `main` is maintained.

## What the hub can do

The hub reads your projects and your conversations with Claude Code and OpenCode, writes the tracking
repository, and can **run code**: a session of either agent, in one of your folders, with any prompt. Whoever holds its token has, in
practice, your account on that machine.

## What protects you

- It listens on `127.0.0.1` only. Your local network has to be asked for (`--network`, `JC_HOTE=0.0.0.0`).
- The API and the terminal require the token: 32 random bytes, stored in a file only you can read, compared in
  constant time. It travels once in the fragment of a link (`#jeton=`), which browsers never send to a server.
- `/mcp` and the start-up context answer on the loopback interface only, and refuse any request that carries an
  `Origin` or the wrong `Host`: a web page open in your browser cannot use them.
- A Claude Code session starts only in a folder you already trust there, never in `bypassPermissions` or `dontAsk`
  mode.
- An OpenCode session asks, by default, before each command, each edit and each subagent. You answer in the
  interface or in its terminal. The `build` mode follows your own OpenCode permissions instead.
- The hub runs one OpenCode server for its sessions, on the loopback interface, behind a random password kept in a
  file only you can read. It stops with the last session.
- The interface has a strict Content Security Policy, and shows your projects' Markdown without rendering any
  HTML in it. Files are served only if the hub has indexed them.
- `JC_SESSIONS=0` (`pnpm installer --no-sessions`): the hub starts nothing, it only keeps the tracking.

## What is missing

- **On the local network, everything is in clear text**, token included. Use an SSH tunnel, a VPN (WireGuard,
  Tailscale) or an HTTPS proxy between you and your phone. Never open a port to the internet.
- **One token for everything**: no read-only access, no list of devices. To change it, delete
  `~/.config/jean-claude/jeton`, restart the hub and open the link from `pnpm url` again on each device.
- **Other accounts on the same machine** can reach `/mcp` over loopback, without a token. They can read and
  change the tracking, not start a session. Avoid shared machines.
- **OpenCode has no list of trusted folders**: its sessions can start in any project the hub knows, and load that
  project's own OpenCode configuration and plugins.
- **A session can see the password of the OpenCode server** in its environment. That server can do what the
  session's own commands can already do, once allowed: act as you.
- **API keys** you add to `reglages.env` are readable by OpenCode, its plugins and the commands it runs.
- **Prompt injection**: tracking files and runbooks are text that sessions read. An instruction slipped into one
  of them can influence the next session, like anything else an agent reads.
