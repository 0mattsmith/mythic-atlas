/* D&D Map Builder - 3D Explore: procedurally generated caves you can walk into (one per cave mouth, seeded) */
'use strict';
(function (MA) {
  const X = MA.X; const U = MA.util;
  const LOOT = ['a Potion of Healing', '37 gold pieces', 'a +1 Longsword', 'a Scroll of Fireball', 'a silver ring set with a moonstone', 'a Bag of Holding', 'an ancient dwarven map', 'a Wand of Magic Missiles', 'a dragon\'s tooth', 'Boots of Elvenkind', '112 gold pieces and a ruby', 'a Cloak of Protection', 'a jar of glowing beetles', 'a Pearl of Power'];

  class Cave {
    constructor(E, info) {
      const THREE = E.THREE; this.E = E; this.info = info; this.THREE = THREE; const r = this.r = U.rng(info.seed || 1);
      const N = this.N = 64, S = this.S = 2.4; this.size = N * S;
      // cellular automata cave
      let g = new Uint8Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) g[j * N + i] = (i < 2 || j < 2 || i >= N - 2 || j >= N - 2) ? 1 : (r() < 0.46 ? 1 : 0);
      for (let it = 0; it < 5; it++) { const n = new Uint8Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let c = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const x = i + dx, y = j + dy; c += (x < 0 || y < 0 || x >= N || y >= N) ? 1 : g[y * N + x]; } n[j * N + i] = (i < 2 || j < 2 || i >= N - 2 || j >= N - 2) ? 1 : c >= 5 ? 1 : 0; } g = n; }
      // entrance tunnel from the south edge
      const ei = N >> 1; let j = N - 2; while (j > 2) { for (let dx = -1; dx <= 1; dx++) g[j * N + ei + dx] = 0; if (g[(j - 1) * N + ei] === 0 && j < N - 8) { let open = 0; for (let dx = -2; dx <= 2; dx++) open += g[(j - 2) * N + ei + dx] === 0 ? 1 : 0; if (open >= 4) break; } j--; }
      for (let dx = -1; dx <= 1; dx++) g[(N - 1) * N + ei + dx] = 1;
      // keep the region connected to the entrance
      const dist = new Int32Array(N * N).fill(-1); const q = [(N - 3) * N + ei]; dist[q[0]] = 0; for (let h = 0; h < q.length; h++) { const c = q[h]; const x = c % N, y = (c / N) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= N || yy >= N) continue; const k = yy * N + xx; if (g[k] || dist[k] >= 0) continue; dist[k] = dist[c] + 1; q.push(k); } }
      for (let k = 0; k < N * N; k++) if (!g[k] && dist[k] < 0) g[k] = 1;
      this.grid = g; this.dist = dist;
      let far = q[0]; for (const k of q) if (dist[k] > dist[far]) far = k;
      // heights at cell corners
      const V = N + 1; const fl = new Float32Array(V * V), ce = new Float32Array(V * V); const nz = X.simplex(info.seed || 1);
      const open = (i, j) => (i >= 0 && j >= 0 && i < N && j < N && !g[j * N + i]) ? 1 : 0;
      for (let vj = 0; vj < V; vj++) for (let vi = 0; vi < V; vi++) { const o = (open(vi - 1, vj - 1) + open(vi, vj - 1) + open(vi - 1, vj) + open(vi, vj)) / 4; const x = vi * S, z = vj * S; const base = nz.fbm(x / 40, z / 40, 3) * 2.2 + nz(x / 9, z / 9) * 0.35; const ch = 5.5 + (nz.fbm(x / 30 + 9, z / 30, 2) * 0.5 + 0.5) * 6; const wall = 1 - o; fl[vj * V + vi] = base + Math.pow(wall, 1.3) * ch * 0.75 + nz(x / 3, z / 3) * 0.4 * wall; ce[vj * V + vi] = base + ch - Math.pow(wall, 0.8) * ch * 0.35 + nz(x / 4 + 5, z / 4) * 0.5; }
      this.fl = fl; this.ce = ce; this.V = V;
      // pool: the lowest open region
      let pool = null; { let best = 1e9; for (let k = 0; k < N * N; k++) if (!g[k] && dist[k] > 12) { const i = k % N, jj = (k / N) | 0; const h = fl[jj * V + i]; if (h < best) { best = h; pool = { i, j: jj, h }; } } }
      this.scene = new THREE.Scene(); this.scene.fog = new THREE.Fog('#040406', 4, 70); this.scene.background = new THREE.Color('#020203');
      this.scene.add(new THREE.AmbientLight('#4a5470', 0.35)); this.scene.add(new THREE.HemisphereLight('#3a4258', '#1a140e', 0.25));
      this.build(pool, far);
      // spawn just inside the entrance
      this.spawn = { x: ei * S + S / 2, z: (N - 4) * S, yaw: Math.PI };
      this.exit = { x: ei * S + S / 2, z: (N - 2.2) * S };
      this.torch = new THREE.PointLight('#ffb060', 14, 26, 1.5); this.scene.add(this.torch);
    }
    build(pool, far) {
      const THREE = this.THREE, N = this.N, S = this.S, V = this.V, fl = this.fl, ce = this.ce, r = this.r; const g = this.grid;
      const mkSurf = (H, up, colFn) => { const pos = new Float32Array(V * V * 3), col = new Float32Array(V * V * 3); for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) { const k = j * V + i; pos[k * 3] = i * S + (U.hash2(i, j, 3) - 0.5) * 0.8; pos[k * 3 + 1] = H[k]; pos[k * 3 + 2] = j * S + (U.hash2(i, j, 4) - 0.5) * 0.8; const c = colFn(i, j, H[k]); col[k * 3] = c[0]; col[k * 3 + 1] = c[1]; col[k * 3 + 2] = c[2]; } const idx = []; for (let j = 0; j < V - 1; j++) for (let i = 0; i < V - 1; i++) { const a = j * V + i, b = a + 1, c = a + V, d = c + 1; if (up) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c); } let geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setIndex(idx); geo = geo.toNonIndexed(); geo.computeVertexNormals(); return geo; };
      const rock = (i, j, h) => { const v = 0.7 + U.hash2(i, j, 9) * 0.3; const moss = U.hash2(i >> 2, j >> 2, 5) > 0.8 ? 1 : 0; return [0.16 * v + moss * -0.03, 0.14 * v + moss * 0.04, 0.12 * v - moss * 0.02]; };
      const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
      this.scene.add(new THREE.Mesh(mkSurf(fl, true, rock), mat)); this.scene.add(new THREE.Mesh(mkSurf(ce, false, (i, j, h) => { const v = 0.6 + U.hash2(i, j, 7) * 0.3; return [0.12 * v, 0.11 * v, 0.1 * v]; }), mat));
      // decorations: stalagmites, crystals, mushrooms, torches, bones
      const parts = [], glow = []; const B = new X.Builder(THREE); this.lights = []; this.infos = [];
      const kit = this.E.dungeonKit && this.E.settings.caveStyle !== 'classic' ? this.E.dungeonKit.batch() : null; const dungeon = !this.info.auto;
      const openCells = []; for (let k = 0; k < N * N; k++) if (!g[k]) openCells.push(k);
      const nearWall = (k) => { const i = k % N, j = (k / N) | 0; return g[k - 1] || g[k + 1] || g[k - N] || g[k + N] || (i && j && g[k - N - 1]); };
      for (const k of openCells) {
        const i = k % N, j = (k / N) | 0; const x = (i + 0.5) * S, z = (j + 0.5) * S; const y = this.groundAt(x, z), c = this.ceilAt(x, z); const h = U.hash2(i, j, 21);
        if (this.dist[k] < 4) continue;
        if (h < 0.05) { const hh = 1 + U.hash2(i, j, 22) * 2.5; B.add(new THREE.ConeGeometry(0.35 + hh * 0.12, hh, 6).translate(x, y + hh / 2 - 0.1, z), '#4a4038', 0.2); }
        else if (h < 0.1) { const hh = 0.8 + U.hash2(i, j, 23) * 2; B.add(new THREE.ConeGeometry(0.3 + hh * 0.1, hh, 6).rotateX(Math.PI).translate(x, c - hh / 2 + 0.1, z), '#3e3631', 0.2); }
        else if (h < 0.125 && nearWall(k)) { const col = U.hash2(i, j, 24) < 0.5 ? '#6ae0ff' : '#c06aff'; for (let n = 0; n < 4; n++) { const hh = 0.6 + U.hash2(i + n, j, 25) * 1.4; const gg = new THREE.OctahedronGeometry(0.25, 0); gg.scale(1, hh * 2.2, 1); gg.rotateZ((U.hash2(i, n, 26) - 0.5) * 0.9); gg.rotateY(n * 1.7); gg.translate(x + (U.hash2(n, j, 27) - 0.5) * 1.2, y + hh * 0.4, z + (U.hash2(i, n, 28) - 0.5) * 1.2); glow.push(X.paint(THREE, gg, col)); } if (this.lights.length < 14) this.lights.push({ x, y: y + 1.2, z, color: col, i: 1.2, range: 12 }); }
        else if (h < 0.15) { for (let n = 0; n < 5; n++) { const sx = x + (U.hash2(i, n, 31) - 0.5) * 1.6, sz = z + (U.hash2(n, j, 32) - 0.5) * 1.6; B.add(new THREE.CylinderGeometry(0.05, 0.06, 0.35).translate(sx, y + 0.17, sz), '#d8d0c0'); glow.push(X.paint(THREE, new THREE.SphereGeometry(0.16, 6, 4, 0, 6.3, 0, 1.6).translate(sx, y + 0.34, sz), '#7dffb0')); } }
        else if (h < 0.16) { B.add(new THREE.CapsuleGeometry(0.06, 0.6, 2, 4).rotateZ(1.4).rotateY(h * 60).translate(x, y + 0.08, z), '#d9d2c2'); B.add(new THREE.SphereGeometry(0.17, 6, 5).translate(x + 0.4, y + 0.14, z + 0.2), '#d9d2c2'); }
      }
      // torches along the main path
      let placed = 0; for (const k of openCells) { const d = this.dist[k]; if (d % 9 !== 4 || !nearWall(k) || placed > 10) continue; const i = k % N, j = (k / N) | 0; let wx = 0, wz = 0; if (g[k - 1]) wx = -1; else if (g[k + 1]) wx = 1; else if (g[k - N]) wz = -1; else wz = 1; const x = (i + 0.5 + wx * 0.42) * S, z = (j + 0.5 + wz * 0.42) * S; const y = this.groundAt((i + 0.5) * S, (j + 0.5) * S) + 2.1; if (kit) kit.put('torch_mounted', (i + 0.5 + wx * 0.5) * S, y - 1.1, (j + 0.5 + wz * 0.5) * S, Math.atan2(-wx, -wz), 1.1); else B.box(0.12, 0.7, 0.12, x, y - 0.3, z, '#4a3424'); this.lights.push({ x, y: y + 0.2, z, color: '#ff9a40', i: 1.4, range: 16, fire: true }); placed++; }
      if (kit) {
        const free = (k) => !g[k] && !g[k - 1] && !g[k + 1] && !g[k - N] && !g[k + N];
        const at = (k) => { const i = k % N, j = (k / N) | 0; const x = (i + 0.5) * S, z = (j + 0.5) * S; return [x, this.groundAt(x, z), z]; };
        // abandoned camps: a broken table, stools, crates and a candle
        const camps = openCells.filter((k) => free(k) && this.dist[k] > 8 && U.hash2(k % N, (k / N) | 0, 61) < 0.018).slice(0, dungeon ? 6 : 3);
        for (const k of camps) { const [x, y, z] = at(k); const a = r() * 6.28; const P = (nm, d, da, s) => { const px = x + Math.cos(a + da) * d, pz = z + Math.sin(a + da) * d; kit.put(nm, px, this.groundAt(px, pz), pz, a + da + r() * 0.6, s || 1.1); };
          P(r() < 0.5 ? 'table_medium_broken' : 'table_small', 0, 0); P('stool', 1.4, 0.4); P(r() < 0.5 ? 'stool' : 'chair', 1.4, 3.3); P('barrel_small_stack', 2.4, 1.6); P(r() < 0.5 ? 'box_stacked' : 'crates_stacked', 2.6, 4.4); P('bed_floor', 2.8, 2.6); P('candle_triple', 0.2, 0.1, 0.9);
          if (r() < 0.6) P('trunk_medium_A', 2.2, 5.6); if (r() < 0.5) P('keg', 1.9, -1.2);
          this.lights.push({ x, y: y + 1.6, z, color: '#ffb060', i: 0.9, range: 9, fire: true }); }
        // scattered barrels, kegs, rubble and old weapons
        for (const k of openCells) { if (this.dist[k] < 5) continue; const i = k % N, j = (k / N) | 0; const h = U.hash2(i, j, 71); if (h > (dungeon ? 0.05 : 0.025) || !free(k)) continue; const [x, y, z] = at(k);
          const nm = h < 0.008 ? 'rubble_large' : h < 0.016 ? 'rubble_half' : h < 0.024 ? 'barrel_small' : h < 0.03 ? 'keg' : h < 0.036 ? 'barrel_large' : h < 0.042 ? 'crates_stacked' : 'bottle_A_green'; kit.put(nm, x, y, z, r() * 6.28, 1.1); }
        // dungeons: pillars along the main way and banners on the walls
        if (dungeon) { let n = 0; for (const k of openCells) { if (n > 18 || this.dist[k] % 7 !== 3 || !free(k)) continue; const [x, y, z] = at(k); kit.put(n % 3 === 0 ? 'pillar_decorated' : n % 3 === 1 ? 'pillar' : 'column', x, y, z, 0, 1.2); this.solidPts = this.solidPts || []; this.solidPts.push([x, z, 0.7]); n++; }
          let b = 0; for (const k of openCells) { if (b > 10 || this.dist[k] % 11 !== 6 || !nearWall(k)) continue; const i = k % N, j = (k / N) | 0; let wx = 0, wz = 0; if (g[k - 1]) wx = -1; else if (g[k + 1]) wx = 1; else if (g[k - N]) wz = -1; else wz = 1; const x = (i + 0.5 + wx * 0.5) * S, z = (j + 0.5 + wz * 0.5) * S; kit.put(b % 2 ? 'banner_shield_red' : 'banner_patternA_red', x, this.groundAt((i + 0.5) * S, (j + 0.5) * S) + 0.2, z, Math.atan2(-wx, -wz), 1.2); b++; } }
      }
      // treasure chest at the far end
      const fi = far % N, fj = (far / N) | 0; const cx = (fi + 0.5) * S, cz = (fj + 0.5) * S, cy = this.groundAt(cx, cz);
      if (kit) { kit.put('chest_gold', cx, cy, cz, r() * 6.28, 1.3); for (let n = 0; n < 6; n++) { const a = r() * 6.28, d = 1.2 + r() * 0.8; const px = cx + Math.cos(a) * d, pz = cz + Math.sin(a) * d; if (this.solid(Math.floor(px / S), Math.floor(pz / S))) continue; kit.put(['coin_stack_large', 'coin_stack_medium', 'coin_stack_small'][n % 3], px, this.groundAt(px, pz), pz, r() * 6.28, 1.2); } }
      else { B.box(1.4, 0.8, 0.9, cx, cy + 0.4, cz, '#7a4f26'); B.box(1.45, 0.12, 0.95, cx, cy + 0.55, cz, '#c9a227'); B.add(new THREE.CylinderGeometry(0.45, 0.45, 1.4, 8, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).translate(cx, cy + 0.8, cz), '#6b4421'); }
      for (let n = 0; n < 14; n++) glow.push(X.paint(THREE, new THREE.CylinderGeometry(0.12, 0.12, 0.05, 8).translate(cx + (r() - 0.5) * 2.4, cy + 0.03, cz + (r() - 0.5) * 2.4), '#e8c040'));
      this.lights.push({ x: cx, y: cy + 1.5, z: cz, color: '#ffd76a', i: 1.0, range: 10 });
      this.chest = { x: cx, z: cz, y: cy, opened: false }; this.infos.push({ kind: 'chest', x: cx, z: cz, y: cy, r: 3, name: 'Treasure chest' });
      this.infos.push({ kind: 'exit', x: this.exitX = (N / 2 + 0.5) * S - S / 2 + S / 2, z: (N - 2.5) * S, y: 0, r: 4.5, name: 'Way out' });
      // pool
      if (pool) { const R = 8; const wy = pool.h + 0.9; const geo = new THREE.CircleGeometry(R, 24); geo.rotateX(-Math.PI / 2); geo.translate((pool.i + 0.5) * S, wy, (pool.j + 0.5) * S); this.scene.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: '#0d3a4a', emissive: '#0a3a48', emissiveIntensity: 0.6, transparent: true, opacity: 0.85 }))); this.pool = { x: (pool.i + 0.5) * S, z: (pool.j + 0.5) * S, y: wy, r: R }; }
      // daylight at the mouth
      const sh = new THREE.Mesh(new THREE.ConeGeometry(4, 12, 16, 1, true), new THREE.MeshBasicMaterial({ color: '#fff2c8', transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); sh.rotation.x = -Math.PI / 2 + 0.25; sh.position.set((N / 2 + 0.5) * S - S / 2 + S / 2, this.groundAt((N / 2) * S, (N - 2) * S) + 3, (N - 1.5) * S); this.scene.add(sh);
      const dl = new THREE.PointLight('#cfe4ff', 18, 30, 1.2); dl.position.set((N / 2) * S, this.groundAt((N / 2) * S, (N - 2) * S) + 3, (N - 1) * S); this.scene.add(dl);
      const o = B.take(); parts.push(...o.parts);
      if (parts.length) { const m = new THREE.Mesh(THREE.BufferGeometryUtils.mergeGeometries(parts), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })); this.scene.add(m); }
      if (glow.length) this.scene.add(new THREE.Mesh(THREE.BufferGeometryUtils.mergeGeometries(glow), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })));
      if (kit) kit.finish(this.scene);
      this.pl = []; for (let i = 0; i < 7; i++) { const l = new THREE.PointLight('#ff9a40', 0, 14, 1.6); this.scene.add(l); this.pl.push(l); }
      this.fires = this.lights.filter((l) => l.fire);
    }
    hAt(H, x, z) { const S = this.S, V = this.V; let u = x / S, v = z / S; u = U.clamp(u, 0, V - 1.001); v = U.clamp(v, 0, V - 1.001); const i = u | 0, j = v | 0, fx = u - i, fz = v - j, k = j * V + i; const a = H[k] + (H[k + 1] - H[k]) * fx, b = H[k + V] + (H[k + V + 1] - H[k + V]) * fx; return a + (b - a) * fz; }
    groundAt(x, z) { return this.hAt(this.fl, x, z); }
    ceilAt(x, z) { return this.hAt(this.ce, x, z); }
    solid(i, j) { const N = this.N; return i < 0 || j < 0 || i >= N || j >= N || this.grid[j * N + i] === 1; }
    collide(p, R) { const S = this.S; if (this.solidPts) for (const [x, z, r0] of this.solidPts) { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz), m = R + r0; if (d < m && d > 1e-4) { p.x = x + dx / d * m; p.z = z + dz / d * m; } } const ci = Math.floor(p.x / S), cj = Math.floor(p.z / S); for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const i = ci + di, j = cj + dj; if (!this.solid(i, j)) continue; const x0 = i * S, z0 = j * S; const qx = U.clamp(p.x, x0, x0 + S), qz = U.clamp(p.z, z0, z0 + S); const dx = p.x - qx, dz = p.z - qz; const d = Math.hypot(dx, dz); const m = R + 0.35; if (d < m) { if (d > 1e-4) { p.x = qx + dx / d * m; p.z = qz + dz / d * m; } else { p.x = (ci + 0.5) * S; p.z = (cj + 0.5) * S; } } } }
    clampCam(head, dir, dist) { for (let i = 1; i <= 12; i++) { const t = i / 12 * dist; const x = head.x + dir.x * t, y = head.y + dir.y * t, z = head.z + dir.z * t; if (this.solid(Math.floor(x / this.S), Math.floor(z / this.S)) || y > this.ceilAt(x, z) - 0.4 || y < this.groundAt(x, z) + 0.3) return Math.max(0.8, t - 0.7); } return dist; }
    update(dt) {
      const E = this.E, p = E.player.pos; this.torch.position.set(p.x + Math.sin(E.player.yaw) * 0.4, p.y + 2.1, p.z + Math.cos(E.player.yaw) * 0.4); this.torch.intensity = 12 + Math.sin(E.time * 13) * 0.8 + Math.sin(E.time * 7.3) * 0.6;
      const near = this.lights.map((l) => [Math.hypot(l.x - p.x, l.z - p.z), l]).sort((a, b) => a[0] - b[0]);
      this.pl.forEach((L, i) => { const n = near[i]; if (!n) { L.intensity = 0; return; } const l = n[1]; L.position.set(l.x, l.y, l.z); L.color.set(l.color); L.distance = l.range; L.intensity = l.i * 10 * (l.fire ? 0.85 + Math.random() * 0.3 : 1); });
      if (E.fx && this.fires) for (const f of this.fires) if (Math.random() < dt * 20 && Math.hypot(f.x - p.x, f.z - p.z) < 40) this.E.fx.emit(this.E.fx.p, { x: f.x, y: f.y, z: f.z, vx: 0, vy: 1.2, vz: 0, life: 0.5, r: 1, g: 0.5, b: 0.1, s: 0.4, grav: -0.3 });
    }
    loot() { if (this.chest.opened) return null; this.chest.opened = true; const r = this.r; return [LOOT[Math.floor(r() * LOOT.length)], LOOT[Math.floor(r() * LOOT.length)]]; }
    dispose() { this.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && !o.userData.keepMat) o.material.dispose(); }); }
  }
  X.Cave = Cave;
  // KayKit Dungeon Remastered props (CC0): parsed once, batched per cave into one mesh per material
  class DungeonKit {
    constructor(THREE, gltf) {
      this.THREE = THREE; this.mods = {}; this.mats = {}; gltf.scene.updateMatrixWorld(true);
      for (const root of gltf.scene.children) { const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(); const list = [];
        root.traverse((o) => { if (!o.isMesh) return; const key = o.material.name || 'm'; if (!this.mats[key]) this.mats[key] = new THREE.MeshLambertMaterial({ map: o.material.map || null, color: o.material.color ? o.material.color.clone() : 0xffffff });
          let gg = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); const ng = new THREE.BufferGeometry(); for (const a of ['position', 'normal', 'uv']) { const s = gg.attributes[a]; if (!s) continue; const arr = new Float32Array(s.count * s.itemSize); for (let i = 0; i < s.count; i++) for (let c = 0; c < s.itemSize; c++) arr[i * s.itemSize + c] = s.getComponent(i, c); ng.setAttribute(a, new THREE.BufferAttribute(arr, s.itemSize)); }
          if (!ng.attributes.uv) ng.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(ng.attributes.position.count * 2), 2)); ng.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)); list.push({ key, g: ng }); });
        this.mods[root.name] = list; }
    }
    batch() { const kit = this, THREE = this.THREE, out = {}; const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
      return { put(name, x, y, z, ry, s) { const L = kit.mods[name]; if (!L) return; m.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, ry || 0), new THREE.Vector3(s || 1, s || 1, s || 1)); for (const p of L) (out[p.key] = out[p.key] || []).push(p.g.clone().applyMatrix4(m)); },
        finish(scene) { for (const k in out) { const g = THREE.BufferGeometryUtils.mergeGeometries(out[k]); out[k].forEach((x) => x.dispose()); const mesh = new THREE.Mesh(g, kit.mats[k]); mesh.userData.keepMat = true; scene.add(mesh); } } };
    }
  }
  X.DungeonKit = DungeonKit;
})(window.MA = window.MA || {});
