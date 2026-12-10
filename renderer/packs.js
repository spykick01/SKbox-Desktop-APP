// Theme packs: one choice that sets the whole mood at once: UI (V1 or V2), theme, live background, music, decorations and tile shapes.
(function () {
  'use strict';
  const K = window.K, { S, el, esc, nav, toast, ensureFocus } = K, U = K.ui;
  K.packs = [
    // ---- SKBox V1 ----
    { id: 'frostbite', ui: 'v1', name: 'Frostbite', skin: 'frost', bg: 'live_snow', mood: 'lofi', line: 'Icy glass, falling snow, icicles on every tile and calm lo-fi music.' },
    { id: 'forge', ui: 'v1', name: 'Magma Forge', skin: 'magma', bg: 'live_embers', mood: 'campfire', line: 'Black rock, rising embers, burning tile edges and crackling campfire music.' },
    { id: 'woods', ui: 'v1', name: 'Spirit Woods', skin: 'spirit', bg: 'live_fireflies', mood: 'forest', line: 'Misty forest with fireflies, drifting leaves, leaf-shaped tiles and forest sounds.' },
    { id: 'neonarcade', ui: 'v1', name: 'Neon Arcade', skin: 'arcade', bg: 'live_grid', mood: 'neon', line: 'A synth grid sunset, blinking marquee bulbs, ticket-shaped tiles and neon beats.' },
    { id: 'cherry', ui: 'v1', name: 'Cherry Dream', skin: 'sakura', bg: 'live_sakura', mood: 'dream', line: 'Pink dusk with a moon, falling petals and soft dreamy music.' },
    // ---- SKBox V2 ----
    { id: 'nova', ui: 'v2', name: 'Nova', skin: 'v2nova', bg: 'live_galaxy', mood: 'space', line: 'A slowly turning galaxy behind glass cards, with twinkling stars and space music.' },
    { id: 'cinema', ui: 'v2', name: 'Ember Cinema', skin: 'v2ember', bg: 'live_dunes', mood: 'jazz', line: 'A desert dusk, warm amber light, drifting dust and smoky jazz.' },
    { id: 'mintair', ui: 'v2', name: 'Mint Air', skin: 'v2mint', bg: 'live_sunrise', mood: 'dream', line: 'A bright sunrise over soft clouds, mint cards, floating bubbles and dreamy music.' }
  ];
  K.applyPack = function (pk) {
    S.settings.uiMode = pk.ui === 'v2' ? 'v2' : (['deck', 'switch'].includes(S.settings.uiMode) ? S.settings.uiMode : 'classic');
    S.settings.skin = pk.skin; S.settings.deco = ''; S.settings.skinFx = true; S.settings.packId = pk.id; if (pk.skin === 'glass') S.settings.theme = S.settings.theme || 'midnight';
    U.saveSettings(); U.applyTheme(); U.setBgChoice(pk.bg);
    if (pk.mood) { S.settings.mood = pk.mood; S.settings.music = true; U.saveSettings(); K.audio && K.audio.apply && K.audio.apply(); }
    toast(pk.name + ' pack on');
  };
  K.settingsPages = K.settingsPages || {};
  K.settingsPages.packs = pane => {
    const h = t => pane.appendChild(el('h2', '', t)), sub = t => pane.appendChild(el('div', 'sub', t)), h3 = t => pane.appendChild(el('h3', 'skmore', t));
    h('Theme packs'); sub('A pack changes everything at once: the theme, a live background, the music, floating decorations and the shape of your game tiles. Pick one and enjoy. You can still change any single thing afterwards.');
    const cur = S.settings.packId;
    [['v1', 'SKBox V1 packs', 'For Classic, Deck and Switch modes.'], ['v2', 'SKBox V2 packs', 'These switch SKBox to the new V2 design.']].forEach(([ui, title, note]) => {
      h3(title); sub(note); const g = el('div', 'skincards');
      K.packs.filter(p => p.ui === ui).forEach(pk => {
        const sk = K.skins.find(x => x.id === pk.skin) || K.skins[0], pv = sk.pv, c = nav(el('button', 'skcard' + (cur === pk.id ? ' sel' : '')));
        const mood = (K.audio && K.audio.moods ? (K.audio.moods().find(m => m[0] === pk.mood) || [])[1] : '') || pk.mood, bgn = (K.liveNames || {})[pk.bg.replace('live_', '')] || pk.bg;
        c.innerHTML = '<div class="skpv" style="background:' + (K.liveThumb && pk.bg.startsWith('live_') ? 'url(' + K.liveThumb(pk.bg.slice(5)) + ') center/cover' : pv.bg) + '"><div class="pvbar" style="background:' + pv.panel + ';border-radius:' + pv.r + ';color:' + pv.text + '">' + esc(pk.name) + '</div><div class="pvrow"><i style="background:' + pv.a + ';border-radius:' + pv.r + '"></i><i style="background:' + pv.b + ';border-radius:' + pv.r + '"></i><i style="background:' + pv.panel + ';border-radius:' + pv.r + '"></i><i style="background:' + pv.panel + ';border-radius:' + pv.r + '"></i></div></div><b>' + esc(pk.name) + (cur === pk.id ? ' \u2713' : '') + '</b><small>' + esc(pk.line) + '</small><small class="pkmeta">' + esc(sk.name) + ' \u00B7 ' + esc(bgn) + ' \u00B7 ' + esc(mood) + '</small>';
        c.onclick = () => { K.applyPack(pk); K.go('settings', { cat: 'packs' }); }; g.appendChild(c);
      });
      pane.appendChild(g);
    });
    sub('Tip: after applying a pack, Settings > Themes, Backgrounds and Look & modes still change single parts of it.');
    ensureFocus(pane, pane.querySelector('.skcard.sel') || pane.querySelector('[data-nav]'));
  };
})();
