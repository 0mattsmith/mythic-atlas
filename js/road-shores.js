/* D&D Map Builder - taking roads off open water, when the user asks
   A road or trail over a sea, lake or pond (rivers are left to js/crossings.js) goes round along the shore if that is not far, else it gets a
   bridge. The course of the rest of the road stays as it is, and one undo takes everything back. */
'use strict';
(function (MA) {
  const U = MA.util, G = MA.geom, D = MA.draw, W = MA.Water, Links = MA.Links, X = MA.Crossings, SB = MA.Suspension, { cumLen, at, slice, nearestOn, resample, relax } = Links.poly;
  if (!X || !W || !W.shoreOf) return; const RS = MA.RoadShores = {}; const app = () => MA.app;
  const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, base ? base.bind(this) : () => {}, ...a); }; };
  const left = (c) => (c.road.noCross || []).includes(c.over);
  const lake = (c) => !c.river || c.still > 0.6; // more than a river's own mouth
  // crossings of standing water that have no bridge or ford yet. The ones no bridge can span are in X.wide
  const openOn = RS.open = (w) => X.open(w).concat(X.wide(w)).filter((c) => lake(c) && !left(c) && !c.road.locked);
  const lineLen = (p) => { const c = cumLen(p); return c[c.length - 1]; };

  // the way round: the road leaves its course shortly before the water and comes back to it shortly after. null = there is none worth taking
  const STEP = 0.5;
  RS.round = (w, c, far) => {
    const { pts, cum } = c, L = cum[cum.length - 1], s0 = c.s - c.len / 2, s1 = c.s + c.len / 2, sh = W.shoreOf(w), wet = (x, y) => x < 0 || y < 0 || x >= w.W || y >= w.H || sh.wet(x, y), most = far || 2.2;
    for (const lead of [1.2, 2.5, 4.5]) {
      const a0 = Math.max(0, s0 - lead), b0 = Math.min(L, s1 + lead), A = at(pts, cum, a0), B = at(pts, cum, b0); if (wet(A[0], A[1]) || wet(B[0], B[1])) continue;
      const pad = Math.max(7, c.len * 1.3), x0 = Math.max(0, Math.min(A[0], B[0]) - pad), y0 = Math.max(0, Math.min(A[1], B[1]) - pad), x1 = Math.min(w.W, Math.max(A[0], B[0]) + pad), y1 = Math.min(w.H, Math.max(A[1], B[1]) + pad), gw = Math.ceil((x1 - x0) / STEP), gh = Math.ceil((y1 - y0) / STEP); if (gw < 2 || gh < 2 || gw * gh > 90000) return null;
      const mid = (i, o) => o + (i + 0.5) * STEP, rough = { mountains: 5, cliffs: 4, volcanic: 3, swamp: 2, marsh: 1.4, hills: 0.8 }, river = new Set(); for (const l of w.lines) if (l.kind === 'river' && l.points.length > 1) for (const p of resample(Links.curve(l), 0.4)) river.add(Math.floor((p[1] - y0) / STEP) * gw + Math.floor((p[0] - x0) / STEP));
      const cost = (i, j) => { const x = mid(i, x0), y = mid(j, y0); if (wet(x, y)) return 4000; let v = 1 + (rough[MA.TERRAIN[w.terrain[Math.floor(y) * w.W + Math.floor(x)]].key] || 0); if (wet(x + 0.45, y) || wet(x - 0.45, y) || wet(x, y + 0.45) || wet(x, y - 0.45)) v += 2.5; if (river.has(j * gw + i)) v += 6; return v; };
      const cell = (p) => [U.clamp(Math.floor((p[0] - x0) / STEP), 0, gw - 1), U.clamp(Math.floor((p[1] - y0) / STEP), 0, gh - 1)], way = Links.findWay(gw, gh, cell(A), cell(B), cost).map((q) => [mid(q[0], x0), mid(q[1], y0)]); if (way.length < 2 || way.some((p) => wet(p[0], p[1]))) continue;
      way[0] = A.slice(0, 2); way[way.length - 1] = B.slice(0, 2); if (lineLen(way) > (b0 - a0) * most + 2.5) return null;
      const P = c.road.points, S = P.map((p) => nearestOn(pts, cum, p[0], p[1]).s), before = P.filter((p, i) => S[i] < a0 - 0.05), after = P.filter((p, i) => S[i] > b0 + 0.05); if (!before.length) before.push(P[0]); if (!after.length) after.push(P[P.length - 1]);
      for (const [soft, tol] of [[3, 0.2], [2, 0.1], [1, 0.04], [0, 0]]) { const mine = G.simplify(relax(way, soft), tol), out = before.concat(mine.filter((p, i) => (i || Math.hypot(p[0] - before[before.length - 1][0], p[1] - before[before.length - 1][1]) > 0.05) && (i < mine.length - 1 || Math.hypot(p[0] - after[0][0], p[1] - after[0][1]) > 0.05)), after).map((p) => p.slice()), q = D.smoothPts(out), cu = cumLen(q), f = nearestOn(q, cu, A[0], A[1]).s, t = nearestOn(q, cu, B[0], B[1]).s; if (t > f && resample(slice(q, cu, f, t), 0.08).every((p) => !wet(p[0], p[1]))) return out; }
    }
    return null;
  };
  const bridge = (w, c) => { if (c.len > SB.MAX) return false; const rank = Links.styleOf(c.road).rank, own = c.road.link && c.road.link.over, how = own && own !== 'ford' && own !== 'none' && SB.fits(own, c.len) ? own : c.len > X.BRIDGE_MAX ? SB.pick(rank, c.len) : rank >= 5 ? 'stone' : 'wood'; return !!X.set(w, c, how); };
  const goRound = (w, c) => { const P = RS.round(w, c); if (!P) return false; const ln = c.road, auto = ln.link && !Links.isManual(ln); ln.points = P; if (auto) ln.link.h = Links.fingerprint(P); app()._miniVersion = (app()._miniVersion || 0) + 1; return true; };
  // sorts out the crossings that pick(c) says 'round' or 'bridge' to (the first thing to try). Returns { round, bridge, stuck }
  RS.sort = (w, pick) => {
    const n = { round: 0, bridge: 0, stuck: 0 }, seen = new Set(); if (!app()) return n;
    for (let guard = 0; guard < 400; guard++) { const c = openOn(w).find((q) => !seen.has(q.road.id + ':' + Math.round(q.x * 4) + ',' + Math.round(q.y * 4)) && pick(q)); if (!c) break; seen.add(c.road.id + ':' + Math.round(c.x * 4) + ',' + Math.round(c.y * 4)); const first = pick(c);
      if (first === 'round') { if (goRound(w, c)) n.round++; else if (bridge(w, c)) n.bridge++; else n.stuck++; } else if (bridge(w, c)) n.bridge++; else if (goRound(w, c)) n.round++; else n.stuck++; }
    return n;
  };
  const many = (k, a, b) => `${k} ${k === 1 ? a : b}`;
  const told = (n) => { const did = [n.round && `${many(n.round, 'stretch', 'stretches')} of road now ${n.round === 1 ? 'goes' : 'go'} round the shore`, n.bridge && `${many(n.bridge, 'bridge was', 'bridges were')} added`].filter(Boolean).join(' and '); return (did ? did[0].toUpperCase() + did.slice(1) + '.' : '') + (n.stuck ? ` ${many(n.stuck, 'road still runs', 'roads still run')} over water that is too wide to bridge and has no shore to follow. Move ${n.stuck === 1 ? 'it' : 'them'} by hand, or use a sea route.` : ''); };
  RS.fixAll = (ed, only) => { const w = ed.world; ed.checkpoint(); const n = RS.sort(w, (c) => (only && c.road !== only ? null : 'round')); app().changed(); MA.ui.refreshPanel(); app().requestRender(); MA.dom.toast(told(n).trim() || 'No road runs over open water.'); return n; };

  // ---------------------------------------------------------------- how they look until then
  // A road without a bridge stops at the shore and goes on at the other one: nothing in the world is changed, only the stretch over the water is not drawn
  const bandOf = (P, m) => { const hi = [], lo = []; P.forEach((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l * m, ny = (b[0] - a[0]) / l * m; hi.push([p[0] + nx, p[1] + ny]); lo.push([p[0] - nx, p[1] - ny]); }); return hi.concat(lo.reverse()); };
  const leaveOut = (ctx, P, m) => { if (P.length < 2) return; const f = ctx.getTransform(), v = f.inverse(), W0 = ctx.canvas.width, H0 = ctx.canvas.height, c = [[0, 0], [W0, 0], [W0, H0], [0, H0]].map(([x, y]) => [v.a * x + v.c * y + v.e, v.b * x + v.d * y + v.f]); const xs = c.map((p) => p[0]), ys = c.map((p) => p[1]), x0 = Math.min(...xs) - 1, y0 = Math.min(...ys) - 1, x1 = Math.max(...xs) + 1, y1 = Math.max(...ys) + 1;
    if (P.every((p) => p[0] < x0 - m) || P.every((p) => p[0] > x1 + m) || P.every((p) => p[1] < y0 - m) || P.every((p) => p[1] > y1 + m)) return; ctx.beginPath(); for (const r of [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]], bandOf(P, m)]) { r.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); } ctx.clip('evenodd'); };
  const wideOf = (q, z) => Math.max(q.w, q.far || 0) * 0.5 + (q.e || 0) + 8 / z;
  RS.stopOnMap = (ctx, w, specs, z) => { try { const by = new Map(specs.map((q) => [q.id, q])); for (const c of X.open(w).concat(X.wide(w))) { const q = by.get(c.road.id); if (q && lake(c) && !left(c)) leaveOut(ctx, slice(c.pts, c.cum, c.s - c.len / 2, c.s + c.len / 2), wideOf(q, z)); } } catch (e) { console.error(e); } };
  // on a plan: the streets that are roads of the world map, there and beyond its edge
  const planKept = new WeakMap(), isX = (o) => o.type === 'bridge' || o.type === 'ford';
  const planRuns = (ed, specs) => {
    const t = ed.town, w = ed.world, s = ed.stl || w.settlements.find((q) => q.townId === t.id), F = s && MA.ThroughRoads.frame(w, s, t), sh = W.shoreOf(w), undone = new Set(X.open(w)), crossed = X.all(w).filter((c) => !undone.has(c) && lake(c)), spans = (t.objects || []).filter(isX), out = [];
    const wet = (p) => { if (p[0] >= 0 && p[1] >= 0 && p[0] <= t.W && p[1] <= t.H) { const q = W.townWaterAt(t, p[0], p[1]); return !!(q && q.o && !q.o.worldRiver && (t.polys || []).includes(q.o)); } if (!F || t.waterMatch === 'off') return false; const c = F.toCell(p[0], p[1]); return sh.wet(c[0], c[1]); };
    for (const q of specs) { const id = q.l && q.l.fromWorld, road = id && w.lines.find((l) => l.id === id); if (!road || (road.noCross || []).includes('water')) continue; const cum = cumLen(q.pts), L = cum[cum.length - 1], n = Math.max(2, Math.ceil(L / 4)), built = crossed.filter((c) => c.road === road), mapped = (m) => { const k = F && built.length && F.toCell(m[0], m[1]); return !!k && built.some((c) => Math.hypot(c.x - k[0], c.y - k[1]) < c.len / 2 + 0.3); }, P = resample(q.pts, L / n); let run = []; const end = () => { if (run.length > 2) { const m = run[run.length >> 1], len = lineLen(run); if (!mapped(m) && !spans.some((o) => Math.hypot(o.x - m[0], o.y - m[1]) < len * 0.6 + 8)) { const on = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, d = q.w * 1.5; return [b[0] + (b[0] - a[0]) / l * d, b[1] + (b[1] - a[1]) / l * d]; }; /* the rounded end of a road that starts or ends in the water */ if (run[0] === P[0]) run.unshift(on(run[1], run[0])); if (run[run.length - 1] === P[P.length - 1]) run.push(on(run[run.length - 2], run[run.length - 1])); out.push([q.id, run]); } } run = []; };
      P.forEach((p, i) => { if (!wet(p)) return end(); if (!run.length && i) { let a = P[i - 1], b = p; for (let k = 0; k < 5; k++) { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (wet(m)) b = m; else a = m; } run.push(b); } run.push(p); if (P[i + 1] && !wet(P[i + 1])) { let a = p, b = P[i + 1]; for (let k = 0; k < 5; k++) { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (wet(m)) a = m; else b = m; } run.push(a); } }); end(); }
    return out;
  };
  RS.stopInPlan = (ctx, ed, specs, z, sig) => { try { const t = ed.town, wat = (t.polys || []).filter((p) => p.kind === 'water'); if (!wat.length || !ed.world || !specs.some((q) => q.l && q.l.fromWorld)) return; let k = sig + '|' + ((app() && app()._miniVersion) || 0) + '|' + t.waterMatch; for (const p of wat) { let n = p.points.length; for (const q of p.points) n = (n * 1.00011 + q[0] * 3.1 + q[1] * 7.7) % 1e9; k += ',' + n; } for (const o of t.objects) if (isX(o)) k += ';' + o.x + ',' + o.y; for (const q of specs) { const r = q.l && q.l.fromWorld && ed.world.lines.find((l) => l.id === q.l.fromWorld); k += r && r.noCross ? '!' + r.noCross.join() : ''; }
    let m = planKept.get(t); if (!m) planKept.set(t, m = new Map()); if (m.size > 8) m.clear(); if (!m.has(k)) m.set(k, planRuns(ed, specs)); const by = new Map(specs.map((q) => [q.id, q])); for (const [id, run] of m.get(k)) { const q = by.get(id); if (q) leaveOut(ctx, run, wideOf(q, z)); } } catch (e) { console.error(e); } };

  // ---------------------------------------------------------------- asking for it
  if (MA.Menu) {
    wrap(MA.Menu, 'groundItems', function (base, ed, ...q) { const items = base(ed, ...q); if (ed.kind === 'world') { const n = openOn(ed.world).length; if (n) items.push({ label: `Fix roads over water (${n})`, icon: 'stone-bridge', tip: 'Takes every road round the shore, or puts a bridge where that is too far', action: () => RS.fixAll(ed) }); } return items; });
    wrap(MA.Menu, 'objectItems', function (base, ed, type, o, locked) { const items = base(ed, type, o, locked); if (ed.kind === 'world' && !locked && type === 'line' && Links.isRoad(o) && openOn(ed.world).some((c) => c.road === o)) items.splice(1, 0, { label: 'Keep this road off the water', icon: 'stone-bridge', action: () => RS.fixAll(ed, o) }); return items; });
  }
})(window.MA);
