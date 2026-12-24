/* D&D Map Builder - who lives in one settlement: its own species and characters, whether anybody lives there at all,
   whether travellers can be found there, and whether people can pass through.

   settlement.folkRules    { levels: { people: 'none'|'few'|'rare'|'some'|'most' }, jobs: ['portrait|Role', ...] }   on top of the
                           Lore dialog and the NPC manager: how common a species is here, and the characters kept out
   building.folkBlock, npcBlock, npcAllow   one building's own list, picked from what the settlement allows (npc-rules.js)
   building.unlet          its people had to go and nobody else was allowed in, so it stands empty until somebody is
   settlement.habitable    true | false. Not set: everywhere but ruins, abandoned villages and ghost towns
   settlement.noTravellers nobody but the residents turns up here
   settlement.noThrough    journeys go round it (links.js, journeys.js)
   town.emptied            this plan has had its people taken out, or was made without any
   town.away               { folk, owners, rooms }  the people who moved away, so that they can come back
   A settlement of an older version that ought to be empty but is not stays as it is until the user has said yes.
   Loads after folk.js and before folk-match.js, so that this question comes first. */
'use strict';
(function (MA) {
  const U = MA.util, { h } = MA.dom, UI = MA.ui, N = MA.NPCS, LR = MA.LoreRules, C = MA.Characters, R = MA.NPCRules, F = MA.Folk;
  const SF = MA.SettlementFolk = {};
  const app = () => MA.app, world = () => MA.app && MA.app.world;
  const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...args) { return f.call(this, base, ...args); }; };
  const EMPTY = ['ruins', 'abandoned', 'ghost_town', 'destroyed'];
  const copy = (o) => JSON.parse(JSON.stringify(o)), count = (n, one, many) => (n === 1 ? '1 ' + one : n + ' ' + many);
  const townOf = (s) => { const w = world(); return (s && s.townId && w && w.towns[s.townId]) || null; };
  const buildings = (t) => t.objects.filter((o) => o.kind === 'building');
  const isCave = (s) => !!(MA.isCaveSettlement && MA.isCaveSettlement(s));
  const within = (s, f) => { const was = C.here; C.here = s; try { return f(); } finally { C.here = was; } }; // everyone made meanwhile belongs to this settlement

  // ---------------------------------------------------------------- the settings
  const wants = (s) => (s.habitable != null ? s.habitable : !EMPTY.includes(s.type)); // what it should be
  // an older plan of a place that should be empty, with people still in it: they stay until the user has been asked
  const pending = (s, t) => s.habitable == null && !wants(s) && !!t && !t.emptied && t.objects.some((b) => b.kind === 'building' && b.owner);
  SF.habitable = (s) => !s || wants(s) || pending(s, townOf(s));
  SF.travellers = (s) => !s || !s.noTravellers;
  SF.visited = (s) => isCave(s) || (SF.habitable(s) && SF.travellers(s)); // does anybody travel to it or set out from it?
  const generating = new Set();
  const alive = (s) => (generating.has(s) ? wants(s) : SF.habitable(s));

  // ---------------------------------------------------------------- a place without people
  const SHOP = ['The door hangs open. Dust lies thick on everything, and nobody has been behind the counter for years.', 'Shuttered and silent, with a faded sign that creaks in the wind.', 'Empty shelves, a cold hearth and a bird\'s nest in the rafters.', 'Whoever worked here left in a hurry and never came back.'];
  const PUBLIC = ['Silent and deserted. Weeds push up between the stones.', 'Nobody has set foot here for years, and the wind has it to itself.', 'Left to the crows. Only the echo answers.', 'Overgrown and quiet, and slowly falling apart.'];
  const HOME = ['An empty house. The table is still laid for supper.', 'Nobody lives here now. Ivy has found its way in through the window.', 'The door is unlocked, the hearth is cold and the beds are bare.', 'Left long ago. A child\'s wooden horse lies on the step.'];
  const HOLLOW = SHOP.concat(PUBLIC, HOME), SHOPS = ['tavern', 'inn', 'blacksmith', 'general_store', 'bakery', 'trading_post'], PLAIN = ['well', 'bridge', 'ford', 'wall_section', 'ancient_ruins', 'dock', 'long_pier', 'jetty'];
  // takes the people out of what is written about a building. Text the user wrote stays
  const hollow = (b) => {
    const L = MA.Lore.texts(b.type), who = b.owner; b.owner = '';
    if (L.npcs.some((q) => q.replace('{owner}', who) === b.npcs)) b.npcs = ''; if (PLAIN.includes(b.type)) return b;
    if (L.services && b.services === L.services) b.services = ''; if (L.quests.includes(b.quests)) b.quests = '';
    if (L.descriptions.includes(b.description)) b.description = U.rng(U.hashStr(b.id + 'e')).pick(SHOPS.includes(b.type) ? SHOP : b.type !== 'windmill' && F.HOMES.includes(b.type) ? HOME : PUBLIC); return b;
  };
  wrap(MA.Lore, 'fill', function (base, b, ...a) { const out = base.call(this, b, ...a), s = C.here || (app() && app().ed && app().ed.kind === 'town' && app().ed.stl); if (s && !alive(s)) hollow(b); return out; });

  const homeless = new Map(); // building id -> settlement, for plans that are not part of the world (3D makes them as it goes)
  const stlOf = (b) => C.here || LR.settlementOf(b) || homeless.get(b.id) || null;
  wrap(MA.TownGen, 'generate', function (base, s, ...a) {
    generating.add(s); let t; try { t = base.call(this, s, ...a); } finally { generating.delete(s); }
    if (homeless.size > 30000) homeless.clear(); if (!wants(s) || s.folkRules || s.noTravellers) for (const b of buildings(t)) homeless.set(b.id, s); if (!wants(s)) t.emptied = 1; return t;
  });
  const settle0 = F.settle;
  F.settle = function (t, s, isNew) { const at = s || C.here; if (at && !alive(at)) { if (!t.folk) t.folk = { n: 0, who: {}, done: {} }; return false; } return within(at || C.here, () => settle0(t, s, isNew)); };

  // someone on the road who has stopped for the night
  const ROAD = ['Pilgrim', 'Travelling tinker', 'Wandering scholar', 'Hunter', 'Ranger', 'Trapper', 'Guide', 'Mountain guide', 'Fighter', 'Scout', 'Veteran', 'Travelling cleric', 'Merchant', 'Fortune teller', 'Bard', 'Barbarian', 'Kenku messenger', 'Hermit'];
  const STOPPED = ['Only passing through, and sheltering here for the night.', 'Took a wrong turn at the crossroads and is waiting for daylight.', 'Came to see whether the stories about this place are true.', 'Resting tired feet before going on at first light.'];
  const passer = (it, b, s) => {
    const r = U.rng(U.hashStr(b.id + 't')); if (PLAIN.includes(b.type) || r() > 0.12) return; let who = null; for (let i = 0; i < 60 && !who; i++) { const q = R.pick(r, 'tavern', b, { stl: s }); if (!q) return; if (ROAD.includes(q.role)) who = q; } if (!who) return;
    const o = N.make(who.icon, 0, 0, r, who.role, who.people), fl = it.floors[0]; o.description += ' ' + r.pick(STOPPED); o.x = it.W / 2; o.y = it.H * 0.6; fl.objects.push(R.stamp(o));
  };
  wrap(MA.Interior, 'create', function (base, b, opts = {}) {
    if (opts.legacy) return base.call(this, b, opts); if (b.vacant && !b.owner) { const it = base.call(this, b, opts); for (const f of it.floors) f.objects = f.objects.filter((o) => o.kind !== 'npc' || o.person); return it; } const s = stlOf(b); if (!s) return base.call(this, b, opts);
    return within(s, () => { const it = base.call(this, b, opts); if (SF.habitable(s)) return it; for (const f of it.floors) f.objects = f.objects.filter((o) => o.kind !== 'npc'); if (SF.travellers(s)) passer(it, b, s); return it; });
  });

  // ---------------------------------------------------------------- moving away, and coming back
  const isVisitor = (o, b, s) => !o.person && !o.leaderId && !R.STAFF.includes(o.role) && o.role !== 'Resident' && !N.isMonster(o.type) && (!SF.habitable(s) || !['home', null].includes(R.placeOf(b.type)));
  // residents who would leave: not leaders, nor anybody the user added or changed
  const leavers = (t, s) => {
    const out = F.present(t).filter((x) => !(F.isMine && F.isMine(x.p)) && !(x.o && (x.o.leaderId || !R.isUntouched(x.o, x.b)))), seen = new Set(out.map((x) => x.o));
    for (const b of buildings(t)) for (const x of F.tokens(b)) if (!seen.has(x.o) && !x.o.person && !x.o.leaderId && !N.isMonster(x.o.type) && !isVisitor(x.o, b, s) && R.isUntouched(x.o, b)) out.push(x); return out;
  };
  const moveOut = (t, s) => {
    if (SF.habitable(s)) F.settle(t, s); const ls = leavers(t, s), away = { folk: copy(t.folk || { n: 0, who: {}, done: {} }), owners: {}, rooms: [] }, who = Object.assign({}, away.folk.who);
    for (const { p, b, o, fl } of ls) { if (p) delete who[p.id]; if (o) { away.rooms.push([b.id, b.interior.floors.indexOf(fl), o]); fl.objects.splice(fl.objects.indexOf(o), 1); } }
    const here = new Set(Object.values(who).filter((p) => F.whereIs(t, p)).map((p) => p.name).concat((world().leaders || []).map((l) => l.name))); for (const id in who) if (!F.whereIs(t, who[id])) delete who[id];
    for (const b of buildings(t)) if (b.owner && !here.has(b.owner)) { away.owners[b.id] = [b.owner, b.npcs, b.description, b.services, b.quests]; hollow(b); }
    t.folk = { n: away.folk.n, who, done: {} }; t.away = away; t.emptied = 1; return ls.length;
  };
  const moveIn = (t, s) => within(s, () => {
    const away = t.away, before = F.present(t).length; delete t.away; delete t.emptied; const bs = buildings(t), at = new Map(bs.map((b) => [b.id, b]));
    if (away) {
      const now = t.folk || { n: 0, who: {} }; t.folk = away.folk; t.folk.n = Math.max(t.folk.n, now.n); for (const id in now.who) t.folk.who[id] = now.who[id];
      for (const id in away.owners) { const b = at.get(id), was = away.owners[id]; if (!b || b.owner) continue; b.owner = was[0]; if (!b.npcs) b.npcs = was[1]; if (HOLLOW.includes(b.description)) b.description = was[2]; if (!b.services) b.services = was[3]; if (!b.quests) b.quests = was[4]; }
      for (const [id, i, o] of away.rooms) { const b = at.get(id), fl = b && b.interior && b.interior.floors[i]; if (fl && !fl.objects.some((q) => q.id === o.id)) fl.objects.push(o); }
    }
    // buildings that never had anyone get an owner, and rooms that were opened meanwhile get their people
    for (const b of bs) if (!b.owner) { if (HOLLOW.includes(b.description)) b.description = ''; if (/^\S+'s (Blacksmith|Bakery|General Store|Stables)$| (Manor|Estate)$/.test(b.name)) b.name = ''; MA.Lore.fill(b, U.rng(U.hashStr(b.id + 'o'))); }
    const shut = bs.filter((b) => b.interior && !((t.folk || {}).done || {})[b.id] && !F.tokens(b).length).map((b) => [b, b.interior]); for (const [b] of shut) b.interior = null; try { F.settle(t, s); } finally { for (const [b, it] of shut) b.interior = it; }
    for (const p of Object.values(t.folk ? t.folk.who : {})) { const b = at.get(p.at); if (b && b.interior && !F.whereIs(t, p)) { const i = b.interior.floors.findIndex((f) => !/cellar|basement|crypt|vault/i.test(f.name || '')); F.putIn(b.interior, b.interior.floors[Math.max(0, i)], p); } }
    return Math.max(0, F.present(t).length - before);
  });
  SF.moveOut = moveOut; SF.moveIn = moveIn; SF.leavers = leavers; SF.pending = (s) => pending(s, townOf(s));
  // the plan follows the setting again after an undo on the map
  const catchUp = (s) => { const t = townOf(s); if (!t || isCave(s)) return; if (SF.habitable(s) && (t.away || t.emptied)) moveIn(t, s); else if (s.habitable === false && !t.emptied) moveOut(t, s); };

  // ---------------------------------------------------------------- people who no longer fit the settlement's own rules
  // b: go by that one building's list instead of the settlement's
  const barredNpc = (o, s, b) => !!o.species && o.species !== 'none' && (b ? R.peopleOut(LR.keyOf(o.species, o.subrace), b) : LR.barred(LR.keyOf(o.species, o.subrace), s));
  const barredJob = (o, s, b) => { const out = b ? b.npcBlock || [] : (s.folkRules || {}).jobs || []; if (!out.length || R.STAFF.includes(o.role)) return false; const keys = R.keysOfNpc(o); return keys.length > 0 && keys.every((k) => out.includes(k)); };
  // home: only the people who live in that building, by its own list
  SF.misfits = (t, s, home) => {
    F.settle(t, s); const out = { people: [], guests: [], mine: 0 }, seen = new Set();
    for (const x of F.present(t)) { seen.add(x.o); if (home && x.p.home !== home.id) continue; if ((x.o && x.o.leaderId) || !(barredNpc(x.p, s, home) || (!x.p.runs && barredJob(x.p, s, home)))) continue; if ((F.isMine && F.isMine(x.p)) || (x.o && !R.isUntouched(x.o, x.b))) out.mine++; else out.people.push(x); }
    for (const b of home ? [home] : buildings(t)) for (const x of F.tokens(b)) if (!seen.has(x.o) && !x.o.person && !x.o.leaderId && (barredNpc(x.o, s, home) || barredJob(x.o, s, home))) { if (R.isUntouched(x.o, b)) out.guests.push(x); else out.mine++; }
    return out;
  };
  // Someone else lives there instead: a family stays a family, and a shop stays a shop, under a new name
  SF.refit = (t, s, home) => within(s, () => {
    const bad = SF.misfits(t, s, home), at = new Map(buildings(t).map((b) => [b.id, b])), folk = t.folk, group = new Map(), renamed = new Map(), r = U.rng(U.hashStr(t.id + JSON.stringify(home ? [home.id, home.folkBlock, home.npcBlock, home.npcAllow] : s.folkRules || 0))); let n = 0;
    const take = (list, o) => { const i = list.indexOf(o); if (i >= 0) list.splice(i, 1); };
    const family = (p) => { if (!group.has(p.id)) { const g = { people: LR.pickPeople(r, s, null, at.get(p.home)), sur: {} }, todo = [p]; while (todo.length) { const q = todo.pop(); if (group.has(q.id)) continue; group.set(q.id, g); for (const [k] of F.kinOf(folk, q)) if (barredNpc(k, s, home) && (!home || k.home === home.id)) todo.push(k); } } return group.get(p.id); };
    const job = (p, b, people, form) => { for (let i = 0; i < 20; i++) { const w = R.pick(r, 'home', b, { taken: ['Innkeeper', 'Barkeep', 'Curious child', 'Errand runner', 'Pilgrim', 'Travelling tinker', 'Wandering scholar', 'Fortune teller'], people, stl: s }); if (!w) return false; const f = C.fixedForm(w.icon, w.role); if (f !== null && form >= 0 && f !== form) continue; p.type = w.icon; p.role = w.role; if (!p.runs) p.work = ''; return true; } return false; };
    for (const { p, b: room, o, fl } of bad.people) {
      const b = at.get(p.home) || room; n++; const wrong = barredNpc(p, s, home), form = C.readName(p.name).form, was = p.name; let people = F.peopleOf(p);
      if (wrong && !family(p).people) { delete folk.who[p.id]; if (o) take(fl.objects, o); renamed.set(was, ''); continue; }
      if (wrong) { const g = family(p), old = was.split(' ').pop(), f = form < 0 ? r.int(0, 1) : form; people = g.people; p.name = F.newName(folk, r, people, f, g.sur[old]); g.sur[old] = p.name.split(' ').pop(); }
      const face = LR.faceOf(p.type), off = face && face !== people.split(':')[0]; let stays = true;
      if (!p.runs && barredJob(p, s, home)) stays = p.age !== 'child' && !(p.work && p.work === p.at) && job(p, b, people, form); // a guard nobody may be leaves the barracks
      else if (off && p.runs) p.type = p.role === 'Master smith' ? 'blacksmith' : 'meeple'; else if (off) stays = job(p, b, people, form);
      if (!stays) { delete folk.who[p.id]; if (o) take(fl.objects, o); renamed.set(was, ''); continue; }
      if (wrong) { delete p.species; delete p.subrace; C.setPeople(p, people, r); renamed.set(was, p.name); } if (o) { F.dress(o, p); o.role = p.role; delete o.skin; C.persona(o, people, r); R.stamp(o); }
    }
    for (const b of buildings(t)) {
      if (!renamed.has(b.owner)) continue; const was = b.owner, heir = Object.values(folk.who).find((q) => q.home === b.id && q.age !== 'child'), now = renamed.get(was) || (heir ? heir.name : ''), [a, z] = [was.split(' ')[0], was.split(' ').pop()]; if (!now) { hollow(b); continue; }
      b.owner = now; for (const k of ['npcs', 'description', 'services', 'quests', 'name']) if (b[k]) b[k] = b[k].split(was).join(now); if (b.name) { if (b.name.startsWith(a + "'s ")) b.name = now.split(' ')[0] + b.name.slice(a.length); else if (b.name.startsWith(z + ' ')) b.name = now.split(' ').pop() + b.name.slice(z.length); }
    }
    for (const { o, fl, b } of bad.guests) { n++; const i = fl.objects.indexOf(o), place = R.placeOf(b.type); const w = place && place !== 'home' && R.pick(r, place, b, { taken: fl.objects.map((q) => q.role), stl: s }); if (w) fl.objects[i] = R.stamp(N.make(w.icon, o.x, o.y, r, w.role, w.people)); else fl.objects.splice(i, 1); }
    return n;
  });

  // ---------------------------------------------------------------- which species and characters
  const LEVELS = [['few', 'Very rare'], ['rare', 'Rare'], ['some', 'Some'], ['most', 'Most']];
  const clean = (d) => { const o = {}; if (Object.keys(d.levels).length) o.levels = d.levels; if (d.jobs.length) o.jobs = d.jobs; return Object.keys(o).length ? o : null; };
  // the two pages of an NPC manager, and the tick that sets a whole list at once
  const tabs = (PAGES) => {
    let tab = 'species'; const page = h('div', { class: 'lr-page' }), bar = h('div', { class: 'lr-tabs', role: 'tablist' }, [['species', 'Species'], ['jobs', 'Characters']].map(([k, t]) => h('button', { type: 'button', role: 'tab', 'data-tab': k, onclick: () => { tab = k; show(); } }, t)));
    const show = () => { const q0 = page.dataset.tab === tab && page.querySelector('.nr-table'), top = q0 ? q0.scrollTop : 0; page.dataset.tab = tab; page.replaceChildren(PAGES[tab]()); for (const b of bar.children) b.setAttribute('aria-selected', String(b.dataset.tab === tab)); const q = page.querySelector('.nr-table'); if (q) q.scrollTop = top; }; show(); return { bar, page, show };
  };
  const everyone = (ls, get, set, then) => {
    const n = ls.filter(get).length, box = h('input', { type: 'checkbox', checked: n > 0 && n === ls.length, 'aria-label': 'Every species allowed' }); box.indeterminate = n > 0 && n < ls.length;
    box.addEventListener('change', () => { const on = box.checked; for (const p of ls) set(p, on); then(); }); return h('div', { class: 'nr-row nr-all' }, h('b', {}, 'Every species'), h('label', { class: 'nr-cell' }, box), h('span', {}));
  };
  const allButtons = (ls, get, set, then) => UI.buttons([true, false].map((on) => ({ label: on ? 'Select all' : 'Deselect all', action: () => { for (const p of ls) set(p, on); then(); } })));
  SF.dialog = async (ed, s) => {
    const was = s.folkRules || {}, d = { levels: Object.assign({}, was.levels), jobs: (was.jobs || []).slice() }, lore = (k) => LR.loreLevel(k, s), now = (k) => d.levels[k] || lore(k), exists = (k) => LR.hasPeople(k);
    const put = (k, v) => { if (v === lore(k)) delete d.levels[k]; else d.levels[k] = v; };
    const allow = (p, on) => { if (on !== (now(p.key) !== 'none')) put(p.key, on ? (lore(p.key) === 'none' ? 'some' : lore(p.key)) : 'none'); };
    const all = LR.peoples(), usual = all.filter((p) => now(p.key) !== 'none' && exists(p.key)), other = all.filter((p) => !usual.includes(p)).sort((a, b) => a.name.localeCompare(b.name));
    const line = (p) => {
      const on = exists(p.key) && now(p.key) !== 'none', box = h('input', { type: 'checkbox', checked: on, disabled: !exists(p.key), 'aria-label': p.name + ' allowed' }), sel = h('select', { 'aria-label': 'How common ' + p.name + ' are', disabled: !on }, LEVELS.map(([k, t]) => h('option', { value: k, selected: k === now(p.key) }, t)));
      if (!on) sel.value = 'some'; box.addEventListener('change', () => { put(p.key, box.checked ? (lore(p.key) === 'none' ? 'some' : lore(p.key)) : 'none'); show(); }); sel.addEventListener('change', () => put(p.key, sel.value));
      return h('div', { class: 'nr-row' }, h('span', { class: 'nr-name', html: MA.icon.svg(p.icon) + `<span>${U.esc(p.name)}${exists(p.key) ? '' : '<small>Not part of this world (see Lore)</small>'}</span>` }), h('label', { class: 'nr-cell' }, box), h('span', { class: 'lr-sel' }, sel));
    };
    const head = (t) => h('div', { class: 'nr-row nr-group' }, h('b', {}, t), h('span', {}), h('span', {}));
    const PAGES = {
      species: () => h('div', {}, h('p', {}, `Tick the species that may live in ${s.name} or turn up there, and choose how common they are. Its homes and other buildings can only have these.`), allButtons(all.filter((p) => exists(p.key)), (p) => now(p.key) !== 'none', allow, () => show()), h('div', { class: 'nr-table sf-peoples' }, h('div', { class: 'nr-row nr-top' }, h('span', {}, 'Species'), h('span', { class: 'nr-col' }, 'Allowed'), h('span', { class: 'nr-col' }, 'How common')), everyone(all.filter((p) => exists(p.key)), (p) => now(p.key) !== 'none', allow, () => show()), usual.length ? [head('Here now')].concat(usual.map(line)) : null, other.length ? [head('Others')].concat(other.map(line)) : null)),
      jobs: () => { const t = R.table([{ name: 'Allowed', get: (k) => !d.jobs.includes(k), set: (k, on) => { const i = d.jobs.indexOf(k); if (on && i >= 0) d.jobs.splice(i, 1); else if (!on && i < 0) d.jobs.push(k); }, off: (k) => (LR.hasKey(k) ? '' : 'Not part of this world (see Lore)') }]); return h('div', {}, h('p', {}, `Tick the characters who may live in ${s.name} or turn up there. Its homes and other buildings can only have these.`), R.allButtons(t), t, h('p', { class: 'hint' }, 'To choose for one home, tavern or other building, select it and open its own NPC manager. The people who run a place always stay, and you can add anyone by hand.')); },
    };
    const { bar, page, show } = tabs(PAGES);
    const body = h('div', {}, bar, page, UI.buttons([{ label: 'Back to the world\'s rules', action: () => { d.levels = {}; d.jobs = []; show(); } }]));
    for (;;) {
      const ok = await MA.dom.modal({ title: 'NPC manager: ' + s.name, body, wide: true, buttons: [{ label: 'Cancel', value: false }, { label: 'Save', primary: true, value: true }] }); if (!ok) return;
      if (all.some((p) => exists(p.key) && now(p.key) !== 'none')) break; MA.dom.toast('Tick at least one species, or untick "People live here" for an empty settlement.', 'error');
    }
    ed.checkpoint(); const rules = clean(d); if (rules) s.folkRules = rules; else delete s.folkRules; done(); await SF.review(ed, s);
  };
  // anyone already there who no longer fits. Nobody is replaced before the user says so
  SF.review = async (ed, s) => {
    const t = townOf(s); if (!t || isCave(s)) { MA.dom.toast('Saved for ' + s.name + '.'); return; } const bad = SF.misfits(t, s), n = bad.people.length + bad.guests.length; const own = bad.mine ? ` ${count(bad.mine, 'character', 'characters')} you added or changed will stay.` : '';
    if (!n) { MA.dom.toast(`Saved for ${s.name}.${own}`); return; }
    const yes = await ask('Replace the people who no longer fit?', `${count(n, 'character', 'characters')} already in ${s.name} ${n === 1 ? 'does' : 'do'} not fit the new rules. Replace them with people who do? Families stay families and shops stay open, under new names.${own}${ed.kind === 'world' ? ' This can not be undone from the map.' : ''}`, 'Leave them', 'Replace them');
    if (!yes) return; if (ed.kind === 'town') ed.checkpoint(); const k = SF.refit(t, s); if (ed.sel && !ed.getSel()) ed.sel = null; done(); MA.dom.toast(count(k, 'character was', 'characters were') + ' replaced.' + (ed.kind === 'town' ? ' Ctrl+Z to undo.' : ''));
  };
  const ask = (title, text, no, yes) => MA.dom.modal({ title, body: h('p', {}, text), buttons: [{ label: no, value: false }, { label: yes, primary: true, value: true }] });
  function done() { const a = app(); a.changed(); UI.refreshPanel(); a.requestRender(); a.requestOverlay(); }

  // ---------------------------------------------------------------- one building's own NPC manager
  // It picks from what the settlement allows. A tick means allowed, also for someone such places usually keep out
  const HOUSE = F.HOMES.concat('mansion', 'noble_estate'), isHouse = (b) => HOUSE.includes(b.type);
  const commonIn = (k, s) => ((s && s.folkRules && s.folkRules.levels) || {})[k] || LR.loreLevel(k, s);
  const speciesFor = (s) => LR.peoples().filter((p) => LR.hasPeople(p.key) && commonIn(p.key, s) !== 'none');
  const nameOf = (b) => F.placeName(b), kindOf = (b) => (b.type === 'cottage' || b.type === 'wooden_house' || b.type === 'stone_house' ? 'home' : MA.BUILDINGS[b.type].name.toLowerCase());
  const own = (b) => !!(b.folkBlock || b.npcBlock || b.npcAllow);
  R.buildingDialog = async (ed, b) => {
    const s = LR.settlementOf(b) || ed.stl, place = R.placeOf(b.type), name = nameOf(b), people = speciesFor(s), d = Object.assign({}, b, { npcBlock: (b.npcBlock || []).slice(), npcAllow: (b.npcAllow || []).slice(), folkBlock: (b.folkBlock || []).slice() }), plain = Object.assign({}, b, { npcBlock: null, npcAllow: null });
    const flip = (list, k, on) => { const i = list.indexOf(k); if (on && i < 0) list.push(k); else if (!on && i >= 0) list.splice(i, 1); };
    const isIn = (p) => !d.folkBlock.includes(p.key), let_ = (p, on) => flip(d.folkBlock, p.key, !on), usual = (k) => R.allowedKey(place, k, plain);
    const here = (k) => R.allowedKey(null, k, plain) && LR.fitsPlace(k, s), set = (k, on) => { flip(d.npcBlock, k, !on && usual(k)); flip(d.npcAllow, k, on && !usual(k)); };
    const line = (p) => { const box = h('input', { type: 'checkbox', checked: isIn(p), 'aria-label': p.name + ' allowed' }); box.addEventListener('change', () => { let_(p, box.checked); show(); }); return h('div', { class: 'nr-row' }, h('span', { class: 'nr-name', html: MA.icon.svg(p.icon) + `<span>${U.esc(p.name)}</span>` }), h('label', { class: 'nr-cell' }, box)); };
    const from = `Only those allowed in ${s.name} are listed.`, doing = isHouse(b) ? 'live in or visit' : 'work in or visit';
    const { bar, page, show } = tabs({
      species: () => h('div', {}, h('p', {}, `Tick the species that may ${doing} ${name}. ${from}`), allButtons(people, isIn, let_, () => show()), h('div', { class: 'nr-table sf-one' }, h('div', { class: 'nr-row nr-top' }, h('span', {}, 'Species'), h('span', { class: 'nr-col' }, 'Allowed')), everyone(people, isIn, let_, () => show()), people.map(line))),
      jobs: () => { const t = R.table([{ name: 'Allowed', get: (k) => R.allowedKey(place, k, d), set }], here); return h('div', {}, h('p', {}, `Tick the characters who may ${doing} ${name}. ${from}`), R.allButtons(t), t, h('p', { class: 'hint' }, 'Whoever runs a place keeps their job, and you can add anyone by hand.')); },
    });
    const body = h('div', {}, bar, page, UI.buttons([{ label: `Back to the usual for ${s.name}`, action: () => { d.npcBlock.length = d.npcAllow.length = d.folkBlock.length = 0; show(); } }]));
    for (;;) { const ok = await MA.dom.modal({ title: 'NPC manager: ' + name, body, wide: true, buttons: [{ label: 'Cancel', value: false }, { label: 'Save', primary: true, value: true }] }); if (!ok) return; if (!people.length || people.some(isIn)) break; MA.dom.toast('Tick at least one species. To keep everyone out, use Deselect all under Characters.', 'error'); }
    const te = app().townEd, inside = ed.kind === 'interior'; (inside ? te : ed).checkpoint(); for (const k of ['npcBlock', 'npcAllow', 'folkBlock']) if (d[k].length) b[k] = d[k]; else delete b[k]; done(); await reviewOne(ed, s, b);
  };
  const residents = (t, b) => Object.values((t.folk || {}).who || {}).filter((p) => p.home === b.id && F.whereIs(t, p));
  // a new family for a house that stands empty. false when the rules leave nobody
  const moveInto = (t, s, b) => within(s, () => {
    const r = U.rng(U.hashStr(b.id + JSON.stringify([b.folkBlock, b.npcBlock, b.npcAllow]))), people = LR.pickPeople(r, s, null, b); if (!people || !R.pick(r, 'home', b, { people, stl: s })) return false;
    const it = b.interior; b.interior = null; if (HOLLOW.includes(b.description)) b.description = ''; b.owner = F.newName(t.folk, r, people, r.int(0, 1)); if (/^\S+ (Manor|Estate)$/.test(b.name)) b.name = ''; MA.Lore.fill(b, r); if (t.folk.done) delete t.folk.done[b.id];
    try { F.settle(t, s); } finally { b.interior = it; } delete b.unlet; if (it) for (const p of Object.values(t.folk.who)) if (p.at === b.id && !F.whereIs(t, p)) F.putIn(it, it.floors[0], p); return residents(t, b).length > 0;
  });
  const reviewOne = async (ed, s, b) => {
    const t = townOf(s), name = nameOf(b); if (!t) return; F.settle(t, s); const folk = t.folk, saved = 'Saved for ' + name + '.';
    // whoever only dropped in goes home, where nobody has seen the room yet
    if (!b.interior) for (const p of Object.values(folk.who)) if (p.at === b.id && p.home !== b.id && p.work !== b.id && !p.runs && (R.peopleOut(F.peopleOf(p), b) || !R.allowed(R.placeOf(b.type), p.type, p.role, b))) F.goHome(t, p);
    if (!isHouse(b)) { await R.review(b, saved); return; }
    const bad = SF.misfits(t, s, b), n = bad.people.length + bad.guests.length, te = app().townEd, mine = bad.mine ? ` ${count(bad.mine, 'character', 'characters')} you added or changed will stay.` : '', back = ed.kind === 'interior' ? ' To undo, go back to the plan and press Ctrl+Z.' : ' Ctrl+Z to undo.';
    const finish = (text) => { if (ed.kind === 'interior') { ed.history.clear(); app().updateUndoButtons(); } if (ed.sel && !ed.getSel()) ed.sel = null; done(); MA.dom.toast(text + back, 'info', 4000); };
    if (!n) { if (b.unlet && !b.owner && SF.habitable(s) && !residents(t, b).length && moveInto(t, s, b)) finish('A new family moved into ' + nameOf(b) + '.'); else MA.dom.toast(saved + mine); return; }
    const yes = await ask('Replace the people who no longer fit?', `${count(n, 'character', 'characters')} living in ${name} ${n === 1 ? 'does' : 'do'} not fit its new rules. Replace them with people who do? Families stay families, under new names. If nobody is allowed, the house stands empty.${mine}`, 'Leave them', 'Replace them'); if (!yes) return;
    te.checkpoint(); const k = SF.refit(t, s, b); let came = false; if (!residents(t, b).length && !F.tokens(b).length) { if (b.owner) hollow(b); b.unlet = 1; came = moveInto(t, s, b); }
    finish(b.unlet ? `${count(k, 'character', 'characters')} left, and the house stands empty.` : came ? 'A new family moved in.' : count(k, 'character was', 'characters were') + ' replaced.');
  };
  const few = (a) => a.slice(0, 6).join(', ') + (a.length > 6 ? ` and ${a.length - 6} more` : ''), roleOf = (k) => k.slice(k.indexOf('|') + 1);
  const one = (b, s) => {
    if (!own(b)) return `The same species and characters as the rest of ${s.name}${R.placeOf(b.type) ? ', as far as they fit ' + (isHouse(b) ? 'a home' : 'such a place') : ''}.`;
    const all = speciesFor(s), left = all.filter((p) => !R.peopleOut(p.key, b)), out = all.filter((p) => R.peopleOut(p.key, b)), block = b.npcBlock || [], allow = b.npcAllow || [];
    return [out.length && (left.length <= out.length ? `Only ${few(left.map((p) => p.name))}.` : `Species kept out: ${few(out.map((p) => p.name))}.`), block.length && `Characters kept out: ${few(block.map(roleOf))}.`, allow.length && `Also welcome: ${few(allow.map(roleOf))}.`].filter(Boolean).join(' ') || `The same as the rest of ${s.name}.`;
  };
  SF.buildingSection = (ed, b) => { const s = LR.settlementOf(b) || ed.stl; return h('div', { class: 'sf-one-sec' }, h('div', { class: 'form-h' }, isHouse(b) ? 'Who may live here' : 'Who may be here'), h('p', { class: 'hint' }, one(b, s)), UI.buttons([{ label: `NPC manager for this ${kindOf(b)}`, icon: 'meeple', action: () => R.buildingDialog(ed, b) }])); };

  // ---------------------------------------------------------------- the switches
  SF.setHabitable = async (ed, s, on) => {
    const t = townOf(s); if (on === SF.habitable(s) && s.habitable != null) return;
    if (!on && t) { F.settle(t, s); const n = leavers(t, s).length; if (n && !(await ask('Should everyone move away?', `${count(n, 'person lives', 'people live')} in ${s.name}. Without residents its buildings stand empty. Anyone you added or changed stays, and the others come back if you make it habitable again.`, 'Cancel', 'Move them away'))) { UI.refreshPanel(); return; } }
    ed.checkpoint(); const out = !on && t ? moveOut(t, s) : 0; s.habitable = on; const came = on && t ? moveIn(t, s) : 0; if (ed.sel && !ed.getSel()) ed.sel = null; done(); MA.dom.toast(on ? `People can live in ${s.name} again.${came ? ' ' + count(came, 'person', 'people') + ' moved in.' : ''}` : `Nobody lives in ${s.name} now.${out ? ' ' + count(out, 'person', 'people') + ' moved away.' : ''}`);
  };
  SF.setTravellers = async (ed, s, on) => {
    const t = townOf(s), ls = []; if (!on && t) for (const b of buildings(t)) for (const x of F.tokens(b)) if (isVisitor(x.o, b, s) && R.isUntouched(x.o, b)) ls.push(x);
    ed.checkpoint(); if (on) delete s.noTravellers; else s.noTravellers = true; done(); if (!ls.length || !(await ask('Send the travellers on their way?', `${count(ls.length, 'traveller is', 'travellers are')} already in ${s.name}. New ones no longer turn up.`, 'Leave them', 'Send them away'))) return;
    for (const { o, fl } of ls) { const i = fl.objects.indexOf(o); if (i >= 0) fl.objects.splice(i, 1); } done(); MA.dom.toast(count(ls.length, 'traveller', 'travellers') + ' left.');
  };
  const summary = (s) => {
    const q = s.folkRules || {}, lv = q.levels || {}, out = Object.keys(lv).filter((k) => lv[k] === 'none').map(LR.nameOf), more = Object.keys(lv).filter((k) => lv[k] !== 'none').map(LR.nameOf), jobs = (q.jobs || []).map((k) => k.slice(k.indexOf('|') + 1)); const list = (a) => a.slice(0, 6).join(', ') + (a.length > 6 ? ` and ${a.length - 6} more` : '');
    const left = out.length > 6 ? LR.peoples().filter((p) => LR.hasPeople(p.key) && !LR.barred(p.key, s) && (lv[p.key] || LR.loreLevel(p.key, s)) !== 'none').map((p) => p.name) : []; if (left.length && left.length <= 6) return [`Only ${left.join(', ')}.`, jobs.length && `Characters kept out: ${list(jobs)}.`].filter(Boolean).join(' ');
    return [out.length && `Species kept out: ${list(out)}.`, more.length && `Set for this settlement: ${list(more)}.`, jobs.length && `Characters kept out: ${list(jobs)}.`].filter(Boolean).join(' ') || 'Follows the world\'s Lore and NPC settings.';
  };
  const section = (ed, s) => {
    const tick = (label, on, f) => { const c = h('input', { type: 'checkbox', checked: on }); c.addEventListener('change', () => f(c.checked)); return h('label', { class: 'fld chk' }, c, h('span', {}, label)); }, live = SF.habitable(s), box = h('div', { class: 'sf-sec' }, h('div', { class: 'form-h' }, isCave(s) ? 'Travellers' : 'Who lives here'));
    if (!isCave(s)) { box.appendChild(tick('People live here', live, (on) => SF.setHabitable(ed, s, on))); box.appendChild(tick('Travellers can be found here', SF.travellers(s), (on) => SF.setTravellers(ed, s, on))); }
    box.appendChild(tick('People can pass through', !s.noThrough, (on) => { ed.checkpoint(); if (on) delete s.noThrough; else s.noThrough = true; done(); }));
    if (!isCave(s)) { box.appendChild(h('p', { class: 'hint' }, live ? summary(s) : `Nobody lives here${SF.travellers(s) ? ', but a traveller may be sheltering in one of the buildings' : ''}.`)); if (live || SF.travellers(s)) box.appendChild(UI.buttons([{ label: 'NPC manager for ' + s.name, icon: 'meeple', action: () => SF.dialog(ed, s) }])); }
    return box;
  };
  wrap(UI, 'propsPanel', function (base, ed, ...a) {
    const el = base.call(this, ed, ...a); try {
      if (!ed || el.classList.contains('ld-panel') || (ed.multiList && ed.multiList())) return el; const o = ed.sel && ed.getSel && ed.getSel();
      if (ed.kind === 'world' && o && ed.sel.type === 'settlement') el.insertBefore(section(ed, o), el.querySelector(':scope > .form')); else if (ed.kind === 'town' && !ed.sel && ed.stl) el.insertBefore(section(ed, ed.stl), el.querySelector(':scope > .lk'));
    } catch (e) { console.error(e); } return el;
  });

  // ---------------------------------------------------------------- undo
  const KEYS = ['habitable', 'noTravellers', 'noThrough', 'folkRules', 'newcomers', 'camp'], TOWN = ['away', 'emptied'];
  const load = (o, keys, v) => { for (const k of keys) { if (v[k] === undefined) delete o[k]; else o[k] = v[k]; } }, save = (o, keys) => { const v = {}; for (const k of keys) if (o && o[k] !== undefined) v[k] = o[k]; return v; };
  const TE = MA.TownEditor.prototype;
  wrap(TE, 'snap', function (base) { return base.call(this).slice(0, -1) + ',"sf":' + JSON.stringify([save(this.stl, KEYS), save(this.town, TOWN)]) + '}'; });
  wrap(TE, 'restore', function (base, str) { const v = JSON.parse(str); if (v.sf) { load(this.stl, KEYS, v.sf[0]); load(this.town, TOWN, v.sf[1]); } return base.call(this, str); });
  wrap(TE, 'regenerate', async function (base, ...a) { const objects = this.town.objects, out = await base.apply(this, a), t = this.town, s = this.stl; if (t.objects !== objects) { delete t.away; delete t.emptied; if (!wants(s)) { t.emptied = 1; t.folk = { n: 0, who: {}, done: {} }; app().changed(); UI.refreshPanel(); } } return out; });
  wrap(MA.WorldEditor.prototype, 'restore', function (base, v) { const out = base.call(this, v); try { this.world.settlements.forEach(catchUp); } catch (e) { console.error(e); } return out; });

  // ---------------------------------------------------------------- older worlds: ask first
  const TITLE = 'Should this place be empty?', WHAT = 'Anyone you added or changed stays, and the others come back if you make it habitable again.';
  const ready = (s) => { const t = townOf(s); if (!t || isCave(s)) return 0; if (!pending(s, t)) { catchUp(s); return 0; } F.settle(t, s); const n = leavers(t, s).length; if (!n) t.emptied = 1; return n; };
  const answer = (s, yes) => { if (yes) moveOut(townOf(s), s); s.habitable = !yes; };
  const boot = () => {
    wrap(app(), 'enterTown', async function (base, s) {
      let n = 0; try { if (s && !this.transitioning) n = ready(s); } catch (e) { console.error(e); } const out = await base.call(this, s);
      try { if (!n || this.mode !== 'town' || this.townEd.stl !== s) return out; const ed = this.townEd, yes = await MA.dom.confirm(TITLE, `${s.name} is ${/^[aeiou]/i.test(MA.SETTLEMENTS[s.type].name) ? 'an' : 'a'} ${MA.SETTLEMENTS[s.type].name.toLowerCase()}, but ${count(n, 'person lives', 'people live')} there. Such places now start without residents. Move them away? ${WHAT}`, 'Move them away'); if (yes && ed.stl === s) ed.checkpoint(); answer(s, yes); done(); if (yes) MA.dom.toast(`Nobody lives in ${s.name} now. Ctrl+Z to undo.`); } catch (e) { console.error(e); } return out;
    });
  };
  // after folk-match.js, so that 3D asks this before it asks about names and jobs
  const boot3d = () => { if (MA.Explore && MA.Explore.open) wrap(MA.Explore, 'open', async function (base, w, opt) {
    try {
      const old = w && !this.active ? w.settlements.map((s) => [s, ready(s)]).filter((q) => q[1]) : []; if (old.length) {
        const n = old.reduce((a, q) => a + q[1], 0), yes = await MA.dom.confirm(old.length === 1 ? TITLE : 'Should these places be empty?', `${old.length === 1 ? old[0][0].name + ' is' : old.map((q) => q[0].name).slice(0, 4).join(', ') + (old.length > 4 ? ` and ${old.length - 4} more` : '') + ' are'} abandoned or in ruins, but ${count(n, 'person lives', 'people live')} there. Such places now start without residents. Move them away before you walk in? ${WHAT}`, 'Move them away');
        for (const [s] of old) answer(s, yes); done();
      }
    } catch (e) { console.error(e); } return base.call(this, w, opt);
  }); };
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', boot); window.addEventListener('load', boot3d); } else { boot(); boot3d(); }
})(window.MA);
