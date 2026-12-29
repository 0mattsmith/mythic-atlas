/* D&D Map Builder - daily life you can watch: people walking through the town, standing in the squares and sitting in
   the rooms, and the time bar that runs the day. What they do is worked out in life-day.js.

   Nothing here changes the world, except running time (the same clock as on the world map, war-sim.js).
   Characters placed in a room stay where they were put. Someone who is out at this hour is drawn faintly there,
   and whoever has come in is drawn as a guest. Preference: dailyLife (MA.Prefs). */
'use strict';
(function (MA) {
  const U = MA.util, G = MA.geom, Y = MA.Life, F = MA.Folk, N = MA.NPCS, W = MA.War, UI = MA.ui, { h, $ } = MA.dom;
  const app = () => MA.app, world = () => MA.app && MA.app.world; const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, base, ...a); }; };
  if (MA.Prefs.defaults) Object.assign(MA.Prefs.defaults, { dailyLife: true });
  let silent = false; Y.on = () => !silent && MA.Prefs.get('dailyLife') !== false;

  // ---------------------------------------------------------------- the streets, as a net to walk on
  const WATERY = ['dock', 'jetty', 'long_pier', 'harbour', 'bridge', 'ford'], group = (l) => (MA.TOWN_LINES[l.kind] || {}).group;
  const nets = new WeakMap();
  const netOf = (t) => {
    let g = nets.get(t); if (g && g.v === Y.version) return g; const X = [], Z = [], adj = [], cells = new Map(), C = 40; const node = (x, y, w, id) => { const i = X.length; X.push(x); Z.push(y); adj.push([]); const k = Math.floor(x / C) + ',' + Math.floor(y / C); if (!cells.has(k)) cells.set(k, []); cells.get(k).push([i, w, id]); return i; }, join = (i, j) => { const d = Math.hypot(X[i] - X[j], Z[i] - Z[j]); adj[i].push([j, d]); adj[j].push([i, d]); };
    const wet = t.lines.filter((l) => group(l) === 'water' && l.points.length > 1).map((l) => ({ pts: G.curvePts(l.points, l.closed), box: null })), lakes = t.polys.filter((p) => p.kind === 'water'); for (const l of wet) { const xs = l.pts.map((p) => p[0]), ys = l.pts.map((p) => p[1]); l.box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; }
    const crosses = (a, b) => { const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]); for (const l of wet) { if (l.box[0] > x1 || l.box[2] < x0 || l.box[1] > y1 || l.box[3] < y0) continue; for (let i = 1; i < l.pts.length; i++) if (G.segIntersect(a, b, l.pts[i - 1], l.pts[i])) return true; } return lakes.some((p) => G.pointInPoly((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, p.points)); };
    const along = (pts, w, id) => { let last = -1; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(d / 22)); if (last < 0) last = node(a[0], a[1], w, id); if (d < 4 && i < pts.length - 1) continue; for (let k = 1; k <= n; k++) { const q = node(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, w, id); join(last, q); last = q; } } };
    t.lines.forEach((l) => { if (group(l) === 'roads' && l.points.length > 1) along(G.curvePts(l.points, l.closed), l.width || 10, l.id); });
    const spans = []; for (const b of t.objects) if (b.kind === 'building' && ['bridge', 'ford'].includes(b.type)) { const long = Math.max(b.w, b.h) / 2 + 4, a = (b.rot || 0) + (b.h >= b.w ? Math.PI / 2 : 0); along([[b.x - Math.cos(a) * long, b.y - Math.sin(a) * long], [b.x + Math.cos(a) * long, b.y + Math.sin(a) * long]], 14, b.id); spans.push(b); }
    const around = (x, y, r, f) => { const m = Math.ceil(r / C), cx = Math.floor(x / C), cy = Math.floor(y / C); for (let i = -m; i <= m; i++) for (let j = -m; j <= m; j++) for (const q of cells.get((cx + i) + ',' + (cy + j)) || []) f(q); };
    for (const list of [...cells.values()]) for (const [i, w, id] of list) around(X[i], Z[i], 34, ([j, w2, id2]) => { if (j <= i || id === id2) return; const d = Math.hypot(X[i] - X[j], Z[i] - Z[j]); if (d < Math.max(24, (w + w2) / 2 + 8) && !crosses([X[i], Z[i]], [X[j], Z[j]])) join(i, j); });
    g = { v: Y.version, X, Z, adj, trees: new Map(), doors: new Map(), crosses, around }; nets.set(t, g); return g;
  };
  // where somebody steps out of a building: the nearest bit of street that can be reached with dry feet
  const doorOf = (g, b) => {
    if (g.doors.has(b.id)) return g.doors.get(b.id); let best = null; const own = WATERY.includes(b.type); for (const R of [80, 200, 420]) { const ls = []; g.around(b.x, b.y, R, ([i]) => { const d = Math.hypot(g.X[i] - b.x, g.Z[i] - b.y); if (d <= R + 40) ls.push([d, i]); }); ls.sort((p, q) => p[0] - q[0]); for (const [, i] of ls.slice(0, 40)) if (own || !g.crosses([b.x, b.y], [g.X[i], g.Z[i]])) { best = i; break; } if (best !== null) break; }
    let out = null; if (best !== null) { const dx = g.X[best] - b.x, dy = g.Z[best] - b.y, d = Math.hypot(dx, dy) || 1, e = Math.min(d, Math.min(b.w, b.h) / 2); out = { i: best, x: b.x + dx / d * e, y: b.y + dy / d * e }; } g.doors.set(b.id, out); return out;
  };
  // the shortest way from everywhere to one building (made once for each building that is walked to)
  const treeOf = (g, b) => {
    if (g.trees.has(b.id)) return g.trees.get(b.id); const door = doorOf(g, b); if (!door) { g.trees.set(b.id, null); return null; } const n = g.X.length, dist = new Float64Array(n).fill(Infinity), next = new Int32Array(n).fill(-1), heap = [[0, door.i]]; dist[door.i] = 0;
    const push = (e) => { heap.push(e); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } }, pop = () => { const top = heap[0], e = heap.pop(); if (heap.length) { heap[0] = e; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= heap[i][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return top; };
    while (heap.length) { const [d, i] = pop(); if (d > dist[i]) continue; for (const [j, e] of g.adj[i]) if (d + e < dist[j]) { dist[j] = d + e; next[j] = i; push([d + e, j]); } } const tree = { dist, next }; g.trees.set(b.id, tree); return tree;
  };
  const ways = new Map(); let waysV = -1;
  // the walk between two buildings: { pts, cum, L }, or null when no street joins them
  const wayOf = (t, a, b) => {
    if (waysV !== Y.version) { ways.clear(); waysV = Y.version; } const key = t.id + a.id + '>' + b.id; if (ways.has(key)) return ways.get(key); let out = null; const g = netOf(t), tree = treeOf(g, b), from = tree && doorOf(g, a);
    if (from && isFinite(tree.dist[from.i])) { const to = doorOf(g, b), pts = [[from.x, from.y]]; for (let i = from.i, k = 0; i >= 0 && k < 9999; i = tree.next[i], k++) pts.push([g.X[i], g.Z[i]]); pts.push([to.x, to.y]); const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); out = { pts, cum, L: cum[cum.length - 1] }; }
    ways.set(key, out); return out;
  };

  // ---------------------------------------------------------------- where everybody is
  const OPEN_AIR = MA.NO_INTERIOR.concat(['market']), PACE = 3200; // feet an hour: slower than people really walk, so that it can be followed
  const spot = (n, b, hours) => { const r = U.rng(Y.seed(n) + U.hashStr(b.id)), a = r() * 6.283, r0 = b.type === 'town_square' || b.type === 'well' ? 0.2 : 0, k = r0 + Math.sqrt(r()) * (0.42 - r0), sway = Math.sin(hours * 7 + a * 3) * 2.2, c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0), lx = Math.cos(a) * k * b.w + sway, ly = Math.sin(a) * k * b.h + Math.cos(hours * 5 + a) * 1.6; return [b.x + lx * c - ly * s, b.y + lx * s + ly * c]; };
  // { in: building } | { out: building, x, y } | { walk: building they are going to, x, y, dir }, always with { q: Y.at() }
  Y.where = (t, s, n, hours) => {
    const q = Y.at(t, s, n, hours), x = Y.town(t, s), b = x.at.get(q.seg.at), a = q.prev && x.at.get(q.prev.at); if (!b) return { q };
    if (a && a !== b && q.since < 0.9) { const w = wayOf(t, a, b); if (w && w.L > 8) { const time = Math.min(U.clamp(w.L / PACE, 0.12, 0.85), (q.seg.b - q.seg.a) * 0.6); if (q.since < time) { const d = q.since / time * w.L; let i = 1; while (i < w.cum.length - 1 && w.cum[i] < d) i++; const p = w.pts[i - 1], r = w.pts[i], f = (d - w.cum[i - 1]) / ((w.cum[i] - w.cum[i - 1]) || 1), side = ((Y.seed(n) % 7) - 3) * 0.9, dx = r[0] - p[0], dy = r[1] - p[1], l = Math.hypot(dx, dy) || 1; return { q, walk: b, from: a, x: p[0] + dx * f - dy / l * side, y: p[1] + dy * f + dx / l * side, dir: dx < 0 ? -1 : 1 }; } } }
    if (OPEN_AIR.includes(b.type)) { const [px, py] = spot(n, b, hours); return { q, out: b, x: px, y: py, dir: 1 }; } return { q, in: b };
  };
  Y.say = (p) => (p.walk ? `On the way to ${F.placeName(p.walk)}: ${p.q.seg.what.charAt(0).toLowerCase()}${p.q.seg.what.slice(1)}` : p.q.seg.what);
  const shown = (n) => app().dmMode || !(n.leader ? n.rec.hidden : false);

  // ---------------------------------------------------------------- in the rooms
  // Who is in a building at an hour, compared with the characters who were placed there:
  // { out: Map(token -> their place), here: Map(token -> their place), guests: [{ floor, o (a token), n, at }] }
  Y.cast = (t, s, b, hours, plan) => {
    const x = Y.town(t, s), it = plan || b.interior, out = new Map(), here = new Map(), guests = [], own = new Set(); if (!it) return { out, here, guests }; const taken = it.floors.map(() => []);
    it.floors.forEach((f, i) => { for (const o of f.objects) { if (o.kind !== 'npc') continue; const n = o.leaderId ? x.byKey.get('L/' + o.leaderId) : o.person && x.byKey.get(s.id + '/' + o.person); if (!n) { taken[i].push([o.x, o.y]); continue; } own.add(n.key); const p = Y.where(t, s, n, hours); if (p.in === b || (!p.in && p.out === b)) { here.set(o, p); taken[i].push([o.x, o.y]); } else out.set(o, p); } });
    for (const n of x.people) { if (own.has(n.key) || !shown(n)) continue; const p = Y.where(t, s, n, hours); if ((p.in || p.out) !== b) continue; const bed = p.q.seg.kind === 'sleep', fl = Math.max(0, bed ? it.floors.findIndex((f) => f.objects.some((o) => /bed|bunk/.test(o.type))) : 0), at = place(it, fl, taken[fl], bed, Y.seed(n)); if (!at) continue; taken[fl].push(at); guests.push({ floor: fl, n, at: p, o: Object.assign({}, token(t, n), { id: 'live:' + n.key, x: at[0], y: at[1], live: n.key }) }); }
    return { out, here, guests };
  };
  const place = (it, i, taken, bed, seed) => {
    const f = it.floors[i], list = [], wall = (p) => (f.lines || []).some((l) => l.kind === 'iwall' && G.distToPolyline(p[0], p[1], l.points, l.closed) < 2); for (const o of f.objects) if (o.kind === 'furniture') { if (bed ? /bed|bunk/.test(o.type) : ['chair', 'stool', 'bench'].includes(o.type)) { if (o.type === 'double_bed') list.push([o.x - 1.4, o.y], [o.x + 1.4, o.y]); else if (o.type === 'bunk') list.push([o.x, o.y - 1], [o.x, o.y + 1.6]); else list.push([o.x, o.y]); } }
    const free = (p, d) => taken.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) > d); const ok = list.filter((p) => free(p, 3.2)); if (ok.length) return ok[seed % ok.length].slice(); const r = U.rng(seed); for (let k = 0; k < 60; k++) { const p = [2.5 + r() * (it.W - 5), it.H * 0.3 + r() * (it.H * 0.7 - 3)]; if (free(p, k < 30 ? 5 : 3.4) && !wall(p) && !f.objects.some((o) => o.kind === 'furniture' && o.type !== 'rug' && G.pointInRect(p[0], p[1], o, 1))) return p; } return taken.length < 30 ? [2.5 + r() * (it.W - 5), it.H * 0.4 + r() * (it.H * 0.6 - 3)] : null;
  };
  // the token that stands for someone: the one in a room if there is one, otherwise what that room would show
  const tokens = new Map(); let tokensV = -1;
  const token = Y.token = (t, n) => {
    if (n.leader) { const x = MA.Leaders.token(world(), n.rec); return x ? x.o : { kind: 'npc', type: n.rec.type, name: n.rec.name, role: MA.Leaders.role(world(), n.rec), w: 3.4, h: 3.4, species: n.rec.species, subrace: n.rec.subrace, skin: n.rec.skin, color: n.rec.color, description: n.rec.description, notes: n.rec.notes, leaderId: n.rec.id }; }
    const p = n.rec, x = t && !n.away ? F.whereIs(t, p) : null; if (x && x.o) return x.o; if (tokensV !== Y.version) { tokens.clear(); tokensV = Y.version; } const key = n.key; if (tokens.has(key)) return tokens.get(key);
    let o = null; if (x && x.b && p.runs === x.b.id && !MA.NO_INTERIOR.includes(x.b.type)) try { for (const f of MA.Interior.create(x.b).floors) for (const q of f.objects) if (q.person === p.id) o = q; } catch (e) { console.warn(e); } // whoever runs a place is written with the room
    o = Y.dress(o || F.token(p, 0, 0), p); tokens.set(key, o); return o;
  };
  // what the user wrote about someone goes along into the room
  Y.dress = (o, p) => { const l = p.life || {}; if (l.desc != null) o.description = l.desc; if (l.notes != null) o.notes = l.notes; if (l.skin) o.skin = l.skin; if (l.mine) delete o.auto; return o; };
  wrap(MA.Interior, 'create', function (base, b, opts = {}) { const it = base.call(this, b, opts); if (opts.legacy) return it; const w = world(); let folk = null; if (w) for (const s of w.settlements) { const t = s.townId && w.towns[s.townId]; if (t && t.folk && t.objects.some((q) => q.id === b.id)) { folk = t.folk; break; } } if (folk) for (const f of it.floors) for (const o of f.objects) if (o.person && (folk.who[o.person] || {}).life) Y.dress(o, folk.who[o.person]); return it; });

  // for the 3D views: the characters of one floor at an hour of today, with guests and without those who are out
  Y.floor = (b, floor, objects, hour, plan) => { // plan: the whole interior, for 3D views that work one out without saving it
    if (!Y.on() || !b || !world()) return objects; const w = world(); for (const s of w.settlements) { const t = s.townId && w.towns[s.townId], q = t && t.objects.find((o) => o.id === b.id); const it = plan || (q && q.interior); if (!q || !it) continue; const day = Math.floor(Y.now(w) / 24), c = Y.cast(t, s, q, hour == null ? Y.now(w) : day * 24 + hour, it), i = it.floors.indexOf(floor); return objects.filter((o) => !c.out.has(o)).concat(c.guests.filter((g) => g.floor === i).map((g) => g.o)); } return objects;
  };

  const IE = MA.InteriorEditor.prototype; let castKey = '', castV = null;
  const castOf = (ed) => { const hours = Y.now(), k = ed.b.id + Math.floor(hours * 20) + '|' + Y.version; if (k !== castKey) { castKey = k; castV = Y.cast(ed.town, ed.stl, ed.b, hours); } return castV; };
  const live = (ed) => Y.on() && ed.town && ed.stl && ed.b; Y.castOf = (ed) => (live(ed) ? castOf(ed) : null);
  wrap(IE, 'drawObject', function (base, ctx, o, z, ...a) { if (o.kind !== 'npc' || !live(this)) return base.call(this, ctx, o, z, ...a); let c; try { c = castOf(this); } catch (e) { console.error(e); } if (!c || !c.out.has(o)) return base.call(this, ctx, o, z, ...a); ctx.save(); ctx.globalAlpha *= 0.28; base.call(this, ctx, o, z, ...a); ctx.restore(); });
  const line = (ctx, text, x, y, z) => MA.draw.text(ctx, text, x, y, { size: Math.max(0.75, 9.5 / z), font: 'IM Fell English', italic: true, color: '#ffe9b8', halo: 'rgba(20,14,8,0.85)', haloW: 0.25 });
  wrap(IE, 'renderOverlay', function (base, ctx) {
    if (live(this)) try { const c = castOf(this), z = this.view.cam.z, i = this.it.cur; this.view.apply(ctx); if (this.layerOn('npc')) { for (const g of c.guests) if (g.floor === i) N.drawToken(ctx, g.o, z); if (z > 9 && !MA.Known) { const f = this.floor.objects; for (const [o, p] of c.here) if (f.includes(o) && !this.isHidden(o)) line(ctx, p.q.seg.what, o.x, o.y + o.w / 2 + 2.1, z); for (const g of c.guests) if (g.floor === i) line(ctx, g.at.q.seg.what, g.o.x, g.o.y + 3.8, z); for (const [o, p] of c.out) if (f.includes(o) && !this.isHidden(o)) line(ctx, 'Out: ' + Y.say(p).replace(/^On the way/, 'on the way'), o.x, o.y + o.w / 2 + 2.1, z); } } } catch (e) { console.error(e); }
    base.call(this, ctx);
  });
  const picking = (ed, e) => ed.many || e.ctrlKey || e.metaKey || e.shiftKey; // selecting several things: somebody who walks by does not get in the way
  wrap(IE, 'pointerDown', function (base, e, wx, wy, ...a) { if (live(this) && this.tool === 'select' && MA.People && !picking(this, e)) { const g = castOf(this).guests.find((q) => q.floor === this.it.cur && Math.hypot(q.o.x - wx, q.o.y - wy) < 1.7); const at = g && this.hitTest(wx, wy), on = at && this.floor.objects.find((o) => o.id === at.id); if (g && (!at || (on && on.kind === 'furniture'))) { this.app._pointerDown = false; MA.People.open(g.n.key); return; } } return base.call(this, e, wx, wy, ...a); });

  // ---------------------------------------------------------------- in the streets
  const COAT = { smith: '#4a4a52', shop: '#2f5f8a', bake: '#d8c7a0', bar: '#8a4b2a', guard: '#7a2f2f', farm: '#6b7a35', mill: '#b9a06a', priest: '#8a6a1f', mage: '#4b3c7a', help: '#7c6a5a', sea: '#2f6f7a', road: '#4f6b2f', note: '#3a3a52', heal: '#3f7a4a', song: '#a83c6c', labour: '#6e4a26', mine: '#5a5048', stable: '#7a5530', noble: '#6b2a5a', ruler: '#8b1a1a', arms: '#5e2020', guild: '#2f4a6a', shady: '#2c2630', odd: '#7d6b4a' };
  const skins = new Map(); const skinOf = (n) => { const r = n.rec, k = [r.species, r.subrace, r.skin, n.key].join(); if (!skins.has(k)) { let c = '#e0b894'; try { const l = MA.Species.lookFor(Object.assign({ id: n.key }, r)); if (l && l.skin) c = l.skin; } catch (e) { /* no look: the usual one */ } if (skins.size > 5000) skins.clear(); skins.set(k, c); } return skins.get(k); };
  const figure = (ctx, n, x, y, k, dir, step) => {
    const small = Y.isChild(n) ? 0.72 : 1, coat = COAT[Y.trade(n)] || COAT.odd; ctx.save(); ctx.translate(x, y); ctx.scale(k * small * dir, k * small); ctx.fillStyle = 'rgba(30,18,8,0.28)'; ctx.beginPath(); ctx.ellipse(0, 2.6, 2.6, 1, 0, 0, 7); ctx.fill(); ctx.strokeStyle = '#2a1d10'; ctx.lineWidth = 0.7; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(-0.8, 1); ctx.lineTo(-0.8 + step, 2.6); ctx.moveTo(0.8, 1); ctx.lineTo(0.8 - step, 2.6); ctx.stroke(); ctx.fillStyle = coat; ctx.beginPath(); ctx.moveTo(-1.8, 1.3); ctx.lineTo(1.8, 1.3); ctx.lineTo(1.1, -2.4); ctx.lineTo(-1.1, -2.4); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(0, -3.6, 1.45, 0, 7); ctx.fillStyle = skinOf(n); ctx.fill(); ctx.stroke(); ctx.restore();
  };
  let street = { key: '', list: [] };
  // everyone who can be seen in the streets now: [{ n, p }]
  const outside = (ed) => { const hours = Y.now(), k = ed.town.id + '|' + hours + '|' + Y.version + app().dmMode; if (street.key === k) return street.list; const x = Y.town(ed.town, ed.stl), list = []; for (const n of x.people) { if (!shown(n)) continue; const p = Y.where(ed.town, ed.stl, n, hours); if (p.x != null) list.push({ n, p }); } list.sort((a, b) => a.p.y - b.p.y); street = { key: k, list }; return list; };
  Y.outside = outside; const TE = MA.TownEditor.prototype; const scale = (z) => U.clamp(z * 1.15, 1.35, 5) / z;
  const near = (ed, wx, wy) => { if (!Y.on() || ed.tool !== 'select' || !ed.layerOn('people')) return null; const z = ed.view.cam.z, k = scale(z); let best = null, d0 = Math.max(4 * k, 6 / z); for (const q of outside(ed)) { const d = Math.hypot(q.p.x - wx, q.p.y - k - wy); if (d < d0) { d0 = d; best = q; } } return best; };
  let hover = null;
  wrap(TE, 'layerList', function (base) { const l = base.call(this); l.splice(l.findIndex((q) => q[0] === 'labels'), 0, ['people', 'People']); return l; });
  wrap(TE, 'renderOverlay', function (base, ctx) {
    if (Y.on() && this.town && this.stl && this.layerOn('people')) try {
      this.view.apply(ctx); const v = this.view, z = v.cam.z, k = scale(z), hours = Y.now(), x0 = v.cam.x - v.vw / 2 / z - 10, x1 = v.cam.x + v.vw / 2 / z + 10, y0 = v.cam.y - v.vh / 2 / z - 10, y1 = v.cam.y + v.vh / 2 / z + 10;
      for (const { n, p } of outside(this)) if (p.x > x0 && p.x < x1 && p.y > y0 && p.y < y1) figure(ctx, n, p.x, p.y, k, p.dir || 1, p.walk ? Math.sin(hours * 260 + Y.seed(n)) * 0.9 : 0);
      if (hover) { const q = outside(this).find((o) => o.n.key === hover); if (q) { MA.draw.text(ctx, q.n.rec.name, q.p.x, q.p.y - 8 * k, { size: 15 / z, font: 'MedievalSharp', color: '#2a1d10', halo: 'rgba(250,243,225,0.95)' }); MA.draw.text(ctx, Y.say(q.p), q.p.x, q.p.y + 6.5 * k, { size: 13 / z, font: 'IM Fell English', italic: true, color: '#3a2817', halo: 'rgba(250,243,225,0.95)' }); } }
    } catch (e) { console.error(e); }
    base.call(this, ctx);
  });
  wrap(TE, 'pointerMove', function (base, e, wx, wy, ...a) { const r = base.call(this, e, wx, wy, ...a), q = this.drag ? null : near(this, wx, wy), k = q ? q.n.key : null; if (k !== hover) { hover = k; app().requestOverlay(); } if (k) app().canvas.style.cursor = 'pointer'; return r; });
  wrap(TE, 'pointerDown', function (base, e, wx, wy, ...a) { const q = MA.People && !picking(this, e) && near(this, wx, wy); if (q) { app()._pointerDown = false; MA.People.open(q.n.key); return; } return base.call(this, e, wx, wy, ...a); });
  // pictures and exports show the plan, not one moment of one day
  for (const P of [TE, IE]) if (P.exportCanvas) wrap(P, 'exportCanvas', function (base, ...a) { silent = true; try { return base.apply(this, a); } finally { silent = false; } });

  // ---------------------------------------------------------------- the time bar
  const SPEEDS = [[1 / 60, 'Slow: a minute a second'], [4 / 60, 'Normal: a day in six minutes'], [15 / 60, 'Fast: a day in a minute and a half'], [1, 'Fastest: an hour a second']]; const T = Y.time = { running: false, speed: 1 };
  const inside = () => { const a = app(); return !!a && !!a.world && (a.mode === 'town' || a.mode === 'interior') && !!a.townEd.stl; }, idle = () => { const a = app(); return !a.transitioning && !document.querySelector('.modal-back') && !(MA.Explore && MA.Explore.active) && !(MA.RM && MA.RM.View && MA.RM.View.on); };
  const dark = () => { const a = app(), hr = Y.now() % 24, night = hr < 5.5 || hr >= 20.5; if (a.night !== night) { a.night = night; a.updateTopbar(); a.requestRender(); } };
  const after = () => { castKey = ''; T.bar(); if (app().mode === 'interior') app().requestRender(); else app().requestOverlay(); };
  // looking at another hour. An hour that has already gone by today is tomorrow's
  T.look = (hour) => { T.pause(); const now = Y.world(world()), day = Math.floor(now / 24); let v = day * 24 + hour; if (v < now) v += 24; Y.view = v; dark(); after(); UI.refreshPanel(); };
  T.play = () => { if (T.running || !inside()) return; const w = world(), a = app(), to = Y.now(w); a.worldEd.checkpoint(); W.state(w); if (to > w.war.hours) W.advance(w, to - w.war.hours); Y.view = null; T.running = true; T.last = T.saved = T.told = performance.now(); T.bar(); requestAnimationFrame(frame); };
  T.pause = () => { if (!T.running) return; T.running = false; app().changed(); UI.refreshPanel(); T.bar(); };
  T.toggle = () => (T.running ? T.pause() : T.play());
  const busy = () => { const p = $('#panel'); return p && (p.contains(document.activeElement) || p.matches(':active')); };
  const frame = (now) => {
    if (!T.running) return; if (!inside()) { T.running = false; T.bar(); return; } const dt = Math.min(0.1, (now - T.last) / 1000); T.last = now; const a = app();
    if (idle()) { W.advance(world(), SPEEDS[T.speed][0] * dt); dark(); if (a.mode === 'interior') { const k = castKey; castOf(a.intEd); if (k !== castKey) a.requestRender(); } else a.requestOverlay(); if (now - T.told > 400) { T.told = now; T.bar(); if (UI.tab === 'props' && !a._pointerDown && !busy() && now - (T.panel || 0) > 2000) { T.panel = now; UI.refreshPanel(); } } if (now - T.saved > 20000) { T.saved = now; keep = true; try { a.changed(); } finally { keep = false; } } }
    requestAnimationFrame(frame);
  };
  let keep = false; // saving while time runs: nobody's day has changed
  const ICON = { play: '<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></svg>', pause: '<svg viewBox="0 0 24 24"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>' };
  const build = () => {
    const st = $('#stage'); if (!st || $('#lifebar')) return; const dial = h('input', { id: 'lb-dial', type: 'range', min: 0, max: 23.75, step: 0.25, 'aria-label': 'Time of day', title: 'Look at another time of day' }); dial.addEventListener('input', () => T.look(+dial.value)); dial.addEventListener('keydown', (e) => e.stopPropagation());
    st.appendChild(h('div', { id: 'lifebar', role: 'toolbar', 'aria-label': 'Daily life' }, h('button', { id: 'lb-play', type: 'button', onclick: T.toggle }), h('div', { id: 'lb-now' }), dial, h('div', { class: 'wb-speeds' }, SPEEDS.map(([, t], i) => h('button', { type: 'button', class: 'wb-speed', title: t, 'aria-label': t, onclick: () => { T.speed = i; T.bar(); } }, '›'.repeat(i + 1)))),
      h('button', { id: 'lb-reset', class: 'clock-reset', type: 'button', title: 'Set the clock back to Day 1', 'aria-label': 'Set the clock back to Day 1', html: MA.icon.svg('anticlockwise-rotation'), onclick: () => MA.WarUI.reset() }),
      h('button', { id: 'lb-on', type: 'button', onclick: () => { if (Y.on()) T.pause(); MA.Prefs.set('dailyLife', !Y.on()); hover = null; after(); app().requestRender(); UI.refreshPanel(); }, html: MA.icon.svg('meeple') + '<span>Daily life</span>' }))); T.bar();
  };
  T.bar = () => {
    if (MA.WarUI.clockButton) MA.WarUI.clockButton(); const el = $('#lifebar'); if (!el || !world()) return; const hours = Y.now(), day = Math.floor(hours / 24), on = Y.on(); el.classList.toggle('off', !on); const text = `${W.dayName(hours, world())}, ${Y.clock(hours)}`, d = $('#lb-now'); if (d.textContent !== text) d.textContent = text; d.title = Y.isRest(day) ? 'A day of rest' : 'Time in this world'; d.classList.toggle('rest', Y.isRest(day)); const dial = $('#lb-dial'); if (document.activeElement !== dial || T.running) dial.value = hours % 24;
    const p = $('#lb-play'); if (p._r !== T.running) { p._r = T.running; p.innerHTML = T.running ? ICON.pause : ICON.play; p.title = T.running ? 'Pause time' : 'Run time. It is the same time everywhere in this world, so armies march too'; p.setAttribute('aria-label', T.running ? 'Pause time' : 'Run time'); p.classList.toggle('on', T.running); }
    el.querySelectorAll('.wb-speed').forEach((b, i) => { b.classList.toggle('on', i === T.speed); b.setAttribute('aria-pressed', i === T.speed ? 'true' : 'false'); }); const o = $('#lb-on'); o.classList.toggle('on', on); o.setAttribute('aria-pressed', on ? 'true' : 'false'); o.title = on ? 'Hide the townsfolk and their day' : 'Show the townsfolk going about their day';
  };

  // ---------------------------------------------------------------- hooks
  const boot = () => {
    const a = MA.app; build(); let lit = null; // day or night as the user had it before coming in
    wrap(a, 'enterTown', async function (base, ...q) { const was = this.mode; Y.view = null; Y.forget(); const r = await base.apply(this, q); if (this.mode === 'town' && was === 'world') lit = this.night; T.bar(); return r; });
    wrap(a, 'exitToWorld', function (base, ...q) { T.pause(); Y.view = null; hover = null; if (lit !== null && this.mode !== 'cave') { this.night = lit; lit = null; } return base.apply(this, q); });
    wrap(a, 'setWorld', function (base, ...q) { T.running = false; Y.view = null; Y.forget(); const r = base.apply(this, q); T.bar(); return r; });
    wrap(a, 'changed', function (base, ...q) { if (!keep) { Y.forget(); castKey = ''; street.key = ''; } return base.apply(this, q); });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(window.MA);
