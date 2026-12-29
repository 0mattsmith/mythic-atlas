/* D&D Map Builder - World Map Editor */
'use strict';
(function (MA) {
  const U = MA.util, G = MA.geom, D = MA.draw, T = MA.T;

  const COAST_TOOLS = {
    land: { label: 'Land Brush', icon: 'island', hint: 'Paint new land. Drag to draw coastlines freely.' },
    sea: { label: 'Sea Brush', icon: 'big-wave', hint: 'Paint ocean to carve away land.' },
    raise: { label: 'Raise Land', icon: 'mountains', hint: 'Gradually raise elevation. Shallow seas become new coastline.' },
    lower: { label: 'Lower Land', icon: 'wave-crest', hint: 'Gradually lower elevation. Low land sinks below the sea.' },
    smooth: { label: 'Smooth Coast', icon: 'magic-broom', hint: 'Smooth and soften coastlines and landmass shapes.' },
    roughen: { label: 'Roughen Coast', icon: 'falling-rocks', hint: 'Add natural, jagged irregularity to coastlines.' },
    island: { label: 'Island', icon: 'palm-tree', hint: 'Click to raise a random island (size = brush).' },
    archipelago: { label: 'Archipelago', icon: 'sea-dragon', hint: 'Click to scatter a chain of small islands.' },
    bay: { label: 'Bay / Cove', icon: 'anchor', hint: 'Drag from the sea into land to carve a bay or cove.' },
    peninsula: { label: 'Peninsula', icon: 'lighthouse', hint: 'Drag from land out to sea to grow a peninsula.' },
    beach: { label: 'Beaches', icon: 'palm-tree', hint: 'Paint sandy beaches along coastlines.' },
    cliffs: { label: 'Coastal Cliffs', icon: 'stone-pile', hint: 'Paint rocky cliffs along coastlines (drawn with heavy ink).' },
  };

  class WorldEditor {
    constructor(app, world) {
      this.app = app; this.kind = 'world'; this.view = new MA.View(); this.view.minZ = 0.3; this.view.maxZ = 60;
      this.tool = 'select'; this.brush = 6; this.strength = 5; this.createLand = false; this.labelStyle = 'region'; this.sel = null; this.drag = null; this.lineDraft = null; this.measurePts = null; this.hover = null;
      this.history = new MA.History(() => this.snap(), (s) => this.restore(s), 60);
      this.setWorld(world);
    }
    setWorld(world) {
      this.world = world; this.renderer = new MA.WorldRenderer(world, { live: this.livePaint() }); this.rasterCache = null; this.history.clear(); this.sel = null;
    }
    // how the map sheet shows itself while it is still being painted (see startPass in world-render.js)
    livePaint() {
      const app = this.app;
      return { current: (r) => this.renderer === r, centre: () => (this.view && this.view.cam && this.view.cam.z ? [this.view.cam.x, this.view.cam.y] : null),
        painted: (rect) => { if (app.ed === this) app.requestRender(rect || undefined); },
        done: () => { app._miniVersion = (app._miniVersion || 0) + 1; if (this._thumbEarly) { this._thumbEarly = false; app.dirty = true; app.autosave(); } } }; // saved while half painted: save again for a proper thumbnail
    }
    get layers() { return MA.NameLayers.split(this.world.settings).layers; }
    bounds() { return { x: 0, y: 0, w: this.world.W, h: this.world.H }; }
    fit(anim) { const z = this.view.fitZ(this.world.W, this.world.H, 0.94); const t = { x: this.world.W / 2, y: this.world.H / 2, z }; if (anim) this.app.animateCam(this.view, t, 400); else Object.assign(this.view.cam, t); }
    // ---------- history ----------
    snap() {
      const w = this.world; if (!this.rasterCache) this.rasterCache = { t: w.terrain.slice(), e: w.elev.slice() };
      return { vec: JSON.stringify({ s: w.settlements, l: w.lines, b: w.labels, m: w.markers }), terrain: this.rasterCache.t, elev: this.rasterCache.e };
    }
    rasterChanged() { this.rasterCache = null; }
    restore(s) {
      const w = this.world; const v = JSON.parse(s.vec); w.settlements = v.s; w.lines = v.l; w.labels = v.b; w.markers = v.m;
      // diff raster
      let x0 = w.W, y0 = w.H, x1 = -1, y1 = -1; const W = w.W;
      for (let i = 0; i < w.terrain.length; i++) if (w.terrain[i] !== s.terrain[i] || w.elev[i] !== s.elev[i]) { const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 >= 0) { w.terrain.set(s.terrain); w.elev.set(s.elev); this.renderer.markDirty(x0, y0, x1 + 1, y1 + 1); }
      this.rasterCache = { t: s.terrain, e: s.elev };
      if (this.sel && !this.getSel()) this.sel = null; this.app.changed(); this.app.ui.refreshPanel();
    }
    checkpoint() { this.history.checkpoint(); }
    // ---------- tools ----------
    toolSections() {
      const sec = [];
      sec.push({ title: 'Tools', items: [
        { id: 'select', label: 'Select', icon: 'arrow-cursor', hint: 'Select, move and edit features. Click a settlement, then Enter Town (or double-click it).' },
        { id: 'pan', label: 'Pan', icon: 'hand', hint: 'Drag to move around the map. (Also: middle mouse, or hold Space)' },
        { id: 'measure', label: 'Measure', icon: 'pencil-ruler', hint: 'Drag to measure distance. Shift-click to add waypoints.' },
        { id: 'label', label: 'Label', icon: 'quill', hint: 'Click to place a map label.' },
        { id: 'eraser', label: 'Erase', icon: 'trash-can', hint: 'Click features (settlements, rivers, roads, labels, markers) to delete them.' },
      ] });
      sec.push({ title: 'Terrain Brushes', items: MA.TERRAIN.map((t) => ({ id: 'terrain:' + t.key, label: t.name, icon: t.icon, swatch: MA.World.theme(this.world).terrain[t.key], hint: `Paint ${t.name.toLowerCase()} onto the land.` })) });
      sec.push({ title: 'Coastlines', items: Object.entries(COAST_TOOLS).map(([k, v]) => ({ id: 'coast:' + k, label: v.label, icon: v.icon, hint: v.hint })), extra: [{ label: 'Randomise all coastlines', icon: 'perspective-dice-six-faces-random', action: () => this.randomCoast() }] });
      sec.push({ title: 'Rivers, Roads & Borders', items: Object.entries(MA.WORLD_LINES).map(([k, v]) => ({ id: 'line:' + k, label: v.name, icon: v.icon, hint: 'Click to add points, double-click (or Enter) to finish. Or press and drag to draw freehand.' })) });
      sec.push({ title: 'Settlements', items: Object.entries(MA.SETTLEMENTS).map(([k, v]) => ({ id: 'settle:' + k, label: v.name, icon: v.icon, draggable: true, hint: 'Click the map (or drag this button onto it) to place a ' + v.name.toLowerCase() + '.' })) });
      sec.push({ title: 'Location Markers', items: Object.entries(MA.MARKERS).filter(([, v]) => !v.special).map(([k, v]) => ({ id: 'marker:' + k, label: v.name, icon: v.icon, draggable: true, hint: 'Click the map (or drag) to place a ' + v.name.toLowerCase() + ' marker.' })) });
      if (MA.WorldExtras) sec.push(...MA.WorldExtras.toolSections(this));
      return sec;
    }
    isBrush(t = this.tool) { return t.startsWith('terrain:') || ['coast:land', 'coast:sea', 'coast:raise', 'coast:lower', 'coast:smooth', 'coast:roughen', 'coast:beach', 'coast:cliffs', 'coast:island', 'coast:archipelago', 'coast:bay', 'coast:peninsula'].includes(t); }
    setTool(t) { this.finishLine(); this.tool = t; this.measurePts = null; if (t !== 'select') this.sel = this.sel; this.app.requestRender(); }
    // ---------- raster painting ----------
    dab(wx, wy, mode) {
      const w = this.world, W = w.W, H = w.H, R = this.brush; const r2 = R * R; const one = R < 1; // under 1: paint only the cell under the cursor
      let x0 = Math.max(0, Math.floor(wx - R)), x1 = Math.min(W - 1, Math.ceil(wx + R)), y0 = Math.max(0, Math.floor(wy - R)), y1 = Math.min(H - 1, Math.ceil(wy + R));
      if (one) { x0 = x1 = U.clamp(Math.floor(wx), 0, W - 1); y0 = y1 = U.clamp(Math.floor(wy), 0, H - 1); }
      const E = w.elev, Tr = w.terrain; const str = this.strength; const nz = this.noise || (this.noise = U.makeNoise(w.seed + 77));
      let tKey = null; if (mode.startsWith('terrain:')) tKey = T[mode.slice(8)];
      const smoothSrc = mode === 'coast:smooth' ? E.slice() : null; const landBefore = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * W + x; landBefore.push(E[i] > 0 && Tr[i] !== T.lake ? 1 : 0); }
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - wx, dy = y + 0.5 - wy; const d2 = dx * dx + dy * dy; if (!one && d2 > r2) continue; const i = y * W + x; const fall = one ? 1 : 1 - Math.sqrt(d2) / (R + 0.001);
        if (tKey != null) {
          if (E[i] <= 0) { if (!this.createLand) continue; E[i] = Math.max(E[i], 6); }
          if (tKey === T.lake && R > 2 && fall < 0.08 && U.hash2(x, y, 5) > 0.5) continue;
          Tr[i] = tKey; if (tKey === T.mountains && E[i] < 60) E[i] = Math.min(127, Math.max(E[i], 40 + Math.round(fall * 50)));
          else if (tKey === T.hills && E[i] < 35) E[i] = Math.max(E[i], 25 + Math.round(fall * 15));
          continue;
        }
        switch (mode) {
          case 'coast:land': { const tgt = Math.round(5 + fall * 12 + nz(x * 0.35, y * 0.35) * 3); if (E[i] < tgt) { if (E[i] <= 0 && Tr[i] === T.lake) Tr[i] = T.grass; E[i] = Math.max(1, tgt); } break; }
          case 'coast:sea': { const tgt = Math.round(-6 - fall * 30); if (E[i] > tgt) E[i] = tgt; break; }
          case 'coast:raise': E[i] = U.clamp(E[i] + Math.max(1, Math.round(str * fall * 1.5)), -127, 127); break;
          case 'coast:lower': E[i] = U.clamp(E[i] - Math.max(1, Math.round(str * fall * 1.5)), -127, 127); break;
          case 'coast:smooth': { let s = 0, c = 0; for (let yy = -1; yy <= 1; yy++) for (let xx = -1; xx <= 1; xx++) { const X = x + xx, Y = y + yy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; s += smoothSrc[Y * W + X]; c++; } const a = 0.25 + str * 0.06; const v = Math.round(E[i] + (s / c - E[i]) * a * fall * 1.6); E[i] = U.clamp(v, -127, 127); break; }
          case 'coast:roughen': { const v = nz(x * 0.45 + this.strokeSeed, y * 0.45) + 0.5 * nz(x * 1.1, y * 1.1 + this.strokeSeed); E[i] = U.clamp(Math.round(E[i] + v * str * 2.2 * fall), -127, 127); break; }
          case 'coast:beach': case 'coast:cliffs': { if (E[i] <= 0 || Tr[i] === T.lake) break; let nearSea = false; for (let yy = -2; yy <= 2 && !nearSea; yy++) for (let xx = -2; xx <= 2; xx++) { const X = x + xx, Y = y + yy; if (X >= 0 && Y >= 0 && X < W && Y < H && E[Y * W + X] <= 0) { nearSea = true; break; } } if (nearSea) Tr[i] = mode === 'coast:beach' ? T.beach : T.cliffs; break; }
        }
      }
      let coast = false, q = 0; for (let y = y0; y <= y1 && !coast; y++) for (let x = x0; x <= x1; x++, q++) { const i = y * W + x; if ((E[i] > 0 && Tr[i] !== T.lake ? 1 : 0) !== landBefore[q]) { coast = true; break; } }
      this.renderer.markDirty(x0, y0, x1 + 1, y1 + 1, coast ? 7 : 3); this.rasterChanged();
    }
    carve(a, b, raise) { // bay or peninsula along segment
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]); const steps = Math.max(2, Math.ceil(L / 0.7)); const w = this.world, W = w.W, H = w.H; const nz = U.makeNoise((Math.random() * 1e9) | 0);
      for (let s = 0; s <= steps; s++) { const t = s / steps; const cx = a[0] + (b[0] - a[0]) * t, cy = a[1] + (b[1] - a[1]) * t; const R = this.brush * (raise ? (1 - t * 0.75) : (0.35 + 0.65 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.5)));
        const x0 = Math.max(0, Math.floor(cx - R - 1)), x1 = Math.min(W - 1, Math.ceil(cx + R + 1)), y0 = Math.max(0, Math.floor(cy - R - 1)), y1 = Math.min(H - 1, Math.ceil(cy + R + 1));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / (R * (0.85 + 0.3 * nz(x * 0.3, y * 0.3)) + 0.01); if (d > 1) continue; const i = y * W + x;
          if (raise) { const tg = Math.round(4 + (1 - d) * 14); if (w.elev[i] < tg) { if (w.elev[i] <= 0) w.terrain[i] = d > 0.75 ? T.beach : T.grass; w.elev[i] = tg; } }
          else { const tg = Math.round(-4 - (1 - d) * 22); if (w.elev[i] > tg) w.elev[i] = tg; } }
        this.renderer.markDirty(x0, y0, x1 + 1, y1 + 1); }
      this.rasterChanged();
    }
    randomCoast() {
      this.checkpoint(); const w = this.world, W = w.W, H = w.H; const nz = U.makeNoise((Math.random() * 1e9) | 0); const E = w.elev;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (Math.abs(E[i]) > 30) continue; const v = nz.fbm(x * 0.09, y * 0.09, 4) * 26 + nz(x * 0.4, y * 0.4) * 6; E[i] = U.clamp(Math.round(E[i] + v * (1 - Math.abs(E[i]) / 30)), -127, 127); if (E[i] > 0 && E[i] < 4 && w.terrain[i] === T.lake) w.terrain[i] = T.grass; }
      this.rasterChanged(); this.renderer.renderAll(); this.app.changed(); MA.dom.toast('Coastlines randomised. Ctrl+Z to undo.');
    }
    // ---------- hit testing ----------
    stlSize(s) { const z = this.view.cam.z; return U.clamp(12 + z * 2.4, 18, 46) * (MA.SETTLEMENTS[s.type] || MA.SETTLEMENTS.village).r * MA.iconK(this.world, s); }
    // the settlement under the cursor: its icon (with a little slack) or its name, nearest first
    stlAt(wx, wy, mode) { const w = this.world, z = this.view.cam.z, dm = this.app.dmMode; let best = null, bd = 1e9; const ctx = this.app.octx;
      for (const s of w.settlements) { if (s.hidden && !dm) continue; if (!this.hitOk('settlement', s, mode)) continue; const def = MA.SETTLEMENTS[s.type] || MA.SETTLEMENTS.village; const size = this.stlSize(s) / z; const d = Math.hypot(wx - s.x, wy - s.y);
        let hit = d < size / 2 + 5 / z;
        const lp = this._lblPos && this._lblPos.get(s.id); if (!hit && lp && lp.b) hit = wx >= lp.b.x0 - 3 / z && wx <= lp.b.x1 + 3 / z && wy >= lp.b.y0 && wy <= lp.b.y1;
        else if (!hit && lp !== null) { const fs = U.clamp(10 + z * 1.2, 11, 20) * (def.r > 1.2 ? 1.15 : 1) * MA.nameK(s) / z; const ty = s.y + size * 0.55 + fs * 0.7; if (Math.abs(wy - ty) < fs * 0.65) { ctx.save(); ctx.font = (fs * z) + 'px MedievalSharp'; const tw = ctx.measureText(s.name || '').width / z; ctx.restore(); hit = Math.abs(wx - s.x) < tw / 2 + 3 / z; } }
        if (hit && d < bd) { bd = d; best = s; } }
      return best; }
    hitTest(wx, wy, mode) {
      const w = this.world, z = this.view.cam.z; const L = this.layers; const dm = this.app.dmMode;
      const st = L.settlements ? this.stlAt(wx, wy, mode) : null; if (st) return { type: 'settlement', id: st.id };
      if (L.markers) for (let i = w.markers.length - 1; i >= 0; i--) { const m = w.markers[i]; if (m.hidden && !dm) continue; if (!this.hitOk('marker', m, mode)) continue; if (MA.WorldExtras && MA.WorldExtras.isSpecial(m)) { if (MA.WorldExtras.hit(m, wx, wy, z)) return { type: 'marker', id: m.id }; continue; } const s = 24 * MA.iconK(this.world, m) / z; if (Math.abs(wx - m.x) < s * 0.55 && wy < m.y + 2 / z && wy > m.y - s * 1.5) return { type: 'marker', id: m.id }; }
      if (L.labels) for (let i = w.labels.length - 1; i >= 0; i--) { const l = w.labels[i]; if (!this.hitOk('label', l, mode)) continue; const lb = this.labelBox(l); const [lx, ly] = G.toLocal(wx, wy, { x: l.x, y: l.y, rot: l.angle || 0 }); if (Math.abs(lx) < lb.w / 2 && Math.abs(ly) < lb.h / 2) return { type: 'label', id: l.id }; }
      for (let i = w.lines.length - 1; i >= 0; i--) { const ln = w.lines[i]; if (!this.lineVisible(ln) || !this.hitOk('line', ln, mode)) continue; const tol = Math.max(6 / z, (MA.WORLD_LINES[ln.kind].width * (ln.width || 1)) / 2 + 2 / z); if (G.distToPolyline(wx, wy, ln.kind === 'river' && MA.Water && MA.Water.riverPath ? MA.Water.riverPath(ln) : ln.points) < tol) return { type: 'line', id: ln.id }; }
      return null;
    }
    lineVisible(ln) { const L = this.layers; return ln.kind === 'river' ? L.rivers : ln.kind === 'border' ? L.borders : L.roads; }
    getSel(sel = this.sel) { if (!sel) return null; const w = this.world; const arr = { settlement: w.settlements, marker: w.markers, label: w.labels, line: w.lines }[sel.type]; return arr ? arr.find((o) => o.id === sel.id) : null; }
    select(sel) { this.sel = sel; this.app.ui.refreshPanel(); this.app.requestRender(); }
    deleteSel() {
      const o = this.getSel(); if (!o) return; if (this.posLocked(this.sel.type, o)) { MA.dom.toast('This is locked. Unlock it before deleting it.'); return; } this.checkpoint(); const w = this.world;
      if (this.sel.type === 'settlement') w.settlements = w.settlements.filter((s) => s !== o);
      if (this.sel.type === 'marker') w.markers = w.markers.filter((s) => s !== o);
      if (this.sel.type === 'label') w.labels = w.labels.filter((s) => s !== o);
      if (this.sel.type === 'line') w.lines = w.lines.filter((s) => s !== o);
      MA.dom.toast('Deleted. Press Ctrl+Z to undo.'); this.select(null); this.app.changed();
    }
    // ---------- input ----------
    pointerDown(e, wx, wy, sx, sy) {
      const t = this.tool; this.downAt = [sx, sy]; this.moved = false;
      if (t === 'select') {
        if (this.lockButtonDown(sx, sy)) return;
        if (this.sel && this.lockOf(this.sel.type, this.getSel()) === 'sel' && MA.geom.pointInPoly(wx, wy, this.outlineOf(this.sel.type, this.getSel()))) { this.drag = this.panLocked(sx, sy); return; }
        if (this.lockHover) { if (this.sel) this.select(null); if (this.lockHover.type === 'label' && MA.WorldExtras && MA.WorldExtras.crossingClick(this, wx, wy, sx, sy)) return; this.drag = { kind: 'pan', start: [sx, sy], cam: { ...this.view.cam } }; return; }
        const ln = this.sel && this.sel.type === 'line' ? this.getSel() : null;
        if (ln && !this.posLocked('line', ln)) { const z = this.view.cam.z; const vi = ln.points.findIndex((p) => Math.hypot(p[0] - wx, p[1] - wy) < 7 / z); if (vi >= 0) { this.drag = { kind: 'vertex', obj: ln, vi }; return; } }
        const hit = this.hitTest(wx, wy);
        if ((!hit || hit.type === 'line') && MA.WorldExtras && MA.WorldExtras.crossingClick(this, wx, wy, sx, sy)) return;
        if (hit) { if (!this.sel || this.sel.id !== hit.id) this.select(hit); const o = this.getSel(); if (this.posLocked(hit.type, o)) { this.drag = this.panLocked(sx, sy); return; } this.drag = { kind: 'move', obj: o, type: hit.type, start: [wx, wy], orig: hit.type === 'line' ? o.points.map((p) => p.slice()) : [o.x, o.y] }; }
        else { if (this.sel) this.select(null); this.drag = { kind: 'pan', start: [sx, sy], cam: { ...this.view.cam } }; }
        return;
      }
      if (t === 'pan') { this.drag = { kind: 'pan', start: [sx, sy], cam: { ...this.view.cam } }; return; }
      if (t === 'measure') { if (e.shiftKey && this.measurePts) this.measurePts.push([wx, wy]); else this.measurePts = [[wx, wy], [wx, wy]]; this.drag = { kind: 'measure' }; return; }
      if (t === 'eraser') { this.eraseAt(wx, wy); this.drag = { kind: 'erase' }; return; }
      if (t === 'label') { this.addLabel(wx, wy); return; }
      if (t.startsWith('settle:')) { this.placeSettlement(t.slice(7), wx, wy); return; }
      if (t.startsWith('marker:')) { this.placeMarker(t.slice(7), wx, wy); return; }
      if (t.startsWith('army:') && MA.WorldExtras) { MA.WorldExtras.placeArmy(this, t.slice(5), wx, wy); return; }
      if (t.startsWith('line:')) { if (!this.lineDraft) this.lineDraft = { kind: t.slice(5), points: [[wx, wy]], free: false, pressed: true }; else { const lp = this.lineDraft.points[this.lineDraft.points.length - 1]; if (Math.hypot(lp[0] - wx, lp[1] - wy) * this.view.cam.z > 5) this.lineDraft.points.push([wx, wy]); this.lineDraft.pressed = true; } this.app.requestRender(); return; }
      if (t === 'coast:island' || t === 'coast:archipelago') { this.checkpoint(); if (t === 'coast:island') MA.WorldGen.stampIsland(this.world, wx, wy, Math.max(1, this.brush), (Math.random() * 1e9) | 0); else { const n = 4 + ((Math.random() * 5) | 0); for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, d = Math.random() * this.brush * 2.4; MA.WorldGen.stampIsland(this.world, wx + Math.cos(a) * d, wy + Math.sin(a) * d, Math.max(1.5, this.brush * (0.2 + Math.random() * 0.35)), (Math.random() * 1e9) | 0); } }
        const R = this.brush * 4; this.renderer.markDirty(wx - R, wy - R, wx + R, wy + R); this.rasterChanged(); this.app.changed(); this.app.requestRender(); return; }
      if (t === 'coast:bay' || t === 'coast:peninsula') { this.drag = { kind: 'carve', a: [wx, wy], b: [wx, wy] }; return; }
      if (this.isBrush(t)) { this.checkpoint(); this.strokeSeed = Math.random() * 100; this.dab(wx, wy, t); this.drag = { kind: 'brush', last: [wx, wy] }; this.app.requestRender(); }
    }
    pointerMove(e, wx, wy, sx, sy) {
      this.cursor = [wx, wy]; const d = this.drag;
      if (this.downAt && Math.hypot(sx - this.downAt[0], sy - this.downAt[1]) > 4) this.moved = true;
      if (this.lineDraft && this.lineDraft.pressed && this.moved) { const ld = this.lineDraft; ld.free = true; const lp = ld.points[ld.points.length - 1]; if (Math.hypot(wx - lp[0], wy - lp[1]) > 0.6) ld.points.push([wx, wy]); this.app.requestOverlay(); return; }
      if (!d) { if (this.lineDraft || this.isBrush() || this.tool === 'eraser') this.app.requestOverlay(); let hv = this.tool === 'select' ? this.hitTest(wx, wy) : null; if (this.tool === 'select') { if (this.trackLockHover(wx, wy, sx, sy, hv)) hv = null; } else if (this.lockHover) { this.lockHover = null; this.app.requestOverlay(); } if ((hv && hv.id) !== (this.hover && this.hover.id)) { this.hover = hv; this.app.requestOverlay(); } this.app.canvas.style.cursor = this.hover || this._lockBtnHover ? 'pointer' : ''; this.app.hoverTip(this.hover && this.hover.type === 'settlement' ? this.getSel(this.hover) : null, sx, sy); return; }
      if (d.kind === 'pan' && d.locked && this.moved && !d.told) { d.told = true; this.sayLocked(); }
      if (d.kind === 'pan') { this.view.cam.x = d.cam.x - (sx - d.start[0]) / this.view.cam.z; this.view.cam.y = d.cam.y - (sy - d.start[1]) / this.view.cam.z; }
      else if (d.kind === 'move' && this.moved) { if (!d.cp) { this.checkpoint(); d.cp = true; } const dx = wx - d.start[0], dy = wy - d.start[1]; if (d.type === 'line') d.obj.points = d.orig.map((p) => [p[0] + dx, p[1] + dy]); else { d.obj.x = U.clamp(d.orig[0] + dx, 0, this.world.W); d.obj.y = U.clamp(d.orig[1] + dy, 0, this.world.H); } }
      else if (d.kind === 'vertex') { if (!d.cp) { this.checkpoint(); d.cp = true; } const pts = d.obj.points.map((p) => p.slice()); pts[d.vi] = [wx, wy]; d.obj.points = pts; }
      else if (d.kind === 'measure') { this.measurePts[this.measurePts.length - 1] = [wx, wy]; }
      else if (d.kind === 'erase') this.eraseAt(wx, wy);
      else if (d.kind === 'carve') d.b = [wx, wy];
      else if (d.kind === 'brush') { const [lx, ly] = d.last; const L = Math.hypot(wx - lx, wy - ly); const step = this.fineBrush && this.fineBrush() ? Math.max(0.03, this.brush * 0.35) : this.brush < 1 ? 0.3 : Math.max(0.5, this.brush * 0.3); if (L >= step) { const n = Math.ceil(L / step); for (let k = 1; k <= n; k++) this.dab(lx + (wx - lx) * k / n, ly + (wy - ly) * k / n, this.tool); d.last = [wx, wy]; } }
      if (d.kind === 'pan' || d.kind === 'measure' || d.kind === 'carve' || (d.kind === 'brush' && !this.renderer.dirty)) this.app.requestOverlay(); else if (d.kind === 'brush') { const r = this.renderer.dirty; this.app.requestRender([r[0] - 9, r[1] - 9, r[2] + 9, r[3] + 9]); } else this.app.requestRender();
    }
    pointerUp(e, wx, wy) {
      const d = this.drag; this.drag = null;
      if (d && d.kind === 'carve') { if (Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]) > 0.5) { this.checkpoint(); this.carve(d.a, d.b, this.tool === 'coast:peninsula'); this.app.changed(); } }
      if (d && (d.kind === 'move' || d.kind === 'vertex') && d.cp) { this.app.changed(); this.app.ui.refreshPanel(); }
      if (d && d.kind === 'brush') this.app.changed();
      if (this.lineDraft) { this.lineDraft.pressed = false; if (this.lineDraft.free) this.finishLine(); }
      this.app.requestRender();
    }
    dblClick(e, wx, wy) {
      if (this.tool.startsWith('line:') && this.lineDraft) { // remove duplicate point from the double click
        this.finishLine(); return; }
      if (this.tool === 'select') { const hit = this.hitTest(wx, wy); if (hit && hit.type === 'settlement') this.app.enterTown(this.getSel(hit)); else if (hit && hit.type === 'marker' && MA.CAVE_MARKERS && MA.CAVE_MARKERS.includes(this.getSel(hit).type)) this.app.enterCave(this.getSel(hit)); else if (hit && hit.type === 'marker' && MA.BattleMaps && MA.BattleMaps.is(this.getSel(hit))) this.app.enterBattle(this.getSel(hit)); else if (hit && hit.type === 'label') this.app.ui.focusField('text'); }
    }
    finishLine() {
      const ld = this.lineDraft; this.lineDraft = null; if (!ld) return; let pts = ld.points; if (ld.free) pts = G.simplify(pts, 0.35);
      if (pts.length < 2 || G.polylineLength(pts) < 0.5) { this.app.requestRender(); return; }
      this.checkpoint(); const ln = { id: U.uid('ln'), kind: ld.kind, points: pts, width: 1, name: '' }; this.world.lines.push(ln); this.app.changed(); this.select({ type: 'line', id: ln.id });
    }
    keyDown(e) {
      if (e.key === 'Enter' && this.lineDraft) { this.finishLine(); return true; }
      if (e.key === 'Escape') { if (this.lineDraft) { this.lineDraft = null; this.app.requestRender(); return true; } if (this.measurePts) { this.measurePts = null; this.app.requestRender(); return true; } if (this.sel) { this.select(null); if (this.tool !== 'select') this.app.setTool('select'); return true; } }
      if ((e.key === 'Delete' || e.key === 'Backspace') && this.sel) { this.deleteSel(); return true; }
      if (e.key === 'Enter' && this.sel && this.sel.type === 'settlement') { this.app.enterTown(this.getSel()); return true; }
      if (e.key === '[') { this.brush = Math.max((MA.Water && MA.Water.MIN_BRUSH) || 0.5, this.brush <= 1 ? this.brush / 1.3 : this.brush <= 3 ? this.brush - 0.5 : this.brush - 1); this.app.ui.refreshPanel(); this.app.requestRender(); return true; }
      if (e.key === ']') { this.brush = Math.min(40, this.brush < 0.8 ? this.brush * 1.3 : this.brush < 3 ? this.brush + 0.5 : Math.floor(this.brush) + 1); this.app.ui.refreshPanel(); this.app.requestRender(); return true; }
      return false;
    }
    eraseAt(wx, wy) { const hit = this.hitTest(wx, wy); if (!hit) { const lk = !this.moved && this.hitTest(wx, wy, 'locked'); if (lk && MA.Lock.startsLocked(lk.type, this.getSel(lk))) MA.dom.toast('That label is locked. Hover it with the Select tool to unlock it, or unlock all labels in the Layers tab.'); return; } if (this.posLocked(hit.type, this.getSel(hit))) { if (!this.moved) this.sayLocked('erase'); return; } this.sel = hit; this.deleteSel(); }
    placeSettlement(type, wx, wy) {
      if (wx < 0 || wy < 0 || wx > this.world.W || wy > this.world.H) return; this.checkpoint(); const r = U.rng((Math.random() * 1e9) | 0);
      const s = { id: U.uid('stl'), name: MA.names.place(r), type, x: wx, y: wy, townId: null, notes: '', hidden: false };
      this.world.settlements.push(s); this.app.changed(); this.select({ type: 'settlement', id: s.id }); MA.dom.toast(`${MA.SETTLEMENTS[type].name} "${s.name}" founded. Double-click it to open the town editor.`);
    }
    placeMarker(type, wx, wy) { if (wx < 0 || wy < 0 || wx > this.world.W || wy > this.world.H) return; this.checkpoint(); const m = { id: U.uid('mk'), type, name: MA.MARKERS[type].name, x: wx, y: wy, notes: '', color: '#8b1a1a', hidden: false }; if (MA.WorldExtras && MA.WorldExtras.isSpecial(m)) MA.WorldExtras.init(m, this); this.world.markers.push(m); this.app.changed(); this.select({ type: 'marker', id: m.id }); }
    async addLabel(wx, wy) { const txt = await MA.dom.prompt('New Label', 'Label text', this.labelStyle === 'water' ? 'The Silent Sea' : this.labelStyle === 'region' ? 'KINGDOM OF ELDORAN' : 'Old Forest'); if (!txt) return; this.checkpoint(); const W = this.world.W; const size = this.labelStyle === 'region' ? Math.max(4, W / 70) : this.labelStyle === 'water' ? Math.max(3, W / 100) : Math.max(1.6, W / 200); const l = { id: U.uid('lbl'), x: wx, y: wy, text: txt, size: Math.round(size * 10) / 10, style: this.labelStyle, angle: 0, color: '' }; this.world.labels.push(l); this.layers[MA.NameLayers.of(l)] = true; this.app.changed(); this.markFresh([l.id]); this.select({ type: 'label', id: l.id }); }
    dropItem(id, wx, wy) { if (id.startsWith('army:') && MA.WorldExtras) MA.WorldExtras.placeArmy(this, id.slice(5), wx, wy); else if (id.startsWith('settle:')) this.placeSettlement(id.slice(7), wx, wy); else if (id.startsWith('marker:')) this.placeMarker(id.slice(7), wx, wy); }
    // ---------- rendering ----------
    labelFont(l, size) { return l.style === 'region' ? `700 ${size}px "Cinzel", serif` : l.style === 'water' ? `italic ${size}px "IM Fell English", serif` : `${size}px "MedievalSharp", serif`; }
    labelBox(l) { return MA.LabelTurn.box(l.text, { size: l.size, font: l.style === 'region' ? 'Cinzel' : l.style === 'water' ? 'IM Fell English' : 'MedievalSharp', weight: l.style === 'region' ? 700 : '', italic: l.style === 'water', spacing: l.style === 'region' ? 0.25 : 0.05, stack: l.stack, curve: l.curve }); }
    // the bare map without names, roads or icons: shown for a moment round the edges while zooming out (app.js paint)
    backdrop(ctx) {
      const w = this.world, v = this.view, R = this.renderer, L = this.layers; if (!L.terrain || !L.symbols || !R.sheet) return false;
      v.screen(ctx); ctx.fillStyle = '#2a1f17'; ctx.fillRect(0, 0, v.vw, v.vh); v.apply(ctx); D.sheetShadow(ctx, w.W, w.H, v.cam.z); const pick = R.sheetFor(v.cam.z * (v.dpr || 1) / R.S); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'low'; ctx.drawImage(pick.img, 0, 0, w.W, w.H); return true;
    }
    render(ctx, opts = {}) {
      const w = this.world, v = this.view, z = v.cam.z, th = this.renderer.theme, L = this.layers; const exporting = !!opts.export; const dm = this.app.dmMode && !exporting;
      if (!exporting) { this.renderer.flush(); v.screen(ctx); ctx.fillStyle = '#2a1f17'; ctx.fillRect(0, 0, v.vw, v.vh); }
      v.apply(ctx);
      // drop shadow under the sheet
      if (!exporting) D.sheetShadow(ctx, w.W, w.H, z);
      ctx.imageSmoothingEnabled = true; const R = this.renderer; const baked = L.terrain && L.symbols && R.sheet;
      if (baked) { const pick = R.sheetFor(z * (v.dpr || 1) / R.S); ctx.imageSmoothingQuality = pick.q; ctx.drawImage(pick.img, 0, 0, w.W, w.H); if (this.drawDetail) this.drawDetail(ctx, exporting); }
      else { ctx.imageSmoothingQuality = 'medium'; if (L.terrain) ctx.drawImage(R.base, 0, 0, w.W, w.H); else { ctx.fillStyle = th.paper; ctx.fillRect(0, 0, w.W, w.H); }
        if (L.symbols) ctx.drawImage(R.sym, 0, 0, w.W, w.H); }
      if (w.sketch && !exporting && MA.SketchLayer) MA.SketchLayer.draw(ctx, w); // the hand drawing this world was built from (sketch-import.js)
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w.W, w.H); ctx.clip();
      if (th.rhumb && MA.Carto) MA.Carto.rhumb(ctx, w, th);
      if (MA.WarUI) MA.WarUI.territory(ctx, w, z, exporting); // land of realms and leaders that always shows (war-ui.js)
      // lines
      if (MA.Water) MA.Water.drawRivers(ctx, this, th, z, exporting); // all river water in one pass; the loop below adds river names and handles
      for (const ln of w.lines) if (this.lineVisible(ln) && this.layerShown('line', ln)) this.withAlpha(ctx, 'line', ln, () => this.drawLine(ctx, ln, th, z));
      if (MA.CloseUp && L.settlements && !exporting) MA.CloseUp.draw(ctx, this, z); // real buildings, close up (closeup.js)
      // labels
      if (L.labels) for (const l of w.labels) { if (!this.layerShown('label', l)) continue; const isSel = this.sel && this.sel.id === l.id; const col = l.color || (l.style === 'water' ? th.water : th.label); const la = this.layerAlpha('label', l); ctx.save(); ctx.globalAlpha *= la;
        D.text(ctx, l.text, l.x, l.y, { ink: l, size: l.size, font: l.style === 'region' ? 'Cinzel' : l.style === 'water' ? 'IM Fell English' : 'MedievalSharp', weight: l.style === 'region' ? 700 : '', italic: l.style === 'water', spacing: l.style === 'region' ? 0.25 : 0.05, color: col, halo: l.style === 'region' ? null : th.labelHalo, angle: l.angle || 0, curve: l.curve || 0, stack: l.stack, alpha: l.style === 'region' ? 0.72 * U.clamp((220 - l.size * z) / 110, 0.12, 1) : 1 });
        if (isSel && !exporting) { ctx.save(); const lb = this.labelBox(l); ctx.translate(l.x, l.y); ctx.rotate(l.angle || 0); ctx.strokeStyle = '#d4a017'; ctx.lineWidth = 2 / z; ctx.setLineDash([5 / z, 4 / z]); ctx.strokeRect(-lb.w / 2 - 4 / z, -lb.h / 2 - 2 / z, lb.w + 8 / z, lb.h + 4 / z); ctx.restore(); } ctx.restore(); }
      // compass + frame
      if (w.settings.compass) D.compass(ctx, w.W * 0.075 + w.H * 0.03, w.H * 0.83, Math.min(w.W, w.H) * 0.075, th.ink, th.border);
      // vignette
      if (!baked && (th.vignette !== undefined ? th.vignette : w.settings.theme === 'parchment')) { const g = ctx.createRadialGradient(w.W / 2, w.H / 2, Math.min(w.W, w.H) * 0.35, w.W / 2, w.H / 2, Math.max(w.W, w.H) * 0.75); g.addColorStop(0, 'rgba(90,60,20,0)'); g.addColorStop(1, th.vignette || 'rgba(90,60,20,0.28)'); ctx.fillStyle = g; ctx.fillRect(0, 0, w.W, w.H); }
      ctx.restore();
      if (w.settings.frame) { if (MA.Carto) MA.Carto.frame(ctx, w, th); else { const f = Math.min(w.W, w.H) * 0.012; ctx.strokeStyle = th.ink; ctx.lineWidth = f * 0.5; ctx.strokeRect(f * 0.25, f * 0.25, w.W - f * 0.5, w.H - f * 0.5); ctx.lineWidth = f * 0.12; ctx.strokeRect(f * 1.0, f * 1.0, w.W - f * 2, w.H - f * 2); } }
      // grid
      if (L.grid && w.settings.grid.type !== 'none') D.grid(ctx, v, w.settings.grid, 0, 0, w.W, w.H);
      // night overlay (before icons so settlements glow)
      const night = this.app.night;
      if (night) { ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = '#3d4a7a'; ctx.fillRect(0, 0, w.W, w.H); ctx.restore(); ctx.save(); ctx.globalCompositeOperation = 'lighter';
        for (const s of w.settlements) { if (s.hidden && !dm) continue; const R = (MA.SETTLEMENTS[s.type] || {}).r * 3.2 || 3; const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, R); g.addColorStop(0, 'rgba(255,190,90,0.55)'); g.addColorStop(1, 'rgba(255,150,50,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(s.x, s.y, R, 0, 7); ctx.fill(); } ctx.restore(); }
      // markers
      if (L.markers) for (const m of w.markers) { if (m.hidden && !dm) continue; if (!this.layerShown('marker', m)) continue; ctx.save(); ctx.globalAlpha *= this.layerAlpha('marker', m); this._drawMarker(ctx, m, th, z, exporting); ctx.restore(); }
      // settlements
      this._lblPos = L.settlements && L.settlementNames !== false && MA.Carto ? MA.Carto.placeLabels(this, z, dm) : null;
      if (L.settlements) { const sorted = w.settlements.slice().sort((a, b) => a.y - b.y); for (const s of sorted) { if (s.hidden && !dm) continue; if (!this.layerShown('settlement', s)) continue; this.withAlpha(ctx, 'settlement', s, () => this.drawSettlement(ctx, s, th, z, night, exporting)); } }
      if (this.drawFurniture) this.drawFurniture(ctx, th, exporting, dm);
    }
    _drawMarker(ctx, m, th, z, exporting) { { if (MA.WorldExtras && MA.WorldExtras.drawMarker(ctx, m, th, z, this, exporting)) return; const s = 24 * MA.iconK(this.world, m) / z; const ga0 = ctx.globalAlpha; ctx.globalAlpha = ga0 * (m.hidden ? 0.55 : 1); if (!(m.battleId && MA.BattleMaps && MA.BattleMaps.mark(ctx, m, this.world, s))) D.badge(ctx, m.icon || (MA.MARKERS[m.type] || MA.MARKERS.pin).icon, m.x, m.y, s, '#f6ecd2', m.color || '#8b1a1a', m.color || '#8b1a1a', 'pin'); ctx.globalAlpha = ga0;
        if (this.sel && this.sel.id === m.id && !exporting) { ctx.strokeStyle = '#d4a017'; ctx.lineWidth = 2.5 / z; ctx.beginPath(); ctx.arc(m.x, m.y - s * 0.95, s * 0.75, 0, 7); ctx.stroke(); }
        if (z > (m.battleId ? 3 : 5) || (this.sel && this.sel.id === m.id)) D.text(ctx, m.name, m.x, m.y + 9 / z, { turn: m, up: s * 1.5, aside: s * 0.6, mid: m.y - s * 0.95, size: 12 / z, font: 'IM Fell English', italic: true, color: th.ink, halo: th.labelHalo }); }
    }
    renderOverlay(ctx) { this.view.apply(ctx); const z = this.view.cam.z;
      const hs = this.hover && this.hover.type === 'settlement' && !(this.sel && this.sel.id === this.hover.id) && this.getSel(this.hover);
      if (hs) { const size = this.stlSize(hs) / z; ctx.save(); ctx.beginPath(); ctx.arc(hs.x, hs.y, size * 0.66, 0, 7); ctx.fillStyle = 'rgba(255,248,225,0.28)'; ctx.fill(); ctx.lineWidth = 2.5 / z; ctx.strokeStyle = 'rgba(212,160,23,0.95)'; ctx.stroke(); ctx.restore(); }
      this.drawTransient(ctx, this.renderer.theme, z); if (MA.WorldExtras) MA.WorldExtras.overlay(ctx, this, z); this.drawLockHover(ctx); }
    drawLine(ctx, ln, th, z) {
      const def = MA.WORLD_LINES[ln.kind] || MA.WORLD_LINES.road; const wd = def.width * (ln.width || 1); const pts = D.smoothPts(ln.points); const sel = this.sel && this.sel.id === ln.id;
      ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      if (sel && !(MA.Water && ln.kind === 'river')) { ctx.strokeStyle = 'rgba(212,160,23,0.55)'; ctx.lineWidth = wd + 8 / z; ctx.beginPath(); G.smoothPath(ctx, ln.points); ctx.stroke(); }
      let namePts = pts;
      if (ln.kind === 'river' && MA.Water) namePts = MA.Water.riverPath(ln);
      else if (ln.kind === 'river' && MA.Carto) { namePts = MA.Carto.river(ctx, pts, wd, ln.color || th.river, th.ink, z, U.hash2(ln.points.length, Math.round(ln.points[0][0] * 7), 5) * 6.28) || pts; }
      else if (ln.kind === 'river') { const n = pts.length; const col = ln.color || th.river; const minW = 1.1 / z;
        for (let pass = 0; pass < 2; pass++) { ctx.strokeStyle = pass ? col : th.ink; for (let i = 0; i < n - 1; i++) { const t = (i / (n - 1)); const lw = Math.max(minW, wd * (0.25 + 0.75 * t)); ctx.lineWidth = pass ? lw : lw + Math.max(0.6 / z, wd * 0.25); ctx.beginPath(); ctx.moveTo(pts[i][0], pts[i][1]); ctx.lineTo(pts[i + 1][0], pts[i + 1][1]); ctx.stroke(); } } }
      else if (ln.kind === 'border') { ctx.strokeStyle = U.rgba(ln.color || th.border, 0.25); ctx.lineWidth = Math.max(wd * 2.4, 4 / z); ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (const p of pts) ctx.lineTo(p[0], p[1]); ctx.stroke(); ctx.strokeStyle = ln.color || th.border; ctx.lineWidth = Math.max(wd * 0.5, 1.2 / z); ctx.setLineDash([wd * 3, wd * 1.2, wd * 0.5, wd * 1.2]); ctx.stroke(); }
      else { const trail = ln.kind === 'trail'; ctx.strokeStyle = U.rgba(th.paper, 0.6); ctx.lineWidth = Math.max(wd * 1.8, 2.5 / z); ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (const p of pts) ctx.lineTo(p[0], p[1]); ctx.stroke(); ctx.strokeStyle = ln.color || th.road; ctx.lineWidth = Math.max(wd * 0.7, 1.1 / z); ctx.setLineDash(trail ? [wd * 0.3, wd * 1.4] : [wd * 2.2, wd * 1.1]); ctx.stroke(); }
      ctx.setLineDash([]);
      if (sel) { ctx.fillStyle = '#fff'; ctx.strokeStyle = '#a07000'; ctx.lineWidth = 1.5 / z; for (const p of ln.points) { ctx.beginPath(); ctx.arc(p[0], p[1], 4.5 / z, 0, 7); ctx.fill(); ctx.stroke(); } }
      if (ln.name && this.view.cam.z > 3 && D.textPath && D.textPath(ctx, ln.name, namePts, { size: 12 / z, font: 'IM Fell English', italic: true, color: ln.kind === 'river' ? th.water : th.ink, halo: th.labelHalo, offset: wd * 0.5 + 7 / z, gap: 7 / z, half: ln.kind === 'river' && MA.Water && MA.Water.riverWide ? (t) => MA.Water.riverWidth(ln) * MA.Water.riverWide(ln, t) / 2 : null, always: ln.kind === 'river', of: ln, turn: ln, spacing: 0.04 })) {}
      else if (ln.name && this.view.cam.z > 3) { const m = pts[Math.floor(pts.length / 2)], m2 = pts[Math.min(pts.length - 1, Math.floor(pts.length / 2) + 2)]; let a = Math.atan2(m2[1] - m[1], m2[0] - m[0]); if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI; D.text(ctx, ln.name, m[0], m[1] - wd - 6 / z, { size: 12 / z, font: 'IM Fell English', italic: true, color: ln.kind === 'river' ? th.water : th.ink, halo: th.labelHalo, angle: a }); }
      ctx.restore();
    }
    drawSettlement(ctx, s, th, z, night, exporting) {
      const def = MA.SETTLEMENTS[s.type] || MA.SETTLEMENTS.village; const px = this.stlSize(s); const size = px / z; const sel = this.sel && this.sel.id === s.id; const hov = false;
      ctx.save(); if (s.hidden) ctx.globalAlpha = 0.55;
      if (sel || hov) { ctx.beginPath(); ctx.arc(s.x, s.y, size * 0.66, 0, 7); ctx.fillStyle = sel ? 'rgba(212,160,23,0.45)' : 'rgba(255,255,255,0.35)'; ctx.fill(); }
      const fill = night ? '#f3d9a0' : (s.type === 'ruins' ? '#ddd5c4' : '#f6ecd2'); const ink = s.type === 'ruins' ? '#6b6155' : th.ink;
      D.badge(ctx, s.icon || def.icon, s.x, s.y, size, fill, s.color || ink, s.color || (s.type === 'castle' || s.type === 'fortified' || s.type === 'city' ? '#7a1f1f' : ink));
      const fs = U.clamp(10 + z * 1.2, 11, 20) * (def.r > 1.2 ? 1.15 : 1) * MA.nameK(s) / z;
      const lp = this._lblPos && this._lblPos.has(s.id) ? this._lblPos.get(s.id) : undefined;
      if (lp !== null && this.layers.settlementNames !== false) { ctx.globalAlpha *= U.clamp(+(this.world.settings.layerAlpha || {}).settlementNames || 1, 0, 1); D.text(ctx, s.name, s.x + (lp ? lp.dx : 0), s.y + (lp ? lp.dy : size * 0.55 + fs * 0.7), { turn: s, free: !!lp, align: lp ? lp.al : 'center', size: fs, font: 'MedievalSharp', color: night ? '#fff1cf' : (s.labelColor || th.ink), halo: night ? 'rgba(20,20,40,0.8)' : th.labelHalo, haloW: 0.3 }); }
      ctx.restore();
    }
    drawTransient(ctx, th, z) {
      const c = this.cursor;
      if (this.lineDraft) { const ld = this.lineDraft; const pts = ld.points.concat(c && !ld.free ? [c] : []); ctx.save(); ctx.strokeStyle = '#8b1a1a'; ctx.lineWidth = 2 / z; ctx.setLineDash([6 / z, 4 / z]); ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke(); ctx.restore(); }
      if (this.measurePts) D.measure(ctx, this.view, this.measurePts, (L) => { const mi = L * this.world.settings.milesPerCell, f = MA.Seasons ? MA.Seasons.walkSpeed(this.world, this.measurePts) : 1; return `${mi.toFixed(mi < 10 ? 1 : 0)} miles · ${(mi / 24 / f).toFixed(1)} days on foot · ${(mi / 40 / f).toFixed(1)} days riding`; });
      if (this.drag && this.drag.kind === 'carve') { const d = this.drag; ctx.save(); ctx.strokeStyle = this.tool === 'coast:bay' ? '#1f5f8b' : '#5b7a1f'; ctx.lineWidth = this.brush * 2 * 0.6; ctx.globalAlpha = 0.3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(d.a[0], d.a[1]); ctx.lineTo(d.b[0], d.b[1]); ctx.stroke(); ctx.restore(); }
      if (c && this.isBrush() && this.tool !== 'coast:bay' && this.tool !== 'coast:peninsula') { const R = this.tool === 'coast:archipelago' ? this.brush * 2.4 : this.brush; ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2.5 / z; ctx.beginPath(); if (R < 1 && !(this.fineBrush && this.fineBrush())) ctx.rect(Math.floor(c[0]), Math.floor(c[1]), 1, 1); else ctx.arc(c[0], c[1], R, 0, 7); ctx.stroke(); ctx.strokeStyle = 'rgba(40,20,0,0.9)'; ctx.lineWidth = 1 / z; ctx.stroke(); ctx.restore(); }
    }
    popup() {
      if (this.sel && this.sel.type === 'marker' && !this.drag && MA.CAVE_MARKERS) { const m = this.getSel(); if (m && MA.CAVE_MARKERS.includes(m.type)) { const [sx, sy] = this.view.w2s(m.x, m.y); return { x: sx, y: sy - 22, title: m.name || MA.MARKERS[m.type].name, sub: MA.MARKERS[m.type].name, button: 'Enter Cave ▸', action: () => this.app.enterCave(m) }; } }
      if (this.sel && this.sel.type === 'marker' && !this.drag && MA.BattleMaps) { const m = this.getSel(); if (MA.BattleMaps.is(m)) { const [sx, sy] = this.view.w2s(m.x, m.y), b = MA.BattleMaps.of(this.world, m); return { x: sx, y: sy - 24 * MA.iconK(this.world, m) * 1.8, title: m.name || 'Battle map', sub: 'Battle map', button: b ? 'Open ▸' : 'Choose a map ▸', action: () => this.app.enterBattle(m) }; } }
      if (!this.sel || this.sel.type !== 'settlement' || this.drag) return null; const s = this.getSel(); if (!s) return null; const [sx, sy] = this.view.w2s(s.x, s.y);
      return { x: sx, y: sy - this.stlSize(s) * 0.5 - 8, title: s.name, sub: MA.SETTLEMENTS[s.type].name, button: MA.isCaveSettlement && MA.isCaveSettlement(s) ? 'Enter Cave ▸' : 'Enter Town ▸', action: () => this.app.enterTown(s) };
    }
    drawMinimap(ctx, mw, mh) { const w = this.world; const sc = Math.min(mw / w.W, mh / w.H); const ox = (mw - w.W * sc) / 2, oy = (mh - w.H * sc) / 2; const R = this.renderer; if (R.sheet) { ctx.imageSmoothingQuality = 'high'; ctx.drawImage(R.mips[1].c, ox, oy, w.W * sc, w.H * sc); } else { ctx.drawImage(R.base, ox, oy, w.W * sc, w.H * sc); ctx.drawImage(R.sym, ox, oy, w.W * sc, w.H * sc); } ctx.fillStyle = '#7a1f1f'; for (const s of w.settlements) { if (s.hidden && !this.app.dmMode) continue; ctx.beginPath(); ctx.arc(ox + s.x * sc, oy + s.y * sc, 2, 0, 7); ctx.fill(); } return { sc, ox, oy }; }
    statusText(wx, wy) { const w = this.world; if (wx < 0 || wy < 0 || wx >= w.W || wy >= w.H) return ''; const i = Math.floor(wy) * w.W + Math.floor(wx); const land = w.elev[i] > 0; const t = land ? MA.TERRAIN[w.terrain[i]].name : 'Ocean'; return `${t} · elevation ${w.elev[i]} · (${wx.toFixed(1)}, ${wy.toFixed(1)}) · ${(wx * w.settings.milesPerCell).toFixed(0)} mi E, ${(wy * w.settings.milesPerCell).toFixed(0)} mi S`; }
    search(q) {
      q = q.toLowerCase(); const w = this.world; const out = [];
      for (const s of w.settlements) if ((s.hidden && !this.app.dmMode) ? false : (s.name.toLowerCase().includes(q) || MA.SETTLEMENTS[s.type].name.toLowerCase().includes(q))) out.push({ label: s.name, sub: MA.SETTLEMENTS[s.type].name, icon: MA.SETTLEMENTS[s.type].icon, go: () => this.flyTo(s, 'settlement') });
      for (const m of w.markers) if (!(m.hidden && !this.app.dmMode) && (m.name || '').toLowerCase().includes(q)) out.push({ label: m.name, sub: 'Marker', icon: MA.MARKERS[m.type].icon, go: () => this.flyTo(m, 'marker') });
      for (const l of w.labels) if (l.text.toLowerCase().includes(q)) out.push({ label: l.text, sub: 'Label', icon: 'quill', go: () => this.flyTo(l, 'label') });
      for (const ln of w.lines) if (ln.name && ln.name.toLowerCase().includes(q)) out.push({ label: ln.name, sub: MA.WORLD_LINES[ln.kind].name, icon: MA.WORLD_LINES[ln.kind].icon, go: () => { const p = ln.points[Math.floor(ln.points.length / 2)]; this.app.animateCam(this.view, { x: p[0], y: p[1], z: Math.max(this.view.cam.z, 8) }, 600); this.select({ type: 'line', id: ln.id }); } });
      return out.slice(0, 30);
    }
    flyTo(o, type) { this.app.animateCam(this.view, { x: o.x, y: o.y, z: Math.max(this.view.cam.z, 10) }, 650); this.select({ type, id: o.id }); }
    layerList() { return [['terrain', 'Terrain'], ['symbols', 'Mountains & forests'], ['rivers', 'Rivers, lakes & seas'], ['roads', 'Roads & trails'], ['borders', 'Borders'], ['settlements', 'Settlements'], ['markers', 'Markers'], ['grid', 'Grid'], ...MA.NameLayers.list]; }
    exportCanvas(maxSide = 4096) {
      const live = this.renderer; if (live.opts.live && MA.Speed.light()) { this.renderer = new MA.WorldRenderer(this.world, {}); try { return this.exportCanvas(maxSide); } finally { this.renderer = live; } } // the map on screen is drawn lighter, its pictures are not
      this.renderer.flush(); this.renderer.finish();
      const w = this.world; const sc = Math.min(maxSide / Math.max(w.W, w.H), this.renderer.S * 1.25); const cw = Math.round(w.W * sc), ch = Math.round(w.H * sc);
      const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch; const ctx = cv.getContext('2d');
      const v = new MA.View(); v.vw = cw; v.vh = ch; v.dpr = 1; v.cam = { x: w.W / 2, y: w.H / 2, z: sc }; const saved = this.view, savedSel = this.sel; this.view = v; this.sel = null;
      try { this.render(ctx, { export: true }); } finally { this.view = saved; this.sel = savedSel; }
      return cv;
    }
    resize(nW, nH) {
      const w = this.world; const oW = w.W, oH = w.H; const dx = Math.floor((nW - oW) / 2), dy = Math.floor((nH - oH) / 2); this.checkpoint();
      const t = new Uint8Array(nW * nH), e = new Int8Array(nW * nH).fill(-40);
      for (let y = 0; y < nH; y++) for (let x = 0; x < nW; x++) { const ox = x - dx, oy = y - dy; if (ox >= 0 && oy >= 0 && ox < oW && oy < oH) { t[y * nW + x] = w.terrain[oy * oW + ox]; e[y * nW + x] = w.elev[oy * oW + ox]; } }
      w.W = nW; w.H = nH; w.terrain = t; w.elev = e;
      const mv = (o) => { o.x += dx; o.y += dy; }; w.settlements.forEach(mv); w.markers.forEach(mv); w.labels.forEach(mv); w.lines.forEach((l) => { l.points = l.points.map((p) => [p[0] + dx, p[1] + dy]); });
      this.renderer = new MA.WorldRenderer(w, { live: this.livePaint() }); this.history.clear(); this.rasterCache = null; this.fit(); this.app.changed(); this.app.ui.buildToolbar();
    }
  }
  MA.WorldEditor = WorldEditor;
})(window.MA);
