/* D&D Map Builder - characters who add up: name, people, portrait, job and personality chosen together, following the
   lore of the world (lore-rules.js). Wraps MA.NPCS.make, which every new character in the app comes from.
   MA.NPCS.makeOld is the version before this file. npc-rules.js needs it unchanged to recognise characters in older worlds. */
'use strict';
(function (MA) {
  const U = MA.util, N = MA.NPCS, LR = MA.LoreRules, S = MA.Species;
  const C = MA.Characters = { here: null }; // here: the settlement being generated right now

  // ---------------------------------------------------------------- names: masculine, feminine, family
  const NAMES = {
    human: [['Aldric', 'Cedric', 'Edwin', 'Garrick', 'Ivor', 'Magnus', 'Osric', 'Tobias', 'Ulric', 'Wendel', 'Bram', 'Finn', 'Hamish', 'Jasper', 'Silas', 'Dunstan'], ['Brena', 'Dara', 'Fiona', 'Hilda', 'Jora', 'Lyra', 'Nessa', 'Petra', 'Sabine', 'Vera', 'Yara', 'Greta', 'Isolde', 'Mirela', 'Orla', 'Thea', 'Agnes', 'Celia'],
      ['Ashdown', 'Blackwood', 'Dunmore', 'Emberly', 'Fairwind', 'Greaves', 'Longbarrow', 'Mossbrook', 'Oakheart', 'Ravenscar', 'Stonebridge', 'Whitlock', 'Yarrow', 'Coldiron', 'Fletcher', 'Mercer', 'Smith', 'Thatcher', 'Wainwright', 'Miller']],
    elf: [['Aerendil', 'Caelir', 'Faelar', 'Ilvaris', 'Lorien', 'Sylvar', 'Thaeron', 'Vaelis'], ['Aeliana', 'Caelynn', 'Ilyana', 'Miravel', 'Naivara', 'Saevel', 'Thessaly', 'Yllaria'], ['Brightleaf', 'Dawnsong', 'Moonwhisper', 'Silverbough', 'Starweaver', 'Willowmere', 'Windrider']],
    'elf:drow': [['Drazz', 'Ilmryn', 'Nadrel', 'Szorak', 'Velkyn'], ['Ilvara', 'Nezzra', 'Quavandra', 'Sszindra', 'Xullae'], ['Duskmantle', 'Nightweb', 'Shadowgrave', 'Venomthorn']],
    dwarf: [['Brokk', 'Dorrak', 'Gundrik', 'Hargrim', 'Kazdin', 'Orsik', 'Rurik', 'Thrain'], ['Brunhild', 'Dagna', 'Eldrith', 'Gunnloda', 'Helga', 'Marda', 'Sigrun', 'Vistra'], ['Anvilborn', 'Deepdelve', 'Goldvein', 'Ironbrow', 'Ironfoot', 'Stonefist', 'Copperbeard', 'Hammerfall']],
    'dwarf:duergar': [['Brakkar', 'Durgeth', 'Morndin', 'Thulgar'], ['Dura', 'Grelda', 'Morgrid', 'Ulfhild'], ['Ashbeard', 'Darkforge', 'Grimchain', 'Slatehand']],
    halfling: [['Alton', 'Corrin', 'Eldon', 'Milo', 'Osborn', 'Perrin', 'Roscoe', 'Wilby'], ['Amaryllis', 'Cora', 'Lavinia', 'Marigold', 'Nedda', 'Poppy', 'Rosie', 'Verna'], ['Appleby', 'Goodbarrel', 'Greenbottle', 'Hilltopple', 'Pennywhistle', 'Tealeaf', 'Thistledown', 'Underhill']],
    gnome: [['Alvyn', 'Boddynock', 'Dimble', 'Fonkin', 'Gimble', 'Namfoodle', 'Wrenn', 'Zook'], ['Bimpnottin', 'Ellywick', 'Lilli', 'Nissa', 'Orlin', 'Roywyn', 'Tana', 'Zanna'], ['Copperpot', 'Cogwhistle', 'Fizzlebang', 'Kettleburn', 'Quickwater', 'Sparkgear', 'Tinkertop']],
    'orc:orc': [['Grukk', 'Krag', 'Mozgob', 'Thrakka', 'Ushnar'], ['Druuk', 'Ghasha', 'Shura', 'Vola', 'Yazga'], ['Bonebreaker', 'Ironjaw', 'Redtusk', 'Skullsplitter']],
    goblin: [['Grizzle', 'Nobbit', 'Skrag', 'Snik'], ['Mogga', 'Nix', 'Pikka', 'Ziz'], ['Mudfoot', 'Ratbiter', 'Threeteeth', 'Wormtongue']],
    kobold: [['Arix', 'Drekk', 'Kib', 'Urak'], ['Irik', 'Meepa', 'Sziri', 'Zeska'], ['Ashscale', 'Redclaw', 'Smalltail', 'Trapspringer']],
    kenku: [['Clatter', 'Creak', 'Rattle', 'Thud'], ['Chime', 'Rustle', 'Tinkle', 'Whistle'], ['Blackfeather', 'Copperbeak', 'Inkwing', 'Rookfoot']],
    triton: [['Corus', 'Jhimas', 'Molos', 'Vodos'], ['Aryn', 'Feloren', 'Nalia', 'Otanyth'], ['Deepcurrent', 'Pearlwater', 'Saltmarrow', 'Tidewarden']],
    dragonborn: [['Vaskar', 'Throzzen', 'Korrath', 'Zevrin', 'Drahzul', 'Mazrek', 'Ostrazz', 'Kethrix'], ['Azhira', 'Sorrasa', 'Vethra', 'Kallizen', 'Thessrin', 'Zirrah', 'Ulvraxa', 'Dravenna'], ['Ashclaw', 'Emberscale', 'Flamecrest', 'Ironscale', 'Stormfang', 'Vharros', 'Goldcrest', 'Kerrisk']],
    tiefling: [['Kazmir', 'Malvek', 'Orthos', 'Xarius', 'Belzan', 'Ravik', 'Sethrin', 'Vorlen'], ['Lilisse', 'Nyxara', 'Seraveth', 'Zelvane', 'Morvaine', 'Kyrisse', 'Velzara', 'Ishara'], ['Cindervane', 'Grimsorrow', 'Vesper', 'Duskhollow', 'Ashgrave', 'Nightbloom', 'Cinderfall', 'Thorne']],
    aasimar: [['Aurelian', 'Caelum', 'Ithariel', 'Lucan', 'Orien', 'Seraphin', 'Theron', 'Valerius'], ['Aurelia', 'Celestine', 'Elara', 'Liora', 'Seraphine', 'Solenne', 'Talia', 'Vesna'], ['Brightwater', 'Dawnmere', 'Goldhallow', 'Lightborne', 'Silverdawn', 'Starfall', 'Sunward', 'Whitehaven']],
    goliath: [['Gaurak', 'Thalok', 'Kavrun', 'Maulek', 'Orvak', 'Pelak', 'Taruk', 'Vonrak'], ['Kaela', 'Mirra', 'Nalla', 'Orsa', 'Thala', 'Vanna', 'Ilka', 'Yorra'], ['Cloudpeak', 'Highcrag', 'Rockreach', 'Skyclimber', 'Snowmantle', 'Stonehorn', 'Thunderstep', 'Windcarver']],
    // the other books (2026-12-23)
    aarakocra: [['Kleeth', 'Aerok', 'Skreeyar', 'Quillek', 'Trakkis', 'Hawwin'], ['Zeekra', 'Aeriss', 'Kiirah', 'Lirri', 'Skyla', 'Tweera'], ['Cliffnest', 'Highwind', 'Sunfeather', 'Galecrest', 'Talonridge', 'Updraft']],
    bugbear: [['Grubnak', 'Hulgar', 'Skoffin', 'Murk', 'Bograt', 'Thudd'], ['Grishka', 'Hulla', 'Morba', 'Shagga', 'Brunka', 'Vulsa'], ['Longarm', 'Hushpaw', 'Mangyhide', 'Quietclub', 'Shagback', 'Gloomstalker']],
    centaur: [['Arathor', 'Chironel', 'Daekon', 'Hyleas', 'Orestan', 'Theodric'], ['Aellora', 'Calyssa', 'Eponia', 'Ilythe', 'Melanthe', 'Rhaessa'], ['Swifthoof', 'Plainsrunner', 'Windmane', 'Greenmeadow', 'Starhoof', 'Longgallop']],
    changeling: [['Vix', 'Tamo', 'Jin', 'Rell', 'Oskar', 'Lusk'], ['Feyla', 'Sim', 'Ashe', 'Kesa', 'Noor', 'Liss'], ['Manyface', 'Greymask', 'Facelace', 'Paleglass', 'Twicetold', 'Silvershift']],
    fairy: [['Pip', 'Thistle', 'Bramble', 'Glimmer', 'Sorrel', 'Puck'], ['Bluebell', 'Dewdrop', 'Primrose', 'Twinkle', 'Clover', 'Wisp'], ['Moonpetal', 'Dandelion', 'Glitterwing', 'Mossbloom', 'Starflicker', 'Toadstool']],
    firbolg: [['Dunrovan', 'Fennick', 'Oldrum', 'Bramwyn', 'Gorsed', 'Talgan'], ['Aisling', 'Elwyth', 'Morwen', 'Rhosyn', 'Sileas', 'Tavia'], ['Deepgrove', 'Fernhollow', 'Mosslight', 'Oakenshade', 'Rootkeeper', 'Barkweather']],
    genasi: [['Ashar', 'Brizan', 'Corran', 'Ferrek', 'Ombar', 'Zephyr'], ['Cinda', 'Eolyn', 'Marisa', 'Pyrra', 'Sela', 'Terrah'], ['Stormcalled', 'Flameborn', 'Stonesung', 'Tidecaller', 'Skyveil', 'Emberheart']],
    githyanki: [['Gaath', 'Kalvar', "Lazak", 'Tr\u2019ssk', 'Vorgath', 'Zarith'], ["Ji\u2019vra", 'Kaela\u2019th', 'Ssaria', 'Vlaakith', 'Yessa', 'Zhenna'], ['Silversword', 'Astralblade', 'Voidraider', "K\u2019thriss", 'Dragonrider', 'Starbreaker']],
    githzerai: [['Dak\u2019nar', 'Ezzat', 'Kolth', 'Menyar', 'Rilthan', 'Zaim'], ['Adaka', 'Elthis', 'Kella', 'Mirzi', 'Sizzara', 'Uthea'], ['Stillmind', 'Calmwater', 'Limbowalker', 'Mindspire', 'Orderkeeper', 'Zerthan']],
    harengon: [['Bounder', 'Hopwick', 'Jackrum', 'Nimbleby', 'Scamper', 'Thumpkin'], ['Clova', 'Fernie', 'Hazelia', 'Nibbly', 'Quickpaw', 'Velvetta'], ['Burrowdown', 'Longleap', 'Meadowhop', 'Swiftfoot', 'Thistlebound', 'Warrensby']],
    hobgoblin: [['Drazhak', 'Gorvath', 'Kalruk', 'Morzan', 'Turgash', 'Vashnar'], ['Druzha', 'Hekka', 'Kazra', 'Nazhra', 'Toskra', 'Vreya'], ['Ironlegion', 'Banerstrike', 'Redhelm', 'Steelrank', 'Warmarch', 'Shieldwall']],
    lizardfolk: [['Hissk', 'Sslarr', 'Thaakus', 'Ixen', 'Kroth', 'Zaass'], ['Ssheka', 'Thessi', 'Vasska', 'Irrish', 'Zhaass', 'Ksessa'], ['Marshtooth', 'Reedscale', 'Mudback', 'Swampjaw', 'Coldblood', 'Bogstrider']],
    minotaur: [['Asterion', 'Borak', 'Dravos', 'Kastor', 'Toruk', 'Varus'], ['Aleka', 'Beryssa', 'Dorana', 'Kytheria', 'Thessia', 'Vorra'], ['Hornbreaker', 'Mazewalker', 'Seabull', 'Stormhorn', 'Ironhoof', 'Bronzehorn']],
    satyr: [['Faunus', 'Kyrillos', 'Pandion', 'Silenos', 'Telmar', 'Xanthos'], ['Daphnis', 'Ioleia', 'Kallisto', 'Myrrine', 'Phyllida', 'Thaleia'], ['Merrypipe', 'Vinewild', 'Goatleap', 'Revelsong', 'Hillrover', 'Lyrebright']],
    shifter: [['Fang', 'Gristle', 'Hollin', 'Ruskin', 'Tarrow', 'Wulfric'], ['Ember', 'Kestrel', 'Lark', 'Rowan', 'Sable', 'Wren'], ['Moonhowl', 'Longtooth', 'Wildscent', 'Greymane', 'Nightprowl', 'Thornpelt']],
    tabaxi: [['Cloud', 'Five', 'Jade', 'Smoke', 'Thunder', 'Bright'], ['Rain', 'Mist', 'Moss', 'Willow', 'Ash', 'Dusk'], ['on-the-Mountain', 'of-the-Night', 'in-the-Grass', 'by-the-River', 'Under-Stars', 'after-Rain']],
    tortle: [['Baka', 'Damu', 'Gar', 'Kinlek', 'Nortle', 'Ubo'], ['Jappa', 'Lim', 'Quee', 'Sunny', 'Wanu', 'Yurt'], ['Shellback', 'Slowtide', 'Sandwanderer', 'Seagrass', 'Turtlecove', 'Longshore']],
    'yuan-ti': [['Asutali', 'Eztli', 'Itzel', 'Nahuatl', 'Sseth', 'Zotz'], ['Ixtla', 'Meztli', 'Nalli', 'Sslana', 'Xochi', 'Yaretzi'], ['Coilsong', 'Serpentine', 'Venomglass', 'Jadecoil', 'Sunfang', 'Scalewise']],
    warforged: [['Bastion', 'Forge', 'Hammer', 'Iron', 'Pike', 'Vigil'], ['Bell', 'Compass', 'Lantern', 'Lyre', 'Needle', 'Sentry'], ['Mark-Seven', 'Unit-Nine', 'of-the-Forge', 'Builder', 'Keeper', 'Wanderer']],
    kalashtar: [['Halakhad', 'Kanatesh', 'Lanhareth', 'Morashtai', 'Tashan', 'Viketar'], ['Ashana', 'Haratai', 'Lakashti', 'Natara', 'Shanari', 'Tarishka'], ['Dreamwatch', 'Quorisha', 'Ilsharu', 'Starrisa', 'Kashtari', 'Thinkalis']],
    loxodon: [['Bayar', 'Dhamo', 'Goruk', 'Halun', 'Mahan', 'Tobar'], ['Ananda', 'Kumari', 'Malini', 'Naluma', 'Saraya', 'Tunde'], ['Greystone', 'Longmemory', 'Trunkwise', 'Templehand', 'Calmstep', 'Ivorymark']],
    'simic-hybrid': [['Benz', 'Cyro', 'Gelt', 'Kraz', 'Murn', 'Zyth'], ['Aqi', 'Coralyn', 'Ezri', 'Nyla', 'Sella', 'Vexa'], ['Krasis', 'Zonot', 'Biomancer', 'Gillmark', 'Novijen', 'Adaptor']],
    vedalken: [['Aglar', 'Dalvan', 'Kavin', 'Modar', 'Renvel', 'Uldin'], ['Azaria', 'Elsara', 'Ilnae', 'Lazia', 'Moranna', 'Uzeli'], ['Precept', 'Lucidus', 'Merrow', 'Ovidan', 'Theorem', 'Calculus']],
    leonin: [['Akesh', 'Brekk', 'Khayon', 'Natoli', 'Saruk', 'Tazir'], ['Ajani', 'Elsha', 'Kirah', 'Nyra', 'Sheru', 'Zaria'], ['Goldmane', 'Proudpride', 'Sunroar', 'Plainsclaw', 'Brightfang', 'Dawnhunter']],
    owlin: [['Hootan', 'Barnaby', 'Gideon', 'Talwin', 'Quillan', 'Strix'], ['Hedwyn', 'Athena', 'Minerva', 'Nocturna', 'Tawny', 'Velvet'], ['Nightglide', 'Featherquill', 'Moonwatcher', 'Barnwing', 'Silentwing', 'Bookperch']],
    autognome: [['Cogsworth', 'Gizmo', 'Rivet', 'Sprocket', 'Tock', 'Widget'], ['Bolt', 'Cymbal', 'Dial', 'Gear', 'Pinion', 'Spring'], ['Model-Three', 'Mk-Two', 'Series-Five', 'Clockwise', 'Brassworks', 'Mainspring']],
    giff: [['Bartholomew', 'Archibald', 'Horatio', 'Montague', 'Percival', 'Reginald'], ['Agatha', 'Beatrix', 'Cornelia', 'Henrietta', 'Prudence', 'Winifred'], ['Blunderbuss', 'Thunderpowder', 'Bigglesworth', 'Stoutbarrel', 'Wallop', 'Boomsby']],
    hadozee: [['Bobo', 'Chako', 'Jerro', 'Mako', 'Tikki', 'Zumi'], ['Ani', 'Kima', 'Lulu', 'Pala', 'Suki', 'Tala'], ['Ropeclimber', 'Riggingswing', 'Deckhand', 'Mastwatch', 'Glidewind', 'Sailjumper']],
    plasmoid: [['Blub', 'Glorp', 'Ooze', 'Splorch', 'Wobble', 'Zhul'], ['Bloop', 'Drip', 'Gloss', 'Jelli', 'Plish', 'Shimmer'], ['Squelch', 'Clearbody', 'Gelform', 'Oozewise', 'Puddleshape', 'Slickshift']],
    'thri-kreen': [['Chak', 'Kik', 'Ptak', 'Skrrt', 'Trik', 'Zzik'], ['Chit', 'Kree', 'Tchak', 'Tik-tik', 'Ziki', 'Klikka'], ['Sandhunter', 'Clickclaw', 'Dunecarapace', 'Manytrail', 'Sunshell', 'Wastewalker']],
    locathah: [['Brugg', 'Gurlo', 'Kulp', 'Mulb', 'Ruul', 'Thoop'], ['Blubba', 'Glurra', 'Kessa', 'Mirla', 'Puula', 'Wella'], ['Reefguard', 'Kelpshadow', 'Shoalborn', 'Coralfin', 'Deepscale', 'Brinehand']],
    grung: [['Croak', 'Gurk', 'Ribbik', 'Plop', 'Tadwick', 'Ziggle'], ['Blippa', 'Jumpa', 'Lilypad', 'Peep', 'Toola', 'Ziska'], ['Bluepoison', 'Greenskin', 'Goldcaste', 'Redleaper', 'Puddlejump', 'Treetoad']],
    verdan: [['Ark', 'Bor', 'Gex', 'Lurk', 'Nib', 'Tuk'], ['Fizz', 'Gleep', 'Mirt', 'Opa', 'Tizza', 'Zibb'], ['Blackblood', 'Greenchange', 'Newgrowth', 'Shiftleaf', 'Wildmind', 'Youngsprout']],
    kender: [['Tasslo', 'Bramblefoot', 'Kip', 'Nimble', 'Rafferty', 'Trapspring'], ['Dapple', 'Flicker', 'Ginny', 'Merrilee', 'Paisley', 'Tippa'], ['Burrfoot', 'Pocketful', 'Lightfingers', 'Wandermore', 'Pouchwise', 'Hoopak']],
    dhampir: [['Corvin', 'Dorian', 'Lucien', 'Malachai', 'Stefan', 'Vasile'], ['Anca', 'Carmilla', 'Ilinca', 'Morana', 'Sorina', 'Viorica'], ['Bloodmoor', 'Crimsonvale', 'Duskmoor', 'Nightsworn', 'Ravenmoor', 'Graveheart']],
    hexblood: [['Bramwell', 'Corbin', 'Hollis', 'Jarrow', 'Mordecai', 'Thackery'], ['Agatha-May', 'Belladonna', 'Hazel', 'Mab', 'Nettle', 'Wormwood'], ['Crookbriar', 'Hagsworth', 'Mirebrook', 'Toadhollow', 'Thornwitch', 'Cauldronmere']],
    reborn: [['Ashen', 'Caspian', 'Elias', 'Hollow', 'Marrow', 'Requiem'], ['Elegy', 'Lacuna', 'Memory', 'Pallas', 'Remnant', 'Vesperine'], ['Twiceborn', 'Gravewaker', 'Lastbreath', 'Stitchwell', 'Afterlight', 'Deathsdoor']],
  };
  // peoples who share names with others: a random one of these lists for the first name and for the family name
  const MIXED = { 'half-elf': [['human', 'elf'], ['human', 'elf']], 'orc:half-orc': [['human', 'orc:orc'], ['human']] };
  C.names = NAMES; C.mixed = MIXED;
  const FIRST = {}, LAST = {}; for (const k in NAMES) { for (const n of NAMES[k][0]) FIRST[n] = [k, 0]; for (const n of NAMES[k][1]) FIRST[n] = [k, 1]; for (const n of NAMES[k][2]) LAST[n] = k; }
  // ---------------------------------------------------------------- human heritages (2026-12-23): names for each. westmarch is the usual human list
  const HERITAGE_NAMES = {
    northreach: [['Bjorn', 'Sigurd', 'Leif', 'Ragnar', 'Torsten', 'Eirik', 'Halvard', 'Gunnar'], ['Astrid', 'Ingrid', 'Solveig', 'Sigrid', 'Freydis', 'Ragna', 'Liv', 'Runa'], ['Ironside', 'Ulfsson', 'Haraldsen', 'Frostvik', 'Skjold', 'Bergman', 'Lindqvist', 'Ravnsborg']],
    ombari: [['Kwame', 'Kofi', 'Jabari', 'Olu', 'Ayo', 'Chidi', 'Sekou', 'Babatunde'], ['Amara', 'Ayana', 'Nia', 'Zuri', 'Adaeze', 'Imani', 'Folake', 'Ama'], ['Okafor', 'Mensah', 'Diallo', 'Adeyemi', 'Keita', 'Owusu', 'Balogun', 'Traore']],
    jade: [['Hiro', 'Kenji', 'Takeshi', 'Wei', 'Jun', 'Haruto', 'Ren', 'Shen'], ['Mei', 'Yuki', 'Hana', 'Lin', 'Akiko', 'Sora', 'Xiu', 'Rin'], ['Tanaka', 'Mori', 'Zhao', 'Kobayashi', 'Lian', 'Sato', 'Wong', 'Hayashi']],
    varanesh: [['Arjun', 'Ravi', 'Dev', 'Vikram', 'Rohan', 'Kiran', 'Sanjay', 'Anand'], ['Priya', 'Anika', 'Devi', 'Meera', 'Lakshmi', 'Asha', 'Kavya', 'Nisha'], ['Sharma', 'Varma', 'Rao', 'Iyer', 'Chandra', 'Kapoor', 'Nair', 'Desai']],
    dunewind: [['Tariq', 'Karim', 'Rashid', 'Omar', 'Yusuf', 'Samir', 'Khalid', 'Idris'], ['Layla', 'Yasmin', 'Samira', 'Nadia', 'Zahra', 'Amira', 'Farah', 'Soraya'], ['Haddad', 'Mansour', 'Nasser', 'Farouk', 'Qadiri', 'Saleh', 'Darwish', 'Benali']],
    sunsea: [['Marco', 'Luca', 'Matteo', 'Nikos', 'Alessio', 'Dario', 'Stavros', 'Teodor'], ['Lucia', 'Sofia', 'Elena', 'Chiara', 'Ione', 'Daria', 'Bianca', 'Alessa'], ['Moretti', 'Romano', 'Costa', 'Papadakis', 'Ferrante', 'Galli', 'Vitale', 'Marinos']],
    steppe: [['Temur', 'Batu', 'Altan', 'Bataar', 'Arslan', 'Erden', 'Khasar', 'Ganbold'], ['Altani', 'Saran', 'Oyun', 'Tuya', 'Khulan', 'Ariuna', 'Naran', 'Sarnai'], ['Borjigin', 'Tolui', 'Ulaan', 'Khongor', 'Batbayar', 'Tengeri', 'Odkhuu', 'Zorig']],
    sunstone: [['Tenoch', 'Inti', 'Atoc', 'Cuauh', 'Huaman', 'Tupac', 'Mayta', 'Kusi'], ['Quilla', 'Citlali', 'Nayeli', 'Sumac', 'Achik', 'Tayanna', 'Xiadani', 'Ayelen'], ['Mamani', 'Quispe', 'Huanca', 'Condori', 'Coyotl', 'Ocelotl', 'Apaza', 'Yupanqui']],
    islands: [['Kahiau', 'Keanu', 'Tane', 'Mana', 'Rangi', 'Koa', 'Hemi', 'Nalu'], ['Leilani', 'Moana', 'Malia', 'Kalea', 'Hina', 'Tia', 'Aroha', 'Nalani'], ['Kahale', 'Makoa', 'Tawhiri', 'Kealoha', 'Akana', 'Palakiko', 'Nohea', 'Kanoa']],
  };
  HERITAGE_NAMES.westmarch = NAMES.human; C.heritageNames = HERITAGE_NAMES;
  // a name's heritage. Kept apart from FIRST / LAST so that names in older worlds read exactly as before
  const HER_FIRST = {}, HER_LAST = {}; for (const k in HERITAGE_NAMES) { const [m, f, l] = HERITAGE_NAMES[k]; for (const n of m) if (!HER_FIRST[n]) HER_FIRST[n] = [k, 0]; for (const n of f) if (!HER_FIRST[n]) HER_FIRST[n] = [k, 1]; for (const n of l) if (!HER_LAST[n]) HER_LAST[n] = k; }
  // humans come in many heritages in worlds made since, and wherever someone is rerolled (C.mixing, or a settlement marked by the Reroll tool)
  C.mixing = false;
  const mixed = C.mixed = (stl) => { if (C.mixing || LR.fresh(null, 4)) return true; const s0 = stl || C.here || (MA.app && MA.app.ed && MA.app.ed.kind !== 'world' && MA.app.ed.stl); return !!(s0 && s0.mixed); };
  const HER_MIX = [['westmarch', 3], ['northreach', 2], ['ombari', 2], ['jade', 2], ['varanesh', 2], ['dunewind', 2], ['sunsea', 2], ['steppe', 1], ['sunstone', 1], ['islands', 1]];
  const pickHer = C.pickHeritage = (r) => { const own = (S.get('human').subraces || []).map((q) => q.id); let t = r() * HER_MIX.reduce((a, q) => a + q[1], 0); for (const [k, w] of HER_MIX) { t -= w; if (t <= 0 && own.includes(k)) return k; } return 'westmarch'; };
  C.heritageOf = (name) => { const [a, ...rest] = String(name || '').trim().split(/\s+/), z = rest.pop(); const f = HER_FIRST[a], l = HER_LAST[z]; return (f && f[0] !== 'westmarch' ? f[0] : l || (f && f[0])) || ''; };
  C.nameIn = (r, her, form, family) => { const L = HERITAGE_NAMES[her] || NAMES.human; return r.pick(L[form] || L[0]) + ' ' + (family || r.pick(L[2])); };
  C.name = (r, people, form, family) => {
    if (people === 'human' && mixed()) return C.nameIn(r, (family && HER_LAST[family]) || pickHer(r), form);
    const mix = MIXED[people], a = NAMES[mix ? r.pick(mix[0]) : people] || NAMES.human, b = NAMES[mix ? r.pick(mix[1]) : people] || NAMES.human; return r.pick(a[form]) + ' ' + r.pick(b[2]);
  };
  // the people a name belongs to, and its form (0 masculine, 1 feminine, -1 either). Names the user made up count as human
  C.ofName = (name) => { const who = read(name); if (!LR.hasPeople(who.people)) { const near = { elf: 'half-elf', 'orc:orc': 'orc:half-orc' }[who.people]; who.people = near && LR.hasPeople(near) ? near : 'human'; } const s = current(); if (LR.barred(who.people, s)) who.people = LR.pickPeople(U.rng(U.hashStr(String(name))), s); return who; };
  const read = C.readName = (name) => { // the same, whoever exists in this world
    const [a, ...rest] = String(name || '').trim().split(/\s+/), z = rest.pop(), f = FIRST[a], one = f && f[0], two = LAST[z]; const form = f ? f[1] : -1;
    if (one && two && one !== two) { const both = [one, two]; if (both.includes('human') && both.includes('elf')) return { people: 'half-elf', form }; if (both.includes('human') && both.includes('orc:orc')) return { people: 'orc:half-orc', form }; }
    if (!one && !two && mixed()) { const hf = HER_FIRST[a]; if (hf || HER_LAST[z]) return { people: 'human', form: hf ? hf[1] : -1, heritage: C.heritageOf(name) }; }
    const p = one && one !== 'human' ? one : two || one; return { people: !p || ((p === 'kenku' || p === 'triton') && !LR.fresh(null, 3)) ? 'human' : p, form };
  };

  // ---------------------------------------------------------------- jobs and faces that are one or the other
  const FEMALE = ['Washerwoman', 'Queen', 'Lady of the court', 'Duchess', 'Nun', 'Sister of mercy', 'Hag', 'Wise woman', 'Hedge witch'], MALE = ['King', 'Baron', 'Old count', 'Lord of the manor', 'Abbot', 'Monk', 'Ferryman', 'Night watchman'];
  const FACES = { 'woman-elf-face': 1, 'queen-crown': 1, 'nun-face': 1, swordwoman: 1, 'witch-face': 1, 'old-king': 0, 'dwarf-face': 0, 'dwarf-king': 0 };
  C.fixedForm = (icon, role) => (FEMALE.includes(role) ? 1 : MALE.includes(role) ? 0 : icon in FACES ? FACES[icon] : null); // null: either
  const formOf = (icon, role, r) => { const f = C.fixedForm(icon, role); return f === null ? (r() < 0.5 ? 0 : 1) : f; };

  // ---------------------------------------------------------------- personalities that suit the person
  const YOUNG = { look: ['Gap-toothed and grinning', 'Small, quick and always grubby', 'Wide-eyed and full of questions', 'Shy, and hides behind the nearest grown-up', 'Loud, bold and covered in scrapes'], quirk: ['Collects strange buttons.', 'Keeps a pet rat in a pocket.', 'Wants to be a knight one day.', 'Knows every shortcut in town.', 'Makes up songs about people.'],
    secret: ['Has found a way into the old cellars.', 'Saw a stranger bury something by the old oak.', 'Feeds a stray dog that is not quite a dog.', 'Can hear the bell that nobody else hears.', 'Took a shiny ring and is afraid to give it back.'] };
  const HOLY = { quirk: ['Quotes scripture at odd moments.', 'Blesses everyone, asked or not.', 'Speaks in proverbs.', 'Tends the graves before dawn.', 'Never raises their voice.'], secret: ['Has lost their faith and tells no one.', 'Hides someone in the crypt.', 'Keeps a book the temple ordered burned.', 'Knows whose confession could ruin the town.', 'Worships a forbidden god.'] };
  const GRAND = { look: ['Elegant and impeccably dressed', 'Tall, gaunt and watchful', 'Wears far too much jewellery', 'Grey-haired, with a soldier\'s bearing', 'Calm, with a faraway gaze'], quirk: ['Never carries money.', 'Remembers every slight.', 'Speaks of the family name as if it were a person.', 'Has a terrible memory for names.', 'Collects old maps.'],
    secret: ['The family fortune is gone and nobody knows.', 'Signed a treaty that was never made public.', 'Is being blackmailed.', 'Paid to have a rival\'s heir disappear.', 'Is hiding a cursed heirloom.'] };
  const HOLY_FACES = ['monk-face', 'nun-face', 'sun-priest'], GRAND_FACES = ['old-king', 'queen-crown', 'meeple-king', 'dwarf-king'], SHORT = ['dwarf', 'dwarf:duergar', 'halfling', 'gnome', 'goblin', 'kobold', 'fairy', 'grung', 'autognome', 'kender', 'harengon', 'verdan'];
  const persona = C.persona = (o, people, r) => {
    const own = (MA.NPC_TRAITS || {})[o.type] || o.type === 'baby-face' ? (MA.NPC_TRAITS || {})[o.type] || YOUNG : HOLY_FACES.includes(o.type) ? HOLY : GRAND_FACES.includes(o.type) ? GRAND : {}; const T = N.traits; const looks = (own.look || T.LOOK).filter((t) => !(SHORT.includes(people) && /^Tall/.test(t)) && !(/elf/.test(people) && /ancient/.test(t)));
    o.description = r.pick(looks) + '. ' + r.pick(own.quirk || T.QUIRK); o.notes = r.pick(own.secret || T.SECRET);
  };

  // ---------------------------------------------------------------- putting someone together
  const current = () => C.here || (MA.app && MA.app.ed && MA.app.ed.kind !== 'world' && MA.app.ed.stl) || null;
  const setPeople = C.setPeople = (o, people, r) => {
    // kenku and triton portraits: no species in older worlds, their own species since the other books came in
    if (o.type === 'kenku-head' || o.type === 'triton-head') { if (LR.fresh(null, 3)) { o.species = o.type === 'kenku-head' ? 'kenku' : 'triton'; o.subrace = ''; } else { delete o.species; delete o.subrace; } return; }
    // branches that are peoples of their own are not picked here, and subraces added later only in worlds made since (rarely: they are the unusual ones)
    if (people === 'human' && mixed()) { o.species = 'human'; o.subrace = C.heritageOf(o.name) || pickHer(r); return; }
    const [id, sub] = people.split(':'), sp = S.get(id), taken = { elf: ['drow'], dwarf: ['duergar'] }[id] || []; let subs = sp && sp.subraces ? sp.subraces.filter((s) => !taken.includes(s.id) && (!s.later || (LR.fresh(null, s.later) && r() < 0.12))) : []; if (!subs.length && sp && sp.subraces) subs = sp.subraces.filter((s) => !taken.includes(s.id) && !s.later); o.species = sp ? id : 'human'; o.subrace = sub || (subs.length ? r.pick(subs).id : '');
  };
  N.makeOld = N.make;
  // as: a role to use. people: a people to use, otherwise one that fits the settlement
  N.make = function (icon, x, y, r, as, people) {
    r = r || U.rng((Math.random() * 1e9) | 0);
    if (!icon || icon === 'random' || !N.byIcon[icon]) { const all = Object.keys(N.byIcon).filter((k) => !N.isMonster(k) && LR.hasIcon(k)); icon = all.length ? r.pick(all) : 'meeple'; }
    if (!as) { const ok = (N.roles[icon] || []).filter((q) => LR.hasKey(icon + '|' + q)); if (ok.length) as = r.pick(ok); }
    const o = N.makeOld(icon, x, y, r, as); if (N.isMonster(icon)) return o;
    const face = LR.faceOf(icon); if (!people || (face && people.split(':')[0] !== face)) people = face || LR.pickPeople(r, current()); if (people === 'human' && mixed()) o.name = ''; setPeople(o, people, r);
    if (o.species === 'human' && o.subrace && mixed()) o.name = C.nameIn(r, o.subrace, formOf(icon, o.role, r)); else
    o.name = C.name(r, icon === 'kenku-head' ? 'kenku' : icon === 'triton-head' ? 'triton' : people, formOf(icon, o.role, r)); persona(o, people, r); return o;
  };

  // The people who run a place are named after its owner: the right people for the name, and a portrait to match
  const PAIRS = { 'old-king': 'queen-crown', 'monk-face': 'nun-face', 'black-knight-helm': 'swordwoman' };
  C.keeper = (o, r) => {
    const who = C.ofName(o.name); if (o.type === 'dwarf-face' && (who.people !== 'dwarf' || who.form === 1)) o.type = o.role === 'Master smith' ? 'blacksmith' : 'meeple'; if (who.form === 1 && PAIRS[o.type]) o.type = PAIRS[o.type];
    setPeople(o, who.people, r); o.color = N.color(o.type); if (!o.description) { const role = o.role; persona(o, who.people, r); o.role = role; } return o;
  };
  // the owner of a new building. The usual human name stays unless someone else lives there
  C.owner = (name, b) => { const r = U.rng(U.hashStr(name + Math.round(b.x || 0) + ',' + Math.round(b.y || 0))); const people = LR.pickPeople(r, current(), null, b) || 'human'; return people === 'human' && read(name).people === 'human' && !mixed() ? name : C.name(r, people, r() < 0.5 ? 0 : 1); };

  const gen0 = MA.TownGen.generate; MA.TownGen.generate = function (stl) { const was = C.here; C.here = stl; try { return gen0.apply(this, arguments); } finally { C.here = was; } };

  // Rerolling brings in the newer mix of humans, also in older worlds; whoever is not rerolled stays as they are.
  // Wrapped once every file has loaded, so these sit outside folk.js and reroll-*.js.
  document.addEventListener('DOMContentLoaded', () => {
    const during = (f) => function () { const was = C.mixing; C.mixing = true; try { return f.apply(this, arguments); } finally { C.mixing = was; } };
    const reroll0 = N.reroll;
    N.reroll = function (ed, o) {
      const before = o.name; during(reroll0).apply(this, arguments); if (o.name === before) return;
      const human = o.species === 'human' || (!o.species && (S.forNpc(o) || {}).id === 'human'); if (!human) return;
      const F = MA.Folk, folk = ed.town && ed.town.folk, p = o.person && folk && folk.who[o.person]; const r = U.rng((Math.random() * 1e9) | 0);
      // someone with no family here gets a whole new name, so they can come from anywhere
      if (p && F && F.kinOf && !F.kinOf(folk, p).length) { const f = C.readName(o.name).form; const was = C.mixing; C.mixing = true; try { o.name = C.nameIn(r, pickHer(r), f < 0 ? r.int(0, 1) : f); } finally { C.mixing = was; } }
      const was = C.mixing; C.mixing = true; try { o.species = 'human'; o.subrace = C.heritageOf(o.name) || o.subrace || pickHer(r); } finally { C.mixing = was; } delete o.skin; MA.app.changed(); MA.ui.refreshPanel();
    };
    const RR = MA.Reroll; if (!RR) return;
    if (RR.town) { const t0 = RR.town; RR.town = function (ed) { const out = during(t0).apply(this, arguments); if (out && ed && ed.stl) ed.stl.mixed = 1; return out; }; }
    if (RR.world) { const w0 = RR.world; RR.world = function (w) { const had = new Set((w.settlements || []).map((q) => q.id)); const out = during(w0).apply(this, arguments); if (out) for (const q of w.settlements || []) if (!had.has(q.id)) q.mixed = 1; return out; }; }
  });
})(window.MA);
