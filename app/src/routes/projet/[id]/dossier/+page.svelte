<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Action, Document, GenreDocument } from '@jc/shared/types.ts';
	import EnTeteProjet from '#lib/EnTeteProjet.svelte';
	import { m } from '#lib/i18n/index.ts';
	import { ICONE } from '#lib/icones.ts';
	import LigneAction from '#lib/LigneAction.svelte';
	import LigneSession from '#lib/LigneSession.svelte';
	import Para from '#lib/Para.svelte';
	import SuiviProjet from '#lib/SuiviProjet.svelte';
	import Texte from '#lib/Texte.svelte';
	import { age, court, dateCourte, ilya, jourCourt } from '#lib/temps.ts';
	import type { PageProps } from './$types';

	/**
	 * Le dossier d'un projet : tout ce qui n'est pas une fiche. Son suivi (état, résumé, ce qui est fait,
	 * le journal), ses sessions, son git, les cases de ses runbooks, ses documents, la mémoire de Claude.
	 */
	let { data }: PageProps = $props();
	const p = $derived(data.projet);

	const GENRES: GenreDocument[] = [
		'contexte',
		'plan',
		'runbook',
		'etude',
		'doc',
		'memoria',
		'autre'
	];

	const documentsParGenre = $derived(
		GENRES.map((genre) => ({
			titre: m.dossier.genres[genre],
			documents: p.documents.filter((d) => d.genre === genre)
		})).filter((g) => g.documents.length)
	);

	const actionsDocuments = $derived(p.actions.filter((a) => a.source === 'document'));
	const actionsParFichier = $derived(
		Object.entries(Object.groupBy(actionsDocuments, (a) => a.relatif)) as [string, Action[]][]
	);

	const checkouts = $derived(p.depots.flatMap((d) => d.checkouts));
	const gitAAgir = $derived(checkouts.some((c) => c.modifies || c.avance));

	let toutesLesSessions = $state(false);
	const transcripts = $derived(toutesLesSessions ? p.transcripts : p.transcripts.slice(0, 8));

	function voir(chemin: string): string {
		return `${resolve('/fichier')}?chemin=${encodeURIComponent(chemin)}`;
	}

	function cases(d: Document): string {
		if (!d.ouvertes && !d.faites) return '';
		return m.dossier.cochees(d.faites, d.ouvertes + d.faites);
	}
</script>

<svelte:head><title>{m.dossier.page(p.nom)} · Jean-Claude</title></svelte:head>

<EnTeteProjet
	projet={p}
	modifie={p.suivi?.modifie ?? p.derniereActivite}
	sessions={p.sessions}
	onglet="dossier"
/>

<div class="dossier">
	<div class="gauche">
		<p class="resume">
			<strong>{p.id}</strong> — {p.resume ?? m.dossier.pasDeResume}
			<span class="discret">
				· {court(p.dossier)}{#if !p.versionne}{m.dossier.pasSousGit}{/if}
			</span>
		</p>

		<SuiviProjet projet={p} />

		{#if p.suivi?.journal.length}
			<Para titre={m.dossier.journal} compte={p.suivi.journal.length} id="journal">
				<ol class="journal">
					{#each p.suivi.journal as n, i (i)}
						<li>
							<time>{jourCourt(n.date)}</time>
							<span class="discret"><Texte texte={n.texte} /></span>
						</li>
					{/each}
				</ol>
			</Para>
		{/if}
	</div>

	<div class="droite">
		<Para titre={m.dossier.sessions} compte={p.sessions.length} id="sessions">
			{#if p.sessions.length}
				<ul class="sessions">
					{#each p.sessions as s (s.sessionId)}
						<LigneSession session={s} nomProjet={p.nom} />
					{/each}
				</ul>
			{:else}
				<p class="calme">{m.dossier.aucuneSession}</p>
			{/if}
		</Para>

		{#if p.depots.length}
			<Para titre="Git" compte={checkouts.length} repliable ouvert={gitAAgir} id="git">
				{#each p.depots as d (d.chemin)}
					<p class="discret petit depot">
						{d.origine ?? m.dossier.sansOrigine}{#if d.brancheDefaut}
							{m.dossier.parDefaut}<code>{d.brancheDefaut}</code>{/if}
					</p>
					<ul>
						{#each d.checkouts as c (c.chemin)}
							<li class="ligne">
								<p>
									<span class="ico pale" aria-hidden="true">{ICONE.commit}</span>
									<code>{c.branche ?? m.dossier.detachee}</code>
									<span class="pale">{m.dossier.checkouts[c.genre]}</span>
									{#if c.modifies}<span class="jeton fort">
											{m.dossier.nonCommites(c.modifies)}
										</span>{/if}
									{#if c.avance}<span class="jeton fort">{m.dossier.aPousser(c.avance)}</span>{/if}
									{#if c.retard}<span class="jeton">{m.dossier.enRetard(c.retard)}</span>{/if}
								</p>
								<p class="pale petit">
									{court(c.chemin)}{#if c.dernierCommit}{' · '}
										<code>{c.dernierCommit.hash}</code>
										{c.dernierCommit.sujet} · {age(c.dernierCommit.date)}{/if}
								</p>
							</li>
						{/each}
					</ul>
					{#if d.nonFusionnees.length}
						<h3 class="sous">
							<span class="ico" aria-hidden="true">{ICONE.fusion}</span>
							{m.dossier.pasFusionnees(d.brancheDefaut ?? '')}
							<span class="pale">{d.nonFusionnees.length}</span>
						</h3>
						<ul class="branches">
							{#each d.nonFusionnees as b (b.nom)}
								<li><code>{b.nom}</code> <span class="pale petit">{age(b.date)}</span></li>
							{/each}
						</ul>
					{/if}
				{/each}
			</Para>
		{/if}

		<Para
			titre={m.dossier.cases}
			compte={actionsDocuments.length}
			repliable
			ouvert={false}
			id="cases"
		>
			<p class="aide discret petit">
				{m.dossier.casesAide}
			</p>
			{#each actionsParFichier as [fichier, actions] (fichier)}
				<h3 class="sous">
					<a href={voir(actions[0].fichier)}>{fichier}</a>
					<span class="pale">{actions.length}</span>
				</h3>
				<ul>
					{#each actions as a (a.ligne)}
						<LigneAction action={a} lancable={false} />
					{/each}
				</ul>
			{:else}
				<p class="calme">{m.dossier.aucuneCase}</p>
			{/each}
		</Para>

		<Para
			titre={m.dossier.documents}
			compte={p.documents.length}
			repliable
			ouvert={false}
			id="documents"
		>
			{#each documentsParGenre as g (g.titre)}
				<h3 class="sous">{g.titre} <span class="pale">{g.documents.length}</span></h3>
				<ul>
					{#each g.documents as d (d.chemin)}
						<li class="ligne">
							<a href={voir(d.chemin)}>{d.titre}</a>
							<span class="pale petit">
								{d.relatif}{#if d.etatAu}{' · '}{m.dossier.etatAu(dateCourte(d.etatAu))}{/if} · {age(
									d.modifie
								)}{#if cases(d)}{' · '}{cases(d)}{/if}
							</span>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="calme">{m.dossier.aucunDocument}</p>
			{/each}
		</Para>

		<Para
			titre={m.dossier.memoire}
			compte={p.souvenirs.length}
			repliable
			ouvert={false}
			id="memoire"
		>
			{#if p.souvenirs.length}
				<ul>
					{#each p.souvenirs as s (s.chemin)}
						<li class="ligne">
							<a href={voir(s.chemin)}>{s.nom}</a>
							<span class="pale petit">{s.type ?? m.dossier.souvenir} · {age(s.modifie)}</span>
							{#if s.description}<p class="discret petit description">{s.description}</p>{/if}
						</li>
					{/each}
				</ul>
				<p class="pale petit dossiers">{m.dossier.lueDans(p.dossiersClaude.join(', '))}</p>
			{:else}
				<p class="calme">{m.dossier.aucunSouvenir}</p>
			{/if}
		</Para>

		<Para
			titre={m.dossier.passees}
			compte={p.transcripts.length}
			repliable
			ouvert={false}
			id="passees"
		>
			{#if p.transcripts.length}
				<ul>
					{#each transcripts as t (t.chemin)}
						<li class="ligne">
							<p class="pale petit">
								{ilya(
									t.modifie
								)}{#if t.plateforme}{' · '}{t.plateforme}{/if}{#if t.taille}{' · '}{m.dossier.ko(
										Math.round(t.taille / 1024)
									)}{/if}
							</p>
							{#if t.premierMessage}<p class="cite">{m.cite(t.premierMessage)}</p>{/if}
							{#if t.dernierMessage && t.dernierMessage !== t.premierMessage}
								<p class="discret petit">{m.dossier.dernierMessage(t.dernierMessage)}</p>
							{/if}
						</li>
					{/each}
				</ul>
				{#if p.transcripts.length > 8}
					<button
						type="button"
						class="bouton nu plus"
						onclick={() => (toutesLesSessions = !toutesLesSessions)}
					>
						{toutesLesSessions ? m.dossier.huit : m.dossier.toutes(p.transcripts.length)}
					</button>
				{/if}
			{:else}
				<p class="calme">{m.dossier.aucunePassee}</p>
			{/if}
		</Para>
	</div>
</div>

<style>
	.dossier {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--e4) var(--e6);
		padding: var(--e4) var(--e5) var(--e6);
	}

	@media (min-width: 1100px) {
		.dossier {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
			align-items: start;
		}
	}

	.gauche,
	.droite {
		display: flex;
		flex-direction: column;
		gap: var(--e3);
		min-width: 0;
	}

	.resume {
		max-width: var(--mesure);
		color: var(--encre-2);
		overflow-wrap: anywhere;
	}

	.resume strong {
		font-family: var(--police-code);
		font-size: 0.9rem;
		color: var(--encre);
	}

	.aide {
		max-width: var(--mesure);
		margin-bottom: var(--e2);
	}

	.calme {
		color: var(--encre-2);
		padding: var(--e1) 0;
	}

	.journal li {
		display: grid;
		grid-template-columns: 5.5ch minmax(0, 1fr);
		column-gap: var(--e2);
		padding: 6px 0;
		border-top: 1px solid var(--filet);
	}

	.journal time {
		font-family: var(--police-code);
		font-size: 0.8rem;
		color: var(--encre-3);
		padding-top: 2px;
	}

	.sessions {
		display: flex;
		flex-direction: column;
		gap: 5px;
	}

	.depot {
		margin: var(--e2) 0;
		overflow-wrap: anywhere;
	}

	.ligne {
		padding: var(--e2) 0;
		border-top: 1px solid var(--filet);
		overflow-wrap: anywhere;
	}

	.ligne .jeton {
		margin-left: 0.5ch;
	}

	.ligne > a {
		margin-right: var(--e2);
		font-weight: 600;
	}

	.description {
		max-width: var(--mesure);
		margin-top: 2px;
	}

	.branches {
		display: flex;
		flex-wrap: wrap;
		gap: var(--e1) var(--e4);
	}

	.dossiers {
		margin-top: var(--e3);
		overflow-wrap: anywhere;
	}

	.plus {
		margin-top: var(--e2);
		color: var(--encre-2);
	}

	@media (max-width: 760px) {
		.dossier {
			padding: var(--e3) var(--e3) var(--e5);
		}
	}
</style>
