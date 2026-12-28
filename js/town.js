/* D&D Map Builder - Town Editor */
'use strict';
(function (MA) {
  const U = MA.util, TD = MA.townDraw;

  class TownEditor extends MA.SceneEditor {
    constructor(app) { super(app); this.kind = 'town'; this.objectPasses = [['building'], ['decor'], ['poi'], ['label']]; this.lineOrder = (l) => ({ water: 0, roads: 1, walls: 2 }[(MA.TOWN_LINES[l.kind] || {}).group] || 1); }
    open(world, stl, town) { this.world = world; this.stl = stl; this.town = town; this.sel = null; this.draft = null; this.history.clear(); if (!town.settings) town.settings = MA.Town.defaultSettings(); }
    get scene() { return this.town; }
    get settings() { return this.town.settings; }
    get pal() { return TD.palette(this.world.settings.theme); }
    snap() { return JSON.stringify({ o: this.town.objects, l: this.town.lines, p: this.town.polys }); }
    restore(s) { const v = JSON.parse(s); this.town.objects = v.o; this.town.lines = v.l; this.town.polys = v.p; if (this.sel && !this.getSel()) this.sel = null; this.app.changed(); this.app.ui.refreshPanel(); }
    lineDef(kind) { return MA.TOWN_LINES[kind] || MA.INTERIOR_LINES[kind] || { width: 10 }; }
    layerKeyForObj(k) { return { building: 'buildings', decor: 'decor', poi: 'pois', label: 'labels' }[k] || k; }
    layerKeyForLine(l) { return (MA.TOWN_LINES[l.kind] || {}).group || 'roads'; }
    layerKeyForPoly(p) { return p.kind === 'water' ? 'water' : p.kind === 'plaza' ? 'roads' : p.kind === 'woods' ? 'decor' : 'districts'; }
    layerList() { return [['ground', 'Ground'], ['districts', 'Districts'], ['water', 'Water'], ['roads', 'Roads & plazas'], ['walls', 'Walls & fences'], ['buildings', 'Buildings'], ['decor', 'Trees & decorations'], ['labels', 'Labels'], ['pois', 'Points of interest'], ['grid', 'Grid']]; }
    objDefFor(kind, type) { if (kind === 'building') return MA.BUILDINGS[type]; if (kind === 'decor') return MA.DECOR[type]; return { w: 8, h: 8 }; }
    newObject(kind, type, x, y) {
      if (kind === 'building') { const b = MA.Town.newBuilding(type, x, y); MA.Lore.fill(b); return b; }
      if (kind === 'decor') { const d = MA.DECOR[type]; return { id: U.uid('ob'), kind: 'decor', type, x, y, w: d.w, h: d.h, rot: /tree|bush|rock|boulder/.test(type) ? Math.random() * Math.PI * 2 : 0, color: '' }; }
      if (kind === 'poi') { const d = MA.POIS[type]; return { id: U.uid('ob'), kind: 'poi', type, x, y, w: 8, h: 8, rot: 0, name: d.name, notes: '', hidden: !!d.hidden, color: '' }; }
      return null;
    }
    defaultLabelSize() { return Math.max(10, Math.round(this.town.W / 60)); }
    toolSections() {
      const sec = [{ title: 'Tools', items: [
        { id: 'select', label: 'Select', icon: 'arrow-cursor', hint: 'Click a building to edit it. Drag to move, corner handles resize, top handle rotates (R key = rotate 15°). Double-click a building to open its interior.' },
        { id: 'pan', label: 'Pan', icon: 'hand', hint: 'Drag to move around the town.' },
        { id: 'measure', label: 'Measure', icon: 'pencil-ruler', hint: 'Drag to measure in feet. Shift-click adds waypoints.' },
        { id: 'label', label: 'Label', icon: 'quill', hint: 'Click to add a text label.' },
        { id: 'eraser', label: 'Erase', icon: 'trash-can', hint: 'Click anything to delete it.' },
      ] }];
      for (const c of MA.BUILDING_CATS) sec.push({ title: c.name, items: Object.entries(MA.BUILDINGS).filter(([, b]) => b.cat === c.key).map(([k, b]) => ({ id: 'place:building:' + k, label: b.name, icon: b.icon, draggable: true, hint: `Click the map (or drag this onto it) to place a ${b.name.toLowerCase()}.` })) });
      sec.push({ title: 'Roads, Rivers & Walls', items: Object.entries(MA.TOWN_LINES).map(([k, l]) => ({ id: 'line:' + k, label: l.name, icon: l.icon, hint: 'Click to add points; double-click or press Enter to finish. Or press and drag to draw freehand. Select a wall and tick "Closed loop" to ring a settlement.' })) });
      sec.push({ title: 'Areas & Districts', items: [
        { id: 'poly:district', label: 'District', icon: 'vertical-banner', hint: 'Click points around an area, double-click to finish. Name it in the properties panel.' },
        { id: 'poly:water', label: 'Lake / Sea', icon: 'waves', hint: 'Draw a body of water (click points, double-click to finish).' },
        { id: 'poly:plaza', label: 'Paved Plaza', icon: 'stone-path', hint: 'Draw a cobbled plaza or courtyard.' },
        { id: 'poly:woods', label: 'Woodland', icon: 'forest', hint: 'Draw an area filled with trees.' },
      ] });
      const MARKET = ['market_stall', 'produce', 'cart', 'crates', 'barrels', 'animal_pen'];
      sec.push({ title: 'Market', items: [{ id: 'place:building:market', label: 'Market Square', icon: 'shop', draggable: true, hint: 'A cobbled market place full of stalls.' }].concat(MARKET.filter((k) => MA.DECOR[k]).map((k) => ({ id: 'place:decor:' + k, label: MA.DECOR[k].name, icon: MA.DECOR[k].icon, draggable: true, hint: 'Click to place. Hold Shift while dragging to place a row. Change the awning colour in the panel on the right.' }))) });
      sec.push({ title: 'Trees & Decorations', items: Object.entries(MA.DECOR).filter(([k]) => !MARKET.includes(k)).map(([k, d]) => ({ id: 'place:decor:' + k, label: d.name, icon: d.icon, draggable: true, hint: 'Click to place. Hold Shift while dragging to paint many.' })) });
      sec.push({ title: 'Points of Interest', items: Object.entries(MA.POIS).map(([k, d]) => ({ id: 'place:poi:' + k, label: d.name, icon: d.icon, draggable: true, hint: d.hidden ? 'Hidden locations are only visible in DM view.' : 'Click to place a point of interest.' })) });
      return sec;
    }
    // click where a road crosses a river or stream: offer a bridge or a ford sized to fit
    townCrossings() {
      const s = this.town, G = MA.geom; const out = []; const wat = s.lines.filter((l) => (MA.TOWN_LINES[l.kind] || {}).group === 'water'); const rds = s.lines.filter((l) => (MA.TOWN_LINES[l.kind] || {}).group === 'roads');
      for (const rv of wat) for (const rd of rds) for (let i = 1; i < rd.points.length; i++) for (let j = 1; j < rv.points.length; j++) { const X = G.segIntersect(rd.points[i - 1], rd.points[i], rv.points[j - 1], rv.points[j]); if (!X) continue; out.push({ x: X[0], y: X[1], angle: Math.atan2(rd.points[i][1] - rd.points[i - 1][1], rd.points[i][0] - rd.points[i - 1][0]), riverW: rv.width || 12, roadW: rd.width || 10, road: rd, river: rv }); }
      return out.filter((c) => !s.objects.some((o) => (o.type === 'bridge' || o.type === 'ford') && Math.hypot(o.x - c.x, o.y - c.y) < c.riverW * 0.8));
    }
    pointerDown(e, wx, wy, sx, sy) {
      if (this.tool === 'select' && MA.WorldExtras && this.layerOn('roads') && this.layerOn('water')) { const hit = this.hitTest(wx, wy); if (!hit || hit.type === 'line') { const z = this.view.cam.z; const c = this.townCrossings().find((q) => Math.hypot(q.x - wx, q.y - wy) < Math.max(10 / z, Math.min(100, q.riverW * 0.6))); if (c) {
        const wide = c.riverW > MA.Suspension.LONG.from, add = (type) => { this.checkpoint(); const b = MA.Town.newBuilding(type === 'suspension' ? 'bridge' : type, c.x, c.y, null, c.angle + Math.PI / 2); b.h = Math.round(c.riverW + (type === 'ford' ? 8 : 14)); b.w = Math.round(c.roadW + (type === 'ford' ? 6 : 4)); if (type === 'suspension') { b.style = MA.Suspension.pick(c.road.kind === 'road_main' ? 5 : 0, 1); } MA.Lore.fill(b); this.town.objects.push(b); this.app.changed(); this.select({ type: 'obj', id: b.id }); MA.dom.toast((type === 'ford' ? 'Ford' : 'Bridge') + ' added. Resize it with the corner handles or in the panel.'); };
        MA.WorldExtras.menu(sx, sy, ((c.road.name || 'Road') + ' crosses ' + (c.river.name || (c.river.kind === 'stream' ? 'a stream' : 'the river'))).toUpperCase(), [wide ? null : { label: 'Add a bridge', icon: 'stone-bridge', action: () => add('bridge') }, { label: 'Add a suspension bridge', icon: 'stone-bridge', action: () => add('suspension') }, wide ? null : { label: 'Add a ford', icon: 'boot-prints', action: () => add('ford') }].filter(Boolean)); return; } } }
      super.pointerDown(e, wx, wy, sx, sy);
    }
    renderOverlay(ctx) { super.renderOverlay(ctx); if (this.tool !== 'select' || !this.layerOn('roads') || !this.layerOn('water')) return; const z = this.view.cam.z; const cs = this.townCrossings(); if (!cs.length) return; ctx.save(); ctx.setLineDash([4 / z, 3 / z]); ctx.lineWidth = 1.5 / z; ctx.strokeStyle = 'rgba(139,26,26,0.85)'; for (const c of cs) { ctx.beginPath(); ctx.arc(c.x, c.y, Math.max(8 / z, Math.min(94, c.riverW * 0.55)), 0, 7); ctx.stroke(); } ctx.restore(); }
    dropItem(id, wx, wy) { if (id.startsWith('place:')) { const [, k, t] = id.split(':'); this.placeAt(k, t, wx, wy); } }
    onDoubleClickObject(o) { if (o.kind === 'building') this.app.enterBuilding(o); else if (o.kind === 'label') this.app.ui.focusField('text'); }
    unitText(L) { const ft = Math.round(L); return `${ft} ft · ${(ft / 5280).toFixed(2)} mi · ${Math.ceil(ft / 5)} squares`; }
    drawBackground(ctx, z, opts) {
      const s = this.town, pal = this.pal; if (!this.layerOn('ground')) { ctx.fillStyle = '#f3ecdc'; ctx.fillRect(0, 0, s.W, s.H); return; }
      // ground texture + vignette baked once into a bitmap (one image draw per frame instead of three full fills)
      const gk = s.terrain && MA.TownGround ? s.terrain : null; const gcol = s.ground || (gk && MA.TownGround.color(gk, pal.paper)) || pal.ground; const key = [s.W, s.H, gcol, gk, !!pal.paper].join('|');
      if (!this._ground || this._ground.key !== key) { const k = U.clamp(2400 / Math.max(s.W, s.H), 0.5, 2.5); const c = document.createElement('canvas'); c.width = Math.ceil(s.W * k); c.height = Math.ceil(s.H * k); const g = c.getContext('2d'); g.scale(k, k);
        g.fillStyle = gcol; g.fillRect(0, 0, s.W, s.H); const pat = TD.groundPattern(g); if (pat.setTransform) pat.setTransform(new DOMMatrix().scale(0.8)); g.fillStyle = pat; g.fillRect(0, 0, s.W, s.H); if (gk) MA.TownGround.detail(g, s.W, s.H, gk, pal.paper);
        if (pal.paper) { const gr = g.createRadialGradient(s.W / 2, s.H / 2, Math.min(s.W, s.H) * 0.3, s.W / 2, s.H / 2, Math.max(s.W, s.H) * 0.75); gr.addColorStop(0, 'rgba(90,60,20,0)'); gr.addColorStop(1, 'rgba(90,60,20,0.25)'); g.fillStyle = gr; g.fillRect(0, 0, s.W, s.H); }
        this._ground = { key, c }; }
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'low'; ctx.drawImage(this._ground.c, 0, 0, s.W, s.H); if (pal.season) MA.Seasons.townGround(ctx, this);
    }
    drawPoly(ctx, p, z) { TD.poly(ctx, p, z, { pal: this.pal, waterDone: !!MA.Water }); }
    drawLineFeature(ctx, l, z) { TD.line(ctx, l, z, { pal: this.pal, waterDone: !!MA.Water }); }
    drawObject(ctx, o, z, opts) {
      const st = this.town.settings; const o2 = { pal: this.pal, showIcons: st.showIcons && !opts.export, showNames: st.showNames };
      if (o.kind === 'building') TD.building(ctx, o, z, o2); else if (o.kind === 'decor') TD.decor(ctx, o, z, o2); else if (o.kind === 'poi') TD.poi(ctx, o, z); else if (o.kind === 'label') MA.draw.text(ctx, o.text, o.x, o.y, { ink: o, size: o.size, font: 'MedievalSharp', color: o.color || '#2a1d10', halo: 'rgba(250,243,225,0.85)', angle: o.rot || 0, curve: o.curve, stack: o.stack });
    }
    drawOverlay(ctx, z, opts) {
      const s = this.town; const night = this.app.night;
      // compass + title cartouche
      MA.draw.compass(ctx, s.W - Math.min(s.W, s.H) * 0.09, Math.min(s.W, s.H) * 0.1, Math.min(s.W, s.H) * 0.06, '#3a2817', '#8b2a2a');
      const title = this.stl ? this.stl.name : 'Town'; const fs = Math.max(14, s.W / 32); MA.draw.text(ctx, title, s.W * 0.04, fs * 1.1, { size: fs, font: 'Cinzel', weight: 700, align: 'left', color: '#3a2817', halo: 'rgba(240,228,196,0.8)', spacing: 0.08 });
      MA.draw.text(ctx, (MA.SETTLEMENTS[this.stl.type] || {}).name || '', s.W * 0.04, fs * 2.1, { size: fs * 0.5, font: 'IM Fell English', italic: true, align: 'left', color: '#3a2817', halo: 'rgba(240,228,196,0.8)' });
      // scale bar (100 ft)
      { const x = s.W * 0.04, y = s.H - fs * 0.9; ctx.save(); ctx.fillStyle = '#3a2817'; ctx.strokeStyle = '#3a2817'; ctx.lineWidth = Math.max(0.5, 1 / z); for (let i = 0; i < 4; i++) { ctx[i % 2 ? 'strokeRect' : 'fillRect'](x + i * 25, y, 25, 4); } ctx.strokeRect(x, y, 100, 4); MA.draw.text(ctx, '100 feet', x + 50, y - 6, { size: Math.max(7, fs * 0.35), font: 'IM Fell English', color: '#3a2817', halo: 'rgba(240,228,196,0.8)' }); ctx.restore(); }
      if (night) {
        ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = '#334070'; ctx.fillRect(0, 0, s.W, s.H); ctx.restore(); ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const glow = (x, y, r, a) => { const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(255,190,90,${a})`); g.addColorStop(1, 'rgba(255,140,40,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); };
        for (const o of s.objects) { if (o.hidden && !this.app.dmMode) continue; if (o.kind === 'building' && o.type === 'lighthouse' && o.style !== 'ruined' && MA.townDraw.beacon) { MA.townDraw.beacon(ctx, o, glow); continue; } if (o.kind === 'building' && !['farm', 'bridge', 'dock', 'well', 'wall_section', 'ancient_ruins', 'training_ground'].includes(o.type) && o.style !== 'ruined') glow(o.x, o.y, Math.max(o.w, o.h) * 0.7, 0.32); else if (o.kind === 'decor' && (o.type === 'lamppost' || o.type === 'campfire')) glow(o.x, o.y, o.type === 'campfire' ? 26 : 18, 0.6); }
        ctx.restore();
      }
    }
    popup() {
      if (!this.sel || this.sel.type !== 'obj' || this.drag) return null; const o = this.getSel(); if (!o || o.kind !== 'building' || (MA.NO_INTERIOR || []).includes(o.type)) return null; const [sx, sy] = this.view.w2s(o.x, o.y);
      return { x: sx, y: sy - Math.max(o.w, o.h) * 0.5 * this.view.cam.z - 10, title: o.name || MA.BUILDINGS[o.type].name, sub: MA.BUILDINGS[o.type].name, button: 'Open Interior ▸', action: () => this.app.enterBuilding(o) };
    }
    drawMinimap(ctx, mw, mh) {
      const s = this.town; const sc = Math.min(mw / s.W, mh / s.H); const ox = (mw - s.W * sc) / 2, oy = (mh - s.H * sc) / 2; ctx.save(); ctx.translate(ox, oy); ctx.scale(sc, sc); ctx.fillStyle = this.pal.mini || this.pal.ground; ctx.fillRect(0, 0, s.W, s.H);
      for (const p of s.polys) { if (p.kind !== 'water' && p.kind !== 'woods') continue; ctx.fillStyle = p.kind === 'water' ? this.pal.water : this.pal.treeDark; ctx.beginPath(); p.points.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.fill(); }
      for (const l of s.lines) { const g = (MA.TOWN_LINES[l.kind] || {}).group; ctx.strokeStyle = g === 'water' ? this.pal.water : g === 'walls' ? '#555' : '#9a7a4e'; ctx.lineWidth = Math.max(l.width, 3 / sc); ctx.beginPath(); l.points.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); if (l.closed) ctx.closePath(); ctx.stroke(); }
      for (const o of s.objects) { if (o.kind !== 'building' || (o.hidden && !this.app.dmMode)) continue; ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(o.rot || 0); ctx.fillStyle = o.color || (o.type === 'farm' && MA.Farms && MA.Farms.tone(o)) || MA.BUILDINGS[o.type].roof; ctx.fillRect(-o.w / 2, -o.h / 2, o.w, o.h); ctx.restore(); }
      ctx.restore(); return { sc, ox, oy };
    }
    statusText(wx, wy) { const s = this.town; if (wx < 0 || wy < 0 || wx > s.W || wy > s.H) return ''; const h = this.hover ? this.getSel(this.hover) : null; return `${Math.round(wx)} ft, ${Math.round(wy)} ft` + (h ? ' · ' + (h.name || (MA.BUILDINGS[h.type] || MA.DECOR[h.type] || MA.POIS[h.type] || MA.TOWN_LINES[h.kind] || { name: h.kind }).name) : ''); }
    search(q) {
      q = q.toLowerCase(); const out = [];
      for (const o of this.town.objects) { if (this.isHidden(o)) continue; const def = MA.BUILDINGS[o.type] || MA.DECOR[o.type] || MA.POIS[o.type]; if (o.kind === 'decor') continue; const hay = [o.name, o.text, def && def.name, o.owner, o.npcs, o.description, o.notes].join(' ').toLowerCase(); if (hay.includes(q)) out.push({ label: o.name || o.text || (def && def.name), sub: (def && def.name) || 'Label', icon: (def && def.icon) || 'quill', go: () => { this.app.animateCam(this.view, { x: o.x, y: o.y, z: Math.max(this.view.cam.z, 2.5) }, 600); this.select({ type: 'obj', id: o.id }); } }); }
      for (const p of this.town.polys) if (p.name && p.name.toLowerCase().includes(q)) out.push({ label: p.name, sub: 'District', icon: 'vertical-banner', go: () => { const c = p.points.reduce((a, v) => [a[0] + v[0] / p.points.length, a[1] + v[1] / p.points.length], [0, 0]); this.app.animateCam(this.view, { x: c[0], y: c[1], z: this.view.cam.z }, 600); this.select({ type: 'poly', id: p.id }); } });
      return out.slice(0, 40);
    }
    exportCanvas(maxSide = 4096) {
      const s = this.town; const sc = Math.min(maxSide / Math.max(s.W, s.H), 4); const cw = Math.round(s.W * sc), ch = Math.round(s.H * sc); const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch; const ctx = cv.getContext('2d');
      const v = new MA.View(); v.vw = cw; v.vh = ch; v.dpr = 1; v.cam = { x: s.W / 2, y: s.H / 2, z: sc }; const saved = this.view, ss = this.sel, sh = this.hover; this.view = v; this.sel = null; this.hover = null;
      try { this.render(ctx, { export: true, includeHidden: this.app.dmMode }); } finally { this.view = saved; this.sel = ss; this.hover = sh; }
      return cv;
    }
    async regenerate() {
      const opt = await MA.TownSetup.open(this.stl, true); if (!opt) return;
      this.checkpoint(); if (opt.type) this.stl.type = opt.type; const t = MA.TownGen.generate(this.stl, (Math.random() * 1e9) | 0, opt); this.town.objects = t.objects; this.town.lines = t.lines; this.town.polys = t.polys; this.town.W = t.W; this.town.H = t.H; this.sel = null; this.fit(true); this.app.changed(); this.app.ui.refreshPanel(); MA.dom.toast(opt.fill ? 'New layout generated.' : 'Town cleared and rebuilt with your chosen extras.'); UI_upd(this.app);
    }
  }
  const UI_upd = (app) => { app.ui.updateBreadcrumb(); app.updateTopbar && app.updateTopbar(); };
  MA.TownEditor = TownEditor;
})(window.MA);
