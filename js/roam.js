/* D&D Map Builder - Roam: the area an animal or a monster is free to wander in, on the world map and in towns.
   The user draws round it, or starts from a circle or a box, and changes it by its handles. Loads after spawn.js.

   Saved data, on a pack of fauna.js or on a spawned animal or monster (spawn.js)
     area: { shape: 'free', pts: [[x, y], ...] }  or  { shape: 'circle' | 'box', x, y, rx, ry, rot }
     A spawned one also has  area.from [x, y] and area.t0, the place and the hour its walk began, and area.at, the map it
     is on. Its own x and y are where it stands now. A pack keeps x, y and h0 for that, as it does without an area.
   Where it is follows from the clock, so it moves when time passes. Land animals stay out of the water and water animals
   in it. In a town they walk round the buildings and the walls. */
'use strict';
(function (MA) {
  const U = MA.util, G = MA.geom, { $, h, toast } = MA.dom, UI = MA.ui, FA = MA.Fauna, SP = MA.Spawn, S = MA.WarUI, WE = MA.WorldEditor.prototype, TE = MA.TownEditor.prototype;
  const RM = MA.Roam = { drawing: null }, app = () => MA.app, world = () => MA.app.world;
  const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, (...b) => base.apply(this, b), ...a); }; };
  const isWorld = (ed) => ed.kind === 'world', isPack = (o) => !!o && o.full != null && !o.beast, size = (ed) => (isWorld(ed) ? [ed.world.W, ed.world.H] : [ed.town.W, ed.town.H]);
  const mapOf = (ed) => (isWorld(ed) ? 'world' : ed.town.id), hours = (ed) => (isWorld(ed) ? (ed.world.war ? ed.world.war.hours : 0) : MA.Life.now(world()));
  // animals and monsters roam; people have a home and a day of their own
  const can = RM.can = (o) => isPack(o) || (SP.is(o) && (!!o.beast || MA.NPCS.isMonster((o.type === 'being' ? o.who || {} : o).type)));
  const r2 = (v) => Math.round(v * 100) / 100, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  // ---------------------------------------------------------------- the area
  const turn = (a, x, y) => { const c = Math.cos(a.rot || 0), s = Math.sin(a.rot || 0); return [a.x + x * c - y * s, a.y + x * s + y * c]; };
  const outline = RM.outline = (a) => {
    if (a.shape === 'free') return a.pts; if (a.shape === 'box') return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => turn(a, x * a.rx, y * a.ry));
    const out = []; for (let i = 0; i < 48; i++) { const t = i / 48 * Math.PI * 2; out.push(turn(a, Math.cos(t) * a.rx, Math.sin(t) * a.ry)); } return out;
  };
  const contains = RM.contains = (a, x, y) => G.pointInPoly(x, y, outline(a));
  // how far a place is from the area: 0 inside it
  RM.away = (a, x, y) => (contains(a, x, y) ? 0 : G.distToPolyline(x, y, outline(a), true));
  const boxOf = (pts) => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return { x0, y0, x1, y1 }; };
  const shift = (a, dx, dy) => { if (a.shape === 'free') a.pts = a.pts.map(([x, y]) => [x + dx, y + dy]); else { a.x += dx; a.y += dy; } };

  // ---------------------------------------------------------------- the ground: where it can stand
  const kindOf = (o) => (isPack(o) ? FA.kind(world(), o.kind) : o.beast ? FA.kind(world(), o.beast.kind) || o.beast.def : null);
  const FLIES = /dragon|wyvern|griffin|harpy|bat|ghost|phoenix|pegasus|specter|imp|beholder/i;
  const ground = (t, o, x0, y0) => {
    const q = kindOf(o), big = !t, w = world(), wets = big ? null : t.polys.filter((p) => p.kind === 'water'), inHole = (p, x, y) => (p.holes || []).some((k) => G.pointInPoly(x, y, k)), wet = big ? (x, y) => FA.wet(w, x, y) : (x, y) => wets.some((p) => G.pointInPoly(x, y, p.points) && !inHole(p, x, y));
    const who = o.type === 'being' ? o.who || {} : o, flies = q ? FA.flies(q) : FLIES.test(who.type || ''), swims = q && !!q.water; if (flies) return () => true; let need = swims; if (q && q.water && q.land) need = null; else if (!isPack(o) && wet(x0, y0) !== !!swims) need = q ? null : wet(x0, y0); // somebody put a shark on the land: then it stays there
    if (big) return (x, y) => need === null || wet(x, y) === !!need;
    const solid = t.objects.filter((b) => b.kind === 'building').map((b) => ({ x: b.x, y: b.y, rot: b.rot || 0, w: b.w / 2 + 3, h: b.h / 2 + 3, r: Math.hypot(b.w, b.h) / 2 + 3 })), walls = t.lines.filter((l) => l.points.length > 1 && /wall|palisade|fence/.test(l.kind));
    return (x, y) => (need === null || wet(x, y) === !!need) && !solid.some((b) => { if (Math.abs(x - b.x) > b.r || Math.abs(y - b.y) > b.r) return false; const [a, c] = G.toLocal(x, y, b); return Math.abs(a) < b.w && Math.abs(c) < b.h; }) && !walls.some((l) => G.distToPolyline(x, y, l.points, l.closed) < (l.width || 6) / 2 + 3);
  };

  // ---------------------------------------------------------------- the walk: a round of places inside the area
  const walks = new Map(); let builds = '', drag = null; // drag: the handle that is being pulled
  // a building or a wall that is new or moved changes the walk
  let sigT = 0, sigOf = null; const townSig = (t) => { if (sigOf === t && performance.now() - sigT < 700) return builds; sigOf = t; sigT = performance.now(); let n = 0; for (const b of t.objects) if (b.kind === 'building') n += b.x * 3 + b.y * 7 + b.w + (b.rot || 0) * 11; return builds = [t.id, Math.round(n), t.lines.length, t.polys.length].join(); };
  // fish in a river have no open water to swim about in: they go up and down the stretch that is inside the area
  const riverRun = (w, a) => { let best = []; for (const l of w.lines) { if (l.kind !== 'river' || l.points.length < 2) continue; let run = []; for (let i = 0; i <= 160; i++) { const P = FA.alongRiver(l, i / 160); if (P && contains(a, P[0], P[1])) { run.push(P); if (run.length > best.length) best = run; } else run = []; } } return best.length > 2 ? best : null; };
  const build = (t, o, a, start) => {
    const W = t ? t.W : world().W, H = t ? t.H : world().H, edge = t ? 6 : 0.3, poly = outline(a), ok0 = ground(t, o, start[0], start[1]), ok = (x, y) => x >= edge && y >= edge && x <= W - edge && y <= H - edge && G.pointInPoly(x, y, poly) && ok0(x, y);
    const b = boxOf(poly), sd = U.hashStr(o.id) % 9973, pts = []; for (let k = 0; k < 1500 && pts.length < (t ? 44 : 18); k++) { const x = b.x0 + (b.x1 - b.x0) * U.hash2(k, sd, 5), y = b.y0 + (b.y1 - b.y0) * U.hash2(k, sd, 6); if (ok(x, y)) pts.push([x, y]); }
    let route = null; const q = kindOf(o);
    if (!pts.length && !t && q && q.water && q.water.river > 0) { const run = riverRun(world(), a); if (run) route = run.concat(run.slice(0, -1).reverse()); }
    if (!route) {
      if (ok(start[0], start[1])) pts.unshift(start.slice()); if (!pts.length) return null;
      const step = t ? 4 : 0.35, clear = (p, r) => { const n = Math.min(260, Math.ceil(dist(p, r) / step)); for (let i = 1; i < n; i++) if (!ok(p[0] + (r[0] - p[0]) * i / n, p[1] + (r[1] - p[1]) * i / n)) return false; return true; };
      const N = pts.length, see = pts.map(() => []); for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) if (clear(pts[i], pts[j])) { see[i].push(j); see[j].push(i); }
      // the places that can be reached from here. A corner that is cut off from the rest is no place to start
      const reach = (i) => { const from = new Map([[i, -1]]), todo = [i]; while (todo.length) { const c = todo.shift(); for (const n of see[c]) if (!from.has(n)) { from.set(n, c); todo.push(n); } } return from; };
      let first = 0, group = reach(0); if (group.size < 3) for (let i = 1; i < N; i++) { const g = reach(i); if (g.size > group.size + 2) { group = g; first = i; } }
      const left = new Set(group.keys()), way = [first]; left.delete(first); let cur = first; const go = (to) => { const from = reach(cur), back = []; for (let n = to; n !== cur; n = from.get(n)) back.push(n); for (const n of back.reverse()) { way.push(n); left.delete(n); } cur = to; };
      while (left.size) { const next = see[cur].filter((n) => left.has(n)); go(next.length ? next[Math.floor(U.hash2(way.length, sd, 7) * next.length)] : [...left][0]); } if (cur !== first) go(first); route = way.map((i) => pts[i]);
    }
    // the hours: a rest at every place, and then on to the next
    const mi = Math.max(0.05, +world().settings.milesPerCell || 5), at = [0], rest = []; let T = 0; for (let i = 1; i < route.length; i++) { const u = U.hash2(i, sd, 8), r = t ? (4 + 10 * u) / 60 : 24 * (0.2 + 0.5 * u); rest.push(r); T += r + (t ? dist(route[i], route[i - 1]) / 480 : dist(route[i], route[i - 1]) * mi / 14 * 24); at.push(T); } return { pts: route, at, rest, T };
  };
  const walkOf = (t, o, start) => { const sig = JSON.stringify([o.area, start, o.kind, o.beast && o.beast.kind, t ? townSig(t) : world().id + '|' + world().settings.milesPerCell]), had = walks.get(o.id); if (had && had.sig === sig) return had.walk; if (walks.size > 500) walks.clear(); const walk = build(t, o, o.area, start); walks.set(o.id, { sig, walk }); return walk; };
  const spotAt = (k, time) => { if (!k.T) return k.pts[0].slice(); const d = (time % k.T + k.T) % k.T; let i = 1; while (i < k.at.length - 1 && k.at[i] < d) i++; const a = k.pts[i - 1], b = k.pts[i], go = k.at[i - 1] + k.rest[i - 1], f = U.clamp((d - go) / Math.max(1e-6, k.at[i] - go), 0, 1), e = f * f * (3 - 2 * f); return [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e]; };
  const moving = (ed, o) => { const d = ed && ed.drag; return !!d && ((d.obj === o && d.cp) || (Array.isArray(d.items) && d.items.some((i) => i.o === o))); };
  // where a pack with an area is. fauna.js asks for it
  RM.packAt = (w, p, time) => { if (moving(app().worldEd, p)) return [p.x, p.y]; if (drag && drag.o === p) return drag.at; const k = w === world() && walkOf(null, p, [p.x, p.y]); return k ? spotAt(k, time - (p.h0 || 0)) : [p.x, p.y]; };

  // ---------------------------------------------------------------- spawned ones stand where the walk has brought them
  const last = new WeakMap(), all = (ed) => (isWorld(ed) ? ed.world.markers : ed.town ? ed.town.objects : []);
  const town = (ed) => (isWorld(ed) ? null : ed.town), roams = RM.roams = (o) => !!(o && o.area && !isPack(o) && can(o));
  // the user has put it somewhere else. Outside its area, the area goes with it
  const settle = (ed, o, was) => {
    const old = JSON.stringify(o.area), here = [o.x, o.y]; if (!contains(o.area, o.x, o.y)) shift(o.area, o.x - was[0], o.y - was[1]); if (!isPack(o)) { o.area.from = here; o.area.t0 = hours(ed); } if (build(town(ed), o, o.area, here)) return true;
    o.area = JSON.parse(old); o.x = was[0]; o.y = was[1]; toast('It cannot roam there.'); return false;
  };
  const sync = (ed) => {
    for (const o of all(ed)) {
      if (!roams(o)) continue; if (o.area.at !== mapOf(ed)) { delete o.area; continue; } if (moving(ed, o) || (drag && drag.o === o)) continue; const was = last.get(o); if (was && dist(was, [o.x, o.y]) > 1e-6) settle(ed, o, was);
      const k = walkOf(town(ed), o, o.area.from), p = k ? spotAt(k, hours(ed) - o.area.t0) : o.area.from; o.x = p[0]; o.y = p[1]; last.set(o, p);
    }
  };

  // ---------------------------------------------------------------- the handles
  const own = (ed) => { if (RM.drawing || ed.tool !== 'select' || !app().dmMode || !ed.sel || (ed.multiList && ed.multiList()) || (!isWorld(ed) && ed.kind !== 'town')) return null; const o = ed.getSel(); return o && o.area && can(o) ? o : null; };
  const handles = (ed, o) => {
    const a = o.area, on = (x, y) => (a.shape === 'circle' && x && y ? Math.SQRT1_2 : 1), /* the corners of a circle lie on its edge */ z = ed.view.cam.z, out = [], b = boxOf(outline(a)), V = ed.view, clamp = (x, y) => { const [sx, sy] = V.w2s(x, y); return V.s2w(U.clamp(sx, 24, V.vw - 24), U.clamp(sy, 24, V.vh - 24)); }; if (ed.posLocked(ed.sel.type, o)) return out;
    const mx = (b.x0 + b.x1) / 2, top = b.y0 - 26 / z; out.push({ k: 'move', p: clamp(mx - (a.shape === 'free' ? 0 : 14 / z), top), icon: 'move' });
    if (a.shape === 'free') { a.pts.forEach((p, i) => out.push({ k: 'pt', i, p })); a.pts.forEach((p, i) => { const q = a.pts[(i + 1) % a.pts.length]; if (dist(p, q) * z > 34) out.push({ k: 'mid', i, p: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] }); }); }
    else { out.push({ k: 'turn', p: clamp(mx + 14 / z, top) }); for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) out.push({ k: 'size', x, y, p: turn(a, x * a.rx * on(x, y), y * a.ry * on(x, y)) }); } return out;
  };
  const hit = (ed, x, y) => { const o = own(ed); if (!o) return null; const z = ed.view.cam.z; let best = null, bd = 1e9; for (const q of handles(ed, o)) { const d = dist(q.p, [x, y]) * z, r = q.k === 'move' || q.k === 'turn' ? 13 : q.k === 'mid' ? 7 : 10; if (d < r && d < bd) { bd = d; best = q; } } return best && { o, q: best }; };
  const LEAST = (ed) => (isWorld(ed) ? 0.6 : 12);
  const pull = (ed, d, x, y) => {
    const a = d.o.area, s = d.from, [W, H] = size(ed); if (d.q.k === 'move') { const n = JSON.parse(JSON.stringify(s)), b = boxOf(outline(s)); shift(n, U.clamp(x - d.x, -b.x1 + 1, W - b.x0 - 1), U.clamp(y - d.y, -b.y1 + 1, H - b.y0 - 1)); Object.assign(a, n); }
    else if (d.q.k === 'pt') a.pts[d.q.i] = [U.clamp(x, 0, W), U.clamp(y, 0, H)]; else if (d.q.k === 'turn') a.rot = (s.rot || 0) + Math.atan2(y - s.y, x - s.x) - Math.atan2(d.y - s.y, d.x - s.x);
    else { const c = Math.cos(-(s.rot || 0)), n = Math.sin(-(s.rot || 0)), u = s.shape === 'circle' && d.q.x && d.q.y ? Math.SQRT2 : 1, dx = (x - s.x) * u, dy = (y - s.y) * u; if (d.q.x) a.rx = Math.max(LEAST(ed), Math.abs(dx * c - dy * n)); if (d.q.y) a.ry = Math.max(LEAST(ed), Math.abs(dx * n + dy * c)); }
  };
  const tidy = (a) => { for (const k of ['x', 'y', 'rx', 'ry']) if (a[k] != null) a[k] = r2(a[k]); if (a.rot) a.rot = +a.rot.toFixed(4); if (a.pts) a.pts = a.pts.map((p) => p.map(r2)); };
  // why an area is no use to it, in words
  const WHY = (o) => { const q = kindOf(o); return q && q.water && !q.land ? 'There is no water in that area for it to live in.' : 'There is no open ground in that area where it could walk.'; };
  // the area has changed: it goes on from where it is, or from the nearest place inside
  const begin = (ed, o, at) => {
    const t = town(ed), k = build(t, o, o.area, at); if (!k) return false; const inThere = contains(o.area, at[0], at[1]) && dist(k.pts[0], at) < 1e-6, from = inThere ? at : k.pts.reduce((b, p) => (dist(p, at) < dist(b, at) ? p : b));
    if (isPack(o)) { o.x = r2(from[0]); o.y = r2(from[1]); if (!build(null, o, o.area, [o.x, o.y])) [o.x, o.y] = from; o.h0 = hours(ed); o.mine = 1; delete o.river; delete o.u; delete o.raid; } else { o.area.at = mapOf(ed); o.area.from = from.slice(); o.area.t0 = hours(ed); [o.x, o.y] = from; last.set(o, from.slice()); } return true;
  };
  const nowAt = (o) => (isPack(o) ? FA.pos(world(), o) : [o.x, o.y]), done = () => { app().changed(); UI.refreshPanel(); if (S.bar) S.bar(); app().requestRender(); };
  const undoStep = (ed) => { if (!S.running) ed.checkpoint(); };
  const give = (ed, o, area) => { const at = nowAt(o); tidy(area); const had = o.area; o.area = area; if (!build(town(ed), o, area, at)) { if (had) o.area = had; else delete o.area; toast(WHY(o)); return false; } if (had) o.area = had; else delete o.area; undoStep(ed); o.area = area; begin(ed, o, at); done(); return true; };
  RM.set = give;
  const shape = (ed, o, kind) => { const [x, y] = nowAt(o), z = ed.view.cam.z, [W, H] = size(ed), a = o.area, b = a && boxOf(outline(a)), r = Math.min(Math.max(70 / z, isWorld(ed) ? 1.5 : 40), 170 / z, Math.min(W, H) / 2); give(ed, o, b ? { shape: kind, x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, rx: Math.max(LEAST(ed), (b.x1 - b.x0) / 2), ry: Math.max(LEAST(ed), (b.y1 - b.y0) / 2), rot: 0 } : { shape: kind, x: U.clamp(x, 0, W), y: U.clamp(y, 0, H), rx: r, ry: r, rot: 0 }); };
  const drop = (ed, o) => { const at = nowAt(o); undoStep(ed); delete o.area; o.x = at[0]; o.y = at[1]; if (isPack(o)) { o.h0 = hours(ed); FA.canStay(world(), o); } last.delete(o); done(); };

  // ---------------------------------------------------------------- drawing round it
  let hint = null; const say = () => { if (hint) hint.hidden = !RM.drawing; };
  const stop = () => { if (!RM.drawing) return; RM.drawing = null; say(); app().canvas.style.cursor = ''; app().requestRender(); };
  const start = (ed, o) => { if (ed.tool !== 'select') app().setTool('select'); ed.select(ed.sel); RM.drawing = { ed, id: o.id, sel: Object.assign({}, ed.sel), pts: [], down: null }; app().canvas.style.cursor = 'crosshair'; say(); app().requestRender(); };
  const finish = () => {
    const d = RM.drawing; if (!d) return; const ed = d.ed, o = ed.getSel(d.sel), z = ed.view.cam.z; let pts = d.pts, tol = 1.5 / z; stop(); if (!o) return; if (pts.length > 1 && dist(pts[0], pts[pts.length - 1]) * z < 10) pts = pts.slice(0, -1);
    const size2 = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; s += p[i][0] * q[1] - q[0] * p[i][1]; } return Math.abs(s) / 2; }; if (pts.length < 3 || size2(pts) * z * z < 250) { toast('That area is too small. Draw a bigger loop.'); return; }
    if (d.free) { const full = pts; do { pts = G.simplify(full, tol); tol *= 1.35; } while (pts.length > 26); } if (pts.length > 2) give(ed, o, { shape: 'free', pts: pts.map((p) => p.slice()) }); // few enough points to take hold of
  };

  for (const E of [WE, TE]) {
    wrap(E, 'pointerDown', function (base, e, wx, wy, ...r) {
      const d = RM.drawing; if (d && d.ed === this) { this.drag = null; const [W, H] = size(this), p = [U.clamp(wx, 0, W), U.clamp(wy, 0, H)]; d.down = p; if (d.pts.length > 2 && dist(d.pts[0], p) * this.view.cam.z < 11) { d.down = null; finish(); return undefined; } d.pts.push(p); app().requestOverlay(); return undefined; }
      const g = !e.shiftKey && !e.ctrlKey && hit(this, wx, wy); if (!g) return base(e, wx, wy, ...r); this.drag = null; drag = { ed: this, o: g.o, q: g.q, x: wx, y: wy, at: nowAt(g.o), from: JSON.parse(JSON.stringify(g.o.area)), h0: g.o.h0, x0: g.o.x, y0: g.o.y }; return undefined;
    });
    wrap(E, 'pointerMove', function (base, e, wx, wy, ...r) {
      const d = RM.drawing, z = this.view.cam.z; if (d && d.ed === this) { this.cursor = [wx, wy]; this.hover = null; app().canvas.style.cursor = 'crosshair'; if (d.down && app()._pointerDown) { const [W, H] = size(this), p = [U.clamp(wx, 0, W), U.clamp(wy, 0, H)]; if (dist(d.pts[d.pts.length - 1], p) * z > 4) { if (d.pts.length === 1 || d.free) d.free = true; if (d.free) d.pts.push(p); } } app().requestOverlay(); return undefined; }
      if (drag && drag.ed === this) { if (!drag.cp) { if (dist([drag.x, drag.y], [wx, wy]) * z < 3) return undefined; undoStep(this); drag.cp = true; if (drag.q.k === 'mid') { drag.o.area.pts.splice(drag.q.i + 1, 0, [wx, wy]); drag.q = { k: 'pt', i: drag.q.i + 1 }; } } pull(this, drag, wx, wy); app().requestOverlay(); return undefined; }
      const g = !app()._pointerDown && hit(this, wx, wy); if (!g) return base(e, wx, wy, ...r); this.hover = null; app().canvas.style.cursor = g.q.k === 'move' ? 'move' : g.q.k === 'turn' ? 'grab' : 'pointer'; app().requestOverlay(); return undefined;
    });
    wrap(E, 'pointerUp', function (base, e, wx, wy, ...r) {
      const d = RM.drawing; if (d && d.ed === this) { d.down = null; if (d.free) finish(); else app().requestOverlay(); return undefined; }
      if (drag && drag.ed === this) { const g = drag; drag = null; if (!g.cp) return undefined; tidy(g.o.area); if (!begin(this, g.o, g.at)) { g.o.area = g.from; toast(WHY(g.o)); } done(); return undefined; }
      // a pack that was dragged out of its area takes the area along
      const m = this.drag, p = m && m.cp && isPack(m.obj) && m.obj.area ? m.obj : null, was = p && m.orig.slice(), out = base(e, wx, wy, ...r); if (p) { if (Math.hypot(p.x - m.from.x, p.y - m.from.y) > 1e-6 || p.h0 !== m.from.h0) { if (!settle(this, p, was)) Object.assign(p, { x: m.from.x, y: m.from.y, h0: m.from.h0 }); delete p.river; delete p.u; } app().changed(); app().requestRender(); } return out;
    });
    wrap(E, 'dblClick', function (base, e, wx, wy, ...r) {
      if (RM.drawing && RM.drawing.ed === this) { const p = RM.drawing.pts; if (p.length > 1 && dist(p[p.length - 1], p[p.length - 2]) * this.view.cam.z < 6) p.pop(); finish(); return undefined; }
      const g = hit(this, wx, wy); if (!g) return base(e, wx, wy, ...r); if (g.q.k === 'pt') { if (g.o.area.pts.length < 4) toast('An area needs at least three points.'); else { const n = JSON.parse(JSON.stringify(g.o.area)); n.pts.splice(g.q.i, 1); give(this, g.o, n); } } return undefined;
    });
    wrap(E, 'renderOverlay', function (base, ctx, ...r) {
      if (!isWorld(this) && this.kind !== 'town') return base(ctx, ...r); try { sync(this); const o = !RM.drawing && this.sel && !(this.multiList && this.multiList()) && this.getSel(); if (o && o.area && can(o) && app().dmMode) { this.view.apply(ctx); paint(ctx, this, o); } this.view.apply(ctx); beings(ctx, this); } catch (err) { console.error(err); }
      const out = base(ctx, ...r); try { const o = own(this); if (o || RM.drawing) { this.view.apply(ctx); if (RM.drawing) sketch(ctx, this); else knobs(ctx, this, o); } } catch (err) { console.error(err); } return out;
    });
  }
  const trace = (ctx, pts, open) => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); if (!open) ctx.closePath(); };
  const paint = (ctx, ed, o) => { const z = ed.view.cam.z, [W, H] = size(ed); ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip(); trace(ctx, outline(o.area)); ctx.fillStyle = 'rgba(122,31,31,.10)'; ctx.fill(); ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(255,246,224,.85)'; ctx.lineWidth = 4 / z; ctx.stroke(); ctx.setLineDash([7 / z, 5 / z]); ctx.strokeStyle = '#7a1f1f'; ctx.lineWidth = 2 / z; ctx.stroke(); ctx.restore(); };
  // they walk while the map itself stands still, so they are drawn over it
  const beings = (ctx, ed) => {
    const dm = app().dmMode, big = isWorld(ed), type = big ? 'marker' : 'obj'; if (big ? !ed.layers.markers : !ed.layerOn('spawned')) return;
    for (const o of all(ed)) if (roams(o) && (dm || !o.hidden) && ed.layerShown(type, o)) { ctx.save(); ctx.globalAlpha *= ed.layerAlpha(type, o); SP.draw(ctx, ed, o); ctx.restore(); }
  };
  const knobs = (ctx, ed, o) => {
    const z = ed.view.cam.z; ctx.save(); ctx.lineWidth = 1.6 / z; ctx.lineCap = ctx.lineJoin = 'round'; for (const q of handles(ed, o)) {
      const [x, y] = q.p, big = q.k === 'move' || q.k === 'turn', r = (big ? 11 : q.k === 'mid' ? 3.6 : 5.5) / z; ctx.beginPath(); if (q.k === 'size') ctx.rect(x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7); else ctx.arc(x, y, r, 0, 7); ctx.fillStyle = q.k === 'mid' ? 'rgba(255,246,224,.8)' : '#fff6e0'; ctx.fill(); ctx.strokeStyle = '#7a1f1f'; ctx.stroke(); if (!big) continue; ctx.beginPath(); const s = r * 0.62, t = r * 0.24;
      if (q.k === 'move') for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(x, y); ctx.lineTo(x + a * s, y + b * s); ctx.moveTo(x + a * (s - t) + b * t, y + b * (s - t) + a * t); ctx.lineTo(x + a * s, y + b * s); ctx.lineTo(x + a * (s - t) - b * t, y + b * (s - t) - a * t); } else { ctx.arc(x, y, s * 0.85, -2.4, 2); ctx.moveTo(x - s * 1.05, y - s * 0.55); ctx.lineTo(x - s * 0.6, y - s * 0.6); ctx.lineTo(x - s * 0.55, y - s * 1.1); } ctx.stroke();
    } ctx.restore();
  };
  const sketch = (ctx, ed) => { const d = RM.drawing, z = ed.view.cam.z, pts = d.pts.concat(ed.cursor && !d.free && d.pts.length ? [ed.cursor] : []); if (!pts.length) return; ctx.save(); ctx.lineJoin = ctx.lineCap = 'round'; if (pts.length > 2) { trace(ctx, pts); ctx.fillStyle = 'rgba(122,31,31,.12)'; ctx.fill(); } trace(ctx, pts, true); ctx.strokeStyle = 'rgba(255,246,224,.9)'; ctx.lineWidth = 5 / z; ctx.stroke(); ctx.strokeStyle = '#7a1f1f'; ctx.lineWidth = 2.4 / z; ctx.stroke(); if (!d.free) for (const p of d.pts) { ctx.beginPath(); ctx.arc(p[0], p[1], 4.5 / z, 0, 7); ctx.fillStyle = '#fff6e0'; ctx.fill(); ctx.stroke(); } ctx.restore(); };

  // ---------------------------------------------------------------- the panel
  const PIC = { free: '<path d="M4 15C2 8 8 3 13 5s8 0 7 7-6 8-9 7-6 1-7-4z"/>', circle: '<circle cx="12" cy="12" r="8"/>', box: '<rect x="4" y="6" width="16" height="12" rx="1"/>' };
  RM.section = (ed, o) => {
    if (!can(o) || !app().dmMode) return null; const a = o.area, box = h('div', { class: 'ld-sec roam-sec' }, h('div', { class: 'form-h' }, 'Where it can roam')), locked = ed.posLocked(ed.sel.type, o), b = (k, label, go, title) => h('button', { type: 'button', class: a && a.shape === k ? 'on' : '', 'aria-pressed': String(!!a && a.shape === k), title, disabled: locked, onclick: go, html: `<svg viewBox="0 0 24 24" aria-hidden="true">${PIC[k]}</svg><span>${label}</span>` });
    box.appendChild(h('div', { class: 'roam-row', role: 'group', 'aria-label': 'Where it can roam' }, b('free', a && a.shape === 'free' ? 'Redraw' : 'Draw', () => start(ed, o), 'Draw round the area on the map'), b('circle', 'Circle', () => shape(ed, o, 'circle'), 'Start from a circle'), b('box', 'Box', () => shape(ed, o, 'box'), 'Start from a box')));
    box.appendChild(h('p', { class: 'hint' }, !a ? (isPack(o) ? 'It roams round its home now. Draw round a forest, for example, and it stays inside.' : 'It stays where you put it. Give it an area, and it roams there.') : (a.shape === 'free' ? 'Drag the points to change the area, or a small dot to add a point. Double-click a point to remove it.' : 'Drag the squares to change the size, and the round arrow to turn it.') + ' It moves when time passes: press play at the top of the map.'));
    if (a) box.appendChild(UI.buttons([{ label: 'Remove the area', action: () => drop(ed, o) }])); return box;
  };

  // a map that changes size keeps its land in the middle, so the areas move with the land
  wrap(WE, 'resize', function (base, nW, nH) { const w = this.world, dx = Math.floor((nW - w.W) / 2), dy = Math.floor((nH - w.H) / 2), r = base(nW, nH); for (const o of w.markers.concat((w.fauna && w.fauna.packs) || [])) if (o.area) { shift(o.area, dx, dy); if (o.area.from) o.area.from = [o.area.from[0] + dx, o.area.from[1] + dy]; last.delete(o); } walks.clear(); return r; });

  // ---------------------------------------------------------------- the clock and the way out of drawing
  if (S.timely) wrap(S, 'timely', function (base, w) { return base(w) || !!(w && w.markers.some(roams)); });
  document.addEventListener('DOMContentLoaded', () => {
    const a = app(); hint = h('div', { id: 'roamhint', class: 'maphint', role: 'status', hidden: true }, h('span', {}, 'Press and drag round the area. Letting go closes it. Or click point by point, and double-click to finish.'), h('button', { type: 'button', onclick: stop }, 'Cancel')); $('#stage').appendChild(hint);
    document.addEventListener('keydown', (e) => { if (!RM.drawing || document.querySelector('.modal-back')) return; if (e.key === 'Escape') stop(); else if (e.key === 'Enter') finish(); else return; e.stopPropagation(); e.preventDefault(); }, true);
    wrap(a, 'setTool', function (base, t) { stop(); return base(t); }); wrap(a, 'updateTopbar', function (base, ...q) { if (RM.drawing && RM.drawing.ed !== this.ed) stop(); return base(...q); });
    wrap(a, 'changed', function (base, ...q) { if (!S.running && !(MA.Life.time && MA.Life.time.running)) walks.clear(); return base(...q); }); // the land may have changed
    wrap(a, 'setWorld', function (base, ...q) { stop(); drag = null; walks.clear(); return base(...q); });
    for (const E of [WE, TE]) wrap(E, 'select', function (base, ...q) { if (RM.drawing) stop(); return base(...q); });
  });
})(window.MA);
