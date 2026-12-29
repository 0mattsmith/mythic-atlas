/* D&D Map Builder - cartography (Release B)
   - Detail tiles: when you zoom past the resolution of the baked terrain sheet, the visible part of the
     world is re-drawn at the zoom you are at (terrain, coast, mountains, forests), so it stays sharp.
   - Curved labels, names that follow rivers and roads, settlement names that move out of each other's way.
   - Rivers as smooth tapered ribbons that meander slightly.
   - Map furniture: frame styles, scale bar, title cartouche, legend, sea-chart rhumb lines.
   - Extra map styles (ink & wash, monochrome, sea chart, old vellum). */
'use strict';
(function (MA) {
  const U = MA.util, D = MA.draw;

  // ---------------------------------------------------------------- styles
  Object.assign(MA.THEMES, {
    inkwash: {
      name: 'Ink & Wash', paper: '#f1ebdd', ink: '#22201d', inkSoft: '#4c4740', shallow: '#c9d3d3', deep: '#8fa3a8', ripple: '#56676b',
      label: '#22201d', labelHalo: 'rgba(244,239,226,0.88)', water: '#33474d', road: '#5a4b3c', border: '#7d2b22', river: '#7d939a',
      terrain: { grass: '#e3dfcc', plains: '#ebe6d3', forest: '#cfd0bb', ancient: '#b9bca4', hills: '#ddd7c2', mountains: '#d8d2c0', desert: '#efe6cc', dunes: '#e9dcbc', swamp: '#c2c5b0', marsh: '#d1d3bf', snow: '#f8f6f0', tundra: '#e1e0d6', lake: '#c9d3d3', cliffs: '#c8c2b3', volcanic: '#aaa198', farmland: '#e5e0c8', beach: '#f1e9d3', valley: '#dcdcc6' },
      tree: '#a9ad94', treeDark: '#80856d', mount: '#ece6d6', mountShade: '#a89f8d', snowcap: '#ffffff', vignette: 'rgba(60,50,35,0.16)',
    },
    mono: {
      name: 'Monochrome Sketch', paper: '#f4f3ef', ink: '#1d1d1d', inkSoft: '#4a4a4a', shallow: '#e4e4e1', deep: '#c4c4c0', ripple: '#6b6b6b',
      label: '#1d1d1d', labelHalo: 'rgba(246,246,242,0.9)', water: '#2f2f2f', road: '#3d3d3d', border: '#3d3d3d', river: '#9a9a9a',
      terrain: { grass: '#efeeea', plains: '#f2f1ed', forest: '#e3e2dd', ancient: '#d6d5cf', hills: '#eae9e4', mountains: '#e6e5e0', desert: '#f3f2ee', dunes: '#eeede8', swamp: '#dcdbd5', marsh: '#e3e2dc', snow: '#fbfbfa', tundra: '#ebebe7', lake: '#e4e4e1', cliffs: '#d9d8d2', volcanic: '#bdbcb6', farmland: '#ecebe6', beach: '#f5f4f0', valley: '#e9e8e3' },
      tree: '#d2d1cb', treeDark: '#a3a29c', mount: '#f3f2ee', mountShade: '#bdbcb5', snowcap: '#ffffff', vignette: null,
    },
    seachart: {
      name: 'Sea Chart', paper: '#efe4c8', ink: '#2c2a26', inkSoft: '#575148', shallow: '#cfe0dc', deep: '#9dbfc4', ripple: '#3f6f78',
      label: '#2c2a26', labelHalo: 'rgba(245,238,218,0.88)', water: '#20515c', road: '#7a5634', border: '#9b2f25', river: '#5f8f99',
      terrain: { grass: '#eadfb9', plains: '#efe5c3', forest: '#d9d6ab', ancient: '#c5c497', hills: '#e5d8ad', mountains: '#e0d2aa', desert: '#f1e2b8', dunes: '#ecd8a6', swamp: '#cdc9a0', marsh: '#d8d4ac', snow: '#f7f3e8', tundra: '#e2dcc6', lake: '#cfe0dc', cliffs: '#d1c3a0', volcanic: '#b29b82', farmland: '#e8dcb0', beach: '#f3e8c6', valley: '#e0dbb0' },
      tree: '#b3b07c', treeDark: '#8c8a5c', mount: '#efe5c8', mountShade: '#bba985', snowcap: '#ffffff', vignette: 'rgba(90,70,30,0.18)', rhumb: true,
    },
    vellum: {
      name: 'Old Vellum', paper: '#d9c18f', ink: '#3b2510', inkSoft: '#6a4a26', shallow: '#a9b397', deep: '#7f8f7a', ripple: '#4e5f4e',
      label: '#3b2510', labelHalo: 'rgba(226,205,160,0.85)', water: '#344a3e', road: '#6e4220', border: '#7a1f12', river: '#62786a',
      terrain: { grass: '#cdb97e', plains: '#d6c38b', forest: '#b6ad72', ancient: '#9c9862', hills: '#c9b47c', mountains: '#c4ae7e', desert: '#ddc58c', dunes: '#d8bb7b', swamp: '#a6a26e', marsh: '#b6b07a', snow: '#ece2c8', tundra: '#cec4a6', lake: '#a9b397', cliffs: '#b6a07a', volcanic: '#957a5e', farmland: '#d0bc80', beach: '#e2cd98', valley: '#c3bd80' },
      tree: '#8f8a52', treeDark: '#6c6a3c', mount: '#dcc89c', mountShade: '#a68c62', snowcap: '#f4ecd8', vignette: 'rgba(70,40,10,0.42)',
    },
  });
  MA.THEMES.parchment.vignette = 'rgba(90,60,20,0.28)';
  MA.THEMES.colour.vignette = null;
  const vignetteOf = (w, th) => (th && th.vignette !== undefined ? th.vignette : (w.settings.theme === 'parchment' ? 'rgba(90,60,20,0.28)' : null));

  // ---------------------------------------------------------------- detail tiles
  const R0 = MA.WorldRenderer.prototype;
  // fine value noise (no big lattice: a world 1000 cells wide would need millions of points)
  R0.fineN = function (u, v) {
    const f = 5, x = u * f, y = v * f, x0 = Math.floor(x), y0 = Math.floor(y); let fx = x - x0, fy = y - y0; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const s = 9137; const a = U.hash2(x0, y0, s), b = U.hash2(x0 + 1, y0, s), c = U.hash2(x0, y0 + 1, s), d = U.hash2(x0 + 1, y0 + 1, s);
    const t = a + (b - a) * fx, bo = c + (d - c) * fx; return (t + (bo - t) * fy - 0.5) * 3.2;
  };
  // a whole row of fineN at once: out[i] = fineN(U0[i] + du, v), with the four corners looked up only when a pixel enters a new square
  R0.fineRow = function (out, U0, du, v, n) {
    const f = 5, s = 9137, y = v * f, y0 = Math.floor(y); let fy = y - y0; fy = fy * fy * (3 - 2 * fy); let at = NaN, a = 0, b = 0, c = 0, d = 0;
    for (let i = 0; i < n; i++) { const x = (U0[i] + du) * f, x0 = Math.floor(x); if (x0 !== at) { if (x0 === at + 1) { a = b; c = d; } else { a = U.hash2(x0, y0, s); c = U.hash2(x0, y0 + 1, s); } b = U.hash2(x0 + 1, y0, s); d = U.hash2(x0 + 1, y0 + 1, s); at = x0; }
      let fx = x - x0; fx = fx * fx * (3 - 2 * fx); const t = a + (b - a) * fx, bo = c + (d - c) * fx; out[i] = (t + (bo - t) * fy - 0.5) * 3.2; }
  };
  // hillshade gradient that is smooth across cell edges (central differences, bilinear): no banding when zoomed in
  const GB = [0, 0], GC = { E: null, x: -1, y: -1, v: new Float64Array(8) }; // GC: the corners of the last cell, the same for all its pixels. renderBase empties it
  R0.smoothFresh = () => { GC.E = null; };
  R0.smoothGrad = function (x0, y0, fx, fy) {
    const W = this.W, H = this.H, E = this._sE || this.world.elev, G = GC.v;
    if (GC.E !== E || GC.x !== x0 || GC.y !== y0) { GC.E = E; GC.x = x0; GC.y = y0;
    const gxAt = (x, y) => E[y * W + Math.min(W - 1, x + 1)] - E[y * W + Math.max(0, x - 1)], gyAt = (x, y) => E[Math.min(H - 1, y + 1) * W + x] - E[Math.max(0, y - 1) * W + x];
    const x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1);
    G[0] = gxAt(x0, y0); G[1] = gxAt(x1, y0); G[2] = gxAt(x0, y1); G[3] = gxAt(x1, y1); G[4] = gyAt(x0, y0); G[5] = gyAt(x1, y0); G[6] = gyAt(x0, y1); G[7] = gyAt(x1, y1); }
    const a = G[0], b = G[1], c = G[2], d = G[3]; const t = a + (b - a) * fx, u = c + (d - c) * fx; GB[0] = (t + (u - t) * fy) * 0.5;
    const e = G[4], f = G[5], g = G[6], h = G[7]; const t2 = e + (f - e) * fx, u2 = g + (h - g) * fx; GB[1] = (t2 + (u2 - t2) * fy) * 0.5; return GB;
  };
  // stale tiles in a region the renderer re-drew (painting), all tiles when everything is re-drawn (style change)
  const origRegion = R0.renderRegion, origAll = R0.renderAll;
  R0.renderRegion = function (cx0, cy0, cx1, cy1) { origRegion.call(this, cx0, cy0, cx1, cy1); if (this.detail && !this._inAll) this.detail.stale(cx0, cy0, cx1, cy1); };
  R0.renderAll = function () { this._inAll = true; try { origAll.call(this); } finally { this._inAll = false; } if (this.detail) this.detail.clear(); };
  const origComposite = R0.composite;
  R0.composite = function (cx0, cy0, cx1, cy1) {
    // the original adds the parchment vignette for 'parchment' only; other styles bring their own
    const w = this.world, keep = w.settings.theme; const vg = vignetteOf(w, this.theme);
    if (keep === 'parchment' && vg === 'rgba(90,60,20,0.28)') return origComposite.call(this, cx0, cy0, cx1, cy1);
    w.settings.theme = '__none'; try { origComposite.call(this, cx0, cy0, cx1, cy1); } finally { w.settings.theme = keep; }
    if (vg) { const S = this.S, PW = this.PW, PH = this.PH, c = this.shctx; const x0 = cx0 * S, y0 = cy0 * S, ww = (cx1 - cx0) * S, hh = (cy1 - cy0) * S;
      const g = c.createRadialGradient(PW / 2, PH / 2, Math.min(PW, PH) * 0.35, PW / 2, PH / 2, Math.max(PW, PH) * 0.75); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, vg); c.fillStyle = g; c.fillRect(x0, y0, ww, hh);
      // re-run the mip update over the region (the original already did it once, before the vignette)
      let src = this.sheet, sf = 1; for (const m of this.mips) { const k = m.f / sf; const mx0 = Math.floor(x0 / m.f), my0 = Math.floor(y0 / m.f), mx1 = Math.min(m.c.width, Math.ceil((x0 + ww) / m.f)), my1 = Math.min(m.c.height, Math.ceil((y0 + hh) / m.f)); m.x.drawImage(src, mx0 * k, my0 * k, (mx1 - mx0) * k, (my1 - my0) * k, mx0, my0, mx1 - mx0, my1 - my0); src = m.c; sf = m.f; } }
  };

  const LEVELS = [16, 24, 32, 48, 64, 96, 128, 160];
  const MAX_TILES = 72;
  class Detail {
    constructor(R) { this.R = R; this.tiles = new Map(); this.want = []; this.timer = 0; this.tick = 0; this.onReady = null; this.job = null; this.fresh = null; this.shown = 0; }
    clear() { this.tiles.clear(); this.want = []; this.job = null; }
    stale(cx0, cy0, cx1, cy1) { const q = this.job; if (q && q.ax1 > cx0 && q.ax0 < cx1 && q.ay1 > cy0 && q.ay0 < cy1) this.job = null; for (const t of this.tiles.values()) if (t.cx1 > cx0 && t.cx0 < cx1 && t.cy1 > cy0 && t.cy0 < cy1) t.stale = true; }
    level(ppc) { if (MA.Speed.light()) ppc *= 0.7; if (ppc < this.R.S * 1.3) return 0; let S2 = LEVELS[LEVELS.length - 1]; for (const l of LEVELS) if (l >= ppc * 0.85) { S2 = l; break; } return S2 > this.R.S * 1.2 ? S2 : 0; }
    // draw the tiles that are ready over the baked sheet; queue the rest
    draw(ctx, view, busy) {
      const R = this.R, W = R.W, H = R.H; const ppc = view.cam.z * (view.dpr || 1); const S2 = this.level(ppc); this.tick++;
      if (!S2) { this.want = []; this.job = null; return; }
      const tc = Math.max(2, Math.round(640 / S2)); const b = view.cullBox(0);
      const tx0 = Math.max(0, Math.floor(b.x0 / tc)), ty0 = Math.max(0, Math.floor(b.y0 / tc)), tx1 = Math.min(Math.ceil(W / tc) - 1, Math.floor(b.x1 / tc)), ty1 = Math.min(Math.ceil(H / tc) - 1, Math.floor(b.y1 / tc));
      if (tx1 < tx0 || ty1 < ty0) return;
      const want = []; const vc = view.cam; ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'medium';
      for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
        const key = S2 + ':' + tx + ':' + ty; const t = this.tiles.get(key);
        if (t && !t.stale) { t.used = this.tick; const e = 1 / S2; ctx.drawImage(t.c, t.mx * S2 - 1, t.my * S2 - 1, (t.cx1 - t.cx0) * S2 + 2, (t.cy1 - t.cy0) * S2 + 2, t.cx0 - e, t.cy0 - e, t.cx1 - t.cx0 + 2 * e, t.cy1 - t.cy0 + 2 * e); }
        else { const cx = (tx + 0.5) * tc, cy = (ty + 0.5) * tc; want.push({ key, S2, tx, ty, tc, d: (cx - vc.x) ** 2 + (cy - vc.y) ** 2 }); }
      }
      ctx.restore(); want.sort((a, b) => a.d - b.d); this.want = want.slice(0, MAX_TILES - 12);
      if (want.length && !busy) this.schedule();
    }
    schedule(ms = 16) { if (this.timer) return; this.timer = setTimeout(() => this.work(), ms); }
    // Tiles are painted a few milliseconds at a time, and not at all while the map is being zoomed or dragged, so the app never
    // waits for them. What is ready is shown a few times a second, by drawing only that part of the map again.
    work() {
      this.timer = 0; const t0 = performance.now(), a = MA.app;
      if (a && a._pointerDown) { this.schedule(); return; } if (a && t0 - (a._zoomT || 0) < 200) { this.schedule(80); return; }
      while ((this.job || this.want.length) && performance.now() - t0 < 10) {
        let q = this.job; if (q && !this.want.some((w) => w.key === q.key)) q = this.job = null; // no longer on screen
        if (!q) { if (!this.want.length) break; q = this.job = this.begin(this.want[0]); }
        if (!this.step(q)) continue;
        this.job = null; this.want = this.want.filter((w) => w.key !== q.key); const f = this.fresh; this.fresh = f ? [Math.min(f[0], q.cx0), Math.min(f[1], q.cy0), Math.max(f[2], q.cx1), Math.max(f[3], q.cy1)] : [q.cx0, q.cy0, q.cx1, q.cy1];
      }
      const more = !!(this.job || this.want.length);
      if (this.fresh && (!more || performance.now() - this.shown > 300)) { this.evict(); const f = this.fresh; this.fresh = null; this.shown = performance.now(); if (this.onReady) this.onReady(f); }
      if (more) this.schedule(4);
    }
    evict() { if (this.tiles.size <= MAX_TILES) return; const arr = [...this.tiles.entries()].sort((a, b) => (a[1].used || 0) - (b[1].used || 0)); for (let i = 0; i < arr.length - MAX_TILES; i++) this.tiles.delete(arr[i][0]); }
    build(j) { const q = this.begin(j); while (!this.step(q)); }
    begin(j) {
      const R = this.R, W = R.W, H = R.H, S2 = j.S2, m = 1;
      const cx0 = j.tx * j.tc, cy0 = j.ty * j.tc, cx1 = Math.min(W, cx0 + j.tc), cy1 = Math.min(H, cy0 + j.tc);
      const ax0 = Math.max(0, cx0 - m), ay0 = Math.max(0, cy0 - m), ax1 = Math.min(W, cx1 + m), ay1 = Math.min(H, cy1 + m);
      const pw = (ax1 - ax0) * S2, ph = (ay1 - ay0) * S2;
      const old = this.tiles.get(j.key); const c = old && old.c.width === pw && old.c.height === ph ? old.c : document.createElement('canvas'); c.width = pw; c.height = ph; const x = c.getContext('2d');
      if (!this.symC || this.symC.width < pw || this.symC.height < ph) { this.symC = document.createElement('canvas'); this.symC.width = Math.max(pw, 512); this.symC.height = Math.max(ph, 512); }
      const sc = this.symC.getContext('2d'); sc.setTransform(1, 0, 0, 1, 0, 0); sc.clearRect(0, 0, this.symC.width, this.symC.height); sc.setTransform(1, 0, 0, 1, -ax0 * S2, -ay0 * S2);
      const P = Object.create(R); P.S = S2; P.fine = true; P.detail = null;
      P.bctx = { createImageData: (w2, h2) => x.createImageData(w2, h2), putImageData: (img, px, py) => x.putImageData(img, px - ax0 * S2, py - ay0 * S2) };
      P.sctx = sc;
      return { key: j.key, S2, P, c, x, sc, pw, ph, cx0, cy0, cx1, cy1, ax0, ay0, ax1, ay1, y: ay0, drawn: false };
    }
    // one piece of a tile: a strip of ground, then the trees and hills, then all of it together. True when the tile is finished
    step(q) {
      const { P, x, S2, ax0, ay0, ax1, ay1, pw, ph } = q, R = this.R, W = R.W, H = R.H;
      try {
        if (q.y < ay1) { const y1 = Math.min(ay1, q.y + Math.max(1, Math.round(48 / S2))); P.renderBase(ax0, q.y, ax1, y1); q.y = y1; return false; }
        if (!q.drawn) { q.drawn = true; if (R.world.settings.layers.symbols !== false) { P.renderSymbols(ax0, ay0, ax1, ay1); return false; } }
      } catch (e) { console.error(e); return true; }
      x.drawImage(this.symC, 0, 0, pw, ph, 0, 0, pw, ph);
      const vg = vignetteOf(R.world, R.theme);
      if (vg) { x.save(); x.setTransform(S2, 0, 0, S2, -ax0 * S2, -ay0 * S2); const g = x.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, vg); x.fillStyle = g; x.fillRect(ax0, ay0, ax1 - ax0, ay1 - ay0); x.restore(); }
      this.tiles.set(q.key, { c: q.c, cx0: q.cx0, cy0: q.cy0, cx1: q.cx1, cy1: q.cy1, mx: q.cx0 - ax0, my: q.cy0 - ay0, used: this.tick }); return true;
    }
  }
  MA.Detail = Detail;

  // ---------------------------------------------------------------- text helpers
  const fontOf = (opt) => `${opt.italic ? 'italic ' : ''}${opt.weight ? opt.weight + ' ' : ''}${opt.size}px "${opt.font || 'MedievalSharp'}", serif`;
  const glyphRun = (ctx, text, opt) => { const k = opt.size / 100; ctx.font = fontOf(Object.assign({}, opt, { size: 100 })); /* measured large: tiny sizes are rounded by the browser */ if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'; const sp = (opt.spacing || 0) * opt.size; const ch = [...String(text)]; const ws = ch.map((c) => ctx.measureText(c).width * k + sp); ctx.font = fontOf(opt); const total = ws.reduce((a, b) => a + b, 0) - sp; return { ch, ws, total, sp }; };
  const paintGlyphs = (ctx, items, opt) => {
    const { color = '#2a1d10', halo = 'rgba(240,226,190,0.9)', haloW = 0.22 } = opt; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const inked = D.under && D.under(ctx, opt, items.map((it) => ({ t: it.c, x: it.x, y: it.y, a: it.a }))); // label-ink.js
    for (let pass = halo && !inked ? 0 : 1; pass < 2; pass++) for (const it of items) { ctx.save(); ctx.translate(it.x, it.y); ctx.rotate(it.a); if (!pass) { ctx.lineJoin = 'round'; ctx.strokeStyle = halo; ctx.lineWidth = opt.size * haloW; ctx.strokeText(it.c, 0, 0); } else { ctx.fillStyle = color; ctx.fillText(it.c, 0, 0); } ctx.restore(); }
  };
  // text bent along an arc: curve -1..1 (positive arches upward)
  D.textCurved = (ctx, text, x, y, opt) => {
    const c = U.clamp(opt.curve || 0, -1, 1); ctx.save(); ctx.translate(x, y); if (opt.angle) ctx.rotate(opt.angle); ctx.globalAlpha *= opt.alpha == null ? 1 : opt.alpha;
    const run = glyphRun(ctx, text, opt); const th = c * 2.2; const Rr = run.total / th; const items = []; let s = 0;
    for (let i = 0; i < run.ch.length; i++) { const mid = s + (run.ws[i] - run.sp) / 2 - run.total / 2; const phi = mid / Rr; items.push({ c: run.ch[i], x: Rr * Math.sin(phi), y: Rr * (1 - Math.cos(phi)), a: phi }); s += run.ws[i]; }
    // keep the middle of the arc at the label's point
    const yMid = Rr * (1 - Math.cos(th / 2)) / 2; for (const it of items) it.y -= yMid;
    paintGlyphs(ctx, items, opt); ctx.restore();
  };
  const baseText = D.text;
  D.text = (ctx, text, x, y, opt) => (opt && opt.curve && Math.abs(opt.curve) > 0.01 && text ? D.textCurved(ctx, text, x, y, opt) : baseText(ctx, text, x, y, opt));
  // text along a polyline (river and road names). Returns false when the line is too short.
  // The letters never follow every bend: the stretch under the name is turned into one gentle curve, lifted clear of the bank, and
  // the letters are spaced along that curve, so they keep their size and spacing whatever shape the line is dragged into.
  // opt.gap: space between bank and lettering. opt.half(t): half the line's width at t (0..1 along pts); without it opt.offset is the whole distance.
  // opt.always: a line too short or too curled for its name gets it straight across, above it
  const nameSpot = (P, T, opt, flip) => {
    const n = P.length, cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const L = cum[n - 1]; if (!(L > 0)) return null;
    const gap = opt.half ? opt.gap || 0 : opt.offset || 0, half = (s) => (opt.half ? opt.half(flip ? 1 - s / L : s / L) : 0);
    const at = (s) => { s = U.clamp(s, 0, L); let a = 0, b = n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (cum[m] <= s) a = m; else b = m; } const t = (s - cum[a]) / ((cum[b] - cum[a]) || 1); return [P[a][0] + (P[b][0] - P[a][0]) * t, P[a][1] + (P[b][1] - P[a][1]) * t]; };
    // the name's own frame: the middle of the stretch, x along it, y down. fit: bend with the line, or stay straight
    const frame = (s0, s1, o, ang, fit) => {
      const c = Math.cos(ang), q = Math.sin(ang), Q = [], k = 48; for (let i = 0; i <= k; i++) { const s = s0 + (s1 - s0) * i / k, p = at(s), dx = p[0] - o[0], dy = p[1] - o[1]; Q.push([(dx * c + dy * q) / T, (dy * c - dx * q) / T, half(s) / T]); }
      let f1 = 0, f2 = 0, f3 = 0; if (fit) { // least squares: y = f0 + f1 x + f2 x2 + f3 x3
        const A = [0, 1, 2, 3].map(() => [0, 0, 0, 0, 0]); for (const [x, y] of Q) { const v = [1, x, x * x, x * x * x]; for (let i = 0; i < 4; i++) { for (let j = 0; j < 4; j++) A[i][j] += v[i] * v[j]; A[i][4] += v[i] * y; } }
        for (let i = 0; i < 4; i++) A[i][i] += 1e-6; for (let i = 0; i < 4; i++) for (let r = 0; r < 4; r++) if (r !== i) { const m = A[r][i] / A[i][i]; for (let j = i; j < 5; j++) A[r][j] -= m * A[i][j]; }
        f1 = U.clamp(A[1][4] / A[1][1], -0.35, 0.35); f2 = U.clamp(A[2][4] / A[2][2], -0.55, 0.55); f3 = U.clamp(A[3][4] / A[3][3], -0.5, 0.5); }
      const f = (x) => f1 * x + f2 * x * x + f3 * x * x * x; let up = 1e9, mean = 0, m = 0;
      Q.forEach(([x, y, h], i) => { if (Math.abs(x) > 0.54) return; const a = Q[Math.max(0, i - 1)], b = Q[Math.min(k, i + 1)], tall = Math.min(1.5, Math.hypot(b[0] - a[0], b[1] - a[1]) / (Math.abs(b[0] - a[0]) || 1e-9)); const top = y - (h + gap / T) * tall - f(x); up = Math.min(up, top); mean += top; m++; }); if (!m) return null;
      return { o, c, q, f, up, loose: mean / m - up };
    };
    let best = null; const mid = L * (opt.at == null ? 0.5 : opt.at);
    if (L >= T * 1.15) for (let k = 0; k <= 24; k++) { const d = Math.ceil(k / 2) * (k % 2 ? 1 : -1) * T * 0.25, s = mid + d; if (Math.abs(d) > L * 0.4 || s < T * 0.5 || s > L - T * 0.5) continue; if (best && Math.abs(d) / T * 0.05 >= best.cost) break;
      let r = T * 0.5, a, b, w = 0; for (let g = 0; g < 12; g++) { a = at(s - r); b = at(s + r); w = Math.hypot(b[0] - a[0], b[1] - a[1]); if (w >= T * 1.02 || s - r <= 0 || s + r >= L || r > T * 1.6) break; r *= 1.12; } if (w < T * 0.9) continue;
      const s0 = Math.max(0, s - r), s1 = Math.min(L, s + r); let ang = Math.atan2(b[1] - a[1], b[0] - a[0]); if (ang > Math.PI / 2) ang -= Math.PI; else if (ang <= -Math.PI / 2) ang += Math.PI; const v = frame(s0, s1, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], ang, true); if (!v) continue; v.cost = v.loose + Math.abs(d) / T * 0.05 + (r / T - 0.5) * 0.3; if (!best || v.cost < best.cost) best = v; }
    if (!best && opt.always) { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of P) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } best = frame(0, L, [(x0 + x1) / 2, (y0 + y1) / 2], 0, false); }
    return best;
  };
  // opt.of: the line itself. Its spot is kept until its shape, its name or the zoom changes
  const SPOTS = new WeakMap(); const spotOf = (pts, T, opt) => {
    const flip = pts[pts.length - 1][0] < pts[0][0], find = () => nameSpot(flip ? pts.slice().reverse() : pts, T, opt, flip); if (!opt.of) return find(); let a = pts.length; for (const p of pts) a = (a * 1.0000001 + p[0] * 3.7 + p[1] * 11.3) % 1e9; for (let i = 0; opt.half && i <= 8; i++) a += opt.half(i / 8) * (i + 1.3); const key = [T, a, opt.gap, opt.offset, opt.at].join(); const had = SPOTS.get(opt.of); if (had && had.key === key) return had.v; const v = find(); SPOTS.set(opt.of, { key, v }); return v;
  };
  D.textPath = (ctx, text, pts, opt) => {
    if (!text || !pts || pts.length < 2) return false; ctx.save(); ctx.globalAlpha *= opt.alpha == null ? 1 : opt.alpha;
    const run = glyphRun(ctx, text, opt), T = run.total, v = T > 0 && spotOf(pts, T, opt); if (!v) { ctx.restore(); return false; }
    // walk along the curve from its middle, so the gaps between letters are measured along the curve itself
    const K = 160, X = [], S = [0]; for (let i = 0; i <= K; i++) { X.push((i / K - 0.5) * 1.3); if (i) S.push(S[i - 1] + Math.hypot(X[i] - X[i - 1], v.f(X[i]) - v.f(X[i - 1]))); } const zero = S[K / 2]; const xAt = (d) => { let i = 1; while (i < K && S[i] - zero < d) i++; return X[i - 1] + (X[i] - X[i - 1]) * U.clamp((d - S[i - 1] + zero) / (S[i] - S[i - 1]), 0, 1); };
    const items = [], base = Math.atan2(v.q, v.c); let s = -T / 2; for (let i = 0; i < run.ch.length; i++) { const x = xAt((s + (run.ws[i] - run.sp) / 2) / T), y = v.f(x) + v.up, a = Math.atan2(v.f(x + 0.01) - v.f(x - 0.01), 0.02); items.push({ c: run.ch[i], x: v.o[0] + (x * v.c - y * v.q) * T, y: v.o[1] + (x * v.q + y * v.c) * T, a: base + a }); s += run.ws[i]; }
    paintGlyphs(ctx, items, opt); ctx.restore(); return true;
  };

  // ---------------------------------------------------------------- rivers
  const Carto = MA.Carto = {};
  Carto.river = (ctx, pts, wd, col, ink, z, seed) => {
    const n = pts.length; if (n < 2) return; const minW = 1.1 / z; const amp = Math.min(0.22, wd * 0.45);
    // gentle meander: a small, steady sideways wobble (fixed per river, so it never shimmers)
    const cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const L = cum[n - 1] || 1; const P = [], N = [];
    for (let i = 0; i < n; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; let dx = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l; N.push([-dy, dx]);
      const end = Math.min(cum[i], L - cum[i]); const fade = U.clamp(end / 1.5, 0, 1); const wob = (Math.sin(cum[i] * 1.9 + seed) * 0.6 + Math.sin(cum[i] * 4.3 + seed * 2.1) * 0.4) * amp * fade; P.push([pts[i][0] - dy * wob, pts[i][1] + dx * wob]); }
    const ribbon = (extra) => { ctx.beginPath(); for (let i = 0; i < n; i++) { const t = cum[i] / L; const hw = Math.max(minW, wd * (0.25 + 0.75 * t)) / 2 + extra; const p = P[i], q = N[i]; i ? ctx.lineTo(p[0] + q[0] * hw, p[1] + q[1] * hw) : ctx.moveTo(p[0] + q[0] * hw, p[1] + q[1] * hw); }
      for (let i = n - 1; i >= 0; i--) { const t = cum[i] / L; const hw = Math.max(minW, wd * (0.25 + 0.75 * t)) / 2 + extra; const p = P[i], q = N[i]; ctx.lineTo(p[0] - q[0] * hw, p[1] - q[1] * hw); } ctx.closePath(); ctx.fill(); };
    ctx.save(); ctx.lineJoin = 'round'; ctx.fillStyle = ink; ribbon(Math.max(0.3 / z, wd * 0.12)); ctx.fillStyle = col; ribbon(0);
    // a pale centre highlight on wide rivers when zoomed in
    if (wd * z > 7) { ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = wd * 0.18; ctx.lineCap = 'round'; ctx.beginPath(); for (let i = Math.floor(n * 0.15); i < n; i++) i > Math.floor(n * 0.15) ? ctx.lineTo(P[i][0], P[i][1]) : ctx.moveTo(P[i][0], P[i][1]); ctx.stroke(); }
    ctx.restore(); return P;
  };

  // ---------------------------------------------------------------- settlement label placement
  Carto.placeLabels = (ed, z, dm) => {
    const w = ed.world, ctx = ed.app.ctx; const out = new Map(); const boxes = []; const hit = (b) => boxes.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0);
    const list = w.settlements.filter((s) => (!s.hidden || dm) && s.name && ed.layerShown('settlement', s));
    // badges are obstacles too
    for (const s of list) { const r = ed.stlSize(s) / z * 0.5; boxes.push({ x0: s.x - r, y0: s.y - r, x1: s.x + r, y1: s.y + r }); }
    // a name keeps the side it has at this zoom, whatever is placed, dragged or selected near it. Zooming works them all out again
    const was = ed._sides && ed._sides.z === z && ed._sides.w === w ? ed._sides.at : new Map(), now = new Map(), mark = (s) => [s.x, s.y, s.name, s.type, s.scale, s.nameScale].join('|'), keeps = (s) => { const k = was.get(s.id); return k && k.mark === mark(s) ? k.i : -1; };
    const pr = (s) => (keeps(s) >= 0 ? 1000 : 0) + (s.nm ? 60 : 0) + ((MA.SETTLEMENTS[s.type] || {}).r || 1) * 10 + (s.capital ? 5 : 0);
    list.sort((a, b) => pr(b) - pr(a));
    ctx.save();
    for (const s of list) {
      const def = MA.SETTLEMENTS[s.type] || MA.SETTLEMENTS.village; const size = ed.stlSize(s) / z; const fs = U.clamp(10 + z * 1.2, 11, 20) * (def.r > 1.2 ? 1.15 : 1) * MA.nameK(s) / z;
      if (s.nm) { const L = MA.LabelTurn.spots(s, { size: fs, font: 'MedievalSharp' }, size * 0.55 + 2 / z), v = L.find((q) => !hit(q.b)) || L[0]; boxes.push(v.b); out.set(s.id, v); continue; }
      ctx.font = `${fs * z}px "MedievalSharp", serif`; const tw = ctx.measureText(s.name).width / z, th = fs * 1.05, g = size * 0.55;
      const cands = [[0, g + fs * 0.7, 'center'], [g + 2 / z, 0, 'left'], [-g - 2 / z, 0, 'right'], [0, -g - fs * 0.6, 'center'], [g * 0.8, g * 0.8 + fs * 0.4, 'left'], [-g * 0.8, g * 0.8 + fs * 0.4, 'right']];
      let pick = null; const kept = keeps(s), order = kept < 0 ? cands : [cands[kept]].concat(cands.filter((_, i) => i !== kept));
      for (const [dx, dy, al] of order) { const x0 = al === 'center' ? s.x + dx - tw / 2 : al === 'left' ? s.x + dx : s.x + dx - tw; const b = { x0, y0: s.y + dy - th / 2, x1: x0 + tw, y1: s.y + dy + th / 2 }; if (kept >= 0 || !hit(b)) { pick = { dx, dy, al, b }; break; } }
      const sel = ed.sel && ed.sel.id === s.id; const minor = def.r < 1;
      if (!pick) { if (minor && !sel && z < 6) { out.set(s.id, null); continue; } const [dx, dy, al] = cands[0]; pick = { dx, dy, al, b: { x0: s.x - tw / 2, y0: s.y + dy - th / 2, x1: s.x + tw / 2, y1: s.y + dy + th / 2 } }; }
      boxes.push(pick.b); out.set(s.id, pick); now.set(s.id, { i: cands.findIndex((c) => c[0] === pick.dx && c[1] === pick.dy), mark: mark(s) });
    }
    ctx.restore(); if (z === ed.view.cam.z) ed._sides = { z, w, at: now }; return out;
  };

  // ---------------------------------------------------------------- map furniture
  const niceNum = (x) => { const p = Math.pow(10, Math.floor(Math.log10(x))); const f = x / p; return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p; };
  const corner = (w, pos, bw, bh, pad) => { const x = pos.includes('l') ? pad : pos.includes('c') ? (w.W - bw) / 2 : w.W - bw - pad; const y = pos.startsWith('t') ? pad : w.H - bh - pad; return [x, y]; };
  Carto.frame = (ctx, w, th) => {
    const st = w.settings.frameStyle || 'double'; const f = Math.min(w.W, w.H) * 0.012; ctx.save(); ctx.strokeStyle = th.ink;
    if (st === 'simple') { ctx.lineWidth = f * 0.35; ctx.strokeRect(f * 0.4, f * 0.4, w.W - f * 0.8, w.H - f * 0.8); }
    else if (st === 'chart') { // alternating ink and paper bars, like a degree border on an old chart
      const b = f * 1.1; ctx.lineWidth = f * 0.12; ctx.strokeRect(0.06 * f, 0.06 * f, w.W - 0.12 * f, w.H - 0.12 * f); ctx.strokeRect(b, b, w.W - 2 * b, w.H - 2 * b);
      const seg = Math.max(2, niceNum(Math.min(w.W, w.H) / 24)); ctx.fillStyle = th.ink; const bar = b * 0.42, o = (b - bar) / 2;
      for (let x = b, i = 0; x < w.W - b; x += seg, i++) if (i % 2 === 0) { const l = Math.min(seg, w.W - b - x); ctx.fillRect(x, o, l, bar); ctx.fillRect(x, w.H - o - bar, l, bar); }
      for (let y = b, i = 0; y < w.H - b; y += seg, i++) if (i % 2 === 0) { const l = Math.min(seg, w.H - b - y); ctx.fillRect(o, y, bar, l); ctx.fillRect(w.W - o - bar, y, bar, l); }
      ctx.lineWidth = f * 0.06; ctx.strokeRect(o, o, w.W - 2 * o, w.H - 2 * o); ctx.strokeRect(o + bar, o + bar, w.W - 2 * (o + bar), w.H - 2 * (o + bar)); }
    else if (st === 'ornate') {
      ctx.lineWidth = f * 0.55; ctx.strokeRect(f * 0.28, f * 0.28, w.W - f * 0.56, w.H - f * 0.56); ctx.lineWidth = f * 0.12; ctx.strokeRect(f * 1.0, f * 1.0, w.W - f * 2, w.H - f * 2); ctx.strokeRect(f * 1.35, f * 1.35, w.W - f * 2.7, w.H - f * 2.7);
      // beads between the rules
      ctx.fillStyle = th.ink; const step = f * 1.6; const bead = (x, y) => { ctx.beginPath(); ctx.arc(x, y, f * 0.1, 0, 7); ctx.fill(); };
      for (let x = f * 3; x < w.W - f * 3; x += step) { bead(x, f * 1.18); bead(x, w.H - f * 1.18); } for (let y = f * 3; y < w.H - f * 3; y += step) { bead(f * 1.18, y); bead(w.W - f * 1.18, y); }
      // corner flourishes
      const flo = (x, y, sx, sy) => { ctx.save(); ctx.translate(x, y); ctx.scale(sx, sy); ctx.lineWidth = f * 0.14; ctx.beginPath(); ctx.moveTo(f * 1.35, f * 5); ctx.bezierCurveTo(f * 1.35, f * 2.4, f * 2.4, f * 1.35, f * 5, f * 1.35); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(f * 2.2, f * 2.2); ctx.bezierCurveTo(f * 3.6, f * 2.0, f * 3.9, f * 3.3, f * 3.0, f * 3.4); ctx.bezierCurveTo(f * 2.4, f * 3.45, f * 2.5, f * 2.8, f * 2.9, f * 2.8); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(f * 2.2, f * 2.2); ctx.bezierCurveTo(f * 2.0, f * 3.6, f * 3.3, f * 3.9, f * 3.4, f * 3.0); ctx.stroke(); ctx.beginPath(); ctx.arc(f * 2.05, f * 2.05, f * 0.32, 0, 7); ctx.fill(); ctx.restore(); };
      flo(0, 0, 1, 1); flo(w.W, 0, -1, 1); flo(0, w.H, 1, -1); flo(w.W, w.H, -1, -1); }
    else { ctx.lineWidth = f * 0.5; ctx.strokeRect(f * 0.25, f * 0.25, w.W - f * 0.5, w.H - f * 0.5); ctx.lineWidth = f * 0.12; ctx.strokeRect(f * 1.0, f * 1.0, w.W - f * 2, w.H - f * 2); }
    ctx.restore();
  };
  Carto.scaleBar = (ctx, w, th) => {
    const mpc = +w.settings.milesPerCell || 5; const unit = Math.min(w.W, w.H); const target = w.W * 0.16 * mpc; const miles = niceNum(target); const len = miles / mpc;
    const h = unit * 0.008, pad = unit * 0.045; const fs = unit * 0.017; const pos = w.settings.scaleBarPos || 'br';
    const [x, y] = corner(w, pos, len, h + fs * 2.6, pad); const by = y + fs * 1.6; ctx.save(); ctx.strokeStyle = th.ink; ctx.fillStyle = th.ink; ctx.lineWidth = h * 0.18;
    // soft paper backing so it reads over land
    ctx.fillStyle = U.rgba(th.paper, 0.55); ctx.fillRect(x - fs * 0.8, y - fs * 0.1, len + fs * 1.6, h + fs * 2.9); ctx.fillStyle = th.ink;
    const segs = 4; for (let i = 0; i < segs; i++) { const sx = x + len * i / segs; if (i % 2 === 0) ctx.fillRect(sx, by, len / segs, h); ctx.strokeRect(sx, by, len / segs, h); }
    // first segment split in fifths, like an engraved scale
    ctx.lineWidth = h * 0.12; for (let i = 1; i < 5; i++) { const sx = x + len / segs * i / 5; ctx.beginPath(); ctx.moveTo(sx, by + h); ctx.lineTo(sx, by + h * 1.7); ctx.stroke(); }
    const lab = (t, lx) => D.text(ctx, t, lx, by - fs * 0.55, { size: fs * 0.8, font: 'IM Fell English', color: th.ink, halo: null });
    lab('0', x); lab(String(miles / 2), x + len / 2); lab(String(miles), x + len);
    D.text(ctx, 'Miles', x + len / 2, by + h + fs * 0.75, { size: fs * 0.85, font: 'IM Fell English', italic: true, color: th.ink, halo: null }); ctx.restore();
  };
  Carto.cartouche = (ctx, w, th) => {
    const s = w.settings; const unit = Math.min(w.W, w.H); const fs = unit * 0.045 * (s.cartoucheSize || 1); const sub = s.subtitle || '';
    ctx.save(); ctx.font = `700 ${fs}px "Cinzel", serif`; if ('letterSpacing' in ctx) ctx.letterSpacing = (fs * 0.08) + 'px'; const tw = ctx.measureText(w.name || '').width; if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.font = `italic ${fs * 0.45}px "IM Fell English", serif`; const sw = sub ? ctx.measureText(sub).width : 0;
    const bw = Math.max(tw, sw) + fs * 2.2, bh = fs * (sub ? 2.15 : 1.6); const pad = unit * 0.045; const [x, y] = corner(w, s.cartouchePos || 'tl', bw + fs * 1.2, bh, pad); const X = x + fs * 0.6;
    // scroll: a banner with curled ends
    const cy = y + bh / 2, curl = fs * 0.6; ctx.lineJoin = 'round'; ctx.lineWidth = fs * 0.05; ctx.strokeStyle = th.ink;
    ctx.fillStyle = U.shade ? U.shade(th.paper, -0.12) : th.paper;
    for (const side of [-1, 1]) { const ex = side < 0 ? X : X + bw; ctx.beginPath(); ctx.moveTo(ex, y + bh * 0.15); ctx.lineTo(ex - side * curl * 1.6, y + bh * 0.15); ctx.lineTo(ex - side * curl * 1.0, cy + bh * 0.1); ctx.lineTo(ex - side * curl * 1.6, y + bh * 1.05); ctx.lineTo(ex, y + bh * 1.05); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    ctx.fillStyle = th.paper; ctx.beginPath(); ctx.moveTo(X, y); ctx.quadraticCurveTo(X + bw / 2, y - fs * 0.25, X + bw, y); ctx.lineTo(X + bw, y + bh * 0.9); ctx.quadraticCurveTo(X + bw / 2, y + bh * 0.9 - fs * 0.25, X, y + bh * 0.9); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.lineWidth = fs * 0.025; ctx.beginPath(); ctx.moveTo(X + fs * 0.25, y + fs * 0.18); ctx.quadraticCurveTo(X + bw / 2, y - fs * 0.07, X + bw - fs * 0.25, y + fs * 0.18); ctx.stroke();
    D.text(ctx, w.name || '', X + bw / 2, y + fs * 0.8, { size: fs, font: 'Cinzel', weight: 700, spacing: 0.08, color: th.ink, halo: null });
    if (sub) D.text(ctx, sub, X + bw / 2, y + fs * 1.55, { size: fs * 0.45, font: 'IM Fell English', italic: true, color: th.inkSoft || th.ink, halo: null });
    ctx.restore();
  };
  Carto.legend = (ctx, w, th, dm) => {
    const used = new Map(); for (const s of w.settlements) if (!s.hidden || dm) { const d = MA.SETTLEMENTS[s.type]; if (d && !used.has('s:' + s.type)) used.set('s:' + s.type, { icon: s.icon || d.icon, name: d.name, kind: 's' }); }
    for (const m of w.markers) if ((!m.hidden || dm) && !(MA.WorldExtras && MA.WorldExtras.isSpecial(m))) { const d = MA.MARKERS[m.type]; if (d && !used.has('m:' + m.type)) used.set('m:' + m.type, { icon: m.icon || d.icon, name: d.name, kind: 'm' }); }
    const kinds = new Set(w.lines.map((l) => l.kind)), LK = MA.Links && MA.Links.pen ? MA.Links : null; for (const k of ['river', 'road', 'trail', 'border']) if (kinds.has(k) && MA.WORLD_LINES[k]) { if (LK && (k === 'road' || k === 'trail')) { const have = new Set(w.lines.filter((l) => l.kind === k).map(LK.styleKey)); for (const [t, d] of Object.entries(LK.TYPES)) if (have.has(t)) used.set('l:' + t, { line: k, look: t, name: d.name }); } else used.set('l:' + k, { line: k, name: MA.WORLD_LINES[k].name }); }
    const items = [...used.values()].slice(0, 14); if (!items.length) return;
    const unit = Math.min(w.W, w.H); const fs = unit * 0.016, row = fs * 1.9, pad = unit * 0.045; const bw = fs * 13, bh = row * items.length + fs * 2.6;
    const [x, y] = corner(w, w.settings.legendPos || 'tr', bw, bh, pad); ctx.save();
    ctx.fillStyle = U.rgba(th.paper, 0.86); ctx.strokeStyle = th.ink; ctx.lineWidth = fs * 0.09; ctx.fillRect(x, y, bw, bh); ctx.strokeRect(x, y, bw, bh); ctx.lineWidth = fs * 0.04; ctx.strokeRect(x + fs * 0.25, y + fs * 0.25, bw - fs * 0.5, bh - fs * 0.5);
    D.text(ctx, 'Legend', x + bw / 2, y + fs * 1.25, { size: fs * 1.05, font: 'Cinzel', weight: 700, spacing: 0.1, color: th.ink, halo: null });
    items.forEach((it, i) => { const cy = y + fs * 2.6 + row * (i + 0.5), ix = x + fs * 1.6;
      if (it.line) { const lw = fs * 0.35; ctx.save(); ctx.lineCap = 'round'; if (it.line === 'river') { ctx.strokeStyle = th.ink; ctx.lineWidth = lw * 1.5; ctx.beginPath(); ctx.moveTo(ix - fs * 0.8, cy); ctx.quadraticCurveTo(ix, cy - fs * 0.4, ix + fs * 0.8, cy); ctx.stroke(); ctx.strokeStyle = th.river; ctx.lineWidth = lw; ctx.stroke(); }
        else if (it.look) { const q = fs * 100, P = Object.assign(MA.Links.pen.paint({ kind: it.line, style: it.look }, 1), { w: lw * (it.look === 'path' ? 0.5 : 1) }); MA.Links.pen.body(ctx, [[ix - fs * 0.8, cy], [ix + fs * 0.8, cy]], P, q / lw); }
        else { ctx.strokeStyle = it.line === 'border' ? th.border : th.road; ctx.lineWidth = lw * 0.8; ctx.setLineDash(it.line === 'trail' ? [lw * 0.4, lw * 1.6] : it.line === 'border' ? [lw * 3, lw, lw * 0.6, lw] : [lw * 2.4, lw * 1.2]); ctx.beginPath(); ctx.moveTo(ix - fs * 0.8, cy); ctx.lineTo(ix + fs * 0.8, cy); ctx.stroke(); } ctx.restore(); }
      else D.badge(ctx, it.icon, ix, cy, fs * 1.5, '#f6ecd2', it.kind === 'm' ? '#8b1a1a' : th.ink, it.kind === 'm' ? '#8b1a1a' : th.ink);
      D.text(ctx, it.name, x + fs * 3, cy, { size: fs * 0.9, font: 'IM Fell English', align: 'left', color: th.ink, halo: null }); });
    ctx.restore();
  };
  Carto.rhumb = (ctx, w, th) => {
    const cx = w.W * 0.075 + w.H * 0.03, cy = w.H * 0.83; const R = Math.hypot(w.W, w.H); ctx.save(); ctx.lineWidth = Math.min(w.W, w.H) * 0.0012;
    for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2; ctx.strokeStyle = U.rgba(i % 4 === 0 ? th.ink : i % 2 ? th.border : th.water, i % 4 === 0 ? 0.3 : 0.2); ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); ctx.stroke(); }
    ctx.restore();
  };

  // ---------------------------------------------------------------- editor hooks
  const WE = MA.WorldEditor.prototype;
  // called by WorldEditor.render after the baked sheet is drawn
  WE.drawDetail = function (ctx, exporting) {
    if (exporting) return; const R = this.renderer; if (!R.detail) { R.detail = new Detail(R); R.detail.onReady = (r) => this.app.requestRender(r); }
    R.detail.draw(ctx, this.view, !!(this.app && this.app._pointerDown && this.isBrush && this.isBrush()));
  };
  // furniture drawn on top of everything else on the sheet
  WE.drawFurniture = function (ctx, th, exporting, dm) {
    const s = this.world.settings, L = this.layers;
    if (MA.NameLayers.labels.some((k) => L[k] !== false) && s.cartouche) Carto.cartouche(ctx, this.world, th);
    if (s.legend) Carto.legend(ctx, this.world, th, dm);
    if (s.scaleBar !== false) Carto.scaleBar(ctx, this.world, th);
  };

  // ---------------------------------------------------------------- settings + label panel
  const UI = MA.ui;
  if (UI && UI.settingsPanel) {
    const orig = UI.settingsPanel;
    UI.settingsPanel = (ed) => {
      const wrap = orig(ed); if (!ed || ed.kind !== 'world') return wrap; const s = ed.world.settings; const app = MA.app; const rr = () => app.requestRender();
      const pos = [['tl', 'Top left'], ['tc', 'Top centre'], ['tr', 'Top right'], ['bl', 'Bottom left'], ['bc', 'Bottom centre'], ['br', 'Bottom right']];
      const sec = MA.dom.h('div', { class: 'carto-sec' }); sec.appendChild(MA.dom.h('div', { class: 'form-h' }, 'Map furniture'));
      sec.appendChild(UI.form(s, [
        { k: 'frameStyle', label: 'Border style', type: 'select', opts: [['double', 'Double rule'], ['simple', 'Single rule'], ['ornate', 'Ornate with corners'], ['chart', 'Chart bars']], get: (o) => o.frameStyle || 'double', noHistory: true },
        { k: 'scaleBar', label: 'Show scale bar', type: 'checkbox', get: (o) => o.scaleBar !== false, noHistory: true },
        { k: 'scaleBarPos', label: 'Scale bar position', type: 'select', opts: pos, get: (o) => o.scaleBarPos || 'br', noHistory: true },
        { k: 'cartouche', label: 'Show title cartouche', type: 'checkbox', noHistory: true },
        { k: 'subtitle', label: 'Subtitle', ph: 'e.g. Being a true chart of the Western Reaches', noHistory: true },
        { k: 'cartouchePos', label: 'Title position', type: 'select', opts: pos, get: (o) => o.cartouchePos || 'tl', noHistory: true },
        { k: 'cartoucheSize', label: 'Title size', type: 'range', min: 0.5, max: 2.5, step: 0.05, get: (o) => o.cartoucheSize || 1, fmt: (v) => Math.round(v * 100) + '%', noHistory: true },
        { k: 'legend', label: 'Show legend', type: 'checkbox', noHistory: true },
        { k: 'legendPos', label: 'Legend position', type: 'select', opts: pos, get: (o) => o.legendPos || 'tr', noHistory: true },
      ], () => { app.changed(); rr(); }));
      sec.appendChild(MA.dom.h('p', { class: 'hint' }, 'Map styles: Ink & Wash, Monochrome Sketch, Sea Chart and Old Vellum are under "Map appearance". Everything here is included in PNG and PDF exports.'));
      const heads = [...wrap.querySelectorAll('.form-h')]; const before = heads.find((x) => x.textContent === 'Map size'); if (before) wrap.insertBefore(sec, before); else wrap.appendChild(sec);
      return wrap;
    };
  }
})(window.MA);
