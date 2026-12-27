/* Swamp and marsh water, and the stretches of a river.
   A body of water can be of type 'swamp' or 'marsh' (js/water.js). A river stays one river, but its look follows the land it runs
   through: dark green in swamps, yellowish with long grass in marshland, and ice where js/seasons.js says it is frozen.
   line.water.look  missing = follows the land, 'clear' | 'swamp' | 'marsh' = the same from end to end (picked in the sidebar)
   line.water.still ['swamp', 'marsh'] = kinds of land the river does not react to (missing = it reacts to all)
   line.water.ice   missing = left to chance, 'always' = whenever the land is cold enough, 'never'
   Nothing about the stretches is saved: W.stretches works them out from the terrain. */
'use strict';
(function (MA) {
  const W = MA.Water, U = MA.util, T = MA.T, h = MA.dom.h, UI = MA.ui, KINDS = ['swamp', 'marsh'];
  const rgb = (c) => U.hexToRgb(c), hex = (c) => '#' + c.map((v) => Math.round(U.clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), sat = (c) => (Math.max(...c) - Math.min(...c)) / Math.max(1, ...c);
  W.LOOKS = { '': 'Follows the land', clear: 'Clear all the way', swamp: 'Swamp water all the way', marsh: 'Marsh water all the way' };
  W.ICES = { '': 'Leave it to chance', always: 'Always, where it is cold' }; // 'never' is the tick for snow and ice taken away

  // the colours come from the map style, so a style with little colour gets little here too
  W.wetRgb = (world, kind, th) => { th = th || MA.World.theme(world); const land = rgb(th.terrain[kind]), k = U.clamp(sat(rgb(th.terrain.marsh)) / 0.3, 0, 1); return kind === 'swamp' ? mix(mix(land, [38, 62, 34], 0.42 * (0.4 + 0.6 * k)), rgb(th.deep), 0.12) : mix(mix(land, [204, 180, 70], 0.74 * k), rgb(th.deep), 0.1 + 0.1 * (1 - k)); };
  W.wetTint = (world, type, th) => { world = world || (MA.app && MA.app.world); return world && KINDS.includes(type) ? hex(W.wetRgb(world, type, th)) : ''; };

  // what usually lives there. It is only filled in when nothing has been chosen yet, and taken out again if nobody touched it
  const USUAL = { swamp: { life: ['frog', 'eel', 'turtle', 'crocodile', 'snake'], plants: ['lily', 'reeds'] }, marsh: { life: ['duck', 'frog', 'fish', 'eel'], plants: ['reeds', 'lily'] } };
  const same = (a, b) => (a || []).join() === b.join();
  W.usualLife = (rec, was, now) => { const o = USUAL[was], n = USUAL[now]; if (o && same(rec.life, o.life) && same(rec.plants, o.plants)) { rec.life = []; rec.plants = []; } if (n && !(rec.life || []).length && !(rec.plants || []).length) { rec.life = n.life.slice(); rec.plants = n.plants.slice(); } };
  const newBody = W.newBody; W.newBody = (world, type, extra) => { const b = newBody(world, type, extra); W.usualLife(b, '', type); return b; };

  // ---------------------------------------------------------------- the stretches of a river
  // the mean of A over 'r' cells either way along the river
  const blur = (A, cum, r) => { const n = A.length, S = new Float64Array(n), out = new Float32Array(n); for (let i = 1; i < n; i++) S[i] = S[i - 1] + (A[i] + A[i - 1]) / 2 * (cum[i] - cum[i - 1]); let a = 0, b = 0; for (let i = 0; i < n; i++) { while (cum[i] - cum[a] > r) a++; while (b < n - 1 && cum[b + 1] - cum[i] <= r) b++; const d = cum[b] - cum[a]; out[i] = d > 1e-6 ? (S[b] - S[a]) / d : A[i]; } return out; };
  const KEPT = new WeakMap(), NONE = { any: false };
  // { any, swamp, marsh, ice }: how much of each there is, 0 to 1, at every point of the drawn river (W.geom)
  // Close to a sea or a lake with clear water a river is clear as well, so no patch of another colour stands in its mouth.
  // openEnds: where along the river that is, and half the width it has there
  const openEnds = (world, ln, g) => {
    if (!W.runs || !W.shoreOf) return []; const S = W.shoreOf(world), wd = W.riverWidth(ln), n = g.P.length, out = []; const clear = (i) => { const p = g.P[i], b = world.water && world.water.bodies[S.body0(p[0], p[1])]; return !b || !KINDS.includes(b.type); };
    for (const s of W.runs(world, g, ln, wd)) for (const [has, e, o] of [[s.mouth, s.b, s.b + 1], [s.inlet, s.a, s.a - 1]]) if (has && clear(U.clamp(o, 0, n - 1))) out.push([g.cum[e], wd * W.riverShare(ln, g.cum[e] / g.L) / 2]);
    return out;
  };
  W.stretches = (world, ln) => {
    if (!ln || !ln.points || ln.points.length < 2) return NONE; const g = W.geom(ln), P = g.P, n = P.length, r = W.rec(ln), look = W.LOOKS[r.look] ? r.look : W.props(ln, world).tint || ln.color ? 'clear' : ''; const ice = MA.Seasons && MA.Seasons.riverIce ? MA.Seasons.riverIce(world, ln) : [];
    const outs = look === 'clear' ? [] : openEnds(world, ln, g); let sig = look + '|' + ice.join() + '|' + g.L + '|' + outs.join(), code = 7; const raw = new Uint8Array(n); if (!look) { const still = r.still || [], SW = still.includes('swamp') ? -1 : T.swamp, MR = still.includes('marsh') ? -1 : T.marsh; let last = 0; for (let i = 0; i < n; i++) { const x = Math.floor(P[i][0]), y = Math.floor(P[i][1]); if (x >= 0 && y >= 0 && x < world.W && y < world.H) { const c = y * world.W + x, t = world.terrain[c]; if (world.elev[c] > 0 && t !== T.lake) last = t === SW ? 1 : t === MR ? 2 : 0; } raw[i] = last; code = (Math.imul(code, 31) + last) | 0; } sig += '|' + code; }
    const had = KEPT.get(ln); if (had && had.P === P && had.sig === sig) return had.v; let v = NONE; const some = look ? (look === 'clear' ? 0 : 1) : raw.some((q) => q);
    if (some || ice.length) {
      const part = (k) => (look ? new Float32Array(n).fill(look === KINDS[k - 1] ? 1 : 0) : blur(blur(Float32Array.from(raw, (q) => (q === k ? 1 : 0)), g.cum, 0.7), g.cum, 0.5)); const zero = new Float32Array(n); v = { any: true, swamp: some ? part(1) : zero, marsh: some ? part(2) : zero, ice: zero };
      for (const [at, h] of outs) { const a = 1.2 + h * 4, b = a + 2.5 + h * 3; for (let i = 0; i < n; i++) { const t = U.clamp((Math.abs(g.cum[i] - at) - a) / (b - a), 0, 1), k = t * t * (3 - 2 * t); if (k < 1) { v.swamp[i] *= k; v.marsh[i] *= k; } } }
      if (ice.length) { v.ice = new Float32Array(n); for (let i = 0; i < n; i++) for (const [a, b] of ice) { const s = g.cum[i], u = a <= 0 ? 1 : (s - a * g.L) / 0.4, w = b >= 1 ? 1 : (b * g.L - s) / 0.4; v.ice[i] = Math.max(v.ice[i], U.clamp(Math.min(u, w), 0, 1)); } }
    }
    KEPT.set(ln, { P, sig, v }); return v;
  };
  W.nearestOn = (g, x, y) => { let k = 0, bd = 1e18; for (let i = 0; i < g.P.length; i++) { const d = (g.P[i][0] - x) ** 2 + (g.P[i][1] - y) ** 2; if (d < bd) { bd = d; k = i; } } return k; };
  // the same at one place of the map: { swamp, marsh, ice }, or null where the river is plain
  W.toneAt = (world, ln, x, y) => { const v = W.stretches(world, ln); if (!v.any) return null; const i = W.nearestOn(W.geom(ln), x, y); return v.swamp[i] || v.marsh[i] || v.ice[i] ? { swamp: v.swamp[i], marsh: v.marsh[i], ice: v.ice[i] } : null; };
  W.toned = (c, q, S, M, I) => { if (q.swamp || q.marsh) { const s = q.swamp + q.marsh, k = Math.min(1, s); c = mix(c, mix(S, M, q.marsh / s), k); } return q.ice ? mix(c, I, q.ice) : c; };
  // the kind of water at a spot of the map: 'swamp', 'marsh' or ''
  W.wetKindAt = (world, x, y) => { const cx = Math.floor(x), cy = Math.floor(y); if (cx < 0 || cy < 0 || cx >= world.W || cy >= world.H) return ''; const i = cy * world.W + cx; if (W.wet(world, i)) { const b = world.water && world.water.bodies[world.water.mask[i]]; return b && KINDS.includes(b.type) ? b.type : ''; } const r = W.riverAt(world, x, y, 0.3), q = r && W.toneAt(world, r.line, x, y); return !q ? '' : q.swamp > 0.5 ? 'swamp' : q.marsh > 0.5 ? 'marsh' : ''; };

  // ---------------------------------------------------------------- long grass
  // one tuft standing at (x, y), s tall
  W.tuft = (ctx, x, y, s, k) => { for (let b = 0; b < 5; b++) { const u = (b - 2) / 2, t = s * (0.65 + 0.35 * U.hash2(b, Math.floor(k * 997), 5)); ctx.moveTo(x + u * s * 0.16, y); ctx.quadraticCurveTo(x + u * s * 0.2, y - t * 0.6, x + u * s * 0.5 + (k - 0.5) * s * 0.3, y - t); } };
  W.grassInk = (world, th) => { th = th || MA.World.theme(world); return hex(mix(mix(rgb(th.terrain.marsh), rgb(th.ink), 0.45), [92, 104, 34], 0.5 * U.clamp(sat(rgb(th.terrain.marsh)) / 0.3, 0, 1))); };
  // in the marshy stretches of a river: thick along both banks, thin in the middle. Drawn per river by W.drawRivers
  W.riverGrass = (ctx, world, r, th, z) => {
    if (r.px < 5 || !r.tone.any) return; const g = r.g, M = r.tone.marsh, step = Math.max(0.16, r.wd * 0.42); ctx.beginPath(); let any = false, i = r.s.a;
    for (let k = Math.ceil(g.cum[r.s.a] / step); k * step < g.cum[r.s.b]; k++) { while (i < r.s.b && g.cum[i] < k * step) i++; for (const sd of [-1, 1]) { const a = U.hash2(k, sd, 41), b = U.hash2(k, sd, 42); if (M[i] * (1 - r.tone.ice[i]) < 0.35 + a * 0.5) continue; const off = r.hw(i) * sd * (b < 0.75 ? 0.62 + 0.3 * b : 0.15 + 0.4 * a), p = g.P[i], q = g.N[i]; W.tuft(ctx, p[0] + q[0] * off + (a - 0.5) * step * 0.6, p[1] + q[1] * off + r.wd * 0.1, U.clamp(r.wd * (0.34 + 0.2 * b), 4 / z, 0.7), a); any = true; } }
    if (any) { ctx.strokeStyle = W.grassInk(world, th); ctx.lineWidth = Math.max(0.7 / z, Math.min(r.wd * 0.035, 0.05)); ctx.stroke(); }
  };
  // in marsh lakes and pools, on the painted map
  const R0 = MA.WorldRenderer.prototype, sym = R0.renderSymbols;
  R0.renderSymbols = function (cx0, cy0, cx1, cy1) {
    sym.call(this, cx0, cy0, cx1, cy1); const w = this.world, wt = w.water; if (!wt || !(wt.mask instanceof Uint16Array) || (w.settings.layers || {}).waterLife === false) return; const on = new Set(Object.values(wt.bodies).filter((b) => b.type === 'marsh').map((b) => b.id)); if (!on.size) return;
    const ctx = this.sctx, S = this.S, shore = W.shoreOf(w); ctx.save(); ctx.beginPath(); ctx.rect(cx0 * S, cy0 * S, (cx1 - cx0) * S, (cy1 - cy0) * S); ctx.clip(); ctx.scale(S, S); ctx.beginPath();
    for (let y = Math.max(0, Math.floor(cy0) - 2); y < Math.min(w.H, cy1 + 2); y++) for (let x = Math.max(0, Math.floor(cx0) - 2); x < Math.min(w.W, cx1 + 2); x++) { if (!on.has(wt.mask[y * w.W + x])) continue; const k = U.hash2(x, y, 43); if (k > 0.55) continue; const px = x + 0.15 + U.hash2(x, y, 44) * 0.7, py = y + 0.3 + U.hash2(x, y, 45) * 0.6; if (!shore.wet(px, py) || !shore.wet(px, py - 0.3) || (MA.Seasons && MA.Seasons.waterFrozen(w, px, py))) continue; W.tuft(ctx, px, py, 0.6 + k * 0.6, k); }
    ctx.strokeStyle = W.grassInk(w, this.theme); ctx.lineWidth = 0.055; ctx.lineCap = 'round'; ctx.stroke(); ctx.restore();
  };

  // ---------------------------------------------------------------- swamp trees on the painted map: willows and bare trees
  // on swamp land, standing in swamp water, and among the woods beside it. Drawn in the ink and tree colours of the map style.
  const swampsOf = (w) => { const wt = w.water, on = new Set(); if (wt && wt.mask instanceof Uint16Array) for (const b of Object.values(wt.bodies)) if (b.type === 'swamp') on.add(b.id); return on; };
  const bySwamp = (R, x, y) => { const on = R.bogs, w = R.world, M = on && on.size && w.water.mask; if (!M) return false; const cx = Math.floor(x), cy = Math.floor(y); for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const a = cx + i, b = cy + j; if (a >= 0 && b >= 0 && a < w.W && b < w.H && on.has(M[b * w.W + a])) return true; } return false; };
  const willow = (ctx, x, y, r, c, cd, ink, v) => {
    const n = 7, tip = (i) => y + r * (0.55 + 0.42 * U.hash2(i, Math.floor(v * 997), 47)), at = (i) => x - r * 1.05 + r * 2.1 * i / n;
    ctx.strokeStyle = ink; ctx.lineWidth = 0.09; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + r * 0.08, y + r * 0.6, x - r * 0.04, y + r * 1.25); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(at(0), tip(0)); ctx.bezierCurveTo(x - r * 1.15, y - r * 0.75, x - r * 0.6, y - r * 1.0, x - r * 0.1, y - r * 0.98); ctx.bezierCurveTo(x + r * 0.6, y - r * 1.12, x + r * 1.15, y - r * 0.75, at(n), tip(n)); for (let i = n - 1; i >= 0; i--) { ctx.lineTo(at(i + 0.5), y + r * 0.3); ctx.lineTo(at(i), tip(i)); } ctx.closePath(); ctx.fillStyle = c; ctx.fill();
    ctx.lineWidth = 0.055; ctx.stroke(); ctx.strokeStyle = cd; ctx.lineWidth = 0.05; ctx.beginPath(); for (let i = 1; i < n; i++) { const k = (i / n - 0.5) * 2; ctx.moveTo(x + k * r * 0.45, y - r * (0.72 - Math.abs(k) * 0.2)); ctx.quadraticCurveTo(x + k * r * 0.95, y - r * 0.4, at(i), tip(i) - r * 0.14); } ctx.stroke(); ctx.strokeStyle = ink;
  };
  const dead = (ctx, x, y, r, ink, v) => {
    const q = (v - 0.5) * 0.4, b = [[-0.8, -0.75, 0.25], [0.75, -0.6, 0.05], [-0.4, -1.25, -0.25], [0.45, -1.2, -0.35]]; ctx.strokeStyle = ink; ctx.lineWidth = 0.09; ctx.beginPath(); ctx.moveTo(x, y + r * 1.1); ctx.lineTo(x + q * r, y - r * 0.4); ctx.stroke();
    ctx.lineWidth = 0.055; ctx.beginPath(); for (const [dx, dy, from] of b) { const X = x + r * (dx + q), Y = y + r * dy; ctx.moveTo(x + q * r * 0.6, y + r * from); ctx.lineTo(X, Y); ctx.moveTo((x + X) / 2 + q * r * 0.3, (y + r * from + Y) / 2); ctx.lineTo(X + r * 0.28 * (dx < 0 ? 1 : -1), Y - r * 0.12); } ctx.stroke();
  };
  const sym2 = R0.renderSymbols; R0.renderSymbols = function (...a) { this.bogs = swampsOf(this.world); return sym2.apply(this, a); };
  const more = R0.fineTrees; R0.fineTrees = function (cx, cy, th, out) {
    if (more) more.call(this, cx, cy, th, out); const w = this.world, i = cy * w.W + cx, h = (k) => U.hash2(cx, cy, k + w.seed % 1000), inWater = this.bogs && this.bogs.size && this.bogs.has(w.water.mask[i]), land = !inWater && w.elev[i] > 2 && !W.wet(w, i) ? w.terrain[i] : -1;
    const p = inWater ? 0.17 : land === T.swamp ? 0.42 : land === T.marsh ? 0.04 : 0; if (h(61) >= p) return; const y = cy + 0.2 + h(62) * 0.6; out.push({ y, f: h(63) < (inWater ? 0.55 : 0.72) ? 'willow' : 'deadtree', x: cx + 0.2 + h(64) * 0.6, r: 0.42 + h(65) * 0.2, v: h(66), bog: inWater });
  };
  const fits = R0.fineOk; R0.fineOk = function (g) { if (g.bog) { const s = W.shoreOf(this.world); return s.wet(g.x, g.y) && s.wet(g.x, g.y + g.r); } return fits ? fits.call(this, g) : true; };
  const glyph = R0.glyph; R0.glyph = function (ctx, g, ink, th) {
    let f = g.f; const v = g.v != null ? g.v : U.hash2(Math.round(g.x * 53), Math.round(g.y * 53), 67); if (f === 'tree' && !g.con && v < 0.6 && bySwamp(this, g.x, g.y)) f = v < 0.48 ? 'willow' : 'deadtree'; if (f !== 'willow' && f !== 'deadtree') return glyph.call(this, ctx, g, ink, th);
    const L = this.look; if (f === 'deadtree' || (L && L.s === 'winter' && MA.Seasons.coverAt(this.world, g.x, g.y) > 0.3)) return dead(ctx, g.x, g.y, g.r, ink, v);
    const warm = L && L.s === 'autumn' ? U.mix(th.tree, L.leaves[2 % L.leaves.length], 0.6) : U.mix(th.tree, th.terrain.marsh, 0.3); return willow(ctx, g.x, g.y, g.r * 1.12, warm, U.shade(th.treeDark, -0.12), ink, v);
  };

  // ---------------------------------------------------------------- swamp trees on the plan of a settlement in or beside a swamp
  // Only drawn: an oak of the plan stays an oak in the plan. About half of them are willows here, some are bare.
  W.boggy = (w, s) => { if (!w || !s || !w.terrain || s.x == null) return false; const on = swampsOf(w), cx = Math.floor(s.x), cy = Math.floor(s.y); let n = 0; for (let y = Math.max(0, cy - 2); y <= Math.min(w.H - 1, cy + 2); y++) for (let x = Math.max(0, cx - 2); x <= Math.min(w.W - 1, cx + 2); x++) { const i = y * w.W + x; if (on.size && on.has(w.water.mask[i])) n++; else if (w.elev[i] > 0 && w.terrain[i] === T.swamp) n++; } return n > 1; };
  const TD = MA.townDraw, decor = TD.decor; let seen = { at: -1e9 };
  const boggyNow = () => { const a = MA.app, s = a && a.mode === 'town' && a.townEd && a.townEd.stl; if (!s) return false; const t = performance.now(); if (seen.s !== s || t - seen.at > 1000) seen = { s, at: t, v: W.boggy(a.world, s) }; return seen.v; };
  TD.decor = function (ctx, o, z, opts) {
    const v = o.type === 'oak_tree' && o.id ? U.hashStr(o.id + 'b') % 100 : 100; if (v >= 78 || !boggyNow()) return decor.call(this, ctx, o, z, opts);
    const pal = (opts && opts.pal) || {}, r = Math.min(o.w, o.h) / 2, seed = U.hashStr(o.id) % 991, tree = o.color || pal.tree || '#6f8a45', dark = U.shade(tree, -0.4); ctx.save(); if (o.hidden) ctx.globalAlpha *= 0.5; ctx.translate(o.x, o.y); ctx.lineCap = ctx.lineJoin = 'round';
    if (v >= 56) { ctx.strokeStyle = '#4a3a2a'; ctx.lineWidth = Math.max(r * 0.12, 0.9 / z); ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + U.hash2(i, seed, 1) * 0.7, q = r * (0.7 + U.hash2(i, seed, 2) * 0.3); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * q, Math.sin(a) * q); for (const e of [-0.5, 0.45]) { ctx.moveTo(Math.cos(a) * q * 0.45, Math.sin(a) * q * 0.45); ctx.lineTo(Math.cos(a + e) * q * 0.85, Math.sin(a + e) * q * 0.85); } } ctx.stroke(); ctx.restore(); return undefined; }
    ctx.fillStyle = 'rgba(30,20,5,0.25)'; ctx.beginPath(); ctx.arc(r * 0.25, r * 0.25, r * 1.05, 0, 7); ctx.fill(); // hanging leaves all round, seen from above
    const n = 15, tip = (i) => r * (0.98 + 0.26 * U.hash2(i % n, seed, 3)); ctx.beginPath(); for (let i = 0; i < n; i++) { const a = (i + seed) / n * 6.283, b = a + 3.1416 / n; ctx.lineTo(Math.cos(a) * tip(i), Math.sin(a) * tip(i)); ctx.lineTo(Math.cos(b) * r * 0.74, Math.sin(b) * r * 0.74); } ctx.closePath(); ctx.fillStyle = U.mix(tree, '#a3a652', 0.35); ctx.fill(); ctx.strokeStyle = dark; ctx.lineWidth = Math.max(r * 0.06, 0.7 / z); ctx.stroke();
    ctx.lineWidth = Math.max(r * 0.05, 0.5 / z); ctx.globalAlpha *= 0.6; ctx.beginPath(); for (let i = 0; i < n; i++) { const a = (i + seed) / n * 6.283; ctx.moveTo(Math.cos(a + 0.25) * r * 0.22, Math.sin(a + 0.25) * r * 0.22); ctx.quadraticCurveTo(Math.cos(a + 0.15) * r * 0.6, Math.sin(a + 0.15) * r * 0.6, Math.cos(a) * tip(i) * 0.9, Math.sin(a) * tip(i) * 0.9); } ctx.stroke(); ctx.restore(); return undefined;
  };

  // ---------------------------------------------------------------- settlement plans: the same stretches in the same places
  // it.tone(x, y) in feet for a plan's piece of a map river, or null. Worked out on a coarse grid, because a plan covers few cells
  W.townTone = (world, stl, town, o) => {
    const id = o.fromWorldRiver || o.worldRiver, ln = id && world.lines.find((l) => l.id === id); if (!ln || !W.stretches(world, ln).any || (W.rec(o).tint && !W.rec(ln).look)) return null;
    const F = MA.ThroughRoads.frame(world, stl, town), n = 16, K = ['swamp', 'marsh', 'ice'], A = K.map(() => new Float32Array((n + 1) * (n + 1))); let any = false; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const c = F.toCell(town.W * i / n, town.H * j / n), q = W.toneAt(world, ln, c[0], c[1]); if (!q) continue; any = true; K.forEach((k, e) => { A[e][j * (n + 1) + i] = q[k]; }); } if (!any) return null;
    const f = (x, y) => { const u = U.clamp(x / town.W * n, 0, n - 1e-6), v = U.clamp(y / town.H * n, 0, n - 1e-6), i = u | 0, j = v | 0, p = u - i, q = v - j, k = j * (n + 1) + i, at = (B) => (B[k] * (1 - p) + B[k + 1] * p) * (1 - q) + (B[k + n + 1] * (1 - p) + B[k + n + 2] * p) * q; return { swamp: at(A[0]), marsh: at(A[1]), ice: at(A[2]) }; };
    let sum = 5; for (const B of A) for (const v of B) sum = (Math.imul(sum, 31) + Math.round(v * 60)) | 0; f.sig = sum; return f;
  };
  // tufts for a plan, in feet: marshAt(x, y) says how marshy the water is there, 0 on land
  W.townTufts = (town, marshAt) => { const out = [], C = 15; for (let y = 0; y * C < town.H; y++) for (let x = 0; x * C < town.W; x++) { const k = U.hash2(x, y, 46), px = (x + 0.1 + 0.8 * U.hash2(x, y, 47)) * C, py = (y + 0.1 + 0.8 * U.hash2(x, y, 48)) * C; if (marshAt(px, py) > 0.3 + k * 0.6 && marshAt(px, py - 5)) out.push([px, py, 6 + 5 * k, k]); } return out; };

  // ---------------------------------------------------------------- the river's own settings in the sidebar
  W.lookForm = (ed, o, done) => { const set = (k) => (_, v) => { const r = W.rec(o, true); if (v) r[k] = v; else delete r[k]; done(); }, v = W.stretches(ed.world, o), long = (A) => { if (!v.any) return 0; const g = W.geom(o); let s = 0; for (let i = 1; i < g.P.length; i++) if (A[i] > 0.5) s += g.cum[i] - g.cum[i - 1]; return s * ed.world.settings.milesPerCell; }; const say = [[v.swamp, 'swamp water'], [v.marsh, 'marsh water'], [v.ice, 'ice']].map(([A, t]) => [long(A || []), t]).filter(([d]) => d >= 0.05).map(([d, t]) => `${d < 10 ? +d.toFixed(1) : Math.round(d)} miles of ${t}`);
    // what the river reacts to. A colour picked for the whole river leaves nothing for swamp and marsh to change
    const r = () => W.rec(o), on = (k) => (k === 'ice' ? r().ice !== 'never' : !(r().still || []).includes(k)), put = (k, v) => { const q = W.rec(o, true); if (k === 'ice') { if (!v) q.ice = 'never'; else if (q.ice === 'never') delete q.ice; } else { const a = KINDS.filter((x) => (x === k ? !v : !on(x))); if (a.length) q.still = a; else delete q.still; } };
    const ALL = ['swamp', 'marsh', 'ice'], any = ALL.some(on), own = !r().look && !!(W.props(o, ed.world).tint || o.color), fixed = !!r().look || own; const tick = (k, label) => ({ label, type: 'checkbox', get: () => on(k), set: (_, v) => { put(k, v); done(); }, refresh: true });
    const F = r().frozen ? [] : [{ type: 'heading', label: 'The land around it' }, { label: 'React to the land', type: 'checkbox', get: () => any, set: (_, v) => { for (const k of ALL) put(k, v); done(); }, refresh: true }];
    const all = !!r().frozen; /* a frozen type: nothing left for the land to do */ if (any && !all) { if (!fixed) F.push(tick('swamp', 'Swamp: turns dark green'), tick('marsh', 'Marshland: turns yellow, with long grass')); F.push(tick('ice', 'Snow and ice: can freeze')); }
    if (on('ice') && !all) F.push({ label: 'Freezes over', type: 'select', opts: Object.entries(W.ICES), get: () => r().ice || '', set: set('ice'), refresh: true });
    F.push({ label: 'Colour of the water', type: 'select', opts: Object.entries(W.LOOKS).map(([k, t]) => [k, k || on('swamp') || on('marsh') ? t : 'Its usual colour']), get: () => r().look || '', set: set('look'), refresh: true });
    const box = h('div', {}, UI.form(o, F, () => MA.app.requestRender())), hint = [say.length ? 'Now: ' + say.join(', ') + '.' : '', own ? 'It has a colour of its own, so swamp and marshland do not change it.' : '', on('ice') || all ? 'Boats cannot pass ice.' : ''].filter(Boolean).join(' ');
    if (hint) box.appendChild(h('p', { class: 'hint' }, hint)); return box; };
})(window.MA);
