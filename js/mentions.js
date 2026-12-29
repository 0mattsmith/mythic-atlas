/* D&D Map Builder - names in lore: a place or person named in any note is a link to it, and when it is renamed every
   mention of the old name follows. Nothing special is written into the text: names are found by reading it.

   entity = { id, kind, name, town, home, hidden, icon, sub, o }
     town   where its name is best known: a town id, 'cave:<id>', or '' for things on the world map
     home   the settlement or marker it is found in (null on the world map)
   The same name may be used twice. A mention then means the one in the same town, otherwise the most important one on the
   world map. If that is still not clear, it is left as plain text and a rename does not touch it. */
'use strict';
(function (MA) {
  const { h } = MA.dom, UI = MA.ui;
  const M = MA.Mentions = {};
  const app = () => MA.app, world = () => MA.app && MA.app.world;
  const key = (t) => String(t || '').trim().toLowerCase();
  M.key = key;
  // map labels are often in capitals, notes are not: KINGDOM OF VALDREN is read as Kingdom of Valdren
  const calm = M.calm = (t) => { t = String(t || '').trim(); return t && t === t.toUpperCase() && t !== t.toLowerCase() ? t.toLowerCase().replace(/(^|[\s-])(?!of |the |and )\S/g, (c) => c.toUpperCase()).replace(/^./, (c) => c.toUpperCase()) : t; };

  // names the app gives by default say what a thing is, not which one: "Market", "Bridge", "Cave Entrance"
  let plain = null;
  const isPlain = (name) => {
    if (!plain) { plain = new Set(['cave entrance', 'new army', 'item', 'townsperson']); for (const list of [MA.BUILDINGS, MA.MARKERS, MA.POIS, MA.DECOR, MA.FURNITURE, MA.SETTLEMENTS, MA.TOWN_LINES, MA.WORLD_LINES, MA.CAVE_FEATURES]) for (const k in list || {}) plain.add(key(list[k].name)); for (const list of [MA.ITEM_ICONS, MA.NPC_ICONS]) for (const k in list || {}) plain.add(key(list[k])); }
    return plain.has(key(name));
  };
  M.isPlain = isPlain;

  // ---------------------------------------------------------------- everything that has a name
  M.entities = (w) => {
    const out = [], add = (e) => { e.name = String(e.name || '').trim(); out.push(e); return e; };
    for (const s of w.settlements) add({ id: s.id, kind: 'settlement', name: s.name, town: '', home: null, hidden: !!s.hidden, icon: s.icon || (MA.SETTLEMENTS[s.type] || {}).icon, sub: (MA.SETTLEMENTS[s.type] || {}).name || 'Settlement', o: s });
    for (const m of w.markers) add({ id: m.id, kind: m.type === 'army' ? 'army' : 'marker', name: m.name, town: '', home: null, hidden: !!m.hidden, icon: m.icon || (MA.MARKERS[m.type] || {}).icon, sub: (MA.MARKERS[m.type] || {}).name || 'Place', o: m });
    if (MA.Leaders) { const L = MA.Leaders; for (const l of L.list(w)) add({ id: l.id, kind: 'leader', name: l.name, town: '', home: null, hidden: !!l.hidden, icon: l.type, sub: L.role(w, l), o: l }); for (const n of L.realmNames(w)) add({ id: 'realm:' + key(n), kind: 'realm', name: n, town: '', home: null, hidden: false, icon: 'crown', sub: 'Realm', o: null }); }
    for (const b of w.labels) add({ id: b.id, kind: 'label', name: calm(b.text), town: '', home: null, hidden: false, icon: b.style === 'region' ? 'crown' : 'quill', sub: b.style === 'region' ? 'Realm' : b.style === 'water' ? 'Water' : 'Region', o: b });
    for (const l of w.lines) add({ id: l.id, kind: 'line', name: l.name, town: '', home: null, hidden: false, icon: (MA.WORLD_LINES[l.kind] || {}).icon, sub: (MA.WORLD_LINES[l.kind] || {}).name || 'Line', o: l });
    for (const b of Object.values((w.water && w.water.bodies) || {})) add({ id: 'water:' + b.id, kind: 'water', name: calm(b.name), town: '', home: null, hidden: false, icon: 'waves', sub: ((MA.Water && MA.Water.TYPES[b.type]) || {}).name || 'Water', o: b });
    const things = (list, town, home, hid, where, sub) => { for (const o of list || []) {
      if (o.kind === 'npc' && !o.leaderId) { if (!(o.person && town.folk && town.folk.who[o.person])) add({ id: o.id, kind: 'npc', name: o.name, town: town.id, home, hidden: hid || !!o.hidden, icon: o.type, sub: [o.role, sub].filter(Boolean).join(' · '), o, b: where }); }
      else if (o.kind === 'item') add({ id: o.id, kind: 'item', name: o.name, town: town.id, home, hidden: hid || !!o.hidden, icon: o.type, sub: ['Object', sub].filter(Boolean).join(' · '), o, b: where });
      else if (o.kind === 'poi' || (o.kind === 'decor' && o.name)) add({ id: o.id, kind: 'poi', name: o.name, town: town.id, home, hidden: hid || !!o.hidden, icon: ((MA.POIS || {})[o.type] || {}).icon || 'pin', sub, o, b: where });
    } };
    for (const s of w.settlements) {
      const t = s.townId && w.towns[s.townId]; if (!t) continue; const at = new Map();
      for (const b of t.objects) { if (b.kind !== 'building') continue; at.set(b.id, b); const d = MA.BUILDINGS[b.type] || {};
        add({ id: b.id, kind: 'building', name: b.name, town: t.id, home: s, hidden: !!(s.hidden || b.hidden), icon: d.icon, sub: (d.name || 'Building') + ' · ' + s.name, o: b });
        if (b.interior) for (const f of b.interior.floors) things(f.objects, t, s, !!(s.hidden || b.hidden), b, (b.name || d.name) + ' · ' + s.name); }
      if (t.folk) { const room = {}; for (const b of at.values()) if (b.interior) for (const f of b.interior.floors) for (const o of f.objects) if (o.person) room[o.person] = o;
        for (const p of Object.values(t.folk.who)) { const b = at.get(p.at); if (!b || (b.interior && !room[p.id])) continue; const o = room[p.id]; add({ id: t.id + ':' + p.id, kind: 'person', name: p.name, town: t.id, home: s, hidden: !!(s.hidden || b.hidden || (o && o.hidden)), icon: p.type, sub: (p.age === 'child' ? 'Child' : p.age === 'elder' ? 'Retired' : p.role) + ' · ' + s.name, o: p, b, token: o }); } }
      things(t.objects.filter((o) => o.kind === 'poi'), t, s, !!s.hidden, null, s.name);
      for (const l of t.lines) if (l.name) add({ id: l.id, kind: 'street', name: l.name, town: t.id, home: s, hidden: !!s.hidden, icon: 'stone-path', sub: s.name, o: l });
      for (const p of t.polys) if (p.name) add({ id: p.id, kind: 'district', name: p.name, town: t.id, home: s, hidden: !!s.hidden, icon: 'vertical-banner', sub: s.name, o: p });
    }
    for (const m of w.markers) { const c = m.caveId && w.caves && w.caves[m.caveId]; if (c) things(c.objects, { id: 'cave:' + c.id }, m, true, null, m.name); } // what is inside a cave is for the DM
    return out;
  };

  // ---------------------------------------------------------------- finding names in a text
  const RANK = { realm: 9, settlement: 8, leader: 7, marker: 6, army: 6, water: 5, line: 4, label: 3, person: 9, building: 8, npc: 7, district: 6, poi: 6, street: 5, item: 4 };
  const WORD = /[\p{L}\p{N}]+/gu, INWORD = /[\p{L}\p{N}]/u;
  // names: Map text -> entities, first: Map first word -> texts, longest first
  M.build = (list) => {
    const names = new Map(), first = new Map();
    const put = (text, e) => { const l = names.get(text); if (l) { l.push(e); return; } const wd = text.match(WORD); if (!wd || !text.startsWith(wd[0])) return; names.set(text, [e]); const f = first.get(wd[0]); if (f) f.push(text); else first.set(wd[0], [text]); };
    for (const e of list) { if (e.name.length < 3 || isPlain(e.name)) continue; put(e.name, e); if (e.name.startsWith('The ')) put('the ' + e.name.slice(4), e); }
    for (const l of first.values()) l.sort((a, b) => b.length - a.length);
    return { list, names, first, byId: new Map(list.map((e) => [e.id, e])) };
  };
  const top = (l) => { let best = null, n = 0; for (const e of l) { const r = RANK[e.kind] || 0; if (!best || r > (RANK[best.kind] || 0)) { best = e; n = 1; } else if (r === (RANK[best.kind] || 0)) n++; } return n === 1 ? best : null; };
  const pick = (ix, text, town) => { const l = ix.names.get(text); if (l.length === 1) return l[0]; const near = town ? l.filter((e) => e.town === town) : []; if (near.length) return top(near); const wide = l.filter((e) => !e.town); return wide.length ? top(wide) : null; };
  // [{ t: text }, { t: text, e: entity }, ...]
  M.scan = (ix, text, town) => {
    text = String(text || ''); const out = []; let from = 0, m; WORD.lastIndex = 0;
    while ((m = WORD.exec(text))) {
      const l = ix.first.get(m[0]); if (!l) continue; const hit = l.find((n) => text.startsWith(n, m.index) && !INWORD.test(text.charAt(m.index + n.length))); if (!hit) continue;
      const e = pick(ix, hit, town), end = m.index + hit.length; if (e) { if (m.index > from) out.push({ t: text.slice(from, m.index) }); out.push({ t: hit, e }); from = end; } WORD.lastIndex = end;
    }
    if (from < text.length) out.push({ t: text.slice(from) }); return out;
  };
  // the names of the open world, worked out again after every change
  let cache = null; M.forget = () => { cache = null; };
  M.index = () => { const w = world(), v = app()._miniVersion; if (!cache || cache.w !== w || cache.v !== v) cache = { w, v, ix: M.build(M.entities(w)) }; return cache.ix; };

  // ---------------------------------------------------------------- every text people write in
  const NOTES = ['notes', 'lore', 'secrets'], FULL = ['description', 'owner', 'npcs', 'services', 'quests', 'notes', 'lore', 'secrets'];
  // f(object, key, town)
  M.texts = (w, f) => {
    const each = (o, ks, town) => { if (o) for (const k of ks) if (o[k] && typeof o[k] === 'string') f(o, k, town || ''); };
    for (const s of w.settlements) each(s, NOTES); for (const l of w.labels) each(l, NOTES); for (const l of w.lines) each(l, NOTES);
    for (const m of w.markers) { each(m, NOTES); for (const c of m.commanders || []) if (!c.leaderId) each(c, ['notes']); }
    for (const l of w.leaders || []) each(l, FULL.concat('fate')); for (const b of Object.values((w.water && w.water.bodies) || {})) each(b, NOTES);
    each(w.loreRules, ['text']); if (w.booklet) { each(w.booklet, ['intro']); for (const r of Object.values(w.booklet.realms || {})) each(r, NOTES); }
    for (const e of (w.chronicle && w.chronicle.events) || []) each(e, ['text', 'detail']); for (const e of (w.war && w.war.log) || []) each(e, ['text']);
    for (const s of w.settlements) { const t = s.townId && w.towns[s.townId]; if (!t) continue; for (const o of t.objects) { each(o, FULL, t.id); if (o.interior) for (const fl of o.interior.floors) for (const q of fl.objects) if (!q.leaderId) each(q, FULL, t.id); } for (const o of t.lines) each(o, NOTES, t.id); for (const o of t.polys) each(o, NOTES, t.id); }
    for (const c of Object.values(w.caves || {})) { for (const o of c.objects) each(o, FULL, 'cave:' + c.id); for (const o of c.lines || []) each(o, NOTES, 'cave:' + c.id); }
  };

  // ---------------------------------------------------------------- renames
  // What everything was called when we last looked. A name that is different now was changed, by whatever means: the side
  // panel, the booklet, a menu, an undo. Undoing a rename changes the name back, so the mentions go back too.
  let known = null; // { w, ix }
  const seen = (w) => { known = { w, ix: M.index() }; };
  // a realm is known by its name, so whoever renames one says so here
  let ids = new Map(); M.moved = (from, to) => { ids.set(to, from); };
  M.settle = () => {
    const w = world(); if (!w) return 0; if (!known || known.w !== w) { seen(w); return 0; }
    const was = known.ix, now = M.index(), moved = new Map(), ids0 = ids; ids = new Map(); let blank = 0;
    for (const e of now.list) { const p = was.byId.get(ids0.get(e.id) || e.id); if (!p || p.name === e.name) continue; if (!e.name) { e.name = p.name; blank = 1; continue; } /* cleared: wait for the new name */ if (was.names.has(p.name)) moved.set(p.id, { from: p.name, to: e.name }); }
    if (!moved.size) { known = { w, ix: blank ? M.build(now.list) : now }; return 0; }
    const olds = [...new Set([...moved.values()].map((q) => q.from.replace(/^The /, '')))]; let n = 0;
    M.texts(w, (o, k, town) => {
      const t = o[k]; if (!olds.some((q) => t.includes(q)) || (k === 'owner' && !was.names.has(t.trim()))) return; /* an owner is a name and may have changed already */ let hit = 0;
      const v = M.scan(was, t, town).map((s) => { const q = s.e && moved.get(s.e.id); if (!q) return s.t; hit++; return s.t.startsWith('the ') && q.to.startsWith('The ') ? 'the ' + q.to.slice(4) : q.to; }).join('');
      if (hit) { o[k] = v; if (k !== 'owner') n += hit; }
    });
    M.forget(); known = { w, ix: M.build(now.list) };
    if (n) { const q = [...moved.values()]; MA.dom.toast(q.length === 1 ? `"${q[0].from}" is now "${q[0].to}" in ${n === 1 ? 'the 1 place' : 'all ' + n + ' places'} your lore mentions it.` : `Your lore now uses the new names (${n} ${n === 1 ? 'mention' : 'mentions'}).`, 'info', 3600); app().changed(); if (!typing()) UI.refreshPanel(); }
    return n;
  };
  // while a name is still being typed there is nothing to update yet
  const typing = () => { const a = document.activeElement; return !!a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && !!a.closest('#panel'); };
  const naming = () => { const a = document.activeElement; return typing() && a.tagName === 'INPUT' && a.type === 'text'; };
  let timer = 0; const later = (ms) => { clearTimeout(timer); timer = setTimeout(() => { if (naming()) return; if (app()._pointerDown || (MA.WarUI && MA.WarUI.running)) { later(800); return; } try { M.settle(); } catch (e) { console.error(e); } }, ms); };

  // ---------------------------------------------------------------- going to something on its map
  const toWorld = async () => { const a = app(); if (a.mode === 'interior') await a.exitToTown(); if (a.mode !== 'world') await a.exitToWorld(); };
  const toTown = async (s) => { const a = app(); if ((a.mode === 'town' || a.mode === 'interior') && a.townEd.stl.id === s.id) { if (a.mode === 'interior') await a.exitToTown(); return; } await toWorld(); await a.enterTown(s); };
  const look = (ed, o) => { const p = o.points ? o.points[Math.floor(o.points.length / 2)] : [o.x, o.y]; app().animateCam(ed.view, { x: p[0], y: p[1], z: Math.max(ed.view.cam.z, ed.view.fitZ(ed.scene.W, ed.scene.H, 0.94) * 3) }, 500); };
  M.go = async (e) => {
    const a = app(), w = world(), we = a.worldEd;
    if (e.kind === 'leader' && MA.Leaders) { await MA.Leaders.goTo(e.o); return; }
    if (e.kind === 'realm') { const s = MA.Leaders.capitalOf(w, e.name) || w.settlements.find((q) => key(q.owner) === key(e.name)) || w.markers.find((q) => key(q.faction) === key(e.name)); if (s) { await toWorld(); we.flyTo(s, w.settlements.includes(s) ? 'settlement' : 'marker'); } return; }
    if (!e.town) {
      await toWorld(); if (e.kind === 'water') { const q = MA.Water.area(w, e.o.id); a.animateCam(we.view, { x: q.cx, y: q.cy, z: we.view.cam.z }, 500); return; }
      if (e.kind === 'line') { const p = e.o.points[Math.floor(e.o.points.length / 2)]; a.animateCam(we.view, { x: p[0], y: p[1], z: Math.max(we.view.cam.z, 8) }, 600); we.select({ type: 'line', id: e.id }); return; }
      we.flyTo(e.o, e.kind === 'army' ? 'marker' : e.kind); return;
    }
    if (e.town.startsWith('cave:')) { if (!(a.mode === 'cave' && a.caveEd.marker.id === e.home.id)) { await toWorld(); await a.enterCave(e.home); } a.caveEd.select({ type: 'obj', id: e.id }); look(a.caveEd, e.o); return; }
    if (['building', 'poi'].includes(e.kind) && !e.b) { await toTown(e.home); a.townEd.select({ type: 'obj', id: e.id }); look(a.townEd, e.o); return; }
    if (e.kind === 'street' || e.kind === 'district') { await toTown(e.home); a.townEd.select({ type: e.kind === 'street' ? 'line' : 'poly', id: e.id }); look(a.townEd, e.o); return; }
    if (!e.b) return; if (!(a.mode === 'interior' && a.intEd.b.id === e.b.id)) { await toTown(e.home); if ((MA.NO_INTERIOR || []).includes(e.b.type)) { a.townEd.select({ type: 'obj', id: e.b.id }); look(a.townEd, e.b); return; } await a.enterBuilding(e.b); }
    const it = e.b.interior; if (!it) return; it.floors.forEach((f, i) => { const o = f.objects.find((q) => (e.kind === 'person' ? q.person === e.o.id : q.id === e.id)); if (o) { a.intEd.setFloor(i); a.intEd.select({ type: 'obj', id: o.id }); } });
  };

  // ---------------------------------------------------------------- the side panel: who and what these notes mention
  const props0 = UI.propsPanel;
  UI.propsPanel = function (ed) {
    const el = props0.apply(this, arguments); try { const box = section(ed); if (box) { const lore = el.querySelector('.lore-sec'); if (lore) lore.insertBefore(box, lore.children[2] || null); else el.appendChild(box); } } catch (e) { console.error(e); } return el;
  };
  const section = (ed) => {
    const o = ed && ed.sel && ed.getSel && ed.getSel(); if (!o || (ed.multi && ed.multi.length > 1)) return null; const dm = app().dmMode, town = ed.kind === 'world' ? '' : ed.kind === 'cave' ? 'cave:' + ed.cave.id : ed.kind === 'battle' ? 'battle:' + ed.battle.id : ed.town.id; const ks = dm ? FULL : ['description', 'services', 'lore'].concat(ed.sel.type === 'settlement' ? ['notes'] : []); const found = new Map();
    if (!ks.some((k) => o[k])) return null; const ix = M.index(); for (const k of ks) if (typeof o[k] === 'string') for (const s of M.scan(ix, o[k], town)) if (s.e && s.e.o !== o && (dm || !s.e.hidden)) found.set(s.e.id, s.e); if (!found.size) return null;
    return h('div', { class: 'mn-sec' }, h('span', { class: 'mn-h' }, 'Mentions'), [...found.values()].slice(0, 12).map((e) => h('button', { type: 'button', class: 'mn-chip', title: e.sub ? e.name + ', ' + e.sub : e.name, onclick: () => M.go(e), html: MA.icon.svg(window.GAME_ICONS[e.icon] ? e.icon : 'pin') + '<span></span>' })).map((b, i) => { b.lastChild.textContent = [...found.values()][i].name; return b; }));
  };

  const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...args) { return f.call(this, base, ...args); }; };
  const boot = () => {
    const a = MA.app;
    wrap(a, 'setWorld', function (base, w) { known = null; const r = base.call(this, w); later(400); return r; });
    wrap(a, 'changed', function (base, ...args) { const r = base.apply(this, args); later(450); return r; });
    document.addEventListener('focusin', (e) => { if (!known && e.target.closest && e.target.closest('#panel')) try { M.settle(); } catch (x) { console.error(x); } });
    document.addEventListener('focusout', () => later(120));
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(window.MA);
