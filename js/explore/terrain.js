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
  X.makeWaterMaterial = function (E, river, canal) {
    const THREE = E.THREE, G = E.G;
    const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, sunDir: { value: new THREE.Vector3(0.3, 0.8, 0.2) }, sunCol: { value: new THREE.Color(1, 0.95, 0.85) }, skyCol: { value: new THREE.Color('#9ec9ef') }, zenCol: { value: new THREE.Color('#4a86c7') },
      deepCol: { value: new THREE.Color('#0b3550') }, shallowCol: { value: new THREE.Color('#1f8a92') }, heightTex: { value: E.terrain.heightTex }, hScale: { value: new THREE.Vector2(1 / ((G.NX - 1) * G.SP), 1 / ((G.NZ - 1) * G.SP)) },
      detailTex: { value: E.detailTex }, night: { value: 0 },
    }]);
    uniforms.uTime = E.uTime;
    const m = new THREE.ShaderMaterial({
      uniforms, fog: true, transparent: true, depthWrite: true, side: THREE.DoubleSide, defines: canal ? { RIVER: 1, CANAL: 1 } : river ? { RIVER: 1 } : {},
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
        uniform highp sampler2D lakeTex;
        varying vec3 vW; varying vec2 vUv; varying float vFlow;
        void main() {
          #if defined(RIVER) && !defined(CANAL)
          { vec2 lq = vW.xz * hScale; if (lq.x >= 0.0 && lq.y >= 0.0 && lq.x <= 1.0 && lq.y <= 1.0) { float ll = texelFetch(lakeTex, ivec2(floor(lq * vec2(textureSize(lakeTex, 0) - 1) + 0.5)), 0).r;
          if (abs(vW.y - ll) < 0.35) discard; // the lake is already there
          } }
          #endif
          float th = texture2D(heightTex, vW.xz * hScale).r; float depth = max(0.0, vW.y - th);
          #ifdef CANAL
          depth = 1.6;
          #endif
          vec2 q = vW.xz;
          #ifdef RIVER
          // flow-map style: two phases cross-fade so slow and fast stretches never smear into each other
          float spd = 0.03 + vFlow * vFlow * 1.1; float ph1 = fract(uTime * 0.2), ph2 = fract(uTime * 0.2 + 0.5); float wv = abs(1.0 - 2.0 * ph1);
          vec2 sc0 = vec2(vUv.x * 6.0, vUv.y * 0.12);
          vec2 sa = sc0 - vec2(0.0, ph1 * 5.0 * spd), sb = sc0 - vec2(0.0, ph2 * 5.0 * spd) + vec2(0.31, 0.17);
          vec4 n1 = mix(texture2D(detailTex, sa * vec2(0.6, 1.0)), texture2D(detailTex, sb * vec2(0.6, 1.0)), wv);
          vec4 n2 = mix(texture2D(detailTex, sa * vec2(1.3, 2.1) + 0.37), texture2D(detailTex, sb * vec2(1.3, 2.1) + 0.37), wv);
          // where it does not run it is the very same water as the sea and the lakes
          vec4 nw = texture2D(detailTex, q / 41.0 + vec2(uTime * 0.012, uTime * 0.007)); float calm = 1.0 - smoothstep(0.05, 0.35, vFlow); vec4 nw2 = texture2D(detailTex, q / 13.0 - vec2(uTime * 0.017, -uTime * 0.011)); n1 = mix(n1, nw, calm); n2 = mix(n2, nw2, calm);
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
          dd = max(dd, 0.5 * smoothstep(0.1, 0.6, vFlow));
          #endif
          #ifdef CANAL
          dd = 0.62;
          #endif
          vec3 water = mix(shallowCol, deepCol, dd);
          vec3 col = mix(water, sky, fres * 0.7);
          float spec = pow(max(dot(R, normalize(sunDir)), 0.0), 220.0) * 3.0 + pow(max(dot(R, normalize(sunDir)), 0.0), 18.0) * 0.12;
          col += sunCol * spec * (1.0 - night * 0.8);
          // shore foam
          float fo = smoothstep(1.4, 0.0, depth) * (0.55 + 0.45 * sin(depth * 5.0 - uTime * 1.6 + n1.b * 6.0));
          #ifdef RIVER
          fo = max(fo * 0.6, smoothstep(0.62, 0.9, n2.b) * vFlow * 1.2 + smoothstep(0.35, 1.0, vFlow) * smoothstep(0.5, 0.8, n1.a));
          #else
          fo *= 0.6;
          #endif
          #ifdef CANAL
          fo = 0.0;
          #endif
          col = mix(col, vec3(0.92, 0.96, 1.0) * (1.0 - night * 0.7), clamp(fo, 0.0, 1.0) * 0.75);
          float alpha = clamp(0.38 + dd * 0.75 + fres * 0.35 + fo * 0.3, 0.0, 0.97) * smoothstep(0.0, 0.7, depth + 0.03);
          #ifdef RIVER
          alpha *= smoothstep(0.0, 0.07, vUv.x) * smoothstep(1.0, 0.93, vUv.x);
          #ifndef CANAL
          // down at sea level the sea already covers the bed, so the river fades out into it
          alpha *= mix(1.0, smoothstep(0.08, 0.5, vW.y), smoothstep(-0.02, -0.25, th)); if (alpha < 0.01) discard;
          #endif
          #endif
          #ifdef CANAL
          alpha = 0.94;
          #endif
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
    // lakes: the flooded ground and one ring that ends under the bank. Runs break at fixed places, so rows of ripples meet
    // where a lake surface lies, and how high: a river that runs into it is not drawn a second time on top
    const over = new Float32Array(G.NX * G.NZ).fill(-1e4); const overTex = new THREE.DataTexture(over, G.NX, G.NZ, THREE.RedFormat, THREE.FloatType); overTex.minFilter = overTex.magFilter = THREE.NearestFilter; rivMat.uniforms.lakeTex = { value: overTex };
    const sheet = (samples, level) => {
      const NXc = G.NX, SPc = G.SP; const rows = new Map(); for (const k of samples) { const i = k % NXc, j = (k / NXc) | 0; for (let dj = -1; dj <= 1; dj++) { let s = rows.get(j + dj); if (!s) rows.set(j + dj, s = new Set()); s.add(i - 1).add(i).add(i + 1); } }
      const pos = [], idx = []; let v = 0; for (const [j, s] of rows) { const a = [...s].sort((p, q) => p - q); for (let q = 0; q < a.length;) { let e = q; while (e + 1 < a.length && a[e + 1] === a[e] + 1 && (a[e + 1] & 7)) e++; if (j >= 0 && j < G.NZ) for (let i = Math.max(0, a[q]); i <= Math.min(NXc - 1, a[e]); i++) over[j * NXc + i] = level; const x0 = (a[q] - 0.5) * SPc, x1 = (a[e] + 0.5) * SPc, z0 = (j - 0.5) * SPc, z1 = z0 + SPc; pos.push(x0, level, z0, x1, level, z0, x0, level, z1, x1, level, z1); idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); v += 4; q = e + 1; } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(v * 2), 2)); g.setAttribute('flow', new THREE.Float32BufferAttribute(new Float32Array(v), 1)); g.setIndex(idx); const m = new THREE.Mesh(g, seaMat); m.renderOrder = 1; group.add(m);
    };
    for (const L of G.lakes) {
      if (L.open) continue; // the sea covers it
      if (MA.Water && L.samples && L.samples.length) { sheet(L.samples, L.level); continue; }
      const cellSet = new Set(); const W = G.world.W, H = G.world.H; for (const c of L.cells) { const x = c % W, y = (c / W) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H) cellSet.add(yy * W + xx); } }
      const pos = [], idx = []; const C = G.CELL; let v = 0;
      for (const c of cellSet) { const x = (c % W) * C, z = ((c / W) | 0) * C; pos.push(x, L.level, z, x + C, L.level, z, x, L.level, z + C, x + C, L.level, z + C); idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); v += 4; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(v * 2), 2)); g.setAttribute('flow', new THREE.Float32BufferAttribute(new Float32Array(v), 1)); g.setIndex(idx);
      const m = new THREE.Mesh(g, seaMat); m.renderOrder = 1; group.add(m);
    }
    // ---- banks: stone quay walls where rivers run through towns, and Venetian canals ----
    {
      const banks = []; const stone = '#7f786c', cap = '#958d7f';
      const walled = (T0) => { const t = T0.stl.type; const b = (MA.SETTLEMENTS[t] && MA.SETTLEMENTS[t].base) || t; return !['hamlet', 'village', 'nomad_camp', 'logging_camp'].includes(t) && !['hamlet', 'village'].includes(b); };
      const inTown = (x, z) => G.towns.some((T0) => { if (!walled(T0)) return false; const dx = x - T0.cx, dz = z - T0.cz; const lx = dx * Math.cos(T0.rot) + dz * Math.sin(T0.rot), lz = -dx * Math.sin(T0.rot) + dz * Math.cos(T0.rot); return Math.hypot(lx / T0.rx, lz / T0.rz) < 0.95; });
      const runs = (P, keep) => { const out = []; let cur = []; for (let i = 0; i < P.length; i++) { if (keep(i)) cur.push(P[i]); else { if (cur.length > 1) out.push(cur); cur = []; } } if (cur.length > 1) out.push(cur); return out; };
      const side = (P, i, off) => { const a = P[Math.max(0, i - 1)], c = P[Math.min(P.length - 1, i + 1)]; let dx = c.x - a.x, dz = c.z - a.z; const l = Math.hypot(dx, dz) || 1; return [P[i].x + dz / l * off, P[i].z - dx / l * off]; };
      const wallCol = (w) => { const c = MA.Water.WALLS[w][1]; return [U.shade(c, -0.2), U.shade(c, -0.06)]; }; const openWater = (q) => !!(G.wet && G.wet[G.sampleIndex(q.x, q.z)]);
      // seas, lakes and ponds whose edge is set to a wall
      const ringWall = (ring, w) => { // ring: [x, z] all round; the wall stands where the land is
        const c = wallCol(w), n = ring.length; let area = 0; for (let i = 0; i < n; i++) { const a = ring[i], b = ring[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; } const sg = area > 0 ? 1 : -1; let cur = []; const flush = () => { if (cur.length > 2) { banks.push(strip(THREE, cur, 0, 0.7, -3.8, 0, c[0])); banks.push(strip(THREE, cur, 0, 0.95, 0, 0.14, c[1])); } cur = []; };
        for (let q = 0; q <= n; q++) { const p = ring[q % n], a = ring[(q + n - 1) % n], b = ring[(q + 1) % n]; let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; const out = (d) => [p[0] + dz * d * sg, p[1] - dx * d * sg]; const o = out(G.SP * 1.2), i = out(-G.SP * 1.2); const lvl = Math.max(0, G.waterAt(i[0], i[1])); const land = G.heightAt(o[0], o[1]);
          if (G.waterAt(o[0], o[1]) > land + 0.05) { flush(); continue; } // open where a river comes in
          cur.push({ x: p[0], z: p[1], y: U.clamp(land, lvl + 0.5, lvl + 3.2) + 0.05 }); } flush(); };
      if (MA.Water && MA.Water.shoreOf) { const WA = MA.Water, w = G.world, wt = WA.of(w), S = WA.shoreOf(w); for (const [id, b] of Object.entries(wt.bodies)) { const p = b && WA.props(b, w); if (!p || p.bank.style !== 'wall') continue; let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1; for (let i = 0; i < wt.mask.length; i++) if (wt.mask[i] === +id) { const x = i % w.W, y = (i / w.W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } if (x1 < 0) continue; x0 -= 2; y0 -= 2; x1 += 3; y1 += 3; const c = Math.max(0.09, Math.max(x1 - x0, y1 - y0) / 900), gw = Math.ceil((x1 - x0) / c), gh = Math.ceil((y1 - y0) / c); const m = new Uint8Array(gw * gh); for (let y = 1; y < gh - 1; y++) for (let x = 1; x < gw - 1; x++) { const X0 = x0 + (x + 0.5) * c, Y0 = y0 + (y + 0.5) * c; if (X0 > 0 && Y0 > 0 && X0 < w.W && Y0 < w.H && S.wet(X0, Y0) && S.body(X0, Y0) === +id) m[y * gw + x] = 1; }
          for (const r of WA.trace(m, gw, gh)) if (Math.abs(r.area) * c * c > 0.05) { let q = MA.draw.smoothClosed(WA.ringPoints(r, c, c * 0.45), 1).map((k) => [(x0 + k[0]) * G.CELL, (y0 + k[1]) * G.CELL]); if (r.area < 0) q = q.reverse(); ringWall(q, p.bank.wall); } } }
      if (MA.Water && MA.Water.holesOf) for (const T0 of G.towns) for (const wp of T0.water || []) { if (wp.world || !wp.pts) continue; const p = MA.Water.props(wp.poly, G.world); if (p.bank.style === 'wall') ringWall(wp.pts, p.bank.wall); }
      // where rivers meet, no quay crosses the other river: the quay follows the rounded corner instead
      const fills = (G.corners || []).filter((c) => c.pts && !c.calm).map((c) => c.pts.map((q) => [q.x, q.z]));
      const others = (R) => { const near = []; if (R.town) return () => false; for (const Q of G.rivers) { if (Q === R || Q.town) continue; const end = Math.min(Q.pts.length, Q.drawTo || 1e9); for (let i = 0; i < end; i++) near.push(Q.pts[i]); } const cells = new Map(), C = 40; for (const q of near) { const k = Math.floor(q.x / C) + ',' + Math.floor(q.z / C); (cells.get(k) || cells.set(k, []).get(k)).push(q); }
        return (x, z) => { const i = Math.floor(x / C), j = Math.floor(z / C); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of cells.get((i + a) + ',' + (j + b)) || []) if (Math.hypot(q.x - x, q.z - z) < q.w / 2 - 0.4) return true; return fills.some((f) => MA.geom.pointInPoly(x, z, f)); }; };
      for (const c of G.corners || []) { if (!c.edge || c.edge.length < 2) continue; const R = G.rivers.find((q) => q.line && q.line.id === c.line); const walls = R && R.bank ? R.bank.style === 'wall' : inTown(c.edge[0].x, c.edge[0].z); if (!walls) continue; const col = R && R.bank ? wallCol(R.bank.wall) : [stone, cap]; const m = c.edge.length >> 1; const wetAt = (s) => { const [x, z] = side(c.edge, m, s * 2.5); return G.waterAt(x, z) > G.heightAt(x, z) || fills.some((f) => MA.geom.pointInPoly(x, z, f)); }; const sgn = wetAt(1) ? -1 : 1;
        const T = c.edge.map((q, i) => { const [ex, ez] = side(c.edge, i, sgn * G.SP * 0.8), [x, z] = side(c.edge, i, sgn * 0.25); return { x, z, y: U.clamp(G.heightAt(ex, ez), q.y + 0.3, q.y + 3.2) + 0.08 }; }); banks.push(strip(THREE, T, 0, 0.5, -3.8, 0, col[0])); banks.push(strip(THREE, T, 0, 0.7, 0, 0.12, col[1])); banks.push(strip(THREE, T, sgn * 1.4, 2.4, -1.6, 0.02, col[0])); }
      for (const R of G.rivers) {
        const P = R.pts; if (P.length < 3) continue; const inOther = others(R); const falls = new Set(); for (const f of R.fallInfo || []) for (let d = -2; d <= 2; d++) falls.add(f.i + d);
        const col = R.bank && R.bank.style === 'wall' ? wallCol(R.bank.wall) : [stone, cap]; const town = P.map((q, i) => (R.bank ? R.bank.style === 'wall' : inTown(q.x, q.z)) && !falls.has(i)); // the bank chosen for this river, or quays in towns
        for (const sgn of [-1, 1]) for (const run of runs(P, (i) => town[i] && !(R.drawTo != null && i > R.drawTo) && !openWater(P[i]) && !inOther(...side(P, i, sgn * (P[i].w / 2 + 0.25))))) {
                    // the wall follows the street level along the bank: never a parapet towering over the ground
          const T = run.map((q) => { const i = P.indexOf(q); q.walled = true; const [ex, ez] = side(P, i, sgn * (q.w / 2 + G.SP * 0.8)), [wx, wz] = side(P, i, sgn * (q.w / 2 + 0.25)); return { x: wx, z: wz, y: U.clamp(G.heightAt(ex, ez), q.y + 0.3, q.y + 3.2) + 0.08 }; });
          for (let k = 1; k < T.length - 1; k++) T[k].y = (T[k - 1].y + T[k].y * 2 + T[k + 1].y) / 4;
          banks.push(strip(THREE, T, 0, 0.5, -3.8, 0, col[0])); banks.push(strip(THREE, T, 0, 0.7, 0, 0.12, col[1])); banks.push(strip(THREE, T, sgn * (R.bank ? 1.9 : 1.4), R.bank ? 3.4 : 2.4, -1.6, 0.02, col[0])); // a paved edge behind the wall
        }
      }
      // canals: one continuous quay wall traced around the whole canal network (a distance field + marching squares), water filling exactly inside it
      if (G.canals.length) {
        const canMat = X.makeWaterMaterial(E, true, true); E.waterMats.push(canMat); const pos = [], uv = [], flow = [], idx = []; let v = 0;
        const byTown = new Map(); for (const C of G.canals) { const k = C.T0 || 0; if (!byTown.has(k)) byTown.set(k, []); byTown.get(k).push(C); }
        for (const list of byTown.values()) {
          const level = list[0].level, R0 = 0.3, CS = 0.5; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
          for (const C of list) for (const q of C.pts) { x0 = Math.min(x0, q.x - C.w); x1 = Math.max(x1, q.x + C.w); z0 = Math.min(z0, q.z - C.w); z1 = Math.max(z1, q.z + C.w); }
          x0 -= 3; z0 -= 3; x1 += 3; z1 += 3; const NXc = Math.ceil((x1 - x0) / CS) + 1, NZc = Math.ceil((z1 - z0) / CS) + 1; if (NXc * NZc > 6e6) continue;
          const F = new Float32Array(NXc * NZc).fill(1e3); // signed distance to the wall line (negative = water side)
          for (const C of list) for (let i = 0; i < C.pts.length - 1; i++) { const a = C.pts[i], b = C.pts[i + 1]; const r = C.w / 2 + R0 + 2; const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1;
            const gi0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - r - x0) / CS)), gi1 = Math.min(NXc - 1, Math.ceil((Math.max(a.x, b.x) + r - x0) / CS)), gj0 = Math.max(0, Math.floor((Math.min(a.z, b.z) - r - z0) / CS)), gj1 = Math.min(NZc - 1, Math.ceil((Math.max(a.z, b.z) + r - z0) / CS));
            for (let gj = gj0; gj <= gj1; gj++) for (let gi = gi0; gi <= gi1; gi++) { const x = x0 + gi * CS, z = z0 + gj * CS; const t = U.clamp(((x - a.x) * dx + (z - a.z) * dz) / l2, 0, 1); const d = Math.hypot(x - a.x - t * dx, z - a.z - t * dz) - (C.w / 2 + R0); const k = gj * NXc + gi; if (d < F[k]) F[k] = d; } }
          // water: one quad per run of inside cells in each row
          const y = level; for (let gj = 0; gj < NZc - 1; gj++) { let run = -1; for (let gi = 0; gi <= NXc - 1; gi++) { const inside = gi < NXc - 1 && (F[gj * NXc + gi] + F[gj * NXc + gi + 1] + F[(gj + 1) * NXc + gi] + F[(gj + 1) * NXc + gi + 1]) / 4 < 0.05; if (inside && run < 0) run = gi; else if (!inside && run >= 0) { const xa = x0 + run * CS, xb = x0 + gi * CS, za = z0 + gj * CS, zb = za + CS; pos.push(xa, y, za, xb, y, za, xa, y, zb, xb, y, zb); uv.push(0.5, 0, 0.5, 0, 0.5, 1, 0.5, 1); flow.push(0, 0, 0, 0); idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); v += 4; run = -1; } } }
          // walls: marching squares on F = 0, chained into polylines
          const segs = []; const P2 = (gi, gj, gi2, gj2) => { const fa = F[gj * NXc + gi], fb = F[gj2 * NXc + gi2]; const t = fa / ((fa - fb) || 1e-6); return [x0 + (gi + (gi2 - gi) * t) * CS, z0 + (gj + (gj2 - gj) * t) * CS]; };
          for (let gj = 0; gj < NZc - 1; gj++) for (let gi = 0; gi < NXc - 1; gi++) {
            const c = (F[gj * NXc + gi] < 0 ? 1 : 0) | (F[gj * NXc + gi + 1] < 0 ? 2 : 0) | (F[(gj + 1) * NXc + gi + 1] < 0 ? 4 : 0) | (F[(gj + 1) * NXc + gi] < 0 ? 8 : 0); if (c === 0 || c === 15) continue;
            const T = () => P2(gi, gj, gi + 1, gj), Rr = () => P2(gi + 1, gj, gi + 1, gj + 1), B = () => P2(gi, gj + 1, gi + 1, gj + 1), Lf = () => P2(gi, gj, gi, gj + 1);
            const add = (p, q) => segs.push([p, q]);
            switch (c) { case 1: case 14: add(Lf(), T()); break; case 2: case 13: add(T(), Rr()); break; case 3: case 12: add(Lf(), Rr()); break; case 4: case 11: add(Rr(), B()); break; case 6: case 9: add(T(), B()); break; case 7: case 8: add(Lf(), B()); break; case 5: add(Lf(), T()); add(Rr(), B()); break; case 10: add(T(), Rr()); add(Lf(), B()); break; }
          }
          const key = (p) => Math.round(p[0] * 50) + ',' + Math.round(p[1] * 50); const ends = new Map(); segs.forEach((s, i) => { for (const e of [0, 1]) { const k = key(s[e]); if (!ends.has(k)) ends.set(k, []); ends.get(k).push(i); } });
          const used = new Uint8Array(segs.length); const lines = [];
          for (let i = 0; i < segs.length; i++) { if (used[i]) continue; used[i] = 1; const line = [segs[i][0], segs[i][1]];
            for (const dir of [1, 0]) { for (;;) { const tip = dir ? line[line.length - 1] : line[0]; const cand = (ends.get(key(tip)) || []).find((j) => !used[j]); if (cand == null) break; used[cand] = 1; const s = segs[cand]; const nxt = key(s[0]) === key(tip) ? s[1] : s[0]; if (dir) line.push(nxt); else line.unshift(nxt); } }
            lines.push(line); }
          // canal mouths stay open where they meet a lake, the sea or a river; short scraps are dropped
          const wet = (x, z) => G.waterAt(x, z) > G.heightAt(x, z) + 0.05;
          for (const line of lines) { let cur = []; const flush = () => { if (cur.length >= 4) { const T = []; for (let k = 0; k < cur.length; k += 2) T.push({ x: cur[k][0], z: cur[k][1], y: level }); if (T[T.length - 1] !== cur[cur.length - 1]) T.push({ x: cur[cur.length - 1][0], z: cur[cur.length - 1][1], y: level }); banks.push(strip(THREE, T, 0, 0.6, -1.4, 0.32, stone)); banks.push(strip(THREE, T, 0, 0.8, 0.32, 0.44, cap)); } cur = []; };
            for (const p of line) { if (wet(p[0], p[1])) flush(); else cur.push(p); } flush(); }
        }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 1)); g.setIndex(idx);
        const m = new THREE.Mesh(g, canMat); m.renderOrder = 2; group.add(m);
      }
      if (banks.length) { const m = new THREE.Mesh(THREE.BufferGeometryUtils.mergeGeometries(banks), new THREE.MeshLambertMaterial({ vertexColors: true })); m.receiveShadow = true; m.castShadow = false; group.add(m); }
    }
    // town harbours / ponds drawn as polygons
    for (const T0 of G.towns) for (const wpoly of T0.water || []) {
      // water only on the cells the harbour actually floods (plus one ring that ends under its banks): never a flat sheet hanging over lower land
      if (wpoly.sea || !wpoly.cells || !wpoly.cells.length) continue; if (MA.Water) { sheet(wpoly.cells, wpoly.level); continue; } const SPc = G.SP, NXc = G.NX; const set = new Set(); for (const k of wpoly.cells) { const i = k % NXc, j = (k / NXc) | 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) set.add((j + dj) * NXc + i + di); }
      const pos = [], idx = []; let v = 0; const L = wpoly.level; for (const k of set) { const x = (k % NXc) * SPc - SPc / 2, z = ((k / NXc) | 0) * SPc - SPc / 2; pos.push(x, L, z, x + SPc, L, z, x, L, z + SPc, x + SPc, L, z + SPc); idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); v += 4; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(v * 2), 2)); g.setAttribute('flow', new THREE.Float32BufferAttribute(new Float32Array(v), 1)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere(); const m = new THREE.Mesh(g, seaMat); m.renderOrder = 1; group.add(m);
    }
    overTex.needsUpdate = true;
    // the corners where rivers meet
    let nth = 0; for (const c of G.corners || []) { if (!c.pts) continue; const up6 = nth++ % 8; let area = 0; const n = c.pts.length; for (let i = 0; i < n; i++) { const a = c.pts[i], b = c.pts[(i + 1) % n]; area += a.x * b.z - b.x * a.z; } const sg = area > 0 ? 1 : -1; const V = c.pts.map((p, i) => { const a = c.pts[(i + n - 1) % n], b = c.pts[(i + 1) % n], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; return { x: p.x + dz / l * sg * 0.8, z: p.z - dx / l * sg * 0.8, y: p.y + 0.24 - up6 * 0.015 }; });
      const tri = THREE.ShapeUtils.triangulateShape(V.map((p) => new THREE.Vector2(p.x, p.z)), []); const idx = []; for (const t of tri) { const [a, b, d] = t.map((i) => V[i]); const up = (b.z - a.z) * (d.x - a.x) - (b.x - a.x) * (d.z - a.z) > 0; idx.push(...(up ? t : [t[0], t[2], t[1]])); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V.flatMap((p) => [p.x, p.y, p.z]), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(V.flatMap((p) => [0.5, p.z / 12]), 2)); g.setAttribute('flow', new THREE.Float32BufferAttribute(new Float32Array(n), 1)); g.setIndex(idx); g.computeBoundingSphere(); const m = new THREE.Mesh(g, rivMat); m.renderOrder = 1.5 + up6 * 0.01; group.add(m); } // drawn first and a touch higher, so the rivers under it are hidden and the water never doubles up
    // rivers: ribbons with flow speed from slope
    for (const R of G.rivers) {
      // waterfalls: hold the upper pool level right up to the lip, then drop straight down
      let P = R.drawTo && R.drawTo < R.pts.length ? R.pts.slice(0, R.drawTo) : R.pts; const fallSet = new Map((R.fallInfo || []).map((f) => [f.i, f]));
      if (fallSet.size) { const Q = []; for (let i = 0; i < P.length; i++) { const f = fallSet.get(i); if (f && i > 0) { const a = P[i - 1], b = P[i]; const L = Math.hypot(b.x - a.x, b.z - a.z) || 1; const H = f.top - f.bot; const k = Math.max(0, 1 - Math.min(0.6 * L, 0.8 + H * 0.12) / L); const lx = a.x + (b.x - a.x) * k, lz = a.z + (b.z - a.z) * k; Q.push({ x: lx, z: lz, y: f.top, w: b.w, lip: 1 }); Q.push({ x: lx + (b.x - lx) * 0.55, z: lz + (b.z - lz) * 0.55, y: f.top - H * 0.3, w: b.w, lip: 1 }); Q.push({ x: lx + (b.x - lx) * 0.85, z: lz + (b.z - lz) * 0.85, y: f.top - H * 0.75, w: b.w * 1.05, lip: 1 }); Q.push({ x: b.x, z: b.z, y: b.y, w: b.w * 1.1, plunge: 1 }); } else Q.push(P[i]); } P = Q; }
      const n = P.length; if (n < 2) continue; const pos = [], uv = [], flow = [], idx = []; let dist = 0;
      const toEnd = new Float32Array(n); for (let i = n - 2; i >= 0; i--) toEnd[i] = toEnd[i + 1] + Math.hypot(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z); // a joining river ends in a rounded mouth
      // inside the sea or a lake there is water already
      const under = (i) => { if (!G.wet || R.town) return false; return openAt(P[i].x, P[i].z, P[i].y); };
      const openAt = (x, z, y) => { const k = G.sampleIndex(x, z); return !!G.wet[k] && Math.abs((G.wet[k] === 1 ? 0 : G.wl[k]) - y) <= 0.4; };
      // where a side of the river lies out in open water, its surface stops just past the last bit of shore, so no edge shows in the sea
      const reachOf = (p, nx, nz, hw) => { if (!G.wet || R.town || !openAt(p.x + nx * hw, p.z + nz * hw, p.y)) return hw; let d = hw; while (d > 0 && openAt(p.x + nx * d, p.z + nz * d, p.y)) d -= G.SP * 0.5; return Math.min(hw, Math.max(0, d) + G.SP * 0.6); };
      // flow speed from the slope, smoothed along the river: near-still on the flat, rushing on steep stretches
      const raw = new Float32Array(n); for (let i = 0; i < n - 1; i++) raw[i] = P[i + 1].plunge || P[i + 1].lip ? 0 : U.clamp((P[i].y - P[i + 1].y) / Math.max(0.1, Math.hypot(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z)) * 5, 0, 1); raw[n - 1] = raw[Math.max(0, n - 2)];
      const flowAt = new Float32Array(n); for (let i = 0; i < n; i++) { let sum = 0, c = 0; for (let q = -6; q <= 6; q++) { const j = i + q; if (j < 0 || j >= n) continue; sum += raw[j]; c++; } flowAt[i] = R.town ? Math.min(0.25, sum / c) : sum / c; }
      for (let i = 0; i < n; i++) { if (P[i].lip) { flowAt[i] = 1; if (i > 0) flowAt[i - 1] = Math.max(flowAt[i - 1], 0.6); } if (P[i].plunge) { flowAt[i] = 1; for (let q = 1; q <= 3 && i + q < n; q++) flowAt[i + q] = Math.max(flowAt[i + q], 0.9 - q * 0.2); } }
      for (let i = 0; i < n; i++) {
        // tangent from a wider window so tight bends don't fold the ribbon over itself
        let tx = 0, tz = 0; for (let q = -3; q <= 2; q++) { const a = P[U.clamp(i + q, 0, n - 1)], b = P[U.clamp(i + q + 1, 0, n - 1)]; const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; const wgt = 1 / (1 + Math.abs(q + 0.5)); tx += dx / l * wgt; tz += dz / l * wgt; } const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L; const nx = -tz, nz = tx;
        if (i > 0) dist += Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z, P[i].y - P[i - 1].y);
        const hw = (P[i].w / 2 + (P[i].walled ? 0.3 : 1.2)) * (R.joins && toEnd[i] < P[i].w / 2 ? Math.sqrt(Math.max(0.04, 1 - (1 - toEnd[i] / (P[i].w / 2)) ** 2)) : 1); const drop = i < n - 1 ? (P[i].y - P[i + 1].y) / Math.max(0.1, Math.hypot(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z)) : 0;
        const y = P[i].y + 0.05;
        const hl = reachOf(P[i], nx, nz, hw), hr = reachOf(P[i], -nx, -nz, hw); pos.push(P[i].x + nx * hl, y, P[i].z + nz * hl, P[i].x - nx * hr, y, P[i].z - nz * hr); uv.push(0, dist / Math.max(4, P[i].w), 1, dist / Math.max(4, P[i].w)); const f = flowAt[i]; flow.push(f, f);
        if (i < n - 1 && !(under(i) && under(i + 1))) { const v = i * 2; idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); }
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
        // rd = (0..1 across the road, road width in metres); uv.y = distance along in metres, so stones and ruts keep a real size on every road
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 rd; varying vec2 vRUv; varying vec2 vRd; varying vec3 vRW;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvRUv = uv; vRd = rd;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvRW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vRUv; varying vec2 vRd; varying vec3 vRW; uniform sampler2D detailTex; float rh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`)
          .replace('vec4 diffuseColor = vec4( diffuse, opacity );', kind === 'cobble' ? `
  float t = vRd.x, W = vRd.y; float ax = t * W, al = vRUv.y;
  vec4 dn = texture2D(detailTex, vRW.xz / 3.0); vec4 dn2 = texture2D(detailTex, vRW.xz / 17.0);
  float gut = 0.32; float inner = step(gut, ax) * step(ax, W - gut);
  vec2 p; vec2 sz;
  if (inner > 0.5) { sz = vec2(0.46, 0.34); p = vec2(ax - gut, al) / sz; float row = floor(p.y); p.x += rh(vec2(row, 3.1)) * 0.9; }
  else { sz = vec2(0.30, 0.62); p = vec2(ax < gut ? ax : ax - (W - gut), al) / sz; p.y += ax < gut ? 0.0 : 0.5; }
  vec2 cid = floor(p); vec2 f = fract(p) - 0.5; float r1 = rh(cid), r2 = rh(cid + 7.3);
  f += (vec2(r1, r2) - 0.5) * 0.08;
  vec2 q = abs(f) - (0.5 - 0.11 - 0.04 * r2); float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  float stone = 1.0 - smoothstep(-0.02, 0.05, d);
  float dome = clamp(1.0 - dot(f, f) * 2.2, 0.0, 1.0);
  vec3 base = mix(vec3(0.33, 0.31, 0.28), vec3(0.42, 0.38, 0.33), r1); base = mix(base, vec3(0.30, 0.31, 0.32), step(0.72, r2) * 0.6);
  if (inner < 0.5) base *= 0.9;
  vec3 sc = base * (0.72 + 0.38 * dome) * (0.82 + 0.36 * dn.r) * (0.9 + 0.2 * dn2.g);
  float wear = smoothstep(0.45, 0.0, abs(t - 0.5)) * 0.08; sc += wear;
  vec3 mortar = vec3(0.13, 0.12, 0.10) * (0.8 + 0.4 * dn.g) + vec3(0.02, 0.04, 0.0) * step(0.6, dn2.b);
  vec3 c = mix(mortar, sc, stone);
  float edge = smoothstep(0.0, 0.025, t) * smoothstep(1.0, 0.975, t);
  vec4 diffuseColor = vec4(c, edge);` : `
  float t = vRd.x, W = vRd.y; vec4 dn = texture2D(detailTex, vRW.xz / 2.2); vec4 dn2 = texture2D(detailTex, vRW.xz / 13.0); vec4 dn3 = texture2D(detailTex, vRW.xz / 0.7);
  float rw = min(0.9 / W, 0.12); float ruts = 1.0 - 0.22 * (smoothstep(rw, 0.0, abs(t - 0.3)) + smoothstep(rw, 0.0, abs(t - 0.7))) * (0.7 + 0.3 * dn2.r);
  vec3 c = vec3(${kind === 'trail' ? '0.25, 0.20, 0.13' : kind === 'gravel' ? '0.37, 0.35, 0.32' : '0.30, 0.23, 0.15'}) * (0.72 + 0.5 * dn.r) * ruts;
  float peb = step(0.78, dn3.g) * (0.6 + 0.4 * dn3.b); c = mix(c, vec3(${kind === 'gravel' ? '0.50, 0.48, 0.45' : '0.40, 0.36, 0.30'}) * (0.8 + 0.4 * dn.b), peb * ${kind === 'trail' ? '0.35' : '0.55'});
  float mid = smoothstep(0.12, 0.0, abs(t - 0.5)) * step(0.55, dn2.g); c = mix(c, vec3(0.26, 0.32, 0.14) * (0.8 + 0.4 * dn.g), mid * ${kind === 'trail' ? '0.6' : '0.25'});
  float soft = 0.18 + dn2.g * 0.18; float edge = smoothstep(0.0, soft, t) * smoothstep(1.0, 1.0 - soft - dn2.b * 0.1, t) * (0.85 + 0.15 * dn.g);
  vec4 diffuseColor = vec4(c, edge * ${kind === 'trail' ? '0.88' : '0.96'});`);
      };
      m.customProgramCacheKey = () => 'road2-' + kind; // each road kind keeps its own shader
      mats[kind] = m; return m;
    };
    ['dirt', 'trail', 'cobble', 'gravel'].forEach(mk);
    const geos = { dirt: [], trail: [], cobble: [], gravel: [] };
    const ribbon = (pts, w, kind, yFn) => {
      const n = pts.length; if (n < 2) return; const pos = [], uv = [], rd = [], idx = []; let dist = 0; const across = kind === 'cobble' ? [0, 0.25, 0.5, 0.75, 1] : [0, 0.5, 1]; const A = across.length;
      for (let i = 0; i < n; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; let tx = b.x - a.x, tz = b.z - a.z; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L; const nx = -tz, nz = tx; if (i) dist += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
        const pw = pts[i].w || w; for (const t of across) { const o = (t - 0.5) * pw; const x = pts[i].x + nx * o, z = pts[i].z + nz * o; pos.push(x, yFn(pts[i], x, z), z); uv.push(t, dist); rd.push(t, pw); }
        if (i < n - 1) { const v = i * A; for (let q = 0; q < A - 1; q++) idx.push(v + q, v + q + 1, v + q + A, v + q + 1, v + q + A + 1, v + q + A); } // wound to face up (the old order faced down and was culled)
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('rd', new THREE.Float32BufferAttribute(rd, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx); geos[kind].push(g);
    };
    // kerbs: a raised dressed-stone edge on both sides of paved streets, broken where another street joins, at water and at bridges
    const kerbPos = [], kerbCol = [], kerbIdx = []; const townRoads = [];
    const kerb = (pts, w, self) => {
      const KW = 0.36, KH = 0.2; const isOpen = (x, z) => { if (G.waterAt(x, z) > G.heightAt(x, z) - 0.2) return true; for (const r of townRoads) { if (r === self) continue; const P = r.pts; for (let k = 0; k < P.length - 1; k++) { const ax = P[k][0], az = P[k][1], bx = P[k + 1][0], bz = P[k + 1][1]; const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1; const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); if (Math.hypot(x - ax - dx * u, z - az - dz * u) < r.w / 2 + 0.6) return true; } } for (const b of G.townBridges || []) for (const q of b.pts) if (Math.hypot(q.x - x, q.z - z) < b.w / 2 + 1.5) return true; return false; };
      const n = pts.length; let dist = 0;
      for (const side of [-1, 1]) { let prev = null; dist = 0;
        for (let i = 0; i < n; i++) {
          const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; let tx = b[0] - a[0], tz = b[1] - a[1]; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L; const nx = -tz * side, nz = tx * side; if (i) dist += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
          const ox = pts[i][0] + nx * (w / 2), oz = pts[i][1] + nz * (w / 2); const ix = ox - nx * KW, iz = oz - nz * KW; const open = i === 0 || i === n - 1 ? false : isOpen(ox + nx * 0.2, oz + nz * 0.2);
          const g0 = G.heightAt(ix, iz) + 0.09, g1 = G.heightAt(ox, oz) + 0.09; const cur = { ix, iz, ox, oz, g0, g1, open, dist };
          if (prev && !prev.open && !open) {
            const v = kerbPos.length / 3; const shade = 0.85 + 0.25 * U.hash2(Math.floor(dist / 0.9), side, 11);
            const P = [[prev.ix, prev.g0 - 0.05, prev.iz], [prev.ix, prev.g0 + KH, prev.iz], [prev.ox, prev.g1 + KH, prev.oz], [prev.ox, prev.g1 - 0.1, prev.oz], [cur.ix, cur.g0 - 0.05, cur.iz], [cur.ix, cur.g0 + KH, cur.iz], [cur.ox, cur.g1 + KH, cur.oz], [cur.ox, cur.g1 - 0.1, cur.oz]];
            for (const p of P) { kerbPos.push(p[0], p[1], p[2]); const top = p[1] > Math.min(prev.g0, cur.g0) + KH * 0.5 ? 1 : 0.82; kerbCol.push(0.70 * shade * top, 0.67 * shade * top, 0.62 * shade * top); }
            const f = side > 0 ? (a2, b2, c2) => kerbIdx.push(v + a2, v + b2, v + c2) : (a2, b2, c2) => kerbIdx.push(v + a2, v + c2, v + b2);
            f(0, 4, 1); f(1, 4, 5); f(1, 5, 2); f(2, 5, 6); f(2, 6, 3); f(3, 6, 7);
          }
          prev = cur;
        } }
    };
    const bridges = [];
    for (const R of G.roads) {
      const inB = new Uint8Array(R.pts.length); for (const b of R.bridges) for (let q = b.a; q <= b.b; q++) inB[q] = 1;
      // split into runs off-bridge; bridges get their own deck geometry
      let run = []; const flush = () => { if (run.length > 1) ribbon(run, R.w, { royal: 'cobble', cobbled: 'cobble', gravel: 'gravel', dirt: 'dirt', track: 'dirt' }[R.style] || (R.kind === 'trail' ? 'trail' : 'dirt'), (p, x, z) => Math.max(p.y, G.heightAt(x, z)) + 0.1); run = []; };
      for (let i = 0; i < R.pts.length; i++) { if (inB[i] && !(i > 0 && !inB[i - 1])) { if (!inB[i]) run.push(R.pts[i]); flush(); continue; } run.push(R.pts[i]); if (inB[i]) flush(); }
      flush();
      for (const b of R.bridges) { const pts = R.pts.slice(b.a, b.b + 1).map((p) => ({ x: p.x, z: p.z, y: p.y }));
        // make sure both ends come down onto the bank
        for (const end of [0, 1]) { const e = end ? pts[pts.length - 1] : pts[0], o = end ? pts[pts.length - 2] : pts[1]; if (!o) continue; const dx = e.x - o.x, dz = e.z - o.z, L = Math.hypot(dx, dz) || 1; const gy = G.heightAt(e.x, e.z); if (Math.abs(e.y - gy) > 0.25) { const x = e.x + dx / L * 3, z = e.z + dz / L * 3; const cap = { x, z, y: G.heightAt(x, z) + 0.05 }; if (end) pts.push(cap); else pts.unshift(cap); } }
        bridges.push({ pts, w: R.w + 1.4, stone: b.stone, water: b.water, style: b.style, ford: b.ford }); }
    }
    for (const T0 of G.towns) for (const l of T0.town.lines || []) {
      if (l.fromWorld && T0.turned) continue; // drawn from the world road instead (see gen.js keepThrough)
      const def = MA.TOWN_LINES[l.kind]; if (!def || def.group !== 'roads' || !l.points || l.points.length < 2) continue;
      let wp = MA.geom.curvePts ? MA.geom.curvePts(l.points, l.closed).map((q) => T0.toW(q[0], q[1])) : G.smoothLine(l.points.map((q) => T0.toW(q[0], q[1])), 3); wp = G.resample(wp, 2.5); const w = Math.max(2.2, (l.width || def.width) * X.FT * T0.scale);
      const sandy = !l.fromWorld && ['sand', 'gravel'].includes(T0.town.terrain) || [MA.T.desert, MA.T.dunes, MA.T.beach].includes(G.biomeAt ? G.biomeAt(T0.cx, T0.cz) : -1); // dirt vanishes on sand: use packed gravel there
      const kind = l.kind === 'road_main' ? 'cobble' : l.kind === 'path' ? (sandy ? 'gravel' : 'trail') : sandy || l.surface === 'gravel' ? 'gravel' : 'dirt';
      ribbon(wp.map(([x, z]) => ({ x, z })), w, kind, (p, x, z) => G.heightAt(x, z) + 0.09);
      townRoads.push({ pts: wp, w, kind });
    }
    for (const r of townRoads) if (r.kind === 'cobble' && r.w >= 3) kerb(r.pts, r.w, r);
    if (kerbIdx.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(kerbPos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(kerbCol, 3)); g.setIndex(kerbIdx); g.computeVertexNormals(); const km = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true })); km.receiveShadow = true; km.castShadow = false; km.name = 'kerbs'; group.add(km); }
    for (const kind in geos) if (geos[kind].length) { const g = THREE.BufferGeometryUtils.mergeGeometries(geos[kind]); geos[kind].forEach((q) => q.dispose()); const m = new THREE.Mesh(g, mats[kind]); m.receiveShadow = true; m.renderOrder = 0; group.add(m); }
    for (const b of G.townBridges || []) bridges.push(b);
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

  // a continuous strip (deck, parapet or rail) that follows the bridge points: offset sideways by `off`, `wd` wide, from y+y0 to y+y1
  function strip(THREE, P, off, wd, y0, y1, color) {
    const n = P.length; const pos = []; const L = [], R = [];
    const closed = n > 3 && Math.hypot(P[0].x - P[n - 1].x, P[0].z - P[n - 1].z) < 0.05;
    for (let i = 0; i < n; i++) { // mitred joins: the strip keeps its full width round sharp corners
      const ia = i > 0 ? i - 1 : closed ? n - 2 : 0, ic = i < n - 1 ? i + 1 : closed ? 1 : n - 1; const a = P[ia], c = P[ic], p = P[i];
      let d1x = p.x - a.x, d1z = p.z - a.z, d2x = c.x - p.x, d2z = c.z - p.z; let l1 = Math.hypot(d1x, d1z), l2 = Math.hypot(d2x, d2z); if (l1 < 1e-4) { d1x = d2x; d1z = d2z; l1 = l2; } if (l2 < 1e-4) { d2x = d1x; d2z = d1z; l2 = l1; } l1 = l1 || 1; l2 = l2 || 1;
      const n1x = d1z / l1, n1z = -d1x / l1, n2x = d2z / l2, n2z = -d2x / l2; let nx = n1x + n2x, nz = n1z + n2z; const ln = Math.hypot(nx, nz) || 1; nx /= ln; nz /= ln; const k = 1 / Math.max(0.45, nx * n1x + nz * n1z);
      L.push([p.x + nx * (off - wd / 2) * k, p.z + nz * (off - wd / 2) * k, p.y]); R.push([p.x + nx * (off + wd / 2) * k, p.z + nz * (off + wd / 2) * k, p.y]); }
    const quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    const V = (q, y) => [q[0], q[2] + y, q[1]];
    for (let i = 0; i < n - 1; i++) {
      const l0 = L[i], l1 = L[i + 1], r0 = R[i], r1 = R[i + 1];
      quad(V(l0, y1), V(l1, y1), V(r1, y1), V(r0, y1)); // top
      quad(V(r0, y0), V(r1, y0), V(l1, y0), V(l0, y0)); // bottom
      quad(V(l0, y0), V(l1, y0), V(l1, y1), V(l0, y1)); // left side
      quad(V(r0, y1), V(r1, y1), V(r1, y0), V(r0, y0)); // right side
    }
    for (const [q0, q1, k] of [[L[0], R[0], 0], [L[n - 1], R[n - 1], 1]]) { if (k) quad(V(q0, y0), V(q0, y1), V(q1, y1), V(q1, y0)); else quad(V(q1, y0), V(q1, y1), V(q0, y1), V(q0, y0)); }
    let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    // flat-shaded quads: fix normals of the side walls so each face lights evenly
    return X.paint(THREE, g, color, 0.06);
  }
  X.bridgeParts = function (E, b) {
    const THREE = E.THREE; const parts = []; const P = b.pts; const n = P.length; if (n < 2) return parts;
    const wood = '#7a5634', woodD = '#5a3e25', stone = '#8d877c', stoneD = '#6e695f', rope = '#b49a6a';
    const frame = (i) => { const a = P[i], c = P[Math.min(n - 1, i + 1)], a0 = P[Math.max(0, i - 1)]; const yaw = Math.atan2(c.x - a0.x, c.z - a0.z); return { a, yaw, nx: Math.cos(yaw), nz: -Math.sin(yaw) }; };
    // ---- ford: flat stepping stones (or just a gravel bar for shallows) across the water ----
    if (b.ford) { let L = 0; for (let i = 1; i < n; i++) L += Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z); const r = U.rng(Math.round(P[0].x * 7 + P[0].z * 13));
      for (let t = 0.7; t < L - 0.5; t += 0.9 + r() * 0.3) { let acc = 0, i = 0; while (i < n - 2 && acc + Math.hypot(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z) < t) { acc += Math.hypot(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z); i++; } const f = frame(i); const sg = Math.hypot(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z) || 1; const u = U.clamp((t - acc) / sg, 0, 1); const x = P[i].x + (P[i + 1].x - P[i].x) * u, z = P[i].z + (P[i + 1].z - P[i].z) * u, y = P[i].y + (P[i + 1].y - P[i].y) * u;
        const cols = b.ford === 'shallows' ? 1 : Math.max(2, Math.round(b.w / 1.3)); for (let c = 0; c < cols; c++) { const off = (c - (cols - 1) / 2) * (b.w / cols) + (r() - 0.5) * 0.4; const g = new THREE.DodecahedronGeometry(b.ford === 'shallows' ? 0.35 : 0.55 + r() * 0.2, 0); g.scale(1.1, b.ford === 'shallows' ? 0.25 : 0.4, 0.9); g.rotateY(r() * 6.28); g.translate(x + f.nx * off, y + 0.12, z + f.nz * off); parts.push(X.paint(THREE, g, b.ford === 'shallows' ? '#a39a86' : stoneD, 0.15)); } }
      return parts; }
    const style = b.style || (b.stone ? 'stone' : 'wood');
    // ---- rope bridge: slatted planks with gaps, rope hand-lines, tall posts at each end ----
    if (style === 'rope') {
      for (let i = 0; i < n - 1; i++) { const f = frame(i); const c = P[i + 1]; for (let k = 0; k < 2; k++) { const u = k / 2 + 0.15; const x = f.a.x + (c.x - f.a.x) * u, y = f.a.y + (c.y - f.a.y) * u, z = f.a.z + (c.z - f.a.z) * u; parts.push(X.cbox(THREE, b.w * 0.92, 0.08, 0.35, k ? wood : woodD, x, y - 0.05, z, f.yaw)); } }
      for (const sgn of [-1, 1]) { parts.push(strip(THREE, P, sgn * (b.w / 2 - 0.05), 0.07, 1.0, 1.07, rope)); parts.push(strip(THREE, P, sgn * (b.w / 2 - 0.05), 0.05, -0.08, -0.02, rope)); }
      for (const i of [0, n - 1]) { const f = frame(i); for (const sgn of [-1, 1]) parts.push(X.cbox(THREE, 0.25, 1.9, 0.25, woodD, f.a.x + f.nx * (b.w / 2) * sgn, f.a.y + 0.6, f.a.z + f.nz * (b.w / 2) * sgn)); }
      for (let i = 2; i < n - 1; i += 2) { const f = frame(i); for (const sgn of [-1, 1]) parts.push(X.cbox(THREE, 0.04, 1.05, 0.04, rope, f.a.x + f.nx * (b.w / 2 - 0.05) * sgn, f.a.y + 0.5, f.a.z + f.nz * (b.w / 2 - 0.05) * sgn)); }
      return parts; }
    parts.push(strip(THREE, P, 0, b.w, -0.45, 0.05, style === 'stone' ? stone : wood));
    if (style === 'stone') {
      // stone arch bridge: parapets with a coping stone, solid piers, and arched spandrel walls between them
      for (const sgn of [-1, 1]) { parts.push(strip(THREE, P, sgn * (b.w / 2 - 0.2), 0.4, 0.05, 0.95, stoneD)); parts.push(strip(THREE, P, sgn * (b.w / 2 - 0.2), 0.55, 0.95, 1.1, stone)); }
      const bay = Math.max(3, Math.round(n / Math.max(1, Math.round(n / 5)))); const spring = b.water - 0.3;
      for (let s0 = 0; s0 < n - 1; s0 += bay) { const s1 = Math.min(n - 1, s0 + bay);
        for (const i of [s0, s1]) { if (i === 0 || i === n - 1) continue; const f = frame(i); const bottom = Math.min(f.a.y - 1, b.water - 4); const hgt = f.a.y - 0.45 - bottom; if (hgt > 0.4) parts.push(X.cbox(THREE, b.w * 0.95, hgt, 1.4, stoneD, f.a.x, bottom + hgt / 2, f.a.z, f.yaw)); }
        // spandrel walls and the arch soffit, both sides
        const pos = []; const quad = (a, bb, c, d) => pos.push(...a, ...bb, ...c, ...a, ...c, ...d);
        for (let i = s0; i < s1; i++) { const archY = (k) => { const u = (k - s0) / Math.max(1, s1 - s0) * 2 - 1; const top = Math.min(P[s0].y, P[s1].y) - 0.6; const r = Math.max(0.4, top - spring); return spring + r * Math.sqrt(Math.max(0, 1 - u * u)); };
          const fa = frame(i), fb = frame(i + 1); const A = P[i], B = P[i + 1]; const ya = Math.min(A.y - 0.45, archY(i)), yb = Math.min(B.y - 0.45, archY(i + 1));
          for (const sgn of [-1, 1]) { const ax = A.x + fa.nx * (b.w / 2) * sgn, az = A.z + fa.nz * (b.w / 2) * sgn, bx = B.x + fb.nx * (b.w / 2) * sgn, bz = B.z + fb.nz * (b.w / 2) * sgn;
            if (sgn > 0) quad([ax, ya, az], [bx, yb, bz], [bx, B.y - 0.45, bz], [ax, A.y - 0.45, az]); else quad([bx, yb, bz], [ax, ya, az], [ax, A.y - 0.45, az], [bx, B.y - 0.45, bz]); }
          const l1 = [A.x - fa.nx * b.w / 2, ya, A.z - fa.nz * b.w / 2], l2 = [B.x - fb.nx * b.w / 2, yb, B.z - fb.nz * b.w / 2], r1 = [A.x + fa.nx * b.w / 2, ya, A.z + fa.nz * b.w / 2], r2 = [B.x + fb.nx * b.w / 2, yb, B.z + fb.nz * b.w / 2]; quad(l1, l2, r2, r1); }
        if (pos.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); parts.push(X.paint(THREE, g, stone, 0.08)); } }
      return parts; }
    // wooden bridge: rails on posts, trestle piers
    for (const s of [-1, 1]) parts.push(strip(THREE, P, s * (b.w / 2 - 0.2), 0.12, 0.95, 1.07, woodD));
    for (let i = 0; i < n; i++) { const f = frame(i);
      if (i % 2 === 0 || i === n - 1) for (const s of [-1, 1]) parts.push(X.cbox(THREE, 0.18, 1.1, 0.18, woodD, f.a.x + f.nx * (b.w / 2 - 0.2) * s, f.a.y + 0.5, f.a.z + f.nz * (b.w / 2 - 0.2) * s));
      if (i > 0 && i < n - 1 && i % 3 === 0) { const bottom = Math.min(f.a.y - 1, b.water - 4); const hgt = f.a.y - 0.4 - bottom; if (hgt > 0.5) for (const s of [-1, 1]) parts.push(X.cbox(THREE, 0.3, hgt, 0.3, woodD, f.a.x + f.nx * b.w * 0.4 * s, bottom + hgt / 2, f.a.z + f.nz * b.w * 0.4 * s)); } }
    return parts;
  };
})(window.MA = window.MA || {});
