// Theme packs: one choice that sets the whole mood at once: UI (V1 or V2), theme, live background, music, decorations and tile shapes.
(function () {
  'use strict';
  const K = window.K, { S, el, esc, nav, toast, ensureFocus } = K, U = K.ui;
  K.packs = [
    // ---- SKBox V1 ----
    { id: 'frostbite', ui: 'v1', mode: 'classic', load: 'pulse', name: 'Frostbite', skin: 'frost', bg: 'live_snow', mood: 'lofi', line: 'Icy glass panels with icicles, a snowflake cursor, glass-bell sounds, frozen page transitions, snowfall and calm lo-fi.' },
    { id: 'forge', ui: 'v1', mode: 'deck', load: 'terminal', name: 'Magma Forge', skin: 'magma', bg: 'live_embers', mood: 'campfire', line: 'Deck layout, glowing lava edges, a flame cursor, anvil and rumble sounds, rising embers and campfire music.' },
    { id: 'woods', ui: 'v1', mode: 'switch', load: 'tips', name: 'Spirit Woods', skin: 'spirit', bg: 'live_fireflies', mood: 'forest', line: 'Switch layout, vines on every panel, leaf tiles and cursor, wooden sounds, fireflies, drifting leaves and forest music.' },
    { id: 'neonarcade', ui: 'v1', mode: 'deck', load: 'orbit', name: 'Neon Arcade', skin: 'arcade', bg: 'live_grid', mood: 'neon', line: 'Deck layout, marquee bulbs and scanlines, ticket tiles, a pixel cursor, chiptune sounds, glitchy transitions and a synth sunset.' },
    { id: 'cherry', ui: 'v1', mode: 'switch', load: 'cover', name: 'Cherry Dream', skin: 'sakura', bg: 'live_sakura', mood: 'dream', line: 'Switch layout, blossom branches on panels, petal tiles and cursor, koto-like sounds, falling petals and dreamy music.' },
    // ---- SKBox V2 ----
    { id: 'nova', ui: 'v2', mode: 'v2', load: 'orbit', name: 'Nova', skin: 'v2nova', bg: 'live_galaxy', mood: 'space', line: 'A slowly turning galaxy behind glass cards, with twinkling stars and space music.' },
    { id: 'cinema', ui: 'v2', mode: 'v2', load: 'cover', name: 'Ember Cinema', skin: 'v2ember', bg: 'live_dunes', mood: 'jazz', line: 'A desert dusk, warm amber light, drifting dust and smoky jazz.' },
    { id: 'mintair', ui: 'v2', mode: 'v2', load: 'pulse', name: 'Mint Air', skin: 'v2mint', bg: 'live_sunrise', mood: 'dream', line: 'A bright sunrise over soft clouds, mint cards, floating bubbles and dreamy music.' }
  ];
  K.applyPack = function (pk) {
    S.settings.uiMode = pk.mode || (pk.ui === 'v2' ? 'v2' : 'classic'); if (pk.load) S.settings.loadStyle = pk.load; S.settings.sfxPack = '';
    S.settings.skin = pk.skin; S.settings.deco = ''; S.settings.skinFx = true; S.settings.packId = pk.id; if (pk.skin === 'glass') S.settings.theme = S.settings.theme || 'midnight';
    U.saveSettings(); U.applyTheme(); U.setBgChoice(pk.bg);
    if (pk.mood) { S.settings.mood = pk.mood; S.settings.music = true; U.saveSettings(); K.audio && K.audio.apply && K.audio.apply(); }
    toast(pk.name + ' pack on');
  };
  K.settingsPages = K.settingsPages || {};
  K.settingsPages.packs = pane => {
    const h = t => pane.appendChild(el('h2', '', t)), sub = t => pane.appendChild(el('div', 'sub', t)), h3 = t => pane.appendChild(el('h3', 'skmore', t));
    h('Theme packs'); sub('A pack changes the whole experience: the home layout, the theme and its panels, icons and mouse cursor, UI sounds, page transitions, a live background, music, floating decorations and tile shapes. Pick one and enjoy. You can still change any single thing afterwards.');
    const cur = S.settings.packId;
    [['v1', 'SKBox V1 packs', 'For Classic, Deck and Switch modes.'], ['v2', 'SKBox V2 packs', 'These switch SKBox to the new V2 design.']].forEach(([ui, title, note]) => {
      h3(title); sub(note); const g = el('div', 'skincards');
      K.packs.filter(p => p.ui === ui).forEach(pk => {
        const sk = K.skins.find(x => x.id === pk.skin) || K.skins[0], pv = sk.pv, c = nav(el('button', 'skcard' + (cur === pk.id ? ' sel' : '')));
        const mood = (K.audio && K.audio.moods ? (K.audio.moods().find(m => m[0] === pk.mood) || [])[1] : '') || pk.mood, bgn = (K.liveNames || {})[pk.bg.replace('live_', '')] || pk.bg;
        const lay = { classic: 'Classic layout', deck: 'Deck layout', switch: 'Switch layout', v2: 'V2 layout' }[pk.mode] || ''; c.innerHTML = '<div class="skpv" style="background:' + (K.liveThumb && pk.bg.startsWith('live_') ? 'url(' + K.liveThumb(pk.bg.slice(5)) + ') center/cover' : pv.bg) + '"><div class="pvbar" style="background:' + pv.panel + ';border-radius:' + pv.r + ';color:' + pv.text + '">' + esc(pk.name) + '</div><div class="pvrow"><i style="background:' + pv.a + ';border-radius:' + pv.r + '"></i><i style="background:' + pv.b + ';border-radius:' + pv.r + '"></i><i style="background:' + pv.panel + ';border-radius:' + pv.r + '"></i><i style="background:' + pv.panel + ';border-radius:' + pv.r + '"></i></div></div><b>' + esc(pk.name) + (cur === pk.id ? ' \u2713' : '') + '</b><small>' + esc(pk.line) + '</small><small class="pkmeta">' + esc(sk.name) + ' \u00B7 ' + esc(lay) + ' \u00B7 ' + esc(bgn) + ' \u00B7 ' + esc(mood) + '</small>';
        c.onclick = () => { K.applyPack(pk); K.go('settings', { cat: 'packs' }); }; g.appendChild(c);
      });
      pane.appendChild(g);
    });
    sub('Tip: after applying a pack, Settings > Themes, Backgrounds and Look & modes still change single parts of it.');
    ensureFocus(pane, pane.querySelector('.skcard.sel') || pane.querySelector('[data-nav]'));
  };
})();
