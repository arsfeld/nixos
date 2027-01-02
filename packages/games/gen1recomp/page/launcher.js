// The list of games, and everything between the page and the running game: its files go in before
// it starts, its saves come out as it plays, and its messages (`@web …` lines it prints) drive
// the progress bar. Leaving a game loads this page again.
{
  const $ = (id) => document.getElementById(id);
  const CARTS = {
    red: ['Red', '#c8312b', ['ea9bcae617fdf159b045185467ae58b2e4a48b9a']],
    blue: ['Blue', '#2857b8', ['d7037c83e1ae5b39bde3c30787637ba1d4c48ce2']],
    yellow: ['Yellow', '#f2c21d;--i:#2b2205', ['cc7d03262ebfaf2f06772c1a480c7d9d5f4a38e1']],
    gold: ['Gold', '#9a6a12', ['d8b8a3600a465308c9953dfa04f0081c05bdcb94']],
    silver: ['Silver', '#a9b3bd;--i:#1c2126', ['49b163f7e57702bc939d642a18f591de55d92dae']],
    crystal: ['Crystal', '#16768a', ['f4cd194bdee0d04ca4eac29e09b8e4e9d818c133', 'f2f52230b536214ef7c9924f483392993e226cfb']],
  };
  const HOME = '/home/web_user/love/pokemon-love2d';
  const files = Gen1Files, { local } = files;
  const shared = {};

  const fail = (text) => { $('error').textContent = text; $('error').hidden = !text; };
  const left = sessionStorage.getItem('gen1recomp.error');
  if (left) { sessionStorage.removeItem('gen1recomp.error'); fail('The game stopped: ' + left); }

  async function list() {
    const have = new Set(await local.keys().catch(() => []));
    $('carts').replaceChildren(...Object.entries(CARTS).map(([id, [name, colour]]) => {
      const b = document.createElement('button'), own = have.has('rom:' + id), ready = own || shared[id];
      b.className = ready ? 'cart' : 'cart empty';
      b.style = '--c:' + colour;
      b.dataset.game = id;
      b.innerHTML = `<b>${name}</b><span>${ready ? 'Play' : 'Add this cartridge'}</span>`;
      b.onclick = () => (ready ? play(id, own ? null : shared[id]) : $('rom').click());
      return b;
    }));
  }

  async function add(picked) {
    fail('');
    for (const f of picked) {
      const rom = new Uint8Array(await f.arrayBuffer());
      const sha1 = [...new Uint8Array(await crypto.subtle.digest('SHA-1', rom))].map((b) => b.toString(16).padStart(2, '0')).join('');
      const game = Object.keys(CARTS).find((id) => CARTS[id][2].includes(sha1));
      if (!game) { fail(`${f.name} is not one of these games, or it is a changed or non-English copy. Only an exact English cartridge file works.`); continue; }
      try { await local.set('rom:' + game, rom); } catch { fail('This browser has no room left to keep that cartridge.'); }
      navigator.storage?.persist?.();
    }
    list();
  }
  $('rom').onchange = () => { add([...$('rom').files]); $('rom').value = ''; };
  addEventListener('dragover', (e) => { e.preventDefault(); $('title').classList.add('over'); });
  addEventListener('dragleave', () => $('title').classList.remove('over'));
  addEventListener('drop', (e) => { e.preventDefault(); $('title').classList.remove('over'); if (!$('title').hidden) add([...e.dataTransfer.files]); });

  const bytesOf = async (url) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url} could not be loaded`);
    return new Uint8Array(await r.arrayBuffer());
  };

  async function loadShared() {
    try {
      const r = await fetch('/api/gen1recomp/roms');
      if (!r.ok) return;
      const { roms } = await r.json();
      for (const rom of Array.isArray(roms) ? roms : []) {
        const game = Object.keys(CARTS).find((id) => CARTS[id][2].includes(rom.sha1));
        if (game && !shared[game]) shared[game] = rom.url;
      }
    } catch {}
  }
  const script = (src) => new Promise((done, no) => {
    const s = document.createElement('script');
    s.src = src; s.onload = done; s.onerror = () => no(new Error(`${src} could not be loaded`));
    document.body.append(s);
  });

  async function play(game, fromLibrary) {
    fail('');
    $('title').hidden = true; $('stage').hidden = false;
    try {
      const [love, rom, made, saves] = await Promise.all([
        bytesOf('game.love'),
        local.get('rom:' + game).then((own) => own || (fromLibrary ? bytesOf(fromLibrary) : null)),
        local.get('made:' + game).then((m) => m && files.unbundle(m)), files.all(), script('love.js')]);
      if (!rom) throw new Error(`${CARTS[game][0]} is not available in this browser.`);
      start(game, love, rom, made, saves);
    } catch (e) { stopped(e.message); }
  }

  let over = false;
  async function stopped(error) {
    if (over) return;
    over = true;
    await keep().catch(() => {});
    if (error) sessionStorage.setItem('gen1recomp.error', error.slice(0, 1500));
    location.reload();
  }
  let keep = async () => {};

  function start(game, love, rom, made, saves) {
    const canvas = $('canvas');
    // CSS env() reports the notch / Dynamic Island / home-indicator insets; LÖVE's web window is
    // sized in CSS pixels, so these are already in the units SafeArea expects.
    const safe = (() => {
      const probe = document.createElement('div');
      probe.style.cssText = 'position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;' +
        'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
      document.body.append(probe);
      const cs = getComputedStyle(probe), px = (s) => Math.round(parseFloat(s) || 0);
      const out = { top: px(cs.paddingTop), right: px(cs.paddingRight), bottom: px(cs.paddingBottom), left: px(cs.paddingLeft) };
      probe.remove();
      return out;
    })();
    // The game works out its own sound, sample by sample; phones get fewer of them.
    const touch = matchMedia('(pointer:coarse)').matches;
    const env = {
      WEB_WIDTH: Math.round(innerWidth), WEB_HEIGHT: Math.round(innerHeight),
      SAFE_TOP: String(safe.top), SAFE_RIGHT: String(safe.right),
      SAFE_BOTTOM: String(safe.bottom), SAFE_LEFT: String(safe.left),
      POKEPORT_TOUCH: touch ? '1' : '0', POKEPORT_AUDIO_RATE: touch ? 16000 : 22050, POKEPORT_NO_DISCORD: '1',
    };
    const say = (text, done) => { $('what').textContent = text; $('bar').style.width = 100 * (done || 0) + '%'; };
    say(made ? 'Starting' : 'Reading the cartridge, once');
    let FS;
    const write = (path, data) => {
      const dir = path.slice(0, path.lastIndexOf('/'));
      if (dir) FS.mkdirTree(dir);
      FS.writeFile(path, data);
    };
    // Every file under HOME/dir, as { path: what f makes of it }.
    const walk = (dir, f, skip, out = {}) => {
      for (const name of FS.readdir(HOME + dir)) {
        if (name === '.' || name === '..' || (skip && skip(dir + '/' + name))) continue;
        const path = dir + '/' + name, node = FS.lookupPath(HOME + path).node;
        if (FS.isDir(node.mode)) walk(path, f, skip, out); else out[path.slice(1)] = f(HOME + path, node);
      }
      return out;
    };
    const scratch = (p) => p.split('/')[1] in CARTS || /\.(tmp|log|bak)$/.test(p);
    const stamps = () => Object.fromEntries(Object.entries(walk('', (_, node) => node, scratch))
      .filter(([, node]) => node.usedBytes <= 262144).map(([p, node]) => [p, +node.timestamp])); // no save is this big
    let known = {}, saving = null;
    keep = () => saving ||= (async () => {
      const now = stamps(), changed = {};
      for (const p in now) if (now[p] !== known[p]) changed[p] = FS.readFile(HOME + '/' + p).slice();
      for (const p in known) if (!(p in now)) changed[p] = null;
      known = now;
      if (Object.keys(changed).length) await files.put(changed, CARTS[game][0]);
    })().finally(() => { saving = null; });

    const print = (line) => {
      const m = /^@web (\w+) ?(.*)$/.exec(line);
      if (!m) return console.log(line);
      const [, what, text] = m;
      if (what === 'progress') say('Reading the cartridge, once', parseFloat(text));
      if (what === 'imported') {
        const tree = walk('/' + game, (p) => FS.readFile(p));
        files.bundle(tree).then((b) => local.set('made:' + game, b)).catch((e) => console.warn(e));
      }
      if (what === 'playing') { $('wait').hidden = true; canvas.focus(); }
      if (what === 'error') stopped(text.replace(/\\n/g, '\n'));
      if (what === 'quit') stopped();
    };
    const Module = {
      args: ['game.love', '--game=' + game, '--rom=/cart.gb'],
      INITIAL_MEMORY: 402653184, canvas, onAbort: (e) => stopped(String(e)),
      prerun() {
        FS = Module.FS;
        Module.print = print; // love.js put the console's own here
        write('/game.love', love);
        write('/cart.gb', rom);
        write('/web-env.lua', `return {${Object.entries(env).map(([k, v]) => `${k}=${JSON.stringify(String(v))}`).join(',')}}`);
        // love.js asks for these two before and after it loads LÖVE's modules.
        write('/usr/local/share/lua/5.1/normalize1.lua', 'return true');
        write('/usr/local/share/lua/5.1/normalize2.lua', 'require("web.guard").modules()');
        // It would keep the save directory in a database of its own; files.js does that here.
        FS.unmount('/home/web_user');
        FS.syncfs = (_, done) => (done || _)(null);
        FS.mkdirTree(HOME);
        for (const p in made) write(`${HOME}/${p}`, made[p]);
        for (const p in saves) write(`${HOME}/${p}`, saves[p]);
        known = stamps();
      },
    };
    canvas.width = env.WEB_WIDTH; canvas.height = env.WEB_HEIGHT;
    addEventListener('keydown', (e) => { if (/^(Arrow|Tab|Backspace| $)/.test(e.key)) e.preventDefault(); });
    setInterval(() => over || keep().catch((e) => console.warn(e)), 2000);
    document.addEventListener('visibilitychange', () => document.hidden && keep().catch(() => {}));
    addEventListener('error', (e) => { if (/love\.(js|wasm)/.test(e.filename || '')) stopped(e.message); });
    globalThis.Gen1 = Module;
    Love(Module);
  }

  list();
  loadShared().then(list);
}
