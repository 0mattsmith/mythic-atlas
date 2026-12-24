/* D&D Map Builder - royalty and leaders: kings, queens, warchiefs, generals, captains and their courts.
   The rules and data are here; the panels, map marks and 3D crowns are in leaders-ui.js.

   world.leaders[]  { id, rank, form, name, title, type (portrait), species, subrace, skin, color, description, notes, hidden,
                      realm (text, the same text as a settlement's owner or an army's faction),
                      seat (settlement id), home (building id in that settlement), army (army marker id), heir (leader id), fate,
                      land (leaders-land.js), spouse (leader id, set on both), parents [leader ids, up to two] }
   settlement.capital = the realm it is the capital of. It only counts while that realm still holds the settlement.
   A leader is the one true record. The character standing in a building (npc token with leaderId) and the commander
   entry on an army (commanders[].leaderId) are copies that L.sync keeps up to date.
   home: undefined = find one when the town is next opened, '' = the user wants none. */
'use strict';
(function (MA) {
  const U = MA.util;
  const L = MA.Leaders = {};

  // ---------------------------------------------------------------- ranks
  // titles: masculine, feminine, neutral (or just one). 'Short|Long' = "Short Name" in front of a name, "Long" as a role.
  // tier: who outranks whom. of: what they lead, a realm or one settlement. mark: 'crown' | 'dark' | 'star' | '' on the map.
  // homes: building types they live in, best first.
  const CASTLE = ['fortress', 'noble_estate', 'mansion', 'stone_house'], MANOR = ['noble_estate', 'mansion', 'stone_house', 'wooden_house'], ARMS = ['barracks', 'fortress', 'gate', 'guard_tower'], FAITH = ['temple', 'shrine'], MAGIC = ['wizard_tower', 'magic_academy', 'noble_estate', 'mansion'], HALL = ['mansion', 'stone_house', 'inn', 'wooden_house'];
  const KING = ['old-king', 'queen-crown', 'meeple-king'], SOLDIER = ['black-knight-helm', 'swordwoman', 'visored-helm'];
  const R = (group, label, tier, titles, o) => Object.assign({ group, label, tier, titles, of: 'realm', mark: '', icons: KING, homes: CASTLE, address: 'My Lord', rules: false, leads: false }, o);
  const RANKS = L.RANKS = {
    emperor: R('Royalty', 'Emperor / Empress', 100, ['Emperor', 'Empress', 'Sovereign'], { rules: true, mark: 'crown', address: 'Your Imperial Majesty' }),
    high_king: R('Royalty', 'High King / High Queen', 95, ['High King', 'High Queen', 'High Sovereign'], { rules: true, mark: 'crown', address: 'Your High Majesty' }),
    king: R('Royalty', 'King / Queen', 90, ['King', 'Queen', 'Monarch'], { rules: true, mark: 'crown', address: 'Your Majesty' }),
    regent: R('Royalty', 'Regent', 85, ['Lord Regent', 'Lady Regent', 'Regent'], { rules: true, mark: 'crown', address: 'Your Grace' }),
    consort: R('Royalty', 'Royal consort', 70, ['Prince|Prince Consort', 'Queen|Queen Consort', 'Consort|Royal Consort'], { mark: 'crown', address: 'Your Majesty' }),
    prince: R('Royalty', 'Prince / Princess', 65, ['Prince', 'Princess', 'Royal Heir'], { mark: 'crown', icons: ['meeple-king', 'queen-crown', 'meeple-king'], address: 'Your Highness' }),

    elf_ruler: R('Rulers of other peoples', 'Elven King / Queen', 90, ['King|Elven King', 'Queen|Elven Queen', 'Sovereign|Elven Sovereign'], { rules: true, mark: 'crown', culture: 'elf', icons: ['elf-helmet', 'woman-elf-face', 'woman-elf-face'], address: 'Your Majesty' }),
    dwarf_ruler: R('Rulers of other peoples', 'Dwarf King / Queen under the Mountain', 90, ['King|King under the Mountain', 'Queen|Queen under the Mountain', 'High Thane'], { rules: true, mark: 'crown', culture: 'dwarf', icons: ['dwarf-king', 'dwarf-king', 'dwarf-king'], address: 'Your Majesty' }),
    thane: R('Rulers of other peoples', 'Dwarf Thane', 60, ['Thane'], { rules: true, leads: true, culture: 'dwarf', icons: ['dwarf-king'], address: 'My Thane' }),
    warchief: R('Rulers of other peoples', 'Orc Warchief', 80, ['Warchief'], { rules: true, leads: true, mark: 'crown', culture: 'orc', icons: ['orc-head'], address: 'Warchief' }),
    goblin_king: R('Rulers of other peoples', 'Goblin King / Queen', 75, ['Goblin King', 'Goblin Queen', 'Goblin Boss'], { rules: true, leads: true, mark: 'crown', culture: 'goblin', icons: ['goblin-head'], address: 'Your Most Horribleness' }),
    jarl: R('Rulers of other peoples', 'Jarl', 75, ['Jarl'], { rules: true, leads: true, mark: 'crown', culture: 'north', icons: ['viking-head'], address: 'My Jarl' }),
    pirate_king: R('Rulers of other peoples', 'Pirate King / Queen', 75, ['Pirate King', 'Pirate Queen', 'Corsair Lord'], { rules: true, leads: true, mark: 'crown', icons: ['pirate-captain'], homes: ['tavern', 'harbour'].concat(HALL), address: 'Captain' }),
    lich: R('Rulers of other peoples', 'Lich Lord', 90, ['Lich Lord', 'Lich Queen', 'Dread Sovereign'], { rules: true, leads: true, mark: 'dark', culture: 'undead', icons: ['crowned-skull'], homes: ['ancient_ruins', 'wizard_tower'].concat(CASTLE), address: 'Dread Majesty' }),

    duke: R('Nobility', 'Duke / Duchess', 60, ['Duke', 'Duchess', 'Peer'], { rules: true, homes: CASTLE, address: 'Your Grace' }),
    count: R('Nobility', 'Count / Countess', 52, ['Count', 'Countess', 'Peer'], { rules: true, homes: MANOR }),
    baron: R('Nobility', 'Baron / Baroness', 46, ['Baron', 'Baroness', 'Peer'], { of: 'town', rules: true, homes: MANOR }),
    lord: R('Nobility', 'Lord / Lady', 42, ['Lord', 'Lady', 'Noble'], { of: 'town', rules: true, homes: MANOR }),

    marshal: R('Military', 'Lord-Commander', 58, ['Lord-Commander', 'Lady-Commander', 'High Commander'], { leads: true, mark: 'star', icons: SOLDIER, homes: ARMS, address: 'Lord-Commander' }),
    general: R('Military', 'General', 56, ['General'], { leads: true, mark: 'star', icons: SOLDIER, homes: ARMS, address: 'General' }),
    admiral: R('Military', 'Admiral', 55, ['Admiral'], { leads: true, mark: 'star', icons: ['pirate-captain'], homes: ['harbour'].concat(ARMS), address: 'Admiral' }),
    commander: R('Military', 'Commander', 50, ['Commander'], { leads: true, mark: 'star', icons: SOLDIER, homes: ARMS, address: 'Commander' }),
    grandmaster: R('Military', 'Grand Master of a knightly order', 48, ['Grand Master'], { leads: true, mark: 'star', icons: ['visored-helm'], homes: ['temple'].concat(ARMS), address: 'Grand Master' }),
    guard_captain: R('Military', 'Captain of the Guard', 36, ['Captain|Captain of the Guard'], { of: 'town', leads: true, icons: SOLDIER, homes: ['barracks', 'guard_tower', 'gate', 'fortress'], address: 'Captain' }),
    merc_captain: R('Military', 'Mercenary Captain', 34, ['Captain|Mercenary Captain'], { leads: true, icons: ['swordwoman', 'swordwoman'], homes: ['tavern', 'inn', 'barracks'], address: 'Captain' }),

    chancellor: R('Court and council', 'Chancellor', 45, ['Chancellor'], { icons: ['old-king', 'person'], homes: MANOR, address: 'Your Excellency' }),
    court_mage: R('Court and council', 'Court Mage', 44, ['Magister|Court Mage'], { icons: ['wizard-face', 'witch-face'], homes: MAGIC, address: 'Magister' }),
    spymaster: R('Court and council', 'Spymaster', 40, ['Spymaster'], { icons: ['hooded-figure'], homes: ['tavern'].concat(HALL), address: 'nothing at all, if you are wise' }),
    treasurer: R('Court and council', 'Treasurer', 38, ['Treasurer|Royal Treasurer'], { icons: ['person'], homes: MANOR, address: 'Honoured Treasurer' }),
    herald: R('Court and council', 'Herald', 30, ['Herald|Royal Herald'], { icons: ['jester-hat', 'person'], homes: HALL, address: 'Herald' }),

    high_priest: R('Faith, magic and town', 'High Priest / Priestess', 47, ['High Priest', 'High Priestess', 'Voice of the Temple'], { of: 'town', icons: ['monk-face', 'nun-face', 'sun-priest'], homes: FAITH, address: 'Your Holiness' }),
    archmage: R('Faith, magic and town', 'Archmage', 47, ['Archmage'], { of: 'town', icons: ['wizard-face', 'witch-face'], homes: ['magic_academy', 'wizard_tower'], address: 'Archmage' }),
    mayor: R('Faith, magic and town', 'Mayor', 35, ['Mayor'], { of: 'town', rules: true, icons: ['person', 'person'], homes: HALL, address: 'Your Worship' }),
    elder: R('Faith, magic and town', 'Village Elder', 32, ['Elder|Village Elder'], { of: 'town', rules: true, icons: ['pilgrim-hat', 'witch-face'], homes: ['wooden_house', 'cottage', 'stone_house'], address: 'Elder' }),
    guildmaster: R('Faith, magic and town', 'Guildmaster', 31, ['Guildmaster'], { of: 'town', icons: ['person', 'meeple-king'], homes: ['trading_post', 'general_store'].concat(HALL), address: 'Guildmaster' }),
  };
  const rankOf = L.rank = (l) => RANKS[l && l.rank] || RANKS.lord;
  // ranks that exist in this world (lore-rules.js)
  L.hasRank = (k) => !MA.LoreRules || MA.LoreRules.hasRank(k);
  // select options for a rank picker, grouped. keep: a rank to offer even if this world has none
  L.rankOptions = (keep) => { const g = {}; for (const k in RANKS) if (k === keep || L.hasRank(k)) (g[RANKS[k].group] = g[RANKS[k].group] || []).push([k, RANKS[k].label]); return Object.entries(g).map(([group, items]) => ({ group, items })); };

  // ---------------------------------------------------------------- names and character
  const NAMES = {
    human: [['Aldric', 'Baldwin', 'Cedric', 'Edwin', 'Garrick', 'Leofric', 'Magnus', 'Osric', 'Roderick', 'Ulric'], ['Celia', 'Elowen', 'Isolde', 'Maerwyn', 'Matilda', 'Rowena', 'Sabine', 'Vera', 'Ysolt', 'Brena']],
    elf: [['Caelir', 'Elandor', 'Faelar', 'Ilvaris', 'Thaeron'], ['Aeliana', 'Ilyana', 'Miravel', 'Saevel', 'Thessaly']],
    dwarf: [['Brokk', 'Dorrak', 'Hargrim', 'Kazdin', 'Torvin'], ['Brunhild', 'Dagna', 'Helga', 'Marda', 'Sigrun']],
    orc: [['Grukk', 'Krag', 'Mozgob', 'Thrakka', 'Ushnar'], ['Druuk', 'Ghasha', 'Shura', 'Vola', 'Yazga']],
    goblin: [['Grizzle', 'Nobbit', 'Skrag', 'Snik'], ['Mogga', 'Nix', 'Pikka', 'Ziz']],
    north: [['Eirik', 'Ragnvald', 'Sigurd', 'Torsten'], ['Astrid', 'Freydis', 'Ingrid', 'Sigrid']],
    undead: [['Kazrath', 'Morthis', 'Ulthane', 'Vexilor'], ['Malvessa', 'Nerezza', 'Sablewyn', 'Ysmera']],
  };
  const BYNAMES = {
    human: ['the Bold', 'the Wise', 'the Just', 'the Pious', 'the Young', 'Ironhand', 'the Unready', 'the Lionheart', 'the Silent'], elf: ['Moonwhisper', 'of the Silver Boughs', 'Starweaver', 'the Evergreen'], dwarf: ['Ironbrow', 'Stonefist', 'Goldvein', 'Anvilborn'],
    orc: ['Skullsplitter', 'Ironjaw', 'the Red', 'the Cruel'], goblin: ['the Sneaky', 'Three-Teeth', 'the Mostly Clever', 'Ratbiter'], north: ['Bearcloak', 'Frostbeard', 'the Seafarer', 'Half-Hand'], undead: ['the Undying', 'the Pale', 'of the Black Tower', 'the Hollow'],
  };
  const HOUSES = ['Ashdown', 'Blackwood', 'Dunmore', 'Emberly', 'Fairwind', 'Greaves', 'Oakheart', 'Ravenscar', 'Stonebridge', 'Whitlock', 'Coldiron', 'Longbarrow'];
  const SPECIES = { elf: ['elf', 'high'], dwarf: ['dwarf', 'mountain'], orc: ['orc', 'orc'], goblin: ['goblin', ''], undead: ['none', ''], human: ['human', ''], north: ['human', ''] };
  const MANNER = {
    rule: ['Rules by old law and keeps every oath, whatever it costs.', 'Loved by the common folk, distrusted by the nobles.', 'Won the crown young and has never felt safe wearing it.', 'Generous at table, merciless in council.', 'Listens to everyone and trusts no one.', 'Dreams of joining the old lands under one banner.'],
    lead: ['Eats with the soldiers and knows them by name.', 'Has never lost a siege and says so often.', 'Plans every march three ways and expects the fourth.', 'Rose from the ranks and has the scars to prove it.', 'Loyal to the crown, less so to whoever wears it.', 'Would rather win by patience than by blood.'],
    court: ['Knows every secret in the hall and the price of each.', 'Speaks softly, and the whole room goes quiet.', 'Keeps careful ledgers of favours owed.', 'Served the last ruler too, and remembers how that ended.', 'Kind to servants, curt with nobles.'],
  };
  const SECRETS = ['Has a claim to the throne that nobody has noticed yet.', 'Pays a tribute in secret to keep an enemy from the gates.', 'Is being poisoned, slowly, by someone at the table.', 'Made a bargain with something old, and it is nearly due.', 'Is hiding a grave illness from the court.', 'Has an heir that nobody knows about.', 'Is planning to break an alliance before the first snow.', 'Lost the true royal seal and uses a forgery.'];
  const cultureOf = (rank, s) => rank.culture || (s && { elven: 'elf', dwarven: 'dwarf' }[s.type]) || 'human';
  L.randomName = (rankKey, form, s, r) => {
    r = r || U.rng((Math.random() * 1e9) | 0); const rank = RANKS[rankKey] || RANKS.lord, c = cultureOf(rank, s); const first = r.pick(NAMES[c][form === 1 ? 1 : form === 2 ? (r() < 0.5 ? 0 : 1) : 0]);
    if (c !== 'human') return first + ' ' + r.pick(BYNAMES[c]);
    if (rank.rules && rank.tier >= 80) return first + ' ' + (r() < 0.55 ? r.pick(['II', 'III', 'IV', 'V', 'VI']) : r.pick(BYNAMES.human));
    if (rank.group === 'Royalty') return first;
    return first + ' ' + r.pick(HOUSES);
  };
  // a name whose first part nobody else in this world has yet, as long as the list lasts
  const newName = (w, make) => { const used = new Set(list(w).map((l) => String(l.name).split(' ')[0])); let n = make(); for (let i = 0; i < 12 && used.has(n.split(' ')[0]); i++) n = make(); return n; };
  const manner = (rank, r) => r.pick(MANNER[rank.leads ? 'lead' : rank.rules || rank.group === 'Royalty' ? 'rule' : 'court']);
  const iconFor = (rank, form) => rank.icons[form] || rank.icons[0];

  // ---------------------------------------------------------------- lookups
  const list = L.list = (w) => (w && w.leaders) || [];
  L.get = (w, id) => (id && list(w).find((l) => l.id === id)) || null;
  const settlement = L.settlement = (w, l) => (l.seat && w.settlements.find((s) => s.id === l.seat)) || null;
  const armyOf = L.armyOf = (w, l) => (l.army && w.markers.find((m) => m.id === l.army && m.type === 'army')) || null;
  const townOf = (w, l) => { const s = settlement(w, l); return (s && s.townId && w.towns[s.townId]) || null; };
  const buildingIn = (t, id) => (t && id && t.objects.find((o) => o.id === id && o.kind === 'building')) || null;
  L.building = (w, l) => buildingIn(townOf(w, l), l.home);
  const key = (t) => String(t || '').trim().toLowerCase();
  // out of play: no longer rules, serves or lives at home
  L.gone = (l) => !!l.fate && !/^captured/i.test(l.fate);
  const away = (l) => !!l.fate && !/^abdicated/i.test(l.fate);
  L.visible = (l) => !l.hidden || !!(MA.app && MA.app.dmMode);
  const byTier = (a, b) => rankOf(b).tier - rankOf(a).tier;
  L.seatedAt = (w, s) => list(w).filter((l) => l.seat === s.id).sort(byTier);
  L.livingIn = (w, s, b) => list(w).filter((l) => l.seat === s.id && l.home === b.id).sort(byTier);
  // the ruler of a realm: its highest-ranking ruler still in power
  L.rulerOf = (w, realm) => { const k = key(realm); return (k && list(w).filter((l) => key(l.realm) === k && rankOf(l).of === 'realm' && rankOf(l).rules && !L.gone(l)).sort(byTier)[0]) || null; };
  L.liegeOf = (w, l) => { const r = L.rulerOf(w, l.realm); return r && r !== l && rankOf(r).tier > rankOf(l).tier ? r : null; };
  // the capital of a realm, as long as the realm holds it
  L.isCapital = (s) => !!key(s.capital) && key(s.capital) === key(s.owner);
  L.capitalOf = (w, realm) => { const k = key(realm); return (k && w.settlements.find((s) => L.isCapital(s) && key(s.owner) === k)) || null; };
  L.setCapital = (w, s, realm) => { const k = key(realm); if (!k) return; for (const x of w.settlements) if (key(x.capital) === k) delete x.capital; s.owner = s.capital = String(realm).trim(); if (MA.War) MA.War.realm(w, realm); };
  // every realm name used on the map
  L.realmNames = (w) => { const m = new Map(); const add = (n) => { const k = key(n); if (k && !m.has(k)) m.set(k, String(n).trim()); }; w.settlements.forEach((s) => add(s.owner)); w.markers.forEach((a) => { if (a.type === 'army') add(a.faction); }); list(w).forEach((l) => add(l.realm)); if (w.war) for (const r of Object.values(w.war.realms)) if (r.keep || r.land) add(r.name); return [...m.values()]; };

  // the kingdom written across the map nearest to a settlement, if one is close
  const labelNear = (w, s) => { let hit = '', bd = Math.max(w.W, w.H) / 5; for (const b of w.labels) { if (b.style !== 'region' || !/kingdom|realm|empire|duchy|principality|dominion/i.test(b.text)) continue; const d = Math.hypot(b.x - s.x, b.y - s.y); if (d < bd) { bd = d; hit = b.text; } } return hit === hit.toUpperCase() ? hit.toLowerCase().replace(/(^|[\s-])(?!of |the )\S/g, (c) => c.toUpperCase()) : hit; };

  // ---------------------------------------------------------------- titles
  const title = (l) => { const t = rankOf(l).titles; return t[l.form] || t[0]; };
  L.title = (l) => (l.title || '').trim() || title(l).split('|')[0];
  L.fullName = (l) => (L.title(l) + ' ' + (l.name || '')).trim();
  const landName = (realm) => String(realm || '').trim().replace(/^(the )?(kingdom|duchy|realm|empire|principality|barony|county) of /i, '').replace(/^The /, 'the ');
  // "Queen of Thornwick", "Captain of the Guard, Oakford"
  L.role = (w, l) => {
    const rank = rankOf(l), s = settlement(w, l), long = (l.title || '').trim() || title(l).split('|').pop(); const place = rank.of === 'town' ? (s ? s.name : landName(l.realm)) : landName(l.realm) || (s ? s.name : '');
    if (!place) return long; return long + (/ (of|under) /.test(long) ? ', ' : ' of ') + place;
  };

  // ---------------------------------------------------------------- making and changing leaders
  // opts: seat (settlement), home (building id), army (marker), realm, form
  L.create = (w, rankKey, opts) => {
    opts = opts || {}; const rank = RANKS[rankKey] || RANKS.lord; const r = U.rng((Math.random() * 1e9) | 0); const s = opts.seat || null; const form = opts.form != null ? opts.form : rank.titles.length > 1 || rank.icons.length > 1 ? r.int(0, 1) : 0; const sp = SPECIES[cultureOf(rank, s)];
    const realm = opts.realm || (s && s.owner) || (opts.army && opts.army.faction) || (s && rank.of === 'realm' && (L.seatedAt(w, s).find((l) => l.realm && rankOf(l).of === 'realm') || {}).realm) || (s && rank.of === 'realm' && rank.rules && rank.tier >= 75 && labelNear(w, s)) || (s && rank.of === 'realm' ? (rankKey === 'emperor' ? 'Empire of ' : rank.rules && rank.tier >= 80 ? 'Kingdom of ' : '') + s.name : '');
    const l = { id: U.uid('ld'), rank: rankKey, form, name: newName(w, () => L.randomName(rankKey, form, s, r)), title: '', type: iconFor(rank, form), species: sp[0], subrace: sp[1], color: '', description: manner(rank, r), notes: r.pick(SECRETS), hidden: false, realm, seat: s ? s.id : '', army: '', heir: '' };
    (w.leaders = w.leaders || []).push(l);
    if (opts.army) L.setArmy(w, l, opts.army.id);
    if (opts.home) L.setHome(w, l, opts.home); else L.findHome(w, l);
    // a crowned ruler in a settlement that belongs to nobody makes it their capital
    if (s && rank.of === 'realm' && rank.rules && rank.tier >= 75 && !key(s.owner) && !L.capitalOf(w, realm)) L.setCapital(w, s, realm);
    return l;
  };
  L.setRank = (l, rankKey) => { const old = rankOf(l), rank = RANKS[rankKey]; if (!rank) return; if (l.type === iconFor(old, l.form)) l.type = iconFor(rank, l.form); l.rank = rankKey; };
  L.setForm = (l, form) => { const rank = rankOf(l); if (l.type === iconFor(rank, l.form)) l.type = iconFor(rank, form); l.form = form; };
  L.reroll = (w, l) => { const r = U.rng((Math.random() * 1e9) | 0); l.name = newName(w, () => L.randomName(l.rank, l.form, settlement(w, l), r)); l.description = manner(rankOf(l), r); l.notes = r.pick(SECRETS); };
  L.remove = (w, l) => { dropTokens(w, l); L.setArmy(w, l, ''); w.leaders = list(w).filter((x) => x !== l); for (const x of w.leaders) { if (x.heir === l.id) x.heir = ''; L.unlinkFamily(x, l); } };
  L.setSeat = (w, l, id) => { if (l.seat === id) return; dropTokens(w, l); l.seat = id; delete l.home; L.findHome(w, l); };

  // the heir takes the rank, realm, seat and home
  L.succeed = (w, l) => {
    const h = L.get(w, l.heir); if (!h || L.gone(h)) return null; const home = l.home, old = L.fullName(l);
    L.setRank(h, l.rank); h.title = l.title; h.realm = l.realm; h.heir = (L.nextInLine(w, h, l) || {}).id || ''; if (!l.fate) l.fate = 'Abdicated in favour of ' + h.name; l.heir = '';
    if (l.land) { h.land = l.land; delete l.land; }
    if (l.seat) { L.setSeat(w, h, l.seat); if (home) { L.setHome(w, l, ''); L.setHome(w, h, home); } }
    if (w.war && MA.War) MA.War.log(w, 'queen-crown', `${L.fullName(h)} succeeds ${old}.`, settlement(w, h) || undefined, h.hidden || l.hidden ? { hid: 1 } : {});
    return h;
  };

  // ---------------------------------------------------------------- family
  const parentsOf = (w, l) => (l.parents || []).map((id) => L.get(w, id)).filter(Boolean);
  const childrenOf = (w, l) => list(w).filter((x) => (x.parents || []).includes(l.id));
  const siblingsOf = (w, l) => list(w).filter((x) => x !== l && (x.parents || []).some((id) => (l.parents || []).includes(id)));
  const descends = (w, l, from, seen = new Set()) => !seen.has(l.id) && !!seen.add(l.id) && parentsOf(w, l).some((p) => p === from || descends(w, p, from, seen));
  // everyone close to a leader: [leader, 'spouse' | 'parent' | 'child' | 'sibling']
  L.family = (w, l) => { const sp = L.get(w, l.spouse); return [].concat(sp ? [[sp, 'spouse']] : [], parentsOf(w, l).map((x) => [x, 'parent']), childrenOf(w, l).map((x) => [x, 'child']), siblingsOf(w, l).map((x) => [x, 'sibling'])); };
  const KIN = { spouse: ['Husband', 'Wife', 'Spouse'], parent: ['Father', 'Mother', 'Parent'], child: ['Son', 'Daughter', 'Child'], sibling: ['Brother', 'Sister', 'Sibling'] };
  L.kinName = (l, kind) => KIN[kind][rankOf(l).titles.length > 1 ? l.form || 0 : 2] || KIN[kind][2];
  // children first, then brothers and sisters. skip: someone who is standing down
  L.nextInLine = (w, l, skip) => childrenOf(w, l).concat(siblingsOf(w, l)).find((x) => x !== skip && !L.gone(x)) || null;
  // makes `other` the spouse, child or parent of l. Returns why not, or ''.
  L.linkFamily = (w, l, other, kind) => {
    if (kind === 'spouse') { for (const x of [l, other]) { const old = L.get(w, x.spouse); if (old) old.spouse = ''; } l.spouse = other.id; other.spouse = l.id; return ''; }
    const [child, parent] = kind === 'child' ? [other, l] : [l, other];
    if ((child.parents || []).includes(parent.id)) return ''; if (descends(w, parent, child)) return `${parent.name} is descended from ${child.name}.`; if (parentsOf(w, child).length > 1) return `${child.name} already has two parents.`;
    (child.parents = child.parents || []).push(parent.id); if (rankOf(parent).rules && !parent.heir && !L.gone(child)) parent.heir = child.id; return '';
  };
  L.unlinkFamily = (a, b) => { for (const [x, y] of [[a, b], [b, a]]) { if (x.spouse === y.id) x.spouse = ''; if (x.parents) x.parents = x.parents.filter((id) => id !== y.id); } };
  // a new person in the family, of the same people, realm and home
  L.addFamily = (w, l, kind) => {
    const rank = rankOf(l), royal = rank.group === 'Royalty' || (rank.rules && rank.tier >= 75), s = settlement(w, l), sp = L.get(w, l.spouse); if (kind === 'parent' && parentsOf(w, l).length > 1) return null;
    const one = kind === 'spouse' ? l : kind === 'parent' ? parentsOf(w, l)[0] : null; const form = one && rankOf(one).titles.length > 1 && one.form < 2 ? 1 - (one.form || 0) : undefined;
    const x = L.create(w, royal ? (kind === 'child' ? 'prince' : 'consort') : 'lord', { seat: s, realm: l.realm, home: l.home || undefined, form });
    const c = rank.culture || (NAMES[l.species] ? l.species : 'human'), r = U.rng((Math.random() * 1e9) | 0), house = HOUSES.find((n) => String(l.name).endsWith(' ' + n)); x.name = '';
    x.name = newName(w, () => r.pick(NAMES[c][x.form === 1 ? 1 : 0])) + (house ? ' ' + house : ''); x.species = l.species; x.subrace = l.subrace; if (l.skin) x.skin = l.skin; if (c !== 'human') { x.type = l.type; }
    L.linkFamily(w, l, x, kind); if (kind === 'child' && sp) L.linkFamily(w, sp, x, 'child'); L.sync(w); return x;
  };

  // ---------------------------------------------------------------- armies
  L.setArmy = (w, l, id) => {
    for (const m of w.markers) if (m.type === 'army' && m.commanders) m.commanders = m.commanders.filter((c) => c.leaderId !== l.id);
    l.army = ''; const m = id && w.markers.find((x) => x.id === id && x.type === 'army'); if (!m) return;
    l.army = m.id; (m.commanders = m.commanders || []).unshift({ leaderId: l.id, name: '', role: '', icon: '', notes: '' }); copyToCommander(w, l, m.commanders[0]);
  };
  const copyToCommander = (w, l, c) => {
    // the war decides the fate of commanders; the leader panel can change it too. Whichever changed last wins.
    if ((c.fate || '') !== (c.seenFate || '')) { if (c.fate) l.fate = c.fate; else delete l.fate; } else if (l.fate) c.fate = l.fate; else delete c.fate;
    c.seenFate = c.fate || ''; c.name = L.fullName(l); c.role = L.role(w, l); c.icon = l.type; c.notes = l.notes || '';
  };

  // ---------------------------------------------------------------- homes: the character standing in a building
  const eachToken = (t, f) => { if (t) for (const b of t.objects) if (b.kind === 'building' && b.interior) for (const fl of b.interior.floors) for (const o of fl.objects.slice()) if (o.leaderId) f(o, fl, b); };
  const dropTokens = (w, l) => { eachToken(townOf(w, l), (o, fl) => { if (o.leaderId === l.id) fl.objects.splice(fl.objects.indexOf(o), 1); }); };
  const copyToToken = (w, l, o) => { o.name = L.fullName(l); o.role = L.role(w, l); o.type = l.type; o.species = l.species; o.subrace = l.subrace; if (l.skin) o.skin = l.skin; else delete o.skin; o.description = l.description; o.notes = l.notes; o.hidden = !!l.hidden; o.color = l.color || MA.NPCS.color(l.type); };
  // a clear spot on a floor, near the head of the room
  const freeSpot = (it, fl) => {
    let best = [it.W / 2, it.H / 2], score = -Infinity;
    for (let y = 4; y <= it.H - 4; y += 1) for (let x = 4; x <= it.W - 4; x += 1) { let d = 9; for (const o of fl.objects) { if (o.type === 'rug') continue; const dx = Math.max(0, Math.abs(o.x - x) - o.w / 2), dy = Math.max(0, Math.abs(o.y - y) - o.h / 2); d = Math.min(d, Math.hypot(dx, dy)); } const s = Math.min(d, 3) * 10 - Math.abs(x - it.W / 2) * 0.3 - y * 0.2; if (s > score) { score = s; best = [x, y]; } }
    return best;
  };
  const placeToken = (w, l, b, at) => {
    const fresh = !b.interior; if (fresh) b.interior = MA.Interior.create(b); const it = b.interior; let fl = (at && at.floor) || it.floors[0], x, y;
    if (at && at.x != null) { x = at.x; y = at.y; } else {
      let throne = null; for (const f of it.floors) { const q = f.objects.find((o) => o.type === 'throne'); if (q) { throne = q; fl = f; break; } }
      // a building furnished for a ruler gets a throne; rooms the user already has are left alone
      if (!throne && fresh && rankOf(l).rules && rankOf(l).tier >= 75) { const d = MA.FURNITURE.throne, p = freeSpot(it, fl); throne = { id: U.uid('ob'), kind: 'furniture', type: 'throne', x: p[0], y: p[1], w: d.w, h: d.h, rot: 0, color: '', name: '', notes: '' }; fl.objects.push(throne); }
      const taken = throne && fl.objects.some((o) => o.kind === 'npc' && Math.hypot(o.x - throne.x, o.y - throne.y) < 3); if (throne && !taken && rankOf(l).rules) { x = throne.x; y = throne.y + 0.6; } else [x, y] = freeSpot(it, fl);
    }
    const o = { id: U.uid('ob'), kind: 'npc', leaderId: l.id, x, y, w: 3.4, h: 3.4, rot: 0 }; copyToToken(w, l, o); fl.objects.push(o); return o;
  };
  L.setHome = (w, l, id, at) => { dropTokens(w, l); l.home = ''; const b = buildingIn(townOf(w, l), id); if (!b || away(l)) return null; l.home = b.id; return placeToken(w, l, b, at); };
  // buildings of a settlement that someone can live in
  L.homesIn = (w, s) => { const t = s && s.townId && w.towns[s.townId]; return t ? t.objects.filter((o) => o.kind === 'building' && !(MA.NO_INTERIOR || []).includes(o.type)) : []; };
  // moves a leader into the most fitting building of their town. false when there is none, or no town plan yet
  L.findHome = (w, l) => {
    if (l.home || l.home === '' || away(l)) return false; const s = settlement(w, l); const all = L.homesIn(w, s).filter((b) => !b.hidden && b.style !== 'ruined' && (!MA.NPCRules || MA.NPCRules.leaderFits(b, l.type, l)));
    for (const type of rankOf(l).homes) { const b = all.filter((o) => o.type === type).sort((a, c) => c.w * c.h - a.w * a.h)[0]; if (b) { L.setHome(w, l, b.id); return true; } } return false;
  };
  // the character for a leader inside an interior, and the floor it stands on
  L.token = (w, l) => { let hit = null; eachToken(townOf(w, l), (o, fl, b) => { if (!hit && o.leaderId === l.id) hit = { o, fl, b }; }); return hit; };

  // ---------------------------------------------------------------- keeping the copies right
  // Runs after every change: copies names, titles and looks out, and lets go of links whose other end was deleted.
  L.sync = (w) => {
    if (!w || !w.leaders || !w.leaders.length || L.busy) return;
    for (const l of w.leaders) {
      if (l.seat && !settlement(w, l)) { l.seat = ''; delete l.home; }
      if (l.army) { const m = armyOf(w, l); const c = m && (m.commanders || []).find((x) => x.leaderId === l.id); if (c) copyToCommander(w, l, c); else l.army = ''; }
      if (l.home) { const b = L.building(w, l); if (!b) delete l.home; else if (away(l)) { dropTokens(w, l); delete l.home; } else { let n = 0; eachToken({ objects: [b] }, (o) => { if (o.leaderId !== l.id) return; if (n++) delete o.leaderId; else copyToToken(w, l, o); }); if (!n) l.home = ''; } }
      if (l.land) for (const k of ['add', 'out']) if ((l.land[k] || []).length) l.land[k] = l.land[k].filter((id) => w.settlements.some((s) => s.id === id));
      if (l.heir && !L.get(w, l.heir)) l.heir = '';
      if (l.spouse && l.spouse[0] !== '#' && (L.get(w, l.spouse) || {}).spouse !== l.id) l.spouse = ''; if (l.parents) l.parents = l.parents.filter((id) => id[0] === '#' || L.get(w, id)); // '#': one of the townsfolk (kin.js)
    }
  };
  // After an undo: an editor's history covers its own objects and the leaders, so characters in other buildings are put right here.
  L.relink = (w) => {
    if (!w) return; const at = new Map(); for (const s of w.settlements) { const t = s.townId && w.towns[s.townId]; eachToken(t, (o, fl, b) => { const l = L.get(w, o.leaderId); if (!l || l.seat !== s.id || l.home !== b.id || at.has(l.id)) fl.objects.splice(fl.objects.indexOf(o), 1); else at.set(l.id, o); }); }
    for (const l of list(w)) if (l.home && !at.has(l.id)) { const b = L.building(w, l); if (b) placeToken(w, l, b); }
    L.sync(w);
  };
  // A town that was copied from another keeps ordinary characters where the leaders stood
  L.tidyTown = (w, s) => { eachToken(s.townId && w.towns[s.townId], (o, fl, b) => { const l = L.get(w, o.leaderId); if (!l || l.seat !== s.id || l.home !== b.id) delete o.leaderId; }); };

  // an army that is wiped out takes its commander with it
  if (MA.War) MA.War.listeners.push((type, m) => { const w = MA.app && MA.app.world; if (type !== 'gone' || !w) return; for (const l of list(w)) if (l.army === m.id) { const c = (m.commanders || []).find((x) => x.leaderId === l.id); l.army = ''; l.fate = (c && c.fate) || l.fate || 'Missing since the fall of ' + m.name; } });

  // ---------------------------------------------------------------- whole courts
  L.COURTS = {
    kingdom: ['A kingdom', ['king', 'consort', 'prince', 'general', 'chancellor', 'court_mage', 'guard_captain']], elves: ['An elven court', ['elf_ruler', 'commander', 'court_mage', 'herald']], dwarves: ['A dwarven hold', ['dwarf_ruler', 'thane', 'general', 'high_priest']],
    north: ['A northern clan', ['jarl', 'commander', 'elder']], orcs: ['An orc horde', ['warchief', 'commander']], undead: ['A realm of the dead', ['lich', 'general', 'court_mage']], town: ['A free town', ['mayor', 'guard_captain', 'guildmaster', 'high_priest']],
  };
  const COURT_CULTURE = { elves: 'elf', dwarves: 'dwarf', north: 'north', orcs: 'orc', undead: 'undead' };
  L.createCourt = (w, s, courtKey) => {
    const made = {}; const c = COURT_CULTURE[courtKey];
    for (const k of L.COURTS[courtKey][1].filter(L.hasRank)) {
      const king = made.king || null; const l = L.create(w, k, { seat: s, realm: Object.values(made).map((x) => x.realm).find(Boolean) || '', form: k === 'consort' && king ? 1 - king.form : undefined }); made[k] = l;
      if (c && !RANKS[k].culture) { const r = U.rng((Math.random() * 1e9) | 0); l.name = ''; l.name = newName(w, () => r.pick(NAMES[c][l.form === 1 ? 1 : 0]) + ' ' + r.pick(BYNAMES[c])); l.species = SPECIES[c][0]; l.subrace = SPECIES[c][1]; }
    }
    for (const [a, b, kin] of [['king', 'consort', 'spouse'], ['king', 'prince', 'child'], ['consort', 'prince', 'child']]) if (made[a] && made[b]) L.linkFamily(w, made[a], made[b], kin);
    L.sync(w); return Object.values(made);
  };
})(window.MA);
