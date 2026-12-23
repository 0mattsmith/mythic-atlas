/* D&D Map Builder - the events that come with the app. Plain data: events.js runs them, events-ui.js shows and edits them.

   An event   { name, icon, group, about, names? (four, mild to worst), where: 'place' one settlement | 'area' everything within
              `r` miles | 'realm' every settlement of the realm | 'world', near: 'water' | 'sea' (who can be hit), needs: 'realm' |
              'ruler' (where it can happen), season?, days, sudden? (over in an hour), drift? (moves), odds 0-3 (how often it comes by
              itself), look (how it is drawn), begins / ends (log texts), grades? (how damage grows with strength),
              fx: [consequence], next: [follow-up] }
   All amounts are for the second of four strengths; EV.scaled works out the others.
   A consequence  { do: key of EV.FX in events.js, when: 'start' | 'end' | 'lost', ask?, ...its own settings }
   A follow-up    { ev: event, pct: chance, min, max: days later, when: 'start' | 'end' | 'lost', where: 'same' | 'near' | 'hit',
                    str: 0 same strength | -1 | 1, ask? }
   small: 1 (one house, farm or person), home: 'house' | 'farm' | 'tavern' (where), who: a list in MA.CULPRITS
   In texts: {event} {place} {realm} {ruler}, and in small events {victim} {house} {other} {who} {suspect} {loot} {day}
   Events the user made, and built-in ones they changed, are saved as world.events.defs[key] in the same shape. */
'use strict';
(function (MA) {
  const fx = (what, o, when) => Object.assign({ do: what }, when ? { when } : {}, o), next = (ev, pct, min, max, o) => Object.assign({ ev, pct, min, max, when: 'end', where: 'same', str: 0 }, o);
  MA.EVENT_GROUPS = [['weather', 'Weather'], ['nature', 'Nature'], ['disease', 'Sickness'], ['trouble', 'Trouble'], ['small', 'Small things'], ['joy', 'Good times'], ['court', 'Crown and court'], ['mine', 'Made by you']];
  MA.EVENTS = {
    // ---------------------------------------------------------------- weather
    storm: { name: 'Storm', icon: 'lightning-storm', group: 'weather', names: ['Heavy storm', 'Violent storm', 'Terrible storm', 'Storm of the ages'], about: 'Wears buildings down and spoils crops and catches. The longer it lasts, the worse it gets.', where: 'area', r: 60, days: 4, drift: 1, odds: 3, look: 'storm',
      begins: '{event} gathers over {place}.', fx: [fx('damage', { per: 6 }), fx('yield', { goods: { food: -50, fish: -65, timber: -30, stone: -20, ore: -20, herbs: -45 } }), fx('shut', {}), fx('wreck', { how: 'auto' })],
      next: [next('flood', 25, 0, 2), next('fire', 8, 0, 1, { when: 'start', str: -1 })] },
    flood: { name: 'Flood', icon: 'flood', group: 'weather', names: ['High water', 'Flood', 'Great flood', 'Deluge'], about: 'Rivers, lakes and the sea rise. Only places close to water are in danger.', where: 'area', near: 'water', r: 55, days: 5, odds: 2, look: 'flood',
      begins: '{event} begins around {place}.', fx: [fx('damage', { per: 7.5 }), fx('yield', { goods: { food: -60, fish: -25, timber: -25, stone: -25, ore: -40, herbs: -50 } }), fx('wreck', { how: 'flooded' })], next: [next('plague', 12, 8, 25, { str: -1 }), next('famine', 15, 10, 30, { str: -1 })] },
    drought: { name: 'Drought', icon: 'cracked-disc', group: 'weather', names: ['Dry spell', 'Drought', 'Long drought', 'Year without rain'], about: 'Crops, herbs and fish dwindle for as long as it lasts. Buildings are not harmed.', where: 'area', r: 95, days: 45, odds: 1, look: 'dust', notIn: 'winter',
      begins: '{event} sets in around {place}.', ends: 'Rain at last: {event} is over.', fx: [fx('yield', { goods: { food: -65, herbs: -65, fish: -40, timber: -15 } })], next: [next('famine', 45, 1, 10), next('fire', 25, 5, 30, { when: 'start', where: 'near' })] },
    snow: { name: 'Hard winter', icon: 'snowflake-1', group: 'weather', names: ['Heavy snow', 'Hard winter', 'Killing frost', 'Endless winter'], about: 'Snow closes the roads, and stores run low.', where: 'area', r: 90, days: 20, odds: 1, look: 'snow', onlyIn: 'winter',
      begins: '{event} settles over {place}.', fx: [fx('yield', { goods: { food: -55, herbs: -70, fish: -45, timber: -25 } }), fx('damage', { per: 0.6 }), fx('shut', {})], next: [next('famine', 25, 1, 12, { str: -1 }), next('flood', 20, 2, 8, { str: -1 })] },
    // ---------------------------------------------------------------- nature
    fire: { name: 'Fire', icon: 'fire', group: 'nature', names: ['Fire', 'Great fire', 'Firestorm', 'Inferno'], about: 'Burns through one settlement and the woods around it.', where: 'place', days: 1, odds: 2, look: 'fire', grades: [0.5, 1, 2, 3.6],
      begins: '{event} breaks out in {place}.', fx: [fx('damage', { per: 34 }), fx('yield', { goods: { food: -25, timber: -60, herbs: -55 } }), fx('wreck', { how: 'destroyed' })], next: [next('famine', 10, 5, 20, { str: -1 })] },
    quake: { name: 'Earthquake', icon: 'earth-crack', group: 'nature', names: ['Tremor', 'Earthquake', 'Great earthquake', 'The earth splits'], about: 'Over in an hour, and felt far around. Smaller ones may follow.', where: 'area', r: 45, days: 1 / 24, sudden: true, odds: 1, look: 'quake', grades: [0.37, 1, 2, 3.6],
      ends: '{event} strikes near {place}!', fx: [fx('damage', { per: 38 }), fx('yield', { goods: { stone: -40, ore: -60, food: -10 } }), fx('wreck', { how: 'destroyed' })], next: [next('quake', 35, 1, 6, { str: -1 }), next('fire', 20, 0, 1, { str: -1 })] },
    eruption: { name: 'Volcanic eruption', icon: 'volcano', group: 'nature', names: ['Ash cloud', 'Eruption', 'Great eruption', 'The mountain breaks'], about: 'Ash buries fields and roofs. The land is richer for it afterwards.', where: 'area', r: 40, days: 6, odds: 0, look: 'ash', grades: [0.4, 1, 2.2, 4],
      begins: '{event} darkens the sky over {place}.', fx: [fx('damage', { per: 11 }), fx('yield', { goods: { food: -80, herbs: -80, timber: -50, fish: -40 } }), fx('shut', {}), fx('leave', { pct: 20, to: 'near' }, 'start'), fx('wreck', { how: 'destroyed' })], next: [next('famine', 40, 5, 20), next('harvest', 30, 300, 420, { str: 1 })] },
    blight: { name: 'Blight', icon: 'wheat', group: 'nature', names: ['Leaf rust', 'Blight', 'Black blight', 'The withering'], about: 'Crops rot in the fields.', where: 'area', r: 45, days: 30, odds: 1, look: 'dust', notIn: 'winter',
      begins: '{event} spreads through the fields around {place}.', fx: [fx('yield', { goods: { food: -75, herbs: -50 } })], next: [next('famine', 40, 1, 10)] },
    // ---------------------------------------------------------------- trouble
    famine: { name: 'Famine', icon: 'empty-wood-bucket', group: 'trouble', names: ['Lean weeks', 'Famine', 'Great famine', 'Starvation'], about: 'There is not enough to eat. Families move on, and tempers rise.', where: 'area', r: 35, days: 40, odds: 0, look: 'dust',
      begins: '{event} grips {place}.', fx: [fx('yield', { goods: { food: -50 } }), fx('leave', { pct: 15, to: 'any' }, 'end'), fx('garrison', { pct: -15 }, 'end')], next: [next('unrest', 40, 3, 20, { when: 'start' }), next('plague', 15, 5, 25)] },
    unrest: { name: 'Unrest', icon: 'rally-the-troops', group: 'trouble', names: ['Grumbling', 'Unrest', 'Riots', 'Open revolt'], about: 'Work stops, windows are broken and soldiers desert. It may turn into an uprising.', where: 'place', days: 12, odds: 1, look: 'none',
      begins: '{event} in {place}: crowds gather in the streets.', fx: [fx('damage', { per: 1.2 }), fx('yield', { goods: { food: -20, timber: -30, stone: -40, ore: -40 } }), fx('garrison', { pct: -20 }, 'end')], next: [next('uprising', 25, 0, 3)] },
    uprising: { name: 'Uprising', icon: 'torch', group: 'trouble', about: 'The people throw out whoever rules them, and the settlement stands alone.', where: 'place', needs: 'realm', days: 3, odds: 0, look: 'fire',
      begins: '{place} rises against {realm}.', fx: [fx('damage', { per: 5 }), fx('garrison', { pct: -50 }, 'start'), fx('owner', { to: 'free', name: '', ask: true }, 'end')], next: [] },
    raid: { name: 'Raid', icon: 'barbarian', group: 'trouble', names: ['Cattle thieves', 'Raid', 'War band', 'Horde'], about: 'A band of raiders appears nearby and marches on the settlement. Its garrison has to stop them.', where: 'place', days: 1, sudden: true, odds: 1, look: 'none',
      ends: 'Raiders are seen near {place}!', fx: [fx('army', { kind: 'barbarians', size: 120, act: 'attack', name: '' }, 'start')], next: [next('unrest', 15, 5, 15, { str: -1 })] },
    dragon: { name: 'Dragon attack', icon: 'sea-dragon', group: 'trouble', names: ['A dragon overhead', 'Dragon attack', 'Dragonfire', 'Wrath of the dragon'], about: 'Fire from the sky. Those who can, run.', where: 'place', days: 1, odds: 0, look: 'fire', grades: [0.3, 1, 2.2, 4],
      begins: '{event}: {place} is burning!', fx: [fx('damage', { per: 40 }), fx('yield', { goods: { food: -40, timber: -40 } }), fx('leave', { pct: 25, to: 'any' }, 'end'), fx('marker', { type: 'dragon', name: 'Dragon\'s lair', far: 9 }, 'end'), fx('wreck', { how: 'destroyed' })], next: [next('dragon', 25, 20, 60, { where: 'near' })] },
    // ---------------------------------------------------------------- sickness
    plague: { name: 'Plague', icon: 'plague-doctor-profile', group: 'disease', names: ['Fever', 'Plague', 'Great plague', 'The black death'], about: 'Nobody travels there, work stands still, and families leave while they can.', where: 'place', days: 30, odds: 1, look: 'plague',
      begins: '{event} breaks out in {place}. The gates are closed to travellers.', fx: [fx('shut', {}), fx('yield', { goods: { food: -40, timber: -40, stone: -50, ore: -50, fish: -35, herbs: -30 } }), fx('leave', { pct: 12, to: 'near' }, 'start'), fx('deaths', { pct: 8, ask: true }, 'end'), fx('garrison', { pct: -25 }, 'end')], next: [next('plague', 30, 8, 20, { when: 'start', where: 'near', str: -1 }), next('unrest', 15, 5, 20)] },
    birdflu: { name: 'Bird flu', icon: 'chicken', group: 'disease', names: ['Sick hens', 'Bird flu', 'Great bird flu', 'The silent spring'], about: 'Hens, geese and ducks die in their coops, and wild birds fall from the sky. Eggs and meat run out.', where: 'area', r: 70, days: 35, odds: 1, look: 'dust',
      begins: '{event} is found among the poultry around {place}.', fx: [fx('yield', { goods: { food: -45 } }), fx('sealife', { what: 'birds', pct: 70 }, 'start')], next: [next('famine', 25, 2, 12, { str: -1 }), next('plague', 6, 5, 25, { str: -1 })] },
    murrain: { name: 'Cattle plague', icon: 'cow', group: 'disease', names: ['Sick cattle', 'Cattle plague', 'Great cattle plague', 'Empty pastures'], about: 'Cows, sheep and goats fall ill. Milk, meat and wool become scarce.', where: 'area', r: 55, days: 40, odds: 1, look: 'dust',
      begins: '{event} spreads among the herds around {place}.', fx: [fx('yield', { goods: { food: -55 } })], next: [next('famine', 35, 2, 12, { str: -1 })] },
    fishsick: { name: 'Fish sickness', icon: 'fishbone', group: 'disease', names: ['Pale fish', 'Fish sickness', 'Dead waters', 'The empty sea'], about: 'Fish float belly up. Nets come back empty for a long time, and the sea life on the map disappears and slowly returns.', where: 'area', near: 'water', r: 80, days: 45, odds: 1, look: 'sick',
      begins: '{event}: dead fish wash up near {place}.', fx: [fx('yield', { goods: { fish: -85, food: -10 } }), fx('sealife', { what: 'fish', pct: 70 }, 'start')], next: [next('famine', 25, 5, 20, { str: -1 }), next('unrest', 15, 5, 20, { str: -1 })] },
    redtide: { name: 'Red tide', icon: 'algae', group: 'disease', about: 'The sea turns red and everything in it is poisonous. It passes, but not quickly.', where: 'area', near: 'sea', r: 50, days: 14, odds: 1, look: 'sick',
      begins: '{event}: the water off {place} turns the colour of rust.', fx: [fx('yield', { goods: { fish: -70 } }), fx('sealife', { what: 'all', pct: 45 }, 'start')], next: [] },
    // ---------------------------------------------------------------- good times
    harvest: { name: 'Good harvest', icon: 'wheat', group: 'joy', names: ['Good harvest', 'Rich harvest', 'Bumper harvest', 'Harvest of legend'], about: 'Barns fill up, and new families like the look of the place.', where: 'area', r: 55, days: 30, odds: 2, look: 'gold', notIn: 'winter',
      begins: '{event} around {place}.', ends: 'The harvest around {place} is in.', fx: [fx('yield', { goods: { food: 60, herbs: 30 } }), fx('arrive', { n: 1, all: false }, 'end')], next: [next('festival', 50, 1, 4)] },
    festival: { name: 'Festival', icon: 'party-flags', group: 'joy', about: 'Music, a market and far too much ale. Travellers come from all around.', where: 'place', days: 3, odds: 2, look: 'joy',
      begins: '{place} holds a festival.', ends: 'The festival in {place} is over.', fx: [fx('yield', { goods: { food: 15 } }), fx('story', { text: 'People still talk about the festival in {place}.' }, 'end')], next: [next('fire', 4, 0, 1, { str: -1 }), next('settlers', 15, 5, 20)] },
    settlers: { name: 'New settlers', icon: 'family-house', group: 'joy', names: ['A few newcomers', 'New settlers', 'Wagon train', 'Great migration'], about: 'Families from far away arrive with everything they own, looking for a home.', where: 'place', days: 1 / 24, sudden: true, odds: 2, look: 'none',
      ends: 'New settlers arrive in {place}.', fx: [fx('arrive', { n: 2, all: false }, 'start')], next: [] },
    pioneers: { name: 'Pioneers', icon: 'campfire', group: 'joy', about: 'A few families set out from here and light a campfire in the wild. Their camp grows into a settlement of its own.', where: 'place', days: 1 / 24, sudden: true, odds: 1, look: 'none',
      ends: 'Pioneers set out from {place}.', fx: [fx('found', { n: 2 }, 'start')], next: [] },
    rush: { name: 'Gold rush', icon: 'gold-bar', group: 'joy', names: ['A promising vein', 'Gold rush', 'Great gold rush', 'Mountain of gold'], about: 'Ore pours out and fortune hunters pour in. So do thieves.', where: 'place', days: 60, odds: 1, look: 'gold',
      begins: 'Gold is found near {place}!', ends: 'The gold near {place} runs out.', fx: [fx('yield', { goods: { ore: 120, food: -15 } }), fx('arrive', { n: 3, all: false }, 'start')], next: [next('raid', 20, 10, 40, { when: 'start' })] },
    // ---------------------------------------------------------------- small things, to one house, farm or person.
    // home: which building it happens to; who: a list in MA.CULPRITS that must have somebody the lore of the place allows
    theft: { name: 'Burglary', icon: 'robber', group: 'small', small: 1, where: 'place', home: 'house', who: 'thief', about: 'Someone breaks into a house and steals. It is one of the people here, if somebody has it in them, openly or in secret.', days: 1 / 24, sudden: true, odds: 2, look: 'none',
      ends: 'The {victim} home in {place} is broken into, and {loot} is gone. {suspect}', fx: [fx('note', { text: 'Robbed: {loot} is missing.' }, 'start'), fx('trace', { type: 'quest', name: 'Who robbed the {victim} family?', text: '{loot} was taken. There is a small reward for whoever brings it back.' }, 'start')], next: [next('unrest', 2, 5, 15, { str: -1 })] },
    crops: { name: 'Crops eaten', icon: 'wheat', group: 'small', small: 1, where: 'place', home: 'farm', who: 'crops', about: 'Something comes out of the wild at night and ruins a whole field.', days: 1 / 24, sudden: true, odds: 3, look: 'none', notIn: 'winter',
      ends: '{who} ruins the crops of the {victim} farm near {place} in a single night.', fx: [fx('field', { days: 60 }, 'start'), fx('yield', { goods: { food: -12 } })], next: [next('hunt', 35, 1, 4)] },
    livestock: { name: 'Livestock taken', icon: 'wolf-head', group: 'small', small: 1, where: 'place', home: 'farm', who: 'beasts', about: 'A hunter from the woods helps itself to the animals.', days: 1 / 24, sudden: true, odds: 3, look: 'none',
      ends: '{who} gets in among the animals of the {victim} farm near {place}.', fx: [fx('yield', { goods: { food: -8 } }), fx('trace', { type: 'danger', name: 'Tracks of {who}', text: 'Seen here on {day}, and it will be back.' }, 'start')], next: [next('hunt', 45, 1, 4), next('livestock', 25, 3, 12)] },
    hunt: { name: 'Hunt', icon: 'high-shot', group: 'small', small: 1, where: 'place', about: 'The people have had enough and go after whatever did it.', days: 1, odds: 0, look: 'none',
      begins: 'Hunters set out from {place}.', ends: 'The hunters return to {place} with a story to tell.', fx: [], next: [] },
    housefire: { name: 'House fire', icon: 'burning-embers', group: 'small', small: 1, where: 'place', home: 'house', about: 'One house burns. The neighbours help to put it out, and it is built up again in a month or so.', days: 1 / 24, sudden: true, odds: 1, look: 'none',
      ends: 'The {victim} home in {place} burns down. The family gets out in time.', fx: [fx('house', { days: 40 }, 'start')], next: [next('fire', 4, 0, 0, { str: -1 })] },
    poached: { name: 'Poaching', icon: 'deer', group: 'small', small: 1, where: 'place', who: 'poacher', about: 'Someone hunts where they should not.', days: 1 / 24, sudden: true, odds: 1, look: 'none',
      ends: 'A deer from the lord\'s woods is found skinned near {place}. {suspect}', fx: [], next: [] },
    swindle: { name: 'Swindle', icon: 'coins', group: 'small', small: 1, where: 'place', home: 'house', who: 'swindler', about: 'Somebody sells something that is not quite what it seemed.', days: 1 / 24, sudden: true, odds: 1, look: 'none',
      ends: 'The {victim} family in {place} paid good coin for a worthless charm. {suspect}', fx: [fx('note', { text: 'Swindled out of their savings.' }, 'start')], next: [] },
    haunting: { name: 'Haunting', icon: 'ghost', group: 'small', small: 1, where: 'place', home: 'house', who: 'ghosts', about: 'Doors slam and candles go out. Only in worlds that have the restless dead.', days: 5, odds: 1, look: 'none',
      begins: '{who} is seen in the {victim} home in {place}.', ends: 'The {victim} home in {place} is quiet again.', fx: [fx('trace', { type: 'danger', name: 'The haunted {victim} house', text: '{who} walks here after dark.' }, 'start')], next: [] },
    brawl: { name: 'Tavern brawl', icon: 'beer-stein', group: 'small', small: 1, where: 'place', home: 'tavern', about: 'It started over a game of dice.', days: 1 / 24, sudden: true, odds: 2, look: 'none',
      ends: 'A brawl at {house} in {place} ends with broken chairs and sore heads.', fx: [], next: [next('feud', 15, 1, 5)] },
    feud: { name: 'Feud', icon: 'crossed-swords', group: 'small', small: 1, where: 'place', home: 'house', about: 'Two families stop speaking to each other.', days: 30, odds: 1, look: 'none',
      begins: 'The {victim} and {other} families of {place} have fallen out.', ends: 'The {victim} and {other} families of {place} shake hands.', fx: [], next: [next('housefire', 8, 5, 25, { when: 'start' })] },
    lost: { name: 'Lost child', icon: 'baby-face', group: 'small', small: 1, where: 'place', home: 'house', about: 'A child does not come home. The whole place goes looking.', days: 2, odds: 1, look: 'none',
      begins: 'A child of the {victim} family is missing from {place}.', ends: 'The missing child of the {victim} family is found safe near {place}.', fx: [fx('trace', { type: 'quest', name: 'A missing child', text: 'Last seen by the woods, chasing a white hare.' }, 'start')], next: [] },
    hoard: { name: 'Buried treasure', icon: 'open-treasure-chest', group: 'small', small: 1, where: 'place', home: 'farm', about: 'A plough hits something that is not a stone.', days: 1 / 24, sudden: true, odds: 1, look: 'none',
      ends: 'The {victim} family of {place} digs up a chest of old silver.', fx: [fx('note', { text: 'Found a chest of old silver, and tells nobody how much was in it.' }, 'start')], next: [next('theft', 40, 2, 10)] },
    catch: { name: 'Great catch', icon: 'fishing-net', group: 'small', small: 1, where: 'place', near: 'water', about: 'The nets are so full that they have to be cut.', days: 2, odds: 1, look: 'none',
      begins: 'The boats of {place} come home full to the brim.', ends: 'The great catch in {place} is salted and stored.', fx: [fx('yield', { goods: { fish: 30 } })], next: [] },
    // ---------------------------------------------------------------- crown and court
    wedding: { name: 'Royal wedding', icon: 'ring', group: 'court', about: 'Two realms are joined at the altar.', where: 'place', needs: 'realm', days: 3, odds: 1, look: 'joy',
      begins: '{place} prepares for a royal wedding.', ends: 'Bells ring out over {place}: the wedding is celebrated.', fx: [fx('relation', { to: 'ally', who: '', ask: true }, 'end')], next: [next('festival', 60, 0, 2)] },
    death: { name: 'Death of the ruler', icon: 'crowned-skull', group: 'court', about: 'The ruler dies, and the heir takes the throne, if there is one.', where: 'place', needs: 'ruler', days: 1 / 24, sudden: true, odds: 0, look: 'none',
      ends: 'Dark news from {place}.', fx: [fx('leader', { what: 'dies', ask: true }, 'start')], next: [next('unrest', 25, 3, 15), next('war', 10, 10, 40)] },
    war: { name: 'War', icon: 'crossed-swords', group: 'court', about: 'The realm goes to war with its nearest neighbour.', where: 'realm', needs: 'realm', days: 1 / 24, sudden: true, odds: 0, look: 'none',
      ends: 'Banners are raised in {place}.', fx: [fx('relation', { to: 'war', who: '', ask: true }, 'start')], next: [] },
    omen: { name: 'Omen', icon: 'comet-spark', group: 'court', about: 'A comet, a two-headed calf, a dream shared by a whole village. It may mean something, or nothing.', where: 'place', days: 1 / 24, sudden: true, odds: 1, look: 'none',
      ends: 'A strange omen is seen over {place}.', fx: [], next: [next('plague', 15, 10, 40), next('quake', 15, 5, 40), next('harvest', 20, 20, 60), next('settlers', 20, 10, 40)] },
  };
  // Who can be behind something. job: 'portrait|role' that the Lore and the NPC manager must allow, people: a people that must exist,
  // land: kinds of terrain nearby, winter: only then. Beasts without a portrait of their own are found everywhere the land suits them
  MA.CULPRITS = {
    thief: [{ job: 'bandit|Rogue' }, { job: 'bandit|Pickpocket' }, { job: 'kenku-head|Kenku thief' }], poacher: [{ job: 'robin-hood-hat|Poacher' }], swindler: [{ job: 'drama-masks|Charlatan' }, { job: 'drama-masks|Quack healer' }],
    crops: [{ name: 'A herd of wild boar', land: 'forest ancient' }, { name: 'A herd of deer', land: 'forest ancient grass valley' }, { name: 'A cloud of crows' }, { name: 'A plague of rats', land: 'farmland plains grass' }, { name: 'A swarm of locusts', land: 'desert plains savanna' }, { name: 'A hungry wolf pack', job: 'wolf-head|Wolf pack', land: 'forest ancient hills tundra' },
      { name: 'A band of goblins', job: 'goblin-head|Goblin scout', people: 'goblin', land: 'hills mountains forest swamp' }, { name: 'A hill giant', job: 'giant|Hill giant', land: 'hills mountains' }, { name: 'An owlbear', job: 'bear-head|Owlbear', land: 'forest ancient' }, { name: 'A troll', job: 'troll|Cave troll', land: 'mountains swamp hills' }],
    beasts: [{ name: 'A fox' }, { name: 'A wolf pack', job: 'wolf-head|Wolf pack', land: 'forest ancient hills tundra mountains grass' }, { name: 'A dire wolf', job: 'wolf-head|Dire wolf', land: 'forest ancient tundra' }, { name: 'A cave bear', job: 'bear-head|Cave bear', land: 'mountains hills forest' }, { name: 'A giant spider', job: 'spider-face|Giant spider', land: 'ancient forest swamp' },
      { name: 'A werewolf', job: 'werewolf|Werewolf', land: 'forest ancient' }, { name: 'A young dragon', job: 'dragon-head|Young dragon', land: 'mountains volcanic' }, { name: 'An ogre', job: 'ogre|Ogre brute', land: 'hills mountains swamp' }],
    ghosts: [{ name: 'A restless spirit', job: 'skeleton|Restless dead' }, { name: 'A vampire', job: 'vampire-dracula|Vampire spawn' }],
  };
  MA.LOOT = ['a silver candlestick', 'a purse of coins', 'a wedding ring', 'grandmother\'s brooch', 'a good pair of boots', 'a ham and a wheel of cheese', 'a locked box nobody will talk about', 'a painted icon', 'a hunting knife with a bone handle', 'a jar of savings from under the floor'];
})(window.MA);
