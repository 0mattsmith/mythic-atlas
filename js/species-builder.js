/* D&D Map Builder - Species builder: make your own species (name, description, traits, subraces) and its
   look, either on a preset 3D character (KayKit, CC0: tinted, scaled, with ears, horns, tusks, beard, tail)
   or as a drawing that becomes the species portrait. Also MA.Species.dress3D, used by 3D Explore. */
'use strict';
(function (MA) {
  const U = MA.util, { h } = MA.dom; const S = MA.Species; if (!S) return;

  // ---------- 3D: skin recolouring and extra features on a KayKit character ----------
  const REF = [246, 192, 156]; // the base skin colour of the KayKit Adventurers texture
  const isSkin = (r, g, b) => r >= 195 && b >= 95 && r - g >= 28 && r - g <= 82 && g - b >= 18 && g - b <= 54;
  const texCache = new Map();
  function skinTex(THREE, map, hex) {
    const [tr, tg, tb] = U.hexToRgb(hex); if (Math.abs(tr - REF[0]) + Math.abs(tg - REF[1]) + Math.abs(tb - REF[2]) < 12) return map.userData && map.userData.spOrig ? map.userData.spOrig : map;
    const src = (map.userData && map.userData.spOrig) || map; const key = src.uuid + hex; if (texCache.has(key)) return texCache.get(key);
    const img = src.image; if (!img || !img.width) return map;
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0); const d = ctx.getImageData(0, 0, c.width, c.height); const a = d.data;
    const kr = tr / REF[0], kg = tg / REF[1], kb = tb / REF[2];
    for (let i = 0; i < a.length; i += 4) { const r = a[i], g = a[i + 1], b = a[i + 2]; if (!isSkin(r, g, b)) continue; a[i] = Math.min(255, r * kr); a[i + 1] = Math.min(255, g * kg); a[i + 2] = Math.min(255, b * kb); }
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
    const old = []; root.traverse((o) => { if (o.userData.spPart) old.push(o); }); for (const o of old) { o.parent.remove(o); o.traverse((q) => { if (q.geometry) q.geometry.dispose(); if (q.material) q.material.dispose(); }); }
    root.traverse((o) => { if (/_(Helmet|Hat)$/.test(o.name)) o.visible = L.headwear !== false; if (o.isMesh && o.material && o.material.map) { const t = skinTex(THREE, o.material.map, L.skin || '#f6c09c'); if (t !== o.material.map) { o.material.map = t; o.material.needsUpdate = true; } } });
    root.updateMatrixWorld(true);
    const headBone = root.getObjectByName('head'); const headMesh = findMesh(root, /_Head(_Hooded)?$/); if (!headBone || !headMesh) return;
    const hb = boxOf(THREE, root, headMesh); if (!hb) return;
    const W = hb.max.x - hb.min.x, H = hb.max.y - hb.min.y, D = hb.max.z - hb.min.z, cx = (hb.min.x + hb.max.x) / 2, cz = (hb.min.z + hb.max.z) / 2;
    const mat = (c, glow) => glow ? new THREE.MeshBasicMaterial({ color: c, toneMapped: false }) : new THREE.MeshLambertMaterial({ color: c });
    const skinCol = L.skin || '#f6c09c'; const parts = [];
    const add = (geo, color, pos, rot, scl, glow) => { const m = new THREE.Mesh(geo, mat(color, glow)); m.position.set(pos[0], pos[1], pos[2]); if (rot) m.rotation.set(rot[0], rot[1], rot[2]); if (scl) m.scale.set(scl[0], scl[1], scl[2]); m.castShadow = true; m.userData.spPart = true; parts.push(m); return m; };
    // ears
    if (L.ears === 'pointed' || L.ears === 'long') {
      const long = L.ears === 'long'; const len = W * (long ? 0.5 : 0.34), rad = W * (long ? 0.13 : 0.1);
      for (const s of [-1, 1]) add(new THREE.ConeGeometry(rad, len, 5), skinCol, [cx + s * (W / 2 - rad * 0.4 + len * 0.36), hb.min.y + H * 0.5 + len * (long ? 0.12 : 0.22), cz - D * 0.06], [0, 0, -s * (Math.PI / 2 - (long ? 0.32 : 0.62))], [1, 1, 0.42]);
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
    constructor(wrap, art) {
      this.W = 300; this.H = 400; this.hist = []; this.color = '#2a1f16'; this.size = 4; this.tool = 'pen';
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
    drawGuide() { const c = this.guide.getContext('2d'); c.clearRect(0, 0, this.W, this.H); c.strokeStyle = 'rgba(120,95,60,.35)'; c.lineWidth = 1.5; c.setLineDash([5, 5]); const cx = this.W / 2; c.beginPath(); c.ellipse(cx, 92, 52, 56, 0, 0, 7); c.stroke(); c.beginPath(); c.roundRect(cx - 50, 152, 100, 110, 18); c.stroke(); c.beginPath(); c.roundRect(cx - 82, 160, 28, 100, 12); c.roundRect(cx + 54, 160, 28, 100, 12); c.stroke(); c.beginPath(); c.roundRect(cx - 44, 262, 38, 120, 12); c.roundRect(cx + 6, 262, 38, 120, 12); c.stroke(); c.setLineDash([]); c.fillStyle = 'rgba(120,95,60,.45)'; c.font = '11px Georgia'; c.fillText('front view', 8, 16); }
    push() { this.hist.push(this.ctx.getImageData(0, 0, this.W, this.H)); if (this.hist.length > 30) this.hist.shift(); }
    undo() { const s = this.hist.pop(); if (s) { this.ctx.putImageData(s, 0, 0); this.changed(); } }
    changed() { this.dirty = true; }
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
        let preview = null, pad = null;
        const refresh3D = U.debounce ? U.debounce(() => preview && preview.show(def.look), 120) : (() => { clearTimeout(refresh3D.t); refresh3D.t = setTimeout(() => preview && preview.show(def.look), 120); });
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
        const setTab = (t) => { pane3.classList.toggle('hidden', t !== '3d'); paneD.classList.toggle('hidden', t !== 'draw'); tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.t === t)); if (t === 'draw' && !pad) pad = new Pad(paneD.querySelector('.sp-pad-host'), def.art); };
        tabs.append(h('button', { type: 'button', 'data-t': '3d', class: 'on', onclick: () => setTab('3d') }, 'Preset 3D model'), h('button', { type: 'button', 'data-t': 'draw', onclick: () => setTab('draw') }, 'Draw it'));
        const cv = h('canvas', { class: 'sp-b-cv' }); const info = h('div', { class: 'sp-b-cvinfo' }); const lookBox = h('div', { class: 'sp-b-look form' });
        pane3.append(h('div', { class: 'sp-b-stage' }, cv, info), lookBox);
        paneD.append(h('p', { class: 'hint' }, 'Draw your species, or load a photo of a drawing. It becomes the species portrait in the Species book and on characters. Turning a drawing into a 3D model is on the way; for now the 3D look comes from the Preset 3D model tab.'), h('div', { class: 'sp-pad-host' }));
        const drawLook = () => {
          const l = def.look; lookBox.innerHTML = ''; const ch = () => refresh3D();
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
            h('div', { class: 'sp-b-two' }, fld('Ears', lsel('ears', [['round', 'Round'], ['pointed', 'Pointed'], ['long', 'Long (goblin)']])), fld('Tail', lsel('tail', [['none', 'None'], ['thin', 'Thin'], ['thick', 'Thick (lizard)']]))),
            h('div', { class: 'sp-b-two' }, fld('Horns', lsel('horns', [['none', 'None'], ['small', 'Small'], ['curled', 'Curled'], ['ram', 'Ram']])), fld('Horn colour', col('hornColor', 'Horn colour'))),
            h('div', { class: 'sp-b-two' }, chk('tusks', 'Tusks'), chk('beard', 'Beard')),
            h('div', { class: 'sp-b-two' }, h('label', { class: 'fld chk' }, h('input', { type: 'checkbox', checked: !!l.eyes, onchange: (e) => { l.eyes = e.target.checked ? (l._eyes || '#9fe8ff') : ''; drawLook(); ch(); } }), h('span', {}, 'Glowing eyes')), l.eyes ? h('input', { type: 'color', value: l.eyes, oninput: (e) => { l.eyes = l._eyes = e.target.value; ch(); } }) : h('span')),
            chk('headwear', 'Show helmets and hats'));
        };
        drawLeft(); drawLook();
        preview = Builder._preview = new Preview(cv, info); preview.show(def.look);

        // --- buttons ---
        const close = (v) => { if (preview) preview.dispose(); back.remove(); document.removeEventListener('keydown', key, true); resolve(v); };
        const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(null); } else e.stopPropagation(); };
        const save = () => {
          if (!String(def.name || '').trim()) { MA.dom.toast('Give your species a name first.', 'error'); const n = L.querySelectorAll('input[type=text]')[0]; if (n) n.focus(); return; }
          def.name = def.name.trim(); def.traits = def.traits.filter((t) => (t.name || '').trim()); def.subraces = def.subraces.filter((s) => (s.name || '').trim()).map((s, i) => Object.assign(s, { id: s.id || U.hashStr(s.name + i).toString(36) }));
          if (pad) def.art = pad.data(); delete def.look._eyes; if (!def.look.skins.length) def.look.skins = [def.look.skin];
          const saved = S.save(def); MA.dom.toast(`Saved "${saved.name}". Find it in Species, on any character, and in 3D Explore's hero select.`); close(saved);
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
.sp-b-pane.hidden{display:none}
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
