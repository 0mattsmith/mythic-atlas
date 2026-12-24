/* D&D Map Builder - Workshop: entry point, plan conversion and hooks into the 2D editors.
   The Workshop edits a building's own interior plan (b.interior), so whatever is built shows up in the
   2D town map, the 2D Building View and 3D Explore. Plan data it adds (all in feet, 5 ft tiles):
     it.build = { v, roof: { style: gable|hip|flat|none, mat, pitch } }
     floor.level (0 ground, 1.. upper, -1.. cellars), floor.tiles = { "i,j": floorMaterial }
     walls = floor.lines of kind 'iwall' with 2 points, plus mA / mB (wall material on each face)
     doors / windows = furniture objects { type: 'door'|'window', style, wall: lineId, t: feet along the wall } */
'use strict';
(function (MA) {
  const WS = MA.WS = MA.WS || {}; const T = 5;
  const FILES = ['js/vendor/three.min.js', 'js/workshop/editor.js', 'js/workshop/models.js', 'js/workshop/furnish.js'];
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const uid = (p) => MA.util.uid(p);
  const CELLAR = /cellar|basement|crypt|vault|dungeon|undercroft/i;
  const NO_BUILD = ['farm', 'bridge', 'ford', 'dock', 'jetty', 'long_pier', 'well', 'wall_section', 'town_square', 'training_ground', 'harbour', 'road'];

  const Plan = WS.Plan = {
    // put a door / window object where its wall says (for the 2D plan and 3D Explore)
    placeOnWall(o, w) { const [a, b] = w.points; const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const t = o.t != null ? o.t : L / 2; o.x = a[0] + (b[0] - a[0]) * t / L; o.y = a[1] + (b[1] - a[1]) * t / L; o.rot = Math.atan2(b[1] - a[1], b[0] - a[0]); },
    // split polylines into straight 2-point walls
    splitWalls(f) { const out = []; for (const l of f.lines || []) { if (l.kind !== 'iwall' || !l.points || l.points.length <= 2) { out.push(l); continue; } const pts = l.points.slice(); if (l.closed) pts.push(pts[0]); for (let i = 0; i < pts.length - 1; i++) out.push(Object.assign({}, l, { id: i ? uid('ln') : l.id, points: [pts[i].slice(), pts[i + 1].slice()], closed: false })); } f.lines = out; },
    // one-tile wall pieces along a straight run
    run(a, b) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); const n = Math.max(1, Math.round(L / T)); const out = []; for (let i = 0; i < n; i++) out.push([[a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n], [a[0] + (b[0] - a[0]) * (i + 1) / n, a[1] + (b[1] - a[1]) * (i + 1) / n]]); return out; },
    // greedy rectangles covering a set of tile keys ("i,j"), in feet
    rects(keys) {
      const left = new Set(keys); const out = []; const ks = [...left].map((k) => k.split(',').map(Number)).sort((a, b) => a[1] - b[1] || a[0] - b[0]); const K = (i, j) => i + ',' + j;
      for (const [i0, j0] of ks) {
        if (!left.has(K(i0, j0))) continue; let w = 1; while (left.has(K(i0 + w, j0))) w++; let h = 1;
        for (;;) { let ok = true; for (let i = i0; i < i0 + w; i++) if (!left.has(K(i, j0 + h))) { ok = false; break; } if (!ok) break; h++; }
        for (let j = j0; j < j0 + h; j++) for (let i = i0; i < i0 + w; i++) left.delete(K(i, j)); out.push({ x: i0 * T, y: j0 * T, w: w * T, h: h * T });
      }
      return out;
    },
    // roof pieces seen from above, lowest storey first: [{ x, y, w, h, level }] in plan feet
    roofs(it) {
      const out = []; const fl = it.floors.filter((f) => f.level >= 0).sort((a, b) => a.level - b.level);
      for (const f of fl) { const up = fl.find((g) => g.level === f.level + 1); const keys = Object.keys(f.tiles || {}).filter((k) => !(up && up.tiles && up.tiles[k])); for (const r of this.rects(keys)) out.push(Object.assign(r, { level: f.level })); }
      return out;
    },
    // turn any building into a Workshop plan (a copy: nothing changes until Done)
    prepare(b) {
      const it = clone(b.interior || MA.Interior.create(b)); it.settings = it.settings || { grid: { type: 'square', size: 5, opacity: 0.22, color: '#2a1f16' }, snap: false, floorStyle: 'wood', layers: {} };
      const def = MA.BUILDINGS[b.type] || {}; const fresh = !it.build;
      if (fresh) it.build = { v: 1, roof: { style: def.draw === 'hip' || def.draw === 'estate' ? 'hip' : 'gable', mat: MA.WS.MAT.fromBuildingStyle(b.style || def.style), pitch: 0.75 } };
      // levels: ground first, then upper floors in order, cellars below
      let up = 0, down = 0; for (const f of it.floors) { if (typeof f.level === 'number') continue; f.level = CELLAR.test(f.name || '') ? --down : up++; }
      for (const f of it.floors) { f.lines = f.lines || []; f.objects = f.objects || []; f.polys = f.polys || []; this.splitWalls(f); }
      if (fresh) {
        const W = Math.max(T, Math.round(it.W / T) * T), H = Math.max(T, Math.round(it.H / T) * T); const sx = W / it.W, sy = H / it.H; const outM = MA.WS.MAT.wallFor(b);
        const floorM = MA.WS.MAT.fromFloorStyle(it.settings.floorStyle);
        for (const f of it.floors) {
          // stretch the old plan onto the 5 ft grid
          for (const o of f.objects) { o.x *= sx; o.y *= sy; }
          for (const l of f.lines) { if (l.points) for (const p of l.points) { p[0] *= sx; p[1] *= sy; } if (l.kind === 'iwall') { l.mA = l.mA || 'plaster'; l.mB = l.mB || 'plaster'; for (const p of l.points) { p[0] = Math.round(p[0] / T) * T; p[1] = Math.round(p[1] / T) * T; } } }
          // break long interior walls into tile pieces so doors can go into any of them
          const walls = []; f.lines = f.lines.filter((l) => { if (l.kind !== 'iwall') return true; const L = Math.hypot(l.points[1][0] - l.points[0][0], l.points[1][1] - l.points[0][1]); if (L < 0.5) return false; for (const s of this.run(l.points[0], l.points[1])) walls.push(Object.assign({}, l, { id: walls.length && s !== null ? uid('ln') : l.id, points: s })); return false; });
          // outer shell
          const ring = [].concat(this.run([0, 0], [W, 0]), this.run([W, 0], [W, H]), this.run([W, H], [0, H]), this.run([0, H], [0, 0]));
          for (const s of ring) walls.push({ id: uid('ln'), kind: 'iwall', points: s, width: 1, closed: false, name: '', mA: 'plaster', mB: outM }); // ring runs clockwise on screen, so face A points inwards
          walls.unshift(...walls.splice(walls.length - ring.length, ring.length)); // outer shell wins over a duplicate inner wall
          const seen = new Set(); f.lines = f.lines.concat(walls.filter((w) => { const k = w.points.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).sort().join('|'); if (seen.has(k)) return false; seen.add(k); return true; }));
          f.tiles = {}; for (let i = 0; i < W / T; i++) for (let j = 0; j < H / T; j++) f.tiles[i + ',' + j] = f.level < 0 ? 'flagstone' : floorM;
          // fit doors and windows that stand on a wall into that wall
          const ws = f.lines.filter((l) => l.kind === 'iwall');
          for (const o of f.objects) {
            if (o.kind !== 'furniture' || (o.type !== 'door' && o.type !== 'window')) continue; let best = null, bd = 2.6;
            for (const w of ws) { const [a, c] = w.points; const L = Math.hypot(c[0] - a[0], c[1] - a[1]); const ux = (c[0] - a[0]) / L, uy = (c[1] - a[1]) / L; const s = (o.x - a[0]) * ux + (o.y - a[1]) * uy; if (s < 0 || s > L) continue; const d = Math.abs((o.x - a[0]) * -uy + (o.y - a[1]) * ux); if (d < bd && !f.objects.some((q) => q !== o && q.wall === w.id)) { bd = d; best = w; } }
            if (best) { o.wall = best.id; o.style = o.style || (o.type === 'door' ? (/temple|mansion|noble|fortress|castle|academy/.test(b.type) ? 'double_door' : 'plank_door') : 'casement'); delete o.t; this.placeOnWall(o, best); o.w = MA.WS.OPENINGS ? MA.WS.OPENINGS[o.style] && MA.WS.OPENINGS[o.style].w || o.w : o.w; }
          }
          // give outer walls of homes a couple of windows
          if (f.level >= 0) { const outer = ws.filter((w) => w.mB === outM && !f.objects.some((o) => o.wall === w.id)); const r = MA.util.rng(MA.util.hashStr(b.id + f.id)); for (const w of outer) if (r() < 0.22) { const o = { id: uid('ob'), kind: 'furniture', type: 'window', style: /fortress|guard_tower|gate|barracks/.test(b.type) ? 'arrow_slit' : r() < 0.5 ? 'shuttered' : 'casement', wall: w.id, x: 0, y: 0, w: 3, h: 1, rot: 0, color: '', name: '', notes: '' }; this.placeOnWall(o, w); f.objects.push(o); } }
        }
        it.W = W; it.H = H;
      }
      for (const f of it.floors) f.tiles = f.tiles || {};
      return it;
    },
    // write a Workshop plan back into the building and the town
    commit(b, it) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const f of it.floors) { for (const l of f.lines || []) for (const p of l.points || []) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); } for (const k in f.tiles || {}) { const [i, j] = k.split(',').map(Number); x0 = Math.min(x0, i * T); y0 = Math.min(y0, j * T); x1 = Math.max(x1, i * T + T); y1 = Math.max(y1, j * T + T); } }
      if (x0 === Infinity) return false;
      x0 = Math.floor(x0 / T) * T; y0 = Math.floor(y0 / T) * T; const W = Math.max(T, x1 - x0), H = Math.max(T, y1 - y0);
      const oldW = (b.interior && b.interior.W) || b.w, oldH = (b.interior && b.interior.H) || b.h; const sx = b.interior ? b.w / oldW : 1, sy = b.interior ? b.h / oldH : 1;
      const di = x0 / T, dj = y0 / T;
      for (const f of it.floors) {
        for (const l of f.lines || []) for (const p of l.points || []) { p[0] -= x0; p[1] -= y0; }
        for (const o of f.objects || []) { o.x -= x0; o.y -= y0; }
        const nt = {}; for (const k in f.tiles || {}) { const [i, j] = k.split(',').map(Number); nt[(i - di) + ',' + (j - dj)] = f.tiles[k]; } f.tiles = nt;
        for (const o of f.objects || []) if (o.wall) { const w = (f.lines || []).find((l) => l.id === o.wall); if (w) this.placeOnWall(o, w); }
      }
      // ground floor first so the Building View opens on it
      it.floors.sort((a, c) => (a.level < 0) - (c.level < 0) || Math.abs(a.level) - Math.abs(c.level)); it.cur = Math.max(0, it.floors.findIndex((f) => f.level === 0));
      // keep the building's centre where it was on the town map, shifted by however the outline moved
      const dx = (x0 + W / 2 - oldW / 2) * sx, dy = (y0 + H / 2 - oldH / 2) * sy; const rr = b.rot || 0;
      b.x += dx * Math.cos(rr) - dy * Math.sin(rr); b.y += dx * Math.sin(rr) + dy * Math.cos(rr);
      it.W = W; it.H = H; b.w = W * sx; b.h = H * sy; b.interior = it;
      const roof = it.build.roof; if (roof && roof.style !== 'none') { const m = MA.WS.MAT.ROOFS[roof.mat]; if (m) { b.color = m.color; b.style = m.style; } }
      return true;
    },
  };

  // ---------- 2D Building View: draw Workshop floors (tiles) instead of one big rectangle ----------
  function patchInterior() {
    const app = MA.app; if (!app || !app.intEd || app.intEd.__ws) return; const proto = Object.getPrototypeOf(app.intEd); if (proto.__ws) return; proto.__ws = true;
    const base = proto.drawBackground;
    proto.drawBackground = function (ctx, z) {
      const f = this.it && this.it.floors && this.it.floors[this.it.cur]; if (!this.it || !this.it.build || !f || !f.tiles) return base.call(this, ctx, z);
      const { W, H } = this.it; ctx.fillStyle = '#1e1813'; ctx.fillRect(-50, -50, W + 100, H + 100); const pats = {};
      for (const k in f.tiles) { const [i, j] = k.split(',').map(Number); const m = f.tiles[k]; const p = pats[m] || (pats[m] = MA.WS.MAT.pattern(ctx, 'floor', m) || MA.WS.MAT.get('floor', m).color); ctx.fillStyle = p; ctx.fillRect(i * T - 0.02, j * T - 0.02, T + 0.04, T + 0.04); }
    };
  }

  // ---------- 2D town map: a Workshop building is drawn from its real footprint (L-shapes, wings, towers) ----------
  function patchTown() {
    const TD = MA.townDraw; if (!TD || TD.building.__ws) return; const base = TD.building; const cache = new WeakMap();
    TD.building = function (ctx, b, z, opts) {
      const it = b.interior; if (!it || !it.build || !it.floors) return base.call(this, ctx, b, z, opts);
      let c = cache.get(it); const sig = it.floors.map((f) => Object.keys(f.tiles || {}).length + ':' + f.level).join('|') + it.W + 'x' + it.H + (it.build.roof && it.build.roof.style);
      if (!c || c.sig !== sig) { c = { sig, roofs: Plan.roofs(it) }; cache.set(it, c); }
      const R = c.roofs; const full = R.length === 1 && R[0].x === 0 && R[0].y === 0 && R[0].w === it.W && R[0].h === it.H;
      const style = (it.build.roof || {}).style || 'gable'; if (!R.length || (full && style !== 'flat' && style !== 'none')) return base.call(this, ctx, b, z, opts);
      const sx = b.w / it.W, sy = b.h / it.H, cr = Math.cos(b.rot || 0), sr = Math.sin(b.rot || 0);
      for (const r of R) {
        const lx = (r.x + r.w / 2 - it.W / 2) * sx, ly = (r.y + r.h / 2 - it.H / 2) * sy; const part = Object.assign({}, b, { x: b.x + lx * cr - ly * sr, y: b.y + lx * sr + ly * cr, w: r.w * sx, h: r.h * sy, interior: null });
        if (style === 'flat' || style === 'none') {
          ctx.save(); ctx.translate(part.x, part.y); ctx.rotate(b.rot || 0); ctx.fillStyle = 'rgba(30,20,5,0.28)'; ctx.fillRect(-part.w / 2 + 2, -part.h / 2 + 2, part.w, part.h);
          ctx.fillStyle = style === 'none' ? '#a8794a' : '#8d877c'; ctx.fillRect(-part.w / 2, -part.h / 2, part.w, part.h); ctx.strokeStyle = '#2a1f16'; ctx.lineWidth = Math.max(0.06, 1 / z); ctx.strokeRect(-part.w / 2, -part.h / 2, part.w, part.h);
          if (style === 'flat') { ctx.fillStyle = '#6a645a'; const s = 1.4; for (let x = -part.w / 2; x < part.w / 2 - 0.1; x += s * 2) { ctx.fillRect(x, -part.h / 2, s, s); ctx.fillRect(x, part.h / 2 - s, s, s); } for (let y = -part.h / 2; y < part.h / 2 - 0.1; y += s * 2) { ctx.fillRect(-part.w / 2, y, s, s); ctx.fillRect(part.w / 2 - s, y, s, s); } }
          ctx.restore();
        } else { part.type = style === 'hip' ? 'mansion' : 'wooden_house'; base.call(this, ctx, part, z, Object.assign({}, opts, { showIcons: false, showNames: false })); }
      }
      // one badge and one name for the whole building
      const U = MA.util, INK = '#2a1f16', def = MA.BUILDINGS[b.type] || {}; const w = b.w, h = b.h; const lw = Math.max(0.06, 1 / z);
      if (opts.showIcons && Math.min(w, h) * z > 22 && def.icon) { const s = U.clamp(Math.min(w, h) * 0.45, 10 / z, 26 / z); ctx.save(); ctx.globalAlpha *= b.hidden ? 0.5 : 0.92; ctx.beginPath(); ctx.arc(b.x, b.y, s * 0.62, 0, 7); ctx.fillStyle = 'rgba(250,243,225,0.92)'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = lw; ctx.stroke(); MA.icon.draw(ctx, def.icon, b.x, b.y, s * 0.9, '#3a2412'); ctx.restore(); }
      if (opts.showNames && b.name && (Math.max(w, h) * z > 50 || opts.export && z > 1)) { const fs = U.clamp(12 / z, 3, 40); MA.draw.text(ctx, b.name, b.x, b.y + Math.max(w, h) * 0.5 + fs * 0.8, { turn: b, size: fs, font: 'MedievalSharp', color: (opts.pal && opts.pal.label) || INK, halo: 'rgba(250,243,225,0.9)', haloW: 0.3, alpha: b.hidden ? 0.6 : 1 }); }
    };
    TD.building.__ws = true;
  }

  // ---------- open / close ----------
  let loading = null;
  const loadScript = (src) => new Promise((res, rej) => { if (document.querySelector(`script[data-x="${src}"]`) || (src.includes('three') && window.THREE)) return res(); const s = document.createElement('script'); s.src = src; s.async = false; s.dataset.x = src; s.onload = () => res(); s.onerror = () => rej(new Error('Could not load ' + src)); document.head.appendChild(s); });
  const loadCss = () => { if (document.querySelector('link[data-ws-css]')) return; const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'css/workshop.css'; l.dataset.wsCss = '1'; document.head.appendChild(l); };
  const Workshop = MA.Workshop = {
    active: false, Plan,
    canBuild(b) { return b && b.kind === 'building' && !NO_BUILD.includes(b.type); },
    async open(b, opt = {}) {
      if (this.active || !b) return; const app = MA.app; this.active = true; loadCss();
      const root = document.createElement('div'); root.className = 'ws-root'; root.innerHTML = '<div class="ws-loading"><div class="ws-spin"></div><p>Laying out the workshop…</p></div>'; document.body.appendChild(root);
      try {
        if (!loading) loading = (async () => { for (const f of FILES) await loadScript(f); })(); await loading;
        const it = Plan.prepare(b); root.innerHTML = '';
        this.ed = new WS.Editor(root, {
          b, it,
          onDone: (plan, name) => { this.active = false; this.ed = null; const ed = app && app.ed; if (ed && ed.checkpoint) ed.checkpoint(); const ok = Plan.commit(b, plan); if (name != null && name.trim()) b.name = name.trim(); if (!ok && opt.isNew) this.removeBuilding(b); this.after(b, ok ? 'Building saved to the map.' : 'Nothing was built.'); if (opt.onDone) opt.onDone(ok); },
          onCancel: () => { this.active = false; this.ed = null; if (opt.isNew) this.removeBuilding(b); this.after(b, null); },
        });
      } catch (e) { console.error(e); this.active = false; root.remove(); if (MA.dom) MA.dom.toast('The Workshop could not open: ' + e.message, 'error', 6000); }
    },
    removeBuilding(b) { const app = MA.app; const t = app && app.townEd && app.townEd.town; if (t) t.objects = t.objects.filter((o) => o !== b); if (app && app.townEd && app.townEd.sel && app.townEd.sel.id === b.id) app.townEd.sel = null; },
    after(b, msg) {
      const app = MA.app; if (!app) return;
      if (app.mode === 'interior' && app.intEd.b === b) { const cur = app.intEd.it && app.intEd.it.cur; app.intEd.open(app.world, app.intEd.stl, app.intEd.town, b); if (cur != null && b.interior.floors[cur]) b.interior.cur = cur; }
      if (msg) app.changed(); app.resize && app.resize(); app.requestRender && app.requestRender(); MA.ui && MA.ui.refreshPanel && MA.ui.refreshPanel(); if (msg && MA.dom) MA.dom.toast(msg);
    },
    // a fresh plot in the current town: an empty lot with nothing on it
    newBuilding(at) {
      const app = MA.app; const ted = app && app.townEd; if (!ted || !ted.town) return; const cam = ted.view.cam; const px = at ? at.x : cam.x, py = at ? at.y : cam.y;
      const b = MA.Town.newBuilding('wooden_house', px, py); if (MA.Lore && MA.Lore.fill) MA.Lore.fill(b); b.name = 'New Building';
      b.interior = { W: 30, H: 25, cur: 0, floors: [{ id: uid('fl'), name: 'Ground Floor', level: 0, objects: [], lines: [], polys: [], tiles: {} }], settings: { grid: { type: 'square', size: 5, opacity: 0.22, color: '#2a1f16' }, snap: false, floorStyle: 'wood', layers: {} }, build: { v: 1, roof: { style: 'gable', mat: 'claytile', pitch: 0.75 } } };
      b.w = 30; b.h = 25; ted.town.objects.push(b); this.open(b, { isNew: true, onDone: (ok) => { if (ok) ted.select({ type: 'obj', id: b.id }); } });
    },
  };

  // ---------- "Build here" in the 3D Explore pause menu ----------
  // In a town: back to that town with a new plot where the hero stands. In the wild: found a settlement on that spot first.
  Workshop.buildHere = async function () {
    const X = MA.X, E = MA.Explore && MA.Explore.engine, app = MA.app; if (!E || !app) return; const p = E.player.pos; const world = E.world;
    const T = (E.G.towns || []).find((t) => { const dx = p.x - t.cx, dz = p.z - t.cz; const lx = dx * Math.cos(t.rot) + dz * Math.sin(t.rot), lz = -dx * Math.sin(t.rot) + dz * Math.cos(t.rot); return Math.hypot(lx / (t.rx * 1.05), lz / (t.rz * 1.05)) < 1; });
    const spot = T ? T.toL(p.x, p.z) : null; const wx = p.x / E.G.CELL, wy = p.z / E.G.CELL;
    MA.Explore.close(); await new Promise((r) => setTimeout(r, 60));
    if (app.mode === 'interior' && app.exitToTown) await app.exitToTown(); if (app.mode !== 'world' && app.exitToWorld) await app.exitToWorld();
    let stl;
    if (T) { stl = T.stl; if (!stl.townId || !world.towns[stl.townId]) { world.towns = world.towns || {}; world.towns[T.town.id] = T.town; stl.townId = T.town.id; app.changed(); } }
    else { const n = world.settlements.length; app.worldEd.placeSettlement('village', wx, wy); stl = world.settlements[n]; if (!stl) return; MA.dom && MA.dom.toast('A new settlement was founded where you stood. Choose how it starts, then build.'); }
    await app.enterTown(stl); if (app.mode !== 'town') return; const t = app.townEd.town;
    const at = spot ? { x: Math.max(15, Math.min(t.W - 15, spot[0])), y: Math.max(15, Math.min(t.H - 15, spot[1])) } : { x: t.W / 2, y: t.H / 2 };
    setTimeout(() => this.newBuilding(at), 450);
  };
  function hookExplore() {
    const add = () => { if (!MA.Explore || !MA.Explore.active) return; document.querySelectorAll('.x-menu-btns:not([data-ws-done])').forEach((box) => { box.dataset.wsDone = '1'; if (box.querySelector('[data-ws]')) return; const b = document.createElement('button'); b.className = 'x-btn'; b.dataset.ws = '1'; b.title = 'Leave 3D Explore and build on this spot in the 3D Workshop'; b.textContent = 'Build here'; b.addEventListener('click', (e) => { e.stopPropagation(); Workshop.buildHere(); }); const ex = box.querySelector('[data-a="exit"]'); box.insertBefore(b, ex || null); }); };
    new MutationObserver(add).observe(document.body, { childList: true, subtree: true });
  }

  // ---------- buttons in the properties panel ----------
  function hookPanel() {
    const UI = MA.ui; if (!UI || !UI.propsPanel || UI.propsPanel.__ws) return; const baseProps = UI.propsPanel;
    const btn = (label, title, fn, primary) => { const el = document.createElement('button'); el.type = 'button'; el.className = 'btn ws-open-btn' + (primary ? ' primary' : ''); el.title = title; el.innerHTML = (MA.icon ? MA.icon.svg('hammer-nails') : '') + '<span>' + label + '</span>'; el.addEventListener('click', fn); return el; };
    const wrapBtns = (...els) => { const d = document.createElement('div'); d.className = 'ws-open'; for (const e of els) d.appendChild(e); return d; };
    UI.propsPanel = function (ed) {
      const wrap = baseProps.apply(this, arguments);
      try {
        const app = MA.app; if (!ed || !app) return wrap;
        if (ed.kind === 'town') {
          const o = ed.getSel && ed.getSel();
          if (o && ed.sel.type === 'obj' && Workshop.canBuild(o)) { const box = wrapBtns(btn('Remodel in 3D Workshop', 'Build walls, rooms, doors, windows, floors and roofs for this building in 3D', () => Workshop.open(o))); const first = wrap.querySelector(':scope > .btn-row'); if (first && first.parentNode === wrap) wrap.insertBefore(box, first.nextSibling); else wrap.appendChild(box); }
          else if (!o) wrap.appendChild(wrapBtns(btn('Build a new building', 'Open the 3D Workshop on an empty plot in the middle of the view', () => Workshop.newBuilding(), true)));
        } else if (ed.kind === 'interior' && ed.b && !(ed.getSel && ed.getSel())) { wrap.insertBefore(wrapBtns(btn('Open in 3D Workshop', 'Remodel this building in 3D: walls, doors, windows, floors, storeys and roof', () => Workshop.open(ed.b), true)), wrap.children[1] || null); }
      } catch (e) { console.warn('Workshop panel hook', e); }
      return wrap;
    };
    UI.propsPanel.__ws = true;
  }
  // run once the app exists (scripts load before app.js builds MA.app)
  const boot = () => { if (!MA.app || !MA.ui || !MA.app.intEd || !MA.townDraw) return setTimeout(boot, 50); hookPanel(); patchInterior(); patchTown(); hookExplore(); if (MA.ui.refreshPanel) MA.ui.refreshPanel(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(window.MA);
