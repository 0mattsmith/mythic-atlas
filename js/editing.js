/* D&D Map Builder - editing (Release C, part 1)
   - Handles win: a selected object's rotate / resize / point handles and the move gizmo work whatever tool is active
   - Move gizmo: red (left-right) and green (up-down) arrows plus a free-move square, on whatever is selected
   - Finer control: rotation is free by default (1°, Shift snaps to 15°), Alt switches grid snapping off while dragging
   - Multi-select (Ctrl+click, Shift+click, Shift+drag a box, the Select several tool, Ctrl+A) and groups (Ctrl+G, Ctrl+Shift+G; Alt+click picks one member)
   - Right-click a line or shape point to delete it (or add a point on the line)
   - Fill bucket for terrain on the world map
   - Custom cursors in the app's ink-and-gold style */
'use strict';
(function (MA) {
  const U = MA.util, G = MA.geom;
  const isWorld = (ed) => ed.kind === 'world';

  // ---------------------------------------------------------------- cursors
  const svgCur = (body, hx, hy, size = 32, fb = 'auto') => `url("data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 32 32'>${body}</svg>`)}") ${hx} ${hy}, ${fb}`;
  const INK = '#2a1d10', PAPER = '#f6ead0', GOLD = '#d4a017';
  const st = `stroke='${PAPER}' stroke-width='2.2' stroke-linejoin='round' paint-order='stroke'`;
  const arrow4 = (c) => `<g fill='${c}' ${st}><path d='M16 2 l5 6 h-3.2 v6.2 h6.2 v-3.2 l6 5 -6 5 v-3.2 h-6.2 v6.2 h3.2 l-5 6 -5 -6 h3.2 v-6.2 h-6.2 v3.2 l-6 -5 6 -5 v3.2 h6.2 v-6.2 h-3.2z'/></g>`;
  const CURSORS = {
    default: svgCur(`<path d='M5 3 L5 24 L10.5 19 L14 27.5 L17.6 26 L14.2 17.8 L21.5 17.5 Z' fill='${INK}' ${st}/><path d='M7.3 7.6 L7.3 18.8' stroke='${GOLD}' stroke-width='1.3'/>`, 5, 3, 32, 'default'),
    pointer: svgCur(`<path d='M11 4.5 c1.6 0 2.6 1 2.6 2.6 v7 l1.2-.2 c1.4-.2 2.4.5 2.6 1.6 l1-.1 c1.4-.1 2.3.6 2.5 1.7 l.8-.1 c1.6-.1 2.6 1 2.6 2.4 v4.3 c0 3.3-2.3 6.3-6.2 6.3 h-3 c-2.3 0-3.7-1-5-2.8 l-4.6-6.4 c-.8-1.1-.5-2.4.5-3 1-.6 2.2-.3 3 .6 l1.4 1.6 V7.1 c0-1.6 1-2.6 2.6-2.6z' fill='${INK}' ${st}/>`, 11, 4, 32, 'pointer'),
    move: svgCur(arrow4(INK) + `<circle cx='16' cy='16' r='2.2' fill='${GOLD}'/>`, 16, 16, 32, 'move'),
    grab: svgCur(`<path d='M9 13 v-3.4 c0-1.3 2.4-1.3 2.4 0 V8.2 c0-1.4 2.6-1.4 2.6 0 v-.8 c0-1.4 2.6-1.4 2.6 0 v1.1 c0-1.4 2.6-1.4 2.6 0 v6.6 c.6-1.4 3.4-1.2 2.8.8 l-2 6.3 c-.9 2.8-2.9 4.8-6 4.8 h-1.8 c-3 0-5.2-2.2-5.2-5.2z' fill='${INK}' ${st}/>`, 15, 14, 32, 'grab'),
    grabbing: svgCur(`<path d='M9 14.5 v-2.6 c0-1.2 2.3-1.2 2.3 0 v-.8 c0-1.2 2.5-1.2 2.5 0 v-.3 c0-1.2 2.5-1.2 2.5 0 v.4 c0-1.2 2.5-1.2 2.5 0 v4.4 c.6-1.2 3.2-1 2.6.8 l-1.8 5.4 c-.9 2.7-2.8 4.4-5.8 4.4 h-1.8 c-2.9 0-5-2-5-5z' fill='${INK}' ${st}/><path d='M11.3 12 v3 M13.8 11 v3.4 M16.3 10.8 v3.6 M18.8 11 v3.4' stroke='${GOLD}' stroke-width='1.1'/>`, 15, 15, 32, 'grabbing'),
    rotate: svgCur(`<g fill='none' stroke='${PAPER}' stroke-width='6' stroke-linecap='round'><path d='M24.5 12.5 A9.5 9.5 0 1 0 25.5 19'/></g><g fill='none' stroke='${INK}' stroke-width='3' stroke-linecap='round'><path d='M24.5 12.5 A9.5 9.5 0 1 0 25.5 19'/></g><path d='M27.5 5.5 L27.5 14.5 L18.8 13 Z' fill='${GOLD}' ${st}/>`, 16, 16, 32, 'alias'),
    nwse: svgCur(`<path d='M4 4 h10 l-3.6 3.6 l14 14 l3.6-3.6 v10 h-10 l3.6-3.6 l-14-14 l-3.6 3.6z' fill='${INK}' ${st}/><circle cx='16' cy='16' r='1.8' fill='${GOLD}'/>`, 16, 16, 32, 'nwse-resize'),
    nesw: svgCur(`<path d='M28 4 h-10 l3.6 3.6 l-14 14 l-3.6-3.6 v10 h10 l-3.6-3.6 l14-14 l3.6 3.6z' fill='${INK}' ${st}/><circle cx='16' cy='16' r='1.8' fill='${GOLD}'/>`, 16, 16, 32, 'nesw-resize'),
    ew: svgCur(`<path d='M2 16 l7-6.5 v4 h14 v-4 l7 6.5 -7 6.5 v-4 h-14 v4z' fill='#b8352a' ${st}/>`, 16, 16, 32, 'ew-resize'),
    ns: svgCur(`<path d='M16 2 l6.5 7 h-4 v14 h4 l-6.5 7 -6.5-7 h4 v-14 h-4z' fill='#3f8a35' ${st}/>`, 16, 16, 32, 'ns-resize'),
    cross: svgCur(`<g stroke='${PAPER}' stroke-width='4.4' stroke-linecap='round'><path d='M16 3 v9 M16 20 v9 M3 16 h9 M20 16 h9'/></g><g stroke='${INK}' stroke-width='2' stroke-linecap='round'><path d='M16 3 v9 M16 20 v9 M3 16 h9 M20 16 h9'/></g><circle cx='16' cy='16' r='1.6' fill='${GOLD}'/>`, 16, 16, 32, 'crosshair'),
    bucket: svgCur(`<path d='M6 15 L15 6 L25 16 L16 25 Z' fill='${INK}' ${st}/><path d='M9.5 15 L15 9.5 L21 15.5 Z' fill='${GOLD}'/><path d='M25 18 c2 3 3 4.5 3 6 a3 3 0 0 1-6 0 c0-1.5 1-3 3-6z' fill='#3f8fcf' ${st}/>`, 25, 27, 32, 'crosshair'),
  };
  MA.Cursors = CURSORS;
  const KEYMAP = { '': 'default', default: 'default', auto: 'default', pointer: 'pointer', move: 'move', grab: 'grab', grabbing: 'grabbing', crosshair: 'cross', 'nwse-resize': 'nwse', 'nesw-resize': 'nesw', 'ew-resize': 'ew', 'ns-resize': 'ns', cell: 'cross', copy: 'pointer' };
  // the editors set plain CSS cursor keywords; swap them for ours as they are set
  const installCursors = () => {
    const cv = document.getElementById('map'); if (!cv || cv._curObs) return;
    const fix = () => { const c = cv.style.cursor || ''; if (c.startsWith('url(')) return; const k = KEYMAP[c]; if (k && CURSORS[k]) cv.style.cursor = CURSORS[k]; };
    cv._curObs = new MutationObserver(fix); cv._curObs.observe(cv, { attributes: true, attributeFilter: ['style'] }); fix();
  };
  MA.setCursor = (name) => { const cv = document.getElementById('map'); if (cv) cv.style.cursor = CURSORS[name] || CURSORS.default; };

  // ---------------------------------------------------------------- helpers shared by both editors
  const M = {};
  M.allItems = function () {
    if (isWorld(this)) { const w = this.world; return [].concat(w.settlements.map((o) => ['settlement', o]), w.markers.map((o) => ['marker', o]), w.labels.map((o) => ['label', o]), w.lines.map((o) => ['line', o])); }
    const s = this.scene; if (!s) return []; return [].concat(s.objects.map((o) => ['obj', o]), (s.lines || []).map((o) => ['line', o]), (s.polys || []).map((o) => ['poly', o]));
  };
  M.multiList = function () { if (!this.multi || this.multi.length < 2) return null; const out = []; for (const m of this.multi) { const o = this.getSel(m); if (o) out.push({ type: m.type, id: m.id, o }); } return out.length > 1 ? out : null; };
  M.clearMulti = function () { if (this.multi) { this.multi = null; this.app.requestRender(); } };
  M.inMulti = function (sel) { return !!(this.multi && sel && this.multi.some((m) => m.id === sel.id)); };
  M.groupMembers = function (gid) { return this.allItems().filter(([, o]) => o.group === gid).map(([type, o]) => ({ type, id: o.id })); };
  M.setMulti = function (list, primary) {
    const seen = new Set(); this.multi = list.filter((m) => !seen.has(m.id) && seen.add(m.id));
    if (this.multi.length < 2) { const one = this.multi[0] || null; this.multi = null; this.select(one); return; }
    this.sel = primary || this.multi[this.multi.length - 1]; this.app.ui.refreshPanel(); this.app.requestRender();
  };
  // adds one thing, with its group, to what is selected, or takes it out again
  const PICKS = new Set(['settlement', 'marker', 'label', 'line', 'obj', 'poly']);
  M.togglePick = function (hit, single) {
    const cur = (this.multi ? this.multi.slice() : this.sel ? [this.sel] : []).filter((m) => PICKS.has(m.type)); const o = this.getSel(hit); if (!o) return; const add = o.group && !single ? this.groupMembers(o.group) : [{ type: hit.type, id: hit.id }];
    const has = cur.some((m) => m.id === hit.id); const next = has ? cur.filter((m) => !add.some((a) => a.id === m.id)) : cur.concat(add); this.setMulti(next, has ? next[next.length - 1] : { type: hit.type, id: hit.id });
  };
  M.centerOf = function (type, o) { if (o.points) { let x = 0, y = 0; for (const p of o.points) { x += p[0]; y += p[1]; } return [x / o.points.length, y / o.points.length]; } return [o.x, o.y]; };
  M.snapIf = function (v, e) { return e && e.altKey ? v : (this.snapV ? this.snapV(v) : v); };
  const origOf = (o) => (o.points ? o.points.map((p) => p.slice()) : [o.x, o.y]);
  const applyMove = (o, orig, dx, dy, snap) => { if (o.points) o.points = orig.map((p) => [p[0] + dx, p[1] + dy]); else { o.x = snap(orig[0] + dx); o.y = snap(orig[1] + dy); } };
  // the move gizmo: arrows from the selection's centre, in screen pixels
  const GZ = { len: 64, head: 12, box: 9 };
  M.gizmoTarget = function () {
    if (!MA.Gizmo.on()) return null;
    if (this.tool !== 'select' || this.drag && this.drag.kind === 'pan') return null; const ml = this.multiList(); if (ml) { const pts = ml.filter((m) => !this.posLocked(m.type, m.o)).map((m) => this.centerOf(m.type, m.o)); if (!pts.length) return null; let x = 0, y = 0; for (const p of pts) { x += p[0]; y += p[1]; } return { multi: ml, c: [x / pts.length, y / pts.length] }; }
    const o = this.getSel(); if (!o || this.posLocked(this.sel.type, o) || this.lockOf(this.sel.type, o)) return null; if (MA.WorldExtras && isWorld(this) && this.sel.type === 'marker' && MA.WorldExtras.isSpecial(o) && o.points) return null;
    return { type: this.sel.type, o, c: this.centerOf(this.sel.type, o) };
  };
  // rotate ring on the gizmo, and Ctrl + drag: which field holds an object's turn (world bridges, fords, docks and labels use angle, 0 = east; town objects use rot)
  const RING = 46;
  M.rotField = function (type, o) {
    if (!o || o.points) return null;
    if (isWorld(this)) { if (type === 'label') return 'angle'; if (type === 'marker' && MA.WorldExtras && MA.WorldExtras.isSpecial(o) && ['bridge', 'ford', 'dock'].includes(o.type)) return 'angle'; return null; }
    return type === 'obj' ? 'rot' : null;
  };
  M.startRotate = function (type, o, wx, wy, sx, sy) { const f = this.rotField(type, o); if (!f) return false; const c = [o.x, o.y]; this.downAt = [sx, sy]; this.moved = false; this.drag = { kind: 'gzrot', o, type, field: f, c, a0: Math.atan2(wy - c[1], wx - c[0]), orig: +o[f] || 0 }; MA.setCursor('grabbing'); return true; };
  M.gizmoHit = function (sx, sy) {
    const g = this.gizmoTarget(); if (!g) return null; const [cx, cy] = this.view.w2s(g.c[0], g.c[1]); const dx = sx - cx, dy = sy - cy;
    if (Math.abs(dx) <= GZ.box && Math.abs(dy) <= GZ.box) return null; // the centre is the object itself (a normal drag)
    if (dx > GZ.box && dx < GZ.len + GZ.head && Math.abs(dy) < 8) return { axis: 'x', g };
    if (-dy > GZ.box && -dy < GZ.len + GZ.head && Math.abs(dx) < 8) return { axis: 'y', g };
    if (dx > 14 && dx < 34 && -dy > 14 && -dy < 34) return { axis: 'xy', g };
    if (!g.multi && this.rotField(g.type, g.o) && Math.abs(Math.hypot(dx, dy) - RING) < 7) return { axis: 'rot', g };
    return null;
  };
  M.drawGizmo = function (ctx) {
    const g = this.gizmoTarget(); if (!g) return; const [cx, cy] = this.view.w2s(g.c[0], g.c[1]); const hv = this._gzHover; const d = this.drag && this.drag.kind === 'gizmo' ? this.drag.axis : null;
    const dpr = this.view.dpr || 1; ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.lineCap = 'round';
    const arrow = (ax, col, on) => { const ex = ax === 'x' ? cx + GZ.len : cx, ey = ax === 'x' ? cy : cy - GZ.len; ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = on ? 6 : 5; ctx.beginPath(); ctx.moveTo(ax === 'x' ? cx + GZ.box + 2 : cx, ax === 'x' ? cy : cy - GZ.box - 2); ctx.lineTo(ex, ey); ctx.stroke(); ctx.strokeStyle = on ? '#ffd75a' : col; ctx.lineWidth = on ? 3.6 : 2.6; ctx.stroke();
      ctx.beginPath(); if (ax === 'x') { ctx.moveTo(ex + GZ.head, ey); ctx.lineTo(ex - 2, ey - 6.5); ctx.lineTo(ex - 2, ey + 6.5); } else { ctx.moveTo(ex, ey - GZ.head); ctx.lineTo(ex - 6.5, ey + 2); ctx.lineTo(ex + 6.5, ey + 2); } ctx.closePath(); ctx.fillStyle = on ? '#ffd75a' : col; ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 1.2; ctx.fill(); ctx.stroke(); };
    const rf = !g.multi && this.rotField(g.type, g.o); if (rf) { const on = hv === 'rot' || (this.drag && this.drag.kind === 'gzrot'); const a = (+g.o[rf] || 0) - (rf === 'rot' ? Math.PI / 2 : 0);
      ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = on ? 5 : 4; ctx.beginPath(); ctx.arc(cx, cy, RING, 0, 7); ctx.stroke(); ctx.strokeStyle = on ? '#ffd75a' : '#e09a2a'; ctx.lineWidth = on ? 3 : 2; ctx.beginPath(); ctx.arc(cx, cy, RING, 0, 7); ctx.stroke();
      const kx = cx + Math.cos(a) * RING, ky = cy + Math.sin(a) * RING; ctx.fillStyle = on ? '#ffd75a' : '#e09a2a'; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(kx, ky, 5, 0, 7); ctx.fill(); ctx.stroke(); }
    arrow('x', '#d6402f', hv === 'x' || d === 'x'); arrow('y', '#4caf3c', hv === 'y' || d === 'y');
    const on = hv === 'xy' || d === 'xy'; ctx.fillStyle = on ? 'rgba(255,215,90,0.55)' : 'rgba(70,130,220,0.32)'; ctx.strokeStyle = on ? '#ffd75a' : '#4682dc'; ctx.lineWidth = 1.6; ctx.fillRect(cx + 14, cy - 34, 20, 20); ctx.strokeRect(cx + 14, cy - 34, 20, 20);
    ctx.fillStyle = '#f6ead0'; ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cx, cy, 3.2, 0, 7); ctx.fill(); ctx.stroke();
    if (this.drag && this.drag.kind === 'gizmo' && this.drag.delta) { const [ddx, ddy] = this.drag.delta; const u = isWorld(this) ? (+this.world.settings.milesPerCell || 5) : 1, un = isWorld(this) ? ' mi' : ' ft'; const txt = (this.drag.axis !== 'y' ? 'x ' + (ddx * u).toFixed(1) : '') + (this.drag.axis === 'xy' ? '  ' : '') + (this.drag.axis !== 'x' ? 'y ' + (-ddy * u).toFixed(1) : '') + un;
      ctx.font = '12px "IM Fell English", serif'; const tw = ctx.measureText(txt).width; ctx.fillStyle = 'rgba(30,20,10,0.85)'; ctx.fillRect(cx + 16, cy + 10, tw + 12, 20); ctx.fillStyle = '#f6ead0'; ctx.fillText(txt, cx + 22, cy + 24); }
    ctx.restore();
  };
  // a shape whose outline closes on itself: polygons, and lines marked closed or ending where they start
  function closedShape(ed, o) { if (!o.points || o.points.length < 3) return false; if (ed.sel && ed.sel.type === 'poly') return true; if (o.closed) return true; const a = o.points[0], z = o.points[o.points.length - 1]; return Math.hypot(a[0] - z[0], a[1] - z[1]) < 1e-6; }
  // rotate / resize / point handles of the selection (so they work with any tool)
  M.handleDrag = function (wx, wy) {
    const so = this.getSel(); if (!so || this.multiList()) return null; const z = this.view.cam.z; const type = this.sel.type; if (this.lockOf(type, so)) return null;
    if (!isWorld(this) && type === 'obj' && so.kind !== 'label' && this.handles) { const h = this.handles(so); if (Math.hypot(wx - h.rot[0], wy - h.rot[1]) < 9 / z) return { kind: 'rotate', obj: so };
      if (this.resizable && this.resizable(so)) for (let i = 0; i < 4; i++) { const p = h.corners[i]; if (Math.hypot(wx - p[0], wy - p[1]) < 8 / z) return { kind: 'resize', obj: so, corner: i, opp: h.corners[(i + 2) % 4] }; } }
    if ((type === 'line' || type === 'poly') && so.points) { const vi = so.points.findIndex((p) => Math.hypot(p[0] - wx, p[1] - wy) < 8 / z); if (vi >= 0) return { kind: 'vertex', obj: so, vi }; }
    return null;
  };
  M.handleCursor = function (d, so) {
    if (!d) return null; if (d.kind === 'rotate') return 'rotate'; if (d.kind === 'vertex') return 'move';
    if (d.kind === 'resize') { const a = (so.rot || 0) + (d.corner % 2 ? Math.PI / 2 : 0); const q = ((Math.round(a / (Math.PI / 2)) % 2) + 2) % 2; return q ? 'nesw' : 'nwse'; } return null;
  };
  M.marqueeItems = function (a, b) {
    const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]); const dm = this.app.dmMode; const out = [];
    for (const [type, o] of this.allItems()) { if (o.hidden && !dm && isWorld(this)) continue; if (!this.hitOk(type, o, 'select')) continue; if (isWorld(this) && type === 'line' && !this.lineVisible(o)) continue;
      const pts = this.outlineOf(type, o); if (!pts || !pts.length) continue; if (pts.every((p) => p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1)) out.push({ type, id: o.id }); }
    return out;
  };
  M.deleteMulti = function () {
    const ml = this.multiList(); if (!ml) return false; const del = ml.filter((m) => !this.posLocked(m.type, m.o)); if (!del.length) { MA.dom.toast('Everything selected is locked.'); return true; }
    this.checkpoint(); const ids = new Set(del.map((m) => m.id));
    if (isWorld(this)) { const w = this.world; w.settlements = w.settlements.filter((o) => !ids.has(o.id)); w.markers = w.markers.filter((o) => !ids.has(o.id)); w.labels = w.labels.filter((o) => !ids.has(o.id)); w.lines = w.lines.filter((o) => !ids.has(o.id)); }
    else { const s = this.scene; s.objects = s.objects.filter((o) => !ids.has(o.id)); if (s.lines) s.lines = s.lines.filter((o) => !ids.has(o.id)); if (s.polys) s.polys = s.polys.filter((o) => !ids.has(o.id)); }
    const kept = ml.length - del.length; this.multi = null; this.select(null); this.app.changed(); MA.dom.toast(`Deleted ${del.length} object${del.length > 1 ? 's' : ''}${kept ? ` (${kept} locked, kept)` : ''}. Ctrl+Z to undo.`); return true;
  };
  M.groupSel = function () { const ml = this.multiList(); if (!ml) { MA.dom.toast('Select two or more things first (Ctrl+click, or the Select several tool).'); return; } this.checkpoint(); const gid = U.uid('grp'); for (const m of ml) m.o.group = gid; this.app.changed(); this.app.ui.refreshPanel(); MA.dom.toast(`Grouped ${ml.length} objects. Click any of them to pick up the group; Alt+click picks one.`); };
  M.ungroupSel = function () { const ml = this.multiList() || (this.getSel() ? [{ o: this.getSel() }] : []); const any = ml.some((m) => m.o.group); if (!any) { MA.dom.toast('Nothing here is grouped.'); return; } this.checkpoint(); for (const m of ml) delete m.o.group; this.app.changed(); this.app.ui.refreshPanel(); MA.dom.toast('Ungrouped.'); };
  M.selectAll = function () { const dm = this.app.dmMode; const list = this.allItems().filter(([type, o]) => (!o.hidden || dm || !isWorld(this)) && this.hitOk(type, o, 'select') && (!isWorld(this) || type !== 'line' || this.lineVisible(o))).map(([type, o]) => ({ type, id: o.id })); this.setMulti(list); };
  M.drawMulti = function (ctx) {
    const z = this.view.cam.z; const ml = this.multiList();
    if (ml) { ctx.save(); ctx.strokeStyle = '#d4a017'; ctx.lineWidth = 2 / z; ctx.setLineDash([6 / z, 4 / z]); ctx.fillStyle = 'rgba(212,160,23,0.08)';
      for (const m of ml) { const pts = this.outlineOf(m.type, m.o); if (!pts || !pts.length) continue; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); } const pad = 3 / z; ctx.fillRect(x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad); ctx.strokeRect(x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad); }
      ctx.restore(); }
    const d = this.drag; if (d && d.kind === 'marquee') { const [a, b] = [d.a, d.b]; ctx.save(); ctx.fillStyle = 'rgba(212,160,23,0.12)'; ctx.strokeStyle = '#d4a017'; ctx.lineWidth = 1.5 / z; ctx.setLineDash([5 / z, 3 / z]); ctx.fillRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])); ctx.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])); ctx.restore(); }
  };

  // ---------------------------------------------------------------- copy / paste / duplicate (single or many)
  // what is copied goes to the computer's clipboard and can be pasted in another world or browser: js/carry.js
  M.copySel = function (cut) {
    const ml = this.multiList(); const list = ml ? ml : (this.getSel() ? [{ type: this.sel.type, id: this.sel.id, o: this.getSel() }] : []); if (!list.length) return false;
    MA.Carry.copy(this, list); if (cut) { if (ml) this.deleteMulti(); else this.deleteSel(); } return true;
  };
  M.pasteAt = function (at, quiet, from) {
    const clip = from || MA.Carry.clip; if (!clip || clip.kind !== (isWorld(this) ? 'world' : 'scene')) { MA.dom.toast(clip ? 'That was copied from a different kind of map.' : 'Nothing copied yet (Ctrl+C).'); return false; }
    this.checkpoint(); const out = MA.Carry.put(this, clip, at); this.app.changed(); this.markFresh(out.map((q) => q.id)); this.setMulti(out); if (!quiet) MA.dom.toast(`Pasted ${out.length} object${out.length > 1 ? 's' : ''}.`); return true;
  };
  M.duplicateMulti = function () { const z = this.view.cam.z, clip = MA.Carry.pack(this, this.multiList()); this.pasteAt([clip.c[0] + 24 / z, clip.c[1] + 24 / z], true, clip); MA.dom.toast('Duplicated.'); };

  // ---------------------------------------------------------------- fill bucket (world terrain)
  M.fillAt = function (wx, wy, key) {
    const w = this.world, W = w.W, H = w.H; const x = Math.floor(wx), y = Math.floor(wy); if (x < 0 || y < 0 || x >= W || y >= H) return;
    const T = w.terrain, E = w.elev; const i0 = y * W + x; const tNew = MA.T[key]; if (tNew === undefined) return;
    if (E[i0] <= 0) { MA.dom.toast('That is sea. The fill bucket paints land; use the Land brush to make land first.'); return; }
    const tOld = T[i0]; if (tOld === tNew) { MA.dom.toast('That area is already ' + (MA.TERRAIN[tNew] || {}).name + '.'); return; }
    this.checkpoint(); const stack = [i0]; const seen = new Uint8Array(W * H); seen[i0] = 1; let x0 = x, y0 = y, x1 = x, y1 = y, n = 0;
    while (stack.length) { const i = stack.pop(); T[i] = tNew; n++; const cx = i % W, cy = (i / W) | 0; if (cx < x0) x0 = cx; if (cx > x1) x1 = cx; if (cy < y0) y0 = cy; if (cy > y1) y1 = cy;
      const nb = [cx > 0 ? i - 1 : -1, cx < W - 1 ? i + 1 : -1, cy > 0 ? i - W : -1, cy < H - 1 ? i + W : -1]; for (const j of nb) if (j >= 0 && !seen[j] && E[j] > 0 && T[j] === tOld) { seen[j] = 1; stack.push(j); } }
    this.renderer.markDirty(x0, y0, x1 + 1, y1 + 1, 3); this.rasterChanged(); this.app.changed(); this.app.requestRender();
    MA.dom.toast(`Filled ${n.toLocaleString()} cells with ${(MA.TERRAIN[tNew] || {}).name}. Ctrl+Z to undo.`);
  };

  // ---------------------------------------------------------------- input wrappers
  const wrap = (P) => {
    const oDown = P.pointerDown, oMove = P.pointerMove, oUp = P.pointerUp, oKey = P.keyDown, oOver = P.renderOverlay, oDel = P.deleteSel, oSelect = P.select;
    P.select = function (sel) { if (!sel || !this.inMulti(sel)) this.multi = null; return oSelect.call(this, sel); };
    P.pointerDown = function (e, wx, wy, sx, sy) {
      const z = this.view.cam.z; this._gzHover = null;
      // gizmo arrows first
      const gh = e.button === 0 ? this.gizmoHit(sx, sy) : null;
      if (gh && gh.axis === 'rot') { this.startRotate(gh.g.type, gh.g.o, wx, wy, sx, sy); return; }
      if (gh) { this.downAt = [sx, sy]; this.moved = false; const items = gh.g.multi ? gh.g.multi.filter((m) => !this.posLocked(m.type, m.o)).map((m) => ({ o: m.o, orig: origOf(m.o) })) : [{ o: gh.g.o, orig: origOf(gh.g.o) }]; this.drag = { kind: 'gizmo', axis: gh.axis, start: [wx, wy], items }; MA.setCursor('grabbing'); return; }
      // handles of the selection win over the current tool
      if (e.button === 0 && this.tool !== 'select') { const hd = this.handleDrag(wx, wy); if (hd) { this.downAt = [sx, sy]; this.moved = false; this.drag = hd; MA.setCursor('grabbing'); return; } }
      if (this.tool === 'select' && e.button === 0) {
        if (this.lockButtonDown && this.lockButtonDown(sx, sy)) return;
        const hd = this.handleDrag(wx, wy); if (hd) { this.downAt = [sx, sy]; this.moved = false; this.drag = hd; MA.setCursor('grabbing'); return; }
        const hit = this.hitTest(wx, wy); const ctrl = (e.ctrlKey || e.metaKey) && !e.shiftKey;
        // Ctrl + click, or a click with the Select several tool, adds or removes one thing. What it becomes is known when the pointer moves: see pointerMove
        if ((ctrl || this.many) && !e.shiftKey) { this.downAt = [sx, sy]; this.moved = false; this.drag = { kind: 'pick', hit: hit && PICKS.has(hit.type) ? hit : null, ctrl, one: e.altKey, start: [wx, wy], s: [sx, sy] }; return; }
        if (e.shiftKey) { this.downAt = [sx, sy]; this.moved = false;
          if (hit) { this.togglePick(hit, e.altKey); this.drag = { kind: 'none' }; return; }
          this.drag = { kind: 'marquee', a: [wx, wy], b: [wx, wy], base: this.multi ? this.multi.slice() : this.sel ? [this.sel] : [] }; return; }
        if (hit && e.altKey) { this.multi = null; }
        else if (hit) { const o = this.getSel(hit);
          if (o && o.group && !e.altKey && !this.inMulti(hit)) { const mem = this.groupMembers(o.group); if (mem.length > 1) this.setMulti(mem, { type: hit.type, id: hit.id }); }
          if (this.multiList() && this.inMulti(hit)) { this.downAt = [sx, sy]; this.moved = false; if (this.sel.id !== hit.id) { this.sel = { type: hit.type, id: hit.id }; this.app.ui.refreshPanel(); }
            const items = this.multiList().filter((m) => !this.posLocked(m.type, m.o)).map((m) => ({ o: m.o, orig: origOf(m.o) })); if (!items.length) { this.drag = this.panLocked(sx, sy); return; } this.drag = { kind: 'multimove', start: [wx, wy], items }; return; } }
        else if (this.multi) this.multi = null;
      }
      return oDown.call(this, e, wx, wy, sx, sy);
    };
    P.pointerMove = function (e, wx, wy, sx, sy) {
      const d = this.drag;
      // Shift + drag a point of a closed shape: scale the whole shape evenly (a plain drag still moves one point)
      if (d && d.kind === 'vertex' && d.obj && d.obj.points && e.shiftKey && closedShape(this, d.obj)) {
        this.cursor = [wx, wy]; if (this.downAt && Math.hypot(sx - this.downAt[0], sy - this.downAt[1]) > 3) this.moved = true;
        if (!d.scale) { const o = d.obj.points.map((q) => q.slice()); let cx = 0, cy = 0; for (const q of o) { cx += q[0]; cy += q[1]; } cx /= o.length; cy /= o.length; d.scale = { o, c: [cx, cy], r0: Math.max(1e-6, Math.hypot(o[d.vi][0] - cx, o[d.vi][1] - cy)) }; }
        if (!d.cp) { this.checkpoint(); d.cp = true; } const sc = d.scale; const k = Math.max(0.05, Math.hypot(wx - sc.c[0], wy - sc.c[1]) / sc.r0); d.scaleK = k;
        d.obj.points = sc.o.map((q) => [sc.c[0] + (q[0] - sc.c[0]) * k, sc.c[1] + (q[1] - sc.c[1]) * k]); if (isWorld(this) && this._lblPos) this._lblPos = null; MA.setCursor('grabbing'); this.app.requestRender(); return;
      }
      if (d && d.kind === 'vertex' && d.scale) d.scale = null; // Shift let go: back to moving one point
      if (d && d.kind === 'gzrot') { this.cursor = [wx, wy]; if (this.downAt && Math.hypot(sx - this.downAt[0], sy - this.downAt[1]) > 2) this.moved = true; if (!this.moved) return;
        if (!d.cp) { this.checkpoint(); d.cp = true; } const step = e.shiftKey ? Math.PI / 12 : Math.PI / 180; let v = d.orig + Math.atan2(wy - d.c[1], wx - d.c[0]) - d.a0; v = Math.round(v / step) * step; v = Math.atan2(Math.sin(v), Math.cos(v));
        d.o[d.field] = +v.toFixed(4); if (d.field === 'angle' && d.type === 'marker') d.o.turned = true; d.deg = Math.round((((d.field === 'rot' ? v : v) * 180 / Math.PI) % 360 + 360) % 360); if (isWorld(this) && this._lblPos) this._lblPos = null; MA.setCursor('grabbing'); this.app.requestRender(); return; }
      if (d && (d.kind === 'gizmo' || d.kind === 'multimove')) { this.cursor = [wx, wy]; if (this.downAt && Math.hypot(sx - this.downAt[0], sy - this.downAt[1]) > 3) this.moved = true; if (!this.moved) return;
        if (!d.cp) { this.checkpoint(); d.cp = true; } let dx = wx - d.start[0], dy = wy - d.start[1]; if (d.axis === 'x') dy = 0; if (d.axis === 'y') dx = 0; d.delta = [dx, dy];
        const snap = (v) => this.snapIf(v, e); for (const it of d.items) applyMove(it.o, it.orig, dx, dy, d.items.length > 1 ? (v) => v : snap);
        if (isWorld(this) && this._lblPos) this._lblPos = null; this.app.requestRender(); return; }
      if (d && d.kind === 'marquee') { this.cursor = [wx, wy]; d.b = [wx, wy]; this.app.requestOverlay(); return; }
      if (d && d.kind === 'pick') { this.cursor = [wx, wy]; if (Math.hypot(sx - d.s[0], sy - d.s[1]) < 5) return; const o = d.hit && this.getSel(d.hit); this.moved = true;
        if (o && d.ctrl && this.rotField(d.hit.type, o) && !this.posLocked(d.hit.type, o)) { this.select({ type: d.hit.type, id: d.hit.id }); this.startRotate(d.hit.type, o, d.start[0], d.start[1], d.s[0], d.s[1]); return; } // Ctrl + drag turns it
        if (o && this.multiList() && this.inMulti(d.hit)) { const items = this.multiList().filter((m) => !this.posLocked(m.type, m.o)).map((m) => ({ o: m.o, orig: origOf(m.o) })); this.drag = items.length ? { kind: 'multimove', start: d.start, items } : this.panLocked(d.s[0], d.s[1]); return; }
        this.drag = { kind: 'marquee', a: d.start, b: [wx, wy], base: this.multi ? this.multi.slice() : this.sel ? [this.sel] : [] }; this.app.requestOverlay(); return; }
      if (d && d.kind === 'none') return;
      if (d && d.kind === 'rotate' && d.obj) { this.cursor = [wx, wy]; if (!d.cp) { this.checkpoint(); d.cp = true; } let a = Math.atan2(wx - d.obj.x, -(wy - d.obj.y)); const step = e.shiftKey ? Math.PI / 12 : Math.PI / 180; a = Math.round(a / step) * step; d.obj.rot = a; d.deg = Math.round(((a * 180 / Math.PI) % 360 + 360) % 360); this.app.requestRender(); return; }
      if (d && d.kind === 'move' && e.altKey && d.type === 'obj' && this.moved) { if (!d.cp) { this.checkpoint(); d.cp = true; } d.obj.x = d.orig[0] + wx - d.start[0]; d.obj.y = d.orig[1] + wy - d.start[1]; this.app.requestRender(); return; }
      const r = oMove.call(this, e, wx, wy, sx, sy);
      if (!this.drag) { // hover: gizmo and handles get their own cursors, whatever the tool
        const gh = this.gizmoHit(sx, sy); const ax = gh ? gh.axis : null; if (ax !== this._gzHover) { this._gzHover = ax; this.app.requestOverlay(); }
        if (gh) MA.setCursor(ax === 'rot' ? 'rotate' : ax === 'x' ? 'ew' : ax === 'y' ? 'ns' : 'move');
        else if ((e.ctrlKey || e.metaKey) && this.tool === 'select') { const hit = this.hitTest(wx, wy); const o = hit && this.getSel(hit); if (o && this.rotField(hit.type, o)) MA.setCursor('rotate'); else { const hd = this.handleDrag(wx, wy); const c = this.handleCursor(hd, this.getSel()); if (c) MA.setCursor(c); } }
        else { const hd = this.handleDrag(wx, wy); const c = this.handleCursor(hd, this.getSel()); if (c) MA.setCursor(c); else if (this.tool !== 'select') { const t = this.tool || ''; MA.setCursor(t === 'pan' ? 'grab' : (this.fillMode && t.startsWith('terrain:')) || t === 'water:fill' ? 'bucket' : (t.startsWith('water:') || t.startsWith('terrain:') || t.startsWith('coast:') || t === 'eraser' || t === 'measure' || t.startsWith('line:') || t.startsWith('poly:')) ? 'cross' : 'default'); } }
      } else if (['rotate', 'resize', 'vertex', 'move'].includes(this.drag.kind) && this.moved) MA.setCursor('grabbing');
      return r;
    };
    P.pointerUp = function (e, wx, wy) {
      const d = this.drag;
      if (d && d.kind === 'gzrot') { this.drag = null; if (d.cp) { this.app.changed(); this.app.ui.refreshPanel(); } this.app.requestRender(); MA.setCursor('default'); return; }
      if (d && (d.kind === 'gizmo' || d.kind === 'multimove')) { this.drag = null; if (d.cp) { this.app.changed(); this.app.ui.refreshPanel(); } this.app.requestRender(); MA.setCursor('default'); return; }
      if (d && d.kind === 'marquee') { this.drag = null; const got = this.marqueeItems(d.a, d.b); const all = d.base.concat(got); if (all.length) this.setMulti(all); this.app.requestRender(); return; }
      if (d && d.kind === 'pick') { this.drag = null; if (d.hit) this.togglePick(d.hit, d.one); this.app.requestRender(); return; }
      if (d && d.kind === 'none') { this.drag = null; return; }
      return oUp.call(this, e, wx, wy);
    };
    P.keyDown = function (e) {
      const mod = e.ctrlKey || e.metaKey, k = e.key;
      if (!mod && !e.altKey && (k === 't' || k === 'T')) { MA.Gizmo.toggle(); return true; }
      if (mod && (k === 'g' || k === 'G')) { e.preventDefault(); if (e.shiftKey) this.ungroupSel(); else this.groupSel(); return true; }
      if (mod && (k === 'a' || k === 'A')) { e.preventDefault(); if (this.tool !== 'select' && this.app.setTool) this.app.setTool('select'); this.selectAll(); return true; }
      if ((k === 'Delete' || k === 'Backspace') && this.multiList()) { this.deleteMulti(); return true; }
      if (mod && !e.shiftKey && (k === 'c' || k === 'C' || k === 'x' || k === 'X') && (this.sel || this.multiList())) { e.preventDefault(); this.copySel(k === 'x' || k === 'X'); return true; }
      if (mod && !e.shiftKey && (k === 'v' || k === 'V')) { MA.Carry.key(this, this.cursor || [this.view.cam.x, this.view.cam.y]); return false; } // the browser's own paste event follows, with what is on the clipboard
      if (mod && (k === 'd' || k === 'D') && this.multiList()) { e.preventDefault(); this.duplicateMulti(); return true; }
      if (k === 'Escape' && this.many && !this.multi) { this.app.setTool('select'); return true; }
      if (k === 'Escape' && this.multi) { this.multi = null; this.select(null); return true; }
      if (this.multiList() && k.startsWith('Arrow')) { const ml = this.multiList().filter((m) => !this.posLocked(m.type, m.o)); const stp = (e.shiftKey ? 10 : e.altKey ? 0.25 : 1) * (isWorld(this) ? 0.5 : 1); if (!this._nudgeCpM) { this.checkpoint(); this._nudgeCpM = setTimeout(() => (this._nudgeCpM = null), 600); } const dx = k === 'ArrowLeft' ? -stp : k === 'ArrowRight' ? stp : 0, dy = k === 'ArrowUp' ? -stp : k === 'ArrowDown' ? stp : 0; for (const m of ml) applyMove(m.o, origOf(m.o), dx, dy, (v) => v); this.app.changed(); return true; }
      // Alt+arrows: quarter-step nudge for a single object
      if (!isWorld(this) && e.altKey && k.startsWith('Arrow') && this.sel && this.sel.type === 'obj') { const o = this.getSel(); if (!o || this.posLocked('obj', o)) return true; if (!this._nudgeCp2) { this.checkpoint(); this._nudgeCp2 = setTimeout(() => (this._nudgeCp2 = null), 600); } const s2 = 0.25; if (k === 'ArrowLeft') o.x -= s2; if (k === 'ArrowRight') o.x += s2; if (k === 'ArrowUp') o.y -= s2; if (k === 'ArrowDown') o.y += s2; this.app.changed(); return true; }
      if (isWorld(this) && !mod && (k === 'f' || k === 'F') && (this.tool || '').startsWith('terrain:')) { this.fillMode = !this.fillMode; MA.dom.toast(this.fillMode ? 'Fill bucket: click a region to fill it with this terrain (F for the brush again).' : 'Brush.'); this.app.ui.refreshPanel(); return true; }
      return oKey ? oKey.call(this, e) : false;
    };
    P.renderOverlay = function (ctx) { const r = oOver.call(this, ctx); this.view.apply(ctx); this.drawMulti(ctx); this.drawGizmo(ctx); if (this.drag && this.drag.kind === 'gzrot' && this.drag.deg != null && this.cursor) { const z = this.view.cam.z; ctx.save(); ctx.font = (13 / z) + 'px sans-serif'; ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.lineWidth = 3 / z; const t = this.drag.deg + '°'; ctx.strokeText(t, this.cursor[0] + 14 / z, this.cursor[1] - 12 / z); ctx.fillText(t, this.cursor[0] + 14 / z, this.cursor[1] - 12 / z); ctx.restore(); } if (this.drag && this.drag.scale && this.cursor) { const z = this.view.cam.z; ctx.save(); ctx.font = (12 / z) + 'px sans-serif'; ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.lineWidth = 3 / z; const t = '×' + this.drag.scaleK.toFixed(2); ctx.strokeText(t, this.cursor[0] + 12 / z, this.cursor[1] - 10 / z); ctx.fillText(t, this.cursor[0] + 12 / z, this.cursor[1] - 10 / z); ctx.restore(); }
      const d = this.drag; if (d && d.kind === 'rotate' && d.deg != null && d.obj) { const [sx, sy] = this.view.w2s(d.obj.x, d.obj.y); const dpr = this.view.dpr || 1; ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); const t = d.deg + '°'; ctx.font = '13px "IM Fell English", serif'; const tw = ctx.measureText(t).width; ctx.fillStyle = 'rgba(30,20,10,0.85)'; ctx.fillRect(sx + 14, sy + 10, tw + 12, 20); ctx.fillStyle = '#f6ead0'; ctx.fillText(t, sx + 20, sy + 24); ctx.restore(); }
      return r; };
    P.deleteSel = function (...a) { if (this.multiList()) return this.deleteMulti(); return oDel.apply(this, a); };
  };
  const install = (P) => { if (!P || P._editing) return; P._editing = true; Object.assign(P, M); wrap(P); };
  // with several things selected, the editors' own single-selection handles would only move one of them: hide them
  const wrapRender = (P) => { const oR = P.render; P.render = function (ctx, opts) { if (!this.multiList()) return oR.call(this, ctx, opts); const keep = this.sel; this.sel = null; try { return oR.call(this, ctx, opts); } finally { this.sel = keep; } }; };
  install(MA.WorldEditor.prototype); install(MA.SceneEditor.prototype);
  wrapRender(MA.WorldEditor.prototype); wrapRender(MA.SceneEditor.prototype);

  { const P = MA.WorldEditor.prototype; const oPop = P.popup; if (oPop) P.popup = function () { const r = oPop.call(this); if (r && this.gizmoTarget()) r.y -= GZ.len + GZ.head + 8; return r; }; }
  // world: the fill bucket replaces the brush dab when fill mode is on
  { const P = MA.WorldEditor.prototype; const oDown = P.pointerDown;
    P.pointerDown = function (e, wx, wy, sx, sy) { if (this.fillMode && e.button === 0 && (this.tool || '').startsWith('terrain:') && !this.handleDrag(wx, wy)) { this.fillAt(wx, wy, this.tool.slice(8)); return; } return oDown.call(this, e, wx, wy, sx, sy); };
    const oSet = P.setTool; if (oSet) P.setTool = function (t) { if (!(t || '').startsWith('terrain:')) this.fillMode = false; return oSet.call(this, t); }; }

  // ---------------------------------------------------------------- right-click: points, groups, multi
  if (MA.Menu) {
    const Mn = MA.Menu; const oOpen = Mn.openCanvas, oItems = Mn.objectItems, oGround = Mn.groundItems;
    Mn.openCanvas = function (cx, cy, wx, wy) {
      const ed = MA.app.ed; if (!ed || (ed.commitDraft && ed.draft)) return oOpen.call(this, cx, cy, wx, wy);
      const z = ed.view.cam.z;
      // a point of a line or shape: the selected one first, then any line under the cursor
      const cands = []; const so = ed.getSel(); if (so && so.points && (ed.sel.type === 'line' || ed.sel.type === 'poly')) cands.push([ed.sel.type, so]);
      for (const [type, o] of ed.allItems()) if ((type === 'line' || type === 'poly') && o.points && o !== so) cands.push([type, o]);
      const top = ed.hitTest(wx, wy); const covered = top && top.type !== 'line' && top.type !== 'poly'; // a town or marker sitting on the end of a road gets its own menu
      for (const [type, o] of cands) { if ((covered && o !== so) || !ed.hitOk(type, o, 'select') || ed.posLocked(type, o)) continue; const vi = o.points.findIndex((p) => Math.hypot(p[0] - wx, p[1] - wy) < 9 / z); if (vi < 0) continue;
        const min = type === 'poly' ? 3 : 2; const name = o.name || (type === 'poly' ? 'Shape' : 'Line');
        const items = [{ title: name + ' · point ' + (vi + 1) + ' of ' + o.points.length },
          { label: 'Delete this point', icon: 'trash-can', danger: true, disabled: o.points.length <= min, tip: o.points.length <= min ? 'A ' + (type === 'poly' ? 'shape needs 3' : 'line needs 2') + ' points' : '', action: () => { ed.checkpoint(); const pts = o.points.map((p) => p.slice()); pts.splice(vi, 1); o.points = pts; ed.select({ type, id: o.id }); MA.app.changed(); } },
          { label: 'Split the line here', icon: 'scissors', disabled: type !== 'line' || vi === 0 || vi === o.points.length - 1, action: () => { ed.checkpoint(); const a = o.points.slice(0, vi + 1).map((p) => p.slice()), b = o.points.slice(vi).map((p) => p.slice()); const c = U.deepClone(o); c.id = U.uid('ln'); c.points = b; o.points = a; if (isWorld(ed)) ed.world.lines.push(c); else ed.scene.lines.push(c); MA.app.changed(); MA.dom.toast('Split into two lines.'); } },
          'sep'].concat(oItems.call(this, ed, type, o, false));
        if (!ed.sel || ed.sel.id !== o.id) ed.select({ type, id: o.id }); this.open(cx, cy, items); return; }
      // a segment of the selected line: add a point
      if (so && so.points && ed.sel.type === 'line') { let bi = -1, bd = 8 / z; for (let i = 0; i < so.points.length - 1; i++) { const dd = G.distToSeg(wx, wy, so.points[i][0], so.points[i][1], so.points[i + 1][0], so.points[i + 1][1]); if (dd < bd) { bd = dd; bi = i; } }
        if (bi >= 0 && !ed.posLocked('line', so)) { const items = oItems.call(this, ed, 'line', so, false); items.splice(1, 0, { label: 'Add a point here', icon: 'pencil', action: () => { ed.checkpoint(); const pts = so.points.map((p) => p.slice()); pts.splice(bi + 1, 0, [wx, wy]); so.points = pts; MA.app.changed(); } }, 'sep'); this.open(cx, cy, items); return; } }
      // inside a multi-selection: act on all of it
      const hit = ed.hitTest(wx, wy); if (hit && ed.multiList() && ed.inMulti(hit)) { const ml = ed.multiList(); const grouped = ml.some((m) => m.o.group);
        this.open(cx, cy, [{ title: ml.length + ' objects selected' }, { label: 'Group', icon: 'stack', kbd: 'Ctrl+G', action: () => ed.groupSel() }, { label: 'Ungroup', kbd: 'Ctrl+Shift+G', disabled: !grouped, action: () => ed.ungroupSel() }, 'sep', { label: 'Copy', icon: 'files', kbd: 'Ctrl+C', action: () => ed.copySel() }, { label: 'Duplicate', icon: 'files', kbd: 'Ctrl+D', action: () => ed.duplicateMulti() }, 'sep',
          { label: 'Lock position of all', icon: 'padlock', action: () => { ed.checkpoint(); for (const m of ml) MA.Lock.write(m.type, m.o, 'pos'); MA.app.changed(); MA.ui.refreshPanel(); } }, { label: 'Unlock all', icon: 'padlock-open', action: () => { ed.checkpoint(); for (const m of ml) MA.Lock.write(m.type, m.o, null); MA.app.changed(); MA.ui.refreshPanel(); } },
          { label: 'Hide all from players', icon: 'hidden', action: () => { ed.checkpoint(); for (const m of ml) m.o.hidden = true; MA.app.changed(); } }, { label: 'Show all to players', icon: 'eye-target', action: () => { ed.checkpoint(); for (const m of ml) m.o.hidden = false; MA.app.changed(); } }, 'sep',
          { label: 'Delete ' + ml.length + ' objects', icon: 'trash-can', kbd: 'Del', danger: true, action: () => ed.deleteMulti() }]); return; }
      return oOpen.call(this, cx, cy, wx, wy);
    };
    Mn.objectItems = function (ed, type, o, locked) {
      const items = oItems.call(this, ed, type, o, locked);
      if (o.group) { const i = items.indexOf('sep'); items.splice(i >= 0 ? i + 1 : items.length, 0, { label: 'Select the whole group', icon: 'stack', action: () => ed.setMulti(ed.groupMembers(o.group), { type, id: o.id }) }, { label: 'Ungroup', action: () => { ed.setMulti(ed.groupMembers(o.group)); ed.ungroupSel(); } }); }
      return items;
    };
    Mn.groundItems = function (ed, wx, wy) {
      const items = oGround.call(this, ed, wx, wy);
      if (isWorld(ed) && (ed.tool || '').startsWith('terrain:')) { const key = ed.tool.slice(8); const t = MA.TERRAIN.find((x) => x.key === key); items.splice(1, 0, { label: 'Fill this area with ' + (t ? t.name : key), icon: 'paint-bucket', action: () => ed.fillAt(wx, wy, key) }); }
      items.push('sep', { label: 'Select all', kbd: 'Ctrl+A', action: () => { if (MA.app.setTool) MA.app.setTool('select'); ed.selectAll(); } });
      return items;
    };
  }

  // ---------------------------------------------------------------- properties panel: multi-selection + fill toggle
  const UI = MA.ui;
  if (UI && UI.propsPanel) {
    const orig = UI.propsPanel; const h = MA.dom.h;
    UI.propsPanel = (ed) => {
      const ml = ed && ed.multiList && ed.multiList();
      if (ml) { const wrapEl = h('div'); const grouped = ml.some((m) => m.o.group);
        wrapEl.appendChild(h('div', { class: 'p-head' }, h('span', { class: 'p-ico', html: MA.icon.svg('stack') }), h('div', {}, h('div', { class: 'p-title' }, ml.length + ' objects selected'), h('div', { class: 'p-sub' }, grouped ? 'Some are grouped' : 'Multi-selection'))));
        const kinds = {}; for (const m of ml) { const n = m.type === 'obj' ? (m.o.kind || 'object') : m.type; kinds[n] = (kinds[n] || 0) + 1; }
        wrapEl.appendChild(h('p', { class: 'hint' }, Object.entries(kinds).map(([k, n]) => n + ' ' + k + (n > 1 ? 's' : '')).join(', ') + '.'));
        wrapEl.appendChild(UI.buttons([{ label: 'Group (Ctrl+G)', icon: 'stack', action: () => ed.groupSel() }, { label: 'Ungroup', action: () => ed.ungroupSel() }, { label: 'Delete all', danger: true, icon: 'trash-can', action: () => ed.deleteMulti() }]));
        const turn = MA.LabelTurn && MA.LabelTurn.panel(ed, ml); if (turn) wrapEl.appendChild(turn); const ink = MA.LabelInk && MA.LabelInk.panel(ed, ml); if (ink) wrapEl.appendChild(ink);
        wrapEl.appendChild(h('p', { class: 'hint' }, 'Drag any of them, or the red and green arrows, to move them together. Ctrl+click (or Shift+click) adds or removes one; Shift+drag on empty ground selects with a box; Ctrl+A selects everything; Esc clears. Click a grouped object to pick up its group; Alt+click picks one member.'));
        return wrapEl; }
      const el = orig(ed);
      try { if (ed && isWorld(ed) && !ed.sel && (ed.tool || '').startsWith('terrain:')) { const row = UI.buttons([{ label: 'Brush', icon: 'paint-brush' in MA.icon ? 'paint-brush' : 'quill', action: () => { ed.fillMode = false; UI.refreshPanel(); } }, { label: 'Fill bucket (F)', icon: 'paint-bucket', action: () => { ed.fillMode = true; UI.refreshPanel(); } }]); row.classList.add('fill-toggle'); const bs = row.querySelectorAll('button'); bs[ed.fillMode ? 1 : 0].classList.add('primary'); el.insertBefore(row, el.children[1] || null);
        if (ed.fillMode) row.after(h('p', { class: 'hint' }, 'Click a region of land: every touching cell of the same terrain is filled. Coastlines and other terrains stop the fill.')); } } catch (e) { console.error(e); }
      return el;
    };
  }

  // ---------------------------------------------------------------- the Select several tool: the Select tool, with ed.many on
  const MANY = 'select:many', tool = { id: MANY, label: 'Select several', icon: 'stack', hint: 'Click things to add them, or drag a box round them. Then right-click to group, copy or lock them. Ctrl + click does the same with the Select tool.' };
  document.addEventListener('DOMContentLoaded', () => {
    const app = MA.app; for (const E of new Set([MA.WorldEditor, MA.TownEditor, MA.InteriorEditor, MA.CaveEditor, MA.BattleEditor])) { if (!E) continue; const P = E.prototype, base = P.toolSections; if (!base || !P.multiList) continue; P.toolSections = function (...a) { const s = base.apply(this, a), i = s.findIndex((q) => (q.items || []).some((x) => x.id === 'select')); if (i < 0) return s; const items = s[i].items.slice(); items.splice(items.findIndex((x) => x.id === 'select') + 1, 0, tool); s[i] = Object.assign({}, s[i], { items }); return s; }; }
    const show = () => { const ed = app.ed, on = !!ed && ed.tool === 'select' && !!ed.many; if (on) document.querySelectorAll('#tools .tool-btn').forEach((b) => { const id = b.dataset.tool || b.dataset.fav; if (id === 'select' || id === MANY) b.classList.toggle('active', id === MANY); }); };
    const oSet = app.setTool; app.setTool = function (t, ...a) { const on = t === MANY; if (this.ed) this.ed.many = on; const r = oSet.call(this, on ? 'select' : t, ...a); if (on) MA.dom.toast('Click things to add them, or drag a box round them. Then right-click to group or copy.', 'info', 4200); return r; };
    for (const k of ['markTool', 'buildToolbar']) { const base = MA.ui[k]; MA.ui[k] = function (...a) { const r = base.apply(this, a); show(); queueMicrotask(() => queueMicrotask(show)); return r; }; }
  });

  // ---------------------------------------------------------------- start
  const boot = () => { installCursors(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  setTimeout(boot, 500);
})(window.MA);

// ------------------------------------------------------------------ move arrows (gizmo) on/off, remembered for this browser
(function () {
  'use strict';
  const MA = window.MA; const P = () => MA.Prefs;
  const G = MA.Gizmo = {
    on() { const v = P() ? P().get('gizmo') : undefined; return v !== false; },
    set(v) { if (P()) P().set('gizmo', !!v); G.sync(); const a = MA.app; if (a && a.requestOverlay) { a._gzHover = null; if (a.ed) a.ed._gzHover = null; a.requestOverlay(); if (a.requestRender) a.requestRender(); if (a.positionPopup) a.positionPopup(); } },
    toggle() { G.set(!G.on()); MA.dom.toast(G.on() ? 'Move arrows on. Drag the red or green arrow to move along one direction (T to hide them).' : 'Move arrows off. You can still drag things to move them (T brings the arrows back).'); },
    sync() { const b = document.getElementById('zb-gizmo'); if (b) { b.classList.toggle('on', G.on()); b.setAttribute('aria-pressed', G.on() ? 'true' : 'false'); } },
  };
  function install() {
    const bar = document.getElementById('zoombar'); if (bar && !document.getElementById('zb-gizmo')) {
      const b = document.createElement('button'); b.id = 'zb-gizmo'; b.type = 'button'; b.title = 'Move arrows on the selected object: on / off (T)';
      b.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M5 19 L5 5" stroke="#3f8a3a" stroke-width="2.4"/><path d="M5 2.5 L8.2 7 L1.8 7 Z" fill="#3f8a3a"/><path d="M5 19 L19 19" stroke="#b23a2a" stroke-width="2.4"/><path d="M21.5 19 L17 15.8 L17 22.2 Z" fill="#b23a2a"/><rect x="7.5" y="11.5" width="5" height="5" fill="#3a6fb2" opacity=".85"/></svg>';
      b.addEventListener('click', () => G.toggle()); bar.insertBefore(b, bar.firstChild);
      const sep = document.createElement('span'); sep.className = 'zb-sep'; bar.insertBefore(sep, b.nextSibling);
    }
    const st = document.createElement('style'); st.textContent = '#zoombar #zb-gizmo{opacity:.55;filter:grayscale(.8)}#zoombar #zb-gizmo.on{opacity:1;filter:none;box-shadow:0 0 0 2px rgba(212,160,23,.75)}#zoombar .zb-sep{width:1px;height:18px;background:#6b4a2a}'; document.head.appendChild(st);
    G.sync();
    // app preferences checkbox
    const Pal = MA.Palette; if (Pal && Pal.prefsSection && !Pal._gz) { Pal._gz = true; const base = Pal.prefsSection; Pal.prefsSection = function () { const box = base.call(this); try { const h = MA.dom.h; const cb = h('input', { type: 'checkbox', checked: G.on() }); cb.addEventListener('change', () => G.set(cb.checked)); const lab = h('label', { class: 'fld chk' }, cb, h('span', {}, 'Show move arrows on the selected object (T)')); const hint = box.querySelector('.hint'); if (hint && hint.nextSibling) box.insertBefore(lab, hint.nextSibling); else box.appendChild(lab); } catch (e) { console.error(e); } return box; }; }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install); else install();
})();
