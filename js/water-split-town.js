/* D&D Map Builder - Split Water inside a settlement: cuts water that was drawn in the plan itself.
   The tool, its three ways to cut and its panel are the ones of js/water-split.js. This file does the cutting in feet, on shapes:
   - W.cutTown(town, { line } or { shape }, dry): the cut. Returns { made, from: [water that was cut], kept: how much of the water that
     was crossed comes from the world map, crossed, locked, pick: { type, o } }
   - seas, lakes and anything painted (town.polys): the outline is cut in two or more. The parts keep the same points along the shore and
     share the points of the cut, so there is no gap. poly.apart = [ids] and poly.cuts = [[[x, y], ...], ...] as on the world map;
     poly.cutAt remembers where the shape was, so the cuts follow it when it is moved. poly.grain = [seed, unit, width]: what its
     rough edge was made from, so the shore looks the same after the cut (W.ringsOf)
   - rivers, streams and canals drawn as a line: the line becomes two lines that meet where it was cut. line.grain = [seed, feet along]
   - W.isOurs(o): water of this plan only, also the basin a linked river ends in (it becomes ordinary water of the plan when it is cut).
     Water of the world map is cut on the world map too: TE.cutWater carries the line over (cutMap) and the plan follows it. Ctrl+Z in
     the plan takes both back (the `mapCut` in its snapshots)
   - moving or deleting a point on a shared edge does the same to the water on the other side (W.mendSeams) */
(function () {
  const MA = window.MA, W = MA.Water, U = MA.util, G = MA.geom, UI = MA.ui; if (!W || !W.apart) return;
  const TE = MA.TownEditor.prototype, toast = (t) => MA.dom.toast(t); const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, (...b) => base.apply(this, b), ...a); }; };
  const TINY = 40, NEAR = 0.4; // square feet: a scrap this small stays with the water next to it. NEAR: how sharp the corners at a cut are
  W.isOurs = (o) => !!o.linkBasin || !(o.fromWorld || o.worldBody || o.worldRiver || o.fromWorldRiver || o.linkBasin || o.linkOf);
  const inRings = (R, x, y) => { let n = 0; for (const r of R) if (G.pointInPoly(x, y, r)) n++; return n % 2 === 1; };
  const areaOf = (P) => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };

  // ---------------------------------------------------------------- outlines and cuts as curves that know their own points
  // S: the points of the curve as it is drawn, E: the side of the point list each one lies on (counted on), or -1 at a corner
  const closedCurve = (P, cut) => { const n = P.length, S = n < 3 ? P : MA.draw.smoothClosed(P, 2); return { P, S, E: S.map((_, i) => (i % 4 < 2 ? i >> 2 : -1)), closed: true, cut }; };
  const openCurve = (P) => { const n = P.length; if (n < 3) return { P, S: P, E: P.map(() => -1), closed: false, cut: true }; const all = MA.draw.smoothClosed(P, 2), m = 4 * (n - 2) + 2, S = [P[0]].concat(all.slice(0, m), [P[n - 1]]); return { P, S, E: S.map((_, i) => (i && i <= m && (i - 1) % 4 < 2 ? (i - 1) >> 2 : -1)), closed: false, cut: true }; };
  W.cutCurve = (P, closed) => (closed ? closedCurve(P) : openCurve(P)).S; // what the cut will look like, for drawing it
  // the points for one stretch of a curve, from a place on side a (after S[a]) to one on side b, running forwards
  const stretch = (c, X, a, Y, b) => {
    const N = c.S.length, n = c.P.length, ids = []; for (let i = a + 1; i <= b; i++) ids.push(i); const lap = (i) => Math.floor(i / N), S = (i) => c.S[i % N], E = (i) => { const e = c.E[i % N]; return e < 0 ? -1 : e + lap(i) * n; };
    let s = -1, t = -1; for (const i of ids) if (E(i) >= 0) { if (s < 0) s = i; t = i; } const out = [X]; if (s >= 0 && E(t) > E(s)) { for (const i of ids) if (i <= s) out.push(S(i)); for (let e = E(s) + 1; e <= E(t); e++) out.push(c.P[e % n]); for (const i of ids) if (i >= t) out.push(S(i)); } else for (const i of ids) out.push(S(i)); out.push(Y);
    const far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]), step = (p, q) => { const l = far(p, q); return [p[0] + (q[0] - p[0]) * NEAR / l, p[1] + (q[1] - p[1]) * NEAR / l]; }; const L = out.filter((p, i) => !i || i === out.length - 1 || (far(p, X) > 0.05 && far(p, Y) > 0.05)); // corners stay sharp: a point close to each end
    if (far(L[0], L[1]) > NEAR * 2) L.splice(1, 0, step(L[0], L[1])); const z = L.length - 1; if (far(L[z], L[z - 1]) > NEAR * 2) L.splice(z, 0, step(L[z], L[z - 1])); return L;
  };
  const round = (p) => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100];

  // ---------------------------------------------------------------- cutting one shape
  // all the lines together make a net; every mesh of the net that is water is one part. Returns [{ points, holes, cuts, size, at }]
  const partsOf = (rings, blade) => {
    const curves = rings.map((r) => closedCurve(r, false)), R = curves.map((c) => c.S); curves.push(blade); const segs = []; curves.forEach((c, k) => { const n = c.S.length; for (let i = 0; i < (c.closed ? n : n - 1); i++) { const a = c.S[i], b = c.S[(i + 1) % n]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-7) segs.push({ k, i, a, b, on: [[0, a], [1, b]], x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]) }); } });
    const order = segs.slice().sort((p, q) => p.x0 - q.x0); let live = []; for (const s of order) { live = live.filter((q) => q.x1 >= s.x0); for (const q of live) { if (q.y0 > s.y1 || s.y0 > q.y1) continue; if (q.k === s.k && !curves[q.k].cut) continue; const X = G.segIntersect(q.a, q.b, s.a, s.b); if (!X) continue; const p = [X[0], X[1]]; q.on.push([X[2], p]); s.on.push([X[3], p]); } live.push(s); }
    const ids = new Map(), V = []; const node = (p) => { const x = Math.round(p[0] * 1e4), y = Math.round(p[1] * 1e4), key = x + ',' + y; let v = ids.get(key); if (v == null) { v = V.length; ids.set(key, v); V.push(p); } return v; };
    let edges = []; const had = new Set(); for (const s of segs) { s.on.sort((p, q) => p[0] - q[0]); for (let j = 1; j < s.on.length; j++) { const [t0, p] = s.on[j - 1], [t1, q] = s.on[j], u = node(p), v = node(q); if (u === v) continue; const key = u < v ? u + '_' + v : v + '_' + u; if (had.has(key)) continue; if (curves[s.k].cut && !inRings(R, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2)) continue; had.add(key); edges.push({ u, v, k: s.k, i: s.i, t0, t1 }); } }
    const isCut = (e) => curves[e.k].cut;
    const faces = () => {
      for (let again = true; again;) { again = false; const deg = new Map(); for (const e of edges) { deg.set(e.u, (deg.get(e.u) || 0) + 1); deg.set(e.v, (deg.get(e.v) || 0) + 1); } const keep = edges.filter((e) => !isCut(e) || (deg.get(e.u) > 1 && deg.get(e.v) > 1)); if (keep.length < edges.length) { edges = keep; again = true; } } // ends of the cut that lead nowhere
      const out = new Map(), H = []; for (const e of edges) for (const [u, v, f] of [[e.u, e.v, true], [e.v, e.u, false]]) { const h = { e, u, v, f, a: Math.atan2(V[v][1] - V[u][1], V[v][0] - V[u][0]) }; H.push(h); if (!out.has(u)) out.set(u, []); out.get(u).push(h); } for (const l of out.values()) l.sort((p, q) => p.a - q.a);
      const next = (h) => { const l = out.get(h.v), i = l.findIndex((q) => q.e === h.e && q.f !== h.f); return l[(i - 1 + l.length) % l.length]; }; const loops = [], seen = new Set(); for (const h0 of H) { if (seen.has(h0)) continue; const L = []; let h = h0; do { seen.add(h); L.push(h); h = next(h); } while (h !== h0 && L.length <= H.length); const pts = L.map((q) => V[q.u]); loops.push({ L, pts, area: areaOf(pts) }); }
      const wet = loops.filter((l) => l.area > 0).filter((l) => { const h = l.L.reduce((p, q) => (len(q) > len(p) ? q : p)); const a = V[h.u], b = V[h.v], m = len(h), d = Math.min(0.01, m / 10); l.at = [(a[0] + b[0]) / 2 - (b[1] - a[1]) / m * d, (a[1] + b[1]) / 2 + (b[0] - a[0]) / m * d]; return inRings(R, l.at[0], l.at[1]); });
      for (const l of wet) { l.holes = []; l.size = l.area; } for (const q of loops) { if (q.area >= 0) continue; const own = new Set(q.L.map((h) => h.u)); const home = wet.filter((l) => l.area > -q.area && !l.L.some((h) => own.has(h.u)) && G.pointInPoly(q.pts[0][0], q.pts[0][1], l.pts)).sort((p, r) => p.area - r.area)[0]; if (home) { home.holes.push(q); home.size += q.area; } } return wet;
    };
    const len = (h) => Math.hypot(V[h.u][0] - V[h.v][0], V[h.u][1] - V[h.v][1]);
    let F = faces(); for (let k = 0; k < 40 && F.length > 1; k++) { const s = F.filter((f) => f.size < TINY).sort((p, q) => p.size - q.size)[0]; if (!s) break; const mine = new Set([s].concat(s.holes).flatMap((l) => l.L.map((h) => h.e)).filter(isCut)); if (!mine.size) { s.size = TINY; continue; } edges = edges.filter((e) => !mine.has(e)); F = faces(); }
    // back to points: along the shore the old points, along the cut the points of the cut
    const ring = (l, cuts) => {
      const L = l.L, z = L.length, on = (p, q) => { if (p.e.k !== q.e.k || p.f !== q.f) return false; const n = curves[p.e.k].S.length, a = p.f ? p : q, b = p.f ? q : p; return a.e.i === b.e.i ? a.e.t1 === b.e.t0 : a.e.t1 === 1 && b.e.t0 === 0 && (a.e.i + 1) % n === b.e.i; };
      let start = L.findIndex((h, i) => !on(L[(i - 1 + z) % z], h)); if (start < 0) { const c = curves[L[0].e.k], P = c.P.map(round); if (c.cut) cuts.push(P.concat([P[0]])); return P; }
      const runs = []; for (let i = 0; i < z; i++) { const h = L[(start + i) % z]; if (i && on(L[(start + i - 1) % z], h)) runs[runs.length - 1].push(h); else runs.push([h]); } const out = [];
      for (const r of runs) { const f = r[0].f, a = f ? r[0] : r[r.length - 1], b = f ? r[r.length - 1] : r[0], c = curves[a.e.k], N = c.S.length; let to = b.e.i; if (to < a.e.i || (to === a.e.i && r.length > 1 && b.e.t0 < a.e.t0)) to += N; let P = stretch(c, V[a.e.u], a.e.i, V[b.e.v], to).map(round); if (!f) P = P.reverse(); if (c.cut) cuts.push(P); out.push(...P.slice(0, -1)); }
      return out;
    };
    return F.map((l) => { const cuts = [], points = ring(l, cuts); return { points, holes: l.holes.map((q) => ring(q, cuts)).filter((q) => q.length > 2), cuts, size: l.size, at: l.at }; }).filter((q) => q.points.length > 2);
  };

  // ---------------------------------------------------------------- cutting a river, stream or canal that was drawn as a line
  const quads = (P) => { const n = P.length, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], out = []; if (n < 3) return out; let s = P[0]; for (let i = 1; i < n - 1; i++) { const e = mid(P[i], P[i + 1]); out.push([s, P[i], e]); s = e; } return out; };
  const cutLine = (l, blade) => { // the lists of points of its parts
    const P = l.points, Q = quads(P), C = blade.S, n = C.length, mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], hits = []; const test = (a, b, fn) => { for (let i = 0; i < (blade.closed ? n : n - 1); i++) { const X = G.segIntersect(a, b, C[i], C[(i + 1) % n]); if (X) hits.push(fn(X[2])); } };
    Q.forEach((q, i) => { let was = q[0]; for (let k = 1; k <= 8; k++) { const t = k / 8, p = mix(mix(q[0], q[1], t), mix(q[1], q[2], t), t), f = (k - 1) / 8; test(was, p, (u) => ({ i, t: f + u / 8 })); was = p; } }); test(Q.length ? Q[Q.length - 1][2] : P[0], P[P.length - 1], (u) => ({ i: Q.length, t: u })); hits.sort((a, b) => a.i - b.i || a.t - b.t);
    const at = (h) => { if (h.i >= Q.length) { const a = Q.length ? Q[Q.length - 1][2] : P[0], X = mix(a, P[P.length - 1], h.t); return { X, before: [], after: [], from: P.length - 1, upto: P.length - 1 }; } const q = Q[h.i], a = mix(q[0], q[1], h.t), b = mix(q[1], q[2], h.t); return { X: mix(a, b, h.t), before: [a], after: [b], from: h.i + 2, upto: h.i + 1 }; };
    const cuts = hits.map(at).filter((c, i, all) => !i || Math.hypot(c.X[0] - all[i - 1].X[0], c.X[1] - all[i - 1].X[1]) > 1), out = []; let head = [], from = 0; for (const c of cuts) { out.push(head.concat(P.slice(from, c.upto), c.before, [c.X]).map(round)); head = [c.X].concat(c.after); from = c.from; } out.push(head.concat(P.slice(from)).map(round));
    const tidy = out.map((p) => p.filter((q, i) => !i || Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) > 0.05)); return tidy.every((p) => p.length > 1 && G.polylineLength(p) > 4) ? tidy : tidy.filter((p) => p.length > 1 && G.polylineLength(p) > 4).length > 1 ? tidy.filter((p) => p.length > 1) : [P];
  };

  // ---------------------------------------------------------------- the cut
  const along = (wet, a, b, most) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l; let d = 0; while (d < most && wet(b[0] + ux * d, b[1] + uy * d)) d += 0.5; return d && d < most ? [b[0] + ux * (d + 1), b[1] + uy * (d + 1)] : null; };
  // a line that ends just short of the bank still reaches it
  const reach = (wet, P) => { const most = Math.max(12, G.polylineLength(P) * 0.3), z = P.length - 1, back = (i, d) => { let k = i, l = 0; while (P[k + d] && l < 8) { l += Math.hypot(P[k + d][0] - P[k][0], P[k + d][1] - P[k][1]); k += d; } return P[k]; }; const a = along(wet, back(0, 1), P[0], most), b = along(wet, back(z, -1), P[z], most); return (a ? [a] : []).concat(P, b ? [b] : []); };
  const ringsOf = (o) => [o.points].concat(W.holesOf(o)), drawn = (o) => ringsOf(o).map((r) => MA.draw.smoothClosed(r, 2));
  const meets = (S, wet) => S.some((p, i) => { if (!i) return wet(p[0], p[1]); const q = S[i - 1], n = Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) / 2) || 1; for (let k = 1; k <= n; k++) if (wet(q[0] + (p[0] - q[0]) * k / n, q[1] + (p[1] - q[1]) * k / n)) return true; return false; });
  const copyOf = (o, id) => { const c = JSON.parse(JSON.stringify(o)); c.id = U.uid(id); c.name = ''; for (const k of ['lore', 'secrets', 'notes', 'description']) if (c[k]) c[k] = ''; delete c.group; return c; };
  const setCuts = (o, list) => { const b = list.filter((c) => c.length > 1); if (b.length) { o.cuts = b; o.cutAt = o.points.slice(0, 2).map((p) => p.slice()); } else { delete o.cuts; delete o.cutAt; } };
  W.townCuts = (o) => { if (!o.cuts) return []; const [q, r] = o.cutAt || o.points, a = o.points[0], b = o.points[1], dx = a[0] - q[0], dy = a[1] - q[1]; if (dx || dy || b[0] !== r[0] || b[1] !== r[1]) setCuts(o, Math.abs(b[0] - r[0] - dx) < 1e-6 && Math.abs(b[1] - r[1] - dy) < 1e-6 ? o.cuts.map((c) => c.map((p) => [p[0] + dx, p[1] + dy])) : o.cuts); return o.cuts; };
  W.cutTown = (town, cut, dry) => {
    const res = { made: [], from: [], crossed: 0, world: 0, locked: false, pick: null }, shape = cut.shape && closedCurve(cut.shape, true); let best = -1;
    const lists = [['poly', town.polys || []], ['line', town.lines || []]]; for (const [type, list] of lists) for (const o of list.slice()) {
      if (!W.isTownWater(o) || (type === 'poly' && (o.kind !== 'water' || o.points.length < 3)) || (type === 'line' && (o.points.length < 2 || o.kind === 'water'))) continue; const R = type === 'poly' ? drawn(o) : null, C = R ? null : G.curvePts(o.points, o.closed), half = (o.width || 12) / 2; const wet = R ? (x, y) => inRings(R, x, y) : (x, y) => G.distToPolyline(x, y, C, o.closed) < half;
      const path = shape || openCurve(reach(wet, cut.line)); const over = shape ? meets(shape.S.concat([shape.S[0]]), wet) || (R ? R[0].some((p) => G.pointInPoly(p[0], p[1], shape.S)) : C.some((p) => G.pointInPoly(p[0], p[1], shape.S))) : meets(path.S, wet); if (!over) continue; if (!W.isOurs(o)) { if (type === 'poly' || !W.wholeOf(town, o)) res.world++; continue; } res.crossed++; if (o.lock) { res.locked = true; continue; }
      const inside = (p) => G.pointInPoly(p[0], p[1], shape.S), take = (q, n) => { if (shape ? q.in && n > best : best < 0 || n < best) { best = n; res.pick = { type, o: q.o }; } };
      if (R) {
        const parts = partsOf(ringsOf(o), path); if (parts.length < 2) continue; if (shape) for (const p of parts) p.in = inside(p.at); if (shape && !parts.some((p) => p.in)) continue; parts.sort((p, q) => q.size - p.size); if (shape) { const k = parts.findIndex((p) => !p.in); if (k > 0) parts.unshift(parts.splice(k, 1)[0]); } res.from.push(o); if (dry) continue; if (o.linkBasin) for (const k of ['linkBasin', 'fromWorld', 'fromWorldRiver', 'waterWas']) delete o[k];
        const grain = o.grain || W.grainOf(o), old = W.townCuts(o), all = parts.map((p, i) => { const q = i ? copyOf(o, 'pl') : o; p.o = q; return q; }); parts.forEach((p, i) => { const q = p.o; q.points = p.points; W.setHoles(q, p.holes); q.grain = grain; setCuts(q, old.concat(p.cuts)); if (i) { list.splice(list.indexOf(o) + i, 0, q); for (const m of all.slice(0, i)) W.keepApart(m, q); res.made.push(q); take(p, p.size); } }); lives(town, all);
      } else {
        const parts = o.closed ? [] : cutLine(o, path); if (parts.length < 2) continue; res.from.push(o); if (dry) continue; let run = o.grain ? o.grain[1] : 0; const seed = o.grain ? o.grain[0] : U.hashStr(o.id) % 9973, long = parts.map((p) => G.polylineLength(p)), big = long.indexOf(Math.max(...long)), all = [];
        parts.forEach((p, i) => { const q = i === big ? o : copyOf(o, 'ln'); q.points = p; q.grain = [seed, Math.round(run * 10) / 10]; run += long[i]; all.push(q); }); all.forEach((q, i) => { if (i) W.keepApart(all[i - 1], q); if (q === o) return; list.splice(list.indexOf(o) + 1, 0, q); res.made.push(q); take({ o: q, in: shape && inside(G.curvePts(q.points)[Math.floor(G.curvePts(q.points).length / 2)]) }, long[i]); }); if (shape && !res.pick) res.pick = { type, o: res.made[res.made.length - 1] };
      } }
    return res;
  };
  // each side lists the painted creatures and plants that are on it
  const lives = (town, all) => { const wl = town.waterLife; if (!wl) return; const R = all.map(drawn); for (const layer of ['life', 'plants']) { if (!(W.rec(all[0])[layer] || []).length) continue; const has = all.map(() => new Set()); for (const [k, v] of Object.entries(wl[layer] || {})) { const [x, y] = k.split(',').map((n) => (+n + 0.5) * W.LC), i = R.findIndex((r) => inRings(r, x, y)), t = W.kindAt(layer, v); if (i >= 0 && t) has[i].add(t.key); } if (has.some((s) => s.size)) all.forEach((o, i) => { if (has[i].size) W.rec(o, true)[layer] = W.rec(o)[layer].filter((k) => has[i].has(k)); }); } };

  // ---------- water of the world map, cut from inside the plan
  const KEEP = ['apart', 'cuts', 'seats'], stateOf = (ed) => { const wt = W.of(ed.world), L = ed._mapStates || (ed._mapStates = []); let i = L.findIndex((q) => q.wt === wt && q.ver === wt.ver); if (i < 0) i = L.push({ wt, ver: wt.ver, mask: wt.mask.slice(), n: wt.n, bodies: JSON.stringify(wt.bodies) }) - 1; return i; };
  const redraw = (ed) => { const we = ed.app.worldEd, w = ed.world; if (we && we.world === w && we.renderer) we.renderer.markDirty(0, 0, w.W, w.H); };
  wrap(TE, 'open', function (base, ...a) { this._mapStates = null; this._mapCut = false; return base(...a); });
  wrap(TE, 'snap', function (base) { const s = base(); return this._mapCut && this.town && this.world ? s.slice(0, -1) + ',"mapCut":' + stateOf(this) + '}' : s; });
  wrap(TE, 'restore', function (base, s) {
    const m = typeof s === 'string' && this._mapStates && /"mapCut":(\d+)[,}]/.exec(s), q = m && this._mapStates[+m[1]], wt = q && W.of(this.world);
    if (q && q.wt === wt && q.ver !== wt.ver && q.mask.length === wt.mask.length) { const old = JSON.parse(q.bodies); wt.mask.set(q.mask); for (const id of Object.keys(wt.bodies)) if (!old[id]) delete wt.bodies[id]; for (const id in old) { const b = wt.bodies[id]; if (!b) { wt.bodies[id] = old[id]; continue; } for (const k of KEEP) if (old[id][k]) b[k] = old[id][k]; else delete b[k]; } W.touch(this.world); q.ver = wt.ver; redraw(this); const r = base(s); this.town.waterSig = W.townWater(this.world, this.stl, this.town.W, this.town.H).sig; return r; }
    return base(s);
  });
  const cutMap = (ed, cut) => {
    const w = ed.world, t = ed.town, F = MA.ThroughRoads.frame(w, ed.stl, t), k = cut.shape ? 'shape' : 'line', C = { [k]: cut[k].map((p) => F.toCell(p[0], p[1])) }; const d = W.splitWith(w, C, true);
    if (!d.from.length) { toast(d.locked ? 'This water is locked. Unlock it before splitting it.' : !d.crossed ? 'This is a river drawn as a line on the world map, and those can\'t be cut in a settlement. Select it to change its banks.' : d.small ? 'That part of the water is too small to be a water of its own. Make it a little bigger.' : cut.shape ? 'All of this water is inside the shape, so there is nothing to split it from.' : 'That line does not divide the water: the two sides still meet somewhere, perhaps outside this plan. Draw it right across, or use a shape around the part you want.'); return false; }
    ed._mapCut = true; ed.checkpoint(); W.pushUp(w, t); const we = ed.app.worldEd; if (we && we !== ed && we.world === w && we.checkpoint) we.checkpoint(); const r = W.splitWith(w, C); W.matchTown(w, ed.stl, t); redraw(ed); ed.app.changed(); ed.app.setTool('select'); UI.setTab && UI.setTab('props'); ed.trace = null; const o = t.polys.find((p) => p.worldBody === r.pick.id); if (o) ed.select({ type: 'poly', id: o.id }); ed.app.requestRender();
    toast(`Split here and on the world map. ${cut.shape ? 'The water inside your shape' : 'The smaller side'} is selected: give it its own banks, name and type in the panel.`); return true;
  };
  TE.cutWater = function (cut) {
    const t = this.town, P = cut.shape || cut.line; if (!t || G.polylineLength(P) < 1) return false; const r = W.cutTown(t, cut, true);
    if (!r.from.length && !r.locked && !r.crossed && r.world && t.waterMatch !== 'off') return cutMap(this, cut);
    if (!r.from.length) { toast(r.locked ? 'This water is locked. Unlock it before splitting it.' : r.world && !r.crossed ? 'This water comes from the world map. Split it there, and this plan follows.' : cut.shape ? (r.crossed ? 'All of this water is inside the shape, or the part inside is too small, so there is nothing to split.' : 'There is no water inside that shape.') : r.crossed ? 'That line does not divide the water: the two sides still meet somewhere. Draw it right across, from bank to bank.' : 'Draw the line across water, from one bank to the other.'); return false; }
    this.checkpoint(); const d = W.cutTown(t, cut); this.app.changed(); this.app.setTool('select'); UI.setTab && UI.setTab('props'); this.trace = null; const k = d.pick || { type: 'poly', o: d.made[0] }; this.select({ type: k.type, id: k.o.id }); this.app.requestRender();
    const w = W.TYPES[W.typeOf(k.o)].name.toLowerCase(); toast(`Split into ${d.made.length + d.from.length}. ${cut.shape ? 'The water inside your shape' : 'The smaller side'} is selected and is still ${/^[aeiou]/.test(w) ? 'an' : 'a'} ${w}. You can give it its own name and settings in the panel.`); return true;
  };

  // ---------------------------------------------------------------- the shared edge stays shared
  const same = (p, q) => Math.abs(p[0] - q[0]) < 0.03 && Math.abs(p[1] - q[1]) < 0.03; let last = null;
  let hooked = false; const hook = () => { if (hooked || !MA.app) return; hooked = true; wrap(MA.app, 'changed', function (base, ...a) { if (this.ed && this.ed.kind === 'town' && last) W.mendSeams(this.ed); return base(...a); }); }; // js/app.js loads later
  const watch = (ed) => { hook(); const o = ed.kind === 'town' && ed.town && ed.sel && ed.sel.type === 'poly' && ed.getSel(); last = o && (o.cuts || (o.apart || []).length) ? { o, P: o.points.map((p) => p.slice()) } : null; };
  W.mendSeams = (ed) => {
    if (!last || !ed.town || !ed.town.polys.includes(last.o)) { watch(ed); return; } const { o, P } = last, Q = o.points, mates = ed.town.polys.filter((q) => q !== o && q.kind === 'water' && !q.lock && W.isOurs(q) && W.apart(o, q)); let was = null, now = null;
    if (Q.length === P.length) { const ch = P.map((_, i) => i).filter((i) => !(P[i][0] === Q[i][0] && P[i][1] === Q[i][1])); if (!ch.length) return; if (ch.length === 1) { was = P[ch[0]]; now = Q[ch[0]]; } } else if (Q.length === P.length - 1) { const i = P.findIndex((p, k) => !Q[k] || !same(p, Q[k])); if (i >= 0 && P.slice(i + 1).every((p, k) => same(p, Q[i + k]))) was = P[i]; }
    if (was) { const fix = (r) => { const i = r.findIndex((p) => same(p, was)); if (i < 0) return r; if (now) return r.map((p) => (same(p, was) ? now.slice() : p)); return r.length > 3 ? r.filter((p) => !same(p, was)) : r; }; const cuts = (q) => { const c = W.townCuts(q); return c.map((r) => (now ? r.map((p) => (same(p, was) ? now.slice() : p)) : r.filter((p) => !same(p, was)))); };
      const oc = o.cuts && o.cuts.map((r) => (now ? r.map((p) => (same(p, was) ? now.slice() : p)) : r.filter((p) => !same(p, was)))); if (oc) setCuts(o, oc); for (const q of mates) { const H = W.holesOf(q), c = cuts(q); q.points = fix(q.points); W.setHoles(q, H.map(fix)); setCuts(q, c); } } watch(ed);
  };
  wrap(TE, 'select', function (base, ...a) { if (this.kind === 'town' && last) W.mendSeams(this); const r = base(...a); watch(this); return r; });
  wrap(TE, 'restore', function (base, s) { last = null; const r = base(s); watch(this); return r; });
  wrap(TE, 'pointerMove', function (base, ...a) { const r = base(...a); if (this.drag && this.drag.kind === 'vertex' && this.drag.cp) W.mendSeams(this); return r; });

  // where waters of the plan that were cut apart meet there is no bank: the cuts that still have water on both sides, and the places where two
  // parts of a river meet. Called with the shapes to draw, from seams() in js/water.js
  W.townSeams = (items, path) => {
    const P = items.filter((it) => it.type === 'poly' && it.o.cuts && !it.o.worldBody).map((it) => it.o), L = items.filter((it) => it.type === 'line' && it.o.apart).map((it) => it.o); let any = false; const seen = new Set(), R = P.map((o) => W.ringsOf(o));
    for (const o of P) for (const c of W.townCuts(o)) {
      const key = JSON.stringify([c[0], c[c.length >> 1], c.length]); if (seen.has(key)) continue; seen.add(key); const closed = c.length > 3 && c[0][0] === c[c.length - 1][0] && c[0][1] === c[c.length - 1][1], S = W.cutCurve(closed ? c.slice(0, -1) : c, closed), all = G.polylineLength(S); if (closed) S.push(S[0]); const near = P.map((q, i) => i).filter((i) => P[i] === o || W.apart(o, P[i])); let run = 0, on = false;
      for (let i = 1; i < S.length; i++) { const a = S[i - 1], b = S[i], m = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(m / 4)); for (let k = 0; k < n; k++) { let t0 = k / n, t1 = (k + 1) / n; const d0 = run + m * t0, d1 = run + m * t1; if (!closed && m) { t0 = Math.max(t0, t0 + (2.2 - d0) / m); t1 = Math.min(t1, t1 - (d1 - (all - 2.2)) / m); } if (t1 <= t0) { on = false; continue; } const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], h = at((t0 + t1) / 2); if (near.filter((j) => R[j].some((r) => G.distToPolyline(h[0], h[1], r, true) < 1.2)).length < 2) { on = false; continue; } const p = at(t0), q = at(t1); if (!on) path.moveTo(p[0], p[1]); path.lineTo(q[0], q[1]); on = any = true; } run += m; } }
    const ends = (l) => { const p = l.points, z = p.length - 1; return [[p[0], p[1]], [p[z], p[z - 1]]]; }; L.forEach((l, i) => L.forEach((m, j) => { if (j <= i || !W.apart(l, m)) return; for (const [p, q] of ends(l)) if (ends(m).some(([k]) => Math.hypot(p[0] - k[0], p[1] - k[1]) < 1)) { const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, h = Math.min(l.width || 12, m.width || 12) * 0.44, x = -(q[1] - p[1]) / d * h, y = (q[0] - p[0]) / d * h; path.moveTo(p[0] - x, p[1] - y); path.lineTo(p[0] + x, p[1] + y); any = true; } })); return any;
  };

  // ---------------------------------------------------------------- joined up again
  const beside = (ed, o) => { const t = ed.town; if (o.points && W.isOurs(o) && !/^(river|stream|canal)$/.test(o.kind)) { const mine = drawn(o); return t.polys.filter((q) => q !== o && W.apart(o, q) && drawn(q).some((r) => r.some((p, i) => { const e = r[(i + 1) % r.length]; const m = [(p[0] + e[0]) / 2, (p[1] + e[1]) / 2]; return mine.some((k) => G.distToPolyline(m[0], m[1], k, true) < 2); }))); } const ends = (l) => [l.points[0], l.points[l.points.length - 1]]; return t.lines.filter((q) => q !== o && W.apart(o, q) && ends(q).some((p) => ends(o).some((k) => Math.hypot(p[0] - k[0], p[1] - k[1]) < 2))); };
  const forget = (o, gone, t) => { o.apart = [...new Set((o.apart || []).concat(gone.apart || []))].filter((i) => i !== o.id && i !== gone.id); for (const q of t.polys.concat(t.lines)) if (q !== o && (q.apart || []).includes(gone.id)) q.apart = [...new Set(q.apart.map((i) => (i === gone.id ? o.id : i)))]; if (!o.apart.length) delete o.apart; };
  const joinTown = (ed, b, o) => {
    if (b.lock || o.lock) { toast('This water is locked. Unlock it first.'); return; } const t = ed.town; ed.checkpoint(); last = null;
    if (t.lines.includes(b)) { const E = (l) => [l.points[0], l.points[l.points.length - 1]], d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]); let [a0, a1] = E(o), [b0, b1] = E(b); const P = o.points, Q = b.points; const way = [[d(a1, b0), () => P.slice(0, -1).concat(Q.slice(1))], [d(b1, a0), () => Q.slice(0, -1).concat(P.slice(1))], [d(a1, b1), () => P.slice(0, -1).concat(Q.slice(0, -1).reverse())], [d(a0, b0), () => Q.slice(1).reverse().concat(P.slice(1))]].sort((p, q) => p[0] - q[0])[0]; if (o.grain && b.grain) o.grain = [o.grain[0], Math.min(o.grain[1], b.grain[1])]; o.points = way[1](); t.lines = t.lines.filter((l) => l !== b); forget(o, b, t); }
    else { const p = W.townUnion(ed, o, b); if (!p) return; const cuts = W.townCuts(o).concat(W.townCuts(b)); o.points = p.points; W.setHoles(o, W.holesOf(p)); t.polys = t.polys.filter((q) => q !== b); forget(o, b, t); setCuts(o, o.apart ? cuts.filter((c) => t.polys.some((q) => q !== o && W.apart(o, q) && c.length && drawn(q).some((r) => G.distToPolyline(c[c.length >> 1][0], c[c.length >> 1][1], r, true) < 2))) : []); }
    const r = W.rec(o, true); for (const k of ['life', 'plants']) if ((W.rec(b)[k] || []).length) r[k] = [...new Set((r[k] || []).concat(W.rec(b)[k]))]; ed.app.changed(); ed.select({ type: t.lines.includes(o) ? 'line' : 'poly', id: o.id }); ed.app.requestRender(); toast('Joined up again. Ctrl+Z to undo.');
  };
  W.splitRow = (ed, o, start) => { if (!W.isTownWater(o) || !W.isOurs(o)) return null; const row = [{ label: 'Split this water', icon: 'scissors', action: start }]; for (const q of beside(ed, o)) row.push({ label: 'Join it back to ' + (q.name || 'the ' + W.TYPES[W.typeOf(q)].name.toLowerCase()), action: () => joinTown(ed, o, q) }); return row; };
})();
