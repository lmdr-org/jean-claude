import { existsSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import type { Transcript } from '@jc/shared/types.ts';
import { pourAffichage } from './claude.ts';

/**
 * Les sessions qu'OpenCode garde dans sa base SQLite, en lecture seule : l'historique d'un projet.
 *
 * Comme `~/.claude`, son format n'est pas documenté. Relevé le 24/12/2026, `data` étant du JSON :
 * - 1.18 : `session` (`directory`, `title`, `parent_id` pour un sous-agent), `message` et `part` ;
 * - 2.6 : `session_v2`, mêmes colonnes, et `session_message`, dans le même fichier.
 * Une base passée de l'une à l'autre peut avoir les deux. Tout ce qui ne va pas donne une liste vide,
 * jamais une panne.
 */

/** Seules les dernières sont ouvertes : les autres n'ont que leur titre. */
const LUES = 200;

type Ordre = 'asc' | 'desc';

/** Le premier ou le dernier message de la personne, selon la table de la session. */
const MESSAGES: Record<string, (ordre: Ordre) => string> = {
	session_v2: (ordre) => `select json_extract(data, '$.text') as texte from session_message
		where session_id = ? and type = 'user' order by seq ${ordre} limit 1`,
	session: (ordre) => `select json_extract(p.data, '$.text') as texte
		from message m join part p on p.message_id = m.id
		where m.session_id = ? and json_extract(m.data, '$.role') = 'user'
			and json_extract(p.data, '$.type') = 'text'
			and coalesce(json_extract(p.data, '$.synthetic'), 0) = 0
		order by m.time_created ${ordre}, p.id ${ordre} limit 1`
};

/** Les tables de sessions de cette base, la plus récente d'abord. */
function tables(db: DatabaseSync): string[] {
	const la = db.prepare(`select 1 from sqlite_master where type = 'table' and name = ?`);
	return Object.keys(MESSAGES).filter((t) => la.get(t));
}

export class BaseOpenCode {
	private readonly chemin: string;
	private readonly cache = new Map<string, Transcript>();
	private panne: string | null = null;

	constructor(chemin: string) {
		this.chemin = chemin;
	}

	/** Toutes les sessions, les plus récentes d'abord ; `dossierClaude` porte leur dossier de travail. */
	async transcripts(): Promise<Transcript[]> {
		return this.ouvrir((db) => {
			const lignes = tables(db).flatMap((table) =>
				db
					.prepare(
						`select id, directory, title, time_created, time_updated, '${table}' as source
							from ${table} where parent_id is null`
					)
					.all()
			) as Record<string, unknown>[];
			// Reprise de l'ancienne table, une session n'y compte qu'une fois.
			const vues = new Set<unknown>();
			return lignes
				.filter((l) => !vues.has(l.id) && vues.add(l.id))
				.sort((a, b) => Number(b.time_updated) - Number(a.time_updated))
				.map((l, i) => this.transcript(db, l, i < LUES));
		}, []);
	}

	/** Le dernier message envoyé à une session. */
	async dernierMessage(id: string): Promise<string | null> {
		return this.ouvrir((db) => {
			for (const t of tables(db)) {
				const texte = dire(db, MESSAGES[t]('desc'), id);
				if (texte) return texte;
			}
			return null;
		}, null);
	}

	private transcript(db: DatabaseSync, l: Record<string, unknown>, lue: boolean): Transcript {
		const id = String(l.id);
		const modifie = Number(l.time_updated);
		const connu = this.cache.get(id);
		if (connu?.modifie === modifie) return connu;
		const messages = MESSAGES[String(l.source)];
		const titre = typeof l.title === 'string' ? pourAffichage(l.title) : null;
		const t: Transcript = {
			agent: 'opencode',
			sessionId: id,
			chemin: `opencode:${id}`,
			debut: Number(l.time_created) || null,
			modifie,
			taille: 0,
			premierMessage: (lue && dire(db, messages('asc'), id)) || titre,
			dernierMessage: lue ? dire(db, messages('desc'), id) : null,
			plateforme: 'opencode',
			dossierClaude: String(l.directory ?? '')
		};
		if (lue) this.cache.set(id, t);
		return t;
	}

	private async ouvrir<T>(f: (db: DatabaseSync) => T, sinon: T): Promise<T> {
		if (!existsSync(this.chemin)) return sinon;
		let db: DatabaseSync | null = null;
		try {
			const { DatabaseSync } = await import('node:sqlite');
			db = new DatabaseSync(this.chemin, { readOnly: true });
			const r = f(db);
			this.panne = null;
			return r;
		} catch (e) {
			// Relue à chaque passage : la même panne ne se dit qu'une fois.
			const raison = (e as Error).message;
			if (raison !== this.panne) console.error('sessions OpenCode illisibles :', raison);
			this.panne = raison;
			return sinon;
		} finally {
			db?.close();
		}
	}
}

function dire(db: DatabaseSync, requete: string, id: string): string | null {
	const l = db.prepare(requete).get(id) as { texte?: unknown } | undefined;
	return typeof l?.texte === 'string' ? pourAffichage(l.texte) || null : null;
}
