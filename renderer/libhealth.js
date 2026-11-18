// Settings > Library health: finds games whose program or game file went missing (a moved folder, a removed drive) and duplicates, and fixes them.
(function () {
  'use strict';
  const K = window.K, { sk, S, el, esc, nav, toast, focus, confirm, menu, busy } = K, U = K.ui, row = U.row;
  const X = (n, a) => sk.extras.do(n, a);
  K.settingsPages = K.settingsPages || {};
  K.settingsPages.libhealth = pane => {
    const h = t => pane.appendChild(el('h2', '', t)), sub = t => pane.appendChild(el('div', 'sub', t));
    const drop = id => { const a = S.apps.find(x => x.id === id); if (!a) return; try { U.setPinned(a, false); } catch (_) {} S.apps = S.apps.filter(x => x.id !== id); };
    async function draw(keep) {
      pane.innerHTML = ''; h('Library health'); sub('Checks every game in your library: is its program still there, is its game file (a ROM or disc image) still there, and is anything in the library twice?');
      const stop = busy ? busy('Checking\u2026') : () => {}; const r = await X('libScan', { apps: S.apps.map(a => ({ id: a.id, name: a.name, exe: a.exe, args: a.args || '', kind: a.kind, cover: a.cover || '' })) }); stop(); if (!pane.isConnected) return;
      pane.appendChild(row(r.total + ' games checked', r.missing.length || r.dups.length ? (r.missing.length + ' missing \u00B7 ' + r.dups.length + ' duplicate group' + (r.dups.length === 1 ? '' : 's')) : 'Everything looks fine', r.missing.length || r.dups.length ? '\u26A0' : '\u2705', null));
      if (r.missing.length) {
        pane.appendChild(el('h3', 'autoh', 'Missing'));
        r.missing.forEach(m => { const rw = row(m.name, 'The ' + m.what + ' was not found: ' + m.path, 'Fix\u2026', () => menu(m.name, [
          { label: 'Locate it\u2026', fn: async () => { const f = await sk.pickFile('any'); if (!f) return; const a = S.apps.find(x => x.id === m.id); if (!a) return; if (m.what === 'program') a.exe = f; else a.args = String(a.args || '').split(m.path).join(f); U.saveApps(); toast('Updated ' + m.name); draw(m.id); } },
          { label: 'Remove from the library', fn: () => confirm('Remove ' + m.name + '?', 'This only removes it from SKBox. Your files are not touched.', 'Remove', () => { drop(m.id); U.saveApps(); draw(); }, true) },
          { label: 'Cancel', fn: () => {} }])); rw.dataset.hid = m.id; pane.appendChild(rw); });
        if (r.missing.length > 1) pane.appendChild(row('Remove all ' + r.missing.length + ' missing', 'Only removes them from SKBox', 'Remove all', () => confirm('Remove ' + r.missing.length + ' games?', 'They are only removed from SKBox. Your files are not touched.', 'Remove all', () => { new Set(r.missing.map(m => m.id)).forEach(drop); U.saveApps(); draw(); }, true)));
      }
      if (r.dups.length) {
        pane.appendChild(el('h3', 'autoh', 'Duplicates'));
        r.dups.forEach(g => { const keepOne = g.find(x => x.cover) || g[0]; pane.appendChild(row(g.map(x => x.name).join(' and '), 'Same program and settings. Keeps \u201C' + keepOne.name + '\u201D.', 'Merge', () => confirm('Merge these?', 'Keeps \u201C' + keepOne.name + '\u201D and removes ' + (g.length - 1) + ' other entr' + (g.length === 2 ? 'y' : 'ies') + ' from the library.', 'Merge', () => { g.filter(x => x.id !== keepOne.id).forEach(x => drop(x.id)); U.saveApps(); draw(); }, true))); });
      }
      pane.appendChild(row('Check again', '', 'Check', () => draw()));
      if (keep) { const w = pane.querySelector('[data-hid="' + keep + '"]'); if (w) focus(w); }
    }
    draw();
  };
})();
