/* D&D Map Builder - the Reroll tool on the world map and in towns: mark an area (or click a whole thing), choose what may change, roll
   Every roll starts again from the map as it was before the first one, so rolling many times never wears it down, and each roll is
   one step of undo. Parts marked "keep" are saved with the world (world.keepLand, town.keep).
   Also keeps world.handLand up to date: every change to the land that did not come from a roll was made by the user.
   Loads after reroll-town.js. */
'use strict';
(function (MA) {
  const U = MA.util, G = MA.geom, UI = MA.ui, RR = MA.Reroll, { h, toast } = MA.dom, WE = MA.WorldEditor && MA.WorldEditor.prototype, TE = MA.TownEditor && MA.TownEditor.prototype; if (!RR || !WE || !TE) return;
  const wrap = RR.wrap, TOOL = 'reroll', DICE = 'perspective-dice-six-faces-random';
  const HINT = { world: 'Drag round part of the map, or click a mountain range, a forest, an island or a coast. Then choose what may change.', town: 'Drag round part of the town, or click a street or a named district. Then choose what may change.' };
  const WHAT = { world: [['coast', 'Coastline'], ['relief', 'Mountains & hills'], ['land', 'Forests & land'], ['water', 'Rivers & lakes'], ['places', 'Settlements'], ['roads', 'Roads']], town: [['homes', 'Homes'], ['shops', 'Shops & landmarks'], ['streets', 'Side streets'], ['green', 'Trees & small things']] };
  const AMOUNT = [[0.3, 'A little'], [0.65, 'Quite a lot'], [1, 'Completely']];
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');

  // ---------------------------------------------------------------- cells painted by hand
  const track = (ed) => { // compares the land with how it was last seen: whatever changed in between was the user's doing
    const w = ed.world, N = w.W * w.H; let q = ed._hand; if (!q || q.w !== w || q.t.length !== N) { ed._hand = q = { w, t: w.terrain.slice(), e: w.elev.slice(), m: RR.unpack(w.handLand, N) }; return q; }
    let m = null; for (let i = 0; i < N; i++) if (q.t[i] !== w.terrain[i] || q.e[i] !== w.elev[i]) { if (!m) m = q.m.slice(); m[i] = 1; } if (m) { q.m = m; q.t = w.terrain.slice(); q.e = w.elev.slice(); w.handLand = RR.pack(m); } return q; };
  const seen = (ed) => { const q = ed._hand; q.t = ed.world.terrain.slice(); q.e = ed.world.elev.slice(); };
  const setHand = (ed, m) => { const w = ed.world; ed._hand = { w, t: w.terrain.slice(), e: w.elev.slice(), m }; if (RR.any(m)) w.handLand = RR.pack(m); else delete w.handLand; };
  const keepMask = (w) => { const N = w.W * w.H; let c = keepMask.c; if (!c || c.s !== w.keepLand || c.m.length !== N) c = keepMask.c = { s: w.keepLand, m: RR.unpack(w.keepLand, N) }; return c.m; };
  const put = (o, k, v) => { if (v) o[k] = v; else delete o[k]; };
  wrap(WE, 'setWorld', function (base, w) { RR.arrive(w); this._hand = null; this._rr = null; const r = base.call(this, w); track(this); return r; });
  wrap(WE, 'snap', function (base) { const m = track(this).m, s = base.call(this); s.hand = m; s.vec = s.vec.slice(0, -1) + ',"keepLand":' + JSON.stringify(this.world.keepLand || null) + '}'; return s; });
  wrap(WE, 'restore', function (base, s) { put(this.world, 'keepLand', JSON.parse(s.vec).keepLand); const r = base.call(this, s); if (s.hand) setHand(this, s.hand); return r; });
  wrap(WE, 'resize', function (base, nW, nH) {
    const w = this.world, m = track(this).m, k = keepMask(w), oW = w.W, oH = w.H, dx = Math.floor((nW - oW) / 2), dy = Math.floor((nH - oH) / 2); const move = (a) => { const o = new Uint8Array(nW * nH); for (let y = 0; y < oH; y++) for (let x = 0; x < oW; x++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < nW && Y < nH) o[Y * nW + X] = a[y * oW + x]; } return o; };
    const hand = move(m), keep = move(k); this._rr = null; const r = base.call(this, nW, nH); setHand(this, hand); put(w, 'keepLand', RR.any(keep) && RR.pack(keep)); return r; });
  wrap(MA.storage, 'serialize', function (base, w) { const ed = MA.app && MA.app.worldEd; if (ed && ed.world === w) try { track(ed); } catch (e) { console.error(e); } return base.call(this, w); });
  wrap(TE, 'open', function (base, ...a) { this._rr = null; return base.apply(this, a); });
  wrap(TE, 'snap', function (base) { return base.call(this).slice(0, -1) + ',"keep":' + JSON.stringify(this.town.keep || null) + '}'; });
  wrap(TE, 'restore', function (base, s) { put(this.town, 'keep', JSON.parse(s).keep); return base.call(this, s); });

  // ---------------------------------------------------------------- what is marked
  const stateOf = (ed) => ed._rr || (ed._rr = { mode: 'area', area: null, what: Object.fromEntries(WHAT[ed.kind].map(([k]) => [k, true])), change: 0.65, all: false, base: null, rolls: [], name: '', fresh: false }); // fresh: just rolled, so the tint is out of the way
  const isWorld = (ed) => ed.kind === 'world';
  const cellsIn = (w, pts) => { const m = new Uint8Array(w.W * w.H), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); for (let y = Math.max(0, Math.floor(Math.min(...ys))); y < Math.min(w.H, Math.max(...ys)); y++) for (let x = Math.max(0, Math.floor(Math.min(...xs))); x < Math.min(w.W, Math.max(...xs)); x++) if (G.pointInPoly(x + 0.5, y + 0.5, pts)) m[y * w.W + x] = 1; return m; };
  const union = (a, b) => { if (!a) return b; const o = a.slice(); for (let i = 0; i < o.length; i++) if (b[i]) o[i] = 1; return o; };
  const hasKeep = (ed) => (isWorld(ed) ? RR.any(keepMask(ed.world)) : !!(ed.town.keep || []).length);
  // part: cells on the world map, a shape in a town. more: add it to what is marked already
  const mark = (ed, part, more, what, name) => { const S = stateOf(ed);
    if (S.mode === 'keep') { ed.checkpoint(); if (isWorld(ed)) ed.world.keepLand = RR.pack(union(keepMask(ed.world), part)); else ed.town.keep = (ed.town.keep || []).concat([part]); ed.app.changed(); }
    else { S.fresh = false; S.area = isWorld(ed) ? (more ? union(S.area, part) : part) : (more && S.area ? S.area : []).concat([part]); S.name = more && S.area ? '' : name || ''; if (what && !more) for (const k of Object.keys(S.what)) S.what[k] = what.includes(k); }
    UI.refreshPanel(); ed.app.requestOverlay(); };

  // ---------------------------------------------------------------- rolling
  const start = (ed) => { const S = stateOf(ed), cur = ed.snap(), alike = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]), same = (s) => (typeof s === 'string' ? s === cur : s.vec === cur.vec && alike(s.terrain, cur.terrain) && alike(s.elev, cur.elev)); ed.checkpoint(); if (S.base && S.rolls.some(same)) { ed.restore(S.base); return; } S.base = cur; S.rolls = []; };
  const land = (ed) => ({ held: (type, o) => type !== 'label' && MA.Lock.chosen(ed, type, o), hand: track(ed).m, keep: keepMask(ed.world) });
  const optsOf = (S) => Object.assign({ change: S.change, all: S.all }, S.what);
  RR.roll = (ed, everything) => {
    const S = stateOf(ed); if (!Object.values(S.what).some(Boolean)) { toast('Tick at least one thing to reroll.'); return null; } let area = S.area;
    if (everything) { if (isWorld(ed)) { area = new Uint8Array(ed.world.W * ed.world.H).fill(1); } else area = RR.wholeTown(ed.town); }
    if (!area || !area.length) { toast(isWorld(ed) ? 'Drag round part of the map first.' : 'Drag round part of the town first.'); return null; }
    const seed = (Math.random() * 1e9) | 0; let res = null; start(ed);
    try {
      if (isWorld(ed)) { const w = ed.world; res = RR.world(w, area, optsOf(S), seed, land(ed)); ed.rasterChanged(); seen(ed); MA.Water.of(w); if (res && res.box) { const b = res.box; if ((b[2] - b[0]) * (b[3] - b[1]) > w.W * w.H * 0.6) ed.renderer.renderAll(); else ed.renderer.markDirty(b[0], b[1], b[2], b[3], 12); } if (ed.sel && !ed.getSel()) ed.sel = null; }
      else { res = RR.town(ed, area, optsOf(S), seed); if (ed.sel && !ed.getSel()) ed.sel = null; }
    } catch (e) { console.error(e); ed.restore(S.base); toast('That roll went wrong, so nothing was changed. Try again, or mark a different area.', 'error'); return null; }
    ed.app.changed(); const after = ed.snap(); S.rolls.push(after); S.fresh = true; if (S.rolls.length > 60) S.rolls.shift(); ed.app.updateUndoButtons(); UI.refreshPanel(); ed.app.requestRender();
    toast(!res || !res.changed ? 'Nothing in there could change. Everything in it is yours, locked or marked to keep.' : told(ed, res)); return res;
  };
  const told = (ed, q) => { const L = []; if (isWorld(ed)) { if (q.box) L.push('new land'); if (q.places) L.push(plural(q.places, 'settlement')); if (q.roads) L.push(plural(q.roads, 'road')); if (q.rivers) L.push(plural(q.rivers, 'river')); } else { if (q.homes) L.push(plural(q.homes, 'home')); if (q.others) L.push(plural(q.others, 'other building')); if (q.streets) L.push(plural(q.streets, 'side street')); }
    return 'Rerolled' + (L.length ? ': ' + (L.length > 1 ? L.slice(0, -1).join(', ') + ' and ' + L[L.length - 1] : L[0]) : '') + '. Roll again for another, or Ctrl+Z to go back.'; };
  RR.back = (ed) => { const S = stateOf(ed); if (!S.base) return; ed.checkpoint(); ed.restore(S.base); S.rolls = []; S.base = null; S.fresh = false; UI.refreshPanel(); ed.app.requestRender(); };
  // opens the tool with something marked already
  RR.start = (ed, part, what, name) => { const S = stateOf(ed); S.mode = 'area'; ed.sel = null; ed.app.setTool(TOOL); UI.setTab('props'); mark(ed, part, false, what, name); };

  // ---------------------------------------------------------------- the tool on the map
  for (const [P, kind] of [[WE, 'world'], [TE, 'town']]) {
    wrap(P, 'toolSections', function (base) { const s = base.call(this), t = s.find((q) => q.title === 'Tools'); if (t && !t.items.some((i) => i.id === TOOL)) t.items = t.items.concat([{ id: TOOL, label: 'Reroll', icon: DICE, hint: HINT[kind] }]); return s; });
    wrap(P, 'setTool', function (base, t) { if (t === TOOL) this.sel = null; this._loop = null; return base.call(this, t); });
    wrap(P, 'pointerDown', function (base, e, wx, wy, sx, sy) { if (this.tool !== TOOL || e.button) return base.call(this, e, wx, wy, sx, sy); this.downAt = [sx, sy]; this.moved = false; this._loop = { pts: [[wx, wy]], more: e.shiftKey }; });
    wrap(P, 'pointerMove', function (base, e, wx, wy, sx, sy) { if (this.tool !== TOOL) return base.call(this, e, wx, wy, sx, sy); this.cursor = [wx, wy]; const L = this._loop; if (!L) { this.hover = null; return; } if (Math.hypot(sx - this.downAt[0], sy - this.downAt[1]) > 5) this.moved = true; const p = L.pts[L.pts.length - 1]; if (Math.hypot(wx - p[0], wy - p[1]) > 4 / this.view.cam.z) L.pts.push([wx, wy]); this.app.requestOverlay(); });
    wrap(P, 'pointerUp', function (base, e, wx, wy) {
      if (this.tool !== TOOL || !this._loop) return base.call(this, e, wx, wy); const L = this._loop; this._loop = null; const world = kind === 'world';
      if (this.moved) { const pts = G.simplify(L.pts, 1.5 / this.view.cam.z); const part = world ? cellsIn(this.world, pts) : pts; const big = pts.length > 2 && (world ? part.reduce((a, v) => a + v, 0) > 12 : MA.TownOutline.area(pts) > 900); if (!big) { toast('That is too small to reroll. Draw a bigger loop.'); this.app.requestOverlay(); return; } mark(this, part, L.more); return; }
      const [x, y] = L.pts[0], q = world ? RR.pick(this.world, x, y) : RR.pickTown(this, x, y); if (!q) { toast(world ? 'Click on the map, or drag round part of it.' : 'Click a street or a named district, or drag round part of the town.'); return; } if (world && !q.cells) { toast('Only open sea here. Click nearer the coast, or drag a loop that takes in some land.'); return; }
      mark(this, world ? q.cells : q.points, L.more, q.what, q.name); });
    wrap(P, 'keyDown', function (base, e) { if (this.tool === TOOL) { const S = stateOf(this); if (e.key === 'Escape') { if (this._loop) this._loop = null; else if (S.area) { S.area = null; S.name = ''; UI.refreshPanel(); } else this.app.setTool('select'); this.app.requestOverlay(); return true; } if (e.key === 'Enter') { RR.roll(this); return true; } } return base.call(this, e); });
    wrap(P, 'renderOverlay', function (base, ctx) { const r = base.call(this, ctx); if (this.tool === TOOL) try { draw(this, ctx); } catch (e) { console.error(e); } return r; });
  }

  const RED = [168, 44, 24], GREEN = [40, 120, 60]; const pics = { area: {}, keep: {} };
  // marked cells as a picture, one pixel a cell; the edge is drawn as lines between cells so that it stays thin at any zoom
  const picture = (slot, m, w, h, c) => { const q = pics[slot]; if (q.m === m) return q; const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x = cv.getContext('2d'), d = x.createImageData(w, h), p = new Path2D(); let n = 0; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = j * w + i; if (!m[k]) continue; n++; d.data.set([c[0], c[1], c[2], 60], k * 4); if (!i || !m[k - 1]) { p.moveTo(i, j); p.lineTo(i, j + 1); } if (i === w - 1 || !m[k + 1]) { p.moveTo(i + 1, j); p.lineTo(i + 1, j + 1); } if (!j || !m[k - w]) { p.moveTo(i, j); p.lineTo(i + 1, j); } if (j === h - 1 || !m[k + w]) { p.moveTo(i, j + 1); p.lineTo(i + 1, j + 1); } } x.putImageData(d, 0, 0); return (pics[slot] = { m, cv, p, n }); };
  function draw(ed, ctx) {
    const S = stateOf(ed), z = ed.view.cam.z; ed.view.apply(ctx); ctx.save(); ctx.lineJoin = 'round'; const line = (c, a) => { ctx.strokeStyle = `rgba(${c},${a})`; ctx.lineWidth = 2 / z; };
    if (isWorld(ed)) { const w = ed.world; for (const [slot, m, c] of [['area', S.area, RED], ['keep', keepMask(w), GREEN]]) { if (!m || (slot === 'keep' && !w.keepLand)) continue; const q = picture(slot, m, w.W, w.H, c), clear = slot === 'area' && S.fresh; ctx.imageSmoothingEnabled = false; if (!clear) ctx.drawImage(q.cv, 0, 0); line(c, clear ? 0.45 : 0.9); ctx.stroke(q.p); } }
    else for (const [list, c] of [[S.area || [], RED], [ed.town.keep || [], GREEN]]) for (const pts of list) { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); const clear = c === RED && S.fresh; ctx.fillStyle = `rgba(${c},0.16)`; if (!clear) ctx.fill(); line(c, clear ? 0.5 : 0.9); ctx.setLineDash([8 / z, 5 / z]); ctx.stroke(); }
    const L = ed._loop; if (L && L.pts.length > 1) { ctx.beginPath(); L.pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); const c = S.mode === 'keep' ? GREEN : RED; ctx.fillStyle = `rgba(${c},0.12)`; ctx.fill(); line(c, 1); ctx.setLineDash([6 / z, 4 / z]); ctx.stroke(); } ctx.restore();
  }

  // ---------------------------------------------------------------- the panel
  if (!document.getElementById('rr-style')) document.head.appendChild(h('style', { id: 'rr-style' }, `.rr-seg{display:flex;gap:4px;margin:4px 0 8px}.rr-seg button{flex:1}.rr-seg .on{background:#8a6a24;color:#fff8e6}.rr-seg .on.green{background:#2f6b3f}.rr-grid{display:grid;grid-template-columns:1fr 1fr;gap:2px 10px}.rr-note{margin:8px 0;padding:8px 10px;border-left:3px solid #8a6a24;background:rgba(138,106,36,.1);font-size:13.5px;line-height:1.4}`));
  const seg = (list, on, pick, cls) => h('div', { class: 'rr-seg' }, list.map(([v, t]) => h('button', { type: 'button', class: 'btn' + (v === on ? ' on' + (cls && cls(v) ? ' green' : '') : ''), 'aria-pressed': String(v === on), onclick: () => pick(v) }, t)));
  // how much in there belongs to the user: { things, painted }
  const yours = (ed) => { const S = stateOf(ed); if (!S.area) return { things: 0, painted: 0 }; const o = Object.assign(optsOf(S), { all: false }); if (isWorld(ed)) { const q = land(ed), p = RR.plan(ed.world, S.area, o, q.held, q.hand, q.keep); return { things: new Set(p.mine).size, painted: p.painted }; } return { things: new Set(RR.townPlan(ed, S.area, o).mine).size, painted: 0 }; };
  RR.panel = (ed) => {
    const S = stateOf(ed), app = ed.app, world = isWorld(ed), el = h('div', { class: 'rr-panel' }), redo = () => { UI.refreshPanel(); app.requestOverlay(); }; const cur = S.base && ed.snap(), rolled = !!cur && S.rolls.some((s) => ed.history.same(s, cur));
    el.appendChild(seg([['area', 'Reroll'], ['keep', 'Keep']], S.mode, (v) => { S.mode = v; redo(); }, (v) => v === 'keep'));
    if (S.mode === 'keep') { el.append(h('p', { class: 'hint' }, `Mark the parts you like, in green. ${world ? 'Land, places and roads in them' : 'Buildings, streets and trees in them'} never change when you reroll. They are saved with the ${world ? 'world' : 'town'}.`)); }
    else {
      el.append(h('p', { class: 'hint' }, S.area ? (S.name ? 'Marked: ' + S.name + '. ' : '') + 'Hold Shift to add another part, or drag again to start over.' : 'Nothing is marked yet.'));
      el.append(h('div', { class: 'form-h' }, 'What may change'), h('div', { class: 'rr-grid' }, WHAT[ed.kind].map(([k, label]) => h('label', { class: 'fld chk' }, h('input', { type: 'checkbox', checked: S.what[k], onchange: (e) => { S.what[k] = e.target.checked; if (!world && k === 'streets' && S.what.streets) S.what.homes = true; if (!world && k === 'homes' && !S.what.homes) S.what.streets = false; redo(); } }), h('span', {}, label)))));
      if (world) el.append(h('div', { class: 'form-h' }, 'How different'), seg(AMOUNT, S.change, (v) => { S.change = v; redo(); }));
      const y = yours(ed), old = world ? !ed.world.gen : !ed.town.gen; if (y.things || y.painted || S.all) { const bits = []; if (y.things) bits.push(plural(y.things, 'thing') + ' you made or changed'); if (y.painted) bits.push('land you painted');
        el.append(h('div', { class: 'rr-note' }, h('div', {}, S.all ? 'Things you made or changed in here will be replaced too. Anything locked or marked to keep still stays' + (world ? ', and so do settlements with a town plan.' : ', and so do buildings with an interior or notes.') : `Staying as ${y.things + (y.painted ? 1 : 0) === 1 ? 'it is' : 'they are'}: ${bits.join(' and ')}.` + (old && y.things ? ` This ${world ? 'world' : 'town'} is from before rerolling was added, so the app can't tell its own work from yours and counts it all as yours.` : '')), h('label', { class: 'fld chk' }, h('input', { type: 'checkbox', checked: S.all, onchange: (e) => { S.all = e.target.checked; redo(); } }), h('span', {}, 'Replace those too')))); }
      el.appendChild(UI.buttons([{ label: rolled ? 'Roll again' : 'Reroll this area', primary: true, icon: DICE, action: () => RR.roll(ed) }, rolled ? { label: 'Put it back', title: 'Back to how it was before the first roll', action: () => RR.back(ed) } : null]));
      if (!S.area) el.querySelector('.btn.primary').disabled = true;
      el.appendChild(h('p', { class: 'hint' }, world ? 'Everything outside the marked part stays, except roads that led to a settlement in it.' : 'Walls, gates, squares, docks, water and main streets always stay.'));
    }
    if (hasKeep(ed)) el.appendChild(UI.buttons([S.mode === 'area' ? null : { label: 'Reroll everything else', icon: DICE, primary: true, action: () => { RR.roll(ed, true); } }, { label: 'Clear the kept parts', action: () => { ed.checkpoint(); if (world) delete ed.world.keepLand; else delete ed.town.keep; app.changed(); redo(); } }]));
    return el;
  };
  wrap(UI, 'propsPanel', function (base, ed, ...a) {
    const el = base.call(this, ed, ...a); if (!ed || (ed.kind !== 'world' && ed.kind !== 'town')) return el;
    try {
      if (ed.tool === TOOL) { const info = el.querySelector('.tool-info'); if (info) { while (info.nextSibling) info.nextSibling.remove(); info.after(RR.panel(ed)); } }
      else if (ed.kind === 'town' && !(ed.multiList && ed.multiList())) { const o = ed.getSel(), t = ed.sel && ed.sel.type; const q = o && t === 'line' && MA.TownOutline.isStreet(o) ? { label: 'Reroll the houses along it', part: () => RR.alongStreet(o), what: ['homes', 'shops', 'green'], name: o.name || 'this street' } : o && t === 'poly' && o.kind === 'district' ? { label: 'Reroll this district', part: () => o.points.map((p) => p.slice()), what: ['streets', 'homes', 'shops', 'green'], name: o.name || 'this district' } : null; if (q) el.appendChild(UI.buttons([{ label: q.label, icon: DICE, action: () => RR.start(ed, q.part(), q.what, q.name) }])); }
    } catch (e) { console.error(e); } return el;
  });
  // right-click: reroll what is under the cursor
  if (MA.Menu && MA.Menu.groundItems) wrap(MA.Menu, 'groundItems', function (base, ed, wx, wy) { const items = base.call(this, ed, wx, wy); if (ed.kind !== 'world' && ed.kind !== 'town') return items; const q = ed.kind === 'world' ? RR.pick(ed.world, wx, wy) : RR.pickTown(ed, wx, wy); if (q && (q.cells || q.points)) items.push({ label: 'Reroll this ' + (ed.kind === 'world' ? q.name : /^this /.test(q.name) ? q.name.slice(5) : 'part of town'), icon: DICE, action: () => RR.start(ed, q.cells || q.points, q.what, q.name) }); return items; });
})(window.MA);
