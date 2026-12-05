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

  // ---------------- Settings > Projector & screens ----------------
  K.settingsPages.screens = pane => {
    const h = t => pane.appendChild(el('h2', '', t)), sub = t => pane.appendChild(el('div', 'sub', t));
    const MODES = [['extend', 'Extend (both screens)'], ['external', 'Second screen only'], ['clone', 'Duplicate']];
    async function draw() {
      pane.innerHTML = ''; h('Projector & screens');
      sub('Keep your projector or TV switched off as a screen until SKBox opens. SKBox turns it on when it starts, shows itself there, and puts things back when it closes.');
      const r = await X('sysProj'); if (!pane.isConnected) return; if (!r || !r.ok) return sub('Not available here.');
      if (!r.win) sub('This works on Windows only.');
      const set = async patch => { const x = await X('sysProjSet', { patch }); if (!x || !x.ok) say(x); draw(); };
      pane.appendChild(toggle('Use a projector or second screen', 'Switched on only while SKBox is open', r.on, v => set({ projOn: v })));
      pane.appendChild(cyc('When SKBox opens', 'Extend keeps your PC screen too. Second screen only turns the PC screen off while SKBox runs.', MODES, () => r.mode, v => set({ projMode: v })));
      pane.appendChild(cyc('When SKBox closes', 'The projector stops being a screen again', [['internal', 'PC screen only'], ['keep', 'Leave it as it is']], () => r.exit, v => set({ projExit: v })));
      pane.appendChild(row('Screens found right now', r.list.map(d => d.w + '\u00D7' + d.h + (d.primary ? ' (main)' : '')).join('  \u00B7  ') || String(r.screens), String(r.screens)));
      if (r.note) pane.appendChild(el('div', 'salert', esc(r.note)));
      pane.appendChild(row('Turn it on now', 'Try it without restarting SKBox', '\u25B6', async () => { const x = await X('sysProjNow'); if (!x || !x.ok) say(x); else toast('Second screen is on'); draw(); }));
      pane.appendChild(row('Turn it off now', 'PC screen only, like Windows key + P', '\u25A0', async () => { await X('sysProjOff'); toast('PC screen only'); draw(); }));
      pane.appendChild(el('h3', 'autoh', 'Screen off'));
      pane.appendChild(row('Turn the screens off', 'Like the Switch\u2019s sleep mode: the picture goes dark, the PC keeps running, and any controller press wakes it', '\u{1F319}', async () => { const x = await X('sysScreenOff'); if (!x || !x.ok) say(x); }));
      pane.appendChild(el('div', 'sub', 'If the picture ever stays dark, press Windows key + P and choose \u201CPC screen only\u201D.'));
    }
    draw();
  };
})();
