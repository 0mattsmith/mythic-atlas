/* D&D Map Builder - turns a sketched land into a finished world (used by the Map Wizard, js/wizard.js).
   The wizard's drawing gives plain lines and places. This makes them the same things the editor makes: rivers with water settings
   that reach the sea, roads with a surface that are linked to their settlements, bridges where the two cross, settlements that suit
   the land and the peoples of the world, and realms with a capital and, if wanted, a ruler.
     Forge.lines(world)            rivers and roads of a fresh world made ready (before there are settlements)
     Forge.finish(world, places, st, dOcean)   everything else; st is the wizard's settings
     Forge.relink(world)           a random world (New > New world): its plain roads become linked ones with bridges
     Forge.viewer(world, again)    draws a world that is not open exactly as the editor would
   Loads after links.js, leaders.js, lore-rules.js and the water files. */
'use strict';
(function (MA) {
  const U = MA.util, T = MA.T, G = MA.geom, Links = MA.Links, W = MA.Water; const F = MA.Forge = {};
  const quietly = (f) => { try { return f(); } catch (e) { console.error(e); return null; } };

  // ---------------------------------------------------------------- names
  const LANDS = ['Kingdom of ', 'Kingdom of ', 'High Kingdom of ', 'Duchy of ', 'Realm of ', 'Empire of ', 'The '];
  F.kingdom = (r) => { const a = r.pick(LANDS), n = MA.names.place(r); return a === 'The ' ? 'The ' + n + ' ' + r.pick(['Reach', 'Marches', 'Wilds', 'Dominion']) : a + n; };
  F.sea = (r) => { const n = MA.names.place(r); return r.pick([() => 'The ' + n + ' Sea', () => 'Sea of ' + n, () => 'Gulf of ' + n, () => 'Bay of ' + n, () => 'The ' + n + ' Deep', () => 'The Whispering Sea', () => 'The Sunken Sea', () => 'The ' + n + ' Expanse'])(); };
  const riverName = (r) => { const n = MA.names.place(r); return r.pick(['River ' + n, 'The ' + n, n + ' Water', 'The ' + n + ' Run']); };
  const lakeName = (r) => { const n = MA.names.place(r); return r.pick(['Lake ' + n, n + ' Lake', n + ' Water']); };
  // KINGDOM OF X on the map is "Kingdom of X" as the realm a settlement belongs to
  F.realmName = (t) => { t = String(t || '').trim(); return t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s-])(?!of |the )\S/g, (c) => c.toUpperCase()).replace(/^the /, 'The ') : t; };

  // ---------------------------------------------------------------- the land
  const cellOf = (w, x, y) => U.clamp(Math.floor(y), 0, w.H - 1) * w.W + U.clamp(Math.floor(x), 0, w.W - 1);
  const dry = (w, i) => w.elev[i] > 0 && w.terrain[i] !== T.lake;
  F.isDry = (w, x, y) => dry(w, cellOf(w, x, y));
  // the nearest dry spot to a point that is in the water, or null if there is none within reach
  F.shore = (w, x, y, reach) => { if (F.isDry(w, x, y)) return [x, y]; const cx = Math.floor(x), cy = Math.floor(y), R = Math.ceil(reach || Math.max(w.W, w.H)); let best = null, bd = (reach || Infinity) + 1;
    for (let q = 1; q <= R && q <= bd + 1; q++) for (let k = -q; k <= q; k++) for (const [X, Y] of [[cx + k, cy - q], [cx + k, cy + q], [cx - q, cy + k], [cx + q, cy + k]]) { if (X < 0 || Y < 0 || X >= w.W || Y >= w.H || !dry(w, Y * w.W + X)) continue; const d = Math.hypot(X + 0.5 - x, Y + 0.5 - y); if (d < bd) { bd = d; best = [X + 0.5, Y + 0.5]; } }
    return best; };
  // which landmass each cell belongs to (0 = sea), so that roads never try to cross the sea
  const masses = F.masses = (w) => { const N = w.W * w.H, M = new Int32Array(N); let n = 0; for (let s = 0; s < N; s++) { if (M[s] || w.elev[s] <= 0) continue; M[s] = ++n; const q = [s]; for (let k = 0; k < q.length; k++) { const c = q[k], x = c % w.W, y = (c / w.W) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w.W || Y >= w.H) continue; const j = Y * w.W + X; if (!M[j] && w.elev[j] > 0) { M[j] = n; q.push(j); } } } } return M; };
  const around = (w, s, rad) => { const c = {}; const X = Math.floor(s.x), Y = Math.floor(s.y); for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) { const x = X + dx, y = Y + dy; if (x < 0 || y < 0 || x >= w.W || y >= w.H || dx * dx + dy * dy > rad * rad + 1) continue; const i = y * w.W + x, k = w.elev[i] <= 0 ? 'sea' : MA.TERRAIN[w.terrain[i]].key; c[k] = (c[k] || 0) + 1; } return c; };

  // ---------------------------------------------------------------- rivers and roads as the editor makes them
  F.lines = (w) => {
    quietly(() => W.sync(w));
    for (const ln of w.lines.filter((l) => l.kind === 'river')) quietly(() => {
      const type = ln.stream ? 'stream' : 'river'; delete ln.stream; ln.water = Object.assign({ type }, ln.water); if (!ln.drawn) return;
      W.tidyRiver(w, ln, 1.5); const wet = (p) => !!W.bodyAt(w, p[0], p[1]); const high = (p) => w.elev[cellOf(w, p[0], p[1])]; let P = ln.points;
      if (!wet(P[0]) && !wet(P[P.length - 1]) && Links.mouth(w, ln).how === 'open' && high(P[P.length - 1]) > high(P[0]) + 6) P = ln.points = P.slice().reverse(); // drawn from its mouth up
      if (Links.mouth(w, ln).how !== 'open') return; const e = P[P.length - 1], all = w.lines; let way; w.lines = all.filter((l) => l !== ln); try { way = W.flowFrom(w, e[0], e[1]); } finally { w.lines = all; } // stops in open country: the water finds the rest of its way
      if (way && way.points.length > 1) ln.points = P.concat(way.points.slice(1)); });
    for (const ln of w.lines) if (Links.isRoad(ln)) { const t = Links.TYPES[ln.style = Links.styleKey(ln)]; if (!ln.kept) ln.width = t.width; }
  };
  // roads drawn by hand: linked to the settlements they reach, joined where they cross, with bridges over the rivers
  const handLines = (w) => {
    const roads = w.lines.filter(Links.isRoad);
    for (const ln of w.lines) if (ln.drawn && ln.kind !== 'border') quietly(() => { const river = ln.kind === 'river'; for (let k = 0; k < 2; k++) { const near = Links.loose(w, ln)[0]; if (!near || (river && W.bodyAt(w, ...(near.e === 'a' ? ln.points[0] : ln.points[ln.points.length - 1])))) break; if (!Links.attach(w, ln, near.e, near.s)) break; } if (!river && !ln.link) Links.adopt(w, ln); });
    quietly(() => { for (const c of Links.crossings(w)) if (!Links.getCross(c.a, c.b)) Links.setCross(c.a, c.b, 'join'); }); for (const ln of roads) quietly(() => Links.extras(w, ln));
  };

  // ---------------------------------------------------------------- roads between settlements
  const EMPTY = new Set(['ruins', 'abandoned', 'ghost_town', 'flooded', 'destroyed']), WILD = new Set(['pirate_cove', 'nomad_camp', 'wild_camp']);
  const size = (s) => (MA.SETTLEMENTS[s.type] || MA.SETTLEMENTS.village).r;
  const roadFor = (a, b) => { const lo = Math.min(size(a), size(b)), hi = Math.max(size(a), size(b)); if (lo >= 1.4) return 'royal'; if (lo >= 1.1) return 'cobbled'; if (hi >= 1.1) return 'gravel'; return lo >= 0.9 ? 'dirt' : 'track'; };
  // how much of a road runs through the sea, in cells
  const atSea = (w, ln) => { const P = Links.curve(ln), c = Links.poly.cumLen(P); let n = 0; for (let q = 0; q < c[c.length - 1]; q += 0.25) { const p = Links.poly.at(P, c, q); if (w.elev[cellOf(w, p[0], p[1])] <= 0) n += 0.25; } return n; };
  const unlay = (w, ln) => { w.lines = w.lines.filter((l) => l !== ln); w.markers = w.markers.filter((m) => m.linkOf !== ln.id); for (const l of w.lines) if (l.cross) delete l.cross[ln.id]; };
  // one road between two settlements, in the surface that suits them unless style names another: round the bay rather than across it.
  // Returns null when there is no way by land
  F.lay = (w, A, B, opts, style) => quietly(() => { const lay = (more) => Links.create(w, A, B, style || roadFor(A, B), Object.assign({ seed: U.hashStr(A.name + B.name) % 1e6 | 0 }, opts, more));
    let ln = lay(); if (!ln || atSea(w, ln) <= 1.5) return ln; unlay(w, ln); ln = lay({ direct: 0, wiggle: 0.1 }); if (!ln || atSea(w, ln) <= 1.5) return ln;
    const way = MA.WorldGen.findPath(w, cellOf(w, A.x, A.y), cellOf(w, B.x, B.y), 60); if (!way) { unlay(w, ln); return null; } // no way by land
    const P = way.map((k) => [(k % w.W) + 0.5, ((k / w.W) | 0) + 0.5]); P[0] = [A.x, A.y]; P[P.length - 1] = [B.x, B.y]; ln.points = G.simplify(P, 0.35); ln.link.drawn = true; Links.extras(w, ln); return ln; });
  F.roads = (w) => {
    const S = w.settlements.filter((s) => !EMPTY.has(s.type) && !WILD.has(s.type)), n = S.length; if (n < 2) return; const M = masses(w), at = S.map((s) => M[cellOf(w, s.x, s.y)]); const far = Math.max(90, w.W * 0.3);
    const up = S.map((_, i) => i), root = (i) => (up[i] === i ? i : (up[i] = root(up[i]))); const pairs = new Set(), key = (a, b) => (a < b ? a + ',' + b : b + ',' + a);
    // places the user's own roads already join
    for (const ln of w.lines) if (Links.isRoad(ln)) { const P = Links.curve(ln), c = Links.poly.cumLen(P); let last = -1; S.forEach((s, i) => { if (Links.poly.nearestOn(P, c, s.x, s.y).d > 1.5) return; if (last >= 0) { up[root(i)] = root(last); pairs.add(key(i, last)); } last = i; }); }
    const all = []; for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (at[a] && at[a] === at[b]) { const d = Math.hypot(S[a].x - S[b].x, S[a].y - S[b].y); if (d <= far) all.push([d, a, b]); } all.sort((p, q) => p[0] - q[0]);
    const pick = []; for (const [, a, b] of all) if (root(a) !== root(b)) { up[root(a)] = root(b); pairs.add(key(a, b)); pick.push([a, b]); }
    // a few more, where the way round by road would be much longer than it need be
    const near = S.map(() => []); for (const k of pairs) { const [a, b] = k.split(',').map(Number); const d = Math.hypot(S[a].x - S[b].x, S[a].y - S[b].y); near[a].push([b, d]); near[b].push([a, d]); }
    const trip = (a, b, max) => { const best = new Map([[a, 0]]), q = [[0, a]]; while (q.length) { q.sort((x, y) => y[0] - x[0]); const [d, i] = q.pop(); if (i === b) return d; if (d > max) return Infinity; for (const [j, e] of near[i]) if (d + e < (best.has(j) ? best.get(j) : Infinity)) { best.set(j, d + e); q.push([d + e, j]); } } return Infinity; };
    let more = Math.floor(n / 5); for (const [d, a, b] of all) { if (!more) break; if (pairs.has(key(a, b)) || trip(a, b, d * 2.4) <= d * 2.2) continue; pairs.add(key(a, b)); near[a].push([b, d]); near[b].push([a, d]); pick.push([a, b]); more--; }
    pick.sort((p, q) => Links.TYPES[roadFor(S[q[0]], S[q[1]])].rank - Links.TYPES[roadFor(S[p[0]], S[p[1]])].rank); // great roads first
    for (const [a, b] of pick) F.lay(w, S[a], S[b]);
  };

  // a world fresh from MA.WorldGen.generate: its plain roads are laid again as linked ones, with bridges. The land, places and names
  // stay as they were, so a seed still gives the same world
  F.relink = (w) => { const had = w.lines.some(Links.isRoad), old = w.lines; F.lines(w); if (!had) return w; w.lines = w.lines.filter((l) => !Links.isRoad(l)); F.roads(w); if (!w.lines.some(Links.isRoad)) w.lines = old; return w; };

  // ---------------------------------------------------------------- settlements that suit the land they stand on
  const suit = (w, s, r, has) => {
    const c = around(w, s, 3), n = (...k) => k.reduce((a, q) => a + (c[q] || 0), 0); const base = s.type, p = r();
    if (base === 'port') return p < 0.4 ? 'fishing_village' : p < 0.5 ? 'pirate_cove' : p < 0.6 ? 'harbour_city' : base;
    if (base === 'mining') return p < 0.4 && has('dwarf') ? 'dwarven' : base;
    if (base === 'ruins') return p < 0.3 ? 'abandoned' : p < 0.5 ? 'ghost_town' : base;
    if (base === 'castle') return p < 0.4 ? 'frontier_fort' : base;
    if (base !== 'village' && base !== 'town' && base !== 'farming') return base;
    if (n('lake') > 1 && p < 0.6) return 'lake_town';
    if (n('forest', 'ancient') > 9) return p < 0.4 && has('elf') ? 'elven' : p < 0.65 ? 'logging_camp' : base;
    if (n('desert', 'dunes') > 9) return p < 0.4 ? 'caravanserai' : p < 0.6 ? 'nomad_camp' : base;
    if (n('tundra', 'snow') > 9) return p < 0.35 ? 'frontier_fort' : p < 0.5 ? 'nomad_camp' : base;
    if (base === 'town') return p < 0.4 ? 'market_town' : base;
    return p < 0.25 ? 'hamlet' : p < 0.37 && has('halfling') ? 'halfling' : p < 0.45 ? 'monastery' : base;
  };

  // ---------------------------------------------------------------- realms
  const rulerRank = (name, s, has) => (s.type === 'elven' && has('elf') ? 'elf_ruler' : s.type === 'dwarven' && has('dwarf') ? 'dwarf_ruler' : /^empire/i.test(name) ? 'emperor' : /^high kingdom/i.test(name) ? 'high_king' : /^duchy/i.test(name) ? 'duke' : 'king');
  // picks the largest places, well apart, as the seats of new realms
  const seats = (w, k) => { const S = w.settlements.filter((s) => !EMPTY.has(s.type) && !WILD.has(s.type)).sort((a, b) => size(b) - size(a)), out = []; for (let gap = Math.max(w.W, w.H) / 2; out.length < k && gap > 8; gap *= 0.75) for (const s of S) if (out.length < k && !out.some((o) => o === s || Math.hypot(o.x - s.x, o.y - s.y) < gap)) out.push(s); return out; };
  // R: [{ label (a region label on the map), seat }]
  const claim = (w, R, st, has, places) => {
    const M = masses(w), from = (q) => q.seat || q.label, reach = w.W * 0.45; const land = (q) => M[cellOf(w, from(q).x, from(q).y)];
    for (const s of w.settlements) { const p = places.get(s), want = p && p.realm; if (want === 'none' || EMPTY.has(s.type) && !want || WILD.has(s.type) && !want) continue; let best = R.find((q) => want && q.place === want) || null, bd = reach;
      if (!best) for (const q of R) { const d = Math.hypot(from(q).x - s.x, from(q).y - s.y) * (land(q) && land(q) === M[cellOf(w, s.x, s.y)] ? 1 : 1.6); if (d < bd) { bd = d; best = q; } } if (best) { s.owner = best.name; best.towns.push(s); } }
    for (const q of R) { if (!q.towns.length) continue; const mine = (s) => (places.has(s) ? 0.1 : 0); const cap = q.towns.find((s) => (places.get(s) || {}).capital) || (q.seat && q.towns.includes(q.seat) ? q.seat : q.towns.slice().sort((a, b) => size(b) + mine(b) - size(a) - mine(a))[0]);
      quietly(() => MA.Leaders.setCapital(w, cap, q.name)); if (st.rulers) quietly(() => MA.Leaders.create(w, rulerRank(q.name, cap, has), { seat: cap, realm: q.name })); }
  };

  // ---------------------------------------------------------------- labels
  const box = (l) => { const wd = l.text.length * l.size * (l.style === 'region' ? 0.95 : 0.6) / 2; return [l.x - wd, l.y - l.size * 0.7, l.x + wd, l.y + l.size * 0.7]; };
  const townBox = (w, s) => { const k = Math.max(0.6, w.W / 320), wd = Math.max(6, (s.name || '').length * 2.4 + 2) / 2 * k; return [s.x - wd, s.y - 5 * k, s.x + wd, s.y + 9 * k]; }; // names of places keep their size on screen, so they cover more of a bigger map
  const hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const room = (w, l) => { const b = box(l); return b[0] > 2 && b[2] < w.W - 2 && b[1] > 2 && b[3] < w.H - 2 && !w.labels.some((o) => o !== l && hit(b, box(o))) && !w.settlements.some((s) => hit(b, townBox(w, s))); };
  // the clear spot nearest to where a name would like to be; ok says whether a spot is on the right kind of ground
  const settle = (w, l, ok) => { const x0 = l.x, y0 = l.y; for (let d = 0; d <= w.W / 5; d += 1.5) for (let k = 0; k < (d ? 12 : 1); k++) { const a = k / 12 * Math.PI * 2; l.x = x0 + Math.cos(a) * d; l.y = y0 + Math.sin(a) * d; if (ok(l) && room(w, l)) return true; } l.x = x0; l.y = y0; return false; };
  const regionSize = (w) => Math.round(Math.max(4, w.W / 55) * 10) / 10;

  // ---------------------------------------------------------------- all of it
  F.finish = (w, list, st, dOcean) => {
    const r = U.rng(((st.seed >>> 0) * 31 + (st.finSeed || 0) * 7919 + 5) >>> 0); const out = (st.noPeoples || []).slice(); const has = (p) => !out.includes(p); const places = new Map(), regions = [];
    if (out.length) w.loreRules = { out: { peoples: out, jobs: [], ranks: [] } };
    for (const p of list) { const nm = (p.name || '').trim() || (p.kind === 'settlement' ? MA.names.place(r) : p.kind === 'marker' ? MA.MARKERS[p.type].name : p.style === 'region' ? F.kingdom(r).toUpperCase() : p.style === 'water' ? F.sea(r) : MA.names.place(r));
      if (p.kind === 'settlement') { const q = F.shore(w, p.x, p.y) || [p.x, p.y]; const s = { id: U.uid('stl'), name: nm, type: p.type, x: q[0], y: q[1], townId: null, notes: p.notes || '', hidden: !!p.hidden }; for (const k of ['icon', 'color', 'labelColor', 'nm', 'ink', 'iconAt', 'nameScale']) if (p[k]) s[k] = p[k]; if (p.scale && p.scale !== 1) s.scale = p.scale; w.settlements.push(s); places.set(s, p); }
      else if (p.kind === 'marker') { const m = { id: U.uid('mk'), type: p.type, name: nm, x: p.x, y: p.y, notes: p.notes || '', color: p.color || '#8b1a1a', hidden: !!p.hidden }; if (p.icon) m.icon = p.icon; if (p.nm) m.nm = p.nm; if (p.ink) m.ink = p.ink; if (p.scale && p.scale !== 1) m.scale = p.scale; w.markers.push(m); }
      else { const l = { id: U.uid('lbl'), x: p.x, y: p.y, text: nm, size: p.size, style: p.style, angle: p.angle || 0, color: p.color || '' }; if (p.curve) l.curve = p.curve; if (p.stack) l.stack = true; if (p.ink) l.ink = p.ink; w.labels.push(l); if (p.style === 'region') regions.push({ label: l, place: p.id, name: F.realmName(nm), towns: [] }); } }
    if (st.extraStl > 0) { const n0 = w.settlements.length; MA.WorldGen.addSettlements(w, r, st.extraStl, dOcean); const used = new Set(w.settlements.slice(0, n0).map((s) => s.name)); const n = {}, most = 1 + Math.round(st.extraStl / 10); for (const s of w.settlements.slice(n0)) { const t = suit(w, s, r, has); if (t !== s.type && (n[t] || 0) < most) { n[t] = (n[t] || 0) + 1; s.type = t; } /* no more than a few of each special kind */ for (let k = 0; k < 20 && used.has(s.name); k++) s.name = MA.names.place(r); used.add(s.name); } }
    handLines(w); if (st.roads) F.roads(w);

    // realms: the kingdoms named on the map, or new ones round the largest places
    let R = regions; const land = (l) => F.isDry(w, l.x, l.y);
    if (!R.length && st.autoNames && w.settlements.length) { const k = st.realms > 0 ? st.realms : U.clamp(Math.round(w.settlements.length / 9), 1, 5);
      R = seats(w, k).map((s) => { const t = F.kingdom(r); const l = { id: U.uid('lbl'), x: s.x, y: s.y - 9, text: t.toUpperCase(), size: regionSize(w), style: 'region', angle: 0, color: '' }; return { label: l, seat: s, name: F.realmName(t), towns: [], fresh: true }; }); }
    if (st.owners !== false && R.length) claim(w, R, st, has, places);
    for (const q of R) if (q.fresh) { const S = q.towns.length ? q.towns : [q.seat]; q.label.x = S.reduce((a, s) => a + s.x, 0) / S.length; q.label.y = S.reduce((a, s) => a + s.y, 0) / S.length; if (settle(w, q.label, land)) w.labels.push(q.label); else { q.label.size = Math.round(q.label.size * 7) / 10; if (settle(w, q.label, () => true)) w.labels.push(q.label); } }
    // seas, and a kingdom's name on a world without settlements
    if (st.autoNames) { const mine = w.labels.slice(), sea = mine.some((l) => l.style === 'water'), reg = mine.some((l) => l.style === 'region'); w.labels = []; quietly(() => MA.WorldGen.addLabels(w, r, dOcean)); const more = w.labels; w.labels = mine;
      for (const l of more) { const water = l.style === 'water'; if (water ? sea : reg) continue; l.text = water ? F.sea(r) : F.kingdom(r).toUpperCase(); if (water ? settle(w, l, (q) => !F.isDry(w, q.x, q.y)) : settle(w, l, land)) w.labels.push(l); } }
    quietly(() => { W.sync(w); for (const l of w.labels) if (l.style === 'water') { const b = W.bodyAt(w, l.x, l.y); if (b && !b.name) b.name = l.text; } });
    if (st.nameWater) quietly(() => { W.sync(w); for (const ln of w.lines) if (ln.kind === 'river' && !ln.name && !ln.channelOf && G.polylineLength(ln.points) > 14) ln.name = riverName(r);
      for (const b of W.bodies(w)) { if (b.type === 'sea' || b.name) continue; const a = W.area(w, b.id); if (a.n < 14) continue; b.name = lakeName(r); if (a.n < 60) continue; const l = { id: U.uid('lbl'), x: a.cx, y: a.cy, text: b.name, size: Math.round(Math.max(1.8, w.W / 150) * 10) / 10, style: 'water', angle: 0, color: '' }; if (!F.isDry(w, l.x, l.y) && room(w, l)) w.labels.push(l); } });
    if (st.nameLand) quietly(() => MA.Naming.landmasses(w, r)); if (st.nameFeat) quietly(() => MA.Naming.features(w, r));
    for (const l of w.lines) { delete l.drawn; delete l.kept; }
    quietly(() => W.sync(w)); return w;
  };

  // ---------------------------------------------------------------- the map as the editor draws it
  // a world editor of its own for a world that is not open: point its view somewhere and call render(ctx).
  // again() is called whenever more of the map has been painted
  F.viewer = (w, again) => {
    const app = Object.create(MA.app), own = (k, value) => Object.defineProperty(app, k, { value, writable: true }); const nothing = () => {}; own('world', w); own('ed', null); own('requestRender', again); for (const k of ['requestOverlay', 'changed', 'autosave']) own(k, nothing);
    return (app.ed = new MA.WorldEditor(app, w));
  };
})(window.MA);
