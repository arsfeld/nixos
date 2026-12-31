{
  const $ = (id) => document.getElementById(id);
  const titleScreen = $('title'), stage = $('stage');
  const romInput = $('rom'), drop = $('drop'), dropTitle = $('dropTitle'), dropSub = $('dropSub');
  const playBtn = $('play'), fwBtn = $('fw'), errorEl = $('error'), gameTitle = $('gameTitle');
  const libraryEl = $('library'), romList = $('romList'), orEl = $('or'), romStatus = $('romStatus');
  const dialog = $('settingsDialog'), toastEl = $('toast');
  const topScreen = $('top-screen'), bottomScreen = $('bottom-screen');
  const pauseBtn = $('pause'), ffBtn = $('ff'), stopBtn = $('stop');
  const resumeInfo = $('resumeInfo'), restartFreshBtn = $('restartFresh');

  let file = null, busy = false, current = null, paused = false, fast = false;
  const RESUME_PATH = '/resume/state.ss';
  const RESUME_EVERY = 20000;
  let lastDigest = '';
  let vfsReady = null;
  let biosReady = false;
  let settingsPaused = false;
  let toastTimer = 0;

  // Bindings shown in the UI and set before the emulator starts.
  const KEYS = {
    ArrowUp: 'DPAD_UP', ArrowDown: 'DPAD_DOWN', ArrowLeft: 'DPAD_LEFT', ArrowRight: 'DPAD_RIGHT',
    z: 'B', x: 'A', a: 'Y', s: 'X', q: 'L', w: 'R',
    Enter: 'START', Shift: 'SELECT', Backspace: 'SELECT',
  };

  const whenWasm = () => new Promise((resolve) => {
    if (WebMelon.assembly.hasLoaded()) return resolve();
    WebMelon.assembly.addLoadListener(() => resolve());
  });

  function mount(path) {
    return new Promise((resolve) => {
      try {
        if (FS.analyzePath(path).exists) return resolve();
        FS.mkdir(path);
        WebMelon.storage.mountIndexedDB(path);
        FS.syncfs(true, () => resolve());
      } catch {
        resolve();
      }
    });
  }
  function prepareVfs() {
    if (!vfsReady) vfsReady = (async () => { await mount('/firmware'); await mount('/savefiles'); })();
    return vfsReady;
  }

  function configureKeys() {
    const input = WebMelon.input.getInputSettings();
    const map = {};
    for (const [key, name] of Object.entries(KEYS)) map[key] = WebMelon.constants.DS_INPUT_MAP[name];
    input.keybinds = map;
    input.alternateKeybinds = [];
    WebMelon.input.setInputSettings(input);
  }

  function cleanCode(raw, fallback = '') {
    let code = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!code || code === 'NULL' || code === 'ERROR') {
      code = String(fallback || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'GAME';
    }
    return code.slice(0, 16);
  }

  function cleanTitle(raw, fallback = 'Nintendo DS') {
    const title = String(raw || '').replace(/\0/g, '').split(/[\r\n]+/)[0].trim();
    return !title || title === '__ERROR__' || title === 'Empty' ? fallback : title;
  }

  function toast(text, ms = 3200) {
    toastEl.textContent = text;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    if (ms) toastTimer = setTimeout(() => { toastEl.hidden = true; }, ms);
  }

  function showError(text) {
    errorEl.textContent = text;
    errorEl.hidden = !text;
  }

  function setStatus(text) {
    romStatus.textContent = text || '';
    romStatus.hidden = !text;
  }

  function formatRomName(name) {
    return String(name || '').replace(/\.(nds|dsi)$/i, '').replace(/_/g, ' ').trim();
  }

  function formatSize(size) {
    if (size >= 1048576) return `${(size / 1048576).toFixed(size % 1048576 ? 1 : 0)} MB`;
    if (size >= 1024) return `${Math.round(size / 1024)} KB`;
    return `${size} B`;
  }

  async function fetchRom(url, onProgress) {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Could not download that ROM.');
    const total = Number(response.headers.get('Content-Length')) || 0;
    if (!response.body || !response.body.getReader) {
      const data = new Uint8Array(await response.arrayBuffer());
      if (onProgress) onProgress(1);
      return data;
    }
    const reader = response.body.getReader();
    const chunks = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
      if (onProgress) onProgress(total ? Math.min(1, got / total) : null);
    }
    const out = new Uint8Array(got);
    let offset = 0;
    for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.length; }
    return out;
  }

  async function loadLibrary() {
    try {
      const response = await fetch('/api/nds/roms');
      if (!response.ok) return;
      const { roms } = await response.json();
      if (!Array.isArray(roms) || !roms.length) return;
      romList.replaceChildren();
      for (const rom of roms) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'rom';
        btn.disabled = busy;
        btn.title = `Play ${formatRomName(rom.name)}`;
        const icon = document.createElement('span');
        icon.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm2 3v5m6-5v5M8 16h8"/></svg>';
        const text = document.createElement('span');
        text.className = 'rom-text';
        const title = document.createElement('b');
        title.textContent = formatRomName(rom.name);
        const sub = document.createElement('small');
        sub.textContent = `${formatSize(rom.size)} · Play now`;
        text.append(title, sub);
        btn.append(icon.firstChild, text);
        btn.addEventListener('click', () => launch(false, {
          name: rom.name,
          remote: true,
          bytes: (onProgress) => fetchRom(rom.url, onProgress),
        }));
        romList.append(btn);
      }
      libraryEl.hidden = false;
      orEl.hidden = false;
    } catch {}
  }

  const localSource = () => file && ({
    name: file.name,
    remote: false,
    bytes: async () => new Uint8Array(await file.arrayBuffer()),
  });

  function chooseRom(selected) {
    if (!selected) return;
    file = selected;
    drop.classList.add('has');
    dropTitle.textContent = selected.name;
    dropSub.textContent = `${formatSize(selected.size)} — tap to choose another`;
    showError('');
    if (!busy) playBtn.disabled = false;
  }

  function setBusy(on) {
    busy = on;
    playBtn.disabled = on || !file;
    playBtn.textContent = on ? 'Starting…' : 'Play';
    fwBtn.disabled = on || !biosReady;
    for (const btn of document.querySelectorAll('.rom')) btn.disabled = on;
  }

  romInput.addEventListener('change', () => {
    chooseRom(romInput.files[0]);
    romInput.value = '';
  });
  for (const type of ['dragenter', 'dragover']) {
    drop.addEventListener(type, (e) => { e.preventDefault(); drop.classList.add('over'); });
  }
  for (const type of ['dragleave', 'drop']) {
    drop.addEventListener(type, (e) => { e.preventDefault(); drop.classList.remove('over'); });
  }
  drop.addEventListener('drop', (e) => chooseRom(e.dataTransfer?.files?.[0]));
  playBtn.addEventListener('click', () => launch(false, localSource()));
  fwBtn.addEventListener('click', () => launch(true));

  function digest(bytes) {
    let h = 2166136261;
    for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 16777619);
    return `${bytes.length}:${h >>> 0}`;
  }

  async function persistSave() {
    if (!current || current.firmwareBoot) return;
    let bytes = null;
    try { bytes = WebMelon.storage.read(`/savefiles/${current.code}.sav`); } catch {}
    if (!bytes || !bytes.length) return;
    const mark = `${current.code}:${digest(bytes)}`;
    if (mark === lastDigest) return;
    lastDigest = mark;
    try { await NdsSaves.put(current.code, bytes, current.title); } catch {}
  }

  async function restoreSave(code) {
    const entry = NdsSaves.get(code);
    if (!entry) return;
    try {
      const bytes = await NdsSaves.decode(entry);
      if (bytes && bytes.length) WebMelon.storage.write(`/savefiles/${code}.sav`, bytes);
    } catch {}
  }

  function clock(t) {
    try { return new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); } catch { return ''; }
  }

  function updateResumeInfo() {
    if (!current || current.firmwareBoot) {
      resumeInfo.textContent = 'Open a game to manage its fast-resume snapshot.';
      restartFreshBtn.hidden = true;
      return;
    }
    resumeInfo.textContent = current.resumeT
      ? `${current.title}: snapshot saved at ${clock(current.resumeT)}.`
      : `${current.title}: a snapshot saves automatically while you play.`;
    restartFreshBtn.hidden = false;
  }

  async function saveResume() {
    if (!current || current.firmwareBoot || !WebMelon.emulator.hasEmulator() || busy) return false;
    const { code, title, romSize } = current;
    try {
      WebMelon.storage.createDirectory('/resume');
      if (!WebMelon.emulator.saveState(RESUME_PATH)) return false;
      let raw = null;
      try {
        raw = WebMelon.storage.read(RESUME_PATH);
      } finally {
        try { WebMelon.storage.deleteFile(RESUME_PATH); } catch {}
      }
      if (!raw || raw.length < 16) return false;
      const saved = await NdsResume.save(code, romSize, title, raw);
      if (saved?.t && current?.code === code) {
        current.resumeT = saved.t;
        updateResumeInfo();
      }
      return !!saved;
    } catch (err) {
      console.warn('fast resume save failed', err);
      return false;
    }
  }

  async function launch(firmwareBoot, source, options = {}) {
    if (busy) return;
    if (!firmwareBoot && !source) return;
    if (firmwareBoot && !biosReady) return;
    const fresh = !!options.fresh;
    setBusy(true);
    showError('');
    try {
      await whenWasm();
      await prepareVfs();
      configureKeys();

      let code = 'FW', title = 'Main Menu', romSize = 0, resumeRaw = null, resumeT = 0;
      if (!firmwareBoot) {
        const label = formatRomName(source.name);
        const say = (text) => setStatus(text);
        say(source.remote ? `Downloading ${label}…` : 'Starting…');
        const data = await source.bytes((progress) => {
          if (!source.remote) return;
          say(progress == null ? `Downloading ${label}…` : `Downloading ${label} — ${Math.round(progress * 100)}%`);
        });
        say('Starting…');
        if (data.length < 0x160) throw new Error('That file is not a Nintendo DS ROM.');
        const logoCrc = data[0x15c] | (data[0x15d] << 8);
        if (logoCrc !== 0xcf56) throw new Error('That file is not a Nintendo DS ROM (no DS header found).');
        romSize = data.length;
        WebMelon.cart.createCart();
        WebMelon.storage.createDirectory('/roms');
        WebMelon.storage.write('/roms/game.nds', data);
        if (!WebMelon.cart.loadFileIntoCart('/roms/game.nds')) {
          throw new Error('That file is not a valid Nintendo DS ROM.');
        }
        const fallback = source.name.replace(/\.(nds|dsi)$/i, '');
        const gb = new TextDecoder('ascii');
        const headerTitle = data.length >= 16 ? gb.decode(data.subarray(0, 12)).replace(/\0.*$/, '').trim() : '';
        const headerCode = data.length >= 16 ? gb.decode(data.subarray(12, 16)).trim() : '';
        let sdkCode = '';
        try { sdkCode = WebMelon.cart.getUnloadedCartCode(); } catch {}
        code = cleanCode(headerCode || sdkCode, fallback);
        title = cleanTitle(headerTitle, fallback);
        await restoreSave(code);
        if (!fresh) {
          say('Checking for fast resume…');
          try {
            const found = await NdsResume.load(code, romSize);
            if (found) {
              const decoded = await NdsResume.unpack(found.container);
              if (decoded.code === code && decoded.romSize === romSize && decoded.raw?.length) {
                resumeRaw = decoded.raw;
                resumeT = found.meta.t;
              }
            }
          } catch (err) {
            console.warn('fast resume load failed', err);
          }
        }
        say('Starting…');
      }

      if (WebMelon.emulator.hasEmulator()) WebMelon.emulator.shutdown();
      WebMelon.emulator.createEmulator();
      if (firmwareBoot) {
        WebMelon.emulator.loadUserBIOS();
      } else {
        WebMelon.emulator.setSavePath(`/savefiles/${code}.sav`);
        WebMelon.emulator.loadFreeBIOS();
        WebMelon.emulator.loadCart();
        try {
          const full = cleanTitle(WebMelon.emulator.getGameTitle(), '');
          if (full) title = full;
        } catch {}
      }

      current = { code, title, firmwareBoot, romSize, source, resumeT };
      lastDigest = '';
      paused = false;
      fast = false;
      updateControls();
      WebMelon.storage.onSaveComplete(() => {
        if (current && !current.firmwareBoot) persistSave();
      });
      WebMelon.storage.onSaveInitiate(() => {});

      gameTitle.textContent = title;
      document.title = `${title} · Nintendo DS`;
      titleScreen.hidden = true;
      stage.hidden = false;
      document.body.dataset.s = 'play';
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      releaseButtons();

      WebMelon.emulator.startEmulation('top-screen', 'bottom-screen');
      if (resumeRaw) {
        let loaded = false;
        try {
          WebMelon.storage.createDirectory('/resume');
          WebMelon.storage.write(RESUME_PATH, resumeRaw);
          loaded = WebMelon.emulator.loadState(RESUME_PATH);
        } catch (err) {
          console.warn('fast resume load failed', err);
        } finally {
          try { WebMelon.storage.deleteFile(RESUME_PATH); } catch {}
        }
        if (loaded) {
          toast('Resumed where you left off');
        } else {
          console.warn('fast resume state did not load; starting fresh');
          await NdsResume.clear(code).catch(() => {});
          try { WebMelon.emulator.shutdown(); } catch {}
          current = null;
          paused = false;
          fast = false;
          releaseButtons();
          stage.hidden = true;
          titleScreen.hidden = false;
          document.body.dataset.s = 'title';
          document.title = 'Nintendo DS';
          updateControls();
          updateResumeInfo();
          setBusy(false);
          setStatus('');
          setTimeout(() => launch(firmwareBoot, source, { fresh: true }), 0);
          return;
        }
      }
      updateResumeInfo();
    } catch (err) {
      console.error(err);
      try { if (WebMelon.emulator.hasEmulator()) WebMelon.emulator.shutdown(); } catch {}
      current = null;
      stage.hidden = true;
      titleScreen.hidden = false;
      document.body.dataset.s = 'title';
      document.title = 'Nintendo DS';
      updateResumeInfo();
      showError(err?.message || 'Could not start the emulator.');
    } finally {
      setBusy(false);
      setStatus('');
    }
  }

  async function stopEmulator() {
    if (!current) return;
    await saveResume();
    await persistSave();
    try { WebMelon.storage.sync(); } catch {}
    try { WebMelon.emulator.shutdown(); } catch {}
    current = null;
    paused = false;
    fast = false;
    lastDigest = '';
    releaseButtons();
    stage.hidden = true;
    titleScreen.hidden = false;
    document.body.dataset.s = 'title';
    document.title = 'Nintendo DS';
    updateControls();
    updateResumeInfo();
  }

  async function restartFresh() {
    if (!current || current.firmwareBoot) return;
    const { code, source } = current;
    settingsPaused = false;
    if (dialog.open) dialog.close();
    await NdsResume.clear(code).catch(() => {});
    await persistSave();
    try { WebMelon.storage.sync(); } catch {}
    try { WebMelon.emulator.shutdown(); } catch {}
    current = null;
    paused = false;
    fast = false;
    lastDigest = '';
    releaseButtons();
    stage.hidden = true;
    titleScreen.hidden = false;
    document.body.dataset.s = 'title';
    document.title = 'Nintendo DS';
    updateControls();
    updateResumeInfo();
    if (source) await launch(false, source, { fresh: true });
  }

  function updateControls() {
    pauseBtn.classList.toggle('on', paused);
    pauseBtn.setAttribute('aria-label', paused ? 'Resume' : 'Pause');
    pauseBtn.title = paused ? 'Resume' : 'Pause';
    pauseBtn.innerHTML = paused
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5 18 12 8 18.5Z"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>';
    ffBtn.classList.toggle('on', fast);
    ffBtn.disabled = paused;
    ffBtn.setAttribute('aria-label', fast ? 'Normal speed' : 'Fast forward');
    ffBtn.title = fast ? 'Normal speed' : 'Fast forward';
  }

  pauseBtn.addEventListener('click', () => {
    if (!current) return;
    if (paused) {
      WebMelon.emulator.resume();
      paused = false;
    } else {
      persistSave();
      saveResume();
      releaseButtons();
      WebMelon.emulator.pause();
      paused = true;
    }
    updateControls();
  });

  ffBtn.addEventListener('click', () => {
    if (!current || paused) return;
    fast = !fast;
    WebMelon.emulator.setEmulatorSpeed(fast ? 2 : 1);
    updateControls();
  });

  stopBtn.addEventListener('click', stopEmulator);

  // Screen tapping: WebMelon handles mouse and touch start, but not dragging on touch screens.
  function touchPoint(event) {
    const rect = bottomScreen.getBoundingClientRect();
    const x = Math.floor(((event.clientX - rect.left) / rect.width) * 256);
    const y = Math.floor(((event.clientY - rect.top) / rect.height) * 192);
    return [Math.max(0, Math.min(255, x)), Math.max(0, Math.min(191, y))];
  }
  function touchAt(event, down) {
    if (!current || paused || !WebMelon.emulator.hasEmulator()) return;
    const emu = WebMelon.emulator.getEmulator();
    if (down) {
      const [x, y] = touchPoint(event);
      emu.touchScreen(x, y);
    } else {
      emu.releaseScreen();
    }
  }
  let touching = false;
  bottomScreen.addEventListener('pointerdown', (e) => {
    if (!current || paused) return;
    touching = true;
    try { bottomScreen.setPointerCapture(e.pointerId); } catch {}
    touchAt(e, true);
    e.preventDefault();
  });
  bottomScreen.addEventListener('pointermove', (e) => {
    if (!touching) return;
    touchAt(e, true);
    e.preventDefault();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    bottomScreen.addEventListener(type, (e) => {
      if (!touching) return;
      touching = false;
      touchAt(e, false);
    });
  }

  // On-screen buttons send the same key events WebMelon's keyboard handler listens for.
  const held = new Map();
  function keyForButton(name) {
    const bit = WebMelon.constants.DS_INPUT_MAP[name];
    const binds = WebMelon.input.getInputSettings().keybinds;
    for (const key in binds) if (binds[key] === bit) return key;
    return null;
  }
  function sendKey(name, down) {
    const key = keyForButton(name);
    if (!key) return;
    window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key }));
  }
  function releaseButtons() {
    for (const name of new Set(held.values())) sendKey(name, false);
    held.clear();
    for (const el of document.querySelectorAll('[data-btn].pressed')) el.classList.remove('pressed');
  }
  for (const el of document.querySelectorAll('[data-btn]')) {
    const name = el.dataset.btn;
    el.addEventListener('pointerdown', (e) => {
      if (!current || paused) return;
      e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch {}
      held.set(e.pointerId, name);
      el.classList.add('pressed');
      sendKey(name, true);
    });
    const up = (e) => {
      if (held.get(e.pointerId) !== name) return;
      held.delete(e.pointerId);
      if (![...held.values()].includes(name)) {
        el.classList.remove('pressed');
        sendKey(name, false);
      }
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(type, up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  window.addEventListener('blur', () => { if (current && !paused) releaseButtons(); });

  window.addEventListener('keydown', (e) => {
    if (document.body.dataset.s !== 'play') return;
    const binds = WebMelon.input.getInputSettings().keybinds;
    if (Object.prototype.hasOwnProperty.call(binds, e.key)) e.preventDefault();
  }, { passive: false });

  window.addEventListener('pageshow', () => releaseButtons());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      releaseButtons();
      if (current && !current.firmwareBoot) {
        persistSave();
        saveResume();
      }
    }
  });
  window.addEventListener('pagehide', () => {
    if (current && !current.firmwareBoot) {
      persistSave();
      saveResume();
    }
  });
  setInterval(() => {
    if (!document.hidden && current && !current.firmwareBoot && !paused && !busy) saveResume();
  }, RESUME_EVERY);

  // Settings, save files and optional BIOS.
  function openSettings() {
    if (dialog.open) return;
    if (current && !paused) {
      persistSave();
      saveResume();
      releaseButtons();
      try { WebMelon.emulator.pause(); } catch {}
      paused = true;
      settingsPaused = true;
      updateControls();
    }
    dialog.showModal();
    refreshSaves();
    updateBiosStatus();
    updateResumeInfo();
  }
  function closeSettings() {
    dialog.close();
  }
  $('settings').addEventListener('click', openSettings);
  $('settingsTop').addEventListener('click', openSettings);
  $('closeSettings').addEventListener('click', closeSettings);
  restartFreshBtn.addEventListener('click', restartFresh);
  dialog.addEventListener('close', () => {
    if (settingsPaused && current) {
      paused = false;
      try { WebMelon.emulator.resume(); } catch {}
      updateControls();
    }
    settingsPaused = false;
  });
  dialog.addEventListener('click', (e) => { if (e.target === dialog) closeSettings(); });

  async function refreshSaves() {
    const list = $('saveList');
    if (!WebMelon.assembly.hasLoaded()) return;
    await prepareVfs();
    let files = [];
    try { files = WebMelon.storage.listFiles('/savefiles'); } catch {}
    list.replaceChildren();
    if (!files.length) {
      const p = document.createElement('p');
      p.className = 'muted small';
      p.textContent = 'No save files yet.';
      list.append(p);
      return;
    }
    for (const item of files.sort((a, b) => a.name.localeCompare(b.name))) {
      const row = document.createElement('div');
      row.className = 'save-row';
      const name = document.createElement('b');
      name.textContent = item.name;
      const size = document.createElement('span');
      size.textContent = item.size >= 1024 ? `${Math.round(item.size / 1024)} KB` : `${item.size} B`;
      const dl = document.createElement('button');
      dl.type = 'button';
      dl.textContent = 'Download';
      dl.onclick = () => {
        let data;
        try { data = WebMelon.storage.read(`/savefiles/${item.name}`); } catch { return; }
        const url = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }));
        const a = document.createElement('a');
        a.href = url; a.download = item.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      };
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = 'Delete';
      del.onclick = () => {
        const label = item.name;
        if (!confirm(`Delete ${label}? This cannot be undone.`)) return;
        try { WebMelon.storage.deleteFile(`/savefiles/${label}`); } catch {}
        const code = cleanCode(label.replace(/\.sav$/i, ''), 'GAME');
        NdsSaves.remove(code);
        try { WebMelon.storage.sync(); } catch {}
        refreshSaves();
      };
      row.append(name, size, dl, del);
      list.append(row);
    }
  }

  $('savUpload').addEventListener('change', async (e) => {
    const selected = e.target.files[0];
    e.target.value = '';
    if (!selected) return;
    await whenWasm();
    await prepareVfs();
    const code = cleanCode(selected.name.replace(/\.(sav|bin)$/i, ''), 'GAME');
    const bytes = new Uint8Array(await selected.arrayBuffer());
    WebMelon.storage.write(`/savefiles/${code}.sav`, bytes);
    try { await NdsSaves.put(code, bytes, code); } catch {}
    try { WebMelon.storage.sync(); } catch {}
    toast(`Save loaded for ${code}`);
    refreshSaves();
  });

  async function updateBiosStatus() {
    const status = $('biosStatus');
    if (!WebMelon.assembly.hasLoaded()) { status.textContent = 'Loading emulator…'; return; }
    await prepareVfs();
    let b = { hasBios7: false, hasBios9: false, hasFirmware: false };
    try { b = WebMelon.firmware.getActiveBiosFiles(); } catch {}
    biosReady = b.hasBios7 && b.hasBios9 && b.hasFirmware;
    const added = [b.hasBios7 && 'bios7.bin', b.hasBios9 && 'bios9.bin', b.hasFirmware && 'firmware.bin'].filter(Boolean);
    status.textContent = biosReady
      ? 'BIOS ready — firmware boot is available from the launcher.'
      : added.length
        ? `Added: ${added.join(', ')}. Still needed: ${[
            !b.hasBios7 && 'bios7.bin', !b.hasBios9 && 'bios9.bin', !b.hasFirmware && 'firmware.bin',
          ].filter(Boolean).join(', ')}.`
        : 'No BIOS added — using the built-in FreeBIOS.';
    fwBtn.hidden = !biosReady;
    fwBtn.disabled = busy || !biosReady;
  }

  for (const [id, name, size] of [
    ['bios7', 'bios7.bin', 0x4000],
    ['bios9', 'bios9.bin', 0x1000],
    ['firmware', 'firmware.bin', 0],
  ]) {
    $(id).addEventListener('change', async (e) => {
      const selected = e.target.files[0];
      e.target.value = '';
      if (!selected) return;
      await whenWasm();
      await prepareVfs();
      const bytes = new Uint8Array(await selected.arrayBuffer());
      if (size && bytes.length !== size) {
        toast(`${name} must be ${size} bytes (this file is ${bytes.length}).`);
        return;
      }
      try {
        WebMelon.firmware.uploadBiosFile(name, bytes);
        WebMelon.storage.sync();
      } catch {}
      await updateBiosStatus();
      toast(addedText(name));
    });
  }
  function addedText(name) {
    return name === 'firmware.bin' ? 'Firmware added.' : `${name} added.`;
  }

  loadLibrary();
  whenWasm().then(() => {
    configureKeys();
    prepareVfs().then(() => updateBiosStatus());
  }).catch(() => {});
  if (!window.WebAssembly) showError('This browser does not support WebAssembly, which the emulator needs.');
  window.addEventListener('error', (e) => {
    if (!WebMelon.assembly.hasLoaded() && /memory|wasm/i.test(String(e.message || ''))) {
      showError('The emulator could not start in this browser (not enough WebAssembly memory available).');
    }
  });
}
