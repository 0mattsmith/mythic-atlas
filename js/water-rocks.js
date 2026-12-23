/* D&D Map Builder - rocky river banks.
   line.water.bank.rocks (0 to 1, missing = none) sets how rocky the edge of a river or stream is. The stones are never saved:
   each river has fixed places for them along both banks, and the setting decides how many of those are filled and how large
   the stones are. So more rock adds to what is there, and the map, the plan of a settlement and the 3D world all place the
   very same stones.
   - W.rocks(world, line, amount): stones of a river on the world map, in cells
   - W.townRocks(world, stl, town): stones inside a settlement, in feet, clear of its streets and buildings
   - W.rocks3D(engine): puts both into the 3D world
   A stone is { x, y, r, s (its own number, for its shape), nx, ny (away from the water), hw (half width of the water), out } */
(function () {
  const MA = window.MA, W = MA.Water, U = MA.util, G = MA.geom, UI = MA.ui; if (!W || !W.shoreOf || !W.geom) return;
  const WE = MA.WorldEditor.prototype, TE = MA.TownEditor.prototype; const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, (...b) => base.apply(this, b), ...a); }; };
  const flows = (o) => !!o && !!o.points && /^(river|stream)$/.test(W.typeOf(o)); const amountOf = (o) => (flows(o) ? U.clamp(+((W.rec(o).bank || {}).rocks) || 0, 0, 1) : 0); W.rockiness = amountOf;

  // ---------------------------------------------------------------- the places for stones along one course
  // rows: at the edge of the water, on the bank behind it, and in the shallows
  const ROWS = [[0.3, 1, 0], [1.5, 0.8, 0.42], [-0.75, 0.62, 0.55]];
  const smooth = (d, seed) => { const i = Math.floor(d), f = d - i, t = f * f * (3 - 2 * f); return U.hash2(i, seed, 41) * (1 - t) + U.hash2(i + 1, seed, 41) * t; };
  // c: { P, N, cum, L, half(i) }; unit: length of a map cell in the same measure; seed: one number for the river
  const places = (c, unit, seed) => {
    const out = [], full = Math.max(...[0.15, 0.4, 0.65, 0.9].map((t) => c.half(Math.round((c.P.length - 1) * t)))); const R0 = U.clamp(full * 0.3, 0.032 * unit, 0.095 * unit), step = Math.max(R0 * 1.45, c.L / 2600);
    for (const sd of [1, -1]) ROWS.forEach(([off, size, from], row) => { let i = 0; for (let n = 0; ; n++) { const k = (n * 3 + row) * 2 + (sd > 0 ? 1 : 0), d = (n + 0.15 + U.hash2(k, seed, 42) * 0.7) * step; if (d >= c.L) break; while (i < c.P.length - 2 && c.cum[i + 1] < d) i++;
      const f = U.clamp((d - c.cum[i]) / ((c.cum[i + 1] - c.cum[i]) || 1), 0, 1), mix = (A, q) => A[i][q] + (A[i + 1][q] - A[i][q]) * f; const h1 = U.hash2(k, seed, 43), big = U.hash2(k, seed, 44); const t = 0.45 * h1 + 0.55 * smooth(d / (unit * 1.1), seed + (sd > 0 ? 7 : 0)), need = from + (1 - from) * (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t)) * 0.98; // stones gather in clusters, and the setting fills them evenly
      const hw = c.half(i) + (c.half(i + 1) - c.half(i)) * f, thin = Math.min(1, 0.28 + hw / full * 0.72), r = R0 * size * (0.55 + 0.95 * big * big) * thin; /* smaller stones where the river is still narrow */ const nx = mix(c.N, 0) * sd, ny = mix(c.N, 1) * sd, o = hw + R0 * thin * (off + (U.hash2(k, seed, 45) - 0.5) * 0.7); if (o < hw * 0.3) continue;
      out.push({ x: mix(c.P, 0) + nx * o, y: mix(c.P, 1) + ny * o, cx: mix(c.P, 0), cy: mix(c.P, 1), nx, ny, hw, r, need, row, n, s: (k * 7 + seed) % 99991, out: 0 }); } });
    out.step = step; return out;
  };
  const filled = (list, a) => { const g = 0.72 + 0.42 * a, l = []; if (a > 0) for (const q of list) if (q.need < a) l.push(Object.assign({}, q, { r: q.r * g })); l.step = list.step; return l; };

  // ---------------------------------------------------------------- world map
  // roads and crossings keep their way clear. Roads are cut into short bits and sorted into the cells they pass
  const wayCache = new WeakMap();
  const ways = (world) => {
    const L = (world.lines || []).filter((l) => (l.kind === 'road' || l.kind === 'trail' || l.kind === 'path') && l.points && l.points.length > 1), M = (world.markers || []).filter((m) => /bridge|ford|dock/.test(m.type)); let key = L.length + ':' + M.length; for (const l of L) { let a = l.points.length; for (const p of l.points) a = (a * 31.7 + p[0] * 1009.3 + p[1] * 577.7) % 1000000007; key += ',' + a; } for (const m of M) key += ';' + m.x + ',' + m.y; const c = wayCache.get(world); if (c && c.key === key) return c;
    const cells = new Map(); const put = (x0, y0, x1, y1, v) => { for (let y = Math.floor(y0); y <= y1; y++) for (let x = Math.floor(x0); x <= x1; x++) { const k = y * 4096 + x; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(v); } };
    for (const l of L) { const P = MA.draw.smoothPts(l.points); for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i]; put(Math.min(a[0], b[0]) - 0.4, Math.min(a[1], b[1]) - 0.4, Math.max(a[0], b[0]) + 0.4, Math.max(a[1], b[1]) + 0.4, [a[0], a[1], b[0], b[1], 0.13]); } } for (const m of M) put(m.x - 0.7, m.y - 0.7, m.x + 0.7, m.y + 0.7, [m.x, m.y, m.x, m.y, 0.3]);
    const v = { key, cells }; wayCache.set(world, v); return v;
  };
  const onWay = (w, x, y, r) => { const l = w.cells.get(Math.floor(y) * 4096 + Math.floor(x)); return !!l && l.some((s) => G.distToSeg(x, y, s[0], s[1], s[2], s[3]) < s[4] + r); };
  const CACHE = new WeakMap();
  const placesOf = (world, ln) => {
    if (W.flows) W.flows(world); const w = ways(world), key = (W.flowKey ? W.flowKey() : '') + '|' + (world.water && world.water.ver) + '|' + w.key; const had = CACHE.get(ln); if (had && had.key === key) return had.list; if (had && MA.app && MA.app._pointerDown && had.pts === JSON.stringify(ln.points)) return had.list; // another river is being moved: this one catches up when it is let go
    const g = W.geom(ln), wd = W.riverWidth(ln), S = W.shoreOf(world); const list = places({ P: g.P, N: g.N, cum: g.cum, L: g.L, half: (i) => wd * W.riverWide(ln, g.cum[i] / g.L) / 2 }, 1, U.hashStr(ln.id) % 9973);
    const near = world.lines.filter((l) => { if (l === ln || l.kind !== 'river' || !l.points || l.points.length < 2) return false; const q = W.geom(l); return q.x0 < g.x1 + 2 && q.x1 > g.x0 - 2 && q.y0 < g.y1 + 2 && q.y1 > g.y0 - 2; }), others = near.length ? { lines: near } : null, self = { lines: [ln] };
    const round = near.length && W.corners ? W.corners(world, [g.x0 - 2, g.y0 - 2, g.x1 + 2, g.y1 + 2]).filter((k) => k.points && k.points.length > 2).map((k) => ({ P: k.points, b: [Math.min(...k.points.map((p) => p[0])), Math.min(...k.points.map((p) => p[1])), Math.max(...k.points.map((p) => p[0])), Math.max(...k.points.map((p) => p[1]))] })) : []; // the rounded water where two rivers meet
    const keep = []; for (const q of list) {
      if (S.wet0(q.cx, q.cy)) continue; // out in a lake or the sea
      if (q.row < 2) { const look = q.r * 1.1, lim = 0.5 + q.hw * 0.6; let d = 0; while (d < lim && S.wet(q.x + q.nx * (d + look), q.y + q.ny * (d + look))) d += 0.06; if (d >= lim) continue; q.x += q.nx * d; q.y += q.ny * d; q.out = d; } // a wide mouth has its shore further out
      if (q.x < 0 || q.y < 0 || q.x > world.W || q.y > world.H || onWay(w, q.x, q.y, q.r)) continue;
      if (q.row < 2 && round.some((k) => q.x > k.b[0] && q.y > k.b[1] && q.x < k.b[2] && q.y < k.b[3] && G.pointInPoly(q.x, q.y, k.P))) continue;
      if (others && W.riverAt(others, q.x, q.y, q.r * 0.5)) continue; if (q.row < 2) { const m = W.riverAt(self, q.x, q.y); if (m && m.hw - m.d > q.r) continue; } // inside a tight bend
      keep.push(q); }
    keep.step = list.step; CACHE.set(ln, { key, list: keep, pts: JSON.stringify(ln.points) }); return keep;
  };
  W.rocks = (world, ln, amount) => { const a = amount == null ? amountOf(ln) : amount; if (!(a > 0) || ln.channelOf || !ln.points || ln.points.length < 2) return []; const list = placesOf(world, ln), c = CACHE.get(ln); if (!c.at || c.at.a !== a) c.at = { a, l: filled(list, a) }; return c.at.l; };

  // ---------------------------------------------------------------- inside a settlement
  const TOWN = new WeakMap();
  W.townRocks = (world, stl, town) => {
    const water = (town.lines || []).filter((l) => amountOf(l) > 0), tagged = new Map(); for (const l of water) if (l.fromWorldRiver) tagged.set(l.fromWorldRiver, amountOf(l)); for (const p of town.polys || []) { const id = p.worldRiver; if (id && !tagged.has(id) && amountOf(p) > 0) tagged.set(id, amountOf(p)); } const own = water.filter((l) => !l.fromWorldRiver); if (!tagged.size && !own.length) return [];
    const F = MA.ThroughRoads.frame(world, stl, town), src = []; for (const [id, a] of tagged) { const ln = world.lines.find((l) => l.id === id); if (ln) src.push([ln, W.rocks(world, ln, a)]); }
    const streets = town.lines.filter((l) => (MA.TOWN_LINES[l.kind] || {}).group !== 'water'), solid = town.objects.filter((o) => o.kind === 'building' || /bridge|ford|dock|pier|jetty/.test(o.type)); const key = JSON.stringify([F.k, stl.x, stl.y, own.map((l) => [l.points, l.width, amountOf(l)]), streets.map((l) => [l.points, l.width, l.kind]), solid.map((o) => [o.x, o.y, o.w, o.h, o.rot])]); const had = TOWN.get(town); if (had && had.key === key && had.src.length === src.length && had.src.every((q, i) => q[1] === src[i][1])) return had.out;
    let all = []; for (const [ln, l] of src) { const mine = water.filter((q) => q.fromWorldRiver === ln.id && q.linkOf); for (const q of l) { const p = F.toTown(q.x, q.y); if (p[0] < 0 || p[1] < 0 || p[0] > town.W || p[1] > town.H) continue; if (mine.length && !mine.some((m) => G.distToPolyline(p[0], p[1], m.points) < (m.width || 12) / 2 + 26 + (q.hw + q.out) * F.k)) continue; all.push(Object.assign({}, q, { x: p[0], y: p[1], r: q.r * F.k, hw: q.hw * F.k, out: q.out * F.k, world: true })); } }
    for (const l of own) { const P = G.curvePts ? G.curvePts(l.points, l.closed) : MA.draw.smoothPts(l.points); if (P.length < 2) continue; const fine = []; P.forEach((p, i) => { if (!i) { fine.push(p.slice()); return; } const a = P[i - 1], n = Math.max(1, Math.ceil(Math.hypot(p[0] - a[0], p[1] - a[1]) / 6)); for (let k = 1; k <= n; k++) fine.push([a[0] + (p[0] - a[0]) * k / n, a[1] + (p[1] - a[1]) * k / n]); }); const c = { P: fine }; W.measure(c); c.half = () => (l.width || 12) / 2; for (const q of filled(places(c, F.k, U.hashStr(l.id) % 9973), amountOf(l))) if (q.x > 0 && q.y > 0 && q.x < town.W && q.y < town.H) { const on = q.row < 2 && W.townWaterAt(town, q.x + q.nx * q.r * 1.1, q.y + q.ny * q.r * 1.1); if (!on) all.push(q); } }
    const boxes = streets.map((l) => { const C = G.curvePts ? G.curvePts(l.points, l.closed) : l.points; const x = C.map((p) => p[0]), y = C.map((p) => p[1]), m = (l.width || (MA.TOWN_LINES[l.kind] || {}).width || 10) / 2; return { C, m, b: [Math.min(...x) - m, Math.min(...y) - m, Math.max(...x) + m, Math.max(...y) + m] }; });
    all = all.filter((q) => !boxes.some((s) => q.x > s.b[0] - q.r && q.y > s.b[1] - q.r && q.x < s.b[2] + q.r && q.y < s.b[3] + q.r && G.distToPolyline(q.x, q.y, s.C) < s.m + q.r) && !solid.some((o) => { const c = Math.cos(o.rot || 0), s = Math.sin(o.rot || 0), dx = q.x - o.x, dy = q.y - o.y; return Math.abs(dx * c + dy * s) < o.w / 2 + q.r && Math.abs(-dx * s + dy * c) < o.h / 2 + q.r; }));
    TOWN.set(town, { key, src, out: all }); return all;
  };

  // ---------------------------------------------------------------- drawing
  // z: pixels to the unit; list is thinned out when the stones would be too small to tell apart, and none is drawn as less than a dot
  const draw = (ctx, list, z, box, look) => {
    const every = Math.max(1, Math.ceil(2.6 / (list.step * z))), least = 0.95 / z; const A = new Path2D(), B = new Path2D(), D = new Path2D(), H = new Path2D(); let any = false;
    for (const q of list) { if (every > 1 && (q.row || q.n % every)) continue; if (box && (q.x < box[0] || q.y < box[1] || q.x > box[2] || q.y > box[3])) continue; any = true; const r = Math.max(q.r, least), px = r * z; const t = look.snow && look.snow(q) ? B : A;
      if (px < 1.8) { t.moveTo(q.x + r, q.y); t.arc(q.x, q.y, r, 0, 7); continue; }
      const n = 6 + (q.s % 3), turn = U.hash2(q.s, 1, 46) * 6.28, flat = 0.72 + U.hash2(q.s, 2, 46) * 0.24, ax = U.hash2(q.s, 3, 46) * 3.14, ca = Math.cos(ax), sa = Math.sin(ax); const P = []; for (let i = 0; i < n; i++) { const a = turn + i / n * 6.283, k = r * (0.86 + U.hash2(q.s, 10 + i, 46) * 0.28), u = Math.cos(a) * k, v = Math.sin(a) * k * flat; P.push([q.x + u * ca - v * sa, q.y + u * sa + v * ca]); }
      P.forEach((p, i) => { i ? t.lineTo(p[0], p[1]) : t.moveTo(p[0], p[1]); i ? D.lineTo(p[0] + r * 0.2, p[1] + r * 0.24) : D.moveTo(p[0] + r * 0.2, p[1] + r * 0.24); }); t.closePath(); D.closePath();
      if (px > 3) { const m = (p, k) => [q.x + (p[0] - q.x) * k - r * 0.14, q.y + (p[1] - q.y) * k - r * 0.16]; P.forEach((p, i) => { const e = m(p, 0.55); i ? H.lineTo(e[0], e[1]) : H.moveTo(e[0], e[1]); }); H.closePath(); } }
    if (!any) return; ctx.save(); ctx.lineJoin = 'round'; ctx.fillStyle = 'rgba(30,22,10,0.28)'; ctx.fill(D); ctx.lineWidth = Math.min(1.1 / z, list.step * 0.16); ctx.strokeStyle = look.ink; for (const [p, c] of [[A, look.stone], [B, look.white]]) { ctx.fillStyle = c; ctx.fill(p); ctx.stroke(p); } ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fill(H); ctx.restore();
  };
  wrap(W, 'drawRivers', function (base, ctx, ed, th, z, exporting) {
    const r = base(ctx, ed, th, z, exporting); try { const world = ed.world, vb = exporting ? null : ed.view.cullBox(20 / z), box = vb && [vb.x0, vb.y0, vb.x1, vb.y1]; const winter = MA.Seasons && MA.Seasons.of(world) === 'winter'; const look = { stone: U.mix('#8d887e', th.paper || '#e8dcc0', 0.22), white: '#e9eef2', ink: th.ink, snow: winter ? (q) => MA.Seasons.coverAt(world, q.x, q.y) > 0.5 : null };
      for (const ln of world.lines) { if (ln.kind !== 'river' || !(amountOf(ln) > 0) || !ed.lineVisible(ln) || !ed.layerShown('line', ln) || W.riverWidth(ln) * z < 1.6) continue; const l = W.rocks(world, ln); if (l.length) ed.withAlpha(ctx, 'line', ln, () => draw(ctx, l, z, box, look)); } } catch (e) { console.error(e); } return r;
  });
  wrap(W, 'drawTown', function (base, ctx, ed, z) {
    const r = base(ctx, ed, z); try { const t = ed.town; if (!t || !ed.stl || !ed.layerOn('water')) return r; const l = W.townRocks(ed.world, ed.stl, t); if (!l.length) return r; const pal = ed.pal, white = pal.season && MA.Seasons.coverAt(ed.world, ed.stl.x, ed.stl.y) > 0.5; const step = Math.min(...l.slice(0, 40).map((q) => q.r)) * 1.5; ctx.save(); const al = ed.layerState().layerAlpha.water; if (al != null) ctx.globalAlpha *= +al; l.step = step; draw(ctx, l, z, null, { stone: pal.paper ? '#b3a88f' : '#96918a', white: '#e9eef2', ink: pal.ink, snow: white ? () => true : null }); ctx.restore(); } catch (e) { console.error(e); } return r;
  });

  // ---------------------------------------------------------------- 3D
  W.rocks3D = (E) => {
    const Gn = E.G, V = E.veg, C = Gn.CELL, world = Gn.world, M = Gn.M; const inside = (x, z) => Gn.towns.find((T) => { const p = T.toL(x, z); return p[0] >= 0 && p[1] >= 0 && p[0] <= T.town.W && p[1] <= T.town.H; });
    // x, z: metres; hw: half the width the water has on the map. In 3D the narrowest streams are drawn wider, so their stones move out with the bank
    const put = (x, z, q, r, hw, wide, a, b) => { if (wide > hw && !q.out) { x += a * (wide - hw); z += b * (wide - hw); } if (x < 0 || z < 0 || x > Gn.sizeX || z > Gn.sizeZ) return; const k = Gn.sampleIndex(x, z); if (Gn.mask[k] & (M.ROAD | M.BUILD)) return; const ground = Gn.heightAt(x, z), lvl = Gn.waterAt(x, z), s = U.clamp(r / 2.3, 0.2, 2.2); const y = lvl > ground ? Math.max(ground - 0.3 * s, lvl - 1.5 * s) : ground - 0.45 * s; V.addExtra('boulder', x, y, z, s, U.hash2(q.s, 5, 46) * 6.283); };
    let n = V.extra.length; for (const ln of world.lines || []) if (ln.kind === 'river') for (const q of W.rocks(world, ln)) { const x = q.x * C, z = q.y * C; if (inside(x, z)) continue; put(x, z, q, q.r * C, q.hw * C, Math.max(Gn.SP * 1.2, q.hw * 2 * C) / 2, q.nx, q.ny); }
    for (const T of Gn.towns) { const sc = MA.X.FT * T.scale, c = Math.cos(T.rot), s = Math.sin(T.rot); for (const q of W.townRocks(world, T.stl, T.town)) { const p = T.toW(q.x, q.y); put(p[0], p[1], q, q.r * sc, q.hw * sc, q.world ? Math.max(Gn.SP * 1.2, q.hw * 2 * sc) / 2 : q.hw * sc, q.nx * c - q.ny * s, q.nx * s + q.ny * c); } } return V.extra.length - n;
  };

  // ---------------------------------------------------------------- settings: while drawing, and on a river that is already there
  const S = W.tool; if (S.rocks == null) S.rocks = 0; const words = (v) => (v < 0.02 ? 'none' : v < 0.25 ? 'a few rocks' : v < 0.5 ? 'scattered rocks' : v < 0.75 ? 'rocky' : v < 0.95 ? 'very rocky' : 'all rock');
  const slider = (get, set, extra) => Object.assign({ label: 'Rocky edge', type: 'range', min: 0, max: 1, step: 0.05, get, set, fmt: words }, extra); const lineOn = (ed) => ed && ed.tool === 'water:draw' && /^(river|stream)$/.test(S.type) && S.how !== 'brush';
  const give = (ln) => { if (S.rocks > 0 && flows(ln)) { const r = W.rec(ln, true); r.bank = Object.assign({}, r.bank, { rocks: S.rocks }); } };
  wrap(WE, 'finishLine', function (base) { const on = this.lineDraft && this.lineDraft.water, n = this.world.lines.length; const r = base(); const ln = this.world.lines[n]; if (on && ln && ln.kind === 'river' && S.rocks > 0) { give(ln); this.app.changed(); this.app.ui.refreshPanel(); this.app.requestRender(); } return r; });
  wrap(TE, 'commitDraft', function (base) { const on = lineOn(this) || (this.draft && /^(river|stream)$/.test(this.draft.kind)); const n = this.town ? this.town.lines.length : 0; const r = base(); const ln = this.town && this.town.lines[n]; if (on && ln && this.town.lines.length === n + 1 && S.rocks > 0) { give(ln); this.app.changed(); this.app.requestRender(); } return r; });
  wrap(UI, 'propsPanel', function (base, ed, ...a) {
    const el = base(ed, ...a); try { if (!ed || (ed.kind !== 'world' && ed.kind !== 'town') || (ed.multiList && ed.multiList())) return el; const o = ed.getSel && ed.getSel();
      if (flows(o) && !o.channelOf && (ed.sel.type === 'line' || o.worldRiver)) { const at = [...el.querySelectorAll('.water-form .form-h')].find((q) => q.textContent === 'Banks'); if (at) at.after(...UI.form(o, [slider(() => amountOf(o), (_, v) => { const r = W.rec(o, true), b = r.bank || (r.bank = {}); if (v > 0) b.rocks = +v; else { delete b.rocks; if (!Object.keys(b).length) delete r.bank; } })], () => ed.app.requestRender()).childNodes); }
      else if (!o && lineOn(ed)) { const t = el.querySelector('.water-tool'); if (t) t.appendChild(UI.form({}, [slider(() => S.rocks, (_, v) => { S.rocks = +v; }, { noHistory: true })])); } } catch (e) { console.error(e); } return el;
  });
})();
