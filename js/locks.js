/* D&D Map Builder - per-object locking and layer state, shared by every editor.
   Position lock ('pos'): the object can be selected and edited but not moved, rotated or resized.
   Selection lock ('sel'): the object cannot be selected; hovering it shows a faint dashed outline with an
   unlock button and an edit (pencil) button at its top-right corner.
   A lock can come from the object itself, from its custom layer, or from its whole layer group.
   Labels and town districts are selection-locked unless told otherwise, so they never get in the way of what is under them:
   o.unlocked frees one, and layerLocks.labels or .districts = '' frees all of them. One that was just added stays free until it
   is deselected. A locked district is reached by its name, so the streets and buildings inside it are left alone. */
'use strict';
(function (MA) {
  const U = MA.util, G = MA.geom;
  const BTN = 11; // radius of the hover buttons, in screen px

  // The names on the world map lie on layers of their own. A label belongs to one by its style; the names of settlements have one too.
  // Worlds saved while there was one layer for all labels keep what was set for it: hidden, faded or locked goes to each of the three.
  const NL = MA.NameLayers = {
    list: [['realmNames', 'Realms & kingdoms'], ['landNames', 'Lands (forests, peaks)'], ['seaNames', 'Seas & water'], ['settlementNames', 'Settlements']], labels: ['realmNames', 'landNames', 'seaNames'],
    of: (l) => (l.style === 'region' ? 'realmNames' : l.style === 'water' ? 'seaNames' : 'landNames'),
    split(s) {
      const L = s.layers || (s.layers = {}); if (L.labels === false) { for (const k of NL.labels) L[k] = false; L.labels = true; }
      for (const m of [s.layerLocks, s.layerAlpha]) if (m && m.labels !== undefined) { for (const k of NL.labels) if (m[k] === undefined) m[k] = m.labels; delete m.labels; } return s;
    },
  };
  const START_LOCKED = new Set(['labels', 'label', 'districts', ...NL.labels]); // layer groups that start out selection-locked
  const isLabel = (type, o) => type === 'label' || (type === 'obj' && !!o && o.kind === 'label');
  const isDistrict = (type, o) => type === 'poly' && !!o && o.kind === 'district';
  const startsLocked = (type, o) => isLabel(type, o) || isDistrict(type, o);

  const Mixin = {
    // settings that hold layer state for this level
    layerState() { const s = this.kind === 'world' ? this.world.settings : this.settings; if (!s) return { layers: {}, layerLocks: {}, layerAlpha: {}, customLayers: [] }; if (!s.layerLocks) s.layerLocks = {}; if (!s.layerAlpha) s.layerAlpha = {}; if (!s.customLayers) s.customLayers = []; return this.kind === 'world' ? NL.split(s) : s; },
    groupKey(type, o) {
      if (this.kind === 'world') { if (type === 'settlement') return 'settlements'; if (type === 'marker') return 'markers'; if (type === 'label') return NL.of(o); if (type === 'line') return o.kind === 'river' ? 'rivers' : o.kind === 'border' ? 'borders' : 'roads'; return type; }
      if (type === 'obj') return this.layerKeyForObj(o.kind); if (type === 'line') return this.layerKeyForLine(o); if (type === 'poly') return this.layerKeyForPoly(o); return type;
    },
    customOf(o) { if (!o || !o.layer) return null; const s = this.layerState(); return s.customLayers.find((c) => c.id === o.layer) || null; },
    lockOf(type, o) { if (!o) return null; if (o.lock) return o.lock; const c = this.customOf(o); if (c && c.lock) return c.lock; const key = this.groupKey(type, o); if (startsLocked(type, o)) return o.unlocked || this.isFresh(o) ? null : this.groupLock(key); return this.layerState().layerLocks[key] || null; },
    // the lock of a whole layer group
    groupLock(key) { const v = this.layerState().layerLocks[key]; return v === undefined && START_LOCKED.has(key) ? 'sel' : v || null; },
    setGroupLock(key, v) { const l = this.layerState().layerLocks; if (v) l[key] = v; else if (START_LOCKED.has(key)) l[key] = ''; else delete l[key]; },
    // labels and districts that were just added or pasted can be put in place before their lock takes hold
    markFresh(ids) { this._fresh = new Set(ids); },
    isFresh(o) { return !!this._fresh && this._fresh.has(o.id) && ((!!this.sel && this.sel.id === o.id) || (this.multi || []).some((m) => m.id === o.id)); },
    layerShown(type, o) { if (type === 'label' && this.kind === 'world' && this.layers[NL.of(o)] === false) return false; const c = this.customOf(o); return !c || c.visible !== false; },
    layerAlpha(type, o) { const s = this.layerState(); let a = s.layerAlpha[this.groupKey(type, o)]; a = a == null ? 1 : +a; const c = this.customOf(o); if (c && c.alpha != null) a *= +c.alpha; return a; },
    // used by hit tests: mode 'locked' finds only selection-locked objects
    hitOk(type, o, mode) { if (!this.layerShown(type, o)) return false; const sl = this.lockOf(type, o) === 'sel'; return mode === 'locked' ? sl : !sl; },
    posLocked(type, o) { const l = this.lockOf(type, o); return l === 'pos' || l === 'sel'; },
    // a selection-locked district is only reached by its name
    byName(type, o) { return isDistrict(type, o) && this.lockOf(type, o) === 'sel'; },
    nameBox(p) { if (p.nm) { const z = this.view.cam.z, n = MA.townDraw.polyName(p, z), b = MA.LabelTurn.box((p.name || '').toUpperCase(), Object.assign({ size: n.size, font: 'Cinzel', weight: 700, spacing: 0.2 }, p.nm)); return { x: n.x, y: n.y, w: Math.max(b.w, 16 / z), h: Math.max(b.h, 16 / z), rot: p.nm.a || 0 }; } const z = this.view.cam.z, n = MA.townDraw.polyName(p, z), t = (p.name || '').toUpperCase(), ctx = this.app.ctx; ctx.save(); ctx.font = `700 ${n.size}px Cinzel, serif`; const w = ctx.measureText(t).width + t.length * n.size * 0.2; ctx.restore(); return { x: n.x, y: n.y, w: Math.max(w, 24 / z), h: Math.max(n.size * 1.2, 16 / z), rot: 0 }; },
    // draw o with its layer opacity
    withAlpha(ctx, type, o, fn) { const a = this.layerAlpha(type, o); if (a >= 0.999) return fn(); ctx.save(); ctx.globalAlpha *= a; try { fn(); } finally { ctx.restore(); } },
    // outline of an object in world coordinates (a closed polygon)
    outlineOf(type, o) {
      const z = this.view.cam.z;
      const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
      const ptsBox = (pts, pad) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of pts) { if (p[0] < x0) x0 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[0] > x1) x1 = p[0]; if (p[1] > y1) y1 = p[1]; } return box(x0 - pad, y0 - pad, x1 + pad, y1 + pad); };
      if (this.kind === 'world') {
        if (type === 'settlement') { const r = this.stlSize(o) / z * 0.62; return box(o.x - r, o.y - r, o.x + r, o.y + r); }
        if (type === 'marker') { const s = 24 * MA.iconK(this.world, o) / z; return box(o.x - s * 0.6, o.y - s * 1.55, o.x + s * 0.6, o.y + s * 0.1); }
        if (type === 'label') { const lb = this.labelBox(o); return G.rectCorners({ x: o.x, y: o.y, w: lb.w + 8 / z, h: lb.h + 4 / z, rot: o.angle || 0 }); }
        if (type === 'line') return ptsBox(o.points, 4 / z);
        return box(o.x - 1, o.y - 1, o.x + 1, o.y + 1);
      }
      if (type === 'obj') { const w = o.kind === 'label' ? this.labelWidth(o) : o.w, hh = o.kind === 'label' ? this.labelHeight(o) : o.h; return G.rectCorners({ x: o.x, y: o.y, w: w + 4 / z, h: hh + 4 / z, rot: o.rot || 0 }); }
      if (this.byName(type, o)) return G.rectCorners(this.nameBox(o));
      return ptsBox(o.points, 4 / z);
    },
    // screen positions of the unlock and edit buttons for a hovered locked object
    lockButtons(type, o) { const pts = this.outlineOf(type, o).map((p) => this.view.w2s(p[0], p[1])); let x1 = -Infinity, y0 = Infinity; for (const p of pts) { if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; } y0 = Math.max(y0, BTN + 4); x1 = Math.min(x1, this.view.vw - BTN - 4); return { unlock: [x1, y0], edit: [x1 - BTN * 2 - 5, y0] }; },
    // stacking rank of a hit (lower = drawn on top), so a locked settlement wins over the road beneath it
    hitRank(hit) { if (!hit) return 99; if (this.kind === 'world') return ['settlement', 'marker', 'label', 'line'].indexOf(hit.type); if (hit.type === 'obj') { const o = this.getSel(hit); return ['label', 'poi', 'npc', 'item', 'decor', 'building', 'furniture'].indexOf(o && o.kind); } return hit.type === 'line' ? 10 : 11; },
    // pointer move helper: remember a selection-locked object under the cursor. Returns true when it sits
    // above the normal hit hv (or on its buttons), so the caller ignores hv.
    trackLockHover(wx, wy, sx, sy, hv) {
      const lh = this.lockHover; this._lockBtnHover = false;
      if (lh) { const o = this.getSel(lh); if (o) { const b = this.lockButtons(lh.type, o); if (Math.hypot(sx - b.unlock[0], sy - b.unlock[1]) < BTN + 3 || Math.hypot(sx - b.edit[0], sy - b.edit[1]) < BTN + 3) { this._lockBtnHover = true; return true; } } }
      let hit = this.hitTest(wx, wy, 'locked'); const named = !!hit && this.byName(hit.type, this.getSel(hit)); // its buttons show even over a building, which can still be clicked
      if (hit && hv && !named && (isLabel(hit.type, this.getSel(hit)) || this.hitRank(hv) <= this.hitRank(hit))) hit = null; // a locked label lets you reach whatever is under it
      const changed = (hit && hit.id) !== (lh && lh.id); this.lockHover = hit; if (changed) this.app.requestOverlay(); return !!hit && !(named && hv);
    },
    // pointer down helper: returns true when a lock button was pressed
    lockButtonDown(sx, sy) {
      const lh = this.lockHover; if (!lh) return false; const o = this.getSel(lh); if (!o) { this.lockHover = null; return false; } const b = this.lockButtons(lh.type, o);
      if (Math.hypot(sx - b.unlock[0], sy - b.unlock[1]) < BTN + 3) { MA.Lock.unlock(this, lh.type, o); this.lockHover = null; this.select({ type: lh.type, id: o.id }); return true; }
      if (Math.hypot(sx - b.edit[0], sy - b.edit[1]) < BTN + 3) { this.lockHover = null; this._fresh = null; this.select({ type: lh.type, id: o.id }); MA.ui.setTab('props'); MA.dom.toast('Editing a locked object. It stays locked in place.'); return true; }
      return false;
    },
    drawLockHover(ctx) {
      const so = this.sel && this.getSel(); if (so && this.posLocked(this.sel.type, so)) { const b = this.lockButtons(this.sel.type, so); const [x, y] = b.unlock; ctx.save(); this.view.screen(ctx); ctx.beginPath(); ctx.arc(x, y, BTN - 2, 0, 7); ctx.fillStyle = '#f6ecd2'; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = '#6b4e33'; ctx.stroke(); MA.icon.draw(ctx, 'padlock', x, y, BTN * 1.1, '#3a2817'); ctx.restore(); }
      const lh = this.lockHover; if (!lh || (this.sel && this.sel.id === lh.id)) return; const o = this.getSel(lh); if (!o) return; const z = this.view.cam.z; const pts = this.outlineOf(lh.type, o);
      ctx.save(); this.view.apply(ctx); ctx.strokeStyle = 'rgba(255,248,225,0.75)'; ctx.lineWidth = 1.2 / z; ctx.setLineDash([5 / z, 4 / z]); ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.stroke();
      ctx.strokeStyle = 'rgba(40,25,10,0.45)'; ctx.lineDashOffset = 4.5 / z; ctx.stroke(); ctx.restore();
      const b = this.lockButtons(lh.type, o); ctx.save(); this.view.screen(ctx);
      for (const [k, icon] of [['edit', 'pencil'], ['unlock', 'padlock-open']]) { const [x, y] = b[k]; ctx.beginPath(); ctx.arc(x, y, BTN, 0, 7); ctx.fillStyle = k === 'unlock' ? '#f6ecd2' : '#fbf3dc'; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = '#6b4e33'; ctx.stroke(); MA.icon.draw(ctx, icon, x, y, BTN * 1.25, k === 'unlock' ? '#7a2a1a' : '#3a2817'); }
      ctx.restore();
    },
  };

  MA.Lock = {
    install(proto) { for (const k in Mixin) if (!proto[k]) proto[k] = Mixin[k]; },
    label(l) { return l === 'pos' ? 'Position locked' : l === 'sel' ? 'Selection locked' : 'Unlocked'; },
    startsLocked,
    // the lock shown for one object: its own, or for a label or district also the one it starts out with
    own(ed, type, o) { return o.lock || (startsLocked(type, o) ? ed.lockOf(type, o) : null); },
    write(type, o, mode) { if (mode) { o.lock = mode; delete o.unlocked; } else { delete o.lock; if (startsLocked(type, o)) o.unlocked = true; } },
    set(ed, type, o, mode) { ed.checkpoint(); ed._fresh = null; this.write(type, o, mode); if (!mode && ed.lockOf(type, o)) { const why = ed.customOf(o) && ed.customOf(o).lock ? 'its layer "' + ed.customOf(o).name + '"' : 'its whole layer group'; MA.dom.toast('Still locked by ' + why + '. Unlock it in the Layers tab.'); } if (mode === 'sel' && ed.sel && ed.sel.id === o.id) ed.select(null); ed.app.changed(); MA.ui.refreshPanel(); ed.app.requestRender(); },
    unlock(ed, type, o) { ed.checkpoint(); this.write(type, o, null); const c = ed.customOf(o); if (c && c.lock) delete o.layer; if (ed.lockOf(type, o)) { const s = ed.layerState(); delete s.layerLocks[ed.groupKey(type, o)]; MA.dom.toast('Unlocked (its layer group was locked, so the whole group is unlocked now).'); } else MA.dom.toast('Unlocked.'); ed.app.changed(); MA.ui.refreshPanel(); ed.app.requestRender(); },
    // the lock control shown in the properties panel of any selected object
    controls(ed, type, o) {
      const { h } = MA.dom; const cur = this.own(ed, type, o) || ''; const inherited = !cur && ed.lockOf(type, o);
      const row = h('div', { class: 'lock-row' }, h('span', { class: 'lock-ico', html: MA.icon.svg(cur || inherited ? 'padlock' : 'padlock-open') }));
      const seg = h('div', { class: 'seg' }); for (const [v, label, tip] of [['', 'Unlocked', 'Can be selected and moved'], ['pos', 'Lock position', 'Can be selected and edited, but not moved, rotated or resized'], ['sel', 'Lock selection', 'Cannot be selected; hover it to unlock or edit']]) seg.appendChild(h('button', { class: 'seg-b' + (cur === v ? ' on' : ''), title: tip, onclick: () => this.set(ed, type, o, v || null) }, label));
      row.appendChild(seg); const wrap = h('div', { class: 'lock-wrap' }, row); if (inherited) wrap.appendChild(h('div', { class: 'hint' }, (inherited === 'sel' ? 'Selection' : 'Position') + ' locked by its layer.')); return wrap;
    },
  };
  MA.Lock.Mixin = Mixin;
  if (MA.WorldEditor) MA.Lock.install(MA.WorldEditor.prototype);
  if (MA.SceneEditor) MA.Lock.install(MA.SceneEditor.prototype);
})(window.MA);
