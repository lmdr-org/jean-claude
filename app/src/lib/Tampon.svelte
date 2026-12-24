<script lang="ts">
	import type { EtatCase } from '@jc/shared/suivi.ts';

	/**
	 * La case d'une action, tamponnée comme dans le Markdown : `[ ]`, `[x]`, `[~]`.
	 * Un clic coche ou décoche ; « pas vu marcher » (`[~]`) se coche en « fait ».
	 */
	let {
		etat,
		libelle,
		occupe = false,
		onbasculer
	}: { etat: EtatCase; libelle: string; occupe?: boolean; onbasculer: () => void } = $props();

	const marque = $derived(etat === 'fait' ? 'x' : etat === 'a-verifier' ? '~' : ' ');
	const coche = $derived(etat === 'fait' ? 'true' : etat === 'a-verifier' ? 'mixed' : 'false');
</script>

<button
	type="button"
	class={['tampon', { fait: etat === 'fait' }]}
	role="checkbox"
	aria-checked={coche}
	aria-label={libelle}
	disabled={occupe}
	onclick={onbasculer}
>
	<span aria-hidden="true">
		[<span class={['marque', { verifier: etat === 'a-verifier' }]}>{marque}</span>]
	</span>
</button>

<style>
	.tampon {
		flex: none;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 40px;
		min-height: 40px;
		margin: -10px -4px -10px -8px;
		padding: 0 4px;
		background: transparent;
		border: 0;
		font-weight: 700;
		white-space: pre;
	}

	.tampon:hover:not(:disabled) .marque {
		color: var(--vert);
	}

	/* « Pas vu marcher » : le tilde à l'encre jaune. */
	.verifier {
		color: var(--jaune);
	}

	.tampon:not(.fait):hover:not(:disabled) .marque::before {
		content: 'x';
	}

	.tampon:not(.fait):hover:not(:disabled) .marque {
		font-size: 0;
	}

	.tampon:not(.fait):hover:not(:disabled) .marque::before {
		font-size: var(--taille);
	}

	.fait {
		color: var(--encre-3);
	}
</style>
