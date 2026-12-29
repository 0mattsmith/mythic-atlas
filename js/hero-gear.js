/* D&D Map Builder - what a player character can carry: weapons, armour, packs and other goods, with prices in copper and
   weights in pounds. MA.HeroGear. From the System Reference Document 5.2.1 (see CREDITS.md).
   A character keeps items as [{ id, n, on }]: on = worn, or in the hand. An item of the DM's own is { id: 'own', name, n, note }.
   G.get(id)   G.weapons / G.armour / G.goods   G.unpack(['dagger*2', 'burglar'])   a pack opens into the things in it */
'use strict';
(function (MA) {
  const G = MA.HeroGear = {}, GP = 100, SP = 10, all = {};
  const slug = (n) => n.toLowerCase().replace(/[’']/g, '').replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
  // ---------- weapons: name | dice, kind | properties | mastery | pounds | copper
  const MASTERY = G.MASTERY = {
    Cleave: 'A hit in melee lets you strike a second foe beside the first.', Graze: 'A miss still does damage equal to the ability bonus.', Nick: 'The extra attack with a light weapon is part of the attack action, not a bonus action.', Push: 'A hit pushes a creature up to 10 feet away.',
    Sap: 'The target has disadvantage on its next attack.', Slow: 'A hit slows the target by 10 feet until your next turn.', Topple: 'The target makes a Constitution saving throw or falls over.', Vex: 'Your next attack on the same target has advantage.',
  };
  const W = `simple melee
Club|1d4 Bludgeoning|light|Slow|2|10
Dagger|1d4 Piercing|finesse light thrown:20/60|Nick|1|200
Greatclub|1d8 Bludgeoning|two|Push|10|20
Handaxe|1d6 Slashing|light thrown:20/60|Vex|2|500
Javelin|1d6 Piercing|thrown:30/120|Slow|2|50
Light hammer|1d4 Bludgeoning|light thrown:20/60|Nick|2|200
Mace|1d6 Bludgeoning||Sap|4|500
Quarterstaff|1d6 Bludgeoning|versatile:1d8|Topple|4|20
Sickle|1d4 Slashing|light|Nick|2|100
Spear|1d6 Piercing|thrown:20/60 versatile:1d8|Sap|3|100
simple ranged
Dart|1d4 Piercing|finesse thrown:20/60|Vex|0.25|5
Light crossbow|1d8 Piercing|shoots:bolt range:80/320 loading two|Slow|5|2500
Shortbow|1d6 Piercing|shoots:arrow range:80/320 two|Vex|2|2500
Sling|1d4 Bludgeoning|shoots:bullet range:30/120|Slow|0|10
martial melee
Battleaxe|1d8 Slashing|versatile:1d10|Topple|4|1000
Flail|1d8 Bludgeoning||Sap|2|1000
Glaive|1d10 Slashing|heavy reach two|Graze|6|2000
Greataxe|1d12 Slashing|heavy two|Cleave|7|3000
Greatsword|2d6 Slashing|heavy two|Graze|6|5000
Halberd|1d10 Slashing|heavy reach two|Cleave|6|2000
Lance|1d10 Piercing|heavy reach two|Topple|6|1000
Longsword|1d8 Slashing|versatile:1d10|Sap|3|1500
Maul|2d6 Bludgeoning|heavy two|Topple|10|1000
Morningstar|1d8 Piercing||Sap|4|1500
Pike|1d10 Piercing|heavy reach two|Push|18|500
Rapier|1d8 Piercing|finesse|Vex|2|2500
Scimitar|1d6 Slashing|finesse light|Nick|3|2500
Shortsword|1d6 Piercing|finesse light|Vex|2|1000
Trident|1d8 Piercing|thrown:20/60 versatile:1d10|Topple|4|500
Warhammer|1d8 Bludgeoning|versatile:1d10|Push|5|1500
War pick|1d8 Piercing|versatile:1d10|Sap|2|500
Whip|1d4 Slashing|finesse reach|Slow|3|200
martial ranged
Blowgun|1 Piercing|shoots:needle range:25/100 loading|Vex|1|1000
Hand crossbow|1d6 Piercing|shoots:bolt range:30/120 light loading|Vex|3|7500
Heavy crossbow|1d10 Piercing|shoots:bolt range:100/400 heavy loading two|Push|18|5000
Longbow|1d8 Piercing|shoots:arrow range:150/600 heavy two|Slow|2|5000
Musket|1d12 Piercing|shoots:shot range:40/120 loading two|Slow|10|50000
Pistol|1d10 Piercing|shoots:shot range:30/90 loading|Vex|3|25000`;
  const ICON = { Dagger: 'cloak-dagger', Shortbow: 'bow-arrow', Longbow: 'bow-arrow', Battleaxe: 'battle-axe', Greataxe: 'battle-axe', Handaxe: 'battle-axe', Halberd: 'battle-axe', Quarterstaff: 'wizard-staff' };
  let part = ''; for (const line of W.split('\n')) {
    if (!line.includes('|')) { part = line; continue; } const [name, d, props, mastery, lb, cp] = line.split('|'), [level, how] = part.split(' '), [dice, kind] = d.split(' '), p = {}; for (const q of props.split(' ').filter(Boolean)) { const [k, v] = q.split(':'); p[k] = v || 1; }
    all[slug(name)] = { id: slug(name), name, type: 'weapon', level, ranged: how === 'ranged', dice, kind, p, mastery, lb: +lb, cp: +cp, icon: ICON[name] || 'crossed-swords' };
  }
  // ---------- armour: name | base | most Dexterity adds (- = none) | strength needed | noisy | pounds | copper
  const M = `light
Padded armour|11|9||1|8|500
Leather|11|9|||10|1000
Studded leather|12|9|||13|4500
medium
Hide armour|12|2|||12|1000
Chain shirt|13|2|||20|5000
Scale mail|14|2||1|45|5000
Breastplate|14|2|||20|40000
Half plate|15|2||1|40|75000
heavy
Ring mail|14|0||1|40|3000
Chain mail|16|0|13|1|55|7500
Splint armour|17|0|15|1|60|20000
Plate armour|18|0|15|1|65|150000`;
  for (const line of M.split('\n')) { if (!line.includes('|')) { part = line; continue; } const [name, ac, dex, str, noisy, lb, cp] = line.split('|'); all[slug(name)] = { id: slug(name), name, type: 'armour', kind: part, ac: +ac, dex: +dex, str: +str || 0, noisy: !!noisy, lb: +lb, cp: +cp, icon: 'visored-helm' }; }
  all.shield = { id: 'shield', name: 'Shield', type: 'shield', ac: 2, lb: 6, cp: 1000, icon: 'shield' };
  // ---------- other goods: name | pounds | copper | what it is for
  const O = `Arrow|0.05|5|For a bow.
Bolt|0.075|5|For a crossbow.
Bullet|0.075|0.2|For a sling.
Shot|0.2|30|For a pistol or a musket.
Needle|0.02|2|For a blowgun.
Acid|1|2500|Throw it: 2d6 acid damage.
Alchemist’s fire|1|5000|Throw it: 1d4 fire damage, and it goes on burning.
Antitoxin|0|5000|Advantage on saving throws against poison for an hour.
Backpack|5|200|
Ball bearings|2|100|Spill them, and whoever runs across may fall.
Bedroll|7|100|
Bell|0|100|
Blanket|3|50|
Block and tackle|5|100|Lifts four times as much.
Book|5|2500|
Bucket|2|5|
Calligrapher’s supplies|5|1000|
Caltrops|2|100|Spikes that slow down whoever steps on them.
Candle|0|1|
Chain|10|500|
Chest|25|500|
Climber’s kit|12|2500|
Clothes|4|200|For travelling.
Component pouch|2|2500|Holds what spells need.
Crowbar|5|200|Advantage on forcing things open.
Crystal|1|1000|For a wizard’s spells.
Fine clothes|6|1500|
Flask|1|2|
Grappling hook|4|200|
Healer’s kit|3|500|Ten uses. Stops somebody dying without a check.
Holy symbol|1|500|For a cleric’s spells.
Holy water|1|2500|Throw it at a fiend or an undead: 2d8 radiant damage.
Hunting trap|25|500|
Ink|0|1000|
Ink pen|0|2|
Ladder|25|10|Ten feet long.
Lamp|1|50|
Hooded lantern|2|500|
Bullseye lantern|2|1000|
Lock|1|1000|
Magnifying glass|0|10000|
Manacles|6|200|
Map case|1|100|
Mirror|0.5|500|
Net|3|100|
Oil|1|10|
Orb|3|2000|For a wizard’s spells.
Paper|0|20|
Parchment|0|10|
Perfume|0|500|
Pole|7|5|
Potion of healing|0.5|5000|Drink it as a bonus action: 2d4 + 2 hit points.
Pouch|1|50|
Quiver|1|100|Holds 20 arrows.
Rations|2|50|Food for a day.
Robe|4|100|
Rope|5|100|50 feet.
Sack|0.5|1|
Shovel|5|200|
Signal whistle|0|5|
Iron spikes|5|100|
Spellbook|3|5000|A wizard’s own book of spells.
Spyglass|1|100000|
Staff|4|500|For a wizard’s spells. Also a quarterstaff.
String|0|10|
Tent|20|200|For two.
Thieves’ tools|1|2500|For locks and traps.
Tinderbox|1|50|
Torch|1|1|Burns for an hour.
Wand|1|1000|For a wizard’s spells.
Waterskin|5|20|
Dice set|0|10|
Dragonchess|0.5|100|
Cards|0|50|
Ante|0|100|Three-dragon ante.`;
  const OI = { 'Potion of healing': 'potion-ball', Book: 'open-book', Spellbook: 'spell-book', 'Holy symbol': 'holy-symbol', Arrow: 'bow-arrow', Quiver: 'bow-arrow', Staff: 'wizard-staff', Chest: 'chest', 'Dice set': 'perspective-dice-six-faces-random', Backpack: 'knapsack', 'Thieves’ tools': 'key' };
  for (const line of O.split('\n')) { const [name, lb, cp, note] = line.split('|'); all[slug(name)] = { id: slug(name), name: { Cards: 'Playing cards', Ante: 'Three-dragon ante' }[name] || name, type: 'goods', lb: +lb, cp: +cp, note, icon: OI[name] || 'knapsack' }; }
  all.calligrapher = Object.assign(all['calligraphers-supplies'], { id: 'calligrapher' }); delete all['calligraphers-supplies'];
  // a staff is also a weapon
  all.staff = Object.assign({}, all.quarterstaff, { id: 'staff', name: 'Staff', cp: 500, note: 'For a wizard’s spells.' });
  const PACKS = G.PACKS = {
    burglar: ['Burglar’s pack', 1600, ['backpack', 'ball-bearings', 'bell', 'candle*10', 'crowbar', 'hooded-lantern', 'oil*7', 'rations*5', 'rope', 'tinderbox', 'waterskin']], dungeoneer: ['Dungeoneer’s pack', 1200, ['backpack', 'caltrops', 'crowbar', 'oil*2', 'rations*10', 'rope', 'tinderbox', 'torch*10', 'waterskin']],
    explorer: ['Explorer’s pack', 1000, ['backpack', 'bedroll', 'oil*2', 'rations*10', 'rope', 'tinderbox', 'torch*10', 'waterskin']], priest: ['Priest’s pack', 3300, ['backpack', 'blanket', 'holy-water', 'lamp', 'rations*7', 'robe', 'tinderbox']],
    scholar: ['Scholar’s pack', 4000, ['backpack', 'book', 'ink', 'ink-pen', 'lamp', 'oil*10', 'parchment*10', 'tinderbox']],
  };
  for (const k in PACKS) all[k] = { id: k, name: PACKS[k][0], type: 'pack', cp: PACKS[k][1], icon: 'knapsack', lb: PACKS[k][2].reduce((t, q) => { const [id, n] = q.split('*'); return t + all[id].lb * (+n || 1); }, 0) };
  // arrows and the like are sold in bundles
  G.BUNDLE = { arrow: [20, 100], bolt: [20, 100], bullet: [20, 4], shot: [10, 300], needle: [50, 100] };
  G.get = (id) => all[id] || null; const list = (t) => Object.values(all).filter((q) => q.type === t); G.weapons = list('weapon'); G.armour = list('armour').concat(all.shield); G.goods = list('pack').concat(list('goods').sort((a, b) => a.name.localeCompare(b.name)));
  G.price = (id) => (G.BUNDLE[id] ? G.BUNDLE[id][1] : all[id].cp); G.many = (id) => (G.BUNDLE[id] ? G.BUNDLE[id][0] : 1);
  // pistols and muskets are only offered when the DM has them in this world (settings.guns, see battle/foes.js). Whoever has one keeps it
  G.offered = (id) => !/^(musket|pistol|shot)$/.test(id) || !!(MA.app && MA.app.world && (MA.app.world.settings || {}).guns);
  // adds up a list of things, with packs opened
  G.unpack = (ids) => { const out = new Map(), add = (q, k) => { const [id, n] = q.split('*'), c = (+n || 1) * k; if (PACKS[id]) for (const x of PACKS[id][2]) add(x, c); else out.set(id, (out.get(id) || 0) + c); }; ids.forEach((q) => add(q, 1)); return [...out].map(([id, n]) => ({ id, n })); };
  const PLURAL = { Torch: 'Torches', Rations: 'Rations', Mace: 'Maces' }; G.label = (it) => { const q = all[it.id], name = it.name || (q ? q.name : 'Something'); return it.n > 1 ? (PLURAL[name] || (/s$/.test(name) ? name : name + 's')) + ' ×' + it.n : name; };
  G.about = (id) => { const q = all[id]; if (!q) return ''; if (q.type === 'armour') return `Armour class ${q.ac}${q.dex ? ' + Dexterity' + (q.dex < 9 ? ' (at most 2)' : '') : ''}${q.str ? `, needs Strength ${q.str}` : ''}${q.noisy ? ', noisy' : ''}`; if (q.type === 'shield') return '+2 to armour class'; if (q.type === 'pack') return G.unpack([id]).map(G.label).join(', ');
    if (q.type !== 'weapon') return q.note || ''; const p = q.p, bits = [`${q.dice} ${q.kind.toLowerCase()}`]; if (p.finesse) bits.push('finesse'); if (p.light) bits.push('light'); if (p.heavy) bits.push('heavy'); if (p.two) bits.push('two hands'); if (p.versatile) bits.push(`${p.versatile} in two hands`); if (p.reach) bits.push('reach'); if (p.thrown) bits.push(`thrown ${p.thrown} ft`); if (p.range) bits.push(`${p.range} ft`); if (p.loading) bits.push('slow to load'); return bits.join(', '); };
})(window.MA);
