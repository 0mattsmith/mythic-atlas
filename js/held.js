/* D&D Map Builder - everything stays where it is until you say otherwise (user, 2026-12-29)
   - The map starts out locked: see HELD in js/locks.js. This file adds the plain "Locked in place / Unlock" row on top of the panel,
     "Unlock the map" and "Lock the map", and asks before something locked is deleted.
   - What was just made stays free until something else is selected, so that it can be put in place.
   - Brushes go round lakes and ponds that are locked.
   - settlement.fit = its size on the map (the scale of MA.ThroughRoads.frame), written down the first time it is seen. Before this
     it was worked out from the nearest neighbour every time, so placing or moving one settlement resized the ones beside it, and
     every road tied to them was planned again. "Fit it to the room it has" works it out anew, only when asked. */
'use strict';
(function (MA) {
  const TR = MA.ThroughRoads, UI = MA.ui, { h } = MA.dom, WE = MA.WorldEditor.prototype, TE = MA.TownEditor.prototype, L = MA.Lock; if (!TR || !L) return;
  const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, (...b) => base.apply(this, b), ...a); }; };
  const H = MA.Held = {}, covers = (ed) => !!ed && !!L.HELD[ed.kind];

  // ---------------------------------------------------------------- the size of settlements
  const frameOf = (w, s) => TR.frame(w, s, s.townId && w.towns ? w.towns[s.townId] : null).scale;
  H.pin = (w) => { if (!w || !w.settlements) return 0; const list = w.settlements.filter((s) => !(s.fit > 0)), v = list.map((s) => frameOf(w, s)); list.forEach((s, i) => { if (v[i] > 0) s.fit = v[i]; }); return list.length; }; // exact, never rounded: plans remember it
  // what its size would be if it were worked out today
  H.room = (w, s) => { const had = s.fit; delete s.fit; try { return frameOf(w, s); } finally { if (had !== undefined) s.fit = had; } };
  wrap(WE, 'setWorld', function (base, w) { try { H.pin(w); } catch (e) { console.error(e); } this._known = null; return base(w); });

  // ---------------------------------------------------------------- what was just made can still be moved
  for (const P of [WE, TE]) {
    wrap(P, 'checkpoint', function (base, ...a) { this._known = new Set(this.lockables().map(([, o]) => o.id)); this._knownAt = performance.now(); return base(...a); });
    wrap(P, 'select', function (base, s, ...a) { const K = this._known; if (s && K && !K.has(s.id)) { if (performance.now() - this._knownAt < 1500) this.markFresh([s.id]); K.add(s.id); } return base(s, ...a); });
  }
  wrap(TE, 'open', function (base, ...a) { this._known = null; return base(...a); });

  // ---------------------------------------------------------------- brushes go round locked lakes and ponds
  // The sea is the edge of the land and changes with it, so it is not covered. Water that was painted just now stays open to more strokes
  // for as long as a water tool is in hand. Water of the same kind can always be added to a lake
  const W = MA.Water, waterTool = (t) => /^water:/.test(t || '');
  const closed = (ed, free) => W.bodies(ed.world).filter((b) => b.type !== 'sea' && !b.lock && !(ed._drawn && ed._drawn.has(b.id)) && !(free && free(b)) && ed.posLocked('water', b));
  const sayWater = (ed) => { const t = Date.now(); if (t - (ed._saidWater || 0) < 6000) return; ed._saidWater = t; MA.dom.toast('This water is locked, so it stayed as it was. Click it with the Select tool and choose Unlock to change it.'); };
  const around = (ed, box, free, f) => { // box: the cells that may be touched
    const w = ed.world, B = closed(ed, free); if (!B.length) return f(); const ids = new Set(B.map((b) => b.id)), M = W.of(w).mask, keep = []; const [x0, y0, x1, y1] = [Math.max(0, Math.floor(box[0])), Math.max(0, Math.floor(box[1])), Math.min(w.W - 1, Math.ceil(box[2])), Math.min(w.H - 1, Math.ceil(box[3]))];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * w.W + x; if (ids.has(M[i])) keep.push(i, w.terrain[i], w.elev[i], M[i]); } if (!keep.length) return f();
    for (const b of B) b.lock = 'pos'; let r; try { r = f(); } finally { for (const b of B) delete b.lock; } let hit = false; const N = w.water.mask; for (const b of B) w.water.bodies[b.id] = b; /* it may have been counted out while its cells were dry */ for (let k = 0; k < keep.length; k += 4) { const i = keep[k]; if (w.terrain[i] !== keep[k + 1] || w.elev[i] !== keep[k + 2] || N[i] !== keep[k + 3]) { w.terrain[i] = keep[k + 1]; w.elev[i] = keep[k + 2]; N[i] = keep[k + 3]; hit = true; } }
    if (hit) { W.markStale(w); ed.rasterChanged(); ed.renderer.markDirty(x0, y0, x1 + 1, y1 + 1, 10); } sayWater(ed); return r; };
  if (W && W.bodies) {
    wrap(WE, 'dab', function (base, wx, wy, mode) {
      if (mode === 'water:life' || mode === 'water:plants') return base(wx, wy, mode); const R = (mode === 'coast:archipelago' ? 2.4 : 1) * this.brush + 2, draw = mode === 'water:draw', w = this.world, T0 = W.tool || {}; const had = draw || mode === 'terrain:lake' ? new Set(W.bodies(w).map((b) => b.id)) : null;
      if (mode === 'water:drain') { const ids = new Set(closed(this).map((b) => b.id)), M = W.of(w).mask; let shut = false, open = false; for (let y = Math.max(0, Math.floor(wy - R)); y <= Math.min(w.H - 1, wy + R); y++) for (let x = Math.max(0, Math.floor(wx - R)); x <= Math.min(w.W - 1, wx + R); x++) { if (Math.hypot(x + 0.5 - wx, y + 0.5 - wy) > this.brush + 0.8) continue; const id = M[y * w.W + x]; if (id) ids.has(id) ? (shut = true) : (open = true); } if (shut && !open) { sayWater(this); return; } }
      const r = around(this, [wx - R, wy - R, wx + R, wy + R], draw ? (b) => b.type === T0.type && !!b.frozen === !!T0.frozen : null, () => base(wx, wy, mode)); if (had) for (const b of W.bodies(w)) if (!had.has(b.id)) (this._drawn || (this._drawn = new Set())).add(b.id); return r; });
    wrap(WE, 'carve', function (base, a, b, raise) { const R = this.brush * 1.3 + 2; return around(this, [Math.min(a[0], b[0]) - R, Math.min(a[1], b[1]) - R, Math.max(a[0], b[0]) + R, Math.max(a[1], b[1]) + R], null, () => base(a, b, raise)); });
    wrap(TE, 'waterStroke', function (base, d) { // a town's water is a list of shapes. Draining goes round the locked ones
      const P = this.town.polys, had = new Set(P.map((p) => p.id)), B = this.tool === 'water:drain' ? P.filter((p) => p.kind === 'water' && !p.lock && !(this._drawn && this._drawn.has(p.id)) && this.posLocked('poly', p)) : []; const under = B.some((p) => d.pts.some((q) => MA.geom.pointInPoly(q[0], q[1], p.points)));
      for (const p of B) p.lock = 'pos'; let r; try { r = base(d); } finally { for (const p of B) delete p.lock; } if (under) sayWater(this); for (const p of this.town.polys) if (!had.has(p.id)) (this._drawn || (this._drawn = new Set())).add(p.id); return r; });
  }
  for (const P of [WE, TE]) wrap(P, 'setTool', function (base, t, ...a) { if (!waterTool(t)) this._drawn = null; return base(t, ...a); });

  // ---------------------------------------------------------------- deleting something locked: only after a yes
  const nameOf = (o, type) => o.name || o.text || (type === 'line' ? { river: 'this river', road: 'this road', trail: 'this trail', border: 'this border' }[o.kind] || 'this' : 'this');
  // the ones that are locked only because everything starts out so. What somebody locked on purpose has to be unlocked first
  const askable = (ed, list) => list.filter((m) => ed.lockOf(m.type, m.o) && !L.chosen(ed, m.type, m.o));
  const freed = (ed, ids, f) => { ed._letGo = new Set(ids); try { return f(); } finally { ed._letGo = null; } };
  const guard = (P) => {
    wrap(P, 'deleteSel', function (base, quiet, ...a) {
      if (this._letGo || quiet || (this.multiList && this.multiList())) return base(quiet, ...a); const sel = this.sel, o = sel && this.getSel(); if (!o || !askable(this, [{ type: sel.type, o }]).length) return base(quiet, ...a);
      MA.dom.confirm('Delete ' + nameOf(o, sel.type) + '?', 'It is locked, so that it cannot be removed by accident. Delete it anyway?', 'Delete it').then((yes) => { if (!yes || !this.getSel(sel)) return; this.sel = sel; freed(this, [o.id], () => this.deleteSel()); }); });
    if (P.deleteMulti) wrap(P, 'deleteMulti', function (base, ...a) {
      const ml = this._letGo ? null : this.multiList(), ask = ml && askable(this, ml); if (!ask || !ask.length) return base(...a); const multi = this.multi, sel = this.sel;
      MA.dom.confirm('Delete ' + ml.length + ' things?', (ask.length === ml.length ? 'They are' : ask.length + ' of them ' + (ask.length > 1 ? 'are' : 'is')) + ' locked, so that nothing is removed by accident. Delete them anyway?', 'Delete them').then((yes) => { if (!yes) return; this.multi = multi; this.sel = sel; freed(this, ask.map((m) => m.id), () => this.deleteMulti()); }); return true; });
  };

  // ---------------------------------------------------------------- the whole map at once
  const changed = (ed) => { ed._fresh = null; ed.app.changed(); UI.refreshPanel(); ed.app.requestRender(); };
  H.isOpen = (ed) => L.HELD[ed.kind].every((k) => !ed.groupLock(k));
  H.unlockAll = (ed) => { ed.checkpoint(); for (const k of L.HELD[ed.kind]) if (ed.groupLock(k) === 'pos') ed.setGroupLock(k, null); changed(ed); MA.dom.toast('Everything here can be moved now. Lock the map again in the Layers tab or with a right-click.'); };
  H.lockAll = (ed) => { ed.checkpoint(); const s = ed.layerState().layerLocks; for (const k of L.HELD[ed.kind]) if (!s[k]) delete s[k]; const set = new Set(L.HELD[ed.kind]); for (const [type, o] of ed.lockables()) if (o.unlocked && set.has(ed.groupKey(type, o))) delete o.unlocked; changed(ed); MA.dom.toast('The map is locked. Nothing moves until you unlock it.'); };
  H.anyFree = (ed) => { const s = ed.layerState().layerLocks, set = new Set(L.HELD[ed.kind]); return L.HELD[ed.kind].some((k) => s[k] === '') || ed.lockables().some(([type, o]) => o.unlocked && set.has(ed.groupKey(type, o))); };
  const allButtons = (ed) => UI.buttons([H.isOpen(ed) ? null : { label: 'Unlock the map', icon: 'padlock-open', title: 'Everything here can be moved, reshaped and deleted', action: () => H.unlockAll(ed) }, H.anyFree(ed) ? { label: 'Lock the map', icon: 'padlock', title: 'Nothing here can be moved until you unlock it', action: () => H.lockAll(ed) } : null].filter(Boolean));

  // ---------------------------------------------------------------- panels and menus
  const row = (text, ...btns) => h('div', { class: 'held-row', role: 'status' }, h('span', { class: 'held-ico', html: MA.icon.svg('padlock') }), h('span', { class: 'held-t' }, text), ...btns);
  const btn = (label, action) => h('button', { type: 'button', class: 'btn mini', onclick: action }, label);
  const panel = (ed, el) => {
    const ml = covers(ed) && ed.multiList && ed.multiList(); if (!covers(ed) || !(ed.sel || ml) || !el || !el.querySelector) return; const at = el.querySelector('.p-head'), put = (x) => { const top = () => (at ? at.after(x) : el.prepend(x)); top(); queueMicrotask(top); };
    if (ml) { const held = ml.filter((m) => ed.lockOf(m.type, m.o)); if (held.length) put(row(held.length === ml.length ? 'These are locked in place.' : `${held.length} of these are locked in place.`, btn('Unlock them', () => { ed.checkpoint(); for (const m of held) L.write(m.type, m.o, null); changed(ed); }))); return; }
    const o = ed.getSel(); if (!o) return; const type = ed.sel.type; if (ed.kind === 'town' && MA.Water && MA.Water.fromMap && MA.Water.fromMap(ed.town, o)) return;
    if (ed.lockOf(type, o)) put(row('Locked in place.', btn('Unlock', () => L.unlock(ed, type, o)))); 
    else if (L.HELD[ed.kind].includes(ed.groupKey(type, o)) && !ed.isFresh(o) && o.unlocked) put(row('Unlocked: it can be moved.', btn('Lock', () => { ed.checkpoint(); delete o.unlocked; changed(ed); })));
    if (type === 'settlement' && ed.kind === 'world' && o.fit > 0) { const now = H.room(ed.world, o); if (Math.abs(now - o.fit) > 0.03) { const box = el.querySelector('.tr-box') || el; box.appendChild(h('div', { class: 'held-fit' }, h('p', { class: 'hint' }, `Its size on the map stays as it is, whatever is placed near it. It could be ${now > o.fit ? 'larger' : 'smaller'} to suit the room it has now.`), UI.buttons([{ label: 'Fit it to the room it has', action: () => { ed.checkpoint(); o.fit = now; changed(ed); } }]))); } }
  };
  document.addEventListener('DOMContentLoaded', () => {
    guard(WE); guard(TE); // last, so that everything that tidies up after a deletion runs once there is a yes
    if (MA.app) { if (MA.app.world) H.pin(MA.app.world); wrap(MA.app, 'changed', function (base, ...a) { try { H.pin(this.world); } catch (e) { console.error(e); } return base(...a); }); }
    wrap(UI, 'propsPanel', function (base, ed, ...a) { const el = base(ed, ...a); try { panel(ed, el); } catch (e) { console.error(e); } return el; });
    wrap(UI, 'layersPanel', function (base, ed, ...a) { const el = base(ed, ...a); try { if (covers(ed)) { const at = el.querySelector('.p-head'), box = h('div', { class: 'held-all' }, h('p', { class: 'hint' }, H.isOpen(ed) ? 'The map is unlocked: everything on it can be moved.' : 'Everything on the map is locked in place, so nothing moves by accident. Unlock one thing by clicking it, one group with its padlock below, or the whole map.'), allButtons(ed)); at ? at.after(box) : el.prepend(box); } } catch (e) { console.error(e); } return el; });
    if (MA.Menu) wrap(MA.Menu, 'groundItems', function (base, ed, wx, wy) { const items = base(ed, wx, wy); try { if (covers(ed)) { items.push('sep'); if (!H.isOpen(ed)) items.push({ label: 'Unlock the map', icon: 'padlock-open', tip: 'Everything here can be moved, reshaped and deleted', action: () => H.unlockAll(ed) }); if (H.anyFree(ed)) items.push({ label: 'Lock the map', icon: 'padlock', tip: 'Nothing here can be moved until you unlock it', action: () => H.lockAll(ed) }); } } catch (e) { console.error(e); } return items; });
  });
})(window.MA);
