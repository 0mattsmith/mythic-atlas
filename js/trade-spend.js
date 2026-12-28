/* D&D Map Builder - trade, part 4: what a settlement can spend its treasury on, and the taxes that fill it.
   The DM buys things in the Market section. By themselves, settlements now and then spend some of what they have; with the DM in charge they ask first.
   Saved: settlement.built = { arms 0-3, drill 0-3, archers, watch, patrol: 1, plough 0-3 }, settlement.farmRoom (farms more than its size allows, see farms.js).
   Breeding animals are in trade-sires.js. More guards are the usual garrisonFull. */
'use strict';
(function (MA) {
  const T = MA.Trade, U = MA.util, W = MA.War, EV = MA.Events, FM = MA.Farms, FA = MA.Fauna, { h } = MA.dom, TR = MA.T, low = T.low;
  const app = () => MA.app, icon = (n) => MA.icon.svg(n), lv = (s, k) => (s.built && s.built[k]) || 0, up = (s, k) => { (s.built = s.built || {})[k] = lv(s, k) + 1; }, guards = (s) => W.garrisonFull(s);
  const round = (gp) => Math.max(5, Math.round(gp / (gp >= 1000 ? 50 : gp >= 100 ? 10 : 5)) * (gp >= 1000 ? 50 : gp >= 100 ? 10 : 5)) * 100;

  // ---------------------------------------------------------------- land for more farms
  // how many farms' worth of open land lies around it, nearer to it than to any other settlement
  const FIELDS = new Set(['grass', 'plains', 'farmland', 'hills', 'forest', 'savanna', 'marsh', 'desert', 'snow'].map((k) => TR[k]).filter((v) => v != null));
  T.freeLand = (w, s) => { const R = 3; let n = 0; for (let y = Math.floor(s.y) - R; y <= s.y + R; y++) for (let x = Math.floor(s.x) - R; x <= s.x + R; x++) { if (x < 0 || y < 0 || x >= w.W || y >= w.H) continue; const i = y * w.W + x, d = Math.hypot(x + 0.5 - s.x, y + 0.5 - s.y); if (d > R || w.elev[i] <= 0 || !FIELDS.has(w.terrain[i]) || w.settlements.some((q) => q !== s && Math.hypot(x + 0.5 - q.x, y + 0.5 - q.y) < d)) continue; n++; } return Math.max(0, Math.min(8, Math.floor(n / 3)) - (s.farmRoom || 0)); };

  // ---------------------------------------------------------------- what there is to buy
  // name and about may be functions (w, s); max: how many levels; no: why it cannot be bought now, or ''; war: 1 = wanted in dangerous times
  const farmsOf = (w, s) => { try { return FM.list(w, s); } catch (e) { return []; } }, none = (s) => (guards(s) ? '' : 'It has no garrison');
  const WORKS = T.WORKS = {
    arms: { name: 'A better armoury', icon: 'shield', max: 3, war: 1, about: 'Its garrison fights 12% better.', cost: (w, s) => 3 * guards(s) * (lv(s, 'arms') + 1) + 40, no: (w, s) => none(s), run: (w, s) => up(s, 'arms') },
    guards: { name: 'More guards', icon: 'swords-emblem', war: 1, about: (w, s) => `${more(s)} more soldiers in the garrison, now ${guards(s).toLocaleString('en-GB')}.`, cost: (w, s) => 10 * more(s), no: (w, s) => (guards(s) >= 3 * Math.max(20, W.usualGarrison(s)) ? 'It has no more people to spare' : W.usualGarrison(s) || guards(s) ? '' : 'Nobody here can fight'), run: (w, s) => { const n = more(s), now = W.garrisonOf(s), full = guards(s); W.setGarrison(s, full + n); s.garrison = Math.min(full + n, now + n); if (Array.isArray(s.garrisonTroops) && s.garrison < full + n) { let sum = s.garrisonTroops.reduce((a, u) => a + u.count, 0) || 1; for (const u of s.garrisonTroops) u.count = Math.round(u.count * s.garrison / sum); } } },
    drill: { name: 'Guard training', icon: 'target-dummy', max: 3, war: 1, about: 'The garrison fights 10% better.', cost: (w, s) => 2.5 * guards(s) * (lv(s, 'drill') + 1) + 30, no: (w, s) => none(s), run: (w, s) => up(s, 'drill') },
    archers: { name: 'Archers on the walls', icon: 'bow-arrow', max: 1, war: 1, about: 'The garrison fights 15% better.', cost: (w, s) => 4 * guards(s) + 50, no: (w, s) => none(s) || (W.townStats(s).walls ? '' : 'It has no walls'), run: (w, s) => up(s, 'archers') },
    watch: { name: 'A night watch', icon: 'lantern', max: 1, about: 'Far fewer burglaries, swindles, brawls and house fires.', cost: (w, s) => 40 + T.folk(s) * 0.2, no: (w, s) => none(s), run: (w, s) => up(s, 'watch') },
    patrol: { name: 'A road patrol', icon: 'horse-head', max: 1, about: 'Caravans that leave or come here are robbed half as often.', cost: (w, s) => 80 + T.folk(s) * 0.25, no: (w, s) => none(s), run: (w, s) => up(s, 'patrol') },
    plough: { name: 'Better ploughs and barns', icon: 'farmer', max: 3, farm: 1, about: 'Its farms bring 15% more to market.', cost: (w, s) => 40 * farmsOf(w, s).length * (lv(s, 'plough') + 1), no: (w, s) => (farmsOf(w, s).length ? '' : 'It has no farms'), run: (w, s) => up(s, 'plough') },
    farm: { name: 'A new farm', icon: 'barn', farm: 1, pick: 1, about: (w, s) => { const n = FM.limit(w, s) - farmsOf(w, s).length; return n > 0 ? `There is room for ${n} more.` : ''; }, cost: () => 150, no: (w, s) => (!FA.on(w) && !FA_plan(w, s) ? 'Open its plan first' : FM.limit(w, s) > farmsOf(w, s).length ? '' : 'It has no room. Buy land first'), run: (w, s, kind) => (FM.add(w, s, kind || T.farmFor(w, s)) ? true : 'There is no free ground on its plan') },
    land: { name: 'More farm land', icon: 'field', farm: 1, about: 'Room for one more farm. Every time costs more than the last.', cost: (w, s) => 120 * Math.pow(1.5, s.farmRoom || 0), no: (w, s) => (T.freeLand(w, s) ? '' : 'There is no free land around it'), run: (w, s) => { s.farmRoom = (s.farmRoom || 0) + 1; } },
  };
  const more = (s) => Math.max(5, Math.round((W.usualGarrison(s) || guards(s)) * 0.2)), FA_plan = (w, s) => !!(s.townId && w.towns[s.townId]), text = (v, w, s) => (typeof v === 'function' ? v(w, s) : v);
  T.farmFor = (w, s) => { const n = {}; for (const q of farmsOf(w, s)) n[q.t] = (n[q.t] || 0) + 1; const best = Object.keys(n).sort((a, b) => n[b] - n[a])[0], ok = (k) => MA.FARMS.types[k] && !FM.barred(w, k); return ok(s.farming) ? s.farming : ok(best) ? best : 'mixed'; };
  T.costOf = (w, s, k) => round(WORKS[k].cost(w, s)); T.whyNot = (w, s, k) => (WORKS[k].max && lv(s, k) >= WORKS[k].max ? 'It has the best there is' : WORKS[k].no(w, s)); T.workName = (w, s, k) => text(WORKS[k].name, w, s);
  // returns '' when it was bought, or why not
  T.buy = (w, s, k, kind) => { const no = T.whyNot(w, s, k), cp = T.costOf(w, s, k); if (no) return no; if (T.treasury(w, s) < cp) return 'Its treasury is too small'; const r = WORKS[k].run(w, s, kind); if (typeof r === 'string') return r; T.pay(w, s, -cp); T.forget(); if (T.days(w)) T.say(w, WORKS[k].icon, `${s.name} spent ${T.text(cp)} on ${low(T.workName(w, s, k))}.`, s.id); return ''; };

  // ---------------------------------------------------------------- what it does
  W.arms = (s) => lv(s, 'arms') * 0.12 + lv(s, 'drill') * 0.1 + (lv(s, 'archers') && W.townStats(s).walls ? 0.15 : 0);
  T.boost = (s) => 1 + 0.15 * lv(s, 'plough'); T.risk = (w, r) => ([r.a, r.b].some((id) => { const s = T.byId(w, id); return s && lv(s, 'patrol'); }) ? 0.5 : 1);
  if (EV) { const likely = EV.likely; EV.likely = function (w, k, s) { const v = likely.apply(this, arguments); return /^(theft|swindle|brawl|housefire)$/.test(k) && lv(s, 'watch') ? v * 0.2 : v; }; }

  // ---------------------------------------------------------------- taxes once a week, and settlements that spend by themselves
  const wanted = (w, s) => { const v = T.wars(w), war = !!(v && v.get(s.id)), purse = T.treasury(w, s); return Object.keys(WORKS).filter((k) => !T.whyNot(w, s, k) && T.costOf(w, s, k) <= purse * 0.35).flatMap((k) => Array(war ? (WORKS[k].war ? 5 : 1) : WORKS[k].farm ? 3 : 1).fill(k)); };
  T.kinds.buy = (w, q, yes) => { const s = T.byId(w, q.s); if (!s) return; if (!yes) { T.say(w, 'coins', `${s.name} kept its gold.`, s.id); return; } T.buy(w, s, q.work); };
  T.daily.push((w, d, at, dm) => {
    const live = w.settlements.filter((s) => T.folk(s)); if (Math.floor(at / 24) % 7 === 0 && T.ctl(w, 'tax') !== 'no') for (const s of live) if (!T.shut(s)) T.pay(w, s, T.folk(s) * 2); // two coppers from everybody
    if (!live.length || T.rand(w) > T.pace(w).spend || (dm && d.asks.some((q) => q.kind === 'buy'))) return; const s = T.pick(w, live), l = wanted(w, s); if (!l.length) return; const k = T.pick(w, l); if (!dm) { T.buy(w, s, k); return; }
    T.ask(w, { kind: 'buy', s: s.id, work: k, text: `${s.name} wants to spend ${T.text(T.costOf(w, s, k))} on ${low(T.workName(w, s, k))}. ${text(WORKS[k].about, w, s)}` });
  });

  // ---------------------------------------------------------------- in the Market section, for the DM
  let open = false, kind = '';
  T.boxes.push((w, s) => {
    if (!app().dmMode || app().mode !== 'world') return null; const purse = T.treasury(w, s), kinds = Object.keys(MA.FARMS.types).filter((k) => !MA.FARMS.types[k].any && !FM.barred(w, k)).sort((a, b) => MA.FARMS.types[a].name.localeCompare(MA.FARMS.types[b].name)), chosen = kinds.includes(kind) ? kind : T.farmFor(w, s);
    const go = (k) => { let no = ''; T.edit(() => { no = T.buy(w, s, k, chosen); }); if (no) { app().undo(); MA.dom.toast(no + '.', 'info', 4000); } };
    const row = (k) => { const o = WORKS[k], n = lv(s, k), no = T.whyNot(w, s, k), full = o.max && n >= o.max, cp = T.costOf(w, s, k), poor = purse < cp, name = T.workName(w, s, k); return h('div', { class: 'tr-work' + (no ? ' off' : '') }, h('span', { html: icon(o.icon) }), h('div', {}, h('b', {}, name, o.max > 1 && n ? ` ${n} of ${o.max}` : ''), h('small', {}, full ? (o.max > 1 ? 'The best there is.' : 'Done. ' + text(o.about, w, s)) : no ? no + '.' : text(o.about, w, s)), o.pick && !no ? MA.EventsUI.parts.select('Kind of farm to buy', kinds.map((q) => [q, MA.FARMS.types[q].name]), chosen, (v) => { kind = v; }) : null), full ? h('span', { class: 'tr-same' }, '✓') : no ? null : h('button', { type: 'button', class: 'btn', disabled: poor, title: poor ? 'Its treasury is too small' : 'Buy: ' + name, 'aria-label': `Buy ${name} for ${T.text(cp)}`, onclick: () => go(k) }, T.money(cp))); };
    return h('details', { class: 'tr-spend', open, ontoggle: (e) => { open = e.target.open; } }, h('summary', {}, 'Spend its treasury'), h('h5', {}, 'Defence'), ['arms', 'guards', 'drill', 'archers', 'watch', 'patrol'].map(row), h('h5', {}, 'Farms and animals'), ['plough', 'farm', 'land'].concat(s.homeRoom || lv(s, 'homes') ? 'homes' : []).map(row), T.stable ? T.stable(w, s, purse) : null);
  });
})(window.MA);
