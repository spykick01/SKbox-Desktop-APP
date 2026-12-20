// SKBox <-> SKExtras: finds the SKExtras app on this PC and opens it (or one of its Lite apps). SKExtras shares SKBox's servers and SKMusic account,
// so nothing needs to be exported or imported between them.
const fs = require('fs'), path = require('path'), cp = require('child_process');
function create(ctx) {
  const cands = () => {
    const la = process.env.LOCALAPPDATA || '', pf = process.env.ProgramFiles || '', pf86 = process.env['ProgramFiles(x86)'] || '', own = ctx.store.read('skextrasPath', '');
    return [own, path.join(la, 'Programs', 'SKExtras', 'SKExtras.exe'), path.join(pf, 'SKExtras', 'SKExtras.exe'), path.join(pf86, 'SKExtras', 'SKExtras.exe')].filter(Boolean);
  };
  const find = () => cands().find(p => { try { return fs.statSync(p).isFile(); } catch { return false; } }) || '';
  const APPS = { hub: '', servers: '--lite=servers', music: '--lite=music', mic: '--lite=mic' };
  async function run(n, a) {
    if (typeof n !== 'string' || !n.startsWith('sx')) return null; a = a || {};
    if (n === 'sxStatus') { const p = find(); return { ok: true, found: !!p, path: p }; }
    if (n === 'sxSetPath') { const p = String(a.path || ''); if (!/skextras.*\.exe$/i.test(path.basename(p)) || !fs.existsSync(p)) return { ok: false, error: 'That is not SKExtras.exe.' }; ctx.store.write('skextrasPath', p); return { ok: true, path: p }; }
    if (n === 'sxLaunch') {
      const p = find(); if (!p) return { ok: false, notFound: true, error: 'SKExtras is not installed on this PC yet.' };
      const id = Object.prototype.hasOwnProperty.call(APPS, a.app) ? a.app : 'hub';
      try { const c = cp.spawn(p, APPS[id] ? [APPS[id]] : [], { detached: true, stdio: 'ignore' }); c.on('error', () => {}); c.unref(); return { ok: true }; } catch (e) { return { ok: false, error: 'Could not start SKExtras.' }; }
    }
    return null;
  }
  return { run, find };
}
module.exports = { create };
