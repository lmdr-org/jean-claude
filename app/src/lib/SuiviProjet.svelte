<script lang="ts">
	import { untrack } from 'svelte';
	import { invalidate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { Projet } from '@jc/shared/types.ts';
	import { DONNEES, ecrire, message } from './api.ts';
	import { ETATS_PROJET } from '@jc/shared/rubriques.ts';
	import { m } from './i18n/index.ts';
	import { ICONE } from './icones.ts';
	import Lanceur from './Lanceur.svelte';
	import Para from './Para.svelte';
	import { reglages } from './reglages.svelte.ts';
	import Texte from './Texte.svelte';
	import { court, heure, libelleEtat } from './temps.ts';

	/**
	 * Le suivi d'un projet, hors de ses fiches : son état, son résumé, son fichier, une session sans
	 * action. Les fiches elles-mêmes sont dans le planning.
	 */
	let { projet }: { projet: Projet } = $props();

	let erreur = $state<string | null>(null);
	let occupe = $state(false);

	// L'en-tête suit le projet (rechargé toutes les 30 s) tant qu'on n'y a pas touché.
	let etat = $state('');
	let resume = $state('');
	let touche = $state(false);
	$effect.pre(() => {
		const e = projet.etat ?? 'en-cours';
		const r = projet.resume ?? '';
		if (untrack(() => touche)) return;
		etat = e;
		resume = r;
	});

	let nouvelleSession = $state(false);

	async function enregistrer(e: SubmitEvent) {
		e.preventDefault();
		occupe = true;
		erreur = null;
		try {
			await ecrire(`/api/projets/${projet.id}/suivi/etat`, 'POST', { etat, resume });
			touche = false;
			await invalidate(DONNEES);
		} catch (err) {
			erreur = message(err);
		} finally {
			occupe = false;
		}
	}

	const voir = $derived(`${resolve('/fichier')}?chemin=${encodeURIComponent(projet.fichierSuivi)}`);
</script>

<Para titre={m.suivi.titre} id="suivi">
	<form class="reglage" onsubmit={enregistrer}>
		<label for="etat-projet" class="cle">{m.suivi.etat}</label>
		<select
			id="etat-projet"
			class="champ"
			bind:value={etat}
			onchange={() => (touche = true)}
			disabled={occupe}
		>
			{#each ETATS_PROJET as e (e)}<option value={e}>{libelleEtat(e)}</option>{/each}
		</select>
		<label for="resume-projet" class="cle">{m.suivi.resume}</label>
		<input
			id="resume-projet"
			class="champ"
			bind:value={resume}
			oninput={() => (touche = true)}
			placeholder={m.suivi.resumePlace}
			disabled={occupe}
		/>
		<span class="cle">{m.suivi.fichier}</span>
		<span class="valeur discret">
			{#if projet.suivi}
				<a href={voir}>{court(projet.fichierSuivi)}</a> · {m.suivi.ecritA(
					heure(projet.suivi.modifie)
				)}
			{:else}
				{m.suivi.pasEncore}
			{/if}
		</span>
		<span></span>
		<span class="valeur">
			<button class="bouton" disabled={occupe || (!touche && !!projet.suivi)}>
				{projet.suivi ? m.suivi.enregistrer : m.suivi.creer}
			</button>
		</span>
	</form>

	{#if erreur}<p class="erreur" role="alert">{erreur}</p>{/if}

	{#if reglages.sessions}<p class="session-libre">
			<button
				type="button"
				class="bouton"
				aria-expanded={nouvelleSession}
				onclick={() => (nouvelleSession = !nouvelleSession)}
			>
				<span class="ico" aria-hidden="true">{ICONE.lancer}</span>
				{m.suivi.sessionLibre}
			</button>
		</p>{/if}
	{#if nouvelleSession}
		<Lanceur projet={projet.id} onfermer={() => (nouvelleSession = false)} />
	{/if}
</Para>

{#if projet.suivi}
	{@const faites = projet.suivi.cases.filter((c) => c.etat === 'fait')}
	{#if faites.length}
		<Para titre={m.suivi.fait} compte={faites.length} id="faites">
			<ul class="faites">
				{#each faites as c (c.id ?? c.ligne)}
					<li>
						<span class="id">{c.id ?? '—'}</span>
						<span class="discret"><Texte texte={c.texte} /></span>
					</li>
				{/each}
			</ul>
		</Para>
	{/if}
{/if}

<style>
	.reglage {
		display: grid;
		grid-template-columns: 7ch minmax(0, 1fr);
		gap: var(--e2) var(--e3);
		align-items: baseline;
		margin-bottom: var(--e3);
	}

	.cle {
		font-family: var(--police-titre);
		font-weight: 600;
		color: var(--encre-2);
	}

	.reglage .champ {
		width: 100%;
	}

	.reglage select.champ {
		width: auto;
		justify-self: start;
	}

	.valeur {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.session-libre {
		margin-top: var(--e2);
	}

	.session-libre .bouton {
		white-space: normal;
		text-align: left;
	}

	.faites li {
		display: grid;
		grid-template-columns: 6ch minmax(0, 1fr);
		gap: var(--e2);
		padding: 6px 0;
		border-top: 1px solid var(--filet);
		font-size: 0.93rem;
	}

	.faites .id {
		padding-top: 2px;
	}

	@media (max-width: 760px) {
		.reglage {
			grid-template-columns: minmax(0, 1fr);
			gap: 2px;
		}

		.reglage .cle {
			margin-top: var(--e2);
		}
	}
</style>
