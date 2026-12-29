/* D&D Map Builder - figures, part 3: from a character's spec to a three.js model. */
'use strict';
(function (root) {
  const F = root.Figures;
  // made in steps: a yield is a moment where whoever asked may let the app draw first (js/faces.js). F.build does it all at once
  F.build = function (spec) { const g = F.buildSteps(spec); let r = g.next(); while (!r.done) r = g.next(); return r.value; };
  F.buildSteps = function* (spec) {
    const T = F.THREE, D = F.D, U = F.util; const s = Object.assign({ sex: 0.5, age: 0.1, muscle: 0.5, weight: 0.5, race: { caucasian: 1 }, face: {}, mood: {}, height: 1.75, skin: '#e8b896', eyes: '#6a4a2a', hair: 'short', hairColor: '#4a3020', brow: 'brow1' }, spec);
    const P = F.shape(s), P0 = F.plainEars; const N = F.normals(P, D.A.faces.subarray(0, D.m.groups.body[1] * 4), F.NV); const J = F.joints(P); const sk = F.skeleton(J); const G = new T.Group(); const skel = new T.Skeleton(sk.list);
    const fig = { group: G, bones: sk.by, joints: J, P, N, spec: s, blink: [], meshes: {} }; const [f0, fn] = D.m.groups.body; const faces = D.A.faces.subarray(f0 * 4, (f0 + fn) * 4), fuv = D.A.faceUV.subarray(f0 * 4, (f0 + fn) * 4); const si = D.A.skinIndex, sw = D.A.skinWeight;
    // a blinked copy of the body, for the eyelids and lashes
    const B = new Float32Array(P); F.addMorph(B, 'x:eye-left-closure', 1); F.addMorph(B, 'x:eye-right-closure', 1);
    const add = (g, m, name, o = {}) => { const q = new T.SkinnedMesh(g, m); q.name = name; q.castShadow = o.cast !== false; q.receiveShadow = true; q.frustumCulled = false; if (g.morphAttributes.position) { q.updateMorphTargets(); fig.blink.push(q); } G.add(q); fig.meshes[name] = q; return q; };
    fig.add = add; fig.marks = F.marks(P); const tinted = (m) => { m.vertexColors = true; return m; };
    yield; const dress = F.outfit(fig); // everyone is dressed: without clothes nothing is built
    // ---- skin
    yield;
    const [u0, u1, v0, v1] = D.m.headUV; const headC = F.skinCanvas(s, 'head'), warm = s.bleed || '#c8452a';
    const mk = (c, bump) => F.softSkin(new T.MeshPhysicalMaterial({ map: U.tex(c), bumpMap: U.tex(F.bumpFrom(c, 1), { linear: true }), bumpScale: bump, roughness: s.gloss || 0.56, sheen: 0.25, sheenRoughness: 0.6, sheenColor: new T.Color(s.skin), specularIntensity: 0.55, envMapIntensity: 0.75 }), warm), cover = (q) => (s.beast && s.beast.cover ? F.coverSkin(q, Object.assign({ centre: [0, fig.marks.eye[1] - 0.15, fig.marks.eye[2]] }, s.beast.lip ? { lip: [fig.marks.mouth[1], fig.marks.mouth[2] + 0.05, fig.marks.eye[2] - (s.beast.lip.back || 0.35), s.beast.lip.thick || 0.03], lipEnd: fig.marks.mouth[1] + (s.beast.lip.up || 0.12) } : {}, s.beast.cover)) : q);
    add(F.geometry({ P, N, faces, fuv, uv: D.uv, si, sw, keep: (f) => D.isHead[f], uvMap: (u, v) => [(u - u0) / (u1 - u0), (v - v0) / (v1 - v0)], morphs: [B], extra: F.faceTint(fig) }), tinted(cover(mk(headC, 1.6))), 'head'); yield;
    add(F.geometry({ P, N, faces, fuv, uv: D.uv, si, sw, keep: (f) => !D.isHead[f] && dress.show(f, faces) }), cover(mk(F.skinCanvas(s, 'body'), 0.8)), 'body'); yield;
    // ---- eyes: the ball, and a clear wet front
    const piece = (name, mat, label, o = {}) => { const px = F.proxy(name); F.fitSkin(px); const Q = F.fit(px, o.on || P); if (o.move) o.move(Q, px); const nn = F.normals(Q, px.faces, px.n); const g = F.geometry({ P: Q, N: nn, faces: px.faces, fuv: px.fuv, uv: px.uv, si: px.si, sw: px.sw, keep: o.keep && ((f) => o.keep(px, f)), morphs: o.blink ? [F.fit(px, B)] : null }); return add(g, mat, label, o); };
    fig.piece = piece; const clear = (px, f) => { const t = px.fuv[f * 4]; return px.uv[t * 2] > 0.86 && px.uv[t * 2 + 1] < 0.14; };
    const eyeT = U.tex(F.eyeCanvas(s.eyes, s.slit, s.sclera, s.beast && s.beast.iris)); const eyeM = new T.MeshPhysicalMaterial({ map: eyeT, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 0.9 }); if (s.glow) { eyeM.emissive = new T.Color(s.glow); eyeM.emissiveMap = eyeT; eyeM.emissiveIntensity = s.glowPower || 0.9; }
    piece('eyes', eyeM, 'eyes', { keep: (px, f) => !clear(px, f), cast: false }); piece('eyes', new T.MeshPhysicalMaterial({ transparent: true, opacity: 0.16, roughness: 0.02, specularIntensity: 1, envMapIntensity: 1.6, depthWrite: false }), 'wet', { keep: clear, cast: false });
    // ---- brows, lashes, hair
    yield;
    if (s.brow) piece(s.brow, new T.MeshStandardMaterial({ map: U.tex(F.hairCanvas(s.brow, s.browColor || s.hairColor)), transparent: true, depthWrite: false, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, side: T.DoubleSide }), 'brows', { cast: false });
    if (s.lashes !== false) piece('lashes', new T.MeshStandardMaterial({ map: U.tex(F.hairCanvas('lashes', '#120c08')), transparent: true, depthWrite: false, roughness: 0.9, side: T.DoubleSide }), 'lashes', { blink: true, cast: false });
    if (s.hair) piece(s.hair, F.hairMat(s.hair, s.hairColor), 'hair', { on: P0, move: s.tuck && ((Q) => F.tuck(Q, P0)) });
    yield; if (F.features) F.features(fig); yield;
    // ---- skeleton and size
    G.add(sk.root); G.updateMatrixWorld(true); skel.calculateInverses(); G.traverse((q) => { if (q.isSkinnedMesh) q.bind(skel, new T.Matrix4()); });
    let lo = 1e9, hi = -1e9; for (let i = 0; i < 13380; i++) { lo = Math.min(lo, P[i * 3 + 1]); hi = Math.max(hi, P[i * 3 + 1]); } const k = s.height / (hi - lo); G.scale.setScalar(k); G.position.y = -lo * k; fig.lo = lo; fig.hi = hi; fig.k = k; fig.eyeY = (F.centre(P, D.m.bones.find((b) => b.name === 'head').tail)[1] - lo) * k;
    fig.eye = [0, 0, 0].map((_, a) => (J.head.h[a])); return fig;
  };
  // a calm standing pose; turns are about the room's axes because the bones start unrotated
  F.pose = function (fig, p = {}) {
    const b = fig.bones; const set = (n, x, y, z) => b[n] && b[n].rotation.set(x, y, z); const a = p.arms === undefined ? 0.5 : p.arms;
    for (const [sd, m] of [['l', 1], ['r', -1]]) { set('clavicle_' + sd, 0, 0, -m * 0.04); set('upperarm_' + sd, 0.06, 0, -m * a); set('lowerarm_' + sd, 0.2, -m * 0.12, -m * 0.02); set('hand_' + sd, -0.05, 0, m * 0.02); for (const f of ['index', 'middle', 'ring', 'pinky']) for (const j of ['01', '02', '03']) set(`${f}_${j}_${sd}`, 0, 0, -m * (0.16 + (f === 'pinky' ? 0.08 : 0) + (j === '02' ? 0.1 : 0))); }
    for (const k in p.turn || {}) set(k, ...p.turn[k]);
  };
})(typeof window !== 'undefined' ? (window.MA = window.MA || {}) : globalThis);
