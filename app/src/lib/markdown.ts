/**
 * Le Markdown d'une marche à suivre, lu en blocs typés : la vue les pose elle-même, sans jamais
 * injecter de HTML. Ce qui compte, ce sont les commandes : un bloc de shell se découpe en étapes
 * qu'on copie une à une.
 */

/** Un morceau de ligne, et sa mise en forme. */
export interface Bout {
	texte: string;
	code?: boolean;
	fort?: boolean;
	italique?: boolean;
	/** Une adresse web ; les liens vers un fichier du dépôt ne gardent que leur texte. */
	href?: string;
}

export interface Point {
	/** `-`, `2.`, `[ ]`, `[x]` : telle qu'écrite. */
	marque: string;
	niveau: number;
	bouts: Bout[];
}

export type Bloc =
	| { genre: 'titre'; bouts: Bout[] }
	| { genre: 'paragraphe'; bouts: Bout[] }
	| { genre: 'citation'; bouts: Bout[] }
	| { genre: 'liste'; points: Point[] }
	| { genre: 'code'; shell: boolean; etapes: string[] }
	| { genre: 'tableau'; entete: Bout[][]; lignes: Bout[][][] };

const EN_LIGNE =
	/(?<code>`+)(?<c>.+?)\k<code>|\*\*(?<f>.+?)\*\*|\[(?<t>[^\]]+)\]\((?<u>[^)\s]+)(?:\s[^)]*)?\)|<?(?<a>https?:\/\/[^\s<>)]*[^\s<>),.;:!?])>?|(?<![\p{L}\p{N}*])\*(?<i>[^*\s](?:[^*]*[^*\s])?)\*(?![\p{L}\p{N}*])/u;

type Style = Omit<Bout, 'texte'>;

/** Le code, le gras, l'italique et les liens d'une ligne ; le gras peut contenir du code. */
export function enLigne(texte: string, style: Style = {}): Bout[] {
	const bouts: Bout[] = [];
	let reste = texte;
	while (reste) {
		const m = EN_LIGNE.exec(reste);
		if (!m) break;
		if (m.index) bouts.push({ ...style, texte: reste.slice(0, m.index) });
		const g = m.groups!;
		if (g.c !== undefined) bouts.push({ ...style, code: true, texte: g.c });
		else if (g.f !== undefined) bouts.push(...enLigne(g.f, { ...style, fort: true }));
		else if (g.i !== undefined) bouts.push(...enLigne(g.i, { ...style, italique: true }));
		else if (g.a !== undefined) bouts.push({ ...style, href: g.a, texte: g.a });
		else {
			const href = /^https?:\/\//.test(g.u) ? g.u : undefined;
			bouts.push(...enLigne(g.t, href ? { ...style, href } : style));
		}
		reste = reste.slice(m.index + m[0].length);
	}
	if (reste) bouts.push({ ...style, texte: reste });
	return bouts;
}

const HEREDOC = /<<-?\s*['"]?\w/;
const SHELL = new Set(['', 'sh', 'bash', 'shell', 'zsh', 'console', 'shell-session']);

/**
 * Les étapes d'un bloc de shell : ses morceaux séparés par une ligne vide, si chacun commence par
 * un commentaire (`# 1. Renouveler le certificat`). Sinon, ou si un heredoc pourrait être coupé en
 * deux, le bloc reste entier.
 */
export function etapes(code: string): string[] {
	if (HEREDOC.test(code)) return [code];
	const morceaux = code.split(/\n[ \t]*\n/).filter((m) => m.trim());
	return morceaux.length > 1 && morceaux.every((m) => /^\s*#(?!!)/.test(m)) ? morceaux : [code];
}

/**
 * Les commentaires d'une commande, pour les passer en gris et ne pas les copier : `[texte, est un
 * commentaire]`, dans l'ordre. Un `#` entre guillemets, même ouverts plus haut, n'en ouvre pas.
 */
export function commentaires(etape: string): [string, boolean][] {
	const sortie: [string, boolean][] = [];
	let guillemet: string | null = null;
	let debut = 0;
	for (let i = 0; i < etape.length; i++) {
		const c = etape[i];
		if (guillemet) {
			if (c === '\\' && guillemet === '"') i++;
			else if (c === guillemet) guillemet = null;
		} else if (c === '\\') i++;
		else if (c === "'" || c === '"') guillemet = c;
		else if (
			c === '#' &&
			/^#(\s|$)/.test(etape.slice(i, i + 2)) &&
			/^\s?$/.test(etape[i - 1] ?? '')
		) {
			const n = etape.indexOf('\n', i);
			const fin = n < 0 ? etape.length : n + 1;
			if (i > debut) sortie.push([etape.slice(debut, i), false]);
			sortie.push([etape.slice(i, fin), true]);
			debut = fin;
			i = fin - 1;
		}
	}
	if (debut < etape.length) sortie.push([etape.slice(debut), false]);
	return sortie;
}

/**
 * Ce qu'on met dans le presse-papiers : la commande sans ses commentaires (zsh en ferait une commande
 * ou des arguments), et sans l'invite ni les réponses d'une session recopiée. Vide si l'étape n'est
 * qu'un commentaire : il n'y a rien à copier.
 */
export function aCopier(etape: string): string {
	const lignes = etape.split('\n');
	const tapees = lignes.filter((l) => /^\s*\$\s/.test(l));
	if (tapees.length) return tapees.map((l) => l.replace(/^\s*\$\s+/, '')).join('\n');
	const debut = lignes.findIndex((l) => l.trim() && !/^\s*#(?!!)/.test(l));
	if (debut < 0) return '';
	const commande = lignes.slice(debut).join('\n').trim();
	// Dans un heredoc, `#` est du texte à écrire.
	if (HEREDOC.test(commande)) return commande;
	return (
		commentaires(commande)
			// La fin de ligne est dans le commentaire : on la rend.
			.map(([t, c]) => (c ? (t.endsWith('\n') ? '\u0000\n' : '\u0000') : t))
			.join('')
			// Une ligne qui n'était qu'un commentaire s'en va entière.
			.replace(/^[ \t]*\u0000\n?/gm, '')
			.replace(/[ \t]*\u0000/g, '')
			.trim()
	);
}

const CLOTURE = /^(\s*)(`{3,}|~{3,})\s*([\w+-]*)/;
const TITRE = /^#{1,6}\s+(.+?)\s*#*\s*$/;
const POINT = /^(\s*)(?:([-*+])|(\d+)[.)])\s+(.*)$/;
const TABLEAU = /^\s*\|/;
const SEPARATION = /^\s*\|[\s|:-]+$/;
const FILET = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;

const cellules = (ligne: string): Bout[][] =>
	ligne
		.trim()
		.replace(/^\||\|$/g, '')
		// Une barre échappée ou dans du code ne sépare pas deux cellules.
		.split(/(?<!\\)\|(?=(?:[^`]*`[^`]*`)*[^`]*$)/)
		.map((c) => enLigne(c.trim().replace(/\\\|/g, '|')));

/** Découpe un Markdown en blocs. Ce qu'il ne reconnaît pas reste un paragraphe : rien ne se perd. */
export function lireBlocs(markdown: string): Bloc[] {
	const blocs: Bloc[] = [];
	const lignes = markdown.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/);
	let paragraphe: string[] = [];
	let citation: string[] = [];
	let points: { marque: string; niveau: number; texte: string }[] = [];

	const fermer = () => {
		if (paragraphe.length)
			blocs.push({ genre: 'paragraphe', bouts: enLigne(paragraphe.join(' ')) });
		if (citation.length) blocs.push({ genre: 'citation', bouts: enLigne(citation.join(' ')) });
		if (points.length)
			blocs.push({
				genre: 'liste',
				points: points.map(({ marque, niveau, texte }) => ({
					marque,
					niveau,
					bouts: enLigne(texte)
				}))
			});
		paragraphe = [];
		citation = [];
		points = [];
	};

	for (let i = 0; i < lignes.length; i++) {
		const ligne = lignes[i];

		const c = CLOTURE.exec(ligne);
		if (c) {
			fermer();
			const [, retrait, cloture, langue] = c;
			const corps: string[] = [];
			while (++i < lignes.length) {
				const fin = lignes[i].trim();
				if (fin.startsWith(cloture) && !fin.replaceAll(cloture[0], '')) break;
				// Un bloc dans une liste est en retrait : on ôte celui de sa clôture, pas plus.
				const blancs = /^\s*/.exec(lignes[i])![0].length;
				corps.push(lignes[i].slice(Math.min(retrait.length, blancs)));
			}
			const code = corps.join('\n').replace(/^\n+|\s+$/g, '');
			const shell = SHELL.has(langue.toLowerCase());
			if (code) blocs.push({ genre: 'code', shell, etapes: shell ? etapes(code) : [code] });
			continue;
		}

		const t = TITRE.exec(ligne);
		if (t) {
			fermer();
			blocs.push({ genre: 'titre', bouts: enLigne(t[1]) });
			continue;
		}

		if (TABLEAU.test(ligne)) {
			fermer();
			const rangees: string[] = [];
			let entete = false;
			for (; i < lignes.length && TABLEAU.test(lignes[i]); i++) {
				if (SEPARATION.test(lignes[i])) entete ||= rangees.length === 1;
				else rangees.push(lignes[i]);
			}
			i--;
			const lues = rangees.map(cellules);
			blocs.push({ genre: 'tableau', entete: entete ? lues[0] : [], lignes: lues.slice(+entete) });
			continue;
		}

		if (!ligne.trim() || FILET.test(ligne)) {
			fermer();
			continue;
		}

		const p = POINT.exec(ligne);
		if (p) {
			if (!points.length) fermer();
			const [, retrait, puce, numero, texte] = p;
			const k = /^\[([ xX~])\]\s+(.*)$/.exec(texte);
			points.push({
				marque: k ? `[${k[1]}]` : puce ? '-' : `${numero}.`,
				niveau: Math.floor(retrait.replace(/\t/g, '  ').length / 2),
				texte: k ? k[2] : texte
			});
			continue;
		}

		const q = /^\s*>+\s?(.*)$/.exec(ligne);
		if (q) {
			if (!citation.length) fermer();
			if (q[1].trim()) citation.push(q[1].trim());
			continue;
		}

		const suite = ligne.trim();
		const dernier = points.at(-1);
		if (dernier) dernier.texte += ` ${suite}`;
		else if (citation.length) citation.push(suite);
		else paragraphe.push(suite);
	}
	fermer();
	return blocs;
}

/** Les commandes écrites dans le texte d'une action : du code en ligne à plusieurs mots. */
export function commandesDuTexte(texte: string): string[] {
	return enLigne(texte)
		.filter((b) => b.code && /^[a-z./~][\w./~-]*\s+\S/.test(b.texte))
		.map((b) => b.texte);
}
