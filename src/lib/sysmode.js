// Console-style system features:
//  * Projector / second screen: the extra screen is only switched on while SKBox is open (Windows' own DisplaySwitch.exe).
//  * Desktop mode: the controller works as mouse and keyboard in any app (the native helper does the input).
//  * Screen off: like the Switch's sleep, the picture goes dark and any controller press wakes it.
//  * Battery of wireless controllers that XInput cannot read (PlayStation, Switch Pro ... when paired by Bluetooth).
const fs = require('fs');
const path = require('path');

const PS_BAT = "$o=@(); Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.FriendlyName -match 'controller|gamepad|dualsense|dualshock|joy-con|wireless' -and $_.InstanceId -match '^(BTH|BTHENUM|HID)' } | ForEach-Object { $p = Get-PnpDeviceProperty -InstanceId $_.InstanceId -KeyName '{104EA319-6EE2-4701-BD47-8DDBF425BBAA} 2' -ErrorAction SilentlyContinue; if ($p -and $p.Data -ne $null -and $p.Type -ne 'Empty') { $o += [pscustomobject]@{ n = [string]$_.FriendlyName; p = [int]$p.Data } } }; ConvertTo-Json -Compress -InputObject @($o)";

function parseBat(out) {
  let j; try { j = JSON.parse(String(out || '').trim() || '[]'); } catch { return []; }
  if (!Array.isArray(j)) j = j ? [j] : [];
  const seen = new Set(), res = [];
  j.forEach(x => { if (!x || typeof x.n !== 'string') return; const p = Math.round(+x.p); if (!(p >= 0 && p <= 100)) return; const n = x.n.replace(/\s+/g, ' ').trim().slice(0, 40); if (seen.has(n)) return; seen.add(n); res.push({ name: n, pct: p }); });
  return res;
}

function create(ctx) {
  const S = () => ctx.store.read('settings', {});
  const exec = ctx.execFile || require('child_process').execFile, execSync = ctx.execFileSync || require('child_process').execFileSync;
  const sys32 = () => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
  const DS = () => path.join(sys32(), 'DisplaySwitch.exe');
  const wait = ms => new Promise(r => setTimeout(r, ms));
  let deskWanted = false, deskBadge = null, btCache = { at: 0, list: [] };
  const helper = () => (ctx.helper ? ctx.helper() : null);

  // ---------------- Project mode ----------------
  // One chosen screen (a projector, a TV ...) is switched ON while SKBox is open and OFF again afterwards. Every other screen is left exactly as it is.
  // The turning on and off is done by the native helper through the Windows display-config API; if SKBox crashes the helper still turns it off.
  let projActive = false, projId = '', projGeo = null, projNote = '', projBusy = false, projLast = '';
  const note = t => { projLast = new Date().toLocaleTimeString() + '  ' + t; try { require('fs').appendFileSync(path.join(ctx.dir, 'project-mode.log'), new Date().toISOString() + '  ' + t + '\n'); } catch {} };
  async function helperReady(ms) { for (let t = 0; t < (ms || 10000); t += 250) { const h = helper(); if (h && h.ready) return h; await wait(250); } return null; }
  const nameOf = m => (m && m.name) || 'Screen';
  async function projectorStart(force) {
    const s = S(); if (!ctx.isWin) return { ok: true, skipped: true };
    const wantLaunch = !!(force || (s.projOn && s.projAuto !== false) || (ctx.cliProject && ctx.cliProject()));
    if (!wantLaunch) return { ok: true, skipped: true };
    if (!s.projScreen) { projNote = 'Choose which screen is the project screen first (Settings > Project mode).'; return { ok: false, error: projNote }; }
    if (projBusy) return { ok: false, error: 'Project mode is busy. Try again in a moment.' }; projBusy = true;
    try {
      const h = await helperReady(12000); if (!h) { projNote = 'The controller helper is not running, so SKBox cannot switch screens. Copy diagnostics (Extras & QOL) tells why.'; return { ok: false, error: projNote }; }
      let mons = await h.monitors(); if (!mons) { projNote = 'Windows did not list the screens.'; return { ok: false, error: projNote }; }
      let m = mons.find(x => x.id === s.projScreen);
      if (!m) { projNote = (s.projScreenName || 'The project screen') + ' is not connected. Check the cable and that it is switched on.'; return { ok: false, error: projNote }; }
      if (m.active) note(nameOf(m) + ' was already on, so nothing to switch on');
      if (!m.active) {
        const r = await h.monitorSet(true, m.id); note('turn ON ' + nameOf(m) + ': ' + (r.ok ? 'worked (' + (r.how || '') + ')' : r.error)); if (!r.ok) { projNote = 'Could not turn on ' + nameOf(m) + ': ' + r.error; return { ok: false, error: projNote }; }
        await wait(2500); mons = (await h.monitors()) || mons; m = mons.find(x => x.id === s.projScreen) || m;
      }
      projId = m.id; projGeo = m.geo ? { x: m.x, y: m.y, w: m.w, h: m.h } : null; projActive = true; projNote = ''; h.projGuard(m.id);
      return { ok: true, name: nameOf(m) };
    } finally { projBusy = false; }
  }
  async function projectorStop() {   // used on quit too, so it waits for Windows
    if (!projActive) return false; projActive = false; const id = projId, h = helper(); projGeo = null;
    if (!h || !h.ready) return false;
    if ((S().projExit || 'off') === 'off') { const r = await h.monitorSet(false, id, 12000); note('turn OFF: ' + (r.ok ? 'worked (' + (r.how || '') + ')' : r.error)); if (!r.ok) projNote = 'The project screen could not be switched off: ' + r.error; h.projGuard(null); return !!r.ok; }
    h.projGuard(null); return false;
  }
  // the Electron display that is the project screen
  function targetDisplay() {
    if (!projActive) return null;
    try {
      const all = ctx.screen.getAllDisplays(), prim = ctx.screen.getPrimaryDisplay();
      if (projGeo && ctx.screen.dipToScreenRect) { const hit = all.find(d => { const r = ctx.screen.dipToScreenRect(null, d.bounds); return Math.abs(r.x - projGeo.x) < 3 && Math.abs(r.y - projGeo.y) < 3 && Math.abs(r.width - projGeo.w) < 3 && Math.abs(r.height - projGeo.h) < 3; }); if (hit) return hit; }
      const others = all.filter(d => d.id !== prim.id); return others.length ? others[others.length - 1] : prim;
    } catch { return null; }
  }
  async function projInfo(live) {
    const s = S(), h = helper(); let screens = null;
    if (live && h && h.ready) screens = await h.monitors(6000);
    return { ok: true, win: !!ctx.isWin, helper: !!(h && h.ready), on: !!s.projOn, screen: s.projScreen || '', screenName: s.projScreenName || '', auto: s.projAuto !== false, exit: s.projExit || 'off', active: projActive, note: projNote, last: projLast, screens: screens || [] };
  }

  // ---------------- desktop mode (controller = mouse + keyboard) ----------------
  const speed = () => Math.max(1, Math.min(10, +S().deskSpeed || 5));
  function applyDesk() {   // what the helper should be doing right now
    const h = helper(); if (!h || !h.ready) return;
    h.desk(deskWanted && !(ctx.overlayOpen && ctx.overlayOpen()), speed(), S().deskChord !== false);
  }
  function badge(on) {
    try {
      if (!on) { if (deskBadge && !deskBadge.isDestroyed()) deskBadge.destroy(); deskBadge = null; return; }
      if (deskBadge && !deskBadge.isDestroyed()) return;
      const d = ctx.screen.getPrimaryDisplay(), tb = targetDisplay() || d, b = tb.bounds, W = 330, H = 40;
      deskBadge = new ctx.BrowserWindow({ x: b.x + b.width - W - 16, y: b.y + 12, width: W, height: H, frame: false, transparent: true, resizable: false, movable: false, focusable: false, skipTaskbar: true, hasShadow: false, show: false, alwaysOnTop: true });
      deskBadge.setAlwaysOnTop(true, 'screen-saver'); deskBadge.setIgnoreMouseEvents(true);
      deskBadge.loadURL('data:text/html,' + encodeURIComponent('<body style="margin:0;font:600 14px Segoe UI,sans-serif;color:#fff"><div style="margin:2px;padding:9px 14px;border-radius:12px;background:rgba(20,22,36,.88);border:1px solid rgba(255,255,255,.25);white-space:nowrap">\u{1F5B1} Mouse mode \u00B7 hold View + Start to turn off</div>'));
      deskBadge.once('ready-to-show', () => { try { deskBadge.showInactive(); } catch {} });
    } catch {}
  }
  function deskSet(on, why) {
    on = !!on; if (on === deskWanted) { applyDesk(); return { ok: true, on }; }
    deskWanted = on; applyDesk(); badge(on); if (ctx.lockUI) ctx.lockUI();
    if (ctx.toast) ctx.toast(on ? 'Mouse mode on. Left stick moves the pointer, A clicks, Y types.' : 'Mouse mode off' + (why ? ' (' + why + ')' : ''));
    return { ok: true, on };
  }
  const deskOn = () => deskWanted;

  // ---------------- screen off ----------------
  function screenOff() { const h = helper(); if (!h || !h.ready) return { ok: false, error: 'The controller helper is not running, so SKBox cannot wake the screen again. Use the Windows power button for now.' }; h.screen(false); return { ok: true }; }

  // ---------------- wireless controller batteries (Bluetooth) ----------------
  async function btBatteries(force) {
    if (!ctx.isWin) return btCache.list;
    if (!force && Date.now() - btCache.at < 60000) return btCache.list;
    btCache.at = Date.now();
    return await new Promise(res => exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', PS_BAT], { windowsHide: true, timeout: 12000 }, (e, out) => { if (!e) btCache.list = parseBat(out); res(btCache.list); }));
  }

  async function run(n, a) {
    switch (n) {
      case 'sysProj': return await projInfo(!!(a && a.live));
      case 'sysProjSet': { const s = S(), p = (a && a.patch) || {}; if (p.projOn !== undefined) s.projOn = !!p.projOn; if (typeof p.projScreen === 'string') { s.projScreen = p.projScreen.slice(0, 300); s.projScreenName = String(p.projScreenName || '').slice(0, 80); } if (p.projAuto !== undefined) s.projAuto = !!p.projAuto; if (['off', 'keep'].includes(p.projExit)) s.projExit = p.projExit; ctx.store.write('settings', s); return await projInfo(false); }
      case 'sysProjNow': { const r = await projectorStart(true); const d = targetDisplay(); if (r.ok && d && ctx.moveMain) ctx.moveMain(d); return Object.assign(await projInfo(false), { ok: !!r.ok, error: r.error }); }
      case 'sysProjOff': { if (!projActive && S().projScreen && helper() && helper().ready) { const r0 = await helper().monitorSet(false, S().projScreen, 12000); note('turn OFF (manual): ' + (r0.ok ? 'worked (' + (r0.how || '') + ')' : r0.error)); if (!r0.ok) projNote = r0.error; else projNote = ''; } else await projectorStop(); if (ctx.moveMain) ctx.moveMain(ctx.screen.getPrimaryDisplay()); return await projInfo(false); }
      case 'sysProjToggle': return run(projActive ? 'sysProjOff' : 'sysProjNow');
      case 'sysProjShortcut': return ctx.makeShortcut ? ctx.makeShortcut() : { ok: false, error: 'Not available here.' };
      case 'sysDesk': return { ok: true, on: deskWanted, speed: speed(), chord: S().deskChord !== false, auto: S().deskAutoOff !== false, helper: !!(helper() && helper().ready) };
      case 'sysDeskSet': { const s = S(), p = (a && a.patch) || {}; if (p.deskSpeed != null) s.deskSpeed = Math.max(1, Math.min(10, Math.round(+p.deskSpeed) || 5)); if (p.deskChord !== undefined) s.deskChord = !!p.deskChord; if (p.deskAutoOff !== undefined) s.deskAutoOff = !!p.deskAutoOff; ctx.store.write('settings', s); applyDesk(); return run('sysDesk'); }
      case 'sysDeskToggle': { const h = helper(); if (!(a && a.on === false) && (!h || !h.ready)) return { ok: false, error: 'The controller helper is not running, so mouse mode cannot start. Copy diagnostics in Extras & QOL tells why.' }; return deskSet(a && a.on !== undefined ? a.on : !deskWanted); }
      case 'sysScreenOff': return screenOff();
      case 'sysHelperFix': return ctx.fixHelper ? ctx.fixHelper() : { ok: false, error: 'Not available' };
      case 'sysBatteries': { const bt = await btBatteries(!!(a && a.force)); const h = helper(); if (h && h.ready && a && a.force) h.batteryNow(); return { ok: true, x: ctx.batteries ? ctx.batteries() : {}, bt }; }
    }
    return null;
  }

  return {
    run, projectorStart, projectorStop, targetDisplay, projToggle: () => run('sysProjToggle'), deskSet, deskOn, applyDesk, btBatteries, projActive: () => projActive, projLast: () => projLast,
    onHelperReady() { applyDesk(); },
    onHelperEvent(kind, arg, rest) {
      if (kind === 'toggle') { const h = helper(); deskSet(!deskWanted); return; }
      if (kind === 'osk' && ctx.openOsk) ctx.openOsk(rest);
    },
    onGameStart() { if (deskWanted && S().deskAutoOff !== false) deskSet(false, 'a game started'); },
    stop() { badge(false); }
  };
}
module.exports = { create, parseBat };
