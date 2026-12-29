/* D&D Map Builder - painting finer than one map cell.
   The map stays a grid of cells. Where a brush needs more, a cell gets a block of K x K samples:
     f  how far the sample is from the water's edge, in hundredths of a cell: above 0 dry, 0 or below wet
     t  the terrain of the dry ground there
     sea  whether the water in this cell is at sea level (true) or stands on land (false)
     key  the cell's own terrain and water when the block was made. If another tool changes the cell, the block is dropped
   A block starts as an exact copy of what the map already shows, so nothing around a stroke moves.
   Cells stay in step (a cell counts as water when most of it is), so travel, war, the globe and older code keep working.
   Saved as world.water.fine. A map that was never painted finely has none and loads as before. */
'use strict';
(function (MA) {
  const U = MA.util, T = MA.T, LAKE = T.lake, W = MA.Water, UI = MA.ui, S = W.tool;
  const WE = MA.WorldEditor.prototype, RP = MA.WorldRenderer.prototype; const K = 24, KK = K * K, FAR = 120; const H = K / 2, HH = H * H, HF = new Float32Array(HH), HT = new Uint8Array(HH);
  const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, base, ...a); }; };

  // ---------------------------------------------------------------- the store
  // { map: cell -> block, has: 1 per cell with a block, gen }. Blocks older than gen belong to an undo step and are copied before a change
  const storeOf = (w) => { const wt = w.water; if (!wt || !(wt.mask instanceof Uint16Array)) return null; let d = wt._fine; if (!d) { d = { map: new Map(), has: new Uint8Array(wt.mask.length), gen: 1 }; Object.defineProperty(wt, '_fine', { value: d, writable: true, enumerable: false, configurable: true }); } return d; };
  const keyOf = (w, i) => w.terrain[i] | (w.elev[i] <= 0 ? 256 : 0);
  const wetKey = (k) => (k & 256) !== 0 || (k & 255) === LAKE;
  const put = (d, i, b) => { d.map.set(i, b); d.has[i] = 1; }, drop = (d, i) => { d.map.delete(i); d.has[i] = 0; };
  const own = (d, i, b) => { if (b.gen === d.gen) return b; const c = { f: b.f.slice(), t: b.t.slice(), sea: b.sea, key: b.key, wet: b.wet, gen: d.gen }; d.map.set(i, c); return c; };
  // the block of a cell, or null. Ground repainted by a whole-cell tool takes the new terrain; land turned to water or back drops the block
  const blockAt = W.fineBlock = (w, i) => { const wt = w.water, d = wt && wt._fine; if (!d || !d.has[i]) return null; let b = d.map.get(i); const k = keyOf(w, i); if (b.key === k) return b; if (wetKey(b.key) !== wetKey(k)) { drop(d, i); return null; } b = own(d, i, b); if (!wetKey(k)) { const was = b.key & 255, now = k & 255; for (let q = 0; q < KK; q++) if (b.t[q] === was) b.t[q] = now; } b.key = k; return b; };
  W.fineAny = (w) => !!(w.water && w.water._fine && w.water._fine.map.size);
  // does a cell hold any water at all?
  W.wetAny = (w, i) => { const b = blockAt(w, i); return b ? b.wet > 0 : W.wet(w, i); };
  const count = (b) => { let n = 0; for (let q = 0; q < KK; q++) if (b.f[q] <= 0) n++; b.wet = n; };

  // ---------------------------------------------------------------- reading a point: { f, t, sea } or null where the plain map applies
  const OUT = { f: 0, t: 0, sea: false };
  const read = (b, x, y) => { // x, y inside the cell, 0..1
    let u = x * K - 0.5, v = y * K - 0.5; u = u < 0 ? 0 : u > K - 1 ? K - 1 : u; v = v < 0 ? 0 : v > K - 1 ? K - 1 : v; const x0 = Math.min(K - 2, u | 0), y0 = Math.min(K - 2, v | 0), fx = u - x0, fy = v - y0, k = y0 * K + x0, f = b.f, t = b.t; const a = f[k] + (f[k + 1] - f[k]) * fx, c = f[k + K] + (f[k + K + 1] - f[k + K]) * fx; OUT.f = (a + (c - a) * fy) / 100; OUT.sea = b.sea;
    const t0 = t[k], t1 = t[k + 1], t2 = t[k + K], t3 = t[k + K + 1]; if (t0 === t1 && t0 === t2 && t0 === t3) OUT.t = t0; else { const w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy; let best = -1; for (const [q, s] of [[t0, w0 + (t1 === t0 ? w1 : 0) + (t2 === t0 ? w2 : 0) + (t3 === t0 ? w3 : 0)], [t1, w1 + (t2 === t1 ? w2 : 0) + (t3 === t1 ? w3 : 0)], [t2, w2 + (t3 === t2 ? w3 : 0)], [t3, w3]]) if (s > best) { best = s; OUT.t = q; } } return OUT; };
  W.fineAt = (w, x, y) => { const wt = w.water, d = wt && wt._fine; if (!d || !d.map.size) return null; const cx = Math.floor(x), cy = Math.floor(y); if (cx < 0 || cy < 0 || cx >= w.W || cy >= w.H) return null; const i = cy * w.W + cx; if (!d.has[i]) return null; const b = blockAt(w, i); return b && read(b, x - cx, y - cy); };

  // ---------------------------------------------------------------- making a block from what the map shows
  const UNI = new Map(); const uniform = (f, t) => { const k = f + ':' + t; let u = UNI.get(k); if (!u) UNI.set(k, (u = { f: new Int8Array(KK).fill(f), t: new Uint8Array(KK).fill(t) })); return u; };
  const groundNear = (w, i) => { const x = i % w.W, y = (i / w.W) | 0; if (w.terrain[i] !== LAKE) return w.terrain[i]; for (let r = 1; r < 6; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w.W || Y >= w.H) continue; const t = w.terrain[Y * w.W + X]; if (t !== LAKE) return t; } return T.grass; };
  // is the map plain here: the same ground, or the same open water, for two cells all round?
  const plain = (w, i) => { const x = i % w.W, y = (i / w.W) | 0, E = w.elev, Tr = w.terrain, t = Tr[i]; const e = E[i]; if (e > -9 && e < 9) return 0; for (let Y = Math.max(0, y - 2); Y <= Math.min(w.H - 1, y + 2); Y++) for (let X = Math.max(0, x - 2); X <= Math.min(w.W - 1, x + 2); X++) { const j = Y * w.W + X; if (Tr[j] !== t || (e > 0 ? E[j] < 9 : E[j] > -9)) return 0; } return e < 0 ? 2 : t === LAKE ? 2 : 1; };
  const bake = (w, i) => {
    const had = blockAt(w, i); if (had) return had; const d = storeOf(w), key = keyOf(w, i), p = plain(w, i); let b;
    if (p) { const g = p === 1 ? w.terrain[i] : groundNear(w, i), u = uniform(p === 1 ? FAR : -FAR, g); b = { f: u.f, t: u.t, sea: w.elev[i] <= 0, key, wet: p === 1 ? 0 : KK, gen: -1 }; }
    else { const s = W.shoreOf(w), x = i % w.W, y = (i / w.W) | 0, f = new Int8Array(KK), t = new Uint8Array(KK); const g = groundNear(w, i); let sea = 0, wet = 0;
      // the shore bends gently, so it is worked out at half the detail and filled in between
      for (let q = 0; q < HH; q++) { const X = x + (q % H + 0.5) / H, Y = y + (((q / H) | 0) + 0.5) / H; const e = s.rawHeight(X, Y), l = s.rawLake(X, Y); let v = U.clamp(Math.min(e / 8, -l), -1.2, 1.2) * 100; if (e <= 0 || l > 0) { v = Math.min(v, -1); if (e <= 0) sea += 4; } else v = Math.max(v, 1); HF[q] = v; const c = w.terrain[s.cell(X, Y)]; HT[q] = c === LAKE ? g : c; }
      for (let j = 0; j < K; j++) { const v = (j + 0.5) / 2 - 0.5, y0 = Math.max(0, Math.min(H - 2, Math.floor(v))), fy = v - y0; for (let i2 = 0; i2 < K; i2++) { const u = (i2 + 0.5) / 2 - 0.5, x0 = Math.max(0, Math.min(H - 2, Math.floor(u))), fx = u - x0, k = y0 * H + x0; const A = HF[k] + (HF[k + 1] - HF[k]) * fx, B = HF[k + H] + (HF[k + H + 1] - HF[k + H]) * fx; const r = Math.round(U.clamp(A + (B - A) * fy, -FAR, FAR)), q = j * K + i2; f[q] = r; if (r <= 0) wet++; t[q] = HT[(j >> 1) * H + (i2 >> 1)]; } }
      b = { f, t, sea: sea * 2 >= wet && (sea > 0 || w.elev[i] <= 0), key, wet, gen: d.gen }; }
    put(d, i, b); return b;
  };

  // ---------------------------------------------------------------- the brush
  // what the brush does: water in, water out, new land, or a terrain. Everything else still works on whole cells
  const modeOf = (ed, mode) => (mode === 'water:draw' || mode === 'coast:sea' ? 'wet' : mode === 'water:drain' ? 'dry' : mode === 'coast:land' ? 'land' : mode && mode.startsWith('terrain:') && mode !== 'terrain:lake' && !ed.fillMode ? 'terrain' : null);
  WE.fineBrush = function () { return !!modeOf(this, this.tool); };
  W.MIN_BRUSH = 0.03; W.FINE_K = K; if (S.edge == null) S.edge = 0.2; // 0 smooth .. 1 rough
  // the water data as it stands; bodies are sorted out once, when the stroke ends
  const ready = (w) => (w.water && w.water.mask instanceof Uint16Array && w.water.mask.length === w.W * w.H ? w.water : W.of(w));
  const RN = U.makeNoise(90417);
  const wobble = (R) => { const amp = S.edge * Math.min(R * 0.6, 1.1, R - 0.022); if (amp < 0.004) return null; const q = 1 / U.clamp(R * 0.75, 0.12, 1.5); return { amp, at: (x, y) => { const n = (RN(x * q, y * q) + 0.5 * RN(x * q * 2.7 + 31, y * q * 2.7 - 17)) * 1.1; return amp * (n < -1 ? -1 : n > 1 ? 1 : n); } }; };
  // fn(cell, whole): whole is true where the brush covers all of the cell. Returns the cells it touched
  const stampCells = (w, wx, wy, reach) => { const out = []; for (let y = Math.max(0, Math.floor(wy - reach)); y <= Math.min(w.H - 1, Math.floor(wy + reach)); y++) for (let x = Math.max(0, Math.floor(wx - reach)); x <= Math.min(w.W - 1, Math.floor(wx + reach)); x++) { const dx = Math.max(0, Math.abs(x + 0.5 - wx) - 0.5), dy = Math.max(0, Math.abs(y + 0.5 - wy) - 0.5); if (dx * dx + dy * dy <= reach * reach) out.push(y * w.W + x); } return out; };
  // bring the cell itself in line with its block
  const settleCell = (w, i, b, dep) => {
    const wet = b.wet * 2 > KK; if (wet !== W.wet(w, i)) { if (wet) { if (b.sea) { w.elev[i] = Math.min(w.elev[i], -Math.max(4, Math.round(dep || 4))); if (w.terrain[i] === LAKE) w.terrain[i] = b.t[KK >> 1]; } else if (w.elev[i] > 0) w.terrain[i] = LAKE; } else if (w.elev[i] <= 0) w.elev[i] = 5; }
    if (!wet) { const n = new Map(); let m = -1, best = 0; for (let q = 0; q < KK; q++) if (b.f[q] > 0) { const c = (n.get(b.t[q]) || 0) + 1; n.set(b.t[q], c); if (c > best) { best = c; m = b.t[q]; } } if (m >= 0) w.terrain[i] = m; } b.key = keyOf(w, i);
  };
  const lift = (w, i, t, fall) => { if (t === T.mountains && w.elev[i] < 60) w.elev[i] = Math.min(127, Math.max(w.elev[i], 40 + Math.round(fall * 50))); else if (t === T.hills && w.elev[i] < 35) w.elev[i] = Math.max(w.elev[i], 25 + Math.round(fall * 15)); };
  // may: a cell that may not be changed returns false. Returns { cells, box }
  W.stamp = (ed, wx, wy, kind, o) => {
    const w = ed.world; ready(w); const d = storeOf(w), R = ed.brush, wob = wobble(R), A = wob ? wob.amp : 0; const cells = stampCells(w, wx, wy, R + A + 0.02); const cxOf = (i) => i % w.W + 0.5, cyOf = (i) => ((i / w.W) | 0) + 0.5; const may = o.may || (() => true); const t = o.terrain; const touched = [];
    if (R > 3.2 + A) for (const i of stampCells(w, wx, wy, R + A + 3)) { if (Math.hypot(cxOf(i) - wx, cyOf(i) - wy) > R - A - 3.7) bake(w, i); } else for (const i of stampCells(w, wx, wy, R + A + 3)) bake(w, i);
    for (const i of cells) {
      const cx = cxOf(i), cy = cyOf(i), dc = Math.hypot(cx - wx, cy - wy), fall = U.clamp(1 - dc / (R + 0.001), 0, 1); if (!may(i)) continue; const whole = dc + 0.72 < R - A; let b = blockAt(w, i); const dep = 5 + fall * 30;
      if (kind === 'terrain' && !o.land && (b ? b.wet === KK : W.wet(w, i))) continue;
      if (whole) { // all of the cell: no samples to work out
        const wetNow = b ? b.wet : W.wet(w, i) ? KK : 0; if (kind === 'terrain' && !o.land && wetNow) { b = own(d, i, b || bake(w, i)); for (let q = 0; q < KK; q++) if (b.f[q] > 0) b.t[q] = t; settleCell(w, i, b); lift(w, i, t, fall); b.key = keyOf(w, i); touched.push(i); continue; }
        if (kind === 'wet') { if (o.sea) { w.elev[i] = Math.min(w.elev[i], -Math.round(Math.max(9, dep))); if (w.terrain[i] === LAKE) w.terrain[i] = groundNear(w, i); } else if (w.elev[i] > 0) w.terrain[i] = LAKE; }
        else { const ground = kind === 'terrain' ? t : w.terrain[i] === LAKE ? groundNear(w, i) : w.terrain[i]; if (w.elev[i] < 9 && kind !== 'terrain' || w.elev[i] <= 0) w.elev[i] = Math.round(9 + fall * 9); w.terrain[i] = ground; if (kind === 'terrain') lift(w, i, t, fall); }
        if (b) { const u = uniform(kind === 'wet' ? -FAR : FAR, kind === 'wet' ? groundNear(w, i) : w.terrain[i]); put(d, i, { f: u.f, t: u.t, sea: w.elev[i] <= 0, key: keyOf(w, i), wet: kind === 'wet' ? KK : 0, gen: -1 }); } touched.push(i); continue; }
      b = b || bake(w, i); let hit = false; const X = cx - 0.5, Y = cy - 0.5; const n0 = b.wet; let nf = null;
      for (let q = 0; q < KK; q++) { const sx = X + (q % K + 0.5) / K, sy = Y + (((q / K) | 0) + 0.5) / K; const r = Math.hypot(sx - wx, sy - wy); if (r - A > R + 1.2) continue; let s = r - R; if (wob && s < A + 0.1 && s > -A - 1.3) s += wob.at(sx, sy); const v = U.clamp(Math.round(s * 100), -FAR, FAR); const f = b.f[q];
        if (kind === 'wet') { if (v < f) { if (!nf) { b = own(d, i, b); nf = 1; } b.f[q] = v; if (v <= 0) hit = true; } }
        else { if (kind !== 'terrain' || o.land) { if (-v > f) { if (!nf) { b = own(d, i, b); nf = 1; } b.f[q] = -v; if (v < 0) hit = true; } } if (kind === 'terrain' && v < 0 && b.t[q] !== t) { if (!nf) { b = own(d, i, b); nf = 1; } b.t[q] = t; hit = true; } } }
      if (nf) { count(b); if (kind === 'wet' && (n0 === 0 || b.wet > n0 * 2)) b.sea = !!o.sea || (n0 > 0 && b.sea && w.elev[i] <= 0); settleCell(w, i, b, dep); if (kind === 'terrain' && b.wet * 2 <= KK && w.terrain[i] === t) { lift(w, i, t, fall); b.key = keyOf(w, i); } } if (hit) touched.push(i);
    }
    return { cells: touched, box: [Math.max(0, Math.floor(wx - R - A)), Math.max(0, Math.floor(wy - R - A)), Math.min(w.W, Math.ceil(wx + R + A)), Math.min(w.H, Math.ceil(wy + R + A))] };
  };
  // change the edge of water by hand (js/water-reshape.js). keep: cells to copy as they are first, so nothing around moves; whole: [cell, wet]
  // near the edge every sample is asked: at(x, y, f, cell) gives its new distance from the edge in cells (below 0 wet), or null to leave it
  W.fineReshape = (w, keep, whole, near, at, o) => {
    ready(w); const d = storeOf(w); for (const i of keep) bake(w, i); for (const i of near) bake(w, i);
    for (const [i, wet] of whole) { const had = blockAt(w, i); if (wet ? had ? had.wet === KK : W.wet(w, i) : had ? !had.wet : !W.wet(w, i)) continue; const g = groundNear(w, i); if (wet) { if (o.sea) { w.elev[i] = Math.min(w.elev[i], -Math.round(Math.max(9, o.deep(i)))); if (w.terrain[i] === LAKE) w.terrain[i] = g; } else if (w.elev[i] > 0) w.terrain[i] = LAKE; } else { if (w.elev[i] < 9) w.elev[i] = 12; w.terrain[i] = g; } if (had) { const u = uniform(wet ? -FAR : FAR, g); put(d, i, { f: u.f, t: u.t, sea: w.elev[i] <= 0, key: keyOf(w, i), wet: wet ? KK : 0, gen: -1 }); } }
    for (const i of near) { let b = blockAt(w, i) || bake(w, i), mine = false; const X = i % w.W, Y = (i / w.W) | 0, n0 = b.wet; for (let q = 0; q < KK; q++) { const v = at(X + (q % K + 0.5) / K, Y + (((q / K) | 0) + 0.5) / K, b.f[q] / 100, i); if (v == null) continue; const r = U.clamp(Math.round(v * 100) || (v > 0 ? 1 : 0), -FAR, FAR); if (r === b.f[q]) continue; if (!mine) { b = own(d, i, b); mine = true; } b.f[q] = r; } if (!mine) continue; count(b); if (b.wet > n0 && (n0 === 0 || b.wet > n0 * 2)) b.sea = !!o.sea; settleCell(w, i, b, o.deep(i)); }
  };
  // drop the blocks that only repeat what the plain map shows
  W.fineTidy = (w) => { const d = w.water && w.water._fine; if (!d) return; for (const i of [...d.map.keys()]) { const b = blockAt(w, i); if (!b) continue; if (b.wet !== 0 && b.wet !== KK) continue; const p = plain(w, i); if (!p || (p === 1) !== (b.wet === 0)) continue; if (p === 1) { const t = w.terrain[i]; let same = true; for (let q = 0; q < KK && same; q++) if (b.t[q] !== t) same = false; if (!same) continue; } drop(d, i); } };
  // a cell that becomes land or water as a whole
  W.fineClear = (w, i) => { const d = w.water && w.water._fine; if (d && d.has[i]) { const b = blockAt(w, i); if (b) { const c = own(d, i, b); c.f = new Int8Array(KK).fill(FAR); c.wet = 0; c.key = keyOf(w, i); } } };

  wrap(WE, 'dab', function (base, wx, wy, mode) {
    const kind = modeOf(this, mode); if (!kind) return base.call(this, wx, wy, mode); const w = this.world, wt = ready(w), M = wt.mask; const lockOf = (i) => { const b = wt.bodies[M[i]]; return !!(b && b.lock); }; this._fineDirty = true;
    if (mode === 'water:draw' || mode === 'coast:sea') {
      const st = this._ws || (this._ws = { type: mode === 'coast:sea' ? 'sea' : S.type, frozen: mode !== 'coast:sea' && S.frozen, body: 0, box: null }); const was = new Map(); const r = W.stamp(this, wx, wy, 'wet', { sea: st.type === 'sea', may: (i) => { if (lockOf(i)) return false; const b = blockAt(w, i); was.set(i, b ? b.wet : W.wet(w, i) ? KK : 0); return true; } });
      st.box = st.box ? [Math.min(st.box[0], r.box[0]), Math.min(st.box[1], r.box[1]), Math.max(st.box[2], r.box[2]), Math.max(st.box[3], r.box[3])] : r.box; if (r.cells.length) { const id = W.adopt(w, st, r.cells, this.brush < 1); for (const i of r.cells) { const o = M[i] !== id && wt.bodies[M[i]]; if (o && o.type === st.type && !!o.frozen === !!st.frozen && W.apart && W.apart(o, wt.bodies[id])) continue; const b = blockAt(w, i), n = b ? b.wet : KK, had = was.get(i) || 0; if (!M[i] || !had || n >= had * 2 || n === KK && had < KK / 2 || !b) M[i] = id; else if (wt.bodies[M[i]] && n - had > had) M[i] = id; } }
      this.rasterCache = null; W.touch(w); this.renderer.markDirty(r.box[0], r.box[1], r.box[2], r.box[3], 10); return;
    }
    // the shore of locked water runs through the cells around it as well, so those keep their shape too. They only take the colour of the land
    const anyLock = Object.values(wt.bodies).some((b) => b.lock), rim = (i) => { if (!anyLock) return false; const x = i % w.W; for (let dy = -w.W; dy <= w.W; dy += w.W) for (let dx = -1; dx <= 1; dx++) if (x + dx >= 0 && x + dx < w.W && lockOf(i + dy + dx)) return true; return false; };
    const terr = kind === 'terrain' ? T[mode.slice(8)] : null; const r = W.stamp(this, wx, wy, kind === 'dry' ? 'land' : kind, { terrain: terr, land: kind === 'terrain' && this.createLand, may: (i) => !rim(i) }); if (kind === 'terrain') { const R = this.brush; for (let y = Math.max(0, Math.floor(wy - R)); y <= Math.min(w.H - 1, wy + R); y++) for (let x = Math.max(0, Math.floor(wx - R)); x <= Math.min(w.W - 1, wx + R); x++) { const i = y * w.W + x; if (Math.hypot(x + 0.5 - wx, y + 0.5 - wy) <= R && rim(i) && !W.wetAny(w, i) && !blockAt(w, i)) w.terrain[i] = terr; } } this.rasterChanged(); this.renderer.markDirty(r.box[0], r.box[1], r.box[2], r.box[3], kind === 'terrain' && !this.createLand ? 4 : 10);
  });
  wrap(WE, 'pointerUp', function (base, ...a) { const t = this._fineDirty; this._fineDirty = false; if (t) W.fineTidy(this.world); return base.apply(this, a); });

  // ---------------------------------------------------------------- the fill bucket: from a point to every dry spot it can reach without crossing water
  // whole cells are one step, cells with a block are walked sample by sample. limit: stop when this many cells were entered
  W.fineFlood = (w, wx, wy, blocked, limit) => {
    const cx = Math.floor(wx), cy = Math.floor(wy), N = w.W * w.H, seen = new Uint8Array(N), part = new Map(); const st = []; let n = 0, edge = false, bx = [1e9, 1e9, -1, -1]; const note = (i) => { const x = i % w.W, y = (i / w.W) | 0; if (!x || !y || x === w.W - 1 || y === w.H - 1) edge = true; if (x < bx[0]) bx[0] = x; if (x > bx[2]) bx[2] = x; if (y < bx[1]) bx[1] = y; if (y > bx[3]) bx[3] = y; n++; };
    const go = (i, q) => { if (blocked && blocked(i)) return; const b = blockAt(w, i); if (!b || b.wet === 0) { if (seen[i] || (!b && W.wet(w, i))) return; seen[i] = 1; note(i); st.push(i, -1); return; } if (b.wet === KK) return; let p = part.get(i); if (q >= 0) { if (b.f[q] <= 0) return; if (!p) { p = new Uint8Array(KK); part.set(i, p); note(i); } if (!p[q]) { p[q] = 1; st.push(i, q); } } };
    go(cy * w.W + cx, Math.floor((wy - cy) * K) * K + Math.floor((wx - cx) * K)); const sides = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    while (st.length && n < limit) { const q = st.pop(), i = st.pop(), x = i % w.W, y = (i / w.W) | 0; for (const [dx, dy] of sides) { if (q >= 0) { const a = q % K + dx, c = ((q / K) | 0) + dy; if (a >= 0 && c >= 0 && a < K && c < K) { go(i, c * K + a); continue; } const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w.W || Y >= w.H) continue; go(Y * w.W + X, ((c + K) % K) * K + (a + K) % K); } else { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w.W || Y >= w.H) continue; const j = Y * w.W + X; for (let k = 0; k < K; k++) go(j, dx ? k * K + (dx > 0 ? 0 : K - 1) : (dy > 0 ? 0 : K - 1) * K + k); } } }
    return { cells: seen, part, n, edge, over: st.length > 0, box: bx };
  };
  // turn what the flood reached into water
  W.fineFillWet = (w, r, sea, deep) => { const d = storeOf(w), out = []; for (let i = 0; i < r.cells.length; i++) if (r.cells[i]) out.push(i); for (const i of out) { const b = blockAt(w, i); if (sea) { w.elev[i] = Math.min(w.elev[i], -Math.max(9, Math.round(deep(i)))); } else if (w.elev[i] > 0) w.terrain[i] = LAKE; if (b) { const u = uniform(-FAR, b.t[0]); put(d, i, { f: u.f, t: b.t, sea, key: keyOf(w, i), wet: KK, gen: -1 }); } }
    for (const [i, p] of r.part) { let b = blockAt(w, i); if (!b) continue; b = own(d, i, b); for (let q = 0; q < KK; q++) if (p[q]) b.f[q] = -FAR; if (!b.wet) b.sea = sea; count(b); settleCell(w, i, b, 9); out.push(i); } return out; };

  // ---------------------------------------------------------------- drawing
  // called for each pixel row block by js/world-render.js: puts the fine samples over the plain map
  RP.finePass = function (px0, py0, rw, rh, V, TT, WAT) {
    const w = this.world, d = w.water && w.water._fine; if (!d || !d.map.size) return; const SC = this.S, WW = this.W, H = this.H; let ci = -1, b = null;
    for (let j = 0; j < rh; j++) { const y = (py0 + j + 0.5) / SC, cy = Math.floor(y); if (cy < 0 || cy >= H) continue; for (let i = 0; i < rw; i++) { const x = (px0 + i + 0.5) / SC, cx = Math.floor(x); if (cx < 0 || cx >= WW) continue; const c = cy * WW + cx; if (!d.has[c]) continue; if (c !== ci) { ci = c; b = blockAt(w, c); } if (!b) continue; const o = read(b, x - cx, y - cy), k = j * rw + i; if (o.f <= 0) { WAT[k] = 1; if (o.sea) V[k] = Math.min(V[k], -0.01); else { V[k] = Math.max(V[k], 0.01); TT[k] = LAKE; } } else { WAT[k] = 0; V[k] = Math.max(V[k], 0.01); TT[k] = o.t; } } }
  };
  // a sea painted into high ground is a hole in the height map. The land beside it is shaded as if the ground carried on, so no dark patch shows around it
  RP.shadeElev = function (cx0, cy0, cx1, cy1) { const w = this.world, E = w.elev, d = w.water && w.water._fine; if (!d || !d.map.size) return E; let o = E; const WW = this.W, H = this.H; for (let y = Math.max(0, cy0 - 3); y < Math.min(H, cy1 + 3); y++) for (let x = Math.max(0, cx0 - 3); x < Math.min(WW, cx1 + 3); x++) { const i = y * WW + x; if (!d.has[i] || E[i] > 0) continue; let s = 0, c = 0; for (let j = Math.max(0, y - 2); j <= Math.min(H - 1, y + 2); j++) for (let k = Math.max(0, x - 2); k <= Math.min(WW - 1, x + 2); k++) { const e = E[j * WW + k]; if (e > 0) { const q = 1 / (1 + (j - y) * (j - y) + (k - x) * (k - x)); s += e * q; c += q; } } if (!c) continue; if (o === E) o = E.slice(); o[i] = s / c; } return o; };
  // trees and hills stand on the ground they belong to, never in fine water
  RP.fineOk = function (g) { const w = this.world, d = w.water && w.water._fine; if (!d || !d.map.size) return true; const o = W.fineAt(w, g.x, g.y); if (!o) return true; if (o.f <= 0.04) return false; return g.f !== 'tree' || o.t === T.forest || o.t === T.ancient || o.t === T.valley; };
  // a small stand of trees where woods cover only part of a cell
  RP.fineTrees = function (cx, cy, th, out) { const w = this.world, d = w.water && w.water._fine, i = cy * w.W + cx; if (!d || !d.has[i]) return; const b = blockAt(w, i); if (!b) return; const main = w.terrain[i], wet = W.wet(w, i); for (const t of [T.forest, T.ancient]) { if (t === undefined || (t === main && !wet)) continue; const at = []; for (let q = 0; q < KK; q++) if (b.t[q] === t && b.f[q] > 6) at.push(q); if (at.length < 10) continue; const n = Math.min(2, Math.ceil(at.length / 50)); for (let k = 0; k < n; k++) { const q = at[Math.floor(U.hash2(cx, cy, 91 + k) * at.length)]; out.push({ y: cy + (((q / K) | 0) + 0.5) / K, f: 'tree', x: cx + (q % K + 0.5) / K, r: 0.24 + U.hash2(cx, cy, 95 + k) * 0.1, c: t === T.forest ? th.tree : th.treeDark, cd: t === T.forest ? th.treeDark : U.shade(th.treeDark, -0.3), con: U.hash2(cx, cy, 97 + k) < 0.2 }); } } };

  // ---------------------------------------------------------------- saving, undo, resizing
  const b64 = (a) => { let s = ''; for (let k = 0; k < a.length; k += 8192) s += String.fromCharCode.apply(null, a.subarray(k, k + 8192)); return btoa(s); }; const un64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  // runs of equal values, seven bits at a time, as the other water layers are packed
  const runs = (a) => { const o = []; const n = (v) => { while (v > 127) { o.push((v & 127) | 128); v >>>= 7; } o.push(v); }; for (let i = 0; i < a.length;) { let j = i + 1; while (j < a.length && a[j] === a[i]) j++; o.push(a[i]); n(j - i); i = j; } return b64(Uint8Array.from(o)); }; const unruns = (s, a) => { const d = un64(s); let p = 0, i = 0; while (p < d.length && i < a.length) { const v = d[p++]; let n = 0, sh = 0, c; do { c = d[p++]; n |= (c & 127) << sh; sh += 7; } while (c & 128); a.fill(v, i, i + n); i += n; } return a; };
  W.finePack = (wt) => { const d = wt._fine; if (!d || !d.map.size) return undefined; const ids = [...d.map.keys()].sort((a, b) => a - b), n = ids.length; const f = new Uint8Array(n * KK), t = new Uint8Array(n * KK), info = []; let last = 0; ids.forEach((i, k) => { const b = d.map.get(i); info.push(i - last, b.key * 2 + (b.sea ? 1 : 0)); last = i; f.set(new Uint8Array(b.f.buffer, b.f.byteOffset, KK), k * KK); t.set(b.t, k * KK); }); return { k: K, n, i: info, f: runs(f), t: runs(t) }; };
  W.fineUnpack = (world, o) => { if (!o || o.k !== K || !o.n) return; const d = storeOf(world); try { const f = new Int8Array(unruns(o.f, new Uint8Array(o.n * KK)).buffer), t = unruns(o.t, new Uint8Array(o.n * KK)); let i = 0; for (let k = 0; k < o.n; k++) { i += o.i[k * 2]; const v = o.i[k * 2 + 1]; const b = { f: f.slice(k * KK, (k + 1) * KK), t: t.slice(k * KK, (k + 1) * KK), sea: !!(v & 1), key: v >> 1, wet: 0, gen: d.gen }; count(b); if (i < d.has.length) put(d, i, b); } } catch (e) { console.warn('fine map detail could not be read', e); } };
  // an undo step keeps the blocks themselves; a block is copied before it is next changed
  W.fineSnap = (w) => { const d = storeOf(w); d.gen++; return new Map(d.map); };
  // back to an undo step. Returns the box of cells that changed
  W.fineRestore = (w, m, box) => { const d = storeOf(w); let b = box; const see = (i) => { const x = i % w.W, y = (i / w.W) | 0; b = b ? [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)] : [x, y, x, y]; }; for (const [i, v] of d.map) if (m.get(i) !== v) see(i); for (const i of m.keys()) if (!d.map.has(i)) see(i); d.map = new Map(m); d.has.fill(0); for (const i of m.keys()) d.has[i] = 1; d.gen++; return b; };
  W.fineMove = (from, to, oW, oH, nW, nH, dx, dy) => { const a = from._fine; if (!a) return; const w = { water: to, W: nW, H: nH }; const d = storeOf(w); for (const [i, b] of a.map) { const X = i % oW + dx, Y = ((i / oW) | 0) + dy; if (X >= 0 && Y >= 0 && X < nW && Y < nH) put(d, Y * nW + X, b); } d.gen = a.gen + 1; };
})(window.MA);
