import {
	consigneDAmorcage,
	consigneDeDepart,
	consigneDeMarche,
	nomDAmorcage,
	nomDeMarche,
	nomDeSession
} from '@jc/shared/consignes.ts';
import type { Langue } from '@jc/shared/langue.ts';
import type { ButLancement, Lancement } from '@jc/shared/types.ts';
import { court } from './config.ts';
import type { Ecrivain } from './ecrivain.ts';
import type { Etat } from './etat.ts';
import { ErreurLancement, verifierMode } from './sessions.ts';

/** D'une action du suivi à une session d'arrière-plan, chez l'agent choisi. */

/** Qui écrit dans un suivi depuis l'interface, pour le message de commit. */
export const auteurInterface = (langue: Langue) => ({
	par: langue === 'en' ? 'the interface' : "l'interface"
});

/** Ce qui serait lancé : l'agent, le dossier (de confiance), le nom, la consigne. Rien n'est lancé. */
export async function preparer(
	etat: Etat,
	projetId: string,
	actionId: string | null,
	but: ButLancement = 'mener',
	idAgent: string | null = null
): Promise<Lancement> {
	const agent = etat.agents.choisir(idAgent);
	const p = etat.parId.get(projetId);
	if (!p) throw new ErreurLancement('projet inconnu', 'unknown project', 404);
	const action = actionId ? (p.suivi?.cases.find((c) => c.id === actionId) ?? null) : null;
	if (actionId && !action)
		throw new ErreurLancement(
			`aucune action ^${actionId} dans le suivi de ${projetId}`,
			`no action ^${actionId} in the tracking file of ${projetId}`,
			404
		);

	// Le worktree de la branche de l'action d'abord, puis le dossier du projet.
	const checkouts = p.depots.flatMap((d) => d.checkouts);
	const worktree = action?.branche
		? checkouts.find((c) => c.branche === action.branche)?.chemin
		: undefined;
	const candidats = [...(worktree && worktree !== p.dossier ? [worktree] : []), p.dossier];
	const dossier = await agent.choisirDossier(
		candidats,
		etat.projets.map((x) => x.dossier)
	);
	const brancheHorsDossier = action?.branche && dossier !== worktree ? action.branche : null;

	const aLancer = action && {
		id: action.id!,
		texte: action.texte,
		section: action.section,
		lien: action.lien,
		branche: action.branche
	};
	const ecrire = but === 'marche' && aLancer;
	if (but === 'marche' && !aLancer)
		throw new ErreurLancement(
			'une marche à suivre : de quelle action ?',
			'instructions: for which action?'
		);

	if (but === 'amorcer' && p.suivi)
		throw new ErreurLancement(
			`${p.id} a déjà un suivi : le tenir action par action`,
			`${p.id} already has a tracking file: keep it action by action`,
			409
		);

	const pour = { id: p.id, nom: p.nom, fichierSuivi: court(p.fichierSuivi) };
	const ou = court(dossier ?? p.dossier);
	const { langue } = etat.registre;
	return {
		projet: p.id,
		action: actionId,
		agent: agent.id,
		dossier,
		candidats,
		branche: action?.branche ?? null,
		nom: nomDeSession(
			p.id,
			but === 'amorcer'
				? nomDAmorcage(langue)
				: ecrire
					? nomDeMarche(ecrire.texte, langue)
					: (action?.texte ?? null)
		),
		consigne:
			but === 'amorcer'
				? consigneDAmorcage(pour, ou, etat.registre)
				: ecrire
					? consigneDeMarche(pour, ecrire, ou, etat.registre)
					: consigneDeDepart(pour, aLancer || null, ou, brancheHorsDossier, langue),
		modes: [...agent.modes],
		mode: agent.mode,
		modeles: await agent.modeles(dossier)
	};
}

export async function lancerDepuis(
	etat: Etat,
	ecrivain: Ecrivain,
	demande: {
		projet: string;
		action: string | null;
		but?: ButLancement;
		agent?: string;
		mode?: string;
		modele?: string;
		consigne?: string;
	}
): Promise<{ jobId: string; nom: string; dossier: string }> {
	const agent = etat.agents.choisir(demande.agent);
	const prep = await preparer(etat, demande.projet, demande.action, demande.but, agent.id);
	if (!prep.dossier) throw agent.sansDossier(prep.candidats[prep.candidats.length - 1]);
	const mode = demande.mode ?? agent.mode;
	verifierMode(mode, agent.modes);
	const modele = demande.modele?.trim() || null;
	const consigne = (demande.consigne?.trim() || prep.consigne).slice(0, 8000);

	const r = await agent.lancer({ dossier: prep.dossier, nom: prep.nom, mode, modele, consigne });
	// La main courante du projet garde la trace du lancement ; sans suivi, une note le créerait, vide,
	// à la place de celui que la session vient écrire.
	if (etat.parId.get(prep.projet)?.suivi) {
		const { langue } = etat.registre;
		// Claude Code sans autre précision : la note reste ce qu'elle a toujours été.
		const ou = `(${[
			agent.id === 'claude' ? '' : agent.nom,
			modele && (langue === 'en' ? `model ${modele}` : `modèle ${modele}`),
			`mode ${mode}`,
			court(prep.dossier)
		]
			.filter(Boolean)
			.join(', ')})`;
		await ecrivain
			.noter(
				prep.projet,
				langue === 'en'
					? `Session "${r.nom}" started${prep.action ? ` on ^${prep.action}` : ''} ${ou}`
					: `Session « ${r.nom} » lancée${prep.action ? ` sur ^${prep.action}` : ''} ${ou}`,
				auteurInterface(langue)
			)
			.catch((e) => console.error('note de lancement impossible :', e));
	}
	return { jobId: r.jobId, nom: r.nom, dossier: prep.dossier };
}
