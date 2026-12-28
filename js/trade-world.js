/* D&D Map Builder - trade, part 3: what wars, events and lost caravans do to trade. Rules, and the "What moves its prices" list in a settlement's Market.
   Wars are read from the realms as they stand now (war-sim.js): enemies do not trade, a besieged settlement gets nothing in, hostile armies stop or seize caravans,
   and war makes iron, food and horses dearer. Events do it through two consequences of their own, which the user can edit like any other:
     trade  { goods: { category or good: % dearer (+) or cheaper (-) }, days }        purse  { pct: change of the treasury }
   A lost or very late caravan leaves the buyer short of that good, and a big loss makes it ask for help (a bounty with help: good).
   Saved: world.trade.marks [{ s: settlement id, name, icon, goods, until (hour), by: event id or '', short?: good }]. */
'use strict';
(function (MA) {
  const T = MA.Trade, U = MA.util, W = MA.War, EV = MA.Events, LK = MA.Links, G = T.GOODS, CATS = T.CATS, { h } = MA.dom;
  const hours = (w) => (w.war ? w.war.hours : 0), byId = T.byId, low = T.low, names = (l) => EV.list(l), miles = (w) => Math.max(0.05, +w.settings.milesPerCell || 5), icon = (n) => MA.icon.svg(n);

  // ---------------------------------------------------------------- wars
  const WAR = { iron: 35, food: 15, horse: 25, tools: 10, herbs: 15, fine: -10 }, SIEGE = { food: 60, iron: 25, herbs: 40, fine: -30 };
  const besieged = (w, s) => !!(w.war && w.war.sieges.some((g) => g.town === s.id)), troubled = (w) => !!w.war || W.armies(w).length > 0;
  T.foes = (w, a, b) => troubled(w) && T.ctl(w, 'foes') !== 'no' && W.relation(w, W.townSide(a), W.townSide(b)) === 'war';
  // whom a settlement is at war with: realms it has a war with, and hostile armies close by
  let seen = null;
  T.wars = (w) => {
    if (!troubled(w)) return null; const t = performance.now(), at = hours(w); if (seen && seen.w === w && seen.at === at && t - seen.t < 1500) return seen.map;
    const map = new Map(), sides = new Set(w.settlements.filter((s) => T.folk(s)).map(W.townSide)), rel = (w.war && w.war.rel) || {}, open = {}; for (const k in rel) if (rel[k] === 'war') { const [a, b] = k.split('|'); (open[a] = open[a] || []).push(b); (open[b] = open[b] || []).push(a); } const near = 60 / miles(w), live = W.armies(w).filter((m) => W.total(m) > 0 && m.status !== 'routed');
    for (const m of live) sides.add(W.sideOf(m));
    for (const s of w.settlements) { const me = W.townSide(s), foes = (open[me] || []).filter((k) => sides.has(k)).map((k) => W.sideName(w, k)), army = live.filter((m) => Math.hypot(m.x - s.x, m.y - s.y) < near && W.relation(w, me, W.sideOf(m)) === 'war'); if (foes.length || army.length) map.set(s.id, { foes, army }); }
    seen = { w, at, t, map }; return map;
  };
  const shut0 = T.shut; T.shut = (s) => { const w = MA.app && MA.app.world; return shut0(s) || !!(w && besieged(w, s)); };
  T.mood = (w) => { const r = (w.war && w.war.rel) || {}; return Object.keys(r).filter((k) => r[k] === 'war').join() + '/' + (w.war ? w.war.sieges.map((g) => g.town).join() : '') + '/' + w.settlements.filter((s) => shut0(s)).map((s) => s.id).join(); };

  // ---------------------------------------------------------------- events
  // what each event that comes with the app does: goods, days, treasury
  const EVENTS = {
    storm: [{ timber: 20, stone: 10 }, 20], flood: [{ food: 15, timber: 25, stone: 20 }, 30], drought: [{ food: 20 }, 60], snow: [{ coal: 35, food: 10, stuff: 10 }, 25], fire: [{ timber: 40, stone: 25 }, 40, -10], quake: [{ stone: 40, timber: 30 }, 40, -8],
    eruption: [{ food: 20, stone: -20 }, 40], blight: [{ food: 20 }, 40], famine: [{ food: 50, stock: 25, fine: -15 }, 45], unrest: [{ iron: 20, fine: -20 }, 15, -5], uprising: [{ iron: 30, fine: -30 }, 20, -25], raid: [{ iron: 25, stock: 20 }, 20, -10],
    dragon: [{ timber: 50, stone: 30, stock: 30 }, 45, -20], plague: [{ herbs: 100, fine: -20 }, 40, -5], birdflu: [{ chicken: 80, meat: 15 }, 40], murrain: [{ stock: 35, meat: 25, cheese: 25 }, 45], fishsick: [{ fish: 60, meat: 10 }, 45], redtide: [{ fish: 50 }, 20],
    harvest: [{ food: -20, ale: -10 }, 40, 5], festival: [{ ale: 25, fine: 15 }, 6, 8], settlers: [{ food: 8, timber: 15 }, 30, 3], pioneers: [{ tools: 20, canvas: 20 }, 15], rush: [{ gold: -20, tools: 40, food: 20 }, 60, 15],
    theft: [null, 0, -1], crops: [{ wheat: 6, veg: 6 }, 14], livestock: [{ stock: 6 }, 14], hunt: [{ hides: -12, meat: -5 }, 10], housefire: [{ timber: 6 }, 14], poached: [{ meat: -4, hides: -6 }, 7], swindle: [{ fine: -6 }, 10, -1], haunting: [{ herbs: 10 }, 14], brawl: [{ ale: 8 }, 5], feud: [{ iron: 6 }, 30], lost: [null, 0, -1], hoard: [{ gold: -5 }, 14, 6], catch: [{ fish: -25 }, 10, 2],
    wedding: [{ fine: 30, ale: 20, silver: 10 }, 10, 8], death: [{ fine: -15, iron: 10 }, 30], war: [{ iron: 15, horse: 10 }, 30], omen: [{ herbs: 12, fine: -5 }, 14],
  };
  const pct = (v) => `${v > 0 ? '+' : '−'}${Math.abs(Math.round(v))}%`, label = (k) => (k === 'stuff' ? 'cloth and materials' : k === 'ore' ? 'metals' : k === 'fine' ? 'luxuries' : k === 'food' ? 'food' : low(CATS[k] || (G[k] || { name: k }).name)), say = (g) => { const l = Object.entries(g || {}).filter(([, v]) => v); return l.length ? l.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([k, v]) => `${label(k)} ${pct(v)}`).join(', ') : 'no change'; };
  const marks = (w) => (w.trade && w.trade.marks) || [], mark = (w, m) => { const o = w.trade || (w.trade = {}); (o.marks = (o.marks || []).filter((q) => q.until > hours(w) && !(q.s === m.s && (m.by ? q.by === m.by : q.short && q.short === m.short)))).push(m); T.forget(); };
  if (EV) {
    // an event the DM started by hand always counts. The others may have to wait for the DM
    const counts = (w, e, s, x, fx) => !T.days(w) || !!e.hand || T.may(w, 'event', () => ({ kind: 'event', s: s.id, route: fx + (e.id || ''), fx, x: JSON.parse(JSON.stringify(x)), e: { id: e.id, def: e.def, name: e.name, icon: e.icon }, text: `${e.name} in ${s.name}. ${EV.FX[fx].say(x)}. Does it count?` }));
    T.kinds.event = (w, q, yes) => { const s = byId(w, q.s); if (yes && s) EV.FX[q.fx].run(w, Object.assign({}, q.e, { hand: 1 }), s, q.x); };
    EV.FX.trade = { name: 'Change prices', icon: 'coins', once: true, make: { goods: { food: 20 }, days: 20, when: 'start' }, say: (x) => `Prices: ${say(x.goods)}, for ${EV.count(Math.round(x.days || 1), 'day')}`, run: (w, e, s, x) => { if (T.folk(s) && Object.values(x.goods || {}).some(Boolean) && counts(w, e, s, x, 'trade')) mark(w, { s: s.id, name: e.name, icon: e.icon || (EV.def(w, e.def) || {}).icon || 'coins', goods: Object.assign({}, x.goods), until: hours(w) + (x.days || 1) * 24, by: e.id || 'e' + hours(w) }); } };
    EV.FX.purse = { name: 'Change the treasury', icon: 'open-treasure-chest', once: true, main: () => true, make: { pct: -10, when: 'start' }, say: (x) => `The treasury ${x.pct < 0 ? 'shrinks' : 'grows'} by ${Math.abs(Math.round(x.pct))}%`, run: (w, e, s, x) => { if (T.folk(s) && counts(w, e, s, x, 'purse')) T.pay(w, s, Math.round(T.treasury(w, s) * x.pct / 100)); } };
    for (const k in EVENTS) { const d = MA.EVENTS[k], [goods, days, gp] = EVENTS[k]; if (!d) continue; if (goods) d.fx.push({ do: 'trade', when: 'start', goods, days }); if (gp) d.fx.push({ do: 'purse', when: 'start', pct: gp }); }
    const { line, number } = MA.EventsUI.parts, ROWS = Object.keys(CATS).concat('iron', 'timber', 'stone', 'herbs', 'ale');
    MA.EventsUI.FIELDS.trade = (x) => [h('div', { class: 'ev-goods' }, [...new Set(ROWS.concat(Object.keys(x.goods || {})))].map((k) => { const name = CATS[k] || (G[k] || { name: k }).name, i = number(name, Math.round((x.goods || {})[k] || 0), -80, 200, (v) => { x.goods = x.goods || {}; if (v) x.goods[k] = v; else delete x.goods[k]; mk(); }, 5), l = h('label', {}, h('span', { html: icon(G[k] ? G[k].icon : { food: 'wheat', stock: 'cow', stuff: 'wood-pile', ore: 'ore', gem: 'gems', fine: 'mushrooms' }[k] || 'coins') }), h('em', {}, name), i, '%'), mk = () => { const v = (x.goods || {})[k] || 0; l.className = v > 0 ? 'down' : v < 0 ? 'up' : ''; }; mk(); return l; })), line('For', number('Days', x.days || 1, 1, 2000, (v) => { x.days = v; }), 'days')];
    MA.EventsUI.FIELDS.purse = (x) => [line(number('Percent', x.pct, -100, 300, (v) => { x.pct = v; }, 5), '% more or less gold in the treasury')];
    // an event the user stops takes its prices along
    const stop = EV.stop; EV.stop = function (w, id) { if (marks(w).some((m) => m.by === id)) { w.trade.marks = w.trade.marks.filter((m) => m.by !== id); T.forget(); } return stop.apply(this, arguments); };
  }

  // ---------------------------------------------------------------- what presses on the prices of a settlement now
  // [{ name, icon, goods, left (days), short }]
  T.woes = (w, s) => {
    const out = [], at = hours(w), war = T.ctl(w, 'war') !== 'no'; if (war && besieged(w, s)) out.push({ name: 'Under siege', icon: 'stone-tower', goods: SIEGE }); const v = war && T.wars(w), q = v && v.get(s.id);
    if (q) out.push({ name: q.foes.length ? `At war with ${names(q.foes.slice(0, 3))}` : `${q.army[0].name} is close by`, icon: 'crossed-swords', goods: WAR, army: !q.foes.length });
    for (const m of marks(w)) if (m.s === s.id && m.until > at) out.push({ name: m.name, icon: m.icon, goods: m.goods, left: m.until > 1e9 ? 0 : Math.ceil((m.until - at) / 24), short: m.short }); return out;
  };
  let felt = null;
  T.press = (w, s, k) => {
    const t = performance.now(), at = hours(w); if (!felt || felt.w !== w || felt.at !== at || felt.list !== marks(w) || t - felt.t > 1000) felt = { w, at, t, list: marks(w), map: new Map() }; let l = felt.map.get(s.id); if (!l) felt.map.set(s.id, (l = T.woes(w, s))); if (!l.length) return 1;
    let f = 1; for (const o of l) f *= (1 + (o.goods[G[k].cat] || 0) / 100) * (1 + (o.goods[k] || 0) / 100); return U.clamp(f, 0.4, 3);
  };
  const forget = T.forget; T.forget = () => { felt = seen = null; forget(); };

  // ---------------------------------------------------------------- lost and late caravans
  const place = (w, r) => [byId(w, r.a), byId(w, r.b)], short = (w, s, r, name, days) => mark(w, { s: s.id, name, icon: G[r.g].icon, goods: { [r.g]: 40 }, until: hours(w) + days * 24, by: '', short: r.g });
  // a caravan that is lost or late leaves a town short, unless the DM decides about shortages
  T.lost = (w, r, at, who) => { const [, b] = place(w, r); if (b && T.folk(b) && T.may(w, 'short', () => ({ kind: 'short', s: b.id, r: { a: r.a, b: r.b, g: r.g, n: r.n, buy: r.buy }, at, who, text: `${b.name} lost its ${low(G[r.g].name)} caravan. Does it run short?` }))) miss(w, r, at, who); };
  const late = (w, r) => { const b = byId(w, r.b); if (!b || marks(w).some((m) => m.s === r.b && m.short === r.g)) return; short(w, b, r, `Short of ${low(G[r.g].name)}: a caravan is late`, 20); T.say(w, G[r.g].icon, `${b.name} runs short of ${low(G[r.g].name)}, because its caravan is late.`, r.b); };
  T.kinds.short = (w, q, yes) => { if (yes && G[q.r.g]) (q.late ? late(w, q.r) : miss(w, q.r, q.at, q.who)); };
  const miss = (w, r, at, who) => {
    const [, b] = place(w, r), g = G[r.g], worth = r.n * r.buy, d = T.days(w); if (!b || !T.folk(b)) return; short(w, b, r, `Short of ${low(g.name)}: a caravan was lost`, 30); if (worth < 4000 || d.bounties.some((q) => q.by === b.id && q.help === r.g)) return;
    T.postBounty(w, { title: `help for ${b.name}, short of ${low(g.name)}`, text: `${who} took ${T.many(g, r.n)}, worth ${T.text(worth)}. ${b.name} pays more for it until somebody brings it back or finds more.`, pay: Math.round(U.clamp(worth * 0.3, 2000, 50000) / 1000) * 1000, by: b.id, x: at ? at[0] : b.x, y: at ? at[1] : b.y, help: r.g });
  };
  const relieve = (w, s, g) => { const l = marks(w), left = l.filter((m) => !(m.s === s && m.short === g)); if (left.length === l.length) return false; w.trade.marks = left; T.forget(); return true; };
  T.helped = (w, b) => relieve(w, b.by, b.help);
  T.arrived = (w, r) => { if (!relieve(w, r.b, r.g)) return; const b = byId(w, r.b), d = T.days(w); if (b) T.say(w, G[r.g].icon, `${b.name} has enough ${low(G[r.g].name)} again.`, r.b); for (const q of d.bounties.filter((x) => x.by === r.b && x.help === r.g)) T.payBounty(w, q.id, false); };

  // ---------------------------------------------------------------- armies and closed gates on the way. Returns true when the caravan has met something
  const seize = (w, id, m) => { const r = T.days(w).runs[id]; if (!r) return; T.robbed(w, id, m ? m.name : 'Soldiers'); if (m && G[r.g].cat === 'food') m.supply = W.CARRY; };
  T.kinds.seize = (w, q, yes) => { const r = T.days(w).runs[q.route]; if (!r) return; if (yes) seize(w, q.route, W.armies(w).find((m) => m.id === q.army)); else { delete r.stop; r.pass = Math.floor(hours(w)) + 72; T.say(w, 'crossed-swords', `${q.name} let the ${low(G[r.g].name)} caravan pass.`, r.b); } };
  T.gate = (w, id, r) => {
    const [a, b] = place(w, r); if (T.foes(w, a, b)) { T.say(w, 'crossed-swords', `War closed the ${low(G[r.g].name)} route from ${a.name} to ${b.name}.`, r.b); T.turnBack(w, id); return true; } if (r.stop) return false; if (besieged(w, b)) { r.stop = { why: `${b.name} is under siege`, until: hours(w) + 24 }; return true; } if (T.shut(b)) { r.stop = { why: `${b.name} lets nobody in`, until: hours(w) + 24 }; return true; } return false;
  };
  T.hazard = (w, id, r, at) => {
    const [a, b] = place(w, r); if (!troubled(w) || (r.pass && r.pass > hours(w))) return false; const P = T.path(w, r); if (!P) return false; const reach = Math.max(1.2, 12 / miles(w)), sa = W.townSide(a), sb = W.townSide(b), L = P.cum[P.cum.length - 1] * U.clamp(r.d / r.days, 0, 1);
    for (const m of W.armies(w)) {
      if (!W.total(m) || m.status === 'routed') continue; const k = W.sideOf(m); if (W.relation(w, sa, k) !== 'war' && W.relation(w, sb, k) !== 'war') continue; const d = Math.hypot(m.x - at[0], m.y - at[1]), known = !m.hidden ? m.name : 'An army';
      if (d < reach && T.rand(w) < 0.5) { if (T.days(w).mode !== 'dm') { seize(w, id, m); return true; } const q = { kind: 'seize', route: id, army: m.id, name: m.name, text: `${m.name} has stopped the ${low(G[r.g].name)} caravan from ${a.name} to ${b.name}. It carries ${T.text(r.n * r.buy)} of goods.` }; T.ask(w, q); r.stop = T.days(w).asks.includes(q) ? { why: `${known} holds it`, rob: 1 } : { why: `${known} is on the way`, until: hours(w) + 24 }; return true; }
      if (d < reach || P.pts.some((p, i) => P.cum[i] >= L && P.cum[i] < L + reach * 4 && Math.hypot(m.x - p[0], m.y - p[1]) < reach)) { r.stop = { why: `${known} is on the way`, until: hours(w) + 24 }; return true; }
    } return false;
  };
  T.daily.push((w, d, at) => {
    if (w.trade.marks) { w.trade.marks = w.trade.marks.filter((m) => m.until > at && byId(w, m.s)); if (!w.trade.marks.length) delete w.trade.marks; }
    for (const id in d.runs) { const r = d.runs[id]; if (!r.stop) continue; r.late = (r.late || 0) + 1; if (r.late === 7 && byId(w, r.b) && T.may(w, 'short', () => ({ kind: 'short', s: r.b, late: 1, r: { a: r.a, b: r.b, g: r.g }, text: `The ${low(G[r.g].name)} caravan to ${byId(w, r.b).name} is a week late. Does the town run short?` }))) late(w, r); }
    for (const q of d.bounties.filter((b) => b.help && !marks(w).some((m) => m.s === b.by && m.short === b.help))) T.payBounty(w, q.id, false);
  });
  // whoever takes a settlement empties its treasury
  W.listeners.push((type, s) => { const w = MA.app && MA.app.world; if (type !== 'capture' || !T.days(w) || !w.settlements.includes(s) || !T.folk(s)) return; const gold = Math.round(T.treasury(w, s) * (s.sacked === Math.floor(hours(w)) ? 0.7 : 0.35)); T.pay(w, s, -gold); T.forget(); T.say(w, 'crossed-swords', `${s.name} was taken, and ${T.text(Math.round(gold / 100) * 100)} left its treasury with the soldiers.`, s.id); });

  // ---------------------------------------------------------------- in the Market section
  T.boxes.push((w, s) => {
    const dm = MA.app.dmMode, l = T.woes(w, s).map((o) => (dm || !o.army ? o : Object.assign({}, o, { name: 'Danger close by' }))); if (!l.length) return null;
    return h('div', { class: 'tr-woes' }, h('h5', {}, 'What moves its prices'), l.map((o) => h('div', { class: 'tr-woe' }, h('span', { html: icon(o.icon) }), h('span', {}, h('b', {}, o.name), h('small', {}, say(o.goods) + (o.left ? `. ${EV.count(o.left, 'more day', 'more days')}` : '')))))); });
})(window.MA);
