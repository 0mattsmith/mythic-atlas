/* D&D Map Builder - bridges and fords inside a settlement
   The plan's own bridges and fords are the ones that count: the 3D view builds exactly those, in the same place.
   A settlement gets only a few by itself, on its main streets and the roads out of it. Every other street stops at the bank.
     town.crossings  { bridges, fords } as chosen with the sliders; missing = never chosen
     town.gaps       what was cut out of a street at the water, so a street can be joined up again when more crossings are wanted
     object.auto     fingerprint of a crossing the app built. One that no longer matches was changed by hand, and is left alone
   Loads after water-places.js, crossings.js and town-setup.js. */
'use strict';
(function (MA) {
  const U = MA.util, G = MA.geom, W = MA.Water, UI = MA.ui, { h } = MA.dom, TE = MA.TownEditor && MA.TownEditor.prototype, P = MA.Links && MA.Links.poly; if (!W || !TE || !P) return;
  const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, base, ...a); }; };
  const TC = MA.TownCrossings = {}; const REST = 7, MOST = 8; // feet of deck on each bank; top of the sliders before there is a plan
  const isSpan = (o) => o.type === 'bridge' || o.type === 'ford', isStreet = (l) => (MA.TOWN_LINES[l.kind] || {}).group === 'roads' && l.points && l.points.length > 1;
  const turnGap = (a, b) => { const d = Math.abs((a - b) % Math.PI); return Math.min(d, Math.PI - d); }; const longWay = (o) => (o.rot || 0) + (o.h >= o.w ? Math.PI / 2 : 0); const r1 = (v) => Math.round(v * 10) / 10;
  const print = (o) => [r1(o.x), r1(o.y), (o.rot || 0).toFixed(3), o.w, o.h, o.type, o.style || ''].join();
  // built by the app and untouched since? Plans from before this file have no fingerprint: there it goes by the description the generator gave
  const isAuto = (o) => (o.auto ? o.auto === print(o) : !o.fromCross && !o.name && !o.notes && !o.lore && !o.secrets && /^A (stone|timber) bridge over /.test(o.description || '')) && !o.lock;
  const street = (l) => { const pts = G.curvePts ? G.curvePts(l.points, l.closed) : l.points; return { l, pts, cum: P.cumLen(pts) }; };
  TC.defaults = (type) => ({ bridges: ['hamlet', 'village', 'farming', 'mining', 'nomad_camp', 'logging_camp', 'monastery', 'ruins'].includes(type) ? 1 : 2, fords: 1 });

  // the line a bridge follows on the plan: its street when it lies along one (as js/crossings.js draws it), otherwise straight
  W.bridgePath = (town, b) => {
    const a = longWay(b), half = Math.max(b.w, b.h) / 2; let best = null, bd = 1e9;
    for (const l of town.lines || []) { if (!isStreet(l)) continue; const st = street(l), q = P.nearestOn(st.pts, st.cum, b.x, b.y); if (q.d < bd && q.d < l.width * 0.3 && turnGap(P.at(st.pts, st.cum, q.s)[2], a) < 0.12) { bd = q.d; best = { st, s: q.s }; } }
    if (best) { const { pts, cum } = best.st, out = P.slice(pts, cum, Math.max(0, best.s - half), Math.min(cum[cum.length - 1], best.s + half)); if (out.length > 1) return { points: out.map((p) => [p[0], p[1]]), width: Math.min(b.w, b.h, best.st.l.width) }; }
    const c = Math.cos(a) * half, s = Math.sin(a) * half; return { points: [[b.x - c, b.y - s], [b.x + c, b.y + s]], width: Math.min(b.w, b.h) * 0.86 };
  };

  // ---------------------------------------------------------------- finding where streets meet water
  const wetter = (town) => (x, y) => !!W.townWaterAt(town, x, y);
  // stretches of a street over water, [from, to]. from = 0 or to = its length: the street starts or ends in the water
  const stretches = (st, wet) => { const L = st.cum[st.cum.length - 1], n = Math.max(2, Math.ceil(L / 4)), out = []; const on = (s) => { const q = P.at(st.pts, st.cum, s); return wet(q[0], q[1]); }; const edge = (dry, w) => { for (let k = 0; k < 6; k++) { const m = (dry + w) / 2; if (on(m)) w = m; else dry = m; } return (dry + w) / 2; };
    let from = -1, was = false; for (let i = 0; i <= n; i++) { const s = L * i / n, now = on(s); if (now && !was) from = i ? edge(L * (i - 1) / n, s) : 0; if (was && (!now || i === n)) { const to = now ? L : edge(s, L * (i - 1) / n), p = out[out.length - 1]; if (p && from - p[1] < 24) p[1] = to; else out.push([from, to]); } was = now; } return out.filter((r) => r[1] - r[0] > 8); };
  const spansOn = (town, st, a, b) => town.objects.filter((o) => { if (!isSpan(o)) return false; const q = P.nearestOn(st.pts, st.cum, o.x, o.y); return q.d < st.l.width * 0.5 + 4 && q.s > a - 8 && q.s < b + 8 && turnGap(P.at(st.pts, st.cum, q.s)[2], longWay(o)) < 0.6; });
  const collect = (town) => { const wet = wetter(town), out = []; for (const l of town.lines) { if (!isStreet(l) || l.closed) continue; const st = street(l), L = st.cum[st.cum.length - 1];
    for (const [a, b] of stretches(st, wet)) { const m = P.at(st.pts, st.cum, (a + b) / 2), open = a <= 0 || b >= L; let across = 1e9; if (!open) for (let k = 0; k < 12; k++) { const c = Math.cos(k * Math.PI / 12) * 5, s = Math.sin(k * Math.PI / 12) * 5; let d = 0; for (const g of [-1, 1]) for (let i = 1; i < 60 && wet(m[0] + c * i * g, m[1] + s * i * g); i++) d += 5; across = Math.min(across, d + 5); }
      const far = (q) => Math.hypot((q[0] - town.W / 2) / (town.W / 2), (q[1] - town.H / 2) / (town.H / 2)) > 0.8; const world = !!(l.fromWorld || l.linkOf); const here = spansOn(town, st, a, b);
      out.push({ l, st, a, b, len: b - a, x: m[0], y: m[1], ang: m[2], open, world, along: !open && b - a > Math.max(70, across * 2.1), here, rank: (world ? 8 : 0) + (l.kind === 'road_main' ? 3 : 0) + (far(l.points[0]) || far(l.points[l.points.length - 1]) ? 2 : 0) + (l.width || 10) / 12 - (b - a) / 150 }); } } return out; };
  const usable = (c) => !c.open && (c.world || !c.along);

  // ---------------------------------------------------------------- stopping a street at the bank, and joining it up again
  const cut = (town, c) => { // everything of the street between the banks goes; a scrap left at the far end goes with it
    const { l } = c, st = street(l), L = st.cum[st.cum.length - 1], s0 = c.a - 4, s1 = c.b + 4, ctl = l.points.map((q) => [q, P.nearestOn(st.pts, st.cum, q[0], q[1]).s]); const spot = (s) => { const q = P.at(st.pts, st.cum, s); return [r1(q[0]), r1(q[1])]; };
    const head = s0 >= 26, tail = L - s1 >= 26; const between = (a, b) => ctl.filter((q) => q[1] > a && q[1] < b).map((q) => q[0]); const gap = { id: U.uid('gp') };
    if (!head && !tail) { gap.line = l; gap.at = town.lines.indexOf(l); town.lines = town.lines.filter((q) => q !== l); }
    else if (head) { const ea = spot(s0), eb = tail ? spot(s1) : null; gap.a = l.id; gap.ea = ea; gap.mid = tail ? between(s0 + 1, s1 - 1) : ctl.filter((q) => q[1] >= s0 + 1).map((q) => q[0]); const rest = tail ? [eb, ...ctl.filter((q) => q[1] > s1 + 1).map((q) => q[0])] : null; l.points = [...ctl.filter((q) => q[1] < s0 - 1).map((q) => q[0]), ea]; if (l.points.length < 2) l.points.unshift(st.pts[0].slice(0, 2));
      if (rest) { if (rest.length < 2) rest.push(st.pts[st.pts.length - 1].slice(0, 2)); const b = Object.assign(JSON.parse(JSON.stringify(l)), { id: U.uid('ln'), points: rest }); town.lines.splice(town.lines.indexOf(l) + 1, 0, b); gap.b = b.id; gap.eb = eb; } }
    else { const eb = spot(s1); gap.b = l.id; gap.eb = eb; gap.mid = ctl.filter((q) => q[1] <= s1 - 1).map((q) => q[0]); l.points = [eb, ...ctl.filter((q) => q[1] > s1 + 1).map((q) => q[0])]; if (l.points.length < 2) l.points.push(st.pts[st.pts.length - 1].slice(0, 2)); }
    (town.gaps = town.gaps || []).push(gap);
  };
  const same = (p, q) => p && q && Math.hypot(p[0] - q[0], p[1] - q[1]) < 1.5;
  const rejoin = (town) => { for (const g of (town.gaps || []).slice().reverse()) { // newest first. An end the user has moved since stays as it is
    if (g.line) { town.lines.splice(Math.min(g.at, town.lines.length), 0, g.line); continue; } const a = g.a && town.lines.find((l) => l.id === g.a), b = g.b && town.lines.find((l) => l.id === g.b); if ((g.a && !(a && same(a.points[a.points.length - 1], g.ea))) || (g.b && !(b && same(b.points[0], g.eb)))) continue;
    if (a && b) { a.points = [...a.points.slice(0, -1), ...g.mid, ...b.points.slice(1)]; town.lines = town.lines.filter((l) => l !== b); } else if (a) a.points = [...a.points.slice(0, -1), ...g.mid]; else if (b) b.points = [...g.mid, ...b.points.slice(1)]; } delete town.gaps; };

  // ---------------------------------------------------------------- new crossings, where no street goes over yet
  // a short street is led straight over the river from a street close to it, clear of buildings. line.made holds its points: one you reshape is yours
  const isMade = (l) => l.made && l.made === JSON.stringify(l.points) && !l.lock; const CELL = 5; let ras = { key: '' };
  const raster = (town) => { const water = town.lines.filter((l) => W.isTownWater(l)).concat(town.polys.filter((p) => p.kind === 'water')); const river = (o) => (o.points && !town.polys.includes(o)) || !!o.river || (o.water && /river|stream/.test(o.water.type || '')); if (!water.some(river)) return null; const key = town.W + 'x' + town.H + JSON.stringify(water.map((o) => [o.points, o.width, o.holes, river(o)])); if (ras.key === key) return ras;
    const n = Math.ceil(town.W / CELL), m = Math.ceil(town.H / CELL), g = new Uint8Array(n * m); for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const q = W.townWaterAt(town, (i + 0.5) * CELL, (j + 0.5) * CELL); if (q) g[j * n + i] = river(q.o) ? 1 : 2; } return (ras = { key, n, m, g, at: (x, y) => (x < 0 || y < 0 || x >= town.W || y >= town.H ? 3 : g[Math.floor(y / CELL) * n + Math.floor(x / CELL)]) }); };
  const newWays = (town, taken, most, apart) => { const R = raster(town); if (!R || most < 1) return []; const EDGE = 24, homes = town.objects.filter((o) => o.kind === 'building' && !isSpan(o)); const walls = town.lines.filter((l) => (MA.TOWN_LINES[l.kind] || {}).group === 'walls'); const ways = [];
    for (const l of town.lines) { if (!isStreet(l) || isMade(l)) continue; const st = street(l), L = st.cum[st.cum.length - 1]; for (let s = 0; s <= L; s += Math.max(8, Math.min(20, L / 4))) { const p = P.at(st.pts, st.cum, s); if (R.at(p[0], p[1])) continue;
      for (let k = 0; k < 24; k++) { const c = Math.cos(k * Math.PI / 12), q = Math.sin(k * Math.PI / 12); let a = 0, b, v; while (a < 140 && !(v = R.at(p[0] + c * a, p[1] + q * a))) a += CELL; if (v !== 1) continue; b = a; while (b - a < 280 && (v = R.at(p[0] + c * b, p[1] + q * b)) === 1) b += CELL; if (v !== 0) continue; const e = b + 40, x = p[0] + c * e, y = p[1] + q * e; if (x < EDGE || y < EDGE || x > town.W - EDGE || y > town.H - EDGE) continue; let dry = true; for (let t = b; t <= e; t += CELL) if (R.at(p[0] + c * t, p[1] + q * t)) dry = false; if (!dry) continue;
        const m = (a + b) / 2, mx = p[0] + c * m, my = p[1] + q * m; ways.push({ l, a, b, x: mx, y: my, from: [p[0], p[1]], to: [x, y], cost: a * 0.6 + (b - a) * 1.4 + Math.hypot(mx - town.W / 2, my - town.H / 2) * 0.25 - (l.kind === 'road_main' ? 40 : 0) }); } } }
    ways.sort((p, q) => p.cost - q.cost); const spots = taken.slice(), out = []; for (const w of ways) { if (out.length >= most) break; if (!spots.every((q) => Math.hypot(q[0] - w.x, q[1] - w.y) > apart)) continue; const line = [w.from, w.to]; if (homes.some((o) => G.distToPolyline(o.x, o.y, line) < Math.hypot(o.w, o.h) * 0.42 + 8) || walls.some((l) => l.points.some((q, i) => { const n = l.points[i + 1] || (l.closed && l.points[0]); return n && G.segIntersect(w.from, w.to, q, n); }))) continue; spots.push([w.x, w.y]); out.push(w); }
    return out; };
  const openWay = (town, w) => { // lead it on to a street on the far side when one is near and nothing is in between
    const pts = [w.from, w.to].map((q) => [r1(q[0]), r1(q[1])]); let best = null, bd = 170; for (const l of town.lines) { if (!isStreet(l) || l === w.l) continue; const st = street(l), q = P.nearestOn(st.pts, st.cum, w.to[0], w.to[1]); if (q.d < bd) { const a = P.at(st.pts, st.cum, q.s), way = [w.to, [a[0], a[1]]]; let ok = true; for (let t = 0; t <= 1; t += 0.05) if (W.townWaterAt(town, w.to[0] + (a[0] - w.to[0]) * t, w.to[1] + (a[1] - w.to[1]) * t)) ok = false; if (ok && !town.objects.some((o) => o.kind === 'building' && !isSpan(o) && G.distToPolyline(o.x, o.y, way) < Math.min(o.w, o.h) * 0.5 + 6)) { bd = q.d; best = [r1(a[0]), r1(a[1])]; } } }
    if (best && bd > 4) pts.push(best); const l = { id: U.uid('ln'), kind: w.l.kind === 'path' ? 'path' : 'road', points: pts, width: Math.min(w.l.width || 14, MA.TOWN_LINES.road.width), closed: false, name: '' }; l.made = JSON.stringify(pts); town.lines.push(l); const wet = wetter(town), st = street(l), r = stretches(st, wet)[0]; if (!r) { town.lines.pop(); return null; } const m = P.at(st.pts, st.cum, (r[0] + r[1]) / 2); return { l, st, a: r[0], b: r[1], len: r[1] - r[0], x: m[0], y: m[1] }; };

  // ---------------------------------------------------------------- building them
  const seat = (o, c) => { const { st, l } = c, L = st.cum[st.cum.length - 1], s0 = Math.max(0, c.a - REST), s1 = Math.min(L, c.b + REST), m = P.at(st.pts, st.cum, (s0 + s1) / 2); o.x = r1(m[0]); o.y = r1(m[1]); o.rot = m[2] + Math.PI / 2; o.h = Math.round(s1 - s0); o.w = Math.min(o.h, Math.round((l.width || 10) + 4)); o.auto = print(o); };
  const build = (town, c, type, style) => { const o = MA.Town.newBuilding(type, c.x, c.y, null, 0); if (type === 'bridge' && style) o.style = style; if (MA.Lore && MA.Lore.fill) MA.Lore.fill(o); o.name = ''; seat(o, c); town.objects.push(o); return o; };
  const tally = (list) => ({ bridges: list.filter((o) => o.type === 'bridge').length, fords: list.filter((o) => o.type === 'ford').length });
  // want: { bridges, fords } in all, counting those placed by hand. only(c): may this place be changed? strict: keep them well apart and fords narrow
  TC.lay = (town, want, { only = null, strict = true } = {}) => {
    if (!town || !Array.isArray(town.lines) || !Array.isArray(town.objects)) return null; const canal = town.lines.some((l) => l.kind === 'canal'); if (canal) return tally(town.objects.filter(isSpan)); // a canal city lives by its footbridges
    if (!only) town.lines = town.lines.filter((l) => !isMade(l)); rejoin(town); const all = collect(town), mine = only ? all.filter(only) : all; const drop = new Set(); let style = null; for (const c of mine) for (const o of c.here) if (isAuto(o)) { drop.add(o); if (o.type === 'bridge') style = style || o.style; }
    if (!only) for (const o of town.objects) if (isSpan(o) && isAuto(o) && o.auto) drop.add(o); // those on streets the app made
    town.objects = town.objects.filter((o) => !drop.has(o)); const kept = town.objects.filter(isSpan); const left = tally(kept); left.bridges = Math.max(0, want.bridges - left.bridges); left.fords = Math.max(0, want.fords - left.fords);
    for (const c of all) c.done = c.here.some((o) => !drop.has(o)); const free = mine.filter((c) => !c.done && usable(c)).sort((p, q) => q.rank - p.rank); const spots = kept.map((o) => [o.x, o.y]); const apart = (c, d) => spots.every((q) => Math.hypot(q[0] - c.x, q[1] - c.y) > d);
    const take = (c, type) => { build(town, c, type, style); c.done = true; spots.push([c.x, c.y]); }; const big = Math.min(town.W, town.H);
    for (const d of strict ? [big * 0.14] : [big * 0.14, 30, 0]) for (const c of free) if (left.bridges > 0 && !c.done && apart(c, d)) { take(c, 'bridge'); left.bridges--; }
    const shallow = free.slice().sort((p, q) => p.len - q.len); for (const d of strict ? [big * 0.14] : [big * 0.14, 30, 0]) for (const c of shallow) if (left.fords > 0 && !c.done && apart(c, d) && (!strict || c.len < 150)) { take(c, 'ford'); left.fords--; }
    for (const c of mine.filter((q) => !q.done && !q.world).sort((p, q) => q.a - p.a)) cut(town, c); // from the far end back, so the places along the street still hold
    // streets that already cross are not enough: open new ways over. By itself the app does that only so a river town has at least one
    if (!only) for (const [k, type] of [['bridges', 'bridge'], ['fords', 'ford']]) { let n = left[k]; if (strict) n = type === 'bridge' && !spots.length ? Math.min(1, n) : 0; for (const d of strict ? [big * 0.14] : [big * 0.14, 55]) for (const w of newWays(town, spots, n > 0 ? MOST - spots.length : 0, d)) { if (n < 1) break; const c = openWay(town, w); if (!c) continue; take(c, type); n--; } }
    town.bridgesLaid = 1; return tally(town.objects.filter(isSpan));
  };
  TC.count = (town) => tally((town.objects || []).filter(isSpan));
  TC.byHand = (town) => tally((town.objects || []).filter((o) => isSpan(o) && !isAuto(o)));
  // how many crossings the streets have room for
  TC.room = (town) => { const t = JSON.parse(JSON.stringify({ W: town.W, H: town.H, lines: town.lines, polys: town.polys, gaps: town.gaps, objects: town.objects || [] })); const n = TC.lay(t, { bridges: 99, fords: 0 }, { strict: false }); return n.bridges + n.fords; };
  TC.set = (town, want) => { town.crossings = { bridges: want.bridges, fords: want.fords }; return TC.lay(town, want, { strict: false }); };
  // a plan from before this file keeps every crossing it has: those the app built are only fitted to the banks, so the plan and 3D agree
  TC.once = (town) => { if (!town || town.bridgesLaid || !Array.isArray(town.lines) || !Array.isArray(town.objects)) return false; for (const c of collect(town)) { if (c.open) continue; const auto = c.here.filter(isAuto); if (!auto.length || auto.length < c.here.length) continue; const [o, ...rest] = auto; if (rest.length) town.objects = town.objects.filter((q) => !rest.includes(q)); seat(o, c); } town.bridgesLaid = 1; return true; };

  // ---------------------------------------------------------------- when plans are made, opened and matched to the map
  const wanted = (stl, town, opts) => { const d = TC.defaults(stl && stl.type), set = (town && town.crossings) || (stl && stl.crossings) || {}; const pick = (k) => (opts && opts[k] != null ? +opts[k] : set[k] != null ? set[k] : d[k]); return { bridges: pick('bridges'), fords: pick('fords') }; };
  const chosen = (stl, opts) => !!(opts && (opts.bridges != null || opts.fords != null)) || !!(stl && stl.crossings);
  wrap(MA.TownGen, 'generate', function (base, stl, seed, opts) { const t = base.call(this, stl, seed, opts); try { const want = wanted(stl, null, opts), pick = chosen(stl, opts); for (const o of t.objects) if (isSpan(o) && !o.fromCross) { if (/^(Bridge|Ford)$/i.test(o.name || '')) o.name = ''; o.auto = print(o); } if (pick) t.crossings = want; TC.lay(t, want, { strict: !pick }); } catch (e) { console.error(e); } return t; });
  // a river that was not there before crosses the streets
  W.spanTown = (town, isNew) => { const was = TC.count(town), stl = MA.app && MA.app.world && MA.app.world.settlements.find((s) => s.townId === town.id); TC.once(town); const now = TC.lay(town, wanted(stl, town), { only: (c) => { const q = W.townWaterAt(town, c.x, c.y); return !!q && (isNew(q.o) || !!(q.o.river && town.lines.some((l) => l.fromWorldRiver === q.o.river && isNew(l)))); } }) || was; return Math.max(0, now.bridges + now.fords - was.bridges - was.fords); };
  wrap(TE, 'open', function (base, world, stl, town) { const r = base.call(this, world, stl, town); try { if (TC.once(town)) this.app.requestRender(); } catch (e) { console.error(e); } return r; });
  wrap(TE, 'regenerate', async function (base) { const gen = MA.TownGen.generate; let last = null; MA.TownGen.generate = function (...a) { return (last = gen.apply(this, a)); }; try { await base.call(this); } finally { MA.TownGen.generate = gen; } if (last) { for (const k of ['crossings', 'gaps', 'bridgesLaid']) if (last[k]) this.town[k] = last[k]; else delete this.town[k]; UI.refreshPanel(); } });
  wrap(TE, 'snap', function (base) { return base.call(this).slice(0, -1) + ',"xg":' + JSON.stringify([this.town.crossings || 0, this.town.gaps || 0]) + '}'; });
  wrap(TE, 'restore', function (base, s) { const v = JSON.parse(s).xg; if (v) { if (v[0]) this.town.crossings = v[0]; else delete this.town.crossings; if (v[1]) this.town.gaps = v[1]; else delete this.town.gaps; } return base.call(this, s); });
  // a place anywhere along a bridge already has its bridge
  wrap(TE, 'townCrossings', function (base) { const list = base.call(this), t = this.town; if (!list.length) return list; const spans = (t.objects || []).filter(isSpan).map((o) => [W.bridgePath(t, o).points, Math.max(8, Math.min(o.w, o.h) * 0.6)]); return list.filter((c) => !spans.some(([q, r]) => G.distToPolyline(c.x, c.y, q) < r)); });

  // ---------------------------------------------------------------- the sliders
  const slider = (label, max, value, onset) => { const out = h('span', { class: 'rng-val' }, String(value)); const inp = h('input', { type: 'range', min: 0, max, step: 1, value: Math.min(max, value), disabled: max < 1, 'aria-label': label }); inp.value = Math.min(max, value); inp.oninput = () => { out.textContent = inp.value; }; inp.onchange = () => onset(+inp.value); return { el: h('label', { class: 'fld' }, h('span', {}, label), h('div', { class: 'rng' }, inp, out)), inp }; };
  const plural = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');
  TC.panel = (town, before, after) => { const box = h('div', { class: 'tc-box' }, h('div', { class: 'form-h' }, 'Bridges & fords')); const now = TC.count(town), hand = TC.byHand(town), room = TC.room(town), canal = town.lines.some((l) => l.kind === 'canal');
    if (canal) { box.appendChild(h('div', { class: 'form-note' }, 'A canal city keeps all its footbridges. Add or delete them on the plan.')); return box; } const max = Math.max(room, now.bridges + now.fords);
    const change = (k, v) => { before(); const want = Object.assign({}, now, { [k]: v }); const other = k === 'bridges' ? 'fords' : 'bridges'; want[other] = Math.max(hand[other], Math.min(want[other], max - v)); const got = TC.set(town, want), own = TC.byHand(town)[k]; after(); if (got[k] > v) MA.dom.toast(`${plural(own, k === 'bridges' ? 'bridge' : 'ford')} placed or changed by hand ${own === 1 ? 'stays' : 'stay'}. Delete ${own === 1 ? 'it' : 'them'} on the plan if you want fewer.`); };
    box.append(slider('Bridges', max, now.bridges, (v) => change('bridges', v)).el, slider('Fords', max, now.fords, (v) => change('fords', v)).el);
    const mine = hand.bridges + hand.fords; box.appendChild(h('div', { class: 'form-note' }, max < 1 ? 'There is no river here to cross.' : `There is room for ${plural(max, 'crossing')} here. The main roads come first, and other streets stop at the bank.` + (mine ? ` ${mine} ${mine === 1 ? 'was' : 'were'} placed or changed by hand and always ${mine === 1 ? 'stays' : 'stay'}.` : ''))); return box; };
  TC.setupFields = (stl, rebuild) => { const w = MA.app && MA.app.world, t = rebuild && w && stl.townId && w.towns[stl.townId], v = wanted(stl, t); const set = (t && t.crossings) || stl.crossings || {}; const o = {}; if (set.bridges != null) o.bridges = set.bridges; if (set.fords != null) o.fords = set.fords; return { el: h('div', {}, h('div', { class: 'ts-opts-t' }, 'WHERE STREETS MEET WATER'), slider('Bridges, at most', MOST, v.bridges, (n) => { o.bridges = n; }).el, slider('Fords, at most', MOST, v.fords, (n) => { o.fords = n; }).el), read: () => o }; };
  const plan = (stl) => { const w = MA.app.world; return stl.townId && w.towns && w.towns[stl.townId]; };
  wrap(UI, 'propsPanel', function (base, ...a) { const el = base.apply(this, a); try { const app = MA.app, ed = app && app.ed; if (!el || !el.querySelector || !ed) return el;
    if (ed.kind === 'town' && !ed.sel && ed.town) { const at = el.querySelector('.stats'); if (at) at.before(TC.panel(ed.town, () => ed.checkpoint(), () => { app.changed(); UI.refreshPanel(); })); }
    else if (ed.kind === 'world' && ed.sel && ed.sel.type === 'settlement' && !(ed.multi && ed.multi.length > 1)) { const o = ed.getSel(), t = o && plan(o), at = el.querySelector('.form-note'); if (o && at) { if (t && Array.isArray(t.lines)) at.before(TC.panel(t, () => {}, () => { app.changed(); UI.refreshPanel(); })); else if (o.type !== 'canal_city') { const v = wanted(o); const set = (k) => (n) => { ed.checkpoint(); o.crossings = Object.assign({}, v, { [k]: n }); app.changed(); UI.refreshPanel(); }; at.before(h('div', { class: 'tc-box' }, h('div', { class: 'form-h' }, 'Bridges & fords'), slider('Bridges, at most', MOST, v.bridges, set('bridges')).el, slider('Fords, at most', MOST, v.fords, set('fords')).el, h('div', { class: 'form-note' }, 'Used when this settlement is built, where its streets meet water.'))); } } } } catch (e) { console.error(e); } return el; });
})(window.MA);
