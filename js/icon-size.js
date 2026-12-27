/* D&D Map Builder - how big the icons on the world map are: one slider for each icon, in its own sidebar, and one for all of them,
   in the sidebar of the world. Only icons change, not names, places or the ground. Loads after spawn.js and fauna-ui.js.
   Saved: scale of the thing itself (1 = as usual, missing = 1) and world.settings.iconSize for all icons. The name of a settlement
   follows scale as it always did, until nameScale is set; moving the icon slider sets it, so that the name stays readable.
   Whatever draws an icon on the world map, or looks for one under the pointer, multiplies its size by MA.iconK(world, thing). */
(function () {
  'use strict';
  const U = MA.util, UI = MA.ui, h = MA.dom.h, app = () => MA.app;
  MA.iconK = (w, o) => { w = w || app().world; return U.clamp(+(w && w.settings && w.settings.iconSize) || 1, 0.25, 3) * ((o && o.scale) || 1); };
  MA.nameK = (s) => s.nameScale || s.scale || 1;

  const pct = (v) => Math.round(v * 100) + '%', redraw = () => app().requestRender();
  const slider = (more) => Object.assign({ type: 'range', min: 0.25, max: 3, step: 0.05, fmt: pct }, more);
  // bridges, fords and docks are drawn at their real size and have a length and a width instead
  const sized = (ed, o) => { const t = ed.sel.type; return t === 'settlement' || t === 'pack' || (t === 'marker' && !['bridge', 'ford', 'dock'].includes(o.type)); };
  const own = (ed, o) => {
    const el = UI.form(o, [slider({ k: 'scale', label: 'Icon size', get: (x) => x.scale || 1, set: (x, v) => { if (ed.sel.type === 'settlement' && x.nameScale == null) x.nameScale = x.scale || 1; if (v === 1) delete x.scale; else x.scale = v; } })], redraw);
    el.classList.add('icon-size'); el.appendChild(h('button', { type: 'button', class: 'link', onclick: () => { UI.worldSettings(); const all = document.querySelector('#panel .icon-size-all'); if (all) all.scrollIntoView({ block: 'center' }); } }, 'Change all icons at once')); return el;
  };
  const all = (w) => { const el = UI.form(w.settings, [slider({ k: 'iconSize', label: 'Size of all icons', get: (s) => s.iconSize || 1, set: (s, v) => { if (v === 1) delete s.iconSize; else s.iconSize = v; }, noHistory: true })], redraw); el.classList.add('icon-size-all'); return el; };
  // last of all: the sidebars of spawned characters and animals are only there once the page has loaded
  document.addEventListener('DOMContentLoaded', () => {
    const was = UI.propsPanel; UI.propsPanel = function (ed, ...a) {
      const el = was.call(this, ed, ...a); try {
        if (!el || !el.querySelector || !ed || ed.kind !== 'world' || (ed.multiList && ed.multiList())) return el; const o = ed.sel && ed.getSel(), top = el.querySelector('.p-head');
        if (o && sized(ed, o) && top) { let at = top; while (at.nextElementSibling && at.nextElementSibling.matches('.btn-row, .ld-line')) at = at.nextElementSibling; at.after(own(ed, o)); } else if (!ed.sel) { const name = [...el.querySelectorAll('.form')].find((f) => /World name/.test(f.textContent)); if (name) name.after(all(ed.world)); }
      } catch (e) { console.error(e); } return el;
    };
  });
  const st = document.createElement('style'); st.textContent = '.icon-size{margin:8px 0 10px}.icon-size-all{margin:8px 0}.icon-size .link{background:none;border:0;padding:0;font:inherit;font-size:12px;color:#7a1f1f;text-decoration:underline;cursor:pointer;justify-self:start;align-self:flex-start}'; document.head.appendChild(st);
})();
