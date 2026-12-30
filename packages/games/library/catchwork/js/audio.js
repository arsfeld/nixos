/* Everything you hear is made here: a slow country tune on a felt piano and a music box, the small
   sounds of earth and leaves, and windmills. */
(() => {
  let ac, out, music, sfx, wet, noiseBuf, playing = false, vol = { music: .6, sfx: .9 }, mood = 0, next = 0, step = 0, bar = 0, purrs = 0;
  const N = (m) => 440 * 2 ** ((m - 69) / 12);
  // One key and pace for each place. Chords are scale degrees; tunes are in eighths, null rests.
  const MAJ = [0, 2, 4, 5, 7, 9, 11], DOR = [0, 2, 3, 5, 7, 9, 10], LYD = [0, 2, 4, 6, 7, 9, 11];
  const TUNES = [
    { root: 65, sc: MAJ, bpm: 66, ch: [[0, 4, 9], [5, 9, 11], [3, 7, 9], [4, 8, 13], [0, 4, 9], [2, 6, 11], [3, 7, 12], [4, 8, 10]], mel: [[9, , , 8, , 7], [9, , , , , ,], [7, , , 9, , 11], [10, , , , , ,], [11, , , 9, , 7], [8, , , 6, , ,], [7, , 5, 4, , ,], [6, , , , , ,]] },
    { root: 60, sc: LYD, bpm: 74, ch: [[0, 4, 9], [1, 5, 10], [0, 4, 8], [4, 8, 11], [5, 9, 12], [1, 5, 8], [3, 7, 10], [4, 8, 9]], mel: [[7, , 9, 11, , ,], [10, , , 8, , ,], [9, , 7, 4, , ,], [6, , , , , ,], [7, , 9, 12, , ,], [10, , 8, 5, , ,], [7, , , 6, , 5], [4, , , , , ,]] },
    { root: 62, sc: MAJ, bpm: 70, ch: [[0, 4, 7], [3, 7, 9], [5, 9, 11], [4, 8, 10], [1, 5, 10], [4, 8, 13], [0, 4, 9], [0, 4, 11]], mel: [[4, , 7, 9, , ,], [10, , , 9, , 7], [9, , , , , ,], [8, , 6, 4, , ,], [5, , 8, 10, , ,], [11, , , 10, , 8], [7, , , , , ,], [, , , , , ,]] },
    { root: 57, sc: DOR, bpm: 62, ch: [[0, 4, 9], [3, 7, 9], [0, 4, 8], [6, 10, 12], [5, 9, 11], [3, 7, 12], [1, 5, 10], [4, 8, 13]], mel: [[9, , , 11, , ,], [10, , , 9, , 7], [8, , , 7, , ,], [6, , , , , ,], [9, , , 11, , 13], [14, , , 12, , ,], [10, , , 8, , ,], [11, , , , , ,]] },
    { root: 64, sc: MAJ, bpm: 68, ch: [[0, 4, 9], [2, 6, 11], [5, 9, 12], [3, 7, 9], [0, 4, 11], [1, 5, 10], [3, 7, 12], [4, 8, 11]], mel: [[11, , 9, 7, , ,], [8, , , 6, , ,], [7, , 9, 11, , ,], [12, , , , , ,], [11, , , 9, , 11], [10, , , 8, , ,], [9, , 7, 5, , ,], [6, , , 4, , ,]] },
    { root: 59, sc: DOR, bpm: 58, ch: [[0, 4, 9], [5, 9, 11], [3, 7, 12], [0, 4, 8], [6, 10, 13], [2, 6, 11], [3, 7, 9], [4, 8, 11]], mel: [[7, , , , , 9], [11, , , 9, , ,], [10, , , 12, , ,], [11, , , , , ,], [13, , , 12, , 10], [11, , , 9, , ,], [7, , 9, 10, , ,], [8, , , , , ,]] },
  ];
  const deg = (T, d) => T.root + 12 * Math.floor(d / 7) + T.sc[((d % 7) + 7) % 7];

  function init() {
    if (ac) { if (ac.state !== 'running' && !document.hidden) ac.resume().catch(() => {}); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    try { ac = new A({ latencyHint: 'interactive' }); } catch { return; }
    out = ac.createGain(); out.gain.value = .85; const c = ac.createDynamicsCompressor(); c.threshold.value = -18; c.ratio.value = 3; out.connect(c).connect(ac.destination);
    music = ac.createGain(); sfx = ac.createGain(); music.connect(out); sfx.connect(out);
    const len = (ac.sampleRate * 2.4) | 0, ir = ac.createBuffer(2, len, ac.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < len; i++) { const k = i / len; lp += (Math.random() * 2 - 1 - lp) * (.6 - k * .5); d[i] = lp * (1 - k) ** 3; } }
    const cv = ac.createConvolver(); cv.buffer = ir; wet = ac.createGain(); wet.gain.value = .55; wet.connect(cv).connect(out);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    volumes(vol); playing = true; next = ac.currentTime + .4; ac.resume().catch(() => {}); setInterval(tick, 80);
  }
  function volumes(v) { vol = { music: v.music, sfx: v.sfx }; if (!ac) return; music.gain.setTargetAtTime(v.music ** 1.6 * .8, ac.currentTime, .05); sfx.gain.setTargetAtTime(v.sfx ** 1.6, ac.currentTime, .05); }
  function env(t, a, d, g, dest, send = 0, pan = 0) {
    const e = ac.createGain(); e.gain.setValueAtTime(.0001, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(.0001, t + a + d); let o = e;
    if (pan && ac.createStereoPanner) { o = ac.createStereoPanner(); o.pan.value = pan; e.connect(o); }
    o.connect(dest); if (send) { const s = ac.createGain(); s.gain.value = send; o.connect(s); s.connect(wet); } return e;
  }
  function osc(type, f, t, dur, dest) { const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.connect(dest); o.start(t); o.stop(t + dur + .05); return o; }
  function noise(t, dur, f0, f1, q, g, type = 'bandpass', send = 0, dest = sfx) { const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const f = ac.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); s.connect(f).connect(env(t, .006, dur, g, dest, send)); s.start(t, Math.random()); s.stop(t + dur + .1); }
  // felt piano: a soft hammer, few overtones, the higher ones gone first
  function piano(m, t, g, dest = music, pan = 0, len = 2.6) {
    const f = N(m), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(Math.min(5200, f * 5), t); lp.frequency.exponentialRampToValueAtTime(Math.max(300, f * 1.6), t + .7); lp.connect(env(t, .007, len, g, dest, .35, pan));
    osc('triangle', f, t, len, lp); osc('sine', f * 2.002, t, len * .5, env(t, .004, len * .4, .3, lp)); noise(t, .03, 700, 350, .8, g * .25, 'bandpass', 0, dest);
  }
  function box(m, t, g, dest = music, pan = 0, send = .5) { const f = N(m); osc('sine', f, t, 1.8, env(t, .002, 1.6, g, dest, send, pan)); osc('sine', f * 4.02, t, .35, env(t, .001, .3, g * .22, dest, .2, pan)); }
  function tick() {
    if (!playing || ac.state !== 'running') return; if (next < ac.currentTime - .5) { next = ac.currentTime + .1; }
    while (next < ac.currentTime + .3) {
      const T = TUNES[mood], e = 30 / T.bpm, i = step % 6, b = bar % 8, ch = T.ch[b], round = (bar >> 3) % 3, h = () => Math.random() * .015;
      if (i === 0) { piano(deg(T, ch[0]) - 24, next, .16, music, -.15, 3.6); piano(deg(T, ch[1]) - 12, next + e * .02 + h(), .055, music, -.05); }
      if (i === 2 || i === 4) piano(deg(T, ch[i === 2 ? 1 : 2]) - 12, next + h(), .05 + .012 * Math.random(), music, .1);
      if (i === 5 && Math.random() < .5) piano(deg(T, ch[1]) - 12, next + h(), .032, music, .1);
      const m = T.mel[b][i]; if (m != null && round) (round === 1 ? piano : box)(deg(T, m) + (round === 1 ? 0 : 12), next + h(), round === 1 ? .085 : .05, music, .18);
      if (!round && i === 3 && b % 2) box(deg(T, ch[2]) + 12, next, .025, music, -.3, .8);
      next += e; if (++step % 6 === 0) bar++;
    }
  }
  // Old wood under load: a run of small sticks and slips. from and to are pitches, n how many slips.
  function creak(t, dur, from, to, n, g, pan = 0) { for (let i = 0; i < n; i++) { const k = i / n, at = t + dur * k ** 1.25, f = from + (to - from) * k; for (const [m, a] of [[1, 1], [2.63, .4]]) { const b = ac.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f * m; b.Q.value = 11; b.connect(env(at, .002, .05, g * a * (.6 + .4 * Math.sin(k * 3.14)), sfx, .12, pan)); osc('sawtooth', f * (1 + .02 * (i % 3)), at, .05, b); } } }
  const whoosh = (t, g, pan = 0, f = 500) => { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), e = ac.createGain(), p = ac.createStereoPanner?.(); s.buffer = noiseBuf; s.loop = true; b.type = 'bandpass'; b.Q.value = .9; b.frequency.setValueAtTime(f * .6, t); b.frequency.linearRampToValueAtTime(f * 1.5, t + .16); b.frequency.linearRampToValueAtTime(f * .6, t + .38); e.gain.setValueAtTime(.0001, t); e.gain.linearRampToValueAtTime(g, t + .16); e.gain.linearRampToValueAtTime(.0001, t + .4); s.connect(b).connect(e); if (p) { p.pan.value = pan; e.connect(p).connect(sfx); } else e.connect(sfx); s.start(t, Math.random()); s.stop(t + .45); };
  const spin = (t, n, g, pan = 0, gap = .15) => { for (let i = 0, at = t; i < n; i++) { whoosh(at, g * (1 - i / n * .75), pan, 620 - i * 18); at += gap * (1 + i / n * 1.6); } };
  const knock = (t, f, g, pan = 0) => { const o = osc('sine', f, t, .14, env(t, .002, .11, g, sfx, .1, pan)); o.frequency.exponentialRampToValueAtTime(f * .7, t + .08); noise(t, .03, f * 5, f * 3, 1.2, g * .5); };
  const ok = (f) => (...a) => { if (playing && ac.state === 'running') try { f(ac.currentTime + .002, ...a); } catch {} };
  const scale = (d) => deg(TUNES[mood], d);
  const pitch = (who) => 1 + (((who || 0) * 37) % 11 - 5) * .035;
  globalThis.Sound = {
    init, volumes, pause() { ac?.suspend().catch(() => {}); }, resume() { ac?.resume().catch(() => {}); }, get on() { return !!ac && ac.state === 'running'; },
    room(i) { if (i !== mood) { mood = i; bar = 0; step = 0; if (ac) next = Math.max(next, ac.currentTime + .5); } },
    ui: ok((t) => { noise(t, .05, 1300, 800, 1.2, .12); piano(scale(7), t, .06, sfx, 0, .7); }),
    back: ok((t) => { noise(t, .05, 900, 500, 1.2, .12); piano(scale(4), t, .06, sfx, 0, .7); }),
    // a stake into the ground
    stitch: ok((t, i = 0) => { noise(t, .07, 2600 + (i % 5) * 260, 4200, 2.4, .16, 'bandpass', .05); osc('sine', 1150 + (i % 5) * 90, t + .035, .05, env(t + .035, .002, .045, .035, sfx, .1)); }),
    unstitch: ok((t) => noise(t, .1, 3600, 1500, 2, .13)),
    land: ok((t, who, i, pan) => { const o = osc('sine', 150, t, .25, env(t, .003, .2, .42, sfx, .06, pan)); o.frequency.exponentialRampToValueAtTime(58, t + .14); noise(t, .16, 700, 260, .7, .22, 'lowpass'); piano(scale([0, 2, 4, 7, 9, 11, 14, 16, 18, 21][i % 10]), t + .03, .11, sfx, pan, 1.6); knock(t + .1, 300 * pitch(who), .16, pan); spin(t + .16, 3, .10, pan); }),
    lift: ok((t, who) => { noise(t, .14, 900, 320, .8, .16); knock(t + .02, 240 * pitch(who), .14); }),
    // two windmills too close
    cross: ok((t, who) => { creak(t, .34, 330 * pitch(who), 190 * pitch(who), 13, .20); knock(t + .36, 150, .28); }),
    pet: ok((t, who) => { creak(t, .16, 240 * pitch(who), 330 * pitch(who), 5, .07); spin(t + .06, 10, .20, 0, .11); }),
    vane: ok((t) => { for (const [k, a, b] of [[0, 1500, 1950], [.13, 1950, 1600]]) { const o = osc('triangle', a, t + k, .12, env(t + k, .01, .1, .05, sfx, .2)); o.frequency.linearRampToValueAtTime(b, t + k + .1); } }),
    barn: ok((t) => { knock(t, 210, .26); knock(t + .13, 190, .22); creak(t + .2, .18, 260, 300, 6, .05); }),
    hint: ok((t) => [4, 8, 11].forEach((d, i) => box(scale(d) + 12, t + i * .09, .07, sfx, i * .2 - .2))),
    nope: ok((t) => { piano(scale(-3), t, .12, sfx, 0, .5); piano(scale(-4), t + .09, .1, sfx, 0, .6); }),
    win: ok((t, n) => {
      const seq = [[[0, 4, 7, 9], 0], [[3, 7, 9, 12], .55], [[4, 8, 11, 13], 1.1], [[0, 4, 7, 9, 11, 14], 1.7]];
      music.gain.setTargetAtTime(.02, t, .15); music.gain.setTargetAtTime(vol.music ** 1.6 * .8, t + 4.5, 1.2);
      for (const [c, o] of seq) { piano(scale(c[0]) - 24, t + o, .2, sfx, -.1, 3); c.forEach((d, i) => piano(scale(d), t + o + i * .05, .085, sfx, i * .12 - .25, 2.6)); }
      [14, 16, 18, 21, 23, 25, 28].forEach((d, i) => box(scale(d), t + 1.9 + i * .085, .055, sfx, i * .2 - .6)); for (let i = 0; i < 9; i++) whoosh(t + .2 + i * .24, .15 * (1 - i / 11), Math.sin(i) * .6, 420);
    }),
    gift: ok((t) => { [0, 2, 4, 7, 11, 14].forEach((d, i) => box(scale(d) + 12, t + i * .08, .08, sfx, i * .16 - .4)); spin(t + .5, 6, .16); }),
  };
})();
