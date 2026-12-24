<script lang="ts">
	import { page } from '$app/state';
	import { etatDe } from '@jc/shared/rubriques.ts';
	import { m } from '#lib/i18n/index.ts';
	import { ICONE } from '#lib/icones.ts';
	import { reglages } from '#lib/reglages.svelte.ts';
	import { lireSource, type Morceau } from '#lib/source.ts';
	import { court } from '#lib/temps.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	/**
	 * Le Markdown tel qu'il est écrit — c'est la source qu'on lit —, coloré comme l'accueil : les
	 * sections à l'encre de leur rubrique, les marques du suivi en jetons, les tampons, l'état
	 * (`#lib/source.ts`). `#L12` y mène et la surligne : pas de `:target`, qu'une navigation du
	 * routeur ne met pas à jour.
	 */
	const cible = $derived(Number(/^#L(\d+)$/.exec(page.url.hash)?.[1] ?? 0));
	const lignes = $derived(lireSource(data.lignes, reglages.humain));

	/** Un souvenir de Claude Code prend l'encre de ce qui vient de lui ; les autres sont des écrits. */
	const teinte = $derived(/\/\.claude\//.test(data.chemin) ? 't-magenta' : 't-bleu');

	const CLASSE: Partial<Record<Morceau['genre'], string>> = {
		signe: 'signe',
		tampon: 'tampon',
		verifier: 'verifier',
		bloquant: 'jeton bloque',
		drapeau: 'jeton',
		humain: 'jeton geste',
		qui: 'jeton',
		branche: 'jeton',
		lien: 'jeton',
		id: 'pale',
		date: 'pale',
		cle: 'pale'
	};
	const classe = (x: Morceau) =>
		x.genre === 'etat' ? `e-${etatDe(x.texte.trim())}` : CLASSE[x.genre];

	$effect(() => {
		if (cible) document.getElementById(`L${cible}`)?.scrollIntoView({ block: 'center' });
	});
</script>

<svelte:head><title>{data.chemin.split('/').pop()} · Jean-Claude</title></svelte:head>

<div class="page-fichier">
	<header class="tete">
		<p class="retour petit">
			<button type="button" class="bouton nu" onclick={() => history.back()}>
				<span class="ico" aria-hidden="true">{ICONE.retour}</span>
				{m.fichier.retour}
			</button>
		</p>
		<h1>
			<span class={['ico', teinte]} aria-hidden="true">{ICONE.document}</span>
			{court(data.chemin)}
		</h1>
		<p class="pale petit">{m.fichier.lignes(data.lignes.length)}</p>
	</header>

	<pre class="source">{#each lignes as l, i (i)}<span
				class={[
					'ligne',
					l.sorte,
					l.niveau && `n${l.niveau}`,
					{ bloquant: l.bloquant, 'tete-tableau': l.entete, cible: i + 1 === cible }
				]}
				id="L{i + 1}"
				><a class="numero" href="#L{i + 1}" aria-hidden="true" tabindex="-1">{i + 1}</a><span
					class={['contenu', l.teinte && `t-${l.teinte}`]}
					>{#each l.morceaux as x, j (j)}{#if x.genre === 'texte'}{x.texte}{:else if x.genre === 'code'}<code
								><span class="signe">`</span>{x.texte.slice(1, -1)}<span class="signe">`</span
								></code
							>{:else}<span class={classe(x)}>{x.texte}</span>{/if}{/each}</span
				>
</span>{/each}</pre>
</div>

<style>
	.page-fichier {
		max-width: 124ch;
		margin: 0 auto;
		padding: 0 var(--e5) var(--e6);
	}

	.tete {
		margin: var(--e4) 0 var(--e4);
	}

	.retour {
		margin-left: calc(-1 * var(--e3));
	}

	h1 {
		margin: var(--e2) 0 var(--e1);
		font-family: var(--police-code);
		font-size: 1.05rem;
		font-weight: 700;
		overflow-wrap: anywhere;
	}

	.source {
		margin: 0;
		padding: var(--e3) 0;
		border-top: 1px solid var(--filet);
		border-bottom: 1px solid var(--filet);
		font-family: var(--police-code);
		font-size: 0.9rem;
		line-height: 1.6;
		font-variant-ligatures: none;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.ligne {
		display: grid;
		grid-template-columns: 5ch minmax(0, 1fr);
		column-gap: var(--e3);
	}

	.numero {
		color: var(--encre-3);
		text-align: right;
		text-decoration: none;
		user-select: none;
		font-size: 0.87rem;
	}

	.contenu {
		max-width: 100ch;
	}

	/* Les titres : gras, à l'encre de leur section (`t-…`) quand elle dit quelque chose. */
	.titre .contenu {
		font-weight: 700;
	}

	.titre.n1 .contenu {
		font-size: 1.25rem;
	}

	.titre.n2 .contenu {
		font-size: 1.05rem;
	}

	/* La ponctuation du Markdown : pâle, ou à l'encre de la section, comme le § d'une rubrique. */
	.signe {
		color: var(--teinte, var(--encre-3));
		font-weight: 400;
	}

	/* Les cases : le tampon en gras, le `~` d'une action pas vue marcher à l'encre jaune ; une case
	   !bloquant encore ouverte en demi-gras, comme sur l'accueil. */
	.tampon {
		font-weight: 700;
	}

	.verifier {
		color: var(--jaune);
		font-weight: 700;
	}

	.bloquant .contenu {
		font-weight: 600;
	}

	/* Les jetons (`app.css`) se coupent ici où la source se coupe. */
	.jeton {
		white-space: inherit;
	}

	/* Une action faite passe entière à l'encre pâle, ses marques comprises : rien n'y bloque plus. */
	.faite .contenu,
	.faite .contenu :is(span, code) {
		color: var(--encre-3);
		font-weight: inherit;
	}

	.faite .tampon {
		font-weight: 700;
	}

	/* Le code y garde un cran d'encre de plus, comme sur l'accueil : l'encre pâle sur le papier
	   replié tomberait sous 4,5:1. */
	.faite .contenu code {
		color: var(--encre-2);
	}

	/* Le journal : la date pâle, la note à l'encre seconde, comme la main courante. */
	.journal .contenu {
		color: var(--encre-2);
	}

	.journal code {
		color: var(--encre);
	}

	.citation .contenu {
		color: var(--encre-2);
		font-style: italic;
	}

	.code .contenu,
	.cloture .contenu {
		background: var(--papier-2);
	}

	.tete-tableau .contenu {
		font-weight: 700;
	}

	/* La ligne ciblée : le carton orange des gestes, et l'encre posée dessus pour tout ce qu'elle porte. */
	.cible .contenu {
		background: var(--carton-toi);
		color: var(--encre);
	}

	.cible .contenu :is(span, code) {
		color: inherit;
		background: transparent;
	}

	@media (max-width: 760px) {
		.page-fichier {
			padding: 0 var(--e3) var(--e5);
		}

		.ligne {
			grid-template-columns: 4ch minmax(0, 1fr);
			column-gap: var(--e2);
		}
	}
</style>
