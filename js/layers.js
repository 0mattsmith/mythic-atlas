/* D&D Map Builder - the Layers panel (groups, your own layers, per-object rows with locks) and the
   "Lore, secrets & locking" section added to every object's properties. */
'use strict';
(function (MA) {
  const U = MA.util, { h } = MA.dom; const UI = MA.ui;
  const NO_ALPHA = new Set(['terrain', 'symbols', 'grid', 'ground', 'rock', 'sections']), NO_LOCK = new Set([...NO_ALPHA, 'settlementNames']); // a settlement's name moves with it
  const open = {}; // expanded groups, per level
  let showAll = {};

  // every selectable thing on this level, as { type, o }
  const objectsOf = (ed) => {
    if (ed.kind === 'world') { const w = ed.world; return [].concat(w.settlements.map((o) => ({ type: 'settlement', o })), w.markers.map((o) => ({ type: 'marker', o })), w.labels.map((o) => ({ type: 'label', o })), w.lines.map((o) => ({ type: 'line', o }))); }
    const s = ed.scene; if (!s) return []; return [].concat(s.objects.map((o) => ({ type: 'obj', o })), s.lines.map((o) => ({ type: 'line', o })), s.polys.map((o) => ({ type: 'poly', o })));
  };
  const pretty = (k) => String(k || '').replace(/[_:-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  const nameOf = (ed, type, o) => {
    if (o.name) return o.name; if (o.text) return o.text; if (o.type === 'ore' && MA.Ores) return MA.Ores.nameOf(o);
    if (ed.kind === 'world') { if (type === 'settlement') return (MA.SETTLEMENTS[o.type] || {}).name || 'Settlement'; if (type === 'marker') return (MA.MARKERS[o.type] || {}).name || 'Marker'; if (type === 'line') return (MA.WORLD_LINES[o.kind] || {}).name || 'Line'; }
    if (type === 'obj') { const d = (o.kind === 'building' && MA.BUILDINGS[o.type]) || (o.kind === 'decor' && MA.DECOR && MA.DECOR[o.type]) || (o.kind === 'furniture' && MA.FURNITURE && MA.FURNITURE[o.type]) || (o.kind === 'poi' && MA.POIS && MA.POIS[o.type]); return (d && d.name) || pretty(o.type || o.kind); }
    if (type === 'line') { const d = ed.lineDef ? ed.lineDef(o.kind) : null; return (d && d.name) || pretty(o.kind) || 'Line'; }
    return pretty(o.kind) || 'Area';
  };
  const centreOf = (o) => { if (o.points && o.points.length) { let x = 0, y = 0; for (const p of o.points) { x += p[0]; y += p[1]; } return [x / o.points.length, y / o.points.length]; } return [o.x, o.y]; };
  const goTo = (ed, type, o) => { const [x, y] = centreOf(o); const v = ed.view; ed.app.animateCam(v, { x, y, z: Math.max(v.cam.z, ed.kind === 'world' ? 8 : v.cam.z) }, 450); ed.select({ type, id: o.id }); };
  const nextLock = (l) => (!l ? 'pos' : l === 'pos' ? 'sel' : null);
  const lockBtn = (cur, onclick, small) => h('button', { class: 'lyr-ico lock' + (cur ? ' on ' + cur : '') + (small ? ' sm' : ''), title: cur === 'pos' ? 'Position locked (click: lock selection too)' : cur === 'sel' ? 'Selection locked (click: unlock)' : 'Unlocked (click: lock position)', html: MA.icon.svg(cur ? 'padlock' : 'padlock-open'), onclick });

  const Layers = MA.Layers = {
    panel(ed) {
      const app = MA.app; const wrap = h('div', { class: 'layers' }); const st = ed.layerState(); if (ed.kind !== 'world' && ed.settings && !ed.settings.layers) ed.settings.layers = {};
      const L = ed.kind === 'world' ? ed.world.settings.layers : ed.settings.layers || {}; const lvl = app.mode;
      wrap.appendChild(h('div', { class: 'p-head' }, h('span', { class: 'p-ico', html: MA.icon.svg('stack') }), h('div', {}, h('div', { class: 'p-title' }, 'Layers'), h('div', { class: 'p-sub' }, 'Show, hide, lock and fade parts of the map'))));
      const list = ed.layerList(); const objs = objectsOf(ed); const byGroup = {}; for (const it of objs) { const k = ed.groupKey(it.type, it.o); (byGroup[k] = byGroup[k] || []).push(it); }
      const save = () => { app.changed(); UI.refreshPanel(); app.requestRender(); };
      const objRows = (items, key) => {
        const box = h('div', { class: 'lyr-objs' }); const lim = showAll[key] ? items.length : 120;
        for (const it of items.slice(0, lim)) { const o = it.o; const selected = ed.sel && ed.sel.id === o.id;
          box.appendChild(h('div', { class: 'lyr-obj' + (selected ? ' sel' : '') + (o.hidden ? ' dm' : '') },
            h('button', { class: 'lyr-name', title: 'Select and go to it', onclick: () => goTo(ed, it.type, o) }, nameOf(ed, it.type, o)),
            'hidden' in o || it.type === 'settlement' || it.type === 'marker' || it.type === 'obj' ? h('button', { class: 'lyr-ico sm' + (o.hidden ? ' on' : ''), title: o.hidden ? 'Hidden from players (click to show to players)' : 'Shown to players (click to hide from players)', html: MA.icon.svg(o.hidden ? 'hidden' : 'eye-target'), onclick: () => { ed.checkpoint(); o.hidden = !o.hidden; save(); } }) : null,
            lockBtn(MA.Lock.own(ed, it.type, o), () => { ed.checkpoint(); const n = nextLock(MA.Lock.own(ed, it.type, o)); ed._fresh = null; MA.Lock.write(it.type, o, n); if (n === 'sel' && ed.sel && ed.sel.id === o.id) ed.sel = null; save(); }, true))); }
        if (items.length > lim) box.appendChild(h('button', { class: 'btn lyr-more', onclick: () => { showAll[key] = true; UI.refreshPanel(); } }, `Show all ${items.length}`));
        return box;
      };
      const groupRow = (key, label, opts) => {
        const items = opts.items || []; const isOpen = open[lvl + ':' + key]; const shown = opts.shown(); const lock = opts.lock();
        const row = h('div', { class: 'lyr' + (shown ? '' : ' off') + (isOpen ? ' open' : '') });
        row.appendChild(h('button', { class: 'lyr-ico eye' + (shown ? ' on' : ''), title: 'Show / hide (Alt+click: show only this layer)', html: MA.icon.svg(shown ? 'eye-target' : 'hidden'), onclick: (e) => opts.toggle(e.altKey) }));
        row.appendChild(h('button', { class: 'lyr-label', title: items.length ? 'Show the things on this layer' : '', onclick: () => { if (!items.length && !opts.alpha) return; open[lvl + ':' + key] = !isOpen; UI.refreshPanel(); } }, h('span', { class: 'lyr-caret' }, items.length || opts.alpha ? (isOpen ? '▾' : '▸') : ''), h('span', { class: 'lyr-t' }, label), items.length ? h('span', { class: 'lyr-n' }, String(items.length)) : null));
        if (opts.lockable !== false) row.appendChild(lockBtn(lock, () => opts.setLock(nextLock(lock))));
        if (opts.extra) row.appendChild(opts.extra);
        const g = h('div', { class: 'lyr-group' }, row);
        if (isOpen) { if (opts.alpha) { const a = opts.alpha(); const out = h('span', { class: 'rng-val' }, Math.round(a * 100) + '%'); const r = h('input', { type: 'range', min: 0.1, max: 1, step: 0.05, value: a }); r.addEventListener('input', () => { out.textContent = Math.round(+r.value * 100) + '%'; opts.setAlpha(+r.value); app.requestRender(); }); r.addEventListener('change', () => app.changed()); g.appendChild(h('label', { class: 'fld lyr-alpha' }, h('span', {}, 'Opacity ', out), r)); }
          if (items.length) g.appendChild(objRows(items, lvl + ':' + key)); }
        return g;
      };
      // built-in groups, in drawing order
      wrap.appendChild(h('div', { class: 'form-h' }, 'Map layers'));
      for (const [k, label] of list) {
        if (k === 'realmNames') wrap.appendChild(h('div', { class: 'form-h' }, 'Names'));
        wrap.appendChild(groupRow(k, label, {
          items: (byGroup[k] || []).filter((it) => !it.o.layer || !ed.customOf(it.o)),
          shown: () => L[k] !== false,
          toggle: (solo) => { if (solo) { const only = list.every(([q]) => (q === k) === (L[q] !== false)); for (const [q] of list) L[q] = only ? true : q === k || q === 'grid' && L.grid !== false; } else L[k] = L[k] === false; if (ed.renderer && ed.renderer.renderAll && (k === 'terrain' || k === 'symbols')) { /* baked sheet is re-used */ } save(); },
          lock: () => ed.groupLock(k), setLock: (v) => { ed.setGroupLock(k, v); if (v === 'sel' && ed.sel) ed.sel = null; save(); },
          lockable: !NO_LOCK.has(k),
          alpha: NO_ALPHA.has(k) ? null : () => (st.layerAlpha[k] == null ? 1 : +st.layerAlpha[k]), setAlpha: (v) => { st.layerAlpha[k] = v; },
        }));
      }
      // the user's own layers
      wrap.appendChild(h('div', { class: 'form-h' }, 'Your layers'));
      if (!st.customLayers.length) wrap.appendChild(h('p', { class: 'hint' }, 'Make your own layers, such as "Session 4 events" or "Old Empire borders", then move things onto them from their properties or by right-clicking them. Hiding or locking a layer hides or locks everything on it.'));
      for (const c of st.customLayers) {
        wrap.appendChild(groupRow('c:' + c.id, c.name, {
          items: objs.filter((it) => it.o.layer === c.id),
          shown: () => c.visible !== false, toggle: () => { c.visible = c.visible === false; save(); },
          lock: () => c.lock || null, setLock: (v) => { if (v) c.lock = v; else delete c.lock; if (v === 'sel') ed.sel = null; save(); },
          alpha: () => (c.alpha == null ? 1 : +c.alpha), setAlpha: (v) => { c.alpha = v; },
          extra: h('span', { class: 'lyr-tools' },
            h('button', { class: 'lyr-ico sm', title: 'Rename layer', html: MA.icon.svg('pencil'), onclick: async () => { const n = await MA.dom.prompt('Rename layer', 'Layer name', c.name); if (n && n.trim()) { c.name = n.trim(); save(); } } }),
            h('button', { class: 'lyr-ico sm danger', title: 'Delete layer (its contents stay on the map)', html: MA.icon.svg('trash-can'), onclick: async () => { if (!(await MA.dom.confirm('Delete layer?', `Delete the layer "${c.name}"? Everything on it stays on the map and goes back to its usual layer.`))) return; for (const it of objs) if (it.o.layer === c.id) delete it.o.layer; st.customLayers = st.customLayers.filter((x) => x !== c); save(); } })),
        }));
      }
      wrap.appendChild(UI.buttons([{ label: 'New layer', icon: 'stack', action: () => this.newLayer(ed) }]));
      wrap.appendChild(h('p', { class: 'hint' }, 'Eye: show or hide (Alt+click shows only that layer). Padlock: click once to lock position, twice to lock selection, three times to unlock. Hidden layers are left out of PNG and PDF exports.'));
      return wrap;
    },
    async newLayer(ed, thenAssign) {
      const n = await MA.dom.prompt('New layer', 'Layer name', 'Layer ' + (ed.layerState().customLayers.length + 1)); if (!n || !n.trim()) return null;
      const c = { id: U.uid('lyr'), name: n.trim(), visible: true }; ed.layerState().customLayers.push(c);
      if (thenAssign) { ed.checkpoint(); thenAssign.layer = c.id; }
      MA.app.changed(); UI.refreshPanel(); MA.app.requestRender(); return c;
    },
    moveTo(ed, o, id) { ed.checkpoint(); if (id) o.layer = id; else delete o.layer; MA.app.changed(); UI.refreshPanel(); MA.app.requestRender(); },
    // "Lore, secrets & locking" for whatever is selected
    section(ed) {
      const sel = ed.sel; const o = sel && ed.getSel(); if (!o) return null; const app = MA.app; const type = sel.type;
      const box = h('div', { class: 'lore-sec' });
      box.appendChild(h('div', { class: 'form-h' }, app.dmMode ? 'Lore & secrets' : 'Lore'));
      const f = [{ k: 'lore', label: 'Lore (what players may learn)', type: 'textarea', rows: 3, ph: 'History, legends, rumours, what is common knowledge…' }];
      if (app.dmMode) f.push({ k: 'secrets', label: 'Secrets (DM only, never shown in Player view)', type: 'textarea', rows: 3, ph: 'Hidden truths, traps, twists, what is really going on…' });
      box.appendChild(UI.form(o, f));
      box.appendChild(h('div', { class: 'form-h' }, 'Layer & locking'));
      const st = ed.layerState(); const grp = (type === 'label' ? 'Names: ' : '') + (ed.layerList().find(([k]) => k === ed.groupKey(type, o)) || [null, pretty(ed.groupKey(type, o))])[1];
      const selEl = h('select', {}); selEl.appendChild(h('option', { value: '' }, grp + ' (its usual layer)')); for (const c of st.customLayers) selEl.appendChild(h('option', { value: c.id, selected: o.layer === c.id }, c.name)); selEl.appendChild(h('option', { value: '__new' }, 'New layer…'));
      selEl.addEventListener('change', () => { if (selEl.value === '__new') this.newLayer(ed, o); else this.moveTo(ed, o, selEl.value); });
      box.appendChild(h('label', { class: 'fld' }, h('span', {}, 'Layer'), selEl));
      box.appendChild(MA.Lock.controls(ed, type, o));
      return box;
    },
  };

  // swap in the new layers panel and add the lore/lock section to every properties panel
  UI.layersPanel = (ed) => Layers.panel(ed);
  const baseProps = UI.propsPanel;
  UI.propsPanel = (ed) => {
    const wrap = baseProps(ed); try { const sec = Layers.section(ed); if (sec) { const forms = wrap.querySelectorAll(':scope > .form'); const after = forms[0]; if (after && after.nextSibling) wrap.insertBefore(sec, forms.length > 1 ? forms[1] : after.nextSibling); else wrap.appendChild(sec); } } catch (e) { console.error(e); }
    return wrap;
  };
})(window.MA);
