/* D&D Map Builder - application controller */
'use strict';
(function (MA) {
  const U = MA.util, { h, $, $$ } = MA.dom, UI = MA.ui;

  const app = MA.app = {
    mode: 'world', world: null, ed: null, dmMode: true, night: false, needsRender: true, anims: [], spaceDown: false,
    async init() {
      this.ui = MA.ui; this.canvas = $('#map'); this.ctx = this.canvas.getContext('2d', { alpha: false }); this.ocv = $('#overlay'); this.octx = this.ocv.getContext('2d'); this.mini = $('#minimap'); this.mctx = this.mini.getContext('2d');
      this.worldEd = null; this.townEd = new MA.TownEditor(this); this.intEd = new MA.InteriorEditor(this); this.caveEd = MA.CaveEditor ? new MA.CaveEditor(this) : null; this.battleEd = MA.BattleEditor ? new MA.BattleEditor(this) : null;
      this.bindTopbar(); this.bindCanvas(); this.bindKeys(); this.resize(); new ResizeObserver(() => this.resize()).observe($('#stage'));
      try { await document.fonts.load('16px "MedievalSharp"'); await document.fonts.load('700 16px "Cinzel"'); await document.fonts.load('italic 16px "IM Fell English"'); } catch (e) { /* fonts optional */ }
      await MA.storage.init();
      const last = MA.storage.getLast(); const list = await MA.storage.list(); let opened = false;
      if (last && list.some((m) => m.id === last)) { try { await this.openWorld(last); opened = true; } catch (e) { console.error(e); } }
      if (!opened && list.length) { try { await this.openWorld(list[0].id); opened = true; } catch (e) { console.error(e); } }
      if (!opened) { await this.createWorld({ random: true, name: 'The Realm of ' + MA.names.place(U.rng((Math.random() * 1e9) | 0)) }); }
      if (MA.Postcards) await MA.Postcards.preload(this.world, 2000); // the vistas painted before
      $('#loading').remove(); this.loop(); if (MA.Postcards && localStorage.getItem('ma:welcomed')) MA.Postcards.greet(this.world);
      if (MA.Safety) MA.Safety.init(); if (MA.Menu) MA.Menu.init(); if (MA.Palette) MA.Palette.init();
      if (!localStorage.getItem('ma:welcomed')) { localStorage.setItem('ma:welcomed', '1'); if (MA.Tour) MA.Tour.welcome(); else this.help(true); }
      window.addEventListener('beforeunload', (e) => { if (this.dirty) { this.saveNow(); } });
    },
    // ---------- world lifecycle ----------
    async createWorld(opt) {
      const W = opt.W || 320, H = opt.H || 220; let w;
      MA.dom.toast(opt.random ? 'Forging a new world…' : 'Creating world…');
      await new Promise((r) => setTimeout(r, 30));
      if (opt.random) w = MA.WorldGen.generate({ name: opt.name || 'New World', W, H, seed: opt.seed || (Math.random() * 1e9) | 0, landType: opt.landType, landPct: opt.landPct, settlements: opt.settlements, rivers: opt.rivers, roads: opt.roads, labels: opt.labels, climate: opt.climate });
      else { w = MA.World.create(opt.name || 'New World', W, H); if (opt.blank === 'land') { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const e = Math.min(x, y, W - 1 - x, H - 1 - y); w.elev[y * W + x] = e > 6 ? 12 : -20; } } }
      if (opt.random && MA.Forge) MA.Forge.relink(w); // rivers and roads as the editor makes them
      if (opt.nameLand || opt.nameFeatures) { const r = U.rng(((opt.seed || w.seed || 1) * 31 + 7) >>> 0); try { if (opt.nameLand) MA.Naming.landmasses(w, r); if (opt.nameFeatures) MA.Naming.features(w, r); } catch (e) { console.error(e); } }
      if (opt.theme) w.settings.theme = opt.theme;
      this.setWorld(w); await this.saveNow(); return w;
    },
    setWorld(w) {
      this.world = w; if (!this.worldEd) this.worldEd = new MA.WorldEditor(this, w); else this.worldEd.setWorld(w);
      this.mode = 'world'; this.ed = this.worldEd; this.townEd.stl = null; this.resize(); this.requestRender(); this.worldEd.fit(); MA.storage.setLast(w.id);
      UI.buildToolbar(); UI.refreshPanel(); this.updateTopbar(); this.updateUndoButtons(); this.requestRender(); if (MA.Postcards && !$('#loading')) MA.Postcards.welcome(w);
    },
    async openWorld(id) { if (this.world && this.dirty) await this.saveNow(); const w = await MA.storage.load(id); this.setWorld(w); MA.dom.toast('Opened "' + w.name + '"'); },
    changed(rect) { this._miniVersion = (this._miniVersion || 0) + 1; this.dirty = true; this.setSaveStatus('Unsaved changes…'); this.autosave(); this.requestRender(rect); this.updateUndoButtons(); },
    autosave: U.debounce(function () { const a = MA.app; if (a._pointerDown) { a.autosave(); return; } (window.requestIdleCallback || ((f) => setTimeout(f, 1)))(() => a.saveNow(), { timeout: 1500 }); }, 1500),
    async saveNow() {
      if (!this.world) return; try { const thumb = this.thumbnail(); await MA.storage.save(this.world, thumb); this.dirty = false; this.setSaveStatus('Saved ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })); if (MA.Safety) MA.Safety.afterSave(this.world); } catch (e) { console.error(e); this.setSaveStatus('Save failed!'); MA.dom.toast('Could not save to browser storage: ' + e.message + '. Use Export → Project file to keep a copy.', 'error', 6000); }
    },
    // the small map has nothing to add while the whole map is on screen, and it would cover the scale bar
    miniIdle(v) { const e = this.ed, [W, H] = e.kind === 'world' ? [this.world.W, this.world.H] : e.kind === 'interior' ? [e.it.W, e.it.H] : e.scene ? [e.scene.W, e.scene.H] : [0, 0]; const idle = W > 0 && v.x0 <= W * 0.02 && v.y0 <= H * 0.02 && v.x1 >= W * 0.98 && v.y1 >= H * 0.98; if (idle !== this._miniIdle) { this._miniIdle = idle; $('#minimap-wrap').classList.toggle('idle', idle); } },
    thumbnail() { try { if (this.worldEd.renderer.pass) this.worldEd._thumbEarly = true; const c = document.createElement('canvas'); c.width = 200; c.height = 136; const x = c.getContext('2d'); x.fillStyle = '#2a1f17'; x.fillRect(0, 0, 200, 136); this.worldEd.drawMinimap(x, 200, 136); return c.toDataURL('image/jpeg', 0.7); } catch (e) { return ''; } },
    setSaveStatus(t) { $('#save-status').textContent = t; },
    // ---------- modes / transitions ----------
    fade(on) { return new Promise((r) => { const f = $('#fade'); f.classList.toggle('on', on); setTimeout(r, on ? 260 : 10); }); },
    async enterTown(stl) { this.hoverTip(null);
      if (stl && MA.isCaveSettlement && MA.isCaveSettlement(stl)) return this.enterCave(stl); // caves and dungeons placed as settlements open in Cave View
      if (!stl || this.transitioning) return; this.transitioning = true; const w = this.world;
      let town = stl.townId && w.towns[stl.townId];
      if (!town) { // built from scratch: ask for size, empty vs auto-filled, and optional features
        const opt = MA.TownSetup ? await MA.TownSetup.open(stl) : {}; if (!opt) { this.transitioning = false; return; }
        if (opt.type && opt.type !== stl.type) stl.type = opt.type; town = MA.TownGen.generate(stl, U.hashStr(stl.id) ^ (w.seed >>> 0), opt); stl.townId = town.id; w.towns[town.id] = town; this.changed(); UI.refreshPanel(); }
      const wv = this.worldEd.view; this.worldReturn = { ...wv.cam };
      const p = this.animateCam(wv, { x: stl.x, y: stl.y, z: Math.min(wv.maxZ, Math.max(wv.cam.z * 4, 40)) }, 480); setTimeout(() => this.fade(true), 250); await p; await this.fade(true);
      this.townEd.open(w, stl, town); this.mode = 'town'; this.ed = this.townEd; this.townEd.tool = 'select';
      const s = town; const fz = this.townEd.view.fitZ(s.W, s.H, 0.94); Object.assign(this.townEd.view.cam, { x: s.W / 2, y: s.H / 2, z: fz * 3 });
      UI.buildToolbar(); UI.refreshPanel(); this.updateTopbar(); this.updateUndoButtons(); this.requestRender(); await this.fade(false);
      await this.animateCam(this.townEd.view, { x: s.W / 2, y: s.H / 2, z: fz }, 450); this.transitioning = false;
    },
    // ---------- cave view (caves, dungeons and lairs on the world map) ----------
    // a mining town's own mine opens in Cave View too
    enterMine(stl) { return stl ? this.enterCave(MA.mineOf(stl)) : undefined; },
    async enterCave(m, how = {}) { this.hoverTip(null); // how: { via: 'cave' when it is reached from inside another cave, at: the way in there, begin: where Explore inside starts, auto: no questions }
      if (!m || this.transitioning || !this.caveEd) return; this.transitioning = true; const w = this.world; if (!w.caves) w.caves = {};
      let cave = m.caveId && w.caves[m.caveId];
      if (!cave) { const opt = how.auto && MA.Shafts.is(m) ? MA.Shafts.auto(m) : await MA.CaveSetup.open(m); if (!opt) { this.transitioning = false; return; } cave = MA.Cave.create(m, U.hashStr(m.id) ^ (w.seed >>> 0), opt); m.caveId = cave.id; w.caves[cave.id] = cave; this.changed(); }
      MA.Shafts.dress(cave, m); const wv = this.worldEd.view, inner = this.mode === 'cave' && this.caveEd.view, from = how.at || (inner ? inner.cam : m); if (!inner) this.worldReturn = { ...wv.cam };
      const v = inner || wv, p = this.animateCam(v, { x: from.x, y: from.y, z: Math.min(v.maxZ, Math.max(v.cam.z * 4, inner ? 0 : 40)) }, 480); setTimeout(() => this.fade(true), 250); await p; await this.fade(true);
      const ce = this.caveEd; ce.open(w, m, cave); ce.via = how.via || ''; ce.begin = how.begin || null; this.mode = 'cave'; this.ed = ce; ce.tool = 'select';
      const fz = ce.view.fitZ(cave.W, cave.H, 0.94); Object.assign(ce.view.cam, { x: cave.W / 2, y: cave.H / 2, z: fz * 3 });
      UI.buildToolbar(); UI.refreshPanel(); this.updateTopbar(); this.updateUndoButtons(); this.requestRender(); await this.fade(false);
      await this.animateCam(ce.view, { x: cave.W / 2, y: cave.H / 2, z: fz }, 450); this.transitioning = false;
    },
    async exitCave() {
      if (this.transitioning) return; this.transitioning = true; const m = MA.Shafts.top(this.world, this.caveEd.marker); const cv = this.caveEd.view;
      const p = this.animateCam(cv, { x: cv.cam.x, y: cv.cam.y, z: cv.cam.z * 0.3 }, 350); setTimeout(() => this.fade(true), 150); await p; await this.fade(true);
      this.mode = 'world'; this.ed = this.worldEd; const wv = this.worldEd.view; const ret = this.worldReturn || { x: m.x, y: m.y, z: wv.cam.z };
      Object.assign(wv.cam, { x: m.x, y: m.y, z: Math.min(wv.maxZ, ret.z * 4) }); const owner = (this.world.settlements || []).find((s) => s === m || s.mine === m); this.worldEd.sel = owner ? { type: 'settlement', id: owner.id } : { type: 'marker', id: m.id };
      UI.buildToolbar(); UI.refreshPanel(); this.updateTopbar(); this.updateUndoButtons(); this.requestRender(); await this.fade(false);
      await this.animateCam(wv, ret, 450); this.transitioning = false;
    },
    async exitToWorld() {
      if (this.mode === 'cave') return this.exitCave();
      if (this.transitioning) return; this.transitioning = true; const stl = this.townEd.stl; const tv = this.townEd.view; const s = this.townEd.town;
      if (this.mode === 'interior') { this.mode = 'town'; }
      const p = this.animateCam(tv, { x: tv.cam.x, y: tv.cam.y, z: tv.cam.z * 0.3 }, 350); setTimeout(() => this.fade(true), 150); await p; await this.fade(true);
      this.mode = 'world'; this.ed = this.worldEd; const wv = this.worldEd.view; const ret = this.worldReturn || { x: stl.x, y: stl.y, z: wv.cam.z };
      Object.assign(wv.cam, { x: stl.x, y: stl.y, z: Math.min(wv.maxZ, ret.z * 4) }); this.worldEd.sel = { type: 'settlement', id: stl.id };
      UI.buildToolbar(); UI.refreshPanel(); this.updateTopbar(); this.updateUndoButtons(); this.requestRender(); await this.fade(false);
      await this.animateCam(wv, ret, 450); this.transitioning = false;
    },
    async enterBuilding(b) {
      if (!b || this.transitioning) return; if (['farm', 'bridge', 'ford', 'dock', 'jetty', 'long_pier', 'well', 'wall_section', 'town_square', 'training_ground'].includes(b.type)) { MA.dom.toast('This structure has no interior. Use the properties panel to record its details.'); return; }
      this.transitioning = true; const tv = this.townEd.view; this.townReturn = { ...tv.cam };
      const p = this.animateCam(tv, { x: b.x, y: b.y, z: Math.min(tv.maxZ, Math.max(tv.cam.z * 3, 12)) }, 420); setTimeout(() => this.fade(true), 220); await p; await this.fade(true);
      const had = !!b.interior; this.intEd.open(this.world, this.townEd.stl, this.townEd.town, b); if (!had) this.changed();
      this.mode = 'interior'; this.ed = this.intEd; this.intEd.tool = 'select'; const it = b.interior; const fz = this.intEd.view.fitZ(it.W, it.H, 0.9); Object.assign(this.intEd.view.cam, { x: it.W / 2, y: it.H / 2, z: fz * 2.5 });
      UI.buildToolbar(); UI.refreshPanel(); this.updateTopbar(); this.updateUndoButtons(); this.requestRender(); await this.fade(false);
      await this.animateCam(this.intEd.view, { x: it.W / 2, y: it.H / 2, z: fz }, 420); this.transitioning = false;
    },
    async exitToTown() {
      if (this.transitioning) return; this.transitioning = true; const iv = this.intEd.view; const b = this.intEd.b;
      const p = this.animateCam(iv, { x: iv.cam.x, y: iv.cam.y, z: iv.cam.z * 0.3 }, 300); setTimeout(() => this.fade(true), 120); await p; await this.fade(true);
      this.mode = 'town'; this.ed = this.townEd; const tv = this.townEd.view; const ret = this.townReturn || { ...tv.cam }; Object.assign(tv.cam, { x: b.x, y: b.y, z: Math.min(tv.maxZ, ret.z * 3) }); this.townEd.sel = { type: 'obj', id: b.id };
      UI.buildToolbar(); UI.refreshPanel(); this.updateTopbar(); this.updateUndoButtons(); this.requestRender(); await this.fade(false);
      await this.animateCam(tv, ret, 400); this.transitioning = false;
    },
    setTool(t) { this.ed.setTool(t); UI.markTool(); UI.refreshPanel(); this.canvas.style.cursor = t === 'pan' ? 'grab' : t === 'select' ? '' : 'crosshair'; },
    // ---------- camera animation ----------
    animateCam(view, target, ms = 400) {
      return new Promise((res) => { const from = { ...view.cam }; const t0 = performance.now(); const tz = U.clamp(target.z, view.minZ, view.maxZ);
        const a = { step: (now) => { let t = U.clamp((now - t0) / ms, 0, 1); const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; const lz = Math.log(from.z) + (Math.log(tz) - Math.log(from.z)) * e; view.cam.z = Math.exp(lz); view.cam.x = from.x + (target.x - from.x) * e; view.cam.y = from.y + (target.y - from.y) * e; if (t >= 1) { res(); return false; } return true; } };
        this.anims = this.anims.filter((x) => x.view !== view); a.view = view; this.anims.push(a); this.requestRender(); });
    },
    // ---------- rendering ----------
    resize() { const st = $('#stage'); const r = st.getBoundingClientRect(); const dpr = MA.Speed.dpr();
      const W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr)); const same = this.canvas.width === W && this.canvas.height === H && this._dpr === dpr; this._dpr = dpr;
      for (const ed of [this.worldEd, this.townEd, this.intEd, this.caveEd, this.battleEd]) if (ed) { ed.view.vw = r.width; ed.view.vh = r.height; ed.view.dpr = dpr; }
      if (same) { this.needsRender = true; return; }
      for (const c of [this.canvas, this.ocv]) { c.width = Math.max(1, Math.round(r.width * dpr)); c.height = Math.max(1, Math.round(r.height * dpr)); c.style.width = r.width + 'px'; c.style.height = r.height + 'px'; }
      for (const ed of [this.worldEd, this.townEd, this.intEd, this.caveEd, this.battleEd]) if (ed) { ed.view.vw = r.width; ed.view.vh = r.height; ed.view.dpr = dpr; }
      // resizing clears the canvas: repaint straight away from the scene cache so it never flashes black (e.g. when a browser toolbar auto-hides)
      this.needsRender = true; if (this.ed && this._cache) { try { this.paint(performance.now()); this.needsRender = false; } catch (e) { console.error(e); } } },
    // requestRender: the map content changed (re-draw the scene). requestOverlay: only the cursor,
    // selection outline, drafts or camera changed (re-use the cached scene).
    // rect (optional): world-space [x0, y0, x1, y1] that changed; lets an edit re-draw only that part.
    requestRender(rect) { if (rect && (!this.sceneDirty || this._dirtyRect)) { const d = this._dirtyRect; this._dirtyRect = d ? [Math.min(d[0], rect[0]), Math.min(d[1], rect[1]), Math.max(d[2], rect[2]), Math.max(d[3], rect[3])] : rect.slice(); } else this._dirtyRect = null; this.sceneDirty = true; this.needsRender = true; },
    requestOverlay() { this.needsRender = true; },
    loop() {
      const run = this._loopRun = (this._loopRun || 0) + 1; // calling this again replaces the old loop
      const frame = (now) => { if (run !== this._loopRun) return; this._frameT = performance.now();
        if (this.anims.length) { this.anims = this.anims.filter((a) => { try { return a.step(now); } catch (e) { console.error(e); return false; } }); this.needsRender = true; this._zoomT = now; }
        const ed = this.ed; MA.Speed.frame(now, !!this._pointerDown || now - (this._zoomT || 0) < 180);
        if (ed) { const cam = ed.view.cam, L = this._drawn;
          const camMoved = !L || L.ed !== ed || L.x !== cam.x || L.y !== cam.y || L.z !== cam.z;
          const upgrade = this._cache && this._cache.stale && !this._pointerDown && now - this._cache.t > 220 && now - (this._zoomT || 0) > 200;
          if (this.needsRender || camMoved || upgrade) { this.needsRender = false;
            try { this.paint(now); this._drawn = { ed, x: cam.x, y: cam.y, z: cam.z }; this.drawMinimap(now); this.positionPopup(); const zt = Math.round(cam.z / this.baseZoom() * 100) + '%'; if (zt !== this._zt) { this._zt = zt; $('#zb-val').textContent = zt; } this.syncZoomBar(); } catch (e) { console.error(e); } } }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    },
    // The scene is drawn into an off-screen cache a margin larger than the view. Panning just
    // blits the cache; zooming shows a scaled copy until the wheel settles, then re-draws sharp.
    paint(now) {
      const ed = this.ed, v = ed.view, cam = v.cam, dpr = v.dpr || 1, M = 200; const ctx = this.ctx;
      const cw = Math.ceil(v.vw + 2 * M), ch = Math.ceil(v.vh + 2 * M);
      let c = this._cache;
      // the cache only grows (in 128px steps), so small viewport changes such as an auto-hiding toolbar reuse it without a full redraw
      if (!c || c.cw < cw || c.ch < ch || c.dpr !== dpr || c.cw > cw + 600 || c.ch > ch + 600) { const aw = Math.ceil(cw / 128) * 128, ah = Math.ceil(ch / 128) * 128; const cv = (c && c.cv) || document.createElement('canvas'); cv.width = Math.round(aw * dpr); cv.height = Math.round(ah * dpr); c = this._cache = { cv, cx: cv.getContext('2d', { alpha: false }), cw: aw, ch: ah, dpr, M, ed: null }; this.sceneDirty = true; }
      if (c.ed !== ed) this.sceneDirty = true;
      const place = () => { const s = cam.z / c.z; const ox = (c.x - cam.x) * cam.z + v.vw / 2 - s * c.cw / 2, oy = (c.y - cam.y) * cam.z + v.vh / 2 - s * c.ch / 2;
        const vx0 = -ox / s, vy0 = -oy / s, vx1 = (v.vw - ox) / s, vy1 = (v.vh - oy) / s, k = c.valid, e = 0.5;
        return { s, ox, oy, covered: vx0 >= k[0] - e && vy0 >= k[1] - e && vx1 <= k[2] + e && vy1 <= k[3] + e }; };
      // on a computer that needs long to draw this map (c.ms), the last picture is stretched further before it is drawn again
      const slow = c.ms > 50, zooming = now - (this._zoomT || 0) < (slow ? 260 : 180);
      const stretch = (s) => zooming && s !== 1 && (slow ? s > 0.12 && s < 8 : s > 0.4 && s < 2.6);
      const dr = this._dirtyRect;
      if (this.sceneDirty && dr && c.ed === ed && c.x === cam.x && c.y === cam.y && c.z === cam.z) { const z = cam.z; const X = (wx) => (wx - c.x) * z + c.cw / 2, Y = (wy) => (wy - c.y) * z + c.ch / 2; this.renderCache(c, [X(dr[0]), Y(dr[1]), X(dr[2]), Y(dr[3])]); }
      else if (this.sceneDirty && !this._pointerDown && c.ed === ed && ed.backdrop && c.valid && stretch(cam.z / c.z)) { if (!this._rest) this._rest = setTimeout(() => { this._rest = 0; this.requestOverlay(); }, 280); } // something changed while zooming (a name got its shadow): shown when the wheel rests
      else if (this.sceneDirty) this.renderCache(c, this._pointerDown || zooming);
      else { const p = place();
        // While the wheel is turning the last picture is stretched or shrunk, with the bare map round it. The real thing follows when it rests.
        const quick = stretch(p.s); if (quick && !this._rest) this._rest = setTimeout(() => { this._rest = 0; this.requestOverlay(); }, 280);
        if (!p.covered) { if (!(quick && ed.backdrop)) this.renderCache(c, zooming); }
        else if (p.s !== 1 && !quick) this.renderCache(c, zooming);
        else if (c.stale && !this._pointerDown && !zooming && now - c.t > 220) this.renderCache(c, false); }
      const p = place();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (p.s === 1) { ctx.imageSmoothingEnabled = false; ctx.drawImage(c.cv, Math.round(p.ox * dpr), Math.round(p.oy * dpr)); }
      else { if (p.covered || !ed.backdrop || !ed.backdrop(ctx)) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#2a1f17'; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height); } ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'low'; ctx.setTransform(p.s, 0, 0, p.s, p.ox * dpr, p.oy * dpr); ctx.drawImage(c.cv, 0, 0); ctx.setTransform(1, 0, 0, 1, 0, 0); }
      ctx.imageSmoothingEnabled = true;
      const o = this.octx; o.setTransform(1, 0, 0, 1, 0, 0); o.clearRect(0, 0, this.ocv.width, this.ocv.height); if (ed.renderOverlay) MA.draw.safe(o, () => ed.renderOverlay(o), 'a marking on this map');
    },
    renderCache(c, tight) {
      const ed = this.ed, v = ed.view, cam = v.cam, M = c.M, dpr = c.dpr; const vw = v.vw, vh = v.vh, t0 = performance.now();
      const mx = (c.cw - vw) / 2, my = (c.ch - vh) / 2; v.vw = c.cw; v.vh = c.ch; const x = c.cx; x.setTransform(1, 0, 0, 1, 0, 0); x.save();
      const part = Array.isArray(tight);
      if (part) { const r = tight; x.beginPath(); x.rect(Math.floor(r[0] * dpr) - 2, Math.floor(r[1] * dpr) - 2, Math.ceil((r[2] - r[0]) * dpr) + 4, Math.ceil((r[3] - r[1]) * dpr) + 4); x.clip(); }
      else if (tight) { x.beginPath(); x.rect(mx * dpr - 2, my * dpr - 2, vw * dpr + 4, vh * dpr + 4); x.clip(); }
      v.clipRect = part ? tight : null;
      try { MA.draw.safe(x, () => ed.render(x), 'part of this map'); } finally { x.restore(); v.vw = vw; v.vh = vh; v.clipRect = null; } // a fault here may not leave its clip on the shared sheet: every later map would be cut to it
      this.sceneDirty = false; this._dirtyRect = null; if (part) return;
      c.ed = ed; c.x = cam.x; c.y = cam.y; c.z = cam.z; c.t = performance.now(); c.ms = c.t - t0; c.stale = !!tight;
      c.valid = tight ? [mx, my, mx + vw, my + vh] : [0, 0, c.cw, c.ch];
    },
    baseZoom() { const b = this.ed.bounds(); return this.ed.view.fitZ(b.w, b.h, 0.94); },
    drawMinimap(now = performance.now()) {
      if ($('#minimap-wrap').classList.contains('hidden')) return; const c = this.mini, x = this.mctx; const dpr = window.devicePixelRatio || 1; const cw = c.clientWidth, ch = c.clientHeight; if (c.width !== cw * dpr) { c.width = cw * dpr; c.height = ch * dpr; }
      x.setTransform(dpr, 0, 0, dpr, 0, 0); x.fillStyle = '#2a1f17'; x.fillRect(0, 0, cw, ch);
      if (!this._miniCache || (this._miniCacheKey !== this.miniKey() && (!this._pointerDown || now - (this._miniT0 || 0) > 300))) { this._miniT0 = now; const mc = this._miniCache || document.createElement('canvas'); mc.width = cw * dpr; mc.height = ch * dpr; const mx = mc.getContext('2d'); mx.setTransform(dpr, 0, 0, dpr, 0, 0); mx.fillStyle = '#2a1f17'; mx.fillRect(0, 0, cw, ch); this._miniT = this.ed.drawMinimap(mx, cw, ch); this._miniCache = mc; this._miniCacheKey = this.miniKey(); }
      x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(this._miniCache, 0, 0); x.setTransform(dpr, 0, 0, dpr, 0, 0);
      const t = this._miniT; const v = this.ed.view.visible(); this.miniIdle(v); x.strokeStyle = '#ffd24a'; x.lineWidth = 1.5; x.strokeRect(t.ox + v.x0 * t.sc, t.oy + v.y0 * t.sc, (v.x1 - v.x0) * t.sc, (v.y1 - v.y0) * t.sc);
    },
    miniKey() { return this.mode + ':' + (this._miniVersion || 0) + ':' + (this.mode === 'interior' ? this.intEd.it.cur : ''); },
    // hover bubble with settlement info (world map)
    hoverTip(s, sx, sy) { const tip = $('#hovertip'); if (!tip) return;
      if (!s || this.transitioning || this._pointerDown || this.mode !== 'world') { tip.classList.add('hidden'); tip._id = null; return; }
      if (tip._id !== s.id || tip._ver !== this._miniVersion) { tip._id = s.id; tip._ver = this._miniVersion; tip.innerHTML = ''; const def = MA.SETTLEMENTS[s.type] || MA.SETTLEMENTS.village; const town = s.townId && this.world.towns && this.world.towns[s.townId];
        tip.appendChild(h('div', { class: 'ht-head' }, h('span', { class: 'ht-ico', html: MA.icon.svg(s.icon || def.icon) }), h('div', {}, h('div', { class: 'ht-name' }, s.name || 'Unnamed'), h('div', { class: 'ht-type' }, def.name + (s.hidden ? ' · hidden from players' : '')))));
        const nb = town ? (town.objects || []).filter((b) => b.kind === 'building').length : 0;
        tip.appendChild(h('div', { class: 'ht-town' }, town ? `Town designed${nb ? ' · ' + nb + ' buildings' : ''}` : 'Town not designed yet: a new one is generated when you enter'));
        if (s.notes) tip.appendChild(h('div', { class: 'ht-notes' }, s.notes.length > 160 ? s.notes.slice(0, 157) + '…' : s.notes));
        tip.appendChild(h('div', { class: 'ht-hint' }, 'Double-click to enter the town · click to select')); tip.classList.remove('hidden'); tip._size = [tip.offsetWidth, tip.offsetHeight]; }
      tip.classList.remove('hidden'); const [bw, bh] = tip._size || [240, 90]; const v = this.ed.view; let x = sx + 18, y = sy + 18; if (x + bw > v.vw - 6) x = sx - bw - 18; if (y + bh > v.vh - 6) y = sy - bh - 18; tip.style.transform = `translate(${Math.max(4, x)}px, ${Math.max(4, y)}px)`; },
    positionPopup() {
      const pop = $('#popup'); const p = this.ed.popup && this.ed.popup(); if (!p || this.transitioning) { pop.classList.add('hidden'); return; }
      pop.classList.remove('hidden'); if (pop._key !== p.title + p.button) { pop._size = null; pop.innerHTML = ''; pop.appendChild(h('div', { class: 'pop-title' }, p.title)); pop.appendChild(h('div', { class: 'pop-sub' }, p.sub)); pop.appendChild(h('button', { class: 'btn primary', onclick: (e) => { e.stopPropagation(); p.action(); } }, p.button)); pop._key = p.title + p.button; pop._action = p.action; }
      if (!pop._size) pop._size = [pop.offsetWidth, pop.offsetHeight]; const [bw, bh] = pop._size; const st = { width: this.ed.view.vw }; let x = U.clamp(p.x - bw / 2, 4, st.width - bw - 4), y = p.y - bh - 4; if (y < 4) y = p.y + 60; pop.style.transform = `translate(${x}px, ${y}px)`;
    },
    // ---------- input ----------
    bindCanvas() {
      const cv = this.canvas; let panning = null;
      const pos = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
      cv.addEventListener('contextmenu', (e) => e.preventDefault());
      cv.addEventListener('pointerdown', (e) => {
        if (this.transitioning) return; cv.setPointerCapture(e.pointerId); this._pointerDown = true; this.hoverTip(null); const [sx, sy] = pos(e); const v = this.ed.view;
        if (MA.Menu) MA.Menu.close(); if (e.button === 1 || e.button === 2 || (e.button === 0 && this.spaceDown)) { panning = { sx, sy, cam: { ...v.cam }, button: e.button, far: 0, t: performance.now() }; cv.style.cursor = 'grabbing'; e.preventDefault(); if (e.button === 2 && this.ed.draft) { this.ed.commitDraft(); } if (e.button === 2 && this.ed.lineDraft) { this.ed.finishLine(); } return; }
        if (e.button !== 0) return; const [wx, wy] = v.s2w(sx, sy); this.ed.pointerDown(e, wx, wy, sx, sy); this._miniVersion = (this._miniVersion || 0);
      });
      cv.addEventListener('pointermove', (e) => {
        const [sx, sy] = pos(e); const v = this.ed.view; const [wx, wy] = v.s2w(sx, sy);
        if (panning) { panning.far = Math.max(panning.far, Math.hypot(sx - panning.sx, sy - panning.sy)); v.cam.x = panning.cam.x - (sx - panning.sx) / v.cam.z; v.cam.y = panning.cam.y - (sy - panning.sy) / v.cam.z; this.requestOverlay(); return; }
        if (!this.transitioning) this.ed.pointerMove(e, wx, wy, sx, sy); $('#status-pos').textContent = this.ed.statusText(wx, wy);
      });
      const up = (e) => { this._pointerDown = false; if (panning) { const pn = panning; panning = null; cv.style.cursor = ''; if (pn.button === 2 && (pn.far < 8 || (pn.far < 20 && performance.now() - pn.t < 250)) && e.type === 'pointerup' && MA.Menu && !this.transitioning) { /* a click, even if the hand slipped a little */ Object.assign(this.ed.view.cam, pn.cam); const [qx, qy] = pos(e); const [wx2, wy2] = this.ed.view.s2w(qx, qy); MA.Menu.openMap(e.clientX, e.clientY, wx2, wy2); } this._miniVersion = (this._miniVersion || 0) + 1; return; } const [sx, sy] = pos(e); const [wx, wy] = this.ed.view.s2w(sx, sy); this.ed.pointerUp(e, wx, wy); this._miniVersion = (this._miniVersion || 0) + 1; this.requestRender(); };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
      cv.addEventListener('pointerleave', () => { this.ed.cursor = null; if (this.ed.hover) { this.ed.hover = null; this.canvas.style.cursor = ''; } this.hoverTip(null); this.requestOverlay(); });
      cv.addEventListener('dblclick', (e) => { const [sx, sy] = pos(e); const [wx, wy] = this.ed.view.s2w(sx, sy); this.ed.dblClick(e, wx, wy); });
      cv.addEventListener('wheel', (e) => { e.preventDefault(); if (this.transitioning) return; const [sx, sy] = pos(e); const f = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0016)); this.anims = this.anims.filter((a) => a.view !== this.ed.view); this.ed.view.zoomAt(sx, sy, f); this._zoomT = performance.now(); this.requestOverlay(); }, { passive: false });
      // drag and drop from palette
      const stage = $('#stage');
      stage.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
      stage.addEventListener('drop', (e) => { e.preventDefault(); const df = e.dataTransfer.files && e.dataTransfer.files[0]; if (df && /\.(dndmap|json|atlas)$/i.test(df.name)) { this.importProject(df); return; } const d = e.dataTransfer.getData('text/plain'); if (!d || !d.startsWith('ma:')) return; const [sx, sy] = pos(e); const [wx, wy] = this.ed.view.s2w(sx, sy); this.ed.dropItem(d.slice(3), wx, wy); this._miniVersion = (this._miniVersion || 0) + 1; });
      // minimap navigation
      const mm = this.mini; let mdrag = false; const mnav = (e) => { const r = mm.getBoundingClientRect(); const t = this._miniT; if (!t) return; const x = (e.clientX - r.left - t.ox) / t.sc, y = (e.clientY - r.top - t.oy) / t.sc; this.ed.view.cam.x = x; this.ed.view.cam.y = y; this.requestOverlay(); };
      mm.addEventListener('pointerdown', (e) => { mdrag = true; mm.setPointerCapture(e.pointerId); mnav(e); }); mm.addEventListener('pointermove', (e) => { if (mdrag) mnav(e); }); mm.addEventListener('pointerup', () => { mdrag = false; });
      mm.addEventListener('wheel', (e) => { e.preventDefault(); const v = this.ed.view; v.zoomAt(v.vw / 2, v.vh / 2, Math.exp(-e.deltaY * 0.0016)); this.requestRender(); }, { passive: false });
    },
    bindKeys() {
      document.addEventListener('keydown', (e) => {
        if (MA.Explore && MA.Explore.active) return; const tag = (e.target.tagName || '').toLowerCase(); const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable; if ($('.modal-back')) return; if (MA.wizard && MA.wizard.el) return;
        const mod = e.ctrlKey || e.metaKey;
        if (mod && (e.key === 's' || e.key === 'S')) { e.preventDefault(); this.saveNow().then(() => MA.dom.toast(MA.Safety && MA.Safety.linkedName ? 'Saved (and written to ' + MA.Safety.linkedName + ').' : 'Saved to this browser.')); return; }
        if (mod && (e.key === 'k' || e.key === 'K') && MA.Palette) { e.preventDefault(); MA.Palette.open(); return; }
        if (typing) return;
        if (mod && (e.key === 'z' || e.key === 'Z') && !e.shiftKey) { e.preventDefault(); this.undo(); return; }
        if (mod && ((e.key === 'y' || e.key === 'Y') || ((e.key === 'z' || e.key === 'Z') && e.shiftKey))) { e.preventDefault(); this.redo(); return; }
        if (e.key === ' ') { this.spaceDown = true; this.canvas.style.cursor = 'grab'; e.preventDefault(); return; }
        if (this.ed.keyDown(e)) { e.preventDefault(); return; }
        if (mod) return;
        const k = e.key.toLowerCase();
        if (k === 'v') this.setTool('select'); else if (k === 'h') this.setTool('pan'); else if (k === 'm') this.setTool('measure'); else if (k === 'l') this.setTool('label'); else if (k === 'e') this.setTool('eraser');
        else if (k === 'g') this.cycleGrid(); else if (k === 'n') this.toggleNight(); else if (k === '0') this.ed.fit(true);
        else if (k === '+' || k === '=') this.zoomBy(1.25); else if (k === '-' || k === '_') this.zoomBy(0.8);
        else if (k === 'escape') { if (this.ed.tool !== 'select') this.setTool('select'); } // Esc never leaves a view: that is the Back button's job
        else if (k === '?' || k === 'f1') { e.preventDefault(); this.help(); }
      });
      document.addEventListener('keyup', (e) => { if (e.key === ' ') { this.spaceDown = false; this.canvas.style.cursor = ''; } });
    },
    // bottom zoom slider: logarithmic between the editor's min and max zoom
    zoomToSlider(z) { const v = this.ed.view; const a = Math.log(v.minZ), b = Math.log(v.maxZ); return Math.round((Math.log(U.clamp(z, v.minZ, v.maxZ)) - a) / (b - a) * 1000); },
    sliderToZoom(t) { const v = this.ed.view; const a = Math.log(v.minZ), b = Math.log(v.maxZ); return Math.exp(a + (b - a) * t / 1000); },
    syncZoomBar() { const r = $('#zb-range'); if (!r || this._zbDrag || !this.ed) return; const t = this.zoomToSlider(this.ed.view.cam.z); if (+r.value !== t) r.value = t; },
    bindZoomBar() { const r = $('#zb-range'); if (!r) return;
      const apply = () => { if (this.transitioning) return; const v = this.ed.view; this.anims = this.anims.filter((a) => a.view !== v); v.zoomAt(v.vw / 2, v.vh / 2, this.sliderToZoom(+r.value) / v.cam.z); this._zoomT = performance.now(); this.needsRender = true; };
      r.addEventListener('input', apply); r.addEventListener('pointerdown', () => { this._zbDrag = true; }); const end = () => { this._zbDrag = false; this._zoomT = performance.now(); this.needsRender = true; };
      r.addEventListener('pointerup', end); r.addEventListener('change', end); r.addEventListener('blur', end);
      r.addEventListener('keydown', (e) => e.stopPropagation());
      $('#zb-in').onclick = () => this.zoomBy(1.3); $('#zb-out').onclick = () => this.zoomBy(1 / 1.3); $('#zb-fit').onclick = () => this.ed.fit(true);
      $('#zoombar').addEventListener('wheel', (e) => { e.preventDefault(); this.zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15); }, { passive: false }); },
    zoomBy(f) { const v = this.ed.view; this.animateCam(v, { x: v.cam.x, y: v.cam.y, z: v.cam.z * f }, 180); },
    undo() { if (this.ed.history.undo()) { this.requestRender(); this.updateUndoButtons(); this._miniVersion = (this._miniVersion || 0) + 1; } else MA.dom.toast('Nothing to undo.'); },
    redo() { if (this.ed.history.redo()) { this.requestRender(); this.updateUndoButtons(); this._miniVersion = (this._miniVersion || 0) + 1; } else MA.dom.toast('Nothing to redo.'); },
    updateUndoButtons() { if (!this.ed) return; $('#btn-undo').disabled = !this.ed.history.undoStack.length; $('#btn-redo').disabled = !this.ed.history.redoStack.length; },
    gridObj() { return this.mode === 'world' ? this.world.settings.grid : this.ed.settings.grid; },
    cycleGrid() { const g = this.gridObj(); g.type = g.type === 'none' ? 'square' : g.type === 'square' ? 'hex' : 'none'; if (this.mode === 'interior' && g.type !== 'none') g.size = 5; MA.dom.toast('Grid: ' + { none: 'off', square: 'square', hex: 'hexagonal' }[g.type]); this.changed(); this.updateTopbar(); UI.refreshPanel(); },
    toggleNight() { this.night = !this.night; this.updateTopbar(); this.requestRender(); },
    updateTopbar() {
      if (!this.world) return; const g = this.gridObj(); $('#btn-grid').classList.toggle('on', g.type !== 'none'); $('#btn-grid').title = 'Grid: ' + g.type + ' (G)';
      $('#btn-night').classList.toggle('on', this.night); $('#btn-night').innerHTML = MA.icon.svg(this.night ? 'moon' : 'sun') + '<span>' + (this.night ? 'Night' : 'Day') + '</span>';
      $('#btn-theme').innerHTML = MA.icon.svg('paint-bucket') + '<span>' + ({ parchment: 'Parchment', colour: 'Colour', inkwash: 'Ink & Wash', mono: 'Sketch', seachart: 'Sea Chart', vellum: 'Vellum' }[this.world.settings.theme] || 'Style') + '</span>';
      $('#btn-dm').classList.toggle('on', this.dmMode); $('#btn-dm').innerHTML = MA.icon.svg(this.dmMode ? 'eye-target' : 'hidden') + '<span>' + (this.dmMode ? 'DM view' : 'Player view') + '</span>';
      $('#mode-pill').textContent = { world: 'World Map Editor', town: 'Town Editor', interior: 'Building View', cave: 'Cave View', battle: 'Battle Map' }[this.mode];
      document.body.dataset.mode = this.mode; UI.updateBreadcrumb(); this._miniVersion = (this._miniVersion || 0) + 1;
    },
    bindTopbar() {
      const newMenu = $('#new-menu'); $('#btn-new').onclick = (e) => { e.stopPropagation(); const open = newMenu.classList.contains('hidden'); $('#export-menu').classList.add('hidden'); const sm = $('#save-menu'); if (sm) sm.classList.add('hidden'); newMenu.classList.toggle('hidden', !open); };
      $('#btn-new-world').onclick = () => this.newWorldDialog(); $('#btn-random-world').onclick = () => this.newWorldDialog(true); $('#btn-drawing').onclick = () => this.fromDrawing(); const bn = $('#brand-name'); if (bn) bn.title = 'D&D Map Builder v' + (window.MA_VERSION || 'dev'); $('#btn-wizard').onclick = () => MA.wizard.open(); $('#btn-presets').onclick = () => MA.Presets.gallery(); const bx = $('#btn-explore'); if (bx) bx.onclick = () => MA.Explore.open(this.world);
      $('#btn-open').onclick = () => UI.worldsDialog();
      $('#btn-save').onclick = (e) => { e.stopPropagation(); if (MA.Safety) MA.Safety.toggleMenu(); else this.saveNow(); };
      $('#btn-import').onclick = () => this.importProject();
      $('#btn-export').onclick = (e) => { e.stopPropagation(); newMenu.classList.add('hidden'); $('#export-menu').classList.toggle('hidden'); };
      document.addEventListener('click', () => { newMenu.classList.add('hidden'); $('#export-menu').classList.add('hidden'); const sm = $('#save-menu'); if (sm) sm.classList.add('hidden'); });
      $$('#export-menu button').forEach((b) => (b.onclick = () => { $('#export-menu').classList.add('hidden'); this.exportAs(b.dataset.fmt); }));
      $('#btn-undo').onclick = () => this.undo(); $('#btn-redo').onclick = () => this.redo();
      this.bindZoomBar();
      $('#btn-grid').onclick = () => this.cycleGrid();
      $('#btn-theme').onclick = () => { const s = this.world.settings; const ks = Object.keys(MA.THEMES); s.theme = ks[(ks.indexOf(s.theme) + 1) % ks.length]; this.worldEd.renderer.applyTheme(); this.worldEd.renderer.renderAll(); this.changed(); this.updateTopbar(); UI.buildToolbar(); UI.refreshPanel(); };
      $('#btn-night').onclick = () => this.toggleNight();
      $('#btn-dm').onclick = () => { this.dmMode = !this.dmMode; this.updateTopbar(); this.requestRender(); MA.dom.toast(this.dmMode ? 'DM view: hidden locations are shown.' : 'Player view: hidden locations are concealed.'); };
      $('#btn-settings').onclick = () => UI.setTab('map');
      $('#btn-help').onclick = () => this.help();
      $('#btn-minimap').onclick = () => { $('#minimap-wrap').classList.toggle('hidden'); this.requestRender(); };
      $$('.ptab').forEach((b) => (b.onclick = () => UI.setTab(b.dataset.tab)));
      const si = $('#search'), sr = $('#search-results');
      const run = () => { const q = si.value.trim(); sr.innerHTML = ''; if (!q) { sr.classList.add('hidden'); return; } const res = this.ed.search(q); sr.classList.remove('hidden'); if (!res.length) { sr.appendChild(h('div', { class: 'sr-empty' }, 'No matches')); return; } for (const r of res) sr.appendChild(h('button', { class: 'sr-item', onclick: () => { r.go(); sr.classList.add('hidden'); si.blur(); }, html: MA.icon.svg(r.icon) + `<span><b>${U.esc(r.label)}</b><small>${U.esc(r.sub)}</small></span>` })); };
      si.addEventListener('input', run); si.addEventListener('focus', run); si.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const f = sr.querySelector('.sr-item'); if (f) f.click(); } if (e.key === 'Escape') { si.value = ''; run(); si.blur(); } });
      document.addEventListener('mousedown', (e) => { if (!e.target.closest('.searchbox')) sr.classList.add('hidden'); });
    },
    async exportAs(fmt) {
      if (fmt === 'project') { await this.saveNow(); MA.storage.exportProject(this.world); MA.dom.toast('Project file (.dndmap) downloaded. Load it any time to keep editing.'); return; }
      MA.dom.toast('Rendering ' + fmt.toUpperCase() + '…'); await new Promise((r) => setTimeout(r, 30));
      const cv = this.ed.exportCanvas(); const nm = MA.storage.safeName(this.mode === 'world' ? this.world.name : this.mode === 'town' ? this.townEd.stl.name : this.mode === 'cave' ? (this.caveEd.marker.name || 'cave') : this.mode === 'battle' ? (this.battleEd.site.name || 'battle map') : (this.intEd.b.name || 'interior') + '_' + this.intEd.floor.name);
      if (this.night) { const c2 = cv.getContext('2d'); /* night already rendered via editor */ void c2; }
      if (fmt === 'png') await MA.storage.canvasToPNG(cv, nm + '.png'); else await MA.storage.canvasToPDF(cv, nm + '.pdf', nm.replace(/_/g, ' '));
      MA.dom.toast(fmt.toUpperCase() + ' exported.');
    },
    async importProject(file) {
      const f = file || await MA.storage.pickFile(MA.storage.ACCEPT); if (!f) return;
      try { const txt = await f.text(); const w = MA.storage.deserialize(txt); const list = await MA.storage.list(); if (list.some((m) => m.id === w.id)) { const keep = await MA.dom.modal({ title: 'World already exists', body: `<p>A world with this ID ("${U.esc(w.name)}") is already saved in this browser.</p>`, buttons: [{ label: 'Cancel', value: null }, { label: 'Import as a copy', value: 'copy' }, { label: 'Replace it', value: 'replace', danger: true }] }); if (!keep) return; if (keep === 'copy') { w.id = U.uid('world'); w.name += ' (imported)'; } else { try { await MA.storage.snapshot(await MA.storage.load(w.id), 'Before it was replaced by a loaded file', true); } catch (e2) { console.warn(e2); } } }
        if (this.dirty) await this.saveNow(); this.setWorld(w); await this.saveNow(); MA.dom.toast('Imported "' + w.name + '"'); } catch (e) { console.error(e); MA.dom.modal({ title: 'Import failed', body: `<p>${U.esc(e.message)}</p>` }); }
    },
    // pick a photo or scan of a hand-drawn map, then read it (sketch-import.js) with the Map Wizard behind it
    async fromDrawing() { if (!MA.SketchImport) return; const img = await MA.SketchImport.pickImage(); if (img) MA.SketchImport.open(img); },
    newWorldDialog(randomOnly) {
      const body = h('div', { class: 'form' });
      body.innerHTML = `${this.world ? `<p class="hint nw-safe">This makes a separate world. <b>${U.esc(this.world.name)}</b> stays as it is, and you can go back to it under Worlds.</p>` : ''}
        <label class="fld"><span>World name</span><input id="nw-name" type="text" value="${U.esc('The Realm of ' + MA.names.place(U.rng((Math.random() * 1e9) | 0)))}"></label>
        <label class="fld"><span>Map size</span><select id="nw-size"><option value="192x128">Small (192 × 128)</option><option value="320x220" selected>Medium (320 × 220)</option><option value="480x320">Large (480 × 320)</option><option value="640x440">Huge (640 × 440)</option><option value="custom">Custom…</option></select></label>
        <div class="row2 hidden" id="nw-custom"><label class="fld"><span>Width</span><input id="nw-w" type="number" min="64" max="1000" value="400"></label><label class="fld"><span>Height</span><input id="nw-h" type="number" min="48" max="1000" value="280"></label></div>
        <label class="fld"><span>Start with</span><select id="nw-start"><option value="random" selected>Random world (generated)</option><option value="ocean">Empty ocean (draw your own land)</option><option value="land">Blank continent</option></select></label>
        <div id="nw-rand">
          <label class="fld"><span>Landmass</span><select id="nw-land"><option value="continent">One great continent</option><option value="continents">Several continents</option><option value="pangaea">Supercontinent</option><option value="islands">Large islands</option><option value="archipelago">Archipelago</option></select></label>
          <label class="fld"><span>Land coverage <b id="nw-pct-v">42%</b></span><input id="nw-pct" type="range" min="15" max="75" value="42"></label>
          <label class="fld"><span>Climate</span><select id="nw-clim"><option value="0">Temperate</option><option value="-0.25">Cold north</option><option value="0.25">Warm south</option></select></label>
          <label class="fld"><span>Settlements</span><select id="nw-stl"><option value="auto">Automatic</option><option value="0">None</option><option value="6">Few (6)</option><option value="16">Some (16)</option><option value="32">Many (32)</option></select></label>
          <label class="fld chk"><input id="nw-riv" type="checkbox" checked><span>Rivers & lakes</span></label>
          <label class="fld chk"><input id="nw-roads" type="checkbox" checked><span>Roads between settlements</span></label>

          <label class="fld"><span>Seed (optional, for repeatable worlds)</span><input id="nw-seed" type="text" placeholder="random"></label>
        </div>
        <div class="nw-names"><div class="nw-names-t">Name things automatically</div>
          <label class="fld chk nw-r"><input id="nw-lbl" type="checkbox" checked><span>Kingdoms & seas</span></label>
          <label class="fld chk"><input id="nw-lmass" type="checkbox" checked><span>Continents & islands</span></label>
          <label class="fld chk"><input id="nw-feat" type="checkbox" checked><span>Mountain ranges, forests, deserts & marshes</span></label>
          <div class="nw-names-h">Untick to leave the map unnamed and add your own names with the Label tool.</div></div>
        <label class="fld"><span>Map style</span><select id="nw-theme"><option value="parchment">Traditional parchment</option><option value="colour">Colourful fantasy</option></select></label>`;
      MA.dom.modal({ title: randomOnly ? 'Generate a Random World' : 'Create a New World', body, buttons: [{ label: 'Cancel', value: null }, { label: 'Create World', primary: true, value: (box) => {
        const q = (id) => box.querySelector(id); let [W, H] = q('#nw-size').value === 'custom' ? [+q('#nw-w').value, +q('#nw-h').value] : q('#nw-size').value.split('x').map(Number); W = U.clamp(Math.round(W) || 320, 64, 1000); H = U.clamp(Math.round(H) || 220, 48, 1000);
        const start = q('#nw-start').value; const seedTxt = q('#nw-seed').value.trim(); const stl = q('#nw-stl').value;
        return { name: q('#nw-name').value.trim() || 'New World', W, H, random: start === 'random', blank: start, landType: q('#nw-land').value, landPct: +q('#nw-pct').value / 100, climate: +q('#nw-clim').value, settlements: stl === 'auto' ? undefined : +stl, rivers: q('#nw-riv').checked ? undefined : 0, roads: q('#nw-roads').checked, labels: q('#nw-lbl').checked, nameLand: q('#nw-lmass').checked, nameFeatures: q('#nw-feat').checked, seed: seedTxt ? (/^\d+$/.test(seedTxt) ? +seedTxt : U.hashStr(seedTxt)) : undefined, theme: q('#nw-theme').value };
      } }], onOpen: (box, closeM) => { const q = (id) => box.querySelector(id); q('#nw-size').onchange = () => q('#nw-custom').classList.toggle('hidden', q('#nw-size').value !== 'custom'); q('#nw-start').onchange = () => { const v = q('#nw-start').value; q('#nw-rand').classList.toggle('hidden', v !== 'random'); q('.nw-r').classList.toggle('hidden', v !== 'random'); q('.nw-names').classList.toggle('hidden', v === 'ocean'); }; q('#nw-pct').oninput = () => (q('#nw-pct-v').textContent = q('#nw-pct').value + '%'); if (randomOnly) q('#nw-start').parentElement.classList.add('hidden');
        else { const b = h('button', { class: 'wz-offer', type: 'button', html: MA.icon.svg('treasure-map') + '<span><b>Draw it yourself with the Map Wizard</b><br>Sketch the coastline, paint terrain, then name and place every city, kingdom and landmark.</span>' }); b.onclick = () => { const name = q('#nw-name').value.trim(); const sz = q('#nw-size').value; closeM(null); MA.wizard.open({ name: name || undefined, size: sz === 'custom' ? undefined : sz, theme: q('#nw-theme').value }); }; const b2 = h('button', { class: 'wz-offer', type: 'button', html: MA.icon.svg('scroll-unfurled') + '<span><b>Start from a prebuilt map</b><br>Pick one of ' + MA.PRESETS.length + ' fully named, ready-made worlds (frozen north, desert sultanate, pirate isles and more), then make it your own.</span>' }); b2.onclick = () => { closeM(null); MA.Presets.gallery(); }; box.querySelector('.modal-body').prepend(b2); box.querySelector('.modal-body').prepend(b); } } })
        .then(async (opt) => { if (!opt) return; if (this.dirty) await this.saveNow(); await this.createWorld(opt); MA.dom.toast('"' + opt.name + '" created and saved.'); });
    },
    help(first) {
      const k = (s) => `<kbd>${s}</kbd>`;
      MA.dom.modal({ title: first ? 'Welcome to D&D Map Builder' : 'Help & Shortcuts', wide: true, body: `
        <div class="help">
          <div><h3>Quick start</h3><ol>
            <li>A random world has been forged for you. Paint terrain with the <b>Terrain Brushes</b> and reshape coasts with the <b>Coastline</b> tools on the left.</li>
            <li>Place a settlement from <b>Settlements</b> (click the map or drag the button onto it).</li>
            <li><b>Double-click</b> a settlement (or select it and press <b>Enter Town</b>) to open the <b>Town Editor</b>.</li>
            <li>Place, move, rotate and resize buildings. Click any building to fill in its name, owner, NPCs, services, quests and notes on the right.</li>
            <li><b>Double-click a building</b> (or press <b>Open Interior</b>) to enter the <b>Building View</b> and furnish rooms, add floors, characters and important objects.</li>
            <li>Want to draw your own world? Press <b>Map Wizard</b> in the top bar to sketch a coastline, paint terrain and place every name yourself.</li>
            <li>Rather start from something ready-made? <b>Prebuilt Maps</b> has ${MA.PRESETS.length} fully named worlds you can open as they are or customise in the Map Wizard.</li>
            <li>Everything autosaves in this browser. Snapshots are kept as you work; the <b>Save</b> menu can restore them, keep a <b>.dndmap</b> file on your computer up to date, or recover a deleted world. Use <b>Export</b> for PNG or PDF.</li></ol></div>
          <div><h3>Navigation</h3><ul>
            <li>Mouse wheel: zoom · drag empty space, middle mouse, right-drag or ${k('Space')}+drag: pan</li><li><b>Right-click</b> anything for its menu (open, rename, lock, layers, delete…), or empty ground to add things there</li><li>${k('Ctrl')}+${k('K')}: search every place, building, character and tool</li>
            <li>Click the minimap to jump · ${k('0')} fit to screen · ${k('+')} ${k('-')} zoom</li>
            <li>${k('Esc')} cancel / deselect, then back to the Select tool. To go up a level, use the Back button at the top</li></ul>
          <h3>Shortcuts</h3><ul>
            <li>${k('Ctrl')}+${k('Z')} undo · ${k('Ctrl')}+${k('Y')} redo · ${k('Ctrl')}+${k('S')} save</li>
            <li>${k('V')} select · ${k('H')} pan · ${k('M')} measure · ${k('L')} label · ${k('E')} erase</li>
            <li>${k('G')} cycle grid (square / hex / off) · ${k('N')} day / night</li>
            <li>${k('R')} rotate 15° (${k('Shift')}+${k('R')} back) · ${k('Ctrl')}+${k('D')} duplicate · ${k('Del')} delete · arrow keys nudge</li>
            <li>${k('[')} ${k(']')} brush size · lines: click points, double-click or ${k('Enter')} to finish</li></ul>
          <h3>Water</h3><p>Pick a type under <b>Water</b> and draw: seas, lakes and ponds with a brush, rivers and streams as a line. Draw an outline and use the <b>Fill Bucket</b> to fill it. <b>River Source</b> lets the water find its own way down. Click any water to set its type, name, depth, banks and wildlife.</p>
          <h3>Armies & war</h3><p>Select an army and press ${k('O')} to give it orders, then ${k('P')} to run time. The bar at the top of the map sets the speed, and <b>War</b> opens the log and the realms. <b>Threat Map</b> in an army's panel shows where it is safe to go.</p>
          <h3>DM tools</h3><p>Mark settlements, buildings, markers and points of interest as <b>hidden</b>. Switch to <b>Player view</b> (top bar) to conceal them before sharing your screen or exporting.</p></div>
        </div>
        <p class="credits">D&D Map Builder v${window.MA_VERSION || 'dev'}. Icons by Lorc, Delapouite &amp; contributors from <b>game-icons.net</b>, licensed CC BY 3.0. Fonts: MedievalSharp, IM Fell English, Cinzel (SIL Open Font License). Everything is bundled, so the app works offline.</p>`, buttons: [{ label: 'Take the tour', value: () => { setTimeout(() => MA.Tour && MA.Tour.start(), 50); return true; } }, { label: first ? 'Start mapping' : 'Close', primary: true, value: true }] });
    },
  };
  window.addEventListener('DOMContentLoaded', () => app.init().catch((e) => { console.error(e); const l = $('#loading'); if (l) l.innerHTML = '<p>Something went wrong starting D&D Map Builder:<br>' + U.esc(e.message) + '</p>'; }));
})(window.MA);
