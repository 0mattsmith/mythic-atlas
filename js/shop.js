/* D&D Map Builder - shops: what a smith, a store, a temple or an inn has to sell to the players' characters, what it costs there,
   and what it pays for their things. MA.Shop. The window is in shop-ui.js, the goods in hero-gear.js.
     S.at(building id)      the shop: { id, b, t, s, kind, K, size }, or null when that building sells nothing
     S.stock(shop, pc)      what is for sale now: [{ key, id, name, note, many, left, price, usual, own }]
     S.offer(shop, pc, it)  what it pays for one of a character's things, or null when it does not want it
     S.in(settlement)       the shops of a settlement
   Prices are the standard ones. What is dear or cheap in the settlement (trade.js: iron, hides, food...) moves them by half as much.
   What stands on the shelves is worked out from the building, the size of the place and the week, so it is the same for everybody.

   Saved data (nothing in a world where nobody has bought anything)
     world.shops = { building id: { wk: the week the next two belong to, sold: { key: how many went, below 0 = came in }, cash: money in or out,
                                    deal: { character id: [price factor, hour it was agreed] },
                                    k: the DM's price level, at: { key: cp }, no: { key: 1 } not sold here,
                                    own: [{ key, id, name, note, lb, cp, n }] put on the shelf by the DM, or sold to the shop } }
   Every purchase and sale is an action of the party (P.act: buy, sell, haggle, bed), which works out the price itself. */
'use strict';
(function (MA) {
  const U = MA.util, P = MA.Party, G = MA.HeroGear, T = MA.Trade, Y = MA.Life, F = MA.Folk, S = MA.Shop = {}, app = () => MA.app, world = () => app() && app().world;
  const safe = (f, no) => { try { return f(); } catch (e) { console.warn(e); return no; } }, set = (t) => new Set(t.trim().split(/\s+/));

  // ---------------------------------------------------------------- the kinds of shop
  const METAL = 'dagger handaxe javelin light-hammer mace sickle spear battleaxe flail glaive greataxe greatsword halberd lance longsword maul morningstar pike rapier scimitar shortsword trident warhammer war-pick', WOOD = 'club greatclub quarterstaff sling dart shortbow longbow light-crossbow heavy-crossbow hand-crossbow blowgun';
  const AMMO = 'arrow bolt bullet needle', HIDE = 'padded-armour leather studded-leather hide-armour', TOOLS = 'ball-bearings block-and-tackle caltrops chain crowbar grappling-hook hunting-trap iron-spikes lock manacles shovel bucket';
  const ROAD = 'backpack bedroll blanket rations rope tinderbox torch waterskin sack pouch oil lamp hooded-lantern tent clothes candle flask ladder pole string net signal-whistle bell mirror chest quiver map-case', GAMES = 'dice-set cards ante dragonchess';
  const KINDS = S.KINDS = {
    smith: { name: 'Smith', of: ['blacksmith'], open: [7, 19], cash: 1.4, sells: `${METAL} arrow bolt bullet shield chain-shirt scale-mail breastplate half-plate ring-mail chain-mail splint-armour plate-armour ${TOOLS} musket pistol shot`, wants: 'weapon armour shield' },
    store: { name: 'Store', of: ['general_store'], open: [8, 20], cash: 1, all: 1, sells: `${ROAD} ${TOOLS} ${AMMO} ${GAMES} club dagger handaxe quarterstaff sling dart light-hammer burglar dungeoneer explorer priest scholar ink ink-pen paper parchment book climbers-kit healers-kit bullseye-lantern perfume fine-clothes robe thieves-tools calligrapher` },
    post: { name: 'Trading post', of: ['trading_post'], open: [8, 20], cash: 1.6, all: 1, sells: `${ROAD} ${AMMO} ${HIDE} ${WOOD} ${GAMES} spear javelin dagger whip scimitar trident shield hunting-trap climbers-kit explorer dungeoneer spyglass magnifying-glass perfume fine-clothes musket pistol shot` },
    market: { name: 'Market', of: ['market'], open: [7, 17], cash: 1.6, all: 1, sells: `${ROAD} ${AMMO} ${HIDE} ${WOOD} ${GAMES} dagger spear whip shield fine-clothes robe perfume bullseye-lantern book ink ink-pen paper parchment healers-kit antitoxin holy-symbol crystal thieves-tools explorer` },
    temple: { name: 'Temple', of: ['temple'], open: [6, 21], cash: 0.8, sells: 'potion-of-healing healers-kit holy-symbol holy-water antitoxin candle lamp oil robe priest book parchment mace' },
    mage: { name: 'Magic workshop', of: ['wizard_tower', 'magic_academy'], open: [9, 19], cash: 1.6, sells: 'component-pouch crystal orb wand staff spellbook ink ink-pen paper parchment book scholar map-case magnifying-glass potion-of-healing acid alchemists-fire antitoxin robe spyglass' },
    inn: { name: 'Inn', of: ['inn', 'tavern'], open: [8, 26], cash: 0.4, bed: 50, sells: `rations waterskin torch candle blanket sack ${GAMES}` },
    bakery: { name: 'Bakery', of: ['bakery'], open: [5, 17], cash: 0.2, sells: 'rations sack' },
  };
  const OF = {}; for (const k in KINDS) { KINDS[k].list = [...set(KINDS[k].sells)]; for (const b of KINDS[k].of) OF[b] = k; }
  // the most a thing may cost to stand on a shelf, and the money in the till, by the size of the place: up to 150 people, 1,000, 5,000, more
  const MOST = [1000, 5000, 40000, Infinity], TILL = [2500, 10000, 50000, 200000];

  // ---------------------------------------------------------------- finding a shop
  const live = (s) => T.folk(s) > 0, make = (b, t, s) => { const k = OF[b.type]; if (!k || b.style === 'ruined' || b.vacant || !live(s) || (b.hidden && !app().dmMode)) return null; const n = T.folk(s); return { id: b.id, b, t, s, kind: k, K: KINDS[k], size: n < 150 ? 0 : n < 1000 ? 1 : n < 5000 ? 2 : 3 }; };
  S.of = (b, t, s) => (b && t && s ? make(b, t, s) : null);
  S.at = (id) => { const w = world(); for (const s of w.settlements) { const t = s.townId && w.towns[s.townId], b = t && t.objects.find((o) => o.id === id && o.kind === 'building'); if (b) return make(b, t, s); } return null; };
  S.in = (s) => { const t = s && s.townId && world().towns[s.townId]; return t ? t.objects.filter((o) => o.kind === 'building').map((b) => make(b, t, s)).filter(Boolean) : []; };
  S.name = (q) => F.placeName(q.b);
  S.keeper = (q) => { const f = q.t.folk, l = f && f.who ? Object.values(f.who) : [], p = l.find((x) => x.runs === q.id && !x.dead) || l.find((x) => x.work === q.id && x.age !== 'child' && !x.dead); return p ? safe(() => MA.Talk.find(q.s.id + '/' + p.id), null) : null; };
  // the shop somebody keeps
  S.by = (n) => (n && !n.leader && n.t && n.s && n.rec.runs ? make(n.t.objects.find((b) => b.id === n.rec.runs), n.t, n.s) : null);
  const hours = () => Y.now(world()), week = () => Math.floor(hours() / 168);
  // the hour it opens again, or null when it is open
  S.shut = (q) => { const h = hours() % 24, [a, b] = q.K.open; return (h >= a && h < b) || h + 24 < b ? null : a; };

  // ---------------------------------------------------------------- what is saved
  const data = (q) => (world().shops || {})[q.id] || {}, now = (q) => { const d = data(q); return d.wk === week() ? d : Object.assign({}, d, { sold: {}, cash: 0 }); };
  const own = S.own = (q) => { const w = world(), all = w.shops || (w.shops = {}), d = all[q.id] || (all[q.id] = {}); if (d.wk !== week()) { d.wk = week(); delete d.sold; delete d.cash; } return d; };
  const count = (d, key, n) => { d.sold = d.sold || {}; d.sold[key] = (d.sold[key] || 0) + n; if (!d.sold[key]) delete d.sold[key]; };

  // ---------------------------------------------------------------- prices
  // the good of trade.js a thing is made of
  const MADE = (id) => { const g = G.get(id); if (!g) return ''; if (/^(rations)$/.test(id)) return 'flour'; if (/potion|healers|antitoxin/.test(id)) return 'herbs'; if (/clothes|robe|blanket|bedroll|tent|sack|padded/.test(id)) return 'canvas'; if (/leather|hide-|backpack|pouch|waterskin|whip|quiver|sling/.test(id)) return 'hides'; if (new RegExp(`^(${WOOD.trim().split(/\s+/).join('|')}|arrow|bolt|staff|pole|ladder|chest)$`).test(id)) return 'timber'; return g.type === 'weapon' || g.type === 'armour' || g.type === 'shield' || TOOLS.includes(id) ? 'iron' : ''; };
  const local = (q, id) => { const k = MADE(id); if (!k) return 1; const m = safe(() => T.market(world(), q.s), null), g = m && m.goods[k]; return g && g.usual ? U.clamp(1 + (g.price / g.usual - 1) * 0.5, 0.75, 1.5) : 1; };
  const DAY = 24; S.deal = (q, pc) => { const d = pc && (data(q).deal || {})[pc.id]; return d && hours() - d[1] < DAY && hours() >= d[1] ? d[0] : 1; };
  S.wait = (q, pc) => { const d = (data(q).deal || {})[pc.id], h = d ? hours() - d[1] : DAY; return h >= 0 && h < DAY ? Math.ceil(DAY - h) : 0; };
  const level = (q) => data(q).k || 1, coin = (cp) => (cp >= 100 ? Math.round(cp / 10) * 10 : Math.max(1, Math.round(cp)));
  const price = (q, pc, usual, id, key) => { const at = (data(q).at || {})[key], base = at != null ? at : id === 'own' ? usual * level(q) : usual * local(q, id) * level(q), d = S.deal(q, pc); return d === 1 && at != null ? at : coin(base * d); };

  // ---------------------------------------------------------------- the shelves
  // arrows and the like come in bundles: `many` in one, and `left` counts bundles
  const shelf = (q) => {
    const wk = week(), out = new Map(), big = q.size; for (const id of q.K.list) {
      const g = G.get(id); if (!g || !G.offered(id)) continue; const cp = G.price(id), r = U.rng(U.hashStr(q.id + id + wk)); r(); if (cp > MOST[big]) continue; const plain = cp <= 500, odds = plain ? 0.96 : cp <= 5000 ? 0.55 + big * 0.12 : 0.3 + big * 0.12, n = cp <= 100 ? 6 + Math.floor(r() * 10) + big * 5 : plain ? 3 + Math.floor(r() * 4) + big * 2 : 1 + Math.floor(r() * (big + 1));
      if (r() < odds) out.set(id, n);
    }
    return out;
  };
  S.stock = (q, pc) => {
    const d = now(q), base = shelf(q), sold = d.sold || {}, no = d.no || {}, out = []; for (const id in sold) if (sold[id] < 0 && !base.has(id) && G.get(id)) base.set(id, 0);
    for (const [id, n] of base) { const left = n - (sold[id] || 0); if (no[id] && !app().dmMode) continue; const g = G.get(id); out.push({ key: id, id, name: g.name, note: G.about(id).replace(g.name + '.', ''), many: G.many(id), left: no[id] ? 0 : Math.max(0, left), price: price(q, pc, G.price(id), id, id), usual: G.price(id), type: g.type, icon: g.icon, no: !!no[id] }); }
    for (const o of d.own || []) { const g = o.id !== 'own' && G.get(o.id); out.push({ key: o.key, id: o.id, name: o.name || g.name, note: o.note || (g ? G.about(o.id) : ''), lb: o.lb, many: g ? G.many(o.id) : 1, left: o.n, price: price(q, pc, o.cp, 'own', o.key), usual: o.cp, type: g ? g.type : 'own', icon: g ? g.icon : 'gems', own: o }); }
    return out;
  };
  S.till = (q) => { const r = U.rng(U.hashStr(q.id + 'till' + week())); r(); return Math.max(0, Math.round(TILL[q.size] * q.K.cash * (0.7 + r() * 0.6) / 100) * 100 + (now(q).cash || 0)); };
  // half of what it costs new. A shop of one trade only wants the things of that trade
  S.wants = (q, it) => { if (it.id === 'own') return !!q.K.all || it.cp >= 0; const g = G.get(it.id); return !!g && (!!q.K.all || q.K.list.includes(it.id) || (q.K.wants || '').includes(g.type)); };
  S.offer = (q, pc, it, n = 1) => { if (!S.wants(q, it)) return null; const at = (data(q).at || {})[it.id]; let worth = it.id === 'own' ? it.cp : G.price(it.id) / G.many(it.id); if (worth == null) return null; if (at != null) worth = Math.min(worth, at / G.many(it.id)); const f = it.id === 'own' ? 1 : local(q, it.id); return Math.floor(worth * 0.5 * f * Math.min(1, level(q)) * (2 - S.deal(q, pc)) * n + 1e-6); };

  // ---------------------------------------------------------------- what characters do in a shop
  const DC = S.DC = 15, DO = P.DO, give = (pc, id, n, o) => DO.add(pc, { id, n, name: o && o.name, note: o && o.note, lb: o && o.lb, cp: o && o.cp });
  // d: { b: building, key, n: how many bundles }. Does nothing when it is sold out or they cannot pay
  S.canBuy = (pc, d) => { const q = S.at(d.b), x = q && S.stock(q, pc).find((o) => o.key === d.key), n = Math.max(1, Math.round(d.n || 1)); if (!x || x.no || x.left < n) return 'It is sold out.'; if ((pc.cp || 0) < x.price * n) return `${pc.name} does not have enough money.`; return ''; };
  DO.buy = (pc, d) => {
    if (S.canBuy(pc, d)) return; const q = S.at(d.b), n = Math.max(1, Math.round(d.n || 1)), x = S.stock(q, pc).find((o) => o.key === d.key), o = own(q), cp = x.price * n; pc.cp -= cp; o.cash = (o.cash || 0) + cp;
    if (x.own) { x.own.n -= n; if (x.own.n <= 0) { o.own = o.own.filter((z) => z !== x.own); if (!o.own.length) delete o.own; } } else count(o, x.key, n);
    if (x.id === 'own') give(pc, 'own', n, x.own); else if (G.PACKS[x.id]) for (const z of G.unpack([x.id])) give(pc, z.id, z.n * n); else give(pc, x.id, x.many * n);
  };
  // d: { b, i: which of their things, n, cp: only for a thing without a price, what the DM says it fetches }
  S.canSell = (pc, d) => { const q = S.at(d.b), it = pc.items[d.i]; if (!q || !it) return 'That is not here.'; if (it.on) return 'Take it off first.'; const cp = it.id === 'own' && it.cp == null && d.cp != null ? d.cp : S.offer(q, pc, it, Math.min(it.n, d.n || 1)); if (cp == null) return 'They do not want that here.'; if (cp < 1) return 'That is not worth a copper.'; if (cp > S.till(q)) return 'The shop does not have that much money left this week.'; return ''; };
  DO.sell = (pc, d) => {
    if (S.canSell(pc, d)) return; const q = S.at(d.b), it = pc.items[d.i], n = Math.min(it.n, Math.max(1, Math.round(d.n || 1))), dm = it.id === 'own' && it.cp == null, cp = dm ? Math.round(d.cp) : S.offer(q, pc, it, n), o = own(q); pc.cp = (pc.cp || 0) + cp; o.cash = (o.cash || 0) - cp;
    if (it.id === 'own') (o.own = o.own || []).push(JSON.parse(JSON.stringify({ key: U.uid('sh'), id: 'own', name: it.name, note: it.note, lb: it.lb, cp: Math.max(1, dm ? Math.round(cp * 2 / n) : it.cp), n }))); else { const m = G.many(it.id), k = Math.floor(n / m); if (k) count(o, it.id, -k); }
    it.n -= n; if (it.n <= 0) pc.items.splice(d.i, 1);
  };
  // d.roll: { total, crit, fumble }. Good for a day, better or worse
  DO.haggle = (pc, d) => { const q = S.at(d.b); if (!q || S.wait(q, pc)) return; const r = d.roll, o = own(q); (o.deal = o.deal || {})[pc.id] = [r.crit ? 0.8 : !r.fumble && r.total >= DC ? 0.9 : r.fumble || r.total <= DC - 5 ? 1.1 : 1, hours()]; };
  DO.bed = (pc, d) => { const q = S.at(d.b), cp = q && S.bed(q, pc); if (!cp || (pc.cp || 0) < cp) return; pc.cp -= cp; const o = own(q); o.cash = (o.cash || 0) + cp; DO.rest(pc, { long: 1 }); };
  S.bed = (q, pc) => (q.K.bed ? coin(q.K.bed * level(q) * S.deal(q, pc)) : 0);

  // ---------------------------------------------------------------- the DM's hand
  const edit = (q, f) => { const e = app().worldEd; if (e) e.checkpoint(); const d = own(q); f(d); for (const k of ['at', 'no', 'own', 'sold', 'deal']) if (d[k] && !Object.keys(d[k]).length) delete d[k]; app().changed(); };
  S.setLevel = (q, k) => edit(q, (d) => { if (k === 1) delete d.k; else d.k = k; });
  // v: { cp, left, no }
  S.setItem = (q, x, v) => edit(q, (d) => { if (x.own) { const o = d.own.find((z) => z.key === x.key); if (v.no) d.own = d.own.filter((z) => z !== o); else { o.cp = v.cp; o.n = v.left; } return; } const at = d.at = d.at || {}, no = d.no = d.no || {}; if (v.no) no[x.key] = 1; else delete no[x.key]; if (v.cp != null && v.cp !== x.price) at[x.key] = v.cp; if (v.usual) delete at[x.key]; if (v.left != null && !v.no) { const n = (shelf(q).get(x.key) || 0) - v.left; d.sold = d.sold || {}; if (n) d.sold[x.key] = n; else delete d.sold[x.key]; } });
  S.addItem = (q, o) => edit(q, (d) => { (d.own = d.own || []).push(Object.assign({ key: U.uid('sh') }, o)); });
})(window.MA);
