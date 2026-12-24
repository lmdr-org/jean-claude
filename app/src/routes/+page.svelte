<script lang="ts">
	import { resolve } from '$app/paths';
	import { MediaQuery } from 'svelte/reactivity';
	import Commencer from '#lib/Commencer.svelte';
	import Fiche from '#lib/Fiche.svelte';
	import { langue, locale, m } from '#lib/i18n/index.ts';
	import { ICONE } from '#lib/icones.ts';
	import LigneSession from '#lib/LigneSession.svelte';
	import { NOMS } from '#lib/reglages.svelte.ts';
	import { bloquants, etape, racks } from '#lib/tableau.ts';
	import Texte from '#lib/Texte.svelte';
	import { court } from '#lib/temps.ts';
	import type { PageProps } from './$types';

	/**
	 * Maintenant : ce qui t'attend dans tous les projets. Les sessions qui attendent une réponse, ce qui
	 * bloque, puis tes gestes rangés par planning ; chaque tête de fiche ouvre la fiche dans son planning.
	 */
	let { data }: PageProps = $props();

	const visite = __DEMO__ ? import('#lib/demo/Visite.svelte') : null;

	/** Une installation neuve : aucun projet n'a de suivi, donc rien à montrer que les projets. */
	const vierge = $derived(!data.voies.length);
	const noms = $derived(Object.fromEntries(data.projets.map((p) => [p.id, p.nom])));
	const attendent = $derived(data.sessions.filter((s) => s.statut !== 'busy'));
	const travaillent = $derived(data.sessions.filter((s) => s.statut === 'busy'));
	const bloque = $derived(bloquants(data.voies));
	const nbBloque = $derived(bloque.length + data.bloquantsRunbooks.length);
	const gestes = $derived(racks(data.voies));
	const nbGestes = $derived(gestes.reduce((n, r) => n + r.aToi, 0));

	/** Au-delà, les bloquants et les plannings se déplient à la demande. Au téléphone, quatre
	 * bloquants : que les plannings arrivent dans le premier écran. */
	const etroit = new MediaQuery('max-width: 760px');
	const VUS_BLOQUANTS = $derived(etroit.current ? 4 : 6);
	const VUS_PLANNINGS = 7;
	let tousBloquants = $state(false);
	let tousPlannings = $state(false);
	const bloqueVus = $derived(tousBloquants ? bloque : bloque.slice(0, VUS_BLOQUANTS));
	const runbooksVus = $derived(
		tousBloquants
			? data.bloquantsRunbooks
			: data.bloquantsRunbooks.slice(0, Math.max(0, VUS_BLOQUANTS - bloque.length))
	);
	const cachesBloquants = $derived(nbBloque - bloqueVus.length - runbooksVus.length);
	const gestesVus = $derived(tousPlannings ? gestes : gestes.slice(0, VUS_PLANNINGS));

	const jour = $derived.by(() => {
		void data;
		const d = new Date();
		const j = d.toLocaleDateString(
			locale,
			langue === 'fr'
				? { weekday: 'long', day: '2-digit', month: '2-digit' }
				: { weekday: 'long', day: 'numeric', month: 'long' }
		);
		const h = d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
		return `${j}, ${h}`;
	});

	const fiche = (projet: string, id: string | null) =>
		`${resolve('/projet/[id]', { id: projet })}${id ? `?fiche=${id}` : ''}`;
	const fichier = (chemin: string, ligne: number) =>
		`${resolve('/fichier')}?chemin=${encodeURIComponent(chemin)}#L${ligne}`;
</script>

<svelte:head><title>{m.nav.maintenant} · Jean-Claude</title></svelte:head>

<div class="maintenant">
	<header class="tete">
		<h1>{m.nav.maintenant}</h1>
		<p class="jour">{jour}</p>
	</header>

	{#if data.erreur}
		<p class="erreur" role="alert">{m.erreurs.passage(data.erreur)}</p>
	{/if}

	<div class="colonnes">
		<div class="principal">
			{#await visite then v}{#if v}<v.default />{/if}{/await}
			<section aria-labelledby="sessions">
				<h2 id="sessions" class="plaque" style:--compte="var(--compte-session)">
					{m.maintenant.attendent} <span class="compte">{attendent.length}</span>
				</h2>
				{#if attendent.length}
					<ul class="rangee">
						{#each attendent as s (s.sessionId)}
							<LigneSession session={s} nomProjet={s.projet ? noms[s.projet] : null} />
						{/each}
					</ul>
				{:else}
					<p class="calme">{m.maintenant.aucuneSession}</p>
				{/if}
			</section>

			{#if vierge}
				<Commencer projets={data.projets} />
			{:else}
				<section aria-labelledby="bloque">
					<h2 id="bloque" class="plaque" style:--compte="var(--compte-bloque)">
						{m.maintenant.bloque} <span class="compte">{nbBloque}</span>
					</h2>
					{#if nbBloque}
						<ul class="rangee">
							{#each bloqueVus as { voie, ticket } (voie.id + ticket.id)}
								<li>
									<Fiche
										{ticket}
										href={fiche(voie.id, ticket.id)}
										projet={voie.nom}
										etiquette={etape(ticket.colonne).titre.toLowerCase()}
									/>
								</li>
							{/each}
							{#each runbooksVus as a (a.fichier + a.ligne)}
								<li>
									<a class="tete-fiche b-bloque bloque runbook" href={fichier(a.fichier, a.ligne)}>
										<span class="id">{a.relatif.split('/').pop()}</span>
										<span class="texte">
											<strong>{noms[a.projet] ?? a.projet}</strong> · <Texte texte={a.texte} />
										</span>
									</a>
								</li>
							{/each}
						</ul>
						{#if cachesBloquants > 0}
							<button type="button" class="encore" onclick={() => (tousBloquants = true)}>
								{m.maintenant.autres(cachesBloquants)}
								<span class="ico" aria-hidden="true">{ICONE.ferme}</span>
							</button>
						{/if}
					{:else}
						<p class="calme">{m.maintenant.rienNeBloque}</p>
					{/if}
				</section>
			{/if}
		</div>

		<aside class="cote">
			{#if travaillent.length}
				<section aria-labelledby="travaille" class="travaille">
					<h2 id="travaille" class="sr">{m.maintenant.travaillent}</h2>
					<ul>
						{#each travaillent as s (s.sessionId)}
							<li>
								<span class="ico" aria-hidden="true">{ICONE.travaille}</span>
								<span>
									{m.maintenant.travaille(NOMS[s.agent])}
									{#if s.jobId}
										<a href={resolve('/session/[job]', { job: s.jobId })}>
											{s.nom ?? court(s.cwd)}
										</a>
									{:else}{s.nom ?? court(s.cwd)}{/if}
									{#if s.projet}<span class="discret insecable">
											({noms[s.projet] ?? s.projet})
										</span>{/if}
								</span>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if !vierge}
				<section aria-labelledby="gestes">
					<h2 id="gestes" class="plaque" style:--compte="var(--compte-toi)">
						{m.maintenant.gestes} <span class="compte">{nbGestes}</span>
					</h2>
					{#if gestes.length}
						<ul class="racks">
							{#each gestesVus as r (r.voie.id)}
								<li>
									<a class="rack" href={resolve('/projet/[id]', { id: r.voie.id })}>
										<strong>{r.voie.nom}</strong>
										<span class="nb">{m.maintenant.aToiSur(r.aToi, r.ouvertes)}</span>
									</a>
									<Fiche ticket={r.premiere} href={fiche(r.voie.id, r.premiere.id)} />
								</li>
							{/each}
						</ul>
						{#if gestes.length > gestesVus.length}
							<button type="button" class="encore" onclick={() => (tousPlannings = true)}>
								{m.maintenant.autresPlannings(gestes.length - gestesVus.length)}
								<span class="ico" aria-hidden="true">{ICONE.ferme}</span>
							</button>
						{/if}
					{:else}
						<p class="calme">{m.maintenant.aucunGeste}</p>
					{/if}
				</section>
			{/if}
		</aside>
	</div>
</div>

<style>
	.maintenant {
		min-height: calc(100dvh - var(--barre) - var(--bandeau, 0px));
		padding: var(--e4) var(--e5) var(--e6);
		background: var(--acier);
	}

	.tete {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 var(--e4);
		margin-bottom: var(--e4);
	}

	h1 {
		font-size: 1.95rem;
		font-weight: 700;
		line-height: 1.05;
	}

	.jour {
		color: var(--encre-2);
		font-size: 0.93rem;
	}

	.colonnes {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--e5);
	}

	.principal {
		flex: 999 1 34rem;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: var(--e5);
	}

	.cote {
		flex: 1 1 20rem;
		max-width: 28rem;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: var(--e4);
	}

	.rangee {
		display: flex;
		flex-direction: column;
		gap: 5px;
		margin-top: var(--e2);
	}

	.runbook .id {
		max-width: 12ch;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.calme {
		margin-top: var(--e2);
		padding: var(--e2) var(--e1);
		color: var(--encre-2);
	}

	.encore {
		display: inline-flex;
		align-items: center;
		gap: var(--e1);
		min-height: 40px;
		margin-top: var(--e1);
		padding: 0 2px;
		border: 0;
		background: none;
		color: var(--encre-2);
		font-size: 0.9rem;
	}

	.encore:hover {
		color: var(--encre);
		text-decoration: underline;
	}

	.travaille li {
		display: flex;
		align-items: baseline;
		gap: var(--e2);
		font-size: 0.93rem;
	}

	.travaille .ico {
		color: var(--vert);
	}

	.racks {
		display: flex;
		flex-direction: column;
		gap: var(--e3);
		margin-top: var(--e2);
	}

	.racks li {
		display: flex;
		flex-direction: column;
		gap: 3px;
	}

	.rack {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--e2);
		padding: 0 2px;
		text-decoration: none;
	}

	.rack strong {
		font-family: var(--police-titre);
		font-size: 1.03rem;
		font-weight: 700;
	}

	.rack:hover strong {
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}

	.rack .nb {
		font-size: 0.85rem;
		font-variant-numeric: tabular-nums;
		color: var(--encre-2);
		white-space: nowrap;
	}

	.insecable {
		white-space: nowrap;
	}

	@media (max-width: 760px) {
		.maintenant {
			padding: var(--e3) var(--e3) var(--e5);
		}

		h1 {
			font-size: 1.7rem;
		}

		.colonnes,
		.principal {
			gap: var(--e4);
		}

		.cote {
			max-width: none;
		}
	}
</style>
