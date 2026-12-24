import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

/** La démonstration (`pnpm demo`) : une construction à part, sans hub, à poser sur n'importe quel
 * hébergement de fichiers ; `JC_DEMO_BASE=/jean-claude` si elle n'y est pas à la racine. */
const demo = process.env.JC_DEMO === '1';
const dossier = demo ? 'build-demo' : 'build';
const base = demo ? process.env.JC_DEMO_BASE : undefined;

export default defineConfig({
	// Un `define`, pas une variable de `$app/env` : la branche morte s'en va avant que ses `import()` soient
	// lus. Sinon la démonstration entière reste dans la construction du hub, en morceaux jamais chargés.
	define: { __DEMO__: JSON.stringify(demo) },
	plugins: [
		sveltekit({
			compilerOptions: {
				// Les runes partout, sauf dans les bibliothèques.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			// Une SPA : le hub la sert telle quelle, et Tauri la servira du disque (lot 3).
			adapter: adapter({ pages: dossier, assets: dossier, fallback: 'index.html' }),
			...(base ? { paths: { base: base as `/${string}` } } : {}),
			csp: {
				mode: 'hash',
				directives: {
					'default-src': ['self'],
					'script-src': ['self'],
					'style-src': ['self', 'unsafe-inline'],
					'img-src': ['self', 'data:'],
					'font-src': ['self'],
					'connect-src': ['self'],
					'object-src': ['none'],
					'base-uri': ['self'],
					'form-action': ['self']
				}
			}
		})
	],
	// `pnpm dev` : l'API vient du hub qui tourne sur le node.
	server: { proxy: { '/api': `http://127.0.0.1:${process.env.JC_PORT ?? 4780}` } }
});
