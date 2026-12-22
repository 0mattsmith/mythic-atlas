/* D&D Map Builder - water: one kind of water for seas, lakes, ponds, rivers and streams.
   This file holds the data and the drawing. js/water-tools.js holds the tools and the side panel.

   World map
   - A cell is water when its height is 0 or less (sea level) or its terrain is Lake (water standing on land).
   - world.water = { v, n, bodies: { id: body }, mask, life, plants }. mask gives the body of every cell, life and
     plants the creature or plant painted there. The three arrays are packed when the world is saved.
   - body = { id, type, name, depth (feet, null = default for its type), bank, fishing, life, plants, tint, notes }.
   - Rivers and streams stay in world.lines with kind 'river'; the same settings sit in line.water.
   Towns
   - Lines of kind river, stream or canal and polygons of kind 'water' carry the settings in o.water.
     A polygon may have holes (islands). town.waterLife holds painted creatures and plants.
   Worlds saved before this existed get their bodies worked out when they are opened; nothing is redrawn. */
'use strict';
(function (MA) {
  const U = MA.util, G = MA.geom, D = MA.draw, T = MA.T, LAKE = T.lake;
  const W = MA.Water = {};

  W.TYPES = {
    sea: { name: 'Sea', icon: 'big-wave', depth: 600, slope: 0.35 },
    lake: { name: 'Lake', icon: 'waves', depth: 60, slope: 0.4 },
    pond: { name: 'Pond', icon: 'lily-pads', depth: 8, slope: 0.5 },
    river: { name: 'River', icon: 'wave-crest', depth: 12, slope: 0.5 },
    stream: { name: 'Stream', icon: 'water-drop', depth: 2, slope: 0.5 },
    canal: { name: 'Canal', icon: 'waves', depth: 7, slope: 1, town: true },
  };
  W.WALLS = { stone: ['Stone', '#a39b8b'], brick: ['Brick', '#a8674c'], timber: ['Timber', '#8a6540'] };
  // creatures and plants. 'big' ones are drawn larger and further apart
  W.LIFE = [
    { key: 'fish', name: 'Shoals of fish', icon: 'school-of-fish' }, { key: 'salmon', name: 'Salmon & trout', icon: 'salmon' }, { key: 'eel', name: 'Eels', icon: 'eel' },
    { key: 'crab', name: 'Crabs', icon: 'crab' }, { key: 'oyster', name: 'Oysters & pearls', icon: 'oyster-pearl' }, { key: 'duck', name: 'Ducks', icon: 'duck' }, { key: 'swan', name: 'Swans', icon: 'swan' },
    { key: 'frog', name: 'Frogs', icon: 'frog' }, { key: 'turtle', name: 'Turtles', icon: 'sea-turtle' }, { key: 'jellyfish', name: 'Jellyfish', icon: 'jellyfish' }, { key: 'octopus', name: 'Octopuses', icon: 'octopus' },
    { key: 'dolphin', name: 'Dolphins', icon: 'dolphin', big: 1 }, { key: 'shark', name: 'Sharks', icon: 'shark-fin', big: 1 }, { key: 'whale', name: 'Whales', icon: 'sperm-whale', big: 2 },
    { key: 'merfolk', name: 'Merfolk', icon: 'mermaid', big: 1 }, { key: 'squid', name: 'Giant squid', icon: 'giant-squid', big: 2 }, { key: 'serpent', name: 'Sea serpents', icon: 'sea-serpent', big: 2 }, { key: 'kraken', name: 'Kraken', icon: 'kraken-tentacle', big: 2 },
  ];
  W.PLANTS = [
    { key: 'seaweed', name: 'Seaweed', icon: 'algae' }, { key: 'kelp', name: 'Kelp forest', icon: 'high-grass' }, { key: 'seagrass', name: 'Seagrass', icon: 'grass' }, { key: 'coral', name: 'Coral reef', icon: 'coral' },
    { key: 'lily', name: 'Lily pads', icon: 'lily-pads' }, { key: 'lotus', name: 'Lotus flowers', icon: 'lotus-flower' }, { key: 'reeds', name: 'Reeds', icon: 'reed' }, { key: 'starfish', name: 'Starfish beds', icon: 'sea-star' },
  ];
  const listOf = (layer) => (layer === 'plants' ? W.PLANTS : W.LIFE);
  W.kindIndex = (layer, key) => listOf(layer).findIndex((k) => k.key === key) + 1;
  W.kindAt = (layer, i) => listOf(layer)[i - 1] || null;
  const PLANT_INK = '#2f5a3a';

  // ---------------------------------------------------------------- settings of a body, river or town water
  W.defaultDepth = (type, world) => { world = world || (MA.app && MA.app.world); const s = world && world.settings && world.settings.waterDepth; const v = s && +s[type]; return v > 0 ? v : (W.TYPES[type] || W.TYPES.lake).depth; };
  W.isTownWater = (o) => !!o && !!o.points && (o.kind === 'water' || o.kind === 'river' || o.kind === 'stream' || o.kind === 'canal');
  // the object that holds the settings: a body itself, or .water of a line or polygon
  W.rec = (o, create) => { if (!o.points) return o; if (!o.water && create) o.water = { type: W.typeOf(o) }; return o.water || {}; };
  W.typeOf = (o) => { if (!o.points) return W.TYPES[o.type] ? o.type : 'lake'; if (o.water && W.TYPES[o.water.type]) return o.water.type; if (o.kind === 'stream' || o.body === 'stream') return 'stream'; if (o.kind === 'canal') return 'canal'; return o.kind === 'river' ? 'river' : 'lake'; };
  // every setting with its default filled in. autoWall: what an unset bank means here (towns wall their rivers)
  W.props = (o, world, autoWall) => {
    const type = W.typeOf(o), r = W.rec(o), def = W.TYPES[type], b = r.bank || {};
    return { type, depth: +r.depth > 0 ? +r.depth : W.defaultDepth(type, world), slope: b.slope == null ? null : U.clamp(+b.slope, 0, 1), defSlope: def.slope,
      bank: { style: b.style || (type === 'canal' || autoWall ? 'wall' : 'natural'), auto: !b.style, slope: b.slope == null ? def.slope : U.clamp(+b.slope, 0, 1), wall: W.WALLS[b.wall] ? b.wall : 'stone' },
      fishing: r.fishing == null ? type !== 'canal' : r.fishing !== false && r.fishing !== 'none', life: r.life || [], plants: r.plants || [], tint: r.tint || (o.points && o.color && o.color !== '#4f81bd' ? o.color : ''), notes: r.notes || '' };
  };
  // how dark water of this depth is drawn at its deepest: 0 shallow colour .. 1 deep colour
  W.tone = (ft) => U.clamp(Math.pow(ft / 600, 0.4), 0.06, 1);
  // share of the full depth reached at a distance from the shore; reach = distance over which the bed falls away
  const prof = (d, reach) => { const t = d >= reach ? 1 : d <= 0 ? 0 : d / reach; return 1 - Math.pow(1 - t, 1.6); };
  W.profile = prof;
  const reachOf = (slope, max) => 0.7 + (max - 0.7) * Math.pow(1 - slope, 1.5);
  const bodyReach = (p) => (p.bank.style === 'wall' && p.slope == null ? 0.7 : reachOf(p.bank.slope, { sea: 9, lake: 6, pond: 2.6 }[p.type] || 3.5));

  // ---------------------------------------------------------------- packing for the save file
  const pack = (a) => { const out = []; const put = (v) => { while (v > 127) { out.push((v & 127) | 128); v >>>= 7; } out.push(v); }; let i = 0; while (i < a.length) { let j = i + 1; while (j < a.length && a[j] === a[i]) j++; put(a[i]); put(j - i); i = j; } let s = ''; for (let k = 0; k < out.length; k += 8192) s += String.fromCharCode.apply(null, out.slice(k, k + 8192)); return btoa(s); };
  const unpack = (str, out) => { try { const s = atob(str); let p = 0, i = 0; const get = () => { let v = 0, sh = 0, c; do { c = s.charCodeAt(p++); v |= (c & 127) << sh; sh += 7; } while (c & 128); return v; }; while (p < s.length && i < out.length) { const v = get(), n = get(); out.fill(v, i, i + n); i += n; } } catch (e) { console.warn('water data could not be read', e); } return out; };
  let VER = 1; W.touch = (w) => { w.water.ver = ++VER; };
  const attach = W.attach = (world, o, mask, life, plants) => {
    const wt = { v: 1, n: o.n || 1, bodies: o.bodies || {} };
    const hid = (k, v) => Object.defineProperty(wt, k, { value: v, writable: true, enumerable: false, configurable: true });
    hid('mask', mask); hid('life', life); hid('plants', plants); hid('stale', true); hid('ver', ++VER);
    hid('toJSON', function () { return { v: 1, n: this.n, bodies: this.bodies, mask: pack(this.mask), life: pack(this.life), plants: pack(this.plants) }; });
    world.water = wt; return wt;
  };
  // the world's water, with its cell arrays ready. First use on an older world finds its seas and lakes
  W.of = (world) => {
    let wt = world.water; const N = world.W * world.H;
    if (!wt || !(wt.mask instanceof Uint16Array) || wt.mask.length !== N) {
      const o = wt || {}; const dec = (v, C) => (typeof v === 'string' ? unpack(v, new C(N)) : new C(N)); const fresh = !wt;
      wt = attach(world, o, dec(o.mask, Uint16Array), dec(o.life, Uint8Array), dec(o.plants, Uint8Array)); if (fresh) wt.fresh = 1;
    }
    if (wt.stale) sync(world);
    return wt;
  };
  W.wet = (w, i) => w.elev[i] <= 0 || w.terrain[i] === LAKE;
  W.bodies = (world) => Object.values(W.of(world).bodies);
  W.newBody = (world, type, extra) => { const wt = world.water; while (wt.bodies[wt.n]) wt.n++; const id = wt.n++; const b = Object.assign({ name: '', depth: null, fishing: true, life: [], plants: [], notes: '' }, extra || {}, { id, type }); wt.bodies[id] = b; return b; };

  // bring the cell-to-body map in line with the terrain, whatever changed it: land loses its body, new water joins the
  // body it touches or becomes a new one, and a body cut in two becomes two
  function sync(world) {
    const wt = world.water, { W: w, H: h } = world, N = w * h, E = world.elev, Tr = world.terrain, M = wt.mask; wt.stale = false; const was = M.slice(), names = Object.keys(wt.bodies).join();
    const seen = new Uint8Array(N), st = new Int32Array(N); const comps = new Map(), fresh = [];
    for (let i = 0; i < N; i++) if (!(E[i] <= 0 || Tr[i] === LAKE)) M[i] = 0; else if (M[i] && !wt.bodies[M[i]]) M[i] = 0;
    for (let s = 0; s < N; s++) {
      if (seen[s] || !(E[s] <= 0 || Tr[s] === LAKE)) continue;
      const id = M[s], cls = E[s] <= 0; let sp = 0, n = 0, edge = false; const cells = []; const touch = new Map(); st[sp++] = s; seen[s] = 1;
      while (sp) {
        const i = st[--sp], x = i % w, y = (i / w) | 0; n++; cells.push(i); if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge = true;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (!(E[j] <= 0 || Tr[j] === LAKE)) continue; const same = id ? M[j] === id : !M[j] && (E[j] <= 0) === cls; if (same) { if (!seen[j]) { seen[j] = 1; st[sp++] = j; } } else if (!id && M[j] && (E[j] <= 0) === cls) touch.set(M[j], (touch.get(M[j]) || 0) + 1); }
      }
      const c = { id, cls, n, edge, cells, touch }; if (id) { if (!comps.has(id)) comps.set(id, []); comps.get(id).push(c); } else fresh.push(c);
    }
    for (const [id, list] of comps) { if (list.length < 2) continue; list.sort((a, b) => b.n - a.n); for (const c of list.slice(1)) { const o = wt.bodies[id]; const b = W.newBody(world, o.type, JSON.parse(JSON.stringify(Object.assign({}, o, { name: '', lore: '', secrets: '', notes: '' })))); for (const i of c.cells) M[i] = b.id; } }
    for (const c of fresh) {
      let id = 0, best = 0; for (const [k, v] of c.touch) if (v > best && wt.bodies[k]) { best = v; id = k; }
      if (!id) { const type = c.cls && (c.edge || c.n > Math.max(500, N * 0.03)) ? 'sea' : c.n <= 6 ? 'pond' : 'lake'; id = W.newBody(world, type).id; }
      for (const i of c.cells) M[i] = id;
    }
    const used = new Set(); for (let i = 0; i < N; i++) if (M[i]) used.add(M[i]); else if (wt.life[i] || wt.plants[i]) { if (!nearRiver(world, i)) { wt.life[i] = 0; wt.plants[i] = 0; } }
    for (const k of Object.keys(wt.bodies)) if (!used.has(+k)) delete wt.bodies[k];
    if (wt.fresh) { delete wt.fresh; nameFromLabels(world); }
    if (M.some((v, i) => v !== was[i]) || names !== Object.keys(wt.bodies).join()) W.touch(world); // unchanged maps keep their version, so undo sees no change
  }
  W.sync = (world) => { W.of(world); world.water.stale = true; sync(world); };
  W.markStale = (world) => { if (world.water && world.water.mask instanceof Uint16Array) world.water.stale = true; };
  // an older map's sea and lake labels give their waters a name, the largest label first
  function nameFromLabels(world) { const wt = world.water; for (const l of (world.labels || []).filter((q) => q.style === 'water' && q.text).sort((a, b) => b.size - a.size)) { const x = Math.floor(l.x), y = Math.floor(l.y); if (x < 0 || y < 0 || x >= world.W || y >= world.H) continue; const b = wt.bodies[wt.mask[y * world.W + x]]; if (b && !b.name) b.name = l.text; } }

  // ---------------------------------------------------------------- questions other parts of the app ask
  const cellAt = (world, x, y) => { x = Math.floor(x); y = Math.floor(y); return x < 0 || y < 0 || x >= world.W || y >= world.H ? -1 : y * world.W + x; };
  W.bodyAt = (world, x, y) => { const i = cellAt(world, x, y); if (i < 0 || !W.wet(world, i)) return null; const wt = W.of(world); return wt.bodies[wt.mask[i]] || null; };
  const shoreDist = (world, x, y, max) => { const cx = Math.floor(x), cy = Math.floor(y); let m = max; for (let Y = Math.max(0, cy - max); Y <= Math.min(world.H - 1, cy + max); Y++) for (let X = Math.max(0, cx - max); X <= Math.min(world.W - 1, cx + max); X++) if (!W.wet(world, Y * world.W + X)) { const dx = Math.max(0, Math.abs(x - X - 0.5) - 0.5), dy = Math.max(0, Math.abs(y - Y - 0.5) - 0.5); m = Math.min(m, Math.hypot(dx, dy)); } return m; };
  W.riverWidth = (ln) => MA.WORLD_LINES.river.width * (ln.width || 1);
  const riverShare = (ln, t) => { const tp = ln.taper == null ? 0.25 : U.clamp(+ln.taper, 0.05, 1); return (tp + (1 - tp) * t) * (W.growth ? W.growth(ln, t) : 1); };
  W.riverShare = riverShare;
  // the river under a point: { line, t (0 source .. 1 mouth), d (distance from the middle), hw (half width) }
  W.riverAt = (world, x, y, pad) => { let best = null; for (const ln of world.lines || []) { if (ln.kind !== 'river' || !ln.points || ln.points.length < 2) continue; const g = geom(ln, 0); const wd = W.riverWidth(ln); if (x < g.x0 - wd - (pad || 0) || y < g.y0 - wd - (pad || 0) || x > g.x1 + wd + (pad || 0) || y > g.y1 + wd + (pad || 0)) continue;
    for (let i = 1; i < g.P.length; i++) { const a = g.P[i - 1], b = g.P[i]; const d = G.distToSeg(x, y, a[0], a[1], b[0], b[1]); const t = g.cum[i] / g.L; const hw = wd * riverShare(ln, t) / 2; if (d <= hw + (pad || 0) && (!best || d - hw < best.d - best.hw)) best = { line: ln, t, d, hw, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, i }; } } return best; };
  const nearRiver = (world, i) => !!W.riverAt(world, i % world.W + 0.5, ((i / world.W) | 0) + 0.5, 0.75);
  // water depth in feet at a point on the world map; 0 on dry land
  W.depthAt = (world, x, y) => {
    const i = cellAt(world, x, y); if (i < 0) return 0; let ft = 0;
    if (W.wet(world, i)) { const b = W.bodyAt(world, x, y); if (b) { const p = W.props(b, world); if (world.elev[i] <= 0 && p.type === 'sea' && p.slope == null && p.bank.style !== 'wall') ft = p.depth * U.clamp(-world.elev[i] / 55, 0.02, 1); else { const r = bodyReach(p); ft = p.depth * Math.max(0.05, prof(shoreDist(world, x, y, Math.ceil(r) + 1), r)); } } }
    const rv = W.riverAt(world, x, y); if (rv) { const p = W.props(rv.line, world); const q = Math.min(1, rv.d / (rv.hw || 1)); ft = Math.max(ft, p.depth * (0.5 + 0.5 * riverShare(rv.line, rv.t)) * Math.max(0.1, 1 - q * q * (1 - p.bank.slope * 0.8))); }
    return ft;
  };
  W.newRiver = (points, type, extra) => { const o = Object.assign({ name: '', width: type === 'stream' ? 0.45 : 1 }, extra || {}); const wr = Object.assign({}, o.water || {}, { type: type === 'stream' ? 'stream' : 'river' }); return Object.assign(o, { id: U.uid('ln'), kind: 'river', points, water: wr }); };
  W.area = (world, id) => { const M = W.of(world).mask; let n = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, sx = 0, sy = 0; for (let i = 0; i < M.length; i++) if (M[i] === id) { const x = i % world.W, y = (i / world.W) | 0; n++; sx += x; sy += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return { n, x0, y0, x1, y1, cx: sx / (n || 1), cy: sy / (n || 1) }; };

  // ---------------------------------------------------------------- world map: colour of the water
  const R0 = MA.WorldRenderer.prototype;
  // per-cell tone (0 shallow .. 1 deep) for the painter in world-render.js
  const oDist = R0.computeDist;
  R0.computeDist = function (rx0, ry0, rx1, ry1) {
    oDist.call(this, rx0, ry0, rx1, ry1);
    const w = this.world, Wd = this.W, H = this.H, D0 = this.dist, E = w.elev; const N = Wd * H; if (!this.wt || this.wt.length !== N) this.wt = new Float32Array(N);
    const wt = w.water && w.water.mask instanceof Uint16Array && w.water.mask.length === N ? w.water : null; const M = wt && wt.mask; this.wMask = M;
    const info = []; this.wWalls = false; const mk = (p, body) => { const tint = p.tint ? U.hexToRgb(p.tint) : null; return { tone: W.tone(p.depth), painted: p.type === 'sea' && p.slope == null, reach: bodyReach(p), tint, wall: p.bank.style === 'wall' ? U.hexToRgb(W.WALLS[p.bank.wall][1]) : null, body }; };
    if (wt) for (const b of Object.values(wt.bodies)) { info[b.id] = mk(W.props(b, w), b); if (info[b.id].wall) this.wWalls = true; } this.wInfo = info;
    const dfSea = mk(W.props({ type: 'sea' }, w)), dfLake = mk(W.props({ type: 'lake' }, w)); const lc = w.settings.colors && w.settings.colors.lake; if (lc) { dfLake.tint = U.hexToRgb(lc); for (const f of info) if (f && f.body.type === 'lake' && !f.tint) f.tint = dfLake.tint; }
    const x0 = rx0 === undefined ? 0 : Math.max(0, Math.floor(rx0) - 10), y0 = ry0 === undefined ? 0 : Math.max(0, Math.floor(ry0) - 10), x1 = rx1 === undefined ? Wd : Math.min(Wd, Math.ceil(rx1) + 10), y1 = ry1 === undefined ? H : Math.min(H, Math.ceil(ry1) + 10);
    for (let y = y0; y < y1; y++) for (let x = x0, i = y * Wd + x0; x < x1; x++, i++) { const d = D0[i]; if (d === 0) { this.wt[i] = 0; continue; } const f = (M && info[M[i]]) || (E[i] <= 0 ? dfSea : dfLake); this.wt[i] = f.painted && E[i] <= 0 ? U.clamp(-E[i] / 55, 0, 1) * f.tone : f.tone * prof(d - 0.4, f.reach); }
  };

  // ---------------------------------------------------------------- world map: rivers
  // a river's middle line with its gentle meander, cached until the line changes
  const GEOM = new WeakMap();
  function geom(ln, seedless) {
    const pts0 = ln.points; let sum = pts0.length; for (let i = 0; i < pts0.length; i++) sum = sum * 1.0000001 + pts0[i][0] * (i + 1) + pts0[i][1] * (i + 1.7); const wd = W.riverWidth(ln); const key = sum + '|' + wd + '|' + (ln.meander === false || !!ln.channelOf || !!ln.link); const c = GEOM.get(ln); if (c && c.key === key) return c;
    const pts = D.smoothPts(pts0), n = pts.length; const seed = U.hash2(pts0.length, Math.round(pts0[0][0] * 7), 5) * 6.28, amp = ln.meander === false || ln.channelOf || ln.link ? 0 : Math.min(0.22, wd * 0.45); // links that must meet a town or a gate exactly keep the plain curve
    const cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); const L = cum[n - 1] || 1; const P = [], Nn = []; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < n; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; let dx = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l; Nn.push([-dy, dx]); const fade = U.clamp(Math.min(cum[i], L - cum[i]) / 1.5, 0, 1); const wob = (Math.sin(cum[i] * 1.9 + seed) * 0.6 + Math.sin(cum[i] * 4.3 + seed * 2.1) * 0.4) * amp * fade; const p = [pts[i][0] - dy * wob, pts[i][1] + dx * wob]; P.push(p); if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
    const g = { key, P, N: Nn, cum, L, x0, y0, x1, y1 }; GEOM.set(ln, g); return g;
  }
  W.riverPath = (ln) => geom(ln).P;
  // lead a river that stops just short of another one right into it, by bending its last stretch
  W.reachTo = (ln, x, y) => {
    const g = geom(ln), P = g.P, n = P.length, a = P[n - 1]; const dx = x - a[0], dy = y - a[1], l = Math.hypot(dx, dy); if (l < 0.02) return; const run = Math.min(g.L * 0.5, 2 + l * 5); for (let i = 0; i < n; i++) { const t = 1 - (g.L - g.cum[i]) / run; if (t <= 0) continue; const f = t * t * (3 - 2 * t); P[i][0] += dx * f; P[i][1] += dy * f; }
    g.cum[0] = 0; for (let i = 0; i < n; i++) { if (i) g.cum[i] = g.cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); const p = P[Math.max(0, i - 1)], q = P[Math.min(n - 1, i + 1)], m = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; g.N[i] = [-(q[1] - p[1]) / m, (q[0] - p[0]) / m]; g.x0 = Math.min(g.x0, P[i][0]); g.x1 = Math.max(g.x1, P[i][0]); g.y0 = Math.min(g.y0, P[i][1]); g.y1 = Math.max(g.y1, P[i][1]); } g.L = g.cum[n - 1];
  };
  // the part of a river that runs over land; where it meets a sea or lake its water carries on a little way out
  const span = (world, g) => { const n = g.P.length; const wet = (i) => { const c = cellAt(world, g.P[i][0], g.P[i][1]); return c >= 0 && W.wet(world, c); }; let a = 0, b = n - 1; while (a < n && wet(a)) a++; if (a >= n) return null; while (b > a && wet(b)) b--; const go = (i, s, lim) => { const at = g.cum[i]; while (i + s >= 0 && i + s < n && Math.abs(g.cum[i + s] - at) < lim) i += s; return i; }; return { a, b, a2: a > 0 ? go(a, -1, 0.9) : 0, b2: b < n - 1 ? go(b, 1, 0.9) : n - 1, inlet: a > 0, mouth: b < n - 1 }; };
  const ribbon = (ctx, g, i0, i1, half) => { if (i1 <= i0) return; ctx.beginPath(); for (let i = i0; i <= i1; i++) { const h = half(i), p = g.P[i], q = g.N[i]; i > i0 ? ctx.lineTo(p[0] + q[0] * h, p[1] + q[1] * h) : ctx.moveTo(p[0] + q[0] * h, p[1] + q[1] * h); } for (let i = i1; i >= i0; i--) { const h = half(i), p = g.P[i], q = g.N[i]; ctx.lineTo(p[0] - q[0] * h, p[1] - q[1] * h); } ctx.closePath(); ctx.fill(); };
  const cssRgb = (c) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
  const mixA = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  // all rivers in one go: every bank first, then every layer of water, so rivers join each other and the sea without a seam
  W.drawRivers = (ctx, ed, th, z, exporting) => {
    const world = ed.world; if (W.flows) W.flows(world); const sh = U.hexToRgb(th.shallow), dp = U.hexToRgb(th.deep), rv = U.hexToRgb(th.river); const custom = world.settings.colors && world.settings.colors.river; const minW = 1.1 / z; const list = []; const vb = exporting ? null : ed.view.cullBox(20 / z);
    for (const ln of world.lines) { if (ln.kind !== 'river' || !ln.points || ln.points.length < 2 || !ed.lineVisible(ln) || !ed.layerShown('line', ln)) continue; const g = geom(ln), wd = W.riverWidth(ln); if (vb && (g.x1 + wd < vb.x0 || g.x0 - wd > vb.x1 || g.y1 + wd < vb.y0 || g.y0 - wd > vb.y1)) continue; const s = span(world, g); if (!s) continue; const p = W.props(ln, world);
      const hw = (i) => { let h = Math.max(minW, wd * riverShare(ln, g.cum[i] / g.L)) / 2; if (s.mouth && i > s.b - 4) h *= 1 + 0.5 * U.clamp((g.cum[i] - g.cum[Math.max(0, s.b - 4)]) / 1.4, 0, 1); return h; };
      const tone = W.tone(p.depth); const c0 = ln.color ? U.hexToRgb(ln.color) : p.tint ? U.hexToRgb(p.tint) : custom ? U.hexToRgb(custom) : null; const thin = U.clamp(1 - (wd * z - 3) / 9, 0, 1); // hairline rivers get a stronger blue so they can still be read
      const col = (t) => { let c = mixA(sh, dp, t * tone); if (c0) c = mixA(c0, dp, t * tone * 0.5); else c = mixA(c, rv, thin * 0.8); return cssRgb(c); };
      list.push({ ln, g, s, p, wd, hw, col, px: wd * z, sel: !exporting && ed.sel && ed.sel.id === ln.id }); }
    if (!list.length) return; ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; const each = (fn) => { for (const r of list) ed.withAlpha(ctx, 'line', r.ln, () => fn(r)); };
    each((r) => { if (!r.sel) return; ctx.fillStyle = 'rgba(212,160,23,0.6)'; ribbon(ctx, r.g, 0, r.g.P.length - 1, (i) => r.hw(i) + 5 / z); });
    each((r) => { ctx.fillStyle = th.ink; const wall = r.p.bank.style === 'wall'; const x = Math.max(0.3 / z, r.wd * 0.1) + (wall ? Math.max(1.6 / z, r.wd * 0.2) : 0); ribbon(ctx, r.g, r.s.a, r.s.b, (i) => r.hw(i) + x); });
    each((r) => { if (r.p.bank.style !== 'wall') return; ctx.fillStyle = W.WALLS[r.p.bank.wall][1]; ribbon(ctx, r.g, r.s.a, r.s.b, (i) => r.hw(i) + Math.max(1.6 / z, r.wd * 0.2)); if (r.px > 10) { ctx.fillStyle = th.ink; ribbon(ctx, r.g, r.s.a, r.s.b, (i) => r.hw(i) + r.wd * 0.04); } });
    const reach = (r) => (r.p.bank.style === 'wall' && r.p.slope == null ? 0.12 : 0.15 + 0.85 * (1 - r.p.bank.slope));
    for (let b = 0; b < 5; b++) each((r) => { const bands = r.px < 4 ? 1 : r.px < 12 ? 3 : 5; if (b >= bands) return; const f = b / Math.max(1, bands - 1); const k = 1 - f * reach(r) * 0.92; ctx.fillStyle = r.col(bands === 1 ? 0.6 : f); const g = r.g, s = r.s; const cut = (i) => { if (!b) return 1; let m = 1; if (s.mouth) m = Math.min(m, U.clamp((g.cum[s.b2] - g.cum[i]) / 1.6, 0, 1)); if (s.inlet) m = Math.min(m, U.clamp((g.cum[i] - g.cum[s.a2]) / 1.6, 0, 1)); return m; }; ribbon(ctx, g, s.a2, s.b2, (i) => r.hw(i) * k * cut(i)); });
    // the same ripple line the sea has, just inside both banks
    each((r) => { if (r.px < 16) return; ctx.strokeStyle = U.rgba(th.ripple, 0.5); ctx.lineWidth = Math.min(1.4 / z, r.wd * 0.04); for (const sgn of [-1, 1]) { ctx.beginPath(); for (let i = r.s.a; i <= r.s.b; i++) { const h = r.hw(i) * 0.74 * sgn, p = r.g.P[i], q = r.g.N[i]; i > r.s.a ? ctx.lineTo(p[0] + q[0] * h, p[1] + q[1] * h) : ctx.moveTo(p[0] + q[0] * h, p[1] + q[1] * h); } ctx.stroke(); } });
    ctx.restore(); if (world.settings.layers.waterLife !== false) riverLife(ctx, world, z);
  };

  // ---------------------------------------------------------------- world map: creatures and plants
  // the map is split into small blocks; a block with anything painted in it shows one drawing
  const blockOf = (k, layer) => (k.big === 2 ? 6 : k.big ? 4 : layer === 'plants' ? 2 : 3);
  W.lifeSpots = (world, layer, cx0, cy0, cx1, cy1, fn) => {
    const wt = world.water; if (!wt || !(wt.mask instanceof Uint16Array)) return; const A = wt[layer], w = world.W, h = world.H; if (!A) return;
    for (const B of layer === 'plants' ? [2] : [3, 4, 6]) for (let by = Math.max(0, Math.floor(cy0 / B)); by * B < Math.min(h, cy1); by++) for (let bx = Math.max(0, Math.floor(cx0 / B)); bx * B < Math.min(w, cx1); bx++) {
      const jx = (bx + 0.3 + U.hash2(bx, by, 71 + B) * 0.4) * B, jy = (by + 0.3 + U.hash2(bx, by, 72 + B) * 0.4) * B; let best = -1, bd = 1e9; for (let y = by * B; y < Math.min(h, (by + 1) * B); y++) for (let x = bx * B; x < Math.min(w, (bx + 1) * B); x++) { const i = y * w + x; const k = A[i] && W.kindAt(layer, A[i]); if (!k || blockOf(k, layer) !== B) continue; const d = Math.hypot(x + 0.5 - jx, y + 0.5 - jy); if (d < bd) { bd = d; best = i; } }
      if (best >= 0) fn(W.kindAt(layer, A[best]), best % w + 0.5, ((best / w) | 0) + 0.5, best, U.hash2(bx, by, 73)); }
  };
  const lifeSize = (k, layer) => (layer === 'plants' ? 1.25 : k.big === 2 ? 3.6 : k.big ? 2.4 : 1.6);
  const oSym = R0.renderSymbols;
  R0.renderSymbols = function (cx0, cy0, cx1, cy1) {
    oSym.call(this, cx0, cy0, cx1, cy1); const world = this.world; if (!world.water || (world.settings.layers || {}).waterLife === false) return; const ctx = this.sctx, S = this.S, th = this.theme;
    ctx.save(); ctx.beginPath(); ctx.rect(cx0 * S, cy0 * S, (cx1 - cx0) * S, (cy1 - cy0) * S); ctx.clip(); ctx.scale(S, S);
    for (const layer of ['plants', 'life']) W.lifeSpots(world, layer, cx0 - 6, cy0 - 6, cx1 + 6, cy1 + 6, (k, x, y, i, r) => { if (!W.wet(world, i)) return; ctx.globalAlpha = layer === 'plants' ? 0.62 : 0.72; MA.icon.draw(ctx, k.icon, x, y, lifeSize(k, layer) * (0.85 + r * 0.3), layer === 'plants' ? U.mix(PLANT_INK, th.ink, 0.25) : th.ink); });
    ctx.restore();
  };
  // spots painted on rivers sit on dry cells, so they are drawn over the river itself
  let RL = null; function riverLife(ctx, world, z) { const wt = world.water; if (!wt || !(wt.mask instanceof Uint16Array)) return; if (!RL || RL.wt !== wt || RL.ver !== wt.ver || RL.n !== world.lines.length) { const items = []; let any = false; for (let i = 0; i < wt.life.length && !any; i++) if ((wt.life[i] || wt.plants[i]) && !W.wet(world, i)) any = true; if (any) for (const layer of ['plants', 'life']) W.lifeSpots(world, layer, 0, 0, world.W, world.H, (k, x, y, i, r) => { if (W.wet(world, i)) return; const q = W.riverAt(world, x, y, 0.75); if (q) items.push({ k, x: q.x, y: q.y, s: Math.min(lifeSize(k, layer), Math.max(0.5, q.hw * 1.7)), layer }); }); RL = { wt, ver: wt.ver, n: world.lines.length, items }; }
    for (const it of RL.items) { ctx.save(); ctx.globalAlpha *= 0.75; MA.icon.draw(ctx, it.k.icon, it.x, it.y, it.s, it.layer === 'plants' ? PLANT_INK : '#2a2018'); ctx.restore(); } }

  // ---------------------------------------------------------------- outlines from a grid of cells
  // returns closed rings [[x, y]...] in cell units; outer rings have positive area, holes negative
  W.trace = (M, w, h) => {
    const next = new Map(); const K = (x, y) => y * (w + 1) + x; const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && !!M[y * w + x]; const add = (a, b) => { const l = next.get(a); if (l) l.push(b); else next.set(a, [b]); };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (!M[y * w + x]) continue; if (!on(x, y - 1)) add(K(x, y), K(x + 1, y)); if (!on(x + 1, y)) add(K(x + 1, y), K(x + 1, y + 1)); if (!on(x, y + 1)) add(K(x + 1, y + 1), K(x, y + 1)); if (!on(x - 1, y)) add(K(x, y + 1), K(x, y)); }
    const rings = []; for (const [s] of next) { for (;;) { const l0 = next.get(s); if (!l0 || !l0.length) break; const r = []; let c = s; do { r.push([c % (w + 1), (c / (w + 1)) | 0]); const l = next.get(c); c = l.pop(); } while (c !== s && next.get(c) && next.get(c).length); let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } rings.push({ pts: r, area: a / 2 }); } }
    return rings;
  };
  // a ring of cell corners as a clean shape: edge midpoints, thinned
  W.ringPoints = (ring, c, tol) => { const r = ring.pts; const mid = r.map((p, i) => { const q = r[(i + 1) % r.length]; return [(p[0] + q[0]) / 2 * c, (p[1] + q[1]) / 2 * c]; }); const k = Math.floor(mid.length / 2); if (mid.length < 8) return mid; const a = G.simplify(mid.slice(0, k + 1), tol), b = G.simplify(mid.slice(k).concat([mid[0]]), tol); return a.concat(b.slice(1, -1)); };

  // ---------------------------------------------------------------- towns
  const bigTown = (stl) => { if (!stl) return false; const b = (MA.SETTLEMENTS[stl.type] || {}).base || stl.type; return !['hamlet', 'village', 'nomad_camp', 'logging_camp'].includes(stl.type) && !['hamlet', 'village'].includes(b); };
  W.townAutoWall = (stl, o) => bigTown(stl) && (o.kind === 'river' || o.kind === 'stream');
  W.townItems = (town, stl, world) => { const out = []; for (const o of town.polys || []) if (o.kind === 'water' && o.points.length > 2) out.push({ o, type: 'poly', p: W.props(o, world, false) }); for (const o of town.lines || []) if (W.isTownWater(o) && o.points.length > 1) out.push({ o, type: 'line', p: W.props(o, world, W.townAutoWall(stl, o)) }); return out; };
  // islands in a water shape. They follow when the whole shape is moved, copied or pasted: holeAt remembers where its
  // first two points were when the holes were last right
  W.setHoles = (p, holes) => { if (holes.length) { p.holes = holes; p.holeAt = [p.points[0].slice(), p.points[1].slice()]; } else { delete p.holes; delete p.holeAt; } };
  W.holesOf = (p) => { if (!p.holes || !p.holes.length) return []; const [q, r] = p.holeAt || p.points, a = p.points[0], b = p.points[1]; const dx = a[0] - q[0], dy = a[1] - q[1]; if (dx || dy || b[0] !== r[0] || b[1] !== r[1]) { const same = Math.abs(b[0] - r[0] - dx) < 1e-6 && Math.abs(b[1] - r[1] - dy) < 1e-6; W.setHoles(p, same ? p.holes.map((h) => h.map((k) => [k[0] + dx, k[1] + dy])) : p.holes); } return p.holes; };
  const shapeOf = (it) => { const o = it.o; const key = JSON.stringify([o.points, it.type === 'poly' ? W.holesOf(o) : 0, o.width || 0, o.closed || 0]); const c = SHAPES.get(o); if (c && c.key === key) return c; const path = new Path2D(); if (it.type === 'poly') { for (const r of [o.points].concat(W.holesOf(o))) { D.smoothClosed(r, 2).forEach((q, i) => (i ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1]))); path.closePath(); } } else { const tmp = { moveTo: (x, y) => path.moveTo(x, y), lineTo: (x, y) => path.lineTo(x, y), quadraticCurveTo: (a, b, c2, d) => path.quadraticCurveTo(a, b, c2, d), closePath: () => path.closePath() }; G.smoothPath(tmp, o.points, o.closed); } const s = { key, path, w: o.width || (MA.TOWN_LINES[o.kind] || {}).width || 12 }; SHAPES.set(o, s); return s; };
  const SHAPES = new WeakMap();
  const paint = (ctx, it, extra) => { const s = shapeOf(it); if (it.type === 'poly') { ctx.fill(s.path, 'evenodd'); if (extra > 0) { ctx.lineWidth = extra * 2; ctx.stroke(s.path); } } else { ctx.lineWidth = s.w + extra * 2; ctx.stroke(s.path); } };
  // the depth picture for a whole town: distance from the bank over the union of all its water, so joins never show
  const FIELD = new WeakMap();
  function townField(town, items, pal, th) {
    const key = JSON.stringify([town.W, town.H, pal.water, pal.waterDeep, th.ripple, items.map((it) => [shapeOf(it).key, it.p.type, it.p.depth, it.p.bank.slope, it.p.slope, it.p.bank.style, it.p.tint])]); const c0 = FIELD.get(town); if (c0 && c0.key === key) return c0.c;
    const c = Math.max(2, Math.max(town.W, town.H) / 620), w = Math.ceil(town.W / c), h = Math.ceil(town.H / c), N = w * h; const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x = cv.getContext('2d', { willReadFrequently: true });
    const own = new Uint8Array(N); const order = items.map((it, i) => i).sort((a, b) => items[a].p.depth - items[b].p.depth); // the deepest water wins where two overlap
    for (const i of order) { x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h); x.setTransform(1 / c, 0, 0, 1 / c, 0, 0); x.fillStyle = x.strokeStyle = '#000'; x.lineJoin = x.lineCap = 'round'; paint(x, items[i], 0); const a = x.getImageData(0, 0, w, h).data; for (let k = 0; k < N; k++) if (a[k * 4 + 3] > 110) own[k] = Math.min(255, i + 1); }
    const d = new Float32Array(N); for (let k = 0; k < N; k++) d[k] = own[k] ? 1e6 : 0; const R2 = 1.4142;
    for (let y = 0; y < h; y++) for (let X = 0; X < w; X++) { const k = y * w + X; let v = d[k]; if (!v) continue; if (X) v = Math.min(v, d[k - 1] + 1); if (y) { v = Math.min(v, d[k - w] + 1); if (X) v = Math.min(v, d[k - w - 1] + R2); if (X < w - 1) v = Math.min(v, d[k - w + 1] + R2); } d[k] = v; }
    for (let y = h - 1; y >= 0; y--) for (let X = w - 1; X >= 0; X--) { const k = y * w + X; let v = d[k]; if (!v) continue; if (X < w - 1) v = Math.min(v, d[k + 1] + 1); if (y < h - 1) { v = Math.min(v, d[k + w] + 1); if (X < w - 1) v = Math.min(v, d[k + w + 1] + R2); if (X) v = Math.min(v, d[k + w - 1] + R2); } d[k] = v; }
    const inf = items.map((it) => { const line = it.type === 'line'; const half = line ? shapeOf(it).w / 2 : { sea: 170, lake: 110, pond: 34 }[it.p.type] || 60; const wall = it.p.bank.style === 'wall' && it.p.slope == null; return { tone: W.tone(it.p.depth) * (line ? 1 : 1), reach: wall ? 3 : Math.max(2, half * (0.12 + 1.0 * (1 - it.p.bank.slope))), tint: it.p.tint ? U.hexToRgb(it.p.tint) : null }; });
    let t = new Float32Array(N); for (let k = 0; k < N; k++) if (own[k]) { const f = inf[own[k] - 1]; t[k] = f.tone * prof(d[k] * c, f.reach); }
    for (let pass = 0; pass < 2; pass++) { const q = new Float32Array(t); for (let y = 1; y < h - 1; y++) for (let X = 1; X < w - 1; X++) { const k = y * w + X; if (!own[k]) continue; let s = 0, n = 0; for (const j of [k, k - 1, k + 1, k - w, k + w]) if (own[j]) { s += t[j]; n++; } q[k] = s / n; } t = q; }
    const sh = U.hexToRgb(pal.water), dp = U.hexToRgb(U.shade(pal.waterDeep, -0.12)), rp = U.hexToRgb(th.ripple); x.setTransform(1, 0, 0, 1, 0, 0); const img = x.createImageData(w, h), P = img.data;
    const colAt = (k) => { const f = inf[own[k] - 1]; let q = f.tint ? mixA(f.tint, dp, t[k] * 0.45) : mixA(sh, dp, t[k]); const ft = d[k] * c; for (const [a, r] of [[7, 0.3], [15, 0.2], [26, 0.12]]) { const m = 1 - Math.abs(ft - a) / Math.max(1.6, c * 0.8); if (m > 0) q = mixA(q, rp, m * r); } return q; };
    for (let k = 0; k < N; k++) { let q = null; if (own[k]) q = colAt(k); else { const X = k % w; for (const j of [X ? k - 1 : -1, X < w - 1 ? k + 1 : -1, k - w, k + w]) if (j >= 0 && j < N && own[j]) { q = colAt(j); break; } if (!q) q = sh; } P[k * 4] = q[0]; P[k * 4 + 1] = q[1]; P[k * 4 + 2] = q[2]; P[k * 4 + 3] = 255; }
    x.putImageData(img, 0, 0); FIELD.set(town, { key, c: cv }); return cv;
  }
  let LAYER = null;
  W.drawTown = (ctx, ed, z) => {
    const town = ed.town; if (!town || !ed.layerOn('water')) return; const items = W.townItems(town, ed.stl, ed.world).filter((it) => ed.layerShown(it.type, it.o)); if (!items.length) return; const pal = ed.pal, th = MA.World.theme(ed.world);
    ctx.save(); ctx.globalAlpha *= ed.layerState().layerAlpha.water == null ? 1 : +ed.layerState().layerAlpha.water; ctx.lineJoin = ctx.lineCap = 'round';
    const wallW = (it) => (it.o.kind === 'canal' ? 4.5 : Math.max(2.2, Math.min(4, (it.type === 'line' ? shapeOf(it).w : 40) * 0.12)));
    for (const it of items) { const wall = it.p.bank.style === 'wall'; ctx.fillStyle = ctx.strokeStyle = wall ? U.shade(W.WALLS[it.p.bank.wall][1], -0.45) : pal.bank; paint(ctx, it, wall ? wallW(it) + Math.max(0.6, 0.9 / z) : Math.max(0.75, 1 / z) + 0.4); }
    for (const it of items) if (it.p.bank.style === 'wall') { const col = W.WALLS[it.p.bank.wall][1]; ctx.fillStyle = ctx.strokeStyle = col; paint(ctx, it, wallW(it)); if (z > 0.8) { ctx.save(); ctx.lineCap = 'butt'; ctx.strokeStyle = U.shade(col, -0.28); ctx.setLineDash([0.7, 5]); const s = shapeOf(it); ctx.lineWidth = (it.type === 'line' ? s.w : 0) + wallW(it) * 2; ctx.stroke(s.path); ctx.restore(); } ctx.fillStyle = ctx.strokeStyle = U.shade(col, -0.5); paint(ctx, it, Math.max(0.5, 0.7 / z)); }
    // the water itself: all shapes as one, coloured by the depth picture
    const cw = ctx.canvas.width, ch = ctx.canvas.height; if (!LAYER) LAYER = document.createElement('canvas'); if (LAYER.width !== cw || LAYER.height !== ch) { LAYER.width = cw; LAYER.height = ch; } const x = LAYER.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, cw, ch); x.setTransform(ctx.getTransform()); x.fillStyle = x.strokeStyle = '#000'; x.lineJoin = x.lineCap = 'round'; for (const it of items) paint(x, it, 0);
    x.globalCompositeOperation = 'source-in'; x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; const f = townField(town, items, pal, th); x.drawImage(f, 0, 0, town.W, town.H);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(LAYER, 0, 0); ctx.restore(); ctx.restore();
    townLife(ctx, town);
  };
  W.LC = 24; // feet per painted square in a town
  function townLife(ctx, town) { const wl = town.waterLife; if (!wl) return; for (const layer of ['plants', 'life']) for (const [q, i] of Object.entries(wl[layer] || {})) { const k = W.kindAt(layer, i); if (!k) continue; const [a, b] = q.split(',').map(Number); if (k.big && (a + b * 2) % 3) continue; const x = (a + 0.25 + U.hash2(a, b, 81) * 0.5) * W.LC, y = (b + 0.25 + U.hash2(a, b, 82) * 0.5) * W.LC; ctx.save(); ctx.globalAlpha *= 0.7; MA.icon.draw(ctx, k.icon, x, y, (layer === 'plants' ? 13 : k.big ? 34 : 16) * (0.85 + U.hash2(a, b, 83) * 0.3), layer === 'plants' ? PLANT_INK : '#22303a'); ctx.restore(); } }
  W.townWaterAt = (town, x, y) => { for (let i = (town.lines || []).length - 1; i >= 0; i--) { const l = town.lines[i]; if (W.isTownWater(l) && G.distToPolyline(x, y, l.points, l.closed) <= (l.width || 12) / 2) return { type: 'line', o: l }; } for (let i = (town.polys || []).length - 1; i >= 0; i--) { const p = town.polys[i]; if (p.kind === 'water' && G.pointInPoly(x, y, p.points) && !W.holesOf(p).some((r) => G.pointInPoly(x, y, r))) return { type: 'poly', o: p }; } return null; };
})(window.MA);
