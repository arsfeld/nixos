// Sound: everything is synthesised. Short wooden and bell sounds for building, the sea underneath,
// and a slow marimba tune that never repeats exactly.
let ac, out, sfx, mus, sea, rev, night = 0, on = { sound: true, music: true };
const hz = (m) => 440 * 2 ** ((m - 69) / 12), R = Math.random;
function start() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  const comp = ac.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; out = ac.createGain(); out.gain.value = 0.85; out.connect(comp).connect(ac.destination);
  sfx = ac.createGain(); mus = ac.createGain(); sea = ac.createGain(); sfx.connect(out); mus.connect(out); sea.connect(out);
  rev = ac.createConvolver(); const L = ac.sampleRate * 1.9, b = ac.createBuffer(2, L, ac.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < L; i++) d[i] = (R() * 2 - 1) * (1 - i / L) ** 3.2; } rev.buffer = b; const w = ac.createGain(); w.gain.value = 0.32; rev.connect(w).connect(out);
  const nb = ac.createBuffer(1, ac.sampleRate * 4, ac.sampleRate), d = nb.getChannelData(0); let v = 0; for (let i = 0; i < d.length; i++) { v = v * 0.97 + (R() * 2 - 1) * 0.12; d[i] = v; }
  for (const [f, r, g] of [[420, 0.09, 0.5], [900, 0.063, 0.22]]) { const s = ac.createBufferSource(); s.buffer = nb; s.loop = true; s.playbackRate.value = 0.8 + r * 3; const fl = ac.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = f; const a = ac.createGain(); a.gain.value = g; const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = r; lg.gain.value = g * 0.6; l.connect(lg).connect(a.gain); l.start(); s.connect(fl).connect(a).connect(sea); s.start(); }
  set(on); tick();
}
function set(o) { on = { ...on, ...o }; if (!ac) return; const t = ac.currentTime; sfx.gain.setTargetAtTime(on.sound ? 1 : 0, t, 0.05); sea.gain.setTargetAtTime(on.sound ? 0.085 : 0, t, 0.4); mus.gain.setTargetAtTime(on.music ? 0.5 : 0, t, 0.3); }
function tone(f, t, len, g, type = 'sine', to = sfx, wet = 0.3, slide = 0) { const o = ac.createOscillator(), a = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(f * slide, t + len); a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(g, t + 0.006); a.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(a); a.connect(to); if (wet) { const w = ac.createGain(); w.gain.value = wet * (to === mus ? (on.music ? 1 : 0) : 1); a.connect(w).connect(rev); } o.start(t); o.stop(t + len + 0.05); }
function noise(t, len, f, q, g, type = 'bandpass', to = f) { const n = Math.floor(ac.sampleRate * len), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (R() * 2 - 1) * (1 - i / n) ** 2; const s = ac.createBufferSource(); s.buffer = b; const fl = ac.createBiquadFilter(); fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f, t); fl.frequency.exponentialRampToValueAtTime(to, t + len); const a = ac.createGain(); a.gain.value = g; s.connect(fl).connect(a).connect(sfx); s.start(t); }
const mar = (m, t, g, to = mus) => { tone(hz(m), t, 1.1, g, 'sine', to, 0.5); tone(hz(m) * 3.98, t, 0.16, g * 0.32, 'sine', to, 0.2); };
const ok = () => ac && on.sound && ac.state === 'running';

// Four slow bars at a time over one chord; the tune walks the pentatonic scale.
const CH = [[53, 57, 60, 64], [50, 57, 60, 65], [58, 62, 65, 69], [48, 55, 60, 64], [57, 60, 64, 67], [46, 58, 62, 65]], PENT = [65, 67, 69, 72, 74, 77, 79, 81]; let nextT = 0, step = 0, chord = 0, pos = 3;
function tick() {
  setTimeout(tick, 220); if (!ac || ac.state !== 'running' || !on.music) { nextT = 0; return; } if (nextT < ac.currentTime) nextT = ac.currentTime + 0.15;
  while (nextT < ac.currentTime + 0.6) { const beat = night > 0.5 ? 0.42 : 0.31, s = step % 16; if (s === 0) { chord = (chord + 1 + ((R() * 2) | 0)) % CH.length; const c = CH[chord]; for (const [k, m] of c.entries()) { tone(hz(m), nextT + k * 0.02, beat * 15, 0.028, 'triangle', mus, 0.6); } }
    const c = CH[chord]; if (s % 4 === 0) mar(c[0] + (s === 8 ? 7 : 0), nextT, 0.12); if (s % 2 === 1 && R() < (night > 0.5 ? 0.25 : 0.55)) mar(c[1 + ((R() * 3) | 0)] + 12, nextT, 0.045);
    if (R() < (s % 4 === 2 ? 0.6 : 0.2) * (((step / 64) | 0) % 3 === 2 ? 0.15 : 1)) { pos = Math.max(0, Math.min(PENT.length - 1, pos + [-2, -1, -1, 1, 1, 2][(R() * 6) | 0])); mar(PENT[pos], nextT, 0.085); } nextT += beat; step++; }
  if (on.sound && night < 0.4 && R() < 0.012) gull(); if (on.sound && night > 0.7 && R() < 0.07) for (let k = 0; k < 4; k++) tone(4300 + R() * 60, ac.currentTime + k * 0.06, 0.035, 0.008, 'sine', sfx, 0.4);
}
function gull() { const t = ac.currentTime, n = 2 + ((R() * 3) | 0), f = 1150 + R() * 250; for (let k = 0; k < n; k++) tone(f, t + k * 0.26, 0.2, 0.011, 'sawtooth', sfx, 0.9, 0.72); }
export const Sound = {
  start, set, mood(n) { night = n; },
  sleep(h) { if (ac) h ? ac.suspend() : ac.resume(); },
  tap() { if (ok()) { const t = ac.currentTime; tone(620, t, 0.06, 0.09, 'sine', sfx, 0.05); tone(930, t + 0.015, 0.05, 0.04, 'sine', sfx, 0.05); } },
  tick(k = 0) { if (ok()) tone(hz(PENT[k % 8] + 12), ac.currentTime, 0.07, 0.035, 'triangle', sfx, 0.1); },
  place(size = 1) { if (!ok()) return; const t = ac.currentTime; tone(170 / size ** 0.5, t, 0.2, 0.34, 'sine', sfx, 0.12, 0.5); noise(t, 0.09, 900 / size, 1.2, 0.3); noise(t + 0.05, 0.16, 3200, 0.8, 0.05); mar(72 + [0, 4, 7][(R() * 3) | 0], t + 0.07, 0.08, sfx); },
  road(n = 1) { if (!ok()) return; const t = ac.currentTime; for (let k = 0; k < Math.min(7, n); k++) { noise(t + k * 0.035, 0.05, 1500 + k * 90, 3, 0.2); tone(230 + k * 14, t + k * 0.035, 0.05, 0.09, 'triangle', sfx, 0.05); } },
  bad() { if (ok()) { const t = ac.currentTime; tone(196, t, 0.1, 0.12, 'triangle', sfx, 0.1); tone(165, t + 0.09, 0.14, 0.12, 'triangle', sfx, 0.1); } },
  raze() { if (ok()) { const t = ac.currentTime; noise(t, 0.4, 700, 0.7, 0.32, 'lowpass', 160); tone(110, t, 0.25, 0.22, 'sine', sfx, 0.1, 0.5); } },
  undo() { if (ok()) { const t = ac.currentTime; tone(520, t, 0.12, 0.08, 'sine', sfx, 0.1, 0.6); } },
  grow(l = 1) { if (ok()) { const t = ac.currentTime; [0, 4, 7].forEach((d, k) => mar(67 + l * 2 + d, t + k * 0.06, 0.055, sfx)); } },
  coin() { if (ok()) { const t = ac.currentTime; tone(1318, t, 0.09, 0.05, 'square', sfx, 0.2); tone(1760, t + 0.06, 0.26, 0.045, 'square', sfx, 0.3); } },
  tier() { if (ok()) { const t = ac.currentTime; [60, 64, 67, 72, 76].forEach((m, k) => mar(m + 5, t + k * 0.08, 0.13, sfx)); [65, 69, 72].forEach((m) => tone(hz(m), t + 0.42, 1.5, 0.06, 'triangle', sfx, 0.6)); } },
  star() { if (ok()) { const t = ac.currentTime; [65, 69, 72, 77, 81, 84, 89].forEach((m, k) => { mar(m, t + k * 0.095, 0.14, sfx); tone(hz(m + 12), t + k * 0.095, 0.5, 0.02, 'triangle', sfx, 0.7); }); [53, 60, 65, 69, 72].forEach((m) => tone(hz(m), t + 0.72, 3, 0.07, 'triangle', sfx, 0.7)); } },
  boom() { if (ok()) { const t = ac.currentTime + R() * 0.05; noise(t, 0.7, 420, 0.5, 0.2, 'lowpass', 90); noise(t + 0.12, 0.6, 5200, 0.8, 0.035); } },
  alarm() { if (ok()) { const t = ac.currentTime; for (let k = 0; k < 4; k++) tone(k % 2 ? 660 : 880, t + k * 0.13, 0.12, 0.1, 'triangle', sfx, 0.2); } },
  splash() { if (ok()) { const t = ac.currentTime; noise(t, 0.28, 2400, 0.7, 0.24, 'bandpass', 700); } },
  horn() { if (ok()) { const t = ac.currentTime; for (const f of [116, 146]) { tone(f, t, 1.3, 0.05, 'sawtooth', sfx, 0.7); } } },
};
