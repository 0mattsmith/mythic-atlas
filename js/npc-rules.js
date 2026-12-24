/* D&D Map Builder - who turns up where: which characters the app may put in taverns, shops, temples and homes.

   MA.NPCRules      the rules, and the check every generated visitor goes through (interior.js, leaders.js)
   MA.NPCRules.manager()         the NPC manager: one table for every place
   MA.NPCRules.buildingDialog()  who is kept out of one building

   Rules are kept per role, as 'portrait|Role' ('executioner-hood|Torturer'). USUAL below is the starting point.
   Changes to it are saved for every world in localStorage 'ma:npc-rules' { place: { key: true|false } }, with a copy in
   world.npcRules that is used when the map is opened in a browser that has no rules of its own.
   building.npcBlock [keys]  extra characters kept out of that one building.
   npc.auto                  a fingerprint on characters the app placed. While it still matches, nobody has touched them.
   world.npcTidy             this world has had its old misfits (the hooded stranger and friends) sorted out.
   The rules only decide who the app places. Anyone can still be added anywhere by hand. */
'use strict';
(function (MA) {
  const U = MA.util, { h, $ } = MA.dom, UI = MA.ui, N = MA.NPCS, LR = MA.LoreRules;
  const STORE = 'ma:npc-rules', BARD = 'jester-hat|Bard';
  const R = MA.NPCRules = {};

  // ---------------------------------------------------------------- the usual rules
  R.PLACES = [
    { key: 'tavern', name: 'Taverns & inns', types: ['tavern', 'inn'] },
    { key: 'shop', name: 'Shops & markets', types: ['general_store', 'trading_post', 'market', 'bakery', 'blacksmith', 'stables'] },
    { key: 'temple', name: 'Temples & shrines', types: ['temple', 'shrine'] },
    { key: 'home', name: 'Homes', types: ['cottage', 'wooden_house', 'stone_house'] },
  ];
  // portrait -> true (every role) or the roles that fit. Anyone not listed stays away.
  const WORKERS = { meeple: true, farmer: true, blacksmith: true, person: true };
  const PEOPLES = { 'dwarf-face': true, 'woman-elf-face': true, 'elf-helmet': true, 'kenku-head': ['Kenku messenger'], 'triton-head': true, 'viking-head': ['Northlander skald'] };
  // Callings added later. A crime lord, cult leader, spymaster, thug, charlatan, bandit captain, berserker, druid, guard captain
  // or archmage never just turns up: invite them, or meet them where they belong (barracks, towers, temples, caves)
  const ROAD = { prayer: true, swordman: true, pikeman: true, 'cracked-helm': true, bowman: true, hiking: true, 'ship-wheel': true, 'quill-ink': true, 'pointy-hat': true };
  const USUAL = {
    tavern: Object.assign({}, WORKERS, PEOPLES, ROAD, { 'spartan-helmet': true, 'fire-silhouette': true, 'pirate-hat': true, cook: ['Cook', 'Butcher'], 'pilgrim-hat': true, 'jester-hat': ['Bard', 'Juggler', 'Fortune teller'], 'robin-hood-hat': true, 'monk-face': ['Monk'], 'doctor-face': ['Physician', 'Apothecary'], 'black-knight-helm': true, barbarian: true, swordwoman: true, 'wizard-face': ['Wizard', 'Sage'], 'witch-face': ['Wise woman'], 'pirate-captain': ['Ship\'s captain'] }),
    shop: Object.assign({}, WORKERS, PEOPLES, ROAD, { 'prayer-beads': true, cook: true, 'baby-face': true, 'pilgrim-hat': true, 'jester-hat': ['Bard', 'Juggler', 'Fortune teller'], 'robin-hood-hat': ['Hunter', 'Ranger', 'Trapper'], 'meeple-king': ['Burgomaster', 'Guildmaster'], 'doctor-face': ['Physician', 'Apothecary'], 'black-knight-helm': ['Town guard'], 'wizard-face': ['Sage'], 'witch-face': ['Wise woman'] }),
    temple: Object.assign({}, WORKERS, { prayer: true, 'prayer-beads': true, 'pope-crown': true, 'tarot-09-the-hermit': true, 'quill-ink': true, pikeman: true, 'cracked-helm': true, 'ship-wheel': true, cook: true, 'baby-face': true, 'pilgrim-hat': true, 'robin-hood-hat': ['Hunter', 'Ranger', 'Trapper'], 'dwarf-face': true, 'woman-elf-face': true, 'old-king': true, 'queen-crown': ['Lady of the court'], 'meeple-king': ['Burgomaster', 'Guildmaster'], 'monk-face': true, 'nun-face': true, 'sun-priest': true, 'doctor-face': ['Physician', 'Apothecary'], 'black-knight-helm': ['Town guard', 'Knight'], 'visored-helm': true }),
    home: Object.assign({}, WORKERS, PEOPLES, { 'quill-ink': true, hiking: true, 'ship-wheel': true, prayer: ['Cleric'], 'prayer-beads': true, pikeman: true, 'cracked-helm': true, bowman: true, 'pointy-hat': true, cook: true, 'baby-face': ['Curious child', 'Errand runner'], 'nun-face': ['Healer'], 'doctor-face': ['Physician', 'Apothecary'], 'black-knight-helm': ['Town guard'], 'jester-hat': ['Bard', 'Juggler', 'Fortune teller'], 'robin-hood-hat': true, 'triton-head': ['Sea-folk trader'] }),
  };
  // people who run a place. They come with the building and are never treated as visitors
  const STAFF = ['Innkeeper', 'Barkeep', 'Master smith', 'Apprentice smith', 'High Priest', 'Shopkeeper', 'Stablemaster'];

  const keyFor = (icon, role) => icon + '|' + role;
  const rolesOf = (icon) => N.roles[icon] || [];
  const keysOf = (icon) => rolesOf(icon).map((role) => keyFor(icon, role));
  const usual = (place, key) => { const at = key.indexOf('|'), v = USUAL[place][key.slice(0, at)]; return v === true || (!!v && v.includes(key.slice(at + 1))); };
  R.placeOf = (type) => { const p = R.PLACES.find((x) => x.types.includes(type)); return p ? p.key : null; };
  const placeName = (key) => R.PLACES.find((p) => p.key === key).name;

  const world = () => MA.app && MA.app.world;
  const readOwn = () => { try { return JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) { return null; } };
  const changes = () => readOwn() || (world() && world().npcRules) || {};

  // ---------------------------------------------------------------- the check
  // characters a settlement keeps out (settlement-folk.js)
  const homeOf = new WeakMap(), settlementOf = (b) => { if (MA.Characters.here) return MA.Characters.here; const w = world(); if (!w || !w.settlements.some((s) => s.folkRules)) return null; let id = homeOf.get(b); if (!id) { const s = LR.settlementOf(b); if (!s) return null; homeOf.set(b, (id = s.id)); } return w.settlements.find((s) => s.id === id) || null; };
  const keptOut = (key, b) => { const s = b && settlementOf(b); return !!(s && s.folkRules && s.folkRules.jobs && s.folkRules.jobs.includes(key)); };
  const allowedKey = (place, key, b, rules) => {
    if (!LR.hasKey(key) || keptOut(key, b) || (b && b.npcBlock && b.npcBlock.includes(key))) return false; if (!place) return true;
    const own = (rules || changes())[place]; return own && key in own ? !!own[key] : usual(place, key);
  };
  // may the app put this character here? place: a key of R.PLACES, or null for a building without visitors of its own
  R.allowed = (place, icon, role, b) => allowedKey(place, keyFor(icon, role), b);
  // a visitor who fits: { icon, role, people }, or null when nobody may come. taken: roles already in the room,
  // present: peoples already in the room, people: the people they must be, stl: the settlement
  const STRANGE = ['kenku-head', 'triton-head']; // peoples with a portrait of their own but no species yet: a rare sight
  R.pick = (r, place, b, { taken = [], present, people, stl } = {}) => {
    const who = people || LR.pickPeople(r, stl, present), rare = !people && r() < 0.05, rules = changes(), pool = {}, own = [];
    for (const icon in N.byIcon) {
      const face = LR.faceOf(icon); if (STRANGE.includes(icon) ? !rare || LR.barred(icon.slice(0, icon.indexOf('-')), stl) : face && face !== who) continue;
      const ok = rolesOf(icon).filter((role) => !taken.includes(role) && allowedKey(place, keyFor(icon, role), b, rules) && LR.fitsPlace(keyFor(icon, role), stl)); if (ok.length) { pool[icon] = ok; if (face || STRANGE.includes(icon)) own.push(icon); }
    }
    const icons = Object.keys(pool); if (!icons.length) return null; const icon = r.pick(own.length && r() < 0.5 ? own : icons); return { icon, role: r.pick(pool[icon]), people: STRANGE.includes(icon) ? '' : who };
  };
  // may a leader move in by themselves? A home of their own is always fine, a public place only when they fit there
  R.leaderFits = (b, icon) => { if (MA.SettlementFolk && !MA.SettlementFolk.habitable(LR.settlementOf(b))) return false; const place = R.placeOf(b.type), keys = keysOf(icon); return !keys.length || keys.some((k) => allowedKey(place === 'home' ? null : place, k, b)); };

  // the keys a placed character counts as: one role, or every role of the portrait when the role was made up
  const keysOfNpc = (o) => {
    if (o.role === 'Mysterious patron') return [keyFor('hooded-figure', 'Mysterious stranger')]; if (o.role === 'Entertainer') return [BARD];
    return rolesOf(o.type).includes(o.role) ? [keyFor(o.type, o.role)] : keysOf(o.type);
  };
  R.keysOfNpc = keysOfNpc; R.STAFF = STAFF;
  const deserted = (b) => !!MA.SettlementFolk && !MA.SettlementFolk.habitable(LR.settlementOf(b)); // travellers may shelter in any house of an empty settlement
  // someone who lives in a house is at home there, unless that one building keeps them out
  const fits = (o, b, rules) => { const keys = keysOfNpc(o), place = o.role === 'Resident' ? null : R.placeOf(b.type); return LR.hasNpc(o) && !(o.species && LR.barred(LR.keyOf(o.species, o.subrace), settlementOf(b))) && (!keys.length || keys.some((k) => allowedKey(place, k, b, rules)) || (deserted(b) && keys.some((k) => allowedKey('tavern', k, b, rules)))); };

  // ---------------------------------------------------------------- who the app placed, and who the user did
  const print = (o, skip) => JSON.stringify(Object.keys(o).filter((k) => !skip.includes(k) && o[k] !== undefined).sort().map((k) => [k, o[k]]));
  const OWN = ['auto', 'person']; // person: the link to families and workplaces (folk.js)
  R.stamp = (o) => { o.auto = U.hashStr(print(o, OWN)); return o; };
  // Characters from before the fingerprint: build the room again as it was made then, and look for an exact match
  const LOOSE = ['id', 'species', 'subrace', 'person'];
  const firstCast = (b) => {
    const out = []; for (const owner of [b.owner, '']) for (const legacy of ['species', 'plain']) {
      const it = MA.Interior.create(Object.assign({}, b, { owner, w: b.interior.W, h: b.interior.H, interior: null }), { legacy }); for (const f of it.floors) for (const o of f.objects) if (o.kind === 'npc') out.push(o);
    }
    return out;
  };
  const untouched = (o, b, cast) => {
    if (o.auto) return o.auto === U.hashStr(print(o, OWN)); const mine = print(o, LOOSE);
    return cast().some((q) => print(q, LOOSE) === mine && (!o.species || (o.species === q.species && o.subrace === q.subrace)));
  };
  R.isUntouched = (o, b) => untouched(o, b, () => firstCast(b));
  // every character inside every building, or inside one building. Leaders look after themselves (leaders.js)
  const eachNpc = (w, f, only) => {
    for (const s of w.settlements) {
      const t = s.townId && w.towns[s.townId]; if (!t) continue;
      for (const b of t.objects) {
        if (b.kind !== 'building' || !b.interior || !b.interior.floors || (only && b !== only)) continue; let made; const cast = () => made || (made = firstCast(b));
        for (const fl of b.interior.floors) for (const o of fl.objects.slice()) if (o.kind === 'npc' && !o.leaderId) f({ o, fl, b, s, cast });
      }
    }
  };
  // everyone standing where the rules would not put them. mine: added or changed by the user
  R.misfits = (w, only) => {
    const out = [], rules = changes();
    eachNpc(w, (x) => { if (STAFF.includes(x.o.role) || fits(x.o, x.b, rules)) return; x.mine = !untouched(x.o, x.b, x.cast); if (x.mine && x.o.hidden) return; out.push(x); }, only); return out;
  };
  const remove = (x) => { const i = x.fl.objects.indexOf(x.o); if (i >= 0) x.fl.objects.splice(i, 1); };

  // Worlds made before these rules: the hooded stranger leaves, and other odd visitors make way for someone who fits.
  // Only characters nobody has touched, only in public places, and only once for each world.
  const OLD_LINES = [[/^(.+ \(proprietor\), a bard tuning a lute), a hooded stranger in the corner$/, '$1, a travelling pedlar showing off his wares'], [/^(A fishwife, a spice merchant from distant lands), a pickpocket working the crowd$/, '$1, a juggler entertaining the crowd']];
  R.tidy = (w) => {
    if (!w || w.npcTidy) return 0; w.npcTidy = 1; let n = 0; const rules = changes();
    for (const id in w.towns) for (const b of w.towns[id].objects) if (b.kind === 'building' && b.npcs) for (const [was, now] of OLD_LINES) if (was.test(b.npcs)) { b.npcs = b.npcs.replace(was, now); n++; }
    eachNpc(w, (x) => {
      const place = R.placeOf(x.b.type), o = x.o; if (!place || place === 'home' || STAFF.includes(o.role) || fits(o, x.b, rules) || !untouched(o, x.b, x.cast)) return; n++;
      const at = x.fl.objects.indexOf(o), r = U.rng(U.hashStr(o.id)); const who = o.role !== 'Mysterious patron' && R.pick(r, place, x.b, { taken: x.fl.objects.map((q) => q.role), stl: x.s }); if (!who) { remove(x); return; }
      x.fl.objects[at] = R.stamp(N.make(who.icon, o.x, o.y, r, who.role, who.people));
    });
    return n;
  };

  // ---------------------------------------------------------------- the table of characters
  // cols: [{ name, get(key), set(key, on), off(key) }]   off: a reason why this one cannot be ticked here
  const table = R.table = (cols) => {
    const wrap = h('div', { class: 'nr-table' }), paint = []; wrap.style.setProperty('--nr-cols', cols.length);
    const cell = (col, keys, label) => {
      const free = keys.filter((k) => !(col.off && col.off(k))); const box = h('input', { type: 'checkbox', disabled: !free.length, 'aria-label': label + ': ' + col.name });
      box.addEventListener('change', () => { const on = box.checked; for (const k of free) col.set(k, on); paint.forEach((f) => f()); });
      paint.push(() => { const on = free.filter((k) => col.get(k)).length; box.checked = on > 0 && on === free.length; box.indeterminate = on > 0 && on < free.length; });
      return h('label', { class: 'nr-cell', title: free.length ? label + ' · ' + col.name : col.off(keys[0]) }, box);
    };
    const line = (cls, first, keys, label) => h('div', { class: 'nr-row ' + cls }, first, cols.map((c) => cell(c, keys, label)));
    wrap.appendChild(h('div', { class: 'nr-row nr-top' }, h('span', {}, 'Character'), cols.map((c) => h('span', { class: 'nr-col' }, c.name))));
    for (const g of N.groups) {
      const icons = Object.keys(g.items); wrap.appendChild(line('nr-group', h('b', {}, g.name), icons.flatMap(keysOf), 'All ' + g.name));
      for (const icon of icons) {
        const roles = rolesOf(icon), many = roles.length > 1, kids = h('div', { hidden: true }); if (many) for (const role of roles) kids.appendChild(line('nr-role', h('span', {}, role), [keyFor(icon, role)], role));
        const name = h(many ? 'button' : 'span', { type: many ? 'button' : null, class: 'nr-name', 'aria-expanded': many ? 'false' : null, html: `<i>${many ? '▸' : ''}</i>` + MA.icon.svg(icon) + `<span>${U.esc(g.items[icon])}<small>${U.esc(many ? roles.join(', ') : '')}</small></span>` });
        if (many) name.addEventListener('click', () => { kids.hidden = !kids.hidden; name.setAttribute('aria-expanded', String(!kids.hidden)); });
        wrap.appendChild(line('nr-icon', name, keysOf(icon), g.items[icon])); wrap.appendChild(kids);
      }
    }
    const every = N.groups.flatMap((g) => Object.keys(g.items).flatMap(keysOf)); wrap.children[0].after(line('nr-all', h('b', {}, 'Everyone'), every, 'Everyone'));
    wrap.repaint = () => paint.forEach((f) => f()); wrap.repaint();
    wrap.all = (on) => { for (const c of cols) for (const k of every) if (!(c.off && c.off(k))) c.set(k, on); wrap.repaint(); };
    return wrap;
  };

  const allButtons = R.allButtons = (t) => UI.buttons([{ label: 'Select all', action: () => t.all(true) }, { label: 'Deselect all', action: () => t.all(false) }]);

  // ---------------------------------------------------------------- the NPC manager
  R.manager = async () => {
    const w = world(); if (!w) return; const draft = JSON.parse(JSON.stringify(changes()));
    const t = table(R.PLACES.map((p) => ({ name: p.name, get: (k) => allowedKey(p.key, k, null, draft), set: (k, on) => { const own = draft[p.key] = draft[p.key] || {}; if (usual(p.key, k) === on) delete own[k]; else own[k] = on; }, off: (k) => (LR.hasKey(k) ? '' : 'Not part of this world (see Lore)') })));
    const body = h('div', {}, h('p', {}, 'Tick who may turn up in each kind of place, in every world. Click a character to choose between their roles.'), allButtons(t), t,
      h('p', { class: 'hint' }, 'The people who run a place always stay, and you can still add anyone by hand. Sailors only turn up by the coast, and pirates only in a pirate cove. To keep someone out of just one building, select the building and use "Who turns up here".'),
      UI.buttons([{ label: 'Back to the usual rules', action: () => { for (const k in draft) delete draft[k]; t.repaint(); } }]));
    const ok = await MA.dom.modal({ title: 'NPC manager', body, wide: true, buttons: [{ label: 'Cancel', value: false }, { label: 'Save', primary: true, value: true }] }); if (!ok) return;
    for (const k in draft) if (!Object.keys(draft[k]).length) delete draft[k];
    try { localStorage.setItem(STORE, JSON.stringify(draft)); } catch (e) { console.warn(e); } w.npcRules = draft; MA.app.changed(); UI.refreshPanel(); await review(null, 'Rules saved.');
  };

  // ---------------------------------------------------------------- one building
  R.buildingDialog = async (ed, b) => {
    const place = R.placeOf(b.type), block = new Set(b.npcBlock || []), name = b.name || MA.BUILDINGS[b.type].name, rules = changes(); const why = place && 'Kept out of all ' + placeName(place).toLowerCase() + ' in the NPC manager';
    const t = table([{ name: 'May turn up', get: (k) => !block.has(k), set: (k, on) => { if (on) block.delete(k); else block.add(k); }, off: (k) => (!LR.hasKey(k) ? 'Not part of this world (see Lore)' : keptOut(k, b) ? 'Kept out of this settlement' : allowedKey(place, k, null, rules) ? '' : why) }]);
    const body = h('div', {}, h('p', {}, 'Untick anyone who should never turn up here.'), allButtons(t), t, place ? h('p', { class: 'hint' }, 'Greyed out: ' + why.charAt(0).toLowerCase() + why.slice(1) + '.') : null);
    const ok = await MA.dom.modal({ title: 'Who turns up at ' + name, body, wide: true, buttons: [{ label: 'Cancel', value: false }, { label: 'Save', primary: true, value: true }] }); if (!ok) return;
    ed.checkpoint(); if (block.size) b.npcBlock = [...block]; else delete b.npcBlock; MA.app.changed(); UI.refreshPanel(); await review(b, 'Saved for ' + name + '.');
  };

  // after a change: anyone already standing where they no longer fit. The user decides who goes
  const review = R.review = async (only, done) => {
    const w = world(), ls = R.misfits(w, only); if (!ls.length) { MA.dom.toast(done); return; }
    const row = (x, i) => h('label', { class: 'nr-who' }, h('input', { type: 'checkbox', 'data-i': i, checked: !x.mine }), h('span', { html: MA.Faces ? MA.Faces.pic(x.o) : MA.icon.svg(N.byIcon[x.o.type] ? x.o.type : 'meeple') }), h('span', {}, h('b', {}, x.o.name || 'Someone'), h('small', {}, [x.o.role, (x.b.name || MA.BUILDINGS[x.b.type].name) + ', ' + x.s.name, x.mine ? 'added or changed by you' : ''].filter(Boolean).join(' · '))));
    const body = h('div', {}, h('p', {}, `${done} ${ls.length === 1 ? 'One character is' : ls.length + ' characters are'} already somewhere they no longer fit. Tick who should leave.`), ls.length > 3 ? UI.buttons([true, false].map((on) => ({ label: on ? 'Select all' : 'Deselect all', action: () => body.querySelectorAll('.nr-list input').forEach((q) => { q.checked = on; }) }))) : null, h('div', { class: 'nr-list' }, ls.map(row)));
    const gone = await MA.dom.modal({ title: 'Already in this world', body, buttons: [{ label: 'Leave everyone', value: null }, { label: 'Remove ticked', primary: true, value: (box) => [...box.querySelectorAll('input:checked')].map((q) => ls[+q.dataset.i]) }] });
    if (!gone || !gone.length) return; const ed = MA.app.ed; ed.checkpoint(); gone.forEach(remove); if (ed.sel && !ed.getSel()) ed.sel = null; MA.app.changed(); UI.refreshPanel(); MA.dom.toast(gone.length === 1 ? 'One character left.' : gone.length + ' characters left.');
  };

  // ---------------------------------------------------------------- hooks
  const section = (ed, b) => {
    const names = [], block = b.npcBlock || []; for (const icon in N.byIcon) { const keys = keysOf(icon), out = keys.filter((k) => block.includes(k)); if (out.length && out.length === keys.length) names.push(N.byIcon[icon].label); else for (const k of out) names.push(k.slice(k.indexOf('|') + 1)); }
    const place = R.placeOf(b.type), more = names.length > 8 ? ` and ${names.length - 8} more` : '';
    return h('div', {}, h('div', { class: 'form-h' }, 'Who turns up here'), h('p', { class: 'hint' }, names.length ? 'Kept out: ' + names.slice(0, 8).join(', ') + more + '.' : place ? 'Anyone who fits ' + placeName(place).toLowerCase() + '.' : 'Nobody is kept out of this building.'),
      UI.buttons([{ label: 'Keep someone out…', icon: 'wooden-door', action: () => R.buildingDialog(ed, b) }, { label: 'NPC manager', icon: 'meeple', action: R.manager }]));
  };
  const props0 = UI.propsPanel;
  UI.propsPanel = function (ed) {
    const el = props0.apply(this, arguments); if (!ed || el.classList.contains('ld-panel')) return el; const o = ed.sel && ed.getSel && ed.getSel();
    const b = ed.kind === 'town' && o && ed.sel.type === 'obj' && o.kind === 'building' && !(MA.NO_INTERIOR || []).includes(o.type) ? o : ed.kind === 'interior' && !o ? ed.b : null;
    if (b) el.insertBefore(section(ed, b), ed.kind === 'interior' ? el.lastElementChild : null); return el;
  };
  const boot = () => {
    const a = MA.app, set0 = a.setWorld;
    a.setWorld = function (w) { let n = 0; try { n = R.tidy(w); } catch (e) { console.error(e); } const r = set0.apply(this, arguments); if (n) this.changed(); return r; };
    const ref = $('#btn-leaders') || $('#btn-species') || $('#btn-explore'); if (ref) ref.after(h('button', { id: 'btn-npcs', class: 'tb sp-tb', title: 'Everybody in this world: characters, family trees, daily lives, and who turns up where', html: MA.icon.svg('meeple') + '<span>NPCs</span>', onclick: () => MA.People.open() })); LR.addButton();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(window.MA);
