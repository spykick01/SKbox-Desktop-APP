// Theme decorations: light, themed things that float over the screen (snow, petals, sparks ...). A theme picks one; Settings can turn it off.
(function () {
  'use strict';
  const K = window.K || (window.K = {}), TAU = Math.PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const mk = (n, f) => Array.from({ length: n }, f);
  const E = {
    snow: { n: 90, init: (w, h) => ({ x: rnd(0, w), y: rnd(-h, h), r: rnd(1, 4.2), v: rnd(.35, 1.1), p: rnd(0, TAU), a: rnd(.45, .95) }),
      step: (p, w, h, t, d) => { p.y += p.v * d; p.x += Math.sin(t * .8 + p.p) * .45 * d; if (p.y > h + 6) { p.y = -6; p.x = rnd(0, w); } }, draw: (c, p) => { c.fillStyle = 'rgba(255,255,255,' + p.a + ')'; c.beginPath(); c.arc(p.x, p.y, p.r, 0, TAU); c.fill(); if (p.r > 3.2) { c.fillStyle = 'rgba(255,255,255,.18)'; c.beginPath(); c.arc(p.x, p.y, p.r * 2.2, 0, TAU); c.fill(); } } },
    petals: { n: 46, init: (w, h) => ({ x: rnd(0, w), y: rnd(-h, h), r: rnd(5, 9), v: rnd(.4, 1), p: rnd(0, TAU), rot: rnd(0, TAU), rs: rnd(-.04, .04) }),
      step: (p, w, h, t, d) => { p.y += p.v * d; p.x += (Math.sin(t + p.p) * .7 + .35) * d; p.rot += p.rs * d; if (p.y > h + 10 || p.x > w + 10) { p.y = -10; p.x = rnd(-50, w); } },
      draw: (c, p) => { c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.fillStyle = 'rgba(255,182,208,.85)'; c.beginPath(); c.ellipse(0, 0, p.r, p.r * .55, 0, 0, TAU); c.fill(); c.restore(); } },
    sparks: { n: 60, init: (w, h) => ({ x: rnd(0, w), y: rnd(0, h), r: rnd(.8, 2.4), v: rnd(.5, 1.6), p: rnd(0, TAU), a: rnd(.5, 1) }),
      step: (p, w, h, t, d) => { p.y -= p.v * d; p.x += Math.sin(t * 2 + p.p) * .5 * d; if (p.y < -8) { p.y = h + 8; p.x = rnd(0, w); } },
      draw: (c, p, w, h) => { const k = Math.max(0, Math.min(1, p.y / h)); c.fillStyle = 'rgba(255,' + (150 + (1 - k) * 90 | 0) + ',60,' + p.a * (.4 + (1 - k) * .6) + ')'; c.beginPath(); c.arc(p.x, p.y, p.r, 0, TAU); c.fill(); c.fillStyle = 'rgba(255,120,40,.12)'; c.beginPath(); c.arc(p.x, p.y, p.r * 4, 0, TAU); c.fill(); } },
    leaves: { n: 34, init: (w, h) => ({ x: rnd(0, w), y: rnd(-h, h), r: rnd(6, 11), v: rnd(.35, .8), p: rnd(0, TAU), rot: rnd(0, TAU), rs: rnd(-.03, .03), c: ['120,190,90', '170,210,100', '90,160,110', '210,200,110'][Math.floor(rnd(0, 4))] }),
      step: (p, w, h, t, d) => { p.y += p.v * d; p.x += Math.sin(t * .7 + p.p) * .6 * d; p.rot += p.rs * d; if (p.y > h + 12) { p.y = -12; p.x = rnd(0, w); } },
      draw: (c, p) => { c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.fillStyle = 'rgba(' + p.c + ',.8)'; c.beginPath(); c.moveTo(0, -p.r); c.quadraticCurveTo(p.r * .8, 0, 0, p.r); c.quadraticCurveTo(-p.r * .8, 0, 0, -p.r); c.fill(); c.restore(); } },
    sparkle: { n: 36, init: (w, h) => ({ x: rnd(0, w), y: rnd(0, h), r: rnd(3, 8), p: rnd(0, TAU), s: rnd(.8, 2.2) }),
      step: () => {}, draw: (c, p, w, h, t) => { const a = Math.max(0, Math.sin(t * p.s + p.p)); if (a < .05) return; c.fillStyle = 'rgba(255,255,255,' + a * .9 + ')'; c.beginPath(); c.moveTo(p.x, p.y - p.r * a); c.quadraticCurveTo(p.x, p.y, p.x + p.r * a, p.y); c.quadraticCurveTo(p.x, p.y, p.x, p.y + p.r * a); c.quadraticCurveTo(p.x, p.y, p.x - p.r * a, p.y); c.quadraticCurveTo(p.x, p.y, p.x, p.y - p.r * a); c.fill(); } },
    bubbles: { n: 30, init: (w, h) => ({ x: rnd(0, w), y: rnd(0, h), r: rnd(4, 20), v: rnd(.25, .9), p: rnd(0, TAU) }),
      step: (p, w, h, t, d) => { p.y -= p.v * d; p.x += Math.sin(t + p.p) * .4 * d; if (p.y < -30) { p.y = h + 30; p.x = rnd(0, w); } },
      draw: (c, p) => { c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 1.2; c.beginPath(); c.arc(p.x, p.y, p.r, 0, TAU); c.stroke(); c.fillStyle = 'rgba(255,255,255,.12)'; c.fill(); c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.arc(p.x - p.r * .35, p.y - p.r * .35, p.r * .18, 0, TAU); c.fill(); } },
    dust: { n: 50, init: (w, h) => ({ x: rnd(0, w), y: rnd(0, h), r: rnd(.6, 1.8), p: rnd(0, TAU), s: rnd(.1, .4) }),
      step: (p, w, h, t, d) => { p.x += Math.sin(t * p.s + p.p) * .25 * d; p.y += Math.cos(t * p.s * .9 + p.p) * .2 * d - .05 * d; if (p.y < -5) p.y = h + 5; }, draw: (c, p, w, h, t) => { c.fillStyle = 'rgba(255,235,190,' + (.18 + .35 * (.5 + .5 * Math.sin(t * .8 + p.p))) + ')'; c.beginPath(); c.arc(p.x, p.y, p.r, 0, TAU); c.fill(); } },
    confetti: { n: 46, init: (w, h) => ({ x: rnd(0, w), y: rnd(-h, h), w: rnd(5, 10), h: rnd(3, 6), v: rnd(.6, 1.5), p: rnd(0, TAU), rot: rnd(0, TAU), rs: rnd(-.12, .12), c: Math.floor(rnd(0, 360)) }),
      step: (p, w, h, t, d) => { p.y += p.v * d; p.x += Math.sin(t + p.p) * .8 * d; p.rot += p.rs * d; if (p.y > h + 10) { p.y = -10; p.x = rnd(0, w); } }, draw: (c, p) => { c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.fillStyle = 'hsla(' + p.c + ',90%,62%,.85)'; c.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); c.restore(); } }
  };
  K.decoNames = Object.keys(E);
  K.addDeco = (n, d) => { E[n] = d; K.decoNames = Object.keys(E); };
  let cv = null, cx = null, cur = '', parts = [], raf = 0, last = 0, W = 0, H = 0, t0 = 0, fps = 30;
  function size() { if (!cv) return; W = window.innerWidth; H = window.innerHeight; if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; if (cur) parts = mk(E[cur].n, () => E[cur].init(W, H)); } }
  function loop(ts) { raf = requestAnimationFrame(loop); if (!cur || document.hidden) return; if (ts - last < 1000 / fps - 2) return; const d = Math.min(3, (ts - last) / 16.7 || 1); last = ts; const t = (ts - t0) / 1000, e = E[cur]; cx.clearRect(0, 0, W, H); for (const p of parts) { e.step(p, W, H, t, d); e.draw(cx, p, W, H, t); } }
  K.setDeco = function (name, opt) {
    cv = cv || document.getElementById('decofx'); if (!cv) return; name = E[name] ? name : ''; if (opt && opt.fps) fps = opt.fps;
    document.body.classList.toggle('hasDeco', !!name);
    if (!name) { cur = ''; cancelAnimationFrame(raf); raf = 0; if (cx) cx.clearRect(0, 0, W, H); return; }
    cx = cv.getContext('2d'); cur = name; t0 = performance.now(); size(); parts = mk(E[name].n, () => E[name].init(W, H)); if (!raf) raf = requestAnimationFrame(loop);
  };
  window.addEventListener('resize', size);
})();
