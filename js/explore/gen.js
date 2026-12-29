/* D&D Map Builder - 3D Explore: turns a 2D world map into a 3D heightfield world.
   Pure JavaScript (no Three.js) so it can be tested in node. Everything is deterministic from the world seed. */
'use strict';
(function (MA) {
  const U = MA.util, GEO = MA.geom;
  const T = MA.T;
  const X = MA.X = MA.X || {};

  // ---------------- noise ----------------
  X.simplex = function (seed) {
    const r = U.rng(seed >>> 0); const p = new Uint8Array(256); for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
    const perm = new Uint8Array(512), pm12 = new Uint8Array(512); for (let i = 0; i < 512; i++) { perm[i] = p[i & 255]; pm12[i] = perm[i] % 12; }
    const gx = [1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0], gy = [1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1];
    const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
    function n2(xin, yin) {
      const s = (xin + yin) * F2; const i = Math.floor(xin + s), j = Math.floor(yin + s); const t = (i + j) * G2;
      const x0 = xin - (i - t), y0 = yin - (j - t); const i1 = x0 > y0 ? 1 : 0, j1 = 1 - i1;
      const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2; const ii = i & 255, jj = j & 255;
      let n = 0, tt = 0.5 - x0 * x0 - y0 * y0; if (tt > 0) { const g = pm12[ii + perm[jj]]; tt *= tt; n += tt * tt * (gx[g] * x0 + gy[g] * y0); }
      tt = 0.5 - x1 * x1 - y1 * y1; if (tt > 0) { const g = pm12[ii + i1 + perm[jj + j1]]; tt *= tt; n += tt * tt * (gx[g] * x1 + gy[g] * y1); }
      tt = 0.5 - x2 * x2 - y2 * y2; if (tt > 0) { const g = pm12[ii + 1 + perm[jj + 1]]; tt *= tt; n += tt * tt * (gx[g] * x2 + gy[g] * y2); }
      return 70 * n; // -1..1
    }
    n2.fbm = (x, y, oct) => { let s = 0, a = 1, f = 1, nn = 0; for (let o = 0; o < oct; o++) { s += n2(x * f, y * f) * a; nn += a; a *= 0.5; f *= 2.03; } return s / nn; };
    n2.ridged = (x, y, oct) => { let s = 0, a = 1, f = 1, nn = 0, w = 1; for (let o = 0; o < oct; o++) { let v = 1 - Math.abs(n2(x * f, y * f)); v *= v; v *= w; w = U.clamp(v * 1.6, 0, 1); s += v * a; nn += a; a *= 0.5; f *= 2.1; } return s / nn; };
    return n2;
  };
  const smooth = (e0, e1, x) => { const t = U.clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
  X.smoothstep = smooth;

  // separable box blur, applied twice (approx gaussian)
  function blur(src, W, H, r) {
    if (r <= 0) return src; const tmp = new Float32Array(W * H), out = new Float32Array(src); const R = Math.max(1, Math.round(r));
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 0; y < H; y++) { let acc = 0; const row = y * W; for (let x = -R; x <= R; x++) acc += out[row + U.clamp(x, 0, W - 1)]; for (let x = 0; x < W; x++) { tmp[row + x] = acc / (2 * R + 1); acc += out[row + Math.min(W - 1, x + R + 1)] - out[row + Math.max(0, x - R)]; } }
      for (let x = 0; x < W; x++) { let acc = 0; for (let y = -R; y <= R; y++) acc += tmp[U.clamp(y, 0, H - 1) * W + x]; for (let y = 0; y < H; y++) { out[y * W + x] = acc / (2 * R + 1); acc += tmp[Math.min(H - 1, y + R + 1) * W + x] - tmp[Math.max(0, y - R) * W + x]; } }
    }
    return out;
  }
  function bil(F, W, H, u, v) { // bilinear in cell-centre space
    u -= 0.5; v -= 0.5; if (u < 0) u = 0; if (v < 0) v = 0; if (u > W - 1.001) u = W - 1.001; if (v > H - 1.001) v = H - 1.001;
    const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, k = y0 * W + x0;
    const a = F[k] + (F[k + 1] - F[k]) * fx, b = F[k + W] + (F[k + W + 1] - F[k + W]) * fx; return a + (b - a) * fy;
  }

  // per-terrain relief weights: mountain, hill, flat, dune, valley, cliff
  const RW = {};
  const setW = (k, m, h, f, d, v, c) => { RW[T[k]] = [m, h, f, d, v, c]; };
  setW('grass', 0, 0.12, 0.3, 0, 0, 0); setW('plains', 0, 0.05, 0.6, 0, 0, 0); setW('forest', 0, 0.22, 0.1, 0, 0, 0); setW('ancient', 0, 0.3, 0, 0, 0, 0);
  setW('hills', 0.02, 1, 0, 0, 0, 0); setW('mountains', 1, 0.4, 0, 0, 0, 0); setW('desert', 0, 0.15, 0.3, 0.25, 0, 0); setW('dunes', 0, 0, 0.3, 1, 0, 0);
  setW('swamp', 0, 0, 1, 0, 0.45, 0); setW('marsh', 0, 0, 1, 0, 0.3, 0); setW('snow', 0.3, 0.45, 0, 0, 0, 0); setW('tundra', 0.08, 0.3, 0.2, 0, 0, 0);
  setW('lake', 0, 0, 1, 0, 0, 0); setW('cliffs', 0.35, 0.4, 0, 0, 0, 1); setW('volcanic', 0.55, 0.3, 0, 0, 0, 0); setW('farmland', 0, 0, 1, 0, 0, 0);
  setW('beach', 0, 0, 1, 0, 0, 0); setW('valley', 0, 0, 0.6, 0, 1, 0);

  // mask bits (per heightmap sample)
  const M = X.MASK = { ROAD: 1, RIVER: 2, TOWN: 4, LAKE: 8, BUILD: 16, PLAZA: 32, WOODS: 64, NOVEG: 128 };
  X.FT = 0.3048; // feet -> metres

  // ---------------- main build ----------------
  X.buildWorld = async function (world, opt, progress) {
    opt = opt || {}; progress = progress || (() => {});
    const tick = () => new Promise((r) => setTimeout(r, 0));
    const W = world.W, H = world.H; const CELL = opt.cell || 32; const sizeX = W * CELL, sizeZ = H * CELL;
    const SP = Math.max(opt.minSpacing || 4, Math.ceil(Math.max(sizeX, sizeZ) / (opt.maxSamples || 2048) * 4) / 4);
    const NX = Math.floor(sizeX / SP) + 1, NZ = Math.floor(sizeZ / SP) + 1;
    const seed = (world.seed >>> 0) || 1; const nz = X.simplex(seed), nz2 = X.simplex(seed ^ 0x9e3779b9), nz3 = X.simplex(seed ^ 0x51ed27);
    // the shoreline of the painted map: the land rises and the water lies exactly where the map shows it (js/water-places.js)
    const WA = MA.Water && MA.Water.shoreOf ? MA.Water : null, SHORE = WA && WA.shoreOf(world), wt = WA && WA.of(world); const wet = new Uint8Array(NX * NZ); // 1 sea, 2 lake or pond
    if (WA) WA.flows(world);
    const CUT = WA && WA.cutsOf ? WA.cutsOf(world) : null; const bodyProps = new Map(); const propsOf = (id) => { if (!bodyProps.has(id)) { const b = wt.bodies[id]; bodyProps.set(id, b ? WA.props(b, world) : null); } return bodyProps.get(id); };
    // how far down the bed is: x runs from 0 at the shore to 1 where the water is deepest
    const bedAt = (p, x, most) => { const depth = U.clamp(p.depth * X.FT, 0.5, most); return depth * WA.profile(x, p.bank.style === 'wall' ? 0.06 : 0.12 + 0.88 * (1 - p.bank.slope)); };
    const G = { wet, world, CELL, SP, NX, NZ, sizeX, sizeZ, seed, nz, M };
    progress(0.02, 'Reading the map');

    // ---- per-cell fields ----
    const E0 = new Float32Array(W * H); const tw = [0, 1, 2, 3, 4, 5].map(() => new Float32Array(W * H)); const lakeC = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x; let e = world.elev[i];
      const edge = Math.min(x, y, W - 1 - x, H - 1 - y); if (edge < 3) e = Math.min(e, -6 - (3 - edge) * 10); // world edge sinks into the sea
      E0[i] = e; const t = world.terrain[i]; const w = RW[t] || RW[0]; if (e > 0) for (let k = 0; k < 6; k++) tw[k][i] = w[k];
      if (t === T.lake && world.elev[i] > 0) lakeC[i] = 1;
      else if (WA && WA.fineBlock) { const b = WA.fineBlock(world, i); if (b && b.wet && !b.sea) lakeC[i] = 1; } // a pond or stream painted smaller than a cell
    }
    const E = blur(E0, W, H, 1); const wM = blur(tw[0], W, H, 2), wH = blur(tw[1], W, H, 1.5), wF = blur(tw[2], W, H, 1.2), wD = blur(tw[3], W, H, 1.2), wV = blur(tw[4], W, H, 1.5), wC = blur(tw[5], W, H, 1);
    const LK = lakeC; const lakeNear = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) if (lakeC[i] || (WA && WA.fineBlock && WA.fineBlock(world, i))) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const x = i % W + dx, y = ((i / W) | 0) + dy; if (x >= 0 && y >= 0 && x < W && y < H) lakeNear[y * W + x] = 1; }
    G.cellE = E;

    // ---- heightfield + biome ----
    const N = NX * NZ; const h = new Float32Array(N); const biome = new Uint8Array(N); const wl = new Float32Array(N).fill(-1e4); const mask = new Uint8Array(N);
    const lakeF = new Float32Array(N);
    G.h = h; G.biome = biome; G.wl = wl; G.mask = mask;
    const terr = world.terrain;
    // large-scale noise on a coarse lattice (every CS samples), bilinear-upsampled in the fine loop
    const CS = 4, CX = Math.ceil((NX - 1) / CS) + 2, CZ = Math.ceil((NZ - 1) / CS) + 2;
    const cUnd = new Float32Array(CX * CZ), cHill = new Float32Array(CX * CZ), cRidge = new Float32Array(CX * CZ), cWarp = new Float32Array(CX * CZ), cRoll = new Float32Array(CX * CZ), cBluff = new Float32Array(CX * CZ);
    for (let cj = 0; cj < CZ; cj++) for (let ci = 0; ci < CX; ci++) { const Xm = ci * CS * SP, Z = cj * CS * SP, q = cj * CX + ci;
      cUnd[q] = nz.fbm(Xm / 760, Z / 760, 4) * 15 + nz2.fbm(Xm / 150, Z / 150, 3) * 3.2; cHill[q] = 0.55 + 0.45 * nz2.fbm(Xm / 270 + 13, Z / 270 - 7, 4);
      cRidge[q] = nz.ridged(Xm / 820 + 31, Z / 820 - 11, 5); cWarp[q] = nz.fbm(Xm / 240, Z / 240, 2) * 3.2;
      // rolling country: some regions are open plains, others are hilly with bluffs and ledges
      const region = smooth(-0.35, 0.45, nz2.fbm(Xm / 2600 + 71, Z / 2600 - 23, 3)); const roll = 1 - Math.abs(nz3.fbm(Xm / 520 - 5, Z / 520 + 9, 4)); const swell = nz.fbm(Xm / 1400 - 41, Z / 1400 + 17, 3);
      cRoll[q] = (roll * roll * 30 + swell * 16) * (0.25 + 0.75 * region) + nz2.fbm(Xm / 90 + 3, Z / 90 - 3, 3) * 2.2 * region;
      cBluff[q] = smooth(0.15, 0.55, nz3.fbm(Xm / 1100 + 99, Z / 1100 - 51, 3)) * region; }
    const cb = (F, fi, fj) => { const i0 = fi | 0, j0 = fj | 0, fx = fi - i0, fz = fj - j0, q = j0 * CX + i0; const a = F[q] + (F[q + 1] - F[q]) * fx, b = F[q + CX] + (F[q + CX + 1] - F[q + CX]) * fx; return a + (b - a) * fz; };
    const hj = (i, j, s) => U.hash2(i, j, s) - 0.5;
    for (let j = 0; j < NZ; j++) {
      const Z = j * SP, v = Z / CELL, fj = j / CS;
      for (let i = 0; i < NX; i++) {
        const Xm = i * SP, u = Xm / CELL, fi = i / CS; const k = j * NX + i;
        let e = bil(E, W, H, u, v);
        if (SHORE) { let es = SHORE.height(u, v); const ed = Math.min(u, v, W - u, H - v); if (ed < 3) es = Math.min(es, (ed - 2) * 8); e += (es - e) * (1 - smooth(8, 30, Math.abs(es))); if (es <= 0) { e = Math.min(e, -0.4); wet[k] = 1; } else e = Math.max(e, 0.4); }
        else if (e > -25 && e < 25) e += nz.fbm(Xm / 110, Z / 110, 3) * 3.4; // coast wiggle
        let hh;
        if (e > 0) {
          // biome: jittered nearest cell, like the 2D renderer
          const ju = U.clamp(Math.floor(u + nz2(Xm / 26, Z / 26) * 0.45 + hj(i, j, 3) * 0.3), 0, W - 1), jv = U.clamp(Math.floor(v + nz2(Z / 26 + 40, Xm / 26 - 17) * 0.45 + hj(i, j, 7) * 0.3), 0, H - 1);
          if (SHORE) { const lk = lakeNear[Math.min(H - 1, v | 0) * W + Math.min(W - 1, u | 0)] ? SHORE.lake(u, v) : -1; lakeF[k] = 0.5 + 0.5 * lk; if (lk > 0) { lakeF[k] = Math.max(0.501, lakeF[k]); wet[k] = 2; } }
          else { const lf = bil(LK, W, H, u, v); lakeF[k] = lf > 0.05 ? lf + nz3(Xm / 40, Z / 40) * 0.12 : lf; }
          let bt = terr[jv * W + ju]; if (SHORE && SHORE.ground) { const fg = SHORE.ground(u, v); if (fg >= 0) bt = fg; } biome[k] = bt === T.lake ? (lakeF[k] > 0.5 ? T.lake : T.grass) : bt; if (lakeF[k] > 0.5) biome[k] = T.lake;
          const kk = smooth(0, 9, e);
          const m = bil(wM, W, H, u, v), hl = bil(wH, W, H, u, v), fl = bil(wF, W, H, u, v), du = bil(wD, W, H, u, v), va = bil(wV, W, H, u, v), cl = bil(wC, W, H, u, v);
          hh = 0.55 * e + 0.0032 * e * e;
          hh += cb(cUnd, fi, fj) * 1.5 * kk * (1 - 0.6 * fl);
          { const kc = smooth(2, 16, e); hh += cb(cRoll, fi, fj) * kk * kc * (1 - 0.85 * fl) * (1 - 0.6 * du);
            const bl = cb(cBluff, fi, fj); if (bl > 0.01 && hh > 4) { const st = 9; const q2 = hh / st; const tq = Math.floor(q2) * st + st * smooth(0.6, 0.95, q2 - Math.floor(q2)); hh += (tq - hh) * bl * 0.7 * kc; } }
          if (hl > 0.01) hh += hl * cb(cHill, fi, fj) * 72 * kk;
          if (m > 0.01) { const rg = cb(cRidge, fi, fj); hh += (Math.pow(m, 1.4) * 150 + m * (rg * 225 + nz3(Xm / 45, Z / 45) * 5)) * kk; }
          if (va > 0.01) hh -= va * 13 * kk;
          if (du > 0.01) { const d = 1 - Math.abs(Math.sin((Xm * 0.8 + Z * 0.35) / 34 + cb(cWarp, fi, fj))); hh += du * d * d * 10 * kk; }
          if (cl > 0.01) { const s = 10; const q = hh / s; const tq = Math.floor(q) * s + s * smooth(0.72, 1, q - Math.floor(q)); hh += (tq - hh) * cl * 0.85; hh += cl * 14 * smooth(0, 4, e); }
          if (hh < 0.15) hh = 0.15 + e * 0.02;
        } else { biome[k] = 255; hh = e * 0.45 - (e < -2 ? cb(cHill, fi, fj) * 3 * smooth(0, -20, e) : 0);
          if (wt) { const wc = Math.min(H - 1, v | 0) * W + Math.min(W - 1, u | 0), p = propsOf(CUT ? WA.exact(world, u, v, wt.mask[wc], wc, CUT) : wt.mask[wc]); if (p) { if (p.type !== 'sea') hh = -0.45 - bedAt(p, U.clamp(-e / 14, 0, 1), 40); else { if (p.depth !== 600) hh *= U.clamp(p.depth / 600, 0.05, 2.5); if (p.slope != null || p.bank.style === 'wall') hh -= bedAt(p, U.clamp(-e / 22, 0, 1), 12) * (p.bank.style === 'wall' ? 1 : p.bank.slope); } } } }
        h[k] = hh;
      }
      if ((j & 127) === 0) { progress(0.04 + 0.4 * j / NZ, 'Raising mountains and valleys'); await tick(); }
    }
    // painted water narrower than the ground grid still gets a line of ground samples, so it never disappears
    if (WA && WA.fineAny && WA.fineAny(world)) { const K = WA.FINE_K; for (let c = 0; c < W * H; c++) { const b = WA.fineBlock(world, c); if (!b || !b.wet || b.f.length !== K * K) continue; const cx = c % W, cy = (c / W) | 0;
      for (let q = 0; q < K * K; q++) { if (b.f[q] > 0) continue; const gx = (cx + (q % K + 0.5) / K) * CELL / SP, gz = (cy + (((q / K) | 0) + 0.5) / K) * CELL / SP; const i0 = Math.floor(gx), j0 = Math.floor(gz); if (i0 < 0 || j0 < 0 || i0 >= NX - 1 || j0 >= NZ - 1) continue; const a = j0 * NX + i0; if (wet[a] || wet[a + 1] || wet[a + NX] || wet[a + NX + 1]) continue;
        const k = Math.round(gz) * NX + Math.round(gx); if (b.sea) { wet[k] = 1; h[k] = Math.min(h[k], -0.4); biome[k] = 255; } else { wet[k] = 2; lakeF[k] = Math.max(lakeF[k], 0.52); } } } }
    G.lakeF = lakeF;

    // ---- volcanoes ----
    progress(0.46, 'Kindling volcanoes'); await tick();
    G.volcanoes = [];
    { const seen = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) { if (seen[i] || terr[i] !== T.volcanic || world.elev[i] <= 0) continue; const st = [i]; seen[i] = 1; let sx = 0, sy = 0, n = 0; while (st.length) { const c = st.pop(); const cx = c % W, cy = (c / W) | 0; sx += cx; sy += cy; n++; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue; const q = y * W + x; if (!seen[q] && terr[q] === T.volcanic && world.elev[q] > 0) { seen[q] = 1; st.push(q); } } } if (n >= 3) G.volcanoes.push({ x: (sx / n + 0.5) * CELL, z: (sy / n + 0.5) * CELL, r: Math.max(90, Math.sqrt(n) * CELL * 0.9), hgt: 70 + Math.min(220, n * 9) }); } }
    for (const mk of world.markers || []) if (mk.type === 'volcano') G.volcanoes.push({ x: mk.x * CELL, z: mk.y * CELL, r: 220, hgt: 170, marker: mk });
    for (const vo of G.volcanoes) {
      const R = vo.r; const i0 = Math.max(0, Math.floor((vo.x - R) / SP)), i1 = Math.min(NX - 1, Math.ceil((vo.x + R) / SP)), j0 = Math.max(0, Math.floor((vo.z - R) / SP)), j1 = Math.min(NZ - 1, Math.ceil((vo.z + R) / SP));
      let top = 0; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(i * SP - vo.x, j * SP - vo.z) / R; if (d > 1) continue; const k = j * NX + i; if (h[k] <= 0.2) continue; const prof = Math.pow(1 - d, 1.5) * vo.hgt; const rim = 0.17; const crater = d < rim ? -(1 - d / rim) * vo.hgt * 0.22 : 0; h[k] += prof + crater + nz.fbm(i * SP / 25, j * SP / 25, 2) * 3 * (1 - d); if (d < 0.75) biome[k] = T.volcanic; if (d < 0.05) top = Math.max(top, h[k]); }
      vo.y = (G.heightAt ? 0 : 0); vo.craterR = R * 0.17;
    }

    // ---- helpers over the heightfield ----
    const hAt = G.heightAt = (x, z) => { let u = x / SP, v = z / SP; if (u < 0) u = 0; if (v < 0) v = 0; if (u > NX - 1.001) u = NX - 1.001; if (v > NZ - 1.001) v = NZ - 1.001; const i0 = u | 0, j0 = v | 0, fx = u - i0, fz = v - j0, k = j0 * NX + i0; const a = h[k] + (h[k + 1] - h[k]) * fx, b = h[k + NX] + (h[k + NX + 1] - h[k + NX]) * fx; return a + (b - a) * fz; };
    G.waterAt = (x, z) => { const i = Math.round(x / SP), j = Math.round(z / SP); if (i < 0 || j < 0 || i >= NX || j >= NZ) return 0; const k = j * NX + i; const w = wl[k]; return h[k] < 0 ? Math.max(w, 0) : w; };
    G.sampleIndex = (x, z) => { const i = U.clamp(Math.round(x / SP), 0, NX - 1), j = U.clamp(Math.round(z / SP), 0, NZ - 1); return j * NX + i; };
    G.biomeAt = (x, z) => biome[G.sampleIndex(x, z)];
    G.slopeAt = (x, z) => { const d = SP; const gx = (hAt(x + d, z) - hAt(x - d, z)) / (2 * d), gz = (hAt(x, z + d) - hAt(x, z - d)) / (2 * d); return Math.sqrt(gx * gx + gz * gz); };
    for (const vo of G.volcanoes) vo.y = hAt(vo.x, vo.z);
    // visit samples within radius of a segment
    function forSeg(ax, az, bx, bz, R, fn) {
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - R) / SP)), i1 = Math.min(NX - 1, Math.ceil((Math.max(ax, bx) + R) / SP)), j0 = Math.max(0, Math.floor((Math.min(az, bz) - R) / SP)), j1 = Math.min(NZ - 1, Math.ceil((Math.max(az, bz) + R) / SP));
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-9;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const px = i * SP, pz = j * SP; let t = ((px - ax) * dx + (pz - az) * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t; const d = Math.hypot(px - ax - t * dx, pz - az - t * dz); if (d <= R) fn(j * NX + i, d, t); }
    }
    G.forSeg = forSeg;
    const resample = (pts, step) => { const out = []; for (let s = 0; s < pts.length - 1; s++) { const [ax, az] = pts[s], [bx, bz] = pts[s + 1]; const L = Math.hypot(bx - ax, bz - az); const n = Math.max(1, Math.ceil(L / step)); for (let q = 0; q < n; q++) out.push([ax + (bx - ax) * q / n, az + (bz - az) * q / n]); } out.push(pts[pts.length - 1].slice()); return out; };
    // Catmull-Rom smoothing for line features drawn as polylines
    const smoothLine = (pts, sub) => { if (pts.length < 3) return pts; const out = []; for (let i = 0; i < pts.length - 1; i++) { const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)]; for (let q = 0; q < sub; q++) { const t = q / sub, t2 = t * t, t3 = t2 * t; out.push([0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3), 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)]); } } out.push(pts[pts.length - 1]); return out; };
    G.resample = resample; G.smoothLine = smoothLine;

    // the land comes down to a lake in a slope, so a pond on a hillside never sits in a pit
    const gradeShore = (samples, level, i0, j0, i1, j1) => {
      const B = 14, a0 = Math.max(0, i0 - B), a1 = Math.min(NX - 1, i1 + B), b0 = Math.max(0, j0 - B), b1 = Math.min(NZ - 1, j1 + B), bw = a1 - a0 + 1, bh = b1 - b0 + 1; const src = new Int32Array(bw * bh).fill(-1), Q = [];
      for (const k of samples) { const f = (((k / NX) | 0) - b0) * bw + (k % NX) - a0; src[f] = f; Q.push(f); }
      for (let q = 0; q < Q.length; q++) { const f = Q[q], o = src[f], x = f % bw, y = (f / bw) | 0, ox = o % bw, oy = (o / bw) | 0;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + di, yy = y + dj; if (xx < 0 || yy < 0 || xx >= bw || yy >= bh) continue; const g = yy * bw + xx; if (src[g] >= 0) continue; const dn = Math.hypot(xx - ox, yy - oy); if (dn > B) continue; src[g] = o; Q.push(g); const k = (yy + b0) * NX + xx + a0; if (wet[k] || (mask[k] & (M.RIVER | M.LAKE))) continue; const m = dn * SP, top = level + 0.45 + m * 0.3 + m * m * 0.014; if (h[k] > top) h[k] = top; } }
    };
    // ---- lakes ----
    progress(0.56, 'Filling lakes'); await tick();
    G.lakes = [];
    { const comp = new Int32Array(W * H).fill(-1); let nc = 0; const comps = [];
      for (let i = 0; i < W * H; i++) { if (comp[i] >= 0 || !lakeC[i]) continue; const st = [i]; comp[i] = nc; const cells = []; while (st.length) { const c = st.pop(); cells.push(c); const cx = c % W, cy = (c / W) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue; const q = y * W + x; if (comp[q] < 0 && lakeC[q]) { comp[q] = nc; st.push(q); } } } comps.push(cells); nc++; }
      // where a river opens out into a lake, the ground under its mouth belongs to that lake
      const mouthK = new Map(), mouthBox = new Map(); if (SHORE && WA.mouths) for (const z of WA.mouths(world).list) { if (z.sea || !z.meet) continue; let c = -1, bd = 9; for (let y = Math.floor(z.meet[1]) - 2; y <= z.meet[1] + 2; y++) for (let x = Math.floor(z.meet[0]) - 2; x <= z.meet[0] + 2; x++) { if (x < 0 || y < 0 || x >= W || y >= H || comp[y * W + x] < 0) continue; const d = Math.hypot(x + 0.5 - z.meet[0], y + 0.5 - z.meet[1]); if (d < bd) { bd = d; c = comp[y * W + x]; } } if (c < 0) continue;
        for (let j = Math.max(0, Math.ceil(z.box[1] * CELL / SP)); j <= Math.min(NZ - 1, z.box[3] * CELL / SP); j++) for (let i = Math.max(0, Math.ceil(z.box[0] * CELL / SP)); i <= Math.min(NX - 1, z.box[2] * CELL / SP); i++) { const k = j * NX + i, u = i * SP / CELL, v = j * SP / CELL; if (wet[k] !== 2 || SHORE.wet0(u, v)) continue; const m = WA.mouthAt(world, u, v); if (m && m.f < 0 && m.z === z) mouthK.set(k, c); }
        const o = mouthBox.get(c) || [1e9, 1e9, -1, -1]; mouthBox.set(c, [Math.min(o[0], z.box[0]), Math.min(o[1], z.box[1]), Math.max(o[2], z.box[2]), Math.max(o[3], z.box[3])]); }
      for (let c = 0; c < nc; c++) {
        const cells = comps[c]; let minx = 1e9, miny = 1e9, maxx = -1, maxy = -1; for (const q of cells) { const x = q % W, y = (q / W) | 0; minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y); } const mb = mouthBox.get(c); if (mb) { minx = Math.min(minx, mb[0]); miny = Math.min(miny, mb[1]); maxx = Math.max(maxx, mb[2]); maxy = Math.max(maxy, mb[3]); }
        const i0 = Math.max(0, Math.floor((minx - 1.5) * CELL / SP)), i1 = Math.min(NX - 1, Math.ceil((maxx + 2.5) * CELL / SP)), j0 = Math.max(0, Math.floor((miny - 1.5) * CELL / SP)), j1 = Math.min(NZ - 1, Math.ceil((maxy + 2.5) * CELL / SP));
        const own = (k) => { const x = U.clamp(Math.floor((k % NX) * SP / CELL), 0, W - 1), y = U.clamp(Math.floor(((k / NX) | 0) * SP / CELL), 0, H - 1); for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H && comp[yy * W + xx] === c) return true; } return false; }; const bodyId = wt ? wt.mask[cells.find((q) => wt.mask[q])] || 0 : 0; const pr = bodyId ? propsOf(bodyId) : null; const inLake = (k) => { if (wet[k] !== 2) return false; if (mouthK.has(k)) return mouthK.get(k) === c; const u = (k % NX) * SP / CELL, v = ((k / NX) | 0) * SP / CELL; if (comp[SHORE.cell(u, v)] === c) return true; if (!WA.fineBlock) return false; const x = Math.round(u - 0.5), y = Math.round(v - 0.5); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H && comp[yy * W + xx] === c && Math.abs(xx + 0.5 - u) < 0.7 && Math.abs(yy + 0.5 - v) < 0.7 && WA.fineBlock(world, yy * W + xx)) return true; } return false; };
        let level = 1e9; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * NX + i; const lf = lakeF[k]; if (lf > 0.28 && lf < 0.5 && own(k)) level = Math.min(level, h[k]); }
        if (level > 1e8) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * NX + i; if (inLake(k)) level = Math.min(level, h[k]); }
        if (level > 1e8) continue; level = Math.max(0.3, level - 0.35);
        // a lake that opens into the sea is one water with it: the same level, and the sea's own surface covers it
        let open = 0; if (SHORE) for (let j = Math.max(1, j0); j <= Math.min(NZ - 2, j1) && open < 2; j++) for (let i = Math.max(1, i0); i <= Math.min(NX - 2, i1); i++) { const k = j * NX + i; if (wet[k] === 2 && (wet[k + 1] === 1 || wet[k - 1] === 1 || wet[k + NX] === 1 || wet[k - NX] === 1) && inLake(k)) open++; }
        if (open >= 2) level = 0;
        let any = false; const samples = [];
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * NX + i; const lf = lakeF[k]; if (lf < 0.2 || !(SHORE && lf > 0.5 ? inLake(k) : own(k)) || wet[k] === 1) continue;
          if (lf >= 0.5) { h[k] = Math.min(h[k], pr ? level - 0.45 - bedAt(pr, U.clamp((lf - 0.5) * 2, 0, 1), 40) : level - 0.5 - smooth(0.5, 0.95, lf) * 9); samples.push(k); wl[k] = level; mask[k] |= M.LAKE; biome[k] = T.lake; any = true; }
          else { if (lf > 0.42) wl[k] = level; h[k] = Math.max(h[k], level + 0.12 + (0.5 - lf) * 5); }
        }
        if (any && SHORE) gradeShore(samples, level, i0, j0, i1, j1);
        if (any) G.lakes.push({ level, open: open >= 2, cells, samples, comp: c, body: bodyId, bbox: [i0, j0, i1, j1] });
      }
      for (const k of mouthK.keys()) if (wl[k] < -100) wet[k] = 0; // no lake took it: the river there is water enough
      G.lakeComp = comp;
    }

    // ---- settlements: placement + terraces ----
    progress(0.5, 'Founding settlements'); await tick();
    G.towns = [];
    // land around the map's water inside a town: down to a low bank at the edge, never a cliff and never lower than the water
    const bankAround = (i0, j0, i1, j1) => {
      const B = 9, bw = i1 - i0 + 1, bh = j1 - j0 + 1; const dist = new Uint8Array(bw * bh).fill(99), lev = new Float32Array(bw * bh); const Q = [];
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * NX + i; if (!wet[k]) continue; const f = (j - j0) * bw + i - i0; dist[f] = 0; lev[f] = wet[k] === 1 ? 0 : wl[k]; if (lev[f] > -100) Q.push(f); }
      for (let n = 0; n < Q.length; n++) { const c = Q[n], ci = c % bw, cj = (c / bw) | 0; if (dist[c] >= B) continue; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ni = ci + di, nj = cj + dj; if (ni < 0 || nj < 0 || ni >= bw || nj >= bh) continue; const f = nj * bw + ni; if (dist[f] <= dist[c] + 1) continue; dist[f] = dist[c] + 1; lev[f] = lev[c]; Q.push(f); } }
      for (const f of Q) { if (!dist[f]) continue; const k = (j0 + ((f / bw) | 0)) * NX + i0 + f % bw; if (wet[k]) continue; const dn = dist[f] * SP; h[k] = U.clamp(h[k], lev[f] + 0.4 + dn * 0.05, lev[f] + 0.8 + dn * 0.28); }
    };
    const stls = (world.settlements || []);
    for (const stl of stls) {
      if (MA.isCaveSettlement && MA.isCaveSettlement(stl)) continue; // caves and dungeons placed as settlements become cave entrances (landmarks below)
      let town = stl.townId && world.towns && world.towns[stl.townId]; let generated = false;
      if (!town && MA.TownGen) { try { town = MA.TownGen.generate(stl, U.hashStr(stl.id) ^ (world.seed >>> 0)); generated = true; } catch (e) { console.warn('town gen failed', e); } }
      if (town && MA.TownCrossings) try { MA.TownCrossings.once(town); if (generated && MA.Crossings && MA.Crossings.syncTown) MA.Crossings.syncTown(world, stl, town); } catch (e) { console.error(e); } // the plan decides where a settlement's bridges stand
      if (!town) continue;
      const cx = stl.x * CELL, cz = stl.y * CELL; let Wm = town.W * X.FT, Hm = town.H * X.FT;
      let nearest = 1e9; for (const o of stls) if (o !== stl) nearest = Math.min(nearest, Math.hypot(o.x - stl.x, o.y - stl.y) * CELL);
      const matched = !!(SHORE && town.waterSig); // its plan shows the map's own water, in the same place
      const scale = stl.fit > 0 ? stl.fit : U.clamp(nearest * 0.48 / (Math.hypot(Wm, Hm) / 2), 0.45, 1);
      Wm *= scale; Hm *= scale;
      // rotation: ports turn their harbour toward the real sea; others keep north up
      let rot = 0; const waterPolys = (town.polys || []).filter((p) => p.kind === 'water'); let link = null;
      // a harbour or shore drawn in the town plan: turn it to face the nearest real sea or lake and remember that water's level
      if (waterPolys.some((p) => !p.flood)) { // flood water (events) does not turn a town around
        let sx = 0, sy = 0, n = 0; for (const p of waterPolys) if (!p.flood) for (const q of p.points) { sx += q[0]; sy += q[1]; n++; } const wa = Math.atan2(sy / n - town.H / 2, sx / n - town.W / 2);
        const R0 = Math.max(Wm, Hm) / 2; const wetAt = (x, z) => { const i = Math.round(x / SP), j = Math.round(z / SP); if (i < 0 || j < 0 || i >= NX || j >= NZ) return 0; const k = j * NX + i; if (h[k] < -0.3) return { level: 0 }; if (wl[k] > h[k] + 0.3) return { level: wl[k] }; return null; };
        for (let a = 0; a < 32; a++) { const ang = a / 32 * Math.PI * 2; for (let rr = 0.2 * R0; rr <= 3 * R0; rr += SP) { const w0 = wetAt(cx + Math.cos(ang) * rr, cz + Math.sin(ang) * rr); if (w0) { if (!link || rr < link.d) link = { d: rr, a: ang, level: w0.level }; break; } } }
        // water the town generator took from the world map already sits on the right side: keep the plan north-up so its streets meet the world roads
        const fromWorldWater = waterPolys.some((p) => p.fromWorld);
        if (link && !fromWorldWater && !matched) rot = link.a - wa;
      }
      const cr = Math.cos(rot), sr = Math.sin(rot);
      const toW = (fx, fy) => { const lx = (fx - town.W / 2) * X.FT * scale, lz = (fy - town.H / 2) * X.FT * scale; return [cx + lx * cr - lz * sr, cz + lx * sr + lz * cr]; };
      const toL = (wx, wz) => { const dx = wx - cx, dz = wz - cz; const lx = dx * cr + dz * sr, lz = -dx * sr + dz * cr; return [lx / (X.FT * scale) + town.W / 2, lz / (X.FT * scale) + town.H / 2]; };
      const rx = Wm / 2, rz = Hm / 2; const RR = Math.max(rx, rz) * 1.2;
      // platform height
      let sum = 0, cnt = 0; for (let a = 0; a < 40; a++) { const ang = a / 40 * Math.PI * 2; for (const f of [0, 0.3, 0.6]) { const v = hAt(cx + Math.cos(ang) * rx * f, cz + Math.sin(ang) * rz * f); if (v > 0.5) { sum += v; cnt++; } } }
      let base = Math.max(waterPolys.length ? 2.2 : 1.4, cnt ? sum / cnt : 2); if (link) base = Math.max(link.level + 1.6, Math.min(base, link.level + 3));
      // the ground chosen for the town in the editor (grass, sand, snow, mud...) is the ground you walk on
      const GMAP = { grass: T.grass, meadow: T.plains, snow: T.snow, mud: T.marsh, gravel: T.mountains, sand: T.desert, swamp: T.swamp, paved: 'paved' }; const gK = town.terrain && GMAP[town.terrain] != null ? GMAP[town.terrain] : null;
      const T0 = { stl, town, generated, cx, cz, Wm, Hm, rot, scale, base, toW, toL, rx, rz, link, matched, turned: !!rot };
      G.towns.push(T0);
      const i0 = Math.max(0, Math.floor((cx - RR * 1.3) / SP)), i1 = Math.min(NX - 1, Math.ceil((cx + RR * 1.3) / SP)), j0 = Math.max(0, Math.floor((cz - RR * 1.3) / SP)), j1 = Math.min(NZ - 1, Math.ceil((cz + RR * 1.3) / SP));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * NX + i; const dx = i * SP - cx, dz = j * SP - cz; const lx = dx * cr + dz * sr, lz = -dx * sr + dz * cr; const q = Math.hypot(lx / rx, lz / rz);
        const f = 1 - smooth(0.82, 1.22, q); if (f <= 0) continue; if (h[k] < -1 && q > 0.95) continue; if (matched && wet[k]) { if (q < 1.08) { mask[k] = (mask[k] | M.LAKE) & ~M.TOWN; if (wet[k] === 1) wl[k] = Math.max(wl[k], 0); } continue; }
        h[k] = h[k] + (base + (h[k] - base) * 0.12 - h[k]) * f; if (q < 1) { mask[k] |= M.TOWN; if (biome[k] === 255 || biome[k] === T.lake) biome[k] = T.grass; if (gK != null && q < 0.92 - U.hash2(i, j, 5) * 0.08) { if (gK === 'paved') mask[k] |= M.PLAZA; else biome[k] = gK; } }
      }
      if (matched) bankAround(i0, j0, i1, j1);
      // harbour / lakes drawn in the town
      const mapLink = link;
      for (const p of waterPolys) {
        if (matched && p.fromWorld) { T0.water = T0.water || []; T0.water.push({ poly: p, world: true, cells: [], sea: true }); continue; } // already there
        const curve = (q) => (WA ? MA.draw.smoothClosed(q, 2) : q); const rings = WA && WA.ringsOf ? WA.ringsOf(p) : [p.points].concat(WA ? WA.holesOf(p) : []).map(curve); const wp = rings[0].map((q) => toW(q[0], q[1])); const isles = rings.slice(1).map((r) => r.map((q) => toW(q[0], q[1])));
        let link = matched || p.flood ? null : mapLink; if (matched && !p.flood) for (const q of wp) { const kk = G.sampleIndex(q[0], q[1]); if (wet[kk]) { link = { level: Math.max(0, wl[kk]), a: 0, d: 0 }; break; } }
        const pp = WA && WA.props(p, world); let minx = 1e9, minz = 1e9, maxx = -1e9, maxz = -1e9; for (const [x, z] of wp) { minx = Math.min(minx, x); maxx = Math.max(maxx, x); minz = Math.min(minz, z); maxz = Math.max(maxz, z); }
        const nearSea = !!link && link.level <= 0.01; const level = link ? link.level : base - 1.2;
        // linked: sweep the shape out toward the real water so the two join; not linked: a pond that stays inside the town
        const ux = link ? Math.cos(link.a) : 0, uz = link ? Math.sin(link.a) : 0; const ext = link ? Math.max(10, link.d - Math.max(rx, rz) * 0.5 + 15) : 0;
        if (link) { minx = Math.min(minx, minx + ux * ext); maxx = Math.max(maxx, maxx + ux * ext); minz = Math.min(minz, minz + uz * ext); maxz = Math.max(maxz, maxz + uz * ext); }
        const cells = []; const R0 = Math.max(rx, rz);
        const qOf = (x, z) => { const dx = x - cx, dz = z - cz; return Math.hypot((dx * cr + dz * sr) / rx, (-dx * sr + dz * cr) / rz); };
        // the harbour keeps to the town (no straight-edged sheet running off the plan); a linked harbour also opens a curving channel to the real water
        const inShape = (x, z) => { const q = qOf(x, z); if (q <= 1.08 && GEO.pointInPoly(x, z, wp) && !isles.some((r) => GEO.pointInPoly(x, z, r))) return true; if (!link || matched) return false;
          const dx = x - cx, dz = z - cz; const along = dx * ux + dz * uz, lat = Math.abs(-dx * uz + dz * ux); if (along < R0 * 0.4) return false; const halfW = R0 * (0.45 - 0.15 * U.clamp((along - R0) / Math.max(1, ext), 0, 1)) + nz(x / 40, z / 40) * R0 * 0.08; return lat < halfW && along < R0 * 0.5 + ext + 20; };
        const B = 9, i0 = Math.max(0, Math.floor(minx / SP) - B), i1 = Math.min(NX - 1, Math.ceil(maxx / SP) + B), j0 = Math.max(0, Math.floor(minz / SP) - B), j1 = Math.min(NZ - 1, Math.ceil(maxz / SP) + B); const bw = i1 - i0 + 1, bh = j1 - j0 + 1;
        const inF = new Uint8Array(bw * bh); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) inF[(j - j0) * bw + i - i0] = inShape(i * SP, j * SP) ? 1 : 0;
        // distance (in samples) from the water, for a sloping bank all round
        const dist = new Int16Array(bw * bh).fill(99); const qd = []; for (let k = 0; k < bw * bh; k++) if (inF[k]) { dist[k] = 0; qd.push(k); }
        for (let hh = 0; hh < qd.length; hh++) { const c = qd[hh]; const ci = c % bw, cj = (c / bw) | 0; if (dist[c] >= B) continue; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ni = ci + di, nj = cj + dj; if (ni < 0 || nj < 0 || ni >= bw || nj >= bh) continue; const nk = nj * bw + ni; if (dist[nk] > dist[c] + 1) { dist[nk] = dist[c] + 1; qd.push(nk); } } }
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const k = j * NX + i, f = (j - j0) * bw + i - i0; const x = i * SP, z = j * SP;
          if (inF[f]) { cells.push(k); const dn = Math.min(6, (() => { let m = 0; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ff = f + dj * bw + di; if (ff >= 0 && ff < inF.length && !inF[ff]) m = 1; } return m ? 0.5 : 3; })()); h[k] = Math.min(h[k], p.flood ? level - 0.35 - dn * 0.18 : pp ? level - 0.45 - bedAt(pp, U.clamp(dn / 3 * (dn < 1 ? 1 : dn / 2), 0, 1), 20) : level - 0.6 - dn); wl[k] = level; mask[k] = (mask[k] | M.LAKE) & ~M.TOWN; biome[k] = nearSea ? 255 : T.lake; }
          else if (dist[f] < 99 && !(mask[k] & M.LAKE)) { const dn = dist[f] * SP; h[k] = U.clamp(h[k], level + 0.4 + dn * 0.05, level + 0.8 + dn * 0.28); } // never ends in mid-air or against a cliff
        }
        T0.water = T0.water || []; T0.water.push({ poly: p, pts: wp, level, sea: nearSea, cells });
      }
    }

    // ---- rivers ----
    progress(0.6, 'Carving rivers'); await tick();
    G.rivers = [];
    const lakeOf = new Map(); if (SHORE) for (const L of G.lakes) for (const k of L.samples) lakeOf.set(k, L);
    const rivLines = (world.lines || []).filter((l) => l.kind === 'river' && l.points && l.points.length > 1);
    const J = WA ? WA.flows(world).filter((q) => !q.start) : []; if (WA) { const rank = new Map(); const rk = (l, d) => { if (rank.has(l)) return rank.get(l); const j = d < 40 && J.find((q) => q.from === l); const v = j ? rk(j.into, d + 1) + 1 : 0; rank.set(l, v); return v; }; for (const l of rivLines) rk(l, 0); rivLines.sort((a, b) => rank.get(a) - rank.get(b)); } // a river before the ones that flow into it
    for (const ln of rivLines) {
      // the same course and width as on the map
      const rg = WA && WA.geom(ln).K ? WA.geom(ln) : null, at = []; if (rg) { for (let i = 0, d = -1e9; i < rg.P.length; i++) if (i === rg.P.length - 1 || rg.cum[i] - d > 0.099) { at.push(i); d = rg.cum[i]; } } /* rough banks: the course has many more points than the ground here can show */ const path = rg ? at.map((i) => [rg.P[i][0] * CELL, rg.P[i][1] * CELL]) : WA && WA.riverPath(ln).map(([x, y]) => [x * CELL, y * CELL]); let pts = rg ? path : resample(path || MA.draw.smoothPts(ln.points).map(([x, y]) => [x * CELL, y * CELL]), SP); const rp = WA && WA.props(ln, world);
      const thick = (w, k) => Math.max(SP * 1.2, w, Math.min(SP * 1.7, w / k)); /* a narrow spot between rough banks stays wide enough to be seen from far away, where the ground is coarser */ let share = null; if (WA) { let L = 0; const cum = pts.map((p, i) => (i ? L += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0)); const wd = WA.riverWidth(ln) * CELL; share = new Map(pts.map((p, i) => [p, rg ? thick(wd * WA.riverWide(ln, rg.cum[at[i]] / rg.L), rg.K[at[i]]) : Math.max(SP * 1.2, wd * WA.riverWide(ln, cum[i] / (L || 1)))])); }
      if (hAt(pts[0][0], pts[0][1]) < hAt(pts[pts.length - 1][0], pts[pts.length - 1][1])) pts.reverse();
      // a tributary that runs into a river already carved joins it neatly: stop just inside its channel, meet it at its water level
      let joinLevel = -1e4, joinAt = -1;
      const jn = J.find((q) => q.from === ln); for (let i = Math.floor(pts.length * 0.5); i < pts.length; i++) { if (jn && Math.hypot(pts[i][0] - jn.x * CELL, pts[i][1] - jn.y * CELL) > 45) continue; const k = G.sampleIndex(pts[i][0], pts[i][1]); if ((mask[k] & M.RIVER) && wl[k] > -100) { joinAt = i; joinLevel = wl[k]; break; } }
      const meet = joinAt > 2 && G.rivers.some((R) => !R.town && [R.pts[0], R.pts[R.pts.length - 1]].some((q) => Math.hypot(q.x - pts[pts.length - 1][0], q.z - pts[pts.length - 1][1]) < SP * 1.5)); // two rivers that meet end to end: neither has a channel for the other to stop in, so both run right up to the point
      if (joinAt > 2 && !meet) pts = pts.slice(0, Math.min(pts.length, joinAt + 3));
      const n = pts.length; if (n < 3) continue; const S = new Float32Array(n), Wd = new Float32Array(n);
      let cur = 1e9; for (let i = 0; i < n; i++) { const th = hAt(pts[i][0], pts[i][1]); const lw = G.waterAt(pts[i][0], pts[i][1]); let s = Math.min(cur, th - 0.9); if (lw > -100 && lw < s + 3) s = Math.min(s, lw); cur = s; S[i] = Math.max(s, i > n * 0.5 ? 0.02 : -50); }
      // relax small jitter while keeping it monotonic
      for (let it = 0; it < 3; it++) for (let i = 1; i < n - 1; i++) { const a = (S[i - 1] + S[i] * 2 + S[i + 1]) / 4; S[i] = Math.min(S[i - 1], Math.max(a, S[i + 1])); }
      for (let i = 0; i < n; i++) { if (S[i] < 0.02 && hAt(pts[i][0], pts[i][1]) < 0.5) S[i] = Math.max(S[i], 0.02); }
      const wmul = U.clamp(ln.width || 1, 0.6, 2.2);
      for (let i = 0; i < n; i++) Wd[i] = share ? share.get(pts[i]) || share.get(pts[i - 1]) || 4 : (5 + 11 * Math.pow(i / (n - 1), 0.7)) * wmul;
      // waterfalls: on steep stretches (down a mountain, over a cliff) the river falls in steps between calm pools cut into the slope
      // waterfalls only where the river really drops off: a cliff or a sudden step of several metres, with a long run before the next one.
      // steep slopes otherwise keep a smooth, sloping surface that reads as fast rapids, not a staircase of little falls
      const falls = [], fallInfo = [];
      { const S0 = Float32Array.from(S); let lvl = S[0], last = -99;
        for (let i = 1; i < n; i++) {
          const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 2); const sharp = (S0[a] - S0[b]) / Math.max(SP, (b - a) * SP);
          if (sharp > 0.42 && i - last > 14 && lvl - S0[b] > 5) { const top = lvl; const bot = Math.min(lvl - 3, S0[b]); S[i] = bot; lvl = bot; falls.push(i); fallInfo.push({ i, top, bot }); last = i; continue; }
          S[i] = Math.min(S0[i], lvl); lvl = S[i];
        }
      }
      if (joinLevel > -100) { for (let i = 0; i < n; i++) S[i] = Math.max(S[i], joinLevel); const run = Math.min(16, n - 1); for (let q = 0; q <= run; q++) { const i = n - 1 - q; S[i] = joinLevel + (S[i] - joinLevel) * smooth(0, 1, (q - 2) / run); } } // it comes down to the level of the river it joins
      // a lake lies level with the river that fills it: one that would stand higher than the river comes down to it
      if (SHORE) { let L0 = null; for (let i = 0; i < n; i++) { const k = G.sampleIndex(pts[i][0], pts[i][1]); if (wet[k] !== 2) { L0 = null; continue; } const L = lakeOf.get(k); if (!L) continue;
        if (L !== L0) { L0 = L; const to = Math.max(0.02, S[i]); if (L.level - to > 0.03) { const dy = L.level - to; for (const q of L.samples) { h[q] -= dy; wl[q] = to; } L.level = to; gradeShore(L.samples, to, ...L.bbox); } }
        S[i] = Math.min(S[i], L.level); if (i && S[i] > S[i - 1]) S[i] = S[i - 1]; } }
      const R = { pts: pts.map((p, i) => ({ x: p[0], z: p[1], y: S[i], w: Wd[i] })), falls, fallInfo, name: ln.name || '', line: ln, bank: rp && !rp.bank.auto ? rp.bank : null, deep: rp ? U.clamp(rp.depth * X.FT, 0.5, 14) : 0, drawTo: joinAt > 2 && !meet ? Math.min(n, joinAt + 2) : n, joins: joinAt > 2 && !meet, meet };
      // two passes: shape the banks first, then cut the channel, so a neighbouring segment's bank never refills the bed
      for (const pass of [0, 1]) for (let i = 0; i < n - 1; i++) {
        const a = pts[i], b = pts[i + 1]; const w = Wd[i], hw = w / 2 + (rp && rp.bank.style === 'wall' ? SP * 0.6 : 0), bank = w * 0.7 + 7, depth = R.deep ? R.deep * (0.55 + 0.45 * i / n) : 1.3 + w * 0.12, round = rp ? (rp.bank.style === 'wall' ? 8 : 1.3 + 5 * Math.pow(rp.bank.slope, 2)) : 2;
        forSeg(a[0], a[1], b[0], b[1], pass ? hw : hw + bank, (k, d, t) => {
          const s = S[i] + (S[i + 1] - S[i]) * t;
          if (pass === 0 && (d < hw || wet[k])) return;
          if (d < hw) { const bed = s - 0.3 - depth * (1 - Math.pow(d / hw, round)); if (h[k] > bed) h[k] = bed; if (s > wl[k]) wl[k] = s; mask[k] |= M.RIVER; }
          else { const tt = smooth(0, 1, (d - hw) / bank); const target = s + 0.45; const nh = target + (h[k] - target) * tt; if (mask[k] & M.TOWN) { if (nh < h[k]) h[k] = nh; } else h[k] = nh; if (d < hw + 1.5 && s > wl[k]) wl[k] = s; if (d < hw + 2.5) mask[k] |= M.RIVER; }
        });
      }
      G.rivers.push(R);
    }

    // ---- towns: roads, plazas, buildings, town rivers ----
    progress(0.66, 'Laying streets'); await tick(); G.canals = [];
    for (const T0 of G.towns) {
      const town = T0.town; const sc = X.FT * T0.scale;
      // a river from the world map runs through this town: it replaces the town plan's own stream
      { const rr = Math.max(T0.rx, T0.rz) * 0.85; T0.worldRiver = G.rivers.some((R) => !R.town && R.pts.some((q) => Math.hypot(q.x - T0.cx, q.z - T0.cz) < rr)); }
      const planRivers = (town.lines || []).some((l) => l.fromWorldRiver); // newer plans mark the world river they show; their other streams are real
      for (const l of town.lines || []) {
        if (l.fromWorld && T0.turned) continue;
        const def = MA.TOWN_LINES[l.kind]; if (!def || !l.points || l.points.length < 2) continue; const wp = l.points.map((q) => T0.toW(q[0], q[1])); if (l.closed) wp.push(wp[0]);
        const w = (l.width || def.width) * sc;
        const curve = () => (MA.geom.curvePts ? MA.geom.curvePts(l.points, l.closed).map((q) => T0.toW(q[0], q[1])) : smoothLine(wp, 3)); // the same curve the town plan draws
        if (def.group === 'roads') { // level the street along a smoothed grade so the road surface always sits on top of the ground
          const pts = resample(curve(), SP * 0.5); const n = pts.length; const Y0 = pts.map(([x, z]) => hAt(x, z)); const Y = Y0.map((_, i) => { let a = 0, c = 0; for (let q = -4; q <= 4; q++) { const ii = U.clamp(i + q, 0, n - 1); a += Y0[ii]; c++; } return a / c; });
          for (let i = 0; i < n - 1; i++) forSeg(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], w / 2 + 3, (k, d, t) => { if (mask[k] & (M.RIVER | M.LAKE)) return; const y = Y[i] + (Y[i + 1] - Y[i]) * t - 0.05; const tt = smooth(w / 2 + 0.3, w / 2 + 3, d); h[k] = y + (h[k] - y) * tt; if (d < w / 2 + 1) mask[k] |= M.ROAD; }); }
        else if (def.group === 'walls') { for (let i = 0; i < wp.length - 1; i++) forSeg(wp[i][0], wp[i][1], wp[i + 1][0], wp[i + 1][1], w / 2 + 1.5, (k) => { mask[k] |= M.NOVEG; }); }
        else if (l.kind === 'canal') { // Venetian canals: a level stone-lined channel; water and quay walls are built in terrain.js
          const pts = resample(curve(), 2); const cw = U.clamp(w, 3, 9), hw = cw / 2, base = T0.base;
          for (let i = 0; i < pts.length - 1; i++) forSeg(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], hw + 6, (k, d) => { if (d < hw + 2) h[k] = base; else { const t = smooth(0, 1, (d - hw - 2) / 4); h[k] = base + (h[k] - base) * t; } if (d < hw + 4.2) mask[k] |= M.NOVEG | M.PLAZA; });
          G.canals.push({ pts: pts.map((q) => ({ x: q[0], z: q[1], y: base })), w: cw, level: base + 0.06, T0 });
        }
        else if (def.group === 'water' && !l.fromWorldRiver && (planRivers || T0.matched || !T0.worldRiver)) { // the world river itself is already carved and drawn
          const own = WA && WA.ownCourse && WA.ownCourse(l), pick = []; if (own) own.P.forEach((_, i) => { if (i % Math.max(1, Math.round(SP * 0.7 / (own.cum[1] * sc || 1))) === 0 || i === own.P.length - 1) pick.push(i); }); /* rough banks */ const pts = own ? pick.map((i) => T0.toW(own.P[i][0], own.P[i][1])) : resample(curve(), SP), wAt = (i) => (own ? w * own.K[pick[i]] : w); const level = T0.base - 1.1; const tp = WA && WA.props(l, world); const depth = tp ? U.clamp(tp.depth * X.FT, 0.4, 8) : 1 + w * 0.1;
          const seg = { pts: pts.map((p, i) => ({ x: p[0], z: p[1], y: level, w: wAt(i) })), falls: [], town: true, line: l, bank: tp && !tp.bank.auto ? tp.bank : null };
          for (let i = 0; i < pts.length - 1; i++) { const hw = (wAt(i) + wAt(i + 1)) / 4; forSeg(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], hw + 6, (k, d) => { if (d < hw) { const bed = level - 0.3 - depth * (1 - (d / hw) ** 2); if (h[k] > bed) h[k] = bed; wl[k] = Math.max(wl[k], level); mask[k] |= M.RIVER; } else { const t = (d - hw) / 6; const target = level + 0.5; if (h[k] > target) h[k] = target + (h[k] - target) * smooth(0, 1, t); } }); }
          G.rivers.push(seg);
        }
      }
      for (const p of town.polys || []) {
        if (p.kind !== 'plaza' && p.kind !== 'woods') continue; const wp = p.points.map((q) => T0.toW(q[0], q[1])); let minx = 1e9, minz = 1e9, maxx = -1e9, maxz = -1e9; for (const [x, z] of wp) { minx = Math.min(minx, x); maxx = Math.max(maxx, x); minz = Math.min(minz, z); maxz = Math.max(maxz, z); }
        for (let j = Math.max(0, Math.floor(minz / SP)); j <= Math.min(NZ - 1, Math.ceil(maxz / SP)); j++) for (let i = Math.max(0, Math.floor(minx / SP)); i <= Math.min(NX - 1, Math.ceil(maxx / SP)); i++) if (GEO.pointInPoly(i * SP, j * SP, wp)) mask[j * NX + i] |= p.kind === 'plaza' ? M.PLAZA : M.WOODS;
      }
      for (const o of town.objects || []) {
        if (o.kind !== 'building') continue; const [x, z] = T0.toW(o.x, o.y); const w = o.w * sc, d = o.h * sc; const rr = Math.hypot(w, d) / 2 + 2;
        const ang = (o.rot || 0) + T0.rot; const c = Math.cos(ang), s = Math.sin(ang);
        for (let j = Math.max(0, Math.floor((z - rr) / SP)); j <= Math.min(NZ - 1, Math.ceil((z + rr) / SP)); j++) for (let i = Math.max(0, Math.floor((x - rr) / SP)); i <= Math.min(NX - 1, Math.ceil((x + rr) / SP)); i++) { const dx = i * SP - x, dz = j * SP - z; const lx = dx * c + dz * s, lz = -dx * s + dz * c; if (Math.abs(lx) < w / 2 + 1.5 && Math.abs(lz) < d / 2 + 1.5) mask[j * NX + i] |= M.BUILD; }
      }
    }

    // ---- world roads & trails ----
    progress(0.72, 'Building roads and bridges'); await tick();
    const crossMarkers = (world.markers || []).filter((m) => m.type === 'bridge' || m.type === 'ford').map((m) => ({ ...m, used: false }));
    G.roads = [];
    const LN = MA.Links; const meets = LN ? LN.crossings(world).map((c) => { const x = LN.getCross(c.a, c.b); return x && { x: c.x * CELL, z: c.y * CELL, a: c.a, b: c.b, mode: x.mode, style: x.style || 'stone', top: x.mode === 'bridge' ? LN.topOf(world, c.a, c.b) : null, main: LN.mainOf(world, c.a, c.b) }; }).filter(Boolean) : [];
    const overs = new Set(meets.filter((c) => c.top).map((c) => c.top.id)); // roads carried over others are laid last, once the ground below is settled
    for (const ln of (world.lines || []).slice().sort((a, b) => overs.has(a.id) - overs.has(b.id))) {
      if ((ln.kind !== 'road' && ln.kind !== 'trail') || !ln.points || ln.points.length < 2) continue;
      // a world road stops at the edge of a town: inside, only the streets of the town plan are built
      const full = resample(MA.draw.smoothPts(ln.points).map(([x, y]) => [x * CELL, y * CELL]), SP); // the same curve the map draws
      // a harbour town turned to face the water: its plan copy of this road would no longer line up, so the world road runs through instead
      const keepThrough = (T0) => T0.turned && (T0.town.lines || []).some((l) => l.fromWorld === ln.id);
      const inTown = (x, z) => G.towns.some((T0) => { if (keepThrough(T0)) return false; const dx = x - T0.cx, dz = z - T0.cz; const c = Math.cos(T0.rot), s2 = Math.sin(T0.rot); return Math.hypot((dx * c + dz * s2) / T0.rx, (-dx * s2 + dz * c) / T0.rz) < 0.9; });
      // cut exactly at the town's edge, where the street on the plan takes over (30 cm of overlap hides the join)
      const cut = (out, inn) => { let a = out, b = inn; for (let k = 0; k < 14; k++) { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (inTown(m[0], m[1])) b = m; else a = m; } const L = Math.hypot(inn[0] - out[0], inn[1] - out[1]) || 1; return [b[0] + (inn[0] - out[0]) / L * 0.3, b[1] + (inn[1] - out[1]) / L * 0.3]; };
      const runs = []; let cur = []; for (const q of full) { const inn = inTown(q[0], q[1]); if (inn) { if (cur.length) cur.push(cut(cur[cur.length - 1], q)); if (cur.length >= 2) runs.push(cur); cur = []; } else { if (!cur.length && runs.prevIn) cur.push(cut(q, runs.prevIn)); cur.push(q); } runs.prevIn = inn ? q : null; }
      if (cur.length >= 2) runs.push(cur);
      for (const pts of runs) roadRun(ln, pts);
    }
    function roadRun(ln, pts) {
      const trail = ln.kind === 'trail'; const n = pts.length; if (n < 2) return; const st = LN && ln.style && LN.TYPES[ln.style];
      const w = st ? st.townW * X.FT * 0.8 * U.clamp((ln.width || 1) / st.width, 0.5, 2) : trail ? 3.2 : 6; const wAt = new Float32Array(n).fill(w);
      // at a town's edge the road takes on the width of the street it runs into
      for (const [end, dir] of [[0, 1], [n - 1, -1]]) for (const T0 of G.towns) { const l = (T0.town.lines || []).find((q) => q.fromWorld === ln.id); if (!l || Math.hypot(pts[end][0] - T0.cx, pts[end][1] - T0.cz) > Math.max(T0.rx, T0.rz) * 1.05) continue; const tw = Math.max(2.2, l.width * X.FT * T0.scale); for (let k = 0; k < 8 && k < n; k++) { const i = end + dir * k; wAt[i] = tw + (w - tw) * smooth(1, 7, k); } }
      // the smaller road opens out where it joins the bigger one
      const mine = meets.filter((c) => c.a === ln || c.b === ln); for (const c of mine) if (c.mode === 'join' && c.main !== ln) for (let i = 0; i < n; i++) { const d = Math.hypot(pts[i][0] - c.x, pts[i][1] - c.z); if (d < 16) wAt[i] *= 1 + 0.9 * (1 - d / 16) ** 2; }
      const th = new Float32Array(n), wet = new Uint8Array(n), Y = new Float32Array(n);
      for (let i = 0; i < n; i++) { const [x, z] = pts[i]; th[i] = hAt(x, z); const k = G.sampleIndex(x, z); wet[i] = (mask[k] & (M.RIVER | M.LAKE)) || th[i] < 0.1 ? 1 : 0; }
      // smooth the grade (moving average), roads hug the land
      const win = trail ? 3 : 6; for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let q = -win; q <= win; q++) { const ii = U.clamp(i + q, 0, n - 1); if (wet[ii]) continue; s += th[ii]; c++; } Y[i] = c ? s / c : th[i]; }
      // bridges over water
      const bridges = []; for (let i = 0; i < n; i++) { if (!wet[i]) continue; let j = i; while (j < n - 1 && wet[j + 1]) j++; const a = Math.max(0, i - 2), b = Math.min(n - 1, j + 2); let water = -1e4; for (let q = i; q <= j; q++) water = Math.max(water, G.waterAt(pts[q][0], pts[q][1])); const len = (b - a) * SP; if (len < 220) { const ya = Y[a], yb = Y[b]; const deck = Math.max(water + 1.8, Math.min(ya, yb)); for (let q = a; q <= b; q++) { const t = (q - a) / Math.max(1, b - a); const arch = Math.sin(t * Math.PI) * Math.min(2.5, len * 0.03); Y[q] = Math.max(ya + (yb - ya) * t, deck) + arch; } bridges.push({ a, b, water, stone: !trail && len < 70 }); } i = j; }
      // a bridge or ford marker placed on this crossing in the editor decides what is built there
      for (const br of bridges) { const mq = pts[(br.a + br.b) >> 1]; const mk = crossMarkers.find((m) => !m.used && Math.hypot(m.x * CELL - mq[0], m.y * CELL - mq[1]) < Math.max(30, (m.length || 1.4) * CELL * 0.6)); if (!mk) continue; mk.used = true; br.marker = mk;
        if (mk.type === 'ford') { br.ford = mk.style || 'stones'; for (let q = br.a; q <= br.b; q++) Y[q] = wet[q] ? br.water - 0.25 : Math.max(br.water - 0.25, Math.min(Y[q], th[q])); }
        else { br.style = mk.style || (br.stone ? 'stone' : 'wood'); br.stone = br.style === 'stone'; } }
      // carried over another road: a span above it, with ramps up either side
      for (const c of mine) { if (c.top !== ln) continue; let m = 0, bd = 1e9; for (let i = 0; i < n; i++) { const d = Math.hypot(pts[i][0] - c.x, pts[i][1] - c.z); if (d < bd) { bd = d; m = i; } } // a slanting crossing needs a longer span
        const low = c.a === ln ? c.b : c.a, lr = G.roads.filter((R) => R.id === low.id).flatMap((R) => R.pts.map((q, k) => [Math.hypot(q.x - c.x, q.z - c.z), R, k])).sort((q, v) => q[0] - v[0])[0]; let sin = 1, lw = 6; if (lr) { const P = lr[1].pts, p0 = P[Math.max(0, lr[2] - 1)], p1 = P[Math.min(P.length - 1, lr[2] + 1)], t0 = pts[Math.max(0, m - 1)], t1 = pts[Math.min(n - 1, m + 1)]; const ux = p1.x - p0.x, uz = p1.z - p0.z, vx = t1[0] - t0[0], vz = t1[1] - t0[1]; sin = Math.abs(ux * vz - uz * vx) / ((Math.hypot(ux, uz) * Math.hypot(vx, vz)) || 1); lw = lr[1].w; }
        const half = Math.max(2, Math.ceil(Math.min(45, ((lw + w) / 2 + 3) / Math.max(0.15, sin)) / SP)), a = m - half, b = m + half; if (bd > SP * 2 || a < 1 || b > n - 2 || bridges.some((q) => q.b >= a && q.a <= b)) continue;
        const under = hAt(c.x, c.z), deck = under + 5.2, ramp = Math.ceil(42 / SP); for (let i = Math.max(0, a - ramp); i <= Math.min(n - 1, b + ramp); i++) { if (bridges.some((q) => i >= q.a && i <= q.b)) continue; const d = i < a ? a - i : i > b ? i - b : 0; const t = smooth(0, 1, 1 - d / ramp); Y[i] = Math.max(Y[i], Y[i] + (deck - Y[i]) * t); } bridges.push({ a, b, water: under, stone: c.style !== 'wood', style: c.style, over: true }); }
      const inBridge = new Uint8Array(n); for (const br of bridges) for (let q = br.a; q <= br.b; q++) inBridge[q] = 1;
      for (let i = 0; i < n - 1; i++) { if (inBridge[i] || inBridge[i + 1]) continue; const a = pts[i], b = pts[i + 1]; const R = w / 2 + 5;
        forSeg(a[0], a[1], b[0], b[1], R, (k, d, t) => { if (mask[k] & (M.RIVER | M.LAKE)) return; const y = Y[i] + (Y[i + 1] - Y[i]) * t - 0.08; if (overs.has(ln.id) && (mask[k] & M.ROAD) && y > h[k] + 1.2) return; /* a ramp never buries the road below */ const tt = smooth(w / 2 - 0.5, R, d); h[k] = y + (h[k] - y) * tt; if (d < w / 2 + 0.6) mask[k] |= M.ROAD; });
      }
      for (let i = 0; i < n; i++) if (!inBridge[i]) Y[i] = Math.max(Y[i], hAt(pts[i][0], pts[i][1]));
      G.roads.push({ id: ln.id, kind: ln.kind, style: ln.style, w, pts: pts.map((p, i) => ({ x: p[0], z: p[1], y: Y[i], w: wAt[i] })), bridges, name: ln.name || '' });
    }

    // ---- re-cut town streams that later terracing or street levelling may have filled ----
    for (const R of G.rivers) if (R.town) for (let i = 0; i < R.pts.length - 1; i++) { const a = R.pts[i], b = R.pts[i + 1]; const hw = a.w / 2; forSeg(a.x, a.z, b.x, b.z, Math.max(hw * 0.8, SP * 0.8), (k) => { if (h[k] > a.y - 0.6) h[k] = a.y - 0.6; if (a.y > wl[k]) wl[k] = a.y; mask[k] |= M.RIVER; }); }

    // ---- canal lookup (spatial hash of canal segments) ----
    { const CS = 24; const hash = new Map(); for (const C of G.canals) for (let i = 0; i < C.pts.length - 1; i++) { const a = C.pts[i], b = C.pts[i + 1]; const r = C.w / 2 + 4; for (let gx = Math.floor((Math.min(a.x, b.x) - r) / CS); gx <= Math.floor((Math.max(a.x, b.x) + r) / CS); gx++) for (let gz = Math.floor((Math.min(a.z, b.z) - r) / CS); gz <= Math.floor((Math.max(a.z, b.z) + r) / CS); gz++) { const key = gx * 73856 + gz; let l = hash.get(key); if (!l) hash.set(key, l = []); l.push([C, a, b]); } }
      G.canalAt = (x, z, pad = 0) => { if (!hash.size) return null; const l = hash.get(Math.floor(x / CS) * 73856 + Math.floor(z / CS)); if (!l) return null; for (const [C, a, b] of l) { const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1; const t = U.clamp(((x - a.x) * dx + (z - a.z) * dz) / l2, 0, 1); if (Math.hypot(x - a.x - t * dx, z - a.z - t * dz) < C.w / 2 + pad) return C; } return null; }; }

    // ---- town bridges: one proper span wherever a street crosses a stream (replaces the 2D plan's bridge tiles) ----
    G.townBridges = [];
    {
      const isWet = (x, z) => { if (G.canalAt(x, z)) return true; const k = G.sampleIndex(x, z); return !!(mask[k] & (M.RIVER | M.LAKE)) && G.waterAt(x, z) > G.heightAt(x, z) + 0.05; };
      const taken = []; for (const R of G.roads) for (const b of R.bridges) { const P = R.pts; const q = P[(b.a + b.b) >> 1]; if (q) taken.push([q.x, q.z]); }
      const near = (x, z, d) => taken.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < d);
      const span = (cx, cz, dx, dz, w, T0, kind) => {
        const L0 = Math.hypot(dx, dz) || 1; dx /= L0; dz /= L0; const ends = [];
        for (const sgn of [-1, 1]) { let t = 0, wetSeen = false; for (; t < 70; t += 0.5) { const x = cx + dx * t * sgn, z = cz + dz * t * sgn; if (isWet(x, z)) wetSeen = true; else if (t > 1.5 && !isWet(x + dx * sgn, z + dz * sgn) && !isWet(x + dx * 2 * sgn, z + dz * 2 * sgn)) break; } ends.push(t + 1.5); }
        if (ends[0] + ends[1] > 110) return null;
        const ax = cx - dx * ends[0], az = cz - dz * ends[0], bx = cx + dx * ends[1], bz = cz + dz * ends[1]; const L = ends[0] + ends[1];
        let water = -1e4; for (let t = 0; t <= L; t += 1) { const x = ax + dx * t, z = az + dz * t; if (isWet(x, z)) { const C = G.canalAt(x, z); water = Math.max(water, C ? C.level : G.waterAt(x, z)); } } if (water < -1e3) return null;
        const ya = G.heightAt(ax, az), yb = G.heightAt(bx, bz); const deck = Math.max(water + 1.4, Math.min(ya, yb)); const n = Math.max(3, Math.ceil(L / 2)); const pts = [];
        for (let i = 0; i <= n; i++) { const t = i / n; const arch = Math.sin(t * Math.PI) * Math.min(1.6, L * 0.05); const e = Math.min(1, Math.min(t, 1 - t) * L / 3); const y = ya + (yb - ya) * t; pts.push({ x: ax + dx * L * t, z: az + dz * L * t, y: y + (Math.max(y, deck) + arch - y) * e }); }
        pts[0].y = ya + 0.05; pts[n].y = yb + 0.05;
        taken.push([cx, cz]); const stone = kind === 'stone' || (!kind && !!(T0 && (T0.stl.type === 'city' || T0.stl.type === 'fortified' || T0.stl.type === 'castle')) && L < 40);
        if (kind === 'ford' || kind === 'shallows') { for (const q of pts) if (isWet(q.x, q.z)) q.y = water - 0.25; else q.y = Math.max(water - 0.25, Math.min(q.y, G.heightAt(q.x, q.z) + 0.05)); return { pts, w: Math.max(w, 3), water, ford: kind === 'shallows' ? 'shallows' : 'stones', town: true }; }
        if (kind === 'rope') { const ya2 = pts[0].y, yb2 = pts[n].y; for (let i = 0; i <= n; i++) { const t = i / n; pts[i].y = Math.max(water + 0.9, ya2 + (yb2 - ya2) * t - Math.sin(t * Math.PI) * Math.min(1.4, L * 0.04)); } }
        return { pts, w, water, stone, style: kind === 'rope' ? 'rope' : stone ? 'stone' : 'wood', town: true };
      };
      const along = (line, w, kind) => {
        let P = resample(line, 1.5); if (P.length < 2) return null; let water = -1e4; for (const [x, z] of P) if (isWet(x, z)) { const C = G.canalAt(x, z); water = Math.max(water, C ? C.level : G.waterAt(x, z)); } if (water < -1e3) water = Math.min(...P.map(([x, z]) => G.heightAt(x, z))) - 1; // a trickle too small to show here still has its bridge
        // small streams are a little wider here than on the plan: reach the bank
        for (const e of [0, 1]) { for (let k = 0; k < 8; k++) { const q = e ? P[P.length - 1] : P[0], v = e ? P[P.length - 2] : P[1], l = Math.hypot(q[0] - v[0], q[1] - v[1]) || 1; if (!isWet(q[0], q[1])) break; const t = [q[0] + (q[0] - v[0]) / l, q[1] + (q[1] - v[1]) / l]; if (e) P.push(t); else P.unshift(t); } }
        const cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const n = P.length - 1, L = cum[n]; const foot = ([x, z]) => (isWet(x, z) ? water + 1.4 : G.heightAt(x, z)); const ya = foot(P[0]), yb = foot(P[n]), deck = Math.max(water + 1.4, Math.min(ya, yb));
        const pts = P.map(([x, z], i) => { const t = cum[i] / L, arch = Math.sin(t * Math.PI) * Math.min(1.6, L * 0.05), e = Math.min(1, Math.min(t, 1 - t) * L / 3), y = ya + (yb - ya) * t; return { x, z, y: Math.max(y + (Math.max(y, deck) + arch - y) * e, isWet(x, z) ? -1e4 : G.heightAt(x, z) + 0.05) }; }); pts[0].y = ya + 0.05; pts[n].y = yb + 0.05;
        if (kind === 'ford' || kind === 'shallows') { for (const q of pts) if (isWet(q.x, q.z)) q.y = water - 0.25; else q.y = Math.max(water - 0.25, Math.min(q.y, G.heightAt(q.x, q.z) + 0.05)); return { pts, w: Math.max(w, 3), water, ford: kind === 'shallows' ? 'shallows' : 'stones', town: true }; }
        if (kind === 'rope') pts.forEach((q, i) => { const t = cum[i] / L; q.y = Math.max(water + 0.9, ya + (yb - ya) * t - Math.sin(t * Math.PI) * Math.min(1.4, L * 0.04)); });
        return { pts, w, water, stone: kind === 'stone', style: kind, town: true };
      };
      // bridges and fords placed on the world map away from any road
      for (const mk of crossMarkers) { if (mk.used) continue; const cx = mk.x * CELL, cz = mk.y * CELL; if (mk.on && G.towns.some((T0) => T0.town && T0.town.waterSig && Math.hypot((cx - T0.cx) / T0.rx, (cz - T0.cz) / T0.rz) < 0.9 && (T0.town.lines || []).some((l) => l.fromWorld === mk.on))) continue; /* its road runs through a settlement there, whose plan has the bridge */ const a = mk.angle || 0; const wd = U.clamp(3.6 * (mk.width || 0.42) / 0.42, 2.5, 8);
        const br = span(cx, cz, Math.cos(a), Math.sin(a), mk.type === 'ford' ? Math.max(4, wd) : wd, null, mk.type === 'ford' ? (mk.style === 'shallows' ? 'shallows' : 'ford') : (mk.style || 'stone')); if (br) { br.marker = mk; br.town = false; G.townBridges.push(br); } }
      for (const T0 of G.towns) {
        const town = T0.town; const sc = X.FT * T0.scale;
        if (MA.Water && MA.Water.bridgePath && MA.Links && MA.Links.poly) { // the very bridges and fords on the plan: same middle, line, length, width and style
          for (const o of town.objects || []) { if ((o.type !== 'bridge' && o.type !== 'ford') || (o.hidden && !(MA.app && MA.app.dmMode))) continue; const path = MA.Water.bridgePath(town, o), P = path.points.map((q) => T0.toW(q[0], q[1])), mid = P[P.length >> 1]; const [ox, oz] = T0.toW(o.x, o.y); if (near(ox, oz, 9)) continue; const br = along(P.length ? P : [mid], U.clamp(path.width * sc + 0.4, 2.4, 9), o.type === 'ford' ? (o.style === 'shallows' ? 'shallows' : 'ford') : o.style === 'stone' || o.style === 'rope' ? o.style : 'wood'); if (br) { br.plan = o.id; G.townBridges.push(br); } }
          continue; }
        const fordObjs = [], bridgeObjs = []; for (const o of town.objects || []) { if (o.type !== 'ford' && o.type !== 'bridge') continue; const [x, z] = T0.toW(o.x, o.y); (o.type === 'ford' ? fordObjs : bridgeObjs).push([x, z, o.style === 'stone' ? 'stone' : o.style === 'rope' ? 'rope' : null, o]); }
        for (const l of town.lines || []) {
          const def = MA.TOWN_LINES[l.kind]; if (!def || def.group !== 'roads' || !l.points || l.points.length < 2) continue;
          const pts = resample(l.points.map((q) => T0.toW(q[0], q[1])), 1); const w = Math.max(2.4, Math.min(7, (l.width || def.width) * sc));
          for (let i = 0; i < pts.length; i++) { if (!isWet(pts[i][0], pts[i][1])) continue; let j = i; while (j < pts.length - 1 && isWet(pts[j + 1][0], pts[j + 1][1])) j++; const m = (i + j) >> 1; const a = pts[Math.max(0, m - 2)], b = pts[Math.min(pts.length - 1, m + 2)]; const cx = pts[m][0], cz = pts[m][1]; if (!near(cx, cz, 16)) { const fo = fordObjs.find((f) => Math.hypot(f[0] - cx, f[1] - cz) < 18); const bo = bridgeObjs.find((f) => Math.hypot(f[0] - cx, f[1] - cz) < 18); const br = span(cx, cz, b[0] - a[0], b[1] - a[1], U.clamp(w + 0.6, 2.6, 5.5), T0, fo ? 'ford' : bo && bo[2]); if (br) G.townBridges.push(br); if (fo) fo.used = true; if (bo) bo.used = true; } i = j + 3; }
        }
        // bridges drawn in the town plan where no street crosses: lay them across the stream
        for (const fb of fordObjs.concat(bridgeObjs)) {
          if (fb.used) continue; const o = fb[3]; const [cx, cz] = fb; if (near(cx, cz, 18)) continue;
          let best = null, bd = 30; for (const R of G.rivers.concat(G.canals)) for (let i = 0; i < R.pts.length - 1; i++) { const a = R.pts[i], b = R.pts[i + 1]; const d = Math.hypot((a.x + b.x) / 2 - cx, (a.z + b.z) / 2 - cz); if (d < bd) { bd = d; best = [a, b]; } }
          if (!best) continue; const [a, b] = best; const tx = b.x - a.x, tz = b.z - a.z; const w = Math.max(2.4, Math.min(6, Math.min(o.w, o.h) * sc));
          const br = span(cx, cz, -tz, tx, Math.min(w, 5.5), T0, o.type === 'ford' ? 'ford' : fb[2]); if (br) G.townBridges.push(br);
        }
      }
    }

    // ---- the shoreline is the map's: nothing that was levelled or built since may move it ----
    if (SHORE) for (let k = 0; k < N; k++) { if (wet[k] === 1) { if (!(mask[k] & M.TOWN) && h[k] > -0.35) h[k] = -0.35; } else if (wet[k] === 2) { if (!(mask[k] & M.TOWN) && wl[k] > -100 && h[k] > wl[k] - 0.35) h[k] = wl[k] - 0.35; } else if (h[k] < 0.12 && !(mask[k] & (M.RIVER | M.LAKE))) h[k] = 0.12; }

    if (SHORE) for (const L of G.lakes) for (const k of L.samples) for (const d of [-NX - 1, -NX, -NX + 1, -1, 1, NX - 1, NX, NX + 1]) { const q = k + d; if (q >= 0 && q < N && !wet[q] && !(mask[q] & (M.RIVER | M.LAKE)) && h[q] < L.level + 0.15) h[q] = L.level + 0.15; } // a lake is always held by its shore

    // ---- sea level water + mask for no vegetation ----
    for (let k = 0; k < N; k++) { if (h[k] < 0.05) wl[k] = Math.max(wl[k], 0); }

    // ---- landmarks & caves ----
    progress(0.78, 'Hiding caves and treasures'); await tick();
    G.landmarks = [];
    for (const s of world.settlements || []) if (MA.isCaveSettlement && MA.isCaveSettlement(s)) { const x = s.x * CELL, z = s.y * CELL; G.landmarks.push({ marker: s, type: 'dungeon', name: s.name || MA.SETTLEMENTS[s.type].name, notes: s.notes || '', x, z, y: hAt(x, z), hidden: !!s.hidden }); }
    for (const mk of world.markers || []) { if (mk.type === 'volcano' || mk.type === 'being') continue; const x = mk.x * CELL, z = mk.y * CELL; G.landmarks.push({ marker: mk, type: mk.type, name: mk.name || (MA.MARKERS[mk.type] || {}).name || 'Landmark', notes: mk.notes || '', x, z, y: hAt(x, z), hidden: !!mk.hidden }); }
    G.caves = [];
    for (const lm of G.landmarks) if (lm.type === 'dungeon') { const c = X.placeCave(G, lm.x, lm.z, 60); if (c) { c.name = lm.name; c.notes = lm.notes; c.marker = lm.marker; lm.cave = c; G.caves.push(c); } }
    { // a few natural caves in the hills and mountains
      const r = U.rng(seed ^ 0xca7e); const want = Math.max(2, Math.min(8, Math.round(W * H / 14000))) ; let tries = 0;
      while (G.caves.length < want + G.landmarks.filter((l) => l.type === 'dungeon').length && tries++ < 4000) {
        const x = r() * sizeX, z = r() * sizeZ; const k = G.sampleIndex(x, z); const b = biome[k]; if (!(b === T.mountains || b === T.hills || b === T.cliffs || b === T.snow || b === T.tundra || b === T.forest)) continue;
        if (mask[k]) continue; const sl = G.slopeAt(x, z); if (sl < 0.35 || sl > 1.4) continue; if (G.caves.some((c) => Math.hypot(c.x - x, c.z - z) < 700)) continue; if (G.towns.some((t) => Math.hypot(t.cx - x, t.cz - z) < Math.max(t.rx, t.rz) + 150)) continue;
        const c = X.placeCave(G, x, z, 0); if (c) { c.name = X.caveName(r); c.auto = true; G.caves.push(c); }
      }
    }

    // ---- no floating rivers: wherever later shaping (or a cliff beside the bed) left the banks below the water, drop the river to meet the land ----
    for (const R of G.rivers) {
      if (R.town) continue; const P = R.pts, n = P.length; if (n < 3) continue; let changed = false;
      // where it runs into another river it stays at that river's level: the bed of the other river is not a bank to drop to
      let floor = -1e9; if (R.joins || R.meet) { const e = P[Math.min(n, R.drawTo || n) - 1]; let bd = 1e9; for (const Q of G.rivers) { if (Q === R) break; if (Q.town) continue; const end = Math.min(Q.pts.length, Q.drawTo || 1e9); for (let i = 0; i < end; i++) { const d = Math.hypot(Q.pts[i].x - e.x, Q.pts[i].z - e.z) - Q.pts[i].w / 2; if (d < bd) { bd = d; if (d < 12) floor = Q.pts[i].y; } } } } const old = P.map((q) => q.y);
      for (let i = 0; i < n; i++) {
        const q = P[i], a = P[Math.max(0, i - 1)], c = P[Math.min(n - 1, i + 1)]; let dx = c.x - a.x, dz = c.z - a.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        let bank = 1e9; for (const sgn of [-1, 1]) for (const off of [q.w / 2 + 2, q.w / 2 + 3.5, q.w / 2 + 5, q.w / 2 + SP * 1.4]) { const bx = q.x + dz * off * sgn, bz = q.z - dx * off * sgn; bank = Math.min(bank, Math.max(G.heightAt(bx, bz), G.waterAt(bx, bz))); }
        let y = q.y; if (y > bank + 0.25) y = bank - 0.15; if (i) y = Math.min(y, P[i - 1].y); if (bank < 0.5) y = Math.max(y, 0.02); if (y < floor) y = floor; if (y < q.y - 0.01) { q.y = y; changed = true; }
      }
      if (!changed) continue;
      for (let i = 0; i < n - 1; i++) { const a = P[i], b = P[i + 1]; if (a.y > old[i] - 0.01 && b.y > old[i + 1] - 0.01) continue; const hw = a.w / 2, depth = 1.3 + a.w * 0.12;
        forSeg(a.x, a.z, b.x, b.z, hw + 2.5, (k, d, t) => { const s0 = a.y + (b.y - a.y) * t, sOld = old[i] + (old[i + 1] - old[i]) * t; if (d < hw) { const bed = s0 - 0.3 - depth * (1 - (d / hw) * (d / hw)); if (h[k] > bed) h[k] = bed; } if (wl[k] > s0 + 0.05 && wl[k] <= sOld + 0.05) wl[k] = d < hw + 1.5 ? s0 : -1e4; }); }
      if (R.fallInfo) { R.fallInfo = R.fallInfo.filter((f) => { if (f.i < 1 || f.i >= n) return false; f.top = Math.max(P[f.i - 1].y, P[f.i].y); f.bot = P[Math.min(n - 1, f.i + 1)].y; return f.top - f.bot > 2; }); R.falls = R.fallInfo.map((f) => f.i); }
    }

    // the rounded corners where two rivers meet, as on the map: water at the level of the river beside them
    G.corners = []; if (WA && WA.corners) { const levelAt = (x, z) => { let sum = 0, ws = 0; for (const R of G.rivers) { if (R.town) continue; const n = Math.min(R.pts.length, R.drawTo || 1e9); for (let i = 0; i < n; i++) { const q = R.pts[i], d = Math.hypot(q.x - x, q.z - z) - q.w / 2; if (d > 60) continue; const w = 1 / (Math.max(0, d) + 3) ** 4; sum += q.y * w; ws += w; } } return ws ? { y: sum / ws } : null; }; // one smooth surface, so patches that overlap agree
     
      const round = G.rivers.filter((R) => R.meet).map((R) => { const q = R.pts[R.pts.length - 1], rr = (Math.max(q.w, ...G.rivers.filter((Q) => Q !== R && !Q.town).map((Q) => Math.max(...[Q.pts[0], Q.pts[Q.pts.length - 1]].map((e) => (Math.hypot(e.x - q.x, e.z - q.z) < SP * 1.5 ? e.w : 0))))) / 2 + 0.4) / CELL; return { line: R.line.id, points: Array.from({ length: 24 }, (_, i) => [q.x / CELL + Math.cos(i * Math.PI / 12) * rr, q.z / CELL + Math.sin(i * Math.PI / 12) * rr]) }; }); // the bend where two rivers meet end to end
      for (const R of G.rivers) if (R.joins && !R.town) { const q = R.pts[Math.min(R.pts.length, R.drawTo) - 1]; round.push({ line: R.line.id, calm: true, points: Array.from({ length: 20 }, (_, i) => [(q.x + Math.cos(i * Math.PI / 10) * q.w * 0.5) / CELL, (q.z + Math.sin(i * Math.PI / 10) * q.w * 0.5) / CELL]) }); } // one sheet of water over the end of a river that runs into another
      for (const c of [...WA.corners(world), ...round]) { const P = (c.points || c.edge).map((q) => { const x = q[0] * CELL, z = q[1] * CELL, a = levelAt(x, z); return a && { x, z, y: a.y }; }); if (P.some((q) => !q)) continue; if (c.edge) { G.corners.push({ edge: P, line: c.line }); continue; } G.corners.push({ pts: P, line: c.line, calm: !!c.calm }); if (c.calm) continue;
        let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const q of P) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z); } const ring = P.map((q) => [q.x, q.z]), rim = SP * 0.6;
        for (let j = Math.max(0, Math.ceil((z0 - rim) / SP)); j <= Math.min(NZ - 1, (z1 + rim) / SP); j++) for (let i = Math.max(0, Math.ceil((x0 - rim) / SP)); i <= Math.min(NX - 1, (x1 + rim) / SP); i++) { const k = j * NX + i; if (wet[k]) continue; const X0 = i * SP, Z0 = j * SP; let y = 0, bd = 1e9; for (let q = 0; q < P.length; q++) { const a = P[q], b = P[(q + 1) % P.length], dx = b.x - a.x, dz = b.z - a.z, t = U.clamp(((X0 - a.x) * dx + (Z0 - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1), d = Math.hypot(a.x + dx * t - X0, a.z + dz * t - Z0); if (d < bd) { bd = d; y = a.y; } } if (bd > rim && !GEO.pointInPoly(X0, Z0, ring)) continue; if (h[k] > y - 0.9) h[k] = y - 0.9; if (wl[k] < y) wl[k] = y; mask[k] |= M.RIVER; } } }

    // the water you can swim in follows the surface that is drawn
    for (const R of G.rivers) for (let i = 0; i < Math.min(R.pts.length - 1, R.drawTo || 1e9); i++) { const a = R.pts[i], b = R.pts[i + 1]; forSeg(a.x, a.z, b.x, b.z, Math.max(a.w / 2, SP * 0.75), (k, d, t) => { const s = a.y + (b.y - a.y) * t; if (h[k] < s - 0.05 && wl[k] < s && !(wet[k] && wl[k] > -100)) wl[k] = s; }); }

    // ---- spawn ----
    const cap = stls.find((s) => s.capital) || stls.find((s) => s.type === 'city' || s.type === 'fortified') || stls[0];
    G.spawnFor = (stl) => { const T0 = G.towns.find((t) => t.stl === stl); if (!T0) return null; let best = null; for (let a = 0; a < 200; a++) { const ang = a * 2.39996, rr = Math.sqrt(a) * 6; const x = T0.cx + Math.cos(ang) * rr, z = T0.cz + Math.sin(ang) * rr; const k = G.sampleIndex(x, z); if (mask[k] & (M.BUILD | M.RIVER | M.LAKE)) continue; if (hAt(x, z) < 0.6) continue; best = { x, z, yaw: Math.atan2(T0.cx - x, T0.cz - z) }; if (mask[k] & (M.ROAD | M.PLAZA)) break; if (a > 30) break; } return best; };
    G.spawn = (cap && G.spawnFor(cap)) || (() => { let best = null; for (let t = 0; t < 4000; t++) { const x = sizeX * (0.3 + 0.4 * U.hash2(t, 1, seed)), z = sizeZ * (0.3 + 0.4 * U.hash2(t, 2, seed)); const y = hAt(x, z); if (y > 2 && G.slopeAt(x, z) < 0.25) { best = { x, z, yaw: 0 }; break; } } return best || { x: sizeX / 2, z: sizeZ / 2, yaw: 0 }; })();

    // ---- splat (material weights) at half resolution ----
    progress(0.84, 'Painting the land'); await tick();
    X.buildSplat(G);
    progress(0.9, 'Ready'); await tick();
    return G;
  };

  X.caveName = (r) => r.pick(['The Gloomhollow', 'Wyrmrest Cavern', 'The Whispering Grotto', 'Goblin Warren', 'The Sunken Vault', 'Echoing Deep', 'Bat-Wing Cave', 'The Crystal Maw', 'Old Miner\'s Hole', 'The Drowned Cellar', 'Spider\'s Rest', 'The Hollow King\'s Tomb']);

  // find a hillside spot near (x,z) whose downhill direction gives the cave mouth an orientation
  X.placeCave = function (G, x, z, searchR) {
    let best = null; const tries = searchR ? 60 : 1;
    for (let t = 0; t < tries; t++) {
      const a = t * 2.39996, rr = searchR ? Math.sqrt(t / tries) * searchR : 0; const px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr; const k = G.sampleIndex(px, pz);
      if (G.mask[k] & (G.M.RIVER | G.M.LAKE | G.M.BUILD)) continue; const y = G.heightAt(px, pz); if (y < 1) continue;
      const sl = G.slopeAt(px, pz); const score = Math.min(sl, 0.9) - rr / 400; if (!best || score > best.score) best = { x: px, z: pz, y, score, sl };
    }
    if (!best) return null; const d = 3; const gx = G.heightAt(best.x + d, best.z) - G.heightAt(best.x - d, best.z), gz = G.heightAt(best.x, best.z + d) - G.heightAt(best.x, best.z - d);
    const yaw = Math.atan2(-gx, -gz); // faces downhill
    return { x: best.x, z: best.z, y: best.y, yaw, seed: (Math.abs(Math.round(best.x * 7 + best.z * 13)) ^ G.seed) >>> 0 };
  };

  // material weights for the terrain shader: 3 RGBA textures
  // A: grass, dry grass, forest floor, sand  B: mud, snow, ash, tundra  C: farmland, rock, lakebed, worn earth (towns)
  X.buildSplat = function (G) {
    const { NX, NZ, biome, mask } = G; const SX = Math.ceil(NX / 2), SZ = Math.ceil(NZ / 2); const A = new Uint8Array(SX * SZ * 4), B = new Uint8Array(SX * SZ * 4), C = new Uint8Array(SX * SZ * 4);
    const MAT = {}; const set = (key, arr) => { MAT[T[key]] = arr; };
    //            grass dry forest sand | mud snow ash tun | farm rock lake worn
    set('grass', [1, 0.15, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]); set('plains', [0.3, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]); set('forest', [0.45, 0, 0.75, 0, 0, 0, 0, 0, 0, 0, 0, 0]); set('ancient', [0.1, 0, 1, 0, 0.15, 0, 0, 0, 0, 0, 0, 0]);
    set('hills', [0.8, 0.45, 0, 0, 0, 0, 0, 0, 0, 0.1, 0, 0]); set('mountains', [0.25, 0.2, 0, 0, 0, 0, 0, 0.15, 0, 0.75, 0, 0]); set('desert', [0, 0.05, 0, 1, 0, 0, 0, 0, 0, 0.05, 0, 0]); set('dunes', [0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0]);
    set('swamp', [0.15, 0, 0.2, 0, 1, 0, 0, 0, 0, 0, 0, 0]); set('marsh', [0.5, 0.1, 0, 0, 0.7, 0, 0, 0, 0, 0, 0, 0]); set('snow', [0, 0, 0, 0, 0, 1, 0, 0.1, 0, 0.05, 0, 0]); set('tundra', [0, 0.2, 0, 0, 0, 0.25, 0, 1, 0, 0.15, 0, 0]);
    set('lake', [0, 0, 0, 0.3, 0.2, 0, 0, 0, 0, 0, 1, 0]); set('cliffs', [0.2, 0.1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0]); set('volcanic', [0, 0, 0, 0, 0, 0, 1, 0, 0, 0.3, 0, 0]); set('farmland', [0.2, 0.1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0]);
    set('beach', [0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0]); set('valley', [1, 0, 0.1, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const SEA = [0, 0, 0, 0.7, 0.15, 0, 0, 0, 0, 0.1, 0.4, 0];
    const acc = new Float32Array(12);
    // banks: a band of pebbles, sand, mud or rock where land meets a river, pond or lake (towns get stone quays instead)
    const { h, wl } = G; const SHORE = {}; const sh = (key, arr) => { SHORE[T[key]] = arr; };
    const PEB = [0.15, 0, 0, 0.6, 0.35, 0, 0, 0, 0, 0.45, 0, 0.25];
    sh('desert', [0, 0, 0, 1, 0, 0, 0, 0, 0, 0.15, 0, 0]); sh('dunes', [0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0]); sh('beach', [0, 0, 0, 1, 0, 0, 0, 0, 0, 0.1, 0, 0]);
    sh('swamp', [0.1, 0, 0.1, 0, 1, 0, 0, 0, 0, 0, 0, 0.1]); sh('marsh', [0.2, 0, 0, 0.1, 1, 0, 0, 0, 0, 0, 0, 0.1]); sh('forest', [0.1, 0, 0.25, 0.25, 0.6, 0, 0, 0, 0, 0.3, 0, 0.1]); sh('ancient', [0.1, 0, 0.25, 0.1, 0.7, 0, 0, 0, 0, 0.3, 0, 0]);
    sh('mountains', [0, 0, 0, 0.2, 0.1, 0, 0, 0, 0, 1, 0, 0.1]); sh('cliffs', [0, 0, 0, 0.15, 0.1, 0, 0, 0, 0, 1, 0, 0]); sh('hills', [0.1, 0, 0, 0.4, 0.2, 0, 0, 0, 0, 0.7, 0, 0.2]); sh('tundra', [0, 0, 0, 0.2, 0.1, 0.1, 0, 0.2, 0, 0.8, 0, 0]); sh('snow', [0, 0, 0, 0.1, 0, 0.3, 0, 0, 0, 0.9, 0, 0]); sh('volcanic', [0, 0, 0, 0, 0, 0, 1, 0, 0, 0.6, 0, 0]);
    const shoreW = (ii, jj) => { const k = jj * NX + ii; if (biome[k] === 255 || (mask[k] & (G.M.RIVER | G.M.LAKE | G.M.TOWN)) || wl[k] > h[k]) return 0; let best = 1e9; for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const a = ii + di, b = jj + dj; if (a < 0 || b < 0 || a >= NX || b >= NZ) continue; const q = b * NX + a; if (wl[q] > h[q] + 0.05) { const dd = Math.hypot(di, dj) + Math.max(0, h[k] - wl[q]) * 0.8; if (dd < best) best = dd; } } return best > 3.2 ? 0 : 1.6 * (1 - best / 3.2); };
    for (let j = 0; j < SZ; j++) for (let i = 0; i < SX; i++) {
      acc.fill(0); let n = 0;
      for (let dj = 0; dj < 2; dj++) for (let di = 0; di < 2; di++) { const ii = Math.min(NX - 1, i * 2 + di), jj = Math.min(NZ - 1, j * 2 + dj); const k = jj * NX + ii; const b = biome[k]; const m = b === 255 ? SEA : (MAT[b] || MAT[0]); for (let q = 0; q < 12; q++) acc[q] += m[q]; if (mask[k] & (G.M.TOWN)) { acc[11] += 0.35; acc[0] += 0.2; } if (mask[k] & G.M.PLAZA) acc[11] += 1.2; const sw = shoreW(ii, jj); if (sw > 0) { const sm = SHORE[b] || PEB; for (let q = 0; q < 12; q++) acc[q] = acc[q] * (1 - Math.min(0.85, sw * 0.6)) + sm[q] * sw; } n++; }
      let s = 0; for (let q = 0; q < 12; q++) s += acc[q]; s = s || 1; const o = (j * SX + i) * 4;
      for (let q = 0; q < 4; q++) { A[o + q] = Math.round(acc[q] / s * 255); B[o + q] = Math.round(acc[q + 4] / s * 255); C[o + q] = Math.round(acc[q + 8] / s * 255); }
    }
    G.splat = { SX, SZ, A, B, C };
  };
})(window.MA = window.MA || {});
