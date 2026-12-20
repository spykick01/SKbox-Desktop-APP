// SKServers: create, run and manage Minecraft servers on this PC, with a plugin / mod installer (Modrinth and SpigotMC).
// Everything that touches the network, a process or an archive goes through ctx so it can be tested without a real PC.
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), crypto = require('crypto'), net = require('net');

const UA = 'SKBox-SKServers/1.22.0';
const TYPES = {
  paper: { name: 'Paper', blurb: 'Fast and plugin-ready. The best choice for most servers.', dir: 'plugins', loaders: ['paper', 'spigot', 'bukkit'], spiget: true },
  purpur: { name: 'Purpur', blurb: 'Paper with extra gameplay options. Plugins work the same.', dir: 'plugins', loaders: ['purpur', 'paper', 'spigot', 'bukkit'], spiget: true },
  fabric: { name: 'Fabric', blurb: 'Light and fast, for mods instead of plugins.', dir: 'mods', loaders: ['fabric'], spiget: false },
  vanilla: { name: 'Vanilla', blurb: 'The plain Mojang server. No plugins or mods.', dir: null, loaders: [], spiget: false }
};
const FEATURED = {
  plugins: ['luckperms', 'chunky', 'spark', 'worldedit', 'worldguard', 'essentialsx', 'viaversion', 'geyser', 'floodgate', 'coreprotect', 'placeholderapi', 'bluemap', 'dynmap', 'squaremap', 'multiverse-core', 'griefprevention'],
  mods: ['fabric-api', 'lithium', 'ferrite-core', 'krypton', 'c2me-fabric', 'spark', 'chunky', 'luckperms', 'simple-voice-chat', 'ledger']
};
const PACKS = {
  plugins: [
    { id: 'starter', name: 'Starter pack', desc: 'LuckPerms (permissions), Chunky (pre-generate the world) and spark (find lag).', slugs: ['luckperms', 'chunky', 'spark'] },
    { id: 'bedrock', name: 'Bedrock players', desc: 'Geyser and Floodgate let phone and console players join. They also need UDP port 19132 open.', slugs: ['geyser', 'floodgate'] },
    { id: 'map', name: 'Live map', desc: 'BlueMap: a map of your world in a web browser.', slugs: ['bluemap'] }
  ],
  mods: [
    { id: 'starter', name: 'Performance pack', desc: 'Fabric API, Lithium, FerriteCore and Krypton for a smoother server.', slugs: ['fabric-api', 'lithium', 'ferrite-core', 'krypton'] }
  ]
};
const PROP_DEFAULTS = { motd: 'A Minecraft Server', 'max-players': '20', difficulty: 'easy', gamemode: 'survival', pvp: 'true', 'online-mode': 'true', 'white-list': 'false', 'allow-flight': 'false', 'view-distance': '10', 'simulation-distance': '10', 'spawn-protection': '16', 'enable-command-block': 'false', hardcore: 'false', 'allow-nether': 'true', 'spawn-monsters': 'true', 'spawn-animals': 'true', 'level-name': 'world', 'level-seed': '', 'server-port': '25565' };

// ---------- small helpers ----------
const RELEASE = /^\d+(\.\d+){1,2}$/;
function cmpVer(a, b) { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { const d = (y[i] || 0) - (x[i] || 0); if (d) return d; } return 0; }   // newest first
const atLeast117 = v => { const [a, b] = String(v).split('.').map(Number); return a >= 26 || (a === 1 && b >= 17); };
function javaFor(v) { const [a, b, c] = String(v).split('.').map(Number); if (a >= 26) return 25; if (a === 1 && (b > 20 || (b === 20 && (c || 0) >= 5))) return 21; if (a === 1 && b < 17) return 8; return 17; }
function parseJavaMajor(text) { const m = /version "(\d+)(?:\.(\d+))?/.exec(String(text || '')); if (!m) return 0; return +m[1] === 1 ? +(m[2] || 0) : +m[1]; }
const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'server';
const safeFile = s => String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').slice(0, 120);
const psq = s => "'" + String(s).replace(/'/g, "''") + "'";
const stripAnsi = s => String(s).replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').replace(/\r/g, '');
const ms = n => new Promise(r => setTimeout(r, n));

function parseProps(text) {
  const out = [];
  String(text || '').split(/\r?\n/).forEach(line => {
    if (!line.trim() || /^\s*[#!]/.test(line)) { out.push({ raw: line }); return; }
    const m = /^([^=:\s]+)\s*[=:]?\s*(.*)$/.exec(line); if (!m) { out.push({ raw: line }); return; }
    out.push({ k: m[1], v: m[2].replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\([\\:=#!])/g, '$1') });
  });
  return out;
}
const escVal = v => String(v).replace(/\\/g, '\\\\').replace(/[\r\n]+/g, ' ').replace(/[^\x20-\x7e]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
function propsToObj(entries) { const o = {}; entries.forEach(e => { if (e.k) o[e.k] = e.v; }); return o; }
function setProps(text, updates) {
  const entries = parseProps(text); const done = new Set();
  entries.forEach(e => { if (e.k && Object.prototype.hasOwnProperty.call(updates, e.k)) { e.v = String(updates[e.k]); done.add(e.k); } });
  while (entries.length && entries[entries.length - 1].raw === '') entries.pop();
  Object.keys(updates).forEach(k => { if (!done.has(k)) entries.push({ k, v: String(updates[k]) }); });
  return entries.map(e => e.k ? e.k + '=' + escVal(e.v) : e.raw).join('\n').replace(/\n*$/, '\n');
}

// ---- reading a .jar / .zip without unpacking it (only the file list and small entries) ----
const zlib = require('zlib');
function zipEntries(file) {
  let fd; try { fd = fs.openSync(file, 'r'); const size = fs.fstatSync(fd).size, n = Math.min(size, 70000), b = Buffer.alloc(n); fs.readSync(fd, b, 0, n, size - n);
    let e = -1; for (let i = n - 22; i >= 0; i--) if (b.readUInt32LE(i) === 0x06054b50) { e = i; break; } if (e < 0) return null;
    const total = b.readUInt16LE(e + 10), cdSize = b.readUInt32LE(e + 12), cdOff = b.readUInt32LE(e + 16); if (cdOff === 0xffffffff || cdSize > 64 * 1048576) return null;
    const cd = Buffer.alloc(cdSize); fs.readSync(fd, cd, 0, cdSize, cdOff); const out = []; let p = 0;
    for (let i = 0; i < total && p + 46 <= cdSize; i++) { if (cd.readUInt32LE(p) !== 0x02014b50) break; const nl = cd.readUInt16LE(p + 28), xl = cd.readUInt16LE(p + 30), cl = cd.readUInt16LE(p + 32);
      out.push({ name: cd.toString('utf8', p + 46, p + 46 + nl), method: cd.readUInt16LE(p + 10), csize: cd.readUInt32LE(p + 20), usize: cd.readUInt32LE(p + 24), offset: cd.readUInt32LE(p + 42) }); p += 46 + nl + xl + cl; }
    return out; } catch { return null; } finally { if (fd != null) try { fs.closeSync(fd); } catch {} }
}
function zipRead(file, ent) {
  if (!ent || ent.usize > 2 * 1048576) return null; let fd; try { fd = fs.openSync(file, 'r'); const h = Buffer.alloc(30); fs.readSync(fd, h, 0, 30, ent.offset); if (h.readUInt32LE(0) !== 0x04034b50) return null;
    const start = ent.offset + 30 + h.readUInt16LE(26) + h.readUInt16LE(28), raw = Buffer.alloc(ent.csize); fs.readSync(fd, raw, 0, ent.csize, start); return ent.method === 0 ? raw : ent.method === 8 ? zlib.inflateRawSync(raw) : null; } catch { return null; } finally { if (fd != null) try { fs.closeSync(fd); } catch {} }
}
const VER = /(\d{1,2}\.\d{1,2}(?:\.\d{1,2})?)/;
// what is this server jar? { type: paper|purpur|fabric|vanilla|forge|spigot|'' , version }
function inspectJar(file) {
  const ents = zipEntries(file); if (!ents) return { type: '', version: '' }; const by = {}; ents.forEach(e => { by[e.name] = e; }); const names = ents.map(e => e.name); const text = n => { const b = by[n] && zipRead(file, by[n]); return b ? b.toString('utf8') : ''; };
  let type = '', version = ''; const mainClass = text('META-INF/main-class');
  if (/purpurclip|purpurmc/i.test(mainClass) || names.some(n => /^org\/purpurmc\//.test(n))) type = 'purpur'; else if (/paperclip|papermc/i.test(mainClass) || names.some(n => /^io\/papermc\/paperclip\//.test(n))) type = 'paper';
  else if (names.some(n => /^(cpw\/mods\/|net\/minecraftforge\/|net\/neoforged\/)/.test(n))) type = 'forge'; else if (names.some(n => /^net\/fabricmc\//.test(n)) || by['fabric-server-launch.properties']) type = 'fabric';
  else if (names.some(n => /^org\/(bukkit\/craftbukkit|spigotmc)\//.test(n))) type = 'spigot'; else if (by['version.json'] || /minecraft\.bundler|net\.minecraft\.server/i.test(mainClass) || names.some(n => /^net\/minecraft\/server\/Main/.test(n))) type = 'vanilla';
  try { const vj = JSON.parse(text('version.json') || '{}'); version = String(vj.id || vj.name || ''); } catch {}
  if (!/^\d+(\.\d+){1,2}$/.test(version)) { const m = VER.exec(text('META-INF/versions.list')); version = m ? m[1] : ''; }
  return { type, version };
}

function create(ctx) {
  const F = ctx.fetch || ((u, o) => fetch(u, o)), now = () => (ctx.now ? ctx.now() : Date.now());
  // a small feed of things that happened (crashes, joins, automation), kept in memory; the phone page polls it for alerts
  const events = []; let evSeq = 0;
  const evt = (id, kind, msg) => { let nm = ''; try { const sv = find(id); nm = sv ? sv.name : ''; } catch {} const e = { seq: ++evSeq, t: now(), id, name: nm, kind, msg }; events.push(e); if (events.length > 300) events.shift(); try { send('sks:event', e); } catch {} return e; };
  // Where SKBox keeps servers, their backups and the Java it downloads. By default inside SKBox's own data folder (usually on C:), but you can point it at
  // another drive (Settings stores it as 'sksBase'). Everything below reads these at call time, so changing the base takes effect straight away.
  const defBase = ctx.dir; let base = defBase, root, javaRoot, backupRoot, indexFile, movingBase = false;
  const applyBase = b => { base = b; root = path.join(b, 'servers'); javaRoot = path.join(b, 'java'); backupRoot = path.join(b, 'server-backups'); indexFile = path.join(root, '_index.json'); };
  { const b = ctx.store.read('sksBase', ''); applyBase(typeof b === 'string' && b && path.isAbsolute(b) ? b : defBase); }
  const send = (ch, p) => { try { ctx.send && ctx.send(ch, p); } catch {} };
  const runtime = {};   // id -> { proc, state, startedAt, players, log, err, restarts }
  const cache = {};     // url -> { t, v }
  const read = () => { const a = ctx.store.read('servers', []); return Array.isArray(a) ? a : []; };
  const write = a => { ctx.store.write('servers', a); mirror(a); };
  const find = id => read().find(s => s.id === id);
  const update = (id, fn) => { const a = read(), i = a.findIndex(s => s.id === id); if (i < 0) return null; fn(a[i]); write(a); return a[i]; };
  const dirOf = s => s.path ? s.path : path.join(root, s.folder);   // a server SKBox made lives in its own folder; an imported one can stay where it is
  const SIDE = '.skbox-server.json'; let sideCache = {}; const TPS_RE = /TPS from last 1m, 5m, 15m:\s*\*?([\d.]+)/i;
  const sidecarOf = s => ({ skbox: 'server', v: 1, id: s.id, name: s.name, type: s.type, version: s.version, build: s.build || '', ram: s.ram, port: s.port, java: s.java, jar: s.jar || '', plugDir: s.plugDir || '', autoRestart: s.autoRestart !== false, backupOnStop: !!s.backupOnStop, restartAt: s.restartAt || '', motd: s.motd || '' });
  function mirror(a) {   // a second copy of the server list, plus a small file inside each server folder: enough to rebuild the list if SKBox's own settings file were ever lost
    try { fs.mkdirSync(root, { recursive: true }); fs.writeFileSync(indexFile + '.tmp', JSON.stringify({ v: 1, servers: a })); fs.renameSync(indexFile + '.tmp', indexFile); } catch (_) {}
    a.forEach(s => { try { const d = dirOf(s); if (!fs.existsSync(d)) return; const j = JSON.stringify(sidecarOf(s)); if (sideCache[s.id] !== j) { fs.writeFileSync(path.join(d, SIDE), j); sideCache[s.id] = j; } } catch (_) {} });
  }
  // SKBox and SKServers LITE share the same servers. A small lock file in the server folder says which app is running it,
  // so the second app shows "running in SKBox" instead of starting a second copy on the same world.
  const APPNAME = ctx.appName || 'SKBox', lockFile = s => path.join(dirOf(s), '.sk-running.json');
  const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return !!(e && e.code === 'EPERM'); } };
  const lockedBy = s => { try { const j = JSON.parse(fs.readFileSync(lockFile(s), 'utf8')); if (j && j.pid && j.pid !== process.pid && alive(j.pid)) return j; } catch {} return null; };
  const lockSet = (s, pid) => { try { fs.writeFileSync(lockFile(s), JSON.stringify({ pid: process.pid, app: APPNAME, t: Date.now() })); } catch {} };
  const lockClear = s => { try { const j = JSON.parse(fs.readFileSync(lockFile(s), 'utf8')); if (j && j.pid === process.pid) fs.unlinkSync(lockFile(s)); } catch {} };
  const rt = id => runtime[id] || (runtime[id] = { state: 'stopped', players: new Set(), log: [], restarts: [] });
  const stateOf = id => rt(id).state;
  const typeOf = s => { if (s.type === 'custom') { const d = s.plugDir || null; return { name: 'Imported', blurb: 'A server you brought from somewhere else.', dir: d, loaders: d === 'mods' ? ['fabric'] : ['paper', 'spigot', 'bukkit'], spiget: d === 'plugins' }; } return TYPES[s.type] || TYPES.vanilla; };

  // ---------- network ----------
  async function http(url, o) {
    o = o || {}; const c = new AbortController(), t = setTimeout(() => c.abort(), o.timeout || 20000);
    try { const r = await F(url, Object.assign({ signal: c.signal, redirect: 'follow' }, o.init, { headers: Object.assign({ 'User-Agent': UA, Accept: 'application/json' }, o.headers || {}) })); if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; } return r; }
    catch (e) { if (e.name === 'AbortError') throw new Error('The server did not answer in time.'); throw e; } finally { clearTimeout(t); }
  }
  async function json(url, o) { o = o || {}; const c = cache[url]; if (c && now() - c.t < (o.ttl || 0)) return c.v; const r = await http(url, o); const v = await r.json(); if (o.ttl) cache[url] = { t: now(), v }; return v; }
  async function download(url, dest, o) {
    o = o || {}; const r = await http(url, { timeout: 30000, headers: { Accept: '*/*' } }); const tmp = dest + '.part', total = +((r.headers && r.headers.get && r.headers.get('content-length')) || 0);
    fs.mkdirSync(path.dirname(dest), { recursive: true }); const out = fs.createWriteStream(tmp), hash = o.algo ? crypto.createHash(o.algo) : null; let got = 0, failed = null; out.on('error', e => { failed = e; });
    try {
      if (r.body && typeof r.body.getReader === 'function') { const rd = r.body.getReader(); for (;;) { const x = await rd.read(); if (x.done) break; got += x.value.length; if (hash) hash.update(x.value); if (failed) throw failed; if (!out.write(x.value)) await new Promise(res => out.once('drain', res)); if (o.progress) o.progress(got, total); } }
      else { const b = Buffer.from(await r.arrayBuffer()); got = b.length; if (hash) hash.update(b); out.write(b); if (o.progress) o.progress(got, got); }
      await new Promise((res, rej) => { out.on('finish', res); out.on('error', rej); out.end(); });
    } catch (e) { out.destroy(); try { fs.unlinkSync(tmp); } catch {} throw e; }
    if (hash && o.sum && hash.digest('hex').toLowerCase() !== String(o.sum).toLowerCase()) { try { fs.unlinkSync(tmp); } catch {} throw new Error('The download did not match its checksum, so it was thrown away.'); }
    fs.renameSync(tmp, dest); return got;
  }
  const progress = (id, stage, pct, text) => send('sks:progress', { id, stage, pct, text });

  // ---------- server software ----------
  async function versions(type) {
    if (!TYPES[type]) throw new Error('Unknown server software.'); let list = [];
    if (type === 'paper') { const d = await json('https://fill.papermc.io/v3/projects/paper', { ttl: 600000 }); const v = d && d.versions; list = Array.isArray(v) ? v : [].concat(...Object.values(v || {})); }
    else if (type === 'purpur') { const d = await json('https://api.purpurmc.org/v2/purpur', { ttl: 600000 }); list = (d && d.versions) || []; }
    else if (type === 'fabric') { const d = await json('https://meta.fabricmc.net/v2/versions/game', { ttl: 600000 }); list = (d || []).filter(x => x.stable).map(x => x.version); }
    else { const d = await json('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json', { ttl: 600000 }); list = ((d && d.versions) || []).filter(x => x.type === 'release').map(x => x.id); }
    return Array.from(new Set(list.filter(v => RELEASE.test(v) && atLeast117(v)))).sort(cmpVer);
  }
  // returns { url, sum, algo, build }
  async function resolveJar(type, v) {
    if (type === 'paper') {
      const b = await json('https://fill.papermc.io/v3/projects/paper/versions/' + encodeURIComponent(v) + '/builds'); const st = (Array.isArray(b) ? b : []).find(x => x.channel === 'STABLE' && x.downloads && x.downloads['server:default']);
      if (!st) throw new Error('Paper has no stable build for ' + v + ' yet. Pick another version.'); const d = st.downloads['server:default']; return { url: d.url, sum: d.checksums && d.checksums.sha256, algo: 'sha256', build: String(st.id) };
    }
    if (type === 'purpur') { const d = await json('https://api.purpurmc.org/v2/purpur/' + encodeURIComponent(v)); const latest = d && d.builds && d.builds.latest; if (!latest) throw new Error('Purpur has no build for ' + v + '.'); return { url: 'https://api.purpurmc.org/v2/purpur/' + encodeURIComponent(v) + '/' + latest + '/download', build: String(latest) }; }
    if (type === 'fabric') {
      const [lo, ins] = await Promise.all([json('https://meta.fabricmc.net/v2/versions/loader', { ttl: 600000 }), json('https://meta.fabricmc.net/v2/versions/installer', { ttl: 600000 })]);
      const l = (lo || []).find(x => x.stable) || (lo || [])[0], i = (ins || []).find(x => x.stable) || (ins || [])[0]; if (!l || !i) throw new Error('Could not find the Fabric loader.');
      return { url: 'https://meta.fabricmc.net/v2/versions/loader/' + encodeURIComponent(v) + '/' + l.version + '/' + i.version + '/server/jar', build: l.version };
    }
    const m = await json('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json', { ttl: 600000 }), e = ((m && m.versions) || []).find(x => x.id === v); if (!e) throw new Error('Minecraft ' + v + ' was not found.');
    const d = await json(e.url), sv = d && d.downloads && d.downloads.server; if (!sv) throw new Error('Minecraft ' + v + ' has no server download.'); return { url: sv.url, sum: sv.sha1, algo: 'sha1', build: '' };
  }

  // ---------- Java ----------
  const exe = process.platform === 'win32' ? 'java.exe' : 'java';
  const ownJava = major => path.join(javaRoot, String(major), 'bin', exe);
  async function javaVersionOf(p) {
    if (ctx.javaVersionOf) return ctx.javaVersionOf(p);
    return new Promise(res => { try { cp.execFile(p, ['-version'], { timeout: 8000, windowsHide: true }, (e, so, se) => res(parseJavaMajor(String(se || '') + String(so || '')))); } catch { res(0); } });
  }
  async function findJava(major) {
    if (fs.existsSync(ownJava(major))) return { path: ownJava(major), major, own: true };
    let dirs = []; try { dirs = fs.readdirSync(javaRoot).map(Number).filter(n => n >= major).sort((a, b) => a - b); } catch {}
    for (const d of dirs) if (fs.existsSync(ownJava(d))) return { path: ownJava(d), major: d, own: true };
    const cands = []; if (process.env.JAVA_HOME) cands.push(path.join(process.env.JAVA_HOME, 'bin', exe)); cands.push('java');
    for (const c of cands) { const v = await javaVersionOf(c); if (v >= major) return { path: c, major: v, own: false }; }
    return null;
  }
  async function extractZip(zip, dest) {
    if (ctx.extract) return ctx.extract(zip, dest); fs.mkdirSync(dest, { recursive: true });
    try { await new Promise((res, rej) => cp.execFile('tar', ['-xf', zip, '-C', dest], { timeout: 300000, windowsHide: true }, e => e ? rej(e) : res())); }
    catch { await ps('Expand-Archive -LiteralPath ' + psq(zip) + ' -DestinationPath ' + psq(dest) + ' -Force'); }
  }
  function ps(script) { if (ctx.ps) return ctx.ps(script); return new Promise((res, rej) => cp.execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { timeout: 600000, windowsHide: true, maxBuffer: 1 << 24 }, (e, so, se) => e ? rej(new Error(String(se || e.message).slice(0, 200))) : res(so))); }
  async function installJava(major, id) {
    if (process.platform !== 'win32' && !ctx.extract) throw new Error('SKBox can only download Java on Windows. Install Java ' + major + ' and try again.');
    const zip = path.join(javaRoot, 'java-' + major + '.zip'), tmp = path.join(javaRoot, '_tmp' + major);
    progress(id, 'java', 0, 'Downloading Java ' + major + '\u2026');
    await download('https://api.adoptium.net/v3/binary/latest/' + major + '/ga/windows/x64/jre/hotspot/normal/eclipse', zip, { progress: (g, t) => progress(id, 'java', t ? Math.round(g / t * 100) : 0, 'Downloading Java ' + major + '\u2026') });
    progress(id, 'java', 100, 'Unpacking Java ' + major + '\u2026'); fs.rmSync(tmp, { recursive: true, force: true }); await extractZip(zip, tmp);
    const sub = fs.readdirSync(tmp).map(n => path.join(tmp, n)).find(p => fs.existsSync(path.join(p, 'bin', exe))); if (!sub) throw new Error('The Java download did not contain a program.');
    fs.rmSync(path.join(javaRoot, String(major)), { recursive: true, force: true }); fs.renameSync(sub, path.join(javaRoot, String(major))); fs.rmSync(tmp, { recursive: true, force: true }); try { fs.unlinkSync(zip); } catch {}
    return { path: ownJava(major), major, own: true };
  }
  const javaBusy = {};   // major -> promise, so two servers starting together share one Java download
  async function ensureJava(major, id) {
    const have = await findJava(major); if (have) return have;
    if (!javaBusy[major]) javaBusy[major] = installJava(major, id).finally(() => { delete javaBusy[major]; });
    return javaBusy[major];
  }

  // ---------- servers ----------
  const portFree = port => new Promise(res => { const s = net.createServer(); s.once('error', () => res(false)); s.once('listening', () => s.close(() => res(true))); s.listen(port, '0.0.0.0'); });
  const lanIps = () => { const o = []; const n = os.networkInterfaces(); Object.keys(n).forEach(k => (n[k] || []).forEach(a => { if (a.family === 'IPv4' && !a.internal && !/^169\.254\./.test(a.address)) o.push(a.address); })); return o; };
  const iconOf = s => { try { const f = path.join(dirOf(s), 'server-icon.png'); return fs.existsSync(f) ? f : ''; } catch { return ''; } };
  const view = s => { const r = rt(s.id); return Object.assign({}, s, { icon: iconOf(s), inPlace: !!s.path && !s.own, own: !!s.own, drive: driveOf(dirOf(s)), missing: !fs.existsSync(dirOf(s)),  state: r.state === 'stopped' && lockedBy(s) ? 'external' : r.state, external: (r.state === 'stopped' && lockedBy(s)) ? lockedBy(s).app : '', players: Array.from(r.players), startedAt: r.startedAt || 0, tps: r.tps != null && r.proc ? r.tps : null, maxPlayers: r.maxPlayers || 0, stats: r.stats ? { cpu: r.stats.cpu, mem: r.stats.mem } : null, error: r.err || '', progress: r.prog || null, pendingCount: Object.keys(s.pending || {}).length, typeName: typeOf(s).name, pluginDir: typeOf(s).dir, canPlugins: !!typeOf(s).dir, mc: s.version }); };
  const list = () => ({ ok: true, root, base, list: read().map(view), ips: lanIps(), totalMB: Math.round(os.totalmem() / 1048576), freeMB: Math.round(os.freemem() / 1048576) });
  const emit = id => { const s = find(id); if (s) { const v = view(s); send('sks:state', v); if (ctx.onState) { try { ctx.onState(v); } catch (_) {} } } };
  const note = (title, body) => { try { ctx.notify && ctx.notify(title, body); } catch (_) {} };
  const setState = (id, st, err) => { const r = rt(id); r.state = st; r.err = err || ''; emit(id); };

  async function createServer(a) {
    a = a || {}; const name = String(a.name || '').trim().slice(0, 40), type = String(a.type || ''), v = String(a.version || '');
    if (!name) return { ok: false, error: 'Give the server a name.' }; if (!TYPES[type]) return { ok: false, error: 'Pick the server software.' }; if (!RELEASE.test(v) || !atLeast117(v)) return { ok: false, error: 'Pick a Minecraft version (1.17 or newer).' };
    if (!a.eula) return { ok: false, error: 'You have to accept the Minecraft EULA to run a server.' };
    const ram = Math.max(512, Math.min(65536, Math.round(+a.ram || 2048))), port = Math.round(+a.port || 25565); if (!(port >= 1024 && port <= 65535)) return { ok: false, error: 'Use a port between 1024 and 65535.' };
    if (read().some(s => s.port === port)) return { ok: false, error: 'Another of your servers already uses port ' + port + '. Pick a different one.' };
    const id = 's_' + now().toString(36) + Math.random().toString(36).slice(2, 5), folder = slug(name) + '-' + id.slice(-4), s = { id, name, type, version: v, build: '', ram, port, folder, java: javaFor(v), created: now(), autoStart: false, autoRestart: true, jvm: '', motd: String(a.motd || '').slice(0, 80) };
    { const place = placeFor(a.drive, folder, 1.5 * 1073741824); if (place && place.error) return { ok: false, error: place.error }; if (place && place.dir) { s.path = place.dir; s.own = true; } }
    const dir = dirOf(s); const R = rt(id); let javaWarn = ''; R.state = 'installing'; write(read().concat([s])); emit(id);
    try {
      progress(id, 'jar', 0, 'Finding ' + TYPES[type].name + ' ' + v + '\u2026'); const j = await resolveJar(type, v); s.build = j.build || '';
      fs.mkdirSync(dir, { recursive: true });
      await download(j.url, path.join(dir, 'server.jar'), { algo: j.sum ? j.algo : '', sum: j.sum, progress: (g, t) => progress(id, 'jar', t ? Math.round(g / t * 100) : 0, 'Downloading ' + TYPES[type].name + ' ' + v + '\u2026') });
      fs.writeFileSync(path.join(dir, 'eula.txt'), '#By changing the setting below to TRUE you are indicating your agreement to the Minecraft EULA (https://aka.ms/MinecraftEULA).\neula=true\n');
      const props = { 'server-port': port, motd: s.motd || name }; if (a.gamemode) props.gamemode = a.gamemode; if (a.difficulty) props.difficulty = a.difficulty; if (a.seed) props['level-seed'] = String(a.seed).slice(0, 60); if (a.onlineMode === false) props['online-mode'] = 'false';
      fs.writeFileSync(path.join(dir, 'server.properties'), setProps('', props));
      const dirT = TYPES[type].dir; if (dirT) fs.mkdirSync(path.join(dir, dirT), { recursive: true });
      update(id, x => { x.build = s.build; }); try { await ensureJava(s.java, id); } catch (e) { javaWarn = 'Java could not be downloaded yet (' + String((e && e.message) || e).slice(0, 80) + '). SKBox will try again when you start the server.'; }
    } catch (e) {
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} write(read().filter(x => x.id !== id)); delete runtime[id]; send('sks:state', { id, removed: true });
      return { ok: false, error: String((e && e.message) || e).slice(0, 200) };
    }
    setState(id, 'stopped'); progress(id, 'done', 100, 'Ready'); return { ok: true, id, server: view(find(id)), warn: javaWarn };
  }

  const pushLog = (id, lines) => {
    const r = rt(id); lines.forEach(l => { r.log.push(l); }); if (r.log.length > 1000) r.log.splice(0, r.log.length - 800);
    r.pend = (r.pend || []).concat(lines); if (!r.flush) r.flush = setTimeout(() => { r.flush = null; const p = r.pend; r.pend = []; send('sks:log', { id, lines: p }); }, 120);
  };
  function watchLine(id, line) {
    const r = rt(id); let m;
    { const tm = TPS_RE.exec(line); if (tm) { r.tps = Math.max(0, Math.min(20, +tm[1])); r.tpsAt = now(); } }
    if (r.logWait && r.logWait.length) r.logWait = r.logWait.filter(w => { if (w.re.test(line)) { w.res(true); return false; } return true; });
    if (/Done \([\d.,]+s\)! For help/.test(line)) { const was = r.state; r.state = 'running'; r.startedAt = r.startedAt || now(); emit(id); const sv = find(id); if (was !== 'running' && sv && sv.notifyReady !== false) note(sv.name + ' is ready', 'Players can join now.'); if (was !== 'running') evt(id, 'ready', (sv ? sv.name : 'The server') + ' is online'); }
    else if ((m = /\]: ([A-Za-z0-9_.]{1,32}) joined the game/.exec(line))) { r.players.add(m[1]); emit(id); const sv = find(id); evt(id, 'join', m[1] + ' joined'); if (sv && sv.notifyJoin) note(sv.name, m[1] + ' joined'); }
    else if ((m = /\]: ([A-Za-z0-9_.]{1,32}) left the game/.exec(line))) { r.players.delete(m[1]); emit(id); evt(id, 'leave', m[1] + ' left'); }
    else if (/FAILED TO BIND TO PORT|Address already in use/i.test(line)) r.err = 'That port is already in use. Close whatever uses it or pick another port.';
    else if (/You need to agree to the EULA/i.test(line)) r.err = 'The Minecraft EULA has not been accepted.';
    else if (/UnsupportedClassVersionError|requires running the server with Java/i.test(line)) r.err = 'This needs a newer Java. SKBox will download the right one next time you start it.';
  }

  async function start(id) {
    const s = find(id); if (!s) return { ok: false, error: 'That server is gone.' }; const R = rt(id);
    if (['starting', 'running', 'stopping', 'installing'].includes(R.state)) return { ok: false, error: 'It is already ' + R.state + '.' };
    { const lk = lockedBy(s); if (lk) return { ok: false, error: 'This server is already running in ' + lk.app + '. Stop it there first, or manage it from there.' }; }
    const dir = dirOf(s); if (!fs.existsSync(dir)) return { ok: false, error: 'The server folder is missing (' + dir + '). If you moved it, use Locate folder.' }; const jar = s.jar || 'server.jar'; if (!fs.existsSync(path.join(dir, jar))) return { ok: false, error: jar + ' is missing from the server folder.' + (s.type === 'custom' ? '' : ' Use Update server software to download it again.') };
    if (!(await portFree(s.port))) return { ok: false, error: 'Port ' + s.port + ' is already in use on this PC. Another server or program has it. Change the port in Settings.' };
    applyPending(id); R.players = new Set(); R.startedAt = 0; const token = R.startToken = (R.startToken || 0) + 1; setState(id, 'starting');
    let j; try { j = await ensureJava(s.java || javaFor(s.version), id); } catch (e) { if (R.startToken !== token) return { ok: true, cancelled: true }; setState(id, 'crashed', 'Java is missing: ' + String((e && e.message) || e).slice(0, 160)); return { ok: false, error: R.err }; }
    if (R.startToken !== token) return { ok: true, cancelled: true };   // Stop was pressed while Java was still downloading
    const args = ['-Xms' + Math.min(s.ram, 1024) + 'M', '-Xmx' + s.ram + 'M', '-Dfile.encoding=UTF-8'].concat(String(s.jvm || '').split(/\s+/).filter(Boolean), ['-jar', jar, 'nogui']);
    let proc; try { proc = (ctx.spawn || cp.spawn)(j.path, args, { cwd: dir, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }); } catch (e) { setState(id, 'crashed', 'Could not start Java.'); return { ok: false, error: R.err }; }
    R.proc = proc; lockSet(s); R.stopping = false; R.maxPlayers = maxPlayersOf(dir); startSampler(id, proc); pushLog(id, ['[SKServers] Starting ' + s.name + ' (' + typeOf(s).name + ' ' + s.version + ', ' + Math.round(s.ram / 1024 * 10) / 10 + ' GB)\u2026']);
    const feed = () => { let buf = ''; return d => { buf += stripAnsi(d.toString('utf8')); const parts = buf.split('\n'); buf = parts.pop(); const lines = parts.map(l => l.slice(0, 2000)).filter(l => l.length); if (lines.length) { lines.forEach(l => watchLine(id, l)); const show = R.tpsAsk && Date.now() - R.tpsAsk < 5000 ? lines.filter(l => !TPS_RE.test(l)) : lines; if (show.length) pushLog(id, show); } }; };
    if (proc.stdout) proc.stdout.on('data', feed()); if (proc.stderr) proc.stderr.on('data', feed()); if (proc.stdin) proc.stdin.on('error', () => {});
    proc.on('error', e => { stopSampler(id); R.proc = null; setState(id, 'crashed', 'Could not start Java: ' + String(e.message).slice(0, 100)); });
    proc.on('exit', code => {
      lockClear(s); clearTimeout(R.killT); stopSampler(id); R.proc = null; R.players = new Set(); R.startedAt = 0; const wasStopping = R.stopping; R.stopping = false;
      pushLog(id, ['[SKServers] The server ' + (wasStopping ? 'stopped.' : 'closed (exit code ' + code + ').')]);
      if (wasStopping || code === 0) { applyPending(id); setState(id, 'stopped'); const w = R.waiters; R.waiters = []; (w || []).forEach(f => f()); const sv = find(id); if (sv && sv.backupOnStop && worlds(sv).length) backup(id).then(b => { pushLog(id, ['[SKServers] ' + (b.ok ? 'Backup saved: ' + b.file : 'Backup failed: ' + b.error)]); if (!b.ok) note(sv.name, 'The automatic backup did not work.'); }); return; }
      evt(id, 'crash', 'The server closed unexpectedly (exit code ' + code + ')'); const known = R.err; setState(id, 'crashed', known || 'The server closed unexpectedly (exit code ' + code + '). Check the console.'); const w = R.waiters; R.waiters = []; (w || []).forEach(f => f());
      const cur = find(id); const t = now(); R.restarts = R.restarts.filter(x => t - x < 600000);
      if (cur && cur.autoRestart && R.restarts.length < 3 && !known && !R.verifying) { R.restarts.push(t); pushLog(id, ['[SKServers] Restarting in 5 seconds (' + R.restarts.length + ' of 3)\u2026']); setTimeout(() => { if (rt(id).state === 'crashed') start(id); }, ctx.restartDelay == null ? 5000 : ctx.restartDelay); }
    });
    return { ok: true };
  }
  function killTree(proc) { try { if (process.platform === 'win32' && !ctx.spawn) cp.execFile('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { windowsHide: true }, () => {}); else proc.kill('SIGKILL'); } catch {} }
  function stop(id, force) {
    const R = rt(id); if (!R.proc) { if (R.state === 'starting') { R.startToken = (R.startToken || 0) + 1; setState(id, 'stopped'); } return Promise.resolve({ ok: true, state: R.state }); }
    return new Promise(res => {
      R.waiters = (R.waiters || []).concat([() => res({ ok: true, state: 'stopped' })]);
      if (force) { R.stopping = true; killTree(R.proc); return; }
      if (R.state !== 'stopping') { R.stopping = true; setState(id, 'stopping'); try { R.proc.stdin.write('stop\n'); } catch {} R.killT = setTimeout(() => { if (R.proc) { pushLog(id, ['[SKServers] It did not stop in time, ending it.']); killTree(R.proc); } }, ctx.stopTimeout || 45000); }
    });
  }
  async function command(id, text) {
    const R = rt(id); text = String(text || '').replace(/[\r\n]+/g, ' ').trim().replace(/^\//, ''); if (!text) return { ok: false, error: 'Type a command.' };
    if (!R.proc || !['running', 'starting'].includes(R.state)) return { ok: false, error: 'The server is not running.' };
    try { R.proc.stdin.write(text + '\n'); } catch { return { ok: false, error: 'Could not send that.' }; } pushLog(id, ['> ' + text]); return { ok: true };
  }
  const anyRunning = () => Object.keys(runtime).some(id => runtime[id].proc);
  const stopAll = async (t) => { const ids = Object.keys(runtime).filter(id => runtime[id].proc); const all = Promise.all(ids.map(id => stop(id))); await Promise.race([all, ms(t || 20000)]); ids.forEach(id => { if (runtime[id].proc) killTree(runtime[id].proc); }); };
  function autoStart() { try { recover(); } catch (_) {} read().filter(s => s.autoStart).forEach((s, i) => setTimeout(() => start(s.id), 3000 * (i + 1))); }

  function logOf(id) {
    const s = find(id); if (!s) return { ok: false, error: 'That server is gone.' }; const R = rt(id);
    if (R.log.length) return { ok: true, lines: R.log.slice(-400), state: R.state };
    try { const t = fs.readFileSync(path.join(dirOf(s), 'logs', 'latest.log'), 'utf8').split(/\r?\n/).filter(Boolean).slice(-150); return { ok: true, lines: t, state: R.state }; } catch { return { ok: true, lines: [], state: R.state }; }
  }
  const propsFile = s => path.join(dirOf(s), 'server.properties');
  function getProps(id) {
    const s = find(id); if (!s) return { ok: false, error: 'That server is gone.' }; let t = ''; try { t = fs.readFileSync(propsFile(s), 'utf8'); } catch {}
    const pend = s.pending || {}, o = Object.assign({}, PROP_DEFAULTS, propsToObj(parseProps(t)), pend); return { ok: true, props: o, defaults: PROP_DEFAULTS, pending: pend };
  }
  function applyPending(id) {   // writes queued changes into server.properties (called right before a start and right after a stop)
    const s = find(id); if (!s || !s.pending || !Object.keys(s.pending).length) return false; let t = ''; try { t = fs.readFileSync(propsFile(s), 'utf8'); } catch {}
    try { fs.writeFileSync(propsFile(s), setProps(t, s.pending)); } catch { return false; }
    update(id, x => { if (x.pending && x.pending['server-port'] != null) { const p = +x.pending['server-port']; if (p >= 1024 && p <= 65535) x.port = p; } delete x.pending; }); return true;
  }
  function putProps(id, upd) {
    const s = find(id); if (!s) return { ok: false, error: 'That server is gone.' }; const busy = ['starting', 'running', 'stopping'].includes(stateOf(id));
    const clean = {}; Object.keys(upd || {}).forEach(k => { if (/^[a-z0-9.-]{1,60}$/.test(k)) clean[k] = String(upd[k]).slice(0, 300); });
    if (clean['server-port'] != null) { const p = +clean['server-port']; if (!(p >= 1024 && p <= 65535)) return { ok: false, error: 'Use a port between 1024 and 65535.' }; if (read().some(x => x.id !== id && x.port === p)) return { ok: false, error: 'Another of your servers uses that port.' }; }
    if (busy) { update(id, x => { x.pending = Object.assign({}, x.pending, clean); }); emit(id); return { ok: true, pending: true, count: Object.keys(find(id).pending).length }; }   // the server only reads these when it starts, so keep them until then
    if (clean['server-port'] != null) update(id, x => { x.port = +clean['server-port']; });
    const f = propsFile(s); let t = ''; try { t = fs.readFileSync(f, 'utf8'); } catch {} fs.writeFileSync(f, setProps(t, clean)); update(id, x => { if (x.pending) { Object.keys(clean).forEach(k => delete x.pending[k]); if (!Object.keys(x.pending).length) delete x.pending; } }); emit(id); return { ok: true };
  }
  const clearPending = id => { const s = find(id); if (!s) return { ok: false, error: 'That server is gone.' }; update(id, x => { delete x.pending; }); emit(id); return { ok: true }; };
  function setServer(id, a) {
    const s = find(id); if (!s) return { ok: false, error: 'That server is gone.' }; a = a || {};
    const r = update(id, x => { if (a.name != null && String(a.name).trim()) x.name = String(a.name).trim().slice(0, 40); if (a.ram != null) x.ram = Math.max(512, Math.min(65536, Math.round(+a.ram || x.ram))); if (a.autoStart != null) x.autoStart = !!a.autoStart; if (a.autoRestart != null) x.autoRestart = !!a.autoRestart; if (a.backupOnStop != null) x.backupOnStop = !!a.backupOnStop; if (a.notifyReady != null) x.notifyReady = !!a.notifyReady; if (a.notifyJoin != null) x.notifyJoin = !!a.notifyJoin; if (a.playit != null) x.playit = !!a.playit; if (a.restartAt != null) x.restartAt = hm(a.restartAt) >= 0 ? String(a.restartAt).replace(/^(\d):/, '0$1:') : ''; if (a.jvm != null) x.jvm = String(a.jvm).replace(/[^\w\s.:=+\-,\/]/g, '').slice(0, 300); });
    emit(id); return { ok: true, server: view(r) };
  }
  async function deleteServer(id) {
    const s = find(id); if (!s) return { ok: true }; if (rt(id).proc) return { ok: false, error: 'Stop the server first.' };
    if (s.path && !s.own) { write(read().filter(x => x.id !== id)); delete runtime[id]; send('sks:state', { id, removed: true }); if (ctx.onState) { try { ctx.onState({ id, removed: true }); } catch (_) {} } return { ok: true, kept: s.path }; }   // an imported server that stays where it was is only forgotten, its files are never deleted
    try { fs.rmSync(dirOf(s), { recursive: true, force: true }); } catch (e) { return { ok: false, error: 'Windows would not delete the folder. Close anything using it.' }; }
    write(read().filter(x => x.id !== id)); delete runtime[id]; send('sks:state', { id, removed: true }); if (ctx.onState) { try { ctx.onState({ id, removed: true }); } catch (_) {} } return { ok: true };
  }
  async function updateSoftware(id, v) {
    const s = find(id); if (!s) return { ok: false, error: 'That server is gone.' }; if (['starting', 'running', 'stopping', 'installing'].includes(stateOf(id))) return { ok: false, error: 'Stop the server first.' };
    if (s.type === 'custom') return { ok: false, error: 'SKBox cannot update an imported server by itself. Replace its .jar file in the server folder.' };
    v = String(v || s.version); if (!RELEASE.test(v) || !atLeast117(v)) return { ok: false, error: 'Pick a Minecraft version (1.17 or newer).' };
    if (cmpVer(v, s.version) > 0) return { ok: false, error: 'Going back to an older Minecraft version can break the world. Make a new server for that.' };
    setState(id, 'installing');
    try { progress(id, 'jar', 0, 'Finding the new version\u2026'); const j = await resolveJar(s.type, v); const dir = dirOf(s), tmp = path.join(dir, 'server.jar.new');
      await download(j.url, tmp, { algo: j.sum ? j.algo : '', sum: j.sum, progress: (g, t) => progress(id, 'jar', t ? Math.round(g / t * 100) : 0, 'Downloading\u2026') }); fs.renameSync(tmp, path.join(dir, 'server.jar'));
      const major = javaFor(v); await ensureJava(major, id); update(id, x => { x.version = v; x.build = j.build || ''; x.java = major; }); setState(id, 'stopped'); return { ok: true, server: view(find(id)) };
    } catch (e) { setState(id, 'stopped'); return { ok: false, error: String((e && e.message) || e).slice(0, 200) }; }
  }

  async function duplicate(id) {
    const s = find(id); if (!s) return { ok: false, error: 'That server is gone.' }; if (['starting', 'running', 'stopping', 'installing'].includes(stateOf(id))) return { ok: false, error: 'Stop the server first so its files are not changing.' };
    const nid = 's_' + now().toString(36) + Math.random().toString(36).slice(2, 5), name = (s.name + ' copy').slice(0, 40), folder = slug(name) + '-' + nid.slice(-4); let port = s.port + 1; const used = new Set(read().map(x => x.port)); while (used.has(port) && port < 65535) port++;
    const dupDir = s.own && s.path ? path.join(path.dirname(s.path), folder) : path.join(root, folder);
    try { fs.cpSync(dirOf(s), dupDir, { recursive: true, filter: src => !/[\\/](logs|crash-reports)([\\/]|$)/.test(src) }); } catch (e) { try { fs.rmSync(dupDir, { recursive: true, force: true }); } catch (_) {} return { ok: false, error: 'Could not copy the files: ' + String((e && e.message) || e).slice(0, 100) }; }
    const c = Object.assign({}, s, { id: nid, name, folder, port, created: now(), autoStart: false, playit: false }); delete c.path; delete c.own; if (s.own && s.path) { c.path = dupDir; c.own = true; } write(read().concat([c]));
    try { const f = path.join(dupDir, 'server.properties'); fs.writeFileSync(f, setProps(fs.readFileSync(f, 'utf8'), { 'server-port': port })); } catch (_) {}
    emit(nid); return { ok: true, id: nid, server: view(find(nid)) };
  }

  // ---------- backups ----------
  const bdir = id => { const s = find(id); return s && s.own && s.path ? path.join(path.dirname(path.dirname(s.path)), 'server-backups', id) : path.join(backupRoot, id); };   // a server placed on another drive keeps its backups on that drive too
  const worlds = s => { const name = (getProps(s.id).props || {})['level-name'] || 'world'; return [name, name + '_nether', name + '_the_end'].filter(n => fs.existsSync(path.join(dirOf(s), n))); };
  const stamp = () => { const d = new Date(now()), p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()); };
  async function backup(id) {
    const s = find(id); if (!s) return { ok: false, error: 'That server is gone.' }; if (rt(id).proc) return { ok: false, error: 'Stop the server first so the world is saved cleanly.' };
    const w = worlds(s); if (!w.length) return { ok: false, error: 'There is no world to back up yet. Start the server once first.' };
    fs.mkdirSync(bdir(id), { recursive: true }); const file = path.join(bdir(id), safeFile(s.name) + '-' + stamp() + '.zip');
    try { if (ctx.compress) await ctx.compress(w.map(n => path.join(dirOf(s), n)), file); else await ps('Compress-Archive -Path ' + w.map(n => psq(path.join(dirOf(s), n))).join(',') + ' -DestinationPath ' + psq(file) + ' -Force'); }
    catch (e) { try { fs.unlinkSync(file); } catch {} return { ok: false, error: 'The backup did not work: ' + String((e && e.message) || e).slice(0, 120) }; }
    const keep = Math.max(1, Math.min(30, ctx.keepBackups || 5)); listBackups(id).list.slice(keep).forEach(b => { try { fs.unlinkSync(path.join(bdir(id), b.file)); } catch {} }); return { ok: true, file: path.basename(file) };
  }
  function listBackups(id) { let f = []; try { f = fs.readdirSync(bdir(id)).filter(n => /\.zip$/i.test(n)).map(n => { const st = fs.statSync(path.join(bdir(id), n)); return { file: n, size: st.size, t: st.mtimeMs }; }).sort((a, b) => b.t - a.t); } catch {} return { ok: true, list: f }; }
  async function restore(id, file) {
    const s = find(id); if (!s) return { ok: false, error: 'That server is gone.' }; if (rt(id).proc) return { ok: false, error: 'Stop the server first.' };
    const zip = path.join(bdir(id), path.basename(String(file || ''))); if (!fs.existsSync(zip)) return { ok: false, error: 'That backup is gone.' };
    const dir = dirOf(s); worlds(s).forEach(n => { try { let to = path.join(dir, n + '.before-restore-' + stamp()), k = 2; while (fs.existsSync(to)) to = path.join(dir, n + '.before-restore-' + stamp() + '-' + k++); fs.renameSync(path.join(dir, n), to); } catch {} });
    try { if (ctx.expand) await ctx.expand(zip, dir); else await ps('Expand-Archive -LiteralPath ' + psq(zip) + ' -DestinationPath ' + psq(dir) + ' -Force'); } catch (e) { return { ok: false, error: 'Could not restore: ' + String((e && e.message) || e).slice(0, 120) }; }
    return { ok: true };
  }
  function deleteBackup(id, file) { try { fs.unlinkSync(path.join(bdir(id), path.basename(String(file || '')))); } catch {} return { ok: true }; }

  // ---------- plugins and mods ----------
  const pdir = s => path.join(dirOf(s), typeOf(s).dir || 'plugins'), metaFile = s => path.join(pdir(s), '.skbox-plugins.json');
  const readMeta = s => { try { return JSON.parse(fs.readFileSync(metaFile(s), 'utf8')); } catch { return {}; } };
  const writeMeta = (s, m) => { fs.mkdirSync(pdir(s), { recursive: true }); fs.writeFileSync(metaFile(s), JSON.stringify(m, null, 1)); };
  const needPlugins = s => { if (!s) return 'That server is gone.'; if (!typeOf(s).dir) return 'Vanilla servers cannot use plugins or mods. Make a Paper or Fabric server for that.'; return ''; };
  function installed(id) {
    const s = find(id), bad = needPlugins(s); if (bad) return { ok: false, error: bad }; let files = []; try { files = fs.readdirSync(pdir(s)).filter(n => /\.jar(\.disabled)?$/i.test(n)); } catch {}
    const meta = readMeta(s); return { ok: true, kind: typeOf(s).dir, list: files.map(n => { const m = meta[n.replace(/\.disabled$/i, '')] || {}; let size = 0; try { size = fs.statSync(path.join(pdir(s), n)).size; } catch {} return { file: n, enabled: !/\.disabled$/i.test(n), size, src: m.src || '', title: m.title || n.replace(/\.jar(\.disabled)?$/i, ''), version: m.version || '', icon: m.icon || '', pid: m.pid || '', url: m.url || '' }; }).sort((a, b) => a.title.localeCompare(b.title)) };
  }
  const hitFromModrinth = h => ({ src: 'modrinth', pid: h.project_id, slug: h.slug, title: h.title, desc: h.description, downloads: h.downloads || 0, icon: h.icon_url || '', author: h.author || '', cats: (h.display_categories || h.categories || []).filter(c => !TYPES[c] && !['bukkit', 'spigot', 'paper', 'purpur', 'folia', 'fabric', 'quilt', 'forge', 'neoforge', 'sponge', 'velocity', 'bungeecord', 'waterfall'].includes(c)).slice(0, 3), url: 'https://modrinth.com/project/' + h.slug, updated: h.date_modified || '' });
  const facetsFor = s => '[[' + typeOf(s).loaders.map(l => '"categories:' + l + '"').join(',') + '],["versions:' + s.version + '"]]';
  async function searchModrinth(s, q, o) {
    const sort = ['relevance', 'downloads', 'follows', 'newest', 'updated'].includes(o.sort) ? o.sort : (q ? 'relevance' : 'downloads'), off = Math.max(0, +o.offset || 0);
    const d = await json('https://api.modrinth.com/v2/search?query=' + encodeURIComponent(q) + '&limit=20&offset=' + off + '&index=' + sort + '&facets=' + encodeURIComponent(facetsFor(s)));
    const hits = ((d && d.hits) || []).filter(h => !h.project_type || ['mod', 'plugin'].includes(h.project_type)).map(hitFromModrinth); return { ok: true, source: 'modrinth', hits, total: (d && d.total_hits) || hits.length, offset: off, more: off + 20 < ((d && d.total_hits) || 0) };
  }
  async function searchSpigot(s, q, o) {
    if (!typeOf(s).spiget) return { ok: false, error: 'SpigotMC plugins only work on Paper and Purpur servers.' }; const page = Math.max(1, Math.round((+o.offset || 0) / 20) + 1);
    const url = q ? 'https://api.spiget.org/v2/search/resources/' + encodeURIComponent(q) + '?field=name&size=20&page=' + page + '&sort=-downloads' : 'https://api.spiget.org/v2/resources/free?size=20&page=' + page + '&sort=-downloads';
    const d = await json(url); const hits = (Array.isArray(d) ? d : []).filter(r => !r.premium).map(r => ({ src: 'spigot', pid: String(r.id), title: r.name, desc: r.tag || '', downloads: r.downloads || 0, icon: r.icon && r.icon.url ? 'https://www.spigotmc.org/' + r.icon.url : '', author: '', cats: [], url: 'https://www.spigotmc.org/resources/' + r.id + '/', tested: r.testedVersions || [], manual: !!r.external || (r.file && r.file.type && r.file.type !== '.jar') || false, updated: r.updateDate ? r.updateDate * 1000 : 0 }));
    return { ok: true, source: 'spigot', hits, total: hits.length, offset: (page - 1) * 20, more: hits.length >= 20 };
  }
  async function searchPlugins(a) {
    a = a || {}; const s = find(a.id), bad = needPlugins(s); if (bad) return { ok: false, error: bad }; const q = String(a.q || '').trim().slice(0, 80);
    try { return a.source === 'spigot' ? await searchSpigot(s, q, a) : await searchModrinth(s, q, a); } catch (e) { return { ok: false, error: 'Could not reach ' + (a.source === 'spigot' ? 'SpigotMC (Spiget)' : 'Modrinth') + ' right now.' }; }
  }
  async function featured(id) {
    const s = find(id), bad = needPlugins(s); if (bad) return { ok: false, error: bad }; const slugs = FEATURED[typeOf(s).dir === 'mods' ? 'mods' : 'plugins'];
    try { const d = await json('https://api.modrinth.com/v2/projects?ids=' + encodeURIComponent(JSON.stringify(slugs)), { ttl: 900000 }); const loaders = typeOf(s).loaders;
      const hits = (Array.isArray(d) ? d : []).filter(p => !p.loaders || p.loaders.some(l => loaders.includes(l))).filter(p => !p.game_versions || !p.game_versions.length || p.game_versions.includes(s.version)).map(p => ({ src: 'modrinth', pid: p.id, slug: p.slug, title: p.title, desc: p.description, downloads: p.downloads || 0, icon: p.icon_url || '', author: '', cats: [], url: 'https://modrinth.com/project/' + p.slug })).sort((a, b) => slugs.indexOf(a.slug) - slugs.indexOf(b.slug));
      return { ok: true, hits, packs: PACKS[typeOf(s).dir === 'mods' ? 'mods' : 'plugins'] }; } catch { return { ok: false, error: 'Could not reach Modrinth right now.' }; }
  }
  const uniqueName = (dir, name) => { let n = name, i = 2; while (fs.existsSync(path.join(dir, n)) || fs.existsSync(path.join(dir, n + '.disabled'))) { n = name.replace(/\.jar$/i, '') + '-' + i++ + '.jar'; } return n; };
  async function modrinthVersion(s, pid, any) {
    const loaders = typeOf(s).loaders; let url = 'https://api.modrinth.com/v2/project/' + encodeURIComponent(pid) + '/version?loaders=' + encodeURIComponent(JSON.stringify(loaders)); if (!any) url += '&game_versions=' + encodeURIComponent(JSON.stringify([s.version]));
    const vs = await json(url); const list = Array.isArray(vs) ? vs : []; return list.find(v => v.version_type === 'release') || list[0] || null;
  }
  async function installModrinth(s, pid, o, seen, out) {
    if (seen.has(pid)) return; seen.add(pid); const ver = await modrinthVersion(s, pid, o.any);
    if (!ver) { const e = new Error('No version for ' + typeOf(s).name + ' ' + s.version + '. Try the other site, or pick a different Minecraft version for the server.'); e.noVersion = true; throw e; }
    const f = (ver.files || []).find(x => x.primary) || (ver.files || [])[0]; if (!f || !/\.jar$/i.test(f.filename || '')) throw new Error('That project has no .jar file to install.');
    fs.mkdirSync(pdir(s), { recursive: true }); const meta = readMeta(s), old = Object.keys(meta).find(k => meta[k].pid === pid);
    if (old) { if (fs.existsSync(path.join(pdir(s), old)) || fs.existsSync(path.join(pdir(s), old + '.disabled'))) { if (rt(s.id).proc) throw new Error('It is already installed. Stop the server to update it.'); } }
    let title = ''; try { const p = await json('https://api.modrinth.com/v2/project/' + encodeURIComponent(pid), { ttl: 300000 }); title = p.title; var icon = p.icon_url || '', slugv = p.slug; } catch {}
    const name = old ? old : uniqueName(pdir(s), safeFile(f.filename)), dest = path.join(pdir(s), name + (old && fs.existsSync(path.join(pdir(s), old + '.disabled')) ? '.disabled' : ''));
    await download(f.url, dest, { algo: f.hashes && f.hashes.sha512 ? 'sha512' : '', sum: f.hashes && f.hashes.sha512, progress: (g, t) => progress(s.id, 'plugin', t ? Math.round(g / t * 100) : 0, 'Downloading ' + (title || name) + '\u2026') });
    if (old && old !== f.filename) { /* keep the existing file name so the server's own config for it stays put */ }
    delete meta._p; meta[name] = { src: 'modrinth', pid, title: title || name.replace(/\.jar$/i, ''), version: ver.version_number || '', vid: ver.id, icon: icon || '', url: slugv ? 'https://modrinth.com/project/' + slugv : '' }; writeMeta(s, meta); out.push((title || name) + ' ' + (ver.version_number || ''));
    for (const d of (ver.dependencies || []).filter(x => x.dependency_type === 'required')) {
      let dp = d.project_id; if (!dp && d.version_id) { try { dp = (await json('https://api.modrinth.com/v2/version/' + encodeURIComponent(d.version_id))).project_id; } catch {} } if (!dp || seen.has(dp)) continue;
      if (Object.values(readMeta(s)).some(m => m.pid === dp)) continue; try { await installModrinth(s, dp, { any: o.any }, seen, out); } catch (e) { out.push('(a required add-on, ' + dp + ', could not be installed: ' + String(e.message).slice(0, 80) + ')'); }
    }
  }
  async function installSpigot(s, rid, out) {
    if (!typeOf(s).spiget) throw new Error('SpigotMC plugins only work on Paper and Purpur servers.'); const r = await json('https://api.spiget.org/v2/resources/' + encodeURIComponent(rid)); if (r.premium) throw new Error('That is a paid plugin. Buy it on SpigotMC and drop the .jar in the plugins folder.');
    if (r.external || (r.file && r.file.type && r.file.type !== '.jar')) throw new Error('The author hosts this one on their own site, so SKBox cannot fetch it. Open its page and download it there.');
    fs.mkdirSync(pdir(s), { recursive: true }); const meta = readMeta(s), old = Object.keys(meta).find(k => meta[k].src === 'spigot' && meta[k].pid === String(rid)); if (old && rt(s.id).proc) throw new Error('It is already installed. Stop the server to update it.');
    const name = old || uniqueName(pdir(s), safeFile(String(r.name || 'plugin').replace(/\s+/g, '')) + '.jar'), dest = path.join(pdir(s), name);
    await download('https://api.spiget.org/v2/resources/' + encodeURIComponent(rid) + '/download', dest, { progress: (g, t) => progress(s.id, 'plugin', t ? Math.round(g / t * 100) : 0, 'Downloading ' + r.name + '\u2026') });
    const fd = fs.openSync(dest, 'r'), b = Buffer.alloc(4); fs.readSync(fd, b, 0, 4, 0); fs.closeSync(fd);
    if (!(b[0] === 0x50 && b[1] === 0x4b)) { try { fs.unlinkSync(dest); } catch {} throw new Error('SpigotMC would not let SKBox download that one. Open its page and download it by hand.'); }
    meta[name] = { src: 'spigot', pid: String(rid), title: r.name, version: '', icon: r.icon && r.icon.url ? 'https://www.spigotmc.org/' + r.icon.url : '', url: 'https://www.spigotmc.org/resources/' + rid + '/' }; writeMeta(s, meta); out.push(r.name);
  }
  async function installPlugin(a) {
    a = a || {}; const s = find(a.id), bad = needPlugins(s); if (bad) return { ok: false, error: bad }; const out = [];
    try { if (a.source === 'spigot') await installSpigot(s, String(a.pid), out); else await installModrinth(s, String(a.pid), { any: !!a.any }, new Set(), out); }
    catch (e) { return { ok: false, error: String((e && e.message) || e).slice(0, 220), noVersion: !!(e && e.noVersion) }; }
    progress(s.id, 'plugin', 100, 'Done'); return { ok: true, installed: out, restart: rt(s.id).state === 'running' };
  }
  async function installPack(a) {
    const s = find(a && a.id), bad = needPlugins(s); if (bad) return { ok: false, error: bad }; const pack = (PACKS[typeOf(s).dir === 'mods' ? 'mods' : 'plugins'] || []).find(p => p.id === a.pack); if (!pack) return { ok: false, error: 'Unknown pack.' };
    const out = [], fails = []; const seen = new Set();
    for (const sl of pack.slugs) { try { await installModrinth(s, sl, {}, seen, out); } catch (e) { fails.push(sl + ': ' + String(e.message).slice(0, 80)); } }
    return { ok: out.length > 0, installed: out, failed: fails, error: out.length ? '' : (fails[0] || 'Nothing installed.'), restart: rt(s.id).state === 'running' };
  }
  function removePlugin(id, file) {
    const s = find(id), bad = needPlugins(s); if (bad) return { ok: false, error: bad }; if (rt(id).proc) return { ok: false, error: 'Stop the server first. Windows keeps the file locked while it runs.' };
    const base = path.basename(String(file || '')).replace(/\.disabled$/i, ''); [base, base + '.disabled'].forEach(n => { try { fs.unlinkSync(path.join(pdir(s), n)); } catch {} }); const m = readMeta(s); delete m[base]; writeMeta(s, m); return { ok: true };
  }
  function togglePlugin(id, file) {
    const s = find(id), bad = needPlugins(s); if (bad) return { ok: false, error: bad }; if (rt(id).proc) return { ok: false, error: 'Stop the server first.' }; const f = path.basename(String(file || '')), p = path.join(pdir(s), f);
    if (!fs.existsSync(p)) return { ok: false, error: 'That file is gone.' }; const to = /\.disabled$/i.test(f) ? p.replace(/\.disabled$/i, '') : p + '.disabled'; fs.renameSync(p, to); return { ok: true, enabled: !/\.disabled$/i.test(to) };
  }
  async function checkUpdates(id) {
    const s = find(id), bad = needPlugins(s); if (bad) return { ok: false, error: bad }; const meta = readMeta(s), out = [];
    for (const k of Object.keys(meta)) { const m = meta[k]; if (m.src !== 'modrinth' || !m.pid) continue; try { const v = await modrinthVersion(s, m.pid, false); if (v && m.vid && v.id !== m.vid) out.push({ file: k, title: m.title, pid: m.pid, from: m.version, to: v.version_number }); } catch {} }
    return { ok: true, list: out };
  }
  async function updateAll(id) { const c = await checkUpdates(id); if (!c.ok) return c; if (rt(id).proc && c.list.length) return { ok: false, error: 'Stop the server first so the files can be replaced.' }; const done = [], failed = []; for (const u of c.list) { const r = await installPlugin({ id, source: 'modrinth', pid: u.pid }); (r.ok ? done : failed).push(u.title); } return { ok: true, updated: done, failed }; }

  // ---------- keeping servers safe ----------
  function recover() {   // brings back servers whose entry was lost (settings file damaged or reset) but whose files are still on disk
    const have = new Set(read().map(x => x.id)), add = [];
    try { const j = JSON.parse(fs.readFileSync(indexFile, 'utf8')); (j.servers || []).forEach(x => { if (x && x.id && !have.has(x.id) && fs.existsSync(dirOf(x))) { add.push(x); have.add(x.id); } }); } catch (_) {}
    try { fs.readdirSync(root).forEach(n => { const d = path.join(root, n); if (n.startsWith('_')) return; let sc; try { sc = JSON.parse(fs.readFileSync(path.join(d, SIDE), 'utf8')); } catch { return; } if (!sc || sc.skbox !== 'server' || !sc.id || have.has(sc.id) || !fs.existsSync(path.join(d, sc.jar || 'server.jar'))) return;
      const used = new Set(read().concat(add).map(x => x.port)); let port = +sc.port || 25565; while (used.has(port) && port < 65535) port++; add.push({ id: sc.id, name: sc.name || n, type: sc.type || 'custom', version: sc.version || '', build: sc.build || '', ram: sc.ram || 2048, port, folder: n, java: sc.java || javaFor(sc.version || '1.21'), jar: sc.jar || '', plugDir: sc.plugDir || '', created: now(), autoStart: false, autoRestart: sc.autoRestart !== false, backupOnStop: !!sc.backupOnStop, restartAt: sc.restartAt || '', jvm: '', motd: sc.motd || '' }); have.add(sc.id); }); } catch (_) {}
    try { fs.readdirSync(root).forEach(n => { if (/^_import-/.test(n)) { const d = path.join(root, n); if (now() - fs.statSync(d).mtimeMs > 86400000) fs.rmSync(d, { recursive: true, force: true }); } }); } catch (_) {}
    if (add.length) { write(read().concat(add)); add.forEach(x => emit(x.id)); } else mirror(read()); return add.length;
  }
  function relocate(id, p) { const s = find(id); if (!s) return { ok: false, error: 'That server is gone.' }; if (rt(id).proc) return { ok: false, error: 'Stop the server first.' }; p = String(p || ''); if (!p || !fs.existsSync(path.join(p, s.jar || 'server.jar'))) return { ok: false, error: 'That folder does not contain ' + (s.jar || 'server.jar') + '.' }; update(id, x => { x.path = p; }); emit(id); return { ok: true }; }

  // ---------- importing a server you already have ----------
  const imports = new Map();
  const SERVER_MARK = n => /^(server\.properties|eula\.txt|server\.jar|world|plugins|mods)$/i.test(n) || /\.jar$/i.test(n);
  function resolveRoot(d) {   // zips and folders often have one wrapper folder around the real server
    for (let i = 0; i < 3; i++) { let l; try { l = fs.readdirSync(d); } catch { return d; } if (l.some(SERVER_MARK)) return d; const dirs = l.filter(n => !n.startsWith('.') && n !== '__MACOSX' && fs.statSync(path.join(d, n)).isDirectory()); if (dirs.length === 1) d = path.join(d, dirs[0]); else return d; }
    return d;
  }
  function dirSize(d, limit) { let total = 0, n = 0; (function walk(x) { let l; try { l = fs.readdirSync(x, { withFileTypes: true }); } catch { return; } for (const e of l) { if (n++ > (limit || 30000)) return; const p = path.join(x, e.name); if (e.isDirectory()) walk(p); else try { total += fs.statSync(p).size; } catch {} } })(d); return total; }
  function inspectDir(dir) {
    const out = { dir, problems: [], warnings: [], type: '', version: '', jar: '', needsVersion: false }; let files = []; try { files = fs.readdirSync(dir); } catch { out.problems.push('That folder could not be read.'); return out; }
    let side = null; try { side = JSON.parse(fs.readFileSync(path.join(dir, SIDE), 'utf8')); if (side.skbox !== 'server') side = null; } catch {}
    if (fs.existsSync(path.join(dir, 'libraries', 'net', 'minecraftforge')) || fs.existsSync(path.join(dir, 'libraries', 'net', 'neoforged'))) out.problems.push('Forge and NeoForge servers are not supported yet. Paper, Purpur, Fabric, Vanilla and plain server jars work.');
    const jars = files.filter(n => /\.jar$/i.test(n)); const prefer = [side && side.jar, 'fabric-server-launch.jar', 'server.jar'].filter(Boolean); let jar = prefer.find(n => jars.includes(n)) || jars.find(n => /^(paper|purpur|spigot|craftbukkit|minecraft_server|quilt-server-launch)/i.test(n)) || (jars.length === 1 ? jars[0] : jars.map(n => [n, (() => { try { return fs.statSync(path.join(dir, n)).size; } catch { return 0; } })()]).filter(x => x[1] > 1e6).sort((a, b) => b[1] - a[1]).map(x => x[0])[0]) || '';
    if (!jar) out.problems.push('No server .jar was found in that folder.'); out.jar = jar;
    let ji = { type: '', version: '' }; if (jar) ji = inspectJar(path.join(dir, jar)); const fv = VER.exec(jar); const fn = /paper/i.test(jar) ? 'paper' : /purpur/i.test(jar) ? 'purpur' : /fabric/i.test(jar) ? 'fabric' : '';
    let type = (side && side.type) || ji.type || fn; if (type === 'forge') { out.problems.push('Forge and NeoForge servers are not supported yet. Paper, Purpur, Fabric, Vanilla and plain server jars work.'); type = 'custom'; } if (['spigot', ''].includes(type)) type = 'custom'; out.type = type;
    let version = (side && side.version) || ji.version || (fv ? fv[1] : ''); if (!version) { try { const m = /Starting minecraft server version (\d+\.\d+(?:\.\d+)?)/.exec(fs.readFileSync(path.join(dir, 'logs', 'latest.log'), 'utf8').slice(0, 20000)); if (m) version = m[1]; } catch {} }
    if (!version) { try { const m = /\(MC: (\d+\.\d+(?:\.\d+)?)\)/.exec(fs.readFileSync(path.join(dir, 'version_history.json'), 'utf8')); if (m) version = m[1]; } catch {} }      // Paper writes this
    if (!version) { try { const c = fs.readdirSync(path.join(dir, 'cache')).map(n => /^(?:mojang|patched)_(\d+\.\d+(?:\.\d+)?)\.jar$/.exec(n)).filter(Boolean)[0]; if (c) version = c[1]; } catch {} }
    if (!version) { try { const lg = fs.readFileSync(path.join(dir, 'logs', 'latest.log'), 'utf8').slice(0, 300000); const m = /(?:Starting minecraft server version|This server is running \w+ version).*?(\d+\.\d+(?:\.\d+)?)/.exec(lg); if (m) version = m[1]; } catch {} }
    if (!/^\d+(\.\d+){1,2}$/.test(version)) { version = ''; out.needsVersion = true; } out.version = version;
    let props = {}; try { props = propsToObj(parseProps(fs.readFileSync(path.join(dir, 'server.properties'), 'utf8'))); } catch { out.warnings.push('There is no server.properties yet. SKBox will make one.'); }
    out.port = +props['server-port'] || (side && side.port) || 25565; out.levelName = props['level-name'] || 'world'; out.hasWorld = fs.existsSync(path.join(dir, out.levelName, 'level.dat')) || fs.existsSync(path.join(dir, out.levelName));
    out.plugDir = fs.existsSync(path.join(dir, 'plugins')) ? 'plugins' : fs.existsSync(path.join(dir, 'mods')) ? 'mods' : ''; out.plugins = []; if (out.plugDir) { try { out.plugins = fs.readdirSync(path.join(dir, out.plugDir)).filter(n => /\.jar(\.disabled)?$/i.test(n)).slice(0, 40); } catch {} }
    let eula = false; try { eula = /eula\s*=\s*true/i.test(fs.readFileSync(path.join(dir, 'eula.txt'), 'utf8')); } catch {} out.eula = eula; out.sizeBytes = dirSize(dir); out.name = (side && side.name) || path.basename(dir).replace(/[-_]+/g, ' ').trim().slice(0, 40) || 'Imported server'; out.ram = (side && side.ram) || 2048; out.fromSkbox = !!side;
    if (type === 'custom' && !out.plugDir) out.warnings.push('SKBox could not tell what kind of server this is, so it will run it as it is.');
    return out;
  }
  const publicInfo = i => ({ name: i.name, type: i.type, version: i.version, needsVersion: i.needsVersion, jar: i.jar, port: i.port, ram: i.ram, hasWorld: i.hasWorld, plugDir: i.plugDir, plugins: i.plugins, eula: i.eula, sizeBytes: i.sizeBytes, problems: i.problems, warnings: i.warnings, fromSkbox: i.fromSkbox });
  function noLinks(stage) { (function walk(x) { let l; try { l = fs.readdirSync(x, { withFileTypes: true }); } catch { return; } for (const e of l) { const p = path.join(x, e.name); if (e.isSymbolicLink()) { try { fs.unlinkSync(p); } catch {} } else if (e.isDirectory()) walk(p); } })(stage); }
  async function stageFrom(srcPath, token, raw) {   // folder: use as is. zip: unpack into a staging folder first
    let st; try { st = fs.statSync(srcPath); } catch { throw new Error('Could not find that file or folder.'); }
    if (st.isDirectory()) return { kind: 'folder', dir: raw ? srcPath : resolveRoot(srcPath), stage: '' };
    if (!/\.zip$/i.test(srcPath)) throw new Error('Pick a server folder or a .zip file.'); const stage = path.join(root, '_import-' + token); fs.mkdirSync(stage, { recursive: true });
    try { await extractZip(srcPath, stage); } catch (e) { try { fs.rmSync(stage, { recursive: true, force: true }); } catch {} throw new Error('Could not open that zip: ' + String((e && e.message) || e).slice(0, 100)); }
    noLinks(stage); return { kind: 'zip', dir: raw ? stage : resolveRoot(stage), stage };
  }
  async function importPrepare(a) {
    const token = crypto.randomBytes(6).toString('hex'); try { const st = await stageFrom(String((a && a.path) || ''), token); const info = inspectDir(st.dir); imports.set(token, Object.assign({ info }, st, { stageRoot: st.stage ? path.dirname(st.stage) : '' })); return Object.assign({ ok: true, token, kind: st.kind }, publicInfo(info)); }
    catch (e) { return { ok: false, error: String((e && e.message) || e).slice(0, 160) }; }
  }
  function importCancel(token) { const im = imports.get(token); if (im && im.stage) try { fs.rmSync(im.stage, { recursive: true, force: true }); } catch {} imports.delete(token); return { ok: true }; }
  async function importCommit(a) {
    a = a || {}; const im = imports.get(String(a.token || '')); if (!im) return { ok: false, error: 'That import expired. Pick the server again.' }; const info = im.info; if (info.problems.length) return { ok: false, error: info.problems[0] };
    const name = String(a.name || info.name || '').trim().slice(0, 40); if (!name) return { ok: false, error: 'Give the server a name.' };
    const type = String(a.type || info.type || 'custom'); if (type !== 'custom' && !TYPES[type]) return { ok: false, error: 'Pick the server software.' };
    const version = String(a.version || info.version || ''); if (!/^\d+(\.\d+){1,2}$/.test(version)) return { ok: false, error: 'Pick the Minecraft version this server runs.' };
    if (!info.eula && !a.eula) return { ok: false, error: 'You have to accept the Minecraft EULA to run a server.' };
    const ram = Math.max(512, Math.min(65536, Math.round(+a.ram || info.ram || 2048))), port = Math.round(+a.port || info.port || 25565); if (!(port >= 1024 && port <= 65535)) return { ok: false, error: 'Use a port between 1024 and 65535.' }; if (read().some(x => x.port === port)) return { ok: false, error: 'Another of your servers already uses port ' + port + '. Pick a different one.' };
    const modeWanted = im.kind === 'zip' ? 'move' : (['copy', 'inplace'].includes(a.mode) ? a.mode : 'copy');
    let fromBase = null; if (modeWanted !== 'inplace') { fromBase = placeBase(a.drive); if (fromBase && fromBase.error) return { ok: false, error: fromBase.error }; }
    const tgtRoot = fromBase ? path.join(fromBase, 'servers') : root;
    if (modeWanted !== 'inplace' && info.sizeBytes && !(im.kind === 'zip' && im.stageRoot === tgtRoot)) { const fr = freeOf(tgtRoot); if (fr != null && info.sizeBytes * 1.05 > fr) return { ok: false, error: 'Not enough room on ' + driveOf(tgtRoot) + ' for this server (needs ' + gbText(info.sizeBytes) + ', only ' + gbText(fr) + ' free). Change where SKBox keeps servers (SKServers > Storage), or choose "Use it where it is".' }; }
    const mode = modeWanted; const id = 's_' + now().toString(36) + Math.random().toString(36).slice(2, 5), folder = slug(name) + '-' + id.slice(-4), target = path.join(tgtRoot, folder);
    try {
      fs.mkdirSync(tgtRoot, { recursive: true });
      if (mode === 'copy') { await fs.promises.cp(im.dir, target, { recursive: true, filter: src => !/[\\/](session\.lock)$/.test(src) }); }
      else if (mode === 'move') { await moveDir(im.dir, target); if (im.stage) try { fs.rmSync(im.stage, { recursive: true, force: true }); } catch {} }
      const dir = mode === 'inplace' ? im.dir : target; try { fs.writeFileSync(path.join(dir, 'eula.txt'), '#By changing the setting below to TRUE you are indicating your agreement to the Minecraft EULA (https://aka.ms/MinecraftEULA).\neula=true\n'); } catch {}
      const pf = path.join(dir, 'server.properties'); let t = ''; try { t = fs.readFileSync(pf, 'utf8'); } catch {} fs.writeFileSync(pf, setProps(t, { 'server-port': port }));
      const dt = type === 'custom' ? '' : TYPES[type].dir; if (dt) fs.mkdirSync(path.join(dir, dt), { recursive: true });
      const rec = { id, name, type, version, build: '', ram, port, folder, java: javaFor(version), jar: info.jar, created: now(), autoStart: false, autoRestart: true, jvm: '', motd: '', imported: true }; if (type === 'custom') rec.plugDir = info.plugDir || ''; if (mode === 'inplace') rec.path = im.dir; else if (fromBase) { rec.path = target; rec.own = true; } write(read().concat([rec])); imports.delete(String(a.token));
      let warn = ''; try { await ensureJava(rec.java, id); } catch (e) { warn = 'Java could not be downloaded yet (' + String((e && e.message) || e).slice(0, 80) + '). SKBox will try again when you start the server.'; }
      emit(id); return { ok: true, id, server: view(find(id)), warn, mode };
    } catch (e) { if (mode === 'copy' || (mode === 'move' && fs.existsSync(im.dir))) try { fs.rmSync(target, { recursive: true, force: true }); } catch {} return { ok: false, error: friendlyErr(e, tgtRoot, 'The import did not finish') }; }
  }
  // put a world (folder or zip) into an existing server; the old world is moved aside, never deleted
  async function worldImport(a) {
    a = a || {}; const s = find(a.id); if (!s) return { ok: false, error: 'That server is gone.' }; if (rt(s.id).proc) return { ok: false, error: 'Stop the server first.' }; const token = crypto.randomBytes(6).toString('hex'); let st; try { st = await stageFrom(String(a.path || ''), token, true); } catch (e) { return { ok: false, error: String((e && e.message) || e).slice(0, 160) }; }
    const finish = r => { if (st.stage) try { fs.rmSync(st.stage, { recursive: true, force: true }); } catch {} return r; };
    const find2 = (d, depth) => { if (fs.existsSync(path.join(d, 'level.dat'))) return d; if (depth <= 0) return ''; let l; try { l = fs.readdirSync(d, { withFileTypes: true }); } catch { return ''; } for (const e of l) if (e.isDirectory() && !e.name.startsWith('.')) { const r = find2(path.join(d, e.name), depth - 1); if (r) return r; } return ''; };
    const w = find2(st.dir, 3); if (!w) return finish({ ok: false, error: 'No Minecraft world was found there (it needs a level.dat file).' });
    const dir = dirOf(s), lvl = (getProps(s.id).props || {})['level-name'] || 'world'; const aside = [];
    try { [lvl, lvl + '_nether', lvl + '_the_end'].forEach(n => { const p = path.join(dir, n); if (fs.existsSync(p)) { let to = p + '.before-import-' + stamp(), k = 2; while (fs.existsSync(to)) to = p + '.before-import-' + stamp() + '-' + k++; fs.renameSync(p, to); aside.push(path.basename(to)); } }); await fs.promises.cp(w, path.join(dir, lvl), { recursive: true, filter: src => !/session\.lock$/.test(src) }); }
    catch (e) { return finish({ ok: false, error: 'The world could not be copied: ' + String((e && e.message) || e).slice(0, 100) }); }
    return finish({ ok: true, aside, level: lvl });
  }
  async function exportServer(id) {
    const s = find(id); if (!s) return { ok: false, error: 'That server is gone.' }; if (['starting', 'running', 'stopping', 'installing'].includes(stateOf(id))) return { ok: false, error: 'Stop the server first so its files are not changing.' };
    const out = ctx.desktop ? ctx.desktop() : path.join(os.homedir(), 'Desktop'); fs.mkdirSync(out, { recursive: true }); const file = path.join(out, safeFile(s.name) + '-' + stamp() + '.zip');
    try { if (ctx.compress) await ctx.compress([dirOf(s)], file); else await ps('Compress-Archive -Path ' + psq(dirOf(s)) + ' -DestinationPath ' + psq(file) + ' -Force'); } catch (e) { try { fs.unlinkSync(file); } catch {} return { ok: false, error: 'The export did not work: ' + String((e && e.message) || e).slice(0, 120) }; }
    return { ok: true, file, name: path.basename(file) };
  }
  async function setIcon(id, file) {
    const s = find(id); if (!s) return { ok: false, error: 'That server is gone.' }; const f = path.join(dirOf(s), 'server-icon.png'); if (file === null) { try { fs.unlinkSync(f); } catch {} emit(id); return { ok: true }; }
    try { const buf = ctx.resizeIcon ? await ctx.resizeIcon(String(file)) : null; if (!buf || !buf.length) return { ok: false, error: 'SKBox could not read that picture.' }; fs.writeFileSync(f, buf); emit(id); return { ok: true }; } catch (e) { return { ok: false, error: 'Could not use that picture.' }; }
  }
  function playersData(id) {
    const s = find(id); if (!s) return { ok: false, error: 'That server is gone.' }; const j = n => { try { return JSON.parse(fs.readFileSync(path.join(dirOf(s), n), 'utf8')); } catch { return []; } };
    return { ok: true, online: Array.from(rt(id).players), ops: j('ops.json').map(x => ({ name: x.name, level: x.level })), whitelist: j('whitelist.json').map(x => ({ name: x.name })), banned: j('banned-players.json').map(x => ({ name: x.name, reason: x.reason || '' })) };
  }

  // ---------- automation: scheduled backups, restarts with warnings, safe plugin updates ----------
  const hm = t => { const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(t || '')); return m ? +m[1] * 60 + +m[2] : -1; };
  const EVERY = [1, 2, 3, 4, 6, 8, 12, 24];
  const autoOf = s => { const a = s.auto || {}; return { backup: Object.assign({ on: false, everyH: 6, keep: 8, last: 0, stamp: 0 }, a.backup), restart: Object.assign({ on: false, times: [], warn: true, backupFirst: false }, a.restart), plugins: Object.assign({ on: false, every: 'weekly', safe: false, last: 0 }, a.plugins) }; };
  const restartTimes = s => { const A = autoOf(s); const t = A.restart.on ? A.restart.times.slice() : []; if (s.restartAt && hm(s.restartAt) >= 0 && !t.includes(s.restartAt)) t.push(s.restartAt); return t.filter(x => hm(x) >= 0); };
  const aLog = (id, kind, msg) => { update(id, x => { x.autoLog = (x.autoLog || []).concat([{ t: now(), k: kind, m: msg }]).slice(-40); }); pushLog(id, ['[SKServers] ' + msg]); evt(id, 'auto', msg); };
  const worldStamp = s => { let m = 0; for (const n of worlds(s)) { try { m = Math.max(m, fs.statSync(path.join(dirOf(s), n, 'level.dat')).mtimeMs); } catch {} } return Math.round(m); };
  const waitLog = (id, re, ms) => new Promise(res => { const R = rt(id), w = { re, res }; R.logWait = (R.logWait || []).concat([w]); setTimeout(() => { if (R.logWait) R.logWait = R.logWait.filter(x => x !== w); res(false); }, ms); });
  const waitState = (id, want, ms) => new Promise(res => { const t0 = Date.now(); const iv = setInterval(() => { const R = rt(id); if (R.state === want) { clearInterval(iv); res(true); } else if (!R.proc && (R.state === 'crashed' || R.state === 'stopped') && Date.now() - t0 > 1500) { clearInterval(iv); res(false); } else if (Date.now() - t0 > ms) { clearInterval(iv); res(false); } }, ctx.pollMs || 400); });   // real time on purpose
  async function backupNow(id, o) {   // works while the server runs (save-off, flush, copy, save-on) and while it is stopped
    o = o || {}; const s = find(id), R = rt(id); if (!s) return { ok: false, error: 'That server is gone.' };
    if (R.backing) return { ok: false, error: 'A backup is already running.' }; if (R.proc && R.state !== 'running') return { ok: false, error: 'Wait until the server has finished starting (or stopping).' };
    const w = worlds(s); if (!w.length) return { ok: false, error: 'There is no world to back up yet. Start the server once first.' };
    R.backing = true; const live = !!R.proc;
    try {
      let sz = 0; for (const n of w) sz += (await treeStats(path.join(dirOf(s), n))).bytes; const fr = freeOf(backupRoot); if (fr != null && sz * 1.1 > fr) return { ok: false, error: 'Not enough room on ' + driveOf(backupRoot) + ' for a backup (needs about ' + gbText(sz) + ', ' + gbText(fr) + ' free).' };
      if (live) { await command(id, 'save-off'); await command(id, 'save-all flush'); await waitLog(id, /Saved the (game|world)|Saved the entire/i, ctx.saveWaitMs || 15000); }
      fs.mkdirSync(bdir(id), { recursive: true }); const file = path.join(bdir(id), safeFile(s.name) + (o.auto ? '-auto' : '') + (o.tag ? '-' + o.tag : '') + '-' + stamp() + '.zip');
      try { if (ctx.compress) await ctx.compress(w.map(n => path.join(dirOf(s), n)), file); else await ps('Compress-Archive -Path ' + w.map(n => psq(path.join(dirOf(s), n))).join(',') + ' -DestinationPath ' + psq(file) + ' -Force'); }
      catch (e) { try { fs.unlinkSync(file); } catch {} return { ok: false, error: friendlyErr(e, backupRoot, 'The backup did not work') }; }
      if (o.auto) { const keep = Math.max(1, Math.min(30, o.keep || 8)); listBackups(id).list.filter(b => /-auto-/.test(b.file)).slice(keep).forEach(b => { try { fs.unlinkSync(path.join(bdir(id), b.file)); } catch {} }); }
      else { const keep = Math.max(1, Math.min(30, ctx.keepBackups || 5)); listBackups(id).list.filter(b => !/-auto-/.test(b.file)).slice(keep).forEach(b => { try { fs.unlinkSync(path.join(bdir(id), b.file)); } catch {} }); }
      return { ok: true, file: path.basename(file), live };
    } finally { if (live) { try { await command(id, 'save-on'); } catch {} } R.backing = false; }
  }
  async function restartCycle(id, backupFirst) {
    await stop(id); if (backupFirst && worlds(find(id) || {}).length) { const b = await backupNow(id, { auto: true, tag: 'prerestart', keep: autoOf(find(id)).backup.keep }); if (!b.ok) aLog(id, 'backup', 'Backup before the restart failed: ' + b.error); else aLog(id, 'backup', 'Backed up before the restart: ' + b.file); }
    return await start(id);
  }
  async function safeUpdate(id) {   // back up, update the plugins, start the server; if it will not start, put the old plugins back
    const s = find(id), R = rt(id); if (!s) return { ok: false, error: 'That server is gone.' }; const bad = needPlugins(s); if (bad) return { ok: false, error: bad };
    if (R.autoBusy) return { ok: false, error: 'SKBox is already busy with this server.' }; R.autoBusy = true;
    try {
      const c = await (ctx.checkHook || checkUpdates)(id); if (!c.ok) return c; if (!c.list.length) { aLog(id, 'plugins', 'All plugins are up to date.'); return { ok: true, updated: [], failed: [], rolledBack: false }; }
      const wasRunning = !!R.proc; if (wasRunning) { aLog(id, 'plugins', 'Stopping to update ' + c.list.length + ' plugin' + (c.list.length === 1 ? '' : 's') + '\u2026'); await stop(id); }
      const pd = pdir(s), snap = pd + '.before-update-' + stamp(); try { await fs.promises.cp(pd, snap, { recursive: true }); } catch (e) { if (wasRunning) start(id); return { ok: false, error: friendlyErr(e, pd, 'Could not save the old plugins first') }; }
      if (worlds(s).length) { const b = await backupNow(id, { auto: true, tag: 'preupdate', keep: autoOf(s).backup.keep }); aLog(id, 'backup', b.ok ? 'Backed up before updating: ' + b.file : 'Skipped the backup before updating (' + b.error + ')'); }
      const u = await (ctx.updateHook || updateAll)(id); const undo = async why => { try { fs.rmSync(pd + '.failed-update-' + stamp(), { recursive: true, force: true }); fs.renameSync(pd, pd + '.failed-update-' + stamp()); fs.renameSync(snap, pd); } catch (e) { aLog(id, 'plugins', 'Could not put the old plugins back by itself. They are in ' + path.basename(snap) + '.'); return; } aLog(id, 'plugins', why + ' The old plugins are back.'); };
      if (!u.ok || (u.failed && u.failed.length && !(u.updated || []).length)) { await undo('The update did not work' + (u.error ? ' (' + u.error + ')' : '') + '.'); if (wasRunning) start(id); return { ok: false, error: u.error || 'None of the updates could be installed.', rolledBack: true }; }
      aLog(id, 'plugins', 'Updated ' + (u.updated || []).length + ' plugin' + ((u.updated || []).length === 1 ? '' : 's') + (u.failed && u.failed.length ? ' (' + u.failed.length + ' failed)' : '') + '. Test starting the server\u2026');
      R.verifying = true; let up = false; try { await start(id); up = await waitState(id, 'running', ctx.verifyMs || 150000); } finally { R.verifying = false; }
      if (!up) { try { await stop(id, true); } catch {} await undo('The server would not start after the update.'); await start(id); return { ok: false, rolledBack: true, updated: u.updated, failed: u.failed, error: 'The server would not start after the update, so the old plugins were put back.' }; }
      if (!wasRunning) { await stop(id); aLog(id, 'plugins', 'The server started fine with the new plugins. It is stopped again, as before.'); } else aLog(id, 'plugins', 'The server is running fine with the new plugins.');
      try { const dir = path.dirname(pd), base = path.basename(pd); fs.readdirSync(dir).filter(n => n.startsWith(base + '.before-update-')).sort().reverse().slice(2).forEach(n => fs.rmSync(path.join(dir, n), { recursive: true, force: true })); } catch {}
      return { ok: true, updated: u.updated, failed: u.failed, rolledBack: false };
    } finally { R.autoBusy = false; }
  }
  const sched = {};
  function tick() {
    const d = new Date(now()), mins = d.getHours() * 60 + d.getMinutes(), day = d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate();
    read().forEach(s => {
      if (movingBase) return; const id = s.id, R = rt(id), A = autoOf(s); R.sched = R.sched || {};
      if (R.state === 'running' && R.proc && /^(paper|purpur)$/.test(s.type) && Date.now() - (R.tpsAsk || 0) >= (ctx.tpsEveryMs || 60000)) { R.tpsAsk = Date.now(); try { R.proc.stdin.write('tps\n'); } catch {} }   // ask quietly: the answer is read, and hidden from the console
      // restarts, with warnings in the game
      if (R.state === 'running' && !R.autoBusy) restartTimes(s).forEach(t => {
        const at = hm(t), left = (at - mins + 1440) % 1440; const once = (k, f) => { const key = t + k; if (R.sched[key] !== day) { R.sched[key] = day; f(); } };
        if (A.restart.warn && [10, 5, 1].includes(left)) once('w' + left, () => { command(id, 'say Restarting in ' + left + ' minute' + (left === 1 ? '' : 's')); pushLog(id, ['[SKServers] Scheduled restart in ' + left + ' minute' + (left === 1 ? '' : 's') + '.']); if (left === 1) setTimeout(() => { if (rt(id).state === 'running') command(id, 'say Restarting in 10 seconds'); }, ctx.warnSecMs == null ? 50000 : ctx.warnSecMs); });
        else if (left === 0) once('go', () => { R.autoBusy = true; aLog(id, 'restart', 'Scheduled restart now.'); restartCycle(id, A.restart.backupFirst).catch(() => {}).then(() => { R.autoBusy = false; }); });
      });
      // backups
      if (A.backup.on && !R.autoBusy && !R.backing && (R.state === 'running' || R.state === 'stopped') && now() - A.backup.last >= A.backup.everyH * 3600000) {
        const st = worldStamp(s); if (!worlds(s).length) return;
        if (st && st === A.backup.stamp) { update(id, x => { x.auto = Object.assign({}, x.auto, { backup: Object.assign({}, autoOf(x).backup, { last: now() }) }); }); return; }   // nothing changed since the last backup
        R.autoBusy = true; backupNow(id, { auto: true, keep: A.backup.keep }).then(b => { update(id, x => { x.auto = Object.assign({}, x.auto, { backup: Object.assign({}, autoOf(x).backup, { last: now(), stamp: b.ok ? st : autoOf(x).backup.stamp }) }); }); aLog(id, 'backup', b.ok ? 'Automatic backup saved' + (b.live ? ' (while running)' : '') + ': ' + b.file : 'Automatic backup failed: ' + b.error); }).catch(() => {}).then(() => { R.autoBusy = false; });
      }
      // plugin updates: check on a schedule; update safely only when asked to and nobody is online
      const per = A.plugins.every === 'daily' ? 22 * 3600000 : 6.9 * 86400000;
      if (A.plugins.on && !R.autoBusy && !R.backing && (R.state === 'running' || R.state === 'stopped') && now() - A.plugins.last >= per && !needPlugins(s)) {
        if (A.plugins.safe && R.state === 'running' && R.players.size) return;   // wait until the server is empty
        R.autoBusy = true; update(id, x => { x.auto = Object.assign({}, x.auto, { plugins: Object.assign({}, autoOf(x).plugins, { last: now() }) }); });
        (async () => { const c = await (ctx.checkHook || checkUpdates)(id); if (!c.ok) return; if (!c.list.length) return aLog(id, 'plugins', 'Plugin check: everything is up to date.');
          if (A.plugins.safe) { R.autoBusy = false; await safeUpdate(id); } else aLog(id, 'plugins', c.list.length + ' plugin update' + (c.list.length === 1 ? ' is' : 's are') + ' available: ' + c.list.map(u => u.title).slice(0, 5).join(', ') + '. Open Automation to update them safely.'); })().catch(() => {}).then(() => { R.autoBusy = false; });
      }
    });
  }
  function autoInfo(id) {
    const s = find(id); if (!s) return { ok: false, error: 'That server is gone.' }; const A = autoOf(s), t = now(), d = new Date(t), mins = d.getHours() * 60 + d.getMinutes();
    const nextR = restartTimes(s).map(x => (hm(x) - mins + 1440) % 1440).sort((a, b) => a - b)[0];
    return { ok: true, auto: A, legacyRestart: s.restartAt || '', log: (s.autoLog || []).slice().reverse(), nextBackup: A.backup.on ? Math.max(0, A.backup.last + A.backup.everyH * 3600000 - t) : null, nextRestartMin: nextR == null ? null : nextR, lastBackup: listBackups(id).list[0] || null, hasWorld: worlds(s).length > 0, plugins: !needPlugins(s), running: !!rt(id).proc };
  }
  function autoSet(a) {
    const s = find(a.id); if (!s) return { ok: false, error: 'That server is gone.' }; const sec = String(a.section || ''), p = a.patch || {}; if (!['backup', 'restart', 'plugins'].includes(sec)) return { ok: false, error: 'Unknown setting.' };
    update(a.id, x => { const cur = autoOf(x)[sec]; const n = Object.assign({}, cur);
      if (sec === 'backup') { if (typeof p.on === 'boolean') n.on = p.on; if (p.everyH != null && EVERY.includes(+p.everyH)) n.everyH = +p.everyH; if (p.keep != null) n.keep = Math.max(1, Math.min(30, Math.round(+p.keep) || 8)); if (p.on === true && !cur.on) n.last = 0; }
      if (sec === 'restart') { if (typeof p.on === 'boolean') n.on = p.on; if (typeof p.warn === 'boolean') n.warn = p.warn; if (typeof p.backupFirst === 'boolean') n.backupFirst = p.backupFirst; if (Array.isArray(p.times)) n.times = Array.from(new Set(p.times.map(String).filter(t => hm(t) >= 0).map(t => { const m = /^(\d+):(\d+)$/.exec(t); return String(+m[1]).padStart(2, '0') + ':' + m[2]; }))).sort().slice(0, 6); }
      if (sec === 'plugins') { if (typeof p.on === 'boolean') n.on = p.on; if (['daily', 'weekly'].includes(p.every)) n.every = p.every; if (typeof p.safe === 'boolean') n.safe = p.safe; if (p.on === true && !cur.on) n.last = 0; }
      x.auto = Object.assign({}, x.auto, { [sec]: n });
      if (sec === 'restart' && p.clearLegacy) delete x.restartAt; });
    return autoInfo(a.id);
  }
  const tickTimer = setInterval(tick, ctx.tickMs || 15000); if (tickTimer.unref) tickTimer.unref();





  // ---------- templates: share a server setup as one small file ----------
  const TPL_SKIP = /^(rcon\.password|rcon\.port|server-ip|query\.port|server-port|management-server-secret|enable-rcon)$/;
  function tplExport(id) {
    const s = find(id); if (!s) return { ok: false, error: 'That server is gone.' }; let props = {}; try { props = propsToObj(parseProps(fs.readFileSync(propsFile(s), 'utf8'))); } catch {}
    Object.keys(props).forEach(k => { if (TPL_SKIP.test(k)) delete props[k]; });
    const meta = typeOf(s).dir ? readMeta(s) : {}; const plugins = Object.keys(meta).filter(k => k !== '_p' && meta[k] && (meta[k].src === 'modrinth' || meta[k].src === 'spigot') && meta[k].pid).map(k => ({ src: meta[k].src, pid: String(meta[k].pid), title: String(meta[k].title || k).slice(0, 80) }));
    const doc = { skbox: 'server-template', v: 1, name: s.name, type: s.type, version: s.version, ram: s.ram, props, plugins, made: new Date(now()).toISOString().slice(0, 10) };
    const dest = (ctx.roots && ctx.roots.desktop) || root; let file = path.join(dest, 'SKBox-template-' + slug(s.name) + '.json'); try { fs.mkdirSync(dest, { recursive: true }); for (let i = 2; fs.existsSync(file) && i < 50; i++) file = path.join(dest, 'SKBox-template-' + slug(s.name) + '-' + i + '.json'); fs.writeFileSync(file, JSON.stringify(doc, null, 1)); } catch (e) { return { ok: false, error: friendlyErr(e, dest, 'Could not save the template') }; }
    return { ok: true, file, plugins: plugins.length, props: Object.keys(props).length, skipped: Object.keys(meta).filter(k => k !== '_p').length - plugins.length };
  }
  function tplRead(p) {
    let st; try { st = fs.statSync(String(p || '')); } catch { return { ok: false, error: 'That file was not found.' }; } if (st.size > 300000) return { ok: false, error: 'That file is too big to be a server template.' };
    let d; try { d = JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return { ok: false, error: 'That is not a SKBox server template (it could not be read).' }; }
    if (!d || d.skbox !== 'server-template') return { ok: false, error: 'That is not a SKBox server template.' }; if (!TYPES[d.type]) return { ok: false, error: 'This template uses software SKBox does not know (' + String(d.type).slice(0, 20) + ').' };
    if (!RELEASE.test(String(d.version || '')) || !atLeast117(String(d.version))) return { ok: false, error: 'This template needs Minecraft ' + String(d.version).slice(0, 12) + ', which SKBox cannot run (1.17 and newer only).' };
    const props = {}; Object.keys(d.props || {}).slice(0, 200).forEach(k => { if (/^[a-z0-9.-]{1,60}$/.test(k) && !TPL_SKIP.test(k)) props[k] = String(d.props[k]).slice(0, 300); });
    const plugins = (Array.isArray(d.plugins) ? d.plugins : []).slice(0, 80).filter(x => x && (x.src === 'modrinth' || x.src === 'spigot') && /^[\w.-]{1,80}$/.test(String(x.pid))).map(x => ({ src: x.src, pid: String(x.pid), title: String(x.title || x.pid).slice(0, 80) }));
    return { ok: true, tpl: { name: String(d.name || 'Server').slice(0, 40), type: d.type, version: String(d.version), ram: Math.max(1024, Math.min(65536, Math.round(+d.ram || 2048))), props, plugins, made: String(d.made || '').slice(0, 10) } };
  }
  async function tplCreate(a) {
    const r = tplRead(a.path); if (!r.ok) return r; const t = r.tpl, name = String(a.name || t.name).trim().slice(0, 40) || t.name, used = new Set(read().map(x => x.port)); let port = Math.round(+a.port || 25565); while (used.has(port) && port < 65535) port++;
    progress('tpl', 'make', 3, 'Making ' + name + '\u2026'); const c = await (ctx.createHook || createServer)({ name, type: t.type, version: t.version, ram: Math.min(t.ram, Math.max(1024, Math.floor(os.totalmem() * 0.6 / 1048576))), port, eula: !!a.eula });
    if (!c.ok) return c; const id = c.id; const notes = [];
    if (Object.keys(t.props).length) { const w = Object.assign({}, t.props); const pr = putProps(id, w); if (!pr.ok) notes.push('Some settings were not applied: ' + pr.error); }
    let done = 0; for (const pl of t.plugins) { progress('tpl', 'plugin', 10 + Math.round(done / Math.max(1, t.plugins.length) * 85), 'Installing ' + pl.title + '\u2026'); const x = await (ctx.installHook || installPlugin)({ id, source: pl.src, pid: pl.pid, any: true }); if (!x.ok) notes.push(pl.title + ': ' + x.error); done++; }
    progress('tpl', 'done', 100, 'Done'); emit(id); return { ok: true, id, server: view(find(id)), notes, plugins: t.plugins.length - notes.filter(n => /:/.test(n)).length };
  }

  // ---------- Server Doctor: read the logs, say what is wrong in plain words, offer a one-tap fix ----------
  const DOC_RULES = [
    { id: 'port', re: /(Address already in use|FAILED TO BIND TO PORT|Failed to bind to port|Perhaps a server is already running)/i, title: 'The port is already in use', why: 'Another program (or another copy of this server) is already using this server\u2019s port, so it cannot start.', fix: { kind: 'port', label: 'Pick a free port for me' } },
    { id: 'eula', re: /(You need to agree to the EULA|agree to the EULA in order to run)/i, title: 'The Minecraft EULA is not accepted', why: 'Minecraft servers will not start until the EULA is accepted.', fix: { kind: 'eula', label: 'Accept the EULA' } },
    { id: 'oom', re: /(java\.lang\.OutOfMemoryError|OutOfMemoryError|Could not reserve enough space for object heap|GC overhead limit exceeded)/i, title: 'The server ran out of memory', why: 'It needs more memory than it was given (or than the PC has free).', fix: { kind: 'ram', label: 'Give it 1 GB more' } },
    { id: 'java', re: /(UnsupportedClassVersionError|compiled by a more recent version of the Java Runtime|class file version 6\d\.0)/i, title: 'Java is too old for this server', why: 'This Minecraft version needs a newer Java. SKBox normally downloads the right one by itself.', fix: null, tip: 'If you set your own Java in Server options, switch back to automatic.' },
    { id: 'jar', re: /(Unable to access jarfile|Invalid or corrupt jarfile|Could not find or load main class)/i, title: 'The server file is missing or damaged', why: 'The server software file could not be opened.', fix: { kind: 'reinstall', label: 'Download the server file again' } },
    { id: 'world', re: /(Failed to load level|Exception reading .{0,40}\.mca|Chunk file .{0,60}is corrupt|Failed to read level\.dat|level\.dat.{0,40}(corrupt|invalid))/i, title: 'The world may be damaged', why: 'Minecraft could not read part of the world.', fix: { kind: 'backups', label: 'Open Backups' } },
    { id: 'lag', re: /Can't keep up! Is the server overloaded/i, title: 'The server is struggling to keep up', why: 'It is overloaded. A smaller view distance is the quickest cure.', fix: { kind: 'viewdist', label: 'Lower the view distance' } },
    { id: 'auth', re: /(Failed to verify username|Authentication servers are down|Invalid session)/i, title: 'Players cannot be verified', why: 'Mojang\u2019s login servers did not answer, or a player\u2019s login expired. Players should restart their game; this usually fixes itself.', fix: null }
  ];
  function docText(id) {
    const s = find(id), R = rt(id); let t = (R.log || []).slice(-400).join('\n');
    try { const lf = path.join(dirOf(s), 'logs', 'latest.log'), st = fs.statSync(lf), fd = fs.openSync(lf, 'r'); const len = Math.min(st.size, 200000), buf = Buffer.alloc(len); fs.readSync(fd, buf, 0, len, st.size - len); fs.closeSync(fd); t += '\n' + buf.toString('utf8'); } catch {}
    try { const cd = path.join(dirOf(s), 'crash-reports'), f = fs.readdirSync(cd).filter(n => /\.txt$/i.test(n)).sort().pop(); if (f) t += '\n' + fs.readFileSync(path.join(cd, f), 'utf8').slice(0, 8000); } catch {}
    return t;
  }
  function doctor(id) {
    const s = find(id); if (!s) return { ok: false, error: 'That server is gone.' }; const text = docText(id), out = [];
    DOC_RULES.forEach(r => { const m = text.match(new RegExp(r.re.source, r.re.flags.includes('g') ? r.re.flags : r.re.flags + 'g')); if (m && m.length) { const f = { id: r.id, title: r.title, why: r.why, tip: r.tip || '', fix: r.fix, count: m.length }; if (r.id === 'lag') f.why += ' It happened ' + m.length + ' time' + (m.length === 1 ? '' : 's') + ' recently.'; out.push(f); } });
    // plugins that failed or are missing a dependency
    let jars = []; try { const pd = pdir(s); jars = fs.readdirSync(pd).filter(n => /\.jar$/i.test(n)); } catch {}
    const norm = x => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, ''); const seen = new Set();
    const bad = [], re1 = /(?:Error occurred while enabling|Could not load|Error loading|Failed to load plugin)\s+'?(?:plugins[\\/])?([\w .+-]+?)(?:\.jar)?(?:\s+v?[\d.]+[\w.-]*)?'?(?:\s|\(|:|$)/gi; let m;
    while ((m = re1.exec(text))) { const n = norm(m[1]); if (n.length < 3 || seen.has(n)) continue; seen.add(n); const jar = jars.find(j => norm(j).startsWith(n) || n.startsWith(norm(j.replace(/\.jar$/i, '')).slice(0, Math.max(4, n.length)))); bad.push({ name: m[1].trim(), jar: jar || '' }); }
    bad.slice(0, 4).forEach(b => out.push({ id: 'plugin', title: (b.name || 'A plugin') + ' failed to load', why: 'That plugin hit an error while the server was starting. Turning it off lets the server start, and you can update or replace it afterwards.', fix: b.jar ? { kind: 'disable', label: 'Turn off ' + b.jar, arg: b.jar } : null, tip: b.jar ? '' : 'It is not one of the jars in the plugins folder: check Plugins.' }));
    const dep = /(?:Unknown\/missing dependency plugins:\s*\[([^\]]+)\]|Unknown dependency\s+([\w.-]+)|requires? (?:the )?plugin\s+'?([\w.-]+))/i.exec(text); if (dep) out.push({ id: 'dep', title: 'A plugin is missing something it needs', why: 'Missing: ' + (dep[1] || dep[2] || dep[3]).trim() + '. Install it from the Plugins tab.', fix: { kind: 'plugins', label: 'Open Plugins' } });
    const total = os.totalmem(); if (s.ram * 1048576 > total * 0.8) out.push({ id: 'ramhigh', title: 'This server is set to use most of the PC\u2019s memory', why: 'It is set to ' + gbText(s.ram * 1048576) + ' and the PC has ' + gbText(total) + '. Windows and your games need memory too.', fix: { kind: 'ramdown', label: 'Set it to ' + gbText(Math.floor(total * 0.5 / 1048576 / 512) * 512 * 1048576) } });
    const st = stateOf(id); return { ok: true, state: st, findings: out, healthy: !out.length, checked: text.length > 0 };
  }
  async function doctorFix(a) {
    const id = String(a.id || ''), s = find(id); if (!s) return { ok: false, error: 'That server is gone.' }; const kind = String(a.kind || '');
    if (['starting', 'running', 'stopping'].includes(stateOf(id)) && ['reinstall', 'disable', 'eula', 'port', 'ram', 'ramdown'].includes(kind)) return { ok: false, error: 'Stop the server first, then use the fix.' };
    switch (kind) {
      case 'eula': try { fs.writeFileSync(path.join(dirOf(s), 'eula.txt'), '#By changing the setting below to TRUE you are indicating your agreement to the Minecraft EULA (https://aka.ms/MinecraftEULA).\neula=true\n'); return { ok: true, done: 'The EULA is accepted.' }; } catch { return { ok: false, error: 'Could not write eula.txt.' }; }
      case 'port': { const taken = new Set(read().map(x => x.port)); const net = require('net'); const free = p => new Promise(res => { const t = net.createServer(); t.once('error', () => res(false)); t.once('listening', () => t.close(() => res(true))); t.listen(p, '0.0.0.0'); }); for (let p = s.port + 1; p < s.port + 60 && p <= 65535; p++) { if (taken.has(p)) continue; if (await free(p)) { const r = putProps(id, { 'server-port': String(p) }); if (r.ok) { update(id, x => { x.port = p; }); return { ok: true, done: 'The port is now ' + p + '.' }; } return r; } } return { ok: false, error: 'Could not find a free port nearby.' }; }
      case 'ram': { const cap = Math.floor(os.totalmem() * 0.75 / 1048576 / 512) * 512, want = Math.min(cap, s.ram + 1024); if (want <= s.ram) return { ok: false, error: 'The PC does not have more memory to give safely (' + gbText(os.totalmem()) + ' total).' }; update(id, x => { x.ram = want; }); return { ok: true, done: 'Memory is now ' + gbText(want * 1048576) + '.' }; }
      case 'ramdown': { const want = Math.max(1024, Math.floor(os.totalmem() * 0.5 / 1048576 / 512) * 512); update(id, x => { x.ram = want; }); return { ok: true, done: 'Memory is now ' + gbText(want * 1048576) + '.' }; }
      case 'viewdist': { const r = putProps(id, { 'view-distance': '8', 'simulation-distance': '6' }); return r.ok ? { ok: true, done: 'View distance is 8 and simulation distance 6' + (r.pending ? ' (applies at the next start).' : '.') } : r; }
      case 'disable': { const f = path.basename(String(a.arg || '')); if (!/\.jar$/i.test(f)) return { ok: false, error: 'That is not a plugin file.' }; const from = path.join(pdir(s), f); if (!fs.existsSync(from)) return { ok: false, error: 'That plugin is already gone.' }; try { fs.renameSync(from, from + '.disabled'); return { ok: true, done: f + ' is turned off.' }; } catch { return { ok: false, error: 'Could not turn it off.' }; } }
      case 'reinstall': return await updateSoftware(id, s.version);
      default: return { ok: false, error: 'Nothing to do.' };
    }
  }

  // ---------- storage location ----------
  const gbText = b => b >= 1073741824 ? (b / 1073741824).toFixed(1) + ' GB' : Math.max(1, Math.round(b / 1048576)) + ' MB';
  const driveOf = p => { const r = path.parse(path.resolve(p)).root; return r ? r.replace(/[\\/]+$/, '') : p; };
  function freeOf(p) { try { let d = path.resolve(p); while (!fs.existsSync(d)) { const up = path.dirname(d); if (up === d) break; d = up; } const st = fs.statfsSync(d); return Number(st.bavail) * Number(st.bsize); } catch { return null; } }
  function friendlyErr(e, where, lead) { const c = e && e.code; if (c === 'ENOSPC') return lead + ': the drive ' + driveOf(where) + ' is full. Free some space, or change where SKBox keeps servers (SKServers > Storage).'; if (c === 'EACCES' || c === 'EPERM') return lead + ': Windows would not let SKBox write there. Pick a different folder.'; if (c === 'ENOENT') return lead + ': a file or folder was not found (is the drive plugged in?).'; return lead + ': ' + String((e && e.message) || e).slice(0, 120); }
  async function treeStats(p) { let bytes = 0, files = 0; const walk = async d => { let es; try { es = await fs.promises.readdir(d, { withFileTypes: true }); } catch { return; } for (const e of es) { const f = path.join(d, e.name); if (e.isDirectory()) await walk(f); else if (e.isFile()) { try { bytes += (await fs.promises.stat(f)).size; files++; } catch {} } } }; await walk(p); return { bytes, files }; }
  async function copyTree(src, dst, onBytes) { await fs.promises.mkdir(dst, { recursive: true }); const es = await fs.promises.readdir(src, { withFileTypes: true }); for (const e of es) { const a = path.join(src, e.name), b = path.join(dst, e.name); if (e.isDirectory()) await copyTree(a, b, onBytes); else if (e.isFile()) { if (e.name === 'session.lock') continue; await fs.promises.copyFile(a, b); try { onBytes((await fs.promises.stat(b)).size); } catch {} } } }
  const baseParts = b => ['servers', 'server-backups', 'java'].map(n => [n, path.join(b, n)]);
  async function baseInfo() {
    const parts = baseParts(base).filter(x => fs.existsSync(x[1])); let used = 0; for (const x of parts) used += (await treeStats(x[1])).bytes;
    return { ok: true, base, isDefault: base === defBase, def: defBase, usedBytes: used, freeBytes: freeOf(base), drive: driveOf(base), exists: fs.existsSync(base), running: anyRunning(), servers: read().length, inPlace: read().filter(x => x.path).length };
  }
  async function baseMove(a) {
    a = a || {}; if (movingBase) return { ok: false, error: 'SKBox is already moving your servers.' };
    if (anyRunning()) return { ok: false, error: 'Stop all your servers first, then try again.' };
    let to = String(a.to || '').trim(); if (!to || !path.isAbsolute(to)) return { ok: false, error: 'Pick a folder on the drive you want, like D:\\.' };
    to = path.resolve(to); if (to !== defBase && !/skbox/i.test(path.basename(to))) to = path.join(to, 'SKBox');   // never scatter folders straight into a drive or a general folder
    if (path.resolve(to) === path.resolve(base)) return { ok: false, error: 'Your servers already live there.' };
    const inside = (p, q) => { const r = path.relative(p, q); return !!r && !r.startsWith('..') && !path.isAbsolute(r); };
    if (inside(base, to) || inside(to, base)) return { ok: false, error: 'Pick a folder that is not inside the current one.' };
    try { fs.mkdirSync(to, { recursive: true }); fs.accessSync(to, fs.constants.W_OK); } catch (e) { return { ok: false, error: friendlyErr(e, to, 'SKBox cannot use that folder') }; }
    const setBase = () => { ctx.store.write('sksBase', to === defBase ? '' : to); applyBase(to); sideCache = {}; mirror(read()); };
    if (a.move === false) { setBase(); emitAll(); return { ok: true, moved: false, base }; }
    const src = baseParts(base).filter(x => fs.existsSync(x[1])), pairs = src.map(x => [x[1], path.join(to, x[0])]);
    for (const pr of pairs) { try { if (fs.existsSync(pr[1]) && fs.readdirSync(pr[1]).length) return { ok: false, error: 'That folder already has a "' + path.basename(pr[1]) + '" folder with files in it. Pick an empty folder.' }; } catch {} }
    movingBase = true; const made = [];
    try {
      let total = 0, files = 0; progress('base', 'scan', 0, 'Measuring what to move\u2026'); for (const pr of pairs) { const t = await treeStats(pr[0]); total += t.bytes; files += t.files; }
      const fr = freeOf(to); if (fr != null && total * 1.05 > fr) return { ok: false, error: 'Not enough room on ' + driveOf(to) + ': needs ' + gbText(total) + ', only ' + gbText(fr) + ' free.' };
      let done = 0, lastP = -1; const tick = n => { done += n; const pct = total ? Math.min(99, Math.round(done / total * 100)) : 99; if (pct !== lastP) { lastP = pct; progress('base', 'copy', pct, 'Copying to ' + to + ' \u00B7 ' + gbText(done) + ' of ' + gbText(total)); } };
      for (const pr of pairs) { made.push(pr[1]); await copyTree(pr[0], pr[1], tick); }
      progress('base', 'verify', 99, 'Checking the copy\u2026'); let got = 0, gotF = 0; for (const pr of pairs) { const t = await treeStats(pr[1]); got += t.bytes; gotF += t.files; }
      const lock = pairs.length ? 0 : 0; if (gotF < files - 20 || got < total * 0.999 - 1024 * 1024) { throw Object.assign(new Error('The copy did not match the original (' + gotF + ' of ' + files + ' files). Nothing was changed.'), { code: 'VERIFY' }); }
      const old = base; setBase(); let leftover = 0;
      progress('base', 'clean', 99, 'Removing the old copy\u2026'); for (const pr of pairs) { try { fs.rmSync(pr[0], { recursive: true, force: true }); } catch { leftover++; } if (fs.existsSync(pr[0])) leftover++; }
      emitAll(); return { ok: true, moved: true, base, from: old, bytes: total, leftover: leftover > 0 };
    } catch (e) {
      for (const d of made) try { fs.rmSync(d, { recursive: true, force: true }); } catch {}
      return { ok: false, error: e && e.code === 'VERIFY' ? e.message : friendlyErr(e, to, 'The move did not finish. Nothing was changed') };
    } finally { movingBase = false; }
  }
  const emitAll = () => { try { read().forEach(s => emit(s.id)); } catch {} };

  // ---------- choosing a drive for one server, importing from a host (FTP / SFTP), moving a server ----------
  const inside2 = (p, q) => { const r = path.relative(p, q); return !!r && !r.startsWith('..') && !path.isAbsolute(r); };
  // a drive like "D:" or a folder -> SKBox's own folder there. null = the normal place. { error } = cannot use it.
  function placeBase(drive) {
    drive = String(drive || '').trim().replace(/^"|"$/g, ''); if (!drive || drive === 'default') return null;
    if (/^[a-z]:$/i.test(drive)) drive += '\\';
    if (!path.isAbsolute(drive)) return { error: 'Pick a drive or a folder, like D:\\.' };
    let to = path.resolve(drive); if (!/skbox/i.test(path.basename(to))) to = path.join(to, 'SKBox');
    if (path.resolve(to) === path.resolve(base)) return null;
    try { fs.mkdirSync(to, { recursive: true }); fs.accessSync(to, fs.constants.W_OK); } catch (e) { return { error: friendlyErr(e, to, 'SKBox cannot use that drive or folder') }; }
    return to;
  }
  function placeFor(drive, folder, needBytes) {
    const b = placeBase(drive); if (!b) return null; if (b.error) return b;
    const fr = freeOf(b); if (needBytes && fr != null && fr < needBytes) return { error: 'Not enough room on ' + driveOf(b) + ' (' + gbText(fr) + ' free). Pick another drive.' };
    return { dir: path.join(b, 'servers', folder) };
  }
  async function moveDir(src, dst) {   // rename when it is the same drive, copy and remove when it is not
    try { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.renameSync(src, dst); return; } catch (e) { if (!e || !['EXDEV', 'EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e; }
    await copyTree(src, dst); try { fs.rmSync(src, { recursive: true, force: true }); } catch {}
  }
  function drivesInfo() {
    const out = [], seen = new Set(), add = (p, label) => { try { const st = fs.statfsSync(p), total = Number(st.blocks) * Number(st.bsize), free = Number(st.bavail) * Number(st.bsize); if (total > 0 && !seen.has(driveOf(p))) { seen.add(driveOf(p)); out.push({ path: p, label, totalBytes: total, freeBytes: free, current: driveOf(p) === driveOf(base) }); } } catch {} };
    if (process.platform === 'win32') 'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('').forEach(L => add(L + ':\\', L + ':'));
    else { add(os.homedir(), 'Home'); try { fs.readdirSync('/mnt').slice(0, 8).forEach(n => add(path.join('/mnt', n), n)); } catch {} }
    return { ok: true, drives: out, base, current: driveOf(base) };
  }
  async function moveServer(a) {
    a = a || {}; const s = find(String(a.id || '')); if (!s) return { ok: false, error: 'That server is gone.' };
    if (['starting', 'running', 'stopping', 'installing'].includes(stateOf(s.id))) return { ok: false, error: 'Stop the server first.' }; if (movingBase) return { ok: false, error: 'SKBox is busy moving files. Try again in a moment.' };
    const src = dirOf(s); if (!fs.existsSync(src)) return { ok: false, error: 'The server folder is missing, so there is nothing to move.' };
    const toBase = placeBase(a.drive); if (toBase && toBase.error) return { ok: false, error: toBase.error };
    const toRoot = toBase ? path.join(toBase, 'servers') : root, folder = s.folder || (slug(s.name) + '-' + s.id.slice(-4)), dst = path.join(toRoot, folder);
    if (path.resolve(dst) === path.resolve(src)) return { ok: false, error: 'It already lives there.' }; if (inside2(src, dst) || inside2(dst, src)) return { ok: false, error: 'Pick a place that is not inside the current folder.' };
    try { if (fs.existsSync(dst) && fs.readdirSync(dst).length) return { ok: false, error: 'There is already a folder with files in it at ' + dst + '.' }; } catch {}
    const keepOld = !!(s.path && !s.own);   // a server that stays where the person had it: copy only, never delete their original
    movingBase = true; const oldBackups = bdir(s.id);
    try {
      const t = await treeStats(src), fr = freeOf(toRoot); if (fr != null && t.bytes * 1.05 > fr) return { ok: false, error: 'Not enough room on ' + driveOf(toRoot) + ': needs ' + gbText(t.bytes) + ', only ' + gbText(fr) + ' free.' };
      fs.mkdirSync(toRoot, { recursive: true }); let done = 0, last = -1; const tick = n => { done += n; const pct = t.bytes ? Math.min(99, Math.round(done / t.bytes * 100)) : 99; if (pct !== last) { last = pct; progress(s.id, 'copy', pct, 'Moving ' + s.name + ' to ' + driveOf(toRoot) + ' \u00B7 ' + gbText(done) + ' of ' + gbText(t.bytes)); } };
      try { await copyTree(src, dst, tick); const g = await treeStats(dst); if (g.files < t.files || g.bytes < t.bytes * 0.999 - 1048576) throw Object.assign(new Error('The copy did not match the original. Nothing was changed.'), { code: 'VERIFY' }); }
      catch (e) { try { fs.rmSync(dst, { recursive: true, force: true }); } catch {} return { ok: false, error: e && e.code === 'VERIFY' ? e.message : friendlyErr(e, toRoot, 'The move did not finish. Nothing was changed') }; }
      update(s.id, x => { if (toBase) { x.path = dst; x.own = true; } else { delete x.path; delete x.own; x.folder = folder; } delete x.imported_inplace; }); sideCache = {}; mirror(read());
      let leftover = false; if (!keepOld) { try { fs.rmSync(src, { recursive: true, force: true }); } catch {} leftover = fs.existsSync(src); }
      const nb = bdir(s.id); if (path.resolve(nb) !== path.resolve(oldBackups) && fs.existsSync(oldBackups)) { try { await copyTree(oldBackups, nb); fs.rmSync(oldBackups, { recursive: true, force: true }); } catch {} }
      progress(s.id, 'done', 100, 'Moved'); emit(s.id); return { ok: true, dir: dst, drive: driveOf(dst), leftover, kept: keepOld ? src : '' };
    } finally { movingBase = false; }
  }
  // saved hosts: everything but the password is stored as plain text; the password only when Windows can encrypt it for this user
  const hostsRead = () => { const a = ctx.store.read('sksRemoteHosts', []); return Array.isArray(a) ? a : []; };
  const cleanCfg = c => { c = c || {}; return { proto: ['ftp', 'ftps', 'sftp'].includes(c.proto) ? c.proto : 'ftp', host: String(c.host || '').slice(0, 200), port: Math.round(+c.port || 0) || undefined, user: String(c.user || '').slice(0, 120), pass: String(c.pass || '').slice(0, 300), dir: String(c.dir || '').slice(0, 400) }; };
  function hostsList() { return { ok: true, hosts: hostsRead().map(h => ({ id: h.id, name: h.name, proto: h.proto, host: h.host, port: h.port, user: h.user, dir: h.dir, hasPass: !!h.pw })), canSavePass: !!(ctx.encrypt && ctx.encrypt('x')) }; }
  function hostSave(a) {
    const c = cleanCfg(a && a.cfg); if (!c.host) return { ok: false, error: 'Type the host address first.' }; const all = hostsRead(); const id = (a && a.id) || ('h_' + Math.random().toString(36).slice(2, 8));
    const old = all.find(x => x.id === id), rec = { id, name: String((a && a.name) || c.host).slice(0, 40), proto: c.proto, host: c.host, port: c.port, user: c.user, dir: c.dir, pw: old ? old.pw : '' };
    if (a && a.remember === false) rec.pw = ''; else if (c.pass && ctx.encrypt) { const e = ctx.encrypt(c.pass); if (e) rec.pw = e; }
    ctx.store.write('sksRemoteHosts', old ? all.map(x => (x.id === id ? rec : x)) : all.concat([rec]).slice(-12)); return Object.assign(hostsList(), { id });
  }
  function hostLoad(id) { const h = hostsRead().find(x => x.id === id); if (!h) return { ok: false, error: 'That saved host is gone.' }; let pass = ''; if (h.pw && ctx.decrypt) { try { pass = ctx.decrypt(h.pw) || ''; } catch {} } return { ok: true, cfg: { proto: h.proto, host: h.host, port: h.port, user: h.user, pass, dir: h.dir }, name: h.name }; }
  function hostForget(id) { ctx.store.write('sksRemoteHosts', hostsRead().filter(x => x.id !== id)); return hostsList(); }
  const remoteJobs = new Map();
  async function remotePrepare(a) {
    a = a || {}; const cfg = cleanCfg(a.cfg), token = crypto.randomBytes(6).toString('hex'), jobId = String(a.job || token).slice(0, 40);
    const toBase = placeBase(a.drive); if (toBase && toBase.error) return { ok: false, error: toBase.error };
    const stageRoot = toBase ? path.join(toBase, 'servers') : root, key = crypto.createHash('sha1').update([cfg.proto, cfg.host, cfg.port || '', cfg.user, a.dir || cfg.dir || ''].join('|')).digest('hex').slice(0, 10), stage = path.join(stageRoot, '_import-host-' + key);
    fs.mkdirSync(stageRoot, { recursive: true }); const tok = {}; remoteJobs.set(jobId, tok);
    const fmt = n => gbText(n), prog = p => send('sks:progress', { id: 'remote', stage: p.stage, pct: p.stage === 'copy' && p.bytes ? Math.min(99, Math.round(p.doneBytes / p.bytes * 100)) : 0, text: p.stage === 'scan' ? p.text : p.text + ' \u00B7 ' + fmt(p.doneBytes || 0) + ' of ' + fmt(p.bytes || 0) + (p.rate > 0 ? ' \u00B7 ' + fmt(p.rate) + '/s' : '') + (p.eta > 3 ? ' \u00B7 about ' + (p.eta > 90 ? Math.round(p.eta / 60) + ' min' : Math.round(p.eta) + ' s') + ' left' : '') });
    let r; try { r = await require('./ftpclient').pull(cfg, a.dir || cfg.dir || '', stage, { lean: a.lean !== false, freeBytes: freeOf(stageRoot), token: tok, onProgress: prog }); } finally { remoteJobs.delete(jobId); }
    if (!r.ok) { if (r.cancelled) { try { fs.rmSync(stage, { recursive: true, force: true }); } catch {} } return { ok: false, cancelled: !!r.cancelled, error: r.error + (r.cancelled ? '' : ' What was downloaded is kept, so trying again carries on.') }; }
    try { noLinks(stage); const info = inspectDir(resolveRoot(stage)); imports.set(token, Object.assign({ info }, { kind: 'zip', dir: info.dir, stage, stageRoot })); return Object.assign({ ok: true, token, kind: 'zip', from: 'host', files: r.files, failed: r.failed, skipped: r.skipped }, publicInfo(info)); }
    catch (e) { return { ok: false, error: String((e && e.message) || e).slice(0, 160) }; }
  }
  const remoteCancel = job => { const t = remoteJobs.get(String(job || '')); if (t && t.cancel) t.cancel(); return { ok: true }; };


  // ---------- live CPU and memory ----------
  // One small sampler per running server. CPU is shown as a share of the whole PC (like Task Manager), memory as what Java really uses.
  const cores = Math.max(1, (os.cpus() || []).length || 1);
  function maxPlayersOf(dir) { try { const m = /^max-players\s*=\s*(\d+)/m.exec(fs.readFileSync(path.join(dir, 'server.properties'), 'utf8')); return m ? +m[1] : 20; } catch { return 20; } }
  function readProc(pid) {   // non-Windows fallback (used by tests and Linux): /proc
    try { const st = fs.readFileSync('/proc/' + pid + '/stat', 'utf8'), f = st.slice(st.lastIndexOf(')') + 2).split(' '); const ticks = (+f[11] || 0) + (+f[12] || 0); const rss = (+fs.readFileSync('/proc/' + pid + '/statm', 'utf8').split(' ')[1] || 0) * 4096; return { cpuSec: ticks / 100, mem: rss }; } catch { return null; }
  }
  function pushSample(id, cpuSec, mem) {
    const R = rt(id), t = now(); const prev = R.sampPrev; R.sampPrev = { t, cpuSec };
    let cpu = R.stats ? R.stats.cpu : 0; if (prev && t > prev.t) cpu = Math.max(0, Math.min(100, (cpuSec - prev.cpuSec) / ((t - prev.t) / 1000) / cores * 100));
    R.stats = { cpu: Math.round(cpu * 10) / 10, mem: Math.round(mem) }; R.hist = (R.hist || []).concat([{ t, cpu: R.stats.cpu, mem: R.stats.mem }]).slice(-120);
    send('sks:stats', { id, cpu: R.stats.cpu, mem: R.stats.mem, ram: (find(id) || {}).ram || 0, players: Array.from(R.players).length, max: R.maxPlayers || 0, hist: R.hist.slice(-1) });
  }
  function startSampler(id, proc) {
    const R = rt(id); stopSampler(id); R.hist = []; R.stats = null; R.sampPrev = null; const pid = proc && proc.pid; if (!pid) return;
    if (ctx.sample) { const tick = async () => { try { const v = await ctx.sample(pid); if (v) pushSample(id, v.cpuSec, v.mem); } catch {} }; R.samp = { timer: setInterval(tick, ctx.sampleMs || 2000) }; if (R.samp.timer.unref) R.samp.timer.unref(); return; }
    if (process.platform === 'win32') {
      const c = '$c=[Globalization.CultureInfo]::InvariantCulture; while($true){ $p=Get-Process -Id ' + (pid | 0) + ' -ErrorAction SilentlyContinue; if(-not $p){break}; [Console]::Out.WriteLine($p.TotalProcessorTime.TotalSeconds.ToString($c) + " " + $p.WorkingSet64); Start-Sleep -Seconds 2 }';
      let q; try { q = cp.spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', c], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return; }
      let buf = ''; q.stdout.on('data', d => { buf += d.toString(); const parts = buf.split(/\r?\n/); buf = parts.pop(); parts.forEach(l => { const m = /^([\d.]+) (\d+)$/.exec(l.trim()); if (m) pushSample(id, +m[1], +m[2]); }); });
      q.on('error', () => {}); R.samp = { proc: q };
    } else { const tick = () => { const v = readProc(pid); if (v) pushSample(id, v.cpuSec, v.mem); }; R.samp = { timer: setInterval(tick, 2000) }; if (R.samp.timer.unref) R.samp.timer.unref(); }
  }
  function stopSampler(id) { const R = rt(id); if (R.samp) { if (R.samp.timer) clearInterval(R.samp.timer); if (R.samp.proc) try { R.samp.proc.kill(); } catch {} R.samp = null; } R.stats = null; }
  const statsOf = id => { const R = rt(id); return { ok: true, running: !!R.proc, stats: R.stats, hist: R.hist || [], players: Array.from(R.players), max: R.maxPlayers || 0, startedAt: R.startedAt || 0 }; };

  // ---------- file manager (inside SKBox: no Windows File Explorer needed) ----------
  const TEXT_EXT = /\.(txt|properties|yml|yaml|json|json5|toml|conf|cfg|ini|log|md|csv|xml|html|js|sh|bat|cmd|mcmeta|lang|secret|env|list|skript|sk)$/i;
  function fsRootDir(key) {
    key = String(key || ''); if (/^s:/.test(key)) { const s = find(key.slice(2)); return s ? dirOf(s) : ''; }
    const map = Object.assign({ servers: root, backups: backupRoot }, ctx.roots || {}); return map[key] || '';
  }
  function fsSafe(key, rel) {   // a path inside the chosen folder only: no .., no links that lead outside
    const base = fsRootDir(key); if (!base) return { err: 'That folder is not available.' }; rel = String(rel || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (rel.split('/').some(x => x === '..')) return { err: 'That path is not allowed.' }; const full = path.resolve(base, rel); const bn = path.resolve(base);
    if (full !== bn && !full.startsWith(bn + path.sep)) return { err: 'That path is not allowed.' };
    try { const rp = fs.realpathSync(fs.existsSync(full) ? full : path.dirname(full)), rb = fs.realpathSync(bn); if (rp !== rb && !rp.startsWith(rb + path.sep)) return { err: 'That path leads outside this folder.' }; } catch {}
    return { base: bn, full, rel: path.relative(bn, full).split(path.sep).join('/') };
  }
  const fsRunning = key => /^s:/.test(String(key)) ? !!rt(String(key).slice(2)).proc : false;
  function fsList(a) {
    const p = fsSafe(a.root, a.path); if (p.err) return { ok: false, error: p.err }; let ents; try { ents = fs.readdirSync(p.full, { withFileTypes: true }); } catch (e) { return { ok: false, error: e.code === 'ENOENT' ? 'That folder is gone.' : 'SKBox could not open that folder.' }; }
    const out = []; for (const e of ents.filter(x => !/^\.skbox/i.test(x.name) && !/\.skbox-tmp$/i.test(x.name)).slice(0, 3000)) { let st; try { st = fs.statSync(path.join(p.full, e.name)); } catch { continue; } const dir = st.isDirectory(); out.push({ name: e.name, dir, size: dir ? 0 : st.size, mtime: Math.round(st.mtimeMs), text: !dir && TEXT_EXT.test(e.name) }); }
    out.sort((x, y) => (y.dir - x.dir) || x.name.localeCompare(y.name, undefined, { numeric: true, sensitivity: 'base' }));
    return { ok: true, path: p.rel, parent: p.rel ? path.posix.dirname(p.rel).replace(/^\.$/, '') : null, list: out, truncated: ents.length > 3000, running: fsRunning(a.root), label: a.root.startsWith('s:') ? (find(a.root.slice(2)) || {}).name || 'Server' : '' };
  }
  function fsRead(a) {
    const p = fsSafe(a.root, a.path); if (p.err) return { ok: false, error: p.err }; let st; try { st = fs.statSync(p.full); } catch { return { ok: false, error: 'That file is gone.' }; }
    if (st.isDirectory()) return { ok: false, error: 'That is a folder.' }; if (st.size > 1024 * 1024) return { ok: false, error: 'That file is too big to edit here (over 1 MB).' };
    const b = fs.readFileSync(p.full); if (b.includes(0)) return { ok: false, error: 'That is not a text file, so it cannot be edited here.' };
    return { ok: true, text: b.toString('utf8'), size: st.size, mtime: Math.round(st.mtimeMs), name: path.basename(p.full), crlf: /\r\n/.test(b.toString('utf8').slice(0, 4000)) };
  }
  function fsWrite(a) {
    const p = fsSafe(a.root, a.path); if (p.err) return { ok: false, error: p.err }; if (p.full === p.base) return { ok: false, error: 'Pick a file.' };
    try { if (a.mtime && fs.existsSync(p.full) && Math.abs(Math.round(fs.statSync(p.full).mtimeMs) - a.mtime) > 1 && !a.force) return { ok: false, changed: true, error: 'This file changed on disk since you opened it (the server may have written to it).' };
      let t = String(a.text == null ? '' : a.text); if (a.crlf) t = t.replace(/\r?\n/g, '\r\n'); const tmp = p.full + '.skbox-tmp'; fs.writeFileSync(tmp, t, 'utf8'); fs.renameSync(tmp, p.full); return { ok: true, mtime: Math.round(fs.statSync(p.full).mtimeMs) }; } catch (e) { return { ok: false, error: 'Could not save: ' + String((e && e.message) || e).slice(0, 100) }; }
  }
  function fsMkdir(a) { const p = fsSafe(a.root, a.path); if (p.err) return { ok: false, error: p.err }; const nm = String(a.name || '').trim(); if (!nm || /[\\/:*?"<>|]/.test(nm) || nm === '.' || nm === '..') return { ok: false, error: 'Use a name without \\ / : * ? " < > |' }; const d = path.join(p.full, nm); if (fs.existsSync(d)) return { ok: false, error: 'That name is already used here.' }; try { fs.mkdirSync(d); return { ok: true }; } catch { return { ok: false, error: 'Could not make that folder.' }; } }
  function fsNew(a) { const p = fsSafe(a.root, a.path); if (p.err) return { ok: false, error: p.err }; const nm = String(a.name || '').trim(); if (!nm || /[\\/:*?"<>|]/.test(nm) || nm === '.' || nm === '..') return { ok: false, error: 'Use a name without \\ / : * ? " < > |' }; const f = path.join(p.full, nm); if (fs.existsSync(f)) return { ok: false, error: 'That name is already used here.' }; try { fs.writeFileSync(f, ''); return { ok: true }; } catch { return { ok: false, error: 'Could not make that file.' }; } }
  function fsRename(a) { const p = fsSafe(a.root, a.path); if (p.err) return { ok: false, error: p.err }; if (p.full === p.base) return { ok: false, error: 'This folder itself cannot be renamed here.' }; const nm = String(a.to || '').trim(); if (!nm || /[\\/:*?"<>|]/.test(nm) || nm === '.' || nm === '..') return { ok: false, error: 'Use a name without \\ / : * ? " < > |' }; const d = path.join(path.dirname(p.full), nm); if (fs.existsSync(d)) return { ok: false, error: 'That name is already used here.' }; try { fs.renameSync(p.full, d); return { ok: true }; } catch (e) { return { ok: false, error: e.code === 'EBUSY' || e.code === 'EPERM' ? 'That is in use right now. Stop the server first.' : 'Could not rename it.' }; } }
  function fsDelete(a) { const p = fsSafe(a.root, a.path); if (p.err) return { ok: false, error: p.err }; if (p.full === p.base) return { ok: false, error: 'The main folder cannot be deleted here.' }; if (!fs.existsSync(p.full)) return { ok: false, error: 'That is already gone.' }; try { fs.rmSync(p.full, { recursive: true, force: false }); return { ok: true }; } catch (e) { return { ok: false, error: e.code === 'EBUSY' || e.code === 'EPERM' ? 'That is in use right now. Stop the server first.' : 'Could not delete it.' }; } }
  function uniqName(dir, name) { if (!fs.existsSync(path.join(dir, name))) return name; const ext = path.extname(name), b = path.basename(name, ext); for (let i = 2; i < 500; i++) { const n = b + ' (' + i + ')' + ext; if (!fs.existsSync(path.join(dir, n))) return n; } return b + '-' + Date.now() + ext; }
  async function fsCopy(a) { const p = fsSafe(a.root, a.path); if (p.err) return { ok: false, error: p.err }; if (p.full === p.base) return { ok: false, error: 'Pick a file or folder inside.' }; if (!fs.existsSync(p.full)) return { ok: false, error: 'That is gone.' }; const ext = path.extname(p.full), bn = path.basename(p.full, ext), to = uniqName(path.dirname(p.full), bn + ' copy' + (fs.statSync(p.full).isDirectory() ? '' : ext)); try { await fs.promises.cp(p.full, path.join(path.dirname(p.full), to), { recursive: true }); return { ok: true, name: to }; } catch { return { ok: false, error: 'Could not copy it.' }; } }
  async function fsMove(a) { const p = fsSafe(a.root, a.path), q = fsSafe(a.root, a.to); if (p.err || q.err) return { ok: false, error: p.err || q.err }; if (p.full === p.base) return { ok: false, error: 'Not allowed.' }; if (q.full === p.full || q.full.startsWith(p.full + path.sep)) return { ok: false, error: 'You cannot move a folder into itself.' }; let dst = q.full; try { if (fs.existsSync(dst) && fs.statSync(dst).isDirectory()) dst = path.join(dst, uniqName(dst, path.basename(p.full))); fs.mkdirSync(path.dirname(dst), { recursive: true }); try { fs.renameSync(p.full, dst); } catch (e) { if (e.code !== 'EXDEV') throw e; await fs.promises.cp(p.full, dst, { recursive: true }); fs.rmSync(p.full, { recursive: true, force: true }); } return { ok: true }; } catch (e) { return { ok: false, error: e.code === 'EBUSY' || e.code === 'EPERM' ? 'That is in use right now. Stop the server first.' : 'Could not move it.' }; } }
  async function fsAdd(a) {   // copy files or folders picked on the PC into the current folder
    const p = fsSafe(a.root, a.path); if (p.err) return { ok: false, error: p.err }; const list = (Array.isArray(a.files) ? a.files : [a.files]).filter(Boolean).map(String).slice(0, 200); if (!list.length) return { ok: false, error: 'Nothing was picked.' }; const added = [];
    try { for (const f of list) { if (!fs.existsSync(f)) continue; const nm = uniqName(p.full, path.basename(f)); await fs.promises.cp(f, path.join(p.full, nm), { recursive: true }); added.push(nm); } } catch (e) { return { ok: false, error: 'Could not copy everything: ' + String((e && e.message) || e).slice(0, 80), added }; }
    return added.length ? { ok: true, added } : { ok: false, error: 'Those files could not be found.' };
  }
  async function fsZip(a) { const p = fsSafe(a.root, a.path); if (p.err) return { ok: false, error: p.err }; if (p.full === p.base) return { ok: false, error: 'Open the folder and pick something inside it.' }; if (!fs.existsSync(p.full)) return { ok: false, error: 'That is gone.' }; const nm = uniqName(path.dirname(p.full), path.basename(p.full).replace(/\.[^.]*$/, '') + '.zip'), out = path.join(path.dirname(p.full), nm);
    try { if (ctx.compress) await ctx.compress([p.full], out); else await ps('Compress-Archive -LiteralPath ' + psq(p.full) + ' -DestinationPath ' + psq(out) + ' -Force'); return { ok: true, name: nm }; } catch (e) { try { fs.unlinkSync(out); } catch {} return { ok: false, error: 'Could not make the zip: ' + String((e && e.message) || e).slice(0, 80) }; } }
  async function fsUnzip(a) { const p = fsSafe(a.root, a.path); if (p.err) return { ok: false, error: p.err }; if (!/\.zip$/i.test(p.full) || !fs.existsSync(p.full)) return { ok: false, error: 'That is not a zip file.' }; const dest = path.join(path.dirname(p.full), uniqName(path.dirname(p.full), path.basename(p.full, '.zip')));
    try { await extractZip(p.full, dest); noLinks(dest); return { ok: true, name: path.basename(dest) }; } catch (e) { try { fs.rmSync(dest, { recursive: true, force: true }); } catch {} return { ok: false, error: 'Could not open that zip: ' + String((e && e.message) || e).slice(0, 80) }; } }
  function fsRoots() { const out = []; read().forEach(s => out.push({ key: 's:' + s.id, name: s.name, sub: 'Server files', server: true })); const map = Object.assign({ servers: root, backups: backupRoot }, ctx.roots || {}); const names = { servers: ['All servers', 'The folder SKBox keeps servers in'], backups: ['Server backups', 'Backups you made in SKServers'], shots: ['Screenshots', 'Pictures\\SKBox'], downloads: ['Downloads', 'Your Downloads folder'], desktop: ['Desktop', 'Files on your Desktop'], documents: ['Documents', 'Your Documents folder'], data: ['SKBox data', 'Settings, covers and logs'] }; Object.keys(map).forEach(k => { if (map[k] && fs.existsSync(map[k])) out.push({ key: k, name: (names[k] || [k])[0], sub: (names[k] || [])[1] || '' }); }); return { ok: true, roots: out }; }

  // ---------- misc ----------
  async function netInfo(a) {
    const s = find(a && a.id); const ips = lanIps(); const out = { ok: true, ips, port: s ? s.port : 25565 };
    if (a && a.publicIp) { try { const d = await json('https://api.ipify.org?format=json'); out.publicIp = d && d.ip; } catch { out.publicIpError = 'Could not look up the public address.'; } }
    return out;
  }
  function open(a) { if (a && a.what === 'root') { try { fs.mkdirSync(root, { recursive: true }); } catch {} if (ctx.openPath) ctx.openPath(root); return { ok: true, path: root }; } const s = find(a && a.id); if (!s) return { ok: false, error: 'That server is gone.' }; const sub = { folder: '', plugins: typeOf(s).dir || '', logs: 'logs', backups: null }[a.what || 'folder']; const p = sub === null ? bdir(s.id) : path.join(dirOf(s), sub); try { fs.mkdirSync(p, { recursive: true }); } catch {} if (ctx.openPath) ctx.openPath(p); return { ok: true, path: p }; }

  async function run(name, a) {
    if (typeof name !== 'string' || !name.startsWith('sks')) return null; a = a || {};
    if (movingBase && !/^(sksBase|sksList|sksStats|sksLog|sksFs(List|Roots|Read))/.test(name)) return { ok: false, error: 'SKBox is moving your servers. Wait until it finishes.' };
    try {
      switch (name) {
        case 'sksList': return list();
        case 'sksTypes': return { ok: true, types: Object.keys(TYPES).map(k => ({ id: k, name: TYPES[k].name, blurb: TYPES[k].blurb, plugins: !!TYPES[k].dir })) };
        case 'sksVersions': { const v = await versions(String(a.type || 'paper')); return { ok: true, versions: v }; }
        case 'sksCreate': return await createServer(a);
        case 'sksStart': return await start(String(a.id || a));
        case 'sksStop': return await stop(String(a.id || a), !!a.force);
        case 'sksRestart': { const id = String(a.id || a); await stop(id); return await start(id); }
        case 'sksCmd': return await command(String(a.id || ''), a.text);
        case 'sksLog': return logOf(String(a.id || a));
        case 'sksProps': return getProps(String(a.id || a));
        case 'sksPropsSet': return putProps(String(a.id || ''), a.props);
        case 'sksPendingClear': return clearPending(String(a.id || a));
        case 'sksSet': return setServer(String(a.id || ''), a);
        case 'sksDelete': return await deleteServer(String(a.id || a));
        case 'sksUpdateSoftware': return await updateSoftware(String(a.id || ''), a.version);
        case 'sksBackup': return await backup(String(a.id || a));
        case 'sksBackups': return listBackups(String(a.id || a));
        case 'sksRestore': return await restore(String(a.id || ''), a.file);
        case 'sksBackupDelete': return deleteBackup(String(a.id || ''), a.file);
        case 'sksPlugins': return installed(String(a.id || a));
        case 'sksPluginSearch': return await searchPlugins(a);
        case 'sksPluginFeatured': return await featured(String(a.id || a));
        case 'sksTemplateExport': return tplExport(String(a.id || ''));
        case 'sksTemplateRead': return tplRead(a.path);
        case 'sksTemplateCreate': return await tplCreate(a);
        case 'sksDoctor': return doctor(String(a.id || a));
        case 'sksDoctorFix': return await doctorFix(a);
        case 'sksAuto': return autoInfo(String(a.id || a));
        case 'sksAutoSet': return autoSet(a);
        case 'sksBackupNow': return await backupNow(String(a.id || ''), { keep: a.keep });
        case 'sksSafeUpdate': return await safeUpdate(String(a.id || ''));
        case 'sksEvents': return { ok: true, seq: evSeq, list: events.filter(e => e.seq > (+a.since || 0)).slice(-100) };
        case 'sksDrives': return drivesInfo();
        case 'sksMoveServer': return await moveServer(a);
        case 'sksRemoteBrowse': return await require('./ftpclient').browse(cleanCfg(a && a.cfg), a && a.dir ? String(a.dir) : '');
        case 'sksRemotePrepare': return await remotePrepare(a);
        case 'sksRemoteCancel': return remoteCancel(a && a.job);
        case 'sksRemoteHosts': return hostsList();
        case 'sksRemoteSave': return hostSave(a);
        case 'sksRemoteLoad': return hostLoad(String((a && a.id) || ''));
        case 'sksRemoteForget': return hostForget(String((a && a.id) || ''));
        case 'sksBaseInfo': return await baseInfo();
        case 'sksBaseMove': return await baseMove(a);
        case 'sksStats': return statsOf(String((a && a.id) || a));
        case 'sksFsRoots': return fsRoots();
        case 'sksFsList': return fsList(a || {});
        case 'sksFsRead': return fsRead(a || {});
        case 'sksFsWrite': return fsWrite(a || {});
        case 'sksFsMkdir': return fsMkdir(a || {});
        case 'sksFsNew': return fsNew(a || {});
        case 'sksFsRename': return fsRename(a || {});
        case 'sksFsDelete': return fsDelete(a || {});
        case 'sksFsCopy': return await fsCopy(a || {});
        case 'sksFsMove': return await fsMove(a || {});
        case 'sksFsAdd': return await fsAdd(a || {});
        case 'sksFsZip': return await fsZip(a || {});
        case 'sksFsUnzip': return await fsUnzip(a || {});
        case 'sksPluginInstall': return await installPlugin(a);
        case 'sksPluginPack': return await installPack(a);
        case 'sksPluginRemove': return removePlugin(String(a.id || ''), a.file);
        case 'sksPluginToggle': return togglePlugin(String(a.id || ''), a.file);
        case 'sksPluginUpdates': return await checkUpdates(String(a.id || a));
        case 'sksPluginUpdateAll': return await updateAll(String(a.id || a));
        case 'sksNet': return await netInfo(a);
        case 'sksOpen': return open(a);
        case 'sksJava': { const m = javaFor(String(a.version || '1.21')); const j = await findJava(m); return { ok: true, need: m, have: !!j, own: !!(j && j.own) }; }
        case 'sksDuplicate': return await duplicate(String(a.id || a));
        case 'sksRecover': return { ok: true, restored: recover() };
        case 'sksRelocate': return relocate(String(a.id || ''), a.path);
        case 'sksImportPrepare': return await importPrepare(a);
        case 'sksImportCommit': return await importCommit(a);
        case 'sksImportCancel': return importCancel(String(a.token || ''));
        case 'sksWorldImport': return await worldImport(a);
        case 'sksExport': return await exportServer(String(a.id || a));
        case 'sksIcon': return await setIcon(String(a.id || ''), a.clear ? null : a.file);
        case 'sksPlayers': return playersData(String(a.id || a));
        case 'sksCopy': if (ctx.copy) ctx.copy(String(a.text || '').slice(0, a.long ? 40000 : 300)); return { ok: true };
        case 'sksPortFree': return { ok: true, free: await portFree(+a.port || 0) };
      }
    } catch (e) { return { ok: false, error: String((e && e.message) || e).slice(0, 200) }; }
    return null;
  }
  return { run, anyRunning, stopAll, autoStart, _: { recover, tick, inspectDir, inspectJar, importPrepare, start, stop, createServer, installPlugin, installPack, searchPlugins, featured, versions, resolveJar, list, find, rt, backup, listBackups, restore, getProps, putProps, checkUpdates, updateAll, installed, removePlugin, togglePlugin, updateSoftware, command, logOf, findJava, netInfo } };
}
module.exports = { create, TYPES, javaFor, parseJavaMajor, parseProps, setProps, cmpVer, propsToObj, PROP_DEFAULTS, FEATURED, PACKS };
