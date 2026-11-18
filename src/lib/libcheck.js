// Library health: finds games whose program or game file has gone missing, and duplicates. Only looks at the disk; the app list itself is
// changed by the Settings page (so SKBox's screen and saved list never disagree).
const fs = require('fs'), path = require('path');
const ROM = '(?:rpx|wua|wud|wux|iso|cso|chd|bin|cue|nsp|xci|3ds|cia|nds|gba|gb|gbc|nes|sfc|smc|z64|n64|pbp|elf|dol|gcm|rvz|wad|zip|7z|vpk|pkg)';
const ROM_RE = new RegExp('"([^"]+\\.' + ROM + ')"|((?:[a-z]:[\\\\/]|/)[^\\s"]*\\.' + ROM + ')', 'i');
const exists = p => { try { return fs.existsSync(p); } catch { return false; } };
const isUrl = s => /^[a-z][a-z0-9+.-]*:\/\//i.test(s) && !/^[a-z]:[\\/]/i.test(s);
function check(apps) {
  const out = { ok: true, total: 0, missing: [], dups: [] }, groups = new Map(); apps = Array.isArray(apps) ? apps.slice(0, 2000) : [];
  for (const a of apps) {
    if (!a || !a.id || ['web', 'music', 'screen'].includes(a.kind)) continue; out.total++;
    const exe = String(a.exe || '').trim().replace(/^"|"$/g, ''); if (!exe || isUrl(exe)) continue;
    const abs = /^[a-z]:[\\/]/i.test(exe) || /^\\\\/.test(exe) || path.isAbsolute(exe); if (!abs) continue;
    if (!exists(exe)) out.missing.push({ id: a.id, name: String(a.name || exe), path: exe, what: 'program' });
    else { const m = ROM_RE.exec(String(a.args || '')); const rom = m && (m[1] || m[2]); if (rom && !exists(rom)) out.missing.push({ id: a.id, name: String(a.name || exe), path: rom, what: 'game file' }); }
    const k = exe.toLowerCase() + '|' + String(a.args || '').trim().toLowerCase(); if (!groups.has(k)) groups.set(k, []); groups.get(k).push({ id: a.id, name: String(a.name || exe), cover: !!a.cover });
  }
  groups.forEach(g => { if (g.length > 1) out.dups.push(g); });
  return out;
}
module.exports = { check };
