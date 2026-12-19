// UI modes: Cinema and Deck are full redesigns of Home and the screen chrome (Classic is the original). Also Spotlight search,
// Home widgets and the "Look & modes" and "Party" settings pages.
(function () {
  'use strict';
  const K = window.K, { sk, S, el, esc, nav, toast, hints, focus, ensureFocus, openLayer, closeLayer, confirm, menu, osk, fileUrl } = K, U = K.ui;
  const X = (n, a) => sk.extras.do(n, a);
  K.modes = {}; K.settingsPages = K.settingsPages || {};
  const MODES = [['classic', 'Classic', 'The original SKBox: one row of big tiles.'], ['deck', 'Deck', 'Handheld-style: a side rail, a big resume card, a tight grid and a status bar.'], ['v2', 'SKBox V2', 'A full redesign: a top bar, a big hero banner for the game you pick, and a shelf of landscape cards. It has its own themes, backgrounds and theme packs.'], ['switch', 'Switch', 'A centered row of square icons, a clock and battery on top, and a dock of round buttons at the bottom, like a handheld console.']];
  const modeName = () => (MODES.some(m => m[0] === S.settings.uiMode) ? S.settings.uiMode : 'classic');   // anything else (older modes) counts as Classic
  const timers = fn => { K.modeTimers = K.modeTimers || []; K.modeTimers.push(fn); return fn; };
  const dests = [['home', '\u2302', 'Home'], ['library', '\u25A6', 'Library'], ['store', '\u{1F6D2}', 'Store'], ['servers', '\u{1F5A5}', 'Servers'], ['party', '\u{1F3A7}', 'Party'], ['search', '\u{1F50D}', 'Search'], ['settings', '\u2699', 'Settings']];
  const goDest = id => { if (id === 'party') openParty(); else if (id === 'search') K.spotlight.open(); else K.go(id); };

  // ---------- party in a window (used from Home) ----------
  function openParty() {
    const L = el('div', 'layer'), b = el('div', 'box wide'), pane = el('div', 'pane2'); b.appendChild(pane); L.appendChild(b);
    openLayer(L, () => { K.partyUI.detach(); closeLayer(L); }); K.partyUI.render(pane, { title: 'Party' });
    const bb = nav(el('button', 'btn', 'Close')); bb.onclick = () => { K.partyUI.detach(); closeLayer(L); }; b.appendChild(bb);
  }
  K.openParty = openParty;

  // ---------- widgets ----------
  const wd = { servers: [], today: 0 }; let widgetFns = [];
  const on = k => (S.settings.widgets || {})[k] !== false;
  const fmtMs = ms => { const m = Math.round(ms / 60000); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60 ? (m % 60) + ' min' : ''); };
  async function pull() { try { const r = await X('sksList'); if (r && r.ok) wd.servers = r.list; } catch (_) {} try { const t = await X('today'); if (t) wd.today = t.ms || 0; } catch (_) {} widgetFns = widgetFns.filter(f => f.alive()); widgetFns.forEach(f => f.update()); }
  sk.on('sks:state', s => { if (!s || !s.id) return; if (s.removed) wd.servers = wd.servers.filter(x => x.id !== s.id); else { const i = wd.servers.findIndex(x => x.id === s.id); if (i >= 0) wd.servers[i] = s; else wd.servers.push(s); } widgetFns = widgetFns.filter(f => f.alive()); widgetFns.forEach(f => f.update()); });
  K.partyOnState = () => { widgetFns = widgetFns.filter(f => f.alive()); widgetFns.forEach(f => f.update()); };
  function widget(kind, cls) {
    const b = nav(el('button', cls || 'wdg')); const text = () => {
      if (kind === 'party') { const p = K.partyUI.state(); if (p.status === 'in') return ['\u{1F3A7}', (p.members.length + 1) + ' in party', p.me.muted ? 'muted' : p.code, true]; return ['\u{1F3A7}', 'Party', 'Not in one', false]; }
      if (kind === 'servers') { const run = wd.servers.filter(s => s.state === 'running'); const n = run.reduce((a, s) => a + s.players.length, 0); if (run.length) return ['\u{1F5A5}', run.length + ' server' + (run.length > 1 ? 's' : '') + ' on', n + ' online', true]; return ['\u{1F5A5}', 'Servers', wd.servers.length ? wd.servers.length + ' stopped' : 'None yet', false]; }
      return ['\u23F1', 'Today', wd.today ? fmtMs(wd.today) + ' played' : 'Nothing yet', false];
    };
    const update = () => { const [ic, a, c, hot] = text(); b.innerHTML = '<i>' + ic + '</i><span><b>' + esc(a) + '</b><small>' + esc(c) + '</small></span>'; b.classList.toggle('hot', hot); };
    b.onclick = () => { if (kind === 'party') openParty(); else if (kind === 'servers') K.go('servers'); else K.go('settings', { cat: 'stats' }); };
    update(); widgetFns.push({ update, alive: () => b.isConnected || !b._seen, mark: () => { b._seen = true; } }); setTimeout(() => { b._seen = true; }, 50); return b;
  }
  K.widgets = {
    list: () => ['party', 'servers', 'today'].filter(on).map(k => widget(k)),
    chips: () => { const out = []; const p = K.partyUI.state(); if (on('party') && p.status === 'in') out.push(widget('party', 'chip wchip')); if (on('servers') && wd.servers.some(s => s.state === 'running')) out.push(widget('servers', 'chip wchip')); return out; },
    pull
  };
  pull(); setInterval(pull, 20000);

  // ---------- Spotlight search ----------
  function commands() {
    const c = [], party = K.partyUI.state();
    c.push({ ic: '\u{1F3A7}', t: party.status === 'in' ? 'Open your party' : 'Start a party', s: 'Voice chat', k: 'party voice chat call talk friends', fn: openParty });
    if (party.status !== 'in') c.push({ ic: '\u{1F517}', t: 'Join a party with a code', s: 'Voice chat', k: 'party join code invite', fn: () => osk({ title: 'Party code or invite link', value: '', submitLabel: 'Join', onDone: async v => { if (!v) return; toast('Joining\u2026'); const r = await sk.party.cmd('join', { code: v, name: K.partyUI.myName() }); toast(r.ok ? 'Joined the party' : (r.error || 'Could not join')); } }) });
    else c.push({ ic: '\u{1F3A4}', t: party.me.muted ? 'Unmute your party microphone' : 'Mute your party microphone', s: 'Party', k: 'mute unmute mic microphone party', fn: () => sk.party.cmd('mute', { toggle: true }) });
    c.push({ ic: '\u{1F5A5}', t: 'Open SKServers', s: 'Minecraft servers', k: 'servers minecraft host plugins', fn: () => K.go('servers') }, { ic: '\u{1F6D2}', t: 'Open SKStore', s: 'Games and apps', k: 'store shop games apps steam epic free deals', fn: () => K.go('store') });
    wd.servers.forEach(s => c.push({ ic: s.state === 'running' ? '\u23F9' : '\u25B6', t: (s.state === 'running' ? 'Stop ' : 'Start ') + s.name, s: 'Server \u00B7 ' + s.typeName + ' ' + s.version, k: 'server minecraft ' + s.name, fn: async () => { const r = await X(s.state === 'running' ? 'sksStop' : 'sksStart', { id: s.id }); if (r && r.ok === false) toast(r.error); else toast(s.state === 'running' ? 'Stopping ' + s.name : 'Starting ' + s.name); } }));
    MODES.forEach(m => { if (m[0] !== modeName()) c.push({ ic: '\u{1F3A8}', t: 'Switch to ' + m[1] + ' mode', s: 'Look', k: 'mode theme look ui design layout ' + m[1], fn: () => setMode(m[0]) }); });
    { const games = U.allApps().filter(a => !a.kind && !(S.settings.hiddenApps || []).includes(a.id)); if (games.length > 1) c.push({ ic: '\u{1F3B2}', t: 'Surprise me: launch a random game', s: games.length + ' games to pick from', k: 'random surprise pick game lucky roulette', fn: () => { const g = games[Math.floor(Math.random() * games.length)]; toast('Launching ' + g.name); U.openApp(g); } }); }
    if (S.game) c.push({ ic: '\u2716', t: 'Close ' + S.game.name, s: 'Running game', k: 'close quit exit game', fn: () => U.closeRunning() });
    (U.CATS || []).forEach(([id, ic, name]) => c.push({ ic, t: 'Settings: ' + name, s: 'Settings', k: 'settings options ' + name, fn: () => K.go('settings', { cat: id }) }));
    return c;
  }
  function score(q, hay) { const h = hay.toLowerCase(); let sc = 0; for (const w of q) { const i = h.indexOf(w); if (i < 0) return 0; sc += i === 0 ? 4 : (h[i - 1] === ' ' ? 3 : 1); } return sc; }
  function search(q) {
    const ws = q.toLowerCase().split(/\s+/).filter(Boolean), st = S.stats || {};
    const apps = U.allApps().filter(a => !(S.settings.hiddenApps || []).includes(a.id)).map(a => ({ ic: null, a, t: a.name, s: U.isRunning(a) ? 'Running \u00B7 press to resume' : (a.tag || U.playInfo(a) || 'App'), k: a.name + ' ' + (a.tag || ''), last: (st[a.id] || {}).last || 0, fn: () => U.openApp(a) }));
    if (!ws.length) return apps.sort((x, y) => y.last - x.last).slice(0, 5).concat(commands().slice(0, 5));
    return apps.concat(commands()).map(r => ({ r, sc: score(ws, r.t + ' ' + (r.k || '')) * (r.a ? 1.4 : 1) })).filter(x => x.sc > 0).sort((x, y) => y.sc - x.sc || x.r.t.localeCompare(y.r.t)).slice(0, 8).map(x => x.r);
  }
  K.spotlight = { search, open() {
    if (document.querySelector('.spot')) return; let q = '';
    const L = el('div', 'layer'), b = el('div', 'box wide spot'), body = el('div'); b.appendChild(body); L.appendChild(b);
    const run = r => { cleanup(); closeLayer(L); setTimeout(r.fn, 60); };
    const cleanup = () => document.removeEventListener('keydown', onKey, true);
    function draw() {
      const res = search(q); body.innerHTML = ''; const f = nav(el('button', 'sfield', '<i>\u{1F50D}</i><span>' + (q ? esc(q) : '<em>Type to search games, settings, servers, commands\u2026</em>') + '</span>')); f.dataset.first = ''; f.onclick = () => osk({ title: 'Search SKBox', value: q, submitLabel: 'Search', onDone: v => { q = v || ''; draw(); } }); body.appendChild(f);
      const list = el('div', 'slist'); body.appendChild(list); if (!res.length) list.appendChild(el('p', 'sub', 'Nothing matches. Try a game name, "party", "servers" or "settings".'));
      res.forEach(r => { const x = nav(el('button', 'srow')); x.innerHTML = '<i>' + (r.ic || '\u25B6') + '</i><div><b>' + esc(r.t) + '</b><small>' + esc(r.s || '') + '</small></div>'; x.onclick = () => run(r); list.appendChild(x); });
      if (!body._first) { body._first = true; ensureFocus(L, res.length && q ? list.firstChild : f); } else ensureFocus(L, res.length && q ? list.firstChild : f);
    }
    function onKey(e) {
      if (e.ctrlKey || e.altKey || e.metaKey) return; if (e.key.length === 1 && !S.osk) { q += e.key; e.stopPropagation(); e.preventDefault(); draw(); }
      else if (e.key === 'Backspace' && q && !S.osk) { q = q.slice(0, -1); e.stopPropagation(); e.preventDefault(); draw(); }
    }
    document.addEventListener('keydown', onKey, true); openLayer(L, () => { cleanup(); closeLayer(L); }); draw();
    const obs = new MutationObserver(() => { if (!L.isConnected) { cleanup(); obs.disconnect(); } }); obs.observe(document.getElementById('layers'), { childList: true });
  } };
  document.addEventListener('keydown', e => { if (!S.settings || ['boot', 'start', 'welcome', 'profiles'].includes(S.screen) || S.osk) return; const typing = /input|textarea/i.test((e.target && e.target.tagName) || ''); if (!typing && ((e.ctrlKey && e.key.toLowerCase() === 'k') || (e.key === '/' && !e.ctrlKey && !e.altKey))) { e.preventDefault(); K.spotlight.open(); } });

  // ---------- switching modes ----------
  function setMode(m) { const was = S.settings.uiMode; S.settings.uiMode = m; { const cs = (K.skins.find(x => x.id === K.skinId(S.settings)) || {}).ui || 'v1'; if (m === 'v2' && cs !== 'v2') { const pk = (K.packs || []).find(x => x.id === 'nova'); if (pk) { K.applyPack(pk); return; } S.settings.skin = 'v2nova'; } else if (m !== 'v2' && cs === 'v2') { S.settings.skin = 'glass'; S.settings.theme = S.settings.theme || 'midnight'; S.settings.packId = ''; } } U.saveSettings(); U.applyTheme(); const nm = (MODES.find(x => x[0] === m) || [])[1]; toast(nm + ' mode'); if (['home', 'library', 'settings'].includes(S.screen)) K.go(S.screen === 'settings' ? 'settings' : 'home', S.screen === 'settings' ? { cat: 'looks' } : {}); }
  K.setMode = setMode;

  // ---------- shared pieces ----------
  const clockText = () => K.fmtTime(new Date());
  function statusIcons() { const d = el('div', 'cstat'); d.innerHTML = '<span id="mwf">\u{1F4F6}</span><span id="mpad">\u{1F3AE} 0</span><span id="mclk">' + clockText() + '</span>'; const tick = async () => { const n = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean).length : 0; const p = d.querySelector('#mpad'), c = d.querySelector('#mclk'); if (!p) return; p.textContent = '\u{1F3AE} ' + n + (n ? ' ' + U.batText() : ''); c.textContent = clockText(); try { const s = await sk.wifi.status(); const w = d.querySelector('#mwf'); if (w) { w.style.opacity = s.connected ? 1 : .4; w.title = s.connected ? s.ssid : 'Offline'; } } catch (_) {} }; tick(); K.modeTimers = K.modeTimers || []; K.modeTimers.push(setInterval(tick, 5000)); return d; }
  function lastPlayed() { const st = S.stats || {}; const all = U.allApps().filter(a => !a.kind || a.kind === 'web' || a.kind === 'music'); if (S.game) { const g = all.find(a => a.id === S.game.id); if (g) return g; } return all.filter(a => (st[a.id] || {}).last).sort((x, y) => st[y.id].last - st[x.id].last)[0] || null; }
  function bgFor(a) { return a && a.cover ? fileUrl(a.cover) : ''; }
  const posterTile = a => { const t = U.tileEl(a); t._app = a; t.onclick = () => (a.lib ? K.go('library') : U.openApp(a)); t._onopts = () => (a.lib ? toast('Press A to open your Library') : U.appMenu(a, 'home')); return t; };

  // ---------- Deck ----------
  function rail(active) { const r = el('div', 'drail'); r.appendChild(el('div', 'dlogo', 'SK')); dests.forEach(([id, ic, name]) => { const b = nav(el('button', 'dr' + (id === active ? ' act' : ''), '<i>' + ic + '</i><span>' + name + '</span>')); b.onclick = () => goDest(id); r.appendChild(b); }); return r; }
  K.modes.deck = {
    chrome(root, active) { if (root.querySelector(':scope > .dshell')) return; const sh = el('div', 'dshell'), main = el('div', 'dmain2'); while (root.firstChild) main.appendChild(root.firstChild); sh.append(rail(active), main); root.appendChild(sh); root.classList.add('deck-chrome'); },
    home(root) {
      hints([['A', 'Open'], ['Y', 'Options'], ['S', 'Settings']]); S.startFn = () => K.go('settings'); S.backFn = null; document.body.classList.add('m-deck'); K.setBg('');
      const sh = el('div', 'dshell'); sh.appendChild(rail('home')); const main = el('div', 'dmain'); sh.appendChild(main); root.appendChild(sh);
      const p = S.players[0] || S.players[S.active]; const top = el('div', 'dtop'); top.innerHTML = '<div><small>' + (new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 18 ? 'Good afternoon' : 'Good evening') + '</small><h1>' + esc(p ? (p.nick || p.u) : 'SKBox') + '</h1></div>'; top.appendChild(statusIcons()); main.appendChild(top);
      const lp = lastPlayed(), card = el('div', 'dhero'); if (lp) { const img = bgFor(lp); card.style.backgroundImage = img ? 'linear-gradient(90deg,rgba(6,8,18,.92) 30%,rgba(6,8,18,.35)),url("' + img + '")' : 'linear-gradient(120deg,#16213e,#0b1020)'; card.innerHTML = '<div><small>' + (U.isRunning(lp) ? 'Running now' : 'Jump back in') + '</small><h2>' + esc(lp.name) + '</h2><p>' + esc(U.playInfo(lp)) + '</p></div>'; const pb = nav(el('button', 'btn p', U.isRunning(lp) ? '\u25B6 Resume' : '\u25B6 Play')); pb.onclick = () => U.openApp(lp); pb._onopts = () => U.appMenu(lp, 'home'); card.appendChild(pb); pb.dataset.first = ''; if (S.game) { const x = nav(el('button', 'btn danger', 'Close game')); x.onclick = () => U.closeRunning(); card.appendChild(x); } }
      else card.innerHTML = '<div><small>Welcome</small><h2>Nothing played yet</h2><p>Open the Library and press X on an app to pin it, or visit the Store.</p></div>'; main.appendChild(card);
      const grid = el('div', 'dgrid'); const list = U.tiles(); const els = list.map(a => { const t = posterTile(a); t._app = a; grid.appendChild(t); return t; }); main.appendChild(grid);
      const bar = el('div', 'dbar'); K.widgets.list().forEach(w => bar.appendChild(w)); main.appendChild(bar);
      const pbtn = card.querySelector('.btn.p'); const want = els.find(t => (t._app.id || 'lib') === S.lastTileId) || pbtn || els[0]; els.forEach(t => { t._onfocus = () => { S.lastTileId = t._app.id || 'lib'; if (!t._app.lib) K.setBg(''); }; }); ensureFocus(root, want);
      K.modeTimers = K.modeTimers || []; K.modeTimers.push(setInterval(pull, 15000));
    }
  };

  // ---------- SKBox V2: a rail on the left, a cover-flow of your games, the picked game's art as the whole backdrop ----------
  K.modes.v2 = {
    home(root) {
      hints([['A', 'Open'], ['Y', 'Options'], ['L', 'Previous'], ['R', 'Next'], ['S', 'Settings']]); S.startFn = () => K.go('settings'); S.backFn = null; document.body.classList.add('m-v2'); K.setBg('');
      const wrap = el('div', 'v2home'); root.appendChild(wrap);
      const back = el('div', 'v2back'); wrap.appendChild(back);
      // left rail
      const p = S.players[0] || S.players[S.active], rail = el('div', 'v2rail'); rail.dataset.ngroup = 'rail';
      rail.appendChild(el('div', 'v2av', esc(((p && (p.nick || p.u)) || 'S').slice(0, 1).toUpperCase())));
      [['\u2302', 'Home', 'home'], ['\u25A6', 'Library', 'library'], ['\u{1F6D2}', 'Store', 'store'], ['\u266A', 'Music', 'music'], ['\u{1F5A5}', 'Servers', 'servers'], ['\u2699', 'Settings', 'settings']].forEach(([ic, label, id]) => { const b = nav(el('button', 'v2r' + (id === 'home' ? ' sel' : ''), '<i>' + ic + '</i><span>' + label + '</span>')); b.title = label; b.onclick = () => (id === 'home' ? 0 : K.go(id)); rail.appendChild(b); });
      rail.appendChild(el('div', 'v2sp')); const pw = nav(el('button', 'v2r', '<i>\u23FB</i><span>Power</span>')); pw.onclick = () => K.go('settings', { cat: 'power' }); rail.appendChild(pw); wrap.appendChild(rail);
      // stage
      const stage = el('div', 'v2stage'); wrap.appendChild(stage);
      const top = el('div', 'v2top'); const hr = new Date().getHours(); top.innerHTML = '<div class="v2hi"><small>' + (hr < 5 ? 'Late night' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening') + '</small><b>' + esc(p ? (p.nick || p.u) : 'SKBox') + '</b></div>'; const right = el('div', 'v2right'); right.appendChild(statusIcons()); top.appendChild(right); stage.appendChild(top);
      const flow = el('div', 'v2flow'); stage.appendChild(flow);
      const info = el('div', 'v2info'); info.innerHTML = '<small class="v2tag"></small><h1 class="v2name"></h1><p class="v2meta"></p><div class="v2pills"></div>'; stage.appendChild(info);
      const tag = info.querySelector('.v2tag'), nm = info.querySelector('.v2name'), meta = info.querySelector('.v2meta'), pills = info.querySelector('.v2pills');
      const list = U.tiles(), els = list.map(a => { const t = posterTile(a); t._app = a; flow.appendChild(t); return t; });
      let sel = 0; const lp = lastPlayed(); const si = els.findIndex(t => (lp && t._app.id === lp.id) || (t._app.id || 'lib') === S.lastTileId); if (si >= 0) sel = si;
      const play = nav(el('button', 'btn p', '\u25B6 Play')), opt = nav(el('button', 'btn', 'Options')); pills.append(play, opt);
      play.onclick = () => { const a = els[sel] && els[sel]._app; if (a) (a.lib ? K.go('library') : U.openApp(a)); }; opt.onclick = () => { const t = els[sel]; if (t && t._onopts) t._onopts(); };
      function layout() {
        els.forEach((t, i) => { const d = i - sel, ab = Math.abs(d), sg = Math.sign(d), x = d === 0 ? 0 : sg * (21 + (ab - 1) * 10.5), sc = d === 0 ? 1.15 : Math.max(.62, .95 - ab * .12), ry = d === 0 ? 0 : -sg * Math.min(ab, 2) * 20;
          t.style.transform = 'translate(-50%,-50%) translateX(' + x + 'vh) rotateY(' + ry + 'deg) scale(' + sc + ')'; t.style.zIndex = String(20 - ab); t.style.opacity = ab > 4 ? '0' : String(Math.max(.25, 1 - ab * .14)); t.style.pointerEvents = ab > 4 ? 'none' : ''; t.style.filter = d === 0 ? '' : 'brightness(' + Math.max(.45, 1 - ab * .16) + ')'; t.classList.toggle('v2sel', d === 0); });
        const a = els[sel] && els[sel]._app; if (!a) return; S.lastTileId = a.id || 'lib';
        const ae = els[sel].querySelector('.art'); let bi = ''; try { bi = ae ? (ae.style.backgroundImage || getComputedStyle(ae).backgroundImage) : ''; } catch (_) {}
        back.style.backgroundImage = bi && bi.includes('url(') ? bi : ''; back.style.background = bi && bi.includes('url(') ? '' : ((ae && ae.style.background) || a.grad || 'linear-gradient(135deg,#1b2347,#0b1020)'); if (bi && bi.includes('url(')) back.style.backgroundImage = bi;
        tag.textContent = U.isRunning(a) ? 'Running now' : (S.stats && (S.stats[a.id] || {}).last ? 'Jump back in' : (a.lib ? 'Everything' : 'Selected')); nm.textContent = a.name || 'SKBox'; meta.textContent = a.lib ? 'Everything you can play or open' : U.playInfo(a);
      }
      function select(i, fo) { sel = Math.max(0, Math.min(els.length - 1, i)); layout(); if (fo !== false && els[sel]) focus(els[sel]); K.snd && K.snd.play && K.snd.play('move'); }
      els.forEach((t, i) => { t._adjust = dir => select(sel + dir); t._onfocus = () => { if (sel !== i) { sel = i; layout(); } };
        t.addEventListener('click', e => { if (i !== sel) { e.stopImmediatePropagation(); e.preventDefault(); select(i); } }, true); });
      S.bumper = a => select(sel + (a === 'prev' ? -1 : 1));
      flow.addEventListener('wheel', e => { e.preventDefault(); select(sel + (e.deltaY > 0 || e.deltaX > 0 ? 1 : -1)); }, { passive: false });
      layout(); const ws = el('div', 'v2widgets'); try { K.widgets.list().forEach(w => ws.appendChild(w)); } catch (_) {} stage.appendChild(ws);
      ensureFocus(root, els[sel] || play);
    }
  };

  // ---------- Settings: Themes ----------
  K.settingsPages.skins = pane => {
    const { toggle, saveSettings, applyTheme } = U; const h = t => pane.appendChild(el('h2', '', t)), sub = t => pane.appendChild(el('div', 'sub', t)); const cur = K.skinId(S.settings);
    h('Themes'); sub('A theme changes the whole look: colors, type, shapes and the background. SK Glass is the original and uses your own color theme and accent. Every other theme brings its own colors.');

    // ----- My looks: save the theme, colors, background and shapes you have right now, and switch between them -----
    const myBlock = () => {
      const looks = S.settings.myLooks = Array.isArray(S.settings.myLooks) ? S.settings.myLooks : [], cy = U.cyc, rw = U.row;
      pane.appendChild(el('h3', 'skmore', 'My looks')); pane.appendChild(el('div', 'sub', 'Pick a theme, a color theme, an accent and a background, tune the corners and text below, then save it as your own look and switch back to it any time.'));
      const redo = () => K.go('settings', { cat: 'skins' });
      pane.appendChild(cy('Corners', 'Sharp, soft or very round', [['', 'Theme default'], ['sharp', 'Sharp'], ['soft', 'Soft'], ['round', 'Round']], () => S.settings.radius || '', v => { S.settings.radius = v; U.saveSettings(); U.applyTheme(); }));
      pane.appendChild(cy('Text style', 'The font used for titles and text', [['', 'Theme default'], ['serif', 'Serif'], ['mono', 'Monospace'], ['display', 'Bold display']], () => S.settings.fontStyle || '', v => { S.settings.fontStyle = v; U.saveSettings(); U.applyTheme(); }));
      const snap = () => ({ skin: K.skinId(S.settings), theme: S.settings.theme || 'midnight', accent: S.settings.accent || '', bg: S.settings.bg || 'dynamic', radius: S.settings.radius || '', fontStyle: S.settings.fontStyle || '' });
      const apply = l => { S.settings.skin = l.skin; S.settings.theme = l.theme; if (l.accent) S.settings.accent = l.accent; S.settings.radius = l.radius || ''; S.settings.fontStyle = l.fontStyle || ''; U.saveSettings(); U.applyTheme(); if (l.bg) U.setBgChoice(l.bg); toast('Switched to ' + l.name); redo(); };
      const skinName = id => (K.skins.find(x => x.id === id) || { name: id }).name, bgName = id => id === 'dynamic' ? 'Dynamic' : id;
      pane.appendChild(rw('Save the current look\u2026', looks.length >= 8 ? 'You can keep up to 8 looks. Delete one first.' : 'Gives it a name so you can come back to it', '+', () => { if (looks.length >= 8) return toast('You can keep up to 8 looks'); osk({ title: 'Name this look', value: 'My look ' + (looks.length + 1), submitLabel: 'Save', onDone: v => { const name = String(v || '').trim().slice(0, 28); if (!name) return; looks.push(Object.assign({ id: 'l' + Date.now().toString(36), name }, snap())); U.saveSettings(); toast('Saved ' + name); redo(); }, onCancel: () => {} }); }));
      looks.forEach(l => { const r = rw(l.name, skinName(l.skin) + (l.skin === 'glass' ? ' \u00B7 ' + ((K.themeMeta[l.theme] || [l.theme])[0]) : '') + (l.radius ? ' \u00B7 ' + l.radius + ' corners' : '') + (l.fontStyle ? ' \u00B7 ' + l.fontStyle + ' text' : ''), 'Apply', () => apply(l));
        r._onopts = () => menu(l.name, [{ label: 'Apply', fn: () => apply(l) }, { label: 'Rename\u2026', fn: () => osk({ title: 'New name', value: l.name, submitLabel: 'Rename', onDone: v => { v = String(v || '').trim().slice(0, 28); if (v) { l.name = v; U.saveSettings(); redo(); } }, onCancel: () => {} }) }, { label: 'Update it to what I have now', fn: () => { Object.assign(l, snap()); U.saveSettings(); toast('Updated ' + l.name); redo(); } }, { label: 'Delete', fn: () => confirm('Delete ' + l.name + '?', 'This only removes the saved look.', 'Delete', () => { S.settings.myLooks = looks.filter(x => x.id !== l.id); U.saveSettings(); redo(); }, true) }, { label: 'Cancel', fn: () => {} }]); pane.appendChild(r); });
    };
    const colorBlock = () => {
    // color themes: the original Midnight/Ocean/Sakura look and more. Picking one switches to SK Glass with that color theme.
    pane.appendChild(el('h3', 'skmore', 'Color themes')); pane.appendChild(el('div', 'sub', 'These keep the SK Glass shapes and change the colors. Pick one and your accent color follows it (you can still change the accent in Display & brightness).'));
    const cg = el('div', 'skincards'), TH = K.colorThemes || {}, meta = K.themeMeta || {}, curT = S.settings.theme || 'midnight';
    Object.keys(meta).forEach(id => { const t = TH[id] || {}, bg = t['--bg'] || '#0b0f1c', pn = (t['--panel2'] || 'rgba(26,32,54,.95)'), tx = t['--text'] || '#f3f5ff', a = meta[id][1], c = nav(el('button', 'skcard' + (cur === 'glass' && curT === id ? ' sel' : '')));
      c.innerHTML = '<div class="skpv" style="background:' + bg + '"><div class="pvbar" style="background:' + pn + ';border-radius:10px;color:' + tx + '">SKBox</div><div class="pvrow"><i style="background:' + a + ';border-radius:10px"></i><i style="background:' + pn + ';border-radius:10px"></i><i style="background:' + pn + ';border-radius:10px"></i><i style="background:' + pn + ';border-radius:10px"></i></div></div><b>' + esc(meta[id][0]) + (cur === 'glass' && curT === id ? ' \u2713' : '') + '</b>';
      c.onclick = () => { S.settings.skin = 'glass'; S.settings.theme = id; S.settings.accent = a; saveSettings(); applyTheme(); toast(meta[id][0]); K.go('settings', { cat: 'skins' }); }; cg.appendChild(c); });
    pane.appendChild(cg);
    };
    myBlock();
    pane.appendChild(el('h3', 'skmore', 'Themes'));
    let grid = el('div', 'skincards'), shownMore = false; const wantUi = S.settings.uiMode === 'v2' ? 'v2' : 'v1'; K.skins.forEach((sk, ix) => { if ((sk.ui || 'v1') !== wantUi) return; if (sk.legacy && !shownMore) { shownMore = true; pane.appendChild(grid); colorBlock(); pane.appendChild(el('h3', 'skmore', 'Older looks')); pane.appendChild(el('div', 'sub', 'The first looks I made. They are rougher than the ones above. Tell me which to improve or remove.')); grid = el('div', 'skincards'); } const p = sk.pv, c = nav(el('button', 'skcard' + (cur === sk.id ? ' sel' : '')));
      c.innerHTML = '<div class="skpv" style="background:' + p.bg + ';font-family:' + p.font.replace(/"/g, "'") + '"><div class="pvbar" style="background:' + p.panel + ';border-radius:' + p.r + ';color:' + p.text + '">SKBox</div><div class="pvrow"><i style="background:' + p.a + ';border-radius:' + p.r + '"></i><i style="background:' + p.b + ';border-radius:' + p.r + '"></i><i style="background:' + p.panel + ';border-radius:' + p.r + '"></i><i style="background:' + p.panel + ';border-radius:' + p.r + '"></i></div></div><b>' + esc(sk.name) + (cur === sk.id ? ' \u2713' : '') + '</b><small>' + esc(sk.desc) + '</small>';
      c.onclick = () => { S.settings.skin = sk.id; if (sk.id === 'glass' && !S.settings.theme) S.settings.theme = 'midnight'; saveSettings(); applyTheme(); toast(sk.name); K.go('settings', { cat: 'skins' }); }; grid.appendChild(c); }); pane.appendChild(grid);

    pane.appendChild(toggle('Animated backgrounds and effects', 'Drifting lights, scanlines and moving grids. Turn off for a calmer look or to save power.', S.settings.skinFx !== false, v => { S.settings.skinFx = v; saveSettings(); applyTheme(); }));
    if (cur === 'glass') sub('Colors for SK Glass: Settings > Display & brightness (color theme, accent, wallpaper).'); else sub('This theme sets its own colors, so the accent and color theme pickers are not used while it is on.');
    ensureFocus(pane, pane.querySelector('.skcard.sel') || pane.querySelector('[data-nav]'));
  };
  // ---------- Settings: Look & modes ----------
  K.settingsPages.looks = pane => {
    const { row, cyc, toggle, saveSettings } = U; const h = t => pane.appendChild(el('h2', '', t)), sub = t => pane.appendChild(el('div', 'sub', t));
    h('Look & modes'); sub('A mode changes the whole SKBox: Home, the Library frame and the Settings frame. Switch any time; nothing is lost.');
    const cards = el('div', 'modecards'); MODES.forEach(([id, name, desc]) => { const c = nav(el('button', 'mcard' + (modeName() === id ? ' sel' : ''))); c.innerHTML = '<div class="mprev mp-' + id + '"><i></i><i></i><i></i><i></i></div><b>' + name + (modeName() === id ? ' \u2713' : '') + '</b><small>' + esc(desc) + '</small>'; c.onclick = () => setMode(id); cards.appendChild(c); }); pane.appendChild(cards);
    h2s('Loading screen'); pane.appendChild(cyc('Loading screen', 'Shown while SKBox starts and while a game launches', K.loading.styles.map(s => [s.id, s.name]), () => S.settings.loadStyle || 'orbit', v => { S.settings.loadStyle = v; saveSettings(); }));
    pane.appendChild(row('Preview the loading screen', 'See it now for a few seconds', '\u25B6', () => K.loading.preview()));
    h2s('Home widgets'); [['party', 'Party', 'Who is in your voice party'], ['servers', 'Servers', 'Minecraft servers running and players online'], ['today', 'Today', 'How long you have played today']].forEach(([k, n, d]) => pane.appendChild(toggle(n, d, on(k), v => { S.settings.widgets = Object.assign({}, S.settings.widgets, { [k]: v }); saveSettings(); })));
    h2s('SK menu'); pane.appendChild(toggle('Quick bar in the SK menu', 'Volume, screenshot and party mute buttons at the top', S.settings.menuQuick !== false, v => { S.settings.menuQuick = v; saveSettings(); }));
    h2s('Move to another PC'); sub('Saves your settings, library, play stats and collections into one file. Passwords, PINs and sign-in tokens are never included.');
    pane.appendChild(row('Export my setup', 'Saves SKBox-setup.json to your Desktop', '\u2B07', async () => { const r = await X('setupExport'); toast(r.ok ? 'Saved to your Desktop: ' + r.name : (r.error || 'Could not save')); }));
    pane.appendChild(row('Import a setup file', 'Pick a SKBox-setup.json from another PC', '\u2B06', async () => { const f = await sk.pickFile('json'); if (!f) return; const p = await X('setupPreview', { file: f }); if (!p.ok) return toast(p.error); confirm('Import this setup?', p.summary + '\nThis replaces your current settings and library. A copy of what you have now is kept on your Desktop first.', 'Import', async () => { const r = await X('setupImport', { file: f }); if (!r.ok) return toast(r.error); toast('Imported. Restarting SKBox\u2026'); setTimeout(() => X('restart'), 1200); }); }));
    function h2s(t) { pane.appendChild(el('h3', '', t)); }
    ensureFocus(pane, pane.querySelector('.mcard.sel') || pane.querySelector('[data-nav]'));
  };
  // ---------- Settings: Party ----------
  K.settingsPages.party = pane => {
    const { row, toggle, saveSettings } = U; const h = t => pane.appendChild(el('h2', '', t)), sub = t => pane.appendChild(el('div', 'sub', t)), h3 = t => pane.appendChild(el('h3', '', t));
    h('Party'); sub('Voice parties run in the background while you play. Open the SK menu (Xbox / PlayStation button) and pick Party to start or join one. Friends without SKBox can join from the web page. Voices go straight between friends; only the handshake uses a free public service.');
    pane.appendChild(row('Open my party', K.partyUI.state().status === 'in' ? 'You are in party ' + K.partyUI.state().code : 'Start or join one now', '\u{1F3A7}', () => openParty()));
    pane.appendChild(toggle('Tell me when someone joins', 'A Windows notification, also while you are in a game', S.settings.partyNotify !== false, v => { S.settings.partyNotify = v; saveSettings(); }));
    sub('Mute your party microphone anywhere, even in a game: Ctrl + Alt + Shift + V.');
    h3('Advanced: party service'); sub('By default SKBox uses the free PeerJS service to introduce friends to each other. If it is ever down or blocked, you can run your own PeerJS server and enter it here. Leave empty for the default.');
    const hostLabel = S.settings.partyHost ? S.settings.partyHost + ':' + (S.settings.partyPort || 443) + (S.settings.partyPath || '/') : 'Default (PeerJS cloud)';
    pane.appendChild(row('Server address', hostLabel, '\u270E', () => osk({ title: 'Server like party.example.com:443/', value: S.settings.partyHost ? S.settings.partyHost + ':' + (S.settings.partyPort || 443) + (S.settings.partyPath || '/') : '', submitLabel: 'Save', onDone: v => { v = (v || '').trim(); if (!v) { delete S.settings.partyHost; delete S.settings.partyPort; delete S.settings.partyPath; } else { const m = /^([a-z0-9.-]+)(?::(\d{2,5}))?(\/.*)?$/i.exec(v.replace(/^https?:\/\//i, '')); if (!m) return toast('That does not look like an address'); S.settings.partyHost = m[1]; S.settings.partyPort = +(m[2] || 443); S.settings.partyPath = m[3] || '/'; S.settings.partySecure = true; } saveSettings(); K.go('settings', { cat: 'party' }); } })));
    sub('A custom server must use https. It only affects parties you start or join from SKBox.');
    ensureFocus(pane, pane.querySelector('[data-nav]'));
  };
})();
