import { open, readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { lireEntete } from '@jc/shared/suivi.ts';
import type { Souvenir, Transcript } from '@jc/shared/types.ts';

/**
 * Ce que Claude Code laisse dans `~/.claude`, en lecture seule.
 *
 * Rien de ceci n'est documenté par Claude Code : le format a été relevé sur la 2.1.317
 * (24/11/2026). Tout passe par ce module, qui lit défensivement et renvoie `null` plutôt
 * que d'échouer.
 *
 * - `projects/<chemin encodé>/` : un dossier par dossier de travail, où chaque caractère qui
 *   n'est pas une lettre ou un chiffre devient `-` ; `memory/*.md` (la mémoire) et
 *   `<sessionId>.jsonl` (les transcripts).
 * - `sessions/<pid>.json` : une session ouverte (cwd, statut, Remote Control).
 */

export function encoderChemin(chemin: string): string {
	return chemin.replace(/[^a-zA-Z0-9]/g, '-');
}

export interface Cible {
	id: string;
	chemins: string[];
}

/**
 * Le projet d'un dossier de `~/.claude/projects` : celui dont un chemin, encodé, est le nom du
 * dossier ou son début (une session ouverte dans un sous-dossier). Le plus long gagne :
 * `-projects-portail-site` va à portail-site, pas à portail.
 */
export function rattacher(nom: string, cibles: Cible[]): string | null {
	let meilleur: string | null = null;
	let longueur = 0;
	for (const c of cibles) {
		for (const chemin of c.chemins) {
			const e = encoderChemin(chemin);
			if ((nom === e || nom.startsWith(e + '-')) && e.length > longueur) {
				meilleur = c.id;
				longueur = e.length;
			}
		}
	}
	return meilleur;
}

export interface DossierBrut {
	nom: string;
	chemin: string;
}

export async function listerDossiers(claude: string): Promise<DossierBrut[]> {
	const racine = join(claude, 'projects');
	try {
		const entrees = await readdir(racine, { withFileTypes: true });
		return entrees
			.filter((e) => e.isDirectory())
			.map((e) => ({ nom: e.name, chemin: join(racine, e.name) }));
	} catch {
		return [];
	}
}

/** Le dossier de travail d'un dossier de `projects`, d'après son transcript le plus récent. */
export async function dossierDeTravail(
	dossier: string
): Promise<{ cwd: string; modifie: number } | null> {
	const noms = await readdir(dossier).catch(() => []);
	const dates = await Promise.all(
		noms
			.filter((n) => n.endsWith('.jsonl'))
			.map(async (n) => {
				const chemin = join(dossier, n);
				return {
					chemin,
					m: await stat(chemin).then(
						(s) => s.mtimeMs,
						() => 0
					)
				};
			})
	);
	dates.sort((a, b) => b.m - a.m);
	for (const { chemin, m } of dates.slice(0, 3)) {
		const tete = await lireMorceau(chemin, 0, TETE).catch(() => '');
		const r = enregistrements(tete).find((x) => typeof x.cwd === 'string');
		if (r) return { cwd: r.cwd as string, modifie: m };
	}
	return null;
}

export async function lireSouvenirs(dossier: string): Promise<Souvenir[]> {
	const memoire = join(dossier, 'memory');
	let noms: string[];
	try {
		noms = (await readdir(memoire)).filter((n) => n.endsWith('.md') && n !== 'MEMORY.md');
	} catch {
		return [];
	}
	const souvenirs: Souvenir[] = [];
	for (const n of noms) {
		const chemin = join(memoire, n);
		try {
			const [texte, s] = await Promise.all([readFile(chemin, 'utf8'), stat(chemin)]);
			const { meta } = lireEntete(texte);
			souvenirs.push({
				chemin,
				nom: meta.name ?? n.replace(/\.md$/, ''),
				description: meta.description ?? '',
				type: meta['metadata.type'] ?? meta.type ?? null,
				modifie: s.mtimeMs
			});
		} catch {
			// Un fichier qui disparaît pendant la lecture : on passe.
		}
	}
	return souvenirs.sort((a, b) => b.modifie - a.modifie);
}

async function lireMorceau(chemin: string, depuis: number, longueur: number): Promise<string> {
	const f = await open(chemin, 'r');
	try {
		const tampon = Buffer.alloc(longueur);
		const { bytesRead } = await f.read(tampon, 0, longueur, depuis);
		return tampon.subarray(0, bytesRead).toString('utf8');
	} finally {
		await f.close();
	}
}

function enregistrements(morceau: string): Record<string, unknown>[] {
	const sortie: Record<string, unknown>[] = [];
	for (const ligne of morceau.split('\n')) {
		if (!ligne.startsWith('{')) continue;
		try {
			sortie.push(JSON.parse(ligne) as Record<string, unknown>);
		} catch {
			// La ligne coupée au bord du morceau.
		}
	}
	return sortie;
}

/** Un message pour l'affichage : sans codes de terminal (un log de CI collé), sur une ligne, borné. */
export function pourAffichage(texte: string, max = 500): string {
	return texte
		.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')
		.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '')
		.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, max);
}

/** Le texte d'un message de l'utilisateur, s'il en est un vrai (pas un résultat d'outil, pas une commande). */
export function texteHumain(r: Record<string, unknown>): string | null {
	if (r.type !== 'user' || r.isMeta || r.isSidechain) return null;
	const message = r.message as { content?: unknown } | undefined;
	let texte: string | null = null;
	if (typeof message?.content === 'string') texte = message.content;
	else if (Array.isArray(message?.content)) {
		const bloc = message.content.find((b: { type?: string }) => b?.type === 'text') as
			{ text?: string } | undefined;
		if (message.content.some((b: { type?: string }) => b?.type === 'tool_result')) return null;
		texte = bloc?.text ?? null;
	}
	if (!texte) return null;
	const t = texte.trim();
	if (!t || t.startsWith('<') || t.startsWith('Caveat:')) return null;
	return t;
}

const TETE = 256 * 1024;
const QUEUE = 512 * 1024;

export type CacheTranscripts = Map<string, { cle: string; transcript: Transcript }>;

/** Un transcript : sa tête (début, premier message, plateforme) et sa queue (dernier message). */
export async function lireTranscript(
	chemin: string,
	dossierClaude: string,
	cache: CacheTranscripts,
	complet: boolean
): Promise<Transcript | null> {
	let s;
	try {
		s = await stat(chemin);
	} catch {
		return null;
	}
	const cle = `${s.size}:${s.mtimeMs}:${complet}`;
	const connu = cache.get(chemin);
	if (connu && connu.cle === cle) return connu.transcript;

	const sessionId = chemin.slice(chemin.lastIndexOf('/') + 1).replace(/\.jsonl$/, '');
	const transcript: Transcript = {
		agent: 'claude',
		sessionId,
		chemin,
		debut: null,
		modifie: s.mtimeMs,
		taille: s.size,
		premierMessage: null,
		dernierMessage: null,
		plateforme: null,
		dossierClaude
	};
	if (complet) {
		try {
			for (const r of enregistrements(await lireMorceau(chemin, 0, TETE))) {
				if (transcript.debut === null && typeof r.timestamp === 'string') {
					const t = Date.parse(r.timestamp);
					if (!Number.isNaN(t)) transcript.debut = t;
				}
				if (transcript.premierMessage === null) {
					const t = texteHumain(r);
					if (t) {
						transcript.premierMessage = pourAffichage(t);
						transcript.plateforme =
							(r.clientPlatform as string | undefined) ??
							(r.entrypoint as string | undefined) ??
							null;
					}
				}
				if (transcript.debut !== null && transcript.premierMessage !== null) break;
			}
			const queue = enregistrements(await lireMorceau(chemin, Math.max(0, s.size - QUEUE), QUEUE));
			for (let i = queue.length - 1; i >= 0; i--) {
				const r = queue[i];
				const t =
					r.type === 'last-prompt' && typeof r.lastPrompt === 'string'
						? r.lastPrompt
						: texteHumain(r);
				if (t) {
					transcript.dernierMessage = pourAffichage(t);
					break;
				}
			}
		} catch {
			// Illisible : on garde ce que donne `stat`.
		}
	}
	cache.set(chemin, { cle, transcript });
	return transcript;
}

/** Les transcripts d'un dossier, du plus récent au plus ancien ; seuls les `lus` premiers sont ouverts. */
export async function lireTranscripts(
	dossier: string,
	nom: string,
	cache: CacheTranscripts,
	lus = 40
): Promise<Transcript[]> {
	let noms: string[];
	try {
		noms = (await readdir(dossier)).filter((n) => n.endsWith('.jsonl'));
	} catch {
		return [];
	}
	const dates = await Promise.all(
		noms.map(async (n) => {
			try {
				return { n, m: (await stat(join(dossier, n))).mtimeMs };
			} catch {
				return { n, m: 0 };
			}
		})
	);
	dates.sort((a, b) => b.m - a.m);
	const sortie: Transcript[] = [];
	for (const [i, { n }] of dates.entries()) {
		const t = await lireTranscript(join(dossier, n), nom, cache, i < lus);
		if (t) sortie.push(t);
	}
	return sortie;
}

export interface SessionBrute {
	pid: number;
	sessionId: string;
	kind: string | null;
	jobId: string | null;
	nom: string | null;
	cwd: string;
	statut: string | null;
	depuis: number | null;
	debut: number | null;
	bridge: string | null;
}

/** Le processus `pid` est-il encore celui qui a écrit le fichier ? (Un pid se recycle.) */
async function vivant(pid: number, procStart: unknown): Promise<boolean> {
	// Sans /proc (macOS), on sait seulement que le pid existe.
	if (process.platform !== 'linux') {
		try {
			process.kill(pid, 0);
			return true;
		} catch (e) {
			return (e as NodeJS.ErrnoException).code === 'EPERM';
		}
	}
	let stat: string;
	try {
		stat = await readFile(`/proc/${pid}/stat`, 'utf8');
	} catch {
		return false;
	}
	if (typeof procStart !== 'string') return true;
	// Le champ 22 (starttime) ; le nom du processus, entre parenthèses, peut contenir des espaces.
	const champs = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
	return champs[19] === procStart;
}

export async function lireSessionsVives(claude: string): Promise<SessionBrute[]> {
	const dossier = join(claude, 'sessions');
	let noms: string[];
	try {
		noms = (await readdir(dossier)).filter((n) => /^\d+\.json$/.test(n));
	} catch {
		return [];
	}
	const sessions: SessionBrute[] = [];
	for (const n of noms) {
		try {
			const r = JSON.parse(await readFile(join(dossier, n), 'utf8')) as Record<string, unknown>;
			const pid = Number(r.pid);
			if (!Number.isInteger(pid) || typeof r.cwd !== 'string' || typeof r.sessionId !== 'string')
				continue;
			if (!(await vivant(pid, r.procStart))) continue;
			sessions.push({
				pid,
				sessionId: r.sessionId,
				nom: typeof r.name === 'string' ? r.name : null,
				cwd: r.cwd,
				statut: typeof r.status === 'string' ? r.status : null,
				depuis: typeof r.statusUpdatedAt === 'number' ? r.statusUpdatedAt : null,
				debut: typeof r.startedAt === 'number' ? r.startedAt : null,
				bridge: typeof r.bridgeSessionId === 'string' ? r.bridgeSessionId : null,
				kind: typeof r.kind === 'string' ? r.kind : null,
				jobId: typeof r.jobId === 'string' ? r.jobId : null
			});
		} catch {
			// Un fichier en cours d'écriture : il sera lu au prochain appel.
		}
	}
	return sessions.sort((a, b) => (b.depuis ?? 0) - (a.depuis ?? 0));
}
