/* D&D Map Builder - bridges and fords where roads meet water
   Finds every place a road or trail runs over water, whichever was drawn first: rivers, and any sea, lake or pond, painted finely or not.
   A bridge or ford there is an ordinary map marker (see js/world-extras.js) that also knows what it belongs to:
     on    the road's id
     over  the river's id, or 'water' for standing water
     fit   [angle, length, width] as last worked out here. A value that no longer matches was changed by hand and is left alone
   Whenever a road, river or shore changes, X.settle puts each one back on its crossing. js/links.js, js/war-sim.js and the 3D view
   read the same markers as before. */
'use strict';
(function (MA) {
  const U = MA.util, G = MA.geom, D = MA.draw, h = MA.dom.h, W = MA.Water, WX = MA.WorldExtras, Links = MA.Links, UI = MA.ui, WE = MA.WorldEditor.prototype, SB = MA.Suspension;
  const { cumLen, at, slice, nearestOn, resample } = Links.poly, { isRoad, styleOf } = Links, { paint, plainPaint, stroke, offset, styled } = Links.pen;
  const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, base ? base.bind(this) : () => {}, ...a); }; };
  // the colour of a river where a ford crosses it: swamp, marsh and ice included (js/water-wetland.js)
  const wetHex = (w, ln, m, plain, th) => { const q = W.toneAt(w, ln, m.x, m.y); return q ? '#' + W.toned(U.hexToRgb(plain), q, W.wetRgb(w, 'swamp', th), W.wetRgb(w, 'marsh', th), MA.Seasons ? MA.Seasons.iceRgb(th) : [219, 232, 238]).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('') : plain; };
  const X = MA.Crossings = {}; const BRIDGE_MAX = X.BRIDGE_MAX = 6.8, FORD_MAX = X.FORD_MAX = 3; // cells of water. Wider than BRIDGE_MAX takes a suspension bridge (js/suspension.js)
  const isX = (m) => m.type === 'bridge' || m.type === 'ford'; const app = () => MA.app;
  const turnGap = (a, b) => { let d = Math.abs((a - b) % Math.PI); return Math.min(d, Math.PI - d); };

  // ---------------------------------------------------------------- finding them
  // stretches of a road over standing water, as [from, to] along it. A road that starts or ends in the water is not a crossing
  const runCache = new WeakMap();
  const sigOf = (ln) => { let n = ln.points.length; for (const p of ln.points) n = (n * 1.0000117 + p[0] * 3.1 + p[1] * 7.7) % 1e9; return n; };
  const wetRuns = (w, ln, pts, cum) => {
    const ver = (app() && app()._miniVersion) || 0, sig = sigOf(ln), had = runCache.get(ln); if (had && had.w === w && had.sig === sig && had.ver === ver) return had.out;
    const L = cum[cum.length - 1], out = [], sh = W && W.shoreOf ? W.shoreOf(w) : null; const wet = (x, y) => (sh ? sh.wet(x, y) : Links.wet(w, x, y));
    const maybe = (x, y) => { const cx = Math.floor(x), cy = Math.floor(y); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X0 = cx + i, Y0 = cy + j; if (X0 < 0 || Y0 < 0 || X0 >= w.W || Y0 >= w.H) continue; const k = Y0 * w.W + X0; if (W && W.wetAny ? W.wetAny(w, k) : w.elev[k] <= 0 || w.terrain[k] === MA.T.lake) return true; } return false; };
    let from = -1, was = false, lastCell = -1, near = false; const N = Math.max(2, Math.ceil(L / 0.08)); let seg = 1;
    const spot = (s) => { while (seg < cum.length - 1 && cum[seg] < s) seg++; while (seg > 1 && cum[seg - 1] > s) seg--; const k = (s - cum[seg - 1]) / ((cum[seg] - cum[seg - 1]) || 1), a = pts[seg - 1], b = pts[seg]; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; };
    const edge = (dry, wetS) => { for (let k = 0; k < 7; k++) { const m = (dry + wetS) / 2, p = spot(m); if (wet(p[0], p[1])) wetS = m; else dry = m; } return (dry + wetS) / 2; };
    for (let i = 0; i <= N; i++) { const s = L * i / N, p = spot(s); const c = Math.floor(p[1]) * w.W + Math.floor(p[0]); if (c !== lastCell) { lastCell = c; near = maybe(p[0], p[1]); } const on = near && wet(p[0], p[1]);
      if (on && !was) from = i ? edge(L * (i - 1) / N, s) : -1; if (!on && was && from >= 0) out.push([from, edge(s, L * (i - 1) / N)]); was = on; }
    runCache.set(ln, { w, sig, ver, out }); return out;
  };
  let cache = null;
  const all = X.all = (w) => {
    const ver = (app() && app()._miniVersion) || 0, rivers = WX.allCrossings(w); if (cache && cache.w === w && cache.src === rivers && cache.ver === ver) return cache.out; const wide = [];
    const byRoad = new Map(); for (const c of rivers) if (!(MA.Water.underAt && MA.Water.underAt(w, c.river, c.x, c.y))) /* over a tunnel there is no water to cross */ (byRoad.get(c.road) || byRoad.set(c.road, []).get(c.road)).push(c); const out = [];
    for (const ln of w.lines) { if (!isRoad(ln) || !ln.points || ln.points.length < 2) continue; const pts = D.smoothPts(ln.points), cum = cumLen(pts), L = cum[cum.length - 1]; const spans = [];
      for (const c of byRoad.get(ln) || []) { const rw = WX.riverW(c.river, c.t), rp = Links.curve(c.river); const i = U.clamp(Math.round(c.t * (rp.length - 1)), 1, rp.length - 1); const ra = Math.atan2(rp[i][1] - rp[i - 1][1], rp[i][0] - rp[i - 1][0]); const s = nearestOn(pts, cum, c.x, c.y).s, half = rw / 2 / Math.max(0.35, Math.abs(Math.sin(c.angle - ra))); spans.push({ s0: s - half, s1: s + half, s, river: c.river, t: c.t, riverW: rw }); }
      for (const [a, b] of wetRuns(w, ln, pts, cum)) spans.push({ s0: a, s1: b, s: (a + b) / 2, river: null, still: b - a });
      spans.sort((a, b) => a.s0 - b.s0); const one = []; for (const q of spans) { const p = one[one.length - 1]; if (p && q.s0 < p.s1 + 0.02 && !(p.river && q.river && p.river !== q.river)) { p.s1 = Math.max(p.s1, q.s1); p.s = (p.s0 + p.s1) / 2; p.still = (p.still || 0) + (q.still || 0); /* a lake or sea with a river in it */ if (!p.river) { p.river = q.river; p.t = q.t; } } else one.push(Object.assign({}, q)); }
      for (const q of one) { const p = at(pts, cum, U.clamp(q.s, 0, L)); if ((q.s < 0.35 || q.s > L - 0.35) && w.settlements.some((t) => Math.hypot(t.x - p[0], t.y - p[1]) < 0.6)) continue; /* both simply end in the same town */
        (q.s1 - q.s0 > SB.MAX ? wide : out).push({ road: ln, river: q.river, t: q.t, over: q.river ? q.river.id : 'water', x: p[0], y: p[1], angle: p[2], s: q.s, len: q.s1 - q.s0, still: q.still || 0, riverW: q.riverW || q.s1 - q.s0, pts, cum }); } }
    cache = { w, src: rivers, ver, out, wide }; return out;
  };
  X.wide = (w) => { all(w); return cache.wide; }; // water too wide for any bridge
  const isLong = (c) => c.len > BRIDGE_MAX, reach = (c) => (isLong(c) ? 1.5 : Math.max(0.6, c.len * 0.6)); // a long one has other crossings close by: only what stands in its middle is its own
  // the bridge or ford already on a crossing, if there is one
  const markerOn = X.markerOn = (w, c) => { let best = null, bd = 1e9; for (const m of w.markers) { if (!isX(m) || (m.on && m.on !== c.road.id)) continue; const d = Math.hypot(m.x - c.x, m.y - c.y); if (d < (m.on ? reach(c) : Math.max(0.6, Math.min(3, c.riverW * 1.2))) && d < bd) { bd = d; best = m; } } return best; };
  X.open = (w) => all(w).filter((c) => !markerOn(w, c));
  WX.crossings = X.open;
  const nameWater = (w, c) => { if (c.river) return c.river.name || (Links.styleKey(c.river) === 'stream' ? 'a stream' : 'a river'); try { const id = W.shoreOf(w).body(c.x, c.y), b = id && w.water && w.water.bodies && w.water.bodies[id]; if (b) return b.name || 'a ' + (b.type || 'lake'); } catch (e) { /* no bodies on this map */ } return 'water'; };
  const title = (w, c) => `${c.road.name || styleOf(c.road).name} crosses ${nameWater(w, c)}`;

  // ---------------------------------------------------------------- putting a bridge or ford on its crossing
  const sizeFor = (c, type, style) => { const rw = Links.widthOf(c.road), sus = type !== 'ford' && SB.is(style); return sus ? [+(c.len + Math.max(0.5, rw * 1.4, c.len * 0.14)).toFixed(2), +Math.max(0.36, rw * 1.25).toFixed(2)] : type === 'ford' ? [+(c.len + rw * 1.2).toFixed(2), +Math.max(0.36, rw * 1.1).toFixed(2)] : [+(c.len + Math.max(0.36, rw * 1.2)).toFixed(2), +Math.max(0.36, rw * 1.25).toFixed(2)]; };
  const kept = (m, i, v) => !!m.fit && Math.abs(v - m.fit[i]) > 0.004;
  const seat = X.seat = (m, c, fresh) => {
    const [L, B] = sizeFor(c, m.type, m.style), turned = !fresh && turnGap(m.angle || 0, c.angle) > 0.02 && (m.turned || kept(m, 0, m.angle || 0)), long = !fresh && kept(m, 1, m.length), wide = !fresh && kept(m, 2, m.width); m.on = c.road.id; m.over = c.over; m.x = c.x; m.y = c.y;
    if (!turned) { m.angle = c.angle; delete m.turned; } if (!long) m.length = L; if (!wide) m.width = B; m.fit = [turned ? 99 : c.angle, long ? -1 : L, wide ? -1 : B]; return m;
  };
  const untie = (m) => { delete m.on; delete m.over; delete m.fit; };
  const plain = (m) => m.tall == null && !m.notes && !m.lore && !m.secrets && !m.barred && !m.toll && !m.draw && /^(Bridge|Ford)$/.test(m.name || 'Bridge');
  const gone = new WeakSet(); // not drawn while something is being dragged and their road is off the water
  // every bridge and ford goes back on its crossing. live = in the middle of a drag, so nothing is taken away yet
  X.settle = (w, live, skip) => {
    const list = all(w), used = new Set(), lost = []; const M = w.markers.filter((m) => isX(m) && !(skip && skip.has(m)));
    for (const m of M) if (!m.on) { const c = list.filter((q) => { if (isLong(q) && !(m.type === 'bridge' && SB.fits(m.style, q.len))) return false; const d = Math.hypot(q.x - m.x, q.y - m.y); return m.linkOf && !m.linkEdited ? d < reach(q) && (q.road.id === m.linkOf || (q.river && q.river.id === m.linkOf)) : d < 0.15 && turnGap(q.angle, m.angle || 0) < 0.35; }).sort((a, b) => Math.hypot(a.x - m.x, a.y - m.y) - Math.hypot(b.x - m.x, b.y - m.y))[0]; if (!c) continue; m.on = c.road.id; m.over = c.over; if (!m.linkOf || m.linkEdited) m.fit = [m.angle || 0].concat(sizeFor(c, m.type, m.style)); }
    const pairs = []; for (const m of M) if (m.on) for (const c of list) if (c.road.id === m.on) pairs.push([Math.hypot(c.x - m.x, c.y - m.y) + (c.over === m.over ? 0 : 1000), m, c]); pairs.sort((a, b) => a[0] - b[0]); const done = new Set();
    for (const [d, m, c] of pairs) { if (done.has(m) || used.has(c) || (d >= 1000 && d - 1000 > 1.5)) continue; const short = m.type === 'bridge' ? !SB.fits(m.style || 'stone', c.len) : isLong(c); if (short && isLong(c) && d % 1000 > c.len / 2 + 1) continue; done.add(m); used.add(c); gone.delete(m); if (short && !live) { m.type = 'bridge'; m.style = typeFor(c.road, c.len); if (m.name === 'Ford') m.name = 'Bridge'; } /* the water grew too wide for it */ seat(m, c); }
    for (const m of M) { if (!m.on || done.has(m)) continue; if (live) { gone.add(m); continue; } gone.delete(m); if (plain(m)) lost.push(m); else untie(m); }
    if (lost.length) w.markers = w.markers.filter((m) => !lost.includes(m)); return lost;
  };
  const typeFor = (road, len) => (len > BRIDGE_MAX ? SB.pick(styleOf(road).rank, len) : styleOf(road).rank >= 5 ? 'stone' : 'wood');
  // decide what stands on a crossing: 'stone' | 'wood' | 'rope' | a kind of SB.KINDS | 'ford' | '' for nothing
  X.set = (w, c, how) => {
    let m = markerOn(w, c); const never = c.road.noCross = (c.road.noCross || []).filter((k) => k !== c.over); if (!how) { if (m) { w.markers = w.markers.filter((q) => q !== m); never.push(c.over); } } else {
      if (!m) { m = { id: U.uid('mk'), notes: '', color: '#8b1a1a', hidden: false, name: '' }; w.markers.push(m); } const ford = how === 'ford', other = m.type !== (ford ? 'ford' : 'bridge'); m.type = ford ? 'ford' : 'bridge'; m.style = ford ? 'stones' : how; if (!m.name || /^(Bridge|Ford)$/.test(m.name)) m.name = ford ? 'Ford' : 'Bridge'; if (m.linkOf) m.linkEdited = true; seat(m, c, other); }
    if (!never.length) delete c.road.noCross; return how ? m : null;
  };
  const howOf = (m) => (!m ? '' : m.type === 'ford' ? 'ford' : m.style || 'stone');
  // where a hand-placed one belongs: the nearest crossing in reach, or lined up with a road it lies on
  const place = (w, m, r) => {
    const c = all(w).filter((q) => { const o = markerOn(w, q); return !o || o === m; }).map((q) => { const d = Math.hypot(q.x - m.x, q.y - m.y); if (!isLong(q)) return [d, q]; const n = nearestOn(q.pts, q.cum, m.x, m.y); return [Math.abs(n.s - q.s) < q.len / 2 ? Math.min(d, n.d + 0.3) : d, q]; }).filter((q) => q[0] < r).sort((a, b) => a[0] - b[0])[0]; if (c) { seat(m, c[1]); return c[1]; }
    const turned = m.turned || (m.fit && kept(m, 0, m.angle || 0)); untie(m); if (turned) return null; let best = null; for (const ln of w.lines) { if (!isRoad(ln) || ln.points.length < 2) continue; const p = D.smoothPts(ln.points), cu = cumLen(p), q = nearestOn(p, cu, m.x, m.y); if (q.d < Math.max(0.35, Links.widthOf(ln)) && (!best || q.d < best.d)) best = { d: q.d, a: at(p, cu, q.s)[2] }; } if (best) m.angle = best.a; return null;
  };
  wrap(WX, 'init', function (base, m, ed) { base(m, ed); if (!isX(m)) return m; const z = ed && ed.view ? ed.view.cam.z : 10; const c = place(ed.world, m, Math.max(3, 40 / z)); if (c && (m.type === 'bridge' || isLong(c))) { m.type = 'bridge'; m.style = typeFor(c.road, c.len); if (m.name === 'Ford') m.name = 'Bridge'; } if (c) seat(m, c, true); return m; });
  wrap(Links, 'extras', function (base, w, ln) { X.settle(w, true); const r = base(w, ln); for (const l of w.lines) if (l.noCross) { const off = w.markers.filter((m) => m.linkOf && !m.linkEdited && !m.on && isX(m) && all(w).some((c) => c.road === l && l.noCross.includes(c.over) && Math.hypot(c.x - m.x, c.y - m.y) < 0.3)); if (off.length) w.markers = w.markers.filter((m) => !off.includes(m)); } X.settle(w, true); return r; });

  // ---------------------------------------------------------------- drawing
  const wetAt = (w, x, y) => (W ? W.shoreOf(w).wet(x, y) || !!W.riverAt(w, x, y) : Links.wet(w, x, y));
  const geoms = new WeakMap();
  // the line a bridge or ford follows: the road's own curve, or straight when it stands alone or was turned by hand
  const shape = (w, m, z) => {
    const c = m.on ? all(w).find((q) => q.road.id === m.on && Math.hypot(q.x - m.x, q.y - m.y) < 0.05) : null, curved = c && turnGap(c.angle, m.angle || 0) < 0.02; const L = Math.max(m.length || 1, 7 / z), key = [m.x, m.y, m.angle, L, m.width, m.on, curved, c && c.len, (app() && app()._miniVersion) || 0, Math.round(Math.log2(z) * 4)].join(); const had = geoms.get(m); if (had && had.key === key) return had;
    let pts; if (curved) pts = slice(c.pts, c.cum, Math.max(0, c.s - L / 2), Math.min(c.cum[c.cum.length - 1], c.s + L / 2)); else { const a = m.angle || 0, dx = Math.cos(a) * L / 2, dy = Math.sin(a) * L / 2; pts = [[m.x - dx, m.y - dy], [m.x + dx, m.y + dy]]; }
    pts = resample(pts, Math.max(L / 40, 0.01)).map((p) => [p[0], p[1]]); const g = { key, c, curved, pts, wet: new Map() }; geoms.set(m, g); return g;
  };
  X.lineOf = (w, m) => shape(w, m, 1e3).pts; X.shapeOf = (w, m) => shape(w, m, 1e3); const BH = MA.BridgeHeight;
  const wetSide = (w, g, o) => { const k = Math.round(o * 1000); let v = g.wet.get(k); if (!v) { const line = o ? offset(g.pts, o) : g.pts; v = { line, on: line.map((p) => wetAt(w, p[0], p[1])) }; g.wet.set(k, v); } return v; };
  const wetStroke = (ctx, side, col, lw) => { let run = []; const put = () => { if (run.length > 1) stroke(ctx, run, col, lw); run = []; }; side.line.forEach((p, i) => (side.on[i] ? run.push(p) : put())); put(); };
  const mix = (a, b, t) => { const p = U.hexToRgb(a), q = U.hexToRgb(b); return `rgb(${[0, 1, 2].map((i) => Math.round(p[i] + (q[i] - p[i]) * t)).join()})`; };
  const INK = '#2a1d10', PAVED = new Set(['royal', 'cobbled', 'gravel']);
  // o: { pts, w: road width, e: edge line, style, paved, tint, px: size of one pixel }. shade draws the shadow the sides throw on the water
  X.drawBridge = (ctx, o, shade) => {
    if (SB.is(o.style)) return SB.draw(ctx, o, shade);
    const { pts, w, style, px } = o, e = Math.max(0.8 * px, w * 0.06), stone = style === 'stone', rope = style === 'rope', t = Math.max((stone ? 0.19 : 0.12) * w, 1.5 * px), side = w / 2 + t * 0.3; ctx.save(); ctx.lineJoin = 'round';
    if (shade) shade(side + t / 2 + e, Math.max(w * (rope ? 0.14 : 0.26), 2 * px));
    if (rope) { stroke(ctx, pts, 'rgba(60,38,16,0.9)', w * 0.78, [Math.max(px, w * 0.13), Math.max(0.6 * px, w * 0.07)]); stroke(ctx, pts, o.tint || '#b08a5a', w * 0.7, [Math.max(0.9 * px, w * 0.12), Math.max(0.7 * px, w * 0.08)]); }
    else if (!stone) { stroke(ctx, pts, INK, w + e * 2); stroke(ctx, pts, o.tint || '#96724a', w); if (w > 4 * px) stroke(ctx, pts, 'rgba(40,22,8,0.5)', w * 0.96, [Math.max(0.7 * px, w * 0.05), w * 0.2]); }
    else if (!o.paved) { stroke(ctx, pts, INK, w + e * 2); stroke(ctx, pts, '#b3aa98', w); if (w > 5 * px) stroke(ctx, pts, 'rgba(60,45,25,0.3)', w * 0.9, [w * 0.05, w * 0.3]); }
    const wall = stone ? o.tint || '#dedace' : rope ? '#c9a873' : '#6e4d2c';
    for (const s of [-1, 1]) { const rail = offset(pts, s * (rope ? w * 0.42 : side)); if (rope) { stroke(ctx, rail, INK, Math.max(1.4 * px, w * 0.07)); stroke(ctx, rail, wall, Math.max(0.7 * px, w * 0.035)); } else { stroke(ctx, rail, INK, t + e * 1.6); stroke(ctx, rail, wall, t); if (stone && t > 2.4 * px) stroke(ctx, rail, 'rgba(70,60,45,0.45)', t, [Math.max(0.5 * px, t * 0.1), t * 1.5]); }
      if (w > 5 * px) for (const p of [rail[0], rail[rail.length - 1]]) { ctx.beginPath(); ctx.arc(p[0], p[1], Math.max(t * (rope ? 0.6 : 0.78), 1.2 * px), 0, 7); ctx.fillStyle = rope ? '#6e4d2c' : wall; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = e * 0.8; ctx.stroke(); } }
    ctx.restore();
  };
  // o also has: water (colour of the shallows), fill (the road's colour), kind of road, wet(i) for each point of pts, bare = no stones
  X.drawFord = (ctx, o, seed) => {
    const { pts, w, px } = o, cum = cumLen(pts), L = cum[cum.length - 1], n = pts.length; const inWater = (s) => { const i = U.clamp(Math.round(s / L * (n - 1)), 0, n - 1); return o.wet(i); }; ctx.save(); ctx.lineJoin = 'round';
    // the water runs over the road: solid in the middle, thinning out over the road's ends
    let a = -1, b = -1; for (let i = 0; i < n; i++) if (o.wet(i)) { if (a < 0) a = i; b = i; } if (a < 0) { a = Math.floor(n * 0.25); b = Math.ceil(n * 0.75); } const s0 = cum[a], s1 = cum[b], soft = Math.min(w * 0.5, L * 0.2); const base = ctx.globalAlpha, k = 7;
    if (o.under) o.under(ctx, w * 1.3); for (let i = k; i >= 0; i--) { const g = soft * i / k; ctx.globalAlpha = base * (i ? 0.2 : 0.94); stroke(ctx, slice(pts, cum, Math.max(0, s0 - g), Math.min(L, s1 + g)), o.water, w * (i ? 1.02 : 1.24)); } ctx.globalAlpha = base;
    const R = U.rng((seed || 1) >>> 0), trail = o.kind === 'path' || o.kind === 'track', from = Math.max(0, s0 - soft), to = Math.min(L, s1 + soft);
    const pebble = (s, off, r, dim) => { const p = at(pts, cum, s), c = Math.cos(p[2]), q = Math.sin(p[2]), x = p[0] - q * off, y = p[1] + c * off; const tone = 0.16 * (R() - 0.5); ctx.fillStyle = mix(U.shade(o.fill, tone), o.waterHex, dim); ctx.beginPath(); ctx.ellipse(x, y, r * (0.95 + R() * 0.25), r * (0.75 + R() * 0.2), p[2] + (R() - 0.5) * 0.7, 0, 7); ctx.fill(); if (r > 1.6 * px) { ctx.strokeStyle = 'rgba(38,40,42,0.42)'; ctx.lineWidth = Math.max(0.4 * px, r * 0.13); ctx.stroke(); } };
    if (o.bare) { for (const v of [-0.28, 0.05, 0.33]) stroke(ctx, offset(slice(pts, cum, s0, s1), v * w), 'rgba(255,255,255,0.4)', Math.max(0.7 * px, w * 0.04), [w * 0.3, w * 0.22]); }
    else if (trail) { const gap = Math.max(w * 0.75, 3 * px); for (let s = s0 + gap * 0.3; s < s1; s += gap) pebble(s, (R() - 0.5) * w * 0.3, Math.max(w * 0.27, 1.1 * px), 0.08); }
    else { const rows = Math.max(3, Math.min(7, Math.round(w / (2.2 * px)))), d = w * 1.06 / rows; let j = 0; for (let s = from; s <= to; s += d * 0.92, j++) { const wet = s >= s0 && s <= s1 && inWater(s), deep = wet ? U.clamp(Math.min(s - s0, s1 - s) / Math.max(0.01, (s1 - s0) / 2), 0, 1) : 0, out = wet ? 1 : 1 - Math.max(s0 - s, s - s1) / (soft || 1);
      for (let q = -1; q <= rows; q++) { const off = (q + 0.5 - rows / 2 + (j % 2 ? 0.25 : -0.25)) * d, edge = Math.abs(off) > w / 2; if (edge && (!wet || R() < 0.45)) continue; if (!wet && R() > out) continue; pebble(s, off, d * (edge ? 0.32 : 0.46), 0.12 + deep * 0.26 + (edge ? 0.2 : 0)); } } }
    ctx.restore();
  };
  wrap(WX, 'drawMarker', function (base, ctx, m, th, z, ed, exporting) {
    if (!isX(m) || !ed || !ed.world) return base(ctx, m, th, z, ed, exporting); if (gone.has(m)) return true;
    const w = ed.world, sel = ed.sel && ed.sel.id === m.id && !exporting, px = 1 / z; let g; try { g = shape(w, m, z); } catch (e) { console.error(e); return base(ctx, m, th, z, ed, exporting); } if (g.pts.length < 2) return true;
    const road = g.c && g.c.road, P = road ? (styled(road) ? paint(road, z) : plainPaint(road, z, th)) : null, auto = g.c ? sizeFor(g.c, m.type)[1] : 1; const wide = P ? P.w * U.clamp((m.width || auto) / auto, 0.4, 6) : Math.max((m.width || 0.42) / 1.25, 4 * px); const tint = m.color && m.color !== '#8b1a1a' ? m.color : null;
    ctx.save(); if (m.hidden) ctx.globalAlpha *= 0.55;
    const o = m.type === 'bridge' && { pts: g.pts, w: wide, style: m.style || 'stone', paved: !!P && PAVED.has(P.key), tint, px };
    if (o) BH.draw(ctx, o, BH.look(w, m), 1 / BH.FT, (line, lw) => { const k = 'fall' + Math.round(line[0][0] * 500) + ',' + Math.round(line[0][1] * 500); let v = g.wet.get(k); if (!v) g.wet.set(k, v = { line, on: line.map((p) => wetAt(w, p[0], p[1])) }); wetStroke(ctx, v, 'rgba(14,44,74,0.34)', lw); }, (x, y) => wetAt(w, x, y));
    if (o) X.drawBridge(ctx, o, (off, lw) => { for (const s of [-1, 1]) wetStroke(ctx, wetSide(w, g, s * (off + lw / 2)), 'rgba(16,52,88,0.62)', lw); });
    else { const c = g.c, mid = wetSide(w, g, 0), wh = c && c.river && c.river.color ? c.river.color : th.shallow, SE = MA.Seasons, flood = SE && SE.flooded(w, m), wc = flood ? th.river : c && c.river && MA.Water && MA.Water.toneAt ? wetHex(w, c.river, m, wh, th) : wh; X.drawFord(ctx, { pts: g.pts, w: wide, px, kind: P ? P.key : 'cobbled', bare: flood || m.style === 'shallows', fill: tint || (P && PAVED.has(P.key) ? P.fill : '#a39a86'), water: wc, waterHex: wc, wet: (i) => mid.on[i] }, Math.round(m.x * 991 + m.y * 7919)); if (flood && z > 3) { const r = 8 * px; ctx.beginPath(); ctx.arc(m.x, m.y, r, 0, 7); ctx.fillStyle = 'rgba(248,238,212,0.94)'; ctx.fill(); ctx.strokeStyle = '#1f4f7a'; ctx.lineWidth = 1.4 * px; ctx.stroke(); MA.icon.draw(ctx, 'big-wave', m.x, m.y, r * 1.4, '#1f4f7a'); } }
    if (sel) { const o = wide / 2 + Math.max(wide * 0.25, 2 * px) + 3 * px, a = offset(g.pts, o), b = offset(g.pts, -o).reverse(); stroke(ctx, a.concat(b, [a[0]]), '#d4a017', 2 * px, [5 * px, 3 * px]); }
    ctx.restore(); if ((z > 6 || sel) && m.name && !['Bridge', 'Ford'].includes(m.name)) D.text(ctx, m.name, m.x, m.y + Math.max(wide, 4 * px) + 8 * px, { turn: m, size: 11 * px, font: 'IM Fell English', italic: true, color: th.ink, halo: th.labelHalo }); return true;
  });

  // ---------------------------------------------------------------- choosing: a sign on every crossing nobody has decided
  const showing = (ed) => ed.kind === 'world' && ed.tool === 'select' && ed.layers.roads && ed.layers.rivers;
  const canSee = (ed, c) => ed.lineVisible(c.road) && ed.layerShown('line', c.road) && (!c.river || (ed.lineVisible(c.river) && ed.layerShown('line', c.river)));
  const mine = (ed, c) => ed.sel && ed.sel.type === 'line' && (ed.sel.id === c.road.id || (c.river && ed.sel.id === c.river.id));
  const shown = (ed) => { const z = ed.view.cam.z; return showing(ed) ? X.open(ed.world).filter((c) => (z >= 4 || mine(ed, c)) && canSee(ed, c)) : []; };
  WX.overlay = (ctx, ed, z) => { const list = shown(ed); if (!list.length) return; ctx.save(); for (const c of list) { const r = (mine(ed, c) ? 11 : 8.5) / z; ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, 7); ctx.fillStyle = 'rgba(248,238,212,0.94)'; ctx.fill(); ctx.strokeStyle = '#8b1a1a'; ctx.lineWidth = 1.6 / z; ctx.setLineDash([3 / z, 2 / z]); ctx.stroke(); ctx.setLineDash([]); MA.icon.draw(ctx, 'stone-bridge', c.x, c.y, r * 1.35, '#5a2a18'); } ctx.restore(); };
  const near = (ed, wx, wy) => { const z = ed.view.cam.z; return shown(ed).map((c) => [Math.hypot(c.x - wx, c.y - wy), c]).filter(([d]) => d < 12 / z).sort((a, b) => a[0] - b[0]).map((q) => q[1])[0]; };
  const choose = (ed, c, how) => { ed.checkpoint(); const m = X.set(ed.world, c, how); ed.app.changed(); if (m) ed.select({ type: 'marker', id: m.id }); else UI.refreshPanel(); if (m) MA.dom.toast(`${m.type === 'ford' ? 'Ford' : 'Bridge'} added. It stays on the crossing if the road or the water moves. Change its style on the right.`); };
  const choices = (ed, c) => (isLong(c) ? [] : [{ label: 'Add a bridge', icon: 'stone-bridge', action: () => choose(ed, c, typeFor(c.road, c.len)) }]).concat(c.len > 0.8 ? [{ label: 'Add a suspension bridge', icon: 'stone-bridge', action: () => choose(ed, c, SB.pick(styleOf(c.road).rank, c.len)) }] : []).concat(c.len <= FORD_MAX ? [{ label: 'Add a ford', icon: 'boot-prints', action: () => choose(ed, c, 'ford') }] : []);
  // the choice opens on a click, never on a drag, so a point of the road on the same spot can still be moved
  wrap(WX, 'crossingClick', function (base, ed, wx, wy, sx, sy) { return near(ed, wx, wy) ? false : base(ed, wx, wy, sx, sy); });
  wrap(WE, 'pointerDown', function (base, e, wx, wy, sx, sy) {
    this._xc = null; if (showing(this) && !e.shiftKey && !e.ctrlKey && !e.metaKey) { const hit = this.hitTest(wx, wy); if (!hit || hit.type === 'line') { const c = near(this, wx, wy); if (c) this._xc = { c }; } else if (hit.type === 'marker' && isX(this.getSel(hit)) && !(this.sel && this.sel.id === hit.id)) this._xc = { hit }; } return base(e, wx, wy, sx, sy); });
  const dragged = (d) => (!d ? [] : d.kind === 'move' && d.type === 'marker' ? [d.obj] : d.items ? d.items.map((q) => q.o) : []).filter((o) => o && isX(o));
  wrap(WE, 'pointerMove', function (base, ...a) { const r = base(...a), d = this.drag; if (d && this.moved && d.kind !== 'pan' && this.world.markers.some(isX) && (d.cp || d.rp || d.kind === 'gizmo' || d.kind === 'multimove')) { try { X.settle(this.world, true, new Set(dragged(d))); } catch (e) { console.error(e); } } return r; });
  wrap(WE, 'pointerUp', function (base, e, wx, wy) {
    const d = this.drag, xc = this._xc; this._xc = null; const M = this.moved && d && (d.cp || d.kind !== 'move') ? dragged(d) : []; const together = d && d.items && d.items.some((q) => q.o.points);
    for (const m of M) if (e.altKey) untie(m); else if (!together) place(this.world, m, Math.max(0.9, 24 / this.view.cam.z));
    const r = base(e, wx, wy); if (xc && !this.moved && this.downAt) { if (xc.hit) { if (!this.sel || this.sel.id !== xc.hit.id) this.select(xc.hit); } else WX.menu(this.downAt[0], this.downAt[1], title(this.world, xc.c).toUpperCase(), choices(this, xc.c)); } return r; });
  wrap(WE, 'deleteSel', function (base) { const o = this.sel && this.sel.type === 'marker' && this.getSel(); const r = base(); if (o && isX(o) && o.on && o.linkOf && !this.world.markers.includes(o)) { const ln = Links.lineById(this.world, o.on); if (ln) ln.noCross = [...new Set((ln.noCross || []).concat(o.over))]; } return r; });
  // js/app.js loads after this file, so wait for the page
  document.addEventListener('DOMContentLoaded', () => { if (!MA.app) return; wrap(MA.app, 'changed', function (base, ...a) { const r = base(...a), ed = this.worldEd; if (ed && ed.world && !ed.drag && this.mode === 'world') { try { const lost = X.settle(ed.world); X.syncTowns(ed.world); if (lost.length) { if (ed.sel && lost.some((m) => m.id === ed.sel.id)) ed.select(null); MA.dom.toast(`${lost.length > 1 ? lost.length + ' bridges or fords were' : 'A ' + lost[0].type + ' was'} taken away, because the road no longer crosses water there. Undo brings ${lost.length > 1 ? 'them' : 'it'} back.`); } } catch (e) { console.error(e); } } return r; }); });
  if (MA.Menu) {
    const add = (ed, items, wx, wy) => { const z = ed.view.cam.z, c = X.open(ed.world).find((q) => canSee(ed, q) && Math.hypot(q.x - wx, q.y - wy) < Math.max(14 / z, Math.min(4, q.len * 0.6))); if (c) items.splice(1, 0, ...choices(ed, c)); return items; };
    wrap(MA.Menu, 'objectItems', function (base, ed, type, o, locked) { const items = base(ed, type, o, locked); if (ed.kind !== 'world' || locked) return items; if (type === 'line' && ed.cursor) return add(ed, items, ed.cursor[0], ed.cursor[1]);
      if (type === 'marker' && isX(o)) { const c = all(ed.world).find((q) => markerOn(ed.world, q) === o); if (c && (o.type === 'ford' || c.len <= FORD_MAX)) items.splice(1, 0, { label: o.type === 'ford' ? 'Change to a bridge' : 'Change to a ford', icon: o.type === 'ford' ? 'stone-bridge' : 'boot-prints', action: () => choose(ed, c, o.type === 'ford' ? typeFor(c.road, c.len) : 'ford') }); } return items; });
  }
  // ---------------------------------------------------------------- town plans
  // what stands on the map also stands on the plan: a ford there is a ford here, in the same style. One changed on the plan is left as it is
  const TE = MA.TownEditor && MA.TownEditor.prototype, TR = MA.ThroughRoads, TD = MA.TownDraw || MA.townDraw; const groupOf = (l) => (MA.TOWN_LINES[l.kind] || {}).group;
  const pathOf = (l) => (G.curvePts ? G.curvePts(l.points, l.closed) : l.points);
  // streets over water that is a shape on the plan: a lake, a pond or a painted river
  const overShapes = (town) => { const out = []; const P = (town.polys || []).filter((p) => p.kind === 'water' && !p.bog); if (!P.length) return out; const inside = (p, x, y) => G.pointInPoly(x, y, p.points) && !(W && W.holesOf && W.holesOf(p).some((q) => G.pointInPoly(x, y, q)));
    for (const l of town.lines || []) { if (groupOf(l) !== 'roads' || l.points.length < 2) continue; const pts = resample(pathOf(l), 3), cum = cumLen(pts); let from = -1, sh = null; pts.forEach((q, i) => { const p = P.find((v) => inside(v, q[0], q[1])); if (p) { if (from < 0) { from = i; sh = p; } return; } if (from > 0) { const L = cum[i] - cum[from - 1], m = at(pts, cum, (cum[i] + cum[from - 1]) / 2); if (L > 4 && L < SB.LONG.most) out.push({ x: m[0], y: m[1], angle: m[2], riverW: L, roadW: l.width || 10, road: l, river: { name: sh.name || 'the water', kind: 'water', width: L, fromWorld: sh.fromWorld } }); } from = -1; }); } return out; };
  const planCrossings = (town) => TE.townCrossings.call({ town }).concat(overShapes(town).filter((c) => !(town.objects || []).some((o) => isX(o) && Math.hypot(o.x - c.x, o.y - c.y) < c.riverW * 0.6 + 8)));
  // A suspension bridge that only partly lies on a plan (its far bank is off the edge) stands there as that part, and is drawn as the whole bridge.
  // o.cutOf holds where the app put it, so that one moved by hand is left alone
  const partial = (w, stl, town, F) => {
    let n = 0; const print = (o) => [o.x, o.y, o.h, o.rot].join(), live = new Set();
    for (const m of w.markers) { if (m.type !== 'bridge' || !m.on) continue; const R = (m.length || 1) / 2; if (Math.abs(m.x - stl.x) > F.rx + R || Math.abs(m.y - stl.y) > F.ry + R) continue; const road = (town.lines || []).find((l) => l.fromWorld === m.on), o = town.objects.find((q) => q.fromCross === m.id); if (!road || (o && !o.cutOf)) continue;
      const Q = X.lineOf(w, m).map((p) => F.toTown(p[0], p[1])), P = Q.filter((p) => (SB.is(m.style) ? Math.hypot((p[0] - F.W / 2) / (F.W / 2), (p[1] - F.H / 2) / (F.H / 2)) < 0.97 : p[0] >= 0 && p[1] >= 0 && p[0] <= F.W && p[1] <= F.H)); if (P.length < 2 || (!SB.is(m.style) && P.length === Q.length)) continue; /* an ordinary bridge only when its far bank is off the plan */ const cu = cumLen(P), L = cu[cu.length - 1]; if (L < 60) continue; live.add(m.id); if (!o && (town.crossGiven || []).includes(m.id)) continue; if (o && o.cutOf !== print(o)) continue;
      const c = at(P, cu, L / 2), was = o && JSON.stringify([o.x, o.y, o.h, o.rot, o.style]), b = o || MA.Town.newBuilding('bridge', c[0], c[1], null, 0); b.x = Math.round(c[0]); b.y = Math.round(c[1]); b.rot = +(c[2] + Math.PI / 2).toFixed(4); b.h = Math.round(L); b.w = Math.round((road.width || 10) + 4); b.style = m.style; b.fromCross = m.id; b.crossWas = 'bridge:' + m.style; b.cutOf = print(b); n += BH.sync(w, m, b, F);
      if (!o) { if (MA.Lore && MA.Lore.fill) MA.Lore.fill(b); town.objects.push(b); town.crossGiven = [...new Set((town.crossGiven || []).concat(m.id))]; } if (was !== JSON.stringify([b.x, b.y, b.h, b.rot, b.style])) n++; }
    const left = town.objects.filter((o) => o.cutOf && !live.has(o.fromCross) && o.cutOf === print(o)); if (left.length) { town.objects = town.objects.filter((o) => !left.includes(o)); town.crossGiven = (town.crossGiven || []).filter((id) => !left.some((o) => o.fromCross === id)); n += left.length; } return n; };
  X.syncTown = (w, stl, town) => {
    if (!town || !TE) return 0; let n = 0; const F = TR.frame(w, stl, town), reachX = F.rx * 0.95, reachY = F.ry * 0.95; let open = null;
    for (const m of w.markers) { if (!isX(m) || !m.on || Math.abs(m.x - stl.x) > reachX || Math.abs(m.y - stl.y) > reachY) continue; const [x, y] = F.toTown(m.x, m.y); if (Math.hypot((x - F.W / 2) / (F.W / 2), (y - F.H / 2) / (F.H / 2)) > 0.92) continue;
      const road = (town.lines || []).find((l) => l.fromWorld === m.on); if (!road) continue; const how = m.type + ':' + (m.style || ''), tol = SB.is(m.style) ? U.clamp((m.length || 1) * F.k * 0.6, 30, 160) : Math.max(30, (m.length || 1) * F.k * 0.6); let o = (town.objects || []).filter((q) => isX(q) && Math.hypot(q.x - x, q.y - y) < tol).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
      if (!o) { if (!open) open = planCrossings(town); const c = open.filter((q) => q.road === road && Math.hypot(q.x - x, q.y - y) < tol)[0]; if (!c || (town.crossGiven || []).includes(m.id)) continue; /* taken off this plan by hand */ o = MA.Town.newBuilding(m.type, c.x, c.y, null, c.angle + Math.PI / 2); o.h = Math.round(c.riverW + 14); o.w = Math.round(c.roadW + 4); if (MA.Lore && MA.Lore.fill) MA.Lore.fill(o); town.objects.push(o); }
      if (o.fromCross === m.id) n += BH.sync(w, m, o, F); if (o.fromCross === m.id && (o.crossWas !== o.type + ':' + (o.style || '') || o.crossWas === how)) continue; o.type = m.type; o.style = m.style; if (/^(Bridge|Ford|Stone Bridge)$/i.test(o.name || '')) o.name = m.type === 'ford' ? 'Ford' : 'Bridge'; o.fromCross = m.id; o.crossWas = how; BH.sync(w, m, o, F); town.crossGiven = [...new Set((town.crossGiven || []).concat(m.id))]; n++; }
    return n + partial(w, stl, town, F); };
  X.syncTowns = (w) => { let n = 0; for (const s of w.settlements) { const t = s.townId && w.towns && w.towns[s.townId]; if (t && Array.isArray(t.lines)) n += X.syncTown(w, s, t); } return n; };
  if (TE) {
    wrap(TE, 'open', function (base, world, stl, town) { const r = base(world, stl, town); try { if (world && stl && town && X.syncTown(world, stl, town)) this.app.requestRender(); } catch (e) { console.error(e); } return r; });
    wrap(TE, 'townCrossings', function (base) { const list = base(); return this instanceof MA.TownEditor ? list.concat(overShapes(this.town).filter((c) => !(this.town.objects || []).some((o) => isX(o) && Math.hypot(o.x - c.x, o.y - c.y) < c.riverW * 0.6 + 8))) : list; });
  }
  const longOf = X.longOf = (b) => (b.rot || 0) + (b.h >= b.w ? Math.PI / 2 : 0);
  // the line of a bridge on a plan, in feet, always the way longOf points, except where it is drawn from the map's own bridge
  X.planLine = (w, t, b) => {
    const g = onPlan(t, b), rd = g.road, len = Math.max(b.w, b.h), c = Math.cos(g.a) * len / 2, s = Math.sin(g.a) * len / 2, whole = w && b.cutOf && b.cutOf === [b.x, b.y, b.h, b.rot].join() && w.markers.find((m) => m.id === b.fromCross), stl = whole && w.settlements.find((q) => q.townId && w.towns[q.townId] === t);
    if (stl) { const F = TR.frame(w, stl, t); return { pts: X.lineOf(w, whole).map((p) => F.toTown(p[0], p[1])), road: null, wet: g.wet }; }
    const raw = rd ? slice(rd.p, rd.cu, Math.max(0, rd.s - len / 2), Math.min(rd.cu[rd.cu.length - 1], rd.s + len / 2)) : [[b.x - c, b.y - s], [b.x + c, b.y + s]], pts = resample(raw, Math.max(1, len / 30)).map((p) => [p[0], p[1]]), z = pts[pts.length - 1]; if ((z[0] - pts[0][0]) * c + (z[1] - pts[0][1]) * s < 0) pts.reverse(); return { pts, road: rd, wet: g.wet };
  };
  const plans = new WeakMap();
  const onPlan = (t, b) => { // the street a bridge carries, and which side points are over water
    const key = [b.x, b.y, b.rot, b.w, b.h, (app() && app()._miniVersion) || 0].join(); const had = plans.get(b); if (had && had.key === key) return had; const long = b.h >= b.w, a = (b.rot || 0) + (long ? Math.PI / 2 : 0); let road = null, bd = 1e9;
    for (const l of t.lines) { if (groupOf(l) !== 'roads' || l.points.length < 2) continue; const p = pathOf(l), cu = cumLen(p), q = nearestOn(p, cu, b.x, b.y); if (q.d < bd && q.d < l.width * 0.3 && turnGap(at(p, cu, q.s)[2], a) < 0.12) { bd = q.d; road = { l, p, cu, s: q.s }; } }
    const water = t.lines.filter((l) => groupOf(l) === 'water' && l.points.length > 1).map((l) => [pathOf(l), l.width / 2]), shapes = t.polys.filter((p) => p.kind === 'water' && !p.bog); const wet = (x, y) => water.some(([p, r]) => G.distToPolyline(x, y, p) < r) || shapes.some((p) => G.pointInPoly(x, y, p.points)); const r = { key, road, wet, a }; plans.set(b, r); return r; };
  if (TD && TD.building) wrap(TD, 'building', function (base, ctx, b, z, opts) {
    const ed = app() && app().ed, t = ed && ed.kind === 'town' && ed.town;
    if (b.type === 'bridge' && b.cutOf && !SB.is(b.style) && !(t && t.objects.includes(b)) && b.fromCross && app().world && app().world.markers.some((m) => m.id === b.fromCross)) return; /* close up: the map draws it */
    if (b.type === 'bridge' && SB.is(b.style) && !(t && t.objects.includes(b))) { if (b.fromCross && app().world && app().world.markers.some((m) => m.id === b.fromCross)) return; /* close up: the map draws it */ const a = longOf(b), L = Math.max(b.w, b.h) / 2, c = Math.cos(a) * L, s = Math.sin(a) * L; return SB.draw(ctx, { pts: resample([[b.x - c, b.y - s], [b.x + c, b.y + s]], L / 20), w: Math.min(b.w, b.h) * 0.86, style: b.style, tint: b.color, px: 1 / z }); }
    if (!isX(b) || !t || !t.objects.includes(b)) return base(ctx, b, z, opts);
    try { const g = onPlan(t, b), px = 1 / z, len = Math.max(b.w, b.h), wide = Math.min(b.w, b.h), rd = g.road, w = rd ? Math.min(wide, rd.l.width) : wide * 0.86; const c = Math.cos(g.a) * len / 2, s = Math.sin(g.a) * len / 2; const raw = rd && !b.cutOf ? slice(rd.p, rd.cu, Math.max(0, rd.s - len / 2), Math.min(rd.cu[rd.cu.length - 1], rd.s + len / 2)) : [[b.x - c, b.y - s], [b.x + c, b.y + s]]; const whole = b.cutOf && ed.world && ed.world.markers.find((m) => m.id === b.fromCross); let pts = resample(raw, Math.max(1, len / 30)).map((p) => [p[0], p[1]]); if (whole && SB.is(b.style) && b.cutOf === [b.x, b.y, b.h, b.rot].join()) { const F = TR.frame(ed.world, ed.stl, t); pts = X.lineOf(ed.world, whole).map((p) => F.toTown(p[0], p[1])); } if (pts.length < 2) return base(ctx, b, z, opts);
      ctx.save(); if (b.hidden) ctx.globalAlpha *= 0.5; if (b.type === 'ford') { const on = pts.map((p) => g.wet(p[0], p[1])); X.drawFord(ctx, { pts, w, px, kind: rd && rd.l.kind === 'path' ? 'path' : 'cobbled', bare: b.style === 'shallows', fill: b.color || '#aaa08c', water: '#a9cbd3', waterHex: '#a9cbd3', wet: (i) => on[i] }, U.hashStr(b.id)); }
      else { const o = { pts, w, style: b.style === 'stone' || b.style === 'rope' || SB.is(b.style) ? b.style : 'wood', paved: !!rd && rd.l.kind === 'road_main', tint: b.color, px }; BH.draw(ctx, o, BH.plan(ed.world, t, b), 1, (line, lw) => wetStroke(ctx, { line, on: line.map((p) => g.wet(p[0], p[1])) }, 'rgba(14,44,74,0.32)', lw), g.wet); X.drawBridge(ctx, o, (off, lw) => { for (const k of [-1, 1]) { const line = offset(pts, k * (off + lw / 2)); wetStroke(ctx, { line, on: line.map((p) => g.wet(p[0], p[1])) }, 'rgba(16,52,88,0.55)', lw); } }); }
      ctx.restore(); } catch (e) { console.error(e); return base(ctx, b, z, opts); } });

  // the same choice in the side panel of a road or river, one row for each crossing
  const box = (ed, o) => {
    const w = ed.world, list = all(w).filter((c) => c.road === o || c.river === o); if (!list.length) return null; const el = h('div', { class: 'lk lk-water' }, h('div', { class: 'form-h' }, o.kind === 'river' ? 'Where roads cross it' : 'Where it crosses water'));
    for (const c of list.slice(0, 12)) { const m = markerOn(w, c), v = howOf(m); const s = h('select', { 'aria-label': 'What stands at this crossing' }, [['', m ? 'Nothing' : 'Not decided']].concat(SB.options(c.len, v), c.len <= FORD_MAX || v === 'ford' ? [['ford', 'Ford']] : []).map((q) => h('option', { value: q[0], selected: q[0] === v }, q[1]))); s.onchange = () => { ed.checkpoint(); X.set(w, c, s.value); ed.app.changed(); UI.refreshPanel(); };
      const n = o.kind === 'river' ? c.road.name || Links.nameOf(w, c.road) : nameWater(w, c); el.appendChild(h('div', { class: 'lk-x' }, h('b', {}, n[0].toUpperCase() + n.slice(1)), s)); }
    return el; };
  wrap(UI, 'propsPanel', function (base, ed) { const el = base(ed); try { const o = ed && ed.kind === 'world' && ed.sel && ed.sel.type === 'line' && !(ed.multiList && ed.multiList()) ? ed.getSel() : null; if (o && (isRoad(o) || o.kind === 'river')) { const b = box(ed, o); if (b) { const top = el.querySelector('.lk-serve'); if (top) top.after(b); else el.insertBefore(b, el.children[1] || null); } } } catch (e) { console.error(e); } return el; });
})(window.MA);
