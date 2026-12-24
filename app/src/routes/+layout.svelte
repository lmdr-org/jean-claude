<script lang="ts">
	import '../app.css';
	import { goto, invalidate, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import type { ResumeProjet } from '@jc/shared/types.ts';
	import { capturerJeton } from '#lib/acces.ts';
	import { DONNEES, lire, message, rafraichir } from '#lib/api.ts';
	import { changerLangue, langue, locale, m } from '#lib/i18n/index.ts';
	import { ICONE } from '#lib/icones.ts';
	import NouvelleFiche from '#lib/NouvelleFiche.svelte';
	import { dateHeure, ilya } from '#lib/temps.ts';
	import { theme } from '#lib/theme.svelte.ts';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	/** La démonstration dit qu'elle en est une ; hors d'elle, rien de tout ça n'est construit. */
	const bandeau = __DEMO__ ? import('#lib/demo/Bandeau.svelte') : null;

	let relecture = $state(false);
	let erreur = $state<string | null>(null);

	// Les sessions changent vite : on recharge les données toutes les 30 s, onglet visible.
	$effect(() => {
		const minuterie = setInterval(() => {
			if (document.visibilityState === 'visible') invalidate(DONNEES);
		}, 30_000);
		return () => clearInterval(minuterie);
	});

	// Le lien collé dans un onglet déjà ouvert ne change que le `#` : rien ne se recharge seul.
	$effect(() => {
		const surLien = () => {
			if (!/jeton=/.test(location.hash)) return;
			capturerJeton();
			location.reload();
		};
		addEventListener('hashchange', surLien);
		return () => removeEventListener('hashchange', surLien);
	});

	async function relire() {
		relecture = true;
		erreur = null;
		try {
			await rafraichir();
			await invalidateAll();
		} catch (e) {
			erreur = message(e);
		} finally {
			relecture = false;
		}
	}

	const passage = $derived(data.sante?.passage ?? null);
	const route = $derived(page.route.id ?? '');
	const ici = $derived<'maintenant' | 'plannings' | null>(
		route === '/'
			? 'maintenant'
			: route.startsWith('/plannings') || route.startsWith('/projet')
				? 'plannings'
				: null
	);
	/** Le planning où l'on est : une fiche neuve s'y écrit d'office. */
	const projetIci = $derived(route.startsWith('/projet/') ? (page.params.id ?? null) : null);

	// Aller au planning d'un projet : la liste se lit au premier usage du champ.
	let projets = $state.raw<ResumeProjet[]>([]);
	let cherche = $state('');
	function chargerProjets() {
		if (projets.length) return;
		lire<{ projets: ResumeProjet[] }>(fetch, '/api/projets').then(
			(r) => (projets = r.projets.toSorted((a, b) => a.nom.localeCompare(b.nom, locale))),
			() => {}
		);
	}
	function allerAuPlanning(e: SubmitEvent | Event) {
		e.preventDefault();
		const q = cherche.trim().toLowerCase();
		if (!q) return;
		const p =
			projets.find((x) => x.nom.toLowerCase() === q || x.id === q) ??
			projets.find((x) => x.nom.toLowerCase().startsWith(q));
		if (!p) return;
		cherche = '';
		(document.activeElement as HTMLElement | null)?.blur();
		goto(resolve('/projet/[id]', { id: p.id }));
	}

	// « + Fiche » : un dialogue, d'où qu'on soit.
	let dialogue = $state<HTMLDialogElement>();
	let nouvelle = $state(false);
	function ouvrirNouvelle() {
		nouvelle = true;
		dialogue?.showModal();
	}
	function fermerNouvelle() {
		dialogue?.close();
		nouvelle = false;
	}
	function ajoutee(projet: string, id: string) {
		fermerNouvelle();
		goto(`${resolve('/projet/[id]', { id: projet })}?fiche=${id}`);
	}
</script>

<header class="barre">
	<a class="marque" href={resolve('/')}>Jean-Claude</a>
	<nav class="vues" aria-label={m.nav.vues}>
		<a href={resolve('/')} aria-current={ici === 'maintenant' ? 'page' : undefined}>
			{m.nav.maintenant}
		</a>
		<a href={resolve('/plannings')} aria-current={ici === 'plannings' ? 'page' : undefined}>
			{m.nav.plannings}
		</a>
	</nav>
	<form class="aller" role="search" onsubmit={allerAuPlanning}>
		<label for="aller-planning">
			<span class="ico" aria-hidden="true">{ICONE.chercher}</span>
			<span class="sr">{m.nav.allerAu}</span>
		</label>
		<input
			id="aller-planning"
			class="champ"
			list="liste-projets"
			placeholder={m.nav.allerPlace}
			autocomplete="off"
			bind:value={cherche}
			onfocus={chargerProjets}
			onchange={allerAuPlanning}
		/>
		<datalist id="liste-projets">
			{#each projets as p (p.id)}<option value={p.nom}></option>{/each}
		</datalist>
	</form>
	<button type="button" class="bouton accent ajouter" onclick={ouvrirNouvelle}>
		<span class="ico" aria-hidden="true">{ICONE.ajouter}</span>
		{m.nav.fiche}
	</button>
	<p class="etat">
		<span class="releve" title={passage ? m.nav.etatAu(dateHeure(passage)) : undefined}>
			{data.sante ? m.nav.relu(ilya(passage)) : m.nav.injoignable}
		</span>
		<button
			type="button"
			class="bouton nu outil"
			onclick={relire}
			disabled={relecture}
			aria-label={relecture ? m.nav.relecture : m.nav.relire}
			title={m.nav.relire}
		>
			<span class={['ico', { tourne: relecture }]} aria-hidden="true">
				{relecture ? ICONE.chargement : ICONE.relire}
			</span>
		</button>
		<button
			type="button"
			class="bouton nu outil sigle"
			onclick={changerLangue}
			lang={langue === 'fr' ? 'en' : 'fr'}
			aria-label={m.langue.autre}
			title={m.langue.autre}
		>
			{m.langue.sigle}
		</button>
		<button
			type="button"
			class="bouton nu outil"
			onclick={() => theme.suivant()}
			aria-label={m.nav.theme(theme.libelle)}
			title={theme.libelle}
		>
			<span class="ico" aria-hidden="true">{ICONE.theme}</span>
		</button>
	</p>
</header>

{#await bandeau then b}{#if b}<b.default />{/if}{/await}

{#if erreur}<p class="erreur relecture" role="alert">{erreur}</p>{/if}

<main>
	{@render children()}
</main>

<nav class="navbas" aria-label={m.nav.vues}>
	<a href={resolve('/')} aria-current={ici === 'maintenant' ? 'page' : undefined}>
		<span class="ico" aria-hidden="true">{ICONE.maintenant}</span>
		{m.nav.maintenant}
	</a>
	<a href={resolve('/plannings')} aria-current={ici === 'plannings' ? 'page' : undefined}>
		<span class="ico" aria-hidden="true">{ICONE.tableau}</span>
		{m.nav.plannings}
	</a>
	<button type="button" class="fiche-bas" onclick={ouvrirNouvelle}>
		<span class="ico" aria-hidden="true">{ICONE.ajouter}</span>
		{m.nav.fiche}
	</button>
</nav>

<dialog
	class="dialogue-nouvelle"
	bind:this={dialogue}
	aria-labelledby="titre-nouvelle"
	oncancel={(e) => {
		e.preventDefault();
		fermerNouvelle();
	}}
>
	<h2 id="titre-nouvelle" class="plaque">{m.nav.ficheNeuve}</h2>
	<div class="corps-nouvelle">
		{#if nouvelle}
			{#key projetIci}
				<NouvelleFiche projet={projetIci} onajoutee={ajoutee} onfermer={fermerNouvelle} />
			{/key}
		{/if}
	</div>
</dialog>

<style>
	.barre {
		position: sticky;
		top: 0;
		z-index: 4;
		display: flex;
		align-items: center;
		gap: var(--e4);
		min-height: var(--barre);
		padding: 0 var(--e4);
		padding-top: env(safe-area-inset-top);
		background: var(--papier);
		border-bottom: 1px solid var(--acier-2);
	}

	.marque {
		font-family: var(--police-titre);
		font-size: 1.2rem;
		font-weight: 700;
		letter-spacing: 0.01em;
		text-decoration: none;
		white-space: nowrap;
	}

	.vues {
		display: flex;
		align-self: stretch;
		gap: var(--e1);
	}

	.vues a {
		display: flex;
		align-items: center;
		padding: 0 var(--e3);
		border-bottom: 3px solid transparent;
		margin-bottom: -1px;
		color: var(--encre-2);
		font-family: var(--police-titre);
		font-size: 1rem;
		font-weight: 600;
		text-decoration: none;
	}

	.vues a:hover {
		color: var(--encre);
		border-bottom-color: var(--filet-fort);
	}

	.vues a[aria-current] {
		color: var(--encre);
		font-weight: 700;
		border-bottom-color: var(--encre);
	}

	.aller {
		display: flex;
		align-items: center;
		gap: var(--e1);
		margin-left: auto;
		color: var(--encre-2);
	}

	.aller .champ {
		width: 16rem;
		max-width: 30vw;
		color: var(--encre);
	}

	.etat {
		display: flex;
		align-items: center;
		gap: 2px;
		color: var(--encre-2);
		font-size: 0.85rem;
		white-space: nowrap;
	}

	.releve {
		margin-right: var(--e1);
	}

	.outil {
		min-height: 40px;
		min-width: 40px;
		padding: 0;
		color: var(--encre-2);
	}

	/* La langue où l'on irait, écrite comme une plaque : elle se lit sans son infobulle. */
	.sigle {
		font-family: var(--police-titre);
		font-size: 0.95rem;
		font-weight: 600;
	}

	.outil:hover:not(:disabled) {
		color: var(--encre);
	}

	@media (prefers-reduced-motion: no-preference) {
		.tourne {
			animation: tourne 1s linear infinite;
		}
	}

	@keyframes tourne {
		to {
			transform: rotate(1turn);
		}
	}

	.relecture {
		margin: var(--e3) var(--e4);
	}

	.navbas {
		display: none;
	}

	.dialogue-nouvelle {
		width: min(34rem, calc(100vw - 2 * var(--e4)));
		max-height: calc(100dvh - 2 * var(--e4));
		margin: calc(var(--barre) + var(--e3)) var(--e4) auto auto;
		padding: 0;
		background: var(--papier);
		color: var(--encre);
		border: 1px solid var(--encre);
		box-shadow: var(--ombre);
		overflow-y: auto;
	}

	.dialogue-nouvelle::backdrop {
		background: rgb(16 15 15 / 0.35);
	}

	.corps-nouvelle {
		padding: var(--e4);
	}

	@media (max-width: 760px) {
		.vues,
		.aller,
		.ajouter,
		.releve {
			display: none;
		}

		.etat {
			margin-left: auto;
		}

		main {
			padding-bottom: calc(var(--barre-bas) + env(safe-area-inset-bottom));
		}

		/* Au téléphone : la barre du bas, sous le pouce. */
		.navbas {
			position: fixed;
			inset: auto 0 0 0;
			z-index: 4;
			display: grid;
			grid-template-columns: repeat(3, minmax(0, 1fr));
			padding-bottom: env(safe-area-inset-bottom);
			background: var(--papier);
			border-top: 1px solid var(--acier-2);
		}

		.navbas a,
		.navbas button {
			display: flex;
			align-items: center;
			justify-content: center;
			gap: var(--e1);
			min-height: var(--barre-bas);
			padding: 0;
			border: 0;
			border-top: 3px solid transparent;
			background: none;
			color: var(--encre-2);
			font-family: var(--police-titre);
			font-size: 1rem;
			font-weight: 600;
			text-decoration: none;
		}

		.navbas a[aria-current] {
			color: var(--encre);
			font-weight: 700;
			border-top-color: var(--encre);
		}

		.navbas .fiche-bas {
			color: var(--orange);
			font-weight: 700;
		}

		.dialogue-nouvelle {
			width: 100vw;
			max-width: none;
			margin: auto 0 0;
			border-width: 1px 0 0;
			padding-bottom: env(safe-area-inset-bottom);
		}
	}
</style>
