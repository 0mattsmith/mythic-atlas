/* D&D Map Builder - trade, part 1: coins, what things cost, and what each settlement sells and needs.
   Money is kept in copper everywhere in here: MA.Trade.money(cp) writes it in D&D coins.
   Nothing here is saved except what the DM sets: world.trade = { prices: { good: cp }, at: { settlement id: { good: cp } }, gp: { settlement id: treasury in cp } }
   (and flow, what trade added to the treasuries, and days, see trade-days.js).
   Everything else follows from the world: farms and herds (farms.js), mines (ores.js), the land (Links.landOf, so events count too), the season, the
   kind of settlement, and journeys with their tolls (Links.journeys).
     T.raw(w)         what every settlement makes and uses in a year, and what each good would cost there without trade
     T.market(w, s)   the prices once merchants have been: { goods: { key: { made, used, price, usual, from, to, days, set } }, sells, needs }
   Standard D&D prices are marked dnd: 1; the others were set to match them. */
'use strict';
(function (MA) {
  const U = MA.util, UI = MA.ui, { h } = MA.dom, FM = MA.Farms, FA = MA.Fauna, F = MA.FARMS, LK = MA.Links, O = MA.Ores;
  const app = () => MA.app, world = () => app() && app().world, icon = (n) => MA.icon.svg(n);
  const T = MA.Trade = {};
  Object.assign(window.GAME_ICONS, { 'animal-hide': ['M76.28 21.688c-26.378 9.306-43.39 25.92-51.374 49.53 33.78 22.83 81.775 69.988 100.875 114.813 7.62 17.88 13.92 38.086 17.97 59.126 5.308-2.97 33.706 40.776 25.5 33.156-1.905-1.766-22.602-12.653-22.125-5.53 1.39 20.77 2.154 36.28-1.22 56.28-8.794 52.14-56.968 122.188-56.968 122.188 22.368 21.103 35.882 27.827 74.876 35.78l77-100.405c28.983 22.87 5.424 64 28.218 62.47 21.462-1.442 2.15-41.235 18.44-61.845 16.95 22.598 36.356 41.26 55.717 57.125 2.09 2.124 1.477-61.477 5.75-47.594 4.162 13.52 13.724 52.06 18.47 65.25 12.987 13.292 22.495 24.418 38.437 27.595 36.918 7.356 33.552-2.188 69.28-22.094 0 0-62.02-74.034-76.468-118.874-14.824-46.01-21.362-98.512-7.5-144.812 15.787-52.74 97.78-133.094 97.78-133.094-4.763-5.607-8.447-9.992-11.686-13.688-3.5-3.993-35.27 15.448-38.594 12.438-3.296-2.988 21.852-28.457 17.094-31.75-5.434-3.76-12.353-8.134-21.97-14.063-32.09 39.05-59.294 63.115-112.624 96.376-4.038-23.52-1.745-37.2-19.344-53.938-17.6-16.74-55.628-29.337-89.187-.594-14.822 12.696-11.758 33.168-19.47 51.532-24.79-42.81-90.31-87.444-116.874-95.374zM273.157 141.03c3.632 9.382 1.912 19.278-1.5 28.626-3.412 9.348-8.772 18.586-14.625 27.375-3.624 5.446-7.432 10.64-11.155 15.595 10.79-3.762 22.226-7.236 33.5-2.594l10.688 4.407-6.875 9.282c-3.87 5.213-7.125 9.803-9.97 14 3.6-1.794 7.416-3.395 11.532-4.564 3.455-.98 9.48 1.043 11.625 4 2.144 2.957 2.316 5.218 2.53 7.28.432 4.128.016 8.136-.53 12.69-1.093 9.104-3.05 19.868-3.5 26.062l-17.97-1.313c.597-8.223 2.62-18.754 3.595-26.875.026-.218.007-.254.03-.47-8.836 4.995-18.517 12.7-30.56 17.75L224.437 283l14.343-23.688c5.164-8.52 10.192-17.848 19.22-31.218-3.025.674-6.163 1.506-9.344 2.625-5.286 1.858-10.545 4.006-15.094 5.843-4.548 1.836-7.876 3.33-11.78 4.156l-21.032 4.468 11.594-18.125c5.86-9.155 18.906-23.762 29.72-40 5.405-8.12 10.077-16.445 12.686-23.594 2.61-7.15 2.883-12.69 1.625-15.94l16.78-6.5z'], 'rolled-cloth': ['M165.446 34.793c-23.17.023-45.634 12.97-54.612 36.323l-83.67 326.167c-12.673 94.537 81.04 88.742 137.957 65.396 81.422-33.396 181.723-29.213 263.244-8.26l6.45-17.218c-7.38-2.638-15.334-5.988-22.252-8.039.473-4.364.955-8.72 1.437-13.074l23.038 4.118 3.234-18.1c-8.074-1.441-16.147-2.885-24.221-4.328.615-5.403 1.238-10.799 1.87-16.189l22.134 3.278 2.693-18.186c-7.548-1.12-15.098-2.238-22.647-3.355.456-3.765.91-7.53 1.375-11.29 7.615 1.092 15.231 2.183 22.847 3.273l2.607-18.2-23.164-3.316c.46-3.593 1.29-9.988 1.76-13.577l22.781 2.55 2.045-17.57c-7.467-.834-14.935-1.671-22.402-2.508.783-5.767 1.917-11.182 2.728-16.943 7.67 1.12 15.341 2.244 23.012 3.368l2.31-17.139c-7.683-1.127-15.366-2.25-23.05-3.374.792-5.415 1.252-10.129 2.071-15.542 7.074 1.264 14.149 2.528 21.223 3.79l3.232-18.1-21.654-3.866c.736-4.676 1.473-9.35 2.23-14.026 6.978 1.673 13.955 3.347 20.932 5.022L465.276 208c-7.401-1.778-14.803-3.554-22.204-5.33a2809.25 2809.25 0 0 1 2.132-12.477c6.98 1.583 13.961 3.165 20.942 4.746l4.064-17.93c-7.271-1.65-14.543-3.298-21.815-4.946.769-4.267 1.55-8.535 2.342-12.805l20.742 5.151 4.431-17.843-21.751-5.405c.741-3.847 1.494-7.696 2.254-11.548l20.28 5.014 4.413-17.849-21.057-5.207a2444.47 2444.47 0 0 1 2.571-12.374c8.386 2.41 13.13 2.364 21.41 4.99L486 88.456c-83.808-26.776-179.25-33.22-244.192-6.453-24.337 114.036-37.305 221.4-68.032 338.64-3.407 13-14.47 21.89-27.342 28.064-27 11.608-64.033 13.778-84.63-4.91-10.971-10.34-16.174-27.036-12.467-47.579 2.303-12.762 10.883-21.986 20.834-26.378 19.749-7.074 43.492-4.25 58.893 7.95 12.463 9.302 12.318 38.283-3.882 31.82-9.639-6.17-1.964-11.851-8.615-17.378-11.6-7.428-26.42-10.872-38.972-5.57-5.564 2.455-8.887 5.737-10.166 12.822-2.94 16.29.685 24.996 6.985 30.933 18.333 13.49 45.279 10.495 64.068 1.712 10.045-4.82 16.277-11.436 17.511-16.147 30.538-116.518 43.443-224.123 68.293-339.964-11.796-28.344-35.67-41.247-58.84-41.225z'] }); // game-icons.net, by Delapouite, CC BY 3.0

  // ---------------------------------------------------------------- coins
  const COINS = T.COINS = [['cp', 'Copper', 1, '10 to a silver'], ['sp', 'Silver', 10, '10 to a gold'], ['ep', 'Electrum', 50, '2 to a gold'], ['gp', 'Gold', 100, '100 copper'], ['pp', 'Platinum', 1000, '10 gold']];
  const coin = T.coin = (k) => h('i', { class: 'tr-coin ' + k, 'aria-hidden': 'true' }, k.toUpperCase());
  T.split = (cp) => { cp = Math.round(Math.abs(cp)); return [['gp', Math.floor(cp / 100)], ['sp', Math.floor(cp % 100 / 10)], ['cp', cp % 10]].filter((q) => q[1]); };
  T.text = (cp) => (cp < 0 ? '−' : '') + (T.split(cp).map(([k, n]) => n.toLocaleString('en-GB') + ' ' + k.toUpperCase()).join(' ') || '0 CP');
  T.money = (cp) => { const e = h('span', { class: 'tr-money', title: T.text(cp), role: 'img', 'aria-label': T.text(cp) }, cp < 0 ? '−' : ''), l = T.split(cp); for (const [k, n] of l.length ? l : [['cp', 0]]) e.append(h('span', {}, n.toLocaleString('en-GB')), coin(k)); return e; };
  // whole coins only, and no odd coppers on dear things
  const round = T.round = (cp) => { const s = cp >= 100000 ? 1000 : cp >= 10000 ? 100 : cp >= 200 ? 10 : cp >= 100 ? 5 : 1; return Math.max(1, Math.round(cp / s) * s); };

  // ---------------------------------------------------------------- goods
  // name, icon, sold by, price in cp, lb it weighs, what one person uses in a year, extra: { dnd, town: how much more a city uses }
  const G = T.GOODS = {}, CATS = T.CATS = { food: 'Food and drink', stock: 'Animals', stuff: 'Materials and cloth', ore: 'From the mines', gem: 'Gems', fine: 'Spices and luxuries' };
  const put = (cat, list) => { for (const [key, name, ic, unit, cp, lb, use, x] of list) G[key] = Object.assign({ key, cat, name, icon: ic, unit, cp, lb, use }, x); };
  put('food', [
    ['wheat', 'Wheat', 'wheat', '100 lb', 100, 100, 1.5, { dnd: 1 }], ['flour', 'Flour', 'wheat', '100 lb', 200, 100, 0.4, { dnd: 1 }], ['veg', 'Vegetables', 'wheat', '100 lb', 80, 100, 0.8], ['fish', 'Dried fish', 'fishing-net', '100 lb', 400, 100, 0.12],
    ['meat', 'Meat', 'meat', '100 lb', 500, 100, 0.15], ['cheese', 'Cheese', 'barrel', '10 lb', 100, 10, 0.3, { dnd: 1 }], ['salt', 'Salt', 'stone-block', '100 lb', 500, 100, 0.06, { dnd: 1 }], ['ale', 'Ale', 'barrel', 'gallon', 20, 8, 15, { dnd: 1 }], ['wine', 'Wine', 'barrel', 'gallon', 20, 8, 1.5, { dnd: 1, town: 3 }], ['honey', 'Honey', 'barrel', 'lb', 10, 1, 0.5],
  ]);
  put('stock', [
    ['chicken', 'Chicken', 'chicken', 'each', 2, 4, 0.5, { dnd: 1, group: 'chickens' }], ['goat', 'Goat', 'goat', 'each', 100, 60, 0.02, { dnd: 1, group: 'goats' }], ['sheep', 'Sheep', 'sheep', 'each', 200, 80, 0.03, { dnd: 1, group: 'sheep' }], ['pig', 'Pig', 'pig', 'each', 300, 120, 0.03, { dnd: 1, group: 'pigs' }], ['cow', 'Cow', 'cow', 'each', 1000, 300, 0.015, { dnd: 1, group: 'cattle' }],
    ['donkey', 'Donkey', 'donkey', 'each', 800, 0, 0.004, { dnd: 1, group: 'donkeys' }], ['horse', 'Riding horse', 'horse-head', 'each', 7500, 0, 0.004, { dnd: 1, group: 'horses', town: 2 }], ['camel', 'Camel', 'camel', 'each', 5000, 0, 0.0005, { dnd: 1, group: 'camels' }],
  ]);
  put('stuff', [
    ['timber', 'Timber', 'wood-pile', 'cartload', 300, 1000, 0.25], ['stone', 'Building stone', 'stone-block', 'cartload', 400, 1500, 0.08, { town: 2 }], ['wool', 'Wool', 'sheep', 'lb', 20, 1, 1], ['hides', 'Hides', 'animal-hide', 'each', 200, 15, 0.06],
    ['canvas', 'Canvas', 'rolled-cloth', 'sq yard', 10, 1, 0.6, { dnd: 1 }], ['cotton', 'Cotton cloth', 'rolled-cloth', 'sq yard', 50, 1, 0.4, { dnd: 1, town: 2 }], ['linen', 'Linen', 'rolled-cloth', 'sq yard', 500, 1, 0.04, { dnd: 1, town: 3 }], ['tools', 'Iron tools', 'anvil', 'set', 500, 10, 0.05],
  ]);
  put('ore', [
    ['iron', 'Iron', 'ore', '100 lb', 1000, 100, 0.08, { dnd: 1 }], ['coal', 'Coal', 'ore', '100 lb', 50, 100, 0.6], ['tin', 'Tin', 'ore', 'lb', 20, 1, 0.1], ['lead', 'Lead', 'ore', '100 lb', 500, 100, 0.01], ['copper', 'Copper', 'ore', 'lb', 50, 1, 0.3, { dnd: 1 }],
    ['silver', 'Silver', 'gold-bar', 'lb', 500, 1, 0.012, { dnd: 1, town: 3 }], ['gold', 'Gold', 'gold-bar', 'lb', 5000, 1, 0.001, { dnd: 1, town: 4 }], ['platinum', 'Platinum', 'gold-bar', 'lb', 50000, 1, 0.00005, { dnd: 1, town: 4 }], ['mithral', 'Mithral', 'gold-bar', 'lb', 100000, 1, 0.00002, { town: 4 }], ['adamantine', 'Adamantine', 'gold-bar', 'lb', 80000, 1, 0.00002, { town: 4 }],
  ]);
  put('gem', [['amethyst', 'Amethyst', 'gems', 'each', 10000, 0, 0.0004, { dnd: 1, town: 4 }], ['emerald', 'Emerald', 'gems', 'each', 100000, 0, 0.00004, { dnd: 1, town: 4 }], ['sapphire', 'Sapphire', 'gems', 'each', 100000, 0, 0.00004, { dnd: 1, town: 4 }], ['ruby', 'Ruby', 'gems', 'each', 500000, 0, 0.00001, { dnd: 1, town: 4 }], ['diamond', 'Diamond', 'gems', 'each', 500000, 0, 0.00001, { dnd: 1, town: 4 }]]);
  put('fine', [['herbs', 'Healing herbs', 'mushrooms', 'lb', 60, 1, 0.1], ['ginger', 'Ginger', 'mushrooms', 'lb', 100, 1, 0.02, { dnd: 1, town: 3 }], ['pepper', 'Pepper', 'mushrooms', 'lb', 200, 1, 0.03, { dnd: 1, town: 3 }], ['cloves', 'Cloves', 'mushrooms', 'lb', 300, 1, 0.01, { dnd: 1, town: 3 }], ['saffron', 'Saffron', 'mushrooms', 'lb', 1500, 1, 0.002, { dnd: 1, town: 4 }], ['silk', 'Silk', 'rolled-cloth', 'sq yard', 1000, 1, 0.01, { dnd: 1, town: 5 }]]);

  // what farms give, in the goods above: farm name -> [good, how many of the farm's units make one]
  const FROM = { Wheat: ['wheat', 100], Grain: ['wheat', 100], Barley: ['wheat', 100], 'Roots and greens': ['veg', 100], Vegetables: ['veg', 100], 'Beans and peas': ['veg', 100], Fish: ['fish', 100], Beef: ['meat', 100], Mutton: ['meat', 100], 'Pork and ham': ['meat', 100], Poultry: ['meat', 100], 'Rabbit meat': ['meat', 100], Cheese: ['cheese', 10], Wine: ['wine', 1], Honey: ['honey', 1], Hides: ['hides', 1], Wool: ['wool', 1], 'Healing herbs': ['herbs', 1] };
  const SKIP = { 'Young animals': 1 }; // counted from the herds
  // everything else a farm gives becomes a good of its own, so farms for any animal can trade as well
  const goodFor = (name, unit, worth) => {
    if (SKIP[name]) return null; if (FROM[name]) return FROM[name]; const key = 'farm:' + name; if (!G[key]) { const cheap = worth < 0.1, many = cheap ? 100 : 1, one = { gallons: 'gallon', bales: 'bale', yards: 'yard', lb: 'lb' }[unit];
      G[key] = { key, name, cat: /silk|yarn|fibre|dye|wax|feather|pelt|hide|scale|horn|leather|wool|straw|venom|skin|shell|ivory|fur/i.test(name) ? 'stuff' : /mount|drake|animal|young/i.test(name) ? 'stock' : 'food', icon: /milk|cider|wax/i.test(name) ? 'barrel' : /silk|fibre/i.test(name) ? 'rolled-cloth' : 'wheat', unit: many > 1 ? '100 ' + (unit || '') : one || 'each', cp: Math.max(1, Math.round(worth * 100 * many)), lb: many > 1 ? (unit === 'gallons' ? 800 : unit === 'lb' ? 100 : 12) : 1, use: 0, farm: many }; G[key].unit = G[key].unit.trim(); G[key].use = 5 / G[key].cp; }
    return [key, G[key].farm];
  };
  for (const g of Object.values(F.types).flatMap((t) => t.crops || []).concat(...Object.values(F.gives))) goodFor(g[0], g[1], g[3]);

  // ---------------------------------------------------------------- the settlements
  // people, by kind (then by the kind it builds on). Only used to work out how much a place needs and makes
  const FOLK = { hamlet: 70, village: 220, farming: 300, town: 2200, market_town: 2600, city: 9000, harbour_city: 11000, canal_city: 5000, fortified: 7000, castle: 450, frontier_fort: 250, port: 3200, lake_town: 1500, pirate_cove: 500, mining: 900, dwarven: 1800, caravanserai: 260, monastery: 160, wizard_enclave: 200, logging_camp: 160, nomad_camp: 150, wild_camp: 40, ruins: 0, abandoned: 0, ghost_town: 0, destroyed: 0 };
  const PORTS = { port: 1, harbour_city: 2.2, canal_city: 1, pirate_cove: 0.5, caravanserai: 0.8 };
  const def = (s) => MA.SETTLEMENTS[s.type] || {}, base = (s) => def(s).base || s.type, dataOf = (w) => w.trade || {}, own = (w) => w.trade || (w.trade = {});
  T.folk = (s) => (s.wreck || (MA.SettlementFolk && !MA.SettlementFolk.habitable(s)) ? 0 : FOLK[s.type] != null ? FOLK[s.type] : FOLK[base(s)] != null ? FOLK[base(s)] : 200);
  // what a year of digging gives when an ore is Plentiful, in units of the good. The other steps give a share of it
  const DIG = { iron: 3000, coal: 12000, copper: 30000, tin: 30000, lead: 1500, silver: 2000, gold: 120, platinum: 6, mithral: 3, adamantine: 3, amethyst: 60, emerald: 8, sapphire: 8, ruby: 2, diamond: 2 }, SHARE = { 1: 0.08, 1.5: 0.25, 2: 0.55, 3: 1 }, RICH = { 1: 0.6, 2: 1, 3: 1.5 };
  // the mines a settlement works: its own, itself, and any mine on the map that is nearer to it than to other settlements
  const NEAR = 12;
  const minesOf = (w) => {
    const out = new Map(), live = w.settlements.filter((s) => T.folk(s) > 0), add = (s, m) => (out.get(s.id) || out.set(s.id, []).get(s.id)).push(m);
    // one that was bought with its land (trade-land.js) works for its owner, wherever that lives
    const owner = (m) => m.worked && live.find((s) => s.id === m.worked); for (const s of w.settlements) if (O.isMine(s) && owner(s)) add(owner(s), s);
    for (const s of live) { if (O.isMine(s) && !owner(s)) add(s, s); if (MA.hasMine(s)) add(s, s.mine || { id: s.id + '_mine', type: 'mine' }); }
    for (const m of w.markers) { if (m.type !== 'mine') continue; if (owner(m)) { add(owner(m), m); continue; } let best = null, d = NEAR; for (const s of live) { const q = Math.hypot(s.x - m.x, s.y - m.y); if (q < d) { d = q; best = s; } } if (best) add(best, m); }
    return out;
  };
  T.dug = (w, list) => { const out = {}; for (const m of list || []) { const f = O.finds(m, m.caveId && w.caves && w.caves[m.caveId]); for (const k in f.kinds) if (DIG[k] && f.kinds[k]) out[k] = (out[k] || 0) + DIG[k] * (SHARE[f.kinds[k]] || 0) * (RICH[f.rich] || 1); } return out; };

  const std = T.std = (w, k) => (dataOf(w).prices || {})[k] || G[k].cp, SEASON = { winter: { food: 1.2, herbs: 1.35 }, spring: { food: 1.08 }, summer: {}, autumn: { food: 0.9 } };
  // what a year brings in and takes, without trade
  T.heads = (farms) => farms; // trade-sires.js: animals of good breeding give more
  T.boost = () => 1; // trade-spend.js: farms a settlement has paid to improve
  const account = (w, s, mines) => {
    const made = {}, used = {}, n = T.folk(s), add = (k, v) => { if (v > 0) made[k] = (made[k] || 0) + v; }, big = n >= 2000; if (!n) return { made, used, n };
    const L = LK.landOf(w, s), t = s.type, b = base(s), reach = (def(s).r || 1) ** 2, hurt = 1 + (MA.Events ? MA.Events.yieldOf(s, 'food') : 0);
    const grow = b === 'farming' ? 2.5 : 1; add('wheat', L.food * 8 * reach * grow); add('veg', L.food * 4 * reach * grow); add('timber', L.timber * 6 * reach * (t === 'logging_camp' ? 6 : 1)); add('stone', L.stone * 2 * reach); add('fish', L.fish * 4 * reach * (def(s).coastal || t === 'port' ? 3 : 1)); add('herbs', L.herbs * 2 * reach * (t === 'elven' ? 4 : 1));
    if (L.fish > 45 && MA.SeaRoutes && MA.SeaRoutes.isHarbour(w, s)) add('salt', L.fish * 3);
    let farms = []; try { farms = FM.list(w, s); } catch (e) { console.error(e); }
    for (const o of farms.length ? FM.yields(w, T.heads(farms)) : []) { const g = goodFor(o.name, o.unit, o.worth / o.n); if (g) add(g[0], o.n / g[1] * Math.max(0, hurt) * T.boost(s)); }
    const herds = {}; for (const q of farms) for (const e of q.herds) { const k = FA.kind(w, e.kind); if (k) herds[k.group] = (herds[k.group] || 0) + e.n; } for (const k in G) if (G[k].group) add(k, (herds[G[k].group] || 0) * 0.2);
    const dug = T.dug(w, mines); const digs = Math.max(0, 1 + (MA.Events ? MA.Events.yieldOf(s, 'ore') : 0)); for (const k in dug) add(k, dug[k] * digs);
    // what its workshops turn out: a village makes part of what it uses, a town all of it and more of the two crafts it is known for
    const crafts = ['flour', 'ale', 'canvas', 'tools', 'cotton', 'linen'], pick = U.hashStr(s.id + 'craft') % 6, known = big ? [crafts[pick], crafts[(pick + 1 + U.hashStr(s.id + 'two') % 5) % 6]] : t === 'halfling' ? ['ale'] : t === 'monastery' ? ['ale'] : b === 'mining' ? ['tools'] : [];
    crafts.forEach((k, i) => { if (big || i < 4) add(k, G[k].use * n * (big ? G[k].town || 1 : 1) * (known.includes(k) ? (big ? 1.7 : 4) : big ? 1 : 0.7)); });
    const sea = PORTS[t] || 0; if (sea) for (const k of ['ginger', 'pepper', 'cloves', 'saffron', 'silk']) add(k, G[k].use * 25000 * sea); if (t === 'elven') add('silk', 120);
    for (const k in G) { const g = G[k]; used[k] = g.use * n * (big ? g.town || 1 : 1); } used.wheat += (made.flour || 0) * 1.1; if (b === 'castle' || b === 'fortified') { used.iron *= 2.5; used.horse *= 3; } if (made.tools) used.iron += made.tools * 0.05;
    return { made, used, n };
  };

  // the state of everything the prices follow from; a change makes them be worked out again
  T.drift = () => 1; // trade-days.js: prices that rise or fall for a while
  T.press = () => 1; // trade-world.js: what war, events and lost caravans do to a price
  T.foes = () => false; // trade-world.js: two settlements that will not trade with each other
  T.banned = () => false; // trade-dm.js: the DM forbade it
  let cache = null; T.forget = () => { cache = null; };
  T.raw = (w) => {
    const t = performance.now(), net = LK.network(w); if (cache && cache.w === w && cache.net === net && t - cache.t < 1500) return cache; const mines = minesOf(w), se = SEASON[MA.Seasons ? MA.Seasons.of(w) : 'summer'] || {}, at = new Map();
    for (const s of w.settlements) { const a = account(w, s, mines.get(s.id)); a.cost = {}; for (const k in G) { const m = a.made[k] || 0, u = a.used[k] || 0, x = m + u ? (u - m) / (u + m) : 0; a.cost[k] = std(w, k) * (1 + 0.4 * x) * T.drift(w, s, k) * T.press(w, s, k) * (G[k].cat === 'food' && !/ale|wine|salt|honey/.test(k) ? se.food || 1 : k === 'herbs' ? se.herbs || 1 : 1); } at.set(s.id, a); }
    return (cache = { w, net, t: performance.now(), at, mines, done: new Map() });
  };
  // carrying one of it for some days, tolls shared over a cart or a boat full
  const LOAD = { road: 2000, boat: 12000 }, haul = (g, j, mode) => { const lb = g.lb || (g.cat === 'stock' ? 60 : 0.1); return lb * j.days * (mode === 'boat' ? 0.012 : 0.03) + j.toll * 100 * Math.min(1, lb / LOAD[mode]) + g.cp * (0.05 + 0.012 * j.days); }; // the last part is what the merchants live on
  T.haul = haul; const shut = T.shut = (s) => !!(s.harm && s.harm.shut);
  // where merchants can go from here: [{ s, j, mode }]
  T.partners = (w, s) => { const out = [], by = new Map(w.settlements.map((q) => [q.id, q])); if (T.shut(s)) return out; for (const mode of ['road', 'boat']) for (const [id, j] of LK.journeys(w, s, mode)) { const q = by.get(id); if (q && q !== s && !T.shut(q) && !T.foes(w, s, q) && !T.banned(w, s, q) && T.folk(q) && (mode === 'road' || j.fits !== 0)) out.push({ s: q, j, mode }); } return out; };
  // what a place that has some to spare asks for it: more than it is worth at home when somebody within reach will pay for it
  const asks = (w, R, s) => { const a = R.at.get(s.id); if (a.asks) return a.asks; const out = {}, P = T.partners(w, s); for (const k in G) { const made = a.made[k] || 0; if (!(made > (a.used[k] || 0) * 1.05)) continue; let best = null; for (const p of P) { const b = R.at.get(p.s.id); if ((b.used[k] || 0) <= (b.made[k] || 0) * 1.05) continue; const v = b.cost[k] - haul(G[k], p.j, p.mode); if (v > a.cost[k] && (!best || v > best.v)) best = { v, p }; } const set = ((dataOf(w).at || {})[s.id] || {})[k]; out[k] = { price: set || (best ? a.cost[k] + (best.v - a.cost[k]) * 0.3 : a.cost[k]), to: best && best.p }; } return (a.asks = out); };
  T.market = (w, s) => {
    const R = T.raw(w); if (R.done.has(s.id)) return R.done.get(s.id); const a = R.at.get(s.id), P = T.partners(w, s), at = (dataOf(w).at || {})[s.id] || {}, mine = a.n ? asks(w, R, s) : {}, goods = {}, sells = [], needs = [];
    for (const k in G) {
      const g = G[k], made = a.made[k] || 0, used = a.used[k] || 0; if (!a.n || !(made || used)) continue; let price = a.cost[k], from = null, some = false; const ask = mine[k];
      if (ask) price = ask.price; else if (used > made) { for (const p of P) { const q = asks(w, R, p.s)[k]; if (!q) continue; some = true; const v = q.price + haul(g, p.j, p.mode); if (v < (from ? from.v : price)) from = { v, p }; } if (from) price = from.v; }
      const usual = std(w, k), set = at[k]; goods[k] = { key: k, made, used, usual, price: set || round(price), set: !!set, some, from: from && from.p, to: ask ? ask.to : null };
      const over = (made - used) * usual; if (made > used * 1.05 && over > 1500) sells.push([k, over]); else if (used > made * 1.05 && -over > 800) needs.push([k, -over]);
    }
    const top = (l) => { l.sort((x, y) => y[1] - x[1]); return l.filter((q) => q[1] > l[0][1] * 0.02).map((q) => q[0]); }, out = { goods, sells: top(sells), needs: top(needs), folk: a.n, partners: new Set(P.map((p) => p.s.id)).size, mines: R.mines.get(s.id) || [] }; R.done.set(s.id, out); return out;
  };
  // a settlement's own money, until the DM writes in another sum
  T.treasury = (w, s) => { const o = dataOf(w), q = (o.gp || {})[s.id], n = T.folk(s); return Math.max(0, (q != null ? q : Math.round(n * (n >= 2000 ? 2.6 : 1.4) * (0.75 + (U.hashStr(s.id + 'gold') % 100) / 200)) * 100) + ((o.flow || {})[s.id] || 0)); };
  // money that came in or went out as time passed
  T.pay = (w, s, cp) => { const o = own(w), f = o.flow = o.flow || {}; f[s.id] = Math.round((f[s.id] || 0) + (cp < 0 ? Math.max(cp, -T.treasury(w, s)) : cp)); };

  // the DM's own numbers. A null takes one away again
  const edit = T.edit = (fn) => { const e = app().worldEd; if (e) e.checkpoint(); fn(own(world())); T.forget(); app().changed(); UI.refreshPanel(); };
  const store = (o, key, k, v) => { const q = o[key] = o[key] || {}; if (v == null) delete q[k]; else q[k] = v; if (!Object.keys(q).length) delete o[key]; };
  T.setPrice = (k, cp) => edit((o) => store(o, 'prices', k, cp && Math.round(cp) !== G[k].cp ? Math.max(1, Math.round(cp)) : null));
  T.setAt = (s, k, cp) => edit((o) => { const at = o.at = o.at || {}; store(at, s.id, k, cp ? Math.max(1, Math.round(cp)) : null); if (!Object.keys(at).length) delete o.at; });
  T.setTreasury = (s, cp) => edit((o) => { if (o.flow) delete o.flow[s.id]; store(o, 'gp', s.id, cp == null ? null : Math.max(0, Math.round(cp))); });

  // undo and redo take the DM's numbers along
  const WE = MA.WorldEditor.prototype, snap = WE.snap, restore = WE.restore;
  WE.snap = function (...a) { const s = snap.apply(this, a); s.vec = s.vec.slice(0, -1) + ',"trade":' + JSON.stringify(this.world.trade || null) + '}'; return s; };
  WE.restore = function (s, ...a) { const v = JSON.parse(s.vec); if ('trade' in v) { if (v.trade) this.world.trade = v.trade; else delete this.world.trade; } T.forget(); return restore.call(this, s, ...a); };

  // ---------------------------------------------------------------- mines count in Resources
  if (LK) { const was = LK.landOf; LK.landOf = function (w, s) { const out = was.call(this, w, s), mine = O.isMine(s) ? s : MA.hasMine(s) ? s.mine || { type: 'mine' } : null; if (mine && 'ore' in out && !s.wreck) { const f = O.finds(mine, mine.caveId && w.caves && w.caves[mine.caveId]), v = Object.keys(f.kinds).reduce((a, k) => a + (DIG[k] ? SHARE[f.kinds[k]] || 0 : 0), 0) * (RICH[f.rich] || 1), cut = MA.Events ? MA.Events.yieldOf(s, 'ore') : 0; out.ore = Math.min(100, Math.round(out.ore + (100 - out.ore) * (1 - Math.exp(-v * 0.8)) * Math.max(0, 1 + Math.min(0, cut)))); } return out; }; }
  const oreSig = (w) => w.settlements.map((s) => { const m = O.isMine(s) ? s : s.mine; return m && m.finds ? s.id + JSON.stringify(m.finds.kinds) + m.finds.rich : m || MA.hasMine(s) ? s.id : ''; }).join('') + w.markers.filter((m) => m.type === 'mine').map((m) => m.id + (m.worked || '') + JSON.stringify(m.finds || 0)).join('');
  let sig = '';

  // ---------------------------------------------------------------- the Market section
  const change = (q) => { const r = q.price / q.usual; return r > 1.03 ? h('span', { class: 'tr-up', title: 'Dearer than usual' }, `▲ ${Math.round((r - 1) * 100)}%`) : r < 0.97 ? h('span', { class: 'tr-down', title: 'Cheaper than usual' }, `▼ ${Math.round((1 - r) * 100)}%`) : h('span', { class: 'tr-same' }, 'usual'); };
  const days = (d) => { d = Math.max(1, Math.round(d)); return d + (d === 1 ? ' day' : ' days'); }, seen = (s) => app().dmMode || !(s.hidden || s.hid);
  const why = (q) => (q.set ? 'You set this price.' : q.from && seen(q.from.s) ? `Comes from ${q.from.s.name}, ${days(q.from.j.days)} ${q.from.mode === 'boat' ? 'by boat' : 'by road'}.` : q.to && seen(q.to.s) ? `Goes to ${q.to.s.name}, ${days(q.to.j.days)} ${q.to.mode === 'boat' ? 'by boat' : 'by road'}.` : q.used > q.made ? q.some ? 'Bringing it in would cost more.' : 'Nobody within reach has any to spare.' : 'Made here.');
  const row = (q) => { const g = G[q.key]; return h('div', { class: 'tr-row', title: why(q) }, h('span', { html: icon(g.icon) }), h('span', {}, g.name + ' ', h('small', {}, g.unit)), T.money(q.price), change(q)); };
  const isShown = new Set();
  const list = (s, M, name, every) => { const keys = every.slice(0, 15), id = s.id + name, all = isShown.has(id), box = h('div', {}, h('h5', {}, name)); if (!keys.length) box.appendChild(h('p', { class: 'hint' }, name === 'Sells' ? 'Nothing to spare.' : 'It has all it needs.')); for (const k of keys.slice(0, all ? 15 : 3)) box.appendChild(row(M.goods[k])); if (keys.length > 3) box.appendChild(h('button', { type: 'button', class: 'tr-more', onclick: () => { if (all) isShown.delete(id); else isShown.add(id); UI.refreshPanel(); } }, all ? 'Show fewer' : `Show ${keys.length - 3} more`)); return box; };
  let moreOpen = false; T.boxes = []; // more parts of the Market section, from other files: (w, s) => element or null
  const marketBox = (w, s) => {
    const box = h('div', { class: 'tr-market' }, h('div', { class: 'form-h' }, 'Market')), M = T.market(w, s); if (!M.folk) { box.appendChild(h('p', { class: 'hint' }, 'Nobody lives here to buy or sell.')); return box; }
    if (app().dmMode) box.appendChild(h('div', { class: 'tr-purse' }, h('span', {}, 'Treasury'), T.money(T.treasury(w, s)))); const more = T.boxes.map((f) => f(w, s)).filter(Boolean); box.append(list(s, M, 'Sells', M.sells), list(s, M, 'Needs', M.needs)); if (more.length) box.append(h('details', { class: 'tr-spend tr-extra', open: moreOpen, ontoggle: (e) => { moreOpen = e.target.open; } }, h('summary', {}, app().dmMode ? 'More: what moves prices, spending and animals' : 'What moves its prices'), more));
    const dug = Object.entries(T.dug(w, M.mines)).sort((a, b) => b[1] * G[b[0]].cp - a[1] * G[a[0]].cp).slice(0, 3); if (dug.length) box.appendChild(h('p', { class: 'hint' }, `Its ${M.mines.length > 1 ? 'mines dig' : 'mine digs'} ${dug.map(([k, n]) => G[k].name.toLowerCase()).join(', ')}.`)); if (T.shut(s)) box.appendChild(h('p', { class: 'hint' }, 'It is closed off, so no merchants come.')); else if (!M.partners) box.appendChild(h('p', { class: 'hint' }, 'No road or boat reaches it, so prices are its own. Link it to other places to bring them down.'));
    box.appendChild(h('div', { class: 'btn-row' }, h('button', { type: 'button', class: 'btn', onclick: () => T.open('towns', s.id) }, app().dmMode ? 'All goods and prices' : 'All goods'), T.routesOf && world().trade && world().trade.days && app().mode === 'world' ? h('button', { type: 'button', class: 'btn', onclick: () => T.routesOf(s) }, 'Trade routes') : null)); return box;
  };
  const props = UI.propsPanel; UI.propsPanel = function (ed, ...a) {
    try { const w = world(); if (w && ed && (ed.kind === 'world' || ed.kind === 'town')) { const q = w.id + oreSig(w); if (q !== sig) { sig = q; LK.forget(); T.forget(); } } } catch (e) { console.error(e); }
    const el = props.call(this, ed, ...a); try {
      if (!ed || !el.querySelector || el.classList.contains('ld-panel') || (ed.multiList && ed.multiList())) return el; const o = ed.sel && ed.getSel && ed.getSel(), s = ed.kind === 'world' && o && ed.sel.type === 'settlement' ? o : ed.kind === 'town' && !ed.sel ? ed.stl : null; if (!s) return el;
      const box = marketBox(world(), s), at = el.querySelector(':scope > .lk') || el.querySelector(':scope > .form'); if (at) el.insertBefore(box, at); else el.appendChild(box);
    } catch (e) { console.error(e); } return el;
  };

  // ---------------------------------------------------------------- Codex > Trade
  const st = { tab: 'prices', at: '', find: '' };
  // a price in gold, silver or copper, whichever reads best
  const field = T.field = (label, cp, on) => { let unit = cp >= 100 ? 100 : cp >= 10 ? 10 : 1; const n = h('input', { type: 'number', min: 0, step: 'any', value: cp / unit, 'aria-label': label }), u = h('select', { 'aria-label': label + ', coin' }, [[1, 'CP'], [10, 'SP'], [50, 'EP'], [100, 'GP'], [1000, 'PP']].map(([v, t]) => h('option', { value: v, selected: v === unit }, t))); const go = () => { const v = parseFloat(n.value); if (v >= 0 && isFinite(v)) on(Math.round(v * unit)); }; n.addEventListener('change', go); u.addEventListener('change', () => { unit = +u.value; go(); }); return h('span', { class: 'tr-field' }, n, u); };
  const back = (label, on) => h('button', { type: 'button', class: 'tr-undo', title: label, 'aria-label': label, onclick: on }, '↺');
  const table = (heads, body) => h('table', { class: 'tr-table' }, h('thead', {}, h('tr', {}, heads.map((t) => h('th', {}, t)))), h('tbody', {}, body));
  const byCat = (keys, cols, line) => Object.keys(CATS).flatMap((c) => { const l = keys.filter((k) => G[k].cat === c); return l.length ? [h('tr', { class: 'tr-cat' }, h('td', { colspan: cols }, CATS[c]))].concat(l.map(line)) : []; });
  const nameCell = (g) => h('td', {}, h('span', { html: icon(g.icon) }), ' ' + g.name, g.dnd ? null : h('small', { title: 'Not in the D&D price list' }, ' *'));
  const pages = {
    prices(w, draw) {
      const dm = app().dmMode, places = w.settlements.filter(seen).map((s) => [s, T.market(w, s)]).filter((q) => q[1].folk), keys = Object.keys(G).filter((k) => G[k].name.toLowerCase().includes(st.find.toLowerCase()));
      const best = (k, sign) => places.reduce((b, [s, M]) => { const q = M.goods[k]; return q && (sign < 0 ? q.made > q.used : q.used > q.made) && (!b || (q.price - b.p) * sign > 0) ? { s, p: q.price } : b; }, null), cell = (b) => h('td', {}, b ? [T.money(b.p), h('small', {}, ' ' + b.s.name)] : h('small', {}, 'nowhere'));
      const line = (k) => { const g = G[k], own = !!(dataOf(w).prices || {})[k]; return h('tr', {}, nameCell(g), h('td', {}, g.unit), h('td', {}, dm ? [field('Usual price of ' + g.name, std(w, k), (v) => { T.setPrice(k, v); draw(); }), own ? back(`Back to ${T.text(g.cp)}`, () => { T.setPrice(k, null); draw(); }) : null] : T.money(std(w, k))), cell(best(k, -1)), cell(best(k, 1))); };
      return [h('p', {}, dm ? 'The usual price of everything, from the D&D price list. Change one and every market follows. ' : 'What things usually cost. ', h('small', {}, '* not in the D&D list, set to match it.')), table(['Goods', 'Sold by', 'Usual price', 'Cheapest where made', 'Dearest where needed'], byCat(keys, 5, line))];
    },
    towns(w, draw) {
      const dm = app().dmMode, places = w.settlements.filter(seen).filter((s) => T.folk(s)).sort((a, b) => (a.name || '').localeCompare(b.name || '')); if (!places.length) return [h('p', {}, 'There are no settlements with people in this world yet.')];
      const s = places.find((q) => q.id === st.at) || places[0]; st.at = s.id; const M = T.market(w, s), pick = h('select', { 'aria-label': 'Settlement' }, places.map((q) => h('option', { value: q.id, selected: q === s }, q.name || def(q).name))); pick.addEventListener('change', () => { st.at = pick.value; draw(); });
      const keys = Object.keys(M.goods).filter((k) => G[k].name.toLowerCase().includes(st.find.toLowerCase())), state = (k) => (M.goods[k].made > M.goods[k].used * 1.05 ? h('b', { class: 'tr-down' }, 'Sells') : M.goods[k].used > M.goods[k].made * 1.05 ? h('b', { class: 'tr-up' }, 'Needs') : h('small', {}, 'Has enough'));
      const gp = (dataOf(w).gp || {})[s.id] != null || !!(dataOf(w).flow || {})[s.id]; const line = (k) => { const q = M.goods[k], g = G[k]; return h('tr', {}, nameCell(g), h('td', {}, g.unit), h('td', {}, state(k)), h('td', {}, dm ? [field(`Price of ${g.name} in ${s.name}`, q.price, (v) => { T.setAt(s, k, v || null); draw(); }), q.set ? back('Let the market set it again', () => { T.setAt(s, k, null); draw(); }) : null] : T.money(q.price)), h('td', {}, change(q)), h('td', {}, h('small', {}, why(q)))); };
      return [h('div', { class: 'tr-top' }, h('label', {}, 'Settlement ', pick), dm ? h('span', {}, 'Treasury ', field('Treasury of ' + s.name, T.treasury(w, s), (v) => { T.setTreasury(s, v); draw(); }), gp ? back('Back to the usual sum', () => { T.setTreasury(s, null); draw(); }) : null) : null), table(['Goods', 'Sold by', '', 'Price here', 'Against usual', 'Why'], byCat(keys, 6, line))];
    },
    money() {
      const n = h('input', { type: 'number', min: 0, step: 'any', value: 150, 'aria-label': 'Amount' }), u = h('select', { 'aria-label': 'Coin' }, COINS.map(([k]) => h('option', { value: k, selected: k === 'gp' }, k.toUpperCase()))), out = h('div', { class: 'tr-coins', 'aria-live': 'polite' }); const card = (k, a, b) => h('div', {}, coin(k), h('b', {}, a), b ? h('span', {}, b) : null);
      const go = () => { const cp = Math.max(0, parseFloat(n.value) || 0) * COINS.find((c) => c[0] === u.value)[2]; out.innerHTML = ''; for (const [k, , v] of COINS) out.appendChild(card(k, (cp / v).toLocaleString('en-GB', { maximumFractionDigits: 2 }))); }; n.addEventListener('input', go); u.addEventListener('change', go); go();
      return [h('div', { class: 'tr-coins' }, COINS.map(([k, name, , note]) => card(k, name, note))), h('p', { class: 'tr-top' }, h('label', {}, 'Change ', n), u, ' into'), out];
    },
  };
  T.open = (tab, id) => {
    const w = world(); if (!w) return; if (tab) st.tab = tab; const sel = app().worldEd && app().worldEd.getSel && app().worldEd.sel && app().worldEd.sel.type === 'settlement' && app().worldEd.getSel(); if (id || sel) st.at = id || sel.id; st.find = ''; const tabs = h('div', { class: 'tr-tabs', role: 'tablist' }), find = h('input', { type: 'search', placeholder: 'Find goods…', 'aria-label': 'Find goods' }), page = h('div', { class: 'tr-page' }), body = h('div', { class: 'tr-book' }, h('div', { class: 'tr-bar' }, tabs, find), page);
    const draw = () => { const y = page.scrollTop, f = document.activeElement && page.contains(document.activeElement) ? document.activeElement.getAttribute('aria-label') : null; tabs.innerHTML = ''; for (const [k, t] of [['prices', 'Prices'], ['towns', 'Settlements'], ['money', 'Money']]) tabs.appendChild(h('button', { type: 'button', role: 'tab', 'aria-selected': String(st.tab === k), class: st.tab === k ? 'on' : '', onclick: () => { st.tab = k; page.scrollTop = 0; draw(); } }, t)); find.style.visibility = st.tab === 'money' ? 'hidden' : ''; page.innerHTML = ''; page.append(...pages[st.tab](w, draw)); page.scrollTop = y; if (f) { const e = [...page.querySelectorAll('[aria-label]')].find((q) => q.getAttribute('aria-label') === f); if (e) e.focus({ preventScroll: true }); } };
    find.addEventListener('input', () => { st.find = find.value.trim(); draw(); }); draw(); MA.dom.modal({ title: 'Trade of ' + w.name, body, wide: true, buttons: [{ label: 'Close', value: null, primary: true }] });
  };
  MA.Codex.add({ key: 'trade', label: 'Trade', note: 'Prices, markets and money', icon: 'coins', order: 80, open: () => T.open() });
})(window.MA);
