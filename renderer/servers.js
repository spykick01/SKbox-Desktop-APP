// SKServers screens: your Minecraft servers, creating one, running it, plugins and mods, settings, backups.
(function () {
  'use strict';
  const K = window.K, { sk, S, el, esc, nav, toast, hints, focus, ensureFocus, openLayer, closeLayer, confirm, menu, osk } = K, U = K.ui, row = U.row, toggle = U.toggle, cyc = U.cyc;
  const X = (n, a) => sk.extras.do(n, a), say = r => toast((r && r.error) || 'That did not work');
  const live = {};
  // focus helpers: a pane that rebuilds itself must never pull the cursor out of the menu. It only puts focus back if you were already inside it.
  const paneIdx = pane => { const c = K.current && K.current(); return c && pane.contains(c) ? Array.from(pane.querySelectorAll('[data-nav]')).indexOf(c) : -1; };
  const paneRestore = (pane, idx) => { if (idx == null || idx < 0) return; const l = pane.querySelectorAll('[data-nav]'); if (l.length) focus(l[Math.min(idx, l.length - 1)]); };
  const STATE = { stopped: ['Stopped', 'off'], starting: ['Starting\u2026', 'warn'], running: ['Running', 'on'], stopping: ['Stopping\u2026', 'warn'], installing: ['Working\u2026', 'warn'], crashed: ['Crashed', 'bad'] };
  const gb = mb => (Math.round(mb / 102.4) / 10) + ' GB';
  const fmtSize = b => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
  const fmtN = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : String(n || 0);
  const fmtUp = t => { if (!t) return ''; const m = Math.floor((Date.now() - t) / 60000); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
  const stOf = s => STATE[s.state] || STATE.stopped;
  K.sksOnState = null; K.sksOnLog = null; K.sksOnProg = null; K.playitOnState = null; K.playit = null; K.sksHist = K.sksHist || [];
  sk.on('playit:state', p => { K.playit = p; if (K.playitOnState) K.playitOnState(p); });
  const hideOn = () => S.settings.hideAddresses !== false, DOTS = '\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022';
  // hides IP addresses and tunnel addresses in text (used for the console while "Hide addresses" is on)
  const maskText = t => String(t).replace(/\b\d{1,3}(?:\.\d{1,3}){3}(?::\d{2,5})?\b/g, '\u2022\u2022\u2022.\u2022\u2022\u2022.\u2022\u2022\u2022.\u2022\u2022\u2022').replace(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:playit\.gg|joinmc\.link|ply\.gg)(?::\d{2,5})?\b/gi, '\u2022\u2022\u2022\u2022\u2022\u2022.playit.gg');
  K.sksMask = maskText;
  sk.on('sks:state', s => { if (!s || !s.id) return; if (s.removed) delete live[s.id]; else live[s.id] = s; if (K.sksOnState) K.sksOnState(s); });
  sk.on('sks:log', m => { if (K.sksOnLog) K.sksOnLog(m); });
  const statHist = {};   // id -> recent { cpu, mem } samples for the dashboard charts (kept while you look at other screens)
  sk.on('sks:stats', m => { if (!m || !m.id) return; const a = statHist[m.id] = (statHist[m.id] || []).concat([{ cpu: m.cpu, mem: m.mem }]).slice(-90); statHist[m.id + ':last'] = m; if (K.sksOnStats) K.sksOnStats(m); });
  sk.on('sks:progress', m => { if (K.sksOnProg) K.sksOnProg(m); });

  // A box with a title, a line of text and a bar. Returns { set(text, pct), close() }.
  function progressLayer(title) {
    const L = el('div', 'layer'), b = el('div', 'box', '<h3>' + esc(title) + '</h3><p class="ptext">Starting\u2026</p><div class="pbar"><i style="width:0%"></i></div>'); L.appendChild(b); openLayer(L, () => {});
    const set = (t, p) => { if (!L.isConnected) return; if (t) b.querySelector('.ptext').textContent = t; if (p != null) b.querySelector('.pbar i').style.width = Math.max(2, Math.min(100, p)) + '%'; };
    return { set, close: () => { if (L.isConnected) closeLayer(L); } };
  }

  // ---------- where a server lives (any drive) ----------
  const gbT2 = b => b >= 1073741824 ? (b / 1073741824).toFixed(b >= 107374182400 ? 0 : 1) + ' GB' : Math.max(1, Math.round(b / 1048576)) + ' MB';
  const driveLine = d => d.label + '  \u00B7  ' + gbT2(d.freeBytes) + ' free of ' + gbT2(d.totalBytes) + (d.current ? '  \u00B7  where servers normally go' : '');
  // asks which drive; calls back with { path, label } (path '' = the normal place)
  async function pickDrive(chosen, done) {
    const r = await X('sksDrives'); if (!r || !r.ok) return say(r);
    const cur = r.drives.find(d => d.current), curTxt = 'The normal place' + (r.current ? ' (' + r.current + ')' : ''), curFree = cur ? '  \u00B7  ' + gbT2(cur.freeBytes) + ' free' : '';
    const items = [{ label: curTxt + curFree + (!chosen ? '  \u2713' : ''), fn: () => done({ path: '', label: curTxt }) }];
    r.drives.forEach(d => { if (d.current) return; items.push({ label: driveLine(d) + (chosen === d.path ? '  \u2713' : ''), fn: () => done({ path: d.path, label: d.label + ' \u00B7 ' + gbT2(d.freeBytes) + ' free' }) }); });
    items.push({ label: 'Type a drive or folder\u2026', fn: () => osk({ title: 'Drive or folder, like D:\\', value: '', submitLabel: 'Use it', onDone: v => { v = (v || '').trim(); if (v) done({ path: v, label: v }); } }) });
    items.push({ label: 'Cancel', fn: () => {} }); menu('Where should it live?', items);
  }
  // a progress box that B can cancel
  function cancelProgress(title, onCancel) {
    const L = el('div', 'layer'), b = el('div', 'box', '<h3>' + esc(title) + '</h3><p class="ptext">Starting\u2026</p><div class="pbar"><i style="width:0%"></i></div><p class="sub">Press B to cancel. What is already downloaded is kept if you stop early.</p>'); L.appendChild(b); openLayer(L, () => onCancel());
    const set = (t, p) => { if (!L.isConnected) return; if (t) b.querySelector('.ptext').textContent = t; if (p != null) b.querySelector('.pbar i').style.width = Math.max(2, Math.min(100, p)) + '%'; };
    return { set, close: () => { if (L.isConnected) closeLayer(L); } };
  }
  const withProgress = async (title, id, fn) => { const pl = progressLayer(title); K.sksOnProg = m => { if (!m || (id && m.id !== id)) return; pl.set(m.text, m.pct); }; try { return await fn(pl); } finally { K.sksOnProg = null; pl.close(); } };
  const card = s => {
    const st = s.missing ? ['Folder missing', 'bad'] : stOf(s), on = s.state === 'running', hue = [...String(s.name)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 360, 11), last = statHist[s.id + ':last'];
    const av = s.icon ? '<img class="sicon" src="' + esc(K.fileUrl(s.icon)) + '" alt="">' : '<div class="sicon sletter" style="background:linear-gradient(145deg,hsl(' + hue + ',55%,42%),hsl(' + ((hue + 40) % 360) + ',60%,22%))">' + esc(String(s.name).slice(0, 1).toUpperCase()) + '</div>';
    const stats = on ? '<div class="sc-stats"><span>\u{1F465} ' + s.players.length + (s.maxPlayers ? '/' + s.maxPlayers : '') + '</span>' + (last && last.id === s.id ? '<span>CPU ' + Math.round(last.cpu) + '%</span><span>' + (last.mem >= 1073741824 ? (last.mem / 1073741824).toFixed(1) + ' GB' : Math.round(last.mem / 1048576) + ' MB') + '</span>' : '<span>' + fmtUp(s.startedAt) + '</span>') + '</div>' : '<div class="sc-stats dim"><span>' + gb(s.ram) + ' memory</span></div>';
    return av + '<div class="sc-top"><span class="sdot s-' + st[1] + '"></span><em>' + st[0] + '</em></div><b>' + esc(s.name) + '</b><small>' + esc(s.typeName + ' ' + s.version + (s.drive ? ' \u00B7 ' + s.drive : '')) + '</small>' + stats;
  };

  // ---------- list ----------
  K.screens.servers = async function (root) {
    hints([['A', 'Open'], ['Y', 'Quick actions'], ['B', 'Back']]); S.backFn = () => K.go('library');
    root.innerHTML = '<div class="page"><h1>SKServers</h1><div class="sub">Make and run Minecraft servers on this PC, with a plugin and mod store. Pick Paper for plugins, Fabric for mods.</div><div class="ssum"></div><div class="sstore"></div><div class="sgrid"></div></div>';
    const grid = root.querySelector('.sgrid'), sum = root.querySelector('.ssum'), stBox = root.querySelector('.sstore'); let first = null;
    // ----- where servers are stored (move them to another drive) -----
    const gbT = b => b >= 1073741824 ? (b / 1073741824).toFixed(1) + ' GB' : Math.max(1, Math.round(b / 1048576)) + ' MB';
    const finalPath = p => { p = String(p || '').replace(/[\\/]+$/, ''); return !p || /skbox/i.test(p.split(/[\\/]/).pop()) ? p : p + '\\SKBox'; };
    const storeRefresh = async () => {
      const r = await X('sksBaseInfo'); if (!stBox.isConnected || !r || !r.ok) return;
      stBox.innerHTML = ''; const b = nav(el('button', 'btn sstorebtn', '\u{1F4BE} Storage: ' + esc(r.base) + ' \u00B7 ' + gbT(r.usedBytes) + ' used' + (r.freeBytes != null ? ' \u00B7 ' + gbT(r.freeBytes) + ' free on ' + esc(r.drive) : '')));
      if (!r.exists) b.classList.add('warn'); b.onclick = () => storageMenu(r); stBox.appendChild(b);
      if (!r.exists) stBox.appendChild(el('div', 'sub', 'That folder cannot be reached right now (is the drive plugged in?). Your servers will show as missing until it is back.'));
    };
    const doMove = async (to, move, r) => {
      if (r.running) return toast('Stop all your servers first');
      const res = await withProgress('Moving your servers', 'base', () => X('sksBaseMove', { to, move })); if (!res || !res.ok) { say(res); return storeRefresh(); }
      toast(res.moved ? 'Moved to ' + res.base + (res.leftover ? ' \u00B7 some old files could not be removed from the old folder' : '') : 'New servers will go to ' + res.base); await load(); storeRefresh();
    };
    const chooseDest = (to, r) => {
      const fp = finalPath(to), need = r.usedBytes, has = !!(r.servers || need);
      menu('Use ' + fp + '?', [
        { label: has ? 'Move my servers there (' + gbT(need) + ')' : 'Use this folder', fn: () => doMove(to, has, r) },
        ...(has ? [{ label: 'Only use it for new servers', fn: () => doMove(to, false, r) }] : []),
        { label: 'Cancel', fn: () => {} }]);
    };
    const storageMenu = r => {
      const items = [{ label: 'Choose a folder or drive\u2026', fn: async () => { const f = await sk.pickFile('folder'); if (f) chooseDest(f, r); } },
        { label: 'Type a path, like D:\\', fn: () => osk({ title: 'Folder or drive, like D:\\', value: '', submitLabel: 'Next', onDone: v => { v = (v || '').trim().replace(/^"|"$/g, ''); if (v) chooseDest(v, r); }, onCancel: () => {} }) }];
      if (!r.isDefault) items.push({ label: 'Go back to the default (' + r.def + ')', fn: () => doMove(r.def, !!(r.servers || r.usedBytes), r) });
      items.push({ label: 'Copy the folder path', fn: () => { X('sksCopy', { text: r.base }); toast('Copied ' + r.base); } }, { label: 'Close', fn: () => {} }); menu('Where SKBox keeps servers', items);
    };
    const draw = (list, ips, totalMB) => {
      if (!grid.isConnected) return; const keep = K.current() && K.current().dataset.sid; grid.innerHTML = ''; let focusEl = null;
      const runN = list.filter(x => x.state === 'running').length, plN = list.reduce((a, x) => a + (x.state === 'running' ? x.players.length : 0), 0); sum.innerHTML = list.length ? '<span><b>' + list.length + '</b> server' + (list.length === 1 ? '' : 's') + '</span><span><b>' + runN + '</b> running</span><span><b>' + plN + '</b> player' + (plN === 1 ? '' : 's') + ' online</span>' : '';
      list = list.slice().sort((x, y) => (y.state === 'running') - (x.state === 'running') || (y.state === 'starting') - (x.state === 'starting'));
      list.forEach(s => { const c = nav(el('button', 'scard', card(s))); c.dataset.sid = s.id; c.onclick = () => { S.settings.lastServer = s.id; U.saveSettings(); K.go('server', { id: s.id }); };
        c._onopts = () => { const run = ['starting', 'running'].includes(s.state), id = s.id; menu(s.name, [{ label: run ? 'Stop' : 'Start', fn: async () => { const r = await X(run ? 'sksStop' : 'sksStart', { id }); if (r && r.ok === false) say(r); } }, ...(s.state === 'running' ? [{ label: 'Open the console', fn: () => K.go('server', { id, cat: 'console' }) }] : []), { label: 'Back up the world', fn: async () => { if (run) return toast('Stop the server first'); toast('Backing up\u2026'); const r = await X('sksBackup', { id }); toast(r.ok ? 'Backup saved' : (r.error || 'That did not work')); } }, { label: 'Open its folder', fn: () => X('sksOpen', { id, what: 'folder' }) }, { label: 'Back', fn: () => {} }]); }; grid.appendChild(c); if (s.id === keep) focusEl = c; });
      const n = nav(el('button', 'scard new', '<b>+</b><small>New server</small>')); n.onclick = () => createFlow(totalMB || 8192); grid.appendChild(n);
      const imp = nav(el('button', 'scard new', '<b>\u2B07</b><small>Import a server</small>')); imp.onclick = () => importFlow(totalMB || 8192); grid.appendChild(imp);
      const tpl = nav(el('button', 'scard new', '<b>\u{1F4C4}</b><small>From a template file</small>')); tpl.onclick = async () => {
        const f = await sk.pickFile('json'); if (!f) return; const r = await X('sksTemplateRead', { path: f }); if (!r || !r.ok) return say(r); const t = r.tpl;
        confirm('Make "' + t.name + '"?', t.type + ' ' + t.version + ' \u00B7 ' + gb(t.ram) + ' \u00B7 ' + t.plugins.length + ' plugin' + (t.plugins.length === 1 ? '' : 's') + ' \u00B7 ' + Object.keys(t.props).length + ' settings.\n\nBy creating it you accept the Minecraft EULA (https://aka.ms/MinecraftEULA).', 'Accept and create', async () => {
          const x = await withProgress('Making ' + t.name, 'tpl', () => X('sksTemplateCreate', { path: f, eula: true })); if (!x || !x.ok) return say(x);
          toast('Created ' + x.server.name + (x.notes && x.notes.length ? ' \u00B7 ' + x.notes.length + ' note' + (x.notes.length === 1 ? '' : 's') : '')); K.go('server', { id: x.id }); }); }; grid.appendChild(tpl);
      if (!list.length) root.querySelector('.sub').textContent = 'No servers yet. Press New server: pick the software and version, accept the Minecraft EULA, and SKBox downloads everything, even Java if you do not have it.';
      if (!first) { const lastC = S.settings.lastServer && grid.querySelector('[data-sid="' + S.settings.lastServer + '"]'); first = focusEl || lastC || (list[0] ? grid.firstChild : n); ensureFocus(root, first); } else if (focusEl) focus(focusEl);
    };
    let last = { list: [], totalMB: 8192 }; if (!K.sksRecovered) { K.sksRecovered = true; X('sksRecover').then(r => { if (r && r.restored) { toast('Brought back ' + r.restored + ' server' + (r.restored === 1 ? '' : 's') + ' SKBox had lost track of'); } }); }
    const load = async () => { storeRefresh(); const r = await X('sksList'); if (!r || !r.ok) return; r.list.forEach(s => { live[s.id] = s; }); last = r; draw(r.list, r.ips, r.totalMB); };
    let statT = 0; K.sksOnStats = () => { if (!grid.isConnected || Date.now() - statT < 4000) return; statT = Date.now(); draw(Object.values(live), null, last.totalMB); };
    K.sksOnState = () => { if (grid.isConnected) { draw(Object.values(live), null, last.totalMB); } }; await load();
  };

  // ---------- create ----------
  async function createFlow(totalMB) {
    const types = [['paper', 'Paper'], ['fabric', 'Fabric'], ['purpur', 'Purpur'], ['vanilla', 'Vanilla']], blurbs = { paper: 'Fast and plugin-ready. The best choice for most servers.', fabric: 'Light and fast, for mods instead of plugins.', purpur: 'Paper with extra gameplay options.', vanilla: 'The plain Mojang server. No plugins or mods.' };
    const rams = [1, 2, 3, 4, 6, 8, 12, 16].filter(g => g * 1024 <= totalMB * 0.75), ramDef = rams.includes(4) && totalMB >= 15000 ? 4 : (rams.includes(2) ? 2 : rams[0] || 1);
    const f = { name: 'My Server', type: 'paper', version: '', ram: ramDef, port: 25565, gamemode: 'survival', difficulty: 'easy', eula: false, drive: '', driveLabel: 'The normal place' }; let vers = [], loading = true;
    const L = el('div', 'layer'), b = el('div', 'box wide', '<h3>New server</h3>'), body = el('div'); b.appendChild(body); L.appendChild(b);
    const loadVers = async () => { loading = true; f.version = ''; draw(); const r = await X('sksVersions', { type: f.type }); loading = false; vers = (r && r.versions) || []; f.version = vers[0] || ''; if (!r || !r.ok) toast((r && r.error) || 'Could not load versions. Check your internet.'); draw(); };
    function draw() {
      if (!L.isConnected) return; const keep = K.current() && K.current().dataset.k; body.innerHTML = '';
      const add = (k, e) => { e.dataset.k = k; body.appendChild(e); return e; };
      add('name', row('Name', 'What you call it here', esc(f.name), () => osk({ title: 'Server name', value: f.name, submitLabel: 'Done', onDone: v => { f.name = (v || '').trim().slice(0, 40) || f.name; draw(); } })));
      add('type', cyc('Software', blurbs[f.type], types, () => f.type, v => { f.type = v; loadVers(); }));
      add('ver', row('Minecraft version', loading ? 'Loading\u2026' : (vers.length ? 'Newest is ' + vers[0] : 'Could not load the list'), esc(f.version || '\u2014'), () => { if (!vers.length) return; menu('Minecraft version', vers.slice(0, 40).map((v, i) => ({ label: v + (i === 0 ? ' (newest)' : ''), fn: () => { f.version = v; draw(); } }))); }));
      add('ram', cyc('Memory', 'About 1 GB per 5 players. This PC has ' + gb(totalMB) + '.', rams.map(g => [g, g + ' GB']), () => f.ram, v => { f.ram = v; }));
      add('port', row('Port', 'Players join on this. Change it if you run more than one server.', esc(f.port), () => osk({ title: 'Port (1024 to 65535)', value: String(f.port), submitLabel: 'Done', onDone: v => { const n = parseInt(v, 10); if (n >= 1024 && n <= 65535) f.port = n; else toast('Use a number from 1024 to 65535'); draw(); } })));
      add('drive', row('Where to keep it', 'The world, plugins and backups go here. Pick another drive if this one is filling up.', esc(f.driveLabel), () => pickDrive(f.drive, d => { f.drive = d.path; f.driveLabel = d.label; draw(); })));
      add('gm', cyc('Game mode', '', [['survival', 'Survival'], ['creative', 'Creative'], ['adventure', 'Adventure']], () => f.gamemode, v => { f.gamemode = v; }));
      add('df', cyc('Difficulty', '', [['peaceful', 'Peaceful'], ['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']], () => f.difficulty, v => { f.difficulty = v; }));
      add('eula', toggle('I accept the Minecraft EULA', 'Required by Mojang to run a server: aka.ms/MinecraftEULA', f.eula, v => { f.eula = v; }));
      const br = el('div', 'btnrow'), go = nav(el('button', 'btn p', 'Create server')), cancel = nav(el('button', 'btn', 'Cancel')); go.dataset.k = 'go'; cancel.dataset.k = 'cancel';
      cancel.onclick = () => closeLayer(L);
      go.onclick = async () => {
        if (!f.eula) return toast('Accept the Minecraft EULA first'); if (!f.version) return toast('Pick a Minecraft version');
        const r = await withProgress('Creating ' + f.name, null, () => X('sksCreate', { name: f.name, type: f.type, version: f.version, ram: f.ram * 1024, port: f.port, gamemode: f.gamemode, difficulty: f.difficulty, eula: true, drive: f.drive }));
        if (!r || !r.ok) { say(r); return; } closeLayer(L); toast(r.warn || (f.name + ' is ready. Press Start.')); K.go('server', { id: r.id });
      };
      br.append(go, cancel); body.appendChild(br); const k = body.querySelector('[data-k="' + keep + '"]'); ensureFocus(L, k || body.querySelector('[data-k="name"]'));
    }
    openLayer(L, () => closeLayer(L)); draw(); loadVers();
  }

  // ---------- import a server you already have ----------
  async function importFlow(totalMB) {
    menu('Import a server', [{ label: 'From a folder on this PC', fn: () => go2('folder') }, { label: 'From a .zip file', fn: () => go2('zip') }, { label: 'Type or paste a path\u2026', fn: () => go2('path') }, { label: 'From a host (FTP or SFTP)\u2026', fn: () => hostFlow(totalMB) }, { label: 'Back', fn: () => {} }]);
    async function go2(kind) {
      let picked;
      if (kind === 'path') picked = await new Promise(res => osk({ title: 'Full path to the server folder or .zip', value: '', submitLabel: 'Look', onDone: v => res((v || '').trim().replace(/^"|"$/g, '')), onCancel: () => res('') }));
      else picked = await sk.pickFile(kind);
      if (!picked) return;
      const pl = progressLayer('Looking at your server\u2026'); let info; try { info = await X('sksImportPrepare', { path: picked }); } catch (e) { info = { ok: false, error: 'Import failed: ' + String((e && e.message) || e).slice(0, 120) }; } finally { pl.close(); }
      if (!info || !info.ok) return say(info); try { review(info, totalMB); } catch (e) { toast('Could not show the import screen: ' + String((e && e.message) || e).slice(0, 100)); }
    }
  }

  // ---------- import straight from a hosting panel (FTP, secure FTP or SFTP) ----------
  async function hostFlow(totalMB) {
    const h = { proto: 'sftp', host: '', port: '', user: '', pass: '', dir: '', lean: true, remember: true, id: '', name: '', drive: '', driveLabel: 'The normal place' };
    const saved = await X('sksRemoteHosts'); let hosts = (saved && saved.hosts) || []; const canSave = !!(saved && saved.canSavePass);
    const L = el('div', 'layer'), b = el('div', 'box wide'), body = el('div'); b.appendChild(body); L.appendChild(b);
    const defPort = () => (h.proto === 'sftp' ? 22 : 21), dots = t => (t ? '\u2022'.repeat(Math.min(12, t.length)) : 'Not set');
    function draw() {
      if (!L.isConnected) return; const keep = K.current() && K.current().dataset.k; body.innerHTML = '<h3>Import from a host</h3><p class="sub">Type the FTP or SFTP details from your server host (usually on the panel\u2019s Settings or FTP page). SKBox downloads the whole server and sets it up. Most Minecraft panels use SFTP.</p>';
      const add = (k, e) => { e.dataset.k = k; body.appendChild(e); return e; };
      if (hosts.length) add('saved', row('Saved hosts', hosts.length + ' saved', '\u2192', () => menu('Saved hosts', hosts.map(x => ({ label: x.name + '  \u00B7  ' + x.host, fn: async () => { const r = await X('sksRemoteLoad', { id: x.id }); if (!r || !r.ok) return say(r); Object.assign(h, { proto: r.cfg.proto, host: r.cfg.host, port: r.cfg.port ? String(r.cfg.port) : '', user: r.cfg.user, pass: r.cfg.pass || '', dir: r.cfg.dir || '', id: x.id, name: x.name }); if (!r.cfg.pass) toast('Type the password again, it was not saved.'); draw(); } })).concat([{ label: 'Forget a saved host\u2026', fn: () => menu('Forget which host?', hosts.map(x => ({ label: x.name, fn: async () => { const r = await X('sksRemoteForget', { id: x.id }); hosts = (r && r.hosts) || []; if (h.id === x.id) h.id = ''; draw(); } })).concat([{ label: 'Back', fn: () => {} }])) }, { label: 'Back', fn: () => {} }]))));
      add('proto', cyc('Type', h.proto === 'sftp' ? 'SFTP (secure, what most panels use)' : h.proto === 'ftps' ? 'FTP with encryption' : 'Plain FTP', [['sftp', 'SFTP'], ['ftp', 'FTP'], ['ftps', 'FTPS']], () => h.proto, v => { h.proto = v; draw(); }));
      add('host', row('Host', 'The address, like mc.myhost.com', esc(h.host || 'Not set'), () => osk({ title: 'Host address', value: h.host, submitLabel: 'Done', onDone: v => { const t = (v || '').trim(), m = t.match(/^([a-z][a-z0-9+.-]*):\/\//i); let host = t.replace(/^[a-z][a-z0-9+.-]*:\/\//i, ''), user = '', dir = '', port = '';
        const sl = host.indexOf('/'); if (sl >= 0) { dir = host.slice(sl); host = host.slice(0, sl); if (dir === '/') dir = ''; } const at = host.lastIndexOf('@'); if (at >= 0) { user = host.slice(0, at); host = host.slice(at + 1); }
        const pm = host.match(/^(.+):(\d{1,5})$/); if (pm) { host = pm[1]; port = pm[2]; } if (m) { const sc = m[1].toLowerCase(); h.proto = sc === 'sftp' || sc === 'ssh' ? 'sftp' : sc === 'ftps' ? 'ftps' : sc === 'ftp' ? 'ftp' : h.proto; }
        h.host = host; if (port) h.port = port; if (user && !h.user) h.user = user; if (dir && !h.dir) h.dir = dir; draw(); } })));
      add('port', row('Port', 'Leave it alone unless your host says otherwise (the usual one is ' + defPort() + ')', esc(h.port || String(defPort())), () => osk({ title: 'Port', value: h.port || String(defPort()), submitLabel: 'Done', onDone: v => { const n = parseInt(v, 10); h.port = n > 0 && n < 65536 ? String(n) : ''; draw(); } })));
      add('user', row('User name', 'From the host\u2019s FTP or SFTP page', esc(h.user || 'Not set'), () => osk({ title: 'User name', value: h.user, submitLabel: 'Done', onDone: v => { h.user = (v || '').trim(); draw(); } })));
      add('pass', row('Password', 'Typed on the screen keyboard. It is only sent to your host.', dots(h.pass), () => osk({ title: 'Password', secret: true, value: '', submitLabel: 'Done', onDone: v => { if (v != null) h.pass = v; draw(); } })));
      add('dir', row('Folder on the host', h.dir ? 'SKBox opens here first' : 'You pick it on the next step', esc(h.dir || 'Pick next'), () => osk({ title: 'Folder on the host, like /server (or empty)', value: h.dir, submitLabel: 'Done', onDone: v => { h.dir = (v || '').trim(); draw(); } })));
      add('drive', row('Where to keep it', 'The drive the server will be downloaded to', esc(h.driveLabel), () => pickDrive(h.drive, d => { h.drive = d.path; h.driveLabel = d.label; draw(); })));
      add('lean', toggle('Skip logs and caches', 'Faster and smaller. The server makes them again. Turn it off to copy every single file.', h.lean, v => { h.lean = v; }));
      add('rem', toggle('Remember this host', canSave ? 'Saves the details, and the password encrypted for your Windows account' : 'Saves the details but not the password (Windows cannot encrypt it here)', h.remember, v => { h.remember = v; }));
      const br = el('div', 'btnrow'), go = nav(el('button', 'btn p', 'Connect and pick the folder')), cancel = nav(el('button', 'btn', 'Cancel')); go.dataset.k = 'go'; cancel.dataset.k = 'cancel'; cancel.onclick = () => closeLayer(L);
      go.onclick = () => connectNow(); br.append(go, cancel); body.appendChild(br); const k = body.querySelector('[data-k="' + keep + '"]'); ensureFocus(L, k || body.querySelector('[data-k="host"]') || go);
    }
    const cfgOf = () => ({ proto: h.proto, host: h.host, port: h.port ? +h.port : undefined, user: h.user, pass: h.pass, dir: h.dir });
    async function connectNow() {
      if (!h.host.trim()) return toast('Type the host address first'); if (!h.user.trim() && h.proto === 'sftp') return toast('Type the user name first');
      const stop = K.busy ? K.busy('Connecting to ' + h.host + '\u2026') : () => {}; let r; try { r = await X('sksRemoteBrowse', { cfg: cfgOf(), dir: h.dir }); } finally { stop(); }
      if (!r || !r.ok) return say(r); if (h.remember) { const sv = await X('sksRemoteSave', { cfg: cfgOf(), name: h.name || h.host, id: h.id || undefined, remember: canSave }); if (sv && sv.ok) { hosts = sv.hosts || hosts; h.id = sv.id; } }
      toast('Connected'); folders(r);
    }
    // browse the host's folders with the controller: A opens a folder, the first row downloads the current one
    function folders(r) {
      const items = [{ label: '\u2713 Use this folder' + (r.looksLikeServer ? ' (it looks like a Minecraft server)' : '') + '  \u2014  ' + r.path, fn: () => download(r.path) }];
      if (r.path && r.path !== '/') items.push({ label: '\u2B06 Up one folder', fn: async () => { const up = r.path.replace(/\/+$/, '').replace(/\/[^/]*$/, '') || '/'; const x = await X('sksRemoteBrowse', { cfg: cfgOf(), dir: up }); if (!x || !x.ok) return say(x); folders(x); } });
      r.items.filter(x => x.dir).forEach(x => items.push({ label: '\u{1F4C1} ' + x.name, fn: async () => { const to = (r.path === '/' ? '' : r.path.replace(/\/+$/, '')) + '/' + x.name; const y = await X('sksRemoteBrowse', { cfg: cfgOf(), dir: to }); if (!y || !y.ok) return say(y); folders(y); } }));
      const nf = r.items.filter(x => !x.dir).length; if (!r.items.some(x => x.dir) && nf) items.push({ label: nf + ' file' + (nf === 1 ? '' : 's') + ' in this folder', fn: () => folders(r) });
      items.push({ label: 'Cancel', fn: () => {} }); menu('Pick the server folder', items);
    }
    async function download(dir) {
      const job = 'j' + Date.now().toString(36), pl = cancelProgress('Downloading from ' + h.host, () => X('sksRemoteCancel', { job }));
      K.sksOnProg = m => { if (m && m.id === 'remote') pl.set(m.text, m.pct); }; let r;
      try { r = await X('sksRemotePrepare', { cfg: cfgOf(), dir, drive: h.drive, job, lean: h.lean }); } catch (e) { r = { ok: false, error: 'The download failed: ' + String((e && e.message) || e).slice(0, 100) }; } finally { K.sksOnProg = null; pl.close(); }
      if (!r || !r.ok) { if (r && r.cancelled) return toast('Download cancelled'); return say(r); }
      closeLayer(L); if (r.failed && r.failed.length) toast(r.failed.length + ' file' + (r.failed.length === 1 ? '' : 's') + ' could not be downloaded. The server may still work.');
      r.drive = h.drive; r.driveLabel = h.driveLabel; try { review(r, totalMB); } catch (e) { toast('Could not show the import screen: ' + String((e && e.message) || e).slice(0, 100)); }
    }
    openLayer(L, () => closeLayer(L)); draw();
  }
  function review(info, totalMB) {
    const rams = [1, 2, 3, 4, 6, 8, 12, 16].filter(g => g * 1024 <= totalMB * 0.75), f = { name: info.name, type: info.type, version: info.version, ram: Math.max(1, Math.round((info.ram || 2048) / 1024)), port: info.port || 25565, mode: info.kind === 'zip' ? 'move' : 'copy', eula: !!info.eula, drive: info.drive || '', driveLabel: info.driveLabel || 'The normal place' };
    if (!rams.includes(f.ram)) rams.push(f.ram), rams.sort((a, b) => a - b);
    const L = el('div', 'layer'), b = el('div', 'box wide'), body = el('div'); b.appendChild(body); L.appendChild(b); const typeName = { paper: 'Paper', purpur: 'Purpur', fabric: 'Fabric', vanilla: 'Vanilla', custom: 'Other (run as it is)' };
    const mb = n => n > 1073741824 ? (n / 1073741824).toFixed(1) + ' GB' : Math.max(1, Math.round(n / 1048576)) + ' MB';
    function draw() {
      if (!L.isConnected) return; const keep = K.current() && K.current().dataset.k; body.innerHTML = '<h3>Import ' + esc(info.name) + '</h3>'; const add = (k, e) => { e.dataset.k = k; body.appendChild(e); return e; };
      const facts = ['Found: ' + (typeName[info.type] || info.type) + (info.version ? ' ' + info.version : ''), info.hasWorld ? 'a world' : 'no world yet', info.plugins.length ? info.plugins.length + (info.plugDir === 'mods' ? ' mods' : ' plugins') : '', mb(info.sizeBytes)].filter(Boolean).join(' \u00B7 '); body.appendChild(el('p', 'sub', esc(facts)));
      (info.problems || []).forEach(t => body.appendChild(el('div', 'salert', esc(t)))); (info.warnings || []).forEach(t => body.appendChild(el('p', 'sub', esc(t))));
      add('name', row('Name', 'What you call it here', esc(f.name), () => osk({ title: 'Server name', value: f.name, submitLabel: 'Done', onDone: v => { f.name = (v || '').trim().slice(0, 40) || f.name; draw(); } })));
      add('type', row('Software', 'Change it if SKBox guessed wrong', esc(typeName[f.type] || f.type), () => menu('Software', Object.keys(typeName).map(k => ({ label: typeName[k] + (k === f.type ? '  \u2713' : ''), fn: () => { f.type = k; draw(); } })))));
      add('ver', row('Minecraft version', info.needsVersion && !f.version ? 'SKBox could not tell. Pick or type it.' : 'The version this server runs', esc(f.version || 'Choose\u2026'), async () => { const r = f.type !== 'custom' ? await X('sksVersions', { type: f.type }) : null; const vs = (r && r.versions) || []; menu('Minecraft version', vs.slice(0, 30).map(v => ({ label: v, fn: () => { f.version = v; draw(); } })).concat([{ label: 'Type it in\u2026', fn: () => osk({ title: 'Minecraft version, like 1.20.4', value: f.version, submitLabel: 'Done', onDone: v => { f.version = (v || '').trim(); draw(); } }) }, { label: 'Back', fn: () => {} }])); }));
      add('ram', cyc('Memory', 'About 1 GB per 5 players. This PC has ' + gb(totalMB) + '.', rams.map(g => [g, g + ' GB']), () => f.ram, v => { f.ram = v; }));
      add('port', row('Port', 'It must differ from your other servers', esc(f.port), () => osk({ title: 'Port (1024 to 65535)', value: String(f.port), submitLabel: 'Done', onDone: v => { const n = parseInt(v, 10); if (n >= 1024 && n <= 65535) f.port = n; else toast('Use a number from 1024 to 65535'); draw(); } })));
      if (info.kind === 'folder') add('mode', cyc('How', 'Copying keeps your original folder safe', [['copy', 'Copy into SKBox'], ['inplace', 'Use it where it is']], () => f.mode, v => { f.mode = v; }));
      else body.appendChild(el('p', 'sub', info.from === 'host' ? 'The files from your host are moved into SKBox.' : 'The files from the zip are moved into SKBox.'));
      if (!(info.kind === 'folder' && f.mode === 'inplace')) add('drive', row('Where to keep it', info.from === 'host' && info.driveLabel ? 'Already downloaded there. Pick another drive to move it.' : 'Pick the drive this server will live on', esc(f.driveLabel), () => pickDrive(f.drive, d => { f.drive = d.path; f.driveLabel = d.label; draw(); })));
      if (!info.eula) add('eula', toggle('I accept the Minecraft EULA', 'Required by Mojang to run a server: aka.ms/MinecraftEULA', f.eula, v => { f.eula = v; }));
      const br = el('div', 'btnrow'), go = nav(el('button', 'btn p', 'Import')), cancel = nav(el('button', 'btn', 'Cancel')); go.dataset.k = 'go'; cancel.dataset.k = 'cancel'; if (info.problems.length) go.disabled = true;
      cancel.onclick = () => { X('sksImportCancel', { token: info.token }); closeLayer(L); };
      go.onclick = async () => { if (!info.eula && !f.eula) return toast('Accept the Minecraft EULA first'); if (!f.version) return toast('Choose the Minecraft version first'); const r = await withProgress('Importing ' + f.name, null, () => X('sksImportCommit', { token: info.token, name: f.name, type: f.type, version: f.version, ram: f.ram * 1024, port: f.port, mode: f.mode, drive: f.drive, eula: !!(info.eula || f.eula) })); if (!r || !r.ok) return say(r); closeLayer(L); toast(r.warn || (f.name + ' is imported. Press Start.')); K.go('server', { id: r.id }); };
      br.append(go, cancel); body.appendChild(br); const k = body.querySelector('[data-k="' + keep + '"]'); ensureFocus(L, k || body.querySelector('[data-k="name"]') || go);
    }
    openLayer(L, () => { X('sksImportCancel', { token: info.token }); closeLayer(L); }); draw();
  }

  // ---------- one server ----------
  K.screens.server = async function (root, d) {
    const id = d.id; let s = live[id]; if (!s) { const r = await X('sksList'); (r.list || []).forEach(x => { live[x.id] = x; }); s = live[id]; } if (!s) return K.go('servers');
    hints([['A', 'Select'], ['B', 'Back']]);
    root.innerHTML = '<div class="page"><h1></h1></div>'; const page = root.querySelector('.page'), h1 = page.querySelector('h1');
    const split = el('div', 'split'), menuE = el('div', 'menu'), pane = el('div', 'pane'); split.append(menuE, pane); page.appendChild(split);
    const head = () => { s = live[id] || s; const st = stOf(s); h1.innerHTML = esc(s.name) + ' <span class="schip s-' + st[1] + '">' + st[0] + (s.state === 'running' ? ' \u00B7 ' + s.players.length + ' online' : '') + '</span>'; }; head();
    const cats = [['dashboard', '\u{1F4CA}', 'Dashboard'], ['console', '\u2328', 'Console'], ['players', '\u{1F465}', 'Players'], ['files', '\u{1F4C1}', 'Files'], ['plugins', '\u{1F9E9}', s.canPlugins ? (s.pluginDir === 'mods' ? 'Mods' : 'Plugins') : 'Plugins'], ['rules', '\u2699', 'Game settings'], ['backups', '\u{1F4BE}', 'Backups'], ['auto', '\u23F1', 'Automation'], ['doctor', '\u{1FA7A}', 'Doctor'], ['overview', '\u{1F310}', 'Connect & update'], ['options', '\u{1F6E0}', 'Server options']];
    let sel = d.cat || 'dashboard', refs = {}, drawT = 0; const items = {}; let firstEl = null;
    const busyNow = () => ['starting', 'running', 'stopping', 'installing'].includes((live[id] || s).state);
    cats.forEach(([cid, ic, name]) => { const m = nav(el('button', 'mi', '<span>' + ic + '</span>' + name)); items[cid] = m; if (cid === sel) { m.classList.add('sel'); firstEl = m; }
      m._onfocus = () => { if (document.body.classList.contains('mouse') && pane.firstChild) return; if (sel !== cid || !pane.firstChild) { sel = cid; Object.values(items).forEach(x => x.classList.remove('sel')); m.classList.add('sel'); clearTimeout(drawT); drawT = setTimeout(() => { if (pane.isConnected && sel === cid) panel(cid); }, pane.firstChild ? 110 : 0); } };   // draw once the cursor rests, so moving down the menu is smooth
      m.onclick = () => { clearTimeout(drawT); if (!pane.firstChild || pane.dataset.cat !== cid) { sel = cid; Object.values(items).forEach(x => x.classList.remove('sel')); m.classList.add('sel'); panel(cid); } const f = pane.querySelector('[data-nav]'); if (f) focus(f); }; menuE.appendChild(m); });
    S.backFn = () => { const c = K.current && K.current(); if (c && pane.contains(c) && pane._filesBack && pane._filesBack()) return; if (c && pane.contains(c) && items[sel]) { focus(items[sel]); } else K.go('servers'); };   // B inside a page goes back to the menu first
    const bk = nav(el('button', 'mi', '<span>\u2190</span>All servers')); bk.onclick = () => K.go('servers'); menuE.appendChild(bk);

    K.sksOnState = m => { if (m.id !== id || !pane.isConnected) return; if (m.removed) return K.go('servers'); head(); if (refs.refresh) refs.refresh(); };
    K.sksOnLog = m => { if (m.id !== id || !refs.log || !refs.log.isConnected) return; addLog(m.lines); };
    const lineKind = l => /ERROR|Exception|FAILED|Can't keep up|WARN/.test(l) ? 'problems' : /joined the game|left the game|lost connection|logged in|<[^>]{1,32}>|\[Server\]|was slain|was shot|fell from|drowned|burned|died|\[SKServers\]|^>/.test(l) ? 'chat' : 'other';
    const lineShown = l => { const f = K.sksFilter || 'all'; return f === 'all' || (f === 'chat' && ['chat', 'problems'].includes(lineKind(l))) || (f === 'problems' && lineKind(l) === 'problems'); };
    const paintLine = l => { const d2 = el('div', /ERROR|Exception|FAILED/.test(l) ? 'le' : /WARN/.test(l) ? 'lw' : l.startsWith('>') ? 'lc' : ''); d2.textContent = hideOn() ? maskText(l) : l; return d2; };
    const addLog = lines => { const lg = refs.log; refs.raw = (refs.raw || []).concat(lines).slice(-600); const stick = lg.scrollTop + lg.clientHeight >= lg.scrollHeight - 30; lines.forEach(l => { if (lineShown(l)) lg.appendChild(paintLine(l)); }); while (lg.childElementCount > 500) lg.firstChild.remove(); if (stick) lg.scrollTop = lg.scrollHeight; };
    const repaintLog = () => { const lg = refs.log; if (!lg) return; lg.innerHTML = ''; (refs.raw || []).filter(lineShown).forEach(l => lg.appendChild(paintLine(l))); if (!lg.childElementCount) lg.appendChild(el('div', 'lc', 'Nothing to show with this filter.')); lg.scrollTop = lg.scrollHeight; };
    const start = async () => { const r = await X('sksStart', { id }); if (!r || !r.ok) say(r); }, stop = async () => { await X('sksStop', { id }); };

    function panel(cid) {
      const keepIdx = paneIdx(pane); refs = {}; K.sksOnProg = null; K.sksOnStats = null; pane._filesBack = null; pane.innerHTML = ''; pane.dataset.cat = cid; const h = t => pane.appendChild(el('h2', '', t)), sub = t => pane.appendChild(el('div', 'sub', t)), add = e => { pane.appendChild(e); return e; };
      if (cid === 'dashboard') {
        const c0 = () => live[id] || s;
        const hero = add(el('div', 'dhero2')); const hl = el('div', 'dh-l'), hr = el('div', 'dh-r'); hero.append(hl, hr);
        const nameE = el('div', 'dh-name'), chip = el('span', 'schip'), addrBtn = nav(el('button', 'dh-addr')), sub2 = el('div', 'dh-sub'); hl.append(nameE, sub2, addrBtn);
        const bStart = nav(el('button', 'btn p', 'Start')), bRe = nav(el('button', 'btn', 'Restart')), bStop = nav(el('button', 'btn danger', 'Stop')); hr.append(bStart, bRe, bStop);
        const withPlayers = (title, label, fn) => { const n = (c0().players || []).length; if (n) confirm(title, n + ' player' + (n === 1 ? ' is' : 's are') + ' online right now. They will be kicked.', label, fn); else fn(); };
        bStart.onclick = () => { const st = c0().state; if (st === 'stopped' || st === 'crashed') start(); }; bStop.onclick = () => { const st = c0().state; if (st === 'running' || st === 'starting') withPlayers('Stop the server?', 'Stop', () => stop()); };
                bRe.onclick = () => withPlayers('Restart the server?', 'Restart', async () => { toast('Restarting\u2026'); const r = await X('sksRestart', { id }); if (r && !r.ok) say(r); });
        const err = add(el('div', 'salert')); const cards = add(el('div', 'dcards'));
        const mkCard = (k, lab) => { const d2 = el('div', 'dcard'); d2.innerHTML = '<small>' + lab + '</small><b></b><i></i>'; cards.appendChild(d2); refs[k] = d2; return d2; };
        mkCard('cPl', 'Players'); mkCard('cCpu', 'CPU'); mkCard('cMem', 'Memory'); mkCard('cTps', 'TPS'); mkCard('cUp', 'Uptime');
        const charts = add(el('div', 'dcharts')); const mkChart = (k, title) => { const d2 = el('div', 'dchart'); d2.innerHTML = '<div class="dct">' + title + '<em></em></div><div class="dcb"></div>'; charts.appendChild(d2); refs[k] = d2; return d2; };
        mkChart('chCpu', 'CPU LOAD'); mkChart('chMem', 'MEMORY USAGE');
        const spark = (vals, max, unit, col) => { const W = 300, H = 90, n = 60, v = vals.slice(-n); const pts = v.map((x, i) => [(i / (n - 1)) * W + (n - v.length) / (n - 1) * W, H - Math.min(1, x / max) * (H - 6) - 3]);
          const line = pts.map(p2 => p2[0].toFixed(1) + ',' + p2[1].toFixed(1)).join(' '); const area = pts.length ? 'M' + pts[0][0].toFixed(1) + ',' + H + ' L' + line.replace(/ /g, ' L') + ' L' + pts[pts.length - 1][0].toFixed(1) + ',' + H + ' Z' : '';
          return '<svg viewBox="0 0 ' + W + ' ' + (H + 14) + '" preserveAspectRatio="none"><defs><linearGradient id="g' + col.slice(1) + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + col + '" stop-opacity=".45"/><stop offset="1" stop-color="' + col + '" stop-opacity="0"/></linearGradient></defs>' +
            [0, .5, 1].map(f => '<line x1="0" x2="' + W + '" y1="' + (3 + (1 - f) * (H - 6)) + '" y2="' + (3 + (1 - f) * (H - 6)) + '" class="gl"/>').join('') + (area ? '<path d="' + area + '" fill="url(#g' + col.slice(1) + ')"/><polyline points="' + line + '" fill="none" stroke="' + col + '" stroke-width="2" vector-effect="non-scaling-stroke"/>' : '') + '</svg><div class="dax"><span>' + unit(max) + '</span><span>' + unit(max / 2) + '</span><span>0</span></div>'; };
        const fmtG = b => b >= 1073741824 ? (b / 1073741824).toFixed(1) + ' GB' : Math.round(b / 1048576) + ' MB';
        const consoleBox = add(el('div', 'dcon')); const lg = el('div', 'slog dlog'); refs.log = lg; consoleBox.appendChild(lg);
        const cbar = el('div', 'btnrow'); const cmdB = nav(el('button', 'btn p', '\u276F Type a command\u2026')), saveB = nav(el('button', 'btn', 'Save world')), copyB = nav(el('button', 'btn', 'Copy log')), allB = nav(el('button', 'btn', 'Open full console')); cbar.append(cmdB, saveB, copyB, allB);
        saveB.onclick = async () => { if (c0().state !== 'running') return toast('The server is not running'); const r = await X('sksCmd', { id, text: 'save-all' }); if (r && r.ok === false) say(r); else toast('Saving the world\u2026'); };
        copyB.onclick = async () => { const r = await X('sksLog', { id }); if (r && r.ok && r.lines.length) { X('sksCopy', { text: r.lines.slice(-150).join('\n'), long: true }); toast('Copied the last ' + Math.min(150, r.lines.length) + ' lines'); } else toast('Nothing to copy yet'); }; consoleBox.appendChild(cbar);
        cmdB.onclick = () => osk({ title: 'Server command (no slash)', value: '', submitLabel: 'Send', onDone: async v => { v = (v || '').trim(); if (!v) return; const r = await X('sksCmd', { id, text: v }); if (!r || !r.ok) say(r); }, onCancel: () => {} });
        allB.onclick = () => { const m = items.console; if (m) { sel = 'console'; Object.values(items).forEach(x => x.classList.remove('sel')); m.classList.add('sel'); panel('console'); const f = pane.querySelector('[data-nav]'); if (f) focus(f); } };
        X('sksLog', { id }).then(r => { if (lg.isConnected && r.ok) { lg.innerHTML = ''; refs.raw = []; addLog(r.lines.length ? r.lines.slice(-80) : ['Nothing yet. Press Start.']); lg.scrollTop = lg.scrollHeight; } });
        const plBox = add(el('div', 'dplayers'));
        refs.refresh = () => {
          const c = c0(), st = stOf(c), on = c.state === 'running', mx = c.maxPlayers || 0, last = statHist[id + ':last'];
          nameE.innerHTML = esc(c.name) + ' '; chip.className = 'schip s-' + st[1]; chip.textContent = st[0]; nameE.appendChild(chip);
          sub2.textContent = c.typeName + ' ' + c.version + ' \u00B7 port ' + c.port + (on ? ' \u00B7 up ' + fmtUp(c.startedAt) : '');
          const ip = refs.ip; addrBtn.style.display = ip ? '' : 'none'; if (ip) addrBtn.innerHTML = '<span>Join address</span><b>' + esc(hideOn() ? DOTS : ip) + '</b>';
          bStart.style.display = (c.state === 'stopped' || c.state === 'crashed') ? '' : 'none'; bStop.style.display = (c.state === 'running' || c.state === 'starting') ? '' : 'none'; bRe.style.display = on ? '' : 'none';
          err.textContent = c.error || ''; err.style.display = c.error ? '' : 'none';
          const set = (d2, v, sm, pct) => { d2.querySelector('b').textContent = v; d2.querySelector('i').style.width = Math.max(0, Math.min(100, pct || 0)) + '%'; d2.dataset.sm = sm || ''; };
          set(refs.cPl, on ? c.players.length + (mx ? ' / ' + mx : '') : '\u2014', '', on && mx ? c.players.length / mx * 100 : 0);
          const cpu = on && c.stats ? c.stats.cpu : null, mem = on && c.stats ? c.stats.mem : null;
          set(refs.cCpu, cpu == null ? '\u2014' : cpu.toFixed(cpu < 10 ? 1 : 0) + '%', '', cpu || 0); set(refs.cMem, mem == null ? '\u2014' : fmtG(mem) + ' / ' + fmtG(c.ram * 1048576), '', mem ? mem / (c.ram * 1048576) * 100 : 0); set(refs.cUp, on ? fmtUp(c.startedAt) || 'just now' : '\u2014', '', 0);
          { const tp = on ? c.tps : null; set(refs.cTps, tp == null ? '\u2014' : tp.toFixed(1), '', tp == null ? 0 : tp / 20 * 100); refs.cTps.style.display = (c.type === 'paper' || c.type === 'purpur') ? '' : 'none'; refs.cTps.classList.toggle('lagging', tp != null && tp < 17); }
          const h = on ? (statHist[id] || []) : []; refs.chCpu.querySelector('.dcb').innerHTML = spark(h.map(x => x.cpu), Math.max(10, Math.ceil(Math.max(0, ...h.map(x => x.cpu)) / 10) * 10 || 10), v => Math.round(v) + '%', '#2dd4bf'); refs.chCpu.querySelector('em').textContent = cpu == null ? '' : '  ' + cpu.toFixed(1) + '%';
          const mxm = c.ram * 1048576; refs.chMem.querySelector('.dcb').innerHTML = spark(h.map(x => x.mem), mxm, fmtG, '#818cf8'); refs.chMem.querySelector('em').textContent = mem == null ? '' : '  ' + fmtG(mem);
          plBox.innerHTML = '<h3>Online now' + (on ? ' \u00B7 ' + c.players.length : '') + '</h3>'; if (!on || !c.players.length) plBox.appendChild(el('div', 'sub', on ? 'Nobody online yet.' : 'The server is not running.'));
          else { const g = el('div', 'dpl'); c.players.forEach(n => { const hue = [...n].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 360, 7); const d2 = el('div', 'dp'); d2.innerHTML = '<i style="background:hsl(' + hue + ',55%,45%)">' + esc(n.slice(0, 1).toUpperCase()) + '</i><span>' + esc(n) + '</span>'; g.appendChild(d2); }); plBox.appendChild(g); }
        };
        K.sksOnStats = m => { if (m.id === id && pane.isConnected && pane.dataset.cat === 'dashboard' && refs.refresh) refs.refresh(); };
        addrBtn.onclick = async () => { if (!refs.ip) return; X('sksCopy', { text: refs.ip }); toast(hideOn() ? 'Copied the address' : 'Copied ' + refs.ip); };
        X('sksNet', { id }).then(n => { const t = ((K.playit || {}).tunnels || {})[id]; refs.ip = (t && t.address) || ((n.ips || [])[0] ? n.ips[0] + ':' + n.port : ''); if (refs.refresh) refs.refresh(); });
        X('sksStats', { id }).then(r => { if (r && r.ok && r.hist && r.hist.length && !(statHist[id] || []).length) { statHist[id] = r.hist.map(x => ({ cpu: x.cpu, mem: x.mem })); if (refs.refresh && pane.isConnected) refs.refresh(); } });
        refs.refresh(); paneRestore(pane, keepIdx); if (!K.current() || !pane.contains(K.current())) { /* keep focus in the menu */ }
      } else if (cid === 'files') {
        const host = add(el('div')); K.files.mount(host, { root: 's:' + id, title: (live[id] || s).name }); pane._filesBack = () => host._filesBack && host._filesBack();
      } else if (cid === 'overview') {
        h('Connect & update'); if ((live[id] || s).missing) { const mb2 = add(el('div', 'salert', 'SKBox cannot find this server\u2019s folder:<br>' + esc(hideOn() ? '\u2022\u2022\u2022\u2022' : (live[id] || s).path || (live[id] || s).folder) + '<br>If you moved it, point SKBox at the new place.')); const lb = nav(el('button', 'btn p', 'Locate folder')); lb.onclick = async () => { const f = await sk.pickFile('folder'); if (!f) return; const r = await X('sksRelocate', { id, path: f }); if (!r || !r.ok) say(r); else { toast('Found it'); K.go('server', { id, cat: 'overview' }); } }; add(el('div', 'btnrow')).appendChild(lb); }
        const err = add(el('div', 'salert')), info = add(el('div', 'sub')), br = add(el('div', 'btnrow')), main = nav(el('button', 'btn p', 'Start')), again = nav(el('button', 'btn', 'Restart'));
        main.onclick = () => { const st = (live[id] || s).state; if (st === 'stopped' || st === 'crashed') start(); else if (st === 'running' || st === 'starting') stop(); }; again.onclick = async () => { toast('Restarting\u2026'); const r = await X('sksRestart', { id }); if (r && !r.ok) say(r); }; br.append(main, again);
        const players = add(el('div', 'sub')); const addr = add(el('div')), net = add(el('div'));
        refs.refresh = () => { const c = live[id] || s, st = stOf(c); err.textContent = c.error || ''; err.style.display = c.error ? '' : 'none'; main.textContent = c.state === 'running' || c.state === 'starting' ? 'Stop server' : (c.state === 'stopping' || c.state === 'installing' ? st[0] : 'Start server'); main.disabled = ['stopping', 'installing'].includes(c.state); again.style.display = c.state === 'running' ? '' : 'none';
          info.textContent = c.typeName + ' ' + c.version + ' \u00B7 ' + gb(c.ram) + ' \u00B7 port ' + c.port + (c.state === 'running' ? ' \u00B7 up ' + fmtUp(c.startedAt) : ''); players.textContent = c.state === 'running' ? (c.players.length ? 'Online now: ' + c.players.join(', ') : 'Nobody online yet.') : ''; };
        refs.refresh();
        const playitBox = addr.parentNode.insertBefore(el('div'), addr); let reveal = false; const shown = t => (hideOn() && !reveal) ? DOTS : t;
        const copyAddr = (text, what) => { X('sksCopy', { text }); toast(hideOn() && !reveal ? 'Copied the ' + what : 'Copied ' + text); };
        const drawPlayit = () => {
          if (!playitBox.isConnected) return; const ps = K.playit, sv = live[id] || s; playitBox.innerHTML = ''; const R = (t, sb, right, fn) => playitBox.appendChild(row(t, sb, right, fn));
          if (!ps) { R('Play from anywhere (playit.gg)', 'Checking\u2026', '', null); return; }
          if (!ps.supported) { R('Play from anywhere (playit.gg)', 'Works on Windows.', '', null); return; }
          const enable = async () => { toast('Setting up playit.gg\u2026'); const r = await X('playitEnable', { id }); K.playit = r; if (r.needsClaim) claimLayer(); else if (r.ok === false) toast(r.error); drawPlayit(); };
          if (!sv.playit) { R('Let friends join from anywhere', 'No router setup. Uses playit.gg and a free account. Friends get one address to paste into Minecraft.', 'Turn on', enable); return; }
          const t = (ps.tunnels || {})[id] || {};
          if (!ps.claimed) { if (ps.phase === 'claim') R('Waiting for you on playit.gg', 'Open the link on this PC or scan the code with your phone, then approve SKBox.', 'Open', () => claimLayer()); else R('Link SKBox to playit.gg', ps.error || 'A one-time step that takes about a minute.', 'Continue', enable); R('Turn off', 'Go back to local play only', '', async () => { K.playit = await X('playitDisable', { id }); drawPlayit(); }); return; }
          if (t.state === 'working') { R('Getting your address\u2026', 'This takes a few seconds.', '', null); return; }
          if (t.address) {
            R('Friends outside your home join with', 'Tap to copy, then Minecraft > Multiplayer > Add Server. No port forwarding.', esc(shown(t.address)), () => copyAddr(t.address, 'address'));
            const live2 = sv.state === 'running' ? (ps.agent === 'running' ? 'Connected' : ps.agent === 'error' ? 'Problem: ' + (ps.agentError || 'the tunnel program stopped') : 'Connecting\u2026') : 'The tunnel opens when the server starts.'; R('Tunnel', live2, '', null);
            if (t.error) R('Last check failed', t.error, 'Try again', async () => { K.playit = await X('playitRetry', { id }); drawPlayit(); });
          } else R('Could not get an address', t.error || ps.error || 'Something went wrong.', 'Try again', async () => { K.playit = await X('playitRetry', { id }); if (K.playit.needsClaim || K.playit.phase === 'claim') claimLayer(); drawPlayit(); });
          R('Turn off playit.gg for this server', 'Your address stays reserved on playit.gg if you turn it on again.', '', async () => { K.playit = await X('playitDisable', { id }); drawPlayit(); });
        };
        function claimLayer() {
          const L = el('div', 'layer'), b = el('div', 'box wide'), body = el('div'); b.appendChild(body); L.appendChild(b);
          const draw = () => { const ps = K.playit || {}; body.innerHTML = '<h3>Link SKBox to playit.gg</h3>'; if (ps.claimed) { closeLayer(L); toast('Linked. Getting your address\u2026'); return; }
            if (!ps.claimUrl) { body.appendChild(el('p', '', ps.error ? esc(ps.error) : 'Getting your link\u2026')); } else {
              body.appendChild(el('p', '', '1. Open the link below on this PC, or scan the code with your phone.<br>2. Sign in or make a free playit.gg account.<br>3. Press the button to approve SKBox. This page continues by itself.'));
              try { const q = qrcode(0, 'M'); q.addData(ps.claimUrl); q.make(); const im = el('div', 'qrbox'); im.innerHTML = '<img alt="QR code" src="' + q.createDataURL(5, 2) + '"><div class="sub">' + esc(ps.claimUrl) + '</div>'; body.appendChild(im); } catch (_) {} }
            const br = el('div', 'btnrow'); const mk = (t, fn, cls) => { const x = nav(el('button', 'btn' + (cls ? ' ' + cls : ''), t)); x.onclick = fn; br.appendChild(x); return x; };
            if (ps.claimUrl) { mk('Open playit.gg', () => X('playitOpenClaim'), 'p'); mk('Copy link', () => { X('sksCopy', { text: ps.claimUrl }); toast('Link copied'); }); }
            mk('Cancel', async () => { await X('playitCancelClaim'); closeLayer(L); K.playit = await X('playitStatus'); drawPlayit(); }); body.appendChild(br); ensureFocus(L, br.firstChild); };
          const prev = K.playitOnState; K.playitOnState = p => { if (prev) prev(p); if (L.isConnected) draw(); };
          openLayer(L, () => { closeLayer(L); }); draw();
        }
        K.playitOnState = p => { K.playit = p; drawPlayit(); }; X('playitStatus').then(p => { K.playit = p; drawPlayit(); });
        const addrHead = addr.appendChild(row('Addresses', hideOn() ? 'Hidden so nobody sees your IP on stream. Tap to show them for now.' : 'Shown. Turn on "Hide addresses" in Server options to hide them.', hideOn() ? 'Show' : '', () => { if (hideOn()) { reveal = !reveal; K.go('server', { id, cat: 'overview', reveal }); } }));
        if (d.reveal) { reveal = true; addrHead.querySelector('.r') && (addrHead.querySelector('.r').textContent = 'Hide'); }
        X('sksNet', { id }).then(n => { if (!addr.isConnected) return; (n.ips || []).forEach(ip => addr.appendChild(row('Friends on your Wi-Fi join with', 'Tap to copy. Minecraft > Multiplayer > Add Server', esc(shown(ip + ':' + n.port)), () => copyAddr(ip + ':' + n.port, 'address'))));
          addr.appendChild(row('On this PC, join with', 'Tap to copy', 'localhost' + (n.port === 25565 ? '' : ':' + n.port), () => { X('sksCopy', { text: 'localhost' + (n.port === 25565 ? '' : ':' + n.port) }); toast('Copied'); }));
          net.appendChild(row('Without playit.gg: your public address', 'Friends need port ' + n.port + ' (TCP) forwarded on your router. Press to look up and copy it.', '\u2192', async () => { const r = await X('sksNet', { id, publicIp: true }); if (r.publicIp) { X('sksCopy', { text: r.publicIp + ':' + r.port }); toast(hideOn() && !reveal ? 'Public address copied' : 'Public address copied: ' + r.publicIp + ':' + r.port); } else toast(r.publicIpError || 'Could not look it up'); }));
          net.appendChild(row('Windows firewall', 'The first start shows a Windows window asking about Java. Allow private networks.', '', null)); });
        add(el('div', '', '<div style="height:.8rem"></div>'));
        add(row('Update server software', 'Download the newest build for ' + s.version + ', or move to a newer Minecraft version. Make a backup first.', '\u2192', async () => {
          if (busyNow()) return toast('Stop the server first'); const r = await X('sksVersions', { type: s.type }); const vs = ((r && r.versions) || []).filter(v => { const a = v.split('.').map(Number), b2 = s.version.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((a[i] || 0) !== (b2[i] || 0)) return (a[i] || 0) > (b2[i] || 0); } return true; });
          menu('Update to', vs.slice(0, 30).map(v => ({ label: v === s.version ? v + ' (latest build)' : v, fn: () => confirm('Update to ' + v + '?', v === s.version ? 'Downloads the newest build of the same version.' : 'Newer Minecraft versions change the world. Make a backup first (Backups tab). Plugins may need updating too.', 'Update', async () => { const x = await withProgress('Updating', id, () => X('sksUpdateSoftware', { id, version: v })); if (!x || !x.ok) say(x); else { toast('Updated to ' + v); K.go('server', { id, cat: 'overview' }); } }) })).concat([{ label: 'Back', fn: () => {} }]));
        }));
        add(row('Open the server folder', 'Worlds, logs and settings files', '\u{1F4C2}', () => X('sksOpen', { id, what: 'folder' })));
        paneRestore(pane, keepIdx);
      } else if (cid === 'console') {
        h('Console'); sub('What the server prints. Type a command (without the slash) or use Quick commands.'); const lg = add(el('div', 'slog')); refs.log = lg; X('sksLog', { id }).then(r => { if (lg.isConnected && r.ok) { lg.innerHTML = ''; refs.raw = []; addLog(r.lines.length ? r.lines : ['Nothing yet. Start the server.']); lg.scrollTop = lg.scrollHeight; } });
        const send = async t => { const r = await X('sksCmd', { id, text: t }); if (!r || !r.ok) say(r); else { K.sksHist = [t].concat(K.sksHist.filter(x => x !== t)).slice(0, 8); } };
        add(cyc('Show', 'Filter what the console shows', [['all', 'Everything'], ['chat', 'Players & chat'], ['problems', 'Problems only']], () => K.sksFilter || 'all', v => { K.sksFilter = v; repaintLog(); }));
        add(row('Type a command', 'For example: say hello, op Steve, whitelist add Alex', '\u2328', () => osk({ title: 'Console command', value: '', canSend: true, submitLabel: 'Send', onDone: (v, snd) => { if (v && v.trim()) send(v); } })));
        const ask = (title, cmd) => osk({ title, value: '', submitLabel: 'Send', onDone: v => { if (v && v.trim()) send(cmd + ' ' + v.trim()); } });
        add(row('Quick commands', 'Recent commands, save, op, whitelist, time, weather and more', '\u26A1', () => menu('Quick commands', K.sksHist.slice(0, 5).map(c => ({ label: '\u21BB ' + c.slice(0, 40), fn: () => send(c) })).concat([
          { label: 'Save the world', fn: () => send('save-all') }, { label: 'Say something to everyone\u2026', fn: () => ask('Message', 'say') }, { label: 'List players', fn: () => send('list') },
          { label: 'Make a player an operator\u2026', fn: () => ask('Player name', 'op') }, { label: 'Remove an operator\u2026', fn: () => ask('Player name', 'deop') }, { label: 'Add to the whitelist\u2026', fn: () => ask('Player name', 'whitelist add') },
          { label: 'Whitelist on', fn: () => send('whitelist on') }, { label: 'Whitelist off', fn: () => send('whitelist off') }, { label: 'Kick a player\u2026', fn: () => ask('Player name', 'kick') }, { label: 'Ban a player\u2026', fn: () => ask('Player name', 'ban') },
          { label: 'Time: day', fn: () => send('time set day') }, { label: 'Weather: clear', fn: () => send('weather clear') }, { label: 'Back', fn: () => {} }]))));
        add(row('Open the logs folder', 'Older logs and crash reports', '\u{1F4C2}', () => X('sksOpen', { id, what: 'logs' })));
        paneRestore(pane, keepIdx);
      } else if (cid === 'players') {
        h('Players'); const run = () => ['running'].includes((live[id] || s).state); sub(run() ? 'Pick a player for quick actions.' : 'Start the server to use these actions. The lists below are read from its files.'); const box = add(el('div'));
        const cmd = (t) => X('sksCmd', { id, text: t }).then(r => { if (!r || !r.ok) say(r); }); const ask = (title, c) => osk({ title, value: '', submitLabel: 'Do it', onDone: v => { if (v && v.trim()) cmd(c + ' ' + v.trim()); } });
        const load = async () => { const r = await X('sksPlayers', { id }); if (!box.isConnected || !r.ok) return; box.innerHTML = ''; box.appendChild(el('h3', '', 'Online now (' + r.online.length + ')')); if (!r.online.length) box.appendChild(el('div', 'sub', run() ? 'Nobody is online.' : 'The server is not running.'));
          r.online.forEach(n => box.appendChild(row(n, 'Tap for actions', '\u22EF', () => { if (!run()) return toast('Start the server first'); menu(n, [{ label: 'Make operator', fn: () => cmd('op ' + n) }, { label: 'Remove operator', fn: () => cmd('deop ' + n) }, { label: 'Add to whitelist', fn: () => cmd('whitelist add ' + n) }, { label: 'Kick', fn: () => cmd('kick ' + n) }, { label: 'Ban', fn: () => confirm('Ban ' + n + '?', 'They cannot join until you pardon them.', 'Ban', () => cmd('ban ' + n), true) }, { label: 'Back', fn: () => {} }]); })));
          box.appendChild(row('Add someone to the whitelist', 'Type their Minecraft name', '+', () => { if (!run()) return toast('Start the server first'); ask('Minecraft name', 'whitelist add'); }));
          const list = (title, arr, fmt, action) => { box.appendChild(el('h3', '', title + ' (' + arr.length + ')')); if (!arr.length) box.appendChild(el('div', 'sub', 'Nobody.')); arr.forEach(x => box.appendChild(row(x.name, fmt(x), action ? '\u22EF' : '', action ? () => { if (!run()) return toast('Start the server first'); action(x); } : null))); };
          list('Operators', r.ops, x => 'Level ' + (x.level || '?'), x => confirm('Remove operator ' + x.name + '?', '', 'Remove', () => cmd('deop ' + x.name))); list('Whitelist', r.whitelist, () => '', x => confirm('Remove ' + x.name + ' from the whitelist?', '', 'Remove', () => cmd('whitelist remove ' + x.name))); list('Banned', r.banned, x => x.reason, x => confirm('Pardon ' + x.name + '?', 'They can join again.', 'Pardon', () => cmd('pardon ' + x.name)));
          paneRestore(pane, keepIdx); };
        refs.refresh = () => { if (box.isConnected) load(); }; load();
      } else if (cid === 'plugins') {
        if (!s.canPlugins) { h('Plugins'); sub('Vanilla servers cannot use plugins or mods. Make a Paper server for plugins or a Fabric server for mods.'); return; }
        const mods = s.pluginDir === 'mods'; h(mods ? 'Mods' : 'Plugins'); sub(mods ? 'Mods come from Modrinth. Fabric API and other required add-ons are installed for you.' : 'Find plugins on Modrinth and SpigotMC. SKBox checks that they fit your Minecraft version, verifies the download and adds the add-ons they need.');
        add(row('Find ' + (mods ? 'mods' : 'plugins'), 'Search Modrinth' + (mods ? '' : ' and SpigotMC') + ', or browse the featured ones', '\u{1F50E}', () => K.go('plugins', { id })));
        const box = add(el('div')); const load = async () => { const r = await X('sksPlugins', { id }); if (!box.isConnected) return; box.innerHTML = ''; if (!r.ok) { box.appendChild(el('div', 'sub', r.error)); return; }
          box.appendChild(el('h3', '', 'Installed (' + r.list.length + ')'));
          if (!r.list.length) box.appendChild(el('div', 'sub', 'Nothing installed yet.'));
          r.list.forEach(p => box.appendChild(row((p.enabled ? '' : '\u23F8 ') + p.title, [p.version, fmtSize(p.size), p.src === 'modrinth' ? 'Modrinth' : p.src === 'spigot' ? 'SpigotMC' : 'added by hand', p.enabled ? '' : 'turned off'].filter(Boolean).join(' \u00B7 '), p.enabled ? 'On' : 'Off', () => menu(p.title, [
            { label: p.enabled ? 'Turn off' : 'Turn on', fn: async () => { const x = await X('sksPluginToggle', { id, file: p.file }); if (!x.ok) say(x); else load(); } },
            { label: 'Remove', fn: () => confirm('Remove ' + p.title + '?', 'Its settings folder stays, only the file is deleted.', 'Remove', async () => { const x = await X('sksPluginRemove', { id, file: p.file }); if (!x.ok) say(x); else load(); }, true) }].concat(p.url ? [{ label: 'Open its page', fn: () => X('storeOpen', { url: p.url }) }] : []).concat([{ label: 'Back', fn: () => {} }])))));
          if (r.list.length) { box.appendChild(row('Check for updates', 'Looks at Modrinth for newer versions of what you installed', '\u2192', async () => { toast('Checking\u2026'); const u = await X('sksPluginUpdates', { id }); if (!u.ok) return say(u); if (!u.list.length) return toast('Everything is up to date'); confirm(u.list.length + ' update' + (u.list.length === 1 ? '' : 's'), u.list.map(x => x.title + ' ' + x.from + ' \u2192 ' + x.to).join('\n'), 'Update all', async () => { const x = await withProgress('Updating', id, () => X('sksPluginUpdateAll', { id })); if (!x.ok) say(x); else { toast('Updated ' + x.updated.length + (x.failed.length ? ', ' + x.failed.length + ' failed' : '')); load(); } }); })); box.appendChild(row('Open the ' + (mods ? 'mods' : 'plugins') + ' folder', 'Drop your own .jar files in here', '\u{1F4C2}', () => X('sksOpen', { id, what: 'plugins' }))); }
          paneRestore(pane, keepIdx); };
        paneRestore(pane, keepIdx); load();
      } else if (cid === 'rules') {
        h('Game settings'); const can = () => true; const banner = add(el('div', 'salert pendbar')), bbar = add(el('div', 'btnrow')); let dirtyNow = 0;
        const drawBanner = () => { const c = live[id] || s, n = c.pendingCount || 0, run = ['starting', 'running', 'stopping'].includes(c.state); banner.style.display = run || n ? '' : 'none'; banner.textContent = n ? n + ' change' + (n === 1 ? '' : 's') + ' waiting. ' + (run ? 'They apply when the server restarts.' : 'They apply when you start it.') : 'The server is running. Changes you make are saved now and apply when it restarts.'; bbar.style.display = run && n ? '' : 'none'; };
        bbar.innerHTML = ''; const rb = nav(el('button', 'btn p', 'Restart now')), db = nav(el('button', 'btn', 'Discard changes')); rb.onclick = async () => { toast('Restarting\u2026'); const r = await X('sksRestart', { id }); if (r && r.ok === false) say(r); }; db.onclick = async () => { await X('sksPendingClear', { id }); K.go('server', { id, cat: 'rules' }); }; bbar.append(rb, db); refs.refresh = drawBanner; drawBanner(); sub('Saved right away.');
        const box = add(el('div')); X('sksProps', { id }).then(r => { if (!box.isConnected || !r.ok) return; const p = r.props; const sv = async (k, v) => { const x = await X('sksPropsSet', { id, props: { [k]: v } }); if (!x.ok) say(x); else { p[k] = String(v); if (x.pending) { toast('Saved. Applies when the server restarts.'); } } };
          const c = (title, subt, key, opts) => { const b2 = cyc(title, subt, opts, () => p[key], v => { if (can()) sv(key, v); }); return b2; };
          const t = (title, subt, key) => toggle(title, subt, p[key] === 'true', v => { if (can()) sv(key, String(v)); }); const num = (title, subt, key, vals) => c(title, subt, key, vals.map(v => [String(v), String(v)]));
          box.append(row('Message of the day', 'Shown under the server name in the list', esc(p.motd.slice(0, 22)), () => { if (can()) osk({ title: 'Message of the day', value: p.motd, submitLabel: 'Save', onDone: v => { sv('motd', v || ''); K.go('server', { id, cat: 'rules' }); } }); }),
            c('Game mode', 'For new players', 'gamemode', [['survival', 'Survival'], ['creative', 'Creative'], ['adventure', 'Adventure'], ['spectator', 'Spectator']]), c('Difficulty', '', 'difficulty', [['peaceful', 'Peaceful'], ['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']]),
            num('Max players', '', 'max-players', [2, 5, 10, 20, 30, 50, 100]), t('Players can fight each other (PvP)', '', 'pvp'), t('Whitelist', 'Only players you add can join (use Quick commands in the Console)', 'white-list'),
            toggle('Check accounts with Mojang (online mode)', 'Keep this on. Turning it off lets anyone join as anyone. Only needed for some tools.', p['online-mode'] === 'true', v => { if (!can()) return; if (v) sv('online-mode', 'true'); else confirm('Turn off online mode?', 'Anyone can join with any name, including as an operator. Only do this on a private network or behind a proxy.', 'Turn off', () => sv('online-mode', 'false')); }),
            num('View distance', 'Chunks players see. Lower is faster.', 'view-distance', [4, 6, 8, 10, 12, 16, 24, 32]), num('Simulation distance', 'Chunks that keep running. Lower is faster.', 'simulation-distance', [4, 6, 8, 10, 12]), num('Spawn protection', 'Radius only operators can build in', 'spawn-protection', [0, 4, 16, 32]),
            t('Allow flying (fly mods and plugins)', '', 'allow-flight'), t('Command blocks', '', 'enable-command-block'), t('Hardcore', 'One life. Only for new worlds.', 'hardcore'), t('Nether', '', 'allow-nether'), t('Monsters', '', 'spawn-monsters'), t('Animals', '', 'spawn-animals'),
            row('World seed', 'Only used when a new world is made. Delete the world folder to use a new seed.', esc(p['level-seed'] || 'random'), () => { if (can()) osk({ title: 'World seed', value: p['level-seed'], submitLabel: 'Save', onDone: v => { sv('level-seed', v || ''); K.go('server', { id, cat: 'rules' }); } }); }));
          paneRestore(pane, keepIdx); });
      } else if (cid === 'backups') {
        h('Backups'); sub('A backup is a zip of the world (with the Nether and End). You can back up while the server runs. Set up automatic backups in the Automation tab.'); const box = add(el('div'));
        const load = async () => { const r = await X('sksBackups', { id }); if (!box.isConnected) return; box.innerHTML = '';
          box.appendChild(row('Back up now', 'Works while the server is running too. Takes a few seconds.', '\u{1F4BE}', async () => { toast('Backing up\u2026'); const x = await X('sksBackupNow', { id }); if (!x.ok) say(x); else { toast(x.live ? 'Backup saved (the server kept running)' : 'Backup saved'); load(); } }));
          (r.list || []).forEach(b2 => box.appendChild(row(new Date(b2.t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), fmtSize(b2.size), 'Options', () => menu('Backup', [
            { label: 'Restore this backup', fn: () => confirm('Restore this backup?', 'The current world is moved aside (not deleted) and this one takes its place.', 'Restore', async () => { const x = await X('sksRestore', { id, file: b2.file }); toast(x.ok ? 'Restored. Start the server.' : (x.error || 'That did not work')); }) },
            { label: 'Delete', fn: () => confirm('Delete this backup?', '', 'Delete', async () => { await X('sksBackupDelete', { id, file: b2.file }); load(); }, true) }, { label: 'Back', fn: () => {} }]))));
          box.appendChild(row('Import a world', 'Put a world from a folder or a zip into this server. The current world is moved aside, not deleted.', '\u2B07', () => { if (busyNow()) return toast('Stop the server first'); menu('Import a world', [{ label: 'From a folder', fn: () => pickWorld('folder') }, { label: 'From a .zip file', fn: () => pickWorld('zip') }, { label: 'Back', fn: () => {} }]); }));
          box.appendChild(row('Export this server', 'One zip of the whole server (world, plugins, settings) saved to your Desktop, to move it to another PC', '\u2B06', async () => { if (busyNow()) return toast('Stop the server first'); toast('Making the zip\u2026 this can take a while'); const x = await X('sksExport', { id }); toast(x.ok ? 'Saved to your Desktop: ' + x.name : (x.error || 'That did not work')); }));
          box.appendChild(row('Open the backups folder', '', '\u{1F4C2}', () => X('sksOpen', { id, what: 'backups' }))); paneRestore(pane, keepIdx); };
        const pickWorld = async kind => { const f = await sk.pickFile(kind); if (!f) return; confirm('Import this world?', 'The current world is moved aside (not deleted) and this one takes its place.', 'Import', async () => { const x = await withProgress('Importing the world', null, () => X('sksWorldImport', { id, path: f })); if (!x.ok) say(x); else { toast('World imported. Start the server.'); load(); } }); }; load();
      } else if (cid === 'auto') {
        h('Automation'); sub('Let SKBox look after this server: back up the world, restart on a schedule, and keep plugins up to date safely.'); const box = add(el('div'));
        const inT = ms => ms <= 60000 ? 'any moment' : ms < 3600000 ? Math.round(ms / 60000) + ' min' : (ms / 3600000).toFixed(1).replace(/\.0$/, '') + ' h';
        const agoT = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; };
        const load = async () => { const r = await X('sksAuto', { id }); if (!box.isConnected || !r || !r.ok) return; const keepI = paneIdx(pane); box.innerHTML = ''; const A = r.auto;
          const sec = t => box.appendChild(el('h3', 'autoh', t)); const set = async (section, patch) => { const x = await X('sksAutoSet', { id, section, patch }); if (!x || !x.ok) say(x); load(); };
          sec('Backups');
          box.appendChild(toggle('Automatic backups', 'Backs up the world on a schedule, even while the server runs. If nothing changed since the last backup, it is skipped.', A.backup.on, v => set('backup', { on: v })));
          box.appendChild(cyc('How often', 'Time between backups', [1, 2, 3, 4, 6, 8, 12, 24].map(h2 => [String(h2), h2 === 24 ? 'Every day' : 'Every ' + (h2 === 1 ? 'hour' : h2 + ' hours')]), () => String(A.backup.everyH), v => set('backup', { everyH: +v })));
          box.appendChild(cyc('Keep the newest', 'Older automatic backups are deleted. Your own backups are never deleted this way.', [3, 5, 8, 12, 20, 30].map(n => [String(n), String(n)]), () => String(A.backup.keep), v => set('backup', { keep: +v })));
          box.appendChild(row('Last backup', r.lastBackup ? agoT(r.lastBackup.t) + ' \u00B7 ' + fmtSize(r.lastBackup.size) : 'None yet', A.backup.on && r.nextBackup != null ? 'next in ' + inT(r.nextBackup) : '', null));
          box.appendChild(row('Back up now', r.hasWorld ? 'Takes a few seconds' : 'Start the server once first, so there is a world', '\u{1F4BE}', async () => { toast('Backing up\u2026'); const x = await X('sksBackupNow', { id }); if (!x.ok) say(x); else toast('Backup saved'); load(); }));
          sec('Restarts');
          box.appendChild(toggle('Scheduled restarts', 'Restarts the server at the times below. Keeps it fast and tidy.', A.restart.on, v => set('restart', { on: v })));
          const times = A.restart.times.slice(); if (r.legacyRestart && !times.includes(r.legacyRestart)) times.push(r.legacyRestart);
          times.forEach(t => box.appendChild(row('Restart at ' + t, A.restart.on || r.legacyRestart === t ? (r.nextRestartMin != null ? '' : '') : 'Off until you turn on scheduled restarts', 'Remove', () => confirm('Remove ' + t + '?', '', 'Remove', async () => { await X('sksAutoSet', { id, section: 'restart', patch: { times: A.restart.times.filter(x => x !== t) } }); if (r.legacyRestart === t) await X('sksAutoSet', { id, section: 'restart', patch: { clearLegacy: true } }); load(); }, true))));
          if (times.length < 6) box.appendChild(row('+ Add a restart time', 'Like 04:00. Uses 24-hour time.', '\u23F0', () => osk({ title: 'Restart time, like 04:00', value: '', submitLabel: 'Add', onDone: v => { const m = /^(\d{1,2})[:.](\d{2})$/.exec((v || '').trim()); if (!m || +m[1] > 23 || +m[2] > 59) return toast('Type a time like 04:00'); set('restart', { times: A.restart.times.concat([m[1] + ':' + m[2]]) }); }, onCancel: () => {} })));
          box.appendChild(toggle('Warn players in chat', 'Says it 10, 5 and 1 minute before, then 10 seconds before.', A.restart.warn, v => set('restart', { warn: v })));
          box.appendChild(toggle('Back up before restarting', 'Takes a fresh backup right before each scheduled restart.', A.restart.backupFirst, v => set('restart', { backupFirst: v })));
          if (r.nextRestartMin != null && (A.restart.on || r.legacyRestart)) box.appendChild(row('Next restart', 'In ' + inT(r.nextRestartMin * 60000), '', null));
          if (r.plugins) {
            sec('Plugins');
            box.appendChild(toggle('Check for plugin updates', 'Looks for newer versions of the plugins you installed from Modrinth and tells you here.', A.plugins.on, v => set('plugins', { on: v })));
            box.appendChild(cyc('How often', '', [['daily', 'Every day'], ['weekly', 'Every week']], () => A.plugins.every, v => set('plugins', { every: v })));
            box.appendChild(toggle('Update automatically and safely', 'When nobody is online: backs up, updates, and test-starts the server. If it will not start, the old plugins are put back.', A.plugins.safe, v => set('plugins', { safe: v })));
            box.appendChild(row('Check now', 'See if any plugin has an update', '\u{1F50E}', async () => { toast('Checking\u2026'); const x = await X('sksPluginUpdates', { id }); if (!x.ok) say(x); else toast(x.list.length ? x.list.length + ' update' + (x.list.length === 1 ? '' : 's') + ': ' + x.list.map(u => u.title).slice(0, 3).join(', ') : 'Everything is up to date'); }));
            box.appendChild(row('Update safely now', 'Backs up, updates, test-starts, and rolls back if the server will not start', '\u2B06', () => confirm('Update plugins now?', r.running ? 'The server stops for a minute and starts again.' : 'SKBox starts the server once to test it, then stops it again.', 'Update', async () => { const x = await withProgress('Updating plugins safely\u2026', null, () => X('sksSafeUpdate', { id })); toast(x.ok ? (x.updated && x.updated.length ? 'Updated ' + x.updated.length + '. The server is fine.' : 'Everything was already up to date') : (x.rolledBack ? 'It would not start, so the old plugins are back' : (x.error || 'That did not work'))); load(); })));
          }
          sec('Activity'); if (!r.log.length) box.appendChild(el('div', 'sub', 'Nothing yet. What SKBox does for you shows up here.')); r.log.slice(0, 15).forEach(e => box.appendChild(row(e.m, agoT(e.t), '', null)));
          paneRestore(pane, keepI); };
        load();
      } else if (cid === 'doctor') {
        h('Server Doctor'); sub('SKBox reads this server\u2019s logs and crash reports, tells you what is wrong in plain words, and can fix the common problems with one tap.'); const box = add(el('div'));
        const fixedSet = new Set(); const fkey = f => f.id + '|' + ((f.fix && f.fix.arg) || '');   // a fix you already applied: the old log lines are still there, so show it as done until the server runs again
        const run = async () => { const keepI = paneIdx(pane); box.innerHTML = ''; box.appendChild(el('div', 'sub', 'Checking\u2026')); const r = await X('sksDoctor', { id }); if (!box.isConnected) return; box.innerHTML = ''; if (!r || !r.ok) { box.appendChild(el('div', 'sub', (r && r.error) || 'Could not check.')); return; }
          const busyS = ['starting', 'running', 'stopping'].includes(r.state);
          if (r.healthy) box.appendChild(el('div', 'docok', '\u2705 <b>Nothing wrong found.</b><br><span class="sub">' + (r.checked ? 'The logs look healthy.' : 'There are no logs yet. Start the server once, then check again.') + '</span>'));
          r.findings.forEach(f => { const card = el('div', 'docf'); card.innerHTML = '<h4>' + esc(f.title) + '</h4><p>' + esc(f.why) + '</p>' + (f.tip ? '<p class="sub">' + esc(f.tip) + '</p>' : ''); box.appendChild(card);
            if (f.fix && fixedSet.has(fkey(f))) { card.classList.add('fixed'); card.appendChild(el('p', 'docdone', '\u2705 Fixed. Start the server to confirm.')); }
            else if (f.fix) { const b = nav(el('button', 'btn p', esc(f.fix.label))); b.onclick = async () => {
              if (f.fix.kind === 'backups' || f.fix.kind === 'plugins') { const m = items[f.fix.kind]; if (m) { sel = f.fix.kind; Object.values(items).forEach(x => x.classList.remove('sel')); m.classList.add('sel'); panel(f.fix.kind); const ff = pane.querySelector('[data-nav]'); if (ff) focus(ff); } return; }
              if (busyS) return toast('Stop the server first, then use the fix');
              const x = await withProgress('Fixing\u2026', null, () => X('sksDoctorFix', { id, kind: f.fix.kind, arg: f.fix.arg })); if (!x || !x.ok) say(x); else { toast(x.done || 'Fixed'); fixedSet.add(fkey(f)); } run(); }; card.appendChild(b); } });
          const again = nav(el('button', 'btn', 'Check again')); again.onclick = run; box.appendChild(again);
          const full = nav(el('button', 'btn', 'Open the full console')); full.onclick = () => { const m = items.console; if (m) { sel = 'console'; Object.values(items).forEach(x => x.classList.remove('sel')); m.classList.add('sel'); panel('console'); const ff = pane.querySelector('[data-nav]'); if (ff) focus(ff); } }; box.appendChild(full);
          paneRestore(pane, keepI); };
        run();
      } else if (cid === 'options') {
        h('Server options'); const can = () => { if (busyNow()) { toast('Stop the server first'); return false; } return true; };
        add(row('Rename', 'Only changes the name in SKBox', esc(s.name), () => osk({ title: 'Server name', value: s.name, submitLabel: 'Save', onDone: async v => { if (v && v.trim()) { await X('sksSet', { id, name: v }); K.go('server', { id, cat: 'options' }); } } })));
        const rams = [1, 2, 3, 4, 6, 8, 12, 16]; add(cyc('Memory', 'More helps with many players or plugins. Needs a restart.', rams.map(g => [g * 1024, g + ' GB']).concat(rams.some(g => g * 1024 === s.ram) ? [] : [[s.ram, gb(s.ram)]]), () => s.ram, v => { if (can()) { s.ram = v; X('sksSet', { id, ram: v }); } }));
        add(row('Share this setup as a template', 'Saves a small file with the software, settings and plugins (no world, no passwords). Anyone with SKBox can make the same server from it.', '\u{1F4C4}', async () => { const x = await X('sksTemplateExport', { id }); if (!x || !x.ok) return say(x); X('sksCopy', { text: x.file }); toast('Saved ' + x.file.split(/[\\/]/).pop() + ' (' + x.plugins + ' plugin' + (x.plugins === 1 ? '' : 's') + ') · path copied'); }));
        add(toggle('Start with SKBox', 'Turns this server on when SKBox opens', !!s.autoStart, v => X('sksSet', { id, autoStart: v })));
        add(toggle('Restart if it crashes', 'Up to 3 times in 10 minutes', s.autoRestart !== false, v => X('sksSet', { id, autoRestart: v })));
        add(row('Extra Java options', s.jvm ? s.jvm : 'For experts. Leave empty if unsure.', '\u2192', () => { if (can()) osk({ title: 'Java options', value: s.jvm || '', submitLabel: 'Save', onDone: async v => { await X('sksSet', { id, jvm: v || '' }); K.go('server', { id, cat: 'options' }); } }); }));
        add(toggle('Back up when it stops', 'Saves a zip of the world every time the server stops', !!s.backupOnStop, v => X('sksSet', { id, backupOnStop: v })));
        add(toggle('Tell me when it is ready', 'A Windows notification when the server finishes starting', s.notifyReady !== false, v => X('sksSet', { id, notifyReady: v })));
        add(toggle('Tell me when someone joins', 'A Windows notification for each player who joins', !!s.notifyJoin, v => X('sksSet', { id, notifyJoin: v })));
        add(toggle('Hide addresses', 'Hide IP addresses and tunnel addresses on screen and in the console. Good for streaming.', hideOn(), v => { S.settings.hideAddresses = v; U.saveSettings(); }));
        add(row('Move to another drive', (s.drive ? 'Now on ' + s.drive + '. ' : '') + 'Copies the world, plugins and backups to another drive, checks them, then removes the old copy' + (s.inPlace ? ' (your original folder is left alone)' : ''), '\u21C4', () => { if (busyNow()) return toast('Stop the server first'); pickDrive('', async d => { if (!d.path && !s.own && !s.path) return toast('It already lives in the normal place'); const go = async () => { const r = await withProgress('Moving ' + s.name, id, () => X('sksMoveServer', { id, drive: d.path })); if (!r || !r.ok) return say(r); toast(r.leftover ? 'Moved. The old folder could not be fully removed.' : 'Moved to ' + (r.drive || 'the new place')); K.go('server', { id, cat: 'options' }); }; confirm('Move ' + s.name + '?', 'To: ' + d.label + '. This can take a while for a big world. Nothing changes if anything goes wrong.', go); }); }));
        add(row('Duplicate this server', 'Copies the world, plugins and settings to a new server on its own port', '\u29C9', async () => { if (busyNow()) return toast('Stop the server first'); toast('Copying\u2026'); const x = await X('sksDuplicate', { id }); if (!x.ok) say(x); else { toast('Copied as ' + x.server.name); K.go('server', { id: x.id, cat: 'overview' }); } }));
        add(row('Server icon', s.icon ? 'A picture players see in the Minecraft server list. Tap to change or remove it.' : 'A picture players see in the Minecraft server list', s.icon ? 'Change' : 'Choose', () => menu('Server icon', [{ label: 'Choose a picture\u2026', fn: async () => { const f = await sk.pickFile('image'); if (!f) return; const r = await X('sksIcon', { id, file: f }); if (!r.ok) say(r); else { toast('Icon saved. Players see it after the server restarts.'); K.go('server', { id, cat: 'options' }); } } }, ...(s.icon ? [{ label: 'Remove the icon', fn: async () => { await X('sksIcon', { id, clear: true }); K.go('server', { id, cat: 'options' }); } }] : []), { label: 'Back', fn: () => {} }])));
        add(row('Restart every day at', 'The server warns players 5 and 1 minutes ahead', esc(s.restartAt || 'Off'), () => menu('Daily restart', [['', 'Off'], ['03:00', '3:00 AM'], ['04:00', '4:00 AM'], ['05:00', '5:00 AM'], ['06:00', '6:00 AM']].map(([v, l]) => ({ label: l + (v === (s.restartAt || '') ? '  \u2713' : ''), fn: async () => { await X('sksSet', { id, restartAt: v }); K.go('server', { id, cat: 'options' }); } })).concat([{ label: 'Pick a time\u2026', fn: () => osk({ title: 'Time like 04:30', value: s.restartAt || '', submitLabel: 'Save', onDone: async v => { await X('sksSet', { id, restartAt: (v || '').trim() }); K.go('server', { id, cat: 'options' }); } }) }, { label: 'Back', fn: () => {} }]))));
        add(row('Where your servers are kept', 'In SKBox\u2019s own folder. Updating SKBox never touches it. Tap to open.', '\u{1F4C2}', () => X('sksOpen', { what: 'root' })));
        add(row('Delete this server', 'Deletes the world and every file. Backups stay.', '\u{1F5D1}', () => { if (busyNow()) return toast('Stop the server first'); confirm((s.inPlace ? 'Remove ' : 'Delete ') + s.name + '?', s.inPlace ? 'SKBox forgets this server. The folder and everything in it stay exactly where they are.' : 'This deletes the world, plugins and settings. Backups in the backups folder are kept.', s.inPlace ? 'Remove' : 'Delete', async () => { const x = await X('sksDelete', { id }); if (!x.ok) say(x); else { toast(x.kept ? 'Removed. Your files were not touched.' : 'Deleted'); K.go('servers'); } }, true); }));
        paneRestore(pane, keepIdx);
      }
    }
    if (!firstEl) firstEl = menuE.firstChild; firstEl.dataset.first = ''; panel(sel); ensureFocus(root, firstEl);
    X('sksList').then(r => { (r.list || []).forEach(x => { live[x.id] = x; }); head(); if (refs.refresh) refs.refresh(); });
  };

  // ---------- plugin and mod store ----------
  K.screens.plugins = async function (root, d) {
    const id = d.id, s = live[id]; if (!s) return K.go('servers'); const mods = s.pluginDir === 'mods';
    hints([['A', 'Open'], ['B', 'Back']]); S.backFn = () => K.go('server', { id, cat: 'plugins' });
    root.innerHTML = '<div class="page"><h1>' + (mods ? 'Find mods' : 'Find plugins') + ' <span class="schip s-off">' + esc(s.name + ' \u00B7 ' + s.typeName + ' ' + s.version) + '</span></h1></div>'; const page = root.querySelector('.page');
    let source = 'featured', q = '', sort = '', have = new Set(), offset = 0; const bar = el('div', 'btnrow'), box = el('div', 'plist'); page.append(bar, box);
    const srcs = [['featured', 'Featured'], ['modrinth', 'Modrinth']].concat(s.type === 'paper' || s.type === 'purpur' ? [['spigot', 'SpigotMC']] : []);
    const btn = (t, fn, cls) => { const b = nav(el('button', 'btn' + (cls ? ' ' + cls : ''), t)); b.onclick = fn; return b; };
    const drawBar = () => { bar.innerHTML = ''; srcs.forEach(([k, n]) => bar.appendChild(btn(n, () => { source = k; offset = 0; if (k === 'featured') q = ''; run(true); }, source === k ? 'p' : ''))); if (source !== 'featured') bar.append(btn(q ? 'Search: ' + q : 'Search\u2026', () => osk({ title: 'Search', value: q, submitLabel: 'Search', onDone: v => { q = (v || '').trim(); offset = 0; run(true); } })), btn(sort === 'downloads' ? 'Sort: most downloads' : 'Sort: best match', () => { sort = sort === 'downloads' ? 'relevance' : 'downloads'; offset = 0; run(true); })); };
    const label = h2 => (h2.src === 'spigot' ? 'SpigotMC' : 'Modrinth') + (h2.author ? ' \u00B7 by ' + h2.author : '');
    const hitRow = h2 => { const inst = have.has(h2.src + ':' + h2.pid), r = row(h2.title, (h2.desc || '').slice(0, 110), (inst ? '\u2713 ' : '') + '\u2B07 ' + fmtN(h2.downloads), () => detail(h2, inst)); r.classList.add('prow'); if (h2.icon) { const im = el('img', 'picon'); im.src = h2.icon; im.onerror = () => im.remove(); r.insertBefore(im, r.firstChild); } return r; };
    function detail(h2, inst) {
      const it = [{ label: inst ? 'Reinstall or update' : 'Install on ' + s.name, fn: () => install(h2, false) }]; if (h2.manual) it[0] = { label: 'Needs a manual download', fn: () => toast('The author hosts it elsewhere. Use Open its page.') };
      it.push({ label: 'Open its page', fn: () => X('storeOpen', { url: h2.url }) }, { label: 'Back', fn: () => {} }); menu(h2.title + '  (' + label(h2) + ')', it);
    }
    async function install(h2, any) {
      const r = await withProgress('Installing ' + h2.title, id, () => X('sksPluginInstall', { id, source: h2.src, pid: h2.pid, any }));
      if (r && r.ok) { have.add(h2.src + ':' + h2.pid); toast('Installed ' + r.installed.join(', ') + (r.restart ? '. Restart the server to load it.' : '')); run(false); }
      else if (r && r.noVersion && !any) confirm('Not made for ' + s.version, 'This ' + (mods ? 'mod' : 'plugin') + ' has no version for ' + s.typeName + ' ' + s.version + '. Install its newest version anyway? It may not work or may break the server.', 'Install anyway', () => install(h2, true), true);
      else say(r);
    }
    async function run(reset) {
      drawBar(); box.innerHTML = '<div class="sub">Loading\u2026</div>'; const inst = await X('sksPlugins', { id }); have = new Set(((inst && inst.list) || []).map(p => p.src + ':' + p.pid));
      let r; if (source === 'featured') r = await X('sksPluginFeatured', { id }); else r = await X('sksPluginSearch', { id, q, source, sort, offset });
      box.innerHTML = ''; if (!r || !r.ok) { box.innerHTML = '<div class="sub">' + esc((r && r.error) || 'Could not load.') + '</div>'; ensureFocus(root, bar.firstChild); return; }
      if (source === 'featured' && r.packs && r.packs.length) { box.appendChild(el('h3', '', 'Packs')); r.packs.forEach(p => box.appendChild(row(p.name, p.desc, 'Install all', () => confirm('Install ' + p.name + '?', p.desc, 'Install', async () => { const x = await withProgress('Installing ' + p.name, id, () => X('sksPluginPack', { id, pack: p.id })); if (!x || !x.ok) say(x); else { toast('Installed ' + x.installed.length + (x.failed && x.failed.length ? ', ' + x.failed.length + ' did not fit' : '') + (x.restart ? '. Restart the server.' : '')); run(false); } })))); box.appendChild(el('h3', '', 'Popular')); }
      if (!r.hits.length) box.appendChild(el('div', 'sub', source === 'featured' ? 'Nothing featured fits this version.' : 'Nothing found. Try other words' + (source === 'modrinth' && !mods ? ', or the SpigotMC button.' : '.')));
      r.hits.forEach(h2 => box.appendChild(hitRow(h2)));
      if (r.more) box.appendChild(row('Show more', '', '\u2192', () => { offset += 20; more(); })); ensureFocus(root, box.querySelector('[data-nav]') || bar.firstChild);
    }
    async function more() { const r = await X('sksPluginSearch', { id, q, source, sort, offset }); if (!r.ok) return say(r); const m = box.lastElementChild; if (m) m.remove(); r.hits.forEach(h2 => box.appendChild(hitRow(h2))); if (r.more) box.appendChild(row('Show more', '', '\u2192', () => { offset += 20; more(); })); }
    run(true);
  };
})();
