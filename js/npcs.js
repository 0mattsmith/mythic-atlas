/* D&D Map Builder - characters & creatures: portraits, random NPCs and token drawing (used by interiors and caves) */
'use strict';
(function (MA) {
  const U = MA.util;

  // portrait icon -> label, grouped. Old saves keep working: every earlier MA.NPC_ICONS key is still here.
  const GROUPS = [
    { key: 'folk', name: 'Townsfolk', color: '#2f5f8a', items: { meeple: 'Commoner', farmer: 'Farmer', cook: 'Cook / Innkeeper', blacksmith: 'Smith / Craftsman', person: 'Merchant', 'baby-face': 'Child', 'pilgrim-hat': 'Pilgrim / Traveller', 'jester-hat': 'Bard / Jester', 'robin-hood-hat': 'Hunter / Ranger', 'quill-ink': 'Scribe', hiking: 'Guide', 'ship-wheel': 'Sailor', 'tarot-09-the-hermit': 'Hermit' } },
    { key: 'peoples', name: 'Peoples', color: '#3f7a4a', items: { 'dwarf-face': 'Dwarf', 'dwarf-king': 'Dwarf Lord', 'woman-elf-face': 'Elf', 'elf-helmet': 'Elf Warrior', 'kenku-head': 'Kenku', 'triton-head': 'Triton', 'viking-head': 'Northlander' } },
    { key: 'nobles', name: 'Nobility & Faith', color: '#8a6a1f', items: { 'old-king': 'Noble', 'queen-crown': 'Queen / Lady', 'meeple-king': 'Ruler', 'monk-face': 'Priest / Monk', 'nun-face': 'Nun / Healer', 'sun-priest': 'Sun Priest', 'doctor-face': 'Physician', prayer: 'Cleric', 'prayer-beads': 'Acolyte', 'pope-crown': 'Archpriest' } },
    { key: 'arms', name: 'Soldiers & Adventurers', color: '#7a2f2f', items: { 'black-knight-helm': 'Guard / Knight', 'visored-helm': 'Paladin', barbarian: 'Barbarian', swordwoman: 'Sellsword', 'wizard-face': 'Wizard', 'witch-face': 'Witch', 'warlock-hood': 'Warlock', 'pirate-captain': 'Pirate Captain', swordman: 'Fighter', pikeman: 'Soldier', 'cracked-helm': 'Veteran', bowman: 'Scout', 'centurion-helmet': 'Guard Captain', 'spartan-helmet': 'Gladiator', 'horned-helm': 'Berserker', 'stag-head': 'Druid', 'fire-silhouette': 'Sorcerer', 'pointy-hat': 'Apprentice Mage', 'wizard-staff': 'Archmage' } },
    { key: 'shady', name: 'Shady Folk', color: '#4a3a5a', items: { bandit: 'Rogue', 'hooded-figure': 'Mysterious Stranger', cowled: 'Cultist', 'hooded-assassin': 'Assassin', 'executioner-hood': 'Executioner', 'drama-masks': 'Charlatan', 'brass-knuckles': 'Thug', bandana: 'Bandit Captain', 'pirate-hat': 'Pirate Crew', 'evil-book': 'Cult Leader', eyepatch: 'Crime Lord', 'cloak-dagger': 'Spymaster' } },
    { key: 'monsters', name: 'Monsters & Creatures', color: '#8a2a1a', items: { 'goblin-head': 'Goblin', 'orc-head': 'Orc', troll: 'Troll', ogre: 'Ogre', giant: 'Giant', minotaur: 'Minotaur', imp: 'Imp', fairy: 'Fairy', 'vampire-dracula': 'Vampire', werewolf: 'Werewolf', skeleton: 'Undead', 'mummy-head': 'Mummy', 'crowned-skull': 'Lich', 'golem-head': 'Golem', 'medusa-head': 'Medusa', 'spider-face': 'Giant Spider', 'dragon-head': 'Dragon', 'wolf-head': 'Wolf', 'bear-head': 'Bear', 'bat-wing': 'Bat Swarm' } },
  ];
  const byIcon = {}; for (const g of GROUPS) for (const [k, v] of Object.entries(g.items)) { if (window.GAME_ICONS && !window.GAME_ICONS[k]) continue; byIcon[k] = { label: v, group: g }; }
  for (const g of GROUPS) for (const k of Object.keys(g.items)) if (!byIcon[k]) delete g.items[k];
  // Portraits added later. pickIcon leaves them out: rooms in older worlds are recognised by making the same picks again
  const LATER = ['quill-ink', 'hiking', 'ship-wheel', 'tarot-09-the-hermit', 'prayer', 'prayer-beads', 'pope-crown', 'swordman', 'pikeman', 'cracked-helm', 'bowman', 'centurion-helmet', 'spartan-helmet', 'horned-helm', 'stag-head', 'fire-silhouette', 'pointy-hat', 'wizard-staff', 'drama-masks', 'brass-knuckles', 'bandana', 'pirate-hat', 'evil-book', 'eyepatch', 'cloak-dagger'];
  MA.NPC_ICONS = {}; for (const [k, v] of Object.entries(byIcon)) MA.NPC_ICONS[k] = v.label;

  const ROLES = {
    meeple: ['Townsperson', 'Labourer', 'Washerwoman', 'Night watchman', 'Ferryman'], farmer: ['Farmer', 'Shepherd', 'Swineherd', 'Beekeeper'], cook: ['Innkeeper', 'Cook', 'Barkeep', 'Butcher'], blacksmith: ['Blacksmith', 'Carpenter', 'Mason', 'Cooper', 'Tanner'],
    person: ['Merchant', 'Moneylender', 'Spice trader', 'Clerk'], 'baby-face': ['Street urchin', 'Curious child', 'Errand runner'], 'pilgrim-hat': ['Pilgrim', 'Travelling tinker', 'Wandering scholar'], 'jester-hat': ['Bard', 'Court jester', 'Juggler', 'Fortune teller'], 'robin-hood-hat': ['Hunter', 'Ranger', 'Trapper', 'Poacher'],
    'dwarf-face': ['Dwarven miner', 'Dwarven brewer', 'Dwarven smith'], 'dwarf-king': ['Dwarf thane', 'Clan elder'], 'woman-elf-face': ['Elven envoy', 'Elven herbalist', 'Elven minstrel'], 'elf-helmet': ['Elven scout', 'Elven warden'], 'kenku-head': ['Kenku messenger', 'Kenku thief'], 'triton-head': ['Triton envoy', 'Sea-folk trader'], 'viking-head': ['Northlander raider', 'Northlander skald'],
    'old-king': ['Lord of the manor', 'Baron', 'Old count'], 'queen-crown': ['Lady of the court', 'Duchess', 'Queen'], 'meeple-king': ['King', 'Burgomaster', 'Guildmaster'], 'monk-face': ['Priest', 'Monk', 'Abbot'], 'nun-face': ['Nun', 'Healer', 'Sister of mercy'], 'sun-priest': ['Sun priest', 'Temple oracle'], 'doctor-face': ['Physician', 'Apothecary', 'Plague doctor'],
    'black-knight-helm': ['Town guard', 'Knight', 'Gate sergeant'], 'visored-helm': ['Paladin', 'Holy knight'], barbarian: ['Barbarian', 'Pit fighter'], swordwoman: ['Sellsword', 'Duellist', 'Bounty hunter'], 'wizard-face': ['Wizard', 'Court mage', 'Sage'], 'witch-face': ['Hedge witch', 'Hag', 'Wise woman'], 'warlock-hood': ['Warlock', 'Necromancer'], 'pirate-captain': ['Pirate captain', 'Smuggler', 'Ship\'s captain'],
    bandit: ['Rogue', 'Pickpocket', 'Highwayman', 'Fence'], 'hooded-figure': ['Mysterious stranger', 'Informant', 'Spy'], cowled: ['Cultist', 'Doomsayer'], 'hooded-assassin': ['Assassin', 'Guild enforcer'], 'executioner-hood': ['Executioner', 'Torturer', 'Jailer'],
    // the rest of the usual callings. Their personalities are in npc-traits.js, and where they turn up is in npc-rules.js
    'quill-ink': ['Scribe', 'Copyist'], hiking: ['Guide', 'Mountain guide'], 'ship-wheel': ['Sailor', 'Deckhand'], 'tarot-09-the-hermit': ['Hermit'], prayer: ['Cleric', 'Travelling cleric'], 'prayer-beads': ['Acolyte'], 'pope-crown': ['Archpriest'],
    swordman: ['Fighter'], pikeman: ['Soldier'], 'cracked-helm': ['Veteran'], bowman: ['Scout'], 'centurion-helmet': ['Guard captain'], 'spartan-helmet': ['Gladiator'], 'horned-helm': ['Berserker'], 'stag-head': ['Druid', 'Grove keeper'], 'fire-silhouette': ['Sorcerer'], 'pointy-hat': ['Apprentice mage'], 'wizard-staff': ['Archmage'],
    'drama-masks': ['Charlatan', 'Quack healer'], 'brass-knuckles': ['Thug', 'Debt collector'], bandana: ['Bandit captain'], 'pirate-hat': ['Pirate', 'Pirate bosun'], 'evil-book': ['Cult leader'], eyepatch: ['Crime lord'], 'cloak-dagger': ['Spymaster'],
  };
  const MONSTER = { 'goblin-head': ['Goblin scout', 'Goblin boss', 'Goblin archer'], 'orc-head': ['Orc raider', 'Orc war chief'], troll: ['Cave troll', 'Bridge troll'], ogre: ['Ogre brute'], giant: ['Hill giant', 'Stone giant'], minotaur: ['Minotaur'], imp: ['Imp'], fairy: ['Sprite', 'Pixie'], 'vampire-dracula': ['Vampire lord', 'Vampire spawn'], werewolf: ['Werewolf'], skeleton: ['Skeleton warrior', 'Restless dead'], 'mummy-head': ['Mummy'], 'crowned-skull': ['Lich'], 'golem-head': ['Stone golem', 'Clay golem'], 'medusa-head': ['Medusa'], 'spider-face': ['Giant spider', 'Spider broodmother'], 'dragon-head': ['Young dragon', 'Ancient dragon'], 'wolf-head': ['Dire wolf', 'Wolf pack'], 'bear-head': ['Cave bear', 'Owlbear'], 'bat-wing': ['Swarm of bats', 'Giant bat'] };
  const LOOK = ['Weathered and soft-spoken', 'Tall, gaunt and watchful', 'Round-faced and cheerful', 'Scarred and blunt', 'Elegant and impeccably dressed', 'Nervous, with darting eyes', 'Stooped and ancient', 'Young and eager', 'Broad-shouldered and loud', 'Sharp-tongued and quick-witted', 'Calm, with a faraway gaze', 'Missing two fingers on the left hand', 'Wears far too much jewellery', 'Smells faintly of woodsmoke'];
  const QUIRK = ['Hums old sea shanties.', 'Collects strange buttons.', 'Never sits with their back to a door.', 'Speaks in proverbs.', 'Laughs at their own jokes.', 'Bites their nails when lying.', 'Keeps a pet rat in a pocket.', 'Quotes scripture at odd moments.', 'Always counts coins twice.', 'Calls everyone "friend".', 'Has a terrible memory for names.', 'Insists on haggling over everything.'];
  const SECRET = ['Secretly in debt to the thieves\' guild.', 'Is an informant for the local lord.', 'Knows where a dragon\'s egg is hidden.', 'Was once a famous adventurer.', 'Is hiding a cursed heirloom.', 'Is being blackmailed.', 'Worships a forbidden god.', 'Is the lost heir of a noble house.', 'Saw something terrible in the woods last month.', 'Is plotting to leave town for good.', 'Has a twin no one knows about.', 'Owes their life to a local criminal.'];
  const BEAST = ['Lurks in the shadows, waiting.', 'Guards its lair fiercely.', 'Hungry and restless.', 'Sleeps atop a pile of stolen loot.', 'Wounded and dangerous.', 'Can be bargained with, for a price.', 'Serves a darker master.', 'Hates the light.'];

  MA.NPCS = {
    groups: GROUPS, byIcon, traits: { LOOK, QUIRK, SECRET }, roles: Object.assign({}, ROLES, MONSTER),
    color(icon) { return (byIcon[icon] && byIcon[icon].group.color) || '#2f5f8a'; },
    isMonster(icon) { return !!(byIcon[icon] && byIcon[icon].group.key === 'monsters'); },
    pickIcon(r, groups = ['folk', 'peoples']) { const ks = Object.keys(byIcon).filter((k) => groups.includes(byIcon[k].group.key) && !LATER.includes(k)); return r.pick(ks); },
    // a fresh character: random name, role and description for the portrait. as: a role to use instead of a random one
    make(icon, x, y, r, as) {
      r = r || U.rng((Math.random() * 1e9) | 0);
      if (!icon || icon === 'random' || !byIcon[icon]) icon = MA.NPCS.pickIcon(r, ['folk', 'peoples', 'nobles', 'arms', 'shady']);
      const mon = MA.NPCS.isMonster(icon); let name, role, description;
      if (mon) { role = r.pick(MONSTER[icon] || [MA.NPC_ICONS[icon]]); name = role; description = r.pick(BEAST); }
      else { role = r.pick(ROLES[icon] || [MA.NPC_ICONS[icon] || 'Character']); name = MA.names.person(r); description = r.pick(LOOK) + '. ' + r.pick(QUIRK); }
      if (as) { role = as; if (mon) name = as; }
      return { id: U.uid('ob'), kind: 'npc', type: icon, x, y, w: 3.4, h: 3.4, rot: 0, name, role, description, notes: mon ? '' : r.pick(SECRET), hidden: false, color: MA.NPCS.color(icon) };
    },
    // new random name / role / personality for an existing token (undoable)
    reroll(ed, o) { const n = MA.NPCS.make(o.type, o.x, o.y); ed.checkpoint(); Object.assign(o, { name: n.name, role: n.role, description: n.description, notes: n.notes }); MA.app.changed(); MA.app.ui.refreshPanel(); },
    // left-toolbar sections for placing characters
    toolSections() {
      const out = GROUPS.map((g, i) => ({ title: i ? g.name : 'Characters · ' + g.name, items: (i ? [] : [{ id: 'place:npc:random', label: 'Random Character', icon: 'perspective-dice-six-faces-random', draggable: true, hint: 'Places a random character with a name, role, personality and secret. Change anything in the panel on the right.' }]).concat(Object.entries(g.items).map(([k, n]) => ({ id: 'place:npc:' + k, label: n, icon: k, draggable: true, hint: g.key === 'monsters' ? 'Place a creature token. Name it and record tactics or treasure in the panel.' : 'Place a character token with a random name, personality and secret. Edit them in the panel on the right.' }))) }));
      return out;
    },
    // grouped options for the portrait picker
    selectOpts() { return GROUPS.map((g) => ({ group: g.name, items: Object.entries(g.items) })); },
    drawToken(ctx, o, z, opts = {}) {
      const r = o.w / 2; const mon = MA.NPCS.isMonster(o.type); ctx.save(); if (o.hidden) ctx.globalAlpha = 0.55; ctx.beginPath(); ctx.arc(o.x, o.y, r, 0, 7); ctx.fillStyle = mon ? '#f3d9cf' : '#f6ecd2'; ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 6; ctx.fill(); ctx.shadowColor = 'transparent';
      ctx.lineWidth = r * 0.16; ctx.strokeStyle = o.color || MA.NPCS.color(o.type); ctx.stroke(); MA.icon.draw(ctx, o.type, o.x, o.y, r * 1.45, mon ? '#4a120a' : '#2a1f16');
      if (z > (opts.nameZ || 6)) MA.draw.text(ctx, o.name, o.x, o.y + r + 0.9, { size: Math.max(0.9, 11 / z), font: 'MedievalSharp', color: '#fff6e0', halo: 'rgba(20,14,8,0.85)', haloW: 0.3 });
      ctx.restore();
    },
  };
  MA.NPCS.makePlain = MA.NPCS.make; // before species were added (species.js wraps make)
})(window.MA);
