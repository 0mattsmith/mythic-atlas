/* D&D Map Builder - 3D Explore: trees, rocks, plants (instanced, two levels of detail) and GPU grass */
'use strict';
(function (MA) {
  const X = MA.X; const U = MA.util; const T = MA.T;

  // ---------- procedural low-poly plant geometry (flat shaded, vertex coloured) ----------
  function jitterGeo(THREE, g, amt, seed) { g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position; const key = (x, y, z) => Math.round(x * 100) + ',' + Math.round(y * 100) + ',' + Math.round(z * 100); const off = {}; for (let i = 0; i < p.count; i++) { const k = key(p.getX(i), p.getY(i), p.getZ(i)); if (!off[k]) { const h = U.hash2(Math.round(p.getX(i) * 97 + seed), Math.round(p.getZ(i) * 89 + p.getY(i) * 31), seed); off[k] = [(h - 0.5) * amt, (U.hash2(i, 3, seed) - 0.5) * amt * 0.6, (U.hash2(seed, Math.round(p.getY(i) * 77), 5) - 0.5) * amt]; } const o = off[k]; p.setXYZ(i, p.getX(i) + o[0], p.getY(i) + o[1], p.getZ(i) + o[2]); } return g; }
  function colorFaces(THREE, g, base, vary, seed, topCol, topY) {
    g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position; const n = p.count; const col = new Float32Array(n * 3); const c = new THREE.Color(base), ct = topCol ? new THREE.Color(topCol) : null, tmp = new THREE.Color();
    for (let f = 0; f < n; f += 3) { const v = 1 + (U.hash2(f, seed, 9) - 0.5) * vary; const cy = (p.getY(f) + p.getY(f + 1) + p.getY(f + 2)) / 3; tmp.copy(c); if (ct && cy > topY) tmp.lerp(ct, U.clamp((cy - topY) * 1.5, 0, 1)); for (let q = 0; q < 3; q++) { col[(f + q) * 3] = tmp.r * v; col[(f + q) * 3 + 1] = tmp.g * v; col[(f + q) * 3 + 2] = tmp.b * v; } }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.deleteAttribute('uv'); g.computeVertexNormals(); return g;
  }
  const merge = (THREE, list) => { const out = THREE.BufferGeometryUtils.mergeGeometries(list.map((g) => { g = g.index ? g.toNonIndexed() : g; if (g.attributes.uv) g.deleteAttribute('uv'); return g; })); list.forEach((g) => g.dispose()); return out; };
  function blob(THREE, r, detail, x, y, z, sx, sy, sz, col, seed, vary) { let g = new THREE.IcosahedronGeometry(r, detail); g.scale(sx || 1, sy || 1, sz || 1); g = jitterGeo(THREE, g, r * 0.28, seed); g.translate(x, y, z); return colorFaces(THREE, g, col, vary || 0.22, seed); }
  function trunk(THREE, r0, r1, h, col, seg, seed, bend) { let g = new THREE.CylinderGeometry(r1, r0, h, seg || 6, 2); g.translate(0, h / 2, 0); if (bend) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = p.getY(i) / h; p.setX(i, p.getX(i) + bend * t * t); } } return colorFaces(THREE, g, col, 0.15, seed || 1); }

  X.buildPlantGeos = function (THREE) {
    const P = {}; const bark = '#5b4330', barkD = '#3e2d20';
    const oak = (lo, leaf, leaf2, s, seed) => { const parts = [trunk(THREE, 0.42 * s, 0.26 * s, 3.4 * s, bark, lo ? 5 : 7, seed)]; if (lo) parts.push(blob(THREE, 2.6 * s, 0, 0, 4.6 * s, 0, 1.1, 0.9, 1.1, leaf, seed)); else { const n = 5; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + seed, rr = i === 0 ? 0 : 1.5 * s; parts.push(blob(THREE, (i === 0 ? 2.3 : 1.7) * s, 1, Math.cos(a) * rr, (i === 0 ? 5.2 : 4.0 + (i % 2) * 0.9) * s, Math.sin(a) * rr, 1, 0.85, 1, i % 2 ? leaf2 : leaf, seed + i)); } } return merge(THREE, parts); };
    const pine = (lo, col, snow, s, seed) => { const parts = [trunk(THREE, 0.32 * s, 0.18 * s, 3 * s, barkD, 5, seed)]; const tiers = lo ? 2 : 4; for (let i = 0; i < tiers; i++) { const t = i / tiers; const r = (2.6 - t * 1.9) * s, hh = (lo ? 5.5 : 3.6) * s; let g = new THREE.ConeGeometry(r, hh, lo ? 6 : 8, 1); if (!lo) g = jitterGeo(THREE, g, 0.25 * s, seed + i); g.translate(0, (2.2 + t * 6.2 + hh / 2) * s * (lo ? 0.9 : 1), 0); parts.push(colorFaces(THREE, g, col, 0.18, seed + i, snow, (2.6 + t * 6.2 + hh * 0.35) * s)); } return merge(THREE, parts); };
    P.oak = { hi: oak(false, '#4d7a2a', '#5d8c31', 1, 1), lo: oak(true, '#507d2c', '#507d2c', 1, 1), r: 0.45, h: 7 };
    P.oak2 = { hi: oak(false, '#6a8a2c', '#7b9a33', 0.9, 7), lo: oak(true, '#70902f', '#70902f', 0.9, 7), r: 0.4, h: 6.5 };
    P.ancient = { hi: oak(false, '#2f5521', '#3c6428', 1.9, 3), lo: oak(true, '#335a24', '#335a24', 1.9, 3), r: 0.9, h: 13 };
    P.pine = { hi: pine(false, '#2e5a2c', null, 1, 2), lo: pine(true, '#2e5a2c', null, 1, 2), r: 0.35, h: 11 };
    P.snowpine = { hi: pine(false, '#2f5236', '#f1f5f8', 1, 4), lo: pine(true, '#5f7f75', '#eef3f6', 1, 4), r: 0.35, h: 11 };
    { const parts = [trunk(THREE, 0.2, 0.13, 6, '#e8e4dc', 6, 5)]; const pp = parts[0].attributes.position, pc = parts[0].attributes.color; for (let i = 0; i < pp.count; i += 3) if (U.hash2(i, 1, 5) < 0.25) for (let q = 0; q < 3; q++) pc.setXYZ(i + q, 0.12, 0.11, 0.1);
      for (let i = 0; i < 4; i++) { const a = i * 1.7; parts.push(blob(THREE, 1.25, 1, Math.cos(a) * 0.7, 5.2 + i * 0.6, Math.sin(a) * 0.7, 1, 1.1, 1, i % 2 ? '#8db347' : '#9cc04d', 50 + i)); }
      const lo = merge(THREE, [trunk(THREE, 0.2, 0.13, 6, '#e8e4dc', 4, 5), blob(THREE, 1.7, 0, 0, 6, 0, 1, 1.3, 1, '#94b94a', 5)]);
      P.birch = { hi: merge(THREE, parts), lo, r: 0.22, h: 8 }; }
    { const mk = (lo) => { const parts = [trunk(THREE, 0.38, 0.2, 5, '#6b5f53', lo ? 4 : 6, 8, 0.3)]; const nb = lo ? 2 : 5; for (let i = 0; i < nb; i++) { const a = i * 2.2, L = 1.8 + (i % 3) * 0.6; let g = new THREE.CylinderGeometry(0.05, 0.14, L, 4); g.translate(0, L / 2, 0); g.rotateZ(0.8 + (i % 2) * 0.3); g.rotateY(a); g.translate(0, 2.4 + i * 0.5, 0); parts.push(colorFaces(THREE, g, '#62574b', 0.1, 9 + i)); } return merge(THREE, parts); }; P.dead = { hi: mk(false), lo: mk(true), r: 0.35, h: 6 }; }
    { const mk = (lo) => { const parts = [trunk(THREE, 0.5, 0.35, 3.2, bark, 6, 11, 0.2), blob(THREE, 3, lo ? 0 : 1, 0, 4.6, 0, 1.2, 0.6, 1.2, '#55702e', 11)]; if (!lo) for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283; let g = new THREE.ConeGeometry(0.6, 3.2, 4); g.rotateX(Math.PI); g.translate(Math.cos(a) * 2.6, 2.9, Math.sin(a) * 2.6); parts.push(colorFaces(THREE, g, '#62803a', 0.2, 20 + i)); } return merge(THREE, parts); }; P.willow = { hi: mk(false), lo: mk(true), r: 0.5, h: 6 }; }
    { const mk = (lo) => { const parts = []; const seg = lo ? 3 : 6; for (let i = 0; i < seg; i++) { const t0 = i / seg, t1 = (i + 1) / seg, hh = 7.5 / seg; let g = new THREE.CylinderGeometry(0.2 - t1 * 0.06, 0.26 - t0 * 0.06, hh * 1.05, 6); g.translate(1.3 * t0 * t0 + 0.0, i * hh + hh / 2, 0); parts.push(colorFaces(THREE, g, i % 2 ? '#8a7350' : '#7a6444', 0.1, 30 + i)); }
      const top = [1.3, 7.5]; const nf = lo ? 5 : 8; for (let i = 0; i < nf; i++) { const a = i / nf * 6.283; let g = new THREE.BoxGeometry(0.9, 0.08, 4); g.translate(0, 0, 2); const p = g.attributes.position; for (let k = 0; k < p.count; k++) { const z = p.getZ(k); p.setY(k, p.getY(k) - z * z * 0.09); p.setX(k, p.getX(k) * (1 - z / 4.5)); } g.rotateY(a); g.translate(top[0], top[1], 0); parts.push(colorFaces(THREE, g, '#4c8a34', 0.2, 40 + i)); }
      return merge(THREE, parts); }; P.palm = { hi: mk(false), lo: mk(true), r: 0.3, h: 8 }; }
    { const mk = (lo) => { const s = lo ? 5 : 8; const parts = [trunk(THREE, 0.42, 0.38, 4.2, '#4f7d3a', s, 12)]; const arm = (side, y, hh) => { let g = new THREE.CylinderGeometry(0.26, 0.26, 1.1, s); g.rotateZ(Math.PI / 2); g.translate(side * 0.8, y, 0); parts.push(colorFaces(THREE, g, '#4f7d3a', 0.1, 13)); let g2 = new THREE.CylinderGeometry(0.24, 0.26, hh, s); g2.translate(side * 1.3, y + hh / 2 - 0.1, 0); parts.push(colorFaces(THREE, g2, '#56853f', 0.1, 14)); }; arm(1, 2.2, 1.6); arm(-1, 2.8, 1.2); return merge(THREE, parts); }; P.cactus = { hi: mk(false), lo: mk(true), r: 0.45, h: 4.5 }; }
    P.bush = { hi: merge(THREE, [blob(THREE, 0.9, 1, 0, 0.6, 0, 1.2, 0.8, 1.1, '#4a7429', 60), blob(THREE, 0.7, 1, 0.7, 0.5, 0.3, 1, 0.8, 1, '#5a8532', 61)]), lo: blob(THREE, 1.0, 0, 0, 0.6, 0, 1.3, 0.8, 1.2, '#4f7a2c', 62), r: 0, h: 1.3 };
    P.rock = { hi: merge(THREE, [blob(THREE, 1.1, 1, 0, 0.45, 0, 1.3, 0.75, 1, '#8a867d', 70, 0.12), blob(THREE, 0.6, 0, 0.9, 0.25, 0.4, 1, 0.7, 1, '#7d7970', 71, 0.12)]), lo: blob(THREE, 1.2, 0, 0, 0.4, 0, 1.3, 0.7, 1, '#85817a', 72, 0.1), r: 1.1, h: 1.2, rock: true };
    P.darkrock = { hi: blob(THREE, 1.2, 1, 0, 0.5, 0, 1.2, 0.85, 1, '#3b3634', 80, 0.15), lo: blob(THREE, 1.2, 0, 0, 0.5, 0, 1.2, 0.85, 1, '#3b3634', 81, 0.1), r: 1.1, h: 1.3, rock: true };
    P.boulder = { hi: blob(THREE, 2.2, 1, 0, 1.1, 0, 1.2, 0.9, 1.05, '#8f8b82', 90, 0.12), lo: blob(THREE, 2.2, 0, 0, 1.1, 0, 1.2, 0.9, 1.05, '#8f8b82', 91, 0.1), r: 2.4, h: 2.8, rock: true };
    for (const k in P) { P[k].hi.computeBoundingSphere(); P[k].lo.computeBoundingSphere(); }
    return P;
  };

  // biome -> [type, probability per 16 m^2 candidate]
  const TABLE = {};
  const tb = (key, list) => { TABLE[T[key]] = list; };
  tb('forest', [['oak', 0.2], ['pine', 0.11], ['birch', 0.07], ['oak2', 0.05], ['bush', 0.06], ['rock', 0.006]]);
  tb('ancient', [['ancient', 0.13], ['oak', 0.08], ['pine', 0.06], ['bush', 0.07], ['boulder', 0.006]]);
  tb('grass', [['oak', 0.008], ['oak2', 0.004], ['bush', 0.02], ['rock', 0.003], ['birch', 0.003]]);
  tb('plains', [['oak2', 0.003], ['bush', 0.007], ['rock', 0.002]]);
  tb('hills', [['oak', 0.015], ['pine', 0.025], ['rock', 0.02], ['bush', 0.02], ['boulder', 0.003]]);
  tb('mountains', [['pine', 0.045], ['rock', 0.05], ['boulder', 0.01]]);
  tb('snow', [['snowpine', 0.045], ['rock', 0.008]]);
  tb('tundra', [['snowpine', 0.014], ['rock', 0.03], ['boulder', 0.004]]);
  tb('desert', [['cactus', 0.01], ['rock', 0.008], ['dead', 0.001]]);
  tb('dunes', [['cactus', 0.0015]]);
  tb('swamp', [['willow', 0.06], ['dead', 0.04], ['bush', 0.03]]);
  tb('marsh', [['willow', 0.025], ['bush', 0.03], ['dead', 0.006]]);
  tb('beach', [['palm', 0.02], ['rock', 0.003]]);
  tb('cliffs', [['rock', 0.09], ['boulder', 0.02], ['pine', 0.025]]);
  tb('volcanic', [['darkrock', 0.05], ['dead', 0.01]]);
  tb('farmland', [['oak', 0.0015], ['bush', 0.003]]);
  tb('valley', [['oak', 0.04], ['birch', 0.03], ['bush', 0.04], ['oak2', 0.02]]);
  tb('lake', []);

  class Vegetation {
    constructor(E) {
      const THREE = E.THREE; this.E = E; this.G = E.G; this.THREE = THREE;
      this.geos = X.buildPlantGeos(THREE); this.types = Object.keys(this.geos); this.typeIdx = {}; this.types.forEach((t, i) => { this.typeIdx[t] = i; });
      this.VC = 128; this.TILE = 512; this.chunks = new Map(); this.tiles = new Map(); this.extra = []; // extra = town trees (added before chunks are generated)
      this.uniforms = { uTime: E.uTime, uPlayer: { value: new THREE.Vector3() }, uHi: { value: 170 }, uFar: { value: 1100 } };
      this.matHi = this.makeMat(true); this.matLo = this.makeMat(false);
      this.group = new THREE.Group(); this.group.name = 'vegetation'; E.scene.add(this.group);
      this.hi = {}; this.hiAnchor = null;
      // snow pines on beaches would be odd: palms only where it is warm (no snow nearby)
    }
    makeMat(hi) {
      const THREE = this.THREE; const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }); const u = this.uniforms;
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, u);
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform vec3 uPlayer; uniform float uHi; uniform float uFar;')
          .replace('#include <begin_vertex>', `#include <begin_vertex>
  vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  float pd = distance(ip.xz, uPlayer.xz);
  ${hi ? 'float keep = step(pd, uHi);' : 'float keep = step(uHi, pd) * (1.0 - smoothstep(uFar * 0.85, uFar, pd)); transformed *= mix(0.0, 1.0, keep > 0.0 ? clamp((uFar - pd) / (uFar * 0.15), 0.0, 1.0) : 0.0);'}
  float sway = sin(uTime * 1.3 + ip.x * 0.11 + ip.z * 0.07) * 0.5 + sin(uTime * 2.1 + ip.z * 0.13) * 0.25;
  float hf = max(0.0, transformed.y - 1.5); transformed.x += sway * hf * hf * 0.004; transformed.z += sway * hf * hf * 0.003;
  if (keep < 0.5) transformed = vec3(0.0);`);
      };
      return m;
    }
    // deterministic scatter of one 128 m chunk
    chunk(ci, cj) {
      const key = ci + ',' + cj; let c = this.chunks.get(key); if (c) return c;
      const G = this.G, M = G.M, VC = this.VC; const STEP = 4; const items = []; // [type, x, y, z, scale, rot]
      const x0 = ci * VC, z0 = cj * VC;
      for (let gz = 0; gz < VC / STEP; gz++) for (let gx = 0; gx < VC / STEP; gx++) {
        const hx = ci * 64 + gx, hz = cj * 64 + gz; const r1 = U.hash2(hx, hz, 101), r2 = U.hash2(hx, hz, 202);
        const x = x0 + (gx + r1) * STEP, z = z0 + (gz + r2) * STEP; if (x < 0 || z < 0 || x > G.sizeX || z > G.sizeZ) continue;
        const k = G.sampleIndex(x, z); const m = G.mask[k]; if (m & (M.ROAD | M.RIVER | M.LAKE | M.BUILD | M.NOVEG | M.PLAZA)) continue;
        let b = G.biome[k]; if (b === 255) continue; if (m & M.WOODS) b = T.forest;
        const list = TABLE[b]; if (!list || !list.length) continue; let p = U.hash2(hx, hz, 303); const dens = (m & M.TOWN) && !(m & M.WOODS) ? 0.08 : 1;
        // clumping: forests have glades
        const cl = 0.55 + 0.9 * (G.nz(x / 90, z / 90) * 0.5 + 0.5); p /= cl * dens;
        let type = null; for (const [t, pr] of list) { if (p < pr) { type = t; break; } p -= pr; }
        if (!type) continue; const y = G.heightAt(x, z); if (y < 0.5) continue; if (G.wl[k] > y - 0.4) continue;
        const def = this.geos[type]; const sl = G.slopeAt(x, z); if (!def.rock && sl > 0.75) continue; if (type === 'pine' && y > 300) continue; if (type === 'snowpine' && y > 360) continue;
        const s = (def.rock ? 0.5 + U.hash2(hx, hz, 404) * 1.6 : 0.75 + U.hash2(hx, hz, 404) * 0.55);
        items.push([this.typeIdx[type], x, y - (def.rock ? 0.3 * s : 0.15), z, s, U.hash2(hx, hz, 505) * 6.283]);
      }
      c = { items }; this.chunks.set(key, c); return c;
    }
    addExtra(type, x, y, z, s, rot) { this.extra.push([this.typeIdx[type], x, y, z, s, rot]); }
    itemsNear(x, z, R, out) { const VC = this.VC; for (let cj = Math.floor((z - R) / VC); cj <= Math.floor((z + R) / VC); cj++) for (let ci = Math.floor((x - R) / VC); ci <= Math.floor((x + R) / VC); ci++) { if (ci < 0 || cj < 0) continue; for (const it of this.chunk(ci, cj).items) out.push(it); } return out; }
    extraTile(ti, tj) { if (!this._extraByTile) { this._extraByTile = new Map(); for (const it of this.extra) { const k = Math.floor(it[1] / this.TILE) + ',' + Math.floor(it[3] / this.TILE); if (!this._extraByTile.has(k)) this._extraByTile.set(k, []); this._extraByTile.get(k).push(it); } } return this._extraByTile.get(ti + ',' + tj) || []; }
    extraNear(x, z, R, out) { const T0 = this.TILE; for (let tj = Math.floor((z - R) / T0); tj <= Math.floor((z + R) / T0); tj++) for (let ti = Math.floor((x - R) / T0); ti <= Math.floor((x + R) / T0); ti++) for (const it of this.extraTile(ti, tj)) out.push(it); return out; }
    buildInstanced(items, geoKey, castShadow) {
      const THREE = this.THREE; const by = this.types.map(() => []); for (const it of items) by[it[0]].push(it); const meshes = []; const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
      by.forEach((list, ti) => {
        if (!list.length) return; const def = this.geos[this.types[ti]]; const mesh = new THREE.InstancedMesh(geoKey === 'hi' ? def.hi : def.lo, geoKey === 'hi' ? this.matHi : this.matLo, list.length);
        let minx = 1e9, minz = 1e9, maxx = -1e9, maxz = -1e9, miny = 1e9, maxy = -1e9;
        list.forEach((it, i) => { q.setFromAxisAngle(up, it[5]); s.set(it[4], it[4], it[4]); p.set(it[1], it[2], it[3]); m4.compose(p, q, s); mesh.setMatrixAt(i, m4); minx = Math.min(minx, it[1]); maxx = Math.max(maxx, it[1]); minz = Math.min(minz, it[3]); maxz = Math.max(maxz, it[3]); miny = Math.min(miny, it[2]); maxy = Math.max(maxy, it[2] + def.h * it[4] * 1.6); });
        mesh.instanceMatrix.needsUpdate = true; mesh.castShadow = !!castShadow; mesh.receiveShadow = geoKey === 'hi';
        const bb = new THREE.Box3(new THREE.Vector3(minx - 8, miny - 2, minz - 8), new THREE.Vector3(maxx + 8, maxy + 2, maxz + 8)); mesh.boundingBox = bb; mesh.boundingSphere = bb.getBoundingSphere(new THREE.Sphere()); mesh.frustumCulled = true; mesh.matrixAutoUpdate = false;
        meshes.push(mesh);
      });
      return meshes;
    }
    update(pos, force) {
      const q = this.E.quality; this.uniforms.uPlayer.value.copy(pos); this.uniforms.uFar.value = q.treeDist; this.uniforms.uHi.value = q.treeHi;
      // far tiles
      const TL = this.TILE, R = q.treeDist + TL * 0.75; let built = 0;
      for (const [k, t] of this.tiles) { if (Math.hypot(t.x - pos.x, t.z - pos.z) > R + TL) { for (const m of t.meshes) { this.group.remove(m); m.dispose(); } this.tiles.delete(k); } }
      const want = [];
      for (let tj = Math.floor((pos.z - R) / TL); tj <= Math.floor((pos.z + R) / TL); tj++) for (let ti = Math.floor((pos.x - R) / TL); ti <= Math.floor((pos.x + R) / TL); ti++) {
        if (ti < 0 || tj < 0 || ti * TL > this.G.sizeX || tj * TL > this.G.sizeZ) continue; const k = ti + ',' + tj; if (this.tiles.has(k)) continue; const cx = (ti + 0.5) * TL, cz = (tj + 0.5) * TL; const d = Math.hypot(cx - pos.x, cz - pos.z); if (d > R) continue; want.push([d, ti, tj, k, cx, cz]);
      }
      want.sort((a, b) => a[0] - b[0]);
      for (const [, ti, tj, k, cx, cz] of want) {
        if (!force && built >= 1) break; const items = []; const n = TL / this.VC; for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const c = this.chunk(ti * n + a, tj * n + b); for (const it of c.items) items.push(it); } for (const it of this.extraTile(ti, tj)) items.push(it);
        const meshes = this.buildInstanced(items, 'lo', false); meshes.forEach((m) => this.group.add(m)); this.tiles.set(k, { x: cx, z: cz, meshes }); built++;
      }
      // near, detailed set
      if (force || !this.hiAnchor || Math.hypot(this.hiAnchor.x - pos.x, this.hiAnchor.z - pos.z) > 25) {
        this.hiAnchor = { x: pos.x, z: pos.z }; const RH = q.treeHi + 40; const items = []; this.itemsNear(pos.x, pos.z, RH, items); this.extraNear(pos.x, pos.z, RH, items);
        const near = items.filter((it) => Math.hypot(it[1] - pos.x, it[3] - pos.z) < RH);
        if (this.hiMeshes) for (const m of this.hiMeshes) { this.group.remove(m); m.dispose(); }
        this.hiMeshes = this.buildInstanced(near, 'hi', q.shadows); this.hiMeshes.forEach((m) => this.group.add(m));
      }
    }
    // colliders near a point: [x, z, r, top]
    colliders(x, z, R, out) { const items = []; this.itemsNear(x, z, R, items); this.extraNear(x, z, R, items); for (const it of items) { const def = this.geos[this.types[it[0]]]; if (!def.r) continue; const r = def.r * it[4]; if (Math.abs(it[1] - x) > R + r || Math.abs(it[3] - z) > R + r) continue; out.push({ x: it[1], z: it[3], r: def.rock ? r * 0.9 : r, top: it[2] + (def.rock ? def.h * it[4] * 0.75 : 50), rock: !!def.rock }); } return out; }
    dispose() { for (const [, t] of this.tiles) for (const m of t.meshes) m.dispose(); if (this.hiMeshes) this.hiMeshes.forEach((m) => m.dispose()); for (const k in this.geos) { this.geos[k].hi.dispose(); this.geos[k].lo.dispose(); } this.matHi.dispose(); this.matLo.dispose(); }
  }
  X.Vegetation = Vegetation;

  // ---------- GPU grass: instances laid on a grid around the camera, heights and density read from textures ----------
  class Grass {
    constructor(E) {
      const THREE = E.THREE, G = E.G; this.E = E;
      // allowed-mask texture (no grass on roads, water, under buildings)
      const M = G.M; const a = new Uint8Array(G.NX * G.NZ); for (let k = 0; k < a.length; k++) { const m = G.mask[k]; a[k] = (m & (M.ROAD | M.RIVER | M.LAKE | M.BUILD | M.PLAZA | M.NOVEG)) || G.wl[k] > G.h[k] - 0.2 ? 0 : (m & M.TOWN ? 150 : 255); }
      { const NX = G.NX, wet = (q) => G.wl[q] > G.h[q] - 0.2 || (G.mask[q] & (M.RIVER | M.LAKE)); const b = a.slice(); for (let k = NX; k < a.length - NX; k++) if (b[k] && (wet(k - 1) || wet(k + 1) || wet(k - NX) || wet(k + NX))) a[k] = Math.min(a[k], 40); } // bare banks along the water
      this.maskTex = new THREE.DataTexture(a, G.NX, G.NZ, THREE.RedFormat); this.maskTex.magFilter = THREE.LinearFilter; this.maskTex.minFilter = THREE.LinearFilter; this.maskTex.unpackAlignment = 1; this.maskTex.needsUpdate = true;
      // clump of blades
      const pos = [], nrm = [], tip = []; const blades = 7; const rr = U.rng(77);
      for (let b = 0; b < blades; b++) { const a2 = rr() * Math.PI, ox = (rr() - 0.5) * 0.7, oz = (rr() - 0.5) * 0.7, hgt = 0.45 + rr() * 0.45, w = 0.07 + rr() * 0.04, lean = (rr() - 0.5) * 0.35; const cx = Math.cos(a2) * w, cz = Math.sin(a2) * w;
        const P0 = [ox - cx, 0, oz - cz], P1 = [ox + cx, 0, oz + cz], P2 = [ox + lean * 0.5 - cx * 0.5, hgt * 0.6, oz + lean * 0.3 - cz * 0.5], P3 = [ox + lean * 0.5 + cx * 0.5, hgt * 0.6, oz + lean * 0.3 + cz * 0.5], P4 = [ox + lean, hgt, oz + lean * 0.6];
        const tri = (A, B, C, ta, tb, tc) => { pos.push(...A, ...B, ...C); tip.push(ta, tb, tc); for (let q = 0; q < 3; q++) nrm.push(0, 1, 0); }; tri(P0, P1, P2, 0, 0, 0.6); tri(P1, P3, P2, 0, 0.6, 0.6); tri(P2, P3, P4, 0.6, 0.6, 1); }
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('tip', new THREE.Float32BufferAttribute(tip, 1));
      this.geo = g; this.setDensity(E.quality.grass);
      const t = E.terrain; this.u = { uTime: E.uTime, heightTex: { value: t.heightTex }, splatA: { value: t.splatA }, splatB: { value: t.splatB }, splatC: { value: t.splatC }, maskTex: { value: this.maskTex }, mScale: { value: new THREE.Vector2(1 / (G.SP * G.NX), 1 / (G.SP * G.NZ)) }, mOff: { value: new THREE.Vector2(0.5 / G.NX, 0.5 / G.NZ) }, hScale: { value: new THREE.Vector2(1 / ((G.NX - 1) * G.SP), 1 / ((G.NZ - 1) * G.SP)) }, splatRes: t.uniforms.splatRes, splatScale: t.uniforms.splatScale, uCenter: { value: new THREE.Vector2() }, uSpacing: { value: 0.6 }, uGrid: { value: this.N }, uPlayer: { value: new THREE.Vector3() }, matCol: t.uniforms.matCol, snowLine: t.uniforms.snowLine };
      const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, color: 0xffffff }); const u = this.u;
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, u);
        sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute float tip; uniform float uTime; uniform sampler2D heightTex, splatA, splatB, splatC, maskTex; uniform vec2 hScale, splatRes, uCenter, mScale, mOff; uniform float splatScale, uSpacing, uGrid; uniform vec3 uPlayer; uniform vec3 matCol[12];
varying vec3 vGCol; varying float vTip;
uniform float snowLine;
float gh(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
  float id = float(gl_InstanceID); vec2 cell = vec2(mod(id, uGrid), floor(id / uGrid)) - uGrid * 0.5;
  vec2 wp = (floor(uCenter / uSpacing) + cell) * uSpacing; float r1 = gh(wp), r2 = gh(wp + 17.3), r3 = gh(wp + 51.7);
  wp += (vec2(r1, r2) - 0.5) * uSpacing * 1.6;
  vec2 suv = (wp * splatScale + 0.5) / splatRes; vec4 A = texture2D(splatA, suv), B = texture2D(splatB, suv), C = texture2D(splatC, suv);
  float msk = texture2D(maskTex, wp * mScale + mOff).r; msk = smoothstep(0.25, 0.75, msk) * msk; float hgt = texture2D(heightTex, wp * hScale).r;
  // field crops follow the same patchwork as the terrain shader
  vec2 fp = vec2(wp.x * 0.8 + wp.y * 0.6, -wp.x * 0.6 + wp.y * 0.8); float hv = fract(sin(dot(floor(fp / vec2(46.0, 30.0)), vec2(127.1, 311.7))) * 43758.5453);
  float lush = A.r + A.g * 0.8 + A.b * 0.35 + B.r * 0.7 + B.a * 0.15 + C.r * (hv < 0.66 ? 1.0 : 0.0) + C.a * 0.2;
  lush *= (1.0 - B.g) * (1.0 - smoothstep(snowLine - 115.0, snowLine - 75.0, hgt));
  float d = distance(wp, uPlayer.xz); float R = uGrid * uSpacing * 0.5;
  float dens = lush * msk * (1.0 - smoothstep(R * 0.6, R * 0.95, d));
  float hy = 1.0;
  hy *= 1.0 + A.g * 0.5 + B.r * 1.4 + C.r * (hv < 0.33 ? 1.6 : 0.2) - B.a * 0.4;
  hy *= 0.7 + r3 * 0.6;
  // bend away from the player
  vec2 away = wp - uPlayer.xz; float pd = length(away); float push = (1.0 - smoothstep(0.0, 1.6, pd)) * step(abs(hgt - uPlayer.y), 2.0);
  float keep = step(r3, dens * 1.6) * step(0.002, dens) * step(0.35, hgt); // r3 can round to exactly 0 far from the origin
  transformed.y *= hy; transformed *= keep; // culled blades collapse to a point (no flat specks on snow or sand)
  float w = sin(uTime * 1.7 + wp.x * 0.35 + wp.y * 0.2) * 0.12 + sin(uTime * 3.3 + wp.y * 0.9) * 0.04;
  transformed.xz += (vec2(w, w * 0.6) + (pd > 0.01 ? away / pd : vec2(0.0)) * push * 0.6) * tip * tip * hy * keep;
  float ca = r1 * 6.283; transformed.xz = mat2(cos(ca), -sin(ca), sin(ca), cos(ca)) * transformed.xz;
  transformed.xz += wp; transformed.y += hgt - 0.05;
  // colour like the ground beneath, lighter at the tips
  vec3 base = (matCol[0] * A.r + matCol[1] * A.g * 1.1 + matCol[2] * A.b * 1.6 + matCol[4] * B.r * 1.4 + matCol[7] * B.a + (hv < 0.33 ? vec3(0.62, 0.48, 0.12) : vec3(0.20, 0.33, 0.07)) * C.r + matCol[0] * C.a * 0.8) / max(0.001, A.r + A.g + A.b + B.r + B.a + C.r + C.a);
  vGCol = base * (0.85 + r2 * 0.3); vTip = tip;
  if (r2 > 0.985 && A.r + A.g > 0.5) vGCol = r1 > 0.5 ? vec3(0.9, 0.8, 0.15) : r1 > 0.25 ? vec3(0.85, 0.85, 0.9) : vec3(0.55, 0.3, 0.75);`)
          .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = vec3(0.0, 1.0, 0.0);');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGCol; varying float vTip;').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);').replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( vGCol * (0.55 + 0.6 * vTip), opacity );');
      };
      this.mat = m; this.mesh = new THREE.Mesh(this.geo, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; E.scene.add(this.mesh);
    }
    setDensity(q) { this.N = Math.round(q); this.geo.instanceCount = this.N * this.N; if (this.u) this.u.uGrid.value = this.N; }
    update(pos) { this.u.uCenter.value.set(pos.x, pos.z); this.u.uPlayer.value.copy(pos); this.mesh.visible = this.N > 0; }
    dispose() { this.geo.dispose(); this.mat.dispose(); this.maskTex.dispose(); }
  }
  X.Grass = Grass;
})(window.MA = window.MA || {});
