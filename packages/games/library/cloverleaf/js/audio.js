// All sound is made here. The music is played by the traffic: every trip strikes a note from the
// chord of the moment, on the beat, and the band fills in as the city grows.
let ac, out, music, sfx, wet, tone, noiseBuf, vol = { music: true, sound: true }, next = 0, step = 0, size = 0, trouble = 0, on = false, queue = [], timer = 0;
const BPM = 84, EIGHTH = 30 / BPM, hz = (m) => 440 * 2 ** ((m - 69) / 12);
// Bass note, then the five tones the traffic may strike.
const CHORDS = [[41, 60, 64, 67, 72, 76], [45, 60, 64, 67, 71, 76], [38, 57, 60, 65, 69, 76], [43, 59, 62, 65, 69, 74], [41, 57, 60, 64, 69, 72], [40, 59, 62, 67, 71, 74], [45, 57, 60, 64, 67, 72], [36, 60, 62, 67, 71, 76]];

export const Sound = {
  start() {
    if (ac) { if (ac.state !== 'running' && !document.hidden) ac.resume().catch(() => {}); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return; try { ac = new A({ latencyHint: 'interactive' }); } catch { return; }
    out = ac.createDynamicsCompressor(); out.threshold.value = -18; out.ratio.value = 3; const loud = ac.createGain(); loud.gain.value = 1.9; out.connect(loud).connect(ac.destination);
    tone = ac.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 12000; music = ac.createGain(); music.connect(tone).connect(out); sfx = ac.createGain(); sfx.connect(out);
    const sr = ac.sampleRate, n = (sr * 2.4) | 0, ir = ac.createBuffer(2, n, sr); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0; for (let i = 0; i < n; i++) { const k = i / n; lp += (Math.random() * 2 - 1 - lp) * (.7 - k * .55); d[i] = lp * (1 - k) ** 3; } }
    const cv = ac.createConvolver(); cv.buffer = ir; wet = ac.createGain(); wet.gain.value = .55; wet.connect(cv).connect(tone);
    noiseBuf = ac.createBuffer(1, sr, sr); const d = noiseBuf.getChannelData(0); for (let i = 0; i < sr; i++) d[i] = Math.random() * 2 - 1;
    this.volumes(vol); next = ac.currentTime + .3; ac.resume().catch(() => {}); timer = setInterval(tick, 80); on = true;
  },
  volumes(v) { vol = { music: v.music, sound: v.sound }; if (!ac) return; music.gain.setTargetAtTime(v.music ? .85 : 0, ac.currentTime, .08); sfx.gain.setTargetAtTime(v.sound ? .9 : 0, ac.currentTime, .05); },
  pause() { if (ac) { ac.suspend().catch(() => {}); } }, resume() { if (ac) { next = 0; ac.resume().catch(() => {}); } },
  // How big the city is (0 to 1), and how close the worst building is to stopping it.
  city(s, t) { size = s; trouble = t; if (ac) tone.frequency.setTargetAtTime(t > .6 ? 2200 : 12000, ac.currentTime, .6); },
  trip(color) { if (ac && queue.length < 3) queue.push(color); },
  step(n) { if (ac) mallet(72 + [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24][Math.min(10, n)], ac.currentTime, .09, sfx, .12, .1); },
  rub() { if (ac) { hiss(ac.currentTime, .09, 1400, .1); mallet(60, ac.currentTime, .06, sfx, .1, .05); } },
  no() { if (ac) { const t = ac.currentTime; thud(98, t, .2); thud(87, t + .09, .2); } },
  put() { if (ac) { const t = ac.currentTime, c = chord(); thud(120, t, .2); [1, 3, 5].forEach((k, i) => mallet(c[k] + 12, t + i * .05, .12, sfx, .5)); } },
  tap() { if (ac) mallet(84, ac.currentTime, .05, sfx, .05, .05); },
  house() { if (ac) { const t = ac.currentTime, c = chord(); mallet(c[2], t, .1, sfx, .3); mallet(c[4], t + .07, .1, sfx, .3); } },
  shop() { if (ac) { const t = ac.currentTime, c = chord(); thud(110, t, .16); [1, 2, 3, 5].forEach((k, i) => mallet(c[k] + 12, t + .04 + i * .075, .11, sfx, .6)); } },
  week() { if (ac) { const t = ac.currentTime, c = chord(); [c[1], c[2] + 12, c[3] + 12, c[5] + 12].forEach((m, i) => bell(m, t + i * .11, .1)); } },
  star() { if (ac) { const t = ac.currentTime; [72, 76, 79, 84, 88].forEach((m, i) => bell(m, t + i * .09, .12)); } },
  alarm() { if (ac) { const t = ac.currentTime; for (const k of [0, .22]) { mallet(63, t + k, .22, sfx, .3); mallet(57, t + k, .2, sfx, .3); } } },
  over() { if (!ac) return; const t = ac.currentTime; [67, 64, 60, 57, 52].forEach((m, i) => bell(m, t + i * .24, .13)); pad([33, 52, 57, 60], t, 5, .07); tone.frequency.setTargetAtTime(700, t, .5); },
};
const chord = () => CHORDS[Math.floor(step / 32) % CHORDS.length];

function env(t, a, d, g, to, send = 0) { const e = ac.createGain(); e.gain.setValueAtTime(.0001, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(.0001, t + a + d); e.connect(to); if (send) { const s = ac.createGain(); s.gain.value = send; e.connect(s).connect(wet); } return e; }
function osc(f, t, dur, to, type = 'sine') { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(t); o.stop(t + dur + .05); return o; }
function pan(to, p) { if (!ac.createStereoPanner) return to; const n = ac.createStereoPanner(); n.pan.value = p; n.connect(to); return n; }
// Wood under felt: the note, its fourth harmonic, and a knock.
function mallet(m, t, g, to = music, send = .4, d = .5, p = 0) { const q = pan(to, p), f = hz(m); osc(f, t, d + .1, env(t, .003, d, g, q, send)); osc(f * 3.98, t, .09, env(t, .001, .07, g * .28, q, send * .5)); osc(f * .5, t, .05, env(t, .001, .04, g * .3, q)); }
function bell(m, t, g) { const f = hz(m); osc(f, t, 1.6, env(t, .004, 1.5, g, sfx, .7)); osc(f * 2.01, t, .9, env(t, .003, .8, g * .3, sfx, .5)); osc(f * 5.4, t, .2, env(t, .001, .16, g * .1, sfx, .3)); }
function thud(f, t, g) { const e = env(t, .003, .14, g, sfx), o = osc(f, t, .16, e); o.frequency.exponentialRampToValueAtTime(f * .55, t + .13); }
function hiss(t, d, f, g, to = sfx, type = 'bandpass') { const s = ac.createBufferSource(), q = ac.createBiquadFilter(); s.buffer = noiseBuf; q.type = type; q.frequency.value = f; q.Q.value = .8; s.connect(q).connect(env(t, .004, d, g, to)); s.start(t, Math.random() * .5, d + .1); }
function pad(notes, t, dur, g) {
  for (const [i, m] of notes.entries()) for (const c of [-4, 5]) { const e = ac.createGain(), f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(320, t); f.frequency.linearRampToValueAtTime(900, t + dur * .5); f.frequency.linearRampToValueAtTime(320, t + dur * 1.2); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g / (i ? 1.6 : 1), t + dur * .35); e.gain.linearRampToValueAtTime(0, t + dur * 1.25); e.connect(pan(music, c * .08)); const w = ac.createGain(); w.gain.value = .5; e.connect(w).connect(wet); f.connect(e); const o = osc(hz(m), t, dur * 1.3, f, i ? 'triangle' : 'sine'); o.detune.value = c; }
}
function tick() {
  if (!on || ac.state !== 'running') return; const now = ac.currentTime; if (next < now - .3) next = now + .1;
  while (next < now + .25) {
    const b = step % 32, c = chord(), t = next + (step & 1 ? EIGHTH * .08 : 0);
    if (b === 0) pad([c[0], c[1] - 12, c[2] - 12, c[3] - 12, c[5] - 12], t, EIGHTH * 32, .034);
    if (size > .12 && (b === 0 || b === 11 || b === 16 || b === 27)) { osc(hz(c[0]), t, .9, env(t, .012, .8, .15, music)); osc(hz(c[0] + 12), t, .3, env(t, .006, .25, .035, music)); }
    if (size > .3 && step % 2 === 1) hiss(t, .035, 7200, .022 + (b % 8 === 7 ? .014 : 0), music, 'highpass');
    if (size > .5 && b % 8 === 4) { hiss(t, .06, 2100, .05, music); }
    if (size > .5 && b % 16 === 0) { const e = env(t, .004, .13, .16, music), o = osc(95, t, .16, e); o.frequency.exponentialRampToValueAtTime(48, t + .1); }
    // The traffic's own notes; when the roads are quiet, a sparse figure keeps the place.
    if (queue.length) { const k = queue.shift(); mallet(c[1 + (k + (step >> 3)) % 5] + (k > 2 ? 12 : 0), t, .1 + (step % 4 ? 0 : .025), music, .55, .75, (k - 2.5) * .22); }
    else if (size < .35 && [0, 6, 12, 20].includes(b)) mallet(c[1 + (b / 2) % 5], t, .045, music, .8, 1.1, b & 4 ? .3 : -.3);
    if (trouble > .02 && step % 4 === 0) mallet(c[0] + 13, t, .05 + trouble * .13, music, .4, .22);
    step++; next += EIGHTH;
  }
}
