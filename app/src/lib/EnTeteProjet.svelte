<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import type { ResumeProjet, SessionVive } from '@jc/shared/types.ts';
	import { m } from './i18n/index.ts';
	import { ICONE } from './icones.ts';
	import { ilya, libelleEtat } from './temps.ts';

	/**
	 * Le bandeau d'un projet : son nom, ce qu'il faut en savoir d'un coup d'œil (groupe, état, dernière
	 * activité, branches pas fusionnées, sessions), ses deux onglets, et les outils de l'onglet ouvert.
	 */
	let {
		projet,
		modifie,
		sessions,
		onglet,
		outils
	}: {
		projet: ResumeProjet;
		modifie: number | null;
		sessions: SessionVive[];
		onglet: 'planning' | 'dossier';
		outils?: Snippet;
	} = $props();

	const attendent = $derived(sessions.filter((s) => s.statut !== 'busy'));
	const travaillent = $derived(sessions.filter((s) => s.statut === 'busy'));
	const planning = $derived(resolve('/projet/[id]', { id: projet.id }));
	const dossier = $derived(resolve('/projet/[id]/dossier', { id: projet.id }));
</script>

<header class="bandeau">
	<div class="titre">
		<h1>{projet.nom}</h1>
		<p class="meta">
			<span>{projet.groupe}</span>
			<span class="e-{projet.etat}">{libelleEtat(projet.etat)}</span>
			{#if modifie}<span>{m.projet.touche(ilya(modifie))}</span>{/if}
			{#if projet.compteurs.nonFusionnees}
				<a href="{dossier}#git">
					{m.projet.branches(projet.compteurs.nonFusionnees)}
				</a>
			{/if}
			{#each attendent as s (s.sessionId)}
				<a
					class="session"
					href={s.lien ??
						(s.jobId ? resolve('/session/[job]', { job: s.jobId }) : `${dossier}#sessions`)}
					target={s.lien ? '_blank' : undefined}
					rel={s.lien ? 'noreferrer' : undefined}
				>
					<span class="ico" aria-hidden="true">{ICONE.attend}</span>
					{m.projet.tAttend(s.nom)}
				</a>
			{/each}
			{#if travaillent.length}
				<a class="travaille" href="{dossier}#sessions">
					<span class="ico" aria-hidden="true">{ICONE.travaille}</span>
					{m.projet.travaillent(travaillent.length)}
				</a>
			{/if}
		</p>
	</div>

	<nav class="onglets" aria-label={m.projet.onglets}>
		<a href={planning} aria-current={onglet === 'planning' ? 'page' : undefined}>
			{m.projet.planning}
		</a>
		<a href={dossier} aria-current={onglet === 'dossier' ? 'page' : undefined}>
			{m.projet.dossier}
		</a>
	</nav>

	{@render outils?.()}
</header>

<style>
	.bandeau {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--e2) var(--e5);
		padding: var(--e3) var(--e5);
		background: var(--papier);
		border-bottom: 1px solid var(--acier-2);
	}

	.titre {
		flex: 1 1 22rem;
		min-width: 0;
	}

	h1 {
		font-size: 1.95rem;
		font-weight: 700;
		line-height: 1.05;
		overflow-wrap: anywhere;
	}

	/* Chaque élément porte son point devant lui, tiré hors de la ligne : le point d'un
	   élément qui ouvre une ligne tombe dans la marge, coupée, et aucune ligne ne commence
	   par « · ». */
	.meta {
		display: flex;
		flex-wrap: wrap;
		gap: 0 calc(1ch + 2 * var(--e3));
		margin-top: var(--e1);
		color: var(--encre-2);
		font-size: 0.9rem;
		clip-path: inset(-6px -6px -6px 0);
	}

	.meta > * {
		margin-left: calc(-1ch - var(--e3));
		/* Un élément sur deux lignes (le nom d'une session, au téléphone) : la seconde s'aligne sur le
		   texte, pas sur le point, qui est coupé. */
		padding-left: calc(1ch + var(--e3));
		text-indent: calc(-1ch - var(--e3));
	}

	.meta .ico,
	.meta > *::before {
		text-indent: 0;
	}

	.meta > *::before {
		content: '·';
		display: inline-block;
		width: 1ch;
		margin-right: var(--e3);
		color: var(--encre-3);
		text-align: center;
	}

	.meta a {
		color: inherit;
	}

	.meta .session {
		color: var(--magenta);
		font-weight: 600;
	}

	.meta .travaille {
		color: var(--vert);
	}

	.onglets {
		display: flex;
		align-self: stretch;
		align-items: flex-end;
		gap: var(--e1);
		margin-bottom: calc(-1 * var(--e3) - 1px);
	}

	.onglets a {
		display: flex;
		align-items: center;
		min-height: 40px;
		padding: 0 var(--e3);
		border-bottom: 3px solid transparent;
		color: var(--encre-2);
		font-family: var(--police-titre);
		font-size: 1.02rem;
		font-weight: 600;
		text-decoration: none;
	}

	.onglets a:hover {
		color: var(--encre);
		border-bottom-color: var(--filet-fort);
	}

	.onglets a[aria-current] {
		color: var(--encre);
		font-weight: 700;
		border-bottom-color: var(--encre);
	}

	@media (max-width: 760px) {
		.bandeau {
			padding: var(--e3) var(--e4) 0;
			gap: var(--e2) var(--e4);
		}

		h1 {
			font-size: 1.7rem;
		}

		.onglets {
			margin-bottom: -1px;
		}
	}
</style>
