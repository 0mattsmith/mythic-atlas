/* D&D Map Builder - seasons in town plans
   Town plans follow the season of their world (world.settings.season, see seasons.js): snow on the ground and roofs, bare or coloured
   trees, blossom, and frozen water. Only the drawing changes, never the plan itself, and summer is the plan as it always was.
   How much snow lies in a town comes from the land it stands on, and its rivers and lakes freeze when those on the world map do.
   3D Explore uses the same rules (S.townCover, S.townIced). Hooks: the ground and small map (town.js), buildings (town-draw.js),
   water (water.js), boats (links-ui.js). Loads after seasons.js, before app.js. */
'use strict';
(function (MA) {
  const U = MA.util, S = MA.Seasons, TD = MA.townDraw, TE = MA.TownEditor && MA.TownEditor.prototype; if (!S || !TD || !TE) return;
  const rgb = U.hexToRgb, hex = (c) => '#' + c.map((v) => U.clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join(''), mixA = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], mix = (a, b, t) => hex(mixA(rgb(a), rgb(b), t));

  // ---------------------------------------------------------------- rules, shared with 3D
  const DRY = ['sand']; // a town on ground chosen to be sand stays clear, unless snow is set to lie everywhere
  S.townCover = (w, stl, town) => { if (S.of(w) !== 'winter' || !stl) return 0; const g = town && town.terrain; if (g === 'snow') return 1; if (DRY.includes(g) && w.settings.seasonSnow !== 'deep') return 0; return S.coverAt(w, stl.x, stl.y); };
  // water that comes from the world map freezes with it; ponds and streams of the town's own freeze when the town is under snow
  S.townIced = (w, stl, town, it) => {
    const o = it.o, river = o.fromWorldRiver || o.worldRiver, ln = river && w.lines.find((l) => l.id === river); if (ln) return S.riverFrozenAt(w, ln, stl.x, stl.y); if (o.worldBody) return S.bodyFrozen(w, o.worldBody); if (o.water && o.water.frozen) return true;
    if (S.of(w) !== 'winter' || w.settings.seasonFreeze === false) return false; const p = it.p || (MA.Water ? MA.Water.props(o, w) : {}); return p.type !== 'sea' && S.townCover(w, stl, town) >= 0.52;
  };

  // ---------------------------------------------------------------- colours
  const LEAVES = ['#c4622a', '#ab4428', '#d6962f', '#d9ad3c', '#a65e2c', '#b98030'], BLOSSOM = ['#f0bfca', '#f8e6ea', '#e8a4b6'], FLOWERS = ['#d65c78', '#e8c23a', '#f6f1e4', '#8b6fc0'];
  const TINT = { grass: 1, meadow: 1, swamp: 0.7, mud: 0.35, gravel: 0.35, sand: 0, snow: 0, paved: 0 }; // how much of the ground is grass that turns with the year
  let kept = null;
  const season = (ed, pal) => {
    const w = ed.world, t = ed.town, s = S.of(w), paper = pal.paper, k = paper ? 0.62 : 1, own = (list, base, a) => list.map((q) => mix(base, q, a * k)), snow = paper ? '#f5f0e4' : '#eef3f7', c = S.townCover(w, ed.stl, t);
    const L = { s, c, k, snow, sig: [s, c.toFixed(2), paper, t && t.terrain, t && t.ground].join(), green: t && t.ground ? 0.5 : TINT[t && t.terrain] == null ? 1 : TINT[t.terrain], leaves: own(LEAVES, pal.tree, 0.92), blossom: own(BLOSSOM, snow, 0.95), flowers: own(FLOWERS, snow, 0.92) }; const p = Object.assign({}, pal, { season: L });
    if (s === 'winter') {
      const f = { dirt: 0.62, dirtEdge: 0.4, cobble: 0.5, cobbleEdge: 0.26, wall: 0.3, tree: 0.55, treeDark: 0.45, bank: 0.35 }; for (const q in f) p[q] = mix(pal[q], snow, f[q] * c); p.water = mix(pal.water, '#71899a', 0.25); p.waterDeep = mix(pal.waterDeep, '#5c7284', 0.25);
      L.ice = rgb(mix(paper ? '#c9d6d8' : '#bcd6e4', snow, 0.35)); L.iceDeep = rgb(paper ? '#a9bcc0' : '#8fb4c9'); L.bark = mix(pal.ink, snow, 0.22); L.pine = mix(pal.treeDark, '#3f5e4a', 0.5); p.mini = mix(t && t.ground ? t.ground : pal.ground, snow, 0.85 * c);
    } else if (s === 'autumn') { p.tree = L.leaves[2]; p.treeDark = L.leaves[4]; p.mini = mix(pal.ground, '#c9a045', 0.45 * k * L.green); }
    else { p.tree = mix(pal.tree, '#86c04c', 0.45 * k); p.treeDark = mix(pal.treeDark, '#5c9038', 0.4 * k); }
    L.firs = s === 'winter' ? L.pine : pal.treeDark; return p;
  };
  const plain = Object.getOwnPropertyDescriptor(TE, 'pal').get;
  Object.defineProperty(TE, 'pal', { configurable: true, get() {
    const w = this.world; if (!w || S.of(w) === 'summer') return plain.call(this); const t = this.town, st = this.stl, key = [S.sig(w), w.settings.theme, st && st.x, st && st.y, t && t.terrain, t && t.ground, MA.app ? MA.app._miniVersion || 0 : 0].join('|');
    if (!kept || kept.key !== key || kept.w !== w || kept.t !== t) kept = { key, w, t, pal: season(this, plain.call(this)) }; return kept.pal;
  } });

  // ---------------------------------------------------------------- ground: one sheet laid over the plan's own ground
  let sheet = null;
  S.townGround = (ctx, ed) => {
    const pal = ed.pal, L = pal.season, t = ed.town; if (!L || (L.s === 'winter' ? !L.c : !L.green)) return; const key = [t.W, t.H, L.sig].join('|');
    if (!sheet || sheet.key !== key) {
      const k = U.clamp(2000 / Math.max(t.W, t.H), 0.4, 2), cv = document.createElement('canvas'); cv.width = Math.ceil(t.W * k); cv.height = Math.ceil(t.H * k); const g = cv.getContext('2d'), r = U.rng(4211 + t.W * 3 + t.H), area = t.W * t.H / 10000; g.scale(k, k);
      const spots = (n, a, b, soft) => { for (let i = 0; i < n; i++) { const x = r() * t.W, y = r() * t.H, q = a + r() * (b - a); if (soft) { const gr = g.createRadialGradient(x, y, 0, x, y, q); gr.addColorStop(0, soft); gr.addColorStop(1, soft.replace(/[\d.]+\)$/, '0)')); g.fillStyle = gr; } g.beginPath(); g.ellipse(x, y, q, q * (0.5 + r() * 0.5), r() * 3, 0, 7); g.fill(); } };
      const dots = (n, cols, a, b) => { for (let i = 0; i < n; i++) { g.fillStyle = cols[(r() * cols.length) | 0]; g.beginPath(); g.ellipse(r() * t.W, r() * t.H, a + r() * (b - a), a * 0.8, r() * 3, 0, 7); g.fill(); } };
      if (L.s === 'winter') { g.globalAlpha = Math.min(0.93, L.c * 1.02); g.fillStyle = L.snow; g.fillRect(0, 0, t.W, t.H); g.globalAlpha = 1; g.globalCompositeOperation = 'destination-out'; spots(area * 1.4 * (1.25 - L.c), 12, 50, 'rgba(0,0,0,0.3)'); g.globalCompositeOperation = 'source-over'; if (MA.TownGround) { g.save(); MA.TownGround.detail(g, t.W, t.H, 'snow', true); g.restore(); } }
      else if (L.s === 'autumn') { g.globalAlpha = 0.42 * L.k * L.green; g.fillStyle = '#c9a045'; g.fillRect(0, 0, t.W, t.H); g.globalAlpha = L.green; spots(area * 2, 12, 50, 'rgba(150,84,30,0.13)'); g.globalAlpha = 0.6 * L.green; dots(area * 14, L.leaves, 0.7, 1.4); }
      else { g.globalAlpha = 0.2 * L.k * L.green; g.fillStyle = '#86d048'; g.fillRect(0, 0, t.W, t.H); g.globalAlpha = 0.85 * L.green; dots(area * 12, L.flowers, 0.6, 1.1); }
      sheet = { key, cv };
    }
    ctx.drawImage(sheet.cv, 0, 0, t.W, t.H);
  };

  // ---------------------------------------------------------------- roofs, yards and fields
  const ROOFED = new Set(['gable', 'hip', 'smithy', 'trading', 'stables', 'tower', 'wtower', 'windmill', 'temple', 'academy', 'fortress', 'estate']); const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, base.bind(this), ...a); }; };
  const drawOf = (b) => (MA.BUILDINGS[b.type] || MA.BUILDINGS.cottage);
  wrap(TD, 'building', (base, ctx, b, z, opts) => {
    const L = opts && opts.pal && opts.pal.season; if (!L || L.s !== 'winter' || !L.c) return base(ctx, b, z, opts); const def = drawOf(b); if (def.draw === 'square' && L.c >= 0.52) return base(ctx, b, z, Object.assign({}, opts, { pal: Object.assign({}, opts.pal, { water: hex(L.ice) }) })); if (def.draw && !ROOFED.has(def.draw)) return base(ctx, b, z, opts);
    const v = 0.82 + 0.12 * U.hash2(U.hashStr(b.id) % 997, 3, 5); return base(ctx, Object.assign({}, b, { color: mix(b.color || def.roof || '#8a6a4a', L.snow, v * L.c), wallColor: mix(b.wallColor || '#a8a294', L.snow, 0.3 * L.c) }), z, opts);
  });
  const VEIL = { farm: 0.74, training: 0.66, ruins: 0.5, mine: 0.35, dock: 0.4, harbour: 0.3, wallseg: 0.35 };
  // called by town-draw.js in the building's own frame, before its badge and name
  S.onBuilding = (ctx, b, def, w, h, pal) => {
    const L = pal.season, d = def.draw; const veil = (col, a, x, y, W, H) => { ctx.save(); ctx.globalAlpha *= a; ctx.fillStyle = col; ctx.fillRect(x, y, W, H); ctx.restore(); };
    if (L.s === 'winter') { if (!L.c) return; const a = VEIL[d] || (b.style === 'ruined' ? 0.45 : 0); if (a) veil(L.snow, a * L.c, -w / 2, -h / 2, w, h); if (d === 'estate') { veil(L.snow, 0.78 * L.c, -w * 0.32, -h * 0.14, w * 0.64, h * 0.64); for (const x of [-0.5, 0.32]) veil(L.snow, 0.78 * L.c, w * x, h * 0.38, w * 0.18, h * 0.12); } }
    else if (d === 'farm') veil(L.s === 'autumn' ? '#9a7038' : '#8cc152', L.s === 'autumn' ? 0.36 : 0.4, -w / 2, -h / 2, w, h); else if (d === 'estate') veil(L.s === 'autumn' ? '#c08a38' : '#a5d86a', 0.25, -w * 0.32, -h * 0.13, w * 0.64, h * 0.63);
  };

  // ---------------------------------------------------------------- trees and gardens
  const lw = (z, px) => Math.max(0.25, px / z);
  const bare = (ctx, o, z, L, seed) => { // a leafless crown from above, with snow along the boughs
    const r = Math.min(o.w, o.h) / 2; ctx.save(); if (o.hidden) ctx.globalAlpha *= 0.5; ctx.translate(o.x, o.y); ctx.rotate(seed); ctx.lineCap = 'round'; ctx.fillStyle = 'rgba(60,62,80,0.13)'; ctx.beginPath(); ctx.arc(r * 0.15, r * 0.15, r * 0.95, 0, 7); ctx.fill();
    const boughs = (off) => { ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + U.hash2(i, seed, 1) * 0.6, q = r * (0.75 + U.hash2(i, seed, 2) * 0.25), c = Math.cos(a), s = Math.sin(a); ctx.moveTo(off, off); ctx.lineTo(c * q + off, s * q + off); for (const e of [-0.5, 0.45]) { ctx.moveTo(c * q * 0.45 + off, s * q * 0.45 + off); ctx.lineTo(Math.cos(a + e) * q * 0.88 + off, Math.sin(a + e) * q * 0.88 + off); } } ctx.stroke(); };
    ctx.strokeStyle = L.bark; ctx.lineWidth = Math.max(r * 0.1, lw(z, 0.9)); boughs(0); if (L.c) { ctx.strokeStyle = L.snow; ctx.lineWidth = Math.max(r * 0.05, lw(z, 0.5)); boughs(-r * 0.045); } ctx.fillStyle = L.bark; ctx.beginPath(); ctx.arc(0, 0, r * 0.13, 0, 7); ctx.fill(); ctx.restore(); };
  const caps = (ctx, o, L, seed, n) => { const r = Math.min(o.w, o.h) / 2; ctx.save(); if (o.hidden) ctx.globalAlpha *= 0.5; ctx.translate(o.x, o.y); ctx.fillStyle = L.snow; ctx.globalAlpha *= 0.92 * L.c; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + seed, q = i ? r * 0.52 : 0; ctx.beginPath(); ctx.ellipse(Math.cos(a) * q - r * 0.06, Math.sin(a) * q - r * 0.06, r * (i ? 0.24 : 0.32), r * (i ? 0.15 : 0.28), a, 0, 7); ctx.fill(); } ctx.restore(); };
  wrap(TD, 'decor', (base, ctx, o, z, opts) => {
    const L = opts && opts.pal && opts.pal.season; if (!L) return base(ctx, o, z, opts); const seed = U.hashStr(o.id) % 991, v = U.hash2(seed, 7, 3), t = o.type, as = (q) => base(ctx, Object.assign({}, o, q), z, opts), tree = t === 'oak_tree' || t === 'fruit_tree';
    if (L.s === 'winter') {
      if (!(L.c > 0.3)) return base(ctx, o, z, opts); if (tree) return bare(ctx, o, z, L, seed); if (t === 'pine_tree') { as({ color: L.pine }); return caps(ctx, o, L, seed, 6); } if (t === 'bush') { as({ color: mix(o.color || L.pine, L.snow, 0.25) }); return caps(ctx, o, L, seed, 4); }
      if (t === 'flowers') return undefined; const veil = { crops: ['#c2b25a', 0.75], animal_pen: ['#a8b56a', 0.75], rock: ['#9a958a', 0.4], boulder: ['#9a958a', 0.4], tent: ['#c9b48a', 0.55] }[t]; return veil ? as({ color: mix(o.color || veil[0], L.snow, veil[1] * L.c) }) : base(ctx, o, z, opts);
    }
    if (t === 'pine_tree') return o.color ? base(ctx, o, z, opts) : as({ color: L.firs });
    if (L.s === 'autumn') { if (tree && !o.color) return as({ color: L.leaves[Math.floor(v * 6) % 6] }); if (t === 'bush' && !o.color) return as({ color: L.leaves[(2 + Math.floor(v * 4)) % 6] }); if (t === 'crops' && !o.color) return as({ color: '#b8923f' }); return base(ctx, o, z, opts); }
    if (t === 'fruit_tree') return as({ type: 'oak_tree', color: L.blossom[Math.floor(v * 3) % 3] }); if (t === 'oak_tree' && !o.color && v < 0.16) return as({ color: L.blossom[Math.floor(v * 18) % 3] }); if (t === 'crops' && !o.color) return as({ color: '#9ec45a' }); return base(ctx, o, z, opts);
  });

  // ---------------------------------------------------------------- ice
  const N = U.makeNoise(613);
  // colour of the ice at a spot (feet), where depth is 0 at the bank and 1 in the deep: darker over deep water, snow blown across, a few cracks
  S.townIce = (pal, depth, x, y) => { const L = pal.season; let q = mixA(L.ice, L.iceDeep, U.clamp(depth, 0, 1) * 0.55); const d = N(x / 46, y / 30) * 0.6 + N(x / 13 + 9, y / 11) * 0.4; if (d > 0.05) q = mixA(q, rgb(L.snow), Math.min(0.75, (d - 0.05) * 2.6)); const c = Math.abs(N(x / 60 + 40, y / 60 + 7) + N(x / 17, y / 17 + 31) * 0.25); return c < 0.022 ? mixA(q, L.iceDeep, 0.6) : q; };
  // a frozen river also shows as ice where it runs on past the edge of the plan
  wrap(TD, 'line', (base, ctx, l, z, opts) => { const L = opts && opts.pal && opts.pal.season; if (L && L.s === 'winter' && !opts.waterDone && (l.kind === 'river' || l.kind === 'stream')) { const w = MA.app.world, id = String(l.id || ''), ln = w && w.lines.find((q) => q.id === id || q.id === l.fromWorldRiver); if (ln && MA.app.ed.stl && S.riverFrozenAt(w, ln, MA.app.ed.stl.x, MA.app.ed.stl.y)) return base(ctx, l, z, Object.assign({}, opts, { pal: Object.assign({}, opts.pal, { water: hex(L.ice) }) })); } return base(ctx, l, z, opts); });
})(window.MA);
