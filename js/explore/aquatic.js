/* D&D Map Builder - 3D Explore: life in the water around the hero.
   Waving water weed and reeds on river, lake and sea beds, lily pads on calm water, and shoals of fish
   that swim lazy loops. Everything is placed in a ring around the player and refreshed as they travel. */
'use strict';
(function (MA) {
  const X = MA.X = MA.X || {}; const U = MA.util;
  const R = 64, STEP = 2.2, MAXW = 2600, MAXR = 1400, MAXL = 500, MAXF = 70;

  class Aquatic {
    constructor(E) {
      const THREE = this.THREE = E.THREE; this.E = E; this.G = E.G; this.center = null; this.fish = [];
      this.uTime = E.uTime;
      const sway = (m, amp) => { m.onBeforeCompile = (sh) => { sh.uniforms.uTime = E.uTime; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
          vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          #else
          vec3 ip = vec3(0.0);
          #endif
          float hgt = max(0.0, position.y); transformed.x += sin(uTime * 1.3 + ip.x * 0.7 + ip.z * 0.3 + hgt * 0.8) * ${amp} * hgt; transformed.z += cos(uTime * 1.1 + ip.z * 0.6 + hgt * 0.7) * ${amp} * 0.6 * hgt;`); }; return m; };
      // water weed: a few twisted ribbons, 1 m tall (scaled per instance to the water depth)
      { const pos = []; for (let b = 0; b < 4; b++) { const a = b * 1.57 + 0.3, ox = Math.cos(a) * 0.12, oz = Math.sin(a) * 0.12; const n = 5; for (let i = 0; i < n; i++) { const y0 = i / n, y1 = (i + 1) / n, w0 = 0.07 * (1 - y0 * 0.6), w1 = 0.07 * (1 - y1 * 0.6); const t0 = a + y0 * 1.6, t1 = a + y1 * 1.6; const P = (y, w, t, s) => [ox + Math.cos(t) * w * s, y, oz + Math.sin(t) * w * s]; pos.push(...P(y0, w0, t0, -1), ...P(y0, w0, t0, 1), ...P(y1, w1, t1, 1), ...P(y0, w0, t0, -1), ...P(y1, w1, t1, 1), ...P(y1, w1, t1, -1)); } }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
        this.weed = new THREE.InstancedMesh(g, sway(new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide }), 0.09), MAXW); }
      // reeds: thin cones poking out of the shallows, with a brown seed head
      { const parts = []; for (let i = 0; i < 6; i++) { const a = i * 1.05, r0 = 0.18 * ((i % 3) + 1) / 3; let c = new THREE.ConeGeometry(0.03, 1, 3, 1); c.translate(Math.cos(a) * r0, 0.5, Math.sin(a) * r0); parts.push(X.paint(THREE, c, '#6f8f3a', 0.15)); if (i % 2 === 0) { const h = new THREE.CylinderGeometry(0.035, 0.035, 0.18, 4); h.translate(Math.cos(a) * r0, 0.82, Math.sin(a) * r0); parts.push(X.paint(THREE, h, '#5a3a20')); } }
        const g = THREE.BufferGeometryUtils.mergeGeometries(parts); this.reed = new THREE.InstancedMesh(g, sway(new THREE.MeshLambertMaterial({ vertexColors: true }), 0.05), MAXR); }
      // lily pads with the odd flower
      { const pad = new THREE.CircleGeometry(0.45, 9, 0.35, Math.PI * 2 - 0.5); pad.rotateX(-Math.PI / 2); const parts = [X.paint(THREE, pad, '#4f7f2c', 0.1)]; const fl = new THREE.ConeGeometry(0.12, 0.14, 6); fl.translate(0.1, 0.07, 0.05); parts.push(X.paint(THREE, fl, '#f2c6d8'));
        const g = THREE.BufferGeometryUtils.mergeGeometries(parts.map((p) => p.index ? p.toNonIndexed() : p)); this.lily = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), MAXL); }
      // fish: a squashed body and a tail fin, tinted per fish
      { const body = new THREE.SphereGeometry(0.5, 8, 5); body.scale(0.32, 0.4, 1); const tail = new THREE.ConeGeometry(0.22, 0.4, 4); tail.rotateX(-Math.PI / 2); tail.scale(0.25, 1, 1); tail.translate(0, 0, -0.62); const fin = new THREE.ConeGeometry(0.1, 0.25, 3); fin.translate(0, 0.22, -0.05);
        const g = THREE.BufferGeometryUtils.mergeGeometries([body.toNonIndexed(), tail.toNonIndexed(), fin.toNonIndexed()]); this.fishMesh = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ color: '#ffffff' }), MAXF); this.fishMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }
      this.group = new THREE.Group(); this.weed.setColorAt(0, new THREE.Color(1, 1, 1)); this.fishMesh.setColorAt(0, new THREE.Color(1, 1, 1));
      for (const m of [this.weed, this.reed, this.lily, this.fishMesh]) { m.count = 0; m.frustumCulled = false; this.group.add(m); } this.weed.receiveShadow = true; this.reed.castShadow = true;
      E.scene.add(this.group); this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(); this.up = new THREE.Vector3(0, 1, 0); this.col = new THREE.Color();
    }
    rebuild(px, pz) {
      const G = this.G, THREE = this.THREE; const m4 = this.m4, q = this.q, v = this.v, s = this.s; let nw = 0, nr = 0, nl = 0; this.fish = [];
      const x0 = Math.floor((px - R) / STEP), x1 = Math.ceil((px + R) / STEP), z0 = Math.floor((pz - R) / STEP), z1 = Math.ceil((pz + R) / STEP);
      const weedCols = ['#3f7a3a', '#56853a', '#2f6a4a', '#6a7f2a'];
      for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
        const hsh = U.hash2(i, j, 91), h2 = U.hash2(i, j, 92), h3 = U.hash2(i, j, 93); const x = (i + h2) * STEP, z = (j + h3) * STEP;
        if ((x - px) * (x - px) + (z - pz) * (z - pz) > R * R) continue;
        const w = G.waterAt(x, z); if (w < -100) continue; const bed = G.heightAt(x, z); const d = w - bed; if (d < 0.35) continue;
        const k = G.sampleIndex(x, z); const river = !!(G.mask[k] & G.M.RIVER); const sea = bed < -0.5 && w <= 0.05 && !river;
        if (d < 1.6 && hsh < (sea ? 0.04 : 0.28) && nr < MAXR) { const hh = d + 0.6 + h2 * 0.9; m4.compose(v.set(x, bed - 0.05, z), q.setFromAxisAngle(this.up, hsh * 40), s.set(1, hh, 1)); this.reed.setMatrixAt(nr++, m4); continue; }
        if (!river && !sea && d > 0.6 && d < 4 && hsh > 0.9 && nl < MAXL) { m4.compose(v.set(x, w + 0.03, z), q.setFromAxisAngle(this.up, h2 * 6.28), s.setScalar(0.7 + h3 * 0.8)); this.lily.setMatrixAt(nl++, m4); continue; }
        if (d > 1.0 && hsh < 0.55 && nw < MAXW) { const hh = Math.min(d - 0.4, (0.5 + h2 * 1.6) * (sea ? 1.6 : 1)); m4.compose(v.set(x, bed - 0.05, z), q.setFromAxisAngle(this.up, h3 * 6.28), s.set(0.8 + h3, hh, 0.8 + h3)); this.weed.setMatrixAt(nw, m4); this.weed.setColorAt(nw, this.col.set(weedCols[(hsh * 97 | 0) % 4])); nw++; }
        if (d > 1.4 && h3 > 0.985 && this.fish.length < MAXF) { const n = 1 + Math.floor(h2 * 5); const pal = sea ? ['#8aa0b8', '#c9b46a', '#6f8fa8'] : ['#7d8a6a', '#a88a5a', '#c47a4a', '#9aa0a8']; for (let f = 0; f < n && this.fish.length < MAXF; f++) this.fish.push({ cx: x, cz: z, r: 1.5 + U.hash2(i, f, 94) * 4, a: U.hash2(i, f, 95) * 6.28, sp: (0.5 + U.hash2(f, j, 96)) * (U.hash2(i, j, 97) < 0.5 ? 1 : -1), fr: 0.25 + U.hash2(f, i, 98) * 0.5, sz: (sea ? 0.6 : 0.35) + U.hash2(j, f, 99) * 0.5, bed, w, col: pal[(f + i) % pal.length], ph: f * 1.3 }); }
      }
      this.weed.count = nw; this.reed.count = nr; this.lily.count = nl; this.fishMesh.count = this.fish.length;
      for (const m of [this.weed, this.reed, this.lily]) m.instanceMatrix.needsUpdate = true; if (this.weed.instanceColor) this.weed.instanceColor.needsUpdate = true;
      this.fish.forEach((f, idx) => this.fishMesh.setColorAt(idx, this.col.set(f.col))); if (this.fishMesh.instanceColor) this.fishMesh.instanceColor.needsUpdate = true;
    }
    update(dt, p) {
      if (this.E.cave) { this.group.visible = false; return; } this.group.visible = true;
      if (!this.center || Math.hypot(p.x - this.center.x, p.z - this.center.z) > 22) { this.center = { x: p.x, z: p.z }; this.rebuild(p.x, p.z); }
      const m4 = this.m4, q = this.q, v = this.v, s = this.s; const t = this.E.time;
      for (let i = 0; i < this.fish.length; i++) {
        const f = this.fish[i]; f.a += f.sp * dt / f.r; const x = f.cx + Math.cos(f.a) * f.r, z = f.cz + Math.sin(f.a) * f.r; const lo = f.bed + 0.4, hi = f.w - 0.35; const y = lo + (hi - lo) * (f.fr + Math.sin(t * 0.4 + f.ph) * 0.12);
        // flee from a hero who swims too close
        const dx = x - p.x, dz = z - p.z; if (dx * dx + dz * dz < 9) f.a += f.sp * dt * 3 / f.r;
        const yaw = Math.atan2(-Math.sin(f.a) * f.sp, Math.cos(f.a) * f.sp) + Math.sin(t * 9 + f.ph) * 0.18;
        m4.compose(v.set(x, y, z), q.setFromAxisAngle(this.up, yaw), s.setScalar(f.sz)); this.fishMesh.setMatrixAt(i, m4);
      }
      this.fishMesh.instanceMatrix.needsUpdate = true;
    }
    dispose() { for (const m of [this.weed, this.reed, this.lily, this.fishMesh]) { m.geometry.dispose(); m.material.dispose(); m.dispose && m.dispose(); } this.group.removeFromParent(); }
  }
  X.Aquatic = Aquatic;
})(window.MA = window.MA || {});
