/* D&D Map Builder - the lore of a world: which peoples, jobs, creatures and ranks exist, where each people lives and
   who gets along. The app follows it whenever it makes someone by itself (characters.js, npc-rules.js, leaders.js, cave.js).

   world.loreRules   only what differs from the defaults below, so an untouched world follows the usual lore
     out     { peoples [keys], jobs ['portrait|Role'], ranks [keys] }   what does not exist in this world
     levels  { zone: { people: 'none' | 'rare' | 'some' | 'most' } }    how common a people is in each kind of place
     ties    { 'a~b': 'friend' | 'even' | 'feud' }                      a and b in alphabetical order
     text    the user's own notes
   A people is a species, or one branch of it with a life of its own: 'elf', 'elf:drow', 'orc:half-orc'. */
'use strict';
(function (MA) {
  const U = MA.util, { h, $ } = MA.dom, UI = MA.ui, S = MA.Species;
  const LR = MA.LoreRules = {};

  // ---------------------------------------------------------------- the usual lore
  const PEOPLES = [
    ['human', 'Humans'], ['elf', 'Elves'], ['half-elf', 'Half-elves'], ['dwarf', 'Dwarves'], ['halfling', 'Halflings'], ['gnome', 'Gnomes'], ['orc:half-orc', 'Half-orcs'], ['orc:orc', 'Orcs'],
    ['dragonborn', 'Dragonborn'], ['tiefling', 'Tieflings'], ['aasimar', 'Aasimar'], ['goliath', 'Goliaths'],
    ['elf:drow', 'Dark elves (drow)'], ['dwarf:duergar', 'Grey dwarves (duergar)'], ['goblin', 'Goblins'], ['kobold', 'Kobolds'],
    // from the other books (2026-12-23)
    ['aarakocra', 'Aarakocra'], ['bugbear', 'Bugbears'], ['centaur', 'Centaurs'], ['changeling', 'Changelings'], ['fairy', 'Fairies'], ['firbolg', 'Firbolgs'], ['genasi', 'Genasi'], ['githyanki', 'Githyanki'], ['githzerai', 'Githzerai'], ['harengon', 'Harengon'], ['hobgoblin', 'Hobgoblins'], ['kenku', 'Kenku'], ['lizardfolk', 'Lizardfolk'], ['minotaur', 'Minotaurs'], ['satyr', 'Satyrs'], ['shifter', 'Shifters'], ['tabaxi', 'Tabaxi'], ['tortle', 'Tortles'], ['triton', 'Tritons'], ['yuan-ti', 'Yuan-ti'], ['warforged', 'Warforged'], ['kalashtar', 'Kalashtar'], ['loxodon', 'Loxodons'], ['simic-hybrid', 'Simic hybrids'], ['vedalken', 'Vedalken'], ['leonin', 'Leonin'], ['owlin', 'Owlin'], ['autognome', 'Autognomes'], ['giff', 'Giff'], ['hadozee', 'Hadozee'], ['plasmoid', 'Plasmoids'], ['thri-kreen', 'Thri-kreen'], ['locathah', 'Locathah'], ['grung', 'Grung'], ['verdan', 'Verdan'], ['kender', 'Kender'], ['dhampir', 'Dhampirs'], ['hexblood', 'Hexbloods'], ['reborn', 'Reborn'],
  ];
  const BRANCHES = { elf: ['drow'], dwarf: ['duergar'], orc: ['orc', 'half-orc'] };
  const ZONES = LR.ZONES = [
    { key: 'common', name: 'Towns & villages' }, { key: 'elven', name: 'Elven places', types: ['elven'] }, { key: 'dwarven', name: 'Dwarven places', types: ['dwarven'] },
    { key: 'halfling', name: 'Halfling places', types: ['halfling'] }, { key: 'wild', name: 'Camps, coves & forts', types: ['pirate_cove', 'nomad_camp', 'frontier_fort'] },
  ];
  const WEIGHT = { none: 0, few: 0.5, rare: 2, some: 9, most: 60 }, LEVELS = [['none', 'None'], ['few', 'Very rare'], ['rare', 'Rare'], ['some', 'Some'], ['most', 'Most']];
  const USUAL = {
    common: { human: 'most', elf: 'some', 'half-elf': 'some', dwarf: 'some', halfling: 'some', gnome: 'some', 'orc:half-orc': 'rare', dragonborn: 'rare', tiefling: 'rare', aasimar: 'rare', goliath: 'rare', tabaxi: 'few', firbolg: 'few', genasi: 'few', changeling: 'few', kenku: 'few', tortle: 'few', harengon: 'few', hobgoblin: 'few', bugbear: 'few', shifter: 'few', warforged: 'few', lizardfolk: 'few', minotaur: 'few', triton: 'few', owlin: 'few', satyr: 'few', centaur: 'few', kender: 'few' },
    elven: { elf: 'most', 'half-elf': 'some', human: 'rare', gnome: 'rare', halfling: 'rare', firbolg: 'few', fairy: 'few', satyr: 'few', harengon: 'few', owlin: 'few', centaur: 'few' },
    dwarven: { dwarf: 'most', gnome: 'some', human: 'rare', halfling: 'rare', goliath: 'rare', warforged: 'few', minotaur: 'few' },
    halfling: { halfling: 'most', gnome: 'some', human: 'some', 'half-elf': 'rare', dwarf: 'rare', elf: 'rare', harengon: 'few', tortle: 'few', kender: 'few' },
    wild: { human: 'most', 'orc:half-orc': 'some', dwarf: 'some', 'half-elf': 'some', halfling: 'rare', elf: 'rare', gnome: 'rare', 'orc:orc': 'rare', goblin: 'rare', goliath: 'some', dragonborn: 'rare', tiefling: 'rare', bugbear: 'rare', hobgoblin: 'rare', lizardfolk: 'rare', tabaxi: 'rare', kenku: 'rare', tortle: 'rare', minotaur: 'rare', shifter: 'rare', aarakocra: 'few', triton: 'few', locathah: 'few', grung: 'few', 'yuan-ti': 'few', centaur: 'few', satyr: 'few', giff: 'few', hadozee: 'few' },
  };
  const TIES = { 'elf~elf:drow': 'feud', 'dwarf~dwarf:duergar': 'feud', 'dwarf~orc:orc': 'feud', 'elf~orc:orc': 'feud', 'dwarf~goblin': 'feud', 'goblin~human': 'feud', 'goblin~halfling': 'feud', 'gnome~kobold': 'feud', 'elf~half-elf': 'friend', 'half-elf~human': 'friend', 'gnome~halfling': 'friend', 'dwarf~gnome': 'friend', 'halfling~human': 'friend', 'dragonborn~kobold': 'friend', 'aasimar~tiefling': 'feud', 'dwarf~goliath': 'friend',
    'githyanki~githzerai': 'feud', 'bugbear~goblin': 'friend', 'goblin~hobgoblin': 'friend', 'elf~hobgoblin': 'feud', 'elf~firbolg': 'friend', 'fairy~satyr': 'friend', 'halfling~harengon': 'friend', 'halfling~kender': 'friend', 'human~yuan-ti': 'feud', 'aarakocra~kenku': 'friend', 'locathah~triton': 'friend', 'dhampir~reborn': 'friend' };
  // seafarers only turn up where there is a shore
  const SEAFOLK = ['triton-head|Triton envoy', 'triton-head|Sea-folk trader', 'pirate-captain|Pirate captain', 'pirate-captain|Smuggler', 'pirate-captain|Ship\'s captain', 'meeple|Ferryman', 'ship-wheel|Sailor', 'ship-wheel|Deckhand'];
  const COVE = ['pirate-hat|Pirate', 'pirate-hat|Pirate bosun']; // at home only in a pirate cove

  // ---------------------------------------------------------------- reading the rules
  const world = () => MA.app && MA.app.world;
  // the rules of the open world. A settlement of a map that is still being made follows the usual lore
  const rulesFor = (stl) => { const w = world(); return (w && (!stl || w.settlements.includes(stl)) && w.loreRules) || {}; };
  const isOut = (kind, key, rules) => { const o = (rules || rulesFor()).out; return !!o && !!o[kind] && o[kind].includes(key); };
  LR.peoples = () => PEOPLES.map(([key, name]) => ({ key, name, icon: S.get(key.split(':')[0]).icon })).concat(S.custom().map((s) => ({ key: s.id, name: s.name, icon: MA.icon && window.GAME_ICONS[s.icon] ? s.icon : 'meeple' })));
  LR.nameOf = (key) => { const p = LR.peoples().find((x) => x.key === key); return p ? p.name : key; };
  LR.keyOf = (species, sub) => ((BRANCHES[species] || []).includes(sub) ? species + ':' + sub : species === 'orc' ? 'orc:half-orc' : species);
  LR.hasPeople = (key, rules) => !isOut('peoples', key, rules);
  // the peoples a portrait can only be: the elf face is an elf, the orc head an orc. Empty for portraits that suit anyone
  const FACE = { 'dwarf-face': 'dwarf', 'dwarf-king': 'dwarf', 'woman-elf-face': 'elf', 'elf-helmet': 'elf', 'goblin-head': 'goblin', 'orc-head': 'orc:orc' };
  LR.faceOf = (icon) => FACE[icon] || '';
  LR.hasKey = (key, rules) => { const icon = key.slice(0, key.indexOf('|')); return !isOut('jobs', key, rules) && (!FACE[icon] || LR.hasPeople(FACE[icon], rules)); };
  LR.hasIcon = (icon) => { const roles = MA.NPCS.roles[icon]; return !roles || roles.some((q) => LR.hasKey(icon + '|' + q)); };
  LR.hasNpc = (o) => !o.species || o.species === 'none' || LR.hasPeople(LR.keyOf(o.species, o.subrace));
  const CULTURE = { elf: 'elf', dwarf: 'dwarf', orc: 'orc:orc', goblin: 'goblin' };
  LR.hasRank = (k) => { const c = MA.Leaders.RANKS[k].culture; return !isOut('ranks', k) && (!CULTURE[c] || LR.hasPeople(CULTURE[c])) && (c !== 'undead' || LR.hasIcon('crowned-skull')); };

  const zoneOf = (stl) => { const z = stl && ZONES.find((q) => (q.types || []).includes(stl.type)); return z ? z.key : 'common'; };
  // peoples added later (the rest of the Player's Handbook, 2026-12-23) only turn up by themselves in worlds made since, so
  // older worlds keep the cast they had. The user can bring them in through the Lore dialog (an own level wins).
  // world.peoples: 2 = made since the rest of the Player's Handbook came in, 3 = since the species of the other books did, 4 = since humans have heritages (all 2026-12-23).
  const LATER = LR.LATER = { dragonborn: 2, tiefling: 2, aasimar: 2, goliath: 2 }; for (const [k] of PEOPLES) if (S.get(k.split(':')[0]) && S.get(k.split(':')[0]).later) LATER[k] = S.get(k.split(':')[0]).later;
  const fresh = (stl, v) => { const w = world(); return !w || (!!stl && !w.settlements.includes(stl)) || (w.peoples || 0) >= (v || 2); };
  LR.fresh = fresh;
  const late = (key, stl) => !!LATER[key] && !fresh(stl, LATER[key]); // came after this world was made
  LR.late = late;
  // sea-folk only turn up by themselves where there is a shore
  const SEAPEOPLE = ['triton', 'locathah'];
  // a settlement can have levels of its own (settlement-folk.js)
  const ownLevel = (key, stl) => (stl && stl.folkRules && stl.folkRules.levels && stl.folkRules.levels[key]) || '';
  LR.barred = (key, stl) => ownLevel(key, stl) === 'none';
  LR.loreLevel = (key, stl) => level(rulesFor(stl), zoneOf(stl), key, stl);
  const level = (rules, zone, key, stl) => { const own = (rules.levels || {})[zone]; if (own && own[key]) return own[key]; if (late(key, stl)) return 'none'; if (SEAPEOPLE.includes(key) && stl && !LR.coastal(stl)) return 'none'; return USUAL[zone][key] || 'none'; };
  if (MA.World && MA.World.create) { const create0 = MA.World.create; MA.World.create = function () { const w = create0.apply(this, arguments); w.peoples = 4; return w; }; }
  LR.coastal = (stl) => { if (!stl) return true; const d = MA.SETTLEMENTS[stl.type] || {}; return !!d.coastal || stl.type === 'port'; };
  LR.fitsPlace = (key, stl) => (LR.coastal(stl) || !SEAFOLK.includes(key)) && (!COVE.includes(key) || (!!stl && stl.type === 'pirate_cove'));
  const pair = (a, b) => (a < b ? a + '~' + b : b + '~' + a);
  const tie = (rules, a, b) => (rules.ties || {})[pair(a, b)] || TIES[pair(a, b)] || 'even';
  LR.tie = (a, b, stl) => (a === b ? 'even' : tie(rulesFor(stl), a, b));
  // the settlement a building stands in
  LR.settlementOf = (b) => { const w = world(); if (!w || !b) return null; return w.settlements.find((s) => { const t = s.townId && w.towns[s.townId]; return t && t.objects.some((o) => o === b || o.id === b.id); }) || null; };
  // a people for someone new in this settlement. present: peoples already in the room, whose enemies stay away.
  // b: the building, when it keeps peoples out (npc-rules.js); null when nobody is left
  LR.pickPeople = (r, stl, present, b) => {
    const out = (b && b.folkBlock) || [], rules = rulesFor(stl), zone = zoneOf(stl); const pool = LR.peoples().map((p) => [p.key, LR.hasPeople(p.key, rules) && !out.includes(p.key) && !(present || []).some((q) => q !== p.key && tie(rules, p.key, q) === 'feud') ? WEIGHT[ownLevel(p.key, stl) || level(rules, zone, p.key, stl)] : 0]);
    let t = r() * pool.reduce((a, p) => a + p[1], 0); for (const [key, w] of pool) { t -= w; if (w && t <= 0) return key; }
    const left = LR.peoples().filter((p) => LR.hasPeople(p.key, rules) && !LR.barred(p.key, stl) && (!out.length || (!out.includes(p.key) && (ownLevel(p.key, stl) || level(rules, zone, p.key, stl)) !== 'none'))), own = left.filter((p) => ['some', 'most'].includes(ownLevel(p.key, stl))); return (own[0] || left.find((p) => level(rules, zone, p.key, stl) !== 'none') || left[0] || (out.length ? { key: null } : { key: 'human' })).key;
  };

  // ---------------------------------------------------------------- the Lore dialog
  const TABS = [['peoples', 'Peoples'], ['ties', 'Who gets along'], ['jobs', 'Jobs & creatures'], ['ranks', 'Ranks'], ['text', 'Your notes']];
  LR.dialog = async () => {
    const w = world(); if (!w) return; const d = JSON.parse(JSON.stringify(w.loreRules || {})); d.out = Object.assign({ peoples: [], jobs: [], ranks: [] }, d.out); d.levels = d.levels || {}; d.ties = d.ties || {};
    const flip = (kind, key, on) => { const a = d.out[kind], i = a.indexOf(key); if (on && i >= 0) a.splice(i, 1); else if (!on && i < 0) a.push(key); };
    const select = (label, opts, value, onPick) => { const s = h('select', { 'aria-label': label }, opts.map(([k, t]) => h('option', { value: k, selected: k === value }, t))); s.addEventListener('change', () => onPick(s.value)); return s; };
    const tick = (label, on, onPick) => { const c = h('input', { type: 'checkbox', checked: on, 'aria-label': label }); c.addEventListener('change', () => onPick(c.checked)); return h('label', { class: 'nr-cell' }, c); };
    const face = (p) => h('span', { class: 'nr-name', html: MA.icon.svg(p.icon) + `<span>${U.esc(p.name)}</span>` });
    let from = 'human';
    const PAGES = {
      peoples: () => h('div', {}, h('p', {}, 'Choose who exists in this world, and how common they are in each kind of settlement.'), fresh(null, 3) ? null : h('p', { class: 'hint' }, 'Some peoples came after this world was made (' + LR.peoples().filter((p) => late(p.key)).map((p) => p.name).join(', ') + '), so they are set to None here and nobody already living in it changes. Raise them to have them turn up in new rooms and towns.'), h('div', { class: 'nr-table lr-peoples' },
        h('div', { class: 'nr-row nr-top' }, h('span', {}, 'People'), h('span', { class: 'nr-col' }, 'Exists'), ZONES.map((z) => h('span', { class: 'nr-col' }, z.name))),
        LR.peoples().map((p) => h('div', { class: 'nr-row' }, face(p), tick(p.name + ' exist', LR.hasPeople(p.key, d), (on) => { flip('peoples', p.key, on); show(); }), ZONES.map((z) => { const s = select(p.name + ' in ' + z.name, LEVELS, level(d, z.key, p.key), (v) => { const own = d.levels[z.key] = d.levels[z.key] || {}; const def = late(p.key) ? 'none' : (USUAL[z.key][p.key] || 'none'); if (v === def) delete own[p.key]; else own[p.key] = v; }); s.disabled = !LR.hasPeople(p.key, d); return h('span', { class: 'lr-sel' }, s); }))))),
      ties: () => { const ps = LR.peoples().filter((p) => LR.hasPeople(p.key, d)); if (!ps.some((p) => p.key === from)) from = ps.length ? ps[0].key : ''; return h('div', {}, h('p', {}, 'Peoples with a feud are never put in the same room by the app.'), h('label', { class: 'fld' }, h('span', {}, 'People'), select('People', ps.map((p) => [p.key, p.name]), from, (v) => { from = v; show(); })),
        h('div', { class: 'nr-table lr-ties' }, ps.filter((p) => p.key !== from).map((p) => h('div', { class: 'nr-row' }, face(p), h('span', { class: 'lr-sel' }, select(LR.nameOf(from) + ' and ' + p.name, [['friend', 'Friends'], ['even', 'Neutral'], ['feud', 'Feud']], tie(d, from, p.key), (v) => { const k = pair(from, p.key); if (v === (TIES[k] || 'even')) delete d.ties[k]; else d.ties[k] = v; })))))); },
      jobs: () => h('div', {}, h('p', {}, 'Untick anyone who does not exist in this world. Click a character to choose between their roles.'), MA.NPCRules.table([{ name: 'Exists', get: (k) => !d.out.jobs.includes(k), set: (k, on) => flip('jobs', k, on), off: (k) => { const f = LR.faceOf(k.slice(0, k.indexOf('|'))); return f && !LR.hasPeople(f, d) ? LR.nameOf(f) + ' do not exist in this world' : ''; } }])),
      ranks: () => { const groups = {}; for (const k in MA.Leaders.RANKS) (groups[MA.Leaders.RANKS[k].group] = groups[MA.Leaders.RANKS[k].group] || []).push(k); return h('div', {}, h('p', {}, 'Untick the titles nobody holds in this world. They are no longer offered, and courts are made without them.'), h('div', { class: 'nr-table lr-ties' }, Object.entries(groups).map(([g, ks]) => [h('div', { class: 'nr-row nr-group' }, h('b', {}, g), h('span', {})), ks.map((k) => h('div', { class: 'nr-row' }, h('span', { class: 'nr-name' }, MA.Leaders.RANKS[k].label), tick(MA.Leaders.RANKS[k].label, !d.out.ranks.includes(k), (on) => flip('ranks', k, on))))]).flat(2))); },
      text: () => { const t = h('textarea', { rows: 14, 'aria-label': 'Your notes', placeholder: 'History, gods, customs, laws, how magic works…' }, d.text || ''); t.addEventListener('input', () => { d.text = t.value; }); return h('div', {}, h('p', {}, 'Your own notes on this world. They are saved with the map.'), h('div', { class: 'fld' }, t)); },
    };
    let tab = 'peoples'; const page = h('div', { class: 'lr-page' }), bar = h('div', { class: 'lr-tabs', role: 'tablist' }, TABS.map(([k, t]) => h('button', { type: 'button', role: 'tab', 'data-tab': k, onclick: () => { tab = k; show(); } }, t)));
    const show = () => { const at = page.dataset.tab === tab && page.querySelector('.nr-table') ? page.querySelector('.nr-table').scrollTop : 0; page.dataset.tab = tab; page.replaceChildren(PAGES[tab]()); for (const b of bar.children) b.setAttribute('aria-selected', String(b.dataset.tab === tab)); const q = page.querySelector('.nr-table'); if (q) q.scrollTop = at; }; show();
    const body = h('div', {}, bar, page, UI.buttons([{ label: 'Back to the usual lore', action: () => { d.out = { peoples: [], jobs: [], ranks: [] }; d.levels = {}; d.ties = {}; show(); } }]));
    const ok = await MA.dom.modal({ title: 'The lore of ' + w.name, body, wide: true, buttons: [{ label: 'Cancel', value: false }, { label: 'Save', primary: true, value: true }] }); if (!ok) return;
    for (const z in d.levels) if (!Object.keys(d.levels[z]).length) delete d.levels[z];
    w.loreRules = d; MA.app.changed(); UI.buildToolbar(); UI.refreshPanel(); await MA.NPCRules.review(null, 'Lore saved.');
  };

  // called by npc-rules.js, once the button it belongs next to is there
  LR.addButton = () => { const ref = $('#btn-npcs') || $('#btn-explore'); if (ref) ref.after(h('button', { id: 'btn-lore', class: 'tb sp-tb', title: 'Lore: the peoples, jobs, creatures and ranks of this world, where they live and who gets along', html: MA.icon.svg('spell-book') + '<span>Lore</span>', onclick: LR.dialog })); };
})(window.MA);
