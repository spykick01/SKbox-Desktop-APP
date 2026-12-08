// Pulls a server's files from a hosting panel over FTP, FTPS or SFTP into a local folder.
// Used by SKServers > Import a server > From a host. Everything is confined to the destination folder:
// remote names are checked one by one, symbolic links are skipped, nothing outside the folder is ever written.
const fs = require('fs');
const path = require('path');

const WIN_BAD = /[<>:"|?*\u0000-\u001f]/;
const okName = n => typeof n === 'string' && n.length > 0 && n.length < 200 && n !== '.' && n !== '..' && !/[\\/]/.test(n) && !WIN_BAD.test(n) && !/[. ]$/.test(n);
// big things that can be re-made by the server itself; skipped unless the person asks for everything
const SKIP_DIRS = new Set(['crash-reports', 'cache', '.paper-remapped', '.fabric', 'debug', '.git']);
const skipThis = (rel, isDir, lean) => {
  if (!lean) return false; const parts = rel.split('/'), top = parts[0];
  if (isDir) return SKIP_DIRS.has(parts[parts.length - 1]) && parts.length <= 2;
  if (top === 'logs' && parts.length === 2 && parts[1] !== 'latest.log') return true;   // old logs; latest.log stays (it tells SKBox the Minecraft version)
  return /\.(log\.gz|hprof)$/i.test(rel);
};

function niceError(e, proto) {
  const m = String((e && e.message) || e || ''), c = e && e.code;
  if (c === 'ENOTFOUND' || c === 'EAI_AGAIN') return 'Could not find that address. Check the host name for typos.';
  if (c === 'ECONNREFUSED') return 'The host refused the connection. Check the port, and that you picked the right type (' + (proto === 'sftp' ? 'this host may use FTP instead of SFTP' : 'this host may use SFTP instead of FTP') + ').';
  if (c === 'ETIMEDOUT' || /timed? ?out|Timeout/i.test(m)) return 'The host did not answer in time. Check the address and port, and that the server panel allows outside connections.';
  if (c === 'ECONNRESET' || /ended|closed|reset/i.test(m)) return 'The connection was cut off. Check that you picked the right type (FTP or SFTP) and port.';
  if (/530|Login incorrect|authentication|All configured authentication methods failed|Permission denied/i.test(m)) return 'The host did not accept that user name and password.';
  if (/Handshake failed|no matching/i.test(m)) return 'The host uses security settings SKBox could not agree on. Try FTP or FTPS if the host offers them.';
  if (/certificate|SSL|TLS/i.test(m)) return 'The secure connection failed. Try plain FTP or SFTP if the host offers it.';
  return m.replace(/\s+/g, ' ').slice(0, 160) || 'The connection failed.';
}
const withDetail = (e, proto) => { const msg = niceError(e, proto), raw = String((e && (e.code || e.message)) || '').replace(/\s+/g, ' ').slice(0, 70); return raw && !msg.includes(raw) ? msg + ' (' + raw + ')' : msg; };

// Accepts what people paste from a panel: sftp://user@host:2022/folder, ftp://host, host:2022, host. Returns the pieces it found.
function parseAddress(text) {
  let t = String(text || '').trim(), out = {}; if (!t) return out;
  const m = t.match(/^([a-z][a-z0-9+.-]*):\/\//i); if (m) { const sc = m[1].toLowerCase(); out.proto = sc === 'sftp' || sc === 'ssh' ? 'sftp' : sc === 'ftps' || sc === 'ftpes' ? 'ftps' : sc === 'ftp' ? 'ftp' : undefined; t = t.slice(m[0].length); }
  const slash = t.indexOf('/'); if (slash >= 0) { const d = t.slice(slash); if (d.length > 1) out.dir = decodeURI(d); t = t.slice(0, slash); }
  const at = t.lastIndexOf('@'); if (at >= 0) { out.user = decodeURIComponent(t.slice(0, at).split(':')[0]); t = t.slice(at + 1); }
  const pm = t.match(/^(\[[0-9a-f:]+\]|[^:]+):(\d{1,5})$/i); if (pm) { t = pm[1]; out.port = +pm[2]; }
  out.host = t.replace(/^\[|\]$/g, ''); return out;
}

// ---------- one small interface over both kinds of host ----------
async function connect(cfg) {
  const pa = parseAddress(cfg.host); const proto = ['ftp', 'ftps', 'sftp'].includes(cfg.proto) ? cfg.proto : (pa.proto || 'ftp');
  const host = String(pa.host || '').trim(), user = String(cfg.user || pa.user || '').trim(), pass = String(cfg.pass || '');
  const port = Math.round(+cfg.port || pa.port || (proto === 'sftp' ? 22 : 21)); if (!host) throw new Error('Type the host address.'); if (!(port > 0 && port < 65536)) throw new Error('The port must be a number from 1 to 65535.');
  if (proto === 'sftp') {
    const { Client } = require('ssh2'), conn = new Client();
    await new Promise((res, rej) => { conn.once('ready', res); conn.once('error', rej); conn.connect({ host, port, username: user, password: pass, readyTimeout: 20000, keepaliveInterval: 10000, tryKeyboard: true }); conn.on('keyboard-interactive', (n, i, l, prompts, finish) => finish(prompts.map(() => pass))); });
    const sftp = await new Promise((res, rej) => conn.sftp((e, s) => (e ? rej(e) : res(s))));
    return {
      proto, async home() { return await new Promise(res => sftp.realpath('.', (e, p) => res(e ? '/' : p))); },
      async list(dir) { const l = await new Promise((res, rej) => sftp.readdir(dir || '.', (e, x) => (e ? rej(e) : res(x)))); return l.map(x => ({ name: x.filename, size: x.attrs.size || 0, dir: x.attrs.isDirectory(), link: x.attrs.isSymbolicLink ? x.attrs.isSymbolicLink() : false })); },
      async get(remote, local, onBytes) { await new Promise((res, rej) => { let last = 0; sftp.fastGet(remote, local, { concurrency: 16, chunkSize: 65536, step: t => { onBytes && onBytes(t - last); last = t; } }, e => (e ? rej(e) : res())); }); },
      close() { try { conn.end(); } catch {} }, parallel: 4
    };
  }
  const ftp = require('basic-ftp'), c = new ftp.Client(15000);
  try { await c.access({ host, port, user: user || 'anonymous', password: user ? pass : 'skbox@example.com', secure: proto === 'ftps' ? true : false, secureOptions: { rejectUnauthorized: false } }); } catch (e) { try { c.close(); } catch {} throw e; }
  c.ftp.verbose = false; let tracked = null; c.trackProgress(info => { if (tracked) tracked(info.bytes); });
  return {
    proto, async home() { try { return await c.pwd(); } catch { return '/'; } },
    async list(dir) { const l = await c.list(dir || undefined); return l.map(x => ({ name: x.name, size: x.size || 0, dir: x.isDirectory, link: x.isSymbolicLink })); },
    async get(remote, local, onBytes) { let last = 0; tracked = b => { onBytes && onBytes(b - last); last = b; }; try { await c.downloadTo(local, remote); } finally { tracked = null; } },
    close() { try { c.close(); } catch {} }, parallel: 1
  };
}

const join = (a, b) => (a === '/' || a === '' ? '/' : a.replace(/\/+$/, '') + '/') + b;

// folders and files directly inside one remote folder (what the person browses to pick the server folder)
async function browse(cfg, dir) {
  let c; try { c = await connect(cfg); const start = dir || cfg.dir || await c.home(); const l = await c.list(start);
    const items = l.filter(x => okName(x.name)).sort((a, b) => (b.dir - a.dir) || a.name.localeCompare(b.name)).slice(0, 400).map(x => ({ name: x.name, dir: !!x.dir, size: x.size }));
    const hint = items.some(x => !x.dir && /\.jar$/i.test(x.name)) || items.some(x => !x.dir && x.name === 'server.properties');
    return { ok: true, path: start, items, looksLikeServer: hint, proto: c.proto };
  } catch (e) { return { ok: false, error: withDetail(e, cfg && cfg.proto) }; } finally { if (c) c.close(); }
}

// list every file below `root` (breadth first, with limits so a wrong folder cannot run away)
async function scan(c, root, opts, state) {
  const files = [], dirs = [], q = [{ rel: '', abs: root }]; let skipped = 0, links = 0, bad = 0;
  while (q.length) {
    if (state.cancelled) throw Object.assign(new Error('Cancelled'), { cancelled: true });
    const d = q.shift(); let l; try { l = await c.list(d.abs); } catch (e) { if (!d.rel) throw e; skipped++; continue; }
    for (const x of l) {
      if (!okName(x.name)) { if (x.name !== '.' && x.name !== '..') bad++; continue; }
      if (x.link) { links++; continue; }
      const rel = d.rel ? d.rel + '/' + x.name : x.name;
      if (skipThis(rel, x.dir, opts.lean)) { skipped++; continue; }
      if (x.dir) { dirs.push(rel); q.push({ rel, abs: join(d.abs, x.name) }); } else { files.push({ rel, abs: join(d.abs, x.name), size: x.size || 0 }); state.total += x.size || 0; }
      if (files.length > (opts.maxFiles || 150000)) throw new Error('That folder has far too many files (more than ' + (opts.maxFiles || 150000) + '). Is it the right folder?');
    }
    state.files = files.length; state.note = 'Counting files\u2026 ' + files.length; opts.onProgress && opts.onProgress({ stage: 'scan', files: files.length, bytes: state.total, text: state.note });
  }
  return { files, dirs, skipped, links, bad };
}

// download everything into `dest`. Files that are already there with the same size are kept, so a cut-off download carries on where it stopped.
async function pull(cfg, remoteDir, dest, opts) {
  opts = opts || {}; const state = { cancelled: false, total: 0, done: 0, files: 0 }, res = { ok: false }; let c;
  if (opts.token) opts.token.cancel = () => { state.cancelled = true; try { c && c.close(); } catch {} };
  try {
    c = await connect(cfg); const root = remoteDir || cfg.dir || await c.home();
    const sc = await scan(c, root, opts, state);
    if (!sc.files.length && !sc.dirs.length) throw new Error('That folder is empty.');
    if (opts.freeBytes != null && state.total * 1.03 > opts.freeBytes) { const e = new Error('There is not enough room: the server is ' + (state.total / 1073741824).toFixed(1) + ' GB and the drive has ' + (opts.freeBytes / 1073741824).toFixed(1) + ' GB free.'); e.nospace = true; throw e; }
    fs.mkdirSync(dest, { recursive: true }); sc.dirs.forEach(d => { try { fs.mkdirSync(path.join(dest, ...d.split('/')), { recursive: true }); } catch {} });
    const t0 = Date.now(); let failed = [], nDone = 0, skippedSame = 0; const queue = sc.files.slice(); let lastTick = 0;
    const tick = () => { const now = Date.now(); if (now - lastTick < 150) return; lastTick = now; const sec = Math.max(1, (now - t0) / 1000), rate = state.done / sec, left = rate > 0 ? Math.max(0, (state.total - state.done) / rate) : 0; opts.onProgress && opts.onProgress({ stage: 'copy', files: sc.files.length, doneFiles: nDone, bytes: state.total, doneBytes: state.done, rate, eta: left, text: 'Downloading ' + nDone + ' of ' + sc.files.length + ' files' }); };
    const worker = async w => {   // one connection per worker (SFTP can share a connection, FTP gets one)
      const cl = w === 0 ? c : await connect(cfg); try {
        for (;;) {
          if (state.cancelled) throw Object.assign(new Error('Cancelled'), { cancelled: true });
          const f = queue.shift(); if (!f) return; const local = path.join(dest, ...f.rel.split('/'));
          if (path.relative(dest, local).startsWith('..')) continue;   // belt and braces: never leave the folder
          try { const st = fs.statSync(local); if (st.isFile() && st.size === f.size) { state.done += f.size; nDone++; skippedSame++; tick(); continue; } } catch {}
          fs.mkdirSync(path.dirname(local), { recursive: true }); const part = local + '.skpart';
          let ok = false, lastErr = null;
          for (let attempt = 0; attempt < 3 && !ok; attempt++) {
            let got = 0; try { await cl.get(f.abs, part, b => { got += b; state.done += b; tick(); }); fs.renameSync(part, local); ok = true; }
            catch (e) { state.done -= got; try { fs.unlinkSync(part); } catch {} lastErr = e; if (state.cancelled) throw e; if (e && e.code === 'ENOSPC') throw e; await new Promise(r => setTimeout(r, 400 * (attempt + 1))); }
          }
          if (ok) nDone++; else failed.push(f.rel + ' (' + String((lastErr && lastErr.message) || lastErr).slice(0, 60) + ')');
          tick();
        }
      } finally { if (w !== 0) cl.close(); }
    };
    const n = Math.max(1, Math.min(c.parallel || 1, 4)); await Promise.all(Array.from({ length: n }, (_, i) => worker(i)));
    opts.onProgress && opts.onProgress({ stage: 'copy', files: sc.files.length, doneFiles: nDone, bytes: state.total, doneBytes: state.total, rate: 0, eta: 0, text: 'Done' });
    return { ok: true, dir: dest, files: sc.files.length, bytes: state.total, failed, skipped: sc.skipped, links: sc.links, badNames: sc.bad, resumed: skippedSame };
  } catch (e) {
    if (state.cancelled || (e && e.cancelled)) return { ok: false, cancelled: true, error: 'Cancelled.' };
    if (e && e.code === 'ENOSPC') return { ok: false, error: 'The drive is full. Pick another drive and try again; what was downloaded so far is kept.' };
    return { ok: false, error: e && e.nospace ? e.message : niceError(e, cfg && cfg.proto) };
  } finally { try { c && c.close(); } catch {} }
}

module.exports = { connect, browse, pull, niceError, okName, parseAddress };
