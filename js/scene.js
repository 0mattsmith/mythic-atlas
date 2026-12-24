/* D&D Map Builder - generic top-down scene editor (shared by Town and Building interior editors) */
'use strict';
(function (MA) {
  const U = MA.util, G = MA.geom, D = MA.draw;

  class SceneEditor {
    constructor(app) {
      this.app = app; this.view = new MA.View(); this.view.minZ = 0.05; this.view.maxZ = 40; this.tool = 'select'; this.sel = null; this.drag = null; this.draft = null; this.measurePts = null; this.hover = null; this.clipboard = null;
      this.history = new MA.History(() => this.snap(), (s) => this.restore(s), 100);
    }
    // ----- to override -----
    get scene() { return null; } // {W,H,objects,lines,polys}
    get settings() { return {}; }
    snap() { return ''; } restore() {}
    lineDef(kind) { return {}; } objDef(o) { return {}; }
    drawBackground() {} drawObject() {} drawLineFeature() {} drawPoly() {}
    unitText(L) { return `${Math.round(L)} ft`; }
    newObject(kind, type, x, y) { return null; }
    // ----- common -----
    checkpoint() { this.history.checkpoint(); }
    bounds() { const s = this.scene; return { x: 0, y: 0, w: s.W, h: s.H }; }
    fit(anim) { const s = this.scene; const t = { x: s.W / 2, y: s.H / 2, z: this.view.fitZ(s.W, s.H, 0.94) }; if (anim) this.app.animateCam(this.view, t, 400); else Object.assign(this.view.cam, t); }
    get layers() { return this.settings.layers || {}; }
    layerOn(k) { return this.layers[k] !== false; }
    setTool(t) { this.commitDraft(); this.tool = t; this.measurePts = null; this.app.requestRender(); }
    isHidden(o) { return o.hidden && !this.app.dmMode; }
    snapV(v) { const g = this.settings.grid; if (!this.settings.snap || !g || g.type === 'none') return v; const s = +g.size || 5; return Math.round(v / s) * s; }
    getSel(sel = this.sel) { if (!sel) return null; const s = this.scene; const arr = sel.type === 'obj' ? s.objects : sel.type === 'line' ? s.lines : s.polys; return arr.find((o) => o.id === sel.id) || null; }
    select(sel) { this.sel = sel; this.app.ui.refreshPanel(); this.app.requestOverlay(); }
    objLayer(o) { return o.kind; }
    hitTest(wx, wy, mode) {
      const s = this.scene, z = this.view.cam.z; const objs = s.objects;
      const order = ['label', 'poi', 'npc', 'item', 'decor', 'building', 'furniture'];
      for (const k of order) { if (!this.layerOn(this.layerKeyForObj(k))) continue; for (let i = objs.length - 1; i >= 0; i--) { const o = objs[i]; if (o.kind !== k || this.isHidden(o) || !this.hitOk('obj', o, mode)) continue; const pad = Math.max(0, 5 / z - Math.min(o.w, o.h) / 2); if (o.kind === 'label') { const w = this.labelWidth(o); if (G.pointInRect(wx, wy, { x: o.x, y: o.y, w, h: o.size * 1.2, rot: o.rot })) return { type: 'obj', id: o.id }; continue; } if (G.pointInRect(wx, wy, o, pad)) return { type: 'obj', id: o.id }; } }
      for (let i = s.lines.length - 1; i >= 0; i--) { const l = s.lines[i]; if (!this.layerOn(this.layerKeyForLine(l)) || !this.hitOk('line', l, mode)) continue; const tol = Math.max(5 / z, (l.width || this.lineDef(l.kind).width) / 2); if (G.distToPolyline(wx, wy, l.points, l.closed) < tol) return { type: 'line', id: l.id }; }
      for (let i = s.polys.length - 1; i >= 0; i--) { const p = s.polys[i]; if (!this.layerOn(this.layerKeyForPoly(p)) || !this.hitOk('poly', p, mode)) continue; if (this.byName('poly', p)) { if (G.pointInRect(wx, wy, this.nameBox(p))) return { type: 'poly', id: p.id }; continue; } if (G.pointInPoly(wx, wy, p.points) && !(p.holes && MA.Water.holesOf(p).some((r) => G.pointInPoly(wx, wy, r)))) return { type: 'poly', id: p.id }; }
      return null;
    }
    layerKeyForObj(k) { return k; } layerKeyForLine(l) { return 'lines'; } layerKeyForPoly(p) { return 'polys'; }
    labelWidth(o) { const ctx = this.app.ctx; ctx.save(); ctx.font = `${o.size}px "MedievalSharp", serif`; const w = ctx.measureText(o.text || '').width; ctx.restore(); return Math.max(w, o.size); }
    handles(o) { // in world coords
      const z = this.view.cam.z; const cs = G.rectCorners(o); const c = Math.cos(o.rot || 0), s = Math.sin(o.rot || 0); const off = o.h / 2 + 22 / z;
      return { corners: cs, rot: [o.x + s * off, o.y - c * off] };
    }
    pointerDown(e, wx, wy, sx, sy) {
      const t = this.tool; this.downAt = [sx, sy]; this.moved = false; const z = this.view.cam.z;
      if (t === 'select') {
        if (this.lockButtonDown(sx, sy)) return;
        if (this.sel && this.lockOf(this.sel.type, this.getSel()) === 'sel' && MA.geom.pointInPoly(wx, wy, this.outlineOf(this.sel.type, this.getSel()))) { this.drag = { kind: 'locked' }; return; }
        if (this.lockHover && !this.hover) { if (this.sel) this.select(null); this.drag = { kind: 'pan', start: [sx, sy], cam: { ...this.view.cam } }; return; }
        const so = this.getSel(); const soLocked = so && this.posLocked(this.sel.type, so);
        if (so && !soLocked && this.sel.type === 'obj' && so.kind !== 'label') { const h = this.handles(so); if (Math.hypot(wx - h.rot[0], wy - h.rot[1]) < 8 / z) { this.drag = { kind: 'rotate', obj: so }; return; } if (this.resizable(so)) for (let i = 0; i < 4; i++) { const p = h.corners[i]; if (Math.hypot(wx - p[0], wy - p[1]) < 7 / z) { this.drag = { kind: 'resize', obj: so, corner: i, opp: h.corners[(i + 2) % 4] }; return; } } }
        if (so && !soLocked && (this.sel.type === 'line' || this.sel.type === 'poly')) { const vi = so.points.findIndex((p) => Math.hypot(p[0] - wx, p[1] - wy) < 7 / z); if (vi >= 0) { this.drag = { kind: 'vertex', obj: so, vi }; return; } }
        const hit = this.hitTest(wx, wy);
        if (hit) { if (!this.sel || this.sel.id !== hit.id) this.select(hit); const o = this.getSel(); if (this.posLocked(hit.type, o)) { this.drag = { kind: 'locked' }; return; } this.drag = { kind: 'move', obj: o, type: hit.type, start: [wx, wy], orig: hit.type === 'obj' ? [o.x, o.y] : o.points.map((p) => p.slice()) }; }
        else { if (this.sel) this.select(null); this.drag = { kind: 'pan', start: [sx, sy], cam: { ...this.view.cam } }; }
        return;
      }
      if (t === 'pan') { this.drag = { kind: 'pan', start: [sx, sy], cam: { ...this.view.cam } }; return; }
      if (t === 'measure') { if (e.shiftKey && this.measurePts) this.measurePts.push([wx, wy]); else this.measurePts = [[wx, wy], [wx, wy]]; this.drag = { kind: 'measure' }; return; }
      if (t === 'eraser') { this.eraseAt(wx, wy); this.drag = { kind: 'erase' }; return; }
      if (t === 'label') { this.addLabel(wx, wy); return; }
      if (t.startsWith('place:')) { const [, kind, type] = t.split(':'); this.placeAt(kind, type, wx, wy); this.drag = { kind: 'stamp', last: [wx, wy], kind2: kind, type }; return; }
      if (t.startsWith('line:') || t.startsWith('poly:')) { const [mode, kind] = t.split(':'); if (!this.draft) this.draft = { mode, kind, points: [[this.snapV(wx), this.snapV(wy)]], pressed: true, free: false }; else { const lp = this.draft.points[this.draft.points.length - 1]; if (Math.hypot(lp[0] - wx, lp[1] - wy) * z > 5) this.draft.points.push([this.snapV(wx), this.snapV(wy)]); this.draft.pressed = true; } this.app.requestRender(); }
    }
    resizable(o) { return !['poi', 'npc', 'item', 'label'].includes(o.kind); }
    pointerMove(e, wx, wy, sx, sy) {
      this.cursor = [wx, wy]; const d = this.drag; const z = this.view.cam.z;
      if (this.downAt && Math.hypot(sx - this.downAt[0], sy - this.downAt[1]) > 4) this.moved = true;
      if (this.draft && this.draft.pressed && this.moved) { const df = this.draft; df.free = true; const lp = df.points[df.points.length - 1]; if (Math.hypot(wx - lp[0], wy - lp[1]) > 6 / z) df.points.push([wx, wy]); this.app.requestOverlay(); return; }
      if (!d) { let hv = this.tool === 'select' ? this.hitTest(wx, wy) : null; if (this.tool === 'select') { if (this.trackLockHover(wx, wy, sx, sy, hv)) hv = null; } else if (this.lockHover) { this.lockHover = null; this.app.requestOverlay(); } if ((hv && hv.id) !== (this.hover && this.hover.id)) this.app.requestOverlay(); this.hover = hv; this.app.canvas.style.cursor = this.hover ? (this.posLocked(hv.type, this.getSel(hv)) ? 'pointer' : 'move') : this._lockBtnHover ? 'pointer' : ''; if (this.draft || this.tool.startsWith('place:') || this.tool === 'eraser' || this.tool === 'measure') this.app.requestOverlay(); return; }
      if (d.kind === 'locked') { if (this.moved && !d.told) { d.told = true; MA.dom.toast('Locked in place: it can be edited but not moved.'); } return; }
      if (d.kind === 'pan') { this.view.cam.x = d.cam.x - (sx - d.start[0]) / z; this.view.cam.y = d.cam.y - (sy - d.start[1]) / z; }
      else if (d.kind === 'move' && this.moved) { if (!d.cp) { this.checkpoint(); d.cp = true; } const dx = wx - d.start[0], dy = wy - d.start[1]; if (d.type === 'obj') { d.obj.x = this.snapV(d.orig[0] + dx); d.obj.y = this.snapV(d.orig[1] + dy); } else d.obj.points = d.orig.map((p) => [p[0] + dx, p[1] + dy]); }
      else if (d.kind === 'vertex') { if (!d.cp) { this.checkpoint(); d.cp = true; } const pts = d.obj.points.map((p) => p.slice()); pts[d.vi] = [this.snapV(wx), this.snapV(wy)]; d.obj.points = pts; }
      else if (d.kind === 'rotate') { if (!d.cp) { this.checkpoint(); d.cp = true; } let a = Math.atan2(wx - d.obj.x, -(wy - d.obj.y)); const st = e.shiftKey ? Math.PI / 180 : Math.PI / 12; a = Math.round(a / st) * st; d.obj.rot = a; }
      else if (d.kind === 'resize') { if (!d.cp) { this.checkpoint(); d.cp = true; } const o = d.obj; const c = Math.cos(o.rot || 0), s = Math.sin(o.rot || 0); const ox = d.opp[0], oy = d.opp[1]; const vx = wx - ox, vy = wy - oy; const lx = vx * c + vy * s, ly = -vx * s + vy * c; const nw = Math.max(1, Math.abs(lx)), nh = Math.max(1, Math.abs(ly)); o.w = Math.round(this.settings.snap ? this.snapV(nw) || nw : nw); o.h = Math.round(this.settings.snap ? this.snapV(nh) || nh : nh); const mx = lx / 2, my = ly / 2; o.x = ox + mx * c - my * s; o.y = oy + mx * s + my * c; }
      else if (d.kind === 'measure') this.measurePts[this.measurePts.length - 1] = [wx, wy];
      else if (d.kind === 'erase') this.eraseAt(wx, wy);
      else if (d.kind === 'stamp' && e.shiftKey && (d.kind2 === 'decor')) { const def = this.objDefFor(d.kind2, d.type); const sp = Math.max(def.w, def.h) * 1.1; if (Math.hypot(wx - d.last[0], wy - d.last[1]) > sp) { this.placeAt(d.kind2, d.type, wx + (Math.random() - 0.5) * sp * 0.4, wy + (Math.random() - 0.5) * sp * 0.4, true); d.last = [wx, wy]; } }
      if (d.kind === 'pan' || d.kind === 'measure' || d.kind === 'stamp' || (d.kind === 'move' && !d.cp)) this.app.requestOverlay();
      else if ((d.kind === 'move' || d.kind === 'rotate' || d.kind === 'resize') && d.type !== 'line' && d.type !== 'poly' && d.obj && d.obj.w !== undefined) { const b = this.objBox(d.obj); const p = d.lastBox; d.lastBox = b; this.app.requestRender(p ? [Math.min(p[0], b[0]), Math.min(p[1], b[1]), Math.max(p[2], b[2]), Math.max(p[3], b[3])] : null); }
      else this.app.requestRender();
    }
    pointerUp() {
      const d = this.drag; this.drag = null; if (d && d.cp) { this.app.changed(); this.app.ui.refreshPanel(); }
      if (this.draft) { this.draft.pressed = false; if (this.draft.free) this.commitDraft(); }
      this.app.requestRender();
    }
    dblClick(e, wx, wy) {
      if (this.draft) { this.commitDraft(); return; }
      if (this.tool !== 'select') return; const hit = this.hitTest(wx, wy); if (!hit) return; const o = this.getSel(hit);
      if (hit.type === 'line' && this.sel && this.sel.id === o.id) { // insert vertex
        let bi = 0, bd = Infinity; for (let i = 0; i < o.points.length - 1; i++) { const dd = G.distToSeg(wx, wy, o.points[i][0], o.points[i][1], o.points[i + 1][0], o.points[i + 1][1]); if (dd < bd) { bd = dd; bi = i; } } this.checkpoint(); const pts = o.points.map((p) => p.slice()); pts.splice(bi + 1, 0, [wx, wy]); o.points = pts; this.app.changed(); this.app.requestRender(); return; }
      this.onDoubleClickObject(o, hit);
    }
    onDoubleClickObject() {}
    commitDraft() {
      const df = this.draft; this.draft = null; if (!df) return; let pts = df.points; if (df.free) pts = G.simplify(pts, 2 / this.view.cam.z + 0.5);
      const need = df.mode === 'poly' ? 3 : 2; if (pts.length < need) { this.app.requestRender(); return; }
      this.checkpoint(); if (df.mode === 'line') { const def = this.lineDef(df.kind); const l = { id: U.uid('ln'), kind: df.kind, points: pts, width: def.width, closed: false, name: '' }; this.scene.lines.push(l); this.select({ type: 'line', id: l.id }); }
      else { const p = this.newPoly(df.kind, pts); this.scene.polys.push(p); this.markFresh([p.id]); this.select({ type: 'poly', id: p.id }); }
      this.app.changed();
    }
    newPoly(kind, pts) { return { id: U.uid('pl'), kind, points: pts, name: '', color: '#4f81bd' }; }
    objDefFor() { return { w: 10, h: 10 }; }
    placeAt(kind, type, wx, wy, noSelect) {
      const s = this.scene; if (wx < 0 || wy < 0 || wx > s.W || wy > s.H) return null; if (!noSelect) this.checkpoint(); else if (!this._stampCp) { this.checkpoint(); }
      const o = this.newObject(kind, type, this.snapV(wx), this.snapV(wy)); if (!o) return null; s.objects.push(o); this.app.changed(o.w !== undefined ? this.objBox(o) : null); if (!noSelect) this.select({ type: 'obj', id: o.id }); else this.app.requestRender(); return o;
    }
    async addLabel(wx, wy) { const txt = await MA.dom.prompt('New Label', 'Label text', ''); if (!txt) return; this.checkpoint(); const o = { id: U.uid('ob'), kind: 'label', type: 'label', text: txt, x: wx, y: wy, w: 10, h: 10, rot: 0, size: this.defaultLabelSize(), color: '' }; this.scene.objects.push(o); this.app.changed(); this.markFresh([o.id]); this.select({ type: 'obj', id: o.id }); }
    defaultLabelSize() { return 16; }
    eraseAt(wx, wy) { const hit = this.hitTest(wx, wy); if (!hit) { const lk = !this.moved && this.hitTest(wx, wy, 'locked'); if (lk && MA.Lock.startsLocked(lk.type, this.getSel(lk))) { const w = lk.type === 'poly' ? 'district' : 'label'; MA.dom.toast(`That ${w} is locked. Hover ${w === 'label' ? 'it' : 'its name'} with the Select tool to unlock it, or unlock all ${w}s in the Layers tab.`); }; return; } if (this.posLocked(hit.type, this.getSel(hit))) return; this.sel = hit; this.deleteSel(true); }
    deleteSel(quiet) {
      const o = this.getSel(); if (!o) return; if (this.posLocked(this.sel.type, o)) { if (!quiet) MA.dom.toast('This is locked. Unlock it before deleting it.'); return; } this.checkpoint(); const s = this.scene;
      if (this.sel.type === 'obj') s.objects.splice(s.objects.indexOf(o), 1); else if (this.sel.type === 'line') s.lines.splice(s.lines.indexOf(o), 1); else s.polys.splice(s.polys.indexOf(o), 1);
      if (!quiet) MA.dom.toast('Deleted. Press Ctrl+Z to undo.'); this.select(null); this.app.changed();
    }
    duplicateSel() { const o = this.getSel(); if (!o) return; this.checkpoint(); const c = U.deepClone(o); c.id = U.uid(this.sel.type === 'obj' ? 'ob' : 'ln'); delete c.unlocked; if (MA.Lock.startsLocked(this.sel.type, c)) { delete c.lock; this.markFresh([c.id]); } if (this.sel.type === 'obj') { c.x += 12; c.y += 12; this.scene.objects.push(c); } else { c.points = c.points.map((p) => [p[0] + 12, p[1] + 12]); (this.sel.type === 'line' ? this.scene.lines : this.scene.polys).push(c); } this.select({ type: this.sel.type, id: c.id }); this.app.changed(); }
    arrange(dir) { const o = this.getSel(); if (!o) return; const arr = this.sel.type === 'obj' ? this.scene.objects : this.sel.type === 'line' ? this.scene.lines : this.scene.polys; this.checkpoint(); arr.splice(arr.indexOf(o), 1); if (dir > 0) arr.push(o); else arr.unshift(o); this.app.changed(); this.app.requestRender(); }
    rotateSel(deg) { const o = this.getSel(); if (!o || this.sel.type !== 'obj') return; if (this.posLocked('obj', o)) { MA.dom.toast('Position locked: unlock it to rotate.'); return; } this.checkpoint(); o.rot = ((o.rot || 0) + deg * Math.PI / 180); this.app.changed(); this.app.ui.refreshPanel(); this.app.requestRender(); }
    keyDown(e) {
      const k = e.key;
      if (k === 'Enter' && this.draft) { this.commitDraft(); return true; }
      if (k === 'Escape') { if (this.draft) { this.draft = null; this.app.requestRender(); return true; } if (this.measurePts) { this.measurePts = null; this.app.requestRender(); return true; } if (this.sel) { this.select(null); if (this.kind === 'town' && this.tool !== 'select') this.app.setTool('select'); return true; } return false; }
      if ((k === 'Delete' || k === 'Backspace') && this.sel) { this.deleteSel(); return true; }
      if ((k === 'r' || k === 'R') && this.sel && !e.ctrlKey && !e.metaKey) { this.rotateSel(e.shiftKey ? -15 : 15); return true; }
      if ((k === 'd' || k === 'D') && (e.ctrlKey || e.metaKey) && this.sel) { e.preventDefault(); this.duplicateSel(); return true; }
      if (this.sel && this.sel.type === 'obj' && k.startsWith('Arrow')) { const o = this.getSel(); if (this.posLocked('obj', o)) return true; const st = e.shiftKey ? 10 : 1; if (!this._nudgeCp) { this.checkpoint(); this._nudgeCp = setTimeout(() => (this._nudgeCp = null), 600); } if (k === 'ArrowLeft') o.x -= st; if (k === 'ArrowRight') o.x += st; if (k === 'ArrowUp') o.y -= st; if (k === 'ArrowDown') o.y += st; this.app.changed(); this.app.requestRender(); return true; }
      return false;
    }
    render(ctx, opts = {}) {
      const v = this.view, z = v.cam.z, s = this.scene; const exporting = !!opts.export;
      if (!exporting) { v.screen(ctx); ctx.fillStyle = '#2a1f17'; ctx.fillRect(0, 0, v.vw, v.vh); }
      v.apply(ctx);
      if (!exporting) D.sheetShadow(ctx, s.W, s.H, z);
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, s.W, s.H); ctx.clip();
      this.drawBackground(ctx, z, opts);
      for (const p of s.polys) if (this.layerOn(this.layerKeyForPoly(p)) && this.layerShown('poly', p)) this.withAlpha(ctx, 'poly', p, () => this.drawPoly(ctx, p, z, opts));
      const lineOrder = this.lineOrder || ((l) => 0); const ls = s.lines.slice().sort((a, b) => lineOrder(a) - lineOrder(b));
      for (const l of ls) if (this.layerOn(this.layerKeyForLine(l)) && this.layerShown('line', l)) this.withAlpha(ctx, 'line', l, () => this.drawLineFeature(ctx, l, z, opts));
      const passes = this.objectPasses || [['building', 'furniture'], ['decor'], ['npc', 'item', 'poi'], ['label']];
      const cb = exporting ? null : v.cullBox(70 / z); for (const pass of passes) { this.beforePass(ctx, pass, z, opts); for (const o of s.objects) { if (!pass.includes(o.kind) || !this.layerOn(this.layerKeyForObj(o.kind))) continue; if (cb) { const r = o.kind === 'label' ? (o.size || 10) * String(o.text || '').length * 0.4 : Math.hypot(o.w || 0, o.h || 0) / 2; if (o.x + r < cb.x0 || o.x - r > cb.x1 || o.y + r < cb.y0 || o.y - r > cb.y1) continue; } if (o.hidden && (!this.app.dmMode || exporting && !this.app.dmMode)) continue; if (o.hidden && exporting && !opts.includeHidden) continue; if (!this.layerShown('obj', o)) continue; this.withAlpha(ctx, 'obj', o, () => this.drawObject(ctx, o, z, opts)); } }
      this.drawOverlay(ctx, z, opts);
      ctx.restore();
      if (this.settings.grid && this.layerOn('grid')) D.grid(ctx, v, this.settings.grid, 0, 0, s.W, s.H);
      if (!this.ownFrame) { ctx.strokeStyle = '#3a2817'; ctx.lineWidth = 2 / z; ctx.strokeRect(0, 0, s.W, s.H); }
    }
    // generous world box an object can paint into (roof overhang, badge, name label)
    objBox(o) { const z = this.view.cam.z; const r = Math.hypot(o.w || 0, o.h || 0) / 2 + 70 / z; return [o.x - r, o.y - r, o.x + r, o.y + r]; }
    renderOverlay(ctx) { this.view.apply(ctx); this.drawSelection(ctx, this.view.cam.z); this.drawLockHover(ctx); this.view.apply(ctx); }
    drawOverlay() {}
    beforePass() {} // called before each group of objects is drawn
    drawSelection(ctx, z) {
      const o = this.getSel(); if (o) {
        ctx.save(); ctx.strokeStyle = '#d4a017'; ctx.lineWidth = 2 / z; ctx.setLineDash([6 / z, 4 / z]);
        if (this.sel.type === 'obj') { const w = o.kind === 'label' ? this.labelWidth(o) : o.w, h = o.kind === 'label' ? o.size * 1.2 : o.h; const cs = G.rectCorners({ ...o, w: w + 4 / z, h: h + 4 / z }); ctx.beginPath(); cs.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
          if (o.kind !== 'label' && !this.posLocked(this.sel.type, o)) { const hd = this.handles(o); ctx.beginPath(); const top = [(hd.corners[0][0] + hd.corners[1][0]) / 2, (hd.corners[0][1] + hd.corners[1][1]) / 2]; ctx.moveTo(top[0], top[1]); ctx.lineTo(hd.rot[0], hd.rot[1]); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(hd.rot[0], hd.rot[1], 6 / z, 0, 7); ctx.fill(); ctx.stroke(); MA.icon.draw(ctx, 'sunrise', hd.rot[0], hd.rot[1], 0.01, '#000');
            if (this.resizable(o)) for (const p of hd.corners) { ctx.fillStyle = '#fff'; ctx.fillRect(p[0] - 4.5 / z, p[1] - 4.5 / z, 9 / z, 9 / z); ctx.strokeRect(p[0] - 4.5 / z, p[1] - 4.5 / z, 9 / z, 9 / z); } } }
        else { ctx.setLineDash([]); ctx.strokeStyle = 'rgba(212,160,23,0.8)'; ctx.lineWidth = 3 / z; ctx.beginPath(); o.points.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); if (this.sel.type === 'poly' || o.closed) ctx.closePath(); ctx.stroke(); for (const p of o.points) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(p[0], p[1], 5 / z, 0, 7); ctx.fill(); ctx.strokeStyle = '#a07000'; ctx.lineWidth = 1.5 / z; ctx.stroke(); } }
        ctx.restore();
      }
      if (this.hover && (!this.sel || this.hover.id !== this.sel.id)) { const ho = this.getSel(this.hover); if (ho && this.hover.type === 'obj' && ho.kind !== 'label') { ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.5 / z; const cs = G.rectCorners({ ...ho, w: ho.w + 3 / z, h: ho.h + 3 / z }); ctx.beginPath(); cs.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.stroke(); ctx.restore(); } }
      if (this.draft) { const df = this.draft; const pts = df.points.concat(this.cursor && !df.free ? [this.cursor] : []); ctx.save(); ctx.strokeStyle = '#8b1a1a'; ctx.lineWidth = 2 / z; ctx.setLineDash([6 / z, 4 / z]); ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); if (df.mode === 'poly' && pts.length > 2) ctx.closePath(); ctx.stroke(); ctx.restore(); }
      if (this.measurePts) D.measure(ctx, this.view, this.measurePts, (L) => this.unitText(L));
      if (this.tool.startsWith('place:') && this.cursor) { const [, kind, type] = this.tool.split(':'); const def = this.objDefFor(kind, type); ctx.save(); ctx.globalAlpha = 0.45; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5 / z; ctx.setLineDash([4 / z, 3 / z]); ctx.strokeRect(this.cursor[0] - def.w / 2, this.cursor[1] - def.h / 2, def.w, def.h); ctx.restore(); }
    }
    popup() { return null; }
  }
  MA.SceneEditor = SceneEditor;
})(window.MA);
