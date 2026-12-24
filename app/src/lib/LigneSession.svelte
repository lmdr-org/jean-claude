<script lang="ts">
	import { resolve } from '$app/paths';
	import type { SessionVive } from '@jc/shared/types.ts';
	import { m } from './i18n/index.ts';
	import { ICONE } from './icones.ts';
	import Permission from './Permission.svelte';
	import { reglages } from './reglages.svelte.ts';
	import { court, ilya } from './temps.ts';

	/**
	 * Une session ouverte, comme une fiche : la bande magenta si elle t'attend (rouge si elle attend une
	 * permission, verte si elle travaille), son projet et son nom, depuis quand, son dernier message ou ce
	 * qu'elle demande, et de quoi lui répondre (l'app Claude, le terminal).
	 */
	let { session, nomProjet = null }: { session: SessionVive; nomProjet?: string | null } = $props();

	const attend = $derived(session.statut !== 'busy');
	const bloquee = $derived(session.etatAgent === 'blocked');
	const etat = $derived(
		bloquee ? m.session.permission : attend ? m.session.attend : m.session.travaille
	);
	/** Une session lancée par Jean-Claude s'appelle déjà « projet · … » : on ne répète pas le projet. */
	const nom = $derived.by(() => {
		const n = session.nom ?? session.sessionId.slice(0, 8);
		const prefixe = `${session.projet} · `;
		return session.projet && n.startsWith(prefixe) ? n.slice(prefixe.length) : n;
	});
	const agent = $derived(reglages.autreAgent(session.agent));
	const ou = $derived(session.projet ? (nomProjet ?? session.projet) : court(session.cwd));
</script>

<li class={['session', bloquee ? 'b-bloque' : attend ? 'b-session' : 'b-cours']}>
	<div class="dit">
		<p class="tete">
			<strong>
				{#if session.projet}<a href={resolve('/projet/[id]', { id: session.projet })}>
						{ou}
					</a>{:else}{ou}{/if}
				· {nom}
			</strong>
			<span class={['quand', { bloquee }]}>
				{#if agent}{agent} ·{/if}
				{etat} · {ilya(session.depuis)}
			</span>
		</p>
		{#if session.permission && session.jobId && reglages.sessions}
			<Permission job={session.jobId} permission={session.permission} />
		{:else}
			<p class="cite">
				{session.dernierMessage ? m.cite(session.dernierMessage) : m.session.aucunMessage}
			</p>
		{/if}
	</div>
	<p class="actions">
		{#if session.lien}
			<a class="bouton plein" href={session.lien} target="_blank" rel="noreferrer">
				<span class="ico" aria-hidden="true">{ICONE.claude}</span>
				<span class="long">{m.session.ouvrir}</span><span class="sr court">
					{m.session.ouvrirCelle(nom)}
				</span>
			</a>
		{/if}
		{#if session.jobId && reglages.sessions}
			<a class="bouton" href={resolve('/session/[job]', { job: session.jobId })}>
				<span class="ico" aria-hidden="true">{ICONE.terminal}</span>
				<span class="long">{m.session.terminal}</span><span class="sr court">
					{m.session.terminalDe(nom)}
				</span>
			</a>
		{/if}
	</p>
</li>

<style>
	.session {
		display: grid;
		grid-template-columns: 6px minmax(0, 1fr) auto;
		align-items: center;
		background: var(--carton);
		border: 1px solid var(--fente);
		border-bottom-width: 3px;
	}

	.session::before {
		content: '';
		align-self: stretch;
		background: var(--bande);
	}

	.dit {
		min-width: 0;
		padding: 6px var(--e3);
	}

	.tete {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 0 var(--e3);
	}

	strong {
		font-family: var(--police-titre);
		font-size: 1.03rem;
		font-weight: 700;
		overflow-wrap: anywhere;
	}

	strong a {
		text-decoration: none;
	}

	strong a:hover {
		text-decoration: underline;
	}

	.quand {
		color: var(--encre-2);
		font-size: 0.85rem;
		white-space: nowrap;
	}

	/* Une session qui attend une permission : à l'encre rouge, comme ce qui bloque. */
	.bloquee {
		color: var(--rouge);
		font-weight: 600;
	}

	.cite {
		font-size: 0.9rem;
		-webkit-line-clamp: 1;
		line-clamp: 1;
	}

	.actions {
		display: flex;
		gap: var(--e1);
		padding: var(--e1) var(--e2) var(--e1) 0;
	}

	.actions .bouton {
		min-height: 38px;
	}

	.court {
		display: none;
	}

	@media (max-width: 760px) {
		.actions {
			align-self: stretch;
			padding: 0;
			gap: 0;
		}

		.actions .bouton {
			min-height: 100%;
			min-width: 48px;
			padding: 0 var(--e2);
			border-width: 0 0 0 1px;
		}

		.long {
			display: none;
		}

		.court {
			display: inline-block;
		}
	}
</style>
