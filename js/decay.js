/* D&D Map Builder - how damaged a settlement is.
   settlement.decay   0 to 100, set with the slider "How damaged". Missing: what is usual for its type (USUAL), 0 for most.
   Only the look follows it, on the plan and in the vista: which buildings are ruins, and how worn the others are. The plan itself is
   never changed, so moving the slider back brings every building back. Damage done by events (js/events.js) is a thing of its own. */
'use strict';
(function (MA) {
  const U = MA.util, UI = MA.ui, h = MA.dom.h, wrap = (o, k, f) => { const b = o[k]; o[k] = function (...a) { return f.call(this, (...q) => b.apply(this, q), ...a); }; };
  const USUAL = { ghost_town: 50, abandoned: 60, flooded: 65, ruins: 90, destroyed: 90 }, SOUND = /^(farm|bridge|ford|well|dock|jetty|pier|gate|ancient_ruins|training_ground|market|town_square|wall_section|shrine)$/;
  const D = MA.Decay = {};
  D.usual = (s) => (s && (s.wreck ? USUAL[s.wreck.how] : USUAL[s.type])) || 0;
  D.of = (s) => (s && s.decay != null ? U.clamp(+s.decay || 0, 0, 100) : D.usual(s));
  // does the slider or the type decide? If not, everything is drawn as it is in the plan
  D.on = (s) => !!s && (s.decay != null || D.usual(s) > 0);
  // nobody lives there: no light, no smoke, nobody in the streets
  D.empty = (s) => !!s && s.habitable !== true && (s.habitable === false || D.usual(s) > 0);
  D.sig = (s) => (D.on(s) || D.empty(s) ? 'decay1:' + D.of(s) + (D.empty(s) ? 'e' : '') : '');
  // one building: { style, wear }. The ones that are ruins in the plan fall first
  D.look = (s, b) => {
    if (!D.on(s) || b.kind !== 'building' || (SOUND.test(b.type) && b.type !== 'farm')) return null; if (b.type === 'farm') return b.style === 'ruined' ? { style: (MA.BUILDINGS.farm || {}).style, wear: 0 } : null; const v = D.of(s) / 100, q = (U.hashStr(b.id + 'w') % 1000) / 1000, was = b.style === 'ruined', gone = (was ? q * 0.45 : 0.3 + q * 0.7) < (v - 0.15) / 0.8;
    return { style: gone ? 'ruined' : was ? (MA.BUILDINGS[b.type] || {}).style : b.style, wear: gone ? 0 : v };
  };
  const word = (v) => (v < 5 ? 'Not damaged' : v < 30 ? 'Worn' : v < 55 ? 'Damaged' : v < 80 ? 'Badly damaged' : 'In ruins');

  // ---------------------------------------------------------------- the plan
  if (MA.townDraw && MA.townDraw.building) wrap(MA.townDraw, 'building', (base, ctx, b, z, opts) => {
    const a = MA.app, s = a && a.mode === 'town' && a.townEd && a.townEd.stl, k = s && D.look(s, b); if (!k) return base(ctx, b, z, opts);
    const r = base(ctx, k.style === b.style ? b : Object.assign({}, b, { style: k.style }), z, opts); if (!k.wear) return r;
    // holes in the roof
    const seed = U.hashStr(b.id) % 991, n = Math.round(k.wear * 5), m = Math.min(b.w, b.h); ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.rot || 0);
    for (let i = 0; i < n; i++) { const x = (U.hash2(i, seed, 1) - 0.5) * b.w * 0.62, y = (U.hash2(i, seed, 2) - 0.5) * b.h * 0.62, q = m * (0.06 + 0.1 * U.hash2(i, seed, 3)); ctx.beginPath(); for (let j = 0; j < 7; j++) { const g = j / 7 * 6.2832, l = q * (0.65 + 0.7 * U.hash2(i * 9 + j, seed, 4)); ctx.lineTo(x + Math.cos(g) * l, y + Math.sin(g) * l); } ctx.closePath(); ctx.fillStyle = 'rgba(34,26,18,0.72)'; ctx.fill(); }
    ctx.restore(); return r;
  });

  // ---------------------------------------------------------------- the slider
  const section = (ed, s) => {
    if (MA.isCaveSettlement && MA.isCaveSettlement(s)) return null; const app = MA.app, v = D.of(s), say = h('b', {}), show = (n) => { say.textContent = `${word(n)} (${Math.round(n)}%)`; }; show(v); let held = false;
    const bar = h('input', { type: 'range', min: 0, max: 100, step: 5, value: v, 'aria-label': 'How damaged' }), redraw = () => { app.changed(); app.requestRender(); };
    bar.addEventListener('input', () => { if (!held) { ed.checkpoint(); held = true; } s.decay = +bar.value; show(s.decay); app.requestRender(); }); bar.addEventListener('change', () => { held = false; redraw(); UI.refreshPanel(); });
    const back = s.decay != null ? h('button', { class: 'btn', title: 'What is usual for this type of settlement', onclick: () => { ed.checkpoint(); delete s.decay; redraw(); UI.refreshPanel(); } }, 'Back to usual') : null;
    return h('div', { class: 'ld-sec decay-sec' }, h('div', { class: 'form-h' }, 'How damaged'), h('label', { class: 'fld' }, h('span', {}, say), bar), h('p', { class: 'hint' }, 'Changes how the buildings look on the plan and in the Vista.'), back && h('div', { class: 'btn-row' }, back));
  };
  wrap(UI, 'propsPanel', (base, ed) => { const el = base(ed); if (!ed || !el || !el.querySelector) return el; const o = ed.sel && ed.getSel(), s = ed.kind === 'world' && o && ed.sel.type === 'settlement' ? o : ed.kind === 'town' && !o ? ed.stl : null, box = s && section(ed, s); if (box) { const at = el.querySelector('.ev-sec'); if (at) at.after(box); else el.appendChild(box); } return el; });
  if (MA.Events && MA.Events.rebuild) wrap(MA.Events, 'rebuild', (base, w, s, ...a) => { const r = base(w, s, ...a); if (!s.wreck) delete s.decay; return r; });
})(window.MA);
