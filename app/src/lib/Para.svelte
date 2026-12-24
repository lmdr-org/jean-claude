<script module lang="ts">
	/** Les encres Flexoki d'un texte (`app.css`, classes `t-…`). */
	export type Teinte =
		'rouge' | 'orange' | 'jaune' | 'vert' | 'cyan' | 'bleu' | 'violet' | 'magenta';
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import { ICONE } from './icones.ts';

	/**
	 * Une section, sous sa plaque : le titre en capitales sur l'encre pleine, le compte à droite.
	 * Repliable, elle s'ouvre sur place ; les sections lourdes (git, documents, mémoire) commencent
	 * repliées pour garder la page lisible.
	 */
	let {
		titre,
		compte = null,
		repliable = false,
		ouvert = $bindable(true),
		id,
		children
	}: {
		titre: string;
		compte?: number | null;
		repliable?: boolean;
		ouvert?: boolean;
		id?: string;
		children: Snippet;
	} = $props();
</script>

<section class="section" aria-labelledby={id ? `${id}-titre` : undefined} {id}>
	<h2 class="plaque" id={id ? `${id}-titre` : undefined}>
		{#if repliable}
			<button
				type="button"
				class="bascule"
				aria-expanded={ouvert}
				onclick={() => (ouvert = !ouvert)}
			>
				<span class="ico" aria-hidden="true">{ouvert ? ICONE.ferme : ICONE.ouvert}</span>
				{titre}
			</button>
		{:else}
			<span>{titre}</span>
		{/if}
		{#if compte !== null}<span class="compte">{compte}</span>{/if}
	</h2>
	{#if !repliable || ouvert}
		<div class="dedans">{@render children()}</div>
	{/if}
</section>

<style>
	.section {
		scroll-margin-top: calc(var(--barre) + var(--e3));
	}

	.bascule {
		display: inline-flex;
		align-items: center;
		gap: var(--e2);
		flex: 1;
		min-height: 30px;
		margin-left: calc(-1 * var(--e1));
		padding: 0;
		background: none;
		border: 0;
		font: inherit;
		letter-spacing: inherit;
		text-transform: inherit;
		text-align: left;
	}

	.dedans {
		padding: var(--e2) 0 var(--e4);
	}
</style>
