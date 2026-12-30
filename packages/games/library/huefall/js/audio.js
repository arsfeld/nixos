// Every sound is synthesised, so there is nothing to download. Each world has its own key and mood.
{
  const HF = globalThis.HF;
  let ac, master, sfx, music, verb, noiseBuf, timer, step = 0, root = 57, mode = [0, 2, 4, 7, 9], on = { sfx: true, music: true };
  const KEYS = [ // root midi, scale, chord roots (scale-independent semitones)
    [57, [0, 2, 4, 7, 9], [0, -4, 5, -2]], [60, [0, 2, 4, 7, 9], [0, -3, 5, 7]], [52, [0, 3, 5, 7, 10], [0, 3, -2, 5]],
    [50, [0, 3, 5, 7, 10], [0, -4, 3, -2]], [55, [0, 2, 4, 7, 11], [0, 5, -3, 2]], [54, [0, 2, 4, 7, 9], [0, 5, -3, 7]],
  ];
  let chords = KEYS[0][2];
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

  function start() {
    if (ac) { if (ac.state !== 'running') ac.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { ac = new AC({ latencyHint: 'interactive' }); } catch { return; }
    master = ac.createDynamicsCompressor();
    master.threshold.value = -14; master.ratio.value = 4;
    master.connect(ac.destination);
    sfx = ac.createGain(); music = ac.createGain();
    sfx.gain.value = on.sfx ? 0.9 : 0; music.gain.value = on.music ? 0.34 : 0;
    sfx.connect(master); music.connect(master);
    // A synthetic hall
    const len = ac.sampleRate * 2.6, ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    verb = ac.createConvolver(); verb.buffer = ir;
    const wet = ac.createGain(); wet.gain.value = 0.5; verb.connect(wet);
    wet.connect(master);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const n = noiseBuf.getChannelData(0);
    for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
    ac.resume().catch(() => {});
    timer = setInterval(tick, 200);
  }
  const ready = () => ac && ac.state === 'running' && on.sfx;
  function tone(f, t, dur, vol, type = 'sine', dest = sfx, wet = 0.4, attack = 0.004) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest);
    if (wet) { const w = ac.createGain(); w.gain.value = wet; g.connect(w); w.connect(verb); }
    o.start(t); o.stop(t + dur + 0.05);
    return o;
  }
  // Glass: inharmonic partials
  const glass = (f, t, vol, dur = 0.7) => [[1, 1], [2.76, 0.42], [5.4, 0.2], [8.9, 0.08]].forEach(([m, a]) => tone(f * m, t, dur / Math.sqrt(m), vol * a, 'sine', sfx, 0.5, 0.001));
  function noise(t, dur, f, q, vol, type = 'bandpass', f2) {
    const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; s.loop = true; b.type = type; b.frequency.setValueAtTime(f, t); if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + dur); b.Q.value = q;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(0.04, dur / 3)); g.gain.setValueAtTime(vol, t + dur * 0.75); g.gain.linearRampToValueAtTime(0, t + dur);
    s.connect(b); b.connect(g); g.connect(sfx);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  // Slow generative score: a pad chord every eight seconds with sparse plucks from the world's scale.
  let nextNote = 0;
  function tick() {
    if (!ac || ac.state !== 'running' || !on.music) return;
    const now = ac.currentTime;
    if (nextNote < now) nextNote = now + 0.1;
    while (nextNote < now + 0.5) {
      const bar = step % 16;
      if (bar === 0) {
        const c = root + chords[(step / 16) % chords.length | 0];
        for (const [iv, v] of [[-12, 0.16], [0, 0.11], [7, 0.09], [mode[2] === 5 ? 3 : 4, 0.06], [14, 0.045]]) {
          for (const det of [-3, 3]) {
            const o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter();
            o.type = 'triangle'; o.frequency.value = hz(c + iv); o.detune.value = det;
            f.type = 'lowpass'; f.frequency.setValueAtTime(400, nextNote); f.frequency.linearRampToValueAtTime(1100, nextNote + 4); f.frequency.linearRampToValueAtTime(350, nextNote + 9);
            g.gain.setValueAtTime(0, nextNote); g.gain.linearRampToValueAtTime(v, nextNote + 2.6); g.gain.setValueAtTime(v, nextNote + 6); g.gain.linearRampToValueAtTime(0, nextNote + 10);
            o.connect(f); f.connect(g); g.connect(music); const w = ac.createGain(); w.gain.value = 0.35; g.connect(w); w.connect(verb);
            o.start(nextNote); o.stop(nextNote + 10.1);
          }
        }
      }
      const p = [0.75, 0, 0.3, 0.45, 0, 0.5, 0.25, 0.15][step % 8];
      if (Math.random() < p) {
        const m = root + 12 + mode[(Math.random() * mode.length) | 0] + (Math.random() < 0.35 ? 12 : 0);
        const v = 0.09 + Math.random() * 0.08;
        tone(hz(m), nextNote, 1.8, v, 'sine', music, 0.55, 0.006); tone(hz(m) * 2.001, nextNote, 0.7, v * 0.3, 'sine', music, 0.4, 0.003);
      }
      step++; nextNote += 0.5;
    }
  }

  const scaleNote = (i) => root + 12 + mode[((i % mode.length) + mode.length) % mode.length] + 12 * Math.floor(i / mode.length);
  HF.audio = {
    start,
    set(k, v) { on[k] = v; if (ac) { const g = k === 'sfx' ? sfx : music; g.gain.setTargetAtTime(v ? (k === 'sfx' ? 0.9 : 0.34) : 0, ac.currentTime, 0.08); } },
    world(i) { [root, mode, chords] = KEYS[i % KEYS.length]; },
    pause(p) { if (ac) (p ? ac.suspend() : ac.resume()).catch(() => {}); },
    pick() { if (!ready()) return; const t = ac.currentTime; glass(1250 + Math.random() * 120, t, 0.1, 0.35); noise(t, 0.09, 700, 1, 0.05, 'bandpass', 1500); },
    drop() { if (!ready()) return; const t = ac.currentTime; glass(840 + Math.random() * 60, t, 0.1, 0.3); tone(170, t, 0.09, 0.14); },
    nope() { if (!ready()) return; const t = ac.currentTime; tone(210, t, 0.11, 0.17, 'triangle', sfx, 0.1); tone(168, t + 0.085, 0.15, 0.17, 'triangle', sfx, 0.1); },
    // The gurgle climbs in pitch as the target fills, the way a real bottle does.
    pour(dur, from, to) {
      if (!ready()) return;
      const t = ac.currentTime, f = (v) => 380 + v * 210;
      noise(t, dur + 0.05, f(from) * 1.9, 3.5, 0.24, 'bandpass', f(to) * 1.9);
      noise(t, dur + 0.05, 2600, 0.8, 0.028);
      for (let k = 0; k < dur; k += 0.03 + Math.random() * 0.038) {
        const v = from + ((to - from) * k) / dur, o = tone(f(v) * (0.8 + Math.random() * 0.5), t + k, 0.075, 0.085 + Math.random() * 0.06, 'sine', sfx, 0.16, 0.006);
        o.frequency.exponentialRampToValueAtTime(f(v) * (1.3 + Math.random() * 0.7), t + k + 0.06);
      }
    },
    done(i) {
      if (!ready()) return;
      const t = ac.currentTime;
      noise(t + 0.17, 0.05, 420, 2, 0.35, 'bandpass', 180); tone(150, t + 0.17, 0.12, 0.3); // stopper goes in
      [0, 2, 4].forEach((d, k) => { const f = hz(scaleNote(i + d)); tone(f, t + 0.2 + k * 0.075, 1.3, 0.17, 'sine', sfx, 0.6); tone(f * 2, t + 0.2 + k * 0.075, 0.7, 0.07, 'sine', sfx, 0.6); });
    },
    reveal() { if (!ready()) return; const t = ac.currentTime; [7, 9, 12].forEach((d, k) => tone(hz(root + 24 + d), t + k * 0.05, 0.5, 0.05, 'sine', sfx, 0.8)); },
    win() {
      if (!ready()) return;
      const t = ac.currentTime;
      [0, 1, 2, 3, 4, 5, 7].forEach((d, k) => { const f = hz(scaleNote(d)); tone(f, t + k * 0.085, 1.6, 0.17, 'triangle', sfx, 0.6); glass(f * 2, t + k * 0.085, 0.045, 1); });
      [0, 4, 7, 12].forEach((d) => tone(hz(root + d), t + 0.62, 2.8, 0.12, 'triangle', sfx, 0.7, 0.03));
      noise(t + 0.55, 1.2, 3000, 0.5, 0.045, 'bandpass', 9000);
    },
    coin(k = 0) { if (!ready()) return; const t = ac.currentTime; tone(1320 * Math.pow(2, (k % 6) / 24), t, 0.09, 0.09, 'square', sfx, 0.2); tone(1760 * Math.pow(2, (k % 6) / 24), t + 0.05, 0.24, 0.075, 'square', sfx, 0.3); },
    tap() { if (!ready()) return; const t = ac.currentTime; tone(520, t, 0.07, 0.13, 'sine', sfx, 0.05); tone(780, t + 0.018, 0.06, 0.06, 'sine', sfx, 0.05); },
    whoosh() { if (!ready()) return; noise(ac.currentTime, 0.42, 300, 0.7, 0.1, 'bandpass', 1800); },
    fail() { if (!ready()) return; const t = ac.currentTime; [7, 5, 3, 0].forEach((d, k) => tone(hz(root + d), t + k * 0.13, 0.5, 0.13, 'triangle', sfx, 0.4)); },
  };
}
