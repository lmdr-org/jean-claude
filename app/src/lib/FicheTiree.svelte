<script lang="ts">
	import { invalidate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { Colonne } from '@jc/shared/suivi.ts';
	import type { ButLancement, Marche, TicketTableau, VoieTableau } from '@jc/shared/types.ts';
	import { DONNEES, ecrire, lire, message } from './api.ts';
	import Commande from './Commande.svelte';
	import { m } from './i18n/index.ts';
	import { ICONE } from './icones.ts';
	import Lanceur from './Lanceur.svelte';
	import { commandesDuTexte } from './markdown.ts';
	import MarcheASuivre from './MarcheASuivre.svelte';
	import { reglages } from './reglages.svelte.ts';
	import { bande, carton, etape, ETAPES } from './tableau.ts';
	import Texte from './Texte.svelte';
	import { ilya } from './temps.ts';

	/**
	 * La fiche tirée de sa fente : le texte entier, de quoi la ranger, et sa marche à suivre lue dans le
	 * runbook. Au bureau, elle sort sur place dans sa colonne ; au téléphone (`pleinEcran`), elle prend
	 * l'écran, ses boutons en bas, sous le pouce.
	 */
	let {
		voie,
		ticket,
		pleinEcran,
		onranger,
		onremettre
	}: {
		voie: VoieTableau;
		ticket: TicketTableau;
		pleinEcran: boolean;
		onranger: (vers: Colonne, preuve: string) => Promise<void>;
		onremettre: () => void;
	} = $props();

	const uid = $props.id();
	const base = $derived(`/api/projets/${voie.id}/suivi/actions/${ticket.id}`);
	const ici = $derived(etape(ticket.colonne));
	const fait = $derived(ticket.colonne === 'fait');
	const qui = $derived(
		fait ? m.fiche.faite : ticket.geste ? m.fiche.geste(reglages.nom) : m.fiche.pourSession
	);

	let marche = $state.raw<Marche | null>(null);
	let illisible = $state<string | null>(null);
	/** La section qu'on regarde avant de la garder comme marche à suivre. */
	let essai = $state<string | null>(null);
	const demande = $derived(`${base}/marche${essai ? `?ancre=${encodeURIComponent(essai)}` : ''}`);
	// Une session peut l'écrire pendant qu'on regarde : on relit quand la fiche dit qu'elle existe.
	const ecrite = $derived(ticket.marche);

	$effect(() => {
		void ecrite;
		let perimee = false;
		lire<Marche>(fetch, demande).then(
			(lue) => {
				if (perimee) return;
				marche = lue;
				illisible = null;
			},
			(e: unknown) => {
				if (!perimee) illisible = message(e);
			}
		);
		return () => (perimee = true);
	});

	const source = $derived(marche?.source ?? null);
	const ancreAbsente = $derived(
		marche?.sorte === 'runbook' ? (marche.lien?.split('#')[1] ?? null) : null
	);
	/** Le titre du document n'est pas une section à choisir. */
	const sections = $derived.by(() => {
		const dessous = marche?.sections.filter((s) => s.niveau > 1) ?? [];
		return dessous.length ? dessous : (marche?.sections ?? []);
	});
	const commandes = $derived(commandesDuTexte(ticket.texte));
	const fichier = (ligne?: number) =>
		`${resolve('/fichier')}?chemin=${encodeURIComponent(source?.chemin ?? '')}${ligne ? `#L${ligne}` : ''}`;

	/** Où d'autre la ranger : « Fait » et « À vérifier » ont leurs boutons. */
	const ailleurs = $derived(
		ETAPES.filter(
			(e) =>
				e.id !== ticket.colonne && (fait ? e.id !== 'fait' : !['fait', 'a-verifier'].includes(e.id))
		)
	);
	/** Une session : mener l'action, ou écrire la marche à suivre d'un geste qui n'en a pas. */
	const session = $derived<ButLancement | null>(
		!reglages.sessions || !marche || fait || essai || (ticket.geste && marche.sorte === 'section')
			? null
			: ticket.geste
				? 'marche'
				: 'mener'
	);

	let preuve = $state('');
	let occupe = $state(false);
	let erreur = $state<string | null>(null);
	let lancement = $state<ButLancement | null>(null);

	async function faire(f: () => Promise<unknown>) {
		occupe = true;
		erreur = null;
		try {
			await f();
		} catch (e) {
			erreur = message(e);
		} finally {
			occupe = false;
		}
	}

	const ranger = (vers: Colonne) => faire(() => onranger(vers, preuve.trim()));

	const garderLeLien = () =>
		faire(async () => {
			const chemin = marche?.lien?.split('#')[0];
			await ecrire(`${base}/lien`, 'POST', { lien: `${chemin}#${essai}` });
			await invalidate(DONNEES);
			essai = null;
		});

	let titre = $state<HTMLElement>();

	function surDialogue(dialogue: HTMLDialogElement) {
		dialogue.showModal();
		titre?.focus({ preventScroll: true });
		return () => dialogue.close();
	}

	function surCarte(carte: HTMLElement) {
		carte.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
		titre?.focus({ preventScroll: true });
	}

	function surTouche(e: KeyboardEvent) {
		if (e.key !== 'Escape' || pleinEcran || e.defaultPrevented) return;
		// Échap dans une consigne en cours d'écriture ne doit pas la jeter.
		if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
		if (document.querySelector('dialog[open]')) return;
		onremettre();
	}
</script>

<svelte:window onkeydown={surTouche} />

{#snippet carte()}
	<div class="tete-fiche b-{bande(ticket)} {carton(ticket)} tete">
		<span class="id">{ticket.id}</span>
		<span class="qui">{qui}</span>
		<button type="button" class="bouton nu remettre" onclick={onremettre} title={m.fiche.remettre}>
			<span class="ico" aria-hidden="true">{ICONE.retirer}</span>
			<span class="sr">{m.fiche.remettreLong}</span>
		</button>
	</div>

	<div class={['corps', carton(ticket)]}>
		<h2 id="{uid}-titre" class="texte" tabindex="-1" bind:this={titre}>
			<Texte texte={ticket.texte} />
		</h2>
		{#if (ticket.bloquant && !fait) || ticket.branche}
			<p class="marques petit">
				{#if ticket.bloquant && !fait}<span class="jeton bloque">{m.fiche.bloque}</span>{/if}
				{#if ticket.branche}<span>{m.fiche.branche} <code>{ticket.branche}</code></span>{/if}
			</p>
		{/if}

		{#if !fait}
			<label class="preuve">
				<span class="petit discret">{m.fiche.preuve}</span>
				<input
					class="champ"
					autocomplete="off"
					bind:value={preuve}
					disabled={occupe}
					onkeydown={(e) => {
						if (e.key === 'Enter') {
							e.preventDefault();
							ranger('fait');
						}
					}}
				/>
			</label>
		{/if}

		<div class="actions">
			{#if !fait}
				<button
					type="button"
					class={['bouton', 'principal', { plein: !lancement }]}
					disabled={occupe}
					onclick={() => ranger('fait')}
				>
					{m.fiche.fait}
				</button>
			{/if}
			<div class="secondaires">
				{#if !fait && ticket.colonne !== 'a-verifier'}
					<button
						type="button"
						class="bouton"
						disabled={occupe}
						onclick={() => ranger('a-verifier')}
					>
						{m.fiche.pasVu}
					</button>
				{/if}
				<label class="bouton ranger">
					<span class="sr">{fait ? m.fiche.rouvrirDans : m.fiche.rangerDans}</span>
					<select
						disabled={occupe}
						onchange={(e) => {
							const vers = e.currentTarget.value as Colonne;
							e.currentTarget.value = '';
							if (vers) ranger(vers);
						}}
					>
						<option value="">{fait ? m.fiche.rouvrir : m.fiche.ranger}</option>
						{#each ailleurs as e (e.id)}<option value={e.id}>{m.fiche.dans(e.titre)}</option>{/each}
					</select>
					<span class="ico" aria-hidden="true">{ICONE.ferme}</span>
				</label>
				{#if session && !lancement}
					<button
						type="button"
						class="bouton session"
						title={session === 'marche' ? m.fiche.ecrireMarcheAide : m.fiche.sessionAide}
						onclick={() => (lancement = session)}
					>
						<span class="ico" aria-hidden="true">{ICONE.lancer}</span>
						<span class="libelle">
							{session === 'marche' ? m.fiche.ecrireMarche : m.fiche.session}
						</span>
					</button>
				{/if}
			</div>
			{#if erreur}<p class="erreur" role="alert">{erreur}</p>{/if}
		</div>

		{#if lancement}
			<Lanceur
				projet={voie.id}
				action={ticket.id}
				but={lancement}
				onfermer={() => (lancement = null)}
			/>
		{/if}

		<section class="marche" aria-labelledby="{uid}-marche">
			<div class="titre-marche">
				<h3 id="{uid}-marche">{m.marche.titre}</h3>
				{#if source}<span class="petit discret">{m.marche.touchee(ilya(source.modifie))}</span>{/if}
			</div>
			{#if source}
				<p class="source">
					{#if source.ouvrable}
						<a href={fichier(marche?.titre?.ligne)}>{source.relatif}</a>
					{:else}{source.relatif}{/if}
					{#if marche?.titre}<span class="discret">
							› <Texte texte={marche.titre.titre} />
						</span>{/if}
					{#if source.branche}
						<span class="discret">
							{m.marche.worktree[0]}<code>{source.branche}</code>{m.marche.worktree[1]}
						</span>
					{/if}
				</p>
			{/if}

			{#if illisible}
				<p class="erreur" role="alert">{illisible}</p>
			{:else if !marche}
				<div class="attente" aria-label={m.marche.lecture}>
					<span class="squelette"></span><span class="squelette court"></span>
				</div>
			{:else if marche.sorte === 'section'}
				{#if essai}
					<div class="apercu">
						<p>{m.marche.cestElle}</p>
						<p class="rangee">
							<button type="button" class="bouton plein" disabled={occupe} onclick={garderLeLien}>
								{m.marche.garder}
							</button>
							<button
								type="button"
								class="bouton nu"
								disabled={occupe}
								onclick={() => (essai = null)}
							>
								{m.marche.autre}
							</button>
						</p>
					</div>
				{/if}
				<MarcheASuivre markdown={marche.markdown ?? ''} />
				{#if marche.suite}
					<p class="discret suite">
						{m.marche.continue}{#if source?.ouvrable}{m.marche.deuxPoints}
							<a href={fichier(marche.titre?.ligne)}>{m.marche.lireFin}</a>{:else}{m.marche
								.dansFichier}{/if}.
					</p>
				{/if}
			{:else}
				{#if commandes.length}
					<div class="commandes">
						{#each commandes as c, i (i)}<Commande etape={c} />{/each}
					</div>
				{/if}
				{#if marche.sorte === 'runbook'}
					{#if ancreAbsente}
						<p class="discret">
							{m.marche.ancreAbsente[0]}<code>#{ancreAbsente}</code>{m.marche.ancreAbsente[1]}
						</p>
					{/if}
					{#if sections.length}
						<p class="discret">
							{ancreAbsente ? '' : m.marche.entier}{m.marche.quelle}
						</p>
						<ul class="sommaire">
							{#each sections as s (s.ancre)}
								<li>
									<button
										type="button"
										style:--retrait={s.niveau > 2 ? '2ch' : '0ch'}
										onclick={() => (essai = s.ancre)}
									>
										<Texte texte={s.titre} />
									</button>
								</li>
							{/each}
						</ul>
					{:else}
						<p class="discret">{m.marche.sansSection}</p>
					{/if}
				{:else if marche.sorte === 'url'}
					<p>
						<a href={marche.lien} target="_blank" rel="noreferrer">{marche.lien}</a>
						<span class="ico pale" aria-hidden="true">{ICONE.claude}</span>
					</p>
				{:else if marche.sorte === 'perdu'}
					<p class="discret">{m.marche.perdu[0]}<code>{marche.lien}</code>{m.marche.perdu[1]}</p>
				{:else if ticket.geste}
					<p class="discret">
						{commandes.length ? m.marche.pasPlus : m.marche.pasEcrite(reglages.sessions)}
					</p>
				{:else}
					<p class="discret">{m.marche.pasPourToi}</p>
				{/if}
			{/if}
		</section>
	</div>
{/snippet}

{#if pleinEcran}
	<dialog
		class="tiree ecran"
		aria-labelledby="{uid}-titre"
		oncancel={(e) => {
			e.preventDefault();
			onremettre();
		}}
		{@attach surDialogue}
	>
		<header class="haut">
			<button type="button" class="bouton nu retour" onclick={onremettre}>
				<span class="ico" aria-hidden="true">{ICONE.retour}</span>
				{ici.titre}
			</button>
			<a class="projet" href={resolve('/projet/[id]', { id: voie.id })}>{voie.nom}</a>
		</header>
		<div class="feuille">{@render carte()}</div>
	</dialog>
{:else}
	<article class="tiree" aria-labelledby="{uid}-titre" {@attach surCarte}>
		{@render carte()}
	</article>
{/if}

<style>
	/* Au bureau : la fiche sort de sa fente, sur place, et se soulève. */
	.tiree:not(.ecran) {
		position: relative;
		z-index: 1;
		margin: 2px 0 var(--e2);
		filter: drop-shadow(0 10px 14px rgb(16 15 15 / 0.22));
		scroll-margin: var(--e4) 0;
	}

	@media (prefers-reduced-motion: no-preference) {
		.tiree:not(.ecran) {
			animation: sortie 0.2s var(--sortie);
		}
	}

	@keyframes sortie {
		from {
			transform: translateY(4px);
			filter: none;
		}
	}

	.tete {
		grid-template-columns: 6px auto minmax(0, 1fr) auto;
		border-color: var(--encre);
		border-bottom-width: 1px;
		min-height: 40px;
	}

	.qui {
		font-size: 0.85rem;
		color: var(--encre-2);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.remettre {
		min-height: 38px;
		min-width: 40px;
		padding: 0;
	}

	/* Le corps de la fiche, plus étroit que sa tête : le T. */
	.corps {
		display: flex;
		flex-direction: column;
		gap: var(--e3);
		margin: 0 10px;
		padding: var(--e3) var(--e3) var(--e4);
		background: var(--carton);
		border: 1px solid var(--encre);
		border-top: 0;
	}

	.corps.toi {
		background: var(--carton-toi);
	}

	.corps.fait {
		background: var(--carton-fait);
	}

	.texte {
		font-family: var(--police);
		font-size: 1.02rem;
		font-weight: 600;
		line-height: 1.4;
		overflow-wrap: anywhere;
		text-wrap: pretty;
	}

	.texte:focus {
		outline: none;
	}

	.marques {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1.2ch;
		margin-top: calc(-1 * var(--e1));
	}

	.preuve {
		display: flex;
		flex-direction: column;
	}

	.preuve .champ {
		width: 100%;
	}

	.actions {
		display: flex;
		flex-direction: column;
		gap: var(--e2);
	}

	.secondaires {
		display: flex;
		flex-wrap: wrap;
		gap: var(--e2);
	}

	.secondaires .bouton {
		flex: 1 1 auto;
	}

	/* « Ranger » : une liste native habillée en bouton, que le clavier et le lecteur d'écran lisent. */
	.ranger {
		position: relative;
		cursor: pointer;
	}

	.ranger select {
		appearance: none;
		border: 0;
		background: transparent;
		font: inherit;
		padding-right: 1.2em;
		cursor: pointer;
	}

	.ranger select::after {
		content: none;
	}

	.ranger .ico {
		position: absolute;
		right: var(--e3);
		pointer-events: none;
	}

	.ranger:has(select:focus-visible) {
		outline: 2px solid var(--encre);
		outline-offset: 2px;
	}

	.marche {
		display: flex;
		flex-direction: column;
		gap: var(--e2);
		margin: var(--e1) calc(-1 * var(--e3)) calc(-1 * var(--e4));
		padding: var(--e3);
		background: var(--papier);
		border-top: 1px solid var(--filet-fort);
	}

	.titre-marche {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--e2);
	}

	h3 {
		font-size: 0.9rem;
		font-weight: 700;
		letter-spacing: 0.07em;
		text-transform: uppercase;
	}

	.source {
		font-size: 0.85rem;
		overflow-wrap: anywhere;
	}

	.source a {
		font-family: var(--police-code);
		font-size: 0.8rem;
	}

	.attente {
		display: flex;
		flex-direction: column;
		gap: var(--e1);
	}

	.attente .court {
		width: 60%;
	}

	.apercu {
		padding: var(--e3) 0;
		border-block: 1px solid var(--filet-fort);
	}

	.rangee {
		display: flex;
		flex-wrap: wrap;
		gap: var(--e2);
		margin-top: var(--e2);
	}

	.sommaire {
		border-bottom: 1px solid var(--filet);
	}

	.sommaire li {
		border-top: 1px solid var(--filet);
	}

	.sommaire button {
		width: 100%;
		min-height: 40px;
		padding: 6px 0 6px var(--retrait);
		background: none;
		border: 0;
		text-align: left;
	}

	.sommaire button:hover {
		text-decoration: underline;
		text-decoration-thickness: 1px;
		text-underline-offset: 0.2em;
	}

	/* Au téléphone : la fiche prend l'écran, ses boutons restent en bas. */
	.ecran {
		position: fixed;
		inset: 0;
		width: 100vw;
		max-width: none;
		height: 100dvh;
		max-height: none;
		margin: 0;
		padding: 0;
		border: 0;
		background: var(--acier);
		color: var(--encre);
		overflow: hidden;
		display: flex;
		flex-direction: column;
	}

	.ecran::backdrop {
		background: var(--acier);
	}

	.haut {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--e3);
		padding: env(safe-area-inset-top) var(--e2) 0 var(--e1);
		min-height: 52px;
		background: var(--papier);
		border-bottom: 1px solid var(--acier-2);
	}

	.retour {
		min-height: 44px;
		font-size: 1.05rem;
		font-weight: 700;
	}

	.projet {
		padding-right: var(--e2);
		color: var(--encre-2);
		font-size: 0.9rem;
		text-decoration: none;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.feuille {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: var(--e3) var(--e3) 0;
		display: flex;
		flex-direction: column;
	}

	.ecran .tete {
		min-height: 46px;
		box-shadow: var(--ombre);
	}

	.ecran .corps {
		flex: 1 0 auto;
		padding-bottom: 0;
	}

	.ecran .marche {
		order: 1;
		margin-bottom: 0;
		padding-bottom: var(--e4);
	}

	/* Les boutons sous le pouce : collés en bas de la feuille qui défile. */
	.ecran .actions {
		order: 2;
		position: sticky;
		bottom: 0;
		z-index: 1;
		margin: 0 calc(-2 * var(--e3) - 11px);
		padding: var(--e3) var(--e3) max(var(--e3), env(safe-area-inset-bottom));
		background: var(--papier);
		border-top: 1px solid var(--acier-2);
	}

	.ecran .bouton {
		min-height: 46px;
	}

	.ecran .principal {
		min-height: 50px;
		font-size: 1.05rem;
	}

	/* Sous le pouce, une rangée : les deux gestes à parts égales, la session en carré. */
	.ecran .secondaires {
		flex-wrap: nowrap;
	}

	.ecran .secondaires .bouton {
		flex: 1 1 0;
		min-width: 0;
	}

	.ecran .secondaires .session {
		flex: none;
		width: 46px;
		padding: 0;
	}

	.ecran .session .libelle {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
