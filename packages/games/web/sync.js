// Keeps one game's localStorage save the same in every browser, without the game knowing.
//
// The server puts the current save in the page (#cloud-save). This runs before the game's own
// scripts: it settles which save to start from, then watches the game's writes and sends each
// one on, naming the revision it was based on. If another browser saved in between, the server
// refuses (409) and the two are merged. Offline, the game plays on from localStorage and the
// save goes out when the connection is back.
{
  const cloud = JSON.parse(document.getElementById('cloud-save').textContent);
  const { key } = GAMES[cloud.game], META = 'sync.' + cloud.game, API = '/api/saves/' + cloud.game;
  const write = Storage.prototype.setItem;
  const put = (k, v) => { try { write.call(localStorage, k, v); } catch {} };
  const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const drop = (k) => { try { localStorage.removeItem(k); } catch {} };

  let meta = null;
  try { meta = JSON.parse(get(META)); } catch {}
  // Someone else was signed in here: their save is on the server under their name, not ours.
  if (meta && meta.user !== cloud.user) { drop(key); meta = null; }

  let mine = get(key);
  // `rev` is the server revision this page's save grew from; `dirty`, whether it has changes
  // the server lacks. Kept in memory as well as storage: another tab may overwrite storage.
  let rev = meta?.rev || 0, dirty = mine !== null && (!meta || meta.dirty);
  let theirs = null; // A save merged in while the game was running, which the game cannot see.
  // A game that can take a newer save as it runs handles `sync:newer` with preventDefault().
  const taken = () => !dispatchEvent(new Event('sync:newer', { cancelable: true }));
  const note = () => put(META, JSON.stringify({ user: cloud.user, rev, dirty }));

  // An offline page from the cache carries an old save, so only a newer revision counts.
  if (cloud.rev > rev) {
    const next = dirty ? mergeSaves(cloud.game, mine, cloud.data) : cloud.data;
    rev = cloud.rev; dirty = next !== cloud.data;
    if (next !== mine) put(key, mine = next);
  }
  note();

  let timer = 0, sending = false;
  const later = (ms) => { clearTimeout(timer); timer = setTimeout(send, ms); };
  async function send() {
    clearTimeout(timer);
    if (!dirty || sending) return;
    sending = true;
    const data = mine;
    let wait = 0;
    try {
      const body = JSON.stringify({ rev, data });
      const r = await fetch(API, {
        method: 'PUT', body, headers: { 'Content-Type': 'application/json' },
        redirect: 'manual', keepalive: body.length < 60000, // keepalive bodies are capped at 64 KiB
      });
      if (r.ok) {
        rev = (await r.json()).rev; dirty = mine !== data; signedOut(false);
        if (dirty) wait = 1500;
      } else if (r.status === 409) {
        const now = await r.json();
        rev = now.rev;
        if (now.data !== null) { theirs = now.data; const was = mine; put(key, mine = mergeSaves(cloud.game, mine, theirs)); dirty = mine !== now.data; if (mine === was || taken()) theirs = null; }
        wait = 1;
      } else {
        if (r.type === 'opaqueredirect' || r.status === 401 || r.status === 403) signedOut(true);
        wait = 30000;
      }
      note();
    } catch { wait = 30000; } // offline
    sending = false;
    if (dirty && wait) later(wait);
  }

  Storage.prototype.setItem = function (k, v) {
    if (this !== localStorage || k !== key) return write.call(this, k, v);
    v = String(v);
    if (theirs !== null) v = mergeSaves(cloud.game, v, theirs);
    if (v === mine) return;
    mine = v; dirty = true;
    write.call(this, k, v); // a full disk should fail as the game expects
    note(); later(1200);
  };

  // Back in front after a while: if another browser moved on, start again from its save.
  async function look() {
    if (dirty) return send();
    try {
      const r = await fetch('/api/saves', { redirect: 'manual' });
      if (!r.ok) return;
      const { user, saves } = await r.json();
      const now = saves[cloud.game];
      if (dirty || (user === cloud.user && now.rev <= rev)) return;
      if (user === cloud.user && now.data !== null) { put(key, mine = now.data); rev = now.rev; note(); if (taken()) return; }
      location.reload();
    } catch {}
  }
  document.addEventListener('visibilitychange', () => (document.hidden ? send() : look()));
  addEventListener('pagehide', send);
  addEventListener('online', send);
  // A game that earns by the clock may be open on two screens: `live` ones keep looking.
  if (GAMES[cloud.game].live) setInterval(() => document.hidden || look(), 20000);
  if (dirty) later(500);

  // The login expired. Progress is safe in this browser; reloading goes through the login page.
  let bar = null;
  function signedOut(yes) {
    if (!yes) { bar?.remove(); bar = null; return; }
    if (bar) return;
    bar = document.createElement('button');
    bar.id = 'sync-login'; bar.textContent = 'Sign in again to save your progress';
    bar.onclick = () => location.reload();
    document.body.append(bar);
  }

  // The way back to the homepage. Only on the game's title screen, so it never covers play.
  const css = document.createElement('style');
  css.textContent = `
    #all-games,#sync-login{position:fixed;z-index:7;margin:0;border:0;border-radius:22px;height:44px;color:#fff;background:#1b1530b8;font:700 15px/44px Figtree,Nunito,system-ui,sans-serif;text-decoration:none;cursor:pointer;-webkit-tap-highlight-color:transparent}
    #all-games{display:none;left:calc(env(safe-area-inset-left,0px) + 14px);top:calc(env(safe-area-inset-top,0px) + 12px);width:44px;text-align:center}
    ${GAMES[cloud.game].home} #all-games{display:grid;place-items:center}
    #all-games svg{width:20px;height:20px;fill:currentColor;stroke:none;filter:none}
    #all-games:focus-visible,#sync-login:focus-visible{outline:3px solid #fff;outline-offset:2px}
    #sync-login{z-index:99;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom,0px) + 14px);padding:0 20px;white-space:nowrap;background:#1b1530}
    @media(max-aspect-ratio:21/20){
      [data-game=rillwork] #all-games,[data-game=wishfall] #all-games{top:auto;bottom:calc(env(safe-area-inset-bottom,0px) + 14px)}
      [data-game=huefall] #all-games{left:72px}
    }`;
  document.head.append(css);
  document.documentElement.dataset.game = cloud.game;
  addEventListener('DOMContentLoaded', () => {
    const a = document.createElement('a');
    a.id = 'all-games'; a.href = '/'; a.setAttribute('aria-label', 'All games');
    a.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="1" y="1" width="8" height="8" rx="2.5"/><rect x="11" y="1" width="8" height="8" rx="2.5"/><rect x="1" y="11" width="8" height="8" rx="2.5"/><rect x="11" y="11" width="8" height="8" rx="2.5"/></svg>';
    document.body.append(a);
  });
  navigator.serviceWorker?.register('/sw.js').catch(() => {});
}
