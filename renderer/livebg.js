// Live backgrounds: small animated scenes drawn on one canvas behind everything. Light on the GPU, paused when the window is hidden.
(function () {
  'use strict';
  const K = window.K || (window.K = {});
  const TAU = Math.PI * 2;
  const rng = seed => () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const lin = (c, w, h, stops, x0, y0, x1, y1) => { const g = c.createLinearGradient(x0 || 0, y0 || 0, x1 === undefined ? 0 : x1, y1 === undefined ? h : y1); stops.forEach(s => g.addColorStop(s[0], s[1])); return g; };
  const glow = (c, x, y, r, col, a) => { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, col.replace('A', a)); g.addColorStop(1, col.replace('A', 0)); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); };
  const stars = (R, n) => Array.from({ length: n }, () => ({ x: R(), y: R() * 0.75, r: R() * 1.3 + 0.3, p: R() * TAU, s: R() * 1.5 + 0.5 }));
  const drawStars = (c, st, w, h, t, a) => { st.forEach(s => { const al = (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.s + s.p))) * a; c.fillStyle = 'rgba(255,255,255,' + al.toFixed(3) + ')'; c.beginPath(); c.arc(s.x * w, s.y * h, s.r, 0, TAU); c.fill(); }); };

  // each effect: init(R, w, h) -> state, draw(c, w, h, t, st, dt)
  const FX = {
    aurora: {
      init: R => ({ st: stars(R, 160), rib: [{ y: .34, a: .09, f: 1.4, s: .22, h: .3, c: ['rgba(60,255,170,', 'rgba(40,200,160,'] }, { y: .27, a: .07, f: 2.1, s: -.17, h: .26, c: ['rgba(80,180,255,', 'rgba(60,120,255,'] }, { y: .4, a: .1, f: 1.1, s: .13, h: .22, c: ['rgba(190,110,255,', 'rgba(130,80,255,'] }, { y: .31, a: .06, f: 2.8, s: .3, h: .2, c: ['rgba(120,255,210,', 'rgba(60,255,150,'] }] }),
      draw(c, w, h, t, S) {
        c.fillStyle = lin(c, w, h, [[0, '#010510'], [.55, '#051a2c'], [1, '#0a2a33']]); c.fillRect(0, 0, w, h); drawStars(c, S.st, w, h, t, .9);
        c.globalCompositeOperation = 'lighter';
        S.rib.forEach((r, i) => { const top = [], bot = []; for (let x = 0; x <= w; x += 12) { const u = x / w, base = h * r.y + Math.sin(u * TAU * r.f + t * r.s) * h * r.a + Math.sin(u * TAU * r.f * 2.3 - t * r.s * 1.7) * h * r.a * .4, th = h * r.h * (0.6 + 0.4 * Math.sin(u * 5 + t * .4 + i)); top.push([x, base]); bot.push([x, base + th]); }
          c.beginPath(); top.forEach((p, k) => (k ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); for (let k = bot.length - 1; k >= 0; k--) c.lineTo(bot[k][0], bot[k][1]); c.closePath();
          const g = c.createLinearGradient(0, h * (r.y - r.a), 0, h * (r.y + r.h)); g.addColorStop(0, r.c[0] + '0.0)'); g.addColorStop(.25, r.c[0] + '0.55)'); g.addColorStop(.6, r.c[1] + '0.22)'); g.addColorStop(1, r.c[1] + '0)'); c.fillStyle = g; c.fill(); });
        c.globalCompositeOperation = 'source-over'; c.fillStyle = lin(c, w, h, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,10,12,.8)']], 0, h * .82, 0, h); c.fillRect(0, h * .82, w, h * .18);
      }
    },
    warp: {
      init: R => ({ s: Array.from({ length: 260 }, () => ({ x: (R() - .5) * 2, y: (R() - .5) * 2, z: R(), c: R() })) }),
      draw(c, w, h, t, S, dt) {
        c.fillStyle = 'rgba(2,3,14,.4)'; c.fillRect(0, 0, w, h); const cx = w / 2, cy = h / 2, sp = dt * .00045 * 60;
        S.s.forEach(p => { const z0 = p.z; p.z -= sp; if (p.z <= .02) { p.x = (Math.random() - .5) * 2; p.y = (Math.random() - .5) * 2; p.z = 1; return; } const k0 = 1 / (z0 + .05), k1 = 1 / (p.z + .05), x0 = cx + p.x * k0 * w * .11, y0 = cy + p.y * k0 * h * .11, x1 = cx + p.x * k1 * w * .11, y1 = cy + p.y * k1 * h * .11;
          const a = Math.min(.9, (1 - p.z) * 1.1 + .05); c.strokeStyle = p.c > .7 ? 'rgba(150,190,255,' + a + ')' : p.c > .4 ? 'rgba(255,255,255,' + a + ')' : 'rgba(255,200,170,' + a * .8 + ')'; c.lineWidth = 0.5 + (1 - p.z) * 1.1; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); });
        glow(c, cx, cy, h * .5, 'rgba(90,110,255,A)', .06);
      }
    },
    waves: {
      init: R => ({ st: stars(R, 70) }),
      draw(c, w, h, t, S) {
        c.fillStyle = lin(c, w, h, [[0, '#1b0b3d'], [.35, '#6b2a7a'], [.58, '#ff7a6b'], [.7, '#ffc27a'], [1, '#2a0f45']]); c.fillRect(0, 0, w, h); drawStars(c, S.st, w, h, t, .35);
        const hy = h * .62; glow(c, w * .5, hy, h * .55, 'rgba(255,190,120,A)', .6); c.fillStyle = lin(c, w, h, [[0, '#fff2b0'], [1, '#ff8f6b']], 0, hy - h * .16, 0, hy); c.beginPath(); c.arc(w * .5, hy, h * .16, Math.PI, TAU); c.fill();
        const cols = ['#4a2370', '#38195f', '#2a1250', '#1c0b3a', '#110626']; for (let i = 0; i < 5; i++) { const y0 = hy + i * h * .07, amp = h * (.012 + i * .008), f = 1.5 + i * .5, sp = (.25 + i * .12) * (i % 2 ? -1 : 1); c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w; x += 10) c.lineTo(x, y0 + Math.sin(x / w * TAU * f + t * sp) * amp + Math.sin(x / w * TAU * f * 2.2 - t * sp * 1.4) * amp * .35); c.lineTo(w, h); c.closePath(); c.fillStyle = cols[i]; c.fill(); }
      }
    },
    bokeh: {
      init: (R, w, h) => ({ b: Array.from({ length: 30 }, () => ({ x: R(), y: R(), r: 40 + R() * 130, a: .1 + R() * .2, sx: (R() - .5) * .01, sy: -(.004 + R() * .012), h: Math.floor(R() * 4) })) }),
      draw(c, w, h, t, S, dt) {
        c.fillStyle = lin(c, w, h, [[0, '#0d0624'], [.5, '#1b0f45'], [1, '#2a1030']]); c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'lighter'; const cl = ['rgba(255,95,175,A)', 'rgba(120,110,255,A)', 'rgba(70,220,255,A)', 'rgba(255,190,110,A)'];
        S.b.forEach(b => { b.x += b.sx * dt * .06; b.y += b.sy * dt * .06; if (b.y < -.2) { b.y = 1.2; b.x = Math.random(); } if (b.x < -.2) b.x = 1.2; if (b.x > 1.2) b.x = -.2; glow(c, b.x * w, b.y * h, b.r, cl[b.h], b.a * (.8 + .2 * Math.sin(t + b.r))); }); c.globalCompositeOperation = 'source-over';
      }
    },
    rain: {
      init: (R, w, h) => ({ d: Array.from({ length: 170 }, () => ({ x: R() * 1.2, y: R(), l: 10 + R() * 22, v: .5 + R() * .7, a: .15 + R() * .3 })), flash: 0, next: 6 }),
      draw(c, w, h, t, S, dt) {
        c.fillStyle = lin(c, w, h, [[0, '#060a15'], [.6, '#101a33'], [1, '#1c2a4a']]); c.fillRect(0, 0, w, h); glow(c, w * .3, h, h * .7, 'rgba(255,120,200,A)', .16); glow(c, w * .75, h * 1.05, h * .7, 'rgba(90,170,255,A)', .2);
        S.next -= dt / 1000; if (S.next < 0) { S.flash = .22; S.next = 5 + Math.random() * 9; } S.flash *= .93; if (S.flash > .01) { c.fillStyle = 'rgba(190,210,255,' + S.flash + ')'; c.fillRect(0, 0, w, h); }
        c.lineWidth = 1; S.d.forEach(d => { d.y += d.v * dt * .0017; d.x -= d.v * dt * .00035; if (d.y > 1.05) { d.y = -.05; d.x = Math.random() * 1.2; } const x = d.x * w, y = d.y * h; c.strokeStyle = 'rgba(170,200,255,' + d.a + ')'; c.beginPath(); c.moveTo(x, y); c.lineTo(x - d.l * .18, y + d.l); c.stroke(); });
      }
    },
    fireflies: {
      init: R => ({ f: Array.from({ length: 70 }, () => ({ x: R(), y: .3 + R() * .65, p: R() * TAU, s: .2 + R() * .5, r: 5 + R() * 11 })), tr: Array.from({ length: 22 }, (_, i) => ({ x: i / 21 + (R() - .5) * .04, h: .16 + R() * .22, w: .03 + R() * .03 })) }),
      draw(c, w, h, t, S) {
        c.fillStyle = lin(c, w, h, [[0, '#03070a'], [.6, '#0a1c14'], [1, '#0d2a1a']]); c.fillRect(0, 0, w, h); glow(c, w * .5, h * .95, h * .7, 'rgba(60,200,110,A)', .13);
        c.globalCompositeOperation = 'lighter'; S.f.forEach(f => { const x = (f.x + Math.sin(t * f.s + f.p) * .035) * w, y = (f.y + Math.cos(t * f.s * .8 + f.p) * .03 - ((t * .004 * f.s) % 1) * 0) * h, a = .35 + .65 * Math.max(0, Math.sin(t * f.s * 1.8 + f.p)); glow(c, x, y, f.r * 2.4, 'rgba(210,255,120,A)', a * .55); c.fillStyle = 'rgba(245,255,190,' + a + ')'; c.beginPath(); c.arc(x, y, 1.6, 0, TAU); c.fill(); });
        c.globalCompositeOperation = 'source-over'; c.fillStyle = '#02080a'; S.tr.forEach(p => { const x = p.x * w, bw = p.w * w, th = p.h * h; for (let k = 0; k < 4; k++) { c.beginPath(); c.moveTo(x - bw * (1 - k * .18), h - th * (k * .22)); c.lineTo(x, h - th * (1 + k * .0) + k * th * .08 - th * k * .1); c.lineTo(x + bw * (1 - k * .18), h - th * (k * .22)); c.closePath(); c.fill(); } }); c.fillRect(0, h * .96, w, h * .04);
      }
    },
    embers: {
      init: R => ({ e: Array.from({ length: 110 }, () => ({ x: R(), y: R(), r: .8 + R() * 2.4, v: .01 + R() * .03, p: R() * TAU, s: .5 + R() * 1.5 })) }),
      draw(c, w, h, t, S, dt) {
        c.fillStyle = lin(c, w, h, [[0, '#080101'], [.6, '#1d0504'], [1, '#3a0e06']]); c.fillRect(0, 0, w, h); glow(c, w * .5, h * 1.05, h * .9, 'rgba(255,100,30,A)', .4 + .05 * Math.sin(t * 2)); glow(c, w * .2, h * 1.02, h * .5, 'rgba(255,60,20,A)', .25);
        c.globalCompositeOperation = 'lighter'; S.e.forEach(e => { e.y -= e.v * dt * .0006 * 2.2; e.x += Math.sin(t * e.s + e.p) * .0006; if (e.y < -.05) { e.y = 1.05; e.x = Math.random(); } const k = 1 - Math.max(0, e.y), a = Math.min(1, e.y * 1.4 + .1); glow(c, e.x * w, e.y * h, e.r * 7, 'rgba(255,' + Math.floor(90 + k * 90) + ',40,A)', a * .35); c.fillStyle = 'rgba(255,' + Math.floor(160 + k * 70) + ',90,' + a + ')'; c.beginPath(); c.arc(e.x * w, e.y * h, e.r, 0, TAU); c.fill(); }); c.globalCompositeOperation = 'source-over';
      }
    },
    snow: {
      init: R => ({ f: Array.from({ length: 170 }, () => ({ x: R(), y: R(), r: .8 + R() * 3.2, v: .02 + R() * .05, p: R() * TAU })) }),
      draw(c, w, h, t, S, dt) {
        c.fillStyle = lin(c, w, h, [[0, '#08142a'], [.6, '#1d4673'], [1, '#6f9ec8']]); c.fillRect(0, 0, w, h); glow(c, w * .5, h * 1.1, h * .8, 'rgba(210,235,255,A)', .5);
        S.f.forEach(f => { f.y += f.v * dt * .00045 * (1 + f.r * .15); f.x += Math.sin(t * .6 + f.p) * .00025; if (f.y > 1.03) { f.y = -.03; f.x = Math.random(); } c.fillStyle = 'rgba(255,255,255,' + (.35 + f.r * .18).toFixed(2) + ')'; c.beginPath(); c.arc(f.x * w, f.y * h, f.r, 0, TAU); c.fill(); });
        c.fillStyle = lin(c, w, h, [[0, 'rgba(230,242,255,0)'], [1, 'rgba(235,246,255,.7)']], 0, h * .8, 0, h); c.fillRect(0, h * .8, w, h * .2);
      }
    },
    nebula: {
      init: R => ({ st: stars(R, 220), b: Array.from({ length: 7 }, (_, i) => ({ x: R(), y: R(), r: .35 + R() * .35, s: .03 + R() * .05, p: R() * TAU, c: ['rgba(130,70,255,A)', 'rgba(60,110,255,A)', 'rgba(255,80,190,A)', 'rgba(40,200,255,A)'][i % 4] })), sh: null, next: 3 }),
      draw(c, w, h, t, S, dt) {
        c.fillStyle = lin(c, w, h, [[0, '#04020d'], [1, '#0b0620']]); c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'lighter';
        S.b.forEach(b => glow(c, (b.x + Math.sin(t * b.s + b.p) * .12) * w, (b.y + Math.cos(t * b.s * .9 + b.p) * .1) * h, b.r * Math.max(w, h), b.c, .2)); c.globalCompositeOperation = 'source-over'; drawStars(c, S.st, w, h, t, 1);
        S.next -= dt / 1000; if (S.next < 0 && !S.sh) { S.sh = { x: Math.random() * .7 * w, y: Math.random() * .4 * h, l: 0 }; S.next = 4 + Math.random() * 8; } if (S.sh) { S.sh.l += dt * .9; const a = Math.max(0, 1 - S.sh.l / 420); c.strokeStyle = 'rgba(255,255,255,' + a + ')'; c.lineWidth = 2; c.beginPath(); c.moveTo(S.sh.x + S.sh.l * .9, S.sh.y + S.sh.l * .5); c.lineTo(S.sh.x + S.sh.l * .9 - 90, S.sh.y + S.sh.l * .5 - 50); c.stroke(); if (a <= 0) S.sh = null; }
      }
    },
    grid: {
      init: R => ({ st: stars(R, 90) }),
      draw(c, w, h, t, S) {
        const hy = h * .58; c.fillStyle = lin(c, w, h, [[0, '#0e0128'], [.5, '#3a0b5e'], [1, '#150230']]); c.fillRect(0, 0, w, h); drawStars(c, S.st, w, h, t, .6);
        const sg = lin(c, w, h, [[0, '#ffe97a'], [.5, '#ff7aa8'], [1, '#d63cff']], 0, hy - h * .27, 0, hy); c.fillStyle = sg; c.beginPath(); c.arc(w * .5, hy - h * .02, h * .25, Math.PI, TAU); c.fill(); c.fillStyle = '#2b0a50'; for (let i = 0; i < 6; i++) { const y = hy - h * .02 - h * .25 + i * h * .045 + ((t * 8) % (h * .045)) * 0; c.fillRect(w * .5 - h * .26, hy - h * .27 + i * h * .045 + h * .02, h * .52, h * .004 * (i + 1)); }
        c.fillStyle = lin(c, w, h, [[0, '#1a0238'], [1, '#07000f']], 0, hy, 0, h); c.fillRect(0, hy, w, h - hy);
        c.strokeStyle = 'rgba(255,60,220,.9)'; c.lineWidth = 1.4; c.shadowColor = 'rgba(255,60,220,.9)'; c.shadowBlur = 8;
        for (let i = -14; i <= 14; i++) { c.beginPath(); c.moveTo(w * .5 + i * 6, hy); c.lineTo(w * .5 + i * w * .16, h); c.stroke(); }
        const ph = (t * .45) % 1; for (let k = 0; k < 12; k++) { const u = (k + ph) / 12, y = hy + Math.pow(u, 2.2) * (h - hy); c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); } c.shadowBlur = 0;
        c.fillStyle = 'rgba(255,60,220,.14)'; c.fillRect(0, hy - 1, w, 3);
      }
    },
    lava: {
      init: R => ({ b: Array.from({ length: 8 }, () => ({ x: R(), y: R(), r: .12 + R() * .14, sx: .03 + R() * .05, sy: .04 + R() * .06, p: R() * TAU, q: R() * TAU })) }),
      draw(c, w, h, t, S) {
        c.fillStyle = lin(c, w, h, [[0, '#2a0630'], [.5, '#5a0a3a'], [1, '#8a1020']]); c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'lighter';
        S.b.forEach((b, i) => { const x = (.5 + Math.sin(t * b.sx + b.p) * .42) * w, y = (.5 + Math.sin(t * b.sy + b.q) * .45) * h, r = b.r * Math.max(w, h); const g = c.createRadialGradient(x, y, r * .1, x, y, r); g.addColorStop(0, i % 2 ? 'rgba(255,200,80,.95)' : 'rgba(255,120,60,.95)'); g.addColorStop(.55, i % 2 ? 'rgba(255,90,60,.55)' : 'rgba(255,40,110,.5)'); g.addColorStop(1, 'rgba(120,0,40,0)'); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }); c.globalCompositeOperation = 'source-over';
        c.fillStyle = 'rgba(30,0,20,.18)'; c.fillRect(0, 0, w, h);
      }
    },
    code: {
      init: (R, w, h) => { const n = Math.ceil(w / 22); return { cols: Array.from({ length: n }, () => ({ y: R() * h, v: .04 + R() * .1, l: 8 + Math.floor(R() * 16) })), chars: 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ0123456789'.split('') }; },
      draw(c, w, h, t, S, dt) {
        c.fillStyle = 'rgba(0,6,2,.2)'; c.fillRect(0, 0, w, h); c.font = '16px monospace';
        S.cols.forEach((col, i) => { col.y += col.v * dt; const x = i * 22; if (col.y - col.l * 18 > h) { col.y = 0; col.v = .04 + Math.random() * .1; } for (let k = 0; k < col.l; k++) { const y = col.y - k * 18; if (y < 0 || y > h) continue; const ch = S.chars[(i * 7 + k * 13 + Math.floor(t * (k === 0 ? 9 : 1.5))) % S.chars.length]; c.fillStyle = k === 0 ? 'rgba(200,255,210,.95)' : 'rgba(40,255,110,' + (.7 - k / col.l * .65).toFixed(2) + ')'; c.fillText(ch, x, y); } });
      }
    }
  };
  const NAMES = { aurora: 'Aurora', warp: 'Warp Speed', waves: 'Sunset Waves', bokeh: 'Bokeh Lights', rain: 'Night Rain', fireflies: 'Fireflies', embers: 'Embers', snow: 'Snowfall', nebula: 'Nebula', grid: 'Synth Grid', lava: 'Lava Lamp', code: 'Digital Rain' };
  K.liveNames = NAMES;

  let cv = null, ctx = null, cur = '', st = null, raf = 0, last = 0, W = 0, H = 0, t0 = 0, fps = 30;
  function size() { if (!cv) return; const sc = 1; W = Math.max(320, Math.floor(window.innerWidth * sc)); H = Math.max(180, Math.floor(window.innerHeight * sc)); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; if (cur && FX[cur]) st = FX[cur].init(rng(7), W, H); } }
  function loop(ts) {
    raf = requestAnimationFrame(loop); if (!cur || document.hidden) return; const step = 1000 / fps; if (ts - last < step - 2) return; const dt = Math.min(80, ts - last || 16); last = ts;
    try { FX[cur].draw(ctx, W, H, (ts - t0) / 1000, st, dt); } catch (e) { stop(); }
  }
  function stop() { cancelAnimationFrame(raf); raf = 0; }
  K.setLive = function (name, opt) {
    name = FX[name] ? name : ''; cv = cv || document.getElementById('livebg'); if (!cv) return;
    document.body.classList.toggle('hasLive', !!name); if (opt && opt.fps) fps = opt.fps;
    if (!name) { cur = ''; stop(); return; }
    ctx = cv.getContext('2d'); cur = name; t0 = performance.now(); last = 0; size(); st = FX[name].init(rng(7), W, H); if (!raf) raf = requestAnimationFrame(loop);
  };
  K.setLiveFps = v => { fps = v === 60 ? 60 : 30; };
  window.addEventListener('resize', size);
  // a small still of each scene for the picker
  const thumbs = {};
  K.liveThumb = name => {
    if (thumbs[name]) return thumbs[name]; if (!FX[name]) return ''; try { const c = document.createElement('canvas'); c.width = 320; c.height = 180; const x = c.getContext('2d'), s = FX[name].init(rng(7), 320, 180); for (let i = 0; i < 60; i++) FX[name].draw(x, 320, 180, 6 + i * .05, s, 40); thumbs[name] = c.toDataURL('image/jpeg', .8); } catch (e) { thumbs[name] = ''; } return thumbs[name];
  };
  K.liveList = () => Object.keys(FX);
})();
