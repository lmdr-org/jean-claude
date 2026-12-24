<script lang="ts">
	import { invalidate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { DONNEES } from '#lib/api.ts';
	import { hub } from './ici.ts';
	import { textes } from './textes.ts';
	import { visite } from './visite.svelte.ts';

	/**
	 * Sous la barre : on est dans la démonstration. Ce composant relit aussi l'interface quand une
	 * session jouée change quelque chose, et coche la visite.
	 */
	$effect(() =>
		hub.abonner((e) => {
			visite.voir(e);
			if (e === 'change') invalidate(DONNEES);
		})
	);

	/** Une page rechargée recommence tout : les projets, les sessions, la visite. */
	const recommencer = () => location.assign(resolve('/'));
</script>

<p class="bandeau">
	<span>
		<strong>{textes().titre}</strong><span class="long">{textes().ou}</span>{textes().fin}
	</span>
	<button type="button" onclick={recommencer}>{textes().recommencer}</button>
</p>

<style>
	/* Les pages qui tiennent dans l'écran retranchent cette hauteur. */
	:global(:root) {
		--bandeau: 36px;
	}

	.bandeau {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--e3);
		height: var(--bandeau);
		padding: 0 var(--e4);
		background: var(--papier-2);
		border-bottom: 1px solid var(--acier-2);
		color: var(--encre-2);
		font-size: 0.87rem;
		white-space: nowrap;
	}

	strong {
		color: var(--encre);
		font-weight: 600;
	}

	button {
		height: 100%;
		padding: 0;
		border: 0;
		background: none;
		color: var(--encre);
		text-decoration: underline;
		text-decoration-color: var(--filet-fort);
		text-underline-offset: 0.2em;
	}

	button:hover {
		text-decoration-color: currentColor;
	}

	@media (max-width: 760px) {
		.bandeau {
			padding: 0 var(--e3);
		}

		.long {
			display: none;
		}
	}
</style>
