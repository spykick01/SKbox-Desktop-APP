// SKMusic, built into SKBox. Same account and library as the SKMusic website, designed for a controller.
// A / B select and back, LB / RB change tab, X play / pause, Y options on a song, Start jumps to Now Playing,
// Left / Right on a slider seeks or changes the volume.
(function () {
  'use strict';
  const K = window.K, { sk, S, el, esc, nav, toast, hints, focus, ensureFocus, openLayer, closeLayer, confirm, menu, osk } = K;
  const X = (n, a) => sk.extras.do(n, a), say = r => toast((r && r.error) || 'That did not work');
  const ns = n => n + (n === 1 ? ' song' : ' songs');
  const fmt = s => { s = Math.max(0, Math.floor(+s || 0)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
  const TABS = [['home', 'Home', '\u2302'], ['search', 'Search', '\u{1F50D}'], ['library', 'Library', '\u{1F4DA}'], ['radio', 'Radio', '\u{1F4FB}'], ['playing', 'Now playing', '\u25B6']];
  const COLORS = ['#ff5fa2,#ff9a5f', '#f59e0b,#ef4444', '#ef4444,#7f1d1d', '#6366f1,#0f172a', '#22d3ee,#1e3a8a', '#a78bfa,#4c1d95', '#34d399,#064e3b', '#f472b6,#831843', '#fbbf24,#78350f', '#60a5fa,#1e293b', '#fb7185,#4c0519', '#2dd4bf,#134e4a'];
  const activeUser = () => { const p = (S.players || [])[S.active] || (S.players || [])[0]; return p && p.u; };
  let np = { ok: false }, onState = null, lib = null, lastTab = 'home', lastSearch = { q: '', tracks: [], next: '', busy: false };
  try { sk.on('music:screen', err => { if (err) toast(err); K.go('music'); }); sk.on('skmusic:state', st => { np = st || np; if (onState) onState(); }); sk.on('skmusic:lib', () => { lib = null; }); } catch (_) {}
  const thumbOf = t => (t && (t.thumb || (t.id ? 'https://i.ytimg.com/vi/' + String(t.id).replace(/[^\w-]/g, '') + '/mqdefault.jpg' : ''))) || '';
  const art = (t, cls) => '<div class="' + (cls || 'mus-art') + '"' + (thumbOf(t) ? ' style="background-image:url(\'' + esc(thumbOf(t)) + '\')"' : '') + '>' + (thumbOf(t) ? '' : '\u266A') + '</div>';
  const isLoved = t => !!(lib && t && (lib.loved || []).some(x => x.id === t.id));

  K.screens.music = async function (root, d) {
    d = d || {}; let tab = d.tab || lastTab, view = null, lyr = { id: '', lines: [], synced: false }, npPane = 'lyrics', tickers = [];
    root.innerHTML = '<div class="page mus"><aside class="mus-side"><div class="mus-logo">SK<b>Music</b></div><div class="mus-tabs"></div><div class="mus-user"></div></aside><main class="mus-main"><div class="mus-body"></div></main><div class="mus-mini"></div></div>';
    const $ = s => root.querySelector(s), tabsE = $('.mus-tabs'), body = $('.mus-body'), mini = $('.mus-mini'), musEl = $('.mus'); body.dataset.ngroup = 'body'; tabsE.dataset.ngroup = 'tabs'; mini.dataset.ngroup = 'mini';
    const tabBtn = {};
    TABS.forEach(([id, label, ic]) => { const b = nav(el('button', 'mus-tab', '<i>' + ic + '</i><span>' + label + '</span>')); b.dataset.tab = id; b.onclick = () => show(id); tabBtn[id] = b; tabsE.appendChild(b); });
    // the whole screen takes its color from the album art of the song that is playing
    const accents = {}; let accFor = '';
    function accent(t) {
      const url = t && thumbOf(t); if (!url) { musEl.style.removeProperty('--ma'); accFor = ''; return; } if (accFor === url) return; accFor = url;
      if (accents[url]) { musEl.style.setProperty('--ma', accents[url]); return; }
      const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => { try { const c = document.createElement('canvas'); c.width = c.height = 16; const x = c.getContext('2d'); x.drawImage(im, 0, 0, 16, 16); const d = x.getImageData(0, 0, 16, 16).data; let r = 0, g = 0, b = 0, w = 0; for (let i = 0; i < d.length; i += 4) { const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]), sat = mx ? (mx - mn) / mx : 0, wt = .05 + sat * sat * 3 + (mx > 40 ? .1 : 0); r += d[i] * wt; g += d[i + 1] * wt; b += d[i + 2] * wt; w += wt; }
        r /= w; g /= w; b /= w; const mx = Math.max(r, g, b) / 255, mn = Math.min(r, g, b) / 255; let hh = 0, l = (mx + mn) / 2, ss = mx === mn ? 0 : (l > .5 ? (mx - mn) / (2 - mx - mn) : (mx - mn) / (mx + mn)); const dd = mx - mn; if (dd) { hh = mx === r / 255 ? ((g - b) / 255 / dd + (g < b ? 6 : 0)) : mx === g / 255 ? ((b - r) / 255 / dd + 2) : ((r - g) / 255 / dd + 4); hh *= 60; }
        const col = 'hsl(' + Math.round(hh) + ',' + Math.round(Math.max(55, Math.min(90, ss * 100 + 25))) + '%,' + Math.round(Math.max(52, Math.min(66, l * 100 + 14))) + '%)'; accents[url] = col; if (accFor === url) musEl.style.setProperty('--ma', col); } catch (_) {} }; im.src = url;
    }
    const cycle = a => { const i = TABS.findIndex(x => x[0] === tab), j = (i + (a === 'next' ? 1 : -1) + TABS.length) % TABS.length; show(TABS[j][0]); };
    S.bumper = cycle; S.startFn = () => show('playing'); S.backFn = () => { if (view) { view = null; show(tab); } else K.go('home'); };
    const hint = () => hints([['A', 'Select'], ['B', 'Back'], ['X', 'Play / pause'], ['Y', 'Options'], ['L', 'Tabs'], ['R', 'Tabs']]);
    // every focusable thing in here: X plays / pauses
    const mk = (e, o) => { nav(e); e._onalt = () => X('musToggle'); if (o) e._onopts = o; return e; };

    const user = activeUser(); $('.mus-user').textContent = user ? '@' + user : '';
    const si = user ? await X('musSignIn', { user }) : { ok: false, error: 'Sign in with an SKchat profile first. SKMusic uses your SKchat account.' };
    if (!root.isConnected) return;
    if (!si || !si.ok) {
      body.innerHTML = '<div class="mus-empty"><div class="mus-big">\u{1F3B5}</div><h2>Sign in to use SKMusic</h2><p>' + esc((si && si.error) || 'Could not sign in.') + '</p></div>';
      const b = nav(el('button', 'btn p', 'Back')); b.onclick = () => K.go('home'); body.querySelector('.mus-empty').appendChild(b); ensureFocus(root, b); hint(); return;
    }
    np = await X('musState') || np;

    async function ensureLib(force) { if (lib && !force) return lib; const r = await X('musLib', { force: !!force }); if (r && r.ok) lib = r.lib; else if (r) toast(r.error || 'Could not load your music'); return lib; }

    // ---- song actions ----
    async function playList(list, i, src, shuffle) { const r = await X('musPlay', { queue: list, start: i, src, shuffle: !!shuffle }); if (!r || !r.ok) say(r); }
    async function toPlaylist(t) {
      await ensureLib(); const items = [{ label: '\u2795 New playlist\u2026', fn: () => osk({ title: 'Playlist name', value: '', submitLabel: 'Create', onDone: async v => { if (!v || !v.trim()) return; const r = await X('musNewPlaylist', { name: v, track: t }); if (r && r.ok) { toast('Added to ' + v.trim()); lib = null; } else say(r); } }) }];
      ((lib && lib.playlists) || []).forEach(p => items.push({ label: p.name + '  \u00B7  ' + p.count, fn: async () => { const r = await X('musAddTo', { id: p.id, track: t }); if (r && r.ok) { toast('Added to ' + p.name); lib = null; } else say(r); } }));
      items.push({ label: 'Cancel', fn: () => {} }); menu('Add to playlist', items);
    }
    function songMenu(t, ctx) {
      const items = [
        { label: '\u25B6 Play now', fn: () => (ctx && ctx.list ? playList(ctx.list, ctx.i, ctx.src) : playList([t], 0, '')) },
        { label: '\u23ED Play next', fn: async () => { const r = await X('musPlayNext', { track: t }); toast(r && r.ok ? 'Plays next' : 'Could not queue it'); } },
        { label: '\u2795 Add to queue', fn: async () => { const r = await X('musAddQueue', { track: t }); toast(r && r.ok ? 'Added to the queue' : 'Could not queue it'); } },
        { label: (isLoved(t) ? '\u{1F494} Remove from loved' : '\u2665 Love this song'), fn: async () => { const r = await X('musLove', { track: t }); if (r && r.ok) { lib = null; await ensureLib(true); toast(isLoved(t) ? 'Loved' : 'Removed from loved'); if (view && view.id === 'loved') openPlaylist('loved'); } else say(r); } },
        { label: '\u{1F4C1} Add to a playlist\u2026', fn: () => toPlaylist(t) },
        { label: '\u{1F4FB} Start a radio like this', fn: async () => { toast('Starting a radio\u2026'); const r = await X('musSimilar', { track: t }); if (!r || !r.ok) say(r); } }
      ];
      if (ctx && ctx.remove) items.push({ label: '\u{1F5D1} Remove from this list', fn: async () => { const r = await X('musRemoveFrom', { id: ctx.remove, trackId: t.id }); if (r && r.ok) { lib = null; openPlaylist(ctx.remove); } else say(r); } });
      items.push({ label: 'Cancel', fn: () => {} }); menu(t.title.slice(0, 60), items);
    }
    function songRow(t, list, i, src, extra) {
      const r = mk(el('button', 'mus-row', art(t, 'mus-th') + '<div class="mus-rt"><b>' + (np.track && np.track.id === t.id ? '<span class="mus-eq' + (np.playing ? '' : ' off') + '"><i></i><i></i><i></i></span>' : '') + esc(t.title) + '</b><small>' + esc(t.artist) + '</small></div><div class="mus-rd">' + (isLoved(t) ? '<span class="mus-heart">\u2665</span> ' : '') + (t.dur ? fmt(t.dur) : '') + '</div>'), () => songMenu(t, Object.assign({ list, i, src }, extra || {})));
      if (np.track && np.track.id === t.id) r.classList.add('now');
      r.onclick = () => playList(list, i, src); return r;
    }
    function card(title, sub, img, fn, grad, o) {
      const c = mk(el('button', 'mus-card', '<div class="mus-cimg"' + (img ? ' style="background-image:url(\'' + esc(img) + '\')"' : grad ? ' style="background:linear-gradient(135deg,' + grad + ')"' : '') + '>' + (img ? '' : '<span>\u266A</span>') + '</div><b>' + esc(title) + '</b><small>' + esc(sub || '') + '</small>'), o); c.onclick = fn; return c;
    }
    const section = (t, sub) => { const h = el('div', 'mus-sec', '<h3>' + esc(t) + '</h3>' + (sub ? '<span>' + esc(sub) + '</span>' : '')); body.appendChild(h); return h; };
    const grid = () => { const g = el('div', 'mus-grid'); body.appendChild(g); return g; };
    const note = t => body.appendChild(el('p', 'sub', t));

    // ---- tabs ----
    async function show(t) {
      tickers.forEach(clearInterval); tickers = []; tab = t; lastTab = t; view = null; Object.values(tabBtn).forEach(b => b.classList.toggle('sel', b.dataset.tab === t)); body.innerHTML = ''; body.scrollTop = 0;
      mini.style.display = t === 'playing' ? 'none' : ''; hint();
      const draw = { home: drawHome, search: drawSearch, library: drawLibrary, radio: drawRadio, playing: drawPlaying }[t]; await draw();
      if (root.isConnected && !K.current()?.closest?.('.mus-body')) { const f = body.querySelector('[data-nav]') || tabBtn[t]; if (f) ensureFocus(root, f); }
      paintMini();
    }
    async function drawHome() {
      await ensureLib(true); if (!lib) { note('Could not load your music. Check your internet.'); return; }
      const hr = new Date().getHours(), who = (S.players[S.active] || S.players[0] || {}).nick || user; const gr = el('div', 'mus-greet', '<small>SKMusic</small><h1>' + (hr < 5 ? 'Late night' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening') + ', ' + esc(who) + '</h1>'); body.appendChild(gr);
      const top = el('div', 'mus-hero'); body.appendChild(top); const pool = [].concat(lib.history || [], lib.loved || []).filter(t => thumbOf(t)); const mos = l => '<div class="mus-mosaic">' + [0, 1, 2, 3].map(i => '<i' + (l[i] ? ' style="background-image:url(\'' + esc(thumbOf(l[i])) + '\')"' : '') + '></i>').join('') + '</div>';
      const mix = mk(el('button', 'mus-herobtn', mos(pool.slice(0, 4)) + '<div><b>Daily Mix</b><small>A shuffled mix from songs you love and play</small></div>')); mix.onclick = async () => { toast('Making your mix\u2026'); const r = await X('musDaily'); if (!r || !r.ok) say(r); };
      const lv = mk(el('button', 'mus-herobtn alt', ((lib.loved || []).filter(t => thumbOf(t)).length ? mos((lib.loved || []).filter(t => thumbOf(t)).slice(0, 4)) : '<span class="gl">\u2665</span>') + '<div><b>Shuffle loved songs</b><small>' + ns((lib.loved || []).length) + '</small></div>')); lv.onclick = () => (lib.loved || []).length ? playList(lib.loved, 0, 'Loved songs', true) : toast('Love a few songs first');
      top.append(mix, lv);
      const rec = (lib.history || []).slice(0, 12);
      if (rec.length) { section('Jump back in', 'recently played'); const g = grid(); rec.forEach((t, i) => g.appendChild(card(t.title, t.artist, thumbOf(t), () => playList(rec, i, 'Recently played'), null, () => songMenu(t, { list: rec, i, src: 'Recently played' })))); }
      const lov = (lib.loved || []).slice(0, 12);
      if (lov.length) { section('Loved songs', ns((lib.loved || []).length)); const g = grid(); lov.forEach((t, i) => g.appendChild(card(t.title, t.artist, thumbOf(t), () => playList(lib.loved, i, 'Loved songs'), null, () => songMenu(t, { list: lib.loved, i, src: 'Loved songs' })))); }
      if ((lib.playlists || []).length) { section('Your playlists'); const g = grid(); lib.playlists.forEach(p => g.appendChild(card(p.name, ns(p.count), p.cover, () => { show('library').then(() => openPlaylist(p.id)); }))); }
      if (!rec.length && !lov.length && !(lib.playlists || []).length) note('Nothing here yet. Search for a song, or start a radio, and your music shows up here and on the SKMusic website.');
    }
    async function runSearch(q) {
      q = (q || '').trim(); if (!q) return; lastSearch = { q, tracks: [], next: '', busy: true }; await drawSearch(); const r = await X('musSearch', { q });
      lastSearch.busy = false; if (!r || !r.ok) { lastSearch.err = (r && r.error) || 'Search failed'; } else { lastSearch.tracks = r.tracks; lastSearch.next = r.next || ''; lastSearch.err = ''; }
      if (tab === 'search') { await drawSearch(); const f = body.querySelector('.mus-row'); if (f) ensureFocus(root, f); }
    }
    async function drawSearch() {
      body.innerHTML = ''; await ensureLib();
      const sb = mk(el('button', 'mus-searchbar', '<span>\u{1F50D}</span><b>' + esc(lastSearch.q || 'Search songs and artists') + '</b><small>Press A to type</small>')); sb.onclick = () => osk({ title: 'Search SKMusic', value: lastSearch.q, submitLabel: 'Search', onDone: v => runSearch(v) }); body.appendChild(sb);
      if (lastSearch.busy) return note('Searching\u2026');
      if (lastSearch.err) note(lastSearch.err);
      if (!lastSearch.q && lib && (lib.searchHist || []).length) { section('Recent searches'); const g = el('div', 'gchips'); lib.searchHist.slice(0, 10).forEach(s => { const c = mk(el('button', 'btn', s)); c.onclick = () => runSearch(s); g.appendChild(c); }); body.appendChild(g); }
      const list = lastSearch.tracks; list.forEach((t, i) => body.appendChild(songRow(t, list, i, 'Search: ' + lastSearch.q)));
      if (lastSearch.next) { const more = mk(el('button', 'btn', 'Load more')); more.onclick = async () => { const r = await X('musSearch', { q: lastSearch.q, pageToken: lastSearch.next }); if (r && r.ok) { lastSearch.tracks = lastSearch.tracks.concat(r.tracks); lastSearch.next = r.next || ''; await drawSearch(); } else say(r); }; body.appendChild(more); }
      if (lastSearch.q && !list.length && !lastSearch.busy && !lastSearch.err) note('No songs found.');
    }
    async function drawLibrary() {
      await ensureLib(true); if (!lib) return note('Could not load your library.');
      const nb = mk(el('button', 'btn p', '\u2795 New playlist')); nb.onclick = () => osk({ title: 'Playlist name', value: '', submitLabel: 'Create', onDone: async v => { if (!v || !v.trim()) return; const r = await X('musNewPlaylist', { name: v }); if (r && r.ok) { lib = null; show('library'); } else say(r); } }); body.appendChild(nb);
      const g = grid();
      g.appendChild(card('Loved songs', ns((lib.loved || []).length), ((lib.loved || [])[0] || {}).thumb, () => openPlaylist('loved'), '#ff5fa2,#7c3aed'));
      g.appendChild(card('Recently played', ns((lib.history || []).length), ((lib.history || [])[0] || {}).thumb, () => openPlaylist('history'), '#22d3ee,#1e3a8a'));
      (lib.playlists || []).forEach(p => g.appendChild(card(p.name, ns(p.count), p.cover, () => openPlaylist(p.id), null, () => playlistMenu(p))));
    }
    function playlistMenu(p) {
      menu(p.name, [{ label: 'Open', fn: () => openPlaylist(p.id) }, { label: 'Rename\u2026', fn: () => osk({ title: 'Rename playlist', value: p.name, submitLabel: 'Save', onDone: async v => { if (!v || !v.trim()) return; const r = await X('musRename', { id: p.id, name: v }); if (r && r.ok) { lib = null; show('library'); } else say(r); } }) },
        { label: 'Delete playlist\u2026', fn: () => confirm('Delete ' + p.name + '?', 'The songs themselves stay in SKMusic. This only removes the playlist.', async () => { const r = await X('musDeletePlaylist', { id: p.id }); if (r && r.ok) { lib = null; show('library'); } else say(r); }) }, { label: 'Cancel', fn: () => {} }]);
    }
    async function openPlaylist(id) {
      const r = await X('musPlaylist', { id }); if (!r || !r.ok) return say(r); view = { id }; body.innerHTML = ''; body.scrollTop = 0; await ensureLib();
      body.appendChild(el('h2', 'mus-h2', esc(r.name) + ' <small>' + ns(r.tracks.length) + '</small>'));
      const bar = el('div', 'btnrow'), play = mk(el('button', 'btn p', '\u25B6 Play')), shuf = mk(el('button', 'btn', '\u{1F500} Shuffle')); play.onclick = () => r.tracks.length ? playList(r.tracks, 0, r.name) : toast('Nothing in it yet'); shuf.onclick = () => r.tracks.length ? playList(r.tracks, 0, r.name, true) : toast('Nothing in it yet'); bar.append(play, shuf);
      if (id !== 'loved' && id !== 'history') { const ob = mk(el('button', 'btn', 'Options')); ob.onclick = () => playlistMenu({ id, name: r.name, count: r.tracks.length }); bar.appendChild(ob); }
      if (id === 'history' && r.tracks.length) { const cl = mk(el('button', 'btn', 'Clear')); cl.onclick = () => confirm('Clear recently played?', 'This clears the list here and on the website.', async () => { await X('musClearHistory'); lib = null; openPlaylist('history'); }); bar.appendChild(cl); }
      body.appendChild(bar); r.tracks.forEach((t, i) => body.appendChild(songRow(t, r.tracks, i, r.name, { remove: id === 'history' ? null : id })));
      if (!r.tracks.length) note('Nothing here yet.'); ensureFocus(root, play);
    }
    async function drawRadio() {
      const g0 = await X('musGenres'); const names = (g0 && g0.genres) || [];
      const top = el('div', 'mus-hero'); body.appendChild(top);
      const mix = mk(el('button', 'mus-herobtn', '<span class="gl">\u2600</span><div><b>Daily Mix</b><small>From your own songs</small></div>')); mix.onclick = async () => { toast('Making your mix\u2026'); const r = await X('musDaily'); if (!r || !r.ok) say(r); };
      const own = mk(el('button', 'mus-herobtn alt', '<span class="gl">\u{1F4FB}</span><div><b>Start your own radio</b><small>Type an artist, song or mood</small></div>')); own.onclick = () => osk({ title: 'Radio for\u2026', value: '', submitLabel: 'Start', onDone: async v => { if (!v || !v.trim()) return; toast('Starting a radio\u2026'); const r = await X('musRadio', { name: v.trim() }); if (!r || !r.ok) say(r); } });
      top.append(mix, own); section('Genre radios'); const g = grid();
      names.forEach((n, i) => g.appendChild(card(n, 'radio', '', async () => { toast(n + ' radio'); const r = await X('musRadio', { name: n }); if (!r || !r.ok) say(r); }, COLORS[i % COLORS.length])));
    }
    async function drawPlaying() {
      await ensureLib(); const t = np.track;
      if (!t) { body.appendChild(el('div', 'mus-empty', '<div class="mus-big">\u{1F3B5}</div><h2>Nothing playing</h2><p>Pick a song from Search or Library, or start a radio.</p>')); const b = mk(el('button', 'btn p', 'Start a radio')); b.onclick = () => show('radio'); body.querySelector('.mus-empty').appendChild(b); return; }
      const wrap = el('div', 'mus-np'); body.appendChild(wrap);
      wrap.innerHTML = '<div class="mus-npbg"></div><div class="mus-npleft"><div class="mus-vinyl"><div class="mus-disc"></div><div class="mus-bigart"></div></div><div class="mus-npt"><b></b><small></small><em></em></div></div><div class="mus-npright"></div>';
      const left = wrap.querySelector('.mus-npleft'), right = wrap.querySelector('.mus-npright');
      const prog = mk(el('div', 'mus-prog', '<span class="pt">0:00</span><div class="bar"><i></i></div><span class="pd">0:00</span>')); prog._adjust = dir => X('musSeekBy', { d: dir * 10 }); prog.onclick = () => X('musToggle'); left.appendChild(prog);
      const ctl = el('div', 'mus-ctl'); left.appendChild(ctl);
      const cb = (label, fn, cls) => { const b = mk(el('button', 'mus-cb ' + (cls || ''), label)); b.onclick = fn; ctl.appendChild(b); return b; };
      const bShuf = cb('\u{1F500}', () => X('musShuffle'), 'sh'), bPrev = cb('\u23EE', () => X('musPrev')), bPlay = cb('\u23EF', () => X('musToggle'), 'big'), bNext = cb('\u23ED', () => X('musNext')), bLoop = cb('\u{1F501}', () => X('musLoop'), 'lp'), bLove = cb('\u2665', async () => { const r = await X('musLove'); if (r && r.ok) { lib = null; await ensureLib(true); paintNP(); } else say(r); }, 'lv');
      const vol = mk(el('div', 'mus-vol', '<span>\u{1F50A}</span><div class="bar"><i></i></div><span class="vv"></span>')); vol._adjust = dir => X('musVol', { v: (np.vol == null ? 80 : np.vol) + dir * 5 }); vol.onclick = () => X('musVol', { v: np.vol > 0 ? 0 : 80 }); left.appendChild(vol);
      const tabsR = el('div', 'mus-ptabs'), tl = mk(el('button', 'mus-ptab', 'Lyrics')), tq = mk(el('button', 'mus-ptab', 'Queue')); tl.onclick = () => { npPane = 'lyrics'; paintRight(); }; tq.onclick = () => { npPane = 'queue'; paintRight(); }; tabsR.append(tl, tq); right.appendChild(tabsR);
      const rbody = el('div', 'mus-pbody'); right.appendChild(rbody);
      async function paintRight() {
        tl.classList.toggle('sel', npPane === 'lyrics'); tq.classList.toggle('sel', npPane === 'queue'); rbody.innerHTML = '';
        if (npPane === 'queue') { const q = await X('musQueue'); const list = (q && q.list) || []; rbody.appendChild(el('p', 'sub', esc(q && q.src ? 'From ' + q.src : 'Queue') + ' \u00B7 ' + ns(list.length))); list.forEach((x, i) => { const r = mk(el('button', 'mus-row' + (i === q.idx ? ' now' : ''), art(x, 'mus-th') + '<div class="mus-rt"><b>' + esc(x.title) + '</b><small>' + esc(x.artist) + '</small></div><div class="mus-rd">' + (x.dur ? fmt(x.dur) : '') + '</div>'), () => songMenu(x, { list, i, src: q.src })); r.onclick = () => X('musJump', { idx: i }); rbody.appendChild(r); if (i === q.idx) setTimeout(() => { try { r.scrollIntoView({ block: 'center' }); } catch (_) {} }, 30); }); return; }
        if (lyr.id !== t.id) { rbody.appendChild(el('p', 'sub', 'Looking for lyrics\u2026')); const id = np.track && np.track.id; const r = await X('musLyrics', { track: np.track }); if (!np.track || np.track.id !== id) return; lyr = { id, lines: (r && r.lines) || [], synced: !!(r && r.synced) }; rbody.innerHTML = ''; }
        if (!lyr.lines.length) { rbody.appendChild(el('p', 'sub', 'No lyrics found for this song.')); return; }
        const box = el('div', 'mus-lyr'); lyr.lines.forEach((l, i) => { const p = el('p', '', esc(l.text) || '\u266A'); p.dataset.i = i; box.appendChild(p); }); rbody.appendChild(box);
      }
      function paintNP() {
        const s = np; if (!s.track) return; wrap.querySelector('.mus-npt b').textContent = s.track.title; wrap.querySelector('.mus-npt small').textContent = s.track.artist; wrap.querySelector('.mus-npt em').textContent = (s.src ? s.src : '') + (s.radio && !/radio|mix/i.test(s.src || '') ? ' \u00B7 ' + s.radio : '');
        const img = thumbOf(s.track) ? 'url("' + thumbOf(s.track).replace(/"/g, '') + '")' : ''; wrap.querySelector('.mus-bigart').style.backgroundImage = img; wrap.classList.toggle('playing', !!s.playing); wrap.querySelector('.mus-npbg').style.backgroundImage = img;
        bPlay.textContent = s.playing ? '\u23F8' : '\u25B6'; bShuf.classList.toggle('on', !!s.shuffle); bLoop.classList.toggle('on', s.loop !== 'off'); bLoop.textContent = s.loop === 'one' ? '\u{1F502}' : '\u{1F501}'; bLove.classList.toggle('on', !!s.loved || isLoved(s.track));
        const d = s.d || s.track.dur || 0; prog.querySelector('.pt').textContent = fmt(s.t); prog.querySelector('.pd').textContent = fmt(d); prog.querySelector('i').style.width = (d ? Math.min(100, s.t / d * 100) : 0) + '%'; vol.querySelector('i').style.width = (s.vol == null ? 80 : s.vol) + '%'; vol.querySelector('.vv').textContent = (s.vol == null ? 80 : s.vol);
        if (npPane === 'lyrics' && lyr.synced && lyr.id === s.track.id) { let cur = -1; for (let i = 0; i < lyr.lines.length; i++) { if (lyr.lines[i].t <= s.t + 0.25) cur = i; else break; } const ps = rbody.querySelectorAll('.mus-lyr p'); ps.forEach((p, i) => p.classList.toggle('cur', i === cur)); const c = ps[cur]; if (c && wrap._lastCur !== cur) { wrap._lastCur = cur; try { c.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (_) {} } }
      }
      wrap._paint = paintNP; paintNP(); paintRight(); ensureFocus(root, bPlay);
      const lastId = { v: t.id }; wrap._check = () => { if (np.track && np.track.id !== lastId.v) { lastId.v = np.track.id; wrap._lastCur = -1; paintRight(); } };
    }
    // the dock at the bottom is built once and only updated, so the controller focus never gets lost
    mini.innerHTML = '<div class="mus-th"></div><div class="mus-rt"><b></b><small></small></div><div class="mus-mbar"><i></i></div><div class="mus-rd"></div><div class="mus-mc"></div>';
    { const mc = mini.querySelector('.mus-mc'), mb = (ic, fn, cls) => { const b = mk(el('button', cls || '', ic)); b.onclick = fn; mc.appendChild(b); return b; };
      mini._prev = mb('\u23EE', () => X('musPrev')); mini._play = mb('\u25B6', () => X('musToggle'), 'main'); mini._next = mb('\u23ED', () => X('musNext'));
      mini._love = mb('\u2665', async () => { const r = await X('musLove'); if (r && r.ok) { lib = null; await ensureLib(true); paintMini(); } else say(r); });
      mini.onclick = e => { if (!e.target.closest('button')) show('playing'); }; }
    function paintMini() {
      if (tab === 'playing') return; const s = np, th = mini.querySelector('.mus-th'), b = mini.querySelector('.mus-rt b'), sm = mini.querySelector('.mus-rt small'), bar = mini.querySelector('.mus-mbar'), rd = mini.querySelector('.mus-rd');
      if (!s.track) { th.style.backgroundImage = ''; th.textContent = '\u266A'; b.textContent = 'Nothing playing'; sm.textContent = 'Pick a song, or start a radio'; bar.style.visibility = 'hidden'; rd.textContent = ''; mini._play.textContent = '\u25B6'; return; }
      const d = s.d || s.track.dur || 0; th.style.backgroundImage = thumbOf(s.track) ? 'url("' + thumbOf(s.track).replace(/"/g, '') + '")' : ''; th.textContent = thumbOf(s.track) ? '' : '\u266A'; b.textContent = s.track.title; sm.textContent = s.track.artist + (s.playing ? '' : ' \u00B7 paused'); bar.style.visibility = ''; bar.firstChild.style.width = (d ? Math.min(100, s.t / d * 100) : 0) + '%'; rd.textContent = fmt(s.t) + ' / ' + fmt(d);
      mini._play.textContent = s.playing ? '\u23F8' : '\u25B6'; mini._love.style.color = (s.loved || isLoved(s.track)) ? '#ff5fa2' : '';
    }
    onState = () => {
      if (!root.isConnected) { onState = null; return; } accent(np.track); paintMini(); const w = body.querySelector('.mus-np'); if (w && w._paint) { w._check && w._check(); w._paint(); }
      if (np.err && np._shownErr !== np.err) { np._shownErr = np.err; toast(np.err); }
    };
    accent(np.track); await show(tab);
  };
})();
