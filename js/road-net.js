/* D&D Map Builder - draws a set of roads as one network, so that wherever they meet they merge into a single clean shape.
   Used by the world map and the town plan (links-ui.js). Nothing here changes the roads themselves.
     build(roads, apart)   finds where roads meet. Ends that nearly touch another road are carried on to it, and ends that
                           poke through are trimmed. apart(a, b, x, y) says two roads do not join there (a bridge).
     draw(ctx, net, z)     every edge first, then every surface, then rounded corners and tapers, then the wear on top.
   A road: { id, pts, w, e (edge thickness), fill, edge, rank (the highest at a junction runs through), detail(ctx, pts), thin(ctx, pts), under(ctx, pts), sel, wAt(x, y) }
   A road with wAt() changes width along the way; w is what it is for most of it.
   A road with thin() has no solid surface (footpaths, tracks and plain dashed roads) and draws itself. */
'use strict';
(function (MA) {
  const U = MA.util, G = MA.geom, TAU = Math.PI * 2;
  const cumLen = (pts) => { const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return c; };
  // a point at distance s along a road; past either end it carries straight on
  const at = (r, s) => {
    const P = r.pts, C = r.cum, n = P.length; let lo = 1, hi = n - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (C[m] < s) lo = m + 1; else hi = m; }
    const a = P[lo - 1], b = P[lo], t = (s - C[lo - 1]) / (C[lo] - C[lo - 1] || 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  const slice = (r, s0, s1) => { s0 = Math.max(0, s0); s1 = Math.min(r.L, s1); if (s1 <= s0) return []; const out = [at(r, s0)]; for (let i = 0; i < r.pts.length; i++) if (r.cum[i] > s0 + 1e-6 && r.cum[i] < s1 - 1e-6) out.push(r.pts[i]); out.push(at(r, s1)); return out; };
  const nearest = (r, x, y) => { let bd = Infinity, bs = 0; for (let i = 1; i < r.pts.length; i++) { const a = r.pts[i - 1], b = r.pts[i], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-12; const t = U.clamp(((x - a[0]) * dx + (y - a[1]) * dy) / l2, 0, 1), d = Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y); if (d < bd) { bd = d; bs = r.cum[i - 1] + Math.sqrt(l2) * t; } } return { d: bd, s: bs }; };
  const measure = (r) => { r.cum = cumLen(r.pts); r.L = r.cum[r.cum.length - 1]; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of r.pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; } r.box = [x0, y0, x1, y1]; };
  const apartBy = (a, b, m) => a.box[0] > b.box[2] + m || b.box[0] > a.box[2] + m || a.box[1] > b.box[3] + m || b.box[1] > a.box[3] + m;
  const crossAll = (A, B, add) => {
    for (let p = 1; p < A.pts.length; p++) { const a0 = A.pts[p - 1], a1 = A.pts[p]; if (Math.max(a0[0], a1[0]) < B.box[0] || Math.min(a0[0], a1[0]) > B.box[2] || Math.max(a0[1], a1[1]) < B.box[1] || Math.min(a0[1], a1[1]) > B.box[3]) continue;
      for (let q = 1; q < B.pts.length; q++) { const X = G.segIntersect(a0, a1, B.pts[q - 1], B.pts[q]); if (X) add(X[0], X[1], A.cum[p - 1] + X[2] * (A.cum[p] - A.cum[p - 1]), B.cum[q - 1] + X[3] * (B.cum[q] - B.cum[q - 1])); } }
  };
  // side by side on both sides of a point: running along together, not meeting
  const together = (A, B, sa) => { const d = (A.w + B.w) * 1.5; return [-d, d].every((k) => { if (sa + k < 0 || sa + k > A.L) return false; const p = at(A, sa + k); return nearest(B, p[0], p[1]).d < (A.w + B.w) * 0.3; }); };

  const build = (roads, apart) => {
    apart = apart || (() => false); const R = roads.filter((r) => r.pts && r.pts.length > 1).map((r) => Object.assign({}, r, { pts: r.pts })); R.forEach(measure); const rs = R.filter((r) => r.L > 0);
    // 1. ends that overshoot a little are trimmed to the crossing, and ends that fall a little short are carried on to it
    const done = new Set();
    for (const P of rs) for (const end of [0, 1]) {
      const e = end ? P.pts[P.pts.length - 1] : P.pts[0]; let best = null;
      for (const O of rs) { if (O === P || apartBy(P, O, P.w + O.w)) continue; const tol = (P.w + O.w) * 0.52; const r = nearest(O, e[0], e[1]); if (r.d > tol || apart(P, O, e[0], e[1])) continue;
        const toStart = Math.hypot(O.pts[0][0] - e[0], O.pts[0][1] - e[1]), last = O.pts[O.pts.length - 1], toEnd = Math.hypot(last[0] - e[0], last[1] - e[1]); const oe = Math.min(toStart, toEnd) <= tol ? (toStart <= toEnd ? 0 : 1) : -1;
        const score = r.d - (oe >= 0 ? tol * 0.1 : 0); if (!best || score < best.score) best = { O, r, oe, score, tol }; }
      if (!best) continue; const { O, r, oe, tol } = best; const mine = P.id + ':' + end;
      if (oe >= 0) { if (done.has(O.id + ':' + oe + '>' + mine)) continue; done.add(mine + '>' + O.id + ':' + oe); }
      let cut = null; crossAll(P, O, (x, y, sp) => { const left = end ? P.L - sp : sp; if (left < tol * 1.6 && left < P.L * 0.4 && (cut == null || left < cut.left)) cut = { left, sp, p: [x, y] }; });
      let pts; if (cut && oe < 0) { pts = end ? slice(P, 0, cut.sp) : slice(P, cut.sp, P.L); if (pts.length < 2) continue; pts[end ? pts.length - 1 : 0] = cut.p; }
      else { const to = oe >= 0 ? (oe ? O.pts[O.pts.length - 1] : O.pts[0]) : at(O, r.s); if (Math.hypot(to[0] - e[0], to[1] - e[1]) < 1e-6) continue; pts = end ? P.pts.concat([to]) : [to].concat(P.pts); }
      P.pts = pts; measure(P);
    }
    // a road joined close to the end of another leaves a stump sticking out: unless something else is joined to the stump, it goes
    for (const P of rs) for (const end of [0, 1]) for (const O of rs) { if (O === P) continue; const e = end ? P.pts[P.pts.length - 1] : P.pts[0]; const n = nearest(O, e[0], e[1]); if (n.d > (P.w + O.w) * 0.02 + 1e-6 || apart(P, O, e[0], e[1])) continue; const lim = (P.w + O.w) * 0.8; const cutStart = n.s > 1e-6 && n.s < lim && O.L - n.s > lim, cutEnd = O.L - n.s > 1e-6 && O.L - n.s < lim && n.s > lim; if (!cutStart && !cutEnd) continue;
      const stump = cutStart ? slice(O, 0, n.s) : slice(O, n.s, O.L), tip = cutStart ? stump[0] : stump[stump.length - 1]; if (rs.some((q) => q !== O && q !== P && nearest(q, tip[0], tip[1]).d < (q.w + O.w) * 0.5)) continue; const pts = cutStart ? slice(O, n.s, O.L) : slice(O, 0, n.s); pts[cutStart ? 0 : pts.length - 1] = e.slice(); O.pts = pts; measure(O); }
    // 2. every place they meet, with near neighbours counted as one junction
    const nodes = []; const near = (x, y, w) => nodes.find((n) => Math.hypot(n.x - x, n.y - y) < Math.max(n.w, w) * 0.75);
    const put = (n, r, s) => { if (!n.at.some((q) => q.r === r && Math.abs(q.s - s) < (r.w + n.w))) n.at.push({ r, s }); n.w = Math.max(n.w, r.w); };
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) { const A = rs[i], B = rs[j]; if (apartBy(A, B, (A.w + B.w) * 0.1)) continue; const got = [];
      const add = (x, y, sa, sb) => { if (got.some((g) => Math.hypot(g[0] - x, g[1] - y) < (A.w + B.w) * 0.6) || apart(A, B, x, y) || together(A, B, sa)) return; got.push([x, y]); let n = near(x, y, Math.max(A.w, B.w)); if (!n) nodes.push(n = { x, y, w: 0, at: [] }); put(n, A, sa); put(n, B, sb); };
      for (const [P, O, sw] of [[A, B, 0], [B, A, 1]]) for (const s of [0, P.L]) { const p = s ? P.pts[P.pts.length - 1] : P.pts[0]; const r = nearest(O, p[0], p[1]); if (r.d < (A.w + B.w) * 0.02 + 1e-6) add(p[0], p[1], sw ? r.s : s, sw ? s : r.s); }
      crossAll(A, B, add); }
    for (const r of rs) r.ends = [0, r.L].map((s) => { const n = nodes.find((q) => q.at.some((a) => a.r === r && Math.abs(a.s - s) < r.w * 0.05 + 1e-6)); if (!n) return 'round'; return n.at.some((a) => a.r !== r && a.s > a.r.w * 0.3 && a.s < a.r.L - a.r.w * 0.3) ? 'flat' : 'round'; });
    return { roads: rs, nodes };
  };

  const trace = (ctx, pts) => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); };
  const line = (ctx, pts, style, w) => { if (pts.length < 2) return; trace(ctx, pts); ctx.strokeStyle = style; ctx.lineWidth = w; ctx.lineCap = 'butt'; ctx.setLineDash([]); ctx.stroke(); };
  const area = (ctx, pts, style) => { trace(ctx, pts); ctx.closePath(); ctx.fillStyle = style; ctx.fill(); };
  const dense = (pts, step) => { const P = []; pts.forEach((p, i) => { if (i) { const a = pts[i - 1], n = Math.min(400, Math.ceil(Math.hypot(p[0] - a[0], p[1] - a[1]) / step)); for (let k = 1; k < n; k++) P.push([a[0] + (p[0] - a[0]) * k / n, a[1] + (p[1] - a[1]) * k / n]); } P.push(p); }); return P; };
  // a road that changes width, as one shape. extra = how much wider than its surface
  const ribbon = (ctx, r, style, extra) => {
    const P = dense(r.pts, r.w * 3);
    const hi = [], lo = []; P.forEach((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, h = r.wAt(p[0], p[1]) * (1 + extra / r.w) / 2, nx = -(b[1] - a[1]) / l * h, ny = (b[0] - a[0]) / l * h; hi.push([p[0] + nx, p[1] + ny]); lo.push([p[0] - nx, p[1] - ny]); }); area(ctx, hi.concat(lo.reverse()), style);
  };
  // the wear on a road that changes width, in pieces of about the same width
  const worn = (ctx, r, pts) => { let cur = [], w0 = 0; const flush = () => { if (cur.length > 1) r.detail(ctx, cur, w0); }; for (const p of dense(pts, r.w * 3)) { const w = r.wAt(p[0], p[1]); if (!cur.length) w0 = w; cur.push(p); if (Math.abs(w / w0 - 1) > 0.08) { flush(); cur = [p]; w0 = w; } } flush(); };
  const strip = (ctx, r, style, w) => { if (r.wAt) ribbon(ctx, r, style, w - r.w); else line(ctx, r.pts, style, w); r.ends.forEach((k, i) => { if (k !== 'round') return; const p = i ? r.pts[r.pts.length - 1] : r.pts[0]; ctx.beginPath(); ctx.arc(p[0], p[1], (r.wAt ? r.wAt(p[0], p[1]) / r.w : 1) * w / 2, 0, TAU); ctx.fillStyle = style; ctx.fill(); }); };
  const bigger = (a, b) => (a.beats && a.beats.includes(b.id) ? true : b.beats && b.beats.includes(a.id) ? false : (a.rank - b.rank || a.w - b.w || (a.id < b.id ? 1 : -1)) > 0);

  // the arms of a junction: each road leaving it, with both edges sampled outward
  const armsOf = (n) => {
    const wMax = Math.max(...n.at.map((q) => q.r.w)), arms = []; n.main = n.at.reduce((m, q) => (!m || bigger(q.r, m) ? q.r : m), null);
    for (const { r, s } of n.at) for (const dir of [-1, 1]) { const room = dir > 0 ? r.L - s : s; if (room < wMax * 0.55) continue; const q = at(r, s + dir * Math.min(room, wMax * 1.1)); arms.push({ r, s, dir, room, a: Math.atan2(q[1] - n.y, q[0] - n.x), hw: () => r.w / 2 }); }
    arms.sort((p, q) => p.a - q.a);
    if (arms.length === 2 && arms[0].r !== arms[1].r) { const gap = Math.abs(arms[1].a - arms[0].a), g = Math.min(gap, TAU - gap); const [N, W] = arms[0].r.w < arms[1].r.w ? arms : [arms[1], arms[0]]; const a = W.r.w / 2, b = N.r.w / 2;
      if (g > 1.6 && a > b * 1.05) { const len = Math.min(N.room * 0.7, a * 1.6 + (a - b) * 4); N.taper = len; N.hw = (d) => { const t = U.clamp(d / len, 0, 1); return a + (b - a) * t * t * (3 - 2 * t); }; } }
    for (const A of arms) { const far = Math.min(A.room, wMax * 5), back = -wMax * 0.8, m = 34, w = A.r.w; A.D = []; A.lo = []; A.hi = []; A.far = far; for (let i = 0; i <= m; i++) { const d = back + (far - back) * i / m, h = w * 0.3; const p = at(A.r, A.s + A.dir * d), u = at(A.r, A.s + A.dir * (d - h)), v = at(A.r, A.s + A.dir * (d + h)); const l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1, nx = -(v[1] - u[1]) / l, ny = (v[0] - u[0]) / l, k = A.hw(Math.max(0, d)); A.D.push(d); A.hi.push([p[0] + nx * k, p[1] + ny * k]); A.lo.push([p[0] - nx * k, p[1] - ny * k]); } }
    return arms;
  };
  const along = (A, E, d) => { const m = A.D.length - 1, f = U.clamp((d - A.D[0]) / (A.D[m] - A.D[0]) * m, 0, m), i = Math.min(m - 1, Math.floor(f)), t = f - i; return [E[i][0] + (E[i + 1][0] - E[i][0]) * t, E[i][1] + (E[i + 1][1] - E[i][1]) * t]; };
  const toward = (p, q, k) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
  // the rounded corner between two neighbouring arms
  const corner = (A, B) => {
    let gap = B.a - A.a; if (gap <= 0) gap += TAU; if (gap > 3.02 || gap < 0.12 || (A.r === B.r && A.s === B.s)) return null; let X = null;
    for (let i = 1; i < A.hi.length; i++) for (let j = 1; j < B.lo.length; j++) { const q = G.segIntersect(A.hi[i - 1], A.hi[i], B.lo[j - 1], B.lo[j]); if (!q) continue; const da = A.D[i - 1] + q[2] * (A.D[i] - A.D[i - 1]), db = B.D[j - 1] + q[3] * (B.D[j] - B.D[j - 1]); if (!X || da + db > X.da + X.db) X = { p: [q[0], q[1]], da, db }; }
    if (!X) return null; const w = Math.min(A.r.w, B.r.w); const t = U.clamp(w * 0.75 / Math.tan(gap / 2), w * 0.25, w * 1.7); const ta = Math.min(t, A.far - X.da), tb = Math.min(t, B.far - X.db); if (ta < w * 0.05 || tb < w * 0.05) return null;
    const a = along(A, A.hi, X.da + ta), b = along(B, B.lo, X.db + tb); const curve = []; for (let i = 0; i <= 12; i++) { const u = i / 12, v = 1 - u; curve.push([v * v * a[0] + 2 * u * v * X.p[0] + u * u * b[0], v * v * a[1] + 2 * u * v * X.p[1] + u * u * b[1]]); }
    // the patch reaches a little way under both roads so no seam shows
    const inA = [], inB = []; for (let i = 0; i <= 6; i++) { const da = X.da + ta * (1 - i / 6), db = X.db + tb * i / 6; inA.push(toward(along(A, A.hi, da), along(A, A.lo, da), 0.08)); inB.push(toward(along(B, B.lo, db), along(B, B.hi, db), 0.08)); }
    return { A, B, curve, patch: curve.concat(inB.reverse(), inA.reverse()) };
  };
  // a smaller road's surface turns into the main road's as it arrives
  const blendOf = (ctx, n, A) => { const M = n.main, r = A.r; if (r === M || r.fill === M.fill) return null; const len = Math.min(A.room, M.w * 0.5 + r.w * 1.8), p = at(r, A.s), q = at(r, A.s + A.dir * len); const g = ctx.createLinearGradient(p[0], p[1], q[0], q[1]); g.addColorStop(0, M.fill); g.addColorStop(U.clamp(M.w * 0.55 / len, 0, 0.8), M.fill); g.addColorStop(1, r.fill); return { g, len }; };

  // the part of the map this canvas is showing
  const shown = (ctx) => { const m = ctx.getTransform().inverse(), W = ctx.canvas.width, H = ctx.canvas.height, c = [[0, 0], [W, 0], [0, H], [W, H]].map(([x, y]) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]); return { x0: Math.min(...c.map((p) => p[0])), x1: Math.max(...c.map((p) => p[0])), y0: Math.min(...c.map((p) => p[1])), y1: Math.max(...c.map((p) => p[1])) }; };
  const draw = (ctx, net, z) => {
    const view = shown(ctx); const seen = (b, m) => !(b[0] - m > view.x1 || b[2] + m < view.x0 || b[1] - m > view.y1 || b[3] + m < view.y0);
    const R = net.roads.filter((r) => seen(r.box, r.w * 2)).sort((a, b) => (bigger(a, b) ? 1 : -1)); if (!R.length) return; ctx.save(); ctx.lineJoin = 'round';
    const S = R.filter((r) => !r.thin), corners = [], tapers = [], blends = new Map(), gaps = new Map();
    for (const n of net.nodes) { if (n.w * z < 2.5 || !seen([n.x, n.y, n.x, n.y], n.w * 6)) continue; const solid = { x: n.x, y: n.y, at: n.at.filter((q) => !q.r.thin) }; if (new Set(solid.at.map((q) => q.r)).size < 2 || solid.at.some((q) => q.r.wAt && Math.abs(q.r.wAt(n.x, n.y) / q.r.w - 1) > 0.06)) continue; const arms = armsOf(solid);
      for (const A of arms) { const b = blendOf(ctx, solid, A); if (b) { A.blend = b; (blends.get(A.r) || blends.set(A.r, []).get(A.r)).push(A); } if (A.taper) tapers.push(A); }
      arms.forEach((A, i) => { const B = arms[(i + 1) % arms.length]; if (A !== B) { const c = corner(A, B); if (c) corners.push(c); } });
      if (arms.length > 2) for (const q of solid.at) if (q.r !== solid.main || q.s < q.r.w || q.s > q.r.L - q.r.w) (gaps.get(q.r) || gaps.set(q.r, []).get(q.r)).push([q.s - solid.main.w * 0.6 - q.r.w * 0.35, q.s + solid.main.w * 0.6 + q.r.w * 0.35]); }
    const taperShape = (A, x) => { const hi = [], lo = [], m = 14; for (let i = 0; i <= m; i++) { const d = A.taper * i / m, a = along(A, A.hi, d), b = along(A, A.lo, d), k = x / (Math.hypot(a[0] - b[0], a[1] - b[1]) || 1); hi.push(toward(b, a, 1 + k)); lo.push(toward(a, b, 1 + k)); } return hi.concat(lo.reverse()); };
    for (const r of R) if (r.sel) strip(ctx, r, 'rgba(212,160,23,0.55)', r.w + 9 / z);
    for (const r of R) if (r.under) r.under(ctx, r.pts); for (const r of R) if (r.thin) r.thin(ctx, r.pts);
    for (const n of net.nodes) for (const q of n.at) if (q.r.stub) line(ctx, slice(q.r, q.s - q.r.w * 2, q.s + q.r.w * 2), q.r.fill, q.r.stub); // dashes run solid where they meet
    for (const r of S) strip(ctx, r, r.edge, r.w + r.e * 2); for (const A of tapers) area(ctx, taperShape(A, A.r.e), A.r.edge);
    for (const c of corners) { const e = Math.min(c.A.r.e, c.B.r.e), a = c.curve[0], b = c.curve[12]; let st = c.A.r.edge; if (st !== c.B.r.edge) { st = ctx.createLinearGradient(a[0], a[1], b[0], b[1]); st.addColorStop(0, c.A.r.edge); st.addColorStop(1, c.B.r.edge); } line(ctx, c.curve, st, e * 2); }
    for (const r of S) { strip(ctx, r, r.fill, r.w); for (const A of tapers) if (A.r === r) area(ctx, taperShape(A, 0), A.blend ? A.blend.g : r.fill); for (const A of blends.get(r) || []) if (!A.taper) line(ctx, A.dir > 0 ? slice(r, A.s, A.s + A.blend.len) : slice(r, A.s - A.blend.len, A.s), A.blend.g, r.w); }
    for (const c of corners) { const lesser = bigger(c.A.r, c.B.r) ? c.B : c.A; area(ctx, c.patch, lesser.blend ? lesser.blend.g : lesser.r.fill); }
    for (const r of S) { if (!r.detail) continue; const wear = (p) => (r.wAt ? worn(ctx, r, p) : r.detail(ctx, p)); let from = 0; for (const [a, b] of (gaps.get(r) || []).sort((p, q) => p[0] - q[0])) { if (a > from) wear(slice(r, from, a)); from = Math.max(from, b); } if (from < r.L) wear(from ? slice(r, from, r.L) : r.pts); }
    ctx.setLineDash([]); ctx.restore();
  };

  // where the end of a road should click to while it is dragged: the end of another road first, then anywhere along it
  const snap = (x, y, others, reach, w) => { let best = null; for (const o of others) { const r = { pts: o.pts, w: o.w }; if (r.pts.length < 2) continue; measure(r); const lim = reach, endLim = Math.max(reach, w ? (w + o.w) * 0.6 : 0); if (x < r.box[0] - endLim || x > r.box[2] + endLim || y < r.box[1] - endLim || y > r.box[3] + endLim) continue; const n = nearest(r, x, y); if (n.d < lim && (!best || n.d < best.d)) best = { d: n.d, p: at(r, n.s), id: o.id }; for (const e of [r.pts[0], r.pts[r.pts.length - 1]]) { const d = Math.hypot(e[0] - x, e[1] - y); if (d < endLim && (!best || d - endLim < best.d)) best = { d: d - endLim, p: e.slice(0, 2), id: o.id }; } } return best; };
  MA.RoadNet = { build, draw, snap };
})(window.MA);
