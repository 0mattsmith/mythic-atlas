/* D&D Map Builder - read a hand-drawn map (photo or scan) and find its land, terrain, rivers, roads, settlements and names.
   Pure image analysis, no network: MA.SketchDetect.analyze(img, opts) -> result used by the import review (sketch-import.js). */
'use strict';
(function (MA) {
  const SD = MA.SketchDetect = {};
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];

  // ---------------------------------------------------------------- small image helpers
  // chamfer distance (in px) from every pixel to the nearest pixel where seed[i] is set
  function dist(seed, w, h) {
    const D = new Float32Array(w * h); const BIG = 1e9;
    for (let i = 0; i < w * h; i++) D[i] = seed[i] ? 0 : BIG;
    const a = 1, b = 1.4142;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; let d = D[i]; if (!d) continue;
      if (x > 0 && D[i - 1] + a < d) d = D[i - 1] + a; if (y > 0) { const j = i - w; if (D[j] + a < d) d = D[j] + a; if (x > 0 && D[j - 1] + b < d) d = D[j - 1] + b; if (x < w - 1 && D[j + 1] + b < d) d = D[j + 1] + b; } D[i] = d; }
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; let d = D[i]; if (!d) continue;
      if (x < w - 1 && D[i + 1] + a < d) d = D[i + 1] + a; if (y < h - 1) { const j = i + w; if (D[j] + a < d) d = D[j] + a; if (x < w - 1 && D[j + 1] + b < d) d = D[j + 1] + b; if (x > 0 && D[j - 1] + b < d) d = D[j - 1] + b; } D[i] = d; }
    return D;
  }
  // connected components of mask (Uint8 0/1); returns { lab: Int32Array (-1 = none), n }
  function label(mask, w, h, eight) {
    const lab = new Int32Array(w * h).fill(-1); const st = new Int32Array(w * h); let n = 0; const nb = eight ? N8 : N4;
    for (let s = 0; s < w * h; s++) { if (!mask[s] || lab[s] >= 0) continue; let sp = 0; st[sp++] = s; lab[s] = n;
      while (sp) { const c = st[--sp]; const cx = c % w, cy = (c / w) | 0; for (const [dx, dy] of nb) { const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (mask[j] && lab[j] < 0) { lab[j] = n; st[sp++] = j; } } }
      n++; }
    return { lab, n };
  }
  // components of equal keys (255 = empty)
  function labelBy(key, w, h, eight) {
    const lab = new Int32Array(w * h).fill(-1); const st = new Int32Array(w * h); let n = 0; const nb = eight ? N8 : N4;
    for (let s = 0; s < w * h; s++) { if (key[s] === 255 || lab[s] >= 0) continue; const k = key[s]; let sp = 0; st[sp++] = s; lab[s] = n;
      while (sp) { const c = st[--sp]; const cx = c % w, cy = (c / w) | 0; for (const [dx, dy] of nb) { const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (key[j] === k && lab[j] < 0) { lab[j] = n; st[sp++] = j; } } }
      n++; }
    return { lab, n };
  }
  // mean of a float image over a (2r+1)^2 window
  function boxMean(v, w, h, r) {
    const I = new Float64Array((w + 1) * (h + 1)); for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += v[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s; } }
    const out = new Float32Array(w * h); for (let y = 0; y < h; y++) { const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1); for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1); out[y * w + x] = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0)); } }
    return out;
  }
  // box filter fraction of mask over a (2r+1)^2 window (integral image)
  function boxFrac(mask, w, h, r) {
    const I = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += mask[y * w + x] ? 1 : 0; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s; } }
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) { const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1); for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      out[y * w + x] = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0)); } }
    return out;
  }
  // multi-source BFS: every pixel with val[i] === 255 takes the value of the nearest pixel that has one
  function propagate(val, w, h) {
    const q = new Int32Array(w * h); let qh = 0, qt = 0;
    for (let i = 0; i < w * h; i++) if (val[i] !== 255) q[qt++] = i;
    while (qh < qt) { const c = q[qh++]; const cx = c % w, cy = (c / w) | 0; for (const [dx, dy] of N4) { const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (val[j] === 255) { val[j] = val[c]; q[qt++] = j; } } }
    return val;
  }
  function percentile(arr, p) { if (!arr.length) return 0; const a = Float32Array.from(arr).sort(); return a[Math.min(a.length - 1, Math.floor(p * (a.length - 1)))]; }
  // Ramer-Douglas-Peucker
  function simplify(pts, eps) {
    if (pts.length < 3) return pts.slice(); const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1; const st = [[0, pts.length - 1]];
    while (st.length) { const [a, b] = st.pop(); const [ax, ay] = pts[a], [bx, by] = pts[b]; const L = Math.hypot(bx - ax, by - ay) || 1e-9; let md = -1, mi = -1;
      for (let k = a + 1; k < b; k++) { const d = Math.abs((bx - ax) * (ay - pts[k][1]) - (ax - pts[k][0]) * (by - ay)) / L; if (d > md) { md = d; mi = k; } }
      if (md > eps) { keep[mi] = 1; st.push([a, mi], [mi, b]); } }
    return pts.filter((_, k) => keep[k]);
  }
  // Zhang-Suen thinning of a binary sub image (Uint8, 1 = ink); in place
  function thin(B, w, h) {
    const P = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : B[y * w + x]); let changed = true; const del = [];
    for (let it = 0; changed && it < 60; it++) { changed = false;
      for (let pass = 0; pass < 2; pass++) { del.length = 0;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (!B[y * w + x]) continue;
          const p2 = P(x, y - 1), p3 = P(x + 1, y - 1), p4 = P(x + 1, y), p5 = P(x + 1, y + 1), p6 = P(x, y + 1), p7 = P(x - 1, y + 1), p8 = P(x - 1, y), p9 = P(x - 1, y - 1);
          const bn = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9; if (bn < 2 || bn > 6) continue;
          const an = (!p2 && p3) + (!p3 && p4) + (!p4 && p5) + (!p5 && p6) + (!p6 && p7) + (!p7 && p8) + (!p8 && p9) + (!p9 && p2); if (an !== 1) continue;
          if (pass === 0 ? (p2 * p4 * p6 || p4 * p6 * p8) : (p2 * p4 * p8 || p2 * p6 * p8)) continue; del.push(y * w + x); }
        if (del.length) { changed = true; for (const i of del) B[i] = 0; } } }
    return B;
  }
  // polylines from a thinned skeleton: longest path first, then the longer branches
  function skeletonPaths(S, w, h, minLen) {
    const out = []; const alive = S;
    const nbrs = (c) => { const cx = c % w, cy = (c / w) | 0; const r = []; for (const [dx, dy] of N8) { const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (alive[j]) r.push(j); } return r; };
    const bfs = (s) => { const prev = new Map([[s, -1]]); const q = [s]; let last = s; for (let k = 0; k < q.length; k++) { const c = q[k]; last = c; for (const j of nbrs(c)) if (!prev.has(j)) { prev.set(j, c); q.push(j); } } return { far: last, prev, size: q.length }; };
    for (let guard = 0; guard < 40; guard++) {
      let s = -1; for (let i = 0; i < w * h; i++) if (alive[i]) { s = i; break; } if (s < 0) break;
      const A = bfs(s); if (A.size < minLen) { for (const k of A.prev.keys()) alive[k] = 0; continue; }
      const B = bfs(A.far); const path = []; let c = B.far; while (c >= 0) { path.push(c); c = B.prev.get(c); }
      if (path.length >= minLen) out.push(path.map((k) => [k % w, (k / w) | 0]));
      for (const k of path) { alive[k] = 0; const cx = k % w, cy = (k / w) | 0; for (const [dx, dy] of N8) { const X = cx + dx, Y = cy + dy; if (X >= 0 && Y >= 0 && X < w && Y < h) alive[Y * w + X] = 0; } }
    }
    return out;
  }

  // ---------------------------------------------------------------- colour helpers
  // hue classes for coloured pens / paint: returns a short key
  function hueClass(r, g, b, dk) {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn || 1e-6; let H;
    if (mx === r) H = ((g - b) / d) % 6; else if (mx === g) H = (b - r) / d + 2; else H = (r - g) / d + 4; H *= 60; if (H < 0) H += 360;
    if (H >= 170 && H < 255) return 'blue';
    if (H >= 255 && H < 330) return 'purple';
    if (H >= 330 || H < 14) return 'red';
    if (H < 44) return dk > 0.3 && (mx - mn) / mx < 0.75 ? 'brown' : 'orange';
    if (H < 68) return dk > 0.42 ? 'olive' : 'yellow';
    return 'green';
  }
  const CLASSES = ['blue', 'purple', 'red', 'brown', 'orange', 'olive', 'yellow', 'green'];
  SD.CLASSES = CLASSES;

  // ---------------------------------------------------------------- main
  // img: HTMLImageElement / canvas. opts: { sensitivity 0..1, gaps -1 (auto) or px, crop: 'auto' | 'none' }
  SD.analyze = function (img, opts = {}) {
    const t0 = performance.now();
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    const sens = clamp(opts.sensitivity == null ? 0.5 : opts.sensitivity, 0, 1);
    // 1. working copy, long side ~900 px
    const LONG = 900; let f0 = Math.min(1, LONG / Math.max(iw, ih)); let W0 = Math.max(8, Math.round(iw * f0)), H0 = Math.max(8, Math.round(ih * f0));
    const c0 = document.createElement('canvas'); c0.width = W0; c0.height = H0; const x0 = c0.getContext('2d', { willReadFrequently: true }); x0.fillStyle = '#fff'; x0.fillRect(0, 0, W0, H0); x0.drawImage(img, 0, 0, W0, H0);
    let px = x0.getImageData(0, 0, W0, H0).data;
    // 2. crop to the paper (photos) and to a drawn frame
    let crop = { x: 0, y: 0, w: W0, h: H0 };
    if (opts.crop !== 'none') { crop = findPaper(px, W0, H0); const fr = findFrame(px, W0, H0, crop, sens); if (fr) crop = fr; }
    // a finished or coloured map is read by its colours; a drawing on paper by its pen lines
    const kind = opts.kind === 'map' || opts.kind === 'drawing' ? opts.kind : looksPainted(px, W0, H0, crop) ? 'map' : 'drawing';
    if (kind === 'map') return paintedMap(px, W0, H0, crop, f0, iw, ih, opts, t0, img);
    const w = crop.w, h = crop.h, N = w * h, U = Math.max(w, h);
    const R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N), L = new Float32Array(N);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = ((y + crop.y) * W0 + x + crop.x) * 4, i = y * w + x; R[i] = px[s] / 255; G[i] = px[s + 1] / 255; B[i] = px[s + 2] / 255; L[i] = 0.299 * R[i] + 0.587 * G[i] + 0.114 * B[i]; }
    px = null;
    // 3. paper colour and lighting: bright, low-colour pixels per block, smoothed
    const order = Float32Array.from(L).sort(); const paperL = Math.max(0.2, order[Math.floor(0.8 * (N - 1))]);
    let pr = 0, pg = 0, pb = 0, pc = 0; const lim = order[Math.floor(0.6 * (N - 1))]; for (let i = 0; i < N; i += 3) if (L[i] >= lim) { pr += R[i]; pg += G[i]; pb += B[i]; pc++; } pr /= pc; pg /= pc; pb /= pc;
    const BS = Math.max(10, Math.round(U / 36)); const bw = Math.ceil(w / BS), bh = Math.ceil(h / BS); const blk = new Float32Array(bw * bh).fill(-1);
    for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) { const vals = [];
      for (let y = by * BS; y < Math.min(h, by * BS + BS); y++) for (let x = bx * BS; x < Math.min(w, bx * BS + BS); x++) { const i = y * w + x; const r = R[i] / pr, g = G[i] / pg, b = B[i] / pb; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); if (mx > 0 && (mx - mn) / mx < 0.16) vals.push(L[i]); }
      if (vals.length > BS * BS * 0.15) blk[by * bw + bx] = percentile(vals, 0.9); }
    for (let pass = 0; pass < bw + bh; pass++) { let miss = 0; const nb = Float32Array.from(blk); for (let k = 0; k < bw * bh; k++) { if (blk[k] >= 0) continue; miss++; const bx = k % bw, by = (k / bw) | 0; let s = 0, c = 0; for (const [dx, dy] of N8) { const X = bx + dx, Y = by + dy; if (X < 0 || Y < 0 || X >= bw || Y >= bh) continue; const v = blk[Y * bw + X]; if (v >= 0) { s += v; c++; } } if (c) nb[k] = s / c; } blk.set(nb); if (!miss) break; }
    for (let k = 0; k < bw * bh; k++) if (blk[k] < 0) blk[k] = paperL;
    const blk2 = new Float32Array(bw * bh); for (let k = 0; k < bw * bh; k++) { const bx = k % bw, by = (k / bw) | 0; let m = blk[k]; for (const [dx, dy] of N8) { const X = bx + dx, Y = by + dy; if (X >= 0 && Y >= 0 && X < bw && Y < bh) m = Math.max(m, blk[Y * bw + X]); } blk2[k] = clamp(m, paperL * 0.45, 1); }
    const bg = new Float32Array(N); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const fx = clamp((x + 0.5) / BS - 0.5, 0, bw - 1), fy = clamp((y + 0.5) / BS - 0.5, 0, bh - 1); const X = Math.floor(fx), Y = Math.floor(fy), X1 = Math.min(bw - 1, X + 1), Y1 = Math.min(bh - 1, Y + 1), ax = fx - X, ay = fy - Y;
      bg[y * w + x] = (blk2[Y * bw + X] * (1 - ax) + blk2[Y * bw + X1] * ax) * (1 - ay) + (blk2[Y1 * bw + X] * (1 - ax) + blk2[Y1 * bw + X1] * ax) * ay; }
    // 4. per pixel: darkness, colour and colour class
    // ink threshold adapts to faint pencil: a share of the darkest strokes, but well above paper grain
    const dark = new Float32Array(N); for (let i = 0; i < N; i++) dark[i] = 1 - Math.min(1, L[i] / bg[i]);
    let tInk = 0.32 - 0.2 * sens; const tCol = 0.3 - 0.16 * sens;
    { const sample = []; for (let i = 0; i < N; i += 3) sample.push(dark[i]); const sorted = Float32Array.from(sample).sort(); const q = (p) => sorted[Math.floor(p * (sorted.length - 1))];
      const grain = Math.max(0.01, q(0.75) - q(0.25)); const top = q(0.995); var faint = top < 0.5; tInk = clamp(Math.min(tInk, top * (0.62 - 0.2 * sens)), grain * 3.2 + 0.02, 0.5); }
    const ink = new Uint8Array(N), col = new Uint8Array(N), cls = new Uint8Array(N).fill(255);
    for (let i = 0; i < N; i++) { const k = bg[i] / paperL; const r = R[i] / (pr * k), g = G[i] / (pg * k), b = B[i] / (pb * k); const mx = Math.max(r, g, b), mn = Math.min(r, g, b); const sat = mx > 0.05 ? (mx - mn) / mx : 0;
      const dk = dark[i];
      if (sat > tCol && mx > 0.12 && (mx - mn) > 0.1) { col[i] = 1; cls[i] = CLASSES.indexOf(hueClass(r, g, b, dk)); if (dk > tInk + 0.25 && sat < 0.45) ink[i] = 1; }
      else if (dk > tInk || dk > 0.62) ink[i] = 1; }
    // hysteresis: fainter pixels that continue a stroke join it, so broken pencil lines stay whole
    if (faint) { const q = []; for (let i = 0; i < N; i++) if (ink[i]) q.push(i); const weak = tInk * 0.55; for (let k = 0; k < q.length; k++) { const c = q[k], cx = c % w, cy = (c / w) | 0; for (const [dx, dy] of N8) { const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (!ink[j] && !col[j] && dark[j] > weak) { ink[j] = 1; q.push(j); } } } }
    // colour: thin pen strokes act like ink lines; broad areas are fills (sea, forests, deserts...)
    const colDen = boxFrac(col, w, h, Math.max(3, Math.round(U / 150)));
    const fill = new Uint8Array(N), stroke = new Uint8Array(N);
    for (let i = 0; i < N; i++) if (col[i] && colDen[i] > 0.62) fill[i] = 1;
    // small solid colour marks (a red dot for a town) are marks, not areas
    // one coloured patch = one colour: neighbouring warm shades (yellow/orange/brown/olive) are joined, then take the patch's main shade
    const FAM = [0, 1, 2, 3, 3, 3, 3, 4]; const fam = (c) => (c === 255 ? 255 : FAM[c]);
    { const fk = new Uint8Array(N).fill(255); for (let i = 0; i < N; i++) if (fill[i]) fk[i] = fam(cls[i]); const cf = labelBy(fk, w, h, true); const cn = new Int32Array(cf.n); for (let i = 0; i < N; i++) if (cf.lab[i] >= 0) cn[cf.lab[i]]++;
      const votes = new Int32Array(cf.n * 8); for (let i = 0; i < N; i++) if (cf.lab[i] >= 0) votes[cf.lab[i] * 8 + cls[i]]++; const main = new Uint8Array(cf.n); for (let l = 0; l < cf.n; l++) { let b = 0; for (let k = 1; k < 8; k++) if (votes[l * 8 + k] > votes[l * 8 + b]) b = k; main[l] = b; } for (let i = 0; i < N; i++) if (cf.lab[i] >= 0) cls[i] = main[cf.lab[i]]; const minF = (U * 0.022) ** 2; for (let i = 0; i < N; i++) if (cf.lab[i] >= 0 && cn[cf.lab[i]] < minF) fill[i] = 0; }
    // the soft rim of a coloured area belongs to the area
    { const dF = dist(fill, w, h); const near = (i) => { const x = i % w, y = (i / w) | 0; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (fill[j] && fam(cls[j]) === fam(cls[i])) return true; } return false; };
      const rim = []; for (let i = 0; i < N; i++) if (col[i] && !fill[i]) { if (dF[i] <= 3 && near(i)) rim.push(i); else stroke[i] = 1; } for (const i of rim) fill[i] = 1; }
    for (let i = 0; i < N; i++) if (ink[i] && !(fill[i] && !ink[i])) stroke[i] = 1;
    // drop specks of noise
    { const cc = label(stroke, w, h, true); const cnt = new Int32Array(cc.n); for (let i = 0; i < N; i++) if (cc.lab[i] >= 0) cnt[cc.lab[i]]++; const minP = Math.max(4, Math.round(N / 60000)); for (let i = 0; i < N; i++) if (cc.lab[i] >= 0 && cnt[cc.lab[i]] < minP) stroke[i] = 0;
 }
    const water = new Uint8Array(N); const BLUE = CLASSES.indexOf('blue'); for (let i = 0; i < N; i++) if (fill[i] && cls[i] === BLUE) water[i] = 1;
    const sw0 = (() => { const dI = dist(stroke.map((v) => 1 - v), w, h); const r = []; for (let i = 0; i < N; i += 7) if (stroke[i]) r.push(dI[i]); return Math.max(1, 2 * percentile(r, 0.75)); })();
    // dense hatching / shading counts as "filled" land, not as a wall between areas
    const strokeDen = boxFrac(stroke, w, h, Math.max(6, Math.round(U / 50)));
    const tex = new Uint8Array(N); { const cc = label(stroke, w, h, true); const n = cc.n, x0 = new Int32Array(n).fill(1e9), y0 = new Int32Array(n).fill(1e9), x1 = new Int32Array(n).fill(-1), y1 = new Int32Array(n).fill(-1), cnt = new Int32Array(n);
      for (let i = 0; i < N; i++) { const l = cc.lab[i]; if (l < 0) continue; cnt[l]++; const x = i % w, y = (i / w) | 0; if (x < x0[l]) x0[l] = x; if (x > x1[l]) x1[l] = x; if (y < y0[l]) y0[l] = y; if (y > y1[l]) y1[l] = y; }
      // ...but a long thin line (the coast) running through crowded symbols is still a wall
      const longLine = (l) => { const d = Math.hypot(x1[l] - x0[l], y1[l] - y0[l]); return d > U * 0.3 && cnt[l] < d * sw0 * 4; };
      const keep = new Uint8Array(n); for (let l = 0; l < n; l++) keep[l] = longLine(l) ? 1 : 0;
      for (let i = 0; i < N; i++) if (stroke[i] && strokeDen[i] > 0.42 && !keep[cc.lab[i]]) tex[i] = 1; }
    const wall = new Uint8Array(N); for (let i = 0; i < N; i++) wall[i] = stroke[i] && !tex[i] ? 1 : 0;
    // a coastline that runs off the page often stops just short of the edge: carry long lines on to the edge
    { const g = Math.max(6, Math.round(U * 0.015)); const cc = label(wall, w, h, true); const cnt = new Int32Array(cc.n); for (let i = 0; i < N; i++) if (cc.lab[i] >= 0) cnt[cc.lab[i]]++; const minC = U * 0.06; const add = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; const l = cc.lab[i]; if (l < 0 || cnt[l] < minC) continue;
        if (x < g) for (let X = 0; X < x; X++) add.push(y * w + X); if (w - 1 - x < g) for (let X = x + 1; X < w; X++) add.push(y * w + X);
        if (y < g) for (let Y = 0; Y < y; Y++) add.push(Y * w + x); if (h - 1 - y < g) for (let Y = y + 1; Y < h; Y++) add.push(Y * w + x); }
      for (const i of add) wall[i] = 1; }
    const dWall = dist(wall, w, h);
    // stroke width of the drawing
    const dIn = dist(wall.map((v) => 1 - v), w, h); const ridge = []; for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (!wall[i]) continue; const v = dIn[i]; if (v >= dIn[i - 1] && v >= dIn[i + 1] && v >= dIn[i - w] && v >= dIn[i + w]) ridge.push(v); }
    const sw = clamp(2 * percentile(ridge, 0.5), 1, U / 40);

    // 5. land and sea for a given gap-closing radius
    // closed outlines (islands, lakes) drawn in an area are not symbols of land
    const WB = label(wall, w, h, true); const closedB = new Uint8Array(WB.n);
    { const n = WB.n, x0 = new Int32Array(n).fill(1e9), y0 = new Int32Array(n).fill(1e9), x1 = new Int32Array(n).fill(-1), y1 = new Int32Array(n).fill(-1), cnt = new Int32Array(n);
      for (let i = 0; i < N; i++) { const l = WB.lab[i]; if (l < 0) continue; cnt[l]++; const x = i % w, y = (i / w) | 0; if (x < x0[l]) x0[l] = x; if (x > x1[l]) x1[l] = x; if (y < y0[l]) y0[l] = y; if (y > y1[l]) y1[l] = y; }
      for (let l = 0; l < n; l++) { const bw = x1[l] - x0[l] + 1, bh = y1[l] - y0[l] + 1; if (cnt[l] >= N * 0.02 || bw * bh > 250000 || bw < 6 || bh < 6) continue; const m = new Uint8Array(bw * bh); const st = [];
        for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { if (WB.lab[(y + y0[l]) * w + x + x0[l]] === l) m[y * bw + x] = 1; else if (x === 0 || y === 0 || x === bw - 1 || y === bh - 1) { m[y * bw + x] = 2; st.push(y * bw + x); } }
        while (st.length) { const c = st.pop(); const cx = c % bw, cy = (c / bw) | 0; for (const [dx, dy] of N4) { const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= bw || Y >= bh) continue; const j = Y * bw + X; if (!m[j]) { m[j] = 2; st.push(j); } } }
        let hole = 0; for (let k = 0; k < bw * bh; k++) if (!m[k]) hole++; if (hole > cnt[l] * 1.5 && hole > Math.max(60, (U * 0.03) ** 2)) closedB[l] = 1; } }
    const classify = (r) => {
      const open = new Uint8Array(N); for (let i = 0; i < N; i++) open[i] = dWall[i] > r && !water[i] ? 1 : 0;
      const cc = label(open, w, h, false); const n = cc.n, lab = cc.lab;
      const area = new Float64Array(n), edge = new Float64Array(n), fl = new Float64Array(n), tx = new Float64Array(n), wadj = new Float64Array(n), per = new Float64Array(n);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, l = lab[i]; if (l < 0) continue; area[l]++; if (fill[i] && !water[i]) fl[l]++; if (tex[i]) tx[l]++;
        if (x <= r + 1 || y <= r + 1 || x >= w - r - 2 || y >= h - r - 2) edge[l]++;
        for (const [dx, dy] of N4) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (lab[j] !== l) { per[l]++; break; } }
        if (x % 2 === 0 && y % 2 === 0) { const j = Math.min(N - 1, i + Math.round(r + 2)); if (water[j]) wadj[l]++; } }
      // symbols: ink blobs that sit wholly inside one area
      const near = new Int32Array(N); for (let i = 0; i < N; i++) near[i] = lab[i]; { const q = new Int32Array(N); let qh = 0, qt = 0; for (let i = 0; i < N; i++) if (near[i] >= 0) q[qt++] = i; while (qh < qt) { const c = q[qh++]; const cx = c % w, cy = (c / w) | 0; for (const [dx, dy] of N4) { const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (near[j] < 0) { near[j] = near[c]; q[qt++] = j; } } } }
      const sym = new Float64Array(n);
      { const bl = WB; const own = new Int32Array(bl.n).fill(-2), cnt = new Int32Array(bl.n);
        for (let i = 0; i < N; i++) { const b = bl.lab[i]; if (b < 0) continue; cnt[b]++; const o = near[i]; if (own[b] === -2) own[b] = o; else if (own[b] !== o) own[b] = -1; }
        for (let b = 0; b < bl.n; b++) if (own[b] >= 0 && cnt[b] < N * 0.02 && !closedB[b]) sym[own[b]] += cnt[b]; }
      const minA = N * 0.002; const kind = new Int8Array(n); // 0 sea, 1 land
      const score = (l) => 2.5 * fl[l] / area[l] + 1.5 * tx[l] / area[l] + 25 * sym[l] / area[l] - 1.2 * Math.min(1, 4 * wadj[l] / Math.max(1, per[l]));
      const big = []; for (let l = 0; l < n; l++) { if (!edge[l]) kind[l] = 1; else if (area[l] >= minA) big.push(l); else kind[l] = 1; }
      if (big.length) { let ref = 1e9; for (const l of big) ref = Math.min(ref, score(l)); let top = 0; for (const l of big) top = Math.max(top, score(l)); for (const l of big) { const s = score(l); kind[l] = s < 0.6 && (s <= ref + 0.2 || (top > 0.8 && sym[l] / area[l] < 0.015 && fl[l] / area[l] < 0.05 && tx[l] / area[l] < 0.05)) ? 0 : 1; } }
      else if (!water.some((v) => v)) { let bl = -1, ba = 0; for (let l = 0; l < n; l++) if (area[l] > ba && score(l) < 0.15) { ba = area[l]; bl = l; } if (bl >= 0 && ba > N * 0.2) kind[bl] = 0; }
      const val = new Uint8Array(N).fill(255); for (let i = 0; i < N; i++) if (lab[i] >= 0) val[i] = kind[lab[i]];
      const val0 = new Uint8Array(N); for (let i = 0; i < N; i++) if (lab[i] >= 0 && !kind[lab[i]] && area[lab[i]] > N * 0.01) val0[i] = 1;
      // water: sea if it touches the edge or is big, otherwise a lake (land with a lake on it)
      const lakes = new Uint8Array(N);
      { const wc = label(water, w, h, false); const ar = new Float64Array(wc.n), ed = new Uint8Array(wc.n); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const l = wc.lab[y * w + x]; if (l < 0) continue; ar[l]++; if (x < 3 || y < 3 || x >= w - 3 || y >= h - 3) ed[l] = 1; }
        for (let i = 0; i < N; i++) { const l = wc.lab[i]; if (l < 0) continue; const sea = ed[l] || ar[l] > N * 0.03; val[i] = sea ? 0 : 1; if (!sea) lakes[i] = 1; } }
      let landA = 0, tot = 0; for (let l = 0; l < n; l++) { tot += area[l]; if (kind[l]) landA += area[l]; }
      return { val, val0, lakes, landFrac: tot ? landA / tot : 0, regions: n };
    };
    let r = opts.gaps != null && opts.gaps >= 0 ? opts.gaps : -1; let res;
    if (r < 0) { const cand = [1, 2, 3, 4, 6, 8, 11, 15].map((k) => Math.round(k * Math.max(1, U / 900) + sw * 0.25)); const runs = cand.map((k) => ({ r: k, res: classify(k) })); if (opts.debug) console.log("runs", JSON.stringify(runs.map((q) => [q.r, q.res.landFrac.toFixed(3), q.res.regions]))); // a radius that turns the whole page into land has swallowed the sea: ignore it when another radius found a coast
      const ok = runs.some((q) => q.res.landFrac > 0.05 && q.res.landFrac < 0.92) ? runs.filter((q) => q.res.landFrac < 0.92) : runs;
      const mx = Math.max(...ok.map((q) => q.res.landFrac));
      const pick = ok.find((q) => q.res.landFrac >= mx * 0.8 && q.res.landFrac > 0.02) || ok[ok.length - 1]; r = pick.r; res = pick.res; }
    else res = classify(r);
    const land = propagate(res.val, w, h); const lakes = res.lakes;
    // solid blobs drawn in the sea are islands; sea doodles (waves, ships, names) stay sea
    { const bl = label(stroke, w, h, true); const n = bl.n; const cnt = new Int32Array(n), sea = new Int32Array(n), x0b = new Int32Array(n).fill(1e9), y0b = new Int32Array(n).fill(1e9), x1b = new Int32Array(n).fill(-1), y1b = new Int32Array(n).fill(-1);
      for (let i = 0; i < N; i++) { const b = bl.lab[i]; if (b < 0) continue; cnt[b]++; if (!land[i]) sea[b]++; const x = i % w, y = (i / w) | 0; if (x < x0b[b]) x0b[b] = x; if (x > x1b[b]) x1b[b] = x; if (y < y0b[b]) y0b[b] = y; if (y > y1b[b]) y1b[b] = y; }
      for (let b = 0; b < n; b++) { const bw2 = x1b[b] - x0b[b] + 1, bh2 = y1b[b] - y0b[b] + 1; const solid = cnt[b] / (bw2 * bh2); if (sea[b] > cnt[b] * 0.5 && solid > 0.6 && cnt[b] > Math.max((U * 0.011) ** 2, sw * sw * 8) && bw2 / bh2 < 3 && bh2 / bw2 < 3) for (let y = y0b[b]; y <= y1b[b]; y++) for (let x = x0b[b]; x <= x1b[b]; x++) { const i = y * w + x; if (bl.lab[i] === b) land[i] = 1; } } }
    // seal narrow leaks where a gap in the coastline let the sea creep in
    if (r > 1) { const dL = dist(land, w, h); const g = new Uint8Array(N); for (let i = 0; i < N; i++) g[i] = dL[i] <= r ? 1 : 0; const dG = dist(g.map((v) => 1 - v), w, h); for (let i = 0; i < N; i++) if (!land[i] && dG[i] > r && !res.val0[i]) land[i] = 1; }
    cleanMask(land, w, h, Math.max(12, N * 0.00006), lakes);

    // 6. marks on the land (and names in the sea)
    const seaD = dist(land.map((v) => 1 - v), w, h), landD = dist(land, w, h);
    // marks = strokes that are not the coastline; small symbols near the shore are kept whole
    const band = sw + 2 + r * 0.5; const mark = new Uint8Array(N);
    { const cc = label(stroke, w, h, true); const n = cc.n; const cnt = new Int32Array(n), inb = new Int32Array(n), x0 = new Int32Array(n).fill(1e9), y0 = new Int32Array(n).fill(1e9), x1 = new Int32Array(n).fill(-1), y1 = new Int32Array(n).fill(-1);
      for (let i = 0; i < N; i++) { const l = cc.lab[i]; if (l < 0) continue; cnt[l]++; if ((land[i] ? seaD[i] : landD[i]) <= band) inb[l]++; const x = i % w, y = (i / w) | 0; if (x < x0[l]) x0[l] = x; if (x > x1[l]) x1[l] = x; if (y < y0[l]) y0[l] = y; if (y > y1[l]) y1[l] = y; }
      for (let i = 0; i < N; i++) { const l = cc.lab[i]; if (l < 0) continue; const small = Math.max(x1[l] - x0[l], y1[l] - y0[l]) < U * 0.06 && inb[l] < cnt[l] * 0.5; if (small || (land[i] ? seaD[i] : landD[i]) > band) mark[i] = 1; } }
    // the pen the coast was drawn with: marks in that same colour are plain ink (a blue biro map is not all rivers)
    let pen = null; { const votes = new Int32Array(9); for (let i = 0; i < N; i += 2) if (stroke[i] && (land[i] ? seaD[i] : landD[i]) <= band) votes[col[i] && cls[i] !== 255 ? cls[i] : 8]++; let b = 8; for (let k = 0; k < 8; k++) if (votes[k] > votes[b]) b = k; if (b < 8) pen = CLASSES[b]; }
    const items = []; const ctx = { pen, w, h, N, U, sw, land, seaD, stroke, mark, col, cls, fill, lakes, items, sens };
    findMarks(ctx);
    findColourAreas(ctx);
    findLakes(ctx);
    mergeAreas(items, N);
    inkForLabels(ctx);
    items.forEach((it, k) => (it.id = 'd' + k));
    let landPx = 0; for (let i = 0; i < N; i++) landPx += land[i];
    return { kind: 'drawing', w, h, crop: { x: crop.x / f0, y: crop.y / f0, w: crop.w / f0, h: crop.h / f0 }, srcW: iw, srcH: ih, land, items, ink: stroke, gaps: r, stroke: sw, landFrac: landPx / N, unread: ctx.unread || 0, ms: Math.round(performance.now() - t0), masks: opts.debug ? { stroke, fill, col, cls, mark, ink, dark } : null, debug: opts.debug ? ctx.blobs.map((b) => [b.shape, Math.round(b.cx), Math.round(b.cy), b.s, b.colour, b.onLand, b.n, b.used]) : null };
  };

  // remove tiny islands and fill tiny holes (keeping coloured lakes)
  function cleanMask(land, w, h, minA, lakes) {
    for (const v of [1, 0]) { const m = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) m[i] = land[i] === v ? 1 : 0; const cc = label(m, w, h, false); const ar = new Int32Array(cc.n), ed = new Uint8Array(cc.n);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const l = cc.lab[y * w + x]; if (l < 0) continue; ar[l]++; if (x === 0 || y === 0 || x === w - 1 || y === h - 1) ed[l] = 1; }
      for (let i = 0; i < w * h; i++) { const l = cc.lab[i]; if (l < 0) continue; if (ar[l] < minA && !(v === 0 && ed[l]) && !(v === 0 && lakes && lakes[i])) land[i] = 1 - v; } }
    // gentle smoothing of the shore
    const o = Uint8Array.from(land); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; const s = o[i - 1] + o[i + 1] + o[i - w] + o[i + w] + o[i - w - 1] + o[i - w + 1] + o[i + w - 1] + o[i + w + 1]; if (s >= 6) land[i] = 1; else if (s <= 2) land[i] = 0; }
  }

  // ---------------------------------------------------------------- crop helpers
  function findPaper(px, W, H) {
    // bright blocks = paper; crop to the biggest bright area if the photo shows a desk around it
    const BS = Math.max(8, Math.round(Math.max(W, H) / 60)); const bw = Math.ceil(W / BS), bh = Math.ceil(H / BS); const v = new Float32Array(bw * bh);
    for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) { const a = []; for (let y = by * BS; y < Math.min(H, by * BS + BS); y += 2) for (let x = bx * BS; x < Math.min(W, bx * BS + BS); x += 2) { const s = (y * W + x) * 4; a.push(0.299 * px[s] + 0.587 * px[s + 1] + 0.114 * px[s + 2]); } v[by * bw + bx] = percentile(a, 0.85); }
    const top = percentile(Array.from(v), 0.9); const m = new Uint8Array(bw * bh); for (let k = 0; k < bw * bh; k++) m[k] = v[k] > top * 0.62 ? 1 : 0;
    const cc = label(m, bw, bh, false); if (!cc.n) return { x: 0, y: 0, w: W, h: H }; const ar = new Int32Array(cc.n); for (let k = 0; k < bw * bh; k++) if (cc.lab[k] >= 0) ar[cc.lab[k]]++; let best = 0; for (let l = 1; l < cc.n; l++) if (ar[l] > ar[best]) best = l;
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1; for (let k = 0; k < bw * bh; k++) if (cc.lab[k] === best) { const x = k % bw, y = (k / bw) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const cw = (x1 - x0 + 1) * BS, ch = (y1 - y0 + 1) * BS;
    if (ar[best] < bw * bh * 0.25 || (cw > W * 0.94 && ch > H * 0.94)) return { x: 0, y: 0, w: W, h: H };
    const X = Math.max(0, x0 * BS + BS), Y = Math.max(0, y0 * BS + BS), X1 = Math.min(W, (x1 + 1) * BS - BS), Y1 = Math.min(H, (y1 + 1) * BS - BS);
    return X1 - X > W * 0.3 && Y1 - Y > H * 0.3 ? { x: X, y: Y, w: X1 - X, h: Y1 - Y } : { x: 0, y: 0, w: W, h: H };
  }
  // a drawn border around the whole map: crop to just inside it
  function findFrame(px, W, H, c, sens) {
    const w = c.w, h = c.h; const dk = new Uint8Array(w * h); const Ls = []; for (let i = 0; i < w * h; i += 7) { const x = i % w, y = (i / w) | 0; const s = ((y + c.y) * W + x + c.x) * 4; Ls.push(0.299 * px[s] + 0.587 * px[s + 1] + 0.114 * px[s + 2]); }
    const paper = percentile(Ls, 0.8); const thr = paper * (0.68 + 0.14 * sens);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = ((y + c.y) * W + x + c.x) * 4; dk[y * w + x] = 0.299 * px[s] + 0.587 * px[s + 1] + 0.114 * px[s + 2] < thr ? 1 : 0; }
    // look for long straight dark runs near each side
    const band = 0.12; const side = (get, len, depth) => { let best = -1, bv = 0; for (let d = 0; d < depth; d++) { let run = 0, mxr = 0, tot = 0; for (let t = 0; t < len; t++) { if (get(d, t)) { run++; tot++; if (run > mxr) mxr = run; } else run = 0; } const v = tot / len; if (v > 0.72 && v > bv) { bv = v; best = d; } } return best; };
    const dl = side((d, t) => dk[t * w + d], h, Math.round(w * band)), dr = side((d, t) => dk[t * w + (w - 1 - d)], h, Math.round(w * band));
    const dt = side((d, t) => dk[d * w + t], w, Math.round(h * band)), db = side((d, t) => dk[(h - 1 - d) * w + t], w, Math.round(h * band));
    if (dl < 0 || dr < 0 || dt < 0 || db < 0) return null;
    // step inwards past the frame line (it may be thick or doubled)
    const inward = (d0, get, len, dir, lim) => { let d = d0; for (let k = 0; k < lim; k++) { let tot = 0; for (let t = 0; t < len; t += 2) tot += get(d + dir * k, t); if (tot / (len / 2) < 0.25) { d = d + dir * k; break; } } return d; };
    const L = inward(dl, (d, t) => dk[t * w + d], h, 1, Math.round(w * 0.05)) + 3, Rr = w - 1 - inward(dr, (d, t) => dk[t * w + (w - 1 - d)], h, 1, Math.round(w * 0.05)) - 3;
    const T = inward(dt, (d, t) => dk[d * w + t], w, 1, Math.round(h * 0.05)) + 3, Bt = h - 1 - inward(db, (d, t) => dk[(h - 1 - d) * w + t], w, 1, Math.round(h * 0.05)) - 3;
    if (Rr - L < w * 0.5 || Bt - T < h * 0.5) return null;
    return { x: c.x + L, y: c.y + T, w: Rr - L, h: Bt - T };
  }

  // ---------------------------------------------------------------- marks: symbols, lines, names
  function blobInfo(lab, id, w, h, x0, y0, x1, y1, ctx) {
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1; const S = new Uint8Array(bw * bh); let n = 0, sx = 0, sy = 0; const cc = new Int32Array(8);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * w + x; if (lab[i] === id) { S[(y - y0) * bw + (x - x0)] = 1; n++; sx += x; sy += y; if (ctx.col[i] && ctx.cls[i] !== 255) cc[ctx.cls[i]]++; } }
    // holes: background pixels not reachable from the box edge
    let holes = 0, holeArea = 0; if (n < 60000) { const bgm = new Uint8Array(bw * bh); for (let k = 0; k < bw * bh; k++) bgm[k] = S[k] ? 0 : 1; const hc = label(bgm, bw, bh, false); const edge = new Uint8Array(hc.n), ar = new Int32Array(hc.n);
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const l = hc.lab[y * bw + x]; if (l < 0) continue; ar[l]++; if (x === 0 || y === 0 || x === bw - 1 || y === bh - 1) edge[l] = 1; }
      for (let l = 0; l < hc.n; l++) if (!edge[l] && ar[l] >= 3) { holes++; holeArea += ar[l]; } }
    // row spans for shape
    const span = new Float32Array(bh); for (let y = 0; y < bh; y++) { let a = -1, b = -1; for (let x = 0; x < bw; x++) if (S[y * bw + x]) { if (a < 0) a = x; b = x; } span[y] = a < 0 ? 0 : b - a + 1; }
    const mean = (a, b) => { let s = 0, c = 0; for (let y = Math.floor(a * bh); y < Math.max(Math.floor(a * bh) + 1, Math.ceil(b * bh)); y++) { s += span[Math.min(bh - 1, y)]; c++; } return s / Math.max(1, c) / bw; };
    // ink runs across a row near the top (castle battlements)
    const runsAt = (fy) => { const y = Math.min(bh - 1, Math.floor(fy * bh)); let runs = 0, on = false; for (let x = 0; x < bw; x++) { const v = S[y * bw + x]; if (v && !on) runs++; on = !!v; } return runs; };
    let topRuns = Math.max(runsAt(0.1), runsAt(0.18));
    let best = -1, bc = 0; for (let k = 0; k < 8; k++) if (cc[k] > bc) { bc = cc[k]; best = k; }
    let colour = bc > n * 0.4 ? CLASSES[best] : 'ink'; if (colour === ctx.pen) colour = 'ink';
    const thick = Math.max(1, n / Math.max(1, skelLen(S, bw, bh, n)));
    let wid = 0, widY = 0; for (let y = 0; y < bh; y++) if (span[y] > wid) { wid = span[y]; widY = y; }
    const botCenter = (() => { let c = 0; const cx = Math.floor(bw / 2); for (let y = Math.floor(bh * 0.7); y < bh; y++) for (let x = Math.max(0, cx - 1); x <= Math.min(bw - 1, cx + 1); x++) c += S[y * bw + x]; return c; })();
    return { n, x0, y0, x1, y1, bw, bh, cx: sx / n, cy: sy / n, fill: n / (bw * bh), holes, holeArea, top: mean(0, 0.25), bot: mean(0.75, 1), mid: mean(0.4, 0.6), base: mean(0.88, 1), widY: widY / bh, topRuns, colour, thick, S, botCenter };
  }
  function skelLen(S, bw, bh, n) { if (n > 40000) return n / 3; const T = Uint8Array.from(S); thin(T, bw, bh); let c = 0; for (let k = 0; k < T.length; k++) c += T[k]; return Math.max(1, c); }

  // count deep dips in the top outline: ^^^^ drawn in one stroke is a mountain range
  function topValleys(b) { const top = new Float32Array(b.bw); for (let x = 0; x < b.bw; x++) { let y = 0; while (y < b.bh && !b.S[y * b.bw + x]) y++; top[x] = y; }
    let v = 0, state = 0, hi = top[0]; const deep = b.bh * 0.38; for (let x = 1; x < b.bw; x++) { const t = top[x]; if (state === 0) { if (t < hi) hi = t; if (t - hi > deep) { state = 1; } } else { if (t < hi + deep * 0.3) { v++; state = 0; hi = t; } } } return v; }
  function shapeOf(b, U) {
    const s = Math.max(b.bw, b.bh), asp = b.bw / b.bh, len = b.n / b.thick;
    if (asp > 1.8 && b.bh < U * 0.09 && b.bh > U * 0.012 && topValleys(b) >= 2) return 'range';
    if (len > U * 0.075 && s > U * 0.06 && b.fill < 0.3 && b.holes <= Math.max(1, len / (U * 0.08)) && !(b.holes === 1 && b.holeArea > b.bw * b.bh * 0.3)) return 'line';
    if (b.holes === 1 && b.holeArea > b.bw * b.bh * 0.3 && s > U * 0.05) return 'loop';
    if (s > U * 0.09) return b.fill > 0.12 && (b.holes >= 3 || b.fill > 0.3) ? 'scribble' : (b.top < 0.5 * b.bot && asp > 0.6 && asp < 3.2 ? 'peak' : 'big');
    if (b.bh < 3 && b.bw < 3) return 'dot';
    // battlements: several separate teeth along the top over a flat base
    if (b.topRuns >= 3 && b.base > 0.55 && asp > 0.45 && asp < 2.2 && s > U * 0.01) return 'castle';
    if (b.fill > 0.52 && asp > 0.45 && asp < 2.2 && s < U * 0.035) return 'dot';
    if (b.holes >= 1 && asp > 0.6 && asp < 1.6 && b.holeArea > b.n * 0.25) return b.botCenter > 0 && b.bh > b.bw * 1.15 ? 'tree' : 'ring';
    if (b.top < 0.55 * Math.max(b.bot, b.mid) && b.widY > 0.45 && asp > 0.55 && asp < 3.4) return b.base < 0.35 && b.mid > b.base * 1.4 ? 'pine' : 'peak';
    if (asp > 1.25 && b.top > 0.4 && b.botCenter === 0 && b.fill < 0.4) return 'hump';
    if (len / Math.max(1, b.thick) > 2.6 && s < U * 0.03) return 'dash';
    if (asp > 0.55 && asp < 1.8 && b.fill > 0.25) return 'round';
    return 'mark';
  }

  function findMarks(ctx) {
    const { w, h, N, U, land, mark, items, seaD } = ctx;
    const cc = label(mark, w, h, true); const n = cc.n; const bx0 = new Int32Array(n).fill(1e9), by0 = new Int32Array(n).fill(1e9), bx1 = new Int32Array(n).fill(-1), by1 = new Int32Array(n).fill(-1);
    for (let i = 0; i < N; i++) { const l = cc.lab[i]; if (l < 0) continue; const x = i % w, y = (i / w) | 0; if (x < bx0[l]) bx0[l] = x; if (x > bx1[l]) bx1[l] = x; if (y < by0[l]) by0[l] = y; if (y > by1[l]) by1[l] = y; }
    const blobs = []; const minN = Math.max(5, ctx.sw * ctx.sw * 1.5);
    for (let l = 0; l < n; l++) { const b = blobInfo(cc.lab, l, w, h, bx0[l], by0[l], bx1[l], by1[l], ctx); if (b.n < minN) continue; b.onLand = land[Math.round(b.cy) * w + Math.round(b.cx)] === 1 || b.n * 0.5 < countLand(b, cc.lab, l, ctx); b.shape = shapeOf(b, U); b.s = Math.max(b.bw, b.bh); b.used = false; blobs.push(b); }
    // a dot inside a ring = city (pair them before anything else claims them)
    for (const r of blobs) if (r.shape === 'ring' && r.onLand) { const d = blobs.find((q) => q.shape === 'dot' && !q.used && q.cx > r.x0 && q.cx < r.x1 && q.cy > r.y0 && q.cy < r.y1); if (d) { r.shape = 'cityRing'; d.used = true; } }
    // scribbled areas (messy strokes packed together) are woods
    findScribbles(blobs, ctx);
    // names: rows of small marks of similar height, or one wide cursive word
    findText(blobs, ctx);
    // dotted and dashed tracks
    findChains(blobs, ctx);
    // lines: rivers, roads, borders
    for (const b of blobs) { if (b.used || !(b.shape === 'line' || (b.shape === 'loop' && !b.onLand))) continue; if (!b.onLand && b.colour !== 'blue') continue; lineItems(b, ctx); b.used = true; }
    for (const b of blobs) if (!b.used && b.shape === 'loop' && b.onLand) { b.used = true; loopItem(b, ctx); }
    // settlements and terrain symbols
    const land_ = blobs.filter((b) => !b.used && b.onLand);
    const fam = (b) => ({ peak: 'mountains', range: 'mountains', pine: 'forest', tree: 'forest', round: 'forest', hump: 'hills', dash: 'marsh', scribble: 'forest' })[b.shape];
    // rings and dots in a crowd of the same mark are trees (stippled woods), not towns
    const kin = (a, o) => a === o || (a === 'ring' && ['round', 'tree', 'pine'].includes(o));
    const crowd = (b, k) => { let c = 0; for (const o of land_) { if (o === b || !kin(b.shape, o.shape) || o.s > b.s * 1.7 || o.s < b.s / 1.7) continue; if (Math.hypot(o.cx - b.cx, o.cy - b.cy) < Math.max(b.s, o.s) * 3.2 + 4) c++; if (c >= k) return true; } return false; };
    // ...unless a name is written beside it, or it is drawn bolder than the trees around it
    const named = (b) => { let c = 0; for (const o of blobs) { if (o === b || o.x0 < b.x1 - 1 || o.x0 > b.x1 + b.s * 1.2 + c * b.s * 1.5 || Math.abs(o.cy - b.cy) > b.s * 0.7 || o.s > b.s * 1.3 || ['tree', 'pine', 'line', 'big'].includes(o.shape)) continue; c++; if (c >= 3) return true; } return false; };
    const bolder = (b) => { const t = []; for (const o of land_) if (o !== b && ['tree', 'round', 'pine'].includes(o.shape) && Math.hypot(o.cx - b.cx, o.cy - b.cy) < b.s * 6) t.push(o); return t.length >= 3 && (b.thick > percentile(t.map((o) => o.thick), 0.5) * 1.5 || b.bw > percentile(t.map((o) => o.bw), 0.5) * 1.7); };
    const crowded = land_.filter((b) => (b.shape === 'ring' || b.shape === 'dot') && !b.used && crowd(b, 3) && !(b.shape === 'ring' && (named(b) || bolder(b)))); for (const b of crowded) b.shape = b.shape === 'ring' ? 'round' : 'stipple';
    const places = []; const dotS = land_.filter((b) => b.shape === 'dot' && !b.used).map((b) => b.s); const dMin = dotS.length > 1 ? Math.max(3, percentile(dotS, 0.15)) : 0;
    for (const b of land_) {
      if (b.used) continue;
      if (b.shape === 'dot' || b.shape === 'ring' || b.shape === 'castle' || b.shape === 'cityRing') {
        let type = b.shape === 'castle' ? 'castle' : b.shape === 'cityRing' ? 'city' : b.shape === 'ring' ? 'town' : dMin ? (b.s > dMin * 2.1 ? 'city' : b.s > dMin * 1.45 ? 'town' : 'village') : (b.s > U * 0.024 ? 'city' : 'town');
        if (b.shape === 'castle' && b.s > U * 0.045) type = 'fortified';
        places.push({ b, type });
        b.used = true;
      }
    }
    for (const p of places) { if (p.drop) continue; const coastal = seaD[Math.round(p.b.cy) * w + Math.round(p.b.cx)] < U * 0.022; let type = p.type; if (coastal) type = { town: 'port', city: 'harbour_city', village: 'fishing_village' }[type] || type;
      items.push({ group: 'place', type, x: p.b.cx, y: p.b.cy, size: p.b.s, on: true, shape: p.b.shape, conf: p.b.shape === 'dot' || p.b.shape === 'cityRing' ? 0.8 : 0.65 }); }
    // terrain areas from groups of symbols
    const groups = {}; if (ctx.zigs) groups.mountains = ctx.zigs.slice(); for (const b of land_) { if (b.used) continue; const f = b.shape === 'stipple' ? 'forest' : fam(b); if (!f) continue; (groups[f] = groups[f] || []).push(b); b.used = true; }
    for (const f in groups) areasFromSymbols(f, groups[f], ctx);
    ctx.unread = land_.filter((b) => !b.used).length; ctx.blobs = blobs;
  }
  function countLand(b, lab, l, ctx) { let c = 0; const { w, land } = ctx; for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) { const i = y * w + x; if (lab[i] === l && land[i]) c++; } return c; }

  function findScribbles(blobs, ctx) {
    const { w, h, N, U } = ctx; const messy = blobs.filter((b) => !b.used && b.onLand && ['line', 'mark', 'dash', 'big', 'scribble', 'loop'].includes(b.shape)); if (!messy.length) return;
    const others = blobs.filter((b) => !b.used && b.onLand && !messy.includes(b) && !['dot', 'ring', 'castle', 'cityRing', 'range'].includes(b.shape));
    const m = new Uint8Array(N); for (const b of messy) for (let y = 0; y < b.bh; y++) for (let x = 0; x < b.bw; x++) if (b.S[y * b.bw + x]) m[(y + b.y0) * w + x + b.x0] = 1;
    const den = boxFrac(m, w, h, Math.max(8, Math.round(U / 28))); const thr = 0.05 + ctx.sw * 0.012;
    const hot = new Uint8Array(N); for (let i = 0; i < N; i++) hot[i] = den[i] > thr && ctx.land[i] ? 1 : 0;
    const cc = label(hot, w, h, false); const box = Array.from({ length: cc.n }, () => [1e9, 1e9, -1, -1, 0]);
    for (let i = 0; i < N; i++) { const l = cc.lab[i]; if (l < 0) continue; const x = i % w, y = (i / w) | 0, bx = box[l]; if (x < bx[0]) bx[0] = x; if (y < bx[1]) bx[1] = y; if (x > bx[2]) bx[2] = x; if (y > bx[3]) bx[3] = y; bx[4]++; }
    const areas = []; for (let l = 0; l < cc.n; l++) { const bx = box[l]; if (bx[2] - bx[0] < U * 0.06 || bx[3] - bx[1] < U * 0.06) continue; // text rows are flat; scribbles are 2D
      const mem = messy.filter((b) => cc.lab[Math.round(b.cy) * w + Math.round(b.cx)] === l || (b.cx > bx[0] && b.cx < bx[2] && b.cy > bx[1] && b.cy < bx[3] && b.bw < (bx[2] - bx[0]) * 1.2));
      // a lone long line (a river) passing through is not a scribble
      const inkIn = mem.reduce((a, b) => a + b.n, 0); if (mem.length < 3 && inkIn < bx[4] * 0.15) continue; for (const b of others) if (cc.lab[Math.round(b.cy) * w + Math.round(b.cx)] === l) mem.push(b); areas.push(mem); mem.forEach((b) => (b.used = true)); }
    for (const mem of areas) areasFromSymbols('forest', mem, ctx, 1);
  }
  function findText(blobs, ctx) {
    const { U, items, w, land } = ctx;
    const small = blobs.filter((b) => !b.used && b.bh < U * 0.07 && b.bh > U * 0.008 && !['line', 'loop', 'big', 'scribble', 'cityRing', 'castle', 'range'].includes(b.shape));
    const par = small.map((_, k) => k); const find = (k) => (par[k] === k ? k : (par[k] = find(par[k])));
    for (let a = 0; a < small.length; a++) for (let c = a + 1; c < small.length; c++) { const A = small[a], B = small[c]; const hh = Math.max(A.bh, B.bh); if (Math.abs(A.cy - B.cy) > hh * 0.45) continue; if (Math.min(A.bh, B.bh) / hh < 0.35) continue; const gap = Math.max(A.x0, B.x0) - Math.min(A.x1, B.x1); if (gap > hh * 1.1) continue; par[find(a)] = find(c); }
    const sets = new Map(); small.forEach((b, k) => { const r = find(k); if (!sets.has(r)) sets.set(r, []); sets.get(r).push(b); });
    const gbox = (g) => [Math.min(...g.map((b) => b.x0)), Math.min(...g.map((b) => b.y0)), Math.max(...g.map((b) => b.x1)), Math.max(...g.map((b) => b.y1))];
    // words on one line join into one name ("Isle of Mist")
    let groups = Array.from(sets.values()).map((g) => g.sort((a, c) => a.x0 - c.x0));
    for (let changed = true; changed;) { changed = false; groups.sort((a, c) => gbox(a)[0] - gbox(c)[0]);
      for (let a = 0; a < groups.length && !changed; a++) for (let c = a + 1; c < groups.length; c++) { const A = gbox(groups[a]), B = gbox(groups[c]); const ha = percentile(groups[a].map((b) => b.bh), 0.5), hb = percentile(groups[c].map((b) => b.bh), 0.5), hh = Math.max(ha, hb);
        if (Math.min(ha, hb) / hh < 0.6) continue; const ba = percentile(groups[a].map((b) => b.y1), 0.5), bb = percentile(groups[c].map((b) => b.y1), 0.5); if (Math.abs(ba - bb) > hh * 0.4) continue;
        const gap = B[0] - A[2]; if (gap > hh * 1.7 || gap < -hh) continue; if (groups[a].length + groups[c].length < 3) continue;
        groups[a] = groups[a].concat(groups[c]).sort((p, q) => p.x0 - q.x0); groups.splice(c, 1); changed = true; break; } }
    for (let g of groups) {
      if (g.length < 3) continue;
      // a dot or circle just before or after the word is the settlement it names, not a letter
      const hh0 = percentile(g.map((b) => b.bh), 0.5);
      const endMark = (b, nb, left) => { const gap = left ? nb.x0 - b.x1 : b.x0 - nb.x1; return b.bh < hh0 * 1.2 && ((b.shape === 'dot' && b.fill > 0.72 && gap > hh0 * 0.35) || (b.shape === 'ring' && gap > hh0 * 0.35)); };
      if (g.length > 3 && endMark(g[0], g[1], true)) g = g.slice(1);
      if (g.length > 3 && endMark(g[g.length - 1], g[g.length - 2], false)) g = g.slice(0, -1);
      let [x0, y0, x1, y1] = gbox(g);
      const hh = percentile(g.map((b) => b.bh), 0.5); if ((x1 - x0) < hh * 2.2) continue;
      // handwriting has tails (g, p, y), so the baseline only has to hold for most letters
      const bots = g.map((b) => b.y1), mb = percentile(bots, 0.5); if (bots.filter((y) => Math.abs(y - mb) < hh * 0.5).length < g.length * 0.6) continue;
      // a row of the same symbol (^ ^ ^ mountains, trees) is not a word: symbols are all one size, letters are not
      const counts = {}; for (const b of g) counts[b.shape] = (counts[b.shape] || 0) + 1; const top = Math.max(...Object.values(counts)); const kinds = Object.keys(counts).length;
      const ss = g.map((b) => b.s), ms = ss.reduce((a, v) => a + v, 0) / ss.length, cv = Math.sqrt(ss.reduce((a, v) => a + (v - ms) ** 2, 0) / ss.length) / (ms || 1);
      const peaks = counts.peak || 0, trees = (counts.pine || 0) + (counts.tree || 0) + (counts.round || 0);
      if (peaks + trees >= g.length * 0.5 && (kinds <= 2 || cv < 0.16)) { if (peaks >= trees) continue; // a mountain row
        // trees come in woods: more of them just above or below. A lone row of tall capitals is a name
        const near = blobs.filter((b) => !g.includes(b) && ['pine', 'tree', 'round', 'dot', 'ring'].includes(b.shape) && b.cx > x0 - hh && b.cx < x1 + hh && ((b.cy < y0 - hh * 0.4 && b.cy > y0 - hh * 2.6) || (b.cy > y1 + hh * 0.4 && b.cy < y1 + hh * 2.6))).length;
        if (near >= 2) continue; }
      if (top / g.length > 0.8 && kinds < 3) continue;
      // writing has clear paper above and below it; hatching and scribbles are marks among marks
      const crowd = blobs.filter((b) => !g.includes(b) && b.shape !== 'peak' && b.shape !== 'range' && b.cx > x0 - hh && b.cx < x1 + hh && ((b.cy < y0 && b.cy > y0 - hh * 1.5) || (b.cy > y1 && b.cy < y1 + hh * 1.5))).length;
      if (crowd >= Math.max(2, g.length * 0.4)) continue;
      // letters that other readers grabbed (a joined "IA" looks like a castle) when they touch the word
      for (const b of blobs) { if (b.used || g.includes(b) || ['line', 'loop', 'big', 'dot', 'ring', 'cityRing'].includes(b.shape)) continue; if (b.bh > hh * 2 || b.y1 < mb - hh * 1.8 || b.y0 > mb + hh * 0.3 || Math.abs(b.y1 - mb) > hh * 0.5) continue; const gap = Math.max(x0 - b.x1, b.x0 - x1); if (gap < hh * 0.35 && gap > -hh) { g.push(b); [x0, y0, x1, y1] = gbox(g); } }
      g.forEach((b) => (b.used = true)); const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; const onLand = land[Math.round(cy) * w + Math.round(cx)] === 1;
      items.push({ group: 'label', style: onLand ? (hh > U * 0.035 ? 'region' : 'place') : 'water', x: cx, y: cy, box: [x0, y0, x1, y1], size: hh, on: true });
    }
    // single wide joined-up words
    for (const b of blobs) { if (b.used || b.shape === 'loop' || b.shape === 'range' || b.shape === 'line' || b.shape === 'peak') continue; const asp = b.bw / b.bh; if (asp > 2.4 && asp < 14 && b.bh > U * 0.012 && b.bh < U * 0.07 && b.bw < U * 0.35 && b.fill > 0.14 && b.thick < b.bh * 0.3) { const wig = rowWiggle(b); if (wig < 3) continue; b.used = true; const onLand = land[Math.round(b.cy) * w + Math.round(b.cx)] === 1; items.push({ group: 'label', style: onLand ? (b.bh > U * 0.035 ? 'region' : 'place') : 'water', x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, box: [b.x0, b.y0, b.x1, b.y1], size: b.bh, on: true }); } }
  }
  // the ink of each name: whole pen strokes that sit inside the name's box (so the writing can be wiped off the drawing)
  function inkIn(stroke, w, h, boxes, avoid) {
    const cc = label(stroke, w, h, true), n = cc.n, N = w * h; const x0 = new Int32Array(n).fill(1e9), y0 = new Int32Array(n).fill(1e9), x1 = new Int32Array(n).fill(-1), y1 = new Int32Array(n).fill(-1);
    for (let i = 0; i < N; i++) { const l = cc.lab[i]; if (l < 0) continue; const x = i % w, y = (i / w) | 0; if (x < x0[l]) x0[l] = x; if (x > x1[l]) x1[l] = x; if (y < y0[l]) y0[l] = y; if (y > y1[l]) y1[l] = y; }
    const own = new Int32Array(n).fill(-1);
    // never wipe a settlement mark that sits next to its name
    for (const [ax, ay] of avoid || []) for (let l = 0; l < n; l++) if (ax >= x0[l] - 2 && ax <= x1[l] + 2 && ay >= y0[l] - 2 && ay <= y1[l] + 2) own[l] = -2;
    boxes.forEach((bx, k) => { const b = bx.box, sz = bx.size || (b[3] - b[1]), p = Math.max(2, sz * 0.5), p2 = Math.max(3, sz * 0.9);
      for (let l = 0; l < n; l++) { if (own[l] !== -1) continue; if (x0[l] >= b[0] - p && x1[l] <= b[2] + p && y0[l] >= b[1] - p && y1[l] <= b[3] + p) own[l] = k;
        // dots of i's and j's and other specks a little further out
        else if (x1[l] - x0[l] < sz * 0.45 && y1[l] - y0[l] < sz * 0.45 && x0[l] >= b[0] - p && x1[l] <= b[2] + p && y0[l] >= b[1] - p2 && y1[l] <= b[3] + p2) own[l] = k; } });
    const lists = boxes.map(() => []); for (let i = 0; i < N; i++) { const l = cc.lab[i]; if (l >= 0 && own[l] >= 0) lists[own[l]].push(i); }
    return lists.map((a) => Int32Array.from(a));
  }
  function inkForLabels(ctx) { const labs = ctx.items.filter((it) => it.group === 'label'); if (!labs.length) return; const inks = inkIn(ctx.stroke, ctx.w, ctx.h, labs, ctx.items.filter((it) => it.group === 'place').map((p) => [p.x, p.y])); labs.forEach((it, k) => { it.ink = inks[k]; it.inkBox = it.box.slice(); }); }
  // number of vertical ink crossings along the middle row: words have many, lines few
  function rowWiggle(b) { const y = Math.floor(b.bh * 0.5); let runs = 0, on = false; for (let x = 0; x < b.bw; x++) { const v = b.S[y * b.bw + x]; if (v && !on) runs++; on = !!v; } return runs; }

  function findChains(blobs, ctx) {
    const { U } = ctx; const cand = blobs.filter((b) => !b.used && b.onLand && (b.shape === 'dot' || b.shape === 'dash') && b.s < U * 0.03);
    if (cand.length < 4) return; const E = [];
    for (let a = 0; a < cand.length; a++) for (let c = a + 1; c < cand.length; c++) { const A = cand[a], B = cand[c]; const d = Math.hypot(A.cx - B.cx, A.cy - B.cy); if (d < (A.s + B.s) * 2.2 + 3) E.push([d, a, c]); }
    E.sort((p, q) => p[0] - q[0]); const deg = new Int32Array(cand.length), adj = cand.map(() => []); const par = cand.map((_, k) => k); const find = (k) => (par[k] === k ? k : (par[k] = find(par[k])));
    const ang = (k, o) => { const A = cand[k], B = cand[o]; return Math.atan2(B.cy - A.cy, B.cx - A.cx); };
    for (const [, a, c] of E) { if (deg[a] > 1 || deg[c] > 1 || find(a) === find(c)) continue; let ok = true; for (const [k, o] of [[a, c], [c, a]]) if (adj[k].length) { const d1 = ang(k, adj[k][0]), d2 = ang(k, o); let da = Math.abs(d1 - d2); if (da > Math.PI) da = 2 * Math.PI - da; if (da < 2.2) ok = false; } if (!ok) continue; adj[a].push(c); adj[c].push(a); deg[a]++; deg[c]++; par[find(a)] = find(c); }
    const seen = new Uint8Array(cand.length);
    for (let s = 0; s < cand.length; s++) { if (seen[s] || deg[s] !== 1) continue; const path = [s]; seen[s] = 1; let prev = -1, cur = s; for (;;) { const nx = adj[cur].find((o) => o !== prev); if (nx == null || seen[nx]) break; path.push(nx); seen[nx] = 1; prev = cur; cur = nx; }
      if (path.length < 4) continue; const gaps = []; for (let k = 1; k < path.length; k++) gaps.push(Math.hypot(cand[path[k]].cx - cand[path[k - 1]].cx, cand[path[k]].cy - cand[path[k - 1]].cy)); const m = gaps.reduce((a, b) => a + b, 0) / gaps.length; const sd = Math.sqrt(gaps.reduce((a, b) => a + (b - m) ** 2, 0) / gaps.length); if (sd / m > 0.7) continue;
      // a grid of marks (stippled woods) is not a track: too many neighbours off the chain
      const inPath = new Set(path); let off = 0; for (const k of path) { const A = cand[k]; if (cand.some((B, o) => !inPath.has(o) && Math.hypot(A.cx - B.cx, A.cy - B.cy) < m * 1.3)) off++; } if (off > path.length * 0.4) continue;
      // big dots at the ends are the towns the road joins
      const sizes = path.map((k) => cand[k].s).sort((a, b) => a - b); const med = sizes[sizes.length >> 1];
      const odd = (k) => cand[k].shape === 'dot' && (cand[k].s > med * 1.35 || path.filter((q) => cand[q].shape === 'dash').length > path.length / 2);
      while (path.length > 3 && odd(path[0])) path.shift();
      while (path.length > 3 && odd(path[path.length - 1])) path.pop();
      const dots = path.filter((k) => cand[k].shape === 'dot').length; path.forEach((k) => (cand[k].used = true));
      const colour = majority(path.map((k) => cand[k].colour));
      const kind = colour === 'blue' ? 'river' : colour === 'red' || colour === 'purple' ? 'border' : dots > path.length / 2 ? 'trail' : 'road';
      addLine(ctx, kind, path.map((k) => [cand[k].cx, cand[k].cy]), 0.7); }
  }
  const majority = (arr) => { const c = {}; let b = null; for (const a of arr) { c[a] = (c[a] || 0) + 1; if (!b || c[a] > c[b]) b = a; } return b; };

  function lineItems(b, ctx) {
    const S = Uint8Array.from(b.S); thin(S, b.bw, b.bh); const minLen = Math.max(8, ctx.U * 0.03);
    for (const p of skeletonPaths(S, b.bw, b.bh, minLen)) {
      const pts = simplify(p.map(([x, y]) => [x + b.x0 + 0.5, y + b.y0 + 0.5]), 2);
      // a zigzag (^^^^ drawn in one go) is a mountain range, not a road
      const runs = zigRuns(pts); if (runs.length) { let last = 0; for (const [a, z] of runs) { if (a - last >= 2) addLine(ctx, kindOf(b), pts.slice(last, a + 1), 0.5); const zp = pts.slice(a, z + 1); const dense = []; for (let k = 1; k < zp.length; k++) { const n = Math.ceil(Math.hypot(zp[k][0] - zp[k - 1][0], zp[k][1] - zp[k - 1][1]) / 2); for (let q = 0; q < n; q++) dense.push([zp[k - 1][0] + (zp[k][0] - zp[k - 1][0]) * q / n, zp[k - 1][1] + (zp[k][1] - zp[k - 1][1]) * q / n]); } (ctx.zigs = ctx.zigs || []).push({ zig: zigzag(zp) || 6, zigPts: dense, cx: zp[0][0], cy: zp[0][1], s: 12 }); last = z; } if (pts.length - last >= 3) addLine(ctx, kindOf(b), pts.slice(last), 0.5); continue; }
      const zz = zigzag(pts); if (zz) { const dense = []; for (let k = 1; k < pts.length; k++) { const n = Math.ceil(Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]) / 2); for (let q = 0; q < n; q++) dense.push([pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * q / n, pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * q / n]); } (ctx.zigs = ctx.zigs || []).push({ zig: zz, zigPts: dense, cx: b.cx, cy: b.cy, s: zz * 2 }); continue; }
      addLine(ctx, kindOf(b), pts, b.colour === 'ink' ? 0.6 : 0.8);
    }
  }
  const kindOf = (b) => (b.colour === 'blue' ? 'river' : b.colour === 'red' || b.colour === 'purple' ? 'border' : b.colour === 'brown' || b.colour === 'orange' ? 'road' : null);
  // stretches of a path made of 4+ sharp teeth in a row: [startIndex, endIndex]
  function zigRuns(pts) { const sh = pts.map((b, k) => { if (k === 0 || k === pts.length - 1) return 0; const a = pts[k - 1], c = pts[k + 1]; const v1 = [a[0] - b[0], a[1] - b[1]], v2 = [c[0] - b[0], c[1] - b[1]]; const l1 = Math.hypot(...v1), l2 = Math.hypot(...v2); if (!l1 || !l2 || (v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2) < -0.5) return 0; return v1[0] * v2[1] - v1[1] * v2[0] > 0 ? 1 : -1; });
    // teeth: sharp corners that turn left, right, left, right...
    const out = []; let k = 1; while (k < pts.length - 1) { if (!sh[k]) { k++; continue; } let e = k + 1, cnt = 1; while (e < pts.length - 1 && sh[e] && sh[e] === -sh[e - 1]) { cnt++; e++; } if (cnt >= 3) out.push([k - 1, Math.min(pts.length - 1, e)]); k = e; } return out; }
  // sharp back-and-forth turns of similar size: returns the tooth height, or 0
  function zigzag(pts) { if (pts.length < 6) return 0; let sharp = 0; const seg = []; for (let k = 1; k < pts.length - 1; k++) { const a = pts[k - 1], b = pts[k], c = pts[k + 1]; const v1 = [a[0] - b[0], a[1] - b[1]], v2 = [c[0] - b[0], c[1] - b[1]]; const l1 = Math.hypot(...v1), l2 = Math.hypot(...v2); if (!l1 || !l2) continue; const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2); if (cos > 0.2) { sharp++; seg.push(Math.min(l1, l2)); } }
    let len = 0; for (let k = 1; k < pts.length; k++) len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); const m = seg.length ? seg.reduce((x, y) => x + y, 0) / seg.length : 0;
    return sharp >= 4 && sharp >= len / (m * 3.2) ? m * 0.8 : 0; }
  function addLine(ctx, kind, pts, conf) {
    const { w, h, seaD, U } = ctx; if (pts.length < 2) return; const at = (p) => seaD[clamp(Math.round(p[1]), 0, h - 1) * w + clamp(Math.round(p[0]), 0, w - 1)];
    const a = at(pts[0]), z = at(pts[pts.length - 1]); const coast = ctx.sw * 3 + U * 0.025;
    if (!kind) kind = Math.min(a, z) < coast ? 'river' : 'road';
    if (kind === 'river') { if (a < z) pts.reverse(); // run from source to mouth, and reach the water
      const e = pts[pts.length - 1], p = pts[pts.length - 2]; if (Math.min(a, z) < coast) { const dx = e[0] - p[0], dy = e[1] - p[1], L = Math.hypot(dx, dy) || 1; pts.push([clamp(e[0] + dx / L * (Math.min(a, z) + 6), 0, w - 1), clamp(e[1] + dy / L * (Math.min(a, z) + 6), 0, h - 1)]); } }
    let len = 0; for (let k = 1; k < pts.length; k++) len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
    ctx.items.push({ group: 'line', kind, pts, len, on: true, conf });
  }
  // a closed outline on land: a lake if empty inside, otherwise a border around a realm
  function loopItem(b, ctx) {
    const { w, items } = ctx; const mask = []; // pixels inside the loop
    const bg = new Uint8Array(b.bw * b.bh); for (let k = 0; k < bg.length; k++) bg[k] = b.S[k] ? 0 : 1; const hc = label(bg, b.bw, b.bh, false); const edge = new Set(); for (let y = 0; y < b.bh; y++) for (let x = 0; x < b.bw; x++) if (x === 0 || y === 0 || x === b.bw - 1 || y === b.bh - 1) { const l = hc.lab[y * b.bw + x]; if (l >= 0) edge.add(l); }
    let inner = 0; for (let k = 0; k < bg.length; k++) { const l = hc.lab[k]; if ((l >= 0 && !edge.has(l)) || b.S[k]) { mask.push((b.y0 + ((k / b.bw) | 0)) * w + b.x0 + (k % b.bw)); } }
    for (let k = 0; k < bg.length; k++) { const l = hc.lab[k]; if (l >= 0 && !edge.has(l)) { const i = (b.y0 + ((k / b.bw) | 0)) * w + b.x0 + (k % b.bw); if (ctx.stroke[i]) inner++; } }
    if (inner < mask.length * 0.02) items.push({ group: 'terrain', terrain: 'lake', px: Int32Array.from(mask), cx: b.cx, cy: b.cy, on: true, conf: 0.6, src: 'outline' });
    else { const S = Uint8Array.from(b.S); thin(S, b.bw, b.bh); const ps = skeletonPaths(S, b.bw, b.bh, 8); if (ps[0]) { const pts = simplify(ps[0].map(([x, y]) => [x + b.x0 + 0.5, y + b.y0 + 0.5]), 1.3); addLine(ctx, 'border', pts, 0.5); } }
  }

  // splat symbols, merge neighbours into areas
  function areasFromSymbols(terrain, list, ctx, minC) {
    const { w, h, N, land, items, U } = ctx; if (!list.length) return; const m = new Uint8Array(N);
    const minCount = minC || (terrain === 'mountains' ? 1 : terrain === 'marsh' ? 4 : 2);
    const sAvg = percentile(list.map((b) => b.s), 0.5);
    for (const b of list) { if (b.shape === 'range' || b.zig) { const rr = Math.max(3, (b.zig ? b.zig : b.bh) * 0.6); const pts = b.zigPts || []; if (!b.zig) for (let y = 0; y < b.bh; y += 2) for (let x = 0; x < b.bw; x += 2) if (b.S[y * b.bw + x]) pts.push([x + b.x0, y + b.y0]);
        for (const [px, py] of pts) for (let y = Math.max(0, Math.floor(py - rr)); y <= Math.min(h - 1, Math.ceil(py + rr)); y++) for (let x = Math.max(0, Math.floor(px - rr)); x <= Math.min(w - 1, Math.ceil(px + rr)); x++) if ((x - px) ** 2 + (y - py) ** 2 <= rr * rr) m[y * w + x] = 1; continue; }
      const rad = Math.max(3, b.s * (terrain === 'mountains' ? 0.75 : 0.85)); const cy = terrain === 'mountains' ? (b.cy + b.y1) / 2 : b.cy; for (let y = Math.max(0, Math.floor(cy - rad)); y <= Math.min(h - 1, Math.ceil(cy + rad)); y++) for (let x = Math.max(0, Math.floor(b.cx - rad * 1.15)); x <= Math.min(w - 1, Math.ceil(b.cx + rad * 1.15)); x++) if (((x - b.cx) / 1.15) ** 2 + (y - cy) ** 2 <= rad * rad) m[y * w + x] = 1; }
    // close: grow then shrink so neighbouring symbols merge into one area
    const k = Math.max(2, Math.min(sAvg, U * 0.05) * 1.1); const dOut = dist(m, w, h); const grown = new Uint8Array(N); for (let i = 0; i < N; i++) grown[i] = dOut[i] <= k ? 1 : 0; const dBack = dist(grown.map((v) => 1 - v), w, h); for (let i = 0; i < N; i++) m[i] = dBack[i] > k * 0.8 && land[i] ? 1 : 0;
    const cc = label(m, w, h, false); const groups = Array.from({ length: cc.n }, () => []); for (let i = 0; i < N; i++) if (cc.lab[i] >= 0) groups[cc.lab[i]].push(i);
    for (let g = 0; g < cc.n; g++) { const px = groups[g]; if (px.length < Math.max(20, N * 0.0004)) continue; const members = list.filter((b) => cc.lab[Math.round(b.cy) * w + Math.round(b.cx)] === g).length; if (members < minCount) continue;
      let sx = 0, sy = 0; for (const i of px) { sx += i % w; sy += (i / w) | 0; } items.push({ group: 'terrain', terrain, px: Int32Array.from(px), cx: sx / px.length, cy: sy / px.length, count: members, on: true, conf: Math.min(0.9, 0.4 + members * 0.08), src: 'symbols' }); }
  }

  // coloured areas on land: green woods, yellow deserts, brown hills...
  function findColourAreas(ctx) {
    const { w, h, N, land, fill, cls, items } = ctx; let landPx = 0; for (let i = 0; i < N; i++) landPx += land[i];
    for (let c = 0; c < CLASSES.length; c++) { const key = CLASSES[c]; if (key === 'blue') continue; const m = new Uint8Array(N); let tot = 0; for (let i = 0; i < N; i++) if (fill[i] && cls[i] === c && land[i]) { m[i] = 1; tot++; }
      if (tot < N * 0.002) continue;
      // the colour that covers most of the land is just "land colour"
      if (tot > landPx * 0.55 && (key === 'green' || key === 'yellow' || key === 'orange' || key === 'brown' || key === 'olive')) continue;
      const k = 2; const dO = dist(m, w, h); const g = new Uint8Array(N); for (let i = 0; i < N; i++) g[i] = dO[i] <= k ? 1 : 0; const dB = dist(g.map((v) => 1 - v), w, h); for (let i = 0; i < N; i++) m[i] = dB[i] > k && land[i] ? 1 : 0;
      const cc = label(m, w, h, false); const groups = Array.from({ length: cc.n }, () => []); for (let i = 0; i < N; i++) if (cc.lab[i] >= 0) groups[cc.lab[i]].push(i);
      for (const px of groups) { if (px.length < N * 0.0012) continue; let sx = 0, sy = 0, lum = 0; for (const i of px) { sx += i % w; sy += (i / w) | 0; } const terrain = colourTerrain(key, ctx, px); if (!terrain) continue; items.push({ group: 'terrain', terrain, px: Int32Array.from(px), cx: sx / px.length, cy: sy / px.length, on: true, conf: 0.75, src: 'colour', colour: key }); }
    }
  }
  function colourTerrain(key, ctx, px) { return { green: 'forest', olive: 'swamp', yellow: 'desert', orange: 'desert', brown: 'hills', red: 'volcanic', purple: null }[key]; }
  function mergeAreas(items, N) {
    const T = items.filter((it) => it.group === 'terrain'); const own = new Int32Array(N).fill(-1);
    for (let a = 0; a < T.length; a++) { const A = T[a]; if (A.dead) continue; let hit = -1; for (const i of A.px) { const o = own[i]; if (o >= 0 && o !== a && T[o].terrain === A.terrain && !T[o].dead) { hit = o; break; } }
      if (hit >= 0) { const B = T[hit]; const set = new Set(B.px); for (const i of A.px) set.add(i); B.px = Int32Array.from(set); B.count = (B.count || 0) + (A.count || 0); B.conf = Math.max(B.conf, A.conf); A.dead = true; for (const i of B.px) own[i] = hit; }
      else for (const i of A.px) if (own[i] < 0) own[i] = a; }
    for (let k = items.length - 1; k >= 0; k--) if (items[k].dead) items.splice(k, 1);
    for (const it of items) if (it.group === 'terrain') { let sx = 0, sy = 0; } }
  // coloured lakes found during land detection
  function findLakes(ctx) {
    const { w, h, N, lakes, items } = ctx; const cc = label(lakes, w, h, false); const groups = Array.from({ length: cc.n }, () => []); for (let i = 0; i < N; i++) if (cc.lab[i] >= 0) groups[cc.lab[i]].push(i);
    for (const px of groups) { if (px.length < 12) continue; let sx = 0, sy = 0; for (const i of px) { sx += i % w; sy += (i / w) | 0; } items.push({ group: 'terrain', terrain: 'lake', px: Int32Array.from(px), cx: sx / px.length, cy: sy / px.length, on: true, conf: 0.85, src: 'colour', colour: 'blue' }); }
  }
  // ---------------------------------------------------------------- finished and coloured maps
  // A painted map has no blank paper: land, sea and terrain are areas of colour, so it is read by colour, not by pen lines.
  function rgb2lab(r, g, b) {
    const f = (c) => (c > 0.04045 ? Math.pow((c + 0.055) / 1.055, 2.4) : c / 12.92); r = f(r); g = f(g); b = f(b);
    const t = (v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
    const x = t((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047), y = t(r * 0.2126 + g * 0.7152 + b * 0.0722), z = t((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; }
  const hexLab = (hx) => { const n = parseInt(hx.slice(1), 16); return rgb2lab(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
  const dE = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  // is this a drawing on paper, or a finished map? Drawings are mostly one bright paper colour
  function looksPainted(px, W, H, c) {
    // even out the lighting and paper tint first (photos), on a half-size grid
    const st = 2, gw = Math.floor(c.w / st), gh = Math.floor(c.h / st), G = gw * gh; const ch = [new Float32Array(G), new Float32Array(G), new Float32Array(G)];
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const s = ((c.y + y * st) * W + c.x + x * st) * 4; for (let k = 0; k < 3; k++) ch[k][y * gw + x] = px[s + k]; }
    const rb = Math.max(4, Math.round(Math.min(gw, gh) / 30));
    const maxF = (a) => { const t = new Float32Array(G), o = new Float32Array(G); for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { let m = 0; for (let d = -rb; d <= rb; d += 2) { const xx = x + d; if (xx >= 0 && xx < gw) { const v = a[y * gw + xx]; if (v > m) m = v; } } t[y * gw + x] = m; }
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { let m = 0; for (let d = -rb; d <= rb; d += 2) { const yy = y + d; if (yy >= 0 && yy < gh) { const v = t[yy * gw + x]; if (v > m) m = v; } } o[y * gw + x] = m; } return boxMean(o, gw, gh, rb); };
    const bg = ch.map(maxF); const cor = ch.map((a, k) => { const o = new Float32Array(G); for (let i = 0; i < G; i++) o[i] = Math.min(1, a[i] / Math.max(30, bg[k][i])); return o; });
    const bins = new Map(); const labs = []; let n = 0;
    for (let i = 0; i < G; i += 2) { const lab = rgb2lab(cor[0][i], cor[1][i], cor[2][i]); labs.push(lab); n++; if (lab[0] < 55) continue; const k = (Math.round(lab[0] / 6) << 16) | ((Math.round(lab[1] / 6) + 64) << 8) | (Math.round(lab[2] / 6) + 64); bins.set(k, (bins.get(k) || 0) + 1); }
    let best = 0, bk = 0; for (const [k, v] of bins) if (v > best) { best = v; bk = k; }
    const mode = [(bk >> 16) * 6, ((bk >> 8) & 255) * 6 - 384, (bk & 255) * 6 - 384]; let near = 0; for (const l of labs) if (dE(l, mode) < 12) near++;
    // finished maps are textured almost everywhere (trees, hatching, washes); a drawing is flat paper with thin lines
    const Lc = new Float32Array(G); for (let i = 0; i < G; i++) Lc[i] = 255 * (0.299 * cor[0][i] + 0.587 * cor[1][i] + 0.114 * cor[2][i]);
    let tex = 0, tn = 0; for (let y = 2; y < gh - 2; y += 2) for (let x = 2; x < gw - 2; x += 2) { let s1 = 0, s2 = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const v = Lc[(y + dy) * gw + x + dx]; s1 += v; s2 += v * v; } const sd = Math.sqrt(Math.max(0, s2 / 25 - (s1 / 25) ** 2)); if (sd > 6) tex++; tn++; }
    let mid = 0; for (let i = 0; i < G; i += 2) if (Lc[i] > 90 && Lc[i] < 215) mid++; mid /= Math.ceil(G / 2);
    const pa = near / n, tx = tex / tn; // a finished map in black ink still has grey shading and washes over a good part of it; a drawing is paper and lines
    const drawing = ((pa >= 0.95 || (pa >= 0.88 && tx < 0.5)) && mid < 0.085) || (tx < 0.33 && pa >= 0.25);
    return !drawing;
  }
  // most common class in a (2r+1)^2 window, per pixel
  function modeFilter(cl, K, w, h, r) {
    const best = new Float32Array(w * h).fill(-1), out = new Uint8Array(w * h); const m = new Uint8Array(w * h);
    for (let k = 0; k < K; k++) { for (let i = 0; i < w * h; i++) m[i] = cl[i] === k ? 1 : 0; const f = boxFrac(m, w, h, r); for (let i = 0; i < w * h; i++) if (f[i] > best[i]) { best[i] = f[i]; out[i] = k; } }
    return out;
  }
  // colours of the terrain in the Map Builder's own styles, plus everyday map colours; trees and mountain symbols count as their terrain
  function terrainPalettes() {
    const keep = ['grass', 'plains', 'forest', 'ancient', 'hills', 'mountains', 'desert', 'dunes', 'swamp', 'marsh', 'snow', 'tundra', 'volcanic', 'farmland', 'beach'];
    const pals = []; const T = MA.THEMES || {};
    for (const id in T) { const th = T[id]; if (!th.terrain) continue; const p = []; for (const k of keep) if (th.terrain[k]) p.push([k, hexLab(th.terrain[k])]);
      for (const [f, k] of [['tree', 'forest'], ['treeDark', 'forest'], ['mount', 'mountains'], ['mountShade', 'mountains'], ['snowcap', 'snow']]) if (th[f]) p.push([k, hexLab(th[f])]);
      pals.push({ id, p, water: [th.shallow, th.deep, th.river].filter(Boolean).map(hexLab) }); }
    const gen = { forest: ['#3f6b35', '#2e5a2a', '#4f7d3a'], grass: ['#8db35a', '#9fbf6a', '#7fa650'], plains: ['#c9c47e', '#bdb86c'], farmland: ['#d6c27a'], hills: ['#a99a62', '#9c8f5f'], mountains: ['#8c7f6e', '#a39684', '#6f665c'], desert: ['#e3c88b', '#dcb978'], dunes: ['#e9cf95'], swamp: ['#5d6b45', '#6a7350'], marsh: ['#7f9867'], snow: ['#f2f4f6', '#e6eaee'], tundra: ['#b9c2b6'], volcanic: ['#6b3a2c', '#4a2a22'], beach: ['#efe0b0'] };
    const gp = []; for (const k in gen) for (const c of gen[k]) gp.push([k, hexLab(c)]); pals.push({ id: 'natural', p: gp, water: ['#6aa6d6', '#3d7bb5', '#9cc7e6'].map(hexLab) });
    return pals;
  }
  function paintedMap(px, W0, H0, crop, f0, iw, ih, opts, t0, img) {
    const w = crop.w, h = crop.h, N = w * h, U = Math.max(w, h);
    // colour of every pixel (Lab), lightly smoothed to calm JPEG noise
    const LAB = [new Float32Array(N), new Float32Array(N), new Float32Array(N)];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = ((y + crop.y) * W0 + x + crop.x) * 4, i = y * w + x; const l = rgb2lab(px[s] / 255, px[s + 1] / 255, px[s + 2] / 255); LAB[0][i] = l[0]; LAB[1][i] = l[1]; LAB[2][i] = l[2]; }
    const dark = new Uint8Array(N); for (let i = 0; i < N; i++) dark[i] = LAB[0][i] < 38 ? 1 : 0;
    const Lraw = Float32Array.from(LAB[0]);
    for (const ch of LAB) { const t = Float32Array.from(ch); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; ch[i] = (t[i] * 4 + t[i - 1] + t[i + 1] + t[i - w] + t[i + w]) / 8; } }
    // 1. the map's main colours (k-means)
    const K = 12; const step = Math.max(1, Math.floor(N / 24000)); const S = []; for (let i = 0; i < N; i += step) S.push([LAB[0][i], LAB[1][i], LAB[2][i]]);
    let rs = 12345; const rnd = () => ((rs = (rs * 1103515245 + 12345) >>> 0) / 4294967296);
    const C = [S[Math.floor(rnd() * S.length)]]; const dmin = new Float32Array(S.length).fill(1e9);
    while (C.length < K) { let tot = 0; const c = C[C.length - 1]; for (let j = 0; j < S.length; j++) { const d = dE(S[j], c) ** 2; if (d < dmin[j]) dmin[j] = d; tot += dmin[j]; } let r = rnd() * tot, j = 0; for (; j < S.length - 1; j++) { r -= dmin[j]; if (r <= 0) break; } C.push(S[j].slice()); }
    for (let it = 0; it < 12; it++) { const acc = C.map(() => [0, 0, 0, 0]); for (const s of S) { let b = 0, bd = 1e9; for (let k = 0; k < K; k++) { const d = dE(s, C[k]); if (d < bd) { bd = d; b = k; } } const a = acc[b]; a[0] += s[0]; a[1] += s[1]; a[2] += s[2]; a[3]++; } for (let k = 0; k < K; k++) if (acc[k][3]) C[k] = [acc[k][0] / acc[k][3], acc[k][1] / acc[k][3], acc[k][2] / acc[k][3]]; }
    const cl = new Uint8Array(N); for (let i = 0; i < N; i++) { const p = [LAB[0][i], LAB[1][i], LAB[2][i]]; let b = 0, bd = 1e9; for (let k = 0; k < K; k++) { const d = dE(p, C[k]); if (d < bd) { bd = d; b = k; } } cl[i] = b; }
    const rr = Math.max(2, Math.round(U / 220)); const reg = modeFilter(cl, K, w, h, rr);
    // 2. sea: the coolest colour family that reaches the edges (looked for a little way in, past any frame)
    const inset = Math.round(U * 0.045); const ringCnt = new Float32Array(K), all = new Float32Array(K); let ringN = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; all[reg[i]]++; const d = Math.min(x, y, w - 1 - x, h - 1 - y); if (d >= inset && d < inset + Math.max(3, U * 0.02)) { ringCnt[reg[i]]++; ringN++; } }
    const cool = C.map((c) => -c[2] - 0.5 * c[1]);
    let seed = 0, bs = -1e9; for (let k = 0; k < K; k++) { if (all[k] < N * 0.01) continue; const sc = cool[k] + 40 * ringCnt[k] / Math.max(1, ringN); if (sc > bs) { bs = sc; seed = k; } }
    const coolMean = (() => { let s = 0, c = 0; for (let k = 0; k < K; k++) if (k !== seed) { s += cool[k] * all[k]; c += all[k]; } return c ? s / c : 0; })();
    // the sea often fades from deep to shallow: the same hue, lighter or darker
    const seaLike = C.map((c, k) => k === seed || dE(c, C[seed]) < 16 || (Math.hypot(c[1] - C[seed][1], c[2] - C[seed][2]) < 7 && Math.abs(c[0] - C[seed][0]) < 28) || (cool[seed] - coolMean > 12 && cool[k] > cool[seed] - 16 && cool[k] > coolMean + 10 && Math.abs(c[0] - C[seed][0]) < 40));
    // texture: open sea is smooth, land is drawn over (trees, hatching, washes). Needed when sea and land share colours
    const Lr = new Float32Array(N), L2 = new Float32Array(N); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s0 = ((y + crop.y) * W0 + x + crop.x) * 4, i = y * w + x; const v = (0.299 * px[s0] + 0.587 * px[s0 + 1] + 0.114 * px[s0 + 2]) / 2.55; Lr[i] = v; L2[i] = v * v; }
    const tr = Math.max(2, Math.round(U / 300)), mL = boxMean(Lr, w, h, tr), mL2 = boxMean(L2, w, h, tr); const tex0 = new Float32Array(N); for (let i = 0; i < N; i++) tex0[i] = Math.sqrt(Math.max(0, mL2[i] - mL[i] * mL[i]));
    const tex = boxMean(tex0, w, h, rr * 2);
    const ringTex = []; for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const i = y * w + x; const d = Math.min(x, y, w - 1 - x, h - 1 - y); if (d >= inset && d < inset + Math.max(3, U * 0.03) && reg[i] === seed) ringTex.push(tex[i]); }
    const landCool = (() => { let s = 0, c = 0; for (let k = 0; k < K; k++) if (!seaLike[k] || k === seed) { if (k === seed) continue; s += cool[k] * all[k]; c += all[k]; } return c ? s / c : cool[seed]; })();
    const distinct = cool[seed] - landCool > 12; const texT = Math.max(2.5, percentile(ringTex.length ? ringTex : [3], 0.8) * 1.6 + 1.5);
    const blueK = C.map((c, k) => cool[k] > coolMean + 12);
    const wat = new Uint8Array(N); for (let i = 0; i < N; i++) wat[i] = seaLike[reg[i]] && ((distinct && blueK[reg[i]]) || tex[i] < texT * (distinct ? 1.8 : 1)) ? 1 : 0;
    const wc = label(wat, w, h, false); const touch = new Uint8Array(wc.n), wa = new Int32Array(wc.n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const l = wc.lab[y * w + x]; if (l < 0) continue; wa[l]++; const d = Math.min(x, y, w - 1 - x, h - 1 - y); if (d <= inset + 2) touch[l] = 1; }
    const land = new Uint8Array(N), lakes = new Uint8Array(N);
    for (let i = 0; i < N; i++) { const l = wc.lab[i]; if (l >= 0 && (touch[l] || wa[l] > N * 0.004)) land[i] = 0; else { land[i] = 1; if (l >= 0 && wa[l] > N * 0.0006) lakes[i] = 1; } }
    // ink-only maps (black and white): sea and blank land are the same paper, so the sea is what can be reached from the edge
    // without crossing the coastline's ink or the land's drawing
    let maxChroma = 0; for (let k = 0; k < K; k++) if (all[k] > N * 0.02) maxChroma = Math.max(maxChroma, Math.hypot(C[k][1], C[k][2]));
    if (maxChroma < 9) { const bar = new Uint8Array(N); for (let i = 0; i < N; i++) if (Lr[i] < 55 || tex0[i] > 7) bar[i] = 1;
      const b2 = Uint8Array.from(bar); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (bar[i]) { b2[i - 1] = b2[i + 1] = b2[i - w] = b2[i + w] = 1; } }
      const sea = new Uint8Array(N); const st = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const d = Math.min(x, y, w - 1 - x, h - 1 - y); const i = y * w + x; if (d >= inset && d <= inset + 2 && !b2[i]) { sea[i] = 1; st.push(i); } }
      while (st.length) { const c = st.pop(); const cx = c % w, cy = (c / w) | 0; for (const [dx, dy] of N4) { const X = cx + dx, Y = cy + dy; if (X < inset || Y < inset || X >= w - inset || Y >= h - inset) continue; const j = Y * w + X; if (!sea[j] && !b2[j]) { sea[j] = 1; st.push(j); } } }
      // give back the ink border on the sea side
      const sd = dist(sea, w, h); for (let i = 0; i < N; i++) { land[i] = sd[i] <= 2.5 && !(Lr[i] < 55 && sd[i] > 1.5) ? 0 : 1; if (sea[i]) land[i] = 0; lakes[i] = 0; } }
    // the frame outside the inset follows whatever is just inside it
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const d = Math.min(x, y, w - 1 - x, h - 1 - y); if (d >= inset) continue; const X = clamp(x, inset, w - 1 - inset), Y = clamp(y, inset, h - 1 - inset); land[y * w + x] = land[Y * w + X]; lakes[y * w + x] = 0; }
    // things drawn in the sea (compass, cartouche, sea monsters) are not islands: islands are made of the land's colours
    { const cc = label(land, w, h, false); const ar = new Int32Array(cc.n); for (let i = 0; i < N; i++) if (cc.lab[i] >= 0) ar[cc.lab[i]]++; let big = 0; for (let l = 1; l < cc.n; l++) if (ar[l] > ar[big]) big = l;
      const share = new Float32Array(K); for (let i = 0; i < N; i++) if (cc.lab[i] === big) share[reg[i]]++; const landK = share.map((v) => v > ar[big] * 0.04);
      const ok = new Int32Array(cc.n); for (let i = 0; i < N; i++) { const l = cc.lab[i]; if (l >= 0 && landK[reg[i]]) ok[l]++; }
      for (let i = 0; i < N; i++) { const l = cc.lab[i]; if (l >= 0 && l !== big && ar[l] < N * 0.03 && ok[l] < ar[l] * 0.55) land[i] = 0; } }
    cleanMask(land, w, h, Math.max(12, N * 0.00008), lakes);
    // 3. terrain: match the colours to the closest map style (the Map Builder's own, or everyday colours)
    const pals = terrainPalettes(); const landCnt = new Float32Array(K); for (let i = 0; i < N; i++) if (land[i] && !lakes[i]) landCnt[reg[i]]++;
    let pal = pals[pals.length - 1], pbest = 1e9; for (const P of pals) { let tot = 0, wsum = 0; for (let k = 0; k < K; k++) { if (!landCnt[k] || seaLike[k]) continue; let m = 1e9; for (const [, l] of P.p) m = Math.min(m, dE(C[k], l)); tot += m * landCnt[k]; wsum += landCnt[k]; } tot /= Math.max(1, wsum); if (tot < pbest) { pbest = tot; pal = P; } }
    const tOf = C.map((c) => { let b = 'grass', bd = 1e9; for (const [k, l] of pal.p) { const d = dE(c, l); if (d < bd) { bd = d; b = k; } } return b; });
    // texture: mountains are drawn with light and shade, so many colours in a small window
    const reg2 = modeFilter(reg, K, w, h, Math.max(3, Math.round(U / 120)));
    const tKey = []; const tIdx = new Uint8Array(N).fill(255);
    for (let i = 0; i < N; i++) { if (!land[i] || lakes[i]) continue; const k = tOf[seaLike[reg2[i]] ? reg[i] : reg2[i]]; let j = tKey.indexOf(k); if (j < 0) { j = tKey.length; tKey.push(k); } tIdx[i] = j; }
    const items = [];
    { const cc = labelBy(tIdx, w, h, false); const groups = Array.from({ length: cc.n }, () => []); for (let i = 0; i < N; i++) if (cc.lab[i] >= 0) groups[cc.lab[i]].push(i);
      for (const g of groups) { if (g.length < N * 0.0012 || maxChroma < 9) continue; const k = tKey[tIdx[g[0]]]; let sx = 0, sy = 0; for (const i of g) { sx += i % w; sy += (i / w) | 0; } items.push({ group: 'terrain', terrain: k, px: Int32Array.from(g), cx: sx / g.length, cy: sy / g.length, on: true, conf: 0.7, src: 'colour', count: 0 }); } }
    { const cc = label(lakes, w, h, false); const groups = Array.from({ length: cc.n }, () => []); for (let i = 0; i < N; i++) if (cc.lab[i] >= 0 && land[i]) groups[cc.lab[i]].push(i);
      for (const g of groups) { if (g.length < 12) continue; let sx = 0, sy = 0; for (const i of g) { sx += i % w; sy += (i / w) | 0; } items.push({ group: 'terrain', terrain: 'lake', px: Int32Array.from(g), cx: sx / g.length, cy: sy / g.length, on: true, conf: 0.8, src: 'colour' }); } }
    // 4. rivers: thin lines of water colour running across the land
    { const riv = new Uint8Array(N); const wl = pal.water || []; for (let i = 0; i < N; i++) { if (!land[i] || lakes[i]) continue; const p = [LAB[0][i], LAB[1][i], LAB[2][i]]; if (seaLike[cl[i]] || wl.some((l) => dE(p, l) < 14)) riv[i] = 1; }
      // thin rivers vanish at working size: look for blue lines on a sharper copy and carry them down
      if (img) { const sc = Math.min(2.5, 1900 / Math.max(w, h) ) ; if (sc > 1.2) { const hw = Math.round(w * sc), hh = Math.round(h * sc); const cv = document.createElement('canvas'); cv.width = hw; cv.height = hh; const cx = cv.getContext('2d', { willReadFrequently: true });
          cx.drawImage(img, crop.x / f0, crop.y / f0, crop.w / f0, crop.h / f0, 0, 0, hw, hh); const hp = cx.getImageData(0, 0, hw, hh).data; const HN = hw * hh; const q = new Float32Array(HN);
          // the river colour is the sea's colour (both water); find the sea's colour from open water away from the coast
          const far = dist(land, w, h); let sr = 0, sg = 0, sb = 0, sn = 0; for (let y = 0; y < hh; y += 3) for (let x = 0; x < hw; x += 3) { const j = Math.min(h - 1, (y / sc) | 0) * w + Math.min(w - 1, (x / sc) | 0); if (land[j] || far[j] < 6) continue; const k = (y * hw + x) * 4; sr += hp[k]; sg += hp[k + 1]; sb += hp[k + 2]; sn++; }
          if (sn > 50 && maxChroma >= 9) { sr /= sn; sg /= sn; sb /= sn; const keep = Uint8Array.from(riv); riv.fill(0);
            for (let i = 0; i < HN; i++) { const r = hp[i * 4], g = hp[i * 4 + 1], b = hp[i * 4 + 2]; const blue = b - (r + g) / 2; q[i] = Math.hypot(r - sr, g - sg, b - sb) - (blue > 15 && b > r + 25 && g > r ? 25 : 0); }
            const qm = boxMean(q, hw, hh, Math.max(4, Math.round(sc * 4))); const wetM = land.map((v, i) => (!v || lakes[i] ? 1 : 0)); { const wc2 = label(wetM, w, h, false); const ar2 = new Int32Array(wc2.n); for (let i = 0; i < N; i++) if (wc2.lab[i] >= 0) ar2[wc2.lab[i]]++; for (let i = 0; i < N; i++) if (wetM[i] && ar2[wc2.lab[i]] < N * 0.0008) wetM[i] = 0; } const sd = dist(wetM, w, h);
            // a river is a thin line: land on both sides of it, close by
            const ko = Math.max(3, Math.round(sc * 1.8)), kd = Math.round(ko * 0.75); const thinAt = (x, y) => { if (x < ko || y < ko || x >= hw - ko || y >= hh - ko) return false; const i = y * hw + x, v = q[i] + 25;
              return (q[i - ko] > v && q[i + ko] > v) || (q[i - ko * hw] > v && q[i + ko * hw] > v) || (q[i - kd * hw - kd] > v && q[i + kd * hw + kd] > v) || (q[i - kd * hw + kd] > v && q[i + kd * hw - kd] > v); };
            for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) { const i = y * hw + x; if (q[i] < 42 && qm[i] - q[i] > 28 && thinAt(x, y)) { const j = Math.min(h - 1, (y / sc) | 0) * w + Math.min(w - 1, (x / sc) | 0); if (sd[j] > 2) riv[j] = 1; } }
            let got = 0; for (let i = 0; i < N; i++) got += riv[i]; if (got < N * 0.0004) riv.set(keep); }
          } }
      const cc = label(riv, w, h, true); const n = cc.n; const x0 = new Int32Array(n).fill(1e9), y0 = new Int32Array(n).fill(1e9), x1 = new Int32Array(n).fill(-1), y1 = new Int32Array(n).fill(-1), ar = new Int32Array(n);
      for (let i = 0; i < N; i++) { const l = cc.lab[i]; if (l < 0) continue; ar[l]++; const x = i % w, y = (i / w) | 0; if (x < x0[l]) x0[l] = x; if (x > x1[l]) x1[l] = x; if (y < y0[l]) y0[l] = y; if (y > y1[l]) y1[l] = y; }
      for (let l = 0; l < n; l++) { const bw = x1[l] - x0[l] + 1, bh = y1[l] - y0[l] + 1, len = Math.hypot(bw, bh); if (len < U * 0.05 || ar[l] > len * 6) continue;
        const Sk = new Uint8Array(bw * bh); for (let y = y0[l]; y <= y1[l]; y++) for (let x = x0[l]; x <= x1[l]; x++) if (cc.lab[y * w + x] === l) Sk[(y - y0[l]) * bw + x - x0[l]] = 1; thin(Sk, bw, bh);
        for (const p of skeletonPaths(Sk, bw, bh, U * 0.04)) { let pts = simplify(p.map(([x, y]) => [x + x0[l] + 0.5, y + y0[l] + 0.5]), 1.5); if (pts.length < 2) continue;
          // flow towards the sea
          const near = (q) => { let best = 1e9; for (let r = 1; r < U * 0.05; r += 2) { for (let a = 0; a < 6.28; a += 0.5) { const X = Math.round(q[0] + Math.cos(a) * r), Y = Math.round(q[1] + Math.sin(a) * r); if (X < 0 || Y < 0 || X >= w || Y >= h) continue; if (!land[Y * w + X]) return r; } } return best; };
          if (near(pts[0]) < near(pts[pts.length - 1])) pts.reverse();
          let L = 0; for (let k = 1; k < pts.length; k++) L += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
          items.push({ group: 'line', kind: 'river', pts, len: L, on: true, conf: 0.7 }); } } }
    items.forEach((it, k) => (it.id = 'd' + k));
    let landPx = 0; for (let i = 0; i < N; i++) landPx += land[i];
    // 8. settlements: small round badges with a dark rim and an emblem inside
    { const lm = boxMean(Lraw, w, h, Math.max(4, Math.round(U / 60))); const dk = new Uint8Array(N); for (let i = 0; i < N; i++) dk[i] = Lraw[i] < lm[i] - 16 || Lraw[i] < 40 ? 1 : 0;
      const cc = label(dk, w, h, true); const n = cc.n, x0 = new Int32Array(n).fill(1e9), y0 = new Int32Array(n).fill(1e9), x1 = new Int32Array(n).fill(-1), y1 = new Int32Array(n).fill(-1);
      for (let i = 0; i < N; i++) { const l = cc.lab[i]; if (l < 0) continue; const x = i % w, y = (i / w) | 0; if (x < x0[l]) x0[l] = x; if (x > x1[l]) x1[l] = x; if (y < y0[l]) y0[l] = y; if (y > y1[l]) y1[l] = y; }
      const lo = U * 0.007, hi = U * 0.045; const found = [];
      for (let l = 0; l < n; l++) { const bw = x1[l] - x0[l] + 1, bh = y1[l] - y0[l] + 1; if (bw < lo || bh < lo || bw > hi || bh > hi || Math.abs(bw - bh) > Math.max(bw, bh) * 0.3) continue;
        const cx = (x0[l] + x1[l]) / 2, cy = (y0[l] + y1[l]) / 2, R = (bw + bh) / 4; const bins = new Uint8Array(24); let rim = 0, tot = 0, inner = 0, innerN = 0;
        for (let y = y0[l]; y <= y1[l]; y++) for (let x = x0[l]; x <= x1[l]; x++) { const i = y * w + x, d = Math.hypot(x - cx, y - cy);
          if (d < R * 0.55) { innerN++; if (dk[i]) inner++; }
          if (cc.lab[i] !== l) continue; tot++; if (d > R * 0.72 && d < R * 1.15) { rim++; bins[Math.floor(((Math.atan2(y - cy, x - cx) + Math.PI) / (2 * Math.PI)) * 24) % 24] = 1; } }
        let cov = 0; for (const v of bins) cov += v; const lnd = land[Math.round(cy) * w + Math.round(cx)] || land[Math.round(cy) * w + Math.round(Math.min(w - 1, cx + R * 1.5))] || land[Math.round(cy) * w + Math.round(Math.max(0, cx - R * 1.5))];
        if ((cov >= 19 && rim > tot * 0.3 || cov >= 16 && rim > tot * 0.5 && inner > innerN * 0.15) && innerN && inner / innerN > 0.06 && inner / innerN < 0.85 && lnd) found.push({ cx, cy, R, src: 'rim' }); }
      // ...or the inside of a dark ring, found even when roads run into the rim
      { const nd = dk.map((v) => 1 - v); const ch = label(nd, w, h, false); const m = ch.n, a0 = new Int32Array(m).fill(1e9), b0 = new Int32Array(m).fill(1e9), a1 = new Int32Array(m).fill(-1), b1 = new Int32Array(m).fill(-1), cn = new Int32Array(m);
        for (let i = 0; i < N; i++) { const l = ch.lab[i]; if (l < 0) continue; cn[l]++; const x = i % w, y = (i / w) | 0; if (x < a0[l]) a0[l] = x; if (x > a1[l]) a1[l] = x; if (y < b0[l]) b0[l] = y; if (y > b1[l]) b1[l] = y; }
        for (let l = 0; l < m; l++) { const bw = a1[l] - a0[l] + 1, bh = b1[l] - b0[l] + 1; if (bw < lo * 1.1 || bh < lo * 1.1 || bw > hi || bh > hi || Math.abs(bw - bh) > Math.max(bw, bh) * 0.25) continue; const fill = cn[l] / (bw * bh); if (fill < 0.4 || fill > 0.8) continue;
          const cx = (a0[l] + a1[l]) / 2, cy = (b0[l] + b1[l]) / 2, R = (bw + bh) / 4; let emb = 0, en = 0, out = 0;
          for (let y = b0[l]; y <= b1[l]; y++) for (let x = a0[l]; x <= a1[l]; x++) { const i = y * w + x, d = Math.hypot(x - cx, y - cy); if (d < R * 0.5) { en++; if (dk[i]) emb++; } if (ch.lab[i] === l && d > R * 1.15) out++; }
          // a closed dark rim around it: sample just outside the hole in 16 directions
          let rimN = 0; for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; let hit = false; for (let r = R * 0.85; r < R * 1.5 + 2; r += 0.7) { const X = Math.round(cx + Math.cos(a) * r), Y = Math.round(cy + Math.sin(a) * r); if (X < 0 || Y < 0 || X >= w || Y >= h) break; if (dk[Y * w + X]) { hit = true; break; } } if (hit) rimN++; }
          if (rimN >= 15 && en && emb / en > 0.1 && emb / en < 0.7 && out < cn[l] * 0.08 && land[Math.round(cy) * w + Math.round(cx)] !== undefined && !found.some((f) => Math.hypot(f.cx - cx, f.cy - cy) < R * 1.5)) found.push({ cx, cy, R: R * 1.2, src: 'hole' }); } }
      // ...or a pale disc standing out from a dark painted ground
      { const br = new Uint8Array(N); for (let i = 0; i < N; i++) br[i] = Lraw[i] > lm[i] + 12 && Lraw[i] > 62 ? 1 : 0; const cb = label(br, w, h, false); const m = cb.n, a0 = new Int32Array(m).fill(1e9), b0 = new Int32Array(m).fill(1e9), a1 = new Int32Array(m).fill(-1), b1 = new Int32Array(m).fill(-1), cn = new Int32Array(m);
        for (let i = 0; i < N; i++) { const l = cb.lab[i]; if (l < 0) continue; cn[l]++; const x = i % w, y = (i / w) | 0; if (x < a0[l]) a0[l] = x; if (x > a1[l]) a1[l] = x; if (y < b0[l]) b0[l] = y; if (y > b1[l]) b1[l] = y; }
        for (let l = 0; l < m; l++) { const bw = a1[l] - a0[l] + 1, bh = b1[l] - b0[l] + 1; if (bw < lo || bh < lo || bw > hi || bh > hi || Math.abs(bw - bh) > Math.max(bw, bh) * 0.25) continue; const fill = cn[l] / (bw * bh); if (fill < 0.4 || fill > 0.76) continue;
          const cx = (a0[l] + a1[l]) / 2, cy = (b0[l] + b1[l]) / 2, R = (bw + bh) / 4; const bins = new Uint8Array(24); let out = 0;
          for (let y = b0[l]; y <= b1[l]; y++) for (let x = a0[l]; x <= a1[l]; x++) { const i = y * w + x; if (cb.lab[i] !== l) continue; const d = Math.hypot(x - cx, y - cy); if (d > R * 1.12) out++; if (d > R * 0.6) bins[Math.floor(((Math.atan2(y - cy, x - cx) + Math.PI) / (2 * Math.PI)) * 24) % 24] = 1; }
          let cov = 0; for (const v of bins) cov += v; if (cov >= 21 && out < cn[l] * 0.06 && !found.some((f) => Math.hypot(f.cx - cx, f.cy - cy) < R)) found.push({ cx, cy, R: R * 1.08, src: 'disc' }); } }
      if (found.length) { const rs2 = found.map((f) => f.R).sort((a, b) => a - b); const rm = rs2[rs2.length >> 1];
        // badges on one map are drawn at a few sizes; a swarm of look-alikes (patterned ground) is not towns
        for (let k = found.length - 1; k >= 0; k--) { const f = found[k]; const crowd = found.filter((o) => o !== f && Math.hypot(o.cx - f.cx, o.cy - f.cy) < f.R * 6).length; if (f.R < rm * 0.55 || f.R > rm * 2.2 || crowd >= 3) found.splice(k, 1); }
        for (const f of found) { if (items.some((it) => it.group === 'place' && Math.hypot(it.x - f.cx, it.y - f.cy) < f.R * 2)) continue; items.push({ group: 'place', type: f.R > rm * 1.25 ? 'city' : f.R < rm * 0.8 ? 'village' : 'town', x: f.cx, y: f.cy, size: f.R * 2, on: true, shape: 'badge', conf: 0.75 }); } } }
    return { kind: 'map', w, h, crop: { x: crop.x / f0, y: crop.y / f0, w: crop.w / f0, h: crop.h / f0 }, srcW: iw, srcH: ih, land, items, ink: dark, gaps: 0, stroke: 2, landFrac: landPx / N, unread: 0, ms: Math.round(performance.now() - t0), style: pal.id, masks: null, debug: opts.debug ? { reg, C, seed, seaLike, texT, distinct } : null };
  }
  SD._internal = { dist, label, thin, skeletonPaths, simplify };
  // ink of a box drawn on a result (for names added later, e.g. by Claude)
  SD.inkFor = (res, box, size, avoid) => (res && res.ink ? inkIn(res.ink, res.w, res.h, [{ box, size }], avoid)[0] : new Int32Array(0));
})(window.MA);
