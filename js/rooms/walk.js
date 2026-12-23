/* D&D Map Builder - interiors you explore, walking: a fixed slanted view with the roof off.
   Click or tap to walk (it finds a way round the furniture), or use WASD / the arrow keys. */
'use strict';
(function (MA) {
  const RM = MA.RM = MA.RM || {}, THREE = window.THREE;
RM.Walk = class {
  constructor(app) { this.app = app; this.keys = {}; this.zoom = 7.4; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 160); this.focus = new THREE.Vector3(); this.pos = { x: 0, z: 0 }; this.dir = 0; this.raise = new THREE.Raycaster(); this.path = null; }
  enter(floor = 0, at) {
    const { place } = this.app; this.leave(); this.floor = floor; const S = this.S = RM.Build.make(place, floor, true);
    S.loosen((a, x, z) => this.reach(a, x, z)); if (!at) at = S.start;
    this.pos = S.push({ x: at.x, z: at.z }, 0.34); this.dir = at.dir == null ? Math.PI : at.dir; this.path = null; this.want = null; this.near = null; this.room = null;
    this.hero = S.person({ model: this.app.hero, hero: true, face: this.dir }, this.pos.x, this.pos.z);
    this.lamp = new THREE.PointLight('#ffc27a', 15, place.type === 'cave' ? 13 : 9, 1.35); this.lamp.castShadow = true; this.lamp.shadow.mapSize.set(1024, 1024); this.lamp.shadow.bias = -0.004; this.lamp.shadow.normalBias = 0.05; S.scene.add(this.lamp);
    this.mark = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.28, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffd98a', transparent: true, opacity: 0, depthWrite: false })); S.scene.add(this.mark); this.focus.set(this.pos.x, 0.8, this.pos.z); this.grid = null;
  }
  leave() { if (this.S) this.S.dispose(); this.S = null; }
  size(w, h) { this.asp = w / h; }
  key(k, down) { this.keys[k] = down; if (down && (k === 'e' || k === 'enter' || k === ' ') && this.near) this.use(this.near); }
  wheel(d) { this.zoom = Math.max(4, Math.min(18, this.zoom * (1 + d * 0.001))); }
  // where can I stand? worked out once per floor, then used to find a way round the furniture
  find(tx, tz, act) {
    const S = this.S, C = 0.32, R = 0.3; // the same grid as Stage.loosen: what that found a way to, this finds too
    if (!this.grid) this.grid = new Map(); const ok = (i, j) => { const k = i + ',' + j; let v = this.grid.get(k); if (v == null) { v = S.free(i * C, j * C, R); this.grid.set(k, v); } return v; };
    const si = Math.round(this.pos.x / C), sj = Math.round(this.pos.z / C), ti = Math.round(tx / C), tj = Math.round(tz / C), key = (i, j) => i + ',' + j, open = [[0, si, sj]], g = new Map([[key(si, sj), 0]]), from = new Map(); let best = [1e9, si, sj], n = 0;
    while (open.length && n++ < 30000) { let m = 0; for (let q = 1; q < open.length; q++) if (open[q][0] < open[m][0]) m = q; const [, i, j] = open.splice(m, 1)[0], h = Math.hypot(ti - i, tj - j); if (h < best[0]) best = [h, i, j]; if (act ? this.reach(act, i * C, j * C, 0.95) && (act.fx == null || h < 2.5) : h < 1) { best = [0, i, j]; break; }
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const x = i + a, y = j + b; if (!ok(x, y) || (a && b && (!ok(i + a, j) || !ok(i, j + b)))) continue; const c = g.get(key(i, j)) + Math.hypot(a, b), k = key(x, y); if (c < (g.has(k) ? g.get(k) : 1e9)) { g.set(k, c); from.set(k, [i, j]); open.push([c + Math.hypot(ti - x, tj - y), x, y]); } } }
    const out = []; let c = [best[1], best[2]]; while (c) { out.unshift([c[0] * C, c[1] * C]); c = from.get(key(...c)); } return out.slice(1);
  }
  pick(nx, ny) { this.raise.setFromCamera({ x: nx, y: ny }, this.cam); const hit = this.raise.intersectObjects(this.S.hit.children, false).map((h) => h.object.userData.act).filter((a) => a.kind !== 'door'); return hit[0] || null; }
  hover(nx, ny) { this.over = this.pick(nx, ny); return this.over ? 'pointer' : 'default'; }
  click(nx, ny) {
    if (this.app.talking()) { this.app.hush(); return; } const a = this.pick(nx, ny); this.want = null; let x, z;
    if (a) { this.want = a; x = a.fx != null ? a.fx : a.x; z = a.fz != null ? a.fz : a.z; if (this.reach(a)) { this.use(a); return; } } else { const p = new THREE.Vector3(); if (!this.raise.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p)) return; x = p.x; z = p.z; }
    this.path = this.find(x, z, a); const e = this.path[this.path.length - 1]; if (e) { this.mark.position.set(e[0], 0.04, e[1]); this.mark.material.opacity = 0.9; }
  }
  reach(a, px = this.pos.x, pz = this.pos.z, far = 1.2) { const S = this.S; if (S.rooms && a.kind !== 'exit' && !a.wide) { const r = S.roomAt(px, pz), q = S.roomAt(a.x, a.z); if (r && q && r !== q) return false; } const c = Math.cos(a.rot || 0), s = Math.sin(a.rot || 0), dx = px - a.x, dz = pz - a.z, lx = Math.abs(dx * c + dz * s), lz = Math.abs(-dx * s + dz * c); return Math.hypot(Math.max(0, lx - (a.rw || a.w) / 2), Math.max(0, lz - a.d / 2)) < far; }
  use(a) { this.path = null; this.want = null; this.face = Math.atan2(a.x - this.pos.x, a.z - this.pos.z); if (a.kind === 'person') a.p.turn = Math.atan2(this.pos.x - a.x, this.pos.z - a.z);
    if (a.kind === 'stairs') { const from = this.floor; this.app.fade(() => { this.enter(a.to); const b = this.S.acts.find((q) => q.kind === 'stairs' && q.to === from); if (b) { this.pos = this.S.push({ x: b.fx, z: b.fz }, 0.34); this.focus.set(this.pos.x, 0.8, this.pos.z); } this.room = null; }, 'steps'); } else if (a.kind === 'way') { this.app.fade(() => { const n = this.S.nodes[a.to]; this.pos = this.S.push({ x: n.x, z: n.y }, 0.34); this.focus.set(this.pos.x, 0.8, this.pos.z); }, 'steps'); } else this.app.act(a); }
  where() { return { floor: this.floor, x: this.pos.x, z: this.pos.z }; }
  tick(t, dt) {
    const S = this.S, k = this.keys, p = this.pos; let sx = (k.d || k.arrowright ? 1 : 0) - (k.a || k.arrowleft ? 1 : 0), sy = (k.s || k.arrowdown ? 1 : 0) - (k.w || k.arrowup ? 1 : 0), vx = 0, vz = 0;
    if (sx || sy) { this.path = this.want = null; this.app.hush(); vx = sx + sy; vz = sy - sx; } else if (this.path) { while (this.path.length && Math.hypot(this.path[0][0] - p.x, this.path[0][1] - p.z) < 0.16) this.path.shift(); if (this.path.length) { vx = this.path[0][0] - p.x; vz = this.path[0][1] - p.z; } else { this.path = null; const w = this.want; if (w && this.reach(w)) this.use(w); this.want = null; } }
    const l = Math.hypot(vx, vz), run = 3.5; if (l > 0.001) { const s = Math.min(run * dt, this.path && this.path.length === 1 ? l : 9); p.x += vx / l * s; p.z += vz / l * s; this.dir = Math.atan2(vx, vz); this.face = null; S.push(p, 0.3); this.stepT = (this.stepT || 0) + dt; if (this.stepT > 0.34) { this.stepT = 0; this.app.sound.step(); }
      if (this.path && Math.hypot(p.x - (this.lx || 0), p.z - (this.lz || 0)) < 0.004) { if ((this.stuck = (this.stuck || 0) + dt) > 0.5) { this.path = null; this.stuck = 0; const w = this.want; if (w && this.reach(w)) this.use(w); } } else this.stuck = 0; } this.lx = p.x; this.lz = p.z;
    const h = this.hero; h.play(l > 0.001 ? 'Running_A' : 'Unarmed_Idle'); h.mixer.update(dt); const want = this.face != null ? this.face : this.dir; let da = want - h.m.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da)); h.m.rotation.y += da * Math.min(1, dt * 12); h.m.position.set(p.x, 0, p.z);
    for (const q of S.people) if (q.turn != null) { let d = q.turn - q.m.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); q.m.rotation.y += d * Math.min(1, dt * 5); }
    for (const d of S.leaves) { const o = Math.hypot(d.x - p.x, d.z - p.z) < 1.5; if (o !== d.open && !d.exit) { d.open = o; if (o) this.app.sound.creak(); } }
    this.lamp.position.set(p.x + Math.sin(this.dir) * 0.35 + 0.25, 2.1, p.z + Math.cos(this.dir) * 0.35 + 0.25); this.lamp.intensity = (this.app.place.type === 'cave' ? 17 : 6) * (0.93 + 0.05 * Math.sin(t * 8) + 0.03 * Math.sin(t * 21)); this.mark.material.opacity *= 1 - dt * 2.2;
    let best = null, bd = 1e9; for (const a of S.acts) { if (a.kind === 'door' || !this.reach(a)) continue; const d = Math.hypot(a.x - p.x, a.z - p.z); if (d < bd) { bd = d; best = a; } } this.near = best;
    const r = S.roomAt(p.x, p.z); if (r && r !== this.room) { this.room = r; this.app.arrive(r); }
    S.tick(t, dt, p.x, p.z); const f = this.focus, home = S.floor ? 0.4 : 0, gx = p.x + ((S.W || 0) / 2 - p.x) * home, gz = p.z + ((S.H || 0) / 2 - p.z) * home, e = Math.min(1, dt * 4.5); f.x += (gx - f.x) * e; f.z += (gz - f.z) * e; const z = this.zoom * (this.asp < 0.8 ? 1.15 : 1); this.cam.left = -z * this.asp; this.cam.right = z * this.asp; this.cam.top = z; this.cam.bottom = -z; this.cam.position.set(f.x + 26, 0.8 + 31, f.z + 26); this.cam.lookAt(f.x, 0.8, f.z); this.cam.updateProjectionMatrix();
    const a = this.over || this.near; if (a && !this.app.talking()) { const v = a.mid.clone(); v.y = Math.min(2.3, (a.y || 0) + a.h) + 0.35; v.project(this.cam); this.app.tag(v, a, a === this.near); } else this.app.tag(null);
  }
};
})(window.MA = window.MA || {});
