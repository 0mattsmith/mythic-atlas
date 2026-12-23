/* D&D Map Builder - what events do to the town plan: damaged and ruined buildings, flood water and rubble, homes for families
   who move in, and camps that grow step by step from a campfire to a town (the steps are EV.STEPS in events.js).

   EV.Town.fit(world, settlement, town) brings a plan in line with the settlement. It can be called at any time and only
   changes what is out of date. Everything it marks, so that it can be put back again:
     building.hurt    the style it had before it was damaged       building.spared  the user changed it: left alone
     building.camp    built by a camp                              object / poly .ev  belongs to an event and goes when the place is rebuilt
     town.wrecked     { h, how }   the wreck this plan shows
     town.camp        { n (steps built), x, y (the campfire), a (direction of the street), roads: {main, cross}, fallen: tents and stores to clear } */
'use strict';
(function (MA) {
  const U = MA.util, G = MA.geom, EV = MA.Events, F = MA.Folk, SF = MA.SettlementFolk, C = MA.Characters, TD = MA.townDraw, W = MA.War;
  const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, base, ...a); }; };
  const Town = EV.Town = {}, clamp = U.clamp, hash = (t) => (U.hashStr(t) % 100003) / 100003;
  const DECOR = { log_pile: { name: 'Log Pile', w: 16, h: 8, icon: 'log' }, raft: { name: 'Raft', w: 18, h: 11, icon: 'raft' }, workbench: { name: 'Workbench', w: 10, h: 5, icon: 'hammer-nails' }, drying_rack: { name: 'Drying Rack', w: 11, h: 5, icon: 'fishing-net' } };
  for (const k in DECOR) if (!MA.DECOR[k]) MA.DECOR[k] = DECOR[k];

  // ---------------------------------------------------------------- damage
  const WHOLE = ['bridge', 'ford', 'well', 'town_square', 'farm', 'wall_section', 'ancient_ruins', 'market', 'training_ground'];
  const buildings = (t) => t.objects.filter((o) => o.kind === 'building');
  const waterLines = (t) => t.lines.filter((l) => /^(river|stream|canal)$/.test(l.kind)), waterPolys = (t) => t.polys.filter((p) => p.kind === 'water');
  const inPoly = (p, x, y) => G.pointInPoly(x, y, p.points) && !(p.holes || []).some((q) => G.pointInPoly(x, y, q));
  const inWater = (t, x, y, pad = 0) => waterPolys(t).some((p) => inPoly(p, x, y) || (pad && G.distToPolyline(x, y, p.points, true) < pad)) || waterLines(t).some((l) => G.distToPolyline(x, y, l.points) < l.width / 2 + pad);
  const damage = (w, s, t) => {
    const v = s.harm ? s.harm.v : 0, h = W.state(w).hours, k = s.wreck, tag = k ? k.h : 0;
    for (const b of buildings(t)) {
      if (b.burnt && b.burnt <= h) delete b.burnt; if (b.bare && b.bare <= h) delete b.bare; if (WHOLE.includes(b.type)) continue; if (b.hurt != null && b.style !== 'ruined') { delete b.hurt; b.spared = tag || Math.ceil(v); } if (!k && !v && !b.burnt) delete b.spared;
      const r = hash(b.id + 'd'), drowned = k && k.how === 'flooded' && t.polys.some((p) => p.flood && inPoly(p, b.x, b.y)); const bad = !!b.burnt || (k ? (k.how === 'flooded' ? drowned || r < 0.45 : r < 0.88) : v >= 18 + 80 * r) && b.spared == null;
      if (bad && b.style !== 'ruined') { b.hurt = b.style || ''; b.style = 'ruined'; } else if (!bad && b.hurt != null) { b.style = b.hurt; delete b.hurt; }
    }
  };

  // ---------------------------------------------------------------- a flood that stays
  // The water spreads from the water that is already there, or from one side, until about half of the plan is under it
  const contour = (V, nx, ny, S, level) => { // closed outlines of everything below the level. The outermost ring of samples counts as dry
    const at = (i, j) => (i <= 0 || j <= 0 || i >= nx - 1 || j >= ny - 1 ? level + 1 : V[j * nx + i]), seg = new Map(), id = (i, j, side) => (side ? 'v' : 'h') + i + ',' + j; // h: between (i,j) and (i+1,j); v: between (i,j) and (i,j+1)
    const spot = (k) => { const [i, j] = k.slice(1).split(',').map(Number), a = at(i, j), b = k[0] === 'h' ? at(i + 1, j) : at(i, j + 1), q = clamp((level - a) / (b - a || 1), 0.02, 0.98); return k[0] === 'h' ? [(i + q) * S, j * S] : [i * S, (j + q) * S]; };
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const A = at(i, j) < level, B = at(i + 1, j) < level, D = at(i + 1, j + 1) < level, E = at(i, j + 1) < level; const n = id(i, j, 0), e = id(i + 1, j, 1), s = id(i, j + 1, 0), w = id(i, j, 1), add = (a, b) => { (seg.get(a) || seg.set(a, []).get(a)).push(b); (seg.get(b) || seg.set(b, []).get(b)).push(a); }; const c = (A ? 1 : 0) + (B ? 2 : 0) + (D ? 4 : 0) + (E ? 8 : 0);
      if (c === 1 || c === 14) add(n, w); else if (c === 2 || c === 13) add(n, e); else if (c === 3 || c === 12) add(w, e); else if (c === 4 || c === 11) add(e, s); else if (c === 6 || c === 9) add(n, s); else if (c === 7 || c === 8) add(w, s); else if (c === 5) { add(n, e); add(w, s); } else if (c === 10) { add(n, w); add(e, s); } }
    const out = []; while (seg.size) { const first = seg.keys().next().value, P = [first]; let k = first; for (;;) { const nb = seg.get(k), nx1 = nb && nb.pop(); if (!nb || !nb.length) seg.delete(k); if (!nx1) break; const q = seg.get(nx1); if (q) { const i = q.indexOf(k); if (i >= 0) q.splice(i, 1); if (!q.length) seg.delete(nx1); } if (nx1 === first) break; P.push(nx1); k = nx1; } if (P.length > 7) out.push(P.map(spot)); } return out;
  };
  const areaOf = (P) => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a / 2); };
  const flood = (t) => {
    const S = 14, nx = Math.ceil(t.W / S) + 3, ny = Math.ceil(t.H / S) + 3, V = new Float32Array(nx * ny), nz = U.makeNoise(U.hashStr(t.id) % 99991), P = waterPolys(t).filter((p) => !p.bog), L = waterLines(t), side = Math.floor(hash(t.id + 's') * 4), vals = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = (i - 1) * S, y = (j - 1) * S; let d = 1e9; for (const p of P) d = Math.min(d, inPoly(p, x, y) ? 0 : G.distToPolyline(x, y, p.points, true)); for (const l of L) d = Math.min(d, Math.max(0, G.distToPolyline(x, y, l.points) - l.width / 2)); if (d === 1e9) d = [x, t.W - x, y, t.H - y][side]; const v = d + nz(x / 95, y / 95) * 85 + nz(x / 32 + 40, y / 32) * 18; V[j * nx + i] = v; vals.push(v); }
    vals.sort((a, b) => a - b); const loops = contour(V, nx, ny, S, vals[Math.floor(vals.length * 0.5)]).map((P) => P.map((p) => [+(p[0] - S).toFixed(1), +(p[1] - S).toFixed(1)])).map((P) => [P, areaOf(P)]).filter((q) => q[1] > 900).sort((a, b) => b[1] - a[1]), polys = [];
    for (const [R] of loops) { const own = polys.filter((q) => G.pointInPoly(R[0][0], R[0][1], q.points)).pop(); if (own && !own.holes.some((h) => G.pointInPoly(R[0][0], R[0][1], h))) own.holes.push(R); else polys.push({ id: U.uid('pl'), kind: 'water', points: R, name: polys.length || P.some((q) => q.name) ? '' : 'Floodwater', color: '', bog: true, flood: 1, ev: 1, holes: [] }); }
    for (const p of polys) if (!p.holes.length) delete p.holes; t.polys.push(...polys);
  };
  const decor = (t, type, x, y, o) => { const d = MA.DECOR[type], q = Object.assign({ id: U.uid('ob'), kind: 'decor', type, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, w: d.w, h: d.h, rot: 0, color: '' }, o); t.objects.push(q); return q; };
  const poi = (t, type, x, y, name, notes, more) => { const o = Object.assign({ id: U.uid('ob'), kind: 'poi', type, x, y, w: 8, h: 8, rot: 0, name, notes, hidden: false, color: MA.POIS[type].color }, more); t.objects.push(o); return o; };
  const wrecked = (w, s, t) => {
    const k = s.wreck, sig = k ? k.h : null; if ((t.wrecked ? t.wrecked.h : null) === sig) return; if (t.wrecked) { t.polys = t.polys.filter((p) => !(p.flood && p.ev)); t.objects = t.objects.filter((o) => !o.ev); delete t.wrecked; } if (!k) return;
    t.wrecked = { h: k.h, how: k.how }; const r = U.rng(U.hashStr(t.id + k.h)), bs = buildings(t).filter((b) => !WHOLE.includes(b.type)), wet = k.how === 'flooded'; if (wet) flood(t); const under = (x, y) => t.polys.some((p) => p.flood && inPoly(p, x, y));
    for (const b of bs) for (let i = wet ? 1 : 3; i > 0; i--) { if (r() < 0.35) continue; const a = r() * 6.283, d = Math.max(b.w, b.h) * (0.55 + r() * 0.4), x = b.x + Math.cos(a) * d, y = b.y + Math.sin(a) * d; if (x < 6 || y < 6 || x > t.W - 6 || y > t.H - 6) continue; if (wet && under(x, y)) decor(t, r() < 0.5 ? 'barrels' : 'crates', x, y, { rot: r() * 6, ev: 1 }); else decor(t, r() < 0.75 ? 'rock' : 'boulder', x, y, { rot: r() * 6, w: 6 + r() * 6, h: 5 + r() * 5, color: '#8f887a', ev: 1 }); }
    if (wet) for (let i = 0, n = 0; i < 60 && n < 3; i++) { const x = r() * t.W, y = r() * t.H; if (under(x, y) && !bs.some((b) => Math.hypot(b.x - x, b.y - y) < 40)) { decor(t, 'boat', x, y, { rot: r() * 6, ev: 1 }); n++; } }
    else { const c = bs[Math.floor(r() * bs.length)]; if (c) poi(t, 'danger', c.x + c.w / 2 + 8, c.y, 'Unsafe ruins', `Broken by ${k.by}. Beams may still fall, and someone has been digging here.`, { ev: 1 }); }
  };

  // ---------------------------------------------------------------- finding room
  const reach = (o) => Math.hypot(o.w, o.h) / 2;
  const isTree = (o) => o.kind === 'decor' && /tree|bush|rock|boulder|flowers/.test(o.type);
  const corners = (o, pad) => { const c = Math.cos(o.rot || 0), s = Math.sin(o.rot || 0), a = o.w / 2 + pad, b = o.h / 2 + pad; return [[-a, -b], [a, -b], [a, b], [-a, b]].map(([x, y]) => [o.x + x * c - y * s, o.y + x * s + y * c]); };
  const cross = (A, B) => { for (const [P, Q] of [[A, B], [B, A]]) for (let i = 0; i < 4; i++) { const a = P[i], b = P[(i + 1) % 4], nx = b[1] - a[1], ny = a[0] - b[0]; let p0 = 1e9, p1 = -1e9, q0 = 1e9, q1 = -1e9; for (const p of P) { const d = p[0] * nx + p[1] * ny; p0 = Math.min(p0, d); p1 = Math.max(p1, d); } for (const p of Q) { const d = p[0] * nx + p[1] * ny; q0 = Math.min(q0, d); q1 = Math.max(q1, d); } if (p1 <= q0 || q1 <= p0) return false; } return true; };
  const fits = (t, o, pad = 3, road = 3) => {
    const c = corners(o, pad), R = reach(o); if (c.some(([x, y]) => x < 8 || y < 8 || x > t.W - 8 || y > t.H - 8)) return false; const pts = c.concat([[o.x, o.y]], c.map((p, i) => [(p[0] + c[(i + 1) % 4][0]) / 2, (p[1] + c[(i + 1) % 4][1]) / 2]));
    for (const q of t.objects) { if (q === o || isTree(q) || q.kind === 'label' || q.kind === 'poi') continue; if (Math.hypot(q.x - o.x, q.y - o.y) < R + reach(q) + pad && cross(c, corners(q, 0))) return false; }
    if (pts.some(([x, y]) => inWater(t, x, y, 6))) return false; for (const l of t.lines) { if (/river|stream|canal/.test(l.kind)) continue; const pad2 = l.width / 2 + (/road|path/.test(l.kind) ? road : 3); if (pts.some(([x, y]) => G.distToPolyline(x, y, l.points, l.closed) < pad2)) return false; } return true;
  };
  const put = (t, o) => { t.objects = t.objects.filter((q) => !(isTree(q) && !q.ev && Math.hypot(q.x - o.x, q.y - o.y) < R1(o, q))); t.objects.push(o); return o; }, R1 = (o, q) => reach(o) + q.w * 0.45;
  const around = (t, r, make, x, y, a, b, pad) => { for (let i = 0; i < 260; i++) { const g = r() * 6.283, d = a + (b - a) * (i / 260) + r() * 8, o = make(x + Math.cos(g) * d, y + Math.sin(g) * d, g); if (fits(t, o, pad)) return put(t, o); } return null; };
  const piece = (type, o) => (x, y, g) => { const d = MA.DECOR[type]; return Object.assign({ id: U.uid('ob'), kind: 'decor', type, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, w: d.w, h: d.h, rot: +(g + Math.PI / 2).toFixed(2), color: '', camp: 1 }, o); };
  // the nearest free plot along the streets, facing them
  const lot = (t, type, w, h, from) => {
    const def = MA.BUILDINGS[type]; let best = null, bd = 1e9; for (const l of t.lines) { if (!/^(road|road_main|path)$/.test(l.kind) || l.points.length < 2) continue; for (let i = 1; i < l.points.length; i++) { const p = l.points[i - 1], q = l.points[i], len = Math.hypot(q[0] - p[0], q[1] - p[1]), a = Math.atan2(q[1] - p[1], q[0] - p[0]); for (let d = 0; d < len; d += 9) for (const k of [1, -1]) {
      const off = l.width / 2 + (h || def.h) / 2 + 5, x = p[0] + Math.cos(a) * d - Math.sin(a) * off * k, y = p[1] + Math.sin(a) * d + Math.cos(a) * off * k, m = Math.hypot(x - from.x, y - from.y); if (m >= bd) continue; const o = { x, y, w: w || def.w, h: h || def.h, rot: +(a + (k > 0 ? 0 : Math.PI)).toFixed(3) }; if (fits(t, o, 4)) { bd = m; best = o; } } } } return best;
  };

  // ---------------------------------------------------------------- people move in
  const inside = (s, f) => { const was = C.here; C.here = s; try { return f(); } finally { C.here = was; } };
  const build = (t, s, type, p, o) => inside(s, () => { const b = MA.Town.newBuilding(type, Math.round(p.x), Math.round(p.y), null, p.rot || 0); b.w = p.w || b.w; b.h = p.h || b.h; b.camp = 1; Object.assign(b, o); MA.Lore.fill(b, U.rng(U.hashStr(b.id))); return put(t, b); });
  const lodge = (w, s, t, b, fam, from) => { // a family takes over a house, with everyone in it keeping their relatives
    const folk = t.folk || (t.folk = { n: 0, who: {}, done: {} }), ids = {}, people = U.deepClone(fam.people); for (const p of people) ids[p.id] = 'p' + (++folk.n); const kin = (v) => (typeof v !== 'string' ? v : /^[#@]/.test(v) ? v : ids[v] || ''), head = people.find((p) => p.age !== 'child') || people[0];
    for (const p of people) { p.id = ids[p.id]; p.home = p.at = b.id; p.work = ''; delete p.runs; if (p.spouse) { p.spouse = kin(p.spouse); if (!p.spouse) delete p.spouse; } if (p.parents) { p.parents = p.parents.map(kin).filter(Boolean); if (!p.parents.length) delete p.parents; } folk.who[p.id] = p; }
    b.owner = head.name; b.npcs = people.length > 1 ? head.name + ' and family' : head.name; delete b.vacant; folk.done[b.id] = 1; b.description = from ? `Home of the ${fam.name} family, who came from ${from}.` : `Home of the ${fam.name} family.`; if (b.interior) { const fl = b.interior.floors[0]; for (const p of people) F.putIn(b.interior, fl, p); }
    if (MA.Kin && MA.Kin.arrive) MA.Kin.arrive(t, people);
  };
  const HOUSE = ['cottage', 'cottage', 'wooden_house'];
  const centreOf = (t) => { if (t.camp) return t.camp; const b = buildings(t).filter((o) => o.type !== 'farm'); return b.length ? { x: b.reduce((a, o) => a + o.x, 0) / b.length, y: b.reduce((a, o) => a + o.y, 0) / b.length } : { x: t.W / 2, y: t.H / 2 }; };
  const newHome = (t, s, r, vacant) => {
    const free = vacant && buildings(t).find((b) => b.vacant && !b.owner && F.HOMES.includes(b.type) && b.style !== 'ruined'); if (free) return free; const type = r.pick(HOUSE), c = centreOf(t); let p = lot(t, type, 0, 0, c); if (!p) for (let i = 0; i < 300 && !p; i++) { const g = r() * 6.283, d = 60 + i * 1.6, q = { x: c.x + Math.cos(g) * d, y: c.y + Math.sin(g) * d, w: 24, h: 19, rot: g + Math.PI / 2 }; if (fits(t, q, 5)) p = q; }
    return p ? build(t, s, type, p, { owner: 'x' }) : null;
  };
  const moveIn = (w, s, t) => {
    if (!s.newcomers || !s.newcomers.length || (SF && !SF.habitable(s))) return; if (t.camp && t.camp.n < CABINS) { tents(w, s, t); return; }
    if (!t.folk && F) F.settle(t, s); const r = U.rng(U.hashStr(t.id + buildings(t).length)), rest = []; for (const q of s.newcomers) { const left = []; for (const f of q.fams) { const b = f.people.length ? newHome(t, s, r, true) : null; if (b) lodge(w, s, t, b, f, q.from); else left.push(f); } if (left.length) rest.push(Object.assign({}, q, { fams: left })); }
    if (rest.length) s.newcomers = rest; else delete s.newcomers; if (t.camp) clearTents(t);
  };

  // ---------------------------------------------------------------- a camp
  const CABINS = EV.STEPS.findIndex((q) => q.what === 'cabins') + 1, FIRST = EV.STEPS.findIndex((q) => q.what === 'cabin') + 1, TENTS = ['#c9b48a', '#b89a6a', '#a8a07a', '#c4a27a'];
  const clearTents = (t) => { t.objects = t.objects.filter((o) => !(o.tent && o.camp)); };
  const tents = (w, s, t) => {
    if (!t.camp || t.camp.n < 2) return; const fams = (s.newcomers || []).flatMap((q) => q.fams.map((f) => [f, q.from])), r = U.rng(U.hashStr(t.id + 't')), have = new Set(t.objects.filter((o) => o.tent && o.kind === 'decor').map((o) => o.tent)); for (const [f, from] of fams) {
      const k = f.name + (f.people[0] || {}).name; if (have.has(k)) continue; have.add(k); const o = around(t, r, piece('tent', { tent: k, color: r.pick(TENTS) }), t.camp.x, t.camp.y, 26, 90, 4); if (o) poi(t, 'poi', o.x, o.y - 11, `The ${f.name} family`, `From ${from}: ${EV.list(f.people.map((p) => p.name + (p.age === 'child' ? ' (child)' : p.role && p.role !== 'Townsperson' ? `, ${p.role.toLowerCase()}` : '')))}.`, { tent: k, camp: 1 }); }
  };
  // the way along the river, and one away from it
  const street = (t, c, key) => {
    const ext = c.ext || 70, a = key === 'main' ? c.a : c.a + Math.PI / 2, nz = U.makeNoise(U.hashStr(t.id + key) % 9973), one = (k) => { const out = []; for (let d = key === 'main' ? 0 : 0; d <= ext * (key === 'main' ? 1 : 0.85); d += 16) { const off = nz(d * k / 90, 3) * 26 - nz(0, 3) * 26, x = c.x + 9 * Math.cos(c.a + Math.PI / 2) + Math.cos(a) * d * k - Math.sin(a) * off, y = c.y + 9 * Math.sin(c.a + Math.PI / 2) + Math.sin(a) * d * k + Math.cos(a) * off; if (x < 12 || y < 12 || x > t.W - 12 || y > t.H - 12 || inWater(t, x, y, 10) || buildings(t).some((b) => { const q = Math.cos(-b.rot), z = Math.sin(-b.rot), dx = x - b.x, dy = y - b.y; return Math.abs(dx * q - dy * z) < b.w / 2 + 4 && Math.abs(dx * z + dy * q) < b.h / 2 + 4; })) break; out.push([Math.round(x * 10) / 10, Math.round(y * 10) / 10]); } return out; };
    const P = one(1), N = one(-1), pts = N.slice(1).reverse().concat(P); if (pts.length < 2) return; c.roads = c.roads || {}; let l = t.lines.find((q) => q.id === c.roads[key]); const kind = c.road || 'path', width = MA.TOWN_LINES[kind].width; if (!l) { l = { id: U.uid('ln'), kind, points: pts, width, closed: false, name: '', camp: 1 }; t.lines.push(l); c.roads[key] = l.id; } else { l.points = pts; if (l.kind !== kind && /path|road/.test(l.kind)) { l.kind = kind; l.width = width; } }
    t.objects = t.objects.filter((o) => !(isTree(o) && G.distToPolyline(o.x, o.y, pts) < width / 2 + o.w * 0.35) && !(o.camp && o.kind === 'decor' && !o.tent && !/campfire|raft/.test(o.type) && G.distToPolyline(o.x, o.y, pts) < width / 2 + 3));
  };
  const shore = (t, x, y, max) => { let best = null, bd = max; for (let a = 0; a < 48; a++) { const dx = Math.cos(a / 48 * 6.283), dy = Math.sin(a / 48 * 6.283); for (let d = 4; d < bd; d += 4) { const X = x + dx * d, Y = y + dy * d; if (X < 4 || Y < 4 || X > t.W - 4 || Y > t.H - 4) break; if (inWater(t, X, Y)) { bd = d; best = { x: X, y: Y, a: Math.atan2(dy, dx), d }; break; } } } return best; };
  // a free stretch of bank near the camp for a raft or a jetty
  const berth = (t, c) => { const used = t.objects.filter((o) => o.type === 'raft' || o.type === 'jetty'); let best = null, bd = 1e9; for (let k = -9; k <= 9; k++) { const x = c.x + Math.cos(c.a) * k * 12, y = c.y + Math.sin(c.a) * k * 12; if (x < 10 || y < 10 || x > t.W - 10 || y > t.H - 10 || inWater(t, x, y)) continue; const q = shore(t, x, y, 240); if (!q || used.some((o) => Math.hypot(o.x - q.x, o.y - q.y) < 30)) continue; const d = Math.hypot(q.x - c.x, q.y - c.y) + Math.abs(k); if (d < bd) { bd = d; best = q; } } return best; };
  const site = (t, r) => { // the campfire: on dry ground, a stone's throw from the water
    const mid = { x: t.W / 2, y: t.H / 2 }; let c = null, q = inWater(t, mid.x, mid.y) ? null : shore(t, mid.x, mid.y, Math.max(t.W, t.H)); if (q) { const k = Math.max(0, q.d - 95); c = { x: mid.x + Math.cos(q.a) * k, y: mid.y + Math.sin(q.a) * k }; } else for (let i = 0; i < 400 && !c; i++) { const g = r() * 6.283, d = i * 0.9, x = mid.x + Math.cos(g) * d, y = mid.y + Math.sin(g) * d; if (!inWater(t, x, y, 60)) c = { x, y }; }
    c = c || mid; if (inWater(t, c.x, c.y, 20)) c = mid; q = shore(t, c.x, c.y, 260); return { x: Math.round(c.x), y: Math.round(c.y), a: q ? q.a + Math.PI / 2 : r() * 3.14, n: 0, ext: 70 };
  };
  const STORY = { store: ['general_store'], tavern: ['tavern'], smith: ['blacksmith'], mill: ['windmill'], stables: ['stables'], bakery: ['bakery'], temple: ['temple'], inn: ['inn'], post: ['trading_post'], tower: ['guard_tower'], shrine: ['shrine'] };
  const home = (t, s, r) => { const b = newHome(t, s, r); if (!b) return; b.owner = ''; b.npcs = ''; b.description = ''; inside(s, () => MA.Lore.fill(b, U.rng(U.hashStr(b.id + 'h')))); };
  const step = (w, s, t, q, r) => {
    const c = t.camp, near = (type, o, a, b) => around(t, r, piece(type, o), c.x, c.y, a, b, 2), wide = (n) => { c.ext = Math.max(c.ext, n); street(t, c, 'main'); if (c.roads && c.roads.cross) street(t, c, 'cross'); };
    switch (q.what) {
      case 'fire': t.objects = t.objects.filter((o) => !isTree(o) || Math.hypot(o.x - c.x, o.y - c.y) > 34); decor(t, 'campfire', c.x, c.y, { w: 8, h: 8, camp: 1 }); near('log_pile', { w: 13, h: 4 }, 10, 16); near('log_pile', { w: 13, h: 4 }, 10, 18); break;
      case 'tents': c.n = Math.max(c.n, 2); tents(w, s, t); break;
      case 'wood': { const T = t.objects.filter((o) => /_tree$/.test(o.type)).sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y)).slice(0, 7); t.objects = t.objects.filter((o) => !T.includes(o)); near('log_pile', {}, 24, 60); near('log_pile', {}, 24, 70); break; }
      case 'stores': near('crates', {}, 18, 60); near('barrels', {}, 18, 60); near('crates', {}, 20, 70); near('tent', { w: 20, h: 15, color: '#8a8266' }, 30, 90); break;
      case 'racks': near('drying_rack', {}, 24, 70); near('drying_rack', {}, 24, 80); break;
      case 'bench': near('workbench', {}, 20, 60); near('barrels', {}, 24, 70); break;
      case 'raft': { const k = berth(t, c); if (k) { decor(t, 'raft', k.x + Math.cos(k.a) * 7, k.y + Math.sin(k.a) * 7, { rot: k.a + Math.PI / 2, camp: 1 }); decor(t, 'log_pile', k.x - Math.cos(k.a) * 16, k.y - Math.sin(k.a) * 16, { rot: k.a, camp: 1 }); } else near('cart', {}, 26, 80); break; }
      case 'jetty': { const k = berth(t, c); if (k) build(t, s, 'jetty', { x: k.x + Math.cos(k.a) * 8, y: k.y + Math.sin(k.a) * 8, rot: k.a + Math.PI / 2 }); else near('banner', {}, 40, 90); break; }
      case 'cabin': { street(t, c, 'main'); const n = s.newcomers && s.newcomers[0], f = n && n.fams[0], b = newHome(t, s, r); if (b && f) { b.name = `The ${f.name} cabin`; lodge(w, s, t, b, f, n.from); n.fams.shift(); if (!n.fams.length) s.newcomers.shift(); if (!s.newcomers.length) delete s.newcomers; const k = f.name + (f.people[0] || {}).name; t.objects = t.objects.filter((o) => o.tent !== k); } else if (b) { b.owner = ''; b.npcs = ''; inside(s, () => MA.Lore.fill(b)); } break; }
      case 'patch': near('crops', {}, 50, 130); break;
      case 'cabins': c.n = CABINS; wide(95); street(t, c, 'cross'); moveIn(w, s, t); clearTents(t); break;
      case 'well': { const p = around(t, r, (x, y) => ({ x, y, w: 10, h: 10, rot: 0, id: 'x', kind: 'decor', type: 'well' }), c.x, c.y, 16, 70, 3); if (p) { t.objects = t.objects.filter((o) => o !== p); build(t, s, 'well', p); } break; }
      case 'pen': near('animal_pen', {}, 60, 150); near('haybale', {}, 60, 150); break;
      case 'farm': { const f = around(t, r, (x, y) => ({ id: 'x', kind: 'x', x, y, w: 104, h: 66, rot: +(c.a + (r() - 0.5) * 0.5).toFixed(2) }), c.x, c.y, 120, 330, 4); if (f) { t.objects = t.objects.filter((o) => o !== f); build(t, s, 'farm', f); } break; }
      case 'trail': wide(150); break;
      case 'home': wide(c.ext + 14); home(t, s, r); break;
      case 'house': wide(c.ext + 12); home(t, s, r); home(t, s, r); break;
      case 'fence': fence(t, c); break;
      case 'market': { c.road = 'road'; wide(c.ext + 20); const p = lot(t, 'market', 60, 60, c) || lot(t, 'market', 44, 44, c); if (p) build(t, s, 'market', p); near('market_stall', { color: '#4a7a9a' }, 20, 110); near('market_stall', {}, 20, 110); near('produce', {}, 20, 110); break; }
      default: { const type = (STORY[q.what] || [])[0]; if (!type) break; wide(c.ext + 8); const p = lot(t, type, 0, 0, c) || around(t, r, (x, y, g) => ({ id: 'x', kind: 'x', x, y, w: MA.BUILDINGS[type].w, h: MA.BUILDINGS[type].h, rot: g }), c.x, c.y, 50, 300, 4); if (p) { t.objects = t.objects.filter((o) => o !== p); build(t, s, type, p); } }
    }
  };
  // a palisade around everything, open where the water and the streets are
  const fence = (t, c) => {
    const N = 40, far = new Array(N).fill(70), ox = c.x, oy = c.y; for (const b of buildings(t)) if (b.type !== 'farm') for (const [x, y] of corners(b, 14)) { const a = Math.atan2(y - oy, x - ox), d = Math.hypot(x - ox, y - oy), i = Math.round((a / 6.283 + 1) * N) % N; for (const k of [-1, 0, 1]) far[(i + k + N) % N] = Math.max(far[(i + k + N) % N], d); }
    for (let n = 0; n < 3; n++) for (let i = 0; i < N; i++) far[i] = Math.max(far[i], (far[(i + 1) % N] + far[(i + N - 1) % N]) / 2); const roads = t.lines.filter((l) => /road|path/.test(l.kind)), farms = buildings(t).filter((b) => b.type === 'farm'), D = N * 4, runs = []; let run = null, first = null;
    for (let i = 0; i <= D; i++) { const f = (i % D) / 4, k = Math.floor(f), d = far[k] + (far[(k + 1) % N] - far[k]) * (f - k) + 6, a = f / N * 6.283, p = [Math.round((ox + Math.cos(a) * d) * 10) / 10, Math.round((oy + Math.sin(a) * d) * 10) / 10]; const ok = p[0] > 6 && p[1] > 6 && p[0] < t.W - 6 && p[1] < t.H - 6 && !inWater(t, p[0], p[1], 4) && !roads.some((l) => G.distToPolyline(p[0], p[1], l.points) < l.width / 2 + 6) && !farms.some((b) => G.pointInPoly(p[0], p[1], corners(b, 4))); if (i === 0) first = ok; if (ok) { if (!run) runs.push(run = []); run.push(p); } else run = null; }
    if (first && runs.length > 1 && run === runs[runs.length - 1]) { const z = runs.pop(); runs[0] = z.concat(runs[0].slice(1)); } for (const P of runs) if (P.length > 2) t.lines.push({ id: U.uid('ln'), kind: 'palisade', points: P.filter((p, i) => i % 2 === 0 || i === P.length - 1), width: MA.TOWN_LINES.palisade.width, closed: false, name: '', camp: 1 });
  };
  const camp = (w, s, t) => {
    if (!s.camp || s.wreck) return; if (!t.camp) t.camp = site(t, U.rng(U.hashStr(t.id + 'c'))); const c = t.camp, to = Math.min(s.camp.step, EV.STEPS.length); let homes = false;
    while (c.n < to) { const q = EV.STEPS[c.n], r = U.rng(U.hashStr(t.id + 's' + c.n)); try { step(w, s, t, q, r); } catch (e) { console.error(e); } c.n = Math.max(c.n, EV.STEPS.indexOf(q) + 1); homes = homes || /home|house|store|tavern|smith|mill|bakery|inn|temple|post|stables/.test(q.what); } if (homes && F) F.settle(t, s);
  };

  Town.fit = (w, s, t) => inside(s, () => { if (!t || (MA.isCaveSettlement && MA.isCaveSettlement(s))) return; wrecked(w, s, t); damage(w, s, t); if (!s.wreck) { camp(w, s, t); moveIn(w, s, t); } });
  // the plan of a camp, made without asking: there is nothing to choose yet
  Town.campPlan = (w, s) => { if (s.townId && w.towns[s.townId]) return EV.own(w, s); const t = MA.TownGen.generate(s, U.hashStr(s.id) ^ (w.seed >>> 0), { fill: false, roads: false, trees: true, coast: undefined }); delete t.emptied; s.townId = t.id; w.towns[t.id] = t; Town.fit(w, s, t); return t; };
  Town.ready = (w) => { for (const s of w.settlements) try { if (s.camp && !(s.townId && w.towns[s.townId])) Town.campPlan(w, s); else if (s.townId && w.towns[s.townId] && (s.harm || s.wreck || s.newcomers || s.camp)) EV.fit(w, s); } catch (e) { console.error(e); } };

  // ---------------------------------------------------------------- drawing
  const INK = '#3a2412', wood = (ctx, x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h); };
  const ART = {
    log_pile: (ctx, w, h) => { const n = Math.max(2, Math.round(h / 2.2)); for (let i = 0; i < n; i++) { const y = -h / 2 + i * h / n; wood(ctx, -w / 2 + (i % 2) * 0.8, y, w - 0.8, h / n, i % 2 ? '#8a6038' : '#9c7044'); ctx.fillStyle = '#d9b985'; ctx.beginPath(); ctx.ellipse(w / 2 - 0.4, y + h / n / 2, 0.7, h / n / 2.2, 0, 0, 7); ctx.fill(); ctx.stroke(); } },
    raft: (ctx, w, h) => { const n = 6; for (let i = 0; i < n; i++) wood(ctx, -w / 2 + (i % 2) * 1.2, -h / 2 + i * h / n, w - 1.2, h / n, i % 2 ? '#8a6038' : '#a07848'); ctx.fillStyle = '#d8c79a'; for (const x of [-w * 0.32, w * 0.3]) { ctx.fillRect(x, -h / 2, 1.1, h); } ctx.strokeStyle = '#5a3a22'; ctx.lineWidth *= 1.6; ctx.beginPath(); ctx.moveTo(-w * 0.2, h * 0.75); ctx.lineTo(w * 0.45, -h * 0.1); ctx.stroke(); },
    workbench: (ctx, w, h) => { wood(ctx, -w / 2, -h / 2, w, h, '#a8814e'); ctx.beginPath(); ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0); ctx.stroke(); ctx.strokeStyle = '#4a4a4a'; ctx.lineWidth *= 2; ctx.beginPath(); ctx.moveTo(-w * 0.3, -h * 0.25); ctx.lineTo(-w * 0.05, h * 0.2); ctx.moveTo(w * 0.1, h * 0.2); ctx.lineTo(w * 0.35, h * 0.2); ctx.stroke(); },
    drying_rack: (ctx, w, h) => { ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth *= 2; ctx.beginPath(); ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0); ctx.moveTo(-w / 2, -h / 2); ctx.lineTo(-w / 2, h / 2); ctx.moveTo(w / 2, -h / 2); ctx.lineTo(w / 2, h / 2); ctx.stroke(); for (let i = 0; i < 5; i++) { ctx.fillStyle = i % 2 ? '#b8c4c8' : '#c89a6a'; ctx.beginPath(); ctx.ellipse(-w * 0.36 + i * w * 0.18, 0, 0.8, h * 0.32, 0, 0, 7); ctx.fill(); } },
  };
  wrap(TD, 'decor', function (base, ctx, o, z, opts) { const f = ART[o.type]; if (!f) return base.call(this, ctx, o, z, opts); ctx.save(); if (o.hidden) ctx.globalAlpha *= 0.5; ctx.translate(o.x, o.y); ctx.rotate(o.rot || 0); ctx.lineWidth = Math.max(0.35, 0.9 / z); ctx.strokeStyle = INK; f(ctx, o.w, o.h); ctx.restore(); });
  // a field that was eaten or trampled
  wrap(TD, 'building', function (base, ctx, b, z, opts) { const r = base.call(this, ctx, b, z, opts); if (b.bare) { const k = U.hashStr(b.id) % 991; ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.rot || 0); ctx.beginPath(); ctx.rect(-b.w / 2, -b.h / 2, b.w, b.h); ctx.clip(); ctx.fillStyle = 'rgba(110,80,48,0.82)'; for (let i = 0; i < 26; i++) { ctx.beginPath(); ctx.ellipse((U.hash2(i, k, 1) - 0.5) * b.w, (U.hash2(i, k, 2) - 0.5) * b.h, b.w * (0.08 + U.hash2(i, k, 3) * 0.1), b.h * (0.08 + U.hash2(i, k, 4) * 0.12), U.hash2(i, k, 5) * 3, 0, 7); ctx.fill(); } ctx.restore(); } return r; });

  // ---------------------------------------------------------------- opening a plan, walking in 3D
  const boot = () => {
    const a = MA.app; if (!a) return; wrap(a, 'enterTown', async function (base, s) {
      const w = this.world; try { if (s && !this.transitioning) { if (s.camp && !s.wreck && !(s.townId && w.towns[s.townId])) { Town.campPlan(w, s); this.changed(); } else if (s.townId && w.towns[s.townId] && (s.harm || s.wreck || s.newcomers || s.camp)) { EV.fit(w, s); this.changed(); } } } catch (e) { console.error(e); }
      const had = s && s.townId && w.towns[s.townId], r = await base.call(this, s); try { const plan = s && w.towns[s.townId]; if (this.mode === 'town' && this.townEd.stl === s && plan && this.townEd.town !== plan) { this.townEd.town = plan; this.requestRender(); } /* an event changed it while the view was moving in */ if (!had && this.mode === 'town' && this.townEd.stl === s && (s.harm || s.wreck || s.newcomers)) { EV.fit(w, s); this.changed(); this.requestRender(); } } catch (e) { console.error(e); } return r;
    });
  };
  const boot3d = () => { if (MA.Explore) wrap(MA.Explore, 'open', function (base, w, o) { try { if (w) Town.ready(w); } catch (e) { console.error(e); } return base.call(this, w, o); }); };
  document.addEventListener('DOMContentLoaded', boot); window.addEventListener('load', boot3d); // the 3D add-on is there by then
})(window.MA);
