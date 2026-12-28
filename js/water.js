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
    swamp: { name: 'Swamp', icon: 'swamp', depth: 5, slope: 0.35 }, // swamp and marsh water: js/water-wetland.js
    marsh: { name: 'Marshland', icon: 'high-grass', depth: 3, slope: 0.3 },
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
  W.LIFE.push({ key: 'crocodile', name: 'Crocodiles', icon: 'croc-jaws', big: 1 }, { key: 'snake', name: 'Water snakes', icon: 'snake' }); // painted squares hold the place in this list: only ever add at the end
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
      bank: { style: b.style || (type === 'canal' || (autoWall && !(b.rocks > 0 || b.rough > 0)) ? 'wall' : 'natural'), auto: !b.style && !(b.rocks > 0 || b.rough > 0), rocks: U.clamp(+b.rocks || 0, 0, 1), slope: b.slope == null ? def.slope : U.clamp(+b.slope, 0, 1), wall: W.WALLS[b.wall] ? b.wall : 'stone' },
      fishing: r.fishing == null ? type !== 'canal' : r.fishing !== false && r.fishing !== 'none', life: r.life || [], plants: r.plants || [], tint: r.tint || (o.points && o.color && o.color !== '#4f81bd' ? o.color : '') || (W.wetTint ? W.wetTint(world, type) : ''), notes: r.notes || '' };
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
    hid('toJSON', function () { return { v: 1, n: this.n, bodies: this.bodies, mask: pack(this.mask), life: pack(this.life), plants: pack(this.plants), fine: W.finePack ? W.finePack(this) : undefined }; });
    world.water = wt; return wt;
  };
  // the world's water, with its cell arrays ready. First use on an older world finds its seas and lakes
  W.of = (world) => {
    let wt = world.water; const N = world.W * world.H;
    if (!wt || !(wt.mask instanceof Uint16Array) || wt.mask.length !== N) {
      const o = wt || {}; const dec = (v, C) => (typeof v === 'string' ? unpack(v, new C(N)) : new C(N)); const fresh = !wt;
      wt = attach(world, o, dec(o.mask, Uint16Array), dec(o.life, Uint8Array), dec(o.plants, Uint8Array)); if (o.fine && W.fineUnpack) W.fineUnpack(world, o.fine); if (fresh) wt.fresh = 1;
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
    const wetC = (i) => (W.wetAny ? W.wetAny(world, i) : E[i] <= 0 || Tr[i] === LAKE), low = (i) => { if (E[i] <= 0) return true; const b = Tr[i] !== LAKE && W.fineBlock && W.fineBlock(world, i); return !!(b && b.wet && b.sea); };
    const seen = new Uint8Array(N), st = new Int32Array(N); const comps = new Map(), fresh = [];
    for (let i = 0; i < N; i++) if (!wetC(i)) M[i] = 0; else if (M[i] && !wt.bodies[M[i]]) M[i] = 0;
    for (let s = 0; s < N; s++) {
      if (seen[s] || !wetC(s)) continue;
      const id = M[s], cls = low(s); let sp = 0, n = 0, edge = false; const cells = []; const touch = new Map(); st[sp++] = s; seen[s] = 1;
      while (sp) {
        const i = st[--sp], x = i % w, y = (i / w) | 0; n++; cells.push(i); if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge = true;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (!wetC(j)) continue; const same = id ? M[j] === id : !M[j] && low(j) === cls; if (same) { if (!seen[j]) { seen[j] = 1; st[sp++] = j; } } else if (!id && M[j] && low(j) === cls) touch.set(M[j], (touch.get(M[j]) || 0) + 1); }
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
    if (wt.fresh) { delete wt.fresh; nameFromLabels(world); if (W.orient) for (const l of world.lines || []) if (l.kind === 'river' && !l.link && !l.channelOf) W.orient(world, l); }
    if (M.some((v, i) => v !== was[i]) || names !== Object.keys(wt.bodies).join()) W.touch(world); // unchanged maps keep their version, so undo sees no change
  }
  W.sync = (world) => { W.of(world); world.water.stale = true; sync(world); };
  W.markStale = (world) => { if (world.water && world.water.mask instanceof Uint16Array) world.water.stale = true; };
  // an older map's sea and lake labels give their waters a name, the largest label first
  function nameFromLabels(world) { const wt = world.water; for (const l of (world.labels || []).filter((q) => q.style === 'water' && q.text).sort((a, b) => b.size - a.size)) { const x = Math.floor(l.x), y = Math.floor(l.y); if (x < 0 || y < 0 || x >= world.W || y >= world.H) continue; const b = wt.bodies[wt.mask[y * world.W + x]]; if (b && !b.name) b.name = l.text; } }

  // ---------------------------------------------------------------- questions other parts of the app ask
  const cellAt = (world, x, y) => { x = Math.floor(x); y = Math.floor(y); return x < 0 || y < 0 || x >= world.W || y >= world.H ? -1 : y * world.W + x; };
  W.bodyAt = (world, x, y) => { const i = cellAt(world, x, y); if (i < 0) return null; const fi = W.fineAt && W.fineAt(world, x, y); if (fi ? fi.f > 0 : !W.wet(world, i)) return null; const wt = W.of(world); return wt.bodies[W.exact ? W.exact(world, x, y, wt.mask[i], i) : wt.mask[i]] || null; };
  const shoreDist = (world, x, y, max) => { const cx = Math.floor(x), cy = Math.floor(y); let m = max; for (let Y = Math.max(0, cy - max); Y <= Math.min(world.H - 1, cy + max); Y++) for (let X = Math.max(0, cx - max); X <= Math.min(world.W - 1, cx + max); X++) if (!W.wet(world, Y * world.W + X)) { const dx = Math.max(0, Math.abs(x - X - 0.5) - 0.5), dy = Math.max(0, Math.abs(y - Y - 0.5) - 0.5); m = Math.min(m, Math.hypot(dx, dy)); } return m; };
  W.riverWidth = (ln) => MA.WORLD_LINES.river.width * (ln.width || 1);
  const riverShare = (ln, t) => { const tp = ln.taper == null ? 0.25 : U.clamp(+ln.taper, 0.05, 1); const s = (tp + (1 - tp) * t) * (W.growth ? W.growth(ln, t) : 1); return W.atLeast ? Math.max(s, W.atLeast(ln, t)) : s; };
  // the drawn width at t, as a share of the full width: a river also opens out where it meets the sea or a lake
  W.riverWide = (ln, t) => riverShare(ln, t) * (W.flare ? W.flare(ln, t) : 1) * (W.unevenAt ? W.unevenAt(ln, t) : 1);
  W.riverShare = riverShare;
  // the river under a point: { line, t (0 source .. 1 mouth), d (distance from the middle), hw (half width) }
  W.riverAt = (world, x, y, pad) => { let best = null; for (const ln of world.lines || []) { if (ln.kind !== 'river' || !ln.points || ln.points.length < 2) continue; const g = geom(ln, 0); const wd = W.riverWidth(ln); if (x < g.x0 - wd - (pad || 0) || y < g.y0 - wd - (pad || 0) || x > g.x1 + wd + (pad || 0) || y > g.y1 + wd + (pad || 0)) continue;
    let own = null; for (let i = 1; i < g.P.length; i++) { const a = g.P[i - 1], b = g.P[i]; const d = g.K ? g.off(x, y, i, wd * 2 + (pad || 0)) : G.distToSeg(x, y, a[0], a[1], b[0], b[1]); if (d > wd * 6 + (pad || 0)) continue; const t = g.cum[i] / g.L; const hw = wd * W.riverWide(ln, t) / 2; if (d <= hw + (pad || 0) && (!own || d - hw < own.d - own.hw)) own = { line: ln, t, d, hw, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, i }; }
    if (own && !pad && own.hw > wd * 0.6) { const n = g.P.length; const past = (e, f) => (x - e[0]) * (e[0] - f[0]) + (y - e[1]) * (e[1] - f[1]) > 0; if ((g.L - g.cum[own.i] < own.hw && past(g.P[n - 1], g.P[Math.max(0, n - 4)])) || (g.cum[own.i] < own.hw && past(g.P[0], g.P[Math.min(n - 1, 3)]))) own = null; } // a wide mouth ends where it is drawn to, not in a circle beyond it
    if (own && (!best || own.d - own.hw < best.d - best.hw)) best = own; } return best; };
  const nearRiver = (world, i) => !!W.riverAt(world, i % world.W + 0.5, ((i / world.W) | 0) + 0.5, 0.75);
  // water depth in feet at a point on the world map; 0 on dry land
  W.depthAt = (world, x, y) => {
    const i = cellAt(world, x, y); if (i < 0) return 0; let ft = 0;
    if (W.wetAny ? W.wetAny(world, i) : W.wet(world, i)) { const b = W.bodyAt(world, x, y); if (b) { const p = W.props(b, world); if (world.elev[i] <= 0 && p.type === 'sea' && p.slope == null && p.bank.style !== 'wall') ft = p.depth * U.clamp(-world.elev[i] / 55, 0.02, 1); else { const r = bodyReach(p); ft = p.depth * Math.max(0.05, prof(shoreDist(world, x, y, Math.ceil(r) + 1), r)); } } }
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
    const dfSea = mk(W.props({ type: 'sea' }, w)), dfLake = mk(W.props({ type: 'lake' }, w)); const lc = w.settings.colors && w.settings.colors.lake; if (lc) { dfLake.tint = U.hexToRgb(lc); for (const f of info) if (f && f.body.type === 'lake' && !f.tint) f.tint = dfLake.tint; } this.wTints = info.some((f) => f && f.tint);
    const x0 = rx0 === undefined ? 0 : Math.max(0, Math.floor(rx0) - 10), y0 = ry0 === undefined ? 0 : Math.max(0, Math.floor(ry0) - 10), x1 = rx1 === undefined ? Wd : Math.min(Wd, Math.ceil(rx1) + 10), y1 = ry1 === undefined ? H : Math.min(H, Math.ceil(ry1) + 10);
    for (let y = y0; y < y1; y++) for (let x = x0, i = y * Wd + x0; x < x1; x++, i++) { const d = D0[i]; if (d === 0) { this.wt[i] = 0; continue; } const f = (M && info[M[i]]) || (E[i] <= 0 ? dfSea : dfLake); this.wt[i] = f.painted && E[i] <= 0 ? U.clamp(-E[i] / 55, 0, 1) * f.tone : f.tone * prof(d - 0.4, f.reach); }
  };

  // ---------------------------------------------------------------- world map: rivers
  // a river's middle line with its gentle meander, cached until the line changes
  const GEOM = new WeakMap();
  // points close enough together that bends and meanders come out round
  const finer = (P, step) => { const out = [P[0].slice()]; for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], k = Math.min(400, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let q = 1; q <= k; q++) out.push([a[0] + (b[0] - a[0]) * q / k, a[1] + (b[1] - a[1]) * q / k]); } return out.length > 1 ? out : P.map((p) => p.slice()); };
  // a bend tighter than the river is wide would leave a hard corner on its outer bank, so the course is eased there. The ends
  // never move, nor does anything near the settlements a linked river must meet exactly
  const roundBends = (P, wd, linked) => {
    const n = P.length; if (n < 7) return P; const step = 0.2, k = Math.max(2, Math.round(wd * 0.55 / step)), w = new Float32Array(n), cum = [0]; let any = false; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const L = cum[n - 1];
    for (let i = 2; i < n - 2; i++) { const a = P[Math.max(0, i - k)], b = P[i], c = P[Math.min(n - 1, i + k)]; const t = Math.abs(U.angDiff ? U.angDiff(Math.atan2(b[1] - a[1], b[0] - a[0]), Math.atan2(c[1] - b[1], c[0] - b[0])) : Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]))); if (t < 0.85) continue; any = true; const v = Math.min(1, (t - 0.85) / 0.5), r = Math.max(4, k * 3); for (let j = Math.max(1, i - r); j <= Math.min(n - 2, i + r); j++) w[j] = Math.max(w[j], v * (1 - Math.abs(j - i) / (r + 1))); }
    if (!any) return P; const hold = linked ? 3.2 : 0; for (let i = 0; i < n; i++) w[i] = Math.min(1, w[i] * 1.6) * U.clamp((Math.min(cum[i], L - cum[i]) - hold) / 0.8, 0, 1); let A = P.map((p) => p.slice()); const times = Math.min(160, Math.round(Math.pow(wd * 0.6 / step, 2) * 2) + 8);
    for (let q = 0; q < times; q++) { const B = A.map((p) => p.slice()); for (let i = 1; i < n - 1; i++) if (w[i] > 0) for (const d of [0, 1]) B[i][d] = A[i][d] + ((A[i - 1][d] + A[i + 1][d]) / 2 - A[i][d]) * w[i]; A = B; } return A;
  };
  function geom(ln, seedless) {
    const now = W.holding, was = now ? GEOM.get(ln) : null; if (was && was.held === now) return was; // checked already while this picture is being drawn (W.still)
    const pts0 = ln.points; let sum = pts0.length; for (let i = 0; i < pts0.length; i++) sum = sum * 1.0000001 + pts0[i][0] * (i + 1) + pts0[i][1] * (i + 1.7); const wd = W.riverWidth(ln); const key = sum + '|' + wd + '|' + (ln.meander === false || !!ln.channelOf || !!ln.link); const c = GEOM.get(ln); if (c && c.key === key) { c.held = now; return c; }
    const pts = roundBends(finer(D.smoothPts(pts0), 0.22), wd, !!ln.link), n = pts.length; const seed = U.hash2(pts0.length, Math.round(pts0[0][0] * 7), 5) * 6.28, amp = ln.meander === false || ln.channelOf || ln.link ? 0 : Math.min(0.22, wd * 0.45); // links that must meet a town or a gate exactly keep the plain curve
    const cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); const L = cum[n - 1] || 1; const P = [], Nn = []; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < n; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; let dx = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l; Nn.push([-dy, dx]); const fade = U.clamp(Math.min(cum[i], L - cum[i]) / 1.5, 0, 1); const wob = (Math.sin(cum[i] * 1.9 + seed) * 0.6 + Math.sin(cum[i] * 4.3 + seed * 2.1) * 0.4) * amp * fade; const p = [pts[i][0] - dy * wob, pts[i][1] + dx * wob]; P.push(p); if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
    const g = { key, P, N: Nn, cum, L, x0, y0, x1, y1, held: now }; GEOM.set(ln, g); return g;
  }
  W.riverPath = (ln) => geom(ln).P;
  W.geom = (ln) => geom(ln); W.measure = (g) => measure(g); W.freshGeom = (ln) => GEOM.delete(ln);
  const measure = (g) => { const P = g.P, n = P.length; g.cum = [0]; g.N = []; g.x0 = g.y0 = 1e9; g.x1 = g.y1 = -1e9; for (let i = 0; i < n; i++) { if (i) g.cum.push(g.cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const p = P[Math.max(0, i - 1)], q = P[Math.min(n - 1, i + 1)], m = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; g.N.push([-(q[1] - p[1]) / m, (q[0] - p[0]) / m]); g.x0 = Math.min(g.x0, P[i][0]); g.x1 = Math.max(g.x1, P[i][0]); g.y0 = Math.min(g.y0, P[i][1]); g.y1 = Math.max(g.y1, P[i][1]); } g.L = g.cum[n - 1] || 1; g.edge = g.runs = null; };
  // lead a river that stops just short of other water right into it, by bending its last stretch (or its first)
  W.reachTo = (ln, x, y, start) => {
    const g = geom(ln), P = g.P, n = P.length, a = P[start ? 0 : n - 1]; const dx = x - a[0], dy = y - a[1], l = Math.hypot(dx, dy); if (l < 0.005) return; const run = Math.min(g.L * 0.6, 1.5 + l * 3); for (let i = 0; i < n; i++) { const t = 1 - (start ? g.cum[i] : g.L - g.cum[i]) / run; if (t <= 0) continue; const f = t * t * (3 - 2 * t); P[i][0] += dx * f; P[i][1] += dy * f; }
    measure(g);
  };
  // carry a river that stops at the water's edge a little way out into it
  W.runOut = (ln, wet, start) => {
    const g = geom(ln), P = start ? g.P.slice().reverse() : g.P; let n = P.length, k = n - 1; while (k > 0 && wet(P[k][0], P[k][1])) k--; let out = 0; for (let i = k + 1; i < n; i++) out += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (out >= 1.5) return; const a = P[Math.max(0, n - 6)], b = P[n - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l; let added = 0; for (let d = 0.2; out + d <= 1.6; d += 0.2) { const p = [b[0] + ux * d, b[1] + uy * d]; if (!wet(p[0], p[1])) break; P.push(p); added++; } if (!added) return; if (start) g.P = P.reverse(); measure(g);
  };
  // the stretches of a river that run over land, by the painted shoreline. Where it meets a sea, a lake or any painted water,
  // its own water carries on a little way and fades into the other, so the two read as one
  const runs = (world, g, ln, wd) => {
    const n = g.P.length, S = W.shoreOf ? W.shoreOf(world) : null, key = (world.water && world.water.ver) + ':' + wd; if (g.runs && g.runs.key === key) return g.runs; const wet = (x, y) => { if (S) return x > 0 && y > 0 && x < world.W && y < world.H && S.wet0(x, y); const c = cellAt(world, x, y); return c >= 0 && W.wet(world, c); };
    const mid = new Uint8Array(n), open = new Uint8Array(n); for (let i = 0; i < n; i++) { const p = g.P[i], q = g.N[i], h = wd * riverShare(ln, g.cum[i] / g.L) / 2; mid[i] = wet(p[0], p[1]) ? 1 : 0; if (mid[i]) { open[i] = 1; for (const k of [-1, -0.5, 0.5, 1]) if (!wet(p[0] + q[0] * h * k, p[1] + q[1] * h * k)) { open[i] = 0; break; } } }
    const R = []; for (let i = 0; i < n; i++) { if (open[i]) continue; let e = i; while (e + 1 < n && !open[e + 1]) e++; const last = R[R.length - 1]; if (last && g.cum[i] - g.cum[last[1]] < 0.3) last[1] = e; else R.push([i, e]); i = e; }
    const out = R.map(([x, y], k) => { let a = x, b = y; while (a < y && mid[a]) a++; while (b > x && mid[b]) b--; if (a > b) { a = x; b = y; } const lo = k ? (R[k - 1][1] + x) >> 1 : 0, hi = k < R.length - 1 ? (y + R[k + 1][0]) >> 1 : n - 1; let a2 = a, b2 = b; while (a2 > lo && g.cum[a] - g.cum[a2] < 1.5) a2--; while (b2 < hi && g.cum[b2] - g.cum[b] < 1.5) b2++; return { a, b, a2, b2, inlet: a2 < a, mouth: b2 > b }; }); out.key = key; return (g.runs = out);
  };
  W.runs = runs;
  // which points of each bank stand on land: the bank line stops where the open water begins
  const edges = (world, g, s, hw, ln) => { const v = (world.water && world.water.ver) + ':' + (W.mouths ? W.mouths(world).key.length + W.mouths(world).list.map((z) => (z.ln === ln ? z.sig : '')).join('') : '') + ':' + s.a + ':' + s.b + ':' + hw(s.b).toFixed(3) + ':' + hw(s.a).toFixed(3); const E = g.edge || (g.edge = new Map()); if (E.has(v)) return E.get(v); if (E.size > 40) E.clear(); const S = W.shoreOf ? W.shoreOf(world) : null; const n = g.P.length, on = [new Uint8Array(n), new Uint8Array(n)]; const inWater = (x, y) => { if (S.wet0(x, y)) return true; const o = W.mouthAt && W.mouthAt(world, x, y); return !!o && o.f < -0.035; }; for (let i = s.a2; i <= s.b2; i++) { const p = g.P[i], q = g.N[i], h = hw(i); on[0][i] = S && inWater(p[0] + q[0] * h, p[1] + q[1] * h) ? 0 : 1; on[1][i] = S && inWater(p[0] - q[0] * h, p[1] - q[1] * h) ? 0 : 1; } 
    // in a mouth the map itself paints the water and its shore: the bank line hands over where the shore leaves the river's side
    if (S && W.mouthOfRun) for (const dir of [1, -1]) { const e = dir > 0 ? s.b : s.a, z = W.mouthOfRun(world, ln, g.cum[e], dir); if (!z) continue; for (const k of [0, 1]) { const sg = k ? -1 : 1; let off = false; for (let i = dir > 0 ? s.a2 : s.b2; dir > 0 ? i <= s.b2 : i >= s.a2; i += dir) { const d = (g.cum[e] - g.cum[i]) * dir; if (d > z.LZ * 0.9) continue; if (d < z.LZ * 0.7) off = true; if (!off) { const p = g.P[i], q = g.N[i], h = hw(i) * sg, o = W.mouthAt(world, p[0] + q[0] * h, p[1] + q[1] * h); off = d <= 0 || S.wet0(p[0] + q[0] * h, p[1] + q[1] * h) || (o && o.f < -0.035); } if (off) on[k][i] = 0; } } }
    // a crumb of bank left over between the river and the mouth is no bank
    if (s.mouth || s.inlet) for (const k of [0, 1]) for (let i = s.a2; i <= s.b2; i++) { if (!on[k][i]) continue; let j = i; while (j < s.b2 && on[k][j + 1]) j++; if (g.cum[j] - g.cum[i] < 0.6 && ((s.mouth && g.cum[s.b] - g.cum[i] < 4) || (s.inlet && g.cum[j] - g.cum[s.a] < 4))) for (let q = i; q <= j; q++) on[k][q] = 0; i = j; }
    // where a bank lies out in open water the sea is already there: draw only to just past the last bit of shore, so no patch of river colour sits in the sea
    const lim = [new Float32Array(n).fill(1e9), new Float32Array(n).fill(1e9)]; if (S) for (const k of [0, 1]) { const sg = k ? -1 : 1, raw = new Float32Array(n).fill(1e9); for (let i = s.a2; i <= s.b2; i++) { if (on[k][i]) continue; const p = g.P[i], q = g.N[i], h = hw(i); let d = h; while (d > 0 && S.wet(p[0] + q[0] * d * sg, p[1] + q[1] * d * sg)) d -= 0.08; raw[i] = Math.min(h, Math.max(0, d) + 0.22); } for (let i = s.a2; i <= s.b2; i++) { if (raw[i] > 1e8) continue; let m = 0, c = 0; for (let j = Math.max(s.a2, i - 3); j <= Math.min(s.b2, i + 3); j++) { m += Math.min(raw[j], hw(j)); c++; } lim[k][i] = Math.max(raw[i], m / c); } }
    const out = { on, lim }; E.set(v, out); return out; };
  const ribbon = (ctx, g, i0, i1, half) => { if (i1 <= i0) return; ctx.beginPath(); for (let i = i0; i <= i1; i++) { const h = half(i, 0), p = g.P[i], q = g.N[i]; i > i0 ? ctx.lineTo(p[0] + q[0] * h, p[1] + q[1] * h) : ctx.moveTo(p[0] + q[0] * h, p[1] + q[1] * h); } for (let i = i1; i >= i0; i--) { const h = half(i, 1), p = g.P[i], q = g.N[i]; ctx.lineTo(p[0] - q[0] * h, p[1] - q[1] * h); } ctx.closePath(); ctx.fill(); };
  const cssRgb = (c) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
  const mixA = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  // an end that runs into another river is rounded, so no corner shows past its far bank
  const endCap = (r, i) => { const m = W.meets && W.meets(r.ln); if (!m) return 1; let k = 1; const h = Math.max(0.05, r.hw(i)); if (m.end) k = Math.min(k, (r.g.L - r.g.cum[i]) / h); if (m.start) k = Math.min(k, r.g.cum[i] / h); return k >= 1 ? 1 : Math.sqrt(Math.max(0.02, 1 - (1 - k) * (1 - k))); };
  // all rivers in one go: every bank first, then every layer of water, so rivers join each other and the sea without a seam
  W.drawRivers = (ctx, ed, th, z, exporting) => {
    const world = ed.world; if (W.flows) W.flows(world); if (W.freshMouths && W.flows && !exporting) W.freshMouths(ed); const sh = U.hexToRgb(th.shallow), dp = U.hexToRgb(th.deep), rv = U.hexToRgb(th.river); const custom = world.settings.colors && world.settings.colors.river; const minW = 1.1 / z; const SW = W.wetRgb(world, 'swamp', th), MR = W.wetRgb(world, 'marsh', th), ICE = MA.Seasons ? MA.Seasons.iceRgb(th) : [219, 232, 238]; const list = []; const vb = exporting ? null : ed.view.cullBox(20 / z);
    const into = (z) => { const b = world.water.bodies[z.id]; return MA.Seasons && MA.Seasons.bodyFrozen(world, z.id) ? MA.Seasons.iceRgb(th) : b && W.props(b, world).tint ? U.hexToRgb(W.props(b, world).tint) : sh; }; // the colour the shallows have where the river comes in
    // on its last stretch a river slowly takes the colour of the water it runs into: how much (k) and which colour (to) at every point
    const nearSea = (ln, g, RN) => { if (!W.mouthOfRun) return null; let v = null; for (const s of RN) for (const [has, e, dir] of [[s.mouth, s.b, 1], [s.inlet, s.a, -1]]) { const m = has && W.mouthOfRun(world, ln, g.cum[e], dir); if (!m) continue; const to = into(m), a = m.LZ * 0.85, b = a + 1.6 + m.h * 6; if (!v) v = { k: new Float32Array(g.P.length), to: [] }; for (let i = e; i >= s.a && i <= s.b; i -= dir) { const d = (g.cum[e] - g.cum[i]) * dir; if (d > b) break; const t = U.clamp((b - d) / (b - a), 0, 1), k = t * t * (3 - 2 * t) * 0.6; if (k > v.k[i]) { v.k[i] = k; v.to[i] = to; } } } return v; };
    for (const ln of world.lines) { if (ln.kind !== 'river' || !ln.points || ln.points.length < 2 || !ed.lineVisible(ln) || !ed.layerShown('line', ln)) continue; const g = geom(ln), wd = W.riverWidth(ln); if (vb && (g.x1 + wd < vb.x0 || g.x0 - wd > vb.x1 || g.y1 + wd < vb.y0 || g.y0 - wd > vb.y1)) continue; const RN = W.openRuns ? W.openRuns(world, ln, runs(world, g, ln, wd)) : runs(world, g, ln, wd); if (!RN.length) continue; const p = W.props(ln, world);
      const hw = (i) => Math.max(minW, wd * W.riverWide(ln, g.cum[i] / g.L)) / 2;
      const tone = W.tone(p.depth); const c0 = ln.color ? U.hexToRgb(ln.color) : p.tint ? U.hexToRgb(p.tint) : custom ? U.hexToRgb(custom) : null; const thin = U.clamp(1 - (wd * z - 3) / 9, 0, 1); // hairline rivers get a stronger blue so they can still be read
      const plain = (t) => { let c = mixA(sh, dp, t * tone); if (c0) c = mixA(c0, dp, t * tone * 0.5); else c = mixA(c, rv, thin * 0.8); return c; };
      // the look may change along the way: swamp, marsh, ice (js/water-wetland.js). col(t, i) is the colour at point i of the river, in small steps so that equal stretches are painted in one go
      const tn = W.stretches(world, ln), ST = 64, near = nearSea(ln, g, RN), vary = tn.any || !!near, at = (A, i) => Math.round(A[i] * ST), step = vary ? (i) => ((tn.any ? (at(tn.swamp, i) * 65 + at(tn.marsh, i)) * 65 + at(tn.ice, i) : 0) * 65 + (near ? at(near.k, i) : 0)) : () => 0;
      const col = (t, i) => { let c = plain(t); if (!vary || i == null) return cssRgb(c); if (tn.any) c = W.toned(c, { swamp: at(tn.swamp, i) / ST, marsh: at(tn.marsh, i) / ST, ice: at(tn.ice, i) / ST }, mixA(SW, dp, t * tone * 0.7), mixA(MR, dp, t * tone * 0.45), mixA(ICE, dp, t * 0.1)); return cssRgb(near && near.k[i] ? mixA(c, near.to[i], at(near.k, i) / ST) : c); };
      for (const s of RN) if (W.mouths && s.mouth && s.inlet && g.cum[s.b] - g.cum[s.a] < 0.25) continue; /* a speck of land in the water */ else list.push({ ln, g, s, zm: W.mouthOfRun && s.mouth ? W.mouthOfRun(world, ln, g.cum[s.b], 1) : null, zi: W.mouthOfRun && s.inlet ? W.mouthOfRun(world, ln, g.cum[s.a], -1) : null, p, wd, hw, col, step, tone: tn, vary, iced: (i) => tn.any && tn.ice[i] > 0.5, px: wd * z, sel: !exporting && ed.sel && ed.sel.id === ln.id && s === RN[0] }); }
    if (!list.length) return; let shade = null; const vg = th.vignette !== undefined ? th.vignette : world.settings.theme === 'parchment' ? 'rgba(90,60,20,0.28)' : null; if (vg && ed.layers.terrain && ed.layers.symbols && ed.renderer.sheet) { const cx = world.W / 2, cy = world.H / 2, r0 = Math.min(world.W, world.H) * 0.35, r1 = Math.max(world.W, world.H) * 0.75, n = vg.match(/[\d.]+/g).map(Number); const fill = ctx.createRadialGradient(cx, cy, r0, cx, cy, r1); fill.addColorStop(0, 'rgba(0,0,0,0)'); fill.addColorStop(1, vg); shade = { fill, on: (c, p) => { const t = U.clamp((Math.hypot(p[0] - cx, p[1] - cy) - r0) / (r1 - r0), 0, 1); return mixA(c, [n[0] * t, n[1] * t, n[2] * t], n[3] * t); } }; }
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; const each = (fn) => { for (const r of list) ed.withAlpha(ctx, 'line', r.ln, () => fn(r)); };
    // a stretch of water in the colours it has along the way
    // (a changing one runs from the colour at one point to that at the next, and a little on, so no stripes show)
    const flow = (r, t, i0, i1, half) => { if (!r.vary) { ctx.fillStyle = r.col(t); ribbon(ctx, r.g, i0, i1, half); return; } for (let i = i0; i < i1;) { const k = r.step(i); let j = i + 1; if (r.step(j) === k) { while (j < i1 && r.step(j + 1) === k) j++; ctx.fillStyle = r.col(t, i); } else { const p = r.g.P[i], q = r.g.P[j], f = ctx.createLinearGradient(p[0], p[1], q[0], q[1]); f.addColorStop(0, r.col(t, i)); f.addColorStop(1, r.col(t, j)); ctx.fillStyle = f; } ribbon(ctx, r.g, i, Math.min(i1, j + 1), half); i = j; } };
    each((r) => { if (!r.sel) return; ctx.fillStyle = 'rgba(212,160,23,0.6)'; for (const q of list) if (q.ln === r.ln) { const S = W.shoreOf ? W.shoreOf(world) : null, g = q.g; ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 5 / z; for (const sg of [-1, 1]) { let pen = false; ctx.beginPath(); for (let i = q.s.a; i <= q.s.b; i++) { const h = (q.hw(i) * endCap(q, i) + 2.5 / z) * sg, x = g.P[i][0] + g.N[i][0] * h, y = g.P[i][1] + g.N[i][1] * h; if (S && S.wet(x, y) && (q.zm || q.zi)) { pen = false; continue; } pen ? ctx.lineTo(x, y) : ctx.moveTo(x, y); pen = true; } ctx.stroke(); } } }); // along both edges, never out over the sea
    // a bank line on each side, on land only
    const bank = (r, off, w, col) => { const E = edges(world, r.g, r.s, r.hw, r.ln); ctx.strokeStyle = col; ctx.lineWidth = w; for (const k of [0, 1]) { const sg = k ? -1 : 1; let pen = false; ctx.beginPath(); for (let i = r.s.a2; i <= r.s.b2; i++) { if (!E.on[k][i]) { pen = false; continue; } const h = (r.hw(i) * endCap(r, i) + off) * sg, p = r.g.P[i], q = r.g.N[i]; pen ? ctx.lineTo(p[0] + q[0] * h, p[1] + q[1] * h) : ctx.moveTo(p[0] + q[0] * h, p[1] + q[1] * h); pen = true; } ctx.stroke(); } };
    const inkW = (r) => Math.max(0.3 / z, Math.min(r.wd * 0.1, 2.6 / z)), wallW = (r) => (r.p.bank.style === 'wall' ? Math.max(1.6 / z, r.wd * 0.2) : 0);
    each((r) => { const x = inkW(r) + wallW(r); bank(r, x / 2 - inkW(r) * 0.5, x + inkW(r), th.ink); });
    const JN = W.joints ? W.joints(world, list, vb) : []; for (const j of JN) j.i = j.r.tone.any ? W.nearestOn(j.r.g, j.x, j.y) : 0, ed.withAlpha(ctx, 'line', j.r.ln, () => { ctx.strokeStyle = th.ink; ctx.lineWidth = 2 * (inkW(j.r) + wallW(j.r)); ctx.stroke(j.bank); }); // the rounded corners where two rivers meet
    each((r) => { const w = wallW(r); if (!w) return; bank(r, w / 2, w, W.WALLS[r.p.bank.wall][1]); if (r.px > 10) bank(r, 0, r.wd * 0.08, th.ink); }); for (const j of JN) { const w = wallW(j.r); if (!w) continue; ed.withAlpha(ctx, 'line', j.r.ln, () => { ctx.strokeStyle = W.WALLS[j.r.p.bank.wall][1]; ctx.lineWidth = 2 * w; ctx.stroke(j.bank); if (j.r.px > 10) { ctx.strokeStyle = th.ink; ctx.lineWidth = j.r.wd * 0.08; ctx.stroke(j.bank); } }); }
    const reach = (r) => (r.p.bank.style === 'wall' && r.p.slope == null ? 0.12 : 0.15 + 0.85 * (1 - r.p.bank.slope));
    const rgbHex = (c) => '#' + c.match(/\d+/g).slice(0, 3).map((v) => (+v).toString(16).padStart(2, '0')).join(''); 
    const fade = (r, i, j, c, to) => { const p = r.g.P[i], q = r.g.P[j]; const f = ctx.createLinearGradient(p[0], p[1], q[0], q[1]); if (to) { for (let k = 0; k <= 6; k++) { let m = mixA(U.hexToRgb(rgbHex(c)), to, Math.min(1, k / 3)); if (shade) m = shade.on(m, [p[0] + (q[0] - p[0]) * k / 6, p[1] + (q[1] - p[1]) * k / 6]); f.addColorStop(k / 6, `rgba(${m[0] | 0},${m[1] | 0},${m[2] | 0},${k < 2 ? 1 : 1 - (k - 1) / 5})`); } return f; } f.addColorStop(0, c); f.addColorStop(0.2, c); f.addColorStop(1, c.replace('rgb(', 'rgba(').replace(')', ',0)')); return f; };
    for (let b = 0; b < 5; b++) { each((r) => { const bands = r.px < 4 ? 1 : r.px < 12 ? 3 : 5; if (b >= bands) return; const f = b / Math.max(1, bands - 1); const k = 1 - f * reach(r) * 0.92, t = bands === 1 ? 0.6 : f, g = r.g, s = r.s, E = edges(world, g, s, r.hw, r.ln), half = (i, sd) => Math.min(r.hw(i), E.lim[sd][i]) * k * endCap(r, i);
      if (r.zm || r.zi) { // the river's own water thins out over the painted mouth, well before the shore
        const back = (z, e, dir, f) => { const L = z.LZ * f; let i = e; while (i - dir >= s.a && i - dir <= s.b && (g.cum[e] - g.cum[i]) * dir < L) i -= dir; return i; }; let a = r.zi ? back(r.zi, s.a, -1, 0.85) : s.a, b2 = r.zm ? back(r.zm, s.b, 1, 0.85) : s.b; if (a > b2) a = b2 = (a + b2) >> 1; const ea = r.zi ? Math.min(a, back(r.zi, s.a, -1, 0.1)) : a, eb = r.zm ? Math.max(b2, back(r.zm, s.b, 1, 0.1)) : b2; const full = (i) => (b ? Math.min(r.hw(i), Math.max(minW, r.wd * riverShare(r.ln, g.cum[i] / g.L)) * 0.55) : r.hw(i)) * k * endCap(r, i); // the deep channel keeps the river's own width where the mouth opens out
        flow(r, t, a, b2, full); if (r.zm) { ctx.fillStyle = fade(r, b2, eb, r.col(t, b2), into(r.zm)); ribbon(ctx, g, b2, eb, full); } else if (s.mouth) { ctx.fillStyle = fade(r, s.b, s.b2, r.col(t, s.b)); ribbon(ctx, g, s.b, s.b2, half); } if (r.zi) { ctx.fillStyle = fade(r, a, ea, r.col(t, a), into(r.zi)); ribbon(ctx, g, ea, a, full); } else if (s.inlet) { ctx.fillStyle = fade(r, s.a, s.a2, r.col(t, s.a)); ribbon(ctx, g, s.a2, s.a, half); } return; }
      flow(r, t, s.a, s.b, half); if (s.mouth) { ctx.fillStyle = fade(r, s.b, s.b2, r.col(t, s.b)); ribbon(ctx, g, s.b, s.b2, half); } if (s.inlet) { ctx.fillStyle = fade(r, s.a, s.a2, r.col(t, s.a)); ribbon(ctx, g, s.a2, s.a, half); } });
      for (const j of JN) { const n = j.r.px < 4 ? 1 : j.r.px < 12 ? 3 : 5; if (b < n) ed.withAlpha(ctx, 'line', j.r.ln, () => { const q = b / Math.max(1, n - 1); ctx.fillStyle = j.r.col(n === 1 ? 0.6 : q, j.i); ctx.fill(j.fill(1 - q * reach(j.r) * 0.92)); }); } }
    // a style that darkens towards the edge of the map has already darkened the ground and the sea: rivers follow
    if (shade) { const P = new Path2D(); for (const r of list) { const g = r.g, s = r.s; let a = s.a, b = s.b; if (r.zi) while (a < b && g.cum[a] - g.cum[s.a] < r.zi.LZ * 0.85) a++; if (r.zm) while (b > a && g.cum[s.b] - g.cum[b] < r.zm.LZ * 0.85) b--; if (b <= a) continue; for (let i = a; i <= b; i++) { const h = r.hw(i) * endCap(r, i), p = g.P[i], q = g.N[i]; i > a ? P.lineTo(p[0] + q[0] * h, p[1] + q[1] * h) : P.moveTo(p[0] + q[0] * h, p[1] + q[1] * h); } for (let i = b; i >= a; i--) { const h = r.hw(i) * endCap(r, i), p = g.P[i], q = g.N[i]; P.lineTo(p[0] - q[0] * h, p[1] - q[1] * h); } P.closePath(); } ed.withAlpha(ctx, 'line', list[0].ln, () => { ctx.fillStyle = shade.fill; ctx.fill(P); for (const j of JN) ctx.fill(j.fill(1)); }); }
    // the same ripple line the sea has, just inside both banks; it stops where rivers meet and where the open water begins
    each((r) => { if (r.px < 16) return; const mine = JN.filter((j) => j.has(r.ln)); ctx.strokeStyle = U.rgba(th.ripple, 0.5); ctx.lineWidth = Math.min(1.4 / z, r.wd * 0.04); const n0 = r.s.inlet ? r.g.cum[r.s.a] + (r.zi ? r.zi.LZ * 0.7 : 0.6) : -1, n1 = r.s.mouth ? r.g.cum[r.s.b] - (r.zm ? r.zm.LZ * 0.7 : 0.9) : 1e9; const al = ctx.globalAlpha, light = (i) => Math.ceil(U.clamp(Math.min(r.g.cum[i] - n0, n1 - r.g.cum[i]) / 1.4, 0, 1) * 6); // it dies away towards the open water
      for (const sgn of [-1, 1]) { let pen = false, lt = 6; ctx.globalAlpha = al; ctx.beginPath(); for (let i = r.s.a; i <= r.s.b; i++) { const li = r.s.inlet || r.s.mouth ? light(i) : 6; if (li !== lt) { ctx.globalAlpha = al * lt / 6; ctx.stroke(); ctx.beginPath(); lt = li; if (pen && i) { const h = r.hw(i - 1) * 0.74 * sgn, p = r.g.P[i - 1], q = r.g.N[i - 1]; ctx.moveTo(p[0] + q[0] * h, p[1] + q[1] * h); } } const h = r.hw(i) * 0.74 * sgn, p = r.g.P[i], q = r.g.N[i], x = p[0] + q[0] * h, y = p[1] + q[1] * h; if (r.g.cum[i] < n0 || r.g.cum[i] > n1 || r.iced(i) || mine.some((j) => j.inside(r.ln, x, y))) { pen = false; continue; } pen ? ctx.lineTo(x, y) : ctx.moveTo(x, y); pen = true; } ctx.globalAlpha = al * lt / 6; ctx.stroke(); } ctx.globalAlpha = al; });
    for (const j of JN) if (j.r.px >= 16 && !j.r.iced(j.i)) ed.withAlpha(ctx, 'line', j.r.ln, () => { ctx.strokeStyle = U.rgba(th.ripple, 0.5); ctx.lineWidth = Math.min(1.4 / z, j.r.wd * 0.04); ctx.stroke(j.ripple); });
    // cracks in the ice of a frozen river, once it is wide enough on screen to show them
    each((r) => { if (r.px < 9 || !r.tone.any) return; const g = r.g; ctx.strokeStyle = U.rgba(th.ripple, 0.38); ctx.lineWidth = Math.min(1.2 / z, r.wd * 0.05); ctx.beginPath(); let next = 0.4; for (let i = r.s.a; i <= r.s.b; i++) { if (g.cum[i] < next || !r.iced(i) || (r.zm && r.zm.at - g.cum[i] < r.zm.LZ + 1) || (r.zi && g.cum[i] - r.zi.at < r.zi.LZ)) continue; const k = U.hash2(i, Math.round(g.L * 10), 31), e = Math.min(r.s.b, i + 2 + Math.floor(k * 4)); next = g.cum[i] + 0.7 + k * 1.6; const a = (k - 0.5) * 1.5, b = (U.hash2(i, 7, 32) - 0.5) * 1.5, p = g.P[i], q = g.N[i], u = g.P[e], v = g.N[e]; ctx.moveTo(p[0] + q[0] * r.hw(i) * a, p[1] + q[1] * r.hw(i) * a); ctx.lineTo((p[0] + u[0]) / 2 + q[0] * r.hw(i) * b * 0.4, (p[1] + u[1]) / 2 + q[1] * r.hw(i) * b * 0.4); ctx.lineTo(u[0] + v[0] * r.hw(e) * b, u[1] + v[1] * r.hw(e) * b); } ctx.stroke(); });
    if (world.settings.layers.waterLife !== false) each((r) => W.riverGrass(ctx, world, r, th, z));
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
    for (const layer of ['plants', 'life']) W.lifeSpots(world, layer, cx0 - 6, cy0 - 6, cx1 + 6, cy1 + 6, (k, x, y, i, r) => { if (!W.wet(world, i) || (MA.Seasons && MA.Seasons.waterFrozen(world, x, y))) return; ctx.globalAlpha = layer === 'plants' ? 0.62 : 0.72; MA.icon.draw(ctx, k.icon, x, y, lifeSize(k, layer) * (0.85 + r * 0.3), layer === 'plants' ? U.mix(PLANT_INK, th.ink, 0.25) : th.ink); });
    ctx.restore();
  };
  // spots painted on rivers sit on dry cells, so they are drawn over the river itself
  let RL = null; function riverLife(ctx, world, z) { const wt = world.water; if (!wt || !(wt.mask instanceof Uint16Array)) return; if (!RL || RL.wt !== wt || RL.ver !== wt.ver || RL.n !== world.lines.length) { const items = []; let any = false; for (let i = 0; i < wt.life.length && !any; i++) if ((wt.life[i] || wt.plants[i]) && !W.wet(world, i)) any = true; if (any) for (const layer of ['plants', 'life']) W.lifeSpots(world, layer, 0, 0, world.W, world.H, (k, x, y, i, r) => { if (W.wet(world, i)) return; const q = W.riverAt(world, x, y, 0.75); if (q) items.push({ k, x: q.x, y: q.y, s: Math.min(lifeSize(k, layer), Math.max(0.5, q.hw * 1.7)), layer }); }); RL = { wt, ver: wt.ver, n: world.lines.length, items }; }
    for (const it of RL.items) { if (MA.Seasons && MA.Seasons.waterFrozen(world, it.x, it.y)) continue; ctx.save(); ctx.globalAlpha *= 0.75; MA.icon.draw(ctx, it.k.icon, it.x, it.y, it.s, it.layer === 'plants' ? PLANT_INK : '#2a2018'); ctx.restore(); } }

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
  // a rough river of the world map comes into a plan as its line and as a shape with its exact banks (poly.whole: the course the
  // shape was made for). The shape is the water; the line only stands in for it when links.js or the person has moved it
  const WHOLE = new WeakMap(); const wholeFits = (town, l, p) => { const c = WHOLE.get(p), a = l.points[0], b = l.points[l.points.length - 1], key = l.points.length + ':' + a[0] + ':' + a[1] + ':' + b[0] + ':' + b[1]; if (c && c.pts === l.points && c.key === key && !(MA.app && MA.app._pointerDown)) return c.ok; const inn = l.points.filter((q) => q[0] > 0 && q[1] > 0 && q[0] < town.W && q[1] < town.H); const ok = Array.isArray(p.whole) && (inn.length ? inn.every((q) => G.distToPolyline(q[0], q[1], p.whole) < 10) : G.distToPolyline(p.whole[0][0], p.whole[0][1], l.points) < 10); WHOLE.set(p, { pts: l.points, key, ok }); return ok; };
  W.wholeOf = (town, l) => (l.fromWorldRiver && (town.polys || []).find((p) => p.whole && p.worldRiver === l.fromWorldRiver && wholeFits(town, l, p))) || null;
  W.lineOfWhole = (town, p) => (town.lines || []).find((l) => l.fromWorldRiver === p.worldRiver && wholeFits(town, l, p)) || null;
  W.townItems = (town, stl, world) => { const out = []; for (const o of town.polys || []) if (o.kind === 'water' && o.points.length > 2 && !(o.whole && !W.lineOfWhole(town, o))) out.push({ o, type: 'poly', p: W.props(o, world, !!o.worldRiver && bigTown(stl)) }); for (const o of town.lines || []) if (W.isTownWater(o) && o.points.length > 1 && !W.wholeOf(town, o)) out.push({ o, type: 'line', p: W.props(o, world, W.townAutoWall(stl, o)) }); return out; };
  // islands in a water shape. They follow when the whole shape is moved, copied or pasted: holeAt remembers where its
  // first two points were when the holes were last right
  W.setHoles = (p, holes) => { if (holes.length) { p.holes = holes; p.holeAt = [p.points[0].slice(), p.points[1].slice()]; } else { delete p.holes; delete p.holeAt; } };
  W.holesOf = (p) => { if (!p.holes || !p.holes.length) return []; const [q, r] = p.holeAt || p.points, a = p.points[0], b = p.points[1]; const dx = a[0] - q[0], dy = a[1] - q[1]; if (dx || dy || b[0] !== r[0] || b[1] !== r[1]) { const same = Math.abs(b[0] - r[0] - dx) < 1e-6 && Math.abs(b[1] - r[1] - dy) < 1e-6; W.setHoles(p, same ? p.holes.map((h) => h.map((k) => [k[0] + dx, k[1] + dy])) : p.holes); } return p.holes; };
  const shapeOf = (it) => { const o = it.o; const key = JSON.stringify([o.points, it.type === 'poly' ? W.holesOf(o) : 0, o.width || 0, o.closed || 0].concat(W.roughness && W.roughness(o) ? W.roughness(o) : [])); const c = SHAPES.get(o); if (c && c.key === key) return c; const path = new Path2D(); if (it.type === 'poly') { for (const r of W.ringsOf ? W.ringsOf(o) : [o.points].concat(W.holesOf(o)).map((q) => D.smoothClosed(q, 2))) { r.forEach((q, i) => (i ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1]))); path.closePath(); } } else { const tmp = { moveTo: (x, y) => path.moveTo(x, y), lineTo: (x, y) => path.lineTo(x, y), quadraticCurveTo: (a, b, c2, d) => path.quadraticCurveTo(a, b, c2, d), closePath: () => path.closePath() }; G.smoothPath(tmp, o.points, o.closed); } let own = null; if (it.type === 'line' && W.ownCourse && (own = W.ownCourse(o))) { const p = new Path2D(); own.points.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); p.closePath(); own = p; } const s = { key, path, own, w: o.width || (MA.TOWN_LINES[o.kind] || {}).width || 12 }; SHAPES.set(o, s); return s; };
  const SHAPES = new WeakMap();
  // Where a canal, river or stream of the plan runs into a sea, a lake or a pond its last stretch opens out, and an end that stops just short of
  // the shore is carried on into the water. A river of the world map brings its own mouth along (js/water-mouths.js)
  const OPEN = new WeakMap(), still = (o) => o.kind === 'water' && !o.worldRiver && !/^(river|stream|canal)$/.test(W.typeOf(o));
  const openings = (it, pools) => {
    if (it.type !== 'line' || it.o.fromWorldRiver || it.o.closed || !pools.length) return null; const o = it.o, w = shapeOf(it).w, had = OPEN.get(o), key = JSON.stringify([o.points, w]); if (had && had.key === key && had.pools.length === pools.length && had.pools.every((p, i) => p === pools[i].points)) return had.path;
    const near = pools.map((p) => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const q of p.points) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); } return { p, x0, y0, x1, y1 }; }), wet = (x, y) => near.some((b) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1 && G.pointInPoly(x, y, b.p.points) && !W.holesOf(b.p).some((r) => G.pointInPoly(x, y, r)));
    const C = G.curvePts ? G.curvePts(o.points, false) : D.smoothPts(o.points), P = []; C.forEach((q, i) => { if (!i) { P.push(q.slice()); return; } const a = C[i - 1], n = Math.max(1, Math.ceil(Math.hypot(q[0] - a[0], q[1] - a[1]) / 3)); for (let k = 1; k <= n; k++) P.push([a[0] + (q[0] - a[0]) * k / n, a[1] + (q[1] - a[1]) * k / n]); });
    const grow = () => { const n = P.length, b = P[n - 1], a = P[Math.max(0, n - 5)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (n < 3 || !l || wet(b[0], b[1])) return; const add = []; for (let d = 3; d <= w * 1.3 + 6; d += 3) { const q = [b[0] + (b[0] - a[0]) / l * d, b[1] + (b[1] - a[1]) / l * d]; add.push(q); if (wet(q[0], q[1])) { P.push(...add); return; } } }; grow(); P.reverse(); grow(); P.reverse();
    const on = P.map((q) => wet(q[0], q[1])), F = o.kind === 'canal' ? 0.35 : 0.9, path = new Path2D(); let any = false;
    for (let i = 1; i < P.length; i++) { if (on[i] === on[i - 1]) continue; const dir = on[i] ? -1 : 1, len = w * 2.2, out = [], s = on[i] ? i : i - 1; // from the water back up the bank
      let d = -w * 0.5; for (let k = s - dir * Math.ceil(w * 0.5 / 3); k >= 0 && k < P.length; k += dir) { if (d > 0 && (on[k] || d > len)) break; out.push([P[k], U.clamp(1 - d / len, 0, 1)]); d += 3; } if (out.length < 3 || out.filter((q) => q[1] < 1).length < 3) continue;
      const side = (sg) => out.map(([q, t], k) => { const a = out[Math.max(0, k - 1)][0], b = out[Math.min(out.length - 1, k + 1)][0], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, h = w / 2 * (1 + F * t * t) * sg; return [q[0] - (b[1] - a[1]) / l * h, q[1] + (b[0] - a[0]) / l * h]; }); const ring = side(1).concat(side(-1).reverse()); ring.forEach((q, k) => (k ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1]))); path.closePath(); any = true; }
    const v = any ? path : null; OPEN.set(o, { key, pools: pools.map((p) => p.points), path: v }); return v;
  };
  const paint = (ctx, it, extra) => { if (it.open) { ctx.fill(it.open); if (extra > 0) { ctx.lineWidth = extra * 2; ctx.stroke(it.open); } } const s = shapeOf(it); if (it.type === 'poly') { ctx.fill(s.path, 'evenodd'); if (extra > 0) { ctx.lineWidth = extra * 2; ctx.stroke(s.path); } } else if (s.own) { ctx.fill(s.own); if (extra > 0) { ctx.lineWidth = extra * 2; ctx.stroke(s.own); } } else { ctx.lineWidth = s.w + extra * 2; ctx.stroke(s.path); } };
  // the depth picture for a whole town: distance from the bank over the union of all its water, so joins never show
  const FIELD = new WeakMap();
  function townField(town, items, pal, th, over) {
    const icy = pal.season && pal.season.ice ? pal : { season: { ice: MA.Seasons ? MA.Seasons.iceRgb(th) : [219, 232, 238], iceDeep: [143, 180, 201], snow: '#f5f8fc' } }; // ice in snowy land, in any season
    const key = JSON.stringify([town.W, town.H, pal.water, pal.waterDeep, th.ripple, items.map((it) => [shapeOf(it).key, it.p.type, it.p.depth, it.p.bank.slope, it.p.slope, it.p.bank.style, it.p.tint, it.ice ? icy.season.sig || 'ice' : 0, it.tone ? it.tone.sig : 0, it.open ? 1 : 0, W.wetTint && it.tone ? W.wetTint(MA.app.world, 'marsh') : 0])]); const c0 = FIELD.get(town); if (c0 && c0.key === key) return c0.c;
    const c = Math.max(2, Math.max(town.W, town.H) / 620), w = Math.ceil(town.W / c), h = Math.ceil(town.H / c), N = w * h; const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x = cv.getContext('2d', { willReadFrequently: true });
    const own = new Uint8Array(N); const order = items.map((it, i) => i).sort((a, b) => items[a].p.depth - items[b].p.depth); // the deepest water wins where two overlap
    for (const i of order) { x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h); x.setTransform(1 / c, 0, 0, 1 / c, 0, 0); x.fillStyle = x.strokeStyle = '#000'; x.lineJoin = x.lineCap = 'round'; paint(x, items[i], 0); const a = x.getImageData(0, 0, w, h).data; for (let k = 0; k < N; k++) if (a[k * 4 + 3] > 110) own[k] = Math.min(255, i + 1); }
    const d = new Float32Array(N); for (let k = 0; k < N; k++) d[k] = own[k] ? 1e6 : 0; const R2 = 1.4142;
    for (let y = 0; y < h; y++) for (let X = 0; X < w; X++) { const k = y * w + X; let v = d[k]; if (!v) continue; if (X) v = Math.min(v, d[k - 1] + 1); if (y) { v = Math.min(v, d[k - w] + 1); if (X) v = Math.min(v, d[k - w - 1] + R2); if (X < w - 1) v = Math.min(v, d[k - w + 1] + R2); } d[k] = v; }
    for (let y = h - 1; y >= 0; y--) for (let X = w - 1; X >= 0; X--) { const k = y * w + X; let v = d[k]; if (!v) continue; if (X < w - 1) v = Math.min(v, d[k + 1] + 1); if (y < h - 1) { v = Math.min(v, d[k + w] + 1); if (X < w - 1) v = Math.min(v, d[k + w + 1] + R2); if (X) v = Math.min(v, d[k + w - 1] + R2); } d[k] = v; }
    const inf = items.map((it) => { const line = it.type === 'line'; const half = line ? shapeOf(it).w / 2 : { sea: 170, lake: 110, pond: 34 }[it.p.type] || 60; const wall = it.p.bank.style === 'wall' && it.p.slope == null; return { tone: W.tone(it.p.depth) * (line ? 1 : 1), reach: wall ? 3 : Math.max(2, half * (0.12 + 1.0 * (1 - it.p.bank.slope))), tint: it.p.tint ? U.hexToRgb(it.p.tint) : null, ice: it.ice && !it.tone, wet: it.tone, marsh: it.p.type === 'marsh' && !it.ice }; });
    const SW = W.wetRgb(MA.app.world, 'swamp', th), MR = W.wetRgb(MA.app.world, 'marsh', th);
    let t = new Float32Array(N); for (let k = 0; k < N; k++) if (own[k]) { const f = inf[own[k] - 1]; t[k] = f.tone * prof(d[k] * c, f.reach); }
    for (let pass = 0; pass < 2; pass++) { const q = new Float32Array(t); for (let y = 1; y < h - 1; y++) for (let X = 1; X < w - 1; X++) { const k = y * w + X; if (!own[k]) continue; let s = 0, n = 0; for (const j of [k, k - 1, k + 1, k - w, k + w]) if (own[j]) { s += t[j]; n++; } q[k] = s / n; } t = q; }
    // running water takes the colour of the sea or lake it runs into before it gets there: sea[k] is how much
    const pool = items.map((it) => it.type === 'poly' && still(it.o)), blend = new Float32Array(N); let sea = null, mix1 = null;
    if (pool.some((q) => q) && pool.some((q) => !q)) { const e = new Float32Array(N).fill(1e6), from = new Uint8Array(N); for (let k = 0; k < N; k++) if (own[k] && pool[own[k] - 1]) { e[k] = 0; from[k] = own[k]; }
      const step = (k, j, c1) => { if (own[j] && e[j] + c1 < e[k]) { e[k] = e[j] + c1; from[k] = from[j]; } }; for (let y = 0; y < h; y++) for (let X = 0; X < w; X++) { const k = y * w + X; if (!own[k] || !e[k]) continue; if (X) step(k, k - 1, 1); if (y) { step(k, k - w, 1); if (X) step(k, k - w - 1, R2); if (X < w - 1) step(k, k - w + 1, R2); } } for (let y = h - 1; y >= 0; y--) for (let X = w - 1; X >= 0; X--) { const k = y * w + X; if (!own[k] || !e[k]) continue; if (X < w - 1) step(k, k + 1, 1); if (y < h - 1) { step(k, k + w, 1); if (X < w - 1) step(k, k + w + 1, R2); if (X) step(k, k + w - 1, R2); } }
      sea = blend; mix1 = from; for (let k = 0; k < N; k++) { if (!own[k] || pool[own[k] - 1] || !from[k]) continue; const it = items[own[k] - 1], len = (it.type === 'line' ? shapeOf(it).w : 26) * 2.4 + 14, u = U.clamp(1 - e[k] * c / len, 0, 1); blend[k] = u * u * (3 - 2 * u); const f = inf[from[k] - 1]; t[k] += ((over ? 0 : f.tone * prof(d[k] * c, f.reach)) - t[k]) * blend[k]; } }
    const sh = U.hexToRgb(pal.water), dp = U.hexToRgb(U.shade(pal.waterDeep, -0.12)), rp = U.hexToRgb(th.ripple); x.setTransform(1, 0, 0, 1, 0, 0); const img = x.createImageData(w, h), P = img.data;
    const colAt = (k) => { const f = inf[own[k] - 1]; const X = (k % w) * c, Y = ((k / w) | 0) * c; if (f.ice) return MA.Seasons.townIce(icy, t[k], X, Y); let q = f.tint ? mixA(f.tint, dp, t[k] * 0.45) : mixA(sh, dp, t[k]); if (sea && sea[k]) { const g = inf[mix1[k] - 1]; if (g.tint || f.tint) q = mixA(q, g.tint ? mixA(g.tint, dp, t[k] * 0.45) : mixA(sh, dp, t[k]), sea[k]); if (g.ice) q = mixA(q, MA.Seasons.townIce(icy, t[k], X, Y), sea[k]); } const at = f.wet && f.wet(X, Y); if (at) q = W.toned(q, { swamp: at.swamp, marsh: at.marsh, ice: 0 }, mixA(SW, dp, t[k] * 0.6), mixA(MR, dp, t[k] * 0.4)); const ft = d[k] * c; for (const [a, r] of [[7, 0.3], [15, 0.2], [26, 0.12]]) { const m = (1 - Math.abs(ft - a) / Math.max(1.6, c * 0.8)) * (over && sea ? 1 - sea[k] : 1); if (m > 0) q = mixA(q, rp, m * r); } return at && at.ice ? mixA(q, MA.Seasons.townIce(icy, t[k], X, Y), at.ice) : q; };
    for (let k = 0; k < N; k++) { let q = null; if (own[k]) q = colAt(k); else { const X = k % w; for (const j of [X ? k - 1 : -1, X < w - 1 ? k + 1 : -1, k - w, k + w]) if (j >= 0 && j < N && own[j]) { q = colAt(j); break; } if (!q) q = sh; } P[k * 4] = q[0]; P[k * 4 + 1] = q[1]; P[k * 4 + 2] = q[2]; P[k * 4 + 3] = 255; }
    x.putImageData(img, 0, 0); const marshAt = (fx, fy) => { const k = Math.floor(fy / c) * w + Math.floor(fx / c), f = fx >= 0 && fy >= 0 && fx < town.W && fy < town.H && own[k] ? inf[own[k] - 1] : null; if (!f) return 0; if (f.marsh) return 1; const at = f.wet && f.wet(fx, fy); return at ? at.marsh * (1 - at.ice) : 0; };
    cv.tufts = inf.some((f) => f.marsh || f.wet) ? W.townTufts(town, marshAt) : []; FIELD.set(town, { key, c: cv }); return cv;
  }
  const SHEETS = []; // canvases to work on, kept
  // where two waters of the world map lie side by side (a river and the sea it was split from) there is no bank: the parts of the outlines they share
  const SEAMS = new WeakMap();
  const mapSeams = (items) => {
    const P = items.filter((it) => it.type === 'poly' && it.o.worldBody).map((it) => it.o); if (P.length < 2 || P.every((o) => o.worldBody === P[0].worldBody)) return null; const key = P.map((o) => o.id + ':' + o.points.length + ':' + o.points[0]).join('|'); const had = SEAMS.get(P[0].points); if (had && had.key === key) return had.path;
    const near = 7, path = new Path2D(); let any = false; const box = (r) => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of r) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } return [x0 - near, y0 - near, x1 + near, y1 + near]; }; const rings = P.flatMap((o) => [o.points].concat(W.holesOf(o)).map((r) => ({ r: D.smoothClosed(r, 2), id: o.worldBody }))); for (const q of rings) { q.r = q.r.concat([q.r[0]]); q.b = box(q.r); }
    rings.forEach((a, i) => rings.forEach((b, j) => { if (i === j || a.id === b.id || a.b[0] > b.b[2] || b.b[0] > a.b[2] || a.b[1] > b.b[3] || b.b[1] > a.b[3]) return; let on = false; for (let k = 1; k < a.r.length; k++) { const p = a.r[k - 1], q = a.r[k], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; const touch = m[0] > b.b[0] && m[1] > b.b[1] && m[0] < b.b[2] && m[1] < b.b[3] && G.distToPolyline(m[0], m[1], b.r) < near * 0.5; if (touch) { any = true; if (!on) path.moveTo(p[0], p[1]); path.lineTo(q[0], q[1]); } on = touch; } }));
    const v = any ? path : null; SEAMS.set(P[0].points, { key, path: v }); return v;
  };
  const OWNS = new WeakMap(); const ownSeams = (items) => { const P = items.filter((it) => (it.o.apart || it.o.cuts) && !it.o.worldBody); if (P.length < 2 || !W.townSeams) return null; const key = P.map((it) => shapeOf(it).key + it.o.id + (it.o.apart || [])).join(), at = P[0].o, had = OWNS.get(at); if (had && had.key === key) return had.path; const path = new Path2D(), v = W.townSeams(P, path) ? path : null; OWNS.set(at, { key, path: v }); return v; }; // cut inside the plan itself
  // mapWater: only for a plan drawn on the world map (js/closeup.js), a copy of it with the sea, lakes and rivers that the map has drawn already.
  // They are left as they are, and the plan's own water stops at them, in the colours of the map
  W.drawTown = (ctx, ed, z, mapWater) => {
    const town = ed.town; if (!town || !ed.layerOn('water')) return; const mine = W.townItems(town, ed.stl, ed.world).filter((it) => ed.layerShown(it.type, it.o)); if (!mine.length) return; const theirs = mapWater ? W.townItems(mapWater, ed.stl, ed.world) : [], items = mine.concat(theirs), th = MA.World.theme(ed.world), pal = mapWater ? Object.assign({}, ed.pal, { bank: ed.pal.bank, season: ed.pal.season, water: th.shallow, waterDeep: th.deep }) : ed.pal;
    const pools = items.filter((it) => it.type === 'poly' && still(it.o)).map((it) => it.o); for (const it of mine) it.open = openings(it, pools); if (MA.Seasons) for (const it of items) { it.ice = MA.Seasons.townIced(ed.world, ed.stl, town, it); it.tone = W.townTone(ed.world, ed.stl, town, it.o); }
    const cw = ctx.canvas.width, ch = ctx.canvas.height, sheet = (n) => { const c = SHEETS[n] || (SHEETS[n] = document.createElement('canvas')); if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; } const q = c.getContext('2d'); q.setTransform(1, 0, 0, 1, 0, 0); q.globalCompositeOperation = 'source-over'; q.globalAlpha = 1; q.clearRect(0, 0, cw, ch); q.setTransform(ctx.getTransform()); q.fillStyle = q.strokeStyle = '#000'; q.lineJoin = q.lineCap = 'round'; return q; };
    ctx.save(); ctx.globalAlpha *= ed.layerState().layerAlpha.water == null ? 1 : +ed.layerState().layerAlpha.water; ctx.lineJoin = ctx.lineCap = 'round'; const main = ctx; if (mapWater) ctx = sheet(1);
    const wallW = (it) => (it.o.kind === 'canal' ? 4.5 : Math.max(2.2, Math.min(4, (it.type === 'line' ? shapeOf(it).w : 40) * 0.12)));
    for (const it of mine) { const wall = it.p.bank.style === 'wall'; ctx.fillStyle = ctx.strokeStyle = wall ? U.shade(W.WALLS[it.p.bank.wall][1], -0.45) : pal.bank; paint(ctx, it, wall ? wallW(it) + Math.max(0.6, 0.9 / z) : Math.max(0.75, 1 / z) + 0.4); }
    for (const it of mine) if (it.p.bank.style === 'wall') { const col = W.WALLS[it.p.bank.wall][1]; ctx.fillStyle = ctx.strokeStyle = col; paint(ctx, it, wallW(it)); if (z > 0.8) { ctx.save(); ctx.lineCap = 'butt'; ctx.strokeStyle = U.shade(col, -0.28); ctx.setLineDash([0.7, 5]); const s = shapeOf(it); ctx.lineWidth = (it.type === 'line' ? s.w : 0) + wallW(it) * 2; ctx.stroke(s.path); ctx.restore(); } ctx.fillStyle = ctx.strokeStyle = U.shade(col, -0.5); paint(ctx, it, Math.max(0.5, 0.7 / z)); }
    // the water itself: all shapes as one, coloured by the depth picture
    if (mapWater) { ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = ctx.strokeStyle = '#000'; for (const it of theirs) paint(ctx, it, 0); main.save(); main.setTransform(1, 0, 0, 1, 0, 0); main.drawImage(ctx.canvas, 0, 0); main.restore(); ctx = main; } // no bank across an opening
    const x = sheet(0), LAYER = x.canvas; for (const it of mine) paint(x, it, 0); for (const sm of [mapWater ? null : mapSeams(items), ownSeams(mine)]) if (sm) { x.lineWidth = 4; x.lineCap = 'butt'; x.stroke(sm); x.lineCap = 'round'; }
    x.globalCompositeOperation = 'source-in'; x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; const f = townField(town, items, pal, th, !!mapWater); x.drawImage(f, 0, 0, town.W, town.H);
    if (mapWater && theirs.length) { const e = sheet(1), m = Math.max(1.5, 2.2 / z); for (const it of theirs) paint(e, it, 0); e.globalCompositeOperation = 'destination-out'; e.lineWidth = m * 2; for (const it of theirs) if (it.type === 'poly') e.stroke(shapeOf(it).path); x.globalCompositeOperation = 'destination-out'; x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(e.canvas, 0, 0); } // just past the shore, over the line the map has there
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(LAYER, 0, 0); ctx.restore(); if (f.tufts.length && z > 0.35) { ctx.beginPath(); for (const q of f.tufts) W.tuft(ctx, q[0], q[1], q[2], q[3]); ctx.strokeStyle = W.grassInk(ed.world, th); ctx.lineWidth = Math.max(0.6, 0.7 / z); ctx.stroke(); } ctx.restore();
    if (!items.every((it) => it.ice)) townLife(ctx, town);
  };
  W.LC = 24; // feet per painted square in a town
  function townLife(ctx, town) { const wl = town.waterLife; if (!wl) return; for (const layer of ['plants', 'life']) for (const [q, i] of Object.entries(wl[layer] || {})) { const k = W.kindAt(layer, i); if (!k) continue; const [a, b] = q.split(',').map(Number); if (k.big && (a + b * 2) % 3) continue; const x = (a + 0.25 + U.hash2(a, b, 81) * 0.5) * W.LC, y = (b + 0.25 + U.hash2(a, b, 82) * 0.5) * W.LC; ctx.save(); ctx.globalAlpha *= 0.7; MA.icon.draw(ctx, k.icon, x, y, (layer === 'plants' ? 13 : k.big ? 34 : 16) * (0.85 + U.hash2(a, b, 83) * 0.3), layer === 'plants' ? PLANT_INK : '#22303a'); ctx.restore(); } }
  W.townWaterAt = (town, x, y) => { for (let i = (town.lines || []).length - 1; i >= 0; i--) { const l = town.lines[i]; if (W.isTownWater(l) && !W.wholeOf(town, l) && G.distToPolyline(x, y, l.points, l.closed) <= (l.width || 12) / 2) return { type: 'line', o: l }; } for (let i = (town.polys || []).length - 1; i >= 0; i--) { const p = town.polys[i]; if (p.kind === 'water' && G.pointInPoly(x, y, p.points) && !W.holesOf(p).some((r) => G.pointInPoly(x, y, r))) { if (!p.whole) return { type: 'poly', o: p }; const l = W.lineOfWhole(town, p); if (l) return { type: 'line', o: l }; } } return null; };
})(window.MA);
