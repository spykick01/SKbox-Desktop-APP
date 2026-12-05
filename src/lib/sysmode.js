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
  const markerFile = () => path.join(ctx.dir, 'projector.on');
  let projActive = false, projNote = '', deskWanted = false, deskBadge = null, btCache = { at: 0, list: [] };
  const helper = () => (ctx.helper ? ctx.helper() : null);

  // ---------------- projector / second screen ----------------
  const sw = arg => new Promise(res => { if (!ctx.isWin) return res(true); exec(DS(), [arg], { windowsHide: true, timeout: 8000 }, e => res(!e)); });
  const count = () => { try { return ctx.screen.getAllDisplays().length; } catch { return 1; } };
  const markOn = () => { try { fs.writeFileSync(markerFile(), String(Date.now())); } catch {} };
  const markOff = () => { try { fs.unlinkSync(markerFile()); } catch {} };
  async function projectorStart() {
    const s = S();
    if (!ctx.isWin) return { ok: true, skipped: true };
    if (!s.projOn) { if (fs.existsSync(markerFile())) { await sw('/internal'); markOff(); } return { ok: true, skipped: true };   // a crashed session left the screen on and the feature is off now: put it back
    }
    if (count() < 2) { await sw('/extend'); for (let i = 0; i < 14 && count() < 2; i++) await wait(500); }
    if (count() < 2) { projActive = false; projNote = 'No second screen was found. Turn the projector on and check the cable. SKBox will try again next time.'; return { ok: false, error: projNote }; }
    const mode = s.projMode || 'extend';
    if (mode === 'external') { await sw('/external'); await wait(2500); } else if (mode === 'clone') { await sw('/clone'); await wait(2500); }
    projActive = true; projNote = ''; markOn(); return { ok: true, mode };
  }
  function projectorStop() {   // runs while SKBox quits, so it waits for the switch
    if (!ctx.isWin || !projActive) return false; projActive = false; markOff();
    if ((S().projExit || 'internal') === 'keep') return false;
    try { execSync(DS(), ['/internal'], { windowsHide: true, timeout: 6000 }); return true; } catch { return false; }
  }
  async function projectorOff() { projActive = false; markOff(); const ok = await sw('/internal'); await wait(1500); return { ok }; }
  // the screen SKBox itself should live on while the projector is in use
  function targetDisplay() {
    if (!projActive) return null;
    try {
      const all = ctx.screen.getAllDisplays(), prim = ctx.screen.getPrimaryDisplay(), mode = S().projMode || 'extend';
      if (all.length < 2 || mode !== 'extend') return mode === 'clone' ? prim : (all[0] || null);
      const others = all.filter(d => d.id !== prim.id).sort((a, b) => b.bounds.width * b.bounds.height - a.bounds.width * a.bounds.height);
      return others[0] || prim;
    } catch { return null; }
  }
  function projInfo() { const s = S(); let n = 1, list = []; try { const all = ctx.screen.getAllDisplays(); n = all.length; list = all.map(d => ({ id: d.id, w: d.bounds.width, h: d.bounds.height, primary: d.id === ctx.screen.getPrimaryDisplay().id })); } catch {} return { ok: true, win: !!ctx.isWin, on: !!s.projOn, mode: s.projMode || 'extend', exit: s.projExit || 'internal', active: projActive, screens: n, list, note: projNote }; }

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
      case 'sysProj': return projInfo();
      case 'sysProjSet': { const s = S(); const p = (a && a.patch) || {}; if (p.projOn !== undefined) s.projOn = !!p.projOn; if (['extend', 'external', 'clone'].includes(p.projMode)) s.projMode = p.projMode; if (['internal', 'keep'].includes(p.projExit)) s.projExit = p.projExit; ctx.store.write('settings', s); return projInfo(); }
      case 'sysProjNow': { const r = await projectorStart(); const d = targetDisplay(); if (d && ctx.moveMain) ctx.moveMain(d); return Object.assign(projInfo(), { ok: !!r.ok, error: r.error }); }
      case 'sysProjOff': { await projectorOff(); const p = ctx.screen.getPrimaryDisplay(); if (ctx.moveMain) ctx.moveMain(p); return projInfo(); }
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
    run, projectorStart, projectorStop, targetDisplay, deskSet, deskOn, applyDesk, btBatteries, projActive: () => projActive,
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
