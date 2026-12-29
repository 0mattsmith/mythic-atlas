/* D&D Map Builder - figures, part 2: skin, eyes, brows and hair. */
'use strict';
(function (root) {
  const F = root.Figures; const hex = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const tex = (c, o = {}) => { const T = F.THREE; const t = new T.CanvasTexture(c); t.colorSpace = o.linear ? T.NoColorSpace : T.SRGBColorSpace; t.anisotropy = 8; if (o.repeat) t.wrapS = t.wrapT = T.RepeatWrapping; t.needsUpdate = true; return t; };
  F.util = { hex, canvas, tex };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lum = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b;

  // Skin of any colour. The photo-based map only gives the detail (pores, lines, blush): it is divided by its own plain skin tone,
  // then multiplied by the wanted one. Darker tones keep more of the detail's warmth, odd tones (green, blue, grey) get their own blush.
  F.skinCanvas = function (s, part) {
    const old = clamp(s.age, 0, 1); const g = s.sex > 0.5 ? 'm' : 'f'; let [r, gg, b] = hex(s.skin); const L0 = lum(r, gg, b) / 255; { const up = L0 < 0.26 ? 1.3 : L0 > 0.72 ? 0.95 : 1, gr = L0 * 255, k = r > gg && gg > b ? 0.86 : 1; [r, gg, b] = [r, gg, b].map((v) => (gr + (v - gr) * k) * up); } const L = lum(r, gg, b) / 255; const dark = L < 0.36;
    const base = F.D.img[`${g}-${dark ? 'dark' : old > 0.3 ? 'mid' : 'young'}-${part}`], over = old > 0.3 ? F.D.img[`${g}-old-${part}`] : null;
    const hf = s.portrait && part === 'head' ? 0.6 : 1, w = Math.round(base.width * hf), h = Math.round(base.height * hf); const get = (im) => { const c = canvas(w, h), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; };
    const mean = (d) => { const m = [0, 0, 0]; let n = 0; const x0 = part === 'head' ? w * 0.3 : w * 0.2, x1 = part === 'head' ? w * 0.42 : w * 0.45, y0 = part === 'head' ? h * 0.42 : h * 0.25, y1 = part === 'head' ? h * 0.56 : h * 0.4; for (let y = y0 | 0; y < y1; y += 3) for (let x = x0 | 0; x < x1; x += 3) { const i = (y * w + x) * 4; m[0] += d[i]; m[1] += d[i + 1]; m[2] += d[i + 2]; n++; } return m.map((v) => v / n); };
    const A = get(base), ma = mean(A), B = over && get(over), mb = B && mean(B), k = B ? clamp((old - 0.3) / 0.6, 0, 1) : 0;
    const c = canvas(w, h), x = c.getContext('2d'), out = x.createImageData(w, h), o = out.data; const human = r > gg && gg > b && r - b > 20; const con = (s.detail || 1) * (human ? (dark ? 1.05 : L0 < 0.6 ? 1.15 : 1.35) : 1.4);
    const q = [0, 0, 0], rgb = [r, gg, b];
    const flat = human && !k && rgb.map((c1, j) => { const t = new Uint8ClampedArray(256); for (let i = 0; i < 256; i++) { let v = i / ma[j]; v = s.plain ? 1 + (v - 1) * (1 - s.plain) : v; t[i] = clamp(c1 * Math.pow(Math.max(v, 0.02), con), 0, 255); } return t; }); // a colour that depends on one number only is worked out once for all 256
    if (flat) for (let i = 0; i < A.length; i += 4) { o[i] = flat[0][A[i]]; o[i + 1] = flat[1][A[i + 1]]; o[i + 2] = flat[2][A[i + 2]]; o[i + 3] = 255; }
    else for (let i = 0; i < A.length; i += 4) {
      for (let j = 0; j < 3; j++) { let v = A[i + j] / ma[j]; if (k) v = v * (1 - k) + (B[i + j] / mb[j]) * k; q[j] = s.plain ? 1 + (v - 1) * (1 - s.plain) : v; }
      const l = lum(q[0], q[1], q[2]); for (let j = 0; j < 3; j++) { let v = human ? q[j] : l + (q[j] - l) * 0.55; v = Math.pow(Math.max(v, 0.02), con); o[i + j] = clamp(rgb[j] * v, 0, 255); } o[i + 3] = 255;
    }
    x.putImageData(out, 0, 0); if (s.paint) s.paint(x, w, h, part); return c;
  };

  // soft skin: light bleeds a little past the shadow edge and the thin edges glow, on top of three.js's standard material
  F.softSkin = function (mat, warm) {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uWarm = { value: new F.THREE.Color(warm) };
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uWarm;')
        .replace('#include <lights_physical_pars_fragment>', F.THREE.ShaderChunk.lights_physical_pars_fragment.replace('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', 'float rawNL = dot( geometryNormal, directLight.direction ); float dotNL = saturate( rawNL );\n\tvec3 bleed = uWarm * ( saturate( ( rawNL + 0.35 ) / 1.35 ) - dotNL ) * directLight.color; reflectedLight.directDiffuse += bleed * BRDF_Lambert( material.diffuseColor );'));
    }; mat.customProgramCacheKey = () => 'softskin'; return mat;
  };

  // a bump map from the map's own light and dark, plus fine pores
  F.bumpFrom = function (c, scale) { const w = c.width, h = c.height; const x = c.getContext('2d').getImageData(0, 0, w, h).data; const o = canvas(w, h), oc = o.getContext('2d'), d = oc.createImageData(w, h); let s = 7; for (let i = 0; i < x.length; i += 4) { s = (s * 16807) % 2147483647; const v = lum(x[i], x[i + 1], x[i + 2]) * scale + (s / 2147483647 - 0.5) * 9; d.data[i] = d.data[i + 1] = d.data[i + 2] = clamp(v, 0, 255); d.data[i + 3] = 255; } oc.putImageData(d, 0, 0); return o; };

  F.eyeCanvas = function (color, slit, sclera, wide = 1) {
    const im = F.D.img.eye, w = im.width; const c = canvas(w, w), x = c.getContext('2d'); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, w, w), a = d.data; const [r, g, b] = hex(color); const S = sclera ? hex(sclera) : null;
    const eyes = [[0.7285, 0.214], [0.293, 0.7]].map(([u, v]) => [u * w, v * w]); const R = 0.1185 * w, reach = R * wide * 1.05;
    for (let y = 0; y < w; y++) for (let q = 0; q < w; q++) { if (!S && !eyes.some(([ex, ey]) => Math.abs(q - ex) < reach && Math.abs(y - ey) < reach)) continue; const i = (y * w + q) * 4; let t = 9, dx = 0, dy = 0; for (const [ex, ey] of eyes) { const e = Math.hypot(q - ex, y - ey) / R / wide; if (e < t) { t = e; dx = (q - ex) / R / wide; dy = (y - ey) / R / wide; } }
      const f = clamp((1.04 - t) / 0.08, 0, 1); const l = lum(a[i], a[i + 1], a[i + 2]) / 255;
      if (S) for (let j = 0; j < 3; j++) a[i + j] = a[i + j] * (1 - 0.85) + S[j] * 0.85;
      if (f > 0) { const pupil = slit ? clamp((Math.abs(slit === 'x' ? dy : dx) * 3.4 + Math.abs(slit === 'x' ? dx : dy) * 0.62 - 0.5) * 9, 0, 1) : clamp((t - 0.36) / 0.07, 0, 1); const ring = 1 - 0.72 * clamp((t - 0.74) / 0.26, 0, 1); const n = 0.62 + l * 2.6 + 0.55 * clamp((dy + 0.1), 0, 1); const p = [r, g, b]; for (let j = 0; j < 3; j++) a[i + j] = clamp(a[i + j] * (1 - f) + f * p[j] * n * ring * pupil, 0, 255); } }
    x.putImageData(d, 0, 0); return c;
  };

  const hairCache = new Map();
  F.hairCanvas = function (name, color, tip) { const key = name + color + (tip || ''); if (hairCache.has(key)) return hairCache.get(key); const im = F.D.img[name]; const c = canvas(im.width, im.height), x = c.getContext('2d'); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, c.width, c.height), a = d.data; const [r, g, b] = hex(color); let mean = 0, cnt = 0; for (let i = 0; i < a.length; i += 16) if (a[i + 3] > 128) { mean += a[i]; cnt++; } const gam = Math.log(0.42) / Math.log(clamp(mean / Math.max(cnt, 1) / 255, 0.1, 0.92));
    const T = new Uint8ClampedArray(768); for (let i = 0; i < 256; i++) { const l = Math.pow(i / 255, gam); const m = 0.36 + l * 0.86, hi = Math.pow(l, 4) * 16; T[i] = clamp(r * m + hi, 0, 255); T[i + 256] = clamp(g * m + hi * 0.9, 0, 255); T[i + 512] = clamp(b * m + hi * 0.75, 0, 255); }
    for (let i = 0; i < a.length; i += 4) { const l = a[i]; a[i] = T[l]; a[i + 1] = T[l + 256]; a[i + 2] = T[l + 512]; } x.putImageData(d, 0, 0); hairCache.set(key, c); return c; };

  F.hairMat = (name, color, o = {}) => { const T = F.THREE; const t = tex(F.hairCanvas(name, color)); return new T.MeshStandardMaterial({ map: t, alphaTest: o.cut || 0.42, alphaToCoverage: true, side: T.DoubleSide, roughness: 0.52, metalness: 0, bumpMap: t, bumpScale: 1.2, envMapIntensity: 0.7 }); };
})(typeof window !== 'undefined' ? (window.MA = window.MA || {}) : globalThis);
