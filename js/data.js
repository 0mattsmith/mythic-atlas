/* D&D Map Builder - catalogs and themes */
'use strict';
(function (MA) {
  // ---------------- WORLD TERRAIN ----------------
  // ids are stored in saved maps, never reorder
  MA.TERRAIN = [
    { key: 'grass', name: 'Grassland', icon: 'grass' },
    { key: 'plains', name: 'Plains', icon: 'high-grass' },
    { key: 'forest', name: 'Forest', icon: 'forest' },
    { key: 'ancient', name: 'Ancient Woodland', icon: 'evil-tree' },
    { key: 'hills', name: 'Hills', icon: 'hills' },
    { key: 'mountains', name: 'Mountains', icon: 'mountains' },
    { key: 'desert', name: 'Desert', icon: 'desert' },
    { key: 'dunes', name: 'Sand Dunes', icon: 'sands-of-time' },
    { key: 'swamp', name: 'Swamp', icon: 'swamp' },
    { key: 'marsh', name: 'Marshland', icon: 'mushrooms' },
    { key: 'snow', name: 'Snowfields', icon: 'snowflake-1' },
    { key: 'tundra', name: 'Frozen Tundra', icon: 'stone-pile' },
    { key: 'lake', name: 'Lake', icon: 'waves' },
    { key: 'cliffs', name: 'Cliffs & Rocks', icon: 'falling-rocks' },
    { key: 'volcanic', name: 'Volcanic', icon: 'smoking-volcano' },
    { key: 'farmland', name: 'Farmland', icon: 'wheat' },
    { key: 'beach', name: 'Beach', icon: 'palm-tree' },
    { key: 'valley', name: 'Valley', icon: 'tree-roots' },
  ];
  MA.T = {}; MA.TERRAIN.forEach((t, i) => { MA.T[t.key] = i; t.id = i; });

  MA.THEMES = {
    parchment: {
      name: 'Traditional Parchment', paper: '#e9d9b1', ink: '#3a2817', inkSoft: '#6b5338', shallow: '#b5c6bd', deep: '#8aa5a6', ripple: '#5f7f80',
      label: '#3a2817', labelHalo: 'rgba(240,226,190,0.85)', water: '#3c5a63', road: '#7a4f2a', border: '#8b2a2a', river: '#6f8f95',
      terrain: { grass: '#d8d09b', plains: '#e3d9a7', forest: '#c3c58e', ancient: '#aab27d', hills: '#d6c792', mountains: '#d2c193', desert: '#ecd8a3', dunes: '#e8cd91', swamp: '#b2b386', marsh: '#c4c391', snow: '#f4efe2', tundra: '#dcd8c2', lake: '#b5c6bd', cliffs: '#c4b392', volcanic: '#a48a74', farmland: '#ddd096', beach: '#eedfb3', valley: '#cfd197' },
      tree: '#9aa36a', treeDark: '#7a8550', mount: '#e9dcb8', mountShade: '#b59f78', snowcap: '#fbf8f0',
    },
    colour: {
      name: 'Colourful Fantasy', paper: '#efe3c4', ink: '#2a211c', inkSoft: '#55473c', shallow: '#7dc0e0', deep: '#2f6fa8', ripple: '#e8f4fb',
      label: '#2a211c', labelHalo: 'rgba(255,250,235,0.85)', water: '#1d4f7a', road: '#8a5a2b', border: '#b3262e', river: '#3f8fcf',
      terrain: { grass: '#93c05c', plains: '#bcd27a', forest: '#5b9a43', ancient: '#3a7537', hills: '#a9b465', mountains: '#a89b82', desert: '#ecd282', dunes: '#e6bd6a', swamp: '#66845a', marsh: '#86a565', snow: '#f5f8fc', tundra: '#bcc8b6', lake: '#5aa7d8', cliffs: '#968b7c', volcanic: '#5e4642', farmland: '#cfc76f', beach: '#f2dea0', valley: '#84bb58' },
      tree: '#3f8a35', treeDark: '#276328', mount: '#c9bca2', mountShade: '#7d705c', snowcap: '#ffffff',
    },
  };

  MA.SETTLEMENTS = {
    village: { name: 'Small Village', icon: 'huts-village', size: [640, 480], r: 0.9 },
    farming: { name: 'Farming Community', icon: 'barn', size: [760, 560], r: 0.9 },
    town: { name: 'Town', icon: 'medieval-village-01', size: [960, 720], r: 1.1 },
    city: { name: 'Large City', icon: 'village', size: [1400, 1000], r: 1.4 },
    fortified: { name: 'Fortified City', icon: 'locked-fortress', size: [1400, 1000], r: 1.4 },
    castle: { name: 'Castle', icon: 'castle', size: [900, 680], r: 1.2 },
    port: { name: 'Coastal Port', icon: 'anchor', size: [1100, 820], r: 1.15 },
    mining: { name: 'Mining Town', icon: 'gold-mine', size: [760, 560], r: 0.95 },
    ruins: { name: 'Ruined Settlement', icon: 'castle-ruins', size: [760, 560], r: 0.95 },
    // more settlement types: base = the generator type they build on (see MA.TownGen.VARIANTS in town-gen.js)
    hamlet: { name: 'Hamlet', icon: 'hut', size: [520, 400], r: 0.75, base: 'village' },
    fishing_village: { name: 'Fishing Village', icon: 'fishing-boat', size: [760, 560], r: 0.9, base: 'village', coastal: true },
    lake_town: { name: 'Lake Town', icon: 'wooden-pier', size: [900, 680], r: 1.0, base: 'town', coastal: true },
    pirate_cove: { name: 'Pirate Cove', icon: 'pirate-flag', size: [800, 600], r: 0.95, base: 'village', coastal: true },
    harbour_city: { name: 'Harbour City', icon: 'ship-wheel', size: [1400, 1000], r: 1.4, base: 'city', coastal: true },
    market_town: { name: 'Market Town', icon: 'shop', size: [1000, 740], r: 1.1, base: 'town' },
    caravanserai: { name: 'Caravanserai / Trading Post', icon: 'camel', size: [720, 540], r: 0.9, base: 'village' },
    monastery: { name: 'Monastery / Abbey', icon: 'church', size: [760, 560], r: 0.95, base: 'village' },
    wizard_enclave: { name: 'Wizard Enclave', icon: 'wizard-staff', size: [820, 620], r: 1.0, base: 'village' },
    frontier_fort: { name: 'Frontier Fort', icon: 'watchtower', size: [720, 540], r: 1.0, base: 'castle' },
    logging_camp: { name: 'Logging Camp', icon: 'wood-axe', size: [720, 540], r: 0.85, base: 'village' },
    elven: { name: 'Elven Glade', icon: 'elven-castle', size: [900, 680], r: 1.0, base: 'village' },
    dwarven: { name: 'Dwarven Hold', icon: 'dwarf-helmet', size: [900, 680], r: 1.1, base: 'mining' },
    halfling: { name: 'Halfling Shire', icon: 'hobbit-dwelling', size: [780, 580], r: 0.9, base: 'village' },
    canal_city: { name: 'Canal City (Venetian)', icon: 'arch-bridge', size: [1100, 820], r: 1.2, base: 'town', coastal: true },
    nomad_camp: { name: 'Nomad Camp', icon: 'tipi', size: [700, 520], r: 0.85, base: 'village' },
    flooded: { name: 'Flooded Settlement', icon: 'big-wave', size: [820, 620], r: 0.95, base: 'village' },
    abandoned: { name: 'Abandoned Village', icon: 'broken-wall', size: [760, 560], r: 0.9, base: 'village' },
    ghost_town: { name: 'Ghost Town', icon: 'haunting', size: [960, 720], r: 1.05, base: 'town' },
    destroyed: { name: 'Destroyed Settlement', icon: 'damaged-house', size: [820, 620], r: 0.95, base: 'village' },
    wild_camp: { name: 'Wild Camp', icon: 'campfire', size: [1000, 740], r: 0.8, base: 'village' }, // grows by itself: see events.js
  };

  MA.MARKERS = {
    pin: { name: 'Location Pin', icon: 'position-marker' }, dungeon: { name: 'Dungeon / Cave', icon: 'cave-entrance' }, cave: { name: 'Cave', icon: 'mountain-cave' }, treasure: { name: 'Treasure', icon: 'open-treasure-chest' },
    danger: { name: 'Danger', icon: 'skull-crossed-bones' }, dragon: { name: 'Dragon Lair', icon: 'dragon-head' }, mineshaft: { name: 'Abandoned Mineshaft', icon: 'mine-wagon', cave: 'mine', caveDefaults: { mine: true, formations: false, crystals: false, oldcamp: true, cavein: true } }, camp: { name: 'Camp', icon: 'camping-tent' },
    battle: { name: 'Battlefield', icon: 'crossed-swords' }, portal: { name: 'Portal', icon: 'magic-portal' }, quest: { name: 'Quest', icon: 'scroll-unfurled' },
    tower: { name: 'Tower', icon: 'white-tower' }, waterfall: { name: 'Waterfall', icon: 'waterfall' }, monster: { name: 'Monster', icon: 'goblin-head' },
    shrine: { name: 'Standing Stones', icon: 'rune-stone' }, wreck: { name: 'Shipwreck', icon: 'sailboat' }, lighthouse: { name: 'Lighthouse', icon: 'lighthouse' }, volcano: { name: 'Volcano', icon: 'smoking-volcano' },
  };

  MA.WORLD_LINES = {
    river: { name: 'River', icon: 'waves', width: 0.55 },
    road: { name: 'Road', icon: 'road', width: 0.25 },
    trail: { name: 'Trail', icon: 'stone-path', width: 0.18 },
    border: { name: 'Kingdom Border', icon: 'knight-banner', width: 0.3 },
  };

  // ---------------- TOWN ----------------
  // draw: renderer key in town-draw.js. sizes in feet.
  MA.BUILDING_CATS = [
    { key: 'residential', name: 'Residential' }, { key: 'commercial', name: 'Commercial' }, { key: 'military', name: 'Military' },
    { key: 'religious', name: 'Religious & Magical' }, { key: 'infrastructure', name: 'Infrastructure' },
  ];
  MA.BUILDINGS = {
    cottage: { name: 'Small Cottage', cat: 'residential', w: 22, h: 18, draw: 'gable', roof: '#c9a54f', style: 'thatch', icon: 'hut' },
    wooden_house: { name: 'Wooden House', cat: 'residential', w: 28, h: 22, draw: 'gable', roof: '#8a5a3c', style: 'wood', icon: 'wood-cabin' },
    stone_house: { name: 'Stone House', cat: 'residential', w: 32, h: 26, draw: 'gable', roof: '#5f6670', style: 'slate', icon: 'house' },
    mansion: { name: 'Mansion', cat: 'residential', w: 60, h: 44, draw: 'hip', roof: '#9b4a3a', style: 'tile', icon: 'family-house' },
    noble_estate: { name: 'Noble Estate', cat: 'residential', w: 96, h: 76, draw: 'estate', roof: '#4f5a7a', style: 'slate', icon: 'crown' },
    tavern: { name: 'Tavern', cat: 'commercial', w: 44, h: 32, draw: 'hip', roof: '#9a4f30', style: 'tile', icon: 'beer-stein' },
    inn: { name: 'Inn', cat: 'commercial', w: 54, h: 36, draw: 'hip', roof: '#7d4630', style: 'tile', icon: 'bed' },
    blacksmith: { name: 'Blacksmith', cat: 'commercial', w: 32, h: 26, draw: 'smithy', roof: '#5a5550', style: 'slate', icon: 'anvil' },
    market: { name: 'Market', cat: 'commercial', w: 72, h: 72, draw: 'market', roof: '#b84a3a', style: 'cloth', icon: 'shop' },
    general_store: { name: 'General Store', cat: 'commercial', w: 30, h: 24, draw: 'gable', roof: '#7a6040', style: 'wood', icon: 'knapsack' },
    stables: { name: 'Stables', cat: 'commercial', w: 54, h: 26, draw: 'stables', roof: '#8a6a40', style: 'wood', icon: 'horse-head' },
    bakery: { name: 'Bakery', cat: 'commercial', w: 26, h: 22, draw: 'gable', roof: '#b07a45', style: 'tile', icon: 'bread', chimney: true },
    trading_post: { name: 'Trading Post', cat: 'commercial', w: 40, h: 30, draw: 'trading', roof: '#6d5a3a', style: 'wood', icon: 'coins' },
    barracks: { name: 'Barracks', cat: 'military', w: 72, h: 28, draw: 'gable', roof: '#5b4d44', style: 'slate', icon: 'barracks-tent' },
    guard_tower: { name: 'Guard Tower', cat: 'military', w: 20, h: 20, draw: 'tower', roof: '#6a6f78', style: 'stone', icon: 'watchtower' },
    wall_section: { name: 'Castle Wall Section', cat: 'military', w: 70, h: 10, draw: 'wallseg', roof: '#8a857b', style: 'stone', icon: 'stone-wall' },
    gate: { name: 'Gatehouse', cat: 'military', w: 44, h: 24, draw: 'gate', roof: '#7a7468', style: 'stone', icon: 'gate' },
    fortress: { name: 'Fortress', cat: 'military', w: 120, h: 120, draw: 'fortress', roof: '#6b6a66', style: 'stone', icon: 'military-fort' },
    training_ground: { name: 'Training Grounds', cat: 'military', w: 84, h: 60, draw: 'training', roof: '#cdb27f', style: 'sand', icon: 'archery-target' },
    temple: { name: 'Temple', cat: 'religious', w: 54, h: 84, draw: 'temple', roof: '#6f7c8c', style: 'slate', icon: 'church' },
    shrine: { name: 'Shrine', cat: 'religious', w: 14, h: 14, draw: 'shrine', roof: '#9c968a', style: 'stone', icon: 'rune-stone' },
    wizard_tower: { name: 'Wizard Tower', cat: 'religious', w: 28, h: 28, draw: 'wtower', roof: '#4b3c7a', style: 'slate', icon: 'wizard-staff' },
    magic_academy: { name: 'Magical Academy', cat: 'religious', w: 96, h: 72, draw: 'academy', roof: '#3f4f7d', style: 'slate', icon: 'spell-book' },
    ancient_ruins: { name: 'Ancient Ruins', cat: 'religious', w: 54, h: 44, draw: 'ruins', roof: '#a49d8e', style: 'stone', icon: 'ancient-ruins' },
    bridge: { name: 'Bridge', cat: 'infrastructure', w: 22, h: 56, draw: 'bridge', roof: '#8c6a46', style: 'wood', icon: 'stone-bridge' },
    ford: { name: 'Ford', cat: 'infrastructure', w: 20, h: 44, draw: 'ford', roof: '#8f877a', style: 'stone', icon: 'boot-prints' },
    well: { name: 'Well', cat: 'infrastructure', w: 10, h: 10, draw: 'well', roof: '#8a8478', style: 'stone', icon: 'well' },
    town_square: { name: 'Town Square', cat: 'infrastructure', w: 96, h: 96, draw: 'square', roof: '#c8bca4', style: 'cobble', icon: 'fountain' },
    farm: { name: 'Farm Fields', cat: 'infrastructure', w: 130, h: 84, draw: 'farm', roof: '#c7b260', style: 'field', icon: 'wheat' },
    windmill: { name: 'Windmill', cat: 'infrastructure', w: 26, h: 26, draw: 'windmill', roof: '#9a6a42', style: 'wood', icon: 'windmill' },
    jetty: { name: 'Small Jetty', cat: 'infrastructure', w: 10, h: 30, draw: 'dock', roof: '#8a6a48', style: 'wood', icon: 'wooden-pier' },
    dock: { name: 'Dock', cat: 'infrastructure', w: 18, h: 64, draw: 'dock', roof: '#8a6a48', style: 'wood', icon: 'wooden-pier' },
    long_pier: { name: 'Long Pier', cat: 'infrastructure', w: 24, h: 120, draw: 'dock', roof: '#8a6a48', style: 'wood', icon: 'wooden-pier' },
    harbour: { name: 'Harbour', cat: 'infrastructure', w: 110, h: 64, draw: 'harbour', roof: '#7e6448', style: 'wood', icon: 'harbor-dock' },
    lighthouse: { name: 'Lighthouse', cat: 'infrastructure', w: 28, h: 28, draw: 'lighthouse', roof: '#b03a2e', style: 'stone', icon: 'lighthouse' },
    mine: { name: 'Mine Entrance', cat: 'infrastructure', w: 26, h: 20, draw: 'mine', roof: '#6d6256', style: 'stone', icon: 'mine-wagon' },
  };
  // lighthouse shapes and looks: [name, tower, stripes/trim, cap]. postcard/models.js keeps its own copy (it runs in a worker)
  MA.LIGHTHOUSE = { shapes: { round: 'Round tower', ancient: 'Ancient (stepped, open fire)', square: 'Square stone keep', wooden: 'Wooden beacon tower' }, looks: { red: ['Red and white', '#f1e9d8', '#b03a2e', '#8a2f26'], black: ['Black and white', '#f1ece2', '#26262a', '#26262a'], white: ['Whitewashed', '#f4f1ea', '#f4f1ea', '#3d4650'], sandstone: ['Sandstone', '#dcc292', '#c4a26c', '#9c7a4a'], grey: ['Grey stone', '#a19d94', '#8a867e', '#5d5a55'], timber: ['Weathered timber', '#8a6a48', '#5e4630', '#4a3a2a'] }, own: { round: 'red', ancient: 'sandstone', square: 'grey', wooden: 'timber' },
    shape: (b) => (MA.LIGHTHOUSE.shapes[b.shape] ? b.shape : 'round'), finish: (b) => (MA.LIGHTHOUSE.looks[b.finish] ? b.finish : MA.LIGHTHOUSE.own[MA.LIGHTHOUSE.shape(b)]),
    colours: (b) => { const L = MA.LIGHTHOUSE.looks[MA.LIGHTHOUSE.finish(b)]; return { main: b.wallColor || L[1], band: b.color || L[2], cap: b.color || L[3] }; },
    fire: (b) => ['ancient', 'wooden'].includes(MA.LIGHTHOUSE.shape(b)) };
  MA.NO_INTERIOR = ['farm', 'bridge', 'ford', 'dock', 'jetty', 'long_pier', 'well', 'wall_section', 'town_square', 'training_ground'];
  MA.ROOF_STYLES = { thatch: 'Thatch', wood: 'Wooden shingles', slate: 'Slate', tile: 'Clay tiles', stone: 'Stone', cloth: 'Cloth awnings', sand: 'Sand', cobble: 'Cobbles', field: 'Field', ruined: 'Ruined' };

  MA.DECOR = {
    oak_tree: { name: 'Oak Tree', w: 22, h: 22, icon: 'fruit-tree' },
    pine_tree: { name: 'Pine Tree', w: 16, h: 16, icon: 'pine-tree' },
    fruit_tree: { name: 'Orchard Tree', w: 14, h: 14, icon: 'fruit-tree' },
    bush: { name: 'Bush', w: 8, h: 8, icon: 'berry-bush' },
    rock: { name: 'Rocks', w: 7, h: 6, icon: 'rock' },
    boulder: { name: 'Boulder', w: 14, h: 12, icon: 'stone-pile' },
    flowers: { name: 'Flower Bed', w: 10, h: 6, icon: 'flowers' },
    crops: { name: 'Crop Patch', w: 34, h: 22, icon: 'wheat' },
    haybale: { name: 'Hay Bale', w: 6, h: 6, icon: 'field' },
    crates: { name: 'Crates', w: 7, h: 7, icon: 'wooden-crate' },
    barrels: { name: 'Barrels', w: 7, h: 7, icon: 'barrel' },
    cart: { name: 'Cart', w: 12, h: 6, icon: 'mine-wagon' },
    tent: { name: 'Tent', w: 16, h: 14, icon: 'camping-tent' },
    campfire: { name: 'Campfire', w: 6, h: 6, icon: 'campfire' },
    statue: { name: 'Statue', w: 9, h: 9, icon: 'meeple' },
    fountain: { name: 'Fountain', w: 20, h: 20, icon: 'fountain' },
    grave: { name: 'Gravestone', w: 4, h: 7, icon: 'tombstone' },
    signpost: { name: 'Signpost', w: 5, h: 5, icon: 'wooden-sign' },
    lamppost: { name: 'Lamp Post', w: 4, h: 4, icon: 'lantern' },
    boat: { name: 'Boat', w: 26, h: 9, icon: 'fishing-boat' },
    banner: { name: 'Banner', w: 5, h: 5, icon: 'knight-banner' },
    market_stall: { name: 'Market Stall', w: 12, h: 9, icon: 'shop' },
    produce: { name: 'Baskets & Sacks', w: 7, h: 6, icon: 'wheat' },
    animal_pen: { name: 'Livestock Pen', w: 22, h: 16, icon: 'sheep' },
  };

  MA.POIS = {
    poi: { name: 'Point of Interest', icon: 'sparkles', color: '#c9a227' },
    quest: { name: 'Quest Hook', icon: 'scroll-unfurled', color: '#2f6fb0' },
    danger: { name: 'Danger', icon: 'skull-crossed-bones', color: '#a82828' },
    treasure: { name: 'Treasure', icon: 'open-treasure-chest', color: '#b8860b' },
    secret: { name: 'Secret Passage', icon: 'secret-door', color: '#5b3d8a' },
    hidden: { name: 'Hidden Location', icon: 'hidden', color: '#444', hidden: true },
  };

  // Line features in towns. width in feet.
  MA.TOWN_LINES = {
    road_main: { name: 'Main Road (cobbled)', width: 20, icon: 'stone-path', group: 'roads' },
    road: { name: 'Dirt Road', width: 13, icon: 'road', group: 'roads' },
    path: { name: 'Footpath', width: 6, icon: 'stone-path', group: 'roads' },
    canal: { name: 'Canal', width: 16, icon: 'waves', group: 'water' },
    river: { name: 'River', width: 34, icon: 'waves', group: 'water' },
    stream: { name: 'Stream', width: 12, icon: 'wave-crest', group: 'water' },
    castle_wall: { name: 'Castle Wall', width: 12, icon: 'stone-wall', group: 'walls' },
    stone_wall: { name: 'Defensive Wall', width: 7, icon: 'spiked-wall', group: 'walls' },
    palisade: { name: 'Palisade', width: 5, icon: 'palisade', group: 'walls' },
    fence: { name: 'Fence', width: 1.6, icon: 'palisade', group: 'walls' },
    hedge: { name: 'Hedge', width: 5, icon: 'berry-bush', group: 'walls' },
  };
  MA.DISTRICT_COLORS = ['#c0504d', '#4f81bd', '#9bbb59', '#8064a2', '#f79646', '#4bacc6', '#c9a227', '#7f6a4f'];

  // ---------------- INTERIOR ----------------
  MA.FURNITURE = {
    table: { name: 'Table', w: 6, h: 3, color: '#8b5e34' }, round_table: { name: 'Round Table', w: 5, h: 5, color: '#8b5e34' },
    chair: { name: 'Chair', w: 2, h: 2, color: '#7a5230' }, stool: { name: 'Stool', w: 1.6, h: 1.6, color: '#7a5230' },
    bench: { name: 'Bench', w: 6, h: 1.6, color: '#7a5230' }, bed: { name: 'Bed', w: 3.5, h: 7, color: '#a83c3c' },
    double_bed: { name: 'Double Bed', w: 6, h: 7, color: '#3c5ca8' }, bunk: { name: 'Bunk Bed', w: 3.5, h: 7, color: '#6b6b4a' },
    chest: { name: 'Chest', w: 3, h: 2, color: '#6e4a26' }, barrel: { name: 'Barrel', w: 2.6, h: 2.6, color: '#8a6038' },
    crate: { name: 'Crate', w: 3, h: 3, color: '#a07a48' }, bookshelf: { name: 'Bookshelf', w: 6, h: 1.6, color: '#5e3d22' },
    wardrobe: { name: 'Wardrobe', w: 4, h: 2, color: '#5e3d22' }, fireplace: { name: 'Fireplace', w: 6, h: 3, color: '#777068' },
    bar: { name: 'Bar Counter', w: 14, h: 3, color: '#6b4226' }, oven: { name: 'Oven / Hearth', w: 5, h: 4, color: '#8a6a5a' },
    anvil: { name: 'Anvil', w: 3, h: 1.6, color: '#4a4a4a' }, forge: { name: 'Forge', w: 6, h: 5, color: '#5a4a44' },
    altar: { name: 'Altar', w: 6, h: 3, color: '#d8d0bc' }, throne: { name: 'Throne', w: 4, h: 4, color: '#b8902a' },
    rug: { name: 'Rug', w: 9, h: 6, color: '#8c2f2f' }, stairs_up: { name: 'Stairs Up', w: 4, h: 10, color: '#9a7a52' },
    stairs_down: { name: 'Stairs Down', w: 4, h: 10, color: '#6a5236' }, door: { name: 'Door', w: 4, h: 1.2, color: '#6b4423' },
    window: { name: 'Window', w: 4, h: 1, color: '#9fc3d6' }, cauldron: { name: 'Cauldron', w: 3, h: 3, color: '#2f2f2f' },
    desk: { name: 'Desk', w: 5, h: 2.6, color: '#6e4a2a' }, weapon_rack: { name: 'Weapon Rack', w: 5, h: 1.4, color: '#5a4630' },
    statue: { name: 'Statue', w: 3, h: 3, color: '#b9b4a8' }, plant: { name: 'Potted Plant', w: 2, h: 2, color: '#4f8a3a' },
    candelabra: { name: 'Candelabra', w: 1.6, h: 1.6, color: '#c9a227' }, pillar: { name: 'Pillar', w: 2.4, h: 2.4, color: '#a8a296' },
    trapdoor: { name: 'Trapdoor', w: 3, h: 3, color: '#6b4a2a' }, bathtub: { name: 'Bathtub', w: 3, h: 6, color: '#b0a890' },
    shelves: { name: 'Shelves', w: 6, h: 2, color: '#7a5a3a' }, workbench: { name: 'Workbench', w: 6, h: 3, color: '#8a6a44' },
  };
  MA.NPC_ICONS = { meeple: 'Commoner', 'dwarf-face': 'Dwarf', 'woman-elf-face': 'Elf', 'monk-face': 'Priest / Monk', 'black-knight-helm': 'Guard / Knight', 'old-king': 'Noble', bandit: 'Rogue', 'wizard-face': 'Wizard', 'hooded-figure': 'Mysterious Stranger', cowled: 'Cultist', 'goblin-head': 'Goblin', skeleton: 'Undead' };
  MA.ITEM_ICONS = { 'open-treasure-chest': 'Treasure', gems: 'Gems', ring: 'Ring', 'coins-pile': 'Coins', 'spell-book': 'Spellbook', 'crystal-ball': 'Crystal Ball', key: 'Key', 'battle-axe': 'Weapon', 'bow-arrow': 'Bow', 'tied-scroll': 'Scroll / Letter', apothecary: 'Potion', knapsack: 'Supplies' };
  MA.INTERIOR_LINES = { iwall: { name: 'Interior Wall', width: 1, icon: 'stone-wall', group: 'walls' } };
})(window.MA);
