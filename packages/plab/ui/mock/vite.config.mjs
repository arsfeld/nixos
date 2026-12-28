import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { api } from './server.mjs';

export default defineConfig({
  plugins: [tailwindcss(), svelte(), { name: 'mock-api', configureServer: (s) => void s.middlewares.use((q, r, n) => void api(q, r, n)) }],
});
