/* D&D Map Builder - moving only the icon of a settlement: "Move the icon" in its sidebar or right-click menu. While it is on, the
   boundary of the settlement is lit up and the icon can be dragged, or put down with a click, anywhere inside it. The settlement, its
   roads and its sea routes stay. Dragging a settlement in the usual way still moves the settlement itself, and its icon goes along.
   Saved: settlement.iconAt = [cells right, cells down] of the settlement; missing = the usual place. closeup.js draws it there. */
'use strict';
(function (MA) {
  const C = MA.CloseUp, UI = MA.ui, U = MA.util, WE = MA.WorldEditor.prototype, D = MA.draw, { h } = MA.dom; if (!C || !C.shift) return;
  const app = () => MA.app, wrap = (o, k, f) => { const base = o[k]; if (base) o[k] = function (...a) { return f.call(this, (...b) => base.apply(this, b), ...a); }; };
  let id = null, drawing = false; // the settlement whose icon is being moved
  const it = (ed) => { if (!id || !ed || ed.kind !== 'world') return null; const s = ed.sel && ed.sel.id === id && ed.tool === 'select' && ed.world.settlements.find((q) => q.id === id); if (!s && !drawing) id = null; return s || null; };
  const at = (ed, s) => C.shift(ed, s) || [0, 0], within = (ed, s, x, y) => { const [a, b] = C.edge(ed.world, s); return ((x - s.x) / a) ** 2 + ((y - s.y) / b) ** 2 <= 1; };
  const onIcon = (ed, s, x, y) => { const d = at(ed, s); return Math.hypot(x - s.x - d[0], y - s.y - d[1]) * ed.view.cam.z < ed.stlSize(s) / 2 + 6; };
  const again = () => { UI.refreshPanel(); app().requestRender(); };

  const IM = MA.IconMove = { on: () => !!it(app().worldEd) };
  IM.start = (s) => {
    const a = app(), ed = a.worldEd; if (a.mode !== 'world') return; if (ed.tool !== 'select') a.setTool('select'); if (!ed.sel || ed.sel.id !== s.id) ed.select({ type: 'settlement', id: s.id }); id = s.id;
    // close enough to see the boundary well
    const v = ed.view, [rx, ry] = C.edge(ed.world, s), r = Math.min(rx, ry), [sx, sy] = v.w2s(s.x, s.y), off = sx < 60 || sy < 60 || sx > v.vw - 60 || sy > v.vh - 60; if (r * v.cam.z < 80 || off) a.animateCam(v, { x: s.x, y: s.y, z: Math.min(v.maxZ, Math.max(v.cam.z, 150 / r)) }, 450); again();
  };
  IM.stop = () => { if (!id) return; id = null; app().worldEd.drag = null; MA.setCursor && MA.setCursor(''); again(); };
  IM.reset = (s) => { app().worldEd.checkpoint(); delete s.iconAt; app().changed(); again(); };
  const put = (ed, s, x, y) => { if (!ed.drag.cp) { ed.checkpoint(); ed.drag.cp = true; } s.iconAt = C.inside(ed.world, s, [x - s.x, y - s.y]).map((q) => Math.round(q * 1000) / 1000); ed.app.requestRender(); };

  wrap(WE, 'pointerDown', function (base, e, x, y, sx, sy) {
    const s = it(this); if (!s || e.button) return base(e, x, y, sx, sy); this.downAt = [sx, sy]; this.moved = false; const hold = onIcon(this, s, x, y), d = at(this, s);
    if (hold || within(this, s, x, y)) { this.drag = { kind: 'icon', hold, off: hold ? [x - s.x - d[0], y - s.y - d[1]] : [0, 0] }; if (!hold) put(this, s, x, y); MA.setCursor && MA.setCursor('grabbing'); } else this.drag = { kind: 'pan', start: [sx, sy], cam: { ...this.view.cam }, leave: true };
    return undefined;
  });
  wrap(WE, 'pointerMove', function (base, e, x, y, sx, sy) {
    const s = it(this), d = this.drag; if (!s || (d && d.kind !== 'icon')) return base(e, x, y, sx, sy); this.cursor = [x, y]; if (!d) { this.hover = null; this.app.hoverTip(null); MA.setCursor && MA.setCursor(onIcon(this, s, x, y) ? 'grab' : within(this, s, x, y) ? 'pointer' : ''); return undefined; }
    if (Math.hypot(sx - this.downAt[0], sy - this.downAt[1]) > 3) this.moved = true; if (this.moved) put(this, s, x - d.off[0], y - d.off[1]); return undefined;
  });
  wrap(WE, 'pointerUp', function (base, e, x, y, ...a) {
    const d = this.drag; if (d && d.kind === 'icon') { this.drag = null; if (d.cp) this.app.changed(); again(); return undefined; }
    if (d && d.leave) { this.drag = null; if (!this.moved) IM.stop(); else this.app.requestRender(); return undefined; } return base(e, x, y, ...a); // a click outside the boundary ends it, dragging there moves the map
  });
  wrap(WE, 'dblClick', function (base, ...a) { return it(this) ? undefined : base(...a); });
  wrap(WE, 'keyDown', function (base, e) { if (it(this) && (e.key === 'Escape' || e.key === 'Enter')) { IM.stop(); return true; } return base(e); });
  for (const k of ['popup', 'gizmoTarget', 'handleDrag']) wrap(WE, k, function (base, ...a) { return it(this) ? null : base(...a); });

  wrap(WE, 'renderOverlay', function (base, ctx) {
    const s = it(this); if (s) try {
      const z = this.view.cam.z, [rx, ry] = C.edge(this.world, s); this.view.apply(ctx); ctx.save(); ctx.beginPath(); ctx.ellipse(s.x, s.y, rx, ry, 0, 0, 7); ctx.fillStyle = 'rgba(255,240,190,.2)'; ctx.fill(); ctx.lineWidth = 5 / z; ctx.strokeStyle = 'rgba(255,248,225,.85)'; ctx.stroke(); ctx.lineWidth = 2.4 / z; ctx.strokeStyle = '#a07000'; ctx.stroke();
      D.text(ctx, 'Drag the icon anywhere in this ring', s.x, s.y - ry - 16 / z, { size: 17 / z, font: 'MedievalSharp', color: '#2a1d10', halo: 'rgba(250,243,225,.95)', haloW: 0.3 }); ctx.restore();
    } catch (e) { console.error(e); } if (!s) return base(ctx);
    const was = this.sel; this.sel = null; drawing = true; try { return base(ctx); } finally { this.sel = was; drawing = false; } // nothing else about the chosen settlement is drawn over the icon
  });

  // ---------------------------------------------------------------- the sidebar and the right-click menu
  document.addEventListener('DOMContentLoaded', () => {
    wrap(UI, 'propsPanel', function (base, ed, ...a) {
      const el = base(ed, ...a); try {
        const box = el && el.querySelector && el.querySelector('.icon-size'), s = box && ed.kind === 'world' && ed.sel && ed.sel.type === 'settlement' && ed.getSel(); if (!s) return el; const on = it(ed) === s;
        const row = UI.buttons([on ? { label: 'Done', primary: true, action: IM.stop } : { label: 'Move the icon', action: () => IM.start(s) }, s.iconAt ? { label: 'Put it back', action: () => IM.reset(s) } : null].filter(Boolean)); row.classList.add('icon-move'); box.after(row);
        if (on) row.before(h('p', { class: 'hint' }, 'Drag the icon anywhere inside the ring, or click a spot. Only the icon moves, not the settlement.'));
      } catch (e) { console.error(e); } return el;
    });
  });
  if (MA.Menu) wrap(MA.Menu, 'objectItems', function (base, ed, type, o, ...a) {
    const items = base(ed, type, o, ...a); if (type !== 'settlement' || !ed || ed.kind !== 'world') return items; const add = [{ label: 'Move the icon', icon: 'move', action: () => IM.start(o) }]; if (o.iconAt) add.push({ label: 'Put the icon back', action: () => IM.reset(o) });
    const i = items.findIndex((q) => /^(Rename|Duplicate)/.test(q.label || '')); items.splice(i < 0 ? items.length : i + 1, 0, ...add); return items;
  });
})(window.MA);
