/* D&D Map Builder - world roads that run through a settlement
   The town plan decides which roads exist inside a town (3D Explore draws only town.lines inside the town
   and clips world roads at 0.9 of the town ellipse). Where a world road or trail crosses a settlement,
   the crossing is added to the plan as an ordinary street tagged fromWorld: '<world line id>'.
   Deleting it removes it from that town only and records the id in town.removedWorldRoads, so it does not come back.
   MA.ThroughRoads.frame() matches the town placement in js/explore/gen.js (CELL 32 m, scale from the nearest
   settlement, north up). */
'use strict';
(function (MA) {
  const U = MA.util, D = MA.draw;
  const CELL = 32, FT = 0.3048, CUT = 0.9;
  const TR = MA.ThroughRoads = {
    CELL, FT, CUT,
    size(stl, town) { if (town) return [town.W, town.H]; const d = MA.SETTLEMENTS[stl.type] || MA.SETTLEMENTS.village; return (d.size || [960, 720]).slice(); },
    frame(world, stl, town) {
      const [W, H] = TR.size(stl, town); let nearest = 1e9; for (const o of world.settlements) if (o !== stl) nearest = Math.min(nearest, Math.hypot(o.x - stl.x, o.y - stl.y) * CELL);
      const Wm = W * FT, Hm = H * FT; const scale = U.clamp(nearest * 0.48 / (Math.hypot(Wm, Hm) / 2), 0.45, 1); const k = CELL / (FT * scale); // town feet per world cell
      return { W, H, k, scale, toTown: (cx, cy) => [(cx - stl.x) * k + W / 2, (cy - stl.y) * k + H / 2], toCell: (fx, fy) => [(fx - W / 2) / k + stl.x, (fy - H / 2) / k + stl.y], rx: W / 2 / k, ry: H / 2 / k };
    },
    // pieces of world roads / trails inside the settlement, in town feet
    crossings(world, stl, town) {
      const F = TR.frame(world, stl, town); const out = []; const q = (p) => Math.hypot((p[0] - F.W / 2) / (F.W / 2), (p[1] - F.H / 2) / (F.H / 2));
      for (const ln of world.lines || []) {
        if ((ln.kind !== 'road' && ln.kind !== 'trail') || !ln.points || ln.points.length < 2) continue;
        // quick reject in cells
        const pad = Math.max(F.rx, F.ry) * 1.2; if (!ln.points.some((p, i) => i < ln.points.length - 1 && segNear(p, ln.points[i + 1], stl.x, stl.y, pad))) continue;
        const pts = D.smoothPts(ln.points, 3).map((p) => F.toTown(p[0], p[1])); const pieces = []; let cur = null;
        for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1]; const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 12));
          for (let s = (i ? 1 : 0); s <= n; s++) { const t = s / n; const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; const inside = q(p) < CUT + 0.02;
            if (inside) { if (!cur) cur = []; cur.push(p); } else if (cur) { cur.push(p); pieces.push(cur); cur = null; } } }
        if (cur) pieces.push(cur);
        for (const pc of pieces) if (pc.length >= 2) { const simp = MA.geom.simplify ? MA.geom.simplify(pc, 4) : pc; out.push({ line: ln, points: simp.map((p) => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]) }); }
      }
      return out;
    },
    // roads crossing a settlement on the world map (before or after it has a town): unique world lines
    roadsThrough(world, stl) { const town = stl.townId && world.towns ? world.towns[stl.townId] : null; const seen = new Map(); for (const c of TR.crossings(world, stl, town)) if (!seen.has(c.line.id)) seen.set(c.line.id, c.line); return [...seen.values()]; },
    // add missing crossings to the town plan. Returns the world lines that were added.
    sync(world, stl, town) {
      if (!town || !world) return []; town.lines = town.lines || []; const removed = new Set(town.removedWorldRoads || []); const have = new Set(town.lines.filter((l) => l.fromWorld).map((l) => l.fromWorld));
      // a removed id whose line is back (undo) is no longer removed
      if (town.removedWorldRoads) town.removedWorldRoads = town.removedWorldRoads.filter((id) => !have.has(id));
      const added = []; for (const c of TR.crossings(world, stl, town)) { const id = c.line.id; if (removed.has(id) || have.has(id)) continue; const kind = c.line.kind === 'trail' ? 'path' : 'road';
        town.lines.push({ id: U.uid('ln'), kind, points: c.points, width: MA.TOWN_LINES[kind].width, closed: false, name: c.line.name || '', fromWorld: id }); if (!added.includes(c.line)) added.push(c.line); }
      // add the new ones once per world line (several pieces count once)
      for (const l of added) have.add(l.id); return added;
    },
    noteRemoved(town, lineObj) { if (!town || !lineObj || !lineObj.fromWorld) return; const still = (town.lines || []).some((l) => l !== lineObj && l.fromWorld === lineObj.fromWorld); if (still) return; town.removedWorldRoads = town.removedWorldRoads || []; if (!town.removedWorldRoads.includes(lineObj.fromWorld)) town.removedWorldRoads.push(lineObj.fromWorld); },
    restore(world, stl, town, id) { town.removedWorldRoads = (town.removedWorldRoads || []).filter((x) => x !== id); return TR.sync(world, stl, town); },
    nameOf(world, id) { const l = (world.lines || []).find((x) => x.id === id); return l ? (l.name || (l.kind === 'trail' ? 'A trail' : 'A road')) : 'A road that is no longer on the world map'; },
  };
  function segNear(a, b, x, y, r) { return MA.geom.distToSeg(x, y, a[0], a[1], b[0], b[1]) < r; }
  const names = (lines) => { const n = lines.map((l) => l.name ? l.name : (l.kind === 'trail' ? 'a trail' : 'a road')); return n.length === 1 ? n[0] : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1]; };

  // ---------------------------------------------------------------- world map: warn when a settlement sits on roads
  const WE = MA.WorldEditor.prototype;
  WE.warnRoads = function (s) {
    const ls = TR.roadsThrough(this.world, s); if (!ls.length) return;
    const nm = names(ls); MA.dom.toast(`Heads up: ${nm.charAt(0).toUpperCase() + nm.slice(1)} ${ls.length > 1 ? 'run' : 'runs'} through ${s.name}. ${ls.length > 1 ? 'They' : 'It'} will appear as ${ls.length > 1 ? 'streets' : 'a street'} on the town plan, where you can remove ${ls.length > 1 ? 'them' : 'it'}.`, 'warn');
  };
  const oPlace = WE.placeSettlement; WE.placeSettlement = function (type, wx, wy) { const n0 = this.world.settlements.length; const r = oPlace.call(this, type, wx, wy); if (this.world.settlements.length > n0) this.warnRoads(this.world.settlements[this.world.settlements.length - 1]); return r; };
  const oUp = WE.pointerUp; WE.pointerUp = function (e, wx, wy) { const d = this.drag; const r = oUp.call(this, e, wx, wy); if (d && d.kind === 'move' && d.type === 'settlement' && d.cp && d.obj) this.warnRoads(d.obj); return r; };
  // the selected settlement shows its footprint (where the town plan reaches on the land) and the roads crossing it
  const oOver = WE.renderOverlay; WE.renderOverlay = function (ctx) {
    const r = oOver.call(this, ctx); const s = this.sel && this.sel.type === 'settlement' ? this.getSel() : null; if (!s || (this.multiList && this.multiList())) return r;
    const town = s.townId && this.world.towns ? this.world.towns[s.townId] : null; const F = TR.frame(this.world, s, town); const z = this.view.cam.z; if (F.rx * z < 6) return r;
    this.view.apply(ctx); ctx.save(); ctx.setLineDash([5 / z, 4 / z]); ctx.lineWidth = 1.4 / z; ctx.strokeStyle = 'rgba(212,160,23,0.85)'; ctx.beginPath(); ctx.ellipse(s.x, s.y, F.rx * CUT, F.ry * CUT, 0, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    const removed = new Set(town && town.removedWorldRoads || []);
    for (const c of TR.crossings(this.world, s, town)) { const off = removed.has(c.line.id); ctx.strokeStyle = off ? 'rgba(139,26,26,0.8)' : 'rgba(212,160,23,0.95)'; ctx.lineWidth = (off ? 2 : 3.5) / z; if (off) ctx.setLineDash([3 / z, 3 / z]); ctx.beginPath(); c.points.forEach((p, i) => { const q = F.toCell(p[0], p[1]); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.stroke(); ctx.setLineDash([]); }
    ctx.restore(); return r;
  };

  // ---------------------------------------------------------------- town editor: add crossings, remember removals
  const TE = MA.TownEditor && MA.TownEditor.prototype;
  if (TE) {
    const oOpen = TE.open; TE.open = function (world, stl, town) { const r = oOpen.apply(this, arguments); try { const added = TR.sync(world, stl, town); if (added.length) { const nm = names(added); setTimeout(() => MA.dom.toast(`${nm.charAt(0).toUpperCase() + nm.slice(1)} from the world map ${added.length > 1 ? 'run' : 'runs'} through ${stl.name}, so ${added.length > 1 ? 'they were' : 'it was'} added as ${added.length > 1 ? 'streets' : 'a street'}. Select one and press Delete (or right-click → Delete) to remove it from this town only.`, 'warn'), 600); this.app && this.app.changed && this.app.changed(); } } catch (e) { console.error(e); } return r; };
    const oDel = TE.deleteSel; TE.deleteSel = function (quiet) { const o = this.getSel(); const fw = o && this.sel && this.sel.type === 'line' && o.fromWorld ? o : null; const n0 = this.town.lines.length; const r = oDel.call(this, quiet); if (fw && this.town.lines.length < n0) TR.noteRemoved(this.town, fw); return r; };
    const oDelM = TE.deleteMulti; if (oDelM) TE.deleteMulti = function () { const ml = this.multiList(); const fws = ml ? ml.filter((m) => m.type === 'line' && m.o.fromWorld && !this.posLocked('line', m.o)).map((m) => m.o) : []; const r = oDelM.call(this); for (const l of fws) if (!this.town.lines.includes(l)) TR.noteRemoved(this.town, l); return r; };
  }

  // ---------------------------------------------------------------- panels
  const UI = MA.ui, h = MA.dom.h;
  if (UI && UI.propsPanel) {
    const orig = UI.propsPanel;
    UI.propsPanel = (ed) => {
      const el = orig(ed);
      try {
        const app = MA.app;
        if (ed && ed.kind === 'world' && ed.sel && ed.sel.type === 'settlement' && !(ed.multiList && ed.multiList())) { const s = ed.getSel(); if (s) { const ls = TR.roadsThrough(ed.world, s); if (ls.length) { const town = s.townId && ed.world.towns ? ed.world.towns[s.townId] : null; const rem = new Set(town && town.removedWorldRoads || []);
          const box = h('div', { class: 'tr-box' }, h('div', { class: 'form-h' }, 'Roads through here'));
          for (const l of ls) box.appendChild(h('div', { class: 'tr-row' + (rem.has(l.id) ? ' off' : '') }, h('span', { html: MA.icon.svg(l.kind === 'trail' ? 'stone-path' : 'road') }), h('span', {}, (l.name || (l.kind === 'trail' ? 'Trail' : 'Road')) + (rem.has(l.id) ? ' (removed from the town)' : ''))));
          box.appendChild(h('p', { class: 'hint' }, 'World roads stop at the edge of the town (the dashed ring). Inside, they become streets on the town plan, where you can keep, reshape or remove them.'));
          box.appendChild(UI.buttons([{ label: 'Open the town plan', icon: 'medieval-village-01', action: () => app.enterTown(s) }])); el.appendChild(box); } } }
        if (ed && ed.kind === 'town' && ed.town) {
          const o = ed.sel && ed.sel.type === 'line' ? ed.getSel() : null;
          if (o && o.fromWorld) el.insertBefore(h('div', { class: 'tr-box' }, h('p', { class: 'hint' }, `This street is part of ${TR.nameOf(ed.world, o.fromWorld)} from the world map. You can reshape it freely. Deleting it removes it from this town only: the road stays on the world map and stops at the town's edge.`), UI.buttons([{ label: 'Remove from this town', danger: true, icon: 'trash-can', action: () => ed.deleteSel() }])), el.children[1] || null);
          if (!ed.sel) { const fw = (ed.town.lines || []).filter((l) => l.fromWorld); const rem = ed.town.removedWorldRoads || []; if (fw.length || rem.length) { const box = h('div', { class: 'tr-box' }, h('div', { class: 'form-h' }, 'Roads from the world map'));
            const seen = new Set(); for (const l of fw) { if (seen.has(l.fromWorld)) continue; seen.add(l.fromWorld); box.appendChild(h('div', { class: 'tr-row' }, h('span', { html: MA.icon.svg('road') }), h('span', {}, TR.nameOf(ed.world, l.fromWorld)), h('button', { class: 'btn mini', onclick: () => ed.select({ type: 'line', id: l.id }) }, 'Select'), h('button', { class: 'btn mini danger', onclick: () => { ed.checkpoint(); const ids = new Set(ed.town.lines.filter((x) => x.fromWorld === l.fromWorld).map((x) => x.id)); ed.town.lines = ed.town.lines.filter((x) => !ids.has(x.id)); TR.noteRemoved(ed.town, l); ed.select(null); app.changed(); } }, 'Remove'))); }
            for (const id of rem) box.appendChild(h('div', { class: 'tr-row off' }, h('span', { html: MA.icon.svg('road') }), h('span', {}, TR.nameOf(ed.world, id) + ' (removed)'), h('button', { class: 'btn mini', onclick: () => { ed.checkpoint(); TR.restore(ed.world, ed.stl, ed.town, id); app.changed(); MA.ui.refreshPanel(); } }, 'Put back')));
            box.appendChild(h('p', { class: 'hint' }, 'These world roads cross this town. They are ordinary streets here: reshape them, or remove them from this town only.')); el.appendChild(box); } }
        }
      } catch (e) { console.error(e); }
      return el;
    };
  }
  const css = document.createElement('style'); css.textContent = '.tr-box{margin-top:10px}.tr-row{display:flex;align-items:center;gap:6px;padding:3px 0;font-size:13px}.tr-row svg{width:16px;height:16px;flex:none}.tr-row>span:nth-child(2){flex:1}.tr-row.off{opacity:.6;text-decoration:line-through}.tr-row.off button{text-decoration:none}.btn.mini{padding:2px 8px;font-size:12px;min-height:0}';
  document.head.appendChild(css);
})(window.MA);
