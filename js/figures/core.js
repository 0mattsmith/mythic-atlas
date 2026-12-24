/* D&D Map Builder - figures, part 1: the body.
   People built from one realistic body whose face and build are blended from a few hundred shapes (MakeHuman, CC0),
   so every character can have a face of their own. This file unpacks the data, blends a body from a spec, fits hair,
   brows and eyes to it and makes three.js meshes on one skeleton. Units are metres / 10 (decimetres) until the end. */
'use strict';
(function (root) {
  const F = root.Figures = root.Figures || {};
  let D = null, THREE = null;
  const NV = 19158; F.NV = NV;

  // ---------- unpacking ----------
  F.load = async function (three) {
    THREE = F.THREE = three; if (D) return D;
    const src = globalThis.FIGURES_DATA; const bin = atob(src.z); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const raw = new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    const get = ([pos, n, t]) => {
      if (t === 'u1') return raw.subarray(pos, pos + n);
      const out = new Uint8Array(n * 2); for (let i = 0; i < n; i++) { out[i * 2] = raw[pos + i]; out[i * 2 + 1] = raw[pos + n + i]; }
      return t === 'i2' ? new Int16Array(out.buffer) : new Uint16Array(out.buffer);
    };
    const m = src.m; D = F.D = { m, get, A: {}, morph: {}, proxy: {}, img: {} };
    for (const k in m.arrays) D.A[k] = get(m.arrays[k]);
    D.base = Float32Array.from(D.A.base, (v) => v * m.step); D.uv = Float32Array.from(D.A.uv, (v) => v / 32767);
    await Promise.all(Object.keys(m.images).map(async (k) => { const [a, mime] = m.images[k]; D.img[k] = await createImageBitmap(new Blob([get(a)], { type: mime })); }));
    // which faces belong to the head's own piece of the skin map: follow shared map corners from the crown
    const [f0, fn] = m.groups.body; const par = new Int32Array(D.uv.length / 2).map((_, i) => i); const find = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
    const fu = D.A.faceUV, fv = D.A.faces; for (let i = f0; i < f0 + fn; i++) for (let k = 1; k < 4; k++) par[find(fu[i * 4 + k])] = find(fu[i * 4]);
    let top = f0; for (let i = f0; i < f0 + fn; i++) if (D.base[fv[i * 4] * 3 + 1] > D.base[fv[top * 4] * 3 + 1]) top = i;
    const hr = find(fu[top * 4]); D.isHead = new Uint8Array(fn); for (let i = 0; i < fn; i++) D.isHead[i] = find(fu[(f0 + i) * 4]) === hr ? 1 : 0;
    return D;
  };
  const morph = (n) => {
    if (D.morph[n]) return D.morph[n]; const r = D.m.morphs[n]; if (!r) return null; const di = D.get(r[0]), q = D.get(r[1]); const n0 = di.length; const ix = new Uint16Array(n0), d = new Float32Array(n0 * 3); let a = 0;
    for (let i = 0; i < n0; i++) { a += di[i]; ix[i] = a; for (let k = 0; k < 3; k++) d[i * 3 + k] = q[k * n0 + i] * D.m.step; } return (D.morph[n] = { ix, d });
  };
  F.addMorph = (P, n, w) => { if (!w) return; const m = morph(n); if (!m) { return; } const { ix, d } = m; for (let i = 0; i < ix.length; i++) { const v = ix[i] * 3; P[v] += d[i * 3] * w; P[v + 1] += d[i * 3 + 1] * w; P[v + 2] += d[i * 3 + 2] * w; } };
  const PAIRS = [['-decr', '-incr'], ['-down', '-up'], ['-concave', '-convex'], ['-backward', '-forward'], ['-compress', '-uncompress'], ['-in', '-out']];
  // a two-way shape: -1..1 picks the "less" or "more" half
  F.addSigned = (P, n, w) => { if (!w) return; if (D.m.morphs[n]) return F.addMorph(P, n, w); for (const [a, b] of PAIRS) if (D.m.morphs[n + a] || D.m.morphs[n + b]) return F.addMorph(P, n + (w < 0 ? a : b), Math.abs(w)); console.warn('no shape', n); };

  // ---------- blending a body ----------
  const tri = (v) => { const x = Math.min(1, Math.max(0, v)); return { min: Math.max(0, 1 - 2 * x), average: 1 - Math.abs(2 * x - 1), max: Math.max(0, 2 * x - 1) }; };
  F.shape = function (s) {
    const P = new Float32Array(D.base); const male = s.sex; const age = Math.max(0, s.age); const ages = [['young', 1 - age], ['old', age]]; /* grown-ups only: a child needs a model of its own */ const mu = tri(s.muscle), we = tri(s.weight);
    for (const [g, wg] of [['male', male], ['female', 1 - male]]) for (const [a, wa] of ages) {
      if (!(wg * wa)) continue; for (const r in s.race) F.addMorph(P, `${r}-${g}-${a}`, s.race[r] * wg * wa);
      for (const m in mu) for (const w in we) { const x = mu[m] * we[w]; if (x) F.addMorph(P, `${g}-${a}-${m}muscle-${w}weight`, x * wg * wa); }
    }
    for (const k in s.face) F.addSigned(P, k, s.face[k]); for (const k in s.mood || {}) F.addMorph(P, 'x:' + k, s.mood[k]);
    if (s.sculpt) s.sculpt(P, F); if (s.beast) F.beastShape(P, s.beast);
    F.plainEars = P; if (s.ears) { F.plainEars = new Float32Array(P); F.addSigned(P, 'ear-shape-pointed', s.ears.point || 1); F.earLong(P, s.ears.long || 0, s.ears.back); } // hair is fitted to the head without its long ears
    return P;
  };
  F.centre = (P, ids) => { let x = 0, y = 0, z = 0; for (const i of ids) { x += P[i * 3]; y += P[i * 3 + 1]; z += P[i * 3 + 2]; } const n = ids.length; return [x / n, y / n, z / n]; };
  F.joints = (P) => { const J = {}; for (const b of D.m.bones) J[b.name] = { h: F.centre(P, b.head), t: F.centre(P, b.tail), parent: b.parent }; return J; };

  // vertex normals of the whole body (averaged over shared corners, so map seams don't show)
  F.normals = function (P, faces, n) {
    const N = new Float32Array(n * 3); for (let i = 0; i < faces.length; i += 4) { const a = faces[i] * 3, b = faces[i + 1] * 3, c = faces[i + 2] * 3, d = faces[i + 3] * 3; const ux = P[c] - P[a], uy = P[c + 1] - P[a + 1], uz = P[c + 2] - P[a + 2], vx = P[d] - P[b], vy = P[d + 1] - P[b + 1], vz = P[d + 2] - P[b + 2]; const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const q of d === c ? [a, b, c] : [a, b, c, d]) { N[q] += x; N[q + 1] += y; N[q + 2] += z; } }
    for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; } return N;
  };

  // ---------- fitted pieces (hair, brows, lashes, eyes) ----------
  F.proxy = function (n) {
    if (D.proxy[n]) return D.proxy[n]; const r = D.m.proxies[n]; if (!r) throw new Error('no piece ' + n); const g = D.get;
    return (D.proxy[n] = { n: r.n, scale: r.scale, refs: g(r.refs), w: Float32Array.from(g(r.w), (v) => v / 10000), off: Float32Array.from(g(r.off), (v) => v / 10000), faces: g(r.faces), fuv: g(r.fuv), uv: Float32Array.from(g(r.uv), (v) => v / 16000), image: r.image });
  };
  F.fit = function (px, P) {
    const Q = new Float32Array(px.n * 3); const sc = px.scale.map(([a, b, d], k) => Math.abs(P[a * 3 + k] - P[b * 3 + k]) / d);
    for (let i = 0; i < px.n; i++) for (let k = 0; k < 3; k++) { let v = px.off[i * 3 + k] * sc[k]; for (let j = 0; j < 3; j++) v += P[px.refs[i * 3 + j] * 3 + k] * px.w[i * 3 + j]; Q[i * 3 + k] = v; }
    return Q;
  };
  F.fitSkin = function (px) { // bone weights borrowed from the reference points
    if (px.si) return; const si = px.si = new Uint8Array(px.n * 4), sw = px.sw = new Uint8Array(px.n * 4); const { skinIndex, skinWeight } = D.A;
    for (let i = 0; i < px.n; i++) { const acc = new Map(); for (let j = 0; j < 3; j++) { const r = px.refs[i * 3 + j], w = Math.max(0, px.w[i * 3 + j]); for (let k = 0; k < 4; k++) { const b = skinIndex[r * 4 + k]; acc.set(b, (acc.get(b) || 0) + w * skinWeight[r * 4 + k]); } } const t = [...acc].sort((a, b) => b[1] - a[1]).slice(0, 4); const s = t.reduce((a, b) => a + b[1], 0) || 1; t.forEach(([b, w], k) => { si[i * 4 + k] = b; sw[i * 4 + k] = Math.round(w / s * 255); }); }
  };

  // quads with their own map corners -> a three.js geometry. extra: { name: [array, size] } per source vertex, morphs: [[name, positions]]
  F.geometry = function (o) {
    const { P, N, faces, fuv, uv, si, sw } = o; const map = new Map(); const src = [], uvs = [], idx = []; const uvf = o.uvMap || ((u, v) => [u, v]);
    const id = (v, t) => { const key = v * 65536 + t; let r = map.get(key); if (r === undefined) { r = src.length; map.set(key, r); src.push(v); const q = uvf(uv[t * 2], uv[t * 2 + 1]); uvs.push(q[0], q[1]); } return r; };
    for (let i = 0; i < faces.length; i += 4) { if (o.keep && !o.keep(i / 4)) continue; const a = id(faces[i], fuv[i]), b = id(faces[i + 1], fuv[i + 1]), c = id(faces[i + 2], fuv[i + 2]), d = id(faces[i + 3], fuv[i + 3]); idx.push(a, b, c); if (d !== c) idx.push(a, c, d); }
    const g = new THREE.BufferGeometry(); const pick = (A, k, T) => { const r = new T(src.length * k); src.forEach((v, i) => { for (let j = 0; j < k; j++) r[i * k + j] = A[v * k + j]; }); return r; };
    g.setAttribute('position', new THREE.BufferAttribute(pick(P, 3, Float32Array), 3)); g.setAttribute('normal', new THREE.BufferAttribute(pick(N, 3, Float32Array), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(pick(si, 4, Uint8Array), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(pick(sw, 4, Uint8Array), 4, true));
    for (const k in o.extra || {}) g.setAttribute(k, new THREE.BufferAttribute(pick(o.extra[k][0], o.extra[k][1], Float32Array), o.extra[k][1]));
    if (o.morphs) { g.morphTargetsRelative = true; g.morphAttributes.position = o.morphs.map((Q) => { const a = pick(Q, 3, Float32Array), b = g.attributes.position.array; for (let i = 0; i < a.length; i++) a[i] -= b[i]; return new THREE.BufferAttribute(a, 3); }); }
    g.setIndex(idx); g.userData.src = src; return g;
  };

  // ---------- skeleton: every bone starts unrotated at its joint, so poses are plain turns about the room's axes ----------
  F.skeleton = function (J) {
    const by = {}; const list = D.m.bones.map((b) => { const q = new THREE.Bone(); q.name = b.name; by[b.name] = q; return q; }); let rootB = null;
    for (const b of D.m.bones) { const h = J[b.name].h, p = b.parent ? J[b.parent].h : [0, 0, 0]; by[b.name].position.set(h[0] - p[0], h[1] - p[1], h[2] - p[2]); if (b.parent) by[b.parent].add(by[b.name]); else rootB = by[b.name]; }
    return { list, by, root: rootB };
  };
})(typeof window !== 'undefined' ? (window.MA = window.MA || {}) : globalThis);
