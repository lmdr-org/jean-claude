import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import type { PageLoad } from './$types';

/**
 * L'ancien tableau de tous les projets, remplacé le 21/12/2026 par Maintenant et les plannings. Ses
 * liens mènent où ils menaient : `?projet=x` au planning de x (`?ticket=x.id` à la fiche tirée),
 * `?moi` à Maintenant, le reste aux plannings.
 */
export const load: PageLoad = ({ url }) => {
	const q = url.searchParams;
	const ticket = q.get('ticket');
	const point = ticket?.lastIndexOf('.') ?? -1;
	const projet = q.get('projet') ?? (ticket && point > 0 ? ticket.slice(0, point) : null);
	if (projet) {
		const fiche =
			ticket && point > 0 ? `?fiche=${encodeURIComponent(ticket.slice(point + 1))}` : '';
		redirect(307, resolve('/projet/[id]', { id: projet }) + fiche);
	}
	redirect(307, q.has('moi') ? resolve('/') : resolve('/plannings'));
};
