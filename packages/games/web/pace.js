// Keeps the 3D games smooth on slow screens. Every game asks it how sharp to draw and tells it how
// long each frame took; when frames come late it asks for fewer pixels and cheaper shadows. What
// worked is remembered for each game in this browser, so the next visit starts smooth. A graphics
// chip known to be slow starts there the first time too. A fast device keeps every pixel.
//
//   Pace.dpr(cap)      the pixel ratio to draw at now, never above cap
//   Pace.on(f)         f runs when that has changed: resize there
//   Pace.tick(dt)      once for each frame drawn, with the seconds since the last one, not clamped
//   Pace.light         draw the costly extras less often, or not at all
//   Pace.weak          the same, but fixed when the page opens: for what cannot change afterwards
//   Pace.map(n)        the size for a shadow map that is n on a fast device
//   Pace.three(THREE)  before the first render: gives a slow chip a shadow that reads 4 points, not 17 or more
//   Pace.shadows(r)    before each render whose shadows always move: every other frame when light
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

  let cap = 2, level = -1, weak = false, tell = () => {}, odd = false;
  const full = () => Math.min(devicePixelRatio || 1, cap), at = (l) => Math.max(Math.min(full(), LEAST), full() * SCALE[l]);
  const today = () => Math.floor(Date.now() / 864e5);

  function start() {
    if (level >= 0) return;
    const slow = WEAK.test(chip()); let was = null; try { was = JSON.parse(read(KEY)); } catch {}
    level = 0; if (slow) while (level < SCALE.length - 1 && innerWidth * innerHeight * at(level) ** 2 > BUDGET) level++;
    if (SCALE[was?.level]) level = Math.max(level, was.day < today() ? was.level - 1 : was.level); // once a day, see if sharper will do
    weak = slow || was?.level >= 2;
  }
  function set(l) { if (l === level) return; level = l; skip = 12; moves.push(l); tell(); }

  // For the report: how many frames took each whole number of milliseconds, and the time scripts took.
  const born = performance.now(); let hist = new Uint32Array(200), script = 0, due = 15, moves = [];
  const raf = window.requestAnimationFrame; window.requestAnimationFrame = (f) => raf.call(window, (t) => { const a = performance.now(); try { f(t); } finally { script += performance.now() - a; } });
  function report() {
    const n = hist.reduce((a, b) => a + b, 0); if (n < 120) return; let k = 0, sum = 0; const q = {};
    hist.forEach((c, ms) => { for (const p of [50, 95, 99]) if (k < n * p / 100 && k + c >= n * p / 100) q['p' + p] = ms; k += c; sum += c * ms; });
    const body = JSON.stringify({ game: KEY.slice(5), frames: n, mean: +(sum / n).toFixed(1), ...q, script: +(script / n).toFixed(2), level, moves, weak, dpr: +at(level).toFixed(2), full: +full().toFixed(2), screen: [innerWidth, innerHeight], chip: chip(), cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory });
    hist = new Uint32Array(200); script = 0; moves = []; navigator.sendBeacon?.('/api/pace', new Blob([body], { type: 'application/json' }));
  }
  addEventListener('pagehide', report);

  // Fewer pixels only help if pixels are what takes the time. A change that buys nothing (a phone
  // saving its battery draws 30 a second whatever is asked of it) is taken back.
  let times = [], skip = 60, tried = null, wasted = 0, good = 0, rest = 0, wait = 30, kept = -1;
  const keep = () => { if (kept !== level) write(KEY, JSON.stringify({ level: kept = level, day: today() })); };
  function tick(dt) {
    if (!(dt > 0) || dt >= .2 || document.hidden) return; start(); hist[Math.round(dt * 1000)]++;
    if (performance.now() - born > due * 1000) { due += 60; report(); }
    if (rest > 0) { rest -= dt; return; } if (skip > 0) { skip--; return; }
    times.push(dt); if (times.length < 45) return;
    const mean = times.sort((a, b) => a - b).slice(0, 40).reduce((s, t) => s + t, 0) / 40; times = []; // a hitch is not a slow screen
    if (tried) { if (mean > tried.mean * .93) wasted += tried.steps; else { wasted = 0; good = level; } tried = null; }
    else if (!wasted) good = level;
    if (mean <= LATE) { wasted = 0; return keep(); }
    let next = level; const steps = mean > .03 ? 2 : 1; while (next < SCALE.length - 1 && next - level < steps && at(next + 1) < at(next)) next++;
    if (wasted >= 2 || wasted && next === level) { wasted = 0; rest = wait; wait *= 4; set(good); return keep(); }
    if (next === level) return keep();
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

  globalThis.Pace = {
    get level() { start(); return level; }, get weak() { start(); return weak; }, get light() { start(); return weak || level >= 2; },
    dpr(c) { cap = c; start(); return at(level); }, on(f) { tell = f; }, tick, three,
    map: (n) => (Pace.weak ? n / 2 : n),
    shadows(r) { const s = r.shadowMap; s.autoUpdate = !Pace.light; if (!s.autoUpdate && (odd = !odd)) s.needsUpdate = true; },
  };
}
