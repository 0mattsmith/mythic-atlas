/* D&D Map Builder - rough, weathered river banks.
   line.water.bank.rough (0 to 1, missing = none) makes each bank of a river wander in and out by itself, so the outline is
   uneven and the width varies, as if painted with the brush. Nothing else is saved: the shape comes from the river's id and
   the distance along it, so it stays the same when the river is opened again and only moves with the river.
   Two banks that wander apart are the same as a middle line that shifts and a width that changes. So this file shifts the
   course (W.geom(line).P) and gives a factor for the width (W.unevenAt, used by W.riverWide), and everything that asks for
   those follows by itself: the map, joins, mouths, stones, plans of settlements and 3D. After that g.cum still measures
   along the calm course (g.C), so do not work it out again from P.
   - W.roughen(world, lines): called at the end of W.flows, once every river has its final course
   - W.ownCourse(line): the same for a river that exists only in the plan of a settlement, in feet */
(function () {
  const MA = window.MA, W = MA.Water, U = MA.util, G = MA.geom, UI = MA.ui; if (!W || !W.geom || !W.flows) return;
  const WE = MA.WorldEditor.prototype, TE = MA.TownEditor.prototype; const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, (...b) => base.apply(this, b), ...a); }; };
  const flows = (o) => !!o && !!o.points && /^(river|stream)$/.test(W.typeOf(o)); const amountOf = W.roughness = (o) => (flows(o) && !o.channelOf ? U.clamp(+((W.rec(o).bank || {}).rough) || 0, 0, 1) : 0);

  // ---------------------------------------------------------------- the shape
  // one bank at a distance along the river, about -1 .. 1: broad bays, smaller bites and a jagged edge
  const wave = (x, seed, soft) => { const i = Math.floor(x), f = x - i, t = soft ? f * f * (3 - 2 * f) : f; return (U.hash2(i, seed, 51) * (1 - t) + U.hash2(i + 1, seed, 51) * t) * 2 - 1; };
  const bank = (u, seed) => 0.6 * wave(u / 1.3, seed, true) + 0.52 * wave(u / 0.5, seed + 101, false) + 0.42 * wave(u / 0.2, seed + 202, false);
  // g: { P, N, cum, L }, wd: the river's width, half(d): its half width at a distance, ends: which ends run into another river
  const uneven = (g, wd, half, amount, seed, ends) => {
    const step = U.clamp(wd * 0.085, g.L / 6000, 1e9), P = [], N = [], cum = [], C = [], K = [], S = []; const push = (i, f) => { const a = g.P[i], b = g.P[Math.min(i + 1, g.P.length - 1)], m = g.N[i], q = g.N[Math.min(i + 1, g.N.length - 1)], d = g.cum[i] + ((g.cum[i + 1] || g.cum[i]) - g.cum[i]) * f; let nx = m[0] + (q[0] - m[0]) * f, ny = m[1] + (q[1] - m[1]) * f; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      const h = Math.max(1e-6, half(d)), end = Math.min(ends.start ? d / wd : 9, ends.end ? (g.L - d) / wd : 9), calm = U.clamp(end - 0.4, 0, 1), tip = U.clamp(Math.min(d, g.L - d) / (wd * 0.8), 0, 1), size = amount * 0.98 * Math.min(h, wd * 0.6) * calm; const u = bank(d / wd, seed) * size, v = bank(d / wd + 37.3, seed + 7) * size;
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
    const a = l.fromWorldRiver ? 0 : amountOf(l); if (!a || l.points.length < 2) return null; const w = l.width || 12, key = JSON.stringify([l.id, l.points, w, l.closed || 0, a]); const had = OWN.get(l); if (had && had.key === key) return had; const pts = G.curvePts(l.points, l.closed), P = []; pts.forEach((p, i) => { if (!i) { P.push(p.slice()); return; } const o = pts[i - 1], n = Math.max(1, Math.ceil(Math.hypot(p[0] - o[0], p[1] - o[1]) / (w * 0.35))); for (let k = 1; k <= n; k++) P.push([o[0] + (p[0] - o[0]) * k / n, o[1] + (p[1] - o[1]) * k / n]); }); if (P.length < 2) return null;
    const g = { P }; W.measure(g); const N = g.N.map((_, i) => { let x = 0, y = 0; for (let j = Math.max(0, i - 2); j <= Math.min(P.length - 1, i + 2); j++) { x += g.N[j][0]; y += g.N[j][1]; } const m = Math.hypot(x, y) || 1; return [x / m, y / m]; }); g.N = N; const q = uneven(g, w, () => w / 2, a, U.hashStr(l.id) % 9973, {}); q.key = key; q.half = (i) => w / 2 * q.K[i]; q.points = W.outlineOf(q.P, q.N, q.half, 0, q.P.length - 1); OWN.set(l, q); return q;
  };

  // ---------------------------------------------------------------- settings: while drawing, and on a river that is already there
  const S = W.tool; if (S.rough == null) S.rough = 0.5; const words = (v) => (v < 0.02 ? 'smooth' : v < 0.25 ? 'slightly uneven' : v < 0.55 ? 'natural' : v < 0.75 ? 'rough' : v < 0.95 ? 'very rough' : 'jagged');
  const slider = (get, set, extra) => Object.assign({ label: 'Rough edges', type: 'range', min: 0, max: 1, step: 0.05, get, set, fmt: words }, extra); const drawing = (ed) => ed && ((ed.tool === 'water:draw' && /^(river|stream)$/.test(S.type) && S.how !== 'brush') || ed.tool === 'water:source');
  const give = (ln) => { if (S.rough > 0 && flows(ln) && !ln.channelOf) { const r = W.rec(ln, true); r.bank = Object.assign({}, r.bank, { rough: S.rough }); return true; } return false; };
  wrap(WE, 'finishLine', function (base) { const on = this.lineDraft && this.lineDraft.water, n = this.world.lines.length; const r = base(); const ln = this.world.lines[n]; if (on && ln && ln.kind === 'river' && give(ln)) { this.app.changed(); this.app.ui.refreshPanel(); this.app.requestRender(); } return r; });
  if (WE.placeSource) wrap(WE, 'placeSource', function (base, ...a) { const had = new Set(this.world.lines); const r = base(...a); let any = false; for (const ln of this.world.lines) if (!had.has(ln) && ln.kind === 'river' && give(ln)) any = true; if (any) { this.app.changed(); this.app.ui.refreshPanel(); this.app.requestRender(); } return r; });
  wrap(TE, 'commitDraft', function (base) { const on = this.draft && /^(river|stream)$/.test(this.draft.kind), n = this.town ? this.town.lines.length : 0; const r = base(); const ln = this.town && this.town.lines[n]; if (on && ln && this.town.lines.length === n + 1 && give(ln)) { this.app.changed(); this.app.requestRender(); } return r; });
  // in a plan, a river of the world map takes its outline from the map: show the new one while the slider moves
  let wait = 0; const show = (ed) => { ed.app.requestRender(); if (ed.kind !== 'town' || !W.previewTown) return; clearTimeout(wait); wait = setTimeout(() => { const o = ed.getSel(), id = o && (o.fromWorldRiver || o.worldRiver); if (!id || MA.app.ed !== ed) return; W.previewTown(ed.world, ed.stl, ed.town, id, o); if (!ed.getSel()) { const l = ed.town.lines.find((q) => q.fromWorldRiver === id); if (l) ed.sel = { type: 'line', id: l.id }; } ed.app.changed(); ed.app.requestRender(); }, 90); };
  wrap(UI, 'propsPanel', function (base, ed, ...a) {
    const el = base(ed, ...a); try { if (!ed || (ed.kind !== 'world' && ed.kind !== 'town') || (ed.multiList && ed.multiList())) return el; const o = ed.getSel && ed.getSel();
      if (flows(o) && !o.channelOf && (ed.sel.type === 'line' || o.worldRiver)) { const at = [...el.querySelectorAll('.water-form .form-h')].find((q) => q.textContent === 'Banks'); if (at) { const now = () => ed.getSel() || o; const f = UI.form(o, [slider(() => amountOf(now()), (_, v) => { const r = W.rec(now(), true), b = r.bank || (r.bank = {}); if (v > 0) b.rough = +v; else { delete b.rough; if (!Object.keys(b).length) delete r.bank; } })], () => show(ed)); if (ed.kind === 'town' && (o.fromWorldRiver || o.worldRiver)) f.addEventListener('change', () => setTimeout(() => { if (MA.app.ed === ed) UI.refreshPanel(); }, 260)); at.after(...(ed.kind === 'town' ? [f] : f.childNodes)); } }
      else if (!o && drawing(ed)) { const t = el.querySelector('.water-tool'); if (t) t.appendChild(UI.form({}, [slider(() => S.rough, (_, v) => { S.rough = +v; }, { noHistory: true })])); } } catch (e) { console.error(e); } return el;
  });
})();
