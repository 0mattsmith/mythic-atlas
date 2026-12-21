/* D&D Map Builder - Workshop: hand-painted procedural materials (walls, floors, roofs).
   Each material is drawn once onto a small canvas, then reused by the 3D Workshop (as a texture)
   and by the 2D Building View (as a pattern), so a floor looks the same in both. */
'use strict';
(function (MA) {
  const S = 256; // texture size in px; one texture covers M.span feet
  const rng = (seed) => { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
  const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255; const t = f < 0 ? 0 : 255, p = Math.abs(f); r = Math.round((t - r) * p + r); g = Math.round((t - g) * p + g); b = Math.round((t - b) * p + b); return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1); };
  const noise = (ctx, r, n, a, col) => { ctx.fillStyle = col || '#000'; for (let i = 0; i < n; i++) { ctx.globalAlpha = a * r(); const s = 1 + r() * 2.5; ctx.fillRect(r() * S, r() * S, s, s); } ctx.globalAlpha = 1; };
  const grain = (ctx, r, n, col, a) => { ctx.strokeStyle = col; ctx.lineWidth = 1; for (let i = 0; i < n; i++) { ctx.globalAlpha = a * (0.4 + r() * 0.6); const y = r() * S; ctx.beginPath(); ctx.moveTo(0, y); for (let x = 0; x <= S; x += 16) ctx.lineTo(x, y + Math.sin(x / 30 + i) * 1.5); ctx.stroke(); } ctx.globalAlpha = 1; };
  // irregular stone blocks in rows
  function blocks(ctx, r, base, rows, cols, mortar, jitter, round) {
    ctx.fillStyle = mortar; ctx.fillRect(0, 0, S, S); const rh = S / rows;
    for (let j = 0; j < rows; j++) {
      const off = (j % 2) * 0.5; const n = cols;
      for (let i = -1; i < n + 1; i++) {
        const w = S / n; const x = (i + off) * w + (r() - 0.5) * jitter * w, y = j * rh; const ww = w * (0.86 + r() * 0.1), hh = rh * 0.86;
        ctx.fillStyle = shade(base, (r() - 0.5) * 0.22); if (round) { ctx.beginPath(); ctx.roundRect(x + 2, y + 2, ww - 2, hh - 2, round); ctx.fill(); } else ctx.fillRect(x + 2, y + 2, ww - 2, hh - 2);
        ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(x + 2, y + 2, ww - 2, 3); ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(x + 2, y + hh - 3, ww - 2, 3);
      }
    }
  }
  function planks(ctx, r, base, n, vertical) {
    const w = S / n; for (let i = 0; i < n; i++) { ctx.fillStyle = shade(base, (r() - 0.5) * 0.25); if (vertical) ctx.fillRect(i * w, 0, w, S); else ctx.fillRect(0, i * w, S, w); }
    ctx.save(); if (vertical) { ctx.translate(S, 0); ctx.rotate(Math.PI / 2); } grain(ctx, r, 40, shade(base, -0.35), 0.35); ctx.restore();
    ctx.fillStyle = 'rgba(30,18,8,0.55)'; for (let i = 0; i < n; i++) { if (vertical) ctx.fillRect(i * w, 0, 2, S); else ctx.fillRect(0, i * w, S, 2); const cut = r() * S; if (vertical) ctx.fillRect(i * w, cut, w, 2); else ctx.fillRect(cut, i * w, 2, w); }
    ctx.fillStyle = 'rgba(40,25,10,0.7)'; for (let i = 0; i < n; i++) { const p = r() * S; if (vertical) { ctx.fillRect(i * w + 4, p, 2, 2); ctx.fillRect(i * w + w - 6, p, 2, 2); } else { ctx.fillRect(p, i * w + 4, 2, 2); ctx.fillRect(p, i * w + w - 6, 2, 2); } }
  }
  // ----- the catalogue -----
  // span = feet covered by one texture tile; color = flat colour used for icons / far away; gp = cost per tile or segment
  const WALLS = {
    plaster: { name: 'Lime Plaster', color: '#e6dcc4', span: 10, gp: 1, draw(ctx, r) { ctx.fillStyle = '#e6dcc4'; ctx.fillRect(0, 0, S, S); noise(ctx, r, 2600, 0.08, '#6a5a40'); noise(ctx, r, 600, 0.12, '#ffffff'); for (let i = 0; i < 6; i++) { ctx.globalAlpha = 0.06; ctx.fillStyle = '#8a7650'; ctx.beginPath(); ctx.ellipse(r() * S, r() * S, 20 + r() * 40, 10 + r() * 20, r() * 3, 0, 7); ctx.fill(); } ctx.globalAlpha = 1; } },
    timber: { name: 'Timber Frame', color: '#d9cba8', span: 10, gp: 2, draw(ctx, r) { WALLS.plaster.draw(ctx, r); const B = '#4a3020'; ctx.fillStyle = B; ctx.fillRect(0, 0, 14, S); ctx.fillRect(S / 2 - 7, 0, 14, S); ctx.fillRect(0, S * 0.46, S, 12); ctx.fillRect(0, S - 12, S, 12); ctx.fillRect(0, 0, S, 10); ctx.save(); ctx.lineWidth = 11; ctx.strokeStyle = B; ctx.beginPath(); ctx.moveTo(14, S * 0.46); ctx.lineTo(S / 2 - 7, 10); ctx.moveTo(S / 2 + 7, S * 0.46 + 12); ctx.lineTo(S, S - 12); ctx.stroke(); ctx.restore(); grain(ctx, r, 30, '#2a1a10', 0.25); } },
    fieldstone: { name: 'Fieldstone', color: '#9b948a', span: 10, gp: 3, draw(ctx, r) { blocks(ctx, r, '#9b948a', 7, 5, '#5d574e', 0.35, 10); noise(ctx, r, 1800, 0.12); } },
    ashlar: { name: 'Dressed Stone', color: '#b8b0a0', span: 10, gp: 4, draw(ctx, r) { blocks(ctx, r, '#b8b0a0', 6, 3, '#857c6c', 0.04, 0); noise(ctx, r, 1500, 0.08); } },
    brick: { name: 'Red Brick', color: '#9a4a34', span: 6, gp: 3, draw(ctx, r) { blocks(ctx, r, '#9a4a34', 12, 4, '#cdbfa6', 0.0, 0); noise(ctx, r, 1500, 0.1); } },
    darkstone: { name: 'Keep Stone', color: '#5f6066', span: 12, gp: 5, draw(ctx, r) { blocks(ctx, r, '#62636a', 5, 3, '#34353a', 0.1, 4); noise(ctx, r, 2200, 0.15); noise(ctx, r, 300, 0.15, '#4f6a3a'); } },
    logs: { name: 'Log Cabin', color: '#7a5434', span: 8, gp: 2, draw(ctx, r) { const n = 8, h = S / n; for (let i = 0; i < n; i++) { const g = ctx.createLinearGradient(0, i * h, 0, i * h + h); const c = shade('#7a5434', (r() - 0.5) * 0.2); g.addColorStop(0, shade(c, -0.35)); g.addColorStop(0.3, shade(c, 0.12)); g.addColorStop(0.75, c); g.addColorStop(1, shade(c, -0.5)); ctx.fillStyle = g; ctx.fillRect(0, i * h, S, h); } grain(ctx, r, 40, '#3a2414', 0.3); } },
    planks: { name: 'Board & Batten', color: '#8a6440', span: 8, gp: 1, draw(ctx, r) { planks(ctx, r, '#8a6440', 8, true); } },
    wattle: { name: 'Wattle & Daub', color: '#b9a37c', span: 8, gp: 1, draw(ctx, r) { ctx.fillStyle = '#b9a37c'; ctx.fillRect(0, 0, S, S); noise(ctx, r, 3000, 0.16, '#4a3a20'); ctx.strokeStyle = 'rgba(70,50,25,0.25)'; ctx.lineWidth = 3; for (let y = 8; y < S; y += 18) { ctx.beginPath(); for (let x = 0; x <= S; x += 8) ctx.lineTo(x, y + Math.sin(x / 9 + y) * 3); ctx.stroke(); } } },
    painted_blue: { name: 'Painted Plaster (Blue)', color: '#6d88a6', span: 10, gp: 2, draw(ctx, r) { ctx.fillStyle = '#6d88a6'; ctx.fillRect(0, 0, S, S); noise(ctx, r, 2400, 0.08); noise(ctx, r, 500, 0.08, '#fff'); } },
    painted_ochre: { name: 'Painted Plaster (Ochre)', color: '#c99a4a', span: 10, gp: 2, draw(ctx, r) { ctx.fillStyle = '#c99a4a'; ctx.fillRect(0, 0, S, S); noise(ctx, r, 2400, 0.08); noise(ctx, r, 500, 0.08, '#fff'); } },
    tapestry: { name: 'Royal Hangings', color: '#7a2630', span: 6, gp: 6, draw(ctx, r) { ctx.fillStyle = '#7a2630'; ctx.fillRect(0, 0, S, S); ctx.fillStyle = '#d4a63a'; for (let y = 16; y < S; y += 64) for (let x = 16; x < S; x += 64) { ctx.beginPath(); ctx.moveTo(x + 16, y); ctx.lineTo(x + 26, y + 16); ctx.lineTo(x + 16, y + 32); ctx.lineTo(x + 6, y + 16); ctx.closePath(); ctx.fill(); } ctx.fillStyle = '#4a1218'; ctx.fillRect(0, 0, S, 6); ctx.fillRect(0, S - 6, S, 6); noise(ctx, r, 1600, 0.1); } },
  };
  const FLOORS = {
    oak: { name: 'Oak Boards', color: '#a8794a', span: 10, gp: 1, draw(ctx, r) { planks(ctx, r, '#a8794a', 10, false); } },
    darkwood: { name: 'Dark Boards', color: '#6b4528', span: 10, gp: 2, draw(ctx, r) { planks(ctx, r, '#6b4528', 10, false); } },
    flagstone: { name: 'Flagstones', color: '#9d968a', span: 10, gp: 2, draw(ctx, r) { blocks(ctx, r, '#9d968a', 4, 3, '#5c564c', 0.3, 6); noise(ctx, r, 1600, 0.1); } },
    cobble: { name: 'Cobbles', color: '#8a847a', span: 6, gp: 2, draw(ctx, r) { ctx.fillStyle = '#4f4a42'; ctx.fillRect(0, 0, S, S); for (let i = 0; i < 160; i++) { ctx.fillStyle = shade('#8a847a', (r() - 0.5) * 0.3); ctx.beginPath(); ctx.ellipse(r() * S, r() * S, 9 + r() * 7, 8 + r() * 6, r() * 3, 0, 7); ctx.fill(); } } },
    dirt: { name: 'Packed Earth', color: '#8c7354', span: 10, gp: 0, draw(ctx, r) { ctx.fillStyle = '#8c7354'; ctx.fillRect(0, 0, S, S); noise(ctx, r, 4000, 0.16, '#3a2a18'); noise(ctx, r, 800, 0.1, '#e0c89a'); } },
    rushes: { name: 'Strewn Rushes', color: '#b39a5c', span: 6, gp: 0, draw(ctx, r) { FLOORS.dirt.draw(ctx, r); ctx.lineWidth = 2; for (let i = 0; i < 500; i++) { ctx.strokeStyle = shade('#c8ad62', (r() - 0.5) * 0.4); const x = r() * S, y = r() * S, a = r() * 3, l = 8 + r() * 14; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke(); } } },
    marble: { name: 'Chequered Marble', color: '#cfc6b6', span: 10, gp: 5, draw(ctx, r) { const n = 4, t = S / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { ctx.fillStyle = (i + j) % 2 ? '#e8e2d6' : '#3a3634'; ctx.fillRect(i * t, j * t, t, t); } ctx.strokeStyle = 'rgba(120,110,100,0.35)'; for (let k = 0; k < 14; k++) { ctx.beginPath(); let x = r() * S, y = r() * S; ctx.moveTo(x, y); for (let s = 0; s < 6; s++) { x += (r() - 0.5) * 40; y += (r() - 0.5) * 40; ctx.lineTo(x, y); } ctx.stroke(); } } },
    terracotta: { name: 'Terracotta Tiles', color: '#b0603e', span: 6, gp: 3, draw(ctx, r) { blocks(ctx, r, '#b0603e', 4, 4, '#6e3a24', 0.0, 2); noise(ctx, r, 1200, 0.1); } },
    herringbone: { name: 'Herringbone Parquet', color: '#9b6a3c', span: 6, gp: 4, draw(ctx, r) { ctx.fillStyle = '#5a3a20'; ctx.fillRect(0, 0, S, S); const L = 48, Wd = 16; for (let y = -L; y < S + L; y += Wd) for (let x = -L; x < S + L; x += L) { const zig = ((x / L) | 0) % 2; ctx.save(); ctx.translate(x + (y % 32), y); ctx.rotate(zig ? Math.PI / 4 : -Math.PI / 4); ctx.fillStyle = shade('#9b6a3c', (r() - 0.5) * 0.25); ctx.fillRect(0, 0, L - 2, Wd - 2); ctx.restore(); } } },
    rug_red: { name: 'Woven Rug Floor', color: '#8c2f2f', span: 10, gp: 4, draw(ctx, r) { ctx.fillStyle = '#8c2f2f'; ctx.fillRect(0, 0, S, S); ctx.strokeStyle = '#d8b25a'; ctx.lineWidth = 6; ctx.strokeRect(14, 14, S - 28, S - 28); ctx.lineWidth = 3; ctx.strokeRect(30, 30, S - 60, S - 60); ctx.fillStyle = '#2e3e6a'; ctx.beginPath(); ctx.moveTo(S / 2, 50); ctx.lineTo(S - 50, S / 2); ctx.lineTo(S / 2, S - 50); ctx.lineTo(50, S / 2); ctx.closePath(); ctx.fill(); noise(ctx, r, 2000, 0.1); } },
    straw: { name: 'Stable Straw', color: '#d4b86a', span: 6, gp: 0, draw(ctx, r) { ctx.fillStyle = '#a88a44'; ctx.fillRect(0, 0, S, S); ctx.lineWidth = 2; for (let i = 0; i < 900; i++) { ctx.strokeStyle = shade('#e0c470', (r() - 0.5) * 0.45); const x = r() * S, y = r() * S, a = r() * 3, l = 10 + r() * 18; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke(); } } },
  };
  const ROOFS = {
    thatch: { name: 'Thatch', color: '#c9a54f', style: 'thatch', span: 8, gp: 1, draw(ctx, r) { ctx.fillStyle = '#9a7a34'; ctx.fillRect(0, 0, S, S); ctx.lineWidth = 2; for (let i = 0; i < 1400; i++) { ctx.strokeStyle = shade('#c9a54f', (r() - 0.5) * 0.45); const x = r() * S, y = r() * S, l = 12 + r() * 22; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (r() - 0.5) * 4, y + l); ctx.stroke(); } for (let y = 0; y < S; y += 32) { ctx.fillStyle = 'rgba(60,40,10,0.25)'; ctx.fillRect(0, y, S, 4); } } },
    claytile: { name: 'Clay Tiles', color: '#a84c34', style: 'tile', span: 6, gp: 3, draw(ctx, r) { const rows = 8, cols = 6, h = S / rows, w = S / cols; for (let j = 0; j < rows; j++) for (let i = -1; i <= cols; i++) { const x = i * w + (j % 2) * w / 2, y = j * h; const g = ctx.createLinearGradient(x, 0, x + w, 0); const c = shade('#a84c34', (r() - 0.5) * 0.2); g.addColorStop(0, shade(c, -0.3)); g.addColorStop(0.5, shade(c, 0.15)); g.addColorStop(1, shade(c, -0.3)); ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(x + 1, y, w - 2, h + 4, [0, 0, 10, 10]); ctx.fill(); } } },
    slate: { name: 'Slate', color: '#5f6670', style: 'slate', span: 6, gp: 4, draw(ctx, r) { const rows = 10, cols = 5, h = S / rows, w = S / cols; ctx.fillStyle = '#2f343a'; ctx.fillRect(0, 0, S, S); for (let j = 0; j < rows; j++) for (let i = -1; i <= cols; i++) { const x = i * w + (j % 2) * w / 2; ctx.fillStyle = shade('#5f6670', (r() - 0.5) * 0.25); ctx.fillRect(x + 1, j * h + 1, w - 2, h - 1); } noise(ctx, r, 1200, 0.1, '#fff'); } },
    shingle: { name: 'Wood Shingles', color: '#8a5a3c', style: 'wood', span: 6, gp: 2, draw(ctx, r) { const rows = 9, cols = 7, h = S / rows, w = S / cols; ctx.fillStyle = '#3a2416'; ctx.fillRect(0, 0, S, S); for (let j = 0; j < rows; j++) for (let i = -1; i <= cols; i++) { const x = i * w + (j % 2) * w / 2 + (r() - 0.5) * 6; ctx.fillStyle = shade('#8a5a3c', (r() - 0.5) * 0.3); ctx.fillRect(x + 1, j * h + 1, w - 2, h - 1); } grain(ctx, r, 30, '#2a1a10', 0.2); } },
    copper: { name: 'Green Copper', color: '#5f9a84', style: 'slate', span: 6, gp: 6, draw(ctx, r) { ctx.fillStyle = '#5f9a84'; ctx.fillRect(0, 0, S, S); ctx.fillStyle = '#3f7262'; for (let x = 0; x < S; x += 32) ctx.fillRect(x, 0, 5, S); noise(ctx, r, 2400, 0.12, '#204a3a'); noise(ctx, r, 600, 0.1, '#bfe8d0'); } },
  };
  const ALL = { wall: WALLS, floor: FLOORS, roof: ROOFS };
  const cache = {};
  MA.WS = MA.WS || {};
  MA.WS.MAT = {
    WALLS, FLOORS, ROOFS, S,
    get(kind, id) { const set = ALL[kind]; return set[id] || set[Object.keys(set)[0]]; },
    canvas(kind, id) { const k = kind + ':' + id; if (cache[k]) return cache[k]; const c = document.createElement('canvas'); c.width = c.height = S; const ctx = c.getContext('2d'); const m = this.get(kind, id); let h = 7; for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) >>> 0; m.draw(ctx, rng(h)); cache[k] = c; return c; },
    // a CanvasPattern scaled so that one texture covers `span` feet in 2D plan units (feet)
    pattern(ctx, kind, id) { const m = this.get(kind, id); const p = ctx.createPattern(this.canvas(kind, id), 'repeat'); if (p && p.setTransform) { const s = m.span / S; p.setTransform(new DOMMatrix([s, 0, 0, s, 0, 0])); } return p; },
    // map an existing 2D interior floor style to a Workshop floor material
    fromFloorStyle(st) { return { stone: 'flagstone', dirt: 'dirt', tile: 'marble', wood: 'oak' }[st] || 'oak'; },
    // roof material for an existing town building style
    fromBuildingStyle(st) { return { thatch: 'thatch', tile: 'claytile', slate: 'slate', wood: 'shingle' }[st] || 'claytile'; },
    wallFor(b) { const st = (MA.BUILDINGS[b.type] || {}).style; if (/fortress|castle|guard_tower|gate|barracks/.test(b.type)) return 'darkstone'; if (/temple|academy|wizard|mansion|noble/.test(b.type)) return 'ashlar'; if (b.type === 'stone_house' || st === 'slate') return 'fieldstone'; if (st === 'thatch') return 'wattle'; return 'timber'; },
  };
})(window.MA = window.MA || {});
