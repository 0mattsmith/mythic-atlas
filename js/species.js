/* D&D Map Builder - species (peoples) and their subraces, your own species, and the hooks that give
   every character a species: NPC tokens, the NPC panel and the 3D hero / residents.
   The descriptions are our own generic fantasy write-ups, not rules text from any game. */
'use strict';
(function (MA) {
  const U = MA.util, { h } = MA.dom;

  // look: skin (hex), skins (random variety for NPCs), hair, height and build (x the base model), ears
  // 'round' | 'pointed' | 'long', horns 'none' | 'small' | 'curled' | 'ram', tusks, beard, tail 'none' | 'thin' | 'thick', eyes (glow colour or ''), headwear (show helmets / hats)
  const LOOK0 = { skin: '#e0ac85', hair: '#4a3020', height: 1, build: 1, ears: 'round', horns: 'none', hornColor: '#3b2f27', tusks: false, beard: false, tail: 'none', eyes: '', headwear: true, model: 'Knight' };
  const T = (name, text) => ({ name, text });

  const BUILTIN = [
    { id: 'human', name: 'Human', kind: 'playable', icon: 'meeple', size: 'Medium', lifespan: 'Around 80 years',
      summary: 'Adaptable, culturally diverse and found in every land.',
      description: 'Humans are the most widespread of the peoples. Their lives are short next to elves and dwarves, so they build, roam, trade and quarrel with restless energy. No two human kingdoms look, dress or worship alike, and you will find them in every city, farm, ship and frontier.',
      traits: [T('Adaptable', 'Picks up new trades, tongues and customs faster than anyone.'), T('Driven', 'A short life pushes them to leave a mark: great deeds, great cities, great mistakes.'), T('Many cultures', 'Every region has its own customs, clothing, faith and look.'), T('Everywhere', 'Welcome, or at least unsurprising, in almost any settlement.')],
      look: { skin: '#e0ac85', skins: ['#f3cfb3', '#e8b896', '#d29a72', '#b07650', '#8a5636', '#5e3a24'], hair: '#4a3020' } },
    { id: 'elf', name: 'Elf', kind: 'playable', icon: 'woman-elf-face', size: 'Medium', lifespan: 'Several centuries',
      summary: 'Graceful, long-lived and steeped in magic.',
      description: 'Elves are slender, quick and patient folk who measure their lives in centuries. Many feel a deep bond with magic and the old places of the world, and they remember slights and kindnesses long after the humans who caused them are dust.',
      traits: [T('Keen senses', 'Sharp eyes and ears; very little slips past an elf on watch.'), T('Agile', 'Light on their feet, with a natural gift for bows and blades.'), T('Fey-touched mind', 'Hard to beguile or put to sleep with charms.'), T('Meditative rest', 'Rests through a few hours of quiet, waking trance instead of sleep.'), T('Long memory', 'Lives so long that old history is often personal memory.')],
      look: { skin: '#eccaa8', skins: ['#f3d8bd', '#eccaa8', '#d7ab82', '#b98a64'], hair: '#d8b45a', height: 1.05, build: 0.92, ears: 'pointed' },
      subraces: [
        { id: 'high', name: 'High Elf', description: 'Scholarly and proud, raised in shining towers. Most have a small spark of arcane talent from childhood.', traits: [T('Arcane spark', 'Knows a simple spell or cantrip without study.'), T('Learned', 'Speaks an extra language and knows old lore.')], look: { skin: '#f0d6bb', hair: '#e6c86a' } },
        { id: 'wood', name: 'Wood Elf', description: 'Wary forest wanderers who move unseen beneath the trees and live close to the land.', traits: [T('Swift stride', 'Covers ground faster than most folk.'), T('One with the wild', 'Can vanish into leaves, mist or rain.')], look: { skin: '#c99a6e', skins: ['#d7a97c', '#c99a6e', '#a8774f', '#7f5537'], hair: '#7a4a24' } },
        { id: 'drow', name: 'Dark Elf (Drow)', description: 'Elves of the deep places beneath the world, shaped by darkness, intrigue and old grudges with their surface kin.', traits: [T('Deep sight', 'Sees far into total darkness.'), T('Sun-shy', 'Bright daylight is uncomfortable and dazzling.'), T('Shadow magic', 'Can call up faerie light or a patch of magical darkness.')], look: { skin: '#5d5874', skins: ['#5d5874', '#4c4862', '#6a6080'], hair: '#ecebf2' } },
        { id: 'eladrin', name: 'Eladrin', description: 'Elves still bound to the realm of the fey. Their mood and colouring shift with the seasons, from spring joy to winter sorrow.', traits: [T('Fey step', 'Can blink a short distance in a heartbeat.'), T('Seasonal heart', 'Their temperament follows a season: spring, summer, autumn or winter.')], look: { skin: '#f0d0d8', skins: ['#cfe6c4', '#f6d9a8', '#e9b58e', '#d8e4f0'], hair: '#9fd4ff', eyes: '#bfe8ff' } },
      ] },
    { id: 'dwarf', name: 'Dwarf', kind: 'playable', icon: 'dwarf-face', size: 'Medium (stocky)', lifespan: 'Around 350 years',
      summary: 'Hardy, bound by tradition and famous for craftsmanship.',
      description: 'Dwarves are short, broad and as stubborn as the stone they carve. Clan, oath and craft shape their lives. A dwarven blade, gate or tankard is made to outlast its maker, and a dwarven grudge lasts even longer.',
      traits: [T('Hardy', 'Shrugs off poison, sickness and hardship.'), T('Dark sight', 'Sees well in dim light and darkness underground.'), T('Stonecunning', 'Reads stonework, tunnels and old masonry like a book.'), T('Craft tradition', 'Raised in a clan trade: smithing, brewing, masonry or mining.'), T('Steady', 'Heavy armour hardly slows them down.')],
      look: { skin: '#dfa27c', skins: ['#ecb894', '#dfa27c', '#c98a64', '#a4694a'], hair: '#8a3f1c', height: 0.78, build: 1.22, beard: true },
      subraces: [
        { id: 'hill', name: 'Hill Dwarf', description: 'Warm, sharp-eyed dwarves of the foothills and valleys, known for good sense and great endurance.', traits: [T('Dwarven toughness', 'Tougher and harder to bring down than most.'), T('Shrewd', 'Good judgement and a keen eye for people.')], look: { skin: '#e0a07a', hair: '#9a4a22' } },
        { id: 'mountain', name: 'Mountain Dwarf', description: 'Strong and martial dwarves of the high halls, trained in arms and armour from youth.', traits: [T('Mountain strength', 'Very strong for their size.'), T('Armour training', 'At home in mail and plate.')], look: { skin: '#e8b08a', hair: '#5a3a22' } },
        { id: 'duergar', name: 'Duergar (Grey Dwarf)', description: 'Grim dwarves of the deep underworld, hardened by long captivity and toil. Some can swell in size or fade from sight.', traits: [T('Deep sight', 'Sees far into total darkness.'), T('Iron will', 'Resists charms, illusions and fear.'), T('Grow or fade', 'Can briefly grow larger, or turn unseen.'), T('Sun-shy', 'Bright daylight is uncomfortable.')], look: { skin: '#8e8c8a', skins: ['#8e8c8a', '#7d7b7a', '#9a9690'], hair: '#d4d2cc' } },
      ] },
    { id: 'halfling', name: 'Halfling', kind: 'playable', icon: 'person', size: 'Small', lifespan: 'Around 150 years',
      summary: 'Stealthy, lucky and socially flexible.',
      description: 'Halflings are small, cheerful folk who love good food, good company and a quiet life, though some catch the wanderlust. They have an uncanny knack for being in the right place, and an even better knack for slipping away from the wrong one.',
      traits: [T('Lucky', 'Fortune seems to smile on them when things go badly.'), T('Brave', 'Hard to frighten, for all their size.'), T('Nimble', 'Can slip past or between larger creatures.'), T('Easy company', 'Gets along with almost anyone.')],
      look: { skin: '#eab792', skins: ['#f1c8a6', '#eab792', '#d39d76', '#a8714d'], hair: '#6a3d1e', height: 0.6, build: 0.95, ears: 'pointed' },
      subraces: [
        { id: 'lightfoot', name: 'Lightfoot Halfling', description: 'Friendly travellers who hide easily, even behind people taller than they are.', traits: [T('Naturally stealthy', 'Can hide behind someone bigger.'), T('Charming', 'Puts strangers at ease.')] },
        { id: 'stout', name: 'Stout Halfling', description: 'Sturdier halflings, said to have a little dwarf in them somewhere back up the family tree.', traits: [T('Stout heart', 'Resists poison and keeps going.')], look: { build: 1.05, skin: '#e0a67e' } },
      ] },
    { id: 'gnome', name: 'Gnome', kind: 'playable', icon: 'wizard-face', size: 'Small', lifespan: 'Around 400 years',
      summary: 'Inventive, curious and magically inclined.',
      description: 'Gnomes are small, quick-witted and endlessly curious. They throw themselves into invention, illusion, jokes and study with the same delight, and a gnome workshop is usually a happy, smoky, slightly dangerous place.',
      traits: [T('Gnome cunning', 'A sharp mind that resists magic aimed at it.'), T('Dark sight', 'Sees well in dim light and darkness.'), T('Tinkerer', 'Loves to build, fix and take things apart.'), T('Curious', 'Asks questions until someone answers.')],
      look: { skin: '#efc29c', skins: ['#f3cfae', '#efc29c', '#d9a57c', '#b4835e'], hair: '#f1efe8', height: 0.56, build: 0.9, ears: 'pointed' },
      subraces: [
        { id: 'forest', name: 'Forest Gnome', description: 'Shy gnomes of the woods, friends with small animals and masters of simple illusions.', traits: [T('Natural illusionist', 'Can make small illusions of sound and light.'), T('Speaks with small beasts', 'Squirrels, birds and foxes understand them.')], look: { hair: '#c85a2a', skin: '#e2b088' } },
        { id: 'rock', name: 'Rock Gnome', description: 'Tinkerers and engineers who fill their homes with clockwork toys and gadgets.', traits: [T('Artificer\'s lore', 'Knows a great deal about magic items, alchemy and machines.'), T('Clockwork tinker', 'Can build small clockwork devices.')], look: { hair: '#f1efe8' } },
      ] },
    { id: 'orc', name: 'Orc / Half-Orc', kind: 'playable', icon: 'orc-head', size: 'Medium (powerful)', lifespan: 'Around 50 to 75 years',
      summary: 'Strong, resilient and often drawn to martial roles.',
      description: 'Orcs are big, tough and passionate people with tusked jaws and fierce pride. Many tribes live by strength and the hunt, and in the wider world they are often found as soldiers, guards, smiths and champions. Half-orcs carry both orc and human blood and walk between both worlds.',
      traits: [T('Relentless', 'Can stay on their feet after a blow that would drop anyone else.'), T('Powerful build', 'Carries, pushes and lifts like someone much bigger.'), T('Dark sight', 'Sees well in dim light and darkness.'), T('Fierce', 'A furious charge and a frightening glare.')],
      look: { skin: '#7f9a5c', skins: ['#7f9a5c', '#6d8a4e', '#8f9a6a', '#6a7a5a'], hair: '#1e1a18', height: 1.1, build: 1.2, ears: 'pointed', tusks: true },
      subraces: [
        { id: 'orc', name: 'Orc', description: 'Full-blooded orcs, broad and towering, often raised in tribes of the hills and wilds.', traits: [T('Mighty', 'Exceptionally strong.')] },
        { id: 'half-orc', name: 'Half-Orc', description: 'Of orc and human parents. Smaller tusks and a fierce presence; at home in human towns, though not always welcome there.', traits: [T('Menacing', 'Very good at intimidating people.'), T('Two bloods', 'Understands both orc and human ways.')], look: { skin: '#a3a87a', skins: ['#a3a87a', '#b0a986', '#8f9870', '#c0a888'], height: 1.04, build: 1.1 } },
      ] },
    { id: 'half-elf', name: 'Half-Elf', kind: 'playable', icon: 'elf-ear', size: 'Medium', lifespan: 'Around 180 years',
      summary: 'Socially adaptable and magically versatile.',
      description: 'Half-elves have one foot in the human world and one in the elven. They often grow up feeling at home everywhere and nowhere, which makes many of them natural diplomats, wanderers and go-betweens, with a touch of elven magic in the blood.',
      traits: [T('Two worlds', 'At ease among humans and elves alike.'), T('Silver tongue', 'Persuasive and good with people.'), T('Fey-touched mind', 'Hard to charm or put to sleep with magic.'), T('Versatile talents', 'Picks up a few extra skills on the way.')],
      look: { skin: '#e3b48f', skins: ['#f0cdb0', '#e3b48f', '#c99670', '#a1714f'], hair: '#5a3a22', height: 1.02, build: 0.97, ears: 'pointed' } },
    { id: 'dragonborn', name: 'Dragonborn', kind: 'playable', icon: 'dragon-breath', size: 'Medium (powerful)', lifespan: 'Around 80 years',
      summary: 'Proud, scaled folk with a dragon\'s blood and a dragon\'s breath.',
      description: 'Dragonborn are tall, scaled people who carry the blood of dragons, and the colour of their scales tells which kind. They value honour, clan and hard-won skill, and many feel a lifelong pull to prove themselves worthy of their ancestors. A dragonborn can breathe out a blast of their ancestor\'s power when roused.',
      traits: [T('Dragon breath', 'Can exhale a burst of fire, frost, lightning, acid or poison, depending on their ancestry.'), T('Scaled resilience', 'Their ancestry also shields them from that same kind of harm.'), T('Clan honour', 'A broken oath or a shamed clan is a wound that never quite heals.'), T('Imposing', 'Tall, broad and hard to ignore in any room.')],
      look: { skin: '#a8452e', skins: ['#a8452e', '#3f6aa8', '#c9a23a', '#3f7a4a', '#b8bcc4'], hair: '#3a2a1a', height: 1.08, build: 1.14, horns: 'small', hornColor: '#e8dcc0' },
      subraces: [
        { id: 'red', name: 'Red Dragonborn', description: 'Fiery and fierce; their breath is a gout of flame.', traits: [T('Fire breath', 'Breathes a cone of fire; unbothered by heat.')], look: { skin: '#a8452e', skins: ['#a8452e', '#8f3a28', '#b85a3a'] } },
        { id: 'gold', name: 'Gold Dragonborn', description: 'Noble and steady; their breath is fire, their temper rarely is.', traits: [T('Fire breath', 'Breathes a cone of fire; unbothered by heat.')], look: { skin: '#c9a23a', skins: ['#c9a23a', '#b89030', '#d8b452'] } },
        { id: 'brass', name: 'Brass Dragonborn', description: 'Talkative and sun-loving; they breathe a line of fire.', traits: [T('Fire breath', 'Breathes a line of fire; unbothered by heat.')], look: { skin: '#c08a3a', skins: ['#c08a3a', '#a87a34', '#d09a4a'] } },
        { id: 'blue', name: 'Blue Dragonborn', description: 'Proud and orderly; their breath is a crack of lightning.', traits: [T('Lightning breath', 'Breathes a line of lightning; storms barely sting.')], look: { skin: '#3f6aa8', skins: ['#3f6aa8', '#34588c', '#4a7ab8'] } },
        { id: 'bronze', name: 'Bronze Dragonborn', description: 'Dutiful sea-lovers; their breath is lightning.', traits: [T('Lightning breath', 'Breathes a line of lightning; storms barely sting.')], look: { skin: '#9a6a34', skins: ['#9a6a34', '#8a5e2c', '#aa7a44'] } },
        { id: 'black', name: 'Black Dragonborn', description: 'Patient and cunning; their breath is a spray of acid.', traits: [T('Acid breath', 'Breathes a line of acid; acid hardly burns them.')], look: { skin: '#3a3a40', skins: ['#3a3a40', '#2e2e34', '#46464e'] } },
        { id: 'copper', name: 'Copper Dragonborn', description: 'Witty pranksters; their breath is acid.', traits: [T('Acid breath', 'Breathes a line of acid; acid hardly burns them.')], look: { skin: '#b0643a', skins: ['#b0643a', '#9a5634', '#c0744a'] } },
        { id: 'green', name: 'Green Dragonborn', description: 'Sly and secretive; their breath is a cloud of poison.', traits: [T('Poison breath', 'Breathes a cone of poison gas; poison hardly harms them.')], look: { skin: '#3f7a4a', skins: ['#3f7a4a', '#346a40', '#4a8a56'] } },
        { id: 'silver', name: 'Silver Dragonborn', description: 'Kind and courageous; their breath is freezing cold.', traits: [T('Frost breath', 'Breathes a cone of frost; cold hardly bites.')], look: { skin: '#b8bcc4', skins: ['#b8bcc4', '#a4a8b0', '#c8ccd4'] } },
        { id: 'white', name: 'White Dragonborn', description: 'Hardy hunters of the far north; their breath is ice.', traits: [T('Frost breath', 'Breathes a cone of frost; cold hardly bites.')], look: { skin: '#e4e8ec', skins: ['#e4e8ec', '#d4d8dc', '#f0f2f4'] } },
      ] },
    { id: 'tiefling', name: 'Tiefling', kind: 'playable', icon: 'imp', size: 'Medium', lifespan: 'A little longer than humans',
      summary: 'Fiend-touched folk with horns, tails and a spark of dark magic.',
      description: 'Tieflings carry a trace of the lower planes in their blood: horns, a tail, unusual skin and eyes that seem to catch the firelight. Many are met with suspicion they have done nothing to earn, so they learn to rely on themselves, their wits and a little inborn magic.',
      traits: [T('Fiendish legacy', 'Born knowing a little magic tied to their legacy.'), T('Dark sight', 'Sees well in dim light and darkness.'), T('Otherworldly resilience', 'Shrugs off one kind of harm linked to their fiendish blood.'), T('Outsider', 'Used to stares and whispers, and to proving people wrong.')],
      look: { skin: '#b0453a', skins: ['#b0453a', '#8a3a5a', '#6a5a8a', '#c47a6a', '#7a6a6a'], hair: '#1e1a22', horns: 'curled', hornColor: '#2a2224', tail: 'thin' },
      subraces: [
        { id: 'infernal', name: 'Infernal Tiefling', description: 'Touched by the devils of the Nine Hells: fire, cunning and sharp bargains.', traits: [T('Hellfire', 'Can wreathe a foe in fire; heat hardly harms them.')], look: { skin: '#b0453a', skins: ['#b0453a', '#9a3a30', '#c4584a'] } },
        { id: 'abyssal', name: 'Abyssal Tiefling', description: 'Touched by the demons of the Abyss: wild, unpredictable and hard to poison.', traits: [T('Abyssal sting', 'Can spit poison and shrug off venom.')], look: { skin: '#6a5a8a', skins: ['#6a5a8a', '#5a4a7a', '#7a6aa0'], horns: 'ram' } },
        { id: 'chthonic', name: 'Chthonic Tiefling', description: 'Touched by the grim powers of the underworld: deathly calm and hard to kill.', traits: [T('Grave touch', 'Can chill a foe with deathly cold; necrotic harm hardly hurts them.')], look: { skin: '#7a7a7a', skins: ['#7a7a7a', '#6a6a70', '#8a8a86'], horns: 'small' } },
      ] },
    { id: 'aasimar', name: 'Aasimar', kind: 'playable', icon: 'angel-wings', size: 'Medium', lifespan: 'Around 160 years',
      summary: 'Mortals touched by the heavens, who can shine with inner light.',
      description: 'Aasimar are born with a spark of the celestial planes. Most look human, but their eyes glow faintly and their skin can seem lit from within. Many feel guided by a heavenly voice or dream, and in a moment of need they can blaze with radiant power or unfold wings of light.',
      traits: [T('Healing hands', 'Can heal wounds with a touch.'), T('Light bearer', 'Can make a soft light shine around them.'), T('Celestial resistance', 'Radiant and necrotic harm barely touch them.'), T('Celestial revelation', 'Can transform for a short while: wings of light, a radiant aura, or a terrifying shroud.'), T('Dark sight', 'Sees well in dim light and darkness.')],
      look: { skin: '#f0d6bf', skins: ['#f6e2cf', '#f0d6bf', '#d8b090', '#a8784f', '#e8d8c8'], hair: '#e8d8a0', height: 1.03, eyes: '#ffe9a8' } },
    { id: 'goliath', name: 'Goliath', kind: 'playable', icon: 'giant', size: 'Medium (powerful)', lifespan: 'Around 100 years',
      summary: 'Towering mountain folk with the blood of giants.',
      description: 'Goliaths are huge, grey-skinned people with the blood of giants in their veins. They love fair contests, climbing and feats of strength, and judge others by what they do rather than who they were born to. Each carries a gift from their giant ancestry.',
      traits: [T('Giant ancestry', 'A gift from their giant forebears, such as stone-hard skin or a frosty strike.'), T('Grow large', 'Can briefly swell to giant size.'), T('Powerful build', 'Carries and lifts like someone much bigger.'), T('Fair play', 'Respects a good contest and despises cheats.')],
      look: { skin: '#9a9690', skins: ['#9a9690', '#8a8a84', '#a8a49c', '#7e7a74'], hair: '#2a2622', height: 1.24, build: 1.25 },
      subraces: [
        { id: 'stone', name: 'Stone Goliath', description: 'Patient and solid as the mountain; their skin can turn aside a blow.', traits: [T('Stone\'s endurance', 'Can shrug off part of a heavy hit.')], look: { skin: '#9a9690' } },
        { id: 'hill', name: 'Hill Goliath', description: 'Broad and earthy; they can knock a foe flat.', traits: [T('Hill\'s tumble', 'Can knock a foe off their feet.')], look: { skin: '#a08a70', skins: ['#a08a70', '#8f7a62'] } },
        { id: 'frost', name: 'Frost Goliath', description: 'Pale as glacier ice; their blows bite with cold.', traits: [T('Frost\'s chill', 'Strikes carry a numbing cold.')], look: { skin: '#b8c8d4', skins: ['#b8c8d4', '#a8bac8'] } },
        { id: 'fire', name: 'Fire Goliath', description: 'Ruddy and ash-flecked; their blows carry a lick of flame.', traits: [T('Fire\'s burn', 'Strikes carry a burst of heat.')], look: { skin: '#a8705a', skins: ['#a8705a', '#946050'] } },
        { id: 'cloud', name: 'Cloud Goliath', description: 'Pale and airy; they can step through the air in a blink.', traits: [T('Cloud\'s jaunt', 'Can vanish and reappear a short way off.')], look: { skin: '#c4c8cc', skins: ['#c4c8cc', '#b4b8c0'] } },
        { id: 'storm', name: 'Storm Goliath', description: 'Dark as thunderheads; they strike back with thunder.', traits: [T('Storm\'s thunder', 'Answers a hit with a crack of thunder.')], look: { skin: '#6a7480', skins: ['#6a7480', '#5a6470'] } },
      ] },
    // creatures you meet more often as NPCs
    { id: 'goblin', name: 'Goblin', kind: 'npc', icon: 'goblin-head', size: 'Small', lifespan: 'Around 60 years',
      summary: 'Small, sly and quick to scatter.',
      description: 'Goblins are small, sharp-toothed and clever in nasty ways. They live in warrens and ruins, raid travellers, steal shiny things and run fast when outmatched.',
      traits: [T('Nimble escape', 'Darts away or hides in a moment.'), T('Dark sight', 'Sees well in the dark.'), T('Scavenger', 'Can make a weapon or trap out of anything.')],
      look: { skin: '#86a24c', skins: ['#86a24c', '#9aa64a', '#7a9440'], hair: '#1e1a18', height: 0.58, build: 0.85, ears: 'long', eyes: '#ffd23a' } },
    { id: 'kobold', name: 'Kobold', kind: 'npc', icon: 'dragon-head', size: 'Small', lifespan: 'Around 120 years',
      summary: 'Small, scaly folk who worship dragons and love traps.',
      description: 'Kobolds are small reptilian people who claim kinship with dragons. Alone they are timid, but in numbers, and in their own trap-filled tunnels, they are cunning and dangerous.',
      traits: [T('Pack tactics', 'Brave and dangerous when friends are near.'), T('Trapsmith', 'Fills their lairs with clever traps.'), T('Sun-shy', 'Bright daylight is uncomfortable.')],
      look: { skin: '#b5562f', skins: ['#b5562f', '#8a3e2a', '#6a5a8a', '#4a7a5a'], hair: '#3a2a1a', height: 0.56, build: 0.85, horns: 'small', hornColor: '#e8dcc0', tail: 'thick' } },
  ];

  // which species a portrait suggests (others get a weighted random species, fixed per character)
  const ICON_SPECIES = { 'dwarf-face': 'dwarf', 'dwarf-king': 'dwarf', 'woman-elf-face': 'elf', 'elf-helmet': 'elf', 'goblin-head': 'goblin', 'orc-head': 'orc' };
  const FOLK_MIX = [['human', 56], ['halfling', 9], ['dwarf', 9], ['half-elf', 8], ['elf', 7], ['gnome', 6], ['orc', 5]];
  const NONE = new Set(['kenku-head', 'triton-head', 'troll', 'ogre', 'giant', 'minotaur', 'imp', 'fairy', 'vampire-dracula', 'werewolf', 'skeleton', 'mummy-head', 'crowned-skull', 'golem-head', 'medusa-head', 'spider-face', 'dragon-head', 'wolf-head', 'bear-head', 'bat-wing']);

  const LIB_KEY = 'ma:species';
  const readLib = () => { try { return JSON.parse(localStorage.getItem(LIB_KEY) || '{}') || {}; } catch (e) { return {}; } };
  const writeLib = (lib) => { try { localStorage.setItem(LIB_KEY, JSON.stringify(lib)); } catch (e) { MA.dom.toast('Could not save the species on this browser (storage full?).', 'error'); } };
  const world = () => (MA.app && MA.app.world) || null;

  const Species = MA.Species = {
    LOOK0, BUILTIN,
    builtin: Object.fromEntries(BUILTIN.map((s) => [s.id, s])),
    // every species: built-in, your own (this browser) and any saved inside the open world
    all() { const out = BUILTIN.slice(); const seen = new Set(out.map((s) => s.id)); const add = (s) => { if (s && s.id && !seen.has(s.id)) { seen.add(s.id); out.push(Object.assign({ custom: true }, s)); } }; const lib = readLib(); Object.values(lib).forEach(add); const w = world(); if (w && w.species) Object.values(w.species).forEach(add); return out; },
    custom() { return this.all().filter((s) => s.custom); },
    get(id) { if (!id) return null; if (this.builtin[id]) return this.builtin[id]; const lib = readLib(); if (lib[id]) return Object.assign({ custom: true }, lib[id]); const w = world(); return (w && w.species && w.species[id]) ? Object.assign({ custom: true }, w.species[id]) : null; },
    sub(sp, subId) { return sp && sp.subraces && subId ? sp.subraces.find((s) => s.id === subId) || null : null; },
    // the full look of a species (+ subrace), with the defaults filled in
    look(spId, subId) { const sp = typeof spId === 'object' ? spId : this.get(spId); const sb = this.sub(sp, subId); const L = Object.assign({}, LOOK0, (sp && sp.look) || {}, (sb && sb.look) || {}); if (L.fromDrawing && sp && sp.art) L.art = sp.art; return L; },
    label(spId, subId) { const sp = typeof spId === 'object' ? spId : this.get(spId); if (!sp) return ''; const sb = this.sub(sp, subId); return sb ? sb.name : sp.name; },
    traitsOf(sp, subId) { const sb = this.sub(sp, subId); return ((sb && sb.traits) || []).concat((sp && sp.traits) || []); },

    // save your own species: on this browser, and inside the open world so it travels with the map file
    save(def) { def = JSON.parse(JSON.stringify(def)); delete def.custom; if (!def.id) def.id = 'sp_' + U.uid('').replace(/[^a-z0-9]/gi, '').slice(-8).toLowerCase(); def.updated = Date.now(); const lib = readLib(); lib[def.id] = def; writeLib(lib); const w = world(); if (w) { w.species = w.species || {}; w.species[def.id] = def; MA.app.changed && MA.app.changed(); } return def; },
    remove(id) { const lib = readLib(); delete lib[id]; writeLib(lib); const w = world(); if (w && w.species && w.species[id]) { delete w.species[id]; MA.app.changed && MA.app.changed(); } },
    // keep a copy of a custom species inside the world when a character there uses it
    keepInWorld(id) { const sp = this.get(id); const w = world(); if (!sp || !sp.custom || !w) return; w.species = w.species || {}; if (!w.species[id]) { const d = Object.assign({}, sp); delete d.custom; w.species[id] = d; } },
    exportJson() { return JSON.stringify({ format: 'dnd-map-builder-species', version: 1, species: this.custom().map((s) => { const d = Object.assign({}, s); delete d.custom; return d; }) }, null, 1); },
    importJson(text) { const j = JSON.parse(text); const list = Array.isArray(j) ? j : j.species || [j]; let n = 0; for (const s of list) { if (!s || !s.name) continue; if (this.builtin[s.id]) s.id = ''; this.save(s); n++; } return n; },

    // ---------- characters ----------
    // species of a character token: what was picked for it, or a fixed guess from its portrait
    forNpc(o) {
      if (!o) return null; if (o.species === 'none') return null;
      if (o.species && this.get(o.species)) return { id: o.species, sub: o.subrace || '' };
      return this.guess(o.type, U.hashStr(String(o.id || o.name || 'x')));
    },
    guess(icon, seed) {
      if (NONE.has(icon)) return null; const r = U.rng(seed >>> 0); const id = ICON_SPECIES[icon] || (() => { let t = r() * 100; for (const [k, w] of FOLK_MIX) { t -= w; if (t <= 0) return k; } return 'human'; })();
      const sp = this.builtin[id]; let sub = ''; if (sp && sp.subraces) { const pool = id === 'elf' ? sp.subraces.filter((s) => s.id !== 'eladrin' || r() < 0.3) : sp.subraces; sub = (id === 'orc' && r() < 0.6 ? sp.subraces[1] : r.pick(pool)).id; }
      return { id, sub };
    },
    labelFor(o) { const s = this.forNpc(o); return s ? this.label(s.id, s.sub) : ''; },
    // a skin tone for this character: varied within the species' range, fixed per character
    lookFor(o) { const s = this.forNpc(o); if (!s) return null; const L = this.look(s.id, s.sub); if (o.skin) L.skin = o.skin; else if (L.skins && L.skins.length) L.skin = L.skins[U.hashStr(String(o.id || o.name || 'x')) % L.skins.length]; return L; },

    // ---------- the hero in 3D Explore ----------
    hero() { const id = localStorage.getItem('ma:explore:species') || 'human'; const sp = this.get(id) ? id : 'human'; return { id: sp, sub: localStorage.getItem('ma:explore:subrace') || '' }; },
    heroLook() { const s = this.hero(); const L = this.look(s.id, s.sub); const sk = localStorage.getItem('ma:explore:skin'); if (sk) L.skin = sk; return L; },
    // the species row of the 3D hero picker
    pickerHtml() {
      const s = this.hero(); const opts = this.optionsHtml(s.id, false);
      return `<div class="x-select-row sp-x-row"><label>Species<select data-sp>${opts}</select></label><label>Subrace / lineage<select data-sb></select></label><label>Skin<span class="sp-x-skins" data-sk></span></label><button type="button" class="x-btn sp-x-build" data-spb>Species builder…</button></div><p class="sp-x-info" data-spi></p>`;
    },
    optionsHtml(cur, withNone, noneLabel) {
      const esc = U.esc; const all = this.all(); const grp = (label, list) => list.length ? `<optgroup label="${esc(label)}">${list.map((s) => `<option value="${esc(s.id)}" ${s.id === cur ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</optgroup>` : '';
      return (withNone ? `<option value="none" ${cur === 'none' ? 'selected' : ''}>${esc(noneLabel || 'None / not a person')}</option>` : '') + grp('Playable species', all.filter((s) => !s.custom && s.kind !== 'npc')) + grp('Creatures & NPC species', all.filter((s) => !s.custom && s.kind === 'npc')) + grp('Your species', all.filter((s) => s.custom));
    },
    wirePicker(wrap, onChange) {
      const spSel = wrap.querySelector('[data-sp]'); if (!spSel) return; const sbSel = wrap.querySelector('[data-sb]'), info = wrap.querySelector('[data-spi]'), skins = wrap.querySelector('[data-sk]');
      const st = this.hero(); st.skin = localStorage.getItem('ma:explore:skin') || ''; wrap._sp = st;
      const fill = () => {
        const sp = this.get(st.id); const subs = (sp && sp.subraces) || []; if (subs.length && !subs.find((x) => x.id === st.sub)) st.sub = subs[0].id; if (!subs.length) st.sub = '';
        sbSel.innerHTML = subs.length ? subs.map((x) => `<option value="${U.esc(x.id)}" ${x.id === st.sub ? 'selected' : ''}>${U.esc(x.name)}</option>`).join('') : '<option value="">—</option>'; sbSel.disabled = !subs.length;
        const L = this.look(st.id, st.sub); const tones = Array.from(new Set([L.skin].concat(L.skins || []))).slice(0, 6); if (st.skin && !tones.includes(st.skin)) st.skin = '';
        skins.innerHTML = tones.map((c) => `<button type="button" class="sp-sw ${(st.skin || L.skin) === c ? 'on' : ''}" data-c="${c}" style="background:${c}" title="Skin tone"></button>`).join('');
        skins.querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', () => { st.skin = b.dataset.c === L.skin ? '' : b.dataset.c; fill(); }));
        const sb = this.sub(sp, st.sub); info.textContent = sp ? (sb ? sb.name + ': ' + sb.description : (sp.summary || sp.description || '')) : '';
        onChange && onChange(st);
      };
      spSel.addEventListener('change', () => { st.id = spSel.value; st.sub = ''; st.skin = ''; fill(); });
      sbSel.addEventListener('change', () => { st.sub = sbSel.value; st.skin = ''; fill(); });
      const b = wrap.querySelector('[data-spb]'); if (b) b.addEventListener('click', () => { if (!MA.SpeciesBuilder) return; MA.SpeciesBuilder.open(null, { inExplore: true }).then((def) => { if (!def) return; st.id = def.id; st.sub = ''; spSel.innerHTML = this.optionsHtml(st.id, false); fill(); }); });
      fill();
    },
    // store the picker's choice; true when it changed
    readPicker(wrap) {
      const st = wrap && wrap._sp; if (!st) return false; const before = JSON.stringify([localStorage.getItem('ma:explore:species'), localStorage.getItem('ma:explore:subrace'), localStorage.getItem('ma:explore:skin')]);
      localStorage.setItem('ma:explore:species', st.id); localStorage.setItem('ma:explore:subrace', st.sub || ''); if (st.skin) localStorage.setItem('ma:explore:skin', st.skin); else localStorage.removeItem('ma:explore:skin');
      return before !== JSON.stringify([st.id, st.sub || '', st.skin || null]);
    },

    // ---------- NPC panel section ----------
    npcSection(ed, o) {
      const app = MA.app; const cur = this.forNpc(o); const sp = cur && this.get(cur.id); const box = h('div', { class: 'form sp-npc' });
      box.appendChild(h('div', { class: 'form-h' }, 'Species'));
      const sel = h('select', { 'data-k': 'species', html: this.optionsHtml(o.species === 'none' ? 'none' : cur ? cur.id : 'none', true, 'None / creature') });
      const set = (k, v) => { ed.checkpoint(); o[k] = v; if (k === 'species') { const s2 = this.get(v); o.subrace = s2 && s2.subraces ? s2.subraces[0].id : ''; delete o.skin; this.keepInWorld(v); } app.changed(); MA.ui.refreshPanel(); };
      sel.addEventListener('change', () => set('species', sel.value));
      box.appendChild(h('label', { class: 'fld' }, h('span', {}, 'Species' + (o.species ? '' : ' (guessed from the portrait)')), sel));
      if (sp && sp.subraces && sp.subraces.length) { const ss = h('select', { 'data-k': 'subrace' }, sp.subraces.map((x) => h('option', { value: x.id, selected: x.id === cur.sub }, x.name))); ss.addEventListener('change', () => { if (!o.species) o.species = cur.id; set('subrace', ss.value); }); box.appendChild(h('label', { class: 'fld' }, h('span', {}, 'Subrace / lineage'), ss)); }
      if (sp) {
        const L = this.lookFor(o); const tones = Array.from(new Set([this.look(cur.id, cur.sub).skin].concat(L.skins || []))).slice(0, 7);
        box.appendChild(h('div', { class: 'fld' }, h('span', {}, 'Skin (3D)'), h('div', { class: 'sp-sws' }, tones.map((c) => h('button', { type: 'button', class: 'sp-sw' + (L.skin === c ? ' on' : ''), style: { background: c }, title: 'Skin tone in 3D', onclick: () => { if (!o.species) o.species = cur.id; if (!o.subrace && cur.sub) o.subrace = cur.sub; set('skin', c); } })))));
        const sb = this.sub(sp, cur.sub); const art = sp.art ? h('img', { class: 'sp-npc-art', src: sp.art, alt: '' }) : null;
        box.appendChild(h('div', { class: 'sp-npc-info' }, art, h('p', {}, h('b', {}, this.label(sp, cur.sub)), ' · ', (sb && sb.description) || sp.summary || sp.description || ''), h('ul', {}, this.traitsOf(sp, cur.sub).slice(0, 6).map((t) => h('li', {}, h('b', {}, t.name), t.text ? ': ' + t.text : '')))));
      }
      box.appendChild(MA.ui.buttons([{ label: 'Species…', icon: 'open-book', action: () => this.libraryDialog() }, sp && sp.custom ? { label: 'Edit species', icon: 'quill', action: () => MA.SpeciesBuilder && MA.SpeciesBuilder.open(sp).then(() => MA.ui.refreshPanel()) } : { label: 'Make a species', icon: 'quill', action: () => MA.SpeciesBuilder && MA.SpeciesBuilder.open(null).then((d) => { if (d) set('species', d.id); }) }]));
      return box;
    },

    // ---------- the species book ----------
    libraryDialog() {
      injectCss(); const body = h('div', { class: 'sp-lib' }); let cur = (this.all()[0] || {}).id;
      const list = h('div', { class: 'sp-lib-list' }), page = h('div', { class: 'sp-lib-page' }); body.append(list, page);
      const draw = () => {
        list.innerHTML = ''; const all = this.all();
        const section = (title, items) => { if (!items.length) return; list.appendChild(h('div', { class: 'sp-lib-h' }, title)); for (const s of items) list.appendChild(h('button', { type: 'button', class: 'sp-lib-item' + (s.id === cur ? ' on' : ''), onclick: () => { cur = s.id; draw(); }, html: (s.art ? `<img src="${s.art}" alt="">` : MA.icon.svg(s.icon || 'meeple')) + `<span>${U.esc(s.name)}</span>` })); };
        section('Playable species', all.filter((s) => !s.custom && s.kind !== 'npc')); section('Creatures & NPCs', all.filter((s) => !s.custom && s.kind === 'npc')); section('Your species', all.filter((s) => s.custom));
        list.appendChild(h('button', { type: 'button', class: 'btn primary sp-lib-new', onclick: () => MA.SpeciesBuilder.open(null).then((d) => { if (d) { cur = d.id; draw(); } }), html: MA.icon.svg('quill') + ' Create a species' }));
        const sp = this.get(cur); page.innerHTML = ''; if (!sp) return;
        const L = this.look(sp); const sw = (L.skins || [L.skin]).map((c) => `<i style="background:${c}"></i>`).join('');
        page.appendChild(h('div', { class: 'sp-lib-top' }, sp.art ? h('img', { class: 'sp-lib-art', src: sp.art, alt: '' }) : h('span', { class: 'sp-lib-ico', html: MA.icon.svg(sp.icon || 'meeple') }), h('div', {}, h('h2', {}, sp.name), h('p', { class: 'sp-lib-sum' }, sp.summary || ''), h('p', { class: 'sp-lib-meta', html: [sp.kind === 'npc' ? 'NPC / creature' : 'Playable', sp.size, sp.lifespan].filter(Boolean).map(U.esc).join(' · ') + ` <span class="sp-tones">${sw}</span>` }))));
        if (sp.description) page.appendChild(h('p', {}, sp.description));
        if (sp.traits && sp.traits.length) { page.appendChild(h('div', { class: 'form-h' }, 'Traits')); page.appendChild(h('ul', { class: 'sp-traits' }, sp.traits.map((t) => h('li', {}, h('b', {}, t.name), t.text ? ': ' + t.text : '')))); }
        if (sp.subraces && sp.subraces.length) { page.appendChild(h('div', { class: 'form-h' }, 'Subraces & lineages')); for (const sb of sp.subraces) { const l2 = this.look(sp, sb.id); page.appendChild(h('div', { class: 'sp-sub' }, h('div', { class: 'sp-sub-h', html: `<i style="background:${l2.skin}"></i><b>${U.esc(sb.name)}</b>` }), h('p', {}, sb.description || ''), sb.traits && sb.traits.length ? h('ul', { class: 'sp-traits' }, sb.traits.map((t) => h('li', {}, h('b', {}, t.name), t.text ? ': ' + t.text : ''))) : null)); } }
        if (sp.notes) { page.appendChild(h('div', { class: 'form-h' }, 'Notes')); page.appendChild(h('p', { style: { whiteSpace: 'pre-wrap' } }, sp.notes)); }
        page.appendChild(MA.ui.buttons([sp.custom ? { label: 'Edit', icon: 'quill', primary: true, action: () => MA.SpeciesBuilder.open(sp).then(() => draw()) } : null, { label: sp.custom ? 'Duplicate' : 'Make my own version', icon: 'scroll-quill', action: () => MA.SpeciesBuilder.open(Object.assign(JSON.parse(JSON.stringify(sp)), { id: '', name: sp.custom ? sp.name + ' (copy)' : 'My ' + sp.name, custom: true, basedOn: sp.id })).then((d) => { if (d) { cur = d.id; draw(); } }) }, sp.custom ? { label: 'Delete', danger: true, icon: 'trash-can', action: async () => { if (!(await MA.dom.confirm('Delete species', `Delete "${sp.name}"? Characters using it will fall back to a guessed species.`))) return; this.remove(sp.id); cur = 'human'; draw(); } } : null]));
      };
      draw();
      const exp = () => { const blob = new Blob([this.exportJson()], { type: 'application/json' }); const a = h('a', { href: URL.createObjectURL(blob), download: 'my-species.dndspecies.json' }); document.body.appendChild(a); a.click(); a.remove(); };
      const imp = () => { const f = h('input', { type: 'file', accept: '.json,.dndspecies,application/json' }); f.onchange = async () => { try { const n = this.importJson(await f.files[0].text()); MA.dom.toast(`Imported ${n} species.`); draw(); } catch (e) { MA.dom.toast('That file is not a species file.', 'error'); } }; f.click(); };
      return MA.dom.modal({ title: 'Species', body, wide: true, buttons: [{ label: 'Close', value: true, primary: true }], onOpen: (box) => { box.classList.add('sp-modal'); const bar = box.querySelector('.modal-buttons'); if (bar) { bar.prepend(h('button', { class: 'btn', title: 'Load species from a file', onclick: imp }, 'Import…'), h('button', { class: 'btn', title: 'Save your own species to a file to share or back up', onclick: exp }, 'Export mine…')); } } });
    },
  };

  // ---------- styles (own block so the shared stylesheets stay untouched) ----------
  let cssDone = false;
  function injectCss() {
    if (cssDone) return; cssDone = true;
    document.head.appendChild(h('style', { id: 'sp-style' }, `
.modal.sp-modal{width:min(980px,96vw)}
.sp-lib{display:grid;grid-template-columns:210px 1fr;gap:14px;min-height:430px}
.sp-lib-list{display:flex;flex-direction:column;gap:2px;border-right:1px dotted #a88a50;padding-right:10px;max-height:62vh;overflow:auto}
.sp-lib-h{font-family:var(--title);font-size:11px;letter-spacing:.07em;text-transform:uppercase;color:#6b4e33;margin:8px 0 2px}
.sp-lib-item{display:flex;align-items:center;gap:8px;padding:4px 6px;border:1px solid transparent;border-radius:4px;background:none;cursor:pointer;text-align:left;font-family:var(--serif);font-size:14px;color:var(--ink)}
.sp-lib-item svg,.sp-lib-item img{width:22px;height:22px;flex:none;object-fit:contain}
.sp-lib-item:hover{background:rgba(255,250,235,.7)}.sp-lib-item.on{background:#8a6a24;color:#fff8e6;border-color:#5a3b22}.sp-lib-item.on svg{fill:#fff8e6}
.sp-lib-new{margin-top:10px;flex:none}
.sp-lib-page{max-height:62vh;overflow:auto;padding-right:6px;font-size:14px;line-height:1.4}
.sp-lib-top{display:flex;gap:12px;align-items:center}.sp-lib-top h2{margin:0;font-family:var(--title)}
.sp-lib-ico svg{width:64px;height:64px}.sp-lib-art{width:72px;height:96px;object-fit:contain;background:#fffaf0;border:1px solid #c9b07a;border-radius:4px}
.sp-lib-sum{margin:2px 0;font-style:italic}.sp-lib-meta{margin:0;font-size:12.5px;color:#6b5338}
.sp-tones i,.sp-sub-h i{display:inline-block;width:12px;height:12px;border-radius:50%;border:1px solid rgba(0,0,0,.35);margin-left:2px;vertical-align:-1px}
.sp-traits{margin:4px 0 8px 18px;padding:0}.sp-traits li{margin:2px 0}
.sp-sub{border:1px solid #d2bb88;border-radius:5px;padding:6px 9px;margin:6px 0;background:rgba(255,250,235,.55)}.sp-sub p{margin:3px 0}.sp-sub-h{display:flex;align-items:center;gap:6px}
.sp-sws{display:flex;gap:4px;flex-wrap:wrap}.sp-sw{width:22px;height:22px;border-radius:50%;border:2px solid rgba(0,0,0,.25);cursor:pointer;padding:0}.sp-sw.on{border-color:#d4a017;box-shadow:0 0 0 2px #5a3b22}
.sp-npc-info{font-size:12.5px;line-height:1.35;color:#4b3828}.sp-npc-info p{margin:4px 0}.sp-npc-info ul{margin:2px 0 4px 16px;padding:0}.sp-npc-art{float:right;width:46px;height:60px;object-fit:contain;margin:0 0 4px 6px;background:#fffaf0;border:1px solid #c9b07a;border-radius:3px}
.sp-x-row{align-items:flex-end}.sp-x-row .sp-x-skins{display:flex;gap:4px;padding:4px 0}.sp-x-row .sp-sw{width:20px;height:20px}
.sp-x-info{margin:2px 0 6px;font-size:13px;opacity:.85;min-height:1.3em}
.sp-x-build{white-space:nowrap}
.sp-tb svg{fill:currentColor}
`));
  }
  Species.injectCss = injectCss;

  // ---------- hooks ----------
  // new NPC tokens get a species (portrait-based, or a weighted random one)
  if (MA.NPCS && MA.NPCS.make) {
    const make0 = MA.NPCS.make;
    MA.NPCS.make = function (icon, x, y, r) { const o = make0.apply(this, arguments); try { const g = Species.guess(o.type, (r ? r() * 4294967296 : Math.random() * 4294967296) >>> 0); if (g) { o.species = g.id; o.subrace = g.sub; } else if (MA.NPCS.isMonster(o.type)) o.species = 'none'; } catch (e) { /* ignore */ } return o; };
  }
  // the species section in the properties panel of a character
  if (MA.ui && MA.ui.propsPanel) {
    const base = MA.ui.propsPanel;
    MA.ui.propsPanel = (ed) => {
      const wrap = base(ed);
      try { if (ed && ed.kind !== 'world' && ed.sel && ed.sel.type === 'obj' && ed.getSel) { const o = ed.getSel(); if (o && o.kind === 'npc') { injectCss(); const sec = Species.npcSection(ed, o); const forms = wrap.querySelectorAll(':scope > .form'); const first = forms[0]; if (first && first.nextSibling) wrap.insertBefore(sec, first.nextSibling); else wrap.appendChild(sec); } } } catch (e) { console.error(e); }
      return wrap;
    };
  }
  // a "Species" button in the top bar, next to Explore 3D
  const addButton = () => {
    if (document.getElementById('btn-species')) return; const ref = document.getElementById('btn-explore'); if (!ref) return; injectCss();
    const b = h('button', { id: 'btn-species', class: 'tb sp-tb', title: 'Species: the peoples of your world, and a builder for your own', html: MA.icon.svg('woman-elf-face') + '<span>Species</span>' });
    b.addEventListener('click', () => Species.libraryDialog()); ref.after(b);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addButton); else addButton();
})(window.MA);
