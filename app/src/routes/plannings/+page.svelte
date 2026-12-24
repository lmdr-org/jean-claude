<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import type { ResumeProjet } from '@jc/shared/types.ts';
	import { m } from '#lib/i18n/index.ts';
	import { ICONE } from '#lib/icones.ts';
	import Para from '#lib/Para.svelte';
	import { compter, ETAPES } from '#lib/tableau.ts';
	import Texte from '#lib/Texte.svelte';
	import { age, court, jourCourt, libelleEtat } from '#lib/temps.ts';
	import type { PageProps } from './$types';

	/**
	 * Les plannings : tous les projets, par groupe, avec ce que porte chaque colonne de leur planning.
	 * À côté, la main courante (les journaux de tous les projets) et les dossiers hors projet.
	 */
	let { data }: PageProps = $props();

	const voies = $derived(Object.fromEntries(data.voies.map((v) => [v.id, v])));

	let archives = $state(false);
	let filtre = $state('');
	const groupes = $derived.by(() => {
		const q = filtre.trim().toLowerCase();
		const retenus = data.projets.filter(
			(p) => (archives || !p.archive) && (!q || p.nom.toLowerCase().includes(q) || p.id.includes(q))
		);
		return (
			Object.entries(Object.groupBy(retenus, (p) => p.groupe)) as [string, ResumeProjet[]][]
		).map(
			([g, liste]) =>
				[
					g,
					liste.toSorted((a, b) => (b.derniereActivite ?? 0) - (a.derniereActivite ?? 0))
				] as const
		);
	});
	const nbArchives = $derived(data.projets.filter((p) => p.archive).length);

	let toutJournal = $state(false);
	const journal = $derived(toutJournal ? data.journal : data.journal.slice(0, 12));
</script>

<svelte:head><title>{m.nav.plannings} · Jean-Claude</title></svelte:head>

<div class="plannings">
	<header class="tete">
		<h1>{m.nav.plannings}</h1>
		<label class="cherche">
			<span class="ico" aria-hidden="true">{ICONE.chercher}</span>
			<span class="sr">{m.plannings.filtrer}</span>
			<input class="champ" type="search" placeholder={m.plannings.filtrer} bind:value={filtre} />
		</label>
	</header>

	{#if data.erreur}
		<p class="erreur" role="alert">{m.erreurs.passage(data.erreur)}</p>
	{/if}

	<div class="colonnes">
		<div class="index">
			{#each groupes as [groupe, projets] (groupe)}
				<section aria-labelledby="g-{groupe}">
					<h2 id="g-{groupe}" class="plaque">
						{groupe} <span class="compte">{projets.length}</span>
					</h2>
					<table>
						<thead>
							<tr>
								<th scope="col"><span class="sr">{m.plannings.projet}</span></th>
								<th scope="col" class="etat">{m.plannings.etat}</th>
								{#each ETAPES as e (e.id)}<th scope="col" class="num {e.id}">{e.titre}</th>{/each}
								<th scope="col" class="num age">{m.plannings.activite}</th>
							</tr>
						</thead>
						<tbody>
							{#each projets as p (p.id)}
								{@const v = voies[p.id]}
								<tr class={{ calme: !v || !v.tickets.some((t) => t.colonne !== 'fait') }}>
									<th scope="row">
										<a href={resolve('/projet/[id]', { id: p.id })}>{p.nom}</a>
										{#if p.compteurs.bloquants}<span class="bloque" title={m.plannings.bloquant}>
												<span class="ico" aria-hidden="true">{ICONE.bloquant}</span>
												<span class="sr">{m.plannings.bloque}</span>
											</span>{/if}
										{#if p.compteurs.sessionsVives}<span
												class="vive"
												title={m.plannings.sessionOuverte}
											>
												<span class="ico" aria-hidden="true">{ICONE.travaille}</span>
												<span class="sr">{m.plannings.sessionOuverte}</span>
											</span>{/if}
									</th>
									<td class="etat"><span class="e-{p.etat}">{libelleEtat(p.etat)}</span></td>
									{#each ETAPES as e (e.id)}
										<td class="num {e.id}">{v ? compter(v, e.id) || '' : ''}</td>
									{/each}
									<td class="num age">{age(p.derniereActivite)}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</section>
			{:else}
				<p class="calme">{m.plannings.aucun(filtre)}</p>
			{/each}
			{#if nbArchives}
				<button type="button" class="bouton nu plus" onclick={() => (archives = !archives)}>
					{m.plannings.archives(archives, nbArchives)}
				</button>
			{/if}
		</div>

		<aside class="cote">
			<Para titre={m.plannings.mainCourante} compte={data.journal.length} id="courante">
				{#if journal.length}
					<ol class="courante">
						{#each journal as n, i (i)}
							<li>
								<time class="pale">{jourCourt(n.date)}</time>
								<a href={resolve('/projet/[id]', { id: n.projet })}>{n.nom}</a>
								<span class="discret"><Texte texte={n.texte} /></span>
							</li>
						{/each}
					</ol>
					{#if data.journal.length > 12}
						<button
							type="button"
							class="bouton nu plus"
							onclick={() => (toutJournal = !toutJournal)}
						>
							{toutJournal ? m.plannings.douze : m.plannings.toutes(data.journal.length)}
						</button>
					{/if}
				{:else}
					<p class="calme">{m.plannings.journalVide}</p>
				{/if}
			</Para>

			{#if data.orphelins.length}
				<Para
					titre={m.plannings.horsProjet}
					compte={data.orphelins.length}
					repliable
					ouvert={false}
					id="orphelins"
				>
					<p class="aide discret petit">
						{m.plannings.horsProjetAide[0]}<code>{m.plannings.anciensChemins}</code>{m.plannings
							.horsProjetAide[1]}<code>projets.yaml</code>.
					</p>
					<ul class="orphelins">
						{#each data.orphelins as o (o.nom)}
							<li>
								<span>{court(o.nom.replace(/^-/, '/').replace(/-/g, '/'))}</span>
								<span class="pale petit">
									{m.plannings.sessions(o.transcripts)} · {age(o.modifie)}
								</span>
							</li>
						{/each}
					</ul>
				</Para>
			{/if}

			<p class="version pale petit">
				jean-claude {page.data.sante?.version ?? ''} · {m.plannings.projets(data.projets.length)}
			</p>
		</aside>
	</div>
</div>

<style>
	.plannings {
		min-height: calc(100dvh - var(--barre) - var(--bandeau, 0px));
		padding: var(--e4) var(--e5) var(--e6);
		background: var(--acier);
	}

	.tete {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--e2) var(--e4);
		margin-bottom: var(--e4);
	}

	h1 {
		font-size: 1.95rem;
		font-weight: 700;
		line-height: 1.05;
	}

	.cherche {
		display: flex;
		align-items: center;
		gap: var(--e1);
		color: var(--encre-2);
	}

	.cherche .champ {
		width: 14rem;
		color: var(--encre);
		border-bottom-color: var(--encre-2);
	}

	.colonnes {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--e5);
	}

	.index {
		flex: 999 1 38rem;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: var(--e4);
	}

	.cote {
		flex: 1 1 20rem;
		max-width: 30rem;
		min-width: 0;
	}

	table {
		width: 100%;
		border-collapse: collapse;
		background: var(--carton);
		border: 1px solid var(--fente);
		border-top: 0;
		font-variant-numeric: tabular-nums;
	}

	thead th {
		padding: var(--e1) var(--e2);
		color: var(--encre-2);
		font-family: var(--police-titre);
		font-size: 0.8rem;
		font-weight: 600;
		text-align: left;
		border-bottom: 1px solid var(--fente);
	}

	tbody th,
	tbody td {
		padding: 6px var(--e2);
		border-top: 1px solid var(--filet);
		text-align: left;
		vertical-align: baseline;
		font-weight: 400;
	}

	tbody th {
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	tbody th a {
		text-decoration: none;
	}

	tbody th a:hover {
		text-decoration: underline;
	}

	.calme th {
		font-weight: 400;
	}

	.bloque {
		margin-left: var(--e1);
		color: var(--rouge);
	}

	.vive {
		margin-left: var(--e1);
		color: var(--vert);
	}

	.etat {
		color: var(--encre-2);
		white-space: nowrap;
	}

	.num {
		width: 5.2rem;
		text-align: right;
		white-space: nowrap;
	}

	td.num {
		font-size: 0.9rem;
		color: var(--encre-2);
	}

	td.a-toi {
		color: var(--orange);
		font-weight: 700;
	}

	td.age {
		color: var(--encre-3);
	}

	.plus {
		align-self: flex-start;
		color: var(--encre-2);
	}

	/* La main courante : une feuille accrochée sous sa plaque, comme le tableau à côté. */
	.courante {
		margin-top: calc(-1 * var(--e2));
		padding: 0 var(--e3);
		background: var(--carton);
		border: 1px solid var(--fente);
		border-top: 0;
	}

	.courante li:first-child {
		border-top: 0;
	}

	.courante li {
		display: grid;
		grid-template-columns: 5.5ch minmax(0, 1fr);
		column-gap: var(--e2);
		padding: 6px 0;
		border-top: 1px solid var(--filet);
		font-size: 0.93rem;
	}

	.courante li > span {
		grid-column: 2;
	}

	.courante time {
		font-size: 0.82rem;
		font-variant-numeric: tabular-nums;
	}

	.courante a {
		font-weight: 600;
	}

	.aide {
		margin-bottom: var(--e3);
	}

	.orphelins li {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: var(--e2);
		padding: 6px 0;
		border-top: 1px solid var(--filet);
		overflow-wrap: anywhere;
	}

	.version {
		margin-top: var(--e3);
	}

	.calme {
		color: var(--encre-2);
	}

	@media (max-width: 760px) {
		.plannings {
			padding: var(--e3) var(--e3) var(--e5);
		}

		h1 {
			font-size: 1.7rem;
		}

		.cherche,
		.cherche .champ {
			width: 100%;
		}

		.etat,
		.ensuite,
		.en-cours,
		.a-verifier,
		.fait {
			display: none;
		}

		.cote {
			max-width: none;
		}
	}
</style>
