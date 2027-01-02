// Keeps the 3D games smooth on slow screens. Every game asks it how sharp to draw and tells it how
// long each frame took; when frames come late it asks for fewer pixels and cheaper shadows. What
// worked is remembered for each game in this browser, so the next visit starts smooth. A graphics
// chip known to be slow starts there the first time too. A fast device keeps every pixel.
// A slow one that still cannot keep up draws to an even beat, every 2nd or 3rd refresh of the
// screen: 30 frames evenly apart look smoother than 40 that come when they can.
//
//   Pace.dpr(cap)      the pixel ratio to draw at now, never above cap
//   Pace.on(f)         f runs when that has changed: resize there
//   Pace.tick(dt)      once for each frame drawn, with the seconds since the last one, not clamped
//   Pace.light         draw the costly extras less often, or not at all
//   Pace.weak          the same, but fixed when the page opens: for what cannot change afterwards
//   Pace.map(n)        the size for a shadow map that is n on a fast device
//   Pace.three(THREE)  before the first render: gives a slow chip a shadow that reads 4 points, not 17 or more
//   Pace.shadows(r)    before each render whose shadows always move: 30 times a second when light
//   Pace.noise(THREE)  null, or for a slow chip { value, glsl }: a texture for the uniform uVn and a
//                      vn(vec2) that reads it once, in place of value noise worked out from 4 hashes
//
// How each game really ran (frame times, pixel ratio, screen size, graphics chip) goes to
// /api/pace once a minute and on leaving, with nothing about who is playing: see server.py.
{
  const SCALE = [1, .85, .72, .6, .5], LEAST = .75; // of the full pixel ratio, and never below LEAST
  const LATE = .0186; // a 60 Hz frame and a little: 90 Hz screens that manage 45 are late too
  const WEAK = /Mali-(4\d\d|T\d|G(31|51|52|57|310)\b)|Adreno \(TM\) ([2-5]\d\d|6[01]\d)\b|PowerVR.*\bG[ET]\d|SwiftShader|llvmpipe/;
  const BUDGET = 1.25e6; // pixels a weak chip can fill 60 times a second in these games

  const KEY = 'pace.' + location.pathname.split('/')[1];
  const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, v); } catch {} };

  function chip() {
    let name = read('pace.gpu');
    if (name === null) {
      try {
        const gl = document.createElement('canvas').getContext('webgl2'), x = gl.getExtension('WEBGL_debug_renderer_info');
        name = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); gl.getExtension('WEBGL_lose_context')?.loseContext();
      } catch { name = ''; }
      write('pace.gpu', name);
    }
    return name;
  }

  let cap = 2, level = -1, weak = false, tell = () => {}, drawn = -1, grain;
  let beat = 0, hz = 1 / 60; // seconds from one frame to the next when held to a beat, and from one refresh to the next
  const full = () => Math.min(devicePixelRatio || 1, cap), at = (l) => Math.max(Math.min(full(), LEAST), full() * SCALE[l]);
  const today = () => Math.floor(Date.now() / 864e5);

  function start() {
    if (level >= 0) return;
    const slow = WEAK.test(chip()); let was = null; try { was = JSON.parse(read(KEY)); } catch {}
    level = 0; if (slow) while (level < SCALE.length - 1 && innerWidth * innerHeight * at(level) ** 2 > BUDGET) level++;
    if (SCALE[was?.level]) level = Math.max(level, was.day < today() ? was.level - 1 : was.level); // once a day, see if sharper will do
    weak = slow || was?.level >= 2; if (weak && was?.beat > LATE && was.beat < .07) beat = was.beat;
  }
  function set(l) { if (l === level) return; level = l; skip = 12; moves.push(l); tell(); }

  // For the report: how many frames took each whole number of milliseconds, and the time scripts took.
  const born = performance.now(); let hist = new Uint32Array(200), hitches = 0, script = 0, due = 15, moves = [];
  // Of a game that only manages gaps of 22 and 33 ms, the screen refreshes every 11.
  const raf = window.requestAnimationFrame; let ran = -1e9, seen = 0, gaps = [];
  window.requestAnimationFrame = (f) => raf.call(window, function go(t) {
    if (t !== seen) { if (t - seen > 4) gaps.push(t - seen); seen = t; if (gaps.length >= 120) { gaps.sort((a, b) => a - b); const g = gaps[6], i = gaps.findIndex((x) => x > g + 4); hz = (i < 0 || i > 113 ? g : Math.min(g, gaps[i + 6] - g)) / 1000; gaps = []; } }
    if (beat && t !== ran && t - ran < (beat - hz / 2) * 1000) return raf.call(window, go); // not this refresh
    ran = t; const a = performance.now(); try { f(t); } finally { script += performance.now() - a; }
  });
  function report() {
    const n = hist.reduce((a, b) => a + b, 0); if (n < 120) return; let k = 0, sum = 0; const q = {};
    hist.forEach((c, ms) => { for (const p of [50, 95, 99]) if (k < n * p / 100 && k + c >= n * p / 100) q['p' + p] = ms; k += c; sum += c * ms; });
    const body = JSON.stringify({ game: KEY.slice(5), frames: n, mean: +(sum / n).toFixed(1), ...q, script: +(script / n).toFixed(2), hitches, beat: Math.round(beat * 1000), hz: Math.round(1 / hz), level, moves, weak, dpr: +at(level).toFixed(2), full: +full().toFixed(2), screen: [innerWidth, innerHeight], chip: chip(), cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory });
    hist = new Uint32Array(200); script = hitches = 0; moves = []; navigator.sendBeacon?.('/api/pace', new Blob([body], { type: 'application/json' }));
  }
  addEventListener('pagehide', report);

  // Fewer pixels only help if pixels are what takes the time. A change that buys nothing (a phone
  // saving its battery draws 30 a second whatever is asked of it) is taken back.
  let times = [], skip = 60, tried = null, wasted = 0, good = 0, rest = 0, wait = 30, kept = -1;
  const keep = () => { const k = level + beat; if (kept !== k) { kept = k; write(KEY, JSON.stringify({ level, day: today(), beat: beat || undefined })); } };

  // Fewer pixels can do no more. If more than a fifth of the frames miss a refresh, wait for the one
  // most of them make. Now and then see whether a quicker beat will do, less often each time.
  let count = 0, missed = 0, calm = 0, trust = 20, trial = false;
  function settle(slow) { if (!weak && level < 2) return; const b = Math.ceil(slow / hz - .3) * hz; if (b > LATE && b > hz * 1.5) { beat = Math.min(b, Math.max(.05, hz * 2)); count = missed = calm = 0; } }
  function hold(dt) {
    count++; calm += dt; if (dt > beat + hz / 2) missed++; if (count < 60) return; const late = missed / count; count = missed = 0;
    if (late > .25) { calm = 0; if (trial || beat + hz < .068) beat += hz; trial = false; }
    else if (late > .05) calm = 0; else if (calm > trust) { calm = 0; trust *= 2; trial = true; beat -= hz; if (beat < hz * 1.5 || beat < LATE) beat = 0, trial = false; }
    if (!trial) keep();
  }
  function tick(dt) {
    if (dt >= .2 && dt < 2 && !document.hidden) hitches++; if (!(dt > 0) || dt >= .2 || document.hidden) return; start(); hist[Math.round(dt * 1000)]++;
    if (performance.now() - born > due * 1000) { due += 60; report(); }
    if (beat) return hold(dt); if (rest > 0) rest -= dt; if (skip > 0) { skip--; return; }
    times.push(dt); if (times.length < 45) return;
    const mean = times.sort((a, b) => a - b).slice(0, 40).reduce((s, t) => s + t, 0) / 40, slow = times[35]; times = []; // a hitch is not a slow screen
    if (rest > 0) { if (mean > LATE) settle(slow); return; }
    if (tried) { if (mean > tried.mean * .93) wasted += tried.steps; else { wasted = 0; good = level; } tried = null; }
    else if (!wasted) good = level;
    if (mean <= LATE) { wasted = 0; return keep(); }
    let next = level; const steps = mean > .03 ? 2 : 1; while (next < SCALE.length - 1 && next - level < steps && at(next + 1) < at(next)) next++;
    if (wasted >= 2 || wasted && next === level) { wasted = 0; rest = wait; wait *= 4; set(good); return keep(); }
    if (next === level) { settle(slow); return keep(); }
    tried = { mean, steps: next - level }; set(next);
  }

  // Four readings blended, in place of 17 or 21: from a map half the size the edge is as soft.
  const SOFT = `vec2 q = shadowCoord.xy * shadowMapSize - 0.5, f = fract( q ), e = 1.0 / shadowMapSize, a = ( floor( q ) + 0.5 ) * e;
    shadow = mix( mix( texture2DCompare( shadowMap, a, shadowCoord.z ), texture2DCompare( shadowMap, a + vec2( e.x, 0.0 ), shadowCoord.z ), f.x ),
      mix( texture2DCompare( shadowMap, a + vec2( 0.0, e.y ), shadowCoord.z ), texture2DCompare( shadowMap, a + e, shadowCoord.z ), f.x ), f.y );\n`;
  function three(T) {
    start(); const k = 'shadowmap_pars_fragment', C = T.ShaderChunk; if (!weak) return;
    // the first of each is in getShadow, for the sun; lamps have their own further down
    C[k] = C[k].replace(/(#if defined\( SHADOWMAP_TYPE_PCF \))[^#]*(#elif defined\( SHADOWMAP_TYPE_PCF_SOFT \))[^#]*(#elif)/, (_, a, b, c) => `${a}\n${SOFT}${b}\n${SOFT}${c}`);
  }

  function noise(T) {
    start(); if (!weak || grain) return weak ? grain : null; const n = 256, d = new Uint8Array(n * n); let s = 7; for (let i = 0; i < d.length; i++) d[i] = (s = s * 16807 % 2147483647) >> 8;
    const t = new T.DataTexture(d, n, n, T.RedFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = t.minFilter = T.LinearFilter; t.needsUpdate = true;
    return grain = { value: t, glsl: 'uniform sampler2D uVn; float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return texture2D(uVn, (i + f + .5) / 256.).r; }' };
  }

  globalThis.Pace = {
    get level() { start(); return level; }, get weak() { start(); return weak; }, get light() { start(); return weak || level >= 2; },
    noise, dpr(c) { cap = c; start(); return at(level); }, on(f) { tell = f; }, tick, three,
    map: (n) => (Pace.weak ? n / 2 : n),
    shadows(r) { const s = r.shadowMap; s.autoUpdate = !Pace.light; if (s.autoUpdate) return; const t = performance.now(); if (t - drawn > 26 || t < drawn) { drawn = t; s.needsUpdate = true; } },
  };
}
