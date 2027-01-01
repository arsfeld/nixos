// All sound is made here: a small band that keeps time like wheels over rail joints, and the
// railway itself. What is near the middle of the view is heard; the rest is not.
let ac, out, music, sfx, wet, noise, vol = { music: true, sound: true }, next = 0, beat = 0, air = null, last = {}, song;
const hz = (m) => 440 * 2 ** ((m - 69) / 12), rnd = Math.random;
// pace, and four bars of chords: a bass note, then the notes the piano may use
const SONGS = {
  vale: [100, [[43, 59, 62, 66, 69], [40, 59, 62, 64, 67], [45, 57, 60, 64, 67], [38, 57, 60, 62, 66]]], coast: [96, [[41, 57, 60, 64, 67], [46, 57, 60, 62, 65], [43, 58, 62, 65, 69], [36, 58, 62, 64, 67]]],
  autumn: [88, [[45, 55, 60, 64, 67], [38, 57, 60, 65, 69], [43, 55, 59, 65, 69], [36, 55, 59, 64, 67]]], mesa: [92, [[40, 55, 59, 64, 66], [45, 55, 60, 64, 67], [36, 55, 59, 64, 67], [47, 57, 60, 63, 66]]],
  snow: [80, [[39, 58, 62, 65, 67], [36, 58, 60, 63, 67], [44, 58, 60, 63, 67], [46, 56, 60, 62, 65]]], lakes: [108, [[36, 59, 62, 64, 67], [45, 59, 60, 64, 67], [38, 57, 60, 65, 69], [43, 57, 59, 65, 69]]],
}; song = SONGS.vale;

function env(t, a, d, g, to, send = 0) { const e = ac.createGain(); e.gain.setValueAtTime(.0001, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(.0001, t + a + d); e.connect(to); if (send) { const s = ac.createGain(); s.gain.value = send; e.connect(s).connect(wet); } return e; }
function osc(f, t, dur, to, type = 'sine') { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(t); o.stop(t + dur + .05); return o; }
function hiss(t, d, f, g, to = sfx, type = 'bandpass', q = .9, a = .002) { const s = ac.createBufferSource(), b = ac.createBiquadFilter(); s.buffer = noise; b.type = type; b.frequency.value = f; b.Q.value = q; s.connect(b).connect(env(t, a, d, g, to)); s.start(t, rnd() * 1.2, d + a + .1); }
function knock(f, g, d, wait = 0) { const t = ac.currentTime + wait, e = env(t, .001, d, g, sfx, .12), o = osc(f * 1.6, t, d, e); o.frequency.exponentialRampToValueAtTime(f * .8, t + d * .7); }
function keys(m, t, g, d = 1.1) { const f = hz(m), e = env(t, .004, d, g, music, .25); osc(f, t, d, e); const h = env(t, .002, d * .35, g * .32, music); osc(f * 4.01, t, d * .4, h); const p = env(t, .003, d * .6, g * .22, music); osc(f * 2, t, d * .6, p); }
function bass(m, t, g, d = .5) { const e = ac.createBiquadFilter(); e.type = 'lowpass'; e.frequency.value = 520; e.connect(env(t, .006, d, g, music)); osc(hz(m), t, d, e, 'triangle'); hiss(t, .02, 900, g * .12, music); }
const metal = (t, f, g, d = .35) => { for (const [k, q] of [[1, 1], [2.32, .6], [3.9, .35], [5.6, .2]]) osc(f * k * (.985 + rnd() * .03), t, d, env(t, .001, d, g * q, sfx, .25)); };
function tick() {
  if (!ac || ac.state !== 'running') return; const now = ac.currentTime; if (next < now - .5) next = now + .1; const [bpm, bars] = song, E = 30 / bpm;
  while (next < now + .35) {
    const b = beat % 8, bar = Math.floor(beat / 8), c = bars[bar % 4], part = Math.floor(bar / 8) % 4, t = next + (b % 2 ? E * .14 : 0), full = part !== 3;
    // clickety-clack: two quick strokes and two after them
    if (full) { if (b % 4 === 0 || b % 4 === 1) hiss(t, .045, 5200, b % 4 ? .018 : .03, music, 'highpass'); if (b % 4 === 2) hiss(t, .11, 2600, .024, music, 'bandpass', .6); }
    if (b === 0) bass(c[0], t, .2, .7); if (b === 4) bass(c[0] + (bar % 2 ? 7 : 12), t, .13, .45); if (b === 7 && full && rnd() < .5) bass(bars[(bar + 1) % 4][0] - 1, t, .1, .25);
    if (b === 0 || (b === 3 && full) || (b === 6 && bar % 2)) { for (const i of [1, 2, 3]) keys(c[i], t + i * .012, b ? .028 : .038, b ? .5 : 1.6); }
    if (part === 1 || part === 2) { const seed = (bar % 8) * 8 + b, hit = [1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0][(seed * 7 + part * 3) % 16]; if (hit && rnd() < .8) keys(c[1 + ((seed * 5 + bar) % 4)] + 12, t, .05, 1.3); } else if (part === 3 && b === 2 && bar % 2 === 0) keys(c[4] + 12, t, .045, 2.2);
    beat++; next += E;
  }
}
export const Sound = {
  start() {
    if (ac) { if (ac.state !== 'running' && !document.hidden) ac.resume().catch(() => {}); return; } const A = window.AudioContext || window.webkitAudioContext; if (!A) return; try { ac = new A({ latencyHint: 'interactive' }); } catch { return; }
    out = ac.createDynamicsCompressor(); out.threshold.value = -16; out.ratio.value = 3; out.connect(ac.destination); music = ac.createGain(); music.connect(out); sfx = ac.createGain(); sfx.connect(out); const sr = ac.sampleRate;
    const n = sr * 1.8 | 0, ir = ac.createBuffer(2, n, sr); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0; for (let i = 0; i < n; i++) { lp += (rnd() * 2 - 1 - lp) * .5; d[i] = lp * (1 - i / n) ** 3; } } const v = ac.createConvolver(), g = ac.createGain(); v.buffer = ir; g.gain.value = .5; v.connect(g).connect(out); wet = v;
    noise = ac.createBuffer(1, sr * 2, sr); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1;
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(); air = ac.createGain(); s.buffer = noise; s.loop = true; f.type = 'lowpass'; f.frequency.value = 480; air.gain.value = .012; s.connect(f).connect(air).connect(sfx); s.start();
    this.volumes(vol); next = ac.currentTime + .3; setInterval(tick, 90); ac.resume().catch(() => {});
  },
  volumes(v) { vol = { music: v.music, sound: v.sound }; if (!ac) return; music.gain.setTargetAtTime(v.music ? .95 : 0, ac.currentTime, .08); sfx.gain.setTargetAtTime(v.sound ? 1 : 0, ac.currentTime, .05); },
  pause() { ac?.suspend().catch(() => {}); }, resume() { if (ac) { next = 0; ac.resume().catch(() => {}); } }, place(id) { song = SONGS[id] || song; beat = 0; },
  once(k, gap) { const t = ac ? ac.currentTime : 0; if (!ac || t < (last[k] || 0) + gap) return false; last[k] = t; return true; },
  tick() { if (ac && this.once('tick', .03)) knock(620, .025, .02); },
  tap() { if (ac) knock(880, .05, .03); }, no() { if (ac) { knock(150, .18, .1); knock(118, .18, .12, .09); } },
  pick() { if (ac) { const t = ac.currentTime; metal(t, 900, .05, .18); } }, snap() { if (ac) { const t = ac.currentTime; metal(t, 620, .09, .3); knock(300, .1, .05); } },
  build(n = 12) { if (!ac) return; const t = ac.currentTime; for (let i = 0; i < Math.min(9, 3 + n / 5); i++) { metal(t + i * .1, 1150 + (i % 2) * 260, .06, .16); hiss(t + i * .1, .03, 2400, .09); } this.whistle(1, .95); },
  // A steam whistle is a chord with breath in it; a diesel has a pair of horns.
  whistle(g = 1, wait = 0, diesel = false) { if (!ac || (!wait && !this.once('whistle', 2.5))) return; const t = ac.currentTime + wait; for (const [a, d] of diesel ? [[0, .5], [.55, .5]] : [[0, .22], [.34, .7]]) { for (const f of diesel ? [311, 370] : [554, 698, 831]) { const e = ac.createGain(), b = ac.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = diesel ? 1400 : 2400; e.gain.setValueAtTime(0, t + a); e.gain.linearRampToValueAtTime(.022 * g, t + a + .05); e.gain.setValueAtTime(.022 * g, t + a + d - .08); e.gain.linearRampToValueAtTime(0, t + a + d + .1); b.connect(e).connect(sfx); const s = ac.createGain(); s.gain.value = .9; e.connect(s).connect(wet); const o = osc(f, t + a, d + .1, b, diesel ? 'sawtooth' : 'triangle'); o.frequency.setValueAtTime(f * .96, t + a); o.frequency.linearRampToValueAtTime(f, t + a + .08); } if (!diesel) hiss(t + a, d, 2500, .012 * g, sfx, 'bandpass', 1.5, .03); } },
  chuff(g, v, diesel) { if (!ac) return; const t = ac.currentTime; if (diesel) hiss(t, .09, 190, .1 * g, sfx, 'lowpass'); else { hiss(t, .1, 620 + v * 90, .11 * g, sfx, 'bandpass', .7); hiss(t, .05, 2600, .02 * g); } },
  paid(n) { if (ac && this.once('paid', .22)) { const t = ac.currentTime, c = song[1][Math.floor(beat / 8) % 4], m = c[1 + (rnd() * 4 | 0)] + 24; osc(hz(m), t, .5, env(t, .002, .4, .035 + Math.min(.03, n / 4e5), sfx, .5)); osc(hz(m + 12), t + .05, .4, env(t + .05, .002, .3, .02, sfx, .5)); } },
  year() { if (ac) { const t = ac.currentTime, c = song[1][0]; for (const [i, k] of [[0, 1], [1, 2], [2, 4]]) keysfx(c[k] + 12, t + i * .1, .08); } },
  star() { if (ac) { const t = ac.currentTime, c = song[1][0]; [1, 2, 3, 4].forEach((k, i) => keysfx(c[k] + 12, t + i * .09, .12)); keysfx(c[1] + 24, t + .42, .16); this.whistle(1.2, .7); } },
  good() { if (ac) { const t = ac.currentTime, c = song[1][0]; keysfx(c[2] + 12, t, .1); keysfx(c[4] + 12, t + .09, .1); } },
};
const keysfx = (m, t, g) => { osc(hz(m), t, 1, env(t, .003, .8, g, sfx, .6)); osc(hz(m) * 2, t, .7, env(t, .003, .5, g * .35, sfx, .5)); };
