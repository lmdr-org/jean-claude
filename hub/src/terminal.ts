import { spawn } from 'node:child_process';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import type { Agents, CommandeTerminal } from './agents.ts';

/**
 * Le terminal d'une session d'arrière-plan, dans le navigateur : une WebSocket sur
 * `/api/terminal/<jobId>`, reliée à `claude attach <jobId>` (ou `opencode attach …`) par un
 * pseudo-terminal (`relais-pty.py`). Fermer l'onglet détache la session, qui continue.
 *
 * Un navigateur ne peut pas poser d'en-tête sur une WebSocket : le jeton passe en
 * sous-protocole (`new WebSocket(url, ['jean-claude', jeton])`), et l'`Origin` doit être
 * celle de la page (pas de WebSocket ouverte depuis un autre site).
 */

const RELAIS = fileURLToPath(new URL('./relais-pty.py', import.meta.url));
const PROTOCOLE = 'jean-claude';

export function creerTerminaux(options: {
	agents: Agents;
	jetonValide: (candidat: string) => boolean;
}): (req: IncomingMessage, socket: Duplex, tete: Buffer) => void {
	const wss = new WebSocketServer({
		noServer: true,
		handleProtocols: (protocoles) => (protocoles.has(PROTOCOLE) ? PROTOCOLE : false)
	});

	function refuser(socket: Duplex, statut: number, raison: string) {
		socket.write(`HTTP/1.1 ${statut} ${raison}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
		socket.destroy();
	}

	return (req, socket, tete) => {
		const url = new URL(req.url ?? '/', 'http://jc');
		const jobId = /^\/api\/terminal\/(\w{6,60})$/.exec(url.pathname)?.[1];
		const agent = jobId && options.agents.de(jobId);
		if (!agent) return refuser(socket, 404, 'Not Found');

		const protocoles = String(req.headers['sec-websocket-protocol'] ?? '')
			.split(',')
			.map((p) => p.trim())
			.filter(Boolean);
		if (
			!protocoles.includes(PROTOCOLE) ||
			!protocoles.some((p) => p !== PROTOCOLE && options.jetonValide(p))
		) {
			return refuser(socket, 401, 'Unauthorized');
		}
		const origine = req.headers.origin;
		const hote = req.headers.host;
		if (origine && origine !== `http://${hote}` && origine !== `https://${hote}`) {
			return refuser(socket, 403, 'Forbidden');
		}

		const colonnes = Number(url.searchParams.get('c')) || 100;
		const lignes = Number(url.searchParams.get('r')) || 30;

		void agent.terminal(jobId).then((commande) => {
			if (!commande) return refuser(socket, 404, 'Not Found');
			wss.handleUpgrade(req, socket, tete, (ws) => brancher(ws, commande, jobId, colonnes, lignes));
		});
	};
}

function brancher(
	ws: WebSocket,
	{ bin, args, env }: CommandeTerminal,
	jobId: string,
	colonnes: number,
	lignes: number
) {
	const relais = spawn('python3', ['-I', RELAIS, String(colonnes), String(lignes), bin, ...args], {
		stdio: ['pipe', 'pipe', 'pipe', 'pipe'],
		env: { ...process.env, ...env }
	});
	const controle = relais.stdio[3] as NodeJS.WritableStream;

	relais.stdout.on('data', (d: Buffer) => {
		if (ws.readyState === ws.OPEN) ws.send(d, { binary: true });
	});
	relais.stderr.on('data', (d: Buffer) =>
		console.error(`terminal ${jobId} :`, d.toString().trim())
	);
	relais.on('exit', () => {
		if (ws.readyState === ws.OPEN) ws.close(1000, 'session détachée');
	});

	ws.on('message', (donnees, binaire) => {
		if (!binaire) {
			// Un message texte est une commande : {"t":"taille","c":120,"r":40}.
			try {
				const m = JSON.parse(donnees.toString()) as { t?: string; c?: number; r?: number };
				if (m.t === 'taille') controle.write(JSON.stringify({ c: m.c, r: m.r }) + '\n');
			} catch {
				// Ni JSON ni binaire : ignoré.
			}
			return;
		}
		relais.stdin.write(donnees as Buffer);
	});
	ws.on('close', () => {
		relais.stdin.end();
		setTimeout(() => relais.kill('SIGTERM'), 2000).unref();
	});
}
