/* D&D Map Builder - the World Booklet: what goes into it.
   The booklet is never stored. It is put together from the world each time a page is shown, so it always says what the
   world says, and every text in it knows where it came from and writes straight back there.

   page  = { id, title, group, icon, sub, items() }
   item  = { t: 'head' | 'name' | 'field' | 'facts' | 'list' | 'image' | 'note' | 'event' | 'cover' | 'fold' | 'links', ... }
   field = { o, key, label, ph, secret, set(value), get() }          secret texts are left out of the player version
   world.booklet = { intro, realms: { key: { lore, secrets } } }     only what has no home elsewhere in the world
   booklet.js shows the pages on screen and booklet-print.js sets them for paper. */
'use strict';
(function (MA) {
  const B = MA.Booklet = {}, M = MA.Mentions, C = MA.Chronicle, L = MA.Leaders, F = MA.Folk;
  const key = M.key, world = () => MA.app.world;
  const typeOf = (list, o) => (list[o.type] || {}).name || '';
  const book = (w) => w.booklet || (w.booklet = {});
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');

  // ---------------------------------------------------------------- names, with what has to change alongside them
  // Every setter returns a text when the name cannot be used.
  const setPerson = (t, p, name) => { const old = p.name; p.name = name; for (const b of t.objects) { if (b.kind !== 'building') continue; if (b.owner === old && (p.runs === b.id || p.home === b.id)) b.owner = name; if (b.interior) for (const f of b.interior.floors) for (const o of f.objects) if (o.person === p.id && !o.leaderId) o.name = name; } };
  const setWater = (w, b, name) => { const was = key(b.name); for (const l of w.labels) if (was && l.style === 'water' && key(l.text) === was) l.text = l.text === l.text.toUpperCase() ? name.toUpperCase() : name; b.name = name; };
  // a realm is only a name on its towns, armies and leaders, so all of them change together
  const setRealm = (w, old, name) => {
    const a = key(old), b = key(name); if (!b) return 'A realm needs a name.'; if (a !== b && L.realmNames(w).some((n) => key(n) === b)) return `There is already a realm called ${name}.`;
    const same = (v) => key(v) === a; for (const s of w.settlements) { if (same(s.owner)) s.owner = name; if (same(s.capital)) s.capital = name; } for (const m of w.markers) if (same(m.faction)) m.faction = name; for (const l of L.list(w)) if (same(l.realm)) l.realm = name;
    for (const l of w.labels) if (l.style === 'region' && same(l.text)) l.text = l.text === l.text.toUpperCase() ? name.toUpperCase() : name;
    if (w.war) { const swap = (v) => { if (typeof v === 'string') return v === a ? b : v; if (Array.isArray(v)) return v.map(swap); if (v && typeof v === 'object') { const o = {}; for (const k in v) { const nk = k.split('|').map((q) => (q === a ? b : q)); o[nk.length > 1 ? nk.sort().join('|') : nk[0]] = swap(v[k]); } return o; } return v; }; const log = w.war.log; w.war = Object.assign(swap(Object.assign({}, w.war, { log: [] })), { log }); if (w.war.realms[b]) w.war.realms[b].name = name; if (MA.War) MA.War.forget(); }
    const R = w.booklet && w.booklet.realms; if (R && R[a] && a !== b) { R[b] = R[a]; delete R[a]; } if (a !== b) { M.moved('realm:' + a, 'realm:' + b); if (B.moved) B.moved('realm:' + a, 'realm:' + b); } return '';
  };

  B.setRealm = setRealm; // js/realms.js uses this, B.realms and B.realmStore

  // ---------------------------------------------------------------- building blocks
  const field = (o, k, label, x) => Object.assign({ t: 'field', o, key: k, label, get: () => o[k], set: (v) => { if (v || o[k] !== undefined) o[k] = v; } }, x || {});
  const name = (o, k, level, id, sub, x) => Object.assign({ t: 'name', level, id, sub, o, key: k, get: () => o[k], set: (v) => { o[k] = v; } }, x || {});
  const LORE = { ph: 'What people here know and tell each other…', keep: true }, SECRET = { ph: 'What only you know…', secret: true, keep: true };
  const loreOf = (o) => [field(o, 'lore', 'Lore', LORE), field(o, 'secrets', 'Secrets', SECRET)];
  const link = (ix, id, text) => ({ link: ix.byId.get(id), text });
  const year = (o, k, label, w, x) => Object.assign({ t: 'year', o, key: k, label, get: () => (C.isYear(o[k]) ? String(o[k]) : ''), show: () => (C.isYear(o[k]) ? C.label(w, +o[k]) : ''), set: (v) => { const y = C.parse(v); if (y == null) delete o[k]; else o[k] = y; } }, x || {});

  // ---------------------------------------------------------------- people and buildings
  const roomsOf = (b) => (b.interior ? b.interior.floors : []);
  // who can be met in a building: the characters in its rooms, or the people on the register if nobody has looked inside yet
  const peopleIn = (t, b, dm) => {
    const who = (t.folk || {}).who || {}; if (b.interior) return roomsOf(b).flatMap((f) => f.objects.filter((o) => o.kind === 'npc' && (dm || !o.hidden)).map((o) => ({ o, p: o.person ? who[o.person] : null })));
    return Object.values(who).filter((p) => p.at === b.id).map((p) => ({ o: null, p }));
  };
  const trade = (p, o) => (p && p.age === 'elder' ? 'Retired' : p && p.age === 'child' ? 'Child' : (o || p).role || '');
  const personId = (t, q) => (q.p ? t.id + ':' + q.p.id : q.o.leaderId || q.o.id);
  const familyOf = (t, p) => { if (!p) return ''; const at = (id) => t.objects.find((b) => b.id === id), home = at(p.home), work = at(p.work); return [home && home.id !== p.at ? 'lives at ' + F.placeName(home) : '', work && work.id !== p.at ? 'works at ' + F.placeName(work) : ''].filter(Boolean).join(', '); };
  // notes for someone in a room nobody has opened yet need the room, so it is furnished first
  const intoRoom = (t, b, p, k) => (v) => { if (!v && !b.interior) return ''; if (!b.interior) b.interior = MA.Interior.create(b); for (const f of roomsOf(b)) for (const o of f.objects) if (o.person === p.id) { o[k] = v; return ''; } return `${p.name} could not be found in ${F.placeName(b)}.`; };
  const personItems = (w, t, b, q, dm) => {
    const { o, p } = q; if (o && o.leaderId && L.get(w, o.leaderId)) return [{ t: 'facts', rows: [['Here', [{ link: M.index().byId.get(o.leaderId), text: o.name }, { text: o.role ? ', ' + o.role : '' }]]] }];
    const out = [name(o || p, 'name', 4, personId(t, q), [trade(p, o), familyOf(t, p)].filter(Boolean).join(' · '), { icon: (o || p).type, set: (v) => { if (p) setPerson(t, p, v); else o.name = v; } })];
    if (o) out.push(field(o, 'description', 'Description', { bare: true }), field(o, 'lore', 'Lore', { ph: LORE.ph }), field(o, 'notes', 'Motives and secrets', { secret: true }), field(o, 'secrets', 'Secrets', { ph: SECRET.ph, secret: true }));
    else if (!(MA.NO_INTERIOR || []).includes(b.type)) out.push(field({}, 'lore', 'Lore', { ph: LORE.ph, set: intoRoom(t, b, p, 'lore') }), field({}, 'secrets', 'Secrets', { ph: SECRET.ph, secret: true, set: intoRoom(t, b, p, 'secrets') }));
    return out;
  };
  const buildingItems = (w, t, b, dm, opt) => {
    const d = MA.BUILDINGS[b.type] || {}, out = [name(b, 'name', 3, b.id, [b.name && b.name !== d.name ? d.name : '', b.hidden ? 'hidden from players' : ''].filter(Boolean).join(' · '), { icon: d.icon, fallback: F ? F.placeName(b) : d.name })];
    out.push(field(b, 'description', 'Description', { bare: true }), field(b, 'owner', 'Owner', { line: true, set: (v) => { const p = t.folk && Object.values(t.folk.who).find((q) => q.name === b.owner && (q.runs === b.id || q.home === b.id)); if (p && v) setPerson(t, p, v); b.owner = v; } }), field(b, 'services', 'Offers', { line: true }), field(b, 'npcs', 'Important people', { line: true, secret: true }), field(b, 'quests', 'Quests and secrets', { secret: true }), field(b, 'notes', 'Notes', { secret: true })); out.push(...loreOf(b));
    if (opt.rooms !== false) { for (const q of peopleIn(t, b, dm)) out.push(...personItems(w, t, b, q, dm)); if (dm) for (const f of roomsOf(b)) for (const o of f.objects) if (o.kind === 'item') out.push(name(o, 'name', 4, o.id, ['Object', o.value].filter(Boolean).join(' · '), { icon: o.type, secret: true }), field(o, 'description', 'Description', { bare: true, secret: true }), field(o, 'notes', 'Secrets', { secret: true })); }
    return out;
  };
  const written = (b) => !!(b.lore || b.secrets || b.notes || (b.interior && roomsOf(b).some((f) => f.objects.some((o) => o.lore || o.secrets))));
  const PLAIN = ['well', 'bridge', 'ford', 'dock', 'jetty', 'long_pier', 'wall_section', 'gate', 'guard_tower', 'farm', 'town_square'];

  // ---------------------------------------------------------------- one settlement
  const mayor = (w, s, dm) => L.seatedAt(w, s).filter((l) => (dm || !l.hidden) && !L.gone(l));
  const townItems = (w, s, dm, opt) => {
    const ix = M.index(), t = s.townId && w.towns[s.townId], d = MA.SETTLEMENTS[s.type] || {}, out = [];
    out.push(name(s, 'name', opt.level || 1, s.id, [L.isCapital(s) ? 'Capital of ' + s.owner : d.name, s.hidden ? 'hidden from players' : ''].filter(Boolean).join(' · '), { icon: s.icon || d.icon, go: s.id }));
    if (MA.Postcards && MA.Postcards.can(s) && opt.cards !== 'none' && (t || opt.cards !== 'plan')) out.push({ t: 'image', what: 'postcard', id: s.id, caption: MA.Postcards.NAME.one + ' of ' + (s.name || 'the settlement') });
    if (t && opt.maps !== false) out.push({ t: 'image', what: 'town', id: s.id, caption: 'Plan of ' + (s.name || 'the settlement') });
    const rows = []; if (s.owner) rows.push(['Realm', [link(ix, 'realm:' + key(s.owner), s.owner)]]); const seat = mayor(w, s, dm); if (seat.length) rows.push([seat.length > 1 ? 'Seated here' : 'Leader', seat.flatMap((l, i) => [{ text: i ? ', ' : '' }, link(ix, l.id, L.fullName(l))])]);
    out.push({ t: 'facts', rows }, year(s, 'founded', 'Founded', w), field(s, 'notes', 'About', { bare: true, ph: 'History, rulers, rumours…', keep: true })); out.push(...loreOf(s)); if (!t) return out;
    const ok = (o) => dm || !o.hidden, houses = t.objects.filter((o) => o.kind === 'building' && ok(o));
    const parts = t.polys.filter((p) => p.name && p.kind !== 'water' || p.notes || p.lore).filter((p) => p.name); if (parts.length) { out.push({ t: 'head', level: 2, text: 'Districts' }); for (const p of parts) out.push(name(p, 'name', 3, p.id, '', { icon: 'vertical-banner' }), field(p, 'notes', 'Notes', { secret: true }), ...loreOf(p)); }
    const spots = t.objects.filter((o) => o.kind === 'poi' && ok(o)); if (spots.length) { out.push({ t: 'head', level: 2, text: 'Points of interest' }); for (const o of spots) out.push(name(o, 'name', 3, o.id, [typeOf(MA.POIS, o) !== o.name ? typeOf(MA.POIS, o) : '', o.hidden ? 'hidden from players' : ''].filter(Boolean).join(' · '), { icon: (MA.POIS[o.type] || {}).icon }), field(o, 'notes', 'Notes', { secret: true }), ...loreOf(o)); }
    const homes = [], extra = {}, main = []; for (const b of houses) { if (written(b)) main.push(b); else if (F && F.HOMES.includes(b.type) && !b.name) homes.push(b); else if (PLAIN.includes(b.type) && (!b.name || M.isPlain(b.name))) extra[b.type] = (extra[b.type] || []).concat(b); else main.push(b); }
    const cat = (b) => MA.BUILDING_CATS.findIndex((c) => c.key === (MA.BUILDINGS[b.type] || {}).cat), rank = { commercial: 0, religious: 1, military: 2, residential: 3, infrastructure: 4 }, order = (b) => { const c = (MA.BUILDINGS[b.type] || {}).cat; return c in rank ? rank[c] : 5 + cat(b); };
    if (main.length) { out.push({ t: 'head', level: 2, text: 'Notable places' }); for (const b of main.sort((a, c) => order(a) - order(c) || F.placeName(a).localeCompare(F.placeName(c)))) out.push(...buildingItems(w, t, b, dm, opt)); }
    const bits = Object.entries(extra).map(([k, l]) => plural(l.length, (MA.BUILDINGS[k] || {}).name.toLowerCase())); if (bits.length) out.push({ t: 'note', text: 'Also here: ' + bits.join(', ') + '.' });
    if (homes.length && opt.homes !== false) {
      out.push({ t: 'head', level: 2, text: 'Homes and families' }); const home = {}; for (const e of ix.list) if (e.kind === 'person' && e.town === t.id && (dm || !e.hidden)) (home[e.o.home] = home[e.o.home] || []).push(e);
      for (const b of homes.sort((a, c) => F.placeName(a).localeCompare(F.placeName(c)))) out.push({ t: 'fold', id: b.id, icon: (MA.BUILDINGS[b.type] || {}).icon, title: F.placeName(b), people: (home[b.id] || []).map((e) => ({ link: e, text: e.name, sub: trade(e.o).toLowerCase() })), items: () => buildingItems(w, t, b, dm, opt) });
    }
    return out;
  };

  // ---------------------------------------------------------------- realms and leaders
  // every realm on the map: the ones towns, armies and leaders belong to, and the ones that are only a name on the map
  const realms = (w, dm) => {
    const m = new Map(), add = (n) => { const k = key(n); if (!k) return null; if (!m.has(k)) m.set(k, { key: k, name: M.calm(n), label: null, towns: [], armies: [], leaders: [] }); return m.get(k); };
    for (const s of w.settlements) if (dm || !s.hidden) { const r = add(s.owner); if (r) r.towns.push(s); } for (const a of w.markers) if (a.type === 'army' && (dm || !a.hidden)) { const r = add(a.faction); if (r) r.armies.push(a); } for (const l of L.list(w)) if (dm || !l.hidden) { const r = add(l.realm); if (r) r.leaders.push(l); }
    if (w.war) for (const q of Object.values(w.war.realms)) if (q.keep || q.land) add(q.name);
    for (const b of w.labels) if (b.style === 'region') { const r = add(b.text); if (r) r.label = b; } return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
  };
  const realmStore = (w, r, k) => { const own = () => ((w.booklet || {}).realms || {})[r.key]; return { get: () => (r.label ? r.label[k] : (own() || {})[k]), set: (v) => { if (r.label) { r.label[k] = v; return; } const R = book(w).realms || (book(w).realms = {}); (R[r.key] = R[r.key] || {})[k] = v; } }; };
  B.realms = realms; B.realmStore = realmStore;
  const leaderItems = (w, l, dm, level) => {
    const ix = M.index(), out = [name(l, 'name', level, l.id, L.role(w, l) + (l.hidden ? ' · hidden from players' : ''), { icon: l.type })], rows = [], s = L.settlement(w, l), a = L.armyOf(w, l), kin = L.family(w, l).filter(([x]) => dm || !x.hidden), heir = L.get(w, l.heir);
    if (s && (dm || !s.hidden)) rows.push(['Seat', [link(ix, s.id, s.name)]]); if (a && (dm || !a.hidden)) rows.push(['Commands', [link(ix, a.id, a.name)]]); if (kin.length) rows.push(['Family', kin.flatMap(([x, k], i) => [{ text: i ? ', ' : '' }, link(ix, x.id, x.name), { text: ' (' + L.kinName(x, k).toLowerCase() + ')' }])]); if (heir && (dm || !heir.hidden)) rows.push(['Heir', [link(ix, heir.id, heir.name)]]); if (l.fate) rows.push(['Fate', [{ text: l.fate }]]);
    out.push({ t: 'facts', rows }, field(l, 'description', 'Description', { bare: true }), year(l, 'since', 'In power since', w), year(l, 'until', 'Until', w, { quiet: true }), field(l, 'lore', 'Lore', LORE), field(l, 'notes', 'Motives and secrets', { secret: true, keep: true, ph: SECRET.ph })); return out;
  };
  const realmItems = (w, r, dm, opt) => {
    const ix = M.index(), rows = [], ruler = L.rulerOf(w, r.name), cap = L.capitalOf(w, r.name); if (ruler && (dm || !ruler.hidden)) rows.push(['Ruler', [link(ix, ruler.id, L.fullName(ruler))]]); if (cap && (dm || !cap.hidden)) rows.push(['Capital', [link(ix, cap.id, cap.name)]]);
    if (r.towns.length) rows.push(['Settlements', r.towns.slice().sort((a, b) => a.name.localeCompare(b.name)).flatMap((s, i) => [{ text: i ? ', ' : '' }, link(ix, s.id, s.name)])]); if (r.armies.length) rows.push(['Armies', r.armies.flatMap((a, i) => [{ text: i ? ', ' : '' }, link(ix, a.id, a.name)])]);
    const W = MA.War, st = w.war; if (W && st) { const foes = [], pals = []; for (const o of realms(w, dm)) { if (o.key === r.key || !st.realms[o.key] || !st.realms[r.key]) continue; const v = W.relation(w, r.key, o.key); if (v === 'war') foes.push(o); else if (v === 'ally') pals.push(o); } for (const [n, l] of [['At war with', foes], ['Allied with', pals]]) if (l.length) rows.push([n, l.flatMap((o, i) => [{ text: i ? ', ' : '' }, link(ix, 'realm:' + o.key, o.name)])]); }
    let called = r.name; /* undo comes back here after the name has changed */
    const out = [{ t: 'name', level: opt.level || 1, id: 'realm:' + r.key, sub: 'Realm', icon: 'crown', get: () => r.name, set: (v) => { if (L.realmNames(w).some((n) => key(n) === key(called))) { const no = setRealm(w, called, v); if (!no) called = v; return no; } r.label.text = r.label.text === r.label.text.toUpperCase() ? v.toUpperCase() : v; const R = w.booklet && w.booklet.realms, a = key(called), b = key(v); if (R && R[a] && a !== b && !R[b]) { R[b] = R[a]; delete R[a]; } if (B.moved) B.moved('realm:' + a, 'realm:' + b); called = v; return ''; } }, { t: 'facts', rows }];
    if (MA.Vistas && MA.Vistas.realm(w, r.key) && opt.cards !== 'none') out.splice(1, 0, { t: 'image', what: 'postcard', id: 'realm:' + r.key, caption: MA.Postcards.NAME.one + ' of ' + r.name });
    out.push(Object.assign(field({}, 'lore', 'Lore', LORE), realmStore(w, r, 'lore')), Object.assign(field({}, 'secrets', 'Secrets', SECRET), realmStore(w, r, 'secrets')));
    const court = r.leaders.slice().sort((a, b) => L.rank(b).tier - L.rank(a).tier); if (court.length) { out.push({ t: 'head', level: 2, text: 'Rulers and court' }); for (const l of court) out.push(...leaderItems(w, l, dm, 3)); } return out;
  };

  // ---------------------------------------------------------------- the rest of the world
  const caveOf = (w, m) => (m.caveId && w.caves && w.caves[m.caveId]) || null;
  const markerItems = (w, m, level) => [name(m, 'name', level, m.id, [typeOf(MA.MARKERS, m) !== m.name ? typeOf(MA.MARKERS, m) : '', m.hidden ? 'hidden from players' : ''].filter(Boolean).join(' · '), { icon: m.icon || (MA.MARKERS[m.type] || {}).icon, go: m.id }), field(m, 'notes', 'Notes', { secret: true }), ...loreOf(m)];
  const caveItems = (w, m, dm, opt) => {
    const c = caveOf(w, m), out = markerItems(w, m, opt.level || 1); if (!dm || !c) return out; if (opt.maps !== false) out.splice(1, 0, { t: 'image', what: 'cave', id: m.id, caption: 'Plan of ' + (m.name || 'the cave') });
    const part = (title, ls, f) => { if (!ls.length) return; out.push({ t: 'head', level: 2, text: title }); for (const o of ls) out.push(...f(o)); }, of = (k) => c.objects.filter((o) => o.kind === k);
    part('Creatures and people', of('npc'), (o) => [name(o, 'name', 3, o.id, o.role || '', { icon: o.type }), field(o, 'description', 'Description', { bare: true }), field(o, 'notes', 'Stats, tactics and secrets', { secret: true }), ...loreOf(o)]);
    part('Treasure and objects', of('item'), (o) => [name(o, 'name', 3, o.id, o.value || '', { icon: o.type }), field(o, 'description', 'Description', { bare: true }), field(o, 'notes', 'Notes', { secret: true })]);
    part('Places inside', of('poi').concat(of('decor').filter((o) => o.name || o.notes)), (o) => [name(o, 'name', 3, o.id, '', { icon: (MA.POIS[o.type] || (MA.CAVE_FEATURES || {})[o.type] || {}).icon, fallback: ((MA.CAVE_FEATURES || {})[o.type] || {}).name }), field(o, 'notes', 'Notes', { secret: true })]); return out;
  };
  const armyItems = (w, m, dm, level) => {
    const ix = M.index(), n = (m.units || []).reduce((a, u) => a + (+u.count || 0), 0), rows = []; if (m.faction) rows.push(['Fights for', [link(ix, 'realm:' + key(m.faction), m.faction)]]); const U = (MA.WorldExtras && MA.WorldExtras.UNITS) || {}; if (dm && n) rows.push(['Troops', [{ text: m.units.map((u) => (+u.count || 0).toLocaleString() + ' ' + ((U[u.type] || [u.type.replace(/_/g, ' ')])[0]).toLowerCase()).join(', ') }]]);
    const cs = (m.commanders || []).filter((c) => { const l = c.leaderId && L.get(w, c.leaderId); return dm || !l || !l.hidden; }), led = cs.filter((c) => c.leaderId), own = cs.filter((c) => !c.leaderId); if (led.length) rows.push(['Led by', led.flatMap((c, i) => [{ text: i ? ', ' : '' }, link(ix, c.leaderId, c.name)])]);
    return [name(m, 'name', level, m.id, 'Army' + (dm && n ? ' of ' + n.toLocaleString() : '') + (m.hidden ? ' · hidden from players' : ''), { icon: m.icon }), { t: 'facts', rows }, field(m, 'notes', 'Orders and notes', { secret: true }), ...loreOf(m), ...own.flatMap((c) => [name(c, 'name', 4, '', c.role || 'Commander', { icon: c.icon }), field(c, 'notes', 'Notes', { secret: true })])];
  };
  // lands named on the map. A region that is also a realm has its own page
  const landsOf = (w) => w.labels.filter((l) => l.text && l.style !== 'region' && l.style !== 'water');
  const watersOf = (w) => { const done = new Set(), out = []; for (const b of Object.values((w.water && w.water.bodies) || {})) if (b.name) { done.add(key(b.name)); out.push({ o: b, k: 'name', id: 'water:' + b.id, sub: ((MA.Water || {}).TYPES || {})[b.type] ? MA.Water.TYPES[b.type].name : 'Water', set: (v) => setWater(w, b, v), icon: 'waves' }); }
    for (const l of w.labels) if (l.style === 'water' && l.text && !done.has(key(l.text))) out.push({ o: l, k: 'text', id: l.id, sub: 'Water', icon: 'waves' }); return out; };
  const linesOf = (w) => w.lines.filter((l) => l.name).map((l) => ({ o: l, k: 'name', id: l.id, sub: (MA.WORLD_LINES[l.kind] || {}).name, icon: (MA.WORLD_LINES[l.kind] || {}).icon }));
  const named = (q) => [name(q.o, q.k, 3, q.id, q.sub, Object.assign({ icon: q.icon }, q.set ? { set: q.set } : {})), field(q.o, 'notes', 'Notes', { secret: true }), ...loreOf(q.o)];
  const byName = (k) => (a, b) => String(a[k] || '').localeCompare(String(b[k] || ''));

  const worldItems = (w, dm, opt) => {
    const mi = +w.settings.milesPerCell || 5, R = realms(w, dm), lands = landsOf(w), out = [name(w, 'name', 1, 'world', w.settings.subtitle || 'The world', { icon: 'world' })]; if (opt.maps !== false) out.push({ t: 'image', what: 'world', id: 'world', caption: 'Map of ' + w.name });
    out.push({ t: 'facts', rows: [['Size', [{ text: Math.round(w.W * mi).toLocaleString() + ' by ' + Math.round(w.H * mi).toLocaleString() + ' miles' }]], ['Settlements', [{ text: String(w.settlements.filter((s) => dm || !s.hidden).length) }]]].concat(R.length ? [['Realms', R.flatMap((r, i) => [{ text: i ? ', ' : '' }, { link: realmLink(r), text: r.name }])]] : []) });
    out.push(Object.assign(field({}, 'intro', 'Introduction', { bare: true, keep: true, ph: 'Introduce your world: what a traveller would hear first…' }), { get: () => (w.booklet || {}).intro, set: (v) => { book(w).intro = v; } }), Object.assign(field({}, 'text', 'World notes', { secret: true, keep: true, ph: 'Gods, customs, laws, how magic works…' }), { get: () => (w.loreRules || {}).text, set: (v) => { (w.loreRules = w.loreRules || {}).text = v; } }));
    if (lands.length) { out.push({ t: 'head', level: 2, text: 'Lands and regions' }); for (const l of lands.sort(byName('text'))) out.push(name(l, 'text', 3, l.id, '', { icon: 'mountains' }), field(l, 'notes', 'Notes', { secret: true }), ...loreOf(l)); } return out;
  };
  // where a realm that is only written on the map is found: its label
  const realmLink = (r) => { const ix = M.index(); return ix.byId.get('realm:' + r.key) || (r.label && ix.byId.get(r.label.id)); };
  const timeItems = (w, dm) => [{ t: 'head', level: 1, id: 'timeline', text: 'Timeline', sub: 'The year is ' + C.label(w, C.now(w)), icon: 'backward-time' }, { t: 'timebar' }, ...C.all(w, dm).map((e) => ({ t: 'event', e, id: e.key }))];

  // ---------------------------------------------------------------- the pages, in order
  // opt: maps, homes, rooms: false leaves them out
  B.pages = (w, dm, opt) => {
    opt = opt || {}; const out = [], ok = (o) => dm || !o.hidden, add = (id, title, group, icon, items, x) => out.push(Object.assign({ id, title: title || 'Unnamed', group, icon, items }, x || {}));
    add('world', w.name, '', 'world', () => worldItems(w, dm, opt)); add('timeline', 'Timeline', '', 'backward-time', () => timeItems(w, dm));
    for (const r of realms(w, dm)) add('realm:' + r.key, r.name, 'Realms', 'crown', (o) => realmItems(w, r, dm, Object.assign({}, opt, o)));
    const free = L.list(w).filter((l) => ok(l) && !key(l.realm)); if (free.length) add('leaders', 'Other leaders', 'Realms', 'person', () => [{ t: 'head', level: 1, text: 'Other leaders', icon: 'person' }, ...free.flatMap((l) => leaderItems(w, l, dm, 3))]);
    for (const s of w.settlements.filter(ok).sort(byName('name'))) add('town:' + s.id, s.name, 'Settlements', s.icon || (MA.SETTLEMENTS[s.type] || {}).icon, (o) => townItems(w, s, dm, Object.assign({}, opt, o)), { plan: !!(s.townId && w.towns[s.townId]) });
    const marks = w.markers.filter((m) => ok(m) && m.type !== 'army' && !(MA.MARKERS[m.type] || {}).special).sort(byName('name')), caves = dm ? marks.filter((m) => caveOf(w, m)) : [], rest = marks.filter((m) => !caves.includes(m)).concat(w.markers.filter((m) => ok(m) && m.type !== 'army' && (MA.MARKERS[m.type] || {}).special && m.type !== 'being' && m.name && !M.isPlain(m.name))), beings = w.markers.filter((m) => ok(m) && m.type === 'being' && !m.from);
    for (const m of caves) add('cave:' + m.id, m.name, 'Wilds', 'cave-entrance', (o) => caveItems(w, m, dm, Object.assign({}, opt, o)), { plan: true });
    if (rest.length) add('places', 'Landmarks and lairs', 'Wilds', 'pin', () => [{ t: 'head', level: 1, text: 'Landmarks and lairs', icon: 'treasure-map' }, ...rest.flatMap((m) => markerItems(w, m, 3))]);
    if (beings.length) add('beings', 'Out in the world', 'Wilds', 'meeple', () => [{ t: 'head', level: 1, text: 'Out in the world', icon: 'meeple' }, ...beings.flatMap((m) => markerItems(w, m, 3).concat(m.who ? [field(m.who, 'role', 'Role', { secret: !(m.who.known || {}).job }), field(m.who, 'description', 'Description', { secret: !(m.who.known || {}).look }), field(m.who, 'notes', 'Secrets', { secret: true })] : []))]);
    const wet = watersOf(w), lines = linesOf(w); if (wet.length || lines.length) add('waters', 'Waters and roads', 'Wilds', 'waves', () => [{ t: 'head', level: 1, text: 'Waters and roads', icon: 'waves' }, ...wet.concat(lines).sort((a, b) => String(a.o[a.k]).localeCompare(String(b.o[b.k]))).flatMap(named)]);
    const host = w.markers.filter((m) => m.type === 'army' && ok(m)); if (host.length) add('armies', 'Armies', 'Wilds', 'crossed-swords', () => [{ t: 'head', level: 1, text: 'Armies', icon: 'crossed-swords' }, ...host.flatMap((m) => armyItems(w, m, dm, 3))]);
    return out;
  };
  // the page something is on
  B.pageOf = (e, pages) => {
    const has = (id) => pages.some((p) => p.id === id); let id = '';
    if (e.kind === 'realm') id = e.id; else if (e.kind === 'label') id = e.o.style === 'region' ? 'realm:' + key(e.o.text) : e.o.style === 'water' ? 'waters' : 'world'; else if (e.kind === 'leader') id = key(e.o.realm) ? 'realm:' + key(e.o.realm) : 'leaders'; else if (e.kind === 'settlement') id = 'town:' + e.id; else if (e.kind === 'army') id = 'armies'; else if (e.kind === 'marker') id = has('cave:' + e.id) ? 'cave:' + e.id : 'places'; else if (e.kind === 'line' || e.kind === 'water') id = 'waters'; else if (e.home) id = (e.town.startsWith('cave:') ? 'cave:' : 'town:') + e.home.id;
    return has(id) ? id : '';
  };
  // what an A to Z lists: everything with a name of its own
  B.index = (dm) => { const seen = new Set(); return M.index().list.filter((e) => e.name && !M.isPlain(e.name) && (dm || (!e.hidden && e.kind !== 'item')) && !(e.kind === 'label' && M.index().names.get(e.name)?.some((q) => q !== e && !q.town)) && !seen.has(e.kind + e.id) && seen.add(e.kind + e.id)).sort((a, b) => a.name.replace(/^The /, '').localeCompare(b.name.replace(/^The /, ''))); };
})(window.MA);
