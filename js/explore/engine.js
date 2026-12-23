/* D&D Map Builder - 3D Explore: engine (renderer, sky, day/night, lights, particles, quality, main loop) */
'use strict';
(function (MA) {
  const X = MA.X; const U = MA.util;

  X.QUALITY = {
    low: { name: 'Low', pixelRatio: 0.75, shadows: false, shadowSize: 1024, treeDist: 650, treeHi: 110, grass: 0, terrainLod: 0.75, townDist: 700, far: 4200, antialias: false, lights: 3, particles: 0.5 },
    medium: { name: 'Medium', pixelRatio: 1, shadows: true, shadowSize: 2048, treeDist: 1000, treeHi: 150, grass: 150, terrainLod: 1, townDist: 1100, far: 6000, antialias: true, lights: 5, particles: 1 },
    high: { name: 'High', pixelRatio: 1.25, shadows: true, shadowSize: 2048, treeDist: 1500, treeHi: 210, grass: 220, terrainLod: 1.35, townDist: 1600, far: 8000, antialias: true, lights: 8, particles: 1 },
    ultra: { name: 'Ultra', pixelRatio: 1.5, shadows: true, shadowSize: 4096, treeDist: 2100, treeHi: 280, grass: 300, terrainLod: 1.8, townDist: 2200, far: 10000, antialias: true, lights: 10, particles: 1.4 },
  };

  const b64 = (s) => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; };
  X.parseGLB = (THREE, key) => new Promise((res, rej) => new THREE.GLTFLoader().parse(b64(X.ASSETS[key]), '', res, rej));

  // sky colour keyframes by sun elevation (degrees)
  const SKY = [
    [-18, '#1a2546', '#0c1430', '#1c2748', 0.0], [-6, '#2a3058', '#1c2448', '#323a62', 0.05], [0, '#f08a4b', '#6d6f9a', '#d9875a', 0.35], [6, '#f6c08a', '#7aa6d6', '#e8b48a', 0.7], [20, '#b9d6f0', '#5d97d6', '#c4dcef', 1.0], [60, '#a8cdf0', '#4a86c7', '#b4d4ee', 1.0],
  ];
  function skyAt(elev, THREE) { let a = SKY[0], b = SKY[SKY.length - 1]; for (let i = 0; i < SKY.length - 1; i++) if (elev >= SKY[i][0] && elev <= SKY[i + 1][0]) { a = SKY[i]; b = SKY[i + 1]; break; } if (elev < SKY[0][0]) b = a; const t = b === a ? 0 : (elev - a[0]) / (b[0] - a[0]); const c = (k) => new THREE.Color(a[k]).lerp(new THREE.Color(b[k]), t); return { horizon: c(1), zenith: c(2), fog: c(3), light: a[4] + (b[4] - a[4]) * t }; }

  class Engine {
    constructor(host, world, opts) {
      this.host = host; this.world = world; this.opts = opts || {}; this.THREE = window.THREE; this.dm = this.opts.dm !== false;
      const saved = (() => { try { return JSON.parse(localStorage.getItem('ma:explore:settings') || '{}'); } catch (e) { return {}; } })();
      this.settings = Object.assign({ quality: 'medium', sens: 1, invertY: false, fov: 62, showFps: false, dayLength: 24, volume: 0.6, autoQuality: true, moveSpeed: 1, buildPack: 'classic', caveStyle: 'dungeon' }, saved);
      this.quality = Object.assign({}, X.QUALITY[this.settings.quality] || X.QUALITY.medium);
      this.uTime = { value: 0 }; this.time = 0; this.tod = 9.5; this.paused = false; this.disposed = false;
      this.keys = {}; this.mouse = { dx: 0, dy: 0, wheel: 0, buttons: 0 }; this.listeners = [];
    }
    saveSettings() { try { localStorage.setItem('ma:explore:settings', JSON.stringify(this.settings)); } catch (e) { /* ignore */ } }
    on(target, ev, fn, opt) { target.addEventListener(ev, fn, opt); this.listeners.push([target, ev, fn, opt]); }
    async init(progress) {
      const THREE = this.THREE; progress = progress || (() => {});
      progress(0.01, 'Waking the world');
      // renderer
      const r = this.renderer = new THREE.WebGLRenderer({ antialias: this.quality.antialias, powerPreference: 'high-performance' });
      r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2) * this.quality.pixelRatio); r.setSize(this.host.clientWidth, this.host.clientHeight);
      r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
      r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = true;
      this.canvas = r.domElement; this.canvas.className = 'x-canvas'; this.host.prepend(this.canvas);
      this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(this.settings.fov, this.host.clientWidth / this.host.clientHeight, 0.25, this.quality.far);
      this.scene.fog = new THREE.Fog('#b4d4ee', 200, this.quality.far * 0.92);
      this.detailTex = X.makeDetailTexture(THREE);
      // assets
      progress(0.03, 'Unpacking models');
      const [kit, anims] = await Promise.all([X.parseGLB(THREE, 'kit'), X.parseGLB(THREE, 'anims')]);
      this.kit = {}; for (const c of kit.scene.children) this.kit[c.name] = c; this.anims = anims.animations;
      this.village = null; if (this.settings.buildPack === 'village' && X.ASSETS.village && X.Village) { try { this.village = new X.Village(this, await X.parseGLB(THREE, 'village')); } catch (e) { console.warn('Medieval Village pack failed to load', e); } }
      let atlas = null; kit.scene.traverse((m) => { if (m.isMesh && m.material && m.material.map && !atlas) atlas = m.material.map; });
      this.mats = {
        vcol: new THREE.MeshLambertMaterial({ vertexColors: true }),
        glow: new THREE.MeshLambertMaterial({ vertexColors: true, color: '#3a4250', emissive: '#ffb347', emissiveIntensity: 0 }),
        glowAlways: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
        kit: new THREE.MeshLambertMaterial({ map: atlas }),
      };
      // world data
      this.G = await X.buildWorld(this.world, { cell: this.opts.cell || 32 }, (p, m) => progress(0.05 + p * 0.6, m));
      progress(0.68, 'Shaping the land');
      this.colliders = new X.Colliders();
      this.setupSky(); this.setupLights();
      this.camera.position.set(this.G.spawn.x, this.G.heightAt(this.G.spawn.x, this.G.spawn.z) + 5, this.G.spawn.z + 8);
      this.terrain = new X.Terrain(this); await this.tick();
      progress(0.74, 'Pouring rivers and seas'); this.water = X.buildWater(this); await this.tick();
      progress(0.78, 'Laying roads'); this.roads = X.buildRoads(this); await this.tick();
      progress(0.8, 'Planting forests'); this.veg = new X.Vegetation(this); if (MA.Water && MA.Water.rocks3D) MA.Water.rocks3D(this); await this.tick();
      progress(0.84, 'Raising towns and castles'); this.towns = new X.Towns(this); await this.tick();
      progress(0.9, 'Growing grass'); this.grass = new X.Grass(this); this.fx = new X.Particles(this); this.aqua = X.Aquatic ? new X.Aquatic(this) : null; await this.tick();
      this.setupLightPool(); this.setupClouds();
      progress(0.94, 'Summoning your hero');
      this.player = new X.Player(this); await this.player.load(this.opts.hero || 'Knight');
      this.audio = new X.Audio(this);
      this.on(window, 'resize', () => this.resize()); this.resize();
      progress(1, 'Ready');
    }
    tick() { return new Promise((r) => setTimeout(r, 0)); }
    resize() { if (!this.renderer) return; const w = this.host.clientWidth, h = this.host.clientHeight; this.renderer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
    setQuality(key) {
      const THREE = this.THREE; this.settings.quality = key; this.saveSettings(); const q = this.quality = Object.assign({}, X.QUALITY[key] || X.QUALITY.medium);
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2) * q.pixelRatio); this.resize(); this.camera.far = q.far; this.camera.updateProjectionMatrix(); this.scene.fog.far = q.far * 0.92;
      this.sun.castShadow = q.shadows; if (this.sun.shadow.mapSize.x !== q.shadowSize) { this.sun.shadow.mapSize.set(q.shadowSize, q.shadowSize); if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; } }
      this.grass.setDensity(q.grass); for (const c of this.terrain.chunks) c.lod = 0; this.terrain.update(this.camera.position, false); this.veg.update(this.player.pos, true);
      this.lightPoolSize = q.lights; this.pool.forEach((l, i) => { l.visible = i < q.lights; });
      void THREE;
    }
    setupSky() {
      const THREE = this.THREE; const sky = this.sky = new THREE.Sky(); sky.scale.setScalar(45000); this.scene.add(sky); const u = sky.material.uniforms;
      // moonlit night tint: the physical sky alone goes pitch black after sunset
      u.uNight = { value: 0 }; u.uNightZen = { value: new THREE.Color('#0b1430') }; u.uNightHor = { value: new THREE.Color('#24345e') };
      sky.material.fragmentShader = 'uniform float uNight; uniform vec3 uNightZen, uNightHor;\n' + sky.material.fragmentShader.replace('gl_FragColor = vec4( texColor, 1.0 );', 'vec3 nd = normalize( vWorldPosition - cameraPosition ); vec3 nc = mix(uNightHor, uNightZen, smoothstep(-0.05, 0.6, nd.y)); texColor = max(texColor, nc * uNight); gl_FragColor = vec4( texColor, 1.0 );'); u.turbidity.value = 4; u.rayleigh.value = 1.4; u.mieCoefficient.value = 0.005; u.mieDirectionalG.value = 0.82;
      // stars
      const n = 1800, pos = new Float32Array(n * 3), r = U.rng(42); for (let i = 0; i < n; i++) { const th = r() * Math.PI * 2, ph = Math.acos(r() * 0.95); const R = 30000; pos[i * 3] = Math.sin(ph) * Math.cos(th) * R; pos[i * 3 + 1] = Math.cos(ph) * R; pos[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * R; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); this.stars = new THREE.Points(g, new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, color: '#e8eeff', transparent: true, opacity: 0, fog: false, depthWrite: false })); this.scene.add(this.stars);
      // moon
      this.moon = new THREE.Mesh(new THREE.SphereGeometry(500, 16, 12), new THREE.MeshBasicMaterial({ color: '#f4f1e6', fog: false })); this.scene.add(this.moon);
    }
    setupLights() {
      const THREE = this.THREE; const q = this.quality;
      this.hemi = new THREE.HemisphereLight('#bcd8f5', '#5a5030', 0.9); this.scene.add(this.hemi);
      const s = this.sun = new THREE.DirectionalLight('#fff3dd', 2.6); s.castShadow = q.shadows; s.shadow.mapSize.set(q.shadowSize, q.shadowSize); const c = s.shadow.camera; c.left = -95; c.right = 95; c.top = 95; c.bottom = -95; c.near = 10; c.far = 900; s.shadow.bias = -0.0004; s.shadow.normalBias = 0.6; this.scene.add(s); this.scene.add(s.target);
      this.ambient = new THREE.AmbientLight('#ffffff', 0.12); this.scene.add(this.ambient);
    }
    setupLightPool() { const THREE = this.THREE; this.pool = []; for (let i = 0; i < 10; i++) { const l = new THREE.PointLight('#ff9a3c', 0, 30, 1.6); l.visible = i < this.quality.lights; this.scene.add(l); this.pool.push(l); } this.lightPoolSize = this.quality.lights; }
    setupClouds() {
      const THREE = this.THREE; const names = ['cloud_big', 'cloud_small'].filter((n) => this.kit[n]); if (!names.length) return; this.clouds = new THREE.Group(); const r = U.rng(this.G.seed ^ 77); const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.25, transparent: true, opacity: 0.92, fog: false });
      const geos = names.map((n) => this.towns.kitGeometry(n)); const count = Math.round(this.G.sizeX * this.G.sizeZ / 2.2e6) + 12; for (const g of geos) { const m = new THREE.InstancedMesh(g, mat, Math.ceil(count / geos.length)); const m4 = new THREE.Matrix4(); for (let i = 0; i < m.count; i++) { const s = 60 + r() * 90; m4.compose(new THREE.Vector3(r() * (this.G.sizeX + 4000) - 2000, 650 + r() * 350, r() * (this.G.sizeZ + 4000) - 2000), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6.28), new THREE.Vector3(s, s * 0.6, s)); m.setMatrixAt(i, m4); } m.frustumCulled = false; this.clouds.add(m); } this.scene.add(this.clouds); this.cloudMat = mat;
    }
    // ---------- day / night ----------
    updateSky(dt) {
      const THREE = this.THREE; if (!this.frozenTime) this.tod = (this.tod + dt * 24 / (Math.max(1, this.settings.dayLength) * 60)) % 24;
      const t = this.tod; const ang = (t - 6) / 12 * Math.PI; const elev = Math.sin(ang) * 62; const az = ang;
      const el = THREE.MathUtils.degToRad(elev), sunDir = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el) * 0.6 + 0.35).normalize();
      this.sunDir = sunDir; const S = skyAt(elev, THREE); const night = U.clamp(1 - S.light * 1.4, 0, 1); this.night = night;
      this.sky.material.uniforms.sunPosition.value.copy(sunDir); this.sky.material.uniforms.rayleigh.value = 1.2 + (1 - S.light) * 1.5;
      const p = this.player ? this.player.pos : this.camera.position;
      const lightDir = elev > -4 ? sunDir : new THREE.Vector3(-sunDir.x, -sunDir.y, -sunDir.z); // moonlight from the other side
      this.sun.position.set(p.x + lightDir.x * 400, p.y + lightDir.y * 400, p.z + lightDir.z * 400); this.sun.target.position.copy(p);
      // snap the shadow camera to texels to avoid shimmering
      this.sun.updateMatrixWorld(); this.sun.target.updateMatrixWorld();
      const dayCol = new THREE.Color('#fff1d6').lerp(new THREE.Color('#ffb070'), U.clamp(1 - elev / 18, 0, 1));
      this.sun.color.copy(elev > -4 ? dayCol : new THREE.Color('#9fb4e6')); this.sun.intensity = elev > -4 ? 0.2 + S.light * 2.6 : 0.75;
      this.hemi.color.copy(S.zenith).lerp(new THREE.Color('#ffffff'), 0.25); this.hemi.groundColor.set('#4f4630').multiplyScalar(0.3 + S.light * 0.7); this.hemi.intensity = 0.35 + S.light * 0.75 + night * 0.35; if (night > 0.5) this.hemi.color.lerp(new THREE.Color('#5d73b8'), night - 0.5);
      this.ambient.intensity = 0.1 + night * 0.4; this.ambient.color.set(night > 0.5 ? '#6a7cb0' : '#ffffff');
      this.scene.fog.color.copy(S.fog); if (this.underwater) { this.scene.fog.color.set('#0f4a5c'); }
      this.stars.material.opacity = night * 0.95; this.sky.material.uniforms.uNight.value = night; this.stars.position.copy(this.camera.position);
      this.moon.position.set(this.camera.position.x - sunDir.x * 28000, this.camera.position.y - sunDir.y * 28000 + 2000, this.camera.position.z - sunDir.z * 28000); this.moon.visible = night > 0.2;
      this.sky.position.copy(this.camera.position);
      this.mats.glow.emissiveIntensity = night * 1.6; if (this.village) this.village.setNight(night); if (this.cloudMat) { this.cloudMat.color.copy(new THREE.Color('#ffffff').lerp(new THREE.Color('#3a4060'), night)); this.cloudMat.emissive.copy(S.horizon); this.cloudMat.emissiveIntensity = 0.15 + 0.2 * (1 - night); }
      for (const m of this.waterMats || []) { const u = m.uniforms; u.sunDir.value.copy(lightDir); u.sunCol.value.copy(this.sun.color); u.skyCol.value.copy(S.horizon); u.zenCol.value.copy(S.zenith); u.night.value = night; u.fogColor.value.copy(this.scene.fog.color); u.fogNear.value = this.scene.fog.near; u.fogFar.value = this.scene.fog.far; }
      this.renderer.toneMappingExposure = 0.9 + S.light * 0.2 + night * 0.25;
    }
    // ---------- dynamic point lights (fires, lamps at night, magic) ----------
    updateLights() {
      const p = this.player.pos; const list = []; const night = this.night; const T = this.towns;
      for (const f of T.fires) { const d = Math.hypot(f.x - p.x, f.z - p.z); if (d < 120) list.push([d, f, f.volcano ? '#ff4a10' : '#ff8a30', f.volcano ? 4 : f.big ? 2.2 : 1.2, f.volcano ? 160 : 22]); }
      if (night > 0.3) for (const l of T.lamps) { const d = Math.hypot(l.x - p.x, l.z - p.z); if (d < 90) list.push([d + 5, l, '#ffc070', 0.9 * night, 16]); }
      for (const pt of T.portals) { const d = Math.hypot(pt.x - p.x, pt.z - p.z); if (d < 120) list.push([d, pt, '#9a6aff', 2.5, 30]); }
      for (const pr of this.fx.lights) list.push([0, pr, pr.color, pr.intensity, pr.range]);
      list.sort((a, b) => a[0] - b[0]);
      for (let i = 0; i < this.pool.length; i++) { const l = this.pool[i]; if (i >= this.lightPoolSize || i >= list.length) { l.intensity = 0; continue; } const [, s, c, inten, range] = list[i]; l.position.set(s.x, s.y + 0.4, s.z); l.color.set(c); l.distance = range; l.intensity = inten * 12 * (0.85 + Math.random() * 0.15 * (s.torch || s.big !== undefined ? 1 : 0.3)); }
    }
    start() {
      this.last = performance.now(); this.fpsT = 0; this.fpsN = 0; this.fps = 60; this.lowFrames = 0;
      const loop = () => { if (this.disposed) return; this.raf = requestAnimationFrame(loop); this.frame(); };
      loop();
    }
    frame() {
      const now = performance.now(); let dt = (now - this.last) / 1000; this.last = now; if (dt > 0.1) dt = 0.1; if (this.paused) { this.mouse.dx = this.mouse.dy = 0; this.hud && this.hud.frame(dt); return; }
      this.time += dt; this.uTime.value = this.time;
      this.fpsT += dt; this.fpsN++; if (this.fpsT > 1) { this.fps = this.fpsN / this.fpsT; this.fpsT = 0; this.fpsN = 0; this.autoTune(); }
      if (this.cave) { this.cave.update(dt); this.player.update(dt); this.hud.frame(dt); this.renderer.render(this.cave.scene, this.camera); this.mouse.dx = this.mouse.dy = this.mouse.wheel = 0; return; }
      this.player.update(dt);
      if (this.debugCam) { this.camera.position.copy(this.debugCam.pos); this.camera.lookAt(this.debugCam.look); }
      const cp = this.camera.position; const p = this.player.pos;
      this.updateSky(dt);
      this.terrain.update(cp, false); this.veg.update(p, false); this.grass.update(p); this.towns.update(p); this.fx.update(dt); this.updateLights();
      if (this.clouds) this.clouds.position.x = (this.time * 6) % 4000;
      this.underwater = cp.y < this.G.waterAt(cp.x, cp.z) - 0.1;
      if (this.underwater !== this._uw) { this._uw = this.underwater; const f = this.scene.fog; if (this.underwater) { this._fogNF = [f.near, f.far]; f.near = 0.5; f.far = 42; } else if (this._fogNF) { f.near = this._fogNF[0]; f.far = this._fogNF[1]; } }
      if (this.aqua) this.aqua.update(dt, p);
      this.hud.frame(dt); this.audio.update(dt);
      this.renderer.render(this.scene, this.camera);
      this.mouse.dx = this.mouse.dy = this.mouse.wheel = 0;
    }
    autoTune() { if (!this.settings.autoQuality) return; if (this.fps < 24) this.lowFrames++; else this.lowFrames = 0; if (this.lowFrames >= 4) { this.lowFrames = 0; const order = ['ultra', 'high', 'medium', 'low']; const i = order.indexOf(this.settings.quality); if (i >= 0 && i < order.length - 1) { this.setQuality(order[i + 1]); this.hud.toast('Lowered graphics to ' + X.QUALITY[order[i + 1]].name + ' to keep things smooth (change it in the menu).'); } } }
    dispose() {
      this.disposed = true; cancelAnimationFrame(this.raf); for (const [t, e, f, o] of this.listeners) t.removeEventListener(e, f, o);
      try { this.audio && this.audio.dispose(); } catch (e) { /* ignore */ }
      try { if (this.cave) this.cave.dispose(); this.terrain.dispose(); this.veg.dispose(); this.grass.dispose(); } catch (e) { console.warn(e); }
      this.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); for (const k in this.mats) this.mats[k].dispose(); if (this.village) for (const k in this.village.mats) this.village.mats[k].dispose(); this.detailTex.dispose();
      this.renderer.dispose(); this.renderer.forceContextLoss && this.renderer.forceContextLoss(); this.canvas.remove();
    }
  }
  X.Engine = Engine;

  // ---------- particles: fire, smoke, sparkles, spell bolts ----------
  class Particles {
    constructor(E) {
      const THREE = E.THREE; this.E = E; this.THREE = THREE; this.lights = []; this.bolts = [];
      const N = 2400; this.N = N; const g = new THREE.BufferGeometry(); this.pos = new Float32Array(N * 3); this.col = new Float32Array(N * 4); this.size = new Float32Array(N);
      g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('pcol', new THREE.BufferAttribute(this.col, 4)); g.setAttribute('psize', new THREE.BufferAttribute(this.size, 1));
      this.geo = g; this.p = []; for (let i = 0; i < N; i++) this.p.push({ life: 0 });
      const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { scale: { value: 600 } },
        vertexShader: 'attribute vec4 pcol; attribute float psize; varying vec4 vC; uniform float scale; void main(){ vC = pcol; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = psize * scale / max(1.0, -mv.z); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'varying vec4 vC; void main(){ vec2 d = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(d)); gl_FragColor = vec4(vC.rgb * a * vC.a, a * vC.a); }' });
      this.mat = mat; this.points = new THREE.Points(g, mat); this.points.frustumCulled = false; E.scene.add(this.points);
      const smat = mat.clone(); smat.blending = THREE.NormalBlending; smat.fragmentShader = 'varying vec4 vC; void main(){ vec2 d = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(d)); a *= a; gl_FragColor = vec4(vC.rgb, a * vC.a * 0.7); }';
      this.sgeo = g.clone(); this.spos = this.sgeo.attributes.position.array; this.scol = this.sgeo.attributes.pcol.array; this.ssize = this.sgeo.attributes.psize.array; this.sp = []; for (let i = 0; i < N / 2; i++) this.sp.push({ life: 0 });
      this.smoke = new THREE.Points(this.sgeo, smat); this.smoke.frustumCulled = false; this.smoke.renderOrder = 3; E.scene.add(this.smoke);
      this.acc = 0;
    }
    emit(arr, o) { for (const q of arr) if (q.life <= 0) { Object.assign(q, o); q.max = o.life; return q; } return null; }
    spell(from, dir, color) { this.bolts.push({ x: from.x, y: from.y, z: from.z, vx: dir.x * 38, vy: dir.y * 38, vz: dir.z * 38, life: 1.6, color: color || '#ff7a2a', x0: from.x, z0: from.z }); }
    burst(x, y, z, color, n, speed) { const c = new this.THREE.Color(color); for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, b = Math.random() * 3.14; const s = speed * (0.4 + Math.random() * 0.6); this.emit(this.p, { x, y, z, vx: Math.cos(a) * Math.sin(b) * s, vy: Math.cos(b) * s + 1, vz: Math.sin(a) * Math.sin(b) * s, life: 0.6 + Math.random() * 0.6, r: c.r, g: c.g, b: c.b, s: 0.5 + Math.random() * 0.6, grav: 4 }); } }
    update(dt) {
      const E = this.E, p = E.player.pos, q = E.quality.particles; const T = E.towns; this.acc += dt;
      // emitters near the player
      const em = (x, y, z, n, f) => { for (let i = 0; i < n; i++) f(x, y, z); };
      const fireP = (x, y, z, big) => this.emit(this.p, { x: x + (Math.random() - 0.5) * (big ? 1.2 : 0.5), y, z: z + (Math.random() - 0.5) * (big ? 1.2 : 0.5), vx: (Math.random() - 0.5) * 0.3, vy: 1.4 + Math.random() * 1.6, vz: (Math.random() - 0.5) * 0.3, life: 0.5 + Math.random() * 0.5, r: 1, g: 0.45 + Math.random() * 0.25, b: 0.1, s: big ? 1.4 : 0.7, grav: -0.5 });
      if (q > 0) for (const f of T.fires) { const d = Math.hypot(f.x - p.x, f.z - p.z); if (f.volcano) { if (d < 3000 && Math.random() < dt * 25 * q) this.emit(this.sp, { x: f.x + (Math.random() - 0.5) * f.r, y: f.y, z: f.z + (Math.random() - 0.5) * f.r, vx: 2 + Math.random() * 2, vy: 9 + Math.random() * 6, vz: (Math.random() - 0.5) * 2, life: 9 + Math.random() * 6, r: 0.55, g: 0.52, b: 0.5, s: 40 + Math.random() * 40, grow: 12 }); if (d < 400 && Math.random() < dt * 30 * q) this.emit(this.p, { x: f.x + (Math.random() - 0.5) * f.r * 0.8, y: f.y, z: f.z + (Math.random() - 0.5) * f.r * 0.8, vx: (Math.random() - 0.5) * 6, vy: 10 + Math.random() * 14, vz: (Math.random() - 0.5) * 6, life: 1.6, r: 1, g: 0.35, b: 0.05, s: 2.5, grav: 12 }); continue; }
        if (d > 90) continue; em(f.x, f.y, f.z, Math.random() < dt * (f.big ? 40 : 22) * q ? 1 : 0, () => fireP(f.x, f.y, f.z, f.big)); if (!f.torch && Math.random() < dt * 3 * q) this.emit(this.sp, { x: f.x, y: f.y + 1, z: f.z, vx: 0.3, vy: 1.2, vz: 0.1, life: 4, r: 0.35, g: 0.33, b: 0.32, s: 1.5, grow: 1.5 }); }
      if (q > 0) for (const fo of T.fountains) { if (Math.hypot(fo.x - p.x, fo.z - p.z) > 70) continue; if (Math.random() < dt * 30 * q) { const a = Math.random() * 6.28; this.emit(this.p, { x: fo.x, y: fo.y, z: fo.z, vx: Math.cos(a) * 1.2, vy: 2.5 + Math.random(), vz: Math.sin(a) * 1.2, life: 1.0, r: 0.45, g: 0.6, b: 0.75, s: 0.25, grav: 9 }); } }
      for (const pt of T.portals) { if (Math.hypot(pt.x - p.x, pt.z - p.z) > 150) continue; if (Math.random() < dt * 60 * q) { const a = Math.random() * 6.28, rr = Math.random() * 3; this.emit(this.p, { x: pt.x + Math.cos(a) * rr, y: pt.y + Math.sin(a) * rr, z: pt.z, vx: -Math.sin(a) * 1.5, vy: Math.cos(a) * 1.5, vz: (Math.random() - 0.5) * 0.4, life: 1.4, r: 0.55, g: 0.35, b: 1, s: 0.6, grav: 0 }); } }
      if (E.night > 0.6 && q > 0) { for (let i = 0; i < 2; i++) if (Math.random() < dt * 8 * q) { const a = Math.random() * 6.28, rr = 5 + Math.random() * 30; const x = p.x + Math.cos(a) * rr, z = p.z + Math.sin(a) * rr; const y = E.G.heightAt(x, z); if (y > E.G.waterAt(x, z)) this.emit(this.p, { x, y: y + 0.5 + Math.random() * 2, z, vx: (Math.random() - 0.5) * 0.6, vy: (Math.random() - 0.5) * 0.3, vz: (Math.random() - 0.5) * 0.6, life: 3 + Math.random() * 2, r: 0.75, g: 1, b: 0.35, s: 0.18, grav: 0, blink: true }); } }
      for (const w of E.G.rivers) for (const f of w.fallInfo || []) { const pt = w.pts[f.i]; if (Math.abs(pt.x - p.x) > 260 || Math.abs(pt.z - p.z) > 260) continue; const H = f.top - f.bot;
        if (Math.random() < dt * (18 + H * 2) * q) this.emit(this.sp, { x: pt.x + (Math.random() - 0.5) * pt.w, y: f.bot + 0.3, z: pt.z + (Math.random() - 0.5) * pt.w, vx: (Math.random() - 0.5) * 2, vy: 1.2 + Math.random() * (1 + H * 0.12), vz: (Math.random() - 0.5) * 2, life: 2.4, r: 0.95, g: 0.97, b: 1, s: 3 + Math.random() * 2 + H * 0.25, grow: 2 + H * 0.1 });
        if (Math.random() < dt * 30 * q) this.emit(this.p, { x: pt.x + (Math.random() - 0.5) * pt.w * 0.9, y: f.top - Math.random() * H * 0.3, z: pt.z + (Math.random() - 0.5) * pt.w * 0.9, vx: (Math.random() - 0.5) * 1.5, vy: -1 - Math.random() * 2, vz: (Math.random() - 0.5) * 1.5, life: 0.6 + H * 0.03, r: 0.6, g: 0.7, b: 0.8, s: 0.5, grav: 9 }); }
      // spell bolts
      this.lights = [];
      for (let i = this.bolts.length - 1; i >= 0; i--) { const b = this.bolts[i]; b.life -= dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.vy -= 2 * dt; const c = new this.THREE.Color(b.color); for (let k = 0; k < 3; k++) this.emit(this.p, { x: b.x, y: b.y, z: b.z, vx: (Math.random() - 0.5), vy: (Math.random() - 0.5), vz: (Math.random() - 0.5), life: 0.35, r: c.r, g: c.g, b: c.b, s: 0.9, grav: 0 }); this.lights.push({ x: b.x, y: b.y, z: b.z, color: b.color, intensity: 2.5, range: 18 });
        const gy = E.G.heightAt(b.x, b.z); if (b.life <= 0 || b.y < gy || b.y < E.G.waterAt(b.x, b.z) - 0.5) { this.burst(b.x, Math.max(gy, b.y) + 0.3, b.z, b.color, 40, 7); this.bolts.splice(i, 1); E.audio && E.audio.boom(); } }
      // integrate + write buffers
      const write = (arr, pos, col, size) => { let n = 0; for (const o of arr) { if (o.life > 0) { o.life -= dt; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; o.vy -= (o.grav || 0) * dt; if (o.grow) o.s += o.grow * dt; } const k = n * 3, c = n * 4; if (o.life > 0) { const a = Math.min(1, o.life / o.max * 2) * (o.blink ? (0.5 + 0.5 * Math.sin(E.time * 6 + o.x)) : 1); pos[k] = o.x; pos[k + 1] = o.y; pos[k + 2] = o.z; col[c] = o.r; col[c + 1] = o.g; col[c + 2] = o.b; col[c + 3] = a * (o.grow ? 0.35 : 1); size[n] = o.s; } else { size[n] = 0; col[c + 3] = 0; } n++; } };
      write(this.p, this.pos, this.col, this.size); this.geo.attributes.position.needsUpdate = true; this.geo.attributes.pcol.needsUpdate = true; this.geo.attributes.psize.needsUpdate = true;
      write(this.sp, this.spos, this.scol, this.ssize); this.sgeo.attributes.position.needsUpdate = true; this.sgeo.attributes.pcol.needsUpdate = true; this.sgeo.attributes.psize.needsUpdate = true;
      this.mat.uniforms.scale.value = E.renderer.domElement.height * 0.9; this.smoke.material.uniforms.scale.value = this.mat.uniforms.scale.value;
    }
  }
  X.Particles = Particles;

  // ---------- ambient audio (synthesised: wind, water, birds, footsteps) ----------
  class Audio {
    constructor(E) {
      this.E = E; this.ok = false; try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
      const c = this.ctx; this.master = c.createGain(); this.master.gain.value = E.settings.volume; this.master.connect(c.destination);
      const noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = noise.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = (b + 0.02 * w) / 1.02; d[i] = b * 3.5; }
      const loop = (freq, q, type) => { const s = c.createBufferSource(); s.buffer = noise; s.loop = true; const f = c.createBiquadFilter(); f.type = type || 'lowpass'; f.frequency.value = freq; f.Q.value = q || 0.7; const g = c.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(this.master); s.start(); return { g, f }; };
      this.wind = loop(500, 0.4); this.water = loop(900, 0.5, 'bandpass'); this.fire = loop(1800, 0.3, 'highpass');
      this.birdT = 2; this.stepT = 0; this.ok = true;
    }
    resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }
    setVolume(v) { if (this.master) this.master.gain.value = v; }
    update(dt) {
      if (!this.ok) return; const E = this.E, p = E.player.pos, G = E.G; const now = this.ctx.currentTime;
      const alt = U.clamp((p.y - 40) / 300, 0, 1); this.wind.g.gain.setTargetAtTime(0.05 + alt * 0.22 + (E.player.gliding ? 0.25 : 0), now, 0.5); this.wind.f.frequency.setTargetAtTime(350 + alt * 500 + (E.player.gliding ? 400 : 0), now, 0.5);
      let wd = 1e9; for (let a = 0; a < 8; a++) { const x = p.x + Math.cos(a * 0.785) * 18, z = p.z + Math.sin(a * 0.785) * 18; if (G.waterAt(x, z) > G.heightAt(x, z)) wd = Math.min(wd, 18); } if (G.waterAt(p.x, p.z) > G.heightAt(p.x, p.z) - 0.2) wd = 0; this.water.g.gain.setTargetAtTime(wd < 30 ? 0.12 : 0, now, 0.6);
      let fd = 1e9; for (const f of E.towns.fires) if (!f.volcano) fd = Math.min(fd, Math.hypot(f.x - p.x, f.z - p.z)); this.fire.g.gain.setTargetAtTime(fd < 12 ? 0.05 * (1 - fd / 12) : 0, now, 0.3);
      this.birdT -= dt; if (this.birdT < 0) { this.birdT = 1.5 + Math.random() * 5; const k = G.sampleIndex(p.x, p.z); const b = G.biome[k]; if (E.night < 0.5 && b !== 255 && b !== MA.T.snow && b !== MA.T.desert && b !== MA.T.dunes && b !== MA.T.volcanic) this.chirp(); else if (E.night > 0.7) this.cricket(); }
      if (E.player.onGround && E.player.speed > 0.5 && !E.player.swimming) { this.stepT -= dt * E.player.speed / 2.6; if (this.stepT < 0) { this.stepT = 1; this.step(); } }
    }
    chirp() { const c = this.ctx, t = c.currentTime; const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; const f0 = 2400 + Math.random() * 1800; const n = 2 + (Math.random() * 4 | 0); g.gain.value = 0; for (let i = 0; i < n; i++) { const s = t + i * 0.11; o.frequency.setValueAtTime(f0, s); o.frequency.exponentialRampToValueAtTime(f0 * (1.2 + Math.random() * 0.4), s + 0.06); g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.025, s + 0.02); g.gain.linearRampToValueAtTime(0, s + 0.08); } o.connect(g); g.connect(this.master); o.start(t); o.stop(t + n * 0.11 + 0.1); }
    cricket() { const c = this.ctx, t = c.currentTime; const o = c.createOscillator(), g = c.createGain(); o.frequency.value = 4200; g.gain.value = 0; for (let i = 0; i < 6; i++) { g.gain.setValueAtTime(0.012, t + i * 0.05); g.gain.setValueAtTime(0, t + i * 0.05 + 0.025); } o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.35); }
    step() { const c = this.ctx, t = c.currentTime; const s = c.createBufferSource(); s.buffer = this.wind.g.context.createBuffer(1, 2205, 44100); const d = s.buffer.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = this.E.player.onRoad ? 1400 : 700; const g = c.createGain(); g.gain.value = 0.08; s.connect(f); f.connect(g); g.connect(this.master); s.start(t); }
    boom() { if (!this.ok) return; const c = this.ctx, t = c.currentTime; const o = c.createOscillator(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(30, t + 0.4); g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.5); }
    swish() { if (!this.ok) return; const c = this.ctx, t = c.currentTime; const s = c.createBufferSource(); s.buffer = c.createBuffer(1, 8820, 44100); const d = s.buffer.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / d.length); const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(600, t); f.frequency.linearRampToValueAtTime(2600, t + 0.2); const g = c.createGain(); g.gain.value = 0.12; s.connect(f); f.connect(g); g.connect(this.master); s.start(t); }
    knock() { if (!this.ok) return; const c = this.ctx, t = c.currentTime; for (let i = 0; i < 3; i++) { const s = t + i * 0.22; const o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(180, s); o.frequency.exponentialRampToValueAtTime(70, s + 0.08); g.gain.setValueAtTime(0.25, s); g.gain.exponentialRampToValueAtTime(0.001, s + 0.12); o.connect(g); g.connect(this.master); o.start(s); o.stop(s + 0.14); } }
    chime() { if (!this.ok) return; const c = this.ctx, t = c.currentTime; [660, 880, 1320].forEach((fq, i) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = fq; g.gain.setValueAtTime(0, t + i * 0.12); g.gain.linearRampToValueAtTime(0.06, t + i * 0.12 + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.12 + 1.2); o.connect(g); g.connect(this.master); o.start(t + i * 0.12); o.stop(t + i * 0.12 + 1.3); }); }
    dispose() { if (this.ctx) this.ctx.close(); }
  }
  X.Audio = Audio;
})(window.MA = window.MA || {});
