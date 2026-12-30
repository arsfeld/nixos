// Progress. Kept in this browser at once, and in the player's private cloud document when the page is signed in.
{
  const HF = globalThis.HF, KEY = 'huefall.v1';
  const fresh = () => ({
    v: 1, ts: 0, level: 1, coins: 150, streak: 0, sound: true, music: true, haptics: true, symbols: false, skin: 'tube', ink: 0, skins: ['tube'], inks: [0],
    daily: {}, gift: 0, bonus: 0, got: [], stats: { pours: 0, wins: 0, hard: 0, mystery: 0, clean: 0, daily: 0, bestStreak: 0, sorted: 0, worlds: 0 }, cur: null,
  });
  const tidy = (d) => { const f = fresh(); return d && d.v === 1 ? { ...f, ...d, stats: { ...f.stats, ...d.stats } } : f; };
  let doc = null, live = false, timer = 0, writing = false, again = false;
  const S = (HF.save = {
    data: fresh(),
    load() { try { S.data = tidy(JSON.parse(localStorage.getItem(KEY))); } catch { S.data = fresh(); } return S.data; },
    write() {
      S.data.ts = Date.now();
      try { localStorage.setItem(KEY, JSON.stringify(S.data)); } catch {}
      if (live) { clearTimeout(timer); timer = setTimeout(push, 2500); }
    },
    reset() { const { sound, music, haptics, symbols } = S.data; S.data = { ...fresh(), sound, music, haptics, symbols, wiped: Date.now() }; S.write(); },
    // Calls back with better progress from another device, if there is any.
    async cloud(onNewer) {
      try {
        const [db, user] = await Promise.all([window.claude?.use?.('db'), window.claude?.use?.('user')]);
        const id = db && user && (await user.id());
        if (!id) return;
        doc = db.doc('data/users/' + id + '/save');
        const snap = await doc.get();
        if (!snap.exists && snap.metadata?.fromCache) return;
        const far = snap.exists ? JSON.parse(snap.data().json) : null;
        live = true;
        if (far && far.v === 1) {
          const me = S.data, wins = (d) => d.stats?.wins || 0;
          const newer = (far.wiped || 0) !== (me.wiped || 0) ? (far.wiped || 0) > (me.wiped || 0) : wins(far) !== wins(me) ? wins(far) > wins(me) : far.ts > me.ts;
          if (newer) { onNewer(tidy(far)); return; }
        }
        push();
      } catch {}
    },
  });
  async function push() {
    if (!doc) return;
    if (writing) { again = true; return; }
    writing = true;
    try { await doc.set({ json: JSON.stringify(S.data), ts: S.data.ts }); } catch {}
    writing = false;
    if (again) { again = false; push(); }
  }
  addEventListener('visibilitychange', () => { if (document.hidden && live) push(); });
}
