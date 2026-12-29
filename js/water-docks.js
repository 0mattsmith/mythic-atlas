/* D&D Map Builder - docks that reach the water.
   W.moor(town, boats): a dock, jetty, pier or harbour whose far end is not in the water moves to the nearest free piece of
   the shore and turns to face it. boats: rowing boats lying on dry land are put afloat as well.
   Used on plans when they are first made, so the map (closeup.js) and the settlement show the same, and on the picture of an
   older plan whose water did not follow the map. A saved plan is never changed here. */
'use strict';
(function (MA) {
  const W = MA.Water, G = MA.geom; if (!W || !MA.TownGen) return;
  const DOCK = /^(dock|harbour|jetty|long_pier)$/;
  W.moor = (t, boats) => {
    const wet = (x, y) => !!W.townWaterAt(t, x, y), size = (o) => Math.hypot(o.w, o.h) / 2, inside = (x, y, m) => x > m && y > m && x < t.W - m && y < t.H - m; let n = 0;
    // the far end, in three places: at least two of them in the water, and a little further out as well
    const afloat = (o, x, y, c, s) => { let k = 0; for (const q of [-0.35, 0, 0.35]) if (wet(x + c * o.h * 0.5 - s * o.w * q, y + s * o.h * 0.5 + c * o.w * q)) k++; return k > 1 && (wet(x + c * (o.h * 0.5 + 25), y + s * (o.h * 0.5 + 25)) || !inside(x + c * (o.h * 0.5 + 25), y + s * (o.h * 0.5 + 25), 0)); };
    // the other end on land, or right beside it: one that floats out at sea is not a dock
    const ashore = (o, c, s) => [-0.35, 0, 0.35].some((q) => [o.h * 0.5 - 4, o.h * 0.5 + 12].some((d) => !wet(o.x - c * d - s * o.w * q, o.y - s * d + c * o.w * q)));
    const docks = t.objects.filter((o) => o.kind === 'building' && DOCK.test(o.type)), rest = t.objects.filter((o) => o.kind === 'building' && !DOCK.test(o.type)), good = (o, c, s) => afloat(o, o.x, o.y, c, s) && ashore(o, c, s), set = docks.filter((o) => { const a = (o.rot || 0) + Math.PI / 2; return o.lock || good(o, Math.cos(a), Math.sin(a)) || good(o, -Math.cos(a), -Math.sin(a)); });
    for (const o of docks) {
      if (set.includes(o)) continue; let best = null, bd = 1e9;
      for (let y = 24; y < t.H - 20; y += 12) for (let x = 24; x < t.W - 20; x += 12) { const d = Math.hypot(x - o.x, y - o.y); if (d >= bd || d > 1200 || wet(x, y)) continue; // a dry place whose water is close by
        for (let a = 0; a < 16; a++) { const c = Math.cos(a * Math.PI / 8), s = Math.sin(a * Math.PI / 8); if (!wet(x + c * 14, y + s * 14)) continue; const k = o.h / 2 - 6, X = x + c * k, Y = y + s * k; if (!afloat(o, X, Y, c, s) || set.some((q) => Math.hypot(q.x - X, q.y - Y) < (size(q) + size(o)) * 0.75) || rest.some((q) => Math.hypot(q.x - X, q.y - Y) < (Math.min(q.w, q.h) + Math.min(o.w, o.h)) * 0.55 + 4)) continue; bd = d; best = [X, Y, c, s]; break; } }
      if (best) { o.x = Math.round(best[0] * 10) / 10; o.y = Math.round(best[1] * 10) / 10; o.rot = Math.atan2(best[3], best[2]) - Math.PI / 2; set.push(o); n++; }
      else if (boats === true) t.objects.splice(t.objects.indexOf(o), 1); // only from a picture
    }
    if (boats) for (const o of t.objects.filter((q) => q.type === 'boat')) { if (wet(o.x, o.y)) continue; let ok = false; for (let r = 10; r < 700 && !ok; r += 14) for (let a = 0; a < 24; a++) { const x = o.x + Math.cos(a * 0.262) * r, y = o.y + Math.sin(a * 0.262) * r; if (!inside(x, y, 8) || !G.rectCorners({ x, y, w: 44, h: 44, rot: 0 }).every((p) => wet(p[0], p[1]))) continue; o.x = x; o.y = y; ok = true; break; } if (!ok && boats === true) t.objects.splice(t.objects.indexOf(o), 1); }
    return n;
  };
  // ---------------------------------------------------------------- a whole plan lined up with the map
  // The same steps for the plan itself (after asking) and for its picture on the map, so that both show the same place.
  const NEAR = 14, SPAN = /^(bridge|ford)$/, tagged = (o) => !!(o.fromWorld && o.kind === 'water') || !!o.fromWorldRiver || !!o.worldRiver;
  // a bridge has land (or the edge of the plan) at both ends
  const lands = (t, o) => { const a = (o.rot || 0) + (o.h >= o.w ? Math.PI / 2 : 0), L = Math.max(o.w, o.h) / 2; return [-1, 1].every((k) => [L - 4, L, L + NEAR].some((d) => { const x = o.x + Math.cos(a) * d * k, y = o.y + Math.sin(a) * d * k; return x < 0 || y < 0 || x > t.W || y > t.H || !W.townWaterAt(t, x, y); })); };
  // streets and walls stop at the sea or a lake. Rivers are crossed as they were, and so is anything under a bridge
  W.stopAtShore = (t) => {
    const lakes = t.polys.filter((p) => p.kind === 'water' && !p.worldRiver).map((p) => [p, W.holesOf(p)]), spans = t.objects.filter((o) => SPAN.test(o.type)), out = [];
    const wet = (p) => lakes.some(([q, H]) => G.pointInPoly(p[0], p[1], q.points) && !H.some((r) => G.pointInPoly(p[0], p[1], r))) && !spans.some((o) => { const [x, y] = G.toLocal(p[0], p[1], o); return Math.abs(x) < o.w / 2 + 4 && Math.abs(y) < o.h / 2 + 4; });
    for (const l of t.lines) {
      if (tagged(l) || l.lock || (MA.TOWN_LINES[l.kind] || {}).group === 'water') { out.push(l); continue; } const pts = l.closed ? l.points.concat([l.points[0]]) : l.points; let cur = [], cut = false; const runs = [], flush = () => { if (cur.length > 1) runs.push(G.simplify(cur, 0.5)); cur = []; };
      for (let i = 0; i < pts.length; i++) { const a = pts[Math.max(0, i - 1)], b = pts[i], n = i ? Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 8)) : 1; for (let k = 1; k <= n; k++) { const p = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]; if (wet(p)) { cut = true; flush(); } else cur.push(p); } }
      flush(); if (!cut) { out.push(l); continue; } runs.sort((a, b) => G.polylineLength(b) - G.polylineLength(a)).filter((r, i) => !i || G.polylineLength(r) > 24).forEach((r, i) => out.push(Object.assign({}, l, { points: r, closed: false }, i ? { id: MA.util.uid('ln') } : null))); // the longest piece stays the same street
    }
    t.lines = out;
  };
  // districts that reach out over the sea are drawn in to the shore
  W.landDistricts = (t) => {
    const wet = (x, y) => { const q = W.townWaterAt(t, x, y); return !!q && !!q.o && t.polys.includes(q.o) && !q.o.worldRiver; };
    for (const p of t.polys) {
      if (p.kind !== 'district' || p.lock || p.points.length < 3) continue; const P = []; p.points.forEach((a, i) => { const b = p.points[(i + 1) % p.points.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 40)); for (let k = 0; k < n; k++) P.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }); if (P.filter((q) => wet(q[0], q[1])).length < P.length * 0.12) continue;
      const xs = P.map((q) => q[0]), ys = P.map((q) => q[1]); let n = 0, mx = 0, my = 0; const dry = []; for (let y = Math.min(...ys); y < Math.max(...ys); y += 12) for (let x = Math.min(...xs); x < Math.max(...xs); x += 12) if (!wet(x, y) && G.pointInPoly(x, y, P)) { n++; mx += x; my += y; dry.push([x, y]); } if (n < 12) continue; mx /= n; my /= n; const c = dry.reduce((m, q) => (Math.hypot(q[0] - mx, q[1] - my) < Math.hypot(m[0] - mx, m[1] - my) ? q : m));
      p.points = G.simplify(P.map((q) => { let f = 0; while (f < 1 && !wet(c[0] + (q[0] - c[0]) * (f + 0.04), c[1] + (q[1] - c[1]) * (f + 0.04))) f += 0.04; f = Math.min(1, f); return [Math.round((c[0] + (q[0] - c[0]) * f) * 10) / 10, Math.round((c[1] + (q[1] - c[1]) * f) * 10) / 10]; }), 3);
    }
  };
  // the name of a sea or lake is written on open water, not in the middle of its outline, which may be land
  const TD = MA.townDraw, spots = new WeakMap(), nameAt = TD.polyName;
  const openWater = (p) => {
    let q = spots.get(p.points); if (q) return q; const xs = p.points.map((a) => a[0]), ys = p.points.map((a) => a[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), s = Math.max(8, Math.max(x1 - x0, y1 - y0) / 50), H = W.holesOf(p), wet = (x, y) => G.pointInPoly(x, y, p.points) && !H.some((r) => G.pointInPoly(x, y, r)); const nx = Math.ceil((x1 - x0) / s), ny = Math.ceil((y1 - y0) / s), g = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) g.push(wet(x0 + (i + 0.5) * s, y0 + (j + 0.5) * s));
    const run = (i, j, dx, dy) => { let k = 0; while (true) { const a = i + dx * (k + 1), b = j + dy * (k + 1); if (a < 0 || b < 0 || a >= nx || b >= ny || !g[b * nx + a]) return k; k++; } }; let best = null; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { if (!g[j * nx + i]) continue; const h = Math.min(run(i, j, 1, 0), run(i, j, -1, 0)), v = Math.min(run(i, j, 0, 1), run(i, j, 0, -1)), m = Math.min(h, v * 4); if (!best || m > best.m) best = { m, h, x: x0 + (i + 0.5) * s, y: y0 + (j + 0.5) * s }; }
    q = best ? { x: best.x, y: best.y, room: (best.h + 0.5) * s * 2 } : {}; spots.set(p.points, q); return q;
  };
  TD.polyName = (p, z) => { const n = nameAt(p, z); if (p.kind !== 'water' || !p.fromWorld || p.worldRiver || p.nm) return n; const q = openWater(p); return q.room ? { x: q.x, y: q.y, size: Math.max(8 / z, Math.min(n.size, q.room / Math.max(6, (p.name || '').length) * 1.5)) } : n; };
  // all: the plan's own shore is replaced and everything fitted to the new one. picture: what finds no place is left out
  W.lineUp = (world, stl, t, all, turn, picture) => {
    const land = all ? t.objects.filter((o) => o.kind === 'poi' && !o.lock && !W.townWaterAt(t, o.x, o.y)) : [];
    W.matchTown(world, stl, t, all); let spans = 0, docks = 0;
    for (const o of land) { if (!W.townWaterAt(t, o.x, o.y)) continue; find: for (let r = 10; r < 900; r += 12) for (let k = 0; k < 24; k++) { const x = Math.round(o.x + Math.cos(k * 0.2618) * r), y = Math.round(o.y + Math.sin(k * 0.2618) * r); if (x < 20 || y < 20 || x > t.W - 20 || y > t.H - 20 || W.townWaterAt(t, x, y)) continue; o.x = x; o.y = y; break find; } } // a place of interest that stood on land stays on land
    if (all) { const n = t.objects.length; t.objects = t.objects.filter((o) => !SPAN.test(o.type) || o.lock || lands(t, o)); spans = n - t.objects.length; W.stopAtShore(t); docks = W.moor(t, picture ? true : 'move'); if (!picture) W.landDistricts(t); }
    return Object.assign(W.unflood(t, stl, turn), { spans, docks });
  };
  const gen = MA.TownGen.generate;
  MA.TownGen.generate = function (...a) { const t = gen.apply(this, a); try { W.moor(t); if (t.waterSig) W.landDistricts(t); } catch (e) { console.error(e); } return t; };
})(window.MA);
