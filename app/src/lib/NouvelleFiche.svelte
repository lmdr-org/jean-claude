<script lang="ts">
	import { invalidate } from '$app/navigation';
	import type { Colonne } from '@jc/shared/suivi.ts';
	import type { ResumeProjet } from '@jc/shared/types.ts';
	import { DONNEES, ecrire, lire, message } from './api.ts';
	import { m } from './i18n/index.ts';
	import { reglages } from './reglages.svelte.ts';
	import { ETAPES, sectionDe } from './tableau.ts';

	/**
	 * Une fiche neuve : son texte, son étape, et son planning quand on ne l'écrit pas depuis lui. Elle
	 * s'écrit dans la section du suivi qui correspond à l'étape ; « À toi » en fait un geste.
	 */
	let {
		projet = null,
		colonne = 'a-toi',
		fixe = false,
		onajoutee,
		onfermer
	}: {
		/** Le planning d'où l'on écrit ; sans lui, un choix de projet. */
		projet?: string | null;
		colonne?: Colonne;
		/** L'étape est celle de la colonne où l'on a cliqué « + ». */
		fixe?: boolean;
		onajoutee: (projet: string, id: string) => void;
		onfermer: () => void;
	} = $props();

	const CHOIX = ETAPES.filter((e) => e.ajout);
	const uid = $props.id();

	// svelte-ignore state_referenced_locally (les valeurs de départ ; on les change ensuite ici)
	let choisi = $state(projet ?? '');
	// svelte-ignore state_referenced_locally
	let etape = $state<Colonne>(colonne);
	let texte = $state('');
	let bloquant = $state(false);
	let occupe = $state(false);
	let erreur = $state<string | null>(null);
	let projets = $state.raw<ResumeProjet[] | null>(null);

	$effect(() => {
		if (projet) return;
		lire<{ projets: ResumeProjet[] }>(fetch, '/api/projets').then(
			(r) =>
				(projets = r.projets
					.filter((p) => !p.archive)
					.toSorted((a, b) => (b.derniereActivite ?? 0) - (a.derniereActivite ?? 0))),
			(e: unknown) => (erreur = message(e))
		);
	});

	async function ajouter(e: SubmitEvent) {
		e.preventDefault();
		if (!texte.trim() || !choisi) return;
		occupe = true;
		erreur = null;
		try {
			const { id } = await ecrire<{ id: string }>(`/api/projets/${choisi}/suivi/actions`, 'POST', {
				texte: texte.trim(),
				section: sectionDe(etape, reglages.humain),
				qui: etape === 'a-toi' ? [reglages.humains[0]] : [],
				bloquant
			});
			await invalidate(DONNEES);
			onajoutee(choisi, id);
		} catch (err) {
			erreur = message(err);
		} finally {
			occupe = false;
		}
	}

	function surTouche(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			onfermer();
		}
		// Ctrl+Entrée écrit la fiche sans quitter le clavier.
		if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
			e.preventDefault();
			(e.currentTarget as HTMLTextAreaElement).form?.requestSubmit();
		}
	}
</script>

<form class="nouvelle" onsubmit={ajouter}>
	{#if !projet}
		<label class="cle" for="{uid}-projet">{m.nouvelle.planning}</label>
		<select id="{uid}-projet" class="champ" bind:value={choisi} disabled={occupe || !projets}>
			<option value="" disabled>{projets ? m.nouvelle.choisir : m.nouvelle.lecture}</option>
			{#each projets ?? [] as p (p.id)}<option value={p.id}>{p.nom}</option>{/each}
		</select>
	{/if}

	<label class="cle" for="{uid}-texte">{m.nouvelle.fiche}</label>
	<!-- svelte-ignore a11y_autofocus (on vient de demander une fiche neuve : on l'écrit tout de suite) -->
	<textarea
		id="{uid}-texte"
		class="texte"
		rows="3"
		bind:value={texte}
		placeholder={m.nouvelle.place}
		disabled={occupe}
		onkeydown={surTouche}
		autofocus></textarea>

	{#if !fixe}
		<fieldset class="etapes">
			<legend class="cle">{m.nouvelle.etape}</legend>
			{#each CHOIX as e (e.id)}
				<label class={['etape', { choisie: etape === e.id }]}>
					<input
						type="radio"
						name="{uid}-etape"
						value={e.id}
						bind:group={etape}
						disabled={occupe}
					/>
					{e.titre}
				</label>
			{/each}
		</fieldset>
	{/if}

	<label class="bascule">
		<input type="checkbox" bind:checked={bloquant} disabled={occupe} />
		{m.nouvelle.bloque}
	</label>

	{#if erreur}<p class="erreur" role="alert">{erreur}</p>{/if}

	<p class="rangee">
		<button class="bouton plein" disabled={occupe || !texte.trim() || !choisi}>
			{occupe ? m.nouvelle.ecriture : m.nouvelle.ajouter}
		</button>
		<button type="button" class="bouton nu" onclick={onfermer} disabled={occupe}>
			{m.annuler}
		</button>
	</p>
</form>

<style>
	.nouvelle {
		display: flex;
		flex-direction: column;
		gap: var(--e2);
	}

	.cle {
		font-family: var(--police-titre);
		font-weight: 600;
		font-size: 0.9rem;
		color: var(--encre-2);
	}

	.texte {
		width: 100%;
		padding: var(--e2) var(--e3);
		background: var(--papier);
		border: 1px solid var(--filet-fort);
		border-radius: 0;
		resize: vertical;
		line-height: 1.45;
	}

	.texte:focus {
		outline: 2px solid var(--encre);
		outline-offset: 0;
	}

	.etapes {
		display: flex;
		flex-wrap: wrap;
		gap: var(--e1);
		margin: var(--e1) 0 0;
		padding: 0;
		border: 0;
	}

	.etapes legend {
		width: 100%;
		margin-bottom: var(--e1);
	}

	.etape {
		display: inline-flex;
		align-items: center;
		min-height: 40px;
		padding: 0 var(--e3);
		border: 1px solid var(--filet-fort);
		background: var(--papier);
		font-family: var(--police-titre);
		font-weight: 600;
		cursor: pointer;
	}

	.etape input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}

	.etape.choisie {
		background: var(--encre);
		border-color: var(--encre);
		color: var(--papier);
	}

	.etape:has(input:focus-visible) {
		outline: 2px solid var(--encre);
		outline-offset: 2px;
	}

	.bascule {
		display: inline-flex;
		align-items: center;
		gap: var(--e2);
		min-height: 40px;
		color: var(--encre-2);
		cursor: pointer;
	}

	.bascule input {
		width: 1.05rem;
		height: 1.05rem;
		accent-color: var(--rouge);
	}

	.rangee {
		display: flex;
		flex-wrap: wrap;
		gap: var(--e2);
	}
</style>
