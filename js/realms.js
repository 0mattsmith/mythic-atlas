/* D&D Map Builder - the Realm manager ("Realms" in the top bar): every realm in the world, and the panel to build one.
   A realm is still the text in a settlement's owner, an army's faction and a leader's realm, with its record at
   world.war.realms[key] (war-sim.js). A record with keep: true, or with land, is a realm by itself: it stays without a
   ruler, settlement or army until it is deleted here. Its lore is the same text as its page in the booklet. */
'use strict';
(function (MA) {
  const L = MA.Leaders, W = MA.War, B = MA.Booklet, UI = MA.ui, { h, $ } = MA.dom;
  const app = () => MA.app, world = () => MA.app && MA.app.world, key = W.keyOf;
  const R = MA.Realms = {}; const COLORS = ['#8b1a1a', '#2f5f9a', '#3f7a4a', '#6a3a7a', '#a8641a', '#1f7a7a', '#9a2f6a', '#5a6a2a', '#c09a2a', '#3a3f4a'];
  const names = (a, b) => a.name.localeCompare(b.name), seen = (o) => !o.hidden || app().dmMode, many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
  const edit = (f) => { app().ed.checkpoint(); const r = f(); app().changed(); UI.refreshPanel(); app().requestRender(); if (MA.WarUI) MA.WarUI.refresh(true); return r; };

  // ---------------------------------------------------------------- changing realms
  R.taken = (w, name) => L.realmNames(w).some((n) => key(n) === key(name));
  R.create = (w, name, color) => { const r = W.realm(w, name); r.keep = true; r.color = color || COLORS[Object.keys(w.war.realms).length % COLORS.length]; return r; };
  // gives a settlement to a realm. A ruler who holds nothing else comes along when the realm is still empty
  R.join = (w, s, name) => {
    const k = key(name), r = W.realm(w, name), l = s.owner && L.rulerOf(w, s.owner); if (key(s.owner) === k) return; if (l && l.seat === s.id) L.nameRealm(w, l, r.name);
    s.owner = r.name; if (key(s.capital) !== k) delete s.capital; const d = w.war.realms[k].land; if (d && !d.follow) L.Land.addTown(d, s);
  };
  R.leave = (w, s) => { const d = (w.war.realms[key(s.owner)] || {}).land; delete s.owner; delete s.capital; if (d && !d.follow) L.Land.dropTown(d, s); };
  R.remove = (w, k) => {
    const st = W.state(w); for (const s of w.settlements) { if (key(s.owner) === k) delete s.owner; if (key(s.capital) === k) delete s.capital; } for (const m of w.markers) if (m.type === 'army' && key(m.faction) === k) m.faction = ''; for (const l of L.list(w)) if (key(l.realm) === k) l.realm = '';
    delete st.realms[k]; for (const p in st.rel) if (p.split('|').includes(k)) delete st.rel[p]; for (const q in st.realms) if (st.realms[q].outlaws) st.realms[q].outlaws = st.realms[q].outlaws.filter((x) => x !== k); if (w.booklet && w.booklet.realms) delete w.booklet.realms[k]; W.forget();
  };

  // ---------------------------------------------------------------- the panel of one realm, in the sidebar
  const pick = (label, opts, value, on) => { const s = h('select', {}, opts.map(([k, t]) => h('option', { value: k, selected: k === value }, t))); s.addEventListener('change', () => on(s.value)); return h('label', { class: 'fld' }, h('span', {}, label), s); };
  const cut = (text, title, on) => h('div', { class: 'ld-town' }, h('span', {}, text), h('button', { type: 'button', class: 'ld-cut', title, 'aria-label': title, onclick: on }, '✕'));
  L.realmPanel = (ed, k) => {
    const w = world(), e = W.realms(w)[k] || { r: w.war.realms[k], towns: [], armies: [] }, r = e.r, name = r.name, own = (f) => edit(() => { r.keep = true; return f(); });
    const towns = e.towns.filter(seen).sort(names), armies = e.armies.filter(seen).sort(names), court = L.list(w).filter((l) => key(l.realm) === k && L.visible(l)).sort((a, b) => L.gone(a) - L.gone(b) || L.rank(b).tier - L.rank(a).tier), cap = L.capitalOf(w, name), ruler = L.rulerOf(w, name);
    const el = h('div', { class: 'ld-panel' }, h('button', { type: 'button', class: 'ld-back', onclick: () => L.close() }, '◂ Back'), h('div', { class: 'p-head' }, h('span', { class: 'p-ico', html: MA.icon.svg('flying-flag') }), h('div', {}, h('div', { class: 'p-title' }, name), h('div', { class: 'p-sub' }, 'Realm'))));
    const title = h('input', { type: 'text', value: name }); title.addEventListener('change', () => { const v = title.value.trim(); if (v === name) return; let no = ''; if (!v || (key(v) !== k && R.taken(w, v))) no = v ? `There is already a realm called ${v}.` : 'A realm needs a name.'; if (no) { MA.dom.toast(no, 'error'); title.value = name; return; } own(() => { B.setRealm(w, name, v); L.openRealm(v); }); });
    const color = h('input', { type: 'color', value: r.color }); color.addEventListener('change', () => own(() => { r.color = color.value; e.armies.forEach((m) => { m.color = color.value; }); }));
    el.appendChild(h('div', { class: 'form' }, h('label', { class: 'fld' }, h('span', {}, 'Name'), title), h('label', { class: 'fld' }, h('span', {}, 'Colour'), color)));

    const all = w.settlements.filter(seen).sort(names), rest = all.filter((s) => key(s.owner) !== k), of = (s) => s.name + (s.owner ? ` (${s.owner})` : '');
    const place = h('div', { class: 'ld-sec' }, h('div', { class: 'form-h' }, 'Settlements')); el.appendChild(place);
    if (all.length) place.appendChild(pick('Capital', [['', 'None']].concat(towns.map((s) => [s.id, s.name]), rest.map((s) => [s.id, of(s)])), cap ? cap.id : '', (v) => own(() => { const s = all.find((x) => x.id === v); if (!s) { delete cap.capital; return; } R.join(w, s, name); L.setCapital(w, s, name); })));
    place.appendChild(h('div', { class: 'ld-towns' }, towns.map((s) => cut(s.name + (s === cap ? ' · capital' : ''), `Make ${s.name} independent`, () => own(() => R.leave(w, s))))));
    if (rest.length) place.appendChild(pick('Add a settlement', [['', 'Choose…']].concat(rest.map((s) => [s.id, of(s)])), '', (v) => { const s = all.find((x) => x.id === v); if (s) own(() => R.join(w, s, name)); })); else if (!all.length) place.appendChild(h('p', { class: 'hint' }, 'There are no settlements on this map yet.'));

    const people = h('div', { class: 'ld-sec' }, h('div', { class: 'form-h' }, 'Ruler & court'), ruler && L.visible(ruler) ? null : h('p', { class: 'hint' }, 'Nobody rules this realm. A ruler is optional.')); el.appendChild(people);
    for (const l of court) people.appendChild(L.row(l, l.fate || L.role(w, l)));
    people.appendChild(L.adder(ruler ? 'duke' : 'king', (rank) => { own(() => L.create(w, rank, { seat: cap || towns[0] || null, realm: name })); }));
    const others = L.list(w).filter((l) => key(l.realm) !== k && !L.gone(l) && L.visible(l)); if (others.length) people.appendChild(pick('Bring in someone you already have', [['', 'Choose…']].concat(others.map((l) => [l.id, L.fullName(l) + (l.realm ? ` (${l.realm})` : '')])), '', (v) => { const l = L.get(w, v); if (l) own(() => { l.realm = name; }); }));

    el.appendChild(L.realmLand(ed, k));

    const hosts = w.markers.filter((m) => m.type === 'army' && seen(m) && key(m.faction) !== k).sort(names); if (hosts.length || armies.length) {
      const box = h('div', { class: 'ld-sec' }, h('div', { class: 'form-h' }, 'Armies'), h('div', { class: 'ld-towns' }, armies.map((m) => cut(m.name, `${m.name} no longer fights for ${name}`, () => own(() => { m.faction = ''; })))));
      if (hosts.length) box.appendChild(pick('Add an army', [['', 'Choose…']].concat(hosts.map((m) => [m.id, m.name + (m.faction ? ` (${m.faction})` : '')])), '', (v) => { const m = hosts.find((x) => x.id === v); if (m) own(() => { m.faction = name; m.color = r.color; }); })); el.appendChild(box);
    }
    const near = Object.values(W.realms(w)).filter((o) => o.key !== k).sort((a, b) => names(a.r, b.r)); if (near.length) el.appendChild(h('div', { class: 'ld-sec' }, h('div', { class: 'form-h' }, 'Other realms'), near.map((o) => pick(o.r.name, [['war', 'At war'], ['peace', 'At peace'], ['ally', 'Allied']], W.relation(w, k, o.key), (v) => own(() => W.setRelation(w, k, o.key, v))))));

    const page = B.realms(w, true).find((q) => q.key === k) || { key: k }; const text = (id, label, ph) => { const s = B.realmStore(w, page, id), t = h('textarea', { rows: 4, placeholder: ph }); t.value = s.get() || ''; t.addEventListener('change', () => { app().ed.checkpoint(); r.keep = true; s.set(t.value); app().changed(); }); return h('label', { class: 'fld' }, h('span', {}, label), t); };
    el.appendChild(h('div', { class: 'form-h' }, 'Lore')); el.appendChild(h('div', { class: 'form' }, text('lore', 'What people know', 'Its history, customs and quarrels…'), app().dmMode ? text('secrets', 'Secrets', 'What only you know…') : null));
    el.appendChild(UI.buttons([{ label: 'All realms…', icon: 'flying-flag', action: () => R.open() }, { label: 'Delete realm', danger: true, icon: 'trash-can', action: () => { L.close(true); edit(() => R.remove(w, k)); MA.dom.toast(`${name} deleted. Its settlements, armies and people are still here. Press Ctrl+Z to undo.`, 'info', 4500); } }]));
    return el;
  };

  // ---------------------------------------------------------------- the manager: every realm, and a new one
  const go = async (name) => { await L.toWorld(); L.openRealm(name); };
  R.open = () => {
    const w = world(); if (!w) return; let close = () => {}; const body = h('div', { class: 'ld-book rm-book' }), all = Object.values(W.realms(w)).sort((a, b) => names(a.r, b.r));
    const name = h('input', { type: 'text', placeholder: 'e.g. Kingdom of Helios', 'aria-label': 'Name of the new realm' }), used = new Set(all.map((e) => e.r.color)), color = h('input', { type: 'color', value: COLORS.find((c) => !used.has(c)) || COLORS[0], 'aria-label': 'Colour' });
    const cap = h('select', {}, h('option', { value: '' }, 'None yet'), w.settlements.filter(seen).sort(names).map((s) => h('option', { value: s.id }, s.name + (s.owner ? ` (${s.owner})` : '')))), land = h('input', { type: 'checkbox' });
    const make = async () => {
      const v = name.value.trim(); if (!v || R.taken(w, v)) { MA.dom.toast(v ? `There is already a realm called ${v}.` : 'Give the realm a name first.', 'error'); name.focus(); return; } close(); await L.toWorld();
      edit(() => { R.create(w, v, color.value); const s = w.settlements.find((x) => x.id === cap.value); if (s) { R.join(w, s, v); L.setCapital(w, s, v); } if (land.checked) L.Land.giveRealm(w, v); }); L.openRealm(v); MA.dom.toast(`${v} created. Build it up in the panel on the right.`, 'info', 3500);
    };
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); make(); } });
    body.appendChild(h('div', { class: 'rm-new' }, h('h3', {}, 'New realm'), h('div', { class: 'rm-line' }, color, name, h('button', { type: 'button', class: 'btn primary', onclick: make }, 'Create realm')), h('div', { class: 'rm-line' }, h('label', {}, 'Capital ', cap), h('label', { class: 'rm-chk' }, land, ' Give it land on the map'))));
    body.appendChild(h('h3', {}, 'Realms of this world')); if (!all.length) body.appendChild(h('p', { class: 'hint' }, 'None yet. A realm needs no ruler, settlement or army: name one above and add the rest whenever you like.'));
    for (const e of all) {
      const c = L.capitalOf(w, e.r.name), l = L.rulerOf(w, e.r.name), d = e.r.land, n = e.towns.filter(seen).length, a = e.armies.filter(seen).length;
      const sub = [l && L.visible(l) ? 'Ruled by ' + L.fullName(l) : 'No ruler', c && seen(c) ? 'capital ' + c.name : '', many(n, 'settlement', 'settlements'), a ? many(a, 'army', 'armies') : '', d ? (d.show ? 'land on the map' : 'land shown when selected') : 'no land'].filter(Boolean).join(' · ');
      body.appendChild(h('button', { type: 'button', class: 'ld-row', onclick: () => { close(); go(e.r.name); } }, h('i', { class: 'rm-dot', style: { background: e.r.color } }), h('span', {}, h('b', {}, e.r.name), h('small', {}, sub))));
    }
    const loose = B.realms(w, app().dmMode).filter((r) => r.label && !all.some((e) => e.key === r.key)); if (loose.length) { // a kingdom's name written on the map, with no realm behind it yet
      body.appendChild(h('h3', {}, 'Names on the map')); for (const r of loose) body.appendChild(h('div', { class: 'rm-line' }, h('span', { class: 'rm-name' }, r.name), h('button', { type: 'button', class: 'btn', onclick: async () => { close(); await L.toWorld(); edit(() => R.create(w, r.name)); L.openRealm(r.name); } }, 'Make it a realm')));
    }
    MA.dom.modal({ title: 'Realms of ' + w.name, body, wide: true, buttons: [{ label: 'Close', value: null }], onOpen: (box, c) => { close = () => c(null); } }); setTimeout(() => name.focus(), 40);
  };
  const boot = () => { const ref = $('#btn-leaders') || $('#btn-explore'); if (ref && !$('#btn-realms')) ref.after(h('button', { id: 'btn-realms', class: 'tb sp-tb', title: 'Realm manager: create realms and choose their land, settlements and ruler', html: MA.icon.svg('flying-flag') + '<span>Realms</span>', onclick: () => R.open() })); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(window.MA);
