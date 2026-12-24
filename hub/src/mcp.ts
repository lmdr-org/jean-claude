import { readFile } from 'node:fs/promises';
import { ErreurSuivi } from '@jc/shared/ecriture.ts';
import { messageDe, selon, type Langue } from '@jc/shared/langue.ts';
import { ecrireCase, ecrireEtat, etatDeCase, nomsDeCases } from '@jc/shared/rubriques.ts';
import type { EtatCase } from '@jc/shared/suivi.ts';
import { rattacher, encoderChemin } from './claude.ts';
import { court } from './config.ts';
import { contexteComplet } from './contexte.ts';
import type { Ecrivain } from './ecrivain.ts';
import type { Etat } from './etat.ts';
import { lireMarche } from './marche.ts';
import { champsDe, nomme, outilDe, textesMcp } from './mcp-textes.ts';

/**
 * Le serveur MCP `suivi`, en JSON-RPC sans état sur HTTP (POST /mcp), comme celui de Memoria :
 * pas de session, pas de flux. Il n'écoute que la boucle locale : seules les sessions de cette
 * machine l'atteignent.
 */

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

type Json = Record<string, unknown>;

const texte = (t: string, isError = false) => ({
	content: [{ type: 'text', text: t }],
	...(isError ? { isError } : {})
});
const chaine = (x: unknown) => (typeof x === 'string' ? x : undefined);
const tableau = (x: unknown) =>
	Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string') : undefined;

function exiger(args: Json, cle: string): string {
	const v = chaine(args[cle])?.trim();
	if (!v) throw new ErreurSuivi(`il manque \`${cle}\``, `\`${nomme(cle, 'en')}\` is missing`);
	return v;
}

/** Ce qui manque au lien d'une action pour qu'on y lise sa marche à suivre ; `null` si rien. */
async function manque(etat: Etat, projet: string, id: string): Promise<string | null> {
	const t = selon(etat.registre.langue);
	const p = etat.parId.get(projet);
	const c = p?.suivi?.cases.find((x) => x.id === id);
	if (!p || !c) return null;
	const m = await lireMarche(etat.contexteMarche, p, c);
	switch (m.sorte) {
		case 'section':
		case 'url':
			return null;
		case 'sans-lien':
			return t('pas de lien', 'no link');
		case 'perdu':
			return t(
				`\`${c.lien}\` ne mène à aucun fichier connu`,
				`\`${c.lien}\` leads to no known file`
			);
		case 'runbook':
			return c.lien?.includes('#')
				? t(
						`pas de section \`#${c.lien.split('#')[1]}\` dans ${m.source?.relatif}`,
						`no section \`#${c.lien.split('#')[1]}\` in ${m.source?.relatif}`
					)
				: t(
						`le lien mène au runbook entier, pas à une section`,
						`the link leads to the whole runbook, not to a section`
					);
	}
}

/** Qui écrit, pour le message de commit : l'agent se nomme dans son `User-Agent`. */
function auteur(client: string, langue: Langue): { par: string } {
	const agent = /claude/i.test(client) ? 'Claude Code' : /opencode/i.test(client) ? 'OpenCode' : '';
	return {
		par:
			langue === 'en'
				? `${/^[AO]/.test(agent) ? 'an' : 'a'} ${agent ? agent + ' ' : ''}session (MCP)`
				: `une session ${agent ? agent + ' ' : ''}(MCP)`
	};
}

async function appeler(etat: Etat, ecrivain: Ecrivain, client: string, nom: string, brut: Json) {
	const { langue } = etat.registre;
	const t = selon(langue);
	const PAR = auteur(client, langue);
	const args = champsDe(brut);
	switch (outilDe(nom)) {
		case 'projets': {
			const cwd = chaine(args.cwd);
			let liste = etat.projets.filter((p) => !p.archive);
			if (cwd) {
				const cibles = etat.projets.map((p) => ({
					id: p.id,
					chemins: [p.dossier, ...p.depots.flatMap((d) => d.checkouts.map((c) => c.chemin))]
				}));
				const id = rattacher(encoderChemin(cwd.replace(/\/+$/, '')), cibles);
				liste = etat.projets.filter((p) => p.id === id);
				if (!liste.length)
					return texte(
						t(`Aucun projet suivi ne contient ${cwd}.`, `No tracked project contains ${cwd}.`)
					);
			}
			const g = chaine(args.groupe);
			if (g) liste = liste.filter((p) => p.groupe === g);
			return texte(
				liste
					.map(
						(p) =>
							`${p.id} — ${p.nom} [${p.groupe}] ${p.etat ? ecrireEtat(p.etat, langue) : p.aUnSuivi ? '' : t('pas de suivi', 'not tracked')}${p.resume ? t(' : ', ': ') + p.resume : ''}`
					)
					.join('\n')
			);
		}
		case 'lire': {
			const id = exiger(args, 'projet');
			const p = etat.parId.get(id);
			if (!p) throw new ErreurSuivi(`projet inconnu « ${id} »`, `unknown project "${id}"`);
			const suivi = await readFile(p.fichierSuivi, 'utf8').catch(() => null);
			return texte(contexteComplet(etat.projet(id, await etat.sessions())!, suivi, langue));
		}
		case 'ajouter': {
			const id = exiger(args, 'projet');
			const nouvel = await ecrivain.ajouter(
				id,
				{
					texte: exiger(args, 'texte'),
					section: chaine(args.section),
					qui: tableau(args.qui),
					drapeaux: args.bloquant === true ? ['bloquant'] : [],
					branche: chaine(args.branche),
					lien: chaine(args.lien)
				},
				PAR
			);
			// Un geste sans marche à suivre oblige à la chercher : on la réclame tout de suite.
			const geste = etat.parId.get(id)?.actions.find((a) => a.id === nouvel)?.geste;
			const trou = geste ? await manque(etat, id, nouvel) : null;
			return texte(
				t(`Ajoutée : ^${nouvel}`, `Added: ^${nouvel}`) +
					(trou
						? t(
								`\nCe geste n'a pas de marche à suivre (${trou}). Si la ligne ne suffit pas à ${etat.registre.nom}, écris la section dans un runbook (les commandes exactes), puis \`lier\` ^${nouvel} à \`runbooks/x.md#la-section\`.`,
								`\nThis step has no instructions (${trou}). If the line is not enough for ${etat.registre.nom}, write the section in a runbook (the exact commands), then \`link\` ^${nouvel} to \`runbooks/x.md#the-section\`.`
							)
						: '')
			);
		}
		case 'lier': {
			const id = exiger(args, 'projet');
			const action = exiger(args, 'id').replace(/^\^/, '');
			await ecrivain.lier(id, action, exiger(args, 'lien'), PAR);
			const trou = await manque(etat, id, action);
			return texte(
				t(
					`^${action} liée.${trou ? ` Attention : ${trou}.` : ' La section se lit.'}`,
					`^${action} linked.${trou ? ` Careful: ${trou}.` : ' The section can be read.'}`
				)
			);
		}
		case 'cocher': {
			const dit = chaine(args.etat) ?? 'fait';
			const e = etatDeCase(dit) as EtatCase;
			if (!nomsDeCases('fr').includes(e))
				throw new ErreurSuivi(`état inconnu « ${dit} »`, `unknown state "${dit}"`);
			const action = exiger(args, 'id').replace(/^\^/, '');
			await ecrivain.cocher(exiger(args, 'projet'), action, e, chaine(args.preuve) ?? null, PAR);
			return texte(t(`^${action} : ${e}.`, `^${action}: ${ecrireCase(e, 'en')}.`));
		}
		case 'retirer': {
			const action = exiger(args, 'id').replace(/^\^/, '');
			await ecrivain.retirer(exiger(args, 'projet'), action, exiger(args, 'raison'), PAR);
			return texte(t(`^${action} retirée.`, `^${action} removed.`));
		}
		case 'etat': {
			const id = exiger(args, 'projet');
			const valeurs = { etat: chaine(args.etat), resume: chaine(args.resume) };
			if (valeurs.etat === undefined && valeurs.resume === undefined)
				throw new ErreurSuivi(
					'rien à changer : `etat` ou `resume`',
					'nothing to change: `status` or `summary`'
				);
			await ecrivain.changerEtat(id, valeurs, PAR);
			return texte(t('Enregistré.', 'Saved.'));
		}
		case 'noter': {
			await ecrivain.noter(exiger(args, 'projet'), exiger(args, 'texte'), PAR);
			return texte(t('Noté.', 'Noted.'));
		}
		case 'ecrire_suivi': {
			const id = exiger(args, 'projet');
			await ecrivain.ecrireTout(id, exiger(args, 'markdown'), args.remplacer === true, PAR);
			const p = etat.parId.get(id)!;
			const n = p.suivi?.cases.length ?? 0;
			return texte(
				t(`Suivi de ${id} enregistré : ${n} actions.`, `Tracking of ${id} saved: ${n} actions.`)
			);
		}
		default:
			return null;
	}
}

export interface Reponse {
	statut: number;
	corps: unknown;
}

const rpc = (id: unknown, result: unknown): Reponse => ({
	statut: 200,
	corps: { jsonrpc: '2.0', id, result }
});
const erreurRpc = (id: unknown, code: number, message: string, statut = 200): Reponse => ({
	statut,
	corps: { jsonrpc: '2.0', id: id ?? null, error: { code, message } }
});

export async function traiterMcp(
	etat: Etat,
	ecrivain: Ecrivain,
	version: string,
	client: string,
	message: unknown
): Promise<Reponse | null> {
	const { langue } = etat.registre;
	const t = selon(langue);
	const textes = () => textesMcp(etat.registre, court(etat.config.suivi));
	if (Array.isArray(message))
		return erreurRpc(
			null,
			-32600,
			t('Les lots ne sont pas pris en charge', 'Batches are not supported'),
			400
		);
	const msg = message as Json | null;
	if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return null;
	const { id, method } = msg;
	const params = (msg.params ?? {}) as Json;
	// Une notification (sans id) n'attend pas de réponse.
	if (id === undefined || id === null) return null;

	switch (method) {
		case 'initialize': {
			const demandee = chaine(params.protocolVersion);
			return rpc(id, {
				protocolVersion: demandee && VERSIONS.includes(demandee) ? demandee : VERSIONS[0],
				capabilities: { tools: { listChanged: false } },
				serverInfo: { name: 'suivi', title: textes().titre, version },
				instructions: textes().instructions
			});
		}
		case 'ping':
			return rpc(id, {});
		case 'tools/list':
			return rpc(id, { tools: textes().outils });
		case 'tools/call': {
			const nom = chaine(params.name) ?? '';
			try {
				const r = await appeler(etat, ecrivain, client, nom, (params.arguments ?? {}) as Json);
				return r
					? rpc(id, r)
					: erreurRpc(id, -32602, t(`Outil inconnu : ${nom}`, `Unknown tool: ${nom}`));
			} catch (e) {
				if (e instanceof ErreurSuivi) return rpc(id, texte(messageDe(e, langue), true));
				console.error('outil MCP', nom, e);
				return rpc(
					id,
					texte(`${t('Erreur interne :', 'Internal error:')} ${messageDe(e, langue)}`, true)
				);
			}
		}
		default:
			return erreurRpc(id, -32601, t(`Méthode inconnue : ${method}`, `Unknown method: ${method}`));
	}
}
