<script lang="ts">
	import { copier } from './copier.ts';
	import { m } from './i18n/index.ts';
	import { ICONE } from './icones.ts';
	import { aCopier, commentaires } from './markdown.ts';

	/**
	 * Une commande à copier. Le bouton reste sur « copié » : dans une marche à plusieurs étapes, c'est
	 * ce qui dit où on en est.
	 */
	let { etape, shell = true }: { etape: string; shell?: boolean } = $props();

	const commande = $derived(shell ? aCopier(etape) : etape);

	let etat = $state<'prete' | 'copiee' | 'refusee'>('prete');
	let bloc: HTMLElement;

	async function surCopie(e: MouseEvent & { currentTarget: HTMLButtonElement }) {
		const reussi = await copier(commande, e.currentTarget);
		etat = reussi ? 'copiee' : 'refusee';
		// Le navigateur refuse : la commande se sélectionne, il reste à faire Ctrl+C.
		if (!reussi) getSelection()?.selectAllChildren(bloc);
	}
</script>

<div class="commande">
	<pre
		bind:this={bloc}>{#if shell}{#each commentaires(etape) as [texte, pale], i (i)}{#if pale}<span
						class="annonce">{texte}</span
					>{:else}{texte}{/if}{/each}{:else}{etape}{/if}</pre>
	{#if commande}
		<button type="button" class="bouton nu petit" onclick={surCopie}>
			<span class="ico" aria-hidden="true">{etat === 'copiee' ? ICONE.copie : ICONE.copier}</span>
			{etat === 'copiee' ? m.marche.copie : m.marche.copier}
		</button>
		<p class={etat === 'refusee' ? 'refus petit' : 'sr'} role="status">
			{#if etat === 'copiee'}{m.marche.copiee}{:else if etat === 'refusee'}{m.marche
					.copieRefusee}{/if}
		</p>
	{/if}
</div>

<style>
	.commande {
		position: relative;
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		background: var(--papier-2);
		border-top: 1px solid var(--filet-fort);
	}

	.commande:last-child {
		border-bottom: 1px solid var(--filet-fort);
	}

	pre {
		margin: 0;
		padding: var(--e2) 0 var(--e2) var(--e3);
		font-family: var(--police-code);
		font-size: 0.87rem;
		line-height: inherit;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		tab-size: 2;
	}

	/* Sur papier-2, l'encre pâle passe sous 4,5:1 le jour : les commentaires prennent la seconde. */
	.annonce {
		color: var(--encre-2);
	}

	.bouton {
		align-self: start;
		color: var(--encre-2);
	}

	.bouton:hover {
		color: var(--encre);
	}

	.refus {
		grid-column: 1 / -1;
		padding: 0 var(--e3) var(--e2);
	}

	@media (max-width: 1000px) {
		.bouton {
			min-height: 44px;
		}
	}
</style>
