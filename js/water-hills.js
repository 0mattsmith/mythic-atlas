/* D&D Map Builder - rivers and mountains: how a river passes the hills and mountains in its way.
   line.water.hills  missing = it cuts through them, 'tunnel' = it runs underneath and leaves them whole,
                     'over' = it runs down over their slopes
   Nothing else is saved.
   A spring on a mountain can feed several rivers that run down different sides. Each is a river of its own that starts at
   the same point (line.water.spring = the id they share), so each can be named, bent or taken away by itself. W.fork finds the next way down. W.hillSpans works out from the terrain where a river meets high land.
   - the map: a tunnel shows no water, only a dashed course and an arch at each end. A river that runs over the slopes looks
     like any other from above
   - Vistas: js/postcard/land.js (hillRivers) lays the river under or over the land, in every kind of picture
   - W.underAt(world, line, x, y): is the river in a tunnel there? Roads need no bridge (js/crossings.js), and it has no stones */
'use strict';
(function (MA) {
  const W = MA.Water, U = MA.util, T = MA.T, UI = MA.ui, h = MA.dom.h; if (!W || !W.geom) return;
  const HIGH = new Set([T.mountains, T.volcanic, T.cliffs, T.hills]);
  W.HILLS = { '': 'Cuts through them', tunnel: 'Runs through a tunnel underneath', over: 'Flows down over the slopes' };
  W.hillsOf = (ln) => { const v = W.rec(ln).hills; return v === 'tunnel' || v === 'over' ? v : ''; };

  // where the river meets hills or mountains: [[from, to]] as points of W.geom(line). Never inside a settlement
  const KEPT = new WeakMap(), NONE = [];
  W.hillSpans = (world, ln) => {
    if (!ln || !ln.points || ln.points.length < 2) return NONE; const g = W.geom(ln), P = g.P, n = P.length, up = new Uint8Array(n); let code = 7;
    const towns = world.settlements.filter((s) => s.x > g.x0 - 2 && s.x < g.x1 + 2 && s.y > g.y0 - 2 && s.y < g.y1 + 2);
    for (let i = 0; i < n; i++) { const x = Math.floor(P[i][0]), y = Math.floor(P[i][1]); if (x >= 0 && y >= 0 && x < world.W && y < world.H) { const c = y * world.W + x; up[i] = world.elev[c] > 0 && HIGH.has(world.terrain[c]) && !towns.some((s) => Math.hypot(s.x - P[i][0], s.y - P[i][1]) < 1.6) ? 1 : 0; } code = (Math.imul(code, 31) + up[i]) | 0; }
    const had = KEPT.get(ln); if (had && had.P === P && had.code === code) return had.v; const out = [];
    for (let i = 0; i < n; i++) { if (!up[i]) continue; let e = i; while (e + 1 < n && up[e + 1]) e++; const last = out[out.length - 1]; if (last && g.cum[i] - g.cum[last[1]] < 1.2 && !towns.length) last[1] = e; else out.push([i, e]); i = e; }
    const v = out.filter(([a, b]) => g.cum[b] - g.cum[a] > 0.8); KEPT.set(ln, { P, code, v }); return v;
  };
  const under = (world, ln) => (W.hillsOf(ln) === 'tunnel' ? W.hillSpans(world, ln) : NONE);
  W.underAt = (world, ln, x, y) => { const s = under(world, ln); if (!s.length) return false; const i = W.nearestOn(W.geom(ln), x, y); return s.some(([a, b]) => i > a && i < b); };

  // the stretches of a river that can be seen, for W.drawRivers
  const SPLIT = new WeakMap();
  W.openRuns = (world, ln, runs) => {
    const s = under(world, ln); if (!s.length) return runs; const had = SPLIT.get(runs); if (had && had.s === s) return had.v; let v = runs.slice();
    for (const [a, b] of s) v = v.flatMap((r) => { if (b < r.a || a > r.b) return [r]; const o = []; if (a - r.a > 1) o.push(Object.assign({}, r, { b: a, b2: a, mouth: false })); if (r.b - b > 1) o.push(Object.assign({}, r, { a: b, a2: b, inlet: false })); return o; });
    SPLIT.set(runs, { s, v }); return v;
  };
  const draw = W.drawRivers; W.drawRivers = (ctx, ed, th, z, exporting) => {
    draw(ctx, ed, th, z, exporting); const w = ed.world;
    for (const ln of w.lines) {
      if (ln.kind !== 'river' || !W.hillsOf(ln) || !ed.lineVisible(ln) || !ed.layerShown('line', ln)) continue; const s = under(w, ln); if (!s.length) continue; const g = W.geom(ln), wd = W.riverWidth(ln);
      ed.withAlpha(ctx, 'line', ln, () => { ctx.save(); const al = ctx.globalAlpha, sel = !exporting && ed.sel && ed.sel.id === ln.id; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        for (const [a, b] of s) {
          ctx.beginPath(); for (let i = a; i <= b; i++) ctx.lineTo(g.P[i][0], g.P[i][1]); const lw = Math.max(2 / z, wd * 0.2); ctx.setLineDash([lw * 2.6, lw * 2.4]); if (sel) { ctx.strokeStyle = 'rgba(212,160,23,0.8)'; ctx.lineWidth = lw + 4 / z; ctx.stroke(); } ctx.globalAlpha = al * 0.8; ctx.strokeStyle = th.paper || '#f3ead2'; ctx.lineWidth = lw * 2.2; ctx.stroke(); ctx.globalAlpha = al; ctx.strokeStyle = U.mix(th.river, th.ink, 0.25); ctx.lineWidth = lw; ctx.stroke(); ctx.globalAlpha = al; ctx.setLineDash([]);
          for (const i of [a, b]) { if (i === 0 || i === g.P.length - 1) continue; const r = Math.max(wd * 0.62, 3.2 / z), [x, y] = g.P[i]; ctx.beginPath(); ctx.moveTo(x - r, y + r * 0.6); ctx.lineTo(x - r, y - r * 0.1); ctx.ellipse(x, y - r * 0.1, r, r * 0.95, 0, Math.PI, 0); ctx.lineTo(x + r, y + r * 0.6); ctx.closePath(); ctx.fillStyle = U.mix(th.ink, '#000000', 0.35); ctx.fill(); ctx.strokeStyle = th.ink; ctx.lineWidth = Math.max(0.8 / z, wd * 0.07); ctx.stroke(); }
        } ctx.restore(); });
    }
  };
  if (W.rocks) { const rocks = W.rocks, SEEN = new WeakMap(); W.rocks = (world, ln, a) => { const l = rocks(world, ln, a), s = under(world, ln); if (!s.length || !l.length) return l; const had = SEEN.get(l); if (had && had.s === s) return had.v; const v = l.filter((q) => !W.underAt(world, ln, q.x, q.y)); SEEN.set(l, { s, v }); return v; }; }

  // ---------------------------------------------------------------- one spring, several ways down
  const highAt = (w, x, y) => { const X = Math.floor(x), Y = Math.floor(y); return X >= 0 && Y >= 0 && X < w.W && Y < w.H && HIGH.has(w.terrain[Y * w.W + X]) && w.elev[Y * w.W + X] > 0; };
  const heading = (p) => { let d = 0; for (let i = 1; i < p.length; i++) { d += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); if (d > 5 || i === p.length - 1) return Math.atan2(p[i][1] - p[0][1], p[i][0] - p[0][0]); } return 0; };
  const apart = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  // have: the rivers that start there already. Gives the course of one more, on the side with the most room, or null
  W.fork = (world, x, y, have) => {
    const taken = have.map((l) => heading(l.points)), others = { lines: world.lines }, nz = U.makeNoise((world.seed ^ 0x3d1) >>> 0), all = [];
    for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, gap = taken.length ? Math.min(...taken.map((t) => apart(t, a))) : 3; if (gap < 0.75) continue; let d = 1.5; while (d < 34 && highAt(world, x + Math.cos(a) * d, y + Math.sin(a) * d)) d += 0.5; const fx = x + Math.cos(a) * d, fy = y + Math.sin(a) * d; if (d >= 34 || fx < 1 || fy < 1 || fx > world.W - 1 || fy > world.H - 1) continue; all.push({ a, d, fx, fy, v: gap - d * 0.04 }); }
    for (const c of all.sort((p, q) => q.v - p.v)) { // straight for the foot of the mountain, with a few bends, and from there the way the water would go
      const n = Math.max(2, Math.round(c.d / 1.4)), leg = []; for (let i = 0; i <= n; i++) { const t = i / n, o = Math.sin(t * Math.PI) * nz(c.a * 3 + t * 2.2, x * 0.3 + y) * Math.min(1.6, c.d * 0.22); leg.push([x + Math.cos(c.a) * c.d * t - Math.sin(c.a) * o, y + Math.sin(c.a) * c.d * t + Math.cos(c.a) * o]); }
      if (leg.some((p) => Math.hypot(p[0] - x, p[1] - y) > 1.6 && W.riverAt(others, p[0], p[1], 0.4))) continue;
      const e = leg[n], wet = W.shoreOf(world).wet0(e[0], e[1]); let pts = leg, ends = 'water';
      if (!wet) { const r = W.flowFrom(world, e[0], e[1]); if (!r) continue; const near = r.points.slice(1); if (near.some((p) => Math.hypot(p[0] - x, p[1] - y) < c.d * 0.6)) continue; pts = leg.concat(near); ends = r.ends; }
      return { points: MA.geom.simplify(pts, 0.14), ends };
    }
    return null;
  };
  const springOf = (w, o) => { const s = o.points[0]; return w.lines.filter((l) => l.kind === 'river' && l.points && l.points.length > 1 && !l.channelOf && (l === o || Math.hypot(l.points[0][0] - s[0], l.points[0][1] - s[1]) < 0.35)); };
  const toast = (t) => MA.dom.toast(t);
  W.splitSpring = (ed, o) => {
    const w = ed.world, have = springOf(w, o), s = o.points[0], r = W.fork(w, s[0], s[1], have); if (!r) { toast('There is no room for another way down from this source.'); return null; }
    ed.checkpoint(); const ln = W.newRiver(r.points, W.typeOf(o), {}); for (const k of ['width', 'color', 'taper', 'layer']) if (o[k] != null) ln[k] = o[k]; const id = W.rec(o).spring || U.uid('sp'); for (const l of have) W.rec(l, true).spring = id; ln.water = Object.assign(JSON.parse(JSON.stringify(W.rec(o))), { spring: id, hills: 'over' }); if (!W.rec(o).hills) W.rec(o, true).hills = 'over'; w.lines.push(ln); ed.app.changed(); return ln;
  };
  // River Source: on a mountain the river runs down the slopes, and may leave by several sides
  const WE = MA.WorldEditor.prototype, place = WE.placeSource, MOST = 5; W.tool.ways = 1;
  WE.placeSource = function (x, y, type) {
    const w = this.world, n = w.lines.length, high = highAt(w, x, y), ways = Math.max(1, W.tool.ways | 0); place.call(this, x, y, type); const ln = w.lines[n]; if (!ln || w.lines.length === n || !high) return;
    W.rec(ln, true).hills = 'over'; const list = [ln]; if (ways > 1) { const id = U.uid('sp'); W.rec(ln, true).spring = id; while (list.length < ways) { const r = W.fork(w, x, y, list); if (!r) break; const l = W.newRiver(r.points, type, {}); Object.assign(W.rec(l, true), { hills: 'over', spring: id }); w.lines.push(l); list.push(l); } }
    this.app.changed(); this.app.requestRender(); MA.ui.refreshPanel(); if (ways > 1) toast(list.length === ways ? `The water runs down ${ways} sides of the mountain.` : `There was only room for ${list.length} ${list.length === 1 ? 'way' : 'ways'} down here.`);
  };
  W.sourceForm = () => h('div', {}, UI.form({}, [{ label: 'Ways down from a mountain', type: 'range', min: 1, max: MOST, step: 1, fmt: (v) => (v > 1 ? v + ' rivers' : 'one river'), get: () => W.tool.ways, set: (_, v) => { W.tool.ways = v; }, noHistory: true }], () => {}), h('p', { class: 'hint' }, 'A source on hills or mountains can send rivers down different sides. Each one can be named and changed by itself.'));

  // the river's setting in the sidebar
  const form = W.lookForm; W.lookForm = (ed, o, done) => {
    const box = form(ed, o, done), w = ed.world, s = W.hillSpans(w, o), g = W.geom(o), miles = s.reduce((v, [a, b]) => v + g.cum[b] - g.cum[a], 0) * (+w.settings.milesPerCell || 5), v = W.hillsOf(o);
    const F = [{ type: 'heading', label: 'Hills and mountains' }, { label: 'Where it meets them', type: 'select', opts: Object.entries(W.HILLS), get: () => W.hillsOf(o), set: (_, k) => { const r = W.rec(o, true); if (k) r.hills = k; else delete r.hills; done(); }, refresh: true }];
    box.appendChild(UI.form(o, F, () => MA.app.requestRender()));
    box.appendChild(h('p', { class: 'hint' }, !s.length ? 'This river does not meet any hills or mountains now.' : `It meets them for ${miles < 10 ? +miles.toFixed(1) : Math.round(miles)} miles. ` + (v === 'tunnel' ? 'They stay whole, and the map shows its course as a dashed line.' : v === 'over' ? 'You can see it on the slopes in Vistas.' : 'In Vistas it runs in a deep cut.')));
    if (highAt(w, o.points[0][0], o.points[0][1])) { const k = springOf(w, o).length; box.appendChild(UI.buttons([{ label: 'Add another way down', icon: 'splashy-stream', title: 'A second river from the same source, down another side of the mountain', disabled: k >= MOST, action: () => { const l = W.splitSpring(ed, o); if (!l) return; ed.select({ type: 'line', id: l.id }); MA.app.requestRender(); toast('Another river runs down from the same source.'); } }])); if (k > 1) box.appendChild(h('p', { class: 'hint' }, `${k} rivers run down from this source.`)); }
    return box;
  };
})(window.MA);
