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
  W.stretches = (world, ln) => {
    if (!ln || !ln.points || ln.points.length < 2) return NONE; const g = W.geom(ln), P = g.P, n = P.length, r = W.rec(ln), look = W.LOOKS[r.look] ? r.look : W.props(ln, world).tint || ln.color ? 'clear' : ''; const ice = MA.Seasons && MA.Seasons.riverIce ? MA.Seasons.riverIce(world, ln) : [];
    let sig = look + '|' + ice.join() + '|' + g.L, code = 7; const raw = new Uint8Array(n); if (!look) { const still = r.still || [], SW = still.includes('swamp') ? -1 : T.swamp, MR = still.includes('marsh') ? -1 : T.marsh; let last = 0; for (let i = 0; i < n; i++) { const x = Math.floor(P[i][0]), y = Math.floor(P[i][1]); if (x >= 0 && y >= 0 && x < world.W && y < world.H) { const c = y * world.W + x, t = world.terrain[c]; if (world.elev[c] > 0 && t !== T.lake) last = t === SW ? 1 : t === MR ? 2 : 0; } raw[i] = last; code = (Math.imul(code, 31) + last) | 0; } sig += '|' + code; }
    const had = KEPT.get(ln); if (had && had.P === P && had.sig === sig) return had.v; let v = NONE; const some = look ? (look === 'clear' ? 0 : 1) : raw.some((q) => q);
    if (some || ice.length) {
      const part = (k) => (look ? new Float32Array(n).fill(look === KINDS[k - 1] ? 1 : 0) : blur(blur(Float32Array.from(raw, (q) => (q === k ? 1 : 0)), g.cum, 0.7), g.cum, 0.5)); const zero = new Float32Array(n); v = { any: true, swamp: some ? part(1) : zero, marsh: some ? part(2) : zero, ice: zero };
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
    const F = [{ type: 'heading', label: 'The land around it' }, { label: 'React to the land', type: 'checkbox', get: () => any, set: (_, v) => { for (const k of ALL) put(k, v); done(); }, refresh: true }];
    if (any) { if (!fixed) F.push(tick('swamp', 'Swamp: turns dark green'), tick('marsh', 'Marshland: turns yellow, with long grass')); F.push(tick('ice', 'Snow and ice: can freeze')); }
    if (on('ice')) F.push({ label: 'Freezes over', type: 'select', opts: Object.entries(W.ICES), get: () => r().ice || '', set: set('ice'), refresh: true });
    F.push({ label: 'Colour of the water', type: 'select', opts: Object.entries(W.LOOKS).map(([k, t]) => [k, k || on('swamp') || on('marsh') ? t : 'Its usual colour']), get: () => r().look || '', set: set('look'), refresh: true });
    const box = h('div', {}, UI.form(o, F, () => MA.app.requestRender())), hint = [say.length ? 'Now: ' + say.join(', ') + '.' : '', own ? 'It has a colour of its own, so swamp and marshland do not change it.' : '', on('ice') ? 'Boats cannot pass ice.' : ''].filter(Boolean).join(' ');
    if (hint) box.appendChild(h('p', { class: 'hint' }, hint)); return box; };
})(window.MA);
