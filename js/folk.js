/* D&D Map Builder - families and workplaces: who lives where, what they do and who they are related to.

   town.folk = { n, who: { id: person }, done: { buildingId: 1 } }     the people of one town, made with the town
   person    = { id, name, type (portrait), role, species, subrace,
                 home, work, at: building ids,  spouse: id, parents: [ids],  age: 'child' | 'adult' | 'elder' }
   at        the one building where they can be met: at work if they run a place, out at the tavern, otherwise at home.
   npc.person on a character in a room is the link back. Until a room is opened the person is the true record, and
   Interior.create() furnishes the room from it. After that the character in the room is, and F.sync copies it back.
   Characters the user added or changed are never replaced. They join the register as they are. */
'use strict';
(function (MA) {
  const U = MA.util, { h } = MA.dom, UI = MA.ui, N = MA.NPCS, LR = MA.LoreRules, C = MA.Characters, R = MA.NPCRules;
  const F = MA.Folk = {};
  const app = () => MA.app, world = () => MA.app && MA.app.world;

  // ---------------------------------------------------------------- places
  const HOMES = ['cottage', 'wooden_house', 'stone_house', 'windmill'], NOBLE = ['mansion', 'noble_estate'];
  // who runs a place: portrait, role, and whether they live on the premises
  const shop = ['meeple', 'Shopkeeper'], guard = ['black-knight-helm', 'Captain of the Guard', true], mage = ['wizard-face', 'Wizard', true], priest = ['monk-face', 'High Priest', true];
  const KEEPER = {
    tavern: ['meeple', 'Barkeep'], inn: ['meeple', 'Innkeeper'], blacksmith: ['dwarf-face', 'Master smith'], general_store: shop, trading_post: shop, bakery: shop, market: shop, stables: ['meeple', 'Stablemaster'], mine: ['dwarf-face', 'Mine foreman'], lighthouse: ['meeple', 'Lighthouse keeper', true], harbour: ['meeple', 'Harbourmaster'], farm: ['farmer', 'Farmer'],
    temple: priest, shrine: priest, wizard_tower: mage, magic_academy: mage, barracks: guard, guard_tower: guard, fortress: guard, gate: guard, mansion: ['old-king', 'Owner', true], noble_estate: ['old-king', 'Owner', true],
  };
  // who works under them: portrait, role, how many
  const HELPER = { blacksmith: ['meeple', 'Apprentice smith', 1], mansion: ['meeple', 'Servant', 1], noble_estate: ['meeple', 'Servant', 1], barracks: ['pikeman', 'Soldier', 3], fortress: ['pikeman', 'Soldier', 3], gate: ['pikeman', 'Soldier', 1], temple: ['prayer-beads', 'Acolyte', 1], wizard_tower: ['pointy-hat', 'Apprentice mage', 1], magic_academy: ['pointy-hat', 'Apprentice mage', 3] };
  const DRESSED = ['Apprentice smith', 'Servant']; // Interior.create puts these in the room itself
  // where a trade is worked, best first. Trades that are not listed are worked from home or out of town
  const smithy = ['blacksmith'], water = ['harbour', 'dock', 'long_pier', 'jetty', 'bridge'], dealers = ['market', 'trading_post', 'general_store'], watch = ['barracks', 'gate', 'guard_tower', 'fortress'], field = ['farm'];
  const WORKS = {
    Farmer: field, Shepherd: field, Swineherd: field, Beekeeper: field, Labourer: ['mine', 'harbour', 'farm', 'stables', 'windmill', 'dock'], Washerwoman: ['inn', 'mansion', 'noble_estate', 'temple'], 'Night watchman': watch, Ferryman: water, Innkeeper: ['inn'], Barkeep: ['tavern'], Cook: ['inn', 'tavern', 'mansion', 'barracks', 'fortress'], Butcher: ['market', 'general_store'],
    Blacksmith: smithy, Merchant: dealers, Moneylender: ['market', 'trading_post'], 'Spice trader': dealers, Clerk: ['trading_post', 'harbour', 'magic_academy', 'temple'], 'Dwarven miner': ['mine'], 'Dwarven brewer': ['tavern', 'inn'], 'Dwarven smith': smithy, 'Elven minstrel': ['tavern', 'inn'], 'Town guard': watch, Healer: ['temple', 'shrine'], Bard: ['tavern', 'inn'], Juggler: ['market'],
    Scribe: ['magic_academy', 'temple', 'trading_post'], Copyist: ['magic_academy', 'temple'], Guide: ['inn', 'trading_post'], 'Mountain guide': ['inn', 'trading_post'], Sailor: ['harbour', 'long_pier', 'dock'], Deckhand: ['harbour', 'long_pier', 'dock'], Cleric: ['temple', 'shrine'], Acolyte: ['temple', 'shrine'], Soldier: watch, Veteran: ['training_ground'].concat(watch), Scout: watch, 'Apprentice mage': ['magic_academy', 'wizard_tower'],
  };
  const ROVING = ['Pilgrim', 'Travelling tinker', 'Wandering scholar', 'Fortune teller', 'Court jester', 'Elven envoy', 'Northlander skald', 'Curious child', 'Errand runner', 'Innkeeper', 'Barkeep']; // not someone who settles down here, or a job that is taken
  const YOUNG = ['Curious child', 'Errand runner'];

  const surname = (name) => { const p = String(name || '').trim().split(/\s+/); return p.length > 1 ? p[p.length - 1] : ''; };
  const formOf = (p) => C.ofName(p.name).form;
  const peopleOf = (p) => (p.species && p.species !== 'none' ? LR.keyOf(p.species, p.subrace) : C.ofName(p.name).people);
  const typeName = (b) => (MA.BUILDINGS[b.type] || {}).name || 'Building';
  F.placeName = (b) => b.name || (HOMES.includes(b.type) && surname(b.owner) ? `The ${surname(b.owner)} home` : typeName(b));
  const buildings = (t) => t.objects.filter((o) => o.kind === 'building');
  const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const tokens = (b) => { const out = []; if (b.interior && b.interior.floors) for (const fl of b.interior.floors) for (const o of fl.objects) if (o.kind === 'npc') out.push({ o, fl, b }); return out; };

  // ---------------------------------------------------------------- finding people
  const fresh = new Map(); // building id -> folk, for towns that were generated but are not (or not yet) part of the world
  const remember = (t) => { if (fresh.size > 30000) fresh.clear(); for (const b of buildings(t)) fresh.set(b.id, t.folk); };
  const townOf = (b) => { // the very same building first: a copied town has buildings with the same ids
    const w = world(); if (!w) return null; const find = (ok) => { for (const s of w.settlements) { const t = s.townId && w.towns[s.townId]; if (t && t.objects.some(ok)) return { t, s }; } return null; }; return find((o) => o === b) || find((o) => o.id === b.id);
  };
  const all = (folk) => (folk ? Object.values(folk.who) : []);
  // where someone can be met right now: { b, o, fl } (o and fl once the room exists), or null when they are gone
  const whereIs = (t, p) => { const b = t.objects.find((x) => x.id === p.at); if (!b) return null; if (!b.interior) return { b }; return tokens(b).find((x) => x.o.person === p.id) || null; };
  const seen = (x) => !!x && (app().dmMode || !(x.b.hidden || (x.o && x.o.hidden)));
  // everyone still around, with where they are: [{ p, b, o, fl }]
  F.present = (t) => { const at = new Map(buildings(t).map((b) => [b.id, b])), room = new Map(); const out = []; for (const p of all(t.folk)) { const b = at.get(p.at); if (!b) continue; if (!b.interior) { out.push({ p, b }); continue; } if (!room.has(b.id)) room.set(b.id, new Map(tokens(b).map((x) => [x.o.person, x]))); const x = room.get(b.id).get(p.id); if (x) out.push({ p, b, o: x.o, fl: x.fl }); } return out; };

  // [[person, 'spouse' | 'parent' | 'child' | 'sibling' | 'grandparent' | 'grandchild'], ...]
  const kinOf = (folk, p) => {
    const out = new Map(), add = (id, k) => { const q = folk.who[id]; if (q && q !== p && !out.has(q)) out.set(q, k); }, up = (q) => (q && q.parents) || [], ps = all(folk);
    add(p.spouse, 'spouse'); up(p).forEach((id) => add(id, 'parent')); const kids = ps.filter((q) => up(q).includes(p.id)); kids.forEach((q) => add(q.id, 'child')); ps.forEach((q) => { if (up(q).some((id) => up(p).includes(id))) add(q.id, 'sibling'); });
    up(p).forEach((id) => up(folk.who[id]).forEach((g) => add(g, 'grandparent'))); kids.forEach((k) => ps.forEach((q) => { if (up(q).includes(k.id)) add(q.id, 'grandchild'); })); return [...out];
  };
  const KIN = { spouse: ['Husband', 'Wife', 'Spouse'], parent: ['Father', 'Mother', 'Parent'], child: ['Son', 'Daughter', 'Child'], sibling: ['Brother', 'Sister', 'Sibling'], grandparent: ['Grandfather', 'Grandmother', 'Grandparent'], grandchild: ['Grandson', 'Granddaughter', 'Grandchild'] };
  const kinName = (p, k) => { const f = formOf(p); return KIN[k][f < 0 ? 2 : f]; };

  // ---------------------------------------------------------------- making people
  const newFolk = () => ({ n: 0, who: {}, done: {} });
  const add = (folk, p) => { p.id = 'p' + (++folk.n); folk.who[p.id] = p; return p; };
  const person = (folk, r, { name, type, role, people, like, home, work = '', at, age = 'adult' }) => {
    const p = { name, type, role, home, work, at: at || home, age }; if (like && like.species && peopleOf(like) === people) { p.species = like.species; p.subrace = like.subrace; } else C.setPeople(p, people, r); return add(folk, p);
  };
  let owners = []; // names of building owners in the town that is being settled
  const newName = (folk, r, people, form, family) => { const used = new Set(all(folk).map((p) => p.name).concat(owners)), near = new Set([...used].filter((n) => surname(n) === family).map((n) => n.split(' ')[0])); let name = ''; for (let i = 0; i < 12; i++) { const [first, last] = C.name(r, people, form, family).split(' '); name = first + ' ' + (family || last); if (!used.has(name) && !near.has(first)) break; } return name; };
  // a trade that suits the person and can be worked in this town. null when the rules leave nobody
  const trade4 = (x, b, people, form, r, taken) => {
    let best = null; for (let i = 0; i < 12; i++) {
      const w = R.pick(r, 'home', b, { taken: ROVING.concat(taken), people, stl: x.s }); if (!w) break; const fixed = C.fixedForm(w.icon, w.role); if (fixed !== null && form >= 0 && fixed !== form) continue;
      const site = workplace(x, w.role, b); if (site) return { type: w.icon, role: w.role, work: site.id }; if (!best) best = { type: w.icon, role: w.role, work: '' }; if (i > 4) break;
    }
    return best || (R.allowed('home', 'meeple', 'Townsperson', b) ? { type: 'meeple', role: 'Townsperson', work: '' } : null);
  };
  const workplace = (x, role, home) => { for (const type of WORKS[role] || []) { const ls = x.all.filter((b) => b.type === type && b.style !== 'ruined' && !b.hidden && (x.crew[b.id] || 0) < 5).sort((a, b) => (x.crew[a.id] || 0) - (x.crew[b.id] || 0) || far(a, home) - far(b, home)); if (ls.length) return ls[0]; } return null; };
  const hire = (x, id) => { if (id) x.crew[id] = (x.crew[id] || 0) + 1; };

  // One home: a couple or a single parent, their children, sometimes a grandparent. partner: runs a place in town and lives here
  const SIZE = { cottage: 2, wooden_house: 3, stone_house: 3, windmill: 2, mansion: 2, noble_estate: 3 };
  const household = (x, b, head, partner, r) => {
    const { folk } = x, people = peopleOf(head), family = surname(head.name), noble = NOBLE.includes(b.type), form = formOf(head); let mate = partner || null; const taken = [head.role];
    const newcomer = (f, age, job) => person(folk, r, Object.assign({ name: newName(folk, r, people, f, family), people, like: head, home: b.id, age }, job));
    if (!mate && r() < 0.72) { const f = form < 0 ? (r() < 0.5 ? 0 : 1) : 1 - form; const job = noble ? { type: f ? 'queen-crown' : 'old-king', role: f ? 'Lady of the house' : 'Lord of the house' } : trade4(x, b, people, f, r, taken); if (job) { mate = newcomer(f, 'adult', job); hire(x, job.work); taken.push(job.role); } }
    if (mate) { mate.spouse = head.id; head.spouse = mate.id; } const parents = mate ? [head.id, mate.id] : [head.id];
    const kids = r.int(mate ? 1 : 0, SIZE[b.type]); for (let i = 0; i < kids; i++) {
      const f = r() < 0.5 ? 0 : 1, grown = r() < 0.3; let q = null;
      if (grown) { const job = noble ? { type: f ? 'queen-crown' : 'old-king', role: i ? (f ? 'Daughter' : 'Son') + ' of the house' : 'Heir to the house' } : trade4(x, b, people, f, r, taken); if (job) { q = newcomer(f, 'adult', job); q.grown = 1; hire(x, job.work); taken.push(job.role); } }
      else { const role = r.pick(YOUNG); if (R.allowed(noble ? null : 'home', 'baby-face', role, b)) q = newcomer(f, 'child', { type: 'baby-face', role }); }
      if (q) q.parents = parents.slice();
    }
    if (r() < 0.22 && R.allowed(noble ? null : 'home', 'meeple', 'Townsperson', b)) { const f = r() < 0.5 ? 0 : 1, old = newcomer(f, 'elder', { type: 'meeple', role: 'Townsperson' }); head.parents = [old.id]; }
  };

  // ---------------------------------------------------------------- settling a town
  // Gives every building that is not in the register yet its people. isNew: the town was only just generated.
  F.settle = (t, s, isNew) => {
    const folk = t.folk || (t.folk = newFolk()), list = buildings(t); let todo = list.filter((b) => !folk.done[b.id]); if (!todo.length) return false;
    if (!isNew) for (const b of todo) { const was = fresh.get(b.id); if (was && was !== folk && was.done[b.id] && !all(folk).length) { t.folk = was; return F.settle(t, s) || true; } } // a rebuilt town brings its own people
    todo = todo.filter((b) => b.owner || b.interior); if (!todo.length) return false;
    const x = { folk, s, all: list, crew: {} }, partners = new Map(), heads = new Map(); for (const p of all(folk)) hire(x, p.work); const rngOf = (b, k) => U.rng(U.hashStr(b.id + k)); const lived = todo.filter((b) => b.style !== 'ruined' && b.type !== 'ancient_ruins');
    todo.forEach((b) => { folk.done[b.id] = 1; });

    // two people of the same name in one new town would be confusing: homes give way
    const rename = (b, name) => { const was = b.owner; b.owner = name; owners.push(name); if (b.npcs === was + ' and family') b.npcs = name + ' and family'; };
    if (isNew) { const used = new Set(); for (const home of [false, true]) for (const b of lived) { if (!b.owner || HOMES.includes(b.type) !== home) continue; if (home && used.has(b.owner)) { const o = C.ofName(b.owner), r = rngOf(b, 'd'); for (let i = 0; i < 9 && used.has(b.owner); i++) rename(b, C.name(r, o.people, o.form < 0 ? 0 : o.form)); } used.add(b.owner); } }

    owners = list.map((b) => b.owner).filter(Boolean);

    // the people who run places
    const seek = [];
    for (const b of lived) {
      const k = KEEPER[b.type]; if (!k) continue; const r = rngOf(b, 'k'); let p;
      if (b.interior) { const own = tokens(b).find((q) => q.o.role === k[1] && !q.o.leaderId && !q.o.person); if (!own) continue; p = adopt(folk, own.o, b); p.work = b.id; }
      else { if (!b.owner || (b.type === 'farm' && !R.allowed('home', k[0], k[1], b))) continue; const o = C.keeper({ type: k[0], role: k[1], name: b.owner, description: '-' }, r); p = add(folk, { name: b.owner, type: o.type, role: o.role, species: o.species, subrace: o.subrace, home: b.id, work: b.id, at: MA.NO_INTERIOR.includes(b.type) ? '' : b.id, age: 'adult' }); }
      p.runs = b.id; hire(x, b.id); if (!k[2]) seek.push([b, p]); if (NOBLE.includes(b.type)) heads.set(b, p);
    }
    // ...go home to a family nearby. In a new town the home takes their family name
    const free = lived.filter((b) => HOMES.includes(b.type) && b.type !== 'windmill' && !b.interior && b.owner);
    for (const [b, p] of seek) {
      const people = b.interior ? C.ofName(p.name).people : peopleOf(p), form = formOf(p); const fit = free.filter((q) => isNew || (C.ofName(q.owner).people === people && C.ofName(q.owner).form !== form)); if (!fit.length || (isNew && free.length < 2)) { if (!p.at) delete folk.who[p.id]; continue; }
      const home = fit.sort((a, c) => far(a, b) - far(c, b))[0]; free.splice(free.indexOf(home), 1); p.home = home.id; if (!p.at) p.at = home.id; partners.set(home, p);
      if (isNew) rename(home, newName(folk, rngOf(home, 'n'), people, form < 0 ? 0 : 1 - form, surname(p.name)));
    }
    // the homes
    for (const b of lived) {
      const r = rngOf(b, 'h'); if (heads.has(b)) { if (!b.interior) household(x, b, heads.get(b), null, r); continue; } if (!HOMES.includes(b.type)) continue; const mill = b.type === 'windmill';
      if (b.interior) { for (const q of tokens(b)) if (!q.o.leaderId && !q.o.person && !N.isMonster(q.o.type)) adopt(folk, q.o, b); continue; } // people the user has already met stay as they are: see folk-match.js
      const partner = partners.get(b), name = b.owner, people = partner && isNew ? peopleOf(partner) : C.ofName(name).people; const job = mill ? { type: 'farmer', role: 'Miller', work: b.id } : trade4(x, b, people, C.ofName(name).form, r, []); if (!job) continue; hire(x, job.work);
      household(x, b, person(folk, r, Object.assign({ name, people, like: partner, home: b.id }, job)), partner, r);
    }
    // an apprentice for the smith, a servant for the big houses
    for (const b of lived) {
      if (!HELPER[b.type]) continue; const [icon, role, many] = HELPER[b.type]; if (!DRESSED.includes(role) && !R.allowed(null, icon, role, b)) continue; if (b.interior) { const o = tokens(b).find((q) => q.o.role === role && !q.o.person); if (o) adopt(folk, o.o, b).work = b.id; continue; }
      const r = rngOf(b, 'a'), closed = (p) => { const q = list.find((c) => c.id === p.at); return q && !q.interior; }; for (let i = 0; i < many; i++) { let p = role === 'Servant' ? null : all(folk).filter((q) => q.grown && q.at === q.home && closed(q) && LR.tie(peopleOf(q), C.ofName(b.owner).people, s) !== 'feud').sort((a, c) => (a.work === b.id ? 0 : 1) - (c.work === b.id ? 0 : 1))[0];
      if (p) { p.role = role; p.type = icon; delete p.grown; p.work = p.at = b.id; } else { const people = LR.pickPeople(r, s, [C.ofName(b.owner).people]), f = r.int(0, 1); p = person(folk, r, { name: newName(folk, r, people, f), type: icon, role, people, home: b.id, work: b.id }); } }
    }
    // a few are out: a drink at the tavern, an errand, a prayer
    for (const b of lived) {
      const place = R.placeOf(b.type), pub = place === 'tavern'; if (b.interior || !place || place === 'home' || ['blacksmith', 'stables', 'bakery', 'shrine'].includes(b.type)) continue; const r = rngOf(b, 'v'); let n = pub ? r.int(1, 2) : r() < 0.6 ? 1 : 0; const here = all(folk).filter((p) => p.at === b.id);
      const left = {}; for (const p of all(folk)) if (p.at === p.home) left[p.home] = (left[p.home] || 0) + 1;
      const pool = all(folk).filter((p) => p.age !== 'child' && !p.runs && p.at === p.home && p.home !== b.id).map((p) => [r(), p]).sort((a, c) => a[0] - c[0]).map((q) => q[1]);
      for (const p of pool) { if (!n) break; const home = list.find((q) => q.id === p.home); if (!home || home.interior || !HOMES.includes(home.type) || left[p.home] < 3 || !R.allowed(place, p.type, p.role, b) || here.some((q) => q.role === p.role || LR.tie(peopleOf(q), peopleOf(p), s) === 'feud')) continue; p.at = b.id; left[p.home]--; here.push(p); n--; }
    }
    for (const p of all(folk)) delete p.grown; owners = [];
    return true;
  };
  // Someone who lives alone in a home that is already open gets a trade and a family. false when the rules leave nobody
  F.giveFamily = (t, s, { o, fl, b }) => {
    const folk = t.folk, x = { folk, s, all: buildings(t), crew: {} }, r = U.rng(U.hashStr(b.id + 'h')), was = folk.who[o.person], who = C.ofName(o.name); for (const p of all(folk)) hire(x, p.work);
    const job = b.type === 'windmill' ? { type: 'farmer', role: 'Miller', work: b.id } : trade4(x, b, who.people, who.form, r, []); if (!job) return false; if (was) delete folk.who[was.id];
    const head = person(folk, r, Object.assign({ name: o.name, people: who.people, like: o, home: b.id }, job)), before = folk.n; household(x, b, head, null, r); for (const p of all(folk)) delete p.grown;
    F.dress(o, head); o.role = head.role; R.stamp(o); for (const p of all(folk)) if (+p.id.slice(1) > before && p.at === b.id) putIn(b.interior, fl, p); return true;
  };
  // a character who is already in a room joins the register as they are
  const adopt = (folk, o, b) => { const p = add(folk, { home: b.id, work: '', at: b.id, age: o.type === 'baby-face' ? 'child' : 'adult' }); o.person = p.id; copyBack(p, o); return p; };
  const copyBack = (p, o) => { p.name = o.name; p.type = o.type; p.role = o.role; p.species = o.species; p.subrace = o.subrace; };

  // ---------------------------------------------------------------- people in rooms
  const ELDER = ['Stooped and ancient, but sharp as ever', 'Silver-haired and unhurried', 'Bent with age, and still up before everyone'];
  F.token = (p, x, y) => {
    const r = U.rng(U.hashStr(p.name + p.id)), o = { id: U.uid('ob'), kind: 'npc', type: p.type, x, y, w: 3.4, h: 3.4, rot: 0, name: p.name, role: p.role, description: '', notes: '', hidden: false, color: N.color(p.type), species: p.species, subrace: p.subrace, person: p.id };
    C.persona(o, peopleOf(p), r); if (p.age === 'elder') o.description = r.pick(ELDER) + '. ' + r.pick(N.traits.QUIRK); return R.stamp(o);
  };
  const clearSpot = (it, fl) => { let best = [it.W / 2, it.H / 2], top = -1; for (let y = 3; y <= it.H - 3.5; y++) for (let x = 3; x <= it.W - 3; x++) { let d = 9; for (const o of fl.objects) if (o.type !== 'rug') d = Math.min(d, Math.hypot(Math.max(0, Math.abs(o.x - x) - o.w / 2), Math.max(0, Math.abs(o.y - y) - o.h / 2))); const v = Math.min(d, 2.4) * 10 - Math.hypot(x - it.W / 2, y - it.H * 0.6) * 0.3; if (v > top) { top = v; best = [x, y]; } } return best; };
  const putIn = (it, fl, p) => { const [x, y] = clearSpot(it, fl), o = F.token(p, x, y); fl.objects.push(o); return o; };
  // someone who is out goes back to where they live
  F.goHome = (t, p) => { const home = t.objects.find((b) => b.id === p.home); if (!home || p.at === p.home) return false; p.at = p.home; if (home.interior && !whereIs(t, p)) putIn(home.interior, home.interior.floors[0], p); return true; };
  F.putIn = putIn; F.whereIs = whereIs; F.kinOf = kinOf; F.newName = newName; F.peopleOf = peopleOf; F.tokens = tokens; F.HOMES = HOMES;
  // For Interior.create: the people of a building. { here: who can be met there, sleep: how many live there }
  F.forRoom = (b, owner, s) => {
    const at = townOf(b); let folk; if (at) { F.settle(at.t, at.s); folk = at.t.folk; if (!folk.done[b.id]) { const real = at.t.objects.find((q) => q.id === b.id), was = real.owner; real.owner = owner; F.settle(at.t, at.s); real.owner = was; folk = at.t.folk; } }
    else { folk = fresh.get(b.id); if (!folk) { const t = { objects: [Object.assign({}, b, { owner })] }; F.settle(t, s); folk = t.folk; } }
    const place = R.placeOf(b.type), ls = all(folk).filter((p) => p.at === b.id); const ok = (p) => p.runs || p.work === b.id || p.home === b.id || (R.allowed(place, p.type, p.role, b) && !R.peopleOut(peopleOf(p), b));
    return { here: ls.filter(ok), crew: ls.filter((p) => !p.runs && p.work === b.id && HELPER[b.type] && p.role === HELPER[b.type][1] && !DRESSED.includes(p.role)), staff: (role) => ls.find((p) => p.role === role && p.work === b.id), out: ls.filter((p) => ok(p) && p.home !== b.id && !p.runs && !(HELPER[b.type] && p.role === HELPER[b.type][1])), family: ls.filter((p) => p.home === b.id && !(p.work === b.id && (p.role === 'Servant' || (p.runs && b.type !== 'windmill')))), sleep: all(folk).filter((p) => p.home === b.id).length };
  };
  F.dress = (o, p) => { Object.assign(o, { name: p.name, type: p.type, species: p.species, subrace: p.subrace, color: N.color(p.type), person: p.id }); return o; };

  // After every change: what the user did to a character is copied to their record, and doubles lose the link.
  F.sync = () => {
    const a = app(); if (!a || !a.ed) return;
    if (a.mode === 'town') { const t = a.townEd.town; if (t && t.folk) for (const p of all(t.folk)) { if (!p.runs) continue; const b = t.objects.find((q) => q.id === p.runs); if (b && !b.interior && b.owner && b.owner !== p.name) { p.name = b.owner; C.setPeople(p, C.ofName(b.owner).people, U.rng(U.hashStr(b.id))); } } return; }
    if (a.mode !== 'interior') return; const { town: t, b } = a.intEd; if (!t || !t.folk || !b) return; const met = new Set();
    for (const { o } of tokens(b)) {
      if (!o.person) continue; const p = t.folk.who[o.person]; if (!p || o.leaderId || met.has(p.id)) { delete o.person; continue; }
      if (p.at !== b.id) { if (p.name !== o.name || whereIs(t, p)) { delete o.person; continue; } p.at = b.id; } met.add(p.id); copyBack(p, o); // moved here from another building
    }
  };

  // ---------------------------------------------------------------- family ties made by hand
  const above = (folk, p, id, n = 0) => n < 12 && (p.parents || []).some((q) => q === id || (folk.who[q] && above(folk, folk.who[q], id, n + 1)));
  const cut = (folk, a, b) => { for (const [p, q] of [[a, b], [b, a]]) { if (p.spouse === q.id) delete p.spouse; if (p.parents) p.parents = p.parents.filter((id) => id !== q.id); } };
  // returns what stands in the way, or ''
  F.link = (folk, p, q, kind) => {
    if (kind === 'parent') return F.link(folk, q, p, 'child');
    if (above(folk, p, q.id) || (kind === 'spouse' && above(folk, q, p.id))) return `${q.name} is already an older relative of ${p.name}.`;
    if (kind === 'spouse') { for (const z of [p, q]) { const was = folk.who[z.spouse]; if (was) delete was.spouse; } p.spouse = q.id; q.spouse = p.id; return ''; }
    if ((q.parents || []).length > 1) return q.name + ' already has two parents.'; q.parents = (q.parents || []).concat(p.id); const m = folk.who[p.spouse]; if (m && q.parents.length < 2 && !q.parents.includes(m.id) && !above(folk, m, q.id)) q.parents.push(m.id); return '';
  };

  // ---------------------------------------------------------------- going to people and places
  const goTo = async (id) => { const a = app(); if (a.mode === 'interior') await a.exitToTown(); const t = a.townEd.town, b = t.objects.find((q) => q.id === id); if (!b) return; a.townEd.select({ type: 'obj', id: b.id }); a.animateCam(a.townEd.view, { x: b.x, y: b.y, z: a.townEd.view.cam.z }, 400); };
  const meet = async (p) => {
    const a = app(), t = a.townEd.town; if (!(a.mode === 'interior' && a.intEd.b.id === p.at)) { if (a.mode === 'interior') await a.exitToTown(); const b = t.objects.find((q) => q.id === p.at); if (!b) return; await a.enterBuilding(b); }
    const x = whereIs(t, p); if (!x || !x.o) return; a.intEd.setFloor(x.b.interior.floors.indexOf(x.fl)); a.intEd.select({ type: 'obj', id: x.o.id });
  };
  // for the Ctrl+K search: people in rooms nobody has opened yet, who are not found as an owner
  F.searchItems = (t, where, openTown) => (t.folk ? F.present(t).filter((x) => !x.o && !(x.p.runs && x.b.owner === x.p.name) && x.b.owner !== x.p.name && seen(x)).map((x) => ({ kind: 'Character', label: x.p.name, sub: `${x.p.role} · ${F.placeName(x.b)} · ${where}`, icon: x.p.type, go: async () => { await openTown(x.b); await meet(x.p); } })) : []);

  // ---------------------------------------------------------------- in the sidebar
  const row = (icon, title, note, go) => h('button', { type: 'button', class: 'ld-row', onclick: go, html: (icon.startsWith('<') ? icon : MA.icon.svg(icon)) + `<span><b>${U.esc(title)}</b><small>${U.esc(note)}</small></span>` });
  const portrait = (p) => (MA.Faces ? MA.Faces.pic(p) : N.byIcon[p.type] ? p.type : 'meeple');
  const spot = (p, x, from) => { const L = MA.Life, t = L && L.on() && MA.app.townEd && MA.app.townEd.town, s = t && MA.app.townEd.stl, n = t && t.folk && t.folk.who[p.id] === p && L.town(t, s).byKey.get(s.id + '/' + p.id), q = n && L.where(t, s, n, L.now()), b = q && (q.in || q.out); if (q) return q.walk ? 'on the way' : b ? (b.id === from ? 'here' : b.id === p.home ? 'at home' : b.id === p.work ? 'at work, ' + F.placeName(b) : 'at ' + F.placeName(b)) : ''; return spotOf(p, x, from); }; // where they are at this hour
  const spotOf = (p, x, from) => (x.b.id === from ? 'here' : p.at === p.home ? 'at home' : p.at === p.work ? 'at work, ' + F.placeName(x.b) : 'at ' + F.placeName(x.b));
  const whoRow = (p, x, label, from) => row(portrait(p), p.name, [label, trade(p), spot(p, x, from)].filter(Boolean).join(' · '), () => meet(p));
  function trade(p) { return p.age === 'elder' ? 'Retired' : p.age === 'child' ? 'Child' : p.role; }
  const workLine = (p, b) => (b ? F.placeName(b) : p.age === 'elder' ? 'Retired' : p.age === 'child' ? 'Too young for a trade' : 'Works from home and around town');
  const edit = (f) => { app().ed.checkpoint(); const r = f(); app().changed(); UI.refreshPanel(); return r; };
  const choose = (label, opts, value, onPick) => { const s = h('select', {}, opts.map(([k, n]) => h('option', { value: k, selected: k === value }, n))); s.addEventListener('change', () => onPick(s.value)); return h('label', { class: 'fld' }, h('span', {}, label), s); };
  const placesIn = (t, ok) => buildings(t).filter((b) => ok(b) && (app().dmMode || !b.hidden)).map((b) => [b.id, F.placeName(b)]).sort((a, b) => a[1].localeCompare(b[1]));
  const canLive = (b) => !MA.NO_INTERIOR.includes(b.type), canWork = (b) => !['cottage', 'wooden_house', 'stone_house', 'well', 'ancient_ruins', 'wall_section', 'ford'].includes(b.type);

  const personSection = (ed, o) => {
    const t = ed.town, folk = t.folk, p = folk && folk.who[o.person], box = h('div', { class: 'ld-sec fk-sec' }, h('div', { class: 'form-h' }, 'Home, work & family')), at = (id) => t.objects.find((b) => b.id === id);
    if (!p) {
      box.appendChild(h('p', { class: 'hint' }, 'Passing through: no home in this town.')); const homes = placesIn(t, canLive);
      if (homes.length) box.appendChild(h('div', { class: 'form' }, choose('Give them a home', [['', 'Choose…']].concat(homes), '', (v) => { if (v) edit(() => { const q = adopt(t.folk || (t.folk = newFolk()), o, ed.b); q.home = v; q.life = { mine: 1, side: '' }; }); }))); return box;
    }
    const home = at(p.home), work = at(p.work);
    box.appendChild(home ? row('house', F.placeName(home), 'Home' + (home.id === ed.b.id ? ' · here' : ''), () => goTo(home.id)) : h('p', { class: 'hint' }, 'No home.')); box.appendChild(work ? row((MA.BUILDINGS[work.type] || {}).icon || 'house', F.placeName(work), (p.runs === work.id ? 'Runs this place' : 'Work') + (work.id === ed.b.id ? ' · here' : ''), () => goTo(work.id)) : h('p', { class: 'hint' }, workLine(p) + '.'));
    const kin = kinOf(folk, p).map(([q, k]) => ({ q, k, x: whereIs(t, q) })).filter((z) => seen(z.x)); if (!kin.length) box.appendChild(h('p', { class: 'hint' }, 'No family in town.'));
    for (const { q, k, x } of kin) box.appendChild(h('div', { class: 'ld-kin' }, whoRow(q, x, kinName(q, k), ed.b.id), ['spouse', 'parent', 'child'].includes(k) ? h('button', { type: 'button', class: 'ld-cut', title: `${q.name} is not family`, 'aria-label': `Remove ${q.name} from the family`, onclick: () => edit(() => cut(folk, p, q)) }, '✕') : null));
    const near = new Set(kin.map((z) => z.q)), others = F.present(t).filter((x) => x.p !== p && !near.has(x.p) && seen(x)).map((x) => [x.p.id, x.p.name]).sort((a, b) => a[1].localeCompare(b[1]));
    const kind = h('select', { 'aria-label': 'Relation' }, [['spouse', 'Spouse'], ['child', 'Child'], ['parent', 'Parent']].map(([k, n]) => h('option', { value: k, selected: k === (p.spouse ? 'child' : 'spouse') }, n))), who = h('select', { 'aria-label': 'Who' }, h('option', { value: '' }, 'Someone new'), others.map(([k, n]) => h('option', { value: k }, n)));
    const addKin = () => { let no = ''; edit(() => { let q = folk.who[who.value]; if (!q) { if (kind.value === 'parent' && (p.parents || []).length > 1) { no = p.name + ' already has two parents.'; return; } q = relative(ed, p, kind.value); } no = F.link(folk, p, q, kind.value); }); if (no) MA.dom.toast(no); };
    box.appendChild(h('div', { class: 'ld-add' }, kind, who, h('button', { type: 'button', class: 'btn primary', onclick: addKin }, 'Add')));
    box.appendChild(h('div', { class: 'form' }, choose('Lives at', [['', 'No home']].concat(placesIn(t, canLive)), p.home, (v) => edit(() => { p.home = v; })), choose('Works at', [['', 'Nowhere in particular']].concat(placesIn(t, canWork)), p.work, (v) => edit(() => { p.work = v; if (p.runs !== v) delete p.runs; })))); return box;
  };
  // someone new in the family, standing in the room that is open
  const relative = (ed, p, kind) => {
    const folk = ed.town.folk, r = U.rng((Math.random() * 1e9) | 0), people = peopleOf(p), f = formOf(p), form = kind === 'spouse' && f >= 0 ? 1 - f : r.int(0, 1), x = { folk, s: ed.stl, all: buildings(ed.town), crew: {} };
    const job = kind === 'child' ? { type: 'baby-face', role: r.pick(YOUNG), age: 'child' } : kind === 'parent' ? { type: 'meeple', role: 'Townsperson', age: 'elder' } : trade4(x, ed.b, people, form, r, []) || { type: 'meeple', role: 'Townsperson' };
    const q = person(folk, r, Object.assign({ name: newName(folk, r, people, form, surname(p.name)), people, like: p, home: p.home, at: ed.b.id }, job)); putIn(ed.it, ed.floor, q); return q;
  };
  const buildingSection = (t, b, from) => {
    const ls = F.present(t).filter(seen), lives = ls.filter((x) => x.p.home === b.id), works = ls.filter((x) => x.p.work === b.id && x.p.home !== b.id), box = h('div', { class: 'ld-sec fk-sec' }); if (!lives.length && !works.length) return null;
    const head = (p) => (p.runs === b.id ? 'Runs this place' : ''), order = { adult: 0, elder: 1, child: 2 };
    for (const [title, set] of [['Who lives here', lives], ['Who works here', works]]) { if (!set.length) continue; box.appendChild(h('div', { class: 'form-h' }, title)); for (const x of set.sort((a, c) => !!c.p.runs - !!a.p.runs || order[a.p.age] - order[c.p.age])) box.appendChild(whoRow(x.p, x, head(x.p), from)); }
    return box;
  };
  const props0 = UI.propsPanel;
  UI.propsPanel = function (ed) {
    const el = props0.apply(this, arguments); if (!ed || el.classList.contains('ld-panel') || !ed.town) return el; const o = ed.sel && ed.getSel && ed.getSel(); let box = null, before = null;
    if (ed.kind === 'interior' && o && o.kind === 'npc' && !o.leaderId && !N.isMonster(o.type)) { box = personSection(ed, o); before = el.querySelector(':scope > .sp-npc') || el.querySelector(':scope > .form') && el.querySelector(':scope > .form').nextSibling; }
    else if (ed.kind === 'interior' && !o && ed.b) { box = buildingSection(ed.town, ed.b, ed.b.id); before = el.querySelector(':scope > .ld-sec') || el.lastElementChild; } else if (ed.kind === 'town' && o && ed.sel.type === 'obj' && o.kind === 'building') { box = buildingSection(ed.town, o, o.id); before = el.querySelector(':scope > .form'); }
    if (box) el.insertBefore(box, before || null); return el;
  };

  // What someone says about themselves in 3D: [[label, text], ...]
  F.tell = (o, b) => {
    const at = townOf(b), folk = at ? at.t.folk : fresh.get(b.id), p = folk && folk.who[o.person]; if (!p || p.name !== o.name) return []; const named = new Map(); if (at) for (const q of buildings(at.t)) named.set(q.id, q); const site = (id) => (id === b.id ? 'here' : named.has(id) ? F.placeName(named.get(id)) : ''); const out = [];
    const home = site(p.home), work = site(p.work); if (home) out.push(['Lives', home]); if (work) out.push(['Works', work]); else if (p.age === 'elder') out.push(['Works', 'no longer, and glad of it']); const kin = kinOf(folk, p).filter(([q]) => !at || app().dmMode || seen(whereIs(at.t, q))); if (kin.length) out.push(['Family', kin.map(([q, k]) => `${q.name} (${kinName(q, k).toLowerCase()})`).join(', ')]); return out;
  };

  // ---------------------------------------------------------------- hooks
  // a new name keeps the family name, the people and the trade
  const reroll0 = N.reroll;
  N.reroll = function (ed, o) {
    const p = o.person && ed.town && ed.town.folk && ed.town.folk.who[o.person]; if (!p) return reroll0.apply(this, arguments); const r = U.rng((Math.random() * 1e9) | 0), f = formOf(p), people = peopleOf(p); ed.checkpoint(); o.name = newName(ed.town.folk, r, people, f < 0 ? r.int(0, 1) : f, surname(p.name)); C.persona(o, people, r); app().changed(); UI.refreshPanel();
  };
  const gen0 = MA.TownGen.generate;
  MA.TownGen.generate = function (stl) { const t = gen0.apply(this, arguments); try { F.settle(t, stl, true); remember(t); } catch (e) { console.error(e); } return t; };
  const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...args) { return f.call(this, base, ...args); }; };
  // undo covers the register too
  for (const P of [MA.TownEditor.prototype, MA.InteriorEditor.prototype]) {
    wrap(P, 'snap', function (base) { const s = base.call(this); return s.slice(0, -1) + ',"folk":' + JSON.stringify((this.town || {}).folk || null) + ',"folkMatch":' + JSON.stringify((this.town || {}).folkMatch || null) + '}'; });
    wrap(P, 'restore', function (base, s) { const v = JSON.parse(s); if (v.folk) this.town.folk = v.folk; else delete this.town.folk; if (v.folkMatch) this.town.folkMatch = v.folkMatch; else delete this.town.folkMatch; delete v.folk; delete v.folkMatch; return base.call(this, JSON.stringify(v)); });
  }
  const boot = () => {
    const a = MA.app;
    wrap(a, 'enterTown', function (base, s) { const t = s && s.townId && this.world.towns[s.townId]; try { if (t && !this.transitioning && F.settle(t, s)) this.changed(); } catch (e) { console.error(e); } return base.call(this, s); });
    wrap(a, 'changed', function (base, ...args) { F.sync(); return base.apply(this, args); });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(window.MA);
