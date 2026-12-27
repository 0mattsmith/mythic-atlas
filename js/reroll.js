/* D&D Map Builder - reroll part of a world: a coastline, a mountain range, a stretch of country with its places
   The rest of the map is left exactly as it was, and so is everything the user made, moved, renamed or locked.
     object.gen       fingerprint of something the app made. Once it no longer matches, the thing was changed by hand and is the user's
     world.handLand   cells the user painted (runs, see pack)
     world.keepLand   cells the user marked as "keep" with the Reroll tool (runs)
     world.gen        1 = this world was made by a version that leaves fingerprints
   One rule decides how much a cell may change: w = 0 on everything that stays, rising to 1 a few cells away from it. So new land
   always meets the old without a seam.
   Towns are in reroll-town.js, the tool and its panel in reroll-ui.js. Loads after forge.js. */
'use strict';
(function (MA) {
  const U = MA.util, G = MA.geom, T = MA.T, W = MA.Water, Links = MA.Links, Gen = MA.WorldGen; if (!W || !Links || !Gen || !MA.Forge) return;
  const RR = MA.Reroll = {};
  const wrap = RR.wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, base, ...a); }; };
  const quietly = (f) => { try { return f(); } catch (e) { console.error(e); return null; } };

  // ---------------------------------------------------------------- who made what
  const r2 = (v) => Math.round(v * 100) / 100;
  const print = (o) => U.hashStr((o.ink ? JSON.stringify(o.ink) : '') + (o.nm || o.stack ? JSON.stringify([o.nm, o.stack]) : '') + JSON.stringify(o.points
    ? [o.points.map((p) => [r2(p[0]), r2(p[1])]), o.kind, o.style, o.name, o.color, r2(o.width || 1), o.lore, o.secrets, o.notes]
    : [r2(o.x), r2(o.y), o.type, o.name, o.text, o.size, o.style, r2(o.angle || 0), o.curve, o.notes, o.lore, o.secrets, !!o.hidden, o.icon, o.color, o.labelColor, o.scale, o.owner, !!o.capital])).toString(36);
  RR.stampOne = (o) => { o.gen = print(o); };
  RR.untouched = (o) => !!o.gen && o.gen === print(o);
  const GROUPS = ['settlements', 'lines', 'labels'];
  // mine: ids of what the user put on the map while it was being made
  RR.stamp = (w, mine) => { for (const k of GROUPS) for (const o of w[k]) if (!mine || !mine.has(o.id)) RR.stampOne(o); w.gen = 1; };

  // worlds fresh from a generator are stamped when they are opened, once names, realms and roads are all in place
  const fresh = new WeakMap();
  wrap(Gen, 'generate', function (base, ...a) { const w = base.apply(this, a); fresh.set(w, new Set()); return w; });
  wrap(Gen, 'fromSketch', function (base, opt) {
    const q = base.call(this, opt), mine = new Set(); for (const l of q.world.lines) if (l.drawn) mine.add(l.id); fresh.set(q.world, mine);
    if (opt.hints) { const m = new Uint8Array(opt.hints.length); let n = 0; for (let i = 0; i < m.length; i++) if (opt.hints[i] !== 255) { m[i] = 1; n++; } if (n) q.world.handLand = RR.pack(m); }
    return q;
  });
  wrap(MA.Forge, 'finish', function (base, w, list, ...a) { // the wizard adds the places and names the user put down first, then its own
    const mine = fresh.get(w), n = { settlements: w.settlements.length, labels: w.labels.length }; const r = base.call(this, w, list, ...a);
    if (mine) { const add = (k, c) => w[k].slice(n[k], n[k] + c).forEach((o) => mine.add(o.id)); add('settlements', list.filter((p) => p.kind === 'settlement').length); add('labels', list.filter((p) => p.kind !== 'settlement' && p.kind !== 'marker').length); }
    return r;
  });
  RR.arrive = (w) => { const mine = fresh.get(w); if (!mine) return; fresh.delete(w); quietly(() => W.sync(w)); RR.stamp(w, mine); };

  // ---------------------------------------------------------------- cells, packed as the lengths of alternating runs of 0 and 1
  RR.pack = (m) => { const out = []; let v = 0, n = 0; for (let i = 0; i < m.length; i++) { if ((m[i] ? 1 : 0) === v) n++; else { out.push(n.toString(36)); v = 1 - v; n = 1; } } out.push(n.toString(36)); return out.join(','); };
  RR.unpack = (s, N) => { const m = new Uint8Array(N); if (typeof s !== 'string' || !s) return m; let i = 0, v = 0; for (const q of s.split(',')) { const n = parseInt(q, 36) || 0; if (v) m.fill(1, i, Math.min(N, i + n)); i += n; v = 1 - v; } return m; };
  const any = RR.any = (m) => !!m && m.some(Boolean);

  // ---------------------------------------------------------------- distances (in cells) from a set of cells
  const far = 1e6;
  const distance = (w, h, on) => {
    const D = new Float32Array(w * h); for (let i = 0; i < D.length; i++) D[i] = on(i) ? 0 : far; const d2 = Math.SQRT2;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; let v = D[i]; if (!v) continue; if (x) v = Math.min(v, D[i - 1] + 1); if (y) { v = Math.min(v, D[i - w] + 1); if (x) v = Math.min(v, D[i - w - 1] + d2); if (x < w - 1) v = Math.min(v, D[i - w + 1] + d2); } D[i] = v; }
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; let v = D[i]; if (!v) continue; if (x < w - 1) v = Math.min(v, D[i + 1] + 1); if (y < h - 1) { v = Math.min(v, D[i + w] + 1); if (x < w - 1) v = Math.min(v, D[i + w + 1] + d2); if (x) v = Math.min(v, D[i + w - 1] + d2); } D[i] = v; }
    return D;
  };
  RR.distance = distance;
  const smooth = (t) => { t = U.clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const NB4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  // gives the cells in `list` the value of the nearest cell that is not in it and passes `ok`
  const spread = (w, h, list, ok, get, set) => {
    const todo = new Set(list); let front = []; const near = (i, f) => { const x = i % w, y = (i / w) | 0; for (const [dx, dy] of NB4) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h) f(Y * w + X); } };
    for (const i of todo) near(i, (j) => { if (!todo.has(j) && ok(j)) front.push([i, get(j)]); });
    while (front.length) { const next = []; for (const [i, v] of front) { if (!todo.has(i)) continue; todo.delete(i); set(i, v); near(i, (j) => { if (todo.has(j)) next.push([j, v]); }); } front = next; }
    return todo; // cells that touch nothing suitable
  };

  // ---------------------------------------------------------------- what stays and what goes
  const isRoad = Links.isRoad, HIGH = new Set([T.mountains, T.volcanic]), OPEN = new Set([T.beach, T.cliffs]);
  const cellOf = (w, x, y) => U.clamp(Math.floor(y), 0, w.H - 1) * w.W + U.clamp(Math.floor(x), 0, w.W - 1);
  const curveOf = (ln) => Links.curve(ln);
  // the parts of a line inside the area: { P, cum, inn: per point, share }
  const inside = (w, ln, A) => { const P = Links.poly.resample ? Links.poly.resample(curveOf(ln), 0.5) : dense(curveOf(ln), 0.5), inn = P.map((p) => !!A[cellOf(w, p[0], p[1])]); return { P, inn, n: inn.filter(Boolean).length, share: inn.filter(Boolean).length / (inn.length || 1) }; };
  const dense = (P, step) => { const out = []; for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let k = 0; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } out.push(P[P.length - 1].slice(0, 2)); return out; };
  // the settlements at the two ends of a road
  const endsOf = (w, ln) => { const L = ln.link; const at = (p) => { let b = null, bd = 1.5; for (const s of w.settlements) { const d = Math.hypot(s.x - p[0], s.y - p[1]); if (d < bd) { bd = d; b = s; } } return b; }; const byId = (id) => w.settlements.find((s) => s.id === id) || null; return L ? [byId(L.a), byId(L.b)] : [at(ln.points[0]), at(ln.points[ln.points.length - 1])]; };

  // o: { coast, relief, land, water, places, roads (what to reroll), change 0..1, all (also what the user made) }
  // held(type, object): is it locked in the editor? hand, keep: cell masks
  RR.plan = (w, area, o, held, hand, keep) => {
    const N = w.W * w.H, A = new Uint8Array(N); let n = 0; for (let i = 0; i < N; i++) if (area[i] && !(keep && keep[i])) { A[i] = 1; n++; }
    const inA = (q) => !!A[cellOf(w, q.x, q.y)], free = (type, q) => !q.lock && !(held && held(type, q)) && (o.all || RR.untouched(q)); const mine = []; const stays = (type, q) => { if (!q.lock && !(held && held(type, q)) && !o.all && !RR.untouched(q)) mine.push(q); };
    // anything another part of the world refers to by id stays: a ruler's seat, an army's home, a quest
    const rest = {}; for (const k of Object.keys(w)) if (!['terrain', 'elev', 'water', 'settlements', 'lines', 'labels', 'markers', 'towns', 'handLand', 'keepLand'].includes(k)) rest[k] = w[k]; const refs = JSON.stringify([rest, w.markers.filter((m) => !m.linkOf)]); const cited = (id) => refs.includes(id);

    let S = []; if (o.places) for (const s of w.settlements) { if (!inA(s)) continue; if (!free('settlement', s)) { stays('settlement', s); continue; } if (!s.townId && !s.capital && !cited(s.id)) S.push(s); }
    // a road the user made keeps the places at its ends
    const roads = w.lines.filter((l) => isRoad(l) && l.points.length > 1), ends = new Map(roads.map((l) => [l, endsOf(w, l)])); const rivers = w.lines.filter((l) => l.kind === 'river' && l.points.length > 1);
    { const held2 = new Set(); for (const l of w.lines) if (!free('line', l)) { for (const s of ends.get(l) || [l.link && w.settlements.find((q) => q.id === l.link.a), l.link && w.settlements.find((q) => q.id === l.link.b)]) if (s) held2.add(s); } S = S.filter((s) => !held2.has(s)); }
    const goneS = new Set(S), R = []; for (const l of roads) { const hit = ends.get(l).some((s) => goneS.has(s)), at = o.roads ? inside(w, l, A) : null; if (!hit && !(at && (at.share > 0.15 || at.n > 6))) continue; if (free('line', l)) R.push({ l, ends: ends.get(l) }); else stays('line', l); }
    // rivers: those that lie inside go, those that pass through get a new course in here
    const goneV = [], bent = []; if (o.water) { const tied = new Set(); for (const l of rivers) { const at = inside(w, l, A); if (!at.n) continue; if (!free('line', l)) { stays('line', l); continue; } if (l.link || l.channelOf || l.pool || cited(l.id)) continue; if (at.share > 0.94) goneV.push(l); else if (at.n > 8) bent.push({ l, at }); }
      for (let again = true; again;) { again = false; for (const l of rivers) { if (goneV.includes(l) || bent.some((b) => b.l === l)) continue; const m = Links.mouth(w, l); if (m.how === 'river' && !tied.has(m.ln)) { tied.add(m.ln); const i = goneV.indexOf(m.ln), j = bent.findIndex((b) => b.l === m.ln); if (i >= 0) { goneV.splice(i, 1); again = true; } if (j >= 0) { bent.splice(j, 1); again = true; } } } } } // the river another one runs into stays
    const L = o.relief || o.land || o.coast ? w.labels.filter((l) => l.style === 'place' && inA(l) && free('label', l)) : [];
    for (const l of w.labels) if (l.style === 'place' && inA(l) && !free('label', l)) stays('label', l);
    let painted = 0; if (hand && !o.all && (o.coast || o.relief || o.land || o.water)) for (let i = 0; i < N; i++) if (A[i] && hand[i]) painted++;
    return { A, n, S, R, goneV, bent, L, mine, painted, cells: n };
  };

  // the cells that must not change, whatever is rerolled around them
  const fixedCells = (w, p, o, hand) => {
    const { A } = p, F = new Uint8Array(w.W * w.H); for (let i = 0; i < F.length; i++) F[i] = A[i] && !(hand && !o.all && hand[i]) ? 0 : 1;
    const disc = (x, y, rx, ry) => { for (let Y = Math.max(0, Math.floor(y - ry)); Y <= Math.min(w.H - 1, y + ry); Y++) for (let X = Math.max(0, Math.floor(x - rx)); X <= Math.min(w.W - 1, x + rx); X++) if (((X + 0.5 - x) / rx) ** 2 + ((Y + 0.5 - y) / ry) ** 2 <= 1) F[Y * w.W + X] = 1; };
    const goneS = new Set(p.S), goneR = new Set(p.R.map((q) => q.l)), goneV = new Set(p.goneV.concat(p.bent.map((b) => b.l)));
    for (const s of w.settlements) if (!goneS.has(s)) { const f = quietly(() => Links.frameOf(w, s)) || { rx: 1, ry: 1 }; disc(s.x, s.y, Math.max(2.4, f.rx * 1.25 + 0.8), Math.max(2.4, f.ry * 1.25 + 0.8)); } // its town plan shows this very ground
    for (const m of w.markers) if (!m.linkOf) disc(m.x, m.y, 1.6, 1.6);
    for (const l of w.lines) { if (goneR.has(l) || goneV.has(l) || l.kind === 'border') continue; const r = l.kind === 'river' ? Math.max(1.3, Links.widthOf(l) * 0.7 + 0.7) : 0.9; for (const q of dense(curveOf(l), 0.7)) disc(q[0], q[1], r, r); }
    const wt = W.of(w); const guard = new Set(Object.values(wt.bodies).filter((b) => b.lock || (!o.all && (b.lore || b.secrets || b.notes)) || w.lines.some((l) => l.pool && l.pool.body === b.id)).map((b) => b.id)); if (guard.size) for (let i = 0; i < F.length; i++) if (guard.has(wt.mask[i])) { const b = wt.bodies[wt.mask[i]]; if (b.type !== 'sea' || b.lock) F[i] = 1; }
    return F;
  };

  // ---------------------------------------------------------------- the land
  const reland = (w, p, o, F, r, seed) => {
    const { W: ww, H: hh } = w, N = ww * hh, E = w.elev, Tr = w.terrain, k = U.clamp(o.change, 0, 1); const D = distance(ww, hh, (i) => F[i]); let top = 0; for (let i = 0; i < N; i++) if (!F[i] && D[i] < far && D[i] > top) top = D[i]; if (!top) return;
    const band = U.clamp(top * 0.45, 1.5, 7), wt = new Float32Array(N), list = []; for (let i = 0; i < N; i++) if (!F[i]) { wt[i] = smooth(Math.min(D[i], 99) / band); list.push(i); } if (!list.length) return;
    const n1 = U.makeNoise(seed), n2 = U.makeNoise(seed + 101), n3 = U.makeNoise(seed + 202), n4 = U.makeNoise(seed + 303), S = Math.sqrt(list.length); const fx = 1 / U.clamp(S / 2.6, 7, 46); // features suited to the size of the area
    const XY = (i) => [i % ww, (i / ww) | 0]; const was = { e: E.slice(), t: Tr.slice() };
    const oldHigh = (i) => (was.e[i] > 0 ? (HIGH.has(was.t[i]) ? 1 : was.t[i] === T.hills ? 0.55 : 0) : 0);
    // farm fields belong to the places that worked them
    if (p.S.length && !o.land) { const near = list.filter((i) => Tr[i] === T.farmland && p.S.some((s) => Math.hypot(s.x - i % ww, s.y - ((i / ww) | 0)) < 6)); for (const i of near) Tr[i] = T.grass; }

    if (o.water) { // lakes go; new ones come further down, once the land is known
      const lake = list.filter((i) => E[i] > 0 && Tr[i] === T.lake); p.lakeCells = lake.length; spread(ww, hh, lake, (j) => E[j] > 0 && Tr[j] !== T.lake, (j) => Tr[j], (i, v) => { Tr[i] = HIGH.has(v) || OPEN.has(v) || v === T.farmland ? T.grass : v; }).forEach((i) => { Tr[i] = T.grass; }); }

    if (o.coast) {
      const toSea = distance(ww, hh, (i) => E[i] <= 0), toLand = distance(ww, hh, (i) => E[i] > 0); const sd = (i) => U.clamp((E[i] > 0 ? toSea[i] - 0.5 : 0.5 - toLand[i]) / 8, -1, 1); const dry = list.filter((i) => E[i] > 0).length, share = dry / list.length;
      if (dry && share < 1) {
        const f = new Float32Array(N); for (const i of list) { const [x, y] = XY(i), a = 0.12 / fx, X = x + n3.fbm(x * fx * 1.5, y * fx * 1.5, 3) * a * 6, Y = y + n3.fbm(x * fx * 1.5 + 40, y * fx * 1.5 + 9, 3) * a * 6; f[i] = sd(i) * (1 - k * 0.92) + (n1.fbm(X * fx + 11, Y * fx + 3, 5) * 1.5 + n2.fbm(x * 0.21, y * 0.21, 3) * 0.28) * (0.35 + k * 0.85); }
        const vals = list.map((i) => f[i]).sort((a, b) => a - b), cut = vals[U.clamp(Math.floor((1 - U.clamp(share * (0.94 + r() * 0.12), 0.02, 0.98)) * vals.length), 0, vals.length - 1)]; const land = new Uint8Array(N); for (let i = 0; i < N; i++) land[i] = E[i] > 0 ? 1 : 0; for (const i of list) land[i] = sd(i) * (1 - wt[i]) + (f[i] - cut) * wt[i] * 1.6 > 0 ? 1 : 0;
        // no single-cell islands and puddles
        const seen = new Uint8Array(N); for (const s of list) { if (seen[s]) continue; const v = land[s], q = [s]; seen[s] = 1; let out = false; for (let a = 0; a < q.length; a++) { const [x, y] = XY(q[a]); for (const [dx, dy] of NB4) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= ww || Y >= hh) continue; const j = Y * ww + X; if (land[j] !== v) continue; if (F[j]) { out = true; continue; } if (!seen[j]) { seen[j] = 1; q.push(j); } } } if (!out && q.length < (v ? 5 : 9)) for (const i of q) land[i] = 1 - v; }
        const inn = distance(ww, hh, (i) => !land[i]), off = distance(ww, hh, (i) => land[i]), born = []; for (const i of list) { const [x, y] = XY(i); if (land[i] && E[i] <= 0) { E[i] = U.clamp(Math.round(3 + inn[i] * 2.4 + n2(x * 0.3, y * 0.3) * 3), 1, 40); born.push(i); } else if (!land[i] && E[i] > 0) { E[i] = -U.clamp(Math.round(4 + off[i] * 5 + n2(x * 0.3, y * 0.3) * 3), 3, 90); Tr[i] = T.grass; } }
        spread(ww, hh, born, (j) => E[j] > 0 && Tr[j] !== T.lake && was.e[j] > 0, (j) => Tr[j], (i, v) => { Tr[i] = HIGH.has(v) || v === T.hills || OPEN.has(v) || v === T.farmland ? T.grass : v; }).forEach((i) => { Tr[i] = T.grass; });
        p.coastMoved = true;
      }
    }
    const sea = distance(ww, hh, (i) => E[i] <= 0), dry = list.filter((i) => E[i] > 0 && Tr[i] !== T.lake);
    if (o.relief && dry.length) { // the same amount of high ground, somewhere else: ranges run along ridges of the noise
      const all = dry.filter((i) => E[i] > 0).length; let pm = dry.filter((i) => HIGH.has(was.t[i])).length / all, ph = dry.filter((i) => was.t[i] === T.hills).length / all; if (all > 220) { pm = Math.max(pm, 0.07 * k * k); ph = Math.max(ph, 0.06 * k * k); }
      const a = r() * Math.PI, c = Math.cos(a), s = Math.sin(a), mix = 0.45 + k * 0.55, score = new Float32Array(N); for (const i of dry) { const [x, y] = XY(i), u = (x * c + y * s) * fx * 0.75, v = (-x * s + y * c) * fx * 1.9; const ridge = 1 - Math.abs(n1.fbm(u + 31, v + 7, 4)) * 2.6, fresh = ridge * 0.8 + n4.fbm(x * 0.13, y * 0.13, 3) * 0.45 - (sea[i] < 3 ? 0.35 : 0); const m = mix * wt[i]; score[i] = oldHigh(i) * 1.1 * (1 - m) + fresh * m - (1 - wt[i]) * 0.02; }
      const rank = dry.slice().sort((p1, q1) => score[q1] - score[p1]), nm = Math.round(pm * all), nh = Math.round(ph * all), left = []; const keepLava = new Set(dry.filter((i) => was.t[i] === T.volcanic && wt[i] < 0.5));
      rank.forEach((i, at) => { const [x, y] = XY(i), z = n2.fbm(x * 0.2, y * 0.2, 2) * 8; let e; if (at < nm) { Tr[i] = keepLava.has(i) ? T.volcanic : T.mountains; e = 66 + (1 - at / Math.max(1, nm)) * 48 + z; } else if (at < nm + nh) { Tr[i] = T.hills; e = 38 + (1 - (at - nm) / Math.max(1, nh)) * 18 + z; } else { if (HIGH.has(Tr[i]) || Tr[i] === T.hills) left.push(i); e = Math.min(HIGH.has(was.t[i]) || was.t[i] === T.hills ? 30 : was.e[i] > 0 ? was.e[i] : 30, 34, 4 + sea[i] * 2.6) + z * 0.5; } E[i] = U.clamp(Math.round(U.lerp(E[i], e, Math.max(0.25, wt[i]))), 1, 127); });
      spread(ww, hh, left, (j) => E[j] > 0 && !HIGH.has(Tr[j]) && Tr[j] !== T.hills && Tr[j] !== T.lake && !OPEN.has(Tr[j]) && Tr[j] !== T.farmland, (j) => Tr[j], (i, v) => { Tr[i] = v; }).forEach((i) => { Tr[i] = T.grass; });
    }
    if (o.land && dry.length) { // the kinds of land that suit this part of the world, in new places
      const asp = ww / hh; const at = (i, dt, dm) => { const [x, y] = XY(i), nx = x / ww, ny = y / hh, hN = Math.min(0.48, E[i] / 127), temp = 1 - Math.abs(ny - 0.62) * 1.75 - hN * 0.45 + n4.fbm(x * fx * 0.8, y * fx * 0.8, 3) * 0.32 + dt, moist = n2.fbm(x * fx * 1.1, y * fx * 1.1, 4) * 0.8 + 0.5 + (sea[i] < 4 ? 0.08 : 0) + dm; return Gen.biomeAt(hN, temp, moist, sea[i], nx * asp, ny, n3, n1); };
      const flat = dry.filter((i) => !HIGH.has(Tr[i]) && Tr[i] !== T.hills), sample = flat.filter((_, i) => i % Math.max(1, Math.round(flat.length / 500)) === 0), count = (f) => { const c = {}; for (const i of sample) { const t = f(i); c[t] = (c[t] || 0) + 1; } return c; }; const old = count((i) => (was.e[i] > 0 && was.t[i] !== T.farmland && was.t[i] !== T.lake ? was.t[i] : T.grass)); let best = [0, 0], bs = 1e9; // the climate the old land had
      for (let dt = -0.6; dt <= 0.61; dt += 0.15) for (let dm = -0.3; dm <= 0.31; dm += 0.1) { const c = count((i) => at(i, dt, dm)); let s = Math.abs(dt) * 20 * k + Math.abs(dm) * 20 * k; for (const t of new Set([...Object.keys(c), ...Object.keys(old)])) s += Math.abs((c[t] || 0) - (old[t] || 0)); if (s < bs) { bs = s; best = [dt, dm]; } }
      const swap = new Map(); for (const i of flat) { const [x, y] = XY(i); if (wt[i] < 0.3 + n3(x * 0.4, y * 0.4) * 0.25) continue; if (0.5 + n1.fbm(x * fx * 1.4 + 70, y * fx * 1.4, 3) * 1.4 > 0.25 + k * 1.3) continue; let t = at(i, best[0], best[1]); if (HIGH.has(t) || t === T.hills) t = T.grass; swap.set(i, t); } for (const [i, t] of swap) Tr[i] = t;
    }
    // beaches and cliffs only by the sea
    { const inland = dry.filter((i) => OPEN.has(Tr[i]) && sea[i] > 2.5 && !(was.t[i] === Tr[i] && !p.coastMoved)); spread(ww, hh, inland, (j) => E[j] > 0 && !OPEN.has(Tr[j]) && !HIGH.has(Tr[j]) && Tr[j] !== T.lake && Tr[j] !== T.farmland, (j) => Tr[j], (i, v) => { Tr[i] = v; }).forEach((i) => { Tr[i] = T.grass; });
      if (p.coastMoved && !o.land) for (const i of dry) if (sea[i] <= 1.1 && was.e[i] <= 0) { const [x, y] = XY(i); if (n3(x * 0.25, y * 0.25) > 0.1) Tr[i] = T.beach; } }
    if (o.water && p.lakeCells) { // about as much lake as there was, in low ground away from the shore
      let left = p.lakeCells, tries = 0; const spots = dry.filter((i) => wt[i] > 0.7 && sea[i] > 4 && !HIGH.has(Tr[i])); while (left > 4 && spots.length && tries++ < 40) { let c = r.pick(spots); for (let q = 0; q < 6; q++) { const d = r.pick(spots); if (E[d] < E[c]) c = d; } const size = Math.min(left, Math.round(8 + r() * Math.min(160, p.lakeCells))), R = Math.sqrt(size / Math.PI), [cx, cy] = XY(c), M = Math.ceil(R * 1.6); let n = 0;
        for (let y = cy - M; y <= cy + M; y++) for (let x = cx - M; x <= cx + M; x++) { if (x < 0 || y < 0 || x >= ww || y >= hh) continue; const i = y * ww + x, g = Math.atan2(y - cy, x - cx); if (F[i] || E[i] <= 0 || sea[i] < 3 || wt[i] < 0.4 || Math.hypot(x - cx, y - cy) > R * (1 + 0.55 * n1(Math.cos(g) * 1.3 + tries, Math.sin(g) * 1.3 + 5))) continue; if (Tr[i] !== T.lake) n++; Tr[i] = T.lake; } left -= Math.max(n, 2); } }
    let box = null; for (const i of list) if (E[i] !== was.e[i] || Tr[i] !== was.t[i]) { if (W.fineClear) W.fineClear(w, i); const [x, y] = XY(i); if (!box) box = [x, y, x + 1, y + 1]; else { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x + 1); box[3] = Math.max(box[3], y + 1); } }
    p.box = box;
  };

  // ---------------------------------------------------------------- rivers
  // a way for water from one spot to another inside the area: downhill where it can, winding a little
  const vale = (w, A, a, b, nz, wet) => {
    const s = cellOf(w, a[0], a[1]), e = cellOf(w, b[0], b[1]), g = new Map([[s, 0]]), came = new Map(), open = new MA.Heap(), done = new Set(); open.push(0, s); let it = 0;
    while (open.size && it++ < 60000) { const c = open.pop(); if (c === e) { const out = [c]; let k = c; while (came.has(k)) out.push(k = came.get(k)); return out.reverse().map((i, q, l) => (q === 0 ? a.slice(0, 2) : q === l.length - 1 ? b.slice(0, 2) : [i % w.W + 0.5 + (U.hash2(i, 3, 9) - 0.5) * 0.5, ((i / w.W) | 0) + 0.5 + (U.hash2(i, 5, 9) - 0.5) * 0.5])); }
      if (done.has(c)) continue; done.add(c); const x = c % w.W, y = (c / w.W) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if ((!dx && !dy) || X < 0 || Y < 0 || X >= w.W || Y >= w.H) continue; const j = Y * w.W + X; if (done.has(j) || (j !== e && (!A[j] || (wet && W.wet(w, j))))) continue; const d = g.get(c) + Math.hypot(dx, dy) * (1 + Math.max(0, w.elev[j] - w.elev[c]) * 0.35 + (HIGH.has(w.terrain[j]) ? 3 : 0) + (1 + nz(X * 0.16, Y * 0.16)) * 2.2); if (d < (g.has(j) ? g.get(j) : Infinity)) { g.set(j, d); came.set(j, c); open.push(d + Math.hypot(X - b[0], Y - b[1]), j); } } }
    return null;
  };
  const soft = (P) => G.simplify(P.map((p, i) => (i && i < P.length - 1 ? [(P[i - 1][0] + p[0] * 2 + P[i + 1][0]) / 4, (P[i - 1][1] + p[1] * 2 + P[i + 1][1]) / 4] : p)), 0.16);
  const without = (w, ln, f) => { const all = w.lines; w.lines = all.filter((l) => l !== ln); try { return f(); } finally { w.lines = all; } };
  const stayIn = (w, A, P) => { let out = 0; for (const q of dense(P, 0.6)) if (!A[cellOf(w, q[0], q[1])] && !W.wet(w, cellOf(w, q[0], q[1])) && ++out > 3) return false; return true; };
  const highSpot = (w, A, F, r) => { const c = []; for (let i = 0; i < A.length; i++) if (A[i] && !F[i] && !W.wet(w, i)) c.push(i); if (!c.length) return null; let best = null; const others = w.lines.filter((l) => l.kind === 'river').flatMap((l) => l.points); for (let k = 0; k < 24; k++) { const i = r.pick(c), x = i % w.W + 0.5, y = ((i / w.W) | 0) + 0.5; if (others.some((q) => Math.hypot(q[0] - x, q[1] - y) < 4)) continue; const v = w.elev[i] + r() * 25; if (!best || v > best.v) best = { v, p: [x, y] }; } return best && best.p; };
  const rewater = (w, p, o, F, r, seed) => {
    const nz = U.makeNoise(seed + 505), { A } = p; let made = 0;
    for (const { l, at } of p.bent) quietly(() => {
      const { P, inn } = at, last = P.length - 1, first = inn.indexOf(false); let pts = null;
      if (inn[0]) { const out = P.slice(first), src = without(w, l, () => highSpot(w, A, F, r)); const way = src && vale(w, A, src, P[first], nz, true); if (way) pts = way.concat(out.slice(1)); }
      else if (inn[last]) { const enter = inn.lastIndexOf(false), head = P.slice(0, enter + 1), e = P[enter]; const q = without(w, l, () => W.flowFrom(w, e[0], e[1])); if (q && q.ends !== 'edge' && stayIn(w, A, q.points)) pts = head.concat(q.points.slice(1)); else if (W.wet(w, cellOf(w, P[last][0], P[last][1]))) { const way = vale(w, A, e, P[last], nz); if (way) pts = head.concat(way.slice(1)); } }
      else { const a = first >= 0 ? inn.indexOf(true) - 1 : -1, b = inn.lastIndexOf(true) + 1; const way = a >= 0 && b <= last && vale(w, A, P[a], P[b], nz, true); if (way) pts = P.slice(0, a + 1).concat(way.slice(1), P.slice(b + 1)); }
      if (!pts || pts.length < 3) return; // the outside keeps its own points, so nothing there shifts
      const keepPts = (from, to) => l.points.filter((q) => { let bi = 0, bd = 1e9; P.forEach((v, i) => { const d = Math.hypot(v[0] - q[0], v[1] - q[1]); if (d < bd) { bd = d; bi = i; } }); return bi >= from && bi <= to; });
      const i0 = inn.indexOf(true), i1 = inn.lastIndexOf(true), n0 = i0 > 0 ? P.slice(0, i0).length : 0, tail = i1 < last ? P.length - 1 - i1 : 0; const mid = soft(pts.slice(n0 ? n0 - 1 : 0, tail ? pts.length - tail + 1 : pts.length)); l.points = (n0 ? keepPts(0, n0 - 2) : []).concat(mid, tail ? keepPts(i1 + 2, last) : []); l._new = 1; made++; });
    let want = p.goneV.length; if (!want && !p.bent.length && o.change > 0.6 && p.cells > 700) want = 1; const until = performance.now() + 2500;
    for (let t = 0; t < 40 && want > 0 && performance.now() < until; t++) quietly(() => { const s = highSpot(w, A, F, r), q = s && W.flowFrom(w, s[0], s[1]); if (!q || q.ends === 'edge' || G.polylineLength(q.points) < 7 || !stayIn(w, A, q.points)) return; const old = p.goneV[made % Math.max(1, p.goneV.length)], ln = W.newRiver(q.points, (old && old.water && old.water.type) || 'river', { width: (old && old.width) || 0.9 }); if (old && old.name) ln.name = 'River ' + MA.names.place(r); ln._new = 1; w.lines.push(ln); want--; made++; });
    return made;
  };
  const runOn = (w, p) => {
    // a river that ran into one that is gone, or into water that has moved, finds its own way on
    for (const l of w.lines) if (l.kind === 'river' && p.open.has(l.id) && (l._new || RR.untouched(l))) quietly(() => { if (Links.mouth(w, l).how !== 'open') return; const e = l.points[l.points.length - 1], q = without(w, l, () => W.flowFrom(w, e[0], e[1])); if (q) { l.points = l.points.concat(q.points.slice(1)); l._new = 1; } });
  };

  // A river that still stops in open country runs on to water, or ends in a pond inside the area. A new one that can do neither goes
  const endings = (w, p, hand, had) => {
    for (const l of w.lines.slice()) if (l.kind === 'river' && (l._new || (p.open.has(l.id) && RR.untouched(l)))) quietly(() => {
      if (Links.mouth(w, l).how !== 'open') return; const e = l.points[l.points.length - 1], q = without(w, l, () => W.flowFrom(w, e[0], e[1])); l._new = 1; if (q && q.points.length > 1) { l.points = l.points.concat(q.points.slice(1)); if (Links.mouth(w, l).how !== 'open') return; }
      for (const size of ['pond', 'pool']) if (Links.setPool(w, l, size)) { if (l.pool.cells.every(([x, y]) => p.A[y * w.W + x] && !(hand && hand[y * w.W + x]))) return; Links.setPool(w, l, ''); }
      if (!had.has(l.id)) { w.lines = w.lines.filter((x) => x !== l); w.markers = w.markers.filter((m) => m.linkOf !== l.id && m.over !== l.id); } });
  };

  // ---------------------------------------------------------------- places and roads
  const EMPTY = new Set(['ruins', 'abandoned', 'ghost_town', 'flooded', 'destroyed', 'wild_camp', 'pirate_cove', 'nomad_camp']);
  const resettle = (w, p, r) => {
    const { A } = p, want = p.S.length, out = []; if (!want) return out; const sea = distance(w.W, w.H, (i) => w.elev[i] <= 0), lake = distance(w.W, w.H, (i) => w.elev[i] > 0 && w.terrain[i] === T.lake); const no = new Set([T.lake, T.mountains, T.snow, T.volcanic, T.swamp]); const near = (i, rad, f) => { const x = i % w.W, y = (i / w.W) | 0; for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w.W && Y < w.H && f(Y * w.W + X)) return true; } return false; };
    const cells = []; for (let i = 0; i < A.length; i++) if (A[i] && w.elev[i] > 0 && !no.has(w.terrain[i])) cells.push(i); if (!cells.length) return out; const names = new Set(w.settlements.map((s) => s.name)); const gap = Math.max(4, Math.sqrt(cells.length / want) * 0.62);
    const river = w.lines.filter((l) => l.kind === 'river').map((l) => curveOf(l));
    for (const old of p.S) { const base = (MA.SETTLEMENTS[old.type] || {}).base || old.type, coastal = base === 'port' || (MA.SETTLEMENTS[old.type] || {}).coastal; let got = -1, bs = -1e9;
      for (let k = 0; k < 220; k++) { const i = r.pick(cells), x = i % w.W + 0.5, y = ((i / w.W) | 0) + 0.5; let d = 1e9; for (const s of w.settlements) d = Math.min(d, Math.hypot(s.x - x, s.y - y)); if (d < 3) continue; let v = Math.min(0, (d - gap) * 3) + r() * 2; if (Math.hypot(x - old.x, y - old.y) < 3) v -= 4; const water = Math.min(sea[i], lake[i]); if (coastal) v -= Math.max(0, water - 1.5) * 4; else if (water <= 1) v -= 1; if (base === 'mining') v += near(i, 3, (j) => HIGH.has(w.terrain[j])) ? 3 : 0; if (!coastal && river.some((P) => G.distToPolyline(x, y, P) < 1.4)) v += 1; for (const m of w.markers) if (!m.linkOf && Math.hypot(m.x - x, m.y - y) < 4) v -= 6; for (const l of w.labels) if (l.style === 'region' && Math.abs(l.x - x) < l.text.length * l.size * 0.45 && Math.abs(l.y - y) < l.size) v -= 2; if (v > bs) { bs = v; got = i; } }
      if (got < 0) continue; let type = old.type; if (coastal && Math.min(sea[got], lake[got]) > 2.5) type = 'village'; let name = ''; for (let k = 0; k < 30 && (!name || names.has(name)); k++) name = MA.names.place(r); names.add(name);
      const s = { id: U.uid('stl'), name, type, x: got % w.W + 0.5, y: ((got / w.W) | 0) + 0.5, townId: null, notes: '', hidden: !!old.hidden }; if (old.owner) s.owner = old.owner; w.settlements.push(s); out.push(s); }
    return out;
  };
  const fields = (w, p, F, list, r) => { for (const s of list) { const base = (MA.SETTLEMENTS[s.type] || {}).base || s.type; if (!['village', 'farming', 'town', 'city', 'fortified'].includes(base)) continue; const rad = base === 'farming' ? 4 : base === 'village' ? 2 : 3, cx = Math.floor(s.x), cy = Math.floor(s.y); for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) { const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= w.W || y >= w.H) continue; const i = y * w.W + x, t = w.terrain[i]; if (F[i] || w.elev[i] <= 0 || (t !== T.grass && t !== T.plains && t !== T.valley) || dx * dx + dy * dy > rad * rad * (0.6 + r() * 0.6)) continue; w.terrain[i] = T.farmland; const b = p.box; p.box = b ? [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x + 1), Math.max(b[3], y + 1)] : [x, y, x + 1, y + 1]; } } };
  const reroad = (w, p, made, r) => {
    const Forge = MA.Forge, here = new Set(w.settlements), n0 = w.lines.length, M = Forge.masses(w), massOf = (s) => M[cellOf(w, s.x, s.y)]; const lay = (a, b, style) => { const ln = Forge.lay(w, a, b, { seed: r.int(1, 999999) }, style); if (!ln || !w.lines.includes(ln)) return null;
      const wet = dense(curveOf(ln), 0.25).filter((q) => w.elev[cellOf(w, q[0], q[1])] <= 0).length * 0.25; if (wet <= 1.5) return ln; w.lines = w.lines.filter((l) => l !== ln); w.markers = w.markers.filter((m) => m.linkOf !== ln.id); return null; }; // never across the sea
    for (const { l, ends: [a, b] } of p.R) if (a && b && a !== b && here.has(a) && here.has(b)) lay(a, b, l.style); // between places that are still there
    if (!p.R.length && !w.lines.some(isRoad)) return 0;
    const S = w.settlements.filter((s) => !EMPTY.has(s.type)), up = S.map((_, i) => i), root = (i) => (up[i] === i ? i : (up[i] = root(up[i]))), at = new Map(S.map((s, i) => [s, i])); for (const l of w.lines) if (isRoad(l) && l.points.length > 1) { const P = curveOf(l), c = Links.poly.cumLen(P); let was = -1; S.forEach((s, i) => { if (Links.poly.nearestOn(P, c, s.x, s.y).d > 1.5) return; if (was >= 0) up[root(i)] = root(was); was = i; }); }
    // the new places, and those whose road led to one that is gone, are joined up by the shortest ways
    const lost = new Set(made.concat(p.R.flatMap((q) => q.ends).filter((s) => s && here.has(s)))); const reach = Math.max(90, w.W * 0.3), ways = []; for (const s of lost) { if (!at.has(s)) continue; for (const q of S) if (q !== s && massOf(q) && massOf(q) === massOf(s)) { const d = Math.hypot(q.x - s.x, q.y - s.y); if (d < reach) ways.push([d, s, q]); } } ways.sort((a, b) => a[0] - b[0]);
    for (const [, a, b] of ways) if (root(at.get(a)) !== root(at.get(b)) && quietly(() => lay(a, b))) up[root(at.get(a))] = root(at.get(b));
    return w.lines.length - n0;
  };

  // ---------------------------------------------------------------- all of it
  // Changes the world in place. Returns { box, places, roads, rivers, high, mine } or null when there was nothing to reroll
  RR.world = (w, area, o, seed, { held, hand, keep } = {}) => {
    quietly(() => W.sync(w)); const p = RR.plan(w, area, o, held, hand, keep); if (!p.n) return null; const r = U.rng(seed >>> 0), F = fixedCells(w, p, o, hand); let loose = 0; for (const f of F) if (!f) loose++;
    const before = { ids: new Set(GROUPS.flatMap((k) => w[k]).map((q) => q.id)) }; p.open = new Set(w.lines.filter((l) => l.kind === 'river' && Links.mouth(w, l).how !== 'open').map((l) => l.id));
    const goneL = new Set(p.R.map((q) => q.l).concat(p.goneV)), goneIds = new Set([...goneL].map((l) => l.id)), goneS = new Set(p.S), names = new Set(p.L); w.lines = w.lines.filter((l) => !goneL.has(l)); w.markers = w.markers.filter((m) => !m.linkOf || !goneIds.has(m.linkOf)); for (const l of w.lines) if (l.cross) for (const id of goneIds) delete l.cross[id]; w.settlements = w.settlements.filter((s) => !goneS.has(s)); w.labels = w.labels.filter((l) => !names.has(l));
    if (loose && (o.coast || o.relief || o.land || o.water || p.S.length)) reland(w, p, o, F, r, seed); quietly(() => W.sync(w));
    const rivers = o.water ? rewater(w, p, o, F, r, seed) : 0; runOn(w, p); const made = resettle(w, p, r); fields(w, p, F, made, r); quietly(() => W.sync(w)); W.touch(w);
    const roads = p.R.length || made.length ? quietly(() => reroad(w, p, made, r)) || 0 : 0; if (rivers) for (const l of w.lines) if (isRoad(l) && l.link && inside(w, l, p.A).n) quietly(() => Links.extras(w, l));
    // bridges that no longer have a river under them
    { const wet = w.lines.filter((l) => l.kind === 'river').map((l) => curveOf(l)); if (p.goneV.length || p.bent.length) w.markers = w.markers.filter((m) => !((m.type === 'bridge' || m.type === 'ford') && m.linkOf && p.A[cellOf(w, m.x, m.y)]) || wet.some((P) => G.distToPolyline(m.x, m.y, P) < 1)); }
    if (p.L.length) quietly(() => { const old = w.labels.slice(); MA.Naming.features(w, r); const more = w.labels.filter((l) => !old.includes(l) && p.A[cellOf(w, l.x, l.y)]).slice(0, p.L.length); w.labels = old.concat(more); });
    if (p.coastMoved) w.labels = w.labels.filter((l) => l.style !== 'water' || !p.A[cellOf(w, l.x, l.y)] || !RR.untouched(l) || W.wet(w, cellOf(w, l.x, l.y)));
    endings(w, p, hand, before.ids); quietly(() => W.sync(w)); quietly(() => Links.tidy(w)); for (const k of GROUPS) for (const q of w[k]) if (!before.ids.has(q.id) || q._new) { delete q._new; RR.stampOne(q); }
    const b = p.box; return { box: b, places: made.length, gone: p.S.length, roads, rivers, mine: p.mine.length, painted: p.painted, changed: !!b || !!made.length || !!roads || !!rivers };
  };

  // ---------------------------------------------------------------- picking a whole thing with a click
  const KINDS = [['mountains', [T.mountains, T.volcanic, T.snow, T.cliffs], 'relief', 'mountain range'], ['hills', [T.hills], 'relief', 'range of hills'], ['forest', [T.forest, T.ancient], 'land', 'forest'], ['desert', [T.desert, T.dunes], 'land', 'desert'], ['swamp', [T.swamp, T.marsh], 'land', 'marshland'], ['tundra', [T.tundra], 'land', 'tundra']];
  // { cells, what, name }: the range, forest, lake or island at a spot, or the country (or coast) round it
  RR.pick = (w, x, y) => {
    if (x < 0 || y < 0 || x >= w.W || y >= w.H) return null; const N = w.W * w.H, s = cellOf(w, x, y); const flood = (ok) => { const m = new Uint8Array(N), q = [s]; m[s] = 1; for (let k = 0; k < q.length; k++) { const cx = q[k] % w.W, cy = (q[k] / w.W) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= w.W || Y >= w.H) continue; const j = Y * w.W + X; if (!m[j] && ok(j)) { m[j] = 1; q.push(j); } } } return { m, n: q.length }; }; const grow = (m, d) => { const D = distance(w.W, w.H, (i) => m[i]), out = new Uint8Array(N); for (let i = 0; i < N; i++) out[i] = D[i] <= d ? 1 : 0; return out; };
    const land = w.elev[s] > 0, t = w.terrain[s]; if (land && t === T.lake) return { cells: grow(flood((j) => w.elev[j] > 0 && w.terrain[j] === T.lake).m, 5), what: ['water'], name: 'lake' };
    if (land) { const isle = flood((j) => w.elev[j] > 0); const k = KINDS.find((q) => q[1].includes(t)); if (k && t !== T.cliffs) { const set = new Set(k[1]), q = flood((j) => w.elev[j] > 0 && set.has(w.terrain[j])); if (q.n >= 6 && q.n < N * 0.4) return { cells: grow(q.m, k[2] === 'relief' ? 6 : 4), what: [k[2]], name: k[3] }; } if (isle.n < N * 0.06) return { cells: grow(isle.m, 5), what: ['coast', 'relief', 'land', 'water', 'places', 'roads'], name: 'island' }; }
    const R = Math.max(10, Math.min(w.W, w.H) * 0.09), m = new Uint8Array(N); let sea = 0, dry = 0; for (let Y = Math.max(0, Math.floor(y - R)); Y <= Math.min(w.H - 1, y + R); Y++) for (let X = Math.max(0, Math.floor(x - R)); X <= Math.min(w.W - 1, x + R); X++) if (Math.hypot(X + 0.5 - x, Y + 0.5 - y) <= R) { const i = Y * w.W + X; m[i] = 1; if (w.elev[i] > 0) dry++; else sea++; }
    if (!dry) return { cells: null, name: 'open sea' }; const coast = sea > dry * 0.08; return { cells: m, what: coast ? ['coast'] : ['land', 'relief'], name: coast ? 'stretch of coast' : 'stretch of country' };
  };
})(window.MA);
