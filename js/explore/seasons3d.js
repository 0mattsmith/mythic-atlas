/* D&D Map Builder - 3D Explore: seasons
   The 3D world stands in the season of its map (js/seasons.js): snow on ground, roofs, roads and trees, bare or coloured crowns, blossom,
   ice that bears a walker, and falling snow, leaves or petals. How much snow lies where, and which waters freeze, comes from the same rules
   as the map and the town plans (Seasons.coverAt, riverFrozen, bodyFrozen, townIced). In summer nothing here does anything.
   Everything is done by wrapping the other explore files, so it loads after them. */
'use strict';
(function (MA) {
  const X = MA.X, U = MA.util, T = MA.T, S = MA.Seasons; if (!S || !X.Engine) return; const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, base.bind(this), ...a); }; };
  let world = null, now = 'summer', cur = null; // the world being built, its season, and { cover, ice, canalIce } once known

  // ---------------------------------------------------------------- where snow lies and what is frozen
  wrap(X, 'buildWorld', async (base, w, opt, progress) => { world = w; now = S.of(w); cur = null; const G = await base(w, opt, progress); if (now === 'winter') freeze(G); return G; });
  // snow over the whole map, smoothed between cells
  const coverMap = (G) => {
    const w = world, b = S.coverBlock(w, 0, 0, w.W - 1, w.H - 1), { SX, SZ } = G.splat, out = new Uint8Array(SX * SZ), sand = w.settings.seasonSnow !== 'deep'; const at = (x, y) => b.a[(U.clamp(y, 0, w.H - 1) - b.y0) * b.w + U.clamp(x, 0, w.W - 1) - b.x0];
    for (let j = 0; j < SZ; j++) for (let i = 0; i < SX; i++) { const u = i * 2 * G.SP / G.CELL - 0.5, v = j * 2 * G.SP / G.CELL - 0.5, x = Math.floor(u), y = Math.floor(v), p = u - x, q = v - y; let c = (at(x, y) * (1 - p) + at(x + 1, y) * p) * (1 - q) + (at(x, y + 1) * (1 - p) + at(x + 1, y + 1) * p) * q; const k = Math.min(G.NZ - 1, j * 2) * G.NX + Math.min(G.NX - 1, i * 2); if (sand && (G.mask[k] & G.M.TOWN) && G.biome[k] === T.desert) c = 0; out[j * SX + i] = Math.round(U.clamp(c * (0.97 + 0.12 * G.nz(i / 9, j / 9)), 0, 1) * 255); }
    return out;
  };
  wrap(X, 'buildSplat', (base, G) => {
    base(G); if (now !== 'winter') return; const { A, B, C } = G.splat, cover = coverMap(G); cur = { cover, ice: null };
    for (let i = 0; i < cover.length; i++) { const a = cover[i] / 255 * 0.98, o = i * 4; if (a < 0.02) continue; for (let q = 0; q < 4; q++) { A[o + q] *= 1 - a; C[o + q] *= 1 - a; if (q !== 1) B[o + q] *= 1 - a; } B[o + 1] = Math.round(B[o + 1] * (1 - a) + 255 * a); }
  });
  const freeze = (G) => {
    if (!cur || world.settings.seasonFreeze === false) return; const w = world, { NX, NZ, SP } = G, ice = new Uint8Array(NX * NZ); let any = false;
    const spot = (x, z, r) => { const i0 = Math.max(0, Math.floor((x - r) / SP)), i1 = Math.min(NX - 1, Math.ceil((x + r) / SP)), j0 = Math.max(0, Math.floor((z - r) / SP)), j1 = Math.min(NZ - 1, Math.ceil((z + r) / SP)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (Math.hypot(i * SP - x, j * SP - z) <= r) ice[j * NX + i] = 255; any = true; };
    const cells = (list) => { for (const k of list) for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const q = k + dj * NX + di; if (q >= 0 && q < ice.length) ice[q] = 255; } any = any || list.length > 0; };
    const inTown = (x, z) => G.towns.find((t) => Math.hypot(x - t.cx, z - t.cz) < Math.max(t.rx, t.rz) * 1.1); const iced = (T0, o) => !!T0 && S.townIced(w, T0.stl, T0.town, { o });
    for (const L of G.lakes) { if (L.open || !L.samples) continue; const c = L.cells && L.cells[0]; if (L.body ? S.bodyFrozen(w, L.body) : c != null && S.waterFrozen(w, c % w.W, (c / w.W) | 0)) cells(L.samples); }
    // ponds and inland lakes that lie at sea level share the sea's surface here
    if (MA.Water) { const M = MA.Water.of(w).mask, on = new Map(), low = []; for (let k = 0; k < ice.length; k++) { if (G.h[k] >= 0) continue; const id = M[Math.min(w.H - 1, (((k / NX) | 0) * SP / G.CELL) | 0) * w.W + Math.min(w.W - 1, ((k % NX) * SP / G.CELL) | 0)]; if (!id) continue; if (!on.has(id)) on.set(id, S.bodyFrozen(w, id)); if (on.get(id)) low.push(k); } cells(low); }
    for (const R of G.rivers) { if (!R.line || !(R.town ? iced(inTown(R.pts[0].x, R.pts[0].z) || inTown(R.pts[R.pts.length >> 1].x, R.pts[R.pts.length >> 1].z), R.line) : S.riverFrozen(w, R.line))) continue; R.iced = true; for (const p of R.pts) if (!(p.y < 0.12 && G.heightAt(p.x, p.z) < -2.5)) spot(p.x, p.z, p.w / 2 + SP * 0.9); }
    for (const T0 of G.towns) for (const p of T0.water || []) if (!p.sea && p.cells && p.cells.length && iced(T0, p.poly)) cells(p.cells);
    for (const C of G.canals || []) if (C.T0 && S.townCover(w, C.T0.stl, C.T0.town) >= 0.52) { C.iced = true; for (const p of C.pts) spot(p.x, p.z, C.w / 2 + SP); }
    if (any) cur.ice = ice;
  };
  const icedAt = (G, x, z) => { if (!cur || !cur.ice) return false; const i = Math.round(x / G.SP), j = Math.round(z / G.SP); return i >= 0 && j >= 0 && i < G.NX && j < G.NZ && cur.ice[j * G.NX + i] > 127; };
  // ice bears anybody who comes to it from above
  wrap(X.Player.prototype, 'groundAt', function (base, x, z, yHint) { const g = base(x, z, yHint), E = this.E, G = E.G; if (E.cave || !cur || !cur.ice) return g; const C = G.canalAt && G.canalAt(x, z, -0.35), top = C ? (C.iced ? C.level : -1e4) : icedAt(G, x, z) ? G.waterAt(x, z) : -1e4; return top > g && (yHint == null || yHint > top - 1.4) ? top + 0.02 : g; });
  wrap(X.Player.prototype, 'teleport', function (base, ...a) { const r = base(...a); const y = this.groundAt(this.pos.x, this.pos.z); if (this.pos.y < y) this.pos.y = y + 0.2; return r; });

  // ---------------------------------------------------------------- plants
  const SNOW = '#eef3f8';
  const faces = (g, f) => { const p = g.attributes.position, c = g.attributes.color; for (let i = 0; i < p.count; i += 3) { const ux = p.getX(i + 1) - p.getX(i), uy = p.getY(i + 1) - p.getY(i), uz = p.getZ(i + 1) - p.getZ(i), vx = p.getX(i + 2) - p.getX(i), vy = p.getY(i + 2) - p.getY(i), vz = p.getZ(i + 2) - p.getZ(i); const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, q = f(ny / (Math.hypot(nx, ny, nz) || 1), c.getX(i), c.getY(i), c.getZ(i)); if (q) for (let k = 0; k < 3; k++) c.setXYZ(i + k, q[0], q[1], q[2]); } return g; };
  const like = (def, f) => Object.assign({}, def, { hi: faces(def.hi.clone(), f), lo: faces(def.lo.clone(), f) });
  const capped = (THREE, def, from) => { const s = new THREE.Color(SNOW); return like(def, (ny, r) => (ny > from ? [s.r, s.g, s.b] : null)); };
  // leaves are the faces that are greener than they are red
  const leafy = (THREE, def, col) => { const c = new THREE.Color(col); let hi = 0; faces(def.hi, (n, r, g) => { if (g > r) hi = Math.max(hi, g); return null; }); return like(def, (ny, r, g) => { if (!(g > r)) return null; const k = Math.min(1.15, 0.55 + 0.55 * g / (hi || 1)); return [c.r * k, c.g * k, c.b * k]; }); };
  const bare = (THREE, def, h, r, bark, spread) => {
    const mk = (lo) => { const parts = [], col = new THREE.Color(bark), s = new THREE.Color(SNOW); const limb = (x, y, z, dx, dy, dz, L, r0, r1, seg) => { let g = new THREE.CylinderGeometry(r1, r0, L, seg, 1, true); g.translate(0, L / 2, 0); const d = new THREE.Vector3(dx, dy, dz).normalize(); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d)); g.translate(x, y, z); g = g.toNonIndexed(); g.deleteAttribute('uv'); const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); parts.push(g); return [x + d.x * L, y + d.y * L, z + d.z * L]; };
      limb(0, 0, 0, 0.04, 1, 0.02, h * 0.62, r, r * 0.55, lo ? 4 : 6); const n = lo ? 5 : 7;
      for (let i = 0; i < n; i++) { const a = i * 2.4, y = h * (0.36 + 0.26 * i / n), L = h * spread * (1 - 0.35 * i / n), up = 0.75 + 0.5 * i / n, c = Math.cos(a), z = Math.sin(a), e = limb(0, y, 0, c, up, z, L, r * 0.42, r * 0.16, lo ? 3 : 4); if (lo) continue; for (const k of [-0.7, 0.6]) { const m = 0.55 + 0.1 * k, l = Math.hypot(1, up); limb(c / l * L * m, y + up / l * L * m, z / l * L * m, Math.cos(a + k), up + 0.2, Math.sin(a + k), L * 0.5, r * 0.2, r * 0.07, 3); } limb(e[0], e[1], e[2], c * 0.5, 1, z * 0.5, L * 0.3, r * 0.15, r * 0.05, 3); }
      const g = THREE.BufferGeometryUtils.mergeGeometries(parts); parts.forEach((p) => p.dispose()); return faces(g, (ny) => (ny > 0.24 ? [s.r, s.g, s.b] : null)); };
    return { hi: mk(false), lo: mk(true), r: def.r, h: def.h };
  };
  const FALL = { oak: '#d98a2c', oak2: '#e0ad3a', birch: '#e8c23e', ancient: '#b8602a', bush: '#b5762e', willow: '#c2a23a' };
  wrap(X, 'buildPlantGeos', (base, THREE) => {
    const P = base(THREE); if (now === 'summer') return P; const add = (k, d) => { d.hi.computeBoundingSphere(); d.lo.computeBoundingSphere(); P[k] = d; };
    if (now === 'winter') { add('oak:w', bare(THREE, P.oak, 6.8, 0.42, '#54443a', 0.36)); add('oak2:w', bare(THREE, P.oak2, 6.2, 0.36, '#5f4d3f', 0.38)); add('birch:w', bare(THREE, P.birch, 7.8, 0.2, '#cfcac0', 0.24)); add('ancient:w', bare(THREE, P.ancient, 13, 0.85, '#41342c', 0.38)); add('willow:w', bare(THREE, P.willow, 5.8, 0.48, '#5b4c40', 0.4)); { const s = new THREE.Color(SNOW); let n = 0; add('pine:w', like(P.pine, (ny, r, g) => (ny > 0.05 && g > r && U.hash2(n++, 5, 9) < 0.62 ? [s.r, s.g, s.b] : null))); } for (const k of ['bush', 'rock', 'boulder', 'dead']) add(k + ':w', capped(THREE, P[k], k === 'dead' ? 0.4 : 0.5)); }
    else if (now === 'autumn') for (const k in FALL) add(k + ':a', leafy(THREE, P[k], FALL[k]));
    else for (const [k, c] of [['oak', '#f3cdd6'], ['oak2', '#f0b6c4'], ['birch', '#fbeef0']]) add(k + ':b', leafy(THREE, P[k], c));
    return P;
  });
  const V = X.Vegetation.prototype;
  // which look a plant takes where it stands
  const dress = (veg, type, x, z, planted) => { let k = ''; if (now === 'winter') { const G = veg.G, s = G.splat, i = U.clamp(Math.round(x / G.SP / 2), 0, s.SX - 1), j = U.clamp(Math.round(z / G.SP / 2), 0, s.SZ - 1); if (cur && cur.cover[j * s.SX + i] > 76) k = ':w'; } else if (now === 'autumn') k = ':a'; else if (now === 'spring' && (planted && type === 'oak2' ? U.hash2(Math.round(x), Math.round(z), 61) < 0.9 : U.hash2(Math.round(x), Math.round(z), 61) < 0.17)) k = ':b'; return k && veg.typeIdx[type + k] != null ? type + k : type; };
  wrap(V, 'addExtra', function (base, type, x, y, z, s, rot) { return base(now === 'summer' ? type : dress(this, type, x, z, true), x, y, z, s, rot); });
  wrap(V, 'chunk', function (base, ci, cj) { const c = base(ci, cj); if (now !== 'summer' && !c.dressed) { c.dressed = true; for (const it of c.items) it[0] = this.typeIdx[dress(this, this.types[it[0]], it[1], it[3])]; } return c; });
  // no two crowns turn quite the same colour
  wrap(V, 'buildInstanced', function (base, items, key, shadow) { const out = base(items, key, shadow); if (now !== 'autumn') return out; const THREE = this.THREE, col = new THREE.Color(), by = this.types.map(() => []); for (const it of items) by[it[0]].push(it); let m = 0; by.forEach((list, t) => { if (!list.length) return; const mesh = out[m++]; if (!this.types[t].endsWith(':a')) return; list.forEach((it, i) => { const v = U.hash2(Math.round(it[1] * 3), Math.round(it[3] * 3), 71), q = 0.82 + U.hash2(Math.round(it[1] * 5), Math.round(it[3]), 72) * 0.26; mesh.setColorAt(i, v < 0.24 ? col.setRGB(0.86 * q, 0.42 * q, 0.55 * q) : v < 0.44 ? col.setRGB(0.72 * q, 0.62 * q, 0.7 * q) : v < 0.62 ? col.setRGB(1.05 * q, 0.74 * q, 0.7 * q) : col.setRGB(q, q, q)); }); mesh.instanceColor.needsUpdate = true; }); return out; });

  // ---------------------------------------------------------------- snow on everything built, and ice in the water
  let made = 0;
  const snowy = (m, tex, scale, amount) => {
    if (m.userData.snowy) return; m.userData.snowy = true; const old = m.onBeforeCompile, key = m.customProgramCacheKey.call(m) + '|snow' + ++made;
    m.onBeforeCompile = function (sh, r) {
      if (old) old.call(this, sh, r); sh.uniforms.snowTex = { value: tex }; sh.uniforms.snowScale = { value: scale };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSnP; varying vec3 vSnN;').replace('#include <project_vertex>', `#include <project_vertex>
  { vec4 sp = vec4(transformed, 1.0); vec3 sn = objectNormal;
  #ifdef USE_INSTANCING
  sp = instanceMatrix * sp; sn = mat3(instanceMatrix) * sn;
  #endif
  vSnP = (modelMatrix * sp).xyz; vSnN = mat3(modelMatrix) * sn; }`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSnP; varying vec3 vSnN; uniform sampler2D snowTex; uniform vec2 snowScale;').replace('#include <color_fragment>', `#include <color_fragment>
  { float sc = texture2D(snowTex, vSnP.xz * snowScale).r; vec2 sq = vSnP.xz * 1.7; float sr = fract(sin(dot(floor(sq), vec2(12.9898, 78.233))) * 43758.5453);
  sc = smoothstep(0.1, 0.8, sc) * smoothstep(0.3, 0.55, normalize(vSnN).y) * (0.94 + 0.06 * sr); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.88, 0.93), sc * ${amount.toFixed(2)}); }`);
    };
    m.customProgramCacheKey = () => key; m.needsUpdate = true;
  };
  const icy = (m, tex) => {
    m.uniforms.iceTex = { value: tex }; const swap = (s, a, b) => { if (!s.includes(a)) console.warn('Seasons: the water shader has changed', a); return s.replace(a, b); };
    m.vertexShader = swap(swap(m.vertexShader, 'uniform float uTime;', 'uniform float uTime; uniform sampler2D iceTex; uniform vec2 hScale;'), '* 0.18;', '* 0.18 * (1.0 - texture2D(iceTex, p.xz * hScale).r);');
    m.fragmentShader = swap(swap(m.fragmentShader, 'uniform float night;', 'uniform float night; uniform sampler2D iceTex;'), 'gl_FragColor = vec4(col, alpha);', `
          vec2 iq = vW.xz * hScale; float ic = iq.x < 0.0 || iq.y < 0.0 || iq.x > 1.0 || iq.y > 1.0 ? 0.0 : smoothstep(0.35, 0.65, texture2D(iceTex, iq).r);
          if (ic > 0.0) {
            vec4 ia = texture2D(detailTex, q / 37.0), ib = texture2D(detailTex, q / 9.0 + 0.3), ie = texture2D(detailTex, q / 3.1);
            vec3 ice = mix(vec3(0.34, 0.52, 0.62), vec3(0.13, 0.27, 0.37), clamp(dd, 0.0, 1.0) * 0.75) * (0.85 + 0.3 * ib.g);
            float dust = smoothstep(0.4, 0.68, ia.r * 0.65 + ib.r * 0.35); float cr = (1.0 - smoothstep(0.004, 0.018, abs(ia.g - 0.5 + (ib.b - 0.5) * 0.12))) * (1.0 - dust);
            ice = mix(ice, vec3(0.62, 0.76, 0.84), cr * 0.6); ice = mix(ice, vec3(0.80, 0.85, 0.91) * (0.92 + 0.12 * ie.r), dust * 0.9);
            float day = 0.45 + 0.55 * clamp(sunDir.y * 1.4, 0.0, 1.0); ice *= day * mix(vec3(1.0), vec3(0.16, 0.2, 0.34), night); vec3 I = normalize(vec3((ib.r - 0.5) * 0.06, 1.0, (ib.g - 0.5) * 0.06)); vec3 IR = reflect(-V, I);
            ice = mix(ice, mix(skyCol, zenCol, clamp(IR.y, 0.0, 1.0)), (0.04 + 0.6 * pow(1.0 - max(dot(I, V), 0.0), 4.0)) * (1.0 - dust * 0.8)); ice += sunCol * pow(max(dot(IR, normalize(sunDir)), 0.0), 90.0) * 0.5 * (1.0 - dust) * (1.0 - night);
            col = mix(col, ice, ic); alpha = mix(alpha, 1.0, ic);
          }
          gl_FragColor = vec4(col, alpha);`);
    m.needsUpdate = true;
  };
  const GROUND = { spring: { 0: '#5fa32f', 1: '#97ae48', 2: '#3d5a20' }, autumn: { 0: '#8c8a38', 1: '#aa9650', 2: '#6a4a28' }, winter: { 0: '#857c4c', 1: '#a39763', 2: '#4a4030' } };
  const bytes = (THREE, a, w, h) => { const t = new THREE.DataTexture(a, w, h, THREE.RedFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t; };

  // ---------------------------------------------------------------- things in the air: a box of flakes that moves with the camera
  const AIR = { winter: { n: 2600, col: ['#ffffff'], size: 0.075, fall: 1.5, sway: 0.5, a: 0.85 }, autumn: { n: 170, col: ['#c4622a', '#d6962f', '#ab4428', '#d9ad3c'], size: 0.13, fall: 0.9, sway: 1.3, a: 1 }, spring: { n: 130, col: ['#f6cdd7', '#fbeef0'], size: 0.085, fall: 0.6, sway: 1.2, a: 0.95 } }, BOX = 44;
  const air = (E) => {
    const THREE = E.THREE, q = AIR[now], n = q.n, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), r = U.rng(515), c = new THREE.Color(); for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) pos[i * 3 + k] = r() * BOX; c.set(q.col[(r() * q.col.length) | 0]); c.toArray(col, i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: E.uTime, cam: { value: new THREE.Vector3() }, px: { value: 800 }, amount: { value: 0 }, light: { value: 1 } }, vertexShader: `
      attribute vec3 color; varying vec3 vC; varying float vA; uniform float uTime, px, amount; uniform vec3 cam;
      void main() { vC = color; float id = position.x * 7.13 + position.z * 3.7; vec3 p = position; float sp = ${q.fall.toFixed(2)} * (0.7 + fract(id) * 0.6);
        p.y -= uTime * sp; p.x += uTime * 0.5 + sin(uTime * 0.9 + id) * ${q.sway.toFixed(2)}; p.z += cos(uTime * 0.7 + id * 1.3) * ${q.sway.toFixed(2)};
        p = mod(p - cam, ${BOX}.0) - ${BOX / 2}.0; float d = length(p); vA = step(fract(id * 5.3), amount) * smoothstep(${BOX / 2}.0, ${BOX / 4}.0, d) * smoothstep(0.6, 2.0, d);
        vec4 mv = viewMatrix * vec4(p + cam, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = max(1.0, ${q.size.toFixed(3)} * px / max(0.1, -mv.z)); }`, fragmentShader: `
      varying vec3 vC; varying float vA; uniform float light; void main() { if (vA < 0.01) discard; vec2 q = gl_PointCoord - 0.5; float r = ${now === 'winter' ? 'length(q)' : 'length(vec2(q.x * 0.8 + q.y * 0.6, (q.y * 0.8 - q.x * 0.6) * 1.9))'}; float a = smoothstep(0.5, ${now === 'winter' ? '0.1' : '0.42'}, r) * vA * ${q.a.toFixed(2)}; if (a < 0.01) discard; gl_FragColor = vec4(vC * light, a); 
      #include <colorspace_fragment>
      }` });
    const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 5; p.name = 'season-air'; E.scene.add(p); return p;
  };
  // how thick it falls here: snow where snow lies, leaves and petals where trees grow
  const LEAFY = new Set([T.forest, T.ancient, T.valley, T.grass, T.hills, T.swamp, T.marsh, T.plains, T.farmland]), WOODS = new Set([T.forest, T.ancient, T.valley]);
  const airAt = (G, x, z) => { if (now === 'winter') { const s = G.splat, i = Math.round(x / G.SP / 2), j = Math.round(z / G.SP / 2); return cur && i >= 0 && j >= 0 && i < s.SX && j < s.SZ ? U.clamp(cur.cover[j * s.SX + i] / 255 * 1.2 - 0.15, 0, 1) : 0.4; } const b = G.biome[G.sampleIndex(x, z)]; return WOODS.has(b) ? 1 : LEAFY.has(b) ? 0.35 : 0; };

  const EP = X.Engine.prototype;
  wrap(EP, 'init', async function (base, progress) {
    await base(progress); if (now === 'summer') return; const E = this, THREE = E.THREE, G = E.G; const cols = E.terrain.uniforms.matCol.value; for (const [i, c] of Object.entries(GROUND[now])) cols[i].set(c);
    { const g = E.grass.mat, old = g.onBeforeCompile, k = 'grass-' + now; g.onBeforeCompile = function (sh, r) { old.call(this, sh, r); sh.vertexShader = sh.vertexShader.replace('if (r2 > 0.985', now === 'spring' ? 'if (r2 > 0.94' : 'if (r2 > 2.0'); }; g.customProgramCacheKey = () => k; }
    if (now === 'winter' && cur) {
      const tex = bytes(THREE, cur.cover, G.splat.SX, G.splat.SZ), scale = new THREE.Vector2(1 / (2 * G.SP * G.splat.SX), 1 / (2 * G.SP * G.splat.SZ)); E.seasonTex = [tex]; const road = new Set(); const roads = E.scene.getObjectByName('roads'); if (roads) roads.traverse((o) => { if (o.isMesh && o.material.transparent) road.add(o.material); });
      for (const name of ['water', 'roads', 'towns']) { const g = E.scene.getObjectByName(name); if (g) g.traverse((o) => { for (const m of o.isMesh ? [].concat(o.material) : []) if (m.isMeshLambertMaterial && m !== E.mats.glow) snowy(m, tex, scale, road.has(m) ? 0.66 : 0.95); }); }
      if (cur.ice) { const it = bytes(THREE, cur.ice, G.NX, G.NZ); E.seasonTex.push(it); for (const m of E.waterMats) icy(m, it); for (const R of G.rivers) if (R.iced) R.fallInfo = []; }
    }
    E.air = air(E);
  });
  wrap(EP, 'updateSky', function (base, dt) { const r = base(dt); if (this.air) { const u = this.air.material.uniforms, p = this.camera.position; u.cam.value.copy(p); u.px.value = this.renderer.domElement.height * 0.9; const q = this.underwater ? 0 : airAt(this.G, p.x, p.z) * U.clamp(this.quality.particles, 0, 1); u.amount.value += (q - u.amount.value) * Math.min(1, (dt || 0.016) * 2); u.light.value = 1 - this.night * 0.62; this.air.visible = u.amount.value > 0.01; } return r; });
  wrap(EP, 'dispose', function (base) { if (this.air) this.air.material.dispose(); for (const t of this.seasonTex || []) t.dispose(); return base(); });
  if (X.Aquatic) wrap(X.Aquatic.prototype, 'rebuild', function (base, x, z) { const r = base(x, z); if (cur && cur.ice && this.lily) this.lily.count = 0; return r; });
  // frozen water makes no sound, and few birds sing in the snow
  if (X.Audio) { wrap(X.Audio.prototype, 'update', function (base, dt) { const r = base(dt); if (this.ok && cur && cur.ice) { const p = this.E.player.pos; if (icedAt(this.E.G, p.x, p.z) || [0, 1, 2, 3].some((a) => icedAt(this.E.G, p.x + Math.cos(a * 1.57) * 14, p.z + Math.sin(a * 1.57) * 14))) this.water.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3); } return r; }); wrap(X.Audio.prototype, 'chirp', function (base) { if (now !== 'winter' || Math.random() < 0.2) base(); }); wrap(X.Audio.prototype, 'cricket', function (base) { if (now !== 'winter') base(); }); }
})(window.MA = window.MA || {});
