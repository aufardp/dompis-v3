import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

const apiTarget = `http://127.0.0.1:${process.env.API_PORT ?? '3000'}`;

export default defineConfig({
	server: {
		proxy: {
			'/auth': {
			target: apiTarget,
				changeOrigin: false
			},
			'/tickets': {
				target: apiTarget,
				changeOrigin: false
			},
			'/reports/': {
				target: apiTarget,
				changeOrigin: false
			},
			'/api/tickets': {
				target: apiTarget,
				changeOrigin: false
			},
			'/api/pengawalan': { target: apiTarget, changeOrigin: false },
			'/api/admin': {
				target: apiTarget,
				changeOrigin: false
			},
			'/health': {
				target: apiTarget,
				changeOrigin: false
			}
		}
	},
	plugins: [
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter({ fallback: '200.html' })
		})
	]
});
