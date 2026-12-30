// SKExtras (inside SKBox): installs the lightweight apps (SKServers LITE, SKMusic LITE, SKMic) wherever you choose and starts them.
// The apps' files ship with SKBox, so nothing is downloaded. An installed Lite app starts as its own small window using SKBox's engine
// (SKBox.exe --lite=<app>), without loading SKBox's screens, and shares SKBox's servers and SKMusic account.
const fs = require('fs'), path = require('path'), cp = require('child_process');
const APPS = {
  servers: { name: 'SKServers LITE', folder: 'SKServers-LITE', blurb: 'Run and manage your Minecraft servers in a small window. The same servers as SKBox.', accent: '#22c55e' },
  music: { name: 'SKMusic LITE', folder: 'SKMusic-LITE', blurb: 'SKMusic with your playlists and folders, a mini overlay, controller, mouse and keyboard.', accent: '#ec4899' },
  ai: { name: 'SKAI', folder: 'SKAI', blurb: 'Chat with AI models running on your PC. Group chats where AIs talk to each other, rules and roles, and AIs that message you first. Works on your phone too.', accent: '#8b5cf6' },
  pad: { name: 'SKPad', folder: 'SKPad', blurb: 'Draw pixel art sprites with animation frames and save them as PNG.', accent: '#22c55e' },
  mic: { name: 'SKMic', folder: 'SKMic', blurb: 'Hear yourself, set gain and volume, mute with a hotkey and show an overlay. No voice changers.', accent: '#f97316' }
};
const vcmp = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
const readJSON = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
function copyDir(src, dst) { fs.mkdirSync(dst, { recursive: true }); for (const n of fs.readdirSync(src)) { const a = path.join(src, n), b = path.join(dst, n); fs.statSync(a).isDirectory() ? copyDir(a, b) : fs.copyFileSync(a, b); } }
function create(ctx) {
  // ctx: store, resDir (folder holding packages/), icon(id) -> data url, shell, execPath, execArgs, startMenuDir, desktopDir, pickFolder(), drives(), running(id), defaultRoot
  const cfg = () => Object.assign({ root: '', apps: {}, shortcuts: { startMenu: true, desktop: false }, micHotkey: 'Ctrl+Alt+M', overlayHotkey: 'Ctrl+Alt+O' }, ctx.store.read('skextras', {}));
  const save = c => ctx.store.write('skextras', c);
  const bundled = id => readJSON(path.join(ctx.resDir, 'packages', id, 'manifest.json'));
  const appDir = id => { const a = cfg().apps[id]; return a && a.dir && fs.existsSync(path.join(a.dir, 'manifest.json')) ? a.dir : ''; };
  const lnk = (id, where) => path.join(where === 'desktop' ? ctx.desktopDir : ctx.startMenuDir, APPS[id].name + '.lnk');
  function shortcuts(id) {
    if (process.platform !== 'win32') return; const c = cfg(), d = appDir(id), ico = d ? path.join(d, 'icon.ico') : '';
    [['start', c.shortcuts.startMenu], ['desktop', c.shortcuts.desktop]].forEach(([w, on]) => { const f = lnk(id, w); try { if (on && d) { fs.mkdirSync(path.dirname(f), { recursive: true }); ctx.shell.writeShortcutLink(f, 'create', { target: ctx.execPath, args: ctx.execArgs.concat(['--lite=' + id]).map(a => /\s/.test(a) ? '"' + a + '"' : a).join(' '), description: APPS[id].name, icon: ico, iconIndex: 0, appUserModelId: 'net.skbox.lite.' + id }); } else fs.unlinkSync(f); } catch {} });
  }
  const dropShortcuts = id => ['start', 'desktop'].forEach(w => { try { fs.unlinkSync(lnk(id, w)); } catch {} });
  const free = p => { try { const s = fs.statfsSync(p); return Number(s.bavail) * Number(s.bsize); } catch { return null; } };
  function list() {
    const c = cfg();
    return Object.keys(APPS).map(id => { const b = bundled(id), d = appDir(id), m = d ? readJSON(path.join(d, 'manifest.json')) : null;
      return { id, name: APPS[id].name, blurb: APPS[id].blurb, accent: APPS[id].accent, available: b ? b.version : '', installed: !!d, version: m ? m.version : '', where: d ? path.dirname(path.dirname(d)) : '', dir: d, updateAvailable: !!(d && b && m && vcmp(b.version, m.version) > 0), missing: !!(c.apps[id] && !d), sizeKB: b ? b.sizeKB || 0 : 0, running: ctx.running ? !!ctx.running(id) : false, icon: ctx.icon ? ctx.icon(id) : '' }; });
  }
  function install(id, parent) {
    if (!APPS[id]) return { ok: false, error: 'Unknown app.' }; const b = bundled(id); if (!b) return { ok: false, error: 'This SKBox does not include ' + APPS[id].name + '.' };
    const c = cfg(); parent = String(parent || c.root || ctx.defaultRoot || ''); if (!path.isAbsolute(parent)) return { ok: false, error: 'Pick a full folder path, like D:\\Apps.' };
    const base = /skextras\s*$/i.test(parent.replace(/[\\/]+$/, '')) ? parent : path.join(parent, 'SKExtras'), dest = path.join(base, APPS[id].folder);
    try { fs.mkdirSync(base, { recursive: true }); fs.accessSync(base, fs.constants.W_OK); } catch (e) { return { ok: false, error: 'SKBox cannot write to ' + parent + ' (' + (e.code || 'error') + ').' }; }
    const f = free(base); if (f != null && f < (b.sizeKB || 500) * 2048) return { ok: false, error: 'Not enough free space on that drive.' };
    try { const stage = dest + '.new'; fs.rmSync(stage, { recursive: true, force: true }); copyDir(path.join(ctx.resDir, 'packages', id), stage); fs.rmSync(dest, { recursive: true, force: true }); fs.renameSync(stage, dest); }
    catch (e) { return { ok: false, error: 'Could not copy the app: ' + String(e.message).slice(0, 100) }; }
    c.apps[id] = { dir: dest, version: b.version, at: Date.now() }; if (!c.root) c.root = parent; save(c); shortcuts(id); return { ok: true, dir: dest, version: b.version };
  }
  const parentOf = id => { const a = cfg().apps[id]; return a ? path.dirname(path.dirname(a.dir)) : ''; };
  function uninstall(id, wipe) {
    const c = cfg(), a = c.apps[id]; if (!a) return { ok: false, error: 'It is not installed.' };
    if (ctx.running && ctx.running(id)) return { ok: false, error: APPS[id].name + ' is open. Close it first.' };
    try { fs.rmSync(a.dir, { recursive: true, force: true }); const up = path.dirname(a.dir); if (fs.existsSync(up) && !fs.readdirSync(up).length) fs.rmdirSync(up); } catch (e) { return { ok: false, error: 'Could not remove the files: ' + String(e.message).slice(0, 100) }; }
    delete c.apps[id]; save(c); dropShortcuts(id); if (wipe) ctx.store.write('lite_' + id, null);
    return { ok: true, note: id === 'servers' ? 'Your servers were not touched. They are still in SKBox.' : id === 'music' ? 'Your playlists stay in your SKMusic account.' : '' };
  }
  async function run(n, a) {
    if (typeof n !== 'string' || !n.startsWith('sx')) return null; a = a || {};
    switch (n) {
      case 'sxList': { const c = cfg(); let drives = []; try { drives = ctx.drives ? await ctx.drives() : []; } catch {} return { ok: true, apps: list(), config: c, defaultRoot: ctx.defaultRoot, drives }; }
      case 'sxInstall': return install(String(a.id), a.parent);
      case 'sxUninstall': return uninstall(String(a.id), !!a.wipe);
      case 'sxReinstall': { if (!appDir(a.id)) return { ok: false, error: 'It is not installed.' }; return install(String(a.id), parentOf(a.id)); }
      case 'sxUpdate': { const out = []; for (const x of list().filter(y => y.updateAvailable && (!a.id || y.id === a.id))) out.push(Object.assign({ id: x.id }, install(x.id, parentOf(x.id)))); return { ok: true, results: out }; }
      case 'sxMove': { const old = cfg().apps[a.id]; if (!old) return { ok: false, error: 'It is not installed.' }; if (ctx.running && ctx.running(a.id)) return { ok: false, error: 'Close it first.' }; const r = install(String(a.id), a.parent); if (r.ok && old.dir !== r.dir) { try { fs.rmSync(old.dir, { recursive: true, force: true }); } catch {} } return r; }
      case 'sxLaunch': { const id = String(a.app); if (!APPS[id]) return { ok: false, error: 'Unknown app.' }; if (!appDir(id)) return { ok: false, notInstalled: true, error: APPS[id].name + ' is not installed yet.' };
        try { const c = cp.spawn(ctx.execPath, ctx.execArgs.concat(['--lite=' + id]), { detached: true, stdio: 'ignore' }); c.on('error', () => {}); c.unref(); return { ok: true }; } catch { return { ok: false, error: 'Could not start it.' }; } }
      case 'sxConfig': { const c = cfg(); if (typeof a.root === 'string') c.root = a.root; if (a.shortcuts) c.shortcuts = { startMenu: !!a.shortcuts.startMenu, desktop: !!a.shortcuts.desktop }; if (a.micHotkey != null) c.micHotkey = String(a.micHotkey).slice(0, 40); if (a.overlayHotkey != null) c.overlayHotkey = String(a.overlayHotkey).slice(0, 40); if (typeof a.aiAutoStart === 'boolean') { c.aiAutoStart = a.aiAutoStart; try { ctx.setAutoStart && ctx.setAutoStart(a.aiAutoStart); } catch {} } save(c); Object.keys(c.apps).forEach(shortcuts); return { ok: true, config: c }; }
      case 'sxOpenFolder': { const x = cfg().apps[a.id]; if (x) ctx.shell.openPath(x.dir); return { ok: !!x }; }
      default: return null;
    }
  }
  return { run, list, APPS, appDir, vcmp };
}
module.exports = { create, APPS, vcmp };
