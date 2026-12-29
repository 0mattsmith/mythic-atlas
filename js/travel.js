/* D&D Map Builder - travel: player characters and other people going from place to place, on one map or over the Earth to another.
   MA.Travel. The windows are in travel-ui.js. Routes on a map come from the armies' path finder (W.route in war-sim.js), so they keep
   to roads, use rivers and sail from harbours.

   A journey
     trip = { id, days, miles, horse, go: how an animal or monster gets about by itself (T.gaitOf), group, from: { map, name, x, y, id }, to: { map, name, x, y, id }, legs: [leg], noted: how many `by` are done }
     leg  = { map: id of the map it is on ('' where no map covers the Earth), name, a, b: days into the trip, miles,
              pts: [[x, y]] in that map's cells ([lat, lon] without a map), t: days into the trip at each point, k: what leads to the
              next point (0 land, 1 sea, 2 river), by: [{ t, n: name, id, x: 1 if it was hidden, m: 1 for a marker, s: 1 if they stop there }] }
   Inside one map the trip is on the token, marker.trip, with `gone` = days travelled, so undo and saving the world cover it.
   Between maps nobody may be in two worlds at once, so the traveller is taken out of the world and kept above the maps, in 'ma:travel':
     { v, cal: hours that have gone by, at: { map: cal when that map's clock was last in step }, trips: [trip + { start: cal, m: the token,
       pc: the player character }], homes: { who: { name, map, mapName, pc, from, orig } } people who arrived on another map }
       every trip and home has mod: when it began or last changed course; done: { trip id or 'h:' + who: when it ended }
   The worlds folder holds the same in one file (T.folderMerge, js/worlds-folder.js), so it can move to another computer. For each journey
   the latest word counts, from here or from the file, so nobody who has arrived sets off again.
   While a traveller is on the open map a copy of the token stands there, marked away: trip id. Those copies are never kept: they are taken
   out whenever a world is opened. cal follows the clock of the open map, forwards and (with undo) backwards.

   A player character remembers the places they saw: pc.trail = [{ j: the journey, d: its day, n, id, map, m: map name, x: hidden, s: stop }] */
'use strict';
(function (MA) {
  const U = MA.util, { toast } = MA.dom, UI = MA.ui, W = MA.War, WU = MA.WarUI, L = MA.Links, A = MA.Atlas, Geo = A.Geo, P = MA.Party, SP = MA.Spawn;
  const T = MA.Travel = {}, KEY = 'ma:travel', LAND = 24, SAIL = 60, SWIM = 16, SLOW = 3, app = () => MA.app, world = () => app() && app().world;
  const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, (...b) => base.apply(this, b), ...a); }; };
  const copy = (o) => JSON.parse(JSON.stringify(o)), r2 = (v) => Math.round(v * 100) / 100, r4 = (v) => Math.round(v * 1e4) / 1e4;

  // ---------------------------------------------------------------- what is kept above the maps
  let store = null, savedAt = 0, later = 0; const blank = () => ({ v: 1, cal: 0, at: {}, trips: [], homes: {}, done: {} });
  const data = T.data = () => { if (store) return store; try { store = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) { console.warn('travellers could not be read', e); try { localStorage.setItem(KEY + ':damaged', localStorage.getItem(KEY)); } catch (e2) { /* ignore */ } store = blank(); } known = mods(keys(store)); return store; };
  // what has begun and ended since the last save: { trip id or 'h:' + who: the trip or home }
  let known = null; const mods = (m) => new Map([...m].map(([k, q]) => [k, { mod: q.mod }])), keys = (D) => new Map(D.trips.map((t) => [t.id, t]).concat(Object.entries(D.homes).map(([id, q]) => ['h:' + id, q])));
  const track = () => { const D = data(), cur = keys(D), now = Date.now(); let n = 0; for (const [k, q] of known) if (!cur.has(k)) { D.done[k] = now; n++; } else if (cur.get(k).mod !== q.mod) n++; for (const [k, q] of cur) { if (!known.has(k)) n++; if (D.done[k]) { delete D.done[k]; q.mod = now; } }
    const old = Object.keys(D.done); if (old.length > 500) for (const k of old.sort((a, b) => D.done[a] - D.done[b]).slice(0, old.length - 400)) delete D.done[k]; known = mods(cur); return n; };
  const save = T.save = () => { clearTimeout(later); later = 0; savedAt = performance.now(); const news = track(); try { localStorage.setItem(KEY, JSON.stringify(data())); if (news && MA.WorldsFolder && app() && !app().dirty) MA.WorldsFolder.writeTravellers(); return true; } catch (e) { console.error(e); toast('The travellers could not be saved: ' + e.message, 'error', 6000); return false; } };
  const saveSoon = () => { if (performance.now() - savedAt > 3000) save(); else if (!later) later = setTimeout(save, 1500); };
  window.addEventListener('pagehide', () => { if (later) save(); });
  const listeners = new Set(); T.on = (f) => { listeners.add(f); return () => listeners.delete(f); }; const tell = () => { if (MA.Life && MA.Life.forget && !WU.running) MA.Life.forget(); for (const f of [...listeners]) try { f(); } catch (e) { console.error(e); } };

  // ---------------------------------------------------------------- where a trip is after so many days
  T.gone = (t) => U.clamp(t.gone != null ? t.gone : (data().cal - t.start) / 24, 0, t.days);
  const legAt = (t, d) => t.legs.find((l) => d <= l.b) || t.legs[t.legs.length - 1];
  const spot = T.spot = (t, d = T.gone(t)) => { const l = legAt(t, d), n = l.t.length; let i = 1; while (i < n - 1 && l.t[i] < d) i++; const a = l.t[i - 1], b = l.t[i], f = b > a ? U.clamp((d - a) / (b - a), 0, 1) : 1, p = l.pts[i - 1], q = l.pts[i]; return { leg: l, i, k: l.k[i - 1], x: p[0] + (q[0] - p[0]) * f, y: p[1] + (q[1] - p[1]) * f }; };
  // the same way back, from where they are after d days
  const back = (t, d) => { const legs = []; for (const l of t.legs.slice().reverse()) { if (l.a >= d && l !== t.legs[0]) continue; const end = Math.min(d, l.b), at = spot({ legs: [l], days: l.b }, end), pts = [[at.x, at.y]], ts = [d - end], k = []; for (let i = at.i - 1; i >= 0; i--) { k.push(l.k[i]); pts.push(l.pts[i]); ts.push(d - l.t[i]); } legs.push({ map: l.map, name: l.name, a: d - end, b: d - l.a, miles: l.miles * (l.b > l.a ? (end - l.a) / (l.b - l.a) : 0), pts, t: ts, k, by: [] }); }
    return legs; };

  // ---------------------------------------------------------------- a route on one map
  // [days, miles] and the rest of a leg from a to b, starting t0 days into the trip, or null when there is no way
  const lay = (w, a, b, o) => {
    const mi = +w.settings.milesPerCell || 5, go = o.go || null, own = go && !go.ship, n0 = o.t0 || 0;
    if (go && go.fly) { const m = Math.hypot(b.x - a.x, b.y - a.y) * mi, n = Math.max(1, Math.min(60, Math.round(m / mi / 2))), pts = [], t = []; for (let i = 0; i <= n; i++) { pts.push([r2(a.x + (b.x - a.x) * i / n), r2(a.y + (b.y - a.y) * i / n)]); t.push(r4(n0 + m / go.fly * i / n)); } return { map: w.id, name: w.name, a: n0, b: t[n], miles: m, pts, t, k: Array(n).fill(3), by: passes(w, pts, t, o), tolls: [] }; }
    // whoever swims stays on land as long as there is any other way, so the water is made very slow while looking and is counted right afterwards
    const r = W.route(w, a, b, null, own ? { swim: go.swim ? SLOW : 0 } : undefined); if (!r) return null; if (own) { let wet = 0; for (let i = 0; i < r.seg.length; i++) { const s = r.seg[i], d = Math.hypot(r.pts[i + 1][0] - r.pts[i][0], r.pts[i + 1][1] - r.pts[i][1]) * mi; if (!s.sea) { wet = 0; continue; } wet += d; if (wet > go.swim) return { far: 1 }; s.days = d / SWIM; } }
    const pace = o.horse ? 0.6 : go ? go.pace : 1; let len = 0; for (let i = 1; i < r.pts.length; i++) len += Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]);
    const kind = (s) => (s.river ? 2 : s.sea ? (own ? 4 : 1) : 0), gap = len / 140, pts = [r.pts[0].map(r2)], t = [o.t0 || 0], k = []; let day = n0, run = 0;
    r.seg.forEach((s, i) => { const p = r.pts[i], q = r.pts[i + 1], n = r.seg[i + 1]; day += s.days * (s.sea ? 1 : pace); run += Math.hypot(q[0] - p[0], q[1] - p[1]); if (!n || run >= gap || kind(n) !== kind(s)) { pts.push(q.map(r2)); t.push(r4(day)); k.push(kind(s)); run = 0; } });
    return { map: w.id, name: w.name, a: o.t0 || 0, b: t[t.length - 1], miles: len * mi, pts, t, k, by: passes(w, pts, t, o), tolls: own && !go.pays ? [] : tolls(w, pts, k, o) };
  };
  // the places on the way. They go through some and see others from the road
  const passes = (w, pts, t, o) => {
    const mi = +w.settings.milesPerCell || 5, cum = L.poly.cumLen(pts), out = [], skip = new Set([o.from, o.to]), see = Math.max(1.2, 5 / mi);
    const look = (q, m) => { if (skip.has(q.id)) return; const n = L.poly.nearestOn(pts, cum, q.x, q.y); if (n.d > see) return; let i = 1; while (i < cum.length - 1 && cum[i] < n.s) i++; const f = cum[i] > cum[i - 1] ? (n.s - cum[i - 1]) / (cum[i] - cum[i - 1]) : 0, e = { t: r4(t[i - 1] + (t[i] - t[i - 1]) * f), n: q.name || (MA.MARKERS[q.type] || {}).name || 'A place', id: q.id }; if (q.hidden) e.x = 1; if (m) e.m = 1; else if (n.d < Math.max(0.6, ((MA.SETTLEMENTS[q.type] || {}).r || 1) * 0.6)) e.s = 1; out.push(e); };
    for (const s of w.settlements) look(s); for (const m of w.markers) if (MA.MARKERS[m.type] && !MA.MARKERS[m.type].special && !/^(bridge|ford|dock|army|being)$/.test(m.type)) look(m, 1); return out.sort((a, b) => a.t - b.t).slice(0, 80);
  };
  // what there is to pay: [[what, gp]], each once
  const tolls = (w, pts, k, o) => {
    const out = [], cum = L.poly.cumLen(pts), near = (x, y, r) => L.poly.nearestOn(pts, cum, x, y).d < r;
    for (const s of w.settlements) if (+s.toll && s.id !== o.from && near(s.x, s.y, 0.9)) out.push([s.name, +s.toll]);
    for (const m of w.markers) if (m.type === 'bridge' && +m.toll && near(m.x, m.y, 0.8)) out.push([m.name || 'A bridge', +m.toll]);
    for (const l of w.lines) if ((l.kind === 'road' || l.kind === 'trail') && +l.toll) { const c = L.curve(l), cc = L.poly.cumLen(c); let n = 0; for (let i = 0; i < pts.length; i++) if (L.poly.nearestOn(c, cc, pts[i][0], pts[i][1]).d < 0.5) n++; if (n > 2) out.push([L.nameOf(w, l) || 'A road', +l.toll]); }
    let off = null; const by = (p) => w.settlements.reduce((a, s) => { const d = Math.hypot(s.x - p[0], s.y - p[1]); return d < a.d ? { s, d } : a; }, { d: 4 }).s; k.forEach((q, i) => { if (q === 1 && (!i || k[i - 1] !== 1)) off = by(pts[i]); if (q === 1 && k[i + 1] !== 1) { const on = by(pts[i + 1]); if (off && on && off !== on) for (const [s, gp] of L.seaTolls(w, off.id, on.id)) out.push([s.name + ' harbour', gp]); } }); return out;
  };

  // ---------------------------------------------------------------- the maps of a planet, and the land between them
  const facts = new Map(); // map id -> what a journey needs to know about it, kept until the map is saved again
  const factsOf = (w, upd) => ({ id: w.id, name: w.name, W: w.W, H: w.H, mpc: +w.settings.milesPerCell || 5, upd, land: Uint8Array.from(w.elev, (e) => (e > 0 ? 1 : 0)), places: w.settlements.map((s) => ({ id: s.id, name: s.name, x: s.x, y: s.y, type: s.type, hidden: !!s.hidden })) });
  const breathe = () => new Promise((r) => setTimeout(r, 0));
  // every map that can be reached from the open one: [facts + { pin, F }], the open map first
  T.maps = async () => {
    const w = world(), list = await MA.storage.list(), metas = {}; for (const m of list) { metas[m.id] = m; if (m.mpc == null) { const f = await read(m); m.mpc = f.mpc; } } if (!metas[w.id]) metas[w.id] = { id: w.id, name: w.name, W: w.W, H: w.H }; Object.assign(metas[w.id], { mpc: +w.settings.milesPerCell || 5, preset: w.preset || '' });
    A.sync(metas); const at = A.find(w.id), out = []; if (!at) return { planet: null, maps: [factsOf(w)] };
    for (const pin of at.planet.pins) { const m = metas[pin.map]; if (!m) continue; const f = m.id === w.id ? factsOf(w) : await read(m); out.push(Object.assign({}, f, { pin, F: Geo.frame(at.planet, pin, f) })); await breathe(); }
    return { planet: at.planet, maps: out.sort((a, b) => (b.id === w.id) - (a.id === w.id) || a.name.localeCompare(b.name)) };
  };
  const read = async (m) => { const k = facts.get(m.id); if (k && k.upd === m.updated) return k; const f = factsOf(await MA.storage.load(m.id), m.updated); facts.set(m.id, f); return f; };
  const landIn = (m, x, y) => { x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= m.W || y >= m.H) return 0; return m.land[y * m.W + x]; };
  const NX = 1440, NY = 720, latOf = (j) => 90 - (j + 0.5) / 4, lonOf = (i) => (i + 0.5) / 4 - 180;
  let sheet = null; // the whole planet as land and sea, a quarter of a degree a cell
  const sheetOf = async (planet, maps) => {
    const key = planet.id + planet.seed + planet.cover + maps.map((m) => [m.id, m.upd || m.land.length, m.pin.lat, m.pin.lon, m.pin.rot, m.pin.k].join()).join('|'); if (sheet && sheet.key === key) return sheet.g;
    await MA.Globe.loadScript('js/globe/surface.js'); const f = new MA.GlobeSurface.Field(planet); await f.build(() => true); const g = new Uint8Array(NX * NY); for (let j = 0; j < NY; j++) { const la = latOf(j); for (let i = 0; i < NX; i++) g[j * NX + i] = f.at(f.base, la, lonOf(i)) > 0 ? 1 : 0; } await breathe();
    for (const m of maps.slice().sort((a, b) => b.mpc - a.mpc)) { const c = Math.cos(Math.min(90, m.F.reach + 1) * Math.PI / 180), top = Math.max(0, Math.floor((90 - m.pin.lat - m.F.reach) * 4)), low = Math.min(NY, Math.ceil((90 - m.pin.lat + m.F.reach) * 4)); for (let j = top; j < low; j++) for (let i = 0; i < NX; i++) { const v = Geo.vec(latOf(j), lonOf(i)); if (Geo.dot(v, m.F.c) < c) continue; const q = m.F.toMap(v); if (q && q[0] >= 0 && q[1] >= 0 && q[0] < m.W && q[1] < m.H) g[j * NX + i] = landIn(m, q[0], q[1]); } await breathe(); } // the most detailed map has the last word
    sheet = { key, g }; return g;
  };
  // the quickest way over the planet: [{ lat, lon, sea }], a few miles apart
  // swim: whoever takes no ship, as in lay
  const over = (g, R, a, b, swim) => {
    const wet = swim ? SLOW : SAIL, best = swim ? 18 : SAIL;
    const cell = ([la, lo]) => U.clamp(Math.floor((90 - la) * 4), 0, NY - 1) * NX + (((Math.floor((lo + 180) * 4) % NX) + NX) % NX), s = cell(a), e = cell(b), deg = R * Math.PI / 180, d = new Float32Array(NX * NY).fill(Infinity), from = new Int32Array(NX * NY).fill(-1), done = new Uint8Array(NX * NY), heap = new L.Heap(), end = Geo.vec(...b), h = (n) => { const v = Geo.vec(latOf((n / NX) | 0), lonOf(n % NX)); return Math.acos(U.clamp(Geo.dot(v, end), -1, 1)) * R / best * 0.98; };
    d[s] = 0; heap.push(0, s); while (heap.p.length) { const c = heap.pop(); if (done[c]) continue; done[c] = 1; if (c === e) break; const i = c % NX, j = (c - i) / NX, ew = Math.max(0.02, Math.cos(latOf(j) * Math.PI / 180)) / 4; for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { if ((!p && !q) || j + q < 0 || j + q >= NY) continue; const n = (j + q) * NX + ((i + p + NX) % NX); if (done[n]) continue; const mi = Math.hypot(p * ew, q / 4) * deg, v = d[c] + (mi / (g[c] ? 18 : wet) + mi / (g[n] ? 18 : wet)) / 2 + (g[c] !== g[n] && !swim ? 0.35 : 0); if (v < d[n]) { d[n] = v; from[n] = c; heap.push(v + h(n), n); } } }
    const cells = []; for (let c = e; c >= 0; c = from[c]) cells.push(c); cells.reverse(); if (cells.length < 2) cells.push(e); const pt = cells.map((c) => [latOf((c / NX) | 0), lonOf(c % NX)]); pt[0] = a; pt[pt.length - 1] = b;
    // pull the zig-zags straight, along the curve of the Earth, without leaving the sea or the land they are on
    const line = (p, q, n) => { const u = Geo.vec(...p), v = Geo.vec(...q), w = Math.acos(U.clamp(Geo.dot(u, v), -1, 1)), out = []; for (let i = 0; i <= n; i++) { const f = i / n, x = w < 1e-6 ? 1 - f : Math.sin((1 - f) * w) / Math.sin(w), y = w < 1e-6 ? f : Math.sin(f * w) / Math.sin(w); out.push(Geo.latlon([0, 1, 2].map((k) => u[k] * x + v[k] * y))); } return out; };
    const steps = (p, q) => Math.max(1, Math.ceil(Geo.dist(...p, ...q) / 0.12)), clear = (p, q, land) => line(p, q, steps(p, q)).every((x) => g[cell(x)] === land), knots = [0]; let i = 0;
    while (i < pt.length - 1) { const land = g[cells[i]]; let m = i; while (m < pt.length - 1 && g[cells[m + 1]] === land) m++; let j = m; while (j > i + 1 && !clear(pt[i], pt[j], land)) j = i + 1 + Math.floor((j - i - 1) * 0.85); if (j <= i) j = i + 1; knots.push(j); i = j; }
    const out = []; for (let k = 1; k < knots.length; k++) { const p = pt[knots[k - 1]], q = pt[knots[k]], l = line(p, q, steps(p, q)); if (k > 1) l.shift(); for (const x of l) out.push({ lat: x[0], lon: x[1], v: Geo.vec(...x), sea: !g[cell(x)] }); } return out;
  };
  // straight through the air, along the curve of the Earth
  const fly = (g, a, b) => { const u = Geo.vec(...a), v = Geo.vec(...b), w = Math.acos(U.clamp(Geo.dot(u, v), -1, 1)), n = Math.max(2, Math.ceil(Geo.dist(...a, ...b) / 0.12)), out = []; for (let i = 0; i <= n; i++) { const f = i / n, x = w < 1e-6 ? 1 - f : Math.sin((1 - f) * w) / Math.sin(w), y = w < 1e-6 ? f : Math.sin(f * w) / Math.sin(w), p = Geo.latlon([0, 1, 2].map((k) => u[k] * x + v[k] * y)), c = U.clamp(Math.floor((90 - p[0]) * 4), 0, NY - 1) * NX + (((Math.floor((p[1] + 180) * 4) % NX) + NX) % NX); out.push({ lat: p[0], lon: p[1], v: Geo.vec(...p), sea: !g[c] }); } return out; };
  // which map carries which part of the way. start and goal are maps; the others join in where they are the better one to be on
  const share = (S, maps, start, goal) => {
    const N = S.length, use = maps.map((m) => { const q = S.map((s) => m.F.toMap(s.v)), deep = q.map((p) => (p ? Math.min(p[0], p[1], m.W - p[0], m.H - p[1]) * m.mpc : -1)), ok = S.map((s, i) => { if (deep[i] < 0) return false; if (s.sea) return true; const [x, y] = q[i]; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (landIn(m, x + a, y + b)) return true; return false; }); return { m, q, deep, ok }; });
    const S0 = use.find((u) => u.m.id === start), G = use.find((u) => u.m.id === goal), fits = use.filter((u) => u === G || (u !== S0 && u.deep[0] < S0.deep[0] * 0.5)), runs = []; let cur = S0, from = 0; // a map with the start deep inside it shows the same country again
    const best = (i) => { if (G.ok[i]) return G; const c = use.filter((u) => u.ok[i]).sort((a, b) => a.m.mpc - b.m.mpc || b.deep[i] - a.deep[i]); return c.length ? c.find((u) => u.m.mpc <= c[0].m.mpc * 1.4 && u.deep[i] === Math.max(...c.filter((x) => x.m.mpc <= c[0].m.mpc * 1.4).map((x) => x.deep[i]))) : null; };
    const treads = (u, i) => { for (let j = i; j < N && u.ok[j]; j++) if (!S[j].sea) return true; return false; }; // only sailing past does not count
    const go = (u, i) => { runs.push({ u: cur, a: from, b: i }); cur = u; from = i; };
    for (let i = 1; i < N; i++) {
      if (!cur || !cur.ok[i]) { const n = best(i); if (n !== cur) go(n, i); continue; } if (cur === G) continue;
      const n = fits.filter((u) => u !== cur && u.ok[i] && u.deep[i] > cur.deep[i] && (u === G || (u.m.mpc <= cur.m.mpc * 1.6 && treads(u, i)))).sort((a, b) => (b === G) - (a === G) || b.deep[i] - a.deep[i])[0]; if (!n) continue;
      let wait = false; for (let j = i; j < N && cur.ok[j] && n.ok[j]; j++) if (S[j].sea && j + 1 < N && !S[j + 1].sea) { wait = true; break; } if (!wait) go(n, i); // change maps where they land, not halfway over the water
    }
    if (cur !== G) { let j = N - 1; while (j > from + 1 && G.ok[j - 1]) j--; go(G, Math.max(from, Math.min(j, N - 2))); }
    runs.push({ u: cur, a: from, b: N - 1 }); return runs.filter((r) => r.b > r.a);
  };

  // ---------------------------------------------------------------- planning
  // another map, read only to find a way over it. The last two are kept, so that the next journey there needs no new look at its rivers
  const lent = new Map(), abroad = async (m) => { const k = lent.get(m.id); if (k && m.upd && k.upd === m.upd) return k.w; const w = await MA.storage.load(m.id); lent.delete(m.id); lent.set(m.id, { upd: m.upd, w }); if (lent.size > 2) lent.delete(lent.keys().next().value); return w; };
  // a: { x, y, id?, name } on the open map. b: { map, x, y, id?, name }. o: { horse, go: from T.gaitOf, without: [maps not to use] }
  // Gives a trip that has not begun, with what it costs, or { why } when it can't be done
  T.plan = async (a, b, o = {}) => {
    const w = world(), from = { map: w.id, name: a.name, x: a.x, y: a.y, id: a.id }, to = { map: b.map || w.id, name: b.name, x: b.x, y: b.y, id: b.id }, done = (legs) => { const tolled = legs.flatMap((l) => l.tolls || []); for (const l of legs) delete l.tolls; return Object.assign({ id: U.uid('trip'), days: legs[legs.length - 1].b, miles: legs.reduce((s, l) => s + l.miles, 0), horse: o.horse ? 1 : 0, from, to, legs, noted: 0, tolls: tolled }, o.go ? { go: o.go } : {}); }, go = o.go, own = go && !go.ship, tooFar = { why: `There is no way to ${b.name} without a ship${go && go.swim ? ': it is too far to swim' : ''}. Choose “With cart and ship” to have somebody take them there.`, ship: 1 };
    if (to.map === w.id) { if (Math.hypot(a.x - b.x, a.y - b.y) < 0.05) return { why: 'They are there already.' }; const l = lay(w, a, b, { horse: o.horse, go, from: a.id, to: b.id }); return l && !l.far ? done([l]) : own && !go.fly ? tooFar : { why: `There is no way from ${a.name} to ${b.name}. A road, a ford or a harbour would open one.` }; }
    const { planet, maps } = await T.maps(), no = new Set(o.without || []), S = maps.find((m) => m.id === w.id), G = maps.find((m) => m.id === to.map); if (!S || !G) return { why: 'Both maps have to be on the same planet.' };
    const use = maps.filter((m) => m === S || m === G || !no.has(m.id)), g = await sheetOf(planet, maps), R = planet.radius || A.EARTH_R, A0 = Geo.latlon(S.F.toVec(a.x, a.y)), B0 = Geo.latlon(G.F.toVec(b.x, b.y)), way = go && go.fly ? fly(g, A0, B0) : over(g, R, A0, B0, own), runs = share(way, use, S.id, G.id), legs = []; let t = 0; await breathe();
    if (own && !go.fly) { let wet = 0; for (let i = 1; i < way.length; i++) { wet = way[i].sea ? wet + Geo.dist(way[i - 1].lat, way[i - 1].lon, way[i].lat, way[i].lon) * Math.PI / 180 * R : 0; if (wet > go.swim) return tooFar; } }
    for (const r of runs) {
      const part = way.slice(r.a, r.b + 1), m = r.u && r.u.m, first = r === runs[0], last = r === runs[runs.length - 1];
      if (m) {
        const mw = m.id === w.id ? w : await abroad(m), cell = (i) => { const p = r.u.q[i] || m.F.toMap(way[i].v); return { x: U.clamp(p[0], 0.5, m.W - 0.5), y: U.clamp(p[1], 0.5, m.H - 0.5) }; }; let l = null;
        try { l = lay(mw, first ? a : cell(r.a), last && m === G ? b : cell(r.b), { horse: o.horse, go, t0: t, from: first ? a.id : '', to: last ? b.id : '' }); } catch (e) { console.error(e); } await breathe();
        if (l && l.far) return tooFar; if (l) { legs.push(l); t = l.b; continue; } // otherwise straight on, as over land without a map
      }
      const pts = [], ts = [], k = [], every = Math.max(1, Math.floor(part.length / 90)); let miles = 0, day = t; part.forEach((s, i) => { if (i) { const d = Geo.dist(part[i - 1].lat, part[i - 1].lon, s.lat, s.lon) * Math.PI / 180 * R; miles += d; day += go && go.fly ? d / go.fly : s.sea ? d / (own ? SWIM : SAIL) : d / 18 * (o.horse ? 0.6 : go ? go.pace : 1); } if (i % every && i < part.length - 1 && part[i + 1].sea === s.sea) return; const p = m ? r.u.q[r.a + i] : null; const was = pts.length ? pts[pts.length - 1][1] : s.lon; pts.push(p ? p.map(r2) : [r2(s.lat), r2(s.lon - Math.round((s.lon - was) / 360) * 360)]); ts.push(r4(day)); if (i) k.push(go && go.fly ? 3 : s.sea ? (own ? 4 : 1) : 0); });
      if (m) { if (first) pts[0] = [a.x, a.y]; if (last) pts[pts.length - 1] = [b.x, b.y]; } legs.push({ map: m ? m.id : '', name: m ? m.name : '', a: t, b: day, miles, pts, t: ts, k, by: [] }); t = day;
    }
    if (legs[legs.length - 1].map !== G.id) return { why: `The way to ${b.name} could not be worked out.` }; from.mapName = w.name; to.mapName = G.name; const trip = done(legs); trip.crosses = maps.filter((m) => m !== S && m !== G && (no.has(m.id) || legs.some((l) => l.map === m.id))).map((m) => ({ id: m.id, name: m.name, on: !no.has(m.id) })); return trip;
  };

  // ---------------------------------------------------------------- who can travel
  // { key, name, sub, pc, o: token, box, stl, node, x, y, place }
  const placeAt = (w, x, y) => { let b = null, d = 1.5; for (const s of w.settlements) { const q = Math.hypot(s.x - x, s.y - y); if (q < d) { d = q; b = s; } } return b; };
  const start = (w, x, y) => { const s = placeAt(w, x, y); return { x, y, id: s ? s.id : undefined, name: s ? s.name : 'the road' }; };
  T.who = (o, box, stl) => { const w = world(), pc = o.pc && P.get(o.pc), at = stl ? { x: stl.x, y: stl.y, id: stl.id, name: stl.name } : start(w, o.x, o.y), q = pc ? null : SP.who(o) || o; return { key: o.id, name: pc ? pc.name : (q && MA.Known.label(q)) || o.name, sub: pc ? P.line(pc) : (q && q.role) || '', face: pc ? P.face(pc) : q, pc, o, box: box || w.markers, stl, at }; };
  // How somebody gets about who is no ordinary walker. ride: can sit on a horse, ship: goes aboard like anybody else, fly: miles a day through
  // the air, pace: days on foot against a person's (below 1 is faster), swim: the widest water they cross by themselves, in miles
  const GAIT = {
    'goblin-head': { ride: 1, ship: 1 }, 'orc-head': { ride: 1, ship: 1 }, 'vampire-dracula': { ride: 1, ship: 1 }, 'crowned-skull': { ride: 1, ship: 1 }, werewolf: { ship: 1, pace: 0.75 }, minotaur: { ship: 1, pace: 0.75 }, skeleton: { ship: 1 }, 'medusa-head': { ship: 1 }, 'mummy-head': { ship: 1, pace: 1.5 },
    'bear-head': { pace: 0.75, swim: 40 }, 'wolf-head': { pace: 0.6, swim: 8 }, 'spider-face': { swim: 2 }, troll: { swim: 5 }, ogre: { pace: 0.75, swim: 5 }, giant: { pace: 0.75, swim: 10 }, 'golem-head': {}, 'dragon-head': { fly: 64 }, 'bat-wing': { fly: 48 }, imp: { fly: 32 }, fairy: { fly: 24 },
  }, FOLK = { ride: 1, ship: 1 }, HOOVES = { ship: 1, pace: 0.75 };
  T.gait = (q) => { const f = q.face || {}, s = q.pc ? { id: q.pc.species } : MA.Species.forNpc(f); let id = s && s.id; for (let i = 0; i < 6 && id && id !== 'centaur' && (MA.Species.get(id) || {}).basedOn; i++) id = MA.Species.get(id).basedOn; return Object.assign({ pace: 1, swim: 0 }, (!q.pc && GAIT[f.type]) || (id === 'centaur' ? HOOVES : FOLK)); };
  // for a whole party: { ride: may take horses, own: true when somebody can't go aboard a ship, go: for T.plan, null for the usual way of people }
  T.gaitOf = (who) => {
    const all = who.map(T.gait); if (!all.length) return { ride: true, own: false, go: null }; if (all.every((g) => g.fly)) return { ride: false, own: true, fly: true, go: { fly: Math.min(...all.map((g) => g.fly)), pace: 1, swim: 0 } };
    const feet = all.filter((g) => !g.fly), pace = Math.max(...feet.map((g) => g.pace)), own = feet.some((g) => !g.ship), pays = feet.some((g) => g.ship) ? 1 : 0; return { ride: feet.every((g) => g.ride), own, pace, go: own ? { pace, swim: Math.min(...feet.map((g) => (g.ship ? 2 : g.swim))), pays } : pace !== 1 ? { pace, ship: 1 } : null };
  };
  T.can = (o) => !!o && !o.away && !o.beast && (P.isPc(o) || SP.is(o));
  T.onMap = () => { const w = world(), out = []; for (const m of w.markers) if (T.can(m)) out.push(T.who(m, w.markers)); for (const s of w.settlements) { const t = s.townId && w.towns[s.townId]; if (t) for (const o of t.objects) if (T.can(o)) out.push(T.who(o, t.objects, s)); } return out.sort((a, b) => !!b.pc - !!a.pc); };
  // people of the settlements who have not been put on the map
  T.residents = () => { const w = world(), put = new Set(T.onMap().map((q) => q.o.from).filter(Boolean)), gone = T.awayKeys(w), out = []; for (const n of MA.Kin.graph(w).nodes.values()) if (n.s && !n.away && !n.road && !n.rec.dead && n.rec.age !== 'child' && !put.has(n.key) && !gone.has(n.key)) out.push({ key: n.key, name: (n.leader ? MA.Leaders.fullName(n.rec) : n.rec.name) || 'Someone', sub: `${n.leader ? MA.Leaders.role(w, n.rec) : n.rec.role || 'Lives'} in ${n.s.name}`, face: n.rec, node: n, at: { x: n.s.x, y: n.s.y, id: n.s.id, name: n.s.name } }); return out; };
  const tokenFor = (q) => { // the marker that goes on the road
    if (q.o && !q.stl) return q.o; const own = q.pc ? P.face(q.pc) : copy(q.node ? q.node.rec : Object.assign({}, q.o, { x: undefined, y: undefined, kind: undefined, spawned: undefined })); const m = { id: U.uid('mk'), type: 'being', name: q.name, icon: own.type || 'meeple', x: q.at.x, y: q.at.y, notes: '', color: q.pc ? '#2f5f8a' : own.color || '#2f5f8a', hidden: !!(q.o && q.o.hidden), who: own };
    if (q.node) m.from = q.node.key; else if (q.o.from) m.from = q.o.from; if (q.pc) m.pc = q.pc.id; if (q.o) q.box.splice(q.box.indexOf(q.o), 1); return m;
  };

  // ---------------------------------------------------------------- setting off
  // who: from T.onMap or T.residents. trip: from T.plan. pay: take the tolls from the purses of player characters
  T.begin = async (who, trip, pay) => {
    const a = app(), w = world(), group = who.length > 1 ? U.uid('grp') : '', far = trip.to.map !== w.id; a.worldEd.checkpoint(); const gp = trip.tolls.reduce((n, q) => n + q[1], 0);
    for (const q of who) {
      const m = tokenFor(q), t = Object.assign(copy(trip), { id: U.uid('trip'), group }); delete t.tolls; delete t.crosses; if (q.pc) { if (pay && gp) q.pc.cp = Math.max(0, (q.pc.cp || 0) - gp * 100); note(q.pc, t, { n: trip.from.name, id: trip.from.id, map: w.id, m: w.name, go: 1 }, 0); }
      if (!far) { t.gone = 0; m.trip = t; delete m.status; m.x = trip.from.x; m.y = trip.from.y; if (!w.markers.includes(m)) w.markers.push(m); continue; }
      const at = w.markers.indexOf(m); if (at >= 0) w.markers.splice(at, 1); t.start = data().cal; t.mod = Date.now(); t.m = copy(m); delete t.m.trip; if (q.pc) { t.pc = copy(q.pc); w.party.pcs = w.party.pcs.filter((p) => p.id !== q.pc.id); if (!w.party.pcs.length) delete w.party; } delete data().homes[m.id]; data().trips.push(t);
    }
    if (far) { const D = data(); if (D.at[w.id] == null) D.at[w.id] = D.cal; for (const l of trip.legs) if (l.map && D.at[l.map] == null) D.at[l.map] = D.cal; save(); }
    const ed = a.ed; if (ed.sel && !ed.getSel()) ed.select(null); MA.Known.forget(); W.log(w, 'boot-prints', `${names(who)} ${who.length > 1 ? 'set' : 'sets'} off for ${trip.to.name}.`, trip.from, who.every((q) => q.o && q.o.hidden) ? { hid: 1 } : {}); settle(); a.changed(); UI.refreshPanel(); if (far) await a.saveNow(); tell();
  };
  const names = (l) => { const n = l.map((q) => q.name); return n.length < 2 ? n[0] : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1]; };

  // ---------------------------------------------------------------- the road itself
  const note = (pc, t, e, d) => { const n = { j: `${t.from.name} to ${t.to.name}`, t: t.id, d: Math.floor(d) + 1, n: e.n }; for (const k of ['id', 'map', 'm', 'x', 's', 'go', 'end', 'mk']) if (e[k]) n[k] = e[k]; pc.trail = (pc.trail || []).concat(n).slice(-400); };
  // write down what they have passed since last time
  const jot = (t, pc, d) => { let i = 0, n = t.noted || 0; for (const l of t.legs) for (const e of l.by) { if (i++ < n) continue; if (e.t > d) { return; } t.noted = i; if (pc) note(pc, t, { n: e.n, id: e.id, map: l.map, m: l.name, x: e.x, s: e.s, mk: e.m }, e.t); } };
  const pcOf = (t, m) => t.pc || (m && m.pc && P.get(m.pc)) || null;
  const arrive = (w, t, m) => { const pc = pcOf(t, m), hid = m.hidden ? { hid: 1 } : {}; if (pc) note(pc, t, { n: t.to.name, id: t.to.id, map: t.to.map, m: w.name, end: 1 }, t.days); W.log(w, 'position-marker', `${m.name} ${t.back ? 'is back in' : 'arrives in'} ${t.to.name}.`, t.to, hid); toast(`${m.name} ${t.back ? 'is back in' : 'has arrived in'} ${t.to.name}.`, 'info', 5000); };
  // people walking on the open map
  const walk = (w, hours) => {
    let moved = false; for (const m of w.markers.slice()) { const t = m.trip; if (!t || m.type !== 'being') continue; moved = true; const was = spot(t);
      if (Math.hypot(was.x - m.x, was.y - m.y) > 0.3) { const l = lay(w, m, t.to, { horse: t.horse, go: t.go, to: t.to.id }); if (!l || l.far) { delete m.trip; toast(`${m.name} finds no way on to ${t.to.name} and stops.`); continue; } delete l.tolls; Object.assign(t, { legs: [l], days: l.b, miles: l.miles, gone: 0, noted: 0 }); } // moved by hand: a new way from there
      t.gone = Math.min(t.days, t.gone + hours / 24); const p = spot(t); m.x = p.x; m.y = p.y; jot(t, pcOf(t, m), t.gone); if (t.gone >= t.days - 1e-6) { m.x = t.to.x; m.y = t.to.y; delete m.trip; arrive(w, t, m); home(w, m); } } return moved;
  };
  // somebody who lives here and comes back to their own settlement needs no token any more
  const home = (w, m) => { if (!m.from || m.pc) return; const n = MA.Kin.graph(w).nodes.get(m.from), s = n && n.s; if (s && Math.hypot(s.x - m.x, s.y - m.y) < 0.6) { w.markers.splice(w.markers.indexOf(m), 1); const ed = app().worldEd; if (ed.sel && ed.sel.id === m.id) ed.select(null); } };

  // ---------------------------------------------------------------- the clock that all maps share
  let last = null, still = false; // last: { w, h } the open map's clock as it was last seen. still: while a map catches up, nobody else moves
  const hours = (w) => (w.war ? w.war.hours : 0), rebase = () => { const w = world(); last = w ? { w, h: hours(w) } : null; };
  const sync = () => { const w = world(); if (!w) return false; if (!last || last.w !== w) { rebase(); return false; } const d = hours(w) - last.h; if (!d) return false; last.h = hours(w); const D = data(); if (!D.trips.length && !Object.keys(D.homes).length) return false; const step = D.at[w.id] == null || D.at[w.id] === D.cal; D.cal = Math.max(0, D.cal + d); if (step) D.at[w.id] = D.cal; else D.at[w.id] += d; saveSoon(); return true; };
  const FIELDS = ['name', 'icon', 'notes', 'color', 'hidden', 'who', 'scale'];
  // puts every traveller who is on the open map where they belong, and lets the ones who have arrived in
  const settle = T.settle = () => {
    const w = world(), D = data(); if (!w) return false; let moved = false, landed = false; const stand = new Map(); for (const m of w.markers) if (m.away) stand.set(m.away, m);
    for (const t of D.trips.slice()) {
      const d = T.gone(t), p = spot(t, d), m = stand.get(t.id); if (m) for (const k of FIELDS) if (k in m) t.m[k] = m[k]; else delete t.m[k]; jot(t, t.pc, d);
      if (d >= t.days - 1e-6) { if (t.to.map === w.id) { land(w, t); landed = true; } else if (m) { w.markers.splice(w.markers.indexOf(m), 1); moved = true; } stand.delete(t.id); continue; }
      if (p.leg.map === w.id) { if (m) { if (m.x !== p.x || m.y !== p.y) { m.x = p.x; m.y = p.y; moved = true; } } else { w.markers.push(Object.assign({}, t.m, { x: p.x, y: p.y, away: t.id, lock: 'pos' })); moved = true; } stand.delete(t.id); }
    }
    for (const m of stand.values()) { w.markers.splice(w.markers.indexOf(m), 1); moved = true; } if (moved || landed) { const ed = app().worldEd; if (ed && ed.sel && !ed.getSel()) ed.select(null); if (landed) { app().changed(); save(); tell(); } } return moved || landed;
  };
  const land = (w, t, at) => {
    const D = data(), to = at || t.to, m = Object.assign({}, t.m, { x: to.x, y: to.y }); delete m.away; delete m.lock; delete m.trip; w.markers = w.markers.filter((q) => q.away !== t.id && q.id !== m.id); D.trips = D.trips.filter((q) => q !== t); if (!at) arrive(w, t, m); w.markers.push(m);
    if (t.pc) { w.party = w.party || { pcs: [] }; if (!w.party.pcs.some((p) => p.id === t.pc.id)) w.party.pcs.push(t.pc); if (MA.Species.keepInWorld) MA.Species.keepInWorld(t.pc.species); } const orig = t.orig || t.from.map; if (orig === w.id) delete D.homes[m.id]; else D.homes[m.id] = { name: m.name, map: w.id, mapName: w.name, pc: t.pc ? t.pc.id : undefined, from: m.from, orig, mod: Date.now() }; if (orig === w.id) home(w, m); if (D.at[w.id] == null) D.at[w.id] = D.cal; MA.Known.forget();
  };
  const here = (w, t) => (t.pc ? !!(w.party && w.party.pcs.some((p) => p.id === t.pc.id)) : w.markers.some((m) => m.id === t.m.id && !m.away));
  // the keys of people who live on this map and are away from it (js/here.js leaves them out)
  T.awayKeys = (w) => { const D = data(), out = new Set(); for (const t of D.trips) if (t.m.from && (t.orig || t.from.map) === w.id) out.add(t.m.from); for (const q of Object.values(D.homes)) if (q.from && q.orig === w.id && q.map !== w.id) out.add(q.from); return out; };

  // ---------------------------------------------------------------- calling them back
  // every journey under way: { t, m, name, far }
  T.all = () => { const w = world(); return data().trips.map((t) => ({ t, m: t.m, name: t.m.name, far: true })).concat(w.markers.filter((m) => m.trip).map((m) => ({ t: m.trip, m, name: m.name, far: false }))); };
  T.of = (m) => (m && m.trip ? { t: m.trip, m, name: m.name, far: false } : m && m.away ? T.all().find((q) => q.t.id === m.away) || null : null);
  // how: 'turn' walks back the way they came, 'now' puts them back where they set off, 'here' brings them to a place on the open map
  T.recall = async (q, how, place) => {
    const a = app(), w = world(), { t, m, far } = q, d = T.gone(t); a.worldEd.checkpoint();
    if (how === 'turn') { const p = spot(t, d), legs = back(t, d); const at = !p.leg.map ? 'the open road' : p.k === 1 ? 'the sea' : (p.leg.map === w.id && (placeAt(w, p.x, p.y) || {}).name) || 'the road'; Object.assign(t, { legs, days: Math.max(0.01, d), miles: legs.reduce((s, l) => s + l.miles, 0), orig: t.orig || t.from.map, to: t.from, from: { map: p.leg.map, name: at, x: p.x, y: p.y }, noted: 0, back: 1 }); if (far) { t.start = data().cal; t.mod = Date.now(); } else t.gone = 0; }
    else if (!far) { m.x = (place || t.from).x; m.y = (place || t.from).y; delete m.trip; home(w, m); }
    else if (how === 'here' || t.from.map === w.id) land(w, t, place || t.from);
    else { Object.assign(t, { legs: [{ map: t.from.map, name: '', a: 0, b: 0, miles: 0, pts: [[t.from.x, t.from.y], [t.from.x, t.from.y]], t: [0, 0], k: [0], by: [] }], days: 0, miles: 0, orig: t.orig || t.from.map, to: t.from, back: 1, start: data().cal, mod: Date.now() }); }
    if (far) save(); settle(); a.changed(); UI.refreshPanel(); tell();
  };
  T.forget = (id) => { const D = data(); D.trips = D.trips.filter((t) => t.id !== id); save(); settle(); tell(); };
  T.pc = (id) => { const t = data().trips.find((q) => q.pc && q.pc.id === id); return t ? t.pc : null; };

  // ---------------------------------------------------------------- hooks
  wrap(W, 'advance', function (base, w, h) { const r = base(w, h); if (w === world()) { const a = walk(w, h); let b = false; if (!still) { sync(); b = data().trips.length ? settle() : false; } if (a || b) { WU.redraw = true; if (!WU.running) app().requestRender(); tell(); } } return r; });
  wrap(W, 'setBack', function (base, w) { const r = base(w); rebase(); return r; });
  wrap(WU, 'timely', function (base, w) { return base(w) || !!(w && (data().trips.length || w.markers.some((m) => m.trip))); });
  wrap(P, 'get', function (base, id) { return base(id) || T.pc(id); }); P.on(() => { for (const t of data().trips) if (t.pc) { t.m.name = t.pc.name; t.m.who = P.face(t.pc); } if (data().trips.length) saveSoon(); });
  wrap(P, 'find', function (base, pc) { const q = T.all().find((x) => x.far && x.t.pc && x.t.pc.id === pc.id); return q ? T.goTo(q) : base(pc); }); wrap(P, 'arm', function (base, pc) { if (T.pc(pc.id)) { toast(`${pc.name} is on a journey. Call them back first.`); return undefined; } return base(pc); });
  const WE = MA.WorldEditor.prototype;
  // everybody between maps is part of an undo step: only the open map can send people off or let them in
  wrap(WE, 'snap', function (base) { const s = base(); s.vec = s.vec.slice(0, -1) + ',"travel":' + JSON.stringify(Object.assign({}, data(), { done: undefined, seen: undefined })) + '}'; return s; });
  wrap(WE, 'restore', function (base, s) {
    const r = base(s), v = JSON.parse(s.vec).travel; this.world.markers = this.world.markers.filter((m) => !m.away); if (v) store = Object.assign(v, { done: data().done, seen: data().seen }); rebase(); settle(); save(); tell(); this.app.requestRender(); return r;
  });
  wrap(WE, 'resize', function (base, nW, nH) { const w = this.world, dx = Math.floor((nW - w.W) / 2), dy = Math.floor((nH - w.H) / 2), r = base(nW, nH), mv = (t) => { for (const q of [t.from, t.to]) if (q.map === w.id) { q.x += dx; q.y += dy; } for (const l of t.legs) if (l.map === w.id) l.pts = l.pts.map((p) => [p[0] + dx, p[1] + dy]); }; for (const m of w.markers) if (m.trip) mv(m.trip); for (const t of data().trips) mv(t); save(); settle(); return r; });
  // on opening a map: old copies go, travellers who are here come in, and its clock may have fallen behind
  const opened = () => { const a = app(), w = world(); w.markers = w.markers.filter((m) => !m.away); rebase(); const D = data(); for (const t of D.trips.slice()) if (here(w, t)) { D.trips.splice(D.trips.indexOf(t), 1); saveSoon(); toast(`${t.m.name} is on this map again, so their journey has ended.`); } settle(); a.requestRender(); if (T.behind() >= 24 && T.askClock) setTimeout(() => { if (world() === w) T.askClock(); }, 700); };
  // hours that have gone by since this map's clock was last in step
  T.behind = () => { const w = world(), D = data(), at = w ? D.at[w.id] : null; return at == null || (!D.trips.length && !Object.keys(D.homes).length) ? 0 : Math.max(0, D.cal - at); };
  T.catchUp = (run) => { const w = world(), D = data(), n = T.behind(); if (run && n) { app().worldEd.checkpoint(); still = true; try { W.advance(w, n); } finally { still = false; } D.at[w.id] = D.cal; rebase(); settle(); app().changed(); WU.bar(); } D.at[w.id] = D.cal; rebase(); save(); };
  const boot = () => { const a = app(); if (!a) return; wrap(a, 'setWorld', function (base, w) { const r = base(w); try { opened(); } catch (e) { console.error(e); } return r; }); if (a.world) opened(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(boot, 0)); else setTimeout(boot, 0);
  wrap(MA.storage, 'deserialize', function (base, s) { const w = base(s); if (w && w.markers) w.markers = w.markers.filter((m) => !m.away); return w; });
  // ---------------------------------------------------------------- the worlds folder: one file with everybody between maps, from every computer that uses it
  const readFile = (f) => (f && f.kind === 'travellers' ? Object.assign(blank(), f, { trips: (f.trips || []).filter((t) => t && t.id && t.m && t.from && t.to && Array.isArray(t.legs) && t.legs.length) }) : null);
  // the file and what is kept here in one, with the file's hours turned into ours. For each journey and home the latest word counts
  const mix = (f, D) => {
    const off = D.cal - f.cal, out = { cal: D.cal, at: {}, trips: [], homes: {}, done: Object.assign({}, f.done) }; for (const [k, v] of Object.entries(D.done)) out.done[k] = Math.max(v, out.done[k] || 0); for (const [k, v] of Object.entries(f.at)) out.at[k] = v + off;
    const lives = (k, q) => (q.mod || 1) > (out.done[k] || 0), trips = new Map(), mine = f.savedAt === D.seen; for (const t of f.trips) if (lives(t.id, t)) trips.set(t.id, Object.assign(copy(t), { start: t.start + off }));
    for (const t of D.trips) { const q = trips.get(t.id), m = t.mod || 1, n = q ? q.mod || 1 : 0; if (lives(t.id, t) && (!q || m > n || (m === n && (mine || t.start <= q.start)))) trips.set(t.id, t); }
    const who = new Map(); for (const t of trips.values()) { const q = who.get(t.m.id); if (!q || (t.mod || 1) > (q.mod || 1)) who.set(t.m.id, t); } out.trips = [...who.values()];
    for (const H of [f.homes, D.homes]) for (const [id, q] of Object.entries(H)) if (lives('h:' + id, q) && !who.has(id) && (!out.homes[id] || (q.mod || 1) >= (out.homes[id].mod || 1))) out.homes[id] = q; return out;
  };
  // what to write there, or null when there is nobody to write about. id: the map that was written just before
  T.folderMerge = (prev, id) => { const D = data(), f = readFile(prev); if (!f && !D.trips.length && !Object.keys(D.homes).length) return null; track(); const o = mix(f || blank(), D); for (const [k, v] of Object.entries(D.at)) if (k === id || !(k in o.at)) o.at[k] = v; const savedAt = new Date().toISOString(); return { savedAt, text: JSON.stringify(Object.assign({ format: MA.storage.FORMAT, kind: 'travellers', app: 'D&D Map Builder', v: 1, savedAt }, o)) }; };
  T.folderSeen = (savedAt) => { data().seen = savedAt; };
  const mapsOf = (q) => (q.legs ? [q.from.map, q.to.map, q.orig, ...q.legs.map((l) => l.map)] : [q.map, q.orig]).filter(Boolean);
  // the maps that share travellers with this one. They belong together: with one new and one old copy somebody could be in both or in neither
  T.folderLinks = (file, id) => { const sets = [], out = new Set([id]); for (const D of [readFile(file), data()]) if (D) sets.push(...D.trips.map(mapsOf), ...Object.values(D.homes).map(mapsOf)); for (let n = 0; n !== out.size;) { n = out.size; for (const s of sets) if (s.some((m) => out.has(m))) for (const m of s) out.add(m); } out.delete(id); return [...out]; };
  // takes in the people of the file. fresh: the maps that were just loaded from the folder. The maps have the last word on who is in them
  T.folderTake = async (file, fresh) => {
    const f = readFile(file); if (!f) return 0; const D = data(), S = MA.storage; if (!D.trips.length && !Object.keys(D.homes).length) { D.cal = f.cal; D.at = {}; }
    const o = mix(f, D), have = new Set((await S.list()).map((m) => m.id)), near = new Set([...o.trips, ...D.trips].flatMap((t) => [t.from.map, t.to.map, t.orig]).filter((id) => have.has(id))), stay = []; for (const id of near) { try { stay.push(await S.load(id)); } catch (e) { console.warn(e); } }
    const settled = (t) => stay.some((w) => here(w, t)), old = new Set(D.trips.map((t) => t.id)), trips = o.trips.filter((t) => !settled(t) && (old.has(t.id) || have.has(t.from.map) || have.has(t.to.map))), taken = trips.filter((t) => !old.has(t.id)).length, on = new Set(trips.map((t) => t.m.id));
    for (const t of D.trips) if (!on.has(t.m.id) && !settled(t) && (t.pc || !t.m.from)) { trips.push(Object.assign(t, { mod: Date.now() })); on.add(t.m.id); } // ended elsewhere, but on no map here: nobody is dropped
    const homes = {}; for (const [id, q] of Object.entries(o.homes)) if (!on.has(id) && (D.homes[id] || have.has(q.map))) homes[id] = q; D.trips = trips; D.homes = homes; for (const id of fresh) if (id in o.at) D.at[id] = o.at[id]; D.seen = f.savedAt; save(); return taken;
  };

  // for the file that holds all planets and maps (js/globe/atlas.js). ids: what the maps in the file are called here
  T.forFile = () => { const D = data(); return D.trips.length || Object.keys(D.homes).length ? { cal: D.cal, trips: D.trips, homes: D.homes } : null; };
  T.fromFile = (f, ids) => { const D = data(), all = new Set(D.trips.map((t) => t.m.id).concat(Object.keys(D.homes))); let n = 0; for (const t of (f && Array.isArray(f.trips) ? f.trips : [])) { if (!t || !t.m || !Array.isArray(t.legs) || all.has(t.m.id) || !ids[t.from.map] || !ids[t.to.map]) continue; const q = copy(t); q.start = D.cal - (f.cal - t.start); for (const e of [q.from, q.to, ...q.legs]) if (e.map) e.map = ids[e.map] || e.map; if (q.orig) q.orig = ids[q.orig] || q.orig; D.trips.push(q); all.add(q.m.id); n++; } let live = 0; for (const [id, q] of Object.entries((f && f.homes) || {})) { if (!q || all.has(id) || !ids[q.map]) continue; D.homes[id] = Object.assign({}, q, { map: ids[q.map], orig: ids[q.orig] || q.orig }); live++; } if (n || live) { save(); settle(); } return n; };
})(window.MA);
