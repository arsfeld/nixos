import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';

// Declared locally so the config type-checks without @types/node as a dependency.
declare const process: { env: Record<string, string | undefined> };

// Served at webmail.arsfeld.one/next/, on MailFlow's own origin: its session cookie,
// websocket origin check and OIDC callback are all bound to that host.
// MAILFLOW_DEV_TARGET (e.g. a tunnel to MailFlow's backend) proxies /api and /ws in dev;
// without it, `VITE_MOCK=1 npm run dev` serves the test fixtures instead.
const target = process.env.MAILFLOW_DEV_TARGET;

export default defineConfig({
  base: '/next/',
  plugins: [tailwindcss(), svelte()],
  server: target
    ? { proxy: { '/api': { target, changeOrigin: true }, '/ws': { target, ws: true, changeOrigin: true } } }
    : {},
  build: { outDir: 'dist', assetsDir: 'assets' },
  resolve: process.env.VITEST ? { conditions: ['browser'] } : {},
  test: { environment: 'jsdom', include: ['tests/**/*.test.ts'] },
});
