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
  };
  // peoples who share names with others: a random one of these lists for the first name and for the family name
  const MIXED = { 'half-elf': [['human', 'elf'], ['human', 'elf']], 'orc:half-orc': [['human', 'orc:orc'], ['human']] };
  C.names = NAMES; C.mixed = MIXED;
  const FIRST = {}, LAST = {}; for (const k in NAMES) { for (const n of NAMES[k][0]) FIRST[n] = [k, 0]; for (const n of NAMES[k][1]) FIRST[n] = [k, 1]; for (const n of NAMES[k][2]) LAST[n] = k; }
  C.name = (r, people, form) => {
    const mix = MIXED[people], a = NAMES[mix ? r.pick(mix[0]) : people] || NAMES.human, b = NAMES[mix ? r.pick(mix[1]) : people] || NAMES.human; return r.pick(a[form]) + ' ' + r.pick(b[2]);
  };
  // the people a name belongs to, and its form (0 masculine, 1 feminine, -1 either). Names the user made up count as human
  C.ofName = (name) => { const who = read(name); if (!LR.hasPeople(who.people)) { const near = { elf: 'half-elf', 'orc:orc': 'orc:half-orc' }[who.people]; who.people = near && LR.hasPeople(near) ? near : 'human'; } return who; };
  const read = C.readName = (name) => { // the same, whoever exists in this world
    const [a, ...rest] = String(name || '').trim().split(/\s+/), z = rest.pop(), f = FIRST[a], one = f && f[0], two = LAST[z]; const form = f ? f[1] : -1;
    if (one && two && one !== two) { const both = [one, two]; if (both.includes('human') && both.includes('elf')) return { people: 'half-elf', form }; if (both.includes('human') && both.includes('orc:orc')) return { people: 'orc:half-orc', form }; }
    const p = one && one !== 'human' ? one : two || one; return { people: !p || p === 'kenku' || p === 'triton' ? 'human' : p, form };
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
  const HOLY_FACES = ['monk-face', 'nun-face', 'sun-priest'], GRAND_FACES = ['old-king', 'queen-crown', 'meeple-king', 'dwarf-king'], SHORT = ['dwarf', 'dwarf:duergar', 'halfling', 'gnome', 'goblin', 'kobold'];
  const persona = C.persona = (o, people, r) => {
    const own = o.type === 'baby-face' ? YOUNG : HOLY_FACES.includes(o.type) ? HOLY : GRAND_FACES.includes(o.type) ? GRAND : {}; const T = N.traits; const looks = (own.look || T.LOOK).filter((t) => !(SHORT.includes(people) && /^Tall/.test(t)) && !(/elf/.test(people) && /ancient/.test(t)));
    o.description = r.pick(looks) + '. ' + r.pick(own.quirk || T.QUIRK); o.notes = r.pick(own.secret || T.SECRET);
  };

  // ---------------------------------------------------------------- putting someone together
  const current = () => C.here || (MA.app && MA.app.ed && MA.app.ed.kind !== 'world' && MA.app.ed.stl) || null;
  const setPeople = C.setPeople = (o, people, r) => {
    if (o.type === 'kenku-head' || o.type === 'triton-head') { delete o.species; delete o.subrace; return; }
    const [id, sub] = people.split(':'), sp = S.get(id), taken = { elf: ['drow'], dwarf: ['duergar'] }[id] || []; const subs = sp && sp.subraces ? sp.subraces.filter((s) => !taken.includes(s.id)) : []; o.species = sp ? id : 'human'; o.subrace = sub || (subs.length ? r.pick(subs).id : '');
  };
  N.makeOld = N.make;
  // as: a role to use. people: a people to use, otherwise one that fits the settlement
  N.make = function (icon, x, y, r, as, people) {
    r = r || U.rng((Math.random() * 1e9) | 0);
    if (!icon || icon === 'random' || !N.byIcon[icon]) { const all = Object.keys(N.byIcon).filter((k) => !N.isMonster(k) && LR.hasIcon(k)); icon = all.length ? r.pick(all) : 'meeple'; }
    if (!as) { const ok = (N.roles[icon] || []).filter((q) => LR.hasKey(icon + '|' + q)); if (ok.length) as = r.pick(ok); }
    const o = N.makeOld(icon, x, y, r, as); if (N.isMonster(icon)) return o;
    const face = LR.faceOf(icon); if (!people || (face && people.split(':')[0] !== face)) people = face || LR.pickPeople(r, current()); setPeople(o, people, r);
    o.name = C.name(r, icon === 'kenku-head' ? 'kenku' : icon === 'triton-head' ? 'triton' : people, formOf(icon, o.role, r)); persona(o, people, r); return o;
  };

  // The people who run a place are named after its owner: the right people for the name, and a portrait to match
  const PAIRS = { 'old-king': 'queen-crown', 'monk-face': 'nun-face', 'black-knight-helm': 'swordwoman' };
  C.keeper = (o, r) => {
    const who = C.ofName(o.name); if (o.type === 'dwarf-face' && (who.people !== 'dwarf' || who.form === 1)) o.type = o.role === 'Master smith' ? 'blacksmith' : 'meeple'; if (who.form === 1 && PAIRS[o.type]) o.type = PAIRS[o.type];
    setPeople(o, who.people, r); o.color = N.color(o.type); if (!o.description) { const role = o.role; persona(o, who.people, r); o.role = role; } return o;
  };
  // the owner of a new building. The usual human name stays unless someone else lives there
  C.owner = (name, b) => { const r = U.rng(U.hashStr(name + Math.round(b.x || 0) + ',' + Math.round(b.y || 0))); const people = LR.pickPeople(r, current()); return people === 'human' && read(name).people === 'human' ? name : C.name(r, people, r() < 0.5 ? 0 : 1); };

  const gen0 = MA.TownGen.generate; MA.TownGen.generate = function (stl) { const was = C.here; C.here = stl; try { return gen0.apply(this, arguments); } finally { C.here = was; } };
})(window.MA);
