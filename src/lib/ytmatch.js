// Finds the right YouTube video for a song AFTER you pick it, the same way SKMusic's Spotify import does.
// Search shows clean songs from a music catalog (title, artist, cover). When you play one, this picks the studio/audio upload
// and skips live versions, covers, remixes, karaoke, slowed/sped-up and duplicates. No YouTube API key or quota is used.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const BAD_WORDS = ['live', 'cover', 'remix', 'karaoke', 'instrumental', 'slowed', 'sped up', 'speed up', 'reverb', 'nightcore', '8d', 'reaction', 'tutorial', 'mashup', 'bass boosted'];
const normT = s => String(s || '').toLowerCase().replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\b(feat|ft)\b\.?.*$/, ' ').replace(/[^a-z0-9\u00c0-\uffff ]+/g, ' ').replace(/\s+/g, ' ').trim();
const secs = t => { if (!t) return 0; const p = String(t).split(':').map(Number); return p.some(isNaN) ? 0 : p.reduce((a, b) => a * 60 + b, 0); };

function parseResults(html) {
  const m = String(html).match(/var ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/) || String(html).match(/ytInitialData"\]\s*=\s*(\{[\s\S]*?\});/);
  if (!m) return null; let j; try { j = JSON.parse(m[1]); } catch { return null; }
  const out = [];
  (function walk(o, d) {
    if (!o || typeof o !== 'object' || d > 14 || out.length >= 14) return;
    if (o.videoRenderer && o.videoRenderer.videoId) {
      const v = o.videoRenderer, tx = x => x && ((x.runs && x.runs.map(r => r.text).join('')) || x.simpleText) || '';
      const ch = tx(v.ownerText) || tx(v.longBylineText), len = v.lengthText && v.lengthText.simpleText;
      if (len) out.push({ id: v.videoId, title: tx(v.title), artist: ch.replace(/\s*-\s*Topic$/i, ''), topic: /- Topic$/i.test(ch), dur: secs(len), thumb: 'https://i.ytimg.com/vi/' + v.videoId + '/mqdefault.jpg' });
      return;
    }
    if (Array.isArray(o)) o.forEach(x => walk(x, d + 1)); else for (const k in o) walk(o[k], d + 1);
  })(j, 0);
  return out;
}

// how well a YouTube result fits the song we want (higher is better; 4+ is playable, 8+ is a very good match)
function scoreCand(it, c) {
  const ct = normT(c.title), cc = normT(c.artist), tt = normT(it.title).split(' ').filter(Boolean), sa = normT(String(it.artist || '').split(',')[0]);
  let s = 0; const hit = tt.filter(w => (' ' + ct + ' ' + cc + ' ').indexOf(' ' + w + ' ') > -1).length; s += tt.length ? 6 * hit / tt.length : 0;
  if (sa && (ct.indexOf(sa) > -1 || cc.indexOf(sa) > -1)) s += 3;
  if (it.dur && c.dur) { const d = Math.abs(it.dur - c.dur); s += d <= 3 ? 4 : d <= 8 ? 3 : d <= 20 ? 1.5 : d <= 45 ? 0 : -3; }
  if (c.topic || / - topic$/i.test(c.artist || '')) s += 2;
  if (/official audio|provided to youtube|\baudio\b/i.test(c.title)) s += 1; else if (/official (music )?video/i.test(c.title)) s += .5;
  const src = it.title + ' ' + it.artist; BAD_WORDS.forEach(w => { const re = new RegExp('\\b' + w + '\\b', 'i'); if (re.test(c.title) && !re.test(src)) s -= 3; });
  if (c.dur && c.dur > 900 && !(it.dur > 900)) s -= 4;   // long uploads are usually mixes or full albums
  return s;
}

function create(ctx) {
  ctx = ctx || {}; const F = ctx.fetch || ((u, o) => fetch(u, o)), cache = new Map(), inflight = new Map();
  const timed = async (url, ms, opt) => { const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms); try { return await F(url, Object.assign({ signal: ac.signal }, opt || {})); } finally { clearTimeout(t); } };
  async function ytCands(q) {
    try { const r = await timed('https://www.youtube.com/results?search_query=' + encodeURIComponent(q) + '&hl=en&gl=US', 9000, { headers: { 'user-agent': UA, 'accept-language': 'en-US,en;q=0.9', cookie: 'CONSENT=YES+1; SOCS=CAI' } }); if (r.ok) { const it = parseResults(await r.text()); if (it && it.length) return it; } } catch {}
    for (const h of ['https://pipedapi.kavin.rocks', 'https://api.piped.private.coffee']) {
      try { const r = await timed(h + '/search?filter=music_songs&q=' + encodeURIComponent(q), 5000); if (!r.ok) continue; const j = await r.json(); const it = (j.items || []).filter(x => x.url && /watch\?v=/.test(x.url) && x.duration > 0).map(x => { const id = x.url.split('v=')[1].split('&')[0]; return { id, title: x.title || '', artist: String(x.uploaderName || '').replace(/\s*-\s*Topic$/i, ''), topic: /- Topic$/i.test(x.uploaderName || ''), dur: x.duration, thumb: 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg' }; }); if (it.length) return it; } catch {}
    }
    return [];
  }
  const keyOf = it => normT(it.title).slice(0, 60) + '|' + normT(String(it.artist).split(',')[0]).slice(0, 40) + '|' + Math.round((it.dur || 0) / 5);
  // it = { title, artist, dur }  ->  { id, title, artist, dur, thumb, score } or null
  async function match(it) {
    const skip = it.skip || [], k = keyOf(it); if (!skip.length && cache.has(k)) return cache.get(k);
    const a = String(it.artist).split(',')[0], qs = [a + ' ' + it.title, it.title + ' ' + a + ' audio']; let best = null;
    const ik = k + '|' + skip.join(','); if (inflight.has(ik)) return inflight.get(ik);   // a prefetch and a click share one lookup
    const pick = arr => arr.forEach(c => { if (skip.indexOf(c.id) > -1) return; const sc = scoreCand(it, c); if (!best || sc > best.score) best = { id: c.id, title: c.title, artist: c.artist, dur: c.dur, thumb: c.thumb, score: sc }; });
    const task = (async () => {
      const second = ytCands(qs[1]).then(pick, () => {}); pick(await ytCands(qs[0])); if (!(best && best.score >= 8)) await second;   // both searches start together
      const out = best && best.score >= (it.min || 4) ? best : null; if (out && !skip.length) { cache.set(k, out); if (cache.size > 800) cache.delete(cache.keys().next().value); } return out;
    })();
    inflight.set(ik, task); try { return await task; } finally { inflight.delete(ik); }
  }
  // ---- music catalog: Deezer first (cover art, artist ids, 30 s previews), iTunes as the backup ----
  const dzGet = async path => { const r = await timed('https://api.deezer.com/' + path, 8000); if (!r.ok) throw new Error('catalog ' + r.status); const j = await r.json(); if (j && j.error) throw new Error('catalog error'); return j; };
  const mapDz = t => ({ id: 'dz_' + t.id, dz: String(t.id), title: t.title_short || t.title || '', artist: (t.artist && t.artist.name) || '', aid: (t.artist && t.artist.id) || 0, album: (t.album && t.album.title) || '', thumb: (t.album && (t.album.cover_medium || t.album.cover_big)) || '', dur: t.duration || 0, preview: t.preview || '', explicit: t.explicit_lyrics === true, pending: true });
  const mapIt = x => ({ id: 'ct:' + x.trackId, title: x.trackName, artist: x.artistName, album: x.collectionName || '', thumb: String(x.artworkUrl100 || '').replace('100x100bb', '300x300bb'), dur: Math.round((x.trackTimeMillis || 0) / 1000), explicit: x.trackExplicitness === 'explicit', pending: true });
  // drop live versions, covers, remixes and duplicates (unless the search asked for them)
  function cleanList(list, q) {
    const want = new Set(BAD_WORDS.filter(w => new RegExp('\\b' + w + '\\b', 'i').test(q || ''))), seen = new Set(), out = [];
    for (const t of list) {
      if (!t || !t.title || !t.artist) continue; const full = t.title + ' ' + (t.album || ''); let bad = false, ver = '';
      BAD_WORDS.forEach(w => { if (new RegExp('\\b' + w + '\\b', 'i').test(full)) { if (want.has(w)) ver += w; else bad = true; } }); if (bad) continue;
      const k = normT(t.title) + '|' + normT(String(t.artist).split(/,|&/)[0]) + '|' + ver; if (seen.has(k)) continue; seen.add(k); out.push(t);
    } return out;
  }
  async function catalog(q, limit) {
    q = String(q || '').trim().slice(0, 120); if (!q) return { ok: true, items: [] }; const enc = encodeURIComponent(q), max = Math.min(300, limit || 200);
    try {
      const pages = await Promise.all([dzGet('search/track?q=' + enc + '&limit=100'), max > 100 ? dzGet('search/track?q=' + enc + '&limit=100&index=100').catch(() => ({ data: [] })) : { data: [] }]);
      const l = cleanList([].concat(pages[0].data || [], pages[1].data || []).map(mapDz), q); if (l.length) return { ok: true, items: l.slice(0, max) };
    } catch {}
    try { const r = await timed('https://itunes.apple.com/search?media=music&entity=song&limit=' + Math.min(200, max) + '&term=' + enc, 9000); if (!r.ok) throw new Error('catalog ' + r.status); const j = await r.json(); return { ok: true, items: cleanList((j.results || []).filter(x => x.trackName && x.artistName && (!x.kind || x.kind === 'song')).map(mapIt), q) }; }
    catch (e) { return { ok: false, error: 'Could not reach the music catalog (' + String(e.message || e).slice(0, 60) + ').' }; }
  }
  async function catalogArtists(q) {
    try { const r = await dzGet('search/artist?q=' + encodeURIComponent(String(q || '').trim().slice(0, 100)) + '&limit=8'); return { ok: true, items: (r.data || []).filter(a => a && a.name).map(a => ({ id: a.id, name: a.name, pic: a.picture_medium || a.picture || '', fans: a.nb_fan || 0 })) }; }
    catch { return { ok: true, items: [] }; }
  }
  async function artist(id) {
    id = String(id || '').replace(/\D/g, ''); if (!id) return { ok: false, error: 'No artist.' };
    try { const [a, top] = await Promise.all([dzGet('artist/' + id), dzGet('artist/' + id + '/top?limit=50').catch(() => ({ data: [] }))]); if (!a || !a.id) throw new Error('none'); return { ok: true, artist: { id: a.id, name: a.name, pic: a.picture_big || a.picture_medium || '', fans: a.nb_fan || 0 }, top: (top.data || []).map(mapDz) }; }
    catch { return { ok: false, error: 'Could not load that artist.' }; }
  }
  async function trackInfo(id) { id = String(id || '').replace(/\D/g, ''); try { const d = await dzGet('track/' + id); return d && d.id ? { ok: true, track: mapDz(d) } : { ok: false }; } catch { return { ok: false, error: 'Song not found.' }; } }
  const shuf = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // songs you might like for a playlist: top songs of its artists and of similar artists, minus what it already has
  async function suggest(tracks) {
    const have = new Set(), cnt = {}, aids = {};
    (tracks || []).forEach(t => { const a = String(t.artist || '').split(',')[0].trim(); if (!a) return; const k = normT(a); (cnt[k] = cnt[k] || { n: 0, name: a }).n++; if (t.aid) aids[k] = t.aid; have.add(normT(t.title) + '|' + k); if (t.dz) have.add('dz' + t.dz); });
    const seeds = shuf(Object.keys(cnt).map(k => ({ k, name: cnt[k].name, n: cnt[k].n })).sort((x, y) => y.n - x.n).slice(0, 8)).slice(0, 4); if (!seeds.length) return { ok: true, items: [] };
    const none = () => ({ data: [] });
    const lists = await Promise.all(seeds.map(async sd => {
      try {
        let i = aids[sd.k]; if (!i) { const r = await dzGet('search/artist?q=' + encodeURIComponent(sd.name) + '&limit=1'); i = r.data && r.data[0] && r.data[0].id; } if (!i) return [];
        const [top, rel] = await Promise.all([dzGet('artist/' + i + '/top?limit=30').catch(none), dzGet('artist/' + i + '/related?limit=3').catch(none)]);
        let out = (top.data || []).slice(); const more = await Promise.all((rel.data || []).slice(0, 2).map(a => dzGet('artist/' + a.id + '/top?limit=12').catch(none))); more.forEach(x => { out = out.concat(x.data || []); }); return out;
      } catch { return []; }
    }));
    const all = cleanList([].concat(...lists).map(mapDz), '').filter(t => !have.has('dz' + t.dz) && !have.has(normT(t.title) + '|' + normT(String(t.artist).split(',')[0])));
    return { ok: true, items: shuf(all).slice(0, 60) };
  }
  const isPending = t => !!(t && /^(ct:|dz_)/.test(String(t.id || '')));
  // turn a catalog song into a playable one (real YouTube id), keeping its clean title and cover
  async function resolve(t, skip) {
    if (!isPending(t)) return t; const m = await match(Object.assign({}, t, skip ? { skip } : {})); if (!m) return null;
    return Object.assign({}, t, { id: m.id, dur: t.dur || m.dur, low: m.score < 6 ? 1 : 0, pending: undefined, thumb: t.thumb || m.thumb });
  }
  return { match, catalog, catalogArtists, artist, trackInfo, suggest, resolve, isPending, ytCands, cleanList };
}
module.exports = { create, parseResults, scoreCand, normT, BAD_WORDS };
