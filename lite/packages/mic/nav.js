// Controller + keyboard navigation shared by every Lite app. Mouse needs nothing. Arrow keys / d-pad / left stick move focus between
// [data-nav] elements (buttons, inputs, rows, cards) by position. A or Enter = click, B or Esc = back, LB/RB = previous/next section,
// X/Y/Start run the page's own handlers (window.LITE_PAD). It sleeps when no controller is connected and no key is pressed, so it costs nothing.
(function () {
  var SEL = '[data-nav]:not([disabled]), button:not([disabled]), input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea, [tabindex="0"]';
  function vis(el) { var r = el.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return false; var cs = getComputedStyle(el); return cs.visibility !== 'hidden' && cs.display !== 'none'; }
  function scope() { var m = document.querySelector('.ov:last-of-type .modal, .ov .modal'); return m || document.body; }
  function items() { return Array.prototype.filter.call(scope().querySelectorAll(SEL), vis); }
  function center(r) { return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  function move(dir) {
    var list = items(), cur = document.activeElement && list.indexOf(document.activeElement) >= 0 ? document.activeElement : null;
    if (!cur) { var first = list.filter(function (e) { return e.hasAttribute('data-nav-first'); })[0] || list[0]; if (first) focus(first); return; }
    var c = center(cur.getBoundingClientRect()), best = null, bs = 1e9;
    list.forEach(function (e) {
      if (e === cur) return; var p = center(e.getBoundingClientRect()), dx = p.x - c.x, dy = p.y - c.y, ok = dir === 'l' ? dx < -4 : dir === 'r' ? dx > 4 : dir === 'u' ? dy < -4 : dy > 4; if (!ok) return;
      var main = (dir === 'l' || dir === 'r') ? Math.abs(dx) : Math.abs(dy), cross = (dir === 'l' || dir === 'r') ? Math.abs(dy) : Math.abs(dx), s = main + cross * 2.2; if (s < bs) { bs = s; best = e; }
    });
    if (best) focus(best);
  }
  function focus(e) { e.focus({ preventScroll: true }); e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  function typing() { var a = document.activeElement; return a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && !/^(button|checkbox|range)$/.test(a.type || ''); }
  document.addEventListener('keydown', function (ev) {
    document.body.classList.remove('pad'); if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
    var k = ev.key, map = { ArrowLeft: 'l', ArrowRight: 'r', ArrowUp: 'u', ArrowDown: 'd' };
    if (map[k] && !typing() && !(document.activeElement && document.activeElement.type === 'range' && (k === 'ArrowLeft' || k === 'ArrowRight'))) { ev.preventDefault(); move(map[k]); }
    else if (k === 'Escape') { if (window.LITE_PAD && window.LITE_PAD.back) window.LITE_PAD.back(); }
  });
  // gamepad
  var prev = {}, raf = 0, last = 0, idle = 0;
  function poll(t) {
    var pads = navigator.getGamepads ? navigator.getGamepads() : [], p = null, i;
    for (i = 0; i < pads.length; i++) if (pads[i] && pads[i].connected) { p = pads[i]; break; }
    if (!p) { raf = 0; return; }
    var b = function (n) { return p.buttons[n] && p.buttons[n].pressed; }, ax = p.axes, now = t || performance.now();
    var st = { l: b(14) || ax[0] < -.6, r: b(15) || ax[0] > .6, u: b(12) || ax[1] < -.6, d: b(13) || ax[1] > .6, a: b(0), b: b(1), x: b(2), y: b(3), lb: b(4), rb: b(5), start: b(9), back: b(8) };
    ['l', 'r', 'u', 'd'].forEach(function (d) { if (st[d]) { var key = 'h' + d; if (!prev[d] || now - (prev[key] || 0) > (prev[d] === 1 ? 380 : 120)) { document.body.classList.add('pad'); if (!typing() || true) move(d); prev[key] = now; prev[d] = prev[d] ? 2 : 1; } } else prev[d] = 0; });
    var P = window.LITE_PAD || {};
    [['a', function () { var a = document.activeElement; if (a && a !== document.body) a.click(); }], ['b', P.back], ['x', P.x], ['y', P.y], ['lb', P.lb], ['rb', P.rb], ['start', P.start], ['back', P.select]].forEach(function (x) { if (st[x[0]] && !prev['b_' + x[0]]) { document.body.classList.add('pad'); if (x[1]) x[1](); } prev['b_' + x[0]] = st[x[0]]; });
    raf = setTimeout(function () { poll(performance.now()); }, 33);   // 30 checks a second is plenty and keeps the cost near zero
  }
  function start() { if (!raf) raf = setTimeout(function () { poll(performance.now()); }, 33); }
  window.addEventListener('gamepadconnected', start); window.addEventListener('gamepaddisconnected', function () { raf = 0; start(); });
  window.LITE_NAV = { move: move, focus: focus };
  setTimeout(start, 300);
})();
