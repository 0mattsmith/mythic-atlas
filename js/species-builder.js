/* D&D Map Builder - Species builder: make your own species (name, description, traits, subraces) and its
   look, either on a preset 3D character (KayKit, CC0: tinted, scaled, with ears, horns, tusks, beard, tail, snout, wings, shell)
   or as a drawing that becomes the species portrait. Also MA.Species.dress3D, used by 3D Explore. */
'use strict';
(function (MA) {
  const U = MA.util, { h } = MA.dom; const S = MA.Species; if (!S) return;

  // ---------- 3D: skin recolouring and extra features on a KayKit character ----------
  const REF = [246, 192, 156]; // the base skin colour of the KayKit Adventurers texture
  const isSkin = (r, g, b) => r >= 195 && b >= 95 && r - g >= 28 && r - g <= 82 && g - b >= 18 && g - b <= 54;
  // the built-in hair of the KayKit heads (a reddish brown), recoloured on the head only, for looks that set their own hair (heritages)
  const HREF = [143, 79, 58]; const isHair = (r, g, b) => r >= 105 && r <= 178 && r - g >= 52 && r - g <= 74 && g - b >= 10 && g - b <= 32;
  const texCache = new Map();
  function skinTex(THREE, map, hex, hair) {
    const [tr, tg, tb] = U.hexToRgb(hex); if (!hair && Math.abs(tr - REF[0]) + Math.abs(tg - REF[1]) + Math.abs(tb - REF[2]) < 12) return map.userData && map.userData.spOrig ? map.userData.spOrig : map;
    const src = (map.userData && map.userData.spOrig) || map; const key = src.uuid + hex + (hair || ''); if (texCache.has(key)) return texCache.get(key);
    const img = src.image; if (!img || !img.width) return map;
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0); const d = ctx.getImageData(0, 0, c.width, c.height); const a = d.data;
    const kr = tr / REF[0], kg = tg / REF[1], kb = tb / REF[2];
    const hk = hair ? U.hexToRgb(hair).map((v, j) => Math.max(v, 8) / HREF[j]) : null;
    for (let i = 0; i < a.length; i += 4) { const r = a[i], g = a[i + 1], b = a[i + 2]; if (hk && isHair(r, g, b)) { a[i] = Math.min(255, r * hk[0]); a[i + 1] = Math.min(255, g * hk[1]); a[i + 2] = Math.min(255, b * hk[2]); continue; } if (!isSkin(r, g, b)) continue; a[i] = Math.min(255, r * kr); a[i + 1] = Math.min(255, g * kg); a[i + 2] = Math.min(255, b * kb); }
    ctx.putImageData(d, 0, 0);
    const t = new THREE.CanvasTexture(c); t.flipY = src.flipY; t.colorSpace = src.colorSpace; t.wrapS = src.wrapS; t.wrapT = src.wrapT; t.magFilter = src.magFilter; t.minFilter = src.minFilter; t.generateMipmaps = src.generateMipmaps; t.userData.spOrig = src; t.needsUpdate = true;
    if (texCache.size > 40) texCache.delete(texCache.keys().next().value); texCache.set(key, t); return t;
  }
  // bounding box (in root space) of the meshes under a node, in the current pose
  function boxOf(THREE, root, node) {
    const box = new THREE.Box3(); const v = new THREE.Vector3(); const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(); let n = 0;
    node.traverse((m) => { if (!m.isMesh || !m.geometry || !m.geometry.attributes.position) return; const cnt = m.geometry.attributes.position.count; const step = Math.max(1, Math.floor(cnt / 600)); for (let i = 0; i < cnt; i += step) { if (m.getVertexPosition) m.getVertexPosition(i, v); else v.fromBufferAttribute(m.geometry.attributes.position, i); v.applyMatrix4(m.matrixWorld).applyMatrix4(inv); box.expandByPoint(v); n++; } });
    return n ? box : null;
  }
  const findMesh = (root, re) => { let f = null; root.traverse((o) => { if (!f && re.test(o.name) && (o.isMesh || o.children.some((c) => c.isMesh))) f = o; }); return f; };

  S.dress3D = function (THREE, root, L) {
    if (!THREE || !root || !L) return; L = Object.assign({}, S.LOOK0, L);
    const base = root.userData.spBase || (root.userData.spBase = root.scale.clone());
    const hgt = U.clamp(+L.height || 1, 0.3, 2), bld = U.clamp(+L.build || 1, 0.5, 2); root.scale.set(base.x * bld, base.y * hgt, base.z * bld);
    const old = []; root.traverse((o) => { if (o.userData.spPart) old.push(o); }); for (const o of old) { o.parent.remove(o); if (!o.userData.spShared) o.traverse((q) => { if (q.geometry) q.geometry.dispose(); if (q.material) q.material.dispose(); }); }
    if (S.undrawBody) S.undrawBody(root);
    root.traverse((o) => { if (/_(Helmet|Hat)$/.test(o.name)) o.visible = L.headwear !== false; if (o.isMesh && o.material && o.material.map) { const t = skinTex(THREE, o.material.map, L.skin || '#f6c09c', (L.hairs || L.tintHair) && /_Head(_Hooded)?$/.test(o.name) ? L.hair : ''); if (t !== o.material.map) { o.material.map = t; o.material.needsUpdate = true; } } });
    root.updateMatrixWorld(true);
    if (L.fromDrawing && L.art && S.drawBody) { try { if (S.drawBody(THREE, root, L)) return; } catch (e) { console.warn('drawn body', e); } }
    const headBone = root.getObjectByName('head'); const headMesh = findMesh(root, /_Head(_Hooded)?$/); if (!headBone || !headMesh) return;
    const hb = boxOf(THREE, root, headMesh); if (!hb) return;
    const W = hb.max.x - hb.min.x, H = hb.max.y - hb.min.y, D = hb.max.z - hb.min.z, cx = (hb.min.x + hb.max.x) / 2, cz = (hb.min.z + hb.max.z) / 2;
    const mat = (c, glow) => glow ? new THREE.MeshBasicMaterial({ color: c, toneMapped: false }) : new THREE.MeshLambertMaterial({ color: c });
    const seeThrough = (c) => new THREE.MeshLambertMaterial({ color: c, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
    const skinCol = L.skin || '#f6c09c'; const parts = [];
    const add = (geo, color, pos, rot, scl, glow) => { const m = new THREE.Mesh(geo, mat(color, glow)); m.position.set(pos[0], pos[1], pos[2]); if (rot) m.rotation.set(rot[0], rot[1], rot[2]); if (scl) m.scale.set(scl[0], scl[1], scl[2]); m.castShadow = true; m.userData.spPart = true; parts.push(m); return m; };
    // ears
    if (L.ears === 'pointed' || L.ears === 'long') {
      const long = L.ears === 'long'; const len = W * (long ? 0.5 : 0.34), rad = W * (long ? 0.13 : 0.1);
      for (const s of [-1, 1]) add(new THREE.ConeGeometry(rad, len, 5), skinCol, [cx + s * (W / 2 - rad * 0.4 + len * 0.36), hb.min.y + H * 0.5 + len * (long ? 0.12 : 0.22), cz - D * 0.06], [0, 0, -s * (Math.PI / 2 - (long ? 0.32 : 0.62))], [1, 1, 0.42]);
    }
    else if (L.ears === 'cat' || L.ears === 'rabbit') { // upright, on top of the head
      const rab = L.ears === 'rabbit'; const len = W * (rab ? 0.62 : 0.26), rad = W * (rab ? 0.1 : 0.12);
      for (const s of [-1, 1]) add(new THREE.ConeGeometry(rad, len, 6), skinCol, [cx + s * W * (rab ? 0.16 : 0.27), hb.max.y + len * 0.36, cz - D * 0.05], [rab ? -0.18 : 0, 0, -s * (rab ? 0.12 : 0.28)], [1, 1, rab ? 0.45 : 0.55]);
    } else if (L.ears === 'fin') { // fanned fins on the sides
      for (const s of [-1, 1]) add(new THREE.ConeGeometry(W * 0.2, W * 0.36, 3), skinCol, [cx + s * (W / 2 + W * 0.06), hb.min.y + H * 0.56, cz - D * 0.12], [0, 0, -s * (Math.PI / 2 + 0.3)], [1, 1, 0.18]);
    } else if (L.ears === 'big') { // wide, flat ears
      for (const s of [-1, 1]) add(new THREE.SphereGeometry(W * 0.3, 12, 8), skinCol, [cx + s * (W / 2 + W * 0.12), hb.min.y + H * 0.5, cz - D * 0.04], [0, s * 0.35, 0], [0.22, 1.1, 0.95]);
    }
    // hair (shows when helmets and hats are off): a cap over the crown, plus long hair, curls, braids or a topknot
    const hs = L.hairStyle || 'none';
    if (hs !== 'none') {
      const hc = L.hair || '#3a2416', R0 = Math.max(W, D) * 0.5, hy0 = hb.min.y + H * 0.52, sy = (H / W) * 1.02;
      const cap = add(new THREE.SphereGeometry(R0, 18, 10, 0, Math.PI * 2, 0, Math.PI * (hs === 'shaved' ? 0.3 : 0.44)), hc, [cx, hy0, cz - D * 0.04], [-0.42, 0, 0], [1.02, sy, 1.04]);
      if (hs === 'long') add(new THREE.SphereGeometry(R0, 14, 10), hc, [cx, hb.min.y + H * 0.18, cz - D * 0.3], null, [1.02, 1.15, 0.42]);
      if (hs === 'curly') for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; add(new THREE.SphereGeometry(W * 0.17, 8, 6), hc, [cx + Math.cos(a) * W * 0.42, hb.max.y - H * 0.08 + Math.sin(i * 1.7) * H * 0.03, cz - D * 0.08 + Math.sin(a) * D * 0.38 - (Math.sin(a) > 0.5 ? D * 0.18 : 0)]); }
      if (hs === 'braids') for (const sx of [-1, 1]) for (let i = 0; i < 6; i++) add(new THREE.SphereGeometry(W * (0.085 - i * 0.006), 8, 6), hc, [cx + sx * W * 0.22, hb.min.y + H * (0.42 - i * 0.13), cz - D * 0.36]);
      if (hs === 'topknot') add(new THREE.SphereGeometry(W * 0.17, 10, 8), hc, [cx, hb.max.y + W * 0.06, cz - D * 0.12]);
      if (hs === 'tail') for (let i = 0; i < 6; i++) add(new THREE.SphereGeometry(W * (0.11 - i * 0.008), 8, 6), hc, [cx, hb.min.y + H * (0.55 - i * 0.11), cz - D * (0.52 + i * 0.02)]);
      cap.userData.spHair = true;
    }
    // snout: beak, muzzle or trunk
    const fz = hb.max.z, fy = hb.min.y + H * 0.3;
    if (L.snout === 'beak') { add(new THREE.ConeGeometry(W * 0.15, W * 0.42, 8), L.snoutColor || '#d8a23a', [cx, fy + H * 0.04, fz + W * 0.14], [Math.PI / 2 + 0.35, 0, 0], [1, 1, 0.75]); }
    else if (L.snout === 'muzzle') { add(new THREE.SphereGeometry(W * 0.24, 12, 8), skinCol, [cx, fy, fz - D * 0.02], null, [1.05, 0.72, 0.62]); add(new THREE.SphereGeometry(W * 0.06, 8, 6), '#2a2020', [cx, fy + H * 0.08, fz + D * 0.1], null, [1.3, 0.8, 0.8]); }
    else if (L.snout === 'trunk') {
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(cx, fy + H * 0.08, fz - D * 0.05), new THREE.Vector3(cx, fy - H * 0.1, fz + W * 0.12), new THREE.Vector3(cx, fy - H * 0.45, fz + W * 0.12), new THREE.Vector3(cx, fy - H * 0.7, fz + W * 0.2)]);
      add(new THREE.TubeGeometry(curve, 16, W * 0.13, 8, false), skinCol, [0, 0, 0]);
    }
    // horns
    if (L.horns === 'small') { for (const s of [-1, 1]) add(new THREE.ConeGeometry(W * 0.075, W * 0.28, 6), L.hornColor || '#3b2f27', [cx + s * W * 0.23, hb.max.y - H * 0.04, cz + D * 0.08], [-0.35, 0, -s * 0.38]); }
    else if (L.horns === 'curled' || L.horns === 'ram') {
      const big = L.horns === 'ram'; for (const s of [-1, 1]) { const g = new THREE.TorusGeometry(W * (big ? 0.2 : 0.15), W * (big ? 0.075 : 0.05), 8, 18, Math.PI * (big ? 1.55 : 1.2)); add(g, L.hornColor || '#3b2f27', [cx + s * (W / 2 + W * 0.02), hb.min.y + H * (big ? 0.62 : 0.78), cz - D * 0.02], [0, s * Math.PI / 2, big ? 0.6 : 1.9]); }
    }
    // tusks
    if (L.tusks) for (const s of [-1, 1]) add(new THREE.ConeGeometry(W * 0.045, W * 0.17, 6), '#f2ead2', [cx + s * W * 0.19, hb.min.y + H * 0.16, hb.max.z - D * 0.04], [0.15, 0, -s * 0.12]);
    // beard
    if (L.beard) { add(new THREE.ConeGeometry(W * 0.34, H * 0.55, 7), L.hair || '#6a3d1e', [cx, hb.min.y + H * 0.02, hb.max.z - D * 0.2], [Math.PI + 0.25, 0, 0], [1, 1, 0.6]); add(new THREE.SphereGeometry(W * 0.3, 10, 8), L.hair || '#6a3d1e', [cx, hb.min.y + H * 0.2, hb.max.z - D * 0.17], null, [1.15, 0.6, 0.55]); }
    // glowing eyes
    if (L.eyes) for (const s of [-1, 1]) add(new THREE.SphereGeometry(W * 0.06, 10, 8), L.eyes, [cx + s * W * 0.17, hb.min.y + H * 0.42, hb.max.z - D * 0.03], null, [1, 1.25, 0.4], true);
    for (const p of parts) { root.add(p); p.updateMatrixWorld(true); headBone.attach(p); }
    // tail (on the hips)
    if (L.tail === 'thin' || L.tail === 'thick') {
      const hips = root.getObjectByName('hips'); const body = findMesh(root, /_Body$/); const bb = body && boxOf(THREE, root, body);
      if (hips && bb) {
        const BW = bb.max.x - bb.min.x; const y0 = bb.min.y + (bb.max.y - bb.min.y) * 0.18, z0 = bb.min.z + 0.04; const thick = L.tail === 'thick'; const r0 = BW * (thick ? 0.16 : 0.07);
        const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(cx, y0, z0), new THREE.Vector3(cx, y0 - BW * 0.25, z0 - BW * 0.45), new THREE.Vector3(cx, y0 - BW * 0.42, z0 - BW * 0.95), new THREE.Vector3(cx, y0 - BW * 0.2, z0 - BW * 1.35)]);
        const g = new THREE.Group(); g.userData.spPart = true; const n = 26;
        for (let i = 0; i < n; i++) { const t = i / (n - 1); const p = curve.getPoint(t); const m = new THREE.Mesh(new THREE.SphereGeometry(r0 * (1 - t * 0.72), 8, 6), mat(skinCol)); m.position.copy(p); m.castShadow = true; g.add(m); }
        root.add(g); g.updateMatrixWorld(true); hips.attach(g);
      }
    }
    // wings and shell (on the chest)
    if ((L.wings && L.wings !== 'none') || L.shell) {
      const chest = root.getObjectByName('chest') || root.getObjectByName('spine') || root.getObjectByName('hips'); const body = findMesh(root, /_Body$/); const bb = body && boxOf(THREE, root, body);
      if (chest && bb) {
        const BW = bb.max.x - bb.min.x, BH = bb.max.y - bb.min.y, bx = (bb.min.x + bb.max.x) / 2, back = bb.min.z; const g = new THREE.Group(); g.userData.spPart = true;
        const piece = (geo, m, pos, rot, scl) => { const q = new THREE.Mesh(geo, m); q.position.set(pos[0], pos[1], pos[2]); if (rot) q.rotation.set(rot[0], rot[1], rot[2]); if (scl) q.scale.set(scl[0], scl[1], scl[2]); q.castShadow = true; g.add(q); };
        if (L.shell) piece(new THREE.SphereGeometry(BW * 0.62, 14, 10), mat(L.shellColor || '#6a5032'), [bx, bb.min.y + BH * 0.55, back + BW * 0.08], null, [1, 1.15, 0.55]);
        if (L.wings === 'feather') for (const s of [-1, 1]) {
          const wc = L.wingColor || '#8a6a4a';
          piece(new THREE.SphereGeometry(BW * 0.5, 12, 8), mat(wc), [bx + s * BW * 0.62, bb.min.y + BH * 0.68, back - BW * 0.16], [0.15, s * 0.5, s * -0.5], [1.5, 0.42, 0.12]);
          piece(new THREE.ConeGeometry(BW * 0.28, BW * 1.3, 6), mat(wc), [bx + s * BW * 0.95, bb.min.y + BH * 0.36, back - BW * 0.22], [0.1, 0, s * 0.35], [1, 1, 0.22]);
        } else if (L.wings === 'insect') for (const s of [-1, 1]) for (const k of [0, 1]) {
          piece(new THREE.CircleGeometry(BW * (k ? 0.42 : 0.6), 20), seeThrough(L.wingColor || '#c8e8ff'), [bx + s * BW * (k ? 0.48 : 0.62), bb.min.y + BH * (k ? 0.42 : 0.72), back - BW * 0.12], [0, s * 0.3, s * (k ? -0.7 : 0.55)], [1.35, 0.6, 1]);
        }
        root.add(g); g.updateMatrixWorld(true); chest.attach(g);
      }
    }
  };

  // ---------- loading the 3D engine on demand (shared with 3D Explore) ----------
  const loadScript = (src) => new Promise((res, rej) => { const ex = document.querySelector(`script[data-x="${src}"]`); if (ex) { if (ex.dataset.ok) return res(); ex.addEventListener('load', () => res()); ex.addEventListener('error', () => rej(new Error('Could not load ' + src))); return; } const s = document.createElement('script'); s.src = src; s.async = false; s.dataset.x = src; s.onload = () => { s.dataset.ok = '1'; res(); }; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.appendChild(s); });
  let engineP = null;
  const need3D = () => engineP || (engineP = (async () => { if (!window.THREE) await loadScript('js/vendor/three.min.js'); if (!(MA.X && MA.X.ASSETS && MA.X.ASSETS.Knight)) await loadScript('js/explore/assets.js'); })());
  const b64 = (s) => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; };
  const glbCache = {};
  const glb = (key) => glbCache[key] || (glbCache[key] = new Promise((res, rej) => new window.THREE.GLTFLoader().parse(b64(MA.X.ASSETS[key]), '', res, rej)));

  const OUTFITS = [['Knight', 'Fighter'], ['Barbarian', 'Barbarian'], ['Mage', 'Wizard'], ['Rogue', 'Rogue'], ['Rogue_Hooded', 'Ranger']];

  class Preview {
    constructor(canvas, info) { this.canvas = canvas; this.info = info; this.yaw = 0.5; this.alive = true; this.ready = this.init().catch((e) => { console.warn(e); info.textContent = '3D preview unavailable: ' + e.message; }); }
    async init() {
      this.info.textContent = 'Loading the 3D preview…'; await need3D(); if (!this.alive) return; const THREE = this.THREE = window.THREE;
      const r = this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); r.outputColorSpace = THREE.SRGBColorSpace;
      this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
      this.scene.add(new THREE.HemisphereLight('#fff4e0', '#5a4632', 1.6)); const d = new THREE.DirectionalLight('#ffffff', 1.8); d.position.set(3, 6, 5); this.scene.add(d); const d2 = new THREE.DirectionalLight('#c8d8ff', 0.6); d2.position.set(-4, 3, -3); this.scene.add(d2);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(1.1, 40), new THREE.MeshLambertMaterial({ color: '#8a7350', transparent: true, opacity: 0.55 })); disc.rotation.x = -Math.PI / 2; this.scene.add(disc);
      const anims = await glb('anims'); this.idle = anims.animations.find((c) => c.name === 'Idle'); this.clock = new THREE.Clock(); this.info.textContent = 'Drag to turn';
      const drag = { on: false, x: 0 }; this.canvas.addEventListener('pointerdown', (e) => { drag.on = true; drag.x = e.clientX; this.canvas.setPointerCapture(e.pointerId); }); this.canvas.addEventListener('pointermove', (e) => { if (!drag.on) return; this.yaw += (e.clientX - drag.x) * 0.012; drag.x = e.clientX; this.spun = true; }); this.canvas.addEventListener('pointerup', () => { drag.on = false; });
      const loop = () => { if (!this.alive) return; this.raf = requestAnimationFrame(loop); this.frame(); }; loop();
    }
    async show(look) {
      await this.ready; if (!this.alive || !this.THREE) return; const THREE = this.THREE; const key = look.model || 'Knight'; const tok = (this.tok = (this.tok || 0) + 1);
      const g = await glb(key); if (!this.alive || tok !== this.tok) return;
      if (this.model) { this.scene.remove(this.model); }
      const m = THREE.SkeletonUtils.clone(g.scene); m.traverse((q) => { if (q.isMesh) { q.frustumCulled = false; const o = q.material; q.material = new THREE.MeshLambertMaterial({ map: o.map, color: o.color }); } }); this.hideWeapons(m);
      this.scene.add(m); m.updateMatrixWorld(true); S.dress3D(THREE, m, look); this.model = m;
      this.mixer = new THREE.AnimationMixer(m); if (this.idle) this.mixer.clipAction(this.idle).play(); this.mixer.update(0.01);
      const box = new THREE.Box3().setFromObject(m); const hgt = Math.max(0.6, box.max.y); this.target = hgt * 0.52; this.dist = hgt * 2.5 + 0.6;
    }
    hideWeapons(m) { m.traverse((o) => { if (/^(1H_|2H_|Knife|Throwable|Mug|Spellbook|.*_Shield$|Round_Shield|Spike_Shield|Badge_Shield|Rectangle_Shield)/.test(o.name) && !o.isBone) o.visible = false; }); const keep = { Knight: '1H_Sword', Barbarian: '2H_Axe', Mage: '2H_Staff', Rogue: 'Knife', Rogue_Hooded: '1H_Crossbow' }; for (const k of Object.values(keep)) { const o = m.getObjectByName(k); if (o) o.visible = true; } }
    frame() {
      if (!this.renderer) return; const c = this.canvas; const w = c.clientWidth || 300, hh = c.clientHeight || 380; if (c.width !== Math.round(w * this.renderer.getPixelRatio())) { this.renderer.setSize(w, hh, false); this.cam.aspect = w / hh; this.cam.updateProjectionMatrix(); }
      const dt = Math.min(0.05, this.clock.getDelta()); if (!this.spun) this.yaw += dt * 0.35; if (this.mixer) this.mixer.update(dt);
      const D = this.dist || 5, ty = this.target || 1; this.cam.position.set(Math.sin(this.yaw) * D, ty + D * 0.18, Math.cos(this.yaw) * D); this.cam.lookAt(0, ty, 0); this.renderer.render(this.scene, this.cam);
    }
    dispose() { this.alive = false; cancelAnimationFrame(this.raf); if (this.renderer) { this.renderer.dispose(); this.renderer.forceContextLoss && this.renderer.forceContextLoss(); } }
  }

  // ---------- drawing pad ----------
  class Pad {
    // opts.back: the back view, with the front drawing (opts.under) shown faintly, mirrored, as the outline to fill in
    constructor(wrap, art, opts) {
      this.opts = opts || {}; this.W = 300; this.H = 400; this.hist = []; this.color = '#2a1f16'; this.size = 4; this.tool = 'pen';
      this.guide = h('canvas', { class: 'sp-pad-guide', width: this.W, height: this.H }); this.c = h('canvas', { class: 'sp-pad', width: this.W, height: this.H }); this.ctx = this.c.getContext('2d');
      const tools = h('div', { class: 'sp-pad-tools' });
      const tb = (label, act, title) => h('button', { type: 'button', class: 'btn', title: title || '', onclick: act }, label);
      const cols = ['#2a1f16', '#7a2f2f', '#c9a227', '#3f7a4a', '#2f5f8a', '#6a4ccf', '#e0ac85', '#ffffff'];
      this.colBox = h('div', { class: 'sp-pad-cols' }, cols.map((c) => h('button', { type: 'button', class: 'sp-sw' + (c === this.color ? ' on' : ''), style: { background: c }, onclick: (e) => { this.color = c; this.tool = 'pen'; this.colBox.querySelectorAll('.sp-sw').forEach((b) => b.classList.toggle('on', b === e.currentTarget)); this.syncTools(); } })), h('input', { type: 'color', value: '#2a1f16', title: 'Any colour', oninput: (e) => { this.color = e.target.value; this.tool = 'pen'; this.syncTools(); } }));
      this.penB = tb('Pen', () => { this.tool = 'pen'; this.syncTools(); }); this.erB = tb('Eraser', () => { this.tool = 'eraser'; this.syncTools(); }); this.fillB = tb('Fill', () => { this.tool = 'fill'; this.syncTools(); }, 'Fill an enclosed area with the colour');
      const size = h('input', { type: 'range', min: 1, max: 30, value: this.size, title: 'Brush size', oninput: (e) => { this.size = +e.target.value; } });
      const guideChk = h('input', { type: 'checkbox', checked: true, onchange: (e) => { this.guide.style.opacity = e.target.checked ? '1' : '0'; } });
      const up = h('input', { type: 'file', accept: 'image/*', style: { display: 'none' }, onchange: (e) => { const f = e.target.files[0]; if (!f) return; const img = new Image(); img.onload = () => { this.push(); const k = Math.min(this.W / img.width, this.H / img.height); this.ctx.drawImage(img, (this.W - img.width * k) / 2, (this.H - img.height * k) / 2, img.width * k, img.height * k); this.changed(); }; img.src = URL.createObjectURL(f); } });
      tools.append(this.penB, this.erB, this.fillB, h('label', { class: 'sp-pad-size' }, 'Size', size), this.colBox, h('div', { class: 'sp-pad-row' }, tb('Undo', () => this.undo()), tb('Clear', () => { this.push(); this.ctx.clearRect(0, 0, this.W, this.H); this.changed(); }), tb('Load a picture…', () => up.click(), 'Use a photo or scan of a drawing'), up, h('label', { class: 'fld chk sp-pad-gchk' }, guideChk, h('span', {}, 'Body guide'))));
      wrap.append(h('div', { class: 'sp-pad-wrap' }, this.guide, this.c), tools);
      this.drawGuide(); this.syncTools();
      if (art) { const img = new Image(); img.onload = () => this.ctx.drawImage(img, 0, 0, this.W, this.H); img.src = art; }
      let last = null; const pt = (e) => { const r = this.c.getBoundingClientRect(); return [(e.clientX - r.left) * this.W / r.width, (e.clientY - r.top) * this.H / r.height]; };
      this.c.addEventListener('pointerdown', (e) => { e.preventDefault(); this.c.setPointerCapture(e.pointerId); this.push(); const p = pt(e); if (this.tool === 'fill') { this.flood(p[0] | 0, p[1] | 0); this.changed(); return; } last = p; this.stroke(p, p); });
      this.c.addEventListener('pointermove', (e) => { if (!last) return; const p = pt(e); this.stroke(last, p); last = p; });
      const end = () => { if (last) { last = null; this.changed(); } }; this.c.addEventListener('pointerup', end); this.c.addEventListener('pointercancel', end);
    }
    syncTools() { this.penB.classList.toggle('primary', this.tool === 'pen'); this.erB.classList.toggle('primary', this.tool === 'eraser'); this.fillB.classList.toggle('primary', this.tool === 'fill'); }
    stroke(a, b) { const c = this.ctx; c.save(); c.globalCompositeOperation = this.tool === 'eraser' ? 'destination-out' : 'source-over'; c.strokeStyle = this.color; c.lineWidth = this.tool === 'eraser' ? this.size * 2.5 : this.size; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0] + 0.01, b[1]); c.stroke(); c.restore(); }
    flood(x, y) {
      const W = this.W, H = this.H; const d = this.ctx.getImageData(0, 0, W, H); const a = d.data; const i0 = (y * W + x) * 4; const t = [a[i0], a[i0 + 1], a[i0 + 2], a[i0 + 3]]; const [r, g, b] = U.hexToRgb(this.color);
      if (Math.abs(t[0] - r) + Math.abs(t[1] - g) + Math.abs(t[2] - b) < 6 && t[3] > 250) return; const same = (i) => Math.abs(a[i] - t[0]) + Math.abs(a[i + 1] - t[1]) + Math.abs(a[i + 2] - t[2]) + Math.abs(a[i + 3] - t[3]) < 60;
      const st = [x, y]; const seen = new Uint8Array(W * H); while (st.length) { const yy = st.pop(), xx = st.pop(); if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const k = yy * W + xx; if (seen[k]) continue; seen[k] = 1; const i = k * 4; if (!same(i)) continue; a[i] = r; a[i + 1] = g; a[i + 2] = b; a[i + 3] = 255; st.push(xx + 1, yy, xx - 1, yy, xx, yy + 1, xx, yy - 1); }
      this.ctx.putImageData(d, 0, 0);
    }
    drawGuide() { const c = this.guide.getContext('2d'); c.clearRect(0, 0, this.W, this.H); c.strokeStyle = 'rgba(120,95,60,.35)'; c.lineWidth = 1.5; c.setLineDash([5, 5]); const cx = this.W / 2; c.beginPath(); c.ellipse(cx, 92, 52, 56, 0, 0, 7); c.stroke(); c.beginPath(); c.roundRect(cx - 50, 152, 100, 110, 18); c.stroke(); c.beginPath(); c.roundRect(cx - 82, 160, 28, 100, 12); c.roundRect(cx + 54, 160, 28, 100, 12); c.stroke(); c.beginPath(); c.roundRect(cx - 44, 262, 38, 120, 12); c.roundRect(cx + 6, 262, 38, 120, 12); c.stroke(); c.setLineDash([]); c.fillStyle = 'rgba(120,95,60,.45)'; c.font = '11px Georgia'; c.fillText(this.opts.back ? 'back view' : 'front view', 8, 16); if (this.opts.back) this.under(this.opts.under); }
    // the front drawing, mirrored and faint, so the back is drawn over the same outline
    under(art) { this.opts.under = art; if (!art) return; const img = new Image(); img.onload = () => { if (this.opts.under !== art) return; const c = this.guide.getContext('2d'); c.save(); c.globalAlpha = 0.22; c.translate(this.W, 0); c.scale(-1, 1); c.drawImage(img, 0, 0, this.W, this.H); c.restore(); }; img.src = art; }
    push() { this.hist.push(this.ctx.getImageData(0, 0, this.W, this.H)); if (this.hist.length > 30) this.hist.shift(); }
    undo() { const s = this.hist.pop(); if (s) { this.ctx.putImageData(s, 0, 0); this.changed(); } }
    changed() { this.dirty = true; if (this.onChange) this.onChange(); }
    empty() { const a = this.ctx.getImageData(0, 0, this.W, this.H).data; for (let i = 3; i < a.length; i += 16) if (a[i] > 10) return false; return true; }
    data() { return this.empty() ? '' : this.c.toDataURL('image/png'); }
  }

  // ---------- trait ideas ----------
  const IDEAS = [['Dark sight', 'Sees well in dim light and darkness.'], ['Keen senses', 'Very hard to sneak up on.'], ['Hardy', 'Shrugs off poison and sickness.'], ['Lucky', 'Fortune favours them when things go badly.'], ['Swift', 'Faster on foot than most.'], ['Climber', 'Scales walls and cliffs with ease.'], ['Swimmer', 'At home in water; can hold their breath for a long time.'], ['Flier', 'Has wings and can fly short distances.'], ['Natural armour', 'Tough hide, scales or shell.'], ['Claws & fangs', 'Never truly unarmed.'], ['Innate magic', 'Born knowing a small spell.'], ['Fey-touched mind', 'Hard to charm or put to sleep.'], ['Sun-shy', 'Bright daylight is uncomfortable.'], ['Long-lived', 'Lives for centuries.'], ['Shapechanger', 'Can subtly change their face or form.'], ['Speaks with beasts', 'Animals understand them.'], ['Fire-blooded', 'Shrugs off heat and flame.'], ['Cold-blooded', 'Shrugs off frost and snow.'], ['Mighty', 'Very strong for their size.'], ['Nimble', 'Can slip past larger creatures.'], ['Telepathic', 'Can speak mind to mind with someone nearby.'], ['Tinkerer', 'Loves to build and take things apart.'], ['Menacing', 'Very good at frightening people.'], ['Silver tongue', 'Persuasive and charming.']];

  const blank = () => ({ id: '', name: '', kind: 'playable', icon: 'meeple', size: 'Medium', lifespan: '', summary: '', description: '', traits: [], subraces: [], notes: '', look: Object.assign({}, S.LOOK0, { skins: [], model: 'Rogue' }), art: '' });

  // ---------- the builder ----------
  const Builder = MA.SpeciesBuilder = {
    open(def0, opt) {
      S.injectCss(); injectCss(); opt = opt || {};
      return new Promise((resolve) => {
        const def = def0 ? JSON.parse(JSON.stringify(def0)) : blank(); def.look = Object.assign({}, S.LOOK0, def.look || {}); if (!def.look.skins) def.look.skins = []; def.traits = def.traits || []; def.subraces = def.subraces || [];
        const back = h('div', { class: 'modal-back sp-b-back' }); const box = h('div', { class: 'modal sp-b' }); back.appendChild(box);
        box.appendChild(h('div', { class: 'modal-title' }, def.id ? 'Edit species: ' + def.name : 'Species builder'));
        const body = h('div', { class: 'modal-body sp-b-body' }); box.appendChild(body);
        const L = h('div', { class: 'sp-b-left form' }), R = h('div', { class: 'sp-b-right' }); body.append(L, R);
        let preview = null, pad = null, padB = null;
        const curLook = () => { const l = Object.assign({}, def.look); if (l.fromDrawing) { l.art = pad ? pad.data() : def.art; l.artBack = padB ? padB.data() : def.artBack || ''; } return l; };
        const refresh3D = U.debounce(() => preview && preview.show(curLook()), 150);
        const fld = (label, inp, cls) => h('label', { class: 'fld' + (cls ? ' ' + cls : '') }, h('span', {}, label), inp);
        const txt = (k, ph, obj = def) => h('input', { type: 'text', value: obj[k] || '', placeholder: ph || '', oninput: (e) => { obj[k] = e.target.value; } });
        const area = (k, rows, ph, obj = def) => h('textarea', { rows, placeholder: ph || '', oninput: (e) => { obj[k] = e.target.value; } }, obj[k] || '');
        const sel = (k, opts, obj = def, cb) => h('select', { onchange: (e) => { obj[k] = e.target.value; cb && cb(); } }, opts.map(([v, n]) => h('option', { value: v, selected: String(obj[k]) === String(v) }, n)));

        // --- left: identity, traits, subraces ---
        const drawLeft = () => {
          L.innerHTML = '';
          const startSel = h('select', { onchange: async (e) => { const b = S.get(e.target.value); e.target.value = ''; if (!b) return; if ((def.name || def.description || def.traits.length) && !(await MA.dom.confirm('Start from ' + b.name, 'Replace what you have typed with a copy of the ' + b.name + '? (Your drawing is kept.)', 'Copy it'))) return; const keep = { id: def.id, art: def.art }; Object.assign(def, JSON.parse(JSON.stringify(b)), keep, { name: 'My ' + b.name, basedOn: b.id }); delete def.custom; def.look = Object.assign({}, S.LOOK0, b.look || {}); def.look.skins = (def.look.skins || []).slice(); drawLeft(); drawLook(); refresh3D(); } }, h('option', { value: '' }, 'Start from an existing species…'), S.all().filter((s) => s.id !== def.id).map((s) => h('option', { value: s.id }, s.name)));
          L.append(h('div', { class: 'form-h' }, 'Who are they?'), fld('Start from (optional)', startSel), fld('Name', txt('name', 'e.g. Stormkin, Mossfolk, Ashborn')),
            h('div', { class: 'sp-b-two' }, fld('Kind', sel('kind', [['playable', 'Playable species'], ['npc', 'NPC / creature only']])), fld('Size', sel('size', [['Tiny', 'Tiny'], ['Small', 'Small'], ['Medium', 'Medium'], ['Medium (stocky)', 'Medium (stocky)'], ['Medium (powerful)', 'Medium (powerful)'], ['Large', 'Large']]))),
            fld('Lifespan', txt('lifespan', 'e.g. Around 200 years')), fld('In one line', txt('summary', 'e.g. Proud sky-folk who ride the storms')), fld('Description', area('description', 4, 'Their history, homelands, culture, faith, what others think of them…')));
          // traits
          L.appendChild(h('div', { class: 'form-h' }, 'Traits'));
          const tl = h('div', { class: 'sp-b-traits' }); L.appendChild(tl);
          const drawTraits = () => { tl.innerHTML = ''; def.traits.forEach((t, i) => tl.appendChild(h('div', { class: 'sp-b-trait' }, h('input', { type: 'text', value: t.name, placeholder: 'Trait', oninput: (e) => { t.name = e.target.value; } }), h('input', { type: 'text', value: t.text || '', placeholder: 'What it means in play or in the story', oninput: (e) => { t.text = e.target.value; } }), h('button', { type: 'button', class: 'sp-x', title: 'Remove', onclick: () => { def.traits.splice(i, 1); drawTraits(); } }, '×')))); if (!def.traits.length) tl.appendChild(h('p', { class: 'hint' }, 'No traits yet. Add your own, or pick from the ideas below.')); };
          drawTraits();
          L.appendChild(MA.ui.buttons([{ label: 'Add a trait', icon: 'quill', action: () => { def.traits.push({ name: '', text: '' }); drawTraits(); const ins = tl.querySelectorAll('input'); if (ins.length > 1) ins[ins.length - 2].focus(); } }]));
          L.appendChild(h('div', { class: 'sp-b-ideas' }, h('span', {}, 'Ideas: '), IDEAS.map(([n, t]) => h('button', { type: 'button', class: 'sp-chip', title: t, onclick: () => { if (!def.traits.find((x) => x.name === n)) { def.traits.push({ name: n, text: t }); drawTraits(); } } }, '+ ' + n))));
          // subraces
          L.appendChild(h('div', { class: 'form-h' }, 'Subraces / lineages (optional)'));
          const sl = h('div'); L.appendChild(sl);
          const drawSubs = () => { sl.innerHTML = ''; def.subraces.forEach((sb, i) => { sb.look = sb.look || {}; const tr = (sb.traits || []).map((t) => t.name + (t.text ? ': ' + t.text : '')).join('\n');
            const skin = h('input', { type: 'color', value: sb.look.skin || def.look.skin, title: 'Skin colour for this lineage', oninput: (e) => { sb.look.skin = e.target.value; } });
            sl.appendChild(h('div', { class: 'sp-sub' }, h('div', { class: 'sp-b-trait' }, h('input', { type: 'text', value: sb.name || '', placeholder: 'Name, e.g. Highland', oninput: (e) => { sb.name = e.target.value; } }), skin, h('button', { type: 'button', class: 'sp-x', title: 'Remove', onclick: () => { def.subraces.splice(i, 1); drawSubs(); } }, '×')),
              h('textarea', { rows: 2, placeholder: 'What makes them different', oninput: (e) => { sb.description = e.target.value; } }, sb.description || ''),
              h('textarea', { rows: 2, placeholder: 'Extra traits, one per line, as Name: what it does', oninput: (e) => { sb.traits = e.target.value.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const k = l.indexOf(':'); return k > 0 ? { name: l.slice(0, k).trim(), text: l.slice(k + 1).trim() } : { name: l, text: '' }; }); } }, tr))); }); };
          drawSubs();
          L.appendChild(MA.ui.buttons([{ label: 'Add a subrace', icon: 'scroll-quill', action: () => { def.subraces.push({ id: '', name: '', description: '', traits: [], look: {} }); drawSubs(); } }]));
          L.append(h('div', { class: 'form-h' }, 'DM notes'), fld('Secrets, homelands, relations with other peoples', area('notes', 3)));
        };

        // --- right: look ---
        const tabs = h('div', { class: 'sp-b-tabs' }); const pane3 = h('div', { class: 'sp-b-pane' }), paneD = h('div', { class: 'sp-b-pane hidden' }); R.append(h('div', { class: 'form-h' }, 'Appearance'), tabs, pane3, paneD);
        const setTab = (t) => { pane3.classList.toggle('hidden', t !== '3d'); paneD.classList.toggle('hidden', t !== 'draw'); tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.t === t)); if (t === 'draw' && !pad) { pad = new Pad(paneD.querySelector('.sp-pad-host'), def.art); pad.onChange = () => { if (def.look.fromDrawing) refresh3D(); }; } drawMake(); };
        // front and back of the drawing. The outline always comes from the front; the back paints the back of the body
        const side = (b) => { const hostF = paneD.querySelector('.sp-pad-host'), hostB = paneD.querySelector('.sp-pad-host-b'); if (b && !padB) { padB = new Pad(hostB, def.artBack, { back: true, under: pad ? pad.data() : def.art }); padB.onChange = () => { if (def.look.fromDrawing) refresh3D(); }; } if (b && padB) { padB.drawGuide(); padB.under(pad ? pad.data() : def.art); } hostF.classList.toggle('hidden', b); hostB.classList.toggle('hidden', !b); sides.querySelectorAll('button').forEach((q) => q.classList.toggle('on', (q.dataset.s === 'back') === b)); sideHint.textContent = b ? 'Draw the back as if you were standing behind them: the back of the head, hair, cloak or shell. The faint shape is your front drawing, flipped. Anything you leave blank copies the colours from the front, with plain skin on the back of the head.' : ''; if (preview) { preview.spun = true; preview.yaw = b ? Math.PI + 0.35 : 0.35; } };
        const sides = h('div', { class: 'sp-b-tabs sp-b-sides' }, h('button', { type: 'button', 'data-s': 'front', class: 'on', onclick: () => side(false) }, 'Front'), h('button', { type: 'button', 'data-s': 'back', onclick: () => side(true) }, 'Back')); const sideHint = h('p', { class: 'hint' });
        const make = h('div', { class: 'sp-b-make' });
        const drawMake = () => { make.innerHTML = ''; const on = !!def.look.fromDrawing; make.append(h('button', { type: 'button', class: 'btn' + (on ? '' : ' primary'), onclick: () => { if (on) { def.look.fromDrawing = false; } else { if (pad && pad.empty()) { MA.dom.toast('Draw something first: a front view, standing, arms down. Use the dashed body guide.', 'error'); return; } def.look.fromDrawing = true; } drawMake(); drawLook(); refresh3D(); }, html: MA.icon.svg('sparkles') + (on ? ' Back to the preset body' : ' Make it 3D') }), h('span', { class: 'hint' }, on ? 'The 3D body above is built from your drawing and moves with every animation. It updates as you draw.' : 'Turns your drawing into a puffy 3D body that walks, runs and fights in 3D Explore.')); };
        tabs.append(h('button', { type: 'button', 'data-t': '3d', class: 'on', onclick: () => setTab('3d') }, 'Preset model'), h('button', { type: 'button', 'data-t': 'draw', onclick: () => setTab('draw') }, 'Draw it'));
        const cv = h('canvas', { class: 'sp-b-cv' }); const info = h('div', { class: 'sp-b-cvinfo' }); const lookBox = h('div', { class: 'sp-b-look form' });
        R.insertBefore(h('div', { class: 'sp-b-stage' }, cv, info), tabs); pane3.append(lookBox);
        paneD.append(h('p', { class: 'hint' }, 'Draw your species from the front, standing, arms hanging down, roughly inside the dashed body guide. Close the outlines and use Fill to colour clothes, fur or scales; anything left blank gets the skin colour. Ears, horns, hair and wings drawn around the guide come along too. The drawing is also the species portrait.'), make, sides, sideHint, h('div', { class: 'sp-pad-host' }), h('div', { class: 'sp-pad-host-b hidden' }));
        const drawLook = () => {
          const l = def.look; lookBox.innerHTML = ''; const ch = () => refresh3D();
          if (l.fromDrawing) lookBox.appendChild(h('div', { class: 'sp-b-drawn' }, h('span', { html: MA.icon.svg('pencil') + ' The 3D body comes from your drawing. Skin, height and build still apply; ears, horns and the other extras come from the drawing instead.' }), h('button', { type: 'button', class: 'btn', onclick: () => { l.fromDrawing = false; drawMake(); drawLook(); ch(); } }, 'Use the preset body')));
          else if (def.art || (pad && !pad.empty())) lookBox.appendChild(h('div', { class: 'sp-b-drawn' }, h('span', {}, 'You have a drawing of this species.'), h('button', { type: 'button', class: 'btn primary', onclick: () => { l.fromDrawing = true; drawMake(); drawLook(); ch(); } }, 'Use it as the 3D body')));
          lookBox.appendChild(h('div', { class: 'sp-b-outfits' }, OUTFITS.map(([k, n]) => h('button', { type: 'button', class: 'sp-chip' + (l.model === k ? ' on' : ''), title: 'Preview in this outfit (in 3D Explore the outfit comes from the hero class)', onclick: () => { l.model = k; drawLook(); ch(); } }, n))));
          const presets = h('select', { onchange: (e) => { const b = S.get(e.target.value); e.target.value = ''; if (!b) return; const m = l.model; Object.assign(l, S.LOOK0, JSON.parse(JSON.stringify(b.look || {})), { model: m }); l.skins = l.skins || []; drawLook(); ch(); } }, h('option', { value: '' }, 'Copy a look from…'), S.all().filter((s) => s.id !== def.id).map((s) => h('option', { value: s.id }, s.name)));
          const col = (k, title) => h('input', { type: 'color', value: l[k] || '#888888', title, oninput: (e) => { l[k] = e.target.value; ch(); } });
          const rng = (k, min, max, step, fmt) => { const out = h('span', { class: 'rng-val' }, fmt(l[k])); return [h('span', {}, ''), h('input', { type: 'range', min, max, step, value: l[k], oninput: (e) => { l[k] = +e.target.value; out.textContent = fmt(l[k]); ch(); } }), out]; };
          const lsel = (k, opts) => sel(k, opts, l, ch); const chk = (k, label) => h('label', { class: 'fld chk' }, h('input', { type: 'checkbox', checked: !!l[k], onchange: (e) => { l[k] = e.target.checked; ch(); } }), h('span', {}, label));
          const tones = h('div', { class: 'sp-sws' }); const drawTones = () => { tones.innerHTML = ''; for (const c of l.skins) tones.appendChild(h('button', { type: 'button', class: 'sp-sw', style: { background: c }, title: 'Click: use it. Right-click: remove', onclick: () => { l.skin = c; drawLook(); ch(); }, oncontextmenu: (e) => { e.preventDefault(); e.stopPropagation(); l.skins = l.skins.filter((x) => x !== c); drawTones(); } })); tones.appendChild(h('button', { type: 'button', class: 'sp-chip', title: 'Add the current skin colour to the tones NPCs of this species can have', onclick: () => { if (!l.skins.includes(l.skin)) l.skins.push(l.skin); drawTones(); } }, '+ tone')); };
          drawTones();
          const hRow = rng('height', 0.45, 1.5, 0.01, (v) => Math.round(v * 100) + '%'), bRow = rng('build', 0.7, 1.45, 0.01, (v) => Math.round(v * 100) + '%');
          lookBox.append(fld('Look presets', presets),
            h('div', { class: 'sp-b-two' }, fld('Skin', col('skin', 'Skin colour')), fld('Hair & beard', col('hair', 'Hair / beard colour'))),
            h('div', { class: 'fld' }, h('span', {}, 'Skin tones for NPCs (variety)'), tones),
            h('label', { class: 'fld' }, h('span', {}, 'Height ', hRow[2]), hRow[1]), h('label', { class: 'fld' }, h('span', {}, 'Build ', bRow[2]), bRow[1]),
            h('div', { class: 'sp-b-two' }, fld('Ears', lsel('ears', [['round', 'Round'], ['pointed', 'Pointed'], ['long', 'Long (goblin)'], ['cat', 'Cat / beast'], ['rabbit', 'Rabbit'], ['fin', 'Fins'], ['big', 'Big and wide']])), fld('Tail', lsel('tail', [['none', 'None'], ['thin', 'Thin'], ['thick', 'Thick (lizard)']]))),
            h('div', { class: 'sp-b-two' }, fld('Horns', lsel('horns', [['none', 'None'], ['small', 'Small'], ['curled', 'Curled'], ['ram', 'Ram']])), fld('Horn colour', col('hornColor', 'Horn colour'))),
            h('div', { class: 'sp-b-two' }, chk('tusks', 'Tusks'), chk('beard', 'Beard')),
            h('div', { class: 'sp-b-two' }, fld('Hair', lsel('hairStyle', [['none', 'None / bald'], ['shaved', 'Cropped'], ['short', 'Short'], ['long', 'Long'], ['curly', 'Curly'], ['braids', 'Braids'], ['topknot', 'Topknot'], ['tail', 'Ponytail']])), h('span', { class: 'hint' }, 'Shows when helmets and hats are off.')),
            h('div', { class: 'sp-b-two' }, fld('Face', lsel('snout', [['none', 'Plain'], ['beak', 'Beak'], ['muzzle', 'Muzzle / snout'], ['trunk', 'Trunk']])), fld('Beak colour', col('snoutColor', 'Beak colour'))),
            h('div', { class: 'sp-b-two' }, fld('Wings', lsel('wings', [['none', 'None'], ['feather', 'Feathered'], ['insect', 'Insect / fairy']])), fld('Wing colour', col('wingColor', 'Wing colour'))),
            h('div', { class: 'sp-b-two' }, chk('shell', 'Shell'), fld('Shell colour', col('shellColor', 'Shell colour'))),
            h('div', { class: 'sp-b-two' }, h('label', { class: 'fld chk' }, h('input', { type: 'checkbox', checked: !!l.eyes, onchange: (e) => { l.eyes = e.target.checked ? (l._eyes || '#9fe8ff') : ''; drawLook(); ch(); } }), h('span', {}, 'Glowing eyes')), l.eyes ? h('input', { type: 'color', value: l.eyes, oninput: (e) => { l.eyes = l._eyes = e.target.value; ch(); } }) : h('span')),
            chk('headwear', 'Show helmets and hats'));
        };
        drawLeft(); drawLook();
        preview = Builder._preview = MA.Faces ? MA.Faces.preview(Preview, cv, info) : new Preview(cv, info); preview.show(curLook(), def); drawMake();

        // --- buttons ---
        const close = (v) => { if (preview) preview.dispose(); back.remove(); document.removeEventListener('keydown', key, true); resolve(v); };
        const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(null); } else e.stopPropagation(); };
        const save = () => {
          if (!String(def.name || '').trim()) { MA.dom.toast('Give your species a name first.', 'error'); const n = L.querySelectorAll('input[type=text]')[0]; if (n) n.focus(); return; }
          def.name = def.name.trim(); def.traits = def.traits.filter((t) => (t.name || '').trim()); def.subraces = def.subraces.filter((s) => (s.name || '').trim()).map((s, i) => Object.assign(s, { id: s.id || U.hashStr(s.name + i).toString(36) }));
          if (pad) def.art = pad.data(); if (padB) def.artBack = padB.data(); if (!def.art) def.look.fromDrawing = false; if (!def.artBack) delete def.artBack; delete def.look._eyes; if (!def.look.skins.length) def.look.skins = [def.look.skin];
          const saved = S.save(def); MA.dom.toast(`Saved "${saved.name}". Find it in Species and on any character${MA.Explore ? ", and in 3D Explore's hero select" : ""}.`); close(saved);
        };
        box.appendChild(h('div', { class: 'modal-buttons' }, h('button', { class: 'btn', onclick: () => close(null) }, 'Cancel'), h('button', { class: 'btn primary', onclick: save }, 'Save species')));
        back.addEventListener('mousedown', (e) => { if (e.target === back) { /* keep the builder open: clicks outside are too easy to make while drawing */ } });
        document.addEventListener('keydown', key, true); document.body.appendChild(back);
        if (opt.tab === 'draw') setTab('draw');
      });
    },
  };

  let cssDone = false;
  function injectCss() {
    if (cssDone) return; cssDone = true;
    document.head.appendChild(h('style', { id: 'sp-b-style' }, `
.sp-b-back{z-index:6000}
.modal.sp-b{width:min(1120px,97vw);max-height:94vh}
.sp-b-body{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(320px,.9fr);gap:18px;overflow:hidden;padding-bottom:4px}
.sp-b-left{overflow:auto;max-height:calc(94vh - 130px);padding-right:6px;display:flex;flex-direction:column;gap:6px}
.sp-b-right{overflow:auto;max-height:calc(94vh - 130px);padding-right:4px}
.sp-b-two{display:grid;grid-template-columns:1fr 1fr;gap:6px 10px;align-items:end}
.sp-b-trait{display:grid;grid-template-columns:minmax(90px,.7fr) 1.6fr 26px;gap:5px;align-items:center;margin:2px 0}
.sp-sub .sp-b-trait{grid-template-columns:1fr 46px 26px}
.sp-b-trait input[type=text],.sp-sub textarea{width:100%;padding:4px 6px;border:1px solid #a88a50;border-radius:4px;background:#fffaf0;font-family:var(--serif);font-size:13.5px;color:var(--ink)}
.sp-sub textarea{margin-top:4px;resize:vertical}
.sp-b-trait input[type=color]{height:26px;width:100%;padding:1px;border:1px solid #a88a50;border-radius:4px}
.sp-x{border:1px solid #a88a50;background:#fffaf0;border-radius:4px;cursor:pointer;font-size:16px;line-height:1;height:26px;color:#7a2f2f}
.sp-b-ideas{display:flex;flex-wrap:wrap;gap:4px;font-size:12px;color:#6b5338;align-items:center}
.sp-chip{border:1px solid #c9a96a;background:rgba(255,250,235,.8);border-radius:12px;padding:2px 8px;font-size:12px;cursor:pointer;font-family:var(--serif);color:var(--ink)}
.sp-chip:hover{border-color:#8a6a24}.sp-chip.on{background:#8a6a24;color:#fff8e6;border-color:#5a3b22}
.sp-b-tabs{display:flex;gap:4px;margin:2px 0 8px}.sp-b-tabs button{flex:1;padding:6px;border:1px solid #a88a50;background:#fffaf0;border-radius:4px;cursor:pointer;font-family:var(--serif);font-size:14px;color:var(--ink)}.sp-b-tabs button.on{background:#8a6a24;color:#fff8e6;border-color:#5a3b22}
.sp-b-pane.hidden,.sp-pad-host.hidden,.sp-pad-host-b.hidden{display:none}
.sp-b-sides{margin:6px auto 4px;max-width:300px}
.sp-b-stage{margin-bottom:8px}.sp-b-make{display:flex;gap:10px;align-items:center;margin:6px 0 8px}.sp-b-make .btn{white-space:nowrap}.sp-b-make .hint{margin:0;font-size:12px}
.sp-b-drawn{display:flex;gap:8px;align-items:center;justify-content:space-between;padding:6px 8px;border:1px dashed #a88a50;border-radius:5px;background:rgba(255,250,235,.7);font-size:12.5px}.sp-b-drawn svg{width:14px;height:14px;vertical-align:-2px}.sp-b-drawn .btn{white-space:nowrap}
.sp-b-stage{position:relative;height:340px;border:1px solid #c9b07a;border-radius:6px;background:radial-gradient(ellipse at 50% 35%,#fdf6e3,#d9c08c);overflow:hidden}
.sp-b-cv{width:100%;height:100%;display:block;cursor:grab}
.sp-b-cvinfo{position:absolute;left:8px;bottom:6px;font-size:11.5px;color:#6b5338;pointer-events:none}
.sp-b-outfits{display:flex;flex-wrap:wrap;gap:4px;margin:8px 0 2px}
.sp-b-look{display:flex;flex-direction:column;gap:6px}
.sp-pad-wrap{position:relative;width:300px;height:400px;margin:0 auto;border:1px solid #c9b07a;border-radius:6px;background:#fffdf6;touch-action:none}
.sp-pad-wrap canvas{position:absolute;inset:0;width:100%;height:100%}.sp-pad{cursor:crosshair}.sp-pad-guide{pointer-events:none;transition:opacity .2s}
.sp-pad-tools{display:flex;flex-wrap:wrap;gap:5px;align-items:center;justify-content:center;margin-top:8px}
.sp-pad-size{display:flex;gap:4px;align-items:center;font-size:12px}.sp-pad-size input{width:80px}
.sp-pad-cols{display:flex;gap:3px;align-items:center}.sp-pad-cols input[type=color]{width:26px;height:24px;padding:0;border:1px solid #a88a50}
.sp-pad-row{display:flex;flex-wrap:wrap;gap:5px;justify-content:center;align-items:center;width:100%}.sp-pad-gchk{margin-left:6px}
@media (max-width:820px){.sp-b-body{grid-template-columns:1fr;overflow:auto}.sp-b-left,.sp-b-right{max-height:none}}
`));
  }
})(window.MA);

/* ---------- Drawing to 3D: a species drawing (front view, body guide) becomes a puffy, skinned 3D body ----------
   The drawing is filled into a silhouette, split into head / body / arms / legs by the body guide, each part is
   inflated into a rounded shape (deep in the middle, thin at the edges), front and back are stitched together,
   and the result is bound to the character's own skeleton so every existing animation works. Arms are drawn
   hanging down and are swung up onto the T-pose arm bones. Built on the fly from the saved drawing (cached). */
(function (MA) {
  const U = MA.util; const S = MA.Species; if (!S) return;
  const W = 300, H = 400, GRID = 3;
  // the body guide in the drawing pad (see Pad.drawGuide)
  const GUIDE = {
    head: { e: [150, 92, 52, 56] }, torso: { r: [100, 152, 200, 262] },
    armR: { r: [68, 160, 96, 260] }, armL: { r: [204, 160, 232, 260] },
    legR: { r: [106, 262, 144, 382] }, legL: { r: [156, 262, 194, 382] },
  };
  const PARTS = Object.keys(GUIDE);
  const gdist = (g, x, y) => { if (g.e) { const [cx, cy, rx, ry] = g.e; return (Math.hypot((x - cx) / rx, (y - cy) / ry) - 1) * Math.min(rx, ry); } const [x0, y0, x1, y1] = g.r; const dx = Math.max(x0 - x, 0, x - x1), dy = Math.max(y0 - y, 0, y - y1); if (dx || dy) return Math.hypot(dx, dy); return -Math.min(x - x0, x1 - x, y - y0, y1 - y); };

  // chamfer distance to the outside of a mask
  function distField(mask) {
    const d = new Float32Array(W * H); const INF = 1e6; for (let i = 0; i < W * H; i++) d[i] = mask[i] ? INF : 0;
    const A = 1, B = 1.4142;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!d[i]) continue; let v = d[i]; if (x > 0) v = Math.min(v, d[i - 1] + A); else v = Math.min(v, A); if (y > 0) { v = Math.min(v, d[i - W] + A); if (x > 0) v = Math.min(v, d[i - W - 1] + B); if (x < W - 1) v = Math.min(v, d[i - W + 1] + B); } else v = Math.min(v, A); d[i] = v; }
    for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const i = y * W + x; if (!d[i]) continue; let v = d[i]; if (x < W - 1) v = Math.min(v, d[i + 1] + A); else v = Math.min(v, A); if (y < H - 1) { v = Math.min(v, d[i + W] + A); if (x < W - 1) v = Math.min(v, d[i + W + 1] + B); if (x > 0) v = Math.min(v, d[i + W - 1] + B); } else v = Math.min(v, A); d[i] = v; }
    return d;
  }
  // local thickness: the largest distance value nearby (so limbs stay round and the torso stays deep)
  function maxFilter(src, r) {
    const tmp = new Float32Array(W * H), out = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let m = 0; for (let k = Math.max(0, x - r); k <= Math.min(W - 1, x + r); k++) m = Math.max(m, src[y * W + k]); tmp[y * W + x] = m; }
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) { let m = 0; for (let k = Math.max(0, y - r); k <= Math.min(H - 1, y + r); k++) m = Math.max(m, tmp[k * W + x]); out[y * W + x] = m; }
    return out;
  }

  // read the drawing: silhouette, part of every pixel, colour texture (front + back)
  function analyse(img, skin, back) {
    const c = document.createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, W, H); const px = ctx.getImageData(0, 0, W, H).data;
    const ink = new Uint8Array(W * H); let n = 0; for (let i = 0; i < W * H; i++) if (px[i * 4 + 3] > 24) { ink[i] = 1; n++; } if (n < 60) return null;
    // close small gaps in outlines, then everything the outside can't reach is inside
    const R = 2; const dil = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { if (!ink[y * W + x]) continue; for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H) dil[yy * W + xx] = 1; } }
    const out = new Uint8Array(W * H); const st = []; for (let x = 0; x < W; x++) st.push(x, 0, x, H - 1); for (let y = 0; y < H; y++) st.push(0, y, W - 1, y);
    while (st.length) { const y = st.pop(), x = st.pop(); if (x < 0 || y < 0 || x >= W || y >= H) continue; const i = y * W + x; if (out[i] || dil[i]) continue; out[i] = 1; st.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1); }
    // undo the gap-closing growth so the edge sits on the outer edge of the ink line
    const sil = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) if (!out[i]) sil[i] = 1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!out[i]) continue; for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H && !ink[yy * W + xx]) sil[yy * W + xx] = 0; } }
    let area = 0; for (let i = 0; i < W * H; i++) if (sil[i]) area++; if (area < 400) return null;
    // part of each silhouette pixel: the nearest guide shape
    const part = new Int8Array(W * H).fill(-1); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!sil[i]) continue; let best = 0, bd = 1e9; for (let k = 0; k < PARTS.length; k++) { const d = gdist(GUIDE[PARTS[k]], x, y); if (d < bd) { bd = d; best = k; } } part[i] = best; }
    // texture: skin fill under the drawing on the front; the back is a softer, mirrored copy
    const tc = document.createElement('canvas'); tc.width = W * 2; tc.height = H; const t = tc.getContext('2d'); const sc = document.createElement('canvas'); sc.width = W; sc.height = H; const s2 = sc.getContext('2d'); const sd = s2.createImageData(W, H); const [r0, g0, b0] = U.hexToRgb(skin || '#e0ac85');
    for (let i = 0; i < W * H; i++) if (sil[i]) { sd.data[i * 4] = r0; sd.data[i * 4 + 1] = g0; sd.data[i * 4 + 2] = b0; sd.data[i * 4 + 3] = 255; } s2.putImageData(sd, 0, 0);
    t.fillStyle = skin || '#e0ac85'; t.fillRect(0, 0, W * 2, H); t.drawImage(sc, 0, 0); t.drawImage(img, 0, 0, W, H);
    // back: the same colours (shirts stay shirts) but no face: the inside of the head guide is plain skin
    const bk = document.createElement('canvas'); bk.width = W; bk.height = H; const bx = bk.getContext('2d'); bx.drawImage(sc, 0, 0); bx.drawImage(img, 0, 0, W, H); const bd = bx.getImageData(0, 0, W, H); const [hx, hy, hrx, hry] = GUIDE.head.e;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!sil[i] || PARTS[part[i]] !== 'head' || Math.hypot((x - hx) / hrx, (y - hy) / hry) > 0.92) continue; bd.data[i * 4] = r0; bd.data[i * 4 + 1] = g0; bd.data[i * 4 + 2] = b0; bd.data[i * 4 + 3] = 255; }
    bx.putImageData(bd, 0, 0);
    // a back drawing goes over that, flipped into the same left/right as the front (it was drawn from behind)
    if (back) { bx.save(); bx.translate(W, 0); bx.scale(-1, 1); bx.drawImage(back, 0, 0, W, H); bx.restore(); }
    t.save(); t.translate(W * 2, 0); t.scale(-1, 1); t.drawImage(bk, 0, 0); t.restore();
    return { sil, part, tex: tc };
  }

  // bone rest positions in the bind space of the body mesh (independent of the current animation pose)
  function restBones(THREE, body) {
    const sk = body.skeleton; const out = {}; const bi = new THREE.Matrix4().copy(body.bindMatrixInverse); const m = new THREE.Matrix4();
    sk.bones.forEach((b, i) => { m.copy(sk.boneInverses[i]).invert(); const p = new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().multiplyMatrices(bi, m)); out[b.name] = { p, i }; });
    return out;
  }

  function buildGeometry(THREE, A, bones) {
    const B = (n) => bones[n] || bones[n.replace(/\./g, '')]; const need = ['root', 'hips', 'spine', 'chest', 'head', 'upperarm.l', 'lowerarm.l', 'wrist.l', 'upperarm.r', 'lowerarm.r', 'wrist.r', 'upperleg.l', 'lowerleg.l', 'foot.l', 'upperleg.r', 'lowerleg.r', 'foot.r'];
    for (const n of need) if (!B(n)) return null;
    const ground = B('root').p.y, shoulderY = B('upperarm.l').p.y; const s = (shoulderY - ground) / 230; const cx0 = B('hips').p.x, cz0 = B('hips').p.z;
    const toBody = (x, y) => [cx0 + (x - 150) * s, ground + (382 - y) * s];
    const { sil, part } = A; const P = (n) => PARTS.indexOf(n);
    // blobs: the body (head, torso, legs together so they join smoothly) and each arm on its own
    const blobs = [{ key: 'body', parts: [P('head'), P('torso'), P('legL'), P('legR')] }, { key: 'armL', parts: [P('armL')], side: 1 }, { key: 'armR', parts: [P('armR')], side: -1 }];
    const pos = [], uv = [], si = [], sw = [], idx = [];
    const weightsBody = (k, y) => {
      const blend = (a, b, t) => [[a, 1 - t], [b, t]]; const sm = (e0, e1, v) => U.clamp((v - e0) / (e1 - e0), 0, 1);
      const pn = PARTS[k];
      if (pn === 'head') return [['head', 1]];
      if (pn === 'legL' || pn === 'legR') { const sd = pn === 'legL' ? 'l' : 'r'; const knee = B('lowerleg.' + sd).p.y, foot = B('foot.' + sd).p.y, top = B('upperleg.' + sd).p.y; if (y > top) return blend('upperleg.' + sd, 'hips', sm(top, top + 0.12, y)); if (y > knee) return blend('lowerleg.' + sd, 'upperleg.' + sd, sm(knee - 0.05, knee + 0.05, y)); return blend('foot.' + sd, 'lowerleg.' + sd, sm(foot - 0.06, foot + 0.04, y)); }
      const sp = B('spine').p.y, ch = B('chest').p.y; if (y < sp) return blend('hips', 'spine', sm(sp - 0.06, sp + 0.06, y)); if (y < ch) return blend('spine', 'chest', sm(ch - 0.08, ch + 0.04, y)); const hd = B('head').p.y; return blend('chest', 'head', sm(hd - 0.02, hd + 0.08, y));
    };
    for (const bl of blobs) {
      const mask = new Uint8Array(W * H); let any = 0; for (let i = 0; i < W * H; i++) if (sil[i] && bl.parts.includes(part[i])) { mask[i] = 1; any++; } if (any < 40) continue;
      const d = distField(mask); const rl = maxFilter(d, 14);
      let place, weights;
      if (bl.side) {
        const sd = bl.side > 0 ? 'l' : 'r'; let minY = H, sx = 0, cnt = 0; for (let i = 0; i < W * H; i++) if (mask[i]) { minY = Math.floor(i / W); break; }
        for (let y = minY; y < minY + 12; y++) for (let x = 0; x < W; x++) if (mask[y * W + x]) { sx += x; cnt++; } sx /= Math.max(1, cnt);
        const sh = B('upperarm.' + sd).p, wr = B('wrist.' + sd).p; const a = new THREE.Vector3().subVectors(wr, sh); const len = a.length(); a.normalize(); const up = new THREE.Vector3(0, 1, 0); const nrm = up.clone().sub(a.clone().multiplyScalar(a.dot(up))).normalize();
        place = (x, y) => { const dy = (y - minY) * s, dx = (x - sx) * s * bl.side; return [sh.x + a.x * dy + nrm.x * dx, sh.y + a.y * dy + nrm.y * dx, sh.z]; };
        weights = (x, y) => { const t = (y - minY) * s / len; const sm = U.clamp((t - 0.38) / 0.24, 0, 1); if (t > 1.02) return [['wrist.' + sd, 1]]; return [['upperarm.' + sd, 1 - sm], ['lowerarm.' + sd, sm]]; };
      } else {
        place = (x, y) => { const p = toBody(x, y); return [p[0], p[1], cz0]; };
        weights = (x, y) => weightsBody(part[y * W + x], toBody(x, y)[1]);
      }
      // grid points
      const gw = Math.floor((W - 1) / GRID) + 1, gh = Math.floor((H - 1) / GRID) + 1; const fi = new Int32Array(gw * gh).fill(-1), bi = new Int32Array(gw * gh).fill(-1);
      const pushV = (x, y, z, u, v, w) => { const p = place(x, y); pos.push(p[0], p[1], p[2] + z); uv.push(u, v); const ws = w.filter((q) => q[1] > 0.001).slice(0, 4); const ids = [0, 0, 0, 0], wt = [0, 0, 0, 0]; let tot = 0; ws.forEach((q, k) => { ids[k] = B(q[0]).i; wt[k] = q[1]; tot += q[1]; }); for (let k = 0; k < 4; k++) wt[k] /= tot || 1; if (!tot) { ids[0] = B('hips').i; wt[0] = 1; } si.push(...ids); sw.push(...wt); return pos.length / 3 - 1; };
      for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const x = i * GRID, y = j * GRID; const k = y * W + x; if (!mask[k]) continue; const dd = d[k], r = Math.max(rl[k], dd); const hgt = Math.sqrt(Math.max(0, r * r - (r - dd) * (r - dd))) * 1.15 * s + 0.004; const w = weights(x, y);
        fi[j * gw + i] = pushV(x, y, hgt, x / (2 * W), y / H, w); bi[j * gw + i] = pushV(x, y, -hgt, 1 - x / (2 * W), y / H, w); }
      const tris = []; const tri = (a, b, c) => { tris.push([a, b, c]); };
      for (let j = 0; j < gh - 1; j++) for (let i = 0; i < gw - 1; i++) { const a = j * gw + i, b = a + 1, c = a + gw, dd = c + 1; const ia = fi[a] >= 0, ib = fi[b] >= 0, ic = fi[c] >= 0, id = fi[dd] >= 0; const n = ia + ib + ic + id;
        if (n === 4) { tri(a, c, b); tri(b, c, dd); } else if (n === 3) { if (!id) tri(a, c, b); else if (!ia) tri(b, c, dd); else if (!ib) tri(a, c, dd); else tri(a, dd, b); } }
      const edges = new Map(); const ek = (p, q) => (p < q ? p + ',' + q : q + ',' + p);
      for (const [a, b, c] of tris) { idx.push(fi[a], fi[b], fi[c], bi[a], bi[c], bi[b]); for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = ek(p, q); const e = edges.get(k); if (e) e.n++; else edges.set(k, { n: 1, p, q }); } }
      // rim: own vertices with the front colours (sharing the back's would smear the whole texture across it)
      const dup = (v, uu, vv) => { pos.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); uv.push(uu, vv); si.push(si[v * 4], si[v * 4 + 1], si[v * 4 + 2], si[v * 4 + 3]); sw.push(sw[v * 4], sw[v * 4 + 1], sw[v * 4 + 2], sw[v * 4 + 3]); return pos.length / 3 - 1; };
      const rim = new Map(); const rv = (g) => { let r = rim.get(g); if (!r) { // colour of the rim: a few pixels inside the outline, past the ink line
          let x = (g % gw) * GRID, y = Math.floor(g / gw) * GRID; const D = (xx, yy) => (xx < 0 || yy < 0 || xx >= W || yy >= H ? 0 : d[yy * W + xx]);
          for (let k = 0; k < 7; k++) { const gx = D(x + 1, y) - D(x - 1, y), gy = D(x, y + 1) - D(x, y - 1); const l = Math.hypot(gx, gy) || 1; x = U.clamp(Math.round(x + gx / l), 0, W - 1); y = U.clamp(Math.round(y + gy / l), 0, H - 1); }
          const uu = x / (2 * W), vv = y / H; r = [dup(fi[g], uu, vv), dup(bi[g], uu, vv)]; rim.set(g, r); } return r; };
      for (const e of edges.values()) if (e.n === 1) { const [pf, pb] = rv(e.p), [qf, qb] = rv(e.q); idx.push(pf, pb, qf, qf, pb, qb); }
    }
    if (!idx.length) return null;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
    return g;
  }

  const imgCache = new Map(), geoCache = new Map(), texCache = new Map();
  const decode = (art) => { let e = imgCache.get(art); if (!e) { e = { img: new Image(), ok: false, cbs: [] }; e.img.onload = () => { e.ok = true; e.cbs.splice(0).forEach((f) => f()); }; e.img.src = art; imgCache.set(art, e); } return e; };
  const ORIG = /_(Head|Head_Hooded|Body|ArmLeft|ArmRight|LegLeft|LegRight|Helmet|Hat|Cape)$/;

  // show the original body again (when a look no longer uses a drawing)
  S.undrawBody = (root) => { root.traverse((o) => { if (o.userData.spHid) { o.visible = true; delete o.userData.spHid; } }); };
  // replace the character's body with the drawing; returns false if the drawing can't be used
  S.drawBody = function (THREE, root, L) {
    const art = L.art; if (!art) return false; const key = U.hashStr(art) + ':' + U.hashStr(L.artBack || '') + ':' + (L.skin || ''); root.userData.spDraw = key;
    const e = decode(art); if (!e.ok) { e.cbs.push(() => { if (root.userData.spDraw === key) S.drawBody(THREE, root, L); }); return true; }
    const eb = L.artBack ? decode(L.artBack) : null; if (eb && !eb.ok) { eb.cbs.push(() => { if (root.userData.spDraw === key) S.drawBody(THREE, root, L); }); return true; }
    let body = null; root.traverse((o) => { if (!body && o.isSkinnedMesh && /_Body/.test(o.name + (o.parent ? o.parent.name : ''))) body = o; }); if (!body) root.traverse((o) => { if (!body && o.isSkinnedMesh) body = o; }); if (!body) return false;
    const bones = restBones(THREE, body); const wl = bones['wrist.l'] || bones.wristl; const bkey = Math.round(bones.head ? bones.head.p.y * 1000 : 0) + ':' + Math.round(wl ? wl.p.x * 1000 : 0);
    const ak = key;
    let A = texCache.get(ak); if (!A) { const an = analyse(e.img, L.skin, eb && eb.img); if (!an) return false; const t = new THREE.CanvasTexture(an.tex); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; A = { an, tex: t }; if (texCache.size > 24) texCache.delete(texCache.keys().next().value); texCache.set(ak, A); }
    const gk = U.hashStr(art) + '|' + bkey; let g = geoCache.get(gk); if (g === undefined) { g = buildGeometry(THREE, A.an, bones); if (geoCache.size > 24) geoCache.delete(geoCache.keys().next().value); geoCache.set(gk, g); } if (!g) return false;
    root.traverse((o) => { if (o.userData.spDrawn) { o.parent && o.parent.remove(o); } });
    const mesh = new THREE.SkinnedMesh(g, new THREE.MeshLambertMaterial({ map: A.tex })); mesh.name = 'Drawn_Body'; mesh.userData.spPart = true; mesh.userData.spShared = true; mesh.userData.spDrawn = true; mesh.castShadow = true; mesh.frustumCulled = false;
    let host = body.parent; mesh.position.copy(body.position); mesh.quaternion.copy(body.quaternion); mesh.scale.copy(body.scale); while (host && host !== root && ORIG.test(host.name)) { mesh.updateMatrix(); mesh.applyMatrix4(host.matrix); host = host.parent; } host.add(mesh); mesh.bind(body.skeleton, body.bindMatrix);
    root.traverse((o) => { if (o !== mesh && ORIG.test(o.name) && o.visible) { o.visible = false; o.userData.spHid = true; } });
    return true;
  };
})(window.MA);
