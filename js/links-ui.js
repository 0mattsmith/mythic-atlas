/* D&D Map Builder - links between settlements: the link tool, how roads and junctions are drawn, the side panels,
   and the travellers and boats that use them. The rules and data are in links.js. */
'use strict';
(function (MA) {
  const U = MA.util, D = MA.draw, TR = MA.ThroughRoads, UI = MA.ui, WX = MA.WorldExtras, Links = MA.Links, { h, $ } = MA.dom;
  const { TYPES, JOINS, SIDES, isRoad, styleOf } = Links, { cumLen, at, slice } = Links.poly;
  const app = () => MA.app; const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, base ? base.bind(this) : () => {}, ...a); }; };
  const WE = MA.WorldEditor.prototype, TE = MA.TownEditor.prototype, TD = MA.townDraw;
  const esc = U.esc; const dayText = (d) => (d < 1 ? Math.max(1, Math.round(d * 24)) + ' hours' : d < 10 ? +d.toFixed(1) + (d.toFixed(1) === '1.0' ? ' day' : ' days') : Math.round(d) + ' days');

  // ---------------------------------------------------------------- how roads look on the world map
  const LOOK = { royal: ['#d9cfb4', '#4a3a28', 4.2], cobbled: ['#b9ad95', '#4a3a28', 3.4], gravel: ['#cdb88c', '#6b5338', 3], dirt: ['#bd9462', '#6b4526', 2.6], track: ['#a87c4c', '#6b4526', 2], path: ['#8a5f38', '#6b4526', 1.3] };
  const paint = (ln, z) => { const k = Links.styleKey(ln), [fill, edge, min] = LOOK[k]; return { key: k, fill: ln.color || fill, edge: ln.color ? U.shade(ln.color, -0.5) : edge, w: Math.max(Links.widthOf(ln), min / z) }; };
  const stroke = (ctx, pts, color, w, dash, cap) => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = cap || 'butt'; ctx.setLineDash(dash || []); ctx.stroke(); ctx.setLineDash([]); };
  const offset = (pts, o) => pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] - (b[1] - a[1]) / l * o, p[1] + (b[0] - a[0]) / l * o]; });
  const body = (ctx, pts, P, z, cap) => { // the road itself; tracks and footpaths have no solid edge
    const e = Math.max(0.8 / z, P.w * 0.1);
    if (P.key === 'path') { stroke(ctx, pts, 'rgba(255,248,225,0.45)', P.w * 1.7, null, 'round'); stroke(ctx, pts, P.fill, P.w * 0.75, [0.01, P.w * 1.7], 'round'); return; }
    if (P.key === 'track') { stroke(ctx, pts, 'rgba(255,248,225,0.4)', P.w * 1.5, null, 'round'); for (const s of [-1, 1]) stroke(ctx, offset(pts, s * P.w * 0.3), P.fill, Math.max(0.8 / z, P.w * 0.2), [P.w * 2.6, P.w * 0.5], 'butt'); return; }
    stroke(ctx, pts, P.edge, P.w + e * 2, null, cap || 'round'); stroke(ctx, pts, P.fill, P.w, null, cap || 'round'); detail(ctx, pts, P, z);
  };
  const detail = (ctx, pts, P, z) => {
    if (P.w * z < 4) return;
    if (P.key === 'royal') { stroke(ctx, pts, 'rgba(90,70,40,0.16)', P.w * 0.72, [P.w * 0.05, P.w * 0.09]); stroke(ctx, offset(pts, P.w * 0.4), 'rgba(74,58,40,0.55)', P.w * 0.05); stroke(ctx, offset(pts, -P.w * 0.4), 'rgba(74,58,40,0.55)', P.w * 0.05); }
    else if (P.key === 'cobbled') { stroke(ctx, pts, 'rgba(70,55,35,0.28)', P.w * 0.84, [P.w * 0.09, P.w * 0.2]); stroke(ctx, pts, 'rgba(70,55,35,0.22)', P.w * 0.4, [P.w * 0.18, P.w * 0.11]); }
    else if (P.key === 'gravel') stroke(ctx, pts, 'rgba(90,75,50,0.3)', P.w * 0.7, [P.w * 0.05, P.w * 0.27]);
    else if (P.key === 'dirt') for (const s of [-1, 1]) stroke(ctx, offset(pts, s * P.w * 0.2), 'rgba(90,58,28,0.35)', Math.max(0.5 / z, P.w * 0.07), [P.w * 1.6, P.w * 0.5]);
  };
  const styled = (ln) => isRoad(ln) && !!(ln.style || ln.link);
  wrap(WE, 'drawLine', function (base, ctx, ln, th, z) {
    if (!isRoad(ln) || !styled(ln)) base(ctx, ln, th, z);
    else {
      const pts = D.smoothPts(ln.points), P = paint(ln, z), sel = this.sel && this.sel.id === ln.id; ctx.save(); ctx.lineJoin = 'round';
      if (sel) stroke(ctx, pts, 'rgba(212,160,23,0.55)', P.w + 9 / z, null, 'round'); body(ctx, pts, P, z);
      if (sel) { ctx.fillStyle = '#fff'; ctx.strokeStyle = '#a07000'; ctx.lineWidth = 1.5 / z; for (const p of ln.points) { ctx.beginPath(); ctx.arc(p[0], p[1], 4 / z, 0, 7); ctx.fill(); ctx.stroke(); } }
      if (ln.name && z > 3 && D.textPath) D.textPath(ctx, ln.name, pts, { size: 12 / z, font: 'IM Fell English', italic: true, color: th.ink, halo: th.labelHalo, offset: P.w * 0.5 + 7 / z, spacing: 0.04 });
      ctx.restore();
    }
    // junctions go on once the last road is down, so they sit on top of every road
    if (isRoad(ln) && lastRoad(this) === ln) { try { drawJunctions(ctx, this, z); } catch (e) { console.error(e); } }
  });
  // a boathouse pin sits out of the way while the settlement's own icon covers it, and only names itself close up
  wrap(WE, '_drawMarker', function (base, ctx, m, th, z, exporting) { if (m.type !== 'boathouse' || !m.linkOf || (this.sel && this.sel.id === m.id)) return base(ctx, m, th, z, exporting); if (this.world.settlements.some((s) => Math.hypot(s.x - m.x, s.y - m.y) * z < this.stlSize(s) * 0.5 + 22)) return; return base(ctx, z < 40 ? Object.assign({}, m, { name: '' }) : m, th, z, exporting); });
  const lastRoad = (ed) => { const L = ed.world.lines; for (let i = L.length - 1; i >= 0; i--) if (isRoad(L[i]) && ed.lineVisible(L[i]) && ed.layerShown('line', L[i])) return L[i]; return null; };
  const plainPaint = (ln, z, th) => { const w = Math.max(Links.widthOf(ln) * 1.1, 1.6 / z); return { key: 'plain', fill: ln.color || th.road, edge: U.shade(ln.color || th.road, -0.35), w }; };
  const drawJunctions = (ctx, ed, z) => {
    const w = ed.world; const th = ed.renderer.theme; const sel = ed.sel && ed.sel.id;
    for (const c of Links.crossings(w)) {
      const x = Links.getCross(c.a, c.b); if (!x) continue; if (![c.a, c.b].every((l) => ed.lineVisible(l) && ed.layerShown('line', l)) || sel === c.a.id || sel === c.b.id && false) { if (!(sel === c.a.id || sel === c.b.id)) continue; }
      const side = (ln) => { const R = ln === c.a ? c.A : c.B; return { pts: R.pts, cum: R.cum, s: ln === c.a ? c.sa : c.sb, P: styled(ln) ? paint(ln, z) : plainPaint(ln, z, th) }; };
      if (x.mode === 'bridge') { const top = Links.topOf(w, c.a, c.b); overpass(ctx, side(top), side(top === c.a ? c.b : c.a), z, x.style || 'stone'); }
      else { const main = Links.mainOf(w, c.a, c.b); junction(ctx, side(main), side(main === c.a ? c.b : c.a), z, x.sign); } }
  };
  const soft = (t) => { t = U.clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  // two roads knitted together: the main road runs through unbroken and the smaller one opens out into it, its surface blending into the main road's
  const junction = (ctx, M, N, z) => {
    const mw = M.P.w, nw = N.P.w, e = Math.max(0.8 / z, mw * 0.08); ctx.save(); ctx.lineJoin = 'round'; const reach = mw / 2 + nw * 2.2; const LN = N.cum[N.cum.length - 1];
    const trackM = M.P.key === 'path' || M.P.key === 'track';
    const mp = slice(M.pts, M.cum, M.s - mw / 2 - nw * 1.4, M.s + mw / 2 + nw * 1.4); if (!trackM) { stroke(ctx, mp, M.P.edge, mw + e * 2); stroke(ctx, mp, M.P.fill, mw); }
    for (const dir of [-1, 1]) {
      const room = dir > 0 ? LN - N.s : N.s; if (room < mw * 0.5 + nw * 0.3) continue; const R = Math.min(reach, room); const l = [], r = []; const n = 14; let p0, p1;
      for (let i = 0; i <= n; i++) { const d = mw * 0.2 + (R - mw * 0.2) * i / n; const q = at(N.pts, N.cum, N.s + dir * d); const hw = nw / 2 * (1 + 1.3 * Math.pow(1 - U.clamp((d - mw / 2) / (R - mw / 2 || 1), 0, 1), 2.2)); const nx = -Math.sin(q[2]), ny = Math.cos(q[2]); l.push([q[0] + nx * hw, q[1] + ny * hw, d]); r.push([q[0] - nx * hw, q[1] - ny * hw, d]); if (!i) p0 = q; p1 = q; }
      const g = ctx.createLinearGradient(p0[0], p0[1], p1[0], p1[1]); const faint = N.P.key === 'path' || N.P.key === 'track'; g.addColorStop(0, M.P.fill); g.addColorStop(U.clamp((mw * 0.3) / (R - mw * 0.2 || 1), 0, 0.5), M.P.fill); g.addColorStop(1, faint ? U.rgba(hex(N.P.fill), 0) : N.P.fill);
      if (!faint) for (const s of [l, r]) stroke(ctx, s.filter((p) => p[2] > mw / 2 - e), N.P.edge, e * 2); ctx.beginPath(); l.concat(r.slice().reverse()).forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.fillStyle = g; ctx.fill(); }
    if (M.P.key !== 'plain' && !trackM) detail(ctx, mp, M.P, z); ctx.restore();
  };
  const hex = (c) => (/^#/.test(c) ? c : '#8a5f38');
  // one road carried over another
  const overpass = (ctx, top, low, z, style) => {
    const tw = Math.max(top.P.w * 1.3, 5 / z), lw = low.P.w; ctx.save(); ctx.lineJoin = 'round'; const half = lw / 2 + tw * 1.15; const stone = style !== 'wood';
    const lp = slice(low.pts, low.cum, low.s - tw, low.s + tw); if (low.P.key === 'plain') stroke(ctx, lp, low.P.fill, lw); else body(ctx, lp, low.P, z, 'butt');
    const dp = slice(top.pts, top.cum, top.s - half, top.s + half); if (dp.length < 2) { ctx.restore(); return; } const lift = tw * 0.22; ctx.save(); ctx.translate(lift, lift * 1.3); stroke(ctx, dp, 'rgba(30,18,6,0.38)', tw * 1.15); ctx.restore();
    const col = stone ? '#b9b09d' : '#96724a', ink = '#2a1d10', e = Math.max(0.9 / z, tw * 0.09); stroke(ctx, dp, ink, tw + e * 2); stroke(ctx, dp, col, tw); stroke(ctx, dp, stone ? 'rgba(60,45,25,0.35)' : 'rgba(40,22,8,0.5)', tw * 0.8, stone ? [tw * 0.3, tw * 0.06] : [Math.max(0.7 / z, tw * 0.05), tw * 0.17]);
    for (const s of [-1, 1]) { const rail = offset(dp, s * tw * 0.44); stroke(ctx, rail, ink, tw * 0.2 + e); stroke(ctx, rail, stone ? '#d8d0bd' : '#6e4d2c', tw * 0.2); for (const p of [rail[0], rail[rail.length - 1]]) { ctx.beginPath(); ctx.arc(p[0], p[1], tw * 0.17, 0, 7); ctx.fillStyle = stone ? '#cfc6b2' : '#6e4d2c'; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = e; ctx.stroke(); } }
    ctx.restore();
  };

  // ---------------------------------------------------------------- the link tool: click one settlement, then another
  const S = Links.ui = { from: null };
  const linkType = (ed) => (ed && ed.kind === 'world' && ed.tool.startsWith('link:') && TYPES[ed.tool.slice(5)] ? ed.tool.slice(5) : null);
  Links.start = (type, stl) => { const a = app(); if (a.mode !== 'world') return; a.setTool('link:' + type); S.from = stl ? stl.id : null; hint(); a.requestOverlay(); };
  const stop = () => { S.from = null; app().setTool('select'); hint(); };
  const hint = () => { let e = $('#linkhint'); const st = $('#stage'); if (!e && st) { e = h('div', { id: 'linkhint', class: 'hidden', role: 'status' }); st.appendChild(e); } if (!e) return; const a = app(), t = a && a.ed && linkType(a.ed); e.classList.toggle('hidden', !t); if (!t) return; const s = S.from && Links.stlById(a.world, S.from); e.textContent = s ? `Now click the settlement to link ${s.name} to with ${TYPES[t].hint}. Esc cancels.` : `Click the settlement where ${TYPES[t].hint} should start. Esc cancels.`; };
  wrap(WE, 'toolSections', function (base) { const sec = base(); const i = sec.findIndex((s) => /Rivers, Roads/.test(s.title)); sec.splice(i < 0 ? sec.length : i, 0, { title: 'Link Settlements', items: Object.entries(TYPES).map(([k, t]) => ({ id: 'link:' + k, label: t.name, icon: t.icon, hint: `Click one settlement, then another, to join them with ${t.hint}. Its settings then open on the right.` })) }); return sec; });
  wrap(WE, 'setTool', function (base, t) { if (!String(t).startsWith('link:')) S.from = null; const r = base(t); setTimeout(hint, 0); return r; });
  // (a link ends in the middle of a town, so with a link selected a click there still means the town)
  wrap(WE, 'pointerDown', function (base, e, wx, wy, sx, sy) {
    const type = linkType(this); if (!type) { const o = this.tool === 'select' && this.sel && this.sel.type === 'line' && this.getSel(); if (o && o.link && !e.shiftKey && this.stlAt(wx, wy)) this.select(null); return base(e, wx, wy, sx, sy); } this.downAt = [sx, sy]; this.moved = false; const s = this.stlAt(wx, wy);
    if (!s) { this.drag = { kind: 'pan', start: [sx, sy], cam: { ...this.view.cam } }; return; }
    const from = S.from && Links.stlById(this.world, S.from); if (!from) { S.from = s.id; hint(); this.app.requestOverlay(); return; } if (from === s) { S.from = null; hint(); this.app.requestOverlay(); return; }
    this.checkpoint(); const ln = Links.create(this.world, from, s, type); stop(); if (!ln) return; this.app.changed(); this.select({ type: 'line', id: ln.id }); UI.setTab('props');
    const wet = !Links.isWater(ln) && ln.points.filter((p) => Links.wet(this.world, p[0], p[1])).length; MA.dom.toast(`${from.name} and ${s.name} are linked by ${TYPES[type].hint}.` + (wet > 2 ? ' Part of it runs over open water: try a less direct route, or a different side to arrive from.' : ' Change how it looks and runs on the right.'), wet > 2 ? 'warn' : undefined);
    askCrossings(this, Links.crossings(this.world).filter((c) => c.a === ln || c.b === ln), ln);
  });
  wrap(WE, 'keyDown', function (base, e) { if (e.key === 'Escape' && linkType(this)) { if (S.from) { S.from = null; hint(); this.app.requestOverlay(); } else stop(); return true; } return base(e); });
  wrap(WE, 'pointerMove', function (base, e, wx, wy, sx, sy) { const r = base(e, wx, wy, sx, sy); if (linkType(this) && !this.drag) { const s = this.stlAt(wx, wy); this.app.canvas.style.cursor = s ? 'pointer' : 'crosshair'; if (S.hover !== (s && s.id) || S.from) { S.hover = s && s.id; this.app.requestOverlay(); } } return r; });
  // for each road the new link meets: a neat junction, or a bridge
  const askCrossings = (ed, list, ln) => {
    const c = list.shift(); if (!c) return; const other = c.a === ln ? c.b : c.a, w = ed.world, main = Links.mainOf(w, c.a, c.b), minor = main === c.a ? c.b : c.a; const [sx, sy] = ed.view.w2s(c.x, c.y); const go = (f) => () => { ed.checkpoint(); f(); app().changed(); UI.refreshPanel(); askCrossings(ed, list, ln); };
    WX.menu(U.clamp(sx, 10, ed.view.vw - 220), U.clamp(sy, 10, ed.view.vh - 190), `${Links.nameOf(w, ln)} meets ${Links.nameOf(w, other)}`.toUpperCase(), crossItems(w, c, main, minor, go));
  };
  const crossItems = (w, c, main, minor, go) => [
    { label: 'Neat junction', icon: 'cliff-crossing', action: go(() => Links.setCross(c.a, c.b, 'join')) },
    { label: `Bridge over ${short(w, main)}`, icon: 'stone-bridge', action: go(() => Links.setCross(c.a, c.b, 'bridge', { top: minor.id, style: 'stone' })) },
  ];
  const short = (w, ln) => (ln.name ? ln.name : 'the ' + (styled(ln) ? styleOf(ln).name : MA.WORLD_LINES[ln.kind].name).toLowerCase());
  const crossAt = (ed, wx, wy, open) => { const z = ed.view.cam.z; return Links.crossings(ed.world).find((c) => (!open || !Links.getCross(c.a, c.b)) && Math.hypot(c.x - wx, c.y - wy) < Math.max(9 / z, 0.3)); };
  // clicking an undecided crossing of two hand-drawn roads offers the same choice; right-click offers it on any
  wrap(WX, 'crossingClick', function (base, ed, wx, wy, sx, sy) { if (base(ed, wx, wy, sx, sy)) return true; if (!ed.layers.roads || ed.view.cam.z < 3) return false; const c = crossAt(ed, wx, wy, true); if (!c) return false; const w = ed.world, main = Links.mainOf(w, c.a, c.b); const go = (f) => () => { ed.checkpoint(); f(); app().changed(); UI.refreshPanel(); };
    WX.menu(sx, sy, 'TWO ROADS MEET', crossItems(w, c, main, main === c.a ? c.b : c.a, go)); return true; });
  if (MA.Menu) {
    wrap(MA.Menu, 'objectItems', function (base, ed, type, o, locked) {
      const items = base(ed, type, o, locked); if (ed.kind !== 'world') return items; const add = [];
      if (type === 'settlement') add.push({ label: 'Link to another settlement', icon: 'road', sub: Object.entries(TYPES).map(([k, t]) => ({ label: t.name, icon: t.icon, action: () => Links.start(k, o) })) });
      if (type === 'line' && isRoad(o) && ed.cursor) { const c = crossAt(ed, ed.cursor[0], ed.cursor[1]); if (c) { const w = ed.world, main = Links.mainOf(w, c.a, c.b), go = (f) => () => { ed.checkpoint(); f(); app().changed(); UI.refreshPanel(); }; add.push(...crossItems(w, c, main, main === c.a ? c.b : c.a, go)); } }
      const i = items.indexOf('sep'); items.splice(i < 0 ? items.length : i, 0, ...add); return items; });
  }

  // ---------------------------------------------------------------- keep links right as things move, arrive or go
  const tidyAfter = (k) => wrap(WE, k, function (base, ...a) { const r = base(...a); tidy(this); return r; });
  const tidy = (ed) => { try { if (Links.tidy(ed.world)) { if (ed.sel && !ed.getSel()) ed.sel = null; ed.app.changed(); UI.refreshPanel(); } } catch (e) { console.error(e); } };
  ['deleteSel', 'placeSettlement'].forEach(tidyAfter); if (WE.deleteMulti) tidyAfter('deleteMulti'); if (WE.paste) tidyAfter('paste');
  wrap(WE, 'pointerUp', function (base, e, wx, wy) { const d = this.drag; const r = base(e, wx, wy); if (d && ((d.kind === 'move' && d.cp) || d.kind === 'gizmo' || d.kind === 'multi' || (d.kind === 'vertex' && d.cp))) { if (d.obj && d.obj.link && (d.kind === 'vertex' || d.kind === 'move')) Links.extras(this.world, d.obj); tidy(this); } return r; });

  // ---------------------------------------------------------------- side panel: a link, or any road
  const redraw = () => app().requestRender();
  const row = (...k) => h('div', { class: 'lk-row' }, ...k);
  const sel = (opts, val, on, label) => { const s = h('select', { 'aria-label': label || '' }, opts.map((o) => h('option', { value: o[0], selected: o[0] === val }, o[1]))); s.onchange = () => on(s.value); return s; };
  const act = (ed, f) => { ed.checkpoint(); f(); app().changed(); UI.refreshPanel(); };
  const linePanel = (ed, ln) => {
    const w = ed.world, L = ln.link, water = Links.isWater(ln); const box = h('div', { class: 'lk' });
    const opts = Object.entries(TYPES).filter(([, t]) => L || t.kind !== 'river').map(([k, t]) => [k, t.name]); const plain = !L && !ln.style; if (plain) opts.unshift(['', 'Plain ' + MA.WORLD_LINES[ln.kind].name.toLowerCase()]);
    box.appendChild(h('label', { class: 'fld' }, h('span', {}, 'Type'), sel(opts, plain ? '' : Links.styleKey(ln), (v) => v && act(ed, () => Links.setType(w, ln, v)), 'Type')));
    if (L) {
      const a = Links.stlById(w, L.a), b = Links.stlById(w, L.b); if (!a || !b) return box; const manual = Links.isManual(ln);
      box.appendChild(h('div', { class: 'form-h' }, 'Route'));
      if (manual) { box.appendChild(h('p', { class: 'hint' }, 'You have reshaped this by hand, so the route settings are resting.')); box.appendChild(UI.buttons([{ label: 'Use the route settings again', icon: 'anticlockwise-rotation', action: () => act(ed, () => Links.retrace(w, ln)) }])); }
      else { const pc = (v) => Math.round(v * 100) + '%';
        box.appendChild(UI.form(L, [
          { k: 'direct', label: 'How direct', type: 'range', min: 0, max: 1, step: 0.05, fmt: (v) => (+v >= 1 ? 'Dead straight' : +v >= 0.7 ? 'Direct' : +v >= 0.3 ? 'Balanced' : water ? 'Follows low ground' : 'Easiest going') },
          { k: 'wiggle', label: 'How wiggly', type: 'range', min: 0, max: 1, step: 0.05, fmt: pc },
        ], () => { Links.retrace(w, ln); redraw(); }));
        box.appendChild(UI.buttons([{ label: 'Try another route', icon: 'perspective-dice-six-faces-random', action: () => act(ed, () => { L.seed = (Math.random() * 1e6) | 0; if (!L.wiggle) L.wiggle = 0.25; Links.retrace(w, ln); }) }])); }
      const re = () => { if (Links.isManual(ln)) Links.extras(w, ln); else Links.retrace(w, ln); };
      for (const [e, s] of [['a', a], ['b', b]]) box.appendChild(endBox(ed, ln, e, s, re));
      if (!water) box.appendChild(h('label', { class: 'fld' }, h('span', {}, 'Crosses rivers by'), sel([['stone', 'Stone bridge'], ['wood', 'Wooden bridge'], ['rope', 'Rope bridge'], ['ford', 'Ford'], ['none', 'Leave the crossing to me']], L.over, (v) => act(ed, () => { L.over = v; Links.extras(w, ln); }))));
      else { box.appendChild(h('label', { class: 'fld' }, h('span', {}, 'Flows'), sel([['ab', `From ${a.name} to ${b.name}`], ['ba', `From ${b.name} to ${a.name}`]], L.flow || 'ab', (v) => act(ed, () => { if (v !== (L.flow || 'ab')) { const m = Links.isManual(ln); ln.points = ln.points.slice().reverse(); L.flow = v; if (!m) L.h = Links.fingerprint(ln.points); } })))); }
      const j = Links.journeys(w, a, water ? 'boat' : 'road').get(b.id), back = water && Links.journeys(w, b, 'boat').get(a.id);
      if (j) box.appendChild(h('p', { class: 'lk-time' }, water ? `${Math.round(j.miles)} miles. ${a.name} to ${b.name} takes ${dayText(j.days)} by boat${back ? `, and ${dayText(back.days)} back` : ''}. Open to ${Links.fleetText(j.fits)}.` : `${Math.round(j.miles)} miles: ${dayText(j.days)} on foot, ${dayText(j.days * 0.6)} on horseback.${j.toll ? ` Tolls come to ${j.toll} gp.` : ''}`));
      else box.appendChild(h('p', { class: 'lk-time' }, water ? 'No boat can get all the way through at the moment.' : 'The way is closed to travellers at the moment.'));
    }
    if (water) box.appendChild(boatBox(ed, ln)); else box.appendChild(rulesBox(ed, ln));
    if (!water) { const X = Links.crossings(w).filter((c) => c.a === ln || c.b === ln); const seen = new Set(); if (X.length) { box.appendChild(h('div', { class: 'form-h' }, 'Where it meets other roads'));
      for (const c of X) { const o = c.a === ln ? c.b : c.a; if (seen.has(o.id)) continue; seen.add(o.id); const x = Links.getCross(ln, o); const mine = x && x.mode === 'bridge' && Links.topOf(w, ln, o) === ln; const val = !x ? '' : x.mode === 'join' ? 'join' : mine ? 'over' : 'under';
        const r = h('div', { class: 'lk-x' }, h('b', {}, Links.nameOf(w, o)), sel([!x ? ['', 'Not decided'] : null, ['join', 'Neat junction'], ['over', 'Bridge over it'], ['under', 'Pass under its bridge']].filter(Boolean), val, (v) => v && act(ed, () => (v === 'join' ? Links.setCross(ln, o, 'join') : Links.setCross(ln, o, 'bridge', { top: v === 'over' ? ln.id : o.id, style: (x && x.style) || 'stone' }))), 'Crossing with ' + Links.nameOf(w, o)));
        if (x && x.mode === 'bridge') r.appendChild(sel([['stone', 'Stone bridge'], ['wood', 'Wooden bridge']], x.style || 'stone', (v) => act(ed, () => Links.setCross(ln, o, 'bridge', { style: v })), 'Bridge style'));
        if (x && x.mode === 'join') r.appendChild(sel([['', 'Main road: the bigger one'], [ln.id, 'Main road: this one'], [o.id, 'Main road: the other one']], x.main || '', (v) => act(ed, () => Links.setCross(ln, o, 'join', { main: v || undefined })), 'Main road'));
        box.appendChild(r); } } }
    return box;
  };
  // the name of a road: type a new one, or pick a road that already has one to make this part of it
  const nameBox = (ed, ln) => {
    const w = ed.world, names = Links.roadNames(w), NEW = '\u0001', box = h('div', { class: 'lk' }); const share = ln.name ? w.lines.filter((l) => isRoad(l) && l.name === ln.name).length : 0;
    const pick = sel([['', 'No name']].concat(names.map((n) => [n, n]), [[NEW, 'Add a new road…']]), ln.name || '', (v) => { if (v !== NEW) return act(ed, () => { ln.name = v; }); entry.hidden = false; const i = entry.querySelector('input'); i.value = ''; i.focus(); }, 'Which road this is'); box.appendChild(h('label', { class: 'fld' }, h('span', {}, 'This is'), pick));
    const inp = h('input', { type: 'text', placeholder: 'e.g. The King\'s Road', 'aria-label': 'Name of the new road' }); const entry = h('label', { class: 'fld', hidden: true }, h('span', {}, 'New road\'s name'), inp); inp.onchange = () => { const v = inp.value.trim(); if (v) act(ed, () => { ln.name = v; }); }; box.appendChild(entry);
    if (ln.name) { const r = h('input', { type: 'text', value: ln.name, 'aria-label': 'Rename this road' }); r.onchange = () => { const v = r.value.trim(); if (v && v !== ln.name) act(ed, () => Links.renameRoad(w, ln.name, v)); }; box.appendChild(h('label', { class: 'fld' }, h('span', {}, share > 1 ? `Rename (all ${share} parts)` : 'Rename'), r)); }
    return box; };
  const rulesBox = (ed, ln) => h('div', {}, h('div', { class: 'form-h' }, 'Travel'), UI.form(ln, [{ k: 'barred', label: 'Closed to travellers', type: 'checkbox', set: (x, v) => { if (v) x.barred = true; else delete x.barred; }, refresh: true }, { k: 'toll', label: 'Toll (gp)', type: 'range', min: 0, max: 20, step: 1, get: (x) => +x.toll || 0, set: (x, v) => { if (+v) x.toll = +v; else delete x.toll; } }], redraw));
  // what boats can use this river, and what stops the bigger ones
  const boatBox = (ed, ln) => { const w = ed.world, q = Links.limits(w, ln), box = h('div', {}, h('div', { class: 'form-h' }, 'Boats')); const up = (t) => t.charAt(0).toUpperCase() + t.slice(1);
    box.appendChild(h('p', { class: 'hint' }, `${+q.depth.toFixed(1)} ft deep: ${q.byDepth < 0 ? 'too shallow for boats' : 'deep enough for ' + Links.fleetText(q.byDepth)}.`));
    for (const s of q.stops) box.appendChild(h('div', { class: 'lk-row' }, h('span', {}, `${s.m.name || up(s.m.type)}: ${s.m.type === 'ford' ? 'too shallow' : Links.headroom(s.m) + ' ft of headroom'}, lets through ${Links.fleetText(s.fits)}`), h('button', { class: 'btn mini', type: 'button', onclick: () => ed.select({ type: 'marker', id: s.m.id }) }, 'Change'))); return box; };
  const bridgePanel = (ed, m) => UI.form(m, [{ k: 'clear', label: 'Headroom for boats', type: 'range', min: 2, max: 60, step: 1, get: (x) => Links.headroom(x), set: (x, v) => { x.clear = +v; }, fmt: (v) => `${v} ft: ${v < 4 ? 'no boats' : v < 9 ? 'rowing boats' : v < 40 ? 'barges' : 'sailing ships'}` }, m.style === 'rope' ? null : { k: 'draw', label: 'Drawbridge (lifts for boats)', type: 'checkbox', set: (x, v) => { if (v) x.draw = true; else { delete x.draw; delete x.shut; } }, refresh: true }, m.draw ? { k: 'shut', label: 'Keep it down', type: 'checkbox', set: (x, v) => { if (v) x.shut = true; else delete x.shut; } } : null, { k: 'barred', label: 'Closed to travellers', type: 'checkbox', set: (x, v) => { if (v) x.barred = true; else delete x.barred; } }].filter(Boolean), () => { if (m.linkOf) m.linkEdited = true; redraw(); });
  // what a settlement has to hand, and what its links add
  const goodsBox = (w, s) => { const R = Links.resources(w, s), box = h('div', { class: 'lk-goods' }, h('div', { class: 'form-h' }, 'Resources')); for (const [k, [name, icon]] of Object.entries(Links.GOODS)) box.appendChild(h('div', { class: 'lk-good', title: `${name}: ${R.local[k]} from the land, ${R.traded[k]} brought in by links` }, h('span', { html: MA.icon.svg(icon) }), h('span', {}, name), h('i', {}, h('b', { style: { width: R.local[k] + '%' } }), h('em', { style: { width: R.traded[k] + '%' } })), h('span', {}, R.total[k] + (R.traded[k] ? ` (+${R.traded[k]})` : ''))));
    box.appendChild(h('p', { class: 'hint' }, R.partners ? `Dark is what the land around gives. Light is what comes in from ${R.partners} linked ${R.partners === 1 ? 'place' : 'places'}.` : 'From the land around. Link it to other places to bring in more.')); return box; };
  // how a link joins one settlement, and what it becomes inside
  const endBox = (ed, ln, e, s, re) => {
    const L = ln.link, water = Links.isWater(ln), ww = app().world, town = Links.townOf(ww, s); const inside = !['edge', 'gated'].includes(L['j' + e]);
    const f = h('div', { class: 'lk-end' }, h('div', { class: 'form-h' }, 'At ' + s.name)); const set = (k, v) => act(ed, () => { L[k + e] = v; re(); if (town) { if (k === 'j' && v !== 'edge') { town.removedWorldRoads = (town.removedWorldRoads || []).filter((q) => q !== ln.id); town.removedWorldRivers = (town.removedWorldRivers || []).filter((q) => q !== ln.id); } Links.syncTown(ww, s, town); } });
    f.appendChild(h('label', { class: 'fld' }, h('span', {}, water ? 'The water runs' : 'The road runs'), sel(JOINS[water ? 'river' : 'road'], L['j' + e], (v) => set('j', v))));
    f.appendChild(h('label', { class: 'fld' }, h('span', {}, 'Arrives from'), sel(SIDES, L['s' + e] || '', (v) => set('s', v))));
    if (inside) { const kinds = water ? ['river', 'stream', 'canal'] : ['road_main', 'road', 'path']; f.appendChild(h('label', { class: 'fld' }, h('span', {}, water ? 'Inside the town it is' : 'The street inside is'), sel([['', water ? 'The same water' : 'The same as the road']].concat(kinds.map((k) => [k, MA.TOWN_LINES[k].name])), L['l' + e] || '', (v) => set('l', v)))); }
    return f;
  };
  // every link of a settlement, how each comes in, and where its people can get to
  const settlementPanel = (ed, s, inTown) => {
    const w = app().world, box = h('div', { class: 'lk' }); const links = Links.linksOf(w, s); box.appendChild(h('div', { class: 'form-h' }, 'Links to other places'));
    if (!inTown) { box.appendChild(h('p', { class: 'hint' }, 'Pick what to build, then click the settlement to link to.')); box.appendChild(h('div', { class: 'lk-types' }, Object.entries(TYPES).map(([k, t]) => h('button', { class: 'btn', type: 'button', onclick: () => Links.start(k, s), html: MA.icon.svg(t.icon) + ' ' + esc(t.name) })))); }
    for (const ln of links) { const e = ln.link.a === s.id ? 'a' : 'b', o = Links.stlById(w, ln.link[e === 'a' ? 'b' : 'a']); if (!o) continue; const re = () => { if (Links.isManual(ln)) Links.extras(w, ln); else Links.retrace(w, ln); };
      const d = h('details', { class: 'lk-link', open: S.open === ln.id }, h('summary', {}, h('span', { html: MA.icon.svg(styleOf(ln).icon) }), h('span', {}, `${styleOf(ln).name} to ${o.name}`))); d.addEventListener('toggle', () => { if (d.open) S.open = ln.id; else if (S.open === ln.id) S.open = null; }); const eb = endBox(ed, ln, e, s, re); eb.firstChild.remove(); d.appendChild(eb);
      if (!inTown) d.appendChild(UI.buttons([{ label: 'All its settings', icon: 'pencil', action: () => ed.select({ type: 'line', id: ln.id }) }])); else { const t = ed.town, l = t.lines.find((q) => q.linkOf === ln.id); if (l) d.appendChild(UI.buttons([{ label: Links.isWater(ln) ? 'Select the water' : 'Select the street', action: () => ed.select({ type: 'line', id: l.id }) }, { label: 'Lay it out again', title: 'Forget changes made by hand', action: () => act(ed, () => { t.lines = t.lines.filter((q) => q !== l); Links.syncTown(w, s, t); }) }])); else if (!['edge', 'gated'].includes(ln.link['j' + e])) d.appendChild(UI.buttons([{ label: 'Build it in the town', primary: true, icon: 'road', action: () => act(ed, () => { for (const k of ['removedWorldRoads', 'removedWorldRivers']) t[k] = (t[k] || []).filter((q) => q !== ln.id); Links.syncTown(w, s, t); }) }])); }
      box.appendChild(d); }
    if (!links.length && inTown) box.appendChild(h('p', { class: 'hint' }, 'Nothing linked yet. On the world map, select this settlement and choose a road or river to build.'));
    if (inTown && links.length) { const bad = Links.inTheWay(ed.town); if (bad.length) { box.appendChild(h('p', { class: 'hint' }, `${bad.length} ${bad.length === 1 ? 'building stands' : 'buildings stand'} in the way of the linked streets and water.`)); box.appendChild(UI.buttons([{ label: bad.length === 1 ? 'Clear that building' : 'Clear those buildings', action: () => act(ed, () => { const b = new Set(bad); ed.town.objects = ed.town.objects.filter((o) => !b.has(o)); }) }])); } }
    if (!inTown) box.appendChild(goodsBox(w, s));
    const R = [...Links.journeys(w, s, 'road')].map(([id, j]) => [id, j]).concat([...Links.journeys(w, s, 'boat')]).filter(([id]) => { const o = Links.stlById(w, id); return o && (!o.hidden || app().dmMode); }).sort((p, q) => p[1].days - q[1].days);
    if (R.length) { box.appendChild(h('div', { class: 'form-h' }, 'Where its people can travel')); const ul = h('ul', { class: 'lk-reach' }); for (const [id, j] of R.slice(0, S.all ? 60 : 6)) { const via = j.via.map((v) => (Links.stlById(w, v) || {}).name).filter(Boolean); ul.appendChild(h('li', {}, h('span', { html: MA.icon.svg(j.mode === 'boat' ? 'sailboat' : 'boot-prints') }), h('span', {}, Links.stlById(w, id).name + (via.length ? ` through ${via.slice(0, 3).join(', ')}` : '')), h('b', {}, dayText(j.days)))); } box.appendChild(ul); if (R.length > 6) box.appendChild(UI.buttons([{ label: S.all ? 'Show fewer' : `Show all ${R.length}`, action: () => { S.all = !S.all; UI.refreshPanel(); } }]));
      if (!inTown) box.appendChild(UI.form(s, [{ k: 'noThrough', label: 'Let travellers pass through', type: 'checkbox', get: (x) => !x.noThrough, set: (x, v) => { if (v) delete x.noThrough; else x.noThrough = true; }, refresh: true }], redraw));
      const cb = h('input', { type: 'checkbox', checked: MA.Prefs.get('traffic') }); cb.onchange = () => { MA.Prefs.set('traffic', cb.checked); app().requestOverlay(); }; box.appendChild(h('label', { class: 'fld chk' }, cb, h('span', {}, 'Show travellers and boats on the map'))); }
    return box;
  };
  if (MA.Prefs) MA.Prefs.defaults.traffic = true;
  wrap(UI, 'propsPanel', function (base, ed) {
    const el = base(ed); try {
      const o = ed && ed.sel && !(ed.multiList && ed.multiList()) ? ed.getSel() : null;
      if (ed.kind === 'world' && o && ed.sel.type === 'line' && (isRoad(o) || o.link)) { const k = el.querySelector('[data-k="kind"]'); const f = k && k.closest('.fld'); if (f) f.remove(); if (isRoad(o)) { const nk = el.querySelector('[data-k="name"]'), nf = nk && nk.closest('.fld'); if (nf) nf.remove(); } if (o.link) for (const b of el.querySelectorAll('button')) if (b.textContent.trim() === 'Reverse flow') b.remove(); el.insertBefore(linePanel(ed, o), el.children[1] || null); if (isRoad(o)) el.insertBefore(nameBox(ed, o), el.children[1]); }
      if (ed.kind === 'world' && o && ed.sel.type === 'marker' && o.type === 'bridge') { const f = el.querySelector('.form'); f && f.after(bridgePanel(ed, o)); }
      if (ed.kind === 'world' && o && ed.sel.type === 'settlement') { const f = el.querySelector('.form'); const sp = settlementPanel(ed, o, false); el.insertBefore(sp, f || null); const g = sp.querySelector('.lk-goods'); if (g && f) { const more = h('div', { class: 'lk' }); while (g.nextSibling) more.appendChild(g.nextSibling); more.prepend(g); f.after(more); } }
      if (ed.kind === 'town' && !ed.sel) el.appendChild(settlementPanel(ed, ed.stl, true));
      if (ed.kind === 'town' && o && ed.sel.type === 'line' && o.linkOf) { const ln = Links.lineById(app().world, o.linkOf); if (ln) el.insertBefore(h('p', { class: 'hint' }, `This is ${Links.nameOf(app().world, ln)} inside the town. Reshape it freely: it will not be laid out again unless you ask.`), el.children[1] || null); }
    } catch (e) { console.error(e); } return el; });

  // ---------------------------------------------------------------- town plan: the land outside, so roads and rivers carry on past the edge
  let outside = null;
  const outsideLines = (ed) => {
    const w = ed.world, t = ed.town, s = ed.stl; const key = w.id + t.id + (app()._miniVersion || 0); if (outside && outside.key === key) return outside.list; const F = TR.frame(w, s, t), list = []; const m = 70; const q = (p) => Math.hypot((p[0] - F.W / 2) / (F.W / 2), (p[1] - F.H / 2) / (F.H / 2));
    for (const ln of w.lines) { if (ln.kind === 'border' || ln.points.length < 2) continue; const water = ln.kind === 'river'; if (water && !ln.link && !ln.channelOf) continue; if ((t.removedWorldRoads || []).includes(ln.id) && !ln.link) { /* still there outside */ }
      const P = Links.poly.resample(Links.curve(ln), 0.12).map((p) => F.toTown(p[0], p[1])); if (!P.some((p) => p[0] > -m && p[1] > -m && p[0] < F.W + m && p[1] < F.H + m)) continue;
      const st = styleOf(ln); const twin = t.lines.find((l) => l[water ? 'fromWorldRiver' : 'fromWorld'] === ln.id); if (water && twin && twin.waterWas != null && [twin.points[0], twin.points[twin.points.length - 1]].some((p) => p[0] <= 0 || p[1] <= 0 || p[0] >= F.W || p[1] >= F.H)) continue; /* the plan's own water already reaches the edge */ const kind = twin ? twin.kind : styled(ln) || water ? st.town : ln.kind === 'trail' ? 'path' : 'road'; const width = twin ? twin.width : water && MA.Water && MA.Water.riverWidth ? MA.Water.riverWidth(ln) * MA.Water.riverShare(ln, 0.5) * F.k : styled(ln) || water ? Math.round(st.townW * U.clamp((ln.width || 1) / st.width, 0.4, 3)) : MA.TOWN_LINES[kind].width; let cur = null;
      const flush = () => { if (cur && cur.length > 1) list.push({ id: ln.id, kind, width, points: MA.geom.simplify(cur, 1.5), closed: false, name: '', color: '' }); cur = null; };
      for (const p of P) { if (q(p) >= 0.895 && p[0] > -m && p[1] > -m && p[0] < F.W + m && p[1] < F.H + m) (cur = cur || []).push(p); else flush(); } flush(); }
    list.sort((a, b) => (MA.TOWN_LINES[a.kind].group === 'water' ? 0 : 1) - (MA.TOWN_LINES[b.kind].group === 'water' ? 0 : 1)); outside = { key, list }; return list;
  };
  // the outside road that runs into each end of a street, so both can be drawn in one stroke with no seam
  const runOns = (ed, l) => { const id = l.fromWorld || l.fromWorldRiver; if (!id || l.closed || l.points.length < 2) return null; let pre = null, post = null; for (const o of outsideLines(ed)) { if (o.id !== id) continue; for (const pts of [o.points, o.points.slice().reverse()]) { const e = pts[pts.length - 1], a = l.points[0], b = l.points[l.points.length - 1]; if (!pre && Math.hypot(e[0] - a[0], e[1] - a[1]) < 14) { pre = pts; break; } if (!post && Math.hypot(e[0] - b[0], e[1] - b[1]) < 14) { post = pts.slice().reverse(); break; } } } return pre || post ? (pre ? pre.slice(0, -1) : []).concat(l.points, post ? post.slice(1) : []) : null; };
  const inPlan = (ctx, ed, f) => { ctx.save(); ctx.beginPath(); ctx.rect(0, 0, ed.town.W, ed.town.H); ctx.clip(); try { f(); } finally { ctx.restore(); } };
  wrap(TE, 'drawBackground', function (base, ctx, z, opts) { base(ctx, z, opts); try { inPlan(ctx, this, () => { for (const l of outsideLines(this)) if (this.layerOn(MA.TOWN_LINES[l.kind].group === 'water' ? 'water' : 'roads')) TD.line(ctx, l, z, { pal: this.pal }); }); } catch (e) { console.error(e); } });

  // streets that meet are knitted together too
  let tj = null;
  const townJunctions = (t) => {
    const R = t.lines.filter((l) => ['road_main', 'road'].includes(l.kind) && l.points.length > 1 && !l.closed); let sig = t.id; let n = 0; for (const l of R) { n = (n * 1.003 + l.width + l.points.length + (l.kind === 'road' ? 1 : 2)) % 1e9; for (const p of l.points) n = (n * 1.00011 + p[0] * 3.1 + p[1] * 7.7) % 1e9; } sig += n + (t.objects || []).filter((o) => o.type === 'bridge').length; if (tj && tj.sig === sig) return tj.out;
    const path = (l) => MA.geom.curvePts(l.points); // the same curve the plan draws
    const Q = R.map((l) => { const pts = path(l); return { l, pts, cum: cumLen(pts) }; }); const out = []; const bridged = (x, y) => (t.objects || []).some((o) => o.type === 'bridge' && Math.hypot(o.x - x, o.y - y) < Math.max(o.w, o.h) * 0.5);
    for (let i = 0; i < Q.length; i++) for (let j = i + 1; j < Q.length; j++) { const A = Q[i], B = Q[j], got = []; const add = (x, y, sa, sb) => { if (got.some((g) => Math.hypot(g[0] - x, g[1] - y) < 25) || bridged(x, y)) return; got.push([x, y]); out.push({ x, y, A, B, sa, sb }); };
      for (let p = 1; p < A.pts.length; p++) for (let q = 1; q < B.pts.length; q++) { const X = MA.geom.segIntersect(A.pts[p - 1], A.pts[p], B.pts[q - 1], B.pts[q]); if (X) add(X[0], X[1], A.cum[p - 1] + X[2] * (A.cum[p] - A.cum[p - 1]), B.cum[q - 1] + X[3] * (B.cum[q] - B.cum[q - 1])); }
      for (const [P, O, sw] of [[A, B, 0], [B, A, 1]]) for (const k of [0, P.pts.length - 1]) { const r = Links.poly.nearestOn(O.pts, O.cum, P.pts[k][0], P.pts[k][1]); if (r.d < (A.l.width + B.l.width) * 0.4) { const c = at(O.pts, O.cum, r.s); add(c[0], c[1], sw ? r.s : P.cum[k], sw ? P.cum[k] : r.s); } } }
    tj = { sig, out }; return out;
  };
  Links.townJunctions = townJunctions;
  wrap(TE, 'drawLineFeature', function (base, ctx, l, z) { let long = null; try { long = runOns(this, l); } catch (e) { console.error(e); } if (long) inPlan(ctx, this, () => base(ctx, Object.assign({}, l, { points: long, id: this.sel && this.sel.id === l.id ? '' : l.id }), z)); if (!long || (this.sel && this.sel.id === l.id)) base(ctx, l, z); if (!['road_main', 'road'].includes(l.kind)) return; const L = this.town.lines.filter((q) => ['road_main', 'road'].includes(q.kind) && this.layerShown('line', q)); if (L[L.length - 1] !== l) return;
    const pal = this.pal; const P = (q) => ({ key: 'plain', w: q.width, fill: hexOf(q.color || (q.kind === 'road_main' ? pal.cobble : pal.dirt)), edge: q.color ? U.shade(q.color, -0.3) : q.kind === 'road_main' ? pal.cobbleEdge : pal.dirtEdge });
    try { for (const c of townJunctions(this.town)) { const r = (q) => (q.kind === 'road_main' ? 100 : 0) + q.width; const a = { pts: c.A.pts, cum: c.A.cum, s: c.sa, P: P(c.A.l) }, b = { pts: c.B.pts, cum: c.B.cum, s: c.sb, P: P(c.B.l) }; const am = r(c.A.l) >= r(c.B.l); junction(ctx, am ? a : b, am ? b : a, z); } } catch (e) { console.error(e); } });
  const hexOf = (c) => c;
  // right-click where two streets cross: carry one over the other
  if (MA.Menu) wrap(MA.Menu, 'objectItems', function (base, ed, type, o, locked) { const items = base(ed, type, o, locked); if (ed.kind !== 'town' || type !== 'line' || !ed.cursor) return items; const c = townJunctions(ed.town).find((q) => Math.hypot(q.x - ed.cursor[0], q.y - ed.cursor[1]) < 25); if (!c) return items; const top = c.A.l.width <= c.B.l.width ? 'A' : 'B', T0 = c[top], O = c[top === 'A' ? 'B' : 'A']; const g = at(T0.pts, T0.cum, top === 'A' ? c.sa : c.sb)[2];
    items.splice(1, 0, { label: 'Bridge over the bigger street', icon: 'stone-bridge', action: () => { ed.checkpoint(); const b = MA.Town.newBuilding('bridge', c.x, c.y, null, g + Math.PI / 2); b.w = Math.round(T0.l.width + 4); b.h = Math.round(O.l.width + 26); b.style = 'stone'; MA.Lore.fill(b); ed.town.objects.push(b); app().changed(); ed.select({ type: 'obj', id: b.id }); } }); return items; });
  // a linked river deleted from a town stays deleted, like a road does
  wrap(TE, 'deleteSel', function (base, quiet) { const o = this.sel && this.sel.type === 'line' && this.getSel(); const r = base(quiet); if (o && o.linkOf && o.fromWorldRiver && !this.town.lines.includes(o)) (this.town.removedWorldRivers = this.town.removedWorldRivers || []).push(o.fromWorldRiver); return r; });

  // ---------------------------------------------------------------- travellers and boats
  const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; let trips = null; const t0 = performance.now(); const now = () => (S.clock != null ? S.clock : (performance.now() - t0) / 1000);
  const legPath = (legs) => { const out = []; for (const e of legs) { const pts = Links.curve(e.ln); let p = slice(pts, cumLen(pts), e.s0, e.s1); if (e.rev) p = p.slice().reverse(); out.push(...p); } return out; };
  const worldTrips = (w) => {
    const net = Links.network(w); if (trips && trips.net === net) return trips.list; const list = []; const ends = w.settlements.filter((s) => !s.hidden);
    for (const s of ends) { const size = (MA.SETTLEMENTS[s.type] || {}).r || 1; for (const mode of ['road', 'boat']) { const J = [...Links.journeys(w, s, mode)].filter(([id]) => ends.some((q) => q.id === id)).sort((p, q) => p[1].days - q[1].days).slice(0, 4); const r = U.rng(U.hashStr(s.id + mode));
      J.forEach(([, j], i) => { if (list.length > 160) return; const pts = legPath(j.legs); if (pts.length < 2) return; const cum = cumLen(pts), L = cum[cum.length - 1]; const n = Math.max(1, Math.round(size * (i ? 0.7 : 1.6))); for (let k = 0; k < n; k++) list.push({ pts, cum, L, mode, v: (mode === 'boat' ? 0.55 : 0.4) * (0.75 + r() * 0.5), at: r() * 1000, look: mode === 'boat' ? Math.min(...j.legs.map((e) => e.fits)) : r() < 0.45 && !j.legs.some((e) => Links.styleKey(e.ln) === 'path') ? 'cart' : r() < 0.5 ? 'rider' : 'walker', hue: ['#8b2a2a', '#2f5f7a', '#4f6b2f', '#6b4a7a', '#8a6a2a'][Math.floor(r() * 5)] }); }); } }
    trips = { net, list }; return list;
  };
  const sprite = (ctx, look, x, y, a, k, hue) => { ctx.save(); ctx.translate(x, y); if (Math.cos(a) < 0) { ctx.scale(-1, 1); a = Math.PI - a; } ctx.rotate(Math.atan2(Math.sin(a), Math.cos(a)) * 0.6); ctx.scale(k, k); ctx.lineWidth = 0.9; ctx.strokeStyle = '#2a1d10'; ctx.lineJoin = 'round';
    if (typeof look === 'number') { const s = [0.8, 1, 1.25][look]; ctx.scale(s, s); ctx.fillStyle = '#7a5530'; ctx.beginPath(); ctx.moveTo(-6, -0.5); ctx.lineTo(6.5, -1); ctx.quadraticCurveTo(5, 3, 2, 3); ctx.lineTo(-3.5, 3); ctx.quadraticCurveTo(-5.6, 2.4, -6, -0.5); ctx.fill(); ctx.stroke(); if (look) { ctx.beginPath(); ctx.moveTo(0, -0.8); ctx.lineTo(0, -10); ctx.stroke(); ctx.fillStyle = '#f6ecd2'; ctx.beginPath(); ctx.moveTo(0.4, -9.5); ctx.quadraticCurveTo(6.4, -6, 4.8, -2); ctx.lineTo(0.4, -2); ctx.fill(); ctx.stroke(); ctx.fillStyle = hue; ctx.fillRect(-2.6, -10.2, 2.6, 1.6); } else { ctx.fillStyle = hue; ctx.beginPath(); ctx.arc(-0.5, -2.6, 1.7, 0, 7); ctx.fill(); ctx.stroke(); } }
    else if (look === 'cart') { ctx.fillStyle = '#f0e3c0'; ctx.beginPath(); ctx.moveTo(-6, -1.5); ctx.quadraticCurveTo(-5.5, -6, -2.5, -6); ctx.quadraticCurveTo(0.5, -6, 1, -1.5); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#7a5530'; ctx.fillRect(-6, -1.6, 7, 1.6); ctx.beginPath(); ctx.arc(-2.6, 0.6, 1.7, 0, 7); ctx.fillStyle = '#4a3020'; ctx.fill(); ctx.stroke(); ctx.fillStyle = '#6b4526'; ctx.beginPath(); ctx.ellipse(4.6, -1.8, 2.6, 1.4, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(7.3, -3.4, 1.1, 0, 7); ctx.fill(); ctx.stroke(); }
    else if (look === 'rider') { ctx.fillStyle = '#6b4526'; ctx.beginPath(); ctx.ellipse(0, -1.4, 3.1, 1.6, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(3.3, -3.3, 1.2, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = hue; ctx.fillRect(-1.2, -5.6, 2.4, 3.2); ctx.beginPath(); ctx.arc(0, -6.6, 1.3, 0, 7); ctx.fillStyle = '#e8c9a0'; ctx.fill(); ctx.stroke(); }
    else { ctx.fillStyle = hue; ctx.beginPath(); ctx.moveTo(-1.6, 0.6); ctx.lineTo(1.6, 0.6); ctx.lineTo(0.7, -3.4); ctx.lineTo(-0.7, -3.4); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(0, -4.4, 1.3, 0, 7); ctx.fillStyle = '#e8c9a0'; ctx.fill(); ctx.stroke(); }
    ctx.restore(); };
  const along = (t, T) => { let s = (t.at + T * t.v) % (2 * t.L); const back = s > t.L; if (back) s = 2 * t.L - s; const p = at(t.pts, t.cum, s); return [p[0], p[1], back ? p[2] + Math.PI : p[2]]; };
  const trafficOn = () => MA.Prefs && MA.Prefs.get('traffic') !== false;
  const drawWorldTraffic = (ctx, ed) => { const z = ed.view.cam.z; if (z < 4 || !ed.layers.settlements) return; const T = now(), k = U.clamp(z / 16, 0.75, 1.5) / z; const v = ed.view, x0 = v.cam.x - v.vw / 2 / z - 1, x1 = v.cam.x + v.vw / 2 / z + 1, y0 = v.cam.y - v.vh / 2 / z - 1, y1 = v.cam.y + v.vh / 2 / z + 1; let n = 0;
    for (const t of worldTrips(ed.world)) { if (t.mode === 'boat' ? !ed.layers.rivers : !ed.layers.roads) continue; const p = along(t, T); if (p[0] < x0 || p[0] > x1 || p[1] < y0 || p[1] > y1) continue; if (ed.world.settlements.some((s) => Math.abs(s.x - p[0]) < 1.4 && Math.hypot(s.x - p[0], s.y - p[1]) * z < ed.stlSize(s) * 0.55)) { n++; continue; } sprite(ctx, t.look, p[0], p[1], p[2], k, t.hue); n++; } ed._traffic = n; };
  let tt = null;
  const townTrips = (ed) => { const t = ed.town; const L = t.lines.filter((l) => l.linkOf && l.points.length > 1); const key = t.id + L.map((l) => l.id + Links.fingerprint(l.points)).join(); if (tt && tt.key === key) return tt.list; const list = []; const r = U.rng(U.hashStr(t.id)); const c = [t.W / 2, t.H / 2]; const inward = (l) => (Math.hypot(l.points[0][0] - c[0], l.points[0][1] - c[1]) > Math.hypot(l.points[l.points.length - 1][0] - c[0], l.points[l.points.length - 1][1] - c[1]) ? l.points : l.points.slice().reverse());
    for (const wet of [false, true]) { const G = L.filter((l) => !!l.fromWorldRiver === wet); const ways = G.map(inward); const add = (pts, l) => { const cum = cumLen(pts), n = wet ? 1 : 2; for (let k = 0; k < n; k++) list.push({ pts, cum, L: cum[cum.length - 1], v: (wet ? 26 : 18) * (0.8 + r() * 0.4), at: r() * 4000, look: wet ? (l.kind === 'river' ? 1 : 0) : r() < 0.4 && l.kind !== 'path' ? 'cart' : r() < 0.5 ? 'rider' : 'walker', hue: ['#8b2a2a', '#2f5f7a', '#4f6b2f', '#6b4a7a'][Math.floor(r() * 4)] }); };
      ways.forEach((p, i) => { add(p, G[i]); for (let j = i + 1; j < ways.length; j++) { const a = p[p.length - 1], b = ways[j][ways[j].length - 1]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 90) add(p.concat(ways[j].slice().reverse()), G[i]); } }); } // straight through to the next link
    tt = { key, list }; return list; };
  wrap(WE, 'renderOverlay', function (base, ctx) {
    try { this.view.apply(ctx); if (trafficOn()) drawWorldTraffic(ctx, this); } catch (e) { console.error(e); } base(ctx); const type = linkType(this); this.view.apply(ctx); const z = this.view.cam.z;
    if (!type) { if (this.tool === 'select' && z > 4 && this.layers.roads) { ctx.save(); ctx.setLineDash([3 / z, 3 / z]); ctx.lineWidth = 1.5 / z; ctx.strokeStyle = 'rgba(139,26,26,0.85)'; for (const c of Links.crossings(this.world)) if (!Links.getCross(c.a, c.b)) { ctx.beginPath(); ctx.arc(c.x, c.y, 7 / z, 0, 7); ctx.stroke(); } ctx.restore(); } return; }
    const ring = (s, col) => { ctx.beginPath(); ctx.arc(s.x, s.y, this.stlSize(s) / z * 0.68, 0, 7); ctx.lineWidth = 3 / z; ctx.strokeStyle = col; ctx.stroke(); }; ctx.save(); const from = S.from && Links.stlById(this.world, S.from), over = S.hover && Links.stlById(this.world, S.hover);
    if (from) { ring(from, 'rgba(212,160,23,0.95)'); const to = over && over !== from ? [over.x, over.y] : this.cursor; if (to) { ctx.setLineDash([8 / z, 6 / z]); ctx.lineCap = 'round'; ctx.lineWidth = 5 / z; ctx.strokeStyle = 'rgba(255,248,225,0.8)'; ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to[0], to[1]); ctx.stroke(); ctx.lineWidth = 2.5 / z; ctx.strokeStyle = TYPES[type].kind === 'river' ? '#2f6fa8' : '#8b1a1a'; ctx.stroke(); ctx.setLineDash([]); } }
    if (over && over !== from) ring(over, 'rgba(212,160,23,0.95)'); ctx.restore(); });
  wrap(TE, 'renderOverlay', function (base, ctx) { try { if (trafficOn() && this.view.cam.z > 0.3) { this.view.apply(ctx); const z = this.view.cam.z, T = now(); for (const t of townTrips(this)) { const p = along(t, T); sprite(ctx, t.look, p[0], p[1], p[2], Math.max(1.3, 0.8 / z), t.hue); } } } catch (e) { console.error(e); } base(ctx); });
  // about 20 frames a second, and only while there is somebody to move
  let last = 0; const tick = (t) => { requestAnimationFrame(tick); const a = app(); if (calm || S.clock != null || t - last < 48 || document.hidden || !a || !a.ed || !trafficOn()) return; const busy = a.mode === 'world' ? a.worldEd.view.cam.z >= 4 && a.world && worldTrips(a.world).length : a.mode === 'town' && a.townEd.town && townTrips(a.townEd).length; if (!busy || document.body.classList.contains('exploring')) return; last = t; a.requestOverlay(); }; requestAnimationFrame(tick);
  Links.trips = () => worldTrips(app().world);
})(window.MA);
