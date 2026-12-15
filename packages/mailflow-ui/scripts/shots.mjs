// Screenshots of the UI against mock data, for judging the look without a deploy.
//   node scripts/shots.mjs <output dir>
// Starts `vite` with VITE_MOCK=1 (src/mock.ts) and drives it with Playwright, which is not a
// dependency of this package. On NixOS, use nixpkgs' browsers and a matching playwright-core:
//   PLAYWRIGHT_BROWSERS_PATH=$(nix build --no-link --print-out-paths nixpkgs#playwright-driver.browsers) \
//   NODE_PATH=<dir with playwright-core@$(nix eval --raw nixpkgs#playwright-driver.version)>/node_modules \
//   node scripts/shots.mjs <output dir>
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const load = (name) => require(require.resolve(name, { paths: (process.env.NODE_PATH ?? '').split(':').filter(Boolean) }));
let pw;
try {
  pw = load('playwright');
} catch {
  pw = load('playwright-core');
}
const { chromium, devices } = pw;

const out = process.argv[2];
if (!out) throw new Error('usage: node scripts/shots.mjs <output dir>');
mkdirSync(out, { recursive: true });

const port = await new Promise((resolve) => {
  const s = createServer().listen(0, () => {
    const { port } = s.address();
    s.close(() => resolve(port));
  });
});

const vite = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { env: { ...process.env, VITE_MOCK: '1' }, stdio: 'pipe' });
await new Promise((resolve, reject) => {
  vite.stdout.on('data', (d) => d.toString().includes('Local') && resolve());
  vite.on('exit', (c) => reject(new Error(`vite exited ${c}`)));
});
const url = `http://localhost:${port}/next/`;

const browser = await chromium.launch();
try {
  for (const scheme of ['light', 'dark']) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: scheme });
    await page.goto(url);
    await page.locator('[data-conversation="t-cabin"]').click();
    await page.getByRole('button', { name: 'Summarize' }).click();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${out}/desktop-${scheme}.png` });
    await page.close();
  }
  // Compose: an inline reply on the cabin thread, in both schemes.
  for (const scheme of ['light', 'dark']) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: scheme });
    await page.goto(url);
    await page.locator('[data-conversation="t-cabin"]').click();
    await page.getByRole('button', { name: 'Reply', exact: true }).click();
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${out}/desktop-reply-${scheme}.png` });
    await page.close();
  }
  // A floating new message, with a second one minimised beside it.
  {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    await page.goto(url);
    await page.waitForSelector('[data-conversation]');
    await page.getByRole('button', { name: 'New message' }).click();
    await page.waitForTimeout(500);
    await page.getByLabel('Subject').fill('Lunch on Friday');
    await page.getByRole('button', { name: 'Minimise' }).click();
    await page.getByRole('button', { name: 'New message' }).click();
    await page.waitForTimeout(500);
    await page.getByLabel('Subject').fill('Cabin weekend groceries');
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${out}/desktop-compose.png` });
    await page.close();
  }
  // Categories: the Newsletters tab with Unread only on, and the Categorize menu open.
  {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    await page.goto(url);
    await page.waitForSelector('[data-category="newsletter"]');
    await page.screenshot({ path: `${out}/desktop-tabs.png` });
    await page.locator('[data-category="newsletter"]').click();
    await page.locator('[data-unread-only]').click();
    await page.waitForTimeout(400);
    await page.locator('[data-conversation]').first().click();
    await page.getByRole('button', { name: 'Categorize' }).click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${out}/desktop-categorize.png` });
    await page.close();
  }
  // Today: the briefing and what needs you, with a conversation open, in both schemes.
  for (const scheme of ['light', 'dark']) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: scheme });
    await page.goto(url);
    await page.locator('[data-category="today"]').click();
    await page.waitForSelector('[data-today-briefing]');
    await page.waitForTimeout(2500);
    await page.locator('[data-conversation="t-cabin"]').click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${out}/desktop-today-${scheme}.png` });
    await page.close();
  }
  {
    const page = await browser.newPage({ ...devices['iPhone 14'] });
    await page.goto(url);
    await page.locator('[data-category="today"]').click();
    await page.waitForSelector('[data-today-briefing]');
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${out}/phone-today.png` });
    await page.close();
  }
  const phone = await browser.newPage({ ...devices['iPhone 14'] });
  await phone.goto(url);
  await phone.waitForSelector('[data-conversation]');
  await phone.screenshot({ path: `${out}/phone-list.png` });
  await phone.locator('[data-conversation="t-cabin"]').click();
  await phone.waitForTimeout(800);
  await phone.screenshot({ path: `${out}/phone-conversation.png` });
  await phone.getByRole('button', { name: 'Reply', exact: true }).click();
  await phone.waitForTimeout(1200);
  await phone.screenshot({ path: `${out}/phone-reply.png` });
} finally {
  await browser.close();
  vite.kill();
}
console.log(`screenshots in ${out}`);
