<script lang="ts">
	import type { TicketTableau } from '@jc/shared/types.ts';
	import { m } from './i18n/index.ts';
	import { ICONE } from './icones.ts';
	import { bande, carton } from './tableau.ts';
	import Texte from './Texte.svelte';

	/**
	 * La tête d'une fiche en T, glissée dans sa fente : sa bande, son ^id, son texte sur une ligne (deux
	 * au téléphone). C'est un lien qui la tire ; au bureau, elle se glisse vers une autre colonne. Sans
	 * identifiant (écrite à la main, pas encore relue par le hub), elle se lit seulement.
	 */
	let {
		ticket,
		href = null,
		id,
		projet = null,
		etiquette = null,
		glissable = false,
		remplace = false,
		onprise,
		onlache
	}: {
		ticket: TicketTableau;
		href?: string | null;
		id?: string;
		/** Le nom du projet, devant le texte, quand la fiche est vue hors de son planning. */
		projet?: string | null;
		/** Un mot à droite de la tête : son étape, vue hors de son planning. */
		etiquette?: string | null;
		glissable?: boolean;
		/** Une autre fiche est déjà tirée : celle-ci prend sa place dans l'historique. */
		remplace?: boolean;
		onprise?: () => void;
		onlache?: () => void;
	} = $props();

	let tenue = $state(false);
	/** Le texte entier, sans ses marques de Markdown : la tête le coupe, le survol le rend. */
	const plein = $derived(
		(projet ? `${projet} · ` : '') + ticket.texte.replaceAll('`', '').replaceAll('**', '')
	);
	const classes = $derived([
		'tete-fiche',
		`b-${bande(ticket)}`,
		carton(ticket) !== 'claude' && carton(ticket),
		{ bloque: ticket.bloquant && ticket.colonne !== 'fait', tenue: tenue }
	]);

	function prendre(e: DragEvent) {
		if (!e.dataTransfer) return;
		// Sans l'adresse du lien : lâchée hors du planning, la fiche n'ouvre rien.
		e.dataTransfer.clearData();
		e.dataTransfer.setData('text/plain', `^${ticket.id}`);
		e.dataTransfer.effectAllowed = 'move';
		tenue = true;
		onprise?.();
	}

	function lacher() {
		tenue = false;
		onlache?.();
	}
</script>

{#snippet contenu()}
	<span class="id">{ticket.id ?? '—'}</span>
	<span class="texte" title={plein}>
		{#if projet}<strong class="projet">{projet}</strong> ·{/if}
		<Texte texte={ticket.texte} />
	</span>
	{#if etiquette}
		<span class="etiquette">{etiquette}</span>
	{:else if ticket.marche && ticket.colonne !== 'fait'}
		<span class="ico marche" title={m.fiche.marcheAttend}>{ICONE.document}</span>
	{/if}
{/snippet}

{#if ticket.id && href}
	<a
		{id}
		{href}
		class={classes}
		draggable={glissable ? 'true' : undefined}
		ondragstart={glissable ? prendre : undefined}
		ondragend={glissable ? lacher : undefined}
		data-sveltekit-reset="false"
		data-sveltekit-replacestate={remplace ? 'true' : undefined}
	>
		{@render contenu()}
	</a>
{:else}
	<div class={classes} title={m.fiche.sansId}>
		{@render contenu()}
	</div>
{/if}

<style>
	a {
		scroll-margin: var(--e7) 0;
	}

	a[draggable='true'] {
		cursor: grab;
	}

	.tete-fiche:has(:is(.marche, .etiquette)) {
		grid-template-columns: 6px auto minmax(0, 1fr) auto;
	}

	.marche {
		padding-right: var(--e2);
		color: var(--encre-2);
		font-size: 0.85rem;
	}

	.projet {
		font-weight: 600;
	}

	.etiquette {
		padding-right: var(--e3);
		color: var(--encre-2);
		font-size: 0.82rem;
		white-space: nowrap;
	}

	.tenue {
		opacity: 0.4;
	}

	@media (max-width: 760px) {
		.tete-fiche {
			min-height: 50px;
			align-items: start;
		}

		.tete-fiche .id {
			padding-top: 9px;
		}

		/* Le retrait vertical en marge, pas en rembourrage : sinon la troisième ligne
		   coupée par line-clamp se voit dans le rembourrage du bas. */
		.tete-fiche .texte {
			padding-block: 0;
			margin-block: 7px;
			white-space: normal;
			display: -webkit-box;
			-webkit-line-clamp: 2;
			line-clamp: 2;
			-webkit-box-orient: vertical;
			overflow-wrap: anywhere;
			font-size: 0.97rem;
		}

		.marche,
		.etiquette {
			padding-top: 9px;
		}
	}
</style>
