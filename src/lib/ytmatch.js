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
  ctx = ctx || {}; const F = ctx.fetch || ((u, o) => fetch(u, o)), cache = new Map();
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
    const k = keyOf(it); if (cache.has(k)) return cache.get(k);
    const a = String(it.artist).split(',')[0], qs = [a + ' ' + it.title, it.title + ' ' + a + ' audio']; let best = null;
    const pick = arr => arr.forEach(c => { const sc = scoreCand(it, c); if (!best || sc > best.score) best = { id: c.id, title: c.title, artist: c.artist, dur: c.dur, thumb: c.thumb, score: sc }; });
    pick(await ytCands(qs[0])); if (!(best && best.score >= 8)) pick(await ytCands(qs[1]));
    const out = best && best.score >= 4 ? best : null; if (out) { cache.set(k, out); if (cache.size > 800) cache.delete(cache.keys().next().value); } return out;
  }
  // song search from a music catalog (iTunes): clean titles, artist, cover art, length. Duplicates and odd versions are filtered out.
  async function catalog(q, limit) {
    q = String(q || '').trim().slice(0, 120); if (!q) return { ok: true, items: [] };
    let j; try { const r = await timed('https://itunes.apple.com/search?media=music&entity=song&limit=' + Math.min(100, limit || 60) + '&term=' + encodeURIComponent(q), 9000); if (!r.ok) throw new Error('catalog ' + r.status); j = await r.json(); } catch (e) { return { ok: false, error: 'Could not reach the music catalog (' + String(e.message || e).slice(0, 60) + ').' }; }
    const wantBad = new Set(BAD_WORDS.filter(w => new RegExp('\\b' + w + '\\b', 'i').test(q))), seen = new Map(), out = [];
    for (const x of j.results || []) {
      if (!x.trackName || !x.artistName || x.kind && x.kind !== 'song') continue;
      const full = x.trackName + ' ' + (x.collectionName || ''); let bad = false, ver = ''; BAD_WORDS.forEach(w => { if (new RegExp('\\b' + w + '\\b', 'i').test(full)) { if (wantBad.has(w)) ver += w; else bad = true; } }); if (bad) continue;
      const k = normT(x.trackName) + '|' + normT(x.artistName.split(/,|&/)[0]) + '|' + ver; if (seen.has(k)) { const e = seen.get(k); if (!e.explicit && x.trackExplicitness === 'explicit') e.explicit = true; continue; }
      const t = { id: 'ct:' + x.trackId, title: x.trackName, artist: x.artistName, album: x.collectionName || '', thumb: String(x.artworkUrl100 || '').replace('100x100bb', '300x300bb'), dur: Math.round((x.trackTimeMillis || 0) / 1000), explicit: x.trackExplicitness === 'explicit', pending: true };
      seen.set(k, t); out.push(t);
    }
    return { ok: true, items: out };
  }
  const isPending = t => !!(t && /^ct:/.test(String(t.id || '')));
  // turn a catalog song into a playable one (real YouTube id), keeping its clean title and cover
  async function resolve(t) {
    if (!isPending(t)) return t; const m = await match(t); if (!m) return null;
    return Object.assign({}, t, { id: m.id, dur: m.dur || t.dur, ytTitle: m.title, low: m.score < 6 ? 1 : 0, pending: undefined, thumb: t.thumb || m.thumb });
  }
  return { match, catalog, resolve, isPending, ytCands };
}
module.exports = { create, parseResults, scoreCand, normT, BAD_WORDS };
