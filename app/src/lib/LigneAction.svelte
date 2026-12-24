<script lang="ts">
	import { invalidate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { EtatCase } from '@jc/shared/suivi.ts';
	import type { Action } from '@jc/shared/types.ts';
	import { DONNEES, ecrire, message } from './api.ts';
	import { m } from './i18n/index.ts';
	import { ICONE } from './icones.ts';
	import Lanceur from './Lanceur.svelte';
	import { reglages } from './reglages.svelte.ts';
	import Tampon from './Tampon.svelte';
	import Texte from './Texte.svelte';
	import { ilya } from './temps.ts';

	/**
	 * Une action, sur une ligne : sa case, son texte et ses marques, d'où elle vient. Celle d'un
	 * suivi se coche, se lance en session (▶) et se retire ; celle d'un runbook se coche dans son
	 * fichier, la ligne y mène.
	 */
	let {
		action,
		nomProjet = null,
		retirable = false,
		lancable = true
	}: {
		action: Action;
		nomProjet?: string | null;
		retirable?: boolean;
		lancable?: boolean;
	} = $props();

	let occupe = $state(false);
	let erreur = $state<string | null>(null);
	let lancement = $state(false);

	const lancer = $derived(lancable && reglages.sessions);
	const duSuivi = $derived(action.source === 'suivi' && !!action.id);
	const base = $derived(`/api/projets/${action.projet}/suivi/actions/${action.id}`);
	const autres = $derived(action.qui.filter((q) => !reglages.humains.includes(q)));
	/** `~/documents/…/runbooks/verger.md#où` → `verger.md#où` : le chemin entier reste en infobulle. */
	const lienCourt = $derived(
		action.lien && !/^https?:/.test(action.lien)
			? (action.lien.split('/').pop() ?? action.lien)
			: action.lien
	);
	const source = $derived(
		`${resolve('/fichier')}?chemin=${encodeURIComponent(action.fichier)}#L${action.ligne}`
	);

	async function faire(f: () => Promise<unknown>) {
		occupe = true;
		erreur = null;
		try {
			await f();
			await invalidate(DONNEES);
		} catch (e) {
			erreur = message(e);
		} finally {
			occupe = false;
		}
	}

	const basculer = () => {
		const vers: EtatCase = action.etat === 'fait' ? 'ouvert' : 'fait';
		return faire(() => ecrire(base, 'POST', { etat: vers }));
	};

	const retirer = () => {
		if (!confirm(m.action.retirerQuestion(action.texte))) return;
		return faire(() =>
			ecrire(
				`${base}?raison=${encodeURIComponent(
					reglages.langue === 'en' ? 'removed from the interface' : 'retirée depuis l’interface'
				)}`,
				'DELETE'
			)
		);
	};
</script>

<li class={['action', { bloquant: action.bloquant }]}>
	<div class="ligne">
		{#if duSuivi}
			<Tampon
				etat={action.etat}
				libelle={m.action.cocher(action.texte)}
				{occupe}
				onbasculer={basculer}
			/>
		{:else}
			<span class="tampon-lu" aria-hidden="true">[{action.etat === 'a-verifier' ? '~' : ' '}]</span>
		{/if}
		<div class="corps">
			<p class="texte">
				<Texte texte={action.texte} />
				{#if action.bloquant}<span class="jeton bloque">{m.action.bloquant}</span>{/if}
				{#if action.etat === 'a-verifier'}<span class="jeton verifier">{m.action.pasVu}</span>{/if}
				{#each autres as q (q)}<span class="jeton">@{q}</span>{/each}
				{#if action.branche}<span class="jeton">~{action.branche}</span>{/if}
				{#if action.lien}<span class="jeton lien" title={action.lien}>→ {lienCourt}</span>{/if}
			</p>
			<div class="pied-action">
				<p class="meta pale petit">
					{#if nomProjet}<a href={resolve('/projet/[id]', { id: action.projet })}>{nomProjet}</a> ·{/if}
					<a href={source}>{action.relatif}:{action.ligne}</a>
					{#if !duSuivi}· {m.action.fichierTouche(ilya(action.modifie))}{/if}
				</p>
				{#if duSuivi && (lancer || retirable)}
					<span class="outils">
						{#if lancer}
							<button
								type="button"
								class="bouton nu"
								aria-expanded={lancement}
								onclick={() => (lancement = !lancement)}
								title={m.action.lancerAide}
							>
								<span class="ico" aria-hidden="true">{ICONE.lancer}</span>
								{m.action.lancer}
							</button>
						{/if}
						{#if retirable}
							<button
								type="button"
								class="bouton nu"
								disabled={occupe}
								onclick={retirer}
								aria-label={m.action.retirerCelle(action.texte)}
								title={m.action.retirer}
							>
								<span class="ico" aria-hidden="true">{ICONE.retirer}</span>
							</button>
						{/if}
					</span>
				{/if}
			</div>
		</div>
	</div>
	{#if erreur}<p class="erreur" role="alert">{erreur}</p>{/if}
	{#if lancement}
		<Lanceur projet={action.projet} action={action.id} onfermer={() => (lancement = false)} />
	{/if}
</li>

<style>
	.action {
		padding: var(--e3) 0;
		border-top: 1px solid var(--filet);
	}

	.ligne {
		display: flex;
		align-items: baseline;
		gap: var(--e2);
	}

	.tampon-lu {
		flex: none;
		width: 32px;
		color: var(--encre-3);
		font-weight: 700;
		white-space: pre;
	}

	.corps {
		flex: 1;
		min-width: 0;
	}

	.texte {
		overflow-wrap: anywhere;
	}

	.texte .jeton {
		margin-left: 0.5ch;
	}

	.texte .lien {
		white-space: normal;
		overflow-wrap: anywhere;
	}

	.bloquant .texte {
		font-weight: 600;
	}

	.meta a {
		text-decoration-color: var(--filet);
	}

	/* Sous le texte : d'où vient l'action à gauche, ▶ lancer et × à droite, sur la même ligne. */
	.pied-action {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0 var(--e3);
		margin-top: 2px;
	}

	.outils {
		display: flex;
		gap: 2px;
		margin-right: calc(-1 * var(--e2));
	}

	.outils .bouton {
		min-height: 36px;
		padding: 0 var(--e2);
		color: var(--encre-2);
	}

	.outils .bouton:hover {
		color: var(--encre);
	}
</style>
