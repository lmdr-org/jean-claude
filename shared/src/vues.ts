import { colonneDe, estGeste, lireSuivi, type Case } from './suivi.ts';
import { lireDate } from './rubriques.ts';
import type {
	Action,
	NoteProjet,
	Projet,
	ResumeProjet,
	SessionVive,
	TicketTableau,
	VoieTableau
} from './types.ts';

/**
 * Ce que l'interface montre, calculé depuis un suivi lu : les actions et leurs comptes, le planning
 * d'un projet, la main courante. Rien ici ne touche au disque : le hub et la démonstration s'en servent.
 */

export function versAction(
	c: Case,
	source: Action['source'],
	fichier: string,
	relatif: string,
	modifie: number,
	projet: string,
	humains: string[]
): Action {
	return {
		...c,
		geste: estGeste(c, humains),
		bloquant: c.drapeaux.includes('bloquant'),
		source,
		fichier,
		relatif,
		modifie,
		projet
	};
}

/** Recompose ce qui dépend du suivi : l'état, le résumé, les actions et leurs compteurs. */
export function appliquerSuivi(
	p: Projet,
	actionsDocs: Action[],
	suivi: { texte: string; modifie: number } | null,
	humains: string[]
): Projet {
	const lu = suivi ? lireSuivi(suivi.texte) : null;
	const relatif = `${p.id}.md (suivi)`;
	const actions = trier([
		...(lu?.cases ?? [])
			.filter((c) => c.etat !== 'fait')
			.map((c) => versAction(c, 'suivi', p.fichierSuivi, relatif, suivi!.modifie, p.id, humains)),
		...actionsDocs
	]);
	return {
		...p,
		etat: lu?.meta.etat ?? null,
		resume: lu?.meta.resume ?? null,
		aUnSuivi: !!lu,
		suivi: lu
			? { meta: lu.meta, cases: lu.cases, journal: lu.journal, modifie: suivi!.modifie }
			: null,
		actions,
		derniereActivite: Math.max(p.derniereActivite ?? 0, suivi?.modifie ?? 0) || null,
		compteurs: {
			...p.compteurs,
			actionsOuvertes: actions.length,
			gestes: actions.filter((a) => a.geste).length,
			bloquants: actions.filter((a) => a.bloquant).length
		}
	};
}

export function resumer(p: Projet, sessions: SessionVive[]): ResumeProjet {
	const vives = sessions.filter((s) => s.projet === p.id).length;
	return {
		id: p.id,
		nom: p.nom,
		groupe: p.groupe,
		dossier: p.dossier,
		archive: p.archive,
		versionne: p.versionne,
		etat: p.etat,
		resume: p.resume,
		aUnSuivi: p.aUnSuivi,
		derniereActivite: p.derniereActivite,
		compteurs: { ...p.compteurs, sessionsVives: vives }
	};
}

/** Le suivi d'abord, les bloquants ensuite, puis le fichier le plus récemment touché. */
export function trier(actions: Action[]): Action[] {
	return actions.sort(
		(a, b) =>
			Number(b.source === 'suivi') - Number(a.source === 'suivi') ||
			Number(b.bloquant) - Number(a.bloquant) ||
			b.modifie - a.modifie ||
			a.fichier.localeCompare(b.fichier) ||
			a.ligne - b.ligne
	);
}

/** Des actions faites, le planning ne montre que les premières (les dernières cochées) et leur compte. */
const MAX_FAITES = 5;

/** Le planning d'un projet : ses actions par étape, dans l'ordre du fichier. */
export function voieDe(
	p: Projet,
	humains: string[],
	aUneMarche: (c: Case) => boolean
): VoieTableau {
	const { cases, modifie } = p.suivi!;
	const faites = cases.filter((c) => c.etat === 'fait');
	const montrees = [...cases.filter((c) => c.etat !== 'fait'), ...faites.slice(0, MAX_FAITES)];
	return {
		id: p.id,
		nom: p.nom,
		groupe: p.groupe,
		modifie,
		tickets: montrees.map((c): TicketTableau => ({
			id: c.id,
			ligne: c.ligne,
			texte: c.texte,
			colonne: colonneDe(c, humains),
			geste: estGeste({ ...c, section: c.rubrique }, humains),
			bloquant: c.drapeaux.includes('bloquant'),
			branche: c.branche,
			marche: c.etat !== 'fait' && aUneMarche(c)
		})),
		faites: faites.length,
		gestesFaits: faites.filter((c) => c.qui.some((q) => humains.includes(q))).length
	};
}

/** Les notes des journaux de tous les projets, les plus récentes d'abord. */
export function mainCourante(projets: Projet[], max = 30): NoteProjet[] {
	const notes: NoteProjet[] = [];
	for (const p of projets) {
		for (const [rang, n] of (p.suivi?.journal ?? []).entries()) {
			const { a, m, j } = lireDate(n.date);
			// À jour égal, l'ordre du fichier (la plus récente en tête) départage.
			notes.push({ ...n, projet: p.id, nom: p.nom, jour: Date.UTC(a, m - 1, j) - rang });
		}
	}
	return notes.sort((x, y) => y.jour - x.jour).slice(0, max);
}
