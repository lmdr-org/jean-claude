/**
 * Écrire un fichier de suivi, sans le réécrire : chaque fonction prend le texte et en rend
 * un autre où seules les lignes concernées ont changé. Ce qu'un humain a écrit autour
 * (paragraphes, sous-titres, mise en forme) reste tel quel.
 */

import {
	estGeste,
	lireCase,
	lireEntete,
	MARQUES,
	masquerCode,
	type Colonne,
	type EtatCase
} from './suivi.ts';
import { titreGestes, type Humain } from './humain.ts';
import { ErreurDite, LANGUES } from './langue.ts';
import {
	CLES,
	DATE,
	ecrireDate,
	ecrireDrapeau,
	ecrireEtat,
	etatDe,
	ETATS_PROJET,
	normaliserMeta,
	plat,
	rubriqueDe,
	TITRES,
	type Cle,
	type Rubrique
} from './rubriques.ts';

export { ETATS_PROJET } from './rubriques.ts';

/** L'ordre des sections quand il faut en créer une. */
const ORDRE: (Rubrique | 'gestes')[] = ['en-cours', 'gestes', 'ensuite', 'fait', 'journal'];

/** Ce qu'est une section, quelle que soit la langue de son titre ; `null` : une section à part. */
function cleDe(titre: string, h: Humain): Rubrique | 'gestes' | null {
	const r = rubriqueDe(titre);
	if (r) return r;
	const siens = [h.gestes, ...LANGUES.map((l) => titreGestes(h.nom, l))];
	return siens.some((s) => plat(s) === plat(titre)) ? 'gestes' : null;
}

const titreDe = (cle: Rubrique | 'gestes', h: Humain): string =>
	cle === 'gestes' ? h.gestes : TITRES[cle][h.langue];

const CASE = /^(\s*)[-*+] \[([ xX~])\] (.+)$/;
const CLOTURE = /^\s*(`{3,}|~{3,})/;
const ID_FIN = /\s\^([a-z0-9]{3,12})\s*$/;

export class ErreurSuivi extends ErreurDite {}

export interface NouvelleAction {
	texte: string;
	qui?: string[];
	drapeaux?: string[];
	branche?: string | null;
	lien?: string | null;
}

/** « 24/11/2026 », à l'heure de la machine ; `2026-11-24` dans un suivi en anglais. */
export function aujourdhui(date = new Date(), langue: Humain['langue'] = 'fr'): string {
	return ecrireDate(date, langue);
}

/** Une ligne, sans saut ni identifiant qui traînerait à la fin. */
function uneLigne(texte: string): string {
	return texte.replace(/\s+/g, ' ').replace(ID_FIN, '').trim();
}

function marque(mot: string): string {
	return mot
		.trim()
		.replace(/^[@!~]+/, '')
		.replace(/\s+/g, '-');
}

export function nouvelId(pris: Set<string>, alea: () => number = Math.random): string {
	const lettres = 'abcdefghijklmnopqrstuvwxyz';
	const tout = lettres + '0123456789';
	for (;;) {
		let id = lettres[Math.floor(alea() * lettres.length)];
		for (let i = 0; i < 3; i++) id += tout[Math.floor(alea() * tout.length)];
		if (!pris.has(id)) return id;
	}
}

export function ligneAction(
	a: NouvelleAction,
	id: string,
	etat: EtatCase = 'ouvert',
	langue: Humain['langue'] = 'fr'
): string {
	const texte = uneLigne(a.texte);
	if (!texte) throw new ErreurSuivi('une action sans texte', 'an action without text');
	const parties = [texte];
	for (const q of a.qui ?? []) if (marque(q)) parties.push('@' + marque(q).toLowerCase());
	for (const d of a.drapeaux ?? [])
		if (marque(d)) parties.push('!' + ecrireDrapeau(marque(d).toLowerCase(), langue));
	if (a.branche && marque(a.branche)) parties.push('~' + marque(a.branche));
	if (a.lien?.trim()) parties.push('→ ' + a.lien.trim());
	const case_ = etat === 'fait' ? 'x' : etat === 'a-verifier' ? '~' : ' ';
	return `- [${case_}] ${parties.join(' ')} ^${id}`;
}

interface Section {
	titre: string;
	/** La ligne du titre. */
	debut: number;
	/** La première ligne après la section. */
	fin: number;
}

/** Les sections `##` du corps (les `###` restent dans leur section), hors blocs de code. */
function sections(lignes: string[], depuis: number): Section[] {
	const trouvees: Section[] = [];
	let cloture: string | null = null;
	for (let i = depuis; i < lignes.length; i++) {
		const c = CLOTURE.exec(lignes[i]);
		if (c) {
			if (cloture === null) cloture = c[1][0];
			else if (c[1][0] === cloture) cloture = null;
			continue;
		}
		if (cloture !== null) continue;
		const m = /^(#{1,2})\s+(.+?)\s*#*\s*$/.exec(lignes[i]);
		if (!m) continue;
		if (trouvees.length) trouvees[trouvees.length - 1].fin = i;
		if (m[1] === '##') trouvees.push({ titre: m[2], debut: i, fin: lignes.length });
	}
	return trouvees;
}

/** Les identifiants déjà pris dans le fichier. */
export function ids(texte: string): Set<string> {
	const pris = new Set<string>();
	for (const ligne of texte.split('\n')) {
		const m = CASE.exec(ligne);
		if (!m) continue;
		const id = ID_FIN.exec(' ' + m[3]);
		if (id) pris.add(id[1]);
	}
	return pris;
}

function decoupage(texte: string) {
	const lignes = texte.split(/\r?\n/);
	const { lignes: entete } = lireEntete(texte);
	return { lignes, entete };
}

function joindre(lignes: string[]): string {
	return lignes.join('\n').replace(/\n*$/, '\n');
}

/** La ligne d'une action, d'après son identifiant. */
function chercher(lignes: string[], entete: number, id: string): number {
	let cloture: string | null = null;
	for (let i = entete; i < lignes.length; i++) {
		const c = CLOTURE.exec(lignes[i]);
		if (c) {
			if (cloture === null) cloture = c[1][0];
			else if (c[1][0] === cloture) cloture = null;
			continue;
		}
		if (cloture !== null) continue;
		const m = CASE.exec(lignes[i]);
		if (m && ID_FIN.exec(' ' + m[3])?.[1] === id) return i;
	}
	throw new ErreurSuivi(`aucune action ^${id} dans ce suivi`, `no action ^${id} in this file`);
}

/**
 * La section `titre` (un titre, dans l'une des langues), créée à sa place dans l'ordre des sections si
 * elle manque : une rubrique prend alors son titre dans la langue du registre.
 */
function section(lignes: string[], entete: number, titre: string, h: Humain): Section {
	const cle = cleDe(titre, h);
	const existantes = sections(lignes, entete);
	const trouvee = existantes.find((s) =>
		cle ? cleDe(s.titre, h) === cle : plat(s.titre) === plat(titre)
	);
	if (trouvee) return trouvee;

	const rangDe = (c: Rubrique | 'gestes' | null) => (c ? ORDRE.indexOf(c) : -1);
	const rang = rangDe(cle);
	const suivante = rang < 0 ? undefined : existantes.find((s) => rangDe(cleDe(s.titre, h)) > rang);
	// Avant la section qui la suit dans l'ordre, sinon à la fin (avant Journal s'il existe).
	const journal = existantes.find((s) => cleDe(s.titre, h) === 'journal');
	const avant = suivante ?? (cle === 'journal' ? undefined : journal);
	let position = avant ? avant.debut : lignes.length;
	while (position > entete && lignes[position - 1]?.trim() === '') position--;
	const bloc = [`## ${cle ? titreDe(cle, h) : titre}`, ''];
	lignes.splice(position, 0, '', ...bloc);
	return section(lignes, entete, titre, h);
}

/** Après la dernière ligne non vide de la section, ou juste sous son titre. */
function finDeSection(lignes: string[], s: Section): number {
	let i = s.fin;
	while (i > s.debut + 1 && lignes[i - 1].trim() === '') i--;
	return i;
}

/**
 * En tête de la section : avant sa première case, sans entrer dans un sous-titre. Une action
 * qu'on vient de déplacer se voit tout de suite.
 */
function teteDeSection(lignes: string[], s: Section): number {
	let fin = s.debut + 1;
	for (let i = s.debut + 1; i < s.fin; i++) {
		if (CASE.test(lignes[i])) return i;
		if (CLOTURE.test(lignes[i]) || /^#{3,6}\s/.test(lignes[i])) break;
		if (lignes[i].trim()) fin = i + 1;
	}
	return fin;
}

const PREUVE = new RegExp(String.raw`^\(${DATE}[,)]`);

/** Retire la dernière mention datée d'une ligne, `(24/11/2026, commit x (vu))`, parenthèses comprises. */
export function sansPreuve(corps: string): string {
	const t = corps.trimEnd();
	if (!t.endsWith(')')) return corps;
	let profondeur = 0;
	for (let i = t.length - 1; i >= 0; i--) {
		if (t[i] === ')') profondeur++;
		else if (t[i] === '(' && --profondeur === 0) {
			return PREUVE.test(t.slice(i)) ? t.slice(0, i).trimEnd() : corps;
		}
	}
	return corps;
}

export function ajouterAction(
	texte: string,
	a: NouvelleAction & { section?: string },
	h: Humain,
	alea: () => number = Math.random
): { texte: string; id: string } {
	const id = nouvelId(ids(texte), alea);
	const ligne = ligneAction(a, id, 'ouvert', h.langue);
	const { lignes, entete } = decoupage(texte);
	const s = section(lignes, entete, a.section?.trim() || titreDe('en-cours', h), h);
	lignes.splice(finDeSection(lignes, s), 0, ligne);
	return { texte: joindre(lignes), id };
}

/**
 * Cocher, décocher ou marquer « pas vu marcher ».
 * `fait` descend l'action en tête de *Fait*, datée et avec sa preuve ; `ouvert` la remonte si elle
 * était dans *Fait*, un geste dans la section des gestes et le reste en fin d'*En cours*, sans la
 * preuve du « fait » ; `a-verifier` la laisse où elle est.
 */
export function cocherAction(
	texte: string,
	id: string,
	etat: EtatCase,
	h: Humain,
	preuve: string | null = null,
	date = aujourdhui(undefined, h.langue)
): string {
	const { lignes, entete } = decoupage(texte);
	const i = chercher(lignes, entete, id);
	const m = CASE.exec(lignes[i])!;
	const c = lireCase(lignes[i], i + 1, null)!;
	let corps = m[3].replace(ID_FIN, '').trimEnd();
	if (etat !== 'ouvert') {
		const p = preuve ? uneLigne(preuve) : '';
		corps += p ? ` (${date}, ${p})` : ` (${date})`;
	} else if (c.etat === 'fait') corps = sansPreuve(corps);
	const case_ = etat === 'fait' ? 'x' : etat === 'a-verifier' ? '~' : ' ';
	const nouvelle = `${m[1]}- [${case_}] ${corps} ^${c.id ?? id}`;

	const ici = sections(lignes, entete).find((s) => s.debut < i && i < s.fin);
	const dansFait = !!ici && rubriqueDe(ici.titre) === 'fait';
	if (etat === 'fait' && !dansFait) {
		lignes.splice(i, 1);
		const fait = section(lignes, entete, titreDe('fait', h), h);
		lignes.splice(fait.debut + 1, 0, nouvelle.trimStart());
	} else if (etat === 'ouvert' && dansFait) {
		lignes.splice(i, 1);
		const vers = titreDe(estGeste(c, h.humains) ? 'gestes' : 'en-cours', h);
		const cible = section(lignes, entete, vers, h);
		lignes.splice(finDeSection(lignes, cible), 0, nouvelle.trimStart());
	} else {
		lignes[i] = nouvelle;
	}
	return joindre(lignes);
}

/** Confie une action à quelqu'un : `@agent` devient `@camille`, ou la marque s'ajoute. */
function confier(corps: string, marque: string): string {
	const masque = masquerCode(corps);
	const marques = [...masque.matchAll(MARQUES.qui)];
	if (marques.some((m) => m[2].toLowerCase() === marque)) return corps;
	const agent = marques.find((m) => m[2].toLowerCase() === 'agent');
	if (!agent) return `${corps} @${marque}`;
	const debut = agent.index + agent[1].length;
	return `${corps.slice(0, debut)}@${marque}${corps.slice(agent.index + agent[0].length)}`;
}

/**
 * Change une action d'étape (le tableau). « Fait » et « À vérifier » la cochent, avec leur preuve ;
 * les autres la rouvrent et la rangent en tête de leur section. Rouvrir une action faite retire la
 * preuve du « fait », qui ne tient plus. Un geste reste un geste là où il est rangé.
 */
export function deplacerAction(
	texte: string,
	id: string,
	vers: Colonne,
	h: Humain,
	preuve: string | null = null,
	date = aujourdhui(undefined, h.langue)
): string {
	if (vers === 'fait' || vers === 'a-verifier') {
		return cocherAction(texte, id, vers, h, preuve, date);
	}

	const { lignes, entete } = decoupage(texte);
	const i = chercher(lignes, entete, id);
	const ici = sections(lignes, entete).find((s) => s.debut < i && i < s.fin);
	const c = lireCase(lignes[i], i + 1, ici?.titre ?? null)!;
	let corps = c.brut.replace(ID_FIN, '').trimEnd();
	if (c.etat === 'fait') corps = sansPreuve(corps);
	if (vers === 'a-toi' || estGeste(c, h.humains)) corps = confier(corps, h.humains[0]);

	lignes.splice(i, 1);
	const cible = section(lignes, entete, titreDe(vers === 'a-toi' ? 'gestes' : vers, h), h);
	lignes.splice(teteDeSection(lignes, cible), 0, `- [ ] ${corps} ^${id}`);
	return joindre(lignes);
}

/** Où est une action, et sa ligne telle qu'écrite : de quoi la remettre après un déplacement. */
export interface Place {
	ligne: string;
	/** La section `##`, ou `null` avant la première. */
	section: string | null;
	/** La ligne juste au-dessus dans la section (une action, un sous-titre), ou `null` en tête. */
	dessus: string | null;
}

/** La même ligne : le même identifiant si c'est une action (elle a pu changer), sinon le même texte. */
function memeLigne(a: string, b: string): boolean {
	const id = (l: string) => {
		const m = CASE.exec(l);
		return m ? (ID_FIN.exec(' ' + m[3])?.[1] ?? null) : null;
	};
	const ia = id(a);
	return ia !== null ? ia === id(b) : a === b;
}

export function placeAction(texte: string, id: string): Place {
	const { lignes, entete } = decoupage(texte);
	const i = chercher(lignes, entete, id);
	const ici = sections(lignes, entete).find((s) => s.debut < i && i < s.fin);
	let j = i - 1;
	while (j > (ici?.debut ?? entete - 1) && !lignes[j].trim()) j--;
	const dessus = j > (ici?.debut ?? entete - 1) ? lignes[j] : null;
	return { ligne: lignes[i], section: ici?.titre ?? null, dessus };
}

/** Remet une action à sa place d'avant, ligne comprise, quoi qu'il se soit passé autour. */
export function remettreAction(texte: string, id: string, place: Place, h: Humain): string {
	const { lignes, entete } = decoupage(texte);
	lignes.splice(chercher(lignes, entete, id), 1);
	const cible = section(lignes, entete, place.section ?? titreDe('en-cours', h), h);
	let i = teteDeSection(lignes, cible);
	if (place.dessus !== null) {
		for (let j = cible.debut + 1; j < cible.fin; j++) {
			if (memeLigne(place.dessus, lignes[j])) i = j + 1;
		}
	}
	lignes.splice(i, 0, place.ligne);
	return joindre(lignes);
}

/** Pose, remplace ou retire (`null`) le lien d'une action : `→ runbooks/x.md#section`. */
export function lierAction(texte: string, id: string, lien: string | null): string {
	const l = lien?.trim() || null;
	const { lignes, entete } = decoupage(texte);
	const i = chercher(lignes, entete, id);
	const m = CASE.exec(lignes[i])!;
	let corps = m[3].replace(ID_FIN, '').trimEnd();
	const ancien = masquerCode(corps).matchAll(MARQUES.lien).next().value;
	if (ancien) {
		const debut = ancien.index + ancien[1].length;
		const fin = ancien.index + ancien[0].length;
		corps = l
			? `${corps.slice(0, debut)}→ ${l}${corps.slice(fin)}`
			: `${corps.slice(0, debut)}${corps.slice(fin).trimStart()}`.trimEnd();
	} else if (l) corps += ` → ${l}`;
	const neuve = `${m[1]}- [${m[2]}] ${corps} ^${id}`;
	if (l && lireCase(neuve, i + 1, null)?.lien !== l) {
		throw new ErreurSuivi(
			`lien illisible « ${l} » : un chemin vers un .md (avec #section) ou une URL`,
			`cannot read the link "${l}": a path to a .md file (with #section) or a URL`
		);
	}
	lignes[i] = neuve;
	return joindre(lignes);
}

export function retirerAction(texte: string, id: string): string {
	const { lignes, entete } = decoupage(texte);
	lignes.splice(chercher(lignes, entete, id), 1);
	return joindre(lignes);
}

/** Une ligne datée en tête de *Journal* : ce qu'une session a fait. */
export function noter(
	texte: string,
	note: string,
	h: Humain,
	date = aujourdhui(undefined, h.langue)
): string {
	const n = uneLigne(note);
	if (!n) throw new ErreurSuivi('une note vide', 'an empty note');
	const { lignes, entete } = decoupage(texte);
	const s = section(lignes, entete, titreDe('journal', h), h);
	lignes.splice(s.debut + 1, 0, `- ${date}${h.langue === 'fr' ? ' ' : ''}: ${n}`);
	return joindre(lignes);
}

/**
 * Change des clés de l'en-tête ; `null` retire la clé. L'en-tête est créé s'il manque. Une clé déjà
 * écrite garde sa langue, une clé neuve prend celle du registre.
 */
export function modifierEntete(
	texte: string,
	valeurs: Partial<Record<Cle, string | null>>,
	langue: Humain['langue'] = 'fr'
): string {
	const lignes = texte.split(/\r?\n/);
	let fin = lignes[0]?.trim() === '---' ? lignes.indexOf('---', 1) : -1;
	if (fin < 0) {
		lignes.unshift('---', '---', '');
		fin = 1;
	}
	for (const [cle, valeur] of Object.entries(valeurs) as [Cle, string | null | undefined][]) {
		if (valeur === undefined) continue;
		const noms = CLES[cle];
		const i = lignes
			.slice(1, fin)
			.findIndex((l) => l.startsWith(`${noms.fr}:`) || l.startsWith(`${noms.en}:`));
		const l =
			i < 0
				? langue
				: lignes[i + 1].startsWith(`${noms[langue]}:`)
					? langue
					: langue === 'fr'
						? 'en'
						: 'fr';
		const v =
			valeur === null ? null : cle === 'etat' ? ecrireEtat(etatDe(valeur), l) : uneLigne(valeur);
		const ligne =
			v === null ? null : `${noms[l]}: ${/[:#]|^["'\s]/.test(v) ? JSON.stringify(v) : v}`;
		if (i >= 0) {
			if (ligne === null) {
				lignes.splice(i + 1, 1);
				fin--;
			} else lignes[i + 1] = ligne;
		} else if (ligne !== null) {
			lignes.splice(fin, 0, ligne);
			fin++;
		}
	}
	return joindre(lignes);
}

/** Pose un identifiant sur chaque case qui n'en a pas (une action écrite à la main). */
export function assurerIds(
	texte: string,
	alea: () => number = Math.random
): { texte: string; ajoutes: number } {
	const pris = ids(texte);
	const { lignes, entete } = decoupage(texte);
	let ajoutes = 0;
	let cloture: string | null = null;
	for (let i = entete; i < lignes.length; i++) {
		const c = CLOTURE.exec(lignes[i]);
		if (c) {
			if (cloture === null) cloture = c[1][0];
			else if (c[1][0] === cloture) cloture = null;
			continue;
		}
		if (cloture !== null) continue;
		const m = CASE.exec(lignes[i]);
		if (!m || ID_FIN.test(' ' + m[3])) continue;
		const id = nouvelId(pris, alea);
		pris.add(id);
		lignes[i] = `${lignes[i].trimEnd()} ^${id}`;
		ajoutes++;
	}
	return { texte: ajoutes ? joindre(lignes) : texte, ajoutes };
}

export function nouveauSuivi(
	p: { projet: string; nom: string; etat?: string; resume?: string },
	h: Humain
): string {
	const etat = p.etat && ETATS_PROJET.includes(p.etat) ? p.etat : 'en-cours';
	const titres = ORDRE.filter((c) => c !== 'journal').map((c) => `## ${titreDe(c, h)}\n`);
	return modifierEntete(
		`---\n---\n\n# ${uneLigne(p.nom)}\n\n${titres.join('\n')}`,
		{ projet: p.projet, etat, resume: p.resume?.trim() || undefined },
		h.langue
	);
}

/** Un état connu, écrit dans l'une des langues ; rend son nom pour le code. */
export function exigerEtat(etat: string): string {
	const e = etatDe(etat);
	if (ETATS_PROJET.includes(e)) return e;
	const connus = (l: Humain['langue']) => ETATS_PROJET.map((x) => ecrireEtat(x, l)).join(', ');
	throw new ErreurSuivi(
		`état inconnu « ${etat} » (${connus('fr')})`,
		`unknown status "${etat}" (${connus('en')})`
	);
}

/** Ce qu'un suivi doit avoir pour être accepté : un en-tête qui nomme le projet, un état connu. */
export function verifierSuivi(texte: string, projet: string): void {
	const meta = normaliserMeta(lireEntete(texte).meta);
	if (meta.projet !== projet) {
		throw new ErreurSuivi(
			`l'en-tête doit dire « projet: ${projet} »`,
			`the front matter must say "project: ${projet}"`
		);
	}
	if (meta.etat) exigerEtat(meta.etat);
	const vus = new Set<string>();
	for (const ligne of texte.split('\n')) {
		const m = CASE.exec(ligne);
		const id = m ? ID_FIN.exec(' ' + m[3])?.[1] : undefined;
		if (!id) continue;
		if (vus.has(id))
			throw new ErreurSuivi(`identifiant ^${id} en double`, `the id ^${id} appears twice`);
		vus.add(id);
	}
}
