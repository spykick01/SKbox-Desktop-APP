// Ducky Pond: a theme built around the floating-ducks video. It brings its own video background, rubber ducks drifting over the screen,
// wavy duck-topped tiles, duck-shaped app icons, a duck cursor and quacky sounds. Two packs (V1 and V2) apply all of it at once.
(function () {
  'use strict';
  const K = window.K, TAU = Math.PI * 2, rnd = (a, b) => a + Math.random() * (b - a);
  const FRE = "'Fredoka', 'Segoe UI', sans-serif";
  const svgUri = s => 'data:image/svg+xml;utf8,' + encodeURIComponent(s).replace(/'/g, '%27').replace(/\(/g, '%28').replace(/\)/g, '%29');   // safe inside url(...)
  // ---- duck drawings (also used for the cursor and tile toppers) ----
  const duck = (pre, post) => "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64' width='64' height='64' overflow='visible'>" + (pre || '') + "<ellipse cx='28' cy='43' rx='22' ry='14' fill='#ffd23f'/><path d='M10 40q10-8 22 2-10 8-22-2z' fill='#f5b71a'/><circle cx='42' cy='24' r='13' fill='#ffd23f'/><path d='M52 22q12 1 10 6-3 3-10 2z' fill='#ff8f1f'/><circle cx='45' cy='20' r='2.3' fill='#1b2733'/><circle cx='45.8' cy='19.2' r='.8' fill='#fff'/>" + (post || '') + '</svg>';
  const tile = (bg1, bg2, inner) => "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 128 192'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='" + bg1 + "'/><stop offset='1' stop-color='" + bg2 + "'/></linearGradient></defs><rect width='128' height='192' fill='url(#g)'/><g transform='translate(16 56) scale(1.5)'>" + inner + '</g></svg>';
  K.duckSvg = duck();
  K.duckIcons = {
    skchat: svgUri(tile('#38bdf8', '#0ea5e9', duck('', "<rect x='0' y='0' width='30' height='20' rx='8' fill='#fff'/><path d='M8 19l-3 9 11-9z' fill='#fff'/><circle cx='9' cy='10' r='2' fill='#38bdf8'/><circle cx='15' cy='10' r='2' fill='#38bdf8'/><circle cx='21' cy='10' r='2' fill='#38bdf8'/>"))),
    skmusic: svgUri(tile('#f472b6', '#a78bfa', duck('', "<path d='M31 24a11 11 0 0 1 22 0' stroke='#334155' stroke-width='3' fill='none'/><rect x='27' y='21' width='7' height='12' rx='3.5' fill='#ec4899'/><rect x='50' y='21' width='7' height='12' rx='3.5' fill='#ec4899'/><path d='M4 14v-9l9-2v9' stroke='#fff' stroke-width='2.5' fill='none'/><circle cx='4' cy='14' r='3' fill='#fff'/><circle cx='13' cy='12' r='3' fill='#fff'/>"))),
    skservers: svgUri(tile('#4ade80', '#16a34a', duck("<rect x='4' y='48' width='50' height='14' rx='3' fill='#166534'/><rect x='4' y='48' width='50' height='5' rx='2' fill='#22c55e'/>", "<rect x='0' y='2' width='14' height='14' rx='2' fill='#8b5a2b'/><rect x='0' y='2' width='14' height='4' fill='#4ade80'/>"))),
    skstore: svgUri(tile('#fbbf24', '#f97316', duck('', "<path d='M40 44h20l-2 18H42z' fill='#6366f1'/><path d='M45 44q5-9 10 0' stroke='#312e81' stroke-width='2.5' fill='none'/>"))),
    skextras: svgUri(tile('#22d3ee', '#6366f1', duck('', "<rect x='2' y='30' width='20' height='18' rx='3' fill='#f43f5e'/><rect x='10' y='30' width='4' height='18' fill='#fde047'/><rect x='2' y='36' width='20' height='4' fill='#fde047'/><path d='M12 30q-7-9-2-9 4 0 2 9zM12 30q7-9 2-9-4 0-2 9z' fill='#fde047'/>")))
  };
  const cursor = svgUri("<svg xmlns='http://www.w3.org/2000/svg' width='34' height='34' viewBox='0 0 64 64'>" + duck().slice(duck().indexOf('>') + 1, -6) + '</svg>');
  K.duckCursor = cursor;

  // ---- the theme ----
  const skin = { id: 'ducky', name: 'Ducky Pond', desc: 'A sunny pond: your floating-ducks video, rubber ducks drifting by, duck-topped wavy tiles, duck icons, a duck cursor and quacky sounds.',
    pv: { bg: '#33d2f2', panel: '#ffffff', a: '#ff9f1c', b: '#0ea5e9', text: '#0b3a5c', font: FRE, r: '22px' },
    tokens: { '--bg': '#33d2f2', '--panel': 'rgba(255,255,255,.88)', '--panel2': 'rgba(255,255,255,.97)', '--line': 'rgba(255,255,255,.95)', '--text': '#0b3a5c', '--dim': '#3d6b8c', '--a': '#ff9f1c', '--a2': '#0ea5e9', '--dfont': FRE },
    light: true, deco: 'ducks', frame: 'duck', sfx: 'duck', scale: 1 };
  if (!K.skins.some(s => s.id === 'ducky')) K.skins.splice(2, 0, skin);

  // ---- ducks drifting across the screen ----
  K.addDeco && K.addDeco('ducks', {
    n: 7,
    init: (w, h) => ({ x: rnd(0, w), y: rnd(h * .12, h * .96), s: rnd(.8, 1.5), v: rnd(.12, .4), p: rnd(0, TAU) }),
    step: (p, w, h, t, d) => { p.x += p.v * d; if (p.x > w + 60) { p.x = -60; p.y = rnd(h * .12, h * .96); } },
    draw: (c, p, w, h, t) => {
      c.save(); c.translate(p.x, p.y + Math.sin(t * 1.4 + p.p) * 3); c.rotate(Math.sin(t * 1.1 + p.p) * .05); c.scale(p.s, p.s);
      c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.ellipse(0, 12, 22, 4, 0, 0, TAU); c.fill();
      c.fillStyle = '#ffd23f'; c.beginPath(); c.ellipse(0, 4, 16, 10, 0, 0, TAU); c.fill(); c.beginPath(); c.arc(10, -7, 8, 0, TAU); c.fill();
      c.fillStyle = '#f5b71a'; c.beginPath(); c.ellipse(-3, 5, 9, 5, -.3, 0, TAU); c.fill();
      c.fillStyle = '#ff8f1f'; c.beginPath(); c.moveTo(16, -9); c.quadraticCurveTo(25, -8, 23, -4); c.quadraticCurveTo(20, -2, 16, -3); c.fill();
      c.fillStyle = '#1b2733'; c.beginPath(); c.arc(12, -9, 1.5, 0, TAU); c.fill(); c.restore();
    } });

  // ---- video background ----
  let vid = null;
  const wantPlay = () => document.body.classList.contains('hasVideo') && !document.hidden && !(K.S && K.S.game);
  K.setVideoBg = function (key) {
    vid = vid || document.getElementById('vidbg'); if (!vid) return;
    if (!key) { document.body.classList.remove('hasVideo'); try { vid.pause(); vid.removeAttribute('src'); vid.load(); } catch (_) {} return; }
    const src = 'assets/bg/' + key + '.mp4'; if (!(vid.getAttribute('src') || '').endsWith(src)) { vid.poster = 'assets/bg/' + key + '.jpg'; vid.src = src; }
    document.body.classList.add('hasVideo'); vid.muted = true; if (wantPlay()) vid.play().catch(() => {});
  };
  const sync = () => { if (!vid) return; if (wantPlay()) { if (vid.paused) vid.play().catch(() => {}); } else if (!vid.paused) vid.pause(); };
  document.addEventListener('visibilitychange', sync); setInterval(sync, 2500);   // paused while a game is running or SKBox is hidden, so it costs nothing then

  // ---- the theme picks up its icons and cursor ----
  const orig = K.applySkin;
  K.applySkin = function (s) {
    const id = orig ? orig.call(this, s) : 'glass', html = document.documentElement;
    html.dataset.icons = id === 'ducky' ? 'duck' : '';
    html.style.setProperty('--duckcur', id === 'ducky' ? 'url("' + cursor + '") 6 6, auto' : 'auto');
    return id;
  };

  // ---- packs: V1 and V2 versions of the same look ----
  if (K.packs) {
    if (!K.packs.some(p => p.id === 'duckpond')) K.packs.push(
      { id: 'duckpond', ui: 'v1', mode: 'switch', load: 'cover', name: 'Ducky Pond', skin: 'ducky', bg: 'vid_ducks', mood: 'lofi', line: 'Switch layout, your floating-ducks video behind wavy duck-topped tiles, duck icons and cursor, rubber ducks drifting by and quacky sounds.' },
      { id: 'duckcove', ui: 'v2', mode: 'v2', load: 'pulse', name: 'Duck Cove', skin: 'ducky', bg: 'vid_ducks', mood: 'dream', line: 'The V2 cover-flow over the pond video, with duck icons, drifting ducks and quack sounds.' });
  }
})();
