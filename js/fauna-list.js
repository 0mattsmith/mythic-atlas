/* D&D Map Builder - the animals that come with the app. Plain data: fauna.js runs them, fauna-ui.js shows and edits them.

   MA.FAUNA.groups   { key: { name, icon, farm?: 1 } }     cattle, bears, sharks...
   MA.FAUNA.kinds    { key: kind }   the breeds of farm animals and the kinds of wild ones
     kind   { group, one, many, icon?, color?, about, odds: 0 none | 1 rare | 2 some | 3 common, dnd?: 1 (not a real animal) }
     wild   + { word: 'pack' | 'herd'..., size: [least, most], miles (how far it roams), eats: 'meat' | 'plants' | 'both' | 'fish',
                danger: 0-3, land: { terrain: weight }, water: { sea | coast | lake | river: weight }, crops?: 1 (raids fields),
                stock?: 0 | 1 (takes livestock; by itself 1 for meat eaters that are dangerous), prey?: groups it hunts,
                sleeps?: 1 (all winter), mud?: [how it likes swamp water, marsh water], life?: the drawing of water.js it goes with, job?: 'portrait|Role' of the Lore manager }
     farm   + { herd: [least, most] on one farm, food (what one animal gives, a cow is 1), land: { terrain: weight }, grow (share a day) }
   Kinds the user made, and what they changed about these, are saved as world.fauna.defs[key] in the same shape. */
'use strict';
(function (MA) {
  const groups = {
    // on the farm
    cattle: { name: 'Cattle', icon: 'cow', farm: 1 }, sheep: { name: 'Sheep', icon: 'sheep', farm: 1 }, goats: { name: 'Goats', icon: 'goat', farm: 1 }, pigs: { name: 'Pigs', icon: 'pig', farm: 1 },
    horses: { name: 'Horses', icon: 'horse-head', farm: 1 }, donkeys: { name: 'Donkeys & mules', icon: 'donkey', farm: 1 }, camels: { name: 'Camels', icon: 'camel', farm: 1, like: 'donkeys' }, chickens: { name: 'Chickens', icon: 'chicken', farm: 1 }, turkeys: { name: 'Turkeys', icon: 'rooster', farm: 1, like: 'chickens' }, waterfowl: { name: 'Ducks & geese', icon: 'goose', farm: 1 },
    dogs: { name: 'Dogs', icon: 'hound', farm: 1 }, cats: { name: 'Cats', icon: 'cat', farm: 1 },
    // on land
    bears: { name: 'Bears', icon: 'bear-head' }, wolves: { name: 'Wolves', icon: 'wolf-head' }, bigcats: { name: 'Big cats', icon: 'lion' }, foxes: { name: 'Foxes', icon: 'fox-head' }, deer: { name: 'Deer', icon: 'deer' }, boars: { name: 'Boar', icon: 'boar' },
    grazers: { name: 'Wild herds', icon: 'bison' }, giants: { name: 'Elephants, rhinos & hippos', icon: 'mammoth' }, small: { name: 'Small animals', icon: 'rabbit' }, banks: { name: 'Otters & beavers', icon: 'beaver' }, birds: { name: 'Birds', icon: 'eagle-head' },
    reptiles: { name: 'Snakes & reptiles', icon: 'snake' }, crawlers: { name: 'Spiders & insects', icon: 'spider-alt' }, wonders: { name: 'Winged & strange beasts', icon: 'griffin-symbol' },
    // in the water
    fish: { name: 'Fish', icon: 'double-fish' }, sharks: { name: 'Sharks', icon: 'shark-jaws' }, whales: { name: 'Whales & dolphins', icon: 'sperm-whale' }, seals: { name: 'Seals', icon: 'juggling-seal' }, deep: { name: 'Shellfish & sea creatures', icon: 'octopus' },
  };
  const kinds = {}, land = (t) => { const o = {}; for (const q of t.split(' ')) { const [k, v] = q.split(':'); o[k] = v ? +v : 1; } return o; };
  const farm = (group, word, base, list) => { for (const [key, one, many, on, odds, about, more] of list) kinds[key] = Object.assign({ group, word, one, many, about, odds, land: land(on) }, base, more); };
  const wild = (group, word, base, list) => { for (const [key, one, many, on, odds, size, about, more] of list) { const k = kinds[key] = Object.assign({ group, word, one, many, about, odds, size }, base, more); if (group === 'fish' || group === 'sharks' || group === 'whales' || group === 'deep') k.water = land(on); else k.land = land(on); } };

  // ---------------------------------------------------------------- livestock and house animals: breeds
  farm('cattle', 'herd', { herd: [8, 28], food: 1, grow: 0.004 }, [
    ['cattle-red', 'red cow', 'red cattle', 'grass plains farmland:1.5 valley', 3, 'The cow on every farm: milk, butter and beef.', { color: '#8a4a2c' }],
    ['cattle-highland', 'highland cow', 'highland cattle', 'hills:2 mountains tundra snow cliffs', 3, 'Shaggy and wide-horned. Stays out in any weather.', { color: '#a8622c', icon: 'bull' }],
    ['cattle-longhorn', 'longhorn', 'longhorns', 'plains:1.5 grass desert', 2, 'Tough beef cattle that walk for weeks to market.', { color: '#7a5a3a', icon: 'bull' }],
    ['cattle-white', 'white park cow', 'white park cattle', 'valley ancient forest', 1, 'White with dark ears. Druids and nobles like them.', { color: '#8d8578' }],
    ['cattle-buffalo', 'water buffalo', 'water buffalo', 'swamp:2 marsh:2', 3, 'At home in mud up to its shoulders.', { color: '#4a4440', icon: 'buffalo-head' }],
    ['cattle-rothe', 'rothé', 'rothé', 'mountains:0.4 volcanic', 1, 'Shaggy little oxen that dwarves and drow keep underground.', { color: '#5a4a5c', icon: 'buffalo-head', dnd: 1, folk: 'dwarven' }] ]);
  farm('sheep', 'flock', { herd: [18, 80], food: 0.18, grow: 0.006 }, [
    ['sheep-blackface', 'blackface sheep', 'blackface sheep', 'hills:2 mountains tundra cliffs', 3, 'Hardy hill sheep with coarse wool.', { color: '#4c4640' }],
    ['sheep-longwool', 'longwool sheep', 'longwool sheep', 'valley farmland grass', 3, 'Heavy fleeces that make a wool town rich.', { color: '#8c7b5c' }],
    ['sheep-merino', 'fine-wool sheep', 'fine-wool sheep', 'plains desert:0.6', 2, 'Small, with the softest wool there is.', { color: '#a08c68' }],
    ['sheep-horned', 'four-horned sheep', 'four-horned sheep', 'hills beach cliffs', 1, 'Speckled, with four horns. Some call them unlucky.', { color: '#5c4636', icon: 'ram' }] ]);
  farm('goats', 'herd', { herd: [8, 36], food: 0.2, grow: 0.007 }, [
    ['goat-dairy', 'dairy goat', 'dairy goats', 'hills grass valley', 3, 'Milk and cheese from very little grass.', { color: '#7c6a54' }],
    ['goat-mountain', 'mountain goat', 'mountain goats', 'mountains:2 cliffs:2 hills snow', 3, 'Kept where nothing else can stand up.', { color: '#8b8374', icon: 'ram-profile' }],
    ['goat-silk', 'silk goat', 'silk goats', 'desert tundra:0.7 dunes', 1, 'Combed once a year for wool as fine as silk.', { color: '#a58a62' }] ]);
  farm('pigs', 'drove', { herd: [5, 20], food: 0.5, grow: 0.01 }, [
    ['pig-spotted', 'spotted pig', 'spotted pigs', 'farmland grass valley plains', 3, 'Fattened on windfall apples and scraps.', { color: '#a0665a' }],
    ['pig-saddleback', 'saddleback', 'saddlebacks', 'forest farmland marsh', 2, 'Black with a white belt.', { color: '#4a4040' }],
    ['pig-woolly', 'woolly pig', 'woolly pigs', 'forest ancient hills tundra', 2, 'A curly coat, and the best ham in the realm.', { color: '#8a6a48' }] ]);
  farm('horses', 'herd', { herd: [2, 10], food: 0, grow: 0.002 }, [
    ['horse-draught', 'draught horse', 'draught horses', 'farmland:1.5 plains valley', 3, 'Pulls ploughs, wagons and barges.', { color: '#5e4330' }],
    ['horse-riding', 'riding horse', 'riding horses', 'grass plains:1.5 desert:0.6', 3, 'Quick, willing and everywhere on the roads.', { color: '#7d4e2e' }],
    ['horse-war', 'warhorse', 'warhorses', 'grass:0.3 plains:0.3', 1, 'Bred for knights, and worth more than a house.', { color: '#2f2a2a' }],
    ['horse-pony', 'pony', 'ponies', 'hills:1.5 mountains tundra', 2, 'Small, stubborn and never tired. Halflings and dwarves ride them.', { color: '#8a6a4a' }],
    ['axe-beak', 'axe beak', 'axe beaks', 'tundra snow desert:0.4', 1, 'A tall running bird with a beak like a wedge. Some people ride them.', { color: '#54606c', icon: 'dinosaur-rex', dnd: 1 }] ]);
  farm('donkeys', 'string', { herd: [2, 9], food: 0, grow: 0.002 }, [
    ['donkey', 'donkey', 'donkeys', 'hills grass valley plains farmland', 3, 'Carries sacks to the mill.', { color: '#6e675f' }],
    ['mule', 'mule', 'mules', 'mountains:1.5 hills cliffs', 2, 'Surer on a mountain path than its driver.', { color: '#5a4638' }] ]);
  farm('camels', 'string', { herd: [2, 9], food: 0, grow: 0.002 }, [
    ['camel-one', 'dromedary', 'dromedaries', 'desert:3 dunes:3', 3, 'One hump. Crosses a desert between two wells.', { color: '#a88250', icon: 'camel' }],
    ['camel-two', 'two-humped camel', 'two-humped camels', 'desert tundra:0.8', 1, 'Two humps and a winter coat, for cold deserts.', { color: '#7a5a38', icon: 'camel-head' }] ]);
  farm('chickens', 'flock', { herd: [12, 50], food: 0.03, grow: 0.03, bird: 1 }, [
    ['hen-brown', 'brown hen', 'brown hens', 'grass plains farmland valley hills forest desert', 3, 'An egg nearly every day.', { color: '#8a5230' }],
    ['hen-white', 'white hen', 'white hens', 'farmland valley grass beach', 2, 'Lays well and panics easily.', { color: '#8f8676' }],
    ['hen-black', 'black game fowl', 'black game fowl', 'forest hills ancient swamp', 1, 'Fierce cocks that see off foxes.', { color: '#2c2a30', icon: 'rooster' }] ]);
  farm('turkeys', 'flock', { herd: [8, 30], food: 0.08, grow: 0.02, bird: 1 }, [
    ['turkey-bronze', 'bronze turkey', 'bronze turkeys', 'forest:1.5 grass plains farmland valley hills', 3, 'Struts like a duke, and tastes better.', { color: '#5a3a26' }],
    ['turkey-white', 'white turkey', 'white turkeys', 'farmland valley grass', 2, 'Raised for midwinter feasts.', { color: '#a39a88' }] ]);
  farm('waterfowl', 'flock', { herd: [6, 26], food: 0.05, grow: 0.025, bird: 1 }, [
    ['duck-white', 'white duck', 'white ducks', 'marsh:2 swamp:1.5 beach valley', 3, 'Eats slugs, gives eggs and feathers.', { color: '#8b8576', icon: 'duck' }],
    ['goose-grey', 'grey goose', 'grey geese', 'grass marsh valley farmland', 3, 'Better than any watchdog.', { color: '#66645e' }] ]);
  farm('dogs', 'pack', { herd: [1, 3], food: 0, grow: 0.01, guard: 1 }, [
    ['dog-sheep', 'sheepdog', 'sheepdogs', 'hills:2 grass plains valley tundra', 3, 'Runs a flock by itself. Keeps foxes away.', { color: '#33302e', icon: 'sitting-dog' }],
    ['dog-hound', 'hound', 'hounds', 'forest:2 ancient plains', 2, 'Hunts by scent, in a pack.', { color: '#8a5c34' }],
    ['dog-mastiff', 'mastiff', 'mastiffs', 'mountains:2 hills snow cliffs volcanic', 2, 'Big enough to face a wolf. Small folk ride them.', { color: '#8a7048', guard: 2 }],
    ['dog-terrier', 'terrier', 'terriers', 'farmland marsh beach swamp desert', 2, 'Death to rats.', { color: '#7c6248', icon: 'sniffing-dog' }],
    ['dog-blink', 'blink dog', 'blink dogs', 'ancient:0.4', 0, 'Vanishes, and appears behind whatever it was chasing.', { color: '#a8822c', dnd: 1, guard: 2 }] ]);
  farm('cats', 'clowder', { herd: [1, 5], food: 0, grow: 0.02 }, [
    ['cat-barn', 'barn cat', 'barn cats', 'grass plains farmland valley hills forest beach marsh swamp desert', 3, 'Works nights.', { color: '#5a5048' }],
    ['cat-long', 'longhaired cat', 'longhaired cats', 'snow tundra mountains hills', 2, 'A cat built for snow.', { color: '#8a6e50' }],
    ['cat-tressym', 'tressym', 'tressym', 'ancient:0.4', 0, 'A clever cat with wings. Wizards adore them.', { color: '#6a4a8a', icon: 'feathered-wing', dnd: 1 }] ]);

  // ---------------------------------------------------------------- wild animals: kinds
  wild('bears', 'group', { miles: 14, eats: 'both', danger: 2, stock: 1, sleeps: 1, prey: 'deer boars fish' }, [
    ['bear-brown', 'brown bear', 'brown bears', 'forest:2 ancient hills valley:0.4', 3, [1, 3], 'Fishes for salmon, robs beehives, and leaves you alone if you leave it alone.', { color: '#6b4326' }],
    ['bear-black', 'black bear', 'black bears', 'forest:2 ancient:1.5 swamp:0.5', 2, [1, 3], 'Smaller, shy, and a very good climber.', { color: '#2b2726', danger: 1, crops: 1, icon: 'bear-face' }],
    ['bear-polar', 'polar bear', 'polar bears', 'snow:3 tundra', 3, [1, 2], 'Hunts seals on the ice, and anything else that moves.', { color: '#7d8894', icon: 'polar-bear', sleeps: 0, danger: 3, miles: 30, eats: 'meat', prey: 'seals deer' }],
    ['bear-cave', 'cave bear', 'cave bears', 'mountains:2 hills cliffs', 1, [1, 2], 'Half as big again as a brown bear, and older than the mountain roads.', { color: '#4c382c', danger: 3, job: 'bear-head|Cave bear' }],
    ['bear-owl', 'owlbear', 'owlbears', 'ancient:2 forest', 1, [1, 3], 'The body of a bear, the head of an owl, and the temper of neither.', { color: '#5c4a38', danger: 3, crops: 1, sleeps: 0, dnd: 1, job: 'bear-head|Owlbear' }] ]);
  wild('wolves', 'pack', { miles: 26, eats: 'meat', danger: 2, prey: 'deer grazers boars small' }, [
    ['wolf-grey', 'grey wolf', 'grey wolves', 'forest:2 ancient hills tundra mountains grass:0.4', 3, [5, 12], 'A family that hunts together. Takes sheep in a hard winter.', { color: '#565452', job: 'wolf-head|Wolf pack' }],
    ['wolf-winter', 'winter wolf', 'winter wolves', 'snow:3 tundra', 1, [3, 7], 'White, as clever as a man, with breath like a blizzard.', { color: '#6d8297', icon: 'wolf-howl', danger: 3, dnd: 1 }],
    ['wolf-dire', 'dire wolf', 'dire wolves', 'ancient forest tundra hills:0.5', 1, [3, 8], 'A wolf the size of a pony.', { color: '#2f2b2b', icon: 'direwolf', danger: 3, job: 'wolf-head|Dire wolf' }],
    ['worg', 'worg', 'worgs', 'hills:1.5 mountains swamp:0.6 volcanic', 1, [3, 9], 'Speaks, plots, and carries goblins on its back when it suits it.', { color: '#4a2f2a', icon: 'direwolf', danger: 3, dnd: 1, people: 'goblin' }],
    ['jackal', 'jackal', 'jackals', 'desert:2 dunes plains:0.4', 3, [3, 8], 'Follows caravans and lions, and lives on what they leave.', { color: '#a07c4a', danger: 1, icon: 'wolf-howl', prey: 'small' }] ]);
  wild('bigcats', 'pride', { miles: 18, eats: 'meat', danger: 2, prey: 'deer grazers boars small' }, [
    ['lynx', 'lynx', 'lynxes', 'forest ancient mountains tundra:0.5', 2, [1, 3], 'Tufted ears and no sound at all.', { color: '#8c744c', icon: 'lynx-head', danger: 1, prey: 'small deer' }],
    ['lion', 'lion', 'lions', 'plains:1.5 desert', 2, [4, 12], 'Rules the open plains from the shade of a tree.', { color: '#a87c34', danger: 3 }],
    ['tiger', 'tiger', 'tigers', 'swamp:1.5 ancient:0.6', 1, [1, 2], 'Swims, waits, and is seldom seen twice.', { color: '#b0622a', icon: 'tiger-head', danger: 3 }],
    ['panther', 'panther', 'panthers', 'ancient hills:0.4 mountains:0.5', 1, [1, 2], 'A shadow with teeth.', { color: '#26242a', icon: 'feline' }],
    ['cat-sabre', 'sabre-toothed tiger', 'sabre-toothed tigers', 'tundra snow:0.6 hills:0.3', 1, [1, 3], 'Teeth as long as a dagger.', { color: '#8c6a40', icon: 'saber-toothed-cat-head', danger: 3 }],
    ['cat-displacer', 'displacer beast', 'displacer beasts', 'ancient:0.8 swamp:0.4', 1, [1, 4], 'Six legs, two tentacles, and never quite where you see it.', { color: '#34406a', icon: 'feline', danger: 3, dnd: 1 }] ]);
  wild('foxes', 'skulk', { miles: 6, eats: 'both', danger: 0, stock: 1, prey: 'small' }, [
    ['fox-red', 'red fox', 'red foxes', 'forest farmland grass hills valley', 3, [1, 5], 'Knows every hen house for miles.', { color: '#a8501f' }],
    ['fox-arctic', 'arctic fox', 'arctic foxes', 'snow:2 tundra:2', 3, [1, 5], 'White in winter, brown in summer.', { color: '#7e8a94', icon: 'fox' }] ]);
  wild('deer', 'herd', { miles: 12, eats: 'plants', danger: 0 }, [
    ['deer-red', 'red deer', 'red deer', 'forest:2 hills ancient valley grass:0.4', 3, [12, 60], 'The stag on half the coats of arms in the world.', { color: '#84512c', icon: 'stag-head', crops: 1 }],
    ['deer-roe', 'roe deer', 'roe deer', 'forest farmland grass valley', 3, [3, 14], 'Small and quick, at the edge of the wood at dusk.', { color: '#9a6a3a', crops: 1 }],
    ['moose', 'moose', 'moose', 'marsh swamp:0.4 tundra forest:0.4', 2, [1, 6], 'Taller than a horse, and not in a good mood.', { color: '#4e3a2c', icon: 'stag-head', danger: 1 }],
    ['reindeer', 'reindeer', 'reindeer', 'tundra:3 snow:1.5', 3, [40, 300], 'Great herds that never stay anywhere long.', { color: '#75675a', icon: 'deer-head', miles: 40 }],
    ['elk-giant', 'giant elk', 'giant elk', 'ancient:1.2 valley:0.4', 1, [2, 9], 'Antlers wider than a cart. Elves say they speak.', { color: '#5c4a2a', icon: 'stag-head', danger: 1, dnd: 1 }] ]);
  wild('boars', 'sounder', { miles: 8, eats: 'both', danger: 1, stock: 0, crops: 1 }, [
    ['boar', 'wild boar', 'wild boar', 'forest:2 ancient marsh swamp:0.6', 3, [5, 20], 'Ploughs up a turnip field in one night.', { color: '#4b3b32' }],
    ['boar-giant', 'giant boar', 'giant boar', 'ancient hills:0.4', 1, [1, 4], 'Orcs try to ride them. Most try once.', { color: '#3a2c2a', danger: 3, dnd: 1 }] ]);
  wild('grazers', 'herd', { miles: 24, eats: 'plants', danger: 0 }, [
    ['bison', 'bison', 'bison', 'plains:2 grass', 3, [40, 400], 'The ground shakes before you see them.', { color: '#4f382a', danger: 1 }],
    ['aurochs', 'aurochs', 'aurochs', 'grass forest:0.4 valley', 1, [8, 30], 'The wild cattle that all others come from, and twice as angry.', { color: '#3f2d25', icon: 'bull', danger: 2 }],
    ['horse-wild', 'wild horse', 'wild horses', 'plains:1.5 grass:1.5 desert:0.3', 2, [8, 40], 'Belongs to nobody, whatever the rancher says.', { color: '#74492c', icon: 'horse-head' }],
    ['ibex', 'ibex', 'ibex', 'mountains:2 cliffs:2', 3, [6, 30], 'Walks up walls.', { color: '#74634e', icon: 'ram-profile', miles: 8 }],
    ['gazelle', 'gazelle', 'gazelles', 'desert:2 dunes:0.6 plains:0.4', 3, [15, 80], 'Hard to catch, and it knows it.', { color: '#a67c48', icon: 'deer-head' }],
    ['camel-wild', 'wild camel', 'wild camels', 'dunes:1.5 desert', 1, [4, 20], 'Finds water where there is none.', { color: '#a0804e', icon: 'camel' }],
    ['catoblepas', 'catoblepas', 'catoblepases', 'swamp:0.8 marsh:0.5', 1, [1, 2], 'A neck too weak for its head, which is lucky, because its look can kill. You smell it first.', { color: '#4f5236', icon: 'buffalo-head', danger: 3, dnd: 1, word: 'pair', miles: 6, mud: [0.4, 0.4] }] ]);
  wild('giants', 'herd', { miles: 30, eats: 'plants', danger: 2 }, [
    ['elephant', 'elephant', 'elephants', 'plains:0.8 desert:0.4', 1, [5, 24], 'Remembers the way to every water hole.', { color: '#625f5e', icon: 'elephant' }],
    ['mammoth', 'mammoth', 'mammoths', 'tundra:1.5 snow', 2, [5, 20], 'A hill with tusks. Frost giants keep them.', { color: '#5a3f2c' }],
    ['rhino', 'rhinoceros', 'rhinoceroses', 'plains:0.5 swamp:0.3', 1, [1, 5], 'Sees badly. Charges anyway.', { color: '#6a665f', icon: 'rhinoceros-horn' }],
    ['hippo', 'hippopotamus', 'hippopotamuses', 'plains:0.7 grass:0.2 marsh swamp:0.8', 2, [5, 25], 'Two ears and two eyes on the water. The rest of it is under your boat. Lives by the water.', { color: '#6d5a5c', icon: 'hippo', danger: 3, near: 1, miles: 5, word: 'bloat', crops: 1, mud: [1, 1.5] }] ]);
  wild('small', 'colony', { miles: 3, eats: 'plants', danger: 0 }, [
    ['rabbit', 'rabbit', 'rabbits', 'grass:2 farmland valley hills beach:0.4', 3, [30, 150], 'There were two of them last year.', { color: '#7a6852', crops: 1 }],
    ['hare-snow', 'snow hare', 'snow hares', 'snow tundra:2', 3, [8, 40], 'Feet like snowshoes.', { color: '#7c8791', icon: 'rabbit-head' }],
    ['squirrel', 'squirrel', 'squirrels', 'forest ancient', 3, [20, 80], 'Plants more oaks than any forester.', { color: '#a0522a' }],
    ['hedgehog', 'hedgehog', 'hedgehogs', 'farmland forest:0.5 valley', 2, [5, 20], 'Every gardener\'s friend.', { color: '#6a5644' }],
    ['badger', 'badger', 'badgers', 'forest hills valley', 2, [3, 12], 'Digs halls that pass from mother to daughter for centuries.', { color: '#3c3a3a', eats: 'both', word: 'clan', stock: 0 }],
    ['badger-giant', 'giant badger', 'giant badgers', 'forest:0.5 hills:0.5', 1, [2, 6], 'Gnomes make friends with them.', { color: '#2c2a2c', icon: 'badger', eats: 'both', word: 'clan', danger: 1, dnd: 1, stock: 0 }],
    ['rat-giant', 'giant rat', 'giant rats', 'swamp marsh farmland:0.4', 2, [10, 50], 'As big as a dog, and always hungry.', { color: '#574a44', icon: 'rat', word: 'swarm', eats: 'both', danger: 1, crops: 1, dnd: 1, stock: 0 }] ]);
  wild('small', 'chorus', { miles: 1, eats: 'meat', danger: 0, stock: 0, sleeps: 1 }, [
    ['frog', 'frog', 'frogs', 'swamp:2 marsh:2 valley:0.3', 3, [50, 800], 'Silence in the marsh means that something is coming.', { color: '#56702e', icon: 'frog', mud: [1.5, 1.5] }],
    ['salamander-giant', 'river salamander', 'river salamanders', 'swamp:0.7 valley:0.4 forest:0.3 hills:0.3', 1, [2, 10], 'As long as a child is tall, under a flat stone for eighty years. Lives by the water.', { color: '#5a4a38', icon: 'gecko', near: 1, word: 'group', mud: [0.6, 0.2] }] ]);
  wild('banks', 'family', { miles: 4, eats: 'fish', danger: 0, near: 1 }, [
    ['otter', 'otter', 'otters', 'valley marsh forest beach grass', 3, [2, 6], 'Slides down the bank for no reason at all. Lives by the water.', { color: '#5e4838', icon: 'ermine', prey: 'fish' }],
    ['beaver', 'beaver', 'beavers', 'forest:2 valley marsh', 3, [4, 10], 'Builds dams, floods meadows, and is proud of it. Lives by the water.', { color: '#6a4426', eats: 'plants' }] ]);
  wild('birds', 'flock', { miles: 18, eats: 'meat', danger: 0, stock: 0, bird: 1, prey: 'small' }, [
    ['eagle', 'golden eagle', 'golden eagles', 'mountains:2 cliffs:1.5 hills', 3, [1, 4], 'Nests where nobody can reach.', { color: '#74501f', word: 'pair', stock: 0 }],
    ['raven', 'raven', 'ravens', 'mountains hills forest tundra', 3, [6, 40], 'Finds a battlefield before the armies do.', { color: '#23232b', eats: 'both', word: 'conspiracy', icon: 'raven' }],
    ['owl', 'barn owl', 'barn owls', 'farmland forest grass', 3, [1, 5], 'White wings over a field at night, and people talk of ghosts.', { color: '#8c734a', icon: 'barn-owl', word: 'parliament' }],
    ['vulture', 'vulture', 'vultures', 'desert:2 dunes plains:0.4 volcanic', 3, [5, 24], 'Patient.', { color: '#5a4640', word: 'wake' }],
    ['crow', 'crow', 'crows', 'farmland:2 plains grass', 3, [20, 120], 'Not afraid of your scarecrow.', { color: '#2a2a30', icon: 'crow-dive', eats: 'both', crops: 1, word: 'murder' }],
    ['goose-wild', 'wild goose', 'wild geese', 'marsh:2 beach grass:0.3', 3, [30, 200], 'Passes over in spring and autumn, complaining.', { color: '#6a675f', icon: 'goose', eats: 'plants', word: 'gaggle', prey: '' }],
    ['heron', 'heron', 'herons', 'marsh:2 swamp:1.5 valley:0.4 grass:0.2', 3, [2, 12], 'Stands on one leg for an hour. The fish stop believing in it, and that is the end of the fish. Lives by the water.', { color: '#5d6d7c', icon: 'heron', eats: 'fish', word: 'siege', prey: 'fish', near: 1, miles: 6, mud: [1.5, 2] }],
    ['swan', 'swan', 'swans', 'valley marsh grass:0.5 farmland:0.4', 2, [2, 14], 'Belongs to the crown, and behaves like it. Lives by the water.', { color: '#8b9098', icon: 'swan', eats: 'plants', word: 'bevy', prey: '', near: 1, miles: 6, mud: [0.2, 1] }],
    ['flamingo', 'flamingo', 'flamingos', 'marsh:0.5 desert:0.5 plains:0.2', 1, [40, 600], 'A pink line along the far shore. Lives by the water.', { color: '#c0687a', icon: 'flamingo', eats: 'both', word: 'flamboyance', prey: '', near: 1, mud: [0.1, 0.8] }],
    ['hawk-blood', 'blood hawk', 'blood hawks', 'hills:0.6 cliffs:0.6 mountains:0.5', 1, [4, 14], 'Hunts in flocks, and does not mind that you are bigger.', { color: '#8a2a22', icon: 'hawk-emblem', danger: 2, stock: 1, dnd: 1 }] ]);
  wild('reptiles', 'nest', { miles: 4, eats: 'meat', danger: 1, stock: 0, prey: 'small', sleeps: 1 }, [
    ['adder', 'adder', 'adders', 'hills grass:0.4 marsh plains:0.4', 2, [4, 20], 'Basks on warm stones. Look before you sit.', { color: '#5e5a34' }],
    ['rattlesnake', 'rattlesnake', 'rattlesnakes', 'desert:2 dunes', 3, [3, 15], 'Polite enough to warn you.', { color: '#8a6a3c', icon: 'rattlesnake' }],
    ['constrictor', 'giant constrictor', 'giant constrictors', 'swamp:1.5 ancient:0.4', 1, [1, 3], 'You thought it was a fallen tree.', { color: '#4c5a2e', danger: 3, dnd: 1, stock: 1 }],
    ['crocodile', 'crocodile', 'crocodiles', 'swamp:3 marsh', 3, [4, 18], 'Has not changed in a very long time. Has not needed to.', { color: '#47563a', icon: 'croc-jaws', danger: 3, word: 'bask', stock: 1, prey: 'deer fish grazers' }],
    ['alligator', 'alligator', 'alligators', 'swamp:3 marsh:1.5', 3, [3, 16], 'Broader in the snout than a crocodile, and lazier, until it is not. Lives by the water.', { color: '#343c30', icon: 'croc-jaws', danger: 3, near: 1, word: 'congregation', stock: 1, prey: 'deer fish boars', mud: [3, 2] }],
    ['turtle-snapping', 'snapping turtle', 'snapping turtles', 'swamp:1.5 marsh:1.5 valley:0.3', 2, [3, 20], 'Bites through a broom handle. Do not check. Lives by the water.', { color: '#56553a', icon: 'turtle', near: 1, miles: 1, word: 'bale', prey: 'fish', eats: 'both', mud: [2, 2] }],
    ['snake-water', 'water snake', 'water snakes', 'swamp:2 marsh:1.5 valley:0.3', 3, [5, 30], 'Swims with its head up, straight at you, out of curiosity. Lives by the water.', { color: '#3f4a34', icon: 'snake', near: 1, miles: 2, prey: 'fish small', mud: [2, 1.5] }],
    ['hydra', 'hydra', 'hydras', 'swamp:0.8 marsh:0.4', 1, [1, 1], 'Five heads, usually. More if somebody has been brave.', { color: '#3c5a4a', icon: 'hydra', danger: 3, dnd: 1, stock: 1, sleeps: 0, miles: 8, word: 'pair', prey: 'deer fish grazers', mud: [0.8, 0.4] }],
    ['lizard-giant', 'giant lizard', 'giant lizards', 'desert volcanic:1.5 swamp:0.5', 1, [2, 8], 'Drow and lizardfolk use them as mounts.', { color: '#5a6a3a', icon: 'gecko', danger: 1, dnd: 1 }],
    ['basilisk', 'basilisk', 'basilisks', 'volcanic mountains:0.5 desert:0.4', 1, [1, 2], 'Those are not statues.', { color: '#5a5a44', icon: 'horned-reptile', danger: 3, dnd: 1, stock: 1, sleeps: 0 }] ]);
  wild('crawlers', 'nest', { miles: 4, eats: 'meat', danger: 2, prey: 'small deer' }, [
    ['spider-giant', 'giant spider', 'giant spiders', 'ancient:2 swamp forest:0.3', 2, [3, 14], 'The path through the wood has cobwebs across it. Thick ones.', { color: '#2e2630', icon: 'long-legged-spider', dnd: 1, job: 'spider-face|Giant spider' }],
    ['scorpion', 'scorpion', 'scorpions', 'desert:2 dunes:2', 3, [10, 50], 'Shake out your boots.', { color: '#7a4a28', danger: 1, stock: 0, prey: '' }],
    ['scorpion-giant', 'giant scorpion', 'giant scorpions', 'desert:0.7 dunes', 1, [1, 5], 'Shake out your tent.', { color: '#4a2a24', icon: 'scorpion', danger: 3, dnd: 1 }],
    ['ankheg', 'ankheg', 'ankhegs', 'farmland:0.7 plains:0.5', 1, [1, 5], 'Tunnels under fields and comes up under the cows.', { color: '#5f6a34', icon: 'praying-mantis', danger: 3, dnd: 1 }],
    ['beetle-fire', 'giant fire beetle', 'giant fire beetles', 'mountains:0.7 volcanic:1.5 cliffs:0.4', 2, [8, 40], 'Miners keep the glowing glands as lamps.', { color: '#a8421c', icon: 'scarab-beetle', danger: 1, stock: 0, dnd: 1, eats: 'plants', prey: '' }],
    ['toad-giant', 'giant toad', 'giant toads', 'swamp:1.5 marsh', 1, [2, 9], 'Swallows a halfling whole, and then looks surprised.', { color: '#5c6a30', icon: 'frog', dnd: 1, danger: 2 }],
    ['leech', 'leech', 'leeches', 'swamp:1.5 marsh:1.5', 2, [100, 2000], 'The healer pays a copper for ten. You collect them by standing still.', { color: '#4a2c2c', icon: 'leeching-worm', danger: 1, stock: 0, prey: '', miles: 1, word: 'knot', mud: [2, 2] }],
    ['stirge', 'stirge', 'stirges', 'swamp:1.2 marsh:0.8 ancient:0.3', 2, [4, 20], 'Part bat, part mosquito. Sleep under a net, and check the net.', { color: '#7a3030', icon: 'fly', danger: 2, dnd: 1, stock: 1, word: 'swarm', mud: [0.6, 0.4] }] ]);
  wild('wonders', 'flight', { miles: 40, eats: 'meat', danger: 3, dnd: 1, prey: 'deer grazers' }, [
    ['griffon', 'griffon', 'griffons', 'mountains:1.5 cliffs:1.5 hills:0.3', 1, [2, 8], 'Loves horses. For dinner.', { color: '#8a6420' }],
    ['hippogriff', 'hippogriff', 'hippogriffs', 'hills plains:0.4 cliffs', 1, [2, 9], 'Half eagle, half horse. Can be tamed from the egg.', { color: '#7a6248', icon: 'feathered-wing', danger: 2 }],
    ['eagle-giant', 'giant eagle', 'giant eagles', 'mountains cliffs', 1, [1, 6], 'Noble, talkative, and a friend of elves.', { color: '#6a4a1e', icon: 'eagle-head', danger: 1, stock: 0 }],
    ['pegasus', 'pegasus', 'pegasi', 'mountains:0.4 valley:0.4', 1, [1, 6], 'Lets very few people ride it, and only good ones.', { color: '#6f7fa0', eats: 'plants', danger: 0, prey: '' }],
    ['unicorn', 'unicorn', 'unicorns', 'ancient:1.2', 1, [1, 2], 'Where one lives, the whole forest is a little kinder.', { color: '#7d6aa0', eats: 'plants', danger: 0, miles: 8, word: 'pair', prey: '' }],
    ['wyvern', 'wyvern', 'wyverns', 'mountains:0.6 volcanic cliffs:0.4', 1, [1, 4], 'Not a dragon. Do not tell it so.', { color: '#4a5a3c', icon: 'wyvern' }],
    ['bulette', 'bulette', 'bulettes', 'hills:0.6 plains:0.4', 1, [1, 1], 'A fin cuts through the meadow. They call it the land shark.', { color: '#4a5468', icon: 'shark-fin', word: 'pair', miles: 20 }],
    ['cockatrice', 'cockatrice', 'cockatrices', 'grass:0.3 swamp:0.4 farmland:0.2', 1, [2, 7], 'An ugly chicken whose bite turns you to stone.', { color: '#7a5a2a', icon: 'rooster', word: 'flock', danger: 2, stock: 0, eats: 'both', miles: 6 }],
    ['wisp', 'will-o\'-wisp', 'will-o\'-wisps', 'swamp:1.2 marsh:0.8', 1, [1, 6], 'A lantern where nobody walks. It always seems to be just a little further.', { color: '#4a8f94', icon: 'fluffy-flame', word: 'group', danger: 2, stock: 0, eats: 'both', prey: '', miles: 4, mud: [1, 0.8] }] ]);

  // ---------------------------------------------------------------- in the water
  wild('fish', 'shoal', { miles: 16, eats: 'plants', danger: 0, life: 'fish' }, [
    ['cod', 'cod', 'cod', 'sea coast:0.7', 3, [2000, 20000], 'Dried, salted, and eaten in every port.', { color: '#5d6a5a', icon: 'circling-fish' }],
    ['herring', 'herring', 'herring', 'coast:1.5 sea', 3, [10000, 90000], 'A silver cloud with gulls above it.', { color: '#4d6a80' }],
    ['tuna', 'tuna', 'tuna', 'sea', 2, [50, 600], 'As long as a man and as fast as a horse.', { color: '#2f4a6a', icon: 'circling-fish', eats: 'fish', miles: 60 }],
    ['flatfish', 'flatfish', 'flatfish', 'coast', 2, [500, 4000], 'Lies on the sand and hopes you step elsewhere.', { color: '#7a6a48', icon: 'flatfish', miles: 5 }],
    ['reef-fish', 'reef fish', 'reef fish', 'coast:0.5', 1, [500, 5000], 'Every colour there is, and a few only fish can see.', { color: '#b0622a', icon: 'tropical-fish', miles: 3 }],
    ['salmon', 'salmon', 'salmon', 'river:2 coast:0.3', 3, [300, 4000], 'Swims up the river it was born in.', { color: '#a04a3c', icon: 'salmon', life: 'salmon' }],
    ['trout', 'trout', 'trout', 'river:2 lake', 3, [200, 2000], 'Stands still in the current, facing upstream.', { color: '#6a6440', icon: 'salmon', life: 'salmon', miles: 5 }],
    ['eel', 'eel', 'eels', 'river lake', 3, [200, 3000], 'Comes from the sea, and nobody knows from where.', { color: '#3f4434', icon: 'eel', life: 'eel' }],
    ['pike', 'pike', 'pike', 'lake:1.5 river', 2, [10, 120], 'The wolf of the pond.', { color: '#4e6036', icon: 'circling-fish', eats: 'fish', miles: 5 }],
    ['carp', 'carp', 'carp', 'lake:2', 3, [100, 1500], 'Monks keep them for fast days.', { color: '#80682e', miles: 3 }],
    ['quipper', 'quipper', 'quippers', 'lake:0.4 river:0.4', 1, [100, 900], 'Small fish. Many teeth. Do not bleed.', { color: '#8a2f2a', icon: 'angler-fish', eats: 'meat', danger: 2, dnd: 1, stock: 0, miles: 4 }],
    ['catfish', 'catfish', 'catfish', 'river:1.5 lake', 3, [40, 600], 'Whiskers in the mud, and an opinion on everything that sinks.', { color: '#5a5240', icon: 'school-of-fish', eats: 'both', stock: 0, miles: 5, mud: [2, 1] }],
    ['sturgeon', 'sturgeon', 'sturgeon', 'river lake:0.4', 2, [10, 150], 'Older than the bridge it swims under. Kings eat its eggs.', { color: '#4c5660', icon: 'circling-fish', miles: 30, mud: [0, 0] }],
    ['catfish-giant', 'giant catfish', 'giant catfish', 'river:0.5 lake:0.4', 1, [1, 3], 'The ferryman says it took a calf. The ferryman has stopped swimming.', { color: '#3a3830', icon: 'angler-fish', eats: 'meat', danger: 2, dnd: 1, stock: 0, miles: 6, prey: 'fish', mud: [1, 0.5] }] ]);
  wild('sharks', 'school', { miles: 50, eats: 'fish', danger: 3, life: 'shark', prey: 'fish seals', stock: 0 }, [
    ['shark-reef', 'reef shark', 'reef sharks', 'coast', 2, [4, 20], 'Curious rather than cruel.', { color: '#5f6f78', icon: 'shark-fin', danger: 1, miles: 10 }],
    ['shark-hammer', 'hammerhead', 'hammerheads', 'coast:0.6 sea', 2, [10, 80], 'Hundreds of them circle the same sea mount.', { color: '#56646c', icon: 'shark-fin', danger: 2 }],
    ['shark-white', 'great white shark', 'great white sharks', 'sea coast:0.3', 2, [1, 4], 'Keeps to the deep, except when it does not.', { color: '#3f4c56' }],
    ['shark-giant', 'giant shark', 'giant sharks', 'sea:0.7', 1, [1, 2], 'Longer than your ship.', { color: '#27323c', dnd: 1 }] ]);
  wild('whales', 'pod', { miles: 90, eats: 'fish', danger: 0, life: 'whale', prey: 'fish', stock: 0 }, [
    ['whale-humpback', 'humpback whale', 'humpback whales', 'sea', 2, [2, 12], 'Sings. Sailors swear the songs change.', { color: '#3c4c60', icon: 'whale-tail' }],
    ['whale-sperm', 'sperm whale', 'sperm whales', 'sea', 1, [3, 15], 'Dives for giant squid and comes back with scars.', { color: '#4a4a50' }],
    ['orca', 'killer whale', 'killer whales', 'sea coast:0.5', 2, [4, 20], 'The only thing a great white is afraid of.', { color: '#1f242c', icon: 'dolphin', danger: 2, prey: 'seals fish sharks' }],
    ['dolphin', 'dolphin', 'dolphins', 'coast:1.5 sea', 3, [6, 60], 'Races ships, and lets them win.', { color: '#4e6e84', icon: 'dolphin', life: 'dolphin' }],
    ['dolphin-river', 'river dolphin', 'river dolphins', 'river:0.5', 1, [2, 10], 'Pink, nearly blind, and said to come ashore for the dancing.', { color: '#a87880', icon: 'dolphin', life: 'dolphin', miles: 15, mud: [0.3, 0] }] ]);
  wild('seals', 'colony', { miles: 12, eats: 'fish', danger: 0, prey: 'fish', near: 2, stock: 0 }, [
    ['seal-grey', 'grey seal', 'grey seals', 'beach:2 cliffs:1.5 tundra', 3, [20, 200], 'Lies on the rocks and looks at you like an old uncle. Lives by the sea.', { color: '#5a5c60' }],
    ['walrus', 'walrus', 'walruses', 'snow:2 tundra', 2, [20, 150], 'Tusks, whiskers and a great deal of blubber. Lives by the sea.', { color: '#74503c', icon: 'walrus-head', danger: 1 }] ]);
  wild('deep', 'group', { miles: 10, eats: 'fish', danger: 0, prey: '', stock: 0 }, [
    ['crab', 'crab', 'crabs', 'coast', 3, [200, 3000], 'Caught in pots, and sometimes by the toe.', { color: '#a0432a', icon: 'crab', life: 'crab', miles: 3, word: 'cast' }],
    ['crayfish', 'crayfish', 'crayfish', 'river lake:0.7', 3, [100, 2000], 'Children catch them with a string and a bit of bacon.', { color: '#7a3f2a', icon: 'crab', life: 'crab', miles: 2, eats: 'both', mud: [1, 0.8] }],
    ['turtle', 'sea turtle', 'sea turtles', 'coast sea:0.4', 2, [5, 60], 'Crosses oceans to lay its eggs on one beach.', { color: '#4c6a44', icon: 'sea-turtle', life: 'turtle', miles: 60, word: 'bale' }],
    ['octopus', 'octopus', 'octopuses', 'coast', 2, [3, 20], 'Opens jars. From the inside.', { color: '#8a4256', life: 'octopus' }],
    ['octopus-giant', 'giant octopus', 'giant octopuses', 'sea:0.6 coast:0.3', 1, [1, 2], 'Holds on to whatever it finds, boats included.', { color: '#6a2a44', icon: 'octopus', life: 'octopus', danger: 2, dnd: 1 }],
    ['squid-giant', 'giant squid', 'giant squid', 'sea:0.6', 1, [1, 3], 'Known mostly from the marks it leaves on whales.', { color: '#74304a', icon: 'giant-squid', life: 'squid', danger: 3 }],
    ['ray', 'manta ray', 'manta rays', 'sea:0.7 coast:0.6', 1, [3, 30], 'Flies, only under water.', { color: '#3a4a62', icon: 'manta-ray', miles: 40, word: 'fever' }],
    ['turtle-dragon', 'dragon turtle', 'dragon turtles', 'sea:0.4', 0, [1, 1], 'Ships pay it to be left alone.', { color: '#3c6a4c', icon: 'sea-turtle', danger: 3, dnd: 1, miles: 120, word: 'pair' }] ]);
  for (const k in kinds) { const q = kinds[k]; if (!groups[q.group].farm && q.stock == null) q.stock = q.eats === 'meat' && q.danger > 0 ? 1 : 0; }

  MA.FAUNA = { groups, kinds };
  // which animals each terrain gives a farm, besides hens, a dog and a cat: [group, weight]
  MA.FAUNA.farms = {
    grass: { cattle: 4, sheep: 2, pigs: 1, horses: 1 }, plains: { cattle: 4, horses: 2, sheep: 1 }, farmland: { cattle: 3, pigs: 3, horses: 1, sheep: 1 }, valley: { cattle: 3, sheep: 2, pigs: 1 }, hills: { sheep: 4, goats: 2, cattle: 1.5 }, mountains: { goats: 4, sheep: 2, cattle: 0.6 }, cliffs: { goats: 3, sheep: 3 },
    forest: { pigs: 4, goats: 1, cattle: 1 }, ancient: { pigs: 3, goats: 1 }, marsh: { waterfowl: 3, cattle: 2, pigs: 1 }, swamp: { waterfowl: 3, cattle: 2, pigs: 1 }, desert: { camels: 2.5, donkeys: 0.5, goats: 3, sheep: 1 }, dunes: { camels: 4, goats: 2 }, tundra: { sheep: 2, horses: 1, cattle: 1 }, snow: { sheep: 1, goats: 2, cattle: 1 }, volcanic: { goats: 1, cattle: 1 }, beach: { sheep: 2, goats: 1, waterfowl: 2 }, lake: { waterfowl: 1 },
  };
})(window.MA);
