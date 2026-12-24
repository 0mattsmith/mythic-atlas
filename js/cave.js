/* D&D Map Builder - Cave view: a close-up editor for caves, dungeons and lairs on the world map */
'use strict';
(function (MA) {
  const U = MA.util, D = MA.draw;
  const CS = 5; // feet per cave cell
  const ROCK = 0, FLOOR = 1, WATER = 2, LAVA = 3, CHASM = 4;
  const lw = (z, px = 1) => Math.max(0.05, px / z);

  // world-map markers that can be entered
  MA.CAVE_MARKERS = ['cave', 'dungeon', 'dragon', 'mineshaft'];
  // caves and dungeons you place as settlements: opening one goes into Cave View (settlement.caveId -> world.caves)
  // cave: which cave generator style it uses; caveDefaults: extra ticks in the setup dialog; base: what town-only code falls back to
  Object.assign(MA.SETTLEMENTS, {
    cave_village: { name: 'Cave Village', icon: 'mountain-cave', size: [500, 350], r: 0.9, base: 'village', cave: 'cave', caveDefaults: { camp: true, creatures: false, lake: true } },
    goblin_warren: { name: 'Goblin Warren', icon: 'goblin-camp', size: [500, 350], r: 0.85, base: 'village', cave: 'cave', caveDefaults: { camp: true, creatures: true } },
    dungeon_keep: { name: 'Dungeon', icon: 'dungeon-gate', size: [500, 350], r: 0.95, base: 'village', cave: 'dungeon' },
    dragon_lair: { name: 'Dragon Lair', icon: 'dragon-head', size: [500, 350], r: 1.0, base: 'village', cave: 'dragon' },
    mine: { name: 'Mine', icon: 'mining', size: [500, 350], r: 0.85, base: 'village', cave: 'mine', caveDefaults: { mine: true, formations: false, crystals: false, creatures: false, treasure: false, lake: false } },
    underdark: { name: 'Underdark Outpost', icon: 'crystal-cluster', size: [500, 350], r: 1.0, base: 'village', cave: 'cave', caveDefaults: { crystals: true, lake: true, camp: true, chasm: true } },
  });
  // the cave style of a cave marker or a cave settlement
  MA.caveKind = (m) => (!m ? 'cave' : MA.CAVE_MARKERS.includes(m.type) ? MA.MARKERS[m.type].cave || m.type : ((MA.SETTLEMENTS[m.type] || {}).cave || 'cave'));
  MA.isCaveSettlement = (s) => !!(s && (MA.SETTLEMENTS[s.type] || {}).cave);
  // mining towns and dwarven holds have a mine beside them: settlement.mine = { id, type: 'mine', name, notes, caveId }
  MA.hasMine = (s) => !!(s && !MA.isCaveSettlement(s) && (s.type === 'mining' || (MA.SETTLEMENTS[s.type] || {}).base === 'mining' || s.mine));
  MA.mineOf = (s) => { if (!s.mine) s.mine = { id: s.id + '_mine', type: 'mine', name: (s.name ? s.name + ' ' : 'The ') + 'Mine', notes: '' }; s.mine.x = s.x; s.mine.y = s.y; return s.mine; };
  MA.CAVE_SIZES = { tiny: { name: 'Tiny', k: 0.6 }, small: { name: 'Small', k: 0.8 }, medium: { name: 'Medium', k: 1 }, large: { name: 'Large', k: 1.35 }, huge: { name: 'Huge', k: 1.7 } };
  const BASE = [100, 70]; // cells for a medium cave (500 x 350 ft)

  // cave furnishings (kind 'decor' so they move, resize, rotate and stamp like town decorations)
  MA.CAVE_FEATURES = {
    stalagmites: { name: 'Stalagmites', w: 6, h: 6, icon: 'falling-rocks', cat: 'Rock' }, rubble: { name: 'Rubble', w: 7, h: 5, icon: 'stone-pile', cat: 'Rock' }, boulder: { name: 'Boulder', w: 6, h: 6, icon: 'rock', cat: 'Rock' }, pillar: { name: 'Rock Pillar', w: 5, h: 5, icon: 'stone-tower', cat: 'Rock' },
    waterfall: { name: 'Waterfall', w: 9, h: 6, icon: 'waterfall', cat: 'Nature' }, crystals: { name: 'Crystals', w: 5, h: 5, icon: 'crystal-cluster', cat: 'Nature' }, mushrooms: { name: 'Glowing Fungi', w: 5, h: 5, icon: 'mushrooms', cat: 'Nature' }, web: { name: 'Spider Web', w: 12, h: 12, icon: 'spider-web', cat: 'Nature' }, bones: { name: 'Bones', w: 5, h: 4, icon: 'skeleton', cat: 'Nature' }, nest: { name: 'Nest / Eggs', w: 9, h: 9, icon: 'dragon-spiral', cat: 'Nature' },
    campfire: { name: 'Campfire', w: 4, h: 4, icon: 'campfire', cat: 'Camp' }, tent: { name: 'Tent', w: 10, h: 8, icon: 'camping-tent', cat: 'Camp' }, bedroll: { name: 'Bedroll', w: 3, h: 6, icon: 'bed', cat: 'Camp' }, timber: { name: 'Timber Supports', w: 12, h: 2, icon: 'wood-pile', cat: 'Mine' }, ore: { name: 'Ore Vein', w: 6, h: 4, icon: 'ore', cat: 'Mine' }, lantern: { name: 'Lantern', w: 2.5, h: 2.5, icon: 'lantern', cat: 'Mine' }, minehead: { name: 'Winch & Shaft', w: 10, h: 10, icon: 'mine-wagon', cat: 'Mine' }, crates: { name: 'Crates', w: 4, h: 4, icon: 'wooden-crate', cat: 'Camp' }, barrels: { name: 'Barrels', w: 4, h: 4, icon: 'barrel', cat: 'Camp' }, brazier: { name: 'Brazier / Torch', w: 3, h: 3, icon: 'torch', cat: 'Camp' }, mine_cart: { name: 'Mine Cart', w: 4, h: 6, icon: 'mine-wagon', cat: 'Camp' },
    chest: { name: 'Treasure Chest', w: 3.5, h: 2.5, icon: 'open-treasure-chest', cat: 'Dungeon' }, hoard: { name: 'Gold Hoard', w: 12, h: 9, icon: 'coins-pile', cat: 'Dungeon' }, altar: { name: 'Altar', w: 7, h: 3.5, icon: 'sword-altar', cat: 'Dungeon' }, statue: { name: 'Statue', w: 4, h: 4, icon: 'obelisk', cat: 'Dungeon' }, sarcophagus: { name: 'Sarcophagus', w: 4, h: 8, icon: 'tombstone', cat: 'Dungeon' }, totem: { name: 'Totem', w: 3, h: 3, icon: 'totem', cat: 'Dungeon' }, portal: { name: 'Portal', w: 7, h: 7, icon: 'magic-portal', cat: 'Dungeon' }, runes: { name: 'Rune Circle', w: 12, h: 12, icon: 'rune-stone', cat: 'Dungeon' }, bars: { name: 'Iron Bars', w: 7, h: 1.2, icon: 'spiked-wall', cat: 'Dungeon' }, trap: { name: 'Pit Trap', w: 6, h: 6, icon: 'spiked-wall', cat: 'Dungeon' },
    stairs_up: { name: 'Stairs Up', w: 5, h: 10, icon: 'stairs', cat: 'Passages' }, stairs_down: { name: 'Stairs Down', w: 5, h: 10, icon: 'stairs', cat: 'Passages' }, ladder: { name: 'Ladder / Rope', w: 2.5, h: 8, icon: 'stone-path', cat: 'Passages' }, mineshaft: { name: 'Abandoned Mineshaft', w: 11, h: 8, icon: 'mine-wagon', cat: 'Passages' }, door: { name: 'Door', w: 5, h: 1.5, icon: 'wooden-door', cat: 'Passages' }, bridge: { name: 'Plank Bridge', w: 6, h: 20, icon: 'arch-bridge', cat: 'Passages' },
  };
  MA.CAVE_LINES = {
    rope_bridge: { name: 'Rope Bridge', width: 4, icon: 'arch-bridge' }, mine_track: { name: 'Mine Track', width: 3, icon: 'mine-wagon' }, worked_wall: { name: 'Worked Stone Wall', width: 1.5, icon: 'stone-wall' },
  };
  const PAINT = { dig: { name: 'Dig Floor', v: FLOOR, icon: 'mining', hint: 'Drag to dig out cave floor. [ and ] change the brush size.' }, rock: { name: 'Fill Rock', v: ROCK, icon: 'stone-block', hint: 'Drag to fill an area back in with solid rock.' }, water: { name: 'Water', v: WATER, icon: 'waves', hint: 'Drag to paint underground pools, lakes and streams.' }, lava: { name: 'Lava', v: LAVA, icon: 'lava', hint: 'Drag to paint molten lava.' }, chasm: { name: 'Chasm', v: CHASM, icon: 'falling-rocks', hint: 'Drag to paint a bottomless chasm or pit. Span it with a Rope Bridge.' } };

  const PAL = {
    parchment: { rock: '#c9b68e', hatch: 'rgba(70,50,30,0.55)', floor: '#f2e7ca', speck: 'rgba(120,95,60,0.25)', wall: '#2e2014', water: '#7fa3a8', waterEdge: '#4f777d', lava: '#d9682a', lavaHot: '#ffc15a', chasm: '#1d1712', chasmEdge: '#5a4a3a', ink: '#2e2014' },
    colour: { rock: '#5d5650', hatch: 'rgba(25,20,18,0.6)', floor: '#b8a98c', speck: 'rgba(70,55,40,0.3)', wall: '#17120f', water: '#3e86b8', waterEdge: '#1f5a85', lava: '#e0561b', lavaHot: '#ffd060', chasm: '#0b0908', chasmEdge: '#3a302a', ink: '#1d1712' },
  };

  // ---------- grid helpers ----------
  const enc = (g) => { let s = ''; const CH = 4096; for (let i = 0; i < g.length; i += CH) s += String.fromCharCode.apply(null, Array.from(g.subarray(i, i + CH), (v) => 48 + v)); return s; };
  const dec = (s, n) => { const g = new Uint8Array(n); if (s) for (let i = 0; i < n && i < s.length; i++) g[i] = Math.max(0, s.charCodeAt(i) - 48); return g; };

  // marching squares on cell centres -> closed, smoothed loops (in feet) around cells where test(v) is true
  function contours(g, cols, rows, test, seed) {
    const S = (i, j) => (i < 0 || j < 0 || i >= cols || j >= rows) ? 0 : (test(g[j * cols + i]) ? 1 : 0);
    const P = {}; const pt = (key, x0, y0, x1, y1, h) => { if (!P[key]) { const t = 0.5 + (U.hash2(h[0], h[1], seed + h[2]) - 0.5) * 0.55; P[key] = [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]; } return key; };
    const cx = (i) => (i + 0.5) * CS, cy = (j) => (j + 0.5) * CS;
    const segs = [];
    for (let j = -1; j < rows; j++) for (let i = -1; i < cols; i++) {
      const a = S(i, j), b = S(i + 1, j), c = S(i + 1, j + 1), d = S(i, j + 1); const idx = a * 8 + b * 4 + c * 2 + d; if (idx === 0 || idx === 15) continue;
      const T = () => pt('h' + i + ',' + j, cx(i), cy(j), cx(i + 1), cy(j), [i, j, 1]), R = () => pt('v' + (i + 1) + ',' + j, cx(i + 1), cy(j), cx(i + 1), cy(j + 1), [i + 1, j, 2]), B = () => pt('h' + i + ',' + (j + 1), cx(i), cy(j + 1), cx(i + 1), cy(j + 1), [i, j + 1, 1]), L = () => pt('v' + i + ',' + j, cx(i), cy(j), cx(i), cy(j + 1), [i, j, 2]);
      switch (idx) { case 1: case 14: segs.push([L(), B()]); break; case 2: case 13: segs.push([B(), R()]); break; case 3: case 12: segs.push([L(), R()]); break; case 4: case 11: segs.push([T(), R()]); break; case 6: case 9: segs.push([T(), B()]); break; case 7: case 8: segs.push([L(), T()]); break;
        case 5: segs.push([L(), T()], [B(), R()]); break; case 10: segs.push([T(), R()], [L(), B()]); break; }
    }
    const at = new Map(); segs.forEach((s, k) => { for (const e of s) { if (!at.has(e)) at.set(e, []); at.get(e).push(k); } });
    const used = new Uint8Array(segs.length); const loops = [];
    for (let k = 0; k < segs.length; k++) { if (used[k]) continue; used[k] = 1; const start = segs[k][0]; let cur = segs[k][1]; const loop = [P[start]]; let guard = 0;
      while (cur !== start && guard++ < 200000) { loop.push(P[cur]); const nx = (at.get(cur) || []).find((q) => !used[q]); if (nx == null) break; used[nx] = 1; cur = segs[nx][0] === cur ? segs[nx][1] : segs[nx][0]; }
      if (loop.length >= 3) loops.push(chaikin(chaikin(loop))); }
    return loops;
  }
  function chaikin(p) { const o = []; const n = p.length; for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } return o; }
  const toPath = (loops) => { const p = new Path2D(); for (const l of loops) { p.moveTo(l[0][0], l[0][1]); for (let i = 1; i < l.length; i++) p.lineTo(l[i][0], l[i][1]); p.closePath(); } return p; };

  // ---------- creation & generation ----------
  MA.Cave = {
    defaultSettings() { return { grid: { type: 'square', size: 5, opacity: 0.12, color: '#3a2817' }, snap: false, showNames: true, layers: {} }; },
    // opts: size, fill (generate passages), lake, lava, chasm, formations, crystals, creatures, treasure, camp
    create(marker, seed, opts = {}) {
      const k = (MA.CAVE_SIZES[opts.size] || MA.CAVE_SIZES.medium).k; const cols = Math.round(BASE[0] * k), rows = Math.round(BASE[1] * k);
      const cave = { id: U.uid('cave'), markerId: marker.id, cols, rows, W: cols * CS, H: rows * CS, seed, grid: '', objects: [], lines: [], polys: [], settings: MA.Cave.defaultSettings() };
      const g = new Uint8Array(cols * rows); const r = U.rng(seed >>> 0); const nz = U.makeNoise(seed);
      const I = (x, y) => y * cols + x; const inb = (x, y) => x > 1 && y > 1 && x < cols - 2 && y < rows - 2;
      const blob = (cx, cy, rad, v, rough = 0.35) => { for (let y = Math.floor(cy - rad * 1.5); y <= cy + rad * 1.5; y++) for (let x = Math.floor(cx - rad * 1.5); x <= cx + rad * 1.5; x++) { if (!inb(x, y)) continue; const a = Math.atan2(y - cy, x - cx); const rr = rad * (1 + nz(Math.cos(a) * 1.3 + cx * 0.1, Math.sin(a) * 1.3 + cy * 0.1) * rough * 2); if (Math.hypot(x - cx, y - cy) <= rr) g[I(x, y)] = v; } };
      const tunnel = (a, b, wdt) => { let x = a[0], y = a[1]; const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])); let wob = 0; for (let s = 0; s < steps * 4 && Math.hypot(b[0] - x, b[1] - y) > 0.8; s++) { wob = U.clamp(wob + (r() - 0.5) * 0.5, -0.9, 0.9); const ang = Math.atan2(b[1] - y, b[0] - x) + wob; x += Math.cos(ang) * 0.7; y += Math.sin(ang) * 0.7; blob(x, y, wdt, FLOOR, 0.15); } blob(b[0], b[1], wdt, FLOOR, 0.15); };
      const chambers = [];
      const extras = MA.CaveFinds.keys(MA.caveKind(marker)).filter((f) => opts[f]), anyExtra = extras.length > 0;
      const mine = MA.caveKind(marker) === 'mine'; const plan = { tracks: [], posts: [], stopes: [], shaft: null };
      if (opts.finds) marker.finds = opts.finds; // the sliders in the setup dialog
      if (opts.fill && MA.CaveLayouts.has(opts.layout)) MA.CaveLayouts.carve(opts.layout, { g, cols, rows, r, inb, blob, tunnel, plan, chambers, cave });
      else if (opts.fill && mine) {
        const cut = (x0, y0, x1, y1) => { for (let y = Math.round(Math.min(y0, y1)); y <= Math.round(Math.max(y0, y1)); y++) for (let x = Math.round(Math.min(x0, x1)); x <= Math.round(Math.max(x0, x1)); x++) if (inb(x, y)) g[I(x, y)] = FLOOR; };
        const hew = (x0, y0, x1, y1) => { cut(x0, y0, x1, y1); for (let y = Math.round(Math.min(y0, y1)) - 1; y <= Math.round(Math.max(y0, y1)) + 1; y++) for (let x = Math.round(Math.min(x0, x1)) - 1; x <= Math.round(Math.max(x0, x1)) + 1; x++) if (inb(x, y) && r() < 0.12) g[I(x, y)] = FLOOR; };
        const ft = (x, y) => [(x + 0.5) * CS, (y + 0.5) * CS];
        // the main adit runs in from the west edge, stepping up or down once or twice
        let x = 2, y = Math.round(rows * r.range(0.4, 0.6)); const adit = [[x, y]]; const endX = Math.round(cols * 0.86);
        while (x < endX) { const nx = Math.min(endX, x + Math.round(r.range(cols * 0.18, cols * 0.34))); hew(x, y - 1, nx, y + 1); x = nx; adit.push([x, y]);
          if (x < endX && r() < 0.6) { const ny = U.clamp(y + Math.round(r.range(-rows * 0.12, rows * 0.12)), 6, rows - 7); hew(x - 1, Math.min(y, ny), x + 1, Math.max(y, ny)); y = ny; adit.push([x, y]); } }
        plan.tracks.push(adit.map((p) => ft(p[0], p[1]))); cave.entrance = [2, adit[0][1]];
        for (let i = 1; i < adit.length; i++) { const [ax, ay] = adit[i - 1], [bx, by] = adit[i]; const n = Math.floor(Math.hypot(bx - ax, by - ay) / 5); for (let s = 1; s <= n; s++) plan.posts.push({ at: ft(ax + (bx - ax) * s / (n + 1), ay + (by - ay) * s / (n + 1)), rot: ax === bx ? 0 : Math.PI / 2, w: 3.4 * CS }); }
        // a timbered store room near the entrance
        const hall = { x: Math.round(cols * 0.12), y: adit[0][1] + (r() < 0.5 ? -4 : 4), rad: 3 }; hew(hall.x - 3, hall.y - 2, hall.x + 3, hall.y + 2); hew(hall.x, Math.min(hall.y, adit[0][1]), hall.x, Math.max(hall.y, adit[0][1])); plan.hall = hall;
        // side drifts at right angles, each ending in a stope where the ore is worked
        const along = []; for (let i = 1; i < adit.length; i++) { const [ax, ay] = adit[i - 1], [bx, by] = adit[i]; if (ay !== by) continue; for (let t = ax + 8; t < bx - 3; t += Math.round(r.range(9, 15))) along.push([t, ay]); }
        let up = r() < 0.5;
        for (const [dx, dy] of along) { const len = Math.round(r.range(rows * 0.22, rows * 0.4)) * (up ? -1 : 1); const ey = U.clamp(dy + len, 5, rows - 6); hew(dx, Math.min(dy, ey), dx + 1, Math.max(dy, ey));
          const st = { x: dx + 0.5 + r.range(-1.5, 1.5), y: ey, rad: r.range(2.8, 4.2) }; const sw = Math.round(st.rad * r.range(1, 1.5)), sh = Math.round(st.rad * 0.8);
          hew(st.x - sw, st.y - sh, st.x + sw, st.y + sh); plan.stopes.push(st); chambers.push(st);
          if (r() < 0.55) plan.tracks.push([ft(dx + 0.5, dy), ft(dx + 0.5, ey)]);
          const n = Math.floor(Math.abs(ey - dy) / 5); for (let s = 1; s <= n; s++) plan.posts.push({ at: ft(dx + 0.5, dy + (ey - dy) * s / (n + 1)), rot: 0, w: 2.6 * CS });
          // now and then a crosscut joins two stopes
          if (plan.stopes.length > 2 && r() < 0.3) { const o = plan.stopes[plan.stopes.length - 3]; if (Math.sign(o.y - dy) === Math.sign(ey - dy)) hew(Math.min(o.x, st.x), st.y, Math.max(o.x, st.x), st.y + 1); }
          up = r() < 0.75 ? !up : up; }
        // the shaft at the far end goes down to the deeper levels
        const last = adit[adit.length - 1]; const sh = { x: Math.min(cols - 5, last[0] + 2), y: last[1], rad: 3.5 }; hew(sh.x - 3, sh.y - 3, sh.x + 3, sh.y + 3); plan.shaft = sh; chambers.unshift(sh); chambers.push(hall);
      } else if (opts.fill) {
        const n = Math.round(5 + k * k * 5 + r() * 3);
        for (let t = 0; t < n * 6 && chambers.length < n; t++) { const c = { x: r.range(cols * 0.1, cols * 0.9), y: r.range(rows * 0.12, rows * 0.88), rad: r.range(3.5, 7.5) * Math.sqrt(k) }; if (chambers.some((o) => Math.hypot(o.x - c.x, o.y - c.y) < (o.rad + c.rad) * 1.15)) continue; chambers.push(c); }
        chambers.forEach((c) => blob(c.x, c.y, c.rad, FLOOR));
        // join every chamber to its nearest already-joined neighbour, plus a few loops
        const joined = [chambers[0]]; for (const c of chambers.slice(1)) { let best = joined[0], bd = 1e9; for (const j of joined) { const d = Math.hypot(j.x - c.x, j.y - c.y); if (d < bd) { bd = d; best = j; } } tunnel([c.x, c.y], [best.x, best.y], r.range(1.1, 1.9)); joined.push(c); }
        for (let i = 0; i < Math.round(chambers.length / 4); i++) { const a = r.pick(chambers), b = r.pick(chambers); if (a !== b) tunnel([a.x, a.y], [b.x, b.y], 1.1); }
        // entrance from the nearest map edge to the first chamber
        const c0 = chambers.reduce((m, c) => (Math.min(c.x, c.y, cols - c.x, rows - c.y) < Math.min(m.x, m.y, cols - m.x, rows - m.y) ? c : m), chambers[0]);
        const ed = [[c0.x, 2], [c0.x, rows - 3], [2, c0.y], [cols - 3, c0.y]].sort((p, q) => Math.hypot(p[0] - c0.x, p[1] - c0.y) - Math.hypot(q[0] - c0.x, q[1] - c0.y))[0];
        tunnel(ed, [c0.x, c0.y], 1.6); cave.entrance = ed;
        // one smoothing pass of cellular automata for natural walls
        const g2 = g.slice(); for (let y = 2; y < rows - 2; y++) for (let x = 2; x < cols - 2; x++) { let n8 = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && g[I(x + dx, y + dy)]) n8++; if (!g[I(x, y)] && n8 >= 5) g2[I(x, y)] = FLOOR; else if (g[I(x, y)] && n8 <= 1) g2[I(x, y)] = ROCK; } g.set(g2);
      } else if (anyExtra) { const c = { x: cols / 2, y: rows / 2, rad: Math.min(cols, rows) * 0.22 }; blob(c.x, c.y, c.rad, FLOOR, 0.25); chambers.push(c); }
      // ----- objects on free floor
      const taken = []; const isFloorAt = (x, y) => { const xi = Math.floor(x / CS), yi = Math.floor(y / CS); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = xi + dx, yy = yi + dy; if (xx < 0 || yy < 0 || xx >= cols || yy >= rows || g[I(xx, yy)] !== FLOOR) return false; } return true; };
      const spot = (near, rad, size = 4) => { for (let t = 0; t < 80; t++) { let x, y; if (near) { const a = r() * Math.PI * 2, d = r() * rad; x = (near.x + 0.5) * CS + Math.cos(a) * d * CS; y = (near.y + 0.5) * CS + Math.sin(a) * d * CS; } else { const c = r.pick(chambers); if (!c) return null; const a = r() * Math.PI * 2, d = r() * c.rad * 0.85; x = (c.x + 0.5) * CS + Math.cos(a) * d * CS; y = (c.y + 0.5) * CS + Math.sin(a) * d * CS; } if (!isFloorAt(x, y) || taken.some((p) => Math.hypot(p[0] - x, p[1] - y) < (p[2] + size) * 0.6)) continue; taken.push([x, y, size]); return [x, y]; } return null; };
      const feat = (type, at, rot) => { const d = MA.CAVE_FEATURES[type]; if (!at) return null; const o = { id: U.uid('ob'), kind: 'decor', type, x: at[0], y: at[1], w: d.w, h: d.h, rot: rot == null ? r() * Math.PI * 2 : rot, color: '', name: '', notes: '' }; cave.objects.push(o); return o; };
      const npc = (icon, at, extra) => { if (!at) return null; const o = MA.NPCS.make(icon, at[0], at[1], r); Object.assign(o, extra || {}); cave.objects.push(o); return o; };
      if (mine && opts.fill) { // tracks, timber frames, ore faces, carts, lanterns, the shaft and the people who work it
        for (const t of plan.tracks) cave.lines.push({ id: U.uid('ln'), kind: 'mine_track', points: t, width: 3, closed: false, name: '' });
        for (const p of plan.posts) { const o = feat('timber', p.at, p.rot); if (o) o.w = p.w; }
        if (opts.mine) {
          for (const st of plan.stopes) { if (r() < 0.6) feat('mine_cart', spot(st, st.rad * 0.5, 5)); if (r() < 0.5) feat('rubble', spot(st, st.rad, 6)); } // the ore itself comes from MA.Ores.lay below
          for (const t of plan.tracks) { const at = Math.floor(r() * (t.length - 1)), a = t[at], b = t[at + 1]; if (r() < 0.7) feat('mine_cart', [a[0] + (b[0] - a[0]) * r.range(0.3, 0.7), a[1] + (b[1] - a[1]) * r.range(0.3, 0.7)], Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2); }
          plan.posts.forEach((p, i) => { if (i % 3 === 1) feat('lantern', [p.at[0] + CS * 0.8, p.at[1] + CS * 0.8], 0); });
          for (const q of plan.shafts || [plan.shaft]) { const o = feat('minehead', [(q.x + 0.5) * CS, (q.y + 0.5) * CS], 0); if (o) o.name = q === plan.shaft ? 'Main Shaft' : 'Second Shaft'; feat('stairs_down', spot(q, q.rad * 0.7, 6), 0); }
          if (plan.hall) { for (let i = 0; i < 4; i++) feat(r() < 0.6 ? 'crates' : 'barrels', spot(plan.hall, 2.5, 4)); feat('lantern', spot(plan.hall, 1.5, 3), 0); }
          const crew = marker.type === 'mineshaft' ? 0 : Math.round(2 + plan.stopes.length * 0.6); for (let i = 0; i < crew; i++) { const st = i === 0 && plan.hall ? plan.hall : r.pick(plan.stopes.length ? plan.stopes : chambers); npc(r.pick(['dwarf-face', 'farmer', 'person']), spot(st, st.rad * 0.7, 4), { role: i === 0 ? 'Mine Foreman' : 'Miner' }); }
        }
      }
      if (cave.entrance) { const e = cave.entrance; cave.objects.push({ id: U.uid('ob'), kind: 'poi', type: 'poi', x: (e[0] + 0.5) * CS, y: (e[1] + 0.5) * CS, w: 8, h: 8, rot: 0, name: marker.from ? 'Breakthrough' : { mine: 'Mine Entrance', dungeon: 'Entrance' }[MA.caveKind(marker)] || 'Cave Entrance', notes: marker.from ? 'The way in. Whoever broke through did it from the other side.' : 'The way in from ' + (marker.name || 'the surface') + '.', hidden: false, color: '' }); }
      for (const [type, at, rot] of plan.put || []) feat(type, at, rot);
      cave.grid = enc(g); if (chambers.length || opts.fill) for (const f of extras) MA.CaveFinds.add(cave, marker, f, r);
      if (mine && opts.fill && opts.mine) { if (opts.parts) MA.Ores.split(cave, marker, opts.parts); MA.Ores.lay(cave, marker); } MA.Shafts.dress(cave, marker); return cave;
    },
  };

  Object.assign(MA.Cave, { enc, dec, contours, toPath }); // used by ores.js

  // ---------- drawing helpers for cave features ----------
  function drawFeature(ctx, o, z, pal) {
    const w = o.w, h = o.h; const seed = U.hashStr(o.id) % 997; const INK = pal.ink; ctx.save(); if (o.hidden) ctx.globalAlpha *= 0.5; ctx.translate(o.x, o.y); ctx.rotate(o.rot || 0); ctx.lineWidth = lw(z, 0.9); ctx.strokeStyle = INK; const col = o.color;
    const circ = (x, y, r, f) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); if (f) { ctx.fillStyle = f; ctx.fill(); } ctx.stroke(); };
    const rnd = (k, s) => U.hash2(k, seed, s);
    switch (o.type) {
      case 'stalagmites': for (let k = 0; k < 5; k++) { const x = (rnd(k, 1) - 0.5) * w * 0.7, y = (rnd(k, 2) - 0.5) * h * 0.7, r = Math.min(w, h) * (0.12 + rnd(k, 3) * 0.12); circ(x, y, r, col || '#9c9184'); ctx.fillStyle = '#d6cfc2'; ctx.beginPath(); ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.35, 0, 7); ctx.fill(); } break;
      case 'rubble': for (let k = 0; k < 7; k++) { const x = (rnd(k, 1) - 0.5) * w * 0.8, y = (rnd(k, 2) - 0.5) * h * 0.8, r = Math.min(w, h) * (0.07 + rnd(k, 3) * 0.1); ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; ctx.lineTo(x + Math.cos(a) * r * (0.7 + rnd(k * 7 + i, 4) * 0.5), y + Math.sin(a) * r * (0.7 + rnd(k * 7 + i, 5) * 0.5)); } ctx.closePath(); ctx.fillStyle = col || '#a39887'; ctx.fill(); ctx.stroke(); } break;
      case 'boulder': case 'pillar': { const r = Math.min(w, h) / 2; ctx.beginPath(); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283; const k = o.type === 'pillar' ? 0.92 + rnd(i, 1) * 0.08 : 0.75 + rnd(i, 1) * 0.25; ctx.lineTo(Math.cos(a) * r * k, Math.sin(a) * r * k); } ctx.closePath(); ctx.fillStyle = col || (o.type === 'pillar' ? '#857a6c' : '#9a8f80'); ctx.fill(); ctx.stroke(); ctx.strokeStyle = 'rgba(40,30,20,0.4)'; ctx.beginPath(); ctx.moveTo(-r * 0.4, -r * 0.1); ctx.lineTo(r * 0.1, r * 0.3); ctx.stroke(); if (o.type === 'pillar') { ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.beginPath(); ctx.arc(-r * 0.3, -r * 0.3, r * 0.3, 0, 7); ctx.fill(); } break; }
      case 'crystals': { const c = col || '#7fc8e8'; for (let k = 0; k < 5; k++) { ctx.save(); ctx.rotate(k / 5 * 6.283 + rnd(k, 1)); const L = Math.min(w, h) * (0.3 + rnd(k, 2) * 0.2); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(L * 0.25, -L * 0.2); ctx.lineTo(L, 0); ctx.lineTo(L * 0.25, L * 0.2); ctx.closePath(); ctx.fillStyle = c; ctx.shadowColor = c; ctx.shadowBlur = 8; ctx.fill(); ctx.shadowBlur = 0; ctx.stroke(); ctx.restore(); } break; }
      case 'mushrooms': { const c = col || '#9be27a'; for (let k = 0; k < 6; k++) { const x = (rnd(k, 1) - 0.5) * w * 0.75, y = (rnd(k, 2) - 0.5) * h * 0.75, r = Math.min(w, h) * (0.09 + rnd(k, 3) * 0.1); ctx.shadowColor = c; ctx.shadowBlur = 6; circ(x, y, r, c); ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.25, 0, 7); ctx.fill(); } break; }
      case 'web': { const r = Math.min(w, h) / 2; ctx.strokeStyle = col || 'rgba(235,235,235,0.85)'; ctx.lineWidth = lw(z, 0.7); ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } for (let k = 1; k <= 4; k++) { for (let i = 0; i <= 8; i++) { const a = i / 8 * 6.283; const rr = r * k / 4.2; i ? ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); } } ctx.stroke(); break; }
      case 'bones': { ctx.strokeStyle = col || '#efe8d6'; ctx.lineCap = 'round'; for (let k = 0; k < 4; k++) { const x = (rnd(k, 1) - 0.5) * w * 0.6, y = (rnd(k, 2) - 0.5) * h * 0.6, a = rnd(k, 3) * 6.283, L = Math.min(w, h) * 0.35; ctx.lineWidth = Math.max(0.35, Math.min(w, h) * 0.08); ctx.beginPath(); ctx.moveTo(x - Math.cos(a) * L / 2, y - Math.sin(a) * L / 2); ctx.lineTo(x + Math.cos(a) * L / 2, y + Math.sin(a) * L / 2); ctx.stroke(); } ctx.fillStyle = col || '#efe8d6'; ctx.strokeStyle = INK; ctx.lineWidth = lw(z, 0.6); circ(w * 0.2, -h * 0.15, Math.min(w, h) * 0.16, col || '#efe8d6'); break; }
      case 'nest': { const r = Math.min(w, h) / 2; ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = Math.max(0.4, r * 0.18); ctx.beginPath(); ctx.arc(0, 0, r * 0.8, 0, 7); ctx.stroke(); ctx.strokeStyle = INK; ctx.lineWidth = lw(z, 0.7); for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.ellipse((k - 1) * r * 0.35, (k % 2) * r * 0.15, r * 0.2, r * 0.28, 0.3, 0, 7); ctx.fillStyle = col || ['#d8c9a0', '#b9d0a0', '#c9a0a0'][k]; ctx.fill(); ctx.stroke(); } break; }
      case 'campfire': { const r = Math.min(w, h) / 2; for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; circ(Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8, r * 0.2, '#8a857a'); } ctx.fillStyle = '#e8641c'; ctx.shadowColor = '#ff9a3c'; ctx.shadowBlur = 10; ctx.beginPath(); ctx.arc(0, 0, r * 0.5, 0, 7); ctx.fill(); ctx.fillStyle = '#ffd24a'; ctx.beginPath(); ctx.arc(0, 0, r * 0.25, 0, 7); ctx.fill(); ctx.shadowBlur = 0; break; }
      case 'brazier': { const r = Math.min(w, h) / 2; circ(0, 0, r, '#4a4038'); ctx.fillStyle = '#ff9a3c'; ctx.shadowColor = '#ffb347'; ctx.shadowBlur = 10; ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, 7); ctx.fill(); ctx.shadowBlur = 0; break; }
      case 'tent': { const c = col || '#b59a6a'; ctx.fillStyle = U.shade(c, 0.12); ctx.fillRect(-w / 2, -h / 2, w, h / 2); ctx.fillStyle = U.shade(c, -0.12); ctx.fillRect(-w / 2, 0, w, h / 2); ctx.strokeRect(-w / 2, -h / 2, w, h); ctx.beginPath(); ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0); ctx.stroke(); break; }
      case 'bedroll': { ctx.fillStyle = col || '#7a4a3a'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-w / 2, -h / 2, w, h, w * 0.4) : ctx.rect(-w / 2, -h / 2, w, h); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#e6dcc4'; ctx.fillRect(-w * 0.35, -h / 2 + h * 0.06, w * 0.7, h * 0.2); break; }
      case 'crates': for (const [dx, dy] of [[-0.22, -0.22], [0.22, -0.18], [0, 0.24]]) { const s = Math.min(w, h) * 0.46; ctx.fillStyle = col || '#a8814e'; ctx.fillRect(dx * w - s / 2, dy * h - s / 2, s, s); ctx.strokeRect(dx * w - s / 2, dy * h - s / 2, s, s); ctx.beginPath(); ctx.moveTo(dx * w - s / 2, dy * h - s / 2); ctx.lineTo(dx * w + s / 2, dy * h + s / 2); ctx.stroke(); } break;
      case 'barrels': for (const [dx, dy] of [[-0.24, -0.2], [0.24, -0.2], [0, 0.24]]) circ(dx * w, dy * h, Math.min(w, h) * 0.24, col || '#8a6038'); break;
      case 'mine_cart': { ctx.fillStyle = '#3a3a3a'; for (const s of [-1, 1]) for (const t of [-1, 1]) ctx.fillRect(s * w * 0.5 - w * 0.08, t * h * 0.3 - h * 0.08, w * 0.16, h * 0.16); ctx.fillStyle = col || '#7a5a3a'; ctx.fillRect(-w * 0.42, -h * 0.45, w * 0.84, h * 0.9); ctx.strokeRect(-w * 0.42, -h * 0.45, w * 0.84, h * 0.9); ctx.fillStyle = '#6f675e'; for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.arc((rnd(k, 1) - 0.5) * w * 0.5, (rnd(k, 2) - 0.5) * h * 0.6, Math.min(w, h) * 0.12, 0, 7); ctx.fill(); } break; }
      case 'chest': { ctx.fillStyle = col || '#7a4a22'; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeRect(-w / 2, -h / 2, w, h); ctx.fillStyle = '#c9a227'; ctx.fillRect(-w / 2, -h * 0.08, w, h * 0.16); ctx.fillRect(-w * 0.08, -h / 2, w * 0.16, h); break; }
      case 'hoard': { const cols2 = ['#e8c547', '#d4a017', '#f2d77a', '#b8860b']; for (let k = 0; k < 40; k++) { const a = rnd(k, 1) * 6.283, d = Math.sqrt(rnd(k, 2)) * 0.45; ctx.fillStyle = cols2[k % 4]; ctx.beginPath(); ctx.arc(Math.cos(a) * d * w, Math.sin(a) * d * h, Math.min(w, h) * 0.06, 0, 7); ctx.fill(); } ctx.lineWidth = lw(z, 0.5); for (let k = 0; k < 4; k++) circ((rnd(k, 5) - 0.5) * w * 0.5, (rnd(k, 6) - 0.5) * h * 0.5, Math.min(w, h) * 0.08, ['#c0392b', '#2e86c1', '#27ae60', '#8e44ad'][k]); break; }
      case 'altar': { ctx.fillStyle = col || '#d8d0bc'; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeRect(-w / 2, -h / 2, w, h); ctx.fillStyle = '#8b1a1a'; ctx.fillRect(-w * 0.3, -h * 0.15, w * 0.6, h * 0.3); break; }
      case 'statue': { circ(0, 0, Math.min(w, h) / 2, '#b9b4a8'); MA.icon.draw(ctx, 'meeple', 0, 0, Math.min(w, h) * 0.7, col || '#6f6a60'); break; }
      case 'sarcophagus': { ctx.fillStyle = col || '#a8a090'; ctx.beginPath(); ctx.moveTo(-w * 0.35, -h / 2); ctx.lineTo(w * 0.35, -h / 2); ctx.lineTo(w / 2, -h * 0.25); ctx.lineTo(w * 0.3, h / 2); ctx.lineTo(-w * 0.3, h / 2); ctx.lineTo(-w / 2, -h * 0.25); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, -h * 0.35); ctx.lineTo(0, h * 0.3); ctx.moveTo(-w * 0.2, -h * 0.15); ctx.lineTo(w * 0.2, -h * 0.15); ctx.stroke(); break; }
      case 'portal': { const r = Math.min(w, h) / 2; const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, '#f0e0ff'); g.addColorStop(0.5, col || '#8a4fd8'); g.addColorStop(1, 'rgba(60,20,120,0.2)'); ctx.fillStyle = g; ctx.shadowColor = col || '#a36bff'; ctx.shadowBlur = 14; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.shadowBlur = 0; ctx.stroke(); break; }
      case 'stairs_up': case 'stairs_down': { ctx.fillStyle = col || (o.type === 'stairs_up' ? '#b59a72' : '#6a5236'); ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeRect(-w / 2, -h / 2, w, h); ctx.beginPath(); for (let y = -h / 2; y < h / 2; y += 1.2) { ctx.moveTo(-w / 2, y); ctx.lineTo(w / 2, y); } ctx.stroke(); ctx.fillStyle = INK; ctx.beginPath(); const d = o.type === 'stairs_up' ? -1 : 1; ctx.moveTo(0, d * h * 0.35); ctx.lineTo(-w * 0.25, -d * h * 0.05); ctx.lineTo(w * 0.25, -d * h * 0.05); ctx.closePath(); ctx.fill(); break; }
      case 'ladder': { ctx.strokeStyle = col || '#8a6038'; ctx.lineWidth = Math.max(0.3, w * 0.14); ctx.beginPath(); ctx.moveTo(-w * 0.35, -h / 2); ctx.lineTo(-w * 0.35, h / 2); ctx.moveTo(w * 0.35, -h / 2); ctx.lineTo(w * 0.35, h / 2); for (let y = -h / 2 + 0.8; y < h / 2; y += 1.2) { ctx.moveTo(-w * 0.35, y); ctx.lineTo(w * 0.35, y); } ctx.stroke(); break; }
      case 'door': { ctx.fillStyle = col || '#6b4423'; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeRect(-w / 2, -h / 2, w, h); ctx.fillStyle = '#c9a227'; ctx.beginPath(); ctx.arc(w * 0.3, 0, h * 0.2, 0, 7); ctx.fill(); break; }
      case 'bridge': { ctx.fillStyle = col || '#8c6a46'; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeStyle = 'rgba(40,25,10,0.5)'; ctx.lineWidth = lw(z, 0.6); ctx.beginPath(); for (let y = -h / 2; y < h / 2; y += 1.4) { ctx.moveTo(-w / 2, y); ctx.lineTo(w / 2, y); } ctx.stroke(); ctx.strokeStyle = INK; ctx.lineWidth = lw(z, 0.9); ctx.strokeRect(-w / 2, -h / 2, w, h); break; }
      case 'ore': MA.Ores.draw(ctx, o, lw(z, 0.9), INK); break;
      case 'waterfall': { ctx.beginPath(); ctx.moveTo(-w * 0.36, -h / 2); ctx.lineTo(w * 0.36, -h / 2); ctx.lineTo(w * 0.46, h * 0.28); ctx.lineTo(-w * 0.46, h * 0.28); ctx.closePath(); ctx.fillStyle = col || '#8fc3dd'; ctx.fill(); ctx.stroke(); ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = Math.max(0.2, w * 0.035); ctx.beginPath(); for (let k = 0; k < 7; k++) { const x = (k + 0.5) / 7 - 0.5; ctx.moveTo(x * w * 0.66, -h * (0.42 - rnd(k, 1) * 0.12)); ctx.lineTo(x * w * 0.84, h * (0.05 + rnd(k, 2) * 0.18)); } ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,.85)'; for (let k = 0; k < 9; k++) { ctx.beginPath(); ctx.arc(((k + 0.5) / 9 - 0.5) * w, h * (0.28 + rnd(k, 3) * 0.16), h * (0.06 + rnd(k, 4) * 0.06), 0, 7); ctx.fill(); } break; }
      case 'runes': { const q = Math.min(w, h) / 2, c = col || '#7b4fc0'; ctx.strokeStyle = c; ctx.lineWidth = Math.max(0.25, q * 0.05); for (const t of [1, 0.78]) { ctx.beginPath(); ctx.arc(0, 0, q * t, 0, 7); ctx.stroke(); } ctx.beginPath(); for (let k = 0; k <= 7; k++) { const a = k * 3 / 7 * 6.283 - 1.571; ctx[k ? 'lineTo' : 'moveTo'](Math.cos(a) * q * 0.78, Math.sin(a) * q * 0.78); } ctx.stroke(); for (let k = 0; k < 14; k++) { const a = k / 14 * 6.283; ctx.beginPath(); ctx.moveTo(Math.cos(a) * q * 0.83, Math.sin(a) * q * 0.83); ctx.lineTo(Math.cos(a + (rnd(k, 1) - 0.5) * 0.2) * q * 0.95, Math.sin(a + (rnd(k, 1) - 0.5) * 0.2) * q * 0.95); ctx.stroke(); } break; }
      case 'bars': { ctx.fillStyle = col || '#4a4d55'; ctx.fillRect(-w / 2, -h * 0.18, w, h * 0.36); for (let k = 0; k < 8; k++) circ(((k + 0.5) / 8 - 0.5) * w, 0, h * 0.38, col || '#5c606a'); break; }
      case 'trap': { ctx.fillStyle = '#14100c'; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeRect(-w / 2, -h / 2, w, h); ctx.fillStyle = col || '#a9a49a'; for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) { const a = (x - 1) * w * 0.28, b = (y - 1) * h * 0.28; ctx.beginPath(); ctx.moveTo(a, b - h * 0.11); ctx.lineTo(a + w * 0.06, b + h * 0.08); ctx.lineTo(a - w * 0.06, b + h * 0.08); ctx.closePath(); ctx.fill(); } break; }
      case 'mineshaft': { // a timbered mouth in the rock, with rails running out of it
        const t = w * 0.1; ctx.fillStyle = '#140e0a'; ctx.fillRect(-w / 2 + t, -h / 2, w - t * 2, h * 0.62); ctx.strokeStyle = '#6b4a2a'; for (let i = 0; i < 5; i++) { ctx.lineWidth = h * 0.05; ctx.beginPath(); ctx.moveTo(-w * 0.2, -h * 0.3 + i * h * 0.19); ctx.lineTo(w * 0.2, -h * 0.3 + i * h * 0.19); ctx.stroke(); } ctx.strokeStyle = '#8a8580'; for (const s of [-1, 1]) { ctx.lineWidth = w * 0.03; ctx.beginPath(); ctx.moveTo(s * w * 0.13, -h * 0.42); ctx.lineTo(s * w * 0.13, h / 2); ctx.stroke(); }
        ctx.strokeStyle = INK; ctx.lineWidth = lw(z, 0.9); ctx.fillStyle = col || '#8a6038'; for (const s of [-1, 1]) { ctx.fillRect(s * (w / 2 - t / 2) - t / 2, -h / 2, t, h * 0.66); ctx.strokeRect(s * (w / 2 - t / 2) - t / 2, -h / 2, t, h * 0.66); } ctx.fillRect(-w / 2 - t * 0.4, h * 0.06, w + t * 0.8, h * 0.13); ctx.strokeRect(-w / 2 - t * 0.4, h * 0.06, w + t * 0.8, h * 0.13); break; }
      case 'timber': { ctx.fillStyle = col || '#7a5534'; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeRect(-w / 2, -h / 2, w, h); for (const s of [-1, 1]) { ctx.fillRect(s * w / 2 - h * 0.6 * (s > 0 ? 1 : 0), -h * 0.9, h * 0.6, h * 1.8); ctx.strokeRect(s * w / 2 - h * 0.6 * (s > 0 ? 1 : 0), -h * 0.9, h * 0.6, h * 1.8); } break; }
      default: { const d = MA.CAVE_FEATURES[o.type] || {}; circ(0, 0, Math.min(w, h) / 2, '#d8ccb0'); MA.icon.draw(ctx, d.icon || 'pin', 0, 0, Math.min(w, h) * 0.7, col || INK); }
    }
    ctx.restore();
    const label = o.name || (o.type === 'ore' && z > 5 ? MA.Ores.nameOf(o) : ''); if (label && z > 2.5) D.text(ctx, label, o.x, o.y + o.h / 2 + 1.2, { turn: o, size: Math.max(1, 10 / z), font: 'IM Fell English', italic: true, color: '#fff6e0', halo: 'rgba(20,14,8,0.85)', haloW: 0.3 });
  }
  function drawLine(ctx, l, z, pal) {
    const pts = l.points; if (pts.length < 2) return; const w = l.width || (MA.CAVE_LINES[l.kind] || {}).width || 3; ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
    const trace = () => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); if (l.closed) ctx.closePath(); };
    if (l.kind === 'rope_bridge') { trace(); ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = w + lw(z, 1.4); ctx.stroke(); ctx.strokeStyle = l.color || '#9a7448'; ctx.lineWidth = w; ctx.stroke(); ctx.strokeStyle = 'rgba(40,25,10,0.6)'; ctx.lineWidth = w; ctx.setLineDash([0.35, 1.1]); ctx.stroke(); ctx.setLineDash([]); }
    else if (l.kind === 'mine_track') { trace(); ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = w; ctx.setLineDash([0.6, 1.4]); ctx.stroke(); ctx.setLineDash([]); ctx.strokeStyle = l.color || '#4a4a4a'; ctx.lineWidth = w * 0.75; ctx.stroke(); ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = w * 0.5; ctx.stroke(); ctx.lineWidth = w; ctx.setLineDash([0.6, 1.4]); ctx.stroke(); ctx.setLineDash([]); }
    else { trace(); ctx.strokeStyle = pal.wall; ctx.lineWidth = w + lw(z, 1.2); ctx.lineCap = 'square'; ctx.stroke(); ctx.strokeStyle = l.color || '#8f877a'; ctx.lineWidth = w; ctx.stroke(); }
    ctx.restore();
  }

  // ---------- editor ----------
  class CaveEditor extends MA.SceneEditor {
    constructor(app) { super(app); this.kind = 'cave'; this.view.maxZ = 60; this.brush = 2; this.objectPasses = [['decor'], ['item', 'npc', 'poi'], ['label']]; }
    open(world, marker, cave) { this.world = world; this.marker = marker; this.cave = cave; this.sel = null; this.draft = null; this.history.clear(); if (!cave.settings) cave.settings = MA.Cave.defaultSettings(); this.g = dec(cave.grid, cave.cols * cave.rows); this.geom = null; }
    get scene() { return this.cave; }
    get settings() { return this.cave.settings; }
    get pal() { return PAL[(this.world && this.world.settings.theme) === 'colour' ? 'colour' : 'parchment']; }
    snap() { const c = this.cave; return JSON.stringify({ o: c.objects, l: c.lines, g: enc(this.g), d: [c.cols, c.rows, c.W, c.H, c.seed], z: c.zones, s: c.sections, a: c.laidFor, k: c.finds, kc: c.findCells, f: this.marker.finds, w: c.way, up: this.marker.open }); }
    restore(s) { const v = JSON.parse(s); this.cave.objects = v.o; this.cave.lines = v.l; if (v.d) [this.cave.cols, this.cave.rows, this.cave.W, this.cave.H, this.cave.seed] = v.d; this.cave.zones = v.z; this.cave.sections = v.s; this.cave.laidFor = v.a; this.cave.finds = v.k; this.cave.findCells = v.kc; this.marker.finds = v.f; this.cave.way = v.w; if (MA.Shafts.is(this.marker)) this.marker.open = v.up; this.g = dec(v.g, this.cave.cols * this.cave.rows); this.cave.grid = v.g; this.geom = null; if (this.sel && !this.getSel()) this.sel = null; this.app.changed(); this.app.ui.refreshPanel(); }
    lineDef(kind) { return MA.CAVE_LINES[kind] || { width: 3 }; }
    layerKeyForObj(k) { return { decor: 'features', npc: 'creatures', item: 'treasure', poi: 'pois', label: 'labels' }[k] || k; }
    layerKeyForLine() { return 'features'; } layerKeyForPoly() { return 'features'; }
    layerList() { return [['rock', 'Rock & floor'], ['features', 'Features & bridges'], ['creatures', 'Characters & creatures'], ['treasure', 'Treasure & objects'], ['pois', 'Points of interest'], ['labels', 'Labels'], ['grid', 'Grid']]; }
    objDefFor(kind, type) { if (kind === 'decor') return MA.CAVE_FEATURES[type] || { w: 4, h: 4 }; if (kind === 'npc') return { w: 3.4, h: 3.4 }; if (kind === 'item') return { w: 3, h: 3 }; return { w: 8, h: 8 }; }
    resizable(o) { return o.kind === 'decor' || (o.kind === 'npc'); }
    newObject(kind, type, x, y) {
      if (kind === 'decor') { const d = MA.CAVE_FEATURES[type]; if (!d) return null; return { id: U.uid('ob'), kind: 'decor', type, x, y, w: d.w, h: d.h, rot: ['stalagmites', 'rubble', 'boulder', 'crystals', 'mushrooms', 'bones', 'web'].includes(type) ? Math.random() * Math.PI * 2 : 0, color: '', name: '', notes: '' }; }
      if (kind === 'npc') return MA.NPCS.make(type, x, y);
      if (kind === 'item') return { id: U.uid('ob'), kind: 'item', type, x, y, w: 3, h: 3, rot: 0, name: MA.ITEM_ICONS[type] || 'Item', description: '', value: '', notes: '', hidden: false, color: '#b8860b' };
      if (kind === 'poi') { const d = MA.POIS[type]; return { id: U.uid('ob'), kind: 'poi', type, x, y, w: 8, h: 8, rot: 0, name: d.name, notes: '', hidden: !!d.hidden, color: '' }; }
      return null;
    }
    defaultLabelSize() { return 6; }
    unitText(L) { return `${Math.round(L)} ft · ${Math.ceil(L / 5)} squares`; }
    toolSections() {
      const sec = [{ title: 'Tools', items: [
        { id: 'select', label: 'Select', icon: 'arrow-cursor', hint: 'Click anything to edit it. Drag to move, corner handles resize, top handle rotates (R = rotate 15°).' },
        { id: 'pan', label: 'Pan', icon: 'hand', hint: 'Drag to move around the cave.' },
        { id: 'measure', label: 'Measure', icon: 'pencil-ruler', hint: 'Drag to measure in feet (1 square = 5 ft). Shift-click adds waypoints.' },
        { id: 'label', label: 'Label', icon: 'quill', hint: 'Click to add a text label (chamber names etc.).' },
        { id: 'eraser', label: 'Erase', icon: 'trash-can', hint: 'Click anything to delete it.' },
      ] }];
      sec.push({ title: 'Dig & Paint', items: Object.entries(PAINT).map(([k, p]) => ({ id: 'paint:' + k, label: p.name, icon: p.icon, hint: p.hint })) });
      sec.push({ title: 'Bridges, Tracks & Walls', items: Object.entries(MA.CAVE_LINES).map(([k, l]) => ({ id: 'line:' + k, label: l.name, icon: l.icon, hint: 'Click to add points; double-click or press Enter to finish. Or press and drag to draw freehand.' })) });
      const cats = []; for (const f of Object.values(MA.CAVE_FEATURES)) if (!cats.includes(f.cat)) cats.push(f.cat);
      for (const c of cats) sec.push({ title: c === 'Rock' ? 'Rock Formations' : c === 'Nature' ? 'Crystals, Fungi & Lairs' : c === 'Camp' ? 'Camp & Mining' : c === 'Mine' ? 'Mine Works' : c === 'Dungeon' ? 'Treasure & Shrines' : 'Passages', items: Object.entries(MA.CAVE_FEATURES).filter(([, f]) => f.cat === c).map(([k, f]) => ({ id: 'place:decor:' + k, label: f.name, icon: f.icon, draggable: true, hint: 'Click to place. Hold Shift while dragging to place many.' })) });
      sec.push(...MA.NPCS.toolSections());
      sec.push({ title: 'Important Objects', items: Object.entries(MA.ITEM_ICONS).map(([k, n]) => ({ id: 'place:item:' + k, label: n, icon: k, draggable: true, hint: 'Place an important object, treasure or clue.' })) });
      sec.push({ title: 'Points of Interest', items: Object.entries(MA.POIS).map(([k, d]) => ({ id: 'place:poi:' + k, label: d.name, icon: d.icon, draggable: true, hint: d.hidden ? 'Hidden locations are only visible in DM view.' : 'Click to place a point of interest.' })) });
      return sec;
    }
    dropItem(id, wx, wy) { if (id.startsWith('place:')) { const [, k, t] = id.split(':'); this.placeAt(k, t, wx, wy); } }
    isBrush() { return this.tool.startsWith('paint:'); }
    // ----- painting -----
    paintAt(wx, wy) {
      const c = this.cave, p = PAINT[this.tool.slice(6)]; if (!p) return; const r = this.brush; const cx = wx / CS - 0.5, cy = wy / CS - 0.5; let ch = false;
      for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) { if (x < 1 || y < 1 || x >= c.cols - 1 || y >= c.rows - 1) continue; if (r === 0 ? (x !== Math.round(cx) || y !== Math.round(cy)) : Math.hypot(x - cx, y - cy) > r + 0.25) continue; const i = y * c.cols + x; if (this.g[i] !== p.v) { this.g[i] = p.v; ch = true; } }
      if (ch) { this.geom = null; this.app.requestRender(); }
    }
    pointerDown(e, wx, wy, sx, sy) {
      if (this.isBrush() && e.button !== 1) { this.checkpoint(); this.downAt = [sx, sy]; this.drag = { kind: 'paint', last: [wx, wy] }; this.paintAt(wx, wy); return; }
      super.pointerDown(e, wx, wy, sx, sy);
    }
    pointerMove(e, wx, wy, sx, sy) {
      if (this.drag && this.drag.kind === 'paint') { this.cursor = [wx, wy]; const d = this.drag; const L = Math.hypot(wx - d.last[0], wy - d.last[1]); const st = Math.max(1, this.brush * CS * 0.4); for (let t = st; t <= L; t += st) this.paintAt(d.last[0] + (wx - d.last[0]) * t / L, d.last[1] + (wy - d.last[1]) * t / L); this.paintAt(wx, wy); d.last = [wx, wy]; return; }
      super.pointerMove(e, wx, wy, sx, sy); if (this.isBrush()) this.app.requestOverlay();
    }
    pointerUp() { if (this.drag && this.drag.kind === 'paint') { this.drag = null; this.cave.grid = enc(this.g); this.app.changed(); return; } super.pointerUp(); }
    keyDown(e) {
      if (this.isBrush() && (e.key === '[' || e.key === ']')) { this.brush = U.clamp(this.brush + (e.key === ']' ? 1 : -1), 0, 12); this.app.ui.refreshPanel(); this.app.requestOverlay(); return true; }
      return super.keyDown(e);
    }
    renderOverlay(ctx) { super.renderOverlay(ctx); if (this.isBrush() && this.cursor) { const z = this.view.cam.z; const r = (this.brush + 0.5) * CS; ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2.5 / z; ctx.beginPath(); ctx.arc(this.cursor[0], this.cursor[1], r, 0, 7); ctx.stroke(); ctx.strokeStyle = 'rgba(40,20,0,0.9)'; ctx.lineWidth = 1 / z; ctx.stroke(); ctx.restore(); } }
    // ----- geometry cache (contours of floor / water / lava / chasm) -----
    buildGeom() {
      const c = this.cave, g = this.g, seed = (c.seed || 1) % 1000; const t0 = performance.now();
      const floor = contours(g, c.cols, c.rows, (v) => v !== ROCK, seed);
      const geom = { floor: toPath(floor), water: toPath(contours(g, c.cols, c.rows, (v) => v === WATER, seed + 1)), lava: toPath(contours(g, c.cols, c.rows, (v) => v === LAVA, seed + 2)), chasm: toPath(contours(g, c.cols, c.rows, (v) => v === CHASM, seed + 3)), hasFloor: floor.length > 0 };
      // hatching in the rock just outside the walls + speckles on the floor
      const hatch = new Path2D(), speck = []; const near = (x, y) => { for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < c.cols && yy < c.rows && g[yy * c.cols + xx] !== ROCK) return true; } return false; };
      for (let y = 0; y < c.rows; y++) for (let x = 0; x < c.cols; x++) { const v = g[y * c.cols + x];
        if (v === ROCK) { if (!near(x, y)) continue; const a = U.hash2(x >> 1, y >> 1, 7) * Math.PI; const px = (x + U.hash2(x, y, 1)) * CS, py = (y + U.hash2(x, y, 2)) * CS; const L = CS * 0.55; for (let k = -1; k <= 1; k++) { const ox = -Math.sin(a) * k * 0.9, oy = Math.cos(a) * k * 0.9; hatch.moveTo(px + ox - Math.cos(a) * L, py + oy - Math.sin(a) * L); hatch.lineTo(px + ox + Math.cos(a) * L, py + oy + Math.sin(a) * L); } }
        else if (v === FLOOR && U.hash2(x, y, 3) < 0.5) speck.push([(x + U.hash2(x, y, 4)) * CS, (y + U.hash2(x, y, 5)) * CS, 0.2 + U.hash2(x, y, 6) * 0.35]); }
      geom.hatch = hatch; geom.speck = speck; geom.ms = performance.now() - t0; this.geom = geom; return geom;
    }
    drawBackground(ctx, z) {
      const c = this.cave, pal = this.pal; const geo = this.geom || this.buildGeom();
      ctx.fillStyle = pal.rock; ctx.fillRect(0, 0, c.W, c.H);
      if (!this.layerOn('rock')) return;
      ctx.save(); ctx.strokeStyle = pal.hatch; ctx.lineWidth = Math.max(0.25, 0.9 / z); ctx.lineCap = 'round'; ctx.stroke(geo.hatch); ctx.restore();
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = Math.min(40, 10 * z) / 2; ctx.fillStyle = pal.floor; ctx.fill(geo.floor, 'evenodd'); ctx.restore();
      if (z > 0.9) { ctx.fillStyle = pal.speck; ctx.beginPath(); for (const s of geo.speck) { ctx.moveTo(s[0] + s[2], s[1]); ctx.arc(s[0], s[1], s[2], 0, 7); } ctx.fill(); }
      // chasms, water and lava
      ctx.save(); ctx.fillStyle = pal.chasm; ctx.fill(geo.chasm, 'evenodd'); ctx.strokeStyle = pal.chasmEdge; ctx.lineWidth = 1.6; ctx.stroke(geo.chasm); ctx.restore();
      ctx.save(); ctx.fillStyle = pal.water; ctx.globalAlpha = 0.92; ctx.fill(geo.water, 'evenodd'); ctx.globalAlpha = 1; ctx.strokeStyle = pal.waterEdge; ctx.lineWidth = 0.8; ctx.stroke(geo.water); ctx.clip(geo.water, 'evenodd'); ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = Math.max(0.2, 0.8 / z); ctx.beginPath(); for (let y = 2; y < c.H; y += 6) for (let x = (y * 7) % 11; x < c.W; x += 14) { ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 1.5, y - 0.8, x + 3, y); } ctx.stroke(); ctx.restore();
      ctx.save(); ctx.fillStyle = pal.lava; ctx.shadowColor = '#ff7a2a'; ctx.shadowBlur = 12; ctx.fill(geo.lava, 'evenodd'); ctx.shadowBlur = 0; ctx.strokeStyle = pal.lavaHot; ctx.lineWidth = 1.2; ctx.stroke(geo.lava); ctx.clip(geo.lava, 'evenodd'); ctx.strokeStyle = 'rgba(255,220,120,0.55)'; ctx.lineWidth = 0.7; ctx.beginPath(); for (let y = 3; y < c.H; y += 7) for (let x = (y * 5) % 13; x < c.W; x += 16) { ctx.moveTo(x, y); ctx.bezierCurveTo(x + 2, y - 1.5, x + 4, y + 1.5, x + 6, y); } ctx.stroke(); ctx.restore();
      // walls
      ctx.save(); ctx.strokeStyle = pal.wall; ctx.lineWidth = 1.3; ctx.lineJoin = 'round'; ctx.stroke(geo.floor); ctx.restore();
    }
    drawPoly() {}
    drawLineFeature(ctx, l, z) { drawLine(ctx, l, z, this.pal); }
    drawObject(ctx, o, z, opts) {
      if (o.kind === 'decor') drawFeature(ctx, o, z, this.pal);
      else if (o.kind === 'npc') MA.NPCS.drawToken(ctx, o, z, { nameZ: 3 });
      else if (o.kind === 'item') { const r = o.w / 2; ctx.save(); if (o.hidden) ctx.globalAlpha *= 0.55; ctx.translate(o.x, o.y); ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(r, 0); ctx.lineTo(0, r); ctx.lineTo(-r, 0); ctx.closePath(); ctx.fillStyle = '#fff3c4'; ctx.shadowColor = 'rgba(255,200,60,0.9)'; ctx.shadowBlur = 10; ctx.fill(); ctx.shadowColor = 'transparent'; ctx.lineWidth = r * 0.12; ctx.strokeStyle = o.color || '#b8860b'; ctx.stroke(); MA.icon.draw(ctx, o.type, 0, 0, r * 1.2, '#5a3a0a'); ctx.restore(); if (z > 3) D.text(ctx, o.name, o.x, o.y + r + 0.9, { turn: o, size: Math.max(0.8, 10 / z), font: 'IM Fell English', italic: true, color: '#fff6e0', halo: 'rgba(20,14,8,0.85)', haloW: 0.3 }); }
      else if (o.kind === 'poi') MA.townDraw.poi(ctx, o, z);
      else if (o.kind === 'label') D.text(ctx, o.text, o.x, o.y, { size: o.size, font: 'MedievalSharp', color: o.color || '#2a1d10', halo: 'rgba(250,243,225,0.85)', angle: o.rot || 0, curve: o.curve, stack: o.stack });
    }
    drawOverlay(ctx, z, opts) {
      const c = this.cave; const m = Math.min(c.W, c.H);
      if (this.app.night) { // torchlight: darkness with light around fires, lava, crystals and fungi
        ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = '#2a2d48'; ctx.fillRect(0, 0, c.W, c.H); ctx.restore(); ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const glow = (x, y, r, col) => { const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); };
        for (const o of c.objects) { if (o.hidden && !this.app.dmMode) continue; if (o.type === 'campfire' || o.type === 'brazier') glow(o.x, o.y, o.type === 'campfire' ? 30 : 18, 'rgba(255,170,70,0.6)'); else if (o.type === 'crystals') glow(o.x, o.y, 14, 'rgba(120,200,255,0.45)'); else if (o.type === 'mushrooms') glow(o.x, o.y, 12, 'rgba(150,240,120,0.4)'); else if (o.type === 'portal' || o.type === 'runes') glow(o.x, o.y, 20, 'rgba(170,110,255,0.5)'); }
        const g = this.g; for (let y = 0; y < c.rows; y += 2) for (let x = 0; x < c.cols; x += 2) if (g[y * c.cols + x] === LAVA) glow((x + 0.5) * CS, (y + 0.5) * CS, 16, 'rgba(255,110,40,0.35)');
        ctx.restore();
      }
      const fs = Math.max(10, c.W / 30); const title = (this.marker && this.marker.name) || 'Cave';
      D.text(ctx, title, c.W * 0.035, fs * 1.1, { size: fs, font: 'Cinzel', weight: 700, align: 'left', color: '#2e2014', halo: 'rgba(240,228,196,0.85)', spacing: 0.08 });
      if (!MA.Shafts.is(this.marker) || title !== MA.MARKERS.mineshaft.name) D.text(ctx, ((this.marker && (MA.isCaveSettlement(this.marker) ? MA.SETTLEMENTS[this.marker.type] : MA.MARKERS[this.marker.type])) || { name: 'Cave' }).name, c.W * 0.035, fs * 2.05, { size: fs * 0.5, font: 'IM Fell English', italic: true, align: 'left', color: '#2e2014', halo: 'rgba(240,228,196,0.85)' });
      D.compass(ctx, c.W - m * 0.08, m * 0.09, m * 0.05, '#2e2014', '#8b2a2a');
      { const x = c.W * 0.035, y = c.H - fs * 0.8; ctx.save(); ctx.fillStyle = '#2e2014'; ctx.strokeStyle = '#2e2014'; ctx.lineWidth = Math.max(0.3, 1 / z); for (let i = 0; i < 5; i++) ctx[i % 2 ? 'strokeRect' : 'fillRect'](x + i * 10, y, 10, 2); ctx.strokeRect(x, y, 50, 2); D.text(ctx, '50 feet', x + 25, y - 3, { size: Math.max(4, fs * 0.32), font: 'IM Fell English', color: '#2e2014', halo: 'rgba(240,228,196,0.85)' }); ctx.restore(); }
      if (!this.geom || !this.geom.hasFloor) { if (!opts.export) D.text(ctx, 'Solid rock. Pick "Dig Floor" on the left and drag to carve out your cave.', c.W / 2, c.H / 2, { size: Math.max(6, c.W / 45), font: 'IM Fell English', italic: true, color: '#2e2014', halo: 'rgba(240,228,196,0.85)' }); }
    }
    drawMinimap(ctx, mw, mh) {
      const c = this.cave; const sc = Math.min(mw / c.W, mh / c.H); const ox = (mw - c.W * sc) / 2, oy = (mh - c.H * sc) / 2; const pal = this.pal; ctx.save(); ctx.translate(ox, oy); ctx.scale(sc, sc); ctx.fillStyle = pal.rock; ctx.fillRect(0, 0, c.W, c.H);
      const geo = this.geom || this.buildGeom(); ctx.fillStyle = pal.floor; ctx.fill(geo.floor, 'evenodd'); ctx.fillStyle = pal.water; ctx.fill(geo.water, 'evenodd'); ctx.fillStyle = pal.lava; ctx.fill(geo.lava, 'evenodd'); ctx.fillStyle = pal.chasm; ctx.fill(geo.chasm, 'evenodd');
      for (const o of c.objects) { if (o.kind !== 'npc' || (o.hidden && !this.app.dmMode)) continue; ctx.fillStyle = MA.NPCS.isMonster(o.type) ? '#a82828' : '#2f5f8a'; ctx.beginPath(); ctx.arc(o.x, o.y, 3 / sc, 0, 7); ctx.fill(); }
      ctx.restore(); return { sc, ox, oy };
    }
    statusText(wx, wy) { const c = this.cave; if (wx < 0 || wy < 0 || wx > c.W || wy > c.H) return ''; const v = this.g[Math.floor(wy / CS) * c.cols + Math.floor(wx / CS)]; const h = this.hover ? this.getSel(this.hover) : null; return `${Math.round(wx)} ft, ${Math.round(wy)} ft · ${['Solid rock', 'Cave floor', 'Water', 'Lava', 'Chasm'][v] || ''}` + (h ? ' · ' + (h.name || h.text || (h.type === 'ore' && MA.Ores.nameOf(h)) || (MA.CAVE_FEATURES[h.type] || MA.CAVE_LINES[h.kind] || { name: '' }).name) : ''); }
    search(q) {
      q = q.toLowerCase(); const out = [];
      for (const o of this.cave.objects) { if (this.isHidden(o)) continue; const def = o.kind === 'decor' ? MA.CAVE_FEATURES[o.type] : o.kind === 'poi' ? MA.POIS[o.type] : null; const hay = [o.name, o.text, o.role, o.description, o.notes, def && def.name, o.type === 'ore' && MA.Ores.nameOf(o)].join(' ').toLowerCase(); if (!hay.includes(q)) continue;
        out.push({ label: o.name || o.text || (o.type === 'ore' && MA.Ores.nameOf(o)) || (def && def.name) || 'Object', sub: o.role || (def && def.name) || o.kind, icon: o.kind === 'npc' || o.kind === 'item' ? o.type : (def && def.icon) || 'quill', go: () => { this.app.animateCam(this.view, { x: o.x, y: o.y, z: Math.max(this.view.cam.z, 6) }, 600); this.select({ type: 'obj', id: o.id }); } }); }
      return out.slice(0, 40);
    }
    exportCanvas(maxSide = 4096) {
      const c = this.cave; const sc = Math.min(maxSide / Math.max(c.W, c.H), 8); const cw = Math.round(c.W * sc), ch = Math.round(c.H * sc); const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch; const ctx = cv.getContext('2d');
      const v = new MA.View(); v.vw = cw; v.vh = ch; v.dpr = 1; v.cam = { x: c.W / 2, y: c.H / 2, z: sc }; const saved = this.view, ss = this.sel, sh = this.hover; this.view = v; this.sel = null; this.hover = null;
      try { this.render(ctx, { export: true, includeHidden: this.app.dmMode }); } finally { this.view = saved; this.sel = ss; this.hover = sh; }
      return cv;
    }
    popup() { return null; }
    onDoubleClickObject(o) { if (o.type === 'mineshaft') MA.Shafts.enter(o); }
    async rebuild() {
      const opt = await MA.CaveSetup.open(this.marker, true); if (!opt) return; this.checkpoint();
      const nc = MA.Cave.create(this.marker, (Math.random() * 1e9) | 0, opt); Object.assign(this.cave, { cols: nc.cols, rows: nc.rows, W: nc.W, H: nc.H, grid: nc.grid, objects: nc.objects, lines: nc.lines, seed: nc.seed, entrance: nc.entrance, zones: nc.zones || '', sections: nc.sections || [], laidFor: nc.laidFor, finds: nc.finds, findCells: nc.findCells, way: nc.way }); this.g = dec(nc.grid, nc.cols * nc.rows); this.geom = null; this.sel = null; this.fit(true); this.app.changed(); this.app.ui.refreshPanel();
    }
    // ----- right panel -----
    propsPanel(wrap, head, toolInfo) {
      const UI = MA.ui, app = this.app, h = MA.dom.h, rr = () => app.requestRender(); const o = this.getSel(); const c = this.cave;
      if (o && this.sel.type === 'obj') {
        if (o.kind === 'decor') { const d = MA.CAVE_FEATURES[o.type] || { name: o.type, icon: 'pin' }; wrap.appendChild(head(d.icon, o.name || (o.type === 'ore' ? MA.Ores.nameOf(o) : d.name), 'Cave feature')); wrap.appendChild(UI.form(o, [{ k: 'name', label: 'Name / label' }, ...(o.type === 'ore' ? [{ k: 'ore', label: 'What it holds', type: 'select', opts: (MA.Ores.of(o) ? [] : [['', 'Not chosen']]).concat(Object.entries(MA.Ores.KINDS).filter(([, q]) => q.g !== 'loot').map(([k, q]) => [k, q.name])), get: (x) => MA.Ores.of(x) || '', set: (x, v) => { x.ore = v; if (v) x.color = MA.Ores.KINDS[v].color; }, refresh: true }] : []), { k: 'type', label: 'Type', type: 'select', opts: Object.entries(MA.CAVE_FEATURES).map(([k, v]) => [k, v.name]), refresh: true }, { k: 'notes', label: 'Notes, traps & secrets', type: 'textarea', rows: 4 }, { k: 'hidden', label: 'Hidden (DM view only)', type: 'checkbox' }, { k: 'color', label: 'Colour', type: 'color', def: '#9c9184' }, { k: 'w', label: 'Width (ft)', type: 'number', min: 1, max: 200 }, { k: 'h', label: 'Depth (ft)', type: 'number', min: 1, max: 200 }, { k: 'rot', label: 'Rotation', type: 'range', min: -3.1416, max: 3.1416, step: 0.0436, fmt: (v) => Math.round(v * 57.3) + '°' }], rr)); if (o.type === 'mineshaft') wrap.insertBefore(MA.Shafts.objPanel(this, o), wrap.children[1]); }
        else if (o.kind === 'npc') { wrap.appendChild(head(o.type, o.name, o.role || 'Character')); wrap.appendChild(UI.form(o, [{ k: 'name', label: 'Name' }, { k: 'role', label: 'Role / creature type' }, { k: 'type', label: 'Portrait', type: 'select', opts: MA.NPCS.selectOpts(), refresh: true }, { k: 'description', label: 'Description & behaviour', type: 'textarea', rows: 4 }, { k: 'notes', label: 'Stats, tactics & secrets', type: 'textarea', rows: 4 }, { k: 'hidden', label: 'Hidden (DM view only)', type: 'checkbox' }, { k: 'color', label: 'Token colour', type: 'color', def: MA.NPCS.color(o.type) }, { k: 'w', label: 'Token size (ft)', type: 'number', min: 1, max: 40, set: (x, v) => { x.w = x.h = v; } }], rr)); wrap.appendChild(UI.buttons([{ label: 'Re-roll name & personality', icon: 'perspective-dice-six-faces-random', action: () => MA.NPCS.reroll(this, o) }])); }
        else if (o.kind === 'item') { wrap.appendChild(head(o.type, o.name, 'Important object')); wrap.appendChild(UI.form(o, [{ k: 'name', label: 'Name' }, { k: 'type', label: 'Icon', type: 'select', opts: Object.entries(MA.ITEM_ICONS).map(([k, v]) => [k, v]), refresh: true }, { k: 'description', label: 'Description', type: 'textarea', rows: 4 }, { k: 'value', label: 'Value' }, { k: 'notes', label: 'Notes / secrets', type: 'textarea', rows: 3 }, { k: 'hidden', label: 'Hidden (DM view only)', type: 'checkbox' }], rr)); }
        else if (o.kind === 'poi') { const d = MA.POIS[o.type] || MA.POIS.poi; wrap.appendChild(head(d.icon, o.name, d.name)); wrap.appendChild(UI.form(o, [{ k: 'name', label: 'Name' }, { k: 'type', label: 'Type', type: 'select', opts: Object.entries(MA.POIS).map(([k, v]) => [k, v.name]), refresh: true }, { k: 'notes', label: 'Notes / secrets', type: 'textarea', rows: 6 }, { k: 'hidden', label: 'Hidden location (DM view only)', type: 'checkbox' }], rr)); }
        else if (o.kind === 'label') { wrap.appendChild(head('quill', o.text, 'Label')); wrap.appendChild(UI.form(o, [{ k: 'text', label: 'Text' }, { k: 'size', label: 'Size (ft)', type: 'range', min: 1, max: 60, step: 0.5 }, { k: 'color', label: 'Colour', type: 'color', def: '#2a1d10' }], rr)); }
        wrap.appendChild(UI.buttons([{ label: 'Duplicate', action: () => this.duplicateSel() }, { label: 'Delete', danger: true, icon: 'trash-can', action: () => this.deleteSel() }])); return wrap;
      }
      if (o && this.sel.type === 'line') { const d = MA.CAVE_LINES[o.kind] || {}; wrap.appendChild(head(d.icon || 'stone-path', o.name || d.name, d.name)); wrap.appendChild(UI.form(o, [{ k: 'kind', label: 'Type', type: 'select', opts: Object.entries(MA.CAVE_LINES).map(([k, v]) => [k, v.name]), refresh: true }, { k: 'name', label: 'Name' }, { k: 'width', label: 'Width (ft)', type: 'range', min: 0.5, max: 20, step: 0.5 }, { k: 'closed', label: 'Closed loop', type: 'checkbox' }], rr)); wrap.appendChild(h('p', { class: 'hint' }, 'Drag the white points to reshape. Double-click the selected line to add a point.')); wrap.appendChild(UI.buttons([{ label: 'Delete', danger: true, icon: 'trash-can', action: () => this.deleteSel() }])); return wrap; }
      wrap.appendChild(toolInfo(this));
      if (this.isBrush()) wrap.appendChild(UI.form({}, [{ label: 'Brush size', type: 'range', min: 0, max: 12, step: 1, get: () => this.brush, set: (_, v) => { this.brush = v; }, noHistory: true, fmt: (v) => (v * 2 + 1) * CS + ' ft' }], () => app.requestOverlay()));
      wrap.appendChild(h('div', { class: 'form-h' }, 'This Cave'));
      const m = this.marker; wrap.appendChild(UI.form(m, [{ k: 'name', label: 'Name', noHistory: true }, { k: 'notes', label: 'Notes & lore', type: 'textarea', rows: 4, noHistory: true }], () => { UI.updateBreadcrumb(); rr(); }));
      const ways = MA.Shafts.panel(this); if (ways) wrap.appendChild(ways); const ores = MA.Ores.panel(this); if (ores) wrap.appendChild(ores); const finds = MA.CaveFinds.panel(this); if (finds) wrap.appendChild(finds);
      let fl = 0; for (let i = 0; i < this.g.length; i++) if (this.g[i]) fl++;
      wrap.appendChild(h('div', { class: 'stats' }, h('div', {}, h('b', {}, c.W + ' × ' + c.H), ' ft'), h('div', {}, h('b', {}, String(Math.round(fl * CS * CS / 100) * 100)), ' sq ft open'), h('div', {}, h('b', {}, String(c.objects.filter((x) => x.kind === 'npc').length)), ' creatures')));
      wrap.appendChild(UI.buttons([{ label: 'Choose another layout…', icon: 'perspective-dice-six-faces-random', action: () => this.rebuild() }]));
      wrap.appendChild(UI.buttons([{ label: '◂ Back to world map', icon: 'treasure-map', action: () => app.exitCave() }]));
      return wrap;
    }
    settingsPanel(wrap, head) {
      const UI = MA.ui, app = this.app, h = MA.dom.h, rr = () => app.requestRender(); const st = this.settings; wrap.appendChild(head('cog', 'Cave Settings', ''));
      wrap.appendChild(UI.form(st.grid, [{ k: 'type', label: 'Grid', type: 'select', opts: [['none', 'None'], ['square', 'Square'], ['hex', 'Hexagonal']], noHistory: true }, { k: 'size', label: 'Grid size (ft)', type: 'range', min: 1, max: 50, step: 1, noHistory: true }, { k: 'opacity', label: 'Grid opacity', type: 'range', min: 0.05, max: 1, step: 0.05, noHistory: true }, { k: 'color', label: 'Grid colour', type: 'color', noHistory: true }], rr));
      wrap.appendChild(UI.form(st, [{ k: 'snap', label: 'Snap to grid', type: 'checkbox', noHistory: true }], rr));
      wrap.appendChild(h('p', { class: 'hint' }, 'The cave uses the world\'s map style (parchment or colourful). Switch it in the world map\'s Settings tab. Night view (N) shows the cave by torchlight.'));
      return wrap;
    }
  }
  MA.CaveEditor = CaveEditor;

  // ---------- new-cave dialog ----------
  MA.CaveSetup = {
    open(marker, rebuild) {
      const kind = MA.caveKind(marker), mine = kind === 'mine', word = mine ? 'mine' : kind === 'dungeon' ? 'dungeon' : kind === 'dragon' ? 'lair' : 'cave';
      return MA.TownSetup.dialog({
        title: (rebuild ? 'Rebuild ' : 'Explore ') + (marker.name || 'the ' + word), intro: rebuild ? `This replaces the whole ${word} with a new layout. You can undo with Ctrl+Z.` : 'Pick a ready-made layout, let the app make one up, or start from solid rock and dig it yourself.',
        type: kind, sizes: MA.CAVE_SIZES, size: 'medium', unit: 'ft', baseSize: () => [BASE[0] * CS, BASE[1] * CS], fill: !!rebuild || MA.Shafts.is(marker), starts: MA.CaveLayouts.starts(kind), start: rebuild || MA.Shafts.is(marker) ? 'random' : 'rock',
        featuresTitle: 'WHAT ELSE IS DOWN THERE', groups: true, features: (mine ? [['mine', 'Ore, mine carts and miners', 'The mine']] : []).concat(MA.CaveFinds.options(kind)), defaults: () => Object.assign({ mine }, MA.CaveFinds.usual(marker)),
        okLabel: rebuild ? 'Use this layout' : 'Enter ' + word, extra: mine ? () => MA.Ores.setup(marker) : null, note: 'Everything stays editable: dig, fill, and place or delete anything afterwards.',
      });
    },
  };
})(window.MA);
