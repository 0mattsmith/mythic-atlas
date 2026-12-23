/* D&D Map Builder - land that realms and leaders rule. Nobody has land until you give it to them. Its boundary is drawn
   while that leader or realm is open in the sidebar, or all the time when `show` is set.

   A realm and its ruler share one boundary: it is saved as world.war.realms[key].land, and the ruler's panel edits that
   same record, so it passes to the next ruler by itself. Everyone else (a duke under a king) has their own leader.land.
   land = { x, y, w, h (cells), rot, round (0 corners .. 1 curves), shape, color (leaders only; a realm uses its own),
            pts [[u, v]...], add [settlement ids], out [settlement ids], show, style, line (px), fill (0..1),
            follow (realms: fits itself around the realm's settlements), fk (what it last fitted), auto (made by "show every realm") }
   pts are the nodes, from -1 to 1 across the width and height, so the sliders can resize without touching them.
   A settlement is under the rule when it stands inside the boundary and is not in `out`, or when it is in `add`. */
'use strict';
(function (MA) {
  const U = MA.util, L = MA.Leaders, UI = MA.ui, { h } = MA.dom;
  const app = () => MA.app, world = () => MA.app && MA.app.world;
  const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, base, ...a); }; };
  const Land = L.Land = {}; const MIN = 0.5, MOST = 40; const key = (t) => String(t || '').trim().toLowerCase();

  // ---------------------------------------------------------------- the shape
  const ring = (n, f) => Array.from({ length: n }, (_, i) => { const a = -Math.PI / 2 + i / n * Math.PI * 2, r = f ? f(i) : 1; return [Math.cos(a) * r, Math.sin(a) * r]; });
  const SHAPES = {
    oval: ['Oval', 1, () => ring(12)], rect: ['Rectangle', 0, () => [[-1, -1], [1, -1], [1, 1], [-1, 1]]], diamond: ['Diamond', 0, () => ring(4)], hex: ['Hexagon', 0, () => ring(6)],
    natural: ['Natural border', 0.8, () => { const r = U.rng((Math.random() * 1e9) | 0); return ring(14, () => 0.72 + r() * 0.28); }],
  };
  // node positions around the centre in cells, before turning
  const locals = (d) => d.pts.map(([u, v]) => [u * d.w / 2, v * d.h / 2]);
  const place = (d, [a, b]) => { const c = Math.cos(d.rot || 0), s = Math.sin(d.rot || 0); return [d.x + a * c - b * s, d.y + a * s + b * c]; };
  const unplace = (d, x, y) => { const c = Math.cos(d.rot || 0), s = Math.sin(d.rot || 0), dx = x - d.x, dy = y - d.y; return [dx * c + dy * s, -dx * s + dy * c]; };
  // takes new node positions and works out the centre, width and height again
  const setLocals = (d, ls) => {
    const xs = ls.map((p) => p[0]), ys = ls.map((p) => p[1]); const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    const w = Math.max(MIN, x1 - x0), hh = Math.max(MIN, y1 - y0); const at = place(d, [mx, my]); d.pts = ls.map(([a, b]) => [(a - mx) * 2 / w, (b - my) * 2 / hh]); d.x = at[0]; d.y = at[1]; d.w = w; d.h = hh;
  };
  Land.nodes = (d) => locals(d).map((p) => place(d, p));
  // the boundary as a smooth closed line, STEP points for each stretch between two nodes
  const STEP = 10;
  const curve = (pts, round) => {
    const n = pts.length, k = (round || 0) / 6, out = [];
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i + n - 1) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n]; const c1 = [p1[0] + (p2[0] - p0[0]) * k, p1[1] + (p2[1] - p0[1]) * k], c2 = [p2[0] - (p3[0] - p1[0]) * k, p2[1] - (p3[1] - p1[1]) * k];
      for (let j = 0; j < STEP; j++) { const t = j / STEP, q = 1 - t; const f = (m) => q * q * q * p1[m] + 3 * q * q * t * c1[m] + 3 * q * t * t * c2[m] + t * t * t * p2[m]; out.push([f(0), f(1)]); }
    }
    return out;
  };
  Land.outline = (d) => curve(Land.nodes(d), d.round);
  const resample = (line, n) => {
    const m = line.length, at = [0]; for (let i = 0; i < m; i++) { const a = line[i], b = line[(i + 1) % m]; at.push(at[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); } const out = [];
    for (let k = 0, i = 0; k < n; k++) { const want = at[m] * k / n; while (i < m - 1 && at[i + 1] < want) i++; const a = line[i], b = line[(i + 1) % m], t = (want - at[i]) / (at[i + 1] - at[i] || 1); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } return out;
  };
  const setShape = (d, key) => { const [, round, make] = SHAPES[key]; const keep = [d.x, d.y, d.w, d.h]; setLocals(d, make().map(([u, v]) => [u * d.w / 2, v * d.h / 2])); [d.x, d.y, d.w, d.h] = keep; d.shape = key; d.round = round; };

  // ---------------------------------------------------------------- who is under the rule
  const poly = new WeakMap();
  const covers = (d, s) => { const k = [d.x, d.y, d.w, d.h, d.rot, d.round].join() + d.pts.join(); let c = poly.get(d); if (!c || c.k !== k) poly.set(d, c = { k, line: Land.outline(d) }); return MA.geom.pointInPoly(s.x, s.y, c.line); };
  const rules = (d, s) => (d.add || []).includes(s.id) || (!(d.out || []).includes(s.id) && covers(d, s));
  Land.under = (w, d) => (d ? w.settlements.filter((s) => rules(d, s)) : []);
  Land.settlements = (w, l) => Land.under(w, Land.of(w, l));
  Land.rulersOf = (w, s) => L.list(w).filter((l) => { const d = !L.gone(l) && Land.of(w, l); return d && rules(d, s); });

  // ---------------------------------------------------------------- whose land it is
  const record = (w, k) => (k && w.war && w.war.realms[k]) || null;
  // the realm a leader is the ruler of, as a key, or ''
  Land.realmOf = (w, l) => { const k = key(l.realm); return k && L.rulerOf(w, l.realm) === l ? k : ''; };
  Land.of = (w, l) => { const k = Land.realmOf(w, l); return (k ? (record(w, k) || {}).land : l.land) || null; };
  // what the sidebar and the map edit: a realm's land, or a leader's own. box is the record that holds .land
  const realmTarget = (w, k, l) => ({ key: k, leader: l || L.rulerOf(w, k), name: (record(w, k) || {}).name || (l ? l.realm : k), box: record(w, k) });
  const targetOf = (w, l) => { const k = Land.realmOf(w, l); return k ? realmTarget(w, k, l) : { key: '', leader: l, name: L.fullName(l), box: l }; };
  const owned = (w, k) => w.settlements.filter((s) => key(s.owner) === k);
  const without = (a, id) => (a || []).filter((x) => x !== id);
  Land.addTown = (d, s) => { d.out = without(d.out, s.id); if (!covers(d, s)) d.add = without(d.add, s.id).concat(s.id); };
  Land.dropTown = (d, s) => { d.add = without(d.add, s.id); if (covers(d, s)) d.out = without(d.out, s.id).concat(s.id); };

  // ---------------------------------------------------------------- giving land and fitting it
  const hull = (pts) => { const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); const half = (q) => { const o = []; for (const c of q) { while (o.length > 1) { const [a, b] = o.slice(-2); if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0) break; o.pop(); } o.push(c); } o.pop(); return o; }; return half(p).concat(half(p.reverse())); };
  // draws the boundary around these settlements, with some room to spare
  Land.fit = (w, d, towns) => {
    if (!towns.length) return; const pad = Math.max(w.W, w.H) * 0.035; const pts = []; for (const s of towns) for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; pts.push([s.x + Math.cos(a) * pad, s.y + Math.sin(a) * pad]); }
    const line = hull(pts); d.x = d.y = d.rot = 0; setLocals(d, resample(line, U.clamp(8 + towns.length, 10, 20))); d.round = 1; d.shape = 'custom'; d.add = (d.add || []).filter((id) => { const s = towns.find((t) => t.id === id); return s && !covers(d, s); });
  };
  const COLORS = ['#8b1a1a', '#2f5f9a', '#3f7a4a', '#6a3a7a', '#a8641a', '#1f7a7a', '#9a2f6a'], PLAIN = '#6b4a2a';
  // gives a realm, or a leader who is not its ruler, a boundary around what they already hold
  const give = (w, t) => {
    const size = Math.max(w.W, w.H) * 0.08, seat = t.leader && L.settlement(w, t.leader), at = seat || (t.leader && L.armyOf(w, t.leader)) || { x: w.W / 2, y: w.H / 2 }; const d = { x: at.x, y: at.y, w: size, h: size * 0.85, rot: 0, round: 1, shape: 'oval', pts: SHAPES.oval[2](), add: [], out: [], show: false, style: 'solid', line: 2.6, fill: 0.14 };
    if (t.key) { t.box = MA.War.realm(w, t.name); delete t.box.noLand; if (t.box.color === PLAIN) t.box.color = COLORS[U.hashStr(t.key) % COLORS.length]; if (owned(w, t.key).length) { d.follow = true; follow(w, t.key, d); } } t.box.land = d; return d;
  };
  Land.give = (w, l) => give(w, targetOf(w, l));
  // fits a realm's boundary around its settlements again when they have changed hands or moved
  const follow = (w, k, d) => { const towns = owned(w, k), fk = towns.map((s) => s.id + ':' + s.x.toFixed(2) + ',' + s.y.toFixed(2)).sort().join(); if (!towns.length || fk === d.fk) return false; d.add = []; Land.fit(w, d, towns); d.fk = fk; d.out = w.settlements.filter((s) => key(s.owner) !== k && covers(d, s)).map((s) => s.id); return true; };
  Land.sync = (w) => {
    if (!w || !w.war || L.busy) return false; const R = w.war.realms; let moved = false;
    for (const l of L.list(w)) if (l.land) { const k = Land.realmOf(w, l); if (!k) continue; const box = MA.War.realm(w, l.realm); if (!box.land) { if (l.land.color) box.color = l.land.color; box.land = l.land; delete box.land.color; } delete l.land; moved = true; }
    if (w.war.showLand) for (const e of Object.values(MA.War.realms(w))) if (e.towns.length && !e.r.land && !e.r.noLand) { const d = give(w, realmTarget(w, e.key)); d.show = d.auto = true; moved = true; }
    for (const k in R) { const d = R[k].land; if (!d) continue; if (d.follow) moved = follow(w, k, d) || moved; for (const q of ['add', 'out']) if ((d[q] || []).length) d[q] = d[q].filter((id) => w.settlements.some((s) => s.id === id)); }
    return moved;
  };
  // the tick box under War, Realms: every realm's land on the map, or none of it
  Land.showAll = (w, on) => { const st = MA.War.state(w); if (on) st.showLand = true; else delete st.showLand; for (const k in st.realms) { const r = st.realms[k]; if (on) delete r.noLand; if (!r.land) continue; if (!on && r.land.auto) delete r.land; else r.land.show = on; } Land.sync(w); };
  const colorOf = (t, d) => (t.key ? t.box.color : d.color) || COLORS[0];

  // ---------------------------------------------------------------- the sidebar
  let live = null; // refreshes the numbers and the list while the boundary is dragged on the map
  const miles = (w, v) => Math.round(v * (+w.settings.milesPerCell || 5)) + ' mi';
  const names = (a, b) => a.name.localeCompare(b.name);
  L.landSection = (ed, l) => { const t = targetOf(world(), l); return !t.key && !l.land && !L.rank(l).rules && !L.rank(l).leads ? null : section(ed, t); };
  const section = (ed, t) => {
    const w = world(), l = t.leader, d = t.box && t.box.land, box = h('div', { class: 'ld-sec ld-land' }, h('div', { class: 'form-h' }, t.key && !(l && L.shown(ed) === l) ? 'Land of this realm' : 'Land they rule')); live = null; const change = (f) => { app().ed.checkpoint(); f(); app().changed(); };
    const shared = t.key ? (l ? `${t.name} and ${L.fullName(l)} share this land. Change it for one and it changes for both.` : `The land of ${t.name}. Its next ruler takes it over.`) : l.realm ? `Their own land, apart from the land of ${l.realm}.` : '';
    const redraw = () => app().requestRender();
    if (ed.kind !== 'world') { box.appendChild(h('p', { class: 'hint' }, d ? shared + ' Open the world map to change it.' : 'No land. You can give them some on the world map.')); if (l) box.appendChild(UI.buttons([{ label: 'Show on the map', icon: 'treasure-map', action: () => L.showOnMap(l) }])); return box; }
    if (!d) {
      box.appendChild(h('p', { class: 'hint' }, `${t.key ? t.name : l.name} has no land beyond ${t.key ? 'its settlements' : 'their home'}. Land is optional.`));
      box.appendChild(UI.buttons([{ label: t.key ? 'Give this realm land' : 'Give them land to rule', icon: 'treasure-map', action: () => { change(() => give(w, t)); L.hold(); UI.refreshPanel(); redraw(); } }])); return box;
    }
    if (shared) box.appendChild(h('p', { class: 'hint' }, shared));
    const custom = () => { d.follow = false; delete d.auto; }; // changed by hand, so it stays as you made it
    const most = Math.ceil(Math.max(w.W, w.H) * 1.2), outs = []; let cp = false;
    const slider = (label, min, max, step, get, set, fmt, look) => {
      const out = h('span', { class: 'rng-val' }), inp = h('input', { type: 'range', min, max, step }); const show = () => { out.textContent = fmt(get()); if (document.activeElement !== inp || !cp) inp.value = get(); }; outs.push(show); show();
      inp.addEventListener('input', () => { if (!cp) { app().ed.checkpoint(); cp = true; } if (!look) custom(); set(+inp.value); live(); redraw(); }); inp.addEventListener('change', () => { cp = false; app().changed(); live(); }); inp.addEventListener('pointerup', () => inp.blur()); /* so Ctrl+Z works straight after */ return h('label', { class: 'fld' }, h('span', {}, label, ' ', out), inp);
    };
    const shape = h('select', {}); const shapes = () => { shape.replaceChildren(...Object.entries(SHAPES).map(([k, v]) => [k, v[0]]).concat(d.shape === 'custom' ? [['custom', 'Your own']] : []).map(([k, t]) => h('option', { value: k, selected: k === d.shape }, t))); }; outs.push(shapes);
    shape.addEventListener('change', () => { shape.blur(); if (shape.value === 'custom') return; change(() => { custom(); setShape(d, shape.value); }); live(); redraw(); });
    const scale = (v) => { const k = v / Math.sqrt(d.w * d.h); d.w = U.clamp(d.w * k, MIN, most * 2); d.h = U.clamp(d.h * k, MIN, most * 2); }; const mi = (v) => miles(w, v);
    const color = h('input', { type: 'color', value: colorOf(t, d) }); color.addEventListener('change', () => { change(() => { if (!t.key) d.color = color.value; else { t.box.color = color.value; for (const m of w.markers) if (m.type === 'army' && key(m.faction) === t.key) m.color = color.value; } }); redraw(); });
    const tick = (label, get, set, title) => { const c = h('input', { type: 'checkbox' }); outs.push(() => { c.checked = !!get(); }); c.addEventListener('change', () => { change(() => set(c.checked)); c.blur(); live(); redraw(); }); return h('label', { class: 'fld chk', title: title || '' }, c, h('span', {}, label)); };
    const style = h('select', {}, STYLES.map(([k, n]) => h('option', { value: k, selected: k === (d.style || 'solid') }, n))); style.addEventListener('change', () => { change(() => { d.style = style.value; }); style.blur(); redraw(); });
    box.appendChild(h('div', { class: 'form' }, tick('Always show it on the map', () => d.show, (v) => { d.show = v; delete d.auto; }, 'Off: it only shows while it is selected'), t.key ? tick('Fit itself around the realm\'s settlements', () => d.follow, (v) => { d.follow = v; delete d.auto; if (v) { d.fk = ''; Land.sync(w); } }, 'Grows and shrinks as settlements join or leave. Changing it by hand turns this off.') : null));
    box.appendChild(h('p', { class: 'hint' }, 'On the map: drag a node to reshape, Shift+drag to resize evenly. Drag a small dot to add a node, right-click a node to delete it.'));
    box.appendChild(h('div', { class: 'form' }, h('label', { class: 'fld' }, h('span', {}, 'Shape'), shape), slider('Size', 1, most, 0.5, () => Math.sqrt(d.w * d.h), scale, mi), slider('Width', 1, most, 0.5, () => d.w, (v) => { d.w = v; }, mi), slider('Height', 1, most, 0.5, () => d.h, (v) => { d.h = v; }, mi),
      slider('Turn', -180, 180, 1, () => Math.round((d.rot || 0) * 180 / Math.PI), (v) => { d.rot = v * Math.PI / 180; }, (v) => v + '°'), slider('Rounded corners', 0, 1, 0.05, () => d.round || 0, (v) => { d.round = v; }, (v) => Math.round(v * 100) + '%'),
      slider('Nodes', 3, MOST, 1, () => d.pts.length, (v) => { if (v === d.pts.length) return; setLocals(d, resample(curve(locals(d), d.round), v)); d.shape = 'custom'; }, String), h('label', { class: 'fld' }, h('span', {}, 'Border'), style), slider('Border width', 1, 10, 0.2, () => d.line || 2.6, (v) => { d.line = v; }, (v) => v.toFixed(1), true), slider('Fill', 0, 0.6, 0.02, () => (d.fill == null ? 0.14 : d.fill), (v) => { d.fill = v; }, (v) => (v ? Math.round(v * 100) + '%' : 'none'), true), h('label', { class: 'fld' }, h('span', {}, 'Colour'), color)));
    const count = h('div', { class: 'ld-line' }), list = h('div', { class: 'ld-towns' }), pick = h('select', { 'aria-label': 'Settlement to add' }), claim = h('div'); let was = null;
    const seen = (s) => !s.hidden || app().dmMode;
    const towns = () => {
      const under = Land.under(w, d).filter(seen).sort(names), k = under.map((s) => s.id + s.name + (s.owner || '')).join('|'); if (k === was) return; was = k; const ids = new Set(under.map((s) => s.id));
      count.textContent = under.length ? `${under.length} settlement${under.length === 1 ? '' : 's'} under this rule` : 'No settlements under this rule yet.';
      list.replaceChildren(...under.map((s) => h('div', { class: 'ld-town' }, h('span', {}, s.name), h('button', { type: 'button', class: 'ld-cut', title: `Free ${s.name} from this rule`, 'aria-label': `Remove ${s.name}`, onclick: () => { change(() => { custom(); Land.dropTown(d, s); if (t.key && key(s.owner) === t.key) { delete s.owner; delete s.capital; } }); live(); redraw(); } }, '✕'))));
      pick.replaceChildren(h('option', { value: '' }, 'Add a settlement…'), ...w.settlements.filter((s) => !ids.has(s.id) && seen(s)).sort(names).map((s) => h('option', { value: s.id }, s.name)));
      const realm = t.key ? t.name : l.realm || '', others = realm ? under.filter((s) => key(s.owner) !== key(realm)) : [];
      claim.replaceChildren(...(others.length ? [UI.buttons([{ label: `Make ${others.length === 1 ? others[0].name : `these ${others.length}`} part of ${realm}`, icon: 'flying-flag', title: 'Changes who they belong to, which matters in a war', action: () => { change(() => { others.forEach((s) => { s.owner = realm; }); if (MA.War) MA.War.realm(w, realm); }); live(); } }])] : []));
    }; outs.push(towns);
    pick.addEventListener('change', () => { pick.blur(); const s = w.settlements.find((q) => q.id === pick.value); if (!s) return; change(() => { if (t.key) { s.owner = t.name; if (d.follow) return; } custom(); Land.addTown(d, s); }); live(); redraw(); });
    for (const el of [count, list, h('label', { class: 'fld' }, pick), claim]) box.appendChild(el);
    box.appendChild(UI.buttons([{ label: 'Fit around its settlements', title: 'Redraws the boundary around every settlement in the list', action: () => { const all = Land.under(w, d); if (!all.length) { MA.dom.toast('Add a settlement first.'); return; } change(() => { custom(); Land.fit(w, d, all); }); live(); redraw(); } }, { label: 'Remove land', danger: true, icon: 'trash-can', action: () => { change(() => { delete t.box.land; if (t.key) t.box.noLand = true; }); UI.refreshPanel(); redraw(); MA.dom.toast(`${t.name} no longer has any land on the map. Press Ctrl+Z to undo.`); } }]));
    live = () => outs.forEach((f) => f()); live(); return box;
  };

  // a realm opened by itself, from the War panel or a settlement
  L.realmPanel = (ed, k) => {
    const w = world(), t = realmTarget(w, k), l = t.leader, el = h('div', { class: 'ld-panel' }, h('button', { type: 'button', class: 'ld-back', onclick: () => L.close() }, '◂ Back'), h('div', { class: 'p-head' }, h('span', { class: 'p-ico', html: MA.icon.svg('flying-flag') }), h('div', {}, h('div', { class: 'p-title' }, t.name), h('div', { class: 'p-sub' }, 'Realm'))));
    const cap = L.capitalOf(w, t.name); if (cap) el.appendChild(h('p', { class: 'ld-line' }, 'Capital: ' + cap.name)); if (l && L.visible(l)) el.appendChild(h('button', { type: 'button', class: 'ld-ruler', onclick: () => L.open(l) }, 'Ruled by ' + L.fullName(l))); el.appendChild(section(ed, t)); return el;
  };

  // ---------------------------------------------------------------- the boundary on the map
  const STYLES = [['solid', 'Solid line'], ['dashed', 'Dashed line'], ['dotted', 'Dotted line'], ['none', 'No line']];
  // the land open in the sidebar, if there is any
  const active = (ed) => { const w = world(), k = L.shownRealm(ed), l = L.shown(ed), t = k ? realmTarget(w, k) : l ? targetOf(w, l) : null; if (!t || !t.box || !t.box.land) return null; t.land = t.box.land; return t; };
  L.hasLand = (ed) => !!active(ed);
  const grips = (ed, d) => { const g = 30 / ed.view.cam.z; return { top: place(d, [0, -d.h / 2]), turn: place(d, [0, -d.h / 2 - g]), foot: place(d, [0, d.h / 2]), move: place(d, [0, d.h / 2 + g]) }; };
  const hitGrip = (ed, d, x, y) => {
    const z = ed.view.cam.z, near = (p, r) => Math.hypot(p[0] - x, p[1] - y) < r / z; const n = Land.nodes(d), i = n.findIndex((p) => near(p, 9)); if (i >= 0) return { kind: 'node', i };
    const g = grips(ed, d); if (near(g.turn, 11)) return { kind: 'turn' }; if (near(g.move, 12)) return { kind: 'move' }; if (n.length >= MOST) return null; const line = Land.outline(d), m = n.findIndex((_, k) => near(line[k * STEP + STEP / 2], 7)); return m < 0 ? null : { kind: 'add', i: m };
  };
  const CURSOR = { node: 'move', add: 'copy', turn: 'rotate', move: 'grab' };
  const cursor = (k) => { app().canvas.style.cursor = (MA.Cursors && MA.Cursors[k]) || k; };
  // the fill and the border, the same whether it is being edited or not
  const paint = (ctx, d, color, z, line, least) => {
    ctx.lineJoin = ctx.lineCap = 'round'; ctx.setLineDash([]); ctx.beginPath(); line.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); const fill = d.fill == null ? 0.14 : d.fill; if (fill) { ctx.fillStyle = U.rgba(color, fill); ctx.fill(); }
    const style = d.style || 'solid', lw = d.line || 2.6; if (style === 'none') { if (least) { ctx.strokeStyle = U.rgba(color, 0.5); ctx.lineWidth = 1 / z; ctx.stroke(); } return; }
    if (style === 'solid') { ctx.strokeStyle = 'rgba(255,248,225,0.85)'; ctx.lineWidth = (lw + 2.4) / z; ctx.stroke(); } if (style === 'dashed') ctx.setLineDash([lw * 4 / z, lw * 3 / z]); if (style === 'dotted') ctx.setLineDash([0.01, lw * 2.4 / z]); ctx.strokeStyle = color; ctx.lineWidth = lw / z; ctx.stroke(); ctx.setLineDash([]);
  };
  // every boundary that is set to always show, drawn into the map itself (war-ui.js calls this)
  Land.draw = (ctx, w, z, exporting) => {
    const ed = app().worldEd, open = !exporting && ed && ed.world === w && active(ed), one = (d, color) => { if (!d || !d.show || (open && open.land === d)) return; ctx.save(); paint(ctx, d, color, z, Land.outline(d)); ctx.restore(); };
    if (w.war) for (const k in w.war.realms) one(w.war.realms[k].land, w.war.realms[k].color); for (const l of L.list(w)) if (l.land && !Land.realmOf(w, l) && !L.gone(l) && L.visible(l)) one(l.land, l.land.color || COLORS[0]);
  };
  const drawLand = (ctx, ed, t) => {
    const w = ed.world, d = t.land, z = ed.view.cam.z, color = colorOf(t, d), line = Land.outline(d); ed.view.apply(ctx); ctx.save(); paint(ctx, d, color, z, line, true);
    for (const s of Land.under(w, d)) { if (s.hidden && !app().dmMode) continue; ctx.beginPath(); ctx.arc(s.x, s.y, (ed.stlSize(s) * 0.62 + 2) / z, 0, 7); ctx.strokeStyle = 'rgba(255,248,225,0.85)'; ctx.lineWidth = 4.5 / z; ctx.stroke(); ctx.strokeStyle = color; ctx.lineWidth = 2.4 / z; ctx.stroke(); }
    const g = grips(ed, d); ctx.strokeStyle = color; ctx.lineWidth = 1.4 / z; for (const [a, b] of [[g.top, g.turn], [g.foot, g.move]]) { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
    const dot = (p, r, fill) => { ctx.beginPath(); ctx.arc(p[0], p[1], r / z, 0, 7); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = '#2a1d10'; ctx.lineWidth = 1.5 / z; ctx.stroke(); };
    const n = Land.nodes(d); if (n.length < MOST) n.forEach((_, i) => dot(line[i * STEP + STEP / 2], 3, 'rgba(246,234,208,0.75)')); n.forEach((p) => dot(p, 6, '#f6ead0')); dot(g.turn, 7, '#d4a017'); dot(g.move, 9, '#f6ead0');
    // a small cross on the grip that moves it all
    const a = 5.5 / z; ctx.lineWidth = 1.8 / z; ctx.beginPath(); ctx.moveTo(g.move[0] - a, g.move[1]); ctx.lineTo(g.move[0] + a, g.move[1]); ctx.moveTo(g.move[0], g.move[1] - a); ctx.lineTo(g.move[0], g.move[1] + a); ctx.stroke(); ctx.restore();
  };

  const P = MA.WorldEditor.prototype;
  const copy = (d) => Object.assign({}, d, { pts: d.pts.map((p) => p.slice()) });
  wrap(P, 'renderOverlay', function (base, ctx) { const r = base.call(this, ctx); const l = active(this); if (l) drawLand(ctx, this, l); return r; });
  wrap(P, 'pointerDown', function (base, e, wx, wy, sx, sy) {
    const l = e.button === 0 && this.tool === 'select' && active(this), g = l && hitGrip(this, l.land, wx, wy); if (!g) return base.call(this, e, wx, wy, sx, sy);
    this.downAt = [sx, sy]; this.moved = false; this.drag = { kind: 'land', l, g, from: copy(l.land), start: [wx, wy], even: false };
  });
  wrap(P, 'pointerMove', function (base, e, wx, wy, sx, sy) {
    const q = this.drag;
    if (!q || q.kind !== 'land') { const l = !q && this.tool === 'select' && active(this), g = l && hitGrip(this, l.land, wx, wy); if (!g) return base.call(this, e, wx, wy, sx, sy); this.cursor = [wx, wy]; this.app.hoverTip(null); cursor(CURSOR[g.kind]); return; }
    this.cursor = [wx, wy]; if (Math.hypot(sx - this.downAt[0], sy - this.downAt[1]) > 3) this.moved = true; if (!this.moved) return; const d = q.l.land, w = this.world;
    if (!q.cp) { this.checkpoint(); q.cp = true; q.l.land.follow = false; delete q.l.land.auto; q.from = copy(q.l.land); if (q.g.kind === 'add') { const n = Land.outline(d)[q.g.i * STEP + STEP / 2], ls = locals(d); ls.splice(q.g.i + 1, 0, unplace(d, n[0], n[1])); setLocals(d, ls); d.shape = 'custom'; q.g = { kind: 'node', i: q.g.i + 1 }; q.from = copy(d); } }
    if (q.g.kind === 'node' && q.even !== e.shiftKey) { q.even = e.shiftKey; q.from = copy(d); }
    const f = q.from; Object.assign(d, copy(f)); // always from where the drag began, so nothing drifts
    if (q.g.kind === 'move') { d.x = U.clamp(f.x + wx - q.start[0], 0, w.W); d.y = U.clamp(f.y + wy - q.start[1], 0, w.H); cursor('grabbing'); }
    else if (q.g.kind === 'turn') { const step = e.shiftKey ? Math.PI / 12 : Math.PI / 180, a = Math.round((Math.atan2(wy - f.y, wx - f.x) + Math.PI / 2) / step) * step; d.rot = Math.atan2(Math.sin(a), Math.cos(a)); cursor('rotate'); }
    else {
      const ls = locals(f), at = unplace(f, wx, wy); cursor('move');
      if (e.shiftKey) { const most = Math.max(w.W, w.H) * 2.4, k = U.clamp(Math.hypot(at[0], at[1]) / Math.max(1e-6, Math.hypot(ls[q.g.i][0], ls[q.g.i][1])), MIN / Math.min(f.w, f.h), most / Math.max(f.w, f.h)); d.w = f.w * k; d.h = f.h * k; } else { ls[q.g.i] = at; setLocals(d, ls); d.shape = 'custom'; }
    }
    if (live) live(); this.app.requestOverlay();
  });
  wrap(P, 'pointerUp', function (base, e, wx, wy) {
    const q = this.drag; if (q && q.kind === 'land') { this.drag = null; this.app.canvas.style.cursor = ''; if (q.cp) this.app.changed(); if (live) live(); this.app.requestOverlay(); return; }
    const l = active(this), r = base.call(this, e, wx, wy); if (l && !this.moved && this.tool === 'select' && !this.sel && !this.hitTest(wx, wy)) L.close(true); return r; // a click on empty map lets go of the leader
  });
  wrap(P, 'resize', function (base, nW, nH) { const w = this.world, dx = Math.floor((nW - w.W) / 2), dy = Math.floor((nH - w.H) / 2); const r = base.call(this, nW, nH); for (const o of L.list(w).concat(Object.values((w.war || {}).realms || {}))) if (o.land) { o.land.x += dx; o.land.y += dy; if (o.land.fk) o.land.fk = 'moved'; } Land.sync(w); return r; });
  if (MA.Menu) wrap(MA.Menu, 'openCanvas', function (base, cx, cy, wx, wy, ...rest) {
    const ed = app().ed, l = ed && ed.kind === 'world' && active(ed), g = l && hitGrip(ed, l.land, wx, wy); if (!g || g.kind !== 'node') return base.call(this, cx, cy, wx, wy, ...rest); const d = l.land;
    if (d.pts.length < 4) { MA.dom.toast('A boundary needs at least three nodes.'); return; } ed.checkpoint(); d.follow = false; delete d.auto; const ls = locals(d); ls.splice(g.i, 1); setLocals(d, ls); d.shape = 'custom'; app().changed(); if (live) live(); app().requestOverlay();
  });
  // links, new owners and moved settlements are caught after every change; a town that falls in a war at once
  wrap(L, 'sync', function (base, w) { const r = base.call(this, w); if (Land.sync(w) && app()) app().requestRender(); return r; });
  if (MA.War) MA.War.listeners.push((type) => { if (type === 'capture' && Land.sync(world())) app().requestRender(); });
  // settlements say whose land they stand on
  L.landLine = (w, s) => { const ls = Land.rulersOf(w, s).filter(L.visible); return ls.length ? 'Under the rule of ' + ls.map(L.fullName).join(' and ') : ''; };
})(window.MA);
