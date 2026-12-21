/* D&D Map Builder - "Build it for me": load a drawing, review what was found (tick boxes + repaint), then build the world.
   Detection lives in sketch-detect.js. The result is fed into the Map Wizard (land, terrain, lines, places), so everything
   it builds is an ordinary, editable world. The drawing is kept on the world as a faint layer you can show or hide. */
'use strict';
(function (MA) {
  const U = MA.util, { h } = MA.dom;
  // same colours as the Map Wizard's terrain paint, so the wizard reads them back as the right terrain
  const TCOL = { forest: '#2f6e34', ancient: '#183f25', mountains: '#7b5a3c', hills: '#b78c52', grass: '#93c05e', plains: '#d8d07e', farmland: '#c9a94e', valley: '#a6d872', desert: '#e6b257', dunes: '#f4d68c', swamp: '#55622d', marsh: '#7e9f60', snow: '#f6f8fb', tundra: '#a3b5ae', volcanic: '#962f1f', lake: '#3d80b6', cliffs: '#69655f', beach: '#f0dfa6' };
  const TKEYS = Object.keys(TCOL); const TRGB = TKEYS.map((k) => U.hexToRgb(TCOL[k]));
  const tName = (k) => (MA.TERRAIN.find((t) => t.key === k) || { name: k }).name;
  const tIcon = (k) => (MA.TERRAIN.find((t) => t.key === k) || { icon: 'grass' }).icon;
  const LINES = { river: ['River', 'waterfall', '#2b6cd6'], road: ['Road', 'road', '#8a5a2b'], trail: ['Trail', 'stone-path', '#a0783c'], border: ['Border', 'knight-banner', '#b02a2a'] };
  const LABELS = { region: 'Kingdom name', place: 'Place name', water: 'Sea name' };
  const STL_MAIN = ['village', 'hamlet', 'farming', 'town', 'market_town', 'city', 'fortified', 'castle', 'port', 'fishing_village', 'harbour_city', 'mining', 'ruins', 'monastery', 'wizard_enclave', 'frontier_fort'];
  const stlName = (t) => (MA.SETTLEMENTS[t] || { name: t }).name;
  const stlIcon = (t) => (MA.SETTLEMENTS[t] || { icon: 'village' }).icon;
  const mk = (w, hh) => { const c = document.createElement('canvas'); c.width = w; c.height = hh; return c; };
  const iconImgs = {};
  const iconImg = (name, fill) => { const k = name + fill; if (iconImgs[k]) return iconImgs[k]; const svg = MA.icon.svg(name).replace('<svg', `<svg xmlns="http://www.w3.org/2000/svg" fill="${fill}"`); const im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); im.onload = () => SI.inst && SI.inst.redraw(); return (iconImgs[k] = im); };

  const CSS = `
.sk-ov { position: fixed; inset: 0; z-index: 95; display: grid; grid-template-rows: auto 1fr auto; background: var(--wood); user-select: none; -webkit-user-select: none; animation: fadeIn .2s; }
.sk-ov .wz-body { grid-template-columns: 250px 1fr 330px; }
.sk-stage { cursor: crosshair; }
.sk-stage canvas { display: block; touch-action: none; }
.sk-title { font-family: var(--title); font-weight: 700; color: var(--gold2); font-size: 17px; letter-spacing: .06em; }
.sk-head-spacer { flex: 1; }
.sk-sum { display: flex; flex-direction: column; gap: 3px; font-size: 13px; }
.sk-sum div { display: flex; gap: 6px; align-items: center; } .sk-sum svg { fill: #5a2a14; }
.sk-grp-h { display: flex; align-items: center; gap: 6px; }
.sk-grp-h .wz-sec-t { flex: 1; border: 0; padding: 0; }
.sk-grp-h input { accent-color: #8a6a24; }
.sk-list { display: flex; flex-direction: column; gap: 2px; max-height: 230px; overflow-y: auto; }
.sk-row { display: grid; grid-template-columns: 18px 22px 1fr auto; align-items: center; gap: 5px; padding: 3px 5px; border-radius: 4px; border: 1px solid transparent; font-size: 13px; }
.sk-row:hover, .sk-row.hot { background: #fff7e0; border-color: #c9b07a; }
.sk-row.sel { background: #f7e3a2; border-color: var(--sel); }
.sk-row.off { opacity: .55; } .sk-row.off .sk-nm { text-decoration: line-through; }
.sk-row input[type=checkbox] { margin: 0; accent-color: #8a6a24; }
.sk-row select { font-family: var(--serif); font-size: 12px; max-width: 128px; padding: 1px 2px; border: 1px solid #b89a60; border-radius: 3px; background: #fffaf0; }
.sk-ico { width: 20px; height: 20px; border-radius: 4px; display: flex; align-items: center; justify-content: center; border: 1px solid rgba(0,0,0,.35); }
.sk-ico svg { width: 15px; height: 15px; fill: rgba(30,20,10,.85); }
.sk-nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--hand); font-size: 14px; }
.sk-conf { font-size: 11px; color: #7a6448; font-style: italic; }
.sk-empty { font-size: 12.5px; color: #6b5640; font-style: italic; }
.sk-legend { position: absolute; right: 10px; top: 10px; background: rgba(246,235,207,.93); border: 1px solid #6b4e33; border-radius: 6px; padding: 6px 9px; font-size: 12px; display: flex; flex-direction: column; gap: 2px; pointer-events: none; box-shadow: 0 3px 10px rgba(0,0,0,.4); }
.sk-legend i { display: inline-block; width: 18px; height: 10px; margin-right: 6px; vertical-align: middle; border-radius: 2px; }
.sk-hint { position: absolute; left: 12px; bottom: 10px; color: #f4e7c6; font-family: var(--hand); font-size: 14px; text-shadow: 0 1px 2px #000; pointer-events: none; }
.sk-swatches { display: grid; grid-template-columns: repeat(6, 1fr); gap: 3px; }
.sk-sw { height: 24px; border-radius: 4px; border: 1px solid rgba(0,0,0,.4); cursor: pointer; display: flex; align-items: center; justify-content: center; }
.sk-sw svg { width: 15px; height: 15px; fill: rgba(30,20,10,.8); }
.sk-sw.active { box-shadow: 0 0 0 2px var(--sel); }
.sk-choice-wrap { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.sk-choice { display: flex; flex-direction: column; gap: 6px; text-align: left; padding: 14px; border-radius: 8px; border: 1px solid #b89a60; background: rgba(255,255,255,.5); cursor: pointer; font-family: var(--serif); color: var(--ink); }
.sk-choice:hover { background: #fff7e0; border-color: var(--sel); }
.sk-choice b { font-family: var(--hand); font-size: 18px; font-weight: normal; display: flex; align-items: center; gap: 8px; }
.sk-choice b svg { width: 28px; height: 28px; fill: #7a2a1a; }
.sk-choice span { font-size: 13px; color: #4b3828; line-height: 1.35; }
.sk-choice img { width: 100%; max-height: 150px; object-fit: contain; background: #fff; border: 1px solid #c9b07a; border-radius: 4px; }
.sk-layer-chip { position: absolute; left: 12px; bottom: 78px; z-index: 4; display: flex; align-items: center; gap: 7px; padding: 5px 9px; background: linear-gradient(#f6ebcf, #e2cf9f); border: 1px solid #6b4e33; border-radius: 6px; box-shadow: 0 3px 10px rgba(0,0,0,.4); font-family: var(--hand); font-size: 13.5px; color: var(--ink); }
.sk-layer-chip svg { width: 18px; height: 18px; fill: #6b2a1a; }
.sk-layer-chip input[type=range] { width: 90px; accent-color: #8a6a24; }
.sk-layer-chip button { border: 1px solid #a88a50; background: rgba(255,255,255,.5); border-radius: 4px; cursor: pointer; font-family: var(--serif); font-size: 12px; padding: 2px 7px; }
.sk-layer-chip button:hover { background: #fff7e0; }
.sk-name { width: 100%; box-sizing: border-box; font-family: var(--hand); font-size: 14px; color: var(--ink); border: 1px solid transparent; border-bottom-color: #c9b07a; background: transparent; padding: 0 2px; border-radius: 3px; }
.sk-name:hover { border-color: #c9b07a; background: rgba(255,255,255,.4); }
.sk-name:focus { outline: none; border-color: var(--sel); background: #fffaf0; }
.sk-name::placeholder { color: #9a8466; font-style: italic; font-family: var(--serif); font-size: 12px; }
.sk-ai-tag { font-size: 10.5px; color: #fff; background: #8a5a2b; border-radius: 3px; padding: 0 4px; margin-left: 4px; font-style: normal; }
.sk-key { width: 100%; box-sizing: border-box; font-family: monospace; font-size: 13px; padding: 6px 8px; border: 1px solid #b89a60; border-radius: 4px; background: #fffaf0; }
.sk-ai-note { font-size: 12.5px; color: #4b3828; line-height: 1.4; }
.wz-drawing-offer { display: flex; align-items: center; gap: 12px; text-align: left; padding: 10px 12px; border-radius: 6px; border: 1px dashed #8a6a3a; background: rgba(255,255,255,.45); cursor: pointer; font-family: var(--serif); color: var(--ink); width: 100%; }
.wz-drawing-offer:hover { background: #fff7e0; border-style: solid; }
.wz-drawing-offer svg { width: 38px; height: 38px; fill: #7a2a1a; flex: none; }
.wz-drawing-offer b { font-family: var(--hand); font-size: 16px; font-weight: normal; }
.wz-drawing-offer span { font-size: 12.5px; color: #4b3828; }
`;
  const injectCss = () => { if (document.getElementById('sk-css')) return; const st = document.createElement('style'); st.id = 'sk-css'; st.textContent = CSS; document.head.appendChild(st); };

  // ---------------------------------------------------------------- entry points
  const SI = MA.SketchImport = {
    // ask for an image file; resolves to an <img> or null
    pickImage() { return new Promise((resolve) => { const f = h('input', { type: 'file', accept: 'image/*', class: 'hidden' }); document.body.appendChild(f); f.onchange = () => { const file = f.files[0]; f.remove(); if (!file) return resolve(null); const img = new Image(); img.onload = () => resolve(img); img.onerror = () => { MA.dom.toast('That file could not be read as an image.', 'warn'); resolve(null); }; img.src = URL.createObjectURL(file); }; f.click(); }); },
    // "Trace it" or "Build it for me"
    async choose(img) { injectCss(); const body = h('div', {}, h('p', { style: { marginTop: 0 } }, 'What would you like to do with this drawing?'), h('div', { class: 'sk-choice-wrap' }, h('button', { class: 'sk-choice', type: 'button', 'data-v': 'build', html: `<b>${MA.icon.svg('sparkles')} Build it for me</b><span>I'll read the coastline, islands, forests, mountains, rivers, roads and towns from your drawing and build the world. You check what I found and fix anything before it's built.</span>` }), h('button', { class: 'sk-choice', type: 'button', 'data-v': 'trace', html: `<b>${MA.icon.svg('quill')} Trace it myself</b><span>Show the drawing faintly behind the canvas and draw over it with the brushes.</span>` })), h('img', { src: img.src, style: { width: '100%', maxHeight: '220px', objectFit: 'contain', marginTop: '10px', background: '#fff', border: '1px solid #c9b07a', borderRadius: '4px' } }));
      return MA.dom.modal({ title: 'Your Drawing', body, wide: true, buttons: [{ label: 'Cancel', value: null }], onOpen: (box, close) => box.querySelectorAll('.sk-choice').forEach((b) => b.addEventListener('click', () => close(b.getAttribute('data-v')))) }); },
    open(img, wizard) { injectCss(); if (SI.inst) SI.inst.close(); SI.inst = new Review(img, wizard); },
  };

  // ---------------------------------------------------------------- review screen
  class Review {
    constructor(img, wizard) {
      this.img = img; this.wz = wizard; this.opts = { sensitivity: 0.5, gaps: -1, crop: 'auto' };
      this.tool = 'select'; this.brush = 10; this.paintKey = 'forest'; this.stlType = 'town'; this.alpha = 1; this.showFound = true; this.eraseText = true; this.hover = null; this.sel = null; this.hist = []; this.redoSt = [];
      this.build = { autoBiomes: true, rivers: false, roads: true, rough: 0.22 };
      this.buildDom(); this._key = (e) => this.keyDown(e); document.addEventListener('keydown', this._key, true);
      this.ro = new ResizeObserver(() => { this.resize(); this.fit(); this.redraw(); }); this.ro.observe(this.stage);
      setTimeout(() => this.detect(), 30);
    }
    close() { this.el.remove(); document.removeEventListener('keydown', this._key, true); this.ro.disconnect(); if (SI.inst === this) SI.inst = null; }
    buildDom() {
      const el = this.el = h('div', { class: 'sk-ov' });
      el.innerHTML = `<div class="wz-head"><span class="brand-ico">${MA.icon.svg('treasure-map')}</span><div><div class="sk-title">Build a Map from Your Drawing</div><div class="wz-sub">Check what I found, untick or repaint anything that's wrong, then build.</div></div><div class="sk-head-spacer"></div><button class="tb sk-x" title="Close (Esc)">✕ <span>Close</span></button></div>
        <div class="wz-body"><div class="wz-left"></div><div class="wz-stage sk-stage"><canvas></canvas><div class="sk-legend"></div><div class="sk-hint"></div><div class="wz-busy"><div class="wz-spin">${MA.icon.svg('compass')}</div><div class="wz-busy-t">Reading your drawing…</div></div></div><div class="wz-right"></div></div>
        <div class="wz-foot"><div class="wz-tip"></div><button class="btn sk-cancel">Cancel</button><button class="btn sk-tune" title="Open everything I found in the Map Wizard, to reshape the coast, paint terrain and move places before building">Fine-tune in the Map Wizard</button><button class="btn primary sk-build">${MA.icon.svg('crown')} Build my world</button></div>`;
      document.body.appendChild(el);
      this.stage = el.querySelector('.sk-stage'); this.cv = el.querySelector('canvas'); this.ctx = this.cv.getContext('2d');
      el.querySelector('.sk-x').onclick = el.querySelector('.sk-cancel').onclick = () => this.cancel();
      el.querySelector('.sk-build').onclick = () => this.apply('build'); el.querySelector('.sk-tune').onclick = () => this.apply('tune');
      this.el.querySelector('.wz-tip').innerHTML = '<b>Click</b> anything I found to tick or untick it · <b>drag</b> towns and names to move them · <b>wheel</b> to zoom · <b>right-drag</b> to pan.';
      this.legend();
      this.bindCanvas(); this.resize();
    }
    async cancel() { if (this.hist.length && !(await MA.dom.confirm('Stop building from this drawing?', 'Your fixes on this screen will be lost.', 'Stop'))) return; this.close(); }
    busy(on, t) { const b = this.el.querySelector('.wz-busy'); b.classList.toggle('hidden', !on); if (t) b.querySelector('.wz-busy-t').textContent = t; }

    // ---------- detection ----------
    async detect() {
      this.busy(true, 'Reading your drawing…'); await new Promise((r) => setTimeout(r, 40));
      try { this.res = MA.SketchDetect.analyze(this.img, this.opts); }
      catch (e) { console.error(e); this.busy(false); MA.dom.toast('Sorry, I could not read that drawing: ' + e.message, 'warn', 5000); return; }
      const r = this.res; this.w = r.w; this.h = r.h; this.N = r.w * r.h;
      this.land = Uint8Array.from(r.land); this.paintT = new Uint8Array(this.N).fill(255);
      this.items = r.items.map((it) => Object.assign({}, it));
      for (const it of this.items) if (it.group === 'label') it.on = true;
      this.linkNames(); this._clean = null; this._cleanKey = null;
      this.build.roads = !this.items.some((it) => it.group === 'line' && (it.kind === 'road' || it.kind === 'trail'));
      this.hist = []; this.redoSt = []; this.sel = null; this.hover = null;
      // the drawing itself, cropped like the analysis
      const ck = Math.min(1, 2400 / Math.max(r.crop.w, r.crop.h)); const c = this.crop = mk(Math.round(r.crop.w * ck), Math.round(r.crop.h * ck)); c.getContext('2d').drawImage(this.img, r.crop.x, r.crop.y, r.crop.w, r.crop.h, 0, 0, c.width, c.height);
      this.dirty(); this.fit(); this.busy(false); this.left(); this.panel(); this.redraw();
      const n = (g) => this.items.filter((it) => it.group === g).length;
      MA.dom.toast(r.landFrac < 0.01 ? 'I could not find any land. Try a higher sensitivity on the left, or paint the land with the Land brush.' : `Found the land${n('terrain') ? ', ' + n('terrain') + ' terrain areas' : ''}${n('line') ? ', ' + n('line') + ' rivers and roads' : ''}${n('place') ? ', ' + n('place') + ' settlements' : ''}. Check them over, then build.`, 'info', 4200);
    }
    // ---------- history ----------
    snapshot() { this.hist.push(this.state()); if (this.hist.length > 30) this.hist.shift(); this.redoSt = []; this.updUndo(); }
    state() { return { land: Uint8Array.from(this.land), paintT: Uint8Array.from(this.paintT), items: this.items.map((it) => Object.assign({}, it)) }; }
    restore(s) { this.land = s.land; this.paintT = s.paintT; this.items = s.items; this.sel = null; this.dirty(); this.panel(); this.redraw(); }
    undo() { if (!this.hist.length) return; this.redoSt.push(this.state()); this.restore(this.hist.pop()); this.updUndo(); }
    redo() { if (!this.redoSt.length) return; this.hist.push(this.state()); this.restore(this.redoSt.pop()); this.updUndo(); }
    updUndo() { const u = this.el.querySelector('.sk-undo'), r = this.el.querySelector('.sk-redo'); if (u) u.disabled = !this.hist.length; if (r) r.disabled = !this.redoSt.length; }

    // ---------- overlay image (sea tint, coast, terrain) ----------
    hints() { const H = new Uint8Array(this.N).fill(255); for (const it of this.items) if (it.group === 'terrain' && it.on) { const k = TKEYS.indexOf(it.terrain); if (k < 0) continue; for (const p of it.px) H[p] = k; } for (let i = 0; i < this.N; i++) { const t = this.paintT[i]; if (t === 254) H[i] = 255; else if (t !== 255) H[i] = t; } return H; }
    dirty() { this._ov = null; this._stats = null; }
    overlay() {
      if (this._ov) return this._ov; const { w, h, N, land } = this; const c = mk(w, h), x = c.getContext('2d'); const id = x.createImageData(w, h), d = id.data; const H = this.hints();
      for (let i = 0; i < N; i++) { const o = i * 4; const X = i % w; const edge = (X > 0 && land[i - 1] !== land[i]) || (X < w - 1 && land[i + 1] !== land[i]) || (i >= w && land[i - w] !== land[i]) || (i < N - w && land[i + w] !== land[i]);
        if (edge) { d[o] = 214; d[o + 1] = 74; d[o + 2] = 26; d[o + 3] = 255; continue; }
        if (!land[i]) { d[o] = 56; d[o + 1] = 118; d[o + 2] = 196; d[o + 3] = 105; continue; }
        const t = H[i]; if (t !== 255) { const rgb = TRGB[t]; d[o] = rgb[0]; d[o + 1] = rgb[1]; d[o + 2] = rgb[2]; d[o + 3] = 125; } }
      x.putImageData(id, 0, 0); return (this._ov = c);
    }
    stats() { if (this._stats) return this._stats; const { w, h, N, land } = this; let L = 0; for (let i = 0; i < N; i++) L += land[i];
      const lab = MA.SketchDetect._internal.label(land, w, h, false); const ar = new Int32Array(lab.n); for (let i = 0; i < N; i++) if (lab.lab[i] >= 0) ar[lab.lab[i]]++; let masses = 0; for (let k = 0; k < lab.n; k++) if (ar[k] > N * 0.0004) masses++;
      return (this._stats = { landPct: Math.round(L / N * 100), masses }); }

    // ---------- view ----------
    resize() { const r = this.stage.getBoundingClientRect(); const dpr = window.devicePixelRatio || 1; this.vw = Math.max(50, r.width); this.vh = Math.max(50, r.height); this.cv.width = Math.round(this.vw * dpr); this.cv.height = Math.round(this.vh * dpr); this.cv.style.width = this.vw + 'px'; this.cv.style.height = this.vh + 'px'; this.dpr = dpr; }
    fit() { if (!this.w) return; const s = Math.min(this.vw / this.w, this.vh / this.h) * 0.94; this.view = { s, ox: (this.vw - this.w * s) / 2, oy: (this.vh - this.h * s) / 2 }; }
    s2w(sx, sy) { const v = this.view; return [(sx - v.ox) / v.s, (sy - v.oy) / v.s]; }
    redraw() { if (this._raf) return; this._raf = requestAnimationFrame(() => { this._raf = 0; this.render(); }); }
    render() {
      const ctx = this.ctx, dpr = this.dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#2a1f17'; ctx.fillRect(0, 0, this.vw, this.vh); if (!this.res || !this.view) return;
      const v = this.view, s = v.s; ctx.save(); ctx.translate(v.ox, v.oy); ctx.scale(s, s);
      ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 18; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, this.w, this.h); ctx.shadowBlur = 0;
      ctx.imageSmoothingEnabled = true; ctx.globalAlpha = this.alpha; ctx.drawImage(this.drawing(), 0, 0, this.w, this.h); ctx.globalAlpha = 1;
      if (this.showFound) {
        ctx.imageSmoothingEnabled = s < 1.5; ctx.drawImage(this.overlay(), 0, 0); ctx.imageSmoothingEnabled = true;
        const hl = this.hover || this.sel; if (hl && hl.group === 'terrain') this.drawArea(ctx, hl);
        for (const it of this.items) if (it.group === 'line') this.drawLine(ctx, it, s);
        for (const it of this.items) if (it.group === 'label') this.drawLabel(ctx, it, s);
        for (const it of this.items) if (it.group === 'place') this.drawPlace(ctx, it, s);
        if (this.tool === 'select') for (const it of this.items) if (it.group === 'terrain') this.drawAreaTag(ctx, it, s);
      }
      // brush cursor
      if (this.cursor && ['land', 'sea', 'paint', 'erase'].includes(this.tool)) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5 / s; ctx.beginPath(); ctx.arc(this.cursor[0], this.cursor[1], this.brush, 0, 7); ctx.stroke(); ctx.strokeStyle = '#000'; ctx.lineWidth = 0.7 / s; ctx.stroke(); }
      ctx.restore();
    }
    drawArea(ctx, it) { if (!it._hl) { const c = mk(this.w, this.h), x = c.getContext('2d'), id = x.createImageData(this.w, this.h); for (const p of it.px) { id.data[p * 4] = 255; id.data[p * 4 + 1] = 214; id.data[p * 4 + 2] = 40; id.data[p * 4 + 3] = 150; } x.putImageData(id, 0, 0); it._hl = c; } ctx.imageSmoothingEnabled = false; ctx.drawImage(it._hl, 0, 0); ctx.imageSmoothingEnabled = true; }
    drawAreaTag(ctx, it, s) { const r = 9 / s; ctx.globalAlpha = it.on ? 1 : 0.55; ctx.fillStyle = it.on ? TCOL[it.terrain] || '#888' : '#999'; ctx.strokeStyle = (this.hover === it || this.sel === it) ? '#ffd640' : '#2e2014'; ctx.lineWidth = 1.6 / s; ctx.beginPath(); ctx.arc(it.cx, it.cy, r, 0, 7); ctx.fill(); ctx.stroke();
      const im = iconImg(tIcon(it.terrain), '#fff7e6'); if (im.complete && im.naturalWidth) ctx.drawImage(im, it.cx - r * 0.72, it.cy - r * 0.72, r * 1.44, r * 1.44); if (!it.on) this.cross(ctx, it.cx, it.cy, r, s); ctx.globalAlpha = 1; }
    cross(ctx, x, y, r, s) { ctx.strokeStyle = '#b02a2a'; ctx.lineWidth = 2.2 / s; ctx.beginPath(); ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r); ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r); ctx.stroke(); }
    drawLine(ctx, it, s) { const [, , col] = LINES[it.kind] || LINES.road; const hot = this.hover === it || this.sel === it; ctx.save(); ctx.lineCap = ctx.lineJoin = 'round';
      const path = () => { ctx.beginPath(); it.pts.forEach((p, k) => (k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); };
      path(); ctx.strokeStyle = hot ? 'rgba(255,214,64,.95)' : 'rgba(255,255,255,.75)'; ctx.lineWidth = (hot ? 9 : 6) / s; ctx.stroke();
      path(); ctx.strokeStyle = it.on ? col : '#8a8a8a'; ctx.lineWidth = 3.2 / s; if (!it.on || it.kind === 'trail') ctx.setLineDash([2 / s, 5 / s]); else if (it.kind === 'road' || it.kind === 'border') ctx.setLineDash([9 / s, 5 / s]); ctx.stroke(); ctx.setLineDash([]);
      if (it.kind === 'river' && it.on) { const e = it.pts[it.pts.length - 1], p = it.pts[it.pts.length - 2] || e; const a = Math.atan2(e[1] - p[1], e[0] - p[0]); const r = 8 / s; ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(e[0] + Math.cos(a) * r, e[1] + Math.sin(a) * r); ctx.lineTo(e[0] + Math.cos(a + 2.5) * r, e[1] + Math.sin(a + 2.5) * r); ctx.lineTo(e[0] + Math.cos(a - 2.5) * r, e[1] + Math.sin(a - 2.5) * r); ctx.fill(); }
      ctx.restore(); }
    drawPlace(ctx, it, s) { const r = 11 / s; const hot = this.hover === it || this.sel === it; ctx.globalAlpha = it.on ? 1 : 0.6; ctx.fillStyle = it.on ? '#f6ebcf' : '#ccc'; ctx.strokeStyle = hot ? '#ffd640' : '#5a1414'; ctx.lineWidth = (hot ? 3.5 : 2) / s; ctx.beginPath(); ctx.arc(it.x, it.y, r, 0, 7); ctx.fill(); ctx.stroke();
      const im = iconImg(stlIcon(it.type), '#5a1414'); if (im.complete && im.naturalWidth) ctx.drawImage(im, it.x - r * 0.75, it.y - r * 0.75, r * 1.5, r * 1.5); if (!it.on) this.cross(ctx, it.x, it.y, r, s);
      const nm = this.placeName(it); if (nm && it.on && !this.items.some((l) => l.group === 'label' && l.on && l.forPlace === it.id)) { ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.font = `${13 / s}px "MedievalSharp", serif`; ctx.lineWidth = 3 / s; ctx.strokeStyle = 'rgba(255,250,235,.9)'; ctx.strokeText(nm, it.x, it.y + r + 2 / s); ctx.fillStyle = '#3a1030'; ctx.fillText(nm, it.x, it.y + r + 2 / s); ctx.restore(); }
      ctx.globalAlpha = 1; }
    drawLabel(ctx, it, s) { const hot = this.hover === it || this.sel === it; const b = it.box || [it.x - 20, it.y - 6, it.x + 20, it.y + 6]; const bw = b[2] - b[0], bh = b[3] - b[1]; ctx.globalAlpha = it.on ? 1 : 0.55;
      const link = it.on && this.linked(it); if (link && link.on) { ctx.strokeStyle = 'rgba(122,31,107,.7)'; ctx.lineWidth = 1.4 / s; ctx.setLineDash([2 / s, 3 / s]); ctx.beginPath(); ctx.moveTo((b[0] + b[2]) / 2, (b[1] + b[3]) / 2); ctx.lineTo(link.x, link.y); ctx.stroke(); ctx.setLineDash([]); }
      ctx.strokeStyle = hot ? '#ffd640' : '#7a1f6b'; ctx.lineWidth = (hot ? 3 : 1.8) / s; ctx.setLineDash([5 / s, 3 / s]); ctx.strokeRect(b[0] - 2, b[1] - 2, bw + 4, bh + 4); ctx.setLineDash([]);
      // the name itself, as editable text where the writing was
      if (it.on) { const txt = it.name || (link ? '' : ''); ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const fs = Math.max(bh * 0.85, 9 / s); ctx.font = `${it.name ? '' : 'italic '}${fs}px "MedievalSharp", serif`; const t = txt || (this.eraseText && it.ink && it.ink.length ? '?' : ''); if (t) { const tw = ctx.measureText(t).width; const k = tw > bw * 1.15 && t !== '?' ? (bw * 1.15) / tw : 1; ctx.translate((b[0] + b[2]) / 2, (b[1] + b[3]) / 2); ctx.scale(k, 1); ctx.lineWidth = 3 / s; ctx.strokeStyle = 'rgba(255,250,235,.9)'; ctx.strokeText(t, 0, 0); ctx.fillStyle = it.name ? '#3a1030' : 'rgba(122,31,107,.6)'; ctx.fillText(t, 0, 0); } ctx.restore(); }
      ctx.font = `${12 / s}px "MedievalSharp", serif`; ctx.fillStyle = '#7a1f6b'; ctx.fillText(!it.on ? 'not a name' : link ? 'name of the ' + stlName(link.type).toLowerCase() : LABELS[it.style], b[0], b[1] - 5 / s); if (!it.on) this.cross(ctx, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2, 8 / s, s); ctx.globalAlpha = 1; }
    legend() { this.el.querySelector('.sk-legend').innerHTML = `<div><i style="background:rgba(56,118,196,.6)"></i>Sea</div><div><i style="background:#d64a1a;height:3px"></i>Coastline</div><div><i style="background:${LINES.river[2]};height:3px"></i>River</div><div><i style="background:${LINES.road[2]};height:3px"></i>Road / trail</div><div><i style="background:#f6ebcf;border:1px solid #5a1414;border-radius:50%;width:10px"></i>Settlement</div><div><i style="border:1px dashed #7a1f6b;height:8px"></i>Name</div>`; }

    // ---------- hit testing ----------
    hit(x, y) { const s = this.view.s; const R = 12 / s;
      let best = null, bd = 1e9; for (const it of this.items) { if (it.group === 'place') { const d = Math.hypot(it.x - x, it.y - y); if (d < R && d < bd) { bd = d; best = it; } } else if (it.group === 'label') { const b = it.box; if (x > b[0] - 4 && x < b[2] + 4 && y > b[1] - 4 && y < b[3] + 4) { const d = 0.5 * R; if (d < bd) { bd = d; best = it; } } } else if (it.group === 'terrain' && this.tool === 'select') { const d = Math.hypot(it.cx - x, it.cy - y); if (d < 10 / s && d < bd) { bd = d; best = it; } } }
      if (best) return best;
      for (const it of this.items) { if (it.group !== 'line') continue; const P = it.pts; for (let k = 1; k < P.length; k++) { const d = segD(x, y, P[k - 1], P[k]); if (d < 7 / s && d < bd) { bd = d; best = it; } } } if (best) return best;
      const i = Math.floor(y) * this.w + Math.floor(x); if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null;
      for (let k = this.items.length - 1; k >= 0; k--) { const it = this.items[k]; if (it.group !== 'terrain') continue; if (!it._set) it._set = new Set(it.px); if (it._set.has(i)) return it; } return null; }

    bindCanvas() {
      const cv = this.cv; const pos = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
      cv.addEventListener('contextmenu', (e) => e.preventDefault());
      cv.addEventListener('wheel', (e) => { e.preventDefault(); if (!this.view) return; const [sx, sy] = pos(e); const k = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0016)); const v = this.view; const ns = U.clamp(v.s * k, 0.1, 40); const f = ns / v.s; v.ox = sx - (sx - v.ox) * f; v.oy = sy - (sy - v.oy) * f; v.s = ns; this.redraw(); }, { passive: false });
      cv.addEventListener('pointerdown', (e) => { if (!this.res) return; cv.setPointerCapture(e.pointerId); const [sx, sy] = pos(e); const [x, y] = this.s2w(sx, sy);
        if (e.button === 1 || e.button === 2 || this.space) { this.drag = { kind: 'pan', sx, sy, ox: this.view.ox, oy: this.view.oy }; cv.style.cursor = 'grabbing'; return; }
        if (e.button !== 0) return; const t = this.tool;
        if (t === 'select') { const it = this.hit(x, y); this.drag = { kind: 'pick', it, sx, sy, moved: false }; if (it && (it.group === 'place' || it.group === 'label')) { this.drag.ox = it.x; this.drag.oy = it.y; this.drag.x0 = x; this.drag.y0 = y; } return; }
        if (t === 'flip') { this.flipAt(x, y); return; }
        if (t === 'addPlace') { this.snapshot(); const it = { id: U.uid('sk'), group: 'place', type: this.stlType, x, y, on: true, added: true }; this.items.push(it); this.sel = it; this.panel(); this.redraw(); return; }
        if (t === 'addName') { this.snapshot(); const sz = Math.max(8, this.w * 0.018); const it = { id: U.uid('sk'), group: 'label', style: this.land[Math.floor(y) * this.w + Math.floor(x)] ? 'place' : 'water', x, y, box: [x - sz * 2.5, y - sz / 2, x + sz * 2.5, y + sz / 2], size: sz, on: true, added: true }; this.items.push(it); this.sel = it; this.panel(); this.redraw(); return; }
        this.snapshot(); this.drag = { kind: 'paint', last: [x, y] }; this.dab(x, y, x, y); });
      cv.addEventListener('pointermove', (e) => { const [sx, sy] = pos(e); const [x, y] = this.s2w(sx, sy); this.cursor = [x, y]; const d = this.drag;
        if (!d) { if (this.tool === 'select' && this.res) { const it = this.hit(x, y); if (it !== this.hover) { this.hover = it; this.markRows(); } cv.style.cursor = it ? 'pointer' : ''; } this.hintAt(x, y); this.redraw(); return; }
        if (d.kind === 'pan') { this.view.ox = d.ox + sx - d.sx; this.view.oy = d.oy + sy - d.sy; this.redraw(); return; }
        if (d.kind === 'pick' && d.it && (d.it.group === 'place' || d.it.group === 'label')) { if (!d.moved && Math.hypot(sx - d.sx, sy - d.sy) > 4) { d.moved = true; this.snapshot(); } if (d.moved) { const dx = x - d.x0, dy = y - d.y0; const it = d.it; if (it.box && !it._b0) it._b0 = it.box.slice(); it.x = d.ox + dx; it.y = d.oy + dy; if (it.box) { const b0 = it._b0; it.box = [b0[0] + dx, b0[1] + dy, b0[2] + dx, b0[3] + dy]; } this.redraw(); } return; }
        if (d.kind === 'paint') { this.dab(d.last[0], d.last[1], x, y); d.last = [x, y]; } });
      const up = () => { const d = this.drag; this.drag = null; cv.style.cursor = ''; if (!d) return;
        if (d.kind === 'pick') { if (d.it && d.it._b0) delete d.it._b0; if (!d.moved) { if (d.it) { this.snapshot(); d.it.on = !d.it.on; this.sel = d.it; this.dirty(); this.panel(); this.scrollTo(d.it); } else { this.sel = null; this.panel(); } } this.redraw(); }
        if (d.kind === 'paint') { this.dirty(); this.panel(); this.redraw(); } };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('pointerleave', () => { this.cursor = null; if (this.hover) { this.hover = null; this.markRows(); } this.redraw(); });
    }
    hintAt(x, y) { const el = this.el.querySelector('.sk-hint'); if (!this.res || x < 0 || y < 0 || x >= this.w || y >= this.h) { el.textContent = ''; return; } const i = Math.floor(y) * this.w + Math.floor(x); const H = this.paintT[i] !== 255 && this.paintT[i] !== 254 ? this.paintT[i] : null; const it = this.hover; el.textContent = it ? this.itemName(it) + (it.on ? '' : ' (unticked)') : this.land[i] ? 'Land' + (H != null ? ' · ' + tName(TKEYS[H]) : '') : 'Sea'; }
    // brush stroke from a to b (work px)
    dab(ax, ay, bx, by) { const r = this.brush, t = this.tool, { w, h } = this; const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / Math.max(1, r * 0.4)));
      const k = TKEYS.indexOf(this.paintKey);
      for (let q = 0; q <= n; q++) { const cx = ax + (bx - ax) * q / n, cy = ay + (by - ay) * q / n; for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(h - 1, Math.ceil(cy + r)); y++) for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(w - 1, Math.ceil(cx + r)); x++) { if ((x - cx) ** 2 + (y - cy) ** 2 > r * r) continue; const i = y * w + x;
        if (t === 'land') this.land[i] = 1; else if (t === 'sea') this.land[i] = 0; else if (t === 'paint') { if (this.land[i]) this.paintT[i] = k; } else if (t === 'erase') this.paintT[i] = 254; } }
      this.dirty(); this.redraw(); }
    flipAt(x, y) { const { w, h } = this; if (x < 0 || y < 0 || x >= w || y >= h) return; const s0 = Math.floor(y) * w + Math.floor(x); const v = this.land[s0]; this.snapshot(); const st = [s0]; const seen = new Uint8Array(this.N); seen[s0] = 1; let n = 0;
      while (st.length) { const c = st.pop(); this.land[c] = 1 - v; n++; const cx = c % w, cy = (c / w) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (!seen[j] && this.land[j] === v) { seen[j] = 1; st.push(j); } } }
      this.dirty(); this.panel(); this.redraw(); MA.dom.toast(v ? 'That area is now sea.' : 'That area is now land.'); }
    keyDown(e) { if (!this.el.isConnected) return; const tag = (e.target.tagName || '').toLowerCase(); const typing = tag === 'input' || tag === 'textarea' || tag === 'select'; if (document.querySelector('.modal-back')) return; const mod = e.ctrlKey || e.metaKey; let handled = false;
      if (e.key === 'Escape') { if (typing) e.target.blur(); else if (this.tool !== 'select') { this.setTool('select'); } else this.cancel(); handled = true; }
      else if (mod && (e.key === 'z' || e.key === 'Z') && !typing) { e.shiftKey ? this.redo() : this.undo(); handled = true; }
      else if (mod && (e.key === 'y' || e.key === 'Y') && !typing) { this.redo(); handled = true; }
      else if (e.key === ' ' && !typing) { this.space = e.type === 'keydown'; handled = true; }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && !typing && this.sel) { this.snapshot(); if (this.sel.added) this.items = this.items.filter((q) => q !== this.sel); else this.sel.on = false; this.sel = null; this.dirty(); this.panel(); this.redraw(); handled = true; }
      else if (!typing && (e.key === '[' || e.key === ']')) { this.brush = U.clamp(this.brush + (e.key === '[' ? -2 : 2), 2, 80); this.left(); this.redraw(); handled = true; }
      if (handled) { e.preventDefault(); e.stopPropagation(); } }

    // ---------- left panel: fix tools + read again ----------
    setTool(t) { this.tool = t; this.left(); this.redraw(); }
    left() {
      const L = this.el.querySelector('.wz-left'); const keepScroll = L.scrollTop; L.innerHTML = ''; const W = MA.wizard;
      const tb = (id, ic, lb, sw) => h('button', { class: 'tool-btn' + (this.tool === id ? ' active' : ''), title: lb, type: 'button', onclick: () => this.setTool(id), html: (sw ? `<span class="swatch" style="background:${sw}">${MA.icon.svg(ic)}</span>` : `<span class="ico">${MA.icon.svg(ic)}</span>`) + `<span class="lbl">${U.esc(lb)}</span>` });
      const fix = [h('div', { class: 'tool-grid' }, tb('select', 'arrow-cursor', 'Tick / untick & move'), tb('flip', 'big-wave', 'Flip land ↔ sea'), tb('land', 'large-paint-brush', 'Land brush'), tb('sea', 'waves', 'Sea brush'), tb('paint', tIcon(this.paintKey), 'Paint terrain', TCOL[this.paintKey]), tb('erase', 'magic-broom', 'Erase terrain'), tb('addPlace', stlIcon(this.stlType), 'Add settlement'), tb('addName', 'scroll-quill', 'Add a name'))];
      if (['land', 'sea', 'paint', 'erase'].includes(this.tool)) fix.push(W.range('Brush size', 2, 80, 1, this.brush, (v) => v + ' px', (v) => { this.brush = v; this.redraw(); }));
      if (this.tool === 'paint') { const sw = h('div', { class: 'sk-swatches' }); for (const k of TKEYS) sw.appendChild(h('div', { class: 'sk-sw' + (k === this.paintKey ? ' active' : ''), title: tName(k), style: { background: TCOL[k] }, html: MA.icon.svg(tIcon(k)), onclick: () => { this.paintKey = k; this.left(); } })); fix.push(sw); }
      if (this.tool === 'addPlace') { const sel = h('select', {}, ...STL_MAIN.map((t) => h('option', { value: t, selected: t === this.stlType }, stlName(t)))); sel.onchange = () => { this.stlType = sel.value; this.left(); }; fix.push(W.fld('Settlement type', sel)); }
      if (this.tool === 'flip') fix.push(h('p', { class: 'hint' }, 'Click a piece of land to turn it into sea, or a patch of sea to turn it into land (handy when I mixed them up).'));
      fix.push(h('div', { class: 'btn-row' }, h('button', { class: 'btn sk-undo', html: MA.icon.svg('sands-of-time') + ' Undo', onclick: () => this.undo() }), h('button', { class: 'btn sk-redo', html: 'Redo', onclick: () => this.redo() })));
      L.appendChild(W.sec('Fix anything I got wrong', ...fix));
      { const has = !!AI.key(); const kids = [h('p', { class: 'hint', style: { marginTop: 0 } }, this.aiDone ? `Claude read this drawing: ${this.aiDone}` : 'Claude can read your handwriting, tell symbols apart and spot anything I missed. Optional: it needs your own Anthropic API key and sends this drawing to Anthropic.'), h('div', { class: 'btn-row' }, h('button', { class: 'btn' + (this.aiDone ? '' : ' primary'), html: MA.icon.svg('sparkles') + (this.aiDone ? ' Ask Claude again' : ' Read it with Claude'), onclick: () => this.askClaude() }))];
        if (has) kids.push(h('button', { class: 'linkish', type: 'button', style: { fontSize: '12px', background: 'none', border: 0, padding: 0, color: '#7a4a2a', textDecoration: 'underline', cursor: 'pointer', alignSelf: 'flex-start' }, onclick: () => { AI.forget(); this.left(); MA.dom.toast('Your API key was removed from this browser.'); } }, 'Forget my API key'));
        L.appendChild(W.sec('Ask Claude to help (optional)', ...kids)); }
      const sens = W.range('Sensitivity', 0, 1, 0.05, this.opts.sensitivity, (v) => (v < 0.3 ? 'bold lines only' : v > 0.7 ? 'faint pencil too' : 'normal'), (v) => (this.opts.sensitivity = v));
      const gapsAuto = this.opts.gaps < 0; const gapR = W.range('Close gaps in the coastline up to', 1, 30, 1, gapsAuto ? Math.round(this.res ? this.res.gaps : 6) : this.opts.gaps, (v) => v + ' px', (v) => (this.opts.gaps = v));
      gapR.style.display = gapsAuto ? 'none' : '';
      const ga = W.check('Close coastline gaps automatically', gapsAuto, (v) => { this.opts.gaps = v ? -1 : Math.round(this.res ? this.res.gaps : 6); gapR.style.display = v ? 'none' : ''; });
      const crop = W.check('Crop to the paper and any drawn frame', this.opts.crop !== 'none', (v) => (this.opts.crop = v ? 'auto' : 'none'));
      L.appendChild(W.sec('Read the drawing again', sens, ga, gapR, crop, h('div', { class: 'btn-row' }, h('button', { class: 'btn', html: MA.icon.svg('magnifying-glass') + ' Read again', onclick: async () => { if (this.hist.length && !(await MA.dom.confirm('Read the drawing again?', 'Your fixes on this screen will be replaced by a fresh reading.', 'Read again'))) return; this.detect(); } })), h('p', { class: 'hint' }, this.res ? `Took ${(this.res.ms / 1000).toFixed(1)}s · line width ${this.res.stroke.toFixed(1)} px · gaps closed up to ${this.res.gaps} px.` : '')));
      L.appendChild(W.sec('View', W.range('Drawing', 0, 1, 0.05, this.alpha, (v) => Math.round(v * 100) + '%', (v) => { this.alpha = v; this.redraw(); }), W.check('Show what I found', this.showFound, (v) => { this.showFound = v; this.redraw(); }), W.check('Wipe my writing off the drawing (names become text you can edit and move)', this.eraseText, (v) => { this.eraseText = v; this.redraw(); }), h('div', { class: 'btn-row' }, h('button', { class: 'btn', html: MA.icon.svg('compass') + ' Fit', onclick: () => { this.fit(); this.redraw(); } }))));
      L.scrollTop = keepScroll; this.updUndo();
    }

    // ---------- right panel: what was found ----------
    itemName(it) { if (it.group === 'terrain') return tName(it.terrain); if (it.group === 'line') return (LINES[it.kind] || LINES.road)[0]; if (it.group === 'place') return stlName(it.type); return LABELS[it.style] || 'Name'; }
    panel() {
      const R = this.el.querySelector('.wz-right'); const keep = {}; R.querySelectorAll('.sk-list').forEach((l) => (keep[l.dataset.g] = l.scrollTop)); R.innerHTML = ''; if (!this.res) return; const W = MA.wizard; const st = this.stats();
      const n = (g, f) => this.items.filter((it) => it.group === g && it.on && (!f || f(it))).length;
      const line = (ic, t) => h('div', { html: MA.icon.svg(ic) + ' ' + t });
      const sum = h('div', { class: 'sk-sum' }, line('island', `Land covers ${st.landPct}% · ${st.masses} ${st.masses === 1 ? 'landmass' : 'landmasses and islands'}`), line('forest', `${n('terrain')} terrain areas`), line('waterfall', `${n('line', (i) => i.kind === 'river')} rivers · ${n('line', (i) => i.kind !== 'river')} roads, trails and borders`), line('castle', `${n('place')} settlements`), line('scroll-quill', `${n('label')} names` + (n('label') ? ' · type what they say, or leave blank for a fantasy name' : '')));
      if (this.res.unread) sum.appendChild(h('div', { class: 'sk-conf' }, `${this.res.unread} small marks I couldn't read were left out.`));
      R.appendChild(W.sec('What I found', sum, h('div', { class: 'btn-row' }, h('button', { class: 'btn', html: MA.icon.svg('big-wave') + ' Swap all land and sea', title: 'Use this if I coloured the sea as land', onclick: () => { this.snapshot(); for (let i = 0; i < this.N; i++) this.land[i] = 1 - this.land[i]; this.dirty(); this.panel(); this.redraw(); } }))));
      const group = (g, title, rowFn, empty) => { const list = this.items.filter((it) => it.group === g); const all = h('input', { type: 'checkbox', title: 'Tick or untick all' }); all.checked = list.length && list.every((it) => it.on); all.indeterminate = list.some((it) => it.on) && !all.checked; all.disabled = !list.length; all.onchange = () => { this.snapshot(); list.forEach((it) => (it.on = all.checked)); this.dirty(); this.panel(); this.redraw(); };
        const box = h('div', { class: 'sk-list', 'data-g': g }); for (const it of list) box.appendChild(this.row(it, rowFn(it))); if (!list.length) box.appendChild(h('div', { class: 'sk-empty' }, empty));
        R.appendChild(h('div', { class: 'wz-sec' }, h('div', { class: 'sk-grp-h' }, all, h('div', { class: 'wz-sec-t' }, `${title} (${list.length})`)), box)); box.scrollTop = keep[g] || 0; };
      group('terrain', 'Terrain', (it) => this.sel_(TKEYS.map((k) => [k, tName(k)]), it.terrain, (v) => { it.terrain = v; delete it._hl; this.dirty(); }), 'No forests, mountains or coloured areas found. Paint some with the terrain brush, or let me fill the land naturally.');
      group('line', 'Rivers, roads & borders', (it) => this.sel_(Object.keys(LINES).map((k) => [k, LINES[k][0]]), it.kind, (v) => { it.kind = v; }), 'No rivers or roads found.');
      group('place', 'Settlements', (it) => this.sel_(Array.from(new Set(STL_MAIN.concat([it.type]))).map((t) => [t, stlName(t)]), it.type, (v) => { it.type = v; }), 'No settlements found. Draw dots, circles or little castles, or add them here with “Add settlement”.');
      group('label', 'Names', (it) => this.sel_(Object.keys(LABELS).map((k) => [k, LABELS[k]]), it.style, (v) => { it.style = v; }), 'No handwriting found.');
      const b = this.build;
      R.appendChild(W.sec('When I build', W.check('Fill blank land with natural terrain (meadows, woods, hills)', b.autoBiomes, (v) => (b.autoBiomes = v)), W.check('Add a few extra rivers', b.rivers, (v) => (b.rivers = v)), W.check('Join settlements with roads', b.roads, (v) => (b.roads = v)),
        W.range('Coastline', 0, 0.8, 0.05, b.rough, (v) => (v < 0.15 ? 'exactly as drawn' : v < 0.4 ? 'close to my drawing' : 'more natural'), (v) => (b.rough = v)), h('p', { class: 'hint' }, 'Your drawing stays on the map as a faint layer you can show or hide.')));
    }
    sel_(opts, val, on) { const s = h('select', {}, ...opts.map(([v, l]) => h('option', { value: v, selected: v === val }, l))); s.onchange = () => { this.snapshot(); on(s.value); this.panel(); this.redraw(); }; s.onclick = (e) => e.stopPropagation(); return s; }
    row(it, ctrl) {
      const cb = h('input', { type: 'checkbox' }); cb.checked = it.on; cb.onchange = () => { this.snapshot(); it.on = cb.checked; this.dirty(); this.panel(); this.redraw(); };
      let ico; if (it.group === 'terrain') ico = h('span', { class: 'sk-ico', style: { background: TCOL[it.terrain] }, html: MA.icon.svg(tIcon(it.terrain)) }); else if (it.group === 'line') ico = h('span', { class: 'sk-ico', style: { background: '#fff8e6' }, html: MA.icon.svg(LINES[it.kind][1]).replace('<svg', `<svg style="fill:${LINES[it.kind][2]}"`) }); else if (it.group === 'place') ico = h('span', { class: 'sk-ico', style: { background: '#f6ebcf' }, html: MA.icon.svg(stlIcon(it.type)) }); else ico = h('span', { class: 'sk-ico', style: { background: '#f3e1f0' }, html: MA.icon.svg('scroll-quill') });
      const conf = it.added ? 'added by you' : it.group === 'terrain' ? (it.src === 'claude' ? 'spotted by Claude' : it.src === 'colour' ? 'from colour' : it.src === 'outline' ? 'from outline' : (it.count ? it.count + ' symbols' : 'from scribbles')) : it.group === 'line' ? Math.round(it.len || 0) + ' px long' : it.group === 'label' ? (this.linked(it) ? 'names the ' + stlName(this.linked(it).type).toLowerCase() + ' next to it' : 'handwriting') : (it.shape === 'castle' ? 'castle mark' : it.shape === 'ring' || it.shape === 'cityRing' ? 'circle mark' : 'dot');
      const r = h('div', { class: 'sk-row' + (it.on ? '' : ' off') + (this.sel === it ? ' sel' : ''), 'data-id': it.id }, cb, ico, h('div', { class: 'sk-nm' }, it.group === 'label' || it.group === 'place' ? this.nameInput(it) : this.itemName(it), h('div', { class: 'sk-conf', html: U.esc(conf) + (it.ai ? '<span class="sk-ai-tag">Claude</span>' : '') })), ctrl);
      r.addEventListener('mouseenter', () => { this.hover = it; this.redraw(); }); r.addEventListener('mouseleave', () => { if (this.hover === it) { this.hover = null; this.redraw(); } });
      r.addEventListener('click', (e) => { if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return; this.sel = it; this.panel(); this.centerOn(it); });
      return r; }
    markRows() { this.el.querySelectorAll('.sk-row').forEach((r) => r.classList.toggle('hot', !!this.hover && r.dataset.id === this.hover.id)); }
    scrollTo(it) { const r = this.el.querySelector(`.sk-row[data-id="${it.id}"]`); if (r) r.scrollIntoView({ block: 'nearest' }); }
    centerOn(it) { const p = it.group === 'line' ? it.pts[Math.floor(it.pts.length / 2)] : it.group === 'terrain' ? [it.cx, it.cy] : [it.x, it.y]; const v = this.view; const [sx, sy] = [v.ox + p[0] * v.s, v.oy + p[1] * v.s]; if (sx < 40 || sy < 40 || sx > this.vw - 40 || sy > this.vh - 40) { v.ox += this.vw / 2 - sx; v.oy += this.vh / 2 - sy; } this.redraw(); }


    // ---------- names ----------
    linked(it) { return it.forPlace ? this.items.find((p) => p.id === it.forPlace && p.group === 'place') || null : null; }
    placeName(p) { if (p.name && p.name.trim()) return p.name.trim(); const l = this.items.find((q) => q.group === 'label' && q.on && q.forPlace === p.id && q.name && q.name.trim()); return l ? l.name.trim() : ''; }
    // small handwriting right next to a settlement mark is that settlement's name
    linkNames() { const D = Math.max(this.w, this.h); const places = this.items.filter((p) => p.group === 'place'); const taken = new Set(this.items.filter((q) => q.forPlace).map((q) => q.forPlace));
      for (const it of this.items) { if (it.group !== 'label' || it.style !== 'place' || it.forPlace) continue; const b = it.box, reach = Math.max((b[3] - b[1]) * 2.2, D * 0.03); let best = null, bd = 1e9;
        for (const p of places) { if (taken.has(p.id)) continue; const d = Math.hypot(Math.max(b[0] - p.x, 0, p.x - b[2]), Math.max(b[1] - p.y, 0, p.y - b[3])); if (d < reach && d < bd) { bd = d; best = p; } }
        if (best) { it.forPlace = best.id; taken.add(best.id); } } }
    nameInput(it) { const link = it.group === 'label' && this.linked(it);
      const ph = it.group === 'place' ? 'Name (optional)' : link ? 'Name of the ' + stlName(link.type).toLowerCase() : 'What does it say?';
      const inp = h('input', { type: 'text', class: 'sk-name', value: it.name || '', placeholder: ph, spellcheck: 'false', title: it.group === 'label' ? 'Type the name you wrote. Leave it blank and I will make one up.' : 'Leave it blank and I will make one up.' });
      let snap = false; inp.addEventListener('focus', () => { snap = false; this.sel = it; this.centerOn(it); this.el.querySelectorAll('.sk-row').forEach((r) => r.classList.toggle('sel', r.dataset.id === it.id)); });
      inp.addEventListener('input', () => { if (!snap) { this.snapshot(); snap = true; } it.name = inp.value; this.redraw(); });
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
      inp.addEventListener('click', (e) => e.stopPropagation()); return inp; }
    // the drawing, with the writing of every ticked name wiped off
    drawing() { if (!this.eraseText || !this.crop) return this.crop; const labs = this.items.filter((it) => it.group === 'label' && it.on && it.ink && it.ink.length); const key = labs.map((it) => it.id).join(',');
      if (this._clean && this._cleanKey === key) return this._clean; this._cleanKey = key; return (this._clean = labs.length ? wipe(this.crop, this.w, this.h, labs, this.res && this.res.stroke) : this.crop); }

    // ---------- Claude (optional, needs the user's own API key) ----------
    async askClaude() {
      let key = AI.key(); if (!key) { key = await AI.askKey(); if (!key) return; }
      this.busy(true, 'Claude is reading your drawing… this can take up to a minute'); let out, img;
      try { img = AI.image(this.crop); out = await AI.read(key, img, this.aiPrompt(img)); }
      catch (e) { this.busy(false); if (e.badKey) AI.forget(); this.left(); MA.dom.toast(e.message || String(e), 'warn', 7000); return; }
      this.busy(false); this.snapshot(); const msg = this.mergeAI(out, this.w / img.W, this.h / img.H); this.aiDone = msg; this.dirty(); this._clean = null; this.left(); this.panel(); this.redraw(); MA.dom.toast('Claude read your drawing: ' + msg + '. Undo puts it back.', 'info', 6000);
    }
    aiPrompt(img) { const kx = img.W / this.w, ky = img.H / this.h; const R = (v) => Math.round(v);
      this._aiRefs = { L: {}, P: {}, T: {} }; let nL = 0, nP = 0, nT = 0; const Ls = [], Ps = [], Ts = [];
      for (const it of this.items) { if (it.group === 'label' && !it.added) { const k = 'L' + ++nL; this._aiRefs.L[k] = it; const b = it.box; Ls.push(`${k} [${R(b[0] * kx)},${R(b[1] * ky)},${R(b[2] * kx)},${R(b[3] * ky)}]`); }
        else if (it.group === 'place') { const k = 'P' + ++nP; this._aiRefs.P[k] = it; Ps.push(`${k} (${R(it.x * kx)},${R(it.y * ky)}) ${it.type}`); }
        else if (it.group === 'terrain' && it.terrain !== 'lake') { const k = 'T' + ++nT; this._aiRefs.T[k] = it; Ts.push(`${k} (${R(it.cx * kx)},${R(it.cy * ky)}) ${it.terrain}`); } }
      return `This is a hand-drawn fantasy map, ${img.W}x${img.H} pixels. A fantasy map app wants to rebuild it digitally. Its automatic reader found the items below (pixel coordinates in this image, origin top left). It can find marks but cannot read handwriting or tell what a symbol means for sure, so please check its work and fill the gaps.

Writing it found (boxes x0,y0,x1,y1):
${Ls.join('\n') || '(none)'}

Settlement marks it found (x,y and its guess):
${Ps.join('\n') || '(none)'}

Terrain areas it found (centre x,y and its guess):
${Ts.join('\n') || '(none)'}

Fill in:
- writing: every name or word written on the map, with the text exactly as written (keep the drawer's spelling), what it names, and a tight box around the letters in pixels. ref is the L number when it matches a box above, or "" when the reader missed it. Leave out compass letters, scale bars and a map title or legend text unless it names a place on the map.
- not_writing: L numbers above that are not writing (doodles, symbols, hatching, waves).
- settlements: every settlement mark (dots, circles, castles, little houses, ports). ref is the P number when it matches one above, else "". type is the closest kind from the list (not_a_settlement for a P number that is not a settlement). name is the name written next to it, or "".
- terrain: terrain drawn on the map (mountain peaks, trees, marsh tufts, dunes, shading or colour) that the reader missed or guessed wrong, with its centre and rough radius in pixels. ref is the T number to correct a guess above, else "". Leave out areas it got right.
If the map has a legend or key, use it to read the symbols and colours.`; }
    mergeAI(out, sx, sy) { const refs = this._aiRefs || { L: {}, P: {}, T: {} }; const D = Math.max(this.w, this.h); let nNames = 0, nNew = 0, nStl = 0, nTer = 0, nOff = 0;
      const STYLE = { kingdom: 'region', region: 'region', sea: 'water', lake: 'water', river: 'water' };
      const box = (o) => [U.clamp(Math.min(o.x0, o.x1) * sx, 0, this.w - 1), U.clamp(Math.min(o.y0, o.y1) * sy, 0, this.h - 1), U.clamp(Math.max(o.x0, o.x1) * sx, 0, this.w - 1), U.clamp(Math.max(o.y0, o.y1) * sy, 0, this.h - 1)];
      const overlap = (a, b) => { const iw = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), ih = Math.min(a[3], b[3]) - Math.max(a[1], b[1]); if (iw <= 0 || ih <= 0) return 0; return (iw * ih) / Math.max(1, Math.min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1]))); };
      const seenP = new Set();
      // settlements first, so names can be tied to them
      for (const o of out.settlements || []) { let p = refs.P[o.ref]; const x = o.x * sx, y = o.y * sy;
        if (!p) p = this.items.find((q) => q.group === 'place' && !seenP.has(q.id) && Math.hypot(q.x - x, q.y - y) < D * 0.02);
        if (p) { seenP.add(p.id); if (o.type === 'not_a_settlement') { if (p.on) nOff++; p.on = false; continue; } if (STL_MAIN.includes(o.type) && o.type !== p.type) { p.type = o.type; p.ai = true; nStl++; } if (o.name && !p.name) { p.name = o.name; p.ai = true; } p.on = true; }
        else if (o.type !== 'not_a_settlement' && x >= 0 && y >= 0 && x < this.w && y < this.h) { const q = { id: U.uid('sk'), group: 'place', type: STL_MAIN.includes(o.type) ? o.type : 'village', x, y, name: o.name || '', on: true, added: true, ai: true, shape: 'dot' }; this.items.push(q); seenP.add(q.id); nStl++; } }
      for (const k of out.not_writing || []) { const it = refs.L[k]; if (it && it.on) { it.on = false; nOff++; } }
      const aiBoxes = [];
      for (const o of out.writing || []) { const text = String(o.text || '').trim(); if (!text) continue; const b = box(o); if (b[2] - b[0] < 2 || b[3] - b[1] < 2) continue; aiBoxes.push(b); const style = STYLE[o.names] || 'place';
        let it = refs.L[o.ref]; if (!it) { let best = 0; for (const q of this.items) if (q.group === 'label') { const ov = overlap(q.box, b); if (ov > 0.3 && ov > best) { best = ov; it = q; } } }
        if (it) { it.on = true; it.name = text; it.style = style; it.ai = true; nNames++;
          // Claude's box can hold more of the writing (a whole "Isle of Mist" where I found "Isle"): grow to it and take in any pieces inside
          const u = [Math.min(it.box[0], b[0]), Math.min(it.box[1], b[1]), Math.max(it.box[2], b[2]), Math.max(it.box[3], b[3])];
          if (u[2] - u[0] > (it.box[2] - it.box[0]) * 1.1 || u[3] - u[1] > (it.box[3] - it.box[1]) * 1.2) { const me = it; this.items = this.items.filter((q) => q === me || q.group !== 'label' || q.added || overlap(q.box, b) < 0.5);
            it.box = u; it.x = (u[0] + u[2]) / 2; it.y = (u[1] + u[3]) / 2; it.size = Math.max(it.size || 0, b[3] - b[1]); it.ink = MA.SketchDetect.inkFor(this.res, u, it.size, this.items.filter((p) => p.group === 'place').map((p) => [p.x, p.y])); it.inkBox = u.slice(); } }
        else { const size = Math.max(4, b[3] - b[1]); it = { id: U.uid('sk'), group: 'label', style, x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, box: b, size, on: true, added: true, ai: true, name: text, ink: MA.SketchDetect.inkFor(this.res, b, size, this.items.filter((p) => p.group === 'place').map((p) => [p.x, p.y])), inkBox: b.slice() }; this.items.push(it); nNew++; }
        if (o.names === 'settlement') { const cand = this.items.filter((p) => p.group === 'place' && p.on); let best = null, bd = Math.max((b[3] - b[1]) * 4, D * 0.05); for (const p of cand) { const d = Math.hypot(Math.max(b[0] - p.x, 0, p.x - b[2]), Math.max(b[1] - p.y, 0, p.y - b[3])); if (d < bd) { bd = d; best = p; } } if (best) { for (const q of this.items) if (q.forPlace === best.id && q !== it) delete q.forPlace; it.forPlace = best.id; if (!best.name) best.name = text; } }
        else delete it.forPlace; }
      // marks that sit inside a word were letters, not towns or rivers
      for (const q of this.items) { if (!q.on || q.added) continue; const inside = (x, y) => aiBoxes.some((b) => x > b[0] && x < b[2] && y > b[1] && y < b[3]);
        if (q.group === 'place' && !seenP.has(q.id) && inside(q.x, q.y)) { q.on = false; nOff++; }
        else if (q.group === 'line' && q.pts.every((p) => inside(p[0], p[1]))) { q.on = false; nOff++; } }
      for (const o of out.terrain || []) { if (!TKEYS.includes(o.kind)) continue; let t = refs.T[o.ref]; const x = o.x * sx, y = o.y * sy; const xi = Math.floor(x), yi = Math.floor(y); if (xi < 0 || yi < 0 || xi >= this.w || yi >= this.h) continue; const i = yi * this.w + xi;
        if (!t) t = this.items.find((q) => { if (q.group !== 'terrain') return false; if (!q._set) q._set = new Set(q.px); return q._set.has(i); });
        if (t) { if (t.terrain !== o.kind) { t.terrain = o.kind; t.ai = true; t.on = true; delete t._hl; nTer++; } continue; }
        const r = U.clamp((o.radius || 0) * sx, D * 0.015, D * 0.12); const px = []; for (let yy = Math.max(0, Math.floor(y - r)); yy <= Math.min(this.h - 1, Math.ceil(y + r)); yy++) for (let xx = Math.max(0, Math.floor(x - r)); xx <= Math.min(this.w - 1, Math.ceil(x + r)); xx++) { const j = yy * this.w + xx; if ((xx - x) ** 2 + (yy - y) ** 2 <= r * r && this.land[j]) px.push(j); }
        if (px.length > 20) { this.items.push({ id: U.uid('sk'), group: 'terrain', terrain: o.kind, px: Int32Array.from(px), cx: x, cy: y, on: true, conf: 0.8, src: 'claude', added: true, ai: true }); nTer++; } }
      const parts = []; if (nNames + nNew) parts.push(`${nNames + nNew} name${nNames + nNew === 1 ? '' : 's'} read${nNew ? ` (${nNew} I had missed)` : ''}`); if (nStl) parts.push(`${nStl} settlement${nStl === 1 ? '' : 's'} added or fixed`); if (nTer) parts.push(`${nTer} terrain area${nTer === 1 ? '' : 's'} added or fixed`); if (nOff) parts.push(`${nOff} wrong find${nOff === 1 ? '' : 's'} unticked`);
      return parts.join(', ') || 'nothing to change'; }

    // ---------- build ----------
    async apply(mode) {
      const wz = this.wz || MA.wizard; if (!wz.el) wz.open({});
      const { w, h: hh } = this; const st = wz.st;
      // match the map's shape to the drawing, keeping about the chosen number of cells
      const [W0, H0] = wz.WH; const A = W0 * H0, asp = w / hh;
      if (asp > 0.45 && asp < 2.6) { const W = Math.max(96, Math.round(Math.sqrt(A * asp))), H = Math.max(64, Math.round(W / asp)); st.size = W + 'x' + H; }
      wz.makeSketch(); const [W, H] = wz.WH; const SKW = wz.SKW, SKH = wz.SKH;
      const s = Math.min(SKW / w, SKH / hh), ox = (SKW - w * s) / 2, oy = (SKH - hh * s) / 2; const toSk = (p) => [ox + p[0] * s, oy + p[1] * s]; const cx = W / SKW, cy = H / SKH;
      // land
      const lc = mk(w, hh), lx = lc.getContext('2d'), li = lx.createImageData(w, hh); for (let i = 0; i < this.N; i++) if (this.land[i]) { li.data[i * 4] = li.data[i * 4 + 1] = li.data[i * 4 + 2] = li.data[i * 4 + 3] = 255; } lx.putImageData(li, 0, 0);
      const L = wz.land.getContext('2d'); L.clearRect(0, 0, SKW, SKH); L.imageSmoothingEnabled = true; L.imageSmoothingQuality = 'high'; L.drawImage(lc, ox, oy, w * s, hh * s); const ld = L.getImageData(0, 0, SKW, SKH); for (let i = 3; i < ld.data.length; i += 4) ld.data[i] = ld.data[i] > 127 ? 255 : 0; L.putImageData(ld, 0, 0);
      // terrain
      const Hn = this.hints(); const pc = mk(w, hh), px = pc.getContext('2d'), pi = px.createImageData(w, hh); for (let i = 0; i < this.N; i++) { const t = Hn[i]; if (t === 255 || !this.land[i]) continue; const rgb = TRGB[t]; pi.data[i * 4] = rgb[0]; pi.data[i * 4 + 1] = rgb[1]; pi.data[i * 4 + 2] = rgb[2]; pi.data[i * 4 + 3] = 255; } px.putImageData(pi, 0, 0);
      const P = wz.paint.getContext('2d'); P.clearRect(0, 0, SKW, SKH); P.imageSmoothingEnabled = false; P.drawImage(pc, ox, oy, w * s, hh * s);
      // rivers, roads, borders
      wz.lines = this.items.filter((it) => it.group === 'line' && it.on && it.pts.length > 1).map((it) => ({ kind: it.kind, pts: it.pts.map((p) => { const q = toSk(p); return [q[0] / SKW, q[1] / SKH]; }) }));
      // settlements and names
      wz.places = [];
      for (const it of this.items) { if (!it.on) continue; const q = toSk([it.x, it.y]); const x = q[0] * cx, y = q[1] * cy;
        if (it.group === 'place') wz.places.push({ id: U.uid('wp'), kind: 'settlement', type: it.type, x, y, name: this.placeName(it), scale: 1, notes: '', hidden: false });
        else if (it.group === 'label') { const lp = this.linked(it); if (lp && lp.on) continue; const style = it.style; const size = style === 'region' ? Math.round(Math.max(4, W / 55) * 10) / 10 : style === 'water' ? Math.round(Math.max(3, W / 75) * 10) / 10 : Math.round(Math.max(1.8, W / 140) * 10) / 10; wz.places.push({ id: U.uid('wp'), kind: 'label', style, x, y, name: (it.name || '').trim(), size, angle: 0, color: '', scale: 1 }); } }
      for (const p of wz.places) if (!p.name) p.name = wz.autoName(p);
      // the drawing: shown behind the wizard canvas, and kept on the finished world as a faint layer
      const dr = this.drawing(); const g = mk(dr.width, dr.height); g.getContext('2d').drawImage(dr, 0, 0); wz.guide = g; wz.guideAlpha = 0.35;
      const big = Math.max(this.crop.width, this.crop.height), k = Math.min(1, 1600 / big); const jc = mk(Math.round(this.crop.width * k), Math.round(this.crop.height * k)); const jx = jc.getContext('2d'); jx.fillStyle = '#fff'; jx.fillRect(0, 0, jc.width, jc.height); jx.drawImage(dr, 0, 0, jc.width, jc.height);
      wz.sketchLayer = { src: jc.toDataURL('image/jpeg', 0.82), x: ox * cx, y: oy * cy, w: w * s * cx, h: hh * s * cy, alpha: 0.3, show: true };
      const b = this.build; Object.assign(st, { rough: b.rough, autoBiomes: b.autoBiomes, autoRelief: true, rivers: b.rivers ? 3 : 0, roads: b.roads, extraStl: 0, autoNames: true });
      wz.hist = []; wz.redoSt = []; wz.prev = null; wz.prevKey = ''; wz._sketchVer = (wz._sketchVer || 0) + 1; wz.compDirty = true; wz.maxStep = 4;
      this.close();
      if (mode === 'build') { await wz.create(); }
      else { await wz.go(1); wz.fit && wz.fit(); wz.redraw(); MA.dom.toast('Here is everything I found. Reshape the coast or paint terrain, then press Next to place names and forge the world.', 'info', 5200); }
    }
  }

  // wipe each name's ink off the drawing: the pen strokes (a little wider, to catch the soft edge of a photo) are filled
  // in from the paper around them, smoothly, so shading and the light falling across a photo carry on through
  function wipe(src, w, h, labs, sw) {
    const out = mk(src.width, src.height), o = out.getContext('2d'); o.drawImage(src, 0, 0); const kx = src.width / w, ky = src.height / h; const r = Math.max(2, Math.ceil(sw || 2) + 1);
    for (const it of labs) { const b = it.inkBox || it.box; const pad = r + 3;
      const X0 = Math.max(0, Math.floor(b[0] - pad)), Y0 = Math.max(0, Math.floor(b[1] - pad)); let X1 = Math.min(w - 1, Math.ceil(b[2] + pad)), Y1 = Math.min(h - 1, Math.ceil(b[3] + pad));
      // the ink may run a little outside the box
      for (const i of it.ink) { const x = i % w, y = (i / w) | 0; if (x + r + 2 > X1) X1 = Math.min(w - 1, x + r + 2); if (y + r + 2 > Y1) Y1 = Math.min(h - 1, y + r + 2); }
      let x0 = X0, y0 = Y0; for (const i of it.ink) { const x = i % w, y = (i / w) | 0; x0 = Math.max(0, Math.min(x0, x - r - 2)); y0 = Math.max(0, Math.min(y0, y - r - 2)); }
      const bw = X1 - x0 + 1, bh = Y1 - y0 + 1; if (bw < 2 || bh < 2 || !it.ink.length) continue;
      const m = new Uint8Array(bw * bh); for (const i of it.ink) { const x = (i % w) - x0, y = ((i / w) | 0) - y0; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { if (dx * dx + dy * dy > r * r + 1) continue; const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < bw && Y < bh) m[Y * bw + X] = 1; } }
      const cx0 = Math.floor(x0 * kx), cy0 = Math.floor(y0 * ky), cw = Math.min(out.width - cx0, Math.ceil(bw * kx)), ch = Math.min(out.height - cy0, Math.ceil(bh * ky)); if (cw < 2 || ch < 2) continue;
      const im = o.getImageData(cx0, cy0, cw, ch), d = im.data; const hole = new Uint8Array(cw * ch);
      for (let y = 0; y < ch; y++) { const my = Math.min(bh - 1, Math.floor(y / ky)); for (let x = 0; x < cw; x++) if (m[my * bw + Math.min(bw - 1, Math.floor(x / kx))]) hole[y * cw + x] = 1; }
      fillHoles(d, hole, cw, ch); o.putImageData(im, cx0, cy0); }
    return out;
  }
  // push-pull fill: average the known pixels down a pyramid, then fill each hole from the level above it
  function fillHoles(d, hole, W, H) {
    const lv = []; let w = W, h = H; let c = new Float32Array(w * h * 3), wt = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) if (!hole[i]) { c[i * 3] = d[i * 4]; c[i * 3 + 1] = d[i * 4 + 1]; c[i * 3 + 2] = d[i * 4 + 2]; wt[i] = 1; }
    lv.push({ w, h, c, wt });
    while (w > 1 || h > 1) { const nw = Math.max(1, Math.ceil(w / 2)), nh = Math.max(1, Math.ceil(h / 2)); const nc = new Float32Array(nw * nh * 3), nwt = new Float32Array(nw * nh);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, q = wt[i]; if (!q) continue; const j = (y >> 1) * nw + (x >> 1); nc[j * 3] += c[i * 3] * q; nc[j * 3 + 1] += c[i * 3 + 1] * q; nc[j * 3 + 2] += c[i * 3 + 2] * q; nwt[j] += q; }
      for (let j = 0; j < nw * nh; j++) if (nwt[j]) { nc[j * 3] /= nwt[j]; nc[j * 3 + 1] /= nwt[j]; nc[j * 3 + 2] /= nwt[j]; nwt[j] = Math.min(1, nwt[j]); }
      w = nw; h = nh; c = nc; wt = nwt; lv.push({ w, h, c, wt }); }
    for (let k = lv.length - 2; k >= 0; k--) { const L = lv[k], P = lv[k + 1];
      for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) { const i = y * L.w + x; const a = L.wt[i]; if (a >= 1) continue;
        // bilinear sample of the coarser level
        const fx = Math.min(P.w - 1, Math.max(0, (x - 0.5) / 2)), fy = Math.min(P.h - 1, Math.max(0, (y - 0.5) / 2)); const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(P.w - 1, x0 + 1), y1 = Math.min(P.h - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
        for (let ch = 0; ch < 3; ch++) { const v = (P.c[(y0 * P.w + x0) * 3 + ch] * (1 - tx) + P.c[(y0 * P.w + x1) * 3 + ch] * tx) * (1 - ty) + (P.c[(y1 * P.w + x0) * 3 + ch] * (1 - tx) + P.c[(y1 * P.w + x1) * 3 + ch] * tx) * ty; L.c[i * 3 + ch] = L.c[i * 3 + ch] * a + v * (1 - a); }
        L.wt[i] = 1; } }
    const L = lv[0]; for (let i = 0; i < W * H; i++) if (hole[i]) { d[i * 4] = L.c[i * 3]; d[i * 4 + 1] = L.c[i * 3 + 1]; d[i * 4 + 2] = L.c[i * 3 + 2]; }
  }

  // Claude reads the drawing (optional). The app has no server, so the browser calls the Anthropic API directly with the
  // user's own key (no SDK: the app has no build step or bundler, so a plain fetch keeps it a zero-install page).
  const AI = SI.AI = {
    STORE: 'ma:anthropic-key', mem: '', MODEL: 'claude-opus-5-5',
    key() { if (AI.mem) return AI.mem; try { return localStorage.getItem(AI.STORE) || ''; } catch (e) { return ''; } },
    forget() { AI.mem = ''; try { localStorage.removeItem(AI.STORE); } catch (e) { /* private mode */ } },
    async askKey() {
      const body = h('div', { class: 'sk-ai-note' },
        h('p', { style: { marginTop: 0 } }, 'Claude can read the names you wrote, tell your symbols apart and spot things I missed. Everything else in the Map Builder works without this.'),
        h('p', {}, 'It uses your own Anthropic API key, and this drawing is sent to Anthropic to be read. Each reading costs a few cents on your API account.'),
        h('p', {}, 'Get a key at ', h('a', { href: 'https://console.anthropic.com/settings/keys', target: '_blank', rel: 'noopener' }, 'console.anthropic.com'), ', then paste it here.'),
        h('input', { type: 'password', class: 'sk-key', placeholder: 'sk-ant-…', autocomplete: 'off', spellcheck: 'false' }),
        h('label', { class: 'fld chk', style: { marginTop: '8px' } }, h('input', { type: 'checkbox', class: 'sk-remember' }), h('span', {}, 'Remember my key in this browser')));
      const v = await MA.dom.modal({ title: 'Read My Drawing with Claude', body, buttons: [{ label: 'Cancel', value: null }, { label: 'Read my drawing', primary: true, value: (box) => ({ k: box.querySelector('.sk-key').value.trim(), keep: box.querySelector('.sk-remember').checked }) }],
        onOpen: (box, close) => { const i = box.querySelector('.sk-key'); setTimeout(() => i.focus(), 40); i.addEventListener('keydown', (e) => { if (e.key === 'Enter') close({ k: i.value.trim(), keep: box.querySelector('.sk-remember').checked }); }); } });
      if (!v || !v.k) return null; AI.mem = v.k; if (v.keep) { try { localStorage.setItem(AI.STORE, v.k); } catch (e) { /* private mode */ } } return v.k;
    },
    // the drawing at the largest size Claude reads without shrinking it, so the coordinates it gives match this image
    image(src) { const fits = (w, h) => Math.ceil(w / 28) * 28 <= 2576 && Math.ceil(h / 28) * 28 <= 2576 && Math.ceil(w / 28) * Math.ceil(h / 28) <= 4784;
      let s = 1, W = src.width, H = src.height; while (!fits(W, H) && s > 0.05) { s *= 0.98; W = Math.max(1, Math.round(src.width * s)); H = Math.max(1, Math.round(src.height * s)); }
      const c = mk(W, H), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, W, H); return { W, H, data: c.toDataURL('image/jpeg', 0.9).split(',')[1] }; },
    schema() { const int = { type: 'integer' }, str = { type: 'string' }; const obj = (props) => ({ type: 'object', additionalProperties: false, required: Object.keys(props), properties: props });
      return obj({ writing: { type: 'array', items: obj({ ref: str, text: str, names: { type: 'string', enum: ['kingdom', 'region', 'settlement', 'sea', 'lake', 'river', 'mountains', 'forest', 'island', 'landmark', 'other'] }, x0: int, y0: int, x1: int, y1: int }) },
        not_writing: { type: 'array', items: str },
        settlements: { type: 'array', items: obj({ ref: str, x: int, y: int, type: { type: 'string', enum: STL_MAIN.concat(['not_a_settlement']) }, name: str }) },
        terrain: { type: 'array', items: obj({ ref: str, kind: { type: 'string', enum: ['forest', 'ancient', 'mountains', 'hills', 'swamp', 'marsh', 'desert', 'dunes', 'snow', 'tundra', 'farmland', 'grass', 'volcanic', 'lake'] }, x: int, y: int, radius: int }) } }); },
    async read(key, img, prompt) {
      const fail = (m, extra) => Object.assign(new Error(m), extra || {}); const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 150000); let res;
      try {
        res = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', signal: ctl.signal,
          headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2026-10-21', 'anthropic-beta': 'server-side-fallback-2026-07-01', 'anthropic-dangerous-direct-browser-access': 'true' },
          body: JSON.stringify({ model: AI.MODEL, max_tokens: 16000, fallbacks: 'default', output_config: { effort: 'high', format: { type: 'json_schema', schema: AI.schema() } },
            system: 'You help a fantasy map maker app turn hand-drawn maps into digital ones. You look at a photo or scan of a drawing and report what is drawn and written on it, using pixel coordinates in the image you are given.',
            messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: img.data } }, { type: 'text', text: prompt }] }] }) });
      } catch (e) { throw fail(e.name === 'AbortError' ? 'Claude took too long to answer. Please try again.' : 'Could not reach Claude. Are you online? (Everything else works offline.)'); }
      finally { clearTimeout(tm); }
      let j = null; try { j = await res.json(); } catch (e) { /* not json */ }
      if (!res.ok) { const m = (j && j.error && j.error.message) || res.statusText;
        if (res.status === 401 || res.status === 403) throw fail('That API key was not accepted. Check it at console.anthropic.com and try again.', { badKey: true });
        if (res.status === 429 || res.status === 529) throw fail('Claude is busy right now. Please try again in a minute.');
        throw fail('Claude could not read the drawing: ' + m); }
      if (j.stop_reason === 'refusal') throw fail('Claude declined to read this drawing.');
      if (j.stop_reason === 'max_tokens') throw fail('Claude ran out of room before finishing. Please try again.');
      const text = (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
      try { return JSON.parse(text); } catch (e) { throw fail('Claude gave an answer I could not understand. Please try again.'); }
    },
  };
  function segD(x, y, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1]; const L = dx * dx + dy * dy || 1e-9; const t = U.clamp(((x - a[0]) * dx + (y - a[1]) * dy) / L, 0, 1); return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy); }

  // ---------------------------------------------------------------- the drawing as a layer on the finished world
  const SL = MA.SketchLayer = {
    imgs: new Map(),
    image(w) { const sk = w.sketch; if (!sk || !sk.src) return null; let im = SL.imgs.get(sk.src); if (!im) { im = new Image(); im.onload = () => { if (MA.app && MA.app.requestRender) MA.app.requestRender(); }; im.src = sk.src; SL.imgs.set(sk.src, im); } return im.complete && im.naturalWidth ? im : null; },
    // called by the world editor right after the terrain is drawn
    draw(ctx, w) { const sk = w.sketch; if (!sk || sk.show === false) return; const im = SL.image(w); if (!im) return; ctx.save(); ctx.globalAlpha = U.clamp(sk.alpha == null ? 0.3 : sk.alpha, 0, 1); ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(im, sk.x || 0, sk.y || 0, sk.w || w.W, sk.h || w.H); ctx.restore(); },
    // small floating control while a world with a drawing is open
    chip() {
      const app = MA.app; const w = app && app.world; const want = !!(w && w.sketch && app.mode === 'world' && !(MA.wizard && MA.wizard.el) && !SI.inst);
      let el = document.getElementById('sk-layer-chip'); if (!want) { if (el) el.remove(); SL._for = null; return; }
      if (el && SL._for === w) { const b = el.querySelector('.sk-eye'); b.textContent = w.sketch.show === false ? 'Show' : 'Hide'; return; }
      injectCss(); if (el) el.remove(); SL._for = w; const stage = document.getElementById('stage'); if (!stage) return;
      const changed = () => { app.changed(); app.requestRender(); };
      const eye = h('button', { class: 'sk-eye', type: 'button', title: 'Show or hide your drawing on the map' }, w.sketch.show === false ? 'Show' : 'Hide'); eye.onclick = () => { w.sketch.show = w.sketch.show === false; eye.textContent = w.sketch.show ? 'Hide' : 'Show'; changed(); };
      const op = h('input', { type: 'range', min: 0.05, max: 1, step: 0.05, value: w.sketch.alpha == null ? 0.3 : w.sketch.alpha, title: 'How strongly the drawing shows' }); op.oninput = () => { w.sketch.alpha = +op.value; if (w.sketch.show === false) { w.sketch.show = true; eye.textContent = 'Hide'; } app.requestRender(); }; op.onchange = () => changed();
      const rm = h('button', { type: 'button', title: 'Remove the drawing from this world for good' }, 'Remove'); rm.onclick = async () => { if (!(await MA.dom.confirm('Remove your drawing from this world?', 'The map stays as it is. Only the faint copy of your drawing is removed.', 'Remove'))) return; delete w.sketch; changed(); SL.chip(); };
      el = h('div', { id: 'sk-layer-chip', class: 'sk-layer-chip', html: MA.icon.svg('quill') + '<span>Your drawing</span>' }, eye, op, rm); stage.appendChild(el);
    },
  };
  injectCss();
  setInterval(() => { try { SL.chip(); } catch (e) { /* the app may not be ready yet */ } }, 700);
})(window.MA);
