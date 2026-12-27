/* D&D Map Builder - how caves look: natural rock for the Cave View.
   A cave is saved as squares of 5 feet (cave.grid) and stays that way. This file only decides how those squares are drawn:
   - L.wall(cave, kind)  how far any spot is from the rock, in feet (below 0 = open), with crags, bays and worn corners.
                         The middle of every open square stays open and the middle of every square of thick rock stays rock,
                         so nothing that stands in a saved cave ends up in a wall. Explore inside (js/rooms/build.js) uses the same line.
   - L.build(ed)         the painted ground: ledges, floor, pools, lava and chasms. While digging, only the part that changed is painted again.
   - L.draw(ed, ctx, z)  the painting, with the parts that must stay sharp at any zoom (wall line, cracks, stones) drawn over it.
   Loaded after cave.js, before ores.js. */
'use strict';
(function (MA) {
  const U = MA.util, CS = 5, F = 5; // feet per square, samples per square
  const ROCK = 0, FLOOR = 1, WATER = 2, LAVA = 3, CHASM = 4;
  const clamp = U.clamp, smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  // ---------- noise: one table that repeats, so it is quick to look up ----------
  const TN = 256, table = (() => { const t = new Float32Array(TN * TN); for (let y = 0; y < TN; y++) for (let x = 0; x < TN; x++) t[y * TN + x] = U.hash2(x, y, 71); return t; })();
  const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const a = i & 255, b = (i + 1) & 255, c = (j & 255) * TN, d = ((j + 1) & 255) * TN; return (table[c + a] * (1 - u) + table[c + b] * u) * (1 - v) + (table[d + a] * (1 - u) + table[d + b] * u) * v; };
  const ridge = (x, y) => 1 - Math.abs(noise(x, y) * 2 - 1);
  // two paintings that repeat every 128 feet: weathered rock (creased) and trodden ground (soft)
  const GN = 512, GS = 4; let grain = null;
  const grains = () => { if (grain) return grain; const rock = new Float32Array(GN * GN), soil = new Float32Array(GN * GN), wrap = (fn, f, x, y) => { const p = GN / GS / f, X = x / GS / f, Y = y / GS / f, sx = smooth(0.8, 1, x / GN), sy = smooth(0.8, 1, y / GN), q = (a, b) => fn(a + f * 17.3, b + f * 5.1); return (q(X, Y) * (1 - sx) + q(X - p, Y) * sx) * (1 - sy) + (q(X, Y - p) * (1 - sx) + q(X - p, Y - p) * sx) * sy; };
    for (let y = 0; y < GN; y++) for (let x = 0; x < GN; x++) { const i = y * GN + x; rock[i] = wrap(ridge, 8, x, y) * 0.5 + wrap(ridge, 3.2, x, y) * 0.3 + wrap(noise, 1.2, x, y) * 0.2; soil[i] = wrap(noise, 14, x, y) * 0.42 + wrap(noise, 5, x, y) * 0.28 + wrap(noise, 1.8, x, y) * 0.18 + wrap(noise, 0.7, x, y) * 0.12; }
    return (grain = { rock, soil }); };

  // ---------- shape ----------
  // distance in squares from the middle of each square to the nearest one that passes the test
  function far(cols, rows, test) {
    const n = cols * rows, bx = new Int32Array(n).fill(-999), by = new Int32Array(n).fill(-999); for (let i = 0; i < n; i++) if (test[i]) { bx[i] = i % cols; by[i] = (i / cols) | 0; }
    const see = (i, x, y, a, b) => { const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= cols || Y >= rows) return; const j = Y * cols + X; if ((bx[j] - x) ** 2 + (by[j] - y) ** 2 < (bx[i] - x) ** 2 + (by[i] - y) ** 2) { bx[i] = bx[j]; by[i] = by[j]; } };
    for (let y = 0; y < rows; y++) { for (let x = 0; x < cols; x++) { const i = y * cols + x; see(i, x, y, -1, 0); see(i, x, y, 0, -1); see(i, x, y, -1, -1); see(i, x, y, 1, -1); } for (let x = cols - 1; x >= 0; x--) see(y * cols + x, x, y, 1, 0); }
    for (let y = rows - 1; y >= 0; y--) { for (let x = cols - 1; x >= 0; x--) { const i = y * cols + x; see(i, x, y, 1, 0); see(i, x, y, 0, 1); see(i, x, y, 1, 1); see(i, x, y, -1, 1); } for (let x = 0; x < cols; x++) see(y * cols + x, x, y, -1, 0); }
    const out = new Float32Array(n); for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const i = y * cols + x; out[i] = Math.min(30, Math.hypot(bx[i] - x, by[i] - y)); } return out;
  }
  // how wild the rock is: caves are craggy, mines hewn, dungeons built
  const CRAG = { cave: 1, dragon: 1.1, mine: 0.75, dungeon: 0.3 };
  // a field of distances in feet, F samples to a square, below 0 where the test passes. r = the part to work out (in samples)
  function field(cols, rows, test, crag, seed, into, r) {
    const n = cols * rows, not = new Uint8Array(n); for (let i = 0; i < n; i++) not[i] = test[i] ? 0 : 1; const inn = far(cols, rows, test), out = far(cols, rows, not), v = new Float32Array(n), roomy = new Float32Array(n), slim = new Float32Array(n); for (let i = 0; i < n; i++) v[i] = test[i] ? 0.5 - out[i] : inn[i] - 0.5;
    // where both the hall and the rock are thick, the wall may wander further
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { let a = 0, b = 0; for (let q = Math.max(0, y - 2); q <= Math.min(rows - 1, y + 2); q++) for (let p = Math.max(0, x - 2); p <= Math.min(cols - 1, x + 2); p++) { const e = v[q * cols + p]; if (-e > a) a = -e; if (e > b) b = e; } roomy[y * cols + x] = clamp((a - 1) / 1.5, 0, 1) * clamp((b - 1) / 1.2, 0, 1); slim[y * cols + x] = clamp((b - 0.2) / 1.6, 0.2, 1); }
    const W = cols * F + 1, H = rows * F + 1, f = into || new Float32Array(W * H), [x0, y0, x1, y1] = r || [0, 0, W - 1, H - 1], at = (a, i, j) => a[clamp(j, 0, rows - 1) * cols + clamp(i, 0, cols - 1)], ox = (seed % 97) * 1.7, oy = (seed % 89) * 2.3, w = [0, 0, 0, 0], h = [0, 0, 0, 0];
    const sp = (t, o) => { o[0] = (1 - t) ** 3 / 6; o[1] = (3 * t ** 3 - 6 * t * t + 4) / 6; o[2] = (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6; o[3] = t ** 3 / 6; };
    for (let y = y0; y <= y1; y++) { const cy = y / F - 0.5, j = Math.floor(cy), b = cy - j; sp(b, h);
      for (let x = x0; x <= x1; x++) { const cx = x / F - 0.5, i = Math.floor(cx), a = cx - i, line = (at(v, i, j) * (1 - a) + at(v, i + 1, j) * a) * (1 - b) + (at(v, i, j + 1) * (1 - a) + at(v, i + 1, j + 1) * a) * b; let d = line;
        if (line < 3 && line > -3) { sp(a, w); let s = 0; for (let q = 0; q < 4; q++) for (let p = 0; p < 4; p++) s += at(v, i + p - 1, j + q - 1) * w[p] * h[q]; d = line * 0.6 + s * 0.4;
          if (crag) { const X = x / F * CS + ox, Y = y / F * CS + oy, big = noise(X / 21, Y / 21), mid = ridge(X / 9.5 + 40, Y / 9.5), sm = ridge(X / 4.3, Y / 4.3 + 70), tiny = noise(X / 1.9, Y / 1.9 + 33), k = big * 0.36 + mid * 0.3 + sm * 0.22 + tiny * 0.12, wide = (at(roomy, i, j) * (1 - a) + at(roomy, i + 1, j) * a) * (1 - b) + (at(roomy, i, j + 1) * (1 - a) + at(roomy, i + 1, j + 1) * a) * b; // k runs from 0 to 1, about 0.55 in the middle
            const lean = (0.55 - k) * 2.6, thin = at(slim, Math.round(cx), Math.round(cy)); d += crag * (lean > 0 ? Math.min(1, lean) * (0.14 + wide * 0.24) : Math.max(-1, lean) * (0.36 + wide * 0.34) * thin - 0.07 * thin); } }
        f[y * W + x] = d * CS; } }
    return f;
  }
  const sampler = (f, W, H) => (x, y) => { const u = clamp(x / CS * F, 0, W - 1.001), v = clamp(y / CS * F, 0, H - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * W + i; return (f[k] * (1 - a) + f[k + 1] * a) * (1 - b) + (f[k + W] * (1 - a) + f[k + W + 1] * a) * b; };
  // water, lava and chasms reach a little under the rock beside them, so that no dry rim is left along a wall
  const spread = (g, cols, rows, v) => { const t = new Uint8Array(g.length); for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const i = y * cols + x; if (g[i] === v) t[i] = 1; else if (g[i] === ROCK) { let k = 0, o = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= cols || Y >= rows) continue; const q = g[Y * cols + X]; if (q === v) k++; else if (q !== ROCK) o++; } if (k && k >= o) t[i] = 1; } } return t; };

  // closed outlines of field = level, in feet
  function outline(f, W, H, level) {
    const next = new Map(), pts = new Map(), S = CS / F, val = (k) => f[k] - level, cut = (k, l, x, y, h) => { const id = k * 2 + h; if (!pts.has(id)) { const a = val(k), b = val(l), t = clamp(a / (a - b || 1e-6), 0.02, 0.98); pts.set(id, h ? [x * S, (y + t) * S] : [(x + t) * S, y * S]); } return id; };
    const link = (a, b) => { const q = next.get(a); if (q) q.push(b); else next.set(a, [b]); };
    for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) { const k = y * W + x, a = val(k) < 0, b = val(k + 1) < 0, c = val(k + W + 1) < 0, d = val(k + W) < 0; if (a === b && b === c && c === d) continue;
      const T = () => cut(k, k + 1, x, y, 0), B = () => cut(k + W, k + W + 1, x, y + 1, 0), L = () => cut(k, k + W, x, y, 1), R = () => cut(k + 1, k + W + 1, x + 1, y, 1), n = (a ? 8 : 0) + (b ? 4 : 0) + (c ? 2 : 0) + (d ? 1 : 0); // open ground is kept on the same side all the way round
      switch (n) { case 8: link(L(), T()); break; case 4: link(T(), R()); break; case 2: link(R(), B()); break; case 1: link(B(), L()); break; case 12: link(L(), R()); break; case 6: link(T(), B()); break; case 3: link(R(), L()); break; case 9: link(B(), T()); break; case 14: link(L(), B()); break; case 13: link(B(), R()); break; case 11: link(R(), T()); break; case 7: link(T(), L()); break; case 10: link(L(), B()); link(R(), T()); break; case 5: link(T(), L()); link(B(), R()); break; } }
    const loops = []; for (const s of next.keys()) { let q = next.get(s); while (q && q.length) { const loop = [pts.get(s)]; let cur = q.pop(); while (cur !== s && cur != null) { loop.push(pts.get(cur)); const m = next.get(cur); cur = m && m.pop(); } if (loop.length > 3) loops.push(loop); q = next.get(s); } } return loops;
  }

  // ---------- colours ----------
  const rgb = (s) => { const n = parseInt(s.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const LOOK = {
    colour: { deep: '#453f3a', rock: '#665c52', lip: '#94846f', floor: ['#9d8c70', '#b7a585', '#c9b897'], foot: '#5e5140', wet: '#6f6753', wall: '#15100d', crack: 'rgba(18,13,10,0.55)', crackLit: 'rgba(214,196,164,0.13)', stone: ['#93866f', '#a89a80', '#7c715f'], water: ['#5fa7b5', '#2f7f9d', '#154b69'], rim: '#cfe6e2', crust: '#3a1d14', lava: ['#8f2410', '#e8621a', '#ffd35c'], glow: '#ff8a34', pit: ['#4b4038', '#211a17', '#060505'], relief: 1, shade: 0.62 },
    parchment: { deep: '#c4b088', rock: '#c0ab80', lip: '#dccba2', floor: ['#eadcb9', '#f2e7ca', '#f7efd8'], foot: '#c3ae84', wet: '#d3c6a0', wall: '#2e2014', crack: 'rgba(62,42,24,0.6)', crackLit: 'rgba(255,250,232,0.25)', stone: ['#d9c9a2', '#e6d8b4', '#c7b58c'], water: ['#b5cbc6', '#8fb0b1', '#6a9096'], rim: '#f4f3e4', crust: '#7a4028', lava: ['#b5532a', '#dc7a35', '#ffcf72'], glow: '#e08a4a', pit: ['#8a7657', '#4a3a2a', '#1d1712'], relief: 0.62, shade: 0.4 },
  };
  const TINT = { mine: { colour: { floor: ['#8b7758', '#a48e6c', '#b6a17e'], rock: '#5e5043', lip: '#8f785d', deep: '#433a33' } }, dragon: { colour: { floor: ['#8d7564', '#a88f79', '#bba48c'], rock: '#574641', lip: '#8d6f60', deep: '#40342f' } }, dungeon: { colour: { floor: ['#98917f', '#aca593', '#bdb7a5'], rock: '#58565a', lip: '#85827f', deep: '#403f42' } } };
  const paints = {}; const paintOf = (theme, kind) => { const key = theme + kind; if (paints[key]) return paints[key]; const p = Object.assign({}, LOOK[theme], (TINT[kind] || {})[theme]), o = {}; for (const k in p) o[k] = Array.isArray(p[k]) ? p[k].map(rgb) : /^#/.test(p[k]) ? rgb(p[k]) : p[k]; o.css = p; return (paints[key] = o); };

  // ---------- the painting ----------
  function paint(S, r) { // r = [x0, y0, x1, y1] in feet
    const { W, H, f, px, P, water, lava, chasm, ox, oy } = S, x0 = Math.max(0, Math.floor(r[0] * px)), y0 = Math.max(0, Math.floor(r[1] * px)), x1 = Math.min(S.sheet.width, Math.ceil(r[2] * px)), y1 = Math.min(S.sheet.height, Math.ceil(r[3] * px)), w = x1 - x0, h = y1 - y0; if (w < 1 || h < 1) return;
    const { rock, soil } = grains(), M = 1, mw = w + M * 2, HT = new Float32Array(mw * (h + M * 2)), D = new Float32Array(HT.length), wall = sampler(f, W, H), g = (t, x, y) => t[((y * GS) & 511) * GN + ((x * GS) & 511)];
    const wt = water && sampler(water, W, H), lv = lava && sampler(lava, W, H), ch = chasm && sampler(chasm, W, H);
    for (let j = 0; j < h + 2; j++) for (let i = 0; i < mw; i++) { const x = (x0 + i - M + 0.5) / px, y = (y0 + j - M + 0.5) / px, d = wall(x, y), k = j * mw + i, X = x + ox, Y = y + oy; D[k] = d;
      if (d > 0) { const n = g(rock, X, Y), q = d + (n - 0.5) * 3.4; HT[k] = smooth(0, 2.1, d) * 3.6 + smooth(4.2, 6, q) * 2.2 + smooth(9, 12, q) * 1.8 + n * (d < 16 ? 2.7 : 1.7); } else HT[k] = g(soil, X, Y) * 1.5 + smooth(-2.4, 0, d) * 0.5; }
    const img = S.ctx.createImageData(w, h), o = img.data, F0 = P.floor[0], F1 = P.floor[1], F2 = P.floor[2], sh = 2.4; let R, G, B; const to = (c, t) => { R += (c[0] - R) * t; G += (c[1] - G) * t; B += (c[2] - B) * t; };
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = (j + 1) * mw + i + 1, d = D[k], x = (x0 + i + 0.5) / px, y = (y0 + j + 0.5) / px, X = x + ox, Y = y + oy; let lit = clamp((HT[k + mw + 1] - HT[k - mw - 1]) * px * 0.36, -1.3, 1.3) * P.relief; // light falls from the top left
      if (d > 0) { const n = g(rock, X * 0.43 + 31, Y * 0.43), t = smooth(1, 9, d + n * 4), e = smooth(9, 30, d + n * 7); R = P.lip[0]; G = P.lip[1]; B = P.lip[2]; to(P.rock, t); to(P.deep, e); lit *= 1 - e * 0.62; const v = 1 + lit * 0.3 + (n - 0.55) * 0.12; R *= v; G *= v; B *= v; }
      else { const a = g(soil, X * 0.5, Y * 0.5), b = clamp((a - 0.32) / 0.36, 0, 1); if (b < 0.5) { R = F0[0]; G = F0[1]; B = F0[2]; to(F1, b * 2); } else { R = F1[0]; G = F1[1]; B = F1[2]; to(F2, b * 2 - 1); } const v = 1 + lit * 0.2; R *= v; G *= v; B *= v;
        // the foot of the wall is dark, and the wall throws a shadow to the lower right
        to(P.foot, Math.exp(d / 2.6) * 0.55); let s = 0; for (let q = 1; q <= 3; q++) if (wall(x - q * sh * 0.62, y - q * sh * 0.62) > 0) s += 0.34 - q * 0.05; if (s) { const c = 1 - Math.min(1, s) * P.shade * 0.62; R *= c; G *= c * 1.005; B *= c * 1.02; }
        if (ch) { const c = ch(x, y); if (c < 1.6) { const q = -c + (g(rock, X, Y) - 0.5) * 2.2; if (q > 0) { const step = Math.floor(q / 1.9) + smooth(0.55, 1, (q / 1.9) % 1), t = clamp(step / 3 + 0.12, 0, 1); R = P.pit[0][0]; G = P.pit[0][1]; B = P.pit[0][2]; to(P.pit[1], clamp(t * 2, 0, 1)); to(P.pit[2], clamp(t * 2 - 1, 0, 1)); const v = 1 + clamp((ch(x - 0.7, y - 0.7) - c) * -0.25, -0.35, 0.35) * (1 - t); R *= v; G *= v; B *= v; } else to(P.foot, 0.4 * smooth(1.6, 0, c)); } }
        if (wt) { const c = wt(x, y); if (c < 2.2) { if (c > 0) to(P.wet, smooth(2.2, 0.2, c) * 0.72); else { const q = -c + (a - 0.5) * 2, t = smooth(0, 7.5, q); to(P.water[0], 0.62 + smooth(0, 1.4, -c) * 0.3); to(P.water[1], smooth(0.4, 4, q) * 0.95); to(P.water[2], t * 0.92); const rip = Math.sin((x * 0.42 + y * 0.9 + noise(x / 5, y / 5) * 9) * 1.35); if (rip > 0.93) to(P.rim, (rip - 0.93) * 2.2); if (s) { R *= 0.86; G *= 0.88; B *= 0.9; } } } }
        if (lv) { const c = lv(x, y); if (c < 9) { if (c > 0) { to(P.glow, Math.exp(-c / 2.6) * 0.55); } else { const m = ridge(X / 5.2 + noise(X / 9, Y / 9) * 1.6, Y / 5.2), q = ridge(X / 2.1, Y / 2.1 + 9), heat = clamp(m * 1.25 - 0.32 + (q - 0.5) * 0.22 + smooth(-2.4, 0, c) * 0.1, 0, 1); R = P.crust[0]; G = P.crust[1]; B = P.crust[2]; to(P.lava[0], smooth(0.2, 0.52, heat)); to(P.lava[1], smooth(0.48, 0.74, heat)); to(P.lava[2], smooth(0.76, 0.95, heat)); } } } }
      const p = (j * w + i) * 4; o[p] = R; o[p + 1] = G; o[p + 2] = B; o[p + 3] = 255; }
    S.ctx.putImageData(img, x0, y0);
  }

  // cracks in the rock, stones at the foot of the wall: drawn as shapes so they stay sharp close up
  function dress(S, g, cols, rows) {
    const wall = sampler(S.f, S.W, S.H), hz = [S.water, S.lava, S.chasm].filter(Boolean).map((f) => sampler(f, S.W, S.H)), hash = U.hash2, cracks = [], stones = [[], [], []], floorCracks = new Path2D(), dots = [];
    const slope = (x, y) => { const a = wall(x + 0.8, y) - wall(x - 0.8, y), b = wall(x, y + 0.8) - wall(x, y - 0.8), l = Math.hypot(a, b) || 1; return [a / l, b / l]; };
    const line = (x, y, a, len, w, s) => { const n = Math.max(3, Math.round(len / 1.3)), L = [], R = []; for (let i = 0; i <= n; i++) { const t = i / n, q = w * (1 - t) * (0.6 + hash(i, s, 3) * 0.8) + 0.03; L.push([x - Math.sin(a) * q, y + Math.cos(a) * q]); R.push([x + Math.sin(a) * q, y - Math.cos(a) * q]); a += (hash(i, s, 4) - 0.5) * 1.15; x += Math.cos(a) * len / n; y += Math.sin(a) * len / n; } return L.concat(R.reverse()); };
    const add = (p, l) => { p.moveTo(l[0][0], l[0][1]); for (let i = 1; i < l.length; i++) p.lineTo(l[i][0], l[i][1]); p.closePath(); }, crackPath = new Path2D(), size = S.kind === 'dungeon' ? 0.45 : 1;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const c = g[j * cols + i], x = (i + hash(i, j, 11)) * CS, y = (j + hash(i, j, 12)) * CS, d = wall(x, y), s = i * 131 + j * 7;
      if (c === ROCK) { if (d > 0.4 && d < 7.5 && hash(i, j, 13) < 0.62 * size) { const [a, b] = slope(x, y), away = Math.atan2(b, a), x2 = x - a * Math.max(0, d - 0.7), y2 = y - b * Math.max(0, d - 0.7); add(crackPath, line(x2, y2, away + (hash(i, j, 14) - 0.5) * 1.2, 3 + hash(i, j, 15) * 9, 0.2 + hash(i, j, 16) * 0.24, s)); } else if (d > 7 && hash(i, j, 13) < 0.13) add(crackPath, line(x, y, hash(i, j, 14) * 6.28, 4 + hash(i, j, 15) * 8, 0.13, s)); }
      if (c !== FLOOR) continue;
      for (let k = 0; k < 4; k++) { const X = (i + hash(i, j, 20 + k)) * CS, Y = (j + hash(i, j, 30 + k)) * CS, e = wall(X, Y); if (e > -0.35 || hz.some((q) => q(X, Y) < 0.5)) continue; const near = e > -3.2; if (hash(i, j, 40 + k) > (near ? 0.6 : 0.075) * size) continue; const r = (near ? 0.28 + hash(i, j, 50 + k) * 0.62 : 0.18 + hash(i, j, 50 + k) * 0.3) * Math.min(1, -e / 0.9), n = 6, l = [], tu = hash(i, j, 60 + k) * 6; for (let q = 0; q < n; q++) { const a = tu + q / n * 6.283, m = r * (0.72 + hash(q, s + k, 5) * 0.5); l.push([X + Math.cos(a) * m, Y + Math.sin(a) * m * 0.86]); } stones[(hash(i, j, 70 + k) * 3) | 0].push(l); }
      if (hash(i, j, 17) < 0.045 && d < -3.5 && !hz.some((q) => q(x, y) < 3)) add(floorCracks, line(x, y, hash(i, j, 18) * 6.28, 3 + hash(i, j, 19) * 6, 0.09, s));
      if (hash(i, j, 21) < 0.5) dots.push([x, y, 0.1 + hash(i, j, 22) * 0.16]); }
    S.cracks = crackPath; S.floorCracks = floorCracks; S.dots = new Path2D(); for (const [x, y, r] of dots) if (wall(x, y) < -0.5 && !hz.some((q) => q(x, y) < 0.3)) { S.dots.moveTo(x + r, y); S.dots.arc(x, y, r, 0, 7); }
    S.stones = stones.map((l) => { const p = new Path2D(), sh = new Path2D(), li = new Path2D(); for (const q of l) { add(p, q); add(sh, q.map(([x, y]) => [x + 0.22, y + 0.26])); li.moveTo(q[3][0], q[3][1]); li.lineTo(q[4][0], q[4][1]); li.lineTo(q[5][0], q[5][1]); } return { p, sh, li }; });
  }

  const L = MA.CaveLook = {
    field, far, noise, ridge, grains,
    // how far a spot (in feet) is from the rock: for anything else that needs the same wall
    wall(cave, kind, grid) { const { cols, rows } = cave, g = grid || MA.Cave.dec(cave.grid, cols * rows), t = new Uint8Array(g.length); for (let i = 0; i < t.length; i++) t[i] = g[i] !== ROCK ? 1 : 0; return sampler(field(cols, rows, t, CRAG[kind] || 1, (cave.seed || 1) % 1000), cols * F + 1, rows * F + 1); },
    build(ed) {
      const c = ed.cave, g = ed.g, { cols, rows } = c, seed = (c.seed || 1) % 1000, theme = (ed.world && ed.world.settings.theme) === 'colour' ? 'colour' : 'parchment', kind = MA.caveKind(ed.marker), W = cols * F + 1, H = rows * F + 1, t0 = performance.now(); let S = ed.look, part = null;
      if (S && S.cave === c && S.cols === cols && S.rows === rows && S.seed === seed && S.theme === theme && S.kind === kind) { let x0 = cols, y0 = rows, x1 = -1, y1 = -1; for (let i = 0; i < g.length; i++) if (g[i] !== S.g[i]) { const x = i % cols, y = (i / cols) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } if (x1 < 0) return S; part = [Math.max(0, x0 - 7), Math.max(0, y0 - 7), Math.min(cols, x1 + 8), Math.min(rows, y1 + 8)]; }
      else { const px = Math.min(3, Math.sqrt(2.6e6 / (c.W * c.H))), sheet = document.createElement('canvas'); sheet.width = Math.ceil(c.W * px); sheet.height = Math.ceil(c.H * px); S = ed.look = { cave: c, cols, rows, seed, theme, kind, px, sheet, ctx: sheet.getContext('2d'), W, H, P: paintOf(theme, kind), ox: (seed % 61) * 2.1, oy: (seed % 53) * 1.9 }; }
      const area = part && [part[0] * F, part[1] * F, part[2] * F, part[3] * F], crag = CRAG[kind] || 1, open = new Uint8Array(g.length); for (let i = 0; i < g.length; i++) open[i] = g[i] !== ROCK ? 1 : 0; S.g = g.slice(); S.f = field(cols, rows, open, crag, seed, part && S.f, area);
      for (const [k, v] of [['water', WATER], ['lava', LAVA], ['chasm', CHASM]]) { const had = S[k]; S[k] = g.includes(v) ? field(cols, rows, spread(g, cols, rows, v), 0.8, seed + v * 31, had && part ? had : null, had && part ? area : null) : null; }
      paint(S, part ? [part[0] * CS, part[1] * CS, part[2] * CS, part[3] * CS] : [0, 0, c.W, c.H]); const path = MA.Cave.toPath;
      const edge = outline(S.f, W, H, 0); S.floor = path(edge); S.hasFloor = edge.length > 0;
      // the wall line is thick here and thin there: the space between the wall and a second, wandering line inside the rock
      const thick = new Float32Array(S.f.length); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = y * W + x, d = S.f[k]; thick[k] = d < 4 ? d - 0.25 - noise(x / 6 + seed, y / 6) * 1.05 : d; } S.band = path(edge.concat(outline(thick, W, H, 0)));
      S.ledge = new Path2D(); for (const l of outline(S.f, W, H, 6.2)) { let on = false; for (let i = 0; i < l.length; i++) { const [x, y] = l[i], show = noise(x / 8 + 9, y / 8 + seed) > 0.52; if (show && on) S.ledge.lineTo(x, y); else if (show) S.ledge.moveTo(x, y); on = show; } }
      for (const k of ['water', 'lava', 'chasm']) S[k + 'Edge'] = S[k] ? path(outline(S[k], W, H, 0)) : new Path2D(); dress(S, g, cols, rows); S.ms = performance.now() - t0; return S;
    },
    draw(ed, ctx, z) {
      const S = ed.look, c = ed.cave, p = S.P.css, ink = S.theme === 'parchment'; ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(S.sheet, 0, 0, c.W, c.H); ctx.lineJoin = ctx.lineCap = 'round';
      // the grit of the stone, once the painting is stretched
      if (z > S.px * 0.9) { if (!L.grit) { const n = 256, q = L.grit = document.createElement('canvas'); q.width = q.height = n; const x = q.getContext('2d'), d = x.createImageData(n, n); for (let i = 0; i < n * n; i++) { const v = (table[i % (TN * TN)] * 0.6 + table[(i * 7 + 91) % (TN * TN)] * 0.4) > 0.5 ? 255 : 0; d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v; d.data[i * 4 + 3] = 5 + table[(i * 3) % (TN * TN)] * 13; } x.putImageData(d, 0, 0); } ctx.save(); const k = 1 / 7; ctx.scale(k, k); ctx.globalAlpha = clamp((z / S.px - 0.9) * 0.8, 0, 1); ctx.fillStyle = ctx.createPattern(L.grit, 'repeat'); ctx.fillRect(0, 0, c.W / k, c.H / k); ctx.restore(); }
      ctx.save(); ctx.translate(0.28, 0.32); ctx.fillStyle = p.crackLit; ctx.fill(S.cracks); ctx.restore(); ctx.fillStyle = p.crack; ctx.fill(S.cracks); ctx.strokeStyle = p.crack; ctx.lineWidth = 0.34; ctx.globalAlpha = 0.7; ctx.stroke(S.ledge); ctx.globalAlpha = 1;
      ctx.save(); ctx.clip(S.floor, 'evenodd'); ctx.lineWidth = Math.max(0.35, 0.8 / z); if (S.chasm) { ctx.strokeStyle = p.wall; ctx.globalAlpha = 0.75; ctx.stroke(S.chasmEdge); } if (S.water) { ctx.strokeStyle = p.rim; ctx.globalAlpha = 0.5; ctx.stroke(S.waterEdge); } if (S.lava) { ctx.strokeStyle = p.lava[2]; ctx.globalAlpha = 0.8; ctx.stroke(S.lavaEdge); } ctx.restore();
      if (z > 1.1) { ctx.globalAlpha = clamp((z - 1.1) / 1.4, 0, 1); ctx.fillStyle = p.crack; ctx.save(); ctx.globalAlpha *= 0.4; ctx.fill(S.dots); ctx.fill(S.floorCracks); ctx.restore(); S.stones.forEach((s, i) => { ctx.fillStyle = 'rgba(25,16,8,0.4)'; ctx.fill(s.sh); ctx.fillStyle = p.stone[i]; ctx.fill(s.p); ctx.strokeStyle = 'rgba(255,248,228,0.4)'; ctx.lineWidth = 0.12; ctx.stroke(s.li); ctx.strokeStyle = ink ? 'rgba(46,32,20,0.75)' : 'rgba(30,21,14,0.65)'; ctx.lineWidth = 0.13; ctx.stroke(s.p); }); ctx.globalAlpha = 1; }
      ctx.fillStyle = p.wall; ctx.fill(S.band, 'evenodd'); ctx.restore();
    },
  };

  // ---------- loose rock, as it looks from above: L.feature(ctx, o, z) draws it around 0, 0 and says so, or leaves it to cave.js ----------
  const lump = (n, r, s, k, sq = 1) => { const p = []; for (let i = 0; i < n; i++) { const a = (i + (U.hash2(i, s, k) - 0.5) * 0.7) / n * 6.283, m = r * (0.76 + U.hash2(i, s, k + 1) * 0.36); p.push([Math.cos(a) * m, Math.sin(a) * m * sq]); } return p; };
  const shape = (ctx, p, x, y, q = 1) => { ctx.beginPath(); p.forEach((v, i) => ctx[i ? 'lineTo' : 'moveTo'](x + v[0] * q, y + v[1] * q)); ctx.closePath(); };
  L.feature = function (ctx, o, z, ink) {
    if (!/^(stalagmites|rubble|boulder|pillar)$/.test(o.type)) return false; const w = o.w, h = o.h, m = Math.min(w, h), s = U.hashStr(o.id) % 997, H = (i, k) => U.hash2(i, s, k), a = o.rot || 0, c = Math.cos(a), n = Math.sin(a), lx = -(c + n) * 0.7071, ly = (n - c) * 0.7071, line = Math.max(0.1, 0.8 / z); ctx.lineJoin = 'round'; // lx, ly: where the light comes from, seen by a turned thing
    const stone = (x, y, r, col, k, sq) => { const p = lump(r > m * 0.25 ? 11 : 7, r, s + k, k, sq); ctx.fillStyle = 'rgba(20,13,7,0.35)'; shape(ctx, p, x - lx * r * 0.28, y - ly * r * 0.28, 1.04); ctx.fill(); ctx.fillStyle = U.shade(col, -0.2); shape(ctx, p, x, y); ctx.fill(); ctx.save(); ctx.clip(); ctx.fillStyle = col; shape(ctx, p, x + lx * r * 0.2, y + ly * r * 0.2, 0.86); ctx.fill(); ctx.fillStyle = U.shade(col, 0.2); shape(ctx, p, x + lx * r * 0.36, y + ly * r * 0.36, 0.52); ctx.fill(); ctx.strokeStyle = 'rgba(40,28,18,0.4)'; ctx.lineWidth = line * 0.7; ctx.beginPath(); const e = p[(k + 2) % p.length], f = p[(k + 5) % p.length]; ctx.moveTo(x + e[0], y + e[1]); ctx.lineTo(x + e[0] * 0.2 + r * 0.1, y + e[1] * 0.2); ctx.lineTo(x + f[0] * 0.75, y + f[1] * 0.75); ctx.stroke(); ctx.restore(); ctx.strokeStyle = ink; ctx.lineWidth = line; shape(ctx, p, x, y); ctx.stroke(); };
    // a stone that grew drop by drop: rings that climb to a pale tip
    const drip = (x, y, r, col, k, tall) => { const p = lump(12, r, s + k, k + 3); ctx.fillStyle = 'rgba(20,13,7,0.35)'; shape(ctx, p, x - lx * r * tall, y - ly * r * tall, 0.8); ctx.fill(); shape(ctx, p, x - lx * r * 0.3, y - ly * r * 0.3, 1); ctx.fill(); for (let i = 0; i < 5; i++) { const t = i / 5; ctx.fillStyle = U.shade(col, -0.22 + t * 0.72); shape(ctx, p, x + lx * r * t * 0.3, y + ly * r * t * 0.3, 1 - t * 0.92); ctx.fill(); if (!i) { ctx.strokeStyle = ink; ctx.lineWidth = line; ctx.stroke(); } } };
    if (o.type === 'boulder') stone(0, 0, m / 2, o.color || '#9a8f80', 1); else if (o.type === 'rubble') { for (let i = 0; i < 10; i++) stone((H(i, 1) - 0.5) * w * 0.82, (H(i, 2) - 0.5) * h * 0.82, m * (0.055 + H(i, 3) ** 2 * 0.15), o.color || ['#a39887', '#92877a', '#b1a693'][i % 3], i + 2, 0.85); }
    else if (o.type === 'pillar') { drip(0, 0, m / 2, o.color || '#8b8071', 1, 0.5); ctx.fillStyle = U.shade(o.color || '#8b8071', 0.12); shape(ctx, lump(9, m * 0.2, s, 9), lx * m * 0.06, ly * m * 0.06); ctx.fill(); ctx.strokeStyle = 'rgba(40,28,18,0.55)'; ctx.lineWidth = line * 0.8; ctx.stroke(); }
    else { const l = []; for (let i = 0; i < 7; i++) l.push([(H(i, 1) - 0.5) * w * 0.74, (H(i, 2) - 0.5) * h * 0.74, m * (0.08 + H(i, 3) * 0.13), i]); l.sort((p, q) => p[2] - q[2]); for (const [x, y, r, i] of l) drip(x, y, r, o.color || '#ab9e88', i, 0.8); }
    return true;
  };

  // ---------- the Cave View ----------
  const E = MA.CaveEditor && MA.CaveEditor.prototype; if (!E) return;
  E.buildGeom = function () { const S = L.build(this); return (this.geom = { floor: S.floor, water: S.waterEdge, lava: S.lavaEdge, chasm: S.chasmEdge, hasFloor: S.hasFloor, theme: S.theme, ms: S.ms }); };
  E.drawBackground = function (ctx, z) {
    const c = this.cave, theme = (this.world && this.world.settings.theme) === 'colour' ? 'colour' : 'parchment'; if (!this.geom || this.geom.theme !== theme || !this.look || this.look.cave !== c) this.buildGeom();
    if (!this.layerOn('rock')) { ctx.fillStyle = this.pal.rock; ctx.fillRect(0, 0, c.W, c.H); return; } L.draw(this, ctx, z);
  };
})(window.MA);
