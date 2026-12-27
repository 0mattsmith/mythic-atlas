/* D&D Map Builder - how high a bridge hangs, and the ramps that lead up to it
   Saved on a bridge (a marker on the map, a building on a plan) only once somebody changes it:
     tall          feet from the water to the deck. Without it: what its style always had, or level with the banks over a gorge
     rampA, rampB  'long' or 'spiral' for the end where its line starts and the end where it stops. Without it the app picks
   How high the land is comes from the map, for each side by itself, so an end on high ground may need a short ramp or none.
     H.look(w, m)      a bridge on the map:  { h, base, gorge, ends: [{ bank, rise, kind, want, room, line }] }, lengths and lines in cells
     H.plan(w, t, b)   a bridge on a plan:   the same, in feet of the plan
     H.draw            the ramps and the shadow, from above. js/crossings.js draws the bridge itself on top
   Loads after suspension.js and before crossings.js. */
'use strict';
(function (MA) {
  const U = MA.util, G = MA.geom, W = MA.Water, Links = MA.Links, h = MA.dom.h, SB = MA.Suspension, { cumLen, at, nearestOn } = Links.poly, { stroke, offset } = Links.pen, { isRoad } = Links;
  const H = MA.BridgeHeight = {}, INK = '#2a1d10'; const app = () => MA.app;
  const FT = H.FT = 105, SLOPE = H.SLOPE = 6, MAX = H.MAX = 200, GORGE = 40, LEAST = 3; // feet in a cell; feet of road for each foot up; the highest; banks this high make a gorge; less than this needs no ramp
  const CRAG = { mountains: 90, cliffs: 70, volcanic: 50, hills: 22 }, UP = 3; // feet a kind of land stands above the water in it, and feet for each step of height on the map
  const level = (w, p) => w.elev[U.clamp(Math.floor(p[1]), 0, w.H - 1) * w.W + U.clamp(Math.floor(p[0]), 0, w.W - 1)], crag = (w, p) => CRAG[(MA.TERRAIN[w.terrain[U.clamp(Math.floor(p[1]), 0, w.H - 1) * w.W + U.clamp(Math.floor(p[0]), 0, w.W - 1)]] || {}).key] || 0;
  const wet = (w, x, y) => (W ? W.shoreOf(w).wet(x, y) || !!W.riverAt(w, x, y) : Links.wet(w, x, y));
  // how high the land is at both ends of a line of cells, in feet above the lowest ground under it
  const banksOf = (w, l) => {
    const n = l.length - 1; let low = 1e9; for (let i = 0; i <= 12; i++) low = Math.min(low, level(w, l[Math.round(n * i / 12)])); low = Math.max(0, low);
    return [[l[0], l[Math.min(1, n)]], [l[n], l[Math.max(0, n - 1)]]].map(([p, q]) => { const d = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1, e = [p[0] + (p[0] - q[0]) / d * 0.5, p[1] + (p[1] - q[1]) / d * 0.5]; return Math.max(0, Math.round((level(w, e) - low) * UP + crag(w, e))); });
  };
  const styleBase = (o) => { const f = Links.HEADROOM[o.style]; return f || 12; };
  // o: the bridge, banks: feet. How high it is, and how far each end has to climb
  const measure = (o, banks) => {
    const base = styleBase(o), gorge = Math.min(...banks) >= GORGE, own = o.tall != null && o.tall !== '', old = o.clear != null && o.clear !== '';
    const tall = own ? U.clamp(+o.tall, 2, MAX) : old ? +o.clear : gorge ? Math.max(base, Math.min(MAX, ...banks)) : base;
    return { h: tall, base, gorge, own, ends: banks.map((bank) => { const rise = own ? Math.round(tall - Math.max(bank, base)) : 0; return { bank, rise: rise > LEAST ? rise : 0 }; }) };
  };
  // the ramp of one end. free(want): the line it can follow, from the bridge outwards
  const fill = (o, r, per, free) => { r.ends.forEach((e, i) => { const pick = o[i ? 'rampB' : 'rampA']; e.pick = pick === 'long' || pick === 'spiral' ? pick : ''; if (!e.rise) { e.kind = ''; return; } e.want = e.rise * SLOPE * per; e.line = free(i, e.want); const c = cumLen(e.line); e.room = c[c.length - 1]; e.auto = e.room >= e.want * 0.97 ? 'long' : 'spiral'; e.kind = e.pick || e.auto; }); return r; };
  // walk outwards along a line until something is in the way
  const walk = (pts, want, step, stop) => { const cu = cumLen(pts), L = cu[cu.length - 1], out = [pts[0].slice(0, 2)]; for (let s = step; ; s += step) { const q = Math.min(s, want, L), p = at(pts, cu, q); if (stop(p[0], p[1], q)) break; out.push([p[0], p[1]]); if (q >= want || q >= L) break; } if (out.length < 2) { const p = at(pts, cu, Math.min(step, L)); out.push([p[0], p[1]]); } return out; };
  const beyond = (line, i, far) => { const n = line.length - 1, a = i ? line[n] : line[0], b = i ? line[Math.max(0, n - 1)] : line[Math.min(1, n)], d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; return [[a[0], a[1]], [a[0] + (a[0] - b[0]) / d * far, a[1] + (a[1] - b[1]) / d * far]]; };
  // the rest of a road from where the bridge ends. pts and cum: the road, line: the bridge
  const rest = (pts, cum, line, i) => { const p = i ? line[line.length - 1] : line[0], e = i ? line[0] : line[line.length - 1], s = nearestOn(pts, cum, p[0], p[1]).s, o = [[p[0], p[1]]]; if (s > nearestOn(pts, cum, e[0], e[1]).s) { for (let k = 0; k < pts.length; k++) if (cum[k] > s + 1e-6) o.push(pts[k]); } else for (let k = pts.length - 1; k >= 0; k--) if (cum[k] < s - 1e-6) o.push(pts[k]); return o.length > 1 ? o : null; };

  const kept = new WeakMap();
  H.look = (w, m) => {
    const key = [m.x, m.y, m.angle, m.length, m.width, m.on, m.style, m.tall, m.clear, m.rampA, m.rampB, (app() && app()._miniVersion) || 0].join(), had = kept.get(m); if (had && had.key === key && had.w === w) return had.r;
    const line = MA.Crossings.lineOf(w, m), r = measure(m, banksOf(w, line)); kept.set(m, { key, w, r });
    if (r.ends.some((e) => e.rise)) { const g = MA.Crossings.shapeOf(w, m), c = g.curved && g.c, mine = c ? c.road : w.lines.find((l) => l.id === m.on);
      const others = w.lines.filter((l) => isRoad(l) && l !== mine && l.points.length > 1).map((l) => MA.draw.smoothPts(l.points));
      fill(m, r, 1 / FT, (i, want) => { const l = (c && rest(c.pts, c.cum, line, i)) || beyond(line, i, c ? 0.05 : want), near = others.filter((p) => p.some((q) => Math.hypot(q[0] - l[0][0], q[1] - l[0][1]) < want + 4)); return walk(l, want, 0.1, (x, y, s) => (s > 0.25 && wet(w, x, y)) || w.settlements.some((t) => Math.hypot(t.x - x, t.y - y) < 0.45) || (!!mine && near.some((p) => G.distToPolyline(x, y, p) < 0.1))); }); }
    return r;
  };
  H.height = (w, m) => (m.tall != null && m.tall !== '' ? U.clamp(+m.tall, 2, MAX) : m.clear != null && m.clear !== '' ? +m.clear : !w || !w.markers.includes(m) ? styleBase(m) : H.look(w, m).h);
  // boats fit under what the bridge clears
  Links.headroom = (m) => { try { return H.height(app() && app().world, m); } catch (e) { return styleBase(m); } };

  const stlOf = (w, t) => { const ed = app() && app().ed; return ed && ed.kind === 'town' && ed.town === t ? ed.stl : w && w.settlements.find((s) => s.townId === t.id || (w.towns && w.towns[s.townId] === t)); };
  const planKept = new WeakMap();
  H.plan = (w, t, b) => {
    const key = [b.x, b.y, b.rot, b.w, b.h, b.style, b.tall, b.clear, b.rampA, b.rampB, b.cutOf, (app() && app()._miniVersion) || 0].join(), had = planKept.get(b); if (had && had.key === key) return had.r;
    const line = MA.Crossings.planLine(w, t, b), s = stlOf(w, t), F = s && MA.ThroughRoads.frame(w, s, t), r = measure(b, F ? banksOf(w, line.pts.map((p) => F.toCell(p[0], p[1]))) : [0, 0]); r.line = line.pts; planKept.set(b, { key, r });
    if (r.ends.some((e) => e.rise)) { const others = t.lines.filter((l) => (MA.TOWN_LINES[l.kind] || {}).group === 'roads' && (!line.road || l !== line.road.l) && l.points.length > 1).map((l) => [G.curvePts ? G.curvePts(l.points, l.closed) : l.points, (l.width || 8) * 0.5]);
      fill(b, r, 1, (i, want) => walk((line.road && rest(line.road.p, line.road.cu, line.pts, i)) || beyond(line.pts, i, line.road ? 5 : want), want, 6, (x, y, d) => (d > 14 && line.wet(x, y)) || x < 0 || y < 0 || x > t.W || y > t.H || (!!line.road && others.some(([p, q]) => G.distToPolyline(x, y, p) < q)))); }
    return r;
  };
  // a plan takes over what the map's bridge has, until somebody changes it on the plan
  const sig = (o) => [o.tall, o.rampA, o.rampB].map((v) => (v == null ? '' : v)).join();
  H.sync = (w, m, o, F) => {
    if (m.type !== 'bridge' || o.type !== 'bridge') return 0; const now = sig(o); if (now !== (o.tallWas || ',,')) return 0;
    const l = MA.Crossings.lineOf(w, m), p = F.toTown(l[0][0], l[0][1]), q = F.toTown(l[l.length - 1][0], l[l.length - 1][1]), a = MA.Crossings.longOf(o), same = (q[0] - p[0]) * Math.cos(a) + (q[1] - p[1]) * Math.sin(a) > 0, v = { tall: m.tall, rampA: same || o.cutOf ? m.rampA : m.rampB, rampB: same || o.cutOf ? m.rampB : m.rampA }; if (sig(v) === now) return 0;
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
  // a round ramp that winds up beside the end of the bridge, widest at the foot
  H.turns = (rise) => U.clamp(rise / 38, 1.15, 2.6);
  H.radius = (w, rise) => w * (0.95 + 0.62 * H.turns(rise));
  const spiralRamp = (ctx, o, e, u) => {
    const { w, px } = o, a = e.line[0], b = e.line[1], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, dx = (b[0] - a[0]) / d, dy = (b[1] - a[1]) / d, R = H.radius(w, e.rise), T = H.turns(e.rise), C = [a[0] + dx * R * 0.92, a[1] + dy * R * 0.92], [c1, c2] = cols(o.style), lw = Math.max(0.8 * px, w * 0.05), fall = Math.min(e.rise * u * 0.6, w * 1.8) * SUN;
    const disc = (x, y, r, col, line) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = col; ctx.fill(); if (line) { ctx.strokeStyle = INK; ctx.lineWidth = lw; ctx.stroke(); } };
    disc(C[0] + fall, C[1] + fall, R * 0.92, 'rgba(35,26,12,0.28)'); disc(C[0], C[1], R, c2, true);
    const from = Math.atan2(dy, dx), band = w * 0.58, S = [], N = Math.round(T * 40); for (let i = 0; i <= N; i++) { const t = i / N, r = (R - band * 0.6) * (1 - t) + band * 0.35 * t, q = from + t * T * 6.2832; S.push([C[0] + Math.cos(q) * r, C[1] + Math.sin(q) * r]); }
    const deck = deckOf(o), out = [S[N], [C[0] - dx * R * 0.3, C[1] - dy * R * 0.3], [a[0] - dx * w * 0.1, a[1] - dy * w * 0.1]], cut = 6; // from the foot up, a little lighter at each step
    for (let i = 0; i < cut; i++) { const q = S.slice(Math.floor(N * i / cut), Math.floor(N * (i + 1) / cut) + 1); stroke(ctx, q, INK, band + lw * 2); stroke(ctx, q, U.shade(deck.startsWith('#') ? deck : '#b3aa98', -0.16 + 0.2 * i / cut), band); if (band > 5 * px) stroke(ctx, q, 'rgba(45,30,14,0.25)', band * 0.92, [Math.max(0.6 * px, w * 0.04), w * 0.22]); }
    stroke(ctx, out, 'rgba(35,26,12,0.35)', w * 1.35); stroke(ctx, out, INK, w * 0.86 + lw * 2); stroke(ctx, out, U.shade(deck.startsWith('#') ? deck : '#b3aa98', 0.05), w * 0.86);
  };
  // o: as X.drawBridge gets it. u: units of the drawing in a foot. fall(line, width): draws the part of a line that lies on water, as shadow
  H.draw = (ctx, o, r, u, fall) => {
    const up = r.h - r.base; if (up > LEAST) { const d = Math.min(r.h * u * 0.6, o.w * 2.4) * SUN + o.w * 0.12; fall(o.pts.map((p) => [p[0] + d, p[1] + d]), o.w * 1.12); }
    ctx.save(); ctx.lineJoin = 'round'; for (const e of r.ends) if (e.kind === 'long') longRamp(ctx, o, e, u); else if (e.kind === 'spiral') spiralRamp(ctx, o, e, u); ctx.restore();
  };

  // what a Vista needs, or null for a bridge at its usual height. k: units of the picture in the unit r is in, f: units in a foot.
  // lift: how far the deck is above where it usually lies, at each end. rock: how much higher the land stands there
  H.vista = (r, k, f, flat) => { if (r.h - r.base <= LEAST) return null; const ends = r.ends.map((e) => ({ kind: e.kind || '', rise: e.rise * f, len: e.kind === 'long' ? Math.min(e.want, e.room) * k : 0, rock: flat ? 0 : Math.max(0, Math.min(r.h, e.bank) - r.base) * f })); const lift = ends.map((e) => (flat ? e.rise : (r.h - r.base) * f)); return Math.max(...lift) > 2 ? { lift, ends } : null; };

  // ---------------------------------------------------------------- the side panel, for the map and for plans
  const WAY = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
  H.sides = (line) => { const a = line[0], b = line[line.length - 1], q = Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) / (Math.PI / 4)); return [WAY[(q + 12) % 8], WAY[(q + 8) % 8]]; };
  const NAME = { long: 'Long ramp', spiral: 'Spiral ramp' };
  const boats = (v) => (v < 4 ? 'no boats' : v < 9 ? 'rowing boats' : v < 40 ? 'barges' : 'sailing ships');
  // plan: the town it stands in, or nothing on the map. changed: called after every change
  H.panel = (w, o, plan, changed) => {
    const now = () => (plan ? H.plan(w, plan, o) : H.look(w, o)), box = h('div', { class: 'bh-box' }), low = h('div', {}), per = plan ? 1 : FT; const r0 = now(), sides = H.sides(plan ? r0.line : MA.Crossings.lineOf(w, o));
    const fresh = () => { changed(); draw(); }; const set = (x, k, v) => { if (v) x[k] = v; else delete x[k]; };
    const draw = () => { const r = now(); low.textContent = ''; const F = [];
      r.ends.forEach((e, i) => { if (e.rise) F.push({ k: i ? 'rampB' : 'rampA', label: `Way up at the ${sides[i]} end`, type: 'select', opts: [['', `Best fit (${NAME[e.auto].toLowerCase()})`], ['long', NAME.long], ['spiral', NAME.spiral]], get: (x) => x[i ? 'rampB' : 'rampA'] || '', set: (x, v) => set(x, i ? 'rampB' : 'rampA', v) }); });
      if (F.length) low.appendChild(MA.ui.form(o, F, fresh));
      const say = r.ends.map((e, i) => { const land = e.bank > 5 ? `land about ${e.bank} ft above the water` : 'low land', S = sides[i][0].toUpperCase() + sides[i].slice(1); if (!e.rise) return r.own && r.h > r.base ? `${S} end: ${land}, so it needs no ramp.` : ''; const tight = e.kind === 'long' && e.room < e.want * 0.97; return `${S} end: ${land}, so the road climbs ${e.rise} ft${e.kind === 'long' ? ` over ${Math.round(Math.min(e.want, e.room) * per / 5) * 5} ft` : ', winding round'}.${tight ? ' There is little room here, so it is steep. A spiral ramp would be gentler.' : ''}`; }).filter(Boolean);
      if (r.gorge && !r.own) say.unshift('It crosses a gorge, so it is level with the banks.'); for (const q of say) low.appendChild(h('p', { class: 'hint' }, q));
      if (r.own) low.appendChild(MA.ui.buttons([{ label: 'Back to its usual height', action: () => { const ed = app().ed; ed.checkpoint(); for (const k of ['tall', 'rampA', 'rampB']) delete o[k]; changed(); MA.ui.refreshPanel(); } }])); };
    box.appendChild(MA.ui.form(o, [{ k: 'tall', label: 'Height above the water', type: 'range', min: 2, max: MAX, step: 1, get: () => now().h, set: (x, v) => { x.tall = +v; delete x.clear; }, fmt: (v) => `${v} ft: ${boats(v)}` }], fresh)); box.appendChild(low); draw(); return box;
  };
})(window.MA);
