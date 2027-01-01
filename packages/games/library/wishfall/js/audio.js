/* Everything you hear is synthesised here. One original theme per sky; star hits are
   tuned to the chord that is playing, so every shot improvises over the music. */
const Sound = (() => {
  let ac, master, music, sfx, wet, mlp, on = false, sky = 0, bar = 0, next = 0, step = 0, chord = [0, 2, 4], heat = 0, hush = false, vol = { music: .7, sfx: .9 }, nb, stopM = false;
  const N = m => 440 * 2 ** ((m - 69) / 12);
  // root note, scale, chords as scale degrees, melody in eighths (null rests, one row per bar)
  const THEMES = [
    { root: 62, sc: [0, 2, 4, 5, 7, 9, 11], bpm: 76, ch: [[0, 2, 4, 6], [5, 7, 9, 11], [3, 5, 7, 9], [4, 6, 8, 10], [0, 2, 4, 8], [2, 4, 6, 8], [3, 5, 7, 9], [4, 7, 8, 11]],
      mel: [[4, , , 2, , 4, , ,], [7, , , 5, , , ,], [5, , 4, , 2, , ,], [1, , , , 4, , ,], [4, , , 6, , 8, , ,], [9, , , 8, , 6, ,], [5, , 7, , 5, , 4,], [4, , , , , , ,]] },
    { root: 57, sc: [0, 2, 3, 5, 7, 9, 10], bpm: 84, ch: [[0, 2, 4, 6], [3, 5, 7, 9], [0, 2, 4, 8], [6, 8, 10, 12], [2, 4, 6, 8], [3, 5, 7, 9], [5, 7, 9, 11], [4, 6, 8, 10]],
      mel: [[, , 7, , 8, , 9,], [, , 7, , , 5, ,], [4, , , 6, , , 7,], [, , , , , , ,], [, , 9, , 8, , 6,], [7, , , , 5, , ,], [4, , 5, , 7, , 9,], [8, , , , , , ,]] },
    { root: 59, sc: [0, 2, 3, 5, 7, 8, 10], bpm: 68, ch: [[0, 4, 7, 9], [5, 7, 9, 11], [2, 4, 6, 8], [6, 8, 10, 12], [3, 5, 7, 9], [0, 4, 7, 9], [5, 7, 9, 13], [4, 6, 8, 11]],
      mel: [[7, , , , 9, , ,], [11, , 9, , 7, , ,], [8, , , , 6, , 4,], [6, , , , , , ,], [7, , 9, , 10, , 9,], [7, , , , 4, , ,], [5, , , 7, , 9, ,], [8, , , , , , ,]] },
    { root: 60, sc: [0, 2, 4, 6, 7, 9, 11], bpm: 80, ch: [[0, 2, 4, 6], [1, 3, 5, 7], [0, 2, 4, 8], [4, 6, 8, 11], [5, 7, 9, 11], [1, 3, 5, 9], [2, 4, 6, 8], [4, 6, 8, 10]],
      mel: [[4, , 6, , 7, , ,], [8, , , 7, , 5, ,], [6, , , , 4, , ,], [, , , 8, , 9, ,], [11, , , 9, , 7, ,], [8, , 7, , 5, , 3,], [4, , , , 6, , ,], [6, , , , , , ,]] },
    { root: 62, sc: [0, 1, 4, 5, 7, 8, 11], bpm: 88, ch: [[0, 2, 4, 7], [0, 4, 7, 9], [3, 5, 7, 10], [0, 2, 4, 7], [5, 7, 9, 12], [3, 5, 7, 10], [1, 3, 5, 8], [0, 2, 4, 7]],
      mel: [[7, , , 8, 7, , 6,], [7, , , , 4, , ,], [5, , 6, , 7, , 5,], [4, , , , , , ,], [9, , , 8, 7, , 5,], [7, , 5, , 3, , ,], [5, , 3, , 1, , 3,], [0, , , , , , ,]] },
    { root: 58, sc: [0, 2, 4, 5, 7, 9, 10], bpm: 66, ch: [[0, 4, 6, 9], [6, 8, 10, 13], [3, 5, 7, 11], [0, 4, 6, 8], [1, 3, 5, 9], [6, 8, 10, 12], [3, 5, 9, 11], [4, 7, 8, 11]],
      mel: [[9, , , , , 8, ,], [6, , , , 8, , ,], [7, , , 5, , , ,], [4, , , , , , ,], [5, , , 7, , , 8,], [10, , , , 8, , ,], [9, , , 7, , 5, ,], [8, , , , , , ,]] },
    { root: 60, sc: [0, 2, 3, 5, 7, 8, 11], bpm: 96, ch: [[0, 2, 4, 7], [3, 5, 7, 10], [4, 6, 8, 11], [0, 2, 4, 7], [5, 7, 9, 12], [1, 3, 5, 8], [4, 6, 8, 11], [0, 4, 7, 9]],
      mel: [[4, , 7, , 9, , 7,], [10, , 9, , 7, , ,], [8, , 6, , 4, , 6,], [7, , , , , , ,], [12, , 11, , 9, , 7,], [8, , 7, , 5, , 3,], [4, , 6, , 8, , 6,], [7, , , , 4, , ,]] },
    { root: 57, sc: [0, 2, 3, 5, 7, 8, 10], bpm: 92, ch: [[0, 4, 7, 11], [0, 4, 7, 9], [5, 7, 9, 11], [6, 8, 10, 13], [3, 5, 7, 9], [5, 7, 9, 12], [6, 8, 11, 13], [4, 7, 8, 11]],
      mel: [[0, , 4, , 7, , ,], [9, , , 8, 7, , ,], [5, , 7, , 9, , 11,], [10, , , , 8, , ,], [7, , , 9, 10, , 9,], [12, , , 11, , 9, ,], [10, , 8, , 6, , 8,], [11, , , , , , ,]] },
    { root: 63, sc: [0, 2, 4, 5, 7, 9, 11], bpm: 72, ch: [[0, 4, 7, 8], [5, 7, 9, 11], [1, 4, 5, 8], [4, 7, 8, 11], [0, 2, 4, 7], [5, 7, 8, 12], [3, 5, 7, 8], [4, 5, 8, 11]],
      mel: [[7, , 8, , 9, , ,], [11, , , 9, , 8, ,], [7, , 5, , 4, , ,], [5, , , , , , ,], [4, , 5, , 7, , 9,], [8, , , 7, , 5, ,], [4, , 2, , 4, , 5,], [7, , , , , , ,]] },
    { root: 60, sc: [0, 2, 4, 5, 7, 9, 10], bpm: 112, ch: [[0, 2, 4, 7], [0, 4, 7, 9], [3, 5, 7, 10], [3, 5, 9, 12], [6, 8, 10, 13], [3, 5, 7, 10], [4, 6, 8, 11], [0, 2, 4, 7]],
      mel: [[7, , , 9, , , 8,], [7, , 4, , 2, , 4,], [5, , , 7, , , 9,], [10, , , , 9, , ,], [8, , , 10, , , 9,], [7, , 5, , 7, , 9,], [8, , 6, , 4, , 6,], [7, , , , , , ,]] },
    { root: 64, sc: [0, 2, 4, 5, 7, 8, 11], bpm: 60, ch: [[0, 2, 4, 7], [3, 5, 7, 10], [0, 4, 6, 9], [5, 7, 9, 12], [0, 2, 4, 8], [3, 5, 7, 9], [4, 6, 8, 11], [0, 4, 7, 9]],
      mel: [[4, , , , 7, , ,], [5, , , 7, , , ,], [9, , , , 8, , 7,], [7, , , , , , ,], [11, , , 9, , , ,], [10, , , 9, , 7, ,], [6, , , , 8, , ,], [7, , , , , , ,]] },
    { root: 61, sc: [0, 2, 4, 6, 7, 9, 10], bpm: 56, ch: [[0, 4, 7, 9], [1, 3, 5, 9], [0, 4, 6, 8], [5, 7, 9, 11], [3, 5, 7, 11], [1, 5, 7, 10], [6, 8, 10, 12], [0, 4, 8, 11]],
      mel: [[7, , , , , , 11,], [10, , , , 8, , ,], [9, , , , , , 7,], [8, , , , , , ,], [4, , , 7, , , 10,], [12, , , , 10, , ,], [9, , , 8, , , ,], [7, , , , , , ,]] },
  ];
  const deg = (T, d) => T.root + 12 * Math.floor(d / 7) + T.sc[((d % 7) + 7) % 7];
  function init() {
    if (ac) { if (ac.state !== 'running') ac.resume().catch(() => { }); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return; try { ac = new A({ latencyHint: 'interactive' }); } catch (e) { return; }
    master = ac.createGain(); const cp = ac.createDynamicsCompressor(); cp.threshold.value = -16; cp.ratio.value = 3.5; cp.attack.value = .004; cp.release.value = .2; master.connect(cp).connect(ac.destination); master.gain.value = .85;
    music = ac.createGain(); sfx = ac.createGain(); mlp = ac.createBiquadFilter(); mlp.type = 'lowpass'; mlp.frequency.value = 9000; mlp.Q.value = .4; music.connect(mlp).connect(master); sfx.connect(master);
    const len = ac.sampleRate * 2.6 | 0, ir = ac.createBuffer(2, len, ac.sampleRate); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0; for (let i = 0; i < len; i++) { const k = i / len; lp += ((Math.random() * 2 - 1) - lp) * (.75 - k * .6); d[i] = lp * (1 - k) ** 2.8; } }
    const cv = ac.createConvolver(); cv.buffer = ir; wet = ac.createGain(); wet.gain.value = .5; wet.connect(cv).connect(master);
    nb = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    volumes(vol); on = true; next = ac.currentTime + .1; ac.resume().catch(() => { }); setInterval(tick, 60);
  }
  function volumes(v) { vol = v; if (!ac) return; music.gain.setTargetAtTime(v.music ** 1.6 * .62, ac.currentTime, .05); sfx.gain.setTargetAtTime(v.sfx ** 1.6 * .9, ac.currentTime, .05); }
  function env(t, a, d, g, dest, send = 0, pan = 0) {
    const e = ac.createGain(); e.gain.setValueAtTime(.0001, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(.0001, t + a + d); let o = e;
    if (pan && ac.createStereoPanner) { o = ac.createStereoPanner(); o.pan.value = pan; e.connect(o); } o.connect(dest); if (send) { const s = ac.createGain(); s.gain.value = send; o.connect(s); s.connect(wet); } return e;
  }
  function osc(type, f, t, dur, dest, det = 0) { f = Math.min(f, 15000); const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = det; o.connect(dest); o.start(t); o.stop(t + dur + .05); return o; }
  function noise(t, dur, f0, f1, q, g, dest, type = 'bandpass', send = 0) { const s = ac.createBufferSource(); s.buffer = nb; s.loop = true; const f = ac.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); s.connect(f).connect(env(t, .008, dur, g, dest, send)); s.start(t, Math.random()); s.stop(t + dur + .1); }
  function harp(m, t, g = .12, dest = music, pan = 0, send = .35) { const f = N(m), e = env(t, .004, 1.5, g, dest, send, pan); osc('triangle', f, t, 1.6, e); const e2 = env(t, .002, .35, g * .35, dest, 0, pan); osc('sine', f * 3.01, t, .4, e2); }
  function bell(m, t, g = .2, pan = 0, bright = 1, dest = sfx) { const f = N(m); osc('sine', f, t, 1.3, env(t, .002, 1.2, g, dest, .4, pan)); osc('sine', f * 2.76, t, .4, env(t, .001, .32, g * .34 * bright, dest, .2, pan)); osc('sine', f * 5.4, t, .15, env(t, .001, .1, g * .2 * bright, dest, 0, pan)); }
  function pad(ms, t, dur, g) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(1250 + heat * 900, t + dur * .5); f.frequency.linearRampToValueAtTime(520, t + dur * 1.2); const e = ac.createGain(); e.gain.setValueAtTime(.0001, t); e.gain.linearRampToValueAtTime(g, t + dur * .35); e.gain.setValueAtTime(g, t + dur * .8); e.gain.linearRampToValueAtTime(.0001, t + dur * 1.3); f.connect(e); e.connect(music); const s = ac.createGain(); s.gain.value = .5; e.connect(s); s.connect(wet); for (const m of ms) for (const d of [-7, 6]) osc('sawtooth', N(m), t, dur * 1.3, f, d); }
  function tick() {
    if (!on || ac.state !== 'running') return; if (next < ac.currentTime - .5) next = ac.currentTime + .05;
    while (next < ac.currentTime + .25) {
      const T = THEMES[sky], e8 = 30 / T.bpm, t = next, i = step % 8;
      if (!stopM) {
        if (i === 0) { chord = T.ch[bar % 8]; pad(chord.map(d => deg(T, d) - (d > 8 ? 12 : 0)), t, e8 * 8, .021); const b = N(deg(T, chord[0]) - 24); osc('sine', b * 2, t, e8 * 6, env(t, .03, e8 * 6, .13, music)); osc('triangle', b * 2, t, e8 * 4, env(t, .02, e8 * 3, .035, music)); }
        const pat = [0, 2, 1, 3, 2, 1, 3, 2][(i + bar) % 8]; if (Math.random() < .72 || i % 4 === 0) harp(deg(T, chord[pat]) + (i % 3 === 2 ? 12 : 0), t + Math.random() * .012, .042 + .02 * (i % 4 === 0), music, Math.sin(step * 1.7) * .5);
        const m = T.mel[bar % 8][i]; if (m != null && (bar >> 3) % 2 === 1 | heat > .5) { const f = N(deg(T, m) + 12); const e = env(t, .05, e8 * 3.4, .055, music, .6, .12), o = osc('sine', f, t, e8 * 3.5, e); osc('sine', f * 2.002, t, e8 * 2, env(t, .03, e8 * 1.6, .012, music, .3)); const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = 5.2; lg.gain.value = 5; l.connect(lg).connect(o.detune); l.start(t + .2); l.stop(t + e8 * 3.6); }
        if (heat > .22) { noise(t, .045, 7000, 6000, 1, (i % 2 ? .012 : .022) * heat, music, 'highpass'); if (i === 0 || i === 5) { const o = osc('sine', 110, t, .2, env(t, .002, .18, .16 * heat, music)); o.frequency.exponentialRampToValueAtTime(48, t + .13); } if (i === 4 && heat > .55) noise(t, .12, 1900, 1300, .8, .05 * heat, music, 'bandpass', .3); }
      }
      next += e8; step++; if (step % 8 === 0) bar++;
    }
  }
  const ok = f => (...a) => { if (on && ac.state === 'running') try { f(ac.currentTime + .001, ...a); } catch (e) { } };
  // climbs through the notes of whatever chord is sounding
  const ladder = n => { const T = THEMES[sky], c = [...chord].map(d => d % 7).sort((a, b) => a - b), k = Math.min(n, 14); return deg(T, c[k % c.length] + 7 * Math.floor(k / c.length)) + (T.root > 58 ? 0 : 12); };
  return {
    init, volumes, get ready() { return on && ac.state === 'running'; }, pause() { ac && ac.suspend().catch(() => { }); }, resume() { ac && ac.resume().catch(() => { }); },
    sky(i) { if (i !== sky) { sky = i; bar = 0; step = 0; } }, heat(v) { heat = v; },
    hush(v) { if (!on || hush === v) return; hush = v; mlp.frequency.setTargetAtTime(v ? 320 : 9000, ac.currentTime, v ? .08 : .35); },
    fire: ok(t => { const o = osc('sine', 180, t, .3, env(t, .003, .26, .3, sfx, .2)); o.frequency.exponentialRampToValueAtTime(560, t + .12); noise(t, .3, 900, 4200, 1.2, .14, sfx, 'bandpass', .3); bell(ladder(8), t + .02, .07); }),
    hit: ok((t, n, kind, pan) => { const m = ladder(n - 1); bell(m, t, kind === 1 ? .2 : .15, pan, 1); if (kind === 1) { harp(m + 12, t + .015, .12, sfx, pan); bell(m - 12, t, .1, pan, .2); } if (kind === 3) [0, 4, 7, 12].forEach((k, i) => bell(m + k, t + i * .05, .1, pan)); }),
    tick: ok((t, pan) => osc('sine', 900, t, .05, env(t, .001, .05, .05, sfx, 0, pan))),
    wall: ok((t, pan) => { const o = osc('sine', 260, t, .1, env(t, .001, .09, .1, sfx, .1, pan)); o.frequency.exponentialRampToValueAtTime(140, t + .08); }),
    planet: ok((t, pan) => { const o = osc('triangle', 150, t, .4, env(t, .002, .35, .3, sfx, .3, pan)); o.frequency.exponentialRampToValueAtTime(72, t + .3); bell(ladder(1) - 12, t, .1, pan); }),
    well: ok(t => { const o = osc('sine', 900, t, .5, env(t, .02, .45, .16, sfx, .6)); o.frequency.exponentialRampToValueAtTime(170, t + .2); o.frequency.exponentialRampToValueAtTime(1100, t + .45); }),
    moon: ok(t => { [0, 2, 4, 7, 9].forEach((d, i) => harp(deg(THEMES[sky], d) + 12, t + i * .07, .17, sfx, i * .15 - .3)); osc('sine', 98, t, .5, env(t, .01, .45, .25, sfx)); }),
    gift: ok(t => [0, 4, 7, 11, 14].forEach((d, i) => bell(deg(THEMES[sky], d) + 12, t + i * .06, .13))),
    lost: ok(t => { const o = osc('sine', 230, t, .6, env(t, .01, .5, .12, sfx, .5)); o.frequency.exponentialRampToValueAtTime(90, t + .5); noise(t, .5, 900, 250, .8, .07, sfx, 'bandpass', .4); }),
    pop: ok((t, i, big) => { const m = ladder(Math.min(i, 13)); bell(m + 12, t, big ? .09 : .05, Math.sin(i) * .5, .6); }),
    power: ok((t, k) => { noise(t, .7, 400, 5200, 1.5, .13, sfx, 'bandpass', .6); [0, 2, 4, 6, 9].forEach((d, i) => harp(deg(THEMES[sky], d + (k === 'whale' ? -7 : 0)) + 12, t + i * .045, .16, sfx, .2)); if (k === 'whale') { const o = osc('sine', 110, t, 1.3, env(t, .15, 1.1, .22, sfx, .8)); o.frequency.linearRampToValueAtTime(190, t + .5); o.frequency.linearRampToValueAtTime(95, t + 1.2); } }),
    breach: ok(t => { noise(t, .9, 300, 2600, .7, .32, sfx, 'bandpass', .5); const o = osc('sine', 80, t, 1.2, env(t, .05, 1.1, .32, sfx, .8)); o.frequency.exponentialRampToValueAtTime(320, t + .7); }),
    beat: ok(t => { noise(t, .22, 500, 1500, .9, .3, sfx, 'bandpass', .3); noise(t + .1, .2, 400, 900, .9, .14, sfx); bell(ladder(6), t, .08); }),
    crack: ok((t, pan) => { noise(t, .12, 2600, 900, 1.6, .26, sfx, 'bandpass', .2); const o = osc('triangle', 210, t, .16, env(t, .001, .14, .2, sfx, .1, pan)); o.frequency.exponentialRampToValueAtTime(95, t + .1); }),
    spring: ok((t, pan) => { const o = osc('sine', 240, t, .28, env(t, .002, .25, .17, sfx, .2, pan)); o.frequency.exponentialRampToValueAtTime(820, t + .14); }),
    drum: ok((t, pan, n) => { const o = osc('sine', 210, t, .3, env(t, .001, .26, .42, sfx, .2, pan)); o.frequency.exponentialRampToValueAtTime(74, t + .14); noise(t, .07, 1700, 700, .8, .2, sfx); bell(ladder(3 + Math.min(n, 8)), t + .01, .09, pan); }),
    shatter: ok((t, pan) => { noise(t, .22, 5200, 2600, 1.2, .17, sfx, 'bandpass', .4); [9, 11, 13].forEach((d, i) => bell(ladder(d), t + i * .03, .06, pan, 1.4)); }),
    arm: ok((t, pan) => { bell(ladder(0) - 12, t, .14, pan, 1.3); noise(t, .05, 3200, 2000, 2, .12, sfx); }),
    silk: ok((t, i) => { const m = ladder(5 + i), o = osc('triangle', N(m), t, .7, env(t, .003, .6, .13, sfx, .5)); o.frequency.setValueAtTime(N(m) * .94, t); o.frequency.exponentialRampToValueAtTime(N(m), t + .07); }),
    hold: ok(t => { noise(t, .3, 900, 260, 1, .16, sfx, 'bandpass', .4); [0, 3].forEach((k, i) => bell(ladder(2 + k), t + .08 + i * .1, .11)); }),
    echo: ok(t => { for (let i = 0; i < 4; i++) { const o = osc('sine', 1300, t + i * .13, .1, env(t + i * .13, .002, .09, .12 * .6 ** i, sfx, .6, i % 2 ? .5 : -.5)); o.frequency.exponentialRampToValueAtTime(700, t + i * .13 + .08); } }),
    ui: ok(t => { bell(ladder(4), t, .07, 0, .4); }), back: ok(t => bell(ladder(1), t, .07, 0, .3)),
    count: ok((t, i) => osc('sine', 700 + i * 22, t, .04, env(t, .001, .04, .045, sfx))),
    thread: ok((t, i) => { const T = THEMES[sky], d = [0, 2, 4, 7, 9, 11, 14][i % 7] + 7 * Math.min(1, i / 7 | 0); harp(deg(T, d) + (T.root > 58 ? 0 : 12), t, .15, sfx, Math.sin(i) * .5, .5); }),
    awake: ok(t => { stopM = true; music.gain.setTargetAtTime(.02, t, .1); osc('sine', 55, t, 1.8, env(t, .005, 1.7, .5, sfx, .4)); noise(t, 1.6, 6000, 500, .6, .1, sfx, 'bandpass', .9); bell(ladder(9), t, .25); }),
    // the arrival: IV, V, then home with an added ninth, scattered upward
    arrive: ok(t => { const T = THEMES[sky]; const maj = [0, 2, 4, 5, 7, 9, 11], D = d => (T.root > 58 ? T.root : T.root + 5) + 12 * Math.floor(d / 7) + maj[((d % 7) + 7) % 7]; [[[3, 5, 7, 11], 0], [[4, 6, 8, 11], .62], [[0, 4, 7, 9, 11, 14], 1.24]].forEach(([c, o], k) => { c.forEach((d, i) => { harp(D(d), t + o + i * .055, .17, sfx, i * .16 - .4, .6); osc('sawtooth', N(D(d) - 12), t + o, k === 2 ? 4 : .75, (() => { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1300; f.connect(env(t + o, .12, k === 2 ? 3.6 : .8, .035, sfx, .7)); return f; })(), i % 2 ? 6 : -6); }); osc('sine', N(D(c[0]) - 24), t + o, 2, env(t + o, .02, k === 2 ? 3 : .7, .3, sfx)); }); [14, 16, 18, 21, 23, 25, 28].forEach((d, i) => bell(D(d), t + 1.5 + i * .09, .07, i * .2 - .6)); }),
    calm() { stopM = false; heat = 0; if (on) { volumes(vol); step = 0; bar = 0; next = Math.max(next, ac.currentTime + .1); } },
    meteor: ok((t, i) => { noise(t, .5, 3200, 700, 1.4, .12, sfx, 'bandpass', .5); bell(ladder(6 + i), t + .12, .14, Math.sin(i * 2) * .6); }),
    fail: ok(t => [9, 7, 4, 2].forEach((d, i) => harp(deg(THEMES[sky], d), t + i * .22, .15, sfx, 0, .6))),
  };
})();
