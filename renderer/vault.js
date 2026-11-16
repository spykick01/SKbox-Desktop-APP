// Settings > Save Vault: automatic backups of game saves, with restore. Works with a controller (A opens, B goes back).
(function () {
  'use strict';
  const K = window.K, { sk, S, el, esc, nav, toast, focus, ensureFocus, confirm, menu, osk, busy } = K, U = K.ui, row = U.row, toggle = U.toggle, cyc = U.cyc;
  const X = (n, a) => sk.extras.do(n, a), say = r => toast((r && r.error) || 'That did not work');
  const gbT = b => b >= 1073741824 ? (b / 1073741824).toFixed(1) + ' GB' : b >= 1048576 ? Math.round(b / 1048576) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
  const agoT = t => { if (!t) return 'never'; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; };
  const when = t => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const WHY = { manual: 'You', 'before-play': 'Game started', 'after-play': 'Game closed', 'while-playing': 'While playing', 'before-restore': 'Before a restore' };

  K.settingsPages = K.settingsPages || {};
  K.settingsPages.vault = pane => {
    pane._vaultBack = null;
    const h = t => pane.appendChild(el('h2', '', t)), sub = t => pane.appendChild(el('div', 'sub', t));

    // ----- overview: settings + every game -----
    async function overview(keepId) {
      pane._vaultBack = null; pane.innerHTML = ''; h('Save Vault'); sub('SKBox copies your save games for you, so a bad save, a crash or a reinstall never costs you your progress. Pick the folders for a game once (SKBox finds many by itself) and it does the rest.');
      const r = await X('vltInfo'); if (!pane.isConnected) return; if (!r || !r.ok) return sub('The Save Vault is not available.');
      const c = r.cfg, set = async patch => { const x = await X('vltSetCfg', { patch }); if (!x || !x.ok) say(x); overview(); };
      pane.appendChild(toggle('Automatic save backups', 'Turn all automatic backups on or off. You can still back up by hand.', c.on, v => set({ on: v })));
      pane.appendChild(toggle('Back up when a game starts', 'A copy of your saves before you play, in case something goes wrong.', c.launch, v => set({ launch: v })));
      pane.appendChild(toggle('Back up after a game closes', 'A copy once you are done, so your newest progress is safe.', c.close, v => set({ close: v })));
      pane.appendChild(cyc('While playing, every', 'A copy now and then during a long session', [['0', 'Off'], ['10', '10 minutes'], ['20', '20 minutes'], ['30', '30 minutes'], ['60', 'Hour']], () => String(c.everyMin), v => set({ everyMin: +v })));
      pane.appendChild(cyc('Keep the newest', 'Older copies are deleted (pinned ones are never deleted). Each game can change this.', [3, 5, 10, 20, 50].map(n => [String(n), String(n)]), () => String(c.keep), v => set({ keep: +v })));
      pane.appendChild(row('Vault location', r.root + ' \u00B7 ' + gbT(r.total) + ' used' + (r.free != null ? ' \u00B7 ' + gbT(r.free) + ' free' : ''), 'Change\u2026', () => locationMenu(r)));
      pane.appendChild(el('h3', 'autoh', 'Games'));
      if (!r.games.length) sub('Add a game first (Settings > Apps) and it will show up here.');
      let first = null; r.games.forEach(g => { const rw = row(g.name, g.paths ? (g.snaps ? g.snaps + ' backup' + (g.snaps === 1 ? '' : 's') + ' \u00B7 last ' + agoT(g.last) + ' \u00B7 ' + gbT(g.bytes) : 'Set up \u00B7 no backups yet') : 'Not set up yet', g.paths ? '\u2713' : '\u2192', () => gameView(g.id)); rw.dataset.gid = g.id; pane.appendChild(rw); if (!first) first = rw; if (keepId === g.id) first = rw; });
      if (keepId) { const w = pane.querySelector('[data-gid="' + keepId + '"]'); if (w) focus(w); }
    }
    function locationMenu(r) {
      const pick = (to) => { const fp = String(to).replace(/[\\/]+$/, ''); menu('Use ' + (/vault/i.test(fp.split(/[\\/]/).pop()) ? fp : fp + '\\SKBox Vault') + '?', [
        { label: r.total ? 'Move my backups there (' + gbT(r.total) + ')' : 'Use this folder', fn: () => mv(to, !!r.total) }, ...(r.total ? [{ label: 'Only use it for new backups', fn: () => mv(to, false) }] : []), { label: 'Cancel', fn: () => {} }]); };
      const mv = async (to, move) => { const stop = busy('Moving the Vault\u2026'); const x = await X('vltMoveRoot', { to, move }); stop(); if (!x || !x.ok) say(x); else toast(x.moved ? 'Moved to ' + x.root : 'New backups go to ' + x.root); overview(); };
      const items = [{ label: 'Choose a folder or drive\u2026', fn: async () => { const f = await sk.pickFile('folder'); if (f) pick(f); } }, { label: 'Type a path, like D:\\', fn: () => osk({ title: 'Folder or drive, like D:\\', value: '', submitLabel: 'Next', onDone: v => { v = (v || '').trim().replace(/^"|"$/g, ''); if (v) pick(v); }, onCancel: () => {} }) }];
      if (!r.isDefault) items.push({ label: 'Go back to the default', fn: () => mv(r.def, !!r.total) }); items.push({ label: 'Close', fn: () => {} }); menu('Where the Vault lives', items);
    }

    // ----- one game -----
    async function gameView(id, keepName) {
      const g = await X('vltGame', { id }); if (!pane.isConnected) return; if (!g || !g.ok) { say(g); return overview(); }
      pane._vaultBack = () => { overview(id); return true; }; pane.innerHTML = ''; h(g.name);
      const back = nav(el('button', 'btn', '\u2190 All games')); back.onclick = () => overview(id); pane.appendChild(back);
      if (g.running) sub('This game is running. You can back up, but restoring needs the game closed.');
      pane.appendChild(el('h3', 'autoh', 'Save folders'));
      if (!g.paths.length) sub('None yet. Try "Find save folders automatically", or add the folder yourself.');
      g.paths.forEach(p => pane.appendChild(row(p.path.split(/[\\/]/).slice(-3).join('\\'), p.path + (p.exists ? '' : ' \u00B7 not found right now'), 'Remove', () => confirm('Stop backing up this folder?', p.path + '\n\nYour existing backups stay in the Vault.', 'Remove', async () => { await X('vltRemovePath', { id, path: p.path }); gameView(id); }, true))));
      pane.appendChild(row('Find save folders automatically', 'Looks in the usual places for this game or emulator', '\u{1F50E}', async () => { const x = await X('vltDetect', { id, add: true }); if (!x || !x.ok) return say(x); toast(x.found.length ? 'Added ' + x.found.length + ' folder' + (x.found.length === 1 ? '' : 's') : 'Nothing new found. Add the folder yourself.'); gameView(id); }));
      pane.appendChild(row('Add a save folder\u2026', 'Pick the folder where this game keeps its saves', '+', async () => { const f = await sk.pickFile('folder'); if (!f) return; const x = await X('vltAddPath', { id, path: f }); if (!x || !x.ok) say(x); gameView(id); }));
      pane.appendChild(row('Add a save file\u2026', 'For games that keep one save file', '+', async () => { const f = await sk.pickFile('any'); if (!f) return; const x = await X('vltAddPath', { id, path: f }); if (!x || !x.ok) say(x); gameView(id); }));
      pane.appendChild(cyc('Keep the newest', 'Copies kept for this game', [3, 5, 10, 20, 50].map(n => [String(n), String(n)]), () => String(g.keep), async v => { await X('vltSetKeep', { id, keep: +v }); g.keep = +v; }));
      pane.appendChild(el('h3', 'autoh', 'Backups'));
      pane.appendChild(row('Back up now', g.paths.length ? 'Makes a copy right now' : 'Add a save folder first', '\u{1F6E1}', async () => { const stop = busy('Backing up\u2026'); const x = await X('vltSnapshot', { id }); stop(); if (!x || !x.ok) say(x); else toast('Backed up ' + x.files + ' file' + (x.files === 1 ? '' : 's') + ' (' + gbT(x.bytes) + ')'); gameView(id, x && x.name); }));
      if (!g.snaps.length) sub('No backups yet.');
      g.snaps.forEach(s => { const rw = row((s.pinned ? '\u{1F4CC} ' : '') + when(s.t), (WHY[s.reason] || s.reason) + ' \u00B7 ' + gbT(s.bytes) + ' \u00B7 ' + s.files + ' file' + (s.files === 1 ? '' : 's'), '\u22EF', () => snapMenu(id, s)); rw._onopts = () => snapMenu(id, s); rw.dataset.snap = s.name; pane.appendChild(rw); });
      if (keepName) { const w = pane.querySelector('[data-snap="' + keepName + '"]'); if (w) focus(w); }
      function snapMenu(id2, s) {
        menu(when(s.t), [
          { label: 'Restore this backup\u2026', fn: () => { if (g.running) return toast('Close the game first'); confirm('Restore this backup?', 'Your current save is copied into the Vault first, so you can undo this.', 'Restore', async () => { const stop = busy('Restoring\u2026'); const x = await X('vltRestore', { id: id2, name: s.name }); stop(); if (!x || !x.ok) say(x); else toast('Restored. A copy of what you had is in the Vault.'); gameView(id2); }); } },
          { label: s.pinned ? 'Unpin (allow it to be deleted)' : 'Pin (never delete automatically)', fn: async () => { await X('vltPin', { id: id2, name: s.name }); gameView(id2, s.name); } },
          { label: 'Delete\u2026', fn: () => confirm('Delete this backup?', when(s.t) + ' will be deleted for good.', 'Delete', async () => { await X('vltDelete', { id: id2, name: s.name }); gameView(id2); }, true) },
          { label: 'Cancel', fn: () => {} }]);
      }
    }
    overview();
  };
  sk.on('vault:note', m => { if (m && m.text) toast('Save Vault: ' + m.text); });
})();
