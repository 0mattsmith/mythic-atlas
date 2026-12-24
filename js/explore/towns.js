/* D&D Map Builder - 3D Explore: settlements (KayKit + procedural buildings in many styles), walls, decor, landmarks, cave mouths, colliders */
'use strict';
(function (MA) {
  const X = MA.X; const U = MA.util;

  // ---------- spatial hash of colliders ----------
  class Colliders {
    constructor() { this.S = 24; this.map = new Map(); }
    key(i, j) { return i * 73856093 ^ j * 19349663; }
    add(c) { const S = this.S; const r = c.R || c.r || 1; let x0, x1, z0, z1; if (c.t === 'seg') { x0 = Math.min(c.ax, c.bx) - c.r; x1 = Math.max(c.ax, c.bx) + c.r; z0 = Math.min(c.az, c.bz) - c.r; z1 = Math.max(c.az, c.bz) + c.r; } else { x0 = c.x - r; x1 = c.x + r; z0 = c.z - r; z1 = c.z + r; } for (let j = Math.floor(z0 / S); j <= Math.floor(z1 / S); j++) for (let i = Math.floor(x0 / S); i <= Math.floor(x1 / S); i++) { const k = this.key(i, j); let a = this.map.get(k); if (!a) { a = []; this.map.set(k, a); } a.push(c); } }
    box(x, z, w, d, ang, bottom, top, extra) { const c = { t: 'box', x, z, hw: w / 2, hd: d / 2, c: Math.cos(ang), s: Math.sin(ang), bottom, top, R: Math.hypot(w, d) / 2 }; if (extra) Object.assign(c, extra); this.add(c); return c; }
    circle(x, z, r, bottom, top, extra) { const c = { t: 'circle', x, z, r, bottom, top }; if (extra) Object.assign(c, extra); this.add(c); return c; }
    seg(ax, az, bx, bz, r, bottom, top, extra) { const c = { t: 'seg', ax, az, bx, bz, r, bottom, top }; if (extra) Object.assign(c, extra); this.add(c); return c; }
    query(x, z, R, out) { const S = this.S; const seen = new Set(); for (let j = Math.floor((z - R) / S); j <= Math.floor((z + R) / S); j++) for (let i = Math.floor((x - R) / S); i <= Math.floor((x + R) / S); i++) { const a = this.map.get(this.key(i, j)); if (a) for (const c of a) if (!seen.has(c)) { seen.add(c); out.push(c); } } return out; }
  }
  X.Colliders = Colliders;

  // ---------- geometry helpers ----------
  const prism = (THREE, w, d, h, over) => { // gable roof along x, ridge at height h
    const hw = w / 2 + over, hd = d / 2 + over; const v = [-hw, 0, -hd, hw, 0, -hd, hw, h, 0, -hw, h, 0, -hw, 0, hd, hw, 0, hd];
    const f = [0, 3, 1, 1, 3, 2, 4, 5, 3, 5, 2, 3, 0, 1, 4, 1, 5, 4, 0, 4, 3, 1, 2, 5]; const pos = []; for (const i of f) pos.push(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
  };
  const hipRoof = (THREE, w, d, h, over) => { const hw = w / 2 + over, hd = d / 2 + over; const r = Math.max(0, hw - hd); const v = [-hw, 0, -hd, hw, 0, -hd, hw, 0, hd, -hw, 0, hd, -r, h, 0, r, h, 0]; const f = [0, 4, 1, 1, 4, 5, 1, 5, 2, 2, 5, 3, 3, 5, 4, 3, 4, 0, 0, 1, 2, 0, 2, 3]; const pos = []; for (const i of f) pos.push(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g; };
  const prep = (THREE, g, color, jitter) => { g = g.index ? g.toNonIndexed() : g; if (!g.attributes.normal) g.computeVertexNormals(); const c = new THREE.Color(color); const n = g.attributes.position.count; const col = new Float32Array(n * 3); for (let f = 0; f < n; f += 3) { const j = jitter ? 1 + (U.hash2(f, n, 3) - 0.5) * jitter : 1; for (let q = 0; q < 3; q++) { col[(f + q) * 3] = c.r * j; col[(f + q) * 3 + 1] = c.g * j; col[(f + q) * 3 + 2] = c.b * j; } } g.setAttribute('color', new THREE.BufferAttribute(col, 3)); if (g.attributes.uv) g.deleteAttribute('uv'); return g; };

  // Builds merged, vertex-coloured geometry for one structure in local space (y=0 is the floor), then transforms it.
  class Builder {
    constructor(THREE) { this.THREE = THREE; this.parts = []; this.glow = []; }
    add(g, color, jitter, glow) { (glow ? this.glow : this.parts).push(prep(this.THREE, g, color, jitter)); return this; }
    box(w, h, d, x, y, z, color, ry, jitter) { const g = new this.THREE.BoxGeometry(w, h, d); if (ry) g.rotateY(ry); g.translate(x, y, z); return this.add(g, color, jitter == null ? 0.06 : jitter); }
    cyl(r0, r1, h, seg, x, y, z, color, jitter) { const g = new this.THREE.CylinderGeometry(r1, r0, h, seg); g.translate(x, y + h / 2, z); return this.add(g, color, jitter == null ? 0.06 : jitter); }
    cone(r, h, seg, x, y, z, color) { const g = new this.THREE.ConeGeometry(r, h, seg); g.translate(x, y + h / 2, z); return this.add(g, color, 0.08); }
    window(w, h, x, y, z, ry) { const g = new this.THREE.BoxGeometry(w, h, 0.12); if (ry) g.rotateY(ry); g.translate(x, y, z); return this.add(g, '#ffcf6a', 0, true); }
    take(matrix) { const out = { parts: this.parts, glow: this.glow }; if (matrix) { for (const g of out.parts) g.applyMatrix4(matrix); for (const g of out.glow) g.applyMatrix4(matrix); } this.parts = []; this.glow = []; return out; }
  }
  X.Builder = Builder;

  const ROOF = { thatch: '#b8933f', wood: '#7b5032', slate: '#59606c', tile: '#a4513a', stone: '#7d786e', cloth: '#b84a3a', ruined: '#77705f' };
  const WALL = { thatch: '#d9c8a0', wood: '#9a7048', slate: '#bdb4a2', tile: '#e0d2b4', stone: '#a49d90', ruined: '#8f887a' };

  // a house in a given style: w (x), d (z), floors
  X.house = function (B, o) {
    const { w, d } = o; const floors = o.floors || 1; const wallH = floors * 3.0; const style = o.style || 'wood'; const roofCol = o.roof || ROOF[style] || ROOF.wood; const wallCol = o.wall || WALL[style] || WALL.wood; const timber = style === 'thatch' || style === 'wood' || style === 'tile' && o.timber; const dark = '#4a3424';
    B.box(w + 0.5, 0.8 + (o.drop || 0), d + 0.5, 0, 0.4 - (o.drop || 0) / 2, 0, '#7f786c');
    B.box(w, wallH, d, 0, 0.8 + wallH / 2, 0, wallCol, 0, 0.04);
    if (timber) { for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.box(0.28, wallH, 0.28, sx * w / 2, 0.8 + wallH / 2, sz * d / 2, dark); for (let f = 1; f <= floors; f++) { B.box(w + 0.1, 0.22, 0.12, 0, 0.8 + f * 3 - 0.1, d / 2 + 0.03, dark); B.box(w + 0.1, 0.22, 0.12, 0, 0.8 + f * 3 - 0.1, -d / 2 - 0.03, dark); B.box(0.12, 0.22, d + 0.1, w / 2 + 0.03, 0.8 + f * 3 - 0.1, 0, dark); B.box(0.12, 0.22, d + 0.1, -w / 2 - 0.03, 0.8 + f * 3 - 0.1, 0, dark); } const nv = Math.max(1, Math.round(w / 2.6)); for (let i = 1; i < nv; i++) { const x = -w / 2 + i * w / nv; B.box(0.18, wallH, 0.1, x, 0.8 + wallH / 2, d / 2 + 0.03, dark); B.box(0.18, wallH, 0.1, x, 0.8 + wallH / 2, -d / 2 - 0.03, dark); } }
    // windows and door
    for (let f = 0; f < floors; f++) { const nw = Math.max(1, Math.floor(w / 3)); for (let i = 0; i < nw; i++) { const x = -w / 2 + (i + 0.5) * w / nw; if (f === 0 && i === Math.floor(nw / 2)) continue; B.window(0.8, 1.0, x, 0.8 + f * 3 + 1.6, d / 2 + 0.06); B.window(0.8, 1.0, x, 0.8 + f * 3 + 1.6, -d / 2 - 0.06); } if (d > 5) { B.window(0.8, 1.0, w / 2 + 0.06, 0.8 + f * 3 + 1.6, 0, Math.PI / 2); B.window(0.8, 1.0, -w / 2 - 0.06, 0.8 + f * 3 + 1.6, 0, Math.PI / 2); } }
    B.box(1.2, 2.1, 0.16, 0, 0.8 + 1.05, d / 2 + 0.08, '#5a3b22');
    // roof
    const rh = o.roofH || Math.min(w, d) * (style === 'thatch' ? 0.7 : 0.55); const over = style === 'thatch' ? 0.6 : 0.4;
    let rg; if (o.hip) rg = hipRoof(B.THREE, w >= d ? w : d, w >= d ? d : w, rh, over); else rg = prism(B.THREE, w >= d ? w : d, w >= d ? d : w, rh, over); if (d > w) rg.rotateY(Math.PI / 2); rg.translate(0, 0.8 + wallH, 0); B.add(rg, roofCol, style === 'thatch' ? 0.18 : 0.1);
    if (o.chimney !== false && (o.chimney || U.hash2(Math.round(w * 10), Math.round(d * 10), 1) < 0.6)) B.box(0.8, rh + 1.2, 0.8, w * 0.25, 0.8 + wallH + rh * 0.4, d * 0.15, '#6f6558');
    return wallH + 0.8 + rh;
  };
  X.roundHut = function (B, o) { const r = Math.min(o.w, o.d) / 2; B.cyl(r + 0.3, r + 0.3, 0.5, 10, 0, 0, 0, '#7f786c'); B.cyl(r, r, 2.4, 10, 0, 0.5, 0, o.wall || '#c9b58c', 0.05); B.box(1, 1.9, 0.2, 0, 1.45, r, '#5a3b22'); B.window(0.6, 0.6, r * 0.7, 1.7, r * 0.72, -Math.PI / 4); B.cone(r + 0.9, r * 1.5 + 1, 10, 0, 2.9, 0, o.roof || ROOF.thatch); return 3 + r * 1.5; };
  X.tower = function (B, o) { const r = o.r; const hgt = o.h; B.cyl(r * 1.08, r, hgt, 10, 0, 0, 0, o.wall || '#9b968b', 0.05); for (let i = 0; i < 3; i++) B.window(0.5, 0.9, Math.cos(i * 2.1) * (r + 0.02), hgt * (0.35 + i * 0.2), Math.sin(i * 2.1) * (r + 0.02), -i * 2.1 + Math.PI / 2); if (o.cone) B.cone(r * 1.35, r * 2.4, 10, 0, hgt, 0, o.roof || '#59606c'); else { B.cyl(r * 1.2, r * 1.2, 0.8, 10, 0, hgt, 0, o.wall || '#8f8a80'); for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; B.box(0.7, 0.9, 0.7, Math.cos(a) * r * 1.1, hgt + 1.25, Math.sin(a) * r * 1.1, o.wall || '#8f8a80', -a); } } return hgt + (o.cone ? r * 2.4 : 1.7); };

  // ---------- settlements ----------
  class Towns {
    constructor(E) {
      this.E = E; const THREE = E.THREE; this.THREE = THREE; this.G = E.G; this.col = E.colliders; this.infos = []; this.lamps = []; this.fires = []; this.fountains = [];
      this.group = new THREE.Group(); this.group.name = 'towns'; E.scene.add(this.group);
      this.kit = E.kit; this.kitGeo = {}; this.village = E.village || null;
      for (const T0 of this.G.towns) this.buildTown(T0);
      this.buildLandmarks(); this.buildCaveMouths();
    }
    // flattened float geometry of a kit asset (all sub-meshes merged, root-local space)
    kitGeometry(name) {
      if (this.kitGeo[name] !== undefined) return this.kitGeo[name]; const THREE = this.THREE; const root = this.kit[name]; if (!root) { this.kitGeo[name] = null; return null; }
      root.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(); const list = [];
      root.traverse((m) => { if (!m.isMesh) return; const g0 = m.geometry; const g = new THREE.BufferGeometry(); for (const a of ['position', 'normal', 'uv']) { const s = g0.attributes[a]; if (!s) continue; const n = s.count, sz = s.itemSize; const arr = new Float32Array(n * sz); for (let i = 0; i < n; i++) { arr[i * sz] = s.getX(i); if (sz > 1) arr[i * sz + 1] = s.getY(i); if (sz > 2) arr[i * sz + 2] = s.getZ(i); } g.setAttribute(a, new THREE.BufferAttribute(arr, sz)); } if (g0.index) g.setIndex(Array.from(g0.index.array)); const mm = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld); g.applyMatrix4(mm); list.push(g.index ? g.toNonIndexed() : g); });
      const g = list.length > 1 ? THREE.BufferGeometryUtils.mergeGeometries(list) : list[0]; g.computeBoundingBox(); this.kitGeo[name] = g; return g;
    }
    // canal quays: the footprint may touch the quay wall (flush, like Venice) but never stand over the water
    canalFoot(x, z, w, d, ang) { const G = this.G; if (!G.canals || !G.canals.length) return false; const c = Math.cos(ang), s = Math.sin(ang); for (let fx = -0.5; fx <= 0.5; fx += 0.25) for (let fz = -0.5; fz <= 0.5; fz += 0.25) { if (Math.abs(fx) < 0.5 && Math.abs(fz) < 0.5 && (fx || fz)) continue; const lx = fx * w, lz = fz * d; if (G.canalAt(x + lx * c - lz * s, z + lx * s + lz * c, 3.0)) return true; } return false; }
    // does the footprint block the landing at either end of a town bridge?
    bridgeFoot(x, z, w, d, ang) { const B = this.G.townBridges; if (!B) return false; const c = Math.cos(ang), s = Math.sin(ang); for (const br of B) for (const e of [br.pts[0], br.pts[br.pts.length - 1]]) { const dx = e.x - x, dz = e.z - z; if (Math.abs(dx) > 40 || Math.abs(dz) > 40) continue; const lx = dx * c + dz * s, lz = -dx * s + dz * c; if (Math.abs(lx) < w / 2 + 3 && Math.abs(lz) < d / 2 + 3) return true; } return false; }
    // how much of footprint A lies inside the buildings already placed (0..1)
    crowd(x, z, w, d, ang, placed) { let hit = 0, n = 0; const c = Math.cos(ang), s = Math.sin(ang); for (let fx = -0.4; fx <= 0.41; fx += 0.2) for (let fz = -0.4; fz <= 0.41; fz += 0.2) { n++; const px = x + fx * w * c - fz * d * s, pz = z + fx * w * s + fz * d * c; for (const b of placed) { const dx = px - b.x, dz = pz - b.z; const lx = dx * b.c + dz * b.s, lz = -dx * b.s + dz * b.c; if (Math.abs(lx) < b.w / 2 + 0.4 && Math.abs(lz) < b.d / 2 + 0.4) { hit++; break; } } } return hit / n; }
    wetFoot(x, z, w, d, ang) { const G = this.G, c = Math.cos(ang), s = Math.sin(ang); for (const [fx, fz] of [[0, 0], [-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5], [0, -0.5], [0, 0.5], [-0.5, 0], [0.5, 0]]) { const lx = fx * (w + 1.5), lz = fz * (d + 1.5); const px = x + lx * c - lz * s, pz = z + lx * s + lz * c; if (G.waterAt(px, pz) > G.heightAt(px, pz) - 0.3) return true; if (G.mask[G.sampleIndex(px, pz)] & G.M.RIVER) return true; } return false; }
    // which building types the Medieval Village pack replaces (houses, shops, inns); castles, temples, towers etc. keep the classic look
    villageType(t, x, z) {
      const V = X.VILLAGE_TYPES; if (t === 'cottage' && U.hash2(Math.round(x), Math.round(z), 2) < 0.35) return null;
      if (V[t]) return V[t];
      // only homes, shops and inns become village houses: anything else (bridges, fords, piers, farms...) keeps its own shape, whatever new types the editor adds
      const cat = ((MA.BUILDINGS || {})[t] || {}).cat; if (cat && cat !== 'residential' && cat !== 'commercial') return null;
      const classic = ['noble_estate', 'stables', 'trading_post', 'barracks', 'guard_tower', 'wall_section', 'gate', 'fortress', 'training_ground', 'temple', 'shrine', 'wizard_tower', 'magic_academy', 'ancient_ruins', 'bridge', 'well', 'town_square', 'farm', 'windmill', 'dock', 'harbour', 'mine', 'market'];
      return classic.includes(t) ? null : V._default;
    }
    // KayKit building scaled to a footprint
    kitPlace(name, w, d, hMul, matrixBase, out) { const g0 = this.kitGeometry(name); if (!g0) return 0; const bb = g0.boundingBox; const sx = w / Math.max(0.01, bb.max.x - bb.min.x), sz = d / Math.max(0.01, bb.max.z - bb.min.z); const sy = Math.sqrt(sx * sz) * (hMul || 1); const g = g0.clone(); g.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2); g.scale(sx, sy, sz); g.applyMatrix4(matrixBase); out.push(g); return (bb.max.y - bb.min.y) * sy; }
    variant(base, color) { const c = new this.THREE.Color(color || '#a33'); const hsl = {}; c.getHSL(hsl); const h = hsl.h * 360; const v = (h < 25 || h > 330) ? 'red' : h < 75 ? 'yellow' : h < 170 ? 'green' : 'blue'; const name = base + '_' + v; return this.kit[name] ? name : (['red', 'blue', 'green', 'yellow'].map((k) => base + '_' + k).find((n) => this.kit[n]) || base); }
    buildTown(T0) {
      const THREE = this.THREE, G = this.G, town = T0.town; const sc = X.FT * T0.scale; const kitParts = [], parts = [], glow = [], qOut = {}; const B = new Builder(THREE); const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
      const ruined = T0.stl.type === 'ruins'; const placed = [];
      const place = (x, y, z, ang) => { q.setFromAxisAngle(up, -ang); return m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1)).clone(); };
      for (const o of town.objects || []) {
        if (o.kind !== 'building' || (o.hidden && !this.E.dm)) continue; const def = MA.BUILDINGS[o.type] || MA.BUILDINGS.cottage; let [x, z] = T0.toW(o.x, o.y); const w = Math.max(2, o.w * sc), d = Math.max(2, o.h * sc); const ang = (o.rot || 0) + T0.rot;
        // keep buildings out of rivers: nudge one that stands in the water onto the nearest dry bank (docks and harbours belong in it)
        // ...and off canal water and out of each other: nudge to the nearest free spot (flush against a quay is fine), drop it if there is none
        const solidB = !['dock', 'jetty', 'long_pier', 'harbour', 'bridge', 'ford', 'farm', 'town_square', 'training_ground', 'well'].includes(o.type);
        const lim = Math.max(w, d) + 40; const near = solidB ? placed.filter((b) => Math.abs(b.x - x) < lim + b.w + b.d && Math.abs(b.z - z) < lim + b.w + b.d) : [];
        const bad = (px, pz) => (!['dock', 'jetty', 'long_pier', 'harbour', 'bridge', 'ford'].includes(o.type) && (this.wetFoot(px, pz, w, d, ang) || this.canalFoot(px, pz, w, d, ang) || (solidB && this.bridgeFoot(px, pz, w, d, ang)))) || (solidB && near.length && this.crowd(px, pz, w, d, ang, near) > 0.04);
        if (bad(x, z)) { let best = null; for (let r = 1; r <= 36 && !best; r += r < 8 ? 1 : 2) for (let a = 0; a < 16; a++) { const nx = x + Math.cos(a / 16 * 6.283) * r, nz = z + Math.sin(a / 16 * 6.283) * r; if (!bad(nx, nz)) { best = [nx, nz]; break; } }
          const wetHere = !['dock', 'jetty', 'long_pier', 'harbour', 'bridge', 'ford'].includes(o.type) && (this.wetFoot(x, z, w, d, ang) || this.canalFoot(x, z, w, d, ang));
          if (best && (Math.hypot(best[0] - x, best[1] - z) <= 12 || wetHere)) [x, z] = best;
          else if (wetHere || (near.length && this.crowd(x, z, w, d, ang, near) > 0.3)) continue; }
        if (solidB) placed.push({ x, z, w, d, c: Math.cos(ang), s: Math.sin(ang) });
        // floor height: highest corner, foundation reaches the lowest
        const c = Math.cos(ang), s = Math.sin(ang); let mn = 1e9, mx = -1e9; for (const [lx, lz] of [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2], [0, 0]]) { const hh = G.heightAt(x + lx * c - lz * s, z + lx * s + lz * c); mn = Math.min(mn, hh); mx = Math.max(mx, hh); }
        const fy = Math.min(mx, mn + 2.5); const drop = fy - mn + 0.4; const M = place(x, fy, z, ang);
        const roof = o.color || def.roof; const style = ruined ? 'ruined' : (o.style || def.style); const wallC = o.wallColor || undefined; const t = o.type; let top = 6;
        const kit = (name, hm) => { top = this.kitPlace(name, w, d, hm, M, kitParts); B.box(w * 0.98, drop, d * 0.98, 0, -drop / 2 + 0.05, 0, '#7f786c'); };
        const vt = this.village && style !== 'ruined' ? this.villageType(t, x, z) : null;
        if (style === 'ruined' && !['well', 'farm', 'bridge', 'dock', 'harbour', 'town_square'].includes(t)) { top = this.ruin(B, w, d, U.hashStr(o.id || t)); }
        else if (vt) { const seed = U.hashStr(o.id || (t + x + z)); top = this.village.house(qOut, M, { w, d, seed, floors: vt.floors + (vt.f2 && (seed % 100) / 100 < vt.f2 ? 1 : 0), stone: vt.stone, shutters: vt.shutters, props: vt.props }); B.box(w * 0.98, drop, d * 0.98, 0, -drop / 2 + 0.05, 0, '#7f786c'); }
        else switch (t) {
          case 'cottage': top = U.hash2(Math.round(x), Math.round(z), 2) < 0.5 ? X.roundHut(B, { w, d, roof, wall: wallC }) : X.house(B, { w, d, style: 'thatch', roof, wall: wallC, drop }); break;
          case 'wooden_house': if (U.hash2(Math.round(x), Math.round(z), 3) < 0.45) kit(this.variant('building_home_A', roof)); else top = X.house(B, { w, d, style: 'wood', roof, wall: wallC, drop, floors: U.hash2(Math.round(x), 1, 4) < 0.3 ? 2 : 1 }); break;
          case 'stone_house': if (U.hash2(Math.round(x), Math.round(z), 5) < 0.4) kit(this.variant('building_home_B', roof)); else top = X.house(B, { w, d, style: 'slate', roof, wall: wallC || '#b3ab9b', drop, floors: 2 }); break;
          case 'mansion': top = X.house(B, { w, d, style: style === 'thatch' ? 'tile' : style, roof, wall: wallC || '#e4d8bf', drop, floors: 2, hip: true, chimney: true, timber: true }); break;
          case 'noble_estate': top = this.estate(B, w, d, roof, wallC, drop); break;
          case 'tavern': kit(this.variant('building_tavern', roof)); break;
          case 'inn': top = X.house(B, { w, d, style: 'tile', roof, wall: wallC || '#e6d6b0', drop, floors: 2, timber: true, chimney: true }); B.box(0.2, 0.2, 1.6, w / 2 + 0.7, 3.4, 0, '#4a3424'); B.box(0.1, 1.0, 1.2, w / 2 + 1.2, 2.8, 0, '#c9a24a'); break;
          case 'blacksmith': kit('building_blacksmith_blue'); break;
          case 'market': kit(this.variant('building_market', roof)); break;
          case 'general_store': top = X.house(B, { w, d, style: 'wood', roof, wall: wallC, drop, chimney: false }); B.box(w * 0.8, 0.15, 1.6, 0, 3.0, d / 2 + 0.8, roof); break;
          case 'stables': top = this.stables(B, w, d, roof, drop); break;
          case 'bakery': top = X.house(B, { w, d, style: 'tile', roof, wall: wallC, drop, chimney: true }); break;
          case 'trading_post': kit(this.variant('building_market', roof === def.roof ? '#d4ac0d' : roof)); break;
          case 'barracks': kit('building_barracks_red'); break;
          case 'guard_tower': top = X.tower(B, { r: Math.min(w, d) / 2, h: 11 }); B.box(w, drop, d, 0, -drop / 2, 0, '#7f786c'); break;
          case 'wall_section': top = this.wallPiece(B, w, d); break;
          case 'gate': top = this.gatehouse(B, w, d); break;
          case 'fortress': kit(this.variant('building_castle', roof), 1.0); break;
          case 'training_ground': kit('building_archeryrange_green', 0.6); break;
          case 'temple': kit(this.variant('building_church', roof)); break;
          case 'shrine': top = this.shrine(B, w, d); break;
          case 'wizard_tower': kit(this.variant('building_tower_B', roof === def.roof ? '#4b3c9a' : roof), 1.6); break;
          case 'magic_academy': top = this.academy(B, w, d, roof); break;
          case 'ancient_ruins': kit('building_destroyed'); break;
          case 'bridge': case 'ford': continue; // real spans and fords are generated in gen.js (G.townBridges)
          case 'well': kit('building_well_blue', 1.1); break;
          case 'town_square': top = this.square(B, w, d, x, fy, z); break;
          case 'farm': top = this.farm(B, w, d, MA.Farms && MA.Farms.look3d(o)); break;
          case 'windmill': kit(this.variant('building_windmill', roof), 1.2); this.windmills = this.windmills || []; break;
          case 'dock': case 'jetty': case 'long_pier': top = this.dock(B, w, d, fy); break;
          case 'harbour': top = this.harbour(B, w, d, fy); break;
          case 'mine': kit('building_mine_yellow'); break;
          default: if (def.cat === 'infrastructure') { B.box(Math.min(w, 2), 1.2, Math.min(d, 2), 0, 0.6, 0, '#7f786c'); top = 1.2; break; } // an unknown structure is never dressed up as a house
            top = X.house(B, { w, d, style, roof, wall: wallC, drop });
        }
        const out = B.take(M); parts.push(...out.parts); glow.push(...out.glow);
        const solid = !['farm', 'town_square', 'bridge', 'ford', 'dock', 'jetty', 'long_pier', 'harbour', 'training_ground'].includes(t);
        if (solid) this.col.box(x, z, w * 0.96, d * 0.96, ang, fy - 3, fy + top, { building: true }); else if (t === 'dock' || t === 'jetty' || t === 'long_pier' || t === 'harbour' || t === 'bridge') this.col.box(x, z, w, d, ang, fy - 10, fy + 0.6, { platform: true, deck: fy + 0.55 });
        this.infos.push({ kind: 'building', obj: o, T0, x, z, y: fy, r: Math.max(w, d) / 2 + 2.5, top, name: o.name || def.name, typeName: def.name, ang, w, d });
      }
      // walls, palisades, fences, hedges
      for (const l of town.lines || []) { const def = MA.TOWN_LINES[l.kind]; if (!def || def.group !== 'walls' || !l.points || l.points.length < 2) continue; this.wallLine(B, T0, l, def, ruined); const out = B.take(); parts.push(...out.parts); glow.push(...out.glow); }
      // decor
      for (const o of town.objects || []) { if (o.kind !== 'decor' || (o.hidden && !this.E.dm)) continue; this.decor(B, T0, o, kitParts); const out = B.take(); parts.push(...out.parts); glow.push(...out.glow); }
      for (const o of town.objects || []) if (o.kind === 'poi' && (!o.hidden || this.E.dm)) { const [x, z] = T0.toW(o.x, o.y); this.infos.push({ kind: 'poi', obj: o, T0, x, z, y: G.heightAt(x, z), r: 4, name: o.name || (MA.POIS[o.type] || {}).name || 'Point of interest', poi: true }); }
      // merge
      const grp = new THREE.Group(); grp.name = 'town:' + T0.stl.name;
      if (parts.length) { const g = THREE.BufferGeometryUtils.mergeGeometries(parts); parts.forEach((p) => p.dispose()); g.computeBoundingSphere(); const m = new THREE.Mesh(g, this.E.mats.vcol); m.castShadow = true; m.receiveShadow = true; grp.add(m); }
      if (glow.length) { const g = THREE.BufferGeometryUtils.mergeGeometries(glow); glow.forEach((p) => p.dispose()); const m = new THREE.Mesh(g, this.E.mats.glow); grp.add(m); }
      if (kitParts.length) { const g = THREE.BufferGeometryUtils.mergeGeometries(kitParts); kitParts.forEach((p) => p.dispose()); g.computeBoundingSphere(); const m = new THREE.Mesh(g, this.E.mats.kit); m.castShadow = true; m.receiveShadow = true; grp.add(m); }
      if (this.village) this.village.finish(qOut, grp);
      grp.userData = { x: T0.cx, z: T0.cz, r: Math.max(T0.rx, T0.rz) }; this.group.add(grp); T0.group = grp;
    }
    ruin(B, w, d, seed) { const r = U.rng(seed); const hgt = 2 + r() * 3; for (const [sx, sz, ww, dd] of [[0, -1, w, 0.6], [0, 1, w, 0.6], [-1, 0, 0.6, d], [1, 0, 0.6, d]]) { const n = 3; for (let i = 0; i < n; i++) { if (r() < 0.3) continue; const hh = hgt * (0.3 + r() * 0.7); const px = sx ? sx * w / 2 : -w / 2 + (i + 0.5) * w / n, pz = sz ? sz * d / 2 : -d / 2 + (i + 0.5) * d / n; B.box(sx ? 0.6 : w / n, hh, sz ? 0.6 : d / n, px, hh / 2, pz, '#8f887a', 0, 0.15); } } for (let i = 0; i < 5; i++) B.box(0.6 + r(), 0.4 + r() * 0.4, 0.6 + r(), (r() - 0.5) * w, 0.2, (r() - 0.5) * d, '#857e70', r() * 3, 0.2); return hgt; }
    estate(B, w, d, roof, wall, drop) { const hw = w * 0.5, hd = d * 0.38; B.box(w, 0.6 + drop, d, 0, 0.3 - drop / 2, 0, '#8a8478'); const sub = new Builder(B.THREE); const main = X.house(sub, { w: hw, d: hd, style: 'slate', roof, wall: wall || '#e8dcc4', floors: 3, hip: true, chimney: true }); const m = new B.THREE.Matrix4(); for (const g of sub.take().parts) B.parts.push(g); for (const g of sub.glow) B.glow.push(g);
      for (const s of [-1, 1]) { const ws = new Builder(B.THREE); X.house(ws, { w: w * 0.22, d: d * 0.5, style: 'slate', roof, wall: wall || '#e8dcc4', floors: 2 }); const o = ws.take(m.makeTranslation(s * (hw / 2 + w * 0.11), 0, d * 0.08)); B.parts.push(...o.parts); B.glow.push(...o.glow); const tw = new Builder(B.THREE); X.tower(tw, { r: 2, h: 12, cone: true, roof, wall: wall || '#d8ccb4' }); const o2 = tw.take(m.makeTranslation(s * w * 0.45, 0, -d * 0.35)); B.parts.push(...o2.parts); B.glow.push(...o2.glow); }
      for (let i = 0; i < 6; i++) B.box(1.2, 1.2, 1.2, -w * 0.3 + i * w * 0.12, 0.6, d * 0.4, '#3f6a2b', 0, 0.2); return main + 2; }
    stables(B, w, d, roof, drop) { B.box(w, 0.5 + drop, d, 0, 0.25 - drop / 2, 0, '#7f786c'); for (let i = 0; i <= 4; i++) { const x = -w / 2 + i * w / 4; B.box(0.3, 3, 0.3, x, 2, d / 2 - 0.2, '#5a3e25'); B.box(0.3, 3, 0.3, x, 2, -d / 2 + 0.2, '#5a3e25'); } B.box(w, 3, 0.25, 0, 2, -d / 2 + 0.2, '#8a6440'); for (let i = 0; i < 4; i++) B.box(0.15, 1.3, d * 0.9, -w / 2 + (i + 0.5) * w / 4 + w / 8, 1.15, 0, '#7a5634'); const rg = prism(B.THREE, w, d, d * 0.4, 0.5); rg.translate(0, 3.5, 0); B.add(rg, roof || ROOF.wood, 0.1); return 3.5 + d * 0.4; }
    wallPiece(B, w, d) { const hh = 6; B.box(w, hh, Math.max(1.5, d), 0, hh / 2, 0, '#948e83', 0, 0.08); const n = Math.max(2, Math.floor(w / 1.6)); for (let i = 0; i < n; i += 2) B.box(w / n, 1, Math.max(1.5, d), -w / 2 + (i + 0.5) * w / n, hh + 0.5, 0, '#8a857a'); return hh + 1; }
    gatehouse(B, w, d) { const tw = Math.min(w * 0.3, 4); for (const s of [-1, 1]) { const tb = new Builder(B.THREE); X.tower(tb, { r: tw / 2 + 0.3, h: 10 }); const o = tb.take(new B.THREE.Matrix4().makeTranslation(s * (w / 2 - tw / 2), 0, 0)); B.parts.push(...o.parts); B.glow.push(...o.glow); } B.box(w - tw * 1.6, 3.2, d * 0.9, 0, 7.4, 0, '#948e83'); B.box(w - tw * 1.6, 0.4, 0.2, 0, 5.6, d * 0.45, '#3a3430'); return 11; }
    shrine(B, w, d) { const r = Math.min(w, d) / 2; B.cyl(r, r, 0.4, 8, 0, 0, 0, '#9a958a'); B.box(r * 0.8, 1.2, r * 0.5, 0, 0.4 + 0.6, 0, '#b3ada2'); B.window(0.25, 0.25, 0, 1.75, 0.12); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4; B.box(0.4, 2.2, 0.4, Math.cos(a) * r * 0.85, 1.5, Math.sin(a) * r * 0.85, '#8d887d'); } return 2.6; }
    academy(B, w, d, roof) { const sub = new Builder(B.THREE); X.house(sub, { w: w * 0.6, d: d * 0.5, style: 'slate', roof: roof || '#3f4f7d', wall: '#cfc6b4', floors: 3, hip: true }); const o = sub.take(); B.parts.push(...o.parts); B.glow.push(...o.glow); const m = new B.THREE.Matrix4(); for (const [sx, sz, h] of [[-1, -1, 16], [1, -1, 14], [-1, 1, 13], [1, 1, 18]]) { const tb = new Builder(B.THREE); X.tower(tb, { r: 2.4, h, cone: true, roof: roof || '#3f4f7d', wall: '#c4bba8' }); const o2 = tb.take(m.makeTranslation(sx * w * 0.38, 0, sz * d * 0.36)); B.parts.push(...o2.parts); B.glow.push(...o2.glow); } const g = new B.THREE.SphereGeometry(2.6, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2); g.translate(0, 13.5, 0); B.add(g, '#8a7fb8', 0.05); return 18; }
    townBridge(B, w, d) { B.box(w, 0.5, d, 0, 0.6, 0, '#7a5634'); for (const s of [-1, 1]) { B.box(0.15, 0.15, d, s * (w / 2 - 0.1), 1.6, 0, '#5a3e25'); for (let i = 0; i <= 4; i++) B.box(0.2, 1.2, 0.2, s * (w / 2 - 0.1), 1.1, -d / 2 + i * d / 4, '#5a3e25'); } return 2; }
    square(B, w, d, x, y, z) { const r = Math.min(w, d) * 0.12; B.cyl(r + 0.6, r + 0.6, 0.7, 14, 0, 0, 0, '#a49d90'); B.cyl(r, r, 0.2, 14, 0, 0.55, 0, '#3d7fb0', 0); B.cyl(0.4, 0.5, 2.6, 8, 0, 0.6, 0, '#b3ada2'); B.cyl(1.0, 1.0, 0.25, 10, 0, 3.0, 0, '#b3ada2'); this.fountains.push({ x, y: y + 3.3, z }); return 3.5; }
    farm(B, w, d, look) { // three strips of different crops, like the town plan draws them, or the meadow of a livestock farm (farms.js)
      if (look && look.meadow) B.box(w * 0.98, 0.12, d * 0.98, 0, 0.05, 0, look.meadow, 0, 0.1); const rows = Math.max(3, Math.floor(d / 1.6)); const CROPS = (look && look.rows) || [['#c8a63a', '#a88a2c'], ['#7f9a3a', '#647d2c'], ['#b39a52', '#8f7b40']]; if (!look || !look.meadow) for (let s3 = 0; s3 < 3; s3++) { const bw = w * 0.94 / 3; const bx = -w * 0.47 + (s3 + 0.5) * bw; for (let i = 0; i < rows; i++) B.box(bw * 0.96, 0.35, 0.7, bx, 0.1, -d / 2 + (i + 0.5) * d / rows, CROPS[s3][i % 2], 0, 0.2); } B.box(w, 0.9, 0.12, 0, 0.45, d / 2, '#7a5634'); B.box(w, 0.9, 0.12, 0, 0.45, -d / 2, '#7a5634'); B.box(0.12, 0.9, d, w / 2, 0.45, 0, '#7a5634'); B.box(0.12, 0.9, d, -w / 2, 0.45, 0, '#7a5634'); return 1; }
    dock(B, w, d, fy) { const deck = 0.55; const len = Math.max(w, d), wid = Math.min(w, d); const along = d >= w; for (let i = 0; i < Math.ceil(len / 0.5); i++) { const t = -len / 2 + (i + 0.5) * 0.5; B.box(along ? wid : 0.46, 0.18, along ? 0.46 : wid, along ? 0 : t, deck, along ? t : 0, i % 3 ? '#7f5d3c' : '#6f5034', 0, 0.12); } for (let i = 0; i <= Math.floor(len / 3); i++) { const t = -len / 2 + i * 3; for (const s of [-1, 1]) B.box(0.3, 6, 0.3, along ? s * wid / 2 : t, deck - 3, along ? t : s * wid / 2, '#4a3424'); } return 1; }
    harbour(B, w, d, fy) { this.dock(B, w, Math.min(d, 5), fy); const sub = new Builder(B.THREE); this.dock(sub, Math.min(w, 5), d, fy); const o = sub.take(); B.parts.push(...o.parts); B.box(4, 2.5, 3, w * 0.3, 1.8, -d * 0.2, '#8a6440'); return 3; }
    wallLine(B, T0, l, def, ruined) {
      const G = this.G; const sc = X.FT * T0.scale; let pts = l.points.map((q) => T0.toW(q[0], q[1])); if (l.closed) pts.push(pts[0]);
      const kind = l.kind; const thick = Math.max(kind === 'fence' ? 0.15 : 0.6, (l.width || def.width) * sc * (kind === 'castle_wall' ? 0.55 : kind === 'hedge' ? 0.8 : 0.6)); const hgt = { castle_wall: 9, stone_wall: 6, palisade: 4.2, fence: 1.2, hedge: 1.9 }[kind] || 3;
      // gaps where roads cross
      const roads = []; for (const r of T0.town.lines || []) { const rd = MA.TOWN_LINES[r.kind]; if (rd && rd.group === 'roads' && r.points && r.points.length > 1) roads.push({ pts: r.points.map((q) => T0.toW(q[0], q[1])), w: (r.width || rd.width) * sc }); }
      const segs = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.1) continue; const cuts = [];
        for (const r of roads) for (let k = 0; k < r.pts.length - 1; k++) { const hit = MA.geom.segIntersect(a, b, r.pts[k], r.pts[k + 1]); if (hit) { const t = Math.hypot(hit[0] - a[0], hit[1] - a[1]) / L; const half = (r.w / 2 + (kind === 'fence' || kind === 'hedge' ? 1 : 2.5)) / L; cuts.push([t - half, t + half, hit]); } }
        cuts.sort((p, q) => p[0] - q[0]); let t0 = 0; for (const c of cuts) { if (c[0] > t0) segs.push([a, b, t0, c[0]]); if (kind === 'castle_wall' || kind === 'stone_wall') this.gateTowers(B, a, b, c, L, thick, hgt); t0 = Math.max(t0, c[1]); } if (t0 < 1) segs.push([a, b, t0, 1]);
      }
      const stone = kind === 'castle_wall' || kind === 'stone_wall'; const col = stone ? (kind === 'castle_wall' ? '#8f897e' : '#9a9387') : kind === 'hedge' ? '#3d6a2a' : '#6f5034';
      for (const [a, b, t0, t1] of segs) {
        const ax = a[0] + (b[0] - a[0]) * t0, az = a[1] + (b[1] - a[1]) * t0, bx = a[0] + (b[0] - a[0]) * t1, bz = a[1] + (b[1] - a[1]) * t1; const L = Math.hypot(bx - ax, bz - az); if (L < 0.3) continue; const yaw = Math.atan2(bx - ax, bz - az);
        const step = stone ? 3 : kind === 'palisade' ? 0.55 : kind === 'fence' ? 2.4 : 2; const n = Math.max(1, Math.ceil(L / step));
        let lastTop = 0;
        for (let k = 0; k < n; k++) {
          const ta = k / n, tb = (k + 1) / n, tm = (ta + tb) / 2; const x = ax + (bx - ax) * tm, z = az + (bz - az) * tm; const y0 = Math.min(G.heightAt(ax + (bx - ax) * ta, az + (bz - az) * ta), G.heightAt(ax + (bx - ax) * tb, az + (bz - az) * tb)); const seg = L / n;
          let hh = hgt; if (ruined && stone) hh *= 0.3 + U.hash2(Math.round(x), Math.round(z), 8) * 0.6;
          if (stone) { B.box(thick, hh + 2, seg + 0.05, x, y0 + hh / 2 - 1, z, col, yaw, 0.08); if (!ruined) for (let m = 0; m < 2; m++) { const tt = ta + (tb - ta) * (m + 0.25) / 2; B.box(thick * 1.05, 1.1, seg / 4, ax + (bx - ax) * tt, y0 + hh + 0.5, az + (bz - az) * tt, col, yaw); } }
          else if (kind === 'palisade') { const g = new B.THREE.CylinderGeometry(0.22, 0.24, hh, 5); g.translate(0, hh / 2 - 0.3, 0); const tip = new B.THREE.ConeGeometry(0.22, 0.5, 5); tip.translate(0, hh - 0.05, 0); g.translate(x, y0, z); tip.translate(x, y0, z); B.add(g, '#6a4c30', 0.15); B.add(tip, '#5a3e25', 0.1); }
          else if (kind === 'fence') { B.box(0.14, hh + 0.4, 0.14, ax + (bx - ax) * ta, y0 + hh / 2 - 0.2, az + (bz - az) * ta, col); B.box(0.08, 0.1, seg, x, y0 + hh * 0.85, z, col, yaw); B.box(0.08, 0.1, seg, x, y0 + hh * 0.45, z, col, yaw); }
          else { const g = new B.THREE.BoxGeometry(thick, hh, seg + 0.1, 2, 2, 2); g.rotateY(yaw); g.translate(x, y0 + hh / 2 - 0.1, z); B.add(g, col, 0.25); }
          lastTop = y0 + hh;
        }
        this.col.seg(ax, az, bx, bz, Math.max(0.25, thick / 2), -1e4, kind === 'fence' ? G.heightAt(ax, az) + 1.1 : lastTop + 50, { wall: true });
      }
      if (stone && !ruined) for (let i = 0; i < pts.length - (l.closed ? 1 : 0); i++) { const [x, z] = pts[i]; const y = G.heightAt(x, z); const tb = new Builder(B.THREE); const top = X.tower(tb, { r: thick * 1.6 + 1.2, h: hgt + 3, cone: kind === 'castle_wall' && i % 2 === 0, roof: '#59606c' }); const o = tb.take(new B.THREE.Matrix4().makeTranslation(x, y - 1, z)); B.parts.push(...o.parts); B.glow.push(...o.glow); this.col.circle(x, z, thick * 1.6 + 1.2, y - 5, y + top); }
    }
    gateTowers(B, a, b, cut, L, thick, hgt) { const [t0, t1, hit] = cut; const G = this.G; const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L; for (const t of [t0, t1]) { const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; const y = G.heightAt(x, z); const tb = new Builder(B.THREE); const top = X.tower(tb, { r: thick + 1.4, h: hgt + 4 }); const o = tb.take(new B.THREE.Matrix4().makeTranslation(x, y - 1, z)); B.parts.push(...o.parts); B.glow.push(...o.glow); this.col.circle(x, z, thick + 1.4, y - 5, y + top); } const gx = hit[0], gz = hit[1]; const gy = G.heightAt(gx, gz); const span = (t1 - t0) * L; const yaw = Math.atan2(ux, uz); B.box(thick * 1.2, 2.2, span, gx, gy + hgt + 0.6, gz, '#8a857a', yaw); B.box(thick * 1.3, 0.5, span, gx, gy + hgt - 0.6, gz, '#3a3430', yaw); }
    decor(B, T0, o, kitParts) {
      const G = this.G, THREE = this.THREE; const sc = X.FT * T0.scale; const [x, z] = T0.toW(o.x, o.y); const y = G.heightAt(x, z); const ang = (o.rot || 0) + T0.rot; const w = Math.max(0.4, o.w * sc), d = Math.max(0.4, o.h * sc); const V = this.E.veg; const t = o.type;
      if (G.waterAt(x, z) > y - 0.2 || (G.mask[G.sampleIndex(x, z)] & G.M.RIVER) || (G.canalAt && G.canalAt(x, z, 0.8))) return; // nothing stands in rivers or ponds
      const kit = (name, size, yo) => { const g0 = this.kitGeometry(name); if (!g0) return; const bb = g0.boundingBox; const s = size / Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z); const g = g0.clone(); g.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2); g.scale(s, s, s); g.rotateY(-ang); g.translate(x, y + (yo || 0), z); kitParts.push(g); };
      const loc = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -ang), new THREE.Vector3(1, 1, 1));
      const pb = new Builder(THREE); let solid = 0;
      switch (t) {
        case 'oak_tree': V.addExtra('oak', x, y - 0.1, z, U.clamp(w / 6, 0.6, 1.6), ang); return;
        case 'pine_tree': V.addExtra('pine', x, y - 0.1, z, U.clamp(w / 4.5, 0.6, 1.5), ang); return;
        case 'fruit_tree': V.addExtra('oak2', x, y - 0.1, z, U.clamp(w / 6, 0.5, 1.1), ang); return;
        case 'bush': V.addExtra('bush', x, y, z, U.clamp(w / 2, 0.6, 1.8), ang); return;
        case 'rock': V.addExtra('rock', x, y - 0.2, z, U.clamp(w / 2, 0.5, 1.6), ang); return;
        case 'boulder': V.addExtra('boulder', x, y - 0.4, z, U.clamp(w / 4.5, 0.5, 1.6), ang); return;
        case 'crates': kit('crate_A_big', 1.2); kit('crate_B_small', 0.8, 1.2); solid = 0.8; break;
        case 'barrels': kit('barrel', 0.9); solid = 0.5; break;
        case 'cart': kit('wheelbarrow', 3.2); solid = 1.3; break;
        case 'tent': kit('tent', Math.max(w, d)); solid = Math.max(w, d) * 0.45; break;
        case 'campfire': pb.cyl(0.9, 0.9, 0.25, 8, 0, 0, 0, '#5d5a55'); for (let i = 0; i < 4; i++) { const g = new THREE.CylinderGeometry(0.1, 0.12, 1.2, 5); g.rotateZ(Math.PI / 2); g.rotateY(i * 0.8); g.translate(0, 0.25, 0); pb.add(g, '#4a3424'); } this.fires.push({ x, y: y + 0.4, z }); break;
        case 'statue': pb.box(1.4, 1.4, 1.4, 0, 0.7, 0, '#9e998e'); pb.cyl(0.35, 0.3, 1.6, 7, 0, 1.4, 0, '#b8b2a6'); pb.add(new THREE.SphereGeometry(0.3, 7, 5).translate(0, 3.25, 0), '#b8b2a6'); pb.box(1.4, 0.18, 0.18, 0, 2.6, 0, '#b8b2a6'); pb.box(0.08, 1.6, 0.08, 0.6, 2.9, 0, '#c9c3b6'); solid = 0.8; break;
        case 'fountain': { const r = Math.max(1.2, w / 2); pb.cyl(r, r, 0.7, 14, 0, 0, 0, '#a49d90'); pb.cyl(r - 0.25, r - 0.25, 0.15, 14, 0, 0.5, 0, '#3d7fb0', 0); pb.cyl(0.3, 0.4, 2, 8, 0, 0.6, 0, '#b3ada2'); pb.cyl(0.8, 0.8, 0.2, 10, 0, 2.4, 0, '#b3ada2'); this.fountains.push({ x, y: y + 2.7, z }); solid = r; break; }
        case 'grave': pb.box(0.6, 1.0, 0.18, 0, 0.5, 0, '#8d887d'); pb.box(0.7, 0.08, 1.6, 0, 0.04, 0.9, '#5a4a36'); break;
        case 'signpost': pb.box(0.15, 2.4, 0.15, 0, 1.2, 0, '#5a3e25'); pb.box(1.2, 0.3, 0.06, 0.4, 2.0, 0, '#8a6440'); pb.box(1.0, 0.3, 0.06, -0.3, 1.6, 0, '#8a6440', 0.4); break;
        case 'lamppost': pb.box(0.14, 3.2, 0.14, 0, 1.6, 0, '#2f2b28'); pb.box(0.6, 0.08, 0.08, 0.25, 3.1, 0, '#2f2b28'); pb.box(0.32, 0.4, 0.32, 0.5, 2.8, 0, '#2f2b28'); pb.window(0.24, 0.3, 0.5, 2.8, 0.17); this.lamps.push({ x: x + 0.5 * Math.cos(-ang), y: y + 2.8, z: z + 0.5 * Math.sin(-ang) }); solid = 0.2; break;
        case 'boat': { const L = Math.max(4, w), Wd = Math.max(1.6, d); const g = new THREE.CylinderGeometry(Wd / 2, Wd / 2, L, 8, 1, false, 0, Math.PI); g.rotateZ(Math.PI / 2); g.rotateX(Math.PI); g.scale(1, 0.55, 1); const wy = Math.max(G.waterAt(x, z), y) + 0.25; g.translate(0, wy - y + 0.3, 0); pb.add(g, '#6f5034', 0.1); pb.box(L * 0.9, 0.1, Wd * 0.8, 0, wy - y + 0.25, 0, '#8a6440'); if (L > 7) { pb.box(0.2, L * 0.7, 0.2, 0, wy - y + L * 0.35, 0, '#5a3e25'); const sail = new THREE.PlaneGeometry(L * 0.45, L * 0.5); sail.translate(0, wy - y + L * 0.4, 0.1); sail.rotateY(Math.PI / 2); pb.add(sail, '#e8e0cc', 0.05); } break; }
        case 'log_pile': for (let i = 0; i < 6; i++) { const r = Math.min(0.28, d / 5), row = i < 3 ? 0 : i < 5 ? 1 : 2, col = i < 3 ? i - 1 : i < 5 ? i - 3.5 : 0; const g = new THREE.CylinderGeometry(r, r, Math.max(1.6, w), 7); g.rotateZ(Math.PI / 2); g.translate((i % 2) * 0.12, r + row * r * 1.72, col * r * 2.04); pb.add(g, i % 2 ? '#7a5434' : '#8d6640', 0.12); } solid = 0.7; break;
        case 'raft': { const wy = Math.max(G.waterAt(x, z), y) - y + 0.12, n = 7; for (let i = 0; i < n; i++) { const g = new THREE.CylinderGeometry(d / n / 2, d / n / 2, w * (i % 2 ? 0.95 : 1), 6); g.rotateZ(Math.PI / 2); g.translate(0, wy, -d / 2 + (i + 0.5) * d / n); pb.add(g, i % 2 ? '#8a6440' : '#7a5434', 0.12); } for (const q of [-0.32, 0.32]) pb.box(0.12, 0.08, d, w * q, wy + d / n / 2 + 0.03, 0, '#cdb98a'); pb.box(w * 0.7, 0.07, 0.07, 0, wy + d / n / 2 + 0.1, d * 0.2, '#5a3e25', 0.2); break; }
        case 'workbench': pb.box(w, 0.12, Math.max(0.7, d), 0, 0.92, 0, '#a07a4c'); for (const q of [-1, 1]) for (const v of [-1, 1]) pb.box(0.12, 0.9, 0.12, q * w * 0.42, 0.45, v * d * 0.35, '#6b4a2a'); pb.box(0.5, 0.08, 0.08, -w * 0.2, 1.02, 0, '#5a3e25'); pb.box(0.1, 0.14, 0.26, -w * 0.2 + 0.26, 1.04, 0, '#8a8f94'); pb.box(0.6, 0.03, 0.14, w * 0.2, 1.0, 0.1, '#9aa0a5'); solid = 0.8; break;
        case 'drying_rack': for (const q of [-1, 1]) for (const v of [-1, 1]) pb.box(0.09, 1.9, 0.09, q * w * 0.46, 0.92, v * 0.3, '#6b4a2a'); pb.box(w, 0.07, 0.07, 0, 1.75, 0, '#7a5434'); for (let i = 0; i < 7; i++) pb.box(0.16, 0.5, 0.05, -w * 0.4 + i * w * 0.133, 1.42, 0, i % 2 ? '#a9b6bb' : '#b98a5c'); solid = 0.6; break;
        case 'banner': kit('flag_red', 2.4); break;
        case 'haybale': { const g = new THREE.CylinderGeometry(0.8, 0.8, 1.4, 10); g.rotateZ(Math.PI / 2); g.translate(0, 0.8, 0); pb.add(g, '#cfae55', 0.1); solid = 0.8; break; }
        case 'crops': for (let i = 0; i < 6; i++) pb.box(w * 0.9, 0.5, 0.5, 0, 0.25, -d / 2 + (i + 0.5) * d / 6, i % 2 ? '#7f9a35' : '#9aa83c', 0, 0.2); break;
        case 'flowers': for (let i = 0; i < 10; i++) pb.add(new THREE.IcosahedronGeometry(0.18, 0).translate((U.hash2(i, 1, 2) - 0.5) * w, 0.35, (U.hash2(i, 2, 2) - 0.5) * d), ['#e0c13a', '#d65a8a', '#f2f0ea', '#8a5ad6'][i % 4]); pb.box(w, 0.25, d, 0, 0.1, 0, '#4a3a28'); break;
        default: pb.box(Math.min(w, 1.5), 1, Math.min(d, 1.5), 0, 0.5, 0, '#8a6440');
      }
      const out = pb.take(loc); B.parts.push(...out.parts); B.glow.push(...out.glow); if (solid) this.col.circle(x, z, solid, y - 1, y + 2);
    }
    // ---------- world landmarks ----------
    buildLandmarks() {
      const THREE = this.THREE, G = this.G; const parts = [], glow = [], kitParts = []; this.portals = []; this.chests = [];
      for (const lm of G.landmarks) {
        if (lm.hidden && !this.E.dm) continue; if (lm.type === 'dungeon' || lm.type === 'bridge' || lm.type === 'ford') { // bridges and fords are built as real crossings in gen.js
 this.infos.push({ kind: 'landmark', lm, x: lm.x, z: lm.z, y: lm.y, r: 8, name: lm.name }); continue; }
        const B = new Builder(THREE); const y = lm.type === 'wreck' ? Math.max(lm.y, -1.5) : lm.y; const r = U.rng(U.hashStr(lm.marker.id || lm.name)); const M = new THREE.Matrix4().makeTranslation(lm.x, y, lm.z); let rad = 4;
        const kit = (name, size, dx, dz) => { const g0 = this.kitGeometry(name); if (!g0) return; const bb = g0.boundingBox; const s = size / Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z); const g = g0.clone(); g.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2); g.scale(s, s, s); g.rotateY(r() * 6.28); g.translate(lm.x + (dx || 0), G.heightAt(lm.x + (dx || 0), lm.z + (dz || 0)), lm.z + (dz || 0)); kitParts.push(g); };
        switch (lm.type) {
          case 'pin': case 'quest': B.box(0.25, 7, 0.25, 0, 3.5, 0, '#4a3424'); B.add(new THREE.PlaneGeometry(2.4, 1.6).translate(1.25, 6.1, 0), lm.type === 'quest' ? '#2f6fb0' : '#a8282a'); B.add(new THREE.PlaneGeometry(2.4, 1.6).rotateY(Math.PI).translate(1.25, 6.1, 0), lm.type === 'quest' ? '#2f6fb0' : '#a8282a'); B.box(1.2, 0.8, 0.1, 0, 1.4, 0.2, '#8a6440'); break;
          case 'treasure': B.box(1.4, 0.8, 0.9, 0, 0.4, 0, '#7a4f26'); B.box(1.45, 0.12, 0.95, 0, 0.55, 0, '#c9a227'); const lid = new THREE.CylinderGeometry(0.45, 0.45, 1.4, 8, 1, false, 0, Math.PI); lid.rotateZ(Math.PI / 2); lid.translate(0, 0.8, 0); B.add(lid, '#6b4421', 0.1); B.box(0.25, 0.3, 0.1, 0, 0.7, 0.47, '#e0c13a'); this.chests.push(lm); rad = 1.2; break;
          case 'danger': case 'monster': B.box(0.3, 4, 0.3, 0, 2, 0, '#4a3424'); B.add(new THREE.SphereGeometry(0.6, 7, 5).translate(0, 4.4, 0), '#e8e0cc'); B.box(0.6, 0.15, 0.15, 0, 3.6, 0.1, '#e8e0cc'); for (let i = 0; i < 3; i++) kit('tent', 4, Math.cos(i * 2.1) * 9, Math.sin(i * 2.1) * 9); this.fires.push({ x: lm.x, y: y + 0.4, z: lm.z + 4 }); B.cyl(0.9, 0.9, 0.25, 8, 0, 0, 4, '#5d5a55'); for (let i = 0; i < 16; i++) { const a = i / 16 * 6.28; const g = new THREE.ConeGeometry(0.25, 3, 5); g.translate(Math.cos(a) * 15, 1.2 + G.heightAt(lm.x + Math.cos(a) * 15, lm.z + Math.sin(a) * 15) - y, Math.sin(a) * 15); g.rotateY(0); B.add(g, '#5a3e25'); } rad = 2; break;
          case 'dragon': for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28 + r(); const g = new THREE.ConeGeometry(2 + r() * 3, 10 + r() * 16, 6); g.translate(Math.cos(a) * (16 + r() * 8), 4, Math.sin(a) * (16 + r() * 8)); B.add(g, '#4a4440', 0.15); } for (let i = 0; i < 7; i++) { const g = new THREE.TorusGeometry(4.5 - i * 0.3, 0.3, 5, 10, Math.PI); g.translate(0, 0, i * 1.6 - 5); B.add(g, '#e6dfcc', 0.05); } B.add(new THREE.SphereGeometry(1.6, 8, 6).scale(1.6, 1, 1).translate(0, 1, -8), '#e6dfcc'); this.fires.push({ x: lm.x + 6, y: y + 0.4, z: lm.z + 6, big: true }); for (let i = 0; i < 12; i++) B.box(0.4, 0.3, 0.4, (r() - 0.5) * 12, 0.15, (r() - 0.5) * 12, '#e0c13a'); rad = 6; break;
          case 'camp': kit('tent', 4.5, 3, 0); kit('tent', 4, -3, 2); B.cyl(0.9, 0.9, 0.25, 8, 0, 0, -3, '#5d5a55'); this.fires.push({ x: lm.x, y: y + 0.4, z: lm.z - 3 }); kit('crate_A_big', 1.2, 1, -6); kit('barrel', 0.9, 2.5, -5.5); rad = 2; break;
          case 'battle': for (let i = 0; i < 14; i++) { const a = r() * 6.28, d = r() * 14; const px = Math.cos(a) * d, pz = Math.sin(a) * d; const py = G.heightAt(lm.x + px, lm.z + pz) - y; B.box(0.08, 1.4, 0.08, px, py + 0.5, pz, '#9da3a8', r(), 0); B.box(0.4, 0.06, 0.08, px, py + 0.9, pz, '#5a3e25'); } for (let i = 0; i < 4; i++) kit('flag_red', 2.5, (r() - 0.5) * 16, (r() - 0.5) * 16); kit('weaponrack', 1.6, 2, 2); break;
          case 'portal': { const g = new THREE.TorusGeometry(3.4, 0.55, 8, 20); g.translate(0, 3.9, 0); B.add(g, '#6e6a78', 0.15); B.box(6, 0.6, 2, 0, 0.3, 0, '#5f5b68'); this.portals.push({ x: lm.x, y: y + 3.9, z: lm.z }); rad = 3.5; break; }
          case 'tower': kit('building_tower_A_blue', 7); this.col.circle(lm.x, lm.z, 3.5, y - 2, y + 15); break;
          case 'waterfall': for (let i = 0; i < 5; i++) B.add(new THREE.DodecahedronGeometry(3 + r() * 2, 0).translate((i - 2) * 3.5, 2 + r() * 4, -2), '#7d7970', 0.12); B.add(new THREE.PlaneGeometry(4, 9).translate(0, 4.5, 1.3), '#cfe8f2', 0.1, true); break;
          case 'shrine': for (let i = 0; i < 10; i++) { const a = i / 10 * 6.28; const hh = 4 + r() * 1.5; B.box(1.2, hh, 0.8, Math.cos(a) * 9, hh / 2 - 0.3, Math.sin(a) * 9, '#8f8b82', -a, 0.12); if (i % 2 === 0) B.box(1.2, 0.7, 4, Math.cos(a + 0.31) * 9, hh + 0.2, Math.sin(a + 0.31) * 9, '#8a867d', -a - 0.31 + Math.PI / 2, 0.1); this.col.circle(lm.x + Math.cos(a) * 9, lm.z + Math.sin(a) * 9, 0.8, y - 1, y + hh); } B.box(2.4, 1, 1.4, 0, 0.5, 0, '#7d7970'); rad = 1.5; break;
          case 'wreck': { const g = new THREE.CylinderGeometry(3, 3, 16, 10, 1, true, 0, Math.PI); g.rotateZ(Math.PI / 2); g.rotateX(Math.PI); g.scale(1, 0.7, 1); g.rotateZ(0.25); g.rotateY(r() * 6); g.translate(0, 1.2, 0); B.add(g, '#5f4630', 0.15); B.box(0.4, 10, 0.4, 2, 4, 0, '#4a3424', 0, 0); B.box(0.4, 7, 0.4, -4, 2, 1, '#4a3424'); rad = 6; break; }
          case 'lighthouse': { for (let i = 0; i < 6; i++) B.cyl(3.2 - i * 0.3, 3.2 - (i + 1) * 0.3, 3.5, 12, 0, i * 3.5, 0, i % 2 ? '#c03a2e' : '#f0ebe0', 0.03); B.cyl(1.8, 1.8, 2.4, 10, 0, 21, 0, '#3a3633'); B.add(new THREE.CylinderGeometry(1.5, 1.5, 2, 10).translate(0, 22.2, 0), '#ffe9a0', 0, true); B.cone(2.2, 2.4, 10, 0, 23.4, 0, '#2f2b28'); this.lighthouses = this.lighthouses || []; this.lighthouses.push({ x: lm.x, y: y + 22.2, z: lm.z }); rad = 3.5; this.col.circle(lm.x, lm.z, 3.3, y - 2, y + 25); break; }
          default: B.box(0.25, 5, 0.25, 0, 2.5, 0, '#4a3424');
        }
        const out = B.take(M); parts.push(...out.parts); glow.push(...out.glow); if (rad && lm.type !== 'tower' && lm.type !== 'lighthouse' && lm.type !== 'shrine') this.col.circle(lm.x, lm.z, rad * 0.4, y - 2, y + 3);
        this.infos.push({ kind: 'landmark', lm, x: lm.x, z: lm.z, y, r: Math.max(6, rad + 3), name: lm.name });
      }
      // volcano craters glow
      for (const v of G.volcanoes) { const g = new THREE.CircleGeometry(v.craterR * 0.75, 20); g.rotateX(-Math.PI / 2); g.translate(v.x, G.heightAt(v.x, v.z) + 0.6, v.z); glow.push(prep(THREE, g, '#ff5a14')); this.fires.push({ x: v.x, y: G.heightAt(v.x, v.z) + 2, z: v.z, volcano: true, r: v.craterR }); }
      const grp = new THREE.Group(); grp.name = 'landmarks';
      if (parts.length) { const m = new THREE.Mesh(THREE.BufferGeometryUtils.mergeGeometries(parts), this.E.mats.vcol); m.castShadow = true; m.receiveShadow = true; grp.add(m); }
      if (glow.length) grp.add(new THREE.Mesh(THREE.BufferGeometryUtils.mergeGeometries(glow), this.E.mats.glowAlways));
      if (kitParts.length) { const m = new THREE.Mesh(THREE.BufferGeometryUtils.mergeGeometries(kitParts), this.E.mats.kit); m.castShadow = true; grp.add(m); }
      this.group.add(grp);
    }
    buildCaveMouths() {
      const THREE = this.THREE, G = this.G; const parts = [], dark = [];
      for (const c of G.caves) {
        const B = new Builder(THREE); const r = U.rng(c.seed); const back = 3.5; const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw); const cx = c.x - fx * back, cz = c.z - fz * back; const y = G.heightAt(c.x, c.z);
        const M = new THREE.Matrix4().compose(new THREE.Vector3(cx, y, cz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), c.yaw), new THREE.Vector3(1, 1, 1));
        // arch of boulders around a dark mouth (local +z faces out of the hill)
        for (let i = 0; i <= 8; i++) { const a = Math.PI * i / 8; const rr = 2.8 + r() * 1.4; B.add(new THREE.DodecahedronGeometry(rr, 0).translate(Math.cos(a) * 5.2, Math.sin(a) * 5.4 + 0.5, (r() - 0.5) * 1.5), i % 2 ? '#6f6b63' : '#7f7a70', 0.15); }
        for (let i = 0; i < 6; i++) B.add(new THREE.DodecahedronGeometry(3 + r() * 3, 0).translate((r() - 0.5) * 14, 7 + r() * 4, -3 - r() * 4), '#76726a', 0.15);
        B.box(0.2, 2.2, 0.2, 3.4, 1.1, 1.8, '#4a3424'); B.box(0.2, 2.2, 0.2, -3.4, 1.1, 1.8, '#4a3424');
        const out = B.take(M); parts.push(...out.parts);
        const hole = new THREE.CircleGeometry(4.4, 16, 0, Math.PI); hole.scale(1, 1.1, 1); hole.translate(0, 0.2, -0.3); hole.applyMatrix4(M); dark.push(prep(THREE, hole, '#050404'));
        const tun = new THREE.CylinderGeometry(4.2, 4.2, 6, 12, 1, true, Math.PI / 2, Math.PI); tun.rotateX(Math.PI / 2); tun.translate(0, 0.2, -3); tun.applyMatrix4(M); dark.push(prep(THREE, tun, '#0d0b0a'));
        this.col.seg(cx + Math.cos(c.yaw) * 5.5, cz - Math.sin(c.yaw) * 5.5, cx + Math.cos(c.yaw) * 7, cz - Math.sin(c.yaw) * 7, 2.5, y - 5, y + 10); this.col.seg(cx - Math.cos(c.yaw) * 5.5, cz + Math.sin(c.yaw) * 5.5, cx - Math.cos(c.yaw) * 7, cz + Math.sin(c.yaw) * 7, 2.5, y - 5, y + 10);
        this.fires.push({ x: c.x + Math.cos(c.yaw) * 3.4 + fx * 1.8, y: y + 2.3, z: c.z - Math.sin(c.yaw) * 3.4 + fz * 1.8, torch: true }); this.fires.push({ x: c.x - Math.cos(c.yaw) * 3.4 + fx * 1.8, y: y + 2.3, z: c.z + Math.sin(c.yaw) * 3.4 + fz * 1.8, torch: true });
        this.infos.push({ kind: 'cave', cave: c, x: c.x, z: c.z, y, r: 6, name: c.name });
      }
      if (parts.length) { const m = new THREE.Mesh(THREE.BufferGeometryUtils.mergeGeometries(parts), this.E.mats.vcol); m.castShadow = true; m.receiveShadow = true; this.group.add(m); }
      if (dark.length) { const m = new THREE.Mesh(THREE.BufferGeometryUtils.mergeGeometries(dark), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: true })); this.group.add(m); }
    }
    update(pos) { for (const g of this.group.children) if (g.userData && g.userData.r) g.visible = Math.hypot(g.userData.x - pos.x, g.userData.z - pos.z) < g.userData.r + this.E.quality.townDist; }
  }
  X.Towns = Towns;
})(window.MA = window.MA || {});
