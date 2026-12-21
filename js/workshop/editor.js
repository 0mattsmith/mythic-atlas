/* D&D Map Builder - Workshop: the 3D Build mode.
   Draw walls on a 5 ft grid, add rooms, doors and windows, paint floors and walls, stack levels and raise a roof.
   Works on a copy of a building's interior plan (b.interior, in feet); Done writes it back (see workshop.js). */
'use strict';
(function (MA) {
  const WS = MA.WS; const MAT = WS.MAT; const T = 5; // tile size in feet
  const WALL_H = 10, LH = 11, THK = 0.55, CUT_H = 1.6; // wall height, level height, wall thickness, cut-down wall height
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = (p) => (MA.util && MA.util.uid ? MA.util.uid(p) : p + Math.random().toString(36).slice(2, 10));
  const r2 = (v) => Math.round(v * 100) / 100;
  const key2 = (x, y) => r2(x) + ',' + r2(y);
  const segKey = (a, b) => { const k1 = key2(a[0], a[1]), k2 = key2(b[0], b[1]); return k1 < k2 ? k1 + '|' + k2 : k2 + '|' + k1; };
  const tkey = (i, j) => i + ',' + j;

  // ---------- catalogues ----------
  const OPENINGS = {
    plank_door: { name: 'Plank Door', kind: 'door', w: 3.4, y0: 0, y1: 7, gp: 5, leaf: '#6b4423', desc: 'A sturdy door of oak planks.' },
    iron_door: { name: 'Iron-bound Door', kind: 'door', w: 3.6, y0: 0, y1: 7.4, gp: 12, leaf: '#4e3420', iron: true, desc: 'Banded with black iron. Hard to kick in.' },
    double_door: { name: 'Great Double Door', kind: 'door', w: 4.6, y0: 0, y1: 8.2, gp: 20, leaf: '#5a3a22', double: true, iron: true, desc: 'Grand doors for halls and temples.' },
    archway: { name: 'Stone Archway', kind: 'door', w: 4.2, y0: 0, y1: 8.2, gp: 8, open: true, desc: 'An open arch, no door at all.' },
    casement: { name: 'Casement Window', kind: 'window', w: 2.6, y0: 3, y1: 6.2, gp: 6, desc: 'Small leaded window.' },
    shuttered: { name: 'Shuttered Window', kind: 'window', w: 3, y0: 3, y1: 6.4, gp: 8, shutters: true, desc: 'Wooden shutters, thrown open.' },
    lancet: { name: 'Lancet Window', kind: 'window', w: 2, y0: 2.6, y1: 8, gp: 10, desc: 'Tall and narrow, for chapels and halls.' },
    arrow_slit: { name: 'Arrow Slit', kind: 'window', w: 0.8, y0: 3, y1: 7.2, gp: 3, desc: 'For archers in towers and keeps.' },
  };
  const FURN_H = { table: 2.6, round_table: 2.6, desk: 2.6, workbench: 2.8, chair: 3, stool: 1.8, bench: 1.6, bed: 2, double_bed: 2, bunk: 4.5, chest: 1.8, barrel: 3, crate: 2.4, bookshelf: 6.5, wardrobe: 6.5, fireplace: 4.5, bar: 3.4, oven: 4, anvil: 2, forge: 3.5, altar: 3.2, throne: 5, rug: 0.08, cauldron: 2.2, weapon_rack: 5, statue: 6.5, plant: 3, candelabra: 5, pillar: WALL_H, trapdoor: 0.12, bathtub: 2, shelves: 6 };
  const TOOLS = [
    { id: 'hand', name: 'Hand', icon: 'hand', hint: 'Click a wall, door or window to select it. Drag the ground to move the camera.' },
    { id: 'wall', name: 'Walls', icon: 'stone-wall', hint: 'Drag along the grid to build walls (straight or diagonal). Shift-drag builds a whole room. Ctrl-drag tears walls down.' },
    { id: 'opening', name: 'Doors & Windows', icon: 'wooden-door', hint: 'Pick a door or window, then click a wall to fit it. F flips which way a door opens.' },
    { id: 'floor', name: 'Floors', icon: 'stone-block', hint: 'Click or drag to lay floor tiles. Shift-click fills a whole room. Ctrl-drag lifts tiles.' },
    { id: 'paint', name: 'Wall Paint', icon: 'large-paint-brush', hint: 'Click the side of a wall to paint it. Shift-click paints every wall of that room.' },
    { id: 'stairs', name: 'Stairs', icon: 'stairs', hint: 'Click to place a staircase to the level above. R rotates it.' },
    { id: 'roof', name: 'Roof', icon: 'house', hint: 'Choose the roof shape, pitch and material. Every part of the building with nothing built above it gets roofed. Roofs show with walls up.' },
    { id: 'demolish', name: 'Demolish', icon: 'broken-wall', hint: 'Click or drag to knock down walls, doors, windows, stairs and furniture. Ctrl-drag lifts floor tiles.' },
  ];
  WS.OPENINGS = OPENINGS; WS.TOOLS = TOOLS;

  // ---------- geometry buckets: one merged mesh per material ----------
  class Buckets {
    constructor() { this.b = new Map(); }
    get(k) { let v = this.b.get(k); if (!v) { v = { pos: [], nor: [], uv: [], idx: [] }; this.b.set(k, v); } return v; }
    // quad p0..p3 (counter-clockwise seen from the front), uv from callback
    quad(k, p, uvf, span) {
      const B = this.get(k); const n0 = B.pos.length / 3;
      const ax = p[1][0] - p[0][0], ay = p[1][1] - p[0][1], az = p[1][2] - p[0][2], bx = p[3][0] - p[0][0], by = p[3][1] - p[0][1], bz = p[3][2] - p[0][2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const L = Math.hypot(nx, ny, nz) || 1; nx /= L; ny /= L; nz /= L;
      for (const q of p) { B.pos.push(q[0], q[1], q[2]); B.nor.push(nx, ny, nz); const uv = uvf(q, nx, ny, nz); B.uv.push(uv[0] / span, uv[1] / span); }
      B.idx.push(n0, n0 + 1, n0 + 2, n0, n0 + 2, n0 + 3);
    }
    tri(k, p, uvf, span) {
      const B = this.get(k); const n0 = B.pos.length / 3;
      const ax = p[1][0] - p[0][0], ay = p[1][1] - p[0][1], az = p[1][2] - p[0][2], bx = p[2][0] - p[0][0], by = p[2][1] - p[0][1], bz = p[2][2] - p[0][2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const L = Math.hypot(nx, ny, nz) || 1; nx /= L; ny /= L; nz /= L;
      for (const q of p) { B.pos.push(q[0], q[1], q[2]); B.nor.push(nx, ny, nz); const uv = uvf(q, nx, ny, nz); B.uv.push(uv[0] / span, uv[1] / span); }
      B.idx.push(n0, n0 + 1, n0 + 2);
    }
    // oriented box: centre c=[x,y,z], horizontal axis u=[ux,uz] (unit), half sizes hu (along u), hy, hn (along n = [-uz, ux]); m = {pu,nu,py,ny,pn,nn} material keys (null = skip face)
    box(c, u, hu, hy, hn, m, spanOf) {
      const [ux, uz] = u; const nx = -uz, nz = ux; const P = (su, sy, sn) => [c[0] + ux * hu * su + nx * hn * sn, c[1] + hy * sy, c[2] + uz * hu * su + nz * hn * sn];
      const uvV = (tx, tz) => (q) => [q[0] * tx + q[2] * tz, q[1]]; const uvH = (q) => [q[0], q[2]];
      const F = (k, pts, uvf) => { if (k) this.quad(k, pts, uvf, spanOf(k)); };
      F(m.pn, [P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)].reverse(), uvV(ux, uz));
      F(m.nn, [P(-1, -1, -1), P(1, -1, -1), P(1, 1, -1), P(-1, 1, -1)], uvV(-ux, -uz));
      F(m.pu, [P(1, -1, -1), P(1, -1, 1), P(1, 1, 1), P(1, 1, -1)].reverse(), uvV(nx, nz));
      F(m.nu, [P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1)], uvV(-nx, -nz));
      F(m.py, [P(-1, 1, -1), P(1, 1, -1), P(1, 1, 1), P(-1, 1, 1)].reverse(), uvH);
      F(m.ny, [P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1)], uvH);
    }
  }

  class Editor {
    constructor(root, opt) {
      this.root = root; this.opt = opt; this.b = opt.b; this.it = opt.it; this.THREE = window.THREE;
      this.tool = 'wall'; this.mode = 'build'; this.dm = !MA.app || MA.app.dmMode !== false; this.wallMode = 'cutaway'; this.showRoof = true; this.roomMode = false;
      this.wallMat = { out: MAT.wallFor(this.b), in: 'plaster' }; this.floorMat = MAT.fromFloorStyle(this.it.settings && this.it.settings.floorStyle); this.paintMat = 'plaster'; this.openingId = 'plank_door';
      this.stairRot = 0; this.sel = null; this.undoStack = []; this.redoStack = []; this.keys = {}; this.disposed = false;
      const lv = this.levels(); this.active = lv.includes(0) ? 0 : lv[0];
      this.cam = { x: 0, z: 0, yaw: Math.PI / 4, pitch: 0.82, dist: 110, tyaw: Math.PI / 4 };
      const bb = this.bbox(); this.cam.x = (bb.x0 + bb.x1) / 2; this.cam.z = (bb.y0 + bb.y1) / 2; this.cam.dist = Math.max(70, Math.max(bb.x1 - bb.x0, bb.y1 - bb.y0) * 2.4);
      this.mats = {}; this.buildDom(); this.initThree(); this.rebuild(); this.bind(); this.loop();
    }
    // ---------- data helpers ----------
    floorAt(level) { return this.it.floors.find((f) => f.level === level); }
    get F() { return this.floorAt(this.active); }
    levels() { return this.it.floors.map((f) => f.level).sort((a, b) => a - b); }
    walls(f = this.F) { return (f.lines || []).filter((l) => l.kind === 'iwall' && l.points && l.points.length === 2); }
    openings(f = this.F) { return (f.objects || []).filter((o) => o.kind === 'furniture' && o.wall); }
    bbox() { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const f of this.it.floors) { for (const l of f.lines || []) for (const p of l.points || []) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); } for (const k in f.tiles || {}) { const [i, j] = k.split(',').map(Number); x0 = Math.min(x0, i * T); y0 = Math.min(y0, j * T); x1 = Math.max(x1, i * T + T); y1 = Math.max(y1, j * T + T); } } if (x0 === Infinity) return { x0: 0, y0: 0, x1: 30, y1: 25, empty: true }; return { x0, y0, x1, y1 }; }
    lot() { const bb = this.bbox(); const m = 30; const x0 = Math.floor((bb.x0 - m) / T) * T, y0 = Math.floor((bb.y0 - m) / T) * T; const x1 = Math.ceil((bb.x1 + m) / T) * T, y1 = Math.ceil((bb.y1 + m) / T) * T; return { x0: Math.min(x0, -30), y0: Math.min(y0, -30), x1: Math.max(x1, 90), y1: Math.max(y1, 80) }; }
    wallIndex(f = this.F) { const m = new Map(); for (const w of this.walls(f)) m.set(segKey(w.points[0], w.points[1]), w); return m; }
    findWall(f, id) { return (f.lines || []).find((l) => l.id === id); }
    snapshot() { return JSON.stringify({ floors: this.it.floors, build: this.it.build, W: this.it.W, H: this.it.H }); }
    checkpoint() { this.undoStack.push(this.snapshot()); if (this.undoStack.length > 150) this.undoStack.shift(); this.redoStack.length = 0; this.updateUndo(); }
    restore(s) { const o = JSON.parse(s); this.it.floors = o.floors; this.it.build = o.build; this.sel = null; if (!this.floorAt(this.active)) this.active = 0; this.rebuild(); this.refreshUi(); }
    undo() { if (!this.undoStack.length) return; this.redoStack.push(this.snapshot()); this.restore(this.undoStack.pop()); this.updateUndo(); }
    redo() { if (!this.redoStack.length) return; this.undoStack.push(this.snapshot()); this.restore(this.redoStack.pop()); this.updateUndo(); }
    changed() { this.dirty = true; this.rebuild(); this.refreshCost(); }
    // which side of a wall is outdoors? returns +1 (side A, the +n side), -1, or 0 if both sides are floored / both open
    outside(f, w) { const [a, b] = w.points; const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L; const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; const tA = this.tileAt(f, mx + nx * 1.5, my + ny * 1.5), tB = this.tileAt(f, mx - nx * 1.5, my - ny * 1.5); if (tA && !tB) return -1; if (tB && !tA) return 1; return 0; }
    tileAt(f, x, y) { return (f.tiles || {})[tkey(Math.floor(x / T), Math.floor(y / T))]; }

    // ---------- DOM ----------
    buildDom() {
      const ic = (n) => (MA.icon ? MA.icon.svg(n) : '');
      this.root.innerHTML = `
      <canvas class="ws-canvas"></canvas>
      <div class="ws-top">
        <div class="ws-brand"><span class="ws-brand-ico">${ic('hammer-nails')}</span><div><div class="ws-brand-t">Workshop</div><input class="ws-name" maxlength="60" spellcheck="false"></div></div>
        <div class="ws-modes"><button class="ws-mode on" data-m="build">${ic('hammer-nails')}<span>Build</span></button><button class="ws-mode" data-m="furnish" title="Furnish: furniture, characters and treasure">${ic('chest')}<span>Furnish</span></button></div>
        <div class="ws-sp"></div>
        <div class="ws-grp"><button class="ws-b" data-a="undo" title="Undo (Ctrl+Z)">↶</button><button class="ws-b" data-a="redo" title="Redo (Ctrl+Y)">↷</button></div>
        <div class="ws-grp ws-walls" title="Wall view (C)"><button class="ws-b" data-w="up" title="Walls up">${ic('stone-wall')}</button><button class="ws-b" data-w="cutaway" title="Cutaway: walls in front of rooms are lowered">${ic('broken-wall')}</button><button class="ws-b" data-w="down" title="Walls down">${ic('stone-block')}</button></div>
        <div class="ws-grp"><button class="ws-b" data-a="rotl" title="Rotate camera (Q or ,)">⟲</button><button class="ws-b" data-a="rotr" title="Rotate camera (E or .)">⟳</button><button class="ws-b" data-a="roofv" title="Show / hide the roof">${ic('house')}</button></div>
        <div class="ws-grp ws-level"><button class="ws-b" data-a="lvldn" title="Level down (Page Down)">▼</button><span class="ws-lvl"></span><button class="ws-b" data-a="lvlup" title="Level up (Page Up). Going above the top adds a new storey">▲</button></div>
        <div class="ws-grp"><button class="ws-b ws-cancel" data-a="cancel">Cancel</button><button class="ws-b ws-done" data-a="done">${ic('save')}<span>Done</span></button></div>
      </div>
      <div class="ws-cost" title="Rough cost to build, for your campaign's coffers"><span class="ws-coin">${ic('coins')}</span><span class="ws-cost-v">0 gp</span></div>
      <div class="ws-selcard hidden"></div>
      <div class="ws-help" title="Camera controls">Wheel zoom · Right-drag or WASD pan · Middle-drag tilt · Q / E rotate · PgUp / PgDn level</div>
      <div class="ws-tray">
        <div class="ws-tools">${TOOLS.map((t) => `<button class="ws-tool" data-t="${t.id}" title="${esc(t.name)}">${ic(t.icon)}<span>${esc(t.name)}</span></button>`).join('')}</div>
        <div class="ws-cat"><div class="ws-hint"></div><div class="ws-items"></div></div>
      </div>
      <div class="ws-toast hidden"></div>`;
      const $ = (s) => this.root.querySelector(s); this.$ = $;
      this.canvas = $('.ws-canvas'); const nm = $('.ws-name'); nm.value = this.b.name || (MA.BUILDINGS[this.b.type] || {}).name || 'New Building';
      nm.addEventListener('input', () => { this.newName = nm.value; });
      this.root.querySelectorAll('.ws-tool').forEach((el) => el.addEventListener('click', () => this.setTool(el.dataset.t)));
      this.root.querySelectorAll('.ws-mode').forEach((el) => el.addEventListener('click', () => this.setMode(el.dataset.m)));
      this.root.querySelectorAll('[data-w]').forEach((el) => el.addEventListener('click', () => { this.wallMode = el.dataset.w; this.rebuild(); this.refreshUi(); }));
      this.root.querySelectorAll('[data-a]').forEach((el) => el.addEventListener('click', () => this.action(el.dataset.a)));
      this.root.addEventListener('contextmenu', (e) => e.preventDefault());
      this.refreshUi(); this.renderCatalogue(); this.refreshCost();
    }
    toast(msg) { const t = this.$('.ws-toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(this._tt); this._tt = setTimeout(() => t.classList.add('hidden'), 2600); }
    action(a) {
      if (a === 'undo') this.undo(); else if (a === 'redo') this.redo();
      else if (a === 'rotl') this.cam.tyaw += Math.PI / 2; else if (a === 'rotr') this.cam.tyaw -= Math.PI / 2;
      else if (a === 'roofv') { this.showRoof = !this.showRoof; this.rebuild(); this.refreshUi(); }
      else if (a === 'lvlup') this.changeLevel(1); else if (a === 'lvldn') this.changeLevel(-1);
      else if (a === 'done') this.finish(true); else if (a === 'cancel') this.finish(false);
    }
    finish(ok) {
      if (!ok && this.undoStack.length && !window.confirm('Leave the Workshop without keeping your changes?')) return;
      const name = this.newName; this.dispose(); if (ok) this.opt.onDone(this.it, name); else this.opt.onCancel();
    }
    changeLevel(d) {
      const lv = this.levels(); const top = lv[lv.length - 1], bot = lv[0]; const next = this.active + d;
      if (!this.floorAt(next)) {
        if (next < -2 || next > 4) return this.toast(next < 0 ? 'Two cellar levels is the limit.' : 'Five storeys is as tall as the Workshop builds.');
        this.checkpoint(); const name = next < 0 ? (next === -1 ? 'Cellar' : 'Deep Cellar') : next === 1 ? 'Upper Floor' : 'Floor ' + (next + 1);
        const f = { id: uid('fl'), name, level: next, objects: [], lines: [], polys: [], tiles: {} };
        if (next > top || next < bot) { this.it.floors.push(f); this.toast((next < 0 ? 'Dug a new ' : 'Added a new storey: ') + name + '. Draw its walls and floors.'); }
      }
      this.active = next; this.sel = null; this.rebuild(); this.refreshUi();
    }
    setTool(t) { this.tool = t; this.drag = null; this.sel = null; this.clearGhost(); this.refreshUi(); this.renderCatalogue(); }
    refreshUi() {
      this.root.querySelectorAll('.ws-tool').forEach((el) => el.classList.toggle('on', el.dataset.t === this.tool));
      this.root.querySelectorAll('[data-w]').forEach((el) => el.classList.toggle('on', el.dataset.w === this.wallMode));
      const rv = this.root.querySelector('[data-a="roofv"]'); rv.classList.toggle('on', this.showRoof);
      const f = this.F; this.$('.ws-lvl').textContent = f ? (f.name || 'Level ' + f.level) : '';
      this.$('.ws-hint').textContent = this.mode === 'furnish' ? this.furHint() : (TOOLS.find((t) => t.id === this.tool) || {}).hint || '';
      this.$('.ws-help').textContent = this.mode === 'furnish' ? 'Wheel zoom · Right-drag or arrow keys pan · Middle-drag tilt · , / . rotate · W / E / R move, rotate, scale · PgUp / PgDn level' : 'Wheel zoom · Right-drag or WASD pan · Middle-drag tilt · Q / E rotate · PgUp / PgDn level';
      this.updateUndo(); this.renderSel();
    }
    updateUndo() { const u = this.root.querySelector('[data-a="undo"]'), r = this.root.querySelector('[data-a="redo"]'); if (u) u.disabled = !this.undoStack.length; if (r) r.disabled = !this.redoStack.length; }
    swatch(kind, id) { const c = MAT.canvas(kind, id); try { return c.toDataURL('image/jpeg', 0.7); } catch (e) { return ''; } }
    renderCatalogue() {
      const box = this.$('.ws-items'); box.innerHTML = ''; if (this.mode === 'furnish') { this.furCatalogue(box); return; } const add = (html, on, fn, title) => { const d = document.createElement('button'); d.className = 'ws-item' + (on ? ' on' : ''); d.innerHTML = html; if (title) d.title = title; d.addEventListener('click', fn); box.appendChild(d); return d; };
      const sw = (kind, id) => { const m = MAT.get(kind, id); return `<span class="ws-sw" style="background-image:url(${this.swatch(kind, id)})"></span><span class="ws-in">${esc(m.name)}</span><span class="ws-gp">${m.gp} gp</span>`; };
      const t = this.tool;
      if (t === 'wall') {
        add(`<span class="ws-big">╱</span><span class="ws-in">Wall line</span>`, !this.roomMode, () => { this.roomMode = false; this.renderCatalogue(); }, 'Drag to draw a run of wall');
        add(`<span class="ws-big">▢</span><span class="ws-in">Room</span>`, this.roomMode, () => { this.roomMode = true; this.renderCatalogue(); }, 'Drag a rectangle to build four walls at once (or hold Shift)');
        const lab = document.createElement('div'); lab.className = 'ws-lab'; lab.textContent = 'Outside face'; box.appendChild(lab);
        for (const id in MAT.WALLS) add(sw('wall', id), this.wallMat.out === id, () => { this.wallMat.out = id; this.renderCatalogue(); });
        const lab2 = document.createElement('div'); lab2.className = 'ws-lab'; lab2.textContent = 'Inside face'; box.appendChild(lab2);
        for (const id of ['plaster', 'timber', 'planks', 'fieldstone', 'ashlar', 'painted_blue', 'painted_ochre', 'tapestry']) add(sw('wall', id), this.wallMat.in === id, () => { this.wallMat.in = id; this.renderCatalogue(); });
      } else if (t === 'floor') { for (const id in MAT.FLOORS) add(sw('floor', id), this.floorMat === id, () => { this.floorMat = id; this.renderCatalogue(); }); }
      else if (t === 'paint') { for (const id in MAT.WALLS) add(sw('wall', id), this.paintMat === id, () => { this.paintMat = id; this.renderCatalogue(); }); }
      else if (t === 'opening') { for (const id in OPENINGS) { const o = OPENINGS[id]; add(`<span class="ws-sw ws-op">${this.openingIcon(id)}</span><span class="ws-in">${esc(o.name)}</span><span class="ws-gp">${o.gp} gp</span>`, this.openingId === id, () => { this.openingId = id; this.renderCatalogue(); }, o.desc); } }
      else if (t === 'stairs') { add(`<span class="ws-sw ws-op">${MA.icon ? MA.icon.svg('stairs') : ''}</span><span class="ws-in">Timber Staircase</span><span class="ws-gp">15 gp</span>`, true, () => {}); add(`<span class="ws-big">⟳</span><span class="ws-in">Rotate (R)</span>`, false, () => { this.stairRot = (this.stairRot + 1) % 4; this.toast('Stairs face ' + ['north', 'east', 'south', 'west'][this.stairRot]); }); }
      else if (t === 'roof') {
        const R = this.it.build.roof; const shapes = { gable: 'Gable', hip: 'Hipped', flat: 'Flat & Battlements', none: 'No Roof' };
        for (const s in shapes) add(`<span class="ws-big">${{ gable: '⌂', hip: '◭', flat: '▭', none: '∅' }[s]}</span><span class="ws-in">${shapes[s]}</span>`, R.style === s, () => { this.checkpoint(); R.style = s; this.showRoof = true; this.changed(); this.renderCatalogue(); this.refreshUi(); });
        const lab = document.createElement('div'); lab.className = 'ws-lab ws-row'; lab.innerHTML = `Roof pitch <input type="range" min="0.3" max="1.4" step="0.05" value="${R.pitch}">`; box.appendChild(lab);
        lab.querySelector('input').addEventListener('pointerdown', () => this.checkpoint()); lab.querySelector('input').addEventListener('input', (e) => { R.pitch = +e.target.value; this.showRoof = true; this.changed(); });
        for (const id in MAT.ROOFS) add(sw('roof', id), R.mat === id, () => { this.checkpoint(); R.mat = id; this.showRoof = true; this.changed(); this.renderCatalogue(); });
      } else if (t === 'demolish') { add(`<span class="ws-sw ws-op">${MA.icon ? MA.icon.svg('broken-wall') : ''}</span><span class="ws-in">Sledgehammer</span>`, true, () => {}); }
      else if (t === 'hand') { add(`<span class="ws-sw ws-op">${MA.icon ? MA.icon.svg('hand') : ''}</span><span class="ws-in">Select</span>`, true, () => {}); }
    }
    openingIcon(id) {
      const o = OPENINGS[id]; const w = o.w * 9, x = 30 - w / 2, y0 = 54 - o.y1 * 5.6, h = (o.y1 - o.y0) * 5.6;
      const fill = o.kind === 'door' ? (o.open ? 'none' : o.leaf || '#6b4423') : '#bcd8ee';
      return `<svg viewBox="0 0 60 60"><rect x="4" y="4" width="52" height="50" fill="#d9cba8" stroke="#4a3020" stroke-width="2"/><rect x="${x}" y="${y0}" width="${w}" height="${h}" fill="${fill}" stroke="#2a1a10" stroke-width="2"/>${o.shutters ? `<rect x="${x - 7}" y="${y0}" width="6" height="${h}" fill="#4f6a3a"/><rect x="${x + w + 1}" y="${y0}" width="6" height="${h}" fill="#4f6a3a"/>` : ''}${o.kind === 'window' ? `<line x1="30" y1="${y0}" x2="30" y2="${y0 + h}" stroke="#2a1a10" stroke-width="1.5"/>` : ''}${o.iron ? `<line x1="${x}" y1="${y0 + h * 0.3}" x2="${x + w}" y2="${y0 + h * 0.3}" stroke="#222" stroke-width="2"/><line x1="${x}" y1="${y0 + h * 0.7}" x2="${x + w}" y2="${y0 + h * 0.7}" stroke="#222" stroke-width="2"/>` : ''}</svg>`;
    }
    renderSel() {
      const card = this.$('.ws-selcard'); const s = this.sel; if (!s) { card.classList.add('hidden'); return; }
      const f = this.F; let html = '';
      if (s.type === 'wall') { const w = this.findWall(f, s.id); if (!w) { this.sel = null; card.classList.add('hidden'); return; } const L = Math.hypot(w.points[1][0] - w.points[0][0], w.points[1][1] - w.points[0][1]); html = `<h4>Wall</h4><p>${L.toFixed(1)} ft · ${esc(MAT.get('wall', w.mA).name)} / ${esc(MAT.get('wall', w.mB).name)}</p><button data-x="del">Demolish wall</button>`; }
      else if (s.type === 'open') { const o = f.objects.find((x) => x.id === s.id); if (!o) { this.sel = null; card.classList.add('hidden'); return; } const d = OPENINGS[o.style] || {}; html = `<h4>${esc(d.name || o.type)}</h4><p>${esc(d.desc || '')}</p>${o.type === 'door' ? '<button data-x="flip">Flip swing (F)</button>' : ''}<button data-x="del">Remove</button>`; }
      else if (s.type === 'obj') { const o = f.objects.find((x) => x.id === s.id); if (!o) { this.sel = null; card.classList.add('hidden'); return; } if (this.mode === 'furnish') { this.furSelCard(card, o); return; } const d = MA.FURNITURE[o.type] || {}; html = `<h4>${esc(o.name || d.name || o.type)}</h4><p>Switch to Furnish to move, turn or resize it.</p><button data-x="del">Remove</button>`; }
      card.innerHTML = html; card.classList.remove('hidden');
      card.querySelectorAll('[data-x]').forEach((el) => el.addEventListener('click', () => { if (el.dataset.x === 'del') this.deleteSel(); else this.flipSel(); }));
    }
    deleteSel() {
      const s = this.sel; if (!s) return; const f = this.F; this.checkpoint();
      if (s.type === 'wall') this.removeWalls(f, [s.id]); else { const o = f.objects.find((x) => x.id === s.id); if (o) this.removeObject(f, o); }
      this.sel = null; this.changed(); this.renderSel();
    }
    flipSel() { const s = this.sel; if (!s || s.type !== 'open') return; const o = this.F.objects.find((x) => x.id === s.id); if (!o) return; this.checkpoint(); o.flip = !o.flip; this.changed(); }
    refreshCost() {
      let gp = 0; for (const f of this.it.floors) { for (const w of this.walls(f)) { const L = Math.hypot(w.points[1][0] - w.points[0][0], w.points[1][1] - w.points[0][1]) / T; gp += L * (MAT.get('wall', w.mA).gp + MAT.get('wall', w.mB).gp + 1); } for (const k in f.tiles || {}) gp += MAT.get('floor', f.tiles[k]).gp + 0.5; for (const o of f.objects || []) { if (o.wall && OPENINGS[o.style]) gp += OPENINGS[o.style].gp; if (o.type === 'stairs_up') gp += 15; else if (o.kind === 'furniture' && !o.wall && WS.FURN_GP) gp += WS.FURN_GP[o.type] || 0; } }
      const R = this.it.build.roof; if (R.style !== 'none') for (const f of this.it.floors) { if (f.level < 0) continue; const up = this.floorAt(f.level + 1); gp += Object.keys(f.tiles || {}).filter((k) => !(up && up.tiles && up.tiles[k])).length * (MAT.get('roof', R.mat).gp + 1); }
      this.$('.ws-cost-v').textContent = Math.round(gp).toLocaleString() + ' gp';
    }

    // ---------- three.js ----------
    initThree() {
      const THREE = this.THREE; const R = this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, preserveDrawingBuffer: true });
      R.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.outputColorSpace = THREE.SRGBColorSpace;
      const S = this.scene = new THREE.Scene(); S.background = new THREE.Color('#9fc4d8'); S.fog = new THREE.Fog('#9fc4d8', 500, 1400);
      this.camera = new THREE.PerspectiveCamera(32, 1, 1, 3000);
      S.add(new THREE.HemisphereLight('#e8f0ff', '#5a4a30', 1.6));
      const sun = this.sun = new THREE.DirectionalLight('#fff1d6', 2.4); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.4; S.add(sun); S.add(sun.target);
      // grass ground
      const gc = document.createElement('canvas'); gc.width = gc.height = 256; const g = gc.getContext('2d'); g.fillStyle = '#6f8f45'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 9000; i++) { g.fillStyle = ['#5e7f3a', '#7fa050', '#86a85a', '#56722f', '#9ab866'][i % 5]; g.globalAlpha = 0.5; g.fillRect(Math.random() * 256, Math.random() * 256, 1.5, 3); } g.globalAlpha = 1;
      const gt = new THREE.CanvasTexture(gc); gt.wrapS = gt.wrapT = THREE.RepeatWrapping; gt.repeat.set(160, 160); gt.colorSpace = THREE.SRGBColorSpace; gt.anisotropy = 4;
      this.ground = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), new THREE.MeshLambertMaterial({ map: gt })); this.ground.rotation.x = -Math.PI / 2; this.ground.position.y = -0.9; this.ground.receiveShadow = true; S.add(this.ground);
      this.world = new THREE.Group(); S.add(this.world); this.ghost = new THREE.Group(); S.add(this.ghost); this.gridGroup = new THREE.Group(); S.add(this.gridGroup);
      this.ray = new THREE.Raycaster(); this.resize(); this._onResize = () => this.resize(); window.addEventListener('resize', this._onResize);
    }
    resize() { const w = this.root.clientWidth || window.innerWidth, h = this.root.clientHeight || window.innerHeight; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.needs = true; }
    span(k) { const [kind, id] = k.split(':'); if (kind === 'wall' || kind === 'floor' || kind === 'roof') return MAT.get(kind, id).span; return 8; }
    mat(k) {
      if (this.mats[k]) return this.mats[k]; const THREE = this.THREE; const [kind, id] = k.split(':'); let m;
      if (kind === 'wall' || kind === 'floor' || kind === 'roof') { const t = new THREE.CanvasTexture(MAT.canvas(kind, id)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; m = new THREE.MeshLambertMaterial({ map: t, side: THREE.DoubleSide }); }
      else if (kind === 'c') m = new THREE.MeshLambertMaterial({ color: id, side: THREE.DoubleSide });
      else if (kind === 'glass') m = new THREE.MeshLambertMaterial({ color: '#bcd8ee', transparent: true, opacity: 0.4, depthWrite: false });
      else if (kind === 'ghost') m = new THREE.MeshBasicMaterial({ color: id || '#7fe07f', transparent: true, opacity: 0.38, depthWrite: false });
      else m = new THREE.MeshLambertMaterial({ color: '#ff00ff' });
      this.mats[k] = m; return m;
    }
    flush(B, group, opts = {}) {
      const THREE = this.THREE;
      for (const [k, v] of B.b) { if (!v.idx.length) continue; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(v.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(v.uv, 2)); g.setIndex(v.idx); const m = new THREE.Mesh(g, this.mat(k)); const glass = k.startsWith('glass') || k.startsWith('ghost'); m.castShadow = !glass && !opts.noShadow; m.receiveShadow = !k.startsWith('ghost'); if (glass) m.renderOrder = 2; group.add(m); }
    }
    disposeGroup(g) { for (const c of g.children.slice()) { g.remove(c); if (c.geometry) c.geometry.dispose(); if (c.children && c.children.length) this.disposeGroup(c); } }
    // ---------- build the 3D model from the plan ----------
    rebuild() {
      this.disposeGroup(this.world); this.picks = []; this.selMesh = null; const lv = this.levels();
      const camDir = this.camFlat();
      for (const L of lv) {
        if (L > this.active) continue; if (this.active >= 0 && L < 0) continue; // cellars only show when you go down into them
        const f = this.floorAt(L); const B = new Buckets(); const base = L * LH; const isActive = L === this.active;
        this.buildFloor(B, f, base, L);
        const mode = isActive ? this.wallMode : 'up';
        for (const w of this.walls(f)) { const h = this.wallHeight(f, w, mode, camDir); this.buildWall(B, f, w, base, h); if (isActive) this.picks.push({ w, base, h }); }
        this.buildPosts(B, f, base, mode, camDir);
        if (this.showRoof && this.wallMode === 'up' && L >= 0) { const above = this.floorAt(L + 1); const keys = Object.keys(f.tiles || {}).filter((k) => !(above && L + 1 <= this.active && above.tiles && above.tiles[k])); if (keys.length) this.buildRoof(B, f, base + WALL_H, keys); }
        const g = new this.THREE.Group(); this.flush(B, g); this.furBuildObjects(g, f, base, isActive); this.world.add(g);
      }
      this.ground.visible = this.active >= 0; this.buildGrid(); this.needs = true; this._camKey = this.camKey(); if (this.placeGizmo) this.placeGizmo();
    }
    camFlat() { return [Math.sin(this.cam.yaw), Math.cos(this.cam.yaw)]; } // horizontal direction from target toward camera
    camKey() { const d = this.camFlat(); return Math.round(d[0] * 4) + ',' + Math.round(d[1] * 4); }
    wallHeight(f, w, mode, camDir) {
      if (mode === 'up') return WALL_H; if (mode === 'down') return CUT_H;
      // cutaway: lower a wall when it stands between the camera and a floored tile behind it
      const [a, b] = w.points; const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L; const dot = nx * camDir[0] + ny * camDir[1];
      if (Math.abs(dot) < 0.2) return WALL_H; if (dot < 0) { nx = -nx; ny = -ny; } const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      return this.tileAt(f, mx - nx * 1.5, my - ny * 1.5) ? CUT_H : WALL_H;
    }
    buildFloor(B, f, base, L) {
      const sp = (k) => this.span(k); const found = 'wall:fieldstone';
      for (const k in f.tiles || {}) {
        const [i, j] = k.split(',').map(Number); const m = 'floor:' + f.tiles[k]; const x = i * T + T / 2, z = j * T + T / 2;
        const has = (di, dj) => !!f.tiles[tkey(i + di, j + dj)];
        if (L === 0) B.box([x, -0.45, z], [1, 0], T / 2, 0.45, T / 2, { py: m, pu: has(1, 0) ? null : found, nu: has(-1, 0) ? null : found, pn: has(0, 1) ? null : found, nn: has(0, -1) ? null : found }, sp);
        else { const below = this.floorAt(L - 1); const under = L > 0 && below && below.tiles && below.tiles[k]; B.box([x, base - 0.5, z], [1, 0], T / 2, 0.5, T / 2, { py: m, ny: under ? null : 'c:#5a4632', pu: has(1, 0) ? null : 'c:#4a3a2a', nu: has(-1, 0) ? null : 'c:#4a3a2a', pn: has(0, 1) ? null : 'c:#4a3a2a', nn: has(0, -1) ? null : 'c:#4a3a2a' }, sp); }
      }
    }
    buildWall(B, f, w, base, h) {
      const [a, b] = w.points; const dx = b[0] - a[0], dz = b[1] - a[1]; const L = Math.hypot(dx, dz); if (L < 0.1) return; const u = [dx / L, dz / L]; const sp = (k) => this.span(k);
      const mA = 'wall:' + (w.mA || 'plaster'), mB = 'wall:' + (w.mB || 'plaster'); const cap = 'c:#6e6352';
      const at = (s, y0, y1, hn = THK / 2, m) => { if (y1 - y0 < 0.02 || s[1] - s[0] < 0.02) return; const c = (s[0] + s[1]) / 2; B.box([a[0] + u[0] * c, base + (y0 + y1) / 2, a[1] + u[1] * c], u, (s[1] - s[0]) / 2, (y1 - y0) / 2, hn, m || { pn: mA, nn: mB, py: cap, ny: null, pu: null, nu: null }, sp); };
      const op = (f.objects || []).find((o) => o.wall === w.id); const d = op && OPENINGS[op.style];
      if (!d) { at([0, L], 0, h); return; }
      const c = Math.min(Math.max(op.t != null ? op.t : L / 2, d.w / 2 + 0.2), L - d.w / 2 - 0.2), s0 = c - d.w / 2, s1 = c + d.w / 2;
      const capE = { pn: mA, nn: mB, py: cap, pu: cap, nu: cap };
      at([0, s0], 0, h, THK / 2, Object.assign({}, capE, { nu: null })); at([s1, L], 0, h, THK / 2, Object.assign({}, capE, { pu: null }));
      if (d.y0 > 0) at([s0, s1], 0, Math.min(h, d.y0), THK / 2, { pn: mA, nn: mB, py: cap });
      if (h > d.y1) at([s0, s1], d.y1, h, THK / 2, { pn: mA, nn: mB, py: cap, ny: cap });
      if (h > d.y0 + 0.3) this.buildOpening(B, f, w, op, d, a, u, c, base, h);
    }
    buildOpening(B, f, w, op, d, a, u, c, base, h) {
      const sp = (k) => this.span(k); const n = [-u[1], u[0]]; const P = (along, y, off = 0) => [a[0] + u[0] * along + n[0] * off, base + y, a[1] + u[1] * along + n[1] * off];
      const frame = d.kind === 'door' && d.open ? 'c:#9b948a' : 'c:#4a3020'; const top = Math.min(h, d.y1); const fw = 0.22;
      // frame
      B.box(P(c - d.w / 2 + fw / 2, (d.y0 + top) / 2), u, fw / 2, (top - d.y0) / 2, THK / 2 + 0.06, { pn: frame, nn: frame, pu: frame, nu: frame, py: frame }, sp);
      B.box(P(c + d.w / 2 - fw / 2, (d.y0 + top) / 2), u, fw / 2, (top - d.y0) / 2, THK / 2 + 0.06, { pn: frame, nn: frame, pu: frame, nu: frame, py: frame }, sp);
      if (h > d.y1) B.box(P(c, d.y1 - fw / 2), u, d.w / 2, fw / 2, THK / 2 + 0.08, { pn: frame, nn: frame, ny: frame, py: frame }, sp);
      if (d.kind === 'window') {
        if (d.y0 > 0) B.box(P(c, d.y0 + 0.08), u, d.w / 2 + 0.25, 0.1, THK / 2 + 0.25, { pn: 'c:#8a7a62', nn: 'c:#8a7a62', py: 'c:#9a8a72', pu: 'c:#8a7a62', nu: 'c:#8a7a62' }, sp);
        if (top - d.y0 > 0.4) { B.box(P(c, (d.y0 + top) / 2), u, d.w / 2 - fw, (top - d.y0) / 2 - 0.1, 0.03, { pn: 'glass', nn: 'glass' }, sp); B.box(P(c, (d.y0 + top) / 2), u, 0.05, (top - d.y0) / 2 - 0.1, 0.06, { pn: frame, nn: frame }, sp); if (d.w > 1.2) B.box(P(c, (d.y0 + top) / 2), u, d.w / 2 - fw, 0.05, 0.06, { pn: frame, nn: frame, py: frame }, sp); }
        if (d.shutters && top >= d.y1) { const side = this.outside(f, w) || 1; const off = side * (THK / 2 + 0.12); const sw = d.w / 2; for (const s of [-1, 1]) B.box(P(c + s * (d.w / 2 + sw / 2 + 0.05), (d.y0 + d.y1) / 2, off), u, sw / 2, (d.y1 - d.y0) / 2, 0.06, { pn: 'c:#4f6a3a', nn: 'c:#3f5a2a', pu: 'c:#3f5a2a', nu: 'c:#3f5a2a', py: 'c:#3f5a2a' }, sp); }
      } else if (!d.open && top > 1) {
        const leaf = 'c:' + (d.leaf || '#6b4423'); const lw = d.w - fw * 2; const lh = top - 0.05; const sideOut = this.outside(f, w) || 1; const swing = (op.flip ? -1 : 1) * sideOut * -1; // doors open inward
        if (d.double) { for (const s of [-1, 1]) { const hingeAlong = c + s * lw / 2; const ang = 0.5; const du = -s * Math.cos(ang), dn = swing * Math.sin(ang); const L2 = lw / 2; const ctr = [hingeAlong + du * L2 / 2, swing * 0 + dn * L2 / 2]; const uu = [u[0] * du + n[0] * dn, u[1] * du + n[1] * dn]; B.box(P(ctr[0], lh / 2, ctr[1]), uu, L2 / 2, lh / 2, 0.12, { pn: leaf, nn: leaf, pu: leaf, nu: leaf, py: leaf }, sp); } }
        else { const ang = 0.35; const du = Math.cos(ang), dn = swing * Math.sin(ang); const hinge = c - lw / 2; const uu = [u[0] * du + n[0] * dn, u[1] * du + n[1] * dn]; const cx = hinge + du * lw / 2, cn = dn * lw / 2; B.box(P(cx, lh / 2, cn), uu, lw / 2, lh / 2, 0.12, { pn: leaf, nn: leaf, pu: leaf, nu: leaf, py: leaf }, sp); if (d.iron) for (const y of [lh * 0.25, lh * 0.72]) B.box(P(cx, y, cn), uu, lw / 2 + 0.01, 0.12, 0.14, { pn: 'c:#26221e', nn: 'c:#26221e', py: 'c:#26221e' }, sp); }
        // threshold
        B.box(P(c, 0.05), u, d.w / 2, 0.06, THK / 2 + 0.15, { py: 'c:#7a7064', pn: 'c:#7a7064', nn: 'c:#7a7064' }, sp);
      } else if (d.open) { B.box(P(c, 0.04), u, d.w / 2, 0.05, THK / 2 + 0.1, { py: 'c:#9b948a' }, sp); }
    }
    buildPosts(B, f, base, mode, camDir) {
      const ends = new Map(); for (const w of this.walls(f)) { const h = this.wallHeight(f, w, mode, camDir); for (const p of w.points) { const k = key2(p[0], p[1]); const e = ends.get(k) || { p, h: 0, n: 0, m: w.mA }; e.h = Math.max(e.h, h); e.n++; ends.set(k, e); } }
      const sp = (k) => this.span(k); for (const e of ends.values()) { const m = 'wall:' + (e.m || 'plaster'); const s = THK / 2 + 0.06; B.box([e.p[0], base + e.h / 2 + 0.03, e.p[1]], [1, 0], s, e.h / 2 + 0.03, s, { pn: m, nn: m, pu: m, nu: m, py: 'c:#6e6352' }, sp); }
    }
    buildObjects(B, f, base, active) {
      const sp = (k) => this.span(k);
      for (const o of f.objects || []) {
        if (o.wall) continue; const def = MA.FURNITURE[o.type]; if (!def && o.kind === 'furniture') continue; const r = -(o.rot || 0); const u = [Math.cos(r), -Math.sin(r)];
        if (o.kind === 'npc' || o.kind === 'item') { if (!active) continue; const c = 'c:' + (o.kind === 'npc' ? '#2f5f8a' : '#c9a227'); B.box([o.x, base + 1.6, o.y], [1, 0], 0.6, 1.6, 0.6, { pn: c, nn: c, pu: c, nu: c, py: c }, sp); continue; }
        if (o.kind !== 'furniture') continue; if (o.type === 'door' || o.type === 'window') continue;
        if (o.type === 'stairs_up') { this.buildStairs(B, o, base, u); continue; }
        if (o.type === 'stairs_down') continue;
        const h = FURN_H[o.type] || 3; const c = 'c:' + (o.color || def.color || '#8b5e34'); const top = 'c:' + MA.util.shade(o.color || def.color || '#8b5e34', 0.12);
        B.box([o.x, base + h / 2, o.y], u, (o.w || def.w) / 2, h / 2, (o.h || def.h) / 2, { pn: c, nn: c, pu: c, nu: c, py: top }, sp);
      }
    }
    buildStairs(B, o, base, u) {
      const sp = (k) => this.span(k); const n = [-u[1], u[0]]; const w = o.w || 4, len = o.h || 10; const steps = 12; const rise = LH / steps; const run = len / steps; const m = 'c:#8a6440', side = 'c:#5a3e26';
      // the stairs climb towards -n (the object's "up" in plan) from the +n end
      for (let i = 0; i < steps; i++) { const along = len / 2 - run * (i + 0.5); const y = rise * (i + 1); const c = [o.x + n[0] * along, base + y / 2, o.y + n[1] * along]; B.box(c, u, w / 2, y / 2, run / 2, { py: m, pn: m, pu: side, nu: side }, sp); }
    }
    buildRoof(B, f, y0, keys) {
      const R = this.it.build.roof; if (!R || R.style === 'none') return; const m = 'roof:' + R.mat; const sp = (k) => this.span(k); const w0 = this.walls(f).find((w) => this.outside(f, w)); const gm = 'wall:' + (w0 ? (this.outside(f, w0) > 0 ? w0.mA : w0.mB) : 'plaster'); const ov = 1.2; const p = R.pitch;
      const slopeLen = Math.hypot(1, p);
      for (const r of WS.Plan.rects(keys)) {
        if (R.style === 'flat') {
          const cap = 'wall:darkstone'; B.box([r.x + r.w / 2, y0 + 0.35, r.y + r.h / 2], [1, 0], r.w / 2 + 0.3, 0.35, r.h / 2 + 0.3, { py: 'c:#6a6258', pu: cap, nu: cap, pn: cap, nn: cap }, sp);
          for (const [ax, az, hu, uu] of [[r.x + r.w / 2, r.y, r.w / 2, [1, 0]], [r.x + r.w / 2, r.y + r.h, r.w / 2, [1, 0]], [r.x, r.y + r.h / 2, r.h / 2, [0, 1]], [r.x + r.w, r.y + r.h / 2, r.h / 2, [0, 1]]]) {
            B.box([ax, y0 + 1.2, az], uu, hu + 0.3, 0.6, 0.3, { pn: cap, nn: cap, py: cap, pu: cap, nu: cap }, sp);
            for (let s = -hu + 1; s <= hu - 0.9; s += 2.6) B.box([ax + uu[0] * s, y0 + 2.2, az + uu[1] * s], uu, 0.65, 0.45, 0.3, { pn: cap, nn: cap, py: cap, pu: cap, nu: cap }, sp);
          }
          continue;
        }
        // local frame: "a" runs along the ridge, "b" across it
        const alongX = r.w >= r.h; const A0 = alongX ? r.x : r.y, A1 = alongX ? r.x + r.w : r.y + r.h, B0 = alongX ? r.y : r.x, B1 = alongX ? r.y + r.h : r.x + r.w;
        const P = (a, y, b) => (alongX ? [a, y, b] : [b, y, a]); const half = (B1 - B0) / 2; const bc = (B0 + B1) / 2; const yr = y0 + half * p; const ye = y0 - ov * p;
        const hip = R.style === 'hip' ? Math.min(half, (A1 - A0) / 2) : 0; const ra0 = A0 + hip, ra1 = A1 - hip; const oa = hip ? ov : ov * 0.6;
        const uvS = (q) => [alongX ? q[0] : q[2], (q[1] - ye) * slopeLen / p];
        const uvG = (q) => [alongX ? q[2] : q[0], q[1]];
        const e0 = hip ? 0 : oa;
        B.quad(m, [P(A0 - oa, ye, B0 - ov), P(A1 + oa, ye, B0 - ov), P(ra1 + e0, yr, bc), P(ra0 - e0, yr, bc)], uvS, sp(m));
        B.quad(m, [P(A1 + oa, ye, B1 + ov), P(A0 - oa, ye, B1 + ov), P(ra0 - e0, yr, bc), P(ra1 + e0, yr, bc)], uvS, sp(m));
        if (hip) {
          const uvH = (q) => [alongX ? q[2] : q[0], (q[1] - ye) * slopeLen / p];
          B.tri(m, [P(A1 + ov, ye, B0 - ov), P(A1 + ov, ye, B1 + ov), P(ra1, yr, bc)], uvH, sp(m)); B.tri(m, [P(A0 - ov, ye, B1 + ov), P(A0 - ov, ye, B0 - ov), P(ra0, yr, bc)], uvH, sp(m));
        } else {
          for (const a of [A0, A1]) B.tri(gm, [P(a, y0, B0), P(a, y0, B1), P(a, yr, bc)], uvG, sp(gm));
        }
        const rl = Math.max(0.2, (ra1 - ra0) / 2 + e0); B.box(P((ra0 + ra1) / 2, yr + 0.05, bc), alongX ? [1, 0] : [0, 1], rl, 0.2, 0.32, { py: 'c:#4a3a2a', pn: 'c:#4a3a2a', nn: 'c:#4a3a2a', pu: 'c:#4a3a2a', nu: 'c:#4a3a2a' }, sp);
      }
    }
    buildGrid() {
      const THREE = this.THREE; this.disposeGroup(this.gridGroup); const lot = this.lot(); this._lot = lot; const y = this.active * LH + (this.active === 0 ? 0.04 : 0.04); const pts = [];
      for (let x = lot.x0; x <= lot.x1; x += T) pts.push(x, y, lot.y0, x, y, lot.y1); for (let z = lot.y0; z <= lot.y1; z += T) pts.push(lot.x0, y, z, lot.x1, y, z);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const ln = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#fff6dc', transparent: true, opacity: 0.32, depthWrite: false })); ln.renderOrder = 3; this.gridGroup.add(ln);
      // lot border
      const bp = [lot.x0, y, lot.y0, lot.x1, y, lot.y0, lot.x1, y, lot.y0, lot.x1, y, lot.y1, lot.x1, y, lot.y1, lot.x0, y, lot.y1, lot.x0, y, lot.y1, lot.x0, y, lot.y0]; const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); this.gridGroup.add(new THREE.LineSegments(g2, new THREE.LineBasicMaterial({ color: '#e8c766' })));
    }
    // ---------- ghost previews ----------
    clearGhost() { this.disposeGroup(this.ghost); this.needs = true; }
    ghostBox(c, u, hu, hy, hn, color) { const B = new Buckets(); const k = 'ghost:' + color; B.box(c, u, hu, hy, hn, { pn: k, nn: k, pu: k, nu: k, py: k, ny: k }, () => 8); this.flush(B, this.ghost, { noShadow: true }); }
    ghostSegs(segs, color) { const base = this.active * LH; for (const [a, b] of segs) { const dx = b[0] - a[0], dz = b[1] - a[1]; const L = Math.hypot(dx, dz); if (L < 0.1) continue; this.ghostBox([(a[0] + b[0]) / 2, base + WALL_H / 2, (a[1] + b[1]) / 2], [dx / L, dz / L], L / 2 + THK / 2, WALL_H / 2, THK / 2 + 0.05, color); } }
    ghostTiles(tiles, color) { const base = this.active * LH; for (const [i, j] of tiles) this.ghostBox([i * T + T / 2, base + 0.12, j * T + T / 2], [1, 0], T / 2 - 0.1, 0.1, T / 2 - 0.1, color); }

    // ---------- picking ----------
    rayFrom(e) { const r = this.canvas.getBoundingClientRect(); const v = new this.THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); this.ray.setFromCamera(v, this.camera); return this.ray.ray; }
    groundPt(e, y = this.active * LH) { const ray = this.rayFrom(e); const d = ray.direction, o = ray.origin; if (Math.abs(d.y) < 1e-4) return null; const t = (y - o.y) / d.y; if (t < 0) return null; return [o.x + d.x * t, o.z + d.z * t]; }
    snapCorner(p) { return [Math.round(p[0] / T) * T, Math.round(p[1] / T) * T]; }
    pickWall(e) {
      const ray = this.rayFrom(e); const o = ray.origin, d = ray.direction; let best = null;
      for (const pk of this.picks || []) {
        const [a, b] = pk.w.points; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.1) continue; const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L; const nx = -uz, nz = ux;
        const den = d.x * nx + d.z * nz; if (Math.abs(den) < 1e-5) continue; const t = ((a[0] - o.x) * nx + (a[1] - o.z) * nz) / den; if (t < 0) continue;
        const px = o.x + d.x * t, py = o.y + d.y * t, pz = o.z + d.z * t; const s = (px - a[0]) * ux + (pz - a[1]) * uz; const hh = Math.max(pk.h, 2.5);
        if (s < -0.2 || s > L + 0.2 || py < pk.base - 0.2 || py > pk.base + hh + 0.2) continue; if (!best || t < best.t) best = { t, w: pk.w, s, side: ((o.x - a[0]) * nx + (o.z - a[1]) * nz) > 0 ? 1 : -1 };
      }
      if (best) return best;
      // fall back to the floor: near the wall's foot
      const g = this.groundPt(e); if (!g) return null; let bd = 1.6, bw = null;
      for (const pk of this.picks || []) { const [a, b] = pk.w.points; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L; const s = Math.max(0, Math.min(L, (g[0] - a[0]) * ux + (g[1] - a[1]) * uz)); const qx = a[0] + ux * s, qz = a[1] + uz * s; const dd = Math.hypot(g[0] - qx, g[1] - qz); if (dd < bd) { bd = dd; const sd = ((g[0] - a[0]) * -uz + (g[1] - a[1]) * ux) > 0 ? 1 : -1; bw = { w: pk.w, s, side: sd, t: 0 }; } }
      return bw;
    }
    pickObject(e) { return this.furPick(e); }
    // ---------- edits ----------
    segsBetween(a, b) {
      // a run of one-tile wall pieces from corner a to corner b, constrained to the 8 directions
      let dx = b[0] - a[0], dy = b[1] - a[1]; const ax = Math.abs(dx), ay = Math.abs(dy);
      if (ax > ay * 2) dy = 0; else if (ay > ax * 2) dx = 0; else { const m = Math.round(Math.max(ax, ay) / T) * T; dx = Math.sign(dx) * m; dy = Math.sign(dy) * m; }
      const n = Math.round(Math.max(Math.abs(dx), Math.abs(dy)) / T); const sx = Math.sign(dx) * T, sy = Math.sign(dy) * T; const out = [];
      for (let i = 0; i < n; i++) out.push([[a[0] + sx * i, a[1] + sy * i], [a[0] + sx * (i + 1), a[1] + sy * (i + 1)]]); return out;
    }
    roomSegs(a, b) { const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]); if (x1 - x0 < T || y1 - y0 < T) return []; return [].concat(this.segsBetween([x0, y0], [x1, y0]), this.segsBetween([x1, y0], [x1, y1]), this.segsBetween([x1, y1], [x0, y1]), this.segsBetween([x0, y1], [x0, y0])); }
    addWalls(f, segs, room) {
      const idx = this.wallIndex(f); let n = 0; const tilesInside = room ? this.rectTiles(segs) : null;
      for (const [a, b] of segs) {
        const k = segKey(a, b); if (idx.has(k)) continue; const w = { id: uid('ln'), kind: 'iwall', points: [a.slice(), b.slice()], width: 0.9, closed: false, name: '', mA: this.wallMat.in, mB: this.wallMat.in }; f.lines.push(w); idx.set(k, w); n++;
        // pick inside/outside faces from the floor plan (or from the room being drawn)
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]); const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L; const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
        const inA = tilesInside ? tilesInside.has(tkey(Math.floor((mx + nx * 1.5) / T), Math.floor((my + ny * 1.5) / T))) : !!this.tileAt(f, mx + nx * 1.5, my + ny * 1.5);
        const inB = tilesInside ? tilesInside.has(tkey(Math.floor((mx - nx * 1.5) / T), Math.floor((my - ny * 1.5) / T))) : !!this.tileAt(f, mx - nx * 1.5, my - ny * 1.5);
        if (inA && !inB) w.mB = this.wallMat.out; else if (inB && !inA) w.mA = this.wallMat.out; else if (!inA && !inB) { w.mA = this.wallMat.out; w.mB = this.wallMat.out; }
      }
      return n;
    }
    rectTiles(segs) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const s of segs) for (const p of s) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); } const set = new Set(); for (let i = x0 / T; i < x1 / T; i++) for (let j = y0 / T; j < y1 / T; j++) set.add(tkey(i, j)); return set; }
    removeWalls(f, ids) { const set = new Set(ids); f.lines = f.lines.filter((l) => !set.has(l.id)); f.objects = f.objects.filter((o) => !(o.wall && set.has(o.wall))); }
    removeSegs(f, segs) { const idx = this.wallIndex(f); const ids = []; for (const [a, b] of segs) { const w = idx.get(segKey(a, b)); if (w) ids.push(w.id); } if (ids.length) this.removeWalls(f, ids); return ids.length; }
    // tiles reachable from (i,j) without crossing an axis wall; null if the area leaks out of the lot
    room(f, i, j) {
      const idx = this.wallIndex(f); const lot = this._lot || this.lot(); const I0 = lot.x0 / T, I1 = lot.x1 / T, J0 = lot.y0 / T, J1 = lot.y1 / T;
      const blocked = (i1, j1, i2, j2) => { if (i2 !== i1) { const x = Math.max(i1, i2) * T; return idx.has(segKey([x, j1 * T], [x, j1 * T + T])); } const y = Math.max(j1, j2) * T; return idx.has(segKey([i1 * T, y], [i1 * T + T, y])); };
      // diagonal walls block too: a tile cut by a diagonal through it counts as a barrier between the two halves' neighbours
      const diagIn = (i, j) => idx.has(segKey([i * T, j * T], [i * T + T, j * T + T])) || idx.has(segKey([i * T + T, j * T], [i * T, j * T + T]));
      const seen = new Set([tkey(i, j)]); const q = [[i, j]]; let leak = false;
      while (q.length) { const [a, b] = q.pop(); if (seen.size > 4000) { leak = true; break; } for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const na = a + da, nb = b + db; if (na < I0 || nb < J0 || na >= I1 || nb >= J1) { if (!blocked(a, b, na, nb)) leak = true; continue; } const k = tkey(na, nb); if (seen.has(k) || blocked(a, b, na, nb) || diagIn(a, b) && diagIn(na, nb)) continue; seen.add(k); q.push([na, nb]); } }
      return leak ? null : seen;
    }
    paintSide(f, w, side, mat) { if (side > 0) w.mA = mat; else w.mB = mat; }
    paintRoom(f, w, side) {
      const [a, b] = w.points; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L; const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      const t = [Math.floor((mx + nx * side * 1.5) / T), Math.floor((my + ny * side * 1.5) / T)]; const rm = this.room(f, t[0], t[1]); if (!rm) { this.paintSide(f, w, side, this.paintMat); return 1; }
      let n = 0; for (const v of this.walls(f)) { const [p, q] = v.points; const l = Math.hypot(q[0] - p[0], q[1] - p[1]); const vx = -(q[1] - p[1]) / l, vy = (q[0] - p[0]) / l; const cx = (p[0] + q[0]) / 2, cy = (p[1] + q[1]) / 2; for (const s of [1, -1]) if (rm.has(tkey(Math.floor((cx + vx * s * 1.5) / T), Math.floor((cy + vy * s * 1.5) / T)))) { this.paintSide(f, v, s, this.paintMat); n++; } } return n;
    }
    tilesRect(a, b) { const out = []; for (let i = Math.min(a[0], b[0]); i <= Math.max(a[0], b[0]); i++) for (let j = Math.min(a[1], b[1]); j <= Math.max(a[1], b[1]); j++) out.push([i, j]); return out; }
    placeOpening(f, hit) {
      const d = OPENINGS[this.openingId]; const w = hit.w; const L = Math.hypot(w.points[1][0] - w.points[0][0], w.points[1][1] - w.points[0][1]); if (L < d.w + 0.4) return this.toast('That wall is too short for a ' + d.name.toLowerCase() + '.');
      this.checkpoint(); f.objects = f.objects.filter((o) => o.wall !== w.id);
      const fdef = MA.FURNITURE[d.kind] || { w: 4, h: 1.2 }; const o = { id: uid('ob'), kind: 'furniture', type: d.kind, style: this.openingId, wall: w.id, t: L / 2, x: 0, y: 0, w: d.w, h: fdef.h, rot: 0, color: '', name: '', notes: '' };
      WS.Plan.placeOnWall(o, w); f.objects.push(o); this.changed();
    }
    placeStairs(f, g) {
      const i = Math.floor(g[0] / T), j = Math.floor(g[1] / T); const rot = this.stairRot * Math.PI / 2; const vertical = this.stairRot % 2 === 0;
      const x = vertical ? i * T + T / 2 : i * T + T, y = vertical ? j * T + T : j * T + T / 2; this.checkpoint();
      const def = MA.FURNITURE.stairs_up; const o = { id: uid('ob'), kind: 'furniture', type: 'stairs_up', x, y, w: def.w, h: def.h, rot, color: '', name: '', notes: '' }; f.objects.push(o);
      let up = this.floorAt(this.active + 1); if (!up && this.active + 1 <= 4) { const nm = this.active + 1 === 0 ? 'Ground Floor' : this.active + 1 === 1 ? 'Upper Floor' : 'Floor ' + (this.active + 2); up = { id: uid('fl'), name: nm, level: this.active + 1, objects: [], lines: [], polys: [], tiles: {} }; this.it.floors.push(up); this.toast('Stairs built. A new storey, ' + nm + ', is waiting above (Page Up).'); }
      if (up) up.objects.push({ id: uid('ob'), kind: 'furniture', type: 'stairs_down', x, y, w: def.w, h: def.h, rot, color: '', name: '', notes: '', link: o.id });
      this.changed();
    }
    // ---------- input ----------
    bind() {
      const c = this.canvas; this._h = {};
      const on = (el, ev, fn, o) => { el.addEventListener(ev, fn, o); (this._h[ev] = this._h[ev] || []).push([el, fn, o]); };
      on(c, 'pointerdown', (e) => this.down(e)); on(window, 'pointermove', (e) => this.move(e)); on(window, 'pointerup', (e) => this.up(e));
      on(c, 'wheel', (e) => { e.preventDefault(); this.cam.dist = Math.min(600, Math.max(18, this.cam.dist * Math.pow(1.0015, e.deltaY))); this.needs = true; }, { passive: false });
      on(window, 'keydown', (e) => this.key(e, true), true); on(window, 'keyup', (e) => this.key(e, false), true);
      on(window, 'blur', () => { this.keys = {}; });
    }
    unbind() { for (const ev in this._h) for (const [el, fn, o] of this._h[ev]) el.removeEventListener(ev, fn, o); window.removeEventListener('resize', this._onResize); }
    key(e, down) {
      const tgt = e.target; const typing = tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA') && tgt.type !== 'range';
      e.stopImmediatePropagation(); if (typing) { if (down && e.key === 'Escape') tgt.blur(); return; }
      const k = e.key.toLowerCase(); this.keys[k] = down; this.shift = e.shiftKey; this.ctrl = e.ctrlKey || e.metaKey;
      if (!down) return; if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'pageup', 'pagedown', ' '].includes(k) || (this.ctrl && ['z', 'y', 's'].includes(k))) e.preventDefault();
      if (this.ctrl && k === 'z') { if (e.shiftKey) this.redo(); else this.undo(); return; } if (this.ctrl && k === 'y') { this.redo(); return; } if (this.ctrl && k === 's') { this.finish(true); return; }
      if (this.mode === 'furnish' && this.furKey(e, k)) return;
      if (k === 'q' || k === ',') this.cam.tyaw += Math.PI / 2; else if (k === 'e' || k === '.') this.cam.tyaw -= Math.PI / 2;
      else if (k === 'pageup') this.changeLevel(1); else if (k === 'pagedown') this.changeLevel(-1);
      else if (k === 'c') { this.wallMode = { up: 'cutaway', cutaway: 'down', down: 'up' }[this.wallMode]; this.rebuild(); this.refreshUi(); }
      else if (k === 'escape') { if (this.drag) { this.drag = null; this.clearGhost(); } else if (this.sel) { this.sel = null; this.renderSel(); } else this.setTool('hand'); }
      else if (k === 'delete' || k === 'backspace') this.deleteSel();
      else if (k === 'f') this.flipSel();
      else if (k === 'r' && this.tool === 'stairs') { this.stairRot = (this.stairRot + 1) % 4; this.hoverAt(this._lastMove); }
    }
    down(e) {
      if (this.disposed) return; this.canvas.setPointerCapture && this.canvas.setPointerCapture(e.pointerId); this.shift = e.shiftKey; this.ctrl = e.ctrlKey || e.metaKey;
      if (this.mode === 'furnish') { if (e.button === 1) { e.preventDefault(); this.orbit = { x: e.clientX, y: e.clientY, yaw: this.cam.tyaw, pitch: this.cam.pitch }; return; } if (this.furDown(e)) return; if (e.button === 2) this.pan = { x: e.clientX, y: e.clientY, cx: this.cam.x, cz: this.cam.z }; return; }
      if (e.button === 2 || (e.button === 0 && this.tool === 'hand' && !this.pickWall(e) && !this.pickObject(e))) { this.pan = { x: e.clientX, y: e.clientY, cx: this.cam.x, cz: this.cam.z }; return; }
      if (e.button === 1) { e.preventDefault(); this.orbit = { x: e.clientX, y: e.clientY, yaw: this.cam.tyaw, pitch: this.cam.pitch }; return; }
      if (e.button !== 0) return; const f = this.F; const t = this.tool;
      if (t === 'wall') { const g = this.groundPt(e); if (!g) return; const a = this.snapCorner(g); this.drag = { kind: 'wall', a, b: a, room: this.roomMode || e.shiftKey, erase: this.ctrl }; this.hoverAt(e); }
      else if (t === 'floor') { const g = this.groundPt(e); if (!g) return; const tt = [Math.floor(g[0] / T), Math.floor(g[1] / T)];
        if (e.shiftKey && !this.ctrl) { const rm = this.room(f, tt[0], tt[1]); if (!rm) return this.toast('That space is not closed in by walls. Build all four walls first, or drag to lay tiles.'); this.checkpoint(); f.tiles = f.tiles || {}; for (const k of rm) f.tiles[k] = this.floorMat; this.changed(); return; }
        this.drag = { kind: 'floor', a: tt, b: tt, erase: this.ctrl }; this.hoverAt(e); }
      else if (t === 'paint') { const h = this.pickWall(e); if (!h) return; this.checkpoint(); if (e.shiftKey) { const n = this.paintRoom(f, h.w, h.side); this.toast('Painted ' + n + ' wall faces.'); } else this.paintSide(f, h.w, h.side, this.paintMat); this.drag = { kind: 'paint', done: new Set([h.w.id + h.side]) }; this.changed(); }
      else if (t === 'opening') { const h = this.pickWall(e); if (h) this.placeOpening(f, h); }
      else if (t === 'stairs') { const g = this.groundPt(e); if (g) this.placeStairs(f, g); }
      else if (t === 'demolish') {
        if (this.ctrl) { const g = this.groundPt(e); if (!g) return; const tt = [Math.floor(g[0] / T), Math.floor(g[1] / T)]; this.drag = { kind: 'floor', a: tt, b: tt, erase: true }; return; }
        const h = this.pickWall(e); const ob = this.pickObject(e); this.checkpoint();
        if (h) { const op = f.objects.find((o) => o.wall === h.w.id); if (op) f.objects = f.objects.filter((o) => o !== op); else { this.removeWalls(f, [h.w.id]); } this.drag = { kind: 'demolish' }; this.changed(); }
        else if (ob) { this.removeObject(f, ob); this.changed(); }
        else { const g = this.groundPt(e); if (g) { const a = this.snapCorner(g); this.drag = { kind: 'wall', a, b: a, erase: true }; } }
      } else if (t === 'hand') {
        const h = this.pickWall(e); if (h) { const op = f.objects.find((o) => o.wall === h.w.id); this.sel = op ? { type: 'open', id: op.id } : { type: 'wall', id: h.w.id }; } else { const ob = this.pickObject(e); this.sel = ob ? { type: 'obj', id: ob.id } : null; }
        this.renderSel(); this.hoverAt(e);
      }
    }
    removeObject(f, ob) { f.objects = f.objects.filter((o) => o !== ob); if (ob.type === 'stairs_up') { const up = this.floorAt(this.active + 1); if (up) up.objects = up.objects.filter((o) => !(o.type === 'stairs_down' && (o.link === ob.id || (Math.abs(o.x - ob.x) < 0.5 && Math.abs(o.y - ob.y) < 0.5)))); } }
    move(e) {
      if (this.disposed) return; this._lastMove = e; this.shift = e.shiftKey; this.ctrl = e.ctrlKey || e.metaKey;
      if (this.pan) { const k = this.cam.dist / 900; const dx = (e.clientX - this.pan.x) * k, dy = (e.clientY - this.pan.y) * k; const s = Math.sin(this.cam.yaw), c = Math.cos(this.cam.yaw); this.cam.x = this.pan.cx - (dx * c - dy * s) * 1.6; this.cam.z = this.pan.cz - (-dx * s - dy * c) * 1.6; this.needs = true; return; }
      if (this.orbit) { this.cam.tyaw = this.orbit.yaw - (e.clientX - this.orbit.x) * 0.006; this.cam.pitch = Math.min(1.45, Math.max(0.25, this.orbit.pitch + (e.clientY - this.orbit.y) * 0.004)); this.needs = true; return; }
      if (this.mode === 'furnish') { if (e.target === this.canvas || this.gzDrag) this.furMove(e); return; }
      if (e.target !== this.canvas && !this.drag) return;
      const f = this.F; const d = this.drag;
      if (d && d.kind === 'wall') { const g = this.groundPt(e); if (g) d.b = this.snapCorner(g); d.room = d.room || e.shiftKey; }
      else if (d && d.kind === 'floor') { const g = this.groundPt(e); if (g) d.b = [Math.floor(g[0] / T), Math.floor(g[1] / T)]; }
      else if (d && d.kind === 'paint') { const h = this.pickWall(e); if (h && !d.done.has(h.w.id + h.side)) { d.done.add(h.w.id + h.side); this.paintSide(f, h.w, h.side, this.paintMat); this.changed(); } }
      else if (d && d.kind === 'demolish') { const h = this.pickWall(e); if (h) { const op = f.objects.find((o) => o.wall === h.w.id); if (op) f.objects = f.objects.filter((o) => o !== op); else this.removeWalls(f, [h.w.id]); this.changed(); } }
      this.hoverAt(e);
    }
    up(e) {
      if (this.pan) { this.pan = null; return; } if (this.orbit) { this.orbit = null; return; } if (this.mode === 'furnish') { this.furUp(e); return; } const d = this.drag; if (!d) return; this.drag = null; const f = this.F;
      if (d.kind === 'wall') {
        const segs = d.room && !d.erase ? this.roomSegs(d.a, d.b) : this.segsBetween(d.a, d.b);
        if (segs.length) { this.checkpoint(); const n = d.erase ? this.removeSegs(f, segs) : this.addWalls(f, segs, d.room); if (!n) this.undoStack.pop(); else this.changed(); }
      } else if (d.kind === 'floor') { this.checkpoint(); f.tiles = f.tiles || {}; for (const [i, j] of this.tilesRect(d.a, d.b)) { if (d.erase) delete f.tiles[tkey(i, j)]; else f.tiles[tkey(i, j)] = this.floorMat; } this.changed(); }
      this.updateUndo(); this.hoverAt(e);
    }
    hoverAt(e) {
      if (!e) return; this.clearGhost(); const t = this.tool; const d = this.drag; const f = this.F; const base = this.active * LH;
      if (t === 'wall' || (t === 'demolish' && d && d.kind === 'wall')) {
        if (d && d.kind === 'wall') { const segs = d.room && !d.erase ? this.roomSegs(d.a, d.b) : this.segsBetween(d.a, d.b); this.ghostSegs(segs, d.erase ? '#ff5a4a' : '#8fe08f'); const L = segs.length; this.status(L ? (d.room && !d.erase ? `Room ${Math.abs(d.b[0] - d.a[0])} × ${Math.abs(d.b[1] - d.a[1])} ft` : `${L} wall section${L > 1 ? 's' : ''} · ${Math.round(L * T)} ft`) : ''); }
        else { const g = this.groundPt(e); if (g) { const p = this.snapCorner(g); this.ghostBox([p[0], base + WALL_H / 2, p[1]], [1, 0], 0.5, WALL_H / 2, 0.5, this.ctrl ? '#ff5a4a' : '#8fe08f'); } this.status(''); }
      } else if (t === 'floor' || (t === 'demolish' && d && d.kind === 'floor')) {
        if (d && d.kind === 'floor') { const tl = this.tilesRect(d.a, d.b); this.ghostTiles(tl, d.erase ? '#ff5a4a' : '#8fe08f'); this.status(`${tl.length} tile${tl.length > 1 ? 's' : ''} · ${tl.length * 25} sq ft`); }
        else { const g = this.groundPt(e); if (g) this.ghostTiles([[Math.floor(g[0] / T), Math.floor(g[1] / T)]], this.ctrl ? '#ff5a4a' : '#8fe08f'); }
      } else if (t === 'opening' || t === 'paint' || t === 'demolish' || t === 'hand') {
        const h = this.pickWall(e); if (h) { const [a, b] = h.w.points; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; const n = [-u[1], u[0]]; const pk = (this.picks || []).find((p) => p.w === h.w); const hh = pk ? pk.h : WALL_H;
          if (t === 'opening') { const od = OPENINGS[this.openingId]; const ok = L >= od.w + 0.4; this.ghostBox([(a[0] + b[0]) / 2, base + (od.y0 + od.y1) / 2, (a[1] + b[1]) / 2], u, od.w / 2, (od.y1 - od.y0) / 2, THK / 2 + 0.12, ok ? '#8fe08f' : '#ff5a4a'); }
          else if (t === 'paint') { const off = h.side * (THK / 2 + 0.05); this.ghostBox([(a[0] + b[0]) / 2 + n[0] * off, base + hh / 2, (a[1] + b[1]) / 2 + n[1] * off], u, L / 2, hh / 2, 0.04, MAT.get('wall', this.paintMat).color); }
          else this.ghostBox([(a[0] + b[0]) / 2, base + hh / 2, (a[1] + b[1]) / 2], u, L / 2 + 0.05, hh / 2 + 0.05, THK / 2 + 0.08, t === 'demolish' ? '#ff5a4a' : '#ffe08a');
        } else if (t === 'demolish' || t === 'hand') { const ob = this.pickObject(e); if (ob) this.ghostBox([ob.x, base + 1.5, ob.y], [1, 0], (ob.w || 2) / 2 + 0.2, 1.6, (ob.h || 2) / 2 + 0.2, t === 'demolish' ? '#ff5a4a' : '#ffe08a'); }
      } else if (t === 'stairs') { const g = this.groundPt(e); if (g) { const i = Math.floor(g[0] / T), j = Math.floor(g[1] / T); const v = this.stairRot % 2 === 0; this.ghostBox([v ? i * T + T / 2 : i * T + T, base + LH / 2, v ? j * T + T : j * T + T / 2], v ? [1, 0] : [0, 1], 2, LH / 2, 5, '#8fe08f'); } }
      this.needs = true; void f;
    }
    status(s) { const el = this.$('.ws-hint'); if (s) el.textContent = s; else el.textContent = (TOOLS.find((t) => t.id === this.tool) || {}).hint || ''; }
    // ---------- loop ----------
    loop() {
      if (this.disposed) return; this.raf = requestAnimationFrame(() => this.loop());
      const now = performance.now(); const dt = Math.min(0.05, (now - (this._t || now)) / 1000); this._t = now; const c = this.cam;
      const sp = c.dist * 1.1 * dt; const s = Math.sin(c.yaw), co = Math.cos(c.yaw); let mx = 0, mz = 0; const K = this.keys;
      const wasd = this.mode !== 'furnish'; if ((wasd && K.w) || K.arrowup) mz -= 1; if ((wasd && K.s) || K.arrowdown) mz += 1; if ((wasd && K.a) || K.arrowleft) mx -= 1; if ((wasd && K.d) || K.arrowright) mx += 1;
      if (mx || mz) { c.x += (mx * co + mz * s) * sp; c.z += (-mx * s + mz * co) * sp; this.needs = true; }
      if (Math.abs(c.tyaw - c.yaw) > 1e-4) { c.yaw += (c.tyaw - c.yaw) * Math.min(1, dt * 9); if (Math.abs(c.tyaw - c.yaw) < 1e-3) c.yaw = c.tyaw; this.needs = true; if (this.camKey() !== this._camKey && this.wallMode === 'cutaway') this.rebuild(); }
      if (!this.needs) return; this.needs = false; this.render();
    }
    render() {
      const c = this.cam; const ty = this.active * LH + 2; const cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
      this.camera.position.set(c.x + Math.sin(c.yaw) * cp * c.dist, ty + sp * c.dist, c.z + Math.cos(c.yaw) * cp * c.dist); this.camera.lookAt(c.x, ty, c.z);
      const lot = this._lot || this.lot(); const cx = (lot.x0 + lot.x1) / 2, cz = (lot.y0 + lot.y1) / 2; const R = Math.max(lot.x1 - lot.x0, lot.y1 - lot.y0) * 0.75;
      this.sun.position.set(cx - R * 0.6, 160 + this.active * LH, cz - R * 0.9); this.sun.target.position.set(cx, 0, cz); const sc = this.sun.shadow.camera; sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.near = 1; sc.far = 800; sc.updateProjectionMatrix();
      if (this.gz && this.gz.visible) { const d = this.camera.position.distanceTo(this.gz.position); this.gz.scale.setScalar(d * 0.075); }
      this.renderer.render(this.scene, this.camera);
    }
    dispose() {
      this.disposed = true; cancelAnimationFrame(this.raf); this.unbind(); this.disposeGroup(this.world); this.disposeGroup(this.ghost); this.disposeGroup(this.gridGroup);
      for (const k in this.mats) { const m = this.mats[k]; if (m.map) m.map.dispose(); m.dispose(); } this.renderer.dispose(); this.root.remove();
    }
  }
  WS.Editor = Editor; WS.TILE = T; WS.Buckets = Buckets;
})(window.MA);
