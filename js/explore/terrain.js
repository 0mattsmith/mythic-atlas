/* D&D Map Builder - 3D Explore: terrain chunks with LOD, splat shading, water (sea, lakes, rivers), roads and bridges */
'use strict';
(function (MA) {
  const X = MA.X; const U = MA.util;

  // tileable noise texture (R,G,B,A = four independent fbm layers) used for ground detail and water
  X.makeDetailTexture = function (THREE, size = 256) {
    const data = new Uint8Array(size * size * 4);
    for (let c = 0; c < 4; c++) {
      const r = U.rng(1234 + c * 77); const oct = [8, 16, 32, 64]; const layers = oct.map((g) => { const a = new Float32Array(g * g); for (let i = 0; i < a.length; i++) a[i] = r(); return { g, a }; });
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        let v = 0, amp = 1, n = 0;
        for (const L of layers) { const u = x / size * L.g, w = y / size * L.g; const x0 = Math.floor(u), y0 = Math.floor(w); const fx = u - x0, fy = w - y0; const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy); const g = L.g; const at = (i, j) => L.a[((j % g + g) % g) * g + ((i % g + g) % g)]; const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx, b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx; v += (a + (b - a) * sy) * amp; n += amp; amp *= 0.5; }
        data[(y * size + x) * 4 + c] = Math.round(v / n * 255);
      }
    }
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
  };

  const MAT_COLORS = ['#4e8a2a', '#9c9a48', '#34491c', '#d8bd7e', '#4f4a2c', '#f4f7fb', '#3a3532', '#8d8c72', '#a18c4a', '#7f7a72', '#7c6f54', '#7d6a4e'];

  class Terrain {
    constructor(E) {
      const THREE = E.THREE, G = E.G; this.E = E; this.G = G; this.THREE = THREE;
      this.CH = 64; this.cx = Math.ceil((G.NX - 1) / this.CH); this.cz = Math.ceil((G.NZ - 1) / this.CH);
      this.group = new THREE.Group(); this.group.name = 'terrain'; E.scene.add(this.group);
      this.chunks = []; for (let j = 0; j < this.cz; j++) for (let i = 0; i < this.cx; i++) this.chunks.push({ i, j, lod: 0, mesh: null, minY: 0, maxY: 0 });
      for (const c of this.chunks) this.chunkBounds(c);
      this.indexCache = {};
      // textures
      const sp = G.splat; const mk = (arr) => { const t = new THREE.DataTexture(arr, sp.SX, sp.SZ, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
      this.splatA = mk(sp.A); this.splatB = mk(sp.B); this.splatC = mk(sp.C);
      const half = new Uint16Array(G.NX * G.NZ); for (let k = 0; k < half.length; k++) half[k] = THREE.DataUtils.toHalfFloat(G.h[k]);
      this.heightTex = new THREE.DataTexture(half, G.NX, G.NZ, THREE.RedFormat, THREE.HalfFloatType); this.heightTex.magFilter = THREE.LinearFilter; this.heightTex.minFilter = THREE.LinearFilter; this.heightTex.needsUpdate = true;
      this.detail = E.detailTex;
      this.material = this.makeMaterial();
      this.update(E.camera.position, true);
    }
    chunkBounds(c) { const G = this.G; let mn = 1e9, mx = -1e9; for (let j = c.j * this.CH; j <= Math.min(G.NZ - 1, (c.j + 1) * this.CH); j += 2) for (let i = c.i * this.CH; i <= Math.min(G.NX - 1, (c.i + 1) * this.CH); i += 2) { const v = G.h[j * G.NX + i]; if (v < mn) mn = v; if (v > mx) mx = v; } c.minY = mn - 2; c.maxY = mx + 2; c.x = (c.i + 0.5) * this.CH * G.SP; c.z = (c.j + 0.5) * this.CH * G.SP; }
    makeMaterial() {
      const THREE = this.THREE, G = this.G, E = this.E;
      const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
      const u = this.uniforms = {
        splatA: { value: this.splatA }, splatB: { value: this.splatB }, splatC: { value: this.splatC }, detailTex: { value: this.detail },
        splatRes: { value: new THREE.Vector2(G.splat.SX, G.splat.SZ) }, splatScale: { value: 1 / (2 * G.SP) }, matCol: { value: MAT_COLORS.map((c) => new THREE.Color(c)) },
        snowLine: { value: 265 }, uTime: E.uTime,
      };
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, u);
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWN;')
          .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vWPos; varying vec3 vWN; uniform sampler2D splatA, splatB, splatC, detailTex; uniform vec2 splatRes; uniform float splatScale; uniform vec3 matCol[12]; uniform float snowLine; uniform float uTime;
float hsh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 lavaGlow = vec3(0.0);
vec3 terrainColor() {
  vec2 uv = (vWPos.xz * splatScale + 0.5) / splatRes;
  vec4 A = texture2D(splatA, uv), B = texture2D(splatB, uv), C = texture2D(splatC, uv);
  vec4 d1 = texture2D(detailTex, vWPos.xz / 31.0), d2 = texture2D(detailTex, vWPos.xz / 7.7), d3 = texture2D(detailTex, vWPos.xz / 233.0), d4 = texture2D(detailTex, vWPos.xz / 1.9);
  float slope = 1.0 - clamp(vWN.y, 0.0, 1.0);
  vec3 grass = matCol[0] * (0.82 + 0.36 * d1.r) * mix(vec3(1.0), vec3(1.18, 1.08, 0.72), smoothstep(0.45, 0.75, d3.r)) * (0.92 + 0.16 * d4.g);
  vec3 dry = matCol[1] * (0.85 + 0.3 * d1.g) * (0.9 + 0.2 * d4.r);
  vec3 forest = matCol[2] * (0.75 + 0.5 * d2.r) * mix(vec3(1.0), vec3(1.25, 1.0, 0.7), d1.b * d1.b);
  vec3 sand = matCol[3] * (0.9 + 0.15 * d2.g + 0.08 * sin(vWPos.x * 0.35 + vWPos.z * 0.12 + d1.r * 6.0));
  vec3 mud = matCol[4] * (0.7 + 0.5 * d2.b);
  vec3 snow = matCol[5] * (0.92 + 0.08 * d2.r);
  vec3 ash = matCol[6] * (0.8 + 0.4 * d2.g);
  vec3 tundra = matCol[7] * (0.8 + 0.35 * d1.a) * mix(vec3(1.0), vec3(0.85, 0.95, 1.05), d2.b);
  // farmland: patchwork fields with furrows
  vec2 fp = vec2(vWPos.x * 0.8 + vWPos.z * 0.6, -vWPos.x * 0.6 + vWPos.z * 0.8);
  vec2 cell = floor(fp / vec2(46.0, 30.0)); float hv = hsh(cell);
  vec3 crop = hv < 0.33 ? vec3(0.78, 0.66, 0.30) : hv < 0.66 ? vec3(0.42, 0.55, 0.20) : vec3(0.48, 0.36, 0.22);
  crop = crop * crop; // to linear-ish
  float furrow = 0.85 + 0.15 * sin((hv > 0.5 ? fp.x : fp.y) * 2.4);
  vec2 fe = fract(fp / vec2(46.0, 30.0)); float hedge = 1.0 - smoothstep(0.0, 0.03, min(min(fe.x, 1.0 - fe.x), min(fe.y, 1.0 - fe.y)));
  vec3 farm = mix(crop * furrow * (0.9 + 0.2 * d2.r), matCol[2] * 0.9, hedge * 0.8);
  vec3 rock = matCol[9] * (0.7 + 0.45 * d2.r) * (0.88 + 0.24 * fract(vWPos.y / 2.7 + d1.r * 1.5));
  vec3 lakebed = matCol[10] * (0.8 + 0.3 * d2.g);
  // worn earth / cobbles in towns
  vec2 cb = vWPos.xz / 0.9; cb.x += mod(floor(cb.y), 2.0) * 0.5; vec2 cf = fract(cb); float stone = smoothstep(0.0, 0.12, min(min(cf.x, 1.0 - cf.x), min(cf.y, 1.0 - cf.y)));
  vec3 worn = matCol[11] * (0.8 + 0.3 * d2.r);
  vec3 cobble = mix(vec3(0.17, 0.16, 0.14), vec3(0.42, 0.40, 0.37) * (0.75 + 0.5 * hsh(floor(cb))), stone);
  worn = mix(worn, cobble, smoothstep(0.45, 0.65, C.a));
  float ws = A.r + A.g + A.b + A.a + B.r + B.g + B.b + B.a + C.r + C.g + C.b + C.a + 1e-4;
  vec3 col = (grass * A.r + dry * A.g + forest * A.b + sand * A.a + mud * B.r + snow * B.g + ash * B.b + tundra * B.a + farm * C.r + rock * C.g + lakebed * C.b + worn * C.a) / ws;
  // beaches at sea level
  float beach = (1.0 - smoothstep(1.2, 2.6, vWPos.y + d1.r * 1.2)) * (1.0 - C.a) * (1.0 - C.b);
  col = mix(col, matCol[3] * (0.9 + 0.2 * d2.r), beach * (1.0 - B.g));
  // rock on steep slopes, snow on high ground
  float rk = smoothstep(0.32, 0.55, slope + (d1.r - 0.5) * 0.18 + C.g * 0.12);
  col = mix(col, rock, rk);
  float sn = smoothstep(snowLine - 25.0, snowLine + 15.0, vWPos.y + (d3.g - 0.5) * 70.0) * (1.0 - smoothstep(0.5, 0.75, slope));
  sn = max(sn, B.g * (1.0 - smoothstep(0.62, 0.85, slope)));
  col = mix(col, snow, sn);
  // under water: darker, sandy
  float uw = smoothstep(0.0, -3.0, vWPos.y);
  col = mix(col, mix(lakebed, matCol[3] * 0.8, 0.5) * (0.75 + 0.3 * d2.r), uw);
  // volcanic glow in cracks
  float crack = smoothstep(0.82, 0.9, d2.b) * B.b; lavaGlow = vec3(1.0, 0.28, 0.04) * crack * 2.5;
  return col;
}`)
          .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( terrainColor(), opacity );')
          .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive + lavaGlow;');
      };
      return m;
    }
    indexFor(n) { // n = quads per side; grid (n+1)^2 + skirt ring
      if (this.indexCache[n]) return this.indexCache[n]; const idx = []; const V = n + 1;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * V + i, b = a + 1, c = a + V, d = c + 1; idx.push(a, c, b, b, c, d); }
      // skirt: border vertices duplicated after the grid in order: top row, right col, bottom row, left col
      const ring = []; for (let i = 0; i < n; i++) ring.push(i); for (let j = 0; j < n; j++) ring.push(j * V + n); for (let i = n; i > 0; i--) ring.push(n * V + i); for (let j = n; j > 0; j--) ring.push(j * V);
      const base = V * V; for (let r = 0; r < ring.length; r++) { const a = ring[r], b = ring[(r + 1) % ring.length], a2 = base + r, b2 = base + (r + 1) % ring.length; idx.push(a, b, a2, b, b2, a2); }
      const res = { idx: new (V * V + ring.length > 65535 ? Uint32Array : Uint16Array)(idx), ring }; this.indexCache[n] = res; return res;
    }
    buildChunk(c, lod) {
      const THREE = this.THREE, G = this.G; const s = lod, n = this.CH / s; const V = n + 1; const NX = G.NX, NZ = G.NZ, h = G.h, SP = G.SP;
      const { idx, ring } = this.indexFor(n); const nv = V * V + ring.length; const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3);
      const i0 = c.i * this.CH, j0 = c.j * this.CH;
      for (let jj = 0; jj < V; jj++) for (let ii = 0; ii < V; ii++) {
        const gi = Math.min(NX - 1, i0 + ii * s), gj = Math.min(NZ - 1, j0 + jj * s); const k = gj * NX + gi; const v = jj * V + ii;
        pos[v * 3] = (i0 + ii * s) * SP; pos[v * 3 + 1] = h[k]; pos[v * 3 + 2] = (j0 + jj * s) * SP;
        const hl = h[gj * NX + Math.max(0, gi - 1)], hr = h[gj * NX + Math.min(NX - 1, gi + 1)], hd = h[Math.max(0, gj - 1) * NX + gi], hu = h[Math.min(NZ - 1, gj + 1) * NX + gi];
        let nx = hl - hr, ny = 2 * SP, nz = hd - hu; const L = Math.hypot(nx, ny, nz); nor[v * 3] = nx / L; nor[v * 3 + 1] = ny / L; nor[v * 3 + 2] = nz / L;
      }
      const drop = 3 + s * 2.5;
      for (let r = 0; r < ring.length; r++) { const a = ring[r], v = V * V + r; pos[v * 3] = pos[a * 3]; pos[v * 3 + 1] = pos[a * 3 + 1] - drop; pos[v * 3 + 2] = pos[a * 3 + 2]; nor[v * 3] = nor[a * 3]; nor[v * 3 + 1] = nor[a * 3 + 1]; nor[v * 3 + 2] = nor[a * 3 + 2]; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
      const x0 = i0 * SP, z0 = j0 * SP, x1 = (i0 + this.CH) * SP, z1 = (j0 + this.CH) * SP; g.boundingBox = new THREE.Box3(new THREE.Vector3(x0, c.minY - drop, z0), new THREE.Vector3(x1, c.maxY, z1)); g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
      return g;
    }
    lodFor(d) { const q = this.E.quality; const k = q.terrainLod; return d < 260 * k ? 1 : d < 650 * k ? 2 : d < 1500 * k ? 4 : 8; }
    update(cam, all) {
      const budget = all ? 1e9 : 6; let built = 0; const list = [];
      for (const c of this.chunks) { const d = Math.max(0, Math.hypot(c.x - cam.x, c.z - cam.z) - this.CH * this.G.SP * 0.7); const want = this.lodFor(d); if (want !== c.lod) list.push([d, c, want]); }
      list.sort((a, b) => a[0] - b[0]);
      for (const [, c, want] of list) {
        if (built >= budget) break; const g = this.buildChunk(c, want);
        if (c.mesh) { c.mesh.geometry.dispose(); c.mesh.geometry = g; } else { c.mesh = new this.THREE.Mesh(g, this.material); c.mesh.receiveShadow = true; c.mesh.matrixAutoUpdate = false; c.mesh.updateMatrix(); this.group.add(c.mesh); }
        c.lod = want; built++;
      }
      return built;
    }
    dispose() { for (const c of this.chunks) if (c.mesh) c.mesh.geometry.dispose(); this.material.dispose(); [this.splatA, this.splatB, this.splatC, this.heightTex].forEach((t) => t.dispose()); }
  }
  X.Terrain = Terrain;

  // ---------------- water ----------------
  X.makeWaterMaterial = function (E, river) {
    const THREE = E.THREE, G = E.G;
    const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, sunDir: { value: new THREE.Vector3(0.3, 0.8, 0.2) }, sunCol: { value: new THREE.Color(1, 0.95, 0.85) }, skyCol: { value: new THREE.Color('#9ec9ef') }, zenCol: { value: new THREE.Color('#4a86c7') },
      deepCol: { value: new THREE.Color('#0b3550') }, shallowCol: { value: new THREE.Color('#1f8a92') }, heightTex: { value: E.terrain.heightTex }, hScale: { value: new THREE.Vector2(1 / ((G.NX - 1) * G.SP), 1 / ((G.NZ - 1) * G.SP)) },
      detailTex: { value: E.detailTex }, night: { value: 0 },
    }]);
    uniforms.uTime = E.uTime;
    const m = new THREE.ShaderMaterial({
      uniforms, fog: true, transparent: true, depthWrite: true, defines: river ? { RIVER: 1 } : {},
      vertexShader: `
        #include <common>
        #include <fog_pars_vertex>
        attribute float flow; varying vec3 vW; varying vec2 vUv; varying float vFlow; uniform float uTime;
        void main() {
          vUv = uv; vFlow = flow; vec3 p = position;
          #ifndef RIVER
          p.y += (sin(p.x * 0.05 + uTime * 0.9) * cos(p.z * 0.043 + uTime * 0.7)) * 0.18;
          #endif
          vec4 wp = modelMatrix * vec4(p, 1.0); vW = wp.xyz; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        #include <common>
        #include <fog_pars_fragment>
        uniform float uTime; uniform vec3 sunDir, sunCol, skyCol, zenCol, deepCol, shallowCol; uniform sampler2D heightTex, detailTex; uniform vec2 hScale; uniform float night;
        varying vec3 vW; varying vec2 vUv; varying float vFlow;
        void main() {
          float th = texture2D(heightTex, vW.xz * hScale).r; float depth = max(0.0, vW.y - th);
          vec2 q = vW.xz;
          #ifdef RIVER
          vec2 sc = vec2(vUv.x * 6.0, vUv.y * 0.12 - uTime * (0.35 + vFlow * 1.4));
          vec4 n1 = texture2D(detailTex, sc * vec2(0.6, 1.0)); vec4 n2 = texture2D(detailTex, sc * vec2(1.3, 2.1) + 0.37);
          #else
          vec4 n1 = texture2D(detailTex, q / 41.0 + vec2(uTime * 0.012, uTime * 0.007)); vec4 n2 = texture2D(detailTex, q / 13.0 - vec2(uTime * 0.017, -uTime * 0.011));
          #endif
          float camD = length(cameraPosition - vW); float nf = 1.0 / (1.0 + camD / 260.0);
          #ifndef RIVER
          vec4 n3 = texture2D(detailTex, q / 397.0 + vec2(uTime * 0.004, 0.0)); nf = max(nf, 0.12);
          #endif
          vec3 N = normalize(vec3(((n1.r - 0.5) * 0.55 + (n2.g - 0.5) * 0.35) * nf, 1.0, ((n1.g - 0.5) * 0.55 + (n2.r - 0.5) * 0.35) * nf));
          #ifndef RIVER
          N = normalize(N + vec3((n3.r - 0.5) * 0.25, 0.0, (n3.g - 0.5) * 0.25));
          #endif
          vec3 V = normalize(cameraPosition - vW);
          float fres = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
          vec3 R = reflect(-V, N); vec3 sky = mix(skyCol, zenCol, clamp(R.y, 0.0, 1.0));
          float dd = 1.0 - exp(-depth * 0.22);
          #ifdef RIVER
          dd = max(dd, 0.45);
          #endif
          vec3 water = mix(shallowCol, deepCol, dd);
          vec3 col = mix(water, sky, fres * 0.7);
          float spec = pow(max(dot(R, normalize(sunDir)), 0.0), 220.0) * 3.0 + pow(max(dot(R, normalize(sunDir)), 0.0), 18.0) * 0.12;
          col += sunCol * spec * (1.0 - night * 0.8);
          // shore foam
          float fo = smoothstep(1.4, 0.0, depth) * (0.55 + 0.45 * sin(depth * 5.0 - uTime * 1.6 + n1.b * 6.0));
          #ifdef RIVER
          fo = max(fo * 0.6, smoothstep(0.62, 0.9, n2.b) * vFlow * 1.2 + smoothstep(0.35, 1.0, vFlow) * smoothstep(0.5, 0.8, n1.a));
          #endif
          col = mix(col, vec3(0.92, 0.96, 1.0) * (1.0 - night * 0.7), clamp(fo, 0.0, 1.0) * 0.75);
          float alpha = clamp(0.62 + dd * 0.6 + fres * 0.3 + fo * 0.3, 0.0, 0.97) * smoothstep(0.0, 0.25, depth + 0.05);
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    return m;
  };

  X.buildWater = function (E) {
    const THREE = E.THREE, G = E.G; const group = new THREE.Group(); group.name = 'water';
    const seaMat = X.makeWaterMaterial(E, false), rivMat = X.makeWaterMaterial(E, true); E.waterMats = [seaMat, rivMat];
    // sea: a grid that is fine near the land and extends far beyond the map edge
    { const ext = 30000; const g = new THREE.PlaneGeometry(G.sizeX + ext * 2, G.sizeZ + ext * 2, 64, 64); g.rotateX(-Math.PI / 2); g.translate(G.sizeX / 2, 0, G.sizeZ / 2); const add = new Float32Array(g.attributes.position.count); g.setAttribute('flow', new THREE.BufferAttribute(add, 1)); const m = new THREE.Mesh(g, seaMat); m.renderOrder = 1; group.add(m); E.sea = m; }
    // lakes: cell quads at the lake level
    for (const L of G.lakes) {
      const cellSet = new Set(); const W = G.world.W, H = G.world.H; for (const c of L.cells) { const x = c % W, y = (c / W) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H) cellSet.add(yy * W + xx); } }
      const pos = [], idx = []; const C = G.CELL; let v = 0;
      for (const c of cellSet) { const x = (c % W) * C, z = ((c / W) | 0) * C; pos.push(x, L.level, z, x + C, L.level, z, x, L.level, z + C, x + C, L.level, z + C); idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); v += 4; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(v * 2), 2)); g.setAttribute('flow', new THREE.Float32BufferAttribute(new Float32Array(v), 1)); g.setIndex(idx);
      const m = new THREE.Mesh(g, seaMat); m.renderOrder = 1; group.add(m);
    }
    // town harbours / ponds drawn as polygons
    for (const T0 of G.towns) for (const wpoly of T0.water || []) {
      if (wpoly.sea) continue; const shape = new THREE.Shape(wpoly.pts.map(([x, z]) => new THREE.Vector2(x, z))); const g = new THREE.ShapeGeometry(shape); g.rotateX(Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, wpoly.level); g.setAttribute('flow', new THREE.BufferAttribute(new Float32Array(p.count), 1)); g.computeBoundingSphere(); const m = new THREE.Mesh(g, seaMat); m.renderOrder = 1; group.add(m);
    }
    // rivers: ribbons with flow speed from slope
    for (const R of G.rivers) {
      const P = R.pts; const n = P.length; if (n < 2) continue; const pos = [], uv = [], flow = [], idx = []; let dist = 0;
      for (let i = 0; i < n; i++) {
        const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)]; let tx = b.x - a.x, tz = b.z - a.z; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L; const nx = -tz, nz = tx;
        if (i > 0) dist += Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z);
        const hw = P[i].w / 2 + 1.2; const drop = i < n - 1 ? (P[i].y - P[i + 1].y) / Math.max(0.1, Math.hypot(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z)) : 0;
        const y = P[i].y + 0.05;
        pos.push(P[i].x + nx * hw, y, P[i].z + nz * hw, P[i].x - nx * hw, y, P[i].z - nz * hw); uv.push(0, dist / Math.max(4, P[i].w), 1, dist / Math.max(4, P[i].w)); const f = U.clamp(drop * 4, 0, 1); flow.push(f, f);
        if (i < n - 1) { const v = i * 2; idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 1)); g.setIndex(idx); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, rivMat); m.renderOrder = 2; group.add(m);
    }
    E.scene.add(group); return group;
  };

  // ---------------- roads, bridges ----------------
  X.buildRoads = function (E) {
    const THREE = E.THREE, G = E.G; const group = new THREE.Group(); group.name = 'roads';
    const mats = {}; const mk = (kind) => {
      const m = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
      m.onBeforeCompile = (sh) => {
        sh.uniforms.detailTex = { value: E.detailTex };
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vRUv; varying vec3 vRW;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvRUv = uv;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvRW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vRUv; varying vec3 vRW; uniform sampler2D detailTex; float rh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`)
          .replace('vec4 diffuseColor = vec4( diffuse, opacity );', kind === 'cobble' ? `
  vec2 cb = vec2(vRUv.x * 5.0, vRUv.y * 1.6); cb.x += mod(floor(cb.y), 2.0) * 0.5; vec2 cf = fract(cb); float st = smoothstep(0.0, 0.14, min(min(cf.x, 1.0 - cf.x), min(cf.y, 1.0 - cf.y)));
  vec3 c = mix(vec3(0.08, 0.075, 0.07), vec3(0.30, 0.29, 0.27) * (0.7 + 0.6 * rh(floor(cb))), st);
  float edge = smoothstep(0.0, 0.08, vRUv.x) * smoothstep(1.0, 0.92, vRUv.x);
  vec4 diffuseColor = vec4(c, edge);` : `
  vec4 dn = texture2D(detailTex, vRW.xz / 5.0); vec4 dn2 = texture2D(detailTex, vRW.xz / 23.0);
  float x = vRUv.x; float ruts = 1.0 - 0.18 * (smoothstep(0.08, 0.0, abs(x - 0.3)) + smoothstep(0.08, 0.0, abs(x - 0.7)));
  vec3 c = vec3(${kind === 'trail' ? '0.24, 0.19, 0.12' : '0.29, 0.22, 0.14'}) * (0.75 + 0.5 * dn.r) * ruts;
  float edge = smoothstep(0.0, 0.25 + dn2.g * 0.2, x) * smoothstep(1.0, 0.75 - dn2.b * 0.2, x);
  vec4 diffuseColor = vec4(c, edge * ${kind === 'trail' ? '0.85' : '0.95'});`);
      };
      mats[kind] = m; return m;
    };
    ['dirt', 'trail', 'cobble'].forEach(mk);
    const geos = { dirt: [], trail: [], cobble: [] };
    const ribbon = (pts, w, kind, yFn) => {
      const n = pts.length; if (n < 2) return; const pos = [], uv = [], idx = []; let dist = 0; const across = [0, 0.5, 1];
      for (let i = 0; i < n; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; let tx = b.x - a.x, tz = b.z - a.z; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L; const nx = -tz, nz = tx; if (i) dist += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
        for (const t of across) { const o = (t - 0.5) * w; const x = pts[i].x + nx * o, z = pts[i].z + nz * o; pos.push(x, yFn(pts[i], x, z), z); uv.push(t, dist / w); }
        if (i < n - 1) { const v = i * 3; for (let q = 0; q < 2; q++) idx.push(v + q, v + q + 3, v + q + 1, v + q + 1, v + q + 3, v + q + 4); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx); geos[kind].push(g);
    };
    const bridges = [];
    for (const R of G.roads) {
      const inB = new Uint8Array(R.pts.length); for (const b of R.bridges) for (let q = b.a; q <= b.b; q++) inB[q] = 1;
      // split into runs off-bridge; bridges get their own deck geometry
      let run = []; const flush = () => { if (run.length > 1) ribbon(run, R.w, R.kind === 'trail' ? 'trail' : 'dirt', (p, x, z) => Math.max(p.y, G.heightAt(x, z)) + 0.1); run = []; };
      for (let i = 0; i < R.pts.length; i++) { if (inB[i] && !(i > 0 && !inB[i - 1])) { if (!inB[i]) run.push(R.pts[i]); flush(); continue; } run.push(R.pts[i]); if (inB[i]) flush(); }
      flush();
      for (const b of R.bridges) bridges.push({ pts: R.pts.slice(b.a, b.b + 1), w: R.w + 1.4, stone: b.stone, water: b.water });
    }
    for (const T0 of G.towns) for (const l of T0.town.lines || []) {
      const def = MA.TOWN_LINES[l.kind]; if (!def || def.group !== 'roads' || !l.points || l.points.length < 2) continue;
      let wp = l.points.map((q) => T0.toW(q[0], q[1])); wp = G.resample(G.smoothLine(wp, 3), 2.5); const w = Math.max(2.2, (l.width || def.width) * X.FT * T0.scale);
      const kind = l.kind === 'road_main' ? 'cobble' : l.kind === 'path' ? 'trail' : 'dirt';
      ribbon(wp.map(([x, z]) => ({ x, z })), w, kind, (p, x, z) => G.heightAt(x, z) + 0.09);
    }
    for (const kind in geos) if (geos[kind].length) { const g = THREE.BufferGeometryUtils.mergeGeometries(geos[kind]); geos[kind].forEach((q) => q.dispose()); const m = new THREE.Mesh(g, mats[kind]); m.receiveShadow = true; m.renderOrder = 0; group.add(m); }
    // bridges
    const bparts = [];
    for (const b of bridges) bparts.push(...X.bridgeParts(E, b));
    if (bparts.length) { const g = THREE.BufferGeometryUtils.mergeGeometries(bparts); const m = new THREE.Mesh(g, E.mats.vcol); m.castShadow = true; m.receiveShadow = true; group.add(m); }
    E.bridges = bridges;
    E.scene.add(group); return group;
  };

  // a coloured box (for vertex-coloured merged meshes)
  X.cbox = function (THREE, w, h, d, color, x, y, z, ry, rx, rz) {
    const g = new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz); if (ry) g.rotateY(ry); g.translate(x || 0, y || 0, z || 0); return X.paint(THREE, g, color);
  };
  X.paint = function (THREE, g, color, jitter) {
    const c = new THREE.Color(color); const n = g.attributes.position.count; const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const j = jitter ? 1 + (Math.sin(i * 12.9898) * 43758.5453 % 1) * jitter : 1; col[i * 3] = c.r * j; col[i * 3 + 1] = c.g * j; col[i * 3 + 2] = c.b * j; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); if (g.index) g = g.toNonIndexed(); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g;
  };

  X.bridgeParts = function (E, b) {
    const THREE = E.THREE; const parts = []; const P = b.pts; const n = P.length; if (n < 2) return parts;
    const wood = '#7a5634', woodD = '#5a3e25', stone = '#8d877c', stoneD = '#6e695f';
    for (let i = 0; i < n - 1; i++) {
      const a = P[i], c = P[i + 1]; const dx = c.x - a.x, dz = c.z - a.z; const L = Math.hypot(dx, dz); if (L < 0.01) continue; const yaw = Math.atan2(dx, dz); const mx = (a.x + c.x) / 2, mz = (a.z + c.z) / 2, my = (a.y + c.y) / 2; const pitch = -Math.atan2(c.y - a.y, L);
      const deck = new THREE.BoxGeometry(b.w, 0.35, L + 0.05); deck.rotateX(pitch); deck.rotateY(yaw); deck.translate(mx, my - 0.05, mz); parts.push(X.paint(THREE, deck, b.stone ? stone : wood, 0.08));
      const nx = Math.cos(yaw), nz = -Math.sin(yaw);
      for (const s of [-1, 1]) {
        const ox = nx * (b.w / 2 - 0.2) * s, oz = nz * (b.w / 2 - 0.2) * s;
        if (b.stone) { const wall = new THREE.BoxGeometry(0.4, 0.9, L + 0.05); wall.rotateX(pitch); wall.rotateY(yaw); wall.translate(mx + ox, my + 0.5, mz + oz); parts.push(X.paint(THREE, wall, stoneD, 0.1)); }
        else { const rail = new THREE.BoxGeometry(0.12, 0.12, L + 0.05); rail.rotateX(pitch); rail.rotateY(yaw); rail.translate(mx + ox, my + 1.0, mz + oz); parts.push(X.paint(THREE, rail, woodD)); if (i % 2 === 0) parts.push(X.cbox(THREE, 0.18, 1.1, 0.18, woodD, a.x + ox, a.y + 0.5, a.z + oz)); }
      }
      if (i % (b.stone ? 4 : 3) === 0) { // piers
        const bottom = Math.min(a.y - 1, b.water - 4); const hgt = a.y - bottom; if (hgt > 0.5) {
          if (b.stone) parts.push(X.cbox(THREE, b.w * 0.9, hgt, 1.6, stoneD, a.x, bottom + hgt / 2 - 0.2, a.z, yaw));
          else for (const s of [-1, 1]) parts.push(X.cbox(THREE, 0.3, hgt, 0.3, woodD, a.x + nx * b.w * 0.4 * s, bottom + hgt / 2 - 0.2, a.z + nz * b.w * 0.4 * s));
        }
      }
    }
    return parts;
  };
})(window.MA = window.MA || {});
