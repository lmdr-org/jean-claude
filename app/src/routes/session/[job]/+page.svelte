<script lang="ts">
	import '@xterm/xterm/css/xterm.css';
	import { goto, invalidate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { DONNEES, ecrire, message } from '#lib/api.ts';
	import { relier, type Liaison } from '#lib/hub.ts';
	import { m } from '#lib/i18n/index.ts';
	import { ICONE } from '#lib/icones.ts';
	import Permission from '#lib/Permission.svelte';
	import { reglages } from '#lib/reglages.svelte.ts';
	import { court, ilya } from '#lib/temps.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const s = $derived(data.session);

	let connexion = $state<'connexion' | 'ouverte' | 'fermee'>('connexion');
	let erreur = $state<string | null>(null);
	let essai = $state(0);

	/**
	 * Le terminal, attaché à son conteneur : la session de l'autre côté d'une WebSocket.
	 * Fermer la page détache la session, qui continue ; « Arrêter » l'arrête pour de bon.
	 * « Rebrancher » incrémente `essai`, ce qui relance l'attache.
	 */
	function terminal(conteneur: HTMLDivElement) {
		const job = data.job;
		void essai;
		let fini = false;
		let nettoyer = () => {};

		(async () => {
			const [{ Terminal }, { FitAddon }] = await Promise.all([
				import('@xterm/xterm'),
				import('@xterm/addon-fit')
			]);
			if (fini) return;
			const petit = matchMedia('(max-width: 640px)').matches;
			const xterm = new Terminal({
				fontFamily: "'CaskaydiaCove NF', ui-monospace, monospace",
				fontSize: petit ? 11 : 13,
				lineHeight: 1.15,
				cursorBlink: true,
				scrollback: 5000,
				theme: themeEcran()
			});
			const ajustement = new FitAddon();
			xterm.loadAddon(ajustement);
			xterm.open(conteneur);
			ajustement.fit();

			connexion = 'connexion';
			erreur = null;
			let liaison: Liaison | null = null;
			const relie = await relier(job, xterm.cols, xterm.rows, {
				ouverte: () => {
					connexion = 'ouverte';
					xterm.focus();
					liaison?.taille(xterm.cols, xterm.rows);
				},
				recu: (morceau) => xterm.write(morceau),
				fermee: (propre) => {
					connexion = 'fermee';
					if (!propre) erreur = m.session.coupee;
				}
			});
			liaison = relie;
			const saisie = xterm.onData((d) => relie.envoyer(d));
			const observateur = new ResizeObserver(() => {
				ajustement.fit();
				relie.taille(xterm.cols, xterm.rows);
			});
			observateur.observe(conteneur);

			nettoyer = () => {
				saisie.dispose();
				observateur.disconnect();
				relie.fermer();
				xterm.dispose();
			};
			// La page a été quittée pendant la connexion.
			if (fini) nettoyer();
		})();

		return () => {
			fini = true;
			nettoyer();
		};
	}

	// Une session qui vient de démarrer ne s'est pas encore annoncée : son lien Claude arrive en
	// quelques secondes. On relit toutes les 3 s, dix fois au plus.
	let relectures = 0;
	$effect(() => {
		if (__DEMO__ || data.session?.lien || data.session?.agent === 'opencode' || relectures >= 10)
			return;
		const minuterie = setTimeout(() => {
			relectures++;
			invalidate(DONNEES);
		}, 3000);
		return () => clearTimeout(minuterie);
	});

	/**
	 * Les couleurs de l'écran, lues dans les jetons de la page (`--ecran…`). L'écran reste Flexoki
	 * de nuit dans les deux thèmes : Claude Code y dessine son interface en couleurs 24 bits choisies
	 * pour un fond sombre (son texte est blanc), qu'un écran clair effacerait. La nuit, il se fond
	 * dans le papier ; le jour, c'est un écran posé sur la page. La palette ANSI : Flexoki 400 et 300.
	 */
	function themeEcran() {
		const css = getComputedStyle(document.documentElement);
		const v = (nom: string) => css.getPropertyValue(nom).trim();
		return {
			background: v('--ecran'),
			foreground: v('--ecran-encre'),
			cursor: v('--ecran-jaune'),
			cursorAccent: v('--ecran'),
			selectionBackground: v('--ecran-selection'),
			black: v('--ecran-noir'),
			red: v('--ecran-rouge'),
			green: v('--ecran-vert'),
			yellow: v('--ecran-jaune'),
			blue: v('--ecran-bleu'),
			magenta: v('--ecran-magenta'),
			cyan: v('--ecran-cyan'),
			white: v('--ecran-encre'),
			brightBlack: v('--ecran-gris'),
			brightRed: v('--ecran-vif-rouge'),
			brightGreen: v('--ecran-vif-vert'),
			brightYellow: v('--ecran-vif-jaune'),
			brightBlue: v('--ecran-vif-bleu'),
			brightMagenta: v('--ecran-vif-magenta'),
			brightCyan: v('--ecran-vif-cyan'),
			brightWhite: v('--ecran-blanc')
		};
	}

	let occupe = $state(false);
	async function arreter() {
		if (!confirm(m.session.arreterQuestion)) return;
		occupe = true;
		try {
			await ecrire(`/api/sessions/${data.job}/arreter`, 'POST');
			await goto(s?.projet ? resolve('/projet/[id]', { id: s.projet }) : resolve('/'));
		} catch (e) {
			erreur = message(e);
		} finally {
			occupe = false;
		}
	}
</script>

<svelte:head><title>{s?.nom ?? data.job} · Jean-Claude</title></svelte:head>

<div class="page-session">
	<header class="tete">
		<p class="retour petit">
			{#if s?.projet}
				<a href={resolve('/projet/[id]', { id: s.projet })}>
					<span class="ico" aria-hidden="true">{ICONE.retour}</span>
					{s.projet}
				</a>
			{:else}
				<a href={resolve('/')}>
					<span class="ico" aria-hidden="true">{ICONE.retour}</span>
					{m.nav.maintenant}
				</a>
			{/if}
		</p>
		<!-- Une session qui t'attend porte la bande magenta, comme dans Maintenant. -->
		<h1 class={['nom', s && s.statut !== 'busy' ? 'b-session' : 'b-cours']}>
			{s?.nom ?? m.session.sansNom(data.job)}
		</h1>
		<p class="etat discret">
			{#if s}
				<span class={['ico', { travaille: s.statut === 'busy' }]} aria-hidden="true">
					{s.statut === 'busy' ? ICONE.travaille : ICONE.attend}
				</span>
				{#if s.statut === 'busy'}{m.session.travaille}{:else if s.etatAgent === 'blocked'}<span
						class="bloquee"
					>
						{m.session.permission}
					</span>{:else}{m.session.attend}{/if}
				· {ilya(s.depuis)}{#if reglages.autreAgent(s.agent)}{' · '}{reglages.autreAgent(
						s.agent
					)}{/if} · {court(s.cwd)}
			{:else}
				{m.session.introuvable}
			{/if}
			·
			<span class="pale">
				{connexion === 'ouverte'
					? m.session.relie
					: connexion === 'connexion'
						? m.session.connexion
						: m.session.ferme}
			</span>
		</p>
		<p class="actions">
			{#if s?.lien}
				<a class="bouton" href={s.lien} target="_blank" rel="noreferrer">
					<span class="ico" aria-hidden="true">{ICONE.claude}</span>
					{m.session.ouvrir}
				</a>
			{/if}
			{#if connexion === 'fermee'}
				<button type="button" class="bouton" onclick={() => essai++}>
					<span class="ico" aria-hidden="true">{ICONE.relire}</span>
					{m.session.rebrancher}
				</button>
			{/if}
			<button type="button" class="bouton nu" disabled={occupe || !s} onclick={arreter}>
				<span class="ico" aria-hidden="true">{ICONE.arreter}</span>
				{m.session.arreter}
			</button>
		</p>
		{#if s?.permission}<Permission job={data.job} permission={s.permission} />{/if}
		{#if erreur}<p class="erreur" role="alert">{erreur}</p>{/if}
	</header>

	<div class="ecran">
		<div class="xterm-hote" {@attach terminal} aria-label={m.session.terminalDeLaSession}></div>
	</div>
	<p class="note pale petit">
		{m.session.note}{#if s?.lien}&nbsp;{m.session.noteClaude}{/if}
	</p>
</div>

<style>
	.page-session {
		max-width: 132ch;
		margin: 0 auto;
		padding: 0 var(--e5) var(--e5);
	}

	.tete {
		margin: var(--e4) 0 var(--e4);
	}

	.retour a {
		color: var(--encre-2);
		text-decoration: none;
	}

	h1 {
		display: flex;
		align-items: center;
		gap: var(--e3);
		margin: var(--e2) 0 var(--e1);
		font-size: 1.7rem;
		line-height: 1.1;
		overflow-wrap: anywhere;
	}

	/* La bande de la session : magenta si elle t'attend, verte si elle travaille. */
	.nom::before {
		content: '';
		flex: none;
		align-self: stretch;
		width: 6px;
		background: var(--bande);
	}

	.etat {
		overflow-wrap: anywhere;
	}

	.etat .travaille {
		color: var(--vert);
	}

	.etat .bloquee {
		color: var(--rouge);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--e2);
		margin-top: var(--e3);
	}

	.ecran {
		height: max(320px, calc(100dvh - 320px));
		padding: var(--e2);
		background: var(--ecran);
		border: 1px solid var(--filet-fort);
	}

	.xterm-hote {
		width: 100%;
		height: 100%;
	}

	.ecran :global(.xterm) {
		height: 100%;
	}

	.note {
		margin-top: var(--e2);
		max-width: var(--mesure);
	}

	@media (max-width: 760px) {
		.page-session {
			padding: 0 var(--e3) var(--e4);
		}
	}
</style>
