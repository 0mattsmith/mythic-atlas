/* D&D Map Builder - settlements close up: zoom in far enough on the world map and a settlement shows its real buildings,
   streets and walls, seen from high above, where they stand. Its badge and name move aside: just above it, or onto the shoreline of a place on the coast.
   A choice of the user (Settings > App preferences), kept in this browser as ma:closeup: '1' on, '0' off. BY_DEFAULT is for anyone who has not chosen.
   - Nothing here is ever saved in a world. A settlement that was never opened shows the plan it would get.
   - Sea, lakes and rivers are the map's own, so they always line up. Where a plan has other water, the picture (not the plan)
     puts the map's water in and moves buildings out of it.
   - Hidden things are never in the picture, not even for the DM.
   Place and size come from MA.ThroughRoads.frame, the same as for roads and rivers that run into a plan. */
'use strict';
(function (MA) {
  const U = MA.util, W = MA.Water, P = MA.Postcards, TR = MA.ThroughRoads, WE = MA.WorldEditor.prototype, { h } = MA.dom; if (!W || !P || !TR) return;
  const C = MA.CloseUp = {}, KEY = 'ma:closeup', NEAR = 110, FAR = 60; // furthest you can zoom in, with and without this
  const FROM = 0.13, FULL = 0.21; // pixels to a foot at which the buildings start to show, and are there completely
  const SIZES = [0.3, 0.6, 1.2, 2.4], KEEP = 40;
  const BY_DEFAULT = true; // for now (December 2026): set to false to have it off again until it is ticked
  const start = () => { const free = BY_DEFAULT && !MA.Speed.light(); try { const v = localStorage.getItem(KEY); return v ? v === '1' : free; } catch (e) { return free; } }; // lighter drawing leaves it out, unless it was ticked
  let on = start();
  const pics = new Map(); let ed2 = null, want = [], timer = 0, stamp = '', keys = new Map(), last = null;
  const app = () => MA.app;
  C.on = () => on; C.pictures = pics;
  C.set = (v) => { on = !!v; try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) { /* for this visit only */ } const ed = app() && app().worldEd; if (!ed) return; if (!on) { pics.clear(); want = []; } limit(ed); if (ed.renderer.detail) ed.renderer.detail.clear(); app().requestRender(); };
  C.again = () => { const v = start(); if (v === on) return; on = v; const ed = app() && app().worldEd; pics.clear(); want = []; if (ed) limit(ed); };
  const limit = (ed) => { ed.view.maxZ = on ? NEAR : FAR; if (ed.view.cam.z > ed.view.maxZ) ed.view.cam.z = ed.view.maxZ; };

  // ---------------------------------------------------------------- the picture of one settlement
  const tagged = (o) => !!(o.fromWorld && o.kind === 'water') || !!o.fromWorldRiver || !!o.worldRiver;
  const seen = (o) => !o.hidden;
  // streets and walls of a plan that did not know this shore stop at the sea or lake (rivers are crossed as they were)
  const ashore = (t) => {
    const lakes = t.polys.filter((p) => p.kind === 'water' && !p.worldRiver), wet = (p) => lakes.some((q) => MA.geom.pointInPoly(p[0], p[1], q.points) && !W.holesOf(q).some((r) => MA.geom.pointInPoly(p[0], p[1], r))), out = [];
    for (const l of t.lines) {
      if (tagged(l) || (MA.TOWN_LINES[l.kind] || {}).group === 'water') { out.push(l); continue; } const pts = l.closed ? l.points.concat([l.points[0]]) : l.points; let cur = [], cut = false; const runs = [];
      for (let i = 0; i < pts.length; i++) { const a = pts[Math.max(0, i - 1)], b = pts[i], n = i ? Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 8)) : 1; for (let k = 1; k <= n; k++) { const p = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]; if (!wet(p)) { cur.push(p); continue; } cut = true; if (cur.length > 1) runs.push(MA.geom.simplify(cur, 0.5)); cur = []; } }
      if (cur.length > 1) runs.push(MA.geom.simplify(cur, 0.5)); if (!cut) out.push(l); else for (const r of runs) out.push(Object.assign({}, l, { points: r, closed: false }));
    }
    return out;
  };
  const planFor = (w, s) => {
    const t0 = P.planOf(w, s), pv = !s.townId && MA.Farms ? MA.Farms.preview(w, s, t0) : null, t = Object.assign({}, t0, { id: t0.id + ':near', herds: pv && pv.herds, objects: t0.objects.filter((o) => seen(o) && (o.kind === 'building' || o.kind === 'decor')).map((o) => (o.type === 'farm' && !o.farm && MA.Farms ? Object.assign({}, o, { farm: (pv && pv.kinds[o.id]) || MA.Farms.typeOf(w, s, o) }) : Object.assign({}, o))), lines: (t0.lines || []).filter(seen), polys: (t0.polys || []).filter((p) => seen(p) && p.kind !== 'district'), settings: Object.assign(MA.Town.defaultSettings(), { showNames: false, showIcons: false, grid: null }) });
    if (W.townState(w, s, t) !== 'none') { if (W.townState(w, s, t) !== 'ok') { W.matchTown(w, s, t, true); t.lines = ashore(t); W.moor(t, true); } if (W.unflood(t, s).left) { const wet = (o) => W.townWaterAt(t, o.x, o.y); t.objects = t.objects.filter((o) => o.kind !== 'building' || /bridge|ford|dock|harbour|pier|jetty|mill|lighthouse/.test(o.type) || !wet(o)); } }
    if (t0.waterMatch === 'off') t.objects = t.objects.filter((o) => o.kind !== 'decor' || o.type === 'boat' || !W.townWaterAt(t, o.x, o.y));
    t.mapWater = Object.assign({}, t, { lines: t.lines.filter(tagged), polys: t.polys.filter(tagged) }); // on the map already: the plan's own canals and streams open into it (W.drawTown)
    t.lines = t.lines.filter((l) => !tagged(l)).map((l) => (l.fromWorld ? Object.assign({}, l) : l)); MA.Links.matchStreets(w, s, t); /* a plan laid out before its road was changed */ t.polys = t.polys.filter((p) => !tagged(p)); return t;
  };
  const make = (w, s, px, key) => {
    const a = app(), was = a.dmMode, old = pics.get(s.id), t = old && old.key === key ? old.t : planFor(w, s); ed2 = ed2 || new MA.TownEditor(a);
    const cv = document.createElement('canvas'); cv.width = Math.round(t.W * px); cv.height = Math.round(t.H * px); const x = cv.getContext('2d'), v = new MA.View(); Object.assign(v, { vw: cv.width, vh: cv.height, dpr: 1, cam: { x: t.W / 2, y: t.H / 2, z: px } });
    Object.assign(ed2, { world: w, stl: s, town: t, view: v, sel: null, draft: null, ownFrame: true, still: true, drawOverlay() {}, drawBackground(c, z) { W.drawTown(c, this, z, t.mapWater); } }); // no ground: the map's own shows
    a.dmMode = false; try { ed2.render(x, { export: true }); if (MA.FaunaUI && MA.FaunaUI.still) { x.save(); v.apply(x); MA.FaunaUI.still(x, ed2, px); x.restore(); } } finally { a.dmMode = was; }
    const B = t.objects.filter((o) => o.kind === 'building'); const top = B.reduce((m, o) => Math.min(m, o.y - Math.hypot(o.w, o.h) / 2), t.H / 2);
    return { cv, t, px, key, empty: !B.length, spot: old && old.key === key ? old.spot : nearSpot(w, s, t), top: t.H / 2 - Math.max(0, top) };
  };

  // ---------------------------------------------------------------- which ones, and how strongly
  const frame = (w, s) => TR.frame(w, s, s.townId && w.towns[s.townId]);
  const can = (s) => P.can(s) && !s.vista;
  const share = (ed, s, F) => { const q = on && pics.get(s.id); return q && !q.empty ? U.clamp((ed.view.cam.z / (F || frame(ed.world, s)).k - FROM) / (FULL - FROM), 0, 1) : 0; };
  // roads of the map stop at the boundary of a settlement whose picture is completely there: its own streets carry on
  C.outside = (ctx, ed) => {
    if (!on || !pics.size) return; const b = ed.view.cullBox(0), L = []; for (const s of ed.world.settlements) { if (!pics.has(s.id) || (s.hidden && !app().dmMode) || !can(s) || !ed.layerShown('settlement', s) || ed.layerAlpha('settlement', s) < 1) continue; const F = frame(ed.world, s); if (s.x + F.rx < b.x0 || s.x - F.rx > b.x1 || s.y + F.ry < b.y0 || s.y - F.ry > b.y1 || share(ed, s, F) < 1) continue; L.push([s, F]); }
    for (const [s, F] of L) { ctx.beginPath(); ctx.rect(-1e4, -1e4, 3e4, 3e4); ctx.ellipse(s.x, s.y, F.rx * 0.9, F.ry * 0.9, 0, 0, 7); ctx.clip('evenodd'); }
  };
  // keys are worked out again only when something in the world changed
  const herdsOf = (w, s) => ((w.fauna && w.fauna.on && w.fauna.herds && w.fauna.herds[s.id]) || []).map((e) => e.kind + (e.b || '') + Math.round(Math.log2(e.n + 1))).join(); // a few animals more do not show
  const keyOf = (w, s) => { const grow = MA.Farms ? MA.Farms.growth(w).join('') : '', st = [w.id, app()._miniVersion, w.settings.theme, w.settings.season, grow].join('|'); if (st !== stamp) { stamp = st; keys.clear(); } let k = keys.get(s.id); if (!k) keys.set(s.id, k = P.key(w, s) + '|' + w.settings.theme + '|' + W.of(w).ver + '|' + grow + '|' + herdsOf(w, s)); return k; };
  C.draw = (ctx, ed, z) => {
    if (!on) return; const w = ed.world, dpr = ed.view.dpr || 1, b = ed.view.cullBox(0); if (last !== w) { last = w; pics.clear(); } want = []; const cam = ed.view.cam, moving = ed.drag && ed.drag.kind === 'move';
    if (z < FROM * 60) return; // far out: nothing to work out
    for (const s of w.settlements) {
      if ((s.hidden && !app().dmMode) || !can(s) || !ed.layerShown('settlement', s)) continue; const F = frame(w, s), r = z / F.k; if (r < FROM || s.x + F.rx < b.x0 || s.x - F.rx > b.x1 || s.y + F.ry < b.y0 || s.y - F.ry > b.y1) continue;
      const px = SIZES.find((q) => q >= r * dpr * 0.85) || SIZES[SIZES.length - 1], q = pics.get(s.id), key = moving && q ? q.key : keyOf(w, s);
      if (!q || q.key !== key || q.px !== px) want.push({ w, s, px, key, d: Math.hypot(s.x - cam.x, s.y - cam.y) });
      if (!q) continue; pics.delete(s.id); pics.set(s.id, q); if (q.empty) continue;
      ctx.save(); ctx.globalAlpha *= share(ed, s, F) * ed.layerAlpha('settlement', s); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(q.cv, s.x - F.rx, s.y - F.ry, F.rx * 2, F.ry * 2); ctx.restore();
    }
    want.sort((p, q) => q.d - p.d); if (want.length && !timer) timer = setTimeout(work, 30);
  };
  // one at a time, the one in the middle of the screen first, and never while the map is being dragged or is flying somewhere
  const work = () => {
    timer = 0; const a = app(), ed = a.worldEd; if (!on || a.mode !== 'world' || !want.length) return; if (a._pointerDown || a.anims.length || performance.now() - (a._zoomT || 0) < 250) { timer = setTimeout(work, 120); return; }
    if (want.length && !pics.has(want[want.length - 1].s.id) && performance.now() - (a._zoomT || 0) < 600) { timer = setTimeout(work, 120); return; } // laying out a plan takes a moment: not until the zooming is really over
    const j = want.pop(); if (j.w !== ed.world || !j.w.settlements.includes(j.s)) return;
    let q; try { q = make(j.w, j.s, j.px, j.key); } catch (e) { console.error(e); q = { empty: true, key: j.key, px: j.px, top: 0 }; }
    const had = pics.get(j.s.id); if (q.t && MA.Berths) MA.Berths.learn(j.w, j.s, q.t); /* boats go to the docks as they are in the picture */ pics.delete(j.s.id); pics.set(j.s.id, q); while (pics.size > KEEP) pics.delete(pics.keys().next().value);
    if (!had || had.key !== j.key) clearing(ed, j.s); a.requestRender();
  };

  // ---------------------------------------------------------------- the big trees and hills of the map make way for the buildings
  const clearing = (ed, s) => { const F = frame(ed.world, s), D = ed.renderer.detail; if (D) D.stale(s.x - F.rx - 2, s.y - F.ry - 2, s.x + F.rx + 2, s.y + F.ry + 2); };
  const R0 = MA.WorldRenderer.prototype, symbols = R0.renderSymbols, fineOk = R0.fineOk;
  R0.renderSymbols = function (x0, y0, x1, y1) {
    const ed = app() && app().worldEd; this.towns = null; if (on && this.fine && ed && ed.world === this.world) { const dpr = ed.view.dpr || 1; this.towns = this.world.settlements.filter((s) => (!s.hidden || app().dmMode) && pics.has(s.id) && !pics.get(s.id).empty).map((s) => ({ s, F: frame(this.world, s) })).filter(({ s, F }) => this.S / dpr / F.k > FROM * 0.95 && s.x + F.rx > x0 - 4 && s.x - F.rx < x1 + 4 && s.y + F.ry > y0 - 4 && s.y - F.ry < y1 + 4); }
    return symbols.call(this, x0, y0, x1, y1);
  };
  R0.fineOk = function (g) { if (this.towns) for (const { s, F } of this.towns) if (((g.x - s.x) / F.rx) ** 2 + ((g.y - s.y) / F.ry) ** 2 < 0.94) return false; return fineOk ? fineOk.call(this, g) : true; };

  // ---------------------------------------------------------------- where the badge and the name stand
  // A place on the coast has its badge on the shoreline itself, half on land and half on water, at every zoom. Close up any other
  // settlement has it just above its buildings. Only the drawing changes: the settlement stays where it is, and so do its roads
  // and sea routes. Its place (x and y) is changed while its badge is drawn or looked for, and put back at once.
  const coastal = (s) => s.type === 'port' || s.harbour === true || !!(MA.SETTLEMENTS[s.type] || {}).coastal;
  // points of the shore within rx, ry cells: with open water on one side and firm land on the other, not a puddle or a rock
  const shore = (w, x0, y0, rx, ry, step) => {
    const S = W.shoreOf(w), wet = (x, y) => x > 0 && y > 0 && x < w.W && y < w.H && S.wet(x, y), out = [];
    for (let y = y0 - ry; y <= y0 + ry; y += step) for (let x = x0 - rx; x <= x0 + rx; x += step) { if (x < 0.5 || y < 0.5 || x > w.W - 0.5 || y > w.H - 0.5 || wet(x, y)) continue;
      for (const [c, d] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { if (!wet(x + c * step, y + d * step)) continue; if (!wet(x + c * (step + 0.5), y + d * (step + 0.5)) || wet(x - c * 0.5, y - d * 0.5)) continue; let a = 0, b = step; for (let k = 0; k < 5; k++) { const m = (a + b) / 2; if (wet(x + c * m, y + d * m)) b = m; else a = m; } out.push([x + c * b, y + d * b]); } }
    return out;
  };
  const best = (L, f) => { let r = null, v = -Infinity; for (const p of L) { const q = f(p); if (q > v) { v = q; r = p; } } return r; };
  const spots = new WeakMap(), REACH = 2; // cells the badge may be from its settlement when seen from far
  const farSpot = (w, s) => {
    if (!coastal(s)) return null; let k = W.of(w).ver * 31 + s.x * 977 + s.y; const X = Math.floor(s.x), Y = Math.floor(s.y); for (let y = Y - 4; y <= Y + 4; y++) for (let x = X - 4; x <= X + 4; x++) { const c = y * w.W + x; k = (k * 33 + (w.elev[c] || 0) * 19 + (w.terrain[c] || 0)) % 1e12; }
    const had = spots.get(s); if (had && had.k === k) return had.at; const p = best(shore(w, s.x, s.y, REACH, REACH, 0.2), (q) => { const d = Math.hypot(q[0] - s.x, q[1] - s.y); return d > REACH ? -Infinity : -d; }), at = p && [p[0] - s.x, p[1] - s.y]; spots.set(s, { k, at }); return at;
  };
  // close up: the shore beside the middle of the town, rather where no building is hidden
  const nearSpot = (w, s, t) => {
    const F = TR.frame(w, s, t), B = t.objects.filter((o) => o.kind === 'building').map((o) => { const c = F.toCell(o.x, o.y); return [c[0], c[1], Math.hypot(o.w, o.h) / 2 / F.k]; }); if (!B.length) return null; const mx = B.reduce((a, b) => a + b[0], 0) / B.length, my = B.reduce((a, b) => a + b[1], 0) / B.length;
    const top = Math.min(...B.map((b) => b[1] - b[2])); if (!coastal(s) && !W.shoreOf(w).wet(s.x, top - 0.9)) return null;
    const p = best(shore(w, s.x, s.y, F.rx + 1, F.ry + 1, 0.25), (q) => { let room = 9; for (const b of B) room = Math.min(room, Math.hypot(b[0] - q[0], b[1] - q[1]) - b[2]); return Math.min(room, 0.8) * 1.5 - Math.hypot(q[0] - mx, q[1] - my); }); return p && [p[0] - s.x, p[1] - s.y];
  };
  // the user can put the badge anywhere inside the settlement's boundary (js/icon-move.js): s.iconAt = [cells right, cells down] of the
  // settlement. It goes along when the settlement moves, and is kept inside should the boundary become smaller
  const EDGE = 0.9; // the boundary that is drawn round a chosen settlement, see through-roads.js
  C.inside = (w, s, d) => { const F = frame(w, s), r = Math.hypot(d[0] / (F.rx * EDGE), d[1] / (F.ry * EDGE)); return r > 1 ? [d[0] / r, d[1] / r] : d; };
  C.edge = (w, s) => { const F = frame(w, s); return [F.rx * EDGE, F.ry * EDGE]; };
  const shift = C.shift = (ed, s) => {
    if (s.iconAt) return C.inside(ed.world, s, s.iconAt);
    if (ed.drag && ed.drag.kind === 'move' && ed.drag.obj === s && ed.moved) return null; const far = farSpot(ed.world, s) || [0, 0], q = on && can(s) && pics.get(s.id), F = q && !q.empty && frame(ed.world, s), a = F ? share(ed, s, F) : 0; let d = far;
    if (a) { const z = ed.view.cam.z, to = q.spot || [0, -(q.top / F.k + (ed.stlSize(s) * 0.55 + 34) / z)]; d = [far[0] + (to[0] - far[0]) * a, far[1] + (to[1] - far[1]) * a]; } return d[0] || d[1] ? d : null;
  };
  const moved = (ed, list, f) => { const up = []; for (const s of list) { const d = shift(ed, s); if (d) up.push([s, s.x, s.y, d]); } for (const [s, , , d] of up) { s.x += d[0]; s.y += d[1]; } try { return f(); } finally { for (const [s, x, y] of up) { s.x = x; s.y = y; } } };
  const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, (...b) => base.apply(this, b), ...a); }; };
  const all = (ed) => ed.world.settlements;
  wrap(WE, 'stlAt', function (base, ...a) { return moved(this, all(this), () => base(...a)); });
  wrap(WE, 'drawSettlement', function (base, ctx, s, ...a) { return moved(this, [s], () => base(ctx, s, ...a)); });
  wrap(WE, 'popup', function (base) { const s = this.sel && this.sel.type === 'settlement' && this.getSel(); return s ? moved(this, [s], () => base()) : base(); });
  const labels = MA.Carto.placeLabels; MA.Carto.placeLabels = (ed, z, dm) => moved(ed, all(ed), () => labels(ed, z, dm));
  wrap(WE, 'render', function (base, ctx, opts = {}) { if (!opts.export) return base(ctx, opts); const was = on; on = false; try { return base(ctx, opts); } finally { on = was; } }); // pictures and prints of the map show badges, not buildings
  wrap(WE, 'renderOverlay', function (base, ctx) { const s = this.hover && this.hover.type === 'settlement' && this.getSel(this.hover), d = s ? shift(this, s) : null; if (!d) return base(ctx); const hv = this.hover; this.hover = null; try { base(ctx); } finally { this.hover = hv; }
    if (this.sel && this.sel.id === s.id) return; const z = this.view.cam.z; ctx.save(); this.view.apply(ctx); ctx.beginPath(); ctx.arc(s.x + d[0], s.y + d[1], this.stlSize(s) / z * 0.66, 0, 7); ctx.fillStyle = 'rgba(255,248,225,0.28)'; ctx.fill(); ctx.lineWidth = 2.5 / z; ctx.strokeStyle = 'rgba(212,160,23,0.95)'; ctx.stroke(); ctx.restore(); });

  // ---------------------------------------------------------------- a click among the buildings picks the settlement, a double-click opens it. Dragging there still moves the map
  const under = (ed, x, y) => { if (!on || ed.tool !== 'select') return null; const L = all(ed).filter((s) => (!s.hidden || app().dmMode) && can(s) && ed.hitOk('settlement', s) && ed.layers.settlements && share(ed, s) > 0.5 && (() => { const F = frame(ed.world, s); return ((x - s.x) / F.rx) ** 2 + ((y - s.y) / F.ry) ** 2 < 0.8; })()); return L.sort((p, q) => Math.hypot(p.x - x, p.y - y) - Math.hypot(q.x - x, q.y - y))[0] || null; };
  const free = (ed, x, y) => !ed.hitTest(x, y);
  wrap(WE, 'pointerUp', function (base, e, x, y) { const s = !this.moved && this.drag && this.drag.kind === 'pan' && !(e && e.shiftKey) && under(this, x, y); const r = base(e, x, y); if (s && free(this, x, y)) this.select({ type: 'settlement', id: s.id }); return r; });
  wrap(WE, 'dblClick', function (base, e, x, y) { const s = under(this, x, y); if (s && free(this, x, y)) { app().enterTown(s); return undefined; } return base(e, x, y); });

  // ---------------------------------------------------------------- the setting
  document.addEventListener('DOMContentLoaded', () => {
    if (app() && app().setWorld) wrap(app(), 'setWorld', function (base, ...a) { const r = base(...a); if (this.worldEd) limit(this.worldEd); return r; });
    if (app() && app().worldEd) limit(app().worldEd);
    const Pal = MA.Palette; if (!Pal || !Pal.prefsSection) return; const base = Pal.prefsSection;
    Pal.prefsSection = function (...a) { const box = base.apply(this, a); try { const cb = h('input', { type: 'checkbox', id: 'pref-closeup', checked: on }); cb.addEventListener('change', () => { C.set(cb.checked); MA.dom.toast(cb.checked ? 'Zoom in on a settlement to see its buildings on the map.' : 'Settlements are shown as badges only.'); }); const at = box.querySelector('.form-h'); at.after(h('label', { class: 'fld chk' }, cb, h('span', {}, 'Show real settlements when zoomed in')), h('p', { class: 'hint' }, 'Zoom in close on the world map to see the buildings, streets and walls of a settlement from above. You can also zoom in further than usual.')); } catch (e) { console.error(e); } return box; };
  });
})(window.MA);
