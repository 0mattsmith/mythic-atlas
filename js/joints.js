/* D&D Map Builder - rivers and roads that run into each other stay joined
   Where the end of a river runs into another river, or the end of a road onto another road, the line remembers it:
     line.join = { a, b }   a: its first point, b: its last. Each is { to: <the other line's id>, x, y } with the place of that end
   When the other line then moves, is reshaped or takes a new route, the end goes after it, and so does whatever runs into this one.
   An end that was moved by hand lets go, and takes hold again wherever it is dropped on another line.
   Rivers use the joins worked out in js/water-places.js (MA.Water.flows). Older maps are read the same way, so they need no changes. */
'use strict';
(function (MA) {
  const D = MA.draw, G = MA.geom, Links = MA.Links, WE = MA.WorldEditor.prototype; const { cumLen, at, nearestOn } = Links.poly, { isRoad } = Links;
  const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, base ? base.bind(this) : () => {}, ...a); }; };
  const usable = (l) => l.points && l.points.length > 1 && !l.closed && !l.channelOf && (isRoad(l) || l.kind === 'river'); const endOf = (l, first, P) => { const p = P || l.points; return first ? p[0] : p[p.length - 1]; };
  // the plain curve, without the last bit the water code adds to make rivers meet
  const course = (l) => D.smoothPts(l.points);
  const J = Links.joints = {};

  // an end that belongs to a settlement goes with the settlement
  const inTown = (w, l, first) => { const p = endOf(l, first), L = l.link; if (L && L[(L.flow === 'ba') !== first ? 'a' : 'b']) return true; return isRoad(l) && w.settlements.some((s) => Math.hypot(s.x - p[0], s.y - p[1]) < 0.35); };
  // every join on the map: [{ ln, first, to }]
  J.find = (w) => {
    const out = []; if (MA.Water && MA.Water.flows) for (const f of MA.Water.flows(w)) if (usable(f.from) && usable(f.into) && !inTown(w, f.from, !!f.start)) out.push({ ln: f.from, first: !!f.start, to: f.into });
    const roads = w.lines.filter((l) => usable(l) && isRoad(l)); const box = roads.map((l) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const p of l.points) { a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); } return [a - 1, b - 1, c + 1, d + 1]; });
    for (const l of roads) for (const first of [true, false]) { const p = endOf(l, first); if (inTown(w, l, first)) continue; let best = null; roads.forEach((m, i) => { const B = box[i]; if (m === l || p[0] < B[0] || p[1] < B[1] || p[0] > B[2] || p[1] > B[3]) return; const c = course(m), cum = cumLen(c), q = nearestOn(c, cum, p[0], p[1]); if (q.d < Math.max(0.3, Links.widthOf(m) * 0.6) && q.s > 0.3 && q.s < cum[cum.length - 1] - 0.3 && (!best || q.d < best.d)) best = { d: q.d, m }; }); if (best) out.push({ ln: l, first, to: best.m }); }
    return out; };
  // writes the joins down as they are now
  J.note = (w) => { const got = new Map(); for (const j of J.find(w)) { const p = endOf(j.ln, j.first); (got.get(j.ln) || got.set(j.ln, {}).get(j.ln))[j.first ? 'a' : 'b'] = { to: j.to.id, x: p[0], y: p[1] }; } for (const l of w.lines) { const g = got.get(l); if (g) l.join = g; else if (l.join) delete l.join; } };
  const listed = (w) => { const by = new Map(w.lines.map((l) => [l.id, l])), out = []; for (const l of w.lines) if (l.join && usable(l)) for (const k of ['a', 'b']) { const q = l.join[k], to = q && by.get(q.to); if (to && usable(to) && to !== l) out.push({ ln: l, first: k === 'a', to, x: q.x, y: q.y }); } return out; };

  // where a course first runs over the line it should end at. It had better stop there. was: that line before it moved
  const meets = (P, first, C) => { const Q = first ? P.slice().reverse() : P, c = D.smoothPts(Q.slice()), cum = cumLen(c); for (let i = 1; i < c.length; i++) { const a = c[i - 1], b = c[i], x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]); for (let k = 1; k < C.length; k++) { const p = C[k - 1], q = C[k]; if ((p[0] < x0 && q[0] < x0) || (p[0] > x1 && q[0] > x1) || (p[1] < y0 && q[1] < y0) || (p[1] > y1 && q[1] > y1)) continue; const X = G.segIntersect(a, b, p, q); if (X) return cum[i - 1] + Math.hypot(X[0] - a[0], X[1] - a[1]); } } return null; };
  const goals = (C) => { const cum = cumLen(C), L = cum[cum.length - 1], n = Math.max(4, Math.min(240, Math.ceil(L / 0.3))), out = []; for (let i = 0; i <= n; i++) out.push(at(C, cum, 0.15 + (L - 0.3) * i / n).slice(0, 2)); return out; };
  // takes one end after its line. Does nothing when that line still passes the end just as it did
  const chase = (w, j, P, was) => {
    const e = endOf(j.ln, j.first, P), C = course(j.to), c0 = cumLen(C), n = nearestOn(C, c0, e[0], e[1]); let d0 = 0.02; if (was) { const o = nearestOn(was, cumLen(was), e[0], e[1]); d0 = o.d; if (Math.abs(n.d - o.d) < 0.004) { const a = at(C, c0, n.s), b = at(was, cumLen(was), o.s); if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.02) return null; } } else if (n.d < Math.max(0.05, Links.widthOf(j.to) * 0.5)) return null;
    const near = at(C, c0, n.s); const cut = meets(P, j.first, C), before = was ? meets(P, j.first, was) : null; const L = cumLen(D.smoothPts(P.slice())).pop(); if (cut != null && before != null && Math.abs(cut - before) < 0.02 && cut < L - 1.5) return null; // it has always crossed it further up
    return Links.reach(P, j.first, goals(C).concat([near.slice(0, 2)]), cut == null || (before != null && before < L - 1.5) ? undefined : cut); };
  // upstream in order: a line is only looked at once the one it runs into has settled
  const ordered = (list) => { const out = [], state = new Map(); const by = new Map(); for (const j of list) (by.get(j.ln) || by.set(j.ln, []).get(j.ln)).push(j); const visit = (l) => { if (state.has(l)) return; state.set(l, 1); for (const j of by.get(l) || []) visit(j.to); for (const j of by.get(l) || []) out.push(j); state.set(l, 2); }; for (const l of by.keys()) visit(l); return out; };

  // remembers all courses at the start of a drag, so that every step works from what was drawn, not from the step before
  J.hold = (w, d) => { if (d.jt) return; J.note(w); d.jt = { list: ordered(listed(w)), base: new Map(), mine: new Map(), was: new Map(), link: new Map() }; for (const j of d.jt.list) for (const l of [j.ln, j.to]) if (!d.jt.base.has(l)) { d.jt.base.set(l, l.points); d.jt.was.set(l, course(l)); d.jt.link.set(l, l.link ? JSON.stringify(l.link) : null); } };
  J.live = (w, d, full) => {
    const H = d.jt; if (!H) return; const changed = new Set(), pts = new Map(); for (const [l] of H.base) { const mine = H.mine.get(l); if (mine && l.points === mine) { l.points = H.base.get(l); const k = H.link.get(l); if (k) l.link = JSON.parse(k); } else if (mine) H.mine.delete(l); pts.set(l, l.points); if (l.points !== H.base.get(l) && !mine) changed.add(l); }
    for (const [l, p] of pts) { const c = H.was.get(l), n = course(l); if (l.points !== H.base.get(l) && !(c.length === n.length && c.every((q, i) => q[0] === n[i][0] && q[1] === n[i][1]))) changed.add(l); }
    for (const j of H.list) { if (!changed.has(j.to) || !w.lines.includes(j.ln)) continue; const e = endOf(j.ln, j.first); if (Math.hypot(e[0] - j.x, e[1] - j.y) > 0.004 && !H.mine.has(j.ln)) continue; /* this end is being moved itself */ if (keepShape(w, d, j) || apply(w, j, H.was.get(j.to), full)) { if (!H.base.has(j.ln)) continue; H.mine.set(j.ln, j.ln.points); changed.add(j.ln); } } };
  // Shift while a settlement is dragged: what runs into a road that keeps its shape stays at the same spot on it, and keeps its own
  const keepShape = (w, d, j) => { const M = d.keep && d.lk && d.lk.moved, f = M && M.get(j.to); if (!f) return false; const ln = j.ln, e = endOf(ln, j.first), m = f(e[0], e[1]); if (!m || Math.hypot(m[0], m[1]) < 0.004) return false;
    const C = course(j.to), t = nearestOn(C, cumLen(C), e[0] + m[0], e[1] + m[1]), to = at(C, cumLen(C), t.s), v = [to[0] - e[0], to[1] - e[1]]; // right on it, never past it
    const q = Links.carry(ln, j.first, v, w), L = ln.link; ln.points = q.pts; M.set(ln, q.move); if (L) { L['p' + ((L.flow === 'ba') !== j.first ? 'a' : 'b')] = endOf(ln, j.first).slice(); L.at = Links.frameSig(w, L); Links.extras(w, ln); } return true; };
  // full: a route that still follows its settings is planned again to its new end; otherwise its course is just taken there
  const apply = (w, j, was, full) => {
    const ln = j.ln, P = chase(w, j, ln.points, was); if (!P) return false; const L = ln.link, k = L && ((L.flow === 'ba') !== j.first ? 'a' : 'b'), auto = L && !Links.isManual(ln); const e = endOf(ln, j.first, P);
    if (auto && full) { const old = ln.points, had = JSON.stringify(L); L['p' + k] = e.slice(); Links.retrace(w, ln); const g = endOf(ln, j.first); if (Math.hypot(g[0] - e[0], g[1] - e[1]) < 1.2) return true; ln.points = old; ln.link = JSON.parse(had); } // the planner stopped somewhere else: keep the old course and stretch it
    ln.points = P; if (L) { ln.link['p' + k] = e.slice(); if (auto && !full) return true; if (auto) ln.link.h = Links.fingerprint(P); ln.link.at = Links.frameSig(w, ln.link); Links.extras(w, ln); } return true; };
  // after any other change: ends whose line has moved away go after it, then the joins are written down again
  J.settle = (w) => { let n = 0; for (const j of ordered(listed(w))) { const e = endOf(j.ln, j.first); if (Math.hypot(e[0] - j.x, e[1] - j.y) > 0.004) continue; const C = course(j.to), q = nearestOn(C, cumLen(C), e[0], e[1]); const tol = Math.max(0.12, (MA.Water && !isRoad(j.to) ? MA.Water.riverWidth(j.to) : Links.widthOf(j.to)) * 0.6, (J.gap.get(j.ln) || {})[j.first ? 'a' : 'b'] || 0); if (q.d <= tol) continue; if (apply(w, j, null, true)) n++; } J.note(w); gaps(w); return n; };
  // how far each end stood from the middle of its line, for joins that were never exact
  J.gap = new WeakMap(); const gaps = (w) => { for (const j of listed(w)) { const C = course(j.to), e = endOf(j.ln, j.first), g = J.gap.get(j.ln) || {}; g[j.first ? 'a' : 'b'] = nearestOn(C, cumLen(C), e[0], e[1]).d + 0.02; J.gap.set(j.ln, g); } };

  // the joins are written down before every change, so undo brings them back and an older map has them from the first edit on
  wrap(WE, 'checkpoint', function (base) { try { if (!(this.drag && this.drag.jt)) { J.note(this.world); gaps(this.world); } } catch (e) { console.error(e); } return base(); });
  const shapes = (d) => d && (d.kind === 'vertex' || (d.kind === 'move' && d.type === 'line') || ((d.kind === 'gizmo' || d.kind === 'multimove') && d.items && d.items.some((q) => q.o.points)));
  wrap(WE, 'pointerMove', function (base, ...a) { const d = this.drag; if (shapes(d) && !d.jt) { try { J.hold(this.world, d); } catch (e) { console.error(e); } } const r = base(...a); if (d && d.jt && !d.lk && (d.cp || d.rp)) { try { J.live(this.world, d, false); } catch (e) { console.error(e); } } return r; });
  wrap(WE, 'pointerUp', function (base, ...a) { const d = this.drag; if (d && d.jt && !d.lk && d.cp && !d.rp) { try { J.live(this.world, d, true); } catch (e) { console.error(e); } } return base(...a); });
  // js/app.js loads after this file, so wait for the page
  document.addEventListener('DOMContentLoaded', () => { if (!MA.app) return; wrap(MA.app, 'changed', function (base, ...a) { const ed = this.worldEd; if (ed && ed.world && !ed.drag && this.mode === 'world') { try { J.settle(ed.world); } catch (e) { console.error(e); } } return base(...a); }); });
})(window.MA);
