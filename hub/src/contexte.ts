import type { Humain } from '@jc/shared/humain.ts';
import { selon, type Langue } from '@jc/shared/langue.ts';
import { ecrireDrapeau, ecrireEtat } from '@jc/shared/rubriques.ts';
import type { Projet } from '@jc/shared/types.ts';
import { court } from './config.ts';

/**
 * Ce que Jean-Claude dit d'un projet en texte : au démarrage d'une session (le hook), et à
 * l'outil MCP `lire` (le suivi, puis tout ce qu'il faut pour l'amorcer). Dans la langue des suivis.
 */

const jourEn =
	(langue: Langue) =>
	(ms: number | null | undefined): string => {
		if (!ms) return '?';
		// L'anglais écrit ses dates comme ses suivis : `2026-11-24` (le format suédois).
		return new Intl.DateTimeFormat(langue === 'en' ? 'sv-SE' : 'fr-FR', {
			dateStyle: 'short'
		}).format(ms);
	};

/** Le hook `SessionStart` : court, il entre dans le contexte de chaque session. */
export function contexteSession(p: Projet, h: Humain): string {
	const l: string[] = [];
	const { langue } = h;
	const t = selon(langue);
	const etat = p.etat ? t(` · état : ${p.etat}`, ` · status: ${ecrireEtat(p.etat, 'en')}`) : '';
	const ou = `\`${court(p.fichierSuivi)}\``;
	l.push(
		t(`## Jean-Claude : le suivi de ce projet`, `## Jean-Claude: this project's tracking`),
		''
	);
	l.push(
		t(
			`Projet \`${p.id}\` (${p.nom})${etat} · suivi : ${ou}`,
			`Project \`${p.id}\` (${p.nom})${etat} · tracking file: ${ou}`
		)
	);
	if (!p.suivi) {
		l.push(
			'',
			t(
				"Ce projet n'a pas encore de suivi. Si on te demande de l'amorcer : l'outil MCP `suivi` `lire` donne de quoi l'écrire, `ecrire_suivi` l'enregistre.",
				'This project has no tracking file yet. If you are asked to write it: on the MCP server `suivi`, `read` gives you what you need and `write_tracking` saves it.'
			)
		);
	} else {
		const ouvertes = p.suivi.cases.filter((c) => c.etat !== 'fait');
		if (p.resume) l.push(p.resume);
		l.push('');
		if (ouvertes.length) {
			l.push(t('Reste à faire :', 'Left to do:'));
			for (const c of ouvertes.slice(0, 15)) {
				const m = c.etat === 'a-verifier' ? '~' : ' ';
				const qui = c.qui.length ? ' ' + c.qui.map((q) => '@' + q).join(' ') : '';
				const b = c.drapeaux.includes('bloquant') ? ` !${ecrireDrapeau('bloquant', langue)}` : '';
				l.push(`- [${m}] ${c.texte}${qui}${b} ^${c.id} (${c.section ?? '—'})`);
			}
			if (ouvertes.length > 15) {
				const reste = ouvertes.length - 15;
				l.push(t(`- … et ${reste} autres (\`lire\`)`, `- … and ${reste} more (\`read\`)`));
			}
		} else {
			l.push(t('Rien d’ouvert dans le suivi.', 'Nothing open in the tracking file.'));
		}
	}
	l.push(
		'',
		t(
			`Tiens ce suivi juste avec les outils MCP \`suivi\` : \`cocher\` une action finie avec sa preuve (commit, MR) — \`fait\` seulement si vu marcher, sinon \`a-verifier\` ; \`ajouter\` ce qui reste ou ce qu’on découvre (\`qui: ["${h.humains[0]}"]\` pour un geste humain) ; \`noter\` en fin de session ce qui a été fait.`,
			`Keep this tracking true with the tools of the MCP server \`suivi\`: \`check\` a finished action with its proof (commit, merge request) — \`done\` only if seen working, otherwise \`to-verify\`; \`add\` what is left or what you discover (\`who: ["${h.humains[0]}"]\` for a step only a human can do); \`note\` at the end of the session what was done.`
		)
	);
	return l.join('\n') + '\n';
}

/** L'outil `lire` : le suivi, puis les sources qui servent à l'écrire ou à le tenir. */
export function contexteComplet(p: Projet, texteSuivi: string | null, langue: Langue): string {
	const l: string[] = [];
	const t = selon(langue);
	const jour = jourEn(langue);
	const cite = (s: string) => t(`« ${s} »`, `“${s}”`);
	l.push(`# ${p.nom} (\`${p.id}\`, ${t('groupe', 'group')} ${p.groupe})`, '');
	const git = p.versionne ? '' : t(' (pas sous git)', ' (not under git)');
	l.push(
		`${t('Dossier :', 'Folder:')} \`${court(p.dossier)}\`${git} · ${t('dernière activité :', 'last activity:')} ${jour(p.derniereActivite)}`
	);
	l.push('', t('## Le suivi', '## The tracking file'), '');
	l.push(
		texteSuivi
			? texteSuivi.trim()
			: `${t('Pas encore de suivi', 'No tracking file yet')} (\`${court(p.fichierSuivi)}\`).`
	);

	if (p.depots.length) {
		l.push('', '## Git', '');
		for (const d of p.depots) {
			l.push(
				t(
					`- dépôt \`${court(d.chemin)}\`, origine ${d.origine ?? 'aucune'}, branche par défaut ${d.brancheDefaut ?? '?'}`,
					`- repository \`${court(d.chemin)}\`, origin ${d.origine ?? 'none'}, default branch ${d.brancheDefaut ?? '?'}`
				)
			);
			for (const c of d.checkouts) {
				const etat = [
					c.modifies && t(`${c.modifies} fichiers non commités`, `${c.modifies} uncommitted files`),
					c.avance && t(`${c.avance} commits non poussés`, `${c.avance} unpushed commits`),
					c.retard && t(`${c.retard} en retard`, `${c.retard} behind`),
					!c.amont && c.branche && t('sans branche distante', 'no remote branch')
				].filter(Boolean);
				const dernier = c.dernierCommit
					? ` — ${t('dernier commit', 'last commit')} ${jour(c.dernierCommit.date)} ${cite(c.dernierCommit.sujet)}`
					: '';
				l.push(
					`  - ${c.genre} \`${c.branche ?? t('HEAD détachée', 'detached HEAD')}\` (${court(c.chemin)})${etat.length ? t(' : ', ': ') + etat.join(', ') : ''}${dernier}`
				);
			}
			if (d.nonFusionnees.length) {
				l.push(
					`  - ${t(`pas fusionnées dans ${d.brancheDefaut} :`, `not merged into ${d.brancheDefaut}:`)} ${d.nonFusionnees.map((b) => `\`${b.nom}\` (${jour(b.date)})`).join(', ')}`
				);
			}
		}
	}

	const docs = p.actions.filter((a) => a.source === 'document');
	if (docs.length) {
		l.push(
			'',
			t(
				`## Les cases ouvertes des documents (${docs.length})`,
				`## Open checkboxes in the documents (${docs.length})`
			),
			''
		);
		for (const a of docs.slice(0, 60)) {
			l.push(
				`- ${a.geste ? t('[geste] ', '[human] ') : ''}${a.texte} — \`${a.relatif}:${a.ligne}\`${a.section ? ` (${a.section})` : ''}, ${t('fichier du', 'file from')} ${jour(a.modifie)}`
			);
		}
		if (docs.length > 60) {
			l.push(t(`- … et ${docs.length - 60} autres`, `- … and ${docs.length - 60} more`));
		}
	}

	if (p.documents.length) {
		l.push(
			'',
			t(`## Les documents (${p.documents.length})`, `## Documents (${p.documents.length})`),
			''
		);
		const utiles = p.documents.filter((d) => d.genre !== 'autre').slice(0, 80);
		for (const d of utiles) {
			const cochees = `${d.faites}/${d.ouvertes + d.faites}`;
			const cases =
				d.ouvertes + d.faites ? `, ${cochees} ${t('cases cochées', 'boxes checked')}` : '';
			const etatAu = d.etatAu ? `, ${t('état au', 'as of')} ${d.etatAu}` : '';
			l.push(
				`- [${d.genre}] \`${d.relatif}\` ${cite(d.titre)} — ${t('modifié le', 'modified')} ${jour(d.modifie)}${etatAu}${cases}`
			);
		}
		const autres = p.documents.length - utiles.length;
		if (autres > 0) {
			l.push(t(`- … et ${autres} autres Markdown`, `- … and ${autres} other Markdown files`));
		}
	}

	if (p.souvenirs.length) {
		l.push(
			'',
			t(
				`## La mémoire de Claude Code (${p.souvenirs.length})`,
				`## Claude Code's memory (${p.souvenirs.length})`
			),
			''
		);
		for (const s of p.souvenirs.slice(0, 30)) {
			l.push(
				`- ${s.nom}${s.type ? ` [${s.type}]` : ''} (${jour(s.modifie)})${t(' :', ':')} ${s.description} — \`${court(s.chemin)}\``
			);
		}
	}

	if (p.transcripts.length) {
		l.push(
			'',
			t(
				`## Les dernières sessions (${p.transcripts.length} en tout)`,
				`## The latest sessions (${p.transcripts.length} in all)`
			),
			''
		);
		for (const s of p.transcripts.slice(0, 8)) {
			const fin =
				s.dernierMessage && s.dernierMessage !== s.premierMessage
					? ` … ${t('dernier message :', 'last message:')} ${cite(s.dernierMessage.slice(0, 160))}`
					: '';
			l.push(
				`- ${jour(s.modifie)}${t(' :', ':')} ${cite((s.premierMessage ?? '?').slice(0, 200))}${fin}`
			);
		}
	}
	return l.join('\n') + '\n';
}
