import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { watch, type FSWatcher } from 'node:fs';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import {
	ajouterAction,
	assurerIds,
	cocherAction,
	deplacerAction,
	ErreurSuivi,
	lierAction,
	modifierEntete,
	noter,
	nouveauSuivi,
	placeAction,
	remettreAction,
	retirerAction,
	verifierSuivi,
	exigerEtat,
	type NouvelleAction,
	type Place
} from '@jc/shared/ecriture.ts';
import { selon } from '@jc/shared/langue.ts';
import { ecrireEtat, normaliserMeta, TITRES } from '@jc/shared/rubriques.ts';
import { lireEntete, type Colonne, type EtatCase } from '@jc/shared/suivi.ts';
import type { Etat } from './etat.ts';

/**
 * Le seul à écrire dans le dépôt de suivi. Une écriture à la fois (verrou), écrite d'un coup
 * (fichier temporaire puis renommage), puis un commit de ce seul fichier ; les pushs sont
 * regroupés. L'interface et les sessions (MCP) passent toutes par ici.
 */

export interface Qui {
	/** `interface`, `session <id>`, `mcp`… : la fin du message de commit. */
	par: string;
}

function git(dossier: string, args: string[]): Promise<{ ok: boolean; sortie: string }> {
	return new Promise((ok) => {
		execFile('git', ['-C', dossier, ...args], { timeout: 60_000 }, (err, stdout, stderr) =>
			ok({ ok: !err, sortie: (stdout + stderr).trim() })
		);
	});
}

/** Ce qu'il faut pour annuler un déplacement : la place d'avant, et la ligne qu'il a écrite. */
interface Deplacement {
	projet: string;
	action: string;
	avant: Place;
	apres: string;
}

/** Les derniers déplacements annulables ; au-delà, l'historique git du suivi. */
const MAX_DEPLACEMENTS = 50;

const sansSuivi = (id: string) =>
	new ErreurSuivi(
		`le projet ${id} n'a pas encore de suivi`,
		`the project ${id} has no tracking file yet`
	);

export class Ecrivain {
	private readonly etat: Etat;
	private verrou: Promise<unknown> = Promise.resolve();
	private minuteriePush: NodeJS.Timeout | null = null;
	private surveillant: FSWatcher | null = null;
	private ecritsParNous = new Map<string, number>();
	private deplacements = new Map<string, Deplacement>();
	readonly pousser: boolean;
	readonly delaiPush: number;

	constructor(etat: Etat, options: { pousser?: boolean; delaiPush?: number } = {}) {
		this.etat = etat;
		this.pousser = options.pousser ?? true;
		this.delaiPush = options.delaiPush ?? 30_000;
	}

	private get dossier(): string {
		return this.etat.config.suivi;
	}

	private get humain() {
		return this.etat.registre;
	}

	/** Les messages de commit : dans la langue des suivis. */
	private get t() {
		return selon(this.humain.langue);
	}

	/** Le nom d'une étape dans les messages de commit. */
	private nomDe(c: Colonne): string {
		if (c === 'a-toi') return this.humain.gestes;
		return c === 'a-verifier' ? this.t('à vérifier', 'to verify') : TITRES[c][this.humain.langue];
	}

	/** Un projet connu, sinon une erreur que la session ou l'interface peut lire. */
	private projet(id: string) {
		const p = this.etat.parId.get(id);
		if (!p) {
			throw new ErreurSuivi(
				`projet inconnu « ${id} » (l'outil \`projets\` les liste)`,
				`unknown project "${id}" (the \`projects\` tool lists them)`
			);
		}
		return p;
	}

	private exclusif<T>(f: () => Promise<T>): Promise<T> {
		const suite = this.verrou.then(f, f);
		this.verrou = suite.catch(() => undefined);
		return suite;
	}

	/**
	 * Lit le suivi, le transforme, pose les identifiants manquants, vérifie, écrit, commite.
	 * `transformer` reçoit `null` quand le suivi n'existe pas encore.
	 */
	private modifier<T>(
		id: string,
		qui: Qui,
		transformer: (texte: string | null) => { texte: string; message: string; valeur: T }
	): Promise<T> {
		return this.exclusif(async () => {
			const p = this.projet(id);
			const fichier = p.fichierSuivi;
			const avant = await readFile(fichier, 'utf8').catch((e: NodeJS.ErrnoException) => {
				if (e.code === 'ENOENT') return null;
				throw e;
			});
			const r = transformer(avant);
			let texte = modifierEntete(r.texte, { projet: id }, this.humain.langue);
			texte = assurerIds(texte).texte;
			verifierSuivi(texte, id);
			if (texte === avant) return r.valeur;

			const temporaire = join(this.dossier, `.${basename(fichier)}.${process.pid}.tmp`);
			await writeFile(temporaire, texte);
			await rename(temporaire, fichier);
			this.ecritsParNous.set(basename(fichier), Date.now());
			const signature = this.t(
				`Par ${qui.par}, via Jean-Claude.`,
				`By ${qui.par}, through Jean-Claude.`
			);
			await this.commiter(fichier, `docs(${id}): ${r.message}\n\n${signature}`);
			await this.etat.relireSuivi(id);
			return r.valeur;
		});
	}

	private async commiter(fichier: string, message: string): Promise<void> {
		const nom = basename(fichier);
		const ajout = await git(this.dossier, ['add', '--', nom]);
		const commit =
			ajout.ok && (await git(this.dossier, ['commit', '-q', '-m', message, '--', nom]));
		if (!commit || !commit.ok) {
			console.error(`commit du suivi raté (${nom}) :`, commit ? commit.sortie : ajout.sortie);
			return;
		}
		this.planifierPush();
	}

	private planifierPush(): void {
		if (!this.pousser) return;
		if (this.minuteriePush) clearTimeout(this.minuteriePush);
		this.minuteriePush = setTimeout(() => {
			this.minuteriePush = null;
			void this.exclusif(async () => {
				const r = await git(this.dossier, ['push', '-q']);
				if (!r.ok) console.error('push du suivi raté, nouvel essai au prochain commit :', r.sortie);
			});
		}, this.delaiPush);
		this.minuteriePush.unref();
	}

	/** Au démarrage : des commits laissés sans push (un redémarrage pendant l'attente) repartent. */
	async rattraper(): Promise<number> {
		const r = await git(this.dossier, ['rev-list', '--count', '@{upstream}..HEAD']);
		const enAvance = r.ok ? Number(r.sortie) || 0 : 0;
		if (enAvance > 0) this.planifierPush();
		return enAvance;
	}

	/** Les retouches à la main (un éditeur, un `git pull`) sont relues sans attendre le passage. */
	surveiller(): void {
		const attente = new Map<string, NodeJS.Timeout>();
		try {
			this.surveillant = watch(this.dossier, (_type, nom) => {
				if (!nom || !nom.endsWith('.md') || nom.startsWith('.')) {
					if (nom === 'projets.yaml') void this.etat.rafraichir();
					return;
				}
				// Nos propres écritures sont déjà relues.
				if (Date.now() - (this.ecritsParNous.get(nom) ?? 0) < 2000) return;
				clearTimeout(attente.get(nom));
				attente.set(
					nom,
					setTimeout(() => void this.etat.relireSuivi(nom.replace(/\.md$/, '')), 300)
				);
			});
		} catch (e) {
			console.error('surveillance du dépôt de suivi impossible :', e);
		}
	}

	arreter(): void {
		this.surveillant?.close();
		if (this.minuteriePush) clearTimeout(this.minuteriePush);
	}

	// Les opérations, telles que l'API et le MCP les offrent.

	ajouter(id: string, a: NouvelleAction & { section?: string }, qui: Qui): Promise<string> {
		return this.modifier(id, qui, (texte) => {
			const base = texte ?? nouveauSuivi({ projet: id, nom: this.projet(id).nom }, this.humain);
			const r = ajouterAction(base, a, this.humain);
			return {
				texte: r.texte,
				message: this.t(`ajouter « ${court(a.texte)} »`, `add "${court(a.texte)}"`),
				valeur: r.id
			};
		});
	}

	cocher(
		id: string,
		action: string,
		etat: EtatCase,
		preuve: string | null,
		qui: Qui
	): Promise<void> {
		return this.modifier(id, qui, (texte) => {
			if (texte === null) throw sansSuivi(id);
			const verbe =
				etat === 'fait'
					? this.t('cocher', 'check')
					: etat === 'a-verifier'
						? this.t('à vérifier', 'to verify')
						: this.t('rouvrir', 'reopen');
			return {
				texte: cocherAction(texte, action, etat, this.humain, preuve),
				message: `${verbe} ^${action}`,
				valeur: undefined
			};
		});
	}

	/** Change une action d'étape ; rend la clé qui permet de l'annuler. */
	async deplacer(
		id: string,
		action: string,
		vers: Colonne,
		preuve: string | null,
		qui: Qui
	): Promise<string> {
		const cle = randomUUID();
		const d = await this.modifier(id, qui, (texte) => {
			if (texte === null) throw sansSuivi(id);
			const avant = placeAction(texte, action);
			const neuf = deplacerAction(texte, action, vers, this.humain, preuve);
			return {
				texte: neuf,
				message: this.t(
					`déplacer ^${action} dans « ${this.nomDe(vers)} »`,
					`move ^${action} to "${this.nomDe(vers)}"`
				),
				valeur: { projet: id, action, avant, apres: placeAction(neuf, action).ligne }
			};
		});
		this.deplacements.set(cle, d);
		for (const vieille of this.deplacements.keys()) {
			if (this.deplacements.size <= MAX_DEPLACEMENTS) break;
			this.deplacements.delete(vieille);
		}
		return cle;
	}

	/** Remet l'action où elle était, sauf si quelqu'un (une session) l'a changée depuis. */
	async annuler(id: string, action: string, cle: string, qui: Qui): Promise<void> {
		const d = this.deplacements.get(cle);
		if (!d || d.projet !== id || d.action !== action) {
			throw new ErreurSuivi(
				'ce déplacement ne s’annule plus : déplace l’action à la main',
				'this move can no longer be undone: move the action by hand'
			);
		}
		await this.modifier(id, qui, (texte) => {
			if (texte === null) throw sansSuivi(id);
			if (placeAction(texte, action).ligne !== d.apres) {
				throw new ErreurSuivi(
					`^${action} a changé depuis : déplace-la à la main`,
					`^${action} has changed since: move it by hand`
				);
			}
			return {
				texte: remettreAction(texte, action, d.avant, this.humain),
				message: this.t(`annuler le déplacement de ^${action}`, `undo the move of ^${action}`),
				valeur: undefined
			};
		});
		this.deplacements.delete(cle);
	}

	lier(id: string, action: string, lien: string | null, qui: Qui): Promise<void> {
		return this.modifier(id, qui, (texte) => {
			if (texte === null) throw sansSuivi(id);
			return {
				texte: lierAction(texte, action, lien),
				message: lien
					? this.t(`lier ^${action} à sa marche à suivre`, `link ^${action} to its instructions`)
					: this.t(`délier ^${action}`, `unlink ^${action}`),
				valeur: undefined
			};
		});
	}

	retirer(id: string, action: string, raison: string, qui: Qui): Promise<void> {
		return this.modifier(id, qui, (texte) => {
			if (texte === null) throw sansSuivi(id);
			return {
				texte: retirerAction(texte, action),
				message: `${this.t('retirer', 'remove')} ^${action} (${court(raison)})`,
				valeur: undefined
			};
		});
	}

	noter(id: string, note: string, qui: Qui): Promise<void> {
		return this.modifier(id, qui, (texte) => {
			const base = texte ?? nouveauSuivi({ projet: id, nom: this.projet(id).nom }, this.humain);
			return {
				texte: noter(base, note, this.humain),
				message: this.t(`noter « ${court(note)} »`, `note "${court(note)}"`),
				valeur: undefined
			};
		});
	}

	changerEtat(id: string, valeurs: { etat?: string; resume?: string }, qui: Qui): Promise<void> {
		return this.modifier(id, qui, (texte) => {
			const etat = valeurs.etat === undefined ? undefined : exigerEtat(valeurs.etat);
			const base = texte ?? nouveauSuivi({ projet: id, nom: this.projet(id).nom }, this.humain);
			// Le message ne nomme que ce qui change : l'interface renvoie toujours les deux champs.
			const meta = normaliserMeta(lireEntete(base).meta);
			const parties = [
				etat !== undefined &&
					etat !== meta.etat &&
					this.t(`état ${etat}`, `status ${ecrireEtat(etat, 'en')}`),
				valeurs.resume !== undefined &&
					valeurs.resume.trim() !== (meta.resume ?? '') &&
					this.t('résumé', 'summary')
			].filter(Boolean);
			return {
				texte: modifierEntete(base, { etat, resume: valeurs.resume }, this.humain.langue),
				message: parties.join(', ') || this.t('en-tête', 'front matter'),
				valeur: undefined
			};
		});
	}

	/** Écrit un suivi entier : l'amorçage. Refuse d'écraser un suivi existant sans `remplacer`. */
	ecrireTout(id: string, markdown: string, remplacer: boolean, qui: Qui): Promise<void> {
		return this.modifier(id, qui, (texte) => {
			if (texte !== null && !remplacer) {
				throw new ErreurSuivi(
					`le projet ${id} a déjà un suivi : le modifier action par action, ou \`remplacer\``,
					`the project ${id} already has a tracking file: change it action by action, or \`replace\``
				);
			}
			return {
				texte: markdown,
				message:
					texte === null
						? this.t('amorcer le suivi', 'write the first version')
						: this.t('réécrire le suivi', 'rewrite the tracking file'),
				valeur: undefined
			};
		});
	}
}

function court(texte: string): string {
	const t = texte.replace(/\s+/g, ' ').trim();
	return t.length > 40 ? t.slice(0, 39) + '…' : t;
}
