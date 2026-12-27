import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// `VITE_MOCK=1 npm run dev` shows sample data. Without it /api goes to a daemon on this
// machine, or galactica's through `ssh -L 8593:127.0.0.1:8593 galactica`.
export default defineConfig({
  plugins: [svelte()],
  server: { proxy: { '/api': 'http://127.0.0.1:8593' } },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
