// Console-style features: "Controller setup" (press L + R to join, like the Switch), Settings > Mouse mode & keyboard,
// Settings > Projector & screens. Everything works with a controller.
(function () {
  'use strict';
  const K = window.K, { sk, S, el, esc, nav, toast, hints, focus, ensureFocus, openLayer, closeLayer, confirm, menu } = K, U = K.ui, row = U.row, toggle = U.toggle, cyc = U.cyc;
  const X = (n, a) => sk.extras.do(n, a), say = r => toast((r && r.error) || 'That did not work');

  // ---------------- Controller setup ----------------
  // Press L + R together on a controller and it becomes the next player (the first one pressed is Player 1), the way the Switch's
  // "Change Grip/Order" works. A saves, B cancels. Live: battery of every controller, who is who.
  K.controllerSetup = function () {
    if (K.setupOpen) return; K.setupOpen = true;
    const L = el('div', 'layer'), b = el('div', 'box wide csetup'); L.appendChild(b);
    const claimed = [], seen = {}; let finished = false, timer = null, saveT = null;
    const close = () => { if (finished) return; finished = true; K.grab = null; K.setupOpen = false; clearInterval(timer); clearTimeout(saveT); closeLayer(L); };
    const want = () => Math.max(1, Math.min(2, K.pads().length));
    function draw() {
      if (!L.isConnected) return; const pads = K.pads(); b.innerHTML = '<h3>Controller setup</h3>';
      b.appendChild(el('p', 'sub', pads.length ? (claimed.length >= Math.min(2, pads.length) ? 'All set. Saving\u2026 (A saves now, B cancels)' : 'Press <b>L + R</b> together on a controller to make it Player ' + (claimed.length + 1) + '. A saves, B cancels.') : 'No controllers found. Press a button on one to wake it, or plug one in.'));
      const grid = el('div', 'cs-grid');
      pads.slice(0, 4).forEach((p, ord) => {
        const slot = claimed.indexOf(p.index), bt = K.batOrd(ord), btx = bt && bt.type === 1 ? 'Plugged in' : bt && (bt.type === 2 || bt.type === 3) ? 'Battery ' + K.batNames[bt.level].toLowerCase() : '';
        const c = el('div', 'cs-card' + (slot >= 0 ? ' claimed' : ' waiting'));
        c.innerHTML = '<div class="cs-ic">\u{1F3AE}</div><div class="cs-name">' + esc(K.padName(p.index)) + '</div><div class="cs-sub">' + esc(btx) + ' ' + K.batHtml(bt) + '</div><div class="cs-p">' + (slot >= 0 ? 'Player ' + (slot + 1) : 'Press L + R') + '</div>';
        grid.appendChild(c);
      });
      b.appendChild(grid);
      const br = el('div', 'btnrow'), ok = nav(el('button', 'btn p', claimed.length ? 'Save' : 'Done')), cx = nav(el('button', 'btn', 'Cancel')); ok.dataset.first = ''; ok.onclick = () => finish(); cx.onclick = close; br.append(ok, cx); b.appendChild(br);
      ensureFocus(L, ok);
    }
    function finish() {
      if (claimed.length) { K.assignPads(claimed[0], claimed[1]); S.active = 0; toast(claimed.length > 1 ? 'Player 1 and Player 2 are set' : 'Player 1 controller is set'); try { K.whoRefresh && K.whoRefresh(); K.batRefresh(); } catch (_) {} }
      close(); if (S.screen === 'settings') K.go('settings', { cat: 'controllers' });
    }
    K.grab = (idx, a) => {
      if (a === 'back') { close(); return true; } if (a === 'ok') { finish(); return true; }
      if (a === 'prev' || a === 'next') {
        const t = Date.now(), m = seen[idx] || (seen[idx] = {}); m[a] = t; const other = a === 'prev' ? 'next' : 'prev';
        if (m[other] && t - m[other] < 700 && !claimed.includes(idx) && claimed.length < 2) {
          claimed.push(idx); m.prev = m.next = 0; K.rumble && K.rumble(idx); K.snd && K.snd.play && K.snd.play('ok'); draw();
          if (claimed.length >= want()) { clearTimeout(saveT); saveT = setTimeout(finish, 1300); }
        }
      }
      return true;
    };
    openLayer(L, close); draw(); timer = setInterval(() => { if (!L.isConnected) return close(); draw(); }, 1500);
    hints([['L', 'Press both'], ['R', 'to join'], ['A', 'Save'], ['B', 'Cancel']]);
  };


  // ---------------- "Switch" home mode: a dock of round buttons under the row of square icons ----------------
  K.switchDock = function (root) {
    const dock = el('div', 'swdock'), label = el('div', 'swlabel', ''); const items = [
      ['\u{1F6D2}', 'Store', () => K.go('store')], ['\u{1F4F8}', 'Album', () => K.go('settings', { cat: 'shots' })], ['\u{1F3AE}', 'Controllers', () => (K.controllerSetup ? K.controllerSetup() : K.go('settings', { cat: 'controllers' }))],
      ['\u266A', 'SKMusic', () => K.go('music')], ['\u{1F5A5}', 'Servers', () => K.go('servers')], ['\u2699', 'Settings', () => K.go('settings')], ['\u{1F319}', 'Sleep', async () => { const x = await X('sysScreenOff'); if (x && x.ok === false) say(x); }]];
    items.forEach(([ic, name, fn]) => { const b = nav(el('button', 'swbtn', ic)); b.setAttribute('aria-label', name); b.onclick = fn; dock.appendChild(b); });
    K.modeTimers = K.modeTimers || []; K.modeTimers.push(setInterval(() => { const c = K.current && K.current(); label.textContent = c && dock.contains(c) ? c.getAttribute('aria-label') || '' : ''; }, 150));
    const user = (S.players || [])[0]; const who = el('div', 'swwho', user ? esc(user.nick || user.u) : ''); root.append(dock, label, who);
  };

  K.settingsPages = K.settingsPages || {};
  // ---------------- Settings > Mouse mode & keyboard ----------------
  K.settingsPages.mouse = pane => {
    const h = t => pane.appendChild(el('h2', '', t)), sub = t => pane.appendChild(el('div', 'sub', t));
    async function draw() {
      pane.innerHTML = ''; h('Mouse mode & keyboard');
      sub('Some programs (launchers, installers, Windows itself) do not understand a controller. Turn on mouse mode and your controller moves the pointer and types, so you never have to reach for a keyboard or mouse.');
      const r = await X('sysDesk'); if (!pane.isConnected) return; if (!r || !r.ok) return sub('Mouse mode is not available here.');
      const set = async patch => { const x = await X('sysDeskSet', { patch }); if (!x || !x.ok) say(x); draw(); };
      if (!r.helper) pane.appendChild(el('div', 'salert', 'The controller helper is not running, so mouse mode cannot start yet. Settings > Extras & QOL > Copy diagnostics says why.'));
      pane.appendChild(toggle('Mouse mode', r.on ? 'On: the controller is a mouse and keyboard right now (it also stops steering SKBox)' : 'Off', r.on, async v => { const x = await X('sysDeskToggle', { on: v }); if (!x || !x.ok) say(x); draw(); }));
      pane.appendChild(cyc('Pointer speed', 'How fast the left stick moves the pointer', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => [String(n), String(n)]), () => String(r.speed), v => set({ deskSpeed: +v })));
      pane.appendChild(toggle('Hold View + Start to switch it', 'Works from anywhere, even inside another program. Hold both for about 1.5 seconds.', r.chord, v => set({ deskChord: v })));
      pane.appendChild(toggle('Turn it off when a game starts', 'So the game gets the controller back', r.auto, v => set({ deskAutoOff: v })));
      pane.appendChild(row('Fix the controller helper', 'Rebuilds and restarts the little program that reads the controller. Try this if the SK menu or mouse mode ignores the controller.', '\u{1F527}', async () => { const x = await X('sysHelperFix'); if (!x || !x.ok) say(x); else toast('Restarting the controller helper\u2026'); setTimeout(draw, 3000); }));
      pane.appendChild(el('h3', 'autoh', 'What the buttons do'));
      [['Left stick', 'Moves the pointer'], ['Right stick', 'Scrolls'], ['A or right trigger', 'Left click (hold to drag)'], ['X or left trigger', 'Right click'], ['B', 'Esc'], ['Y', 'Opens the on-screen keyboard and types what you write'], ['D-pad', 'Arrow keys'], ['LB / RB', 'Alt + Tab / Tab'], ['Menu (Start)', 'The Windows key'], ['View', 'Task view'], ['Press right stick', 'Middle click']].forEach(x => pane.appendChild(row(x[0], x[1], '')));
      pane.appendChild(el('div', 'sub', 'Programs running as administrator ignore mouse mode. Start SKBox as administrator if you need that.'));
    }
    draw();
  };

  // ---------------- Settings > Project mode ----------------
  K.settingsPages.screens = pane => {
    const h = t => pane.appendChild(el('h2', '', t)), sub = t => pane.appendChild(el('div', 'sub', t));
    async function draw() {
      pane.innerHTML = ''; h('Project mode');
      sub('Pick ONE screen (a projector or TV) to be the project screen. It stays switched off, not even a monitor to Windows, until SKBox opens. Then SKBox turns it on and shows itself there. Your other screens are never touched.');
      const r = await X('sysProj', { live: true }); if (!pane.isConnected) return; if (!r || !r.ok) return sub('Not available here.');
      if (!r.win) sub('This works on Windows only.');
      if (!r.helper) pane.appendChild(el('div', 'salert', 'The controller helper is not running, so SKBox cannot switch screens yet. Mouse mode & keyboard > Fix the controller helper may help.'));
      const set = async patch => { const x = await X('sysProjSet', { patch }); if (!x || !x.ok) say(x); draw(); };
      pane.appendChild(toggle('Project mode', 'Turn the project screen on when SKBox opens and off when it closes', r.on, v => set({ projOn: v })));
      const cur = r.screens.find(x => x.id === r.screen);
      pane.appendChild(row('Project screen', r.screen ? (cur ? (cur.active ? 'On right now' : 'Off right now') : 'Not connected right now') : 'Choose which screen it is', esc(r.screenName || 'Not chosen'), () => {
        if (!r.screens.length) return toast(r.helper ? 'No screens were found' : 'The helper is not running');
        menu('Which screen is the project screen?', r.screens.map(x => ({ label: x.name + '  \u00B7  ' + (x.active ? 'on' : 'off') + (x.geo ? '  \u00B7  ' + x.w + '\u00D7' + x.h : '') + (x.geo && x.x === 0 && x.y === 0 ? '  \u00B7  main screen' : '') + (x.id === r.screen ? '  \u2713' : ''), fn: () => { if (x.geo && x.x === 0 && x.y === 0) return toast('That is your main screen. Pick another one.'); set({ projScreen: x.id, projScreenName: x.name }); } })).concat([{ label: 'Back', fn: () => {} }]));
      }));
      pane.appendChild(toggle('Start in Project mode every time', r.auto ? 'SKBox opens on the project screen whenever it starts' : 'Off: SKBox starts normally. Use the SK menu, the button below, or the Desktop shortcut to start Project mode', r.auto, v => set({ projAuto: v })));
      pane.appendChild(cyc('When SKBox closes', 'Even if SKBox crashes, the helper still turns the project screen off', [['off', 'Turn the project screen off'], ['keep', 'Leave it on']], () => r.exit, v => set({ projExit: v })));
      pane.appendChild(row(r.active ? 'Turn Project mode off now' : 'Turn Project mode on now', r.active ? 'Project screen is on and SKBox is showing there' : 'Switches the project screen on and moves SKBox to it', r.active ? '\u25A0' : '\u25B6', async () => { const x = await X(r.active ? 'sysProjOff' : 'sysProjNow'); if (!x || x.ok === false) say(x); else toast(r.active ? 'Project mode is off' : 'Project mode is on'); draw(); }));
      pane.appendChild(row('Make a Desktop shortcut', 'A \u201CSKBox (Project mode)\u201D shortcut that always starts SKBox in Project mode', '\u{1F517}', async () => { const x = await X('sysProjShortcut'); if (!x || !x.ok) say(x); else toast('Shortcut made on your Desktop'); }));
      if (r.note) pane.appendChild(el('div', 'salert', esc(r.note)));
      if (r.last) pane.appendChild(row('Last thing Windows said', 'Paste this if Project mode does not switch the screen. A, B or C is which method worked.', esc(r.last.length > 60 ? r.last.slice(0, 60) + '\u2026' : r.last), () => { try { navigator.clipboard.writeText(r.last); toast('Copied'); } catch (_) { toast(r.last); } }));
      pane.appendChild(el('h3', 'autoh', 'Screens Windows can see'));
      if (!r.screens.length) sub('None listed.'); r.screens.forEach(x => pane.appendChild(row(x.name, x.active ? 'On' + (x.geo ? ' \u00B7 ' + x.w + '\u00D7' + x.h : '') : 'Off', x.id === r.screen ? 'project screen' : '')));
      pane.appendChild(el('h3', 'autoh', 'Screen off'));
      pane.appendChild(row('Turn the screens off', 'Like the Switch\u2019s sleep mode: the picture goes dark, the PC keeps running, and any controller press wakes it', '\u{1F319}', async () => { const x = await X('sysScreenOff'); if (!x || !x.ok) say(x); }));
      pane.appendChild(el('div', 'sub', 'If a screen ever stays dark, press Windows key + P, or turn Project mode off here.'));
    }
    draw();
  };
})();
