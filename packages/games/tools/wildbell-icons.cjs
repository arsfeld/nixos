// Draws Wildbell's songbook pictures, library/wildbell/img/kith.webp: 15 across, 128 px each, in
// songbook order. Run it after changing how a kith looks (js/looks.js) or adding one:
//   node tools/wildbell-icons.cjs          (needs Playwright's Chromium; about a minute)
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../library/wildbell'), out = path.join(root, 'img/kith.webp');
const PAGE = `<canvas id="c"></canvas><script type="module">
import { THREE, U, noiseTex } from './js/look.js'; import { build } from './js/looks.js'; import { meshOf } from './js/kithmesh.js'; import { SPECIES } from './js/data.js';
@@
</script>`;
const BODY = String.raw`
const S = 256, out = document.createElement('canvas'); out.width = 15 * 128; out.height = 10 * 128; const X = out.getContext('2d'); X.imageSmoothingQuality = 'high'; const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setSize(S, S); r.setClearColor(0, 0); U.uNoise.value = noiseTex(); U.uCloud.value = 0; U.uFogD.value.z = 0; const sun = new THREE.DirectionalLight(); sun.position.set(2, 4, 2.5); U.uSun.value.copy(sun.position).normalize();
const q = new URLSearchParams(location.search), a = +q.get('a'), b = +q.get('b');
for (const s of SPECIES.slice(a, b)) { const d = build(s.id), sc = new THREE.Scene(); sc.add(sun, sun.target); const k = meshOf(d); sc.add(k.group); k.test('idle', .4); const h = d.hi[1] - Math.min(0, d.lo[1]), big = Math.max(h, (d.hi[0] - d.lo[0]) * .96, (d.hi[2] - d.lo[2]) * .8), cam = new THREE.PerspectiveCamera(22, 1, .1, 50), D = big * 2.95 + .2, yaw = .5; cam.position.set(Math.sin(yaw) * D, h * .5 + D * .16, Math.cos(yaw) * D); cam.lookAt(0, (Math.min(0, d.lo[1]) + d.hi[1]) / 2, 0); U.uEye.value.copy(cam.position); k.group.updateMatrixWorld(true); cam.fov = 44; cam.updateProjectionMatrix(); r.render(sc, cam); { const t = document.createElement('canvas'); t.width = t.height = S; const c = t.getContext('2d', { willReadFrequently: true }); c.drawImage(r.domElement, 0, 0); const D = c.getImageData(0, 0, S, S).data; let x0 = S, x1 = 0, y0 = S, y1 = 0; for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (D[(y * S + x) * 4 + 3] > 20) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } const w = Math.max(x1 - x0, y1 - y0) * 1.04 + 2; cam.setViewOffset(S, S, (x0 + x1) / 2 - w / 2, (y0 + y1) / 2 - w / 2, w, w); r.render(sc, cam); } const n = s.n - 1; X.drawImage(r.domElement, (n % 15) * 128 + 2, Math.floor(n / 15) * 128 + 2, 124, 124); k.body.geometry.dispose(); }
window.OUT = out.toDataURL('image/png'); window.DONE = 1;
`;
(async () => {
  const types = { '.js': 'text/javascript', '.css': 'text/css' };
  const s = http.createServer((q, r) => {
    const u = q.url.split('?')[0]; if (u === '/') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end(PAGE.replace('@@', () => BODY)); }
    const p = path.join(root, u); if (!fs.existsSync(p)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); r.end(fs.readFileSync(p));
  }).listen(0);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const parts = await Promise.all([[0, 38], [38, 76], [76, 114], [114, 150]].map(async ([from, to]) => {
    const p = await b.newPage(); p.on('pageerror', (e) => console.log(e.message));
    await p.goto(`http://localhost:${s.address().port}/?a=${from}&b=${to}`); await p.waitForFunction('window.DONE', null, { timeout: 180000 }); return p.evaluate('OUT');
  }));
  const p = await b.newPage(), u = await p.evaluate(async (L) => {
    const c = document.createElement('canvas'); c.width = 1920; c.height = 1280; const x = c.getContext('2d');
    for (const l of L) { const i = new Image(); i.src = l; await i.decode(); x.drawImage(i, 0, 0); }
    return c.toDataURL('image/webp', 0.86);
  }, parts);
  fs.writeFileSync(out, Buffer.from(u.split(',')[1], 'base64')); console.log(`${out}: ${fs.statSync(out).size} bytes`);
  await b.close(); s.close();
})();
