/* D&D Map Builder - 3D Explore: the hero (KayKit character), third-person controller, camera, interaction */
'use strict';
(function (MA) {
  const X = MA.X; const U = MA.util;

  X.HERO_SCALE = 0.98;
  X.HEROES = [
    { key: 'Knight', name: 'Fighter', model: 'Knight', desc: 'A sworn knight in plate with sword and shield. Hardy and steadfast.', attack: '1H_Melee_Attack_Chop', attack2: '1H_Melee_Attack_Slice_Horizontal', idle: 'Idle', color: '#c9a227' },
    { key: 'Barbarian', name: 'Barbarian', model: 'Barbarian', desc: 'A towering warrior of the wild north with a great axe. Runs further, hits harder.', attack: '2H_Melee_Attack_Slice', attack2: '2H_Melee_Attack_Spin', idle: 'Idle', color: '#b3412e', stamina: 1.3 },
    { key: 'Mage', name: 'Wizard', model: 'Mage', desc: 'A scholar of the arcane. Hurls fire bolts that light up the night.', attack: 'Spellcast_Shoot', attack2: 'Spellcast_Raise', idle: 'Idle', color: '#6a4ccf', spell: '#ff7a2a' },
    { key: 'Rogue', name: 'Rogue', model: 'Rogue', desc: 'Quick and quiet. Faster on foot and a nimble climber.', attack: 'Dualwield_Melee_Attack_Chop', attack2: '1H_Melee_Attack_Stab', idle: 'Idle', color: '#3f7a4a', speed: 1.12 },
    { key: 'Rogue_Hooded', name: 'Ranger', model: 'Rogue_Hooded', desc: 'A hooded wanderer of the wilds who strikes from afar with crossbow bolts.', attack: '1H_Ranged_Shoot', attack2: 'Throw', idle: 'Idle', color: '#5d6b3a', spell: '#d8f07a', arrow: true },
  ];

  class Player {
    constructor(E) {
      const THREE = E.THREE; this.E = E; this.THREE = THREE;
      this.pos = new THREE.Vector3(E.G.spawn.x, 0, E.G.spawn.z); this.pos.y = E.G.heightAt(this.pos.x, this.pos.z) + 0.1; this.vel = new THREE.Vector3(); this.yaw = E.G.spawn.yaw || 0; this.camYaw = this.yaw; this.camPitch = 0.28; this.camDist = 7.5; this.camDistS = 7.5; this.firstPerson = false;
      this.stamina = 1; this.staminaMax = 1; this.onGround = true; this.swimming = false; this.gliding = false; this.speed = 0; this.oneShot = null; this.radius = 0.42; this.colBuf = [];
      this.camPos = new THREE.Vector3().copy(this.pos).add(new THREE.Vector3(0, 4, -7));
    }
    async load(heroKey) {
      const THREE = this.THREE, E = this.E; const hero = X.HEROES.find((h) => h.key === heroKey) || X.HEROES[0]; this.hero = hero; this.staminaMax = hero.stamina || 1;
      if (this.model) { E.scene.remove(this.model); }
      const g = await X.parseGLB(THREE, hero.model); const m = g.scene; m.scale.setScalar(X.HERO_SCALE);
      m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; if (o.material) { const old = o.material; o.material = new THREE.MeshLambertMaterial({ map: old.map, color: old.color }); old.dispose(); } } });
      if (MA.Species && MA.Species.dress3D) { try { MA.Species.dress3D(THREE, m, MA.Species.heroLook()); } catch (e) { console.warn('species', e); } }
      this.model = m; (this.E.cave ? this.E.cave.scene : E.scene).add(m);
      this.mixer = new THREE.AnimationMixer(m); this.actions = {}; for (const clip of E.anims) this.actions[clip.name] = this.mixer.clipAction(clip);
      for (const k of ['Jump_Start', 'Jump_Land', hero.attack, hero.attack2, 'Dodge_Forward', 'Interact', 'Cheer', 'PickUp', 'Hit_A', 'Spellcast_Raise', 'Throw'].filter(Boolean)) { const a = this.actions[k]; if (a) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } }
      this.mixer.addEventListener('finished', (e) => { if (this.oneShot && e.action === this.actions[this.oneShot]) { this.oneShot = null; this.play(this.base || 'Idle', 0.25, true); } });
      this.current = null; this.play('Idle', 0);
      // glider (a canvas wing above the head while gliding)
      if (!this.glider) { const gg = new THREE.Group(); const wing = new THREE.Mesh(new THREE.ConeGeometry(2.4, 1.2, 4, 1, true), new THREE.MeshLambertMaterial({ color: '#c9a227', side: THREE.DoubleSide, emissive: '#3a2a08' })); wing.scale.set(1.3, 0.35, 0.7); wing.rotation.y = Math.PI / 4; gg.add(wing); const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.6), new THREE.MeshLambertMaterial({ color: '#4a3424' })); pole.position.y = -0.8; gg.add(pole); gg.visible = false; this.glider = gg; }
      (this.E.cave ? this.E.cave.scene : E.scene).add(this.glider);
    }
    play(name, fade = 0.2, force) {
      const a = this.actions[name]; if (!a) return; if (this.current === name && !force) return; const prev = this.current && this.actions[this.current];
      a.reset(); a.enabled = true; a.setEffectiveWeight(1); a.setEffectiveTimeScale(1); a.play(); if (prev && prev !== a) prev.crossFadeTo(a, fade, false); this.current = name;
    }
    shot(name, fade = 0.12) { if (!this.actions[name]) return false; this.oneShot = name; this.play(name, fade, true); return true; }
    teleport(x, z, yaw) { this.pos.set(x, this.groundAt(x, z) + 0.2, z); this.vel.set(0, 0, 0); if (yaw != null) { this.yaw = yaw; this.camYaw = yaw; } this.camPos.set(x - Math.sin(this.camYaw) * 7, this.pos.y + 4, z - Math.cos(this.camYaw) * 7); this.gliding = false; }
    groundAt(x, z, yHint) {
      const E = this.E; if (E.cave) return E.cave.groundAt(x, z); let g = E.G.heightAt(x, z); if (E.G.canalAt) { const C = E.G.canalAt(x, z, -0.35); if (C) g = Math.min(g, C.level - 0.8); } // wade through canals
      // bridges and docks are walkable
      for (const b of E.bridges) { const P = b.pts; if (x < P[0].x - 60 && x < P[P.length - 1].x - 60) continue; for (let i = 0; i < P.length - 1; i++) { const a = P[i], c = P[i + 1]; const dx = c.x - a.x, dz = c.z - a.z, l2 = dx * dx + dz * dz; if (!l2) continue; let t = ((x - a.x) * dx + (z - a.z) * dz) / l2; if (t < -0.2 || t > 1.2) continue; t = U.clamp(t, 0, 1); const d = Math.hypot(x - a.x - t * dx, z - a.z - t * dz); if (d < b.w / 2) { const y = a.y + (c.y - a.y) * t + 0.12; if (yHint === undefined || yHint > y - 1.6) g = Math.max(g, y); } } }
      this.colBuf.length = 0; E.colliders.query(x, z, 1, this.colBuf); for (const c of this.colBuf) if (c.platform && c.t === 'box') { const dx = x - c.x, dz = z - c.z; const lx = dx * c.c + dz * c.s, lz = -dx * c.s + dz * c.c; if (Math.abs(lx) < c.hw && Math.abs(lz) < c.hd && (yHint === undefined || yHint > c.deck - 1.6)) g = Math.max(g, c.deck); }
      return g;
    }
    collide() {
      const E = this.E, p = this.pos, R = this.radius; const list = this.colBuf; list.length = 0;
      if (E.cave) { E.cave.collide(p, R); return; }
      E.colliders.query(p.x, p.z, 3, list); E.veg.colliders(p.x, p.z, 3, list);
      for (const c of list) {
        if (c.platform) continue; if (p.y + 1.7 < c.bottom || p.y > c.top - 0.35) continue;
        if (c.t === 'circle' || c.rock !== undefined) { const dx = p.x - c.x, dz = p.z - c.z; const d = Math.hypot(dx, dz), m = c.r + R; if (d < m && d > 1e-4) { p.x = c.x + dx / d * m; p.z = c.z + dz / d * m; } }
        else if (c.t === 'box') { const dx = p.x - c.x, dz = p.z - c.z; let lx = dx * c.c + dz * c.s, lz = -dx * c.s + dz * c.c; const px = c.hw + R - Math.abs(lx), pz = c.hd + R - Math.abs(lz); if (px > 0 && pz > 0) { if (px < pz) lx = Math.sign(lx || 1) * (c.hw + R); else lz = Math.sign(lz || 1) * (c.hd + R); p.x = c.x + lx * c.c - lz * c.s; p.z = c.z + lx * c.s + lz * c.c; } }
        else if (c.t === 'seg') { const dx = c.bx - c.ax, dz = c.bz - c.az, l2 = dx * dx + dz * dz || 1e-9; let t = ((p.x - c.ax) * dx + (p.z - c.az) * dz) / l2; t = U.clamp(t, 0, 1); const qx = c.ax + t * dx, qz = c.az + t * dz; const ex = p.x - qx, ez = p.z - qz; const d = Math.hypot(ex, ez), m = c.r + R; if (d < m && d > 1e-4) { p.x = qx + ex / d * m; p.z = qz + ez / d * m; } }
      }
    }
    update(dt) {
      const E = this.E, G = E.G, k = E.keys, THREE = this.THREE; const p = this.pos; const hud = E.hud;
      // camera orbit
      const sens = 0.0024 * E.settings.sens; this.camYaw -= E.mouse.dx * sens; this.camPitch = U.clamp(this.camPitch + E.mouse.dy * sens * (E.settings.invertY ? -1 : 1), -1.25, 1.2); if (E.mouse.wheel) { this.camDist = U.clamp(this.camDist * (1 + E.mouse.wheel * 0.0012), 2.2, 22); }
      const locked = hud && hud.blocking(); const inp = locked ? {} : k;
      const fx = Math.sin(this.camYaw), fz = Math.cos(this.camYaw); let mx = 0, mz = 0;
      if (inp.KeyW || inp.ArrowUp) { mx += fx; mz += fz; } if (inp.KeyS || inp.ArrowDown) { mx -= fx; mz -= fz; } if (inp.KeyA || inp.ArrowLeft) { mx += fz; mz -= fx; } if (inp.KeyD || inp.ArrowRight) { mx -= fz; mz += fx; }
      const ml = Math.hypot(mx, mz); if (ml > 0) { mx /= ml; mz /= ml; }
      // fly / no-clip mode (G)
      if (!locked && E.pressed && E.pressed.KeyG) { E.pressed.KeyG = false; this.noclip = !this.noclip; this.vel.set(0, 0, 0); this.gliding = false; hud && hud.toast(this.noclip ? 'Fly mode on: W A S D to fly where you look, Space up, Ctrl down, Shift faster. Press G to land.' : 'Fly mode off.'); }
      if (this.noclip) {
        const ms = E.settings.moveSpeed || 1; const fast = inp.ShiftLeft || inp.ShiftRight; const sp = (fast ? 110 : 30) * ms; const cp = Math.cos(this.camPitch), fy = -Math.sin(this.camPitch);
        let vx = 0, vy = 0, vz = 0; if (inp.KeyW || inp.ArrowUp) { vx += fx * cp; vy += fy; vz += fz * cp; } if (inp.KeyS || inp.ArrowDown) { vx -= fx * cp; vy -= fy; vz -= fz * cp; } if (inp.KeyA || inp.ArrowLeft) { vx += fz; vz -= fx; } if (inp.KeyD || inp.ArrowRight) { vx -= fz; vz += fx; }
        if (inp.Space) vy += 1; if (inp.ControlLeft || inp.ControlRight || inp.KeyC) vy -= 1; const vl = Math.hypot(vx, vy, vz); if (vl > 0) { vx *= sp / vl; vy *= sp / vl; vz *= sp / vl; }
        const a = Math.min(1, dt * 6); this.vel.x += (vx - this.vel.x) * a; this.vel.y += (vy - this.vel.y) * a; this.vel.z += (vz - this.vel.z) * a; if (E.pressed) E.pressed.Space = false;
        p.x += this.vel.x * dt; p.y += this.vel.y * dt; p.z += this.vel.z * dt;
        if (!E.cave) { p.x = U.clamp(p.x, -2000, G.sizeX + 2000); p.z = U.clamp(p.z, -2000, G.sizeZ + 2000); p.y = U.clamp(p.y, Math.max(G.heightAt(p.x, p.z), G.waterAt(p.x, p.z)) + 0.3, 3000); }
        else { p.y = U.clamp(p.y, this.groundAt(p.x, p.z) + 0.2, E.cave.ceilAt ? E.cave.ceilAt(p.x, p.z) - 2 : p.y); }
        this.onGround = false; this.swimming = false; this.gliding = false; this.speed = Math.hypot(this.vel.x, this.vel.z);
        let d = this.camYaw - this.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; this.yaw += d * Math.min(1, dt * 8);
        if (!this.oneShot) this.play('Jump_Idle', 0.22); this.mixer.update(dt);
        this.model.position.copy(p); this.model.rotation.set(Math.min(0.6, this.speed * 0.01), this.yaw, 0); this.model.visible = !this.firstPerson; this.glider.visible = false;
        this.updateCamera(dt); return;
      }
      const ground = this.groundAt(p.x, p.z, p.y); const water = E.cave ? -1e4 : G.waterAt(p.x, p.z); const depth = water - ground;
      this.swimming = !this.gliding && depth > 1.35 && p.y < water - 0.6 && (this.swimming || p.y > water - 2.2); if (!this.swimming) this.diving = false; else if (hud && hud.hint) hud.hint('swim'); this.onRoad = !E.cave && (G.mask[G.sampleIndex(p.x, p.z)] & (G.M.ROAD | G.M.PLAZA)) > 0;
      const hero = this.hero; const spd = hero.speed || 1; const sprint = (inp.ShiftLeft || inp.ShiftRight) && ml > 0 && this.stamina > 0.02 && !this.exhausted; const walk = inp.ControlLeft || inp.AltLeft;
      let target = this.swimming ? (sprint ? 4.4 : 2.7) : walk ? 2.0 : sprint ? 9.5 * spd : 5.6 * spd; target *= E.settings.moveSpeed || 1; if (this.oneShot && this.onGround && this.oneShot !== 'Dodge_Forward') target *= 0.25;
      // stamina
      if ((sprint && !this.swimming && this.onGround) || (sprint && this.swimming)) this.stamina -= dt * 0.16 / this.staminaMax; else if (this.gliding) this.stamina -= dt * 0.06 / this.staminaMax; else if ((this.onGround || this.swimming) && !this.under) this.stamina += dt * (this.swimming ? 0.08 : 0.22);
      if (this.swimming && this.stamina <= 0) { target = 1.2; }
      // underwater: hold your breath (the stamina wheel)
      const under = this.diving && p.y + 1.6 < water; this.under = under; if (under) { this.stamina -= dt * 0.055 / this.staminaMax; if (this.stamina <= 0.01) { this.diving = false; this.vel.y = 4; hud && hud.toast('Out of breath! Swim up for air.'); } }
      this.stamina = U.clamp(this.stamina, 0, 1); if (this.stamina <= 0.01) this.exhausted = true; if (this.exhausted && this.stamina > 0.35) this.exhausted = false;
      // horizontal velocity
      const acc = this.onGround || this.swimming ? 14 : this.gliding ? 2.2 : 3;
      let tvx = mx * target, tvz = mz * target;
      if (this.gliding) { const gs = 11 * Math.sqrt(E.settings.moveSpeed || 1); const gfx = ml > 0 ? mx : Math.sin(this.yaw), gfz = ml > 0 ? mz : Math.cos(this.yaw); tvx = gfx * gs; tvz = gfz * gs; }
      this.vel.x += (tvx - this.vel.x) * Math.min(1, acc * dt); this.vel.z += (tvz - this.vel.z) * Math.min(1, acc * dt);
      // slopes: too steep to climb -> slide
      if (this.onGround && !E.cave) { const d = 1.2; const gx = (G.heightAt(p.x + d, p.z) - G.heightAt(p.x - d, p.z)) / (2 * d), gz = (G.heightAt(p.x, p.z + d) - G.heightAt(p.x, p.z - d)) / (2 * d); const sl = Math.hypot(gx, gz); const lim = hero.key === 'Rogue' ? 1.35 : 1.1;
        if (sl > lim && ground >= this.groundAt(p.x, p.z) - 0.01 && ground <= G.heightAt(p.x, p.z) + 0.05) { const up = (this.vel.x * gx + this.vel.z * gz) / sl; if (up > 0) { this.vel.x -= gx / sl * up; this.vel.z -= gz / sl * up; } this.vel.x -= gx / sl * 6 * dt * (sl - lim) * 4; this.vel.z -= gz / sl * 6 * dt * (sl - lim) * 4; this.sliding = true; } else this.sliding = false; }
      // jump / glide
      const jumpPressed = !locked && E.pressed && E.pressed.Space; if (E.pressed) E.pressed.Space = false;
      if (jumpPressed) {
        if (this.onGround && !this.swimming) { this.vel.y = 7.6; this.onGround = false; this.shot('Jump_Start', 0.08); this.jumped = true; }
        else if (this.swimming) { this.vel.y = 4.5; }
        else if (!this.onGround && this.stamina > 0.05 && !E.cave) { this.gliding = !this.gliding; if (this.gliding) { E.audio && E.audio.swish(); hud && hud.hint('glide'); } }
      }
      // vertical
      if (this.swimming) { const dive = !locked && (inp.KeyC || inp.ControlLeft || inp.ControlRight); if (dive && !this.diving && this.stamina > 0.15) { this.diving = true; hud && hud.hint && hud.hint('dive'); }
        if (this.diving) { let vy = 0; if (dive) vy -= 3.2; if (inp.Space) vy += 3.6; this.vel.y += (vy - this.vel.y) * Math.min(1, dt * 4); if (!dive && p.y > water - 1.25) this.diving = false; }
        else { const ty = water - 1.05; this.vel.y += (ty - p.y) * 6 * dt - this.vel.y * 3 * dt; }
        this.gliding = false; }
      else if (this.gliding) { this.vel.y = Math.max(this.vel.y - 9 * dt, -2.4); if (this.stamina <= 0) this.gliding = false; }
      else this.vel.y -= 24 * dt;
      p.x += this.vel.x * dt; p.z += this.vel.z * dt; p.y += this.vel.y * dt;
      this.collide();
      const g2 = this.groundAt(p.x, p.z, p.y);
      if (p.y <= g2 && !this.swimming) { if (!this.onGround) { if (this.vel.y < -14 && !E.cave) { hud && hud.toast('Oof! That was a long fall.'); this.shot('Hit_A'); } else if (this.jumped || this.vel.y < -6) this.shot('Jump_Land', 0.05); } p.y = g2; this.vel.y = Math.max(0, this.vel.y); this.onGround = true; this.gliding = false; this.jumped = false; }
      else if (!this.swimming) { if (p.y > g2 + 0.35 || this.vel.y > 0.1) this.onGround = false; else if (this.vel.y <= 0) { p.y = g2; this.onGround = true; } }
      if (this.swimming) { this.onGround = false; if (p.y < g2 + 0.3) { p.y = g2 + 0.3; this.vel.y = Math.max(0, this.vel.y); } }
      // world bounds
      if (!E.cave) { p.x = U.clamp(p.x, -300, G.sizeX + 300); p.z = U.clamp(p.z, -300, G.sizeZ + 300); }
      // actions
      if (!locked && E.pressed) {
        if (E.pressed.attack) { E.pressed.attack = false; this.attack(); }
        if (E.pressed.KeyQ) { E.pressed.KeyQ = false; if (this.onGround && this.stamina > 0.1) { this.shot('Dodge_Forward', 0.05); const d = ml > 0 ? [mx, mz] : [Math.sin(this.yaw), Math.cos(this.yaw)]; this.vel.x = d[0] * 13; this.vel.z = d[1] * 13; this.stamina -= 0.12; } }
        if (E.pressed.Digit1) { E.pressed.Digit1 = false; this.shot('Cheer'); }
        if (E.pressed.Digit2) { E.pressed.Digit2 = false; this.base = this.base === 'Sit_Floor_Idle' ? null : 'Sit_Floor_Idle'; }
        if (E.pressed.Digit3) { E.pressed.Digit3 = false; this.shot('Interact'); }
        if (E.pressed.KeyV) { E.pressed.KeyV = false; this.firstPerson = !this.firstPerson; }
      }
      // facing + speed
      const hs = Math.hypot(this.vel.x, this.vel.z); this.speed = hs; if (hs > 0.4 && !(this.oneShot && this.oneShot.includes('Attack'))) { const ty = Math.atan2(this.vel.x, this.vel.z); let d = ty - this.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; this.yaw += d * Math.min(1, dt * 12); if (this.base === 'Sit_Floor_Idle') this.base = null; }
      else if (this.oneShot && (this.oneShot.includes('Attack') || this.oneShot.includes('Spell') || this.oneShot.includes('Shoot') || this.oneShot === 'Throw')) { let d = this.camYaw - this.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; this.yaw += d * Math.min(1, dt * 14); }
      // animation state
      let st; if (this.swimming) st = hs > 0.5 ? 'Running_B' : 'Jump_Idle'; else if (this.gliding) st = 'Jump_Idle'; else if (!this.onGround && p.y > g2 + 0.6) st = 'Jump_Idle'; else if (hs > 7) st = 'Running_A'; else if (hs > 3.2) st = 'Running_B'; else if (hs > 0.5) st = 'Walking_A'; else st = this.base || 'Idle';
      if (!this.oneShot) { this.play(st, 0.22); } this.base0 = st;
      if (this.current && this.actions[this.current]) { const a = this.actions[this.current]; a.timeScale = this.current === 'Walking_A' ? U.clamp(hs / 2.4, 0.6, 1.5) : this.current === 'Running_B' && this.swimming ? 0.55 : this.current === 'Running_B' ? U.clamp(hs / 5.4, 0.7, 1.3) : this.current === 'Running_A' ? U.clamp(hs / 8.5, 0.8, 1.3) : 1; }
      this.mixer.update(dt);
      // model transform
      this.model.position.copy(p); if (this.swimming && !this.diving) this.model.position.y = water - 1.05; this.model.rotation.set(this.gliding ? 0.5 : this.swimming && hs > 0.5 ? (this.diving ? 1.1 - U.clamp(this.vel.y, -3, 3) * 0.15 : 0.9) : 0, this.yaw, 0);
      this.model.visible = !this.firstPerson && !(E.cave && E.cave.isRoom && (this.camNow || 9) < 1.4);
      this.glider.visible = this.gliding; if (this.gliding) { this.glider.position.set(p.x, p.y + 3.1 * X.HERO_SCALE / 0.74, p.z); this.glider.rotation.set(0, this.yaw, Math.sin(E.time * 2) * 0.05); }
      this.updateCamera(dt);
    }
    attack() {
      const h = this.hero, E = this.E; if (this.oneShot && this.oneShot !== 'Jump_Land') return; const alt = Math.random() < 0.35 && h.attack2 && !h.spell; this.shot(alt ? h.attack2 : h.attack, 0.08); E.audio && E.audio.swish();
      if (h.spell) { setTimeout(() => { if (this.E.disposed) return; const dir = new this.THREE.Vector3(Math.sin(this.camYaw) * Math.cos(this.camPitch * 0.6 - 0.12), Math.sin(-this.camPitch * 0.6 + 0.12) + 0.05, Math.cos(this.camYaw) * Math.cos(this.camPitch * 0.6 - 0.12)); const from = this.pos.clone().add(new this.THREE.Vector3(Math.sin(this.yaw) * 0.8, 1.5, Math.cos(this.yaw) * 0.8)); this.E.fx.spell(from, dir, h.spell); }, h.arrow ? 250 : 450); }
    }
    updateCamera(dt) {
      const E = this.E, G = E.G, THREE = this.THREE; const cam = E.camera; const p = this.pos;
      const head = new THREE.Vector3(p.x, (this.swimming && !this.diving ? E.G.waterAt(p.x, p.z) - 1.05 : p.y) + 1.65 * X.HERO_SCALE / 0.74, p.z);
      if (this.firstPerson) { const yaw = this.camYaw, pit = this.camPitch; cam.position.set(head.x + Math.sin(yaw) * 0.25, head.y + 0.1, head.z + Math.cos(yaw) * 0.25); cam.lookAt(cam.position.x + Math.sin(yaw) * Math.cos(pit), cam.position.y - Math.sin(pit), cam.position.z + Math.cos(yaw) * Math.cos(pit)); this.camPos.copy(cam.position); return; }
      let dist = this.camDist * (this.gliding ? 1.35 : 1); const yaw = this.camYaw, pit = this.camPitch;
      const dir = new THREE.Vector3(-Math.sin(yaw) * Math.cos(pit), Math.sin(pit), -Math.cos(yaw) * Math.cos(pit));
      // keep the camera above ground and out of hills between it and the hero
      if (!E.cave) { for (let i = 1; i <= 10; i++) { const t = i / 10 * dist; const q = head.clone().addScaledVector(dir, t); if (G.heightAt(q.x, q.z) + 0.35 > q.y) { dist = Math.max(1.2, t - 0.6); break; } } }
      else dist = E.cave.clampCam(head, dir, dist); this.camNow = dist;
      this.camDistS += (dist - this.camDistS) * Math.min(1, dt * (dist < this.camDistS ? 18 : 4));
      const want = head.clone().addScaledVector(dir, this.camDistS); if (!E.cave) want.y = Math.max(want.y, G.heightAt(want.x, want.z) + 0.4);
      this.camPos.lerp(want, Math.min(1, dt * 14)); cam.position.copy(this.camPos); cam.lookAt(head.x, head.y + 0.15, head.z);
    }
  }
  X.Player = Player;
})(window.MA = window.MA || {});
