<script lang="ts">
	import { segments } from './temps.ts';

	/** Le texte d'une action, avec son code en ligne (`feat/x`) rendu comme du code, et son gras. */
	let { texte }: { texte: string } = $props();

	const parts = $derived(segments(texte));
</script>

{#each parts as p, i (i)}{#if p.code}<code>{p.texte}</code>{:else if p.gras}<strong>
			{p.texte}
		</strong>{:else}{p.texte}{/if}{/each}

<style>
	/* Le code en ligne (`app.css`) garde l'encre pleine, même dans un texte discret. */
	code {
		color: var(--encre);
	}
</style>
