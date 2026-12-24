<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { m } from '#lib/i18n/index.ts';
	import { ICONE } from '#lib/icones.ts';
	import Para from '#lib/Para.svelte';

	/** Une erreur sous sa plaque, son message dans le cadre rouge. */
	const lien = $derived(page.status === 401);
	const titre = $derived(lien ? m.erreurs.lien : m.erreurs.titre(page.status));
</script>

<svelte:head>
	<title>{titre} · Jean-Claude</title>
</svelte:head>

<div class="page-erreur">
	<Para {titre} id="erreur">
		<p class="erreur" role="alert">{page.error?.message}</p>
		{#if lien}
			<p class="aide">
				{m.erreurs.aide[0]}<code>{m.erreurs.commandeLien}</code>{m.erreurs.aide[1]}
			</p>
		{:else}
			<p class="aide retour petit">
				<a href={resolve('/')}>
					<span class="ico" aria-hidden="true">{ICONE.retour}</span>
					{m.nav.maintenant}
				</a>
			</p>
		{/if}
	</Para>
</div>

<style>
	.page-erreur {
		max-width: 72ch;
		margin: 0 auto;
		padding: var(--e6) var(--e5);
	}

	.erreur {
		max-width: var(--mesure);
	}

	.aide {
		max-width: var(--mesure);
		margin-top: var(--e3);
	}

	/* Le retour, comme en tête des autres pages. */
	.retour a {
		color: var(--encre-2);
		text-decoration: none;
	}

	.retour a:hover {
		color: var(--encre);
	}
</style>
