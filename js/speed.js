/* D&D Map Builder - the setting for slower laptops (Settings > App preferences), kept in this browser as ma:light.
   It only changes how things are drawn on this computer. Worlds, exports and prints are the same with and without it.
   MA.Speed.light() is read by app.js (screen pixels), world-render.js and carto.js (sharpness of the map), closeup.js
   (real buildings) and the globe. Loads right after core.js, because the first map is drawn with it. */
'use strict';
(function (MA) {
  const KEY = 'ma:light', ASKED = 'ma:lightAsked'; const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, put = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* for this visit only */ } };
  let light = get(KEY) === '1';
  const S = MA.Speed = {
    light: () => light,
    // screen pixels drawn for each pixel of the page. Beyond 2 nobody sees the difference, but it costs a lot
    dpr: () => Math.min(light ? 1 : 2, window.devicePixelRatio || 1),
    set(v) {
      light = !!v; put(KEY, light ? '1' : '0'); put(ASKED, '1'); document.documentElement.classList.toggle('light-draw', light); const a = MA.app; if (!a || !a.worldEd) return;
      if (MA.CloseUp && MA.CloseUp.again) MA.CloseUp.again(); a.resize(); const ed = a.worldEd, R = ed.renderer; if (R) { R.stopPass(); if (R.detail) R.detail.clear(); ed.renderer = new MA.WorldRenderer(ed.world, { live: ed.livePaint() }); } a._cache = null; a.requestRender(); // the sheets have another size now, so a new painter
    },
    // the graphics chip the browser draws with, as it names it, or '' when it does not say
    chip() { if (S._chip != null) return S._chip; let n = ''; try { const g = document.createElement('canvas').getContext('webgl', { powerPreference: 'high-performance' }); if (g) { const x = g.getExtension('WEBGL_debug_renderer_info'); n = String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER) || ''); const l = g.getExtension('WEBGL_lose_context'); if (l) l.loseContext(); } else n = 'none'; } catch (e) { n = 'none'; } const m = /^ANGLE \([^,]*, *(.+?)(?: Direct3D| \(0x|, | OpenGL| Vulkan|\)$)/.exec(n); return (S._chip = m ? m[1] : n); },
    // drawn without a graphics chip: everything is slow then, whatever this app does
    soft: () => /^none$|swiftshader|llvmpipe|basic render|software/i.test(S.chip()),
  };
  document.documentElement.classList.toggle('light-draw', light);

  // the switch, first under App preferences
  window.addEventListener('load', () => {
    const { h } = MA.dom, Pal = MA.Palette; if (!Pal || !Pal.prefsSection) return; const base = Pal.prefsSection;
    Pal.prefsSection = function (...a) {
      const box = base.apply(this, a); try {
        const cb = h('input', { type: 'checkbox', id: 'pref-light', checked: light }); cb.addEventListener('change', () => { S.set(cb.checked); const near = document.getElementById('pref-closeup'); if (near && MA.CloseUp) near.checked = MA.CloseUp.on(); MA.dom.toast(cb.checked ? 'Lighter drawing is on.' : 'Lighter drawing is off.'); });
        const chip = S.chip(), text = S.soft() ? 'Your browser is drawing without the graphics chip, which makes everything slow. Look for "graphics acceleration" or "hardware acceleration" in the browser\'s own settings, turn it on and restart the browser.'
          : 'Drawn by: ' + (chip || 'unknown graphics chip') + '.' + (/intel|uhd|iris|radeon\(tm\) graphics/i.test(chip) ? ' If this computer also has a stronger chip, Windows can use that one: Settings > System > Display > Graphics, add your browser and choose High performance.' : '');
        box.querySelector('.form-h').after(h('label', { class: 'fld chk' }, cb, h('span', {}, 'Lighter drawing, for slower laptops')), h('p', { class: 'hint' }, 'Draws the map and the globe with fewer pixels and leaves out the real buildings when zoomed in. Your worlds and exports stay the same. Saved for this browser.'), h('p', { class: 'hint' + (S.soft() ? ' warn' : ''), id: 'pref-chip' }, text));
      } catch (e) { console.error(e); } return box;
    };
  });

  // when zooming or dragging stays slow, say once that the switch exists
  let last = 0, slow = 0, seen = 0;
  S.frame = (now, busy) => { const d = now - last; last = now; if (!busy || light || d > 400 || seen < 0) return; seen++; if (d > 45) slow++; if (seen < 240) return; const bad = slow > seen * 0.4; seen = slow = 0; if (!bad) return; seen = -1; if (get(ASKED)) return; put(ASKED, '1'); MA.dom.toast('The map is having a hard time on this computer. "Lighter drawing" in the Settings tab makes it quicker.', 'info', 9000); };
})(window.MA);
