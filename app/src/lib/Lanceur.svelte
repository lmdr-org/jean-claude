<script lang="ts">
	import { invalidate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { ButLancement, IdAgent, Lancement, SessionVive } from '@jc/shared/types.ts';
	import { DONNEES, ecrire, lire, message } from './api.ts';
	import { m } from './i18n/index.ts';
	import { ICONE } from './icones.ts';
	import { NOMS, reglages } from './reglages.svelte.ts';
	import { court } from './temps.ts';

	/**
	 * Lancer une session depuis une action : la ligne se déplie en la commande qui sera lancée, à relire
	 * (agent, mode, modèle, dossier, consigne), puis devient la ligne d'état de la session. L'agent choisi
	 * est celui de la dernière fois, dans ce navigateur.
	 * `but` : mener l'action, en écrire seulement la marche à suivre, ou écrire le suivi du projet.
	 */
	let {
		projet,
		action = null,
		but = 'mener',
		onfermer
	}: {
		projet: string;
		action?: string | null;
		but?: ButLancement;
		onfermer: () => void;
	} = $props();

	const CLE = 'jc.agent';
	const uid = $props.id();

	/** `null` : celui d'office. */
	let agent = $state<IdAgent | null>(
		reglages.agents.find((a) => a.id === localStorage.getItem(CLE))?.id ?? null
	);
	let prep = $state<Lancement | null>(null);
	let prepare = $state(true);
	let mode = $state('auto');
	let modele = $state('');
	let consigne = $state('');
	let erreur = $state<string | null>(null);
	let occupe = $state(false);
	let lancee = $state<{ jobId: string; nom: string; dossier: string } | null>(null);
	let lien = $state<string | null>(null);

	$effect(() => {
		const demande = new URLSearchParams({ but });
		if (action) demande.set('action', action);
		if (agent) demande.set('agent', agent);
		let perimee = false;
		prepare = true;
		erreur = null;
		lire<Lancement>(fetch, `/api/projets/${projet}/lancement?${demande}`)
			.then((p) => {
				if (perimee) return;
				// Changer d'agent garde la consigne qu'on a retouchée.
				if (!prep || consigne === prep.consigne) consigne = p.consigne;
				if (prep?.agent !== p.agent) modele = '';
				mode = p.mode;
				prep = p;
			})
			.catch((e: unknown) => perimee || (erreur = message(e)))
			.finally(() => perimee || (prepare = false));
		return () => (perimee = true);
	});

	async function lancer(e: SubmitEvent) {
		e.preventDefault();
		occupe = true;
		erreur = null;
		try {
			const corps = { projet, action, but, agent: prep?.agent, mode, modele, consigne };
			lancee = await ecrire(`/api/sessions`, 'POST', corps);
			localStorage.setItem(CLE, prep!.agent);
			await invalidate(DONNEES);
			// Le lien Remote Control apparaît quand la session s'est annoncée : quelques secondes.
			for (let i = 0; i < 10 && !lien && !__DEMO__ && prep?.agent === 'claude'; i++) {
				await new Promise((r) => setTimeout(r, 1500));
				const sessions = await lire<SessionVive[]>(fetch, '/api/sessions');
				lien = sessions.find((s) => s.jobId === lancee?.jobId)?.lien ?? null;
			}
		} catch (err) {
			erreur = message(err);
		} finally {
			occupe = false;
		}
	}
</script>

<div class="lanceur">
	{#if lancee}
		<p class="etat" role="status">
			<span class="ico" aria-hidden="true">{ICONE.travaille}</span>
			<strong>{lancee.nom}</strong>
			<span class="discret">{m.lanceur.lancee(court(lancee.dossier))}</span>
		</p>
		<p class="actions">
			<a class="bouton" href={resolve('/session/[job]', { job: lancee.jobId })}>
				<span class="ico" aria-hidden="true">{ICONE.terminal}</span>
				{m.lanceur.terminal}
			</a>
			{#if lien}
				<a class="bouton" href={lien} target="_blank" rel="noreferrer">
					<span class="ico" aria-hidden="true">{ICONE.claude}</span>
					{m.lanceur.ouvrir}
				</a>
			{:else if occupe}
				<span class="pale petit">{m.lanceur.lienArrive}</span>
			{/if}
			<button type="button" class="bouton nu" onclick={onfermer}>{m.fermer}</button>
		</p>
	{:else if !prep}
		<p class="pale">{erreur ?? m.lanceur.preparation}</p>
	{:else}
		<form onsubmit={lancer}>
			<p class="commande">
				<span class="invite" aria-hidden="true">$</span>
				{#if reglages.agents.length > 1}
					<select
						class="champ"
						aria-label={m.lanceur.agent}
						value={agent ?? prep.agent}
						onchange={(e) => (agent = e.currentTarget.value as IdAgent)}
						disabled={occupe}
					>
						{#each reglages.agents as a (a.id)}<option value={a.id}>{a.id}</option>{/each}
					</select>
				{:else}<span>{prep.agent}</span>{/if}
				<span>
					{#if prep.agent === 'claude'}--bg -n{/if}
					{m.cite(prep.nom)}
				</span>
				<span class="option">
					<label for="{uid}-mode">{prep.agent === 'claude' ? '--permission-mode' : '--mode'}</label>
					<select
						id="{uid}-mode"
						class="champ"
						aria-label={m.lanceur.mode}
						bind:value={mode}
						disabled={occupe || prepare}
					>
						{#each prep.modes as x (x)}<option value={x}>{x}</option>{/each}
					</select>
				</span>
				<span class="option">
					<label for="{uid}-modele">--model</label>
					<input
						id="{uid}-modele"
						class="champ modele"
						list="{uid}-modeles"
						aria-label={m.lanceur.modele}
						placeholder={m.lanceur.modeleDoffice}
						autocapitalize="off"
						autocomplete="off"
						spellcheck="false"
						bind:value={modele}
						disabled={occupe || prepare}
					/>
					<datalist id="{uid}-modeles">
						{#each prep.modeles as x (x.id)}
							<option value={x.id}>{x.nom === x.id ? '' : x.nom}</option>
						{/each}
					</datalist>
				</span>
			</p>
			{#if prep.agent !== 'claude' && m.lanceur.modes[mode]}
				<p class="discret petit">{NOMS[prep.agent]}. {m.lanceur.modes[mode]}</p>
			{/if}
			{#if prep.dossier}
				<p class="discret petit">
					<span class="ico" aria-hidden="true">{ICONE.dossier}</span>
					{m.lanceur.dans(court(prep.dossier))}
					{#if prep.branche && prep.dossier !== prep.candidats[0]}{m.lanceur
							.brancheConsigne[0]}<code>{prep.branche}</code>{m.lanceur.brancheConsigne[1]}{/if}
				</p>
			{:else if prep.agent !== 'claude'}
				<p class="erreur" role="alert">{m.lanceur.dossierPerdu(court(prep.candidats.at(-1)!))}</p>
			{:else}
				<p class="erreur" role="alert">
					{m.lanceur.sansConfiance[0]}<code>claude</code>{m.lanceur.sansConfiance[1]}{court(
						prep.candidats[prep.candidats.length - 1]
					)}{m.lanceur.sansConfiance[2]}
				</p>
			{/if}
			<label class="pale petit" for="{uid}-consigne">{m.lanceur.consigne}</label>
			<textarea
				id="{uid}-consigne"
				class="consigne"
				rows="6"
				bind:value={consigne}
				disabled={occupe}></textarea>
			{#if erreur}<p class="erreur" role="alert">{erreur}</p>{/if}
			<p class="actions">
				<button
					class="bouton plein"
					disabled={occupe || prepare || !prep.dossier || !consigne.trim()}
				>
					<span class="ico" aria-hidden="true">
						{occupe || prepare ? ICONE.chargement : ICONE.lancer}
					</span>
					{occupe ? m.lanceur.lancement : prepare ? m.lanceur.preparation : m.lanceur.lancer}
				</button>
				<button type="button" class="bouton nu" onclick={onfermer} disabled={occupe}>
					{m.annuler}
				</button>
			</p>
		</form>
	{/if}
</div>

<style>
	.lanceur {
		margin: var(--e3) 0 var(--e1);
		padding: var(--e3) var(--e4);
		background: var(--papier-2);
		border-top: 1px solid var(--filet);
	}

	/* Sur papier-2, l'encre pâle passe sous 4,5:1 le jour : le pli prend l'encre secondaire. */
	.lanceur :global(.pale),
	.invite {
		color: var(--encre-2);
	}

	.commande {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--e1) var(--e2);
		font-weight: 600;
		margin-bottom: var(--e2);
	}

	.option {
		display: inline-flex;
		align-items: baseline;
		gap: var(--e2);
		max-width: 100%;
	}

	.modele {
		field-sizing: content;
		min-width: 14ch;
		max-width: min(100%, 40ch);
	}

	.consigne {
		display: block;
		width: 100%;
		margin: var(--e1) 0 var(--e3);
		padding: var(--e2) var(--e3);
		background: var(--papier);
		border: 1px solid var(--filet-fort);
		border-radius: 0;
		resize: vertical;
		line-height: 1.5;
	}

	.consigne:focus {
		outline: 2px solid var(--encre);
		outline-offset: 0;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--e2);
		align-items: center;
	}

	.etat {
		margin-bottom: var(--e2);
	}

	/* Le lanceur est posé sur papier-2 : son code en ligne prend le papier d'en dessous. */
	code {
		background: var(--papier-3);
	}
</style>
