/* D&D Map Builder - random world generation */
'use strict';
(function (MA) {
  const U = MA.util, T = MA.T;

  class Heap { // min-heap of (priority, value)
    constructor() { this.p = []; this.v = []; }
    get size() { return this.p.length; }
    push(pr, val) { const p = this.p, v = this.v; p.push(pr); v.push(val); let i = p.length - 1; while (i > 0) { const j = (i - 1) >> 1; if (p[j] <= p[i]) break; [p[i], p[j]] = [p[j], p[i]]; [v[i], v[j]] = [v[j], v[i]]; i = j; } }
    pop() { const p = this.p, v = this.v; const top = v[0]; const lp = p.pop(), lv = v.pop(); if (p.length) { p[0] = lp; v[0] = lv; let i = 0; const n = p.length; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < n && p[l] < p[m]) m = l; if (r < n && p[r] < p[m]) m = r; if (m === i) break; [p[i], p[m]] = [p[m], p[i]]; [v[i], v[m]] = [v[m], v[i]]; i = m; } } return top; }
  }
  MA.Heap = Heap;

  const NB8 = [[-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1], [-1, -1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [1, 1, 1.414]];

  const Gen = MA.WorldGen = {};

  // A* path on terrain grid. returns array of cell indices or null
  Gen.findPath = function (world, a, b, maxPad = 40) {
    const { W, H } = world; const ax = a % W, ay = (a / W) | 0, bx = b % W, by = (b / W) | 0;
    const x0 = Math.max(0, Math.min(ax, bx) - maxPad), y0 = Math.max(0, Math.min(ay, by) - maxPad), x1 = Math.min(W - 1, Math.max(ax, bx) + maxPad), y1 = Math.min(H - 1, Math.max(ay, by) + maxPad);
    const cost = (i) => { if (world.elev[i] <= 0 || world.terrain[i] === T.lake) return Infinity; const t = world.terrain[i]; if (t === T.mountains) return 9; if (t === T.hills || t === T.cliffs) return 3; if (t === T.swamp || t === T.marsh) return 4; if (t === T.ancient) return 3; if (t === T.forest || t === T.dunes || t === T.snow || t === T.volcanic) return 2; return 1; };
    const g = new Map(); const came = new Map(); const open = new Heap(); g.set(a, 0); open.push(0, a); const closed = new Set(); let iter = 0;
    while (open.size && iter++ < 200000) {
      const c = open.pop(); if (c === b) { const path = [c]; let k = c; while (came.has(k)) { k = came.get(k); path.push(k); } return path.reverse(); }
      if (closed.has(c)) continue; closed.add(c); const cx = c % W, cy = (c / W) | 0; const gc = g.get(c);
      for (const [dx, dy, dd] of NB8) { const nx = cx + dx, ny = cy + dy; if (nx < x0 || ny < y0 || nx > x1 || ny > y1) continue; const n = ny * W + nx; if (closed.has(n)) continue; let cst = cost(n); if (n === b) cst = 1; if (!isFinite(cst)) continue; const ng = gc + cst * dd; if (ng < (g.has(n) ? g.get(n) : Infinity)) { g.set(n, ng); came.set(n, c); open.push(ng + Math.hypot(bx - nx, by - ny), n); } }
    }
    return null;
  };

  // biome from normalised height, temperature and moisture (shared by the generator and the map wizard)
  Gen.biomeAt = function (hN, temp, moist, dOc, nx, ny, nw, nt) {
    let t = T.grass;
    if (hN > 0.66) t = T.mountains;
    else if (hN > 0.5) t = temp < 0.18 ? T.tundra : T.hills;
    else if (temp < 0.1) t = T.snow;
    else if (temp < 0.24) t = moist > 0.62 ? T.ancient : T.tundra;
    else if (temp > 0.72 && moist < 0.45) t = moist < 0.3 ? T.dunes : T.desert;
    else if (moist > 0.7 && hN < 0.1) t = T.swamp;
    else if (moist > 0.64 && hN < 0.14) t = T.marsh;
    else if (moist > 0.68) t = T.ancient;
    else if (moist > 0.54) t = T.forest;
    else if (moist < 0.36) t = T.plains;
    else if (nw.fbm(nx * 8, ny * 8, 2) > 0.28 && hN < 0.3) t = T.valley;
    if (dOc <= 1 && hN < 0.12) { const c = nt.fbm(nx * 12, ny * 12, 2); if (c > 0.22) t = T.cliffs; else if (c < -0.12 && temp > 0.3 && t !== T.swamp) t = T.beach; }
    return t;
  };

  Gen.generate = function (opt) {
    const W = opt.W, H = opt.H, seed = opt.seed >>> 0; const r = U.rng(seed);
    const world = MA.World.create(opt.name, W, H, seed);
    const n = U.makeNoise(seed), nm = U.makeNoise(seed + 101), nw = U.makeNoise(seed + 202), nt = U.makeNoise(seed + 303);
    const hv = new Float32Array(W * H); const asp = W / H; const type = opt.landType || 'continent';
    const centers = [];
    if (type === 'continents') { centers.push([0.28 + r() * 0.06, 0.42 + r() * 0.16, 0.34], [0.7 + r() * 0.06, 0.45 + r() * 0.14, 0.32]); if (r() < 0.6) centers.push([0.5 + (r() - 0.5) * 0.2, r() < 0.5 ? 0.18 : 0.82, 0.16]); }
    else if (type === 'archipelago') { for (let i = 0; i < 9; i++) centers.push([0.12 + r() * 0.76, 0.14 + r() * 0.72, 0.08 + r() * 0.1]); }
    else if (type === 'islands') { for (let i = 0; i < 5; i++) centers.push([0.15 + r() * 0.7, 0.18 + r() * 0.64, 0.12 + r() * 0.1]); }
    else if (type === 'pangaea') centers.push([0.5, 0.5, 0.52]);
    else centers.push([0.5 + (r() - 0.5) * 0.08, 0.5 + (r() - 0.5) * 0.08, 0.42]);
    const freq = type === 'archipelago' ? 5.5 : type === 'islands' ? 4.5 : 3.2; const ox = r() * 100, oy = r() * 100;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const nx = x / W, ny = y / H;
      const wx = nx + 0.12 * nw.fbm(nx * 3 + 5, ny * 3, 3), wy = ny + 0.12 * nw.fbm(nx * 3, ny * 3 + 9, 3);
      let h = n.fbm(wx * freq * asp + ox, wy * freq + oy, 6) * 1.25;
      let m = -1; for (const [cx, cy, rad] of centers) { const dx = (wx - cx) * asp / Math.max(asp, 1), dy = wy - cy; const d = Math.sqrt(dx * dx + dy * dy) / rad; m = Math.max(m, 1 - d * d); }
      h += m * 0.55;
      const edge = Math.min(nx, ny, 1 - nx, 1 - ny); if (edge < 0.08) h -= (0.08 - edge) * 7;
      hv[y * W + x] = h;
    }
    // sea level by percentile
    const sorted = Float32Array.from(hv).sort(); const landPct = U.clamp(opt.landPct || 0.42, 0.08, 0.85);
    const sl = sorted[Math.floor((1 - landPct) * (sorted.length - 1))]; const mx = sorted[sorted.length - 1], mn = sorted[0];
    for (let i = 0; i < W * H; i++) { const h = hv[i]; world.elev[i] = h > sl ? U.clamp(Math.round(2 + (h - sl) / (mx - sl) * 125), 1, 127) : U.clamp(Math.round(-3 - (sl - h) / (sl - mn) * 124), -127, -1); }
    // distance to ocean (BFS)
    const dOcean = new Float32Array(W * H).fill(1e9); const q = [];
    for (let i = 0; i < W * H; i++) if (world.elev[i] <= 0) { dOcean[i] = 0; q.push(i); }
    for (let h = 0; h < q.length; h++) { const c = q[h]; const cx = c % W, cy = (c / W) | 0; for (const [dx, dy] of NB8.slice(0, 4)) { const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const k = ny * W + nx; if (dOcean[k] > dOcean[c] + 1) { dOcean[k] = dOcean[c] + 1; q.push(k); } } }
    // biomes
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x; if (world.elev[i] <= 0) { world.terrain[i] = T.grass; continue; }
      const hN = (hv[i] - sl) / (mx - sl); const nx = x / W, ny = y / H;
      const temp = 1 - Math.abs(ny - 0.62) * 1.75 - hN * 0.45 + nt.fbm(nx * 4, ny * 4, 3) * 0.3 + (opt.climate || 0);
      const moist = nm.fbm(nx * 4.5 * asp, ny * 4.5, 4) * 0.75 + 0.5 + (dOcean[i] < 4 ? 0.08 : 0) - (dOcean[i] > 25 ? 0.08 : 0);
      world.terrain[i] = Gen.biomeAt(hN, temp, moist, dOcean[i], nx, ny, nw, nt);
    }
    // volcanoes
    const mts = []; for (let i = 0; i < W * H; i++) if (world.terrain[i] === T.mountains && world.elev[i] > 0) mts.push(i);
    const nVol = mts.length ? r.int(0, 2) : 0; for (let v = 0; v < nVol; v++) { const c = r.pick(mts); const cx = c % W, cy = (c / W) | 0; const rad = r.int(2, 4); for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) { const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue; if (dx * dx + dy * dy <= rad * rad * (0.7 + r() * 0.5) && world.elev[y * W + x] > 0) world.terrain[y * W + x] = T.volcanic; } }
    // rivers via depression filling
    if (opt.rivers !== 0) Gen.addRivers(world, hv, r, opt.rivers || Math.round(W * H / 9000) + 3);
    // settlements
    const want = opt.settlements != null ? opt.settlements : Math.round(W * H / 4200) + 4;
    Gen.addSettlements(world, r, want, dOcean);
    if (opt.roads !== false) Gen.addRoads(world, r);
    if (opt.labels !== false) Gen.addLabels(world, r, dOcean);
    return world;
  };

  Gen.addRivers = function (world, hv, r, count) {
    const { W, H } = world; const filled = new Float32Array(W * H); const done = new Uint8Array(W * H); const heap = new Heap();
    for (let i = 0; i < W * H; i++) if (world.elev[i] <= 0) { filled[i] = hv[i]; done[i] = 1; heap.push(hv[i], i); }
    while (heap.size) { const c = heap.pop(); const cx = c % W, cy = (c / W) | 0; for (const [dx, dy] of NB8) { const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const k = ny * W + nx; if (done[k]) continue; done[k] = 1; filled[k] = Math.max(hv[k], filled[c] + 1e-5); heap.push(filled[k], k); } }
    const used = new Uint8Array(W * H); const cands = [];
    for (let i = 0; i < W * H; i++) { const t = world.terrain[i]; if (world.elev[i] > 50 && (t === T.mountains || t === T.hills || t === T.tundra || t === T.snow || t === T.forest || t === T.ancient)) cands.push(i); }
    let made = 0, tries = 0;
    while (made < count && tries++ < count * 30 && cands.length) {
      const s = cands[Math.floor(r() * cands.length)]; if (used[s]) continue;
      let ok = true; const sx = s % W, sy = (s / W) | 0; for (let dy = -6; dy <= 6 && ok; dy++) for (let dx = -6; dx <= 6; dx++) { const x = sx + dx, y = sy + dy; if (x >= 0 && y >= 0 && x < W && y < H && used[y * W + x]) { ok = false; break; } } if (!ok) continue;
      const path = [s]; let c = s; let merged = false; const seen = new Set([s]);
      for (let step = 0; step < 2000; step++) {
        const cx = c % W, cy = (c / W) | 0; let best = -1, bv = filled[c];
        for (const [dx, dy] of NB8) { const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const k = ny * W + nx; if (seen.has(k)) continue; const v = filled[k] + (r() - 0.5) * 1e-6; if (v < bv) { bv = v; best = k; } }
        if (best < 0) break; path.push(best); seen.add(best); c = best;
        if (world.elev[c] <= 0 || world.terrain[c] === T.lake) break; if (used[c]) { merged = true; break; }
      }
      if (path.length < 10) continue;
      // lakes where the path crossed filled depressions
      for (const k of path) if (filled[k] - hv[k] > 0.03 && world.elev[k] > 0) world.terrain[k] = T.lake;
      for (const k of path) used[k] = 1;
      let pts = path.map((k) => [(k % W) + 0.5 + (r() - 0.5) * 0.5, ((k / W) | 0) + 0.5 + (r() - 0.5) * 0.5]);
      pts = MA.geom.simplify(pts, 0.45);
      world.lines.push({ id: U.uid('ln'), kind: 'river', points: pts, width: merged ? 0.8 : 1 + r() * 0.4, name: '' });
      made++;
    }
  };

  Gen.addSettlements = function (world, r, want, dOcean) {
    const { W, H } = world; const placed = []; const minD = Math.max(6, Math.sqrt(W * H / Math.max(want, 1)) * 0.55);
    let tries = 0; const nearT = (cx, cy, t, rad) => { for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) { const x = cx + dx, y = cy + dy; if (x >= 0 && y >= 0 && x < W && y < H && world.terrain[y * W + x] === t && world.elev[y * W + x] > 0) return true; } return false; };
    while (placed.length < want && tries++ < want * 200) {
      const x = r.int(2, W - 3), y = r.int(2, H - 3); const i = y * W + x; if (world.elev[i] <= 0) continue; const t = world.terrain[i];
      if (t === T.lake || t === T.mountains || t === T.snow || t === T.volcanic || t === T.swamp) continue;
      if (placed.some((p) => Math.hypot(p.x - x, p.y - y) < minD) || world.settlements.some((p) => Math.hypot(p.x - x, p.y - y) < minD * 0.8)) continue;
      const coastal = dOcean[i] <= 1.5; const mtn = nearT(x, y, T.mountains, 3) || nearT(x, y, T.hills, 1);
      let type;
      if (placed.length === 0 && !world.settlements.length) type = r() < 0.5 ? 'city' : 'fortified';
      else if (coastal && r() < 0.7) type = 'port';
      else if (mtn && r() < 0.5) type = 'mining';
      else type = r.weighted({ village: 30, farming: 18, town: 22, city: 5, fortified: 4, castle: 8, ruins: 6 });
      placed.push({ id: U.uid('stl'), name: MA.names.place(r), type, x: x + 0.5, y: y + 0.5, townId: null, notes: '', hidden: false });
    }
    world.settlements.push(...placed);
    // farmland around
    for (const s of placed) if (['village', 'farming', 'town', 'city', 'fortified'].includes(s.type)) {
      const rad = s.type === 'farming' ? 4 : s.type === 'village' ? 2 : 3; const cx = Math.floor(s.x), cy = Math.floor(s.y);
      for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) { const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue; const k = y * W + x; const t = world.terrain[k]; if (world.elev[k] > 0 && (t === T.grass || t === T.plains || t === T.valley) && dx * dx + dy * dy <= rad * rad * (0.6 + r() * 0.6)) world.terrain[k] = T.farmland; }
    }
  };

  Gen.addRoads = function (world, r) {
    const S = world.settlements.filter((s) => s.type !== 'ruins'); if (S.length < 2) return; const { W } = world;
    const inT = new Set([0]); const edges = [];
    while (inT.size < S.length) { let best = null; for (const a of inT) for (let b = 0; b < S.length; b++) { if (inT.has(b)) continue; const d = Math.hypot(S[a].x - S[b].x, S[a].y - S[b].y); if (!best || d < best[2]) best = [a, b, d]; } inT.add(best[1]); edges.push(best); }
    for (let k = 0; k < Math.floor(S.length / 4); k++) { const a = r.int(0, S.length - 1); let bb = -1, bd = 1e9; for (let b = 0; b < S.length; b++) { if (b === a || edges.some((e) => (e[0] === a && e[1] === b) || (e[0] === b && e[1] === a))) continue; const d = Math.hypot(S[a].x - S[b].x, S[a].y - S[b].y); if (d < bd) { bd = d; bb = b; } } if (bb >= 0) edges.push([a, bb, bd]); }
    for (const [a, b, d] of edges) {
      if (d > 90) continue; const A = S[a], B = S[b];
      const path = Gen.findPath(world, Math.floor(A.y) * W + Math.floor(A.x), Math.floor(B.y) * W + Math.floor(B.x), 25); if (!path) continue;
      let pts = path.map((k) => [(k % W) + 0.5, ((k / W) | 0) + 0.5]); pts[0] = [A.x, A.y]; pts[pts.length - 1] = [B.x, B.y]; pts = MA.geom.simplify(pts, 0.7);
      const minor = ['village', 'farming', 'mining'].includes(A.type) && ['village', 'farming', 'mining'].includes(B.type);
      world.lines.push({ id: U.uid('ln'), kind: minor ? 'trail' : 'road', points: pts, width: 1, name: '' });
    }
  };

  Gen.addLabels = function (world, r, dOcean) {
    const { W, H } = world; const nK = Math.max(1, Math.round(W * H / 40000)) + r.int(0, 1); const used = [];
    let tries = 0; while (used.filter((u) => u.style === 'region').length < nK && tries++ < 500) {
      const x = r.int(Math.round(W * 0.2), Math.round(W * 0.8)), y = r.int(Math.round(H * 0.1), Math.round(H * 0.9)); const i = y * W + x; if (dOcean[i] < 7) continue; if (used.some((u) => Math.hypot(u.x - x, u.y - y) < W / 4)) continue;
      if (world.settlements.some((s) => Math.hypot(s.x - x, s.y - y) < 4)) continue;
      used.push({ id: U.uid('lbl'), x, y, text: MA.names.kingdom(r).toUpperCase(), size: Math.round(Math.max(4, W / 55) * 10) / 10, style: 'region', angle: (r() - 0.5) * 0.2, color: '' });
    }
    // seas: water cells far from land
    const D = new Float32Array(W * H).fill(1e9); const q = []; for (let i = 0; i < W * H; i++) if (world.elev[i] > 0) { D[i] = 0; q.push(i); }
    for (let h = 0; h < q.length; h++) { const c = q[h]; const cx = c % W, cy = (c / W) | 0; for (const [dx, dy] of NB8.slice(0, 4)) { const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const k = ny * W + nx; if (D[k] > D[c] + 1) { D[k] = D[c] + 1; q.push(k); } } }
    const nS = r.int(1, 3); tries = 0; let made = 0;
    while (made < nS && tries++ < 800) { const x = r.int(Math.round(W * 0.22), Math.round(W * 0.78)), y = r.int(Math.round(H * 0.08), Math.round(H * 0.92)); const i = y * W + x; if (D[i] < 9) continue; if (used.some((u) => Math.hypot(u.x - x, u.y - y) < W / 4)) continue; used.push({ id: U.uid('lbl'), x, y, text: MA.names.sea(r), size: Math.round(Math.max(3, W / 75) * 10) / 10, style: 'water', angle: (r() - 0.5) * 0.3, color: '' }); made++; }
    world.labels.push(...used);
  };


  // Build a world from a hand-drawn sketch (the New Map Wizard).
  // opt: { name, W, H, seed, mask: Float32Array land coverage 0..1, hints: Uint8Array terrain id per cell (255 = none),
  //        lines: [{ kind, points (cells) }], rough 0..1, climate -0.4..0.4, autoBiomes, autoRelief, rivers (extra count) }
  Gen.fromSketch = function (opt) {
    const W = opt.W, H = opt.H, N = W * H, seed = opt.seed >>> 0, r = U.rng(seed); const asp = W / H;
    const world = MA.World.create(opt.name, W, H, seed);
    const n = U.makeNoise(seed), nm = U.makeNoise(seed + 101), nw = U.makeNoise(seed + 202), nt = U.makeNoise(seed + 303);
    // soften the drawn mask a little so strokes become natural shores
    let B = Float32Array.from(opt.mask); const tmp = new Float32Array(N);
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, c = 0; for (let d = -1; d <= 1; d++) { const X = x + d; if (X >= 0 && X < W) { s += B[y * W + X]; c++; } } tmp[y * W + x] = s / c; }
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, c = 0; for (let d = -1; d <= 1; d++) { const Y = y + d; if (Y >= 0 && Y < H) { s += tmp[Y * W + x]; c++; } } B[y * W + x] = s / c; }
    }
    const rough = U.clamp(opt.rough == null ? 0.5 : opt.rough, 0, 1);
    // signed distance (cells) to the drawn shore, then shift it with noise: roughness turns straight strokes into bays, coves and islets
    const H4 = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [1, 1, 1.414]];
    const dist = (isSeed) => { const D = new Float32Array(N).fill(1e9); const heap = new Heap(); for (let i = 0; i < N; i++) if (isSeed(i)) { D[i] = 0; heap.push(0, i); }
      while (heap.size) { const c = heap.pop(); const dc = D[c]; const cx = c % W, cy = (c / W) | 0; for (const [dx, dy, w8] of H4) { const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const j = Y * W + X; const nd = dc + (w8 || 1); if (nd < D[j]) { D[j] = nd; heap.push(nd, j); } } } return D; };
    const sIn = dist((i) => B[i] < 0.5), sOut = dist((i) => B[i] >= 0.5);
    const amp = rough * Math.max(3, Math.min(W, H) / 22);
    const land = new Uint8Array(N);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, nx = x / W, ny = y / H;
      const sd = B[i] >= 0.5 ? sIn[i] - 0.5 + (B[i] - 0.5) : -(sOut[i] - 0.5) + (B[i] - 0.5);
      const nz = 0.85 * nw.fbm(nx * 7 * asp + 11, ny * 7 + 3, 5) + 0.45 * n.fbm(nx * 22 * asp + 3, ny * 22 + 7, 3);
      land[i] = sd + amp * nz > 0 ? 1 : 0; }
    // painted lakes are water inside land, but keep them "land" for the height field
    const H8 = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    const bfs = (isSeed) => { const D = new Float32Array(N).fill(1e9); const q = []; for (let i = 0; i < N; i++) if (isSeed(i)) { D[i] = 0; q.push(i); }
      for (let k = 0; k < q.length; k++) { const c = q[k], cx = c % W, cy = (c / W) | 0; for (const [dx, dy] of H8) { const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const j = Y * W + X; if (D[j] > D[c] + 1) { D[j] = D[c] + 1; q.push(j); } } } return D; };
    const dIn = bfs((i) => !land[i]), dOut = bfs((i) => land[i]);
    const hints = opt.hints, autoRelief = opt.autoRelief !== false; const kIn = Math.max(6, W / 28), kOut = Math.max(5, W / 40);
    const hv = new Float32Array(N);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, nx = x / W, ny = y / H;
      if (land[i]) { let v = 0.05 + (autoRelief ? 0.44 : 0.3) * (1 - Math.exp(-dIn[i] / kIn)) + (autoRelief ? 0.17 : 0.08) * n.fbm(nx * 7 * asp, ny * 7, 4); if (!autoRelief) v = Math.min(v, 0.45);
        const ht = hints ? hints[i] : 255;
        if (ht === T.mountains) v = Math.max(v, 0.74 + 0.18 * (0.5 + 0.5 * n.fbm(nx * 20 * asp, ny * 20, 2)));
        else if (ht === T.hills) v = Math.max(Math.min(v, 0.6), 0.52 + 0.06 * n(nx * 30, ny * 30));
        else if (ht !== 255 && v > 0.6) v = 0.6;
        hv[i] = Math.max(0.02, v); }
      else hv[i] = -(0.04 + 0.62 * (1 - Math.exp(-dOut[i] / kOut))) - 0.05 * Math.abs(n.fbm(nx * 9, ny * 9, 2)); }
    const HMAX = 0.95;
    for (let i = 0; i < N; i++) world.elev[i] = land[i] ? U.clamp(Math.round(2 + hv[i] / HMAX * 125), 1, 127) : U.clamp(Math.round(-3 + hv[i] / 0.7 * 124), -127, -1);
    const clim = opt.climate || 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!land[i]) { world.terrain[i] = T.grass; continue; }
      const ht = hints ? hints[i] : 255; if (ht !== 255) { world.terrain[i] = ht; continue; }
      const nx = x / W, ny = y / H; const hN = hv[i] / HMAX;
      if (!opt.autoBiomes) { world.terrain[i] = hN > 0.66 ? T.mountains : hN > 0.5 ? T.hills : T.grass; continue; }
      const temp = 1 - Math.abs(ny - 0.62) * 1.75 - hN * 0.45 + nt.fbm(nx * 4, ny * 4, 3) * 0.3 + clim;
      const moist = nm.fbm(nx * 4.5 * asp, ny * 4.5, 4) * 0.75 + 0.5 + (dIn[i] < 4 ? 0.08 : 0) - (dIn[i] > 25 ? 0.08 : 0);
      world.terrain[i] = Gen.biomeAt(hN, temp, moist, dIn[i], nx, ny, nw, nt); }
    const wet = (p) => { const X = U.clamp(Math.floor(p[0]), 0, W - 1), Y = U.clamp(Math.floor(p[1]), 0, H - 1); const i = Y * W + X; return !land[i] || (hints && hints[i] === T.lake); };
    // a river drawn across a lake or a bay carries on along the other side: every stretch on land is kept, with a little of the water at each end
    const dryRuns = (pts) => { const dense = []; for (let k = 0; k < pts.length - 1; k++) { const a = pts[k], b = pts[k + 1]; const n2 = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5)); for (let q = 0; q < n2; q++) dense.push([a[0] + (b[0] - a[0]) * q / n2, a[1] + (b[1] - a[1]) * q / n2]); } dense.push(pts[pts.length - 1]);
      const runs = []; let from = -1; for (let k = 0; k <= dense.length; k++) { const on = k < dense.length && !wet(dense[k]); if (on && from < 0) from = k; else if (!on && from >= 0) { if (k - from > 5) runs.push(dense.slice(Math.max(0, from - 1), Math.min(dense.length, k + 1))); from = -1; } } return runs; };
    for (const ln of opt.lines || []) { if (!ln.points || ln.points.length < 2) continue; const river = ln.kind === 'river';
      for (const pts of river ? dryRuns(ln.points) : [ln.points]) { const o = { id: U.uid('ln'), kind: ln.kind, points: MA.geom.simplify(pts, 0.35), width: ln.width || (river ? (ln.stream ? 0.55 : 1.15) : 1), name: ln.name || '', drawn: true }; if (ln.width) o.kept = true; if (ln.stream) o.stream = true; if (ln.style) o.style = ln.style; world.lines.push(o); } }
    if (opt.rivers) Gen.addRivers(world, hv, r, opt.rivers);
    return { world, dOcean: dIn, rng: r };
  };

  // island stamp used by coastline tools
  Gen.stampIsland = function (world, cx, cy, rad, seed, strength = 1) {
    const n = U.makeNoise(seed); const { W, H } = world; const R = Math.ceil(rad * 1.4);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const x = Math.round(cx + dx), y = Math.round(cy + dy); if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const ang = Math.atan2(dy, dx); const rr = rad * (0.7 + 0.45 * n.fbm(Math.cos(ang) * 1.5 + 10, Math.sin(ang) * 1.5 + 10, 4) + 0.25 * n(dx * 0.25, dy * 0.25));
      const d = Math.hypot(dx, dy) / Math.max(rr, 0.5); if (d >= 1) continue; const i = y * W + x; const target = Math.round(4 + (1 - d) * 40 * strength);
      if (world.elev[i] < target) { if (world.elev[i] <= 0) world.terrain[i] = d > 0.8 && n(x * 0.3, y * 0.3) > 0.1 ? T.beach : (d < 0.25 && rad > 6 ? T.hills : T.grass); world.elev[i] = target; }
    }
  };
})(window.MA);
