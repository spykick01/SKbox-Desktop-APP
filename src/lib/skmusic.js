// SKMusic inside SKBox: its own player, not the website in a window.
// It is connected to the same account and the same cloud library as the SKMusic website
// (Firestore document userData/<you>/music/state), so playlists, loved songs and history are shared both ways.
// Playback uses a hidden YouTube player (the same source the website uses). No account data leaves this PC except to Google/Firebase.
const http = require('http');
const path = require('path');

const FB = { apiKey: 'AIzaSyAm2A3omt2z1dnK2Z_TdwPk1GTYuYQYdUQ', project: 'sksmpmc-e4682' };   // the website's public web config
// the same public YouTube key the SKMusic website falls back to; an account's own key (saved on the website) wins, and Settings can override it
const DEFAULT_YT = 'AIzaSyChmveGV5qrFkej4QMakn8YmjOdnr7tvxY';
const EMAIL = u => String(u || '').toLowerCase() + '@users.sksmpmc.local';
const GENRES = { Pop: ['pop hits', 'new pop songs'], 'Hip-Hop': ['hip hop hits', 'best rap songs'], Rock: ['rock hits', 'best rock songs'], Metal: ['metal songs', 'best metal tracks'], Chill: ['chill music', 'lofi chill songs'], Lofi: ['lofi hip hop', 'lofi beats'], Electronic: ['electronic music hits', 'edm hits'], Country: ['country hits', 'best country songs'], 'R&B': ['r&b hits', 'best r&b songs'], Jazz: ['jazz classics', 'smooth jazz'], Classical: ['classical music', 'best classical pieces'], Anime: ['anime openings', 'anime songs'], Gaming: ['video game music', 'gaming soundtrack'], Workout: ['workout music', 'gym motivation songs'], Party: ['party songs', 'dance hits'], Indie: ['indie songs', 'indie hits'] };

// ---------- Firestore REST value conversion ----------
function toFS(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFS) } };
  if (typeof v === 'object') { const f = {}; Object.keys(v).forEach(k => { if (v[k] !== undefined) f[k] = toFS(v[k]); }); return { mapValue: { fields: f } }; }
  return { nullValue: null };
}
function fromFS(x) {
  if (!x || typeof x !== 'object') return null;
  if ('stringValue' in x) return x.stringValue; if ('integerValue' in x) return Number(x.integerValue); if ('doubleValue' in x) return x.doubleValue; if ('booleanValue' in x) return x.booleanValue;
  if ('nullValue' in x) return null; if ('timestampValue' in x) return x.timestampValue;
  if ('arrayValue' in x) return (x.arrayValue.values || []).map(fromFS);
  if ('mapValue' in x) { const o = {}, f = x.mapValue.fields || {}; Object.keys(f).forEach(k => { o[k] = fromFS(f[k]); }); return o; }
  return null;
}
const fieldsOf = obj => { const f = {}; Object.keys(obj).forEach(k => { if (obj[k] !== undefined) f[k] = toFS(obj[k]); }); return f; };
const objOf = fields => { const o = {}; Object.keys(fields || {}).forEach(k => { o[k] = fromFS(fields[k]); }); return o; };

// ---------- small helpers ----------
const dec = s => String(s == null ? '' : s).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const parseDur = iso => { const m = String(iso || '').match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/); return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0; };
const isShort = (t, d) => (d > 0 && d < 45) || /#shorts?\b/i.test(t || '');
const cleanTrack = t => t && t.id ? { id: String(t.id), title: String(t.title || '').slice(0, 200), artist: String(t.artist || '').slice(0, 120), thumb: String(t.thumb || ('https://i.ytimg.com/vi/' + String(t.id).replace(/[^\w-]/g, '') + '/mqdefault.jpg')).slice(0, 400), dur: +t.dur || 0, dz: t.dz ? String(t.dz) : undefined, aid: +t.aid || undefined, album: t.album ? String(t.album).slice(0, 120) : undefined } : null;
function parseLrc(txt) {
  const out = []; String(txt || '').split(/\r?\n/).forEach(l => { const m = l.match(/^((?:\[\d+:\d+(?:\.\d+)?\])+)\s*(.*)$/); if (!m) return; const text = m[2].trim(); m[1].replace(/\[(\d+):(\d+(?:\.\d+)?)\]/g, (_x, a, b) => { out.push({ t: +a * 60 + parseFloat(b), text }); return ''; }); });
  return out.sort((a, b) => a.t - b.t);
}

const PLAYER_HTML = `<!doctype html><meta charset="utf-8"><title>SKMusic player</title><body style="margin:0;background:#000"><div id="p"></div>
<script src="https://www.youtube.com/iframe_api"></script>
<script>
var pl=null,ready=false,pend=null,want=null;
function onYouTubeIframeAPIReady(){pl=new YT.Player('p',{width:'320',height:'180',playerVars:{autoplay:1,controls:0,disablekb:1,fs:0,iv_load_policy:3,rel:0,playsinline:1,origin:location.origin},events:{onReady:function(){ready=true;skplayer.event('ready');if(pend){pl.loadVideoById(pend.id,pend.t||0);if(pend.v!=null)pl.setVolume(pend.v);pend=null;}},onStateChange:function(e){skplayer.event('state',e.data);},onError:function(e){var v='';try{v=pl.getVideoData().video_id}catch(x){}skplayer.event('error',{c:e.data,v:v});}}});}
window.skp={load:function(id,t,v){if(!ready){pend={id:id,t:t,v:v};return;}pl.loadVideoById(id,t||0);if(v!=null)pl.setVolume(v);},play:function(){ready&&pl.playVideo();},pause:function(){ready&&pl.pauseVideo();},seek:function(s){ready&&pl.seekTo(s,true);},vol:function(v){ready&&pl.setVolume(v);},stop:function(){ready&&pl.stopVideo();}};
setInterval(function(){if(ready&&pl.getCurrentTime){skplayer.event('tick',{t:pl.getCurrentTime(),d:pl.getDuration(),s:pl.getPlayerState()});}},500);
</script>`;

function create(ctx) {
  const ym = require('./ytmatch').create({ fetch: ctx.fetch });
  const doFetch = (...a) => (ctx.fetch || fetch)(...a);
  const now = () => Date.now();
  let user = '', tok = null, lib = null, libTime = '', libAt = 0, apiKey = '', savingQ = Promise.resolve(), lastErr = '';
  const q = { list: [], idx: -1, order: [], shuffle: false, loop: 'off', src: '' };
  const P = { playing: false, t: 0, d: 0, vol: 80, track: null, state: -1, buffering: false, errors: 0, loaded: false };
  let playerWin = null, server = null, port = 0, playerReady = false, lastSend = 0, histT = null, radioName = '';

  const pub = () => ({ ok: true, ready: true, signedIn: !!tok, user, track: P.track, playing: P.playing, t: P.t, d: P.d, vol: P.vol, shuffle: q.shuffle, loop: q.loop, idx: q.idx, count: q.list.length, radio: radioName, src: q.src, err: lastErr, loved: !!(P.track && lib && (lib.loved || []).some(x => x.id === P.track.id)) });
  const emit = (force) => { const t = now(); if (!force && t - lastSend < 450) return; lastSend = t; try { ctx.send && ctx.send('skmusic:state', pub()); } catch {} };

  // ---------- account ----------
  async function signIn(u, p) {
    u = String(u || '').trim(); if (!u || !p) return { ok: false, error: 'Sign in with an SKchat profile first.' };
    try {
      const r = await doFetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + FB.apiKey, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: EMAIL(u), password: p, returnSecureToken: true }) });
      const j = await r.json(); if (!r.ok || j.error) { const m = (j.error && j.error.message) || ''; return { ok: false, error: /INVALID|PASSWORD|EMAIL_NOT_FOUND|CREDENTIAL/i.test(m) ? 'The SKchat account did not accept that password.' : 'Could not sign in: ' + (m || r.status) }; }
      tok = { id: j.idToken, refresh: j.refreshToken, exp: now() + (+j.expiresIn || 3600) * 1000, uid: j.localId }; user = u; lib = null; lastErr = ''; return { ok: true };
    } catch (e) { return { ok: false, error: 'No connection. Check your internet.' }; }
  }
  async function token() {
    if (!tok) throw new Error('Not signed in');
    if (tok.exp - now() > 60000) return tok.id;
    const r = await doFetch('https://securetoken.googleapis.com/v1/token?key=' + FB.apiKey, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(tok.refresh) });
    const j = await r.json(); if (!r.ok || !j.id_token) throw new Error('Sign-in expired'); tok = { id: j.id_token, refresh: j.refresh_token || tok.refresh, exp: now() + (+j.expires_in || 3600) * 1000, uid: j.user_id || tok.uid }; return tok.id;
  }
  const docUrl = () => 'https://firestore.googleapis.com/v1/projects/' + FB.project + '/databases/(default)/documents/userData/' + encodeURIComponent(user) + '/music/state';
  async function getState() {
    const r = await doFetch(docUrl(), { headers: { Authorization: 'Bearer ' + await token() } });
    if (r.status === 404) return { data: {}, time: '' };
    const j = await r.json(); if (!r.ok) throw new Error((j.error && j.error.message) || 'Could not read your music');
    return { data: objOf(j.fields), time: j.updateTime || '' };
  }
  async function putState(data, time) {
    let url = docUrl(); if (time) url += '?currentDocument.updateTime=' + encodeURIComponent(time); else url += '';
    const r = await doFetch(url, { method: 'PATCH', headers: { Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: fieldsOf(data) }) });
    const j = await r.json().catch(() => ({})); if (r.status === 409 || r.status === 400 && /precondition/i.test(JSON.stringify(j))) { const e = new Error('conflict'); e.conflict = true; throw e; }
    if (!r.ok) throw new Error((j.error && j.error.message) || 'Could not save your music'); return j.updateTime || '';
  }
  const withThumb = t => (t && t.id && !t.thumb ? Object.assign({}, t, { thumb: 'https://i.ytimg.com/vi/' + String(t.id).replace(/[^\w-]/g, '') + '/mqdefault.jpg' }) : t);
  const norm = d => { d = d || {}; ['loved', 'history'].forEach(k => { if (Array.isArray(d[k])) d[k] = d[k].map(withThumb); }); (Array.isArray(d.playlists) ? d.playlists : []).forEach(p => { if (p && Array.isArray(p.tracks)) p.tracks = p.tracks.map(withThumb); }); ['playlists', 'loved', 'history', 'radios', 'searchHist', 'folders'].forEach(k => { if (!Array.isArray(d[k])) d[k] = []; }); if (!d.counts || typeof d.counts !== 'object') d.counts = {}; return d; };
  async function load(force) {
    if (!tok) return { ok: false, error: 'Sign in first.' };
    if (lib && !force && now() - libAt < 20000) return { ok: true, lib };
    try { const g = await getState(); lib = norm(g.data); libTime = g.time; libAt = now(); if (lib.apiKey && !apiKey) apiKey = lib.apiKey; return { ok: true, lib }; } catch (e) { return { ok: false, error: 'Could not load your music: ' + e.message }; }
  }
  // read the newest copy, change it, write it back; if the website saved in between, do it again on top of theirs
  function mutate(fn) {
    const run = async () => {
      for (let i = 0; i < 4; i++) {
        const g = await getState(), d = norm(g.data); const res = fn(d); if (res === false) return { ok: true, lib: d };
        d.at = now(); d.dev = 'skbox';
        try { libTime = await putState(d, g.time); lib = d; libAt = now(); try { ctx.send && ctx.send('skmusic:lib', { at: libAt }); } catch {} return { ok: true, lib: d, res }; } catch (e) { if (!e.conflict) throw e; }
      }
      throw new Error('Your music changed on another device. Try again.');
    };
    const p = savingQ.then(run, run); savingQ = p.catch(() => {}); return p.catch(e => ({ ok: false, error: e.message }));
  }

  // ---------- search ----------
  async function ytSearch(qs, opt) {
    opt = opt || {}; if (!lib && tok) await load();
    const k2 = (ctx.apiKeyOverride && ctx.apiKeyOverride()) || (lib && lib.apiKey) || apiKey || DEFAULT_YT;
    let url = 'https://www.googleapis.com/youtube/v3/search?part=snippet&maxResults=' + (opt.max || 25) + '&type=video&videoCategoryId=10&videoEmbeddable=true&key=' + k2 + '&q=' + encodeURIComponent(qs); if (opt.pageToken) url += '&pageToken=' + encodeURIComponent(opt.pageToken);
    try {
      const r = await doFetch(url), j = await r.json(); if (j.error) return { ok: false, error: /quota/i.test(j.error.message || '') ? 'Search is out of its daily allowance. Your library still works.' : 'Search failed: ' + (j.error.message || r.status) };
      const items = (j.items || []).filter(i => i.id && i.id.videoId), ids = items.map(i => i.id.videoId).join(',');
      let dm = {}; if (ids) { const r2 = await doFetch('https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=' + ids + '&key=' + k2), j2 = await r2.json(); (j2.items || []).forEach(it => { dm[it.id] = parseDur(it.contentDetails && it.contentDetails.duration); }); }
      const tracks = []; items.forEach(it => { const id = it.id.videoId, d = dm[id] || 0, ti = dec(it.snippet.title); if (isShort(ti, d)) return; tracks.push({ id, title: ti, artist: dec(it.snippet.channelTitle).replace(/\s*-\s*Topic$/i, ''), thumb: ((it.snippet.thumbnails || {}).medium || (it.snippet.thumbnails || {}).default || {}).url || '', dur: d }); });
      return { ok: true, tracks, next: j.nextPageToken || '' };
    } catch (e) { return { ok: false, error: 'No connection. Check your internet.' }; }
  }
  async function search(qs, pageToken) {
    qs = String(qs || '').trim().slice(0, 120); if (!qs) return { ok: true, tracks: [] };
    const r = await ytSearch(qs, { pageToken }); if (r.ok && !pageToken) mutate(d => { d.searchHist = [qs].concat(d.searchHist.filter(x => x !== qs)).slice(0, 20); }).catch(() => {}); return r;
  }
  async function lyrics(t) {
    t = cleanTrack(t); if (!t) return { ok: false, lines: [] };
    const title = t.title.replace(/\s*[\(\[].*?(official|lyrics?|video|audio|hd|4k|visuali[sz]er).*?[\)\]]/gi, '').replace(/\s*-\s*(official|lyrics?).*$/i, '').trim();
    const tries = [], parts = title.split(/\s+-\s+/);
    if (parts.length >= 2) tries.push('track_name=' + encodeURIComponent(parts.slice(1).join(' - ')) + '&artist_name=' + encodeURIComponent(parts[0])); tries.push('track_name=' + encodeURIComponent(title) + '&artist_name=' + encodeURIComponent(t.artist));
    for (const qs of tries) { try { const r = await doFetch('https://lrclib.net/api/get?' + qs + (t.dur ? '&duration=' + Math.round(t.dur) : '')); if (!r.ok) continue; const j = await r.json(); if (j.syncedLyrics) return { ok: true, synced: true, lines: parseLrc(j.syncedLyrics) }; if (j.plainLyrics) return { ok: true, synced: false, lines: j.plainLyrics.split(/\r?\n/).map(x => ({ t: -1, text: x })) }; } catch {} }
    try { const r = await doFetch('https://lrclib.net/api/search?q=' + encodeURIComponent(title + ' ' + t.artist)), j = await r.json(); const hit = (j || []).find(x => x.syncedLyrics) || (j || []).find(x => x.plainLyrics); if (hit) return hit.syncedLyrics ? { ok: true, synced: true, lines: parseLrc(hit.syncedLyrics) } : { ok: true, synced: false, lines: hit.plainLyrics.split(/\r?\n/).map(x => ({ t: -1, text: x })) }; } catch {}
    return { ok: true, synced: false, lines: [] };
  }

  // ---------- player ----------
  function startServer() {
    return new Promise(res => { if (server) return res(port); server = http.createServer((req, rs) => { rs.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); rs.end(PLAYER_HTML); }); server.listen(0, '127.0.0.1', () => { port = server.address().port; res(port); }); });
  }
  async function ensurePlayer() {
    if (ctx.player) return ctx.player;   // tests plug in their own
    if (playerWin && !playerWin.isDestroyed()) return null;
    const p = await startServer();
    playerWin = new ctx.BrowserWindow({ show: false, width: 340, height: 220, skipTaskbar: true, webPreferences: { preload: path.join(__dirname, '..', 'musicPreload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' } });
    playerWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); playerWin.on('closed', () => { playerWin = null; playerReady = false; });
    playerWin.loadURL('http://127.0.0.1:' + p + '/player.html'); return null;
  }
  const pcall = js => { try { if (ctx.player) return ctx.player.exec(js); if (playerWin && !playerWin.isDestroyed()) playerWin.webContents.executeJavaScript(js).catch(() => {}); } catch {} };
  const esc = s => JSON.stringify(String(s));

  function buildOrder(first) {
    const n = q.list.length, idxs = Array.from({ length: n }, (_, i) => i);
    if (q.shuffle) { for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = idxs[i]; idxs[i] = idxs[j]; idxs[j] = t; } if (first != null) { const k = idxs.indexOf(first); if (k > 0) { idxs.splice(k, 1); idxs.unshift(first); } } }
    q.order = idxs;
  }
  let playTok = 0, skipRun = 0;
  async function playIndex(i, startAt) {
    if (i < 0 || i >= q.list.length) return { ok: false };
    const tok = ++playTok; q.idx = i; let t = q.list[i]; P.track = t; P.t = startAt || 0; P.d = t.dur || 0; P.loaded = true; lastErr = '';
    if (ym.isPending(t)) {   // a catalog song: show it now, stop the old one, then find the right YouTube version
      P.playing = false; P.buffering = true; pcall('skp.pause()'); emit(true);
      let r = null; try { r = await ym.resolve(t); } catch {}
      if (tok !== playTok) return { ok: true, stale: true };
      if (!r) { lastErr = 'Could not find a playable version of \u201C' + t.title + '\u201D.'; if (++skipRun > 5) { skipRun = 0; P.playing = false; P.buffering = false; lastErr = 'Several songs in a row could not be found. Check your internet.'; emit(true); return { ok: false, error: lastErr }; } emit(true); return next(true); }
      Object.assign(t, cleanTrack(r), { dz: t.dz, aid: t.aid }); q.list[i] = t; P.track = t; P.d = t.dur || 0;
    }
    P.playing = true; P.buffering = true; P.loadAt = Date.now(); P.loadT = startAt || 0;
    await ensurePlayer(); if (tok !== playTok) return { ok: true, stale: true };
    pcall('skp.load(' + esc(t.id) + ',' + (startAt || 0) + ',' + P.vol + ')'); emit(true); noteHistory(t);
    q.list.slice(i + 1, i + 3).forEach(n => { if (ym.isPending(n)) ym.match(n).catch(() => {}); });   // find the next songs now so they start instantly
    return { ok: true };
  }
  function noteHistory(t) {   // count it as played once it has been on for a few seconds, and keep the cloud copy up to date
    clearTimeout(histT); if (!tok) return; histT = setTimeout(() => { if (!P.track || P.track.id !== t.id) return; mutate(d => { d.history = [t].concat(d.history.filter(x => x.id !== t.id)).slice(0, 50); d.counts[t.id] = (d.counts[t.id] || 0) + 1; }).catch(() => {}); }, 6000);
  }
  async function setQueue(tracks, start, src) {
    q.list = (tracks || []).map(cleanTrack).filter(Boolean).slice(0, 500); q.src = src || ''; if (!q.list.length) return { ok: false, error: 'Nothing to play.' };
    const i = Math.max(0, Math.min(q.list.length - 1, start || 0)); buildOrder(i); P.errors = 0; return playIndex(i);
  }
  function pos() { return q.order.indexOf(q.idx); }
  async function next(auto) {
    if (!q.list.length) return { ok: false };
    if (auto && q.loop === 'one') return playIndex(q.idx);
    let p = pos() + 1; if (p >= q.order.length) { if (q.loop === 'all' || !auto) { if (q.shuffle) buildOrder(null); p = 0; } else { P.playing = false; P.t = 0; emit(true); return { ok: true, ended: true }; } }
    return playIndex(q.order[p]);
  }
  async function prev() {
    if (!q.list.length) return { ok: false }; if (P.t > 3) { pcall('skp.seek(0)'); P.t = 0; emit(true); return { ok: true }; }
    let p = pos() - 1; if (p < 0) p = q.loop === 'all' ? q.order.length - 1 : 0; return playIndex(q.order[p]);
  }
  function toggle() { if (!P.track) return { ok: false }; if (P.playing) { P.playing = false; pcall('skp.pause()'); } else { P.playing = true; pcall('skp.play()'); } emit(true); return { ok: true, playing: P.playing }; }
  function seek(s) { if (!P.track) return; P.t = Math.max(0, Math.min(P.d || 1e9, +s || 0)); pcall('skp.seek(' + P.t + ')'); emit(true); }
  function seekBy(d) { seek(P.t + d); }
  function setVol(v) { P.vol = Math.max(0, Math.min(100, Math.round(+v))); pcall('skp.vol(' + P.vol + ')'); emit(true); }
  function stop() { P.playing = false; P.track = null; P.t = 0; P.d = 0; q.list = []; q.idx = -1; q.order = []; radioName = ''; pcall('skp.stop()'); emit(true); return { ok: true }; }
  function onPlayerEvent(n, d) {
    if (n === 'ready') { playerReady = true; return; }
    if (n === 'tick') { if (d && d.s === 1 && P.loadAt && Date.now() - P.loadAt < 1800 && (d.t || 0) > (P.loadT || 0) + 3) return;   /* old song's time */
      if (d && d.s === 1) { skipRun = 0; P.t = d.t || 0; if (d.d) P.d = d.d; P.buffering = false; if (!P.playing) { P.playing = true; } P.errors = 0; } else if (d && d.s === 2 && P.playing && P.loaded) { /* paused by the player itself */ P.playing = false; } emit(false); return; }
    if (n === 'state') { P.state = d; if (d === 0) next(true); else if (d === 1) { P.playing = true; P.buffering = false; emit(true); } else if (d === 3) P.buffering = true; return; }
    if (n === 'error') {
      const code = d && typeof d === 'object' ? d.c : d, vid = d && typeof d === 'object' ? d.v : '', t = P.track;
      if (!t) return;
      if (vid && vid !== t.id) return;   /* a late error from the PREVIOUS video: it says nothing about the song that is loading now */
      // 100/101/150 = removed or embedding blocked. Anything else is a hiccup: reload the same video once instead of swapping the song.
      const blocked = code === 100 || code === 101 || code === 150;
      if (!blocked && !t._retried) { t._retried = true; const tok = playTok; setTimeout(() => { if (tok === playTok && P.track === t) { P.loadAt = Date.now(); P.loadT = 0; pcall('skp.load(' + esc(t.id) + ',0,' + P.vol + ')'); } }, 600); return; }
      const give = () => { P.errors++; lastErr = 'Skipped \u201C' + t.title + '\u201D: it cannot be played here.'; if (P.errors >= 4) { P.playing = false; lastErr = 'Several songs in a row would not play. Check your internet.'; emit(true); return; } next(true); emit(true); };
      if (blocked && t.title && t.artist && (t._fail = t._fail || []).length < 1) {
        t._fail.push(t.id); const tok = playTok;
        // only another version of the SAME song is acceptable, never a loose guess
        ym.match({ title: t.title, artist: t.artist, dur: t.dur || 0, skip: t._fail.slice(), min: 9 }).then(m => { if (tok !== playTok) return; if (m) { t.id = m.id; P.loadAt = Date.now(); P.loadT = 0; lastErr = ''; pcall('skp.load(' + esc(t.id) + ',0,' + P.vol + ')'); emit(true); } else give(); }).catch(() => { if (tok === playTok) give(); });
        return;
      }
      give();
    }
  }

  // ---------- library search, suggestions, links ----------
  const siteUrl = () => String((ctx.siteUrl && ctx.siteUrl()) || 'https://sksmpchat.netlify.app').replace(/\/+$/, '');
  async function libSearch(qs) {
    const l = await load(); if (!l.ok) return l; const words = String(qs || '').toLowerCase().split(/\s+/).filter(Boolean); if (!words.length) return { ok: true, songs: [], playlists: [] };
    const seen = new Set(), songs = []; [].concat(lib.loved || [], ...(lib.playlists || []).map(p => p.tracks || [])).forEach(t => { if (!t || !t.id || seen.has(t.id)) return; const h = (t.title + ' ' + t.artist).toLowerCase(); if (words.every(w => h.indexOf(w) > -1)) { seen.add(t.id); songs.push(t); } });
    return { ok: true, songs: songs.slice(0, 300), playlists: (lib.playlists || []).filter(p => words.every(w => String(p.name).toLowerCase().indexOf(w) > -1)).slice(0, 6).map(p => ({ id: p.id, name: p.name, count: (p.tracks || []).length, cover: p.cover || ((p.tracks || [])[0] || {}).thumb || '' })) };
  }
  async function suggestFor(id) { const l = await load(); if (!l.ok) return l; const tr = id === 'loved' ? (lib.loved || []) : ((lib.playlists || []).find(p => p.id === id) || {}).tracks || []; if (!tr.length) return { ok: true, items: [] }; return ym.suggest(tr); }
  async function sharePlaylist(id) {
    const l = await load(); if (!l.ok) return l; const isL = id === 'loved', pl = isL ? { name: 'Liked Songs', tracks: lib.loved || [], shareId: lib.shareLoved } : (lib.playlists || []).find(p => p.id === id);
    if (!pl || !(pl.tracks || []).length) return { ok: false, error: 'Add some songs first.' };
    let sid = pl.shareId; if (!sid) { sid = (user + '-' + uid()).toLowerCase().replace(/[^a-z0-9-]/g, ''); await mutate(d => { if (isL) d.shareLoved = sid; else { const p = d.playlists.find(x => x.id === id); if (p) p.shareId = sid; } }); }
    const doc = { owner: user, name: pl.name, count: pl.tracks.length, cover: pl.cover || (pl.tracks[0] && pl.tracks[0].thumb) || '', updated: Date.now(), tracks: pl.tracks.slice(0, 150).map(t => ({ id: t.id, title: t.title, artist: t.artist, thumb: t.thumb || '', dur: t.dur || 0 })) };
    const r = await doFetch('https://firestore.googleapis.com/v1/projects/' + FB.project + '/databases/(default)/documents/shared/' + sid, { method: 'PATCH', headers: { Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: fieldsOf(doc) }) });
    if (!r.ok) return { ok: false, error: 'Could not create the link.' }; return { ok: true, url: siteUrl() + '/playlist/' + sid };
  }
  async function openLink(url) {
    const m = String(url || '').match(/\/(song|artist|playlist)\/([^/?#]+)/i); if (!m) return { ok: false, error: 'That is not an SKMusic link.' }; const kind = m[1].toLowerCase(), id = decodeURIComponent(m[2]);
    if (kind === 'artist') { const r = await ym.artist(id); return r.ok ? Object.assign({ kind }, r) : r; }
    if (kind === 'song') {
      if (/^yt-/.test(id)) { const vid = id.slice(3).replace(/[^\w-]/g, ''); try { const r = await doFetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + vid)); const j = await r.json(); return { ok: true, kind, track: cleanTrack({ id: vid, title: j.title || 'Shared song', artist: String(j.author_name || '').replace(/\s*-\s*Topic$/i, ''), thumb: j.thumbnail_url }) }; } catch { return { ok: false, error: 'Could not open that song.' }; } }
      const r = await ym.trackInfo(id); return r.ok ? { ok: true, kind, track: r.track } : r;
    }
    try { const r = await doFetch('https://firestore.googleapis.com/v1/projects/' + FB.project + '/databases/(default)/documents/shared/' + encodeURIComponent(id.replace(/[^a-z0-9-]/gi, '')), { headers: tok ? { Authorization: 'Bearer ' + await token() } : {} }); if (!r.ok) return { ok: false, error: 'That playlist is not shared anymore.' }; const j = await r.json(), d = objOf(j.fields); return { ok: true, kind, playlist: { name: d.name, owner: d.owner, cover: d.cover, tracks: (d.tracks || []).map(cleanTrack).filter(Boolean) } }; } catch { return { ok: false, error: 'Could not open that playlist.' }; }
  }
  async function saveCopy(name, tracks) { const l = await load(); if (!l.ok) return l; const tr = (tracks || []).map(cleanTrack).filter(Boolean); if (!tr.length) return { ok: false, error: 'Nothing to save.' }; return mutate(d => { d.playlists.push({ id: 'pl_' + uid(), name: String(name || 'Shared playlist').slice(0, 60), tracks: tr, created: Date.now() }); }); }

  // ---------- radio / mixes ----------
  const shuffleArr = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  async function radio(name) {
    const qs = GENRES[name] || [String(name || '').slice(0, 60) + ' songs']; radioName = String(name || '').slice(0, 40);
    const rs = await Promise.all(qs.map(x => ytSearch(x, { max: 20 }))); const bad = rs.find(r => !r.ok); const tr = [].concat(...rs.filter(r => r.ok).map(r => r.tracks)); if (!tr.length) return { ok: false, error: (bad && bad.error) || 'No songs found.' };
    const seen = new Set(), uniq = tr.filter(t => !seen.has(t.id) && seen.add(t.id)); q.shuffle = true; return setQueue(shuffleArr(uniq), 0, name + ' radio');
  }
  async function similar(t) { t = cleanTrack(t); if (!t) return { ok: false }; radioName = 'Like ' + t.title.slice(0, 30); const r = await ytSearch(t.artist + ' songs', { max: 25 }); if (!r.ok) return r; const list = [t].concat(r.tracks.filter(x => x.id !== t.id)); q.shuffle = false; return setQueue(list, 0, 'Like ' + t.title); }
  async function dailyMix() {
    const l = await load(); if (!l.ok) return l; const pool = []; const seen = new Set(); [].concat(lib.loved || [], lib.history || [], ...(lib.playlists || []).map(p => p.tracks || [])).forEach(t => { if (t && t.id && !seen.has(t.id)) { seen.add(t.id); pool.push(t); } });
    if (!pool.length) return { ok: false, error: 'Love or play a few songs first, then your Daily Mix has something to work with.' };
    radioName = 'Daily Mix'; q.shuffle = true; return setQueue(shuffleArr(pool).slice(0, 40), 0, 'Daily Mix');
  }

  // ---------- library edits ----------
  const uid = () => Math.random().toString(36).slice(2, 10);
  const lib_ = {
    toggleLove: t => { t = cleanTrack(t); if (!t) return Promise.resolve({ ok: false }); return mutate(d => { const i = d.loved.findIndex(x => x.id === t.id); if (i >= 0) d.loved.splice(i, 1); else d.loved.unshift(Object.assign({ added: now() }, t)); }).then(r => { emit(true); return r; }); },
    newPlaylist: (name, track) => { name = String(name || '').trim().slice(0, 60); if (!name) return Promise.resolve({ ok: false, error: 'Give it a name.' }); const t = cleanTrack(track); return mutate(d => { d.playlists.push({ id: 'pl_' + uid(), name, tracks: t ? [Object.assign({ added: now() }, t)] : [], created: now() }); }); },
    addTo: (plId, track) => { const t = cleanTrack(track); if (!t) return Promise.resolve({ ok: false }); return mutate(d => { const p = d.playlists.find(x => x.id === plId); if (!p) return false; p.tracks = p.tracks || []; if (p.tracks.some(x => x.id === t.id)) return false; p.tracks.push(Object.assign({ added: now() }, t)); }); },
    removeFrom: (plId, trackId) => mutate(d => { if (plId === 'loved') { d.loved = d.loved.filter(x => x.id !== trackId); return; } const p = d.playlists.find(x => x.id === plId); if (p) p.tracks = (p.tracks || []).filter(x => x.id !== trackId); }).then(r => { emit(true); return r; }),
    rename: (plId, name) => { name = String(name || '').trim().slice(0, 60); if (!name) return Promise.resolve({ ok: false }); return mutate(d => { const p = d.playlists.find(x => x.id === plId); if (p) p.name = name; }); },
    remove: plId => mutate(d => { d.playlists = d.playlists.filter(x => x.id !== plId); }),
    clearHistory: () => mutate(d => { d.history = []; }),
    newFolder: name => { name = String(name || '').trim().slice(0, 40); if (!name) return Promise.resolve({ ok: false, error: 'Give the folder a name.' }); return mutate(d => { d.folders.push({ id: 'fld_' + uid(), name }); }); },
    renameFolder: (id, name) => { name = String(name || '').trim().slice(0, 40); if (!name) return Promise.resolve({ ok: false }); return mutate(d => { const f = d.folders.find(x => x.id === id); if (f) f.name = name; }); },
    deleteFolder: id => mutate(d => { d.playlists.forEach(p => { if (p.folder === id) p.folder = null; }); d.folders = d.folders.filter(f => f.id !== id); }),   // playlists inside move back to the library
    moveToFolder: (plId, folderId) => mutate(d => { const p = d.playlists.find(x => x.id === plId); if (!p) return false; if (folderId && !d.folders.some(f => f.id === folderId)) return false; p.folder = folderId || null; })
  };
  // a catalog song has no YouTube id yet: find the right upload now (live versions, covers, dupes are skipped)
  const need = async t => { if (!t || !ym.isPending(t)) return t; const r = await ym.resolve(t); return r; };

  async function run(n, a) {
    a = a || {};
    if (/^mus(Love|NewPlaylist|AddTo|Similar)$/.test(n)) {   // songs picked from search results are matched to a real video first
      try {
        if (a.track && ym.isPending(a.track)) { const r = await need(a.track); if (!r) return { ok: false, error: 'Could not find a good version of that song on YouTube.' }; a = Object.assign({}, a, { track: r }); }
        if (a.queue && a.queue.length) { const i = Math.max(0, Math.min(a.queue.length - 1, +a.start || 0)); if (ym.isPending(a.queue[i])) { const r = await need(a.queue[i]); if (!r) return { ok: false, error: 'Could not find a good version of that song on YouTube.' }; const qq = a.queue.slice(); qq[i] = r; a = Object.assign({}, a, { queue: qq }); } }
      } catch (e) { return { ok: false, error: 'Could not match that song: ' + String((e && e.message) || e).slice(0, 80) }; }
    }
    switch (n) {
      case 'musState': return pub();
      case 'musCatalog': { const r = await ym.catalog(a.q, a.limit); if (r.ok) r.items.slice(0, 3).forEach(t => ym.match(t).catch(() => {})); return r; }
      case 'musPrefetch': { if (a.track && ym.isPending(a.track)) ym.match(a.track).catch(() => {}); return { ok: true }; }
      case 'musSite': return { ok: true, url: siteUrl() };
      case 'musCatalogArtists': return ym.catalogArtists(a.q); case 'musArtist': return ym.artist(a.id); case 'musTrackInfo': return ym.trackInfo(a.id);
      case 'musLibSearch': return libSearch(a.q); case 'musSuggest': return suggestFor(a.id); case 'musShare': return sharePlaylist(a.id);
      case 'musOpenLink': return openLink(a.url); case 'musSaveCopy': return saveCopy(a.name, a.tracks);
      case 'musResolve': { const r = await need(a.track); return r ? { ok: true, track: r } : { ok: false, error: 'Could not find a good version of that song on YouTube.' }; }
      case 'musNewFolder': return lib_.newFolder(a.name); case 'musRenameFolder': return lib_.renameFolder(a.id, a.name);
      case 'musDeleteFolder': return lib_.deleteFolder(a.id); case 'musMoveToFolder': return lib_.moveToFolder(a.id, a.folder);
      case 'musLogin': { const r = await signIn(a.user, a.pass); if (r.ok) { const l = await load(true); return Object.assign({ ok: true }, pub(), l.ok ? {} : { warn: l.error }); } return r; }
      case 'musLogout': tok = null; user = ''; lib = null; stop(); return { ok: true };
      case 'musLib': { const r = await load(!!a.force); return r.ok ? { ok: true, user, lib: { playlists: (lib.playlists || []).map(p => ({ id: p.id, name: p.name, count: (p.tracks || []).length, folder: p.folder || '', cover: p.cover || ((p.tracks || [])[0] || {}).thumb || '' })), folders: (lib.folders || []).map(f => ({ id: f.id, name: f.name })), loved: lib.loved, history: lib.history, recent: (lib.history || []).slice(0, 30), searchHist: lib.searchHist, haveKey: !!(lib.apiKey || apiKey) } } : r; }
      case 'musPlaylist': { const r = await load(); if (!r.ok) return r; if (a.id === 'loved') return { ok: true, id: 'loved', name: 'Loved songs', tracks: lib.loved }; if (a.id === 'history') return { ok: true, id: 'history', name: 'Recently played', tracks: lib.history }; const p = (lib.playlists || []).find(x => x.id === a.id); return p ? { ok: true, id: p.id, name: p.name, tracks: p.tracks || [] } : { ok: false, error: 'That playlist is gone.' }; }
      case 'musSearch': return search(a.q, a.pageToken);
      case 'musPlay': { if (a.queue && a.queue.length) { if (a.shuffle != null) q.shuffle = !!a.shuffle; radioName = ''; return setQueue(a.queue, a.start || 0, a.src || ''); } if (a.track) { radioName = ''; return setQueue([a.track], 0, ''); } return { ok: false }; }
      case 'musPlayNext': { const t = cleanTrack(a.track); if (!t) return { ok: false }; if (!q.list.length) return setQueue([t], 0, ''); q.list.splice(q.idx + 1, 0, t); buildOrderKeep(); emit(true); return { ok: true, queued: true }; }
      case 'musAddQueue': { const t = cleanTrack(a.track); if (!t) return { ok: false }; if (!q.list.length) return setQueue([t], 0, ''); q.list.push(t); buildOrderKeep(); emit(true); return { ok: true, queued: true }; }
      case 'musQueue': return { ok: true, idx: q.idx, src: q.src, list: q.list.slice(0, 200) };
      case 'musJump': return playIndex(+a.idx);
      case 'musToggle': return toggle(); case 'musNext': return next(false); case 'musPrev': return prev(); case 'musStop': return stop();
      case 'musSeek': seek(a.t); return pub(); case 'musSeekBy': seekBy(+a.d || 0); return pub(); case 'musVol': setVol(a.v); return pub();
      case 'musShuffle': q.shuffle = a.on != null ? !!a.on : !q.shuffle; buildOrder(q.idx >= 0 ? q.idx : null); emit(true); return pub();
      case 'musLoop': q.loop = a.mode || (q.loop === 'off' ? 'all' : q.loop === 'all' ? 'one' : 'off'); emit(true); return pub();
      case 'musRadio': return radio(a.name); case 'musSimilar': return similar(a.track || P.track); case 'musDaily': return dailyMix();
      case 'musGenres': return { ok: true, genres: Object.keys(GENRES) };
      case 'musLove': return lib_.toggleLove(a.track || P.track);
      case 'musNewPlaylist': return lib_.newPlaylist(a.name, a.track); case 'musAddTo': return lib_.addTo(a.id, a.track); case 'musRemoveFrom': return lib_.removeFrom(a.id, a.trackId);
      case 'musRename': return lib_.rename(a.id, a.name); case 'musDeletePlaylist': return lib_.remove(a.id); case 'musClearHistory': return lib_.clearHistory();
      case 'musLyrics': return lyrics(a.track || P.track);
    }
    return null;
  }
  function buildOrderKeep() { const cur = q.idx; buildOrder(cur >= 0 ? cur : null); }

  // the old music API (home chip, SK menu panel, phone) keeps working on top of this
  const legacy = {
    status: () => (P.track || tok ? { ready: true, track: P.track, playing: P.playing, vol: P.vol, radio: radioName, t: P.t, d: P.d } : { ready: false }),
    cmd: async (c, arg) => { if (c === 'toggle') return !!toggle().ok; if (c === 'next') return !!(await next(false)).ok; if (c === 'prev') return !!(await prev()).ok; if (c === 'volup') { setVol(P.vol + 10); return true; } if (c === 'voldown') { setVol(P.vol - 10); return true; } if (c === 'daily') return !!(await dailyMix()).ok; if (c === 'stop') { stop(); return true; } if (c === 'radio') return !!(await radio(arg)).ok; return false; }
  };
  const stopAll = () => { try { clearTimeout(histT); if (playerWin && !playerWin.isDestroyed()) playerWin.destroy(); if (server) server.close(); } catch {} playerWin = null; server = null; };
  return { run, onPlayerEvent, legacy, pub, signIn, stop: stopAll, isSignedIn: () => !!tok, user: () => user, state: () => ({ q, P }) };
}
module.exports = { create, toFS, fromFS, parseLrc, GENRES };
