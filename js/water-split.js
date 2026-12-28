/* D&D Map Builder - Split Water: cut one painted body of water in two (or more) along a line.
   Made for rivers painted as part of the sea: cut across the mouth, and the river can be selected, named and given a type of
   its own. Nothing is redrawn; only which body each cell belongs to changes.
   The same tool cuts water drawn in the plan of a settlement (js/water-split-town.js). There are three ways to cut (S.cutBy): a straight line, a line drawn freely, and a closed shape whose points can be moved
   before it is used; the water inside the shape becomes its own.
   - W.splitWith(world, { line: [points] } or { shape: [points] }): the cut. Returns { made: [new bodies], from: [the bodies that
     were cut], crossed, pick: the new body to select }. W.split(world, a, b) is the same for a straight line
   - body.apart = [ids]: waters it was cut from. Bodies of one type normally join when a brush touches both; these never do
     (W.apart, asked by W.adopt and the brushes), until the person joins them again (W.rejoin)
   - body.cuts = [[x, y], ...] lines it was cut along. Cells are whole squares, so near a cut W.exact(world, x, y, id, cell) says
     which side of the line a point is really on. W.shoreOf (plans, 3D, outlines), the painted map and clicks all ask it */
(function () {
  const MA = window.MA, W = MA.Water, U = MA.util, G = MA.geom, S = W.tool, UI = MA.ui; if (!W || !W.of || !W.adopt) return;
  const WE = MA.WorldEditor.prototype, TOOL = 'water:split'; const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, (...b) => base.apply(this, b), ...a); }; }; const toast = (t) => MA.dom.toast(t);
  const TINY = 2; // a scrap this small beside the cut goes with the water next to it

  // ---------------------------------------------------------------- the cut
  const crosses = (p, q, a, b) => { const s = (o, m, n) => (m[0] - o[0]) * (n[1] - o[1]) - (m[1] - o[1]) * (n[0] - o[0]); return (s(p, q, a) > 0) !== (s(p, q, b) > 0) && (s(a, b, p) > 0) !== (s(a, b, q) > 0); };
  const wetAt = (world, S, x, y) => x >= 0 && y >= 0 && x < world.W && y < world.H && S.wet0(x, y);
  // lead both ends on over the water they stop in, so a line that ends just short of the bank still reaches it
  const reach = (world, S, a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, most = Math.max(1.5, l * 0.3); const on = (p, k) => { let d = 0; while (d < most && wetAt(world, S, p[0] + ux * k * d, p[1] + uy * k * d)) d += 0.1; return d < most ? [p[0] + ux * k * (d + 0.75), p[1] + uy * k * (d + 0.75)] : p; }; return [on(a, -1), on(b, 1)]; }; // three quarters of a cell further: cells on the bank count as water too
  // what keeps two neighbouring cells apart: a line between their middles, or one inside the shape and one outside
  const boxOf = (P) => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of P) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); } return [x0, y0, x1, y1]; };
  const inShape = (world, P) => { const b = boxOf(P), w = world.W, x0 = Math.max(0, Math.floor(b[0])), y0 = Math.max(0, Math.floor(b[1])), set = new Set(); for (let y = y0; y <= Math.min(world.H - 1, b[3]); y++) for (let x = x0; x <= Math.min(w - 1, b[2]); x++) { const m = middle(world, y * w + x); if (G.pointInPoly(m[0], m[1], P)) set.add(y * w + x); } return set; };
  const lineWall = (world, P) => {
    const w = world.W, near = new Map(); for (let k = 1; k < P.length; k++) { const a = P[k - 1], b = P[k], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4)); for (let q = 0; q < n; q++) { const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], seg = [at(q / n), at((q + 1) / n)], c = boxOf(seg); for (let y = Math.max(0, Math.floor(c[1] - 1)); y <= Math.min(world.H - 1, c[3] + 1); y++) for (let x = Math.max(0, Math.floor(c[0] - 1)); x <= Math.min(w - 1, c[2] + 1); x++) { const i = y * w + x; if (!near.has(i)) near.set(i, []); near.get(i).push(seg); } } }
    return (i, j) => { const l = near.get(i); if (!l) return false; const m = middle(world, i), n = middle(world, j); return l.some((g) => crosses(m, n, g[0], g[1])); };
  };
  // the separate parts of a body, the one that keeps its name first. inside: the cells of a shape; their part is always a new water
  const partsOf = (world, id, wall, inside) => {
    const w = world.W, hh = world.H, M = world.water.mask, seen = new Uint8Array(M.length), out = [];
    for (let s = 0; s < M.length; s++) { if (M[s] !== id || seen[s]) continue; const cells = [s]; seen[s] = 1; for (let k = 0; k < cells.length; k++) { const i = cells[k], x = i % w, y = (i / w) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy, j = Y * w + X; if ((!dx && !dy) || X < 0 || Y < 0 || X >= w || Y >= hh || M[j] !== id || seen[j] || wall(i, j)) continue; seen[j] = 1; cells.push(j); } } out.push(cells); }
    out.sort((p, q) => q.length - p.length); let big;
    if (inside) { const isIn = (c) => inside.has(c[0]), first = out.find((c) => !isIn(c)), mine = out.find(isIn); if (!first || !mine) return [out.flat()]; big = [first, mine].concat(out.filter((c) => c !== first && c !== mine && c.length > TINY)); }
    else { big = out.filter((c, i) => i < 1 || c.length > TINY); if (big.length < 2 && out.length > 1) return out.length === 2 && out[1].length === TINY ? out : big; }
    const mine = new Map(); big.forEach((c, i) => c.forEach((k) => mine.set(k, i))); for (const c of out) if (!big.includes(c)) { const votes = new Array(big.length).fill(0); for (const i of c) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const v = mine.get(i + dy * w + dx); if (v != null) votes[v]++; } big[votes.indexOf(Math.max(...votes))].push(...c); }
    return big;
  };
  W.apart = (a, b) => !!a && !!b && ((a.apart || []).includes(b.id) || (b.apart || []).includes(a.id));
  const keepApart = (a, b) => { a.apart = [...new Set((a.apart || []).concat(b.id))]; b.apart = [...new Set((b.apart || []).concat(a.id))]; };
  // the middle of the water in a cell: water painted finer than a cell may lie to one side of it
  const MID = new WeakMap(); const middle = (world, i) => { const x = i % world.W, y = (i / world.W) | 0, b = W.fineBlock && W.fineBlock(world, i); if (!b || !b.wet || b.wet === b.f.length) return [x + 0.5, y + 0.5]; let m = MID.get(b); if (!m || m.wet !== b.wet) { const K = W.FINE_K; let sx = 0, sy = 0, n = 0; for (let q = 0; q < b.f.length; q++) if (b.f[q] <= 0) { sx += q % K; sy += (q / K) | 0; n++; } m = { wet: b.wet, x: (sx / n + 0.5) / K, y: (sy / n + 0.5) / K }; MID.set(b, m); } return [x + m.x, y + m.y]; };
  // the cut lines of a world by the bodies on either side of them, or null
  const CUTS = new WeakMap(); const cutsOf = (world) => {
    const wt = world.water, B = wt && wt.bodies; if (!B) return null; let n = 0, key = ''; for (const id in B) if (B[id].cuts || B[id].apart) { n += (B[id].cuts || []).length; key += id + ':' + (B[id].cuts || []).map((c) => c.length + ',' + c[0] + ',' + c.reduce((s, p) => s + p[0] * 1.7 + p[1], 0)).join('/') + ':' + (B[id].apart || []) + ';'; } if (!n) return null; const had = CUTS.get(wt); if (had && had.key === key) return had;
    const v = { key, by: new Map() }; for (const id in B) { const b = B[id], mates = new Set((b.apart || []).filter((i) => B[i])); if (!mates.size) continue; const near = new Map(), lines = new Set(); for (const o of [b, ...[...mates].map((i) => B[i])]) for (const c of o.cuts || []) lines.add(c); for (const c of lines) for (let k = 1; k < c.length; k++) { const a = c[k - 1], e = c[k], m = Math.max(1, Math.ceil(Math.hypot(e[0] - a[0], e[1] - a[1]) / 4)); for (let q = 0; q < m; q++) { const s = [[a[0] + (e[0] - a[0]) * q / m, a[1] + (e[1] - a[1]) * q / m], [a[0] + (e[0] - a[0]) * (q + 1) / m, a[1] + (e[1] - a[1]) * (q + 1) / m]], g = boxOf(s); for (let y = Math.floor(g[1] - 1.3); y <= g[3] + 1.3; y++) for (let x = Math.floor(g[0] - 1.3); x <= g[2] + 1.3; x++) { if (x < 0 || y < 0 || x >= world.W || y >= world.H) continue; const i = y * world.W + x; if (!near.has(i)) near.set(i, []); near.get(i).push(s); } } } if (near.size) v.by.set(+id, { mates, near }); } CUTS.set(wt, v); return v;
  };
  W.cutsOf = cutsOf; W.middleOf = middle; W.keepApart = keepApart; // for js/water-reshape.js
  W.exact = (world, x, y, id, cell, cuts) => {
    const v = cuts || cutsOf(world), c = v && v.by.get(id); if (!c) return id; const w = world.W, cx = U.clamp(Math.floor(x), 0, w - 1), cy = U.clamp(Math.floor(y), 0, world.H - 1), segs = c.near.get(cy * w + cx); if (!segs) return id; const p = [x, y], open = (i) => { const m = middle(world, i); return !segs.some((s) => crosses(p, m, s[0], s[1])); }; if (open(cell)) return id;
    const M = world.water.mask; let best = id, bd = 1e9; for (let j = Math.max(0, cy - 2); j <= Math.min(world.H - 1, cy + 2); j++) for (let i = Math.max(0, cx - 2); i <= Math.min(w - 1, cx + 2); i++) { const k = j * w + i, o = M[k]; if (!o || (o !== id && !c.mates.has(o))) continue; const d = Math.hypot(i + 0.5 - x, j + 0.5 - y); if (d < bd && open(k)) { bd = d; best = o; } } return best;
  };
  // the bodies a line runs over
  const under = (world, S, a, b) => { const ids = new Set(), n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 8) + 1; for (let k = 0; k <= n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, y = a[1] + (b[1] - a[1]) * k / n; if (wetAt(world, S, x, y)) { const o = world.water.bodies[S.body0(x, y)]; if (o) ids.add(o.id); } } return [...ids]; };
  // a freely drawn line goes on past both of its ends in the direction it had there
  const reachLine = (world, S, P) => { if (P.length < 3) return reach(world, S, P[0], P[P.length - 1]); const back = (i, d) => { let k = i, l = 0; while (P[k + d] && l < 1) { l += Math.hypot(P[k + d][0] - P[k][0], P[k + d][1] - P[k][1]); k += d; } return P[k]; }; const z = P.length - 1, a = reach(world, S, P[0], back(0, 1))[0], b = reach(world, S, back(z, -1), P[z])[1]; return [a].concat(P, [b]); };
  W.split = (world, a, b, dry) => W.splitWith(world, { line: [a, b] }, dry);
  W.splitWith = (world, cut, dry) => {
    const wt = W.of(world), S = W.shoreOf(world), res = { made: [], from: [], crossed: 0, locked: false, pick: null, cells: 0 }; let ids, wall, inside = null;
    if (cut.shape) { inside = inShape(world, cut.shape); ids = [...new Set([...inside].map((i) => wt.mask[i]))].filter((i) => i && wt.bodies[i]); res.cells = inside.size; wall = (i, j) => inside.has(i) !== inside.has(j); }
    else { const set = new Set(); for (let k = 1; k < cut.line.length; k++) for (const i of under(world, S, cut.line[k - 1], cut.line[k])) set.add(i); ids = [...set]; }
    res.crossed = ids.length; if (!ids.length) return res; const path = inside ? cut.shape.concat([cut.shape[0]]) : reachLine(world, S, cut.line); if (!inside) wall = lineWall(world, path); const line = path.map((p) => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]); let most = 0;
    for (const id of ids) { const body = wt.bodies[id]; if (body.lock) { res.locked = true; continue; } const parts = partsOf(world, id, wall, inside); if (parts.length < 2) continue; res.from.push(body); if (dry) continue; const all = [body];
      for (const cells of parts.slice(1)) { const made = W.newBody(world, body.type, JSON.parse(JSON.stringify(Object.assign({}, body, { name: '', lore: '', secrets: '', notes: '' })))); for (const i of cells) wt.mask[i] = made.id; made.cuts = (made.cuts || []).concat([line]); for (const o of all) keepApart(o, made); all.push(made); res.made.push(made); if (inside ? inside.has(cells[0]) && cells.length > most : !res.pick) { res.pick = made; most = cells.length; } }
      for (const o of all) for (const k of ['life', 'plants']) { /* each side lists what lives there */ if (!(o[k] || []).length) continue; const has = new Set(); let any = false; for (let i = 0; i < wt.mask.length; i++) if (wt.mask[i] === o.id && wt[k][i]) { any = true; const t = W.kindAt(k, wt[k][i]); if (t) has.add(t.key); } if (any) o[k] = o[k].filter((v) => has.has(v)); } }
    if (res.made.length) W.touch(world); return res;
  };
  // put a water back together with the ones it was cut from and still touches
  const beside = (world, b) => { const w = world.W, M = W.of(world).mask, ids = new Set(); for (let i = 0; i < M.length; i++) { if (M[i] !== b.id) continue; const x = i % w; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (x + dx < 0 || x + dx >= w) continue; const v = M[i + dy * w + dx]; if (v && v !== b.id) ids.add(v); } } return [...ids].map((i) => world.water.bodies[i]).filter((o) => o && W.apart(o, b)); };
  W.rejoin = (ed, b, o) => { const w = ed.world, wt = W.of(w); if (b.lock || o.lock) { toast('This water is locked. Unlock it first.'); return; } ed.checkpoint(); const q = W.area(w, b.id); for (let i = 0; i < wt.mask.length; i++) if (wt.mask[i] === b.id) wt.mask[i] = o.id; for (const k of ['life', 'plants']) o[k] = [...new Set((o[k] || []).concat(b[k] || []))]; const kept = (o.cuts || []).concat((b.cuts || []).filter((c) => (b.apart || []).some((i) => i !== o.id && wt.bodies[i]))); if (kept.length) o.cuts = kept; const others = (b.apart || []).filter((i) => i !== o.id && wt.bodies[i]); delete wt.bodies[b.id]; o.apart = (o.apart || []).filter((i) => i !== b.id); for (const i of others) keepApart(o, wt.bodies[i]); if (!o.apart.length) { delete o.apart; delete o.cuts; } W.touch(w); ed.renderer.markDirty(q.x0, q.y0, q.x1 + 1, q.y1 + 1); ed.app.changed(); ed.select({ type: 'water', id: o.id }); ed.app.requestRender(); toast('Joined up again. Ctrl+Z to undo.'); };

  // ---------------------------------------------------------------- the tool
  if (!S.cutBy) S.cutBy = 'line'; // line, free or shape
  WE.cutWater = function (cut) {
    const w = this.world, P = cut.shape || cut.line, bx = boxOf(P); if (Math.hypot(bx[2] - bx[0], bx[3] - bx[1]) < 0.02) return false; const t = W.splitWith(w, cut, true);
    if (!t.from.length) { toast(t.locked ? 'This water is locked. Unlock it before splitting it.' : cut.shape ? (!t.cells ? 'That shape is smaller than one map square. Make it a little bigger.' : !t.crossed ? 'There is no water inside that shape.' : 'All of this water is inside the shape, so there is nothing to split it from.') : !t.crossed ? 'Draw the line across water, from one bank to the other.' : 'That line does not divide the water: the two sides still meet somewhere. Draw it right across, from bank to bank, and over every channel that joins them.'); return false; }
    this.checkpoint(); const r = W.splitWith(w, cut); let box = null; const size = (o) => W.area(w, o.id); for (const o of r.made) { const q = size(o); box = box ? [Math.min(box[0], q.x0), Math.min(box[1], q.y0), Math.max(box[2], q.x1), Math.max(box[3], q.y1)] : [q.x0, q.y0, q.x1, q.y1]; } this.renderer.markDirty(box[0], box[1], box[2] + 1, box[3] + 1); this.app.changed(); this.app.setTool('select'); UI.setTab && UI.setTab('props'); this.trace = null; this.select({ type: 'water', id: r.pick.id }); this.app.requestRender();
    const river = W.TYPES[r.pick.type].name.toLowerCase(); toast(`Split into ${r.made.length + r.from.length}. ${cut.shape ? 'The water inside your shape' : 'The smaller side'} is selected and is still a ${river}. Change Type of water in the panel if it is something else.`); return true;
  };
  // ---------- drawing freely, and shapes: ed.trace = { shape, pts, down, done, sel, at }. A shape that is closed is done: its points
  // can be moved, added and taken away until it is used
  const px = (ed, p, sx, sy) => { const q = ed.view.w2s(p[0], p[1]); return Math.hypot(q[0] - sx, q[1] - sy); };
  const nodeAt = (ed, t, sx, sy) => { let b = -1, d = 11; t.pts.forEach((p, i) => { const q = px(ed, p, sx, sy); if (q < d) { d = q; b = i; } }); return b; };
  const mids = (t) => t.pts.map((p, i) => { const q = t.pts[(i + 1) % t.pts.length]; return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; });
  const midAt = (ed, t, sx, sy) => { let b = -1, d = 9; mids(t).forEach((p, i) => { const q = px(ed, p, sx, sy), r = t.pts[(i + 1) % t.pts.length], a = ed.view.w2s(...t.pts[i]), c = ed.view.w2s(...r); if (Math.hypot(a[0] - c[0], a[1] - c[1]) > 34 && q < d) { d = q; b = i; } }); return b; };
  const refresh = (ed) => { UI.refreshPanel(); ed.app.requestOverlay(); };
  const drop = (ed) => { ed.trace = null; refresh(ed); };
  const lose = (ed, i) => { const t = ed.trace; if (t.pts.length < 4) { toast('A shape needs at least three points.'); return; } t.pts.splice(i, 1); t.sel = -1; ed.app.requestOverlay(); };
  // the drawing is finished: a line cuts at once, a shape waits for its points to be put right
  const finish = (ed) => {
    const t = ed.trace, z = ed.view.cam.z; let P = t.pts.filter((p, i) => !i || Math.hypot(p[0] - t.pts[i - 1][0], p[1] - t.pts[i - 1][1]) * z > 3); if (!t.shape) { if (P.length < 2) return; ed.trace = null; ed.cutWater({ line: P }); refresh(ed); return; }
    if (P.length > 3 && Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]) * z < 12) P = P.slice(0, -1); if (t.free && P.length > 4) { let tol = 2.5 / z, Q = P; do { Q = G.simplify(P, tol); tol *= 1.35; } while (Q.length > 28); if (Q.length > 2) P = Q; }
    if (P.length < 3) { toast('A shape needs at least three points.'); return; } ed.trace = { shape: true, pts: P.map((p) => p.slice()), done: true, sel: -1 }; UI.setTab && UI.setTab('props'); refresh(ed); toast('Drag the points to adjust the shape, then press Enter or Split the water inside.');
  };
  const apply = (ed) => { const t = ed.trace; if (t && t.done) { ed.cutWater({ shape: t.pts }); refresh(ed); } };
  const traceDown = (ed, wx, wy, sx, sy) => {
    let t = ed.trace; if (t && t.done) { let i = nodeAt(ed, t, sx, sy); if (i < 0) { const m = midAt(ed, t, sx, sy); if (m >= 0) { t.pts.splice(m + 1, 0, [wx, wy]); i = m + 1; } } t.sel = i; if (i >= 0) t.grab = { i }; else if (G.pointInPoly(wx, wy, t.pts)) t.grab = { all: t.pts.map((p) => p.slice()), x: wx, y: wy }; ed.app.requestOverlay(); return; }
    if (!t) t = ed.trace = { shape: S.cutBy === 'shape', pts: [], done: false, sel: -1 }; if (t.shape && t.pts.length > 2 && px(ed, t.pts[0], sx, sy) < 12) { finish(ed); return; } t.pts.push([wx, wy]); t.at = null; t.down = { sx, sy, n: t.pts.length, last: [sx, sy] }; ed.app.requestOverlay();
  };
  const traceMove = (ed, wx, wy, sx, sy) => {
    const t = ed.trace; if (t.grab) { const g = t.grab; if (g.all) t.pts = g.all.map((p) => [p[0] + wx - g.x, p[1] + wy - g.y]); else t.pts[g.i] = [wx, wy]; ed.app.requestOverlay(); return true; }
    if (t.down) { if (Math.hypot(sx - t.down.last[0], sy - t.down.last[1]) > 3) { t.pts.push([wx, wy]); t.down.last = [sx, sy]; ed.app.requestOverlay(); } return true; }
    if (!t.done) { t.at = [wx, wy]; ed.app.requestOverlay(); return false; } const over = nodeAt(ed, t, sx, sy) >= 0 || midAt(ed, t, sx, sy) >= 0; if (MA.setCursor && (over || G.pointInPoly(wx, wy, t.pts))) { MA.setCursor(over ? 'grab' : 'move'); return true; } return false;
  };
  const traceUp = (ed, wx, wy, sx, sy) => { const t = ed.trace; if (t.grab) { t.grab = null; ed.app.requestOverlay(); return; } const d = t.down; t.down = null; if (t.pts.length > d.n && boxPx(ed, t.pts.slice(d.n - 1)) > 8) { t.free = true; finish(ed); return; } t.pts.length = d.n; ed.app.requestOverlay(); }; // a click adds one point, a drag draws the whole thing
  const boxPx = (ed, P) => { const b = boxOf(P); return Math.max(b[2] - b[0], b[3] - b[1]) * ed.view.cam.z; };
  const traceKey = (ed, e) => {
    const t = ed.trace; if (e.key === 'Escape') { drop(ed); return true; } if (e.key === 'Enter') { t.done ? apply(ed) : finish(ed); return true; }
    if (e.key === 'Delete' || e.key === 'Backspace') { if (!t.done) { t.pts.pop(); if (!t.pts.length) ed.trace = null; ed.app.requestOverlay(); } else if (t.sel >= 0) lose(ed, t.sel); return true; } return false;
  };
  const drawTrace = (ed, ctx) => {
    const t = ed.trace, P = t.pts.map((p) => ed.view.w2s(p[0], p[1])); if (!P.length) return; const soft = ed.kind === 'town' && W.cutCurve; const more = !t.done && !t.down && t.at ? P.concat([ed.view.w2s(t.at[0], t.at[1])]) : P, dpr = ed.view.dpr || 1; ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.lineJoin = ctx.lineCap = 'round'; const path = () => { ctx.beginPath(); (soft && more.length > 2 && !t.down ? W.cutCurve(more, t.shape) : more).forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); if (t.done) ctx.closePath(); };
    if (t.shape && more.length > 2) { path(); ctx.fillStyle = 'rgba(243,210,122,0.18)'; ctx.fill(); } for (const [col, wd, dash] of [['rgba(43,29,14,0.85)', 5, []], ['#f3d27a', 2.5, [9, 7]]]) { ctx.strokeStyle = col; ctx.lineWidth = wd; ctx.setLineDash(dash); path(); ctx.stroke(); } ctx.setLineDash([]); ctx.strokeStyle = 'rgba(43,29,14,0.9)'; ctx.lineWidth = 2;
    const dot = (p, r, col) => { ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill(); ctx.stroke(); }; if (t.done) mids(t).forEach((m, i) => { const a = P[i], b = P[(i + 1) % P.length]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 34) dot(ed.view.w2s(m[0], m[1]), 3.5, 'rgba(243,210,122,0.75)'); }); if (!t.down) P.forEach((p, i) => dot(p, i === t.sel ? 7.5 : 6, i === t.sel ? '#fff6d8' : '#f3d27a')); ctx.restore();
  };
  if (MA.Menu) wrap(MA.Menu, 'groundItems', function (base, ed, wx, wy) { const l = base(ed, wx, wy); const t = ed.tool === TOOL && ed.trace; if (!t || !t.done) return l; const s = ed.view.w2s(wx, wy), i = nodeAt(ed, t, s[0], s[1]); return (i >= 0 ? [{ label: 'Remove this point', icon: 'trash-can', action: () => lose(ed, i) }] : []).concat([{ label: 'Split the water inside', icon: 'scissors', action: () => apply(ed) }, { label: 'Clear the shape', action: () => drop(ed) }], l); });
  // a map that grows or shrinks moves everything on it
  wrap(WE, 'resize', function (base, nW, nH) { const w = this.world, dx = Math.floor((nW - w.W) / 2), dy = Math.floor((nH - w.H) / 2), r = base(nW, nH); for (const b of W.bodies(w)) if (b.cuts) b.cuts = b.cuts.map((c) => c.map((p) => [p[0] + dx, p[1] + dy])); return r; });
  // the same tool in the world map and in the plan of a settlement (which cuts with TE.cutWater, js/water-split-town.js)
  for (const P of [WE, MA.TownEditor.prototype]) {
    wrap(P, 'dblClick', function (base, e, wx, wy) { const t = this.tool === TOOL && this.trace; if (this.tool !== TOOL) return base(e, wx, wy); if (t && !t.done) finish(this); });
    wrap(P, 'toolSections', function (base) { const s = base(), w = s.find((q) => q.title === 'Water'); if (w && !w.items.some((q) => q.id === TOOL)) w.items = w.items.concat([{ id: TOOL, label: 'Split Water', icon: 'scissors', hint: 'Cuts water into parts, each with its own name and type. Use a straight line, draw freely, or draw a shape around the part you want. Pick which one in the panel on the right.' }]); return s; });
    if (P.isBrush) wrap(P, 'isBrush', function (base, t = this.tool) { return t === TOOL ? false : base(t); });
    wrap(P, 'setTool', function (base, t) { this.cut = null; this.trace = null; if (t === TOOL) this.sel = null; /* the panel shows the ways to cut */ return base(t); });
    wrap(P, 'pointerDown', function (base, e, wx, wy, sx, sy) {
      if (this.tool !== TOOL || e.button) return base(e, wx, wy, sx, sy); const c = this.cut; this.drag = null; this.downAt = [sx, sy]; this.moved = false; if (S.cutBy !== 'line') { traceDown(this, wx, wy, sx, sy); return; }
      if (c && c.wait) { c.b = [wx, wy]; c.wait = false; c.second = true; c.down = true; } else this.cut = { a: [wx, wy], b: [wx, wy], at: [sx, sy], down: true }; this.app.requestOverlay();
    });
    wrap(P, 'pointerMove', function (base, e, wx, wy, sx, sy) { const c = this.tool === TOOL && this.cut; if (this.tool === TOOL && this.trace && traceMove(this, wx, wy, sx, sy)) return; if (c && (c.down || c.wait)) { c.b = [wx, wy]; this.app.requestOverlay(); if (c.down) return; } return base(e, wx, wy, sx, sy); });
    wrap(P, 'pointerUp', function (base, e, wx, wy, sx, sy) {
      if (this.tool === TOOL && this.trace && (this.trace.down || this.trace.grab)) { traceUp(this, wx, wy, sx, sy); return; } const c = this.tool === TOOL && this.cut; if (!c || !c.down) return base(e, wx, wy, sx, sy); c.down = false; c.b = [wx, wy]; const px = Math.hypot(wx - c.a[0], wy - c.a[1]) * this.view.cam.z;
      if (!c.second && px < 6) { c.wait = true; this.app.requestOverlay(); return; } this.cut = null; this.cutWater({ line: [c.a, c.b] }); this.app.requestOverlay();
    });
    wrap(P, 'keyDown', function (base, e) { if (this.tool === TOOL && this.trace && traceKey(this, e)) return true; if (e.key === 'Escape' && this.cut) { this.cut = null; this.app.requestOverlay(); return true; } return base(e); });
    wrap(P, 'renderOverlay', function (base, ctx) {
      const r = base(ctx), c = this.tool === TOOL && this.cut; if (this.tool === TOOL && this.trace) drawTrace(this, ctx); if (!c) return r; const a = this.view.w2s(...c.a), b = this.view.w2s(...c.b), dpr = this.view.dpr || 1; ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.lineCap = 'round'; for (const [col, wd, dash] of [['rgba(43,29,14,0.85)', 5, []], ['#f3d27a', 2.5, [9, 7]]]) { ctx.strokeStyle = col; ctx.lineWidth = wd; ctx.setLineDash(dash); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); } ctx.setLineDash([]); for (const p of [a, b]) { ctx.beginPath(); ctx.arc(p[0], p[1], 5, 0, Math.PI * 2); ctx.fillStyle = '#f3d27a'; ctx.strokeStyle = 'rgba(43,29,14,0.9)'; ctx.lineWidth = 2; ctx.fill(); ctx.stroke(); } ctx.restore(); return r;
    });
  }
  wrap(MA.TownEditor.prototype, 'waterBrush', function (base) { return this.tool === TOOL ? false : base(); });

  // ---------------------------------------------------------------- the panel of a water that was split, and the right-click menu
  const HOW = { line: ['Straight line', 'Drag from bank to bank, or click once on each bank.'], free: ['Draw freely', 'Press and drag to draw a line of any shape from bank to bank. Or click to add points, then double-click or press Enter.'], shape: ['Shape', 'Press and drag around the part you want, or click to add points and finish on the first one. Then move the points until it fits.'] };
  const cutPanel = (ed) => {
    const t = ed.trace, el = MA.dom.h('div', { class: 'water-tool' }); const row = UI.buttons(Object.entries(HOW).map(([k, v]) => ({ label: v[0], title: v[1], action: () => { S.cutBy = k; ed.cut = null; drop(ed); } }))); row.querySelectorAll('button').forEach((b, i) => { const on = Object.keys(HOW)[i] === S.cutBy; b.classList.toggle('primary', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }); el.appendChild(row);
    if (t && t.done) { el.appendChild(MA.dom.h('p', { class: 'hint' }, 'Drag a point to move it, or a small dot between two points to add one. Click a point and press Delete to remove it. Drag inside the shape to move all of it.')); const go = UI.buttons([{ label: 'Split the water inside', icon: 'scissors', action: () => apply(ed) }, { label: 'Clear the shape', action: () => drop(ed) }]); go.querySelector('button').classList.add('primary'); el.appendChild(go); } else el.appendChild(MA.dom.h('p', { class: 'hint' }, HOW[S.cutBy][1])); return el;
  };
  wrap(UI, 'propsPanel', function (base, ed, ...a) {
    const el = base(ed, ...a); try { if (ed && (ed.kind === 'world' || ed.kind === 'town') && ed.tool === TOOL && !(ed.getSel && ed.getSel())) { const i = el.querySelector(':scope > .tool-info'), old = el.querySelector(':scope > .water-tool'); if (old) old.remove(); i ? i.after(cutPanel(ed)) : el.prepend(cutPanel(ed)); return el; } if (ed && ed.kind === 'town' && ed.sel && ed.sel.type !== 'obj' && !(ed.multiList && ed.multiList())) { const o = ed.getSel(), row = o && W.splitRow(ed, o, () => { ed.app.setTool(TOOL); ed.select(null); }); if (row) el.appendChild(UI.buttons(row)); return el; } if (!ed || ed.kind !== 'world' || !ed.sel || ed.sel.type !== 'water' || (ed.multiList && ed.multiList())) return el; const b = ed.getSel(); if (!b) return el; const row = [{ label: 'Split this water', icon: 'scissors', action: () => { ed.app.setTool(TOOL); ed.select(null); } }]; if ((b.apart || []).length) for (const o of beside(ed.world, b)) row.push({ label: 'Join it back to ' + (o.name || 'the ' + W.TYPES[o.type].name.toLowerCase()), action: () => W.rejoin(ed, b, o) }); el.appendChild(UI.buttons(row)); } catch (e) { console.error(e); } return el;
  });
})();
