/* D&D Map Builder - world raster renderer (terrain bitmap + illustrated symbols) */
'use strict';
(function (MA) {
  const U = MA.util;
  const LAKE = MA.T.lake;

  MA.World = {
    create(name, W, H, seed) {
      const terrain = new Uint8Array(W * H); const elev = new Int8Array(W * H).fill(-40);
      return {
        id: U.uid('world'), name: name || 'New World', version: 1, created: Date.now(), updated: Date.now(), W, H, seed: seed || (Math.random() * 1e9) | 0,
        terrain, elev, settlements: [], lines: [], labels: [], markers: [], towns: {},
        settings: MA.World.defaultSettings(),
      };
    },
    defaultSettings() {
      return { theme: 'parchment', colors: {}, grid: { type: 'none', size: 10, opacity: 0.35, color: '#3a2817' }, milesPerCell: 5, night: false, compass: true, frame: true,
        layers: { terrain: true, symbols: true, rivers: true, roads: true, borders: true, settlements: true, labels: true, markers: true, grid: true } };
    },
    isLand(w, i) { return w.elev[i] > 0 && w.terrain[i] !== LAKE; },
    theme(w) { const base = MA.THEMES[w.settings.theme] || MA.THEMES.parchment; const t = Object.assign({}, base, { terrain: Object.assign({}, base.terrain) }); const c = w.settings.colors || {}; for (const k in c) { if (k in t.terrain) t.terrain[k] = c[k]; else if (k in t) t[k] = c[k]; } return t; },
  };

  const BAND = 32; // cells painted at a time: a big map in strips needs far less memory and is quicker

  class WorldRenderer {
    constructor(world, opts) { this.opts = opts || {}; this.setWorld(world); }
    setWorld(world) {
      this.world = world; const W = (this.W = world.W), H = (this.H = world.H);
      this.S = this.opts && this.opts.maxPx ? U.clamp(Math.floor(this.opts.maxPx / Math.max(W, H)), 2, 10) : U.clamp(Math.floor((this.opts && this.opts.live && MA.Speed.light() ? 2600 : 4096) / Math.max(W, H)), 4, 10);
      this.PW = W * this.S; this.PH = H * this.S;
      this.base = document.createElement('canvas'); this.base.width = this.PW; this.base.height = this.PH;
      this.sym = document.createElement('canvas'); this.sym.width = this.PW; this.sym.height = this.PH;
      this.bctx = this.base.getContext('2d'); this.sctx = this.sym.getContext('2d');
      this.dist = new Float32Array(W * H);
      // jitter lattices (cell space)
      const r = U.rng(world.seed ^ 0x5bd1e995);
      const mk = (sp) => { const gw = Math.ceil(W / sp) + 3, gh = Math.ceil(H / sp) + 3; const a = new Float32Array(gw * gh); for (let i = 0; i < a.length; i++) a[i] = r() * 2 - 1; return { a, gw, gh, sp }; };
      this.nA = mk(0.55); this.nB = mk(0.8); this.nC = mk(0.8); this.nD = mk(5);
      this.dirty = null; this.applyTheme(); this.renderAll();
    }
    lat(g, x, y) { const u = x / g.sp + 1, v = y / g.sp + 1; let x0 = Math.floor(u), y0 = Math.floor(v); const fx = u - x0, fy = v - y0; if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x0 > g.gw - 2) x0 = g.gw - 2; if (y0 > g.gh - 2) y0 = g.gh - 2; const i = y0 * g.gw + x0, a = g.a; const top = a[i] + (a[i + 1] - a[i]) * fx, bot = a[i + g.gw] + (a[i + g.gw + 1] - a[i + g.gw]) * fx; return top + (bot - top) * fy; }
    // the lattice position of every pixel along one axis, worked out once per region: the same sums as lat(), without the repeats
    latAxis(g, n, p0, size, count) { const I = new Int32Array(n), F = new Float64Array(n); for (let i = 0; i < n; i++) { const u = U.clamp((p0 + i + 0.5) / this.S - 0.5, 0, size - 1) / g.sp + 1; let k = Math.floor(u); F[i] = u - k; if (k < 0) k = 0; if (k > count - 2) k = count - 2; I[i] = k; } return { I, F }; }
    applyTheme() {
      this.theme = MA.World.theme(this.world);
      this.tcol = MA.TERRAIN.map((t) => U.hexToRgb(this.theme.terrain[t.key]));
      this.cShallow = U.hexToRgb(this.theme.shallow); this.cDeep = U.hexToRgb(this.theme.deep); this.cRipple = U.hexToRgb(this.theme.ripple); this.cInk = U.hexToRgb(this.theme.ink);
    }
    // chamfer distance to land (cells). Only values below ~5 are used (coast ripples), so a dirty
    // window plus a margin of 10 cells can be recomputed locally with the outside acting as fixed seeds.
    computeDist(rx0, ry0, rx1, ry1) {
      const { W, H } = this, w = this.world, D = this.dist, BIG = 99, R2 = 1.4142, E = w.elev, T = w.terrain;
      const x0 = rx0 === undefined ? 0 : Math.max(0, Math.floor(rx0) - 10), y0 = ry0 === undefined ? 0 : Math.max(0, Math.floor(ry0) - 10);
      const x1 = rx1 === undefined ? W : Math.min(W, Math.ceil(rx1) + 10), y1 = ry1 === undefined ? H : Math.min(H, Math.ceil(ry1) + 10);
      if (x1 <= x0 || y1 <= y0) return;
      for (let y = y0; y < y1; y++) for (let x = x0, i = y * W + x0; x < x1; x++, i++) D[i] = (E[i] > 0 && T[i] !== LAKE) ? 0 : BIG;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = y * W + x; let d = D[i]; if (d === 0) continue; if (x > 0) d = Math.min(d, D[i - 1] + 1); if (y > 0) { d = Math.min(d, D[i - W] + 1); if (x > 0) d = Math.min(d, D[i - W - 1] + R2); if (x < W - 1) d = Math.min(d, D[i - W + 1] + R2); } if (x < W - 1 && x === x1 - 1) d = Math.min(d, D[i + 1] + 1); if (y < H - 1 && y === y1 - 1) d = Math.min(d, D[i + W] + 1); D[i] = d; }
      for (let y = y1 - 1; y >= y0; y--) for (let x = x1 - 1; x >= x0; x--) { const i = y * W + x; let d = D[i]; if (d === 0) continue; if (x < W - 1) d = Math.min(d, D[i + 1] + 1); if (y < H - 1) { d = Math.min(d, D[i + W] + 1); if (x < W - 1) d = Math.min(d, D[i + W + 1] + R2); if (x > 0) d = Math.min(d, D[i + W - 1] + R2); } if (x > 0 && x === x0) d = Math.min(d, D[i - 1] + 1); if (y > 0 && y === y0) d = Math.min(d, D[i - W] + 1); D[i] = d; }
    }
    // pad: cells around the change whose pixels can change (7 when the coastline moved: ripples and ink; 3 otherwise)
    markDirty(x0, y0, x1, y1, pad = 7) { const d = this.dirty; if (!d) this.dirty = [x0, y0, x1, y1, pad]; else { d[0] = Math.min(d[0], x0); d[1] = Math.min(d[1], y0); d[2] = Math.max(d[2], x1); d[3] = Math.max(d[3], y1); d[4] = Math.max(d[4], pad); } }
    flush() { if (!this.dirty) return false; const [x0, y0, x1, y1, pad] = this.dirty; this.dirty = null; if (pad >= 7) this.computeDist(x0 - 8, y0 - 8, x1 + 8, y1 + 8); this.renderRegion(x0 - pad, y0 - pad, x1 + pad + 1, y1 + pad + 1); return true; }
    renderAll() { this.dirty = null; this.computeDist(); if (this.opts.live) this.startPass(); else this.renderRegion(0, 0, this.W, this.H); }
    // ---------- painting a whole map without freezing the app ----------
    // The editor's map (opts.live) shows a soft preview straight away, then sharpens piece by piece, starting with the part on
    // screen. opts.live = { current(renderer), centre(), painted(rect), done() }. finish() completes it at once, for exports.
    startPass() {
      if (!this.sheet && !this.opts.live.unseen) this.preview(); /* unseen: nobody looks at it before it is finished */ this.stopPass(); const n = Math.max(8, Math.round(320 / this.S)), todo = []; const [mx, my] = this.opts.live.centre() || [this.W / 2, this.H / 2];
      for (let y = 0; y < this.H; y += n) for (let x = 0; x < this.W; x += n) todo.push({ x0: x, y0: y, x1: Math.min(this.W, x + n), y1: Math.min(this.H, y + n), d: Math.hypot(x + n / 2 - mx, y + n / 2 - my) });
      this.pass = { todo: todo.sort((a, b) => b.d - a.d), rect: null, shown: performance.now(), timer: setTimeout(() => this.stepPass(), 0) };
    }
    stopPass() { if (this.pass) clearTimeout(this.pass.timer); this.pass = null; }
    paintTile(t) { this.renderBase(t.x0, t.y0, t.x1, t.y1); this.renderSymbols(t.x0, t.y0, t.x1, t.y1); this.composite(t.x0, t.y0, t.x1, t.y1); }
    stepPass() {
      const p = this.pass, live = this.opts.live; if (!p) return; if (!live.current(this)) { this.stopPass(); return; } if (live.busy && live.busy()) { p.timer = setTimeout(() => this.stepPass(), 90); return; }
      const a = MA.app, ms = a && (a._pointerDown || performance.now() - (a._zoomT || 0) < 200) ? 7 : 20; // shorter turns while someone zooms or drags
      const t0 = performance.now(); do { const t = p.todo.pop(); this.paintTile(t); const r = p.rect; p.rect = r ? [Math.min(r[0], t.x0), Math.min(r[1], t.y0), Math.max(r[2], t.x1), Math.max(r[3], t.y1)] : [t.x0, t.y0, t.x1, t.y1]; } while (p.todo.length && performance.now() - t0 < ms);
      const last = !p.todo.length; if (last || performance.now() - p.shown > Math.max(150, 4 * ((a && a._cache && a._cache.ms) || 0))) { live.painted(p.rect); p.rect = null; p.shown = performance.now(); }
      if (last) { this.pass = null; live.done(); } else p.timer = setTimeout(() => this.stepPass(), 0);
    }
    finish() { const p = this.pass; if (!p) return this; this.stopPass(); for (const t of p.todo) this.paintTile(t); this.opts.live.painted(null); this.opts.live.done(); return this; }
    // the whole map at low resolution, without symbols, stretched over the full-size sheets
    preview() {
      const s = U.clamp(Math.floor(Math.sqrt(1.2e6 / (this.W * this.H))), 1, 4); const c = document.createElement('canvas'); c.width = this.W * s; c.height = this.H * s;
      const P = Object.create(this); P.S = s; P.bctx = c.getContext('2d'); for (let y = 0; y < this.H; y += BAND) P.renderBase(0, y, this.W, Math.min(this.H, y + BAND));
      this.bctx.imageSmoothingQuality = 'medium'; this.bctx.drawImage(c, 0, 0, this.PW, this.PH); this.composite(0, 0, this.W, this.H);
    }
    renderRegion(cx0, cy0, cx1, cy1) {
      cx0 = U.clamp(Math.floor(cx0), 0, this.W); cy0 = U.clamp(Math.floor(cy0), 0, this.H); cx1 = U.clamp(Math.ceil(cx1), 0, this.W); cy1 = U.clamp(Math.ceil(cy1), 0, this.H);
      if (cx1 <= cx0 || cy1 <= cy0) return;
      for (let y = cy0; y < cy1; y += BAND) this.renderBase(cx0, y, cx1, Math.min(cy1, y + BAND)); this.renderSymbols(cx0, cy0, cx1, cy1); this.composite(cx0, cy0, cx1, cy1);
    }
    // pre-composited sheet (terrain + symbols + vignette) and half / quarter mip levels, so a frame
    // draws one image of a sensible size instead of two full-resolution ones plus a gradient.
    composite(cx0, cy0, cx1, cy1) {
      const S = this.S, PW = this.PW, PH = this.PH;
      if (!this.sheet) { this.sheet = document.createElement('canvas'); this.sheet.width = PW; this.sheet.height = PH; this.shctx = this.sheet.getContext('2d');
        this.mips = [2, 4].map((f) => { const c = document.createElement('canvas'); c.width = Math.ceil(PW / f); c.height = Math.ceil(PH / f); const x = c.getContext('2d'); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'low'; return { c, x, f }; }); }
      const x0 = cx0 * S, y0 = cy0 * S, w = (cx1 - cx0) * S, h = (cy1 - cy0) * S; const c = this.shctx;
      c.drawImage(this.base, x0, y0, w, h, x0, y0, w, h); c.drawImage(this.sym, x0, y0, w, h, x0, y0, w, h);
      if (this.world.settings.theme === 'parchment') { const W = PW, H = PH; const g = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75); g.addColorStop(0, 'rgba(90,60,20,0)'); g.addColorStop(1, 'rgba(90,60,20,0.28)'); c.fillStyle = g; c.fillRect(x0, y0, w, h); }
      let src = this.sheet, sf = 1;
      for (const m of this.mips) { const k = m.f / sf; const mx0 = Math.floor(x0 / m.f), my0 = Math.floor(y0 / m.f), mx1 = Math.min(m.c.width, Math.ceil((x0 + w) / m.f)), my1 = Math.min(m.c.height, Math.ceil((y0 + h) / m.f));
        m.x.drawImage(src, mx0 * k, my0 * k, (mx1 - mx0) * k, (my1 - my0) * k, mx0, my0, mx1 - mx0, my1 - my0); src = m.c; sf = m.f; }
    }
    // best image for a given number of screen pixels per bitmap pixel
    sheetFor(ratio) { if (!this.sheet) return { img: this.base, q: 'medium' }; if (ratio >= 0.7) return { img: this.sheet, q: ratio >= 1 ? 'low' : 'medium' }; if (ratio >= 0.35) return { img: this.mips[0].c, q: 'low' }; return { img: this.mips[1].c, q: ratio >= 0.175 ? 'low' : 'medium' }; }
    renderBase(cx0, cy0, cx1, cy1) {
      const { W, H, S, world } = this; const E = world.elev, T = world.terrain, D = this.dist;
      const px0 = cx0 * S, py0 = cy0 * S, px1 = cx1 * S, py1 = cy1 * S; const mg = this.wWalls ? Math.ceil(0.24 * S) + 3 : 2; const rw = px1 - px0 + 2 * mg, rh = py1 - py0 + 2 * mg; // margin around the region: walled shores look further for land
      const V = new Float32Array(rw * rh), TT = new Uint8Array(rw * rh), WAT = new Uint8Array(rw * rh);
      const nA = this.nA, nB = this.nB, nC = this.nC, nD = this.nD, aA = nA.a, aB = nB.a, aC = nC.a, aD = nD.a, gA = nA.gw, gB = nB.gw, gD = nD.gw; // nB and nC share one lattice layout
      const ax = (g) => this.latAxis(g, rw, px0 - mg, W, g.gw), ay = (g) => this.latAxis(g, rh, py0 - mg, H, g.gh);
      const { I: iAx, F: fAx } = ax(nA), { I: iAy, F: fAy } = ay(nA), { I: iBx, F: fBx } = ax(nB), { I: iBy, F: fBy } = ay(nB), { I: iDx, F: fDx } = ax(nD), { I: iDy, F: fDy } = ay(nD);
      const lerp2 = (a, i, gw, fx, fy) => { const top = a[i] + (a[i + 1] - a[i]) * fx, bot = a[i + gw] + (a[i + gw + 1] - a[i + gw]) * fx; return top + (bot - top) * fy; };
      // the fine noise of a row is worked out in one go (carto.js)
      const FN = this.fine ? [0, 1, 2].map(() => new Float64Array(rw)) : null, CU = FN && Float64Array.from({ length: rw }, (_, i) => U.clamp((px0 - mg + i + 0.5) / S - 0.5, 0, W - 1)), F0 = FN && FN[0], F1 = FN && FN[1], F2 = FN && FN[2]; if (FN) this.smoothFresh();
      for (let j = 0; j < rh; j++) {
        const py = py0 - mg + j; const wv = (py + 0.5) / S - 0.5;
        if (FN) { const v = U.clamp(wv, 0, H - 1); this.fineRow(F0, CU, 0, v, rw); this.fineRow(F1, CU, 31.7, v, rw); this.fineRow(F2, CU, 0, v + 17.3, rw); }
        let y0 = Math.floor(wv); let fy = wv - y0; if (y0 < 0) { y0 = 0; fy = 0; } if (y0 >= H - 1) { y0 = H - 2; fy = wv >= H - 1 ? 1 : fy; }
        for (let i = 0; i < rw; i++) {
          const px = px0 - mg + i; const u = (px + 0.5) / S - 0.5;
          let x0 = Math.floor(u); let fx = u - x0; if (x0 < 0) { x0 = 0; fx = 0; } if (x0 >= W - 1) { x0 = W - 2; fx = u >= W - 1 ? 1 : fx; }
          const k = y0 * W + x0; const e00 = E[k], e10 = E[k + 1], e01 = E[k + W], e11 = E[k + W + 1];
          const t = e00 + (e10 - e00) * fx, b = e01 + (e11 - e01) * fx; let e = t + (b - t) * fy;
          const cu = U.clamp(u, 0, W - 1), cv = U.clamp(wv, 0, H - 1);
          e += lerp2(aA, iAy[j] * gA + iAx[i], gA, fAx[i], fAy[j]) * 4.5; if (FN && e > -14 && e < 14) e += F0[i];
          const idx = j * rw + i; V[idx] = e;
          const kB = iBy[j] * gB + iBx[i]; let tx = cu + lerp2(aB, kB, gB, fBx[i], fBy[j]) * 0.7, ty = cv + lerp2(aC, kB, gB, fBx[i], fBy[j]) * 0.7; if (FN) { tx += F1[i] * 0.11; ty += F2[i] * 0.11; } tx = Math.round(tx); ty = Math.round(ty);
          tx = tx < 0 ? 0 : tx >= W ? W - 1 : tx; ty = ty < 0 ? 0 : ty >= H ? H - 1 : ty;
          const tt = T[ty * W + tx]; TT[idx] = tt; WAT[idx] = (e <= 0 || tt === LAKE) ? 1 : 0;
        }
      }
      if (this.finePass) this.finePass(px0 - mg, py0 - mg, rw, rh, V, TT, WAT); // brush work finer than a cell (js/water-fine.js)
      const img = this.bctx.createImageData(px1 - px0, py1 - py0); const P = img.data;
      const tcol = this.tcol, sh = this.cShallow, dp = this.cDeep, rp = this.cRipple, ink = this.cInk;
      const lw = 0.55 / S + 0.02; const rings = [1.05, 1.75, 2.6, 3.7]; const ringA = [0.75, 0.55, 0.38, 0.22];
      const sE = this._sE = this.shadeElev ? this.shadeElev(cx0, cy0, cx1, cy1) : E;
      const CUT = MA.Water && MA.Water.cutsOf ? MA.Water.cutsOf(world) : null; const WT = this.wt, WM = this.wMask, WI = this.wInfo || []; const w1 = Math.max(1, Math.round(0.17 * S)), w2 = w1 + Math.max(1, Math.round(0.05 * S));
      const CL = MA.T.cliffs, FARM = MA.T.farmland, BEACH = MA.T.beach;
      const LK = this.look, SN = LK && MA.Seasons.coverBlock(world, cx0, cy0, cx1, cy1), ICE = MA.Seasons && MA.Seasons.ice(world), IL = LK || (ICE && MA.Seasons.iceLook(this.theme)); // winter snow and frozen lakes (js/seasons.js)
      // the crinkled shore reaches a little past the cells of a lake: that rim takes the lake's own colour
      const RIM = new Map(), nearBody = (at) => { let v = RIM.get(at); if (v !== undefined) return v; v = null; let bd = 99; const X = at % W, Y = (at / W) | 0; for (let y = Math.max(0, Y - 3); y <= Math.min(H - 1, Y + 3); y++) for (let x = Math.max(0, X - 3); x <= Math.min(W - 1, X + 3); x++) { const q = WI[WM[y * W + x]], d = (x - X) ** 2 + (y - Y) ** 2; if (q && d < bd) { bd = d; v = q.tint; } } RIM.set(at, v); return v; };
      for (let py = py0; py < py1; py++) {
        const j = py - py0 + mg; const wv = (py + 0.5) / S - 0.5;
        for (let px = px0; px < px1; px++) {
          const i = px - px0 + mg; const idx = j * rw + i; const e = V[idx]; const tt = TT[idx]; const water = WAT[idx];
          let r, g, b; const u = (px + 0.5) / S - 0.5;
          if (water) {
            // one kind of water: colour from its depth (js/water.js), then ripple lines by distance to the shore
            const cu = U.clamp(u, 0, W - 1), cv = U.clamp(wv, 0, H - 1); const x0 = Math.min(Math.floor(cu), W - 2), y0 = Math.min(Math.floor(cv), H - 2); const fx = cu - x0, fy = cv - y0; const k = y0 * W + x0; const nl = lerp2(aA, iAy[j] * gA + iAx[i], gA, fAx[i], fAy[j]);
            let dpth; if (WT) { const t0 = WT[k] + (WT[k + 1] - WT[k]) * fx, t1 = WT[k + W] + (WT[k + W + 1] - WT[k + W]) * fx; dpth = U.clamp((t0 + (t1 - t0) * fy) * (1 - nl * 0.1), 0, 1); } else dpth = tt === LAKE && e > 0 ? 0.3 : U.clamp(-e / 55, 0, 1);
            r = sh[0] + (dp[0] - sh[0]) * dpth; g = sh[1] + (dp[1] - sh[1]) * dpth; b = sh[2] + (dp[2] - sh[2]) * dpth;
            let bi = null, rim = null; if (WM) { const n0 = fx < 0.5 ? 0 : 1, m0 = fy < 0.5 ? 0 : W; const at = WM[k + n0 + m0] ? k + n0 + m0 : WM[k + (1 - n0) + m0] ? k + (1 - n0) + m0 : WM[k + n0 + (W - m0)] ? k + n0 + (W - m0) : k + (1 - n0) + (W - m0); bi = WI[CUT && WM[at] ? MA.Water.exact(world, u + 0.5, wv + 0.5, WM[at], at, CUT) : WM[at]]; if (!bi && this.wTints) rim = nearBody(k + n0 + m0); }
            if (rim || (bi && bi.tint)) { const c = rim || bi.tint, q = 1 - dpth * 0.45; r += (c[0] - r) * q; g += (c[1] - g) * q; b += (c[2] - b) * q; }
            const d0 = D[k] + (D[k + 1] - D[k]) * fx, d1 = D[k + W] + (D[k + W + 1] - D[k + W]) * fx; const d = d0 + (d1 - d0) * fy + nl * 0.12;
            const iced = ICE && ICE[k + (fx < 0.5 ? 0 : 1) + (fy < 0.5 ? 0 : W)]; // ice, with a few long cracks where the slow noise crosses zero
            if (iced) { const n5 = lerp2(aD, iDy[j] * gD + iDx[i], gD, fDx[i], fDy[j]) + nl * 0.07, cr = Math.max(0, 1 - Math.abs(n5) / 0.022, 0.8 - Math.abs(n5 - 0.42) / 0.018), q = 1 - dpth * 0.12; r = IL.ice[0] * q; g = IL.ice[1] * q; b = IL.ice[2] * q; r += (IL.crack[0] - r) * cr * 0.6; g += (IL.crack[1] - g) * cr * 0.6; b += (IL.crack[2] - b) * cr * 0.6; }
            else if (d < 4.4) { const gx = (D[k + 1] - D[k]) * (1 - fy) + (D[k + W + 1] - D[k + W]) * fy, gy = (D[k + W] - D[k]) * (1 - fx) + (D[k + W + 1] - D[k + 1]) * fx, gl = Math.sqrt(gx * gx + gy * gy), keep = U.clamp((gl - 0.22) / 0.3, 0, 1); /* in the middle of a small lake the distance hardly changes, and a line there would spread into a patch */ if (keep) for (let q = 0; q < 4; q++) { const dd = Math.abs(d - rings[q]) / Math.min(1, gl); if (dd < lw) { const a = ringA[q] * (1 - dd / lw) * 0.9 * keep; r += (rp[0] - r) * a; g += (rp[1] - g) * a; b += (rp[2] - b) * a; } } }
            // a walled shore: a band of dressed stone, brick or timber with an ink line on the water side
            if (bi && bi.wall && d < 1.6) { let hit = 0; for (const [q, v] of [[w1, 1], [w2, 2]]) { const dg = Math.round(q * 0.7); if (!WAT[idx - q] || !WAT[idx + q] || !WAT[idx - rw * q] || !WAT[idx + rw * q] || !WAT[idx - dg - rw * dg] || !WAT[idx + dg - rw * dg] || !WAT[idx - dg + rw * dg] || !WAT[idx + dg + rw * dg]) { hit = v; break; } } if (hit) { const c = hit === 1 ? bi.wall : ink; r = c[0]; g = c[1]; b = c[2]; } }
            // shoreline darkening on water side
            if (!WAT[idx - 1] || !WAT[idx + 1] || !WAT[idx - rw] || !WAT[idx + rw]) { r = r * 0.55 + ink[0] * 0.45; g = g * 0.55 + ink[1] * 0.45; b = b * 0.55 + ink[2] * 0.45; }
          } else {
            const c = tcol[tt]; r = c[0]; g = c[1]; b = c[2];
            if (tt === FARM) { const fxk = Math.floor(u / 2.3 + 0.37 * Math.floor(wv / 1.7)), fyk = Math.floor(wv / 1.7); const hv = U.hash2(fxk, fyk, 7); const m = 0.88 + hv * 0.2; r *= m; g *= m * (hv > 0.7 ? 1.04 : 1); b *= m * (hv < 0.3 ? 0.9 : 1); const ex = (u / 2.3 + 0.37 * fyk) % 1, ey = (wv / 1.7) % 1; if (ex < 0.05 || ey < 0.06) { r *= 0.78; g *= 0.82; b *= 0.72; } }
            // hillshade
            const cu = U.clamp(u, 0, W - 1), cv = U.clamp(wv, 0, H - 1); const x0 = Math.min(Math.floor(cu), W - 2), y0 = Math.min(Math.floor(cv), H - 2); const fx = cu - x0, fy = cv - y0; const k = y0 * W + x0;
            let gx, gy; if (this.fine) { const g = this.smoothGrad(x0, y0, fx, fy); gx = g[0]; gy = g[1]; } else { gx = (sE[k + 1] - sE[k]) * (1 - fy) + (sE[k + W + 1] - sE[k + W]) * fy; gy = (sE[k + W] - sE[k]) * (1 - fx) + (sE[k + W + 1] - sE[k + 1]) * fx; }
            if (SN) { const a = SN.a, m = (y0 - SN.y0) * SN.w + x0 - SN.x0, s0 = a[m] + (a[m + 1] - a[m]) * fx, s1 = a[m + SN.w] + (a[m + SN.w + 1] - a[m + SN.w]) * fx, sn = s0 + (s1 - s0) * fy; if (sn > 0.02) { const nl = lerp2(aA, iAy[j] * gA + iAx[i], gA, fAx[i], fAy[j]), n5 = lerp2(aD, iDy[j] * gD + iDx[i], gD, fDx[i], fDy[j]); const q = U.clamp((sn - 0.42 + nl * 0.13 + n5 * 0.2 + (this.fine ? this.fineN(cu, cv) * 0.05 : 0)) * 2.6 + 0.3, 0, 1) * 0.9; r += (LK.snow[0] - r) * q; g += (LK.snow[1] - g) * q; b += (LK.snow[2] - b) * q; } }
            const shd = U.clamp(-(gx + gy) * 0.006, -0.12, 0.12); r *= 1 + shd; g *= 1 + shd; b *= 1 + shd;
            if (tt === BEACH || tt === MA.T.desert) { if (U.hash2(px, py, 3) > 0.93) { r *= 0.82; g *= 0.8; b *= 0.75; } }
            // coast ink line
            let nearW = WAT[idx - 1] | WAT[idx + 1] | WAT[idx - rw] | WAT[idx + rw];
            if (!nearW && this.fine && S >= 40) nearW = WAT[idx - 2] | WAT[idx + 2] | WAT[idx - rw * 2] | WAT[idx + rw * 2];
            if (!nearW && (WAT[idx - rw - 1] | WAT[idx - rw + 1] | WAT[idx + rw - 1] | WAT[idx + rw + 1])) nearW = 2;
            if (nearW) { const a = nearW === 1 ? 0.92 : 0.5; r += (ink[0] - r) * a; g += (ink[1] - g) * a; b += (ink[2] - b) * a; }
            else if (tt === CL) { const n2 = WAT[idx - 2] | WAT[idx + 2] | WAT[idx - rw * 2] | WAT[idx + rw * 2]; if (n2) { r = ink[0]; g = ink[1]; b = ink[2]; } }
          }
          // paper grain + stains
          const gr = 1 + (U.hash2(px, py, 11) - 0.5) * 0.07 + lerp2(aD, iDy[j] * gD + iDx[i], gD, fDx[i], fDy[j]) * 0.045;
          const o = ((py - py0) * (px1 - px0) + (px - px0)) * 4; P[o] = r * gr; P[o + 1] = g * gr; P[o + 2] = b * gr; P[o + 3] = 255;
        }
      }
      this.bctx.putImageData(img, px0, py0);
    }
    // ---------- illustrated symbols ----------
    renderSymbols(cx0, cy0, cx1, cy1) {
      const { S, W, H, world } = this; const ctx = this.sctx; const th = this.theme;
      ctx.save(); ctx.beginPath(); ctx.rect(cx0 * S, cy0 * S, (cx1 - cx0) * S, (cy1 - cy0) * S); ctx.clip(); ctx.clearRect(cx0 * S, cy0 * S, (cx1 - cx0) * S, (cy1 - cy0) * S);
      ctx.scale(S, S); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      const M = 4; const E = world.elev, T = world.terrain; const ink = th.ink;
      const TK = MA.TERRAIN.map((t) => t.key);
      for (let cy = Math.max(0, cy0 - M); cy < Math.min(H, cy1 + M); cy++) {
        const glyphs = [];
        for (let cx = Math.max(0, cx0 - M); cx < Math.min(W, cx1 + M); cx++) {
          const i = cy * W + cx; if (this.fineTrees) this.fineTrees(cx, cy, th, glyphs); if (E[i] <= 2) continue; const t = T[i]; if (t === LAKE) continue;
          const h = (k) => U.hash2(cx, cy, k + world.seed % 1000);
          const key = TK[t];
          // avoid drawing big glyphs right on the coastline
          const coastal = this.dist[i] === 0 && ((cx > 0 && !MA.World.isLand(world, i - 1)) || (cx < W - 1 && !MA.World.isLand(world, i + 1)) || (cy > 0 && !MA.World.isLand(world, i - W)) || (cy < H - 1 && !MA.World.isLand(world, i + W)));
          switch (key) {
            case 'forest': { const n = h(1) < 0.55 ? 2 : 1; for (let q = 0; q < n; q++) glyphs.push({ y: cy + 0.2 + h(2 + q) * 0.7, f: 'tree', x: cx + 0.15 + h(5 + q) * 0.7, r: 0.4 + h(8 + q) * 0.16, c: th.tree, cd: th.treeDark, con: h(11 + q) < 0.12 }); break; }
            case 'ancient': { for (let q = 0; q < 2; q++) glyphs.push({ y: cy + 0.1 + h(2 + q) * 0.8, f: 'tree', x: cx + 0.1 + h(5 + q) * 0.8, r: 0.5 + h(8 + q) * 0.2, c: th.treeDark, cd: U.shade(th.treeDark, -0.3), con: h(11 + q) < 0.35 }); break; }
            case 'valley': if (h(1) < 0.07) glyphs.push({ y: cy + 0.5, f: 'tree', x: cx + 0.5, r: 0.35, c: th.tree, cd: th.treeDark }); else if (h(2) < 0.1) glyphs.push({ y: cy + 0.5, f: 'tuft', x: cx + h(3), s: 0.5 }); break;
            case 'grass': if (h(1) < 0.09) glyphs.push({ y: cy + h(2), f: 'tuft', x: cx + h(3), s: 0.55 }); break;
            case 'plains': if (h(1) < 0.04) glyphs.push({ y: cy + h(2), f: 'tuft', x: cx + h(3), s: 0.45 }); break;
            case 'hills': if (!coastal && h(1) < 0.3) glyphs.push({ y: cy + 0.6 + h(2) * 0.3, f: 'hill', x: cx + 0.5 + (h(3) - 0.5) * 0.6, s: 1.5 + h(4) * 0.8 }); break;
            case 'mountains': if (!coastal && h(1) < 0.42) glyphs.push({ y: cy + 0.7 + h(2) * 0.3, f: 'mount', x: cx + 0.5 + (h(3) - 0.5) * 0.6, s: 1.9 + h(4) * 1.3, snow: E[i] > 85 || this.near(cx, cy, MA.T.snow) || this.near(cx, cy, MA.T.tundra), seed: h(6) }); break;
            case 'desert': if (h(1) < 0.08) glyphs.push({ y: cy + h(2), f: 'dots', x: cx + h(3) }); break;
            case 'dunes': if (h(1) < 0.3) glyphs.push({ y: cy + 0.5 + h(2) * 0.4, f: 'dune', x: cx + 0.5 + (h(3) - 0.5) * 0.5, s: 1.1 + h(4) * 0.8 }); break;
            case 'swamp': if (h(1) < 0.38) glyphs.push({ y: cy + 0.3 + h(2) * 0.6, f: 'swamp', x: cx + 0.2 + h(3) * 0.6, s: 0.7 }); break;
            case 'marsh': if (h(1) < 0.3) glyphs.push({ y: cy + 0.3 + h(2) * 0.6, f: 'reed', x: cx + 0.2 + h(3) * 0.6, s: 0.7 }); break;
            case 'snow': if (h(1) < 0.08) glyphs.push({ y: cy + h(2), f: 'snowhatch', x: cx + h(3), s: 0.6 }); break;
            case 'tundra': if (h(1) < 0.12) glyphs.push({ y: cy + h(2), f: h(4) < 0.5 ? 'tuft' : 'pebble', x: cx + h(3), s: 0.45, grey: true }); break;
            case 'cliffs': if (h(1) < 0.45) glyphs.push({ y: cy + 0.4 + h(2) * 0.5, f: 'rock', x: cx + 0.5 + (h(3) - 0.5) * 0.5, s: 0.7 + h(4) * 0.5, seed: h(5) }); break;
            case 'volcanic': if (!coastal && h(1) < 0.05) glyphs.push({ y: cy + 0.8, f: 'volcano', x: cx + 0.5, s: 2.6 + h(4) * 1.2 }); else if (h(2) < 0.25) glyphs.push({ y: cy + h(3), f: 'crack', x: cx + h(5), s: 0.7, seed: h(6) }); break;
            case 'farmland': if (h(1) < 0.018) glyphs.push({ y: cy + 0.5, f: 'farmhouse', x: cx + 0.5, s: 0.7 }); break;
            case 'beach': if (h(1) < 0.25) glyphs.push({ y: cy + h(2), f: 'dots', x: cx + h(3) }); break;
          }
        }
        glyphs.sort((a, b) => a.y - b.y);
        for (const g of glyphs) { if (this.fineOk && !this.fineOk(g)) continue; this.glyph(ctx, g, ink, th); }
      }
      ctx.restore();
    }
    near(cx, cy, t) { const { W, H, world } = this; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const x = cx + dx, y = cy + dy; if (x >= 0 && y >= 0 && x < W && y < H && world.terrain[y * W + x] === t && world.elev[y * W + x] > 0) return true; } return false; }
    glyph(ctx, g, ink, th) {
      const x = g.x, y = g.y; ctx.strokeStyle = ink;
      switch (g.f) {
        case 'tree': {
          const r = g.r; if (g.con) { ctx.beginPath(); ctx.moveTo(x, y - r * 1.9); ctx.lineTo(x + r * 0.9, y + r * 0.4); ctx.lineTo(x - r * 0.9, y + r * 0.4); ctx.closePath(); ctx.fillStyle = g.cd; ctx.fill(); ctx.lineWidth = 0.06; ctx.stroke(); ctx.beginPath(); ctx.moveTo(x, y + r * 0.4); ctx.lineTo(x, y + r * 0.8); ctx.stroke(); break; }
          ctx.beginPath(); ctx.moveTo(x, y + r * 0.5); ctx.lineTo(x, y + r * 1.05); ctx.lineWidth = 0.07; ctx.stroke();
          ctx.beginPath(); ctx.arc(x, y - r * 0.15, r, 0, Math.PI * 2); ctx.fillStyle = g.c; ctx.fill();
          ctx.beginPath(); ctx.arc(x + r * 0.25, y, r * 0.7, -0.3, Math.PI * 0.9); ctx.fillStyle = g.cd; ctx.globalAlpha = 0.55; ctx.fill(); ctx.globalAlpha = 1;
          ctx.beginPath(); ctx.arc(x, y - r * 0.15, r, 0, Math.PI * 2); ctx.lineWidth = 0.06; ctx.stroke(); break;
        }
        case 'tuft': { const s = g.s; ctx.globalAlpha = g.grey ? 0.4 : 0.55; ctx.lineWidth = 0.05; ctx.beginPath(); ctx.moveTo(x - s * 0.3, y); ctx.lineTo(x - s * 0.4, y - s * 0.35); ctx.moveTo(x, y); ctx.lineTo(x, y - s * 0.5); ctx.moveTo(x + s * 0.3, y); ctx.lineTo(x + s * 0.4, y - s * 0.35); ctx.stroke(); ctx.globalAlpha = 1; break; }
        case 'pebble': { ctx.globalAlpha = 0.45; ctx.fillStyle = ink; ctx.beginPath(); ctx.ellipse(x, y, 0.13, 0.09, 0, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; break; }
        case 'hill': { const s = g.s; ctx.beginPath(); ctx.moveTo(x - s / 2, y); ctx.quadraticCurveTo(x - s * 0.15, y - s * 0.62, x + s * 0.1, y - s * 0.38); ctx.quadraticCurveTo(x + s * 0.35, y - s * 0.2, x + s / 2, y); ctx.fillStyle = th.mount; ctx.globalAlpha = 0.6; ctx.fill(); ctx.globalAlpha = 1; ctx.lineWidth = 0.07; ctx.stroke(); ctx.lineWidth = 0.04; ctx.beginPath(); for (let q = 0; q < 3; q++) { const hx = x + s * (0.12 + q * 0.11); ctx.moveTo(hx, y - s * (0.27 - q * 0.07)); ctx.lineTo(hx - s * 0.05, y - 0.02); } ctx.globalAlpha = 0.6; ctx.stroke(); ctx.globalAlpha = 1; break; }
        case 'mount': {
          const s = g.s, hgt = s * (0.75 + g.seed * 0.25); const pk = x + (g.seed - 0.5) * s * 0.2;
          ctx.beginPath(); ctx.moveTo(x - s / 2, y); ctx.lineTo(pk - s * 0.06, y - hgt * 0.92); ctx.lineTo(pk, y - hgt); ctx.lineTo(pk + s * 0.08, y - hgt * 0.9); ctx.lineTo(x + s / 2, y); ctx.closePath(); ctx.fillStyle = th.mount; ctx.fill();
          ctx.beginPath(); ctx.moveTo(pk, y - hgt); ctx.lineTo(pk + s * 0.08, y - hgt * 0.9); ctx.lineTo(x + s / 2, y); ctx.lineTo(pk + s * 0.05, y); ctx.lineTo(pk - s * 0.04, y - hgt * 0.5); ctx.closePath(); ctx.fillStyle = th.mountShade; ctx.fill();
          if (g.snow) { ctx.beginPath(); ctx.moveTo(pk, y - hgt); ctx.lineTo(pk - s * 0.14, y - hgt * 0.7); ctx.lineTo(pk - s * 0.04, y - hgt * 0.76); ctx.lineTo(pk + s * 0.03, y - hgt * 0.68); ctx.lineTo(pk + s * 0.14, y - hgt * 0.74); ctx.closePath(); ctx.fillStyle = th.snowcap; ctx.fill(); }
          ctx.lineWidth = 0.035; ctx.globalAlpha = 0.55; ctx.beginPath(); for (let q = 1; q < 5; q++) { const t = q / 5; ctx.moveTo(pk + s * 0.06 * (1 - t) + (s / 2 - s * 0.06) * t * 0.85, y - hgt * (1 - t) * 0.92); ctx.lineTo(pk + s * 0.05 + (s * 0.4) * t * 0.6, y - 0.03); } ctx.stroke(); ctx.globalAlpha = 1;
          ctx.beginPath(); ctx.moveTo(x - s / 2, y); ctx.lineTo(pk - s * 0.06, y - hgt * 0.92); ctx.lineTo(pk, y - hgt); ctx.lineTo(pk + s * 0.08, y - hgt * 0.9); ctx.lineTo(x + s / 2, y); ctx.lineWidth = 0.08; ctx.stroke();
          ctx.beginPath(); ctx.moveTo(pk, y - hgt); ctx.lineTo(pk - s * 0.04, y - hgt * 0.5); ctx.lineTo(pk + s * 0.05, y); ctx.lineWidth = 0.05; ctx.stroke(); break;
        }
        case 'dots': { ctx.fillStyle = ink; ctx.globalAlpha = 0.4; for (let q = 0; q < 3; q++) { ctx.beginPath(); ctx.arc(x + q * 0.27 - 0.27, y + (q % 2) * 0.2, 0.045, 0, 7); ctx.fill(); } ctx.globalAlpha = 1; break; }
        case 'dune': { const s = g.s; ctx.lineWidth = 0.06; ctx.beginPath(); ctx.moveTo(x - s / 2, y); ctx.quadraticCurveTo(x - s * 0.1, y - s * 0.42, x + s / 2, y - s * 0.1); ctx.stroke(); ctx.globalAlpha = 0.35; ctx.lineWidth = 0.04; ctx.beginPath(); ctx.moveTo(x - s * 0.1, y - s * 0.22); ctx.quadraticCurveTo(x + s * 0.1, y - s * 0.05, x + s * 0.3, y - s * 0.02); ctx.stroke(); ctx.globalAlpha = 1; break; }
        case 'swamp': { const s = g.s; ctx.lineWidth = 0.05; ctx.globalAlpha = 0.7; ctx.beginPath(); ctx.moveTo(x - s * 0.4, y); ctx.lineTo(x + s * 0.4, y); ctx.moveTo(x - s * 0.2, y + 0.15); ctx.lineTo(x + s * 0.25, y + 0.15); ctx.strokeStyle = th.water; ctx.stroke(); ctx.strokeStyle = ink; ctx.beginPath(); ctx.moveTo(x - 0.12, y - 0.02); ctx.lineTo(x - 0.18, y - s * 0.4); ctx.moveTo(x, y - 0.02); ctx.lineTo(x, y - s * 0.55); ctx.moveTo(x + 0.12, y - 0.02); ctx.lineTo(x + 0.2, y - s * 0.38); ctx.stroke(); ctx.globalAlpha = 1; break; }
        case 'reed': { const s = g.s; ctx.lineWidth = 0.045; ctx.globalAlpha = 0.65; ctx.beginPath(); ctx.moveTo(x - s * 0.35, y); ctx.lineTo(x + s * 0.35, y); ctx.moveTo(x - 0.08, y); ctx.lineTo(x - 0.1, y - s * 0.5); ctx.moveTo(x + 0.08, y); ctx.lineTo(x + 0.12, y - s * 0.45); ctx.stroke(); ctx.fillStyle = ink; ctx.beginPath(); ctx.ellipse(x - 0.1, y - s * 0.52, 0.04, 0.09, 0, 0, 7); ctx.fill(); ctx.globalAlpha = 1; break; }
        case 'snowhatch': { ctx.globalAlpha = 0.25; ctx.lineWidth = 0.04; ctx.beginPath(); ctx.moveTo(x - 0.25, y); ctx.lineTo(x + 0.25, y); ctx.moveTo(x - 0.15, y + 0.12); ctx.lineTo(x + 0.15, y + 0.12); ctx.stroke(); ctx.globalAlpha = 1; break; }
        case 'rock': { const s = g.s; ctx.beginPath(); ctx.moveTo(x - s / 2, y); ctx.lineTo(x - s * 0.25, y - s * 0.45); ctx.lineTo(x + s * 0.05, y - s * 0.55); ctx.lineTo(x + s * 0.35, y - s * 0.3); ctx.lineTo(x + s / 2, y); ctx.closePath(); ctx.fillStyle = th.mountShade; ctx.globalAlpha = 0.65; ctx.fill(); ctx.globalAlpha = 1; ctx.lineWidth = 0.05; ctx.stroke(); ctx.beginPath(); ctx.moveTo(x + s * 0.05, y - s * 0.55); ctx.lineTo(x, y); ctx.lineWidth = 0.035; ctx.stroke(); break; }
        case 'volcano': { const s = g.s; ctx.beginPath(); ctx.moveTo(x - s / 2, y); ctx.lineTo(x - s * 0.12, y - s * 0.6); ctx.lineTo(x + s * 0.12, y - s * 0.6); ctx.lineTo(x + s / 2, y); ctx.closePath(); ctx.fillStyle = '#6b4f44'; ctx.fill(); ctx.lineWidth = 0.08; ctx.stroke(); ctx.beginPath(); ctx.moveTo(x - s * 0.1, y - s * 0.6); ctx.lineTo(x - s * 0.04, y - s * 0.3); ctx.lineTo(x + s * 0.03, y - s * 0.45); ctx.lineTo(x + s * 0.1, y - s * 0.6); ctx.fillStyle = '#d9471f'; ctx.fill(); ctx.globalAlpha = 0.45; ctx.fillStyle = '#5a5250'; for (let q = 0; q < 3; q++) { ctx.beginPath(); ctx.arc(x + q * 0.2 * s * 0.4, y - s * (0.75 + q * 0.16), s * (0.1 + q * 0.04), 0, 7); ctx.fill(); } ctx.globalAlpha = 1; break; }
        case 'crack': { ctx.strokeStyle = '#c2401c'; ctx.globalAlpha = 0.6; ctx.lineWidth = 0.05; ctx.beginPath(); ctx.moveTo(x - 0.3, y); ctx.lineTo(x - 0.05, y + 0.1 * (g.seed - 0.5)); ctx.lineTo(x + 0.3, y - 0.12); ctx.stroke(); ctx.globalAlpha = 1; break; }
        case 'farmhouse': { const s = g.s; ctx.fillStyle = '#b5543a'; ctx.beginPath(); ctx.moveTo(x - s * 0.35, y); ctx.lineTo(x - s * 0.35, y - s * 0.3); ctx.lineTo(x, y - s * 0.55); ctx.lineTo(x + s * 0.35, y - s * 0.3); ctx.lineTo(x + s * 0.35, y); ctx.closePath(); ctx.fill(); ctx.lineWidth = 0.05; ctx.stroke(); break; }
      }
    }
  }
  MA.WorldRenderer = WorldRenderer;
})(window.MA);
