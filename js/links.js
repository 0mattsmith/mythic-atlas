/* D&D Map Builder - links between settlements: roads, paths, rivers and streams that join two places.
   A link is an ordinary world line (kind road / trail / river) with extra data, so selecting, layers, undo, 3D and armies all keep working:
     ln.style            how a road looks (a key of Links.TYPES); older roads may have none and count as a dirt road, or a footpath if a trail
     ln.link             { a, b, self, direct, wiggle, seed, ja, jb, sa, sb, over, h, at }
                           a, b     settlement ids, or '' for an end in open country, which then sits at pa or pb: [x, y]
                           ja, jb   how it joins each settlement (Links.JOINS)
                           drawn    true when the course was drawn by hand and the link was added afterwards
                           sa, sb   side it arrives from      over    what carries it across water: stone | wood | rope | ford | none
                           h        fingerprint of the generated points: when it differs, the user has reshaped the line by hand
     ln.cross[otherId]   what happens where two roads meet: { mode: 'join' | 'bridge', top: <line id>, style }
     ln.barred, ln.toll  a road closed to travellers; gold pieces to use it. settlement.toll: gold pieces to enter it.
     settlement.seaTolls = { other settlement's id: gold pieces }, taken at this end of the sea route between the two
   On bridge markers: tall (feet from the water to the deck, js/bridge-height.js), clear (feet of headroom in older worlds), draw (a drawbridge, lifts for boats), shut (drawbridge kept down), barred (closed by land), toll (gold pieces to cross by land).
   Things a link builds for itself (bridges, a boathouse, the channel round a gated town, streets in a town plan) carry linkOf: <line id>
   so they follow the link when it changes and go when it goes. Loads after war-ui.js. Drawing, traffic and panels are in links-ui.js. */
'use strict';
(function (MA) {
  const U = MA.util, G = MA.geom, D = MA.draw, T = MA.T, TR = MA.ThroughRoads;
  const TYPES = {
    royal: { name: 'Royal Highway', kind: 'road', rank: 6, width: 2.2, town: 'road_main', townW: 26, icon: 'road', speed: 32, hint: 'a wide paved highway' },
    cobbled: { name: 'Cobbled Road', kind: 'road', rank: 5, width: 1.6, town: 'road_main', townW: 20, icon: 'stone-path', speed: 29, hint: 'a cobbled road' },
    gravel: { name: 'Gravel Road', kind: 'road', rank: 4, width: 1.4, town: 'road', townW: 15, icon: 'road', speed: 26, hint: 'a gravel road' },
    dirt: { name: 'Dirt Road', kind: 'road', rank: 3, width: 1.2, town: 'road', townW: 13, icon: 'road', speed: 24, hint: 'a dirt road' },
    track: { name: 'Cart Track', kind: 'trail', rank: 2, width: 1.5, town: 'road', townW: 10, icon: 'mine-wagon', speed: 21, hint: 'a rutted cart track' },
    path: { name: 'Footpath', kind: 'trail', rank: 1, width: 0.9, town: 'path', townW: 6, icon: 'stone-path', speed: 18, hint: 'a narrow footpath' },
    river: { name: 'River', kind: 'river', rank: 9, width: 1.5, town: 'river', townW: 34, icon: 'waves', speed: 45, hint: 'a river boats can use' },
    stream: { name: 'Stream', kind: 'river', rank: 8, width: 0.7, town: 'stream', townW: 14, icon: 'wave-crest', speed: 30, hint: 'a stream for small boats' },
  };
  const JOINS = {
    road: [['centre', 'Into the centre'], ['street', 'Join the nearest street'], ['edge', 'Stop at the edge']],
    river: [['centre', 'Into the town, to a harbour basin'], ['edge', 'Landing just outside'], ['gated', 'Gated: boathouse, and a channel round the town']],
  };
  const SIDES = [['', 'Best way in'], ['n', 'North'], ['ne', 'North-east'], ['e', 'East'], ['se', 'South-east'], ['s', 'South'], ['sw', 'South-west'], ['w', 'West'], ['nw', 'North-west']];
  const ANG = { e: 0, se: 1, s: 2, sw: 3, w: 4, nw: 5, n: 6, ne: 7 };
  const RING = 0.95; // where a link meets the outside of a settlement, as a share of its footprint (3D and the town plan change over at 0.9)

  if (!MA.BUILDINGS.boathouse) MA.BUILDINGS.boathouse = { name: 'Boathouse', cat: 'infrastructure', w: 44, h: 30, draw: 'gable', roof: '#6d5a3a', style: 'wood', icon: 'sailboat' };
  if (!MA.MARKERS.boathouse) MA.MARKERS.boathouse = { name: 'Boathouse', icon: 'sailboat' };
  const Links = MA.Links = { TYPES, JOINS, SIDES, RING };
  const isRoad = Links.isRoad = (ln) => ln.kind === 'road' || ln.kind === 'trail';
  Links.isWater = (ln) => ln.kind === 'river';
  const waterType = (ln) => (ln.water && ln.water.type) || (ln.link && ln.link.type === 'stream' ? 'stream' : 'river');
  Links.styleKey = (ln) => (ln.kind === 'river' ? waterType(ln) : ln.style && TYPES[ln.style] && TYPES[ln.style].kind === ln.kind ? ln.style : ln.kind === 'trail' ? 'path' : 'dirt');
  const styleOf = Links.styleOf = (ln) => TYPES[Links.styleKey(ln)];
  Links.widthOf = (ln) => (MA.WORLD_LINES[ln.kind] || MA.WORLD_LINES.road).width * (ln.width || 1); // in map cells
  // the line exactly as the map draws it; rivers may meander a little (water.js)
  const curve = Links.curve = (ln) => (ln.kind === 'river' && MA.Water && MA.Water.riverPath ? MA.Water.riverPath(ln) : D.smoothPts(ln.points));
  const lineById = Links.lineById = (w, id) => w.lines.find((l) => l.id === id);
  const stlById = Links.stlById = (w, id) => w.settlements.find((s) => s.id === id);
  const townOf = Links.townOf = (w, s) => (s && s.townId && w.towns ? w.towns[s.townId] || null : null);
  // what one end of a link is tied to: a settlement, or a spot in open country that behaves like a tiny one
  const endOf = Links.endOf = (w, L, e) => (L[e] ? stlById(w, L[e]) : L['p' + e] ? { id: '', free: true, name: e === 'a' ? 'the start' : 'the end', x: L['p' + e][0], y: L['p' + e][1] } : null);
  Links.linksOf = (w, s) => w.lines.filter((l) => l.link && (l.link.a === s.id || l.link.b === s.id));
  Links.nameOf = (w, ln) => { if (ln.name) return ln.name; const L = ln.link; const a = L && stlById(w, L.a), b = L && stlById(w, L.b); return a && b ? `${a.name} to ${b.name}` : a || b ? `${styleOf(ln).name} ${a ? 'from ' + a.name : 'to ' + b.name}` : styleOf(ln).name; };
  const fingerprint = (pts) => { let h = pts.length; for (const p of pts) h = (Math.imul(h, 31) + Math.round(p[0] * 100) * 7 + Math.round(p[1] * 100)) | 0; return h; };
  Links.fingerprint = fingerprint;
  Links.isManual = (ln) => !!(ln.link && (ln.link.drawn || (ln.link.h != null && ln.link.h !== fingerprint(ln.points))));
  const round = (p, k = 100) => [Math.round(p[0] * k) / k, Math.round(p[1] * k) / k];

  // Roads with the same name are the same road: picking a name joins it, and renaming the road renames every part.
  Links.roadNames = (w) => [...new Set(w.lines.filter((l) => isRoad(l) && l.name).map((l) => l.name))].sort((a, b) => a.localeCompare(b));
  Links.renameRoad = (w, from, to) => { let n = 0; for (const l of w.lines) if (isRoad(l) && l.name === from) { l.name = to; n++; } return n; };

  // ---------------------------------------------------------------- polylines
  const cumLen = (pts) => { const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return c; };
  const at = (pts, cum, s) => { const L = cum[cum.length - 1]; s = U.clamp(s, 0, L); let lo = 1, hi = cum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < s) lo = m + 1; else hi = m; } const a = pts[lo - 1], b = pts[lo]; const t = (s - cum[lo - 1]) / (cum[lo] - cum[lo - 1] || 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, Math.atan2(b[1] - a[1], b[0] - a[0])]; };
  const slice = (pts, cum, s0, s1) => { const L = cum[cum.length - 1]; s0 = U.clamp(s0, 0, L); s1 = U.clamp(s1, 0, L); const out = [at(pts, cum, s0).slice(0, 2)]; for (let i = 0; i < pts.length; i++) if (cum[i] > s0 + 1e-6 && cum[i] < s1 - 1e-6) out.push(pts[i]); out.push(at(pts, cum, s1).slice(0, 2)); return out; };
  const resample = (pts, step) => { const c = cumLen(pts), L = c[c.length - 1]; const n = Math.max(2, Math.round(L / step)); const out = []; for (let i = 0; i <= n; i++) out.push(at(pts, c, L * i / n).slice(0, 2)); return out; };
  const relax = (pts, times) => { for (let k = 0; k < times; k++) pts = pts.map((p, i) => (i && i < pts.length - 1 ? [p[0] * 0.5 + (pts[i - 1][0] + pts[i + 1][0]) * 0.25, p[1] * 0.5 + (pts[i - 1][1] + pts[i + 1][1]) * 0.25] : p)); return pts; };
  const nearestOn = (pts, cum, x, y) => { let b2 = 1e18, bd = 1e9, bs = 0; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-9; let t = ((x - a[0]) * dx + (y - a[1]) * dy) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = a[0] + dx * t - x, ey = a[1] + dy * t - y, d2 = ex * ex + ey * ey; if (d2 < b2) { b2 = d2; bd = Math.hypot(ex, ey); bs = cum[i - 1] + Math.sqrt(l2) * t; } } return { d: bd, s: bs }; };
  Links.poly = { cumLen, at, slice, resample, relax, nearestOn };

  // ---------------------------------------------------------------- finding a way: A* on any grid
  class Heap { constructor() { this.p = []; this.v = []; } push(p, v) { const P = this.p, V = this.v; let i = P.length; P.push(p); V.push(v); while (i) { const j = (i - 1) >> 1; if (P[j] <= p) break; P[i] = P[j]; V[i] = V[j]; i = j; } P[i] = p; V[i] = v; }
    pop() { const P = this.p, V = this.v, out = V[0], p = P.pop(), v = V.pop(), n = P.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && P[c + 1] < P[c]) c++; if (P[c] >= p) break; P[i] = P[c]; V[i] = V[c]; i = c; } P[i] = p; V[i] = v; } return out; } }
  const NB = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142]];
  // cost(x, y) must be 1 or more. Returns the cells from start to goal.
  // step(from, to), if given, adds the cost of one step in that direction
  const findWay = (w, h, start, goal, cost, step) => {
    const N = w * h, best = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), done = new Uint8Array(N), C = new Float32Array(N); const heap = new Heap();
    const c = (i) => C[i] || (C[i] = cost(i % w, (i / w) | 0)); const s = start[1] * w + start[0], e = goal[1] * w + goal[0]; best[s] = 0; heap.push(0, s);
    while (heap.p.length) { const i = heap.pop(); if (done[i]) continue; done[i] = 1; if (i === e) break; const x = i % w, y = (i / w) | 0;
      for (const [dx, dy, L] of NB) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const n = Y * w + X; if (done[n]) continue; const v = best[i] + L * (c(i) + c(n)) / 2 + (step ? step(i, n) : 0); if (v < best[n]) { best[n] = v; from[n] = i; heap.push(v + Math.hypot(goal[0] - X, goal[1] - Y), n); } } }
    const out = []; for (let i = e; i >= 0; i = from[i]) out.push([i % w, (i / w) | 0]); return out.reverse();
  };

  // the exact curve the town plan draws through a street's points (MA.geom.smoothPath), as a polyline: 3D builds its streets on it
  G.curvePts = G.curvePts || ((pts, closed) => { const n = pts.length; if (n < 3) return pts.slice(); const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; const out = []; const seg = (s, c, e) => { for (let k = 1; k <= 6; k++) { const u = k / 6, v = 1 - u; out.push([v * v * s[0] + 2 * u * v * c[0] + u * u * e[0], v * v * s[1] + 2 * u * v * c[1] + u * u * e[1]]); } };
    if (closed) { out.push(mid(pts[n - 1], pts[0])); for (let i = 0; i < n; i++) seg(mid(pts[(i + n - 1) % n], pts[i]), pts[i], mid(pts[i], pts[(i + 1) % n])); return out; }
    out.push(pts[0].slice()); for (let i = 1; i < n - 1; i++) seg(i === 1 ? pts[0] : mid(pts[i - 1], pts[i]), pts[i], mid(pts[i], pts[i + 1])); out.push(pts[n - 1].slice()); return out; });

  Links.findWay = findWay;
  const wetCell = (w, x, y) => { x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= w.W || y >= w.H) return true; const i = y * w.W + x; return w.elev[i] <= 0 || w.terrain[i] === T.lake; };
  Links.wet = wetCell;
  const GROUND = { grass: 1, plains: 1, farmland: 1.05, valley: 1, beach: 1.3, forest: 1.5, ancient: 1.9, hills: 1.8, desert: 1.4, dunes: 1.8, tundra: 1.4, snow: 1.7, marsh: 2.4, swamp: 3, mountains: 6, cliffs: 5, volcanic: 4, lake: 16 };
  const frameOf = (w, s) => (s.free ? { rx: 1e-3, ry: 1e-3, k: 1 } : TR.frame(w, s, townOf(w, s)));
  const qOf = (F, s, p) => Math.hypot((p[0] - s.x) / F.rx, (p[1] - s.y) / F.ry); // 1 = edge of the settlement's footprint
  Links.frameOf = frameOf; Links.qOf = qOf;

  // How a river would get from a spring at A to a mouth at B. It keeps to low ground and the bottoms of valleys, climbs as little
  // as it can, goes round mountains, hills and other places, and does not run beside or over rivers that are already there if it can help it.
  // direct 0 = goes a long way round for easy ground, 1 = as straight as the land allows. Returns { pts, cost(x, y) }.
  const RISE = { mountains: 11, cliffs: 8, volcanic: 7, hills: 3, dunes: 0.6, desert: 0.3 };
  function riverWay(w, A, B, direct, ends, skip, seed) {
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]), pad = Math.max(14, L * 0.55); const x0 = Math.max(0, Math.floor(Math.min(A[0], B[0]) - pad)), y0 = Math.max(0, Math.floor(Math.min(A[1], B[1]) - pad)), x1 = Math.min(w.W - 1, Math.ceil(Math.max(A[0], B[0]) + pad)), y1 = Math.min(w.H - 1, Math.ceil(Math.max(A[1], B[1]) + pad));
    const gw = x1 - x0 + 1, gh = y1 - y0 + 1, N = gw * gh; const care = 0.06 + 1.7 * Math.pow(1 - direct, 1.3), firm = Math.max(care, 0.6); // high ground, towns and other rivers are avoided however direct it is
    const at0 = (gx, gy) => (gy + y0) * w.W + gx + x0;
    // running totals give the average height round any cell quickly
    const S = new Float64Array((gw + 1) * (gh + 1)); for (let y = 0; y < gh; y++) { let row = 0; for (let x = 0; x < gw; x++) { row += Math.max(0, w.elev[at0(x, y)]); S[(y + 1) * (gw + 1) + x + 1] = S[y * (gw + 1) + x + 1] + row; } }
    const mean = (x, y, q) => { const a = Math.max(0, x - q), b = Math.max(0, y - q), c = Math.min(gw, x + q + 1), d = Math.min(gh, y + q + 1); return (S[d * (gw + 1) + c] - S[b * (gw + 1) + c] - S[d * (gw + 1) + a] + S[b * (gw + 1) + a]) / ((c - a) * (d - b)); };
    const H = new Float32Array(N); for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) H[y * gw + x] = mean(x, y, 1);
    const near = (x, y, q) => Math.hypot(x - A[0], y - A[1]) < q || Math.hypot(x - B[0], y - B[1]) < q;
    const old = new Uint8Array(N); for (const l of w.lines) if (l.kind === 'river' && l.id !== skip && l.points.length > 1) for (const p of resample(curve(l), 0.6)) { const X = Math.floor(p[0]) - x0, Y = Math.floor(p[1]) - y0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = X + i, b = Y + j; if (a >= 0 && b >= 0 && a < gw && b < gh) old[b * gw + a] = Math.max(old[b * gw + a], i || j ? 1 : 2); } }
    const own = w.lines.find((l) => l.id === skip), was = new Map(own && own.pool && own.pool.line === skip ? own.pool.cells.map((c) => [c[1] * w.W + c[0], c[2]]) : []); const ground = (i) => MA.TERRAIN[was.has(i) ? was.get(i) : w.terrain[i]].key; // its own pool is not there yet as far as its course goes
    const others = w.settlements.filter((s) => !ends.includes(s.id) && s.x > x0 - 3 && s.x < x1 + 3 && s.y > y0 - 3 && s.y < y1 + 3).map((s) => [s, frameOf(w, s)]); const nz = U.makeNoise((seed || 1) >>> 0);
    const cost = (gx, gy) => { const k = gy * gw + gx, i = at0(gx, gy), e = w.elev[i], x = gx + x0 + 0.5, y = gy + y0 + 0.5; const key = ground(i); let c, no = 0;
      if (key === 'lake') c = 0.2; else if (e <= 0) c = 5;
      else { no = RISE[key] || 0; c = U.clamp((H[k] - mean(gx, gy, 5) + 3) / 2.5, 0, 4) + H[k] / 50; if (!RISE[key]) for (const [dx, dy] of NB) { const X = gx + dx, Y = gy + dy; if (X >= 0 && Y >= 0 && X < gw && Y < gh && (RISE[ground(at0(X, Y))] || 0) > 5) { c += 1.5; break; } } }
      c += Math.max(0, nz(x * 0.16, y * 0.16)) * 1.2; if (old[k] && !near(x, y, 3)) no += old[k] === 2 ? 14 : 5;
      for (const [s, F] of others) if (qOf(F, s, [x, y]) < 1.2) { no += 14; break; }
      return 1 + c * care + no * firm; };
    const cl = (p) => [U.clamp(Math.floor(p[0]) - x0, 0, gw - 1), U.clamp(Math.floor(p[1]) - y0, 0, gh - 1)]; const cells = findWay(gw, gh, cl(A), cl(B), cost, (i, n) => (H[n] > H[i] ? (H[n] - H[i]) * 3 * care : 0)); // water does not run uphill
    let pts = cells.map((c) => [c[0] + x0 + 0.5, c[1] + y0 + 0.5]); pts[0] = A; if (pts.length > 1) pts[pts.length - 1] = B; else pts.push(B);
    return { pts: G.simplify(relax(pts, 3), 0.2), cost: (x, y) => { x = Math.floor(x) - x0; y = Math.floor(y) - y0; return x < 0 || y < 0 || x >= gw || y >= gh ? 99 : cost(x, y); } };
  }
  // a river whose mouth is in open country stops as soon as it reaches water: another river, or the sea or lake it was heading for
  function endAtWater(w, pts, skip) {
    const P = resample(pts, 0.25), n = P.length, B = P[n - 1], rivers = w.lines.filter((l) => l.kind === 'river' && l.id !== skip && l.points.length > 1).map((l) => { const c = curve(l); return { c, cum: cumLen(c) }; });
    for (let i = 0; i < n; i++) { if (Math.hypot(P[i][0] - P[0][0], P[i][1] - P[0][1]) < 2.5) continue; for (const q of rivers) { const r = nearestOn(q.c, q.cum, P[i][0], P[i][1]); if (r.d < 0.25) return G.simplify(P.slice(0, i), 0.05).concat([at(q.c, q.cum, r.s).slice(0, 2)]); } }
    const own = w.lines.find((l) => l.id === skip), mine = own && own.pool && own.pool.line === skip ? new Set(own.pool.cells.map((c) => c[1] * w.W + c[0])) : null; if (!wetCell(w, B[0], B[1]) || (mine && mine.has(Math.floor(B[1]) * w.W + Math.floor(B[0])))) return pts; let i = n - 1; while (i > 1 && wetCell(w, P[i - 1][0], P[i - 1][1])) i--; i = Math.min(n - 1, i + 5); return i < 6 ? pts : G.simplify(P.slice(0, i + 1), 0.05);
  }

  // the way a road would take between two points, before any wiggle. direct 1 = as the crow flies, 0 = the easiest going
  function wayBetween(w, A, B, direct, ends) {
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (direct >= 0.995 || L < 2) return [A, B];
    const pad = Math.max(10, L * 0.35); const x0 = Math.max(0, Math.floor(Math.min(A[0], B[0]) - pad)), y0 = Math.max(0, Math.floor(Math.min(A[1], B[1]) - pad)), x1 = Math.min(w.W - 1, Math.ceil(Math.max(A[0], B[0]) + pad)), y1 = Math.min(w.H - 1, Math.ceil(Math.max(A[1], B[1]) + pad));
    const gw = x1 - x0 + 1, gh = y1 - y0 + 1; const care = Math.pow(1 - direct, 1.3) * 1.6;
    const others = w.settlements.filter((s) => !ends.includes(s.id) && s.x > x0 - 3 && s.x < x1 + 3 && s.y > y0 - 3 && s.y < y1 + 3).map((s) => { const F = frameOf(w, s); return [s, F]; });
    const rv = new Set(); for (const l of w.lines) if (l.kind === 'river') for (const p of resample(curve(l), 0.7)) rv.add(Math.floor(p[1]) * w.W + Math.floor(p[0])); // roads cross rivers seldom rather than weave over them
    const cost = (gx, gy) => { const x = gx + x0, y = gy + y0, i = y * w.W + x; const e = w.elev[i], wet = e <= 0 || w.terrain[i] === T.lake; const key = MA.TERRAIN[w.terrain[i]].key; let c;
{ c = wet ? 16 : GROUND[key] || 1; const r = x < w.W - 1 ? w.elev[i + 1] - e : 0, d = y < w.H - 1 ? w.elev[i + w.W] - e : 0; if (!wet) c += Math.min(3, Math.hypot(r, d) * 0.06); }
      if (rv.has(i)) c += 7;
      for (const [s, F] of others) if (qOf(F, s, [x + 0.5, y + 0.5]) < 1.05) { c += 8; break; } // go round other places rather than through them
      return 1 + (c - 1) * care + (wet ? 14 : 0); /* however direct it is, a road keeps out of lakes and the sea */ };
    const cl = (p) => [U.clamp(Math.floor(p[0]) - x0, 0, gw - 1), U.clamp(Math.floor(p[1]) - y0, 0, gh - 1)];
    const cells = findWay(gw, gh, cl(A), cl(B), cost); const pts = cells.map((c) => [c[0] + x0 + 0.5, c[1] + y0 + 0.5]); pts[0] = A; if (pts.length > 1) pts[pts.length - 1] = B; else pts.push(B);
    return relax(G.simplify(relax(pts, 3), 0.25), 0);
  }
  function addWiggle(w, pts, amount, seed, water, cost) {
    const c = cumLen(pts), L = c[c.length - 1]; if (L < 1.5) return pts; const wave = U.clamp(L / 5, 3, 14); const nz = U.makeNoise(seed || 1); const out = resample(pts, Math.max(0.7, wave / 6)); const n = out.length;
    if (amount > 0.01) { const src = out.map((p) => p.slice()); const amp = amount * wave * 0.55;
      for (let i = 1; i < n - 1; i++) { const a = src[i - 1], b = src[i + 1]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l; const s = i / (n - 1) * L; const fade = Math.min(1, s / wave, (L - s) / wave);
        let o = (nz(s / wave * 2 + 3.3, 7.7) * 1.25 + nz(s / wave * 4.5, 31.1) * 0.45) * amp * fade; const p = src[i]; const wet = wetCell(w, p[0], p[1]);
        if (!water) for (let k = 0; k < 3 && !wet && wetCell(w, p[0] + nx * o, p[1] + ny * o); k++) o *= k < 2 ? 0.4 : 0; // keep roads out of the water
        if (cost) { const lim = cost(p[0], p[1]) + 2.2; for (let k = 0; k < 5 && cost(p[0] + nx * o, p[1] + ny * o) > lim; k++) o *= k < 4 ? 0.55 : 0; } // bends stay on the valley floor
        out[i] = [U.clamp(p[0] + nx * o, 0.2, w.W - 0.2), U.clamp(p[1] + ny * o, 0.2, w.H - 0.2)]; } }
    return G.simplify(relax(out, 1), 0.1);
  }
  // cut a line where it first leaves (from the start) a settlement's ring
  function trimStart(pts, s, F, ring) {
    const P = resample(pts, 0.25); let k = 0; while (k < P.length - 2 && qOf(F, s, P[k]) < ring) k++; if (!k) return pts;
    let a = P[k - 1], b = P[k]; for (let i = 0; i < 12; i++) { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (qOf(F, s, m) < ring) a = m; else b = m; } return [b].concat(G.simplify(P.slice(k), 0.05).slice(P.length - k > 1 ? 1 : 0));
  }
  const stopsShort = (ln, j) => j === 'edge' || j === 'gated';

  // works out the points of a link from its settings
  Links.trace = (w, ln) => {
    const L = ln.link, a = endOf(w, L, 'a'), b = endOf(w, L, 'b'); if (!a || !b) return null; const water = ln.kind === 'river'; const Fa = frameOf(w, a), Fb = frameOf(w, b);
    const gate = (s, F, side) => { if (!side) return null; const t = ANG[side] * Math.PI / 4; return [U.clamp(s.x + Math.cos(t) * F.rx * 1.25, 0.5, w.W - 0.5), U.clamp(s.y + Math.sin(t) * F.ry * 1.25, 0.5, w.H - 0.5)]; };
    const A = [a.x, a.y], B = [b.x, b.y], ga = gate(a, Fa, L.sa), gb = gate(b, Fb, L.sb);
    let mid; if (water) { const down = L.flow !== 'ba', p = ga || A, q = gb || B; const R = riverWay(w, down ? p : q, down ? q : p, L.direct, [a.id, b.id], ln.id, L.seed); mid = addWiggle(w, R.pts, L.wiggle, L.seed, true, R.cost); if ((down ? b : a).free) mid = endAtWater(w, mid, ln.id); if (!down) mid = mid.slice().reverse(); }
    else mid = addWiggle(w, wayBetween(w, ga || A, gb || B, L.direct, [a.id, b.id]), L.wiggle, L.seed, false);
    let pts = (ga ? [A] : []).concat(mid, gb ? [B] : []);
    if (stopsShort(ln, L.ja)) pts = trimStart(pts, a, Fa, RING); if (stopsShort(ln, L.jb)) pts = trimStart(pts.slice().reverse(), b, Fb, RING).reverse();
    // boats tie up beside the middle of a town, not underneath its crossroads
    if (water) { if (L.ja === 'centre') pts = trimStart(pts, a, Fa, 0.36); if (L.jb === 'centre') pts = trimStart(pts.slice().reverse(), b, Fb, 0.36).reverse(); }
    // a river that enters a town follows the course on the town plan, so the map, the plan and 3D all agree
    if (water) { const ca = L.ja === 'centre' && townCourse(w, a, ln, Fa, pts), cb = L.jb === 'centre' && townCourse(w, b, ln, Fb, pts.slice().reverse()); const out = (F, s, c) => Math.max(RING, qOf(F, s, c[c.length - 1]) + 0.05); if (ca) pts = ca.concat(trimStart(pts, a, Fa, out(Fa, a, ca))); if (cb) pts = trimStart(pts.slice().reverse(), b, Fb, out(Fb, b, cb)).reverse().concat(cb.slice().reverse()); }
    return pts.map((p) => round(p));
  };
  // the linked river inside a town, from its basin outward, in map cells
  function townCourse(w, s, ln, F, coming) { const t = townOf(w, s); const l = t && (t.lines || []).find((q) => q.fromWorldRiver === ln.id && q.linkOf === ln.id); if (!l) return null;
    if (coming && l.linkH === fingerprint(l.points)) { const c = townCourse(w, s, ln, F), P = trimStart(coming, s, F, RING)[0], o = c[c.length - 1]; const turn = Math.atan2(P[1] - s.y, P[0] - s.x) - Math.atan2(o[1] - s.y, o[0] - s.x); if (Math.cos(turn) < 0.5) return null; } /* it now arrives from another side, and nobody has shaped it on the plan, so the plan lays it out again */ const pts = l.points.map((p) => F.toCell(p[0], p[1])); return qOf(F, s, pts[0]) > qOf(F, s, pts[pts.length - 1]) ? pts.reverse() : pts; }

  // puts the course from a town plan into the end of a river, leaving the rest of its route where it is
  function refit(w, ln, s, e, F) { const c = townCourse(w, s, ln, F); if (!c) return; { const now = curve(ln), cum = cumLen(now), end = endPoint(ln, e), tol = 1 / F.k * 2; if (Math.hypot(end[0] - c[0][0], end[1] - c[0][1]) < tol && c.every((p) => nearestOn(now, cum, p[0], p[1]).d < tol)) return; } /* already there */ const first = (e === 'a') === (ln.link.flow !== 'ba'); let pts = first ? ln.points : ln.points.slice().reverse(); pts = c.concat(trimStart(pts, s, F, Math.max(RING, qOf(F, s, c[c.length - 1]) + 0.05))).map((p) => round(p)); ln.points = first ? pts : pts.reverse(); ln.link.h = fingerprint(ln.points); }
  const frameSig = (w, L) => { const a = endOf(w, L, 'a'), b = endOf(w, L, 'b'); const Fa = frameOf(w, a), Fb = frameOf(w, b); return [a.x, a.y, Fa.rx, b.x, b.y, Fb.rx].map((v) => Math.round(v * 1000) / 1000); };
  // redraw a link from its settings (this drops any hand reshaping)
  Links.frameSig = frameSig;
  Links.retrace = (w, ln, keepExtras) => {
    const pts = Links.trace(w, ln); if (!pts || pts.length < 2) return false; const flow = ln.link.flow === 'ba'; ln.points = flow ? pts.reverse() : pts; ln.link.h = fingerprint(ln.points); ln.link.at = frameSig(w, ln.link);
    if (!keepExtras) Links.extras(w, ln); return true;
  };
  // gives a plain road or river the settings of a route, with both ends free. It keeps the course it has
  Links.adopt = (w, ln) => { const first = ln.points[0], last = ln.points[ln.points.length - 1], water = ln.kind === 'river', type = Links.styleKey(ln), rank = TYPES[type].rank; if (!water) ln.style = type;
    ln.link = { a: '', b: '', pa: first.slice(), pb: last.slice(), self: ln.id, type, direct: 0.35, wiggle: water ? 0.5 : 0.25, seed: (Math.random() * 1e6) | 0, ja: 'centre', jb: 'centre', sa: '', sb: '', over: water ? 'none' : rank >= 5 ? 'stone' : rank >= 2 ? 'wood' : 'ford', flow: 'ab', drawn: true }; };
  // Plans a whole new course for a line with one end moved to p; the other end stays. o: { first, points, link } as it was before
  // (link as JSON). s: a settlement to end at instead of a free spot. last: also build its bridges and so on
  Links.replan = (w, ln, o, p, s, last) => {
    ln.points = o.points; if (o.link) ln.link = JSON.parse(o.link); else { delete ln.link; Links.adopt(w, ln); } const L = ln.link, e = (L.flow === 'ba') !== o.first ? 'a' : 'b', other = e === 'a' ? 'b' : 'a'; if (!L[other]) L['p' + other] = endPoint(ln, other).slice(); if (s && L[other] === s.id) s = null;
    if (s) { if (L[e] !== s.id) { L[e] = s.id; L['j' + e] = 'centre'; L['s' + e] = ''; } delete L['p' + e]; } else { L[e] = ''; L['j' + e] = 'centre'; L['s' + e] = ''; L['p' + e] = round(p); } delete L.drawn; return Links.retrace(w, ln, !last); };
  // Links one end of a road or river that is already on the map to a settlement. The rest of its course stays where it is.
  // e: 'a' (its first point), 'b' (its last), or nothing for whichever free end is nearer.
  Links.attach = (w, ln, e, s) => {
    const water = ln.kind === 'river', auto = !!ln.link && !Links.isManual(ln);
    if (!ln.link) Links.adopt(w, ln);
    const L = ln.link; if (L.a === s.id || L.b === s.id) return null; const d = (k) => { const p = endPoint(ln, k); return L[k] ? Infinity : Math.hypot(p[0] - s.x, p[1] - s.y); }; if (!e) e = d('a') <= d('b') ? 'a' : 'b'; if (L[e]) return null;
    L[e] = s.id; delete L['p' + e]; L['j' + e] = 'centre'; L['s' + e] = '';
    Links.reend(w, ln, e); if (auto) L.h = fingerprint(ln.points); return e;
  };
  // ends of roads and rivers that already touch or stop beside a settlement without being linked to it: [{ ln, e, s, d }], nearest first
  Links.loose = (w, ln, only) => {
    if (ln.kind === 'border' || ln.channelOf || ln.closed || ln.points.length < 2) return []; const L = ln.link, out = []; for (const e of ['a', 'b']) { if (L && L[e]) continue; const p = L ? endPoint(ln, e) : e === 'a' ? ln.points[0] : ln.points[ln.points.length - 1]; let best = null;
      for (const s of only ? [only] : w.settlements) { if (L && (L.a === s.id || L.b === s.id)) continue; const d = Math.hypot(p[0] - s.x, p[1] - s.y); if ((d < 2 || qOf(frameOf(w, s), s, p) < 2) && (!best || d < best.d)) best = { ln, e, s, d }; } if (best) out.push(best); }
    if (out.length === 2 && out[0].s === out[1].s) out.splice(out[0].d <= out[1].d ? 1 : 0, 1); return out.sort((x, y) => x.d - y.d); };
  // the places people can get to along this road or river from a settlement it is linked to: [[settlement, journey]], quickest first
  Links.leads = (w, ln, s) => [...Links.journeys(w, s, ln.kind === 'river' ? 'boat' : 'road')].filter(([, j]) => j.legs.some((l) => l.ln === ln)).sort((x, y) => x[1].days - y[1].days).map(([id, j]) => [stlById(w, id), j]).filter((q) => q[0]);
  const waterName = (b) => b.name || (b.type === 'sea' ? 'the sea' : 'a ' + MA.Water.TYPES[b.type].name.toLowerCase());
  // in a few words, where a linked road or river goes when you leave a settlement by it ('' if nowhere in particular)
  Links.leadsTo = (w, ln, s) => {
    const L = ln.link; if (!L) return ''; const e = L.a === s.id ? 'b' : 'a'; if (L[e]) { const o = stlById(w, L[e]); return o ? o.name : ''; }
    if (ln.kind === 'river' && MA.Water) { if ((L.flow === 'ba' ? 'a' : 'b') === e) { const m = Links.mouth(w, ln); if (m.how === 'water' || m.how === 'pool') return waterName(m.body); if (m.how === 'river') return m.ln.name || 'another river'; } else { const p = ln.points[0], b = MA.Water.bodyAt(w, p[0], p[1]); if (b) return waterName(b); } }
    const q = Links.leads(w, ln, s)[0]; return q ? q[0].name : ''; };
  // lets go of a settlement: the line stays put, and that end is free again
  Links.detach = (w, ln, e) => { const L = ln.link; if (!L || !L[e]) return; const id = L[e], man = Links.isManual(ln); L['p' + e] = endPoint(ln, e).slice(); L[e] = ''; L['j' + e] = 'centre'; L['s' + e] = ''; L.at = frameSig(w, L); if (!man) L.drawn = true; Links.extras(w, ln); channels(w, [id]); };
  // reworks only the last stretch of a hand-shaped line, so that it meets a settlement the way its settings say
  Links.reend = (w, ln, e) => {
    const L = ln.link, s = stlById(w, L[e]); if (!s) return; const F = frameOf(w, s), water = ln.kind === 'river', j = L['j' + e]; const first = endPoint(ln, e) === ln.points[0]; let P = first ? ln.points.slice() : ln.points.slice().reverse(); const q = qOf(F, s, P[0]);
    const ring = (k) => { const a = Math.atan2((P[0][1] - s.y) / F.ry, (P[0][0] - s.x) / F.rx); return [s.x + Math.cos(a) * F.rx * k, s.y + Math.sin(a) * F.ry * k]; };
    const reach = (to) => { P = (q <= 1.4 ? [to, P[0]] : !water ? wayBetween(w, to, P[0], 0.6, [s.id]) : first ? riverWay(w, to, P[0], 0.6, [s.id], ln.id, L.seed).pts : riverWay(w, P[0], to, 0.6, [s.id], ln.id, L.seed).pts.slice().reverse()).concat(P.slice(1)); };
    if (stopsShort(ln, j)) { if (q < RING) P = trimStart(P, s, F, RING); else if (q > RING + 0.02) reach(ring(RING)); }
    else if (water) { if (q < 0.36) P = trimStart(P, s, F, 0.36); else if (q > 0.62) reach(ring(0.36)); }
    else if (q > 0.02) reach([s.x, s.y]);
    P = P.map((p) => round(p)); ln.points = first ? P : P.reverse(); L.at = frameSig(w, L); Links.extras(w, ln);
  };

  // ---------------------------------------------------------------- settlements that are moved take their roads and rivers along
  // Shifts the part of a line around arc length s0 by v. The first r0 cells go along whole, so what lies inside the town stays
  // as it is on the plan; past that the shift fades out, and the rest of the course is not touched.
  function bend(pts, s0, v, r0) {
    let cum = cumLen(pts), T1 = cum[cum.length - 1]; const room = Math.max(s0, T1 - s0); r0 = Math.min(r0, room * 0.4); const R = Math.min(Math.max(6, Math.hypot(v[0], v[1]) * 2.5), room - r0) || 1e-6; const shift = (s) => { const t = U.clamp((Math.abs(s - s0) - r0) / R, 0, 1), k = 1 - t * t * (3 - 2 * t); return [v[0] * k, v[1] * k]; };
    const c = D.smoothPts(pts), cc = cumLen(c), k0 = cc[cc.length - 1] / (T1 || 1); const add = []; for (const d of [r0 * 0.5, r0, r0 * 1.3, r0 + R * 0.35, r0 + R * 0.7]) for (const s of [s0 - d, s0 + d]) if (s > 0.2 && s < T1 - 0.2 && !cum.some((q) => Math.abs(q - s) < Math.max(0.15, r0 * 0.2))) add.push([s, at(c, cc, s * k0).slice(0, 2)]); // a line with few points needs some more to bend at
    const all = pts.map((p, i) => [cum[i], p]).concat(add).sort((p, q) => p[0] - q[0]); return { pts: all.map(([s, p]) => { const d = shift(s); return round([p[0] + d[0], p[1] + d[1]]); }), shift };
  }
  // Takes one end of a course to a new place the way a person would redraw it: when the place lies ahead, the course stays as it
  // is and grows longer; when it lies to the side or behind, the course is let go a little earlier and turns off from there.
  // goals: the places that will do, as [x, y]. limit: how far along the course may still be used (it already met its goal there)
  const reachTo = Links.reach = (points, first, goals, limit) => {
    const P = first ? points.slice().reverse() : points, c = D.smoothPts(P.slice()), cc = cumLen(c), T1 = cc[cc.length - 1]; const E = c[c.length - 1]; let best = null; const top = Math.min(T1, limit == null ? T1 : limit);
    let near = 1e9; for (const q of goals) near = Math.min(near, Math.hypot(q[0] - E[0], q[1] - E[1])); const back = Math.min(top, Math.max(3, near * 2.2)); const G0 = goals.length > 90 ? goals.filter((q) => Math.hypot(q[0] - E[0], q[1] - E[1]) < near * 1.7 + 2) : goals;
    for (let k = 0; k <= 40; k++) { const s = top - back * k / 40, p = at(c, cc, s), a = heading(c, cc, s); const lost = (T1 - s) * 0.24; if (best && lost > best.cost) break; if (s < Math.min(0.4, T1 * 0.2)) break;
      for (const q of G0) { const dx = q[0] - p[0], dy = q[1] - p[1], d = Math.hypot(dx, dy); const turn = d < 0.05 ? 0 : 1 - (dx * Math.cos(a) + dy * Math.sin(a)) / d; const cost = lost + d * (1 + turn * 3); if (!best || cost < best.cost) best = { cost, s, p, a, q, d }; } }
    if (!best) return points; const cum = cumLen(P), k0 = T1 / (cum[cum.length - 1] || 1); const out = P.filter((p, i) => i === 0 || cum[i] * k0 < best.s - (T1 - best.s < 0.01 ? -1 : Math.min(0.5, best.s * 0.2))).map((p) => p.slice(0, 2)); const whole = T1 - best.s < 0.01;
    if (!whole) out.push(best.p.slice(0, 2)); const tail = out[out.length - 1]; if (whole && best.d < 0.25 && out.length > 1) { out[out.length - 1] = best.q.slice(0, 2); } else if (best.d > 0.01) {
      const n = Math.min(6, Math.floor(best.d / 1.3)), m = best.d * 0.85, dx = best.q[0] - tail[0], dy = best.q[1] - tail[1], ux = Math.cos(best.a) * m, uy = Math.sin(best.a) * m, vx = dx * 1.3 - ux * 0.4, vy = dy * 1.3 - uy * 0.4;
      for (let i = 1; i <= n; i++) { const t = i / (n + 1), t2 = t * t, t3 = t2 * t, h1 = t3 - 2 * t2 + t, h2 = 3 * t2 - 2 * t3, h3 = t3 - t2; out.push([tail[0] + ux * h1 + dx * h2 + vx * h3, tail[1] + uy * h1 + dy * h2 + vy * h3]); } out.push(best.q.slice(0, 2)); }
    const done = out.map((p) => round(p)); return first ? done.reverse() : done;
  };
  // Moves one end of a course by v and keeps its shape. P runs from that end to the one that stays. The stretch from the moved
  // end goes along whole, and the last part before the other end stretches. What the move runs over, when it goes towards the
  // other end, is taken off first: squeezing it together would crumple it. Gives the new points and where any spot on it went
  const drawOut = (P, v, w, river) => {
    const cum = cumLen(P), T0 = cum[cum.length - 1], c = river ? P : D.smoothPts(P.slice()), cc = cumLen(c), T1 = cc[cc.length - 1]; if (T1 < 1e-6) return null; const a = P[0], b = P[P.length - 1], dist = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, ux = (b[0] - a[0]) / dist, uy = (b[1] - a[1]) / dist, ahead = v[0] * ux + v[1] * uy; if (ahead > dist * 0.85) return null;
    let cut = 0; if (ahead > 0.02) for (let i = 1; i < c.length; i++) { const p = (c[i - 1][0] - a[0]) * ux + (c[i - 1][1] - a[1]) * uy, q = (c[i][0] - a[0]) * ux + (c[i][1] - a[1]) * uy; if (q >= ahead) { cut = cc[i - 1] + (cc[i] - cc[i - 1]) * U.clamp((ahead - p) / (q - p || 1), 0, 1); break; } }
    const from = at(c, cc, cut), dx = a[0] + v[0] - from[0], dy = a[1] + v[1] - from[1], far = Math.hypot(dx, dy), room = T1 - cut, R = Math.min(room * 0.85, Math.max(5, far * 2.5)), k = (s) => { const t = U.clamp((T1 - s) / R, 0, 1); return t * t * (3 - 2 * t); };
    const old = P.map((p, i) => [cum[i] * T1 / T0, p]).slice(1, -1), all = []; if (far < 0.02) all.push(...old.filter((q) => q[0] > cut + 0.3)); else {
      const step = Math.min(R / 6, Math.max(0.8, T1 / (P.length - 1))), n = Math.max(1, Math.round(R / step)), start = T1 - R; for (const q of old) if (q[0] > cut + 0.3 && (river || q[0] < start - step * 0.5)) all.push(q); // evenly spaced points bend without corners
      for (let i = 0; i < n; i++) { const s = start + R * i / n; if (s > cut + 0.3 && !(river && old.some((q) => Math.abs(q[0] - s) < step * 0.5))) all.push([s, at(c, cc, s)]); } all.sort((p, q) => p[0] - q[0]); }
    const put = (p, s) => round([U.clamp(p[0] + dx * k(s), 0, w.W), U.clamp(p[1] + dy * k(s), 0, w.H)]);
    return { pts: [round([a[0] + v[0], a[1] + v[1]])].concat(all.map(([s, p]) => put(p, s)), [b.slice(0, 2)]), move: (x, y) => { const q = nearestOn(c, cc, x, y); return { d: q.d, v: q.s < cut ? null : [dx * k(q.s), dy * k(q.s)] }; } };
  };
  // the same for an end of a line, or for a line that runs on through the settlement (s0: how far along it that is)
  const carry = Links.carry = (ln, first, v, w, s0) => {
    const P = ln.points, river = ln.kind === 'river'; if (s0 == null) { const q = drawOut(first ? P.slice() : P.slice().reverse(), v, w, river); if (!q) { const e = first ? P[0] : P[P.length - 1]; return { pts: reachTo(P, first, [[e[0] + v[0], e[1] + v[1]]]), move: () => null }; } return { pts: first ? q.pts : q.pts.reverse(), move: (x, y) => q.move(x, y).v }; }
    const c = river ? P : D.smoothPts(P.slice()), cc = cumLen(c), cum = cumLen(P), k0 = cc[cc.length - 1] / cum[cum.length - 1], mid = at(c, cc, s0).slice(0, 2); const side = (back) => { const pts = P.filter((p, i) => (back ? cum[i] * k0 < s0 - 0.2 : cum[i] * k0 > s0 + 0.2)); const Q = [mid].concat(back ? pts.reverse() : pts), q = drawOut(Q, v, w, river); return q || { pts: reachTo(Q, true, [[mid[0] + v[0], mid[1] + v[1]]]), move: () => ({ d: 1e9, v: null }) }; };
    const A = side(true), B = side(false), m = A.pts[0], p1 = A.pts[1], p2 = B.pts[1], tl = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) || 1, near = Math.min(0.6, 0.4 * Math.hypot(p1[0] - m[0], p1[1] - m[1]), 0.4 * Math.hypot(p2[0] - m[0], p2[1] - m[1])), tx = (p2[0] - p1[0]) / tl * near, ty = (p2[1] - p1[1]) / tl * near;
    const through = near > 0.05 ? [round([m[0] - tx, m[1] - ty]), m, round([m[0] + tx, m[1] + ty])] : [m]; // a point on each side, so that the curve runs through the settlement and does not cut the corner
    return { pts: A.pts.slice(1).reverse().concat(through, B.pts.slice(1)), move: (x, y) => { const p = A.move(x, y), q = B.move(x, y); return (p.d < q.d ? p : q).v; } };
  };
  // which way a course is going at a point, steadied over a short stretch
  function heading(c, cum, s) { const a = at(c, cum, Math.max(0, s - 0.9)), b = at(c, cum, s); return Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-4 ? Math.atan2(b[1] - a[1], b[0] - a[0]) : b[2]; }
  // Remembers everything tied to these settlements before they are moved: links, plain roads that end there, and the roads and
  // rivers that run into any of those follow through js/joints.js. skip: lines that are being moved by hand at the same time
  Links.hold = (w, list, skip) => {
    const ids = new Set(list.map((s) => s.id)), was = new Map(list.map((s) => [s.id, [s.x, s.y]])), held = new Map(); const keep = (ln) => { let o = held.get(ln); if (!o) held.set(ln, o = { points: ln.points, link: ln.link ? JSON.stringify(ln.link) : null, ends: [], marks: [] }); return o; };
    for (const ln of w.lines) { if (skip.has(ln.id) || ln.kind === 'border' || ln.channelOf || ln.closed || ln.points.length < 2) continue; const L = ln.link; if (L) { for (const e of ['a', 'b']) if (ids.has(L[e])) keep(ln).ends.push({ id: L[e], first: endPoint(ln, e) === ln.points[0] }); continue; }
      if (isRoad(ln)) for (const first of [true, false]) { const p = first ? ln.points[0] : ln.points[ln.points.length - 1]; const s = list.find((q) => Math.hypot(q.x - p[0], q.y - p[1]) < 0.35); if (s) keep(ln).ends.push({ id: s.id, first }); } }
    // roads and rivers that run on through a settlement only go along when they are to keep their shape
    for (const ln of w.lines) { if (skip.has(ln.id) || held.has(ln) || !(isRoad(ln) || ln.kind === 'river') || ln.channelOf || ln.closed || ln.points.length < 2) continue; const c = ln.kind === 'river' ? ln.points : D.smoothPts(ln.points), cc = cumLen(c); for (const s of list) { const q = nearestOn(c, cc, s.x, s.y); if (q.d < 0.35 && q.s > 0.3 && q.s < cc[cc.length - 1] - 0.3) { keep(ln).mid = { id: s.id, s: q.s }; break; } } }
    for (const m of w.markers) if ((m.type === 'bridge' || m.type === 'ford') && (!m.linkOf || m.linkEdited)) for (const [ln, o] of held) { const q = nearestOn(ln.points, cumLen(ln.points), m.x, m.y); if (q.d < 0.4) { o.marks.push({ m, x: m.x, y: m.y, s: q.s }); break; } }
    return { was, held, ids: [...ids] };
  };
  // a link moved along with its settlements by hand, as part of a selection: it is as settled as it was before
  Links.settled = (w, ln, orig) => { const L = ln.link, man = !!L.drawn || (L.h != null && Array.isArray(orig) && Array.isArray(orig[0]) && L.h !== fingerprint(orig)); for (const e of ['a', 'b']) if (!L[e]) L['p' + e] = endPoint(ln, e).slice(); if (!man) L.h = fingerprint(ln.points); L.at = frameSig(w, L); Links.extras(w, ln); };
  // Puts everything that was held where it belongs now that the settlements are somewhere else. Always works from what was
  // remembered, so it can run on every step of a drag. No route is planned again: every course stays as it is, and only the end at
  // the settlement is taken along (user, 2026-12-29). A new route is made only when it is asked for
  // quick: in the middle of a drag that is getting slow, bridges and the like wait until the pointer rests
  // keep: roads and rivers keep the shape they had and are not planned again (Shift while dragging)
  Links.follow = (w, h, quick, keep) => {
    const pull = (ln, first, v) => { const p = first ? ln.points[0] : ln.points[ln.points.length - 1]; ln.points = reachTo(ln.points, first, [[p[0] + v[0], p[1] + v[1]]]); };
    for (const [ln, o] of h.held) { ln.points = o.points; if (o.link) ln.link = JSON.parse(o.link); for (const q of o.marks) { q.m.x = q.x; q.m.y = q.y; } }
    h.moved = keep ? new Map() : null; const shaped = (ln, q) => { ln.points = q.pts; h.moved.set(ln, q.move); };
    for (const [ln, o] of h.held) { if (keep && o.mid) { const s = stlById(w, o.mid.id), p = h.was.get(o.mid.id); if (s && (s.x !== p[0] || s.y !== p[1])) { shaped(ln, carry(ln, true, [s.x - p[0], s.y - p[1]], w, o.mid.s)); if (ln.link && !quick) { ln.link.at = frameSig(w, ln.link); Links.extras(w, ln); } } continue; }
      if (!o.ends.length) continue; const L = ln.link, auto = L && !Links.isManual(ln); // it goes on following its settings when those are changed
      const both = keep && o.ends.length === 2; // the whole line goes along
      for (const e of o.ends) { const s = stlById(w, e.id), p = h.was.get(e.id); if (!s) continue; const v = [s.x - p[0], s.y - p[1]]; if (!v[0] && !v[1]) continue; if (both) { shaped(ln, { pts: ln.points.map((q) => round([q[0] + v[0], q[1] + v[1]])), move: () => v }); break; } if (keep) shaped(ln, carry(ln, e.first, v, w)); else pull(ln, e.first, v); } if (auto && !keep) L.h = fingerprint(ln.points); if (L && !quick) { L.at = frameSig(w, L); Links.extras(w, ln); } }
    channels(w, h.ids);
  };

  // ---------------------------------------------------------------- making and changing links
  Links.create = (w, a, b, type, opts) => {
    // a and b are settlements, or { p: [x, y] } for a spot in open country
    const def = TYPES[type]; if (!def || !a || !b || a === b) return null; const spot = (q) => (q.p ? { id: '', x: q.p[0], y: q.p[1], free: true } : q); a = spot(a); b = spot(b); if (Math.hypot(a.x - b.x, a.y - b.y) < 0.3) return null; const water = def.kind === 'river';
    let ln = water && MA.Water && MA.Water.newRiver ? MA.Water.newRiver([[a.x, a.y], [b.x, b.y]], type, { width: def.width }) : null; if (!ln) ln = { id: U.uid('ln'), kind: def.kind, points: [[a.x, a.y], [b.x, b.y]], width: def.width, name: '' };
    if (water) { if (!a.free || !b.free) ln.taper = 0.8; if (!ln.water) ln.water = { type }; } else ln.style = type; // boats need both ends wide enough
    ln.link = Object.assign({ a: a.id, b: b.id, self: ln.id, type, direct: 0.35, wiggle: water ? 0.5 : 0.25, seed: (Math.random() * 1e6) | 0, ja: 'centre', jb: 'centre', sa: '', sb: '', over: water ? 'none' : def.rank >= 5 ? 'stone' : def.rank >= 2 ? 'wood' : 'ford' }, a.free ? { pa: round([a.x, a.y]) } : {}, b.free ? { pb: round([b.x, b.y]) } : {}, opts || {});
    if (water) { const h = (s) => w.elev[U.clamp(Math.floor(s.y), 0, w.H - 1) * w.W + U.clamp(Math.floor(s.x), 0, w.W - 1)]; // downhill, and towards water that is already there
      const wetAt = (s) => (!s.free ? 0 : wetCell(w, s.x, s.y) ? 2 : w.lines.some((l) => l.kind === 'river' && G.distToPolyline(s.x, s.y, curve(l)) < 0.3) ? 1 : 0), wa = wetAt(a), wb = wetAt(b); ln.link.flow = wa !== wb ? (wa > wb ? 'ba' : 'ab') : h(b) > h(a) ? 'ba' : 'ab'; }
    w.lines.push(ln); Links.retrace(w, ln);
    if (!water) for (const c of Links.crossings(w)) if (c.a === ln || c.b === ln) if (!Links.getCross(c.a, c.b)) Links.setCross(c.a, c.b, 'join');
    return ln;
  };
  Links.setType = (w, ln, type) => { const def = TYPES[type]; if (!def) return; const old = styleOf(ln); const k = (ln.width || 1) / old.width; ln.kind = def.kind; ln.width = Math.round(def.width * k * 20) / 20; if (def.kind === 'river') { delete ln.style; ln.water = Object.assign(ln.water || {}, { type }); if (ln.link) ln.taper = 0.8; } else ln.style = type; if (ln.link) { ln.link.type = type; const ok = JOINS[def.kind === 'river' ? 'river' : 'road'].map((j) => j[0]); for (const e of ['ja', 'jb']) if (!ok.includes(ln.link[e])) ln.link[e] = 'centre'; if ((old.kind === 'river') !== (def.kind === 'river')) { ln.link.over = def.kind === 'river' ? 'none' : 'stone'; Links.retrace(w, ln); } else Links.extras(w, ln); } };

  // ---------------------------------------------------------------- a lake or pool at the end of a river
  // ln.pool = { size, line, body, at, cells: [[x, y, terrain that was there]] }. The water itself is an ordinary body of water
  // (Lake terrain with its own entry in world.water), so it can be selected, named and changed like any other. While nobody
  // has reshaped it, it follows the end of its river and can be taken away again, which puts the old ground back.
  const POOLS = Links.POOLS = { pool: { name: 'A pool', r: 1.2, type: 'pond' }, pond: { name: 'A pond', r: 2.2, type: 'pond' }, lake: { name: 'A lake', r: 4.4, type: 'lake' }, big: { name: 'A big lake', r: 8, type: 'lake' } };
  const mouthOf = (ln) => ln.points[ln.points.length - 1];
  const ownPool = (w, ln) => (ln.pool && ln.pool.line === ln.id && MA.Water && MA.Water.of(w).bodies[ln.pool.body] ? ln.pool : null);
  // is the pool still just as it was made?
  const untouched = (w, q) => { const wt = MA.Water.of(w), b = wt.bodies[q.body]; if (b.lock) return false; let n = 0; for (const v of wt.mask) if (v === q.body) n++; return n === q.cells.length && q.cells.every((c) => wt.mask[c[1] * w.W + c[0]] === q.body); };
  // how a river ends now: { how: 'open' | 'pool' | 'town' | 'river' | 'water' | 'edge', ... }
  Links.mouth = (w, ln) => {
    const WA = MA.Water, p = mouthOf(ln), L = ln.link, q = ownPool(w, ln); if (L) { const e = L.flow === 'ba' ? 'a' : 'b'; if (L[e]) return { how: 'town', s: stlById(w, L[e]) }; }
    if (p[0] < 0.6 || p[1] < 0.6 || p[0] > w.W - 0.6 || p[1] > w.H - 0.6) return { how: 'edge' };
    const into = WA.riverAt({ lines: w.lines.filter((l) => l !== ln) }, p[0], p[1], 0.35); if (into && into.t > 0.02 && into.t < 0.985) return { how: 'river', ln: into.line };
    const b = WA.bodyAt(w, p[0], p[1]); if (b && !(q && b.id === q.body)) return { how: 'water', body: b };
    return q ? { how: 'pool', size: q.size, body: WA.of(w).bodies[q.body], own: untouched(w, q) } : { how: 'open' };
  };
  // the cells a new pool would cover: an uneven round shape just past the river's end that keeps to level ground and clear of
  // settlements, roads and other water
  function poolCells(w, ln, size, wet) {
    const P = curve(ln), cum = cumLen(P), T1 = cum[cum.length - 1], e = mouthOf(ln), b = at(P, cum, Math.max(0, T1 - 1.5)); const l = Math.hypot(e[0] - b[0], e[1] - b[1]) || 1; const R = Math.max(POOLS[size].r, Links.widthOf(ln) * 0.9), out = Math.max(0, R - 1.2); const cx = e[0] + (e[0] - b[0]) / l * out, cy = e[1] + (e[1] - b[1]) / l * out;
    const nz = U.makeNoise(U.hashStr(ln.id) >>> 0), S = Math.ceil(R * 1.5) + 1; const ex = Math.floor(e[0]), ey = Math.floor(e[1]), e0 = w.elev[ey * w.W + ex]; const road = new Set(); for (const o of w.lines) if (isRoad(o)) for (const p of resample(curve(o), 0.4)) if (Math.hypot(p[0] - cx, p[1] - cy) < S + 2) road.add(Math.floor(p[1]) * w.W + Math.floor(p[0]));
    const towns = w.settlements.filter((s) => Math.hypot(s.x - cx, s.y - cy) < S + 14).map((s) => [s, frameOf(w, s)]);
    const free = (x, y) => { if (x < 1 || y < 1 || x >= w.W - 1 || y >= w.H - 1 || road.has(y * w.W + x)) return false; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (wet((y + j) * w.W + x + i)) return false; return !towns.some(([s, F]) => qOf(F, s, [x + 0.5, y + 0.5]) < 1.15); };
    const inside = (x, y) => { const px = x + 0.5, py = y + 0.5; if (Math.hypot(px - e[0], py - e[1]) < 1.15) return true; const d = Math.hypot(px - cx, py - cy), a = Math.atan2(py - cy, px - cx); return d + Math.max(0, w.elev[y * w.W + x] - e0) * 0.12 < R * (1 + 0.42 * nz(Math.cos(a) * 1.4 + 5, Math.sin(a) * 1.4 + 5)); };
    if (!free(ex, ey)) return []; const seen = new Set([ey * w.W + ex]), list = [[ex, ey]]; for (let k = 0; k < list.length; k++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = list[k][0] + dx, y = list[k][1] + dy, i = y * w.W + x; if (seen.has(i) || Math.hypot(x - cx, y - cy) > S * 1.5) continue; seen.add(i); if (free(x, y) && inside(x, y)) list.push([x, y]); }
    return list;
  }
  const boxOf = (cells) => cells.reduce((b, c) => [Math.min(b[0], c[0]), Math.min(b[1], c[1]), Math.max(b[2], c[0] + 1), Math.max(b[3], c[1] + 1)], [1e9, 1e9, -1, -1]);
  const joinBox = (a, b) => (!a ? b : !b ? a : [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
  // Gives a river a pool of this size at its end, changes the one it has, or takes it away (size ''). Returns the part of the
  // map that changed, or null if there is no room or the water has been reshaped by hand since, and nothing was changed.
  Links.setPool = (w, ln, size) => {
    const WA = MA.Water, wt = WA.of(w), q = ownPool(w, ln); if (q && !untouched(w, q)) return null; const old = new Map(q ? q.cells.map((c) => [c[1] * w.W + c[0], c[2]]) : []); const wet = (i) => !old.has(i) && WA.wet(w, i);
    const cells = size ? poolCells(w, ln, size, wet) : []; if (size && cells.length < 3) return null; let dirty = null;
    if (q) { for (const [i, t] of old) { w.terrain[i] = t; wt.mask[i] = 0; } dirty = boxOf(q.cells); }
    if (!size) { delete ln.pool; WA.sync(w); return dirty; }
    const type = POOLS[size].type; let body = q && wt.bodies[q.body]; if (!body) body = WA.newBody(w, type); else if (q.size !== size && body.type === POOLS[q.size].type) body.type = type;
    ln.pool = { size, line: ln.id, body: body.id, at: mouthOf(ln).slice(), cells: cells.map(([x, y]) => { const i = y * w.W + x, t = w.terrain[i]; w.terrain[i] = T.lake; wt.mask[i] = body.id; return [x, y, t]; }) };
    WA.sync(w); WA.touch(w); return joinBox(dirty, boxOf(cells));
  };
  // after rivers have changed: each pool goes where its river now ends. Returns the part of the map that changed
  Links.tidyPools = (w) => {
    let dirty = null; for (const ln of w.lines) { if (!ln.pool) continue; if (ln.pool.line !== ln.id) { delete ln.pool; continue; } // a copy of a river has no pool of its own
      const q = ln.kind === 'river' || ln.points.length < 2 ? ownPool(w, ln) : ln.pool; if (!q) { delete ln.pool; continue; } if (ln.kind !== 'river') { if (ownPool(w, ln) && untouched(w, q)) dirty = joinBox(dirty, Links.setPool(w, ln, '')); delete ln.pool; continue; }
      const p = mouthOf(ln), m = Links.mouth(w, ln), stays = m.how === 'pool' || m.how === 'open'; if (stays && Math.hypot(p[0] - q.at[0], p[1] - q.at[1]) < 0.05) continue;
      if (!untouched(w, q)) { if (stays && MA.Water.bodyAt(w, p[0], p[1])) q.at = p.slice(); else delete ln.pool; continue; } // reshaped by hand: it is a lake of its own now
      const d = (stays && Links.setPool(w, ln, q.size)) || Links.setPool(w, ln, ''); dirty = joinBox(dirty, d); }
    return dirty;
  };

  // ---------------------------------------------------------------- the things a link builds: bridges, boathouses, channels
  const mark = (w, ln, m) => { w.markers.push(Object.assign({ id: U.uid('mk'), notes: '', color: '#8b1a1a', hidden: false, linkOf: ln.id }, m)); };
  Links.extras = (w, ln) => {
    const L = ln.link; if (!L) return; w.markers = w.markers.filter((m) => m.linkOf !== ln.id || m.linkEdited);
    channels(w, [L.a, L.b]);
    const near = (x, y, r) => w.markers.some((m) => (m.type === 'bridge' || m.type === 'ford') && Math.hypot(m.x - x, m.y - y) < r);
    // bridges and fords wherever this link meets the other sort of line
    if (MA.WorldExtras) for (const c of MA.WorldExtras.crossings(w)) { if (c.road !== ln && c.river !== ln) continue; const how = c.road.link ? c.road.link.over : styleOf(c.road).rank >= 5 ? 'stone' : 'wood'; if (!how || how === 'none' || (how !== 'ford' ? MA.Suspension && !MA.Suspension.fits(how, c.len) : c.len > 6.8)) continue; /* too wide for it: the user decides */ if (near(c.x, c.y, Math.max(0.6, Math.min(3, c.riverW * 1.2)))) continue; const ford = how === 'ford';
      mark(w, c.road.link ? c.road : ln, { type: ford ? 'ford' : 'bridge', name: ford ? 'Ford' : 'Bridge', x: c.x, y: c.y, angle: c.angle, length: +Math.max(1.2, c.riverW * 2.6).toFixed(2), width: +(ford ? Math.max(0.6, c.riverW * 1.4) : Math.max(0.36, Links.widthOf(c.road) * 1.25)).toFixed(2), style: ford ? 'stones' : how }); }
    for (const e of ['a', 'b']) if (L['j' + e] === 'gated' && ln.kind === 'river') { const s = stlById(w, L[e]); if (!s) continue; const p = endPoint(ln, e); mark(w, ln, { type: 'boathouse', name: s.name + ' Boathouse', x: p[0], y: p[1], color: '#2f5f7a', notes: 'Boats for ' + s.name + ' stop here. The rest pass along the channel round the outside.' }); }
  };
  const endPoint = Links.endPoint = (ln, e) => { const first = (e === 'a') === (ln.link.flow !== 'ba'); return first ? ln.points[0] : ln.points[ln.points.length - 1]; };
  // the channel that takes passing boats round a gated settlement: from its first gated river to its last, or right round when there is one
  const gatedAt = Links.gatedAt = (w, id) => w.lines.filter((l) => l.link && l.kind === 'river' && ((l.link.a === id && l.link.ja === 'gated') || (l.link.b === id && l.link.jb === 'gated')));
  function channels(w, ids) {
    for (const id of ids) {
      const s = stlById(w, id); const old = w.lines.find((l) => l.channelOf === id); const rv = s ? gatedAt(w, id) : [];
      if (!rv.length) { if (old) w.lines = w.lines.filter((l) => l !== old); continue; }
      const F = frameOf(w, s); const ang = (p) => Math.atan2((p[1] - s.y) / F.ry, (p[0] - s.x) / F.rx); const as = rv.map((l) => ang(endPoint(l, l.link.a === id ? 'a' : 'b'))).sort((p, q) => p - q);
      let from = as[0], span = Math.PI * 2; if (as.length > 1) { let gap = 0; as.forEach((v, i) => { const nx = i < as.length - 1 ? as[i + 1] : as[0] + Math.PI * 2; if (nx - v > gap) { gap = nx - v; from = nx; } }); span = Math.PI * 2 - gap; }
      const n = Math.max(6, Math.ceil(span / (Math.PI / 14))); const pts = []; for (let i = 0; i <= n; i++) { const t = from + span * i / n; pts.push(round([U.clamp(s.x + Math.cos(t) * F.rx * RING, 0.1, w.W - 0.1), U.clamp(s.y + Math.sin(t) * F.ry * RING, 0.1, w.H - 0.1)])); }
      const width = Math.max(...rv.map((l) => l.width || 1)) * 0.8;
      if (old) { if (old.channelH !== fingerprint(old.points)) continue; old.points = pts; old.width = width; old.channelH = fingerprint(pts); }
      else { let c = MA.Water && MA.Water.newRiver ? MA.Water.newRiver(pts, waterType(rv[0]), { width }) : null; if (!c) c = { id: U.uid('ln'), kind: 'river', points: pts, width, name: '' }; c.name = c.name || s.name + ' Cut'; c.taper = 1; c.channelOf = id; c.channelH = fingerprint(pts); w.lines.push(c); }
    }
  }
  // Keeps links right after anything moves or goes. Hand-shaped links keep their shape and are only stretched to reach.
  Links.tidy = (w) => {
    let changed = false; const lines = new Set(w.lines.map((l) => l.id));
    for (const ln of w.lines.slice()) {
      const L = ln.link; if (!L) { if (ln.cross) for (const k of Object.keys(ln.cross)) if (!lines.has(k)) delete ln.cross[k]; continue; }
      if (L.self !== ln.id) { delete ln.link; continue; } // a copy of a link is just a line
      if (L.at && Links.isManual(ln)) for (const [e, i] of [['a', 0], ['b', 3]]) if (!L[e] && L['p' + e]) { const p = endPoint(ln, e); L['p' + e] = p.slice(); L.at[i] = p[0]; L.at[i + 1] = p[1]; } // a free end is wherever the user left it
      const a = endOf(w, L, 'a'), b = endOf(w, L, 'b'); if (!a || !b) { delete ln.link; w.markers = w.markers.filter((m) => m.linkOf !== ln.id || m.type !== 'boathouse'); changed = true; continue; }
      if (ln.kind === 'border') { delete ln.link; continue; }
      // only where its ends are counts here, never how big a settlement is or what stands near it
      const sig = frameSig(w, L); if (!L.at && ln.points.length > 1) L.at = sig; if (L.at && [0, 1, 3, 4].every((i) => Math.abs(sig[i] - L.at[i]) < 0.002)) continue; changed = true; const auto = !Links.isManual(ln);
      if (!L.at) { Links.retrace(w, ln); continue; }
      for (const [e, i] of [['a', 0], ['b', 3]]) { const v = [sig[i] - L.at[i], sig[i + 1] - L.at[i + 1]]; if (Math.hypot(v[0], v[1]) < 0.002) continue; const p = endPoint(ln, e); ln.points = reachTo(ln.points, p === ln.points[0], [[p[0] + v[0], p[1] + v[1]]]); }
      if (auto) L.h = fingerprint(ln.points); L.at = sig; Links.extras(w, ln);
    }
    const n0 = w.markers.length + w.lines.length; w.markers = w.markers.filter((m) => !m.linkOf || lines.has(m.linkOf)); channels(w, w.lines.filter((l) => l.channelOf).map((l) => l.channelOf)); if (w.markers.length + w.lines.length !== n0) changed = true;
    return changed;
  };

  // ---------------------------------------------------------------- where roads meet
  // two roads that share the same ground on both sides of a point are running along together there, not crossing
  const together = (A, B, sa) => { const L = A.cum[A.cum.length - 1], near = Math.max(0.25, (A.w + B.w) * 0.45); return [-0.9, 0.9].every((d) => { if (sa + d < 0 || sa + d > L) return false; const p = at(A.pts, A.cum, sa + d); return nearestOn(B.pts, B.cum, p[0], p[1]).d < near; }); };
  let xCache = null; const pairKey = (a, b) => (a.id < b.id ? a.id + '|' + b.id : b.id + '|' + a.id);
  const roadSig = (w) => { let n = w.settlements.length; for (const s of w.settlements) n = (n * 1.00013 + s.x * 5.1 + s.y * 3.3) % 1e9; for (const l of w.lines) if (isRoad(l)) { n = (n * 1.0007 + l.points.length + (l.width || 1)) % 1e9; for (const p of l.points) n = (n * 1.0000117 + p[0] * 3.1 + p[1] * 7.7) % 1e9; } return n; };
  // every place two roads cross or one ends on the other, outside settlements (inside, the town plan decides)
  Links.crossings = (w) => {
    const sig = roadSig(w); if (xCache && xCache.w === w && xCache.sig === sig && xCache.lines === w.lines) return xCache.out;
    const R = w.lines.filter((l) => isRoad(l) && l.points.length > 1).map((ln) => { const pts = curve(ln); const cum = cumLen(pts); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } return { ln, pts, cum, x0, y0, x1, y1, w: Links.widthOf(ln) }; });
    const F = new Map(); const inTown = (x, y) => w.settlements.some((s) => { if (Math.abs(s.x - x) > 9 || Math.abs(s.y - y) > 9) return false; let f = F.get(s.id); if (!f) F.set(s.id, f = frameOf(w, s)); return qOf(f, s, [x, y]) < 0.92; });
    const out = [];
    for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
      const A = R[i], B = R[j], m = 0.5; if (A.x0 > B.x1 + m || B.x0 > A.x1 + m || A.y0 > B.y1 + m || B.y0 > A.y1 + m) continue; const got = [];
      const add = (x, y, sa, sb) => { if (got.some((g) => Math.hypot(g.x - x, g.y - y) < 1.2) || inTown(x, y) || together(A, B, sa)) return; const c = { x, y, a: A.ln, b: B.ln, A, B, sa, sb }; got.push(c); out.push(c); };
      for (let p = 1; p < A.pts.length; p++) { const a0 = A.pts[p - 1], a1 = A.pts[p]; if (Math.max(a0[0], a1[0]) < B.x0 || Math.min(a0[0], a1[0]) > B.x1 || Math.max(a0[1], a1[1]) < B.y0 || Math.min(a0[1], a1[1]) > B.y1) continue;
        for (let q = 1; q < B.pts.length; q++) { const X = G.segIntersect(a0, a1, B.pts[q - 1], B.pts[q]); if (X) add(X[0], X[1], A.cum[p - 1] + X[2] * (A.cum[p] - A.cum[p - 1]), B.cum[q - 1] + X[3] * (B.cum[q] - B.cum[q - 1])); } }
      for (const [P, Q, sw] of [[A, B, false], [B, A, true]]) for (const end of [0, P.pts.length - 1]) { const e = P.pts[end]; const r = nearestOn(Q.pts, Q.cum, e[0], e[1]); if (r.d < Math.max(0.35, (P.w + Q.w) * 0.7)) { const c = at(Q.pts, Q.cum, r.s); const se = P.cum[end]; add(c[0], c[1], sw ? r.s : se, sw ? se : r.s); } }
    }
    xCache = { w, sig, lines: w.lines, out }; return out;
  };
  Links.roadSig = roadSig;
  Links.getCross = (a, b) => (a.cross && a.cross[b.id]) || (b.cross && b.cross[a.id]) || null;
  // the bigger road is the main one: by type, then width, then age
  Links.mainOf = (w, a, b) => { const x = Links.getCross(a, b); if (x && x.main) return x.main === a.id ? a : b; const ra = styleOf(a).rank * 10 + Links.widthOf(a), rb = styleOf(b).rank * 10 + Links.widthOf(b); return ra === rb ? (w.lines.indexOf(a) <= w.lines.indexOf(b) ? a : b) : ra > rb ? a : b; };
  Links.setCross = (a, b, mode, more) => { const cur = Links.getCross(a, b) || {}; if (a.cross) delete a.cross[b.id]; if (b.cross) delete b.cross[a.id]; if (!mode) return; a.cross = Object.assign({}, a.cross, { [b.id]: Object.assign({}, cur, { mode }, more || {}) }); };
  Links.topOf = (w, a, b) => { const x = Links.getCross(a, b); if (x && x.top) return x.top === a.id ? a : b; return Links.mainOf(w, a, b) === a ? b : a; };

  // ---------------------------------------------------------------- the travel network
  // Nodes are settlements and road junctions. Any road, trail or river that reaches a settlement counts, linked by the tool or drawn by hand.
  let nCache = null; Links.forget = () => { nCache = null; }; // the next look at the network works it out afresh
  Links.Heap = Heap;
  Links.network = (w) => {
    let sig = roadSig(w); for (const l of w.lines) if (l.kind === 'river') for (const p of l.points) sig = (sig * 1.0000117 + p[0] * 3.1 + p[1] * 7.7) % 1e9; sig += ':' + w.lines.map((l) => (l.style || '') + (l.link ? l.link.ja + l.link.jb : '') + (l.cross ? Object.values(l.cross).map((c) => c.mode).join('') : '')).join('') + (w.settings.milesPerCell || 5) + w.settlements.map((s) => (s.noThrough ? 1 : 0) + '/' + (+s.toll || 0) + (s.seaTolls ? JSON.stringify(s.seaTolls) : '') + (MA.SettlementFolk && !MA.SettlementFolk.visited(s) ? 'x' : '')).join() + w.lines.map((l) => (l.barred ? 1 : 0) + (+l.toll || 0) + (l.kind === 'river' ? [l.width, l.taper, l.water && l.water.type, l.water && l.water.depth].join('/') : '')).join() + w.markers.map((m) => (m.type === 'bridge' || m.type === 'ford' ? [m.type, m.x, m.y, m.style, m.clear, m.draw, m.shut, m.barred, m.toll].join() : '')).join(''); const Sea = MA.SeaRoutes, mouths = []; if (Sea) sig += Sea.sig(w); const SE = MA.Seasons; if (SE) sig += SE.travelSig(w);
    if (nCache && nCache.w === w && nCache.sig === sig) return nCache.net;
    const nodes = new Map(); const edge = (a, b, e) => { if (a === b) return; (nodes.get(a) || nodes.set(a, []).get(a)).push(Object.assign({ to: b }, e)); (nodes.get(b) || nodes.set(b, []).get(b)).push(Object.assign({ to: a }, e, { rev: !e.rev, days: e.back })); };
    const X = Links.crossings(w).filter((c) => { const k = Links.getCross(c.a, c.b); return !k || k.mode === 'join'; }); const mi = +w.settings.milesPerCell || 5; const frames = w.settlements.map((s) => [s, frameOf(w, s)]);
    const boxOf = (pts) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; } return { x0, y0, x1, y1 }; }, off = (B, x, y, rx, ry) => B.x0 > x + rx || B.x1 < x - rx || B.y0 > y + ry || B.y1 < y - ry; // a line whose box is further off than that can not come within reach
    const rivers = w.lines.filter((l) => l.kind === 'river' && l.points.length > 1).map((ln) => { const pts = curve(ln); return { ln, pts, cum: cumLen(pts), box: boxOf(pts) }; });
    for (const ln of w.lines) { if (ln.kind === 'border' || ln.points.length < 2) continue; const pts = curve(ln), cum = cumLen(pts), L = cum[cum.length - 1]; const st = styleOf(ln), river = ln.kind === 'river', box = boxOf(pts); const stops = [];
      for (const [s, F] of frames) { const tied = ln.link && (ln.link.a === s.id || ln.link.b === s.id); if (!tied && ln.channelOf !== s.id && off(box, s.x, s.y, F.rx * 1.03, F.ry * 1.03)) continue; const r = nearestOn(pts, cum, s.x, s.y); const p = at(pts, cum, r.s); if (tied || ln.channelOf === s.id || qOf(F, s, p) < 1.02) { if (ln.channelOf === s.id) { for (const g of gatedAt(w, s.id)) { const e = endPoint(g, g.link.a === s.id ? 'a' : 'b'); stops.push([nearestOn(pts, cum, e[0], e[1]).s, 'g:' + s.id + ':' + g.id]); } }
        else if (river && tied && (ln.link.a === s.id ? ln.link.ja : ln.link.jb) === 'gated') { const e = endPoint(ln, ln.link.a === s.id ? 'a' : 'b'), g = 'g:' + s.id + ':' + ln.id; stops.push([nearestOn(pts, cum, e[0], e[1]).s, g]); edge(g, 's:' + s.id, { gate: true, miles: 0, days: 0, back: 0, mode: 'boat' }); } // boats call at the boathouse, but only the channel leads past the town
        else stops.push([r.s, 's:' + s.id]); } }
      if (!river) for (const c of X) if (c.a === ln || c.b === ln) stops.push([c.a === ln ? c.sa : c.sb, 'x:' + pairKey(c.a, c.b) + ':' + c.x.toFixed(2)]);
      if (river) for (const o of rivers) { if (o.ln === ln) continue; for (const [P, Q, mine] of [[{ pts, cum }, o, true], [o, { pts, cum, box }, false]]) { const e = P.pts[P.pts.length - 1]; if (off(Q.box, e[0], e[1], 0.61, 0.61)) continue; const r = nearestOn(Q.pts, Q.cum, e[0], e[1]); if (r.d < 0.6) stops.push([mine ? L : r.s, 'r:' + (mine ? ln.id : o.ln.id)]); } } // a tributary meets its river
      if (river && Sea) for (const m of Sea.mouths(w, ln, pts, cum)) { mouths.push(m); stops.push([m[0], m[1]]); }
      stops.sort((p, q) => p[0] - q[0]);
      for (let i = 1; i < stops.length; i++) { const d = Math.max(0.01, (stops[i][0] - stops[i - 1][0]) * mi); const s0 = stops[i - 1][0], s1 = stops[i][0]; const slow = !SE ? [1, 1] : river ? SE.riverSpeed(w) : [SE.roadSpeed(w, ln, pts, s0, s1)]; const down = d / st.speed / slow[0], up = river ? d / (st.speed * 0.55) / slow[1] : down; let fits = 2; if (river) { fits = Links.limits(w, ln, s0, s1).fits; if (fits < 0) continue; } else if (ln.barred || crossingsOn(w, ln, pts, cum).some((q) => (q.m.barred || (SE && SE.flooded(w, q.m))) && q.s >= s0 && q.s <= s1)) continue; edge(stops[i - 1][1], stops[i][1], { ln, s0, s1, miles: d, days: down, back: up, mode: river ? 'boat' : 'road', fits }); } }
    if (Sea) try { Sea.legs(w, mouths, edge, mi); } catch (e) { console.error(e); }
    const net = { nodes, sea: !!Sea }; nCache = { w, sig, net }; return net;
  };
  // ---------------------------------------------------------------- what boats can use: depth, bridges and fords
  // draft = feet of water needed, tall = feet of headroom needed (a barge lowers its mast)
  const BOATS = Links.BOATS = { row: { name: 'Rowing boats', rank: 0, draft: 1, tall: 4 }, barge: { name: 'Barges', rank: 1, draft: 3, tall: 9 }, ship: { name: 'Sailing ships', rank: 2, draft: 8, tall: 40 } };
  const FLEET = Object.values(BOATS), HEADROOM = { stone: 14, wood: 10, rope: 12, sus_wood: 60, sus_stone: 60, sus_iron: 60, sus_elven: 60, sus_arcane: 60 }; // js/suspension.js
  Links.HEADROOM = HEADROOM; Links.headroom = (m) => (m.clear != null && m.clear !== '' ? +m.clear : HEADROOM[m.style] || 12);
  const lifts = (m) => !!m.draw && !m.shut;
  // the bridges and fords on a line, with how far along it they are
  const crossingsOn = Links.crossingsOn = (w, ln, pts, cum) => { pts = pts || curve(ln); cum = cum || cumLen(pts); const out = []; for (const m of w.markers) { if (m.type !== 'bridge' && m.type !== 'ford') continue; const r = nearestOn(pts, cum, m.x, m.y); if (r.d < Math.max(0.35, (m.width || 0.4) * 0.6)) out.push({ m, s: r.s }); } return out.sort((a, b) => a.s - b.s); };
  const depthNear = (w, ln, x, y) => { const W = MA.Water; let d = 0; if (W) { try { if (W.props) d = +(W.props(ln) || {}).depth || 0; if (!d && W.depthAt) d = W.depthAt(w, x, y); } catch (e) { d = 0; } } else if (ln.water && +ln.water.depth) d = +ln.water.depth; return d || (waterType(ln) === 'stream' ? 2.5 : 10); };
  // the biggest boat that can use part of a river: { fits: -1 none | 0 row | 1 barge | 2 ship, depth, stops: [{ m, fits }] }
  Links.limits = (w, ln, s0, s1) => { const pts = curve(ln), cum = cumLen(pts), L = cum[cum.length - 1]; s0 = s0 == null ? 0 : s0; s1 = s1 == null ? L : s1; const p = at(pts, cum, (s0 + s1) / 2); const depth = depthNear(w, ln, p[0], p[1]); const best = (ok) => { let b = -1; for (const f of FLEET) if (ok(f)) b = f.rank; return b; }; const byDepth = best((f) => f.draft <= depth); let fits = byDepth; const stops = [];
    for (const { m, s } of crossingsOn(w, ln, pts, cum)) { if (s < s0 - 0.01 || s > s1 + 0.01) continue; const k = m.type === 'ford' ? 0 : lifts(m) ? 2 : best((f) => f.tall <= Links.headroom(m)); if (k < byDepth) stops.push({ m, fits: k }); fits = Math.min(fits, k); }
    return { fits, depth, byDepth, stops }; };
  // bridges and fords, listed again at most every 50 ms because route finding asks for them once a cell
  let sp = null; const spans = (w) => { const t = performance.now(); if (!sp || sp.w !== w || sp.src !== w.markers || t - sp.t > 50) sp = { w, src: w.markers, t, list: w.markers.filter((m) => m.type === 'bridge' || m.type === 'ford') }; return sp.list; };
  // can this boat ('row' | 'barge' | 'ship') be at this point of a river?
  Links.boatFits = (w, ln, x, y, boat) => { const b = BOATS[boat] || BOATS.barge; if (depthNear(w, ln, x, y) < b.draft) return false; return !spans(w).some((m) => Math.hypot(m.x - x, m.y - y) < Math.max(0.6, (m.width || 0.4) * 0.8) && (m.type === 'ford' ? b.rank > 0 : !lifts(m) && Links.headroom(m) < b.tall)); };
  Links.roadInfo = (w, ln) => ({ type: Links.styleKey(ln), speed: Links.speedFactor(ln), blocked: !!ln.barred, toll: +ln.toll || 0 });
  // what a list of boats can use, in words
  Links.fleetText = (fits) => (fits < 0 ? 'no boats' : fits === 0 ? 'rowing boats only' : fits === 1 ? 'rowing boats and barges' : 'all boats, up to sailing ships');

  // ---------------------------------------------------------------- resources: what a place has, and what its links bring in
  Links.GOODS = { food: ['Food', 'wheat'], timber: ['Timber', 'wood-pile'], stone: ['Stone', 'stone-block'], ore: ['Ore', 'ore'], fish: ['Fish', 'fishing-net'], herbs: ['Herbs', 'mushrooms'] };
  const YIELD = { grass: { food: 0.6 }, plains: { food: 0.8 }, farmland: { food: 1.6 }, valley: { food: 1, herbs: 0.3 }, beach: { fish: 0.4 }, forest: { timber: 1.4, herbs: 0.5, food: 0.15 }, ancient: { timber: 1.6, herbs: 1.2 }, hills: { stone: 1, ore: 0.4, food: 0.3 }, desert: { stone: 0.2 }, tundra: { food: 0.1 }, marsh: { herbs: 0.9, fish: 0.3 }, swamp: { herbs: 1.1, fish: 0.3 }, mountains: { stone: 1.3, ore: 1.4 }, cliffs: { stone: 1.4, ore: 0.5 }, volcanic: { ore: 1.5, stone: 0.8 }, lake: { fish: 1 } };
  let rCache = null;
  // the land within reach of a settlement, each good from 0 to 100
  Links.landOf = (w, s) => { const R = 4 + ((MA.SETTLEMENTS[s.type] || {}).r || 1) * 1.5; const sum = {}; let n = 0; for (let y = Math.max(0, Math.floor(s.y - R)); y <= Math.min(w.H - 1, s.y + R); y++) for (let x = Math.max(0, Math.floor(s.x - R)); x <= Math.min(w.W - 1, s.x + R); x++) { if (Math.hypot(x + 0.5 - s.x, y + 0.5 - s.y) > R) continue; n++; const i = y * w.W + x; const g = w.elev[i] <= 0 && w.terrain[i] !== T.lake ? { fish: 1 } : YIELD[MA.TERRAIN[w.terrain[i]].key]; for (const k in g) sum[k] = (sum[k] || 0) + g[k]; }
    if (w.lines.some((l) => l.kind === 'river' && G.distToPolyline(s.x, s.y, l.points) < R * 0.7)) { sum.fish = (sum.fish || 0) + n * 0.2; sum.food = (sum.food || 0) + n * 0.12; } // a river feeds people and fields
    const out = {}; for (const k in Links.GOODS) out[k] = Math.round(100 * (1 - Math.exp(-2.2 * (sum[k] || 0) / (n || 1)))); return out; };
  // { local, traded, total, partners }: linked places share what they have, more over quick links than slow ones, and boats carry more than carts
  Links.resources = (w, s) => { const net = Links.network(w); if (!rCache || rCache.net !== net) rCache = { net, land: new Map(), out: new Map() }; if (rCache.out.has(s.id)) return rCache.out.get(s.id); const land = (q) => rCache.land.get(q.id) || rCache.land.set(q.id, Links.landOf(w, q)).get(q.id); const local = land(s), traded = {}; for (const k in local) traded[k] = 0;
    const best = new Map(); for (const mode of ['road', 'boat']) for (const [id, j] of Links.journeys(w, s, mode)) { const load = mode === 'boat' ? [0.5, 1.2, 1.6][j.fits] : 1; const toll = 1 / (1 + j.toll * 0.05); best.set(id, (best.get(id) || 0) + load * toll * Math.exp(-j.days / 8)); }
    for (const [id, v] of best) { const o = stlById(w, id); if (!o) continue; const L = land(o); for (const k in L) traded[k] += L[k] * 0.5 * Math.min(1.5, v); }
    const total = {}; for (const k in local) { total[k] = Math.round(local[k] + (100 - local[k]) * (1 - Math.exp(-traded[k] / 70))); traded[k] = total[k] - local[k]; } const out = { local, traded, total, partners: best.size }; rCache.out.set(s.id, out); return out; };

  // the bridges with a toll on a stretch of road: [marker]
  const tollBridges = Links.tollBridges = (w, e) => { if (!e.ln || e.ln.kind === 'river' || !w.markers.some((m) => m.type === 'bridge' && +m.toll)) return []; return crossingsOn(w, e.ln).filter((q) => q.m.type === 'bridge' && +q.m.toll && q.s >= e.s0 - 0.01 && q.s <= e.s1 + 0.01).map((q) => q.m); };
  // what boats pay at each end of the sea route between two settlements: [[settlement, gp]]
  Links.seaTolls = (w, a, b) => [[a, b], [b, a]].map(([p, q]) => { const s = stlById(w, p); return [s, s && s.seaTolls && +s.seaTolls[q] || 0]; }).filter((q) => q[1]);
  // everything there is to pay on a journey. path: [{ from, to, e }] in order. Roads, bridges and settlements are paid once each
  Links.tollOf = (w, path) => {
    const paid = new Set(); let sum = 0, stop = '', sea = false; const pay = (key, gp) => { if (gp && !paid.has(key)) { paid.add(key); sum += gp; } };
    for (const { from, to, e } of path) { if (from.startsWith('s:')) { stop = from.slice(2); sea = false; } if (e.sea) sea = true; if (e.ln) { pay(e.ln.id, +e.ln.toll || 0); for (const m of tollBridges(w, e)) pay(m.id, +m.toll); }
      if (to.startsWith('s:')) { const id = to.slice(2), s = stlById(w, id); pay('in ' + id, s && +s.toll || 0); if (sea) for (const [, gp] of Links.seaTolls(w, stop, id)) sum += gp; } }
    return sum; };
  // quickest journeys from a settlement by 'road' or 'boat': Map(settlement id -> { days, miles, legs, via, fits, toll }). boat: the smallest kind that must get through
  Links.journeys = (w, s, mode, boat) => {
    const need = (BOATS[boat] || BOATS.row).rank; if (mode !== 'boat' || need) return search(w, s, mode, need);
    const net = Links.network(w), key = s.id; if (!net.trips) net.trips = new Map(); if (net.trips.has(key)) return net.trips.get(key); // rowing boats stay off the open sea; anything bigger may cross it
    const out = search(w, s, mode, 0); if (net.sea) for (const [id, j] of search(w, s, mode, 1)) if (!out.has(id) || j.days < out.get(id).days) out.set(id, j); net.trips.set(key, out); return out;
  };
  const search = (w, s, mode, need) => {
    const net = Links.network(w), dist = new Map([['s:' + s.id, 0]]), prev = new Map(), heap = new Heap(), done = new Set(); heap.push(0, 's:' + s.id);
    while (heap.p.length) { const k = heap.pop(); if (done.has(k)) continue; done.add(k); if (k !== 's:' + s.id && k.startsWith('s:')) { const t = stlById(w, k.slice(2)); if (t && t.noThrough) continue; }
      const viaGate = prev.has(k) && k.startsWith('s:') && prev.get(k).e.gate;
      for (const e of net.nodes.get(k) || []) { if (e.mode !== mode || (viaGate && e.gate) || (e.fits != null && e.fits < need) || (e.sea && !need)) continue; const v = dist.get(k) + e.days; if (v < (dist.has(e.to) ? dist.get(e.to) : Infinity)) { dist.set(e.to, v); prev.set(e.to, { from: k, e }); heap.push(v, e.to); } } }
    const out = new Map(); for (const [k, days] of dist) { if (!k.startsWith('s:') || k === 's:' + s.id) continue; const legs = [], via = [], path = []; let miles = 0, fits = 2; for (let q = k; prev.has(q); q = prev.get(q).from) { const p = prev.get(q); path.push({ from: p.from, to: q, e: p.e }); if (p.e.sea) legs.push(p.e); if (p.e.ln) { legs.push(p.e); if (p.e.fits != null) fits = Math.min(fits, p.e.fits); } miles += p.e.miles; if (p.from.startsWith('s:') && p.from !== 's:' + s.id) via.push(p.from.slice(2)); } path.reverse(); const way = legs.reverse(), t = way.some((e) => e.sea) ? MA.SeaRoutes.tidy(way) : null; out.set(k.slice(2), { days: t ? days + t.days : days, miles: t ? miles + t.miles : miles, sea: !!t, legs: t ? t.legs : way, path, via: via.reverse(), mode, fits, toll: Links.tollOf(w, path) }); }
    return out;
  };
  Links.speedFactor = (ln) => (ln.style && TYPES[ln.style] ? TYPES[ln.style].speed / 24 : ln.kind === 'trail' ? 0.9 : 1); // for marching armies

  // ---------------------------------------------------------------- inside a settlement
  // Builds, updates or removes the streets and water that carry each link into the town plan. Hand-edited ones are left alone.
  Links.syncTown = (w, stl, town) => {
    if (!town) return []; town.lines = town.lines || []; town.polys = town.polys || []; const laid = []; const F = TR.frame(w, stl, town); const added = []; const have = new Set(w.lines.map((l) => l.id));
    const untouched = (l) => l.linkH === fingerprint(l.points);
    const links = Links.linksOf(w, stl); const wants = (l) => { const ln = links.find((q) => q.id === l.linkOf); if (!ln) return false; const j = ln.link.a === stl.id ? ln.link.ja : ln.link.jb; return !stopsShort(ln, j); };
    town.lines = town.lines.filter((l) => !l.linkOf || (have.has(l.linkOf) && wants(l)) || !untouched(l));
    const rivers = links.filter((l) => l.kind === 'river' && wants({ linkOf: l.id }));
    for (const ln of rivers.concat(links.filter((l) => l.kind !== 'river'))) {
      const L = ln.link, e = L.a === stl.id ? 'a' : 'b', j = L['j' + e]; if (stopsShort(ln, j)) continue; const river = ln.kind === 'river', key = river ? 'fromWorldRiver' : 'fromWorld'; const def = styleOf(ln);
      if (!river && (town.removedWorldRoads || []).includes(ln.id)) continue; if (river && (town.removedWorldRivers || []).includes(ln.id)) continue;
      const look = L['l' + e] && MA.TOWN_LINES[L['l' + e]] ? L['l' + e] : def.town; const width = river && MA.Water && MA.Water.riverWidth ? Math.max(4, Math.round(MA.Water.riverWidth(ln) * MA.Water.riverShare(ln, 0.5) * F.k * 10) / 10) : look === def.town ? Links.feetOf(ln) : MA.TOWN_LINES[look].width;
      let l = town.lines.find((q) => q[key] === ln.id && q.linkOf) || town.lines.find((q) => q[key] === ln.id); if (river && l && l.kind === 'canal') town.lines = town.lines.filter((q) => q === l || q[key] !== ln.id); const sig = [j, L['s' + e], entry(w, ln, stl, F, e).map((v) => Math.round(v)).join()].concat(river && Links.isManual(ln) ? [fingerprint(ln.points)] : []).join('/');
      if (l && l.linkOf !== ln.id) { l.linkOf = ln.id; if (!river) meetEdge(l, entry(w, ln, stl, F, e), F); l.linkH = fingerprint(l.points); l.linkSig = sig; if (river) basin(w, stl, town, l, F); laid.push(l); } // the generator already laid it out: just match the look
      else if (!l || (untouched(l) && l.linkSig !== sig)) {
        const own = river && Links.isManual(ln) ? asDrawn(ln, F, e) : null; const pts = own || (river ? riverIn(w, stl, town, ln, F, e, width) : streetIn(w, stl, town, ln, F, e, j, width)); if (!pts) continue;
        if (!l) { l = { id: U.uid('ln'), closed: false, name: ln.name || '', [key]: ln.id, linkOf: ln.id }; river ? town.lines.unshift(l) : town.lines.push(l); added.push(ln); }
        l.points = pts; l.linkH = fingerprint(pts); l.linkSig = sig; laid.push(l); if (own) basin(w, stl, town, l, F); }
      // the width of a river comes from the map, like its place
      if (river && l.waterWas != null) { if (L['l' + e] || l.linkLook) { l.kind = look; l.linkLook = look; } }
      else { const lk = look + ':' + width; if (!l.linkLook || l.linkLook === l.kind + ':' + l.width) { l.kind = look; l.width = width; l.linkLook = lk; } }
      if (ln.style === 'gravel') l.surface = 'gravel'; else delete l.surface;
      if (!l.name || l.name === l.linkName) l.name = l.linkName = ln.name || '';
      if (river && !Links.isManual(ln)) refit(w, ln, stl, e, F); // the map follows the plan
    }
    // a bridge wherever a newly laid street or river meets the other on the plan
    const kept = (o) => o.linkAt !== o.x + ',' + o.y || town.lines.some((l) => (o.linkBridge === 'channel' ? l.fromWorldRiver === o.linkOf : l.linkOf === o.linkOf && l.linkSig === o.linkBridge));
    // the channel round a gated town, once it is on the plan, gets bridges for the streets that leave over it
    const cut = w.lines.find((l) => l.channelOf === stl.id); if (cut) for (const l of town.lines) if (l.fromWorldRiver === cut.id && !l.bridged) { l.bridged = true; laid.push(l); }
    town.objects = (town.objects || []).filter((o) => !o.linkBridge || kept(o));
    const isIn = (l, g) => (MA.TOWN_LINES[l.kind] || {}).group === g;
    for (const l of town.lines) for (const v of town.lines) { if (!isIn(l, 'roads') || !isIn(v, 'water') || (!laid.includes(l) && !laid.includes(v))) continue; const by = laid.includes(l) ? l : v; const P = G.curvePts(l.points, l.closed), Q = G.curvePts(v.points, v.closed);
      for (let i = 1; i < P.length; i++) for (let k = 1; k < Q.length; k++) { const X = G.segIntersect(P[i - 1], P[i], Q[k - 1], Q[k]); if (!X || town.objects.some((o) => (o.type === 'bridge' || o.type === 'ford') && Math.hypot(o.x - X[0], o.y - X[1]) < v.width * 0.7 + 10)) continue;
        const a = Math.atan2(P[i][1] - P[i - 1][1], P[i][0] - P[i - 1][0]), c = Math.atan2(Q[k][1] - Q[k - 1][1], Q[k][0] - Q[k - 1][0]), slant = Math.max(0.45, Math.abs(Math.sin(a - c))); const x = Math.round(X[0]), y = Math.round(X[1]); const o = MA.Town.newBuilding('bridge', x, y, null, a + Math.PI / 2);
        o.w = Math.round(l.width + 4); o.h = Math.round((v.width + 8) / slant + 14); o.style = l.kind === 'road_main' ? 'stone' : 'wood'; if (MA.Lore && MA.Lore.fill) MA.Lore.fill(o); o.linkOf = by.linkOf || by.fromWorldRiver; o.linkBridge = by.linkOf ? by.linkSig : 'channel'; o.linkAt = x + ',' + y; town.objects.push(o); } }
    // a boathouse on the plan where a gated river stops
    town.objects = (town.objects || []).filter((o) => !o.linkOf || o.linkBridge || (links.some((l) => l.id === o.linkOf && gatedAt(w, stl.id).includes(l))) || o.linkAt !== o.x + ',' + o.y);
    for (const ln of gatedAt(w, stl.id)) { const e = ln.link.a === stl.id ? 'a' : 'b'; const p = F.toTown(...endPoint(ln, e)); const t = Math.atan2(F.H / 2 - p[1], F.W / 2 - p[0]); const x = Math.round(p[0] + Math.cos(t) * 34), y = Math.round(p[1] + Math.sin(t) * 34); let o = town.objects.find((q) => q.linkOf === ln.id); if (o && o.linkAt !== o.x + ',' + o.y) continue;
      if (!o) { o = MA.Town.newBuilding('boathouse', x, y); o.name = stl.name + ' Boathouse'; o.description = 'Where river boats tie up outside the walls. Passing boats keep to the channel.'; o.linkOf = ln.id; town.objects.push(o); } o.x = x; o.y = y; o.rot = t + Math.PI / 2; o.linkAt = x + ',' + y; }
    town.polys = town.polys.filter((p) => !p.linkBasin || town.lines.some((l) => l.fromWorldRiver && l.linkOf && (!p.fromWorldRiver || p.fromWorldRiver === l.fromWorldRiver)));
    // a river that now ends somewhere else on the plan takes its basin along
    for (const p of town.polys.filter((q) => q.linkBasin && q.fromWorldRiver)) { const l = town.lines.find((q) => q.fromWorldRiver === p.fromWorldRiver && q.linkOf); if (!l || [l.points[0], l.points[l.points.length - 1]].some((q) => G.pointInPoly(q[0], q[1], p.points))) continue; town.polys = town.polys.filter((q) => q !== p); basin(w, stl, town, l, F); }
    return added;
  };
  // a street the generator stopped a little short is carried on to the exact point where the world road arrives
  function meetEdge(l, E, F) { const q = (p) => Math.hypot((p[0] - F.W / 2) / (F.W / 2), (p[1] - F.H / 2) / (F.H / 2)); const last = l.points.length - 1; const d = (p) => Math.hypot(p[0] - E[0], p[1] - E[1]); const first = d(l.points[0]) < d(l.points[last]); const p = l.points[first ? 0 : last]; if (q(p) >= 0.9 || d(p) > 80 || d(p) < 0.5) return; l.points = first ? [round(E, 10)].concat(l.points) : l.points.concat([round(E, 10)]); }
  // where a link comes in through the edge of the plan: [x, y, direction it is heading]
  function entry(w, ln, stl, F, e) { let pts = curve(ln); if ((e === 'a') === (ln.link.flow !== 'ba')) pts = pts.slice().reverse(); const T0 = pts.map((p) => F.toTown(p[0], p[1])); const q = (p) => Math.hypot((p[0] - F.W / 2) / (F.W / 2), (p[1] - F.H / 2) / (F.H / 2));
    for (let i = T0.length - 1; i > 0; i--) { if (q(T0[i - 1]) >= 0.9 && (q(T0[i]) < 0.9 || i === T0.length - 1)) { let a = T0[i - 1], b = T0[i]; const dir = Math.atan2(b[1] - a[1], b[0] - a[0]); for (let k = 0; k < 14; k++) { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (q(m) >= 0.9) a = m; else b = m; } return [a[0], a[1], dir]; } }
    const p = T0[0]; const t = Math.atan2(p[1] - F.H / 2, p[0] - F.W / 2); return [F.W / 2 + Math.cos(t) * F.W * 0.45, F.H / 2 + Math.sin(t) * F.H * 0.45, t + Math.PI]; }
  Links.entry = entry;
  const CELL = 10;
  function townWay(town, from, to, half, river) { // a way through the plan that keeps off buildings, water and walls
    const gw = Math.ceil(town.W / CELL), gh = Math.ceil(town.H / CELL); const C = new Float32Array(gw * gh).fill(1); const box = (x, y, r, f) => { for (let j = Math.max(0, Math.floor((y - r) / CELL)); j <= Math.min(gh - 1, (y + r) / CELL); j++) for (let i = Math.max(0, Math.floor((x - r) / CELL)); i <= Math.min(gw - 1, (x + r) / CELL); i++) f(j * gw + i, (i + 0.5) * CELL, (j + 0.5) * CELL); };
    const SOFT = new Set(['farm', 'town_square', 'market', 'bridge', 'ford', 'training_ground']);
    for (const o of town.objects || []) if (o.kind === 'building' && o.type !== 'gate') box(o.x, o.y, Math.hypot(o.w, o.h) / 2 + half + CELL, (k, x, y) => { if (G.pointInRect(x, y, o, half + 2)) C[k] = Math.max(C[k], SOFT.has(o.type) ? 2.6 : 40); });
    for (const l of town.lines) { const g = (MA.TOWN_LINES[l.kind] || {}).group; const c = g === 'walls' ? 9 : g === 'water' ? (river ? 1 : 9) : g === 'roads' ? (river ? 5 : 0.55) : 0; if (!c) continue; const P = resample(l.closed ? l.points.concat([l.points[0]]) : l.points, CELL); const r = l.width / 2 + (g === 'roads' ? 0 : half); for (const p of P) box(p[0], p[1], r, (k, x, y) => { if (Math.hypot(x - p[0], y - p[1]) <= r + CELL / 2) C[k] = c < 1 ? (C[k] === 1 ? c : C[k]) : Math.max(C[k], c); }); }
    for (const o of town.objects || []) if (o.kind === 'building' && o.type === 'gate' && !river) box(o.x, o.y, Math.max(o.w, o.h) / 2, (k) => { C[k] = 1; }); // walls are crossed at the gates
    for (const p of town.polys || []) if (p.kind === 'water' && !river) for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) if (G.pointInPoly((i + 0.5) * CELL, (j + 0.5) * CELL, p.points)) C[j * gw + i] = Math.max(C[j * gw + i], 25);
    const cl = (p) => [U.clamp(Math.floor(p[0] / CELL), 0, gw - 1), U.clamp(Math.floor(p[1] / CELL), 0, gh - 1)]; const cells = findWay(gw, gh, cl(from), cl(to), (x, y) => C[y * gw + x] * 2);
    let pts = cells.map((c) => [(c[0] + 0.5) * CELL, (c[1] + 0.5) * CELL]); pts[0] = from.slice(0, 2); if (pts.length > 1) pts[pts.length - 1] = to.slice(0, 2); else pts.push(to.slice(0, 2)); return G.simplify(relax(pts, 2), 3).map((p) => round(p, 10));
  }
  const heart = (town) => { const o = (town.objects || []).find((b) => b.type === 'town_square' || b.type === 'market'); return o ? [o.x, o.y] : [town.W / 2, town.H / 2]; };
  function streetIn(w, stl, town, ln, F, e, j, width) {
    const E = entry(w, ln, stl, F, e); let to = heart(town);
    if (j === 'street') { let bd = 1e9; for (const l of town.lines) { if ((MA.TOWN_LINES[l.kind] || {}).group !== 'roads' || l.fromWorld === ln.id) continue; const c = cumLen(l.points), r = nearestOn(l.points, c, E[0], E[1]); if (r.d < bd) { bd = r.d; to = at(l.points, c, r.s).slice(0, 2); } } if (bd < 8) return null; }
    const a = [E[0] + Math.cos(E[2]) * 14, E[1] + Math.sin(E[2]) * 14]; return [round(E, 10)].concat(townWay(town, a, to, width / 2, false)); // set off in the direction the world road was going, so the two run into each other
  }
  // the course of a hand-shaped river, exactly as the map has it, for as far as it runs over the plan
  function asDrawn(ln, F, e) { let P = curve(ln).map((p) => F.toTown(p[0], p[1])); if ((e === 'a') !== (ln.link.flow !== 'ba')) P = P.slice().reverse(); const m = 20, inside = (p) => p[0] > -m && p[1] > -m && p[0] < F.W + m && p[1] < F.H + m; const N = resample(P, 12); let n = 0; while (n < N.length && inside(N[n])) n++; if (n < 2) return null; return G.simplify(N.slice(0, n), 0.4).map((p) => round(p, 10)).reverse(); }
  function riverIn(w, stl, town, ln, F, e, width) {
    const E = entry(w, ln, stl, F, e); let to = null, bd = 1e9; // to open water that is already here, or to a new basin
    for (const p of town.polys) if (p.kind === 'water' && !p.bog) { const P = p.points.concat([p.points[0]]), c = cumLen(P), r = nearestOn(P, c, town.W / 2, town.H / 2); if (r.d < bd) { bd = r.d; const q = at(P, c, r.s); let mx = 0, my = 0; for (const v of p.points) { mx += v[0]; my += v[1]; } mx /= p.points.length; my /= p.points.length; const d = Math.hypot(mx - q[0], my - q[1]) || 1; to = p.linkBasin ? [mx, my] : [q[0] + (mx - q[0]) / d * width * 0.6, q[1] + (my - q[1]) / d * width * 0.6]; } }
    for (const l of town.lines) if ((MA.TOWN_LINES[l.kind] || {}).group === 'water' && l.fromWorldRiver !== ln.id) { const c = cumLen(l.points), r = nearestOn(l.points, c, town.W / 2, town.H / 2); if (r.d < bd) { bd = r.d; to = at(l.points, c, r.s).slice(0, 2); } }
    if (!to) to = newBasin(stl, town, E, Math.max(26, width * 1.1), ln.id);
    const a = [E[0] + Math.cos(E[2]) * 20, E[1] + Math.sin(E[2]) * 20]; return [round(E, 10)].concat(townWay(town, a, to, width / 2, true));
  }
  function newBasin(stl, town, E, r, by) { // clear ground near the middle, on the side the river comes from
    const cx = town.W / 2, cy = town.H / 2; let best = null, bs = 1e9; const bs0 = (town.objects || []).filter((o) => o.kind === 'building');
    for (let k = 0; k < 400; k++) { const t = k / 400, a = k * 2.399963, R = Math.sqrt(t) * 0.4; const x = cx + Math.cos(a) * town.W * R, y = cy + Math.sin(a) * town.H * R; let s = Math.hypot(x - cx, y - cy) + Math.hypot(x - E[0], y - E[1]) * 0.35; for (const o of bs0) { const d = Math.hypot(o.x - x, o.y - y) - Math.hypot(o.w, o.h) / 2 - r; if (d < 0) s += 60 - d * 6; } for (const l of town.lines) { const d = G.distToPolyline(x, y, l.points, l.closed) - l.width / 2 - r; if (d < 0) s += 20 - d * 2; } if (s < bs) { bs = s; best = [x, y]; } }
    const rg = U.rng(U.hashStr(stl.id)); const pts = []; for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, q = r * (0.9 + rg() * 0.22); pts.push(round([best[0] + Math.cos(a) * q * 1.2, best[1] + Math.sin(a) * q], 10)); }
    town.polys.push({ id: U.uid('pl'), kind: 'water', points: pts, name: stl.name + ' Basin', color: '', fromWorld: true, linkBasin: true, fromWorldRiver: by, water: { type: 'pond', bank: { style: 'wall', wall: 'stone', slope: 1 } } }); return best;
  }
  function basin(w, stl, town, l, F) { const by = l.fromWorldRiver; const pts = l.points, q = (p) => Math.hypot((p[0] - F.W / 2) / F.W, (p[1] - F.H / 2) / F.H); const end = q(pts[0]) < q(pts[pts.length - 1]) ? pts[0] : pts[pts.length - 1]; town.polys = town.polys.filter((p) => !p.linkBasin || p.fromWorldRiver !== by || G.pointInPoly(end[0], end[1], p.points)); /* the basin moves with the river's end */ if (town.polys.some((p) => p.kind === 'water' && !p.bog && G.pointInPoly(end[0], end[1], p.points))) return;
    let r = Math.max(24, l.width); for (const o of town.objects || []) if (o.kind === 'building') r = Math.min(r, Math.max(l.width * 0.55, Math.hypot(o.x - end[0], o.y - end[1]) - Math.hypot(o.w, o.h) / 2)); const P = []; for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; P.push(round([end[0] + Math.cos(a) * r * 1.1, end[1] + Math.sin(a) * r], 10)); }
    town.polys.push({ id: U.uid('pl'), kind: 'water', points: P, name: stl.name + ' Basin', color: '', fromWorld: true, linkBasin: true, fromWorldRiver: by, water: { type: 'pond', bank: { style: 'wall', wall: 'stone', slope: 1 } } }); }

  // buildings standing where a linked street or river now runs
  Links.inTheWay = (town) => { const out = []; for (const o of town.objects || []) { if (o.kind !== 'building' || ['gate', 'bridge', 'ford', 'dock', 'jetty', 'town_square', 'market', 'farm', 'boathouse'].includes(o.type)) continue; if (town.lines.some((l) => l.linkOf && resample(l.points, 8).some((p) => G.pointInRect(p[0], p[1], o, l.width / 2 - 1))) || town.polys.some((p) => p.linkBasin && G.pointInPoly(o.x, o.y, p.points))) out.push(o); } return out; };

  // unnamed links are called by the places they join
  const oName = TR.nameOf; TR.nameOf = (w, id) => { const l = lineById(w, id); return l && l.link && !l.name ? `The ${styleOf(l).name.toLowerCase()}` : oName(w, id); };
  // links go in before ThroughRoads looks for crossings, so it leaves them alone
  const oSync = TR.sync; TR.sync = (w, stl, town) => { let mine = []; if (town && w) { try { mine = Links.syncTown(w, stl, town); } catch (e) { console.error(e); } } return mine.filter(isRoad).concat(oSync(w, stl, town)); };
})(window.MA);
