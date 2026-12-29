/* D&D Map Builder - the shape of one painted body of water.
   - W.outline(world, body): its real edge as a Path2D, for the selection outline
   - W.toRiver(ed, body): turns a painted river into a river with points, on the same course, with the same width, name and
     settings. Side arms become rivers of their own that join it */
(function () {
  const MA = window.MA, W = MA.Water, U = MA.util, G = MA.geom, UI = MA.ui; if (!W || !W.shoreOf) return;
  const DIR = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [-1, 1, 1.414], [1, -1, 1.414], [-1, -1, 1.414]];

  // a yes/no picture of the body, st cells per sample. Squares well inside or well away from it are not looked at point by point
  // calm: the edge as it is stored, without what Rough edges adds to it
  const sample = W.shapeOf = (world, b, most, calm) => {
    const q = W.area(world, b.id); if (!q.n) return null; const S = W.shoreOf(world); if (calm) S.frays = null; const M = W.of(world).mask, w = world.W, hh = world.H; const x0 = Math.max(0, q.x0 - 2), y0 = Math.max(0, q.y0 - 2), cw = Math.min(w, q.x1 + 3) - x0, ch = Math.min(hh, q.y1 + 3) - y0; let k = 12; while (k > 1 && Math.min(cw * ch, q.n * 3) * k * k > most) k--;
    const gw = cw * k + 2, gh = ch * k + 2, on = new Uint8Array(gw * gh); // one empty sample all round
    for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) { const X = x0 + cx, Y = y0 + cy; let mine = 0, n = 0, fine = false; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const a = X + i, c = Y + j; if (a < 0 || c < 0 || a >= w || c >= hh) { mine++; n++; continue; } n++; if (M[c * w + a] === b.id) mine++; if (!fine && W.fineBlock && W.fineBlock(world, c * w + a)) fine = true; } if (!mine) continue; const full = mine === n && !fine;
      for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { let v = full; if (!v) { const x = X + (i + 0.5) / k, y = Y + (j + 0.5) / k; v = S.wet0(x, y) && S.body0(x, y) === b.id; } if (v) on[(cy * k + j + 1) * gw + cx * k + i + 1] = 1; } } if (calm) W.shoreOf(world); // puts the rough edges back
    return { on, gw, gh, k, at: (i) => [x0 + (i % gw - 0.5) / k, y0 + (((i / gw) | 0) - 0.5) / k], x0, y0 };
  };
  W.outline = (world, b) => { const s = sample(world, b, 260000); if (!s) return null; const path = new Path2D(); for (const r of W.trace(s.on, s.gw, s.gh)) { if (Math.abs(r.area) < 3) continue; W.ringPoints(r, 1, 0.6).forEach((p, i) => { const x = s.x0 + (p[0] - 1) / s.k, y = s.y0 + (p[1] - 1) / s.k; i ? path.lineTo(x, y) : path.moveTo(x, y); }); path.closePath(); } return path; };

  // ---------------------------------------------------------------- a painted river as a line with points
  // cheapest way over the water from some samples to all others: { d, from }
  const spread = (s, seeds, cost) => {
    const N = s.on.length, d = new Float64Array(N).fill(1e9), from = new Int32Array(N).fill(-1), H = [], K = []; const push = (i, v) => { let c = H.length; H.push(i); K.push(v); while (c) { const p = (c - 1) >> 1; if (K[p] <= v) break; H[c] = H[p]; K[c] = K[p]; c = p; } H[c] = i; K[c] = v; };
    const pop = () => { const top = H[0], v = K[0], i = H.pop(), k = K.pop(), n = H.length; if (n) { let c = 0; for (;;) { let q = 2 * c + 1; if (q >= n) break; if (q + 1 < n && K[q + 1] < K[q]) q++; if (K[q] >= k) break; H[c] = H[q]; K[c] = K[q]; c = q; } H[c] = i; K[c] = k; } return [top, v]; };
    for (const i of seeds) { d[i] = 0; push(i, 0); } while (H.length) { const [i, v] = pop(); if (v > d[i]) continue; for (const [dx, dy, l] of DIR) { const q = i + dx + dy * s.gw; if (!s.on[q]) continue; const n = v + l * (cost ? cost[q] : 1); if (n < d[q]) { d[q] = n; from[q] = i; push(q, n); } } } return { d, from };
  };
  const trail = (from, i) => { const out = [i]; while (from[i] >= 0) out.push(i = from[i]); return out; };
  const farthest = (d) => { let b = -1, m = -1; for (let i = 0; i < d.length; i++) if (d[i] < 1e8 && d[i] > m) { m = d[i]; b = i; } return b; };
  // how far each sample is from the edge, in samples
  const inner = (s) => { const { on, gw } = s, D = new Float32Array(on.length); for (let i = gw + 1; i < on.length; i++) if (on[i]) D[i] = Math.min(D[i - 1] + 1, D[i - gw] + 1, D[i - gw - 1] + 1.414, D[i - gw + 1] + 1.414); for (let i = on.length - gw - 2; i >= 0; i--) if (on[i]) D[i] = Math.min(D[i], D[i + 1] + 1, D[i + gw] + 1, D[i + gw + 1] + 1.414, D[i + gw - 1] + 1.414); return D; };

  // the middle lines of a painted body: the longest first, then side arms. Each: { pts, w: [width at every point] } in cells
  W.courses = (world, b) => {
    const s = sample(world, b, 900000); if (!s) return []; const D = inner(s), cost = new Float32Array(D.length); let big = 0; for (const v of D) big = Math.max(big, v); for (let i = 0; i < D.length; i++) if (s.on[i]) cost[i] = 1 + 14 * Math.pow(1 - Math.min(1, D[i] / big), 2) + 3 / Math.max(0.5, D[i]);
    const out = [], left = s.on.slice(); const cover = (P) => { for (const i of P) { const r = Math.ceil(D[i] * 1.5 + 1.5), x = i % s.gw, y = (i / s.gw) | 0; for (let j = Math.max(0, y - r); j <= Math.min(s.gh - 1, y + r); j++) for (let a = Math.max(0, x - r); a <= Math.min(s.gw - 1, x + r); a++) if ((a - x) * (a - x) + (j - y) * (j - y) <= r * r) left[j * s.gw + a] = 0; } };
    const add = (P) => { out.push({ pts: P.map(s.at), w: P.map((i) => Math.max(0.5, D[i] - 0.5) * 2 / s.k) }); cover(P); };
    for (let guard = 0; guard < 12; guard++) { // each separate piece of water
      const a0 = left.indexOf(1); if (a0 < 0) break; const all = spread(s, [a0]).d; const a = farthest(all); const one = spread(s, [a]); const e = farthest(one.d); const P = trail(spread(s, [a], cost).from, e); const len = one.d[e] / s.k; const line = new Set(P); if (len < 0.3) { for (let i = 0; i < all.length; i++) if (all[i] < 1e8) left[i] = 0; continue; } add(P);
      for (let arm = 0; arm < 10; arm++) { const m = spread(s, [...line], cost), plain = spread(s, [...line]).d; let tip = -1, far = 0; for (let i = 0; i < left.length; i++) if (left[i] && plain[i] < 1e8 && plain[i] > far) { far = plain[i]; tip = i; } if (tip < 0) break; const Q = trail(m.from, tip), root = Q[Q.length - 1]; if (far < Math.max(D[root] * 2.2, s.k * 0.4)) break; for (const i of Q) line.add(i); add(Q); }
      for (let i = 0; i < all.length; i++) if (all[i] < 1e8) left[i] = 0; }
    return out;
  };
  const measured = (c) => { let L = 0; for (let i = 1; i < c.pts.length; i++) L += Math.hypot(c.pts[i][0] - c.pts[i - 1][0], c.pts[i][1] - c.pts[i - 1][1]); const m = c.w.slice().sort((a, b) => a - b)[c.w.length >> 1]; return { L, m }; };
  // is this water long and narrow enough to be a river?
  let SEEN = null; W.riverish = (world, b) => { const key = b.id + ':' + b.type + ':' + W.of(world).ver; if (SEEN && SEEN.w === world && SEEN.key === key) return SEEN.v; let v = false; const q = W.area(world, b.id); if (b.type !== 'sea' && q.n && q.n < 6000) { if (b.type === 'river' || b.type === 'stream') v = true; else { const box = Math.max(q.x1 - q.x0, q.y1 - q.y0) + 1; if (box >= 3 && q.n < box * box * 0.6) { const c = W.courses(world, b)[0]; if (c) { const m = measured(c); v = m.L > m.m * 5; } } } } SEEN = { w: world, key, v }; return v; };

  const ease = (a, r) => a.map((_, i) => { let s = 0, c = 0; for (let k = Math.max(0, i - r); k <= Math.min(a.length - 1, i + r); k++) { s += a[k]; c++; } return s / c; });
  W.toRiver = (ed, b) => {
    const w = ed.world; if (W.held(ed, b)) { MA.dom.toast('This water is locked. Unlock it first.'); return null; } const cs = W.courses(w, b).filter((c) => c.pts.length > 3); if (!cs.length) { MA.dom.toast('This water is too small to turn into a river with points.'); return null; }
    ed.checkpoint(); const S = W.shoreOf(w), q = W.area(w, b.id), made = [], full = MA.WORLD_LINES.river.width;
    const other = (p) => { for (let r = 0; r < 1.2; r += 0.15) for (let k = 0; k < 12; k++) { const x = p[0] + Math.cos(k * 0.5236) * r, y = p[1] + Math.sin(k * 0.5236) * r; if (S.wet0(x, y) && S.body0(x, y) !== b.id) return true; } return !!W.riverAt(w, p[0], p[1], 1); }; const high = (p) => w.elev[U.clamp(p[1] | 0, 0, w.H - 1) * w.W + U.clamp(p[0] | 0, 0, w.W - 1)];
    cs.forEach((c, n) => {
      const { m } = measured(c), r = Math.max(2, Math.round(c.pts.length / 60)); const k = Math.max(1, Math.round(m * 3)); let X = ease(c.pts.map((p) => p[0]), k + 1), Y = ease(c.pts.map((p) => p[1]), k + 1), wd = ease(c.w, r); X[0] = c.pts[0][0]; Y[0] = c.pts[0][1]; const z = X.length - 1; X[z] = c.pts[z][0]; Y[z] = c.pts[z][1]; let P = X.map((x, i) => [x, Y[i]]);
      // it runs from its source to the water it meets, or else downhill. Side arms were traced from their tip to the main river
      if (!n) { const a = other(P[0]), e = other(P[z]); if (a !== e ? a : high(P[0]) < high(P[z]) - 1) { P = P.reverse(); wd = wd.reverse(); } }
      const third = Math.max(1, Math.floor(wd.length / 4)), mean = (l) => l.reduce((s, v) => s + v, 0) / l.length; const w0 = mean(wd.slice(0, third)), w1 = mean(wd.slice(-third)); const grows = w1 > w0 * 1.15, top = grows ? w1 : mean(wd);
      const pts = G.simplify(P, Math.max(0.02, Math.min(0.2, m * 0.09))).map((p) => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]); if (pts.length < 2) return;
      const wr = {}; for (const f of ['depth', 'bank', 'fishing', 'catch', 'notes', 'life', 'plants']) if (b[f] != null && b[f] !== '') wr[f] = JSON.parse(JSON.stringify(b[f])); const type = b.type === 'stream' ? 'stream' : 'river';
      const o = W.newRiver(pts, type, { name: b.name || '', width: Math.round(Math.max(0.05, top / full) * 1000) / 1000, taper: grows ? Math.round(U.clamp(w0 / w1, 0.05, 1) * 100) / 100 : 1, meander: false, water: wr }); if (b.tint) o.color = b.tint; for (const f of ['lore', 'secrets', 'layer']) if (b[f]) o[f] = b[f]; made.push(o);
    });
    if (!made.length) return null; const M = w.water.mask; for (let i = 0; i < M.length; i++) if (M[i] === b.id) W.dryCell(w, i); w.lines.push(...made); ed.sel = null; ed.rasterChanged(); W.of(w); W.touch(w); W.flows(w); for (const l of made) { const P = W.riverPath(l), e = P[P.length - 1], z = l.points[l.points.length - 1]; if (!W.bodyAt(w, z[0], z[1]) && W.bodyAt(w, e[0], e[1])) l.points.push([Math.round(e[0] * 1000) / 1000, Math.round(e[1] * 1000) / 1000]); } /* cut from the sea: it still runs into it */ ed.renderer.markDirty(q.x0, q.y0, q.x1 + 1, q.y1 + 1); ed.app.changed(); ed.app.setTool('select'); ed.select({ type: 'line', id: made[0].id }); ed.app.requestRender();
    MA.dom.toast(`Now a river with points to drag${made.length > 1 ? `, and ${made.length - 1} side arm${made.length > 2 ? 's' : ''}` : ''}. Ctrl+Z brings the painted one back.`); return made;
  };

  const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, (...b) => base.apply(this, b), ...a); }; };
  wrap(UI, 'propsPanel', function (base, ed, ...a) { const el = base(ed, ...a); try { if (ed && ed.kind === 'world' && ed.sel && ed.sel.type === 'water' && !(ed.multiList && ed.multiList())) { const b = ed.getSel(); if (b && W.riverish(ed.world, b)) { const at = el.querySelector('.p-head'); const hint = MA.dom.h('p', { class: 'hint to-river' }, 'This river was painted with the brush. Turn it into a river line to move and bend it as a whole. Its course, width, name and settings stay.'); const row = UI.buttons([{ label: 'Give it points to drag', icon: 'quill', action: () => W.toRiver(ed, b) }]); row.classList.add('to-river'); row.querySelector('button').classList.add('primary'); if (at) at.after(hint, row); else el.prepend(hint, row); } } } catch (e) { console.error(e); } return el; });
  if (MA.Menu) wrap(MA.Menu, 'groundItems', function (base, ed, wx, wy) { const items = base(ed, wx, wy); try { const b = ed.kind === 'world' && W.bodyAt(ed.world, wx, wy); if (b && W.riverish(ed.world, b)) items.splice(2, 0, { label: 'Give it points to drag', icon: 'quill', disabled: W.held(ed, b), action: () => { MA.ui.setTab('props'); W.toRiver(ed, b); } }); } catch (e) { console.error(e); } return items; });
})();
