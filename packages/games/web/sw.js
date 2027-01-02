// Makes the games installable and playable offline. The network always goes first, so a deploy
// shows on the next visit; the cache answers only when galactica cannot.
const CACHE = 'games-1';
const SHELL = ['/', '/games.js', '/sync.js', '/pace.js', '/manifest.webmanifest', '/icons/icon.svg',
  '/fonts/titan-one.woff2', '/wishfall/fonts/fraunces.woff2', '/wishfall/fonts/figtree.woff2', '/tidebloom/fonts/kavoon.woff2', '/catchwork/fonts/marcellus.woff2', '/sunholm/fonts/shrikhand.woff2', '/tilewright/fonts/bungee.woff2', '/cloverleaf/fonts/overpass.woff2', '/westbound/fonts/dela.woff2', '/trestle/fonts/national-park.woff2', '/branchline/fonts/hammersmith-one.woff2', '/stillhour/fonts/grenze.woff2', '/wildbell/fonts/caprasimo.woff2', '/pokebell/fonts/caprasimo.woff2', '/moonhare/fonts/bagel.woff2', '/rillwork/fonts/fell.woff2',
  ...['rillwork', 'huefall', 'wishfall', 'tidebloom', 'catchwork', 'sunholm', 'hairpin', 'westbound', 'tilewright', 'cloverleaf', 'trestle', 'branchline', 'stillhour', 'wildbell', 'pokebell', 'moonhare', 'unicorn', 'nds', 'gen1recomp', 'emerald'].flatMap((g) => [`/art/${g}-wide.webp`, `/art/${g}-icon.webp`])];
const FONTS = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)));
});
self.addEventListener('activate', (e) => e.waitUntil(clients.claim()));

self.addEventListener('fetch', (e) => {
  const { request } = e, url = new URL(request.url);
  if (request.method !== 'GET' || /^\/(api|login|logout)\b/.test(url.pathname) || /^\/nds\/roms\//.test(url.pathname)) return;
  if (url.origin !== location.origin) {
    if (FONTS.includes(url.origin)) e.respondWith(font(request));
    return;
  }
  e.respondWith(fresh(e, request));
});

async function fresh(e, request) {
  const cache = await caches.open(CACHE);
  const saved = () => cache.match(request, { ignoreSearch: true, ignoreVary: true });
  try {
    const r = await fetch(request);
    if (r.ok && !r.redirected) e.waitUntil(cache.put(request, r.clone()));
    else if (r.status >= 500) return (await saved()) || r;
    return r;
  } catch (err) {
    const hit = await saved();
    if (hit) return hit;
    throw err;
  }
}

async function font(request) {
  const cache = await caches.open(CACHE), hit = await cache.match(request);
  if (hit) return hit;
  const r = await fetch(request);
  if (r.ok || r.type === 'opaque') cache.put(request, r.clone());
  return r;
}
