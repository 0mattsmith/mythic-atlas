/* D&D Map Builder - sea routes
   Lets the travel network in js/links.js cross open water. Boats come and go at two kinds of place:
     - a river's end that opens into a sea or lake
     - a harbour: a port or other coastal settlement, one with a dock beside it, or any settlement by the water ticked as having one
       (settlement.harbour true or false; left out, the settlement's type and docks decide)
   One search spreads out over the water from all of them at once. Where two of them meet, there is a leg between the two. A journey
   over several legs is then pulled straight, so boats pass a harbour by instead of calling at it.
   Routes someone made on purpose are kept as settlement.seaLinks (ids of the settlements at the other end). They always show on the map.
   Speed is the same as for armies at sea in js/war-sim.js. Rowing boats keep to rivers. Loads before links-ui.js. */
'use strict';
(function (MA) {
  const Links = MA.Links, T = MA.T, { cumLen, at } = Links.poly; const Sea = MA.SeaRoutes = {}; const SAIL = 60, NB = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
  const wetCell = (w, i) => w.elev[i] <= 0 || w.terrain[i] === T.lake;
  // the water nearest to a point, as a cell, or -1
  const waterBy = (w, x, y, r) => { let best = -1, bd = r; for (let j = Math.max(0, Math.floor(y - r)); j <= Math.min(w.H - 1, y + r); j++) for (let i = Math.max(0, Math.floor(x - r)); i <= Math.min(w.W - 1, x + r); i++) { const d = Math.hypot(i + 0.5 - x, j + 0.5 - y); if (d < bd && wetCell(w, j * w.W + i)) { bd = d; best = j * w.W + i; } } return best; };
  const docks = (w, s) => w.markers.filter((m) => m.type === 'dock' && Math.hypot(m.x - s.x, m.y - s.y) < 4);
  Sea.byWater = (w, s) => waterBy(w, s.x, s.y, 3.5) >= 0;
  Sea.isHarbour = (w, s) => { if (s.harbour === false) return false; const d = MA.SETTLEMENTS[s.type] || {}; return (s.harbour === true || s.type === 'port' || !!d.coastal || docks(w, s).length > 0) && Sea.byWater(w, s); };
  // part of the network's signature: changes when the water, a dock or a harbour does
  Sea.sig = (w) => [w.water && w.water.ver, w.settlements.map((s) => s.type + (s.harbour == null ? '' : +s.harbour) + (s.seaLinks || '')).join(), w.markers.map((m) => (m.type === 'dock' ? m.x + '/' + m.y : '')).join('')].join('|');
  // where a river opens into standing water: [[distance along it, node]]
  Sea.mouths = (w, ln, pts, cum) => { const out = []; if (ln.channelOf) return out; for (const start of [true, false]) { const p = pts[start ? 0 : pts.length - 1], c = waterBy(w, p[0], p[1], 1.2); if (c < 0) continue; const wet = MA.Water && MA.Water.shoreOf ? MA.Water.shoreOf(w).wet(p[0], p[1]) : Links.wet(w, p[0], p[1]); if (wet) out.push([start ? 0 : cum[cum.length - 1], 'w:' + ln.id + (start ? ':a' : ':b'), c, p]); } return out; };

  let S = null; // the last search
  const spread = (w, spots) => {
    const N = w.W * w.H, W = w.W, H = w.H, wet = new Uint8Array(N), shore = new Uint8Array(N), ice = MA.Seasons && MA.Seasons.ice(w); for (let i = 0; i < N; i++) wet[i] = wetCell(w, i) && !(ice && ice[i]) ? 1 : 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (wet[i] && ((x && !wet[i - 1]) || (x < W - 1 && !wet[i + 1]) || (y && !wet[i - W]) || (y < H - 1 && !wet[i + W]))) shore[i] = 1; }
    const d = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), who = new Int16Array(N).fill(-1); const Q = []; const put = (i, v) => { const k = Math.floor(v * 2); (Q[k] || (Q[k] = [])).push(i); }; // buckets half a cell wide
    const twins = []; spots.forEach((s, n) => { if (who[s.cell] >= 0) { twins.push([who[s.cell], n]); return; } d[s.cell] = 0; who[s.cell] = n; put(s.cell, 0); }); const meet = new Map(); for (const [a, b] of twins) meet.set(a * 4096 + b, { a, b, d: 0.1, i: spots[a].cell, j: spots[a].cell });
    for (let k = 0; k < Q.length; k++) { const B = Q[k]; if (!B) continue; for (let q = 0; q < B.length; q++) { const i = B[q], di = d[i]; if (Math.floor(di * 2) !== k) continue; const x = i % W, y = (i - x) / W;
      for (const [dx, dy, L] of NB) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const n = Y * W + X; if (!wet[n] || (dx && dy && (!wet[y * W + X] || !wet[Y * W + x]))) continue; const v = di + L * (shore[n] ? 1.5 : 1); if (v < d[n] - 1e-4) { d[n] = v; from[n] = i; who[n] = who[i]; put(n, v); } } } Q[k] = null; }
    for (let i = 0; i < N; i++) { if (who[i] < 0) continue; const x = i % W; for (const n of [x < W - 1 ? i + 1 : -1, i + W < N ? i + W : -1]) { if (n < 0 || who[n] < 0 || who[n] === who[i]) continue; const [p, q, a, b] = who[i] < who[n] ? [i, n, who[i], who[n]] : [n, i, who[n], who[i]]; const v = d[i] + d[n] + 1, key = a * 4096 + b, m = meet.get(key); if (!m || v < m.d) meet.set(key, { a, b, d: v, i: p, j: q }); } }
    return { W, wet, shore, from, meet };
  };
  const centre = (i, W) => [(i % W) + 0.5, Math.floor(i / W) + 0.5];
  // can a boat go straight from p to q? It keeps off the shore except near either end
  const clear = (R, p, q) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.ceil(L / 0.4); for (let k = 1; k < n; k++) { const t = k / n, i = Math.floor(p[1] + (q[1] - p[1]) * t) * R.W + Math.floor(p[0] + (q[0] - p[0]) * t); if (!R.wet[i] || (R.shore[i] && Math.min(t, 1 - t) * L > 2.5)) return false; } return true; };
  const pull = (R, P) => { const out = [P[0]]; let i = 0; while (i < P.length - 1) { let j = i + 1, step = 8; while (step >= 1) { if (j + step < P.length && clear(R, P[i], P[j + step])) j += step; else step = step > 1 ? step >> 1 : 0; } out.push(P[j]); i = j; } return out; };
  // the legs between them, added to the network. add(from, to, edge); mi: miles in a cell
  Sea.legs = (w, mouths, add, mi) => {
    const spots = mouths.map((m) => ({ key: m[1], cell: m[2], p: m[3] })); for (const s of w.settlements) { if (!Sea.isHarbour(w, s)) continue; const D = docks(w, s)[0]; let c = D ? waterBy(w, D.x + Math.cos(D.angle || 0) * (D.length || 1), D.y + Math.sin(D.angle || 0) * (D.length || 1), 2.5) : -1; if (c < 0) c = waterBy(w, s.x, s.y, 3.5); const key = 'w:s:' + s.id; spots.push({ key, cell: c, p: [s.x, s.y], town: true }); add(key, 's:' + s.id, { quay: true, miles: 0, days: 0.1, back: 0.1, mode: 'boat' }); }
    const ice = MA.Seasons && MA.Seasons.ice(w), sail = SAIL * (MA.Seasons ? MA.Seasons.seaSpeed(w) : 1); if (ice) for (let i = spots.length - 1; i >= 0; i--) if (ice[spots[i].cell]) spots.splice(i, 1); // no sailing from a frozen lake
    if (spots.length < 2) return; const R = spread(w, spots), paths = new Map(); S = { w, R, spots: new Map(spots.map((s) => [s.key, s])), paths, mi, sail };
    for (const m of R.meet.values()) { const A = spots[m.a], B = spots[m.b]; const raw = () => { const P = []; for (let i = m.i; i >= 0; i = R.from[i]) P.push(centre(i, R.W)); P.reverse(); for (let i = m.j; i >= 0; i = R.from[i]) P.push(centre(i, R.W)); return P; }; const miles = m.d * mi * 0.95; add(A.key, B.key, { sea: true, raw, a: A.key, b: B.key, s: S, miles, days: miles / sail, back: miles / sail, mode: 'boat', fits: 2 }); }
  };
  // several legs in a row become one, by the straightest way there is: { sea, pts, miles, days }
  Sea.join = (legs) => { const g = legs[0].s, ends = [legs[0].rev ? legs[0].b : legs[0].a, legs[legs.length - 1].rev ? legs[legs.length - 1].a : legs[legs.length - 1].b]; const flip = ends[0] > ends[1], key = flip ? ends[1] + '>' + ends[0] : ends[0] + '>' + ends[1]; let c = g.paths.get(key);
    if (!c) { let P = []; for (const e of legs) { const r = e.raw(); P.push(...(e.rev ? r.reverse() : r)); } if (flip) P.reverse(); P = pull(g.R, P); const A = g.spots.get(flip ? ends[1] : ends[0]), B = g.spots.get(flip ? ends[0] : ends[1]); P = [A.p.slice(0, 2)].concat(P, [B.p.slice(0, 2)]); const L = cumLen(P).pop(); g.paths.set(key, (c = { pts: P, back: P.slice().reverse(), miles: L * g.mi, w: g.w, a: A.town && A.key.slice(4), b: B.town && B.key.slice(4) })); }
    // the way that is drawn ends at a dock or the shore (js/berths.js). The distance is the one to the settlement itself, as it always was
    return { sea: true, get pts() { const q = MA.Berths ? MA.Berths.sea(c.w, c) : c; return flip ? q.back : q.pts; }, miles: c.miles, days: c.miles / g.sail, fits: 2, mode: 'boat' }; };
  // a journey's legs with every stretch of open water joined up, and what that does to its length
  Sea.tidy = (legs) => { const out = []; let run = [], miles = 0, days = 0; const put = () => { if (!run.length) return; const j = Sea.join(run); for (const e of run) { miles -= e.miles; days -= e.days; } miles += j.miles; days += j.days; out.push(j); run = []; }; for (const e of legs) if (e.sea) run.push(e); else { put(); out.push(e); } put(); return { legs: out, miles, days }; };
  // the routes over open water that people of a settlement can take: [{ to, j, legs }]
  Sea.from = (w, s) => [...Links.journeys(w, s, 'boat')].map(([id, j]) => ({ to: Links.stlById(w, id), j, legs: j.legs.filter((e) => e.sea) })).filter((r) => r.to && r.legs.length);
  // the routes made on purpose: [[settlement, settlement]], for the whole map or for one settlement (which then comes first)
  Sea.made = (w, only) => { const out = [], seen = new Set(); for (const s of w.settlements) for (const id of s.seaLinks || []) { const o = Links.stlById(w, id), k = [s.id, id].sort().join('|'); if (!o || o === s || seen.has(k) || (only && s !== only && o !== only)) continue; seen.add(k); out.push(only === o ? [o, s] : [s, o]); } return out; };
  // the way between the two over open water, or undefined while there is none
  Sea.between = (w, a, b) => Sea.from(w, a).find((r) => r.to === b);
  // makes a route. Gives '' when done, or the reason why it can not be made; then nothing has changed
  Sea.make = (w, a, b) => {
    for (const s of [a, b]) if (!Sea.byWater(w, s)) return `${s.name} is not close enough to the sea or a lake for a harbour.`; if (Sea.made(w, a).some((q) => q[1] === b)) return `There is already a sea route between ${a.name} and ${b.name}.`;
    const was = [a.harbour, b.harbour]; for (const s of [a, b]) if (!Sea.isHarbour(w, s)) s.harbour = true;
    if (!Sea.between(w, a, b)) { [a, b].forEach((s, i) => { if (was[i] === undefined) delete s.harbour; else s.harbour = was[i]; }); const ice = MA.Seasons && MA.Seasons.ice(w); return `No open water joins ${a.name} and ${b.name}${ice ? ', or it is frozen' : ''}.`; }
    a.seaLinks = (a.seaLinks || []).concat(b.id); return ''; };
  Sea.unmake = (w, a, b) => { for (const [s, o] of [[a, b], [b, a]]) if (s.seaLinks) { s.seaLinks = s.seaLinks.filter((q) => q !== o.id); if (!s.seaLinks.length) delete s.seaLinks; } };
  // the lines of a route over open water, ending at the docks
  Sea.lanes = (w, s, r) => (MA.Berths ? MA.Berths.lanes(w, s, r) : r.legs.map((e) => e.pts));
  // every direct route on the map once, for showing them all
  let every = null; Sea.all = (w) => { const net = Links.network(w); const docks = MA.Berths ? MA.Berths.sig(w) : ''; if (every && every.net === net && every.docks === docks) return every.list; const seen = new Set(), list = []; for (const s of w.settlements) for (const r of Sea.from(w, s).sort((a, b) => a.j.days - b.j.days).slice(0, 4)) for (const p of Sea.lanes(w, s, r)) { const a = p[0], b = p[p.length - 1], k = [a, b].map((p) => p.map((v) => v.toFixed(1)).join()).sort().join('|'); if (seen.has(k)) continue; seen.add(k); list.push(p); } every = { net, docks, list }; return list; };

  // ---------------------------------------------------------------- on the map: dashed lines, for the selected harbour or for all of them
  const lane = (ctx, pts, z, strong) => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.setLineDash([7 / z, 6 / z]); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = (strong ? 4.4 : 3) / z; ctx.strokeStyle = strong ? 'rgba(255,248,225,0.75)' : 'rgba(255,248,225,0.4)'; ctx.stroke(); ctx.lineWidth = (strong ? 2.2 : 1.4) / z; ctx.strokeStyle = strong ? '#1f4f7a' : 'rgba(31,79,122,0.7)'; ctx.stroke(); };
  const WE = MA.WorldEditor.prototype, base = WE.renderOverlay; if (MA.Prefs) MA.Prefs.defaults.seaRoutes = false;
  WE.renderOverlay = function (ctx) { try { const w = this.world, sel = this.sel && this.sel.type === 'settlement' ? this.getSel() : null, all = MA.Prefs && MA.Prefs.get('seaRoutes') === true; if (w && this.layers.rivers && this.layers.settlements && !this.drag && (sel || all || w.settlements.some((s) => s.seaLinks))) { this.view.apply(ctx); const z = this.view.cam.z; ctx.save(); if (all) for (const p of Sea.all(w)) lane(ctx, p, z, false); for (const [a, b] of Sea.made(w)) if ((!a.hidden && !b.hidden) || MA.app.dmMode) { const r = Sea.between(w, a, b); if (r) for (const p of Sea.lanes(w, a, r)) lane(ctx, p, z, true); } if (sel) { const dm = MA.app.dmMode; for (const r of Sea.from(w, sel)) if (!r.to.hidden || dm) for (const p of Sea.lanes(w, sel, r)) lane(ctx, p, z, true); } ctx.restore(); } } catch (e) { console.error(e); } return base.call(this, ctx); };
})(window.MA);
