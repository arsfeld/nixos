// Ties it together: the loop, going from place to place, the story, and what is saved.
import { T, U, loadModels, Post } from './render.js';
import { View } from './view.js';
import { Eye } from './camera.js';
import { Input } from './input.js';
import { UI } from './ui.js';
import { Audio } from './audio.js';
import { make, level, WORLDS, LEVELS } from './levels.js';
import { V, clamp, ss } from './solid.js';
import * as S from './save.js';
const $ = (q) => document.querySelector(q), { min, max, sin, cos, PI, exp } = Math, body = document.body;

class Game {
  constructor() {
    this.save = S.load(); this.opts = this.save.opts; this.held = false; this.mode = 'load'; const c = $('#stage'); Pace.three(T); this.r = new T.WebGLRenderer({ canvas: c, antialias: true, powerPreference: 'high-performance', alpha: false }); const r = this.r; r.outputColorSpace = T.LinearSRGBColorSpace; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.info.autoReset = true;
    this.input = new Input(c, { stick: $('#stick'), jump: $('#jump'), dash: $('#dash') }); this.inp = { move: new V(), raw: this.input.raw, jump: false, jumpP: false, dashP: false }; this.audio = new Audio(this); this.ui = new UI(this); this.iris = { k: 0, v: 0, to: 0, then: null };
    const kind = (k) => { body.classList.toggle('touch', k === 'touch'); if (this.ui.talk) this.ui.say(this.ui.talk.o, this.ui.talk.i); }; kind(this.input.kind); this.input.onKind = kind; this.input.onAny = () => this.audio.start(); this.input.onCentre = () => this.eye?.behind(this.w.h); this.input.onPause = () => this.back();
    $('#toPause').onclick = () => this.back(); $('#toMap').onclick = () => { this.audio.start(); this.ui.chart(); }; $('#play').onclick = () => { this.audio.start(); this.begin(); }; $('#opts').onclick = () => { this.audio.start(); this.ui.options(); }; $('#skip').onclick = (e) => { e.stopPropagation(); this.tell?.end(); }; $('#tale').onclick = () => { this.audio.start(); this.tell?.next(); };
    addEventListener('keydown', (e) => { if (e.repeat) return; this.audio.start(); if (this.tell && ['Space', 'Enter', 'KeyZ'].includes(e.code)) { e.preventDefault(); this.tell.next(); } else if (this.mode === 'title' && !this.ui.sheetOn && e.code === 'Enter' && document.activeElement === body) $('#play').click(); }); addEventListener('pointerup', () => this.audio.start(), true);
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.mode === 'play' && !this.ui.sheetOn && !this.tell && this.w.h.st !== 'win') this.ui.pause(); this.last = 0; });
    addEventListener('sync:newer', (e) => { e.preventDefault(); Object.assign(this.save, S.load()); this.opts = this.save.opts; this.tune(); this.dress(); });
    addEventListener('resize', () => this.size()); Pace.on(() => this.size()); this.boot();
  }
  async boot() {
    const bar = $('#load i'), k = (x) => (bar.style.transform = `scaleX(${x})`); k(.12); const t = setInterval(() => k(min(.8, (this.lk = (this.lk || .12) + .07))), 120); await Promise.all([loadModels('models.bin'), document.fonts.load('40px "Bagel Fat One"'), document.fonts.load('600 17px Figtree')]); clearInterval(t); k(.9); await new Promise((f) => setTimeout(f, 30));
    this.view = new View(this.r); this.eye = new Eye(); this.post = new Post(this.r); this.size(); this.dress(); this.tune(); this.load('home'); this.title(true); $('#load').remove(); requestAnimationFrame((t) => this.frame(t));
  }
  size() { const W = innerWidth, H = innerHeight, d = Pace.dpr(2), r = this.r; r.setPixelRatio(d); r.setSize(W, H, false); if (!this.view) return; const p = this.post; p.on = !Pace.light; p.size(Math.floor(W * d), Math.floor(H * d)); U.uPost.value = p.on ? 1 : 0; this.view.mats.wet.blendDstAlpha = p.on ? T.OneMinusSrcAlphaFactor : T.OneFactor; const c = this.view.cam; c.aspect = W / H; this.eye.tall = W < H; this.eye.near = H < 520 ? .88 : 1; this.eye.fov = W < H ? 62 : 52; c.fov = this.eye.fov; c.updateProjectionMatrix(); }
  tune() { this.audio.volumes(); if (this.eye) this.eye.auto = [.55, 1.35, 2.3][this.opts.turn]; }
  dress() { this.view?.hero.colour(S.SCARVES[this.save.scarf]?.[1] ?? 0xf2a03d); }
  keep() { S.store(this.save); }
  hold(on) { this.held = on; if (on) this.input.clear(); this.input.on = !on && this.mode === 'play' && !this.tell; this.audio.duck(on ? .45 : 1); }
  set(m) { this.mode = m; body.dataset.s = m; $('#title').hidden = m !== 'title'; $('#keys').hidden = m !== 'play'; this.input.on = m === 'play' && !this.held && !this.tell; if (m !== 'play') this.input.clear(); }
  back() { if (this.ui.sheetOn) { if (this.ui.shut) this.ui.close(); return; } if (this.tell) return this.tell.end(); if (this.mode === 'play' && this.iris.to === 1 && this.w.h.st !== 'win') this.ui.pause(); }

  // ——— from place to place ———
  load(id, o = {}) {
    const s = this.save, w = (this.w = make(id, id === 'home' ? { open: S.openWorlds(s), beaten: S.beaten(s), ended: s.seen.end, ...o } : o)); w.running = true; this.view.load(w); this.eye.shot = null; this.eye.snap(w.h); this.ui.start(w); this.over = null; this.audio.voices = S.beaten(s).length; for (let i = 0; i < 20; i++) { w.step(1 / 60, this.inp); } w.events.length = 0; w.time = 0; this.eye.update(w, 1 / 60, this.inp, this.view.cam); this.view.hero.fresh = true;
  }
  song(w) { return w.id === 'home' ? 'home' : w.id === 'nb' ? 'final' : w.boss ? 'boss' : w.trial ? 'trial' : w.themeName; }
  // The picture closes to a dot and opens on somewhere else.
  wipe(f, slow = 1) { const i = this.iris; i.to = 0; i.v = 2.9 * slow; i.then = f; }
  enter(id, { again } = {}) {
    if (this.leaving) return; this.leaving = true; this.set('go'); this.audio.sfx('go'); this.ui.hush(); this.wipe(() => { this.leaving = false; $('#card').className = ''; if (id === 'home') return this.home(); this.load(id); this.set('play'); this.iris.to = 1; const w = this.w; this.audio.music(this.song(w)); if (!again) { const h = w.h, f = this.eye.fwd.clone(); if (!w.boss) this.eye.shot = { p: h.p.clone().addScaledVector(h.up, 7.5).addScaledVector(f, -15), at: h.p.clone().addScaledVector(f, 5), k: 1, t: 0, hold: .5, ease: 1.9 }; const l = w.level; this.ui.card(l.name, w.trial ? w.trial.text : WORLDS.find((q) => q.id === l.world).name, w.trial ? 3.8 : 2.8); } });
  }
  home() {
    const s = this.save, b = S.beaten(s), hang = b.find((q) => !s.seen['hung.' + q]); this.load('home', hang ? { beaten: b.slice(0, -1) } : {}); this.audio.music('home'); this.iris.to = 1; if (hang && b.length === 6 && !s.seen.end) { s.seen['hung.' + hang] = 1; return this.ending(); } this.set('play'); if (hang) { s.seen['hung.' + hang] = 1; this.keep(); this.hang(hang, b.length); } else this.news();
  }
  news() { const s = this.save, n = S.openWorlds(s).filter((q) => q !== 'meadow' && !s.seen['open.' + q]); if (!n.length) return; for (const q of n) s.seen['open.' + q] = 1; this.keep(); const w = WORLDS.find((q) => q.id === n.at(-1)); this.audio.sfx('unlock'); this.ui.card(w.name, 'A new ring has opened', 3.4); const d = this.w.things.find((t) => t.kind === 'door' && t.world === w.id); if (d) this.eye.shot = { p: d.p.clone().addScaledVector(d.up, 3.4).addScaledVector(d.fwd, -7.5), at: d.p.clone().addScaledVector(d.up, 1.8), up: d.up.clone(), t: 0, hold: 2.4, ease: 2.6 }; }
  title(first) {
    this.ui.hush(); const go = () => { if (!first) this.load('home'); const w = this.w, h = w.h, f = w.spot.fwd.clone(), x = new V().crossVectors(f, h.up); h.face.copy(f).multiplyScalar(-1).addScaledVector(x, .35).normalize(); w.h.near = null; this.set('title'); this.audio.music('title'); this.iris.to = 1; const at = h.p.clone(), up = h.up.clone(); this.eye.shot = { k: 1, t: 0, p: new V(), at: new V(), move: (s) => { const tall = innerWidth < innerHeight, a = sin(s.t * .16) * .09 + (tall ? .3 : .3), d = tall ? 5.9 : 4.9; s.p.copy(at).addScaledVector(f, -cos(a) * d).addScaledVector(x, sin(a) * d).addScaledVector(up, tall ? 1.5 : 1.35); s.at.copy(at).addScaledVector(up, tall ? 1.75 : 1.5).addScaledVector(x, tall ? .25 : -1.45); } }; }; first ? go() : this.wipe(go);
  }
  begin() {
    if (this.leaving) return; if (!this.save.seen.intro) { this.leaving = true; this.audio.sfx('go'); this.wipe(() => { this.leaving = false; this.intro(); }); return; } this.audio.sfx('go'); this.set('play'); this.audio.music('home'); this.eye.snap(this.w.h, this.eye.fwd); this.eye.shot.move = null; this.eye.shot.hold = this.eye.shot.t; this.eye.shot.ease = 2.4; this.news();
  }

  // ——— the story ———
  // pages: [what is said, where the camera is, what happens]
  story(pages, done) {
    this.set('tale'); $('#tale').hidden = false; let i = -1; const show = () => { const [text, shot, act] = pages[i]; const p = $('#tale p'), q = p.cloneNode(); q.textContent = text; p.replaceWith(q); act?.(); const s = typeof shot === 'function' ? shot() : shot; if (s) { const old = this.eye.shot; this.eye.shot = { k: 1, t: 0, ...s }; void old; } };
    this.tell = { t: 0, next: () => { if (this.tell.t < .35) return; this.tell.t = 0; if (++i >= pages.length) return this.tell.end(); show(); }, end: () => { const d = this.tell.done; if (d) return; this.tell.done = 1; this.wipe(() => { this.tell = null; $('#tale').hidden = true; this.eye.shot = null; done(); }, 1.2); } }; this.tell.t = 1; this.tell.next();
  }
  // A camera that drifts from a to b, looking at `at`; all three as [side, up, along] from the top of the home world.
  drift(a, b, at, time = 9) { const q = ([x, y, z]) => new V(x, 12 + y, z), A = q(a), B = q(b), C = q(at); return { p: A.clone(), at: C, up: new V(0, 1, 0), move: (s) => s.p.copy(A).lerp(B, ss(-.3, 1.15, s.t / time)) }; }
  intro() {
    this.load('home', { intro: 1, beaten: [] }); const w = this.w, h = w.h; this.audio.voices = 6; this.audio.music('title'); this.iris.to = 1; const pica = w.things.find((t) => t.name === 'Pica'); pica.gone = true;
    this.story([
      ['Every little world keeps its place in the sky by ear.', this.drift([-20, 6, -34], [-10, 4, -28], [0, -3, 0], 12)],
      ['At the Belfry hung the Carillon: six bells, each with a world of its own to call round.', this.drift([5, 7.2, -11], [-4, 7.6, -10], [0, 6.6, 0]), () => this.audio.sfx('rung', { n: 0 })],
      ['One evening, Madame Pica came visiting. She had always liked things that shine.', this.drift([-4.4, 7.6, -8], [-2.6, 7.3, -7], [0, 7, 0], 7), () => { pica.gone = false; pica.p.set(-1.6, 12 + 5.7, -2); this.audio.sfx('caw'); }],
      ['By morning there was no sound at all, and the little worlds had begun to wander.', this.drift([8, 6.4, -12], [12, 9, -20], [0, 5.4, 0], 12), () => { for (const t of w.things) if (t.kind === 'hung') { this.view.fx.sparks(t.p, 9, 0xffe9a0, 3); t.gone = true; } pica.gone = true; this.audio.voices = 0; this.audio.music(null, 1.6); }],
      ['Tansy was only the bell keeper\u2019s apprentice. She was also the only one who could jump that far.', () => { const f = this.eye.fwd.clone(), x = new V().crossVectors(f, h.up); h.face.copy(f).negate(); return { p: h.p.clone().addScaledVector(f, -3.4).addScaledVector(h.up, .8).addScaledVector(x, .9), at: h.p.clone().addScaledVector(h.up, .85), up: h.up.clone() }; }, () => this.audio.music('meadow')],
    ], () => { this.save.seen.intro = 1; this.keep(); this.leaving = false; this.load('m1'); this.set('play'); this.iris.to = 1; this.audio.music('meadow'); this.ui.card(this.w.level.name, 'The Long Meadow', 2.8); });
  }
  hang(id, n) { // one more bell on its hook
    const w = this.w, a = (n - 1) / 6 * 2 * PI, p = new V(-sin(a) * 1.05, 12 + 6.05, -cos(a) * 1.05), W = WORLDS.find((q) => q.id === id); let rung = false; this.input.on = false; this.cut = 1; this.eye.shot = { ...this.drift([-3, 7, -8.5], [1, 6.8, -7.4], [0, 6.5, 0], 5), t: 0, k: 1, hold: 4.2, ease: 2, move: ((m) => (s) => { m(s); if (s.t > 1 && !rung) { rung = true; w.things.push({ kind: 'hung', p, up: new V(0, 1, 0), q: w.things.find((t) => t.kind === 'door').q.clone().identity(), ph: n }); this.view.fx.sparks(p, 30, 0xffdf80, 5, .3); this.view.fx.ring(p, new V(0, 1, 0), { r: [.3, 5], col: 0xfff0b0, life: 1 }); this.audio.sfx('bell'); this.audio.voices = n; this.ui.card(`${n} of 6`, `The bell from ${W.name.replace(/^The /, 'the ')} is home`, 3.4); } })(this.drift([-3, 7, -8.5], [1, 6.8, -7.4], [0, 6.5, 0], 5).move), then: () => { this.cut = 0; this.set('play'); this.news(); } };
    const mv = this.eye.shot.move; this.eye.shot.move = (s) => mv(s);
  }
  ending() {
    const s = this.save; this.load('home', { ended: 1, intro: 2 }); const w = this.w, h = w.h, pica = w.things.find((t) => t.name === 'Pica'); this.audio.voices = 6; this.audio.music('home'); this.iris.to = 1; const sky = this.drift([-16, 8, -30], [-24, 13, -40], [0, -2, 0], 16);
    this.story([
      ['Six bells, back on six hooks.', this.drift([-4, 7, -10], [4, 7.4, -9], [0, 6.5, 0]), () => this.audio.sfx('bell')],
      ['Nobody had ever asked Pica why she took them. So Tansy did.', () => { const f = pica.fwd, x = new V().crossVectors(f, pica.up); return { p: pica.p.clone().addScaledVector(f, 5.2).addScaledVector(pica.up, 1.9).addScaledVector(x, 1.2), at: pica.p.clone().addScaledVector(pica.up, 1.2), up: pica.up.clone() }; }, () => this.audio.sfx('caw', { v: .5 })],
      ['She had only ever heard them from a long way off. She had wanted to know what they sounded like up close.', () => { const f = pica.fwd, x = new V().crossVectors(f, pica.up); return { p: pica.p.clone().addScaledVector(f, 3.4).addScaledVector(pica.up, 1.9).addScaledVector(x, -1.1), at: pica.p.clone().addScaledVector(pica.up, 1.5), up: pica.up.clone() }; }],
      ['You can hear them best from the grass just outside the door, it turns out. There is plenty of room.', () => { const f = this.eye.fwd.clone(), x = new V().crossVectors(f, h.up); h.face.copy(f).negate(); return { p: h.p.clone().addScaledVector(f, -4.4).addScaledVector(h.up, 1).addScaledVector(x, -1), at: h.p.clone().addScaledVector(h.up, 1.3), up: h.up.clone() }; }],
      ['And all the little worlds went round in time.', sky, () => this.audio.sfx('rung', { n: 1 })],
    ], () => { s.seen.end = 1; this.keep(); this.load('home'); this.set('play'); this.iris.to = 1; const n = S.bells(s), all = LEVELS.length * 3; this.ui.card('The end', n < all ? `${all - n} bells are still out there. Thank you for playing.` : 'Every last bell is home. Thank you for playing.', 6); });
  }

  // ——— what happened ———
  happen(e) {
    const w = this.w, h = w.h, a = this.audio, n = e.name; this.view.on(e); this.ui.on(e, w); const far = e.p && e.p !== h.p ? e.p.distanceTo(h.p) : 0, v = clamp(1.25 - far / 20), own = clamp(1 - far / 40, .4);
    switch (n) {
      case 'step': a.sfx('step', { mat: h.g?.mat, wet: h.wet, v: min(1, .45 + e.run * .5) }); break; case 'land': a.sfx('land', { k: e.hard }); break; case 'berry': a.sfx('berry', { n: e.n }); break; case 'chime': a.sfx('chime', { n: e.got }); break; case 'progress': if (e.need > 1 && e.need < 10 && !w.things.some((t) => t.tag === e.tag && ['chime', 'orb', 'pad'].includes(t.kind))) a.sfx('progress', { n: e.got }); break; case 'roar2': case 'bossin': a.sfx('roar'); break; case 'talk': case 'hush': case 'door': case 'undoor': case 'puffs': break; case 'done': if (e.tag !== 'boss') setTimeout(() => a.sfx('done'), 180); break; case 'appear': if (e.o.kind !== 'berry' && !e.o.type) a.sfx('appear', { v: own }); break;
      case 'power': case 'drum': case 'beat': a.sfx(n, { ...e, v: n === 'beat' ? 1 : own }); break; default: a.sfx(n, { v: ['bell', 'hidden', 'bosshit', 'bossdown', 'toot', 'orb', 'pad', 'lantern', 'peg'].includes(n) ? 1 : v });
    }
    switch (n) {
      case 'door': if (e.o.open) { h.v.set(0, 0, 0); this.ui.world(e.o.world); } else { const q = WORLDS.find((q) => q.id === e.o.world); this.ui.toast(`${q.name} opens at ${q.need} bells`); a.sfx('no'); } break;
      case 'back': this.eye.snap(h, w.spot.fwd); this.iris.to = 1; break; case 'again': if (w.trial) this.fail(w.trial.kind === 'survive' ? 'Swept off your feet' : 'Out of breath'); else if (w.level.boss && !this.save.seen['tip.' + w.id]) { this.save.seen['tip.' + w.id] = 1; } break; case 'faint': case 'lost': this.fell = 1; break; case 'hurt': case 'thump': try { if (this.opts.shake && this.input.kind === 'touch') navigator.vibrate?.(n === 'hurt' ? 45 : 18); } catch {} break;
      case 'arrive': if (w.trial?.kind === 'ribbon' && w.berries < w.trial.need) this.fail(`${w.berries} of ${w.trial.need}`); break;
      case 'bossin': { const b = w.boss, d = h.p.clone().sub(b.p); d.addScaledVector(b.up, -d.dot(b.up)).normalize(); this.ui.card(w.level.name, '', 2.4); this.eye.shot = { p: b.p.clone().addScaledVector(d, 7).addScaledVector(b.up, 2.6), at: b.p.clone().addScaledVector(b.up, 1.5), up: b.up.clone(), t: 0, hold: 1.5, ease: 4 }; break; }
      case 'bossdown': a.music(null, 1.2); break; case 'bell': this.win(e); break;
    }
  }
  fail(why) { if (this.over || this.w.h.st === 'win') return; this.over = { t: 0, fail: why }; }
  win() {
    const w = this.w, h = w.h, f = this.eye.fwd; h.face.copy(f).negate().addScaledVector(h.up, f.dot(h.up)).normalize(); const x = new V().crossVectors(h.face, h.up); this.over = { t: 0 }; body.dataset.s = 'won'; this.audio.music(null, .3); this.ui.hush(); $('#keys').hidden = true; this.input.clear(); this.input.on = false; const at = h.p.clone().addScaledVector(h.up, .95); this.eye.shot = { p: h.p.clone().addScaledVector(h.face, 4.1).addScaledVector(h.up, 1.35).addScaledVector(x, .8), at, up: h.up.clone(), t: 0, ease: 3.2 };
    const s = this.save, l = w.level, was = S.openWorlds(s).length, sc = S.SCARVES.filter((q) => S.berries(s) >= q[2]).length, r = S.record(s, l, { second: l.special ? w.hits === 0 : w.got.hidden, time: w.time, berries: w.berries }); r.news = []; const now = S.openWorlds(s); if (now.length > was) r.news.push(`${WORLDS[now.length - 1].name} is open`); const t = l.world && WORLDS.find((q) => q.id === l.world).levels; if (r.first && t.indexOf(l) === 1) r.news.push(`A trial is open: ${t[3].name}`); if (r.first && t.indexOf(l) === 2) r.news.push('The bell thief has been found'); const sn = S.SCARVES.filter((q) => S.berries(s) >= q[2]); if (sn.length > sc) r.news.push(`New scarf: ${sn.at(-1)[0]}. Put it on from the star chart.`); this.keep(); this.over.r = r;
  }

  // ——— the loop ———
  frame(now) {
    requestAnimationFrame((t) => this.frame(t)); const raw = this.last ? (now - this.last) / 1000 : 1 / 60; this.last = now; Pace.tick(raw); const dt = clamp(raw, .001, .05), w = this.w, I = this.input, inp = this.inp, h = w.h; I.read(dt); this.pads(dt);
    if (this.tell) this.tell.t += dt; const play = this.mode === 'play' && I.on && !this.cut;
    if (!this.held) {
      if (play) { const o = this.opts; if (I.look.x || I.look.y) this.eye.steer(I.look.x, I.look.y * (o.invert ? -1 : 1)); inp.jump = I.jump; inp.jumpP ||= I.jumpP; inp.dashP ||= I.dashP; } else { inp.jump = inp.jumpP = inp.dashP = false; } I.jumpP = I.dashP = false; I.look.x = I.look.y = 0; const off = !play || (this.eye.shot?.k > .55 && !this.over);
      const n = max(1, Math.ceil(dt / .0172)), d = dt / n; for (let i = 0; i < n; i++) { if (off) inp.move.set(0, 0, 0); else this.eye.aim(I.raw.x, I.raw.y, h.up, inp.move); w.step(d, inp); const ev = w.events.splice(0); for (const e of ev) this.happen(e); if (this.w !== w) return; }
      w.running = !this.over && !(this.eye.shot?.k > .55); if (!this.opts.shake) this.view.shake = 0; this.eye.update(w, dt, inp, this.view.cam); this.view.draw(w, this.eye, dt); for (const e of w.events.splice(0)) this.happen(e); this.ui.frame(w, dt); this.beat(w);
      if (w.trial?.kind === 'rush' && w.time > w.trial.limit) this.fail('Out of time'); if (h.st === 'dead' && !this.over && h.t > (h.hp > 0 ? 1.05 : 1.1)) this.iris.to = 0, this.iris.v = 3.6; if (this.over) this.finish(dt);
    }
    this.wink(dt); Pace.shadows(this.r); this.post.render(this.view.scene, this.view.cam);
  }
  beat(w) { const k = Math.floor(w.t / 1.7), q = (w.t % 1.7) / 1.7; if (w.hasBeat === undefined) w.hasBeat = w.solids.some((s) => s.beat !== undefined); if (!w.hasBeat) return; const n = q > .88 ? 3 : q > .76 ? 2 : q > .64 ? 1 : 0; if (this.tk !== k * 4 + n) { this.tk = k * 4 + n; if (n) this.audio.sfx('tick', { n: 0 }); else this.audio.sfx('tick', { n: 1, v: 1.6 }); } }
  finish(dt) { const o = this.over; o.t += dt; if (o.done) return; if (o.fail) { if (o.t > .5) { o.done = 1; this.audio.music(null, .5); this.ui.failed(this.w, o.fail); } } else if (o.t > 2.7) { o.done = 1; this.ui.result(this.w, o.r); } }
  wink(dt) { const i = this.iris; if (i.k !== i.to) { const s = (i.to ? 2.2 : i.v || 2.9) * dt; i.k = i.to > i.k ? min(i.to, i.k + s) : max(i.to, i.k - s); } const R = Math.hypot(innerWidth, innerHeight) * .52, k = i.k * i.k * (3 - 2 * i.k); const px = i.k >= 1 ? 9999 : k * R; if (px !== this.px) { $('#iris').style.setProperty('--k', px + 'px'); $('#iris').style.display = px === 9999 ? 'none' : ''; this.px = px; } if (i.k === 0 && i.then) { const f = i.then; i.then = null; i.v = 2.9; f(); this.last = 0; } }
  pads(dt) { const p = navigator.getGamepads && [...navigator.getGamepads()].find((g) => g?.connected && g.buttons.length > 3); if (!p) return; const B = (i) => !!p.buttons[i]?.pressed, x = B(15) - B(14) || (Math.abs(p.axes[0]) > .55 ? Math.sign(p.axes[0]) : 0), y = B(13) - B(12) || (Math.abs(p.axes[1]) > .55 ? Math.sign(p.axes[1]) : 0), a = B(0), b = B(1), on = this.ui.sheetOn || this.mode === 'title'; if (on) { if ((x || y) && !(this.pw > 0)) { this.ui.nudge(x, x ? 0 : y); this.pw = this.pw === undefined || this.pw === 0 ? .32 : .16; } if (!x && !y) this.pw = 0; else this.pw -= dt; if (a && !this.pa) { const e = document.activeElement; if (e && e !== body && e.click) e.click(); else this.ui.nudge(0, 1); } if (b && !this.pb && this.ui.shut) this.ui.close(); } else if (this.tell && a && !this.pa) this.tell.next(); this.pa = a; this.pb = b; }
}
globalThis.moonhare = new Game();
