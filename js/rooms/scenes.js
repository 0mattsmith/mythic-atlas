/* D&D Map Builder - interiors you explore, clicking through: still, eye-level scenes with the camera set low in a corner.
   Doors, passages, people and objects are the controls. */
'use strict';
(function (MA) {
  const RM = MA.RM = MA.RM || {}, THREE = window.THREE;
RM.Scenes = class {
  constructor(app) { this.app = app; this.cam = new THREE.PerspectiveCamera(62, 1, 0.05, 60); this.ray = new THREE.Raycaster(); this.m = { x: 0, y: 0 }; this.zoom = 0; this.seen = new Set(); this.S = null; }
  // via: the floor you came from; at: a spot to start from (switching over from walking)
  enter(floor = 0, via, at) {
    this.leave(); const { place } = this.app; this.floor = floor; const S = this.S = RM.Build.make(place, floor, false); this.cave = place.type === 'cave'; S.hit.updateMatrixWorld(true);
    if (this.cave) { this.passages(); const g = S.ghostAt, from = g && place.links.map((l) => (l.a === g.id ? l.b : l.b === g.id ? l.a : null)).filter(Boolean)[0]; if (from && !this.seen.has(place.id)) { const n = S.nodes[from], d = Math.hypot(n.x - g.x, n.y - g.y) || 1; this.haunt = from; this.ghost = S.person({ model: 'Rogue_Hooded', face: Math.atan2(n.x - g.x, n.y - g.y) }, g.x + (n.x - g.x) / d * 0.4, g.y + (n.y - g.y) / d * 0.4); }
      let id = place.start.id; if (at) id = place.nodes.slice().sort((p, q) => Math.hypot(p.x - at.x, p.y - at.z) - Math.hypot(q.x - at.x, q.y - at.z))[0].id; const on = at ? null : place.links.map((l) => (l.a === id ? l.b : l.b === id ? l.a : null)).filter(Boolean).map((q) => S.nodes[q]).sort((a, b) => b.r - a.r)[0]; this.go(id, on); }
    else { let room, near; if (at) { room = S.roomAt(at.x, at.z); near = at; } else if (via != null) { near = S.acts.find((a) => a.kind === 'stairs' && a.to === via); if (near) room = S.roomAt(near.fx, near.fz); } if (!room) { near = S.start; room = S.roomAt(near.x, near.z); } this.goRoom(room, near); }
    this.hand = new THREE.PointLight('#ffbf7d', 5, this.cave ? 24 : 9, this.cave ? 1.1 : 1.3); S.scene.add(this.hand);
  }
  where() { return { floor: this.floor, x: this.eye.x, z: this.eye.z }; }
  leave() { if (this.S) this.S.dispose(); this.S = null; this.ghost = null; }
  size(w, h) { this.cam.aspect = w / h; this.cam.fov = w < h ? 78 : 60; this.cam.updateProjectionMatrix(); }
  // how crowded is the picture from here? people and tall things right in front of the lens count against it
  crowd(x, z, tx, tz) { const a = Math.atan2(tx - x, tz - z); let c = 0; for (const q of this.S.acts) { if (q.kind !== 'person') continue; const d = Math.hypot(q.x - x, q.z - z), e = Math.abs(Math.atan2(Math.sin(Math.atan2(q.x - x, q.z - z) - a), Math.cos(Math.atan2(q.x - x, q.z - z) - a))); if (d < 3.4 && e < 1.05) c += (3.6 - d) * 2; } for (const q of this.S.cols) { const r = Math.min(q.hw, 1) + Math.min(q.hd, 1), d = Math.hypot(q.x - x, q.z - z) - r / 2, e = Math.abs(Math.atan2(Math.sin(Math.atan2(q.x - x, q.z - z) - a), Math.cos(Math.atan2(q.x - x, q.z - z) - a))); if (d < 1.9 && e < 0.8) c += 1.9 - d; } return c; }
  // buildings: a view from each corner of the room, across to the opposite one
  goRoom(room, near) {
    const S = this.S; this.room = room; const cx = (room.wx0 + room.wx1) / 2, cz = (room.wz0 + room.wz1) / 2, i = 0.55; this.views = [];
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const tx = cx - sx * Math.min(3, (room.wx1 - room.wx0) * 0.2), tz = cz - sz * Math.min(3, (room.wz1 - room.wz0) * 0.2); let best = null; for (let u = 0; u < 5; u++) for (let v = 0; v < 5; v++) { const x = (sx < 0 ? room.wx0 + i : room.wx1 - i) - sx * u * 0.8, z = (sz < 0 ? room.wz0 + i : room.wz1 - i) - sz * v * 0.8; if ((x - cx) * sx < 0.3 || (z - cz) * sz < 0.3 || S.roomAt(x, z) !== room || !S.free(x, z, 0.4)) continue; const c = this.crowd(x, z, tx, tz) + (u + v) * 0.12; if (!best || c < best.c) best = { x, z, c }; } if (best) this.views.push({ p: new THREE.Vector3(best.x, 1.72, best.z), t: new THREE.Vector3(tx, 1.0, tz), c: best.c }); }
    if (!this.views.length) { let b = null; for (let z = room.wz0 + 0.4; z < room.wz1; z += 0.4) for (let x = room.wx0 + 0.4; x < room.wx1; x += 0.4) { if (S.roomAt(x, z) !== room || !S.free(x, z, 0.3)) continue; const d = Math.hypot(x - cx, z - cz); if (!b || d > b.d) b = { x, z, d }; } b = b || { x: cx, z: cz }; const o = Math.hypot(b.x - cx, b.z - cz) < 0.3 ? 1 : 0; for (const [a, c] of [[0, 0], [1.4, 0], [-1.4, 0]]) this.views.push({ p: new THREE.Vector3(b.x, 1.6, b.z), t: new THREE.Vector3(cx + a, 1, cz - o + c) }); } this.fill(room); let b = 0, bd = 1e9; if (near) this.views.forEach((v, k) => { const d = Math.hypot(v.p.x - near.x, v.p.z - near.z) + (v.c || 0) * 1.5 + (v.aux ? 50 : 0); if (d < bd) { bd = d; b = k; } }); this.set(b); this.app.arrive(room);
  }
  // anything the corner views do not show gets a view of its own, so nothing in a room can be missed
  fill(room) {
    const S = this.S, mine = S.acts.filter((a) => (a.kind === 'door' || a.kind === 'exit' ? a.A === room || a.C === room : S.roomAt(a.x, a.z) === room)), c = this.cam, seen = (v, a) => { c.position.copy(v.p); c.lookAt(v.t); c.updateMatrixWorld(); const q = a.mid.clone().project(c); return q.z < 1 && Math.abs(q.x) < 0.82 && Math.abs(q.y) < 0.8 && a.mid.distanceTo(v.p) < 17; };
    for (const a of mine) { if (this.views.length > 9 && a.kind !== 'door' && a.kind !== 'exit' && a.kind !== 'stairs') continue; if (this.views.some((v) => seen(v, a))) continue; let b = null; for (const any of [false, true]) if (!b) for (let d = any ? 1 : 2; d < 7; d += any ? 0.4 : 0.8) for (let k = 0; k < 16; k++) { const t = k / 16 * 6.283, x = a.x + Math.cos(t) * d, z = a.z + Math.sin(t) * d; if (S.roomAt(x, z) !== room || (!any && !S.free(x, z, 0.35))) continue; const s = this.crowd(x, z, a.x, a.z) + Math.abs(d - 4) * 0.3; if (!b || s < b.s) b = { x, z, s }; } if (b) this.views.push({ p: new THREE.Vector3(b.x, 1.65, b.z), t: new THREE.Vector3(a.x, 1.05, a.z), aux: true }); }
    const cx = (room.wx0 + room.wx1) / 2, cz = (room.wz0 + room.wz1) / 2; this.views.sort((p, q) => Math.atan2(p.p.x - cx, p.p.z - cz) - Math.atan2(q.p.x - cx, q.p.z - cz));
  }
  // caves: a view down every way out of the chamber
  passages() { const S = this.S; for (const s of S.seg) for (const [a, b, q] of [[s.a, s.b, 0], [s.b, s.a, 1]]) { const A = S.nodes[a], pts = q ? s.pts.slice().reverse() : s.pts; let p = pts[pts.length - 1]; for (const c of pts) if (Math.hypot(c[0] - A.x, c[1] - A.y) > A.r + 0.5) { p = c; break; } S.act({ x: p[0], z: p[1], y: 0, w: 1.9, d: 1.9, h: 2.3, kind: 'way', node: a, to: b, name: 'Towards: ' + S.nodes[b].name }); } S.hit.updateMatrixWorld(true); }
  go(id, look) {
    const S = this.S, n = S.nodes[id]; const ways = S.acts.filter((a) => a.kind === 'way' && a.node === id); this.room = n; this.views = []; const dirs = ways.map((w) => Math.atan2(w.x - n.x, w.z - n.y)); const out = S.acts.find((a) => a.kind === 'exit' && Math.hypot(a.x - n.x, a.z - n.y) < n.r + 1.5); if (out && Math.hypot(out.x - n.x, out.z - n.y) > 0.4) dirs.push(Math.atan2(out.x - n.x, out.z - n.y)); else if (dirs.length < 2) dirs.push((dirs[0] || 0) + Math.PI);
    for (const a of dirs.sort((p, q) => p - q)) { const dx = Math.sin(a), dz = Math.cos(a); let p = { x: n.x, z: n.y, c: 9 }; for (let q = 0; q < n.r; q += 0.35) for (const o of [0, -0.7, 0.7, -1.4, 1.4]) { const x = n.x - dx * q + dz * o, z = n.y - dz * q - dx * o; if (S.sdf(x, z) > -0.65 || !S.free(x, z, 0.4)) continue; const c = this.crowd(x, z, n.x + dx * n.r, n.y + dz * n.r) * 1.5 + (n.r - q) * 0.3 + Math.abs(o) * 0.1; if (c < p.c) p = { x, z, c }; } this.views.push({ p: new THREE.Vector3(p.x, 1.6, p.z), t: new THREE.Vector3(n.x + dx * (n.r + 1), 1.15, n.y + dz * (n.r + 1)), a }); }
    let b = 0, bd = 9; const a = look ? Math.atan2(look.x - n.x, look.y - n.y) : 0; this.views.forEach((v, k) => { const d = Math.abs(Math.atan2(Math.sin(v.a - a), Math.cos(v.a - a))); if (d < bd) { bd = d; b = k; } }); this.set(b); this.app.arrive(n);
    if (this.ghost) { if (id === this.haunt) this.seen.add(this.app.place.id); else if (this.seen.has(this.app.place.id)) this.ghost.m.visible = false; }
  }
  set(i) { this.i = (i + this.views.length) % this.views.length; const v = this.views[this.i]; this.eye = v.p.clone(); this.look = v.t.clone(); this.to = null; this.close = null; this.zoom = 0; this.roll = ((this.i * 7 + 3) % 5 - 2) * 0.008; this.app.canTurn(this.views.length > 1); }
  turn(d) { if (this.app.busy) return; this.app.hush(); this.app.fade(() => this.set(this.i + d), 'turn', 0.16); }
  back() { this.app.hush(); if (this.close) { const v = this.views[this.i]; this.to = { p: v.p.clone(), t: v.t.clone() }; this.close = null; this.app.closer(false); } }
  ndc(x, y) { this.ray.setFromCamera({ x, y }, this.cam); const S = this.S, r = this.room; const list = this.ray.intersectObjects(S.hit.children, false).filter((h) => { const a = h.object.userData.act; if (h.distance < 0.5) return false; if (a.kind === 'way') return a.node === r.id; if (this.cave) return S.roomAt(a.x, a.z) === r || h.distance < 7; if (a.kind === 'door' || a.kind === 'exit') return a.A === r || a.C === r; return S.roomAt(a.x, a.z) === r; }); list.sort((p, q) => p.distance - q.distance); const h = list[0]; return h ? h.object.userData.act : null; }
  hover(x, y) { this.m = { x, y }; const a = this.close ? null : this.ndc(x, y); this.over = a; return a ? (a.kind === 'look' || a.kind === 'person' ? 'zoom-in' : 'pointer') : this.close ? 'zoom-out' : 'default'; }
  click(x, y) {
    if (this.close) { const c = this.close; if (this.app.more(c)) return; this.back(); return; } const a = this.ndc(x, y); if (!a) { this.app.hush(); return; } this.take(a);
  }
  // do whatever clicking this thing does. The markers over the ways out come here too, so nothing standing in front can block a way
  take(a) {
    if (this.app.busy) return; this.app.hush(); this.over = null;
    if (a.kind === 'way') { const from = this.room; if (a.crack) this.app.sound.creak(); this.app.fade(() => { const n = this.S.nodes[a.to]; this.go(a.to, { x: n.x * 2 - from.x, y: n.y * 2 - from.y }); }, 'steps', 0.5); this.lean(a, 0.35); }
    else if (a.kind === 'door') { const to = a.A === this.room ? a.C : a.A; a.leaf.open = true; this.app.sound.creak(); this.lean(a, 0.55); this.app.fade(() => { a.leaf.open = false; a.leaf.a = 0; this.goRoom(to, a); }, 'steps', 0.75); }
    else if (a.kind === 'stairs') { const f = this.floor; this.lean(a, 0.4); this.app.fade(() => this.enter(a.to, f), 'steps', 0.6); }
    else { const m = a.mid.clone(), d = this.eye.clone().sub(m); d.y = 0; const L = d.length() || 1; d.multiplyScalar(1 / L); const person = a.kind === 'person', q = Math.min(L * 0.85, person ? 2.35 : 0.95 + Math.max(a.w, a.d) * 0.55 + a.h * 0.25); if (person) { m.y = 1.3; a.p.turn = Math.atan2(this.eye.x - a.x, this.eye.z - a.z); a.p.m.rotation.y = a.p.turn; } this.to = { p: new THREE.Vector3(m.x + d.x * q, person ? 1.5 : Math.max(1.05, m.y + 0.55), m.z + d.z * q), t: m }; this.close = a; if (a.kind !== 'exit') this.app.closer(true); this.app.act(a); }
  }
  lean(a, k) { const m = a.mid.clone(); m.y = 1.3; this.to = { p: this.eye.clone().lerp(m, k), t: m }; }
  key(k, down) { if (!down) return; if (k === 'arrowleft' || k === 'a') this.turn(-1); else if (k === 'arrowright' || k === 'd') this.turn(1); else if (k === 'escape' || k === 'arrowdown' || k === 's') this.back(); }
  wheel() {}
  // the ways out of this room that are in the picture, with where they are on screen
  ways() {
    const r = this.room, out = []; if (!r || this.close || this.app.busy) return out;
    for (const a of this.S.acts) { const mine = a.kind === 'way' ? a.node === r.id : a.kind === 'door' || a.kind === 'exit' ? (this.cave ? this.S.roomAt(a.x, a.z) === r : a.A === r || a.C === r) : a.kind === 'stairs' && this.S.roomAt(a.x, a.z) === r; if (!mine) continue; const v = new THREE.Vector3(a.x, 1.15, a.z).project(this.cam); if (v.z < 1 && Math.abs(v.x) < 1.06 && Math.abs(v.y) < 1.06) out.push({ a, x: v.x, y: v.y, name: this.label(a) }); } return out;
  }
  label(a) { return a.kind === 'door' ? (a.A === this.room ? a.C : a.A).name : a.name; }
  tick(t, dt) {
    const S = this.S, c = this.cam; if (this.to) { const e = Math.min(1, dt * 3.2); this.eye.lerp(this.to.p, e); this.look.lerp(this.to.t, e); }
    c.position.copy(this.eye); c.position.y += Math.sin(t * 1.1) * 0.012; c.lookAt(this.look); c.rotateY(-this.m.x * 0.13); c.rotateX(this.m.y * 0.07 + Math.sin(t * 0.7) * 0.003); c.rotateZ(this.roll); c.updateMatrixWorld();
    this.hand.position.copy(this.eye); this.hand.position.y += 0.35; this.hand.intensity = (this.cave ? 22 : 4.5) * (0.9 + 0.07 * Math.sin(t * 7.3) + 0.05 * Math.sin(t * 19)); const f = this.eye.clone().lerp(this.look, 0.45); S.tick(t, dt, f.x, f.z);
    const a = this.over; if (a && !this.close && !this.app.busy) { const v = a.mid.clone(); v.project(c); if (v.z < 1) { const nm = a.kind === 'door' ? { ...a, name: this.label(a) } : a; this.app.tag(v, nm, false); } } else this.app.tag(null);
  }
};
})(window.MA = window.MA || {});
