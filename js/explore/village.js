/* D&D Map Builder - 3D Explore: "Medieval Village" building pack.
   Builds houses, shops and inns from the modular Quaternius Medieval Village MegaKit (CC0, quaternius.com):
   2 m wall modules, 3 m storeys, round-tile roofs, gables, doors, windows and chimneys.
   The models are only loaded when this pack is picked in the pause menu (js/explore/assets-village.js). */
'use strict';
(function (MA) {
  const X = MA.X = MA.X || {}; const U = MA.util;
  const ROOF_LEN = { 4: [4, 6, 8], 6: [4, 6, 8, 10, 12, 14], 8: [8, 10, 12, 14] };
  const nearest = (arr, v) => arr.reduce((b, a) => (Math.abs(a - v) < Math.abs(b - v) ? a : b), arr[0]);

  class Village {
    constructor(E, gltf) {
      const THREE = this.THREE = E.THREE; this.E = E; this.mods = {}; this.mats = {};
      const matFor = (m) => {
        const key = m.name || 'mat'; if (this.mats[key]) return key;
        let mat;
        if (/Glass/i.test(key)) { mat = new THREE.MeshLambertMaterial({ color: '#33404c', emissive: '#ffb45a', emissiveIntensity: 0 }); this.glass = mat; }
        else mat = new THREE.MeshLambertMaterial({ map: m.map || null, normalMap: m.normalMap || null, color: m.color ? m.color.clone() : 0xffffff, side: THREE.DoubleSide, alphaTest: m.alphaTest || (m.transparent && m.map ? 0.5 : 0), transparent: false });
        this.mats[key] = mat; return key;
      };
      gltf.scene.updateMatrixWorld(true);
      for (const root of gltf.scene.children) {
        const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(); const parts = {};
        root.traverse((o) => {
          if (!o.isMesh) return; const key = matFor(o.material); const g0 = o.geometry; const g = new THREE.BufferGeometry();
          for (const a of ['position', 'normal', 'uv']) { const s = g0.attributes[a]; if (!s) continue; const n = s.count, sz = s.itemSize; const arr = new Float32Array(n * sz); for (let i = 0; i < n; i++) { arr[i * sz] = s.getX(i); if (sz > 1) arr[i * sz + 1] = s.getY(i); if (sz > 2) arr[i * sz + 2] = s.getZ(i); } g.setAttribute(a, new THREE.BufferAttribute(arr, sz)); }
          if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
          if (g0.index) g.setIndex(Array.from(g0.index.array)); g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
          (parts[key] = parts[key] || []).push(g.index ? g.toNonIndexed() : g);
        });
        const list = []; const bb = new THREE.Box3();
        for (const key in parts) { const g = parts[key].length > 1 ? THREE.BufferGeometryUtils.mergeGeometries(parts[key]) : parts[key][0]; g.computeBoundingBox(); bb.union(g.boundingBox); list.push({ key, g }); }
        this.mods[root.name] = { list, bb };
      }
    }
    has(name) { return !!this.mods[name]; }
    // add module `name` with matrix m (THREE.Matrix4) into out[matKey]
    put(out, name, m) { const md = this.mods[name]; if (!md) return; const rm = this.remap; for (const p of md.list) { const g = p.g.clone(); g.applyMatrix4(m); const k = (rm && rm[p.key]) || p.key; (out[k] = out[k] || []).push(g); } }
    // a tinted copy of material `key` (cached), so houses can differ in plaster, roof and timber colour
    tinted(key, hex) {
      if (!hex || hex === '#ffffff' || !this.mats[key]) return key; const k = key + hex; if (this.mats[k]) return k;
      const m = this.mats[key].clone(); m.color.multiply(new this.THREE.Color(hex)); this.mats[k] = m; return k;
    }
    palette(r) {
      const pick = (a) => a[Math.floor(r() * a.length) % a.length]; const rm = {};
      const tint = { Plaster: pick(['#ffffff', '#ffffff', '#f6e2c6', '#f2cdb8', '#e6e8d8', '#f7eaa8', '#dfe6ee']), RoundTiles: pick(['#ffffff', '#ffffff', '#c99a86', '#9ca3ad', '#b88060', '#8f9a7a']), Wood: pick(['#ffffff', '#ffffff', '#8c6c52', '#c9b8a0', '#6f5a4a']), Brick: pick(['#ffffff', '#e8d8c8', '#c8c0b8']) };
      if (!this.baseKeys) this.baseKeys = Object.keys(this.mats);
      for (const key of this.baseKeys) {
        if (/Plaster/i.test(key)) rm[key] = this.tinted(key, tint.Plaster);
        else if (/RoundTiles|Roof/i.test(key)) rm[key] = this.tinted(key, tint.RoundTiles);
        else if (/Wood/i.test(key)) rm[key] = this.tinted(key, tint.Wood);
        else if (/Brick|Rock/i.test(key)) rm[key] = this.tinted(key, tint.Brick);
      }
      return rm;
    }
    // a house of footprint w x d (metres), centred on the origin of matrix M (floor at y = 0)
    house(out, M, o) {
      const THREE = this.THREE; const r = U.rng(o.seed >>> 0 || 1);
      const swap = o.w > o.d; const span = swap ? o.d : o.w, len = swap ? o.w : o.d;
      const W = span < 5 ? 4 : span < 7.2 ? 6 : 8; let L = nearest(ROOF_LEN[W], Math.max(len, W === 8 ? 8 : 4)); if (L < W && W === 8) L = 8;
      const floors = Math.max(1, Math.min(3, o.floors || 1)); const stone = !!o.stone || (floors > 1 && r() < 0.3); const timber = o.timber !== false && r() < 0.6;
      this.remap = this.palette(r); const shutters = o.shutters || r() < 0.4; const balcony = floors > 1 && r() < 0.4; const vines = r() < 0.25;
      const winStyle = r(); // 0..0.45 wide round, ..0.75 wide flat, else thin round on upper floors
      const base = new THREE.Matrix4().multiply(M); if (swap) base.multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2));
      base.multiply(new THREE.Matrix4().makeScale(U.clamp(span / W, 0.75, 1.3), 1, U.clamp(len / L, 0.75, 1.3)));
      const tmp = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
      const at = (x, y, z, ry) => tmp.copy(base).multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, ry || 0), one));
      const hx = W / 2, hz = L / 2;
      // walls: front (+z, door), back (-z), right (+x), left (-x)
      const sides = [{ n: W / 2, ry: 0, pos: (i) => [-hx + 1 + i * 2, hz] }, { n: W / 2, ry: Math.PI, pos: (i) => [hx - 1 - i * 2, -hz] }, { n: L / 2, ry: Math.PI / 2, pos: (i) => [hx, hz - 1 - i * 2] }, { n: L / 2, ry: -Math.PI / 2, pos: (i) => [-hx, -hz + 1 + i * 2] }];
      const doorAt = Math.floor((W / 2 - 1) / 2);
      const round = winStyle < 0.45 || winStyle >= 0.75; const winK = round ? 'Wide_Round' : 'Wide_Flat';
      let balDone = false, vineN = 0;
      for (let f = 0; f < floors; f++) {
        const y = f * 3; const mat = f === 0 && stone ? 'UnevenBrick' : 'Plaster';
        sides.forEach((s, si) => {
          for (let i = 0; i < s.n; i++) {
            const [x, z] = s.pos(i); let mod, fill = null;
            if (f === 0 && si === 0 && i === doorAt) { mod = `Wall_${mat}_Door_${round ? 'Round' : 'Flat'}`; fill = 'door'; }
            else if ((i + si + f) % 2 === 0 || s.n === 1) { mod = `Wall_${mat}_Window_${f > 0 && winStyle >= 0.75 ? 'Thin_Round' : winK}`; if (!this.has(mod)) mod = `Wall_${mat}_Window_Wide_Round`; fill = 'win'; }
            else mod = mat === 'Plaster' && timber && f > 0 ? 'Wall_Plaster_WoodGrid' : `Wall_${mat}_Straight`;
            if (!this.has(mod)) mod = `Wall_${mat}_Straight`;
            const m = at(x, y, z, s.ry); this.put(out, mod, m);
            if (fill === 'win') {
              const thin = mod.includes('Thin'); const wn = thin ? 'Window_Thin_Round1' : mod.includes('Flat') ? 'Window_Wide_Flat1' : 'Window_Wide_Round1'; this.put(out, wn, m);
              const sh = thin ? 'WindowShutters_Thin_Round_Open' : mod.includes('Flat') ? 'WindowShutters_Wide_Flat_Open' : 'WindowShutters_Wide_Round_Open'; if (shutters && this.has(sh)) this.put(out, sh, m);
              if (balcony && !balDone && f === 1 && si === 0 && this.has('Balcony_Simple_Straight')) { this.put(out, 'Balcony_Simple_Straight', m); balDone = true; }
            } else if (vines && f === 0 && si > 1 && vineN < 2 && !fill && r() < 0.5) { this.put(out, r() < 0.5 ? 'Prop_Vine1' : 'Prop_Vine2', m); vineN++; }
            if (fill === 'door') this.put(out, round ? 'Door_1_Round' : 'Door_1_Flat', at(x - 0.56, y, z - 0.02, s.ry));
          }
        });
        for (const [cx, cz] of [[hx, hz], [-hx, hz], [hx, -hz], [-hx, -hz]]) this.put(out, f === 0 && stone ? 'Corner_Exterior_Brick' : 'Corner_Exterior_Wood', at(cx, y, cz, 0));
      }
      // gables and roof
      const top = floors * 3;
      this.put(out, 'Floor_WoodDark', at(0, 0.02, hz - 1, 0)); // boards inside the door
      this.put(out, 'Roof_Front_Brick' + W, at(0, top, hz, 0)); this.put(out, 'Roof_Front_Brick' + W, at(0, top, -hz, Math.PI));
      const rn = `Roof_RoundTiles_${W}x${L}`; const rm = this.mods[rn]; let rh = 4;
      if (rm) { const c = rm.bb.getCenter(new THREE.Vector3()); this.put(out, rn, at(-c.x, top, -c.z, 0)); rh = rm.bb.max.y; }
      if (o.chimney !== false && r() < 0.8) { const cx = (r() < 0.5 ? -1 : 1) * W * 0.22, cz = (r() - 0.5) * L * 0.5; const roofY = top + rh * (1 - Math.abs(cx) / (W / 2 + 1)) - 1.6; this.put(out, r() < 0.5 ? 'Prop_Chimney' : 'Prop_Chimney2', at(cx, roofY, cz, 0)); }
      if (o.props && r() < 0.5) this.put(out, r() < 0.5 ? 'Prop_Crate' : 'Prop_Wagon', at(hx + 1.2, 0, (r() - 0.5) * L * 0.6, r() * 6.28));
      this.remap = null; return top + rh;
    }
    // merge everything built for one town into a few meshes (one per material)
    finish(out, grp) {
      const THREE = this.THREE;
      for (const key in out) { const list = out[key]; if (!list.length) continue; const g = THREE.BufferGeometryUtils.mergeGeometries(list); list.forEach((p) => p.dispose()); g.computeBoundingSphere(); const m = new THREE.Mesh(g, this.mats[key]); m.castShadow = key.indexOf('Glass') < 0; m.receiveShadow = true; grp.add(m); }
    }
    setNight(n) { if (this.glass) this.glass.emissiveIntensity = n * 1.4; }
  }
  X.Village = Village;
  // building types that the pack builds (everything else keeps the classic look)
  X.VILLAGE_TYPES = { cottage: { floors: 1 }, wooden_house: { floors: 1, f2: 0.35 }, stone_house: { floors: 2, stone: true }, mansion: { floors: 2, stone: true, shutters: true }, tavern: { floors: 2, stone: true, props: true }, inn: { floors: 2, shutters: true, props: true }, general_store: { floors: 1, props: true }, bakery: { floors: 1 }, blacksmith: { floors: 1, stone: true, props: true }, _default: { floors: 1, f2: 0.3 } };
})(window.MA = window.MA || {});
