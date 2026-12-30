// All sound is made here, as it plays. The score is a slow tide of chords with a kalimba over it
// that grows busier as more kinds of coral take hold.
let ac, out, sfx, music, verb, echo, hiss, clock = 0, step = 0, life = 0, on = { sound: true, music: true };
const SEA = { // root midi, scale, chord roots
  jade: [53, [0, 2, 4, 7, 9], [0, 5, -3, 7]], kelp: [55, [0, 2, 4, 7, 9], [0, -5, 5, 2]], ember: [50, [0, 3, 5, 7, 10], [0, -4, 3, -2]],
  frost: [57, [0, 2, 4, 7, 11], [0, 4, -3, 5]], violet: [49, [0, 2, 3, 7, 10], [0, 3, -4, -2]], whaleroad: [48, [0, 2, 5, 7, 9], [0, -3, 5, -5]],
};
let [root, mode, chords] = SEA.jade;
const hz = (m) => 440 * 2 ** ((m - 69) / 12), rnd = (a, b) => a + Math.random() * (b - a);
const note = (i) => root + 12 + mode[((i % 5) + 5) % 5] + 12 * Math.floor(i / 5);

export function start() {
  if (ac) { if (ac.state !== 'running') ac.resume().catch(() => {}); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  try { ac = new AC({ latencyHint: 'interactive' }); } catch { return; }
  out = ac.createDynamicsCompressor(); out.threshold.value = -16; out.ratio.value = 4; out.connect(ac.destination);
  sfx = ac.createGain(); music = ac.createGain(); sfx.gain.value = on.sound ? 0.85 : 0; music.gain.value = on.music ? 0.4 : 0; sfx.connect(out); music.connect(out);
  const n = ac.sampleRate * 3, ir = ac.createBuffer(2, n, ac.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0; for (let i = 0; i < n; i++) { const k = 0.55 - 0.42 * (i / n); lp += ((Math.random() * 2 - 1) - lp) * k; d[i] = lp * (1 - i / n) ** 2.6; } }
  verb = ac.createConvolver(); verb.buffer = ir; const wet = ac.createGain(); wet.gain.value = 0.8; verb.connect(wet); wet.connect(out);
  echo = ac.createDelay(1); echo.delayTime.value = 0.42; const fb = ac.createGain(), lp = ac.createBiquadFilter(); fb.gain.value = 0.36; lp.type = 'lowpass'; lp.frequency.value = 1500; echo.connect(lp); lp.connect(fb); fb.connect(echo); lp.connect(verb);
  hiss = ac.createBuffer(1, ac.sampleRate * 4, ac.sampleRate); { const d = hiss.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { b = (b + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = b * 3.2; } }
  // the sea: brown noise that swells and falls
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain();
  s.buffer = hiss; s.loop = true; f.type = 'lowpass'; f.frequency.value = 420; g.gain.value = 0.34; l.frequency.value = 0.09; lg.gain.value = 0.14; l.connect(lg); lg.connect(g.gain); s.connect(f); f.connect(g); g.connect(music); s.start(); l.start();
  setInterval(tick, 200); ac.resume().catch(() => {});
}
const ready = () => ac && ac.state === 'running' && on.sound;
function tone(f, t, dur, vol, { type = 'sine', to = sfx, wet = 0.35, at = 0.004, f2 = 0, tail = 0 } = {}) {
  const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur * 0.6);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + at); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(to); if (wet) { const w = ac.createGain(); w.gain.value = wet; g.connect(w); w.connect(verb); } if (tail) { const w = ac.createGain(); w.gain.value = tail; g.connect(w); w.connect(echo); }
  o.start(t); o.stop(t + dur + 0.05);
}
const pluck = (m, t, v, to = sfx, tail = 0.25) => { const f = hz(m); tone(f, t, 1.5, v, { to, wet: 0.4, tail }); tone(f * 3.01, t, 0.32, v * 0.28, { to, wet: 0.2 }); tone(f * 6.2, t, 0.09, v * 0.12, { to, wet: 0.1 }); };
const bubble = (t, f = rnd(320, 820), v = 0.12) => tone(f, t, rnd(0.07, 0.15), v, { f2: f * rnd(1.7, 2.6), wet: 0.25 });
function wash(t, dur, f, f2, v) { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = hiss; s.loop = true; b.type = 'bandpass'; b.Q.value = 0.8; b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(f2, t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + dur * 0.4); g.gain.linearRampToValueAtTime(0, t + dur); s.connect(b); b.connect(g); g.connect(sfx); const w = ac.createGain(); w.gain.value = 0.4; g.connect(w); w.connect(verb); s.start(t, Math.random() * 3); s.stop(t + dur + 0.1); }

let last = 4;
function tick() {
  if (!ac || ac.state !== 'running' || !on.music) return;
  if (clock < ac.currentTime) clock = ac.currentTime + 0.1;
  while (clock < ac.currentTime + 0.5) {
    const c = root + chords[Math.floor(step / 32) % 4];
    if (step % 32 === 0) for (const [iv, v] of [[-12, 0.17], [0, 0.1], [7, 0.085], [mode[1] === 3 || mode[2] === 3 ? 15 : 16, 0.05], [14, 0.035]]) for (const de of [-4, 4]) {
      const o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter(); o.type = 'triangle'; o.frequency.value = hz(c + iv); o.detune.value = de; f.type = 'lowpass'; f.frequency.setValueAtTime(280, clock); f.frequency.linearRampToValueAtTime(900, clock + 6); f.frequency.linearRampToValueAtTime(260, clock + 13);
      g.gain.setValueAtTime(0, clock); g.gain.linearRampToValueAtTime(v, clock + 4); g.gain.setValueAtTime(v, clock + 8); g.gain.linearRampToValueAtTime(0, clock + 14); o.connect(f); f.connect(g); g.connect(music); const w = ac.createGain(); w.gain.value = 0.3; g.connect(w); w.connect(verb); o.start(clock); o.stop(clock + 14.1);
    }
    const p = [0.62, 0.06, 0.3, 0.12, 0.42, 0.06, 0.34, 0.16][step % 8] * (0.35 + 0.65 * life);
    if (Math.random() < p) { last = Math.max(0, Math.min(11, last + Math.round(rnd(-2.6, 2.6)))); pluck(note(last), clock + rnd(0, 0.03), rnd(0.05, 0.12), music, 0.4); if (life > 0.55 && Math.random() < 0.22) pluck(note(last + 2), clock + 0.02, 0.05, music, 0.3); }
    if (Math.random() < 0.012) for (let k = 0; k < 4; k++) bubble(clock + k * rnd(0.05, 0.11), rnd(260, 600), 0.03);
    step++; clock += 0.4;
  }
}

export const set = (k, v) => { on[k] = v; if (ac) (k === 'sound' ? sfx : music).gain.setTargetAtTime(v ? (k === 'sound' ? 0.85 : 0.4) : 0, ac.currentTime, 0.1); };
export const sea = (id) => { [root, mode, chords] = SEA[id] || SEA.jade; };
export const lively = (x) => { life = x; };
export const pause = (p) => { if (ac) (p ? ac.suspend() : ac.resume()).catch(() => {}); };
const play = (f) => (...a) => { if (ready()) f(ac.currentTime, ...a); };
let walk = 0;
export const stir = play((t) => { bubble(t, rnd(300, 420), 0.15); bubble(t + 0.05, rnd(500, 760), 0.09); wash(t, 0.35, 380, 900, 0.16); pluck(note(5 + (walk = (walk + 1 + (Math.random() < 0.3)) % 5)), t, 0.035); });
export const plant = play((t, i, k) => { tone(130 + i * 9, t, 0.16, 0.3, { f2: 260 + i * 16, wet: 0.15 }); pluck(note(i % 10), t + 0.045, 0.14); if (k > 1) pluck(note((i % 10) + 2), t + 0.11, 0.1); for (let j = 0; j < 3; j++) bubble(t + 0.06 + j * 0.045, undefined, 0.05); });
export const nope = play((t) => { tone(190, t, 0.12, 0.16, { type: 'triangle', wet: 0.1 }); tone(150, t + 0.09, 0.17, 0.15, { type: 'triangle', wet: 0.1 }); });
export const twice = play((t) => { [0, 2, 4, 5, 7].forEach((d, k) => pluck(note(d + 3), t + 0.12 + k * 0.075, 0.12)); wash(t + 0.1, 0.9, 700, 3200, 0.12); });
export const fish = play((t) => { [4, 7, 6, 9].forEach((d, k) => pluck(note(d), t + 0.25 + k * 0.12, 0.11, sfx, 0.4)); for (let j = 0; j < 7; j++) bubble(t + 0.2 + j * 0.06, rnd(400, 1100), 0.05); });
export const find = play((t) => { [9, 5, 7, 11].forEach((d, k) => pluck(note(d), t + k * 0.06, 0.1)); });
export const tap = play((t) => { tone(430, t, 0.07, 0.12, { f2: 620, wet: 0.08 }); });
export const guest = play((t) => { for (const [at, a, b, d] of [[0, 210, 330, 1.5], [1.2, 330, 180, 1.9]]) { tone(a, t + at, d, 0.1, { f2: b, at: 0.35, wet: 0.9, tail: 0.3 }); tone(a * 2.01, t + at, d, 0.025, { f2: b * 2, at: 0.4, wet: 0.9 }); } });
export const gift = play((t) => { for (let k = 0; k < 14; k++) pluck(note(3 + (k % 7) + Math.floor(k / 7) * 2), t + k * 0.05, 0.07, sfx, 0.35); wash(t, 1.4, 500, 4200, 0.2); });
export const spawn = play((t) => { [-12, 0, 7, 12, 16, 19].forEach((d, k) => tone(hz(root + d), t + k * 0.55, 8.5 - k * 0.55, 0.1, { type: 'triangle', at: 2.4, wet: 0.7 })); for (let k = 0; k < 46; k++) pluck(note(rnd(2, 13) | 0), t + 1.1 + k * 0.125 + rnd(0, 0.08), 0.02 + 0.045 * (k / 46), sfx, 0.4); wash(t + 0.5, 7, 240, 2600, 0.3); });
export const arrive = play((t) => { [0, 2, 4, 7].forEach((d, k) => pluck(note(d), t + k * 0.22, 0.13, sfx, 0.45)); });
