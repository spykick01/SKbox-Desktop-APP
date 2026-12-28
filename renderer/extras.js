// SKExtras: install the lightweight apps (SKServers LITE, SKMusic LITE, SKMic) to the drive and folder you choose, update, move, reinstall and remove them.
(function () {
  'use strict';
  const K = window.K, { sk, S, el, esc, nav, toast, hints, focus, confirm, menu, osk } = K;
  const X = (n, a) => sk.extras.do(n, a), say = r => toast((r && r.error) || 'That did not work');
  const gbT = b => b >= 1073741824 ? (b / 1073741824).toFixed(b >= 1e11 ? 0 : 1) + ' GB' : Math.max(1, Math.round(b / 1048576)) + ' MB';

  K.screens.extras = async function (root) {
    hints([['A', 'Open'], ['B', 'Back']]); S.backFn = () => K.go('home');
    root.innerHTML = '<div class="page"><h1>SKExtras</h1><div class="sub">Small, fast versions of SK apps that run in their own window and use the same servers and SKMusic account as SKBox. Install them on any drive.</div><div class="sgrid xgrid"></div><div class="xset"></div></div>';
    const grid = root.querySelector('.xgrid'), set = root.querySelector('.xset');
    let data = null;
    const load = async keep => { const r = await X('sxList'); if (!r || !r.ok) return say(r); data = r; draw(keep); };
    const where = (title, cb) => {
      const d = (data.drives || []).map(x => ({ label: x.label + '  \u00B7  ' + gbT(x.freeBytes) + ' free of ' + gbT(x.totalBytes), fn: () => cb(x.path) }));
      menu(title, [...d,
        { label: 'Choose a folder\u2026', fn: async () => { const f = await sk.pickFile('folder'); if (f) cb(f); } },
        { label: 'Type a path, like D:\\Apps', fn: () => osk({ title: 'Folder or drive, like D:\\Apps', value: '', submitLabel: 'Next', onDone: v => { v = (v || '').trim().replace(/^"|"$/g, ''); if (v) cb(v); }, onCancel: () => {} }) },
        ...(data.config.root ? [{ label: 'My usual place (' + data.config.root + ')', fn: () => cb(data.config.root) }] : [{ label: 'The default place (' + data.defaultRoot + ')', fn: () => cb(data.defaultRoot) }])]);
    };
    const doInstall = async (a, parent, label) => { toast(label + ' ' + a.name + '\u2026'); const r = await X(a.installed ? 'sxMove' : 'sxInstall', { id: a.id, parent }); if (!r || !r.ok) { say(r); return load(true); } await load(true); confirm(a.name + ' is ready', 'Installed in ' + r.dir + '.\n\nOpen it now?', 'Open', () => X('sxLaunch', { app: a.id }).then(x => { if (!x || !x.ok) say(x); })); };
    const appMenu = a => {
      if (!a.installed) return menu(a.name, [{ label: 'Install\u2026 (pick a drive or folder)', fn: () => where('Install ' + a.name + ' to\u2026', p => doInstall(a, p, 'Installing')) }, { label: 'Close', fn: () => {} }]);
      menu(a.name, [
        { label: 'Open', fn: async () => { const r = await X('sxLaunch', { app: a.id }); if (!r || !r.ok) say(r); else toast('Opening ' + a.name + '\u2026'); } },
        ...(a.updateAvailable ? [{ label: 'Update to ' + a.available, fn: async () => { const r = await X('sxUpdate', { id: a.id }); toast(r && r.ok ? a.name + ' updated' : 'Could not update'); load(true); } }] : []),
        { label: 'Move to another drive or folder\u2026', fn: () => where('Move ' + a.name + ' to\u2026', p => doInstall(a, p, 'Moving')) },
        { label: 'Reinstall (fresh copy of the app)', fn: () => confirm('Reinstall ' + a.name + '?', 'Replaces the app files with a fresh copy. Your servers, music and settings are not touched.', 'Reinstall', async () => { const r = await X('sxReinstall', { id: a.id }); toast(r && r.ok ? 'Reinstalled' : ((r && r.error) || 'Could not reinstall')); load(true); }) },
        { label: 'Show its folder', fn: () => X('sxOpenFolder', { id: a.id }) },
        { label: 'Uninstall', fn: () => confirm('Uninstall ' + a.name + '?', (a.id === 'servers' ? 'Your servers are not deleted. They stay in SKBox.' : a.id === 'music' ? 'Your playlists stay in your SKMusic account.' : 'Your mic profiles can be kept.') + '\n\nThis only removes the Lite app.', 'Uninstall', async () => { const r = await X('sxUninstall', { id: a.id }); toast(r && r.ok ? (r.note || a.name + ' removed') : ((r && r.error) || 'Could not remove it')); load(true); }) },
        { label: 'Close', fn: () => {} }]);
    };
    const draw = keep => {
      const idx = keep && K.current() ? Array.from(root.querySelectorAll('[data-nav]')).indexOf(K.current()) : -1; grid.innerHTML = '';
      const up = data.apps.filter(a => a.updateAvailable);
      data.apps.forEach(a => {
        const st = a.installed ? (a.updateAvailable ? 'Update ' + a.version + ' \u2192 ' + a.available : 'Installed \u00B7 ' + a.version) : (a.missing ? 'Files missing: install again' : 'Not installed');
        const c = nav(el('button', 'scard xcard' + (a.installed ? ' on' : ''), '<img class="xico" src="' + a.icon + '" alt=""><b>' + esc(a.name) + '</b><small>' + esc(a.blurb) + '</small><em class="' + (a.updateAvailable ? 'warn' : '') + '">' + esc(st) + (a.installed ? ' \u00B7 ' + esc(a.where) : '') + '</em>'));
        c.onclick = () => appMenu(a); grid.appendChild(c);
      });
      set.innerHTML = ''; const cf = data.config;
      const mk = (txt, fn) => { const b = nav(el('button', 'btn', txt)); b.onclick = fn; set.appendChild(b); return b; };
      if (up.length) mk('Update all (' + up.length + ')', async () => { await X('sxUpdate', {}); toast('Updated'); load(true); }).classList.add('p');
      mk('Usual install place: ' + (cf.root || data.defaultRoot), () => where('Install apps to\u2026', async p => { await X('sxConfig', { root: p }); toast('Saved'); load(true); }));
      mk('Start Menu shortcuts: ' + (cf.shortcuts.startMenu ? 'On' : 'Off'), async () => { await X('sxConfig', { shortcuts: { startMenu: !cf.shortcuts.startMenu, desktop: cf.shortcuts.desktop } }); load(true); });
      mk('Desktop shortcuts: ' + (cf.shortcuts.desktop ? 'On' : 'Off'), async () => { await X('sxConfig', { shortcuts: { startMenu: cf.shortcuts.startMenu, desktop: !cf.shortcuts.desktop } }); load(true); });
      if (data.apps.some(a => a.id === 'ai' && a.installed)) mk('Start SKAI with Windows (so your phone can reach it): ' + (cf.aiAutoStart ? 'On' : 'Off'), async () => { await X('sxConfig', { aiAutoStart: !cf.aiAutoStart }); toast(cf.aiAutoStart ? 'SKAI will not start with Windows' : 'SKAI will start quietly with Windows'); load(true); });
      mk('SKMic mute hotkey: ' + (cf.micHotkey || 'none'), () => osk({ title: 'Mute hotkey, like Ctrl+Alt+M (empty = off)', value: cf.micHotkey || '', submitLabel: 'Save', onDone: async v => { await X('sxConfig', { micHotkey: (v || '').trim() }); toast('Saved. Restart SKMic to use it.'); load(true); }, onCancel: () => {} }));
      mk('SKMic overlay hotkey: ' + (cf.overlayHotkey || 'none'), () => osk({ title: 'Overlay hotkey, like Ctrl+Alt+O (empty = off)', value: cf.overlayHotkey || '', submitLabel: 'Save', onDone: async v => { await X('sxConfig', { overlayHotkey: (v || '').trim() }); toast('Saved. Restart SKMic to use it.'); load(true); }, onCancel: () => {} }));
      const l = root.querySelectorAll('[data-nav]'); if (l.length) focus(l[idx >= 0 ? Math.min(idx, l.length - 1) : 0]);
    };
    await load(false);
  };
})();
