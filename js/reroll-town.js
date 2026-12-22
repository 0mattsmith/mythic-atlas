/* D&D Map Builder - reroll part of a town: a district, the houses along one street, or any area drawn on the plan
   Builds with the same code as "Fill with buildings" (town-outline.js), inside the chosen area only.
     object.fill    'gen|<fingerprint>' on what the town generator made, as on what an outline filled in. Once something is changed by
                    hand its fingerprint no longer matches, and it is the user's
     town.keep      [[points], ...] areas marked as "keep" with the Reroll tool
   Walls, gates, squares, wells, docks, water, bridges, main streets and roads from the world map always stay. Loads after reroll.js. */
'use strict';
(function (MA) {
  const U = MA.util, G = MA.geom, TO = MA.TownOutline, RR = MA.Reroll; if (!TO || !RR) return;
  const LISTS = ['objects', 'lines', 'polys'], tag = (o) => { o.fill = 'gen|' + TO.fingerprint(o); };
  // what the generator made is marked once its people have moved in and its bridges are up
  RR.wrap(MA.TownGen, 'generate', function (base, ...a) { const t = base.apply(this, a); try { for (const k of LISTS) for (const o of t[k]) if (!TO.isSpan(o)) tag(o); t.gen = 1; } catch (e) { console.error(e); } return t; });

  const STAYS = new Set(['gate', 'town_square', 'well', 'bridge', 'ford', 'dock', 'harbour', 'jetty', 'long_pier', 'farm', 'windmill', 'fortress', 'mine', 'ancient_ruins']);
  const baseOf = (type) => (MA.SETTLEMENTS[type] || {}).base || type, variant = (type) => (MA.TownGen.VARIANTS || {})[type] || {};
  const homeTypes = (type) => new Set(Object.keys(variant(type).resMix || MA.TownGen.homeMix(baseOf(type))).concat('cottage', 'wooden_house', 'stone_house'));
  const LONE = /tree|bush|rock|boulder|flower|crates|barrels|haybale|lamppost|market_stall|grave|cart|stump|log/;
  const among = (list, x, y) => list.some((q) => G.pointInPoly(x, y, q));

  // o: { streets, homes, shops, green, all }. What would go, and what the user made that stays
  RR.townPlan = (ed, areas, o) => {
    const { town, stl } = ed, keep = town.keep || [], inn = (x, y) => among(areas, x, y) && !among(keep, x, y), homes = homeTypes(stl.type), centre = variant(stl.type).center, locked = (type, q) => !!q.lock || ed.posLocked(type, q); const mine = [], out = { homes: [], shops: [], green: [], streets: [], trims: [], mine };
    const w = ed.world, rest = {}; for (const k of Object.keys(w)) if (!['terrain', 'elev', 'water', 'towns', 'lines', 'labels', 'handLand', 'keepLand'].includes(k)) rest[k] = w[k]; const refs = JSON.stringify(rest); // a ruler's seat, a quest or an army may name a building
    const own = (type, q) => { if (locked(type, q)) return true; if (TO.isFill(q)) return false; if (!o.all) { mine.push(q); return true; } return !!(q.interior || q.lore || q.secrets || q.notes); };
    for (const q of town.objects) { if (!inn(q.x, q.y)) continue;
      if (q.kind === 'building') { if (STAYS.has(q.type) || q.type === centre) continue; const list = homes.has(q.type) ? (o.homes ? out.homes : null) : o.shops ? out.shops : null; if (list && !own('obj', q) && !refs.includes(q.id)) list.push(q); }
      else if (q.kind === 'decor' && o.green && LONE.test(q.type) && !own('obj', q)) out.green.push(q); }
    if (o.streets) for (const l of town.lines) { if (!TO.isStreet(l) || l.kind === 'road_main' || l.fromWorld || l.linkOf || l.closed) continue; const at = l.points.map((q) => inn(q[0], q[1])); if (!at.some(Boolean)) continue; if (own('line', l)) continue; const a = at[0], b = at[at.length - 1]; if (at.every(Boolean)) out.streets.push(l); else if (a !== b) out.trims.push({ l, head: a }); }
    return out;
  };

  // cuts a street off where it enters the area: the part outside stays as it is
  const trim = (l, head, inn) => { const P = head ? l.points.slice().reverse() : l.points.slice(), i = P.findIndex((q) => inn(q[0], q[1])); if (i < 1) return; let a = P[i - 1], b = P[i]; for (let k = 0; k < 12; k++) { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (inn(m[0], m[1])) b = m; else a = m; } const out = P.slice(0, i).concat([[Math.round(b[0] * 10) / 10, Math.round(b[1] * 10) / 10]]); l.points = head ? out.reverse() : out; };

  // Changes the open town in place. Returns what was done, or null when there was nothing to reroll
  RR.town = (ed, areas, o, seed) => {
    const { town, stl } = ed, p = RR.townPlan(ed, areas, o), keep = town.keep || [], inn = (x, y) => among(areas, x, y) && !among(keep, x, y); const goneO = new Set(p.homes.concat(p.shops, p.green)), goneL = new Set(p.streets); const had = new Set(LISTS.flatMap((k) => town[k])), before = town.objects.filter((q) => q.kind === 'building' && !goneO.has(q) && inn(q.x, q.y)).length;
    town.objects = town.objects.filter((q) => !goneO.has(q)); town.lines = town.lines.filter((l) => !goneL.has(l)); const cut = p.trims.map((t) => t.l); for (const t of p.trims) trim(t.l, t.head, inn);
    if (goneL.size || cut.length) { const S = town.lines.filter(TO.isStreet).map((l) => [TO.curve(l), (l.width || 10) / 2 + 4]); town.objects = town.objects.filter((q) => !(TO.isSpan(q) && q.auto && !q.lock && inn(q.x, q.y) && !S.some(([P, d]) => G.distToPolyline(q.x, q.y, P) < d))); } // a bridge whose street is gone
    TO.moveOut(town, new Set([...goneO].map((q) => q.id)));
    const sizes = areas.map(TO.area), total = sizes.reduce((a, v) => a + v, 0) || 1, res = { homes: 0, others: 0, streets: 0, gone: p.homes.length + p.shops.length, mine: p.mine.length }; const pool = p.shops.map((q) => q.type); let left = Math.round(p.homes.length * 1.12);
    areas.forEach((pts, i) => { const last = i === areas.length - 1, share = sizes[i] / total, homes = last ? left : Math.min(left, Math.round(p.homes.length * 1.12 * share)); const mine = p.shops.filter((q) => G.pointInPoly(q.x, q.y, pts)).map((q) => q.type), specials = last ? pool.slice() : mine; for (const t of specials) { const k = pool.indexOf(t); if (k >= 0) pool.splice(k, 1); }
      const crowd = (p.homes.length + p.shops.length + before) * 1e4 / total; const plan = { density: crowd > 9 ? 'packed' : crowd > 3.2 ? 'normal' : 'sparse', side: !!o.streets, market: false, tavern: false, temple: false, walls: false, farms: false, trees: !!o.green, districts: false };
      const q = TO.part(town, stl, pts, plan, seed + i * 7919, { avoid: keep.map((k) => ({ kind: 'keep', points: k })), specials, homes }); left -= q.homes; res.homes += q.homes; res.others += q.others; res.streets += q.streets; });
    for (const k of LISTS) for (const q of town[k]) if ((!had.has(q) && !TO.isSpan(q)) || cut.includes(q)) tag(q); res.changed = goneO.size > 0 || goneL.size > 0 || town.objects.some((q) => !had.has(q)); return res;
  };

  // ---------------------------------------------------------------- picking
  // both sides of a street, deep enough for the houses along it
  RR.alongStreet = (l) => { const P = G.simplify(TO.curve(l).map((q) => q.slice(0, 2)), 1.5), d = (l.width || 10) / 2 + 52, L = [], R = []; P.forEach((q, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / n, uy = (b[1] - a[1]) / n, e = i === 0 ? -12 : i === P.length - 1 ? 12 : 0; L.push([q[0] + ux * e - uy * d, q[1] + uy * e + ux * d]); R.push([q[0] + ux * e + uy * d, q[1] + uy * e - ux * d]); }); return L.concat(R.reverse()); };
  RR.pickTown = (ed, x, y) => {
    const { town } = ed, D = town.polys.filter((q) => q.kind === 'district' && q.points.length > 2), tol = 8 / ed.view.cam.z; const l = town.lines.filter(TO.isStreet).map((q) => [G.distToPolyline(x, y, TO.curve(q)) - (q.width || 10) / 2, q]).sort((a, b) => a[0] - b[0])[0];
    if (l && l[0] < tol) return { points: RR.alongStreet(l[1]), what: ['homes', 'shops', 'green'], name: l[1].name || 'this street' }; const d = D.filter((q) => G.pointInPoly(x, y, q.points)).sort((a, b) => TO.area(a.points) - TO.area(b.points))[0]; return d ? { points: d.points.map((q) => q.slice()), what: ['streets', 'homes', 'shops', 'green'], name: d.name || 'this district' } : null;
  };
  // the built-up part of a town: its outlines, or a line round its buildings
  RR.wholeTown = (town) => { const o = TO.all(town).filter((p) => p.points.length > 2); if (o.length) return o.map((p) => p.points.map((q) => q.slice())); const B = town.objects.filter((q) => q.kind === 'building' && !['farm', 'windmill'].includes(q.type)); if (B.length < 3) return []; const H = TO.hull(B.flatMap((q) => G.rectCorners(q))), [cx, cy] = TO.middle(H); return [H.map(([x, y]) => { const d = Math.hypot(x - cx, y - cy) || 1; return [U.clamp(x + (x - cx) / d * 14, 6, town.W - 6), U.clamp(y + (y - cy) / d * 14, 6, town.H - 6)]; })]; };
})(window.MA);
