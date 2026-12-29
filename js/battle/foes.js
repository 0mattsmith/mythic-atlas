/* D&D Map Builder - what the fighters on a battle map can do: foes, soldiers and townsfolk. MA.Foes.
   Numbers from the System Reference Document 5.2.1 (see CREDITS.md), told in our own words and made simpler: only what the app
   plays by itself. Kinds marked `own` are made for this app.
   F.get(key)   F.of(token) -> the kind that fits it: token.foe (chosen by hand), or its role, or its picture
   A kind: { key, name, ac, hp, speed, fly, init, size (squares), mods [str dex con int wis cha], saves, xp, multi (attacks a turn),
     tags: pack (advantage beside a friend), tough (an undead that may stay up), regen,
     no / half / twice: kinds of damage that do nothing, half, double, free: conditions it cannot get,
     hits: [{ id, name, n (to hit), dice, add, kind, more: [dice, kind], reach, range: [near, far], prone, push, poison }],
     breath: { name, save, dc, len, dice, kind }, web: dc, icon: the picture of a new one } */
'use strict';
(function (MA) {
  const F = MA.Foes = {}, all = F.all = {}, XP = { 0: 10, '1/8': 25, '1/4': 50, '1/2': 100, 1: 200, 2: 450, 3: 700, 4: 1100, 5: 1800, 6: 2300, 8: 3900, 10: 5900, 12: 8400, 21: 33000 };
  const UNDEAD = 'no:poison free:poisoned';
  // key | name | picture | AC HP speed start-bonus size CR | abilities | saves that differ | extras || attacks: name +n dice+add kind (more dice kind) where flags
  const TABLE = `
commoner|Commoner|farmer|10 4 30 0 1 0|0 0 0 0 0 0|||Club +2 1d4 Bludgeoning 5
guard|Guard|black-knight-helm|16 11 30 1 1 1/8|1 1 1 0 0 0|||Spear +3 1d6+1 Piercing 5 r20/60
captain|Guard captain|black-knight-helm|18 75 30 4 1 4|4 2 3 1 2 1||multi:2|Longsword +6 2d10+4 Slashing 5/Javelin +6 3d6+4 Piercing 5 r30/120
infantry|Foot soldier|black-knight-helm|13 9 30 0 1 1/8|1 0 0 -1 0 -1||pack|Spear +3 1d6+1 Piercing 5 r20/60
veteran|Veteran|black-knight-helm|17 65 30 3 1 3|3 1 2 0 0 0||multi:2|Greatsword +5 2d6+3 Slashing 5/Heavy crossbow +3 2d10+1 Piercing r100/400
knight|Knight|black-knight-helm|18 52 30 0 1 3|3 0 2 0 0 2|con:4 wis:2|multi:2|Greatsword +5 2d6+3 Slashing (1d8 Radiant) 5/Heavy crossbow +2 2d10 Piercing (1d8 Radiant) r100/400
gladiator|Gladiator|black-knight-helm|16 112 30 5 1 5|4 2 3 0 1 2|str:7 dex:5 con:6 wis:4|multi:3|Spear +7 2d6+4 Piercing 5 r20/60
berserker|Berserker|barbarian|13 67 30 1 1 2|3 1 3 -1 0 -1|||Greataxe +5 1d12+3 Slashing 5
scout|Archer|hooded-figure|13 16 30 2 1 1/2|0 2 1 0 1 0||multi:2|Longbow +4 1d8+2 Piercing r150/600/Shortsword +4 1d6+2 Piercing 5
bandit|Bandit|hooded-figure|12 11 30 1 1 1/8|0 1 1 0 0 0|||Scimitar +3 1d6+1 Slashing 5/Light crossbow +3 1d8+1 Piercing r80/320
banditcaptain|Bandit captain|hooded-figure|15 52 30 3 1 2|2 3 2 2 0 2|str:4 dex:5 wis:2|multi:2|Scimitar +5 1d6+3 Slashing 5/Pistol +5 1d10+3 Piercing r30/90
tough|Tough|hooded-figure|12 32 30 1 1 1/2|2 1 2 0 0 0||pack|Mace +4 1d6+2 Bludgeoning 5/Heavy crossbow +3 1d10+1 Piercing r100/400
spy|Spy|hooded-figure|12 27 30 4 1 1|0 2 0 1 2 3|||Shortsword +4 1d6+2 Piercing (2d6 Poison) 5/Hand crossbow +4 1d6+2 Piercing (2d6 Poison) r30/120
assassin|Assassin|hooded-figure|16 97 30 10 1 8|0 4 2 3 0 0|dex:7 int:6|multi:3 half:poison|Shortsword +7 1d6+4 Piercing (5d6 Poison) 5 poison/Light crossbow +7 1d8+4 Piercing (6d6 Poison) r80/320
pirate|Pirate|pirate-hat|14 33 30 5 1 1|0 3 1 -1 1 2|dex:5 cha:4|multi:2|Dagger +5 1d4+3 Piercing 5 r20/60
piratecaptain|Pirate captain|pirate-hat|17 84 30 7 1 6|0 4 2 0 2 3|str:3 dex:7 wis:5 cha:6|multi:3|Rapier +7 2d8+4 Piercing 5/Pistol +7 2d10+4 Piercing r30/90
cultist|Cultist|hooded-figure|12 9 30 1 1 1/8|0 1 0 0 0 0|wis:2||Sickle +3 1d4+1 Slashing (1 Necrotic) 5
fanatic|Cult leader|hooded-figure|13 44 30 2 1 2|0 2 1 0 2 1|wis:4||Pact blade +4 1d8+2 Slashing (2d6 Necrotic) 5
priest|Priest|wizard-face|13 38 30 0 1 2|3 0 1 1 3 1||multi:2|Mace +5 1d6+3 Bludgeoning (2d4 Radiant) 5/Radiant flame +5 2d10 Radiant r60/60
acolyte|Acolyte|wizard-face|13 11 30 0 1 1/4|2 0 1 0 2 0|||Mace +4 1d6+2 Bludgeoning (1d4 Radiant) 5/Radiant flame +4 2d6 Radiant r60/60
druid|Druid|wizard-face|13 44 30 1 1 2|0 1 1 1 3 0||multi:2|Vine staff +5 1d8+3 Bludgeoning (1d4 Poison) 5/Wisp of light +5 3d6 Radiant r90/90
mage|Mage|wizard-face|15 81 30 2 1 6|-1 2 0 3 1 0|int:6 wis:4|multi:3|Burst of magic +6 3d8+3 Force 5 r120/120
goblin|Goblin|goblin-head|15 10 30 2 1 1/4|-1 2 0 0 -1 -1||sly|Scimitar +4 1d6+2 Slashing 5/Shortbow +4 1d6+2 Piercing r80/320
goblinboss|Goblin boss|goblin-head|17 21 30 2 1 1|0 2 0 0 -1 0||multi:2 sly|Scimitar +4 1d6+2 Slashing 5/Shortbow +4 1d6+2 Piercing r80/320
kobold|Kobold|goblin-head|14 7 30 2 1 1/8|-2 2 -1 -1 -2 -1||pack|Dagger +4 1d4+2 Piercing 5 r20/60
hobgoblin|Hobgoblin|orc-head|18 11 30 3 1 1/2|1 1 1 0 0 -1||pack|Longsword +3 2d10+1 Slashing 5/Longbow +3 1d8+1 Piercing (3d4 Poison) r150/600
bugbear|Bugbear|orc-head|14 33 30 2 1 1|2 2 1 -1 0 -1|||Light hammer +4 3d4+2 Bludgeoning 10 r20/60
gnoll|Gnoll|wolf-head|15 27 30 1 1 1/2|2 1 0 -2 0 -2|||Teeth and claws +4 1d6+2 Piercing 5/Bone bow +3 1d10+1 Piercing r150/600
orc|Orc|orc-head|13 15 30 1 1 1/2|3 1 3 -2 0 0||own|Greataxe +5 1d12+3 Slashing 5/Javelin +5 1d6+3 Piercing r30/120
orcchief|Orc chief|orc-head|16 65 30 2 1 3|4 1 3 0 0 2||own multi:2|Greataxe +6 1d12+4 Slashing 5/Javelin +6 1d6+4 Piercing r30/120
ogre|Ogre|ogre|11 68 40 -1 2 2|4 -1 3 -3 -2 -2|||Greatclub +6 2d8+4 Bludgeoning 5/Javelin +6 2d6+4 Piercing 5 r30/120
troll|Troll|troll|15 94 30 1 2 5|4 1 5 -2 -1 -2||multi:3 regen:15|Claws +7 2d6+4 Slashing 10
giant|Hill giant|giant|13 105 40 2 3 5|5 -1 4 -3 -1 -2||multi:2|Tree club +8 3d8+5 Bludgeoning 10 prone/Thrown rubbish +8 2d10+5 Bludgeoning r60/240 poison
minotaur|Minotaur|minotaur|14 85 40 0 2 3|4 0 3 -2 3 -1|||Horns +6 4d6+4 Piercing 5/Glaive +6 1d12+4 Slashing (3d6 Necrotic) 10
imp|Imp|imp|13 21 20 3 1 1|-2 3 1 0 1 2||fly:40 no:fire,poison half:cold free:poisoned|Sting +5 1d6+3 Piercing (2d6 Poison) 5
fireimp|Fire imp|imp|14 13 30 2 1 1/2|-2 2 1 -1 0 0||no:fire|Burning touch +4 2d4+2 Fire 5
sprite|Sprite|fairy|15 10 10 4 1 1/4|-4 4 0 2 1 0||fly:40|Needle sword +6 1d4+4 Piercing 5
vampire|Vampire spawn|vampire-dracula|16 90 30 3 1 5|3 3 3 0 0 1|dex:6 wis:3|multi:2 half:necrotic|Claws +6 2d4+3 Slashing 5
werewolf|Werewolf|werewolf|15 71 30 4 1 3|3 2 2 0 0 0||multi:2 pack|Claws +5 2d6+3 Slashing 5
skeleton|Skeleton|skeleton|14 13 30 3 1 1/4|0 3 2 -2 -1 -3||${UNDEAD} twice:bludgeoning|Shortsword +5 1d6+3 Piercing 5/Shortbow +5 1d6+3 Piercing r80/320
zombie|Zombie|skeleton|8 15 20 -2 1 1/4|1 -2 3 -4 -2 -3|wis:0|tough ${UNDEAD}|Slam +3 1d8+1 Bludgeoning 5
ghoul|Ghoul|skeleton|12 22 30 2 1 1|1 2 0 -2 0 -2||multi:2 ${UNDEAD}|Bite +4 1d6+2 Piercing (1d6 Necrotic) 5
wight|Wight|skeleton|14 82 30 4 1 3|2 2 3 0 1 2||multi:2 half:necrotic ${UNDEAD}|Dark sword +4 1d8+2 Slashing (1d8 Necrotic) 5/Dark bow +4 1d8+2 Piercing (1d8 Necrotic) r150/600
mummy|Mummy|mummy-head|11 58 20 -1 1 3|3 -1 2 -2 1 1|wis:3|multi:2 no:necrotic,poison free:poisoned,frightened twice:fire|Rotting fist +5 1d10+3 Bludgeoning (3d6 Necrotic) 5
specter|Specter|ghost|12 22 30 2 1 1|-5 2 0 0 0 0||fly:50 no:necrotic,poison half:acid,cold,fire,lightning,thunder free:poisoned,prone,restrained|Cold touch +4 2d6 Necrotic 5
ghost|Ghost|ghost|11 45 5 1 1 4|-2 1 0 0 1 3||fly:40 multi:2 no:necrotic,poison half:acid,cold,fire,lightning,thunder free:poisoned,prone,restrained,frightened|Withering touch +5 3d10+3 Necrotic 5
lich|Lich|crowned-skull|20 315 30 17 1 21|0 3 3 5 2 3|dex:10 con:10 int:12 wis:9|multi:3 no:necrotic,poison half:cold,lightning free:poisoned,frightened|Burst of dark magic +12 4d12+5 Force 5 r120/120
golem|Stone golem|golem-head|18 220 30 3 2 10|6 -1 5 -4 0 -5||multi:2 no:poison,psychic free:poisoned,frightened|Slam +10 2d8+6 Bludgeoning (2d8 Force) 5/Bolt of force +9 4d10 Force r120/120
medusa|Medusa|medusa-head|15 127 30 6 1 6|0 3 3 1 1 2|wis:4|multi:3|Claws +6 2d6+3 Slashing 5/Poison ray +5 2d8+2 Poison r150/150
spider|Giant spider|spider-face|14 26 30 3 2 1|2 3 1 -4 0 -3||climb web:13|Bite +5 1d8+3 Piercing (2d6 Poison) 5
wyrmling|Young wyrm|dragon-head|17 75 30 2 1 4|4 0 3 1 0 2|dex:2 wis:2|fly:60 multi:2 no:fire breath:Fire,dex,13,15,7d6|Claws +6 1d10+4 Slashing (1d6 Fire) 5
dragon|Dragon|dragon-head|18 178 40 4 4 10|6 0 5 2 0 4|dex:4 wis:4|fly:80 multi:3 no:fire breath:Fire,dex,17,30,16d6|Claws +10 2d6+6 Slashing (1d6 Fire) 10
wolf|Wolf|wolf-head|12 11 40 2 1 1/4|2 2 1 -4 1 -2||pack|Bite +4 1d6+2 Piercing 5 prone
direwolf|Dire wolf|wolf-head|14 22 50 2 2 1|3 2 2 -4 1 -2||pack|Bite +5 1d10+3 Piercing 5 prone
winterwolf|Winter wolf|wolf-head|13 75 50 1 2 3|4 1 2 -2 1 -1||pack no:cold breath:Cold,con,12,15,4d8|Bite +6 2d6+4 Piercing 5 prone
bear|Bear|bear-head|11 22 40 1 2 1|3 1 2 -4 1 -2||multi:2|Bite +5 1d8+3 Piercing 5
bats|Swarm of bats|bat-wing|12 11 5 2 1 1/4|-3 2 0 -4 1 -3||fly:30 half:bludgeoning,piercing,slashing free:prone,restrained|Bites +4 2d4 Piercing 5
serpent|Giant serpent|sea-dragon|12 60 30 2 2 2|4 2 1 -5 0 -4||swim|Bite +6 2d6+4 Piercing 10
tentacle|Tentacle|kraken-tentacle|12 26 10 1 2 1|3 1 2 -4 0 -4||own swim|Lash +5 1d10+3 Bludgeoning 15
fungus|Fungus folk|mushrooms|10 18 20 -1 1 1/4|0 -1 1 -2 0 -3||own multi:2 free:frightened|Rotting touch +2 1d8 Necrotic 5`;
  const STAT = ['str', 'dex', 'con', 'int', 'wis', 'cha'], num = (v) => (v == null ? null : +v);
  for (const line of TABLE.trim().split('\n')) {
    const [key, name, icon, nums, mods, saves, extra, attacks] = line.split('|'), n = nums.split(' '), k = { key, name, icon, ac: +n[0], hp: +n[1], speed: +n[2], init: +n[3], size: +n[4], cr: n[5], xp: XP[n[5]], mods: {}, saves: {}, multi: 1, no: [], half: [], twice: [], free: [], hits: [] };
    mods.split(' ').forEach((v, i) => { k.mods[STAT[i]] = k.saves[STAT[i]] = +v; }); for (const q of saves.split(' ').filter(Boolean)) { const [a, v] = q.split(':'); k.saves[a] = +v; }
    for (const q of extra.split(' ').filter(Boolean)) { const [a, v] = q.split(':'); if (['no', 'half', 'twice', 'free'].includes(a)) k[a].push(...v.split(',')); else if (a === 'breath') { const [kind, save, dc, len, dice] = v.split(','); k.breath = { name: `${kind === 'Cold' ? 'Freezing' : 'Fiery'} breath`, kind, save, dc: +dc, len: +len, dice }; } else k[a] = v == null ? 1 : +v; }
    for (const m of attacks.split(/\/(?=[A-Z])/).map((t) => t.match(/^([A-Z][a-z' ]+?) \+(\d+) (\d+(?:d\d+)?)(?:\+(\d+))? ([A-Z][a-z]+)(?: \((\d+(?:d\d+)?) ([A-Z][a-z]+)\))?(?: (\d+))?(?: r(\d+)\/(\d+))?((?: (?:prone|poison))*)$/))) k.hits.push({ id: m[1].toLowerCase().replace(/\W+/g, '-'), name: m[1], n: +m[2], dice: m[3], add: +(m[4] || 0), kind: m[5], more: m[6] ? [m[6], m[7]] : null, reach: num(m[8]) || 0, range: m[9] ? [+m[9], +m[10]] : null, prone: /prone/.test(m[11]), poison: /poison/.test(m[11]) });
    all[key] = k;
  }
  // Pistols are the DM's choice. The rules give two captains a pistol; unless the DM wants gunpowder they carry a hand crossbow.
  // world.settings.guns = true: in this world. battle.settings.guns = 'yes' | 'no': on this battle map, whatever the world says.
  F.guns = (b, w) => { const own = b && b.settings && b.settings.guns; return own ? own === 'yes' : !!(w && w.settings && w.settings.guns); };
  // the two lines about it in the panel: what they carry, and whether the choice is for the whole world (as it is at first)
  F.gunFields = (b, w) => {
    const put = (all, on) => { if (all) { delete b.settings.guns; if (on) w.settings.guns = true; else delete w.settings.guns; } else b.settings.guns = on ? 'yes' : 'no'; }, now = () => F.guns(b, w);
    return [{ label: 'Bandit and pirate captains carry', type: 'select', opts: [['no', 'Hand crossbows'], ['yes', 'Pistols']], get: () => (now() ? 'yes' : 'no'), set: (_, v) => put(!b.settings.guns, v === 'yes') },
      { label: 'Same on every battle map in this world', type: 'checkbox', get: () => !b.settings.guns, set: (_, v) => put(v, now()) }];
  };
  const gunsHere = () => { const a = MA.app; return !!a && F.guns(a.mode === 'battle' && a.battleEd ? a.battleEd.battle : null, a.world); };
  for (const k of Object.values(all)) if (k.hits.some((q) => q.id === 'pistol')) {
    const guns = k.hits, bows = guns.map((q) => (q.id === 'pistol' ? Object.assign({}, q, { id: 'hand-crossbow', name: 'Hand crossbow', dice: q.dice.replace('d10', 'd6'), range: [30, 120] }) : q));
    Object.defineProperty(k, 'hits', { enumerable: true, get: () => (gunsHere() ? guns : bows) });
  }
  // which kind a token is
  const ROLE = [[/bandit (captain|chief|leader)|smuggler (captain|chief)|gang/i, 'banditcaptain'], [/thug|tough|bully|brute/i, 'tough'], [/assassin/i, 'assassin'], [/spy|thief|rogue/i, 'spy'], [/cult (leader|fanatic)|fanatic/i, 'fanatic'], [/cultist/i, 'cultist'], [/guard captain|commander|general/i, 'captain'], [/gladiator|champion/i, 'gladiator'], [/veteran|mercenary|sellsword/i, 'veteran'], [/knight|paladin/i, 'knight'], [/gaoler|jailer|guard|watch/i, 'guard'], [/foot|soldier|militia|spear|pike/i, 'infantry'], [/archer|bowman|scout|ranger|hunter/i, 'scout'], [/berserk|barbarian/i, 'berserker'], [/bandit|smuggler|outlaw|robber|highway|raider/i, 'bandit'], [/bosun|pirate captain/i, 'pirate'], [/pirate|sailor|corsair/i, 'pirate'],
    [/druid|shaman/i, 'druid'], [/fire priest|high priest|priest|keeper of the shrine|cleric/i, 'priest'], [/acolyte|monk/i, 'acolyte'], [/mage|wizard|sorcer|warlock|witch|necromancer/i, 'mage'], [/zombie|restless|walking dead/i, 'zombie'], [/ghoul/i, 'ghoul'], [/wight/i, 'wight']];
  const MONSTER = [[/(goblin|kobold).*(boss|chief|king|leader)/i, 'goblinboss'], [/hobgoblin/i, 'hobgoblin'], [/bugbear/i, 'bugbear'], [/kobold/i, 'kobold'], [/gnoll/i, 'gnoll'], [/orc.*(chief|boss|warlord|king)/i, 'orcchief'], [/fire imp|magmin/i, 'fireimp'], [/dire wolf/i, 'direwolf'], [/winter wolf/i, 'winterwolf'], [/wyrmling|young/i, 'wyrmling'], [/zombie|restless/i, 'zombie'], [/ghoul/i, 'ghoul'], [/wight/i, 'wight']];
  const ICON = { 'goblin-head': 'goblin', 'orc-head': 'orc', troll: 'troll', ogre: 'ogre', giant: 'giant', minotaur: 'minotaur', imp: 'imp', fairy: 'sprite', 'vampire-dracula': 'vampire', werewolf: 'werewolf', skeleton: 'skeleton', 'mummy-head': 'mummy', 'crowned-skull': 'lich', 'golem-head': 'golem', 'medusa-head': 'medusa', 'spider-face': 'spider', 'dragon-head': 'dragon', 'wolf-head': 'wolf', 'bear-head': 'bear', 'bat-wing': 'bats', ghost: 'specter', 'kraken-tentacle': 'tentacle', 'sea-dragon': 'serpent', mushrooms: 'fungus', 'pirate-hat': 'pirate', 'black-knight-helm': 'guard', 'wizard-face': 'mage', 'hooded-figure': 'bandit', barbarian: 'berserker' };
  F.get = (k) => all[k] || null;
  F.of = (o) => { if (all[o.foe]) return all[o.foe]; const r = o.role || '', own = ICON[o.type], mon = MA.NPCS.isMonster(o.type) || (own && !all[own].mods.cha && 0); const hit = (L) => { const q = L.find(([re]) => re.test(r)); return q && all[q[1]]; }; if (o.type === 'pirate-hat' && /captain/i.test(r)) return all.piratecaptain; if (mon) return hit(MONSTER) || all[own] || all.bandit; return hit(ROLE) || all[own] || all.commoner; };
  // soldiers one can take along
  F.SOLDIERS = ['infantry', 'guard', 'scout', 'veteran', 'knight', 'captain', 'berserker', 'acolyte', 'priest', 'mage', 'goblin', 'orc', 'commoner'];
  // a rough idea of how strong a fighter is: how long it lasts times how hard it hits
  F.power = (hp, ac, hurt) => Math.sqrt(hp * (1 + (ac - 12) * 0.06) * Math.max(1, hurt)); F.mean = (d) => { let t = 0; for (const m of String(d || 0).matchAll(/(\d+)d(\d+)|(\d+)/g)) t += m[1] ? +m[1] * (+m[2] + 1) / 2 : +m[3]; return t; };
  F.hurt = (k) => Math.max(...k.hits.map((q) => F.mean(q.dice) + q.add + (q.more ? F.mean(q.more[0]) : 0))) * k.multi * Math.min(0.95, 0.4 + Math.max(...k.hits.map((q) => q.n)) * 0.05);
})(window.MA);
