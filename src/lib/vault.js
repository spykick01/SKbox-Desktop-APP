// Save Vault: automatic backups of game saves for any game or emulator.
//  * several save folders (or files) per game, found automatically for the usual emulators and many PC games
//  * a copy when a game starts, when it closes, and (optionally) every few minutes while you play; unchanged saves are skipped
//  * restore any copy (a safety copy of what you have now is made first), pin the ones you never want deleted
//  * lives wherever you like (another drive), and can be moved there with everything checked
// Names start with "vlt" (see run()).
const fs = require('fs'), path = require('path'), crypto = require('crypto');

function create(ctx) {
  const S = () => ctx.store.read('vault', {}), W = v => ctx.store.write('vault', v);
  const now = () => (ctx.now ? ctx.now() : Date.now());
  const cfg = () => Object.assign({ on: true, launch: true, close: true, everyMin: 0, keep: 10 }, S().cfg);
  const defRoot = path.join(ctx.dir, 'vault');
  const root = () => { const d = S().dir; return d && path.isAbsolute(d) ? d : defRoot; };
  const safeId = id => String(id || '').replace(/[^\w.-]/g, '_').slice(0, 60);
  const gdir = id => path.join(root(), safeId(id));
  const appOf = id => (ctx.apps() || []).find(a => a.id === id);
  const env = () => Object.assign({ appdata: '', localappdata: '', documents: '', home: '' }, ctx.env || {});
  const stamp = () => { const d = new Date(now()); const p = n => String(n).padStart(2, '0'); return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()); };
  const busy = new Set();

  const gameCfg = id => { const g = (S().games || {})[id] || {}; const paths = (g.paths || []).slice(); const a = appOf(id); if (a && a.saves && a.saves.path && !paths.includes(a.saves.path)) paths.push(a.saves.path); return { paths, keep: g.keep || cfg().keep }; };
  const setGame = (id, fn) => { const v = S(); v.games = v.games || {}; const g = v.games[id] = v.games[id] || { paths: [] }; fn(g); W(v); };

  // ---------- reading the disk ----------
  async function walk(p, fn, lim) {   // calls fn(file, stat) for every file under p (or p itself when it is a file)
    let n = 0; const go = async d => { let st; try { st = await fs.promises.stat(d); } catch { return; } if (st.isFile()) { if (n++ < (lim || 50000)) await fn(d, st); return; } if (!st.isDirectory()) return; let es; try { es = await fs.promises.readdir(d); } catch { return; } for (const e of es) await go(path.join(d, e)); }; await go(p);
  }
  async function measure(paths) { let bytes = 0, files = 0; const h = crypto.createHash('sha1'); for (const p of paths) { await walk(p, async (f, st) => { bytes += st.size; files++; h.update(path.relative(path.dirname(p), f) + '|' + st.size + '|' + Math.round(st.mtimeMs) + '\n'); }); } return { bytes, files, sig: h.digest('hex') }; }
  async function copyIn(src, dst, onBytes) {
    const st = await fs.promises.stat(src);
    if (st.isFile()) { await fs.promises.mkdir(path.dirname(dst), { recursive: true }); await fs.promises.copyFile(src, dst); onBytes && onBytes(st.size); return; }
    await fs.promises.mkdir(dst, { recursive: true }); for (const e of await fs.promises.readdir(src)) { try { await copyIn(path.join(src, e), path.join(dst, e), onBytes); } catch (err) { if (err && (err.code === 'EBUSY' || err.code === 'EPERM' || err.code === 'ENOENT')) continue; throw err; } }   // a file the game has locked right now is skipped, not fatal
  }
  const freeOf = p => { try { let d = path.resolve(p); while (!fs.existsSync(d)) { const up = path.dirname(d); if (up === d) break; d = up; } const st = fs.statfsSync(d); return Number(st.bavail) * Number(st.bsize); } catch { return null; } };
  const gbT = b => b >= 1073741824 ? (b / 1073741824).toFixed(1) + ' GB' : Math.max(1, Math.round(b / 1048576)) + ' MB';

  // ---------- snapshots ----------
  function listSnaps(id) {
    let names = []; try { names = fs.readdirSync(gdir(id)).filter(n => /^\d{8}-\d{6}/.test(n)); } catch {}
    const out = []; for (const n of names) { try { const m = JSON.parse(fs.readFileSync(path.join(gdir(id), n, 'manifest.json'), 'utf8')); out.push({ name: n, t: m.t, reason: m.reason, bytes: m.bytes || 0, files: m.files || 0, pinned: !!m.pinned, items: (m.items || []).length }); } catch {} }
    return out.sort((a, b) => b.t - a.t || (a.name < b.name ? 1 : -1));
  }
  function prune(id, keep) { const all = listSnaps(id).filter(s => !s.pinned); all.slice(keep).forEach(s => { try { fs.rmSync(path.join(gdir(id), s.name), { recursive: true, force: true }); } catch {} }); }
  async function snapshot(id, reason, o) {
    o = o || {}; reason = String(reason || 'manual'); const a = appOf(id); if (!a) return { ok: false, error: 'That game is gone.' };
    if (busy.has(id)) return { ok: false, error: 'A backup of this game is already running.' }; busy.add(id);
    try {
      const gc = gameCfg(id), paths = gc.paths.filter(p => { try { return fs.existsSync(p); } catch { return false; } });
      if (!gc.paths.length) return { ok: false, error: 'No save folder is set up for this game yet.' };
      if (!paths.length) return { ok: false, error: 'None of the save folders exist yet. Play the game once, then try again.' };
      const m = await measure(paths); if (!m.files) return { ok: false, error: 'The save folders are empty.' };
      const last = listSnaps(id)[0]; if (last && reason !== 'manual' && reason !== 'before-restore') { try { const lm = JSON.parse(fs.readFileSync(path.join(gdir(id), last.name, 'manifest.json'), 'utf8')); if (lm.sig === m.sig) return { ok: true, skipped: true, why: 'Nothing changed since the last backup.' }; } catch {} }
      if (m.bytes > 8 * 1073741824) return { ok: false, error: 'These saves are over 8 GB, which is too big to back up automatically.' };
      const fr = freeOf(root()); if (fr != null && m.bytes * 1.1 > fr) return { ok: false, error: 'Not enough room for the Vault (needs ' + gbT(m.bytes) + ', ' + gbT(fr) + ' free).' };
      const name = stamp() + (busy.size > 99 ? '' : ''), tmp = path.join(gdir(id), '.tmp-' + name); let final = path.join(gdir(id), name); if (fs.existsSync(final)) final += '-' + (Math.random() * 1e4 | 0);
      fs.mkdirSync(path.join(tmp, 'data'), { recursive: true }); const items = [];
      try { let i = 0; for (const p of paths) { const st = fs.statSync(p); await copyIn(p, path.join(tmp, 'data', String(i)), null); items.push({ src: p, kind: st.isDirectory() ? 'dir' : 'file' }); i++; } }
      catch (e) { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {} return { ok: false, error: e && e.code === 'ENOSPC' ? 'The drive is full.' : 'The backup did not finish: ' + String((e && e.message) || e).slice(0, 100) }; }
      fs.writeFileSync(path.join(tmp, 'manifest.json'), JSON.stringify({ t: now(), reason, sig: m.sig, bytes: m.bytes, files: m.files, items, pinned: !!o.pin }, null, 1)); fs.renameSync(tmp, final);
      prune(id, gc.keep); return { ok: true, name: path.basename(final), bytes: m.bytes, files: m.files };
    } finally { busy.delete(id); }
  }
  async function restore(id, name) {
    if (ctx.running && ctx.running(id)) return { ok: false, error: 'Close the game first. Restoring while it runs could damage the save.' };
    const dir = path.join(gdir(id), path.basename(String(name || ''))); let m; try { m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')); } catch { return { ok: false, error: 'That backup could not be read.' }; }
    const safe = await snapshot(id, 'before-restore', { pin: false }); if (!safe.ok && !safe.skipped && !/No save folder|None of the save|empty/.test(safe.error || '')) return { ok: false, error: 'Could not make a safety copy first: ' + safe.error };
    try {
      for (let i = 0; i < m.items.length; i++) {
        const it = m.items[i], from = path.join(dir, 'data', String(i)), dest = it.src, tmpNew = dest + '.skbox-new', tmpOld = dest + '.skbox-old';
        try { fs.rmSync(tmpNew, { recursive: true, force: true }); fs.rmSync(tmpOld, { recursive: true, force: true }); } catch {}
        await copyIn(from, tmpNew, null); const had = fs.existsSync(dest); if (had) fs.renameSync(dest, tmpOld); try { fs.renameSync(tmpNew, dest); } catch (e) { if (had) fs.renameSync(tmpOld, dest); throw e; } if (had) fs.rmSync(tmpOld, { recursive: true, force: true });
      }
      return { ok: true, safety: safe.name || '' };
    } catch (e) { return { ok: false, error: 'The restore did not finish (' + String((e && e.code) || (e && e.message) || e).slice(0, 60) + '). Your safety copy is still in the Vault.' }; }
  }

  // ---------- finding save folders ----------
  function knownFor(a) {
    const E = env(), exe = String(a.exe || '').replace(/^"|"$/g, '').replace(/\s+-.*$/, ''), dir = exe && /[\\/]/.test(exe) ? path.dirname(exe) : '', base = path.basename(exe, path.extname(exe)).toLowerCase(), nm = String(a.name || '').toLowerCase(), J = path.join, out = [];
    const add = (...p) => { if (p.every(Boolean)) out.push(J(...p)); };
    const is = re => re.test(base) || re.test(nm);
    if (is(/cemu/)) { add(dir, 'mlc01', 'usr', 'save'); add(E.appdata, 'Cemu', 'mlc01', 'usr', 'save'); }
    if (is(/dolphin/)) { add(E.appdata, 'Dolphin Emulator', 'GC'); add(E.appdata, 'Dolphin Emulator', 'Wii', 'title'); add(E.appdata, 'Dolphin Emulator', 'StateSaves'); add(dir, 'User', 'GC'); add(dir, 'User', 'Wii', 'title'); add(dir, 'User', 'StateSaves'); }
    if (is(/duckstation/)) { add(E.documents, 'DuckStation', 'memcards'); add(E.documents, 'DuckStation', 'savestates'); add(E.appdata, 'DuckStation', 'memcards'); add(dir, 'memcards'); add(dir, 'savestates'); }
    if (is(/pcsx2/)) { add(E.documents, 'PCSX2', 'memcards'); add(E.documents, 'PCSX2', 'sstates'); add(dir, 'memcards'); add(dir, 'sstates'); }
    if (is(/ppsspp/)) { add(E.documents, 'PPSSPP', 'PSP', 'SAVEDATA'); add(E.documents, 'PPSSPP', 'PSP', 'PPSSPP_STATE'); add(dir, 'memstick', 'PSP', 'SAVEDATA'); }
    if (is(/retroarch/)) { add(dir, 'saves'); add(dir, 'states'); }
    if (is(/yuzu|suyu|sudachi/)) { add(E.appdata, 'yuzu', 'nand', 'user', 'save'); }
    if (is(/ryujinx/)) { add(E.appdata, 'Ryujinx', 'bis', 'user', 'save'); }
    if (is(/minecraft/)) { add(E.appdata, '.minecraft', 'saves'); }
    const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''), want = norm(a.name); const roots = [[E.documents, 'My Games'], [E.home, 'Saved Games'], [E.appdata], [E.localappdata], [E.documents]];
    if (want.length >= 4 && !out.length) for (const r of roots) { const rp = r.every(Boolean) ? J(...r) : ''; if (!rp) continue; let es = []; try { es = fs.readdirSync(rp, { withFileTypes: true }); } catch {} for (const e of es) { if (!e.isDirectory()) continue; const n = norm(e.name); if (n.length >= 4 && (n === want || want.includes(n) || n.includes(want))) out.push(J(rp, e.name)); } }
    const seen = new Set(); return out.filter(p => { if (seen.has(p)) return false; seen.add(p); try { return fs.existsSync(p); } catch { return false; } }).slice(0, 8);
  }

  // ---------- the overview ----------
  async function info() {
    const v = S(), games = []; let total = 0;
    for (const a of ctx.apps() || []) { if (a.kind === 'web' || a.kind === 'music' || a.kind === 'screen') continue; const gc = gameCfg(a.id), snaps = listSnaps(a.id), bytes = snaps.reduce((x, s) => x + s.bytes, 0); total += bytes; games.push({ id: a.id, name: a.name, paths: gc.paths.length, snaps: snaps.length, last: snaps[0] ? snaps[0].t : 0, bytes, pinned: snaps.filter(s => s.pinned).length }); }
    games.sort((x, y) => (y.paths > 0) - (x.paths > 0) || (y.last - x.last) || String(x.name).localeCompare(String(y.name)));
    return { ok: true, cfg: cfg(), root: root(), isDefault: root() === defRoot, def: defRoot, free: freeOf(root()), total, games };
  }
  async function moveRoot(a) {
    let to = String((a && a.to) || '').trim(); if (!to || !path.isAbsolute(to)) return { ok: false, error: 'Pick a folder on the drive you want, like D:\\.' }; to = path.resolve(to);
    if (to !== defRoot && !/vault/i.test(path.basename(to))) to = path.join(to, 'SKBox Vault'); const from = root(); if (to === from) return { ok: false, error: 'The Vault is already there.' };
    const inside = (p, q) => { const r = path.relative(p, q); return !!r && !r.startsWith('..') && !path.isAbsolute(r); }; if (inside(from, to) || inside(to, from)) return { ok: false, error: 'Pick a folder that is not inside the current one.' };
    try { fs.mkdirSync(to, { recursive: true }); fs.accessSync(to, fs.constants.W_OK); } catch (e) { return { ok: false, error: 'SKBox cannot use that folder.' }; }
    const setIt = () => { const v = S(); v.dir = to === defRoot ? '' : to; W(v); };
    if (a.move === false || !fs.existsSync(from)) { setIt(); return { ok: true, moved: false, root: root() }; }
    if (busy.size) return { ok: false, error: 'A backup is running. Try again in a moment.' };
    try { if (fs.readdirSync(to).length) return { ok: false, error: 'That folder is not empty. Pick an empty one.' }; } catch {}
    const m0 = await measure([from]); const fr = freeOf(to); if (fr != null && m0.bytes * 1.05 > fr) return { ok: false, error: 'Not enough room there (needs ' + gbT(m0.bytes) + ', ' + gbT(fr) + ' free).' };
    try { await copyIn(from, to, null); const m1 = await measure([to]); if (m1.files < m0.files || m1.bytes < m0.bytes) throw new Error('The copy did not match the original. Nothing was changed.'); setIt(); try { fs.rmSync(from, { recursive: true, force: true }); } catch {} return { ok: true, moved: true, root: root(), bytes: m0.bytes }; }
    catch (e) { try { fs.rmSync(to, { recursive: true, force: true }); } catch {} return { ok: false, error: String((e && e.message) || e).slice(0, 140) }; }
  }

  // ---------- automatic backups (called by SKBox) ----------
  const lastRun = {};   // id -> when a while-playing copy was last made
  const quiet = (id, why) => { if (!cfg().on) return; snapshot(id, why).then(r => { if (ctx.send && r && !r.ok && !r.skipped && r.error && !/No save folder|None of the save|empty/.test(r.error)) ctx.send('vault:note', { id, text: r.error }); }).catch(() => {}); };
  const handles = a => !!(a && gameCfg(a.id).paths.length);
  function onLaunch(a) { if (!a || !cfg().on || !cfg().launch || !handles(a)) return; lastRun[a.id] = now(); quiet(a.id, 'before-play'); }
  function onClose(a) { if (!a || !cfg().on || !cfg().close || !handles(a)) return; setTimeout(() => quiet(a.id, 'after-play'), ctx.closeDelayMs == null ? 4000 : ctx.closeDelayMs); }
  function tick(game) { if (!game || !cfg().on || !cfg().everyMin || !handles({ id: game.id })) return; if (now() - (lastRun[game.id] || game.startedAt || 0) >= cfg().everyMin * 60000) { lastRun[game.id] = now(); quiet(game.id, 'while-playing'); } }

  async function run(name, a) {
    if (typeof name !== 'string' || !name.startsWith('vlt')) return null; a = a || {}; const id = String(a.id || '');
    try {
      switch (name) {
        case 'vltInfo': return await info();
        case 'vltGame': { if (!appOf(id)) return { ok: false, error: 'That game is gone.' }; const gc = gameCfg(id); return { ok: true, name: appOf(id).name, paths: gc.paths.map(p => ({ path: p, exists: (() => { try { return fs.existsSync(p); } catch { return false; } })() })), keep: gc.keep, snaps: listSnaps(id), running: !!(ctx.running && ctx.running(id)) }; }
        case 'vltSetCfg': { const v = S(), c = Object.assign({}, v.cfg || {}), p = a.patch || {}; ['on', 'launch', 'close'].forEach(k => { if (typeof p[k] === 'boolean') c[k] = p[k]; }); if ([0, 10, 20, 30, 60].includes(+p.everyMin)) c.everyMin = +p.everyMin; if ([3, 5, 10, 20, 50].includes(+p.keep)) c.keep = +p.keep; v.cfg = c; W(v); return { ok: true, cfg: cfg() }; }
        case 'vltAddPath': { const p = path.resolve(String(a.path || '')); if (!a.path || !fs.existsSync(p)) return { ok: false, error: 'That folder or file was not found.' }; if (!appOf(id)) return { ok: false, error: 'That game is gone.' }; if (p === path.parse(p).root) return { ok: false, error: 'Pick the save folder itself, not a whole drive.' }; if (p === path.resolve(root()) || p.startsWith(path.resolve(root()) + path.sep)) return { ok: false, error: 'That is the Vault itself.' }; setGame(id, g => { g.paths = g.paths || []; if (!g.paths.includes(p)) g.paths.push(p); }); return { ok: true }; }
        case 'vltRemovePath': setGame(id, g => { g.paths = (g.paths || []).filter(x => x !== a.path); }); { const ap = appOf(id); if (ap && ap.saves && ap.saves.path === a.path) { ap.saves.path = ''; if (ctx.saveApps) ctx.saveApps(); } } return { ok: true };
        case 'vltDetect': { const ap = appOf(id); if (!ap) return { ok: false, error: 'That game is gone.' }; const have = gameCfg(id).paths, found = knownFor(ap).filter(p => !have.includes(p)); if (a.add && found.length) setGame(id, g => { g.paths = (g.paths || []).concat(found.filter(p => !(g.paths || []).includes(p))); }); return { ok: true, found, added: !!a.add }; }
        case 'vltSnapshot': return await snapshot(id, 'manual', { pin: !!a.pin });
        case 'vltRestore': return await restore(id, a.name);
        case 'vltPin': { const f = path.join(gdir(id), path.basename(String(a.name || '')), 'manifest.json'); try { const m = JSON.parse(fs.readFileSync(f, 'utf8')); m.pinned = !m.pinned; fs.writeFileSync(f, JSON.stringify(m, null, 1)); return { ok: true, pinned: m.pinned }; } catch { return { ok: false, error: 'Not found.' }; } }
        case 'vltDelete': { try { fs.rmSync(path.join(gdir(id), path.basename(String(a.name || ''))), { recursive: true, force: true }); } catch {} return { ok: true }; }
        case 'vltSetKeep': { if ([3, 5, 10, 20, 50].includes(+a.keep)) setGame(id, g => { g.keep = +a.keep; }); return { ok: true }; }
        case 'vltMoveRoot': return await moveRoot(a);
        default: return { ok: false, error: 'Unknown action.' };
      }
    } catch (e) { return { ok: false, error: String((e && e.message) || e).slice(0, 160) }; }
  }
  return { run, onLaunch, onClose, tick, handles, snapshot, _knownFor: knownFor };
}
module.exports = { create };
