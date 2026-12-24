#!/usr/bin/env node
// Un faux `claude mcp add|remove` : il écrit dans `$FAUX_CLAUDE_JSON`, comme le vrai dans ~/.claude.json.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
const [mcp, verbe, ...args] = process.argv.slice(2);
const fichier = process.env.FAUX_CLAUDE_JSON;
if (mcp !== 'mcp' || !fichier) process.exit(1);
const d = existsSync(fichier) ? JSON.parse(readFileSync(fichier, 'utf8')) : {};
d.mcpServers ??= {};
if (verbe === 'add') {
	const url = args.pop();
	d.mcpServers[args.pop()] = { type: 'http', url };
} else delete d.mcpServers[args.pop()];
writeFileSync(fichier, JSON.stringify(d));
