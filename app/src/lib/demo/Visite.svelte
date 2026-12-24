<script lang="ts">
	import { resolve } from '$app/paths';
	import { langue } from '#lib/i18n/index.ts';
	import { ICONE } from '#lib/icones.ts';
	import { textes } from './textes.ts';
	import { ETAPES, visite, type Etape } from './visite.svelte.ts';

	/** Dans Maintenant : trois choses à essayer, rangées comme des fiches ; elles se cochent seules. */
	const href = (e: Etape) =>
		resolve('/projet/[id]', { id: e.projet[langue] }) + (e.fiche ? `?fiche=${e.fiche}` : '');
	const restent = $derived(ETAPES.filter((e) => !visite.faites.includes(e.id)).length);
</script>

{#if !visite.rangee}
	<section aria-labelledby="visite">
		<h2 id="visite" class="plaque">
			{textes().essayer} <span class="compte">{restent ? restent : textes().toutVu}</span>
		</h2>
		<ul>
			{#each ETAPES as e (e.id)}
				{@const faite = visite.faites.includes(e.id)}
				<li>
					<a class={['tete-fiche', faite ? 'fait b-fait' : 'b-ensuite']} href={href(e)}>
						<span class="ico case" aria-hidden="true">{faite ? ICONE.copie : ICONE.aller}</span>
						<span class="texte">
							{textes().visite[e.id]}{#if faite}<span class="sr">{textes().essaye}</span>{/if}
						</span>
					</a>
				</li>
			{/each}
		</ul>
		<button type="button" class="ranger" onclick={() => (visite.rangee = true)}>
			{textes().rangerVisite}
		</button>
	</section>
{/if}

<style>
	ul {
		display: flex;
		flex-direction: column;
		gap: 5px;
		margin-top: var(--e2);
	}

	.case {
		margin: 0 var(--e2);
		color: var(--encre-2);
	}

	/* La consigne se lit en entier : une tête de fiche ordinaire se coupe, on la tire pour la lire. */
	.tete-fiche .texte {
		white-space: normal;
	}

	.ranger {
		min-height: 40px;
		padding: 0 2px;
		border: 0;
		background: none;
		color: var(--encre-2);
		font-size: 0.9rem;
	}

	.ranger:hover {
		color: var(--encre);
		text-decoration: underline;
	}
</style>
