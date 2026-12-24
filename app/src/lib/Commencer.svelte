<script lang="ts">
	import { resolve } from '$app/paths';
	import type { ResumeProjet } from '@jc/shared/types.ts';
	import { m } from './i18n/index.ts';
	import { ICONE } from './icones.ts';
	import { reglages } from './reglages.svelte.ts';
	import { age } from './temps.ts';

	/**
	 * Maintenant, avant le premier suivi : une installation neuve connaît les projets mais pas ce qu'il
	 * y reste à faire. On propose de commencer par ceux qui ont bougé en dernier.
	 */
	let { projets }: { projets: ResumeProjet[] } = $props();

	const vivants = $derived(projets.filter((p) => !p.archive));
	const recents = $derived(
		vivants.toSorted((a, b) => (b.derniereActivite ?? 0) - (a.derniereActivite ?? 0)).slice(0, 6)
	);
</script>

<section aria-labelledby="commencer">
	<h2 id="commencer" class="plaque">
		{m.commencer.titre} <span class="compte">{vivants.length}</span>
	</h2>
	{#if recents.length}
		<p>{m.commencer.trouves(vivants.length, reglages.sessions)}</p>
		<ul>
			{#each recents as p (p.id)}
				<li>
					<a class="tete-fiche b-ensuite" href={resolve('/projet/[id]', { id: p.id })}>
						<span class="ico aller" aria-hidden="true">{ICONE.aller}</span>
						<span class="texte"><strong>{p.nom}</strong></span>
						<span class="etiquette">{age(p.derniereActivite)}</span>
					</a>
				</li>
			{/each}
		</ul>
		{#if vivants.length > recents.length}
			<p><a href={resolve('/plannings')}>{m.commencer.voir(vivants.length)}</a></p>
		{/if}
	{:else}
		<p>
			{m.commencer.aucun[0]}<code>{m.commencer.racines}</code>{m.commencer.aucun[1]}<code>
				{reglages.suivi}/projets.yaml
			</code>{m.commencer.aucunFin}
		</p>
	{/if}
</section>

<style>
	p {
		max-width: var(--mesure);
		padding: var(--e2) 2px;
		text-wrap: pretty;
	}

	ul {
		display: flex;
		flex-direction: column;
		gap: 5px;
	}

	.tete-fiche {
		grid-template-columns: 6px auto minmax(0, 1fr) auto;
	}

	.aller {
		margin: 0 var(--e2);
		color: var(--encre-2);
	}

	.etiquette {
		padding-right: var(--e3);
		color: var(--encre-2);
		font-size: 0.85rem;
		white-space: nowrap;
	}

	@media (max-width: 760px) {
		.tete-fiche {
			min-height: 50px;
		}
	}
</style>
