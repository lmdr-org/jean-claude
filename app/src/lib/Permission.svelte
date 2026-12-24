<script lang="ts">
	import { invalidate } from '$app/navigation';
	import type { Permission } from '@jc/shared/types.ts';
	import { DONNEES, ecrire, message } from './api.ts';
	import { m } from './i18n/index.ts';

	/**
	 * Ce qu'une session demande la permission de faire, et de quoi lui répondre sans ouvrir son terminal :
	 * une demande faite avant qu'on l'ouvre ne s'y affiche pas. L'accord vaut pour cette fois seulement.
	 */
	let { job, permission }: { job: string; permission: Permission } = $props();

	let occupe = $state(false);
	let erreur = $state<string | null>(null);

	async function repondre(accorder: boolean) {
		occupe = true;
		erreur = null;
		try {
			await ecrire(`/api/sessions/${job}/permission`, 'POST', { id: permission.id, accorder });
		} catch (e) {
			erreur = message(e);
		} finally {
			await invalidate(DONNEES);
			occupe = false;
		}
	}
</script>

<div class="permission">
	<p class="petit" id="demande-{permission.id}">{m.session.demande(permission.outil)}</p>
	<pre><code>{permission.detail}</code></pre>
	<p class="reponses" role="group" aria-labelledby="demande-{permission.id}">
		<button type="button" class="bouton plein" disabled={occupe} onclick={() => repondre(true)}>
			{m.session.autoriser}
		</button>
		<button type="button" class="bouton" disabled={occupe} onclick={() => repondre(false)}>
			{m.session.refuser}
		</button>
	</p>
	{#if erreur}<p class="erreur" role="alert">{erreur}</p>{/if}
</div>

<style>
	.permission {
		margin: var(--e1) 0 var(--e2);
	}

	/* On autorise ce qu'on a lu : la commande se montre en entier, quitte à défiler. */
	pre {
		max-height: 9lh;
		margin: var(--e1) 0 var(--e2);
		padding: var(--e2) var(--e3);
		overflow: auto;
		background: var(--papier-2);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	code {
		padding: 0;
		background: none;
	}

	.reponses {
		display: flex;
		flex-wrap: wrap;
		gap: var(--e2);
	}
</style>
