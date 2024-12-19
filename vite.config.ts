import { defineConfig } from 'vite';

export default defineConfig({
	base: './',
	build: {
		outDir: './dist',
		lib: {
			entry: ['src/smile.ts'],
			formats: ['es'],
		},
		rollupOptions: {
			external: ['cloudflare:workers'],
		},
	},
});
