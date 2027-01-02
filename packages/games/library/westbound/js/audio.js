// Sound, all of it made here: the tunes in songs.js, the engine, and what happens on the road.
import { SONGS, SCALES } from './songs.js';
const { pow, max, min, floor, random } = Math;
export const DRUMS = { // kick, snare, hat, and something of the place's own
  four: ['x...x...x...x...', '....x.......x...', '..x...x...x...x.', '................'], rock: ['x.....x.x.......', '....x.......x..x', 'x.x.x.x.x.x.x.x.', '................'], swing: ['x.......x..x....', '....x.......x...', 'x..xx..xx..xx..x', '......s.......s.'],
  cumbia: ['x...x...x...x...', '......x.......x.', 'x.xxx.xxx.xxx.xx', '..s...s...s...s.'], break: ['x.x.......x.....', '....x..x.x..x...', 'x.x.x.x.x.x.x.x.', '..............s.'], davul: ['x..x..x.x..x....', '..........x...x.', 'x.x.xxx.x.x.xxx.', '....s.......s.ss'] };
const BASS = { octave: 'r.o.r.o.r.o.r.o.', drive: 'r.r.r.r.r.r.r.5.', walk: 'r..r..3.5..5..3.', tumbao: 'r.....5...o.....', drone: 'r.r...r.5...r...' };
const OSC = { brass: ['sawtooth', 9, 2600], reed: ['square', 6, 1900], organ: ['triangle', 5, 3400], flute: ['triangle', 12, 5200], pluck: ['square', 4, 3000], saw: ['sawtooth', 14, 3600] };
const AT = '1234567', UP = 'abcdefg', LOW = 'ABCDEFG';
// A tune as notes: [step, steps long, half tones above its root]. Used by the tests too.
export function score(song) {
  const sc = SCALES[song.scale], deg = (d) => sc[(d % 7 + 7) % 7] + 12 * floor(d / 7), out = { steps: 0, lead: [], chords: [] };
  for (const part of [song.A, song.B]) { const bars = part.m.split(' '); part.c.split(' ').forEach((c) => out.chords.push([0, 2, 4].map((k) => deg(+c - 1 + k)))); for (const bar of bars) { let last = null; for (let i = 0; i < bar.length; i++) { const ch = bar[i]; if (ch === '-') { if (last) last[1]++; continue; } last = null; if (ch === '.') continue; const d = AT.includes(ch) ? AT.indexOf(ch) : UP.includes(ch) ? 7 + UP.indexOf(ch) : LOW.indexOf(ch) - 7; out.lead.push(last = [out.steps + i, 1, deg(d)]); } out.steps += bar.length; } }
  return out;
}

export class Sound {
  constructor() { this.music = .6; this.sound = .8; this.want = null; }
  // Browsers only let a page make noise after a touch.
  start() {
    if (this.ac) { if (this.ac.state !== 'running') this.ac.resume(); return; } const C = globalThis.AudioContext || globalThis.webkitAudioContext; if (!C) return; const ac = this.ac = new C(), g = (v, to) => { const n = ac.createGain(); n.gain.value = v; n.connect(to); return n; };
    const out = ac.createDynamicsCompressor(); out.threshold.value = -14; out.ratio.value = 5; out.connect(ac.destination); this.gM = g(0, out); this.gS = g(0, out); this.duck = g(1, this.gM); this.levels();
    const d = ac.createDelay(1); d.delayTime.value = .24; this.echo = g(.3, d); const fb = g(.32, d); d.connect(fb); d.connect(this.duck);
    const n = ac.sampleRate, b = this.noise = ac.createBuffer(1, n, n), a = b.getChannelData(0); for (let i = 0; i < n; i++) a[i] = random() * 2 - 1;
    // The engine: two saws and the road's hiss, always running, silent when parked.
    const lp = this.lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400; this.eng = g(0, this.gS); lp.connect(this.eng); this.osc = [['sawtooth', 1], ['square', .5]].map(([t, k]) => { const o = ac.createOscillator(); o.type = t; o.frequency.value = 50; const q = g(.5 * k + .2, lp); o.connect(q); o.start(); return [o, k]; });
    const hiss = this.src(true), bp = this.bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = .5; this.wind = g(0, this.gS); hiss.connect(bp); bp.connect(this.wind); hiss.start(); const sq = this.src(true), sb = ac.createBiquadFilter(); sb.type = 'bandpass'; sb.frequency.value = 2100; sb.Q.value = 7; this.tyre = g(0, this.gS); sq.connect(sb); sb.connect(this.tyre); sq.start();
    this.timer = setInterval(() => this.ahead(), 60); if (this.want) this.play(this.want);
  }
  src(loop) { const s = this.ac.createBufferSource(); s.buffer = this.noise; s.loop = !!loop; return s; }
  levels() { if (!this.ac) return; const t = this.ac.currentTime; this.gM.gain.setTargetAtTime(this.music * .55, t, .05); this.gS.gain.setTargetAtTime(this.sound * .8, t, .05); }
  set(music, sound) { this.music = music; this.sound = sound; this.levels(); }
  sleep(yes) { if (this.ac) yes ? this.ac.suspend() : this.ac.resume(); }

  play(name) { this.want = name; if (!this.ac || this.name === name) return; this.name = name; const s = this.song = SONGS[name]; this.sc = score(s); this.i = 0; this.at = this.ac.currentTime + .12; this.len = 15 / s.bpm; this.byStep = new Map(this.sc.lead.map((n) => [n[0], n])); this.round = 0; }
  ahead() { const ac = this.ac; if (!this.song || ac.state !== 'running') return; if (this.at < ac.currentTime - .2) this.at = ac.currentTime + .05; while (this.at < ac.currentTime + .2) { this.step(this.i, this.at); this.at += this.len; if (++this.i >= this.sc.steps) { this.i = 0; this.round++; } } }
  tone(type, f, t, d, v, cut, to = this.duck, glide) { const ac = this.ac, o = ac.createOscillator(), g = ac.createGain(), q = ac.createBiquadFilter(); o.type = type; o.frequency.setValueAtTime(f, t); if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + d); q.type = 'lowpass'; q.frequency.setValueAtTime(cut, t); q.frequency.exponentialRampToValueAtTime(max(200, cut * .45), t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .008); g.gain.setValueAtTime(v, t + max(.01, d - .05)); g.gain.exponentialRampToValueAtTime(.0008, t + d + .07); o.connect(q); q.connect(g); g.connect(to); o.start(t); o.stop(t + d + .1); return o; }
  hit(t, d, v, type, f, q = 1, to = this.duck) { const ac = this.ac, s = this.src(), b = ac.createBiquadFilter(), g = ac.createGain(); b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0008, t + d); s.connect(b); b.connect(g); g.connect(to); s.start(t, random() * .8); s.stop(t + d + .02); }
  step(i, t) {
    const s = this.song, sc = this.sc, k = i % 16, bar = floor(i / 16), c = sc.chords[bar], f = (n) => 440 * pow(2, (s.root + n - 69) / 12), L = this.len, D = DRUMS[s.beat], thin = this.round % 3 === 2 && bar < 4, fill = bar % 8 === 7 && k > 11;
    if (D[0][k] === 'x' && !fill) this.tone('sine', 150, t, .13, .75, 900, this.duck, 42); if (!thin && (D[1][k] === 'x' || fill)) { this.hit(t, .15, fill ? .25 + (k - 12) * .05 : .34, 'highpass', 1500); this.tone('triangle', 210, t, .05, .2, 1800, this.duck, 130); } if (D[2][k] === 'x') this.hit(t, k % 4 === 2 ? .07 : .03, .11, 'highpass', 8200); if (D[3][k] === 's') this.tone('sine', s.beat === 'davul' ? 260 : 520, t, .07, .2, 3000, this.duck, s.beat === 'davul' ? 170 : 380);
    if (i % 128 === 0) this.hit(t, 1.1, .16, 'highpass', 5200);
    const b = BASS[s.bass][k]; if (b !== '.') { const n = c[0] + (b === 'o' ? 12 : b === '5' ? 7 : b === '3' ? c[1] - c[0] : 0) - 12; this.tone('sawtooth', f(n > -5 ? n - 12 : n), t, L * 1.5, .27, 620); }
    // Chords: stabs off the beat, and a quiet run of their notes above.
    if (s.beat === 'cumbia' || s.beat === 'swing' ? k % 8 === 4 || k % 8 === 6 : k === 0 || k === 6 || k === 10) for (const n of c) this.tone('sawtooth', f(n), t, L * (k ? 1.6 : 3.5), .05, 1500); if (k % 2 === 0) { const q = this.tone('square', f(c[[0, 1, 2, 1][k / 2 % 4]] + 12), t, L * .9, .028, 2600); void q; }
    const n = this.byStep.get(i); if (n && !thin) { const [type, det, cut] = OSC[s.lead], d = n[1] * L * (s.lead === 'pluck' ? .6 : .92), h = f(n[2] + 12); for (const e of [-det, det]) { const o = this.tone(type, h * pow(2, e / 1200), t, d, s.lead === 'flute' || s.lead === 'organ' ? .16 : .085, cut); if (n[1] > 3) { const v = this.ac.createOscillator(), g = this.ac.createGain(); v.frequency.value = 5.6; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(h * .008, t + d); v.connect(g); g.connect(o.frequency); v.start(t); v.stop(t + d + .1); } } this.tone(type, h, t, d * .7, .05, cut, this.echo); }
  }

  // Once a frame: how the car is going.
  drive(v, top, o = {}) { if (!this.ac) return; const t = this.ac.currentTime, x = v / top, gear = min(4, floor(x * 5.2)), r = x * 5.2 - gear, rev = o.idle ? .25 + (o.rev || 0) : .42 + min(1.25, r) * (.5 - gear * .035) + gear * .05 + (o.boost ? .22 : 0), f = 52 + rev * 158; for (const [q, k] of this.osc) q.frequency.setTargetAtTime(f * k, t, .045); this.lp.frequency.setTargetAtTime(320 + rev * 1250 + (o.boost ? 1100 : 0), t, .06); this.eng.gain.setTargetAtTime(o.off ? 0 : .085 + rev * .035, t, .08); this.wind.gain.setTargetAtTime(o.off ? 0 : x * x * .1 + (o.rough ? .16 * min(1, v / 30) : 0) + (o.boost ? .07 : 0), t, .08); this.bp.frequency.setTargetAtTime(o.rough ? 320 : 700 + x * 900, t, .1); this.tyre.gain.setTargetAtTime(o.off ? 0 : max(0, (o.hard || 0) - .8) * .22, t, .06); }
  quiet() { this.drive(0, 1, { off: true, idle: true }); }
  fx(k, n = 0) {
    if (!this.ac || this.ac.state !== 'running') return; const t = this.ac.currentTime, to = this.gS, b = (f, at, d, v = .16, type = 'square', cut = 4200, gl) => this.tone(type, f, t + at, d, v, cut, to, gl);
    if (k === 'token') { const f = 660 * pow(2, [0, 2, 4, 7, 9][(n - 1) % 5] / 12); b(f, 0, .05, .11); b(f * 1.5, .05, .11, .11); }
    else if (k === 'boost') { this.hit(t, .7, .4, 'bandpass', 900, .7, to); b(110, 0, .5, .2, 'sawtooth', 2600, 420); }
    else if (k === 'bump') { this.hit(t, .16, min(.7, .2 + n * .02), 'lowpass', 700, 1, to); b(120, 0, .1, .3, 'triangle', 900, 55); }
    else if (k === 'land') { this.hit(t, .2, .55, 'lowpass', 500, 1, to); this.hit(t, .18, .16, 'bandpass', 2300, 3, to); b(95, 0, .12, .35, 'triangle', 700, 40); }
    else if (k === 'wall') { this.hit(t, .35, .7, 'lowpass', 900, 1, to); b(90, 0, .22, .4, 'triangle', 900, 36); }
    else if (k === 'shave') { this.hit(t, .25, .2, 'bandpass', 2600, 1.5, to); b(880, .02, .05, .07); b(1320, .07, .08, .07); }
    else if (k === 'pass') this.hit(t, .22, .1, 'bandpass', 1500, 1.5, to);
    else if (k === 'count') b(n ? 880 : 440, 0, n ? .5 : .14, .2);
    else if (k === 'lap') [523, 659, 784].forEach((f, i) => b(f, i * .08, .1, .13));
    else if (k === 'gate') [523, 659, 784, 1047].forEach((f, i) => b(f, i * .06, .14, .14));
    else if (k === 'win') [523, 523, 523, 698, 880, 1047].forEach((f, i) => b(f, [0, .12, .24, .36, .54, .72][i], i === 5 ? .7 : .12, .15));
    else if (k === 'lose') [392, 349, 311, 262].forEach((f, i) => b(f, i * .2, .2, .13, 'triangle'));
    else if (k === 'tap') b(520, 0, .035, .08); else if (k === 'low') b(330, 0, .09, .12); else if (k === 'medal') [784, 988, 1175].slice(0, n).forEach((f, i) => b(f, i * .22, .2, .14));
  }
}
