// Faces for the talking scenes, painted in code: shapes at four times the size, then brought down
// to small pixels and a few shades, to sit beside the world without looking pasted on.
const N = 96, Q = 4;
const rgb = (h) => [h >> 16 & 255, h >> 8 & 255, h & 255], css = (c, a = 1) => `rgba(${c.map((v) => v | 0).join()},${a})`;
const sh = (h, k, t = [40, 20, 70]) => { const c = rgb(h); return css(k < 1 ? c.map((v, i) => v * k + t[i] * (1 - k) * .55) : c.map((v) => v + (255 - v) * (k - 1))); };
const store = new Map();

// spec: skin hair style eye top trim age… ; mood: calm glad angry sad shock shut
export function portrait(s, mood = 'calm', bg = [0x394a7a, 0xd98a6a]) {
  const key = JSON.stringify([s, mood, bg]); if (store.has(key)) return store.get(key);
  const c = document.createElement('canvas'); c.width = c.height = N * Q; const g = c.getContext('2d'); g.scale(Q, Q); g.lineJoin = g.lineCap = 'round';
  const P = (d, fill, line, w = 1.1) => { const p = new Path2D(d); if (fill) { g.fillStyle = fill; g.fill(p); } if (line) { g.strokeStyle = line; g.lineWidth = w; g.stroke(p); } return p; };
  const clip = (d, f) => { g.save(); g.clip(new Path2D(d)); f(); g.restore(); };
  const G = g.createLinearGradient(0, 0, 0, N); G.addColorStop(0, css(rgb(bg[0]))); G.addColorStop(1, css(rgb(bg[1]))); g.fillStyle = G; g.fillRect(0, 0, N, N);
  g.globalAlpha = .16; g.strokeStyle = '#fff'; g.lineWidth = 1.4; g.beginPath(); g.arc(48, 46, 40, 0, 7); g.stroke(); for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; g.beginPath(); g.moveTo(48 + Math.cos(a) * 40, 46 + Math.sin(a) * 40); g.lineTo(48 + Math.cos(a) * (i % 3 ? 37 : 33), 46 + Math.sin(a) * (i % 3 ? 37 : 33)); g.stroke(); } g.globalAlpha = 1;
  if (s.kind) KINDS[s.kind](s, mood, { g, P, clip }); else human(s, mood, { g, P, clip });
  // down to small pixels, few shades, one dark outline
  const o = document.createElement('canvas'); o.width = o.height = N; const k = o.getContext('2d', { willReadFrequently: true }); k.imageSmoothingQuality = 'high'; k.drawImage(c, 0, 0, N, N); const im = k.getImageData(0, 0, N, N), D = im.data, B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4, d = (B[(x & 3) + (y & 3) * 4] / 16 - .5) * 5; for (let j = 0; j < 3; j++) D[i + j] = Math.round((D[i + j] + d) / 11) * 11; }
  k.putImageData(im, 0, 0); const url = o.toDataURL(); store.set(key, url); return url;
}
function human(s, mood, { g, P, clip }) {
  const sk = s.skin, S1 = sh(sk, .82, [150, 40, 60]), S2 = sh(sk, .66, [120, 30, 70]), S0 = sh(sk, 1.12), hr = s.hair, H0 = sh(hr, 1.18), H00 = sh(hr, 1.42), H1 = sh(hr, .72), H2 = sh(hr, .48), L = sh(hr, .3), top = s.top, ink = '#2a1c30', old = s.old, wide = s.wide || 0;
  const line = sh(sk, .42, [90, 20, 40]);
  // behind the head
  if (s.cloak) P('M4 96 C6 74 22 66 34 64 L62 64 C74 66 90 74 92 96Z', sh(s.cloak, 1), ink);
  if (s.style === 'long' || s.style === 'king') P('M22 40 C14 58 16 78 10 96 L86 96 C80 78 82 58 74 40Z', H1, L); if (s.style === 'long') { P('M24 60 C20 74 22 86 18 96 L28 96 C27 82 29 70 29 60Z', css(rgb(hr))); P('M70 60 C76 74 74 86 78 96 L68 96 C69 82 67 70 67 60Z', H2); }
  if (s.style === 'bob') P('M18 36 C14 56 18 68 26 72 L70 72 C78 68 82 56 78 36Z', H1, L);
  if (s.style === 'braid') { P('M28 44 C22 56 24 64 28 68 L68 68 C74 62 74 52 70 44Z', H1, L); for (let i = 0; i < 4; i++) P(`M${70 + i * 1.5} ${62 + i * 9} c7 -2 11 3 8 8 c-3 5 -11 4 -12 0 c-1 -4 1 -7 4 -8Z`, i % 2 ? css(rgb(hr)) : H0, L); }
  if (s.hood) P('M16 50 C10 20 30 4 50 5 C72 6 88 24 80 52 C84 66 86 76 92 96 L4 96 C10 76 12 64 16 50Z', sh(s.hood, .8), ink);
  // neck, shoulders
  P('M39 60 L38 78 L58 78 L57 60Z', S1, line); P('M39 66 C44 72 52 73 57 68 L57 63 L39 62Z', S2);
  P('M8 96 C10 82 22 77 37 74 C42 82 54 82 59 74 C74 77 86 82 88 96Z', css(rgb(top)), ink); clip('M8 96 C10 82 22 77 37 74 C42 82 54 82 59 74 C74 77 86 82 88 96Z', () => { P('M58 74 C74 77 90 84 90 96 L60 96Z', sh(top, .72)); P('M10 96 C12 85 22 80 34 77 L30 81 C20 84 16 90 15 96Z', sh(top, 1.25)); });
  if (s.coat) { P('M6 96 C9 82 20 77 35 74 L42 96Z', css(rgb(s.coat)), ink); P('M90 96 C87 82 76 77 61 74 L55 96Z', sh(s.coat, .74), ink); P('M35 74 L43 96 L39 96 L31 76Z', css(rgb(s.trim || 0xe7c86a))); P('M61 74 L54 96 L58 96 L65 76Z', sh(s.trim || 0xe7c86a, .8)); }
  if (s.apron) P('M30 96 L34 82 C42 87 54 87 62 82 L66 96Z', css(rgb(s.apron)), ink); if (s.collar) P('M36 72 C42 81 54 81 60 72 L62 77 C54 87 42 87 34 77Z', css(rgb(s.collar)), ink);
  if (s.scarf) { P('M28 74 C34 66 62 66 68 74 C72 82 62 88 48 88 C34 88 24 82 28 74Z', css(rgb(s.scarf)), ink); P('M30 76 C40 84 58 84 67 75 C66 72 64 70 61 69 C56 76 40 77 34 70Z', sh(s.scarf, 1.18)); P('M44 88 C54 88 68 85 69 77 C70 84 62 91 48 91Z', sh(s.scarf, .7)); }
  if (s.armor) { P('M4 96 C4 82 14 74 30 75 C32 84 30 90 28 96Z', css(rgb(s.armor)), ink); P('M92 96 C92 82 82 74 66 75 C64 84 66 90 68 96Z', sh(s.armor, .7), ink); P('M8 88 C10 80 18 77 27 78', null, sh(s.armor, 1.5), 1.6); }
  // face
  const jaw = 68 + (s.jaw || 0), F = `M${27 - wide} 38 C${26 - wide} 52 ${31 - wide} 60 40 ${jaw - 3} C45 ${jaw + 1} 51 ${jaw + 1} 56 ${jaw - 3} C${65 + wide} 60 ${70 + wide} 52 ${69 + wide} 38 C68 22 60 16 48 16 C36 16 28 22 27 38Z`;
  if (s.style !== 'long' && !s.hood || s.ears) for (const m of [0, 1]) { g.save(); if (m) { g.translate(96, 0); g.scale(-1, 1); } P(s.ears ? 'M28 44 C20 38 13 32 8 34 C10 44 18 54 29 54Z' : 'M28 42 C22 39 20 45 23 51 C25 55 28 56 30 54Z', m ? S1 : css(rgb(sk)), line); g.restore(); }
  P(F, css(rgb(sk)), line); clip(F, () => { P('M62 14 C68 30 68 50 56 70 L74 70 L76 14Z', S1); P('M26 34 C36 41 62 41 70 32 L70 24 L26 24Z', S1); P(`M38 ${jaw - 1} C44 ${jaw - 4} 52 ${jaw - 4} 57 ${jaw - 1} L52 ${jaw + 3} L42 ${jaw + 3}Z`, S1); g.globalAlpha = .32; P('M30 53 a5 3 0 1 0 10 0 a5 3 0 1 0 -10 0Z', s.old ? S1 : '#e8705c'); P('M57 53 a5 3 0 1 0 10 0 a5 3 0 1 0 -10 0Z', s.old ? S1 : '#e8705c'); g.globalAlpha = 1; if (mood === 'shock' || mood === 'glad') { } });
  // eyes
  const ey = 46, ang = mood === 'angry', sad = mood === 'sad', wideE = mood === 'shock' ? 1.5 : 0, happy = mood === 'glad', shut = mood === 'shut', nar = s.narrow ? 1.4 : 0;
  for (const m of [0, 1]) {
    g.save(); if (m) { g.translate(96, 0); g.scale(-1, 1); } const x = 38;
    if (happy || shut) P(happy ? 'M31.500 47.500 C34 43 41 43 43.500 47.500' : 'M31.500 46 C34 49.500 41 49.500 43.500 46', null, ink, 2);
    else {
      const t = ey - 5 - wideE + nar + (ang ? 1 : 0), E = `M31 ${ey + (sad ? 1.2 : 0)} C32.500 ${t} 41 ${t - .5} 44 ${ey + (ang ? 1.5 : -.5)} C43 ${ey + 5.500 + wideE} 34 ${ey + 5.500 + wideE} 31 ${ey + (sad ? 1.2 : 0)}Z`;
      P(E, s.dark || '#fffaf4'); clip(E, () => { const r = wideE ? 3.2 : 4; g.fillStyle = sh(s.eye, .62); g.beginPath(); g.ellipse(x + (m ? -.6 : .6), ey + .6, r * .92, r * 1.12, 0, 0, 7); g.fill(); g.fillStyle = sh(s.eye, 1.12); g.beginPath(); g.ellipse(x + (m ? -.6 : .6), ey + 2, r * .72, r * .72, 0, 0, 7); g.fill(); g.fillStyle = ink; g.beginPath(); g.ellipse(x + (m ? -.6 : .6), ey + .5, r * .42, r * .55, 0, 0, 7); g.fill(); P(`M30 ${t - 2} L46 ${t - 2} L46 ${t + 2.1} L30 ${t + 2.6}Z`, 'rgba(40,20,50,.35)'); });
      P(`M30.500 ${ey + (sad ? 1.6 : .2)} C32.500 ${t} 41 ${t - .5} 44.500 ${ey + (ang ? 1.8 : -.2)}`, null, ink, s.lash ? 2.5 : 2); if (s.lash) P(`M31.500 ${ey - 1.500} L28.500 ${ey - 3.500}`, null, ink, 1.4);
      g.fillStyle = '#fff'; g.fillRect(x + (m ? .2 : -2.2) , ey - 2, 2, 2); if (old) P(`M32 ${ey + 7.500} C35 ${ey + 9} 39 ${ey + 9} 42 ${ey + 7.500}`, null, S2, .9);
    }
    const by = 37.5 - (mood === 'shock' ? 2.5 : 0) - (happy ? 1 : 0), b0 = ang ? -1.5 : sad ? 2 : .8, b1 = ang ? 3.4 : sad ? -1.6 : -.4; P(`M31 ${by + b0} C35 ${by - 2.200} 40 ${by - 2 + b1 * .5} 44.500 ${by + b1}`, null, old || s.style === 'king' ? H1 : H2, s.brow || 2.1); g.restore();
  }
  // nose, mouth, marks
  P('M47.500 51 C46.500 54.500 46.500 55.500 49.500 56', null, S2, 1.2); if (old) { P('M37 55 C35 59 35 61 36 63 M59 55 C61 59 61 61 60 63 M41 27 C46 26 51 26 56 27', null, S2, 1); }
  const M = { calm: ['M43 61.500 C46 62.500 51 62.500 54 61'], glad: ['M42 60 C45 60.800 52 60.800 55 60 C54 66 43 66 42 60Z', '#7a2434'], angry: ['M43 62.500 C46 60.500 51 60.500 54 62.500'], sad: ['M44 63 C46 61.200 50 61.200 53 63'], shock: ['M45 61 C46 59.500 51 59.500 52 61 C52.500 65.500 44.500 65.500 45 61Z', '#7a2434'], shut: ['M44 62 L53 62'] }[mood] || []; P(M[0], M[1], '#5a2434', 1.5); if (mood === 'glad') P('M43.500 60.500 L53.500 60.500 L53 62 L44 62Z', '#fffaf4');
  if (s.beard) { P(`M27 48 C27 62 34 ${jaw + 8} 48 ${jaw + 10 + (s.beardLen || 0)} C62 ${jaw + 8} 69 62 69 48 C65 56 60 58 55 57 C51 55.500 45 55.500 41 57 C36 58 31 56 27 48Z`, css(rgb(s.beard)), sh(s.beard, .5)); P('M42 61.500 C46 60 50 60 54 61.500 C51 64 45 64 42 61.500Z', '#5a2434'); P(`M52 ${jaw + 8} C62 ${jaw + 4} 68 60 69 50 C70 64 62 ${jaw + 9} 50 ${jaw + 10 + (s.beardLen || 0)}Z`, sh(s.beard, .74)); for (const x of [36, 43, 50]) P(`M${x} 62 C${x} ${jaw + 2} ${x + 2} ${jaw + 5} ${x + 3} ${jaw + 7}`, null, sh(s.beard, .8), 1); } else if (s.stache) P('M39 60 C43 56 47 57 48.500 58.500 C50 57 54 56 58 60 C54 61 50 60.500 48.500 59.800 C47 60.500 43 61 39 60Z', css(rgb(s.stache)), sh(s.stache, .5));
  if (s.freckles) for (const [x, y] of [[33, 52], [36, 53.5], [39, 52], [58, 52], [61, 53.5], [64, 52]]) { g.fillStyle = S2; g.fillRect(x, y, 1, 1); } if (s.scar) P('M60 38 L65 53', null, sh(sk, 1.35), 1.4); if (s.tear) { P('M36 53 C34 58 35 61 36.500 61 C38 61 38.500 58 36 53Z', '#bfe6ff', '#6fa6d8', .8); } if (s.frost) { for (const d of ['M62 30 L66 40 L63 46 L67 56', 'M66 40 L70 42', 'M30 50 L34 58 L32 66']) P(d, null, '#d8f2ff', 1.5); }
  // hair in front
  const F1 = (d) => P(d, css(rgb(hr)), L);
  const st = s.style;
  if (st === 'tousle') { F1('M25 46 C18 36 18 24 24 18 C20 16 18 14 16 14 C22 9 28 9 32 11 C34 5 40 3 43 3 C42 6 44 7 45 8 C52 2 62 4 66 8 C63 9 63 10 63 11 C72 11 78 18 80 24 C77 23 75 24 75 25 C79 34 76 42 70 48 C71 40 69 36 66 32 C65 36 63 38 61 40 C61 35 59 31 56 28 C54 33 51 36 47 38 C48 34 47 31 46 29 C42 34 36 37 31 38 C29 40 27 43 25 46Z'); P('M30 22 C36 13 48 10 58 13 C50 13 40 18 34 26Z', H0); P('M40 14 C45 11 51 11 55 13 C49 13 44 15 40 18Z', H00); P('M75 25 C79 34 76 42 70 48 C71 40 69 36 66 32 C70 30 73 28 75 25Z', H1); P('M46 29 C42 34 36 37 31 38 C36 33 40 29 42 24Z', H1); }
  else if (st === 'braid') { F1('M25 50 C19 30 26 9 49 9 C72 9 78 30 71 50 C71 42 69 36 66 31 C58 33 46 31 39 23 C36 31 31 36 28 39 C26 43 25 46 25 50Z'); P('M30 26 C36 15 50 12 62 17 C50 16 40 20 36 27Z', H0); P('M66 31 C70 36 71 42 71 50 C74 42 75 34 72 26Z', H1); P('M39 23 C46 31 58 33 66 31 C58 29 48 26 43 19Z', H1); }
  else if (st === 'long') { F1('M24 58 C15 34 22 8 48 8 C75 8 81 34 72 58 C71 46 69 38 65 31 C64 35 62 37 60 38 C60 33 58 28 54 24 C50 31 42 36 33 37 C28 42 26 50 24 58Z'); P('M28 28 C33 15 47 11 60 16 C48 15 38 21 34 31Z', H0); P('M36 17 C43 12 51 12 56 14 C48 14 41 17 37 22Z', H00); P('M72 58 C71 46 69 38 65 31 C71 34 75 44 72 58Z', H1); P('M54 24 C50 31 42 36 33 37 C40 33 46 28 48 20Z', H1); }
  else if (st === 'bob') { F1('M22 60 C14 32 24 10 48 10 C73 10 82 32 74 60 C68 58 69 44 66 34 C54 37 40 36 31 33 C28 42 30 56 22 60Z'); P('M29 28 C35 17 50 13 62 18 C50 17 38 22 34 30Z', H0); }
  else if (st === 'bun') { P('M36 9 C36 -1 60 -1 60 9 C60 15 36 15 36 9Z', H0, L); F1('M25 46 C21 26 30 10 48 10 C66 10 75 26 71 46 C69 34 62 27 48 26 C35 27 27 34 25 46Z'); P('M31 25 C36 16 48 13 58 17 C48 17 39 21 35 26Z', H0); }
  else if (st === 'king') { F1('M25 58 C17 32 25 11 48 11 C71 11 79 32 71 58 C70 44 66 32 52 25 L48 28 L44 25 C31 32 27 44 25 58Z'); P('M31 28 C36 18 45 15 48 15 C42 18 37 24 35 31Z', H0); }
  else if (st === 'short') { F1('M26 42 C20 22 32 9 50 10 C68 11 76 24 70 43 C68 34 66 30 62 28 C54 31 42 31 34 27 C30 31 27 36 26 42Z'); P('M33 22 C39 14 50 13 58 16 C49 16 41 20 37 25Z', H0); }
  else if (st === 'bald') { P('M26 44 C22 38 23 32 26 30 C27 36 28 40 28 44Z', css(rgb(hr)), L); P('M70 44 C74 38 73 32 70 30 C69 36 68 40 68 44Z', H1, L); P('M36 20 C40 17 46 16 50 17', null, S0, 2); }
  if (s.crown) { P('M24 27 L22 6 L32 17 L38 3 L44 16 L48 0 L52 16 L58 3 L64 17 L74 6 L72 27 C60 20 36 20 24 27Z', '#cfd8ea', ink); P('M60 21 L64 17 L74 6 L72 27Z', '#8f9ab8'); for (const [x, y] of [[36, 19], [48, 17], [60, 19]]) { g.fillStyle = '#6fd0ff'; g.fillRect(x - 1.5, y - 1, 3, 3); } }
  if (s.hat) { P('M6 30 C20 18 76 18 90 30 C78 36 18 36 6 30Z', css(rgb(s.hat)), ink); P('M28 26 C28 6 68 6 68 26 C58 30 38 30 28 26Z', sh(s.hat, 1.08), ink); P('M28 26 C38 30 58 30 68 26 L68 21 C58 25 38 25 28 21Z', sh(s.hat, .6)); }
  if (s.band) { P('M25 33 C36 25 60 25 71 33 L71 28 C60 20 36 20 25 28Z', css(rgb(s.band)), ink); } if (s.hood) { P('M20 50 C16 24 32 10 49 10 C66 10 80 24 76 50 C72 32 64 22 49 21 C33 22 24 32 20 50Z', css(rgb(s.hood)), ink); P('M24 34 C28 20 38 14 48 14 C39 17 31 24 27 36Z', sh(s.hood, 1.25)); }
  if (s.earring) { g.fillStyle = css(rgb(s.earring)); g.fillRect(24, 56, 3, 4); g.fillRect(69, 56, 3, 4); } if (s.flower) { for (let i = 0; i < 5; i++) { g.fillStyle = css(rgb(s.flower)); g.beginPath(); g.arc(72 + Math.cos(i * 1.257) * 4, 26 + Math.sin(i * 1.257) * 4, 3, 0, 7); g.fill(); } g.fillStyle = '#ffd86a'; g.beginPath(); g.arc(72, 26, 2.4, 0, 7); g.fill(); }
}
const KINDS = {
  gnomon: (s, mood, { g, P, clip }) => {
    const c = 0xcaa876, d = 0x8d6238, ink = '#2a1c24', gl = mood === 'angry' ? '#ff9a4a' : mood === 'sad' ? '#8fc4ff' : '#ffe07a'; P('M2 96 C4 72 16 66 30 64 L66 64 C80 66 92 72 94 96Z', css(rgb(c)), ink); P('M62 64 C80 66 92 72 94 96 L70 96Z', sh(c, .7)); P('M4 88 C6 76 14 70 26 68', null, sh(c, 1.4), 2); P('M10 66 a11 9 0 0 1 20 -2Z', '#6d9450', ink); P('M34 66 L36 78 L60 78 L62 66Z', css(rgb(d)), ink); P('M48 82 m-9 9 a9 9 0 0 1 18 0Z', gl, ink);
    P('M22 26 L26 62 C36 68 60 68 70 62 L74 26Z', css(rgb(c)), ink); P('M58 26 L60 66 L70 62 L74 26Z', sh(c, .72)); P('M16 18 L80 18 L78 29 L18 29Z', sh(c, 1.15), ink); P('M58 18 L80 18 L78 29 L60 29Z', sh(c, .85)); P('M40 18 L40 -2 L66 18Z', css(rgb(d)), ink); P('M40 18 L40 -2 L46 6 L46 18Z', sh(d, 1.4)); P('M27 36 L69 36 L67 51 L29 51Z', '#1d1520', ink);
    for (const x of [38, 58]) { g.fillStyle = gl; if (mood === 'glad') P(`M${x - 5} 46 C${x - 3} 40 ${x + 3} 40 ${x + 5} 46`, null, gl, 3); else if (mood === 'shut') P(`M${x - 5} 44 L${x + 5} 44`, null, gl, 2.4); else { const h = mood === 'shock' ? 10 : 7; g.fillRect(x - 4, 43.5 - h / 2, 8, h); if (mood === 'angry') { P(x < 48 ? `M${x - 6} 38 L${x + 6} 42 L${x + 6} 36 L${x - 6} 36Z` : `M${x + 6} 38 L${x - 6} 42 L${x - 6} 36 L${x + 6} 36Z`, '#1d1520'); } if (mood === 'sad') P(x < 48 ? `M${x + 6} 38 L${x - 6} 42 L${x - 6} 36 L${x + 6} 36Z` : `M${x - 6} 38 L${x + 6} 42 L${x + 6} 36 L${x - 6} 36Z`, '#1d1520'); } g.globalAlpha = .25; g.beginPath(); g.arc(x, 43.5, 11, 0, 7); g.fill(); g.globalAlpha = 1; }
    for (let i = 0; i < 5; i++) P(`M${33 + i * 7.500} 57 L${33 + i * 7.500} 62`, null, sh(d, .7), 1.8); P('M28 31 L30 35 L27 40', null, sh(c, .55), 1.3); P('M64 53 L67 58', null, sh(c, .5), 1.3); for (const x of [25, 70]) { g.fillStyle = sh(d, .8); g.beginPath(); g.arc(x, 23.5, 1.8, 0, 7); g.fill(); }
  },
  still: (s, mood, { g, P }) => {
    P('M0 0 H96 V96 H0Z', 'rgba(10,8,24,.75)'); g.strokeStyle = '#c9a45a'; g.fillStyle = '#e9eef6'; g.beginPath(); g.arc(48, 48, 36, 0, 7); g.fill(); g.lineWidth = 4; g.stroke(); g.fillStyle = 'rgba(80,90,130,.35)'; g.beginPath(); g.arc(48, 48, 34, -.9, 2.2); g.lineTo(60, 60); g.fill(); for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; P(`M${48 + Math.cos(a) * 31} ${48 + Math.sin(a) * 31} L${48 + Math.cos(a) * (i % 3 ? 27 : 23)} ${48 + Math.sin(a) * (i % 3 ? 27 : 23)}`, null, '#1c1828', i % 3 ? 1.6 : 3); }
    P('M30 40 L43 45 L42 49 L32 47Z', '#48c4ff', '#1c1828'); P('M66 40 L53 45 L54 49 L64 47Z', '#48c4ff', '#1c1828'); P('M36 64 C42 60 54 60 60 64', null, '#1c1828', 2.4); P('M48 48 L48 20', null, '#1c1828', 3); P('M48 48 L68 30', null, '#8a2f3c', 2); P('M20 60 L30 66 L28 76 M70 20 L66 28 L72 34', null, '#5a6a9a', 1.5);
  },
  wolf: (s, mood, { g, P }) => { P('M10 96 C14 60 24 40 48 38 C72 40 82 60 86 96Z', '#3c3550', '#15101f'); },
};
export const FACES = {
  kes: { skin: 0xf0c49c, hair: 0xb4532a, style: 'tousle', eye: 0x3f8f6a, top: 0xf0e4c8, coat: 0x2f6f78, trim: 0xd9a84a, scarf: 0xd8483c, freckles: 1 },
  maren: { skin: 0xc98f6a, hair: 0x4a2f63, style: 'braid', eye: 0xd9812c, top: 0x3d5a48, coat: 0x5b4a72, trim: 0xe39a4c, cloak: 0x7a3f5e, ears: 1, lash: 1, narrow: 1, earring: 0xe39a4c },
  ilse: { skin: 0xf6d8c4, hair: 0xdfe6f4, style: 'long', eye: 0x3a7fd0, top: 0xf5f1ea, coat: 0x32508c, trim: 0xe7c86a, collar: 0xe7c86a, lash: 1 },
  gnomon: { kind: 'gnomon' }, still: { kind: 'still' },
  hanne: { skin: 0xd9a784, hair: 0xb9b4b0, style: 'bun', eye: 0x5a7a8c, top: 0x7a4438, apron: 0x8a6a4c, old: 1, earring: 0xc48a45 },
  king: { skin: 0xd8dce6, hair: 0xc9d2e2, style: 'king', eye: 0x5ab4e8, top: 0x23263e, armor: 0x565f82, crown: 1, beard: 0xc9d2e2, old: 1, frost: 1, brow: 2.8 },
  aldric: { skin: 0xe0b28c, hair: 0x5a4a44, style: 'short', eye: 0x4a7f9a, top: 0xe9dcc0, coat: 0x6a3a34, trim: 0xe0b04c, beard: 0x5a4a44, brow: 2.6, wide: 1 },
  tobin: { skin: 0xf2caa2, hair: 0xd9b25a, style: 'short', eye: 0x5a8f4c, top: 0x6a8f4c, freckles: 1 },
  oda: { skin: 0xa8714e, hair: 0x2c2028, style: 'bob', eye: 0x8a5a3a, top: 0xc8803c, band: 0x3f7d8c, lash: 1 },
  bram: { skin: 0xe0ac84, hair: 0x8a4a2c, style: 'bald', eye: 0x5a4a3c, top: 0x4c6a7c, apron: 0xe6d8bb, beard: 0x8a4a2c, wide: 2, jaw: 2 },
  fenn: { skin: 0xc08a68, hair: 0x6a5a8c, style: 'long', eye: 0xd99a3c, top: 0x4a5a48, hood: 0x5a3f58, ears: 1, old: 1, narrow: 1 },
  corin: { skin: 0xc98f6a, hair: 0x5a3f73, style: 'tousle', eye: 0xd9812c, top: 0x3d5a48, coat: 0x4a4a68, trim: 0xe39a4c, ears: 1, scar: 1 },
  sael: { skin: 0x8f5c40, hair: 0x2a1f24, style: 'braid', eye: 0xc89a4a, top: 0xe9dcc0, band: 0xc8503f, scarf: 0xe9a84a, lash: 1, earring: 0xe0b04c },
  osric: { skin: 0xd8a888, hair: 0xe6e2da, style: 'bald', eye: 0x6a7fa8, top: 0x3a4470, collar: 0xd9dfee, beard: 0xe6e2da, beardLen: 8, old: 1 },
  man: { skin: 0xe6b68e, hair: 0x6a4a34, style: 'short', eye: 0x5a6a4a, top: 0x7a6a4c, stache: 0x6a4a34 }, woman: { skin: 0xe8bc96, hair: 0x8a5a34, style: 'bob', eye: 0x5a7a5a, top: 0xa85a5a, lash: 1 }, girl: { skin: 0xf4cfae, hair: 0xc8803c, style: 'bob', eye: 0x4a8fa0, top: 0xe8c45a, freckles: 1, flower: 0xf08aa0, jaw: -2 }, boy: { skin: 0xd99e74, hair: 0x3a2a28, style: 'tousle', eye: 0x6a4a34, top: 0x5a8fa8, jaw: -2 }, farmer: { skin: 0xd9a47a, hair: 0x9a7a4c, style: 'short', eye: 0x5a4a34, top: 0x6a7d4c, hat: 0xd9b45a, beard: 0x9a7a4c }, elder: { skin: 0xd0a080, hair: 0xd8d4cc, style: 'bun', eye: 0x6a6a7a, top: 0x5a5a7c, old: 1 }, dusker: { skin: 0xb8805e, hair: 0x3f2f58, style: 'bob', eye: 0xd9a03c, top: 0x5a4a58, ears: 1, lash: 1 }, trader: { skin: 0x7a4c34, hair: 0x241a20, style: 'short', eye: 0xb98a3c, top: 0xe0a04a, band: 0xf0e4cc, beard: 0x241a20 }, scholar: { skin: 0xe4c0a4, hair: 0x4a4a6a, style: 'long', eye: 0x5a7ac0, top: 0x39487a, collar: 0xe7c86a, lash: 1 },
};
