// Themes: a theme is a whole look (colors, fonts, shapes, surfaces and backdrop), not just a palette.
// "SK Glass" is the original look and keeps using the color theme and accent pickers. Every other theme brings its own colors.
(function () {
  'use strict';
  const K = window.K || (window.K = {});
  const PIX = "'Press Start 2P', 'Courier New', monospace", VT = "'VT323', 'Courier New', monospace", ORB = "'Orbitron', 'Segoe UI', sans-serif", ARC = "'Archivo Black', 'Arial Black', sans-serif", LOR = "'Lora', Georgia, serif", FRE = "'Fredoka', 'Segoe UI', sans-serif", BUN = "'Bungee', 'Arial Black', sans-serif", RAJ = "'Rajdhani', 'Segoe UI', sans-serif", PLA = "'Playfair Display', Georgia, serif", SPA = "'Space Grotesk', 'Segoe UI', sans-serif";
  K.skins = [
    { id: 'glass', name: 'SK Glass', desc: 'The classic SKBox look: dark glass, soft glow, your own colors.', pv: { bg: '#0b0f1c', panel: '#1a2036', a: '#2dd4bf', b: '#818cf8', text: '#f3f5ff', font: 'Segoe UI, sans-serif', r: '10px' }, tokens: {} },
    { id: 'pixel', name: 'Pixel Craft', desc: 'Blocky and chunky, like a game made of cubes. Square corners, bevelled buttons, a pixel sky.', pv: { bg: '#78b6ff', panel: '#5a3d20', a: '#6fcf3f', b: '#f5b83d', text: '#f7edd5', font: PIX, r: '0' },
      tokens: { '--bg': '#1b130a', '--panel': 'rgba(70,48,26,.96)', '--panel2': 'rgba(94,66,36,.98)', '--line': 'rgba(0,0,0,.8)', '--text': '#f7edd5', '--dim': '#c9b48c', '--a': '#6fcf3f', '--a2': '#f5b83d', '--dfont': PIX } },
    { id: 'joycon', name: 'Joy-Con', desc: 'Light and friendly like a handheld console: a red and a blue edge, white tiles and a ring that flips between the two colors.', pv: { bg: '#ececec', panel: '#ffffff', a: '#ff4554', b: '#00c3e3', text: '#2b2b2b', font: FRE, r: '22px' },
      tokens: { '--bg': '#ececec', '--panel': '#ffffff', '--panel2': '#f7f7f7', '--line': 'rgba(0,0,0,.1)', '--text': '#2b2b2b', '--dim': '#777777', '--a': '#ff4554', '--a2': '#00c3e3', '--dfont': FRE, '--font': FRE }, light: true },
    { id: 'aqua', name: 'Aqua Gloss', desc: 'Sunny sky, bubbles and glossy glass buttons, like the early 2000s at their best.', pv: { bg: '#8fd4ff', panel: '#ffffff', a: '#1ea7ff', b: '#53e0a0', text: '#0b3a5c', font: FRE, r: '20px' },
      tokens: { '--bg': '#7fd0ff', '--panel': 'rgba(255,255,255,.7)', '--panel2': 'rgba(255,255,255,.9)', '--line': 'rgba(255,255,255,.9)', '--text': '#0b3a5c', '--dim': '#3f7396', '--a': '#1ea7ff', '--a2': '#53e0a0', '--dfont': FRE, '--font': FRE }, light: true },
    { id: 'arcade', name: 'Midnight Arcade', desc: 'A cabinet marquee: blinking bulbs around every card, yellow and hot pink on deep purple.', pv: { bg: '#0a0420', panel: '#1c0a42', a: '#ffe14d', b: '#ff2e88', text: '#fdf4ff', font: BUN, r: '8px' },
      tokens: { '--bg': '#0a0420', '--panel': 'rgba(24,8,56,.95)', '--panel2': 'rgba(50,16,100,.96)', '--line': 'rgba(255,225,77,.5)', '--text': '#fdf4ff', '--dim': '#c4a8e8', '--a': '#ffe14d', '--a2': '#ff2e88', '--dfont': BUN } },
    { id: 'blueprint', name: 'Blueprint', desc: 'White lines on drafting-blue paper: a grid, dashed outlines and yellow notes.', pv: { bg: '#0a3d73', panel: '#10528f', a: '#7fe8ff', b: '#ffd166', text: '#eaf6ff', font: RAJ, r: '3px' },
      tokens: { '--bg': '#0a3d73', '--panel': 'rgba(255,255,255,.05)', '--panel2': 'rgba(255,255,255,.1)', '--line': 'rgba(255,255,255,.55)', '--text': '#eaf6ff', '--dim': '#a9cdea', '--a': '#7fe8ff', '--a2': '#ffd166', '--dfont': RAJ, '--font': RAJ }, scale: 1.08 },
    { id: 'noir', name: 'Noir Film', desc: 'Black and white with one red accent, film grain, a vignette and elegant italic titles.', pv: { bg: '#0b0b0b', panel: '#1b1b1b', a: '#e11d2e', b: '#f2f2f2', text: '#f2f2f2', font: PLA, r: '2px' },
      tokens: { '--bg': '#0b0b0b', '--panel': 'rgba(255,255,255,.05)', '--panel2': 'rgba(255,255,255,.1)', '--line': 'rgba(255,255,255,.2)', '--text': '#f2f2f2', '--dim': '#a8a8a8', '--a': '#e11d2e', '--a2': '#f2f2f2', '--dfont': PLA } },
    { id: 'console', name: 'Console Green', desc: 'Black with sharp edges and acid green stripes. The selected tile floods with color.', pv: { bg: '#0a0d0a', panel: '#151a15', a: '#9bf00b', b: '#1fbf5b', text: '#eaffd8', font: RAJ, r: '0' },
      tokens: { '--bg': '#0a0d0a', '--panel': '#151a15', '--panel2': '#1d251d', '--line': 'rgba(155,240,11,.2)', '--text': '#eaffd8', '--dim': '#8fb57a', '--a': '#9bf00b', '--a2': '#1fbf5b', '--dfont': RAJ, '--font': RAJ }, scale: 1.08 },
    { id: 'xmb', name: 'Wave', desc: 'Deep blue with slow silky waves and thin glass panels, calm like a classic console menu.', pv: { bg: '#0b2f7a', panel: '#2a58b0', a: '#8fd3ff', b: '#ffffff', text: '#ffffff', font: SPA, r: '14px' },
      tokens: { '--bg': '#0a2a6b', '--panel': 'rgba(255,255,255,.1)', '--panel2': 'rgba(255,255,255,.18)', '--line': 'rgba(255,255,255,.3)', '--text': '#ffffff', '--dim': '#bcd6f5', '--a': '#8fd3ff', '--a2': '#ffffff', '--dfont': SPA, '--font': SPA } },
    { id: 'cabin', name: 'Cozy Cabin', desc: 'Warm lamplight on dark wood. Rounded, calm and a little storybook.', pv: { bg: '#26180e', panel: '#4e3420', a: '#ffb04d', b: '#e8801f', text: '#fbeedd', font: LOR, r: '14px' },
      tokens: { '--bg': '#1d130c', '--panel': 'rgba(78,52,32,.94)', '--panel2': 'rgba(104,70,42,.98)', '--line': 'rgba(255,200,140,.22)', '--text': '#fbeedd', '--dim': '#d2b394', '--a': '#ffb04d', '--a2': '#e8801f', '--dfont': LOR } },
    { id: 'hud', name: 'Space HUD', desc: 'A ship\u2019s display: thin cyan lines, cut corners and a slow scan over a grid.', pv: { bg: '#030812', panel: '#0a1c34', a: '#4cd6ff', b: '#2b8cff', text: '#d9f4ff', font: ORB, r: '0' },
      tokens: { '--bg': '#030812', '--panel': 'rgba(8,26,48,.92)', '--panel2': 'rgba(14,50,86,.96)', '--line': 'rgba(80,200,255,.38)', '--text': '#d9f4ff', '--dim': '#7fb4cf', '--a': '#4cd6ff', '--a2': '#2b8cff', '--dfont': ORB } },
    { id: 'candy', name: 'Candy Pop', desc: 'Bright, bouncy and sweet: soft gradients, fat rounded cards and chunky buttons.', pv: { bg: '#ffc9e3', panel: '#ffffff', a: '#ff5fa8', b: '#8b5cf6', text: '#4c1d95', font: ARC, r: '22px' },
      tokens: { '--bg': '#ffd6ec', '--panel': 'rgba(255,255,255,.9)', '--panel2': '#ffffff', '--line': 'rgba(168,85,247,.25)', '--text': '#4c1d95', '--dim': '#7c5a9a', '--a': '#ff5fa8', '--a2': '#8b5cf6', '--dfont': ARC }, light: true },
    { id: 'obsidian', name: 'Obsidian Gold', desc: 'Matte black with gold hairlines and a serif touch. Quiet and expensive.', pv: { bg: '#0a0a0c', panel: '#17171b', a: '#d4af37', b: '#f1d77a', text: '#f4ecd6', font: LOR, r: '6px' },
      tokens: { '--bg': '#08080a', '--panel': 'rgba(26,26,30,.96)', '--panel2': 'rgba(40,36,24,.98)', '--line': 'rgba(212,175,55,.3)', '--text': '#f4ecd6', '--dim': '#b9ab84', '--a': '#d4af37', '--a2': '#f1d77a', '--dfont': LOR } },
    { id: 'sakura', name: 'Sakura Garden', desc: 'Soft pink light with petals drifting past. Gentle, airy and rounded.', pv: { bg: '#ffd9e5', panel: '#ffffff', a: '#e8457c', b: '#ff8fb0', text: '#5a1a33', font: LOR, r: '20px' },
      tokens: { '--bg': '#ffeaf1', '--panel': 'rgba(255,255,255,.78)', '--panel2': 'rgba(255,255,255,.95)', '--line': 'rgba(190,70,110,.22)', '--text': '#5a1a33', '--dim': '#9a6177', '--a': '#e8457c', '--a2': '#ff8fb0', '--dfont': LOR }, light: true },
    { id: 'redstone', name: 'Redstone', desc: 'Dark stone with glowing red. Chunky bevelled blocks and drifting embers.', pv: { bg: '#1d1111', panel: '#352121', a: '#ff3b30', b: '#ff7a59', text: '#ffe8e4', font: ARC, r: '3px' },
      tokens: { '--bg': '#140b0b', '--panel': '#352121', '--panel2': '#4a2626', '--line': 'rgba(255,120,100,.3)', '--text': '#ffe8e4', '--dim': '#d29a92', '--a': '#ff3b30', '--a2': '#ff7a59', '--dfont': ARC } },
    { id: 'tokyo', name: 'Tokyo Neon', desc: 'Neon pink and cyan on deep violet, with glowing outlines and a lit horizon.', pv: { bg: '#0d0820', panel: '#16082a', a: '#ff3fb8', b: '#33d6ff', text: '#fdeaff', font: ORB, r: '12px' },
      tokens: { '--bg': '#0a0614', '--panel': 'rgba(16,8,34,.86)', '--panel2': 'rgba(34,14,62,.94)', '--line': 'rgba(255,60,190,.4)', '--text': '#fdeaff', '--dim': '#b79ad6', '--a': '#ff3fb8', '--a2': '#33d6ff', '--dfont': ORB } },
    { id: 'deepsea', name: 'Deep Sea', desc: 'Dark teal water with frosted glass panels and bubbles drifting up.', pv: { bg: '#06293a', panel: '#0a3248', a: '#38d4ff', b: '#4a8cff', text: '#e2fbff', font: LOR, r: '18px' },
      tokens: { '--bg': '#03121c', '--panel': 'rgba(8,40,58,.7)', '--panel2': 'rgba(12,62,88,.85)', '--line': 'rgba(120,230,255,.28)', '--text': '#e2fbff', '--dim': '#8cc4d4', '--a': '#38d4ff', '--a2': '#4a8cff', '--dfont': LOR } },
    { id: 'crt', legacy: true, name: 'Retro Terminal', desc: 'A green phosphor screen from the 80s. Monospace type, scanlines and a soft glow.', pv: { bg: '#020a04', panel: '#06200d', a: '#3dff7a', b: '#ffd34d', text: '#9dffb0', font: VT, r: '2px' },
      tokens: { '--bg': '#020a04', '--panel': 'rgba(3,22,10,.9)', '--panel2': 'rgba(5,34,16,.96)', '--line': 'rgba(61,255,122,.35)', '--text': '#a6ffb8', '--dim': '#4fbf6a', '--a': '#3dff7a', '--a2': '#ffd34d', '--font': VT, '--dfont': VT }, scale: 1.22 },
    { id: 'gameboy', legacy: true, name: 'Game Boy', desc: 'Four shades of green on a tiny LCD. Pixel type and no gradients.', pv: { bg: '#9bbc0f', panel: '#8bac0f', a: '#0f380f', b: '#306230', text: '#0f380f', font: PIX, r: '0' },
      tokens: { '--bg': '#9bbc0f', '--panel': '#8bac0f', '--panel2': '#9bbc0f', '--line': '#306230', '--text': '#0f380f', '--dim': '#306230', '--a': '#0f380f', '--a2': '#306230', '--dfont': PIX }, light: true },
    { id: 'synth', legacy: true, name: 'Synthwave', desc: 'A neon sunset over a glowing grid. Hot pink, cyan and wide futuristic type.', pv: { bg: '#2a0a52', panel: '#2b0b55', a: '#ff2bd6', b: '#00e5ff', text: '#fdf2ff', font: ORB, r: '6px' },
      tokens: { '--bg': '#12002b', '--panel': 'rgba(34,8,70,.82)', '--panel2': 'rgba(52,12,96,.92)', '--line': 'rgba(255,43,214,.4)', '--text': '#fdf2ff', '--dim': '#c6a4e8', '--a': '#ff2bd6', '--a2': '#00e5ff', '--dfont': ORB } },
    { id: 'aurora', legacy: true, name: 'Aurora', desc: 'Slowly drifting northern lights behind frosted glass. Big soft corners.', pv: { bg: '#071a2a', panel: '#17324a', a: '#7cf5c8', b: '#9d8cff', text: '#eefcff', font: 'Segoe UI, sans-serif', r: '18px' },
      tokens: { '--bg': '#050f1c', '--panel': 'rgba(255,255,255,.075)', '--panel2': 'rgba(255,255,255,.12)', '--line': 'rgba(255,255,255,.2)', '--text': '#f0fbff', '--dim': '#a9c6d6', '--a': '#7cf5c8', '--a2': '#9d8cff' } },
    { id: 'brutal', legacy: true, name: 'Neo Brutal', desc: 'Loud and flat: thick black outlines, hard shadows, bold type, sunny colors.', pv: { bg: '#ffe66d', panel: '#ffffff', a: '#ff5ca8', b: '#3a86ff', text: '#111111', font: ARC, r: '6px' },
      tokens: { '--bg': '#ffe66d', '--panel': '#ffffff', '--panel2': '#fff7cf', '--line': '#111111', '--text': '#111111', '--dim': '#4a4a4a', '--a': '#ff5ca8', '--a2': '#3a86ff', '--dfont': ARC }, light: true },
    { id: 'paper', legacy: true, name: 'Paper', desc: 'Warm and calm, like a printed page. Soft shadows and a serif touch.', pv: { bg: '#f4efe6', panel: '#fffaf0', a: '#c2410c', b: '#0f766e', text: '#2b2622', font: LOR, r: '12px' },
      tokens: { '--bg': '#f2ece1', '--panel': 'rgba(255,251,242,.94)', '--panel2': '#fffdf7', '--line': 'rgba(70,50,30,.18)', '--text': '#2b2622', '--dim': '#7a6c5c', '--a': '#c2410c', '--a2': '#0f766e', '--dfont': LOR }, light: true }
  ];
  const find = id => K.skins.find(s => s.id === id) || K.skins[0];
  K.skinId = settings => { const id = settings && settings.skin; return K.skins.some(s => s.id === id) ? id : 'glass'; };
  // Applies the chosen theme to the page. Returns its id. For "glass" nothing is set, so the palette and accent pickers work as before.
  K.applySkin = function (settings) {
    const html = document.documentElement, id = K.skinId(settings), sk = find(id);
    (K._skinVars || []).forEach(k => html.style.removeProperty(k)); K._skinVars = [];
    Array.from(html.classList).filter(c => /^skin-/.test(c)).forEach(c => html.classList.remove(c)); html.classList.toggle('skin-light', !!sk.light); html.classList.toggle('no-fx', !!(settings && settings.skinFx === false));
    html.dataset.radius = (settings && ['sharp', 'soft', 'round'].includes(settings.radius)) ? settings.radius : ''; html.dataset.fonts = (settings && ['serif', 'mono', 'display'].includes(settings.fontStyle)) ? settings.fontStyle : '';
    K.skinScale = sk.scale || 1;
    if (id !== 'glass') { html.classList.add('skin-' + id); Object.keys(sk.tokens).forEach(k => { html.style.setProperty(k, sk.tokens[k]); K._skinVars.push(k); }); }
    return id;
  };
})();
