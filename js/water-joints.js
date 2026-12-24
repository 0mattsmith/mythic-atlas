/* D&D Map Builder - where rivers meet.
   Two rivers that touch are drawn as two ribbons laid over each other. This file adds what makes them one piece of water:
   the rounded corners of land between them, and the ripple lines that follow those corners and never cross the water.
   It works from the distance to each river's edge, so any angle, any two widths and any number of rivers come out right.
   W.joints(world, list): one entry per meeting, for W.drawRivers in js/water.js. */
(function () {
  const MA = window.MA, W = MA.Water, U = MA.util, G = MA.geom; if (!W || !W.geom) return;
  const KEEP = new WeakMap(); const RIPPLE = 0.74;

  // the closed level line F = 0 as chains of points, on an n x m grid whose rim is above 0
  const levels = (F, n, m, x0, y0, st) => {
    const next = new Map(), pt = new Map(); const at = (a, b) => { const k = a * 4 + (b === a + 1 ? 0 : 1); if (!pt.has(k)) { const f = F[a] / (F[a] - F[b]), ax = a % n, ay = (a / n) | 0; pt.set(k, b === a + 1 ? [x0 + (ax + f) * st, y0 + ay * st] : [x0 + ax * st, y0 + (ay + f) * st]); } return k; };
    for (let y = 0; y < m - 1; y++) for (let x = 0; x < n - 1; x++) { const a = y * n + x, b = a + 1, c = b + n, d = a + n; const s = (F[a] < 0 ? 1 : 0) | (F[b] < 0 ? 2 : 0) | (F[c] < 0 ? 4 : 0) | (F[d] < 0 ? 8 : 0); if (!s || s === 15) continue; const T = () => at(a, b), R = () => at(b, c), B = () => at(d, c), L = () => at(a, d); const go = (p, q) => next.set(p, q);
      if (s === 1) go(L(), T()); else if (s === 2) go(T(), R()); else if (s === 3) go(L(), R()); else if (s === 4) go(R(), B()); else if (s === 5) { go(L(), T()); go(R(), B()); } else if (s === 6) go(T(), B()); else if (s === 7) go(L(), B()); else if (s === 8) go(B(), L()); else if (s === 9) go(B(), T()); else if (s === 10) { go(T(), R()); go(B(), L()); } else if (s === 11) go(B(), R()); else if (s === 12) go(R(), L()); else if (s === 13) go(R(), T()); else go(T(), L()); }
    const out = []; while (next.size) { const s = next.keys().next().value; const l = [pt.get(s)]; let k = next.get(s); next.delete(s); while (k !== undefined && k !== s) { l.push(pt.get(k)); const q = next.get(k); next.delete(k); k = q; } if (l.length > 2) out.push(l); } return out;
  };

  // the parts of each river within a box, with the half width at every point; an end that runs into another river closes to a point
  const near = (r, bx) => { const g = r.g, P = g.P, m = W.meets && W.meets(r.ln), s = []; const wide = W.riverWidth(r.ln), pad = wide * 2 + 1.5; for (let i = 0; i < P.length; i++) { const p = P[i]; let h = wide * W.riverWide(r.ln, g.cum[i] / g.L) / 2; if (p[0] < bx[0] - pad || p[0] > bx[2] + pad || p[1] < bx[1] - pad || p[1] > bx[3] + pad) { if (s.length && s[s.length - 1]) s.push(null); continue; } let k = 1; if (m && m.end) k = Math.min(k, (g.L - g.cum[i]) / h); if (m && m.start) k = Math.min(k, g.cum[i] / h); if (k < 1) h *= Math.sqrt(Math.max(0.02, 1 - (1 - k) * (1 - k))); s.push([p[0], p[1], h, g.N[i][0], g.N[i][1]]); } return s; };
  const seg = (x, y, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, t = U.clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1e-9), 0, 1); return Math.hypot(x - ax - dx * t, y - ay - dy * t); };
  const inTri = (x, y, ax, ay, bx, by, cx, cy) => { const a = (bx - ax) * (y - ay) - (by - ay) * (x - ax), b = (cx - bx) * (y - by) - (cy - by) * (x - bx), c = (ax - cx) * (y - cy) - (ay - cy) * (x - cx); return (a >= 0 && b >= 0 && c >= 0) || (a <= 0 && b <= 0 && c <= 0); };
  // close to the edge the distance is taken from the very bank that is drawn, which on a bend is not quite the same as from the middle
  const toBank = (s, at, x, y, k, m) => {
    let e = 9, inn = false; for (let i = Math.max(1, at - 7); i <= Math.min(s.length - 1, at + 7); i++) { const p = s[i - 1], q = s[i]; if (!p || !q) continue; const a = p[2] * k, b = q[2] * k, ax = p[0] + p[3] * a, ay = p[1] + p[4] * a, bx = q[0] + q[3] * b, by = q[1] + q[4] * b, cx = q[0] - q[3] * b, cy = q[1] - q[4] * b, dx = p[0] - p[3] * a, dy = p[1] - p[4] * a; e = Math.min(e, seg(x, y, ax, ay, bx, by), seg(x, y, cx, cy, dx, dy)); if (!inn) inn = inTri(x, y, ax, ay, bx, by, cx, cy) || inTri(x, y, ax, ay, cx, cy, dx, dy); }
    if (e > 1) return m; const v = inn ? -e : e, f = U.clamp((0.2 - Math.abs(m)) / 0.08, 0, 1); return m + (v - m) * f;
  };

  // every place two of these rivers touch: { a, b, x, y }
  const meetings = (list) => {
    const out = [], one = []; for (const r of list) if (!one.some((q) => q.ln === r.ln)) one.push(r);
    for (let i = 0; i < one.length; i++) for (let j = i + 1; j < one.length; j++) { const a = one[i], b = one[j], g = a.g, o = b.g, wa = W.riverWidth(a.ln) * 1.5, wb = W.riverWidth(b.ln) * 1.5, pad = wa + wb; if (a.ln.channelOf || b.ln.channelOf || g.x1 + pad < o.x0 || o.x1 + pad < g.x0 || g.y1 + pad < o.y0 || o.y1 + pad < g.y0) continue;
      let run = null; const done = () => { if (run) out.push({ a, b, box: run }); run = null; };
      for (let p = 0; p < g.P.length; p++) { const [x, y] = g.P[p]; let hit = false; if (x > o.x0 - pad && x < o.x1 + pad && y > o.y0 - pad && y < o.y1 + pad) { const ha = W.riverWidth(a.ln) * W.riverWide(a.ln, g.cum[p] / g.L) / 2; for (let q = 0; q < o.P.length; q++) { const d = Math.hypot(o.P[q][0] - x, o.P[q][1] - y); if (d > pad) { q += Math.max(0, Math.floor((d - pad) / 0.4) - 1); continue; } if (d < ha + W.riverWidth(b.ln) * W.riverWide(b.ln, o.cum[q] / o.L) / 2) { hit = true; break; } } } if (hit) { if (!run) run = [x, y, x, y]; run = [Math.min(run[0], x), Math.min(run[1], y), Math.max(run[2], x), Math.max(run[3], y)]; } else done(); } done(); }
    // meetings that share ground are worked out together
    const groups = []; for (const m of out) { const k = (W.riverWidth(m.a.ln) + W.riverWidth(m.b.ln)) * 0.9 + 0.3; let g = { rs: new Set([m.a, m.b]), box: [m.box[0] - k, m.box[1] - k, m.box[2] + k, m.box[3] + k] }; for (let i = 0; i < groups.length; i++) { const o = groups[i]; if (o.box[0] < g.box[2] && g.box[0] < o.box[2] && o.box[1] < g.box[3] && g.box[1] < o.box[3]) { for (const r of o.rs) g.rs.add(r); g.box = [Math.min(o.box[0], g.box[0]), Math.min(o.box[1], g.box[1]), Math.max(o.box[2], g.box[2]), Math.max(o.box[3], g.box[3])]; groups.splice(i, 1); i = -1; } } groups.push(g); }
    return groups;
  };

  const build = (world, rs, box, rough) => {
    const S = W.shoreOf(world), parts = rs.map((r) => near(r, box)); const thin = Math.min(...rs.map((r, i) => Math.max(0.03, ...parts[i].map((p) => (p ? p[2] : 0))))); const round = U.clamp(thin * 2.4, 0.12, 1.8);
    const w = box[2] - box[0], h = box[3] - box[1], st = Math.max(Math.max(w, h) / 200, Math.min(0.06, thin / 5)) * (rough ? 2 : 1), n = Math.ceil(w / st) + 3, m = Math.ceil(h / st) + 3, N = n * m, x0 = box[0] - st, y0 = box[1] - st;
    // for each river and every sample: the distance from its middle, its half width there and which stretch is the nearest
    const near1 = parts.map((s) => { const D = new Float32Array(N).fill(9), H = new Float32Array(N), I = new Int16Array(N); for (let i = 1; i < s.length; i++) { const p = s[i - 1], q = s[i]; if (!p || !q) continue; const r = Math.max(p[2], q[2]) + round + 0.3, dx = q[0] - p[0], dy = q[1] - p[1], l2 = dx * dx + dy * dy || 1e-9; const ax = Math.max(1, Math.floor((Math.min(p[0], q[0]) - r - x0) / st)), bx = Math.min(n - 2, Math.ceil((Math.max(p[0], q[0]) + r - x0) / st)), ay = Math.max(1, Math.floor((Math.min(p[1], q[1]) - r - y0) / st)), by = Math.min(m - 2, Math.ceil((Math.max(p[1], q[1]) + r - y0) / st)); for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) { const X = x0 + x * st - p[0], Y = y0 + y * st - p[1], t = Math.max(0, Math.min(1, (X * dx + Y * dy) / l2)), ex = X - dx * t, ey = Y - dy * t, d = Math.sqrt(ex * ex + ey * ey), hw = p[2] + (q[2] - p[2]) * t, c = y * n + x; if (d - hw < D[c] - H[c]) { D[c] = d; H[c] = hw; I[c] = i; } } } return { D, H, I }; });
    const dry = new Uint8Array(N); for (let y = 1; y < m - 1; y++) for (let x = 1; x < n - 1; x++) dry[y * n + x] = S.wet(x0 + x * st, y0 + y * st) ? 0 : 1;
    // H: the water as the rivers draw it; F: the same with its corners rounded
    const cache = new Map(); const grid = (k) => {
      const id = k.toFixed(3); let c = cache.get(id); if (c) return c; const H = new Float32Array(N).fill(9), F = new Float32Array(N).fill(9), full = k < 1 ? grid(1).D : null, D = new Float32Array(N).fill(9), R = round * (1 + (1 - k) * 5);
      for (let y = 1; y < m - 1; y++) for (let x = 1; x < n - 1; x++) { const i = y * n + x; let a = 9, b = 9, pa = -1, pb = -1; for (let q = 0; q < parts.length; q++) { const z = near1[q], d = z.D[i] - z.H[i] * k; if (d < a) { b = a; pb = pa; a = d; pa = q; } else if (d < b) { b = d; pb = q; } } if (pb >= 0 && b - a < R + 0.25 && a > -0.25 && a < 0.25) { const X = x0 + x * st, Y = y0 + y * st; if (a < 0.2 && a > -0.2) a = toBank(parts[pa], near1[pa].I[i], X, Y, k, a); if (b < 0.2 && b > -0.2) b = toBank(parts[pb], near1[pb].I[i], X, Y, k, b); if (b < a) { const t = a; a = b; b = t; } }
        const q = Math.max(0, R - (b - a)), edge = Math.min(x - 1, y - 1, n - 2 - x, m - 2 - y) * st / 0.4; let f = a - q * q / R / 4 * Math.max(0, Math.min(1, edge)); if (full) { const e = full[i]; f = Math.min(a, Math.max(f, e + (1 - k) * thin * 0.45), b - a < round * 0.8 ? e + (1 - k) * thin * 1.6 : 9); } H[i] = a; D[i] = f; F[i] = dry[i] ? f : 9; }
      c = { H, F, D }; cache.set(id, c); return c; };
    const read = (A, x, y) => { const u = (x - x0) / st, v = (y - y0) / st, a = u | 0, b = v | 0; if (a < 0 || b < 0 || a >= n - 1 || b >= m - 1) return 9; const fx = u - a, fy = v - b, c = b * n + a; return (A[c] * (1 - fx) + A[c + 1] * fx) * (1 - fy) + (A[c + n] * (1 - fx) + A[c + n + 1] * fx) * fy; };
    const path = (lines) => { const p = new Path2D(); for (const l of lines) l.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); return p; }; const off = (H, q) => { const v = read(H, q[0], q[1]); return v > 0.004 && v < 5 && q[0] > x0 + st * 2.1 && q[1] > y0 + st * 2.1 && q[0] < x0 + (n - 3.1) * st && q[1] < y0 + (m - 3.1) * st; };
    // the rounded line at a level, only where it leaves the rivers' own edges
    const corners = (k, raw) => { const { F, H } = grid(k), out = []; for (const l of levels(F, n, m, x0, y0, st)) { const on = l.map((q) => off(H, q) && !S.wet(q[0], q[1]) && (k === 1 || read(grid(1).D, q[0], q[1]) > (k - 1) * thin * 1.5)); /* no line runs out into the middle of the water */ const s = on.indexOf(false); if (s < 0) { out.push(l.concat([l[0]])); continue; } let run = null; for (let i = 1; i <= l.length; i++) { const j = (s + i) % l.length; if (on[j]) { if (!run) run = [l[(j + l.length - 1) % l.length]]; run.push(l[j]); } else if (run) { run.push(l[j]); if (run.length > 3) out.push(run); run = null; } } } return raw ? out : path(out); };
    const patch = (k) => { const { H, F } = grid(k), G = new Float32Array(N), lap = st * 1.2; for (let i = 0; i < N; i++) G[i] = Math.max(F[i], -H[i] - lap) || 1e-6; return levels(G, n, m, x0, y0, st).filter((l) => l.some((q) => off(H, q))); };
    const fills = new Map(); const fill = (k) => { const id = k.toFixed(3); if (!fills.has(id)) fills.set(id, path(patch(k))); return fills.get(id); };
    const RF = grid(RIPPLE).F; return { box, shapes: () => patch(1), edges: () => corners(1, true), bank: corners(1), ripple: corners(RIPPLE), fill, inside: (x, y) => read(RF, x, y) < -0.012 };
  };

  const known = (world) => {
    W.flows(world); const key = W.flowKey(); let K = KEEP.get(world); if (!K) KEEP.set(world, (K = { key: '', at: [], made: new Map() }));
    if (K.key !== key) { K.at = meetings(world.lines.filter((l) => l.kind === 'river' && l.points && l.points.length > 1).map((ln) => ({ ln, g: W.geom(ln) }))).map((g) => { const rs = [...g.rs]; return { rs, box: g.box, sig: g.box.map((v) => v.toFixed(3)).join() + (world.water && world.water.ver) + rs.map((r) => r.ln.id + ':' + near(r, g.box).map((p) => (p ? ((p[0] * 7 + p[1] * 13 + p[2] * 29) % 97).toFixed(3) : '')).join()).join('|') }; }); const keep = new Set(K.at.map((g) => g.sig)); for (const s of [...K.made.keys()]) if (!keep.has(s)) K.made.delete(s); K.key = key; }
    return K; };
  const made = (world, K, g, rough) => { let j = K.made.get(g.sig); if (!j || (j.rough && !rough)) { try { j = build(world, g.rs, g.box, rough); j.rough = rough; K.made.set(g.sig, j); } catch (e) { console.error(e); return null; } } return j; };
  // the rounded corners as shapes on the map, for plans of settlements and the 3D world: { line: the largest river there, points }
  // or, for the bank along them, { line, edge }
  W.corners = (world, box) => { if (typeof Path2D === 'undefined' || !W.flows) return []; const K = known(world), out = []; for (const g of K.at) { const b = g.box; if (box && (b[2] < box[0] || b[0] > box[2] || b[3] < box[1] || b[1] > box[3])) continue; const j = made(world, K, g, false); if (!j) continue; if (!j.list) { const ln = g.rs.reduce((a, c) => (W.riverWidth(c.ln) > W.riverWidth(a.ln) ? c : a)).ln.id; const size = (p) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return Math.abs(a / 2); }; j.list = j.shapes().filter((p) => p.length > 3 && size(p) > 0.004).map((points) => ({ line: ln, points: G.simplify(points, 0.006) })).filter((c) => c.points.length > 2); j.rims = j.edges().map((edge) => ({ line: ln, edge: G.simplify(edge, 0.006) })); } out.push(...j.list, ...j.rims); } return out; };
  W.joints = (world, list, vb) => {
    if (typeof Path2D === 'undefined' || list.length < 2 || !W.flows) return []; const rough = !!(MA.app && MA.app._pointerDown); /* quicker while something is being dragged */ const K = known(world);
    const out = []; for (const g of K.at) { const b = g.box; if (vb && (b[2] < vb.x0 || b[0] > vb.x1 || b[3] < vb.y0 || b[1] > vb.y1)) continue; const rs = list.filter((r) => g.rs.some((q) => q.ln === r.ln)); if (new Set(rs.map((r) => r.ln)).size < 2) continue; const r = rs.reduce((a, c) => (c.wd > a.wd ? c : a)); if (r.px < 5) continue; // too small to see
      const j = made(world, K, g, rough); if (!j) continue;
      out.push({ r, x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, bank: j.bank, ripple: j.ripple, fill: j.fill, has: (ln) => g.rs.some((q) => q.ln === ln), inside: (ln, x, y) => x > b[0] && y > b[1] && x < b[2] && y < b[3] && j.inside(x, y) }); } // the look comes from the largest river there
    return out;
  };
})();
