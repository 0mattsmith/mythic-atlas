/* D&D Map Builder - trade, part 8: the DM's own hand. Everything here is optional: trade goes on without it.
   The DM tab of the Trade panel says which things ask first, and lets the DM send caravans, cause shortages, move gold and forbid trade.
   Saved: world.trade.days.rules { part of trade (T.RULES): 'yes' (automatic) | 'ask' | 'no' (only the DM) }, only what differs from "DM in charge", only used in that mode; mix = the rules kept while another mode is on
          world.trade.days.sales: 1 = animal auctions happen, 0 = only the DM holds them, missing = by how busy trade is
          world.trade.days.bans [{ id, a, b, why }]   a and b: a settlement id, 'side:' + key of a realm, or '*' (everybody, b only)
          world.trade.marks entries with id 'm...' are the DM's own shortages and gluts; until FOREVER = until the DM ends it
          own routes may have load (how much a caravan takes); runs may have extra (guards the DM added) and hand: 1 = sent by the DM */
'use strict';
(function (MA) {
  const T = MA.Trade, W = MA.War, UI = MA.ui, P = MA.TradeUI, G = T.GOODS, CATS = T.CATS, { h } = MA.dom, FOREVER = 1e12;
  const app = () => MA.app, world = () => app().world, byId = T.byId, low = T.low, hours = (w) => (w.war ? w.war.hours : 0), cap = (t) => t.charAt(0).toUpperCase() + t.slice(1), parts = () => MA.EventsUI.parts;

  // ---------------------------------------------------------------- who controls what
  // part: [name, group, what it is, kinds of questions, what it is with the DM in charge (missing = ask), 1 = it cannot ask]
  const RULES = T.RULES = {
    route: ['New trade routes', 'Caravans', 'Merchants find a new place to sell to', ['route']],
    depart: ['Caravans leaving', 'Caravans', 'A caravan sets off again on a known route. Your own routes always run', ['depart'], 'yes'],
    rob: ['Robbers and thieves', 'Caravans', 'They rob caravans and convoys, and steal prize animals', ['rob', 'convoy', 'thieves']],
    beasts: ['Beasts on the road', 'Caravans', 'Wild packs stop a caravan, and a bounty is offered', ['beasts'], 'yes'],
    seize: ['Soldiers taking goods', 'Caravans', 'Hostile armies seize caravans that come close', ['seize']],
    foes: ['Enemies stop trading', 'Caravans', 'Realms at war send each other no caravans', [], 'yes', 1],
    price: ['Price changes', 'Prices', 'A good or a bad season makes something cheaper or dearer', ['price']],
    short: ['Shortages', 'Prices', 'A lost or late caravan leaves a town short, and it asks for help', ['short'], 'yes'],
    event: ['Events', 'Prices', 'Storms, festivals and the like change prices and treasuries', ['event'], 'yes'],
    war: ['War prices', 'Prices', 'War and sieges make iron, food and horses dearer', [], 'yes', 1],
    tax: ['Weekly taxes', 'Gold', 'Two copper from everybody, each week', [], 'yes', 1],
    buy: ['Towns spending', 'Gold', 'Towns pay for guards, farms and more', ['buy']],
    toll: ['Tolls at gates', 'Gold', 'Towns start to ask for a toll', ['toll']],
    hunt: ['Hunters and bounties', 'Gold', 'Hunters finish a bounty and are paid', ['hunt'], 'no'],
    sale: ['Animal auctions', 'Auctions and land', 'Towns bid for breeding animals', ['sale'], 'yes'],
    land: ['Land sales', 'Auctions and land', 'Towns bid for land, and may found sub-towns', ['land']],
    stock: ['Lives of prize animals', 'Auctions and land', 'They cost feed, fall ill and die of old age', [], 'yes', 1],
    sellsub: ['Selling a sub-town', 'Auctions and land', 'A town short of gold sells one', ['sellsub']],
    convoy: ['Convoys', 'Auctions and land', 'Sub-towns send their gold and goods home', [], 'yes', 1],
    help: ['Help for sub-towns', 'Auctions and land', 'A parent town sends gold to a neglected one', ['help']],
    break: ['Sub-towns leaving', 'Auctions and land', 'A neglected one goes its own way', ['break']],
    find: ['Surprise finds', 'Auctions and land', 'Something hidden turns up on the land', ['find']],
  };
  const KEYS = Object.keys(RULES), QUIET = /^(route|price|toll|buy|rob|help|break|sellsub|find)$/, groupOf = (kind) => KEYS.find((k) => RULES[k][3].includes(kind)); // QUIET: when only the DM decides, these need no more than not happening
  const AUTO = (k) => (k === 'toll' ? 'no' : 'yes'), usual = (k) => RULES[k][4] || 'ask', asks = { land: 'landBuy', sale: 'sales' }; // trade by itself never touches the tolls. Land and animal sales can be off by themselves too: days.landBuy and days.sales
  T.ctl = (w, k) => { const d = T.days(w); if (!d || !RULES[k]) return 'yes'; if (asks[k] && !(d[asks[k]] == null ? T.pace(w).sales : d[asks[k]])) return 'no'; return d.mode === 'dm' ? (d.rules || {})[k] || usual(k) : AUTO(k); };
  T.ruled = (w, q) => {
    const d = T.days(w), k = groupOf(q.kind), v = d.mode === 'dm' && k ? T.ctl(w, k) : 'ask'; if (v === 'ask') return false; if (v === 'no' && QUIET.test(q.kind)) return true;
    q.id = 'q' + (++d.n); d.asks.push(q); T.answer(w, q.id, v === 'yes'); return true;
  };
  const put = (d, k, v) => { const r = d.rules || (d.rules = {}); if (v === usual(k)) delete r[k]; else r[k] = v; if (!Object.keys(r).length) delete d.rules; };
  // questions of this kind that are waiting are settled the same way
  const settle = (w, k, v) => { const d = T.days(w); if (v === 'ask') return; for (const q of d.asks.filter((x) => RULES[k][3].includes(x.kind))) { if (v === 'no' && QUIET.test(q.kind)) { d.asks = d.asks.filter((x) => x !== q); const r = q.kind === 'rob' && d.runs[q.route]; if (r) delete r.stop; } else T.answer(w, q.id, v === 'yes'); } };
  T.setRule = (w, k, v) => {
    const d = T.days(w); if (v === 'ask' && RULES[k][5]) return; if (d.mode !== 'dm') { d.mode = 'dm'; delete d.rules; for (const q of KEYS) put(d, q, AUTO(q)); }
    if (k === 'land') T.setLand(w, v !== 'no'); if (k === 'sale') { d.sales = v === 'no' ? 0 : 1; if (v === 'no') delete d.nextSale; } if (!(asks[k] && v === 'no')) put(d, k, v); settle(w, k, v); T.forget();
    if (KEYS.every((q) => T.ctl(w, q) === AUTO(q) || (asks[q] && T.ctl(w, q) === 'no'))) setMode(w, 'auto');
  };
  T.setAll = (w, v) => { for (const k of KEYS) T.setRule(w, k, v === 'ask' && RULES[k][5] ? 'yes' : v); };
  // which of the three it is now. The DM's own mix is kept while another is chosen
  T.modeOf = (w) => { const d = T.days(w); return d.mode !== 'dm' ? 'auto' : d.rules ? 'mix' : 'dm'; };
  const setMode = T.setMode; T.setMode = (w, m) => { const d = T.days(w); if (d.rules) d.mix = d.rules; delete d.rules; if (m === 'mix') { if (d.mix) d.rules = d.mix; m = 'dm'; } setMode(w, m); T.forget(); };

  // ---------------------------------------------------------------- trade that is forbidden
  const is = (x, s) => x === '*' || x === s.id || (x.startsWith('side:') && x.slice(5) === W.townSide(s));
  T.banned = (w, a, b) => { const l = (T.days(w) || {}).bans; return !!l && l.some((q) => (is(q.a, a) && is(q.b, b)) || (is(q.a, b) && is(q.b, a))); };
  const nameOf = T.sideText = (w, x) => { if (x === '*') return 'everybody'; if (x.startsWith('side:')) return W.sideName(w, x.slice(5)); const s = byId(w, x); return s ? s.name || 'Unnamed' : 'a lost place'; };
  T.ban = (w, q) => { const d = T.days(w); q.id = 'x' + (++d.n); (d.bans = d.bans || []).push(q); T.forget(); T.say(w, 'coins', `${cap(nameOf(w, q.a))} may no longer trade with ${q.b === '*' ? 'anybody' : nameOf(w, q.b)}${q.why ? `: ${q.why}` : ''}.`, byId(w, q.a) ? q.a : undefined); for (const id of Object.keys(d.runs)) T.gate(w, id, d.runs[id]); };
  T.unban = (w, id) => { const d = T.days(w), q = (d.bans || []).find((x) => x.id === id); if (!q) return; d.bans = d.bans.filter((x) => x !== q); if (!d.bans.length) delete d.bans; T.forget(); T.say(w, 'coins', `${cap(nameOf(w, q.a))} may trade with ${nameOf(w, q.b)} again.`, byId(w, q.a) ? q.a : undefined); };
  const gate = T.gate; T.gate = (w, id, r) => { const a = byId(w, r.a), b = byId(w, r.b); if (a && b && T.banned(w, a, b)) { T.say(w, G[r.g].icon, `${b.name} no longer lets in the ${low(G[r.g].name)} caravan from ${a.name}.`, r.b); T.turnBack(w, id); return true; } return gate(w, id, r); };

  // ---------------------------------------------------------------- shortages and gluts
  const mine = (w) => ((w.trade && w.trade.marks) || []).filter((m) => m.id && m.until > hours(w));
  const what = (k) => (k === '*' ? 'everything' : CATS[k] ? low(CATS[k]) : low((G[k] || { name: 'goods' }).name));
  T.cause = (w, s, k, pct, days, why) => {
    const d = T.days(w), id = 'm' + (++d.n), more = pct < 0, goods = {}; for (const c of k === '*' ? Object.keys(CATS) : [k]) goods[c] = pct; const name = why || (more ? `Plenty of ${what(k)}` : `Short of ${what(k)}`);
    const o = w.trade; o.marks = (o.marks || []).concat({ id, by: id, s: s.id, name, icon: G[k] ? G[k].icon : 'coins', goods, until: days ? hours(w) + days * 24 : FOREVER }); T.forget(); T.say(w, G[k] ? G[k].icon : 'coins', `${s.name} ${more ? 'has plenty' : 'runs short'} of ${what(k)}${why ? `: ${why}` : ''}.`, s.id); return id;
  };
  T.endCause = (w, id) => { const m = mine(w).find((q) => q.id === id), s = m && byId(w, m.s); if (!m) return; w.trade.marks = w.trade.marks.filter((q) => q !== m); if (!w.trade.marks.length) delete w.trade.marks; T.forget(); if (s) T.say(w, 'coins', `Prices in ${s.name} go back to normal.`, s.id); };
  // merchants look for routes again as soon as one of these changes
  const mood = T.mood; T.mood = (w) => mood(w) + T.ctl(w, 'foes') + T.ctl(w, 'war') + '/' + mine(w).map((m) => m.id).join() + '/' + ((T.days(w) || {}).bans || []).map((q) => q.id).join();

  // ---------------------------------------------------------------- gold
  // from or to may be null: the gold comes from outside, or leaves for good. Returns what could not be done, or nothing
  T.moveGold = (w, from, to, cp, why) => {
    const purse = (s) => { const p = T.parentOf(w, s); return p && T.treasury(w, p) === T.treasury(w, s) ? p : s; }; if (from && to && purse(from) === purse(to)) return `${from.name} and ${to.name} share one treasury`;
    if (from) { const have = T.treasury(w, from); if (have <= 0) return `${from.name} has no gold`; cp = Math.min(cp, have); T.pay(w, from, -cp); } if (to) T.pay(w, to, cp); T.forget(); const y = why ? `: ${why}` : '';
    T.say(w, 'coins', from && to ? `${from.name} gave ${T.text(cp)} to ${to.name}${y}.` : to ? `${to.name} received ${T.text(cp)}${y}.` : `${from.name} lost ${T.text(cp)}${y}.`, (to || from).id); return '';
  };

  // ---------------------------------------------------------------- caravans
  T.sendOnce = (w, q) => { const d = T.days(w), r = T.route(w, q); if (!r || d.runs[r.id]) return null; const known = d.known[r.id]; T.startRun(w, r); d.runs[r.id].hand = 1; if (!known) delete d.known[r.id]; T.say(w, G[r.g].icon, `${cap(r.by)} left ${byId(w, r.a).name} for ${byId(w, r.b).name} with ${T.many(G[r.g], r.n)}.`, r.a); return r; };
  const risk = T.risk; T.risk = (w, r) => risk(w, r) * Math.pow(0.7, (r.extra || 0) / 2);
  T.moreGuards = (w, id) => { const r = T.days(w).runs[id]; if (!r) return; r.extra = (r.extra || 0) + 2; r.pay += Math.round(Math.max(1, r.days - r.d) * 80); }; // 4 SP a day for each, until it arrives
  T.setLeft = (w, id, left) => { const r = T.days(w).runs[id]; if (!r) return; left = Math.max(0.05, left); if (left <= r.days) r.d = +(r.days - left).toFixed(4); else { const f = r.d / r.days; r.days = +(left / Math.max(0.05, 1 - f)).toFixed(2); r.d = +(r.days - left).toFixed(4); } }; // later than planned: the whole trip gets slower, and the caravan stays where it is

  // ---------------------------------------------------------------- the DM tab
  const edit = (fn) => P.edit(fn), clicks = P.clicks, again = () => P.refresh(true), fld = (n, e) => h('label', { class: 'fld' }, h('span', {}, n), e), pickOf = (n, o, v, on) => fld(n, parts().select(n, o, v, on));
  const sorted = (l) => l.sort((x, y) => x[1].localeCompare(y[1])), places = (w) => sorted(w.settlements.filter((s) => T.folk(s)).map((s) => [s.id, s.name || 'Unnamed']));
  const realms = (w) => sorted([...new Set(w.settlements.filter((s) => T.folk(s) && s.owner).map(W.townSide))].map((k) => ['side:' + k, W.sideName(w, k)]));
  const buttons = (go) => h('div', { class: 'btn-row' }, go, clicks('Cancel', () => { P.hand = null; again(); })), done = () => { P.hand = null; again(); };
  const FORMS = {
    market: (w, f) => {
      const live = places(w); if (!byId(w, f.s)) f.s = live[0][0]; f.k = f.k || 'food'; f.up = f.up || '35'; f.long = f.long || '30'; const M = T.market(w, byId(w, f.s)), goods = sorted(Object.keys(M.goods).map((k) => [k, G[k].name]));
      if (G[f.k] && !M.goods[f.k]) f.k = 'food';
      return h('div', { class: 'tr-form' }, h('b', {}, 'A shortage, or plenty'), pickOf('Where', live, f.s, (v) => { f.s = v; again(); }), pickOf('Of what', [['*', 'Everything']].concat(Object.entries(CATS), { group: 'One kind of goods', items: goods }), f.k, (v) => { f.k = v; }), pickOf('How bad, or how good', [{ group: 'Shortage', items: [['15', 'A little short: up to 15% dearer'], ['35', 'Short: up to 35% dearer'], ['80', 'Desperate: up to 80% dearer']] }, { group: 'Plenty', items: [['-12', 'A little extra: up to 12% cheaper'], ['-30', 'Plenty: up to 30% cheaper'], ['-50', 'Far too much: up to 50% cheaper']] }], f.up, (v) => { f.up = v; }), pickOf('For how long', [['7', 'A week'], ['30', 'A month'], ['90', 'Three months'], ['0', 'Until I end it']], f.long, (v) => { f.long = v; }),
        fld('Why (players can see this)', parts().text('Why', f.why, (v) => { f.why = v; }, 'e.g. The granary burned down')), buttons(clicks('Make it so', () => { edit((v) => T.cause(v, byId(v, f.s), f.k, +f.up, +f.long, (f.why || '').trim())); done(); }, { primary: true })));
    },
    gold: (w, f) => {
      const live = places(w); f.cp = f.cp == null ? 10000 : f.cp; f.a = f.a || ''; f.b = f.b == null ? live[0][0] : f.b; const a = byId(w, f.a), b = byId(w, f.b), note = [a, b].filter(Boolean).map((s) => `${s.name} has ${T.text(T.treasury(w, s))}.`).join(' ');
      return h('div', { class: 'tr-form' }, h('b', {}, 'Give, take or move gold'), pickOf('From', [['', 'Nobody: it is new gold']].concat(live), f.a, (v) => { f.a = v; again(); }), pickOf('To', [['', 'Nobody: it is gone']].concat(live), f.b, (v) => { f.b = v; again(); }), h('div', { class: 'fld' }, h('span', {}, 'How much'), T.field('How much', f.cp, (v) => { f.cp = v; })), fld('Why', parts().text('Why', f.why, (v) => { f.why = v; }, 'e.g. A gift from the crown')), note ? h('p', { class: 'hint' }, P.rich(note)) : null,
        buttons(clicks('Do it', () => { if (!(f.cp > 0)) { MA.dom.toast('Write in how much gold first.'); return; } const A = byId(world(), f.a), B = byId(world(), f.b); let no = ''; edit((v) => { no = T.moveGold(v, A, B, f.cp, (f.why || '').trim()); }); if (no) { app().undo(); MA.dom.toast(no + '.', 'info', 4000); } else done(); }, { primary: true, disabled: f.a === f.b })));
    },
    ban: (w, f) => {
      const all = realms(w).length ? [{ group: 'Realms', items: realms(w) }, { group: 'Settlements', items: places(w) }] : places(w); f.a = f.a || places(w)[0][0]; f.b = f.b || '*';
      return h('div', { class: 'tr-form' }, h('b', {}, 'Forbid trade'), pickOf('Who may not trade', all, f.a, (v) => { f.a = v; again(); }), pickOf('With whom', [['*', 'Anybody']].concat(all), f.b, (v) => { f.b = v; again(); }), fld('Why', parts().text('Why', f.why, (v) => { f.why = v; }, 'e.g. An insult at the winter feast')), h('p', { class: 'hint' }, 'Caravans between them turn back at once. This lasts until you end it.'), buttons(clicks('Forbid it', () => { edit((v) => T.ban(v, { a: f.a, b: f.b, why: (f.why || '').trim() })); done(); }, { primary: true, disabled: f.a === f.b })));
    },
  };
  P.hand = null; // the form that is open in the DM tab: { kind, ... }
  P.handOpen = (kind, o) => { P.hand = Object.assign({ kind }, o); P.open('hand'); };
  Object.assign(P.labels, { depart: ['Send it', 'Keep it here'], beasts: ['They stop it', 'It gets past'], short: ['It runs short', 'It copes'], event: ['It counts', 'Leave trade alone'], hunt: ['Pay them', 'Not yet'], sale: ['Hold it', 'Not now'] });
  // how much happens by itself
  P.paces = (now, on) => [h('div', { class: 'ev-seg', role: 'group', 'aria-label': 'How busy trade is' }, Object.entries(T.PACES).map(([k, q]) => h('button', { type: 'button', class: now === k ? 'on' : '', 'aria-pressed': String(now === k), onclick: () => { if (now !== k) on(k); } }, q.name))), h('p', { class: 'hint tr-pace' }, T.PACES[now].about)];
  P.handTab = (w) => {
    const d = T.days(w), out = []; if (!places(w).length) return [h('p', { class: 'hint' }, 'No settlement here has people yet.')]; if (P.hand) return [FORMS[P.hand.kind](w, P.hand)];
    out.push(h('h5', { class: 'tr-h5 first' }, 'How busy trade is'), ...P.paces(T.paceOf(w), (k) => edit((v) => T.setPace(v, k))), h('h5', { class: 'tr-h5' }, 'Do something yourself'), h('div', { class: 'tr-acts' }, [['mine-wagon', 'Send a caravan', () => { P.form = { a: '', b: '', g: '' }; P.tab = 'routes'; again(); }], ['wheat', 'Shortage or plenty', () => P.handOpen('market')], ['coins', 'Give or take gold', () => P.handOpen('gold')], ['stone-tower', 'Forbid trade', () => P.handOpen('ban')], ['crossed-swords', 'Post a bounty', () => { P.post = { title: '', pay: 15000, by: '' }; P.tab = 'bounty'; again(); }], ['field', 'Sell land or animals', () => { P.tab = 'auction'; again(); }]].map(([ic, n, go]) => h('button', { type: 'button', class: 'btn', onclick: go }, h('span', { html: MA.icon.svg(ic) }), n))));
    const l = mine(w), bans = d.bans || [], line = (t, sub, b, go) => h('div', { class: 'tr-back' }, h('span', {}, t, sub ? h('small', {}, sub) : null), h('button', { type: 'button', class: 'tr-more', 'aria-label': `${b}: ${t}`, onclick: go }, b));
    if (l.length || bans.length) out.push(h('h5', { class: 'tr-h5' }, 'Your changes'), ...l.map((m) => { const s = byId(w, m.s), n = Math.ceil((m.until - hours(w)) / 24); return line(`${s ? s.name : 'A lost place'}: ${m.name}`, m.until >= FOREVER ? 'Until you end it' : n === 1 ? '1 more day' : n + ' more days', 'End it', () => edit((v) => T.endCause(v, m.id))); }), ...bans.map((q) => line(`${cap(nameOf(w, q.a))} may not trade with ${q.b === '*' ? 'anybody' : nameOf(w, q.b)}`, q.why, 'Allow again', () => edit((v) => T.unban(v, q.id)))));
    out.push(h('h5', { class: 'tr-h5', id: 'tr-who' }, 'Who controls what'), h('p', { class: 'hint' }, h('b', {}, 'I decide:'), ' it only happens when you do it. ', h('b', {}, 'Ask me:'), ' it waits for your yes. ', h('b', {}, 'Automatic:'), ' it just happens.'));
    const box = (name, k, v, now, on, no) => h('td', {}, no ? h('span', { class: 'tr-none', title: 'This one cannot ask' }, '–') : h('input', { type: 'radio', name: 'tr-' + k, checked: now === v, 'aria-label': `${name}: ${{ no: 'I decide', ask: 'Ask me', yes: 'Automatic' }[v]}`, onchange: () => edit((o) => on(o, v)) })), all = ['no', 'ask', 'yes'].find((v) => KEYS.every((k) => { const c = T.ctl(w, k); return c === v || (v === 'ask' && RULES[k][5] && c === 'yes'); }));
    let group = ''; const rows = [h('tr', { class: 'tr-all' }, h('th', {}, 'Everything'), ['no', 'ask', 'yes'].map((v) => box('Everything', 'all', v, all, T.setAll)))]; for (const k of KEYS) { const [n, g, about, , , fixed] = RULES[k], now = T.ctl(w, k); if (g !== group) rows.push(h('tr', { class: 'tr-cat' }, h('td', { colspan: 4 }, (group = g)))); rows.push(h('tr', {}, h('th', {}, n, h('small', {}, about + '.')), ['no', 'ask', 'yes'].map((v) => box(n, k, v, now, (o, x) => T.setRule(o, k, x), v === 'ask' && fixed)))); }
    out.push(h('table', { class: 'tr-who' }, h('thead', {}, h('tr', {}, h('th', {}), h('th', {}, 'I decide'), h('th', {}, 'Ask me'), h('th', {}, 'Auto\u00admatic'))), h('tbody', {}, rows))); return out.filter(Boolean);
  };

  // ---------------------------------------------------------------- the card of a caravan on its way
  const number = (label, v, step, on) => { const i = h('input', { type: 'number', min: 0, step, value: v, 'aria-label': label }); i.addEventListener('change', () => { const n = parseFloat(i.value); if (n > 0 && isFinite(n)) on(n); }); return i; }; let open = false;
  P.cardMore = (w, id, r) => { const g = G[r.g], change = (fn) => edit((v) => { const q = T.days(v).runs[id]; if (q) fn(q, v); }), line = (n, e) => h('div', { class: 'tr-kv' }, h('span', {}, n), e);
    return h('details', { class: 'tr-spend', open, ontoggle: (e) => { open = e.target.open; } }, h('summary', {}, 'Change this caravan'), line(g.unit === 'each' ? 'How many' : `Load, in ${/^\d/.test(g.unit) ? 'lots of ' : ''}${g.unit}`, number('Load', r.n, 1, (n) => change((q) => { q.n = Math.min(1e6, Math.max(1, Math.round(n))); }))), line('Sells for, each', T.field('Sells for, each', r.sell, (cp) => change((q) => { q.sell = cp; }))), line('Days until it arrives', number('Days until it arrives', +Math.max(0.1, r.days - r.d).toFixed(1), 0.5, (n) => change((q, v) => T.setLeft(v, id, Math.min(n, 3650))))),
      h('div', { class: 'btn-row' }, clicks('2 more guards', () => edit((v) => T.moreGuards(v, id)), { title: 'Robbers are less likely to try. They cost 4 SP a day each.' }), clicks('Arrives now', () => { P.sel = null; edit((v) => { const d = T.days(v); d.asks = d.asks.filter((q) => q.route !== id); T.arriveNow(v, id); }); app().requestOverlay(); }))); };
})(window.MA);
