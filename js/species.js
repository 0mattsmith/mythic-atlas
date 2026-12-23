/* D&D Map Builder - species (peoples) and their subraces, your own species, and the hooks that give
   every character a species: NPC tokens, the NPC panel and the 3D hero / residents.
   The descriptions are our own generic fantasy write-ups, not rules text from any game. */
'use strict';
(function (MA) {
  const U = MA.util, { h } = MA.dom;

  // look (snout 'none' | 'beak' | 'muzzle' | 'trunk', wings 'none' | 'feather' | 'insect', shell, ears also 'cat' | 'rabbit' | 'fin' | 'big'): skin (hex), skins (random variety for NPCs), hair, height and build (x the base model), ears
  // 'round' | 'pointed' | 'long', horns 'none' | 'small' | 'curled' | 'ram', tusks, beard, tail 'none' | 'thin' | 'thick', eyes (glow colour or ''), headwear (show helmets / hats)
  const LOOK0 = { skin: '#e0ac85', hair: '#4a3020', height: 1, build: 1, ears: 'round', horns: 'none', hornColor: '#3b2f27', tusks: false, beard: false, tail: 'none', eyes: '', headwear: true, model: 'Knight', snout: 'none', snoutColor: '#d8a23a', wings: 'none', wingColor: '#8a6a4a', shell: false, shellColor: '#6a5032', hairStyle: 'none' };
  const T = (name, text) => ({ name, text });

  const BUILTIN = [
    { id: 'human', name: 'Human', kind: 'playable', icon: 'meeple', size: 'Medium', lifespan: 'Around 80 years',
      summary: 'Adaptable, culturally diverse and found in every land.',
      description: 'Humans are the most widespread of the peoples. Their lives are short next to elves and dwarves, so they build, roam, trade and quarrel with restless energy. No two human kingdoms look, dress or worship alike, and you will find them in every city, farm, ship and frontier.',
      traits: [T('Adaptable', 'Picks up new trades, tongues and customs faster than anyone.'), T('Driven', 'A short life pushes them to leave a mark: great deeds, great cities, great mistakes.'), T('Many cultures', 'Every region has its own customs, clothing, faith and look.'), T('Everywhere', 'Welcome, or at least unsurprising, in almost any settlement.')],
      look: { skin: '#e0ac85', skins: ['#f3cfb3', '#e8b896', '#d29a72', '#b07650', '#8a5636', '#5e3a24'], hair: '#4a3020' },
      // heritages: humans from every corner of the world. Only in worlds made since (or when someone is rerolled)
      subLabel: 'Heritage',
      subraces: [
        { id: 'westmarch', name: 'Westmarch', later: 4, description: 'Folk of the green, rainy kingdoms of the west: farmers, knights and townsfolk, fair to ruddy of skin.', traits: [], look: { skin: '#f3cfb3', skins: ['#f3cfb3', '#e8b896', '#eab89a', '#d8a888'], hair: '#6a4a2a', hairs: ['#6a4a2a', '#3a2416', '#a8743a', '#c8a050', '#8a3a1e'], hairStyles: ['short', 'long', 'tail', 'shaved', 'curly'] } },
        { id: 'northreach', name: 'Northreach', later: 4, description: 'Seafarers and hunters of the cold north, tall and pale, often fair or red of hair, who tell long sagas by the fire.', traits: [], look: { skin: '#f6dcc8', skins: ['#f6dcc8', '#f3cfb3', '#eec2a4', '#f0d0b8'], hair: '#d8b45a', hairs: ['#d8b45a', '#e8d08a', '#b8742e', '#8a5a2e', '#f0e0b0'], hairStyles: ['long', 'braids', 'tail', 'short'] } },
        { id: 'ombari', name: 'Ombari', later: 4, description: 'People of the great savannah kingdoms and river cities of the south, with deep brown skin, famed for their griots, smiths and gold.', traits: [], look: { skin: '#5e3a24', skins: ['#5e3a24', '#4a2c1a', '#6e4429', '#3a2216', '#7a4a2e'], hair: '#1a1410', hairs: ['#1a1410', '#2a1e16'], hairStyles: ['shaved', 'curly', 'braids', 'short', 'topknot'] } },
        { id: 'jade', name: 'Jade Coast', later: 4, description: 'People of the eastern empires and island courts, known for scholarship, silk, tea and ancient martial schools.', traits: [], look: { skin: '#f0d2b0', skins: ['#f0d2b0', '#e8c49e', '#dcb48c', '#f4dcc0'], hair: '#1a1410', hairs: ['#1a1410', '#2a221c'], hairStyles: ['short', 'topknot', 'long', 'tail', 'shaved'] } },
        { id: 'varanesh', name: 'Varanesh', later: 4, description: 'People of the hot river plains and spice kingdoms, home of great temples, epic poems and bustling bazaars.', traits: [], look: { skin: '#a8714a', skins: ['#a8714a', '#8a5a38', '#b8825a', '#704428', '#c08a60'], hair: '#1a1410', hairs: ['#1a1410', '#2a1e16'], hairStyles: ['long', 'braids', 'short', 'tail'] } },
        { id: 'dunewind', name: 'Dunewind', later: 4, description: 'Desert traders, caravan-masters and star-readers of the dry lands and oasis cities.', traits: [], look: { skin: '#c8946a', skins: ['#c8946a', '#b88458', '#d8a47a', '#a87448'], hair: '#2a1a10', hairs: ['#2a1a10', '#1a1410', '#4a2e1a'], hairStyles: ['curly', 'short', 'long', 'shaved'] } },
        { id: 'sunsea', name: 'Sunsea', later: 4, description: 'Olive-skinned folk of the warm inland sea: city-states, vineyards, philosophers and merchant fleets.', traits: [], look: { skin: '#e0ac85', skins: ['#e0ac85', '#d29a72', '#e8b896', '#c88a62'], hair: '#3a2416', hairs: ['#3a2416', '#1a1410', '#5a3a22'], hairStyles: ['curly', 'short', 'long', 'tail'] } },
        { id: 'steppe', name: 'Steppe', later: 4, description: 'Horse-riding clans of the endless grasslands, archers and herders who live under the open sky.', traits: [], look: { skin: '#d8a878', skins: ['#d8a878', '#c8986a', '#e0b488', '#b8885a'], hair: '#1a1410', hairs: ['#1a1410', '#2a221c'], hairStyles: ['braids', 'topknot', 'shaved', 'tail'] } },
        { id: 'sunstone', name: 'Sunstone', later: 4, description: 'People of the high mountain cities and jungle pyramids, builders of terraced fields and stone roads.', traits: [], look: { skin: '#a8704a', skins: ['#a8704a', '#946040', '#b8805a', '#86563a'], hair: '#1a1410', hairs: ['#1a1410', '#2a1e16'], hairStyles: ['long', 'braids', 'short', 'tail'] } },
        { id: 'islands', name: 'Wave Islands', later: 4, description: 'Navigators of the far-flung islands, who sail by the stars across the open ocean.', traits: [], look: { skin: '#9a6440', skins: ['#9a6440', '#8a5636', '#a87450', '#7a4a30'], hair: '#1a1410', hairs: ['#1a1410', '#2a1e16', '#4a3020'], hairStyles: ['curly', 'long', 'topknot', 'short'] } },
      ] },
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
        { id: 'sea', name: 'Sea Elf', later: 3, description: 'Elves who long ago chose the oceans as their home, swimming among reefs and kelp forests as easily as their cousins walk in woods.', traits: [T('Child of the sea', 'Breathes water and swims swiftly.'), T('Friend of the sea', 'Can speak simple ideas to sea creatures.')], look: { skin: '#8ab4c4', skins: ['#8ab4c4', '#7aa8b0', '#9ac0b8', '#a8c4d4'], hair: '#2a6a7a', ears: 'fin' } },
        { id: 'shadar-kai', name: 'Shadar-kai', later: 3, description: 'Elves bound to the grey Shadowfell, pale and solemn, who can step through shadows and shrug off the touch of death.', traits: [T('Blessing of the Raven Queen', 'Can blink a short distance and become hard to hurt for a moment.'), T('Necrotic resistance', 'Deathly magic barely harms them.')], look: { skin: '#c8c8d0', skins: ['#c8c8d0', '#b0b0bc', '#d8d8e0'], hair: '#1a1a22' } },
        { id: 'astral', name: 'Astral Elf', later: 3, description: 'Elves who left the world long ago for the silvery Astral Sea, where time barely passes. Starlight seems to shine in their eyes.', traits: [T('Starlight step', 'Can blink a short distance in a flash.'), T('Astral fire', 'Knows a spark of radiant or illusory magic.')], look: { skin: '#e8e0f0', skins: ['#e8e0f0', '#d8d8ec', '#f0e8e0'], hair: '#f0f0ff', eyes: '#e0e8ff' } },
        { id: 'pallid', name: 'Pallid Elf', later: 3, description: 'Pale-skinned elves of deep caverns and moonlit places, who often have the gift of seeing secrets and sensing the truth.', traits: [T('Incisive sense', 'Good at searching and seeing through lies.'), T('Blessing of the moon', 'Knows a little magic of light and sleep.')], look: { skin: '#eeeaf0', skins: ['#eeeaf0', '#e4e0ec', '#f4f0f4'], hair: '#f4f4f8' } },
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
        { id: 'ghostwise', name: 'Ghostwise Halfling', later: 3, description: 'Reclusive halflings of the deep woods who speak mind to mind with their kin and keep away from outsiders.', traits: [T('Silent speech', 'Can speak mind to mind with someone nearby.')], look: { skin: '#d8a880' } },
        { id: 'lotusden', name: 'Lotusden Halfling', later: 3, description: 'Halflings who live deep in ancient forests, bound to the land, with a little nature magic and the knack of tracking anything.', traits: [T('Child of the wood', 'Knows a little nature magic.'), T('Timberwalk', 'Hard to track, and moves easily through undergrowth.')], look: { skin: '#c49a74', hair: '#4a3a1e' } },
      ] },
    { id: 'gnome', name: 'Gnome', kind: 'playable', icon: 'wizard-face', size: 'Small', lifespan: 'Around 400 years',
      summary: 'Inventive, curious and magically inclined.',
      description: 'Gnomes are small, quick-witted and endlessly curious. They throw themselves into invention, illusion, jokes and study with the same delight, and a gnome workshop is usually a happy, smoky, slightly dangerous place.',
      traits: [T('Gnome cunning', 'A sharp mind that resists magic aimed at it.'), T('Dark sight', 'Sees well in dim light and darkness.'), T('Tinkerer', 'Loves to build, fix and take things apart.'), T('Curious', 'Asks questions until someone answers.')],
      look: { skin: '#efc29c', skins: ['#f3cfae', '#efc29c', '#d9a57c', '#b4835e'], hair: '#f1efe8', height: 0.56, build: 0.9, ears: 'pointed' },
      subraces: [
        { id: 'forest', name: 'Forest Gnome', description: 'Shy gnomes of the woods, friends with small animals and masters of simple illusions.', traits: [T('Natural illusionist', 'Can make small illusions of sound and light.'), T('Speaks with small beasts', 'Squirrels, birds and foxes understand them.')], look: { hair: '#c85a2a', skin: '#e2b088' } },
        { id: 'rock', name: 'Rock Gnome', description: 'Tinkerers and engineers who fill their homes with clockwork toys and gadgets.', traits: [T('Artificer\'s lore', 'Knows a great deal about magic items, alchemy and machines.'), T('Clockwork tinker', 'Can build small clockwork devices.')], look: { hair: '#f1efe8' } },
        { id: 'deep', name: 'Deep Gnome (Svirfneblin)', later: 3, description: 'Grey-skinned gnomes of the deep places beneath the world, quiet, wary and almost impossible to spot against the stone.', traits: [T('Stone camouflage', 'Nearly invisible among rocks.'), T('Deep sight', 'Sees far into total darkness.'), T('Gift of the deep', 'Can hide from magical sight and disguise themselves.')], look: { skin: '#8a8a90', skins: ['#8a8a90', '#7a7a80', '#9a9a9a'], hair: '#3a3a3a', ears: 'pointed' } },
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
        { id: 'amethyst', name: 'Amethyst Dragonborn', later: 3, description: 'Gem-blooded, calm and thoughtful; their breath is a burst of pure force.', traits: [T('Force breath', 'Breathes a blast of force; a touch of psychic power.')], look: { skin: '#8a5aa8', skins: ['#8a5aa8', '#7a4a98', '#9a6ab8'] } },
        { id: 'crystal', name: 'Crystal Dragonborn', later: 3, description: 'Gem-blooded and bright; their breath is a flash of radiant light.', traits: [T('Radiant breath', 'Breathes a blast of radiant light.')], look: { skin: '#d8e8f0', skins: ['#d8e8f0', '#c8dce8', '#e8f0f4'] } },
        { id: 'emerald', name: 'Emerald Dragonborn', later: 3, description: 'Gem-blooded and secretive; their breath is a scream of psychic power.', traits: [T('Psychic breath', 'Breathes a wave of psychic force.')], look: { skin: '#2a9a6a', skins: ['#2a9a6a', '#248a5a', '#34aa7a'] } },
        { id: 'sapphire', name: 'Sapphire Dragonborn', later: 3, description: 'Gem-blooded and watchful; their breath is a boom of thunder.', traits: [T('Thunder breath', 'Breathes a blast of thunder.')], look: { skin: '#2a5ab8', skins: ['#2a5ab8', '#244aa0', '#346ac8'] } },
        { id: 'topaz', name: 'Topaz Dragonborn', later: 3, description: 'Gem-blooded and solitary; their breath withers with deathly power.', traits: [T('Necrotic breath', 'Breathes a withering blast of necrotic power.')], look: { skin: '#d8a02a', skins: ['#d8a02a', '#c89024', '#e8b03a'] } },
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
      look: { skin: '#f0d6bf', skins: ['#f6e2cf', '#f0d6bf', '#d8b090', '#a8784f', '#e8d8c8'], hair: '#e8d8a0', height: 1.03, eyes: '#ffe9a8'  },
      subraces: [
        { id: 'protector', name: 'Protector Aasimar', later: 3, description: 'Guided by a calm, steady voice; in their hour of need they rise on wings of light.', traits: [T('Radiant soul', 'Can sprout glowing wings and fly for a short time.')], look: { eyes: '#ffe9a8' } },
        { id: 'scourge', name: 'Scourge Aasimar', later: 3, description: 'Burning with a fierce inner light that sears their foes, and sometimes themselves.', traits: [T('Radiant consumption', 'Can blaze with searing light that burns those nearby.')], look: { eyes: '#fff4d0', skin: '#f4e0c8' } },
        { id: 'fallen', name: 'Fallen Aasimar', later: 3, description: 'Their celestial spark has turned dark; they can wrap themselves in a terrifying shroud of shadow.', traits: [T('Necrotic shroud', 'Can sprout ghostly wings and fill foes with dread.')], look: { eyes: '#c8b0ff', skin: '#c8c0c8', skins: ['#c8c0c8', '#b0a8b4', '#a89490'] } },
      ] },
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
    // ---- species from the other books (2026-12-23). later: 3 = only turns up by itself in worlds made since
    { id: 'aarakocra', name: 'Aarakocra', kind: 'playable', icon: 'eagle-head', size: 'Medium', lifespan: 'Around 30 years', later: 3,
      summary: 'Feathered sky-folk who soar on great wings.',
      description: 'Aarakocra are bird-like people with hooked beaks, taloned feet and broad feathered wings. Most live in high eyries on cliffs and mountain peaks, and many find walls, roofs and crowded streets stifling. They prize freedom, open sky and the long view.',
      traits: [T('Flight', 'Flies on their own wings, as long as their armour is light.'), T('Talons', 'Their clawed feet make fine weapons.'), T('Wind-caller', 'Can stir up a small gust or whirl of wind.'), T('Restless', 'Uneasy underground or under a low roof.')],
      look: { skin: '#a8743a', skins: ['#a8743a', '#6a4a2e', '#c4a46a', '#3a5a8a', '#b84a2e'], hair: '#5a3a22', height: 1.02, build: 0.86, snout: 'beak', snoutColor: '#e0b040', wings: 'feather', wingColor: '#8a5a32', headwear: false } },
    { id: 'bugbear', name: 'Bugbear', kind: 'playable', icon: 'bear-head', size: 'Medium (long-limbed)', lifespan: 'Around 80 years', later: 3,
      summary: 'Big, hairy goblin-kin who strike from the shadows.',
      description: 'Bugbears are tall, furry cousins of goblins, with long arms, flat noses and a surprising gift for creeping about. Many grew up in the fey-haunted places of the world and carry a little of that strangeness with them. In towns they are often guards, hunters or bouncers who move far more quietly than anyone expects.',
      traits: [T('Long reach', 'Long arms let them strike from further away.'), T('Sneaky', 'Very quiet for someone so big.'), T('Surprise attack', 'Hits hardest against someone who has not seen them yet.'), T('Powerful build', 'Carries and lifts like someone much bigger.')],
      look: { skin: '#a0703a', skins: ['#a0703a', '#8a5a2e', '#b4844a', '#7a5a3a'], hair: '#5a3a1e', height: 1.12, build: 1.12, ears: 'cat', snout: 'muzzle', beard: true, headwear: false } },
    { id: 'centaur', name: 'Centaur', kind: 'playable', icon: 'centaur', size: 'Medium (horse body)', lifespan: 'Around 100 years', later: 3,
      summary: 'Swift folk with a rider\'s body and a horse\'s strength.',
      description: 'Centaurs have the upper body of a person and the body and legs of a horse. They roam the plains and wild woods in herds, read the land and sky with ease, and love to run. They make fierce chargers and patient guides.',
      traits: [T('Charge', 'A running charge that can trample a foe.'), T('Hooves', 'Their hooves make strong weapons.'), T('Equine build', 'Carries like a horse, though ladders and tight stairs are a trial.'), T('Child of the wild', 'Knows the ways of beasts and the open land.')],
      look: { skin: '#c99a6e', skins: ['#e0b48c', '#c99a6e', '#9a6a44', '#6a4a30'], hair: '#5a3a22', height: 1.14, build: 1.12, tail: 'thin' } },
    { id: 'changeling', name: 'Changeling', kind: 'playable', icon: 'cowled', size: 'Medium', lifespan: 'Around 80 years', later: 3,
      summary: 'Shapechangers who can take on any face they please.',
      description: 'Changelings can reshape their faces, voices and bodies at will. In their true form they are pale and slight, with colourless eyes and silvery hair. Some keep a handful of personas like old friends; others hide what they are for a lifetime. Few people ever know if they have met one.',
      traits: [T('Shapechanger', 'Can change their face, voice, hair and height at will.'), T('Many faces', 'Often keeps several personas, each with its own life.'), T('Keen reader of people', 'Good at reading and fooling others.'), T('Hidden', 'Hard to pick out of a crowd, in any form.')],
      look: { skin: '#e8e6ea', skins: ['#e8e6ea', '#dcdce4', '#eeeae4'], hair: '#e8ecf0', eyes: '#f4f6ff' } },
    { id: 'fairy', name: 'Fairy', kind: 'playable', icon: 'fairy', size: 'Small', lifespan: 'Unknown; some never seem to age', later: 3,
      summary: 'Tiny, winged folk of the fey wilds, full of mischief and magic.',
      description: 'Fairies are small, winged people from the realm of the fey, where emotion and magic run wild. They look like tiny elves, flower-sprites or stranger things, with wings like a butterfly, moth or dragonfly. They love games, bargains and beautiful things, and keep their word to the letter.',
      traits: [T('Flight', 'Flits about on delicate wings.'), T('Fey magic', 'Knows a little magic: a cantrip, a sparkle of light, the odd enlargement.'), T('Fey', 'Not quite a mortal creature, and some magic treats them so.'), T('Bargainer', 'Keeps their word exactly, and expects the same.')],
      look: { skin: '#f0d6c8', skins: ['#f0d6c8', '#cfe6c4', '#d8e4f0', '#f6d9a8', '#e8c8e8'], hair: '#9a6ad4', height: 0.5, build: 0.82, ears: 'pointed', wings: 'insect', wingColor: '#c8e8ff', headwear: false } },
    { id: 'firbolg', name: 'Firbolg', kind: 'playable', icon: 'forest', size: 'Medium (tall)', lifespan: 'Around 500 years', later: 3,
      summary: 'Gentle forest giants who guard the wild places.',
      description: 'Firbolgs are tall, quiet guardians of the deep woods, with broad noses, cow-like ears and soft grey, blue or green skin. They avoid the notice of outsiders, live lightly on the land and only step in when the forest itself is threatened. They can speak with beasts and plants and turn unseen in a blink.',
      traits: [T('Hidden step', 'Can turn invisible for a moment.'), T('Speech of beast and leaf', 'Talks with animals and plants, after a fashion.'), T('Druidic magic', 'Knows a little nature magic and can mask their look.'), T('Powerful build', 'Carries and lifts like someone much bigger.')],
      look: { skin: '#8a9aa8', skins: ['#8a9aa8', '#7a9a8a', '#9a8aa8', '#a0a8b0'], hair: '#c8b088', height: 1.2, build: 1.12, ears: 'big', beard: true, headwear: false } },
    { id: 'genasi', name: 'Genasi', kind: 'playable', icon: 'magic-swirl', size: 'Medium', lifespan: 'Around 120 years', later: 3,
      summary: 'People touched by the elemental planes of air, earth, fire or water.',
      description: 'Genasi carry the power of an elemental plane in their blood. Their element shows plainly: hair that drifts like smoke or flickers like flame, skin like polished stone or the colour of deep water. They tend to share their element\'s temper, and they can call on its power.',
      traits: [T('Elemental blood', 'Born with a gift and a resistance tied to their element.'), T('Elemental magic', 'Grows into a few spells of their element.'), T('Dark sight', 'Sees well in dim light and darkness.'), T('Plain to see', 'Their element shows in their hair, skin and eyes.')],
      look: { skin: '#9ab4c8', hair: '#e8f0f8' },
      subraces: [
        { id: 'air', name: 'Air Genasi', description: 'Light and restless, with hair that stirs in a breeze nobody else feels. They can hold their breath for a very long time.', traits: [T('Unending breath', 'Can hold their breath for as long as they like.'), T('Wind magic', 'Can shock a foe or drift gently down from a height.')], look: { skin: '#b8d4e8', skins: ['#b8d4e8', '#c8d8e4', '#a8c4dc', '#e0e8f0'], hair: '#f4f8ff', eyes: '#e8f6ff' } },
        { id: 'earth', name: 'Earth Genasi', description: 'Solid and patient, with skin like stone or soil and dust sifting from their hair.', traits: [T('Earth walk', 'Rough, rocky ground does not slow them down.'), T('Stone magic', 'Can harden their skin or shape loose earth.')], look: { skin: '#8a7a68', skins: ['#8a7a68', '#6a5e52', '#a08a70', '#5a5450'], hair: '#3a322a', build: 1.1 } },
        { id: 'fire', name: 'Fire Genasi', description: 'Passionate and quick to flare up, with skin like embers and hair that flickers like flame.', traits: [T('Fire resistance', 'Flames and heat barely hurt them.'), T('Flame magic', 'Can make fire leap from their hands.')], look: { skin: '#c4543a', skins: ['#c4543a', '#a8402e', '#d86a3a', '#3a2a2a'], hair: '#ff8a2a', eyes: '#ffb040' } },
        { id: 'water', name: 'Water Genasi', description: 'Calm and changeable as the sea, with blue-green skin and hair that floats as if underwater.', traits: [T('Amphibious', 'Breathes air and water, and swims well.'), T('Tide magic', 'Can call up a splash, a wave or a curtain of rain.')], look: { skin: '#4a8aa0', skins: ['#4a8aa0', '#3a7a94', '#5aa0a8', '#3a6a8a'], hair: '#1a4a6a', ears: 'fin' } },
      ] },
    { id: 'githyanki', name: 'Githyanki', kind: 'playable', icon: 'rune-sword', size: 'Medium', lifespan: 'Around 100 years', later: 3,
      summary: 'Fierce astral raiders with silver swords and a warrior creed.',
      description: 'Githyanki are lean, yellow-skinned warriors who live in fortresses adrift in the Astral Sea. Freed long ago from cruel masters, they built a society of raiders and knights where strength and loyalty are everything. They carry a talent for psychic magic and nurse an old feud with their githzerai kin.',
      traits: [T('Astral knowledge', 'Picks up skills and weapon training from the Astral Sea\'s memories.'), T('Psionic gifts', 'Can move objects with the mind and leap great distances.'), T('Warrior creed', 'Raised to fight in armour and for their people.'), T('Old feud', 'The githzerai are bitter enemies.')],
      look: { skin: '#b8b058', skins: ['#b8b058', '#a8a44a', '#c4bc6a', '#9aa060'], hair: '#2a2a22', height: 1.04, build: 0.9, ears: 'pointed', headwear: true } },
    { id: 'githzerai', name: 'Githzerai', kind: 'playable', icon: 'monk-face', size: 'Medium', lifespan: 'Around 100 years', later: 3,
      summary: 'Ascetic mind-monks of perfect discipline.',
      description: 'Githzerai share the githyanki\'s origin but chose a very different path. In monasteries amid the chaos of Limbo they train their minds to perfect order and calm. Most are lean, quiet and watchful, and their thoughts are very hard to touch.',
      traits: [T('Mental discipline', 'Hard to frighten or charm.'), T('Psionic gifts', 'Can shield their mind, move objects, or see what others hide.'), T('Ascetic', 'Needs little, owns less, and rarely wastes a word.'), T('Old feud', 'The githyanki are bitter enemies.')],
      look: { skin: '#a8a868', skins: ['#a8a868', '#98a06a', '#b0aa78'], hair: '#3a3022', height: 1.02, build: 0.86, ears: 'pointed', headwear: false } },
    { id: 'harengon', name: 'Harengon', kind: 'playable', icon: 'boot-prints', size: 'Small or Medium', lifespan: 'Around 100 years', later: 3,
      summary: 'Quick, lucky rabbit-folk with springy legs and quicker wits.',
      description: 'Harengon are rabbit-like people from the fey wilds, with long ears, powerful legs and a nose for trouble. They are fast, alert and famously lucky, and many travel the world simply to see what is over the next hill.',
      traits: [T('Hare trigger', 'Reacts to danger in a flash.'), T('Lucky footwork', 'Can dodge a blow that should have landed.'), T('Rabbit hop', 'Can bound away a good distance in one leap.'), T('Alert', 'Hears and notices a great deal.')],
      look: { skin: '#c8a888', skins: ['#c8a888', '#e8e0d8', '#8a6a4a', '#5a4a3a', '#d8c0a0'], hair: '#8a6a4a', height: 0.86, build: 0.88, ears: 'rabbit', snout: 'muzzle', headwear: false } },
    { id: 'hobgoblin', name: 'Hobgoblin', kind: 'playable', icon: 'barbute', size: 'Medium', lifespan: 'Around 80 years', later: 3,
      summary: 'Disciplined goblin-kin who prize order, loyalty and strategy.',
      description: 'Hobgoblins are tall, strong goblin-kin with grey, orange or red skin. Their societies are built on discipline and teamwork, and the luck of the fey runs in their blood: they are at their best when helping their friends.',
      traits: [T('Fortune from the many', 'Gets a little luck back for every friend nearby.'), T('Fey gift', 'Can lend a helping hand, with a little fey magic.'), T('Dark sight', 'Sees well in dim light and darkness.'), T('Disciplined', 'Takes well to drill, order and planning.')],
      look: { skin: '#c4704a', skins: ['#c4704a', '#a85a3a', '#8a7a70', '#b4603a'], hair: '#1e1a18', height: 1.04, build: 1.04, ears: 'pointed' } },
    { id: 'kenku', name: 'Kenku', kind: 'playable', icon: 'kenku-head', size: 'Small or Medium', lifespan: 'Around 60 years', later: 3,
      summary: 'Crow-like folk who speak by mimicking the sounds they hear.',
      description: 'Kenku are wingless, black-feathered bird folk who talk by copying voices and sounds they have heard. They are skilled forgers and copyists with uncanny memories, and often live in cities, in tight-knit flocks on the edges of society.',
      traits: [T('Mimicry', 'Can copy any voice or sound they have heard.'), T('Expert forger', 'Copies handwriting and craftwork perfectly.'), T('Kenku recall', 'Remembers in extraordinary detail.'), T('Flock', 'Looks out for their own.')],
      look: { skin: '#2a2a32', skins: ['#2a2a32', '#3a3440', '#22222a'], hair: '#1a1a20', height: 0.92, build: 0.86, snout: 'beak', snoutColor: '#3a3a3a', headwear: false } },
    { id: 'lizardfolk', name: 'Lizardfolk', kind: 'playable', icon: 'swamp', size: 'Medium', lifespan: 'Around 60 years', later: 3,
      summary: 'Cold-eyed, practical reptile folk of swamps and jungles.',
      description: 'Lizardfolk are scaly, tailed hunters of swamps, marshes and jungles. They think in very practical terms, with little time for sentiment, and are often baffled by the feelings of warm-blooded folk. They can make tools and armour from the bones and hides of their prey.',
      traits: [T('Bite', 'Strong jaws full of teeth.'), T('Natural armour', 'Tough scales turn aside blows.'), T('Hold breath', 'Can stay underwater for a long time.'), T('Hunter\'s lore', 'Knows the wild and lives off it.')],
      look: { skin: '#5a7a4a', skins: ['#5a7a4a', '#4a6a5a', '#6a8a3a', '#7a6a3a'], hair: '#3a4a2a', height: 1.04, build: 1.06, snout: 'muzzle', tail: 'thick', headwear: false } },
    { id: 'minotaur', name: 'Minotaur', kind: 'playable', icon: 'minotaur', size: 'Medium (powerful)', lifespan: 'Around 100 years', later: 3,
      summary: 'Bull-headed folk of great strength and a strong sense of direction.',
      description: 'Minotaurs have the heads of bulls atop powerful, furred bodies. Many come from proud seafaring or warrior cultures, and they have a famous sense of direction that serves them well in mazes and on the open sea.',
      traits: [T('Horns', 'Their horns make fearsome weapons.'), T('Goring rush', 'Can charge and follow up with a horn strike.'), T('Hammering horns', 'Can shove a foe away with their head.'), T('Never lost', 'Rarely gets turned around, even underground.')],
      look: { skin: '#6a4a32', skins: ['#6a4a32', '#4a3a2a', '#8a6a4a', '#2a2420', '#e0d8c8'], hair: '#3a2a1e', height: 1.16, build: 1.24, horns: 'small', hornColor: '#e8dcc0', snout: 'muzzle', ears: 'cat', tail: 'thin', headwear: false } },
    { id: 'satyr', name: 'Satyr', kind: 'playable', icon: 'harp', size: 'Medium', lifespan: 'Around 100 years', later: 3,
      summary: 'Goat-legged revellers of music, wine and wild fun.',
      description: 'Satyrs are fey folk with goat legs, small horns and a love of music, dancing, drink and good stories. They live for joy and are as quick with a pipe tune as with a joke, though they can be as stubborn as the goats they resemble.',
      traits: [T('Ram', 'Can butt a foe with their horns.'), T('Magic resistance', 'Hard to affect with spells.'), T('Mirthful leaps', 'Jumps much further than most.'), T('Reveller', 'Gifted with music and persuasion.')],
      look: { skin: '#d8a880', skins: ['#e0b48c', '#d8a880', '#b4845a', '#8a5a3a'], hair: '#6a4a2a', horns: 'curled', hornColor: '#6a5a4a', ears: 'pointed', beard: true, headwear: false } },
    { id: 'shifter', name: 'Shifter', kind: 'playable', icon: 'werewolf', size: 'Medium', lifespan: 'Around 70 years', later: 3,
      summary: 'Folk with a beast inside, who can let it out for a while.',
      description: 'Shifters have a little of the werebeast in their ancestry. They look mostly human, with wild hair, sharp eyes and something feral in how they move. In a moment of need they can shift, growing fangs, claws or thick hide for a short time.',
      traits: [T('Shifting', 'Can take on beast-like features for a short time.'), T('Dark sight', 'Sees well in dim light and darkness.'), T('Keen instincts', 'Sharp senses and a nose for danger.'), T('Wild heart', 'Never quite at ease within walls.')],
      look: { skin: '#c49a74', skins: ['#e0b48c', '#c49a74', '#9a6a4a', '#6a4a30'], hair: '#6a5a4a', ears: 'pointed', headwear: false },
      subraces: [
        { id: 'beasthide', name: 'Beasthide Shifter', description: 'Tough as a bear or boar; when they shift, their hide thickens.', traits: [T('Thick hide', 'Shifting makes them hardier and better armoured.')], look: { build: 1.12 } },
        { id: 'longtooth', name: 'Longtooth Shifter', description: 'Wolfish and fierce; when they shift, their fangs grow long.', traits: [T('Fangs', 'Can bite while shifted.')], look: { snout: 'muzzle', ears: 'cat' } },
        { id: 'swiftstride', name: 'Swiftstride Shifter', description: 'Lithe as a cat; when they shift, they move with blinding speed.', traits: [T('Swift', 'Moves faster and can slip away while shifted.')], look: { build: 0.9 } },
        { id: 'wildhunt', name: 'Wildhunt Shifter', description: 'Watchful trackers; when they shift, nothing can sneak up on them.', traits: [T('Hunter\'s focus', 'Nobody gets the upper hand on them while shifted.')], look: { eyes: '#e8c24a' } },
      ] },
    { id: 'tabaxi', name: 'Tabaxi', kind: 'playable', icon: 'night-vision', size: 'Small or Medium', lifespan: 'Around 80 years', later: 3,
      summary: 'Curious cat-folk, swift, agile and always after new stories.',
      description: 'Tabaxi are tall, lithe cat-like people with spotted or striped fur. They are driven by curiosity, collecting stories, trinkets and experiences, and tend to lose interest once a thing has been fully explored. They climb well and can put on a burst of breathtaking speed.',
      traits: [T('Cat\'s claws', 'Climbs easily and strikes with sharp claws.'), T('Feline agility', 'Can sprint at amazing speed for a moment.'), T('Dark sight', 'Sees well in dim light and darkness.'), T('Curious', 'Always wants to know what is around the next corner.')],
      look: { skin: '#c89a5a', skins: ['#c89a5a', '#e0c08a', '#8a6a4a', '#3a3230', '#b8b0a8'], hair: '#6a4a2a', build: 0.9, ears: 'cat', snout: 'muzzle', tail: 'thin', headwear: false } },
    { id: 'tortle', name: 'Tortle', kind: 'playable', icon: 'island', size: 'Small or Medium', lifespan: 'Around 50 years', later: 3,
      summary: 'Wandering turtle-folk who carry their home on their back.',
      description: 'Tortles are turtle-like people with a sturdy shell that serves as armour and shelter. They roam coasts and islands with an easy-going curiosity, seeing every day as a gift, and many spend their whole lives travelling.',
      traits: [T('Natural armour', 'Their shell turns aside most blows.'), T('Shell defence', 'Can pull into their shell for protection.'), T('Hold breath', 'Can stay underwater for a long time.'), T('Claws', 'Strikes with tough claws.')],
      look: { skin: '#7a9a5a', skins: ['#7a9a5a', '#6a8a6a', '#8a9a4a', '#5a7a5a'], hair: '#3a4a2a', height: 0.94, build: 1.18, snout: 'muzzle', shell: true, shellColor: '#6a5032', headwear: false } },
    { id: 'triton', name: 'Triton', kind: 'playable', icon: 'triton-head', size: 'Medium', lifespan: 'Around 200 years', later: 3, sea: true,
      summary: 'Guardians of the deep ocean, proud and noble.',
      description: 'Tritons are sea-folk with blue, green or silver skin, webbed hands and finned ears, who guard the deep oceans against the horrors below. Their manners can seem stiff and old-fashioned to land-dwellers, but they are steadfast allies.',
      traits: [T('Amphibious', 'Breathes air and water.'), T('Swimmer', 'Swims as fast as most people walk.'), T('Sea magic', 'Can call up fog, gusts of wind and walls of water.'), T('Emissary of the sea', 'Can speak with sea creatures.'), T('Guardian of the depths', 'Cold and deep pressure do not trouble them.')],
      look: { skin: '#5a9ab0', skins: ['#5a9ab0', '#4a8a8a', '#8ab0c0', '#4a7aa0'], hair: '#1a3a5a', ears: 'fin' } },
    { id: 'yuan-ti', name: 'Yuan-ti', kind: 'playable', icon: 'medusa-head', size: 'Medium', lifespan: 'Around 80 years', later: 3,
      summary: 'Serpent-blooded folk, cold, clever and resistant to magic.',
      description: 'Yuan-ti are people with serpent blood, some with scaled patches, slit eyes or forked tongues, others hardly different from humans. Their ancestors sought power through dark rites; many yuan-ti today walk their own path, but carry the suspicion of others with them.',
      traits: [T('Magic resistance', 'Hard to affect with spells.'), T('Poison resilience', 'Poison barely harms them.'), T('Serpent magic', 'Can speak with snakes, and charm or poison others.'), T('Dark sight', 'Sees well in dim light and darkness.')],
      look: { skin: '#8aa06a', skins: ['#8aa06a', '#a0a85a', '#6a8a6a', '#c4a46a'], hair: '#2a2a1e', eyes: '#d8e84a', headwear: false } },
    { id: 'warforged', name: 'Warforged', kind: 'playable', icon: 'golem-head', size: 'Medium', lifespan: 'Unknown; they were made, not born', later: 3,
      summary: 'Living constructs of wood, stone and metal, made for war.',
      description: 'Warforged are living constructs built of wood, stone and metal, first made to fight in a great war. Now that the war is over, they are free to find a purpose of their own. They do not eat, sleep or breathe, and each grows a personality all its own.',
      traits: [T('Constructed resilience', 'Does not need to eat, drink, breathe or sleep, and shrugs off poison and sickness.'), T('Integrated armour', 'Armour bonds to their body.'), T('Sentry\'s rest', 'Rests in a waking state, aware of everything around.'), T('Purpose-driven', 'Thrives with a mission or a duty.')],
      look: { skin: '#8a8070', skins: ['#8a8070', '#7a7a80', '#9a8a6a', '#6a6a6a'], hair: '#4a4038', height: 1.06, build: 1.12, eyes: '#ffd27a', headwear: false } },
    { id: 'kalashtar', name: 'Kalashtar', kind: 'playable', icon: 'all-seeing-eye', size: 'Medium', lifespan: 'Around 80 years', later: 3,
      summary: 'Calm, dream-touched people who share their soul with a spirit.',
      description: 'Kalashtar are people bound to a spirit from the realm of dreams. They look human, with a quiet, otherworldly grace, and their eyes sometimes glow when they feel strongly. They speak mind to mind, guard their thoughts carefully and dream strange dreams.',
      traits: [T('Dual mind', 'Hard to read or bend with mind magic.'), T('Mental speech', 'Can speak mind to mind with someone nearby.'), T('Mind link', 'Their spirit guards them in the realm of dreams.'), T('Serene', 'Rarely ruffled, even in danger.')],
      look: { skin: '#d8b090', skins: ['#f0cdb0', '#d8b090', '#b08060', '#8a5a3a'], hair: '#2a2a3a', eyes: '#b0a0ff' } },
    { id: 'loxodon', name: 'Loxodon', kind: 'playable', icon: 'elephant', size: 'Medium (massive)', lifespan: 'Around 450 years', later: 3,
      summary: 'Calm, wise elephant-folk with long memories and a gentle strength.',
      description: 'Loxodons are tall elephant-like people with trunks, wide ears and thick grey hide. They are patient, wise and very hard to rattle, with long lives and longer memories. Their communities are close and devout, and they make fine stonemasons and peacekeepers.',
      traits: [T('Trunk', 'A strong, nimble trunk that can grab, lift and smell.'), T('Natural armour', 'Thick skin turns aside blows.'), T('Loxodon serenity', 'Hard to frighten or charm.'), T('Keen smell', 'Can follow a scent like a hound.')],
      look: { skin: '#8a8a8a', skins: ['#8a8a8a', '#7a7a78', '#9a9890', '#6a6a6a'], hair: '#4a4a4a', height: 1.18, build: 1.3, ears: 'big', snout: 'trunk', tusks: true, headwear: false } },
    { id: 'simic-hybrid', name: 'Simic Hybrid', kind: 'playable', icon: 'kraken-tentacle', size: 'Medium', lifespan: 'Like their original people', later: 3,
      summary: 'People reshaped by magic, with grafted animal parts.',
      description: 'Simic hybrids are people who have been changed by magical science: an elf, human or vedalken given gills, a carapace, gliding membranes or grasping tentacles taken from other creatures. Some chose it for the good of their guild, others did not choose at all.',
      traits: [T('Animal enhancement', 'Gains a grafted gift, such as gills, a tentacle, gliding membranes or a carapace.'), T('Dark sight', 'Sees well in dim light and darkness.'), T('Adaptable body', 'Picks up further changes as they grow in power.'), T('Experimental', 'Their body is a work in progress.')],
      look: { skin: '#7aa0a0', skins: ['#7aa0a0', '#a0b07a', '#c8a888', '#8a9ab8'], hair: '#2a4a4a', ears: 'fin' } },
    { id: 'vedalken', name: 'Vedalken', kind: 'playable', icon: 'magnifying-glass', size: 'Medium', lifespan: 'Around 400 years', later: 3,
      summary: 'Cool, blue-skinned scholars always seeking to improve things.',
      description: 'Vedalken are tall, hairless people with blue skin and a passion for knowledge and improvement. They see flaws as chances to make something better, and approach life with calm curiosity, careful thought and endless study.',
      traits: [T('Vedalken dispassion', 'Very hard to sway with charm or illusion.'), T('Tireless precision', 'Excels at a craft, tool or careful skill.'), T('Partially amphibious', 'Can breathe water for a while.'), T('Scholar', 'Always studying something.')],
      look: { skin: '#6a8ab8', skins: ['#6a8ab8', '#5a7aa8', '#7a9ac4', '#8aa4c8'], hair: '#2a3a5a', height: 1.06, build: 0.88, headwear: false } },
    { id: 'leonin', name: 'Leonin', kind: 'playable', icon: 'sun', size: 'Medium', lifespan: 'Around 100 years', later: 3,
      summary: 'Proud lion-folk of the open plains, with a mighty roar.',
      description: 'Leonin are lion-like people from the wild plains, with golden fur, sharp claws and, for many, a great mane. They live in prides, value freedom and courage, and can let out a roar that freezes foes in fear.',
      traits: [T('Claws', 'Strikes with sharp claws.'), T('Daunting roar', 'Can roar to frighten foes nearby.'), T('Hunter\'s instincts', 'Sharp senses and a nose for prey.'), T('Dark sight', 'Sees well in dim light and darkness.')],
      look: { skin: '#c8963e', skins: ['#c8963e', '#d8a85a', '#a8783a', '#e0c08a'], hair: '#8a4a1e', height: 1.06, build: 1.1, ears: 'cat', snout: 'muzzle', beard: true, tail: 'thin', headwear: false } },
    { id: 'owlin', name: 'Owlin', kind: 'playable', icon: 'owl', size: 'Small or Medium', lifespan: 'Around 100 years', later: 3,
      summary: 'Owl-folk with silent wings and sharp, curious minds.',
      description: 'Owlin are owl-like people with feathered wings, large eyes and quiet, watchful ways. They glide silently through the night and are often found where learning happens: libraries, schools and the towers of wizards.',
      traits: [T('Flight', 'Flies on silent wings, as long as their armour is light.'), T('Silent feathers', 'Very hard to hear coming.'), T('Dark sight', 'Sees far into darkness.'), T('Studious', 'Drawn to books and knowledge.')],
      look: { skin: '#a08a6a', skins: ['#a08a6a', '#d8d0c0', '#6a5a4a', '#c8a878'], hair: '#6a5a4a', height: 0.94, build: 0.9, snout: 'beak', snoutColor: '#c8a050', wings: 'feather', wingColor: '#8a7a5a', eyes: '#ffcf4a', headwear: false } },
    { id: 'autognome', name: 'Autognome', kind: 'playable', icon: 'cog', size: 'Small', lifespan: 'Unknown; made, not born', later: 3,
      summary: 'Small clockwork people built by gnomes, now finding their own way.',
      description: 'Autognomes are small mechanical people built by rock gnomes, often for a single task. Some ran away or outlived their makers and now explore the world on their own terms, curious about everything, especially themselves.',
      traits: [T('Armoured casing', 'Their metal shell is as good as armour.'), T('Built for success', 'Can add a little extra to a roll, now and then.'), T('Mechanical nature', 'Does not need to eat, drink or breathe, and resists poison and sickness.'), T('Specialised design', 'Built with skill in a couple of tools.')],
      look: { skin: '#b08a4a', skins: ['#b08a4a', '#8a8a8a', '#a0704a', '#c4a46a'], hair: '#5a4a3a', height: 0.56, build: 0.95, eyes: '#7ae0ff', headwear: false } },
    { id: 'giff', name: 'Giff', kind: 'playable', icon: 'boar', size: 'Medium (massive)', lifespan: 'Around 60 years', later: 3,
      summary: 'Hippo-headed mercenaries who love firearms and military pomp.',
      description: 'Giff are huge hippopotamus-like people who love discipline, uniforms, drill and loud weapons. Many serve as mercenaries and are hired for their courage and their sense of honour. They float well, sink badly and never back down from a challenge.',
      traits: [T('Astral spark', 'Their blows hit harder than they should.'), T('Firearms mastery', 'At home with guns and cannons.'), T('Hippo build', 'Carries and lifts like someone much bigger.'), T('Military pride', 'Loves rank, ceremony and a smart uniform.')],
      look: { skin: '#8a7a80', skins: ['#8a7a80', '#7a6a70', '#9a8a8a'], hair: '#3a3030', height: 1.16, build: 1.36, ears: 'cat', snout: 'muzzle', tusks: true, headwear: false } },
    { id: 'hadozee', name: 'Hadozee', kind: 'playable', icon: 'ship-wheel', size: 'Small or Medium', lifespan: 'Around 70 years', later: 3,
      summary: 'Monkey-like sailors who glide on flaps of skin.',
      description: 'Hadozee are furry, monkey-like people with hand-like feet and flaps of skin between their arms and legs that let them glide. They are natural climbers and famous sailors, often found in the rigging of ships.',
      traits: [T('Dexterous feet', 'Can use their feet like hands.'), T('Glide', 'Can glide through the air on skin flaps.'), T('Hadozee dodge', 'Twists to avoid a blow.'), T('Sailor', 'At home on deck and up the mast.')],
      look: { skin: '#8a6a4a', skins: ['#8a6a4a', '#6a5a4a', '#a0805a', '#5a4a3a'], hair: '#5a4030', height: 0.94, build: 0.88, ears: 'round', snout: 'muzzle', tail: 'thin', headwear: false } },
    { id: 'plasmoid', name: 'Plasmoid', kind: 'playable', icon: 'potion-ball', size: 'Small or Medium', lifespan: 'Around 200 years', later: 3,
      summary: 'Shapeless, jelly-bodied folk who can squeeze through anything.',
      description: 'Plasmoids are amorphous beings of translucent ooze. They can take on a roughly humanlike shape, stretch out limbs where they want them, and squeeze through the narrowest gaps. They are curious about solid folk, and some solid folk find them deeply unsettling.',
      traits: [T('Amorphous', 'Can squeeze through tiny gaps and slip out of grapples.'), T('Shape self', 'Can reshape their body and form limbs as needed.'), T('Hold breath', 'Can go a long time without air.'), T('Ooze', 'Resists acid and poison.')],
      look: { skin: '#7ac8a0', skins: ['#7ac8a0', '#a07ac8', '#c87a9a', '#7aa8c8', '#c8c07a'], hair: '#5aa880', build: 1.04, headwear: false } },
    { id: 'thri-kreen', name: 'Thri-kreen', kind: 'playable', icon: 'spider-face', size: 'Small or Medium', lifespan: 'Around 30 years', later: 3,
      summary: 'Four-armed insect folk who never sleep.',
      description: 'Thri-kreen are tall, mantis-like people with a hard carapace, four arms and large compound eyes. They do not sleep, and their shell can shift colour to blend in with their surroundings. Many speak mind to mind, since their clicking speech is hard for others to follow.',
      traits: [T('Extra arms', 'Two smaller arms that can hold light items.'), T('Chameleon carapace', 'Their shell changes colour to match the background.'), T('Sleepless', 'Never needs to sleep.'), T('Thri-kreen telepathy', 'Can speak mind to mind.')],
      look: { skin: '#9aa04a', skins: ['#9aa04a', '#a08a4a', '#6a8a4a', '#b4a868'], hair: '#5a5a2a', height: 1.08, build: 0.84, horns: 'small', hornColor: '#6a6a2a', headwear: false } },
    { id: 'locathah', name: 'Locathah', kind: 'playable', icon: 'wave-crest', size: 'Medium', lifespan: 'Around 80 years', later: 3, sea: true,
      summary: 'Hardy fish-folk of the coasts and reefs.',
      description: 'Locathah are scaled, fish-like people who live along coasts and reefs. After long years of hardship and war under the sea, they are tough, practical and loyal to their communities, but they cannot stay out of water for long.',
      traits: [T('Natural armour', 'Tough scales turn aside blows.'), T('Leviathan will', 'Hard to frighten, charm or stun.'), T('Limited amphibiousness', 'Breathes air and water, but needs to soak every day.'), T('Observant', 'Keen eyes, honed by danger.')],
      look: { skin: '#5a8a7a', skins: ['#5a8a7a', '#6a9a6a', '#4a7a8a', '#8a9a5a'], hair: '#2a4a3a', ears: 'fin', snout: 'muzzle', headwear: false } },
    { id: 'grung', name: 'Grung', kind: 'playable', icon: 'mushrooms', size: 'Small', lifespan: 'Around 50 years', later: 3,
      summary: 'Small, brightly coloured frog-folk with poisonous skin.',
      description: 'Grung are small, frog-like people of the jungles and rainforests, whose skin oozes poison. Their colour shows their rank in a strict caste society, from green hunters to gold leaders. They need to soak in water every day.',
      traits: [T('Poisonous skin', 'Anyone who touches them risks poison.'), T('Standing leap', 'Jumps very far.'), T('Arboreal', 'Climbs with ease.'), T('Water dependency', 'Needs to soak every day.')],
      look: { skin: '#4a9a4a', skins: ['#4a9a4a', '#3a6ac8', '#c84a3a', '#d8a83a', '#8a4ac8'], hair: '#2a3a2a', height: 0.5, build: 0.92, snout: 'muzzle', headwear: false } },
    { id: 'verdan', name: 'Verdan', kind: 'playable', icon: 'goblin-camp', size: 'Small to Medium', lifespan: 'Unknown; they are a young people', later: 3,
      summary: 'Green-skinned folk who keep changing as they grow.',
      description: 'Verdan are a young people, born of goblin stock and changed by a strange magic. They have green skin and large ears, and they grow and change throughout their lives. They are curious, kind and very good at talking their way out of trouble.',
      traits: [T('Black blood healing', 'Heals a little faster than most.'), T('Limited telepathy', 'Can send simple thoughts to someone nearby.'), T('Persuasive', 'Good at talking people round.'), T('Telepathic insight', 'Hard to read or bend with mind magic.')],
      look: { skin: '#6a9a5a', skins: ['#6a9a5a', '#5a8a6a', '#7aa04a'], hair: '#2a3a2a', height: 0.8, build: 0.9, ears: 'long' } },
    { id: 'kender', name: 'Kender', kind: 'playable', icon: 'knapsack', size: 'Small', lifespan: 'Around 100 years', later: 3,
      summary: 'Small, fearless wanderers with endless curiosity and full pockets.',
      description: 'Kender are small, quick and utterly fearless folk with a boundless curiosity about everything. They can taunt almost anyone into losing their temper, and have a habit of "finding" other people\'s belongings in their pouches.',
      traits: [T('Fearless', 'Almost impossible to frighten.'), T('Kender aptitude', 'Picks up a useful skill.'), T('Taunt', 'Can goad a foe into making mistakes.'), T('Pockets full of things', 'Always seems to have something useful, and not always their own.')],
      look: { skin: '#e8b892', skins: ['#f1c8a6', '#e8b892', '#c99670', '#a1714f'], hair: '#8a4a1e', height: 0.62, build: 0.88, ears: 'pointed' } },
    { id: 'dhampir', name: 'Dhampir', kind: 'playable', icon: 'vampire-dracula', size: 'Medium', lifespan: 'Like their original people, or longer', later: 3,
      summary: 'Half-living folk with a vampire\'s hunger and a vampire\'s grace.',
      description: 'Dhampirs are people caught between life and undeath, through a vampire\'s bite, a curse or their parentage. They are pale, sharp-eyed and unnervingly graceful, with a hunger they must keep in check, and they can climb walls like a spider.',
      traits: [T('Vampiric bite', 'A draining bite that restores them.'), T('Spider climb', 'Can climb walls and ceilings.'), T('Deathless nature', 'Does not need to breathe.'), T('Dark sight', 'Sees well in dim light and darkness.')],
      look: { skin: '#e8dcd8', skins: ['#e8dcd8', '#d8ccc8', '#c4b4b0', '#a89490'], hair: '#1a1418', eyes: '#d82a3a' } },
    { id: 'hexblood', name: 'Hexblood', kind: 'playable', icon: 'witch-face', size: 'Medium', lifespan: 'Around 100 years', later: 3,
      summary: 'Hag-touched folk with eerie charms and a token they can see through.',
      description: 'Hexbloods are people touched by a hag\'s magic, through a deal, a curse or their birth. They often have odd colouring, living hair or crown-like growths, and they can make a magical token that lets them see and hear from afar.',
      traits: [T('Eerie token', 'Can make a token to see and hear through from far away.'), T('Hex magic', 'Knows a little hag magic: disguise and hexes.'), T('Fey ancestry', 'Not quite a mortal creature.'), T('Dark sight', 'Sees well in dim light and darkness.')],
      look: { skin: '#a8b08a', skins: ['#a8b08a', '#c4a0b0', '#8aa0a8', '#d8c0a0'], hair: '#3a4a2a', ears: 'pointed', eyes: '#c8ff7a' } },
    { id: 'reborn', name: 'Reborn', kind: 'playable', icon: 'death-skull', size: 'Medium', lifespan: 'Unknown; they have died once already', later: 3,
      summary: 'People who came back from death, with only scraps of their past.',
      description: 'The reborn died and returned, through magic, science or sheer will. They are pale, scarred or stitched, remember little of their old life and do not need to eat, breathe or sleep. Flashes of memory come to them unbidden, sometimes just when they need them.',
      traits: [T('Deathless nature', 'Does not need to eat, drink or breathe, and resists poison.'), T('Knowledge from a past life', 'Sometimes recalls a skill they never learned.'), T('Sleepless', 'Rests without sleeping.'), T('Unsettling', 'The living often feel a chill around them.')],
      look: { skin: '#c8c4b8', skins: ['#c8c4b8', '#b0b4a8', '#d8d0c4', '#a8a8a0'], hair: '#5a5a50', eyes: '#a8f0e0' } },
    // goblins and kobolds: playable in the newer books, met more often as NPCs
    { id: 'goblin', name: 'Goblin', kind: 'playable', icon: 'goblin-head', size: 'Small', lifespan: 'Around 60 years',
      summary: 'Small, sly and quick to scatter.',
      description: 'Goblins are small, sharp-toothed and clever in nasty ways. They live in warrens and ruins, raid travellers, steal shiny things and run fast when outmatched.',
      traits: [T('Nimble escape', 'Darts away or hides in a moment.'), T('Dark sight', 'Sees well in the dark.'), T('Scavenger', 'Can make a weapon or trap out of anything.')],
      look: { skin: '#86a24c', skins: ['#86a24c', '#9aa64a', '#7a9440'], hair: '#1e1a18', height: 0.58, build: 0.85, ears: 'long', eyes: '#ffd23a' } },
    { id: 'kobold', name: 'Kobold', kind: 'playable', icon: 'dragon-head', size: 'Small', lifespan: 'Around 120 years',
      summary: 'Small, scaly folk who worship dragons and love traps.',
      description: 'Kobolds are small reptilian people who claim kinship with dragons. Alone they are timid, but in numbers, and in their own trap-filled tunnels, they are cunning and dangerous.',
      traits: [T('Pack tactics', 'Brave and dangerous when friends are near.'), T('Trapsmith', 'Fills their lairs with clever traps.'), T('Sun-shy', 'Bright daylight is uncomfortable.')],
      look: { skin: '#b5562f', skins: ['#b5562f', '#8a3e2a', '#6a5a8a', '#4a7a5a'], hair: '#3a2a1a', height: 0.56, build: 0.85, horns: 'small', hornColor: '#e8dcc0', tail: 'thick' } },
  ];

  // which species a portrait suggests (others get a weighted random species, fixed per character)
  const ICON_SPECIES = { 'dwarf-face': 'dwarf', 'dwarf-king': 'dwarf', 'woman-elf-face': 'elf', 'elf-helmet': 'elf', 'goblin-head': 'goblin', 'orc-head': 'orc' };
  const FOLK_MIX = [['human', 56], ['halfling', 9], ['dwarf', 9], ['half-elf', 8], ['elf', 7], ['gnome', 6], ['orc', 5]];
  const NONE = new Set(['kenku-head', 'triton-head', 'troll', 'ogre', 'giant', 'minotaur', 'imp', 'fairy', 'vampire-dracula', 'werewolf', 'skeleton', 'mummy-head', 'crowned-skull', 'golem-head', 'medusa-head', 'spider-face', 'dragon-head', 'wolf-head', 'bear-head', 'bat-wing']);

  // built in from the start but not in the Player's Handbook
  const BOOKS = ['goblin', 'kobold'];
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
    look(spId, subId) { const sp = typeof spId === 'object' ? spId : this.get(spId); const sb = this.sub(sp, subId); const L = Object.assign({}, LOOK0, (sp && sp.look) || {}, (sb && sb.look) || {}); if (L.fromDrawing && sp && sp.art) { L.art = sp.art; if (sp.artBack) L.artBack = sp.artBack; } if (L.hairStyles && L.hairStyles.length && L.hairStyle === 'none') L.hairStyle = L.hairStyles[0]; return L; },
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
      const sp = this.builtin[id]; let sub = ''; if (sp && sp.subraces) { const first = sp.subraces.filter((s) => !s.later); if (first.length) { const pool = id === 'elf' ? first.filter((s) => s.id !== 'eladrin' || r() < 0.3) : first; sub = (id === 'orc' && r() < 0.6 ? first[1] : r.pick(pool)).id; } }
      return { id, sub };
    },
    labelFor(o) { const s = this.forNpc(o); return s ? this.label(s.id, s.sub) : ''; },
    // a skin tone for this character: varied within the species' range, fixed per character
    lookFor(o) { const s = this.forNpc(o); if (!s) return null; const L = this.look(s.id, s.sub); if (o.skin) L.skin = o.skin; else if (L.skins && L.skins.length) L.skin = L.skins[U.hashStr(String(o.id || o.name || 'x')) % L.skins.length]; const hh = U.hashStr(String(o.id || o.name || 'x') + 'h'); if (L.hairs && L.hairs.length) L.hair = L.hairs[hh % L.hairs.length]; if (L.hairStyles && L.hairStyles.length) L.hairStyle = L.hairStyles[(hh >>> 4) % L.hairStyles.length]; if (s.id === 'human' && L.hairStyles) L.headwear = false; return L; },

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
      return (withNone ? `<option value="none" ${cur === 'none' ? 'selected' : ''}>${esc(noneLabel || 'None / not a person')}</option>` : '') + grp('Player\'s Handbook', all.filter((s) => !s.custom && s.kind !== 'npc' && !s.later && !BOOKS.includes(s.id))) + grp('From the other books', all.filter((s) => !s.custom && s.kind !== 'npc' && (s.later || BOOKS.includes(s.id)))) + grp('Creatures & NPC species', all.filter((s) => !s.custom && s.kind === 'npc')) + grp('Your species', all.filter((s) => s.custom));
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
      const set = (k, v) => { ed.checkpoint(); o[k] = v; if (k === 'species') { const s2 = this.get(v); o.subrace = s2 && s2.subraces ? s2.subraces[0].id : ''; delete o.skin; this.keepInWorld(v); } if (k === 'subrace') delete o.skin; app.changed(); MA.ui.refreshPanel(); };
      sel.addEventListener('change', () => set('species', sel.value));
      box.appendChild(h('label', { class: 'fld' }, h('span', {}, 'Species' + (o.species ? '' : ' (guessed from the portrait)')), sel));
      if (sp && sp.subraces && sp.subraces.length) { const ss = h('select', { 'data-k': 'subrace' }, (cur.sub ? [] : [h('option', { value: '', selected: true }, 'Not set')]).concat(sp.subraces.map((x) => h('option', { value: x.id, selected: x.id === cur.sub }, x.name)))); ss.addEventListener('change', () => { if (!o.species) o.species = cur.id; set('subrace', ss.value); }); box.appendChild(h('label', { class: 'fld' }, h('span', {}, sp.subLabel || 'Subrace / lineage'), ss)); }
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
        section('Player\'s Handbook', all.filter((s) => !s.custom && s.kind !== 'npc' && !s.later && !BOOKS.includes(s.id))); section('From the other books', all.filter((s) => !s.custom && s.kind !== 'npc' && (s.later || BOOKS.includes(s.id)))); section('Creatures & NPCs', all.filter((s) => !s.custom && s.kind === 'npc')); section('Your species', all.filter((s) => s.custom));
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
  // portraits on the map show the character's skin tone as a thin ring inside the frame
  if (MA.NPCS && MA.NPCS.drawToken) {
    const draw0 = MA.NPCS.drawToken; const tones = new Map();
    const toneOf = (o) => { const k = (o.id || o.name) + '|' + (o.species || '') + '|' + (o.subrace || '') + '|' + (o.skin || '') + '|' + o.type; if (!tones.has(k)) { let c = ''; try { const L = Species.lookFor(o); c = L && L.skin ? L.skin : ''; } catch (e) { /* ignore */ } if (tones.size > 4000) tones.clear(); tones.set(k, c); } return tones.get(k); };
    MA.NPCS.drawToken = function (ctx, o, z) { draw0.apply(this, arguments); const c = toneOf(o); if (!c) return; const r = o.w / 2; ctx.save(); if (o.hidden) ctx.globalAlpha = 0.55; ctx.beginPath(); ctx.arc(o.x, o.y, r * 0.8, 0, 7); ctx.lineWidth = r * 0.17; ctx.strokeStyle = c; ctx.stroke(); ctx.restore(); };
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
