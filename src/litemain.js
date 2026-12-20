// Lite mode: `SKBox.exe --lite=servers|music|mic` starts one small windowed app and nothing else (no SKBox screens, no controller helper).
// It shares SKBox's data folder, so the servers and the SKMusic account are the same ones.
const { app, BrowserWindow, ipcMain, shell, dialog, Menu, Tray, nativeImage, globalShortcut, Notification, screen, clipboard, safeStorage, session } = require('electron');
const path = require('path'), fs = require('fs'), cp = require('child_process');

function run(LITE) {
  const SHARED = path.join(app.getPath('appData'), 'SKBox');                    // the same folder SKBox keeps servers.json in
  app.setPath('userData', path.join(app.getPath('appData'), 'SKBox Lite'));    // Chromium's own files, kept apart from SKBox so both can run at once
  const store = require('./lib/store').make(SHARED), own = require('./lib/store').make(app.getPath('userData'));
  const { APPS } = require('./lib/skextras');
  const packaged = app.isPackaged, ICO = packaged ? path.join(process.resourcesPath, 'lite', 'icons') : path.join(__dirname, '..', 'lite', 'icons');
  const cfg = () => Object.assign({ apps: {}, micHotkey: 'Ctrl+Alt+M', overlayHotkey: 'Ctrl+Alt+O' }, store.read('skextras', {}));
  const appDir = id => { const a = cfg().apps[id]; return a && a.dir && fs.existsSync(path.join(a.dir, 'manifest.json')) ? a.dir : ''; };
  const readManifest = d => { try { return JSON.parse(fs.readFileSync(path.join(d, 'manifest.json'), 'utf8')); } catch { return {}; } };
  const wins = {}, overlays = {}; let tray = null, quitting = false;
  const broadcast = (ch, p) => Object.values(wins).concat(Object.values(overlays)).forEach(w => { try { if (w && !w.isDestroyed()) w.webContents.send('x:event', ch, p); } catch {} });
  const send = broadcast;

  const servers = require('./lib/servers').create({ appName: APPS.servers.name, store, dir: SHARED, send,
    roots: { shots: path.join(app.getPath('pictures'), 'SKBox'), downloads: app.getPath('downloads'), desktop: app.getPath('desktop'), documents: app.getPath('documents'), data: SHARED },
    openPath: p => shell.openPath(p), copy: t => { try { clipboard.writeText(t); } catch {} }, desktop: () => app.getPath('desktop'),
    resizeIcon: async f => { const img = nativeImage.createFromPath(String(f)); if (img.isEmpty()) return null; const sz = img.getSize(), side = Math.min(sz.width, sz.height); return img.crop({ x: Math.floor((sz.width - side) / 2), y: Math.floor((sz.height - side) / 2), width: side, height: side }).resize({ width: 64, height: 64, quality: 'best' }).toPNG(); },
    encrypt: t => { try { return safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(String(t)).toString('base64') : null; } catch { return null; } },
    decrypt: b => { try { return safeStorage.decryptString(Buffer.from(String(b), 'base64')); } catch { return ''; } },
    notify: (t, b) => { try { if (Notification.isSupported()) new Notification({ title: t, body: b }).show(); } catch {} } });
  const skmusic = require('./lib/skmusic').create({ BrowserWindow, send, apiKeyOverride: () => (store.read('settings', {}) || {}).musicApiKey || '' });
  ipcMain.on('skmusic:player', (_e, n, d) => { try { skmusic.onPlayerEvent(n, d); } catch {} });
  setInterval(() => { try { if (servers._.list().list.some(s => s.external)) send('sks:tick', 1); } catch {} }, 5000).unref();   // a server started in SKBox shows up here

  // remembered SKMusic sign-in, encrypted for this Windows user
  const credGet = () => { try { const c = own.read('musicCred', null); return c && c.u && c.p ? { user: c.u, pass: safeStorage.decryptString(Buffer.from(c.p, 'base64')) } : null; } catch { return null; } };
  const credSet = (u, p) => { try { if (u && p && safeStorage.isEncryptionAvailable()) own.write('musicCred', { u, p: safeStorage.encryptString(p).toString('base64') }); else own.write('musicCred', null); } catch {} };

  // ---- windows ----
  function keepRunning(id) { try { if (id === 'servers') return servers.anyRunning(); if (id === 'music') return !!skmusic.pub().playing; if (id === 'mic') return !!micState.on; } catch {} return false; }
  function maybeQuit() { if (quitting) return; if (!Object.values(wins).some(w => w && !w.isDestroyed()) && !['servers', 'music', 'mic'].some(keepRunning)) app.quit(); }
  function trayUpdate() {
    const hidden = Object.values(wins).some(w => w && !w.isDestroyed() && !w.isVisible()), bg = ['servers', 'music', 'mic'].some(keepRunning);
    if (!hidden && !bg) { if (tray) { tray.destroy(); tray = null; } return; }
    if (!tray) { tray = new Tray(nativeImage.createFromPath(path.join(ICO, 'hub.png')).resize({ width: 16, height: 16 })); tray.on('click', () => { const id = Object.keys(wins)[0]; if (id) openWin(id); }); }
    tray.setToolTip(APPS[LITE].name + ' (running)'); tray.setContextMenu(Menu.buildFromTemplate([...Object.keys(wins).map(id => ({ label: 'Open ' + APPS[id].name, click: () => openWin(id) })), { type: 'separator' }, { label: 'Quit (stops servers, music and the mic)', click: () => { quitting = true; app.quit(); } }]));
  }
  function openWin(id) {
    if (wins[id] && !wins[id].isDestroyed()) { const w = wins[id]; if (w.isMinimized()) w.restore(); w.show(); w.focus(); return w; }
    const meta = { servers: [1020, 700], music: [1120, 740], mic: [480, 700] }[id], d = appDir(id); if (!meta || !d) return null;
    const w = new BrowserWindow({ width: meta[0], height: meta[1], minWidth: id === 'mic' ? 420 : 760, minHeight: 520, title: APPS[id].name, backgroundColor: '#0e1116', icon: path.join(d, 'icon.png'), show: false, autoHideMenuBar: true,
      webPreferences: { preload: path.join(__dirname, 'litePreload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, backgroundThrottling: id === 'servers', devTools: !packaged } });
    w.setMenuBarVisibility(false); wins[id] = w; w.loadFile(path.join(d, readManifest(d).main || 'index.html'), { query: { app: id } }); w.once('ready-to-show', () => w.show());
    w.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    w.webContents.on('will-navigate', (e, url) => { if (!/^file:/i.test(url)) { e.preventDefault(); if (/^https?:\/\//i.test(url)) shell.openExternal(url); } });
    w.on('close', e => { if (!quitting && keepRunning(id)) { e.preventDefault(); w.hide(); trayUpdate(); } });
    w.on('closed', () => { delete wins[id]; trayUpdate(); setTimeout(maybeQuit, 400); });
    return w;
  }
  function toggleOverlay(kind) {
    if (overlays[kind] && !overlays[kind].isDestroyed()) { overlays[kind].close(); return false; }
    const d = appDir(kind); if (!d) return false; const c = own.read('overlay_' + kind, {}), wa = screen.getPrimaryDisplay().workArea, W = kind === 'music' ? 360 : 190, H = kind === 'music' ? 96 : 54;
    const w = new BrowserWindow({ width: W, height: H, x: c.x != null ? c.x : wa.x + wa.width - W - 20, y: c.y != null ? c.y : wa.y + 20, frame: false, transparent: true, resizable: false, alwaysOnTop: true, skipTaskbar: true, focusable: false, hasShadow: false, show: false, webPreferences: { preload: path.join(__dirname, 'litePreload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false } });
    w.setAlwaysOnTop(true, 'screen-saver'); if (c.through) w.setIgnoreMouseEvents(true, { forward: true });
    w.loadFile(path.join(d, 'overlay.html'), { query: { app: kind } }); w.once('ready-to-show', () => w.showInactive());
    w.on('moved', () => { const [x, y] = w.getPosition(); own.write('overlay_' + kind, Object.assign(own.read('overlay_' + kind, {}), { x, y })); });
    w.on('closed', () => { delete overlays[kind]; broadcast('overlay:state', { kind, on: false }); }); overlays[kind] = w; broadcast('overlay:state', { kind, on: true }); return true;
  }

  // ---- SKMic: the Windows microphone itself, through one long-running PowerShell ----
  const micState = { on: false, muted: false };
  let micPS = null, micBuf = '', micWait = [];
  function micNative(cmd) {
    return new Promise(res => {
      if (process.platform !== 'win32') return res({ ok: false, error: 'Windows only.' });
      if (!micPS) {
        const script = path.join(__dirname, 'native', 'micctl.ps1').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
        try { micPS = cp.spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }); } catch { return res({ ok: false, error: 'Could not start PowerShell.' }); }
        micPS.stdout.on('data', d => { micBuf += d.toString('utf8'); let i; while ((i = micBuf.indexOf('\n')) >= 0) { const l = micBuf.slice(0, i).trim(); micBuf = micBuf.slice(i + 1); if (/"ready":true/.test(l)) continue; const w = micWait.shift(); if (w && l) { try { w(JSON.parse(l)); } catch { w({ ok: false, error: l.slice(0, 120) }); } } } });
        micPS.on('exit', () => { micPS = null; micWait.splice(0).forEach(w => w({ ok: false, error: 'The Windows microphone helper stopped.' })); }); micPS.on('error', () => { micPS = null; });
      }
      const done = r => { clearTimeout(t); res(r); }, t = setTimeout(() => { const k = micWait.indexOf(done); if (k >= 0) micWait.splice(k, 1); res({ ok: false, error: 'Windows did not answer in time.' }); }, 8000);
      micWait.push(done); try { micPS.stdin.write(cmd + '\n'); } catch { micWait.pop(); clearTimeout(t); res({ ok: false, error: 'Could not talk to the helper.' }); }
    });
  }
  function regHotkeys() {
    globalShortcut.unregisterAll(); const c = cfg(), out = {};
    const reg = (k, acc, fn) => { out[k] = ''; if (!acc) return; try { out[k] = globalShortcut.register(acc, fn) ? acc : ''; } catch {} };
    if (appDir('mic')) { reg('mic', c.micHotkey, () => { if (wins.mic && !wins.mic.isDestroyed()) wins.mic.webContents.send('x:event', 'mic:toggle'); }); reg('overlay', c.overlayHotkey, () => toggleOverlay('mic')); }
    if (appDir('music')) [['MediaPlayPause', 'musToggle'], ['MediaNextTrack', 'musNext'], ['MediaPreviousTrack', 'musPrev']].forEach(([k, op]) => { try { globalShortcut.register(k, () => { skmusic.run(op, {}).catch(() => {}); }); } catch {} });
    return out;
  }

  // ---- the one door every Lite page uses ----
  ipcMain.handle('x:call', async (e, n, a) => {
    try {
      a = a || {}; n = String(n || '');
      if (n.startsWith('sks')) return await servers.run(n, a);
      if (n === 'musSignInSaved') { const c = credGet(); return c ? await skmusic.run('musLogin', c) : { ok: false, none: true }; }
      if (n === 'musLogin') { const r = await skmusic.run('musLogin', { user: a.user, pass: a.pass }); if (r && r.ok) credSet(a.remember === false ? '' : a.user, a.remember === false ? '' : a.pass); return r; }
      if (n === 'musLogout') { credSet('', ''); return await skmusic.run('musLogout'); }
      if (n.startsWith('mus')) { const r = await skmusic.run(n, a); if (r === null) return { ok: false, error: 'Unknown action.' }; if (r && r.lib && n !== 'musLib') { const l = r.lib; return Object.assign({}, r, { lib: { playlists: (l.playlists || []).map(p => ({ id: p.id, name: p.name })), folders: l.folders || [] } }); } return r; }
      if (n === 'appKV') { if (a.set !== undefined) { store.write('lite_' + a.id, a.set); return { ok: true }; } const v = store.read('lite_' + a.id, undefined); return { ok: true, value: v === undefined ? (a.def === undefined ? null : a.def) : v }; }
      if (n === 'appOverlay') return { ok: true, on: toggleOverlay(String(a.kind)) };
      if (n === 'appOverlayInfo') return { ok: true, on: !!(overlays[a.kind] && !overlays[a.kind].isDestroyed()) };
      if (n === 'appOverlaySet') { const w = overlays[a.kind]; if (w && !w.isDestroyed()) { if (a.through != null) { w.setIgnoreMouseEvents(!!a.through, { forward: true }); } if (a.corner) { const wa = screen.getDisplayNearestPoint(w.getBounds()).workArea, b = w.getBounds(), m = 16; w.setPosition(/l/.test(a.corner) ? wa.x + m : wa.x + wa.width - b.width - m, /t/.test(a.corner) ? wa.y + m : wa.y + wa.height - b.height - m); } } if (a.through != null) own.write('overlay_' + a.kind, Object.assign(own.read('overlay_' + a.kind, {}), { through: !!a.through })); return { ok: true }; }
      if (n === 'appRelay') { Object.values(overlays).concat(Object.values(wins)).forEach(w => { try { if (w && !w.isDestroyed() && w.webContents !== e.sender) w.webContents.send('x:event', String(a.ch), a.data); } catch {} }); return { ok: true }; }
      if (n === 'appHide') { const w = BrowserWindow.fromWebContents(e.sender); if (w) w.close(); return { ok: true }; }
      if (n === 'appOpenUrl') { if (/^https?:\/\//i.test(String(a.url))) shell.openExternal(String(a.url)); return { ok: true }; }
      if (n === 'micSet') { if (a.on != null) micState.on = !!a.on; if (a.muted != null) micState.muted = !!a.muted; if (a.on != null) trayUpdate(); return { ok: true }; }
      if (n === 'micWin') return await micNative(String(a.cmd || '').replace(/[^\w .-]/g, '').slice(0, 40));
      if (n === 'micHotkeys') return { ok: true, hotkeys: regHotkeys(), config: cfg() };
      return { ok: false, error: 'Unknown action: ' + n.slice(0, 30) };
    } catch (er) { return { ok: false, error: String((er && er.message) || er).slice(0, 200) }; }
  });

  // ---- start ----
  if (!app.requestSingleInstanceLock()) { app.quit(); return; }
  app.on('second-instance', (_e, argv) => { const m = (argv || []).map(String).find(x => /^--lite=/.test(x)), id = m ? m.slice(7) : ''; if (APPS[id]) { if (!openWin(id)) dialog.showErrorBox('SKBox', APPS[id].name + ' is not installed. Install it from SKExtras in SKBox.'); } });
  app.whenReady().then(() => {
    { const ses = session.defaultSession; ses.setPermissionRequestHandler((wc, perm, cb) => cb(perm === 'media' && /^file:/i.test(wc.getURL()))); ses.setPermissionCheckHandler((wc, perm) => perm === 'media'); }
    Menu.setApplicationMenu(null); if (process.platform === 'win32') app.setAppUserModelId('net.skbox.lite.' + LITE);
    if (!APPS[LITE] || !openWin(LITE)) { dialog.showErrorBox('SKBox', (APPS[LITE] ? APPS[LITE].name : 'That app') + ' is not installed. Open SKBox, go to SKExtras and install it.'); app.quit(); return; }
    regHotkeys();
  });
  app.on('window-all-closed', () => {});
  let stopping = false;
  app.on('before-quit', e => { quitting = true; if (stopping || !servers.anyRunning()) return; e.preventDefault(); stopping = true; servers.stopAll(20000).finally(() => app.quit()); });
  app.on('will-quit', () => { try { globalShortcut.unregisterAll(); } catch {} try { skmusic.stop(); } catch {} try { micPS && micPS.kill(); } catch {} });
}
module.exports = { run };
