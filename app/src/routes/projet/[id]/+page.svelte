<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import { afterNavigate, goto, invalidate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { COLONNES, type Colonne } from '@jc/shared/suivi.ts';
	import { DONNEES, ecrire, message } from '#lib/api.ts';
	import Fiche from '#lib/Fiche.svelte';
	import FicheTiree from '#lib/FicheTiree.svelte';
	import EnTeteProjet from '#lib/EnTeteProjet.svelte';
	import { m } from '#lib/i18n/index.ts';
	import { ICONE } from '#lib/icones.ts';
	import Lanceur from '#lib/Lanceur.svelte';
	import NouvelleFiche from '#lib/NouvelleFiche.svelte';
	import { reglages } from '#lib/reglages.svelte.ts';
	import {
		compter,
		deplacer,
		etape,
		ETAPES,
		fiches,
		trouver,
		VUES,
		type Vue
	} from '#lib/tableau.ts';
	import type { PageProps } from './$types';

	/**
	 * Le planning d'un projet : ses fiches dans cinq colonnes, dans l'ordre du travail. Ce qu'on regarde
	 * est dans l'adresse : `?fiche=` la fiche tirée, `?vue=` le filtre, `?col=` la colonne au téléphone.
	 */
	let { data }: PageProps = $props();

	const etroit = new MediaQuery('(max-width: 760px)');
	const p = $derived(data.projet);

	const params = $derived(page.url.searchParams);
	const vue = $derived<Vue>(VUES.find((v) => v === params.get('vue')) ?? 'tout');
	const colonneTel = $derived<Colonne>(COLONNES.find((c) => c === params.get('col')) ?? 'a-toi');
	let recherche = $state('');

	/** L'adresse de la page, un réglage changé ; `null` l'enlève. */
	function adresse(change: Record<string, string | null>): string {
		const q = new URLSearchParams(params.toString());
		for (const [k, v] of Object.entries(change)) {
			if (v === null) q.delete(k);
			else q.set(k, v);
		}
		const s = q.toString();
		return resolve('/projet/[id]', { id: p.id }) + (s ? `?${s}` : '');
	}
	const regler = (change: Record<string, string | null>) =>
		goto(adresse(change), { replace: true, reset: false });

	/** Les déplacements que le hub n'a pas encore écrits : ^id → étape. */
	const enRoute = $state<Record<string, Colonne>>({});
	const voie = $derived(
		data.voie && Object.entries(enRoute).reduce((v, [id, vers]) => deplacer(v, id, vers), data.voie)
	);
	const filtre = $derived({ vue, recherche });

	const tiree = $derived(trouver(voie, params.get('fiche')));

	// Au téléphone, le geste « retour » remet la fiche ; le bouton doit alors faire pareil, sans
	// laisser une page en double dans l'historique.
	let retourRemet = false;
	afterNavigate(({ from, to, type }) => {
		if (!to?.url.searchParams.has('fiche')) retourRemet = false;
		else if (from?.route.id !== '/projet/[id]') retourRemet = false;
		else if (!from.url.searchParams.has('fiche')) retourRemet = type === 'link';
	});

	function remettre() {
		if (retourRemet) history.back();
		else regler({ fiche: null });
	}

	// La fiche remise reprend le focus, là où elle est maintenant.
	let derniere: string | null = null;
	$effect(() => {
		const id = tiree?.id ?? null;
		if (!id && derniere) document.getElementById(`f-${derniere}`)?.focus({ preventScroll: true });
		derniere = id;
	});

	interface Avis {
		texte: string;
		erreur?: boolean;
		annuler?: { id: string; annulation: string };
	}
	let avis = $state.raw<Avis | null>(null);
	let annule = $state(false);

	async function bouger(id: string, vers: Colonne, preuve = '') {
		enRoute[id] = vers;
		avis = null;
		try {
			const { annulation } = await ecrire<{ annulation: string }>(
				`/api/projets/${p.id}/suivi/actions/${id}/deplacer`,
				'POST',
				{ vers, preuve: preuve || null }
			);
			await invalidate(DONNEES);
			avis = { texte: m.planning.estDans(id, etape(vers).titre), annuler: { id, annulation } };
		} finally {
			delete enRoute[id];
		}
	}

	async function annuler() {
		const a = avis?.annuler;
		if (!a) return;
		annule = true;
		try {
			await ecrire(`/api/projets/${p.id}/suivi/actions/${a.id}/annuler`, 'POST', {
				annulation: a.annulation
			});
			await invalidate(DONNEES);
			const t = trouver(data.voie, a.id);
			avis = { texte: m.planning.revenue(a.id, t ? etape(t.colonne).titre : null) };
		} catch (e) {
			avis = { texte: message(e), erreur: true };
		} finally {
			annule = false;
		}
	}

	/** Depuis la fiche tirée : elle se remet une fois le déplacement écrit ; une erreur l'y laisse. */
	async function rangerTiree(vers: Colonne, preuve: string) {
		if (!tiree?.id) return;
		await bouger(tiree.id, vers, preuve);
		remettre();
	}

	// Glisser une tête de fiche d'une colonne à l'autre, au bureau.
	let tenue = $state.raw<{ id: string; colonne: Colonne } | null>(null);
	let visee = $state<Colonne | null>(null);

	function survoler(e: DragEvent, c: Colonne) {
		if (!tenue || tenue.colonne === c) return;
		e.preventDefault();
		visee = c;
	}

	async function deposer(e: DragEvent, c: Colonne) {
		if (!tenue || tenue.colonne === c) return;
		e.preventDefault();
		const { id } = tenue;
		tenue = null;
		visee = null;
		try {
			await bouger(id, c);
		} catch (err) {
			avis = { texte: message(err), erreur: true };
		}
	}

	/** Pas encore de suivi : une session est en train d'être lancée pour l'écrire. */
	let amorce = $state(false);

	/** La colonne où l'on écrit une fiche neuve (« + » sur sa plaque). */
	let ajout = $state<Colonne | null>(null);
	function ajoutee(_projet: string, id: string) {
		const ou = ajout;
		ajout = null;
		avis = { texte: m.planning.ajoutee(id, ou ? etape(ou).titre : null) };
	}

	/** Au bureau, la colonne de la fiche tirée s'élargit pour lui faire de la place ; Fait, qui se
	 * lit le moins, en rend un peu aux autres. */
	const ici = $derived(tiree && !etroit.current ? tiree.colonne : null);
	const largeurs = $derived(
		ETAPES.map((e) =>
			ici === e.id
				? 'minmax(0, 2.3fr)'
				: e.id === 'fait'
					? `minmax(0, ${ici ? 0.7 : 0.8}fr)`
					: 'minmax(0, 1fr)'
		).join(' ')
	);

	const ouvertes = $derived(voie ? voie.tickets.filter((t) => t.colonne !== 'fait') : []);
	const nbToi = $derived(ouvertes.filter((t) => t.geste).length);
	const nbBloque = $derived(ouvertes.filter((t) => t.bloquant).length);
	const dossier = $derived(resolve('/projet/[id]/dossier', { id: p.id }));

	const COMPTE: Record<Colonne, string> = {
		ensuite: 'var(--compte-ensuite)',
		'en-cours': 'var(--compte-cours)',
		'a-toi': 'var(--compte-toi)',
		'a-verifier': 'var(--compte-verifier)',
		fait: 'var(--compte-fait)'
	};
</script>

<svelte:head><title>{p.nom} · Jean-Claude</title></svelte:head>

<div class="planning">
	<EnTeteProjet
		projet={p}
		modifie={voie?.modifie ?? null}
		sessions={data.sessions}
		onglet="planning"
	>
		{#snippet outils()}
			{#if voie}
				<div class="filtres" role="group" aria-label={m.planning.quelles}>
					{#each VUES as v (v)}
						<button
							type="button"
							class={['filtre', v]}
							aria-pressed={vue === v}
							onclick={() => regler({ vue: v === 'tout' ? null : v })}
						>
							{m.planning.vues[v]}
							{#if v === 'toi'}<span class="nb">{nbToi}</span>{/if}
							{#if v === 'bloquant'}<span class="nb">{nbBloque}</span>{/if}
						</button>
					{/each}
				</div>
				<label class="cherche">
					<span class="ico" aria-hidden="true">{ICONE.chercher}</span>
					<span class="sr">{m.planning.chercher}</span>
					<input
						type="search"
						class="champ"
						placeholder={m.planning.chercher}
						autocomplete="off"
						bind:value={recherche}
					/>
				</label>
			{/if}
		{/snippet}
	</EnTeteProjet>

	{#if !voie}
		<div class="panneau vide-projet">
			<div class="sans-suivi">
				{#if p.archive}
					<h2 class="plaque">{m.planning.archive}</h2>
					<p>{m.planning.archiveAide}</p>
					<p><a class="bouton" href={dossier}>{m.planning.ouvrirDossier}</a></p>
				{:else}
					<h2 class="plaque">{m.planning.pasEncore}</h2>
					<p>
						{m.planning.pasEncoreAide(reglages.sessions)}<code>{reglages.suivi}/{p.id}.md</code>.
					</p>
					{#if amorce}
						<Lanceur projet={p.id} but="amorcer" onfermer={() => (amorce = false)} />
					{:else if reglages.sessions}
						<p>
							<button type="button" class="bouton plein" onclick={() => (amorce = true)}>
								<span class="ico" aria-hidden="true">{ICONE.lancer}</span>
								{m.planning.faireEcrire}
							</button>
						</p>
					{/if}
					<NouvelleFiche projet={p.id} onajoutee={ajoutee} onfermer={() => {}} />
				{/if}
			</div>
		</div>
	{:else}
		<div class="onglets-tel" role="group" aria-label={m.planning.colonne}>
			{#each ETAPES as e (e.id)}
				<button
					type="button"
					aria-pressed={colonneTel === e.id}
					style:--compte={COMPTE[e.id]}
					onclick={() => {
						regler({ col: e.id });
						scrollTo(0, 0);
					}}
				>
					<span class="nom">{e.titre}</span> <span class="nb">{compter(voie, e.id, filtre)}</span>
				</button>
			{/each}
		</div>

		<div
			class={['panneau', { tire: !!tiree && !etroit.current }]}
			style:grid-template-columns={largeurs}
			data-sveltekit-reset="false"
		>
			{#each ETAPES as e (e.id)}
				{@const liste = fiches(voie, e.id, filtre)}
				{@const total = compter(voie, e.id, filtre)}
				<section
					class={[
						'colonne',
						{ visee: visee === e.id, montree: colonneTel === e.id, ici: ici === e.id }
					]}
					aria-labelledby="col-{e.id}"
					ondragover={(ev) => survoler(ev, e.id)}
					ondragleave={(ev) => {
						if (!(ev.currentTarget as HTMLElement).contains(ev.relatedTarget as Node)) visee = null;
					}}
					ondrop={(ev) => deposer(ev, e.id)}
				>
					<h2 id="col-{e.id}" class="plaque" style:--compte={COMPTE[e.id]}>
						<span>{e.titre} <span class="compte">{total}</span></span>
						{#if e.ajout}
							<button
								type="button"
								class="plus"
								aria-expanded={ajout === e.id}
								onclick={() => (ajout = ajout === e.id ? null : e.id)}
								title={m.planning.ajouterDans(e.titre)}
							>
								<span class="ico" aria-hidden="true">{ICONE.ajouter}</span>
								<span class="sr">{m.planning.ajouterDans(e.titre)}</span>
							</button>
						{/if}
					</h2>
					<div class="fente">
						{#if ajout === e.id}
							<div class="ajout">
								<NouvelleFiche
									projet={p.id}
									colonne={e.id}
									fixe
									onajoutee={ajoutee}
									onfermer={() => (ajout = null)}
								/>
							</div>
						{/if}
						{#if liste.length}
							<ul>
								{#each liste as t (t.id ?? t.ligne)}
									<li>
										{#if tiree && t.id === tiree.id && !etroit.current}
											{#key tiree.id}
												<FicheTiree
													{voie}
													ticket={tiree}
													pleinEcran={false}
													onranger={rangerTiree}
													onremettre={remettre}
												/>
											{/key}
										{:else}
											<Fiche
												ticket={t}
												id="f-{t.id}"
												href={t.id ? adresse({ fiche: t.id }) : null}
												glissable={!etroit.current}
												remplace={!!tiree}
												onprise={() => (tenue = { id: t.id!, colonne: t.colonne })}
												onlache={() => {
													tenue = null;
													visee = null;
												}}
											/>
										{/if}
									</li>
								{/each}
							</ul>
						{:else if ajout !== e.id}
							<p class="vide">
								{recherche.trim() || vue !== 'tout'
									? m.planning.aucuneFiche
									: m.planning.vide[e.id]}
							</p>
						{/if}
						{#if e.id === 'fait' && total > liste.length && !recherche.trim()}
							<a class="encore" href="{dossier}#faites">
								{m.planning.toutesFaites(total)}
								<span class="ico" aria-hidden="true">{ICONE.aller}</span>
							</a>
						{/if}
					</div>
				</section>
			{/each}
		</div>
	{/if}
</div>

{#if voie && tiree && etroit.current}
	{#key tiree.id}
		<FicheTiree {voie} ticket={tiree} pleinEcran onranger={rangerTiree} onremettre={remettre} />
	{/key}
{/if}

{#if params.has('fiche') && !tiree && voie}
	<div class="avis" role="status">
		<span>{m.planning.disparue}</span>
		<button type="button" class="bouton nu" onclick={() => regler({ fiche: null })}>
			{m.fermer}
		</button>
	</div>
{:else if avis}
	<div class={['avis', { echec: avis.erreur }]} role={avis.erreur ? 'alert' : 'status'}>
		<span>{avis.texte}</span>
		{#if avis.annuler}
			<button type="button" class="bouton" disabled={annule} onclick={annuler}>{m.annuler}</button>
		{/if}
		<button
			type="button"
			class="bouton nu"
			onclick={() => (avis = null)}
			aria-label={m.planning.fermerAvis}
		>
			<span class="ico" aria-hidden="true">{ICONE.retirer}</span>
		</button>
	</div>
{/if}

<style>
	/* Au bureau, le planning tient l'écran : le bandeau en haut, le panneau dessous, chaque colonne
	   défile seule. */
	.planning {
		display: flex;
		flex-direction: column;
		height: calc(100dvh - var(--barre) - var(--bandeau, 0px));
	}

	.filtres {
		display: flex;
		border: 1px solid var(--filet-fort);
	}

	.filtre {
		display: inline-flex;
		align-items: center;
		gap: var(--e1);
		min-height: 38px;
		padding: 0 var(--e3);
		border: 0;
		background: var(--papier);
		font-family: var(--police-titre);
		font-size: 0.97rem;
		font-weight: 600;
	}

	.filtre + .filtre {
		border-left: 1px solid var(--filet-fort);
	}

	.filtre:hover:not([aria-pressed='true']) {
		background: var(--papier-2);
	}

	.filtre.bloquant {
		color: var(--rouge);
	}

	.filtre .nb {
		font-family: var(--police-code);
		font-size: 0.78rem;
		font-weight: 400;
	}

	.filtre[aria-pressed='true'] {
		background: var(--encre);
		color: var(--papier);
	}

	.cherche {
		display: flex;
		align-items: center;
		gap: var(--e1);
		color: var(--encre-2);
	}

	.cherche .champ {
		width: 12rem;
		color: var(--encre);
	}

	/* Le panneau d'acier : cinq colonnes ; celle de la fiche tirée s'élargit. */
	.panneau {
		flex: 1;
		min-height: 0;
		display: grid;
		gap: var(--e3);
		padding: var(--e4) var(--e5) var(--e4);
		background: var(--acier);
	}

	@media (prefers-reduced-motion: no-preference) {
		.panneau {
			transition: grid-template-columns 0.2s var(--sortie);
		}
	}

	/* Une fiche tirée : les colonnes d'à côté rétrécissent, leurs têtes passent sur deux lignes
	   pour rester lisibles (le retrait vertical en marge : voir Fiche.svelte). */
	.panneau.tire .colonne:not(.ici) :global(.tete-fiche) {
		align-items: baseline;
	}

	.panneau.tire .colonne:not(.ici) :global(.tete-fiche > .texte) {
		padding-block: 0;
		margin-block: 6px;
		white-space: normal;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow-wrap: anywhere;
	}

	.colonne {
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
	}

	.plaque {
		flex: none;
	}

	.plus {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 32px;
		min-height: 28px;
		margin-right: calc(-1 * var(--e2));
		padding: 0;
		border: 0;
		background: none;
		opacity: 0.8;
	}

	.plus:hover,
	.plus[aria-expanded='true'] {
		opacity: 1;
		background: color-mix(in oklab, var(--sur-plaque) 18%, transparent);
	}

	.fente {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		margin-top: var(--e2);
		padding: 0 2px var(--e3) 0;
		scrollbar-width: thin;
		scrollbar-color: var(--filet-fort) transparent;
	}

	.fente ul {
		display: flex;
		flex-direction: column;
		gap: 5px;
	}

	.visee .fente {
		outline: 2px dashed var(--encre-2);
		outline-offset: -2px;
		background: color-mix(in oklab, var(--acier) 70%, var(--papier));
	}

	.ajout {
		margin-bottom: var(--e2);
		padding: var(--e3);
		background: var(--papier);
		border: 1px solid var(--encre);
	}

	.vide {
		padding: var(--e2) var(--e1);
		color: var(--encre-2);
		font-size: 0.9rem;
	}

	.encore {
		display: inline-flex;
		align-items: center;
		gap: var(--e1);
		margin-top: var(--e2);
		padding: var(--e1) 2px;
		color: var(--encre-2);
		font-size: 0.87rem;
		text-decoration: none;
	}

	.encore:hover {
		color: var(--encre);
	}

	.onglets-tel {
		display: none;
	}

	.vide-projet {
		display: block;
		overflow-y: auto;
	}

	.sans-suivi {
		display: flex;
		flex-direction: column;
		gap: var(--e3);
		max-width: 36rem;
		padding-bottom: var(--e4);
	}

	.sans-suivi > p {
		max-width: var(--mesure);
	}

	.sans-suivi :global(.nouvelle) {
		padding: var(--e3);
		background: var(--papier);
		border: 1px solid var(--encre);
	}

	.avis {
		position: fixed;
		left: var(--e5);
		bottom: max(var(--e4), env(safe-area-inset-bottom));
		z-index: 6;
		display: flex;
		align-items: center;
		gap: var(--e3);
		max-width: min(72ch, calc(100vw - 2 * var(--e4)));
		padding: var(--e2) var(--e2) var(--e2) var(--e4);
		background: var(--papier);
		border: 1px solid var(--encre);
		box-shadow: var(--ombre);
	}

	.avis.echec {
		border-color: var(--rouge);
	}

	@media (max-width: 1100px) {
		.cherche .champ {
			width: 9rem;
		}
	}

	/* Au téléphone : une colonne à la fois, « À toi » d'abord, la page défile. */
	@media (max-width: 760px) {
		.planning {
			height: auto;
			min-height: calc(100dvh - var(--barre) - var(--bandeau, 0px) - var(--barre-bas));
		}

		.filtres,
		.cherche {
			display: none;
		}

		.onglets-tel {
			position: sticky;
			top: var(--barre);
			z-index: 2;
			/* Les cinq étapes tiennent dans la largeur : le nom au-dessus, le compte dessous. */
			display: grid;
			grid-template-columns: repeat(5, minmax(0, 1fr));
			gap: 4px;
			padding: var(--e2) var(--e3);
			background: var(--papier);
			border-bottom: 1px solid var(--acier-2);
		}

		.onglets-tel button {
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
			gap: 1px;
			min-width: 0;
			min-height: 48px;
			padding: 4px 2px;
			border: 1px solid var(--filet-fort);
			background: var(--papier);
			font-family: var(--police-titre);
			font-size: 0.95rem;
			font-weight: 700;
			line-height: 1.1;
		}

		.onglets-tel .nom {
			max-width: 100%;
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;
		}

		.onglets-tel .nb {
			font-family: var(--police-code);
			font-size: 0.78rem;
			font-weight: 400;
			color: var(--encre-2);
		}

		.onglets-tel button[aria-pressed='true'] {
			background: var(--plaque);
			border-color: var(--plaque);
			color: var(--sur-plaque);
		}

		.onglets-tel button[aria-pressed='true'] .nb {
			color: var(--compte);
		}

		.panneau {
			display: block;
			padding: var(--e3) var(--e3) var(--e5);
			min-height: 60dvh;
		}

		.colonne {
			display: none;
		}

		.colonne.montree {
			display: flex;
		}

		.colonne .plaque {
			display: none;
		}

		.fente {
			overflow: visible;
			margin-top: 0;
			padding: 0;
		}

		.avis {
			left: var(--e3);
			right: var(--e3);
			bottom: calc(var(--barre-bas) + var(--e2) + env(safe-area-inset-bottom));
			justify-content: space-between;
		}

		.avis .bouton {
			min-height: 44px;
		}
	}
</style>
