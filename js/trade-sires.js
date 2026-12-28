/* D&D Map Builder - trade, part 5: breeding animals (bulls, rams, boars, stallions...). Each has a name, strengths and sometimes a flaw. Towns buy them at auctions,
   where they bid against each other, or hire one for a season.
   Bought: for as long as it lives, can be hired out or sold, but costs a lot, eats, grows old and falls ill. Hired: cheap and no worry, but fewer young, and it goes home.
   Saved: settlement.sires [{ id, name, g: animal group, q: grade 1-4, perks: [key], flaw?, born (hour), dies (hour), ill?: hour it is well again, way?: hour it arrives,
            hired?: 1 with until (hour) and of? (owner's settlement id), away?: hour it comes back }]
          herd.fast (how much faster it grows) and herd.big (how much more it gives), worked out from the sires
          world.trade.days.auction { sire, at (settlement id), base, end (hour), bids: [{ s, cp, h }], lim: { settlement id: most it will pay }, out: { id: 1 }, dm: { id: 1 = the DM bids for it } }
          world.trade.days.nextSale (hour), missed { settlement id: auctions lost in a row, or -1: sits the next one out } */
'use strict';
(function (MA) {
  const T = MA.Trade, U = MA.util, FM = MA.Farms, FA = MA.Fauna, EV = MA.Events, P = MA.TradeUI, L = MA.FAUNA, S = MA.FARMS.sires, { h } = MA.dom;
  const app = () => MA.app, icon = (n) => MA.icon.svg(n), hours = (w) => (w.war ? w.war.hours : 0), byId = T.byId, low = T.low, cap = (t) => t.charAt(0).toUpperCase() + t.slice(1), an = (t) => (/^[aeiou]/i.test(t) ? 'an ' : 'a ') + t;
  const YEAR = 360 * 24, SEASON = 90, GRADES = ['', 'plain', 'good', 'fine', 'champion'], KINDS = Object.keys(S).filter((g) => S[g].cost >= 3);
  // f: faster growth of its herd, per: serves this many times more females, big: the animals give more, winter: the herd grows on in winter
  const PERKS = T.PERKS = {
    fertile: { name: 'Sure breeder', about: 'more of the females have young', f: 0.35 }, quick: { name: 'Fast calves', about: 'its young grow up sooner', f: 0.35 }, tireless: { name: 'Tireless', about: 'needs little rest, so it serves twice as many females', per: 2 },
    strong: { name: 'Big and strong', about: 'its young give a tenth more', big: 0.1 }, hardy: { name: 'Hardy', about: 'its young live through the winter, and it seldom falls ill', winter: 1 },
  }, FLAWS = { temper: { name: 'Bad temper', about: 'costs twice as much to keep' }, picky: { name: 'Picky', about: 'serves only half as many females', per: 0.5 }, frail: { name: 'Frail', about: 'often ill' } };
  const NAMES = 'Red Duke,Old Thunder,Ironbrow,Goldhorn,Bramble,Black Baron,Stormhoof,Big Tom,Copper King,Ashmane,Lord Muck,Hammer,Barley Jack,Grey Prince,Moonface,Rumble,Sir Loin,Dusty,Emberback,Hob,The Bishop,Oakheart,Nettle,Whitesock,Brawn,Thistle,Captain,Marrow'.split(',');
  const perkName = (k, g) => (k === 'quick' ? { cattle: 'Fast calves', sheep: 'Fast lambs', goats: 'Fast kids', pigs: 'Fast piglets', horses: 'Fast foals', donkeys: 'Fast foals' }[g] || 'Fast young' : PERKS[k].name);
  const free = (w) => { const d = T.days(w), used = new Set(w.settlements.flatMap((s) => (s.sires || []).map((o) => o.name)).concat(d && d.auction ? [d.auction.sire.name] : [])), l = NAMES.filter((n) => !used.has(n)); return l.length ? l : NAMES; };
  const choose = (l, r) => l[Math.floor(r() * l.length)];
  const make = T.makeSire = (w, g, q, r) => {
    const keys = Object.keys(PERKS), perks = []; const n = q >= 4 ? 3 : q >= 3 ? 2 : q >= 2 ? 1 : r() < 0.4 ? 1 : 0; while (perks.length < n) { const k = keys[Math.floor(r() * keys.length)]; if (!perks.includes(k)) perks.push(k); }
    const flaws = Object.keys(FLAWS), flaw = r() < (q >= 3 ? 0.4 : 0.2) ? flaws[Math.floor(r() * 3)] : '', at = hours(w), o = { id: U.uid('sr'), name: choose(free(w), r), g, q, perks, born: Math.round(at - YEAR * (1.5 + r() * 2.5)), dies: Math.round(at + YEAR * (2 + r() * 3)) }; if (flaw && !(flaw === 'picky' && perks.includes('tireless')) && !(flaw === 'frail' && perks.includes('hardy'))) o.flaw = flaw; return o;
  };
  const worth = T.sireWorth = (w, o) => { const left = U.clamp((o.dies - hours(w)) / (YEAR * 3), 0.2, 1.1); return Math.max(500, Math.round(S[o.g].cost * [0, 1.2, 2.5, 5, 10][o.q] * (1 + 0.25 * o.perks.length) * (o.flaw ? 0.75 : 1) * left / 5) * 500); };
  const what = (o) => `${o.q === 1 ? '' : GRADES[o.q] + ' '}${S[o.g].one}`, label = (o) => `${o.name}, ${an(what(o))}`, keep = (o) => S[o.g].keep * 100 * (o.flaw === 'temper' ? 2 : 1);

  // ---------------------------------------------------------------- what they do for the herds
  const herds = (w, s) => { const o = {}; if (FA.on(w) && T.folk(s)) for (const e of FA.herds(w, s)) { const q = FA.kind(w, e.kind); if (q && e.f >= 0 && KINDS.includes(q.group)) (o[q.group] = o[q.group] || []).push(e); } return o; };
  const count = (l) => l.reduce((a, e) => a + e.n, 0), here = (w, o) => { const at = hours(w); return !(o.way > at) && !(o.away > at) && !(o.ill > at) && !(o.until && o.until <= at); };
  const apply = T.applySires = (w, s) => {
    const by = herds(w, s), winter = MA.Seasons && MA.Seasons.of(w) === 'winter'; for (const g in by) {
      let fast = 0, big = 0; const n = Math.max(1, count(by[g])); for (const o of s.sires || []) { if (o.g !== g || !here(w, o)) continue; const per = S[g].per * o.perks.reduce((a, k) => a * (PERKS[k].per || 1), 1) * (o.flaw === 'picky' ? 0.5 : 1), share = Math.min(1, per / n), k = o.hired ? 0.6 : 1; fast += share * k * (0.1 + 0.08 * o.q + o.perks.reduce((a, p) => a + (PERKS[p].f || 0), 0) + (winter && o.perks.includes('hardy') ? 1 : 0)); big += share * k * o.perks.reduce((a, p) => a + (PERKS[p].big || 0), 0); }
      fast = +Math.min(1.5, fast).toFixed(2); big = +Math.min(0.25, big).toFixed(3); for (const e of by[g]) { if (fast) e.fast = fast; else delete e.fast; if (big) e.big = big; else delete e.big; } }
    T.forget();
  };
  const cover = FM.cover; FM.cover = (w, e) => cover(w, e) * (1 + (e.fast || 0));
  T.heads = (farms) => (farms.some((q) => q.herds.some((e) => e.big)) ? farms.map((q) => Object.assign({}, q, { herds: q.herds.map((e) => (e.big ? Object.assign({}, e, { n: e.n * (1 + e.big) }) : e)) })) : farms);
  const give = (w, s, o) => { (s.sires = s.sires || []).push(o); apply(w, s); }, take = (w, s, o) => { s.sires = (s.sires || []).filter((q) => q !== o); if (!s.sires.length) delete s.sires; apply(w, s); };

  // ---------------------------------------------------------------- hiring
  const fee = (w, o) => Math.max(100, Math.round(worth(w, o) * 0.15 / 100) * 100), log = (w, text, at) => { if (T.days(w)) T.say(w, 'cow', text, at); };
  // the animal somebody offers for hire here this season, for the largest herd that has none
  T.hireOffer = (w, s, g) => { const by = herds(w, s), own = new Set((s.sires || []).map((o) => o.g)), k = g || Object.keys(by).filter((x) => !own.has(x) && count(by[x]) > 1).sort((a, b) => count(by[b]) * S[b].cost - count(by[a]) * S[a].cost)[0]; if (!k) return null; const r = U.rng(U.hashStr(s.id + k + Math.floor(hours(w) / 24 / 30))), o = make(w, k, r() < 0.55 ? 2 : r() < 0.7 ? 1 : 3, r); o.dies = hours(w) + YEAR * 3; return { o, fee: fee(w, o) }; };
  T.hire = (w, s, q) => { if (T.treasury(w, s) < q.fee) return 'Its treasury is too small'; T.pay(w, s, -q.fee); q.o.hired = 1; q.o.until = hours(w) + SEASON * 24; give(w, s, q.o); log(w, `${s.name} hired ${label(q.o)}, for a season. It cost ${T.text(q.fee)}.`, s.id); return ''; };
  // an owner lends its animal to the settlement within reach that needs it most
  T.lend = (w, s, o) => { const f = fee(w, o), l = [...new Set(T.partners(w, s).map((p) => p.s))].map((q) => [q, herds(w, q)[o.g]]).filter(([q, x]) => x && !(q.sires || []).some((v) => v.g === o.g) && T.treasury(w, q) >= f).sort((a, b) => count(b[1]) - count(a[1])); if (!l.length) return 'Nobody within reach wants to hire it'; const q = l[0][0], back = hours(w) + SEASON * 24; T.pay(w, q, -f); T.pay(w, s, f); o.away = back; apply(w, s); give(w, q, Object.assign({}, o, { id: U.uid('sr'), hired: 1, until: back, of: s.id, away: 0 })); log(w, `${q.name} hired ${label(o)}, from ${s.name} for ${T.text(f)}.`, q.id); return ''; };
  T.sellSire = (w, s, o) => { const v = Math.round(worth(w, o) * 0.6 / 100) * 100; T.pay(w, s, v); take(w, s, o); log(w, `${s.name} sold ${o.name} the ${S[o.g].one} to a dealer for ${T.text(v)}.`, s.id); };

  // ---------------------------------------------------------------- auctions
  const FIRMS = /market|city|town|port|caravanserai|castle|fortified/, step = (cp) => Math.max(100, Math.round(cp * 0.1 / 100) * 100), top = (a) => a.bids[a.bids.length - 1], next = (a) => (a.bids.length ? top(a).cp + step(top(a).cp) : a.base);
  // the settlements that can come: they keep such animals and there is a way to the market
  const crowd = (w, at, g) => [at].concat([...new Set(T.partners(w, at).filter((p) => p.j.days <= 25).map((p) => p.s))]).filter((s) => herds(w, s)[g]);
  T.openAuction = (w, g0, at0) => {
    const d = T.days(w), hosts = at0 ? [at0] : w.settlements.filter((s) => T.folk(s) >= 200 && !T.shut(s)).sort((a, b) => (FIRMS.test(b.type) ? 1 : 0) - (FIRMS.test(a.type) ? 1 : 0) || T.rand(w) - 0.5).slice(0, 8); let best = null;
    for (const at of hosts) for (const g of g0 ? [g0] : KINDS) { const c = crowd(w, at, g); if (c.length > 1) { const v = Math.min(5, c.length) * (0.4 + T.rand(w)) * (S[g].cost > 200 ? 0.4 : 1); if (!best || v > best.v) best = { v, at, g, c }; } } if (!best) return null;
    const x = T.rand(w), o = make(w, best.g, x < 0.25 ? 1 : x < 0.6 ? 2 : x < 0.88 ? 3 : 4, () => T.rand(w)), v = worth(w, o), a = (d.auction = { sire: o, at: best.at.id, base: Math.max(100, Math.round(v * 0.4 / 100) * 100), end: hours(w) + 5 * 24, bids: [], lim: {}, out: {}, dm: {} }); d.missed = d.missed || {};
    for (const s of best.c) { if (d.missed[s.id] === -1) { delete d.missed[s.id]; continue; } const n = count(herds(w, s)[best.g]), has = (s.sires || []).filter((q) => q.g === best.g && !q.hired).length, need = U.clamp(n / S[best.g].per, 0.4, 1.4) * (has ? 0.4 : 1) * (1 + 0.15 * (d.missed[s.id] || 0)); a.lim[s.id] = Math.round(Math.min(T.treasury(w, s) * 0.4, v * need * (0.7 + 0.8 * T.rand(w)))); }
    T.say(w, 'cow', `An auction opens in ${best.at.name}: ${label(o)}. Bids start at ${T.text(a.base)}.`, a.at); return a;
  };
  // the bidding itself is the same for land (trade-land.js): a is the auction, a.sire or a.lot what is sold
  const lotName = (a) => (a.sire ? a.sire.name : a.lot.name), mark = (a) => (a.sire ? 'cow' : 'field');
  const bid = T.bid = (w, s, a = T.days(w).auction) => { const cp = next(a); if ((top(a) || {}).s === s.id || T.treasury(w, s) < cp) return false; a.bids.push({ s: s.id, cp, h: Math.floor(hours(w)) }); if (a.bids.length > 40) a.bids.shift(); return true; };
  const drop = (w, a, s) => { a.out[s.id] = 1; T.say(w, mark(a), `${s.name} pulled out of the bidding for ${lotName(a)}${a.bids.length ? ' at ' + T.text(top(a).cp) : ''}.`, s.id); };
  // some rounds of bidding by everybody the DM does not bid for. Returns whether anybody did
  const rounds = (w, a, n) => { let any = false; for (let i = 0; i < n; i++) { const cp = next(a), lead = (top(a) || {}).s, l = []; for (const id in a.lim) { const s = byId(w, id); if (!s || a.out[id] || a.dm[id] || id === lead) continue; if (a.lim[id] >= cp && T.treasury(w, s) >= cp) l.push(s); else if (a.bids.length) drop(w, a, s); else a.out[id] = 1; } if (!l.length) break; if (bid(w, T.pick(w, l), a)) any = true; } return any; };
  T.sale = { top, rounds };
  const sell = T.closeAuction = (w, to) => {
    const d = T.days(w), a = d.auction, b = to ? { s: to.id, cp: Math.min(T.treasury(w, to), Math.max(a.base, top(a) ? top(a).cp : 0)) } : top(a), o = a.sire, at = byId(w, a.at); delete d.auction; d.nextSale = hours(w) + 24 * (12 + Math.floor(T.rand(w) * 20)); const s = b && byId(w, b.s); d.missed = d.missed || {};
    if (!s) { T.say(w, 'cow', `Nobody bid for ${o.name} in ${at ? at.name : 'the end'}. It went home unsold.`, a.at); return; } T.pay(w, s, -b.cp); if (at && at !== s) T.pay(w, at, Math.round(b.cp * 0.1)); const p = at && at !== s && T.partners(w, at).find((q) => q.s === s), n = p ? Math.max(1, Math.round(p.j.days)) : 0; if (n) o.way = hours(w) + n * 24;
    for (const id in a.lim) if (id !== s.id && a.bids.some((x) => x.s === id)) d.missed[id] = T.rand(w) < 0.2 ? -1 : Math.min(4, Math.max(0, d.missed[id] || 0) + 1); delete d.missed[s.id]; give(w, s, o); T.say(w, 'cow', `${s.name} won ${label(o)}, for ${T.text(b.cp)}.${n ? ` It will be home in ${EV.count(n, 'day')}.` : ''}`, s.id);
  };
  const stolen = (w, s, o) => { take(w, s, o); delete o.way; const v = worth(w, o); T.say(w, 'robber', `Thieves took ${o.name} the ${S[o.g].one} on the road to ${s.name}.`, s.id); T.postBounty(w, { title: `find ${o.name}, the stolen ${S[o.g].one} of ${s.name}`, text: `Worth ${T.text(v)}. It has ${o.perks.map((k) => low(perkName(k, o.g))).join(' and ') || 'a good name'}.`, pay: Math.round(U.clamp(v * 0.25, 2000, 60000) / 1000) * 1000, by: s.id, sire: o }); };
  T.kinds.sale = (w, q, yes) => { if (yes) T.openAuction(w); };
  T.kinds.thieves = (w, q, yes) => { const s = byId(w, q.s), o = s && (s.sires || []).find((x) => x.id === q.sire); if (!o) return; if (yes) stolen(w, s, o); else T.say(w, 'cow', `The drovers kept ${o.name} safe.`, s.id); };
  T.listeners.push((t, b) => { if (t !== 'paid' || !b.sire) return; const w = app().world, s = byId(w, b.by); if (s) { give(w, s, b.sire); T.say(w, 'cow', `${b.sire.name} is back in ${s.name}.`, s.id); } });

  T.daily.push((w, d, at, dm) => {
    if (!FA.on(w)) return; const week = Math.floor(at / 24) % 7 === 0;
    for (const s of w.settlements) {
      if (!s.sires) continue; let moved = false; for (const o of s.sires.slice()) {
        if (o.until && o.until <= at) { take(w, s, o); T.say(w, 'cow', `${o.name} the ${S[o.g].one} went home from ${s.name}.`, s.id); continue; } if (o.way) { if (o.way <= at) { delete o.way; moved = true; } else if (T.ctl(w, 'rob') !== 'no' && T.rand(w) < 0.015 * T.risk(w, { a: s.id, b: s.id })) { if (dm) T.ask(w, { kind: 'thieves', s: s.id, sire: o.id, text: `Thieves are after ${o.name}, the ${what(o)} on its way to ${s.name}. It is worth ${T.text(worth(w, o))}.` }); else stolen(w, s, o); } continue; }
        if (o.away && o.away <= at) { delete o.away; moved = true; } if (o.ill && o.ill <= at) { delete o.ill; moved = true; } if (o.hired || T.ctl(w, 'stock') === 'no') continue; if (week && !(o.away > at)) T.pay(w, s, -Math.round(keep(o) / 4.3));
        if (o.dies <= at) { take(w, s, o); T.say(w, 'cow', `${o.name}, the old ${S[o.g].one} of ${s.name}, died.`, s.id); continue; } if (!o.ill && !o.away && T.rand(w) < 0.0015 * (o.flaw === 'frail' ? 4 : o.perks.includes('hardy') ? 0.3 : 1)) { o.ill = at + 24 * (10 + Math.floor(T.rand(w) * 25)); moved = true; T.say(w, 'cow', `${o.name} the ${S[o.g].one} fell ill in ${s.name}.`, s.id); }
      } if (moved || week) apply(w, s);
    }
    const a = d.auction; if (a) { if (!byId(w, a.at)) delete d.auction; else { const more = rounds(w, a, 3); if (at >= a.end || (!more && a.bids.length && !Object.keys(a.dm).some((id) => !a.out[id]))) sell(w); } } else if (T.ctl(w, 'sale') === 'no') delete d.nextSale; else { if (d.nextSale == null) d.nextSale = at + 24 * (3 + Math.floor(T.rand(w) * 8)); else if (d.nextSale <= at) { d.nextSale = at + 24 * 15; if (T.may(w, 'sale', () => ({ kind: 'sale', text: 'Farmers want to hold an auction of breeding animals. Towns near it would bid.' }))) T.openAuction(w); } }
  });
  // settlements hire by themselves as well
  T.WORKS.hire = { name: (w, s) => { const q = T.hireOffer(w, s); return q ? `hiring ${an(what(q.o))} for a season` : 'hiring a breeding animal'; }, icon: 'cow', farm: 1, hidden: 1, about: 'Its herd will grow faster.', cost: (w, s) => { const q = T.hireOffer(w, s); return q ? q.fee / 100 : 0; }, no: (w, s) => (T.hireOffer(w, s) ? '' : 'It has no herd that needs one'), run: () => true };
  const buy = T.buy; T.buy = (w, s, k, kind) => { if (k !== 'hire') return buy(w, s, k, kind); const q = T.hireOffer(w, s); return q ? T.hire(w, s, q) : 'It has no herd that needs one'; }; const costOf = T.costOf; T.costOf = (w, s, k) => (k === 'hire' ? (T.hireOffer(w, s) || { fee: 0 }).fee : costOf(w, s, k));

  // ---------------------------------------------------------------- how one is shown
  const chips = (o) => h('div', { class: 'tr-perks' }, o.perks.map((k) => h('span', { title: cap(PERKS[k].about) }, perkName(k, o.g))), o.flaw ? h('span', { class: 'bad', title: cap(FLAWS[o.flaw].about) }, FLAWS[o.flaw].name) : null, !o.perks.length && !o.flaw ? h('span', { class: 'dull' }, 'Nothing special') : null);
  const years = (w, o) => { const y = Math.max(1, Math.floor((hours(w) - o.born) / YEAR)); return EV.count(y, 'year') + ' old'; }, until = (w, t) => EV.count(Math.max(1, Math.ceil((t - hours(w)) / 24)), 'more day', 'more days');
  const effect = (o) => { const f = o.perks.map((k) => PERKS[k].about).concat(o.flaw ? 'but ' + FLAWS[o.flaw].about : []); return f.length ? cap(f.join(', ')) + '.' : 'It keeps the herd growing a little faster.'; };

  // the animals of a settlement, in "Spend its treasury"
  T.stable = (w, s, purse) => {
    const by = herds(w, s); if (!Object.keys(by).length && !(s.sires || []).length) return null; const at = hours(w), go = (fn) => { let no = ''; T.edit(() => { no = fn() || ''; }); if (no) { app().undo(); MA.dom.toast(no + '.', 'info', 4000); } }, small = (t, on, x = {}) => h('button', Object.assign({ type: 'button', class: 'btn', onclick: on }, x), t);
    const row = (o) => h('div', { class: 'tr-sire' }, h('span', { html: icon((L.groups[o.g] || {}).icon || 'cow') }), h('div', {}, h('b', {}, o.name), h('small', {}, `${cap(what(o))}, ${years(w, o)}. ` + (o.hired ? `Hired, ${until(w, o.until)}.` : o.way > at ? `On its way here, ${until(w, o.way)}.` : o.away > at ? `Hired out, ${until(w, o.away)}.` : o.ill > at ? `Ill, ${until(w, o.ill)}.` : o.dies - at < YEAR / 2 ? 'Getting old.' : '')), chips(o), o.hired || o.way > at || o.away > at ? null : h('div', { class: 'btn-row' }, small('Hire out', () => go(() => T.lend(w, s, o)), { title: 'For a season, to the settlement within reach that needs it most' }), small('Sell', () => go(() => { T.sellSire(w, s, o); }), { title: `A dealer pays ${T.text(Math.round(worth(w, o) * 0.6 / 100) * 100)}` }))));
    const q = T.hireOffer(w, s), offer = q && h('div', { class: 'tr-sire' }, h('span', { html: icon((L.groups[q.o.g] || {}).icon || 'cow') }), h('div', {}, h('b', {}, `Hire ${q.o.name}`), h('small', {}, `${cap(what(q.o))}, for a season. Cheap, but it gives fewer young than one of its own.`), chips(q.o)), h('button', { type: 'button', class: 'btn', disabled: purse < q.fee, title: purse < q.fee ? 'Its treasury is too small' : 'Hire it for 90 days', 'aria-label': `Hire ${q.o.name} for ${T.text(q.fee)}`, onclick: () => go(() => T.hire(w, s, q)) }, T.money(q.fee)));
    return [h('h5', {}, 'Breeding animals'), (s.sires || []).map(row), offer, h('p', { class: 'hint' }, T.days(w) ? h('button', { type: 'button', class: 'tr-more', onclick: () => P.open('auction') }, 'Auctions') : 'Better ones are sold at auctions, once trade has started.', T.days(w) ? ' sell animals to keep.' : '')].flat();
  };

  // the Auctions page of the Trade panel
  const who = {};
  // one lot: its bids and, for the DM, the buttons to bid. o: { head: [elements], sell: (w, to) => ends the auction }
  P.lot = (w, a, o) => {
    const d = T.days(w), dm = app().dmMode, key = a.sire ? 'sire' : 'land', nameOf = (id) => { const s = byId(w, id); return s ? (dm || !(s.hidden || s.hid) ? s.name : 'A stranger') : 'Somebody'; }, lead = top(a), run = Object.keys(a.lim).filter((id) => byId(w, id)), mine = run.includes(who[key]) ? who[key] : run[0] || '', s = byId(w, mine), cp = next(a);
    const out = [h('div', { class: 'tr-lot' }, o.head, h('div', { class: 'tr-kv total' }, h('span', {}, lead ? `${nameOf(lead.s)} leads` : 'Bids start at'), T.money(lead ? lead.cp : a.base)), a.bids.slice(-5, -1).reverse().map((b) => h('div', { class: 'tr-kv' }, h('span', {}, nameOf(b.s)), T.money(b.cp))), run.some((id) => a.out[id]) ? h('p', { class: 'wp-sub' }, `Out: ${EV.list(run.filter((id) => a.out[id]).map(nameOf))}.`) : null)]; if (!dm) return out;
    if (d.mode !== 'dm' || !s) { out.push(h('p', { class: 'hint' }, 'Towns bid by themselves each day. With the DM in charge you can bid for one or pick the winner.')); return out; }
    const poor = T.treasury(w, s) < cp, leads = lead && lead.s === mine; out.push(h('div', { class: 'tr-form' }, h('b', {}, 'Bid for a town'), h('label', { class: 'fld' }, h('span', {}, 'Town'), MA.EventsUI.parts.select(a.sire ? 'Town to bid for' : 'Town to bid for the land', run.map((id) => [id, nameOf(id)]).sort((x, y) => x[1].localeCompare(y[1])), mine, (v) => { who[key] = v; P.refresh(true); })), h('div', { class: 'tr-kv' }, h('span', {}, 'Treasury'), T.money(T.treasury(w, s))), h('div', { class: 'btn-row' }, P.clicks(leads ? 'It leads' : h('span', { class: 'tr-inbtn' }, 'Bid ', T.money(cp)), () => P.edit(() => { a.dm[mine] = 1; delete a.out[mine]; bid(w, s, a); rounds(w, a, 1); }), { primary: true, disabled: poor || leads, title: poor ? 'Its treasury is too small' : 'The others may answer at once' }), P.clicks('Pull out', () => P.edit(() => { a.dm[mine] = 1; drop(w, a, s); }), { disabled: leads || !!a.out[mine] })), h('div', { class: 'btn-row' }, P.clicks('It wins', () => P.edit(() => o.sell(w, s)), { disabled: poor && !leads, title: poor && !leads ? 'Its treasury is too small' : 'End the auction now, in its favour' }), lead ? P.clicks('Close the auction', () => P.edit(() => o.sell(w)), { title: `Sold to ${nameOf(lead.s)}` }) : null))); return out;
  };
  P.auctions = (w) => {
    const d = T.days(w), a = d.auction, dm = app().dmMode, seen = (s) => !!s && (dm || !(s.hidden || s.hid)), out = P.landSale ? P.landSale(w) : [], at = hours(w), nameOf = (id) => { const s = byId(w, id); return s ? (seen(s) ? s.name : 'A stranger') : 'Somebody'; };
    if (!FA.on(w)) return out.concat(h('p', { class: 'hint' }, 'Auctions of animals need animals. Switch them on under Codex > Animals.'));
    out.push(h('h5', { class: 'tr-h5' }, 'Breeding animals'));
    if (a && seen(byId(w, a.at))) {
      const o = a.sire; out.push(...P.lot(w, a, { sell, head: [h('div', { class: 'tr-lot-h' }, h('span', { html: icon((L.groups[o.g] || {}).icon || 'cow') }), h('div', {}, h('b', {}, o.name), h('small', {}, `${cap(what(o))}, ${years(w, o)}. Sold in ${nameOf(a.at)}, ${until(w, a.end)}.`))), chips(o), h('p', {}, effect(o))] }));
    } else { out.push(h('p', { class: 'hint' }, 'No animals are for sale now. ' + (d.nextSale > at && dm ? `The next one is in about ${EV.count(Math.max(1, Math.ceil((d.nextSale - at) / 24)), 'day')}.` : T.ctl(w, 'sale') === 'no' ? 'None is held unless you hold one. The DM tab changes that.' : 'One is held every few weeks.'))); if (dm) out.push(h('div', { class: 'btn-row tr-wide' }, P.clicks('Hold an animal auction now', () => { let ok; P.edit(() => { ok = T.openAuction(w); }); if (!ok) { app().undo(); MA.dom.toast('An auction needs two settlements with the same kind of farm animals and a way between them.', 'info', 4500); } }))); }
    const own = w.settlements.filter((s) => seen(s)).flatMap((s) => (s.sires || []).map((o) => [s, o])); if (own.length) out.push(h('h5', { class: 'tr-h5' }, 'Who has which'), ...own.sort((x, y) => y[1].q - x[1].q).slice(0, 40).map(([s, o]) => h('div', { class: 'tr-sire' }, h('span', { html: icon((L.groups[o.g] || {}).icon || 'cow') }), h('div', {}, h('b', {}, o.name), h('small', {}, `${cap(what(o))}, ${s.name}${o.hired ? ', hired' : ''}`), chips(o))))); return out;
  };
})(window.MA);
