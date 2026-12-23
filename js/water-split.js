/* D&D Map Builder - Split Water: cut one painted body of water in two (or more) along a line.
   Made for rivers painted as part of the sea: cut across the mouth, and the river can be selected, named and given a type of
   its own. Nothing is redrawn; only which body each cell belongs to changes.
   - W.split(world, a, b): cut along the line a -> b. Returns { made: [new bodies], from: [the bodies that were cut], crossed }
   - body.apart = [ids]: waters it was cut from. Bodies of one type normally join when a brush touches both; these never do
     (W.apart, asked by W.adopt and the brushes), until the person joins them again (W.rejoin) */
(function () {
  const MA = window.MA, W = MA.Water, U = MA.util, UI = MA.ui; if (!W || !W.of || !W.adopt) return;
  const WE = MA.WorldEditor.prototype, TOOL = 'water:split'; const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, (...b) => base.apply(this, b), ...a); }; }; const toast = (t) => MA.dom.toast(t);
  const TINY = 2; // a scrap this small beside the cut goes with the water next to it

  // ---------------------------------------------------------------- the cut
  const crosses = (p, q, a, b) => { const s = (o, m, n) => (m[0] - o[0]) * (n[1] - o[1]) - (m[1] - o[1]) * (n[0] - o[0]); return (s(p, q, a) > 0) !== (s(p, q, b) > 0) && (s(a, b, p) > 0) !== (s(a, b, q) > 0); };
  const wetAt = (world, S, x, y) => x >= 0 && y >= 0 && x < world.W && y < world.H && S.wet0(x, y);
  // lead both ends on over the water they stop in, so a line that ends just short of the bank still reaches it
  const reach = (world, S, a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, most = Math.max(1.5, l * 0.3); const on = (p, k) => { let d = 0; while (d < most && wetAt(world, S, p[0] + ux * k * d, p[1] + uy * k * d)) d += 0.1; return d < most ? [p[0] + ux * k * (d + 0.75), p[1] + uy * k * (d + 0.75)] : p; }; return [on(a, -1), on(b, 1)]; }; // three quarters of a cell further: cells on the bank count as water too
  const partsOf = (world, id, a, b) => {
    const w = world.W, hh = world.H, M = world.water.mask, seen = new Map(), out = []; const x0 = Math.min(a[0], b[0]) - 2, x1 = Math.max(a[0], b[0]) + 2, y0 = Math.min(a[1], b[1]) - 2, y1 = Math.max(a[1], b[1]) + 2;
    for (let s = 0; s < M.length; s++) { if (M[s] !== id || seen.has(s)) continue; const n = out.length, cells = [s]; seen.set(s, n); for (let k = 0; k < cells.length; k++) { const i = cells[k], x = i % w, y = (i / w) | 0, by = x >= x0 && x <= x1 && y >= y0 && y <= y1; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy, j = Y * w + X; if ((!dx && !dy) || X < 0 || Y < 0 || X >= w || Y >= hh || M[j] !== id || seen.has(j)) continue; if (by && crosses([x + 0.5, y + 0.5], [X + 0.5, Y + 0.5], a, b)) continue; seen.set(j, n); cells.push(j); } } out.push(cells); }
    out.sort((p, q) => q.length - p.length); const big = out.filter((c, i) => i < 1 || c.length > TINY); if (big.length < 2 && out.length > 1) return out.length === 2 && out[1].length === TINY ? out : big;
    const mine = new Map(); big.forEach((c, i) => c.forEach((k) => mine.set(k, i))); for (const c of out) if (!big.includes(c)) { const votes = new Array(big.length).fill(0); for (const i of c) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const v = mine.get(i + dy * w + dx); if (v != null) votes[v]++; } big[votes.indexOf(Math.max(...votes))].push(...c); }
    return big;
  };
  W.apart = (a, b) => !!a && !!b && ((a.apart || []).includes(b.id) || (b.apart || []).includes(a.id));
  const keepApart = (a, b) => { a.apart = [...new Set((a.apart || []).concat(b.id))]; b.apart = [...new Set((b.apart || []).concat(a.id))]; };
  // the bodies a line runs over
  const under = (world, S, a, b) => { const ids = new Set(), n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 8) + 1; for (let k = 0; k <= n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, y = a[1] + (b[1] - a[1]) * k / n; if (wetAt(world, S, x, y)) { const o = world.water.bodies[S.body0(x, y)]; if (o) ids.add(o.id); } } return [...ids]; };
  W.split = (world, a, b, dry) => {
    const wt = W.of(world), S = W.shoreOf(world), ids = under(world, S, a, b), res = { made: [], from: [], crossed: ids.length, locked: false }; if (!ids.length) return res; const [p, q] = reach(world, S, a, b);
    for (const id of ids) { const body = wt.bodies[id]; if (body.lock) { res.locked = true; continue; } const parts = partsOf(world, id, p, q); if (parts.length < 2) continue; res.from.push(body); if (dry) continue; const all = [body];
      for (const cells of parts.slice(1)) { const made = W.newBody(world, body.type, JSON.parse(JSON.stringify(Object.assign({}, body, { name: '', lore: '', secrets: '', notes: '' })))); for (const i of cells) wt.mask[i] = made.id; for (const o of all) keepApart(o, made); all.push(made); res.made.push(made); }
      for (const o of all) for (const k of ['life', 'plants']) { /* each side lists what lives there */ if (!(o[k] || []).length) continue; const has = new Set(); let any = false; for (let i = 0; i < wt.mask.length; i++) if (wt.mask[i] === o.id && wt[k][i]) { any = true; const t = W.kindAt(k, wt[k][i]); if (t) has.add(t.key); } if (any) o[k] = o[k].filter((v) => has.has(v)); } }
    if (res.made.length) W.touch(world); return res;
  };
  // put a water back together with the ones it was cut from and still touches
  const beside = (world, b) => { const w = world.W, M = W.of(world).mask, ids = new Set(); for (let i = 0; i < M.length; i++) { if (M[i] !== b.id) continue; const x = i % w; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (x + dx < 0 || x + dx >= w) continue; const v = M[i + dy * w + dx]; if (v && v !== b.id) ids.add(v); } } return [...ids].map((i) => world.water.bodies[i]).filter((o) => o && W.apart(o, b)); };
  W.rejoin = (ed, b, o) => { const w = ed.world, wt = W.of(w); if (b.lock || o.lock) { toast('This water is locked. Unlock it first.'); return; } ed.checkpoint(); const q = W.area(w, b.id); for (let i = 0; i < wt.mask.length; i++) if (wt.mask[i] === b.id) wt.mask[i] = o.id; for (const k of ['life', 'plants']) o[k] = [...new Set((o[k] || []).concat(b[k] || []))]; const others = (b.apart || []).filter((i) => i !== o.id && wt.bodies[i]); delete wt.bodies[b.id]; o.apart = (o.apart || []).filter((i) => i !== b.id); for (const i of others) keepApart(o, wt.bodies[i]); if (!o.apart.length) delete o.apart; W.touch(w); ed.renderer.markDirty(q.x0, q.y0, q.x1 + 1, q.y1 + 1); ed.app.changed(); ed.select({ type: 'water', id: o.id }); ed.app.requestRender(); toast('Joined up again. Ctrl+Z to undo.'); };

  // ---------------------------------------------------------------- the tool
  WE.cutWater = function (a, b) {
    const w = this.world; if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.02) return false; const t = W.split(w, a, b, true);
    if (!t.from.length) { toast(!t.crossed ? 'Draw the line across water, from one bank to the other.' : t.locked ? 'This water is locked. Unlock it before splitting it.' : 'That line does not divide the water: the two sides still meet somewhere. Draw it right across, from bank to bank, and over every channel that joins them.'); return false; }
    this.checkpoint(); const r = W.split(w, a, b); let box = null; const size = (o) => W.area(w, o.id); for (const o of r.made) { const q = size(o); box = box ? [Math.min(box[0], q.x0), Math.min(box[1], q.y0), Math.max(box[2], q.x1), Math.max(box[3], q.y1)] : [q.x0, q.y0, q.x1, q.y1]; } this.renderer.markDirty(box[0], box[1], box[2] + 1, box[3] + 1); this.app.changed(); this.app.setTool('select'); UI.setTab && UI.setTab('props'); this.select({ type: 'water', id: r.made[0].id }); this.app.requestRender();
    const river = W.TYPES[r.made[0].type].name.toLowerCase(); toast(`Split into ${r.made.length + 1}. The smaller side is selected and is still a ${river}. Change Type of water in the panel if it is something else.`); return true;
  };
  wrap(WE, 'toolSections', function (base) { const s = base(), w = s.find((q) => q.title === 'Water'); if (w && !w.items.some((q) => q.id === TOOL)) w.items = w.items.concat([{ id: TOOL, label: 'Split Water', icon: 'scissors', hint: 'Drag a line across water, from bank to bank, or click once on each bank. Each side becomes its own water, with its own name and type. Use it to cut a river away from the sea.' }]); return s; });
  wrap(WE, 'isBrush', function (base, t = this.tool) { return t === TOOL ? false : base(t); });
  wrap(WE, 'setTool', function (base, t) { this.cut = null; return base(t); });
  wrap(WE, 'pointerDown', function (base, e, wx, wy, sx, sy) {
    if (this.tool !== TOOL || e.button) return base(e, wx, wy, sx, sy); const c = this.cut; this.drag = null; this.downAt = [sx, sy]; this.moved = false;
    if (c && c.wait) { c.b = [wx, wy]; c.wait = false; c.second = true; c.down = true; } else this.cut = { a: [wx, wy], b: [wx, wy], at: [sx, sy], down: true }; this.app.requestOverlay();
  });
  wrap(WE, 'pointerMove', function (base, e, wx, wy, sx, sy) { const c = this.tool === TOOL && this.cut; if (c && (c.down || c.wait)) { c.b = [wx, wy]; this.app.requestOverlay(); if (c.down) return; } return base(e, wx, wy, sx, sy); });
  wrap(WE, 'pointerUp', function (base, e, wx, wy, sx, sy) {
    const c = this.tool === TOOL && this.cut; if (!c || !c.down) return base(e, wx, wy, sx, sy); c.down = false; c.b = [wx, wy]; const px = Math.hypot(wx - c.a[0], wy - c.a[1]) * this.view.cam.z;
    if (!c.second && px < 6) { c.wait = true; this.app.requestOverlay(); return; } this.cut = null; this.cutWater(c.a, c.b); this.app.requestOverlay();
  });
  wrap(WE, 'keyDown', function (base, e) { if (e.key === 'Escape' && this.cut) { this.cut = null; this.app.requestOverlay(); return true; } return base(e); });
  wrap(WE, 'renderOverlay', function (base, ctx) {
    const r = base(ctx), c = this.tool === TOOL && this.cut; if (!c) return r; const a = this.view.w2s(...c.a), b = this.view.w2s(...c.b); ctx.save(); ctx.lineCap = 'round'; for (const [col, wd, dash] of [['rgba(43,29,14,0.85)', 5, []], ['#f3d27a', 2.5, [9, 7]]]) { ctx.strokeStyle = col; ctx.lineWidth = wd; ctx.setLineDash(dash); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); } ctx.setLineDash([]); for (const p of [a, b]) { ctx.beginPath(); ctx.arc(p[0], p[1], 5, 0, Math.PI * 2); ctx.fillStyle = '#f3d27a'; ctx.strokeStyle = 'rgba(43,29,14,0.9)'; ctx.lineWidth = 2; ctx.fill(); ctx.stroke(); } ctx.restore(); return r;
  });

  // ---------------------------------------------------------------- the panel of a water that was split, and the right-click menu
  wrap(UI, 'propsPanel', function (base, ed, ...a) {
    const el = base(ed, ...a); try { if (!ed || ed.kind !== 'world' || !ed.sel || ed.sel.type !== 'water' || (ed.multiList && ed.multiList())) return el; const b = ed.getSel(); if (!b) return el; const row = [{ label: 'Split this water', icon: 'scissors', action: () => { ed.app.setTool(TOOL); ed.select(null); } }]; if ((b.apart || []).length) for (const o of beside(ed.world, b)) row.push({ label: 'Join it back to ' + (o.name || 'the ' + W.TYPES[o.type].name.toLowerCase()), action: () => W.rejoin(ed, b, o) }); el.appendChild(UI.buttons(row)); } catch (e) { console.error(e); } return el;
  });
})();
