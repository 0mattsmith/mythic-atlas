/* D&D Map Builder - build a town from a drawn outline
   Draw the town's edge, draw its main streets, and the app fills the inside: side streets, a square, shops, homes,
   gardens and (if ticked) a wall with gates.
     town.polys   { kind: 'outline', points, plan }   the drawn edge. plan holds the choices made in its panel
     line/object/poly.fill   '<outline id>|<fingerprint>' on everything the app put there. Once something is changed by hand
                  its fingerprint no longer matches: it then belongs to the user, and filling again builds around it
   Streets are ordinary streets of the plan, so the world map's roads, the plan and the 3D view stay the same thing.
   Loads after town-crossings.js and draw-attach.js. */
'use strict';
(function (MA) {
  const U = MA.util, G = MA.geom, N = MA.names, W = MA.Water, UI = MA.ui, { h } = MA.dom, P = MA.Links && MA.Links.poly, TE = MA.TownEditor && MA.TownEditor.prototype; if (!TE || !P) return;
  const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, base, ...a); }; };
  const TO = MA.TownOutline = {};
  const r1 = (v) => Math.round(v * 10) / 10, pt = (p) => [r1(p[0]), r1(p[1])], groupOf = (l) => (MA.TOWN_LINES[l.kind] || {}).group;
  const isStreet = (l) => groupOf(l) === 'roads' && l.points && l.points.length > 1; const isSpan = (o) => o.type === 'bridge' || o.type === 'ford';
  const curve = (l) => (G.curvePts ? G.curvePts(l.points, l.closed) : l.points);
  const area = (pts) => { let a = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1]; return Math.abs(a / 2); };
  const middle = (pts) => { let a = 0, x = 0, y = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const c = pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1]; a += c; x += (pts[j][0] + pts[i][0]) * c; y += (pts[j][1] + pts[i][1]) * c; } return a ? [x / (3 * a), y / (3 * a)] : pts[0]; };
  const MIN_AREA = 6000, MOST = 600; // square feet an outline needs; buildings in one filling

  // ---------------------------------------------------------------- what the app made, and what has been changed since
  const print = (o) => U.hashStr((o.ink ? JSON.stringify(o.ink) : '') + (o.nm || o.stack || o.curve ? JSON.stringify([o.nm, o.stack, o.curve]) : '') + JSON.stringify(o.points ? [o.points, o.kind, o.width, o.name, o.color, o.closed, o.lore, o.secrets, o.notes]
    : [r1(o.x), r1(o.y), (o.rot || 0).toFixed(3), r1(o.w), r1(o.h), o.type, o.name, o.style, o.color, o.wallColor, o.owner, o.description, o.npcs, o.services, o.quests, o.notes, o.lore, o.secrets, !!o.hidden, !!o.interior])).toString(36);
  const isFill = (o, id) => { if (!o.fill || o.lock) return false; const [a, b] = o.fill.split('|'); return (!id || a === id) && b === print(o); };
  const lists = ['objects', 'lines', 'polys'];
  TO.all = (town) => (town.polys || []).filter((p) => p.kind === 'outline');
  TO.count = (town, p) => (town.objects || []).filter((o) => o.kind === 'building' && isFill(o, p.id)).length;
  // The people of buildings that are gone (a set of ids). Whoever lived and worked only there goes too; the others go home, or stay at work
  TO.moveOut = (town, gone) => {
    const folk = town.folk; if (!folk || !gone.size) return; for (const id of gone) delete folk.done[id];
    for (const q of Object.values(folk.who)) {
      const at = [q.home, q.work, q.at, q.runs].filter(Boolean); if (!at.some((id) => gone.has(id))) continue; const left = [q.home, q.work, q.runs].filter((id) => id && !gone.has(id));
      if (!left.length) { delete folk.who[q.id]; continue; }
      if (gone.has(q.runs)) { delete q.runs; Object.assign(q, { type: 'meeple', role: 'Townsperson' }); } // the shop is gone, but the family is still here
      if (gone.has(q.home)) q.home = ''; if (gone.has(q.work)) q.work = ''; if (gone.has(q.at)) q.at = left[0];
    }
  };
  TO.clear = (town, p) => {
    const gone = new Set(); for (const k of lists) town[k] = town[k].filter((o) => { if (!isFill(o, p.id)) return true; gone.add(o.id); return false; });
    TO.moveOut(town, gone);
    return gone.size;
  };

  // ---------------------------------------------------------------- the choices for one outline
  const baseOf = (type) => (MA.SETTLEMENTS[type] || {}).base || (MA.SETTLEMENTS[type] ? type : 'village');
  const DENSE = { sparse: { name: 'Spread out', block: 150, gap: [12, 34], miss: 0.12 }, normal: { name: 'Normal', block: 122, gap: [4, 13], miss: 0.03 }, packed: { name: 'Packed', block: 116, gap: [1.5, 4], miss: 0, back: true } };
  const CHOICES = [['side', 'Side streets'], ['market', 'Market'], ['tavern', 'Tavern / inn'], ['temple', 'Temple / shrine'], ['walls', 'Wall along the outline'], ['farms', 'Farms outside'], ['trees', 'Trees & gardens'], ['districts', 'Named districts']];
  TO.plan = (p, type) => { const d = MA.TownSetup.defaults(type), t = baseOf(type); const out = { density: ['city', 'fortified', 'port'].includes(t) ? 'packed' : ['farming', 'ruins'].includes(t) || type === 'hamlet' ? 'sparse' : 'normal' }; for (const [k] of CHOICES) out[k] = k === 'side' ? true : !!d[k]; return Object.assign(out, p && p.plan); };

  // ---------------------------------------------------------------- a quick way to ask how far the nearest street is
  const SB = 40;
  const makeNet = () => { const cells = new Map(); let n = 0; return {
    add(pts, half, id) { for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], s = { a, b, half, id, k: n++ }; for (let x = Math.floor(Math.min(a[0], b[0]) / SB); x <= Math.floor(Math.max(a[0], b[0]) / SB); x++) for (let y = Math.floor(Math.min(a[1], b[1]) / SB); y <= Math.floor(Math.max(a[1], b[1]) / SB); y++) { const c = x * 100003 + y; if (!cells.has(c)) cells.set(c, []); cells.get(c).push(s); } } },
    // nearest street centre line within R of a point: { d, x, y, half, id }. edge: measure to the side of the street instead
    near(x, y, R, skip, edge) { let best = null, bd = R; for (let i = Math.floor((x - R - 12) / SB); i <= Math.floor((x + R + 12) / SB); i++) for (let j = Math.floor((y - R - 12) / SB); j <= Math.floor((y + R + 12) / SB); j++) for (const s of cells.get(i * 100003 + j) || []) { if (s.id === skip) continue; const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1], l2 = dx * dx + dy * dy; const t = l2 ? U.clamp(((x - s.a[0]) * dx + (y - s.a[1]) * dy) / l2, 0, 1) : 0; const qx = s.a[0] + dx * t, qy = s.a[1] + dy * t, d = Math.hypot(x - qx, y - qy) - (edge ? s.half : 0); if (d < bd) { bd = d; best = { d, x: qx, y: qy, half: s.half, id: s.id }; } } return best; } }; };

  // ---------------------------------------------------------------- filling
  // Fills the outline and returns { homes, others, streets, auto } (auto: a main street had to be made). Whatever is already there stays.
  TO.fill = (town, stl, p, seed) => {
    const was = MA.Characters && MA.Characters.here; if (MA.Characters) MA.Characters.here = stl;
    try { TO.clear(town, p); const had = new Set(lists.flatMap((k) => town[k])); const res = build(town, stl, p, seed);
      if (MA.Folk && MA.Folk.settle) try { MA.Folk.settle(town, stl); } catch (e) { console.error(e); }
      for (const k of lists) for (const o of town[k]) if (!had.has(o) && !(isSpan(o) && o.auto)) o.fill = p.id + '|' + print(o);
      return res;
    } finally { if (MA.Characters) MA.Characters.here = was; }
  };

  // Builds inside one area of a town that already stands (js/reroll-town.js). part: { avoid: shapes to keep clear, specials: the shops and
  // landmarks to put back, homes: how many at most }. No centre, walls, farms, docks or wards are added
  TO.part = (town, stl, points, plan, seed, part) => { const was = MA.Characters && MA.Characters.here; if (MA.Characters) MA.Characters.here = stl; try { const res = build(town, stl, { id: 'gen', points, plan }, seed, part); if (MA.Folk && MA.Folk.settle) try { MA.Folk.settle(town, stl); } catch (e) { console.error(e); } return res; } finally { if (MA.Characters) MA.Characters.here = was; } };
  TO.fingerprint = print; TO.isFill = isFill; TO.isSpan = isSpan; TO.isStreet = isStreet; TO.curve = curve; TO.middle = middle; TO.area = area; TO.hull = hull;

  function build(town, stl, p, seed, part) {
    const type = stl.type, base = baseOf(type), V = (MA.TownGen.VARIANTS || {})[type] || {}, plan = TO.plan(p, type), D = DENSE[plan.density] || DENSE.normal, r = U.rng(seed >>> 0), nz = U.makeNoise(seed);
    const { W: TW, H: TH } = town, big = ['city', 'fortified'].includes(base), mid = ['town', 'port', 'castle'].includes(base), edge = p.points, ruined = base === 'ruins';
    let WC = null; if (town.waterMatch !== 'off') try { WC = MA.TownGen.worldContext(stl, TW, TH, {}); } catch (e) { console.error(e); }
    const inside = (x, y) => G.pointInPoly(x, y, edge), toEdge = (x, y) => G.distToPolyline(x, y, edge, true);
    // water, looked up from a grid: the plan's own answer, so rivers and shores drawn here and those from the world map count alike
    const C = 5, gw = Math.ceil(TW / C) + 1, gh = Math.ceil(TH / C) + 1, wetG = new Int8Array(gw * gh).fill(-1);
    const wet = (x, y) => { const i = Math.round(x / C), j = Math.round(y / C); if (i < 0 || j < 0 || i >= gw || j >= gh) return false; const k = j * gw + i; if (wetG[k] < 0) wetG[k] = W && W.townWaterAt(town, i * C, j * C) ? 1 : 0; return !!wetG[k]; };
    const wetNear = (x, y, d) => { if (wet(x, y)) return true; for (let a = 0; a < 8; a++) if (wet(x + Math.cos(a * 0.785) * d, y + Math.sin(a * 0.785) * d)) return true; return false; };
    const blocked = (x, y) => !!WC && WC.blocked(x, y);
    // only the dry part counts: how much there is, and where its middle lies
    const land = []; { const xs = edge.map((q) => q[0]), ys = edge.map((q) => q[1]); for (let y = Math.min(...ys) + 5; y < Math.max(...ys); y += 10) for (let x = Math.min(...xs) + 5; x < Math.max(...xs); x += 10) if (inside(x, y) && !wet(x, y)) land.push([x, y]); }
    const A = Math.max(1, land.length * 100), R = Math.sqrt(A / Math.PI), mean = (q) => [q.reduce((a, v) => a + v[0], 0) / q.length, q.reduce((a, v) => a + v[1], 0) / q.length]; let mc = land.length ? mean(land) : middle(edge);
    if (land.length && (!inside(mc[0], mc[1]) || wet(mc[0], mc[1]))) mc = land.reduce((a, q) => (Math.hypot(q[0] - mc[0], q[1] - mc[1]) < Math.hypot(a[0] - mc[0], a[1] - mc[1]) ? q : a)).slice(); const made = (o) => Object.assign({ id: U.uid('ln'), closed: false, name: '' }, o);

    // --- main streets: every street already drawn in here, and the roads the world map leads through
    const crossesIn = (l) => curve(l).some((q) => inside(q[0], q[1])); let auto = false;
    if (!town.lines.some((l) => isStreet(l) && crossesIn(l))) { auto = true; // none drawn: one straight through, the long way
      let best = null; for (let k = 0; k < 18; k++) { const a = k * Math.PI / 18, c = Math.cos(a), s = Math.sin(a), run = []; for (const g of [-1, 1]) { let d = 0; while (d < 3000) { const x = mc[0] + c * g * (d + 8), y = mc[1] + s * g * (d + 8); if (!inside(x, y) || wetNear(x, y, 10) || blocked(x, y)) break; d += 8; } run.push(d); } if (!best || run[0] + run[1] > best.len) best = { len: run[0] + run[1], c, s, run }; }
      if (best && best.len > 40) { const pts = []; const n = Math.max(2, Math.round(best.len / 110)); for (let i = 0; i <= n; i++) { const d = -best.run[0] + best.len * i / n, o = i && i < n ? (r() - 0.5) * 16 : 0; pts.push(pt([mc[0] + best.c * d - best.s * o, mc[1] + best.s * d + best.c * o])); } const kind = ruined || V.paths ? 'path' : big || mid ? 'road_main' : 'road'; town.lines.push(made({ kind, points: pts, width: MA.TOWN_LINES[kind].width })); } }
    // a street drawn over water is meant to cross it. Crossings that are there already stay as they are
    if (MA.TownCrossings && !auto && !part) try { const f = MA.TownCrossings.count(town).fords; MA.TownCrossings.lay(town, { bridges: 99, fords: f }, { strict: false, only: (c) => !c.here.length && !c.l.fromWorld && !c.l.fill && inside(c.x, c.y) }); } catch (e) { console.error(e); }
    const net = makeNet(), streets = []; const addStreet = (l, main) => { const pts = curve(l); streets.push({ l, pts, cum: P.cumLen(pts), half: (l.width || 10) / 2, main }); net.add(pts, (l.width || 10) / 2, l.id); };
    for (const l of town.lines) if (isStreet(l) || l.kind === 'canal') addStreet(l, true); const mains = streets.filter((s) => s.pts.some((q) => inside(q[0], q[1])));
    const walk = (st, step, f) => { const L = st.cum[st.cum.length - 1]; for (let s = 0; s <= L; s += step) { const q = P.at(st.pts, st.cum, s); if (inside(q[0], q[1])) f(q, s); } };

    // --- the heart of the town: where main streets meet, close to the middle
    let cx = mc[0], cy = mc[1], cAng = 0; { let best = 1e9; for (const st of mains) walk(st, 10, (q) => { if (wetNear(q[0], q[1], 24)) return; const d = Math.hypot(q[0] - mc[0], q[1] - mc[1]), o = net.near(q[0], q[1], 14, st.l.id), v = d - (o ? Math.min(90, R * 0.4) : 0) - st.half * 2; if (v < best) { best = v; cx = q[0]; cy = q[1]; cAng = q[2]; } }); }

    // --- everything standing, so nothing is built on top of it
    const grid = new Map(), GS = 60, cellsOf = (b, pad, f) => { const rr = Math.hypot(b.w || 8, b.h || 8) / 2 + pad; for (let i = Math.floor((b.x - rr) / GS); i <= Math.floor((b.x + rr) / GS); i++) for (let j = Math.floor((b.y - rr) / GS); j <= Math.floor((b.y + rr) / GS); j++) if (f(i * 100003 + j) === false) return; };
    const addGrid = (b) => cellsOf(b, 4, (k) => { if (!grid.has(k)) grid.set(k, []); grid.get(k).push(b); });
    const overlaps = (b, pad) => { let hit = false; const seen = new Set(); cellsOf(b, pad + 4, (k) => { for (const o of grid.get(k) || []) { if (seen.has(o)) continue; seen.add(o); if (G.rectsOverlap(b, o, pad)) { hit = true; return false; } } }); return hit; };
    for (const o of town.objects) if (o.kind === 'building' || o.kind === 'decor') addGrid(o);
    const areas = town.polys.filter((q) => q.kind === 'plaza' || q.kind === 'woods').concat(part ? part.avoid : []); // drawn squares and woods are kept clear

    // --- the wall, broken where there is water, with a gate on every street that leaves
    const wallLines = []; let wallPad = 0;
    if (plan.walls) { const own = V.walls && typeof V.walls === 'string' ? V.walls : null, kind = own || (['fortified', 'castle'].includes(base) ? 'castle_wall' : ['village', 'farming', 'mining'].includes(base) ? 'palisade' : 'stone_wall'), width = MA.TOWN_LINES[kind].width; wallPad = width / 2 + 4;
      const ring = []; let last = null; for (const q of G.simplify(edge.concat([edge[0]]), 5).slice(0, -1)) { if (last && Math.hypot(q[0] - last[0], q[1] - last[1]) < width * 2.5) continue; ring.push(q); last = q; }
      if (ring.length > 3 && Math.hypot(ring[0][0] - last[0], ring[0][1] - last[1]) < width * 2.5) ring.pop();
      const fine = []; ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10)); for (let k = 0; k < n; k++) fine.push({ q: [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n], corner: !k }); }); const dry = fine.map((f) => !wetNear(f.q[0], f.q[1], width / 2 + 3));
      if (dry.every(Boolean)) wallLines.push(made({ kind, points: ring.map(pt), width, closed: true }));
      else { const s0 = dry.indexOf(false), n = fine.length; let run = []; const end = () => { if (run.length > 4) wallLines.push(made({ kind, points: run.filter((f, i) => f.corner || !i || i === run.length - 1).map((f) => pt(f.q)), width })); run = []; }; for (let i = 1; i <= n; i++) { const k = (s0 + i) % n; if (dry[k]) run.push(fine[k]); else end(); } end(); }
      town.lines.push(...wallLines); }
    const wallNear = (x, y) => wallLines.some((l) => G.distToPolyline(x, y, l.points, l.closed) < wallPad); const oldWalls = town.lines.filter((l) => groupOf(l) === 'walls' && !wallLines.includes(l)).map((l) => [l.points, l.closed, (l.width || 6) / 2 + 3]);
    const nearOldWall = (x, y) => oldWalls.some(([q, c, d]) => G.distToPolyline(x, y, q, c) < d);

    // --- side streets: they branch off the ones there are, keep their distance, and stop at water, at the outline or at another street
    const obstacle = (x, y) => overlaps({ x, y, w: 14, h: 14, rot: 0 }, 1); const margin = wallPad ? wallPad + 14 : 9; let nSide = 0;
    const branch = (from, q, ang, gen) => { const step = 8, B = D.block, pts = [[q[0], q[1]]]; let x = q[0], y = q[1], a = ang, len = 0, joined = false; const top = B * (2.2 + r() * 2.6), bend = (r() - 0.5) * 0.012, sd = r() * 90;
      while (len < top) { a += bend + nz(sd, len / 90) * 0.035; const nx = x + Math.cos(a) * step, ny = y + Math.sin(a) * step; if (!inside(nx, ny) || toEdge(nx, ny) < margin || wetNear(nx, ny, 14) || blocked(nx, ny) || nearOldWall(nx, ny) || areas.some((o) => G.pointInPoly(nx, ny, o.points)) || (len > from.half + 10 && obstacle(nx, ny))) break;
        const o = net.near(nx, ny, B * 0.62, len < B * 0.62 ? from.l.id : null);
        if (o) { let t = Math.atan2(o.y - ny, o.x - nx) - a; while (t > Math.PI) t -= Math.PI * 2; while (t < -Math.PI) t += Math.PI * 2; if (o.d < step * 1.5 && Math.abs(t) < 1.5) { pts.push([o.x, o.y]); len += o.d; joined = true; break; } if (Math.abs(t) < 0.95) a += U.clamp(t * 0.2, -0.09, 0.09); else if (o.d < B * 0.52) break; }
        x = nx; y = ny; len += step; pts.push([x, y]); }
      if (len < Math.max(48, B * (joined ? 0.4 : 0.5))) return null; const keep = []; let run = 0; pts.forEach((v, i) => { if (i) run += Math.hypot(v[0] - pts[i - 1][0], v[1] - pts[i - 1][1]); if (!i || i === pts.length - 1 || (run >= 44 && len - (keep.length * 44) > 30)) { keep.push(pt(v)); run = 0; } });
      const kind = ruined || V.paths ? 'path' : big || mid ? (gen > 2 && !joined ? 'path' : 'road') : gen > 1 ? 'path' : base === 'village' || base === 'farming' ? 'path' : 'road'; const l = made({ kind, points: keep, width: MA.TOWN_LINES[kind].width }); town.lines.push(l); addStreet(l, false); const st = streets[streets.length - 1]; st.gen = gen; nSide++; return st; };
    if (plan.side) { let queue = mains.slice(); for (let gen = 1; gen <= 4 && queue.length; gen++) { const next = []; for (const st of queue) { let due = D.block * (0.3 + r() * 0.4); const at = [due, due + D.block * (r() - 0.5) * 0.5]; walk(st, 6, (q, s) => { [-1, 1].forEach((g, i) => { if (s < at[i] || nSide > 160) return; if (wetNear(q[0], q[1], 12)) return; const o = net.near(q[0], q[1], D.block * 0.5, st.l.id); if (o) return; const b = branch(st, q, q[2] + g * Math.PI / 2 + (r() - 0.5) * 0.22, gen); if (b) { next.push(b); at[i] = s + D.block * (0.95 + r() * 0.35); } else at[i] = s + 18; }); }); } queue = next; } }

    // --- putting buildings down
    const placed = []; const rough = (b, bt) => { if ((ruined || (V.ruined && r() < V.ruined)) && !['ancient_ruins', 'shrine'].includes(bt)) b.style = 'ruined'; };
    const put = (b) => { rough(b, b.type); placed.push(b); addGrid(b); town.objects.push(b); MA.Lore.fill(b, r); return b; };
    const fits = (b, o = {}) => { const pad = 4, probe = { ...b, w: b.w + pad, h: b.h + pad }, cs = G.rectCorners(probe), pts = [[b.x, b.y]]; cs.forEach((c, i) => { const q = cs[(i + 1) % 4], n = Math.max(2, Math.ceil(Math.hypot(q[0] - c[0], q[1] - c[1]) / 5)); for (let k = 0; k < n; k++) pts.push([c[0] + (q[0] - c[0]) * k / n, c[1] + (q[1] - c[1]) * k / n]); });
      for (const [x, y] of pts) { if (x < 8 || y < 8 || x > TW - 8 || y > TH - 8) return false; if (o.outside ? inside(x, y) : !inside(x, y)) return false; if ((!o.water && wet(x, y)) || blocked(x, y)) return false; if (!o.onRoad && net.near(x, y, 1, null, true)) return false; if ((wallLines.length && wallNear(x, y)) || nearOldWall(x, y)) return false; if (areas.some((q) => G.pointInPoly(x, y, q.points))) return false; }
      if (!o.onRoad && Math.max(b.w, b.h) > 50) for (let i = -1; i <= 1; i += 0.5) for (let j = -1; j <= 1; j += 0.5) { const c = Math.cos(b.rot), s = Math.sin(b.rot), x = b.x + i * b.w / 2 * c - j * b.h / 2 * s, y = b.y + i * b.w / 2 * s + j * b.h / 2 * c; if (net.near(x, y, 1, null, true) || (!o.water && wet(x, y))) return false; } // big ones could straddle a street without a corner on it
      return !overlaps(b, o.pad != null ? o.pad : 1.2); };
    const slots = []; for (const st of streets) walk(st, 7, (q) => { for (const g of [-1, 1]) slots.push({ x: q[0], y: q[1], a: q[2], g, half: st.half, d: Math.hypot(q[0] - cx, q[1] - cy) + (st.main ? 0 : 25) }); }); slots.sort((a, b) => a.d - b.d);
    const beside = (bt, s, w, hh, back) => { const b = MA.Town.newBuilding(bt, 0, 0, r, s.a); b.w = w; b.h = hh; const off = s.half + hh / 2 + back; b.x = r1(s.x - Math.sin(s.a) * s.g * off); b.y = r1(s.y + Math.cos(s.a) * s.g * off); return b; };
    const place = (bt, from = 0) => { const d = MA.BUILDINGS[bt], k = 0.9 + r() * 0.2, w = Math.round(d.w * k), hh = Math.round(d.h * k); const i0 = Math.floor(slots.length * from); for (let i = 0; i < slots.length; i++) { const s = slots[(i0 + i) % slots.length], b = beside(bt, s, w, hh, 3); if (fits(b)) return put(b); } return null; };
    const central = (bt, o = {}) => { const d = MA.BUILDINGS[bt]; for (const k of [1, 0.8, 0.6]) for (let i = 0; i < 26; i++) { const a = i * 2.39996, q = i ? 10 + i * R * 0.022 : 0, b = MA.Town.newBuilding(bt, r1(cx + Math.cos(a) * q), r1(cy + Math.sin(a) * q), r, cAng); b.w = Math.round((o.w || d.w) * k); b.h = Math.round((o.h || d.h) * k); if (fits(b, { onRoad: o.onRoad })) return put(b); } return null; };

    // --- gates, then the centre
    for (const l of wallLines) if (l.kind !== 'palisade') for (const st of streets) for (let i = 1; i < st.pts.length; i++) for (let j = 0; j < l.points.length - (l.closed ? 0 : 1); j++) { const a = l.points[j], b = l.points[(j + 1) % l.points.length], X = G.segIntersect(st.pts[i - 1], st.pts[i], a, b); if (!X) continue; const g = MA.Town.newBuilding('gate', r1(X[0]), r1(X[1]), r, Math.atan2(b[1] - a[1], b[0] - a[0])); g.w = Math.round(Math.max(40, st.half * 4.8)); g.h = Math.round(l.width * 2.2); if (overlaps(g, 0)) continue; put(g); g.style = 'stone'; g.name = N.place(r) + ' Gate'; }
    const there = (...ts) => town.objects.some((o) => o.kind === 'building' && !placed.includes(o) && ts.includes(o.type) && inside(o.x, o.y));
    if (part) { /* the centre stays as it is */ } else if (V.center) { if (!there(V.center)) { const c = central(V.center, { onRoad: V.center === 'town_square' }); if (c && V.centerName) c.name = V.centerName(stl, r); } }
    else if (['town', 'city', 'fortified', 'port'].includes(base)) { if (!there('town_square', 'market') && !areas.some((q) => q.kind === 'plaza' && inside(...middle(q.points)))) { const s = U.clamp(R * 0.42, 44, big ? 110 : 90), sq = central('town_square', { w: s, h: s, onRoad: true }); if (sq) sq.name = plan.market ? (big ? 'Grand ' : '') + 'Market Square' : 'Town Square'; } }
    else if (base === 'castle') { if (!there('fortress')) { const f = central('fortress'); if (f) f.name = 'Castle ' + stl.name; } }
    else if (ruined) { if (!there('ancient_ruins')) central('ancient_ruins'); } else if (!there('well')) central('well');

    // --- shops, inns, temples: more in a bigger outline, fewer in a small one, and none that are there already
    let list = V.specials ? V.specials(r).slice() : MA.TownGen.baseSpecials(base, r); const has = (...ts) => list.some((x) => ts.includes(x));
    if (!plan.market) list = list.filter((x) => x !== 'market'); else if (!has('market')) list.unshift('market'); if (!plan.tavern) list = list.filter((x) => x !== 'tavern' && x !== 'inn'); else if (!has('tavern', 'inn')) list.unshift('tavern'); if (!plan.temple) list = list.filter((x) => x !== 'temple' && x !== 'shrine'); else if (!has('temple', 'shrine')) list.push(big || mid ? 'temple' : 'shrine');
    for (const o of town.objects) if (o.kind === 'building' && !placed.includes(o)) { const i = list.indexOf(o.type); if (i >= 0) list.splice(i, 1); }
    const size = (MA.SETTLEMENTS[type] || MA.SETTLEMENTS.village).size, k = A / (Math.PI * (Math.min(size[0], size[1]) * 0.38) ** 2); const ONCE = ['market', 'fortress', 'noble_estate', 'magic_academy', 'ancient_ruins', 'wizard_tower', 'training_ground'];
    if (k < 0.7) { const first = ['tavern', 'market', 'shrine', 'temple']; list.sort((a, b) => first.includes(b) - first.includes(a)); list = list.slice(0, Math.max(2, Math.ceil(list.length * k * 1.2))); } else if (k > 1.4) list = list.concat(list.filter((x) => !ONCE.includes(x)).slice(0, Math.round((k - 1) * 5)));
    if (part) list = part.specials.slice();
    const LARGE = ['fortress', 'noble_estate', 'magic_academy', 'training_ground', 'temple', 'barracks', 'market']; list.sort((a, b) => (LARGE.includes(b) - LARGE.includes(a))); const OUT = { noble_estate: 0.45, training_ground: 0.6, barracks: 0.4, mansion: 0.3, stables: 0.45, guard_tower: 0.6, wizard_tower: 0.5, magic_academy: 0.3 };
    for (const t of list) if (MA.BUILDINGS[t]) place(t, OUT[t] ? OUT[t] * (0.7 + r() * 0.6) : part ? r() * 0.7 : 0);

    // --- homes, side by side along both sides of every street. Packed towns also build in the yards behind
    const mix = V.resMix || MA.TownGen.homeMix(base); const nSpecial = placed.length, most = part ? part.homes : MOST; let homes = 0;
    const HOMES = Object.keys(mix), sorted = streets.slice().sort((a, b) => b.main - a.main || (a.gen || 0) - (b.gen || 0));
    for (const row of D.back ? [0, 1] : [0]) for (const st of sorted) { const L = st.cum[st.cum.length - 1]; for (const g of [-1, 1]) { let s = 4 + r() * 8; while (s < L && homes < most) { const q0 = P.at(st.pts, st.cum, s); if (!inside(q0[0], q0[1])) { s += 8; continue; } const far = Math.hypot(q0[0] - cx, q0[1] - cy) / (R || 1); const m = {}; for (const t of HOMES) m[t] = mix[t] * (t === 'cottage' ? 0.5 + far : t === 'stone_house' || t === 'mansion' ? Math.max(0.25, 1.4 - far) : 1); const t = r.weighted(m), d = MA.BUILDINGS[t], z = 0.85 + r() * 0.3, w = Math.round(d.w * z), hh = Math.round(d.h * z); if (r() < D.miss) { s += w; continue; }
      const q = P.at(st.pts, st.cum, Math.min(L, s + w / 2)), b = beside(t, { x: q[0], y: q[1], a: q[2], g, half: st.half }, w, hh, row * 31 + 2 + r() * (D.gap[1] * 0.35)); if (fits(b)) { put(b); homes++; s += w + D.gap[0] + r() * (D.gap[1] - D.gap[0]); } else s += 5; } } }

    // --- docks where the outline meets open water
    const shoreAng = (x, y) => { let vx = 0, vy = 0; for (let a = 0; a < 16; a++) { const c = Math.cos(a * 0.3927), s = Math.sin(a * 0.3927); for (const d of [15, 35, 60]) if (wet(x + c * d, y + s * d)) { vx += c; vy += s; } } return Math.hypot(vx, vy) > 3 ? Math.atan2(vy, vx) : null; };
    const water = town.polys.filter((q) => q.kind === 'water' && !q.bog && !q.worldRiver && area(q.points) > 9000).map((q) => Object.assign(q.points.slice(), { holes: q.holes })); let seaAng = null;
    if (!part && water.length && (base === 'port' || V.docks || (V.coast && V.docks !== false))) { const docks = (V.docks || ['harbour', 'dock', 'dock', 'jetty']).slice(), spots = []; const ring = water.flatMap((q) => { const c = q.concat([q[0]]), cum = P.cumLen(c), out = []; for (let s = 0; s < cum[cum.length - 1]; s += 24) out.push(P.at(c, cum, s)); return out; }).filter((q) => q[0] > 20 && q[1] > 20 && q[0] < TW - 20 && q[1] < TH - 20 && (inside(q[0], q[1]) || toEdge(q[0], q[1]) < 45)).sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy));
      for (const q of ring) { if (!docks.length) break; const a = shoreAng(q[0], q[1]); if (a == null) continue; const bt = docks[0], d = MA.BUILDINGS[bt]; if (!spots.every((s) => Math.hypot(s[0] - q[0], s[1] - q[1]) > (s[2] + d.w) / 2 + 14)) continue; const b = MA.Town.newBuilding(bt, r1(q[0] + Math.cos(a) * d.h * 0.42), r1(q[1] + Math.sin(a) * d.h * 0.42), r, a - Math.PI / 2); if (!wet(q[0] + Math.cos(a) * d.h * 0.9, q[1] + Math.sin(a) * d.h * 0.9) || !wet(b.x, b.y) || b.x < 20 || b.y < 20 || b.x > TW - 20 || b.y > TH - 20 || overlaps(b, 1)) continue; if (seaAng == null) seaAng = a; put(b); if (bt === 'harbour') b.name = 'Harbour of ' + stl.name; spots.push([q[0], q[1], d.w]); docks.shift();
        for (let i = 0; i < 2; i++) { const x = q[0] + Math.cos(a) * (50 + r() * 60) + (r() - 0.5) * 60, y = q[1] + Math.sin(a) * (50 + r() * 60) + (r() - 0.5) * 60, o = { id: U.uid('ob'), kind: 'decor', type: 'boat', x: r1(x), y: r1(y), w: 26, h: 9, rot: r() * Math.PI, color: '' }; if (wetNear(x, y, 12) && wet(x, y) && x > 14 && y > 14 && x < TW - 14 && y < TH - 14 && !overlaps(o, 2)) { town.objects.push(o); addGrid(o); } } } }

    // --- fields and a mill just outside
    if (plan.farms) { const n0 = MA.Farms ? MA.Farms.start(stl) : null, n = n0 != null ? n0 : V.nFarms || (base === 'farming' ? 6 : base === 'village' ? 3 : 2), jobs = [...Array(n).fill('farm'), 'windmill']; for (const bt of jobs) { const d = MA.BUILDINGS[bt]; for (let i = 0; i < 70; i++) { const j = r.int(0, edge.length - 1), a = edge[j], b = edge[(j + 1) % edge.length], t = r(), x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t; const na = Math.atan2(b[1] - a[1], b[0] - a[0]), side = inside(x - Math.sin(na) * 6, y + Math.cos(na) * 6) ? -1 : 1, off = d.h / 2 + 14 + i * 1.5, o = MA.Town.newBuilding(bt, r1(x - Math.sin(na) * side * off), r1(y + Math.cos(na) * side * off), r, na); if (!fits(o, { outside: true, pad: 4 })) continue; put(o); if (bt === 'windmill') o.name = V.mill || N.place(r) + ' Mill'; break; } } }

    // --- trees, gardens and small things
    const decor = (t, x, y, w, hh, rot, color) => { const o = { id: U.uid('ob'), kind: 'decor', type: t, x: r1(x), y: r1(y), w: r1(w), h: r1(hh), rot: rot || 0, color: color || '' }; town.objects.push(o); addGrid(o); return o; };
    const free = (x, y, q) => x > 6 && y > 6 && x < TW - 6 && y < TH - 6 && !wetNear(x, y, q + 2) && !net.near(x, y, q + 1, null, true) && !overlaps({ x, y, w: q * 2, h: q * 2, rot: 0 }, 1) && !(wallLines.length && G.distToPolyline(x, y, wallLines[0].points, wallLines[0].closed) < q + wallPad) && !areas.some((a) => G.pointInPoly(x, y, a.points));
    const local = (b, ox, oy) => { const c = Math.cos(b.rot), s = Math.sin(b.rot); return [b.x + ox * c - oy * s, b.y + ox * s + oy * c]; };
    for (const b of placed.slice()) { const small = (t, ox, oy, w, hh, q) => { const [x, y] = local(b, ox, oy); if (free(x, y, q)) decor(t, x, y, w, hh, b.rot); };
      if (['trading_post', 'general_store', 'blacksmith'].includes(b.type)) small(r() < 0.5 ? 'crates' : 'barrels', b.w / 2 + 6, (r() - 0.5) * b.h * 0.5, 7, 7, 4); if (b.type === 'temple') for (let i = 0; i < 8; i++) small('grave', b.w / 2 + 9 + (i % 4) * 6, -b.h * 0.3 + Math.floor(i / 4) * 10, 4, 7, 2.5); if (b.type === 'farm') for (let i = 0; i < 3; i++) small('haybale', (r() - 0.5) * b.w * 0.8, b.h / 2 + 6, 6, 6, 3); }
    const mk = plan.market && (placed.find((b) => b.type === 'market') || placed.find((b) => b.type === 'town_square')); if (mk) { const cols = ['#b84a3a', '#2f6f9a', '#c9a227', '#5b8a3a', '#8a4a9a', '#d0703a']; for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, d = Math.max(mk.w, mk.h) / 2 + 12, x = mk.x + Math.cos(a) * d, y = mk.y + Math.sin(a) * d; if (inside(x, y) && free(x, y, 6)) decor('market_stall', x, y, 12, 9, a + Math.PI / 2, r.pick(cols)); } }
    if (big || base === 'town') for (const st of mains) if (st.half > 6) { let i = 0; walk(st, 58, (q) => { const g = i++ % 2 ? 1 : -1, x = q[0] - Math.sin(q[2]) * g * (st.half + 1.6), y = q[1] + Math.cos(q[2]) * g * (st.half + 1.6); if (!wetNear(x, y, 5) && !overlaps({ x, y, w: 3, h: 3, rot: 0 }, 0)) decor('lamppost', x, y, 4, 4, 0); }); }
    if (plan.trees) { const mixAt = (x, y, garden) => { const wm = WC && MA.TownGen.WORLD_MIX[WC.keyAt(x, y)]; return V.treeMix || (wm && (wm.hard || !garden) ? wm.mix : garden ? { fruit_tree: 3, bush: 4, oak_tree: 2, pine_tree: 0.5 } : { oak_tree: 5, pine_tree: 2, bush: 2, rock: 0.4 }); };
      const seedTrees = (n, tries, want, garden) => { let c = 0; for (let i = 0; i < tries && c < n; i++) { const x = r() * TW, y = r() * TH; if (!want(x, y) || (!garden && nz(x / 120, y / 120) < -0.05 && r() < 0.8)) continue; const t = r.weighted(mixAt(x, y, garden)), d = MA.DECOR[t]; if (!d) continue; const z = (garden ? 0.6 : 0.8) + r() * 0.45, w = d.w * z; if (!free(x, y, w / 2)) continue; decor(t, x, y, w, /rock|boulder/.test(t) ? d.h * z : w, r() * Math.PI * 2); c++; } };
      const mul = (V.trees || 1) * (WC ? WC.treeMul : 1); seedTrees(Math.min(260, Math.round(A / 2600 * Math.min(1.6, mul))), 5000, inside, true);
      if (!part && town.objects.filter((o) => /tree/.test(o.type) && !inside(o.x, o.y)).length < 12) seedTrees(Math.min(260, Math.round((TW * TH - A) / 7000 * mul)), 4000, (x, y) => !inside(x, y) && toEdge(x, y) > 14, false); }

    // --- wards
    if (plan.districts && A > 60000 && !town.polys.some((q) => q.kind === 'district' && inside(...middle(q.points)))) { const names = r() < 0.5 ? ['Market Ward', 'Temple Quarter', 'Noble District', 'Craftsmen\'s Row'] : ['Merchant Quarter', 'High Town', 'Lantern Ward', 'Tanners\' Row']; const n = A > 220000 ? 4 : 3, off = seaAng != null ? seaAng : r() * 6.28; if (seaAng != null) names[0] = 'The Docks'; let seeds = names.slice(0, n).map((_, i) => [mc[0] + Math.cos(off + i * Math.PI * 2 / n) * R * 0.5, mc[1] + Math.sin(off + i * Math.PI * 2 / n) * R * 0.5]);
      const share = () => { const out = seeds.map(() => []); for (const q of land) { let b = 0, bd = 1e9; seeds.forEach((s, i) => { const d = Math.hypot(q[0] - s[0], q[1] - s[1]); if (d < bd) { bd = d; b = i; } }); out[b].push(q); } return out; }; for (let i = 0; i < 6; i++) seeds = share().map((q, k) => (q.length ? mean(q) : seeds[k])); const parts = share();
      seeds.forEach((s, i) => { let q = edge; for (const o of seeds) if (o !== s) q = halfPlane(q, [(s[0] + o[0]) / 2, (s[1] + o[1]) / 2], [s[0] - o[0], s[1] - o[1]]); if (q.length > 2 && parts[i].length * 100 < area(q) * 0.88) q = hull(parts[i]); /* leave the open water out */ if (q.length > 2 && area(q) > 6000) town.polys.push({ id: U.uid('pl'), kind: 'district', points: q.map(pt), name: names[i], color: MA.DISTRICT_COLORS[(i * 3 + r.int(0, 7)) % MA.DISTRICT_COLORS.length] }); }); }
    // --- what makes this type of settlement special, and a secret for the DM
    if (part) return { homes, others: nSpecial, streets: nSide, auto };
    if (V.extra) try { V.extra({ town, r, W: TW, H: TH, cx, cy, R, stl, placed, water, seaAng, decorFree: (x, y, q) => inside(x, y) && free(x, y, q), addGrid, inWater: wet }); } catch (e) { console.error(e); }
    const poi = (t, x, y, name, notes, hidden) => town.objects.push({ id: U.uid('ob'), kind: 'poi', type: t, x: r1(x), y: r1(y), w: 8, h: 8, rot: 0, name, notes, hidden, color: '' });
    const tav = placed.find((b) => b.type === 'tavern'); if (tav) poi('quest', tav.x + tav.w * 0.3, tav.y - tav.h * 0.6, 'Notice Board', tav.quests || 'Help wanted!', false);
    for (let i = 0; i < 80; i++) { const x = r() * TW, y = r() * TH; if (!inside(x, y) || !free(x, y, 4)) continue; poi(ruined ? 'secret' : 'hidden', x, y, ruined ? 'Sealed Stairway' : r.pick(V.secrets || ['Smugglers\' Cache', 'Thieves\' Guild Entrance', 'Buried Shrine', 'Secret Tunnel']), 'Only the DM can see this. Players must discover it.', true); break; }
    return { homes, others: nSpecial, streets: nSide, auto, full: homes >= MOST };
  }
  // the part of a shape on one side of a line (through m, looking along n)
  function halfPlane(pts, m, n) { const v = (q) => (q[0] - m[0]) * n[0] + (q[1] - m[1]) * n[1], out = []; pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length], x = v(a), y = v(b); if (x >= 0) out.push(a); if ((x >= 0) !== (y >= 0)) { const t = x / (x - y); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } }); return out; }

  function hull(pts) { const q = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); const half = (l) => { const out = []; for (const v of l) { while (out.length > 1 && turn(out[out.length - 2], out[out.length - 1], v) <= 0) out.pop(); out.push(v); } out.pop(); return out; }; return half(q).concat(half(q.reverse())); }

  // ---------------------------------------------------------------- drawing it
  const EDGE = 'poly:outline', STREET = 'line:main_street'; const flow = (ed) => ed && ed.kind === 'town' && (ed.tool === EDGE || ed.tool === STREET);
  const newest = (ed) => { const a = TO.all(ed.town); return a.find((p) => p.id === ed._outline) || a[a.length - 1] || null; };
  const SECTION = { title: 'Draw the Settlement', items: [
    { id: EDGE, label: 'Town Outline', icon: 'vertical-banner', hint: 'Press and drag around the edge of the town, or click point by point and double-click to finish.' },
    { id: STREET, label: 'Main Street', icon: 'stone-path', hint: 'Press and drag to draw a main street, or click points and double-click. Then press Fill with buildings.' }] };
  wrap(TE, 'toolSections', function (base) { const s = base.call(this); s.splice(1, 0, { title: SECTION.title, items: SECTION.items.slice() }); return s; });
  wrap(TE, 'commitDraft', function (base) {
    const d = this.draft; if (!d || (d.kind !== 'outline' && d.kind !== 'main_street')) return base.call(this);
    if (d.kind === 'main_street') { const t = baseOf(this.stl.type); d.kind = ['city', 'fortified', 'town', 'port', 'castle'].includes(t) ? 'road_main' : 'road'; const n = this.town.lines.length; base.call(this); if (this.town.lines.length > n) { this.select(null); bar(); } return; }
    const m = 6, { W: TW, H: TH } = this.town; d.points = d.points.map((q) => [r1(U.clamp(q[0], m, TW - m)), r1(U.clamp(q[1], m, TH - m))]); if (d.free) d.points = G.simplify(d.points, 2.5); d.free = false;
    if (d.points.length < 3 || area(d.points) < MIN_AREA) { this.draft = null; MA.dom.toast('That outline is too small for a town. Draw a bigger loop.'); this.app.requestRender(); return; }
    const n = this.town.polys.length; base.call(this); if (this.town.polys.length === n) return; const p = this.town.polys[this.town.polys.length - 1]; p.color = ''; if (ticked && ticked.stl === this.stl) p.plan = ticked.plan; ticked = null; this._outline = p.id; this.sel = null; this.app.setTool(STREET);
  });
  wrap(TE, 'layerKeyForPoly', function (base, p) { return p.kind === 'outline' ? 'districts' : base.call(this, p); });
  // the outline is a working line: it shows while editing and stays off exports
  wrap(TE, 'drawPoly', function (base, ctx, p, z, opts) {
    if (p.kind !== 'outline') return base.call(this, ctx, p, z, opts); if ((opts && opts.export) || p.points.length < 3) return; const full = TO.count(this.town, p) > 0;
    ctx.save(); ctx.lineJoin = 'round'; ctx.beginPath(); p.points.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); if (!full) { ctx.fillStyle = 'rgba(160,60,30,0.07)'; ctx.fill(); } ctx.strokeStyle = full ? 'rgba(120,45,25,0.4)' : 'rgba(120,45,25,0.9)'; ctx.lineWidth = (full ? 1.5 : 2.5) / z; ctx.setLineDash([10 / z, 6 / z]); ctx.stroke(); ctx.restore();
  });
  // only the edge of an outline can be grabbed, so the streets, buildings and districts in it stay easy to reach
  wrap(TE, 'hitTest', function (base, x, y, mode) { const all = this.town && this.town.polys; if (!all || !all.some((p) => p.kind === 'outline')) return base.call(this, x, y, mode); const tol = 7 / this.view.cam.z; this.town.polys = all.filter((p) => p.kind !== 'outline' || G.distToPolyline(x, y, p.points, true) < tol); try { return base.call(this, x, y, mode); } finally { this.town.polys = all; } });
  wrap(TE, 'select', function (base, ...a) { this._filled = null; return base.apply(this, a); });
  wrap(TE, 'setTool', function (base, t) { this._filled = null; if (t === EDGE || t === STREET) this.sel = null; /* or its handles would catch the first stroke */ return base.call(this, t); });
  wrap(TE, 'open', function (base, ...a) { this._outline = this._filled = null; return base.apply(this, a); });

  TO.run = (ed, p) => {
    ed.checkpoint(); const again = TO.count(ed.town, p) > 0, res = TO.fill(ed.town, ed.stl, p, (Math.random() * 1e9) | 0); ed._outline = p.id; ed.sel = null; ed.app.setTool('select'); ed._filled = p.id; ed.app.changed(); UI.refreshPanel(); // the panel stays, without handles all over the new town
    const n = res.homes + res.others; MA.dom.toast(!n ? 'There was no room for buildings in there. Draw a bigger outline, or move it off the water.' : `${again ? 'Filled again' : 'Filled'}: ${n} buildings and ${res.streets} side street${res.streets === 1 ? '' : 's'}.${res.auto ? ' You had no main street in there, so one was added.' : ''}${res.full ? ' That is the most one outline can hold.' : ''} Ctrl+Z to undo.`); return res;
  };
  // start drawing in the open town
  TO.start = (ed) => { if (!ed || ed.kind !== 'town') return; ed.sel = null; ed.app.setTool(EDGE); };

  // ---------------------------------------------------------------- the steps, above the map
  function bar() {
    const stage = document.getElementById('stage'), ed = MA.app && MA.app.ed; let e = document.getElementById('outline-bar'); if (!flow(ed) || MA.app.mode !== 'town') { if (e) e.remove(); return; } if (!stage) return; if (!e) { e = h('div', { id: 'outline-bar', role: 'status' }); stage.appendChild(e); }
    const p = newest(ed), drawing = ed.tool === EDGE, n = p ? ed.town.lines.filter((l) => isStreet(l) && (!l.fill || l.fill.startsWith('gen|')) && curve(l).some((q) => G.pointInPoly(q[0], q[1], p.points))).length : 0;
    e.innerHTML = ''; const step = (i, t, on, done) => h('button', { type: 'button', class: 'ob-step' + (on ? ' on' : '') + (done ? ' done' : ''), 'aria-current': on ? 'step' : null, onclick: () => MA.app.setTool(i === 1 ? EDGE : STREET) }, h('b', {}, done && !on ? '✓' : String(i)), t);
    e.append(h('div', { class: 'ob-row' }, step(1, 'Outline', drawing, !!p), step(2, 'Main streets', !drawing, n > 0), h('button', { type: 'button', class: 'btn primary', disabled: !p, onclick: () => TO.run(ed, p) }, 'Fill with buildings'), h('button', { type: 'button', class: 'ob-x', title: 'Stop drawing', 'aria-label': 'Stop drawing', onclick: () => MA.app.setTool('select') }, '✕')),
      h('div', { class: 'ob-hint' }, drawing ? (p ? 'Drag to draw another outline, or go on to the main streets.' : 'Press and drag around the edge of the town. Letting go closes the loop.') : !p ? 'Draw the outline first.' : n ? `${n} main street${n === 1 ? '' : 's'} so far. Draw more, or fill the town.` : 'Drag to draw the main streets. Start or end them outside the outline to lead roads out of town.'));
  }
  if (!document.getElementById('to-style')) document.head.appendChild(h('style', { id: 'to-style' }, `@media(max-width:1480px){#outline-bar{top:62px!important}}#outline-bar{position:absolute;top:10px;right:12px;z-index:6;max-width:92%;padding:8px 10px;border-radius:6px;background:linear-gradient(#f8eed4,#ead8ae);border:2px solid #5a3b22;color:var(--ink);box-shadow:0 6px 18px rgba(0,0,0,.45);font-family:var(--serif)}
.ob-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:center}.ob-step{display:flex;align-items:center;gap:6px;padding:5px 10px 5px 6px;border:1px solid #a88a50;border-radius:14px;background:#fffaf0;color:var(--ink);font:14px var(--serif);cursor:pointer}.ob-step b{display:inline-grid;place-items:center;width:18px;height:18px;border-radius:50%;background:#c9ae78;color:#2a1d10;font-size:12px}.ob-step.on{background:#8a6a24;border-color:#5a3b22;color:#fff8e6}.ob-step.on b{background:#fff8e6}.ob-step.done b{background:#5b7a3a;color:#fff}.ob-x{border:0;background:none;font-size:15px;color:#5a3b22;cursor:pointer;padding:4px 6px}.ob-hint{margin-top:5px;font-size:13.5px;text-align:center}
.to-dens{display:flex;gap:4px;margin:4px 0 8px}.to-dens button{flex:1}.to-dens .on{background:#8a6a24;color:#fff8e6}.to-grid{display:grid;grid-template-columns:1fr 1fr;gap:2px 10px}`));

  // ---------------------------------------------------------------- the panel
  const head = (t, sub) => h('div', { class: 'p-head' }, h('div', { class: 'p-icon', html: MA.icon.svg('vertical-banner') }), h('div', {}, h('div', { class: 'p-title' }, t), h('div', { class: 'p-sub' }, sub)));
  TO.panel = (ed, p, inTool) => {
    const app = ed.app, el = h('div', { class: 'to-panel' }), plan = TO.plan(p, ed.stl.type), n = TO.count(ed.town, p); const set = (k, v) => { ed.checkpoint(); p.plan = Object.assign({}, p.plan, { [k]: v }); app.changed(); UI.refreshPanel(); };
    if (!inTool) el.appendChild(head('Town outline', n ? n + ' buildings filled in' : 'Not filled yet'));
    if (!inTool) el.appendChild(h('label', { class: 'fld' }, h('span', {}, 'Settlement type'), h('select', { onchange: (e) => { ed.stl.type = e.target.value; UI.updateBreadcrumb(); app.changed(); UI.refreshPanel(); } }, Object.entries(MA.SETTLEMENTS).map(([k, v]) => h('option', { value: k, selected: k === ed.stl.type }, v.name)))));
    el.append(h('div', { class: 'form-h' }, 'How close together'), h('div', { class: 'to-dens' }, Object.entries(DENSE).map(([k, d]) => h('button', { type: 'button', class: 'btn' + (plan.density === k ? ' on' : ''), 'aria-pressed': String(plan.density === k), onclick: () => set('density', k) }, d.name))));
    el.append(h('div', { class: 'form-h' }, 'Include'), h('div', { class: 'to-grid' }, CHOICES.map(([k, label]) => h('label', { class: 'fld chk' }, h('input', { type: 'checkbox', checked: plan[k], onchange: (e) => set(k, e.target.checked) }), h('span', {}, label)))));
    el.appendChild(UI.buttons([{ label: n ? 'Fill again, new layout' : 'Fill with buildings', primary: true, icon: 'perspective-dice-six-faces-random', action: () => TO.run(ed, p) }]));
    el.appendChild(h('p', { class: 'hint' }, 'Everything you placed or changed yourself stays, and the town is built around it.' + (n ? ' Drag the outline\'s points, change the main streets or the choices above, then fill again.' : '')));
    if (!inTool) el.appendChild(UI.buttons([{ label: 'Draw a main street', icon: 'stone-path', action: () => { ed._outline = p.id; ed.sel = null; app.setTool(STREET); } }, n ? { label: 'Empty it', action: () => { ed.checkpoint(); TO.clear(ed.town, p); app.changed(); UI.refreshPanel(); app.requestRender(); } } : null, { label: 'Remove outline', danger: true, icon: 'trash-can', action: () => { ed.sel = { type: 'poly', id: p.id }; ed.deleteSel(); } }].filter(Boolean)));
    return el;
  };
  wrap(UI, 'propsPanel', function (base, ed, ...a) {
    if (!ed || ed.kind !== 'town' || !ed.town || (ed.multiList && ed.multiList())) return base.call(this, ed, ...a); const o = ed.getSel(); if (o && ed.sel.type === 'poly' && o.kind === 'outline') return TO.panel(ed, o); if (!o && ed.tool === 'select' && ed._filled) { const p = TO.all(ed.town).find((q) => q.id === ed._filled); if (p) return TO.panel(ed, p); }
    const el = base.call(this, ed, ...a); if (o) return el; try { const info = el.querySelector('.tool-info'), p = newest(ed); if (flow(ed) && p && info) info.after(TO.panel(ed, p, true)); } catch (e) { console.error(e); } return el;
  });

  // ---------------------------------------------------------------- starting from the build window
  // extras ticked there wait for the outline, instead of going down on the empty map
  let drawn = null, ticked = null; wrap(MA.TownSetup, 'open', async function (base, ...a) { drawn = null; const o = await base.apply(this, a); if (o && o.outline) { drawn = a[0]; ticked = null; const keys = CHOICES.map((c) => c[0]).filter((k) => o[k]); if (keys.length) { ticked = { stl: a[0] }; ticked.plan = {}; for (const k of keys) { ticked.plan[k] = true; o[k] = false; } } } return o; });
  const go = (ed) => { if (!drawn || !ed || ed.stl !== drawn) return; drawn = null; TO.start(ed); };
  wrap(TE, 'regenerate', async function (base) { const r = await base.call(this); go(this); return r; });
  const boot = () => { const a = MA.app; if (!a) return; wrap(a, 'enterTown', async function (base, s) { const r = await base.call(this, s); if (this.mode === 'town') go(this.townEd); return r; }); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  wrap(UI, 'refreshPanel', function (base, ...a) { const r = base.apply(this, a); try { bar(); } catch (e) { console.error(e); } return r; });
})(window.MA);
