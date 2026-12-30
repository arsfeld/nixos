// Engines, tyres and the music are all synthesised. Each place has its own eight-bar tune, played
// by a small band: bass, chords, a lead and drums, with the lead held back until the race is on.
const A = window.AudioContext || window.webkitAudioContext, N = (m) => 440 * 2 ** ((m - 69) / 12);
let ac, master, music, sfx, wet, nb, on = false, tune = 0, step = 0, next = 0, heat = 0, vol = { music: .6, sound: .8 }, eng, quiet = false;
// root, scale, tempo, chords (scale degrees), lead in eighths over eight bars, swing, voices
const TUNES = [
  { root: 57, sc: [0, 2, 4, 5, 7, 9, 11], bpm: 126, ch: [[0, 2, 4], [5, 7, 9], [3, 5, 7], [4, 6, 8], [0, 2, 4], [2, 4, 6], [3, 5, 7], [4, 6, 8]], lead: '4.5.7.5.|9.7.5...|7.5.4.2.|4.....2.|4.5.7.9.|b.9.7...|a.9.7.5.|8.6.4...', v: 'pluck', beat: 'surf' },
  { root: 60, sc: [0, 2, 4, 5, 7, 9, 11], bpm: 120, ch: [[0, 2, 4], [4, 6, 8], [5, 7, 9], [3, 5, 7], [0, 2, 4], [4, 6, 8], [3, 5, 7], [4, 6, 8]], lead: '7.4.2.4.|8.6.4.6.|9.7.5.7.|7...5...|7.4.2.4.|8.9.8.6.|7.5.3.5.|6.8.b...', v: 'whistle', beat: 'march' },
  { root: 52, sc: [0, 2, 3, 5, 7, 8, 10], bpm: 132, ch: [[0, 2, 4], [0, 2, 4], [6, 8, 10], [6, 8, 10], [5, 7, 9], [5, 7, 9], [6, 8, 10], [4, 6, 8]], lead: '7.7.9.7.|4...7...|8.8.6.8.|a.......|9.9.7.5.|7...5...|6.8.a.8.|8...4...', v: 'twang', beat: 'train' },
  { root: 62, sc: [0, 2, 4, 7, 9, 12, 14], bpm: 116, ch: [[0, 2, 4], [1, 3, 5], [0, 2, 3], [4, 6, 8], [3, 5, 7], [1, 3, 5], [2, 4, 6], [0, 2, 4]], lead: '5.4.3.4.|2.......|3.2.1.2.|0...2...|5.6.7.6.|5.......|4.3.2.1.|2.......', v: 'koto', beat: 'taiko' },
  { root: 57, sc: [0, 2, 3, 5, 7, 8, 10], bpm: 122, ch: [[0, 2, 4], [5, 7, 9], [2, 4, 6], [6, 8, 10], [0, 2, 4], [5, 7, 9], [3, 5, 7], [4, 6, 8]], lead: 'b.9.7.9.|c.9.7...|b.9.6.9.|a.8.6...|b.9.7.9.|e.c.9...|c.a.7.a.|b.......', v: 'bell', beat: 'four' },
  { root: 55, sc: [0, 2, 3, 5, 7, 9, 10], bpm: 128, ch: [[0, 2, 4, 6], [3, 5, 7, 9], [0, 2, 4, 6], [6, 8, 10, 12], [5, 7, 9, 11], [3, 5, 7, 9], [1, 3, 5, 7], [4, 6, 8, 10]], lead: '7..9..7.|a..9..7.|6..7..4.|........|9..b..9.|c..b..a.|8..7..5.|8.......', v: 'synth', beat: 'four' },
];
const BEATS = { surf: ['x..x..x.x..x..x.', '....x..x....x...', 'x.x.x.x.x.x.x.x.'], march: ['x...x...x...x...', '....x.......x.xx', '..x...x...x...x.'], train: ['x...x...x...x...', '..x...x...x...xx', 'xxxxxxxxxxxxxxxx'], taiko: ['x..x..x...x..x..', '........x.......', '....x..x....x.x.'], four: ['x...x...x...x...', '....x.......x...', '..x...x...x...xx'] };
const deg = (T, d) => T.root + 12 * Math.floor(d / 7) + T.sc[((d % 7) + 7) % 7];

function gain(v, to) { const g = ac.createGain(); g.gain.value = v; g.connect(to); return g; }
function env(t, a, d, g, to, send = 0, pan = 0) { const e = ac.createGain(); e.gain.setValueAtTime(.0001, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(.0001, t + a + d); let o = e; if (pan) { o = ac.createStereoPanner(); o.pan.value = pan; e.connect(o); } o.connect(to); if (send) { const s = gain(send, wet); o.connect(s); } return e; }
function osc(type, f, t, d, to, det = 0) { const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(Math.min(f, 14000), t); o.detune.value = det; o.connect(to); o.start(t); o.stop(t + d + .05); return o; }
function noise(t, d, f0, f1, q, g, to, type = 'bandpass', send = 0, a = .004) { const s = ac.createBufferSource(); s.buffer = nb; s.loop = true; const f = ac.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + d); s.connect(f).connect(env(t, a, d, g, to, send)); s.start(t, Math.random()); s.stop(t + d + a + .1); }
const VOICES = {
  pluck(f, t, d) { const e = env(t, .004, .42, .09, music, .3, .15); osc('sawtooth', f, t, .4, lp(2600, 700, t, .3, e)); osc('triangle', f * 2, t, .2, env(t, .002, .16, .03, music)); },
  whistle(f, t, d) { const e = env(t, .03, d * .9 + .1, .075, music, .5, -.1), o = osc('sine', f * 2, t, d + .3, e); o.frequency.setValueAtTime(f * 1.94, t); o.frequency.linearRampToValueAtTime(f * 2, t + .05); osc('triangle', f, t, d, env(t, .01, .2, .035, music, .2)); },
  twang(f, t) { const e = env(t, .003, .75, .085, music, .55, .2), o = osc('sawtooth', f, t, .8, lp(1900, 500, t, .5, e)); o.frequency.setValueAtTime(f * 1.02, t); o.frequency.exponentialRampToValueAtTime(f, t + .07); },
  koto(f, t) { osc('triangle', f, t, .9, env(t, .002, .8, .11, music, .45, .15)); osc('square', f * 2, t, .1, env(t, .001, .08, .02, music)); },
  bell(f, t) { osc('sine', f, t, 1.2, env(t, .003, 1, .08, music, .6, -.15)); osc('sine', f * 3.01, t, .4, env(t, .002, .3, .022, music, .5)); },
  synth(f, t, d) { const e = env(t, .01, d + .12, .05, music, .5); osc('sawtooth', f, t, d + .1, lp(3000, 900, t, d + .1, e), -8); osc('square', f, t, d + .1, lp(2400, 800, t, d + .1, e), 7); },
};
function lp(f0, f1, t, d, to) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 1.5; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + d); f.connect(to); return f; }

export function build(ctx) {
  ac = ctx; const cp = ac.createDynamicsCompressor(); cp.threshold.value = -14; cp.ratio.value = 4; cp.attack.value = .004; cp.release.value = .18; master = ac.createGain(); master.gain.value = .85; master.connect(cp).connect(ac.destination);
  music = gain(0, master); sfx = gain(0, master); nb = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); { const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const n = ac.sampleRate * 1.5 | 0, ir = ac.createBuffer(2, n, ac.sampleRate); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let l = 0; for (let i = 0; i < n; i++) { const k = i / n; l += (Math.random() * 2 - 1 - l) * (.7 - k * .5); d[i] = l * (1 - k) ** 3; } } const cv = ac.createConvolver(); cv.buffer = ir; wet = ac.createGain(); wet.gain.value = .45; wet.connect(cv).connect(master);
  // the player's engine, the nearest rival's, the wind and the tyres run all the time, turned up and down
  const loop = (type, q) => { const s = ac.createBufferSource(); s.buffer = nb; s.loop = true; const f = ac.createBiquadFilter(); f.type = type; f.Q.value = q; const g = gain(0, sfx); s.connect(f).connect(g); s.start(); return { f, g }; };
  const motor = (to) => { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 2; const g = gain(0, to); f.connect(g); const os = [['sawtooth', 1, .5], ['square', .5, .45], ['sawtooth', 1.5, .16]].map(([t, k, v]) => { const o = ac.createOscillator(); o.type = t; o.frequency.value = 60 * k; o.connect(gain(v, f)); o.start(); return [o, k]; }); return { f, g, os }; };
  const pan = ac.createStereoPanner(); pan.connect(sfx); eng = { me: motor(sfx), them: motor(pan), pan, wind: loop('bandpass', .6), tyre: loop('bandpass', 5), dirt: loop('lowpass', .7) }; on = true; volumes(vol); next = ac.currentTime + .1;
}
function volumes(v) { vol = { ...v }; if (!on) return; music.gain.setTargetAtTime(v.music ** 1.5 * .8 * (quiet ? .35 : 1), ac.currentTime, .08); sfx.gain.setTargetAtTime(v.sound ** 1.5 * .9, ac.currentTime, .05); }
export function tick() {
  if (!on || ac.state !== 'running' && !ac.startRendering) return; if (next < ac.currentTime - .4) next = ac.currentTime + .05;
  while (next < ac.currentTime + .22) { play(next); next += 15 / TUNES[tune].bpm; step++; }
}
export function play(t) {
  const T = TUNES[tune], s16 = 15 / T.bpm, i = step % 16, bar = (step >> 4) % 8, big = step >> 7, ch = T.ch[bar], B = BEATS[T.beat], w = i % 4 === 2 ? t + s16 * .0 : t;
  if (i % 4 === 0 || (i % 4 === 2 && T.beat !== 'march')) { const b = N(deg(T, ch[0]) - (deg(T, ch[0]) > 60 ? 24 : 12) + (i % 8 === 6 ? 7 : i % 8 === 4 && T.beat === 'march' ? 7 : 0) - (T.root > 58 ? 0 : 0)); const e = env(w, .006, s16 * 1.7, .2, music); osc('triangle', b, w, s16 * 2, e); osc('sawtooth', b, w, s16 * 2, lp(520, 160, w, s16 * 2, env(w, .004, s16 * 1.5, .11, music))); }
  if (T.beat === 'four' ? i % 8 === 2 || i % 8 === 6 || i % 16 === 11 : T.beat === 'train' ? i % 4 === 2 : i % 8 === 4 || i % 16 === 14 || (i % 8 === 0 && heat < .5)) ch.forEach((d, q) => { const m = deg(T, d) + (T.root < 56 ? 12 : 0), e = env(w, .008, s16 * 2.2, .032, music, .35, (q - 1) * .35); osc(T.beat === 'four' ? 'sawtooth' : 'square', N(m), w, s16 * 2.4, lp(1500 + heat * 900, 500, w, s16 * 2, e), q * 5 - 5); });
  const L = T.lead.split('|')[bar][i >> 1]; if (i % 2 === 0 && L !== '.' && (heat > .4 || big % 2)) { const f = N(deg(T, parseInt(L, 16)) + (T.root > 58 ? 0 : 12)); VOICES[T.v](f, w, s16 * 2); if (heat > .85 && T.v !== 'whistle') VOICES[T.v](f * 2, w, s16); }
  const v = .55 + heat * .45; if (B[0][i] === 'x') { const o = osc('sine', 150, t, .2, env(t, .002, .17, .42 * v, music)); o.frequency.exponentialRampToValueAtTime(46, t + .1); }
  if (B[1][i] === 'x' && heat > .15) { noise(t, .13, 1900, 1200, .7, .17 * v, music, 'bandpass', .25); osc('triangle', 210, t, .08, env(t, .001, .07, .1 * v, music)); }
  if (B[2][i] === 'x') noise(t, i % 4 === 2 ? .06 : .03, 9000, 7600, .8, .05 * v, music, 'highpass');
}
const fx = (f) => (...a) => { if (on && ac.state === 'running') f(ac.currentTime + .001, ...a); };
let gear = 0;
export const Snd = {
  init() { if (!A) return; if (!ac) { try { build(new A({ latencyHint: 'interactive' })); setInterval(tick, 50); } catch { return; } } if (ac.state !== 'running') ac.resume().catch(() => {}); },
  volumes, pause() { ac?.suspend().catch(() => {}); }, resume() { ac?.resume().catch(() => {}); },
  tune(i) { if (i !== tune) { tune = i; step = 0; } }, heat(v) { heat = v; }, hush(q) { if (quiet !== q) { quiet = q; volumes(vol); } },
  // called every frame: speed 0..1, throttle, slip 0..1, on the verge, in the air; and the nearest rival
  drive(o) {
    if (!on) return; const t = ac.currentTime, set = (p, v, k = .05) => p.setTargetAtTime(v, t, k); if (!o) { for (const e of [eng.me, eng.them, eng.wind, eng.tyre, eng.dirt]) set(e.g.gain, 0, .12); return; }
    const x = o.v * 4.6, g = Math.min(4, Math.floor(x)); if (g > gear || x < gear - .15) gear = g; const r = Math.max(0, x - gear), rpm = 52 + 62 * r + gear * 9 + (o.boost ? 14 : 0) + (o.air ? 22 : 0);
    for (const [q, k] of eng.me.os) set(q.frequency, rpm * k, .03); set(eng.me.f.frequency, 260 + r * 500 + o.v * 500 + (o.gas ? 340 : 0), .05); set(eng.me.g.gain, .075 + (o.gas ? .05 : 0) + (o.boost ? .03 : 0));
    set(eng.wind.f.frequency, 500 + o.v * 1100); set(eng.wind.g.gain, o.v * o.v * .075 + (o.boost ? .05 : 0)); set(eng.tyre.f.frequency, 1050 + o.v * 500); set(eng.tyre.g.gain, o.air ? 0 : o.slip * .07, .04); set(eng.dirt.f.frequency, 420); set(eng.dirt.g.gain, o.dirt ? .22 * Math.min(1, o.v * 2) : 0, .04);
    if (o.near) { for (const [q, k] of eng.them.os) set(q.frequency, (64 + o.near.v * 95) * k * o.near.dop, .04); set(eng.them.f.frequency, 700); set(eng.them.g.gain, .085 * o.near.k); set(eng.pan.pan, o.near.pan); } else set(eng.them.g.gain, 0);
  },
  light: fx((t, go) => { const f = go ? 1046 : 523; osc('square', f, t, go ? .5 : .16, lp(2600, 900, t, .4, env(t, .003, go ? .5 : .14, .11, sfx, .3))); osc('sine', f, t, .4, env(t, .003, go ? .5 : .16, .12, sfx, .3)); }),
  apex: fx((t, n) => { const T = TUNES[tune], d = [0, 2, 4, 5, 7, 9, 11, 12, 14][Math.min(8, n)]; for (const [o, g] of [[1, .11], [2.76, .03]]) osc('sine', N(deg(T, d) + 24) * o / (T.root > 58 ? 2 : 1), t, .6, env(t, .002, .5 / o, g, sfx, .4)); }),
  boost: fx((t) => { noise(t, .9, 500, 4200, .8, .3, sfx, 'bandpass', .4, .03); const o = osc('sawtooth', 90, t, .7, lp(900, 2600, t, .5, env(t, .02, .6, .13, sfx, .2))); o.frequency.exponentialRampToValueAtTime(260, t + .5); }),
  pad: fx((t) => { noise(t, .5, 900, 5000, 1, .2, sfx, 'bandpass', .3); [0, 4, 7].forEach((d, i) => osc('triangle', N(deg(TUNES[tune], d) + 12), t + i * .04, .2, env(t + i * .04, .003, .18, .08, sfx, .3))); }),
  wall: fx((t, k) => { noise(t, .18, 1200, 260, .8, .5 * k + .12, sfx, 'bandpass', .2); const o = osc('triangle', 160, t, .2, env(t, .001, .18, .34 * k + .1, sfx)); o.frequency.exponentialRampToValueAtTime(52, t + .12); }),
  bump: fx((t, k) => { noise(t, .1, 2400, 700, 1.4, .3 * k + .08, sfx); const o = osc('triangle', 240, t, .14, env(t, .001, .12, .25 * k + .08, sfx)); o.frequency.exponentialRampToValueAtTime(90, t + .09); }),
  land: fx((t, k) => { const o = osc('sine', 110, t, .22, env(t, .002, .2, .4 * k, sfx)); o.frequency.exponentialRampToValueAtTime(42, t + .14); noise(t, .16, 700, 240, .6, .26 * k, sfx); }),
  pass: fx((t, pan) => { noise(t, .28, 1500, 420, .9, .2, sfx, 'bandpass', .1, .06); osc('triangle', N(deg(TUNES[tune], 7) + 12), t, .16, env(t, .003, .14, .08, sfx, .3)); }),
  place: fx((t, up) => (up ? [4, 7] : [4, 2]).forEach((d, i) => osc('triangle', N(deg(TUNES[tune], d) + 12), t + i * .07, .2, env(t + i * .07, .003, .17, .1, sfx, .3)))),
  lap: fx((t) => [0, 4, 7, 9].forEach((d, i) => osc('triangle', N(deg(TUNES[tune], d) + 12), t + i * .06, .3, env(t + i * .06, .003, .26, .1, sfx, .4)))),
  out: fx((t) => { osc('square', 196, t, .3, lp(1400, 300, t, .3, env(t, .004, .28, .12, sfx, .3))); osc('square', 147, t + .16, .4, lp(1200, 260, t + .16, .4, env(t + .16, .004, .4, .13, sfx, .3))); }),
  win: fx((t, good) => { noise(t, 2.6, 900, 1300, .5, .16, sfx, 'bandpass', .5, .4); const T = TUNES[tune]; (good ? [0, 2, 4, 7, 9, 11, 14] : [4, 2, 0]).forEach((d, i) => { osc('triangle', N(deg(T, d) + 12), t + i * .1, .6, env(t + i * .1, .004, .55, .13, sfx, .5)); osc('sawtooth', N(deg(T, d)), t + i * .1, .5, lp(1800, 500, t + i * .1, .4, env(t + i * .1, .004, .4, .05, sfx, .4))); }); }),
  star: fx((t, i) => { for (const [o, g] of [[1, .16], [2.76, .05], [5.4, .02]]) osc('sine', N(deg(TUNES[tune], [0, 4, 7][i]) + 24) * o / (TUNES[tune].root > 58 ? 2 : 1), t, .9, env(t, .002, .8 / o, g, sfx, .5)); }),
  ui: fx((t, back) => osc('triangle', N(deg(TUNES[tune], back ? 2 : 4) + 12), t, .09, env(t, .002, .08, .09, sfx, .15))),
};
