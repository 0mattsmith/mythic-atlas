/* D&D Map Builder - war simulation (the rules; no drawing or buttons here, see war-ui.js).
   Armies are the 'army' markers from world-extras.js. While time runs they march along roads and over
   terrain, eat supplies, fight hostile armies they meet, besiege settlements, rout, recover and get
   reinforced in their own towns. Realms can also be left to run themselves.

   Saved with the world:
     world.war   { hours, rng, seed, log[], battles[], sieges[], pacts{'armyId|armyId': how two armies stand when it differs from their realms}, realms{key:{name,color,ai,evil,preset}}, rel{'a|b':'war'|'peace'|'ally'} }
     army        orders[], stance, morale, supply (days), muster (roster at full strength), record
     settlement  owner (realm name), garrison (soldiers), garrisonFull, garrisonTroops, noGarrison (see garrison.js), sacked (hour)
   Distances use the map's miles per cell. Time moves in fractions of an hour; decisions happen on the hour. */
'use strict';
(function (MA) {
  const U = MA.util, D = MA.draw, T = MA.T;
  const clamp = U.clamp;

  // ---------------------------------------------------------------- troops
  // atk / tough: worth of one soldier where a Human Footman is 1. speed: miles a day. eng: siege work a day.
  // tags: cav, ranged, spear, holy, undead, fly, siege, magic, wood (forest fighter), rock (mountain fighter)
  const STATS = {
    militia: [0.5, 0.6, 24, ''], footmen: [1, 1, 24, ''], pikemen: [0.95, 1.05, 22, 'spear'], longbow: [1.15, 0.7, 24, 'ranged'], crossbow: [1.1, 0.8, 22, 'ranged'], knights: [3.2, 2.6, 34, 'cav'], lightcav: [1.6, 1.2, 42, 'cav'], paladins: [3.4, 3, 32, 'cav holy'], clerics: [1.6, 1.5, 24, 'holy'], mages: [7, 1, 24, 'ranged magic', 0.0015],
    elf_archers: [1.7, 1, 28, 'ranged wood'], bladesingers: [3.2, 1.9, 28, 'wood magic'], elf_scouts: [1.2, 0.9, 32, 'wood'], dwarf_shield: [1.3, 1.8, 20, 'spear rock'], ironbreakers: [2.2, 2.8, 18, 'rock'], gnome_eng: [0.8, 0.8, 20, 'ranged', 0.003], halfling: [0.7, 0.6, 22, 'ranged'],
    barbarians: [1.6, 1.2, 28, ''], berserkers: [2.4, 1.3, 28, ''], sellswords: [1.3, 1.1, 24, ''], griffons: [6, 5, 80, 'fly cav'], elephants: [16, 22, 22, 'cav', 0.02], chariots: [3.5, 2.4, 34, 'cav'],
    orcs: [1.35, 1.25, 26, ''], goblins: [0.55, 0.5, 26, 'ranged'], hobgoblins: [1.3, 1.3, 24, 'spear'], ogres: [8, 9, 24, '', 0.006], trolls: [12, 18, 24, '', 0.01], giants: [35, 45, 30, '', 0.06], wolves: [1.8, 1.4, 40, 'cav'], wyverns: [22, 22, 80, 'fly', 0.01], dragon: [260, 320, 90, 'fly magic', 0.4],
    skeletons: [0.8, 0.8, 24, 'undead'], zombies: [0.6, 1.1, 16, 'undead'], wraiths: [7, 7, 34, 'undead fly'], necromancers: [9, 1.5, 24, 'magic ranged'], cultists: [0.7, 0.7, 24, ''],
    catapults: [3, 3, 14, 'siege ranged', 0.035], trebuchets: [4, 3, 12, 'siege ranged', 0.06], siege_towers: [0.5, 5, 12, 'siege', 0.04],
  };
  for (const k in STATS) { const [atk, tough, speed, tags, eng] = STATS[k]; const t = {}; tags.split(' ').forEach((x) => { if (x) t[x] = true; }); STATS[k] = { atk, tough, speed, t, eng: eng || 0 }; }
  const stat = (u) => STATS[u.type] || STATS.footmen;

  // ---------------------------------------------------------------- terrain
  // share of road speed, and how much food an army can live off (days of food found per day)
  const GROUND = { grass: [0.8, 0.6], plains: [0.85, 0.6], forest: [0.5, 0.45], ancient: [0.4, 0.4], hills: [0.55, 0.35], mountains: [0.25, 0.05], desert: [0.55, 0], dunes: [0.4, 0], swamp: [0.35, 0.15], marsh: [0.4, 0.2], snow: [0.45, 0], tundra: [0.6, 0.1], lake: [1, 0], cliffs: [0.35, 0.05], volcanic: [0.35, 0], farmland: [0.85, 1.2], beach: [0.7, 0.2], valley: [0.85, 0.8] };
  const GROUND_BY_ID = MA.TERRAIN.map((t) => GROUND[t.key] || [0.7, 0.3]);
  const MARCH = 24, SAIL = 60, DOWNSTREAM = 45, UPSTREAM = 25; // miles a day on a road (footman), under sail, and by river boat with and against the current
  const BOATS_DAYS = 5; // building boats where there is no harbour

  // ---------------------------------------------------------------- settlements: [garrison, walls 0-4, size for recruiting]
  const TOWNS = { village: [40, 0, 1], farming: [40, 0, 1], town: [200, 1, 2], city: [800, 2, 5], fortified: [1200, 4, 5], castle: [450, 4, 3], port: [260, 1, 2], mining: [140, 1, 1], ruins: [0, 0, 0],
    hamlet: [15, 0, 0], frontier_fort: [220, 2, 1], dwarven: [400, 4, 2], elven: [250, 1, 2], monastery: [60, 1, 1], harbour_city: [800, 2, 5], canal_city: [400, 2, 3], wizard_enclave: [80, 2, 1], pirate_cove: [180, 1, 1], abandoned: [0, 0, 0], ghost_town: [0, 0, 0], flooded: [10, 0, 0], destroyed: [0, 0, 0], wild_camp: [0, 0, 0] };
  const townStats = (s) => { const d = MA.SETTLEMENTS[s.type] || {}; if (MA.SettlementFolk && !MA.SettlementFolk.habitable(s)) return { garrison: 0, walls: (TOWNS[s.type] || TOWNS[d.base] || TOWNS.village)[1], size: 0 }; const v = TOWNS[s.type] || TOWNS[d.base] || TOWNS.village; return { garrison: v[0], walls: v[1], size: v[2] }; };
  // soldiers on guard: the usual number for its kind, unless it was given its own number or none at all
  const garrisonFull = (s) => (s.noGarrison ? 0 : s.garrisonFull == null || (MA.SettlementFolk && !MA.SettlementFolk.habitable(s)) ? townStats(s).garrison : s.garrisonFull);
  const garrisonOf = (s) => (s.noGarrison ? 0 : s.garrison == null ? garrisonFull(s) : Math.max(0, +s.garrison || 0));
  const GUARDS = { guard: ['Town guard', [['militia', 0.5], ['footmen', 0.3], ['longbow', 0.2]]], arms: ['Men-at-arms', [['footmen', 0.5], ['pikemen', 0.2], ['crossbow', 0.2], ['knights', 0.1]]], elves: ['Elves', [['elf_archers', 0.6], ['elf_scouts', 0.4]]], dwarves: ['Dwarves', [['dwarf_shield', 0.6], ['crossbow', 0.4]]], mercs: ['Sellswords', [['sellswords', 0.7], ['crossbow', 0.3]]], barbarians: ['Barbarians', [['barbarians', 1]]], orcs: ['Orcs and goblins', [['orcs', 0.5], ['goblins', 0.5]]], undead: ['Undead', [['skeletons', 0.6], ['zombies', 0.4]]] };
  const isPort = (s) => { const d = MA.SETTLEMENTS[s.type] || {}; return s.type === 'port' || !!d.coastal; };

  const W = MA.War = { STATS, TOWNS, GUARDS, townStats, garrisonOf, garrisonFull, listeners: [] };
  W.usualGarrison = (s) => townStats(s).garrison;
  // a new number of soldiers, at full strength. Troops chosen by hand keep their mixture, unless they were just counted
  W.setGarrison = (s, n, counted) => { delete s.noGarrison; const L = s.garrisonTroops; if (!counted && Array.isArray(L)) { const was = L.reduce((a, u) => a + u.count, 0) || 1; let left = n; L.forEach((u, i) => { u.count = i === L.length - 1 ? left : Math.min(left, Math.round(u.count * n / was)); left -= u.count; }); s.garrisonTroops = L.filter((u) => u.count > 0); } s.garrisonFull = s.garrison = n; };
  W.removeGarrison = (s) => { for (const k of ['garrison', 'garrisonFull', 'garrisonTroops']) delete s[k]; s.noGarrison = 1; };
  const emit = (type, data) => { for (const f of W.listeners) f(type, data); };

  // ---------------------------------------------------------------- world state
  W.state = (w) => {
    const s = w.war || (w.war = { hours: 0, rng: 0, seed: (Math.random() * 1e6) | 0, log: [], battles: [], sieges: [], realms: {}, rel: {} });
    return s;
  };
  // random numbers continue from the saved counter, so undoing a stretch of time and running it again gives the same result
  const rand = (w) => { const s = W.state(w); return U.hash2(++s.rng, s.seed, 71); };
  const pick = (w, a) => a[Math.floor(rand(w) * a.length)];
  const armies = W.armies = (w) => w.markers.filter((m) => m.type === 'army');
  const total = W.total = (m) => (m.units || []).reduce((a, u) => a + (+u.count || 0), 0);
  const armyById = (w, id) => w.markers.find((m) => m.id === id && m.type === 'army');
  const townById = (w, id) => w.settlements.find((s) => s.id === id);
  const cellMiles = (w) => Math.max(0.05, +w.settings.milesPerCell || 5);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  // The hours only ever count up, because battles, events, camps, animals and daily life all remember when things happened.
  // Setting the clock back moves the midnight that days are counted from instead (war.from).
  W.from = (w) => (w && w.war && w.war.from) || 0;
  W.dayOf = (h, w = MA.app && MA.app.world) => Math.floor((h - W.from(w)) / 24) + 1;
  W.dayName = (h, w) => { const d = W.dayOf(h, w); return d > 0 ? 'Day ' + d : 'Before the clock was set back'; };
  W.day = (w) => W.dayOf(W.state(w).hours, w);
  W.clock = (h, w) => W.dayName(h, w) + ', ' + String(Math.floor(h % 24)).padStart(2, '0') + ':00';
  W.setBack = (w) => { const s = W.state(w); s.hours = s.from = Math.floor(s.hours / 24) * 24; if (!s.from) delete s.from; W.forget(); };

  W.log = (w, icon, text, at, extra) => {
    const s = W.state(w); const e = Object.assign({ h: Math.floor(s.hours), icon, text }, at ? { x: +at.x.toFixed(2), y: +at.y.toFixed(2) } : {}, extra || {});
    s.log.push(e); if (s.log.length > 400) s.log.splice(0, s.log.length - 400); emit('log', e); return e;
  };

  // ---------------------------------------------------------------- realms and who is at war with whom
  const keyOf = W.keyOf = (name) => String(name || '').trim().toLowerCase();
  const sideOf = W.sideOf = (m) => keyOf(m.faction) || (m.home ? 'town:' + m.home : 'army:' + m.id); // an army with no realm fights for its settlement, or for itself
  const EVIL_UNITS = new Set(['orcs', 'goblins', 'hobgoblins', 'ogres', 'trolls', 'skeletons', 'zombies', 'wraiths', 'necromancers', 'cultists']);
  const EVIL_PRESETS = new Set(['orcs', 'undead', 'barbarians']);
  const looksEvil = W.looksEvil = (m) => { if (EVIL_PRESETS.has(m.preset)) return true; const n = total(m); return n > 0 && (m.units || []).reduce((a, u) => a + (EVIL_UNITS.has(u.type) ? +u.count || 0 : 0), 0) > n / 2; };
  // the realm record for a name, made the first time the name is seen on an army or a settlement
  W.realm = (w, name, hint) => {
    const k = keyOf(name); if (!k) return null; const s = W.state(w);
    if (!s.realms[k]) s.realms[k] = { name: String(name).trim(), color: (hint && hint.color) || '#6b4a2a', ai: false, evil: !!(hint && hint.type === 'army' && looksEvil(hint)), preset: (hint && hint.preset) || 'kingdom' };
    return s.realms[k];
  };
  // realms that are on the map right now, with their armies and towns
  W.realms = (w) => {
    const out = {};
    const add = (name, hint) => { const r = W.realm(w, name, hint); if (!r) return null; const k = keyOf(name); return out[k] || (out[k] = { key: k, r, armies: [], towns: [] }); };
    for (const m of armies(w)) { const e = add(m.faction, m); if (e) e.armies.push(m); }
    for (const t of w.settlements) { const e = add(t.owner); if (e) e.towns.push(t); }
    if (w.war) for (const k in w.war.realms) if (w.war.realms[k].keep || w.war.realms[k].land) add(w.war.realms[k].name); // made by itself in the Realm manager
    return out;
  };
  const relKey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
  const evilSide = (w, k) => { const r = W.state(w).realms[k]; if (r) return !!r.evil; if (k.startsWith('army:')) { const m = armyById(w, k.slice(5)); return !!m && looksEvil(m); } return false; };
  // 'war' | 'peace' | 'ally'. Unless it was set, hordes, raiders and the undead are at war with everyone else.
  W.relation = (w, a, b) => { if (a === b) return 'ally'; const r = W.state(w).rel[relKey(a, b)]; if (r) return r; return evilSide(w, a) || evilSide(w, b) ? 'war' : 'peace'; };
  W.setRelation = (w, a, b, v) => { if (a !== b) W.state(w).rel[relKey(a, b)] = v; };
  const hostile = (w, a, b) => W.relation(w, a, b) === 'war';
  const friendly = (w, a, b) => W.relation(w, a, b) === 'ally';
  const townSide = W.townSide = (s) => keyOf(s.owner) || 'town:' + s.id;
  const sideName = W.sideName = (w, k) => { const r = W.state(w).realms[k]; if (r) return r.name; if (k.startsWith('town:')) { const s = townById(w, k.slice(5)); return s ? 'the people of ' + s.name : 'the townsfolk'; } if (k.startsWith('army:')) { const m = armyById(w, k.slice(5)); return m ? m.name : 'an unknown host'; } return k; };
  // the settlement an army belongs to, or null
  const homeOf = W.homeOf = (w, m) => (m.home && w.settlements.find((s) => s.id === m.home)) || null;
  W.setHome = (w, m, s) => { if (!s) { delete m.home; delete m.homeOwner; } else { m.home = s.id; m.homeOwner = s.owner || ''; if (keyOf(s.owner) !== keyOf(m.faction) && s.owner) enlist(w, m, s.owner); } routes.delete(m.id); };
  const enlist = (w, m, name) => { m.faction = name; const r = name && W.realm(w, name, m); if (r) m.color = r.color; };
  // an army leaves a settlement of another realm when it changes sides
  W.setRealm = (w, m, name) => { enlist(w, m, name); const s = homeOf(w, m); if (s && keyOf(s.owner) && keyOf(s.owner) !== keyOf(name)) W.setHome(w, m, null); routes.delete(m.id); };
  // when a settlement was given to another realm, or set free, the armies that fought for it in its old realm go along
  W.followHomes = (w) => { for (const m of armies(w)) { if (!m.home) continue; const s = homeOf(w, m); if (!s) { delete m.home; delete m.homeOwner; continue; } if (keyOf(s.owner) === keyOf(m.homeOwner)) continue; if (keyOf(m.faction) === keyOf(m.homeOwner)) enlist(w, m, s.owner || ''); m.homeOwner = s.owner || ''; } };
  W.declareWar = (w, a, b, at) => { if (hostile(w, a, b)) return; W.setRelation(w, a, b, 'war'); if (!a.startsWith('army:') || !b.startsWith('town:')) W.log(w, 'crossed-swords', `War breaks out between ${sideName(w, a)} and ${sideName(w, b)}.`, at); };

  // Two armies can stand differently from their realms: { value, own, realm }. own says whether value was set for these two armies.
  // ally: fights beside it; friend: never attacks it; peace: ignores it; hostile: fights it if they meet; war: also hunts it down.
  W.STANDINGS = { ally: 'Allied', friend: 'Friendly', peace: 'Neutral', hostile: 'Hostile', war: 'At war' };
  const pactKey = (a, b) => (a.id < b.id ? a.id + '|' + b.id : b.id + '|' + a.id);
  const pact = (w, a, b) => (w.war && w.war.pacts && w.war.pacts[pactKey(a, b)]) || null;
  W.standing = (w, a, b) => { const realm = W.relation(w, sideOf(a), sideOf(b)), own = pact(w, a, b); return { value: own || realm, own: !!own, realm }; };
  // sets how two armies stand; no value goes back to what their realms say
  W.setPact = (w, a, b, v) => {
    if (a === b) return; const S = W.state(w), P = S.pacts || (S.pacts = {}), k = pactKey(a, b); if (v) P[k] = v; else delete P[k];
    const here = new Set(armies(w).map((m) => m.id)); for (const q of Object.keys(P)) if (!q.split('|').every((id) => here.has(id))) delete P[q]; if (!Object.keys(P).length) delete S.pacts;
    if (enemies(w, a, b)) return; // no longer enemies: they call off attacks on each other and end a fight that is only between them
    for (const [m, e] of [[a, b], [b, a]]) if (m.orders && m.orders.some((o) => o.kind === 'attack' && o.target === e.id)) { m.orders = m.orders.filter((o) => !(o.kind === 'attack' && o.target === e.id)); routes.delete(m.id); if (!m.orders.length && m.status === 'marching') m.status = 'camped'; }
    const f = S.battles.find((x) => !x.town && x.sides.every((q) => q.ids.length === 1) && x.sides.some((q) => q.ids[0] === a.id) && x.sides.some((q) => q.ids[0] === b.id));
    if (f) { S.battles = S.battles.filter((x) => x !== f); for (const m of [a, b]) m.status = m.orders.length ? 'marching' : 'camped'; W.log(w, 'tied-scroll', `${a.name} and ${b.name} lay down their arms.`, f, a.hidden || b.hidden ? { hid: 1 } : {}); }
  };

  // ---------------------------------------------------------------- an army's numbers
  const has = (m, tag) => (m.units || []).some((u) => u.count > 0 && stat(u).t[tag]);
  const share = (m, tag) => { let a = 0, n = 0; for (const u of m.units || []) { const c = (+u.count || 0) * stat(u).tough; n += c; if (stat(u).t[tag]) a += c; } return n ? a / n : 0; };
  const hp = (units) => units.reduce((a, u) => a + (+u.count || 0) * stat(u).tough, 0);
  const captains = (m) => (m.commanders || []).filter((c) => !c.fate).length;
  const baseMorale = (m) => (share(m, 'undead') > 0.5 ? 100 : 70 + Math.min(4, captains(m)) * 4);
  // depth of water, in feet, that the boats carrying an army need: big hosts and siege engines travel on heavy barges
  const draught = W.draught = (m) => (total(m) > 4000 || (m.units || []).some((u) => u.count > 0 && stat(u).t.siege) ? 5 : 3);
  const flies = W.flies = (m) => { const us = (m.units || []).filter((u) => u.count > 0); return us.length > 0 && us.every((u) => stat(u).t.fly); };
  W.CARRY = 30; // days of food an army carries
  // overall fighting strength, in footmen
  W.strength = (m) => { let a = 0, h = 0; for (const u of m.units || []) { const s = stat(u), n = +u.count || 0; const k = s.t.siege ? 0.25 : 1; a += n * s.atk * k; h += n * s.tough * k; } return Math.sqrt(a * h) * (0.6 + 0.4 * clamp((m.morale == null ? 75 : m.morale) / 75, 0, 1.2)) * (1 + 0.03 * Math.min(4, captains(m))) * (1 + (m.arms || 0)); };
  // how much better than usual a garrison fights: 0.2 = a fifth. trade-spend.js adds to it when a settlement has paid for arms and training
  W.arms = () => 0;
  W.speed = (m) => { let v = Infinity; for (const u of m.units || []) if (u.count > 0) v = Math.min(v, stat(u).speed); if (!isFinite(v)) return MARCH; const n = total(m); return v * (n > 8000 ? 0.75 : n > 3000 ? 0.85 : 1) * (m.supply === 0 && share(m, 'undead') < 0.5 ? 0.8 : 1); };
  // the troops behind the walls, and what they are worth in footmen
  W.garrisonUnits = (w, s, n) => { const T0 = s.garrisonTroops, r = W.state(w).realms[townSide(s)] || {}; const all = Array.isArray(T0) ? T0.reduce((a, u) => a + u.count, 0) || 1 : 1; const mix = Array.isArray(T0) ? T0.map((u) => [u.type, u.count / all]) : (GUARDS[T0] || GUARDS[r.preset] || GUARDS.guard)[1]; return mix.map(([type, f]) => ({ type, count: Math.round(n * f) })).filter((u) => u.count > 0); };
  const garrisonStrength = (w, s) => (s.garrisonTroops ? W.strength({ units: W.garrisonUnits(w, s, garrisonOf(s)), morale: 72, arms: W.arms(s) }) : garrisonOf(s) * 0.72 * (1 + W.arms(s)));
  const townStrength = W.townStrength = (w, s) => { let p = garrisonStrength(w, s); for (const m of armies(w)) if (dist(m, s) < 1.2 && friendly(w, sideOf(m), townSide(s))) p += W.strength(m); return p * (1 + townStats(s).walls * 0.2); };
  // fills in the fields the simulation needs on armies drawn before it existed
  const ready = W.ready = (m) => {
    if (!m.orders) m.orders = []; if (!m.stance) m.stance = 'defensive'; if (m.morale == null) m.morale = baseMorale(m); if (m.supply == null) m.supply = W.CARRY;
    if (!m.muster) m.muster = (m.units || []).map((u) => ({ type: u.type, count: +u.count || 0 })); if (!m.record) m.record = { won: 0, lost: 0, killed: 0, fallen: 0 };
    return m;
  };

  // ---------------------------------------------------------------- march map: how long every cell takes to cross
  let grid = null; const routes = new Map(); // army id -> route being followed (never saved)
  W.forget = (id) => { if (id) routes.delete(id); else { routes.clear(); grid = null; } };
  const hash = (t) => { let k = 7; for (let i = 0; i < t.length; i++) k = (Math.imul(k, 31) + t.charCodeAt(i)) | 0; return k; };
  const signature = (w) => { let a = w.W * 31 + w.H, i; const t = w.terrain, e = w.elev; for (i = 0; i < t.length; i++) a = (Math.imul(a, 33) ^ (t[i] + (e[i] > 0 ? 64 : 0))) | 0; let n = 0;
    for (const l of w.lines) if (l.kind !== 'border') for (const p of l.points) n = (n * 1.0000117 + p[0] * 3.1 + p[1] * 7.7 + (l.width || 1)) % 1e9; for (const m of w.markers) if (m.type === 'bridge' || m.type === 'ford' || m.type === 'dock') n += m.x * 1.3 + m.y * 5.9 + (m.type === 'ford' ? 0.5 : 0) + (m.type === 'bridge' ? (m.length || 1) * 0.37 + (m.angle || 0) * 0.11 : 0); for (const s of w.settlements) if (isPort(s)) n += s.x * 2.3 + s.y; else n += s.x * 1.7 + s.y * 4.3; const kinds = hash(JSON.stringify(w.settings.waterDepth || 0) + JSON.stringify(w.lines.map((l) => [l.kind, l.width, l.taper, l.body, l.water, l.style, l.barred]).concat(w.markers.filter((m) => m.type === 'bridge').map((m) => [m.style, m.clear, m.draw, m.shut, m.barred])))); return a + ':' + kinds + ':' + n.toFixed(3) + ':' + cellMiles(w) + (MA.Seasons ? MA.Seasons.travelSig(w) : ''); };
  // how deep a river is, in feet, from its source (t = 0) to its mouth (t = 1); streams carry no boats
  const riverDepth = (l, w) => {
    const props = MA.Water && MA.Water.props ? MA.Water.props(l, w) : null; if ((props && props.type === 'stream') || (l.water && l.water.type === 'stream') || l.body === 'stream') return () => 0;
    if (props && MA.Water.riverShare) return (t) => props.depth * (0.5 + 0.5 * MA.Water.riverShare(l, t)); // the depth in mid-channel
    const full = props && props.depth > 0 ? props.depth : l.water && l.water.depth > 0 ? l.water.depth : 8 * Math.min(2, l.width || 1), thin = l.taper == null ? 0.25 : l.taper; return (t) => full * (thin + (1 - thin) * t);
  };
  const marchMap = (w) => {
    const ver = MA.app ? MA.app._miniVersion : 0; if (grid && grid.w === w && grid.ver === ver && ver) return grid;
    const sig = signature(w); if (grid && grid.w === w && grid.sig === sig) { grid.ver = ver; return grid; }
    const N = w.W * w.H, mi = cellMiles(w); const cost = new Float32Array(N), sea = new Uint8Array(N), river = new Float32Array(N), harbour = new Uint8Array(N), rx = new Float32Array(N).fill(-1), ry = new Float32Array(N);
    const SE = MA.Seasons, ice = SE && SE.ice(w), slow = SE && SE.ground(w), sail = SAIL * (SE ? SE.seaSpeed(w) : 1); // snow and mud slow a march; a frozen lake is marched across
    for (let i = 0; i < N; i++) { const wet = w.elev[i] <= 0 || w.terrain[i] === T.lake, iced = wet && ice && ice[i]; sea[i] = wet && !iced ? 1 : 0; cost[i] = sea[i] ? mi / sail : mi / (MARCH * (iced ? 0.6 : GROUND_BY_ID[w.terrain[i]][0]) * (slow ? slow(i) : 1)); }
    const now = Object.assign(Object.create(w), { markers: w.markers.slice() }); // MA.Links keeps its list of bridges for a moment per marker list: a fresh list makes it look again
    // walks along a line, visiting every cell it touches with no diagonal gaps
    const walk = (pts, f) => { let pi = -1, px = 0, py = 0; const L = pts.length; for (let k = 1; k < L; k++) { const [ax, ay] = pts[k - 1], [bx, by] = pts[k]; const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.3)); for (let q = 0; q <= n; q++) { const x = ax + (bx - ax) * q / n, y = ay + (by - ay) * q / n; const cx = Math.floor(x), cy = Math.floor(y); if (cx < 0 || cy < 0 || cx >= w.W || cy >= w.H) continue; const i = cy * w.W + cx; if (pi >= 0 && cx !== px && cy !== py) f(py * w.W + cx, x, y, (k - 1 + q / n) / (L - 1), true); f(i, x, y, (k - 1 + q / n) / (L - 1), false); pi = i; px = cx; py = cy; } } };
    for (const l of w.lines) if (l.kind === 'river') { const iced = SE && SE.riverFrozen(w, l) ? SE.iceTest(w, l) : null; walk(D.smoothPts(l.points), (i, x, y, t) => { if (!sea[i]) river[i] = Math.max(river[i], (iced && iced(x, y) ? 0.06 : 0.6) * (0.2 + 0.8 * t) * Math.min(2, l.width || 1)); }); }
    const plain = river.slice(); // crossing times before roads and bridges help
    for (const l of w.lines) if (l.kind === 'road' || l.kind === 'trail') { const info = MA.Links && MA.Links.roadInfo ? MA.Links.roadInfo(w, l) : null; if (info ? info.blocked : l.barred) continue; const c = mi / (MARCH * ((info && info.speed) || (l.kind === 'road' ? 1 : 0.9))); walk(D.smoothPts(l.points), (i, x, y, t, corner) => { if (sea[i]) return; if (c < cost[i]) cost[i] = c; river[i] *= 0.35; if (!corner && (rx[i] < 0 || Math.hypot(x - (i % w.W) - 0.5, y - Math.floor(i / w.W) - 0.5) < Math.hypot(rx[i] - (i % w.W) - 0.5, ry[i] - Math.floor(i / w.W) - 0.5))) { rx[i] = x; ry[i] = y; } }); }
    // rivers deep enough for boats: depth, which river, how far along it, the point to steer for, and where boats can change to other water
    const nav = new Float32Array(N), lane = new Int16Array(N).fill(-1), along = new Int32Array(N), bx = new Float32Array(N), by = new Float32Array(N), joint = new Uint8Array(N), quay = new Uint8Array(N), shut = new Uint8Array(N);
    if (MA.Water && MA.Water.flows) MA.Water.flows(w); // which rivers join and grow
    w.lines.forEach((l, li) => { if (l.kind !== 'river') return; const deep = riverDepth(l, w), fits = MA.Links && MA.Links.boatFits, fords = w.markers.filter((m) => m.type === 'ford'); if (!deep(1) && !deep(0)) return; const pts = MA.Water && MA.Water.riverPath ? MA.Water.riverPath(l) : D.smoothPts(l.points); const A = pts[0], B = pts[pts.length - 1]; const cum = [0]; for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1])); let step = 0, last = -1, wet = false;
      walk(pts, (i, x, y, t) => {
        if (i !== last) { if (last >= 0) { if (sea[i] && !wet) joint[last] = 1; if (!sea[i] && wet) joint[i] = 1; } step++; last = i; wet = !!sea[i]; } if (sea[i]) return;
        if (Math.hypot(x - A[0], y - A[1]) < 1.5 || Math.hypot(x - B[0], y - B[1]) < 1.5) joint[i] = 1;
        // a low bridge or a ford stops barges: the numbering jumps there, so that no boat slips past on the diagonal
        const open = fits ? fits(now, l, x, y, 'barge') : !fords.some((m) => Math.hypot(m.x - x, m.y - y) < 1); if (!open) { if (lane[i] < 0 || lane[i] === li) { lane[i] = li; nav[i] = 0; shut[i] = 1; } step += 10; return; } if (shut[i]) return;
        const at = deep(cum[Math.round(t * (pts.length - 1))] / (cum[pts.length - 1] || 1)); const d = fits && !MA.Water ? Math.max(3, at) : at; if (lane[i] >= 0 && lane[i] !== li) { joint[i] = 1; if (nav[i] >= d) return; lane[i] = -1; }
        const mx = (i % w.W) + 0.5, my = Math.floor(i / w.W) + 0.5; if (lane[i] < 0 || Math.hypot(x - mx, y - my) < Math.hypot(bx[i] - mx, by[i] - my)) { bx[i] = x; by[i] = y; } if (lane[i] < 0) along[i] = step; lane[i] = li; nav[i] = Math.max(d, 0.01); }); });
    const around = (o, R, f) => { for (let y = Math.max(0, Math.floor(o.y - R)); y <= Math.min(w.H - 1, o.y + R); y++) for (let x = Math.max(0, Math.floor(o.x - R)); x <= Math.min(w.W - 1, o.x + R); x++) if (Math.hypot(x + 0.5 - o.x, y + 0.5 - o.y) <= R) f(y * w.W + x); };
    for (const m of w.markers) if (m.type === 'bridge' || m.type === 'ford') around(m, 1.3, (i) => { if (m.barred || (SE && SE.flooded(w, m))) river[i] = plain[i]; else river[i] *= m.type === 'bridge' ? 0 : 0.25; }); else if (m.type === 'dock') around(m, 2.5, (i) => { harbour[i] = quay[i] = 1; });
    // a bridge over a sea or lake carries an army on foot, while boats pass below: deck = days to cross one of its cells
    const deck = new Float32Array(N), dx = new Float32Array(N), dy = new Float32Array(N); if (MA.Crossings) for (const m of w.markers) if (m.type === 'bridge' && m.on && !m.barred && !(SE && SE.flooded(w, m))) walk(MA.Crossings.lineOf(w, m), (i, x, y) => { river[i] = 0; if (!sea[i]) return; deck[i] = mi / MARCH; dx[i] = x; dy[i] = y; });
    for (const s of w.settlements) if (isPort(s)) around(s, 3.5, (i) => { harbour[i] = 1; });
    for (const s of w.settlements) around(s, 2, (i) => { quay[i] = 1; }); // any riverside settlement has boats to hire
    grid = { w, ver, sig, cost, sea, river, harbour, rx, ry, nav, lane, along, bx, by, joint, quay, deck, dx, dy }; routes.clear(); return grid;
  };
  W.atSea = (w, m) => { const x = clamp(Math.floor(m.x), 0, w.W - 1), y = clamp(Math.floor(m.y), 0, w.H - 1); const i = y * w.W + x, ice = MA.Seasons && MA.Seasons.ice(w); return (w.elev[i] <= 0 || w.terrain[i] === T.lake) && !(ice && ice[i]) && !flies(m) && !(grid && grid.w === w && grid.deck[i] && !sailing(m)); };
  const sailing = (m) => { const r = routes.get(m.id), q = r && r.path && r.path.seg[r.i]; return !!(m.aboard || (q && q.sea)); };
  // true while an army is travelling by river boat
  W.aboard = (w, m) => { if (!m.aboard || flies(m)) return false; const g = marchMap(w); return g.nav[cellIndex(w, m)] >= 0.01; };
  const groundAt = (w, o) => { const x = clamp(Math.floor(o.x), 0, w.W - 1), y = clamp(Math.floor(o.y), 0, w.H - 1); return MA.TERRAIN[w.terrain[y * w.W + x]].key; };

  class Heap { constructor() { this.p = []; this.v = []; } get size() { return this.p.length; }
    push(p, v) { const P = this.p, V = this.v; let i = P.length; P.push(p); V.push(v); while (i) { const j = (i - 1) >> 1; if (P[j] <= p) break; P[i] = P[j]; V[i] = V[j]; i = j; } P[i] = p; V[i] = v; }
    pop() { const P = this.p, V = this.v; const out = V[0]; const p = P.pop(), v = V.pop(); const n = P.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && P[c + 1] < P[c]) c++; if (P[c] >= p) break; P[i] = P[c]; V[i] = V[c]; i = c; } P[i] = p; V[i] = v; } return out; } }
  const NB = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142]];
  // extra days for stepping from cell c to cell n: crossing a river, boarding ships, landing
  const stepDelay = (g, c, n) => (g.sea[n] && !g.sea[c] ? (g.harbour[c] || g.harbour[n] ? 0.4 : BOATS_DAYS) : g.sea[c] && !g.sea[n] ? 0.3 : g.river[n] && !g.river[c] ? g.river[n] : 0);
  const cellIndex = (w, o) => clamp(Math.floor(o.y), 0, w.H - 1) * w.W + clamp(Math.floor(o.x), 0, w.W - 1);
  let scratch = null;
  // Quickest way from a to b for army m, on foot, by river boat and by ship.
  // Returns { pts, seg:[{ days, sea, river }], land, sea, river } or null. Land days are for a footman; sea marks every stretch by boat.
  // o.swim: miles a day in the water, for those who take no boat (travel.js). 0 = they stay on dry land
  W.route = (w, a, b, m, o) => {
    const mi = cellMiles(w); if (m && flies(m)) { const d = dist(a, b) * mi / MARCH; return { pts: [[a.x, a.y], [b.x, b.y]], seg: [{ days: d, sea: false }], land: d, sea: 0, river: 0 }; }
    const own = !!o && o.swim != null, need = own ? 99 : m ? draught(m) : 3; const g = marchMap(w), WW = w.W, H = w.H, N = WW * H; const s0 = cellIndex(w, a), e0 = cellIndex(w, b);
    // every cell counts twice: 0..N on foot, N..2N on the water
    const foot = m && a === m && !sailing(m); const s = (g.sea[s0] && !(foot && g.deck[s0])) || (m && a === m && m.aboard && g.nav[s0] >= need) ? s0 + N : s0, e = g.sea[e0] && !g.deck[e0] ? e0 + N : e0;
    if (!scratch || scratch.N !== N) scratch = { N, d: new Float32Array(2 * N), from: new Int32Array(2 * N), done: new Uint8Array(2 * N) };
    const best = scratch.d.fill(Infinity), from = scratch.from, done = scratch.done.fill(0); const heap = new Heap(); const ex = e0 % WW, ey = Math.floor(e0 / WW); const hk = mi / SAIL;
    const SE = MA.Seasons, flow = SE ? SE.riverSpeed(w) : [1, 1], sail = own ? (o.swim ? mi / o.swim : 0) : mi / SAIL / (SE ? SE.seaSpeed(w) : 1), down = mi / DOWNSTREAM / flow[0], up = mi / UPSTREAM / flow[1];
    // days per cell between two neighbouring cells by boat, or 0 where no boat can pass
    const boat = (c, n) => {
      if (g.sea[c] && g.sea[n]) return sail; if (g.sea[c]) return g.nav[n] >= need && g.joint[n] ? up : 0; if (g.sea[n]) return g.joint[c] ? down : 0; if (g.nav[n] < need) return 0;
      if (g.lane[c] === g.lane[n]) { const k = g.along[n] - g.along[c]; return Math.abs(k) > 3 ? 0 : k >= 0 ? down : up; } return g.joint[c] || g.joint[n] ? (g.nav[n] >= g.nav[c] ? down : up) : 0;
    };
    // days for one step between two states
    const step = (c, n, L) => {
      const cw = c >= N, nw = n >= N, ci = cw ? c - N : c, ni = nw ? n - N : n;
      if (ci === ni) return g.sea[ci] ? 0 : cw ? 0.3 : g.nav[ci] >= need ? (g.quay[ci] ? 0.4 : BOATS_DAYS) : 0;
      if (own && cw !== nw) return o.swim && (cw || !g.sea[ci]) ? L * ((cw ? sail : g.cost[ci]) + (nw ? sail : g.cost[ni])) / 2 : 0; /* into the water and out again */
      if (cw && nw) return L * boat(ci, ni); if (!cw && !nw && g.sea[ni] && !g.deck[ni]) return 0; if (!cw && nw && g.sea[ci]) return 0; /* nobody jumps off a bridge */
      if (!cw && !nw && (g.sea[ci] || g.sea[ni])) return L * ((g.deck[ci] || g.cost[ci]) + (g.deck[ni] || g.cost[ni])) / 2;
      return L * (g.cost[ci] + g.cost[ni]) / 2 + stepDelay(g, ci, ni);
    };
    const reach = (c, n, L, h) => { if (done[n]) return; const d = step(c, n, L); if (!d) return; const v = best[c] + d; if (v < best[n]) { best[n] = v; from[n] = c; heap.push(v + h, n); } };
    best[s] = 0; from[s] = -1; heap.push(0, s); let ok = s === e;
    while (heap.size) { const c = heap.pop(); if (done[c]) continue; done[c] = 1; if (c === e) { ok = true; break; } const wet = c >= N, i = wet ? c - N : c, cx = i % WW, cy = (i - cx) / WW;
      for (const [dx, dy, L] of NB) { const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= WW || y >= H) continue; const n = y * WW + x, h = Math.hypot(ex - x, ey - y) * hk;
        if (wet) { if (g.sea[n] || g.nav[n]) reach(c, n + N, L, h); if (g.sea[i] && !g.sea[n]) reach(c, n, L, h); } else { reach(c, g.sea[n] ? n + N : n, L, h); if (g.sea[n] && g.deck[n]) reach(c, n, L, h); } }
      if (g.nav[i]) reach(c, wet ? i : i + N, 0, Math.hypot(ex - cx, ey - cy) * hk); }
    if (!ok) return null;
    const cells = []; for (let c = e; c >= 0; c = from[c]) cells.push(c); cells.reverse(); const cc = cells.length > 1 ? cells : [cells[0], cells[0]];
    const onRiver = (c) => c >= N && !g.sea[c - N];
    let pts = cells.map((c) => { const i = c % N; return onRiver(c) ? [g.bx[i], g.by[i]] : c < N && g.sea[i] ? [g.dx[i], g.dy[i]] : g.rx[i] >= 0 ? [g.rx[i], g.ry[i]] : [(i % WW) + 0.5, Math.floor(i / WW) + 0.5]; }); pts[0] = [a.x, a.y]; if (pts.length > 1) pts[pts.length - 1] = [b.x, b.y]; else pts.push([b.x, b.y]);
    // even out the grid's zig-zags without moving the ends or leaving a river
    for (let k = 0; k < 2; k++) pts = pts.map((p, i) => (i && i < pts.length - 1 && !onRiver(cc[i]) ? [p[0] * 0.5 + (pts[i - 1][0] + pts[i + 1][0]) * 0.25, p[1] * 0.5 + (pts[i - 1][1] + pts[i + 1][1]) * 0.25] : p));
    const seg = []; let land = 0, sea = 0, river = 0;
    for (let i = 1; i < pts.length; i++) { const c = cc[i - 1], n = cc[i]; const L = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); const wet = c >= N || n >= N, rv = onRiver(c) || onRiver(n);
      const days = Math.max(1e-5, c === n ? L * (wet ? sail : g.deck[c] || g.cost[c]) : step(c, n, L)); seg.push(rv ? { days, sea: true, river: true } : { days, sea: wet }); if (wet) sea += days; else land += days; if (rv) river += days; }
    return { pts, seg, land, sea, river };
  };
  W.routeDays = (m, r) => (r ? r.land * MARCH / W.speed(m) + r.sea : Infinity);

  // ---------------------------------------------------------------- who holds the land, and how dangerous it is
  // Every stretch of land belongs to its nearest settlement: { towns, near } with an index into towns per cell, or -1.
  let held = null;
  W.holders = (w) => {
    const WW = w.W, H = w.H, N = WW * H; const towns = w.settlements.filter((s) => townStats(s).size > 0 || s.owner); let coast = 0; for (let i = 0; i < N; i++) if (w.elev[i] > 0 && w.terrain[i] !== T.lake) coast = (coast * 31 + i) | 0;
    const key = w.id + ':' + WW + ':' + coast + ':' + towns.map((s) => s.id + s.x.toFixed(1) + ',' + s.y.toFixed(1)).join(';'); if (held && held.key === key) { held.towns = towns; return held; }
    const near = new Int16Array(N).fill(-1), far = Math.pow(Math.max(WW, H) / 4, 2);
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < WW; x++, i++) { if (w.elev[i] <= 0 || w.terrain[i] === T.lake) continue; let bd = far; for (let k = 0; k < towns.length; k++) { const dx = towns[k].x - x - 0.5, dy = towns[k].y - y - 0.5, d = dx * dx + dy * dy; if (d < bd) { bd = d; near[i] = k; } } }
    held = { key, towns, near }; return held;
  };
  // a realm can outlaw another: its people and armies are banished from that realm's land
  W.outlawed = (w, by, who) => { const r = W.state(w).realms[by]; return !!(r && r.outlaws && r.outlaws.includes(who)); };
  W.setOutlaw = (w, by, who, on) => { const r = W.state(w).realms[by]; if (!r || by === who) return; const L = (r.outlaws || []).filter((k) => k !== who); if (on) L.push(who); if (L.length) r.outlaws = L; else delete r.outlaws; };
  // an outlaw standing on that realm's land is hunted on sight, even in peacetime
  const landlord = (w, m) => { const H = W.holders(w), k = H.near[cellIndex(w, m)]; return k >= 0 && keyOf(H.towns[k].owner) ? townSide(H.towns[k]) : null; };
  const hunted = W.hunted = (w, m) => { const s = w.war; if (!s || !Object.values(s.realms).some((r) => r.outlaws)) return null; const k = landlord(w, m); return k && W.outlawed(w, k, sideOf(m)) ? k : null; };
  const enemies = W.enemies = (w, a, b) => { const p = pact(w, a, b); return p ? p === 'war' || p === 'hostile' : hostile(w, sideOf(a), sideOf(b)) || hunted(w, a) === sideOf(b) || hunted(w, b) === sideOf(a); };
  const LAIRS = { dragon: [1200, 45], monster: [150, 18], danger: [250, 15], dungeon: [80, 8] }; // strength in footmen, reach in miles
  const ROUGH = { mountains: 0.12, cliffs: 0.15, swamp: 0.15, marsh: 0.1, volcanic: 0.4, desert: 0.12, dunes: 0.15, snow: 0.12, tundra: 0.08, ancient: 0.08 };
  W.DANGER = ['Safe', 'Not so safe', 'Slightly dangerous', 'Dangerous', 'Banished'];
  // How dangerous every cell is for army m: { level: index into DANGER, score: 0 to 1 (the levels change at DANGER_AT), why: index into reasons, reasons }.
  // seen(o) says whether an army, settlement or marker may be shown, so that a map for players gives nothing away.
  const DANGER_AT = W.DANGER_AT = [0.2, 0.42, 0.68];
  // The realms of enemy armies are dangerous all over: red around each army and the settlement it belongs to, fading to
  // dark orange in the rest of the realm. Gives { v, why } for every cell, 0 outside such realms.
  const enemyRealms = (w, m, seen, near, towns, side, mine, reason) => {
    const WW = w.W, H = w.H, mi = cellMiles(w), me = sideOf(m), v = new Float32Array(WW * H), why = new Uint16Array(WW * H), foes = new Map();
    for (const o of armies(w)) { const k = sideOf(o); if (o === m || !total(o) || !seen(o) || friendly(w, me, k) || !enemies(w, m, o)) continue; const f = foes.get(k) || foes.set(k, { all: 0, at: [] }).get(k), p = W.strength(o); f.all += p; f.at.push([o.x, o.y, p]); const s = homeOf(w, o); if (s && seen(s) && townSide(s) === k) f.at.push([s.x, s.y, p]); }
    const weight = (p) => Math.min(1, 5 * p / (p + mine)); // a band far too small to hurt this army counts for less
    for (const [k, f] of foes) {
      const cells = []; const land = (W.state(w).realms[k] || {}).land, Land = MA.Leaders && MA.Leaders.Land; const line = land && Land && Land.outline ? Land.outline(land) : null;
      for (let y = 0, i = 0; y < H; y++) {
        const cuts = []; if (line) for (let a = 0, b = line.length - 1; a < line.length; b = a++) { const [x1, y1] = line[a], [x2, y2] = line[b], c = y + 0.5; if ((y1 > c) !== (y2 > c)) cuts.push(x1 + (c - y1) / (y2 - y1) * (x2 - x1)); }
        for (let x = 0; x < WW; x++, i++) { if (w.elev[i] <= 0 || w.terrain[i] === T.lake) continue; const j = near[i]; let own = j >= 0 && side[j] === k && seen(towns[j]); if (!own && cuts.length && !(j >= 0 && friendly(w, me, side[j]))) { let n = 0; for (const c of cuts) if (c > x + 0.5) n++; own = n % 2 === 1; } if (own) cells.push(i); }
      }
      let far = 0; const gap = cells.map((i) => { let d = Infinity; for (const [x, y] of f.at) d = Math.min(d, Math.hypot(i % WW + 0.5 - x, Math.floor(i / WW) + 0.5 - y)); if (d > far) far = d; return d; });
      const r0 = Math.max(1, 15 / mi), reach = r0 + clamp(far * 0.7, 40 / mi, 200 / mi), low = 0.42 + 0.16 * weight(f.all), t = reason('Realm of ' + sideName(w, k) + ', whose army is your enemy');
      cells.forEach((i, n) => { let best = low; if (gap[n] < reach) for (const [x, y, p] of f.at) { const d = Math.hypot(i % WW + 0.5 - x, Math.floor(i / WW) + 0.5 - y), g = clamp((reach - d) / (reach - r0), 0, 1); best = Math.max(best, low + (0.42 + 0.44 * weight(p) - low) * g); } if (best > v[i]) { v[i] = best; why[i] = t; } });
    }
    return { v, why };
  };
  W.danger = (w, m, seen) => {
    const WW = w.W, H = w.H, N = WW * H, mi = cellMiles(w), me = sideOf(m), mine = Math.max(1, W.strength(m)); const calm = new Float32Array(N).fill(1), help = new Float32Array(N).fill(1), top = new Float32Array(N), why = new Uint16Array(N); const level = new Uint8Array(N); const reasons = ['Friendly or quiet land'];
    const reason = (t) => { const i = reasons.indexOf(t); return i >= 0 ? i : reasons.push(t) - 1; };
    const add = (i, v, k) => { calm[i] *= 1 - v; if (v > top[i]) { top[i] = v; why[i] = k; } };
    // spreads out from a place: full force within r0 miles, fading to nothing at r1 miles
    const spread = (o, r0, r1, f) => { const R = Math.max(1.5, r1 / mi), R0 = Math.min(R * 0.6, Math.max(1, r0 / mi)); for (let y = Math.max(0, Math.floor(o.y - R)); y <= Math.min(H - 1, o.y + R); y++) for (let x = Math.max(0, Math.floor(o.x - R)); x <= Math.min(WW - 1, o.x + R); x++) { const d = Math.hypot(x + 0.5 - o.x, y + 0.5 - o.y); if (d < R) f(y * WW + x, d <= R0 ? 1 : (R - d) / (R - R0)); } };
    const risk = (p) => Math.min(0.97, 1.3 * p / (p + mine));
    const { towns, near } = W.holders(w); const side = towns.map(townSide);
    const land = side.map((k, j) => { if (!seen(towns[j])) return [0.1, reason('Unknown country')]; const n = sideName(w, k); return friendly(w, me, k) ? [0, 0] : hostile(w, me, k) ? [0.45, reason('Land of ' + n + ', at war with you')] : towns[j].owner ? [0.25, reason('Land of ' + n + ', not your ally')] : [0.1, reason('Land of no realm')]; });
    const wild = reason('Far from any settlement'), sea = reason('Open water'), rough = reason('Hard country'), supply = m.supply != null && m.supply < 5 && share(m, 'undead') < 0.5 ? reason('Too far to go with so little food') : 0;
    for (let i = 0; i < N; i++) { if (w.elev[i] <= 0 || w.terrain[i] === T.lake) { add(i, 0.22, sea); continue; } const k = near[i]; if (k < 0) add(i, 0.3, wild); else if (land[k][0]) add(i, land[k][0], land[k][1]); const g = ROUGH[MA.TERRAIN[w.terrain[i]].key]; if (g) add(i, g, rough); }
    if (supply) for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < WW; x++, i++) { const d = Math.hypot(x + 0.5 - m.x, y + 0.5 - m.y) * mi / MARCH - m.supply; if (d > 0 && !(near[i] >= 0 && friendly(w, me, side[near[i]]))) add(i, Math.min(0.5, 0.2 + d * 0.05), supply); }
    for (const o of armies(w)) { if (o === m || !total(o) || !seen(o)) continue; const st = W.standing(w, m, o).value; if (enemies(w, m, o)) { const v = risk(W.strength(o)), t = reason(o.name + ' is near'); spread(o, 24, 72, (i, f) => add(i, v * f, t)); } else if (st === 'ally' || st === 'friend') spread(o, 12, 36, (i, f) => { help[i] *= 1 - (st === 'ally' ? 0.35 : 0.2) * f; }); }
    towns.forEach((s, j) => { if (!seen(s)) return; if (hostile(w, me, side[j])) { const v = risk(garrisonStrength(w, s) * (1 + townStats(s).walls * 0.2)), t = reason('Garrison of ' + s.name); spread(s, 8, 30, (i, f) => add(i, v * f, t)); } else if (friendly(w, me, side[j])) spread(s, 8, 24, (i, f) => { help[i] *= 1 - 0.35 * f; }); });
    for (const o of w.markers) { const L = LAIRS[o.type]; if (!L || !seen(o)) continue; const v = risk(L[0]), t = reason(o.name || (MA.MARKERS[o.type] || {}).name || 'A lair'); spread(o, L[1] / 3, L[1], (i, f) => add(i, v * f, t)); }
    const banned = side.map((k, j) => (seen(towns[j]) && W.outlawed(w, k, me) ? reason('Banished by ' + sideName(w, k)) : 0));
    const foe = enemyRealms(w, m, seen, near, towns, side, mine, reason), score = new Float32Array(N);
    for (let i = 0; i < N; i++) { let v = 1 - calm[i]; if (foe.v[i] > v) { v = foe.v[i]; if (foe.v[i] > top[i]) why[i] = foe.why[i]; } v *= help[i]; score[i] = v; level[i] = v < DANGER_AT[0] ? 0 : v < DANGER_AT[1] ? 1 : v < DANGER_AT[2] ? 2 : 3; if (near[i] >= 0 && banned[near[i]]) { level[i] = 4; why[i] = banned[near[i]]; } }
    return { level, score, why, reasons };
  };

  // ---------------------------------------------------------------- orders: { kind: march|attack|siege|garrison|patrol, x, y, target }
  const place = (w, o) => { if (o.target) { const t = o.kind === 'attack' ? armyById(w, o.target) : townById(w, o.target); return t ? { x: t.x, y: t.y } : null; } return { x: o.x, y: o.y }; };
  W.orderText = (w, o) => { const t = o.target && (o.kind === 'attack' ? armyById(w, o.target) : townById(w, o.target)); const n = t ? t.name : 'a lost target'; const near = () => { let b = null, bd = 6; for (const s of w.settlements) { const d = Math.hypot(s.x - o.x, s.y - o.y); if (d < bd) { bd = d; b = s; } } return b ? ' near ' + b.name : ''; }; return { march: 'March' + near(), patrol: 'Patrol' + near(), attack: 'Attack ' + n, siege: 'Take ' + n, garrison: 'Garrison ' + n }[o.kind] || o.kind; };
  W.order = (w, m, o, queue) => {
    ready(m); if (!queue) { m.orders = []; leaveSieges(w, m); if (m.status !== 'battle') m.status = 'marching'; }
    if (o.kind === 'attack') { const t = armyById(w, o.target); if (t && !enemies(w, m, t)) { if (pact(w, m, t) || sideOf(m) === sideOf(t)) W.setPact(w, m, t, 'war'); else W.declareWar(w, sideOf(m), sideOf(t), m); } }
    if (o.kind === 'siege') { const t = townById(w, o.target); if (t) W.declareWar(w, sideOf(m), townSide(t), t); }
    if (o.kind === 'patrol' && !queue) m.orders.push({ kind: 'patrol', x: +m.x.toFixed(2), y: +m.y.toFixed(2) });
    if (o.kind === 'patrol' && !queue) m.orders.unshift(o); else m.orders.push(o);
    routes.delete(m.id);
  };
  W.halt = (w, m) => { ready(m); m.orders = []; delete m.aboard; leaveSieges(w, m); if (m.status === 'marching' || m.status === 'besieging') m.status = 'camped'; routes.delete(m.id); };
  W.cancel = (w, m, i) => { ready(m); m.orders.splice(i, 1); if (i) return; leaveSieges(w, m); if (!m.orders.length) W.halt(w, m); else if (m.status === 'besieging') m.status = 'marching'; routes.delete(m.id); };
  W.lastStop = (w, m) => { const o = m.orders && m.orders[m.orders.length - 1]; return o ? place(w, o) : null; };
  const finish = (m) => { const o = m.orders.shift(); if (o && o.kind === 'patrol') m.orders.push(o); routes.delete(m.id); if (!m.orders.length && m.status === 'marching') m.status = 'camped'; };
  const leaveSieges = (w, m) => { for (const g of W.state(w).sieges) g.ids = g.ids.filter((i) => i !== m.id); };
  const atTown = (w, m) => { let b = null, bd = 1.2; for (const s of w.settlements) { const d = dist(m, s); if (d < bd) { bd = d; b = s; } } return b; };
  W.atTown = atTown;
  const behindWalls = (w, m) => { if (m.status !== 'garrison') return null; const s = atTown(w, m); return s && friendly(w, sideOf(m), townSide(s)) && townStats(s).walls > 0 ? s : null; };
  const fixed = (m) => m.lock === 'pos' || m.lock === 'sel'; // locked armies stay where the user put them

  // The route an army is following: made when needed, and again when its target or the army itself was moved.
  W.follow = (w, m) => {
    const o = m.orders && m.orders[0]; if (!o) return null; const at = place(w, o); if (!at) return null; const h = W.state(w).hours; marchMap(w); let r = routes.get(m.id);
    if (r && r.o === o && Math.hypot(r.x - m.x, r.y - m.y) < 0.05 && (Math.hypot(r.tx - at.x, r.ty - at.y) < 0.1 || (o.kind === 'attack' && Math.abs(h - r.h) < 6))) return r;
    const p = W.route(w, m, at, m); r = { o, x: m.x, y: m.y, tx: at.x, ty: at.y, h, path: p, i: 0, t: 0 }; routes.set(m.id, r); return r;
  };
  W.eta = (w, m) => { const r = W.follow(w, m); if (!r || !r.path) return null; const v = MARCH / W.speed(m); let d = 0; r.path.seg.forEach((s, i) => { if (i < r.i) return; const left = i === r.i ? s.days * (1 - r.t) : s.days; d += s.sea ? left : left * v; }); return d; };

  const move = (w, m, hours) => {
    if (m.status === 'battle' || m.status === 'besieging' || fixed(m) || !m.orders.length || !total(m)) return; const o = m.orders[0];
    const at = place(w, o); if (!at) { finish(m); return; }
    if (o.kind === 'attack') { const t = armyById(w, o.target); const s = t && behindWalls(w, t); if (s && pact(w, m, t) && !hostile(w, sideOf(m), townSide(s))) { W.log(w, 'tower-flag', `${m.name} cannot reach ${t.name} behind the walls of ${s.name}.`, m, tag(m)); finish(m); return; } if (s) { o.kind = 'siege'; o.target = s.id; W.declareWar(w, sideOf(m), townSide(s), s); routes.delete(m.id); return; } }
    if (m.status !== 'routed') m.status = 'marching';
    const r = W.follow(w, m); if (!r) return;
    if (!r.path) { W.log(w, 'cliff-crossing', `${m.name} finds no way to reach its goal and makes camp.`, m, tag(m)); finish(m); return; }
    let days = hours / 24; const v = MARCH / W.speed(m); const P = r.path;
    while (days > 0 && r.i < P.seg.length) { const s = P.seg[r.i]; const need = s.days * (s.sea ? 1 : v); const left = need * (1 - r.t); if (days >= left) { days -= left; r.i++; r.t = 0; } else { r.t += days / need; days = 0; } }
    const a = P.pts[Math.min(r.i, P.pts.length - 1)], b = P.pts[Math.min(r.i + 1, P.pts.length - 1)]; const now = P.seg[r.i];
    if (now && now.river) { if (!m.aboard) { m.aboard = 1; const near = w.settlements.reduce((k, t) => (dist(m, t) < (k ? dist(m, k) : 6) ? t : k), null); W.log(w, 'galleon', `${m.name} takes to the river${near ? ' near ' + near.name : ''}.`, m, tag(m)); } } else delete m.aboard;
    m.x = a[0] + (b[0] - a[0]) * r.t; m.y = a[1] + (b[1] - a[1]) * r.t; r.x = m.x; r.y = m.y;
    if (r.i >= P.seg.length) arrive(w, m, o);
  };
  const tag = (m) => (m.hidden ? { hid: 1 } : {});
  const arrive = (w, m, o) => {
    if (o.kind === 'siege') { const s = townById(w, o.target); if (!s) { finish(m); return; } if (friendly(w, sideOf(m), townSide(s))) { finish(m); m.status = 'garrison'; return; } W.declareWar(w, sideOf(m), townSide(s), s); besiege(w, m, s); return; }
    if (o.kind === 'attack') { const t = armyById(w, o.target); if (!t || dist(m, t) > reach(w)) { routes.delete(m.id); if (!t) finish(m); } return; }
    if (o.kind === 'garrison') { const s = townById(w, o.target); finish(m); if (m.status === 'routed') return; if (s && hostile(w, sideOf(m), townSide(s))) W.order(w, m, { kind: 'siege', target: s.id }); else if (!m.orders.length) { m.status = 'garrison'; W.log(w, 'tower-flag', `${m.name} takes up quarters in ${s ? s.name : 'town'}.`, m, tag(m)); } return; }
    if (m.status !== 'routed' && o.kind === 'march' && m.orders.length === 1) W.log(w, 'camping-tent', `${m.name} reaches its destination and makes camp.`, m, tag(m));
    finish(m);
  };

  // ---------------------------------------------------------------- battles
  const reach = (w) => Math.max(0.7, 4 / cellMiles(w)); // how close hostile armies must be to fight
  const sight = (w) => Math.max(2.5, 20 / cellMiles(w));
  const fighters = W.fighters = (w, b, side) => { const S = b.sides[side]; const out = S.ids.map((id) => armyById(w, id)).filter((m) => m && total(m) > 0); if (S.garrison && total(S.garrison) > 0) out.push(S.garrison); return out; };
  const battleOf = W.battleOf = (w, m) => W.state(w).battles.find((b) => b.sides.some((s) => s.ids.includes(m.id)));
  W.siegeOf = (w, m) => W.state(w).sieges.find((g) => g.ids.includes(m.id));
  const garrisonArmy = (w, s) => { const r = W.state(w).realms[townSide(s)] || {};
    return { id: 'gar:' + s.id, name: 'the garrison of ' + s.name, faction: s.owner || '', x: s.x, y: s.y, color: r.color || '#6b4a2a', units: W.garrisonUnits(w, s, garrisonOf(s)), commanders: [], morale: 72, supply: 9, arms: W.arms(s) }; };
  const place2 = { forest: 1.15, ancient: 1.2, hills: 1.25, mountains: 1.35, swamp: 1.1, marsh: 1.1, cliffs: 1.3 };
  const startBattle = (w, A, B, opt) => {
    const s = W.state(w); opt = opt || {}; const at = opt.town || { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }; let near = opt.town; if (!near) { let bd = 8; for (const t of w.settlements) { const d = dist(at, t); if (d < bd) { bd = d; near = t; } } }
    const name = (opt.town ? 'Assault on ' : 'Battle of ') + (near ? near.name : MA.names.place(U.rng((rand(w) * 1e9) | 0)));
    const b = { id: U.uid('bt'), name, x: at.x, y: at.y, h: s.hours, rounds: 0, ground: groundAt(w, at), walls: opt.town ? townStats(opt.town).walls : 0, town: opt.town ? opt.town.id : null, sides: [{ key: sideOf(A), ids: [], fell: 0, start: 0 }, { key: opt.town ? townSide(opt.town) : sideOf(B), ids: [], fell: 0, start: 0 }] };
    if (opt.town) b.sides[1].garrison = garrisonArmy(w, opt.town);
    s.battles.push(b); const join = (m, i) => joinBattle(w, b, m, i); (opt.with || [A]).forEach((m) => join(m, 0)); if (opt.town) { for (const m of armies(w)) if (m.status === 'garrison' && dist(m, opt.town) < 1.2 && friendly(w, sideOf(m), townSide(opt.town)) && !(opt.with || [A]).some((x) => pact(w, m, x) && !enemies(w, m, x))) join(m, 1); b.sides[1].start += total(b.sides[1].garrison); } else join(B, 1);
    // whoever was already standing there, or behind the walls, holds the better ground
    b.luck = [0.85 + 0.3 * rand(w), 0.85 + 0.3 * rand(w)]; // the fortunes of the day: close battles can go either way
    if (b.sides[0].key === b.sides[1].key) { b.sides[0].name = A.name; b.sides[1].name = B.name; } // two armies of one realm: the log names the armies
    b.holder = opt.town ? 1 : A.orders && A.orders.length ? (B.orders && B.orders.length ? -1 : 1) : 0;
    W.log(w, 'crossed-swords', opt.town ? `${A.name} storms ${opt.town.name}.` : `${b.name}: ${A.name} (${total(A).toLocaleString()}) meets ${B.name} (${total(B).toLocaleString()}).`, at, A.hidden || (B && B.hidden) ? { hid: 1 } : {}); emit('battle', b); return b;
  };
  const joinBattle = (w, b, m, side) => { ready(m); b.sides[side].ids.push(m.id); b.sides[side].start += total(m); m.status = 'battle'; delete m.aboard; if (b.rounds) W.log(w, 'rally-the-troops', `${m.name} joins the ${b.name.replace(/^(Battle|Assault)/, (x) => x.toLowerCase())}.`, m, tag(m)); };
  // attack power of a group against a given enemy
  const attack = (w, b, side, own, foe) => {
    const all = foe.flatMap((m) => m.units); const H = hp(all) || 1; const part = (t) => all.reduce((a, u) => a + (stat(u).t[t] ? u.count * stat(u).tough : 0), 0) / H; const cav = part('cav'), ranged = part('ranged'), undead = part('undead'), spear = part('spear');
    const rough = ['forest', 'ancient', 'mountains', 'swamp', 'marsh', 'cliffs'].includes(b.ground) || !!b.town; let P = 0;
    for (const m of own) { let p = 0; for (const u of m.units) { const s = stat(u), t = s.t; let k = 1; if (t.spear) k += 0.6 * cav; if (t.cav && !t.fly) k += 0.4 * ranged - 0.4 * spear; if (t.holy) k += 0.7 * undead; if (t.cav && !t.fly && rough) k *= 0.55; if (t.siege) k *= b.town ? 1 : 0.3; if (t.wood && (b.ground === 'forest' || b.ground === 'ancient')) k *= 1.25; if (t.rock && (b.ground === 'mountains' || b.ground === 'hills')) k *= 1.25; p += u.count * s.atk * k; }
      P += p * (0.55 + 0.45 * clamp(m.morale / 75, 0, 1.2)) * (1 + 0.03 * Math.min(4, captains(m))) * (m.supply === 0 ? 0.8 : 1) * (1 + (m.arms || 0)); }
    if (b.holder === side) P *= b.town ? 1 + 0.2 * b.walls : place2[b.ground] || 1.05; return P;
  };
  // spreads wounds over an army's troops; the front line takes more than archers and engines. Returns the number killed.
  const wound = (w, m, dmg) => {
    const front = (u) => { const t = stat(u).t; return u.count * stat(u).tough * (t.siege ? 0.25 : t.ranged ? 0.55 : 1); }; const S = m.units.reduce((a, u) => a + front(u), 0); if (!S) return 0; let dead = 0;
    for (const u of m.units) { if (!u.count) continue; const x = (u.hurt || 0) + dmg * front(u) / S; const k = Math.min(u.count, Math.floor(x / stat(u).tough)); u.count -= k; dead += k; u.hurt = +(x - k * stat(u).tough).toFixed(3); if (!u.count) u.hurt = 0; }
    m.units = m.units.filter((u) => u.count > 0); return dead;
  };
  const kill = (w, b, side, m, dmg) => { const n = wound(w, m, dmg); b.sides[side].fell += n; if (m.record) m.record.fallen += n; const foe = fighters(w, b, 1 - side).filter((x) => x.record); for (const f of foe) f.record.killed += Math.round(n / foe.length); return n; };
  const round = (w, b) => {
    b.rounds++; const F = [fighters(w, b, 0), fighters(w, b, 1)]; if (!F[0].length || !F[1].length) { endBattle(w, b, F[0].length ? 0 : 1); return; }
    const P = [attack(w, b, 0, F[0], F[1]) * b.luck[0], attack(w, b, 1, F[1], F[0]) * b.luck[1]]; const H = F.map((f) => f.reduce((a, m) => a + hp(m.units), 0));
    for (const i of [0, 1]) { const dmg = 0.035 * P[1 - i] * (0.7 + 0.6 * rand(w)); const lost = Math.min(1, dmg / H[i]); const odds = clamp(P[1 - i] / Math.max(1, P[i]), 0.4, 3);
      for (const m of F[i]) { kill(w, b, i, m, dmg * hp(m.units) / H[i]); const un = share(m, 'undead'); m.morale = clamp(m.morale - (lost * 130 + (odds - 1) * 1.2) * (1 - un), 0, 100); } }
    // broken armies leave the field; the undead do not flee, they crumble
    for (const i of [0, 1]) for (const m of F[i]) { const left = total(m); const S = b.sides[i]; const was = Math.max(1, S.start); if (!left) { fall(w, b, i, m); continue; } if (m.morale < 25) rout(w, b, i, m); else if (share(m, 'undead') > 0.5 && left < was * 0.18) { m.units = []; fall(w, b, i, m); } }
    const alive = [0, 1].map((i) => fighters(w, b, i).length); if (!alive[0] || !alive[1]) endBattle(w, b, alive[0] ? 0 : 1);
  };
  const removeArmy = (w, m) => { leaveSieges(w, m); routes.delete(m.id); w.markers = w.markers.filter((x) => x !== m); emit('gone', m); };
  const fall = (w, b, i, m) => { const S = b.sides[i]; if (m === S.garrison) { S.broken = true; return; } S.ids = S.ids.filter((x) => x !== m.id); W.log(w, 'tattered-banner', `${m.name} is destroyed at the ${b.name}.`, b, tag(m)); removeArmy(w, m); };
  const rout = (w, b, i, m) => {
    const S = b.sides[i]; const foe = fighters(w, b, 1 - i); const chase = Math.max(0, ...foe.map((f) => share(f, 'cav'))); // riders catch more of those who run
    kill(w, b, i, m, hp(m.units) * (0.05 + 0.18 * chase) * (0.6 + 0.8 * rand(w)));
    if (m === S.garrison) { S.broken = true; m.units = []; return; }
    S.ids = S.ids.filter((x) => x !== m.id); if (m.record) m.record.lost++; fates(w, b, m, 0.12);
    if (total(m) < 15 && hp(m.units) < 60) { m.units = []; W.log(w, 'tattered-banner', `${m.name} is scattered to the winds after the ${b.name}.`, b, tag(m)); removeArmy(w, m); return; }
    W.log(w, 'tattered-banner', `${m.name} breaks and flees the ${b.name} with ${total(m).toLocaleString()} survivors.`, m, tag(m)); flee(w, m, b);
  };
  const fates = (w, b, m, chance) => { for (const c of m.commanders || []) if (!c.fate && rand(w) < chance) { c.fate = pick(w, ['Slain', 'Captured', 'Missing']) + ' at the ' + b.name; W.log(w, 'death-skull', `${c.name || 'A commander'}${c.role ? ', ' + c.role : ''} of ${m.name}: ${c.fate.toLowerCase().replace(b.name.toLowerCase(), b.name)}.`, b, tag(m)); } };
  const haven = (w, m) => { let best = null, bd = Infinity; const k = sideOf(m); const S = W.state(w); for (const s of w.settlements) { if ((!keyOf(s.owner) && s.id !== m.home) || !friendly(w, k, townSide(s)) || S.sieges.some((g) => g.town === s.id)) continue; const d = dist(m, s) * (s.id === m.home ? 0.25 : 1); if (d < bd) { bd = d; best = s; } } return best; }; // its own settlement, unless another is much nearer
  const flee = (w, m, from) => {
    leaveSieges(w, m); m.status = 'routed'; m.safe = W.state(w).hours + 48; const s = haven(w, m); if (s && dist(s, from) > 1) { m.orders = [{ kind: 'garrison', target: s.id }]; routes.delete(m.id); return; }
    const R = Math.max(4, 40 / cellMiles(w)); let best = null, bs = -Infinity; const land = W.atSea(w, m) ? 0 : 1; // no friendly town: run for open ground away from the fight
    for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; const x = clamp(m.x + Math.cos(a) * R, 1, w.W - 1), y = clamp(m.y + Math.sin(a) * R, 1, w.H - 1); const i = cellIndex(w, { x, y }); if (land && (w.elev[i] <= 0 || w.terrain[i] === T.lake)) continue; let q = 1e9; for (const e of armies(w)) if (e !== m && enemies(w, e, m)) q = Math.min(q, Math.hypot(e.x - x, e.y - y)); q = Math.min(q, R * 2) + GROUND_BY_ID[w.terrain[i]][0]; if (q > bs) { bs = q; best = { x, y }; } }
    m.orders = best ? [{ kind: 'march', x: +best.x.toFixed(2), y: +best.y.toFixed(2) }] : []; routes.delete(m.id);
  };
  const endBattle = (w, b, win) => {
    const s = W.state(w); s.battles = s.battles.filter((x) => x !== b); const V = b.sides[win], L = b.sides[1 - win]; const town = b.town && townById(w, b.town); if (b.sides[1].garrison && town) town.garrison = total(b.sides[1].garrison);
    for (const id of V.ids) { const m = armyById(w, id); if (!m) continue; m.morale = clamp(m.morale + 12, 0, 100); if (m.record) m.record.won++; fates(w, b, m, 0.02); m.status = m.orders.length ? 'marching' : town && win === 1 ? 'garrison' : 'camped'; const o = m.orders[0]; if (o && o.kind === 'attack') { const t = armyById(w, o.target); if (!t || t.status === 'routed') finish(m); } routes.delete(m.id); }
    const who = (S) => S.name || sideName(w, S.key); const lost = (S) => `${S.fell.toLocaleString()} of ${S.start.toLocaleString()}`; const e = W.log(w, 'trophies-shelf', `${b.name}: victory for ${who(V)}. Losses: ${lost(V)}, against ${lost(L)} for ${who(L)}.`, b, { battle: b.name });
    if (town && win === 0) capture(w, town, V.ids.map((id) => armyById(w, id)).filter(Boolean)); else if (town) for (const id of V.ids) { const m = armyById(w, id); if (m) m.status = 'garrison'; }
    emit('battle-end', { b, win, e });
  };

  // ---------------------------------------------------------------- sieges
  const besiege = (w, m, s) => {
    const S = W.state(w); m.status = 'besieging'; let g = S.sieges.find((x) => x.town === s.id && friendly(w, x.key, sideOf(m))); if (g) { if (!g.ids.includes(m.id)) g.ids.push(m.id); return; }
    const walls = townStats(s).walls; g = { id: U.uid('sg'), town: s.id, key: sideOf(m), ids: [m.id], h: S.hours, breach: walls ? 0 : 1, food: 15 + walls * 15 }; S.sieges.push(g);
    if (walls) W.log(w, 'siege-tower', `${m.name} lays siege to ${s.name}.`, s, tag(m)); emit('siege', g);
  };
  const siegeHour = (w, g) => {
    const S = W.state(w); const s = townById(w, g.town); const all = g.ids.map((id) => armyById(w, id)).filter(Boolean); const holds = (m) => m.orders[0] && m.orders[0].kind === 'siege' && m.orders[0].target === g.town; const A = all.filter((m) => m.status === 'besieging'); const drop = () => { S.sieges = S.sieges.filter((x) => x !== g); };
    if (s && !A.length && all.some(holds)) return; // called away to fight a relieving army: the siege goes on if they win
    if (!s || !A.length) { drop(); if (s && g.breach < 1) W.log(w, 'tower-flag', `The siege of ${s.name} is lifted.`, s); return; }
    if (friendly(w, g.key, townSide(s))) { drop(); for (const m of A) { m.orders.shift(); m.status = 'garrison'; } return; }
    if (S.battles.some((b) => b.town === s.id)) return;
    if (s.noGarrison && undefended(w, s)) { drop(); capture(w, s, A); return; } // nobody to close the gates
    const walls = townStats(s).walls; const n = A.reduce((a, m) => a + total(m), 0), inside = Math.max(20, garrisonOf(s));
    if (walls && g.breach < 1) { let e = 0.04 * Math.min(2, n / (inside * 3)); for (const m of A) for (const u of m.units) e += u.count * stat(u).eng; g.breach = Math.min(1, g.breach + e / walls / 24); g.food -= 1 / 24; if (g.breach >= 1) W.log(w, 'broken-wall', `The walls of ${s.name} are breached.`, s); }
    if (g.food <= 0 && !undefended(w, s)) { W.log(w, 'tattered-banner', `Starved out, ${s.name} opens its gates.`, s); for (const m of armies(w)) if (m.status === 'garrison' && dist(m, s) < 1.2 && friendly(w, sideOf(m), townSide(s))) { m.morale = 30; flee(w, m, s); } s.garrison = 0; drop(); capture(w, s, A); return; }
    if (g.breach < 1) return;
    if (undefended(w, s)) { drop(); capture(w, s, A); return; }
    // storm the town when the odds are fair; otherwise keep it surrounded until it starves
    if (A.reduce((a, m) => a + W.strength(m), 0) > townStrength(w, s) * 0.75 || !walls) { drop(); startBattle(w, A[0], null, { town: s, with: A }); } else g.food -= 1 / 24;
  };
  const undefended = (w, s) => garrisonOf(s) < 5 && !armies(w).some((m) => m.status === 'garrison' && dist(m, s) < 1.2 && friendly(w, sideOf(m), townSide(s)));
  // an army with no allegiance that takes a town becomes a realm of its own, keeping its friends and enemies
  const crown = (w, m) => { const old = sideOf(m), S = W.state(w), seat = homeOf(w, m); m.faction = seat && !keyOf(seat.owner) ? seat.name : m.name; W.realm(w, m.faction, m); if (seat && !keyOf(seat.owner)) { seat.owner = m.faction; W.followHomes(w); } const k = keyOf(m.faction); for (const q of Object.keys(S.rel)) { const [a, b] = q.split('|'); if (a !== old && b !== old) continue; W.setRelation(w, k, a === old ? b : a, S.rel[q]); delete S.rel[q]; } };
  const capture = (w, s, A) => {
    const m = A[0]; if (!m) return; const S = W.state(w); if (!keyOf(m.faction)) crown(w, m); const old = townSide(s); const was = keyOf(s.owner) ? sideName(w, old) : ''; const r = W.realm(w, m.faction, m); s.owner = r.name; s.garrison = 0; for (const x of armies(w)) if (x.home === s.id) x.homeOwner = s.owner; // its armies stay with their own side
    // others who were besieging it carry on against the new owner if they are enemies, or give up the siege
    const rivals = S.sieges.filter((g) => g.town === s.id).flatMap((g) => g.ids).map((id) => armyById(w, id)).filter((x) => x && !A.includes(x)); S.sieges = S.sieges.filter((g) => g.town !== s.id);
    for (const x of rivals) { if (!hostile(w, sideOf(x), townSide(s)) && x.orders[0] && x.orders[0].kind === 'siege' && x.orders[0].target === s.id) x.orders.shift(); if (x.status === 'besieging') x.status = x.orders.length ? 'marching' : 'camped'; routes.delete(x.id); }
    const loot = evilSide(w, sideOf(m)); if (loot) s.sacked = Math.floor(S.hours); for (const a of A) { a.supply = W.CARRY; a.morale = clamp(a.morale + (loot ? 10 : 6), 0, 100); if (a.orders[0] && a.orders[0].kind === 'siege' && a.orders[0].target === s.id) a.orders.shift(); a.status = a.orders.length ? 'marching' : 'garrison'; routes.delete(a.id); }
    W.log(w, loot ? 'fire' : 'flying-flag', `${s.name} ${loot ? 'is sacked by' : 'falls to'} ${s.owner}${was ? ', taken from ' + was : ''}.`, s); emit('capture', s);
    if (was) { const e = W.realms(w)[old]; if (!e || (!e.towns.length && !e.armies.length)) W.log(w, 'crowned-skull', `Nothing remains of ${was}.`, s); }
  };

  // ---------------------------------------------------------------- hourly and daily life
  // which side of a battle an army nearby joins, or -1 to stay out: against its enemies, or beside an army it is allied with
  const takesSide = (w, b, m) => {
    const k = sideOf(m); const view = b.sides.map((S) => {
      const A = S.ids.map((id) => armyById(w, id)).filter(Boolean), P = A.map((x) => pact(w, m, x)); const calm = P.some((p) => p && p !== 'war' && p !== 'hostile');
      return { foe: !calm && (hostile(w, k, S.key) && (!A.length || P.some((p) => !p)) || A.some((x) => enemies(w, m, x))), kin: P.includes('ally') || (S.key === k && P.some((p) => !p)), ally: P.includes('ally') };
    });
    const joins = [0, 1].map((i) => (view[1 - i].foe || view[i].ally) && !view[i].foe && !view[1 - i].kin); return joins[0] === joins[1] ? -1 : joins[0] ? 0 : 1;
  };
  const engage = (w) => {
    const S = W.state(w); const A = armies(w).filter((m) => total(m) > 0); const R = reach(w), see = sight(w);
    for (const m of A) { const k = hunted(w, m); if (k && m.hunted !== k) W.log(w, 'hunting-horn', `${m.name} is banished from the land of ${sideName(w, k)} and is now hunted.`, m, tag(m)); if (k) m.hunted = k; else delete m.hunted; }
    for (const b of S.battles) for (const m of A) { if (m.status === 'battle' || m.status === 'routed' || behindWalls(w, m) || dist(m, b) > R * 1.5) continue; const q = takesSide(w, b, m); if (q >= 0) joinBattle(w, b, m, q); }
    for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) {
      const a = A[i], b = A[j]; if (a.status === 'battle' || b.status === 'battle') continue; const d = dist(a, b); if (d > see || !enemies(w, a, b)) continue; if (behindWalls(w, a) || behindWalls(w, b)) continue; const fled = (m, e) => m.status === 'routed' && ((m.safe || 0) > S.hours || !(e.orders[0] && e.orders[0].kind === 'attack' && e.orders[0].target === m.id)); if (fled(a, b) || fled(b, a)) continue; // only a deliberate pursuit catches a fleeing army
      if (d <= R) { const shy = [a, b].find((m, q) => m.stance === 'avoid' && m.status !== 'besieging' && !fixed(m) && W.speed(m) >= W.speed(q ? a : b) && (m.slip || 0) <= S.hours); if (shy && rand(w) < 0.6) { shy.slip = S.hours + 24; W.log(w, 'hidden', `${shy.name} slips past ${(shy === a ? b : a).name}.`, shy, tag(shy)); } if ((a.slip || 0) > S.hours || (b.slip || 0) > S.hours) continue; startBattle(w, a, b); continue; }
      for (const [m, e] of [[a, b], [b, a]]) if (e.status !== 'routed' && m.stance === 'aggressive' && !fixed(m) && m.status !== 'besieging' && m.status !== 'routed' && !(m.orders[0] && m.orders[0].kind === 'attack') && W.strength(m) > W.strength(e) * 0.8) { m.orders.unshift({ kind: 'attack', target: e.id }); routes.delete(m.id); if (m.status !== 'marching') m.status = 'marching'; W.log(w, 'hunting-horn', `${m.name} sights ${e.name} and gives chase.`, m, tag(m)); }
    }
  };
  const resupply = (w, m) => { for (const s of w.settlements) if (dist(m, s) < 1.6 && !hostile(w, sideOf(m), townSide(s)) && townStats(s).size) return s; return null; };
  const upkeep = (w, m) => { // four times a day
    const q = 0.25, un = share(m, 'undead'); const S = W.state(w); if (m.status === 'routed') { if ((m.safe || 0) <= S.hours && m.morale >= 40) { m.status = m.orders.length ? 'marching' : 'camped'; W.log(w, 'rally-the-troops', `${m.name} rallies.`, m, tag(m)); } }
    const s = resupply(w, m); if (un < 0.5 && m.status !== 'battle') { if (s) m.supply = Math.min(W.CARRY, m.supply + 4 * q); else { const near = haven(w, m); const wagons = near ? 0.5 * clamp(1.5 - dist(m, near) * cellMiles(w) / 120, 0, 1) : 0; // supply wagons reach about 60 miles in full, 180 at most
      const f = W.atSea(w, m) ? 0.3 : Math.max(0, Math.min(1.1, GROUND_BY_ID[MA.T[groundAt(w, m)]][1] * (MA.Seasons ? MA.Seasons.forage(w, m.x, m.y) : 1) * Math.min(1, 1500 / Math.max(1, total(m))) + wagons)); m.supply = clamp(m.supply + (f - 1) * q, 0, W.CARRY); } m.supply = +m.supply.toFixed(3); }
    if (m.supply === 0 && un < 0.5) { m.morale = clamp(m.morale - 5 * q, 0, 100); const n = wound(w, m, hp(m.units) * 0.02 * q); m.record.fallen += n; if (!m.hungry) { m.hungry = 1; W.log(w, 'meat', `${m.name} has run out of food. Soldiers begin to desert.`, m, tag(m)); } if (total(m) < 15 && hp(m.units) < 60) { W.log(w, 'tattered-banner', `${m.name} starves and disbands.`, m, tag(m)); removeArmy(w, m); return; } }
    else { if (m.supply > 3) delete m.hungry; const rest = m.status === 'garrison' ? 8 : m.status === 'camped' ? 6 : m.status === 'battle' ? 0 : m.status === 'besieging' ? 1 : 3; const base = baseMorale(m); if (m.morale < base) m.morale = Math.min(base, m.morale + rest * q); else m.morale = Math.max(base, m.morale - 2 * q); }
    // recruits fill the ranks in the army's own towns, up to its full muster
    if (m.status === 'garrison' && s && (keyOf(s.owner) || s.id === m.home) && friendly(w, sideOf(m), townSide(s)) && !S.sieges.some((g) => g.town === s.id)) { const rate = 0.006 * townStats(s).size * q * 4; for (const u0 of m.muster) { let u = m.units.find((x) => x.type === u0.type); const have = u ? u.count : 0; if (have >= u0.count) continue; const want = u0.count * rate * 0.5 + rand(w); const add = Math.min(u0.count - have, Math.floor(want)); if (add <= 0) continue; if (!u) { u = { type: u0.type, count: 0 }; m.units.push(u); } u.count += add; } }
    m.morale = +m.morale.toFixed(2);
  };
  const townsDaily = (w) => { const S = W.state(w); for (const s of w.settlements) { if (s.garrison == null) continue; const full = garrisonFull(s); if (s.garrison >= full || S.sieges.some((g) => g.town === s.id)) continue; const hurt = s.sacked != null && S.hours - s.sacked < 24 * 60; s.garrison = Math.min(full, Math.round(s.garrison + Math.max(1, full * (hurt ? 0.006 : 0.015)))); } };

  // ---------------------------------------------------------------- realms that run themselves
  const think = (w, e, all) => {
    const S = W.state(w), k = e.key; const mi = cellMiles(w); const foes = all.flatMap((x) => (hostile(w, k, x.key) ? x.armies : [])).concat(armies(w).filter((m) => (!keyOf(m.faction) && hostile(w, sideOf(m), k)) || (hunted(w, m) === k && !hostile(w, sideOf(m), k))));
    const targets = w.settlements.filter((s) => (keyOf(s.owner) ? hostile(w, k, townSide(s)) : e.r.evil && townStats(s).size > 0)); const busy = new Set();
    for (const m of e.armies) if (m.orders && m.orders[0] && m.orders[0].target) busy.add(m.orders[0].target);
    for (const m of e.armies) {
      if (fixed(m) || m.status === 'battle' || m.status === 'besieging' || m.status === 'routed' || !total(m)) continue; const P = W.strength(m); const full = m.muster.reduce((a, u) => a + u.count, 0) || 1; const home = haven(w, m);
      const tired = m.morale < 50 || total(m) < full * (m.status === 'garrison' ? 0.75 : 0.5) || (m.supply < (m.status === 'garrison' ? W.CARRY * 0.8 : 6) && share(m, 'undead') < 0.5);
      if (tired && home) { if (dist(m, home) > 1.2 && !(m.orders[0] && m.orders[0].kind === 'garrison')) W.order(w, m, { kind: 'garrison', target: home.id }); else if (dist(m, home) <= 1.2) { m.status = 'garrison'; m.orders = []; } continue; }
      if (m.orders.length) continue; const near = (o) => dist(m, o) * mi;
      const own = S.sieges.find((g) => { const s = townById(w, g.town); return s && townSide(s) === k && near(s) < 300; }); // relieve a besieged town first
      if (own) { const f = own.ids.map((id) => armyById(w, id)).find((x) => x && enemies(w, m, x) && W.strength(x) < P * 1.3); if (f) { W.order(w, m, { kind: 'attack', target: f.id }); continue; } }
      const prey = armies(w).filter((f) => { const p = f !== m && pact(w, m, f); return f !== m && (p ? p === 'war' : foes.includes(f)) && total(f) > 0 && f.status !== 'garrison' && f.status !== 'routed' && near(f) < 90 && W.strength(f) < P * 1.05 && !busy.has(f.id); }).sort((a, b) => near(a) - near(b))[0]; if (prey) { W.order(w, m, { kind: 'attack', target: prey.id }); busy.add(prey.id); continue; }
      const lost = m.lost || []; const T2 = targets.filter((s) => !busy.has(s.id) && !lost.includes(s.id) && townStrength(w, s) < P * 0.9).map((s) => ({ s, v: near(s) / (1 + townStats(s).size * 0.35) })).sort((a, b) => a.v - b.v).slice(0, 3);
      let went = false; for (const { s } of T2) { const r = W.route(w, m, s, m); if (!r || W.routeDays(m, r) > 60) { m.lost = lost.concat(s.id).slice(-20); continue; } W.order(w, m, { kind: 'siege', target: s.id }); W.log(w, 'rally-the-troops', `${m.name} marches on ${s.name}.`, m, tag(m)); busy.add(s.id); went = true; break; }
      if (!went && home && m.status !== 'garrison') W.order(w, m, { kind: 'garrison', target: home.id });
    }
  };
  const monthly = (w, e, all) => {
    // raise a new host when the realm has the towns to support one
    const S = W.state(w); const size = e.towns.reduce((a, s) => a + townStats(s).size, 0); if (size >= 3 && e.armies.length < 1 + Math.floor(size / 8)) { const s = e.towns.filter((t) => !S.sieges.some((g) => g.town === t.id) && !(t.sacked != null && S.hours - t.sacked < 24 * 60)).sort((a, b) => townStats(b).size - townStats(a).size)[0]; if (s && townStats(s).size >= 2) { const m = W.muster(w, e.r, s, clamp(size / 12, 0.4, 1.5)); W.log(w, 'rally-the-troops', `${m.name} is raised at ${s.name} for ${e.r.name}, ${total(m).toLocaleString()} strong.`, s); } }
    for (const o of all) { if (o.key <= e.key || !o.r.ai || e.r.evil || o.r.evil || !e.towns.length || !o.towns.length) continue; const rel = W.relation(w, e.key, o.key); const near = Math.min(...e.towns.map((a) => Math.min(...o.towns.map((b) => dist(a, b))))) * cellMiles(w); if (rel === 'peace' && near < 200 && rand(w) < 0.08) W.declareWar(w, e.key, o.key, e.towns[0]); else if (rel === 'war' && rand(w) < 0.07) { W.setRelation(w, e.key, o.key, 'peace'); W.log(w, 'tied-scroll', `${e.r.name} and ${o.r.name} make peace.`); for (const m of e.armies.concat(o.armies)) if (m.orders && (m.orders[0] || {}).target) { if (m.status === 'besieging' || m.status === 'marching') W.halt(w, m); } } }
  };
  // a new army for a realm, standing in one of its towns
  W.muster = (w, r, s, scale) => { const m = MA.WorldExtras.newArmy(r.preset === 'custom' ? 'kingdom' : r.preset, s.x, s.y); m.faction = r.name; m.color = r.color; m.units.forEach((u) => { u.count = Math.max(1, Math.round(u.count * scale * (0.85 + 0.3 * rand(w)))); }); const bare = (n) => n.replace(/^The /, ''); const taken = new Set(armies(w).map((x) => bare(x.name))); if (taken.has(bare(m.name))) m.name = m.name + ' of ' + s.name; for (let i = 2, base = m.name; taken.has(bare(m.name)); i++) m.name = base + ' ' + i; m.status = 'garrison'; ready(m); w.markers.push(m); return m; };

  const hourly = (w) => {
    const S = W.state(w); W.followHomes(w); for (const m of armies(w)) ready(m);
    engage(w); for (const b of S.battles.slice()) round(w, b); for (const g of S.sieges.slice()) siegeHour(w, g); for (const m of armies(w)) if (m.status === 'besieging' && !W.siegeOf(w, m)) m.status = m.orders.length ? 'marching' : 'camped';
    if (S.hours % 6 === 0) for (const m of armies(w)) if (total(m)) upkeep(w, m);
    if (S.hours % 24 === 0) { townsDaily(w); const all = Object.values(W.realms(w)); const month = S.hours % 720 === 0; for (const e of all) if (e.r.ai) { if (month) monthly(w, e, all); think(w, e, all); } }
    emit('hour', w); // events.js and everything else that lives by the clock
  };
  // Moves the world on by some hours (fractions are fine).
  W.advance = (w, hours) => {
    const S = W.state(w); let left = hours; let guard = 0;
    while (left > 1e-9 && guard++ < 1e5) { const next = Math.floor(S.hours + 1e-6) + 1; const step = Math.min(left, next - S.hours); for (const m of armies(w)) { ready(m); move(w, m, step); } S.hours += step; left -= step; if (next - S.hours < 1e-6) { S.hours = next; hourly(w); } }
  };

  // ---------------------------------------------------------------- setting up a war on a world that has none
  const STAGE = [['kingdom', '#2f5f9a'], ['orcs', '#6a7a2a'], ['kingdom', '#9a2f3a'], ['elves', '#3f7a4a'], ['dwarves', '#8a5a2a'], ['undead', '#4a3a5a']];
  // Shares the settlements out between realms by distance from their capitals, and musters a host at each capital.
  W.setStage = (w, count) => {
    const S = W.state(w); const towns = w.settlements.filter((s) => townStats(s).size > 0); if (towns.length < 2) return 0; const n = clamp(count, 2, Math.min(STAGE.length, towns.length));
    const caps = [towns.slice().sort((a, b) => townStats(b).size - townStats(a).size)[0]]; while (caps.length < n) { let best = null, bv = -1; for (const s of towns) { if (caps.includes(s)) continue; const v = Math.min(...caps.map((c) => dist(c, s))) * (1 + 0.15 * townStats(s).size); if (v > bv) { bv = v; best = s; } } caps.push(best); }
    const keys = []; caps.forEach((c, i) => { const [preset, color] = STAGE[i]; let name = preset === 'kingdom' ? 'The Crown of ' + c.name : MA.WorldExtras.PRESETS[preset].faction; if (S.realms[keyOf(name)] && keys.includes(keyOf(name))) name += ' of ' + c.name; const k = keyOf(name); S.realms[k] = { name, color, ai: true, evil: EVIL_PRESETS.has(preset), preset }; keys.push(k); });
    for (const s of w.settlements) { let b = 0, bd = Infinity; caps.forEach((c, i) => { const d = dist(c, s); if (d < bd) { bd = d; b = i; } }); s.owner = S.realms[keys[b]].name; }
    if (n > 2) W.setRelation(w, keys[0], keys[2], 'war');
    caps.forEach((c, i) => W.muster(w, S.realms[keys[i]], c, 1)); W.log(w, 'crossed-swords', `${n} realms stand ready for war.`); return n;
  };
  W.hostile = hostile; W.friendly = friendly; W.dist = dist;
})(window.MA);
