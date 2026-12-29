/* D&D Map Builder - the battle map editor: painting ground, floors and walls, placing things and fighters. Mode 'battle'.
   A battle map lives in world.battles[id]; the marker on the world map, or the thing in a cave, that leads to it holds battleId. */
'use strict';
(function (MA) {
  const U = MA.util, A = MA.BattleArt, BM = MA.BattleMaps, D = MA.draw, G = A.GROUND, C = A.C, SQ = 5, h = MA.dom.h, T = MA.BATTLE_THINGS;
  const CATS = [...new Set(Object.values(T).map((t) => t.cat))], DOORS = ['door', 'gate', 'bars'];
  const PAINTS = [['Ground', ['grass', 'forest', 'dirt', 'sand', 'mud', 'snow', 'ice', 'ash', 'stone']], ['Water & Danger', ['shallow', 'deep', 'bog', 'lava', 'pit']], ['Floors', ['slab', 'flags', 'oldflags', 'cobble', 'marble', 'planks', 'carpet']], ['Walls & Rock', ['rock', 'wall', 'timber', 'ruin']]];
  const PICS = { grass: 'grass', forest: 'forest', dirt: 'stone-path', sand: 'palm-tree', mud: 'swamp', snow: 'snowflake-1', ice: 'snowflake-1', ash: 'smoking-volcano', stone: 'cave-entrance', shallow: 'waves', deep: 'big-wave', bog: 'swamp', lava: 'volcano', pit: 'falling-rocks', slab: 'stone-block', flags: 'stone-block', oldflags: 'broken-wall', cobble: 'stone-pile', marble: 'stone-block', planks: 'wood-pile', carpet: 'knight-banner', rock: 'rock', wall: 'stone-wall', timber: 'wood-cabin', ruin: 'ancient-ruins' };
  const SIDES = { foe: ['Enemy', '#8a2a1a'], friend: ['On the players’ side', '#2f5f8a'], other: ['Bystander', '#6b6250'] };
  BM.SIDES = SIDES;
  BM.defaultSettings = () => ({ grid: { type: 'square', size: 5, opacity: 0.22, color: '#1b130d' }, snap: false, showNames: true, style: 'tabletop', layers: {} });
  BM.name = (site) => (site && site.name) || 'Battle map';

  // one picture of a whole map, for cards and for the world map
  BM.picture = (b, w, hh, o = {}) => {
    const cv = A.canvas(w, hh), x = cv.getContext('2d'), z = Math.max(w / b.W, hh / b.H), style = A.styleOf(b, o.world); x.translate(w / 2 - b.W * z / 2, hh / 2 - b.H * z / 2); x.scale(z, z);
    const bk = b.pic ? null : A.bake(b, Math.max(z, 2), style); if (bk) x.drawImage(bk, 0, 0, b.W, b.H); else if (o.img) x.drawImage(o.img, 0, 0, b.W, b.H);
    for (const l of b.lines) A.line(x, l, style); for (const q of b.objects) if (q.kind === 'decor' && !q.hidden) A.thing(x, q, z, style); A.light(x, b, A.lampsOf(b), b.W, b.H);
    if (o.foes) for (const q of b.objects) if (q.kind === 'npc' && !q.hidden) { const p = Object.assign({}, q, { w: Math.max(q.w, 7) }); MA.NPCS.drawToken(x, p, 0); } return cv;
  };
  const imgs = new Map(); BM.image = (src, done) => { let i = imgs.get(src); if (!i) { i = new Image(); i.src = src; imgs.set(src, i); if (imgs.size > 6) imgs.delete(imgs.keys().next().value); } if (i.complete && i.naturalWidth) return i; if (done) i.addEventListener('load', done, { once: true }); return null; };

  class BattleEditor extends MA.SceneEditor {
    constructor(app) { super(app); this.kind = 'battle'; this.view.maxZ = 60; this.brush = 1; this.shape = 'brush'; this.wall = 'wall'; this.v = 0; this.objectPasses = [['decor'], ['item', 'npc', 'poi'], ['label']]; }
    open(world, site, battle, via) { Object.assign(this, { world, site, battle, via: via || '', sel: null, draft: null, hover: null, bk: null }); this.history.clear(); if (!battle.settings) battle.settings = BM.defaultSettings(); this.load(); }
    load() { const b = this.battle; this.g = A.dec(b.grid, b.cols * b.rows); this.v++; this.fresh = null; }
    get marker() { return this.site; } get scene() { return this.battle; } get settings() { return this.battle.settings; }
    get style() { return A.styleOf(this.battle, this.world); }
    snap() { const b = this.battle, o = {}; for (const k in b) if (k !== 'pic') o[k] = b[k]; return JSON.stringify(o); }
    restore(s) { Object.assign(this.battle, JSON.parse(s)); this.load(); if (this.sel && !this.getSel()) this.sel = null; this.app.changed(); this.app.ui.refreshPanel(); }
    lineDef(k) { return MA.BATTLE_LINES[k] || { width: 1 }; }
    layerKeyForObj(k) { return { decor: 'things', npc: 'creatures', item: 'treasure', poi: 'pois', label: 'labels' }[k] || k; }
    layerKeyForLine() { return 'lines'; } layerKeyForPoly() { return 'lines'; }
    layerList() { return [['things', 'Things'], ['lines', 'Fences, tracks & ropes'], ['creatures', 'Fighters & people'], ['treasure', 'Treasure & objects'], ['pois', 'Points of interest'], ['labels', 'Labels'], ['light', 'Light & shade'], ['grid', 'Grid']]; }
    objDefFor(kind, type) { if (kind === 'decor') return T[type] || { w: 5, h: 5 }; if (kind === 'npc') { const n = BM.sizeOf(type); return { w: n, h: n }; } return kind === 'item' ? { w: 3, h: 3 } : { w: 8, h: 8 }; }
    resizable(o) { return o.kind === 'decor'; }
    defaultLabelSize() { return 5; } unitText(L) { return `${Math.round(L)} ft · ${Math.ceil(L / SQ - 0.01)} squares`; }
    // a fighter stands in the middle of the squares it fills
    seat(o, x, y) { const n = Math.max(1, Math.round(o.w / 4.3)), f = n % 2 ? SQ / 2 : 0; o.x = U.clamp(Math.floor(x / SQ + (n % 2 ? 0 : 0.5)) * SQ + f, SQ / 2, this.battle.W - SQ / 2); o.y = U.clamp(Math.floor(y / SQ + (n % 2 ? 0 : 0.5)) * SQ + f, SQ / 2, this.battle.H - SQ / 2); }
    newObject(kind, type, x, y) {
      if (kind === 'decor') { const d = T[type]; return d ? { id: U.uid('ob'), kind, type, x, y, w: d.w, h: d.h, rot: d.cat === 'Trees & Plants' || d.cat === 'Rock' ? Math.random() * 6.283 : 0, color: '', name: '', notes: '' } : null; }
      if (kind === 'npc') { const mon = MA.NPCS.isMonster(type), o = mon ? BM.fighter(type, x, y) : MA.NPCS.make(type, x, y); if (!mon) { o.w = o.h = 4.3; o.side = 'other'; } this.seat(o, x, y); return o; }
      if (kind === 'item') return { id: U.uid('ob'), kind, type, x, y, w: 3, h: 3, rot: 0, name: MA.ITEM_ICONS[type] || 'Item', description: '', value: '', notes: '', hidden: false, color: '#b8860b' };
      if (kind === 'poi') { const d = MA.POIS[type]; return { id: U.uid('ob'), kind, type, x, y, w: 8, h: 8, rot: 0, name: d.name, notes: '', hidden: !!d.hidden, color: '' }; } return null;
    }
    placeAt(kind, type, wx, wy, noSelect) {
      const o = super.placeAt(kind, type, wx, wy, noSelect); if (o) this.markFresh([o.id]); if (!o || kind !== 'decor') return o; const L = this.battle.objects, up = T[type].up || 0; L.splice(L.indexOf(o), 1); // rugs under tables, trees over tents
      let i = L.length; while (i > 0 && (L[i - 1].kind !== 'decor' || (T[L[i - 1].type] || {}).up > up)) i--; L.splice(i, 0, o); if (DOORS.includes(type)) this.fitDoor(o); this.app.requestRender(); return o;
    }
    commitDraft() { const n = this.battle ? this.battle.lines.length : 0; super.commitDraft(); if (this.battle && this.battle.lines.length > n) { const l = this.battle.lines[this.battle.lines.length - 1]; this.markFresh([l.id]); this.app.ui.refreshPanel(); } }
    // a door that lands on a wall turns with it and opens it
    fitDoor(o) {
      const at = (x, y) => { const i = Math.floor(x / C), j = Math.floor(y / C), b = this.battle; return i < 0 || j < 0 || i >= b.cols || j >= b.rows ? -1 : this.g[j * b.cols + i]; }, wall = (v) => v >= 0 && !!G[v].wall; if (!wall(at(o.x, o.y))) return;
      const run = (dx, dy) => { let n = 0; for (const s of [-1, 1]) for (let k = 1; k < 9 && wall(at(o.x + dx * s * k * C, o.y + dy * s * k * C)); k++) n++; return n; }, across = run(1, 0) >= run(0, 1); let lo = 0, hi = 0; const nx = across ? 0 : 1, ny = across ? 1 : 0; while (lo < 4 && wall(at(o.x - nx * (lo + 1) * C, o.y - ny * (lo + 1) * C))) lo++; while (hi < 4 && wall(at(o.x + nx * (hi + 1) * C, o.y + ny * (hi + 1) * C))) hi++;
      const fl = at(o.x + nx * (hi + 1) * C, o.y + ny * (hi + 1) * C), f2 = at(o.x - nx * (lo + 1) * C, o.y - ny * (lo + 1) * C), v = fl >= 0 && !G[fl].bar ? fl : f2 >= 0 && !G[f2].bar ? f2 : A.T.slab, n = Math.max(1, Math.round(o.w / C)), b = this.battle;
      const c0 = Math.round((across ? o.x : o.y) / C - n / 2), d0 = Math.floor((across ? o.y : o.x) / C); for (let k = 0; k < n; k++) for (let d = d0 - lo; d <= d0 + hi; d++) { const i = across ? c0 + k : d, j = across ? d : c0 + k; if (i >= 0 && j >= 0 && i < b.cols && j < b.rows) this.g[j * b.cols + i] = v; }
      const mid = (c0 + n / 2) * C, deep = (d0 + (hi - lo) / 2 + 0.5) * C; o.x = across ? mid : deep; o.y = across ? deep : mid; o.rot = across ? 0 : Math.PI / 2; this.keep();
    }
    dropItem(id, wx, wy) { if (id.startsWith('place:')) { const [, k, t] = id.split(':'); this.placeAt(k, t, wx, wy); } }
    toolSections() {
      const sec = [{ title: 'Tools', items: [
        { id: 'select', label: 'Select', icon: 'arrow-cursor', hint: 'Click anything to edit it. Fighters can be dragged from square to square. Scenery is locked in place until you unlock it.' }, { id: 'pan', label: 'Pan', icon: 'hand', hint: 'Drag to move around the map.' },
        { id: 'measure', label: 'Measure', icon: 'pencil-ruler', hint: 'Drag to measure in feet and squares (1 square = 5 ft). Shift-click adds points.' }, { id: 'label', label: 'Label', icon: 'quill', hint: 'Click to add a text label.' }, { id: 'eraser', label: 'Erase', icon: 'trash-can', hint: 'Click a thing to delete it.' },
        { id: 'room', label: 'Room', icon: 'stone-wall', hint: 'Drag a box: walls all round with a floor inside. Pick the wall and the floor below. Put a door on a wall and it opens by itself.' } ] }];
      for (const [t, ks] of PAINTS) sec.push({ title: t, items: ks.map((k) => ({ id: 'paint:' + k, label: G[A.T[k]].name, icon: PICS[k], hint: 'Drag to paint. ' + (G[A.T[k]].wall ? 'Nobody can walk or see through it.' : G[A.T[k]].bar ? 'Nobody can walk here.' : G[A.T[k]].slow ? 'Difficult ground: walking here costs double.' : 'Easy to walk on.') + ' [ and ] change the brush.' })) });
      sec.push({ title: 'Fences, Tracks & Ropes', items: Object.entries(MA.BATTLE_LINES).map(([k, l]) => ({ id: 'line:' + k, label: l.name, icon: l.icon, hint: 'Click to add points; double-click or press Enter to finish. Or press and drag to draw freehand.' })) });
      for (const c of CATS) sec.push({ title: c, items: Object.entries(T).filter(([, t]) => t.cat === c).map(([k, t]) => ({ id: 'place:decor:' + k, label: t.name, icon: t.icon, draggable: true, hint: 'Click to place.' + (t.block ? ' Nobody can stand on it.' : '') + (t.cover ? ' Gives cover.' : '') + (t.lamp ? ' Gives light.' : '') + ' Hold Shift while dragging to place many.' })) });
      sec.push(...MA.NPCS.toolSections());
      sec.push({ title: 'Important Objects', items: Object.entries(MA.ITEM_ICONS).map(([k, n]) => ({ id: 'place:item:' + k, label: n, icon: k, draggable: true, hint: 'Place an important object, treasure or clue.' })) });
      sec.push({ title: 'Points of Interest', items: Object.entries(MA.POIS).map(([k, d]) => ({ id: 'place:poi:' + k, label: d.name, icon: d.icon, draggable: true, hint: d.hidden ? 'Hidden locations are only visible in DM view.' : 'Click to place a point of interest.' })) });
      return sec;
    }

    // ---------------------------------------------------------------- painting
    isBrush() { return this.tool.startsWith('paint:'); }
    keep() { this.battle.grid = A.enc(this.g); this.v++; this.fresh = null; }
    cell(i, j, v) { const b = this.battle, k = j * b.cols + i; if (i < 0 || j < 0 || i >= b.cols || j >= b.rows || this.g[k] === v) return; this.g[k] = v; (this.fresh || (this.fresh = new Set())).add(k); }
    paintAt(wx, wy) { const v = A.T[this.tool.slice(6)], n = this.brush + 1, i0 = Math.round(wx / C - n / 2), j0 = Math.round(wy / C - n / 2), r = n / 2; if (v == null) return; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (n < 4 || G[v].k === 'floor' || G[v].k === 'wall' || Math.hypot(i + 0.5 - r, j + 0.5 - r) <= r) this.cell(i0 + i, j0 + j, v); this.app.requestRender(); }
    boxOf(d) { const t = this.tool === 'room' ? 2 : 1, f = (v) => Math.round(v / C / t) * t; let [x0, y0] = d.from, [x1, y1] = this.cursor; return [f(Math.min(x0, x1)), f(Math.min(y0, y1)), Math.max(f(Math.max(x0, x1)), f(Math.min(x0, x1)) + 1), Math.max(f(Math.max(y0, y1)), f(Math.min(y0, y1)) + 1)]; }
    pointerDown(e, wx, wy, sx, sy) {
      const box = this.tool === 'room' || (this.isBrush() && this.shape === 'box'); if ((this.isBrush() || box) && e.button !== 1) { this.checkpoint(); this.downAt = [sx, sy]; this.cursor = [wx, wy]; this.drag = box ? { kind: 'box', from: [wx, wy] } : { kind: 'paint', last: [wx, wy] }; if (!box) this.paintAt(wx, wy); return; }
      super.pointerDown(e, wx, wy, sx, sy);
    }
    pointerMove(e, wx, wy, sx, sy) {
      const d = this.drag; if (d && d.kind === 'box') { this.cursor = [wx, wy]; this.app.requestOverlay(); return; }
      if (d && d.kind === 'paint') { this.cursor = [wx, wy]; const L = Math.hypot(wx - d.last[0], wy - d.last[1]), st = Math.max(1, (this.brush + 1) * C * 0.4); for (let t = st; t <= L; t += st) this.paintAt(d.last[0] + (wx - d.last[0]) * t / L, d.last[1] + (wy - d.last[1]) * t / L); this.paintAt(wx, wy); d.last = [wx, wy]; return; }
      super.pointerMove(e, wx, wy, sx, sy); if (d && d.kind === 'move' && d.cp && d.obj && d.obj.kind === 'npc') this.seat(d.obj, d.obj.x, d.obj.y); if (this.isBrush() || this.tool === 'room') this.app.requestOverlay();
    }
    pointerUp() {
      const d = this.drag; if (!d || (d.kind !== 'paint' && d.kind !== 'box')) return super.pointerUp(); this.drag = null;
      if (d.kind === 'box') { const [x0, y0, x1, y1] = this.boxOf(d), room = this.tool === 'room', v = room ? A.T[this.floor || (this.battle.under ? 'slab' : 'planks')] : A.T[this.tool.slice(6)], w = A.T[this.wall]; if (!room || (x1 - x0 > 2 && y1 - y0 > 2)) for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) this.cell(i, j, room && (i === x0 || j === y0 || i === x1 - 1 || j === y1 - 1) ? w : v); }
      this.keep(); this.app.changed(); this.app.requestRender();
    }
    keyDown(e) { if (this.isBrush() && (e.key === '[' || e.key === ']')) { this.brush = U.clamp(this.brush + (e.key === ']' ? 1 : -1), 0, 15); this.app.ui.refreshPanel(); this.app.requestOverlay(); return true; } return super.keyDown(e); }
    renderOverlay(ctx) {
      super.renderOverlay(ctx); if (!this.cursor) return; const z = this.view.cam.z, d = this.drag; let q = null; if (d && d.kind === 'box') { const [a, b, c, e] = this.boxOf(d); q = [a * C, b * C, (c - a) * C, (e - b) * C]; } else if (this.isBrush() && this.shape === 'brush') { const n = this.brush + 1; q = [Math.round(this.cursor[0] / C - n / 2) * C, Math.round(this.cursor[1] / C - n / 2) * C, n * C, n * C]; }
      if (!q) return; ctx.save(); ctx.lineWidth = 3 / z; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.strokeRect(...q); ctx.lineWidth = 1.2 / z; ctx.strokeStyle = 'rgba(40,20,0,.9)'; ctx.strokeRect(...q); if (d && d.kind === 'box') D.text(ctx, `${q[2] / SQ} × ${q[3] / SQ} squares`, q[0] + q[2] / 2, q[1] - 10 / z, { size: 13 / z, font: 'MedievalSharp', color: '#fff6e0', halo: 'rgba(20,14,8,.9)' }); ctx.restore();
    }

    // ---------------------------------------------------------------- drawing. The ground is painted once and kept, sharper when closer
    ground(want, exact) {
      const b = this.battle, top = Math.sqrt(15e6 / (b.W * b.H)), at = Math.min(top, exact ? want : [6, 12, 24].find((p) => p >= want) || 24), k = this.bk, same = k && k.v === this.v && k.style === this.style && k.rock === b.rock + b.stone + b.sea;
      if (same && (exact ? k.at >= at * 0.98 : k.at >= at)) return k.cv; if (!exact && k && this.drag && this.drag.kind === 'paint') return k.cv;
      const now = exact ? at : same ? null : Math.min(at, k ? Math.max(6, Math.min(k.at, 12)) : 6), paint = (p) => { const cv = A.bake(Object.assign({}, b, { _g: this.g }), p, this.style); const q = { cv, at: p, v: this.v, style: this.style, rock: b.rock + b.stone + b.sea }; if (!exact) this.bk = q; return cv; };
      if (exact) return paint(now); const cv = now ? paint(now) : k.cv; if (this.bk.at < at) { clearTimeout(this.later); this.later = setTimeout(() => { if (this.app.ed !== this || this.drag || this.app.anims.length || this.app.transitioning) { this.app.requestRender(); return; } if (this.bk && this.bk.v === this.v && this.bk.at < at) { paint(at); this.app.requestRender(); } }, 160); } return cv;
    }
    drawBackground(ctx, z, opts) {
      const b = this.battle; if (b.pic) { const i = BM.image(b.pic, () => this.app.requestRender()); ctx.fillStyle = '#3a2f26'; ctx.fillRect(0, 0, b.W, b.H); if (i) ctx.drawImage(i, 0, 0, b.W, b.H); if (!opts.export && (this.isBrush() || this.tool === 'room')) { ctx.save(); for (let k = 0; k < this.g.length; k++) { const q = G[this.g[k]]; if (!q.bar && !q.slow) continue; ctx.fillStyle = q.bar ? 'rgba(170,30,20,.42)' : 'rgba(230,180,40,.4)'; ctx.fillRect((k % b.cols) * C, ((k / b.cols) | 0) * C, C, C); } ctx.restore(); } return; }
      const cv = this.ground(z * (opts.export ? 1 : this.view.dpr || 1) * 0.85, opts.export); ctx.drawImage(cv, 0, 0, b.W, b.H);
      if (this.fresh && this.drag) { for (const k of this.fresh) { ctx.fillStyle = G[this.g[k]].c; ctx.fillRect((k % b.cols) * C, ((k / b.cols) | 0) * C, C + 0.03, C + 0.03); } }
    }
    drawPoly() {} drawLineFeature(ctx, l) { A.line(ctx, l, this.style); }
    beforePass(ctx, pass) { if (pass.includes('npc') && this.layerOn('light')) { const b = this.battle; ctx.save(); A.light(ctx, b, A.lampsOf(b, this.app.dmMode), b.W, b.H, this.app.night); ctx.restore(); } }
    drawObject(ctx, o, z, opts) {
      if (o.kind === 'decor') { ctx.save(); if (o.hidden) ctx.globalAlpha *= 0.5; A.thing(ctx, o, z * (this.view.dpr || 1), this.style); ctx.restore(); if (o.name && z > 3) D.text(ctx, o.name, o.x, o.y + o.h / 2 + 1, { size: Math.max(1, 11 / z), font: 'IM Fell English', italic: true, color: '#fff6e0', halo: 'rgba(20,14,8,.85)' }); }
      else if (o.kind === 'npc') MA.NPCS.drawToken(ctx, o, z, { nameZ: this.settings.showNames === false ? 1e9 : 7 }); else MA.CaveEditor.prototype.drawObject.call(this, ctx, o, z, opts);
    }
    drawMinimap(ctx, mw, mh) { const b = this.battle, sc = Math.min(mw / b.W, mh / b.H), ox = (mw - b.W * sc) / 2, oy = (mh - b.H * sc) / 2, i = b.pic ? BM.image(b.pic) : this.bk && this.bk.cv; ctx.save(); ctx.translate(ox, oy); ctx.scale(sc, sc); if (i) ctx.drawImage(i, 0, 0, b.W, b.H); for (const o of b.objects) { if (o.kind !== 'npc' || (o.hidden && !this.app.dmMode)) continue; ctx.fillStyle = (SIDES[o.side] || SIDES.other)[1]; ctx.beginPath(); ctx.arc(o.x, o.y, 3 / sc, 0, 7); ctx.fill(); } ctx.restore(); return { sc, ox, oy }; }
    statusText(wx, wy) { const b = this.battle; if (wx < 0 || wy < 0 || wx >= b.W || wy >= b.H) return ''; const v = G[this.g[Math.floor(wy / C) * b.cols + Math.floor(wx / C)]], o = this.hover && this.getSel(this.hover); return `Square ${Math.floor(wx / SQ) + 1}, ${Math.floor(wy / SQ) + 1} · ${b.pic ? (v.bar ? 'Blocked' : v.slow ? 'Difficult ground' : 'Open') : v.name}` + (o ? ' · ' + (o.name || o.text || (T[o.type] || MA.BATTLE_LINES[o.kind] || {}).name || '') : ''); }
    search(q) { q = q.toLowerCase(); return this.battle.objects.filter((o) => !this.isHidden(o)).map((o) => [o, o.kind === 'decor' ? T[o.type] : o.kind === 'poi' ? MA.POIS[o.type] : null]).filter(([o, d]) => [o.name, o.text, o.role, o.notes, d && d.name].join(' ').toLowerCase().includes(q)).slice(0, 40).map(([o, d]) => ({ label: o.name || o.text || (d && d.name) || 'Object', sub: o.role || (d && d.name) || o.kind, icon: o.kind === 'npc' || o.kind === 'item' ? o.type : (d && d.icon) || 'quill', go: () => { this.app.animateCam(this.view, { x: o.x, y: o.y, z: Math.max(this.view.cam.z, 8) }, 500); this.select({ type: 'obj', id: o.id }); } })); }
    exportCanvas(maxSide = 4096) { const b = this.battle, sc = Math.min(maxSide / Math.max(b.W, b.H), 28), cv = A.canvas(b.W * sc, b.H * sc), v = new MA.View(); Object.assign(v, { vw: cv.width, vh: cv.height, dpr: 1, cam: { x: b.W / 2, y: b.H / 2, z: sc } }); const was = [this.view, this.sel, this.hover]; [this.view, this.sel, this.hover] = [v, null, null]; try { this.render(cv.getContext('2d'), { export: true, includeHidden: this.app.dmMode }); } finally { [this.view, this.sel, this.hover] = was; } return cv; }

    // ---------------------------------------------------------------- the panel on the right
    async another() { const b = this.battle, n = await BM.pick(this.site, BM.where(this.world, this.site), true); if (!n || this.battle !== b) return; /* the picker began the step, so the name and the map are undone together */ for (const k of Object.keys(b)) if (!['id', 'settings'].includes(k)) delete b[k]; const id = b.id, st = b.settings; Object.assign(b, n, { id, settings: st }); this.load(); this.bk = null; this.sel = null; this.fit(true); this.app.changed(); this.app.ui.updateBreadcrumb(); this.app.ui.refreshPanel(); this.app.requestRender(); }
    resizeTo(w, hh) { const b = this.battle, n = U.clamp(Math.round(w), 6, 80) * 2, m = U.clamp(Math.round(hh), 6, 80) * 2; if (n === b.cols && m === b.rows) return; this.checkpoint(); const g = new Uint8Array(n * m), last = (v, k) => Math.min(v, k - 1); for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) g[j * n + i] = this.g[last(j, b.rows) * b.cols + last(i, b.cols)]; Object.assign(b, { cols: n, rows: m, W: n * C, H: m * C }); this.g = g; this.keep(); this.bk = null; b.objects = b.objects.filter((o) => o.x < b.W && o.y < b.H); this.fit(true); this.app.changed(); this.app.ui.refreshPanel(); }
    propsPanel(wrap, head, toolInfo) {
      const UI = MA.ui, app = this.app, rr = () => app.requestRender(), o = this.getSel(), b = this.battle;
      if (o && this.sel.type === 'obj') {
        if (o.kind === 'decor') { const d = T[o.type] || { name: o.type, icon: 'position-marker' }; wrap.append(head(d.icon, o.name || d.name, [d.block ? 'Nobody can stand here' : '', d.cover ? 'gives cover' : '', d.lamp ? 'gives light' : ''].filter(Boolean).join(', ') || 'Scenery'), UI.form(o, [{ k: 'name', label: 'Name / label' }, { k: 'type', label: 'Type', type: 'select', opts: CATS.map((c) => ({ group: c, items: Object.entries(T).filter(([, t]) => t.cat === c).map(([k, t]) => [k, t.name]) })), refresh: true }, { k: 'color', label: 'Colour', type: 'color', def: '#8a7a5a' }, { k: 'w', label: 'Width (ft)', type: 'number', min: 1, max: 120 }, { k: 'h', label: 'Depth (ft)', type: 'number', min: 1, max: 120 }, { k: 'rot', label: 'Rotation', type: 'range', min: -3.1416, max: 6.2832, step: 0.0436, fmt: (v) => Math.round(v * 57.3) + '°' }, { k: 'notes', label: 'Notes, traps & secrets', type: 'textarea', rows: 3 }, { k: 'hidden', label: 'Hidden (DM view only)', type: 'checkbox' }], rr)); if (o.color) wrap.append(UI.buttons([{ label: 'Usual colour', action: () => { this.checkpoint(); o.color = ''; app.changed(); UI.refreshPanel(); rr(); } }])); }
        else if (o.kind === 'npc') { wrap.append(head(o.type, o.name, o.role || 'Fighter'), UI.form(o, [{ k: 'name', label: 'Name' }, { k: 'role', label: 'Role / creature type' }, { k: 'side', label: 'Side', type: 'select', opts: Object.entries(SIDES).map(([k, v]) => [k, v[0]]), get: (x) => x.side || 'other', set: (x, v) => { x.side = v; x.color = SIDES[v][1]; }, refresh: true }, { k: 'type', label: 'Portrait', type: 'select', opts: MA.NPCS.selectOpts(), refresh: true }, { k: 'w', label: 'Size', type: 'select', opts: [[1, 'One square'], [2, 'Large, 2 × 2'], [3, 'Huge, 3 × 3'], [4, 'Gargantuan, 4 × 4']], get: (x) => U.clamp(Math.round(x.w / 4.3), 1, 4), set: (x, v) => { x.w = x.h = +v * 4.3; this.seat(x, x.x, x.y); } }, { k: 'description', label: 'Description & behaviour', type: 'textarea', rows: 3 }, { k: 'notes', label: 'Tactics & secrets', type: 'textarea', rows: 3 }, { k: 'hidden', label: 'Hidden (DM view only)', type: 'checkbox' }], rr)); if (MA.NPCS.byIcon[o.type]) wrap.append(UI.buttons([{ label: 'Re-roll name & personality', icon: 'perspective-dice-six-faces-random', action: () => MA.NPCS.reroll(this, o) }])); }
        else if (o.kind === 'item') wrap.append(head(o.type, o.name, 'Important object'), UI.form(o, [{ k: 'name', label: 'Name' }, { k: 'type', label: 'Icon', type: 'select', opts: Object.entries(MA.ITEM_ICONS), refresh: true }, { k: 'description', label: 'Description', type: 'textarea', rows: 4 }, { k: 'value', label: 'Value' }, { k: 'notes', label: 'Notes / secrets', type: 'textarea', rows: 3 }, { k: 'hidden', label: 'Hidden (DM view only)', type: 'checkbox' }], rr));
        else if (o.kind === 'poi') { const d = MA.POIS[o.type] || MA.POIS.poi; wrap.append(head(d.icon, o.name, d.name), UI.form(o, [{ k: 'name', label: 'Name' }, { k: 'type', label: 'Type', type: 'select', opts: Object.entries(MA.POIS).map(([k, v]) => [k, v.name]), refresh: true }, { k: 'notes', label: 'Notes / secrets', type: 'textarea', rows: 6 }, { k: 'hidden', label: 'Hidden location (DM view only)', type: 'checkbox' }], rr)); }
        else wrap.append(head('quill', o.text, 'Label'), UI.form(o, [{ k: 'text', label: 'Text' }, { k: 'size', label: 'Size (ft)', type: 'range', min: 1, max: 40, step: 0.5 }, { k: 'color', label: 'Colour', type: 'color', def: '#2a1d10' }], rr));
        wrap.append(UI.buttons([{ label: 'Duplicate', action: () => this.duplicateSel() }, { label: 'Delete', danger: true, icon: 'trash-can', action: () => this.deleteSel() }])); return wrap;
      }
      if (o && this.sel.type === 'line') { const d = this.lineDef(o.kind); wrap.append(head(d.icon || 'stone-path', o.name || d.name, d.name), UI.form(o, [{ k: 'kind', label: 'Type', type: 'select', opts: Object.entries(MA.BATTLE_LINES).map(([k, v]) => [k, v.name]), refresh: true }, { k: 'width', label: 'Width (ft)', type: 'range', min: 0.3, max: 10, step: 0.1 }, { k: 'closed', label: 'Closed loop', type: 'checkbox' }], rr), h('p', { class: 'hint' }, 'Unlock it, then drag the white points to reshape. Double-click the selected line to add a point.'), UI.buttons([{ label: 'Delete', danger: true, icon: 'trash-can', action: () => this.deleteSel() }])); return wrap; }
      wrap.append(toolInfo(this)); const own = [];
      if (this.isBrush()) { own.push({ label: 'Draw with', type: 'select', opts: [['brush', 'A brush'], ['box', 'A box']], get: () => this.shape, set: (_, v) => { this.shape = v; }, noHistory: true, refresh: true }); if (this.shape === 'brush') own.push({ label: 'Brush size', type: 'range', min: 0, max: 15, step: 1, get: () => this.brush, set: (_, v) => { this.brush = v; }, noHistory: true, fmt: (v) => (v + 1) * C + ' ft' }); }
      if (this.tool === 'room') own.push({ label: 'Walls', type: 'select', opts: ['wall', 'timber', 'ruin', 'rock'].map((k) => [k, G[A.T[k]].name]), get: () => this.wall, set: (_, v) => { this.wall = v; }, noHistory: true }, { label: 'Floor', type: 'select', opts: PAINTS[2][1].concat(['dirt', 'stone']).map((k) => [k, G[A.T[k]].name]), get: () => this.floor || (b.under ? 'slab' : 'planks'), set: (_, v) => { this.floor = v; }, noHistory: true });
      if (own.length) wrap.append(UI.form({}, own, () => app.requestOverlay()));
      wrap.append(h('div', { class: 'form-h' }, 'This Battle Map'), UI.form(this.site, [{ k: 'name', label: 'Name' }, { k: 'notes', label: 'Notes for the DM', type: 'textarea', rows: 3 }], () => UI.updateBreadcrumb()));
      wrap.append(UI.form(b, [...(b.pic ? [] : [{ label: 'Art style', type: 'select', opts: Object.entries(A.STYLES).map(([k, v]) => [k, v.name]).concat([['world', 'Same as the world map']]), get: () => b.settings.style, set: (_, v) => { b.settings.style = v; } }]), { k: 'light', label: 'Light', type: 'select', opts: Object.entries(A.LIGHTS).map(([k, v]) => [k, v.name]) }], rr)); if (app.dmMode) wrap.append(UI.form({}, MA.Foes.gunFields(b, this.world), () => {}));
      const n = (s) => b.objects.filter((x) => x.kind === 'npc' && (x.side || 'other') === s && (app.dmMode || !x.hidden)).length; wrap.append(h('div', { class: 'stats' }, h('div', {}, h('b', {}, `${b.cols / 2} × ${b.rows / 2}`), ' squares'), h('div', {}, h('b', {}, String(n('foe'))), n('foe') === 1 ? ' enemy' : ' enemies'), h('div', {}, h('b', {}, String(n('friend') + n('other'))), ' others')));
      if (app.dmMode) wrap.append(UI.buttons([{ label: 'Choose another map…', icon: 'treasure-map', action: () => this.another() }])); wrap.append(UI.buttons([{ label: this.via === 'cave' ? '◂ Back to the cave' : '◂ Back to world map', icon: this.via === 'cave' ? 'cave-entrance' : 'treasure-map', action: () => app.exitBattle() }])); return wrap;
    }
    settingsPanel(wrap, head) {
      const UI = MA.ui, rr = () => this.app.requestRender(), b = this.battle, st = b.settings, size = { w: b.cols / 2, h: b.rows / 2 }; wrap.append(head('cog', 'Battle Map Settings', ''));
      wrap.append(UI.form(st.grid, [{ k: 'type', label: 'Grid', type: 'select', opts: [['none', 'None'], ['square', 'Squares'], ['hex', 'Hexagons']], noHistory: true }, { k: 'opacity', label: 'Grid opacity', type: 'range', min: 0.05, max: 1, step: 0.05, noHistory: true }, { k: 'color', label: 'Grid colour', type: 'color', noHistory: true }], rr), UI.form(st, [{ k: 'snap', label: 'Snap things to the grid', type: 'checkbox', noHistory: true }, { k: 'showNames', label: 'Show names of fighters', type: 'checkbox', noHistory: true, get: () => st.showNames !== false }], rr));
      if (!b.pic) wrap.append(UI.form(b, [{ k: 'rock', label: 'Colour of the rock', type: 'color', def: '#3a3029' }, { k: 'stone', label: 'Colour of cave floors', type: 'color', def: '#9a9184' }], () => { this.v++; rr(); }));
      wrap.append(h('div', { class: 'form-h' }, 'Size'), UI.form(size, [{ k: 'w', label: 'Squares across', type: 'number', min: 6, max: 80, noHistory: true }, { k: 'h', label: 'Squares down', type: 'number', min: 6, max: 80, noHistory: true }]), UI.buttons([{ label: 'Apply size', action: () => this.resizeTo(size.w, size.h) }]), h('p', { class: 'hint' }, 'One square is 5 ft. The ground at the edge is carried on when the map grows.')); return wrap;
    }
  }
  MA.BattleEditor = BattleEditor; if (MA.Lock && MA.Lock.HELD) MA.Lock.HELD.battle = ['things', 'lines'];
})(window.MA);
