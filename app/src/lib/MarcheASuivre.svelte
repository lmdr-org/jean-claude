<script lang="ts">
	import Commande from './Commande.svelte';
	import { m } from './i18n/index.ts';
	import { lireBlocs, type Bout } from './markdown.ts';

	/** La section d'un runbook, posée bloc par bloc : jamais de HTML venu du fichier. */
	let { markdown }: { markdown: string } = $props();

	const blocs = $derived(lireBlocs(markdown));
</script>

{#snippet ligne(bouts: Bout[])}
	{#each bouts as b, i (i)}{#if b.href}<a href={b.href} target="_blank" rel="noreferrer">
				{b.texte}
			</a>{:else if b.code}<code class={{ fort: b.fort }}>{b.texte}</code>{:else if b.fort}<strong>
				{b.texte}
			</strong>{:else if b.italique}<em>{b.texte}</em>{:else}{b.texte}{/if}{/each}
{/snippet}

<div class="marche">
	{#each blocs as b, i (i)}
		{#if b.genre === 'titre'}
			<h4>{@render ligne(b.bouts)}</h4>
		{:else if b.genre === 'paragraphe'}
			<p>{@render ligne(b.bouts)}</p>
		{:else if b.genre === 'citation'}
			<p class="citation">{@render ligne(b.bouts)}</p>
		{:else if b.genre === 'liste'}
			<ul>
				{#each b.points as p, j (j)}
					<li style:--niveau={p.niveau}>
						<span class="marque">{p.marque}</span>
						<span>{@render ligne(p.bouts)}</span>
					</li>
				{/each}
			</ul>
		{:else if b.genre === 'code'}
			<div>
				{#each b.etapes as etape, j (j)}<Commande {etape} shell={b.shell} />{/each}
			</div>
		{:else}
			<!-- svelte-ignore a11y_no_noninteractive_tabindex (un tableau large se fait défiler au clavier) -->
			<div class="cadre" role="region" aria-label={m.marche.tableau} tabindex="0">
				<table>
					{#if b.entete.length}
						<thead>
							<tr>
								{#each b.entete as c, j (j)}<th scope="col">{@render ligne(c)}</th>{/each}
							</tr>
						</thead>
					{/if}
					<tbody>
						{#each b.lignes as l, j (j)}
							<tr>
								{#each l as c, k (k)}<td>{@render ligne(c)}</td>{/each}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	{/each}
</div>

<style>
	.marche {
		overflow-wrap: anywhere;
	}

	.marche > :global(* + *) {
		margin-top: var(--e3);
	}

	h4 {
		margin: var(--e5) 0 0;
		font-size: 1rem;
	}

	.fort {
		font-weight: 700;
	}

	.citation {
		color: var(--encre-2);
		font-style: italic;
	}

	li {
		display: grid;
		grid-template-columns: 4ch minmax(0, 1fr);
		padding-left: calc(var(--niveau) * 2ch);
	}

	li + li {
		margin-top: var(--e1);
	}

	.marque {
		color: var(--encre-3);
		white-space: pre;
	}

	.cadre {
		overflow-x: auto;
	}

	table {
		border-collapse: collapse;
		border-bottom: 1px solid var(--filet);
		font-size: 0.87rem;
		overflow-wrap: normal;
	}

	th,
	td {
		padding: 6px var(--e4) 6px 0;
		border-top: 1px solid var(--filet);
		text-align: left;
		vertical-align: baseline;
	}
</style>
