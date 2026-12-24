/* D&D Map Builder - abandoned mineshafts that a cave or dungeon breaks into.
   A 'mineshaft' feature in a cave leads to a mine of its own, opened in Cave View with its own sliders, layout and finds. Its way up is either
   buried (the only way out is back through the cave) or open: climbing it puts a new "Abandoned Mineshaft" on the world map.
   Saved: object.shaft = the mine's record { id, type: 'mineshaft', name, notes, open, from: cave.id, finds, caveId } while nobody has found it from
   above. Once it is on the map the record is an ordinary world marker, and object.shaft keeps only { id, from, name }. cave.way = how the shaft
   in the mine was last dressed; `way` and `wayRock` mark the shaft and the rubble in it. */
'use strict';
(function (MA) {
  const U = MA.util, UI = MA.ui, { h } = MA.dom, app = () => MA.app, NAME = 'Abandoned Mineshaft', clone = (o) => JSON.parse(JSON.stringify(o));
  const NAMES = ['', 'Main Shaft', 'Buried Shaft', 'Shaft to the Surface'], NOTES = { true: 'Daylight, a long way up. The ladder holds.', false: 'The shaft has fallen in. Nobody is getting out this way.' };
  const onMap = (w, id) => w.markers.find((m) => m.id === id) || null;
  const caveOf = (w, m) => (w.caves && (w.caves[m.caveId] || Object.values(w.caves).find((c) => c.markerId === m.id))) || null;

  // what may be found in a mine nobody has worked for a long time: one main ore, a little of another, perhaps a gem
  const leftovers = (r) => { const a = r.pick(['iron', 'copper', 'coal', 'tin', 'lead', 'silver']), kinds = { [a]: 2 }; const b = r.pick(['iron', 'coal', 'silver', 'gold', 'copper']); if (b !== a) kinds[b] = 1; if (r() < 0.4) kinds[r.pick(['ruby', 'emerald', 'sapphire', 'amethyst'])] = 1; return { kinds, rich: 1, hide: false }; };

  const S = MA.Shafts = {
    is: (m) => !!m && m.type === 'mineshaft', linked: (m) => S.is(m) && !!m.from, onMap: (w, m) => !!m && !!onMap(w, m.id),
    // the mine a mineshaft in this cave leads to. A copied mineshaft gets a mine of its own
    of(w, o, cave) {
      let k = o.shaft; const twin = k && cave.objects.find((q) => q.type === 'mineshaft' && q.shaft && q.shaft.id === k.id);
      if (k && (k.from !== cave.id || twin !== o)) { const was = onMap(w, k.id) || k, old = caveOf(w, was); k = o.shaft = Object.assign(clone(was), { id: U.uid('mk'), from: cave.id, type: 'mineshaft' }); delete k.caveId; if (old) { const c = clone(old); c.id = U.uid('cave'); c.markerId = k.id; w.caves[c.id] = c; k.caveId = c.id; } }
      const seen = k && onMap(w, k.id); if (seen) return seen;
      if (!k || !k.type) { const r = U.rng(U.hashStr(o.id)); k = o.shaft = Object.assign({ id: U.uid('mk'), name: NAME, notes: '', open: k ? true : r() < 0.5, finds: leftovers(r) }, k, { type: 'mineshaft', from: cave.id }); const c = caveOf(w, k); if (c) k.caveId = c.id; }
      return k;
    },
    // where a cave is entered from: a marker, a settlement, a town's mine, or another mineshaft
    owner(w, id) { if (!id) return null; const has = (m) => m && m.caveId === id; for (const m of w.markers) if (has(m)) return m; for (const s of w.settlements) { if (has(s)) return s; if (has(s.mine)) return MA.mineOf(s); } for (const c of Object.values(w.caves || {})) for (const o of c.objects) if (o.type === 'mineshaft' && has(o.shaft)) return o.shaft; return null; },
    // the place on the world map that this one is reached from
    top(w, m) { for (let n = 0; n < 20 && S.linked(m) && !onMap(w, m.id); n++) { const up = S.owner(w, m.from); if (!up) break; m = up; } return m; },
    // the shaft in the mine, cleared or fallen in
    dress(cave, m) {
      if (!S.linked(m)) return; const want = m.open ? 'open' : 'buried', q = cave.objects.find((o) => o.way) || cave.objects.find((o) => o.type === 'minehead'); if (!q || cave.way === want) return;
      cave.way = want; q.way = 1; cave.objects = cave.objects.filter((o) => !o.wayRock); if (NAMES.includes(q.name || '')) q.name = m.open ? 'Shaft to the Surface' : 'Buried Shaft'; if (!q.lore || q.lore === NOTES[!m.open]) q.lore = NOTES[!!m.open]; if (m.open) return;
      const g = MA.Cave.dec(cave.grid, cave.cols * cave.rows); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + 0.4, x = q.x + Math.cos(a) * 6.5, y = q.y + Math.sin(a) * 6.5, type = i % 2 ? 'boulder' : 'rubble', d = MA.CAVE_FEATURES[type]; if (g[Math.floor(y / 5) * cave.cols + Math.floor(x / 5)] === 1) cave.objects.push({ id: U.uid('ob'), kind: 'decor', type, x, y, w: d.w, h: d.h, rot: a, color: '', name: '', notes: '', wayRock: 1 }); }
    },
    setOpen(ed, m, v) { ed.checkpoint(); m.open = v; const c = caveOf(ed.world, m); if (c) S.dress(c, m); app().changed(); app().requestRender(); UI.refreshPanel(); },
    // a mine made up on the spot, for players and for Explore inside
    auto(m) { const r = U.rng(U.hashStr(m.id)), keys = MA.CaveLayouts.starts('mine').map((s) => s.key).filter((k) => k !== 'rock'); return Object.assign({ type: 'mine', size: r.pick(['small', 'small', 'medium']), fill: true, layout: r.pick(keys), mine: true }, MA.CaveFinds.usual(m), { finds: m.finds || leftovers(r), parts: 0 }); },

    // ---------------------------------------------------------------- going through
    async enter(o, auto) { const a = app(), ed = a.caveEd, m = S.of(ed.world, o, ed.cave); if (o.shaft.type) o.shaft = m; await a.enterCave(m, { via: 'cave', at: o, auto: auto || !a.dmMode }); return a.caveEd.marker === m; },
    async back() { const a = app(), ed = a.caveEd, m = ed.marker, up = S.owner(ed.world, m.from); if (!up) { MA.dom.toast('The cave it was found from is gone.'); return false; } const o = ed.world.caves[m.from].objects.find((q) => q.shaft && q.shaft.id === m.id); await a.enterCave(up, { via: S.linked(up) && !onMap(ed.world, up.id) ? 'cave' : '', begin: o && o.id }); if (o) { a.caveEd.select({ type: 'obj', id: o.id }); } return a.caveEd.marker === up; },
    // a new point on the map, on dry land near the cave
    uncover(w, m) {
      if (onMap(w, m.id)) return false; const t = S.top(w, m), r = U.rng(U.hashStr(m.id) + 5), wet = (x, y) => MA.Links.wet(w, x, y); let p = null;
      for (let n = 0; n < 240 && !p; n++) { const a = r() * 6.283, d = 2 + r() * 2 + n / 60, x = t.x + Math.cos(a) * d, y = t.y + Math.sin(a) * d; if (x < 1 || y < 1 || x > w.W - 1 || y > w.H - 1 || wet(x, y)) continue; if (w.settlements.some((s) => Math.hypot(s.x - x, s.y - y) < 2) || w.markers.some((q) => Math.hypot(q.x - x, q.y - y) < 1.5)) continue; p = [x, y]; }
      if (!p) p = [U.clamp(t.x + 1, 0, w.W), U.clamp(t.y + 1, 0, w.H)];
      app().worldEd.checkpoint(); Object.assign(m, { x: p[0], y: p[1], color: m.color || '#8b1a1a', hidden: false }); w.markers.push(m); const c = w.caves[m.from], o = c && c.objects.find((q) => q.shaft && q.shaft.id === m.id); if (o) o.shaft = { id: m.id, from: m.from, name: m.name }; return true;
    },
    async climb() { const a = app(), m = a.caveEd.marker, w = a.world; if (!m.open || a.transitioning) return; const fresh = S.uncover(w, m); a.changed(); a.worldReturn = Object.assign({}, a.worldReturn, { x: m.x, y: m.y }); await a.exitCave(); MA.dom.toast(fresh ? `You climb out into daylight. ${m.name} is now on the map.` : `You climb out at ${m.name}.`); },
    // buttons for Explore inside: what a thing there leads to
    ways(ed) {
      const m = ed.marker, w = ed.world, again = async (p) => { if (await p) MA.Rooms.open(); };
      return (o) => {
        if (o === 'in') { const up = S.linked(m) && S.owner(w, m.from); return up ? { name: 'Back to ' + (up.name || 'the cave'), label: 'Go back', say: 'The hole you came in by. Beyond it, the way you know.', run: () => again(S.back()) } : null; }
        if (o.type === 'mineshaft') return { label: 'Go in', run: () => again(S.enter(o, true)) };
        return o.type === 'minehead' && m.open && S.linked(m) && (o.way || !ed.cave.objects.some((q) => q.way)) ? { label: 'Climb up', run: () => S.climb() } : null;
      };
    },

    // ---------------------------------------------------------------- panels
    wayRow(ed, m) { return UI.form({}, [{ label: 'The way up', type: 'select', opts: [['buried', 'Buried: the only way out is back'], ['open', 'Open: it leads to the surface']], get: () => (m.open ? 'open' : 'buried'), set: (_, v) => S.setOpen(ed, m, v === 'open'), noHistory: true }], () => {}); },
    show(m) { return { label: 'Show it on the world map', icon: 'treasure-map', action: async () => { const a = app(); await a.exitToWorld(); a.worldEd.select({ type: 'marker', id: m.id }); a.animateCam(a.worldEd.view, { x: m.x, y: m.y, z: a.worldEd.view.cam.z }, 500); } }; },
    put(ed, m) { return { label: 'Put it on the world map now', icon: 'position-marker', action: () => { S.uncover(ed.world, m); app().changed(); UI.refreshPanel(); MA.dom.toast(`${m.name} is now on the world map.`); } }; },
    // the mineshaft itself, in the cave that leads to it
    objPanel(ed, o) {
      const w = ed.world, m = S.of(w, o, ed.cave), there = onMap(w, m.id), dm = app().dmMode, box = h('div', { class: 'or-sec' }, UI.buttons([{ label: 'Go into the mineshaft ▸', primary: true, icon: 'mine-wagon', action: () => S.enter(o) }]));
      if (dm) { box.appendChild(h('p', { class: 'hint' }, there ? `It leads to ${m.name}, which is on the world map.` : m.open ? 'Whoever climbs out on the other side puts it on the world map.' : 'Its way up has fallen in, so it can only be reached from here.')); if (!there) box.appendChild(S.wayRow(ed, m)); const b = there ? [S.show(m)] : m.open ? [S.put(ed, m)] : []; if (b.length) box.appendChild(UI.buttons(b)); }
      return box;
    },
    // the mine it leads to
    panel(ed) {
      const m = ed.marker, w = ed.world; if (!S.linked(m)) return null; const up = S.owner(w, m.from), there = onMap(w, m.id), dm = app().dmMode, b = [], box = h('div', { class: 'or-sec' }, h('div', { class: 'form-h' }, 'Ways out'));
      box.appendChild(h('p', { class: 'hint' }, m.open ? (there ? 'The shaft is open to the surface.' : 'The shaft is open. Climbing it puts this place on the world map.') : 'The shaft is buried. The only way out is back the way you came.')); if (dm && !there) box.appendChild(S.wayRow(ed, m));
      if (up) b.push({ label: 'Back to ' + (up.name || 'the cave'), icon: 'cave-entrance', action: () => S.back() }); if (m.open) b.push({ label: 'Climb to the surface', icon: 'stairs', action: () => S.climb() }); if (b.length) box.appendChild(UI.buttons(b)); return box;
    },
  };
})(window.MA);
