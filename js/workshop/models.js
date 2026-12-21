/* D&D Map Builder - Workshop: 3D furniture models.
   The furniture shapes are the same ones 3D Explore uses inside buildings (copied from js/explore/interior3d.js,
   function furniture), so a room furnished here looks the same when you walk into it. Built in metres, then the
   Workshop scales them to plan feet. */
'use strict';
(function (MA) {
  const U = MA.util; const CH = 4.2; // ceiling height in metres, as in 3D Explore
  const WS = MA.WS = MA.WS || {};
  // vertex-coloured parts with a little colour jitter per face, like Explore
  function paint(THREE, g, col, jit) {
    const c = new THREE.Color(col); const n = g.attributes.position.count; const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 3) { const j = 1 + (Math.random() - 0.5) * (jit || 0) * 2; for (let k = 0; k < 3 && i + k < n; k++) { arr[(i + k) * 3] = Math.min(1, c.r * j); arr[(i + k) * 3 + 1] = Math.min(1, c.g * j); arr[(i + k) * 3 + 2] = Math.min(1, c.b * j); } }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3)); return g;
  }
  function P(THREE) {
    const parts = [], glow = [];
    const add = (g, col, jit, gl) => { const ng = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(ng.attributes)) if (!['position', 'normal', 'uv'].includes(k)) ng.deleteAttribute(k); if (!ng.attributes.uv) ng.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(ng.attributes.position.count * 2), 2)); (gl ? glow : parts).push(paint(THREE, ng, col, jit == null ? 0.05 : jit)); };
    return {
      THREE, parts, glow, add,
      box(w, h, d, x, y, z, col, jit, gl) { const g = new THREE.BoxGeometry(Math.max(0.01, w), Math.max(0.01, h), Math.max(0.01, d)); g.translate(x, y, z); add(g, col, jit, gl); },
      cyl(r0, r1, h, x, y, z, col, seg, gl) { const g = new THREE.CylinderGeometry(r1, r0, h, seg || 10); g.translate(x, y + h / 2, z); add(g, col, 0.04, gl); },
      sph(r, x, y, z, col, gl) { const g = new THREE.SphereGeometry(r, 8, 6); g.translate(x, y, z); add(g, col, 0.04, gl); },
    };
  }

  function furniture(B, f, w, d, lights) {
    const t = f.type; const def = MA.FURNITURE && MA.FURNITURE[t] || {}; const col = f.color || def.color || '#8b5e34'; const dark = U.shade ? U.shade(col, -0.25) : '#4a3424';
    const legs = (h, inset = 0.08) => { for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.box(0.07, h, 0.07, sx * (w / 2 - inset), h / 2, sz * (d / 2 - inset), dark); };
    switch (t) {
      case 'table': case 'desk': case 'workbench': legs(0.74); B.box(w, 0.07, d, 0, 0.775, 0, col); if (t === 'desk') { B.box(w * 0.22, 0.02, d * 0.35, -w * 0.12, 0.82, 0, '#efe6cf'); B.cyl(0.04, 0.04, 0.12, w * 0.3, 0.81, -d * 0.2, '#2a2a2a'); } if (t === 'workbench') { B.box(0.3, 0.12, 0.2, w * 0.25, 0.87, 0, '#6a6a6a'); B.box(0.5, 0.04, 0.08, -w * 0.2, 0.83, d * 0.1, '#9aa0a6'); } else if (t === 'table') { B.cyl(0.05, 0.06, 0.16, w * 0.15, 0.81, 0, '#c9b28a'); B.cyl(0.12, 0.12, 0.03, -w * 0.2, 0.81, d * 0.1, '#d8d0c0'); } break;
      case 'round_table': { const r = Math.min(w, d) / 2; B.cyl(0.08, 0.1, 0.74, 0, 0, 0, dark); B.cyl(0.3, 0.3, 0.04, 0, 0, 0, dark); B.cyl(r, r, 0.07, 0, 0.74, 0, col, 16); B.cyl(0.05, 0.06, 0.16, r * 0.3, 0.81, 0, '#c9b28a'); break; }
      case 'chair': legs(0.44, 0.06); B.box(w, 0.06, d, 0, 0.47, 0, col); B.box(w, 0.6, 0.06, 0, 0.8, -d / 2 + 0.03, dark); break;
      case 'stool': B.cyl(w * 0.35, w * 0.4, 0.46, 0, 0, 0, col, 8); break;
      case 'bench': legs(0.42, 0.1); B.box(w, 0.07, d, 0, 0.45, 0, col); break;
      case 'bed': case 'double_bed': case 'bunk': {
        const lvl = (y0) => { B.box(w, 0.25, d, 0, y0 + 0.125, 0, '#7a5a3a'); B.box(w - 0.08, 0.16, d - 0.08, 0, y0 + 0.33, 0, '#efe6cf'); B.box(w - 0.04, 0.05, d * 0.66, 0, y0 + 0.42, d * 0.16, col); const pw = t === 'double_bed' ? w / 2 - 0.15 : w - 0.3; for (const px of (t === 'double_bed' ? [-w / 4, w / 4] : [0])) B.box(pw, 0.12, 0.32, px, y0 + 0.47, -d / 2 + 0.3, '#ffffff', 0.02); };
        lvl(0); B.box(w, 0.9, 0.08, 0, 0.45, -d / 2 + 0.04, '#5e3d22'); if (t === 'bunk') { lvl(1.25); for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.box(0.08, 1.9, 0.08, sx * (w / 2 - 0.04), 0.95, sz * (d / 2 - 0.04), '#5e3d22'); } break; }
      case 'chest': B.box(w, 0.45, d, 0, 0.225, 0, col); B.box(w + 0.02, 0.14, d + 0.02, 0, 0.52, 0, dark); B.box(w + 0.03, 0.05, 0.05, 0, 0.3, 0, '#c9a227'); B.box(0.1, 0.12, 0.03, 0, 0.42, d / 2 + 0.01, '#c9a227'); break;
      case 'barrel': { const r = Math.min(w, d) / 2 * 0.9; B.cyl(r * 0.9, r * 0.9, 1.0, 0, 0, 0, col, 12); B.cyl(r * 0.97, r * 0.97, 0.05, 0, 0.2, 0, '#3a3a3a', 12); B.cyl(r * 0.97, r * 0.97, 0.05, 0, 0.75, 0, '#3a3a3a', 12); B.cyl(r * 0.85, r * 0.85, 0.02, 0, 1.0, 0, U.shade ? U.shade(col, 0.15) : col, 12); break; }
      case 'crate': { const h = Math.min(0.9, Math.max(w, d) * 0.8); B.box(w, h, d, 0, h / 2, 0, col, 0.08); B.box(w + 0.02, 0.06, d + 0.02, 0, h - 0.04, 0, dark); B.box(w + 0.02, 0.06, d + 0.02, 0, 0.04, 0, dark); break; }
      case 'bookshelf': case 'shelves': { const h = t === 'bookshelf' ? 2.1 : 1.8; B.box(w, h, d, 0, h / 2, -0.02, col); const rows = t === 'bookshelf' ? 5 : 4; const cols = ['#8e3b2e', '#2e5e8e', '#3b7a3b', '#b8860b', '#5b3d8a', '#6a4a2a']; for (let r = 0; r < rows; r++) { const y = 0.15 + r * (h - 0.25) / rows; B.box(w - 0.08, 0.03, d * 0.9, 0, y, 0.02, dark); let x = -w / 2 + 0.08; let k = r * 3; while (x < w / 2 - 0.12) { if (t === 'bookshelf') { const bw = 0.05 + (k % 3) * 0.02, bh = 0.24 + (k % 4) * 0.04; B.box(bw, bh, d * 0.7, x + bw / 2, y + 0.02 + bh / 2, 0.05, cols[k % cols.length], 0.1); x += bw + 0.008; } else { if (k % 3) B.cyl(0.06, 0.06, 0.18, x + 0.08, y + 0.02, 0.05, k % 2 ? '#b07040' : '#d8d0c0', 8); else B.box(0.2, 0.14, 0.18, x + 0.1, y + 0.09, 0.05, '#a07a48'); x += 0.24; } k++; } } break; }
      case 'wardrobe': B.box(w, 2.0, d, 0, 1.0, 0, col); B.box(0.02, 1.8, 0.02, 0, 1.0, d / 2 + 0.01, dark); B.box(0.04, 0.12, 0.03, -0.08, 1.1, d / 2 + 0.02, '#c9a227'); B.box(0.04, 0.12, 0.03, 0.08, 1.1, d / 2 + 0.02, '#c9a227'); break;
      case 'fireplace': case 'oven': {
        const h = t === 'oven' ? 1.2 : 1.35; B.box(w, h, d, 0, h / 2, 0, '#8a827a', 0.12); B.box(w * 0.55, h * 0.55, 0.1, 0, h * 0.3, d / 2 - 0.02, '#20160f'); B.box(w + 0.12, 0.12, d + 0.12, 0, h + 0.06, 0, '#6f665c');
        if (t === 'fireplace') B.box(w * 0.55, CH - h - 0.12, d * 0.6, 0, h + 0.12 + (CH - h - 0.12) / 2, -d * 0.15, '#7d756b', 0.12); else B.cyl(0.2, 0.2, CH - h, w * 0.3, h, -d * 0.2, '#6f665c');
        B.box(w * 0.4, 0.14, 0.18, 0, 0.12, d / 2 - 0.12, '#ff7a1f', 0, true); B.sph(0.13, -w * 0.08, 0.2, d / 2 - 0.12, '#ffb040', true); B.sph(0.1, w * 0.1, 0.18, d / 2 - 0.14, '#ffd34a', true);
        lights.push({ x: 0, y: 0.5, z: d / 2 + 0.3, color: '#ff9a40', i: 1.1, range: 9, fire: true }); break; }
      case 'forge': B.box(w, 0.9, d, 0, 0.45, 0, '#5a4a44', 0.12); B.box(w * 0.7, 0.06, d * 0.6, 0, 0.92, 0, '#ff5a10', 0, true); B.sph(0.18, 0, 0.95, 0, '#ffb040', true); B.cyl(0.5, 0.25, CH - 1.6, 0, 1.6, -d * 0.1, '#4a3c36'); lights.push({ x: 0, y: 1.3, z: 0, color: '#ff7a2a', i: 1.4, range: 10, fire: true }); break;
      case 'bar': B.box(w, 1.05, d, 0, 0.525, 0, col); B.box(w + 0.1, 0.07, d + 0.12, 0, 1.08, 0, dark); for (let x = -w / 2 + 0.5; x < w / 2 - 0.3; x += 0.9) { B.cyl(0.05, 0.05, 0.14, x, 1.11, 0.05, '#c9b28a', 8); } break;
      case 'anvil': B.box(0.35, 0.5, 0.3, 0, 0.25, 0, '#3a3a3a'); B.box(w * 0.9, 0.18, d * 0.7, 0, 0.6, 0, '#4a4a4a'); B.box(w * 0.3, 0.1, d * 0.4, w * 0.5, 0.62, 0, '#4a4a4a'); break;
      case 'altar': B.box(w, 0.95, d, 0, 0.475, 0, col, 0.08); B.box(w + 0.04, 0.4, d + 0.02, 0, 0.75, 0, '#7a1f1f'); for (const sx of [-0.35, 0.35]) { B.cyl(0.04, 0.04, 0.3, sx * w, 0.95, 0, '#f2ead8', 8); B.sph(0.05, sx * w, 1.3, 0, '#ffd34a', true); } lights.push({ x: 0, y: 1.6, z: 0.3, color: '#ffd08a', i: 0.8, range: 8, fire: true }); break;
      case 'throne': B.box(w, 0.5, d, 0, 0.25, 0, col); B.box(w, 1.9, 0.2, 0, 0.95, -d / 2 + 0.1, col); B.box(w * 0.6, 0.06, d * 0.6, 0, 0.53, 0.05, '#8e1f1f'); B.box(w * 0.5, 1.0, 0.04, 0, 1.1, -d / 2 + 0.22, '#8e1f1f'); for (const sx of [-1, 1]) B.box(0.12, 0.35, d, sx * (w / 2 - 0.06), 0.68, 0, col); break;
      case 'rug': B.box(w, 0.015, d, 0, 0.008, 0, col, 0.02); B.box(w * 0.86, 0.017, d * 0.8, 0, 0.009, 0, '#d8b25a', 0.02); B.box(w * 0.8, 0.019, d * 0.72, 0, 0.01, 0, col, 0.02); break;
      case 'stairs_up': { const n = 12; for (let i = 0; i < n; i++) { const y = (i + 1) * (CH * 0.92) / n; B.box(w, 0.12, d / n + 0.02, 0, y - 0.06, d / 2 - (i + 0.5) * d / n, i % 2 ? col : (U.shade ? U.shade(col, -0.08) : col)); B.box(w, y - 0.12, d / n, 0, (y - 0.12) / 2, d / 2 - (i + 0.5) * d / n, dark); } for (const sx of [-1, 1]) B.box(0.06, 0.9, d, sx * (w / 2), 0.45 + CH * 0.46, 0, dark); break; }
      case 'stairs_down': { B.box(w, 0.02, d, 0, 0.005, 0, '#0c0806', 0); for (let i = 0; i < 4; i++) B.box(w * 0.9, 0.03, d / 6, 0, 0.012, -d / 2 + (i + 0.5) * d / 6, U.shade ? U.shade(col, -0.15 - i * 0.18) : col, 0); for (const sx of [-1, 1]) { B.box(0.06, 0.9, d, sx * (w / 2), 0.45, 0, dark); B.box(0.08, 0.95, 0.08, sx * (w / 2), 0.475, d / 2, dark); B.box(0.08, 0.95, 0.08, sx * (w / 2), 0.475, -d / 2, dark); } B.box(w, 0.06, 0.06, 0, 0.9, -d / 2, dark); break; }
      case 'door': B.box(w * 0.9, 2.2, 0.08, 0, 1.1, 0, col); B.box(0.08, 0.08, 0.04, w * 0.3, 1.05, 0.06, '#c9a227'); break;
      case 'window': break; // windows are cut into the walls
      case 'cauldron': { const r = Math.min(w, d) / 2 * 0.8; B.sph(r, 0, r * 0.95, 0, '#2a2a2a'); B.cyl(r * 0.85, r * 0.85, 0.02, 0, r * 1.5, 0, '#5fd35f', 12, true); for (let i = 0; i < 3; i++) B.box(0.05, 0.4, 0.05, Math.cos(i * 2.1) * r * 0.8, 0.2, Math.sin(i * 2.1) * r * 0.8, '#222'); B.sph(0.15, 0, 0.12, 0, '#ff7a1f', true); lights.push({ x: 0, y: 1.2, z: 0, color: '#7dff8a', i: 0.8, range: 7 }); break; }
      case 'weapon_rack': B.box(w, 0.08, d, 0, 0.3, 0, col); B.box(w, 0.08, d, 0, 1.5, -0.02, col); for (const sx of [-1, 1]) B.box(0.08, 1.7, d, sx * (w / 2 - 0.04), 0.85, 0, col); for (let x = -w / 2 + 0.3; x < w / 2 - 0.2; x += 0.35) { B.box(0.05, 1.3, 0.02, x, 0.95, 0.03, '#b8bec4'); B.box(0.2, 0.04, 0.05, x, 1.35, 0.03, '#6a4a2a'); } break;
      case 'statue': B.box(w * 0.8, 0.6, d * 0.8, 0, 0.3, 0, '#8f8a80'); B.cyl(0.22, 0.28, 1.2, 0, 0.6, 0, col); B.sph(0.2, 0, 2.0, 0, col); B.box(0.8, 0.12, 0.12, 0, 1.6, 0, col); break;
      case 'plant': B.cyl(0.18, 0.24, 0.4, 0, 0, 0, '#8a5a3a', 8); for (let i = 0; i < 6; i++) B.sph(0.18 + (i % 3) * 0.04, Math.cos(i) * 0.16, 0.55 + (i % 3) * 0.14, Math.sin(i * 1.7) * 0.16, col); break;
      case 'candelabra': B.cyl(0.15, 0.2, 0.05, 0, 0, 0, col, 8); B.cyl(0.025, 0.025, 1.4, 0, 0, 0, col, 6); B.box(0.6, 0.03, 0.03, 0, 1.4, 0, col); for (const sx of [-0.3, 0, 0.3]) { B.cyl(0.025, 0.025, 0.16, sx, 1.42, 0, '#f2ead8', 6); B.sph(0.035, sx, 1.62, 0, '#ffd34a', true); } lights.push({ x: 0, y: 1.8, z: 0, color: '#ffc46a', i: 0.8, range: 8, fire: true }); break;
      case 'pillar': B.cyl(Math.min(w, d) / 2, Math.min(w, d) / 2 * 0.9, CH, 0, 0, 0, col, 12); B.box(w * 1.1, 0.2, d * 1.1, 0, 0.1, 0, col); B.box(w * 1.1, 0.2, d * 1.1, 0, CH - 0.1, 0, col); break;
      case 'trapdoor': B.box(w, 0.04, d, 0, 0.02, 0, col, 0.1); for (let i = 0; i < 4; i++) B.box(w, 0.045, 0.02, 0, 0.022, -d / 2 + (i + 0.5) * d / 4, dark); B.box(0.12, 0.05, 0.12, w * 0.3, 0.04, 0, '#3a3a3a'); break;
      case 'bathtub': { const g = new B.THREE.CylinderGeometry(0.5, 0.45, 0.6, 16); g.scale(w, 1, d); g.translate(0, 0.3, 0); B.add(g, col); const wg = new B.THREE.CylinderGeometry(0.44, 0.44, 0.02, 16); wg.scale(w, 1, d); wg.translate(0, 0.52, 0); B.add(wg, '#8fc3d8', 0.02); break; }
      default: B.box(w, 0.8, d, 0, 0.4, 0, col);
    }
  }

  // one furniture object -> { parts:[geometry], glow:[geometry] } in plan feet, centred on the object, rotation not applied
  WS.K = 0.3048 * 1.3; // metres per plan foot in 3D Explore
  WS.furnitureGeo = function (THREE, o) {
    const def = MA.FURNITURE[o.type] || {}; const K = WS.K; const B = P(THREE); const w = (o.w || def.w || 3) * K, d = (o.h || def.h || 3) * K; const lights = [];
    try { furniture(B, o, w, d, lights); } catch (e) { B.box(w, 0.8, d, 0, 0.4, 0, o.color || def.color || '#8b5e34'); }
    const s = 1 / K; for (const g of B.parts.concat(B.glow)) g.scale(s, s, s);
    return { parts: B.parts, glow: B.glow };
  };
  WS.WALL_FT = CH / WS.K;
})(window.MA);
