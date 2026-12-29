/* D&D Map Builder - Who's here now: everybody inside the bounds of one settlement at this moment on the world's clock.
   Opened with the amber question mark above a selected settlement, or from its panel. Nothing is saved: the list is read from
   the people (life.js, kin.js), the rooms, the spawned characters (spawn.js), the armies and the animals (fauna.js).
   MA.Here.list(world, settlement)   { groups: [{ key, name, rows }], note, away }
     row   { name, sub, place, doing, face, n (how many it stands for), key (of somebody with a page), o (a token), go }
     del   what H.remove(settlement, rows) needs to take them out: people, visitors and whatever was placed with Spawn
   For the DM only: in Player view there is no question mark, no button and no list. Hidden people and places are included. */
'use strict';
(function (MA) {
  const U = MA.util, UI = MA.ui, N = MA.NPCS, Y = MA.Life, F = MA.Folk, L = MA.Leaders, FA = MA.Fauna, { h, $ } = MA.dom;
  const H = MA.Here = {}; const app = () => MA.app, world = () => MA.app.world, dm = () => MA.app.dmMode, esc = U.esc, NEAR = 1.2; // map squares: as near as an army that stands at a settlement
  const at = (s, x, y) => Math.hypot(x - s.x, y - s.y) < NEAR, num = (n) => n.toLocaleString('en-GB'), cap = (t) => t.charAt(0).toUpperCase() + t.slice(1), some = (n, one, more) => `${num(n)} ${n === 1 ? one : more}`;
  const isCave = (s) => !!(MA.isCaveSettlement && MA.isCaveSettlement(s));

  // a room as it is, or as it will be the first time somebody walks in. Kept, because the last kind takes a moment to work out
  const rooms = new Map();
  const roomOf = (t, b) => {
    if (b.interior) return b.interior; const R = MA.NPCRules, place = R.placeOf(b.type); if (!place || place === 'home' || (MA.NO_INTERIOR || []).includes(b.type) || !(t.folk && t.folk.done && t.folk.done[b.id])) return null;
    const id = [b.id, b.type, b.style, b.owner, JSON.stringify([b.npcBlock, b.npcAllow, b.folkBlock]), Y.version].join('|'); if (!rooms.has(id)) { if (rooms.size > 400) rooms.clear(); let it = null; const f = t.folk, was = { done: Object.assign({}, f.done), who: Object.assign({}, f.who), n: f.n }; try { it = MA.Interior.create(b); } catch (e) { console.warn(e); } Object.assign(f, was); /* only looking: the plan stays as it was */ rooms.set(id, it); } return rooms.get(id);
  };

  H.list = (w, s) => {
    const t = s.townId && w.towns[s.townId], groups = [], G = MA.Kin.graph(w), hours = Y.now(w); let away = 0, note = '';
    const group = (key, name) => { let g = groups.find((q) => q.key === key); if (!g) groups.push(g = { key, name, rows: [] }); return g.rows; };
    group('people', 'Residents'); group('visitors', 'Visitors and travellers'); group('spawned', 'Placed here'); group('creatures', 'Creatures'); group('armies', 'Soldiers'); group('animals', 'Animals');
    // where the user has put somebody by hand. That is where they are now
    const put = new Map(); for (const m of w.markers) if (m.type === 'being' && m.from) put.set(m.from, at(s, m.x, m.y)); for (const q of w.settlements) { const T = q.townId && w.towns[q.townId]; if (T) for (const o of T.objects) if (o.spawned && o.from) put.set(o.from, q === s); }
    if (MA.Travel) for (const k of MA.Travel.awayKeys(w)) put.set(k, false); // on a journey to another map
    const listed = new Set();
    const person = (rows, n, o) => {
      if (listed.has(n.key)) return; listed.add(n.key); const role = n.leader ? L.role(w, n.rec) : n.rec.age === 'elder' && !n.rec.runs ? 'Retired' : n.rec.role;
      rows.push(Object.assign({ key: n.key, o: n.rec, name: (n.leader ? L.fullName(n.rec) : n.rec.name) || 'Someone', sub: role || '', face: n.rec, lead: n.leader ? 1 : 0, n: 1 }, o));
    };
    const token = (rows, o, more) => { rows.push(Object.assign({ o, name: o.name || o.role || 'Someone', sub: o.name === o.role ? '' : o.role || '', face: o, n: 1 }, more)); };

    if (isCave(s)) { const c = s.caveId && w.caves && w.caves[s.caveId]; if (!c) note = `Nobody has explored ${s.name} yet. Open it once to find out who is inside.`; else for (const o of c.objects) if (o.kind === 'npc') token(group(N.isMonster(o.type) ? 'creatures' : 'people'), o, { place: 'Inside', go: () => app().enterCave(s) }); }
    else if (!t) note = `${s.name} has no plan yet. Its people move in the first time you open it.`;
    else if (!t.folk) note = `Open ${s.name} once and its people will be listed here.`;
    if (t && t.folk) {
      const X = Y.town(t, s), by = X.at;
      for (const n of X.people) {
        if (put.has(n.key)) { if (!put.get(n.key)) away++; continue; } // those who are here are listed with the others who were placed
        let p = null; if (Y.on()) p = Y.where(t, s, n, hours); const b = p ? p.in || p.out || p.walk : by.get(n.leader ? n.rec.home : n.rec.at);
        person(group('people'), n, { place: p && p.walk ? 'On the street' : b ? F.placeName(b) : '', doing: p ? Y.say(p) : '', walks: !!(p && p.walk), del: n.leader ? null : { pid: n.rec.id } });
      }
      for (const b of t.objects) {
        if (b.kind !== 'building') continue; const it = roomOf(t, b); if (!it) continue;
        for (const f of it.floors) for (const o of f.objects) if (o.kind === 'npc' && !o.person && !o.leaderId) token(group(N.isMonster(o.type) ? 'creatures' : 'visitors'), o, { place: F.placeName(b), go: () => visit(s, b), del: { room: b.id, it, id: o.id } });
      }
    }
    // rulers and others without a house in the plan
    for (const n of G.nodes.values()) if (n.leader && n.s === s && !listed.has(n.key) && !put.has(n.key) && !n.rec.army && !n.rec.fate && !L.gone(n.rec)) person(group('people'), n, { place: '', doing: '' });
    // families: some have just arrived and wait for a home, others are passing by
    for (const n of G.nodes.values()) if (n.road && n.s === s) person(group(s.camp ? 'people' : 'visitors'), n, { place: s.camp ? 'In the camp' : 'Waiting for a home', doing: '', del: { uid: n.rec.uid } });
    for (const p of (w.events && w.events.parties) || []) if (at(s, p.x, p.y)) for (const f of p.fams || []) for (const q of f.people || []) { const n = q.uid && G.nodes.get('#' + q.uid); if (n) person(group('visitors'), n, { place: 'On the road', doing: 'Travelling with the family', del: { uid: q.uid, party: p.id } }); else token(group('visitors'), q, { place: 'On the road', doing: 'Travelling with the family' }); }
    // what was put here with Spawn
    const being = (o, inTown) => {
      if (!MA.Spawn || !MA.Spawn.is(o)) return; const go = () => pick(s, o, inTown), place = inTown ? 'In the streets' : 'On the world map', del = { put: o.id, inTown };
      if (o.beast) { const q = FA.kind(w, o.beast.kind) || o.beast.def || { one: 'animal', many: 'animals', icon: 'paw-print' }; group('animals').push({ name: o.name || cap(FA.many(q, o.beast.n)), sub: FA.many(q, o.beast.n), place, icon: FA.iconOf(q), n: o.beast.n, go, del }); return; }
      const n = o.from && G.nodes.get(o.from); if (n) { person(group('spawned'), n, { place, go, del: n.s === s && !n.leader && !n.road && !n.away ? Object.assign({ pid: n.rec.id }, del) : del }); return; } const q = MA.Spawn.who(o); if (q) token(group(N.isMonster(q.type) ? 'creatures' : 'spawned'), q, { place, go, del });
    };
    if (t) for (const o of t.objects) being(o, true); for (const m of w.markers) if (m.type === 'being' && at(s, m.x, m.y)) being(m, false);
    // soldiers
    if (MA.War) {
      const c = MA.War.garrisonOf(s); if (c > 0 && !isCave(s)) group('armies').push({ name: 'The garrison', sub: some(c, 'soldier', 'soldiers'), place: 'On guard', icon: 'visored-helm', n: c });
      for (const m of MA.War.armies(w)) { if (!at(s, m.x, m.y)) continue; const c2 = MA.War.total(m); group('armies').push({ name: m.name || 'An army', sub: some(c2, 'soldier', 'soldiers'), place: m.faction || '', icon: 'crossed-swords', n: c2, go: () => pick(s, m, false) }); for (const l of m.commanders || []) { const n = l.leaderId && G.nodes.get('L/' + l.leaderId); if (n) person(group('armies'), n, { place: 'With ' + (m.name || 'the army'), doing: '' }); } }
    }
    // livestock, and packs that have come this close
    if (FA && FA.on(w)) {
      for (const e of FA.herds(w, s)) { const q = FA.kind(w, e.kind); if (q && e.n > 0) group('animals').push({ name: cap(FA.many(q, e.n)), sub: '', place: cap(FA.farmName(w, s, e)), icon: FA.iconOf(q), n: e.n }); }
      for (const p of w.fauna.packs) { const q = FA.kind(w, p.kind); if (!q || !(p.n > 0)) continue; const [x, y] = FA.pos(w, p); if (at(s, x, y)) group('animals').push({ name: FA.title(w, p), sub: FA.many(q, p.n), place: 'Just outside', icon: FA.iconOf(q), n: p.n }); }
    }
    for (const g of groups) g.rows.sort((a, b) => (b.lead || 0) - (a.lead || 0) || String(a.name).localeCompare(String(b.name)));
    return { groups: groups.filter((g) => g.rows.length), note, away };
  };

  // ---------------------------------------------------------------- going there
  const toTown = async (s) => { const a = app(); if (a.mode === 'cave' || a.mode === 'battle' || (a.mode !== 'world' && a.townEd.stl !== s)) await a.exitToWorld(); if (a.mode === 'interior') await a.exitToTown(); if (a.mode === 'world') await a.enterTown(s); return a.mode === 'town'; };
  const visit = async (s, b) => { const a = app(); if (a.mode === 'interior' && a.intEd.b.id === b.id) return; if (await toTown(s)) await a.enterBuilding(b); };
  const pick = async (s, o, inTown) => { const a = app(); if (inTown) { if (!await toTown(s)) return; } else if (a.mode !== 'world') await a.exitToWorld(); const ed = a.ed; if (ed.kind !== (inTown ? 'town' : 'world')) return; ed.select({ type: inTown ? 'obj' : 'marker', id: o.id }); a.animateCam(ed.view, { x: o.x, y: o.y, z: ed.view.cam.z }, 400); };

  // ---------------------------------------------------------------- taking people out
  // the relatives who live with them, or wait for a home with them, and are not on the list yet
  H.families = (w, s, rows) => {
    const L1 = H.list(w, s), all = L1.groups.flatMap((g) => g.rows).filter((r) => r.del && r.key), have = new Set(rows.map((r) => r.key)), G = MA.Kin.graph(w), out = [], todo = rows.filter((r) => r.key).map((r) => r.key), seen = new Set(todo);
    while (todo.length) { const n = G.nodes.get(todo.pop()); if (!n || n.leader) continue; for (const [q] of MA.Kin.of(G, n)) { if (seen.has(q.key) || q.leader || !(q.road && n.road ? q.home === n.home : q.s === n.s && q.rec.home && q.rec.home === n.rec.home)) continue; seen.add(q.key); todo.push(q.key); const r = all.find((x) => x.key === q.key); if (r && !have.has(q.key)) out.push(r); } } return out;
  };
  // Ctrl+Z brings them back, on the map or in the open settlement
  H.remove = (s, rows) => {
    const a = app(), w = world(), ls = rows.map((r) => r.del).filter(Boolean), EV = MA.Events, T0 = s.townId && w.towns[s.townId], open = (a.mode === 'town' || a.mode === 'interior') && a.townEd && a.townEd.town === T0; if (!ls.length) return 0;
    if (!open || ls.some((d) => d.party || (d.put && !d.inTown))) a.worldEd.checkpoint(); if (open) a.townEd.checkpoint(); const t = open || !T0 ? T0 : EV.own(w, s), out = (list, o) => { const i = list.indexOf(o); if (i >= 0) list.splice(i, 1); };
    const lonely = (fams) => fams.filter((f) => f.people.length); let camp = false; const pids = new Set(), left = new Set();
    for (const d of ls) {
      if (d.put) { if (d.inTown) t.objects = t.objects.filter((o) => o.id !== d.put); else w.markers = w.markers.filter((m) => m.id !== d.put); }
      if (d.room) { const b = t.objects.find((x) => x.id === d.room); if (b && !b.interior) { b.interior = U.deepClone(d.it); rooms.clear(); } if (b) for (const f of b.interior.floors) f.objects = f.objects.filter((o) => o.id !== d.id); }
      if (d.party) { const S = w.events, p = S.parties.find((q) => q.id === d.party); if (p) { for (const f of p.fams) f.people = f.people.filter((q) => q.uid !== d.uid); p.fams = lonely(p.fams); if (!p.fams.length) out(S.parties, p); } }
      else if (d.uid) { for (const q of s.newcomers || []) { for (const f of q.fams) f.people = f.people.filter((p) => p.uid !== d.uid); const n = q.fams.length; q.fams = lonely(q.fams); if (s.camp) s.camp.fams = Math.max(0, s.camp.fams - (n - q.fams.length)); } s.newcomers = (s.newcomers || []).filter((q) => q.fams.length); if (!s.newcomers.length) delete s.newcomers; camp = true; }
      if (d.pid && t && t.folk && t.folk.who[d.pid]) pids.add(d.pid);
    }
    if (pids.size) {
      for (const id of pids) { const p = t.folk.who[id], x = F.whereIs(t, p); if (x && x.o) out(x.fl.objects, x.o); for (const k of [p.home, p.work, p.runs]) if (k) left.add(k); MA.Kin.handOver(t, p); delete t.folk.who[id]; for (const b of t.objects) if (left.has(b.id) && b.owner === '' && !b.vacant) { b.vacant = 1; b.npcs = ''; b.description = `It stands empty. ${p.name} is gone.`; } }
      for (const p of Object.values(t.folk.who)) { if (pids.has(p.spouse)) delete p.spouse; if (p.parents) p.parents = p.parents.filter((q) => !pids.has(q)); }
    }
    if (camp && t && t.camp) { t.objects = t.objects.filter((o) => !(o.tent && o.camp)); if (EV.Town && s.newcomers) EV.Town.fit(w, s, t); } // a tent for each family that is left
    if (a.mode === 'interior' && open) a.intEd.history.clear(); const ed = a.ed; if (ed.sel && ed.getSel && !ed.getSel()) ed.sel = null; a.changed(); a.updateUndoButtons(); UI.refreshPanel(); a.requestRender(); a.requestOverlay(); return ls.length;
  };

  // ---------------------------------------------------------------- the window
  const STEP = 80; let by = 'who';
  H.open = (s) => {
    const w = world(); if (!w || !s || !dm()) return undefined; if (Y.time && Y.time.running) Y.time.pause(); const picked = new Set(); let L0 = H.list(w, s); const hours = Y.now(w), open = {}, shown = {}; let q = '', close = null;
    const heads = (rows) => rows.reduce((a, r) => a + r.n, 0), sum = (k) => { const g = L0.groups.find((x) => x.key === k); return g ? heads(g.rows) : 0; };
    const summary = () => { const people = sum('people') + sum('visitors') + sum('spawned'), parts = [some(people, 'person', 'people')]; if (sum('creatures')) parts.push(some(sum('creatures'), 'creature', 'creatures')); if (sum('armies')) parts.push(some(sum('armies'), 'soldier', 'soldiers')); if (sum('animals')) parts.push(some(sum('animals'), 'animal', 'animals')); return ' · ' + parts.join(', ') + (L0.away ? ` · ${some(L0.away, 'resident is', 'residents are')} away` : ''); };
    const sums = h('span', {}, summary()), bar = h('div', { class: 'hw-bar' }), list = h('div', { class: 'hw-list' }), find = h('input', { type: 'search', placeholder: 'Search by name, job or place', 'aria-label': 'Search' });
    const act = (r) => (r.key || r.go ? () => { if (r.key) { MA.People.open(r.key, 'day'); return; } close(null); Promise.resolve(r.go()).catch((e) => console.error(e)); } : null);
    const face = (r) => (r.icon ? MA.icon.svg(r.icon) : MA.Faces ? MA.Faces.pic(r.face) : MA.icon.svg(N.byIcon[r.face.type] ? r.face.type : 'meeple'));
    // the ticks: whoever is ticked can be taken out together
    const idOf = (r) => r.key || JSON.stringify([r.del.room, r.del.id, r.del.put, r.del.uid]), tick = (rows, label) => {
      const can = rows.filter((r) => r.del), n = can.filter((r) => picked.has(idOf(r))).length, box = h('input', { type: 'checkbox', checked: n > 0 && n === can.length, disabled: !can.length, 'aria-label': label }); box.indeterminate = n > 0 && n < can.length;
      box.addEventListener('change', () => { for (const r of can) if (box.checked) picked.add(idOf(r)); else picked.delete(idOf(r)); paint(); }); return h('label', { class: 'hw-tick', title: can.length ? label : 'Changed somewhere else, such as Leaders, War or Animals' }, box);
    };
    const chosenRows = () => L0.groups.flatMap((g) => g.rows).filter((r) => r.del && picked.has(idOf(r)));
    const takeOut = async () => {
      const rows = chosenRows(), kin = H.families(w, s, rows), n = heads(rows), one = rows.length === 1, who = rows[0].name;
      const go = await MA.dom.modal({ title: one ? `Remove ${who}?` : `Remove ${n} from ${s.name}?`, body: h('p', {}, `${one ? who + ' leaves' : 'They leave'} ${s.name}. You can bring them back with Ctrl+Z.${kin.length ? ` ${kin.length === 1 ? 'One relative' : kin.length + ' relatives'} living with them ${kin.length === 1 ? 'is' : 'are'} not ticked: ${kin.slice(0, 5).map((r) => r.name).join(', ')}${kin.length > 5 ? ' and others' : ''}.` : ''}`), buttons: [{ label: 'Cancel', value: null }, kin.length ? { label: 'Take the family too', value: 'all' } : null, { label: kin.length ? 'Only who I ticked' : 'Remove', primary: true, value: 'these' }].filter(Boolean) }); if (!go) return;
      const gone = go === 'all' ? rows.concat(kin) : rows, k = heads(gone); H.remove(s, gone); picked.clear(); L0 = H.list(w, s); sums.textContent = summary(); paint(); MA.dom.toast(`${gone.length === 1 ? gone[0].name : k} left ${s.name}. Ctrl+Z brings ${gone.length === 1 ? 'them' : 'them all'} back.`, 'info', 4000);
    };
    const paintBar = () => { const n = heads(chosenRows()); bar.replaceChildren(h('span', {}, n ? `${num(n)} ticked` : 'Tick anyone who should leave.'), ...(n ? [h('button', { type: 'button', class: 'btn', onclick: () => { picked.clear(); paint(); } }, 'Untick all'), h('button', { type: 'button', class: 'btn primary', onclick: takeOut }, `Remove from ${s.name}`)] : [])); };
    const row = (r) => { const f = act(r), where = [r.walks ? '' : r.place, r.doing && r.doing !== r.place ? r.doing : ''].filter(Boolean).join(': '); return h('div', { class: 'hw-line' }, tick([r], 'Remove ' + r.name), h(f ? 'button' : 'div', { type: f ? 'button' : null, class: 'hw-row', onclick: f }, h('span', { class: 'hw-face', html: face(r) }), h('span', {}, h('b', {}, r.name), r.sub ? h('small', {}, r.sub) : null), h('span', { class: 'hw-where' }, where))); };
    const paint = () => {
      const ok = (r) => !q || [r.name, r.sub, r.place || '', r.doing || ''].join(' ').toLowerCase().includes(q); let gs = L0.groups.map((g) => ({ key: g.key, name: g.name, rows: g.rows.filter(ok) }));
      if (by === 'where') { const m = new Map(); for (const g of gs) for (const r of g.rows) { const k = r.place || 'Somewhere in ' + s.name; if (!m.has(k)) m.set(k, []); m.get(k).push(r); } gs = [...m].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).map(([k, rows]) => ({ key: '@' + k, name: k, rows })); }
      gs = gs.filter((g) => g.rows.length); const out = [];
      for (const g of gs) {
        const shut = open[g.key] === false, most = shown[g.key] || STEP; out.push(h('div', { class: 'hw-top' }, tick(g.rows, 'Everyone under ' + g.name), h('button', { type: 'button', class: 'hw-head', 'aria-expanded': String(!shut), onclick: () => { open[g.key] = shut; paint(); } }, h('i', {}, shut ? '▸' : '▾'), h('span', {}, g.name), h('em', {}, num(heads(g.rows)))))); if (shut) continue;
        out.push(...g.rows.slice(0, most).map(row)); if (g.rows.length > most) out.push(h('button', { type: 'button', class: 'btn hw-more', onclick: () => { shown[g.key] = most + STEP * 2; paint(); } }, `Show more (${num(g.rows.length - most)} left)`));
      }
      if (!out.length) out.push(h('p', { class: 'hint hw-none' }, q ? 'Nobody here matches that.' : L0.note ? '' : `Nobody is in ${s.name} at the moment.`)); const top = list.scrollTop; list.replaceChildren(...out); list.scrollTop = top; paintBar();
    };
    find.addEventListener('input', () => { q = find.value.trim().toLowerCase(); paint(); }); find.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
    const how = h('select', { 'aria-label': 'Group by' }, h('option', { value: 'who', selected: by === 'who' }, 'Group by who they are'), h('option', { value: 'where', selected: by === 'where' }, 'Group by where they are')); how.addEventListener('change', () => { by = how.value; list.scrollTop = 0; paint(); });
    const body = h('div', { class: 'hw' }, h('p', { class: 'hw-sum' }, h('b', {}, `${MA.War.dayName(hours, w)}, ${Y.clock(hours)}`), sums), L0.note ? h('p', { class: 'hint' }, L0.note) : null, Y.world(w) || Y.view != null || L0.note ? null : h('p', { class: 'hint' }, 'Time has not started in this world yet, so this is how the first morning looks.'), h('div', { class: 'hw-tools' }, find, how), list, bar); paint();
    return MA.dom.modal({ title: `Who's here now: ${s.name}`, body, wide: true, buttons: [{ label: 'Close', primary: true, value: null }], onOpen: (box, done) => { close = done; } });
  };

  // ---------------------------------------------------------------- the amber question mark, and the button in the panel
  const chosen = () => { if (!dm()) return null; const ed = app().ed, o = ed && ed.kind === 'world' && ed.sel && ed.sel.type === 'settlement' && ed.getSel && ed.getSel(); return o || null; };
  const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, (...b) => base.apply(this, b), ...a); }; };
  wrap(MA.app, 'positionPopup', function (base, ...a) {
    base(...a); const pop = $('#popup'); if (!pop) return; const s = !pop.classList.contains('hidden') && chosen(), was = pop.querySelector('.hw-ask'); if (!s) { if (was) was.remove(); return; }
    if (!was) pop.appendChild(h('button', { type: 'button', class: 'hw-ask', title: "Who's here now?", 'aria-label': "Who's here now?", onclick: (e) => { e.stopPropagation(); const q = chosen(); if (q) H.open(q); } }, '?'));
  });
  wrap(UI, 'propsPanel', function (base, ed, ...a) {
    const el = base(ed, ...a); try { const box = ed && dm() && el.querySelector(':scope > .sf-sec'), s = box && (ed.kind === 'world' ? chosen() : ed.stl); if (s) box.children[0].after(UI.buttons([{ label: "Who's here now", icon: 'magnifying-glass', action: () => H.open(s) }])); } catch (e) { console.error(e); } return el;
  });

  const css = document.createElement('style'); css.textContent = `.hw-ask{position:absolute;top:-13px;right:-13px;width:28px;height:28px;padding:0;border-radius:50%;border:2px solid #fff3d6;background:radial-gradient(circle at 35% 30%,#ffc94d,#e08a00);color:#3b2106;font:700 17px/1 var(--title);cursor:pointer;box-shadow:0 2px 7px rgba(0,0,0,.5)}.hw-ask:hover{filter:brightness(1.1)}.hw-ask:focus-visible{outline:2px solid var(--sel);outline-offset:2px}
.hw-sum{margin:0 0 8px}.hw-tools{display:flex;gap:8px;margin-bottom:8px}.hw-tools input{flex:1;min-width:0}.hw-tools input,.hw-tools select{padding:6px 8px;border:1px solid #a88a50;border-radius:4px;background:#fffaf0;font:14px var(--serif);color:var(--ink)}
.hw-list{height:52vh;overflow:auto;border:1px solid #c9b07a;border-radius:4px;background:rgba(255,250,235,.5)}.hw-top{position:sticky;top:0;z-index:1;display:flex;border-bottom:1px solid #a88a50;background:#ead8ae}.hw-line{display:flex;border-bottom:1px solid rgba(168,138,80,.3)}.hw-tick{display:grid;place-items:center;flex:none;width:38px;cursor:pointer}.hw-tick input{width:17px;height:17px;margin:0;accent-color:#7a1f1f;cursor:pointer}.hw-tick input:disabled{opacity:.35;cursor:default}.hw-bar{display:flex;align-items:center;gap:8px;min-height:38px;margin-top:8px}.hw-bar span{flex:1}.hw-bar .btn{width:auto}.hw-head{display:flex;align-items:center;gap:8px;flex:1;min-width:0;padding:7px 10px 7px 0;border:0;background:none;font:700 13.5px/1.2 var(--title);color:#6b4e33;text-align:left;cursor:pointer}.hw-head i{font-style:normal;width:10px}.hw-head span{flex:1}.hw-head em{font:15px/1 var(--serif)}
.hw-row{display:grid;grid-template-columns:34px minmax(0,1fr) minmax(0,1.2fr);align-items:center;gap:10px;flex:1;min-width:0;padding:5px 10px 5px 0;border:0;background:none;color:var(--ink);text-align:left;font:14px/1.25 var(--serif)}button.hw-row{cursor:pointer}button.hw-row:hover{background:rgba(255,255,255,.6)}.hw-row b{display:block;font:16px/1.15 var(--hand)}.hw-row small{display:block;font-size:12.5px;color:var(--ink2)}.hw-where{color:var(--ink2);font-style:italic}
.hw-face{display:grid;place-items:center;width:32px;height:32px}.hw-face svg{width:26px;height:26px;fill:#4b2a14}.hw-face .face-pic{width:32px;height:32px;font-size:22px}.hw-more{display:block;margin:8px auto;width:auto}.hw-none{padding:24px;text-align:center}.hw-row:focus-visible,.hw-head:focus-visible{outline:2px solid var(--sel);outline-offset:-2px}@media(max-width:620px){.hw-row{grid-template-columns:34px 1fr}.hw-where{grid-column:2}.hw-tools{flex-direction:column}}`; document.head.appendChild(css);
})(window.MA);
