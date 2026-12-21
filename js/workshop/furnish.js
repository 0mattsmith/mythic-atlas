/* D&D Map Builder - Workshop: Furnish mode and the 3D move / rotate / scale gizmo.
   Adds furniture, characters and treasure to the building plan (the same objects the 2D Building View edits),
   with a catalogue of 3D models and a gizmo: W move, E rotate, R scale (red X, green Y, blue Z). */
'use strict';
(function (MA) {
  const WS = MA.WS; const T = 5, LH = 11;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const AX = { x: '#e8453c', y: '#7fd13b', z: '#3d7fe8', hi: '#ffd83a', plane: '#e8c766' };
  const CATS = [
    { id: 'seating', name: 'Seating', icon: 'wooden-chair', items: ['chair', 'stool', 'bench', 'throne'] },
    { id: 'surfaces', name: 'Tables', icon: 'table', items: ['table', 'round_table', 'desk', 'workbench', 'bar'] },
    { id: 'beds', name: 'Beds & Bath', icon: 'bed', items: ['bed', 'double_bed', 'bunk', 'bathtub'] },
    { id: 'storage', name: 'Storage', icon: 'chest', items: ['chest', 'barrel', 'crate', 'bookshelf', 'shelves', 'wardrobe', 'weapon_rack'] },
    { id: 'hearth', name: 'Hearth & Craft', icon: 'fireplace', items: ['fireplace', 'oven', 'forge', 'anvil', 'cauldron'] },
    { id: 'arcane', name: 'Faith & Arcane', icon: 'crystal-ball', items: ['altar', 'statue', 'candelabra', 'pillar'] },
    { id: 'decor', name: 'Decor', icon: 'flower-pot', items: ['rug', 'plant', 'trapdoor'] },
    { id: 'folk', name: 'Characters', icon: 'meeple', items: [] },
    { id: 'treasure', name: 'Treasure', icon: 'open-treasure-chest', items: [] },
  ];
  const GP = { chair: 1, stool: 1, bench: 2, throne: 60, table: 3, round_table: 3, desk: 5, workbench: 4, bar: 15, bed: 4, double_bed: 8, bunk: 5, bathtub: 10, chest: 3, barrel: 1, crate: 1, bookshelf: 6, shelves: 3, wardrobe: 6, weapon_rack: 5, fireplace: 20, oven: 15, forge: 40, anvil: 15, cauldron: 8, altar: 25, statue: 50, candelabra: 4, pillar: 12, rug: 6, plant: 1, trapdoor: 3 };
  const HEIGHT = { table: 2.6, round_table: 2.6, desk: 2.6, workbench: 2.8, chair: 3.4, stool: 1.8, bench: 1.6, bed: 2.6, double_bed: 2.6, bunk: 6, chest: 2, barrel: 3.2, crate: 2.6, bookshelf: 6.9, wardrobe: 6.6, fireplace: 10, bar: 3.6, oven: 4, anvil: 2.4, forge: 4, altar: 3.6, throne: 7, rug: 0.2, cauldron: 2.6, weapon_rack: 5.6, statue: 7.4, plant: 3, candelabra: 5, pillar: 10.6, trapdoor: 0.3, bathtub: 2, shelves: 6, stairs_up: 11, npc: 5.6, item: 1.6 };
  WS.FURN_GP = GP;
  const E = WS.Editor.prototype;

  // ---------- mode switching ----------
  E.setMode = function (m) {
    if (m === this.mode) return; this.mode = m; this.sel = null; this.placing = null; this.drag = null; this.clearGhost();
    this.root.querySelectorAll('.ws-mode').forEach((el) => el.classList.toggle('on', el.dataset.m === m)); this.root.classList.toggle('ws-furnish', m === 'furnish');
    if (m === 'furnish') { this.furCat = this.furCat || 'seating'; if (this.wallMode === 'up') this.wallMode = 'cutaway'; } else this.tool = this.tool || 'wall';
    this.renderTools(); this.rebuild(); this.refreshUi(); this.renderCatalogue();
  };
  E.renderTools = function () {
    const box = this.$('.ws-tools'); const ic = (n) => (MA.icon ? MA.icon.svg(n) : '');
    if (this.mode !== 'furnish') { box.innerHTML = WS.TOOLS.map((t) => `<button class="ws-tool${t.id === this.tool ? ' on' : ''}" data-t="${t.id}" title="${esc(t.name)}">${ic(t.icon)}<span>${esc(t.name)}</span></button>`).join(''); box.querySelectorAll('.ws-tool').forEach((el) => el.addEventListener('click', () => this.setTool(el.dataset.t))); return; }
    box.innerHTML = CATS.map((c) => `<button class="ws-tool${c.id === this.furCat ? ' on' : ''}" data-c="${c.id}" title="${esc(c.name)}">${ic(c.icon)}<span>${esc(c.name)}</span></button>`).join('');
    box.querySelectorAll('.ws-tool').forEach((el) => el.addEventListener('click', () => { this.furCat = el.dataset.c; this.placing = null; this.clearGhost(); this.renderTools(); this.renderCatalogue(); this.refreshUi(); }));
  };
  E.furHint = function () { return this.placing ? 'Click to place. Right-click turns it 90° (Shift: 45°). Hold Shift when clicking to keep placing. Hold Alt for free placement. Esc stops.' : 'Pick something from the catalogue, then click in a room. Click a piece to select it: W move, E rotate, R scale. Drag it to slide it around. G sets it on the floor, B sinks it. Delete removes, Ctrl+D copies.'; };
  E.furCatalogue = function (box) {
    const c = CATS.find((x) => x.id === this.furCat) || CATS[0];
    const add = (html, on, fn, title) => { const d = document.createElement('button'); d.className = 'ws-item' + (on ? ' on' : ''); d.innerHTML = html; if (title) d.title = title; d.addEventListener('click', fn); box.appendChild(d); return d; };
    if (c.id === 'folk') {
      add(`<span class="ws-sw ws-op">${MA.icon.svg('perspective-dice-six-faces-random')}</span><span class="ws-in">Random character</span>`, this.placing && this.placing.icon === 'random', () => this.startPlacing({ kind: 'npc', icon: 'random' }));
      for (const g of MA.NPCS.groups) { const lab = document.createElement('div'); lab.className = 'ws-lab'; lab.textContent = g.name; box.appendChild(lab); for (const k of Object.keys(g.items)) add(`<span class="ws-sw ws-op ws-npc" style="color:${g.color}">${MA.icon.svg(k)}</span><span class="ws-in">${esc(g.items[k])}</span>`, this.placing && this.placing.icon === k, () => this.startPlacing({ kind: 'npc', icon: k })); }
      return;
    }
    if (c.id === 'treasure') { for (const k in MA.ITEM_ICONS) add(`<span class="ws-sw ws-op ws-npc" style="color:#9a6a10">${MA.icon.svg(k)}</span><span class="ws-in">${esc(MA.ITEM_ICONS[k])}</span>`, this.placing && this.placing.icon === k, () => this.startPlacing({ kind: 'item', icon: k })); return; }
    for (const t of c.items) { const d = MA.FURNITURE[t]; if (!d) continue; add(`<span class="ws-sw ws-thumb" data-th="${t}" style="background-image:url(${this.thumb(t)})"></span><span class="ws-in">${esc(d.name)}</span><span class="ws-gp">${GP[t] || 1} gp</span>`, this.placing && this.placing.type === t, () => this.startPlacing({ kind: 'furniture', type: t }), d.name); }
  };
  // little 3D pictures for the catalogue, rendered once
  E.thumb = function (type) {
    WS._thumbs = WS._thumbs || {}; if (WS._thumbs[type]) return WS._thumbs[type]; const THREE = this.THREE;
    try {
      if (!WS._thr) { const c = document.createElement('canvas'); c.width = c.height = 132; WS._thr = new THREE.WebGLRenderer({ canvas: c, alpha: true, antialias: true, preserveDrawingBuffer: true }); WS._thr.outputColorSpace = THREE.SRGBColorSpace; WS._ths = new THREE.Scene(); WS._ths.add(new THREE.HemisphereLight('#ffffff', '#6a5a40', 2.2)); const dl = new THREE.DirectionalLight('#fff4e0', 1.8); dl.position.set(3, 5, 4); WS._ths.add(dl); WS._thc = new THREE.PerspectiveCamera(30, 1, 0.1, 200); }
      const def = MA.FURNITURE[type]; const o = { type, w: def.w, h: def.h, color: '' }; const g = this.objectMesh(o, true); WS._ths.add(g);
      const bb = new THREE.Box3().setFromObject(g); const s = bb.getSize(new THREE.Vector3()), cc = bb.getCenter(new THREE.Vector3()); const r = Math.max(s.x, s.y, s.z) * 1.15 + 0.5;
      WS._thc.position.set(cc.x + r * 1.1, cc.y + r * 0.95, cc.z + r * 1.5); WS._thc.lookAt(cc); WS._thr.setClearColor(0xefe2c2, 1); WS._thr.render(WS._ths, WS._thc); WS._thumbs[type] = WS._thr.domElement.toDataURL('image/png');
      WS._ths.remove(g); g.traverse((m) => m.geometry && m.geometry.dispose());
    } catch (e) { console.warn('thumb', e); WS._thumbs[type] = ''; }
    return WS._thumbs[type];
  };

  // ---------- 3D objects ----------
  E.vmat = function () { if (!this._vm) { const THREE = this.THREE; this._vm = new THREE.MeshLambertMaterial({ vertexColors: true }); this._gm = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }); } return [this._vm, this._gm]; };
  E.npcGeo = function (o) {
    const THREE = this.THREE; const parts = []; const col = new THREE.Color(o.color || MA.NPCS.color(o.type)); const skin = new THREE.Color('#e0b48a'); const big = MA.NPCS.isMonster(o.type) && /troll|ogre|giant|minotaur/.test(o.type) ? 1.5 : 1;
    const paint = (g, c) => { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count; const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); parts.push(g); };
    paint(new THREE.CylinderGeometry(0.75, 1.05, 3.6, 10).translate(0, 1.8, 0), col); paint(new THREE.SphereGeometry(0.72, 12, 10).translate(0, 4.4, 0), skin); paint(new THREE.CylinderGeometry(1.15, 1.15, 0.12, 16).translate(0, 0.06, 0), new THREE.Color('#2a1f16'));
    paint(new THREE.BoxGeometry(0.5, 0.3, 0.3).translate(0, 4.35, 0.6), skin);
    for (const g of parts) g.scale(big, big, big); return { parts, glow: [] };
  };
  E.itemGeo = function () { const THREE = this.THREE; const p = []; const mk = (g, c) => { g = g.toNonIndexed(); const n = g.attributes.position.count; const a = new Float32Array(n * 3); const cc = new THREE.Color(c); for (let i = 0; i < n; i++) { a[i * 3] = cc.r; a[i * 3 + 1] = cc.g; a[i * 3 + 2] = cc.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }; p.push(mk(new THREE.BoxGeometry(1.1, 0.75, 0.8).translate(0, 0.38, 0), '#7a5a34')); return { parts: p, glow: [mk(new THREE.SphereGeometry(0.28, 10, 8).translate(0, 1.1, 0), '#ffd76a')] }; };
  // one object as a mesh group at the origin (rotation and scale applied, position not)
  E.objectMesh = function (o, forThumb) {
    const THREE = this.THREE; let G;
    if (o.kind === 'npc') G = this.npcGeo(o); else if (o.kind === 'item') G = this.itemGeo(o);
    else if (o.type === 'stairs_up') { const B = new WS.Buckets(); this.buildStairs(B, Object.assign({}, o, { x: 0, y: 0, rot: 0 }), 0, [1, 0]); const grp = new THREE.Group(); this.flush(B, grp); grp.rotation.y = -(o.rot || 0); return grp; }
    else G = WS.furnitureGeo(THREE, o);
    const [vm, gm] = this.vmat(); const grp = new THREE.Group();
    const merge = (arr, m) => { if (!arr.length) return; const g = THREE.BufferGeometryUtils.mergeGeometries(arr, false); arr.forEach((x) => x.dispose()); if (!g) return; const mesh = new THREE.Mesh(g, m); mesh.castShadow = !forThumb; mesh.receiveShadow = true; grp.add(mesh); };
    merge(G.parts, vm); merge(G.glow, gm); grp.rotation.y = -(o.rot || 0); grp.scale.y = o.sy || 1; return grp;
  };
  E.furBuildObjects = function (group, f, base, active) {
    for (const o of f.objects || []) {
      if (o.wall || o.kind === 'label') continue; if (o.kind === 'furniture' && (o.type === 'door' || o.type === 'window' || o.type === 'stairs_down' || !MA.FURNITURE[o.type])) continue;
      if ((o.kind === 'npc' || o.kind === 'item') && (!active || (o.hidden && !this.dm))) continue; if (o.kind !== 'furniture' && o.kind !== 'npc' && o.kind !== 'item') continue;
      const m = this.objectMesh(o); m.position.set(o.x, base + (o.elev || 0), o.y); m.userData.obj = o; group.add(m); if (this.sel && this.sel.type === 'obj' && this.sel.id === o.id) this.selMesh = m;
    }
  };
  // ray against each object's box (in its own frame)
  E.objHeight = function (o) { return (HEIGHT[o.kind === 'furniture' ? o.type : o.kind] || 3) * (o.sy || 1); };
  E.furPick = function (e) {
    const ray = this.rayFrom(e); const f = this.F; const base = this.active * LH; let best = null;
    for (const o of f.objects || []) {
      if (o.wall || o.kind === 'label' || o.type === 'door' || o.type === 'window' || o.type === 'stairs_down') continue; if (o.kind !== 'furniture' && o.kind !== 'npc' && o.kind !== 'item') continue;
      const r = -(o.rot || 0); const c = Math.cos(r), s = Math.sin(r); const w = o.kind === 'furniture' ? o.w : 2.4, d = o.kind === 'furniture' ? o.h : 2.4; const h = this.objHeight(o); const y0 = base + (o.elev || 0);
      const ox = ray.origin.x - o.x, oz = ray.origin.z - o.y, dx = ray.direction.x, dz = ray.direction.z; // rotate into local frame (inverse of rotY(r))
      const lo = [ox * c - oz * s, ray.origin.y - y0, ox * s + oz * c], ld = [dx * c - dz * s, ray.direction.y, dx * s + dz * c]; const mn = [-w / 2, 0, -d / 2], mx = [w / 2, Math.max(0.4, h), d / 2];
      let t0 = 0, t1 = Infinity, ok = true; for (let i = 0; i < 3; i++) { if (Math.abs(ld[i]) < 1e-9) { if (lo[i] < mn[i] || lo[i] > mx[i]) { ok = false; break; } continue; } let a = (mn[i] - lo[i]) / ld[i], b = (mx[i] - lo[i]) / ld[i]; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) { ok = false; break; } }
      if (ok && (!best || t0 < best.t)) best = { o, t: t0 };
    }
    return best && best.o;
  };

  // ---------- placing ----------
  E.startPlacing = function (p) { this.placing = Object.assign({ rot: this.placing ? this.placing.rot || 0 : 0 }, p); this.sel = null; this.renderSel(); this.renderCatalogue(); this.refreshUi(); this.hideGizmo(); if (this._lastMove) this.furHover(this._lastMove); };
  E.newObj = function (p, x, y) {
    const uid = (k) => MA.util.uid(k);
    if (p.kind === 'npc') { const n = MA.NPCS.make(p.icon, x, y); n.rot = p.rot || 0; return n; }
    if (p.kind === 'item') return { id: uid('ob'), kind: 'item', type: p.icon, x, y, w: 3, h: 3, rot: 0, name: MA.ITEM_ICONS[p.icon] || 'Treasure', description: '', value: '', notes: '', hidden: false, color: '#b8860b' };
    const d = MA.FURNITURE[p.type]; return { id: uid('ob'), kind: 'furniture', type: p.type, x, y, w: d.w, h: d.h, rot: p.rot || 0, color: '', name: '', notes: '' };
  };
  E.snapPos = function (g, o, free) {
    if (free) return g; const rot = o.rot || 0; const q = Math.abs(Math.sin(rot * 2)) < 0.01; // axis aligned: snap edges to half tiles
    if (!q || o.kind !== 'furniture') return [Math.round(g[0] * 2) / 2, Math.round(g[1] * 2) / 2];
    const sw = Math.abs(Math.cos(rot)) > 0.5 ? o.w : o.h, sh = Math.abs(Math.cos(rot)) > 0.5 ? o.h : o.w; const half = T / 2;
    const sn = (v, s) => { const e0 = v - s / 2; return Math.round(e0 / half) * half + s / 2; }; return [sn(g[0], sw), sn(g[1], sh)];
  };
  E.furHover = function (e) {
    this.clearGhost(); if (!this.placing) return; const g = this.groundPt(e); if (!g) return; const p = this.placing; const tmp = this.newObj(Object.assign({}, p, { icon: p.icon === 'random' ? 'meeple' : p.icon }), 0, 0); tmp.rot = p.rot || 0;
    const pos = this.snapPos(g, tmp, e.altKey); const m = this.objectMesh(tmp); m.position.set(pos[0], this.active * LH, pos[1]);
    const inside = !!this.tileAt(this.F, pos[0], pos[1]); m.traverse((c) => { if (c.isMesh) { c.material = c.material.clone(); c.material.transparent = true; c.material.opacity = 0.72; c.material.emissive && c.material.emissive.set(inside ? '#1a3a10' : '#4a1010'); c.castShadow = false; } });
    this.ghost.add(m); this._ghostPos = pos; this.needs = true;
  };

  // ---------- gizmo ----------
  E.buildGizmo = function () {
    const THREE = this.THREE; const G = this.gz = new THREE.Group(); G.visible = false; G.renderOrder = 10; this.scene.add(G); this.gzMode = this.gzMode || 'move'; this.gzParts = [];
    const mat = (c, o = 1) => new THREE.MeshBasicMaterial({ color: c, depthTest: false, depthWrite: false, transparent: true, opacity: o, toneMapped: false, side: THREE.DoubleSide });
    const add = (parent, geo, c, axis, kind, o) => { const m = new THREE.Mesh(geo, mat(c, o)); m.renderOrder = 10; m.userData = { axis, kind, base: c, op: o == null ? 1 : o }; parent.add(m); this.gzParts.push(m); return m; };
    const dirs = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
    // move: arrows + plane square
    const mv = this.gzMove = new THREE.Group(); G.add(mv);
    for (const a of ['x', 'y', 'z']) { const g = new THREE.Group(); const sh = add(g, new THREE.CylinderGeometry(0.035, 0.035, 1, 8).translate(0, 0.5, 0), AX[a], a, 'move'); const hd = add(g, new THREE.ConeGeometry(0.12, 0.32, 14).translate(0, 1.12, 0), AX[a], a, 'move'); const pk = add(g, new THREE.CylinderGeometry(0.16, 0.16, 1.3, 6).translate(0, 0.65, 0), AX[a], a, 'move', 0); void sh; void hd; void pk; if (a === 'x') g.rotation.z = -Math.PI / 2; if (a === 'z') g.rotation.x = Math.PI / 2; mv.add(g); }
    add(mv, new THREE.PlaneGeometry(0.32, 0.32).rotateX(-Math.PI / 2).translate(0.3, 0, 0.3), AX.plane, 'xz', 'move', 0.55);
    add(mv, new THREE.BoxGeometry(0.16, 0.16, 0.16), '#ffffff', 'xz', 'move', 0.9);
    // rotate: rings (the green one turns the piece; red and blue tilt nothing in a floor plan, so they are shown faint)
    const rt = this.gzRot = new THREE.Group(); G.add(rt);
    add(rt, new THREE.TorusGeometry(1, 0.03, 8, 64).rotateX(Math.PI / 2), AX.y, 'y', 'rot'); add(rt, new THREE.TorusGeometry(1, 0.12, 6, 48).rotateX(Math.PI / 2), AX.y, 'y', 'rot', 0);
    add(rt, new THREE.TorusGeometry(1, 0.012, 6, 64).rotateY(Math.PI / 2), AX.x, '-', 'deco', 0.35); add(rt, new THREE.TorusGeometry(1, 0.012, 6, 64), AX.z, '-', 'deco', 0.35);
    add(rt, new THREE.SphereGeometry(1, 24, 16), '#ffffff', '-', 'deco', 0.06);
    // scale: lines with cubes, centre cube scales all three
    const sc = this.gzScale = new THREE.Group(); G.add(sc);
    for (const a of ['x', 'y', 'z']) { const g = new THREE.Group(); add(g, new THREE.CylinderGeometry(0.03, 0.03, 1, 8).translate(0, 0.5, 0), AX[a], a, 'scale'); add(g, new THREE.BoxGeometry(0.2, 0.2, 0.2).translate(0, 1.05, 0), AX[a], a, 'scale'); add(g, new THREE.CylinderGeometry(0.16, 0.16, 1.25, 6).translate(0, 0.62, 0), AX[a], a, 'scale', 0); if (a === 'x') g.rotation.z = -Math.PI / 2; if (a === 'z') g.rotation.x = Math.PI / 2; sc.add(g); }
    add(sc, new THREE.BoxGeometry(0.24, 0.24, 0.24), '#d8d8d8', 'all', 'scale');
    void dirs; this.setGizmoMode(this.gzMode);
  };
  E.setGizmoMode = function (m) { this.gzMode = m; if (!this.gz) return; this.gzMove.visible = m === 'move'; this.gzRot.visible = m === 'rotate'; this.gzScale.visible = m === 'scale'; this.root.querySelectorAll('[data-gz]').forEach((el) => el.classList.toggle('on', el.dataset.gz === m)); this.needs = true; };
  E.hideGizmo = function () { if (this.gz) this.gz.visible = false; this.needs = true; };
  E.selObj = function () { const s = this.sel; if (!s || s.type !== 'obj') return null; return (this.F.objects || []).find((o) => o.id === s.id) || null; };
  E.placeGizmo = function () {
    if (!this.gz) this.buildGizmo(); const o = this.mode === 'furnish' && this.selObj(); if (!o) { this.gz.visible = false; return; }
    this.gz.visible = true; this.gz.position.set(o.x, this.active * LH + (o.elev || 0) + 0.05, o.y); this.gz.rotation.y = this.gzMode === 'move' ? 0 : -(o.rot || 0) * (this.gzMode === 'scale' ? 1 : 0);
    const d = this.camera.position.distanceTo(this.gz.position); this.gz.scale.setScalar(d * 0.075);
  };
  E.gizmoHit = function (e) {
    if (!this.gz || !this.gz.visible) return null; this.gz.updateMatrixWorld(true); this.ray.setFromCamera(this.ndc(e), this.camera);
    const vis = this.gzParts.filter((p) => { let n = p; while (n) { if (!n.visible) return false; n = n.parent; } return p.userData.kind !== 'deco'; });
    const hits = this.ray.intersectObjects(vis, false); return hits.length ? hits[0].object.userData : null;
  };
  E.ndc = function (e) { const r = this.canvas.getBoundingClientRect(); return new this.THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); };
  E.highlightGizmo = function (h) { if (!this.gzParts) return; for (const p of this.gzParts) { const on = h && p.userData.axis === h.axis && p.userData.kind === h.kind; p.material.color.set(on ? AX.hi : p.userData.base); p.material.opacity = p.userData.op === 0 ? 0 : on ? 1 : p.userData.op; } this.needs = true; };
  // closest point parameter along a world axis line through p0, for the mouse ray
  E.axisParam = function (e, p0, dir) {
    const ray = this.rayFrom(e); const THREE = this.THREE; const w0 = new THREE.Vector3().subVectors(p0, ray.origin); const a = dir.dot(dir), b = dir.dot(ray.direction), c = ray.direction.dot(ray.direction), d = dir.dot(w0), ee = ray.direction.dot(w0); const den = a * c - b * b; if (Math.abs(den) < 1e-6) return null; return (b * ee - c * d) / den;
  };
  E.gzStart = function (e, h) {
    const o = this.selObj(); if (!o) return false; const THREE = this.THREE; this.checkpoint(); const base = this.active * LH; const p0 = new THREE.Vector3(o.x, base + (o.elev || 0), o.y);
    const r = -(o.rot || 0); const local = { x: new THREE.Vector3(Math.cos(r), 0, -Math.sin(r)), z: new THREE.Vector3(Math.sin(r), 0, Math.cos(r)), y: new THREE.Vector3(0, 1, 0) };
    const D = { o, h, p0, start: { x: o.x, y: o.y, elev: o.elev || 0, rot: o.rot || 0, w: o.w, h: o.h, sy: o.sy || 1 }, mx: e.clientX, my: e.clientY };
    if (h.kind === 'move') { if (h.axis === 'xz') { D.g0 = this.groundPt(e, base + (o.elev || 0)); } else { D.dir = h.axis === 'x' ? new THREE.Vector3(1, 0, 0) : h.axis === 'z' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0); D.t0 = this.axisParam(e, p0, D.dir); } }
    else if (h.kind === 'rot') { const g = this.groundPt(e, base + (o.elev || 0)); if (!g) return false; D.a0 = Math.atan2(g[1] - o.y, g[0] - o.x); }
    else if (h.kind === 'scale') { if (h.axis !== 'all') { D.dir = local[h.axis]; D.t0 = this.axisParam(e, p0, D.dir); if (D.t0 == null || Math.abs(D.t0) < 0.05) D.t0 = 0.05; } }
    this.gzDrag = D; return true;
  };
  E.gzUpdate = function (e) {
    const D = this.gzDrag; if (!D) return; const o = D.o; const S = D.start; const free = e.altKey; const snap = (v, s) => (free ? v : Math.round(v / s) * s);
    if (D.h.kind === 'move') {
      if (D.h.axis === 'xz') { const g = this.groundPt(e, this.active * LH + S.elev); if (g && D.g0) { o.x = snap(S.x + g[0] - D.g0[0], 0.5); o.y = snap(S.y + g[1] - D.g0[1], 0.5); } }
      else { const t = this.axisParam(e, D.p0, D.dir); if (t != null && D.t0 != null) { const dt = t - D.t0; if (D.h.axis === 'x') o.x = snap(S.x + dt, 0.5); else if (D.h.axis === 'z') o.y = snap(S.y + dt, 0.5); else o.elev = Math.max(-2, Math.min(9, snap(S.elev + dt, 0.25))); } }
    } else if (D.h.kind === 'rot') { const g = this.groundPt(e, this.active * LH + S.elev); if (g) { let a = S.rot + (Math.atan2(g[1] - o.y, g[0] - o.x) - D.a0); if (!e.shiftKey) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12); o.rot = a; } }
    else if (D.h.kind === 'scale') {
      const lim = (v) => Math.max(0.3, Math.min(60, v));
      if (D.h.axis === 'all') { const f = Math.max(0.2, 1 + (D.my - e.clientY) / 160); o.w = lim(S.w * f); o.h = lim(S.h * f); o.sy = Math.max(0.2, Math.min(4, S.sy * f)); }
      else { const t = this.axisParam(e, D.p0, D.dir); if (t != null) { const f = Math.max(0.1, t / D.t0); if (D.h.axis === 'x') o.w = lim(S.w * f); else if (D.h.axis === 'z') o.h = lim(S.h * f); else o.sy = Math.max(0.2, Math.min(4, S.sy * f)); } }
      if (!free && D.h.axis !== 'y') { o.w = Math.round(o.w * 4) / 4; o.h = Math.round(o.h * 4) / 4; }
    }
    this.updateSelMesh(); this.status(this.gzStatus(o));
  };
  E.gzStatus = function (o) { const deg = Math.round(((o.rot || 0) * 180 / Math.PI) % 360); return `${(MA.FURNITURE[o.type] || {}).name || o.name || 'Object'}: ${o.x.toFixed(1)}, ${o.y.toFixed(1)} ft · ${deg}° · ${o.kind === 'furniture' ? o.w.toFixed(2) + ' × ' + o.h.toFixed(2) + ' ft' : ''}${o.sy && o.sy !== 1 ? ' · height ×' + o.sy.toFixed(2) : ''}${o.elev ? (o.elev > 0 ? ' · raised ' : ' · sunk ') + Math.abs(o.elev).toFixed(2) + ' ft' : ''}  (Alt: no snapping${this.gzMode === 'rotate' ? ', Shift: free angle' : ''})`; };
  // re-make just the selected object's mesh while dragging (the rest of the level stays as it is)
  E.updateSelMesh = function () {
    const o = this.selObj(); if (!o) return; const old = this.selMesh; const parent = old ? old.parent : this.world.children[this.world.children.length - 1];
    if (old) { parent.remove(old); old.traverse((m) => m.geometry && m.geometry.dispose()); }
    const m = this.objectMesh(o); m.position.set(o.x, this.active * LH + (o.elev || 0), o.y); m.userData.obj = o; parent && parent.add(m); this.selMesh = m; this.placeGizmo(); this.needs = true;
  };
  E.gzEnd = function () { if (!this.gzDrag) return; this.gzDrag = null; this.changed(); this.renderSel(); };

  // ---------- input in furnish mode ----------
  E.furDown = function (e) {
    const f = this.F;
    if (this.placing) {
      if (e.button === 2) { this.placing.rot = (this.placing.rot || 0) + (e.shiftKey ? Math.PI / 4 : Math.PI / 2); this.furHover(e); return true; }
      if (e.button !== 0) return false; const g = this.groundPt(e); if (!g) return true; const p = this.placing; const o = this.newObj(p, 0, 0); o.rot = p.rot || 0; const pos = this.snapPos(g, o, e.altKey); o.x = pos[0]; o.y = pos[1];
      this.checkpoint(); f.objects.push(o); if (o.type === 'stairs_up') {} this.toast(`Placed ${o.kind === 'npc' ? o.name + ' (' + o.role + ')' : (MA.FURNITURE[o.type] || {}).name || o.name}.`);
      if (!e.shiftKey) { this.placing = null; this.sel = { type: 'obj', id: o.id }; this.clearGhost(); this.renderCatalogue(); this.refreshUi(); }
      this.changed(); this.renderSel(); return true;
    }
    if (e.button !== 0) return false;
    const h = this.gizmoHit(e); if (h && this.gzStart(e, h)) return true;
    const o = this.furPick(e);
    if (o) { this.sel = { type: 'obj', id: o.id }; this.rebuild(); this.renderSel(); const g = this.groundPt(e, this.active * LH + (o.elev || 0)); this.checkpoint(); this.gzDrag = { o, h: { kind: 'move', axis: 'xz' }, g0: g, start: { x: o.x, y: o.y, elev: o.elev || 0 }, body: true, moved: false }; return true; }
    this.sel = null; this.hideGizmo(); this.renderSel(); this.rebuild(); this.pan = { x: e.clientX, y: e.clientY, cx: this.cam.x, cz: this.cam.z }; return true;
  };
  E.furMove = function (e) {
    if (this.gzDrag) { if (this.gzDrag.body) this.gzDrag.moved = true; this.gzUpdate(e); return true; }
    if (this.placing) { this.furHover(e); return true; }
    const h = this.gizmoHit(e); this.highlightGizmo(h); const o = h ? null : this.furPick(e); this.canvas.style.cursor = h ? 'grab' : o ? 'pointer' : 'default'; return true;
  };
  E.furUp = function () { if (this.gzDrag) { const D = this.gzDrag; if (D.body && !D.moved) { this.gzDrag = null; this.undoStack.pop(); this.updateUndo(); this.placeGizmo(); return true; } this.gzEnd(); return true; } return false; };
  E.furKey = function (e, k) {
    if (k === 'w') { this.setGizmoMode('move'); return true; } if (k === 'e') { this.setGizmoMode('rotate'); return true; } if (k === 'r') { this.setGizmoMode('scale'); return true; }
    if (k === 'q') { this.placing = null; this.sel = null; this.clearGhost(); this.hideGizmo(); this.renderSel(); this.renderCatalogue(); return true; }
    if (this.ctrl && k === 'd') { e.preventDefault(); this.duplicateSel(); return true; }
    if (!this.ctrl && k === 'g' && this.selObj()) { this.groundSel(); return true; } if (!this.ctrl && k === 'b' && this.selObj()) { this.sinkSel(); return true; }
    if (k === 'escape') { if (this.placing) { this.placing = null; this.clearGhost(); this.renderCatalogue(); this.refreshUi(); return true; } if (this.sel) { this.sel = null; this.hideGizmo(); this.renderSel(); this.rebuild(); return true; } }
    return false;
  };
  // Grounded: sit flat on the floor. Sink: a little lower each press (up to 2 ft), for half-buried things.
  E.groundSel = function () { const o = this.selObj(); if (!o) return; this.checkpoint(); o.elev = 0; this.updateSelMesh(); this.changed(); this.toast('Set flat on the floor.'); };
  E.sinkSel = function () { const o = this.selObj(); if (!o) return; this.checkpoint(); o.elev = Math.max(-2, Math.round(((o.elev > 0 ? 0 : o.elev || 0) - 0.4) * 100) / 100); this.updateSelMesh(); this.changed(); this.toast('Sunk ' + Math.abs(o.elev).toFixed(1) + ' ft into the floor.'); };
  E.duplicateSel = function () { const o = this.selObj(); if (!o) return; this.checkpoint(); const c = JSON.parse(JSON.stringify(o)); c.id = MA.util.uid('ob'); c.x += T / 2; c.y += T / 2; if (c.kind === 'npc') { const n = MA.NPCS.make(c.type, c.x, c.y); Object.assign(c, { name: n.name, role: n.role, description: n.description, notes: n.notes }); } this.F.objects.push(c); this.sel = { type: 'obj', id: c.id }; this.changed(); this.renderSel(); this.toast('Copied.'); };

  // ---------- selection card for furniture / characters / treasure ----------
  E.furSelCard = function (card, o) {
    const d = MA.FURNITURE[o.type] || {}; const title = o.kind === 'npc' ? (o.name || 'Character') : o.kind === 'item' ? (o.name || 'Treasure') : (o.name || d.name || o.type);
    const col = o.color || d.color || (o.kind === 'npc' ? MA.NPCS.color(o.type) : '#8b5e34');
    card.innerHTML = `<h4>${esc(title)}</h4>${o.kind === 'npc' ? `<p>${esc(o.role || '')}</p>` : ''}
      <div class="ws-gzb"><button data-gz="move" title="Move (W)">✥ <u>W</u></button><button data-gz="rotate" title="Rotate (E)">⟳ <u>E</u></button><button data-gz="scale" title="Scale (R)">⤢ <u>R</u></button></div>
      <label>Name <input data-f="name" value="${esc(o.name || '')}" placeholder="${esc(o.kind === 'furniture' ? d.name || '' : '')}"></label>
      ${o.kind === 'npc' ? `<label>Role <input data-f="role" value="${esc(o.role || '')}"></label>` : ''}
      ${o.kind !== 'item' ? `<label>Colour <input data-f="color" type="color" value="${esc(/^#[0-9a-f]{6}$/i.test(col) ? col : '#8b5e34')}"></label>` : ''}
      <p class="ws-small">Lore, NPC details and secrets are edited in the Building View.</p>
      <div class="ws-gzb"><button data-x="ground" title="Set it flat on the floor (G)">⤓ Grounded <u>G</u></button><button data-x="sink" title="Push it a little into the floor, for half-buried chests, rubble or graves (B)">⇣ Sink <u>B</u></button></div>
      <button data-x="dup">Copy (Ctrl+D)</button><button data-x="del">Remove</button>`;
    card.querySelectorAll('[data-gz]').forEach((el) => { el.classList.toggle('on', el.dataset.gz === this.gzMode); el.addEventListener('click', () => this.setGizmoMode(el.dataset.gz)); });
    card.querySelectorAll('input[data-f]').forEach((el) => { el.addEventListener('focus', () => this.checkpoint()); el.addEventListener('input', () => { o[el.dataset.f] = el.value; if (el.dataset.f === 'color') this.updateSelMesh(); }); el.addEventListener('change', () => { if (el.dataset.f === 'color') this.changed(); }); });
    card.querySelector('[data-x="ground"]').addEventListener('click', () => this.groundSel()); card.querySelector('[data-x="sink"]').addEventListener('click', () => this.sinkSel()); card.querySelector('[data-x="dup"]').addEventListener('click', () => this.duplicateSel()); card.querySelector('[data-x="del"]').addEventListener('click', () => this.deleteSel());
    card.classList.remove('hidden');
  };
  WS.CATS = CATS;
})(window.MA);
