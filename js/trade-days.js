/* D&D Map Builder - trade, part 2: caravans that travel as the days pass (rules only, see trade-ui.js for the panel and the map).
   Time is the clock of the war simulation. Nothing here exists in a world until trade is started there (T.begin).
   Saved: world.trade.days = {
     mode    'auto' (runs by itself) | 'dm' (new routes, prices, tolls and robberies wait for the DM's yes)
     pace    'normal' | 'busy', missing = 'quiet' (see T.PACES)
     runs    { route id: { a, b, g, n, buy, sell, toll, pay, days, by, d (days travelled), stop?: { why, until?, bounty?, held? } } }     prices are for one, in cp
     known   { route id: 1 } routes that have been allowed, own [{ a, b, g }] routes the DM made, bar { route id: 1 } routes the DM stopped, rest { route id: hour it can leave again }
     drift   { settlement id: { good: { f, until } } } prices that are up or down for a while
     asks    [{ id, kind: 'route' | 'price' | 'toll' | 'rob', text, ... }], log [{ h, icon, text, at? }]
     bounties [{ id, title, text, pay, by (settlement id), pack?, x?, y?, until? (when hunters are back, 'auto' only), done? }], seed, n }
   A route id is 'from>to:good'. */
'use strict';
(function (MA) {
  const T = MA.Trade, U = MA.util, W = MA.War, EV = MA.Events, FA = MA.Fauna, LK = MA.Links, G = T.GOODS;
  const days = T.days = (w) => (w && w.trade && w.trade.days) || null, hours = (w) => (w.war ? w.war.hours : 0), byId = (w, id) => w.settlements.find((s) => s.id === id);
  const rand = (w) => { const d = days(w); return U.hash2(++d.n, d.seed, 53); }, pick = (w, l) => l[Math.floor(rand(w) * l.length)], low = (t) => t.charAt(0).toLowerCase() + t.slice(1), an = (t) => (/^[aeiou]/i.test(t) ? 'an ' : 'a ') + t;
  const say = (w, icon, text, at) => { const d = days(w); d.log.push({ h: hours(w), icon, text, at }); if (d.log.length > 80) d.log.splice(0, d.log.length - 80); emit('log', d.log[d.log.length - 1]); };
  // how much happens by itself: routes = share of the settlements that get one, with the least and the most; the rest are chances for each day
  T.PACES = {
    quiet: { name: 'Quiet', about: 'A few caravans and hardly any news. No auctions or land sales unless you start or allow them.', routes: [0.2, 3, 8], price: 0.05, rob: 0.002, beasts: 0.04, toll: 0.005, spend: 0.03 },
    normal: { name: 'Normal', about: 'More caravans, prices that move, and an animal auction now and then.', routes: [0.35, 4, 15], price: 0.12, rob: 0.004, beasts: 0.08, toll: 0.02, spend: 0.1, sales: 1 },
    busy: { name: 'Busy', about: 'Something happens nearly every day.', routes: [0.6, 4, 30], price: 0.22, rob: 0.006, beasts: 0.12, toll: 0.05, spend: 0.2, sales: 1 },
  };
  const paceOf = T.paceOf = (w) => { const p = (days(w) || {}).pace; return T.PACES[p] ? p : 'quiet'; }, pace = T.pace = (w) => T.PACES[paceOf(w)], calm = (w) => paceOf(w) === 'quiet';
  T.setPace = (w, k) => { const d = days(w); if (k === 'quiet') { delete d.pace; delete d.nextSale; } else d.pace = k; T.forget(); };
  T.listeners = []; const emit = (t, x) => { for (const f of T.listeners) try { f(t, x); } catch (e) { console.error(e); } };
  T.many = (g, n) => (g.unit === 'each' ? n + ' × ' + low(g.name) : /^\d/.test(g.unit) ? (n * parseInt(g.unit, 10)).toLocaleString('en-GB') + ' ' + (g.unit.replace(/^\d+ ?/, '') || '') + ' of ' + low(g.name) : n.toLocaleString('en-GB') + ' ' + (g.unit === 'lb' ? 'lb' : g.unit + (n === 1 ? '' : 's')).replace('sq yards', 'sq yards') + ' of ' + low(g.name));

  // ---------------------------------------------------------------- routes
  const idOf = (r) => r.a + '>' + r.b + ':' + r.g, WAGON = 2000, BARGE = 12000;
  // the quickest cheap way to carry g from a to b now, or null
  const wayTo = (w, a, b, g) => T.partners(w, a).filter((p) => p.s === b).sort((x, y) => T.haul(g, x.j, x.mode) - T.haul(g, y.j, y.mode))[0] || null;
  T.route = (w, r) => {
    const a = byId(w, r.a), b = byId(w, r.b), g = G[r.g], p = a && b && g && wayTo(w, a, b, g); if (!p) return null; const A = T.market(w, a).goods[r.g], B = T.market(w, b).goods[r.g], j = p.j, boat = p.mode === 'boat';
    const buy = A ? A.price : T.std(w, r.g), sell = B ? B.price : T.std(w, r.g), year = Math.max(1, Math.min(A ? Math.max(1, A.made - A.used) : 1, B ? Math.max(1, B.used - B.made) : 1)), walks = g.cat === 'stock' && g.lb !== 4;
    const most = Math.max(1, Math.floor(walks ? 60 : g.lb > 0 ? (boat ? BARGE : WAGON * 4) / g.lb : 40)), n = r.load ? U.clamp(Math.round(r.load), 1, 1e6) : U.clamp(Math.round(Math.min(year / 8, 400000 / buy)), 1, most), wagons = boat || walks ? 1 : Math.max(1, Math.ceil(n * g.lb / WAGON)), guards = Math.min(8, Math.floor(n * buy / 40000)) + (boat ? 1 : 0), hands = walks ? 1 + Math.ceil(n / 15) : wagons;
    const pay = Math.round(j.days * (hands * 20 + guards * 40)), toll = Math.round((j.toll || 0) * 100); // hired hands get the usual 2 SP a day, guards 4
    const by = [boat ? (n * g.lb > 4000 ? 'a barge' : 'a boat') : walks ? hands + (hands === 1 ? ' drover' : ' drovers') : wagons + (wagons === 1 ? ' wagon' : ' wagons'), guards ? guards + (guards === 1 ? ' guard' : ' guards') : ''].filter(Boolean).join(' and ');
    return { id: idOf(r), a: r.a, b: r.b, g: r.g, n, buy, sell, toll, pay, days: Math.max(0.5, j.days), by, boat, legs: j.legs, year, load: r.load };
  };
  T.profit = (r) => r.n * (r.sell - r.buy) - r.toll - r.pay;
  // the trips that are worth making, best first. As many as a world of this size can show. Looking through every market is slow in a big world, so merchants
  // look again once a week, or when the roads or the settlements change. Prices are read afresh when a caravan leaves
  let found = null; T.mood = () => ''; // trade-world.js: changes when wars, sieges or closed gates do
  T.routes = (w) => {
    const net = LK.network(w), at = hours(w), n = w.settlements.length, mood = T.mood(w) + paceOf(w), [share, least, top] = pace(w).routes; if (found && found.w === w && found.mood === mood && found.net === net && found.n === n && at >= found.at && at < found.at + 168) return found.list;
    const R = T.raw(w), all = []; for (const b of w.settlements) { const M = T.market(w, b); for (const k in M.goods) { const q = M.goods[k]; if (!q.from) continue; const a = q.from.s, spare = R.at.get(a.id), v = Math.min(q.used - q.made, spare.made[k] - spare.used[k]) * q.usual; if (v > 4000) all.push([v, { a: a.id, b: b.id, g: k }]); } }
    all.sort((x, y) => y[0] - x[0]); const out = [], from = {}, to = {}, good = {}, most = U.clamp(Math.round(w.settlements.length * share), least, top);
    for (const [, c] of all) { if (out.length >= most) break; if ((from[c.a] || 0) > 3 || (to[c.b] || 0) > 2 || (good[c.g] || 0) >= Math.max(2, most / 4)) continue; const r = T.route(w, c); if (!r || T.profit(r) < 200) continue; out.push(r); from[c.a] = (from[c.a] || 0) + 1; to[c.b] = (to[c.b] || 0) + 1; good[c.g] = (good[c.g] || 0) + 1; }
    found = { w, net, n, at, mood, list: out }; return out;
  };
  // routes in use: found by the merchants and allowed, plus the DM's own
  T.active = (w) => { const d = days(w); if (!d) return []; const own = d.own.map((q) => T.route(w, q)).filter(Boolean), have = new Set(own.map((r) => r.id)); return own.concat(T.routes(w).filter((r) => !have.has(r.id) && byId(w, r.a) && byId(w, r.b))).filter((r) => !d.bar[r.id]); };

  // where a caravan is: a line on the map, worked out again when the roads change
  let ways = { net: null, docks: '', map: new Map() };
  T.path = (w, run) => { const net = LK.network(w), id = idOf(run); const docks = MA.Berths ? MA.Berths.sig(w) : ''; if (ways.net !== net || ways.docks !== docks) ways = { net, docks, map: new Map() }; if (ways.map.has(id)) return ways.map.get(id); const a = byId(w, run.a), b = byId(w, run.b), p = a && b && wayTo(w, a, b, G[run.g] || {}); let out = null; if (p) { const pts = p.mode === 'boat' && MA.Berths ? MA.Berths.way(w, p.j.legs, a, b) : LK.legPath(p.j.legs), cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); if (pts.length > 1) out = { pts, cum, boat: p.mode === 'boat' }; } ways.map.set(id, out); return out; };
  T.at = (w, run) => { const P = T.path(w, run); if (!P) { const a = byId(w, run.a); return a ? [a.x, a.y] : null; } const L = P.cum[P.cum.length - 1] * U.clamp(run.d / run.days, 0, 1); let i = 1; while (i < P.cum.length - 1 && P.cum[i] < L) i++; const s = P.cum[i] - P.cum[i - 1] || 1, f = U.clamp((L - P.cum[i - 1]) / s, 0, 1); return [P.pts[i - 1][0] + (P.pts[i][0] - P.pts[i - 1][0]) * f, P.pts[i - 1][1] + (P.pts[i][1] - P.pts[i - 1][1]) * f]; };

  // ---------------------------------------------------------------- caravans
  const names = (w, r) => [byId(w, r.a), byId(w, r.b)].map((s) => (s ? s.name : 'a lost place'));
  const start = (w, r, d0) => { const d = days(w); d.known[r.id] = 1; delete d.rest[r.id]; d.runs[r.id] = { a: r.a, b: r.b, g: r.g, n: r.n, buy: r.buy, sell: r.sell, toll: r.toll, pay: r.pay, days: +r.days.toFixed(2), by: r.by, d: d0 || 0 }; if (!d0) T.pay(w, byId(w, r.a), r.n * r.buy * 0.05); }; // a place earns a twentieth of what is bought or sold in it
  const end = (w, id, rest) => { const d = days(w); delete d.runs[id]; d.rest[id] = hours(w) + rest * 24; };
  const arrive = (w, id) => { const r = days(w).runs[id], [A, B] = names(w, r), p = T.profit(r), b = byId(w, r.b); if (b) T.pay(w, b, r.n * r.sell * 0.05 + (+b.toll || 0) * 100); if (!calm(w) || days(w).own.some((o) => idOf(o) === id) || r.hand) say(w, G[r.g].icon, `${T.many(G[r.g], r.n)} from ${A} sold in ${B} for ${T.text(r.n * r.sell)}, ${p >= 0 ? 'a profit' : 'a loss'} of ${T.text(Math.abs(p))}.`, r.b); end(w, id, Math.max(1, r.days * 0.5)); T.arrived(w, r); };
  T.lost = T.arrived = () => {}; T.gate = T.hazard = () => false; T.risk = () => 1; // trade-world.js and trade-spend.js: what a lost caravan leads to, what armies do to one, and how likely robbers are
  T.robbed = (w, id, who) => { const r = days(w).runs[id]; if (!r) return; const at = T.at(w, r); const [A, B] = names(w, r); say(w, 'robber', `${who || 'Bandits'} robbed the ${low(G[r.g].name)} caravan from ${A} to ${B}. ${T.text(r.n * r.buy)} of goods lost.`, r.b); end(w, id, 6); T.lost(w, r, at, who || 'Bandits'); };
  T.turnBack = (w, id) => { const r = days(w).runs[id]; if (!r) return; say(w, G[r.g].icon, `The ${low(G[r.g].name)} caravan went back to ${names(w, r)[0]}.`, r.a); end(w, id, 3); };
  T.hold = (w, id) => { const r = days(w).runs[id]; if (!r) return; if (r.stop) delete r.stop; else r.stop = { why: 'Held here', held: 1 }; };
  T.bar = (w, id, on) => { const d = days(w); if (on) { d.bar[id] = 1; delete d.runs[id]; } else { delete d.bar[id]; d.known[id] = 1; } };
  T.addRoute = (w, q) => { const d = days(w), r = T.route(w, q); if (!r) return null; delete d.bar[r.id]; d.own = d.own.filter((o) => idOf(o) !== r.id); d.own.push(Object.assign({ a: q.a, b: q.b, g: q.g }, q.load ? { load: q.load } : {})); if (!d.runs[r.id]) start(w, r); return r; };
  T.dropRoute = (w, id) => { const d = days(w); d.own = d.own.filter((o) => idOf(o) !== id); T.bar(w, id, true); };

  T.begin = (w, k) => { const o = w.trade || (w.trade = {}); if (o.days) return; const d = o.days = { mode: 'auto', runs: {}, known: {}, own: [], bar: {}, rest: {}, drift: {}, asks: [], log: [], bounties: [], seed: (Math.random() * 1e6) | 0, n: 0 }; if (k && k !== 'quiet') d.pace = k; W.state(w); for (const r of T.routes(w)) { d.known[r.id] = 1; start(w, r, 0.05 + rand(w) * 0.8 * r.days); } say(w, 'coins', `Trade begins. ${Object.keys(d.runs).length} caravans are on their way.`); };

  // ---------------------------------------------------------------- prices that move by themselves
  T.drift = (w, s, k) => { const q = ((days(w) || {}).drift || {})[s.id], x = q && q[k]; return x && x.until > hours(w) ? x.f : 1; };
  const WHY = { food: [['had a poor season', 1.2], ['lost part of its stores to rats', 1.15], ['had more than it could store', 0.82], ['had a fine season', 0.85]], stock: [['has sickness in its pens', 1.2], ['had many young this year', 0.85]], stuff: [['has too few hands for the work', 1.15], ['has full storehouses', 0.85]], ore: [['had a tunnel fall in', 1.25], ['struck a rich vein', 0.8]], gem: [['found fewer stones than hoped', 1.2], ['had a lucky find', 0.85]], fine: [['had fewer traders than usual', 1.2], ['had more traders than usual', 0.82]] };
  const setDrift = (w, a) => { const d = days(w), q = d.drift[a.s] = d.drift[a.s] || {}; q[a.g] = { f: a.f, until: hours(w) + a.long * 24 }; T.forget(); };

  // ---------------------------------------------------------------- questions for the DM
  T.kinds = {}; // kinds of questions from other files: { kind: (w, question, yes) }
  T.ruled = () => false; T.ctl = () => 'yes'; // trade-dm.js: the DM said in advance what happens, and who controls a part of trade: 'yes' (automatic) | 'ask' | 'no' (only the DM)
  // may this happen now? If the DM wants to be asked, the question is put, and T.kinds does it on a yes
  T.may = (w, k, q) => { const v = T.ctl(w, k); if (v === 'ask') T.ask(w, q()); return v === 'yes'; };
  const ask = T.ask = (w, q) => { const d = days(w); if (T.ruled(w, q)) return; if (d.asks.length >= 10 || d.asks.filter((a) => a.kind === q.kind).length >= 3 || d.asks.some((a) => a.kind === q.kind && a.s === q.s && a.route === q.route)) return; q.id = 'q' + (++d.n); d.asks.push(q); emit('ask', q); };
  T.answer = (w, id, yes) => {
    const d = days(w), i = d.asks.findIndex((q) => q.id === id); if (i < 0) return; const q = d.asks.splice(i, 1)[0], s = q.s && byId(w, q.s), g = G[q.g];
    if (q.kind === 'route') { const [A, B] = names(w, q); if (yes) { const r = T.route(w, q); if (r) { start(w, r); say(w, g.icon, `A new ${low(g.name)} route opened from ${A} to ${B}.`, q.b); } } else { d.bar[q.route] = 1; say(w, g.icon, `No ${low(g.name)} will go from ${A} to ${B}.`, q.b); } }
    if (q.kind === 'price' && s) { if (yes) { setDrift(w, q); say(w, g.icon, `${g.name} got ${q.f > 1 ? 'dearer' : 'cheaper'} in ${s.name}: it ${q.why}.`, q.s); } else say(w, g.icon, `${s.name} kept its price for ${low(g.name)}.`, q.s); }
    if (q.kind === 'toll' && s && yes) { s.toll = q.toll; LK.forget(); T.forget(); say(w, 'coins', `${s.name} now asks ${q.toll} GP at its gate.`, q.s); }
    if (T.kinds[q.kind]) { T.kinds[q.kind](w, q, yes); return; }
    if (q.kind === 'rob') { if (yes) T.robbed(w, q.route); else { const r = d.runs[q.route]; if (r) { delete r.stop; say(w, 'crossed-swords', `The guards drove off the bandits on the road to ${names(w, r)[1]}.`, r.b); } } }
  };
  T.setMode = (w, m) => { const d = days(w); d.mode = m; if (m === 'auto') { for (const q of d.asks.slice()) T.answer(w, q.id, /^(route|price|buy|depart|short|event|hunt|sale)$/.test(q.kind)); for (const b of d.bounties) if (!b.done && !b.until) b.until = hours(w) + 24 * (3 + rand(w) * 5); } };

  T.kinds.depart = (w, q, yes) => { const d = days(w), r = yes && !d.runs[q.route] && T.route(w, q); if (r) start(w, r); else d.rest[q.route] = hours(w) + 240; };
  T.kinds.hunt = (w, q, yes) => { const b = days(w).bounties.find((x) => x.id === q.route); if (b) { if (yes) T.payBounty(w, b.id, true); else b.until = hours(w) + 240; } };

  // ---------------------------------------------------------------- bounties
  const RATE = [0, 20, 30, 60]; // gold for each animal, by how dangerous it is: 150 GP for a pack of five wolves
  T.postBounty = (w, b) => { const d = days(w); b.id = 'b' + (++d.n); b.until = hours(w) + 24 * (3 + rand(w) * 5); d.bounties.push(b); const s = byId(w, b.by); say(w, 'crossed-swords', `${s ? s.name : 'Somebody'} offers ${T.text(b.pay)}: ${b.title}.`, b.by); return b; };
  T.payBounty = (w, id, paid) => {
    const d = days(w), b = d.bounties.find((q) => q.id === id); if (!b) return; d.bounties = d.bounties.filter((q) => q !== b); const s = byId(w, b.by); for (const k in d.runs) if (d.runs[k].stop && d.runs[k].stop.bounty === id) delete d.runs[k].stop; if (!paid) return;
    if (s) T.pay(w, s, -b.pay); if (b.pack && w.fauna && w.fauna.packs) w.fauna.packs = w.fauna.packs.filter((p) => p.id !== b.pack || p.lock); say(w, 'crossed-swords', `${s ? s.name : 'Somebody'} paid ${T.text(b.pay)}: ${b.title}. ${b.pack ? 'The way is open again.' : ''}`.trim(), b.by); if (b.help) T.helped(w, b); emit('paid', b);
  };
  const beasts = (w, id, run, at) => {
    const d = days(w), P = T.path(w, run), near = FA.on(w) && !w.fauna.noRaids && P ? w.fauna.packs.filter((p) => { const q = FA.kind(w, p.kind); return q && q.danger >= 2 && !!q.water === !!P.boat && !p.hidden && Math.hypot(p.x - at[0], p.y - at[1]) < 5; }) : []; if (!near.length || run.tame || rand(w) > pace(w).beasts) return;
    const p = near[0], k = FA.kind(w, p.kind), [A, B] = names(w, run); if (T.may(w, 'beasts', () => ({ kind: 'beasts', route: id, pack: p.id, text: `${k.many || k.name} are close to the ${low(G[run.g].name)} caravan from ${A} to ${B}. Do they stop it?` }))) block(w, run, p);
  };
  T.kinds.beasts = (w, q, yes) => { const run = days(w).runs[q.route], p = ((w.fauna && w.fauna.packs) || []).find((x) => x.id === q.pack); if (!run) return; if (yes && p) block(w, run, p); else run.tame = 1; };
  const block = (w, run, p) => {
    const d = days(w), P = T.path(w, run) || {}, q = FA.kind(w, p.kind), n = Math.max(1, Math.round(p.n)), old = d.bounties.find((b) => b.pack === p.id), many = (n === 1 ? q.one || q.name : q.many) || 'beasts', [A, B] = names(w, run), pays = [byId(w, run.a), byId(w, run.b)].sort((x, y) => Math.hypot(x.x - p.x, x.y - p.y) - Math.hypot(y.x - p.x, y.y - p.y))[0];
    const b = old || T.postBounty(w, { title: `${n === 1 ? 'a' + (/^[aeiou]/i.test(many) ? 'n ' : ' ') : n + ' '}${low(many)} between ${A} and ${B}`, text: `They stop every caravan that comes past.`, pay: U.clamp(n * RATE[Math.min(3, q.danger)], 50, 1500) * 100, by: pays.id, pack: p.id, x: p.x, y: p.y }); run.stop = { why: `${n === 1 ? (/^[aeiou]/i.test(many) ? 'An ' : 'A ') + low(many) : many.charAt(0).toUpperCase() + many.slice(1)} on the ${P.boat ? 'water' : 'road'}`, bounty: b.id };
  };

  // ---------------------------------------------------------------- as time passes
  const WEATHER = /storm|snow|flood|dust|ash/;
  T.daily = []; T.helped = () => {}; T.say = say; T.rand = rand; T.pick = pick; T.low = low; T.byId = byId; T.idOf = idOf; T.endRun = end; T.startRun = start; T.arriveNow = arrive;
  const daily = (w) => {
    const d = days(w), h = hours(w), dm = d.mode === 'dm'; for (const s in d.drift) { for (const k in d.drift[s]) if (d.drift[s][k].until <= h) delete d.drift[s][k]; if (!Object.keys(d.drift[s]).length) delete d.drift[s]; } T.forget();
    for (const id of Object.keys(d.runs)) {
      const r = d.runs[id]; if (!byId(w, r.a) || !byId(w, r.b) || !G[r.g]) { delete d.runs[id]; continue; } if (T.gate(w, id, r)) continue; const P = T.path(w, r); if (!P) { if (!r.stop) r.stop = { why: 'The way is closed', shut: 1 }; continue; } if (r.stop && r.stop.shut) delete r.stop; if (r.stop) continue;
      const at = T.at(w, r), storm = EV && EV.read(w).active.find((e) => e.where === 'area' && WEATHER.test(e.look || '') && Math.hypot(e.x - at[0], e.y - at[1]) < (e.r || 0)); if (storm) { r.stop = { why: 'Waiting out ' + EV.the(storm.name), until: h + 24 }; continue; }
      if (T.hazard(w, id, r, at)) continue; beasts(w, id, r, at); if (r.stop) continue; if (r.d > 0.3 && rand(w) < pace(w).rob * T.risk(w, r)) { if (!dm) T.robbed(w, id); else { r.stop = { why: 'Bandits on the road', rob: 1 }; const [A, B] = names(w, r); ask(w, { kind: 'rob', route: id, text: `Bandits have stopped the ${low(G[r.g].name)} caravan from ${A} to ${B}. It carries ${T.text(r.n * r.buy)} of goods.` }); if (!d.asks.some((q) => q.route === id && q.kind === 'rob')) delete r.stop; } }
    }
    for (const b of d.bounties.slice()) { if (b.quest) continue; /* a player character is on it: quests.js */ const s = byId(w, b.by); if (!s) T.payBounty(w, b.id, false); else if (T.ctl(w, 'hunt') !== 'no' && !b.until) b.until = h + 24 * (3 + rand(w) * 5); else if (b.until <= h && T.treasury(w, s) >= b.pay && T.may(w, 'hunt', () => ({ kind: 'hunt', route: b.id, text: `Hunters say it is done: ${b.title}. ${s.name} would pay ${T.text(b.pay)}.` }))) T.payBounty(w, b.id, true); else if (b.pack && !(w.fauna && w.fauna.packs || []).some((p) => p.id === b.pack)) T.payBounty(w, b.id, false); }
    for (const f of T.daily) f(w, d, h, dm);
    let fresh = 0; for (const q0 of T.active(w)) { if (d.runs[q0.id] || d.rest[q0.id] > h) continue; const r = T.route(w, q0); if (!r) continue; const mine = d.own.some((q) => idOf(q) === r.id); if (mine) start(w, r); else if (d.known[r.id]) { if (T.may(w, 'depart', () => { const [A, B] = names(w, r); return { kind: 'depart', route: r.id, a: r.a, b: r.b, g: r.g, text: `The ${low(G[r.g].name)} caravan from ${A} to ${B} is loaded. It should earn about ${T.text(T.profit(r))}.` }; })) start(w, r); } else if (fresh++ < 1) { if (!dm) { start(w, r); const [A, B] = names(w, r); if (!calm(w)) say(w, G[r.g].icon, `Merchants opened ${an(low(G[r.g].name))} route from ${A} to ${B}.`, r.b); } else { const [A, B] = names(w, r); ask(w, { kind: 'route', route: r.id, a: r.a, b: r.b, g: r.g, text: `${A} wants to sell ${low(G[r.g].name)} to ${B}. It should earn about ${T.text(T.profit(r))} a trip.` }); } } }
    for (const id in d.rest) if (d.rest[id] < h - 240) delete d.rest[id];
    const live = w.settlements.filter((s) => T.folk(s)); if (live.length && rand(w) < pace(w).price) { const s = pick(w, live), M = T.market(w, s), keys = M.sells.slice(0, 6); if (keys.length) { const g = pick(w, keys), [why, f] = pick(w, WHY[G[g].cat]), q = { kind: 'price', s: s.id, g, f, why, long: 15 + Math.round(rand(w) * 15) }; if (T.drift(w, s, g) === 1 && !M.goods[g].set) { if (dm) ask(w, Object.assign(q, { text: `${s.name} ${why} and wants to ${f > 1 ? 'raise' : 'lower'} its ${low(G[g].name)} from ${T.text(M.goods[g].price)} to about ${T.text(T.round(M.goods[g].price * f))}.` })); else { setDrift(w, q); say(w, G[g].icon, `${G[g].name} got ${f > 1 ? 'dearer' : 'cheaper'} in ${s.name}: it ${why}.`, s.id); } } } }
    if (dm && live.length && rand(w) < pace(w).toll) { const s = pick(w, live.filter((q) => T.folk(q) > 1000 && !+q.toll)); if (s) { const toll = 1 + Math.floor(rand(w) * 5); ask(w, { kind: 'toll', s: s.id, toll, text: `${s.name} wants to ask everybody at its gate for ${toll} GP.` }); } }
  };
  const hourly = (w) => { const d = days(w); if (!d) return; const h = hours(w); for (const id of Object.keys(d.runs)) { const r = d.runs[id]; if (r.stop) { if (r.stop.until && r.stop.until <= h) delete r.stop; else continue; } r.d = +(r.d + 1 / 24).toFixed(4); if (r.d >= r.days) arrive(w, id); } if (Math.floor(h + 0.01) % 24 === 7) daily(w); };
  W.listeners.push((type, w) => { if (type === 'hour') try { hourly(w); } catch (e) { console.error(e); } });
})(window.MA);
