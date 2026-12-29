/* D&D Map Builder - what the globe is made of: the planet's own land and climate (generated from its seed,
   or the real Earth), the shaders that ink it like the maps, and a picture of every map to lay on top. */
'use strict';
(function (MA) {
  const U = MA.util, T = MA.T, { Geo, KINDS } = MA.Atlas, RAD = Math.PI / 180;
  const FW = 1536, FH = 768; // height field, equirectangular, row 0 = north pole, column 0 = lon -180
  const breathe = () => new Promise((r) => setTimeout(r, 0));

  // seeded 3D value noise, about -1..1. noise3Of and landMaker also run inside workers, so they use nothing from outside.
  const noise3Of = (rng) => (seed) => {
    const r = rng(seed), P = new Uint8Array(1024), V = new Float32Array(256); for (let i = 0; i < 256; i++) { P[i] = i; V[i] = r() * 2 - 1; } for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)), t = P[i]; P[i] = P[j]; P[j] = t; } for (let i = 256; i < 1024; i++) P[i] = P[i & 255];
    const n = (x, y, z) => { const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z); let u = x - xi, v = y - yi, w = z - zi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w); const X = xi & 255, Y = yi & 255, Z = zi & 255;
      const A = P[X] + Y, B = P[X + 1] + Y, a0 = P[A] + Z, a1 = P[A + 1] + Z, b0 = P[B] + Z, b1 = P[B + 1] + Z; const l = (a, b, t) => a + (b - a) * t;
      return l(l(l(V[P[a0]], V[P[b0]], u), l(V[P[a1]], V[P[b1]], u), v), l(l(V[P[a0 + 1]], V[P[b0 + 1]], u), l(V[P[a1 + 1]], V[P[b1 + 1]], u), v), w); };
    return (x, y, z, o) => { let s = 0, a = 1, t = 0; for (let i = 0; i < o; i++) { s += n(x, y, z) * a; t += a; a *= 0.52; x = x * 2.03 + 7.1; y = y * 2.03 + 3.7; z = z * 2.03 + 11.3; } return s / t; };
  };

  const noise3 = noise3Of(U.rng);
  // works out bands of the planet: height, temperature and moisture, from row j0 up to row j1
  const landMaker = (o, noise3) => {
    const { FW, FH, earth } = o, RAD = Math.PI / 180, nm = noise3((o.seed ^ 0x3a5f) >>> 0), nt = noise3((o.seed ^ 0x77c1) >>> 0); let raw, n2, sea, up, dn;
    if (!earth) { const n = noise3(o.seed >>> 0); n2 = noise3((o.seed ^ 0x51ed) >>> 0);
      raw = (x, y, z) => { const wx = n2(x * 1.7 + 5, y * 1.7, z * 1.7, 3) * 0.55, wy = n2(x * 1.7, y * 1.7 + 9, z * 1.7, 3) * 0.55; return n(x * 1.55 + wx, y * 1.55 + wy, z * 1.55 - wx, 6); };
      // the shoreline sits where the wanted share of the planet is under water
      const q = []; for (let i = 0; i < 6000; i++) { const y = 1 - 2 * (i + 0.5) / 6000, r = Math.sqrt(1 - y * y), a = i * 2.39996; q.push(raw(r * Math.sin(a), y, r * Math.cos(a))); } q.sort((a, b) => a - b);
      sea = o.cover >= 0.995 ? 9 : o.cover <= 0.005 ? q[0] - 0.05 : q[Math.min(5999, Math.floor(o.cover * 6000))]; up = Math.max(0.12, q[5990] - sea); dn = Math.max(0.12, sea - q[10]); }
    return (j0, j1, real) => {
      const N = (j1 - j0) * FW, base = new Float32Array(N), t = new Float32Array(N), m = new Float32Array(N);
      for (let j = j0, k = 0; j < j1; j++) { const lat = 90 - (j + 0.5) / FH * 180, la = lat * RAD, y = Math.sin(la), c = Math.cos(la), al = Math.abs(lat); const dry = Math.exp(-Math.pow((al - 24) / 11, 2)), wet = Math.exp(-Math.pow(al / 13, 2)), mid = Math.exp(-Math.pow((al - 52) / 14, 2));
        for (let i = 0; i < FW; i++, k++) { const lo = ((i + 0.5) / FW * 360 - 180) * RAD, x = c * Math.sin(lo), z = c * Math.cos(lo); let v, desert = 0;
          if (earth) { v = (real[k * 4] - 128) / 120; desert = real[k * 4 + 1] / 255; }
          else { v = raw(x, y, z) - sea; if (v > 0) { v /= up; const ridge = 1 - Math.abs(n2(x * 3.1 + 20, y * 3.1, z * 3.1, 4)) * 3.2; v = v * 0.62 + Math.max(0, ridge) * Math.min(1, v * 4) * 0.55; } else v /= dn; v = Math.min(1.2, Math.max(-1, v)); }
          base[k] = v; t[k] = 1.02 - Math.pow(al / 90, 1.5) * 1.24 - Math.max(0, v) * 0.32 + nt(x * 3, y * 3, z * 3, 3) * 0.14 + o.temp + o.warmth * 0.45;
          m[k] = 0.5 - dry * (earth ? 0.1 : 0.3) + wet * 0.3 + mid * 0.1 + nm(x * 2.6, y * 2.6, z * 2.6, 4) * 0.62 + o.moist - desert * 0.7; } }
      return { base, t, m };
    };
  };
  // whole numbers take half the room in the browser's storage
  const LANDVER = 1, pack = (a) => { const o = new Int16Array(a.length); for (let i = 0; i < o.length; i++) o[i] = Math.max(-32767, Math.min(32767, Math.round(a[i] * 16000))); return o; }, unpack = (a) => { const o = new Float32Array(a.length); for (let i = 0; i < o.length; i++) o[i] = a[i] / 16000; return o; };
  let kept = null; // the land shaped last

  let earthP = null;
  const earthData = () => earthP || (earthP = (async () => { await MA.Globe.loadScript('js/globe/earth.js'); const im = new Image(); im.src = window.MA_EARTH; await im.decode(); const c = document.createElement('canvas'); c.width = FW; c.height = FH; const x = c.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' }); x.drawImage(im, 0, 0, FW, FH); return x.getImageData(0, 0, FW, FH).data; })().catch((e) => { earthP = null; throw e; }));

  // The land and climate of a planet. h: height (0 = shore, about -1..1), t: temperature and m: moisture (0..1).
  // `base` never changes for a given seed; `h` is the base with the coasts bent to meet the edges of the pinned maps.
  class Field {
    constructor(planet) { this.p = planet; this.base = new Float32Array(FW * FH); this.t = new Float32Array(FW * FH); this.m = new Float32Array(FW * FH); this.h = this.base; this.tt = this.t; this.mm = this.m; }
    static key(p) { return [p.kind, p.kind === 'earth' ? 0 : p.seed, p.kind === 'earth' ? 0 : p.cover, p.warmth].join('|'); }
    // ready-made if this land was shaped before (in this window, or kept in the browser), otherwise shaped now
    async build(alive) {
      const p = this.p, key = Field.key(p); if (kept && kept.key === key) { this.take(kept); return alive(); }
      const rec = await idb('readonly', (s) => s.get('field:' + key)); if (!alive()) return false; if (rec && rec.ver === LANDVER) { this.take({ base: unpack(rec.base), t: unpack(rec.t), m: unpack(rec.m) }); this.keep(key); return true; }
      if (!(await this.shape(alive))) return false; this.keep(key); idb('readwrite', (s) => s.put({ id: 'field:' + key, ver: LANDVER, base: pack(this.base), t: pack(this.t), m: pack(this.m) })); return true;
    }
    take(o) { this.base = this.h = o.base; this.t = this.tt = o.t; this.m = this.mm = o.m; }
    keep(key) { kept = { key, base: this.base, t: this.t, m: this.m }; }
    async shape(alive) {
      const p = this.p, K = KINDS[p.kind] || KINDS.living, earth = p.kind === 'earth', D = earth ? await earthData() : null; if (!alive()) return false;
      const job = { FW, FH, seed: p.seed, cover: p.cover, warmth: p.warmth, earth, temp: K.temp || 0, moist: K.moist || 0 }; const put = (r, j0) => { this.base.set(r.base, j0 * FW); this.t.set(r.t, j0 * FW); this.m.set(r.m, j0 * FW); }; const real = (j0, j1) => (D ? D.slice(j0 * FW * 4, j1 * FW * 4) : null);
      // on the other processor cores when the browser allows it, in small bands so that they all finish together
      const n = Math.min(6, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)), BAND = 32; let next = 0, url = null; const crew = [];
      try {
        url = URL.createObjectURL(new Blob([`const noise3 = ${noise3Of}, landMaker = ${landMaker}; let rows = null; onmessage = (e) => { const d = e.data; if (d.job) { rows = landMaker(d.job, noise3(${U.rng})); return; } const r = rows(d.j0, d.j1, d.real); postMessage({ j0: d.j0, r }, [r.base.buffer, r.t.buffer, r.m.buffer]); };`], { type: 'text/javascript' }));
        const ok = await Promise.all(Array.from({ length: n }, () => new Promise((res, rej) => { const w = new Worker(url); crew.push(w); w.onerror = (e) => { e.preventDefault(); rej(new Error(e.message || 'worker')); }; const more = () => { if (!alive()) return res(false); if (next >= FH) return res(true); const j0 = next, j1 = Math.min(FH, j0 + BAND); next = j1; w.postMessage({ j0, j1, real: real(j0, j1) }); }; w.onmessage = (e) => { put(e.data.r, e.data.j0); more(); }; w.postMessage({ job }); more(); }))); return ok.every(Boolean);
      } catch (e) { console.warn('shaping the planet without helpers:', e.message); } finally { for (const w of crew) w.terminate(); if (url) URL.revokeObjectURL(url); }
      const rows = landMaker(job, noise3); for (let j = 0; j < FH; j += 8) { if (!alive()) return false; put(rows(j, j + 8, real(j, j + 8)), j); await breathe(); } return true;
    }
    // Bend the planet's land so that it runs on from every map: inside a map the sea has the map's own depth, and outside
    // its edge the land, sea and climate found there spread out, average away and break up into the planet's own.
    // maps: [{ F: frame, s: facts, cut }]
    blend(maps) {
      const N = FW * FH, { base } = this; const h = (this.h = base.slice()); this.tt = this.t; this.mm = this.m; if (this.p.kind === 'earth') return; maps = maps.filter((q) => !q.cut && q.s.rim); if (!maps.length) return; // a map charted from this very land already fits
      const tt = (this.tt = this.t.slice()), mm = (this.mm = this.m.slice()); const sum = new Float32Array(N), hs = new Float32Array(N), ls = new Float32Array(N), ts = new Float32Array(N), ms = new Float32Array(N), top = new Float32Array(N); const n1 = this.n1 || (this.n1 = noise3((this.p.seed ^ 0x2b7d) >>> 0)), n2 = this.n2 || (this.n2 = noise3((this.p.seed ^ 0x6e13) >>> 0));
      for (const { F, s } of maps) {
        const { W, H, rim, low } = s, S = Math.min(W, H), M = S * 0.5, X = S * 0.85; // X: as far as a map's edge is ever felt
        // what the edge says about each spot around the map, worked out on a coarse grid
        const g = S / 28, gw = Math.ceil((W + 2 * X) / g) + 2, gh = Math.ceil((H + 2 * X) / g) + 2, G = new Float32Array(gw * gh * 4);
        for (let j = 0, k = 0; j < gh; j++) for (let i = 0; i < gw; i++, k += 4) { const x = i * g - X, y = j * g - X; let w = 0, v = 0, l = 0, t = 0, m = 0; for (let r = 0; r < rim.length; r += 5) { const dx = x - rim[r], dy = y - rim[r + 1], q = dx * dx + dy * dy + g * g * 0.3, a = 1 / (q * Math.sqrt(q)); w += a; v += rim[r + 2] * a; if (rim[r + 2] > 0) { l += a; t += rim[r + 3] * a; m += rim[r + 4] * a; } } G[k] = v / w; G[k + 1] = l / w; G[k + 2] = l ? t / l : 0; G[k + 3] = l ? m / l : 0; }
        const [clat] = Geo.latlon(F.c), reach = Math.min(180, F.reach + X * F.s / RAD + 1), j0 = Math.max(0, Math.floor((90 - clat - reach) / 180 * FH)), j1 = Math.min(FH, Math.ceil((90 - clat + reach) / 180 * FH)), f = 1 / (S * F.s * 0.3), cr = Math.cos(Math.min(180, reach) * RAD);
        for (let j = j0; j < j1; j++) { const la = (90 - (j + 0.5) / FH * 180) * RAD, y = Math.sin(la), c = Math.cos(la);
          for (let i = 0; i < FW; i++) { const lo = ((i + 0.5) / FW * 360 - 180) * RAD, x = c * Math.sin(lo), z = c * Math.cos(lo); if (x * F.c[0] + y * F.c[1] + z * F.c[2] < cr) continue; const q = F.toMap([x, y, z]); if (!q) continue; const px = q[0], py = q[1], dx = Math.max(-px, px - W, 0), dy = Math.max(-py, py - H, 0), d = Math.hypot(dx, dy); if (d >= X) continue; const k = j * FW + i;
            if (d === 0) { const v = lowAt(low, px / W, py / H); h[k] = v; top[k] = 2; }
            if (top[k] === 2 && d > 0) continue; const e = d / M / (1 + 1.1 * n1(x * f, y * f, z * f, 3)), w = e >= 1 || e < 0 ? 0 : 1 - e * e * (3 - 2 * e); if (w <= 0) continue;
            const gx = (px + X) / g, gy = (py + X) / g, a = Math.floor(gx), b = Math.floor(gy), u = gx - a, t = gy - b, o = (b * gw + a) * 4, r = o + gw * 4, G4 = (n) => (G[o + n] * (1 - u) + G[o + 4 + n] * u) * (1 - t) + (G[r + n] * (1 - u) + G[r + 4 + n] * u) * t;
            const rough = Math.min(1, d / (M * 0.12)), v = w / (0.02 + e * e), land = G4(1) * v; sum[k] += v; hs[k] += v * (G4(0) + n2(x * f * 2.6, y * f * 2.6, z * f * 2.6, 4) * 0.26 * rough); ls[k] += land; ts[k] += land * G4(2); ms[k] += land * G4(3); if (d > 0) top[k] = Math.max(top[k], w); else if (sum[k]) top[k] = 2; } } }
      for (let k = 0; k < N; k++) { const w = top[k]; if (!w) continue; const q = Math.min(1, w); if (w < 2) h[k] = base[k] + (hs[k] / sum[k] - base[k]) * q; if (ls[k] > 0) { const c = q * Math.min(1, ls[k] / sum[k] * 2.5); tt[k] += (ts[k] / ls[k] - tt[k]) * c; mm[k] += (ms[k] / ls[k] - mm[k]) * c; } }
    }
    // the land with the maps worked in, kept until a map or a pin changes
    async blended(planet, key) { if (kept && kept.land && kept.landKey === key && kept.base === this.base) { Object.assign(this, kept.land); return true; } const r = await idb('readonly', (s) => s.get('land:' + planet.id)); if (!r || r.ver !== LANDVER || r.key !== key) return false; this.h = unpack(r.h); this.tt = unpack(r.tt); this.mm = unpack(r.mm); this.hold(key); return true; }
    hold(key) { if (kept && kept.base === this.base) { kept.land = { h: this.h, tt: this.tt, mm: this.mm }; kept.landKey = key; } }
    keepBlended(planet, key) { this.hold(key); const { h, tt, mm } = this; setTimeout(() => idb('readwrite', (s) => s.put({ id: 'land:' + planet.id, ver: LANDVER, key, h: pack(h), tt: pack(tt), mm: pack(mm) })), 400); }
    at(arr, lat, lon) { let x = (lon + 180) / 360 * FW - 0.5, y = (90 - lat) / 180 * FH - 0.5; y = U.clamp(y, 0, FH - 1.001); const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0; const a = ((x0 % FW) + FW) % FW, b = (a + 1) % FW; const r0 = y0 * FW, r1 = r0 + FW; return (arr[r0 + a] * (1 - fx) + arr[r0 + b] * fx) * (1 - fy) + (arr[r1 + a] * (1 - fx) + arr[r1 + b] * fx) * fy; }
    texture() { const THREE = window.THREE, hf = THREE.DataUtils.toHalfFloat, n = FW * FH, d = new Uint16Array(n * 4), one = hf(1); for (let k = 0; k < n; k++) { d[k * 4] = hf(this.h[k]); d[k * 4 + 1] = hf(this.tt[k]); d[k * 4 + 2] = hf(this.mm[k]); d[k * 4 + 3] = one; }
      const x = new THREE.DataTexture(d, FW, FH, THREE.RGBAFormat, THREE.HalfFloatType); x.wrapS = THREE.RepeatWrapping; x.minFilter = x.magFilter = THREE.LinearFilter; x.needsUpdate = true; return x; }
  }
  // a map's own height, from its small height grid; u, v: 0..1 across and down
  const lowAt = (g, u, v) => { const x = U.clamp(u * g.w - 0.5, 0, g.w - 1.001), y = U.clamp(v * g.h - 0.5, 0, g.h - 1.001), a = Math.floor(x), b = Math.floor(y), p = x - a, q = y - b, k = b * g.w + a, d = g.d; return ((d[k] * (1 - p) + d[k + 1] * p) * (1 - q) + (d[k + g.w] * (1 - p) + d[k + g.w + 1] * p) * q) / 127; };

  // ---------- a natural place for a map ----------
  // Looks for a spot where the planet already has land and sea much where the map's edges do, in a climate that suits it,
  // near the other maps but not lined up with them, turned a little. others: [{ lat, lon, reach }]
  const settle = (planet, field, id, s, others) => {
    const { W, H, rim } = s, S = Math.min(W, H), r = U.rng(U.hashStr(id) >>> 0), pref = (r() - 0.5) * 36, want = 27 + s.cold * 34, turn = planet.kind === 'earth' ? [0] : [-20, -13, -6, 0, 6, 13, 20], pts = []; const own = Geo.frame(planet, { lat: 0, lon: 0 }, s).reach;
    for (let i = 0; i < rim.length; i += 20) { const x = rim[i], y = rim[i + 1], nx = x < 2 ? -1 : x > W - 3 ? 1 : 0, ny = y < 2 ? -1 : y > H - 3 ? 1 : 0; for (const [d, w] of [[0.1, 1], [0.32, 0.6]]) pts.push([x + nx * d * S, y + ny * d * S, rim[i + 2] > 0, w]); }
    const fit = (lat, lon, rot) => { const F = Geo.frame(planet, { lat, lon, rot }, s); let q = 0; for (const [x, y, land, w] of pts) { const [a, b] = Geo.latlon(F.toVec(x, y)), v = field.at(field.base, a, b); if (v > 0 !== land) q += w * (0.6 + Math.min(0.6, Math.abs(v) * 2)); else if (land) q -= w * 0.3; } return q / pts.length * 90; };
    const cand = []; for (let i = 0; i < 1500; i++) { const lat = Math.asin(1 - 2 * (i + 0.5) / 1500) / RAD, lon = ((i * 137.50776 + 180) % 360) - 180; if (Math.abs(lat) > 64) continue; let c = Math.abs(Math.abs(lat) - want) * 0.45 + (lat < 0 ? 9 : 0), near = others.length ? 180 : 0;
      for (const o of others) { const d = Geo.dist(lat, lon, o.lat, o.lon), gap = (own + o.reach) * 0.95; near = Math.min(near, d); if (d < gap) c += 1000 + gap - d; else if (d < gap * 1.25) c += 12; const row = Math.abs(lat - o.lat); if (d < 90 && row < 11) c += 14 * (1 - row / 11); }
      cand.push([c + near * 0.22, lat, lon]); }
    for (const c of cand) if (c[0] < 900) c[0] += fit(c[1], c[2], 0); cand.sort((a, b) => a[0] - b[0]); let best = null, bs = Infinity; for (const [c, lat, lon] of cand.slice(0, 14)) { const f0 = fit(lat, lon, 0); for (const t of turn) { const v = c - f0 + fit(lat, lon, t) + Math.abs(t - pref) * 0.25; if (v < bs) { bs = v; best = { lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100, rot: t }; } } } return best;
  };

  // ---------- a new map cut out of the planet's own land ----------
  // o: { name, W, H, mpc, rivers, names }. The pin says where on the planet it lies.
  const chart = (planet, field, pin, o) => {
    const { W, H } = o, N = W * H, F = Geo.frame(planet, pin, { W, H, mpc: o.mpc }), seed = (U.hashStr(planet.id + pin.lat + ',' + pin.lon) ^ planet.seed) >>> 0; const mask = new Float32Array(N), hints = new Uint8Array(N).fill(255); const nw = U.makeNoise(seed + 5), nt = U.makeNoise(seed + 9);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, [la, lo] = Geo.latlon(F.toVec(x + 0.5, y + 0.5)); const hh = field.at(field.h, la, lo) + nw.fbm(x / 14, y / 14, 3) * 0.018; mask[i] = U.clamp(0.5 + hh * 40, 0, 1); if (hh <= 0) continue;
      let t = field.at(field.tt, la, lo) + nt.fbm(x / 22, y / 22, 3) * 0.08, m = field.at(field.mm, la, lo) + nw.fbm(x / 18 + 40, y / 18, 3) * 0.22; hints[i] = MA.WorldGen.biomeAt(U.clamp(hh * 1.02 + nw.fbm(x / 9, y / 9 + 70, 3) * 0.13, 0, 0.95), U.clamp(t, 0, 1), U.clamp(m, 0, 1), 9, x / W, y / H, nw, nt); if (planet.kind === 'volcanic' && (hints[i] === T.desert || hints[i] === T.dunes || hints[i] === T.mountains)) hints[i] = T.volcanic; }
    const w = MA.WorldGen.fromSketch({ name: o.name, W, H, seed, mask, hints, rough: 0.22, climate: 0, autoBiomes: true, autoRelief: true, rivers: o.rivers ? Math.round(6 + W / 40) : 0 }).world;
    // keep the planet's own sea floor, so the water matches where the map ends
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (w.elev[i] > 0) continue; const [la, lo] = Geo.latlon(F.toVec(x + 0.5, y + 0.5)); w.elev[i] = U.clamp(Math.round(field.at(field.h, la, lo) * 127), -127, -7); }
    w.settings.milesPerCell = o.mpc; w.settings.theme = o.theme || 'parchment'; if (o.names) { const r = U.rng(seed ^ 77); try { MA.Naming.landmasses(w, r); MA.Naming.features(w, r); } catch (e) { console.warn(e); } } return w;
  };

  // ---------- a picture of a map, for the globe ----------
  const SIDE = 1792, VER = 4;
  // Drawn by the normal map painter with the furniture switched off. Hidden things never appear: players may be looking.
  // Painted a little at a time, and only while nobody moves the globe (busy)
  const paint = async (w, theme, busy) => {
    const same = w.settings.theme === theme; const s = Object.assign({}, w.settings, { theme, colors: Object.assign({}, same ? w.settings.colors : {}, { vignette: null, rhumb: false }), frame: false, compass: false, cartouche: false, legend: false, scaleBar: false, season: '', grid: { type: 'none' } });
    const ed = Object.create(MA.WorldEditor.prototype); Object.assign(ed, { app: { dmMode: false, night: false, ctx: document.createElement('canvas').getContext('2d'), ui: MA.ui, requestRender() {} }, kind: 'world', view: new MA.View(), sel: null, hover: null, tool: 'select' }); ed.world = Object.assign({}, w, { settings: s }); await new Promise((done) => { ed.renderer = new MA.WorldRenderer(ed.world, { maxPx: 1500, live: { unseen: true, current: () => true, centre: () => null, painted() {}, done, busy } }); }); await breathe(); const cv = ed.exportCanvas(SIDE); ed.renderer = null; return cv;
  };
  const edges = (w) => { const { W, H, elev } = w, g = (x, y) => { const v = elev[y * W + x]; return w.terrain[y * W + x] === T.lake && v > 0 ? 6 : v; }; const row = (y) => Int8Array.from({ length: W }, (_, x) => g(x, y)), col = (x) => Int8Array.from({ length: H }, (_, y) => g(x, y)); return { t: row(1), b: row(H - 2), l: col(1), r: col(W - 2) }; };

  // the climate that the planet's painter turns into each kind of land: [temperature, moisture]
  const CLIME = { grass: [0.52, 0.47], plains: [0.55, 0.31], farmland: [0.55, 0.36], valley: [0.52, 0.47], forest: [0.5, 0.63], ancient: [0.5, 0.8], swamp: [0.55, 0.6], marsh: [0.52, 0.52], desert: [0.82, 0.2], dunes: [0.85, 0.15], beach: [0.62, 0.38], snow: [0.05, 0.4], tundra: [0.2, 0.4], volcanic: [0.6, 0.3] };
  // the map's edge, about 160 points of [x, y, height, temperature, moisture], and a small grid of heights
  const outline = (w) => {
    const { W, H, elev, terrain } = w, rim = [], n = 160, per = 2 * (W + H), at = (x, y) => { const i = y * W + x, v = elev[i]; return terrain[i] === T.lake && v > 0 ? 6 : v; }; const put = (x, y) => { x = U.clamp(Math.round(x), 1, W - 2); y = U.clamp(Math.round(y), 1, H - 2); const c = CLIME[MA.TERRAIN[terrain[y * W + x]].key] || [0.5, 0.45]; rim.push(x, y, at(x, y) / 127, c[0], c[1]); };
    for (let i = 0; i < n; i++) { const d = i / n * per; if (d < W) put(d, 0); else if (d < W + H) put(W, d - W); else if (d < 2 * W + H) put(2 * W + H - d, H); else put(0, per - d); }
    const gw = 96, gh = Math.max(8, Math.round(96 * H / W)), d = new Float32Array(gw * gh); for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { let v = 0, c = 0; for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++, c++) v += at(U.clamp(Math.floor((x + (a + 0.5) / 3) / gw * W), 0, W - 1), U.clamp(Math.floor((y + (b + 0.5) / 3) / gh * H), 0, H - 1)); d[y * gw + x] = v / c; }
    let land = 0, cold = 0; for (let i = 0; i < elev.length; i += 7) if (elev[i] > 0) { land++; if (terrain[i] === T.snow || terrain[i] === T.tundra) cold++; } return { rim: Float32Array.from(rim), low: { w: gw, h: gh, d }, cold: land ? cold / land : 0 };
  };
  // where a map's picture has land or a shore (1) and where open sea (0), as a small texture: open sea melts into the planet's
  const shoreMap = (low) => { const { w, h, d } = low, a = new Float32Array(w * h), o = new Uint8Array(w * h); for (let k = 0; k < a.length; k++) a[k] = d[k] > -2 ? 1 : 0; const R = 3; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 0; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= w || Y >= h || !a[Y * w + X]) continue; m = Math.max(m, 1 - Math.hypot(i, j) / (R + 1)); } o[y * w + x] = Math.round(Math.min(1, m * 1.4) * 255); }
    const THREE = window.THREE, t = new THREE.DataTexture(o, w, h, THREE.RedFormat, THREE.UnsignedByteType); t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t; };

  let dbp = null; // a cache only: losing it just means the pictures are painted again
  const db = () => dbp || (dbp = new Promise((res) => { try { const q = indexedDB.open('dnd-map-builder-globe', 1); q.onupgradeneeded = () => q.result.createObjectStore('surfaces', { keyPath: 'id' }); q.onsuccess = () => res(q.result); q.onerror = () => res(null); } catch (e) { res(null); } }));
  const idb = async (mode, fn) => { const d = await db(); if (!d) return null; return new Promise((res) => { try { const t = d.transaction('surfaces', mode), r = fn(t.objectStore('surfaces')); t.oncomplete = () => res(r ? r.result : null); t.onerror = t.onabort = () => res(null); } catch (e) { res(null); } }); };
  const Surfaces = {
    get: (id, theme) => idb('readonly', (s) => s.get(id + '|' + theme)),
    // a map's scale and origin, for maps saved before the list of maps recorded them
    info: (m) => idb('readwrite', (s) => s.put({ id: m.id + '|info', ver: VER, updated: m.updated, mpc: m.mpc, preset: m.preset })),
    // what the globe needs to know about a map besides its picture; quick, so the coasts can be settled before anything is shown
    facts: (w) => Object.assign(outline(w), { W: w.W, H: w.H, mpc: w.settings.milesPerCell || 5, preset: w.preset || '', edge: edges(w), towns: w.settlements.filter((s) => !s.hidden && !/ruin|ghost|abandon|flood/.test(s.type)).map((s) => [s.x, s.y, (MA.SETTLEMENTS[s.type] || {}).r || 1]) }),
    fresh: (rec, meta) => !!rec && rec.ver === VER && rec.updated === meta.updated,
    async make(meta, theme, busy) {
      const w = await MA.storage.load(meta.id); await breathe(); const cv = await paint(w, theme, busy); const blob = await new Promise((r) => cv.toBlob(r, 'image/webp', 0.92));
      const rec = Object.assign({ id: meta.id + '|' + theme, map: meta.id, ver: VER, updated: meta.updated, blob }, Surfaces.facts(w));
      await idb('readwrite', (s) => s.put(rec)); return Object.assign({ canvas: cv }, rec);
    },
    async canvas(rec) { if (rec.canvas) return rec.canvas; const b = await createImageBitmap(rec.blob); const c = document.createElement('canvas'); c.width = b.width; c.height = b.height; c.getContext('2d').drawImage(b, 0, 0); b.close(); return c; },
    // forget pictures of maps that no longer exist
    async tidy(ids, planets) { const land = new Set(planets.flatMap((p) => ['land:' + p.id, 'field:' + Field.key(p)])); const keys = await idb('readonly', (s) => s.getAllKeys()); const dead = (keys || []).filter((k) => (/^(land|field):/.test(k) ? !land.has(k) : !ids.has(String(k).split('|')[0]))); if (dead.length) await idb('readwrite', (s) => { for (const k of dead) s.delete(k); }); },
  };

  // ---------- shaders ----------
  const LIGHT = `
    uniform vec3 uSun; uniform float uDay; uniform vec3 uGlow;
    vec3 lit(vec3 c, vec3 p, vec3 eye) { float nl = dot(p, uSun); vec3 v = normalize(eye - p); float rim = 1.0 - max(dot(p, v), 0.0);
      float soft = 0.80 + 0.26 * nl; float day = smoothstep(-0.12, 0.22, nl); vec3 night = c * vec3(0.10, 0.13, 0.24); vec3 sun = c * (0.62 + 0.46 * max(nl, 0.0));
      vec3 dusk = vec3(1.0, 0.72, 0.5); float du = smoothstep(-0.1, 0.05, nl) * (1.0 - smoothstep(0.05, 0.34, nl)); vec3 full = mix(night, sun, day) * mix(vec3(1.0), dusk, du * 0.45);
      vec3 o = mix(c * soft, full, uDay); return mix(o, uGlow, pow(rim, 3.2) * 0.55 * mix(1.0, 0.15 + day, uDay)); }`;
  const NOISE = `
    float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
    float vn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y), mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z) * 2.0 - 1.0; }
    float fb(vec3 p) { return vn(p) * 0.52 + vn(p * 2.1 + 3.1) * 0.27 + vn(p * 4.3 + 7.7) * 0.14 + vn(p * 8.9 + 1.3) * 0.07; }`;
  const VERT = 'varying vec3 vP; varying vec2 vUv; void main() { vP = position; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  // The land is costly to ink, so it is inked once into textures (see Bake) and the globe on screen only reads those.
  const LAND = (where) => `precision highp float; varying vec2 vQ; uniform sampler2D tH; uniform vec3 cT[9]; uniform vec3 cShallow, cDeep, cRipple, cInk; ${where}
    ${NOISE}
    vec4 field(vec3 p) { return textureLod(tH, vec2(atan(p.x, p.z) / 6.2831853 + 0.5, 0.5 - asin(clamp(p.y, -1.0, 1.0)) / 3.14159265), 0.0); }
    void main() { vec3 p = normalize(at(vQ)); vec4 f = field(p); float n = fb(p * 26.0), n2 = fb(p * 110.0 + 5.0); float h = f.x + n * 0.035 + n2 * 0.012; float w = max(fwidth(h), 1e-5); vec3 c;
      if (h < 0.0) { c = mix(cShallow, cDeep, clamp(-h * 2.3, 0.0, 1.0)); float far = 1.0 - smoothstep(0.02, 0.05, w);
        c = mix(c, cRipple, far * 0.45 * (1.0 - smoothstep(0.5, 1.4, abs(h + 0.035) / w))); c = mix(c, cRipple, far * 0.28 * (1.0 - smoothstep(0.5, 1.4, abs(h + 0.075) / w))); c = mix(c, cRipple, far * 0.15 * (1.0 - smoothstep(0.5, 1.4, abs(h + 0.125) / w)));
        c = mix(c, cT[8], smoothstep(0.10, 0.02, f.y + n * 0.05) * 0.85); }
      else { float t = f.y + n * 0.05, m = f.z + n * 0.12 + n2 * 0.05; // grass plains forest ancient hills mountains desert tundra snow
        c = mix(cT[1], cT[0], smoothstep(0.34, 0.40, m)); c = mix(c, cT[2], smoothstep(0.54, 0.58, m)); c = mix(c, cT[3], smoothstep(0.70, 0.75, m)); c = mix(c, cT[6], smoothstep(0.66, 0.72, t) * (1.0 - smoothstep(0.36, 0.42, m)));
        c = mix(c, cT[7], smoothstep(0.30, 0.24, t)); c = mix(c, cT[4], smoothstep(0.40, 0.46, h)); c = mix(c, cT[5], smoothstep(0.58, 0.64, h)); c = mix(c, cT[8], max(smoothstep(0.14, 0.09, t), smoothstep(0.86, 0.95, h)));
        vec3 e = normalize(vec3(p.z, 0.0, -p.x) + vec3(1e-6)), u = cross(p, e); float s = 0.006; float gx = field(normalize(p + e * s)).x - f.x, gy = field(normalize(p + u * s)).x - f.x; c *= 1.0 + clamp((gy - gx) * 2.4 + n2 * 0.10 * smoothstep(0.3, 0.7, h), -0.22, 0.2); }
      c = mix(c, cInk, (1.0 - smoothstep(0.35, 1.15, abs(h) / w)) * 0.8); c *= 1.0 + (h31(floor(p * 900.0)) - 0.5) * 0.03;
      gl_FragColor = vec4(c, 1.0); }`;
  const QUAD = 'varying vec2 vQ; void main() { vQ = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const FACE = LAND('uniform mat3 uFace; vec3 at(vec2 q) { return uFace * vec3(q, 1.0); }');
  const NEAR = LAND('uniform vec3 uC, uE, uN; uniform vec2 uX; vec3 at(vec2 q) { vec2 k = q * uX; float r = dot(k, k); if (r > 0.9999) k *= sqrt(0.9999 / r); return uE * k.x + uN * k.y + uC * sqrt(max(0.0, 1.0 - dot(k, k))); }');
  const PLANET = `precision highp float; varying vec3 vP; uniform samplerCube tC; uniform sampler2D tN; uniform vec3 uC, uE, uN, cInk; uniform vec2 uX; uniform float uNear, uGrid;
    ${LIGHT}
    void main() { vec3 p = normalize(vP); vec3 c = textureCube(tC, p).rgb;
      if (uNear > 0.0) { vec2 q = vec2(dot(p, uE), dot(p, uN)) / uX; float m = max(abs(q.x), abs(q.y)); vec3 s = textureLod(tN, q * 0.5 + 0.5, 0.0).rgb; c = mix(c, s, (1.0 - smoothstep(0.95, 0.995, m)) * step(0.02, dot(p, uC))); }
      if (uGrid > 0.0) { vec2 g = vec2(atan(p.x, p.z), asin(clamp(p.y, -1.0, 1.0))) * 57.29578 / 15.0; vec2 d = abs(fract(g - 0.5) - 0.5) / max(fwidth(g), 1e-5); float ln = 1.0 - smoothstep(0.4, 1.2, min(d.y, abs(p.y) > 0.985 ? 9.0 : d.x)); c = mix(c, cInk, ln * 0.35 * uGrid); }
      gl_FragColor = vec4(lit(c, p, cameraPosition), 1.0); }`;
  const PATCH = `precision highp float; varying vec3 vP; varying vec2 vUv; uniform sampler2D tM, tO, tL; uniform vec2 uSize; uniform float uFeather, uAlpha, uMix;
    ${NOISE} ${LIGHT}
    void main() { vec3 p = normalize(vP); vec2 q = min(vUv, 1.0 - vUv) * uSize; float shore = texture2D(tL, vec2(vUv.x, 1.0 - vUv.y)).r; float e = min(q.x, q.y) / mix(min(uSize.x, uSize.y) * 0.34, uFeather, shore); float a = smoothstep(0.05, 0.95, e + vn(vec3(vUv * uSize / min(uSize.x, uSize.y) * 16.0, 1.0)) * mix(0.5, 0.3, shore) * (1.0 - smoothstep(0.7, 1.3, e))); vec3 c = texture2D(tM, vUv).rgb; if (uMix < 1.0) c = mix(texture2D(tO, vUv).rgb, c, uMix); gl_FragColor = vec4(lit(c, p, cameraPosition), a * uAlpha); }`;
  const AIR = `precision highp float; varying vec3 vP; uniform vec3 uGlow, uSun; uniform float uDay, uR; void main() { vec3 v = normalize(vP - cameraPosition); float b = length(cross(cameraPosition, v)); float a = pow(clamp((uR - b) / (uR - 1.0), 0.0, 1.0), 2.6) * 0.85; float nl = dot(normalize(vP), uSun); gl_FragColor = vec4(uGlow, a * mix(1.0, smoothstep(-0.55, 0.35, nl), uDay)); }`;
  const LAMPV = 'attribute float aS; uniform float uPx; uniform vec3 uSun; varying float vA; void main() { vA = smoothstep(0.02, -0.16, dot(normalize(position), uSun)); vec4 q = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * q; gl_PointSize = clamp(aS * uPx / -q.z, 2.0, 60.0); }';
  const LAMPF = 'precision highp float; varying float vA; uniform float uDay; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = pow(max(0.0, 1.0 - d), 2.2); gl_FragColor = vec4(mix(vec3(1.0, 0.62, 0.22), vec3(1.0, 0.92, 0.7), a), a * vA * uDay); }';
  const MOON = `precision highp float; varying vec3 vP; uniform vec3 uTint, uSun; uniform float uSeed; ${NOISE} void main() { vec3 p = normalize(vP); float n = fb(p * 2.6 + uSeed) + 0.4 * fb(p * 9.0 + uSeed); float cr = smoothstep(0.42, 0.5, vn(p * 6.0 + uSeed)) * 0.16; gl_FragColor = vec4(uTint * (0.78 + n * 0.3 - cr) * (0.16 + 0.95 * smoothstep(-0.1, 0.9, dot(p, uSun))), 1.0); }`;
  const RING = `precision highp float; varying vec3 vP; uniform vec3 uTint; ${NOISE} void main() { float r = length(vP); float b = 0.55 + 0.45 * vn(vec3(r * 34.0, 2.0, 5.0)) * 1.0 + 0.25 * vn(vec3(r * 120.0, 1.0, 1.0)); float a = smoothstep(1.32, 1.36, r) * smoothstep(2.05, 1.98, r) * (1.0 - 0.9 * smoothstep(0.02, 0.0, abs(r - 1.76))); gl_FragColor = vec4(uTint * (0.75 + 0.3 * b), a * clamp(b, 0.15, 0.95) * 0.75); }`;

  // ---------- the inked planet, kept in textures ----------
  // A cube map holds the whole planet. Closer in, a sharper sheet covers what is in view and a margin around it; it is
  // redrawn a strip at a time in the background, then swapped in, so no single frame has much to do.
  const STRIP = 350000; // pixels inked per frame
  class Bake {
    constructor(R, size) {
      const THREE = window.THREE, V3 = () => new THREE.Vector3(1, 1, 1); this.R = R; this.size = size; this.faces = []; this.job = null; this.near = null; this.stale = true;
      this.ink = { tH: { value: null }, cT: { value: Array.from({ length: 9 }, V3) }, cShallow: { value: V3() }, cDeep: { value: V3() }, cRipple: { value: V3() }, cInk: { value: V3() } };
      const o = { depthBuffer: false, stencilBuffer: false }; const cube = (n) => new THREE.WebGLCubeRenderTarget(n, Object.assign({ generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }, o)); this.cube = cube(size); this.small = cube(384);
      this.sheets = [0, 1].map(() => new THREE.WebGLRenderTarget(4, 4, o));
      const mat = (fragmentShader, u) => new THREE.ShaderMaterial({ vertexShader: QUAD, fragmentShader, depthTest: false, depthWrite: false, uniforms: Object.assign(u, this.ink) });
      this.mFace = mat(FACE, { uFace: { value: new THREE.Matrix3() } }); this.mNear = mat(NEAR, { uC: { value: V3() }, uE: { value: V3() }, uN: { value: V3() }, uX: { value: new THREE.Vector2(1, 1) } });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); this.quad = new THREE.Mesh(g, this.mFace); this.quad.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.quad); this.cam = new THREE.Camera();
      // direction of a point (s, t, 1) on each face, in the order and orientation OpenGL gives cube maps
      this.dirs = [[0, 0, 1, 0, -1, 0, -1, 0, 0], [0, 0, -1, 0, -1, 0, 1, 0, 0], [1, 0, 0, 0, 0, 1, 0, 1, 0], [1, 0, 0, 0, 0, -1, 0, -1, 0], [1, 0, 0, 0, -1, 0, 0, 0, 1], [-1, 0, 0, 0, -1, 0, 0, 0, -1]];
    }
    // let the graphics driver prepare the shaders while the land is still being fetched
    warm() { const R = this.R; for (const [m, rt] of [[this.mFace, this.cube], [this.mNear, this.sheets[0]]]) { this.quad.material = m; R.setRenderTarget(rt); R.compile(this.scene, this.cam); } R.setRenderTarget(null); }
    // the land or its colours changed: ink everything again, starting with what is in view
    again() { this.faces = [0, 1, 2, 3, 4, 5]; this.job = null; this.stale = true; }
    draw(rt, face) { const R = this.R, a = R.autoClear; R.autoClear = false; R.setRenderTarget(rt, face); R.render(this.scene, this.cam); R.setRenderTarget(null); R.autoClear = a; }
    // all six sides at low sharpness: the planet can be shown right away, and sharpens within a few frames
    sketch() { for (let f = 0; f < 6; f++) this.side(this.small, f, f === 5); }
    face() { this.side(this.cube, this.faces.shift(), !this.faces.length); }
    side(cube, f, last) { this.quad.material = this.mFace; this.mFace.uniforms.uFace.value.set(...this.dirs[f]); const t = cube.texture; t.generateMipmaps = last; this.draw(cube, f); t.generateMipmaps = true; }
    begin(view, w, h) { const rt = this.sheets.find((s) => !this.near || s !== this.near.rt); if (rt.width !== w || rt.height !== h) rt.setSize(w, h); rt.scissorTest = true; this.job = { rt, view, y: 0 }; }
    strip() { const j = this.job, rt = j.rt, u = this.mNear.uniforms, n = Math.max(32, Math.round(STRIP / rt.width / 2) * 2); u.uC.value.set(...j.view.c); u.uE.value.set(...j.view.e); u.uN.value.set(...j.view.n); u.uX.value.set(...j.view.x); rt.scissor.set(0, j.y, rt.width, Math.min(n, rt.height - j.y)); this.quad.material = this.mNear; this.draw(rt, 0); j.y += n; if (j.y < rt.height) return false; this.near = { rt, view: j.view }; this.job = null; this.stale = false; return true; }
    dispose() { this.cube.dispose(); this.small.dispose(); for (const s of this.sheets) s.dispose(); this.mFace.dispose(); this.mNear.dispose(); this.quad.geometry.dispose(); }
  }

  const ORDER = ['grass', 'plains', 'forest', 'ancient', 'hills', 'mountains', 'desert', 'tundra', 'snow'];
  // the inks of the chosen map style, unless the kind of planet brings its own
  const palette = (planet) => { const th = MA.THEMES[planet.theme] || MA.THEMES.colour, K = KINDS[planet.kind] || {}; const v = (c) => { const [r, g, b] = U.hexToRgb(c); return new window.THREE.Vector3(r / 255, g / 255, b / 255); }; const sea = K.sea || [th.shallow, th.deep, th.ripple]; return { cT: ORDER.map((k) => v((K.land && K.land[k]) || th.terrain[k])), cShallow: v(sea[0]), cDeep: v(sea[1]), cRipple: v(sea[2]), cInk: v(th.ink), glow: v(planet.glow) }; };

  // shape a planet ahead of time, so the globe opens at once
  const prepare = async (planet) => { const f = new Field(planet); return f.build(() => !MA.Globe.active); };

  MA.GlobeSurface = { prepare, settle, shoreMap, Bake, Field, chart, Surfaces, palette, SH: { VERT, PLANET, PATCH, AIR, LAMPV, LAMPF, MOON, RING }, edges, paint };
})(window.MA);
