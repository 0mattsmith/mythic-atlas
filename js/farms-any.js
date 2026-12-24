/* D&D Map Builder - a farm for any animal: alligators, bears, griffons, or a kind the user made.

   Nobody writes these farms down one by one. MA.FARMS.types['any-' + kind] is worked out when somebody asks for it, from
   the group of the animal (BY), its size, danger and love of water. They are not in Object.keys(types), so nothing picks
   them by itself: only the user does. Saved like every other kind of farm: building.farm / herd.t / settlement.farming = 'any-alligator'.

   BY { group: { herd: the most on one farm, grow: share a day, look, goods, like: whose shape the plan draws ('none' = not drawn),
                 sire: [one, many, females to one male, cost, keep], gives: as in farms-list.js } }
   KIND the same for single kinds that give something else. Loaded between farms-list.js and farms.js. */
'use strict';
(function (MA) {
  const F = MA.FARMS, L = MA.FAUNA, FA = MA.Fauna, cap = (t) => t.replace(/(^|[\s-])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase());
  const BY = {
    bears: { herd: 8, grow: 0.0015, look: 'mud', goods: { food: 2 }, like: 'bears', sire: ['male', 'males', 4, 60, 6], gives: [['Bear meat', 'lb', 40, 0.05], ['Pelts', '', 0.2, 8], ['Bear fat', 'lb', 9, 0.1]] },
    wolves: { herd: 14, grow: 0.004, look: 'pasture', goods: {}, like: 'dogs', sire: ['male', 'males', 4, 25, 3], gives: [['Pelts', '', 0.3, 4], ['Trained animals', '', 0.15, 40]] },
    bigcats: { herd: 6, grow: 0.0015, look: 'pasture', goods: {}, like: 'bigcats', sire: ['tom', 'toms', 4, 150, 8], gives: [['Pelts', '', 0.15, 20], ['Trained animals', '', 0.1, 120]] },
    foxes: { herd: 24, grow: 0.01, look: 'pasture', goods: {}, like: 'cats', sire: ['dog fox', 'dog foxes', 5, 1, 0.2], gives: [['Pelts', '', 1.4, 2]] },
    deer: { herd: 40, grow: 0.005, look: 'pasture', goods: { food: 3 }, like: 'goats', sire: ['stag', 'stags', 12, 12, 0.6], gives: [['Venison', 'lb', 40, 0.08], ['Hides', '', 0.3, 1.5], ['Antlers', '', 0.5, 0.8]] },
    boars: { herd: 16, grow: 0.009, look: 'mud', goods: { food: 3 }, like: 'pigs', sire: ['boar', 'boars', 8, 8, 0.7], gives: [['Boar meat', 'lb', 95, 0.07], ['Hides', '', 0.6, 1]] },
    grazers: { herd: 30, grow: 0.004, look: 'pasture', goods: { food: 3 }, like: 'cattle', sire: ['bull', 'bulls', 15, 25, 1.5], gives: [['Meat', 'lb', 80, 0.05], ['Hides', '', 0.2, 2], ['Horn', 'lb', 0.5, 0.3]] },
    giants: { herd: 6, grow: 0.0008, look: 'mud', goods: { food: 1 }, like: 'giants', sire: ['bull', 'bulls', 5, 300, 20], gives: [['Working animals', '', 0.06, 400], ['Ivory', 'lb', 1.2, 3]] },
    small: { herd: 60, grow: 0.015, look: 'pasture', goods: { food: 1 }, like: 'cats', sire: ['male', 'males', 8, 0.2, 0.03], gives: [['Meat', 'lb', 4, 0.04], ['Pelts', '', 2, 0.1]] },
    banks: { herd: 20, grow: 0.006, look: 'pond', goods: {}, like: 'cats', sire: ['male', 'males', 4, 3, 0.3], gives: [['Fine pelts', '', 0.8, 3], ['Musk', 'oz', 1, 1]] },
    birds: { herd: 30, grow: 0.008, look: 'pasture', goods: { food: 1 }, like: 'waterfowl', sire: ['cock', 'cocks', 5, 2, 0.1], gives: [['Feathers', 'lb', 0.4, 0.8], ['Eggs', '', 8, 0.02], ['Trained birds', '', 0.1, 12]] },
    reptiles: { herd: 24, grow: 0.004, look: 'mud', goods: { food: 2 }, like: 'reptiles', sire: ['male', 'males', 6, 15, 1], gives: [['Leather', 'hides', 0.4, 6], ['Meat', 'lb', 22, 0.06], ['Eggs', '', 12, 0.03]] },
    crawlers: { herd: 30, grow: 0.01, look: 'mud', goods: {}, like: 'none', gives: [['Venom', 'vials', 1.5, 3], ['Chitin', 'lb', 4, 0.2]] },
    wonders: { herd: 6, grow: 0.001, look: 'pasture', goods: {}, like: 'horses', sire: ['male', 'males', 4, 500, 15], gives: [['Trained mounts', '', 0.08, 400], ['Rare feathers', '', 6, 1]] },
    fish: { herd: 600, grow: 0.01, look: 'pond', goods: { fish: 7 }, like: 'none', gives: [['Fish', 'lb', 0.9, 0.04]] },
    sharks: { herd: 8, grow: 0.0015, look: 'pond', goods: { fish: 3 }, like: 'none', gives: [['Shark meat', 'lb', 60, 0.03], ['Sharkskin', 'hides', 0.3, 4], ['Shark teeth', '', 30, 0.05]] },
    whales: { herd: 4, grow: 0.0005, look: 'pond', goods: { fish: 2 }, like: 'none', sire: ['bull', 'bulls', 3, 400, 30], gives: [['Whale oil', 'gallons', 40, 0.3], ['Ambergris', 'oz', 1, 10]] },
    seals: { herd: 40, grow: 0.004, look: 'pond', goods: { fish: 1 }, like: 'pigs', sire: ['bull', 'bulls', 12, 10, 1], gives: [['Pelts', '', 0.3, 3], ['Seal oil', 'gallons', 3, 0.3]] },
    deep: { herd: 200, grow: 0.01, look: 'pond', goods: { fish: 4 }, like: 'none', gives: [['Shellfish', 'lb', 1.5, 0.06]] },
  };
  const snake = { like: 'none', gives: [['Snakeskin', 'hides', 1.2, 1.5], ['Venom', 'vials', 2, 3]] }, tame = { gives: [['Trained animals', '', 0.12, 80]] }, turtle = { gives: [['Turtle meat', 'lb', 5, 0.08], ['Shells', '', 0.4, 1.5], ['Eggs', '', 10, 0.02]] }, ink = { herd: 20, gives: [['Ink', 'vials', 6, 0.8], ['Octopus and squid', 'lb', 10, 0.05]] };
  const KIND = {
    adder: snake, rattlesnake: snake, 'snake-water': snake, constrictor: { like: 'none', gives: [['Snakeskin', 'hides', 1.2, 8]] }, 'turtle-snapping': turtle, turtle: Object.assign({ herd: 20 }, turtle), basilisk: { herd: 3, gives: [['Basilisk scales', '', 12, 3], ['Venom', 'vials', 3, 15]] },
    hydra: { herd: 2, gives: [['Hydra blood', 'vials', 6, 25], ['Hydra scales', '', 20, 2]] }, 'lizard-giant': { gives: [['Trained mounts', '', 0.12, 60], ['Leather', 'hides', 0.3, 5]] },
    hippo: { herd: 10, goods: { food: 3 }, gives: [['Hippo meat', 'lb', 120, 0.05], ['Ivory', 'lb', 0.5, 3], ['Hides', '', 0.1, 6]] }, rhino: { gives: [['Rhino horn', 'lb', 0.6, 8], ['Hides', '', 0.1, 8]] }, mammoth: { gives: [['Mammoth wool', 'lb', 14, 0.3], ['Working animals', '', 0.06, 500], ['Ivory', 'lb', 2, 3]] },
    'horse-wild': { like: 'horses', gives: [['Young animals', '', 0.18, 25]] }, 'camel-wild': { like: 'donkeys', gives: [['Camel milk', 'gallons', 60, 0.03], ['Young animals', '', 0.16, 35]] }, catoblepas: { herd: 3, goods: {}, gives: [['Foul-smelling musk', 'oz', 8, 2], ['Hides', '', 0.1, 20]] },
    frog: { like: 'none', gives: [['Frog legs', 'lb', 0.5, 0.1]] }, 'salamander-giant': { like: 'reptiles', gives: [['Healing slime', 'vials', 2, 2]] }, 'toad-giant': { like: 'none', gives: [['Toad venom', 'vials', 2, 3], ['Meat', 'lb', 10, 0.04]] },
    leech: { herd: 400, gives: [['Healers\' leeches', '', 6, 0.05]] }, 'spider-giant': { look: 'webs', gives: [['Spider silk', 'yards', 18, 0.8], ['Venom', 'vials', 3, 3]] }, 'beetle-fire': { gives: [['Glowing glands', '', 1.5, 2], ['Chitin', 'lb', 3, 0.2]] },
    unicorn: { gives: [['Shed tail hair', 'strands', 12, 5]] }, wisp: { like: 'none', gives: [['Wisp lanterns', '', 1.5, 20]] }, cockatrice: { herd: 12, like: 'chickens', gives: [['Feathers', 'lb', 1, 2], ['Stone dust', 'oz', 4, 2]] }, bulette: { herd: 2, like: 'giants', gives: [['Armour plates', '', 3, 25]] }, wyvern: { gives: [['Trained mounts', '', 0.05, 800], ['Wyvern venom', 'vials', 3, 20]] },
    sturgeon: { herd: 80, gives: [['Caviar', 'lb', 1.2, 3], ['Fish', 'lb', 12, 0.05]] }, 'catfish-giant': { herd: 8, gives: [['Fish', 'lb', 90, 0.04]] }, tuna: { herd: 100, gives: [['Fish', 'lb', 40, 0.05]] }, dolphin: tame, 'dolphin-river': tame, orca: tame, octopus: ink, 'octopus-giant': Object.assign({}, ink, { herd: 2 }), 'squid-giant': Object.assign({}, ink, { herd: 2 }),
    ray: { herd: 20, gives: [['Ray skin', 'hides', 0.4, 4], ['Fish', 'lb', 15, 0.04]] }, 'turtle-dragon': { herd: 1, gives: [['Dragon turtle scales', '', 6, 40]] },
  };
  for (const g in BY) { const b = BY[g]; F.gives[g] = b.gives; if (b.sire) { const [one, many, per, cost, keep] = b.sire; F.sires[g] = { one, many, per, cost, keep }; } if (L.groups[g] && !L.groups[g].like) L.groups[g].like = b.like; }
  F.givesOf = (key, q) => (KIND[key] && KIND[key].gives) || (q && F.gives[q.group]) || [];
  F.shapeOf = (key, q) => (KIND[key] && KIND[key].like) || (L.groups[q.group] || {}).like || q.group;
  // how many fit on a farm and how fast they breed. A small pack in the wild means a small herd here
  const herdOf = (key, q) => { const most = (KIND[key] || {}).herd || (BY[q.group] || {}).herd || 12, hi = Math.max(2, Math.min(most, Math.round((q.size || [2, 8])[1] * 2.5))); return most < 2 ? [1, 1] : [Math.max(1, Math.round(hi / 3)), hi]; };
  const fit = (key, q) => { const b = BY[q.group]; if (b) { if (!q.herd) q.herd = herdOf(key, q); if (!q.grow) q.grow = b.grow * (q.dnd ? 0.6 : 1); } return q; };
  for (const k in L.kinds) fit(k, L.kinds[k]);

  const TEXT = {
    fierce: ['High walls, a double gate, and a board that counts the days since the last accident.', 'Feeding is at dusk. Visitors stay behind the white line.'], fishy: ['Deep ponds with strong sluice gates, and nets drying along the bank.', 'The water is changed every week, and counted for heads every morning.'], calm: ['Good fences, fresh straw, and a keeper who knows every one of them.', 'It was a strange idea ten years ago. Now the neighbours want to buy in.'],
  };
  const build = (key, q) => {
    const b = BY[q.group] || {}, one = KIND[key] || {}, like = Object.values(F.types).find((t) => t.group === q.group && !t.only) || {}, wet = q.water || q.mud, mood = q.danger >= 2 ? 'fierce' : q.water ? 'fishy' : 'calm', look = one.look || (wet ? 'pond' : b.look || like.look || 'pasture'), many = q.many;
    return { name: cap(q.one) + ' Farm', cat: 'any', any: key, icon: FA.iconOf(q), look, cols: like.cols || (look === 'pond' ? ['#a3b56a', '#6f9fa8'] : look === 'mud' ? ['#a98f62', '#8f764c'] : look === 'webs' ? ['#8f9670', '#e4dfd6'] : ['#a9ba66', '#98ab58']), land: {}, goods: one.goods || b.goods || like.goods || {}, group: q.group, only: [key], dnd: q.dnd, texts: TEXT[mood],
      about: mood === 'fierce' ? `Everybody here carries a long pole. The ${many} are fed at dusk, and nobody is ever late.` : mood === 'fishy' ? `Ponds full of ${many} step down to the shore, and every meal here tastes a little of them.` : `Other places keep cows. Here they keep ${many}, and have an answer ready for every joke about it.` };
  };
  const ID = /^any-(.+)$/, cache = new Map(), pets = /^(dogs|cats)$/;
  F.anyKey = (kind) => 'any-' + kind;
  const plain = F.types;
  F.types = new Proxy(plain, { get(o, k) {
    if (k in o || typeof k !== 'string') return o[k]; const m = ID.exec(k); if (!m) return undefined; const w = MA.app && MA.app.world, q = FA.kind(w, m[1]); if (!q || !L.groups[q.group] || pets.test(q.group)) return undefined;
    const had = cache.get(k); if (had && had.q === q) return had.t; const t = build(m[1], q); cache.set(k, { q, t }); return t;
  } });
  // every animal that can have a farm of its own in this world: [{ group, items: [[key of the farm, kind]] }]
  F.anyList = (w) => Object.entries(L.groups).filter(([g]) => !pets.test(g)).sort((a, b) => (a[1].farm || 0) - (b[1].farm || 0)).map(([g, v]) => ({ group: v.name, items: FA.keys(w).map((k) => [F.anyKey(k), FA.kind(w, k)]).filter(([, q]) => q.group === g && !FA.barred(w, q)) })).filter((g) => g.items.length);
})(window.MA);
