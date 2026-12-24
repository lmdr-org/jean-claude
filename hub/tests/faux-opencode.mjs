#!/usr/bin/env node
// Un faux `opencode` pour les tests : `models`, `serve` (les routes dont le hub se sert), l'entrée dans une
// session. Il parle comme la version 1, ou comme la 2 avec FAUX_OPENCODE_VERSION=2.
import { appendFileSync } from 'node:fs';
import { createServer } from 'node:http';

const [commande, ...args] = process.argv.slice(2);
const option = (nom) => args[args.indexOf(nom) + 1];
const noter = (x) =>
	process.env.FAUX_OPENCODE_JOURNAL &&
	appendFileSync(process.env.FAUX_OPENCODE_JOURNAL, JSON.stringify(x) + '\n');

const v2 = process.env.FAUX_OPENCODE_VERSION === '2';

if (commande === '--version') {
	console.log(v2 ? 'opencode v2.6.7' : '1.18.19');
} else if (commande === 'models') {
	// Sans `--standalone`, la version 2 réveillerait un service qui resterait.
	if (v2 && !args.includes('--standalone')) process.exit(1);
	console.log('maison/petit\nmaison/grand:q4\nune ligne de journal');
} else if (commande === 'attach' || commande === '--server') {
	const mdp = process.env.OPENCODE_SERVER_PASSWORD ? 'avec mot de passe' : 'sans mot de passe';
	console.log(`attaché à ${option('--session')}, ${mdp}`);
	process.stdin.resume();
} else if (commande === 'serve') {
	const { OPENCODE_SERVER_USERNAME: nom, OPENCODE_SERVER_PASSWORD: mdp } = process.env;
	const attendu = `Basic ${Buffer.from(`${nom}:${mdp}`).toString('base64')}`;
	const sessions = new Map();
	const statuts = {};
	let permissions = [];
	noter({ cle: process.env.CLE_D_API ?? null });
	const ouvrir = (title) => {
		const id = `ses_essai${String(sessions.size).padStart(8, '0')}`;
		const time = { created: Date.now(), updated: Date.now() };
		sessions.set(id, { id, title, time });
		return sessions.get(id);
	};
	const version2 = (methode, url, b) => {
		const chemin = `${methode} ${url.pathname}`;
		if (chemin === 'GET /api/info') return [200, { version: '2.6.7' }];
		if (chemin === 'POST /api/session') return [200, { data: ouvrir(b.title) }];
		if (chemin === 'GET /api/session/active') return [200, { data: statuts }];
		if (chemin === 'GET /api/permission/request')
			return [200, { data: url.searchParams.get('location[directory]') ? permissions : [] }];
		const reponse = /^POST \/api\/session\/(\w+)\/permission\/(\w+)\/reply$/.exec(chemin);
		if (reponse) {
			const la = permissions.some((p) => p.sessionID === reponse[1] && p.id === reponse[2]);
			if (!la) return [404, { _tag: 'PermissionNotFoundError' }];
			permissions = [];
			for (const id of sessions.keys()) delete statuts[id];
			return [204];
		}
		const [, id, geste] = /^\w+ \/api\/session\/(\w+)(?:\/(\w+))?$/.exec(chemin) ?? [];
		if (!sessions.has(id)) return [404, { _tag: 'SessionNotFoundError' }];
		if (geste === 'prompt') {
			statuts[id] = { type: 'running' };
			sessions.set(`${id}enfant`, { id: `${id}enfant`, parentID: id });
			permissions.push({
				id: `per_${id}`,
				sessionID: `${id}enfant`,
				action: 'shell',
				resources: ['git push origin main']
			});
			return [200, { data: { id: 'msg_1' } }];
		}
		if (geste === 'interrupt') {
			delete statuts[id];
			return [200, { interrupted: true }];
		}
		return [200, { data: sessions.get(id) }];
	};
	createServer(async (req, res) => {
		let corps = '';
		for await (const m of req) corps += m;
		const dire = (statut, x) => {
			res.writeHead(statut, { 'Content-Type': 'application/json' });
			res.end(x === undefined ? '' : JSON.stringify(x));
		};
		if (req.headers.authorization !== attendu) return dire(401);
		const url = new URL(req.url, 'http://x');
		const b = corps ? JSON.parse(corps) : null;
		if (req.method === 'POST')
			noter({
				chemin: url.pathname,
				ou: url.searchParams.get('directory') ?? b?.location?.directory,
				b
			});
		if (v2) return dire(...version2(req.method, url, b));
		if (url.pathname === '/global/health') return dire(200, { healthy: true });
		if (url.pathname === '/session/status') return dire(200, statuts);
		if (url.pathname === '/permission') return dire(200, permissions);
		if (url.pathname === '/session') return dire(200, ouvrir(b.title));
		const reponse = /^\/permission\/(\w+)\/reply$/.exec(url.pathname);
		if (reponse) {
			permissions = permissions.filter((p) => p.id !== reponse[1]);
			for (const id of sessions.keys()) delete statuts[id];
			return dire(200, true);
		}
		const [, id, geste] = /^\/session\/(\w+)(?:\/(\w+))?$/.exec(url.pathname) ?? [];
		if (!sessions.has(id)) return dire(404, { name: 'NotFoundError' });
		if (geste === 'prompt_async') {
			// La session travaille, et le sous-agent qu'elle a lancé demande à lancer une commande.
			statuts[id] = { type: 'busy' };
			sessions.set(`${id}enfant`, { id: `${id}enfant`, parentID: id });
			permissions.push({
				id: `per_${id}`,
				sessionID: `${id}enfant`,
				permission: 'bash',
				patterns: ['git push'],
				metadata: { command: 'git push origin main' }
			});
			return dire(204);
		}
		if (geste === 'abort') {
			delete statuts[id];
			return dire(200, true);
		}
		dire(200, sessions.get(id));
	}).listen(Number(option('--port')), option('--hostname'));
} else {
	console.error(`commande inconnue : ${commande}`);
	process.exit(1);
}
