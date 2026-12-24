/* D&D Map Builder - farms with a kind of their own: grain, orchards, cattle, pigs, bees, hippogriffs... (the kinds are in farms-list.js).
   Decides what a farm is, what it gives in a year and how fast its herd grows, and draws its fields on the town plan.
   The animals themselves are the herds of fauna.js, which asks this file how many there is room for.

   Saved: building.farm = the kind of a farm on a town plan; settlement.farming = what a whole community farms, settlement.farmsToo = 1 if the user kept other kinds that were mixed in, settlement.farmRoom = extra farms on top of the usual limit (nothing sets it yet: it is for buying land later);
     building.own / herd.own = 1 on a farm the user added or changed, which then never follows its community;
     herd.t (kind of farm it was made for), herd.m (breeding males, only if the user set them), herd.cap (room, only if the user set it);
     building.keeps = [groups of animals this farm may keep], world.fauna.farmRules { kind of farm: the same for every such farm }, only if the user changed them.
   A farm of an older world has none of these. Its kind is then read from its animals, and it is still drawn the way it was.
   A herd grows a little every day until the farm is full. Too few breeding males slow it down, and none stop it.
   Cost and upkeep are worked out by FM.books() for the day when the app has money. */
'use strict';
(function (MA) {
  const U = MA.util, h = MA.dom.h, F = MA.FARMS, T = F.types, L = MA.FAUNA, FA = MA.Fauna, FU = MA.FaunaUI, UI = MA.ui, FM = MA.Farms = {};
  const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, base, ...a); }; };
  const app = () => MA.app, world = () => MA.app && MA.app.world, icon = (n) => MA.icon.svg(n), cap = (t) => t.charAt(0).toUpperCase() + t.slice(1), num = (n) => n.toLocaleString('en-GB');
  const raw = (w, s) => (w && w.fauna && w.fauna.on && w.fauna.herds && w.fauna.herds[s.id]) || [], pets = (g) => g === 'dogs' || g === 'cats', groupOf = (w, e) => (FA.kind(w, e.kind) || {}).group;
  const planOf = (w, s) => (s.townId && w.towns[s.townId]) || null, farmsOf = (t) => t.objects.filter((b) => b.kind === 'building' && b.type === 'farm');
  const byLand = (r, o) => { let sum = 0; for (const k in o) sum += o[k]; if (!(sum > 0)) return ''; let v = r() * sum; for (const k in o) if ((v -= o[k]) <= 0) return k; return Object.keys(o).pop(); };
  const fit = (t, land) => { let v = 0; for (const k in land) v += land[k] * (t.land[k] || 0); return v; };

  // ---------------------------------------------------------------- which kind
  FM.barred = (w, key) => { const t = T[key]; if (!t) return 'unknown'; if (t.dnd && w && w.fauna && w.fauna.noDnd) return 'Fantasy creatures are switched off in this world'; return ''; };
  // a farm nobody has decided about yet. Called by fauna.js when it stocks one
  FM.pick = (w, s, f, land, r) => {
    if (s.farming && T[s.farming] && !FM.barred(w, s.farming) ) return s.farming; if (s.type === 'nomad_camp') return 'mixed';
    const some = (ok) => { const o = {}; for (const k in T) if (ok(T[k]) && !FM.barred(w, k)) { const v = fit(T[k], land); if (v > 0) o[k] = v; } return o; };
    const alive = (t) => !t.group || FA.keys(w).some((k) => { const q = FA.kind(w, k); return q.group === t.group && (!t.only || t.only.includes(k)) && FA.odds(w, k) > 0; });
    const known = Object.keys(T).filter((k) => T[k].folk && T[k].folk.includes(s.type) && !FM.barred(w, k) && alive(T[k])); if (known.length && r() < 0.5) return known[Math.floor(r() * known.length)];
    const v = r(); if (v < 0.04) { const k = byLand(r, some((t) => t.cat === 'fantasy' && alive(t))); if (k) return k; } if (v < 0.36) { const k = byLand(r, some((t) => t.cat === 'crops')); if (k) return k; } if (v < 0.5) return 'mixed'; if (v < 0.62) { const k = byLand(r, some((t) => (t.cat === 'small' || t.cat === 'poultry') && alive(t))); if (k) return k; }
    const o = {}; for (const t in land) { const g = L.farms[t] || {}; for (const k in g) o[k] = (o[k] || 0) + g[k] * land[t]; } const g = byLand(r, o); return Object.keys(T).find((k) => T[k].group === g && T[k].cat !== 'fantasy') || 'mixed';
  };
  // which animals may live on a farm: its own, the ones that help or live alongside, and nothing else
  const BESIDE = { crops: ['chickens', 'horses', 'donkeys', 'dogs', 'cats'], stock: ['chickens', 'dogs', 'cats'] }, usual = (key) => { const t = T[key]; return t.look === 'mixed' ? Object.keys(L.groups).filter((g) => L.groups[g].farm && !/hippogriffs|drakes|silkers/.test(g)) : (t.group ? [t.group] : []).concat(BESIDE[t.cat] || ['dogs', 'cats']); };
  FM.keeps = (w, key, b) => (b && b.keeps) || ((w && w.fauna && w.fauna.farmRules) || {})[key] || usual(key);
  const may = (w, key, b, kind) => { const t = T[key], q = FA.kind(w, kind); return !!q && FM.keeps(w, key, b).includes(q.group) && !(t.group === q.group && t.only && !q.mine && !t.only.includes(kind)); };
  FM.allows = (w, b, kind) => !T[b.farm] || may(w, b.farm, b, kind);
  FM.takes = (w, b, e, has) => { const key = T[b.farm] ? b.farm : has; return !T[key] || (T[e.t] ? e.t === key : may(w, key, b, e.kind)); }; // for a herd that looks for a farm
  // where new animals of a settlement go: a farm that keeps them, the households, or a new farm of their own
  FM.homeFor = (w, s, kind) => { const g = (FA.kind(w, kind) || {}).group; for (const q of FM.list(w, s)) if (q.sure && q.herds.length && may(w, q.t, q.b, kind) && (T[q.t].group === g || pets(g) || q.t === 'mixed')) return { f: q.herds[0].f, b: q.b && q.b.id, t: q.t }; if (pets(g) || g === 'chickens') return { f: 'h' }; const t = Object.keys(T).find((k) => T[k].group === g && (!T[k].only || T[k].only.includes(kind))); return { own: 1, f: Math.max(-1, ...raw(w, s).map((e) => (e.f >= 0 ? e.f : -1))) + 1, t: t || 'mixed' }; };
  // herds that live on a farm which does not keep such animals. They only move when the user says so
  FM.strays = (w, s, b) => FM.list(w, s).filter((q) => q.sure && (!b || q.b === b)).flatMap((q) => q.herds.filter((e) => !may(w, q.t, q.b, e.kind)));
  FM.remove = (w, s, herds) => { const H = w.fauna.herds; if (herds.length) H[s.id] = H[s.id].filter((e) => !herds.includes(e)); };
  FM.rehome = (w, s, herds) => { for (const e of herds) { delete e.b; delete e.t; e.f = 'h'; } };
  // the animals of a new farm: put(group, size, only these breeds)
  FM.stock = (key, add, r) => { const t = T[key], ok = FM.keeps(world(), key), put = (g, ...a) => { if (g === t.group || ok.includes(g)) add(g, ...a); }; if (t.group) put(t.group, 1, t.only); else if (t.team && r() < 0.6) put('horses', 0.5, ['horse-draught', 'horse-pony']); if (t.group !== 'chickens' && r() < (t.group ? 0.35 : 0.8)) put('chickens', 0.5); if (r() < 0.6) put('dogs', 1); if (r() < 0.45) put('cats', 1); };
  const guess = (w, herds) => { const g = [...new Set(herds.map((e) => groupOf(w, e)).filter((x) => x && !pets(x) && x !== 'chickens'))]; if (g.length > 1) return 'mixed'; if (!g.length) return herds.some((e) => groupOf(w, e) === 'chickens') ? 'chickens' : 'grain'; const only = herds.find((e) => groupOf(w, e) === g[0]).kind; return Object.keys(T).find((k) => T[k].group === g[0] && T[k].only && T[k].dnd && T[k].only.includes(only)) || Object.keys(T).find((k) => T[k].group === g[0]) || 'mixed'; };
  FM.typeOf = (w, s, b) => { if (T[b.farm]) return b.farm; const herds = raw(w, s).filter((e) => e.b === b.id), e = herds.find((x) => T[x.t]); return e ? e.t : guess(w, herds); };
  FM.iconOf = (b) => { if (T[b.farm]) return T[b.farm].icon; return 'wheat'; };
  // every farm of a settlement: [{ t: its kind, f, b?, herds, sure: somebody or something chose the kind }]
  FM.list = (w, s) => {
    const out = [], by = {}; for (const e of raw(w, s)) if (e.f >= 0) (by[e.b || e.f] = by[e.b || e.f] || []).push(e); const p = planOf(w, s), farms = p ? farmsOf(p).filter((b) => b.style !== 'ruined') : [];
    for (const b of farms) { const herds = by[b.id] || []; delete by[b.id]; out.push({ t: FM.typeOf(w, s, b), b, herds, own: b.own, sure: !!(T[b.farm] || herds.some((e) => T[e.t])) }); } for (const k in by) { const e = by[k].find((x) => T[x.t]); out.push({ t: e ? e.t : guess(w, by[k]), f: by[k][0].f, herds: by[k], own: by[k].some((x) => x.own) ? 1 : 0, sure: !!e }); } return out;
  };

  // ---------------------------------------------------------------- text of the app on a farm building, and changing the kind
  const old = MA.Lore.texts('farm'), ours = new Set(old.descriptions.concat(...Object.values(T).map((t) => t.texts))), sells = (t) => (t.crops || []).concat(t.group ? F.gives[t.group] || [] : []).map((g) => g[0]).join(', '), OURS = new Set([old.services].concat(Object.values(T).map(sells)));
  const dress = (b) => { const t = T[b.farm]; if (!b.description || ours.has(b.description)) b.description = t.texts[U.hashStr(b.id) % t.texts.length]; if (!b.services || OURS.has(b.services)) b.services = sells(t); };
  // give a farm another kind: its old herds go, new ones come. Dogs and cats stay
  FM.set = (w, s, key, b, f, own) => {
    if (!T[key]) return; if (b) { b.farm = key; if (own) b.own = 1; delete b.keeps; dress(b); } if (!FA.on(w)) return; const list = FA.herds(w, s), H = w.fauna.herds, here = (e) => (b ? e.b === b.id : e.f === f), was = list.filter(here), at = was.length ? was[0].f : f != null ? f : Math.max(-1, ...list.map((e) => (e.f >= 0 ? e.f : -1))) + 1, stay = was.filter((e) => pets(groupOf(w, e)) && FM.keeps(w, key).includes(groupOf(w, e)));
    let add = []; for (let i = 0; i < 30 && !add.length; i++) { add = FA.stock(w, s, at, key).filter((e) => !(stay.length && pets(groupOf(w, e)))); if (b || stay.length) break; } /* without a plan a farm is only known by its animals */ if (own) for (const e of add.concat(stay)) e.own = 1; for (const e of stay) e.t = key; if (b) for (const e of add) e.b = b.id; H[s.id] = list.filter((e) => !here(e) || stay.includes(e)).concat(add);
  };
  const farmIcon = (n) => Object.values(T).some((t) => t.icon === n);
  // what a whole community farms: all of its farms change to it, and animals that do not belong on them go
  FM.focus = (w, s, key) => { const had = T[s.farming]; if (T[key]) s.farming = key; else delete s.farming; if (s.type === 'farming' && (!s.icon || farmIcon(s.icon))) { if (T[key]) s.icon = T[key].icon; else delete s.icon; } if (T[key] && (!s.notes || (had && s.notes === had.about))) s.notes = T[key].about; else if (!T[key] && had && s.notes === had.about) s.notes = ''; if (!T[key]) return; if (FA.on(w)) FA.herds(w, s); delete s.farmsToo; for (const q of FM.list(w, s)) if (!q.own && (q.t !== key || !q.sure)) FM.set(w, s, key, q.b, q.f); if (FA.on(w)) { const mine = new Set(FM.list(w, s).filter((q) => q.own).flatMap((q) => q.herds)); FM.remove(w, s, FM.strays(w, s).filter((e) => !mine.has(e))); } };
  // farms of another kind in a community of one kind that nobody asked for (v1.14.0 mixed them in)
  FM.others = (w, s) => (T[s.farming] && !s.farmsToo ? FM.list(w, s).filter((q) => q.sure && !q.own && q.t !== s.farming) : []);

  // ---------------------------------------------------------------- more farms, up to what the settlement has room for
  FM.limit = (w, s) => { const d = MA.SETTLEMENTS[s.type] || { r: 1, size: [760, 560] }, p = planOf(w, s), k = p && d.size ? U.clamp(Math.sqrt(p.W * p.H / (d.size[0] * d.size[1])), 0.6, 2) : 1; return Math.max(2, Math.round(((FA.FARMS[s.type] || Math.max(1, Math.round(2.4 * d.r))) + (s.type === 'farming' ? 4 : 2)) * k)) + (s.farmRoom || 0); };
  // free ground for a farm on a plan, as close to the middle as it fits
  const ground = (t, b) => {
    const G = MA.geom, solid = t.objects.filter((o) => o.kind === 'building'), wet = t.polys.filter((q) => q.kind === 'water' || q.kind === 'plaza'), trees = t.objects.filter((o) => o.kind === 'decor'), turns = [...new Set([0, ...farmsOf(t).map((o) => o.rot || 0)])].slice(0, 5); let best = null, bv = Infinity;
    const inside = (o, x, y, m) => { const [a, c] = G.toLocal(x, y, { x: o.x, y: o.y, rot: o.rot || 0 }); return Math.abs(a) < o.w / 2 + m && Math.abs(c) < o.h / 2 + m; }, pts = (o, m, n) => { const out = [], c = Math.cos(o.rot || 0), q = Math.sin(o.rot || 0); for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { const x = (i / n - 0.5) * (o.w + m), y = (j / n - 0.5) * (o.h + m); out.push([o.x + x * c - y * q, o.y + x * q + y * c]); } return out; };
    for (let y = 40; y < t.H - 30; y += 18) for (let x = 50; x < t.W - 40; x += 18) for (const rot of turns) { let v = Math.hypot(x - t.W / 2, y - t.H / 2); if (v >= bv) continue; const o = { x, y, w: b.w, h: b.h, rot }; if (solid.some((q) => Math.hypot(q.x - x, q.y - y) < (Math.min(q.w, q.h) + b.h) / 2)) continue;
      const P = pts(o, 10, 8); if (!P.every(([a, c]) => a > 5 && c > 5 && a < t.W - 5 && c < t.H - 5 && !solid.some((q) => inside(q, a, c, 3)) && !wet.some((q) => G.pointInPoly(a, c, q.points)) && !t.lines.some((l) => l.points.length > 1 && G.distToPolyline(a, c, l.points, l.closed) < (l.width || 6) / 2 + 2))) continue; if (solid.some((q) => pts(q, 0, 2).some(([a, c]) => inside(o, a, c, 4)))) continue;
      v += 25 * trees.filter((q) => inside(o, q.x, q.y, 2)).length; if (v < bv) { bv = v; best = o; } } return best;
  };
  const touched = new Set(); // farms that came or went from the panel, so that undo on the world map can put them back
  // returns what identifies the new farm in FM.list, or '' when its plan has no room
  FM.add = (w, s, key) => { const t = planOf(w, s); if (!t) { const f = Math.max(-1, ...FA.herds(w, s).map((e) => (e.f >= 0 ? e.f : -1))) + 1; FM.set(w, s, key, null, f, 1); return String(f); } const b = MA.Town.newBuilding('farm', 0, 0), g = ground(t, b); if (!g) return ''; Object.assign(b, { x: g.x, y: g.y, rot: g.rot }); MA.Lore.fill(b); if (FA.on(w)) FA.herds(w, s); t.objects.push(b); touched.add(b.id); FM.set(w, s, key, b, null, 1); return b.id; };
  // farms the user added before the place had a plan get their ground when it opens
  FM.settle = (w, s) => { const t = planOf(w, s); if (t) for (const q of FM.list(w, s)) if (q.own && !q.b) { const b = MA.Town.newBuilding('farm', 0, 0), g = ground(t, b); if (!g) return; Object.assign(b, { x: g.x, y: g.y, rot: g.rot, farm: q.t, own: 1 }); MA.Lore.fill(b); dress(b); t.objects.push(b); for (const e of q.herds) e.b = b.id; } };
  FM.drop = (w, s, q) => { if (FA.on(w)) FM.remove(w, s, q.herds); const t = planOf(w, s); if (t && q.b) { t.objects = t.objects.filter((o) => o !== q.b); touched.add(q.b.id); } };
  // a new plan: its farms take over the kinds that the settlement already had
  wrap(FA, 'herds', function (base, w, s) { const list = base.call(this, w, s), p = list.length && planOf(w, s); if (p) for (const b of farmsOf(p)) if (!b.farm) { const e = list.find((x) => x.b === b.id && T[x.t]); if (e) { b.farm = e.t; if (e.own) b.own = 1; dress(b); } } return list; });

  // ---------------------------------------------------------------- growing
  const auto = (e, q) => { const S = F.sires[q.group]; return S ? Math.max(1, Math.ceil(e.n / (S.per + 1))) : 0; };
  FM.sires = (w, e) => { const q = FA.kind(w, e.kind); return q ? (e.m == null ? auto(e, q) : Math.min(e.m, e.n)) : 0; };
  // 0 to 1: how many of the females have a male to go to. Bees, fish and spiders see to it themselves
  FM.cover = (w, e) => { const q = FA.kind(w, e.kind), S = q && F.sires[q.group]; if (!S || e.m == null || e.n < 2) return 1; const m = FM.sires(w, e); return U.clamp(m * S.per / Math.max(1, e.n - m), 0, 1); };
  FM.room = (w, e) => { if (e.cap > 0) return Math.max(e.cap, 1); const q = FA.kind(w, e.kind); return !q || !(e.f >= 0) || pets(q.group) ? e.full : Math.max(e.full, Math.round((q.herd || [4, 16])[1] * 1.2)); };
  // how long until the farm is full, in days: 0 = it is full, Infinity = never
  FM.fullIn = (w, e) => { const q = FA.kind(w, e.kind), c = FM.cover(w, e), room = FM.room(w, e); if (e.n >= room) return 0; if (!c || e.n < 1) return Infinity; const g = (q.grow || 0.005) * 0.85 * c; return Math.max(0, e.full - e.n) / Math.max(0.01, e.full * g) + Math.log(room / Math.min(room, Math.max(e.n, e.full))) / Math.log(1 + g / 2); };

  // ---------------------------------------------------------------- what it gives in a year
  FM.acres = (key, b) => (T[key].crops ? Math.max(1, Math.round((b ? b.w * b.h / 546 : 20) * (key === 'mixed' ? 0.6 : 1))) : 0);
  // [{ name, unit, n, worth }], added up over farms = [{ t, b, herds }]
  FM.yields = (w, farms) => {
    const out = {}, add = (g, k) => { const o = out[g[0]] = out[g[0]] || { name: g[0], unit: g[1], n: 0, worth: 0 }; o.n += g[2] * k; o.worth += g[2] * k * g[3]; };
    for (const q of farms) { const t = T[q.t]; for (const g of t.crops || []) add(g, FM.acres(q.t, q.b)); if (t.group && !FA.on(w)) { const k = Object.values(L.kinds).find((x) => x.group === t.group && x.herd); for (const g of F.gives[t.group] || []) add(g, (k.herd[0] + k.herd[1]) / 2); } for (const e of q.herds) for (const g of F.gives[groupOf(w, e)] || []) add(g, e.n); }
    return Object.values(out).map((o) => { o.n = o.n < 10 ? Math.round(o.n * 10) / 10 : +o.n.toPrecision(2); return o; }).filter((o) => o.n > 0);
  };
  // in gold, for later: { income a year, keep a month (breeding males), stock (what they cost to buy) }
  FM.books = (w, farms) => { let keep = 0, stock = 0; for (const q of farms) for (const e of q.herds) { const S = F.sires[groupOf(w, e)], m = FM.sires(w, e); if (S) { keep += m * S.keep; stock += m * S.cost; } } return { income: Math.round(FM.yields(w, farms).reduce((a, o) => a + o.worth, 0)), keep: Math.round(keep * 100) / 100, stock: Math.round(stock * 100) / 100 }; };
  if (MA.Links) wrap(MA.Links, 'landOf', function (base, w, s) { const out = base.call(this, w, s), more = {}; for (const q of FM.list(w, s)) if (q.sure) for (const k in T[q.t].goods) more[k] = (more[k] || 0) + T[q.t].goods[k] * (k === 'food' ? 1 - (FA.on(w) ? FA.lost(w, s) : 0) : 1); for (const k in more) if (k in out) out[k] = Math.min(100, Math.round(out[k] + Math.min(25, more[k]))); return out; });

  // ---------------------------------------------------------------- the plan of a town
  const PEN = [0.22, 0.36], GRAZED = { pasture: 1, mud: 1, mixed: 1 }, hasPen = (t) => GRAZED[t.look] && t.look !== 'mixed' && F.sires[t.group] && !/chickens|rabbits/.test(t.group);
  FM.yard = (b, e, q) => { const t = T[b.farm]; return !!t && ((t.look === 'mixed' && !q.guard && !q.bird && q.group !== 'cats') || ((GRAZED[t.look] || t.look === 'pond') && t.group === q.group)); };
  const place = (b, x, y) => { const c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0); return [b.x + x * c - y * s, b.y + x * s + y * c]; };
  FM.inYard = (b, r) => { const t = T[b.farm], pen = hasPen(t); let x = 0, y = 0; for (let i = 0; i < 6; i++) { x = (r() - 0.5) * (b.w - 14); y = (r() - 0.5) * (b.h - 12) + 2; if (t.look === 'mixed') x = b.w * (0.17 + r() * 0.28); if (!pen || x < b.w * (0.5 - PEN[0]) - 5 || y > b.h * (PEN[1] - 0.5) + 7) break; } return place(b, x, y); };
  FM.penned = (w, b, e) => { const t = T[b.farm]; if (!hasPen(t)) return []; return Array.from({ length: Math.min(2, FM.sires(w, e)) }, (_, i) => place(b, b.w * (0.5 - PEN[0] * (0.65 - i * 0.35)), b.h * (PEN[1] * (0.62 + i * 0.18) - 0.5))); };
  FM.draw = (ctx, b, w, h, line, seed) => {
    const t = T[b.farm]; if (!t) return false; const c = t.cols, r = U.rng(seed + 7), dot = (x, y, s, col, col2) => { ctx.fillStyle = 'rgba(40,30,10,.22)'; ctx.beginPath(); ctx.arc(x + s * 0.2, y + s * 0.25, s, 0, 7); ctx.fill(); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, s, 0, 7); ctx.fill(); if (col2) { ctx.fillStyle = col2; for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(x + (r() - 0.5) * s * 1.2, y + (r() - 0.5) * s * 1.2, s * 0.17, 0, 7); ctx.fill(); } } };
    const grid = (stepX, stepY, f) => { const nx = Math.max(1, Math.round(w / stepX)), ny = Math.max(1, Math.round(h / stepY)); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) f(-w / 2 + (i + 0.5) * w / nx, -h / 2 + (j + 0.5) * h / ny, i, j); };
    const rows = (x, wd, col, i) => { ctx.fillStyle = col; ctx.fillRect(x, -h / 2, wd, h); ctx.strokeStyle = 'rgba(70,50,20,0.3)'; ctx.lineWidth = Math.max(line * 0.6, 0.7); ctx.beginPath(); if ((i + seed) % 2) for (let y = -h / 2 + 2; y < h / 2; y += 3) { ctx.moveTo(x, y); ctx.lineTo(x + wd, y); } else for (let q = x + 2; q < x + wd; q += 3) { ctx.moveTo(q, -h / 2); ctx.lineTo(q, h / 2); } ctx.stroke(); };
    const meadow = (x, wd, a, z) => { ctx.fillStyle = a; ctx.fillRect(x, -h / 2, wd, h); ctx.fillStyle = z; for (let i = 0; i < wd * h / 420; i++) { ctx.beginPath(); ctx.ellipse(x + 5 + r() * (wd - 10), -h / 2 + 4 + r() * (h - 8), 3 + r() * 4, 2 + r() * 2, 0, 0, 7); ctx.fill(); } };
    ctx.save(); ctx.beginPath(); ctx.rect(-w / 2, -h / 2, w, h); ctx.clip();
    if (t.look === 'rows') for (let i = 0; i < 3; i++) rows(-w / 2 + i * w / 3, w / 3, c[(i + seed) % 3], i);
    else if (t.look === 'mixed') { rows(-w / 2, w / 3, c[0], 0); rows(-w / 6, w / 3, c[2], 1); meadow(w / 6, w / 3, c[1], '#b6c672'); }
    else { meadow(-w / 2, w, c[0], c[1]);
      if (t.look === 'trees') grid(15, 15, (x, y) => dot(x + (r() - 0.5) * 2, y + (r() - 0.5) * 2, 5, c[1], c[2])); else if (t.look === 'vines') grid(6, 9, (x, y, i) => { if (!i) { ctx.strokeStyle = '#6b4a2c'; ctx.lineWidth = Math.max(line, 0.8); ctx.beginPath(); ctx.moveTo(-w / 2 + 3, y); ctx.lineTo(w / 2 - 3, y); ctx.stroke(); } dot(x, y, 2.4, c[1]); dot(x + 0.8, y + 0.9, 0.9, c[2]); });
      else if (t.look === 'pond') { for (const [x, y, a, d] of [[-0.22, 0.02, 0.23, 0.36], [0.24, -0.12, 0.2, 0.26]]) { ctx.beginPath(); ctx.ellipse(x * w, y * h, a * w, d * h, 0.1, 0, 7); ctx.fillStyle = c[1]; ctx.fill(); ctx.strokeStyle = '#5b7a52'; ctx.lineWidth = 1.6; ctx.stroke(); ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = Math.max(line * 0.7, 0.6); ctx.beginPath(); ctx.ellipse(x * w, y * h, a * w * 0.6, d * h * 0.55, 0.1, 0.4, 2.2); ctx.stroke(); } }
      else if (t.look === 'hives') { for (let i = 0; i < 40; i++) { ctx.fillStyle = ['#efe6f0', '#d9a0c0', '#f1d95c'][i % 3]; ctx.beginPath(); ctx.arc((r() - 0.5) * (w - 6), (r() - 0.5) * (h - 6), 1, 0, 7); ctx.fill(); } grid(20, 22, (x, y) => { dot(x, y, 4.2, c[1]); ctx.strokeStyle = '#8a5f1c'; ctx.lineWidth = Math.max(line * 0.6, 0.5); for (const q of [2.9, 1.5]) { ctx.beginPath(); ctx.arc(x, y, q, 0, 7); ctx.stroke(); } }); }
      else if (t.look === 'caps') grid(13, 13, (x, y, i, j) => { if (r() < 0.85) dot(x + (r() - 0.5) * 6, y + (r() - 0.5) * 6, 2.6 + r() * 3.4, c[1 + (i + j) % 2], '#efe4d2'); });
      else if (t.look === 'webs') grid(26, 26, (x, y) => { ctx.strokeStyle = '#5a4630'; ctx.lineWidth = Math.max(line, 1); ctx.strokeRect(x - 10, y - 10, 20, 20); ctx.strokeStyle = c[1]; ctx.lineWidth = Math.max(line * 0.7, 0.6); ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * 10, y + Math.sin(a) * 10); } for (const q of [3, 6, 9]) for (let i = 0; i <= 8; i++) { const a = i * Math.PI / 4; ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * q, y + Math.sin(a) * q); } ctx.stroke(); });
    } ctx.restore();
    ctx.strokeStyle = '#6f5034'; ctx.lineWidth = Math.max(line, 1.5); ctx.strokeRect(-w / 2, -h / 2, w, h); if (t.look === 'mixed') { ctx.beginPath(); ctx.moveTo(w / 6, -h / 2); ctx.lineTo(w / 6, h / 2); ctx.stroke(); }
    if (hasPen(t)) { const pw = w * PEN[0], ph = h * PEN[1]; ctx.fillStyle = 'rgba(122,92,54,.4)'; ctx.fillRect(w / 2 - pw, -h / 2, pw, ph); ctx.lineWidth = Math.max(line, 2.2); ctx.strokeRect(w / 2 - pw, -h / 2, pw, ph); } // the bull has a pen of his own
    if (GRAZED[t.look] || t.look === 'pond') { ctx.fillStyle = '#4e3622'; for (let x = -w / 2; x <= w / 2 + 0.1; x += w / 10) for (const y of [-h / 2, h / 2]) ctx.fillRect(x - 1, y - 1, 2, 2); } return true;
  };
  FM.look3d = (b) => { const t = T[b && b.farm]; if (!t) return null; return t.look === 'rows' ? { rows: t.cols.map((c) => [c, c]) } : { meadow: t.cols[0] }; };

  // ---------------------------------------------------------------- panels
  const { select } = MA.EventsUI.parts, number = (label, value, min, max, on) => { const i = h('input', { type: 'number', min, max, step: 1, value, 'aria-label': label }); i.addEventListener('change', () => { const v = parseInt(i.value, 10); if (!isNaN(v)) on(U.clamp(v, min, max)); }); return i; }, edit = FU.edit, row = (a, b) => h('div', {}, h('span', {}, a), h('b', {}, b)), title = (t) => h('div', { class: 'form-h' }, t);
  const options = (w, now) => Object.entries(F.cats).map(([c, name]) => ({ group: name, items: Object.keys(T).filter((k) => T[k].cat === c && (k === now || !FM.barred(w, k))).map((k) => [k, T[k].name]) })).filter((g) => g.items.length);
  const amount = (o) => `${num(o.n)}${o.unit ? ' ' + o.unit : ''}`, when = (d) => (d < 60 ? Math.max(1, Math.round(d)) + ' days' : d < 700 ? Math.round(d / 30) + ' months' : Math.round(d / 365) + ' years');
  const facts = (w, farms) => { const box = h('div', { class: 'fa-facts' }); for (const o of FM.yields(w, farms)) box.appendChild(row(o.name, amount(o))); return box; };
  // "25 brown hens" and so on, for a few herds
  const tally = (w, herds) => { const o = {}; for (const e of herds) { const q = FA.kind(w, e.kind); if (!q) continue; const x = o[q.group] = o[q.group] || { n: 0, full: 0, icon: L.groups[q.group].icon, name: L.groups[q.group].name }; x.n += e.n; x.full += e.full; } return Object.values(o); };
  const words = (w, herds) => tally(w, herds).sort((a, b) => /^(Dogs|Cats)$/.test(a.name) - /^(Dogs|Cats)$/.test(b.name)).map((x) => `${num(x.n)} ${x.n === 1 ? x.name.toLowerCase().replace(/s$/, '') : x.name.toLowerCase()}`).join(', ');
  const strayNote = (w, s, b) => { const out = FM.strays(w, s, b); if (!out.length) return []; return [h('div', { class: 'ev-ask fm-stray' }, h('p', {}, b ? `These do not belong on this farm: ${words(w, out)}.` : `Some farms have animals that do not belong there: ${words(w, out)}.`), h('div', { class: 'btn-row' }, h('button', { type: 'button', class: 'btn primary ev-b', onclick: () => edit(() => FM.remove(w, s, out)) }, 'Take them away'), h('button', { type: 'button', class: 'btn ev-b', onclick: () => edit(() => FM.rehome(w, s, out)) }, 'Give them to the households'), b ? h('button', { type: 'button', class: 'btn ev-b', onclick: () => edit(() => { b.keeps = [...new Set(FM.keeps(w, b.farm, b).concat(out.map((e) => groupOf(w, e))))]; }) }, 'Allow them here') : null))]; };
  // the list of animals a farm may keep: click one to allow it or to keep it out
  let scope = 'farm', openRules = false;
  const rules = (w, key, b) => {
    const t = T[key], here = b && scope === 'farm', now = FM.keeps(w, key, here ? b : null), R = () => w.fauna.farmRules || (w.fauna.farmRules = {}), changed = here ? !!b.keeps : !!(w.fauna.farmRules || {})[key], every = `Every ${t.name.toLowerCase()} in this world`;
    const put = (list) => edit(() => { if (here) { if (list) b.keeps = list; else delete b.keeps; } else { if (list) R()[key] = list; else delete R()[key]; } });
    const groups = Object.keys(L.groups).filter((g) => L.groups[g].farm && (now.includes(g) || g === t.group || !(w.fauna.noDnd && /hippogriffs|drakes|silkers/.test(g)))), chip = (g) => { const on = now.includes(g), own = g === t.group; return h('button', { type: 'button', class: 'fa-chip fm-rule' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false', disabled: own, title: own ? 'What this farm is for' : on ? 'Click to keep them out' : 'Click to allow them', onclick: () => put(on ? now.filter((x) => x !== g) : now.concat(g)), html: icon(L.groups[g].icon) + U.esc(L.groups[g].name) }); };
    const yes = groups.filter((g) => now.includes(g)), no = groups.filter((g) => !now.includes(g)), box = h('details', { class: 'fa-more fm-rules', open: openRules, ontoggle: (e) => { openRules = e.target.open; } }, h('summary', {}, b ? 'Which animals it may keep' : `Which animals ${t.name.toLowerCase()}s may keep`));
    if (b) box.appendChild(select('These lists are for', [['farm', 'Only this farm'], ['kind', every]], scope, (v) => { scope = v; UI.refreshPanel(); })); else box.appendChild(h('p', { class: 'hint' }, every + '. A single farm can have lists of its own in its town plan.'));
    box.append(h('small', {}, 'Allowed'), h('div', { class: 'fa-chips' }, yes.map(chip)), h('small', {}, 'Kept out'), h('div', { class: 'fa-chips' }, no.map(chip))); if (changed) box.appendChild(h('div', { class: 'btn-row' }, h('button', { type: 'button', class: 'btn ev-b', onclick: () => put(null) }, here ? 'Use the lists of its kind' : 'Back to the usual lists'))); return box;
  };
  const farmBox = (w, s, b) => {
    const key = FM.typeOf(w, s, b), t = T[key], q = { t: key, b, herds: raw(w, s).filter((e) => e.b === b.id) }, box = h('div', { class: 'ld-sec fa-sec fm-sec' }, title('Kind of farm'), h('div', { class: 'fm-pick' }, h('span', { class: 'fm-ico', html: icon(t.icon) }), select('Kind of farm', options(w, key), key, (v) => v !== key && edit(() => FM.set(w, s, v, b, null, 1)))));
    const acres = FM.acres(key, b); box.append(title('In a year it gives' + (acres ? `, from ${num(acres)} acres` : '')), facts(w, [q])); if (b.vacant || b.style === 'ruined') box.appendChild(h('p', { class: 'hint' }, 'Nobody works this farm now. This is what it could give.'));
    for (const e of q.herds) { const k = FA.kind(w, e.kind), S = k && F.sires[k.group]; if (!k || pets(k.group) || (t.group ? k.group !== t.group : !S)) continue; const days = FM.fullIn(w, e), m = FM.sires(w, e), good = auto(e, k);
      box.append(title(cap(k.many)), h('div', { class: 'fm-herd' }, h('label', {}, h('span', {}, 'Room for'), number('Room for ' + k.many, FM.room(w, e), 1, 100000, (v) => edit(() => { e.cap = Math.max(1, v); if (e.full > e.cap) e.full = Math.max(e.cap, e.n); }))), S ? h('label', {}, h('span', {}, cap(S.many) + ' among them'), number(cap(S.many), m, 0, e.n, (v) => edit(() => { if (v === auto(e, k)) delete e.m; else e.m = v; }))) : null),
        h('p', { class: 'hint' }, (!FA.on(w) ? '' : days === 0 ? 'The farm is full.' : days === Infinity ? (e.n < 1 ? 'The herd is gone. New animals come from the market in time.' : `Without a ${S.one} there are no young, and the numbers stay as they are.`) : `The numbers grow while time runs. The farm is full in about ${when(days)}.`) + (S && m && m < good ? ` ${good} ${good > 1 ? S.many : S.one} would let it grow at full speed.` : '') + (hasPen(t) && S && m ? ` The ${m > 1 ? S.many + ' are' : S.one + ' is'} kept in the pen in the corner.` : ''))); }
    if (T[b.farm] && FA.on(w)) box.append(...strayNote(w, s, b), rules(w, key, b)); return box;
  };
  // one farm of a settlement: click it for what it gives, its kind, and to take it away
  let openRow = '';
  const farmRow = (w, s, q, i) => {
    const t = T[q.t], id = s.id + '/' + (q.b ? q.b.id : q.f), who = q.b ? (q.b.name || (q.b.owner ? 'The ' + q.b.owner.trim().split(/\s+/).pop() + ' farm' : '')) : '', has = words(w, q.herds), acres = FM.acres(q.t, q.b);
    const row = h('details', { class: 'fm-row', open: openRow === id, ontoggle: (e) => { if (e.target.open) { openRow = id; for (const x of row.parentNode ? row.parentNode.children : []) if (x !== row) x.open = false; } else if (openRow === id) openRow = ''; } }, h('summary', {}, h('span', { class: 'fm-ico', html: icon(t.icon) }), h('span', {}, h('b', {}, t.name), h('small', {}, [who, has || (acres ? num(acres) + ' acres' : '')].filter(Boolean).join(': ')))),
      facts(w, [q]), select('Kind of farm ' + (i + 1), options(w, q.t), q.t, (v) => v !== q.t && edit(() => FM.set(w, s, v, q.b, q.f, 1))), h('div', { class: 'btn-row' }, h('button', { type: 'button', class: 'btn ev-b', onclick: () => edit(() => FM.drop(w, s, q)) }, 'Take this farm away'))); return row;
  };
  const addFarm = (w, s, key) => { let ok = true; edit(() => { const id = FM.add(w, s, key); ok = !!id; if (ok) openRow = s.id + '/' + id; }); if (ok) UI.refreshPanel(); else { app().undo(); MA.dom.toast(`There is no free ground on the plan of ${s.name} for another farm. Make some room or resize a farm first.`, 'info', 4500); } };
  const townBox = (w, s, inTown) => {
    if ((MA.isCaveSettlement && MA.isCaveSettlement(s)) || (MA.SettlementFolk && !MA.SettlementFolk.habitable(s))) return null; if (FA.on(w)) FA.herds(w, s); const farms = FM.list(w, s); 
    const box = h('div', { class: 'ld-sec fa-sec fm-sec' }, title('Farms'));
    if (!inTown) box.appendChild(h('label', { class: 'fld' }, h('span', {}, 'Known for'), select('What it mostly farms', [['', 'A mix that suits the land']].concat(options(w, s.farming)), T[s.farming] ? s.farming : '', (v) => edit(() => FM.focus(w, s, v)))));
    if (!farms.length) box.appendChild(h('p', { class: 'hint' }, FA.on(w) ? 'No farms here yet.' : 'Its farms appear when you open its plan.')); else { const rows = h('div', { class: 'fm-list' }); farms.forEach((q, i) => rows.appendChild(farmRow(w, s, q, i))); box.appendChild(rows); }
    if (FA.on(w) || planOf(w, s)) { const most = FM.limit(w, s), left = most - farms.length; box.append(h('p', { class: 'hint' }, `${farms.length} of ${most} farms. ` + (left > 0 ? `There is room for ${left} more.` : 'A bigger settlement has room for more.')), left > 0 ? select('Add a farm', [['', '+ Add a farm…']].concat(options(w, '')), '', (v) => v && addFarm(w, s, v)) : null); }
    if (farms.length) box.appendChild(h('details', { class: 'fa-more', open: FM.shown, ontoggle: (e) => { FM.shown = e.target.open; } }, h('summary', {}, farms.length > 1 ? 'What all farms give in a year' : 'What it gives in a year'), facts(w, farms))); const odd = FM.others(w, s); if (odd.length && !inTown) { const c = {}; for (const q of odd) c[q.t] = (c[q.t] || 0) + 1; const name = T[s.farming].name.toLowerCase(); box.appendChild(h('div', { class: 'ev-ask fm-odd' }, h('p', {}, `This is a ${name} community, but it also has ${Object.keys(c).map((k) => `${c[k]} ${T[k].name.toLowerCase()}${c[k] > 1 ? 's' : ''}`).join(', ')}.`), h('div', { class: 'btn-row' }, h('button', { type: 'button', class: 'btn primary ev-b', onclick: () => edit(() => FM.focus(w, s, s.farming)) }, `Make it only ${name}s`), h('button', { type: 'button', class: 'btn ev-b', onclick: () => edit(() => { s.farmsToo = 1; }) }, 'Keep them')))); }
    if (FA.on(w)) { if (!odd.length || inTown) box.append(...strayNote(w, s, null)); if (!inTown && T[s.farming]) box.appendChild(rules(w, s.farming, null)); } return box;
  };
  wrap(UI, 'propsPanel', function (base, ed, ...a) {
    const el = base.call(this, ed, ...a); try {
      if (!ed || !el.querySelector || el.classList.contains('ld-panel') || (ed.multiList && ed.multiList())) return el; const w = world(), o = ed.sel && ed.getSel && ed.getSel(); let box = null;
      if (ed.kind === 'world' && o && ed.sel.type === 'settlement') { box = townBox(w, o); const i = el.querySelector('.p-ico'); if (i && T[o.farming] && o.icon === T[o.farming].icon) i.innerHTML = icon(o.icon); } else if (ed.kind === 'town' && ed.stl && !ed.sel) box = townBox(w, ed.stl, true);
      else if (ed.kind === 'town' && ed.stl && o && ed.sel.type === 'obj' && o.kind === 'building' && o.type === 'farm') { box = farmBox(w, ed.stl, o); const i = el.querySelector('.p-ico'), t = T[FM.typeOf(w, ed.stl, o)], n = el.querySelector('.p-title'); if (i) i.innerHTML = icon(t.icon); if (n && !o.name) n.textContent = t.name; }
      if (box) { const at = el.querySelector(':scope > .fa-sec') || el.querySelector(':scope > .form'); if (at) el.insertBefore(box, at); else el.appendChild(box); }
    } catch (e) { console.error(e); } return el;
  });

  // ---------------------------------------------------------------- tools: 'settle:farming~cattle' on the map, 'place:building:farm~cattle' in a town
  const WE = MA.WorldEditor.prototype, TE = MA.TownEditor.prototype, tools = (id, hint) => { const w = world(); return Object.keys(T).filter((k) => !FM.barred(w, k)).map((k) => ({ id: id + k, label: T[k].name, icon: T[k].icon, draggable: true, hint: T[k].about + ' ' + hint })); };
  wrap(WE, 'toolSections', function (base) { const s = base.call(this), i = s.findIndex((q) => q.title === 'Settlements'); s.splice(i + 1, 0, { title: 'Farming Communities', items: tools('settle:farming~', 'Click the map (or drag this onto it) to found one.') }); return s; });
  wrap(TE, 'toolSections', function (base) { const s = base.call(this), i = s.findIndex((q) => (q.items || []).some((x) => x.id === 'place:building:farm')); s.splice(i + 1, 0, { title: 'Farms', items: tools('place:building:farm~', 'Click the map (or drag this onto it) to place one.') }); return s; });
  wrap(WE, 'placeSettlement', function (base, type, ...a) { const [t, key] = String(type).split('~'), n = this.world.settlements.length, r = base.call(this, t, ...a), s = this.world.settlements[n]; if (T[key] && s) { FM.focus(this.world, s, key); app().changed(); UI.refreshPanel(); app().requestRender(); } return r; });
  wrap(TE, 'objDefFor', function (base, kind, type) { return base.call(this, kind, String(type).split('~')[0]); });
  wrap(TE, 'newObject', function (base, kind, type, ...a) { const [t, key] = String(type).split('~'), o = base.call(this, kind, t, ...a); if (o && T[key] && this.stl) FM.set(world(), this.stl, key, o, null, 1); return o; });
  // the animals of a farm that is taken off the plan go with it
  wrap(TE, 'deleteSel', function (base, ...a) { const w = world(), s = this.stl, had = this.town ? farmsOf(this.town).filter((b) => b.farm) : [], r = base.apply(this, a); if (s && FA.on(w) && w.fauna.herds[s.id]) { const now = new Set(farmsOf(this.town).map((b) => b.id)), gone = new Set(had.filter((b) => !now.has(b.id)).map((b) => b.id)); if (gone.size) w.fauna.herds[s.id] = w.fauna.herds[s.id].filter((e) => !gone.has(e.b)); } return r; });
  wrap(TE, 'open', function (base, w, s, ...a) { try { if (w && s && FA.on(w)) { FA.herds(w, s); FM.settle(w, s); } } catch (e) { console.error(e); } return base.call(this, w, s, ...a); });
  wrap(TE, 'snap', function (base) { const w = world(); return base.call(this).slice(0, -1) + ',"fr":' + JSON.stringify((w && w.fauna && w.fauna.farmRules) || null) + '}'; });
  wrap(TE, 'restore', function (base, s) { const v = JSON.parse(s), w = world(); if ('fr' in v && w && w.fauna) { if (v.fr) w.fauna.farmRules = v.fr; else delete w.fauna.farmRules; } return base.call(this, s); });
  if (MA.Menu) wrap(MA.Menu, 'groundItems', function (base, ed, wx, wy) { const items = base.call(this, ed, wx, wy), i = ed.kind === 'world' ? items.findIndex((q) => q && q.label === 'Found a settlement') : -1; if (i >= 0) items.splice(i + 1, 0, { label: 'Found a farming community', icon: 'barn', disabled: items[i].disabled, sub: Object.keys(T).filter((k) => !FM.barred(ed.world, k)).map((k) => ({ label: T[k].name, icon: T[k].icon, action: () => ed.placeSettlement('farming~' + k, wx, wy) })) }); return items; });
  // undo on the world map also knows the kinds of farms inside the towns
  wrap(WE, 'snap', function (base) { const s = base.call(this), o = {}; for (const id in this.world.towns) for (const b of farmsOf(this.world.towns[id])) if (b.farm) (o[id] = o[id] || {})[b.id] = [b.farm, b.description, b.services, b.own || 0, touched.has(b.id) ? b : 0]; s.vec = s.vec.slice(0, -1) + ',"farms":' + JSON.stringify(o) + '}'; return s; });
  wrap(WE, 'restore', function (base, s) { const v = JSON.parse(s.vec).farms; if (v) for (const id in this.world.towns) { const t = this.world.towns[id], was = v[id] || {}; t.objects = t.objects.filter((q) => !touched.has(q.id) || was[q.id]); for (const k in was) if (touched.has(k) && was[k][4] && !t.objects.some((q) => q.id === k)) t.objects.push(was[k][4]); for (const b of farmsOf(this.world.towns[id])) { const o = (v[id] || {})[b.id]; if (o) { [b.farm, b.description, b.services] = o; if (o[3]) b.own = 1; else delete b.own; } else if (b.farm) { delete b.farm; b.description = old.descriptions[0]; b.services = old.services; } } } return base.call(this, s); });
})(window.MA);
