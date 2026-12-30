/* D&D Map Builder - camera/view + shared drawing helpers */
'use strict';
(function (MA) {
  const U = MA.util;
  class View {
    constructor() { this.cam = { x: 0, y: 0, z: 1 }; this.vw = 800; this.vh = 600; this.minZ = 0.05; this.maxZ = 60; this.dpr = 1; }
    w2s(x, y) { return [(x - this.cam.x) * this.cam.z + this.vw / 2, (y - this.cam.y) * this.cam.z + this.vh / 2]; }
    s2w(sx, sy) { return [(sx - this.vw / 2) / this.cam.z + this.cam.x, (sy - this.vh / 2) / this.cam.z + this.cam.y]; }
    apply(ctx) { const z = this.cam.z * this.dpr; ctx.setTransform(z, 0, 0, z, this.dpr * (this.vw / 2) - this.cam.x * z, this.dpr * (this.vh / 2) - this.cam.y * z); }
    screen(ctx) { ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); }
    zoomAt(sx, sy, f) { const [wx, wy] = this.s2w(sx, sy); this.cam.z = U.clamp(this.cam.z * f, this.minZ, this.maxZ); const [nx, ny] = this.s2w(sx, sy); this.cam.x += wx - nx; this.cam.y += wy - ny; }
    fitZ(w, h, pad = 0.92) { return U.clamp(Math.min(this.vw / w, this.vh / h) * pad, this.minZ, this.maxZ); }
    // world-space box that needs drawing (the clip of a partial redraw, or the whole view), plus a margin
    cullBox(pad = 0) { const r = this.clipRect; const [x0, y0] = r ? this.s2w(r[0], r[1]) : this.s2w(0, 0), [x1, y1] = r ? this.s2w(r[2], r[3]) : this.s2w(this.vw, this.vh); return { x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad }; }
    visible() { const [x0, y0] = this.s2w(0, 0), [x1, y1] = this.s2w(this.vw, this.vh); return { x0, y0, x1, y1 }; }
  }
  MA.View = View;

  const Draw = MA.draw = {};
  // One thing that cannot be drawn must never spoil the rest of the picture. safe() runs fn; when it fails, whatever it left behind
  // on the canvas (a clip, a turned page) is undone, the fault goes to the console once and drawing carries on. Returns false then.
  const count = (ctx) => { if (ctx._depth != null) return; ctx._depth = 0; const save = ctx.save, restore = ctx.restore; ctx.save = function () { this._depth++; save.call(this); }; ctx.restore = function () { this._depth--; restore.call(this); }; };
  const faults = new Set();
  Draw.safe = (ctx, fn, what, id) => {
    count(ctx); const d = ctx._depth; try { fn(); return true; } catch (e) {
      while (ctx._depth > d) ctx.restore();
      const k = what + '|' + (id || '') + '|' + e; if (!faults.has(k)) { const first = !faults.size; faults.add(k); console.error('Could not draw ' + what + (id ? ' ' + id : ''), e); if (first && MA.dom && MA.dom.toast) setTimeout(() => MA.dom.toast(`Something could not be drawn and was left out (${what}). Nothing is lost: it is still saved in your world.`, 'error', 8000), 0); }
      return false; } };
  // soft drop shadow around a sheet: a few translucent rings (much cheaper than shadowBlur)
  Draw.sheetShadow = (ctx, W, H, z) => { const d = 5 / z, dy = 4 / z; ctx.save(); for (let i = 0; i < 6; i++) { const o = (i + 0.5) * d; ctx.strokeStyle = `rgba(0,0,0,${(0.5 * Math.pow(1 - i / 6, 2)).toFixed(3)})`; ctx.lineWidth = d; ctx.strokeRect(-o, -o + dy, W + 2 * o, H + 2 * o); } ctx.restore(); };
  // grid in world units over rect (bx,by,bw,bh)
  Draw.grid = (ctx, view, g, bx, by, bw, bh) => {
    if (!g || g.type === 'none') return; const z = view.cam.z; const size = Math.max(0.5, +g.size || 10); if (size * z < 7) return;
    const v = view.visible(); const x0 = Math.max(bx, v.x0), y0 = Math.max(by, v.y0), x1 = Math.min(bx + bw, v.x1), y1 = Math.min(by + bh, v.y1); if (x1 <= x0 || y1 <= y0) return;
    ctx.save(); ctx.beginPath(); ctx.rect(bx, by, bw, bh); ctx.clip(); ctx.strokeStyle = U.rgba(g.color || '#000', g.opacity != null ? g.opacity : 0.35); ctx.lineWidth = 1 / z; ctx.beginPath();
    if (g.type === 'square') {
      for (let x = bx + Math.floor((x0 - bx) / size) * size; x <= x1; x += size) { ctx.moveTo(x, y0); ctx.lineTo(x, y1); }
      for (let y = by + Math.floor((y0 - by) / size) * size; y <= y1; y += size) { ctx.moveTo(x0, y); ctx.lineTo(x1, y); }
    } else { // pointy-top hexes, size = width
      const w = size, r = w / Math.sqrt(3), rowH = 1.5 * r; const r0 = Math.floor((y0 - by) / rowH) - 1, r1 = Math.ceil((y1 - by) / rowH) + 1;
      for (let row = r0; row <= r1; row++) { const cy = by + row * rowH; const off = (row & 1) ? w / 2 : 0; const c0 = Math.floor((x0 - bx - off) / w) - 1, c1 = Math.ceil((x1 - bx - off) / w) + 1;
        for (let col = c0; col <= c1; col++) { const cx = bx + off + col * w; // draw 3 edges: top-left, left, bottom-left  + top-right
          ctx.moveTo(cx, cy - r); ctx.lineTo(cx - w / 2, cy - r / 2); ctx.lineTo(cx - w / 2, cy + r / 2); ctx.lineTo(cx, cy + r); ctx.moveTo(cx, cy - r); ctx.lineTo(cx + w / 2, cy - r / 2); } }
    }
    ctx.stroke(); ctx.restore();
  };
  // text with halo; size in world units
  Draw.text = (ctx, text, x, y, opt) => {
    const { size, font = 'MedievalSharp', color = '#2a1d10', halo = 'rgba(240,226,190,0.9)', haloW = 0.22, align = 'center', base = 'middle', spacing = 0, angle = 0, weight = '', italic = false, alpha = 1 } = opt;
    ctx.save(); ctx.translate(x, y); if (angle) ctx.rotate(angle); ctx.globalAlpha = alpha;
    ctx.font = `${italic ? 'italic ' : ''}${weight ? weight + ' ' : ''}${size}px "${font}", serif`; ctx.textAlign = align; ctx.textBaseline = base;
    if ('letterSpacing' in ctx) ctx.letterSpacing = (spacing * size) + 'px';
    if (Draw.under && Draw.under(ctx, opt, [{ t: text, x: 0, y: 0, a: 0 }])) { /* label-ink.js drew the outline and shadow */ } else if (halo) { ctx.lineJoin = 'round'; ctx.strokeStyle = halo; ctx.lineWidth = size * haloW; ctx.strokeText(text, 0, 0); }
    ctx.fillStyle = color; ctx.fillText(text, 0, 0); if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'; ctx.restore();
  };
  Draw.measure = (ctx, view, pts, unitFn) => {
    if (!pts || pts.length < 2) return; const z = view.cam.z; ctx.save(); ctx.lineWidth = 2.2 / z; ctx.strokeStyle = '#8b1a1a'; ctx.setLineDash([8 / z, 5 / z]); ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#8b1a1a'; for (const p of pts) { ctx.beginPath(); ctx.arc(p[0], p[1], 4 / z, 0, 7); ctx.fill(); }
    const L = MA.geom.polylineLength(pts); const last = pts[pts.length - 1];
    Draw.text(ctx, unitFn(L), last[0] + 10 / z, last[1] - 14 / z, { size: 15 / z, align: 'left', color: '#6b1010', font: 'IM Fell English', halo: 'rgba(255,248,230,0.95)', haloW: 0.35 }); ctx.restore();
  };
  Draw.compass = (ctx, x, y, R, ink, accent) => {
    ctx.save(); ctx.translate(x, y); ctx.lineWidth = R * 0.012; ctx.strokeStyle = ink;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.78, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, R * 0.7, 0, 7); ctx.stroke();
    for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2; ctx.beginPath(); ctx.moveTo(Math.cos(a) * R * 0.7, Math.sin(a) * R * 0.7); ctx.lineTo(Math.cos(a) * R * (i % 4 ? 0.74 : 0.78), Math.sin(a) * R * (i % 4 ? 0.74 : 0.78)); ctx.stroke(); }
    const star = (n, len, wid, rot, c1, c2) => { for (let i = 0; i < n; i++) { const a = rot + i / n * Math.PI * 2 - Math.PI / 2; const ca = Math.cos(a), sa = Math.sin(a), cp = Math.cos(a + Math.PI / 2), sp = Math.sin(a + Math.PI / 2);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(ca * len, sa * len); ctx.lineTo(cp * wid, sp * wid); ctx.closePath(); ctx.fillStyle = c1; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(ca * len, sa * len); ctx.lineTo(-cp * wid, -sp * wid); ctx.closePath(); ctx.fillStyle = c2; ctx.fill(); ctx.stroke(); } };
    star(8, R * 0.55, R * 0.06, Math.PI / 8, '#f4ead2', ink); star(4, R * 0.95, R * 0.11, 0, '#f4ead2', accent || ink);
    ctx.beginPath(); ctx.arc(0, 0, R * 0.05, 0, 7); ctx.fillStyle = accent || ink; ctx.fill();
    Draw.text(ctx, 'N', 0, -R * 1.08, { size: R * 0.24, font: 'Cinzel', weight: 700, color: ink, halo: 'rgba(240,226,190,0.9)' }); ctx.restore();
  };
  // pin / badge marker
  Draw.badge = (ctx, icon, x, y, size, fill, ring, iconColor, shape = 'circle') => {
    ctx.save();
    if (shape === 'pin') { const r = size / 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.bezierCurveTo(x - r * 0.4, y - r * 0.9, x - r * 1.05, y - r * 1.25, x - r, y - r * 1.9); ctx.arc(x, y - r * 1.9, r, Math.PI, 0); ctx.bezierCurveTo(x + r * 1.05, y - r * 1.25, x + r * 0.4, y - r * 0.9, x, y); ctx.closePath(); ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = size * 0.2; ctx.shadowOffsetY = size * 0.06; ctx.fillStyle = fill; ctx.fill(); ctx.shadowColor = 'transparent'; ctx.lineWidth = size * 0.07; ctx.strokeStyle = ring; ctx.stroke(); MA.icon.draw(ctx, icon, x, y - r * 1.9, size * 0.72, iconColor); ctx.restore(); return; }
    ctx.beginPath(); ctx.arc(x, y, size / 2, 0, 7); ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = size * 0.18; ctx.shadowOffsetY = size * 0.05; ctx.fillStyle = fill; ctx.fill(); ctx.shadowColor = 'transparent';
    ctx.lineWidth = size * 0.07; ctx.strokeStyle = ring; ctx.stroke(); ctx.beginPath(); ctx.arc(x, y, size * 0.41, 0, 7); ctx.lineWidth = size * 0.025; ctx.stroke();
    MA.icon.draw(ctx, icon, x, y, size * 0.66, iconColor); ctx.restore();
  };
  // densify a polyline with Chaikin smoothing (cached by array identity)
  const chaikinCache = new WeakMap();
  Draw.smoothPts = (pts, iter = 3) => {
    if (pts.length < 3) return pts; const c = chaikinCache.get(pts); if (c && c.n === pts.length && c.sig === pts[0][0] + pts[pts.length - 1][1]) return c.out;
    let p = pts; for (let k = 0; k < iter; k++) { const q = [p[0]]; for (let i = 0; i < p.length - 1; i++) { const a = p[i], b = p[i + 1]; q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } q.push(p[p.length - 1]); p = q; }
    chaikinCache.set(pts, { n: pts.length, sig: pts[0][0] + pts[pts.length - 1][1], out: p }); return p;
  };
  Draw.smoothClosed = (pts, iter = 3) => { if (pts.length < 3) return pts; let p = pts; for (let k = 0; k < iter; k++) { const q = []; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } p = q; } return p; };
})(window.MA);
