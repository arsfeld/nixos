/* Everything you hear is made here: a nylon guitar picking a slow waltz, and glazed tiles. */
globalThis.Sound = (() => {
  let ac, out, music, sfx, wet, nb, vol = { music: .6, sfx: .9 }, mood = 0, next = 0, step = 0; const strings = new Map(), N = (m) => 440 * 2 ** ((m - 69) / 12);
  // Ten keys, one for each wall. Chords are [bass, three upper notes] as semitones from the root;
  // tunes are in eighths over six-eight bars, null rests.
  const _ = null, KEYS = [
    { r: 55, bpm: 92, ch: [[0, 16, 19, 24], [-5, 14, 19, 23], [-3, 16, 21, 24], [-7, 17, 21, 24], [0, 16, 19, 24], [2, 17, 21, 26], [-5, 14, 17, 23], [0, 16, 19, 24]], mel: [[28, _, 26, 24, _, _], [26, _, _, 23, _, _], [24, _, 26, 28, _, _], [29, _, 28, 24, _, _], [31, _, 28, 24, _, _], [26, _, 29, 33, _, 31], [29, _, 26, 23, _, _], [24, _, _, _, _, _]] },
    { r: 52, bpm: 104, ch: [[0, 16, 19, 24], [5, 17, 21, 24], [-5, 14, 19, 23], [0, 16, 19, 24], [-3, 16, 21, 24], [2, 17, 21, 26], [-5, 17, 19, 23], [0, 16, 19, 24]], mel: [[24, 26, 28, 31, _, 28], [29, _, _, 33, _, _], [31, _, 29, 26, _, _], [28, _, _, _, _, _], [24, 26, 28, 33, _, 31], [29, _, 28, 26, _, _], [23, _, 26, 29, _, 26], [24, _, _, _, _, _]] },
    { r: 57, bpm: 86, ch: [[0, 16, 19, 24], [4, 16, 19, 23], [5, 17, 21, 24], [0, 16, 19, 24], [5, 17, 21, 24], [0, 16, 19, 24], [2, 18, 21, 24], [-5, 14, 19, 23]], mel: [[31, _, _, 28, _, 24], [23, _, _, _, _, _], [24, _, 26, 29, _, 33], [31, _, _, _, _, _], [33, _, 31, 29, _, _], [28, _, 26, 24, _, _], [26, _, 28, 30, _, 33], [31, _, _, _, _, _]] },
    { r: 50, bpm: 98, ch: [[0, 15, 19, 24], [-2, 14, 17, 22], [-4, 15, 20, 24], [-5, 14, 19, 23], [0, 15, 19, 24], [5, 17, 20, 24], [-5, 14, 17, 23], [0, 15, 19, 24]], mel: [[27, _, 26, 24, _, 19], [22, _, _, 26, _, _], [27, _, 24, 20, _, 24], [23, _, _, _, _, _], [31, _, 29, 27, _, 24], [29, _, 27, 24, _, 20], [23, _, 26, 29, _, 26], [24, _, _, _, _, _]] },
    { r: 53, bpm: 78, ch: [[0, 15, 19, 24], [3, 15, 19, 22], [-4, 15, 20, 24], [-2, 14, 17, 22], [5, 17, 20, 24], [0, 15, 19, 24], [-4, 15, 20, 24], [-5, 14, 19, 23]], mel: [[24, _, _, 27, _, _], [31, _, 29, 27, _, _], [24, _, _, 20, _, _], [22, _, 24, 26, _, _], [29, _, _, 27, _, 24], [27, _, 24, 19, _, _], [20, _, 24, 27, _, _], [26, _, _, 23, _, _]] },
    { r: 48, bpm: 88, ch: [[0, 16, 19, 24], [-3, 16, 19, 24], [5, 17, 21, 28], [-5, 14, 19, 23], [4, 16, 19, 23], [-3, 16, 21, 24], [2, 17, 21, 24], [-5, 14, 17, 23]], mel: [[31, _, 28, 24, _, 28], [33, _, 31, 28, _, _], [33, _, 36, 33, _, 28], [31, _, _, _, _, _], [35, _, 31, 28, _, _], [33, _, 28, 24, _, _], [26, _, 29, 33, _, 29], [31, _, 29, 26, _, _]] },
    { r: 57, bpm: 108, ch: [[0, 16, 19, 24], [5, 17, 21, 24], [0, 16, 19, 24], [-5, 14, 19, 23], [-3, 16, 21, 24], [5, 17, 21, 24], [-5, 14, 17, 23], [0, 16, 19, 24]], mel: [[24, _, 28, 31, _, 28], [33, _, 29, 24, _, _], [28, _, 31, 28, _, 24], [26, _, _, 23, _, _], [24, _, 28, 33, _, 28], [29, _, 33, 31, _, 29], [26, _, 23, 26, _, 29], [24, _, _, _, _, _]] },
    { r: 50, bpm: 100, ch: [[0, 16, 19, 24], [2, 17, 21, 26], [-5, 14, 19, 23], [0, 16, 19, 24], [5, 17, 21, 24], [4, 16, 19, 23], [2, 17, 21, 26], [-5, 14, 17, 23]], mel: [[31, _, _, 28, 26, 24], [26, _, 29, 33, _, _], [31, _, _, 26, _, 23], [28, _, _, _, _, _], [33, _, _, 29, 28, 24], [31, _, 28, 23, _, _], [26, _, 29, 33, _, 29], [31, _, _, 26, _, _]] },
    { r: 55, bpm: 82, ch: [[0, 16, 19, 24], [-1, 14, 19, 23], [-3, 16, 21, 24], [5, 17, 21, 24], [0, 16, 19, 24], [5, 17, 21, 24], [2, 17, 21, 26], [-5, 14, 19, 23]], mel: [[28, _, _, 31, _, _], [26, _, _, 31, _, 26], [28, _, 26, 24, _, _], [21, _, 24, 29, _, _], [28, _, _, 24, _, 28], [33, _, 31, 29, _, _], [26, _, 29, 33, _, _], [31, _, _, 26, _, _]] },
    { r: 52, bpm: 80, ch: [[0, 15, 19, 24], [5, 17, 20, 24], [-2, 14, 17, 22], [3, 15, 19, 22], [-4, 15, 20, 24], [5, 17, 20, 24], [-5, 14, 19, 23], [0, 15, 19, 24]], mel: [[31, _, 27, 24, _, _], [32, _, _, 29, _, 24], [26, _, 29, 34, _, _], [31, _, _, 27, _, _], [32, _, 27, 24, _, _], [29, _, 27, 24, _, 20], [23, _, 26, 31, _, 26], [24, _, _, _, _, _]] },
  ];
  function init() {
    if (ac) { if (ac.state !== 'running' && !document.hidden) ac.resume().catch(() => {}); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return; try { ac = new A({ latencyHint: 'interactive' }); } catch { return; }
    out = ac.createDynamicsCompressor(); out.threshold.value = -16; out.ratio.value = 3; out.connect(ac.destination); music = ac.createGain(); sfx = ac.createGain(); music.connect(out); sfx.connect(out);
    const sr = ac.sampleRate, len = (sr * 1.9) | 0, ir = ac.createBuffer(2, len, sr); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0; for (let i = 0; i < len; i++) { const k = i / len; lp += (Math.random() * 2 - 1 - lp) * (.75 - k * .6); d[i] = lp * (1 - k) ** 3.2; } }
    const cv = ac.createConvolver(); cv.buffer = ir; wet = ac.createGain(); wet.gain.value = .5; wet.connect(cv).connect(out);
    nb = ac.createBuffer(1, sr, sr); const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    volumes(vol); next = ac.currentTime + .5; ac.resume().catch(() => {}); setInterval(tick, 90);
  }
  function volumes(v) { vol = { music: v.music, sfx: v.sfx }; if (!ac) return; music.gain.setTargetAtTime(v.music ** 1.6 * .9, ac.currentTime, .05); sfx.gain.setTargetAtTime(v.sfx ** 1.6, ac.currentTime, .05); }
  // A plucked string: noise in a loop as long as one wave, softened each time round.
  function string(m) {
    let b = strings.get(m); if (b) return b; const sr = ac.sampleRate, n = sr / N(m), L = Math.floor(n - .5), fr = n - .5 - L, len = (sr * 2.6) | 0, o = new Float32Array(len), z = new Float32Array(L + 1); let lp = 0, i = 0, prev = 0;
    for (let k = 0; k <= L; k++) { lp += (Math.random() * 2 - 1 - lp) * .38; z[k] = lp; } const pick = (L * .19) | 0, w = z.slice(); for (let k = 0; k <= L; k++) z[k] = w[k] - .85 * w[(k + L + 1 - pick) % (L + 1)];
    const loss = .9965 - Math.max(0, m - 60) * .00012; for (let t = 0; t < len; t++) { const a = z[i], c = z[(i + 1) % (L + 1)], x = a + (c - a) * (1 - fr); const y = (x + prev) * .5 * loss; prev = x; o[t] = a; z[i] = y; i = (i + 1) % (L + 1); }
    let mx = 0; for (const v of o) mx = Math.max(mx, Math.abs(v)); for (let t = 0; t < len; t++) o[t] = o[t] / mx * Math.min(1, t / 60) * Math.min(1, (len - t) / 6000); b = ac.createBuffer(1, len, sr); b.copyToChannel(o, 0); strings.set(m, b); return b;
  }
  function pluck(m, t, g, dest = music, pan = 0, send = .35) {
    const s = ac.createBufferSource(), e = ac.createGain(), f = ac.createBiquadFilter(); s.buffer = string(m); f.type = 'lowpass'; f.frequency.value = 1400 + g * 9000; e.gain.value = g; s.connect(f).connect(e); let o = e; if (ac.createStereoPanner) { o = ac.createStereoPanner(); o.pan.value = pan; e.connect(o); }
    o.connect(dest); const w = ac.createGain(); w.gain.value = send; o.connect(w).connect(wet); s.start(t);
  }
  function env(t, a, d, g, dest, send = 0) { const e = ac.createGain(); e.gain.setValueAtTime(.0001, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(.0001, t + a + d); e.connect(dest); if (send) { const s = ac.createGain(); s.gain.value = send; e.connect(s).connect(wet); } return e; }
  const osc = (f, t, dur, dest, type = 'sine') => { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; o.connect(dest); o.start(t); o.stop(t + dur + .05); };
  function hiss(t, dur, f, q, g, type = 'bandpass', send = 0) { const s = ac.createBufferSource(), b = ac.createBiquadFilter(); s.buffer = nb; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; s.connect(b).connect(env(t, .001, dur, g, sfx, send)); s.start(t, Math.random()); s.stop(t + dur + .05); }
  // Fired clay: a few overtones that do not line up, gone quickly.
  function clink(t, f, g, send = .15) { [[1, 1, .16], [2.71, .5, .09], [5.15, .28, .05]].forEach(([k, a, d]) => osc(f * k, t, d, env(t, .001, d, g * a, sfx, send))); hiss(t, .018, 3200, .8, g * 1.1); }
  function tick() {
    if (!ac || ac.state !== 'running') return; if (next < ac.currentTime - .5) next = ac.currentTime + .1;
    while (next < ac.currentTime + .35) {
      const K = KEYS[mood], i = step % 6, bar = (step / 6) | 0, b = bar % 8, ch = K.ch[b], turn = ((bar / 8) | 0) % 4, h = () => Math.random() * .014, r = K.r, m = K.mel[b][i];
      if (!i) pluck(r + ch[0] - (r + ch[0] > 52 ? 12 : 0), next, .30, music, -.1); else if (!(turn === 3 && i % 2)) pluck(r + ch[[0, 1, 2, 3, 2, 1][i]] - 0, next + h(), .085 + .03 * (i === 3) + Math.random() * .02, music, .15 - i * .05);
      if (m != null && turn % 2) pluck(r + m, next + h(), .19 + Math.random() * .03, music, .22, .5);
      next += 30 / K.bpm; step++;
    }
  }
  const ok = (f) => (...a) => { if (ac && ac.state === 'running') try { f(ac.currentTime + .002, ...a); } catch {} }, SC = [0, 2, 4, 7, 9], up = (k) => KEYS[mood].r + 12 + SC[k % 5] + 12 * ((k / 5) | 0);
  return {
    init, volumes, pause() { ac?.suspend().catch(() => {}); }, resume() { ac?.resume().catch(() => {}); },
    wall(i) { if (i !== mood) { mood = i; step = 0; if (ac) next = Math.max(next, ac.currentTime + .6); } },
    ui: ok((t) => clink(t, 620, .10)), back: ok((t) => clink(t, 460, .10)),
    lay: ok((t, k = 0) => { clink(t, 880 * 2 ** (Math.min(k, 14) / 12), .13); osc(170, t, .06, env(t, .001, .05, .22, sfx)); }),
    lift: ok((t) => { clink(t, 520, .07); hiss(t, .06, 1500, 1, .06); }),
    mark: ok((t, k = 0) => { hiss(t, .035, 2500 + (k % 4) * 180, 2.5, .11); hiss(t + .045, .035, 3100 + (k % 4) * 180, 2.5, .09); }),
    nope: ok((t) => { osc(150, t, .1, env(t, .002, .09, .28, sfx), 'triangle'); hiss(t, .05, 500, 1, .12); }),
    line: ok((t, k = 0) => { pluck(up(k % 8), t, .26, sfx, -.1); pluck(up(k % 8 + 2), t + .07, .24, sfx, .1); }),
    hint: ok((t) => [0, 2, 4].forEach((k, i) => pluck(up(k + 3), t + i * .08, .22, sfx, i * .2 - .2))),
    turn: ok((t, k) => clink(t, 700 * 2 ** (k * 1.6), .055, .3)),
    win: ok((t) => {
      music.gain.setTargetAtTime(.03, t, .1); music.gain.setTargetAtTime(vol.music ** 1.6 * .9, t + 4, 1); const r = KEYS[mood].r;
      [[0, [0, 7, 12, 16, 19]], [.7, [5, 12, 17, 21, 24]], [1.4, [7, 14, 19, 23, 26]], [2.1, [0, 12, 19, 24, 28, 31]]].forEach(([o, c]) => c.forEach((n, i) => pluck(r + n - (i ? 0 : 12), t + o + i * .035, i ? .24 : .4, sfx, i * .12 - .3, .5)));
      [24, 28, 31, 36].forEach((n, i) => pluck(r + n, t + 2.6 + i * .12, .2, sfx, .2, .7));
    }),
  };
})();
