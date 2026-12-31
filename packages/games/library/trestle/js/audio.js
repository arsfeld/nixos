// All sound is made here: a plucked guitar and a slow pad for company, timber and steel for the
// work, and an engine, creaks and worse for the test drive.
let ac, out, music, sfx, wet, noise, engine, wind, vol = { music: true, sound: true }, next = 0, bar = 0, mood = 0, timer = 0, creaked = 0; const strings = new Map();
const hz = (m) => 440 * 2 ** ((m - 69) / 12), rnd = Math.random;
// Each place has its own chords and pace: bass note, then the four notes picked over it.
const SONGS = {
  larch: [96, [[43, 59, 62, 67, 71], [40, 59, 62, 67, 71], [48, 60, 64, 67, 74], [50, 57, 62, 66, 74]]], red: [80, [[45, 57, 60, 64, 69], [41, 57, 60, 65, 69], [48, 55, 60, 64, 67], [43, 55, 59, 62, 67]]], fjord: [76, [[38, 57, 62, 66, 69], [47, 59, 62, 66, 71], [43, 59, 62, 67, 74], [45, 57, 61, 64, 69]]],
  cloud: [88, [[41, 57, 60, 64, 72], [43, 59, 62, 67, 71], [40, 59, 62, 67, 76], [45, 57, 60, 64, 72]]], frost: [70, [[40, 59, 64, 67, 71], [48, 60, 64, 67, 72], [43, 59, 62, 67, 71], [42, 57, 62, 66, 69]]], strait: [84, [[46, 58, 62, 65, 69], [41, 57, 60, 65, 72], [43, 58, 62, 65, 70], [39, 58, 63, 67, 70]]],
}; let song = SONGS.larch;

export const Sound = {
  start() {
    if (ac) { if (ac.state !== 'running' && !document.hidden) ac.resume().catch(() => {}); return; } const A = window.AudioContext || window.webkitAudioContext; if (!A) return; try { ac = new A({ latencyHint: 'interactive' }); } catch { return; }
    out = ac.createDynamicsCompressor(); out.threshold.value = -16; out.ratio.value = 3.2; const loud = ac.createGain(); loud.gain.value = 1.5; const soft = ac.createWaveShaper(); soft.curve = Float32Array.from({ length: 2049 }, (_, i) => { const x = (i / 1024 - 1) * 3, a = Math.abs(x); return Math.sign(x) * (a < .6 ? a : .6 + .38 * Math.tanh((a - .6) / .38)); }); const third = ac.createGain(); third.gain.value = 1 / 3; out.connect(loud).connect(third).connect(soft).connect(ac.destination); // loud moments are rounded off, not clipped
    music = ac.createGain(); music.connect(out); sfx = ac.createGain(); sfx.connect(out);
    const sr = ac.sampleRate, n = sr * 2.8 | 0, ir = ac.createBuffer(2, n, sr); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0; for (let i = 0; i < n; i++) { const k = i / n; lp += (rnd() * 2 - 1 - lp) * (.6 - k * .5); d[i] = lp * (1 - k) ** 3.2 * (i < 900 ? i / 900 : 1); } } const cv = ac.createConvolver(); cv.buffer = ir; wet = ac.createGain(); wet.gain.value = .6; wet.connect(cv).connect(out);
    noise = ac.createBuffer(1, sr * 2, sr); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1;
    // Water and wind, always there and never loud.
    wind = loop('bandpass', 420, .5, .035); const w2 = loop('lowpass', 900, .3, .02); const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = .07; lg.gain.value = 160; lfo.connect(lg).connect(wind.f.frequency); lfo.start(); void w2;
    this.volumes(vol); next = ac.currentTime + .4; timer = setInterval(tick, 90); ac.resume().catch(() => {});
  },
  volumes(v) { vol = { music: v.music, sound: v.sound }; if (!ac) return; music.gain.setTargetAtTime(v.music ? .8 : 0, ac.currentTime, .08); sfx.gain.setTargetAtTime(v.sound ? 1 : 0, ac.currentTime, .05); },
  pause() { ac?.suspend().catch(() => {}); }, resume() { if (ac) { next = 0; ac.resume().catch(() => {}); } },
  place(id) { song = SONGS[id] || song; bar = 0; }, mood(m) { mood = m; },
  tap() { ac && knock(900, .05, .02); },
  pick(m) { if (ac) { knock(m === 's' ? 1500 : m === 'c' ? 1100 : 520, .1, .05); } },
  // A piece bolted on: wood knocks, steel rings, cable twangs.
  put(m, n = 0) { if (!ac) return; const t = ac.currentTime, up = 2 ** ((n % 8) * 2 / 12); if (m === 's') { for (const [f, g] of [[620, .1], [1370, .06], [2310, .035], [3650, .02]]) osc(f * (.98 + rnd() * .04), t, .5, env(t, .001, .42, g, sfx, .3)); hiss(t, .03, 4200, .1); } else if (m === 'c') pluck(55 + (n % 5) * 3, t, .5, sfx, .35, .9); else { knock(m === 'd' ? 190 * up ** .3 : 330 * up ** .4, .34, .07); hiss(t, .035, 1500, .16); knock(m === 'd' ? 120 : 210, .3, .09, .075); } },
  off() { if (ac) { const t = ac.currentTime; hiss(t, .09, 900, .16); knock(140, .18, .08, .02); } },
  no() { if (ac) { knock(120, .22, .12); knock(98, .22, .14, .09); } },
  go() { if (ac) { const t = ac.currentTime; horn(t, .12, .1); horn(t + .2, .28, .1); } },
  snap(m, big = 1) { if (!ac) return; const t = ac.currentTime; if (m === 's') { hiss(t, .1, 2800, .5 * big); for (const f of [180, 433, 790, 1490]) osc(f * (.95 + rnd() * .1), t, 1.6, env(t, .001, 1.3, .13 * big, sfx, .6)); } else if (m === 'c') { pluck(38, t, 1, sfx, .6, 1.2); hiss(t, .25, 5200, .25 * big); } else { for (let i = 0; i < 5; i++) hiss(t + i * rnd() * .035, .05 + rnd() * .05, 900 + rnd() * 1900, .55 * big, sfx, 'bandpass'); knock(90, .8 * big, .22); } knock(62, .5 * big, .3); },
  splash(big) { if (!ac) return; const t = ac.currentTime; const g = Math.min(1, big * .4); hiss(t, .9, 700, .5 * g, sfx, 'lowpass'); hiss(t + .03, 1.4, 2600, .2 * g); knock(54, .5 * g, .4); },
  crash(v) { if (!ac) return; const t = ac.currentTime, g = Math.min(1, v * .12); hiss(t, .22, 1200, .5 * g); knock(80, .7 * g, .25); for (const f of [320, 810, 1730]) osc(f * (.9 + rnd() * .2), t, .5, env(t, .001, .35, .06 * g, sfx, .3)); },
  across() { if (ac) { const t = ac.currentTime, c = song[1][0]; pluck(c[4] + 12, t, .5, sfx, .5); pluck(c[3] + 12, t + .09, .4, sfx, .5); } },
  star(i) { if (ac) { const t = ac.currentTime, c = song[1][0]; const m = [c[2], c[3], c[4] + 5][i] + 12; for (const [k, g] of [[0, .16], [12, .07], [19, .03]]) osc(hz(m + k), t, 1.6, env(t, .004, 1.3, g, sfx, .7)); pluck(m, t, .6, sfx, .6); } },
  won() { if (ac) { const t = ac.currentTime, c = song[1][0]; [c[0] + 12, c[1], c[2], c[3], c[4], c[4] + 5].forEach((m, i) => pluck(m, t + i * .07, .6, sfx, .7, 2)); } },
  lost() { if (ac) { const t = ac.currentTime, c = song[1][1]; [c[3], c[2], c[1], c[0] + 12].forEach((m, i) => pluck(m, t + .3 + i * .22, .45, sfx, .7, 2)); } },
  // The engine follows the leading vehicle; `load` (0 to 1) is the hardest-worked piece.
  drive(kind, speed, load) {
    if (!ac) return; const t = ac.currentTime; if (!engine) { const g = ac.createGain(), f = ac.createBiquadFilter(); g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 300; f.connect(g).connect(sfx); const o = [1, 1.5, 2.02].map((k, i) => { const q = ac.createOscillator(), a = ac.createGain(); q.type = i ? 'square' : 'sawtooth'; a.gain.value = [.5, .16, .2][i]; q.connect(a).connect(f); q.start(); return [q, k]; }); engine = { g, f, o }; }
    const base = { pickup: 62, van: 54, bus: 42, lorry: 38, tanker: 36, train: 30 }[kind] || 50, v = Math.min(1.3, Math.abs(speed) / 3); for (const [q, k] of engine.o) q.frequency.setTargetAtTime(base * k * (.7 + v * .6), t, .12); engine.f.frequency.setTargetAtTime(170 + v * 330, t, .1); engine.g.gain.setTargetAtTime(kind ? .085 + v * .035 : 0, t, .15);
    if (load > .5 && t > creaked) { creaked = t + .16 + rnd() * (1.15 - load) * 1.6; const f = 90 + rnd() * 190, g = (load - .4) * .42, e = env(t, .02, .16 + rnd() * .2, g, sfx, .5), b = ac.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f * 4; b.Q.value = 5; b.connect(e); const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * (1.15 + rnd() * .4), t + .3); o.connect(b); o.start(t); o.stop(t + .45); }
  },
  quiet() { if (engine) engine.g.gain.setTargetAtTime(0, ac.currentTime, .12); },
};
function env(t, a, d, g, to, send = 0) { const e = ac.createGain(); e.gain.setValueAtTime(.0001, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(.0001, t + a + d); e.connect(to); if (send) { const s = ac.createGain(); s.gain.value = send; e.connect(s).connect(wet); } return e; }
function osc(f, t, dur, to, type = 'sine') { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(t); o.stop(t + dur + .05); return o; }
function hiss(t, d, f, g, to = sfx, type = 'bandpass') { const s = ac.createBufferSource(), q = ac.createBiquadFilter(); s.buffer = noise; q.type = type; q.frequency.value = f; q.Q.value = .9; s.connect(q).connect(env(t, .002, d, g, to, .15)); s.start(t, rnd() * 1.2, d + .15); }
function knock(f, g, d, wait = 0) { const t = ac.currentTime + wait, e = env(t, .001, d, g, sfx, .12), o = osc(f * 1.6, t, d, e); o.frequency.exponentialRampToValueAtTime(f * .8, t + d * .7); }
function horn(t, d, g) { for (const f of [392, 494]) { const b = ac.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = 1500; const e = ac.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + .02); e.gain.setValueAtTime(g, t + d); e.gain.linearRampToValueAtTime(0, t + d + .05); b.connect(e).connect(sfx); osc(f, t, d + .08, b, 'sawtooth'); } }
function loop(type, f, q, g) { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), e = ac.createGain(); s.buffer = noise; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; e.gain.value = g; s.connect(b).connect(e).connect(sfx); s.start(); return { f: b, g: e }; }
// A plucked string (Karplus and Strong), worked out once for each note.
function pluck(m, t, g, to = music, send = .4, long = 1.6) {
  let b = strings.get(m); if (!b) { const sr = ac.sampleRate, n = sr * 2.6 | 0, p = sr / hz(m) - .38, N = Math.floor(p), fr = p - N; b = ac.createBuffer(1, n, sr); const d = b.getChannelData(0); let lp = 0; for (let i = 0; i < N; i++) { lp += (rnd() * 2 - 1 - lp) * .5; d[i] = lp; } const dc = d.slice(0, N).reduce((a, v) => a + v, 0) / N; for (let i = 0; i < N; i++) d[i] -= dc; const damp = .9965 - Math.max(0, m - 60) * .00005; for (let i = N + 1; i < n; i++) { const a = d[i - N] * (1 - fr) + d[i - N - 1] * fr, c = d[i - N - 1]; d[i] = (a * .62 + c * .38) * damp; } let mx = 0; for (let i = 0; i < n; i++) mx = Math.max(mx, Math.abs(d[i])); for (let i = 0; i < n; i++) d[i] *= .8 / mx; strings.set(m, b); }
  const s = ac.createBufferSource(), e = ac.createGain(), f = ac.createBiquadFilter(), w = ac.createGain(); s.buffer = b; f.type = 'lowpass'; f.frequency.value = 2600; e.gain.setValueAtTime(g * .6, t); e.gain.setTargetAtTime(0, t + long * .6, long * .3); s.connect(f).connect(e).connect(to); w.gain.value = send * (to === music && !vol.music ? 0 : 1); e.connect(w).connect(wet); s.start(t); s.stop(t + long * 2);
}
function pad(notes, t, dur, g) { for (const m of notes) for (const c of [-5, 6]) { const e = ac.createGain(), f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 620; e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + dur * .4); e.gain.linearRampToValueAtTime(0, t + dur * 1.15); f.connect(e).connect(music); const o = osc(hz(m), t, dur * 1.2, f, 'triangle'); o.detune.value = c; } }
const PICK = [[0, 2, 3, 4, 3, 2, 1, 3], [0, 3, 2, 4, 1, 3, 2, 4], [0, 2, 4, 3, 1, 4, 3, 2]];
function tick() {
  if (!ac || ac.state !== 'running') return; const now = ac.currentTime; if (next < now - .5) next = now + .1; const [bpm, chords] = song, e = 30 / bpm;
  while (next < now + .4) {
    const c = chords[Math.floor(bar / 2) % 4], p = PICK[Math.floor(bar / 8) % 3], rest = !mood && Math.floor(bar / 8) % 4 === 3; pad([c[0], c[1], c[3]], next, e * 8, .016 + mood * .008);
    for (let i = 0; i < 8; i++) { if (rest ? i % 4 : rnd() < (mood ? .04 : .16) && i) continue; const t = next + i * e + rnd() * .008; pluck(c[p[i]] + (p[i] === 0 ? 0 : 0), t, (p[i] === 0 ? .34 : .2 + (i === 4 ? .05 : 0)) * (.85 + rnd() * .3), music, .45); if (mood && i % 2 === 0) { const th = env(t, .003, .1, i % 4 ? .035 : .09, music); osc(i % 4 ? 170 : 66, t, .12, th); } }
    if (bar % 4 === 2 && !rest) pluck(c[4] + 12, next + e * 5, .12, music, .8); bar++; next += e * 8;
  }
}
