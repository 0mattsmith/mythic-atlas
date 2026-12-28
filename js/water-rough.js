/* D&D Map Builder - rough, weathered river banks.
   line.water.bank.rough (0 to 1, missing = none) makes each bank of a river wander in and out by itself, so the outline is
   uneven and the width varies, as if painted with the brush. Nothing else is saved: the shape comes from the river's id and
   the distance along it, so it stays the same when the river is opened again and only moves with the river.
   Two banks that wander apart are the same as a middle line that shifts and a width that changes. So this file shifts the
   course (W.geom(line).P) and gives a factor for the width (W.unevenAt, used by W.riverWide), and everything that asks for
   those follows by itself: the map, joins, mouths, stones, plans of settlements and 3D. After that g.cum still measures
   along the calm course (g.C), so do not work it out again from P.
   - W.roughen(world, lines): called at the end of W.flows, once every river has its final course
   - W.ownCourse(line): the same for a river that exists only in the plan of a settlement, in feet
   Seas, lakes, ponds and painted rivers have the same setting (body.bank.rough). They have no course, so near their shore the
   whole map is asked about a point that is shifted a little: W.fray(field, x, y). W.shoreOf does that for everyone, and
   frayPass does it for the painted map, so all of them show one shoreline. The paint itself is never changed.
   - W.frayField(world): how rough the shore is in every cell, or null when no water on the map is
   - W.ringsOf(poly): the outline (and islands) of water in a plan, roughened where it exists only in that plan */
(function () {
  const MA = window.MA, W = MA.Water, U = MA.util, G = MA.geom, UI = MA.ui; if (!W || !W.geom || !W.flows) return;
  const WE = MA.WorldEditor.prototype, TE = MA.TownEditor.prototype; const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, (...b) => base.apply(this, b), ...a); }; };
  const flows = (o) => !!o && !!o.points && /^(river|stream)$/.test(W.typeOf(o)); const set = (o) => U.clamp(+((W.rec(o).bank || {}).rough) || 0, 0, 1); const area = W.isArea = (o) => !!o && (!o.points ? !!W.TYPES[o.type] && o.id != null : o.kind === 'water' && !o.worldRiver); // a body, or its shape in a plan
  const amountOf = W.roughness = (o) => ((flows(o) && !o.channelOf) || area(o) ? set(o) : 0);

  // ---------------------------------------------------------------- the shape
  // one bank at a distance along the river, about -1 .. 1: broad bays, smaller bites and a jagged edge
  const wave = (x, seed, soft) => { const i = Math.floor(x), f = x - i, t = soft ? f * f * (3 - 2 * f) : f; return (U.hash2(i, seed, 51) * (1 - t) + U.hash2(i + 1, seed, 51) * t) * 2 - 1; };
  const bank = (u, seed) => 0.6 * wave(u / 1.3, seed, true) + 0.52 * wave(u / 0.5, seed + 101, false) + 0.42 * wave(u / 0.2, seed + 202, false);
  // g: { P, N, cum, L }, wd: the river's width, half(d): its half width at a distance, ends: which ends run into another river
  const uneven = (g, wd, half, amount, seed, ends, from = 0) => {
    const step = U.clamp(wd * 0.085, g.L / 6000, 1e9), P = [], N = [], cum = [], C = [], K = [], S = []; const push = (i, f) => { const a = g.P[i], b = g.P[Math.min(i + 1, g.P.length - 1)], m = g.N[i], q = g.N[Math.min(i + 1, g.N.length - 1)], d = g.cum[i] + ((g.cum[i + 1] || g.cum[i]) - g.cum[i]) * f; let nx = m[0] + (q[0] - m[0]) * f, ny = m[1] + (q[1] - m[1]) * f; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      const h = Math.max(1e-6, half(d)), end = Math.min(ends.start ? d / wd : 9, ends.end ? (g.L - d) / wd : 9), calm = U.clamp(end - 0.4, 0, 1), tip = U.clamp(Math.min(d, g.L - d) / (wd * 0.8), 0, 1), size = amount * 0.98 * Math.min(h, wd * 0.6) * calm; const u = bank((d + from) / wd, seed) * size, v = bank((d + from) / wd + 37.3, seed + 7) * size;
      const x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f, s = (u - v) / 2 * tip; C.push([x, y]); P.push([x + nx * s, y + ny * s]); N.push([nx, ny]); cum.push(d); S.push(s); K.push(Math.max(0.35, 1 + (u + v) / 2 / h)); };
    for (let i = 0; i < g.P.length - 1; i++) { const n = Math.max(1, Math.ceil((g.cum[i + 1] - g.cum[i]) / step)); for (let k = 0; k < n; k++) push(i, k / n); } push(g.P.length - 1, 0); return { P, N, cum, C, K, S };
  };
  // how far a point is from the middle of the water, measured across the river as its banks are drawn (not to the nearest zigzag of the middle line)
  const offAt = (g) => (x, y, i, far) => {
    const a = g.C[i - 1], b = g.C[i], dx = b[0] - a[0], dy = b[1] - a[1], px = x - a[0], py = y - a[1]; if (Math.abs(px) > far || Math.abs(py) > far) return 1e9;
    const f = U.clamp((px * dx + py * dy) / (dx * dx + dy * dy || 1e-12), 0, 1), m = g.N[i - 1], n = g.N[i], s = g.S[i - 1] * (1 - f) + g.S[i] * f; const nx = m[0] * (1 - f) + n[0] * f, ny = m[1] * (1 - f) + n[1] * f, qx = px - dx * f, qy = py - dy * f; return Math.hypot(qx * nx + qy * ny - s, (qx * ny - qy * nx) * 2.5); }; // a wide spot a little further along does not count for this one
  // how much wider or narrower than its calm self the river is at t
  W.unevenAt = (ln, t) => { const g = W.geom(ln), K = g.K; if (!K) return 1; const at = t * g.L, c = g.cum; let a = 0, b = c.length - 1; if (at <= 0) return K[0]; if (at >= c[b]) return K[b]; while (b - a > 1) { const m = (a + b) >> 1; if (c[m] <= at) a = m; else b = m; } return K[a] + (K[b] - K[a]) * (at - c[a]) / ((c[b] - c[a]) || 1); };
  W.roughen = (world, lines) => { for (const ln of lines) { const a = amountOf(ln); if (!a) continue; const g = W.geom(ln), wd = W.riverWidth(ln); if (g.K || !(g.L > 0.05)) continue; const q = uneven(g, wd, (d) => wd * W.riverWide(ln, d / g.L) / 2, a, U.hashStr(ln.id) % 9973, W.meets(ln) || {}); Object.assign(g, q); g.off = offAt(g); g.edge = g.runs = null; const pad = wd * 0.4; g.x0 -= pad; g.y0 -= pad; g.x1 += pad; g.y1 += pad; } };
  // both banks of a course as one closed shape. Points that a tight bend folds back into the water are left out
  W.outlineOf = (P, N, half, i0, i1) => { const side = (sg) => { const out = []; for (let i = i0; i <= i1; i++) { const h = half(i), x = P[i][0] + N[i][0] * h * sg, y = P[i][1] + N[i][1] * h * sg; let ok = true; for (const dir of [-1, 1]) { let run = 0; for (let j = i + dir; ok && j >= i0 && j <= i1; j += dir) { run += Math.hypot(P[j][0] - P[j - dir][0], P[j][1] - P[j - dir][1]); if (run > h * 3) break; if (Math.hypot(x - P[j][0], y - P[j][1]) < half(j) * 0.9) ok = false; } } if (ok) out.push([x, y]); } return out; }; return side(1).concat(side(-1).reverse()); };

  // ---------------------------------------------------------------- a river drawn in the plan of a settlement
  const OWN = new WeakMap();
  W.ownCourse = (l) => {
    const a = l.fromWorldRiver ? 0 : amountOf(l); if (!a || l.points.length < 2) return null; const w = l.width || 12, key = JSON.stringify([l.id, l.points, w, l.closed || 0, a, l.grain || 0]); const had = OWN.get(l); if (had && had.key === key) return had; const pts = G.curvePts(l.points, l.closed), P = []; pts.forEach((p, i) => { if (!i) { P.push(p.slice()); return; } const o = pts[i - 1], n = Math.max(1, Math.ceil(Math.hypot(p[0] - o[0], p[1] - o[1]) / (w * 0.35))); for (let k = 1; k <= n; k++) P.push([o[0] + (p[0] - o[0]) * k / n, o[1] + (p[1] - o[1]) * k / n]); }); if (P.length < 2) return null;
    const g = { P }; W.measure(g); const N = g.N.map((_, i) => { let x = 0, y = 0; for (let j = Math.max(0, i - 2); j <= Math.min(P.length - 1, i + 2); j++) { x += g.N[j][0]; y += g.N[j][1]; } const m = Math.hypot(x, y) || 1; return [x / m, y / m]; }); g.N = N; const q = uneven(g, w, () => w / 2, a, l.grain ? l.grain[0] : U.hashStr(l.id) % 9973, {}, l.grain ? l.grain[1] : 0); q.key = key; q.half = (i) => w / 2 * q.K[i]; q.points = W.outlineOf(q.P, q.N, q.half, 0, q.P.length - 1); OWN.set(l, q); return q;
  };

  // ---------------------------------------------------------------- seas, lakes, ponds and painted rivers
  // A: how rough (0..1), T: how wide the water is there in cells (up to 1.5, so narrow water keeps its course). Both fade out within two cells of the shore
  const FIELD = new WeakMap();
  W.frayField = (world) => {
    const wt = world.water; if (!wt || !(wt.mask instanceof Uint16Array)) return null; if (W.holding && HELD.now === W.holding && HELD.wt === wt) return HELD.f; const f = field(world, wt); HELD.now = W.holding; HELD.wt = wt; HELD.f = f; return f; // checked once while a picture is drawn (W.still)
  };
  const HELD = { now: 0, wt: null, f: null };
  const field = (world, wt) => {
    let key = '', any = null; for (const id in wt.bodies) { const b = wt.bodies[id], a = b.bank && b.bank.rough > 0 ? Math.pow(amountOf(b), 0.75) : 0; if (a) { key += id + ':' + a + ','; (any || (any = {}))[id] = a; } } if (!any) return null; key += wt.ver + ':' + (world.seed | 0); const had = FIELD.get(wt); if (had && had.key === key) return had;
    const w = world.W, h = world.H, N = w * h, M = wt.mask, A = new Float32Array(N), T = new Float32Array(N); const wetIn = (c) => { if (!M[c]) return 0; const b = W.fineBlock && W.fineBlock(world, c); return b ? b.wet / b.f.length : 1; };
    const shore = []; for (let c = 0; c < N; c++) { const a = any[M[c]]; if (!a) continue; const x = c % w, y = (c / w) | 0; let edge = !!(W.fineBlock && (W.fineBlock(world, c) || 0).wet < 576); for (let j = -1; j <= 1 && !edge; j++) for (let i = -1; i <= 1; i++) { const X = x + i, Y = y + j; if (X >= 0 && Y >= 0 && X < w && Y < h && M[Y * w + X] !== M[c]) { edge = true; break; } } if (edge) shore.push(c); }
    for (const c of shore) { const a = any[M[c]], x = c % w, y = (c / w) | 0; let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = x + i, Y = y + j; s += X < 0 || Y < 0 || X >= w || Y >= h ? 1 : wetIn(Y * w + X); } const t = Math.min(1.5, Math.max(0.03, s / 3)); for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const k = Y * w + X, m = Math.max(Math.abs(i), Math.abs(j)); if (M[k] && M[k] !== M[c] && !any[M[k]]) continue; /* water beside it that was left smooth stays smooth */ const v = m < 2 ? a : a * 0.5; if (v > A[k]) A[k] = v; if (!T[k] || t < T[k]) T[k] = t; } }
    const F = { key, A, T, w, h, s: (Math.abs(world.seed | 0) % 9973) + 1 }; FIELD.set(wt, F); return F;
  };
  // broad bays, smaller bites and a jagged edge: wavelength, furthest shift (cells), share of the width narrow water may use
  const WAVES = [[1.9, 0.9, 0.26, true], [0.8, 0.68, 0.38, false], [0.34, 0.33, 0.34, false], [0.14, 0.13, 0.18, false]], SHIFT = [0, 0];
  const shift = (x, y, a, t, seed) => {
    let dx = 0, dy = 0; for (let q = 0; q < 4; q++) { const [len, most, share, soft] = WAVES[q], size = a * Math.min(most, share * t) * 2; const u = x / len + 19.3 * q, v = y / len - 7.7 * q, i = Math.floor(u), j = Math.floor(v); let fx = u - i, fy = v - j; if (soft) { fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); }
      const s = seed + q * 2, w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy; dx += ((U.hash2(i, j, s) * w0 + U.hash2(i + 1, j, s) * w1 + U.hash2(i, j + 1, s) * w2 + U.hash2(i + 1, j + 1, s) * w3) - 0.5) * size; dy += ((U.hash2(i, j, s + 1) * w0 + U.hash2(i + 1, j, s + 1) * w1 + U.hash2(i, j + 1, s + 1) * w2 + U.hash2(i + 1, j + 1, s + 1) * w3) - 0.5) * size; }
    SHIFT[0] = x + dx; SHIFT[1] = y + dy; return SHIFT; };
  W.fray = (F, x, y) => { const w = F.w, h = F.h, cu = U.clamp(x - 0.5, 0, w - 1.001), cv = U.clamp(y - 0.5, 0, h - 1.001), i = cu | 0, j = cv | 0, k = j * w + i, A = F.A, T = F.T; const a0 = A[k], a1 = A[k + 1], a2 = A[k + w], a3 = A[k + w + 1]; if (!a0 && !a1 && !a2 && !a3) { SHIFT[0] = x; SHIFT[1] = y; return SHIFT; }
    const fx = cu - i, fy = cv - j, w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy; const n = (a0 ? w0 : 0) + (a1 ? w1 : 0) + (a2 ? w2 : 0) + (a3 ? w3 : 0) || 1; const r = shift(x, y, a0 * w0 + a1 * w1 + a2 * w2 + a3 * w3, (T[k] * w0 + T[k + 1] * w1 + T[k + w] * w2 + T[k + w + 1] * w3) / n, F.s); r[0] = U.clamp(r[0], 0, w - 0.001); r[1] = U.clamp(r[1], 0, h - 0.001); return r; };
  // the painted map (js/world-render.js): only the pixels near a rough shore are asked again
  W.frayPass = (R, px0, py0, rw, rh, V, TT, WAT) => {
    const world = R.world, F = W.frayField(world); if (!F) return; const SC = R.S, w = F.w, h = F.h, A = F.A, LAKE = MA.T.lake, Tr = world.terrain, S = W.shoreOf(world);
    for (let j = 0; j < rh; j++) { const y = (py0 + j + 0.5) / SC; if (y < 0 || y >= h) continue; const cv = Math.min(h - 2, Math.max(0, Math.floor(y - 0.5))); for (let i = 0; i < rw; i++) { const x = (px0 + i + 0.5) / SC; if (x < 0 || x >= w) continue; const k = cv * w + Math.min(w - 2, Math.max(0, Math.floor(x - 0.5))); if (!A[k] && !A[k + 1] && !A[k + w] && !A[k + w + 1]) continue;
      const q = W.fray(F, x, y), X = q[0], Y = q[1], at = j * rw + i, o = W.fineAt && W.fineAt(world, X, Y); let wet, sea; if (o) { wet = o.f <= 0; sea = o.sea; } else { sea = S.rawHeight(X, Y) <= 0; wet = sea || Tr[S.cell(X, Y)] === LAKE; }
      if (wet) { WAT[at] = 1; if (sea) V[at] = Math.min(V[at], -0.01); else { V[at] = Math.max(V[at], 0.01); TT[at] = LAKE; } } else { WAT[at] = 0; V[at] = Math.max(V[at], 0.01); if (TT[at] === LAKE) { const t = o ? o.t : Tr[S.cell(X, Y)]; TT[at] = t === LAKE ? MA.T.grass : t; } } } }
  }; // called from js/water-mouths.js, after the fine paint and before the mouths of rivers
  // no tree or hill is left standing in a bay
  wrap(MA.WorldRenderer.prototype, 'fineOk', function (base, g) { if (!base(g)) return false; const F = W.frayField(this.world); if (!F) return true; const k = U.clamp(Math.floor(g.y), 0, F.h - 1) * F.w + U.clamp(Math.floor(g.x), 0, F.w - 1); return !F.A[k] || !W.shoreOf(this.world).wet0(g.x, g.y); });
  // water that exists only in a plan, in feet. The world's own water comes with its rough shore already
  const RING = new WeakMap(); const grain = (o, ar, len) => { const wide = Math.abs(ar) / (len || 1), unit = U.clamp(wide * 0.9, 12, 90); return [U.hashStr(o.id) % 9973, unit, U.clamp(wide / unit, 0.1, 1.5)]; };
  W.grainOf = (o) => { let ar = 0, len = 0; const P = o.points; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; ar += p[0] * q[1] - q[0] * p[1]; len += Math.hypot(q[0] - p[0], q[1] - p[1]); } return grain(o, ar, len); };
  W.ringsOf = (o) => {
    const rings = [o.points].concat(W.holesOf(o)), a = o.fromWorld || o.worldBody ? 0 : Math.pow(amountOf(o), 0.75); if (!a) return rings.map((r) => MA.draw.smoothClosed(r, 2)); const key = JSON.stringify([rings, a]), had = RING.get(o); if (had && had.key === key) return had.out; let ar = 0, len = 0; const P = o.points; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; ar += p[0] * q[1] - q[0] * p[1]; len += Math.hypot(q[0] - p[0], q[1] - p[1]); }
    const [seed, unit, t] = o.grain || grain(o, ar, len), step = unit * 0.07, cuts = W.townCuts ? W.townCuts(o) : []; const still = (x, y) => { let d = 40; for (const c of cuts) d = Math.min(d, G.distToPolyline(x, y, c)); d /= 40; return d * d * (3 - 2 * d); }; /* the edge along a cut is as it was drawn (js/water-split-town.js) */ const out = rings.map((r) => { const C = MA.draw.smoothClosed(r, 2), l = []; C.forEach((p, i) => { const q = C[(i + 1) % C.length], n = Math.min(60, Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / step))); for (let k = 0; k < n; k++) { const X = p[0] + (q[0] - p[0]) * k / n, Y = p[1] + (q[1] - p[1]) * k / n, s = shift(X / unit, Y / unit, cuts.length ? a * still(X, Y) : a, t, seed); l.push([s[0] * unit, s[1] * unit]); } }); return l; }); RING.set(o, { key, out }); return out;
  };

  // ---------------------------------------------------------------- settings: while drawing, and on a river that is already there
  const S = W.tool; if (S.rough == null) S.rough = 0.5; const words = (v) => (v < 0.02 ? 'smooth' : v < 0.25 ? 'slightly uneven' : v < 0.55 ? 'natural' : v < 0.75 ? 'rough' : v < 0.95 ? 'very rough' : 'jagged');
  const slider = (get, set, extra) => Object.assign({ label: 'Rough edges', type: 'range', min: 0, max: 1, step: 0.05, get, set, fmt: words }, extra); const drawing = (ed) => ed && ((ed.tool === 'water:draw' && /^(river|stream)$/.test(S.type) && S.how !== 'brush') || ed.tool === 'water:source');
  if (S.shoreRough == null) S.shoreRough = 0; const painting = (ed) => ed && ed.kind === 'world' && ((ed.tool === 'water:draw' && !drawing(ed)) || ed.tool === 'water:fill');
  // settings that new painted or filled water starts with. Water that is made bigger keeps its own
  W.newBank = () => { if (!MA.app || !painting(MA.app.ed)) return null; const b = {}; if (S.shoreRough > 0) b.rough = S.shoreRough; if (S.shoreRocks > 0) b.rocks = S.shoreRocks; return Object.keys(b).length ? { bank: b } : null; };
  const give = (ln) => { if (S.rough > 0 && flows(ln) && !ln.channelOf) { const r = W.rec(ln, true); r.bank = Object.assign({}, r.bank, { rough: S.rough }); return true; } return false; };
  wrap(WE, 'finishLine', function (base) { const on = this.lineDraft && this.lineDraft.water, n = this.world.lines.length; const r = base(); const ln = this.world.lines[n]; if (on && ln && ln.kind === 'river' && give(ln)) { this.app.changed(); this.app.ui.refreshPanel(); this.app.requestRender(); } return r; });
  if (WE.placeSource) wrap(WE, 'placeSource', function (base, ...a) { const had = new Set(this.world.lines); const r = base(...a); let any = false; for (const ln of this.world.lines) if (!had.has(ln) && ln.kind === 'river' && give(ln)) any = true; if (any) { this.app.changed(); this.app.ui.refreshPanel(); this.app.requestRender(); } return r; });
  wrap(TE, 'commitDraft', function (base) { const on = this.draft && /^(river|stream)$/.test(this.draft.kind), n = this.town ? this.town.lines.length : 0; const r = base(); const ln = this.town && this.town.lines[n]; if (on && ln && this.town.lines.length === n + 1 && give(ln)) { this.app.changed(); this.app.requestRender(); } return r; });
  // in a plan, a river of the world map takes its outline from the map: show the new one while the slider moves
  // a body on the world map: its shore is painted again, a moment after the slider last moved
  let soon = 0; const reshore = W.reshore = (ed, b) => { clearTimeout(soon); soon = setTimeout(() => { W.touch(ed.world); const q = W.area(ed.world, b.id); if (q.n) ed.renderer.markDirty(q.x0 - 2, q.y0 - 2, q.x1 + 3, q.y1 + 3); ed.app.requestRender(); }, 120); };
  let wait = 0; const show = (ed) => { ed.app.requestRender(); if (ed.kind !== 'town' || !W.previewTown) return; clearTimeout(wait); wait = setTimeout(() => { const o = ed.getSel(), id = o && (o.fromWorldRiver || o.worldRiver || (o.fromWorld && o.worldBody)); if (!id || MA.app.ed !== ed) return; W.previewTown(ed.world, ed.stl, ed.town, id, o); if (!ed.getSel()) { const l = ed.town.lines.find((q) => q.fromWorldRiver === id), p = !l && ed.town.polys.filter((q) => q.worldBody === id).sort((a, b) => b.points.length - a.points.length)[0]; if (l) ed.sel = { type: 'line', id: l.id }; else if (p) ed.sel = { type: 'poly', id: p.id }; } ed.app.changed(); ed.app.requestRender(); }, 90); };
  wrap(UI, 'propsPanel', function (base, ed, ...a) {
    const el = base(ed, ...a); try { if (!ed || (ed.kind !== 'world' && ed.kind !== 'town') || (ed.multiList && ed.multiList())) return el; const o = ed.getSel && ed.getSel();
      if ((flows(o) && !o.channelOf && (ed.sel.type === 'line' || o.worldRiver)) || (area(o) && (ed.sel.type === 'water' || ed.kind === 'town'))) { const at = [...el.querySelectorAll('.water-form .form-h')].find((q) => q.textContent === 'Banks'); if (at) { const now = () => ed.getSel() || o; const f = UI.form(o, [slider(() => amountOf(now()), (_, v) => { const r = W.rec(now(), true), b = r.bank || (r.bank = {}); if (v > 0) b.rough = +v; else { delete b.rough; if (!Object.keys(b).length) delete r.bank; } })], () => (area(o) && ed.kind === 'world' ? reshore(ed, now()) : show(ed))); if (ed.kind === 'town' && (o.fromWorldRiver || o.worldRiver || o.worldBody)) f.addEventListener('change', () => setTimeout(() => { if (MA.app.ed === ed) UI.refreshPanel(); }, 260)); at.after(...(ed.kind === 'town' ? [f] : f.childNodes)); } }
      else if (!o && drawing(ed)) { const t = el.querySelector('.water-tool'); if (t) t.appendChild(UI.form({}, [slider(() => S.rough, (_, v) => { S.rough = +v; }, { noHistory: true })])); }
      else if (!o && painting(ed)) { const t = el.querySelector('.water-tool'); if (t) t.appendChild(UI.form({}, [slider(() => S.shoreRough, (_, v) => { S.shoreRough = +v; }, { noHistory: true })])); } } catch (e) { console.error(e); } return el;
  });
})();
