/* D&D Map Builder - animals: the rules (no drawing or buttons here, see fauna-ui.js; the breeds and kinds are in fauna-list.js).
   The app keeps herds on farms and packs in the wild, not single animals, so big maps stay fast. Only a few animals have a name.
   Packs roam around their home, hunt what lives nearby, go hungry, and then come for the livestock. Herds feed their settlement.

   Saved with the world (a world without `fauna` is older than this file: nothing happens in it until the user says yes):
     world.fauna  { on, fresh: 1 (new world, not filled yet), seed, n, much: 0.5 | 1 | 2 (how full the wild is), noDnd, noRaids,
                    defs:  { key: changes to a kind of fauna-list.js, or a whole kind of the user's own (mine: 1) }
                    packs[]: { id, kind, n, full, x, y (home), river? (line id), u? (0-1 along it), name?, lore, secrets, notes, hidden, lock,
                               hunger 0-1, h0? (the hour it left home), raid?: { s, h0, h1, done }, stars[], mine? (made or changed by the user) }
                    herds: { settlement id: [{ id, kind, n, full, f (farm 0, 1, 2..., 's' for the stables or 'h' for the households), b? (its building), stars[],
                                             t? (kind of farm, farms.js), own? (1 = on a farm the user added), m? (breeding males, if the user set them), cap? (most the farm can hold) }] }
                    raids: { settlement id: pack id }     who did it last, for the hunters }
     a star       { id, name, what, text }     an animal with a name of its own
   Time is the clock of the war simulation. Once a day everything eats, grows, hunts or starves a little. */
'use strict';
(function (MA) {
  const U = MA.util, T = MA.T, W = MA.War, EV = MA.Events, LK = MA.Links, LR = MA.LoreRules, SF = MA.SettlementFolk, WT = MA.Water, L = MA.FAUNA;
  const FA = MA.Fauna = {}, clamp = U.clamp, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, base, ...a); }; };
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1), sur = (n) => String(n || '').trim().split(/\s+/).pop();
  const winter = (w) => !!(MA.Seasons && MA.Seasons.of(w) === 'winter'), miles = (w) => Math.max(0.05, +w.settings.milesPerCell || 5), hours = (w) => (w.war ? w.war.hours : 0);
  const isCave = (s) => !!(MA.isCaveSettlement && MA.isCaveSettlement(s));

  // ---------------------------------------------------------------- kinds and breeds
  FA.ODDS = ['None', 'Rare', 'Some', 'Common'];
  FA.on = (w) => !!(w && w.fauna && w.fauna.on);
  const of = FA.of = (w) => { const f = w.fauna || (w.fauna = {}); if (f.seed == null) { f.seed = (Math.random() * 1e6) | 0; f.n = 0; } for (const k of ['defs', 'herds', 'raids']) if (!f[k]) f[k] = {}; if (!f.packs) f.packs = []; return f; };
  const rand = (w) => { const f = of(w); return U.hash2(++f.n, f.seed, 41); };
  const defs = (w) => (w && w.fauna && w.fauna.defs) || {};
  FA.kind = (w, key) => { const a = L.kinds[key], b = defs(w)[key]; return a ? (b ? Object.assign({}, a, b) : a) : b || null; };
  FA.keys = (w) => Object.keys(L.kinds).concat(Object.keys(defs(w)).filter((k) => !L.kinds[k]));
  FA.changed = (w, key) => !!(L.kinds[key] && defs(w)[key]);
  FA.isFarm = (q) => !!(L.groups[q.group] || {}).farm; FA.iconOf = (q) => q.icon || (L.groups[q.group] || {}).icon || 'paw-print';
  // why a kind cannot live in this world, or ''
  FA.barred = (w, q) => { const f = w.fauna || {}; if (q.dnd && f.noDnd) return 'You switched off creatures that are not real animals.'; if (LR) { if (q.job && !LR.hasKey(q.job)) return 'The lore of this world leaves it out.'; if (q.people && !LR.hasPeople(q.people)) return 'The lore of this world has no ' + q.people + 's for it to live with.'; } return ''; };
  FA.odds = (w, key) => { const q = FA.kind(w, key); return q && !FA.barred(w, q) ? q.odds || 0 : 0; };
  // "a pack of grey wolves", "a brown bear", "the Blackfang pack"
  const an = (t) => (/^[aeiou]/i.test(t) ? 'an ' : 'a ') + t;
  FA.title = (w, p) => { const q = FA.kind(w, p.kind) || { one: 'animal', many: 'animals' }; return p.name || cap(p.n === 1 ? q.one : q.many); };
  FA.phrase = (w, p) => { const q = FA.kind(w, p.kind); return p.name ? (/^(the|a|an) /i.test(p.name) ? p.name : 'The ' + p.name) : p.n === 1 ? an(q.one) : an(q.word || 'group') + ' of ' + q.many; };
  FA.many = (q, n) => (n === 1 ? '1 ' + q.one : n.toLocaleString('en-GB') + ' ' + q.many);

  // ---------------------------------------------------------------- where they can live
  const cell = (w, x, y) => clamp(Math.floor(y), 0, w.H - 1) * w.W + clamp(Math.floor(x), 0, w.W - 1), wet = (w, i) => w.elev[i] <= 0 || w.terrain[i] === T.lake;
  const nearShore = (w, x, y) => { for (const [a, b] of [[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [-2, 2], [2, -2], [-2, -2], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < w.W && Y < w.H && !wet(w, cell(w, X, Y))) return true; } return false; };
  // 'sea', 'coast', 'lake' or 'river' for water, or the key of the terrain
  FA.placeAt = (w, x, y) => { const i = cell(w, x, y); if (!wet(w, i)) return MA.TERRAIN[w.terrain[i]].key; const wt = WT && WT.of(w), b = wt && wt.bodies[wt.mask[i]], t = b ? b.type : w.elev[i] <= 0 ? 'sea' : 'lake'; if (t === 'swamp' || t === 'marsh') return t + 'water'; return t === 'sea' ? (nearShore(w, x, y) ? 'coast' : 'sea') : /river|stream/.test(t) ? 'river' : 'lake'; };
  const flies = (q) => q.group === 'birds' || (q.group === 'wonders' && !/bulette|cockatrice|unicorn/.test(q.icon + q.one));
  FA.flies = flies; FA.wet = (w, x, y) => wet(w, cell(w, x, y)); // for roam.js
  // swamp and marsh water (js/water-wetland.js). These kinds of the bank and the mud take to it; fish and the like go by how they like lakes
  const MUD = { crocodile: [3, 1], 'giant constrictor': [1.5, 0.3], 'giant toad': [1.5, 1], otter: [0.3, 1], beaver: [0.3, 0.8], 'wild goose': [0.3, 1.5], eel: [2, 2], quipper: [1.5, 0.4], pike: [0.6, 1], trout: [0, 0], salmon: [0, 0] }, MUDDY = new WeakMap();
  FA.places = (q) => { let o = MUDDY.get(q); if (o) return o; const m = q.mud || MUD[q.one], lake = (q.water || {}).lake || 0; o = Object.assign({}, q.land, q.water); const [a, b] = m || [lake * 0.4, lake * 0.6]; if (a) o.swampwater = a; if (b) o.marshwater = b; MUDDY.set(q, o); return o; };
  // how well a place suits a kind: 0 = not at all
  FA.suits = (w, q, x, y) => { let at = FA.placeAt(w, x, y); const places = FA.places(q); if (q.water && WT && WT.wetKindAt && !wet(w, cell(w, x, y))) { const k = WT.wetKindAt(w, x, y); if (k) at = k + 'water'; } const v = places[at] || 0; if (!v || !q.near) return v; const d = EV.water(w, { x, y }); return (q.near === 2 ? d.sea : d.d) < 2.2 ? v : 0; };
  // a handful of cells that stand for the whole map, sorted by what they are
  const sample = (w, n) => {
    const out = [], seed = of(w).seed, by = {}; for (let k = 0; k < n; k++) { const x = (0.03 + 0.94 * U.hash2(k, seed, 1)) * w.W, y = (0.03 + 0.94 * U.hash2(k, seed, 2)) * w.H; out.push({ x, y, at: FA.placeAt(w, x, y) }); }
    for (const l of w.lines) if (l.kind === 'river' && l.points.length > 1 && !(WT && /canal/.test(WT.typeOf ? WT.typeOf(l) : ''))) for (let k = 0; k < 3; k++) { const u = 0.15 + 0.75 * U.hash2(k, U.hashStr(l.id) % 9973, seed), P = alongRiver(l, u); if (P) { const q = WT && WT.toneAt ? WT.toneAt(w, l, P[0], P[1]) : null; out.push({ x: P[0], y: P[1], at: !q ? 'river' : q.swamp > 0.5 ? 'swampwater' : q.marsh > 0.5 ? 'marshwater' : 'river', river: l.id, u }); } }
    for (const q of out) (by[q.at] = by[q.at] || []).push(q); return { all: out, by, n: out.length };
  };
  const paths = new WeakMap();
  const alongRiver = (l, u) => {
    const pts = WT && WT.riverPath ? WT.riverPath(l) : l.points; if (!pts || pts.length < 2) return null; let len = paths.get(pts); if (!len) { len = [0]; for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); paths.set(pts, len); }
    const d = clamp(u, 0, 1) * len[len.length - 1]; let i = 1; while (i < len.length - 1 && len[i] < d) i++; const f = (d - len[i - 1]) / Math.max(1e-6, len[i] - len[i - 1]); return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f];
  };

  // ---------------------------------------------------------------- filling the wild
  const TOUCHED = (p) => p.mine || p.name || p.notes || p.lore || p.secrets || p.lock;
  const STARS = { // names for the few animals people talk about
    wild: ['Old Greymaw', 'Blackfang', 'One-Eye', 'The Widowmaker', 'Ashpelt', 'Moonhowl', 'Old Scar', 'Bramblehide', 'Redtooth', 'The Pale One', 'Stormhoof', 'Longshadow', 'Grandmother', 'Ironback', 'Whisper', 'The King of the Wood', 'Splitear', 'Frostmane'],
    water: ['Old Barnacle', 'The Grey Lady', 'Deep Tom', 'Whitescar', 'The Harbourmaster', 'Silverback', 'Leviathan Jack'], farm: ['Buttercup', 'Old Thunder', 'Daisy', 'Clover', 'Duke', 'Bess', 'Barley', 'Nettle', 'Hazel', 'Captain', 'Midnight', 'Rosie', 'Tansy', 'Goliath', 'Pepper', 'Juniper'] };
  const star = (w, q) => { const farm = FA.isFarm(q), a = STARS[farm ? 'farm' : q.water ? 'water' : 'wild'], taken = new Set(); for (const p of of(w).packs) for (const s of p.stars || []) taken.add(s.name); const free = a.filter((n) => farm || !taken.has(n)), name = (free.length ? free : a)[Math.floor(rand(w) * (free.length || a.length))];
    return { id: U.uid('st'), name, what: farm ? { cattle: 'prize bull', sheep: 'prize ram', goats: 'prize billy goat', pigs: 'prize sow', horses: 'finest horse in the stable', chickens: 'champion cock', dogs: 'best nose in the valley', cats: 'terror of mice' }[q.group] || 'pride of the farm' : q.danger ? 'legendary ' + q.one : 'biggest ' + q.one + ' anyone has seen', text: '' }; };
  const newPack = (w, key, P) => {
    const q = FA.kind(w, key), [a, b] = q.size || [2, 8], full = Math.max(1, Math.round(a + (b - a) * Math.pow(rand(w), 1.4))), p = { id: U.uid('pk'), kind: key, n: Math.max(1, Math.round(full * (0.8 + 0.2 * rand(w)))), full, x: +P.x.toFixed(2), y: +P.y.toFixed(2), hunger: +(0.1 + 0.3 * rand(w)).toFixed(2), h0: Math.floor(hours(w) - 24 * 20 * rand(w)), hidden: false };
    if (P.river && q.water) { p.river = P.river; p.u = +P.u.toFixed(3); } if (full < 60 && rand(w) < 0.07) p.stars = [star(w, q)]; of(w).packs.push(p); return p;
  };
  FA.alongRiver = alongRiver;
  // the best free place for one more pack of a kind, or null
  const spot = (w, q, S) => {
    let best = null, bv = 0; const f = of(w), places = FA.places(q), life = w.water && w.water.life, want = q.life && WT && life && life.length ? WT.kindIndex('life', q.life) : 0;
    const pool = Object.keys(places).filter((k) => places[k] > 0 && S.by[k]).flatMap((k) => { const a = S.by[k], o = [], n = Math.min(a.length, 14); for (let i = 0; i < n; i++) o.push(a[Math.floor(rand(w) * a.length)]); return o; });
    for (const P of pool) {
      let v = places[P.at] * (0.5 + 0.5 * rand(w)); const gap = q.water ? 2 : 3.2; for (const p of f.packs) { const d = dist(p, P); if (d < gap) v *= 0.05 + 0.5 * d / gap; if (p.kind && d < 14 && (FA.kind(w, p.kind) || {}).group === q.group) v *= 0.5; }
      const far = q.water ? 0.8 : q.danger >= 2 ? 3 : 1.4; for (const s of w.settlements) if (dist(s, P) < far) v *= 0.03; if (want && life[cell(w, P.x, P.y)] === want) v *= 6; if (v > bv && q.near) { const d = EV.water(w, { x: P.x, y: P.y }); if ((q.near === 2 ? d.sea : d.d) >= 2.2) continue; } if (v > bv) { bv = v; best = P; }
    }
    return bv > 0.02 ? best : null;
  };
  const wildKeys = (w) => FA.keys(w).filter((k) => !FA.isFarm(FA.kind(w, k)) && FA.odds(w, k) > 0);
  // how many packs a map of this size should have, on land and in the water
  FA.room = (w) => { let l = 0, s = 0; const N = w.W * w.H, step = Math.max(1, Math.floor(N / 20000)); for (let i = 0; i < N; i += step) if (wet(w, i)) s++; else l++; const m = of(w).much || 1, sq = (n, d, a, b) => (n < 30 ? 0 : Math.round(clamp(n / d, a, b) * m)); l *= step; s *= step; return { land: sq(l, 260, 10, 110), water: sq(s, 520, 5, 50) + Math.min(14, w.lines.filter((q) => q.kind === 'river').length) }; };
  const WEIGHT = [0, 0.22, 0.6, 1];
  const populate = (w, S, water, count) => {
    const keys = wildKeys(w).filter((k) => !!FA.kind(w, k).water === water), have = {}, groups = {}; if (!keys.length) return 0; for (const p of of(w).packs) { have[p.kind] = (have[p.kind] || 0) + 1; const q = FA.kind(w, p.kind); if (q) groups[q.group] = (groups[q.group] || 0) + 1; }
    const share = {}; for (const k of keys) { const q = FA.kind(w, k), t = FA.places(q); let v = 0; for (const a in t) v += t[a] * ((S.by[a] || []).length / S.n); share[k] = Math.sqrt(v) * WEIGHT[FA.odds(w, k)]; } let made = 0;
    for (let i = 0; i < count * 2 && made < count; i++) { // variety first: every pack of a kind makes the next one less likely
      let sum = 0; const odds = keys.map((k) => { const v = share[k] / (1 + 1.6 * (have[k] || 0)) / (1 + 0.35 * (groups[FA.kind(w, k).group] || 0)); sum += v; return v; }); if (!sum) break; let r = rand(w) * sum, j = 0; while (j < keys.length - 1 && (r -= odds[j]) > 0) j++;
      const k = keys[j], q = FA.kind(w, k), P = spot(w, q, S); if (!P) { share[k] *= 0.4; continue; } newPack(w, k, P); have[k] = (have[k] || 0) + 1; groups[q.group] = (groups[q.group] || 0) + 1; made++;
    } return made;
  };
  // new wild animals for the whole map. Packs that the user made, named or wrote about stay
  FA.fill = (w) => { const f = of(w); f.on = true; delete f.fresh; f.packs = f.packs.filter(TOUCHED); const S = sample(w, 5000), R = FA.room(w); const wat = (p) => !!(FA.kind(w, p.kind) || {}).water, a = f.packs.filter(wat).length; populate(w, S, false, Math.max(0, R.land - (f.packs.length - a))); populate(w, S, true, Math.max(0, R.water - a)); for (const s of w.settlements) FA.herds(w, s); forget(); return f.packs.length; };
  // more packs of one kind, wherever there is room for them
  FA.add = (w, key, count) => { const q = FA.kind(w, key), S = sample(w, 5000), out = []; if (!q || FA.isFarm(q)) return out; for (let i = 0; i < count; i++) { const P = spot(w, q, S); if (!P) break; out.push(newPack(w, key, P)); } return out; };
  FA.place = (w, key, x, y) => { const p = newPack(w, key, { x, y }); p.mine = 1; p.h0 = hours(w); toRiver(w, p); return p; };
  // water animals that are put on or beside a river follow it
  const toRiver = (w, p) => { const q = FA.kind(w, p.kind); delete p.river; delete p.u; if (!q || !q.water || !(q.water.river > 0) || wet(w, cell(w, p.x, p.y))) return; let best = null, bd = 1.5; for (const l of w.lines) if (l.kind === 'river' && l.points.length > 1) for (let i = 0; i <= 60; i++) { const P = alongRiver(l, i / 60), d = Math.hypot(P[0] - p.x, P[1] - p.y); if (d < bd) { bd = d; best = [l.id, i / 60]; } } if (best) { p.river = best[0]; p.u = +best[1].toFixed(3); } };
  // can it stay where the user put it? land animals on land, water animals in the water
  FA.canStay = (w, p) => { const q = FA.kind(w, p.kind); toRiver(w, p); return !!q && (flies(q) || !!p.river || !!q.water === wet(w, cell(w, p.x, p.y)) || (!!q.water && !!q.land) || (!!q.land && !q.water && /water$/.test(FA.placeAt(w, p.x, p.y)) && FA.suits(w, q, p.x, p.y) > 0)); };

  // ---------------------------------------------------------------- roaming: worked out from the clock, never saved
  const loops = new Map(); const forget = FA.forget = () => loops.clear();
  const straight = (w, a, b, q) => { if (flies(q)) return true; const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2), sea = !!q.water; for (let i = 0; i <= n; i++) { const x = a[0] + (b[0] - a[0]) * i / (n || 1), y = a[1] + (b[1] - a[1]) * i / (n || 1); if (wet(w, cell(w, x, y)) !== sea) return false; } return true; };
  FA.reach = (w, q) => clamp((q.miles || 8) / miles(w), 0.8, 14);
  const loop = (w, p, q) => {
    const sig = [p.x, p.y, p.kind, w.id, miles(w)].join(), old = loops.get(p.id); if (old && old.sig === sig) return old; const R = FA.reach(w, q), sd = U.hashStr(p.id) % 9973, pts = [[p.x, p.y]]; let len = 0;
    for (let k = 1; k <= 6; k++) { const a = (k + 0.7 * U.hash2(k, sd, 3)) / 7 * 6.283 + sd; let d = R * (0.45 + 0.55 * U.hash2(k, sd, 4)); for (let t = 0; t < 4; t++, d *= 0.55) { const P = [clamp(p.x + Math.cos(a) * d, 0.5, w.W - 0.5), clamp(p.y + Math.sin(a) * d, 0.5, w.H - 0.5)]; if (straight(w, pts[pts.length - 1], P, q) && straight(w, P, pts[0], q)) { pts.push(P); break; } } }
    pts.push(pts[0]); const at = [0]; for (let i = 1; i < pts.length; i++) at.push(len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) + 0.25); const v = { sig, pts, at, len, days: Math.max(5, len * miles(w) / 7) }; if (loops.size > 2000) loops.clear(); loops.set(p.id, v); return v;
  };
  const ease = (t) => (t < 0.35 ? 0 : (t = (t - 0.35) / 0.65) * t * (3 - 2 * t)); // they rest first and then walk on
  FA.asleep = (w, p) => { const q = FA.kind(w, p.kind); return !!(q && q.sleeps && winter(w)); };
  FA.pos = (w, p) => {
    const q = FA.kind(w, p.kind), h = hours(w); if (!q) return [p.x, p.y]; if (p.river && !p.area) { const l = w.lines.find((o) => o.id === p.river), P = l && alongRiver(l, p.u + 0.07 * Math.sin((h - (p.h0 || 0)) / 24 / 5)); return P || [p.x, p.y]; } if (FA.asleep(w, p)) return [p.x, p.y];
    let x = p.x, y = p.y; const O = p.area ? { len: 0 } : loop(w, p, q); if (p.area) [x, y] = MA.Roam.packAt(w, p, h); /* the user gave it an area: roam.js */ if (O.len > 0.3) { const d = (((h - (p.h0 || 0)) / 24 / O.days) % 1 + 1) % 1 * O.len; let i = 1; while (i < O.at.length - 1 && O.at[i] < d) i++; const f = ease(clamp((d - O.at[i - 1]) / Math.max(1e-6, O.at[i] - O.at[i - 1]), 0, 1)), a = O.pts[i - 1], b = O.pts[i]; x = a[0] + (b[0] - a[0]) * f; y = a[1] + (b[1] - a[1]) * f; }
    if (p.raid && h < p.raid.h1) { const s = EV.byId(w, p.raid.s); if (s) { const k = Math.sin(clamp((h - p.raid.h0) / (p.raid.h1 - p.raid.h0), 0, 1) * Math.PI), d = Math.max(0.01, Math.hypot(s.x - x, s.y - y)), m = Math.max(0, 1 - 0.8 / d); x += (s.x - x) * m * k; y += (s.y - y) * m * k; } } return [x, y];
  };
  // packs whose range touches a place, nearest first
  FA.near = (w, s, more) => { if (!FA.on(w)) return []; const out = []; for (const p of w.fauna.packs) { const q = FA.kind(w, p.kind); if (!q) continue; const d = p.area ? MA.Roam.away(p.area, s.x, s.y) : dist(p, s); if (d <= (p.area ? 0 : FA.reach(w, q)) + (more == null ? 2 : more)) out.push([d, p, q]); } return out.sort((a, b) => a[0] - b[0]); };

  // ---------------------------------------------------------------- livestock
  const FARMS = FA.FARMS = { farming: 6, market_town: 5, town: 4, city: 6, fortified: 4, castle: 2, port: 3, harbour_city: 4, lake_town: 3, village: 3, hamlet: 2, mining: 1, fishing_village: 1, pirate_cove: 1, monastery: 2, frontier_fort: 1, nomad_camp: 2, caravanserai: 2, wild_camp: 1 };
  FA.farmsIn = (w, s) => { const t = s.townId && w.towns[s.townId]; return t ? t.objects.filter((b) => b.kind === 'building' && b.type === 'farm' && b.style !== 'ruined') : null; };
  const stablesIn = (w, s) => { const t = s.townId && w.towns[s.townId]; return t ? t.objects.find((b) => b.kind === 'building' && b.type === 'stables') : null; };
  const lives = (s) => !isCave(s) && !s.wreck && s.type !== 'ruins' && (!SF || SF.habitable(s)) && !(s.camp && s.camp.step < 14); // a camp has its first pen on day 75
  const landRound = (w, s) => { const out = {}; let n = 0; for (let y = Math.max(0, Math.floor(s.y - 4)); y <= Math.min(w.H - 1, s.y + 4); y++) for (let x = Math.max(0, Math.floor(s.x - 4)); x <= Math.min(w.W - 1, s.x + 4); x++) { const i = y * w.W + x; if (wet(w, i) || Math.hypot(x + 0.5 - s.x, y + 0.5 - s.y) > 4.2) continue; const k = MA.TERRAIN[w.terrain[i]].key; out[k] = (out[k] || 0) + 1; n++; } for (const k in out) out[k] /= n; return n ? out : { grass: 1 }; };
  const pickBy = (r, o) => { let sum = 0; for (const k in o) sum += o[k]; if (!(sum > 0)) return null; let v = r() * sum; for (const k in o) if ((v -= o[k]) <= 0) return k; return Object.keys(o).pop(); };
  // the breed that suits the land and the people of a place
  const breed = (w, s, group, land, r, only) => { const o = {}, any = {}; for (const k of FA.keys(w)) { const q = FA.kind(w, k), v = FA.odds(w, k) || (only && only.length === 1 && only[0] === k && !FA.barred(w, q) ? 1 : 0); if (q.group !== group || !v || (only && !only.includes(k))) continue; any[k] = WEIGHT[v]; let a = 0; for (const t in land) a += land[t] * ((q.land || {})[t] || 0); if (q.folk && q.folk === s.type) a += 8; if (a > 0) o[k] = a * WEIGHT[v]; } return pickBy(r, o) || pickBy(r, any); };
  const newHerd = (w, key, f, r, size) => { const q = FA.kind(w, key), [a, b] = q.herd || [4, 16], full = Math.max(1, Math.round((a + (b - a) * r()) * (size || 1))), e = { id: U.uid('hd'), kind: key, n: full, full, f }; if (r() < 0.05) e.stars = [star(w, q)]; return e; };
  const stockFarm = (w, s, f, land, r, type) => {
    const out = [], put = (g, size, only) => { const k = breed(w, s, g, land, r, only); if (k) out.push(newHerd(w, k, f, r, size)); }, o = {}, t0 = MA.Farms ? type || MA.Farms.pick(w, s, f, land, r) : ''; if (t0 && t0 !== 'mixed') { MA.Farms.stock(t0, put, r); for (const e of out) e.t = t0; return out; } /* what kind of farm it is: farms.js */ for (const t in land) { const g = L.farms[t] || {}; for (const k in g) o[k] = (o[k] || 0) + g[k] * land[t]; } if (s.type === 'nomad_camp') { o.horses = (o.horses || 0) + 3; o.goats = (o.goats || 0) + 3; }
    for (const k of FA.keys(w)) { const q = FA.kind(w, k); if (q.mine && FA.isFarm(q) && !(q.group in o) && FA.odds(w, k)) o[q.group] = 1; }
    const a = pickBy(r, o); if (a) put(a, s.type === 'hamlet' || s.type === 'wild_camp' ? 0.6 : 1); if (a) delete o[a]; if (r() < 0.45) { const b = pickBy(r, o); if (b) put(b, 0.6); } if (a !== 'waterfowl' && r() < 0.8) put('chickens', 1); if (r() < 0.65) put('dogs', 1); if (r() < 0.5) put('cats', 1); if (t0) for (const e of out) e.t = t0; return out;
  };
  FA.stock = (w, s, f, type) => stockFarm(w, s, f, landRound(w, s), U.rng((rand(w) * 1e9) | 0), type); FA.landRound = landRound;
  // the herds of a settlement. A place that has none yet gets them the first time anybody asks
  FA.herds = (w, s) => {
    if (!FA.on(w) || !s) return []; const F = of(w), had = F.herds[s.id]; if (!lives(s)) return []; const open = s.farmStart != null, farms = FA.farmsIn(w, s), sd = U.hashStr(s.id + F.seed); let list = had;
    if (!list) { const land = landRound(w, s), r = U.rng(sd), n = open ? s.farmStart : farms && farms.length ? farms.length : FARMS[s.type] || Math.max(1, Math.round(2.4 * (MA.SETTLEMENTS[s.type] || { r: 1 }).r)); list = []; for (let i = 0; i < n; i++) list.push(...stockFarm(w, s, i, land, r)); if ((MA.SETTLEMENTS[s.type] || { r: 1 }).r >= 1.1) { const war = /castle|fortified|city|capital/.test(s.type) && r() < 0.7, k = breed(w, s, 'horses', land, r, war ? ['horse-war'] : null); if (k) list.push(newHerd(w, k, 's', r, 1.2)); } F.herds[s.id] = list; if (farms) F.set = Object.assign(F.set || {}, { [s.id]: 1 }); }
    if (farms && list.length) { // now that there is a plan, every herd gets a farm that really stands there
      if (!(F.set || {})[s.id] && !open) { F.set = Object.assign(F.set || {}, { [s.id]: 1 }); const top = Math.max(-1, ...list.map((e) => (e.f >= 0 ? e.f : -1))), land = landRound(w, s), r = U.rng(sd + 1); for (let i = top + 1; i < farms.length; i++) list.push(...stockFarm(w, s, i, land, r)); }
      const ids = new Set(farms.map((b) => b.id)), stable = stablesIn(w, s), home = {}; for (const e of list) if (e.f >= 0 && e.b && ids.has(e.b)) home[e.f] = e.b; const kept = {}; for (const e of list) if (e.t && home[e.f]) kept[home[e.f]] = e.t; const left = farms.filter((b) => !Object.values(home).includes(b.id));
      for (const e of list) { if (e.f === 's') { if (stable) e.b = stable.id; else delete e.b; continue; } if (e.f === 'h') { delete e.b; continue; } if (!home[e.f]) { const lead = list.find((x) => x.f === e.f && !/dogs|cats/.test((FA.kind(w, x.kind) || {}).group)) || e, ok = (b) => !MA.Farms || MA.Farms.takes(w, b, lead, kept[b.id]), i = left.findIndex(ok), more = i < 0 ? farms.filter(ok) : [], b = i >= 0 ? left.splice(i, 1)[0] : more[e.f % more.length]; if (b) { home[e.f] = b.id; if (lead.t) kept[b.id] = lead.t; } } /* never onto a farm that keeps no such animals */ if (home[e.f]) e.b = home[e.f]; else delete e.b; }
    } return list;
  };
  FA.farmHerds = (w, s, b) => FA.herds(w, s).filter((e) => e.b === b.id);
  FA.addHerd = (w, s, key, b) => { const list = FA.herds(w, s), F = of(w), same = b && list.find((e) => e.b === b.id), at = b || !MA.Farms ? null : MA.Farms.homeFor(w, s, key), e = newHerd(w, key, same ? same.f : b && b.type === 'stables' ? 's' : at ? at.f : Math.max(-1, ...list.map((q) => (q.f >= 0 ? q.f : -1))) + 1, U.rng((rand(w) * 1e9) | 0), 1); if (b) e.b = b.id; if (at && at.b) e.b = at.b; if (at && at.t) e.t = at.t; if (at && at.own) e.own = 1; if (!F.herds[s.id]) F.herds[s.id] = list; F.herds[s.id].push(e); return e; };
  FA.farmName = (w, s, e) => { const t = s.townId && w.towns[s.townId], b = t && e.b && t.objects.find((o) => o.id === e.b); return e.f === 's' ? (b && b.name) || 'the stables' : e.f === 'h' ? 'the households of ' + s.name : b && b.owner ? 'the ' + sur(b.owner) + ' farm' : b && b.name ? b.name : t && !b ? 'a farm outside ' + s.name : 'farm ' + ((e.f | 0) + 1); };
  // "the Miller farm near Ashstead"
  const farmAt = (w, s, e) => { const n = FA.farmName(w, s, e); return n.endsWith(s.name) ? n : n + ' near ' + s.name; };
  // how much of the food the animals of a place should give is missing: 0 = none, 1 = all of it
  FA.lost = (w, s) => { const list = FA.on(w) && w.fauna.herds[s.id]; if (!list) return 0; let a = 0, b = 0; for (const e of list) { const q = FA.kind(w, e.kind), v = (q && q.food) || 0; a += v * Math.min(e.n, e.full); b += v * e.full; } return b ? 1 - a / b : 0; };
  // a third of the food of a place comes from its animals. What an event takes already counts, so that nothing is lost twice
  const SHARE = 0.4, foodLeft = (w, s) => 1 - SHARE * Math.round(FA.lost(w, s) * 10) / 10;
  if (LK) wrap(LK, 'landOf', function (base, w, s) { const out = base.call(this, w, s); if (!FA.on(w) || !w.fauna.herds[s.id] || !out.food) return out; const k = foodLeft(w, s), y = Math.max(0, 1 + EV.yieldOf(s, 'food')); if (k < Math.min(1, y)) out.food = Math.round(out.food * k / Math.min(1, y || 1)); return out; });

  // ---------------------------------------------------------------- losing animals
  const say = (w, icon, text, at, hid) => W.log(w, icon, cap(text), at, hid || (at && at.hidden) ? { hid: 1 } : {});
  const lose = (w, e, n) => { const q = FA.kind(w, e.kind), had = e.n; e.n = Math.max(0, e.n - Math.max(0, Math.round(n))); if (e.stars && e.stars.length && e.n < had && (e.n < e.stars.length || rand(w) < 0.12 * (had - e.n) / Math.max(1, had) * 4)) { const x = e.stars.splice(Math.floor(rand(w) * e.stars.length), 1)[0]; if (!e.stars.length) delete e.stars; return { n: had - e.n, star: x, q }; } return { n: had - e.n, q }; };
  const mourn = (w, r, at, hid) => { if (r.star) say(w, 'tombstone', `${r.star.name}, the ${r.star.what}, is dead.`, at, hid); };
  const BIG = { cattle: 1, horses: 1, donkeys: 1, camels: 1 }, small = (g) => !BIG[g];
  const tough = (w, e, q) => { const k = FA.kind(w, e.kind); return !FA.isFarm(k) && (k.danger || 0) >= Math.max(1, q.danger); }; // wolves leave a farm full of bears alone
  // a pack takes animals from a settlement, or only from the herds that `ok` allows
  FA.takeFrom = (w, s, p, ok) => {
    const q = p && FA.kind(w, p.kind), weak = q && q.danger < 1, list = FA.herds(w, s).filter((e) => e.n > 0 && !(q && tough(w, e, q)) && (!ok || ok(e)) && !/dogs|cats/.test(FA.kind(w, e.kind).group) && (!weak || FA.kind(w, e.kind).bird)); if (!list.length) return null;
    const o = {}; list.forEach((e, i) => { o[i] = small(FA.kind(w, e.kind).group) ? 3 : 1; }); const e = list[+pickBy(() => rand(w), o)], k = FA.kind(w, e.kind), mouths = p ? Math.min(p.n, 12) : 3, r = lose(w, e, Math.max(1, Math.round((k.bird ? 1 + mouths * 0.5 : small(k.group) ? 1 + mouths * 0.35 : 1 + mouths * 0.08) * (0.6 + 0.8 * rand(w))))); if (p) p.hunger = Math.max(0, p.hunger - 0.6); return Object.assign(r, { herd: e });
  };
  const raid = (w, p, s) => {
    const q = FA.kind(w, p.kind), hid = p.hidden; of(w).raids[s.id] = p.id; const o = {}; for (const e of FA.herds(w, s)) if (e.f !== 's' && e.n > 0) o[e.f] = 1; const f = pickBy(() => rand(w), o); if (f == null) return; const here = FA.herds(w, s).filter((e) => String(e.f) === f), at = farmAt(w, s, here[0]), guard = here.reduce((a, e) => a + (e.n > 0 ? FA.kind(w, e.kind).guard || 0 : 0), 0);
    if (guard && rand(w) < 0.3 + 0.15 * guard - 0.12 * q.danger) { say(w, 'sitting-dog', `The dogs of ${at} drive off ${FA.phrase(w, p).replace(/^(The|An?) /, (x) => x.toLowerCase())}.`, s, hid); p.hunger = Math.min(1, p.hunger + 0.05); return; }
    const weak = q.danger < 1, e = here.filter((x) => x.n > 0 && !tough(w, x, q) && !/dogs|cats/.test(FA.kind(w, x.kind).group) && (!weak || FA.kind(w, x.kind).bird)); if (!e.length) return; const t = FA.takeFrom(w, s, p, (x) => e.includes(x)); if (!t) return;
    say(w, FA.iconOf(q), `${FA.phrase(w, p)} takes ${FA.many(t.q, t.n)} from ${farmAt(w, s, t.herd)}.`, s, hid); mourn(w, t, s, hid);
    if (q.danger > 0 && EV.read(w).auto && !EV.read(w).noSmall && EV.def(w, 'hunt') && rand(w) < 0.4 && !EV.read(w).active.some((x) => x.def === 'hunt' && x.at === s.id)) EV.start(w, { def: 'hunt', str: 2, at: s.id });
  };
  // hunters go after whoever did it
  FA.cull = (w, s, most) => { const F = of(w); if (F.raids[s.id] === 'other') { delete F.raids[s.id]; return; } /* it was a werewolf, not one of the packs */ const p = F.packs.find((x) => x.id === F.raids[s.id]) || (FA.near(w, s, 1).find(([, , q]) => q.danger > 0 && q.stock) || [])[1]; if (!p) return; const q = FA.kind(w, p.kind), hard = q.danger >= 3 ? 0.45 : 0.8; if (rand(w) > hard) { say(w, 'high-shot', `The hunters of ${s.name} find tracks of ${q.many}, but nothing else.`, s, p.hidden); return; } const r = lose(w, p, Math.min(p.n, 1 + Math.floor(rand(w) * most))), P = FA.pos(w, p); delete F.raids[s.id]; say(w, 'high-shot', p.n ? `The hunters of ${s.name} bring down ${FA.many(q, r.n)}.` : `The hunters of ${s.name} bring down the last of the ${q.many} there.`, { x: P[0], y: P[1], hidden: p.hidden }); mourn(w, r, s, p.hidden); if (!p.n) F.packs = F.packs.filter((x) => x !== p); };

  // ---------------------------------------------------------------- every day
  const GROW = { fish: 0.03, small: 0.03, birds: 0.012, deep: 0.02, deer: 0.008, boars: 0.012, foxes: 0.01, wolves: 0.007, grazers: 0.007 };
  const add = (w, v) => Math.floor(v) + (rand(w) < v % 1 ? 1 : 0);
  const packDay = (w, p, q) => {
    const cold = winter(w), f = of(w), h = hours(w); if (p.raid && h >= p.raid.h1) delete p.raid; if (q.sleeps && cold && !q.water) { p.hunger = Math.min(p.hunger, 0.4); return; }
    if (q.eats === 'plants') p.hunger = clamp(p.hunger + (cold && !q.water ? 0.012 : -0.05), 0, 0.75);
    else {
      const prey = String(q.prey || '').split(' '), R = FA.reach(w, q) + 5, near = f.packs.filter((x) => x !== p && x.n > x.full * 0.45 && prey.includes((FA.kind(w, x.kind) || {}).group) && dist(x, p) < R + FA.reach(w, FA.kind(w, x.kind)) * 0.5), easy = 0.2 + Math.min(0.34, near.length * 0.13) + (q.eats === 'both' && !cold ? 0.3 : 0) + (q.danger < 1 ? 0.15 : 0) - (cold ? 0.08 : 0);
      if (rand(w) < easy) { p.hunger = Math.max(0, p.hunger - 0.3); if (near.length && rand(w) < 0.5) { const x = near[Math.floor(rand(w) * near.length)]; lose(w, x, x.full > 200 ? x.full * 0.005 : 1); } } else p.hunger = Math.min(1, p.hunger + 0.09);
      if (!f.noRaids && q.stock && p.hunger > 0.7 && !p.raid && rand(w) < 0.22) { const s = w.settlements.filter((x) => lives(x) && (!p.area || MA.Roam.contains(p.area, x.x, x.y)) && dist(x, p) < FA.reach(w, q) + 4 && FA.herds(w, x).length && straight(w, [p.x, p.y], [x.x, x.y], q)).sort((a, b) => dist(a, p) - dist(b, p))[0]; if (s) p.raid = { s: s.id, h0: h, h1: h + 72 }; }
    }
    if (p.raid && !p.raid.done && h >= p.raid.h0 + 24) { p.raid.done = 1; const s = EV.byId(w, p.raid.s); if (s && lives(s)) raid(w, p, s); }
    if (p.n < p.full && p.hunger < 0.6) p.n = Math.min(p.full, p.n + add(w, Math.max(1, p.full * 0.5) * (GROW[q.group] || 0.005) * 2)); else if (p.hunger > 0.95 && p.n > Math.max(1, p.full * 0.4) && rand(w) < 0.12) lose(w, p, Math.max(1, p.full * 0.03)); p.hunger = +p.hunger.toFixed(3);
  };
  const WHO = { birds: (q) => !!q.bird, hoofed: (q) => /cattle|sheep|goats|deer|grazers/.test(q.group), pigs: (q) => /pigs|boars/.test(q.group), horses: (q) => /horses|donkeys|camels/.test(q.group), fish: (q) => q.group === 'fish', water: (q) => !!q.water, all: () => true };
  // sickness kills over its first twelve days, not all at once
  const sick = (w, e) => {
    const h = hours(w), D = e.sudden ? 1 : clamp(Math.ceil((e.end - e.start) / 24), 1, 12); if (h - e.start > D * 24 && !e.sudden) return; const part = (x, v) => 1 - Math.pow(1 - clamp(x.pct / 100 * v, 0, 0.98), 1 / D);
    for (const x of e.fx) { const ok = WHO[x.who] || WHO.all; if (x.do === 'herds') for (const s of w.settlements) { const v = EV.exposure(w, e, s); if (v > 0) for (const c of FA.herds(w, s)) if (ok(FA.kind(w, c.kind))) mourn(w, lose(w, c, add(w, c.n * part(x, Math.min(1, v + 0.25)))), s); }
      if (x.do === 'wild') for (const p of w.fauna.packs) { const q = FA.kind(w, p.kind), d = dist(p, e); if (q && ok(q) && (e.where === 'world' || d < e.r)) lose(w, p, Math.min(p.n - 1, add(w, p.n * part(x, 1 - 0.5 * d / Math.max(e.r, 0.1))))); } }
  };
  const hasSick = (e) => (e.fx || []).some((x) => x.do === 'herds' || x.do === 'wild');
  const tidy = (w) => { const f = of(w), ids = new Set(w.settlements.map((s) => s.id)), rivers = new Set(w.lines.map((l) => l.id)); for (const k of ['herds', 'raids', 'set']) for (const id in f[k] || {}) if (!ids.has(id)) delete f[k][id]; for (const s of w.settlements) if (s.wreck && f.herds[s.id]) { delete f.herds[s.id]; if (f.set) delete f.set[s.id]; } f.packs = f.packs.filter((p) => FA.kind(w, p.kind) && p.n > 0 && !(p.river && !rivers.has(p.river))); };
  FA.day = (w) => {
    tidy(w); const f = w.fauna, before = {}; for (const s of w.settlements) before[s.id] = foodLeft(w, s); const ill = EV.read(w).active.filter((e) => !e.sudden && hasSick(e)); for (const e of ill) sick(w, e);
    for (const p of f.packs.slice()) packDay(w, p, FA.kind(w, p.kind));
    for (const s of w.settlements) for (const e of FA.herds(w, s)) { const q = FA.kind(w, e.kind); const room = q && MA.Farms ? MA.Farms.room(w, e) : e.full; if (!q || (e.n >= e.full && e.n >= room) || ill.some((v) => EV.exposure(w, v, s) > 0 && v.fx.some((x) => x.do === 'herds' && (WHO[x.who] || WHO.all)(q)))) continue; const pace = (q.grow || 0.005) * (winter(w) ? 0.4 : 1) * (MA.Farms ? MA.Farms.cover(w, e) : 1); if (e.n < e.full) e.n = Math.min(e.full, e.n + add(w, e.full * pace)); else { e.n = Math.min(room, e.n + add(w, e.n * pace * 0.5)); e.full = Math.max(e.full, e.n); } } // calves are born, empty stalls are filled at the market, and a healthy herd grows until the farm is full
    // an empty stretch of the wild does not stay empty
    if (rand(w) < 0.06) { const R = FA.room(w), wat = f.packs.filter((p) => FA.kind(w, p.kind).water).length, sea = wat < R.water * 0.85, bare = sea || f.packs.length - wat < R.land * 0.85; if (bare && f.packs.length) { const n = f.packs.length; populate(w, sample(w, 1500), sea, 1); const p = f.packs[n]; if (p && !sea) say(w, FA.iconOf(FA.kind(w, p.kind)), `${FA.phrase(w, p)} settles in a new hunting ground.`.replace('hunting ground', FA.kind(w, p.kind).eats === 'plants' ? 'pasture' : 'hunting ground'), p); } }
    if (LK && w.settlements.some((s) => foodLeft(w, s) !== before[s.id])) LK.forget();
  };
  W.listeners.push((type, w) => { if (type === 'hour' && FA.on(w) && Math.floor(hours(w) + 0.01) % 24 === 6) try { FA.day(w); } catch (e) { console.error(e); } });

  // ---------------------------------------------------------------- events know about the animals
  const WHOM = FA.WHOM = { birds: 'poultry and other birds', hoofed: 'cattle, sheep, goats and deer', pigs: 'pigs and boar', horses: 'horses, donkeys and camels', fish: 'fish', water: 'animals in the water', all: 'animals' }, noAnimals = () => (FA.on(MA.app && MA.app.world) ? '' : ' (when this world has animals)');
  EV.FX.herds = { name: 'Livestock dies', icon: 'cow', make: { who: 'all', pct: 40 }, say: (x) => `${Math.round(x.pct)}% of the farm animals die: ${x.who === 'all' ? 'all kinds' : WHOM[x.who]}` + noAnimals() };
  EV.FX.wild = { name: 'Wild animals die', icon: 'paw-print', make: { who: 'all', pct: 30 }, say: (x) => `${Math.round(x.pct)}% of the wild ${x.who === 'all' ? 'animals' : WHOM[x.who]} nearby die` + noAnimals() };
  EV.FX.taken = { name: 'Livestock is taken', icon: 'wolf-head', once: true, main: () => true, small: 1, make: {}, say: () => 'A few animals of the farm are gone' + noAnimals(), run: (w, e, s) => { if (!FA.on(w)) return; const p = of(w).packs.find((x) => x.id === e.whoId), t = FA.takeFrom(w, s, p, (c) => c.b === e.home) || FA.takeFrom(w, s, p); if (!t) return; say(w, FA.iconOf(t.q), `${cap(farmAt(w, s, t.herd))} lost ${FA.many(t.q, t.n)}.`, s, p && p.hidden); mourn(w, t, s); if (LK) LK.forget(); } };
  EV.FX.cull = { name: 'Hunters kill wild animals', icon: 'high-shot', once: true, main: () => true, small: 1, make: { n: 3 }, say: (x) => `Up to ${Math.round(x.n)} of the animals that did it are killed` + noAnimals(), run: (w, e, s, x) => { if (FA.on(w)) FA.cull(w, s, Math.max(1, Math.round(x.n))); } };
  for (const [k, ...a] of [['birdflu', { do: 'herds', who: 'birds', pct: 75 }, { do: 'wild', who: 'birds', pct: 40 }], ['murrain', { do: 'herds', who: 'hoofed', pct: 60 }, { do: 'wild', who: 'hoofed', pct: 25 }], ['fishsick', { do: 'wild', who: 'fish', pct: 65 }], ['redtide', { do: 'wild', who: 'water', pct: 35 }], ['livestock', { do: 'taken', when: 'start' }], ['hunt', { do: 'cull', n: 3, when: 'end' }]]) if (MA.EVENTS[k]) MA.EVENTS[k].fx.push(...a);
  const GENERIC = /fox|wolf|wolves|bear|spider|boar|deer|crows/i;
  // the culprit is a pack that really lives there
  wrap(EV, 'suspects', function (base, w, kind, s) { const out = base.call(this, w, kind, s); if ((kind !== 'beasts' && kind !== 'crops') || !FA.on(w)) return out; return out.filter((c) => /werewolf/i.test(c.name) || !GENERIC.test(c.name)).concat(FA.near(w, s, 2).filter(([, p, q]) => p.n > 0 && !FA.asleep(w, p) && !p.hidden && (kind === 'crops' ? q.crops : q.stock)).map(([, p]) => ({ name: cap(FA.phrase(w, p)), id: p.id }))); });
  wrap(EV, 'likely', function (base, w, k, s) { const v = base.call(this, w, k, s); if (k !== 'livestock' || !FA.on(w)) return v; return v * (1 + 5 * Math.max(0, ...FA.near(w, s, 2).filter(([, , q]) => q.stock).map(([, p]) => p.hunger - 0.4))); });
  EV.listeners.push((type, e) => { const w = MA.app && MA.app.world; if (type !== 'start' || !e || !FA.on(w)) return; if (e.at && (e.whoId || e.fx.some((x) => x.do === 'taken'))) of(w).raids[e.at] = e.whoId || 'other'; if (e.sudden && hasSick(e)) sick(w, e); });

  // ---------------------------------------------------------------- new worlds, undo, maps that change size
  wrap(MA.World, 'create', function (base, ...a) { const w = base.apply(this, a); w.fauna = { fresh: 1 }; return w; });
  // a new world with places in it is filled when it opens. An empty one waits for its land: the Animals window has a button
  FA.arrive = (w) => { if (!w || !w.fauna || !w.fauna.fresh) return false; if (!w.settlements.length && !w.lines.length) { of(w).on = true; delete w.fauna.fresh; return false; } FA.fill(w); return true; };
  const P = MA.WorldEditor.prototype;
  wrap(P, 'snap', function (base) { const s = base.call(this); s.vec = s.vec.slice(0, -1) + ',"fauna":' + JSON.stringify(this.world.fauna || null) + '}'; return s; });
  wrap(P, 'restore', function (base, s) { const v = JSON.parse(s.vec), w = this.world; if ('fauna' in v) { if (v.fauna) w.fauna = v.fauna; else delete w.fauna; } if (LK) LK.forget(); return base.call(this, s); });
  wrap(P, 'resize', function (base, nW, nH) { const w = this.world, dx = Math.floor((nW - w.W) / 2), dy = Math.floor((nH - w.H) / 2), r = base.call(this, nW, nH), f = w.fauna; if (f && f.packs) { for (const p of f.packs) { p.x += dx; p.y += dy; } f.packs = f.packs.filter((p) => p.x >= 0 && p.y >= 0 && p.x < nW && p.y < nH); } return r; });
})(window.MA);
