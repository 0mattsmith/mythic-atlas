/* D&D Map Builder - how high a bridge hangs, and the ramps that lead up to it
   Saved on a bridge (a marker on the map, a building on a plan) only once somebody changes it:
     tall          feet from the water to the deck. Without it: what its style always had, or level with the banks over a gorge
     rampA, rampB  'long' or 'spiral' for the end where its line starts and the end where it stops ('spiral' is one wide loop that passes under itself). Without it the app picks
     coastA, coastB  'hill' or 'cliff' where the coast rises at that end and takes part of the climb, so that the ramp has less to do.
     shareA, shareB  how much of the climb it takes, in percent. Without it half
   How high the land is comes from the map, for each side by itself, so an end on high ground may need a short ramp or none.
     H.look(w, m)      a bridge on the map:  { h, base, gorge, ends: [{ bank, rise, kind, want, room, line }] }, lengths and lines in cells
     H.plan(w, t, b)   a bridge on a plan:   the same, in feet of the plan
     H.draw            the ramps and the shadow, from above. js/crossings.js draws the bridge itself on top
   Loads after suspension.js and before crossings.js. */
'use strict';
(function (MA) {
  const U = MA.util, G = MA.geom, W = MA.Water, Links = MA.Links, h = MA.dom.h, SB = MA.Suspension, { cumLen, at, slice, nearestOn } = Links.poly, { stroke, offset } = Links.pen, { isRoad } = Links;
  const H = MA.BridgeHeight = {}, INK = '#2a1d10'; const app = () => MA.app;
  const FT = H.FT = 105, SLOPE = H.SLOPE = 6, MAX = H.MAX = 200, GORGE = 40, DEEP = 2.2, LEAST = 3, LOOP = 18, HILL = 8; // feet in a cell; feet of road for each foot up; the highest; banks this high make a gorge; how much deeper than its banks a gorge has cut itself; less than this needs no ramp; the least climb with room to pass under a loop; feet of land inland for each foot the coast has risen
  const CRAG = { mountains: 90, cliffs: 70, volcanic: 50, hills: 22 }, UP = 3; // feet a kind of land stands above the water in it, and feet for each step of height on the map
  const level = (w, p) => w.elev[U.clamp(Math.floor(p[1]), 0, w.H - 1) * w.W + U.clamp(Math.floor(p[0]), 0, w.W - 1)], crag = (w, p) => CRAG[(MA.TERRAIN[w.terrain[U.clamp(Math.floor(p[1]), 0, w.H - 1) * w.W + U.clamp(Math.floor(p[0]), 0, w.W - 1)]] || {}).key] || 0;
  const wet = (w, x, y) => (W ? W.shoreOf(w).wet(x, y) || !!W.riverAt(w, x, y) : Links.wet(w, x, y));
  // how high the land is at both ends of a line of cells, in feet above the lowest ground under it
  const banksOf = (w, l) => {
    const n = l.length - 1; let low = 1e9; for (let i = 0; i <= 12; i++) low = Math.min(low, level(w, l[Math.round(n * i / 12)])); low = Math.max(0, low);
    return [[l[0], l[Math.min(1, n)]], [l[n], l[Math.max(0, n - 1)]]].map(([p, q]) => { const d = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1, high = (far) => { const e = [p[0] + (p[0] - q[0]) / d * far, p[1] + (p[1] - q[1]) / d * far]; return Math.max(0, Math.round((level(w, e) - low) * UP + crag(w, e))); }; return Math.max(high(0.5), high(1.1)); });
  };
  const styleBase = (o) => { const f = Links.HEADROOM[o.style]; return f || 12; };
  // o: the bridge, banks: feet. How high it is, and how far each end has to climb
  const measure = (o, banks) => {
    const base = styleBase(o), gorge = Math.min(...banks) >= GORGE; if (gorge) banks = banks.map((b) => Math.round(b * DEEP)); const own = o.tall != null && o.tall !== '', old = o.clear != null && o.clear !== '';
    const tall = own ? U.clamp(+o.tall, 2, MAX) : old ? +o.clear : gorge ? Math.max(base, Math.min(MAX, ...banks)) : base;
    return { h: tall, base, gorge, own, ends: banks.map((bank) => { const rise = own ? Math.round(tall - Math.max(bank, base)) : 0; return { bank, rise: rise > LEAST ? rise : 0 }; }) };
  };
  // the ramp of one end. free(want): the line it can follow, from the bridge outwards
  const fill = (o, r, per, free, wide, bad) => { r.ends.forEach((e, i) => { const pick = o[i ? 'rampB' : 'rampA']; e.pick = /^(long|spiral)$/.test(pick) ? pick : ''; e.climb = e.rise; if (!e.rise) { e.kind = ''; return; } const coast = o[i ? 'coastB' : 'coastA'], share = o[i ? 'shareB' : 'shareA']; e.coast = coast === 'hill' || coast === 'cliff' ? coast : ''; e.share = share == null ? 50 : U.clamp(+share, 10, 100); e.up = e.coast ? Math.round(e.climb * e.share / 100) : 0; if (e.up && e.climb - e.up <= LEAST) e.up = e.climb; e.rise = e.climb - e.up;
    e.want = e.rise * SLOPE * per; const inland = e.up * HILL * per; e.all = free(i, e.want + inland); const c = cumLen(e.all), most = c[c.length - 1]; e.line = inland && e.want > 0 ? slice(e.all, c, 0, Math.min(e.want, most)) : e.all; e.room = Math.min(e.want, most);
    const land = () => { if (!e.up) return; e.flat = e.kind ? e.span : 0; e.fall = Math.max(e.up * 3 * per, Math.min(inland, most - e.flat)); const l = e.all, n = l.length - 1, d = Math.hypot(l[n][0] - l[n - 1][0], l[n][1] - l[n - 1][1]) || 1, more = e.flat + e.fall - most; if (more > 0) e.all = l.concat([[l[n][0] + (l[n][0] - l[n - 1][0]) / d * more, l[n][1] + (l[n][1] - l[n - 1][1]) / d * more]]); }; if (!e.rise) { e.kind = ''; land(); return; }
    e.auto = e.room >= e.want * 0.97 || e.rise < LOOP ? 'long' : 'spiral'; e.kind = (e.rise >= LOOP && e.pick) || e.auto; if (e.kind === 'spiral') loop(e, wide, bad); else e.span = Math.min(e.want, e.room); land(); }); return r; };
  // walk outwards along a line until something is in the way
  const walk = (pts, want, step, stop) => { const cu = cumLen(pts), L = cu[cu.length - 1], out = [pts[0].slice(0, 2)]; for (let s = step; ; s += step) { const q = Math.min(s, want, L), p = at(pts, cu, q); if (stop(p[0], p[1], q)) break; out.push([p[0], p[1]]); if (q >= want || q >= L) break; } if (out.length < 2) { const p = at(pts, cu, Math.min(step, L)); out.push([p[0], p[1]]); } return out; };
  const beyond = (line, i, far) => { const n = line.length - 1, a = i ? line[n] : line[0], b = i ? line[Math.max(0, n - 1)] : line[Math.min(1, n)], d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; return [[a[0], a[1]], [a[0] + (a[0] - b[0]) / d * far, a[1] + (a[1] - b[1]) / d * far]]; };
  // the rest of a road from where the bridge ends. pts and cum: the road, line: the bridge
  const rest = (pts, cum, line, i) => { const p = i ? line[line.length - 1] : line[0], e = i ? line[0] : line[line.length - 1], s = nearestOn(pts, cum, p[0], p[1]).s, o = [[p[0], p[1]]]; if (s > nearestOn(pts, cum, e[0], e[1]).s) { for (let k = 0; k < pts.length; k++) if (cum[k] > s + 1e-6) o.push(pts[k]); } else for (let k = pts.length - 1; k >= 0; k--) if (cum[k] < s - 1e-6) o.push(pts[k]); return o.length > 1 ? o : null; };

  // The line of a loop ramp. line: the road from the bridge outwards, R: radius of the loop, side: 1 or -1, tail: how far the ramp runs on after it.
  // Gives [x, y, share of the way down]. The painter of Vistas uses it too, in a thread that only knows MA.geom, so it needs nothing else
  G.rampLoop = (line, R, side, tail) => {
    const cu = [0]; for (let i = 1; i < line.length; i++) cu.push(cu[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])); const n = line.length - 1, L = cu[n];
    const on = (s, d) => { let i = 1; while (i < n && cu[i] < s) i++; const a = line[i - 1], b = line[i], l = cu[i] - cu[i - 1] || 1, f = (s - cu[i - 1]) / l, x = (b[0] - a[0]) / l, y = (b[1] - a[1]) / l; return [a[0] + (b[0] - a[0]) * f - y * d, a[1] + (b[1] - a[1]) * f + x * d]; };
    const A = 0.56, S = Math.sin(A), C = Math.cos(A), T = S / C, s0 = R * 0.62, Q = [], put = (x, y) => Q.push(on(x, y * side)); // A: how steeply the two legs cross
    for (let i = 0; i < 5; i++) put(s0 * i / 5, 0); for (let i = 0; i <= 6; i++) { const a = A * i / 6; put(s0 + R * Math.sin(a), R * (1 - Math.cos(a))); }
    const X = s0 + R * S, Y = R * (1 - C), my = Y + R / C, from = -Math.PI / 2 + A, turn = Math.PI + 2 * A; for (let i = 1; i <= 4; i++) put(X + R * T * C * i / 5, Y + R * T * S * i / 5);
    for (let i = 0; i <= 40; i++) { const a = from + turn * i / 40; put(X + R * Math.cos(a), my + R * Math.sin(a)); } for (let i = 4; i >= 1; i--) put(X - R * T * C * i / 5, Y + R * T * S * i / 5);
    for (let i = 6; i >= 0; i--) { const a = A * i / 6; put(X + R * S - R * Math.sin(a), R * (1 - Math.cos(a))); } for (let i = 1; i <= 8; i++) put(X + R * S + tail * i / 8, 0);
    let sum = 0; const at = [0]; for (let i = 1; i < Q.length; i++) at.push(sum += Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1])); return Q.map((p, i) => [p[0], p[1], at[i] / (sum || 1)]);
  };
  // how big the loop is, and on which side of the road it has the most room. wide: the road, bad(x, y): something stands there
  const loop = (e, wide, bad) => { const lead = 0.62 + 2 * Math.sin(0.56); e.R = Math.max(wide * 1.75, Math.min(e.want / SLOPE * 0.68, e.room / (lead + 0.7))); e.tail = U.clamp(e.room - lead * e.R, e.R * 0.5, e.R * 1.6); e.span = lead * e.R + e.tail; const cost = [1, -1].map((s) => G.rampLoop(e.line, e.R, s, e.tail).reduce((n, p) => n + (bad(p[0], p[1]) ? 1 : 0), 0)); e.side = cost[1] < cost[0] ? -1 : 1; };

  const kept = new WeakMap();
  H.look = (w, m) => {
    const key = [m.x, m.y, m.angle, m.length, m.width, m.on, m.style, m.tall, m.clear, m.rampA, m.rampB, m.coastA, m.coastB, m.shareA, m.shareB, (app() && app()._miniVersion) || 0].join(), had = kept.get(m); if (had && had.key === key && had.w === w) return had.r;
    const line = MA.Crossings.lineOf(w, m), r = measure(m, banksOf(w, line)); kept.set(m, { key, w, r });
    if (r.ends.some((e) => e.rise)) { const g = MA.Crossings.shapeOf(w, m), c = g.curved && g.c, mine = c ? c.road : w.lines.find((l) => l.id === m.on);
      const others = w.lines.filter((l) => isRoad(l) && l !== mine && l.points.length > 1).map((l) => MA.draw.smoothPts(l.points));
      fill(m, r, 1 / FT, (i, want) => { const l = (c && rest(c.pts, c.cum, line, i)) || beyond(line, i, c ? 0.05 : want), near = others.filter((p) => p.some((q) => Math.hypot(q[0] - l[0][0], q[1] - l[0][1]) < want + 4)); return walk(l, want, 0.1, (x, y, s) => (s > 0.25 && wet(w, x, y)) || w.settlements.some((t) => Math.hypot(t.x - x, t.y - y) < 0.45) || (!!mine && near.some((p) => G.distToPolyline(x, y, p) < 0.1))); }, 20 / FT, (x, y) => wet(w, x, y) || w.settlements.some((t) => Math.hypot(t.x - x, t.y - y) < 0.45) || others.some((p) => G.distToPolyline(x, y, p) < 0.12)); }
    return r;
  };
  H.height = (w, m) => (m.tall != null && m.tall !== '' ? U.clamp(+m.tall, 2, MAX) : m.clear != null && m.clear !== '' ? +m.clear : !w || !w.markers.includes(m) ? styleBase(m) : H.look(w, m).h);
  // boats fit under what the bridge clears
  Links.headroom = (m) => { try { return H.height(app() && app().world, m); } catch (e) { return styleBase(m); } };

  const stlOf = (w, t) => { const ed = app() && app().ed; return ed && ed.kind === 'town' && ed.town === t ? ed.stl : w && w.settlements.find((s) => s.townId === t.id || (w.towns && w.towns[s.townId] === t)); };
  const planKept = new WeakMap();
  H.plan = (w, t, b) => {
    const key = [b.x, b.y, b.rot, b.w, b.h, b.style, b.tall, b.clear, b.rampA, b.rampB, b.coastA, b.coastB, b.shareA, b.shareB, b.cutOf, (app() && app()._miniVersion) || 0].join(), had = planKept.get(b); if (had && had.key === key) return had.r;
    const line = MA.Crossings.planLine(w, t, b), s = stlOf(w, t), F = s && MA.ThroughRoads.frame(w, s, t), r = measure(b, F ? banksOf(w, line.pts.map((p) => F.toCell(p[0], p[1]))) : [0, 0]); r.line = line.pts; planKept.set(b, { key, r });
    if (r.ends.some((e) => e.rise)) { const others = t.lines.filter((l) => (MA.TOWN_LINES[l.kind] || {}).group === 'roads' && (!line.road || l !== line.road.l) && l.points.length > 1).map((l) => [G.curvePts ? G.curvePts(l.points, l.closed) : l.points, (l.width || 8) * 0.5]);
      fill(b, r, 1, (i, want) => walk((line.road && rest(line.road.p, line.road.cu, line.pts, i)) || beyond(line.pts, i, line.road ? 5 : want), want, 6, (x, y, d) => (d > 14 && line.wet(x, y)) || x < 0 || y < 0 || x > t.W || y > t.H || (!!line.road && others.some(([p, q]) => G.distToPolyline(x, y, p) < q))), Math.min(b.w, b.h) * 0.86, (x, y) => line.wet(x, y) || x < 0 || y < 0 || x > t.W || y > t.H || others.some(([p, q]) => G.distToPolyline(x, y, p) < q) || t.objects.some((q) => q !== b && q.kind === 'building' && Math.hypot(q.x - x, q.y - y) < Math.max(q.w, q.h) * 0.5 + 8)); }
    return r;
  };
  // a plan takes over what the map's bridge has, until somebody changes it on the plan
  const sig = (o) => { const f = (l) => l.map((v) => (v == null ? '' : v)).join(), c = f([o.coastA, o.coastB, o.shareA, o.shareB]); return f([o.tall, o.rampA, o.rampB]) + (c === ',,,' ? '' : '|' + c); };
  H.sync = (w, m, o, F) => {
    if (m.type !== 'bridge' || o.type !== 'bridge') return 0; const now = sig(o); if (now !== (o.tallWas || ',,')) return 0;
    const l = MA.Crossings.lineOf(w, m), p = F.toTown(l[0][0], l[0][1]), q = F.toTown(l[l.length - 1][0], l[l.length - 1][1]), a = MA.Crossings.longOf(o), same = (q[0] - p[0]) * Math.cos(a) + (q[1] - p[1]) * Math.sin(a) > 0, v = { tall: m.tall }; for (const k of ['ramp', 'coast', 'share']) { const [a, b] = same || o.cutOf ? 'AB' : 'BA'; v[k + 'A'] = m[k + a]; v[k + 'B'] = m[k + b]; } if (sig(v) === now) return 0;
    for (const k in v) if (v[k] == null || v[k] === '') delete o[k]; else o[k] = v[k]; o.tallWas = sig(o); return 1;
  };

  // ---------------------------------------------------------------- from above
  const STONE = ['#a99f8c', '#8d8473'], WOOD = ['#7d5a36', '#5f4226'], cols = (style) => { const k = SB.KINDS[style]; return style === 'stone' ? STONE : !k || style === 'sus_wood' ? WOOD : [k.tower, U.shade(k.tower, -0.2)]; };
  const deckOf = (o) => o.tint || (SB.KINDS[o.style] || {}).deck || (o.style === 'stone' ? '#b3aa98' : o.style === 'rope' ? '#b08a5a' : '#96724a');
  const poly = (ctx, pts, fill, line, lw) => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); if (line) { ctx.strokeStyle = line; ctx.lineWidth = lw; ctx.stroke(); } };
  const SUN = Math.SQRT1_2; // shadows fall to the lower right
  const longRamp = (ctx, o, e, u) => {
    const { w, px } = o, cu = cumLen(e.line), L = cu[cu.length - 1], n = U.clamp(Math.round(L / (w * 0.35)), 6, 60), k = U.clamp(e.rise * u * 0.5, w * 0.24, w * 0.85), P = [], [c1, c2] = cols(o.style), lw = Math.max(0.8 * px, w * 0.05); if (!(L > 0)) return;
    for (let i = 0; i <= n; i++) { const q = at(e.line, cu, L * i / n); P.push([q[0], q[1], -Math.sin(q[2]), Math.cos(q[2]), 1 - i / n]); }
    const side = (f, more) => P.map((p) => { const d = f * (w / 2 + more * k * p[4]); return [p[0] + p[2] * d, p[1] + p[3] * d]; }), fall = Math.min(e.rise * u * 0.6, w * 1.6);
    poly(ctx, side(-1, 0.6).concat(side(1, 0.6).reverse()).map((p, i) => { const q = P[i <= n ? i : 2 * n + 1 - i][4] * fall * SUN; return [p[0] + q, p[1] + q]; }), 'rgba(35,26,12,0.26)');
    for (const f of [-1, 1]) { const a = side(f, 0), b = side(f, 1); poly(ctx, a.concat(b.slice().reverse()), c1, INK, lw); if (w > 4 * px) { ctx.beginPath(); for (let i = 0; i < n; i++) if (P[i][4] * k > 1.5 * px) { ctx.moveTo(a[i][0], a[i][1]); ctx.lineTo(b[i][0], b[i][1]); } ctx.strokeStyle = c2; ctx.lineWidth = Math.max(0.8 * px, w * 0.07); ctx.stroke(); } }
    const mid = P.map((p) => [p[0], p[1]]); if (!o.paved) { stroke(ctx, mid, deckOf(o), w); if (w > 5 * px) stroke(ctx, mid, 'rgba(45,30,14,0.3)', w * 0.94, [Math.max(0.7 * px, w * 0.05), w * 0.24]); }
    for (const f of [-1, 1]) { const a = side(f, 0); stroke(ctx, a, INK, Math.max(1.6 * px, w * 0.17)); stroke(ctx, a, o.style === 'stone' ? o.tint || '#dedace' : U.shade(c1, 0.18), Math.max(0.9 * px, w * 0.1)); }
  };
  // one wide loop: off the bridge, round, under itself, and down to the road
  const loopRamp = (ctx, o, e, u) => {
    const { w, px } = o, P = G.rampLoop(e.line, Math.max(e.R, w * 1.75), e.side, e.tail), n = P.length - 1, [c1, c2] = cols(o.style), lw = Math.max(0.8 * px, w * 0.05), fall = Math.min(e.rise * u * 0.6, w * 1.6) * SUN, deck = deckOf(o), top = deck.startsWith('#') ? deck : '#b3aa98', cut = 10;
    const shadow = P.map((p) => [p[0] + fall * (1 - p[2]), p[1] + fall * (1 - p[2])]); stroke(ctx, shadow, 'rgba(35,26,12,0.24)', w * 1.2);
    for (let i = cut - 1; i >= 0; i--) { // from the foot up, so that the top lies over the road it crosses
      const q = P.slice(Math.floor(n * i / cut), Math.min(n, Math.ceil(n * (i + 1) / cut)) + 1), wall = Math.min(w * 0.3, Math.max(w * 0.1, 1.5 * px)); if (i === 1) stroke(ctx, P.slice(0, Math.ceil(n * 0.24)).map((p) => [p[0] + fall * 0.45, p[1] + fall * 0.45]), 'rgba(30,22,10,0.3)', w * 1.1);
      stroke(ctx, q, INK, w + wall * 2 + lw * 2); stroke(ctx, q, i < cut / 2 ? U.shade(c1, 0.16) : c1, w + wall * 2); stroke(ctx, q, c2, w + lw); stroke(ctx, q, U.shade(top, 0.05 - 0.12 * i / cut), w * 0.94); if (w > 5 * px) stroke(ctx, q, 'rgba(45,30,14,0.28)', w * 0.9, [Math.max(0.6 * px, w * 0.05), w * 0.24]); }
  };
  // the coast that rises towards the bridge: shaded and hatched like a hill on an old map, with a hill or a cliff down to the shore. Nothing is drawn on water
  const coastOf = (e, w, u, wet) => {
    const line = e.all, cu = cumLen(line), L = Math.min(cu[cu.length - 1], e.flat + e.fall), S = U.clamp(e.up * u * 2.4, w * 1.3, w * 4.5) + (e.kind === 'spiral' ? e.R * 1.6 : 0), n = U.clamp(Math.round(L / (w * 0.3)), 14, 70), sides = [], shore = []; if (!(L > 0)) return null;
    for (const f of [-1, 1]) { const R = []; for (let i = 0; i <= n; i++) { const s = L * i / n, p = at(line, cu, s), nx = -Math.sin(p[2]) * f, ny = Math.cos(p[2]) * f, t = U.clamp((s - e.flat) / (e.fall || 1), 0, 1), up = 1 - t * t * (3 - 2 * t), far = S * Math.sqrt(up) * (0.88 + 0.24 * U.hash2(i, f + 2, 7)); let dry = 0; for (let k = 1; k <= 5; k++) { const d = w * 0.5 + far * k / 5; if (wet(p[0] + nx * d, p[1] + ny * d)) break; dry = k / 5; } R.push([p[0], p[1], nx, ny, up, far * dry]); } sides.push(R);
      // the edge of the water on this side of the bridge's end
      const a = at(line, cu, 0), dx = Math.cos(a[2]), dy = Math.sin(a[2]), step = w * 0.12, run = []; for (let k = 0; k <= 12; k++) { const l = w * 0.62 + S * 0.95 * k / 12, x = a[0] - dy * f * l, y = a[1] + dx * f * l; let d = 0, i = 0; if (wet(x, y)) while (i++ < 40 && wet(x + dx * d, y + dy * d)) d += step; else { while (i++ < 40 && !wet(x + dx * (d - step), y + dy * (d - step))) d -= step; } if (i >= 40) break; run.push([x + dx * d, y + dy * d, dx, dy, 1 - k / 13]); } if (run.length > 2) shore.push(run); }
    return { sides, shore, S };
  };
  const coast = (ctx, o, e, u, wet) => {
    const { w, px } = o, key = [Math.round(w * 1e4), u].join(); if (!e.hill || e.hill.key !== key) e.hill = Object.assign({ key }, coastOf(e, w, u, wet)); const q = e.hill; if (!q.sides) return;
    for (const R of q.sides) for (let b = 0; b < 4; b++) { const k = 1 - b * 0.22, mid = R[Math.floor(R.length / 4)], lit = (mid[2] + mid[3]) * SUN, edge = R.map((p) => [p[0] + p[2] * (w * 0.55 + p[5] * k), p[1] + p[3] * (w * 0.55 + p[5] * k)]), foot = R.map((p) => [p[0] + p[2] * w * 0.55, p[1] + p[3] * w * 0.55]).reverse(); poly(ctx, edge.concat(foot), lit > 0 ? `rgba(52,38,14,${(0.05 + 0.07 * lit).toFixed(3)})` : `rgba(255,247,214,${(0.05 - 0.08 * lit).toFixed(3)})`); }
    ctx.lineCap = 'round'; ctx.beginPath(); for (const R of q.sides) R.forEach((p, i) => { if (p[5] < 2 * px || p[4] < 0.04) return; const a = w * 0.55 + p[5] * (i % 2 ? 0.3 : 0.45), b = w * 0.55 + p[5] * (i % 2 ? 0.78 : 0.96); ctx.moveTo(p[0] + p[2] * a, p[1] + p[3] * a); ctx.lineTo(p[0] + p[2] * b, p[1] + p[3] * b); }); ctx.strokeStyle = 'rgba(66,48,20,0.42)'; ctx.lineWidth = Math.max(0.8 * px, w * 0.04); ctx.stroke();
    const cliff = e.coast === 'cliff', H = U.clamp(e.up * u * (cliff ? 0.7 : 1.5), w * (cliff ? 0.3 : 0.55), w * (cliff ? 1 : 2));
    for (const run of q.shore) { const top = run.map((p, i) => { const d = H * Math.sqrt(p[4]) * (0.85 + 0.3 * U.hash2(i, 5, 3)); return [p[0] + p[2] * d, p[1] + p[3] * d]; }), cu = cumLen(run), ct = cumLen(top), L = cu[cu.length - 1], Lt = ct[ct.length - 1], n = U.clamp(Math.round(L / Math.max(w * 0.16, 2.5 * px)), 6, 60);
      if (cliff) { poly(ctx, run.map((p) => [p[0], p[1]]).concat(top.slice().reverse()), '#8f8371'); stroke(ctx, top, 'rgba(255,248,222,0.55)', Math.max(px, w * 0.07)); }
      ctx.beginPath(); for (let i = 0; i <= n; i++) { const a = at(run, cu, L * i / n), b = at(top, ct, Lt * i / n), k = cliff ? 0.55 + 0.45 * U.hash2(i, 1, 9) : i % 2 ? 0.6 : 0.95; ctx.moveTo(b[0], b[1]); ctx.lineTo(b[0] + (a[0] - b[0]) * k, b[1] + (a[1] - b[1]) * k); } ctx.strokeStyle = cliff ? 'rgba(48,36,22,0.75)' : 'rgba(66,48,20,0.5)'; ctx.lineWidth = Math.max(0.8 * px, w * 0.045); ctx.stroke();
      if (cliff) stroke(ctx, run.map((p) => [p[0], p[1]]), INK, Math.max(1.2 * px, w * 0.07)); }
  };
  // o: as X.drawBridge gets it. u: units of the drawing in a foot. fall(line, width): draws the part of a line that lies on water, as shadow. wet(x, y): is there water
  H.draw = (ctx, o, r, u, fall, wet) => {
    const up = r.h - r.base; if (up > LEAST) { const d = Math.min(r.h * u * 0.6, o.w * 2.4) * SUN + o.w * 0.12; fall(o.pts.map((p) => [p[0] + d, p[1] + d]), o.w * 1.12); }
    ctx.save(); ctx.lineJoin = 'round'; for (const e of r.ends) if (e.up) coast(ctx, o, e, u, wet); for (const e of r.ends) if (e.kind === 'long') longRamp(ctx, o, e, u); else if (e.kind === 'spiral') loopRamp(ctx, o, e, u); ctx.restore();
  };

  // what a Vista needs, or null for a bridge at its usual height. k: units of the picture in the unit r is in, f: units in a foot.
  // lift: how far the deck is above where it usually lies, at each end. rock: how much higher the land stands there
  H.vista = (r, k, f, flat) => { if (r.h - r.base <= LEAST && (flat || !r.gorge)) return null; const ends = r.ends.map((e) => ({ kind: e.kind || '', rise: e.rise * f, len: e.kind ? e.span * k : 0, ...(e.kind === 'spiral' ? { R: e.R * k, side: e.side, tail: e.tail * k } : {}), ...(e.up ? { coast: { kind: e.coast, h: e.up * f, flat: e.flat * k, fall: e.fall * k } } : {}), rock: flat ? 0 : Math.max(0, Math.min(r.h, e.bank) - r.base) * f })); const lift = ends.map((e) => (flat ? e.climb || 0 : (r.h - r.base) * f)); return Math.max(...lift) > 2 || (r.gorge && !flat) ? { lift, ends, ...(r.gorge && !flat ? { gorge: r.ends.map((e) => e.bank * f) } : {}) } : null; };

  // ---------------------------------------------------------------- the side panel, for the map and for plans
  const WAY = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
  H.sides = (line) => { const a = line[0], b = line[line.length - 1], q = Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) / (Math.PI / 4)); return [WAY[(q + 12) % 8], WAY[(q + 8) % 8]]; };
  const NAME = { long: 'Long ramp', spiral: 'Loop ramp' };
  const boats = (v) => (v < 4 ? 'no boats' : v < 9 ? 'rowing boats' : v < 40 ? 'barges' : 'sailing ships');
  // plan: the town it stands in, or nothing on the map. changed: called after every change
  H.panel = (w, o, plan, changed) => {
    const now = () => (plan ? H.plan(w, plan, o) : H.look(w, o)), box = h('div', { class: 'bh-box' }), low = h('div', {}), per = plan ? 1 : FT; const r0 = now(), sides = H.sides(plan ? r0.line : MA.Crossings.lineOf(w, o));
    const fresh = () => { changed(); draw(); }; const set = (x, k, v) => { if (v) x[k] = v; else delete x[k]; };
    const draw = () => { const r = now(); low.textContent = ''; const F = [];
      r.ends.forEach((e, i) => { const X = i ? 'B' : 'A'; if (e.climb) { F.push({ k: 'coast' + X, label: `Coast at the ${sides[i]} end`, type: 'select', opts: [['', 'As it is'], ['hill', 'Rises, with a steep hill to the shore'], ['cliff', 'Rises, with a cliff at the shore']], get: (x) => x['coast' + X] || '', set: (x, v) => { set(x, 'coast' + X, v); if (!v) delete x['share' + X]; } });
        if (e.coast) F.push({ k: 'share' + X, label: `How much of the climb the ${sides[i]} coast takes`, type: 'range', min: 10, max: 100, step: 5, get: () => e.share, set: (x, v) => { x['share' + X] = +v; }, fmt: (v) => `${v}%: ${Math.round(e.climb * v / 100)} of ${e.climb} ft`, slow: true }); }
        if (e.rise) F.push({ k: i ? 'rampB' : 'rampA', label: `Way up at the ${sides[i]} end`, type: 'select', opts: [['', `Best fit (${NAME[e.auto].toLowerCase()})`], ['long', NAME.long]].concat(e.rise >= LOOP ? [['spiral', NAME.spiral]] : []), get: (x) => x[i ? 'rampB' : 'rampA'] || '', set: (x, v) => set(x, i ? 'rampB' : 'rampA', v) }); });
      if (F.length) low.appendChild(MA.ui.form(o, F, fresh));
      const say = r.ends.map((e, i) => { const land = e.bank > 5 ? `land about ${e.bank} ft above the water` : 'low land', S = sides[i][0].toUpperCase() + sides[i].slice(1); if (!e.climb) return r.own && r.h > r.base ? `${S} end: ${land}, so it needs no ramp.` : ''; const tight = e.kind === 'long' && e.room < e.want * 0.97, first = e.up ? `the coast rises ${e.up} ft` : ''; if (!e.rise) return `${S} end: ${land}. ${first[0].toUpperCase() + first.slice(1)}, all the way to the bridge, so it needs no ramp.`; return `${S} end: ${land}, so ${first ? first + ' and ' : ''}the road climbs ${first ? 'the other ' : ''}${e.rise} ft${e.kind !== 'spiral' ? ` over ${Math.round(Math.min(e.want, e.room) * per / 5) * 5} ft` : ' in one wide loop that passes under itself'}.${tight ? ' There is little room here, so it is steep.' + (e.rise >= LOOP ? ' A loop ramp would be gentler.' : '') : ''}`; }).filter(Boolean);
      if (r.gorge && !r.own) say.unshift('It crosses a gorge, so it is level with the banks.'); for (const q of say) low.appendChild(h('p', { class: 'hint' }, q));
      if (r.own) low.appendChild(MA.ui.buttons([{ label: 'Back to its usual height', action: () => { const ed = app().ed; ed.checkpoint(); for (const k of ['tall', 'rampA', 'rampB', 'coastA', 'coastB', 'shareA', 'shareB']) delete o[k]; changed(); MA.ui.refreshPanel(); } }])); };
    box.appendChild(MA.ui.form(o, [{ k: 'tall', label: 'Height above the water', type: 'range', min: 2, max: MAX, step: 1, get: () => now().h, set: (x, v) => { x.tall = +v; delete x.clear; }, fmt: (v) => `${v} ft: ${boats(v)}` }], fresh)); box.appendChild(low); draw(); return box;
  };
})(window.MA);
