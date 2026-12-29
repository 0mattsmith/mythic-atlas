/* D&D Map Builder - royalty and leaders on screen: the left-toolbar tools, the leader panel in the sidebar, the
   lists on settlements and buildings, the Leaders book, crowns on the maps and in 3D. Rules and data: leaders.js. */
'use strict';
(function (MA) {
  const U = MA.util, L = MA.Leaders, UI = MA.ui, { h, $ } = MA.dom;
  const app = () => MA.app, world = () => MA.app && MA.app.world;
  const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, base, ...a); }; };
  const edit = (f) => { app().ed.checkpoint(); const r = f(); app().changed(); UI.refreshPanel(); return r; };
  const icon = (l) => (MA.NPC_ICONS[l.type] ? l.type : 'meeple');

  // ---------------------------------------------------------------- crowns and stars
  // a small crown (or a commander's star), centred on x, y
  const mark = (ctx, kind, x, y, size) => {
    if (!kind) return; const s = size / 2; ctx.save(); ctx.translate(x, y); ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.09; ctx.strokeStyle = '#2a1d10'; ctx.fillStyle = kind === 'dark' ? '#6d5a86' : '#e8b923'; ctx.beginPath();
    if (kind === 'star') for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? s * 0.45 : s; ctx.lineTo(Math.cos(a) * q, Math.sin(a) * q); }
    else for (const [px, py] of [[-1, -0.45], [-0.5, 0.1], [0, -0.85], [0.5, 0.1], [1, -0.45], [0.78, 0.7], [-0.78, 0.7]]) ctx.lineTo(px * s, py * s);
    ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
  };
  const markOf = (l) => (L.gone(l) ? '' : L.rank(l).mark);
  const best = (ls, ok) => ls.find((l) => L.visible(l) && !L.gone(l) && ok(L.rank(l)));

  // ---------------------------------------------------------------- the leader panel
  let shown = null; // { id or realm, ed, back }: a leader or realm opened from a list, shown in the sidebar instead of the selection
  // a ruler whose realm is only their own seat is naming it when a new name is typed, so the settlement, court and land come along
  L.nameRealm = (w, l, v) => {
    const k = (t) => String(t || '').trim().toLowerCase(), was = l && k(l.realm), seat = l && L.settlement(w, l); if (!was || !k(v) || L.rulerOf(w, l.realm) !== l || !MA.Booklet || !MA.Booklet.setRealm ) return false;
    if (!w.settlements.every((s) => k(s.owner) !== was || s === seat) || !w.markers.every((m) => m.type !== 'army' || k(m.faction) !== was || m.id === l.army)) return false;
    if (k(v) === was || !L.realmNames(w).some((n) => k(n) === k(v))) return !MA.Booklet.setRealm(w, l.realm, v);
    // a realm made in the Realm manager with nobody and nothing in it yet: they take it over, and it stays as it was made
    const st = w.war, to = st && st.realms[k(v)], from = st && st.realms[was]; if (!to || (from && from.keep) || w.settlements.some((s) => k(s.owner) === k(v)) || w.markers.some((m) => m.type === 'army' && k(m.faction) === k(v)) || L.list(w).some((x) => k(x.realm) === k(v))) return false;
    const lore = w.booklet && w.booklet.realms && w.booklet.realms[k(v)], rel = Object.entries(st.rel || {}).filter(([p]) => p.split('|').includes(k(v))), land = from && from.land; delete st.realms[k(v)]; if (MA.Booklet.setRealm(w, l.realm, to.name)) { st.realms[k(v)] = to; return false; }
    if (land && !to.land) to.land = land; w.war.realms[k(v)] = to; Object.assign(w.war.rel || {}, Object.fromEntries(rel)); if (lore) w.booklet.realms[k(v)] = lore; for (const m of w.markers) if (m.type === 'army' && k(m.faction) === k(v)) m.color = to.color; return true;
  };
  L.shownRealm = (ed) => { const w = world(); return (shown && shown.realm && shown.ed === ed && w && w.war && w.war.realms[shown.realm] && shown.realm) || ''; };
  L.openRealm = (name) => { const k = String(name || '').trim().toLowerCase(); if (!k || !MA.War) return; MA.War.realm(world(), name); shown = { realm: k, ed: app().ed, back: shown && shown.back }; L.hold(); UI.setTab('props'); $('#panel').scrollTop = 0; app().requestRender(); };
  L.shown = (ed) => (shown && shown.id && shown.ed === ed && L.get(world(), shown.id)) || null;
  // while a boundary shows, the settlement underneath is let go so their handles don't overlap. Back picks it up again.
  L.hold = () => { const e = app().ed; if (e.kind !== 'world' || !e.sel || !L.hasLand || !L.hasLand(e)) return; shown.back = e.sel; e.sel = null; app().requestRender(); };
  L.open = (l) => { shown = { id: l.id, ed: app().ed, back: shown && shown.back }; L.hold(); UI.setTab('props'); $('#panel').scrollTop = 0; };
  L.close = (drop) => { const s = shown; shown = null; if (s && s.back && !drop && s.ed === app().ed && !s.ed.sel) { s.ed.sel = s.back; if (!s.ed.getSel()) s.ed.sel = null; } UI.refreshPanel(); app().requestRender(); };
  const current = (ed) => {
    const w = world(); if (!w || ed.kind === 'cave' || ed.kind === 'battle') return null;
    if (L.shownRealm(ed)) return null; if (shown && shown.ed === ed) { const l = L.get(w, shown.id); if (l) return l; } shown = null;
    const o = ed.kind === 'interior' && ed.sel && ed.sel.type === 'obj' && ed.getSel(); return o && o.leaderId ? L.get(w, o.leaderId) : null;
  };
  const picker = (label, opts, value, onPick) => { const s = h('select', {}, opts.map(([k, t]) => h('option', { value: k, selected: String(k) === String(value) }, t))); s.addEventListener('change', () => onPick(s.value)); return h('label', { class: 'fld' }, h('span', {}, label), s); };
  const headOf = (l, sub) => h('div', { class: 'p-head' }, h('span', { class: 'p-ico' + (MA.Faces && MA.Faces.of(l) ? ' face-big' : ''), html: MA.Faces ? MA.Faces.pic(l, icon(l)) : MA.icon.svg(icon(l)) }), h('div', {}, h('div', { class: 'p-title' }, L.fullName(l)), h('div', { class: 'p-sub' }, sub)));

  // possible heirs: family first, with how they are related
  const heirs = (w, l) => { const kin = new Map(L.family(w, l).map(([x, k]) => [x, L.kinName(x, k)])); const all = L.list(w).filter((x) => x !== l && !L.gone(x)); return all.filter((x) => kin.has(x)).concat(all.filter((x) => !kin.has(x))).map((x) => [x.id, L.fullName(x) + (kin.has(x) ? ` (${kin.get(x).toLowerCase()})` : '')]); };
  const familySection = (l) => {
    const w = world(), kin = L.family(w, l).filter(([x]) => L.visible(x)), box = h('div', { class: 'ld-sec' }, h('div', { class: 'form-h' }, 'Family')); if (!kin.length) box.appendChild(h('p', { class: 'hint' }, 'No family yet.'));
    for (const [x, k] of kin) box.appendChild(h('div', { class: 'ld-kin' }, row(x, [L.kinName(x, k), l.heir === x.id ? 'heir' : '', x.fate].filter(Boolean).join(' · ')), k === 'sibling' ? null : h('button', { type: 'button', class: 'ld-cut', title: `${x.name} is not family`, 'aria-label': `Remove ${x.name} from the family`, onclick: () => edit(() => L.unlinkFamily(l, x)) }, '✕')));
    const near = new Set(kin.map(([x]) => x)), others = L.list(w).filter((x) => x !== l && !near.has(x) && L.visible(x)); const kind = h('select', { 'aria-label': 'Relation' }, [['spouse', 'Spouse'], ['child', 'Child'], ['parent', 'Parent']].map(([k, t]) => h('option', { value: k, selected: k === (l.spouse ? 'child' : 'spouse') }, t)));
    const who = h('select', { 'aria-label': 'Who' }, h('option', { value: '' }, 'Someone new'), others.map((x) => h('option', { value: x.id }, L.fullName(x))));
    box.appendChild(h('div', { class: 'ld-add' }, kind, who, h('button', { type: 'button', class: 'btn primary', onclick: () => { let no = ''; edit(() => { const x = L.get(w, who.value); if (x) no = L.linkFamily(w, l, x, kind.value); else if (!L.addFamily(w, l, kind.value)) no = l.name + ' already has two parents.'; }); if (no) MA.dom.toast(no); } }, 'Add'))); return box;
  };

  const FATES = ['Slain', 'Captured', 'Missing', 'In exile', 'Abdicated'];
  const panel = (ed, l) => {
    const w = world(), rank = L.rank(l), el = h('div', { class: 'ld-panel' }), seat = L.settlement(w, l), army = L.armyOf(w, l), liege = L.liegeOf(w, l); const heir = L.get(w, l.heir);
    if (shown) el.appendChild(h('button', { type: 'button', class: 'ld-back', onclick: () => L.close() }, '◂ Back'));
    el.appendChild(headOf(l, L.role(w, l)));
    el.appendChild(h('p', { class: 'ld-line' }, [liege ? 'Serves ' + L.fullName(liege) : L.rulerOf(w, l.realm) === l ? 'Rules ' + l.realm : '', 'Addressed as "' + rank.address + '"'].filter(Boolean).join(' · ')));
    if (l.fate) el.appendChild(h('p', { class: 'wo-now' }, l.fate));
    const titles = rank.titles.map((t, i) => [i, t.split('|').pop()]);
    const f = [{ k: 'rank', label: 'Rank', type: 'select', opts: L.rankOptions(l.rank), refresh: true, set: (x, v) => L.setRank(x, v) }];
    if (titles.length > 1) f.push({ k: 'form', label: 'Title', type: 'select', opts: titles, get: (x) => Math.min(x.form || 0, titles.length - 1), set: (x, v) => L.setForm(x, +v), refresh: true });
    f.push({ k: 'name', label: 'Name', refresh: true }, { k: 'title', label: 'Your own title (optional)', ph: 'e.g. Protector, Archduke, Sultana', refresh: true }, { k: 'type', label: 'Portrait', type: 'select', opts: MA.NPCS.selectOpts(), refresh: true }, { k: 'description', label: 'Description & personality', type: 'textarea', rows: 3 });
    el.appendChild(UI.form(l, f)); el.appendChild(UI.buttons([{ label: 'New name & personality', icon: 'perspective-dice-six-faces-random', action: () => edit(() => L.reroll(w, l)) }]));

    el.appendChild(h('div', { class: 'form-h' }, 'Realm & place'));
    const realm = h('input', { type: 'text', value: l.realm || '', placeholder: 'e.g. Kingdom of Valdren', list: 'ld-realms' }); realm.addEventListener('change', () => edit(() => { const v = realm.value.trim(); L.nameRealm(w, l, v); l.realm = v; }));
    const place = h('div', { class: 'form' }, h('label', { class: 'fld' }, h('span', {}, 'Realm'), realm), h('datalist', { id: 'ld-realms' }, L.realmNames(w).map((n) => h('option', { value: n }))));
    place.appendChild(picker('Lives in', [['', 'Nowhere in particular']].concat(w.settlements.slice().sort((a, b) => a.name.localeCompare(b.name)).map((s) => [s.id, s.name])), l.seat, (v) => edit(() => L.setSeat(w, l, v))));
    const homes = L.homesIn(w, seat); if (homes.length) place.appendChild(picker('Home', [['', 'No home chosen']].concat(homes.map((b) => [b.id, b.name || MA.BUILDINGS[b.type].name])), l.home || '', (v) => edit(() => { L.setHome(w, l, v); if (v && !l.home) MA.dom.toast('Not while they are away: ' + l.fate + '.'); })));
    else if (seat) place.appendChild(h('p', { class: 'hint' }, seat.townId ? 'No building here can be lived in yet. Add one in the town, such as a mansion or a fortress.' : seat.name + ' has no town plan yet. Once it does, they move into the most fitting building.'));
    const armies = w.markers.filter((m) => m.type === 'army'); if (armies.length) place.appendChild(picker('Commands an army', [['', 'None']].concat(armies.map((m) => [m.id, m.name])), l.army, (v) => edit(() => L.setArmy(w, l, v))));
    el.appendChild(place);
    const capital = L.capitalOf(w, l.realm); if (capital) place.appendChild(h('p', { class: 'hint' }, `The capital of ${l.realm} is ${capital.name}.`));
    const same = (a) => String(a || '').trim().toLowerCase() === String(l.realm || '').trim().toLowerCase();
    if (seat && l.realm && rank.rules && !same(seat.owner)) el.appendChild(UI.buttons([{ label: `Make ${seat.name} part of ${l.realm}`, icon: 'flying-flag', action: () => edit(() => { seat.owner = l.realm; if (MA.War) MA.War.realm(w, l.realm); }) }]));
    if (seat && l.realm && rank.rules && rank.of === 'realm' && capital !== seat) el.appendChild(UI.buttons([{ label: `Make ${seat.name} the capital`, icon: 'castle', action: () => edit(() => L.setCapital(w, seat, l.realm)) }]));

    const land = L.landSection && L.landSection(ed, l); if (land) el.appendChild(land);
    el.appendChild(familySection(l));

    el.appendChild(h('div', { class: 'form-h' }, 'Succession & fate'));
    const kin = h('div', { class: 'form' }); if (rank.rules) kin.appendChild(picker('Heir', [['', 'None named']].concat(heirs(w, l)), l.heir, (v) => edit(() => { l.heir = v; })));
    kin.appendChild(picker('Fate', [['', 'Alive and in power']].concat(FATES.map((x) => [x, x]), l.fate && !FATES.includes(l.fate) ? [[l.fate, l.fate]] : []), l.fate || '', (v) => edit(() => { if (v) l.fate = v; else delete l.fate; L.sync(w); L.findHome(w, l); }))); el.appendChild(kin);
    if (rank.rules && heir) el.appendChild(UI.buttons([{ label: `${L.gone(l) ? 'Crown' : 'Step down for'} ${heir.name}`, icon: 'queen-crown', action: () => { const n = edit(() => L.succeed(w, l)); if (n) { MA.dom.toast(L.fullName(n) + ' now rules.'); L.open(n); } } }]));

    if (MA.Species) { MA.Species.injectCss(); el.appendChild(MA.Species.npcSection(ed, l)); }
    if (MA.Known) el.appendChild(MA.Known.ticks(l));
    el.appendChild(h('div', { class: 'form-h' }, 'For the DM'));
    if (app().dmMode) el.appendChild(UI.form(l, [{ k: 'notes', label: 'Motives & secrets', type: 'textarea', rows: 4 }]));
    el.appendChild(UI.form(l, [{ k: 'hidden', label: 'Hidden from players (DM view only)', type: 'checkbox' }]));
    el.appendChild(UI.buttons([l.home ? { label: 'Go to their home', icon: 'wooden-door', action: () => goHome(l) } : null, seat || army ? { label: 'Show on the map', icon: 'treasure-map', action: () => showOnMap(l) } : null]));
    el.appendChild(UI.buttons([{ label: 'Delete leader', danger: true, icon: 'trash-can', action: () => drop(l) }]));
    return el;
  };

  // ---------------------------------------------------------------- going to a leader
  const toWorld = L.toWorld = async () => { const a = app(); if (a.mode === 'interior') await a.exitToTown(); if (a.mode !== 'world') await a.exitToWorld(); };
  const showOnMap = L.showOnMap = async (l) => { const w = world(), a = app(); const m = L.armyOf(w, l), s = L.settlement(w, l); if (!m && !s) return; await toWorld(); a.worldEd.flyTo(m || s, m ? 'marker' : 'settlement'); L.open(l); };
  const goHome = async (l) => {
    const w = world(), a = app(), s = L.settlement(w, l), b = L.building(w, l); if (!s || !b) return; if (a.mode === 'interior' && a.intEd.b.id !== b.id) await a.exitToTown(); if (a.mode !== 'interior') { if (a.mode !== 'town' || a.townEd.stl.id !== s.id) { await toWorld(); await a.enterTown(s); } await a.enterBuilding(b); }
    const t = L.token(w, l); if (!t || a.mode !== 'interior') return; a.intEd.setFloor(b.interior.floors.indexOf(t.fl)); a.intEd.select({ type: 'obj', id: t.o.id });
  };
  L.goTo = (l) => (l.home ? goHome(l) : l.seat || l.army ? showOnMap(l) : L.open(l));
  // for the Ctrl+K search: leaders who are not already found as a character in a building
  L.searchItems = () => { const w = world(); return L.list(w).filter((l) => !l.home && L.visible(l)).map((l) => ({ kind: 'Leader', label: L.fullName(l), sub: L.role(w, l), icon: icon(l), go: () => L.goTo(l) })); };

  // ---------------------------------------------------------------- lists on settlements, towns and buildings
  const drop = (l) => { const n = L.fullName(l); edit(() => { L.remove(world(), l); shown = null; const q = app().ed; if (q.sel && !q.getSel()) q.sel = null; }); MA.dom.toast(n + ' deleted. Press Ctrl+Z to undo.'); };
  // a leader in the list of a settlement or building, with an X that deletes them
  const cutRow = (l, note) => h('div', { class: 'ld-kin' }, row(l, note), h('button', { type: 'button', class: 'ld-cut', title: `Delete ${l.name}`, 'aria-label': `Delete ${L.fullName(l)}`, onclick: () => drop(l) }, '✕'));
  const row = L.row = (l, note) => h('button', { type: 'button', class: 'ld-row' + (L.gone(l) ? ' gone' : ''), onclick: () => L.open(l), html: (MA.Faces ? MA.Faces.pic(l, icon(l)) : MA.icon.svg(icon(l))) + `<span><b>${U.esc(L.fullName(l))}</b><small>${U.esc(note)}</small></span>` + (l.hidden ? MA.icon.svg('hidden', 'ld-hid') : '') });
  const adder = L.adder = (start, onAdd) => {
    const sel = h('select', { 'aria-label': 'Rank' }, L.rankOptions().map((g) => h('optgroup', { label: g.group }, g.items.map(([k, t]) => h('option', { value: k, selected: k === start }, t)))));
    return h('div', { class: 'ld-add' }, sel, h('button', { type: 'button', class: 'btn primary', onclick: () => onAdd(sel.value) }, 'Add'));
  };
  const START = { village: 'elder', hamlet: 'elder', farming: 'elder', town: 'mayor', market_town: 'mayor', port: 'mayor', mining: 'mayor', elven: 'elf_ruler', dwarven: 'dwarf_ruler', castle: 'lord', frontier_fort: 'commander', pirate_cove: 'pirate_king', monastery: 'high_priest', wizard_enclave: 'archmage' };
  const add = (rank, opts) => { const w = world(); const l = edit(() => L.create(w, rank, opts)); L.open(l); return l; };
  const settlementSection = (s) => {
    const w = world(), ls = L.seatedAt(w, s).filter(L.visible); const box = h('div', { class: 'ld-sec' }, h('div', { class: 'form-h' }, 'Rulers & leaders'), L.isCapital(s) ? h('p', { class: 'ld-line' }, 'Capital of ' + s.owner) : null, L.landLine && L.landLine(w, s) ? h('p', { class: 'ld-line' }, L.landLine(w, s)) : null);
    for (const l of ls) box.appendChild(cutRow(l, l.fate || L.role(w, l))); if (!ls.length) box.appendChild(h('p', { class: 'hint' }, 'Nobody rules here yet.'));
    box.appendChild(adder(ls.length ? 'guard_captain' : START[s.type] || 'king', (k) => add(k, { seat: s }))); box.appendChild(UI.buttons([{ label: 'Create a whole court…', icon: 'throne-king', action: () => courtDialog(s) }])); return box;
  };
  const buildingSection = (s, b) => {
    const w = world(), ls = L.livingIn(w, s, b).filter(L.visible); const box = h('div', { class: 'ld-sec' }, h('div', { class: 'form-h' }, 'Leaders who live here')); for (const l of ls) box.appendChild(cutRow(l, L.role(w, l)));
    const rest = L.seatedAt(w, s).filter((l) => l.home !== b.id && !l.fate && L.visible(l)); if (rest.length) box.appendChild(picker('Move someone in', [['', 'Choose…']].concat(rest.map((l) => [l.id, L.fullName(l)])), '', (v) => { if (v) edit(() => L.setHome(w, L.get(w, v), b.id)); }));
    const fit = Object.keys(L.RANKS).find((k) => L.RANKS[k].homes[0] === b.type); box.appendChild(adder({ fortress: 'king', barracks: 'general', temple: 'high_priest', magic_academy: 'archmage', wizard_tower: 'court_mage' }[b.type] || fit || 'lord', (k) => add(k, { seat: s, home: b.id }))); return box;
  };
  const courtDialog = async (s) => {
    const guess = { elven: 'elves', dwarven: 'dwarves' }[s.type] || (['village', 'hamlet', 'farming', 'town', 'market_town', 'mining', 'port'].includes(s.type) ? 'town' : 'kingdom');
    const body = h('div', {}, h('p', {}, 'Who holds power in ' + s.name + '?'), h('div', { class: 'ld-courts' }, Object.entries(L.COURTS).map(([k, [name, ranks]]) => [k, [name, ranks.filter(L.hasRank)]]).filter(([, [, ranks]]) => ranks.length).map(([k, [name, ranks]]) => h('label', { class: 'ld-court' }, h('input', { type: 'radio', name: 'ld-court', value: k, checked: k === guess }), h('span', {}, h('b', {}, name), h('small', {}, ranks.map((q) => L.RANKS[q].label).join(', ')))))), h('p', { class: 'hint' }, 'You can change, move or delete everyone afterwards. Ctrl+Z undoes it.'));
    const k = await MA.dom.modal({ title: 'Create a court', body, buttons: [{ label: 'Cancel', value: null }, { label: 'Create', primary: true, value: (box) => (box.querySelector('input:checked') || {}).value }] }); if (!k) return;
    const made = edit(() => L.createCourt(world(), s, k)); MA.dom.toast(`${made.length} leaders now live in ${s.name}, led by ${L.fullName(made[0])}.`, 'info', 4000);
  };

  // ---------------------------------------------------------------- the Leaders book: everyone in this world, by realm
  L.book = () => {
    const w = world(); if (!w) return; let close = () => {}; const body = h('div', { class: 'ld-book' }); const groups = new Map();
    for (const l of L.list(w).filter(L.visible)) { const k = String(l.realm || '').trim().toLowerCase(); if (!groups.has(k)) groups.set(k, { name: l.realm || 'No realm', ls: [] }); groups.get(k).ls.push(l); }
    if (!groups.size) body.appendChild(h('p', {}, 'No royalty or leaders in this world yet. Choose a settlement below, or pick a rank from "Royalty" or "Military" in the left toolbar and click a settlement or an army.'));
    for (const g of groups.values()) { const cap = L.capitalOf(w, g.name); body.appendChild(h('h3', {}, g.name + (cap ? ' · capital ' + cap.name : ''))); for (const l of g.ls.sort((a, b) => L.gone(a) - L.gone(b) || L.rank(b).tier - L.rank(a).tier)) { const s = L.settlement(w, l), m = L.armyOf(w, l); const b = row(l, [L.role(w, l), l.fate, s && !L.role(w, l).endsWith(s.name) ? 'lives in ' + s.name : '', m ? 'leads ' + m.name : ''].filter(Boolean).join(' · ')); b.addEventListener('click', () => close()); body.appendChild(b); } }
    if (w.settlements.length) {
      const sel = h('select', { 'aria-label': 'Settlement' }, w.settlements.slice().sort((a, b) => a.name.localeCompare(b.name)).map((s) => h('option', { value: s.id }, s.name))); const chosen = () => w.settlements.find((s) => s.id === sel.value);
      body.appendChild(h('div', { class: 'ld-new' }, h('h3', {}, 'Add to'), sel, adder('king', (k) => { close(); add(k, { seat: chosen() }); }), h('button', { type: 'button', class: 'btn', onclick: () => { close(); courtDialog(chosen()); } }, 'Create a whole court…')));
    } else body.appendChild(h('p', { class: 'hint' }, 'Place a settlement first, so they have somewhere to live.'));
    MA.dom.modal({ title: 'Royalty & leaders of ' + w.name, body, wide: true, buttons: [{ label: 'Close', value: null, primary: true }], onOpen: (box, c) => { close = () => c(null); } });
  };

  // ---------------------------------------------------------------- hooks: panels
  wrap(UI, 'propsPanel', function (base, ed) {
    const k = ed && L.shownRealm(ed); if (k) return L.realmPanel(ed, k); const l = ed && current(ed); if (l) return panel(ed, l); const el = base.call(this, ed); const w = world(); if (!w || !ed) return el;
    const o = ed.sel && ed.getSel(); let box = null;
    if (ed.kind === 'world' && o && ed.sel.type === 'settlement') box = settlementSection(o); else if (ed.kind === 'town' && !o) box = settlementSection(ed.stl); else if (ed.kind === 'town' && ed.sel.type === 'obj' && o.kind === 'building' && !(MA.NO_INTERIOR || []).includes(o.type)) box = buildingSection(ed.stl, o); else if (ed.kind === 'interior' && !o) box = buildingSection(ed.stl, ed.b);
    if (box) { const first = el.querySelector('.form'); if (first && ed.sel) first.before(box); else if (first) first.after(box); else el.appendChild(box); } return el;
  });

  // ---------------------------------------------------------------- hooks: tools in the left toolbar
  const TOOL = 'leader:';
  const sections = (hint) => { const g = {}; for (const k in L.RANKS) { const r = L.RANKS[k]; if (L.hasRank(k)) (g[r.group] = g[r.group] || []).push({ id: TOOL + k, label: r.label, icon: r.mark === 'crown' && r.icons.length > 2 ? r.icons[1] : r.icons[0], draggable: true, hint }); } return Object.entries(g).map(([title, items]) => ({ title, items })); };
  const place = (ed, tool, wx, wy) => {
    const w = world(), rank = tool.slice(TOOL.length), a = app(); let opts = null, miss = '';
    if (ed.kind === 'world') {
      const hit = ed.hitTest(wx, wy), o = hit && ed.getSel(hit); miss = 'Click a settlement or an army for them to lead.';
      if (hit && hit.type === 'settlement') opts = { seat: o }; else if (hit && hit.type === 'marker' && o.type === 'army') opts = { army: o };
    } else if (ed.kind === 'town') { const hit = ed.hitTest(wx, wy), o = hit && ed.getSel(hit); miss = 'Click the building they should live in.'; if (o && o.kind === 'building' && !(MA.NO_INTERIOR || []).includes(o.type)) opts = { seat: ed.stl, home: o.id }; }
    else if (ed.kind === 'interior') { const s = ed.scene; if (wx < 0 || wy < 0 || wx > s.W || wy > s.H) return; opts = { seat: ed.stl, home: ed.b.id, at: { floor: ed.floor, x: wx, y: wy } }; }
    if (!opts) { if (miss) MA.dom.toast(miss); return; }
    ed.checkpoint(); const at = opts.at; if (at) opts.home = null; const l = L.create(w, rank, opts); if (at) L.setHome(w, l, ed.b.id, at); a.changed(); a.setTool('select');
    const spot = at && L.token(w, l); if (spot) ed.select({ type: 'obj', id: spot.o.id }); else L.open(l);
    MA.dom.toast(`${L.fullName(l)}, ${L.role(w, l)}.`, 'info', 3500);
  };
  const HINT = { world: 'Click a settlement for them to live in, or an army for them to command.', town: 'Click the building they should live in.', interior: 'Click where they should stand.' };
  // Town and interior editors both get the drawing, undo and tool hooks; caves have no leaders.
  const P = { world: MA.WorldEditor.prototype, town: MA.TownEditor.prototype, interior: MA.InteriorEditor.prototype };
  for (const k in P) {
    wrap(P[k], 'toolSections', function (base) { const s = base.call(this); const at = k === 'world' ? s.findIndex((x) => x.title === 'Settlements') + 1 : k === 'interior' ? 1 : s.length; s.splice(at, 0, ...sections(HINT[k])); return s; });
    wrap(P[k], 'pointerDown', function (base, e, wx, wy, sx, sy) { if (e.button === 0 && this.tool.startsWith(TOOL)) { this.downAt = [sx, sy]; this.moved = false; place(this, this.tool, wx, wy); return; } return base.call(this, e, wx, wy, sx, sy); });
    wrap(P[k], 'dropItem', function (base, id, wx, wy) { if (id.startsWith(TOOL)) { place(this, id, wx, wy); return; } return base.call(this, id, wx, wy); });
    wrap(P[k], 'select', function (base, sel) { shown = null; return base.call(this, sel); });
    wrap(P[k], 'setTool', function (base, t) { shown = null; return base.call(this, t); });
    wrap(P[k], 'keyDown', function (base, e) { if (e.key === 'Escape' && shown) { L.close(); return true; } return base.call(this, e); });
    // undo covers the leaders as well
    wrap(P[k], 'snap', function (base) { const s = base.call(this), seat = k !== 'world' && this.stl, add = ',"leaders":' + JSON.stringify((this.world || {}).leaders || null) + (seat ? ',"seat":' + JSON.stringify([seat.owner, seat.capital].map((q) => (q === undefined ? null : q))) : '') + '}'; if (typeof s === 'string') return s.slice(0, -1) + add; s.vec = s.vec.slice(0, -1) + add; return s; });
    wrap(P[k], 'restore', function (base, s) {
      const text = typeof s === 'string'; const v = JSON.parse(text ? s : s.vec), w = this.world; let leaders; if ('seat' in v) { if (this.stl) ['owner', 'capital'].forEach((q, i) => { if (v.seat[i] == null) delete this.stl[q]; else this.stl[q] = v.seat[i]; }); delete v.seat; if (text) s = JSON.stringify(v); } if ('leaders' in v) { leaders = v.leaders; delete v.leaders; if (text) s = JSON.stringify(v); }
      if (leaders !== undefined) { if (leaders) w.leaders = leaders; else delete w.leaders; } L.busy = true; try { base.call(this, s); } finally { L.busy = false; } L.relink(w); if (this.sel && !this.getSel()) this.sel = null; UI.refreshPanel(); this.app.requestRender();
    });
  }
  // a copy of a leader's character is an ordinary character
  wrap(P.interior, 'duplicateSel', function (base) { const o = this.getSel(), was = o && o.leaderId; base.call(this); const c = this.getSel(); if (was && c && c !== o) { delete c.leaderId; UI.refreshPanel(); } });

  // ---------------------------------------------------------------- hooks: drawing
  // a crown on the seat of whoever rules there
  wrap(P.world, 'drawSettlement', function (base, ctx, s, ...rest) {
    base.call(this, ctx, s, ...rest); const w = this.world; if (!w.leaders) return; const l = best(L.seatedAt(w, s), (r) => r.mark === 'crown' || r.mark === 'dark'); if (!l) return;
    const z = rest[1], size = this.stlSize(s) / z; mark(ctx, markOf(l), s.x - size * 0.4, s.y - size * 0.48, Math.max(size * 0.46, 11 / z));
  });
  // a click on that crown opens the leader
  wrap(P.world, 'pointerUp', function (base, e, wx, wy) {
    const s = !this.moved && this.tool === 'select' && this.drag && this.drag.kind !== 'pan' && this.sel && this.sel.type === 'settlement' && this.getSel(); const r = base.call(this, e, wx, wy); if (!s || !this.world.leaders || e.shiftKey || (this.multiList && this.multiList())) return r;
    const l = best(L.seatedAt(this.world, s), (q) => q.mark === 'crown' || q.mark === 'dark'); if (!l) return r; const z = this.view.cam.z, size = this.stlSize(s) / z; if (Math.hypot(wx - s.x + size * 0.4, wy - s.y + size * 0.48) < Math.max(size * 0.46, 11 / z) * 0.6) L.open(l); return r;
  });
  if (MA.WorldExtras) wrap(MA.WorldExtras, 'drawMarker', function (base, ctx, m, th, z, ed, exporting) {
    const r = base.call(this, ctx, m, th, z, ed, exporting); if (m.type !== 'army' || !ed.world.leaders || (MA.WarUI && MA.WarUI.running && !MA.WarUI.overlay && !exporting)) return r;
    const l = best(L.list(ed.world).filter((x) => x.army === m.id), (q) => q.mark); if (!l) return r; const s = MA.WorldExtras.armySize(m, z);
    const d = MA.WarUI && MA.WarUI.armyShift ? MA.WarUI.armyShift(m, z) : null; mark(ctx, markOf(l), m.x + (d ? d[0] : 0), m.y - s * 1.62 + (d ? d[1] : 0), s * 0.42); return r;
  });
  wrap(P.town, 'drawObject', function (base, ctx, o, z, opts) {
    base.call(this, ctx, o, z, opts); if (o.kind !== 'building' || !this.world.leaders) return; const l = best(L.livingIn(this.world, this.stl, o), (r) => r.mark); if (!l) return;
    const y = o.y - Math.max(9, 17 / z); mark(ctx, markOf(l), o.x, y, Math.max(9, 18 / z)); if (z > 1.4) MA.draw.text(ctx, L.fullName(l), o.x, y - Math.max(9, 17 / z), { size: Math.max(5, 12 / z), font: 'MedievalSharp', color: '#2a1d10', halo: 'rgba(250,243,225,0.9)' });
  });
  wrap(MA.NPCS, 'drawToken', function (base, ctx, o, z, opts) { base.call(this, ctx, o, z, opts); const l = o.leaderId && L.get(world(), o.leaderId); if (l) mark(ctx, markOf(l), o.x, o.y - o.w * 0.66, o.w * 0.5); });

  // ---------------------------------------------------------------- hooks: 3D. Crowned heads wear a crown.
  if (MA.Species && MA.Species.dress3D) {
    wrap(MA.Species, 'lookFor', function (base, o) { const look = base.call(this, o), l = o && o.leaderId && L.get(world(), o.leaderId); const m = l && markOf(l); if (m !== 'crown' && m !== 'dark') return look; return Object.assign({}, look || Object.assign({}, this.LOOK0, m === 'dark' ? { skin: '#9fae98', eyes: '#58e08a' } : { skin: '#f6c09c' }), { crown: m, headwear: false }); });
    wrap(MA.Species, 'dress3D', function (base, THREE, root, look) { base.call(this, THREE, root, look); if (THREE && root && look && look.crown) crown3D(THREE, root, look.crown); });
  }
  const crown3D = (THREE, root, kind) => {
    const bone = root.getObjectByName('head'); let head = null; root.traverse((o) => { if (!head && /_Head(_Hooded)?$/.test(o.name)) head = o; }); if (!bone || !head) return;
    root.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), box = new THREE.Box3(), v = new THREE.Vector3();
    head.traverse((m) => { const p = m.isMesh && m.geometry.attributes.position; if (!p) return; for (let i = 0; i < p.count; i += 3) { m.getVertexPosition(i, v); box.expandByPoint(v.applyMatrix4(m.matrixWorld).applyMatrix4(inv)); } }); if (box.isEmpty()) return;
    const W = box.max.x - box.min.x, D = box.max.z - box.min.z, rad = Math.max(W, D) * 0.4, tall = rad * 0.42; const g = new THREE.Group(); g.userData.spPart = true;
    const metal = new THREE.MeshLambertMaterial({ color: kind === 'dark' ? '#4a3d5e' : '#e8b923', emissive: kind === 'dark' ? '#1c1030' : '#5a3c00', side: THREE.DoubleSide }), gem = new THREE.MeshLambertMaterial({ color: kind === 'dark' ? '#58e08a' : '#b5222a', emissive: kind === 'dark' ? '#1f7a44' : '#4a0a0e' });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(rad * 1.04, rad, tall, 24, 1, true), metal); g.add(band);
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, x = Math.sin(a) * rad * 1.03, z = Math.cos(a) * rad * 1.03; const p = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.24, tall * 1.1, 4), metal); p.position.set(x, tall * 0.95, z); g.add(p); if (i % 2 === 0) { const q = new THREE.Mesh(new THREE.SphereGeometry(rad * 0.11, 8, 6), gem); q.position.set(x, 0, z); g.add(q); } }
    g.position.set((box.min.x + box.max.x) / 2, box.max.y - tall * 0.15, (box.min.z + box.max.z) / 2); g.traverse((o) => { o.castShadow = true; }); root.add(g); g.updateMatrixWorld(true); bone.attach(g);
  };

  // ---------------------------------------------------------------- hooks: right-click menu
  if (MA.Menu) wrap(MA.Menu, 'objectItems', function (base, ed, type, o, locked) {
    const items = base.call(this, ed, type, o, locked); const w = world(); let ls = null, make = null;
    if (ed.kind === 'world' && type === 'settlement') { ls = L.seatedAt(w, o); make = (k) => add(k, { seat: o }); } else if (ed.kind === 'world' && type === 'marker' && o.type === 'army') { ls = L.list(w).filter((l) => l.army === o.id); make = (k) => add(k, { army: o }); } else if (ed.kind === 'town' && o.kind === 'building' && !(MA.NO_INTERIOR || []).includes(o.type)) { ls = L.livingIn(w, ed.stl, o); make = (k) => add(k, { seat: ed.stl, home: o.id }); }
    if (!ls) return items; const sub = ls.filter(L.visible).map((l) => ({ label: L.fullName(l), icon: icon(l), action: () => L.open(l) })); if (sub.length) sub.push('sep');
    for (const g of L.rankOptions()) sub.push({ label: 'Add: ' + g.group, icon: L.RANKS[g.items[0][0]].icons[0], sub: g.items.map(([k, t]) => ({ label: t, icon: L.RANKS[k].icons[0], action: () => make(k) })) });
    const at = items.indexOf('sep'); items.splice(at < 0 ? 1 : at, 0, { label: 'Royalty & leaders', icon: 'queen-crown', sub }); return items;
  });

  // ---------------------------------------------------------------- hooks: the app and the realms panel
  const boot = () => {
    const a = app(); if (!a) return;
    wrap(a, 'changed', function (base, rect) { L.sync(this.world); return base.call(this, rect); });
    wrap(a, 'setWorld', function (base, w) { shown = null; return base.call(this, w); });
    wrap(a, 'enterTown', async function (base, s) {
      await base.call(this, s); const w = this.world; if (this.mode !== 'town' || !this.townEd.stl || this.townEd.stl.id !== s.id || !w.leaders) return; L.tidyTown(w, s);
      const moved = L.seatedAt(w, s).filter((l) => L.findHome(w, l)); if (!moved.length) return; this.changed(); UI.refreshPanel(); MA.dom.toast(moved.length === 1 ? `${L.fullName(moved[0])} has moved into ${L.building(w, moved[0]).name || 'a building here'}.` : `${moved.length} leaders have moved into buildings here.`, 'info', 4000);
    });
    wrap(a, 'hoverTip', function (base, s, x, y) {
      base.call(this, s, x, y); const tip = $('#hovertip'); if (!s || !tip || tip.classList.contains('hidden') || !this.world.leaders || tip.querySelector('.ht-leader')) return; const l = best(L.seatedAt(this.world, s), (r) => r.rules); if (!l) return;
      tip.querySelector('.ht-head').after(h('div', { class: 'ht-leader', html: MA.icon.svg(icon(l)) + `<span>${U.esc(L.fullName(l))}</span>` })); tip._size = [tip.offsetWidth, tip.offsetHeight];
    });
    if (MA.WarUI) wrap(MA.WarUI, 'refresh', function (base, force) { base.call(this, force); const w = world(); if (!w || !w.leaders || !this.panel) return; for (const n of this.panel.querySelectorAll('.wp-realm .wp-name')) { const box = n.closest('.wp-realm'); if (box.querySelector('.ld-ruler')) continue; const l = L.rulerOf(w, n.textContent); if (l && L.visible(l)) box.querySelector('.wp-sub').after(h('button', { type: 'button', class: 'ld-ruler', onclick: () => L.open(l) }, 'Ruled by ' + L.fullName(l))); } });
    const ref = $('#btn-species') || $('#btn-explore'); if (ref && !$('#btn-leaders')) ref.after(h('button', { id: 'btn-leaders', class: 'tb sp-tb', title: 'Royalty and leaders: the kings, queens, generals and courts of your world', html: MA.icon.svg('queen-crown') + '<span>Leaders</span>', onclick: L.book }));
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(window.MA);
