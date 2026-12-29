/* D&D Map Builder - vistas (the files and the saved data still say postcard): a painting of every settlement, how it looks from the hill outside, made from its own plan
   and the land around it. The painter itself is in js/postcard/ and loads when the first picture is needed.
   It uses the graphics card if the browser allows that, and paints the same picture without it if not (js/postcard/soft.js).

   Nothing has to be redrawn by hand. Every picture is kept under a key made from all that can be seen in it (key() below).
   When any of that changes the key changes, and a picture on screen paints itself again once the change has settled.
   Kept pictures live in a store of their own in the browser, not in the world file, and can always be painted again.

   settlement.postcard = { turn }   which of its best views was chosen with "Another view" (0 to 7, missing = the best)

   The painting is done by a worker (js/postcard/worker.js), so the app stays smooth meanwhile. If it fails, the card says so.

   Kept pictures of a world are fetched during the loading screen (P.preload). Missing ones are painted one by one while
   nobody touches the app (tend), so that they are there when somebody looks. A world that is opened for the first time gets
   a screen that paints them all (P.greet). All of that happens only while automatic painting is on (P.on), which it is not at
   first: then a settlement or realm offers Create Vista like everything else, and keeps the picture it has until it is asked for a new one.

   Hidden things are never painted, so the same card is right for the DM and for players. */
'use strict';
(function (MA) {
  const { h } = MA.dom, U = MA.util, UI = MA.ui, P = MA.Postcards = {};
  const N = P.NAME = { one: 'Vista', many: 'Vistas', a: 'vista', all: 'vistas' }; // what the app calls them, everywhere
  const VERSION = 3; // raise it when the painter changes, so that old pictures are painted again. The whole map has its own number, in V.key
  const NEAR = 34, KEEP = 300, STORE = 600, AHEAD = 120, VIEWS = 8, FILES = ['js/vendor/three.min.js', 'js/postcard/models.js', 'js/postcard/things.js', 'js/postcard/farms.js', 'js/postcard/land.js', 'js/postcard/grand.js', 'js/postcard/paint.js', 'js/postcard/soft.js', 'js/postcard/worker.js'];
  const world = () => MA.app && MA.app.world;

  // everything that is not a settlement (realms, waters, caves…) is described by js/vistas.js. Such a subject has .vista
  const V = () => MA.Vistas; P.VERSION = VERSION; P.CHANGED = `This ${N.a} can be painted again: the place or the painting style has changed.`;
  P.can = (s) => !!s && !!s.vista || !!s && !!MA.SETTLEMENTS[s.type] && !(MA.isCaveSettlement && MA.isCaveSettlement(s));
  P.planned = (w, s) => !!(s.townId && w.towns[s.townId]);

  // ---------------------------------------------------------------- painted by itself, or only when asked
  // The app setting is kept in this browser. A world can follow it (nothing saved) or say 'on' or 'off' itself: world.settings.vistas.
  const AUTO = 'ma:vista:auto', HINT = 'ma:vista:hint', get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, put = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* not kept */ } };
  P.appOn = () => get(AUTO) === '1';
  P.on = (w) => { const v = w && w.settings && w.settings.vistas; return v === 'on' || (v !== 'off' && P.appOn()); };
  const switched = (was) => { const w = world(); UI.refreshPanel(); look(); if (w && P.on(w) && !was) P.welcome(w); };
  P.setApp = (v) => { const was = P.on(world()); put(AUTO, v ? '1' : null); switched(was); };
  P.setWorld = (w, v) => { const was = P.on(w); if (v === 'on' || v === 'off') w.settings.vistas = v; else delete w.settings.vistas; MA.app.changed(); switched(was); };

  // ---------------------------------------------------------------- what a picture depends on
  const turnOf = (s) => (((s.vista ? s.turn : s.postcard && s.postcard.turn) || 0) % VIEWS + VIEWS) % VIEWS;
  const hash = () => { let a = 0x811c9dc5, b = 0x1b873593; const add = (v) => { v |= 0; a = Math.imul(a ^ v, 0x01000193); b = Math.imul(b ^ (v + (a >>> 13)), 0x5bd1e995); b ^= b >>> 15; }; return { num: (v) => add(Math.round((+v || 0) * 100)), text: (t) => { t = String(t == null ? '' : t); add(t.length + 977); for (let i = 0; i < t.length; i++) add(t.charCodeAt(i)); }, end: () => (a >>> 0).toString(36) + (b >>> 0).toString(36) }; };
  P.hash = hash;
  const ground = (w, s, o, full) => (o.type === 'farm' && s.type !== 'vista' && MA.Farms ? MA.Farms.ground(w, s, o, full) : o.type === 'crops' && MA.Farms ? { kind: 'patch', look: 'patch', grow: [MA.Farms.growth(w)[MA.util.hashStr(o.id) % 3]] } : null); // what a farm or a patch of crops looks like
  P.farmText = (w, s, o) => { const g = ground(w, s, o); return g ? g.kind + 3 + (g.kept ? 'k' : '') + (g.grow || []).join('') : ''; }; // for the keys
  P.key = (w, s, look) => { // look: the number of an older painter
    if (s.vista) return V().key(w, s, look);
    const H = hash(), t = s.townId && w.towns[s.townId]; for (const v of [look || VERSION, s.id, s.type, s.owner, s.wreck ? 1 : 0, turnOf(s), ...(MA.Decay && MA.Decay.sig(s) ? [MA.Decay.sig(s)] : []), ...(MA.Water.boggy && MA.Water.boggy(w, s) ? ['boggy'] : []), MA.Seasons ? MA.Seasons.sig(w) : '', w.W, w.H, w.seed]) H.text(v); H.num(s.x); H.num(s.y); { const q = P.shot(w, s); if (q.high) { H.text('day'); H.num(q.open); } } H.num(MA.ThroughRoads.frame(w, s, s.townId && w.towns[s.townId]).k);
    const points = (l) => { for (const p of l) { H.num(p[0]); H.num(p[1]); } };
    if (t) {
      H.text(t.terrain); H.num(t.W); H.num(t.H);
      for (const o of t.objects) { if (o.hidden || o.kind === 'npc' || o.kind === 'label') continue; H.text(o.type); if (o.type === 'bridge' && o.w > o.h) H.text('lying'); H.text(o.style); if (o.type === 'bridge' && o.style === 'rope') H.text('hung'); H.text(o.color); H.text(o.wallColor); if (o.type === 'lighthouse') { H.text(o.shape); H.text(o.finish); } for (const v of [o.x, o.y, o.w, o.h, o.rot, o.r, o.burnt ? 1 : 0, o.vacant ? 1 : 0]) H.num(v); const br = P.whole(w, s, t, o); if (br) { H.text('along'); for (const v of [br.x, br.y, br.h, br.rot]) H.num(v); } const hi = P.tall(w, s, t, o); if (hi) H.text(JSON.stringify(hi.high)); const g = P.farmText(w, s, o); if (g) H.text(g); }
      for (const l of t.lines || []) { if (l.hidden) continue; H.text(l.kind); H.text(l.color); H.num(l.width); H.num(l.closed ? 1 : 0); points(l.points); }
      for (const p of t.polys || []) { if (p.hidden) continue; H.text(p.kind); H.text(p.color); points(p.points); for (const q of p.holes || []) points(q); }
    }
    P.wildText(H, w, s); P.quayText(H, w, s, t, s.x, s.y, 8);
    // the land and the roads around it, as far as they matter in the picture
    const x0 = Math.max(0, Math.floor(s.x - NEAR)), x1 = Math.min(w.W - 1, Math.ceil(s.x + NEAR)), y0 = Math.max(0, Math.floor(s.y - NEAR)), y1 = Math.min(w.H - 1, Math.ceil(s.y + NEAR));
    for (let y = y0; y <= y1; y++) for (let x = x0, c = y * w.W + x0; x <= x1; x++, c++) H.num(w.terrain[c] * 7 + w.elev[c]);
    for (const l of w.lines) { if (l.hidden || !/road|path|trail|river|stream/.test(l.kind)) continue; if (l.points.some((p) => Math.abs(p[0] - s.x) < 8 && Math.abs(p[1] - s.y) < 8)) { H.text(l.kind); if (l.kind === 'river' && MA.Water.hillsOf && MA.Water.hillsOf(l)) H.text(MA.Water.hillsOf(l)); H.num(l.width); for (const p of l.points) if (Math.abs(p[0] - s.x) < 12 && Math.abs(p[1] - s.y) < 12) { H.num(p[0]); H.num(p[1]); } } }
    return H.end();
  };

  // ---------------------------------------------------------------- pictures that are kept
  const mem = new Map(); let dbp = null; // key -> image, the last used at the end
  const remember = (k, img) => { mem.delete(k); mem.set(k, img); if (mem.size > KEEP) mem.delete(mem.keys().next().value); return img; };
  const db = () => dbp || (dbp = new Promise((ok, no) => { if (!window.indexedDB) { no(new Error('no store')); return; } const q = indexedDB.open('dnd-map-builder-postcards', 1); q.onupgradeneeded = () => q.result.createObjectStore('cards', { keyPath: 'key' }).createIndex('at', 'at'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); q.onblocked = () => no(new Error('blocked')); }));
  const load = async (k) => { try { const d = await db(); return await new Promise((ok) => { const st = d.transaction('cards', 'readwrite').objectStore('cards'), q = st.get(k); q.onsuccess = () => { const r = q.result; if (r) st.put(Object.assign(r, { at: Date.now() })); ok(r ? r.blob : null); }; q.onerror = () => ok(null); }); } catch (e) { return null; } };
  const store = async (k, blob) => { try { kept.add(k); const d = await db(), st = d.transaction('cards', 'readwrite').objectStore('cards'); st.put({ key: k, blob, at: Date.now() }); const n = st.count(); n.onsuccess = () => { let over = n.result - STORE; if (over > 0) st.index('at').openCursor().onsuccess = (e) => { const c = e.target.result; if (c && over-- > 0) { c.delete(); c.continue(); } }; }; } catch (e) { /* it is painted again next time */ } };
  const picture = (blob) => new Promise((ok, no) => { const u = URL.createObjectURL(blob), im = new Image(); im.onload = () => { URL.revokeObjectURL(u); ok(im); }; im.onerror = () => { URL.revokeObjectURL(u); no(new Error('unreadable picture')); }; im.src = u; });

  // The last picture of every settlement and realm, so that it can still be shown after the place has changed: world and id -> key
  const LAST = 'ma:vista:last'; let lasts = null, saving = 0; const whose = (w, s) => w.id + ':' + s.id;
  const lastOf = (w, s) => { if (!lasts) { try { lasts = new Map(JSON.parse(get(LAST) || '[]')); } catch (e) { lasts = new Map(); } } return lasts.get(whose(w, s)); };
  const keepLast = (w, s, k) => { if ((s.vista && s.vista !== 'realm') || lastOf(w, s) === k) return; const q = whose(w, s); lasts.delete(q); lasts.set(q, k); while (lasts.size > STORE) lasts.delete(lasts.keys().next().value); clearTimeout(saving); saving = setTimeout(() => put(LAST, JSON.stringify([...lasts])), 400); };
  // the picture to show when nothing is painted by itself: today's, else the last one
  const pick = (w, s) => { const has = (k) => k && (mem.has(k) || kept.has(k)), k = P.key(w, s), l = lastOf(w, s); if (has(k)) return { k }; if (has(l)) return { k: l, old: true }; const o = kept.size ? P.key(w, s, VERSION - 1) : ''; return has(o) ? { k: o, old: true } : null; };

  // ---------------------------------------------------------------- painting, one picture at a time
  // A settlement that was never designed shows the plan it would get when it is first opened. That plan is not saved.
  const planOf = P.planOf = (w, s) => { if (P.planned(w, s)) return w.towns[s.townId]; const t = MA.TownGen.generate(s, U.hashStr(s.id) ^ (w.seed >>> 0)); try { if (MA.TownCrossings && MA.TownCrossings.once) MA.TownCrossings.once(t); } catch (e) { console.warn(e); } return t; };
  // everything the painter needs to know, as plain data: only what can be seen, without the people, rooms and notes
  const flat = (o, more) => { const c = {}; for (const k in o) { const v = o[k]; if (v == null || typeof v === 'number' || typeof v === 'boolean' || (typeof v === 'string' && v.length < 90)) c[k] = v; } return Object.assign(c, more); };
  // how open the water at a place is: 0 for a pond, a lake, a river or a sheltered harbour, 1 for the open sea. Only calm water shows mirror images
  P.openness = (w, x, y) => {
    const W = MA.Water, wet = (a, b) => a < 0 || b < 0 || a >= w.W || b >= w.H || W.wet(w, Math.floor(b) * w.W + Math.floor(a)); let at = null, best = 8;
    for (let j = -7; j <= 7; j++) for (let i = -7; i <= 7; i++) { const d = Math.hypot(i, j); if (d < best && x + i >= 0 && y + j >= 0 && x + i < w.W && y + j < w.H && wet(x + i, y + j)) { best = d; at = [x + i, y + j]; } }
    if (!at) return 0; const b = W.bodyAt && W.bodyAt(w, at[0], at[1]); if (b && /lake|pond|swamp|marsh/.test(String(W.keyOf ? W.keyOf(b) : b.type))) return 0;
    let sum = 0; for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; let d = 0; while (d < 24 && wet(at[0] + Math.cos(a) * d, at[1] + Math.sin(a) * d)) d++; sum += d; } const t = U.clamp((sum / 24 - 4) / 4, 0, 1); return t * t * (3 - 2 * t);
  };
  // the light of a settlement: clear daylight, but damaged places keep their storm, swamps their mist, and pirates and wizards the dusk
  P.shot = (w, s) => { const T = MA.TERRAIN[w.terrain[Math.floor(U.clamp(s.y, 0, w.H - 1)) * w.W + Math.floor(U.clamp(s.x, 0, w.W - 1))]] || {}; return s.wreck || /^(ruins|abandoned|ghost_town|destroyed|flooded|wizard_enclave|pirate_cove)$/.test(s.type) || /^(swamp|marsh)$/.test(T.key) ? {} : { high: 1, pool: 1, open: P.openness(w, s.x, s.y) }; };
  P.brief = (w, s) => (s.vista ? V().brief(w, s) : wilder(w, s, Object.assign(P.pack(w, s, planOf(w, s)), { shot: P.shot(w, s) })));
  const wilder = (w, s, b) => { b.world.wild = V().wildOn(w, s) ? V().wild(w, s) : []; return b; };
  // a bridge whose far bank lies off the plan: on the plan it is the part that fits, in a picture it is the whole bridge. In feet of the plan
  P.whole = (w, s, t, o) => {
    const m = o.cutOf && MA.Crossings && o.cutOf === [o.x, o.y, o.h, o.rot].join() && w.markers.find((q) => q.id === o.fromCross && !q.hidden); if (!m) return null;
    const F = MA.ThroughRoads.frame(w, s, t), l = MA.Crossings.lineOf(w, m), a = F.toTown(...l[0]), b = F.toTown(...l[l.length - 1]); return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, h: Math.hypot(b[0] - a[0], b[1] - a[1]), rot: Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.PI / 2, off: true, along: MA.Vistas && MA.Vistas.along(w, m, (x, y) => F.toTown(x, y)) };
  };
  // a bridge on a plan that was made higher: its ramps and the line it follows, in feet of the plan. null for all others
  P.tall = (w, s, t, o) => {
    const B = MA.BridgeHeight; if (o.type !== 'bridge' || !B || (o.tall == null && !o.fromCross)) return null; const r = B.plan(w, t, o), high = B.vista(r, 1, 1, true); if (!high) return null; const l = r.line, n = l.length - 1, out = high.ends.map((e, i) => (r.ends[i].up ? r.ends[i].all : e.kind ? r.ends[i].line : [])), far = (a, b) => { const d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; return [a[0] + (a[0] - b[0]) / d * 60, a[1] + (a[1] - b[1]) / d * 60]; };
    const pts = (out[0].length ? out[0].slice(1).reverse() : [far(l[0], l[1])]).concat(l, out[1].length ? out[1].slice(1) : [far(l[n], l[n - 1])]), run = (q) => q.reduce((v, p, i) => (i ? v + Math.hypot(p[0] - q[i - 1][0], p[1] - q[i - 1][1]) : 0), 0), len = run(l);
    return { high, along: { pts, s: run(pts.slice(0, pts.indexOf(l[0]) + 1)) + len / 2, len } };
  };
  // ---- built walls along the water (Edge of the water). The painter finds the edge itself, in the water as it paints it (quays in js/postcard/land.js);
  // it is told which water has a wall, of what: on the plan by `quay` on a shape or line, around it by world.quays in cells
  const walled = (o) => (MA.Water.rec(o).bank || {}).style === 'wall';
  const quaysNear = (w, x, y, far) => { const W = MA.Water, wt = w.water, out = []; if (!wt || !wt.bodies || !W.area) return out; for (const id in wt.bodies) { const b = wt.bodies[id]; if (!b || !walled(b)) continue; const q = W.area(w, +id); if (q.n && q.x0 < x + far && q.x1 > x - far && q.y0 < y + far && q.y1 > y - far) out.push([+id, b, q]); } return out; };
  const quayRings = (w, b) => { const W = MA.Water, s = W.shapeOf && W.shapeOf(w, b, 260000); return s ? W.trace(s.on, s.gw, s.gh).filter((r) => Math.abs(r.area) >= 3).map((r) => W.ringPoints(r, 1, 0.6).map((p) => [s.x0 + (p[0] - 1) / s.k, s.y0 + (p[1] - 1) / s.k])) : []; };
  const planQuays = (w, s, t) => { const m = new Map(); if (MA.Water.townItems) for (const it of MA.Water.townItems(t, s, w)) m.set(it.o, it.p.bank.style === 'wall' ? it.p.bank.wall : 'none'); return m; };
  // for the keys: only walls that somebody chose. Rivers and canals of a town have one by themselves; that alone is no reason to paint an old picture again
  // the animals and monsters, if this Vista shows them (V.wild in js/vistas.js)
  P.wildText = (H, w, s, c) => { if (!V().wildOn || !V().wildOn(w, s)) return; for (const g of V().wild(w, s, c)) { H.text('wild' + g.t.id + (g.t.form || g.t.kind) + g.t.color + g.t.L); H.num(g.t.n); for (const p of g.pts || [g.home]) { H.num(p[0]); H.num(p[1]); } } };
  P.quayText = (H, w, s, t, x, y, far) => {
    const W = MA.Water, M = w.water && w.water.mask, of = (b) => W.props(b, w).bank.wall; for (const o of t ? (t.polys || []).concat(t.lines || []) : []) if (!o.hidden && W.isTownWater(o) && walled(o)) { H.text('quay' + of(o)); H.num(o.points[0][0]); H.num(o.points[0][1]); H.num(o.points.length); }
    for (const [id, b, q] of quaysNear(w, x, y, far)) { H.text('quay' + of(b)); H.num(id); H.num((b.cuts || []).length); for (let j = Math.max(q.y0, Math.floor(y - far)); j <= Math.min(q.y1, y + far); j++) for (let i = Math.max(q.x0, Math.floor(x - far)); i <= Math.min(q.x1, x + far); i++) if (M[j * w.W + i] === id) H.num(j * w.W + i); }
    for (const l of w.lines) if (l.kind === 'river' && !l.hidden && walled(l) && l.points.some((p) => Math.abs(p[0] - x) < far && Math.abs(p[1] - y) < far)) { H.text('quay' + of(l)); H.text(l.id); }
  };
  P.pack = (w, s, t) => {
    const S = MA.Seasons, W = MA.Water, now = S ? S.of(w) : 'summer', F = MA.ThroughRoads.frame(w, s, t), seen = (o) => !o.hidden; let grid = null, iced = false; const quay = planQuays(w, s, t);
    if (now === 'winter') { const d = Math.max(1, Math.max(w.W, w.H) / 150), gw = Math.ceil(w.W / d), gh = Math.ceil(w.H / d), v = new Float32Array(gw * gh); for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) v[y * gw + x] = S.coverAt(w, Math.min(w.W - 1, (x + 0.5) * d), Math.min(w.H - 1, (y + 0.5) * d)); grid = { d, w: gw, h: gh, v }; iced = !!(S.townIced && W.townItems(t, s, w).some((it) => S.townIced(w, s, t, it))); }
    return {
      data: { T: MA.T, TERRAIN: Object.fromEntries(Object.entries(MA.TERRAIN).map(([k, v]) => [k, { key: v.key }])), BUILDINGS: Object.fromEntries(Object.entries(MA.BUILDINGS).map(([k, v]) => [k, flat(v)])) },
      k: F.k, stl: flat(s, { boggy: MA.Water.boggy && MA.Water.boggy(w, s) ? 1 : 0, wreck: s.wreck ? 1 : 0, empty: MA.Decay && MA.Decay.empty(s) ? 1 : 0 }), seasons: { now, town: S && S.townCover ? S.townCover(w, s, t) : 0, grid, iced },
      town: flat(t, { objects: t.objects.filter((o) => seen(o) && o.kind !== 'npc' && o.kind !== 'label').map((o) => flat(o, Object.assign({ ground: ground(w, s, o, true) }, P.whole(w, s, t, o), P.tall(w, s, t, o), MA.Decay && MA.Decay.look(s, o)))), lines: (t.lines || []).filter(seen).map((l) => flat(l, { points: l.points, quay: quay.get(l) })), polys: (t.polys || []).filter(seen).map((p) => flat(p, { points: p.points, quay: quay.get(p), holes: p.kind === 'water' && W.holesOf ? W.holesOf(p) : p.holes || [] })) }),
      world: { W: w.W, H: w.H, terrain: w.terrain, elev: w.elev, settings: { season: now }, quays: quaysNear(w, s.x, s.y, 40).map(([, b]) => ({ wall: W.props(b, w).bank.wall, rings: quayRings(w, b) })), lines: w.lines.filter((l) => l.kind === 'river' && seen(l) && l.points && l.points.length > 1).map((l) => ({ id: l.id, kind: 'river', points: l.points, wide: W.riverWidth(l), hills: W.hillsOf ? W.hillsOf(l) : '', quay: walled(l) ? W.props(l, w).bank.wall : '' })) },
    };
  };
  // The painter has a thread of its own. Where a browser does not allow that for a page opened from a folder, it works here, in small steps.
  // P.soft: why the last picture was painted without the graphics card, '' if it was used. A card that stopped once is left in peace from then on, for 14 days.
  const GENTLE = 'ma:vista:gentle', gentle = () => { try { const v = JSON.parse(localStorage.getItem(GENTLE) || 'null'); return v && Date.now() - v.at < 12096e5 ? v.why : ''; } catch (e) { return ''; } };
  const heard = (why) => { P.soft = why || ''; if (/stopped/.test(P.soft) && !gentle()) try { localStorage.setItem(GENTLE, JSON.stringify({ why: P.soft, at: Date.now() })); } catch (e) { /* asked again next time */ } };
  let kit = null, slow = false, painted = 0, busy = false, idle = 0, count = 0; const jobs = new Map(), line = [], bad = new Map();
  const script = (src) => new Promise((ok, no) => { const e = h('script', { src }); e.onload = ok; e.onerror = () => no(new Error('Could not load ' + src)); document.head.appendChild(e); });
  const files = (() => { let all = null; return () => all || (all = (async () => { for (const f of FILES) if (!(f.includes('three') && window.THREE)) await script(f); })().catch((e) => { all = null; throw e; })); })();
  // the text a worker runs: the helpers of js/core.js, three.js and the painter's own files
  const sourceText = () => { const lib = (n, o) => `const ${n} = {}; ` + Object.keys(o).filter((k) => typeof o[k] === 'function').map((k) => `${n}.${k} = ${o[k]};`).join('\n'); return ["'use strict'; self.window = self;", lib('U', U), lib('G', MA.geom), 'self.MA = { util: U, geom: G };', `self.THREE = (${window.THREE_MAKE})();`, ...MA.PostcardParts.map((f) => `(${f})(self.MA);`), `(${MA.PostcardThread})(self.MA);`].join('\n'); };
  const thread = async (i) => { await files(); if (!window.THREE_MAKE || !window.OffscreenCanvas) return null; return new Promise((ok) => {
    let w; try { const u = URL.createObjectURL(new Blob([sourceText()], { type: 'text/javascript' })); w = new Worker(u); setTimeout(() => URL.revokeObjectURL(u), 20000); } catch (e) { console.warn('postcard worker', e); ok(null); return; }
    const no = () => { clearTimeout(t); w.terminate(); ok(null); }, t = setTimeout(no, 15000); w.onerror = (e) => { if (e.preventDefault) e.preventDefault(); no(); };
    w.onmessage = (e) => { if (!e.data.ready) { no(); return; } clearTimeout(t); const asks = new Map(), fail = (m) => { hands[i] = null; w.terminate(); for (const a of asks.values()) a.no(new Error(m)); asks.clear(); }; w.onerror = (x) => { if (x.preventDefault) x.preventDefault(); fail(x.message || 'The painter stopped'); }; w.onmessage = (m) => { const a = asks.get(m.data.id); if (!a) return; asks.delete(m.data.id); if (m.data.blob) { heard(m.data.soft); P.times = m.data.times; a.ok(m.data.blob); } else { const x = new Error(m.data.error); x.stack = m.data.stack; a.no(x); } }; ok({ paint: (brief, opts) => new Promise((yes, not) => { const id = ++count; asks.set(id, { ok: yes, no: not }); w.postMessage({ id, brief, opts }); }), end: () => { w.terminate(); } }); };
  }); };
  const here = async () => { await files(); const Q = { util: U, geom: MA.geom }; for (const f of MA.PostcardParts) f(Q); return { paint: async (brief, opts) => { Q.PostcardKit.stand(brief); const cv = await Q.PostcardKit.paint(brief.world, brief.stl, brief.town, Object.assign({ shot: brief.shot }, opts)); heard(Q.PostcardKit.soften); P.times = Q.PostcardKit.times; return new Promise((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error('The picture could not be kept'))), 'image/jpeg', 0.93)); }, end: () => {} }; };
  // Painters at work: one, or up to three side by side while the first pictures of a world are made without the graphics card.
  const hands = [], painter = (i) => { clearTimeout(idle); if (!hands[i]) hands[i] = thread(i).then((t) => { P.threaded = !!t; return t || (kit = kit || here()); }); return hands[i]; };
  const dismiss = (i) => { const q = hands[i]; hands[i] = null; if (q) q.then((t) => t.end()); };
  const rest = () => { clearTimeout(idle); idle = setTimeout(() => { if (!busy) hands.forEach((q, i) => dismiss(i)); }, 60000); };
  let batch = false; const lanes = () => (batch && P.soft && P.threaded ? Math.max(1, Math.min(3, Math.floor((navigator.hardwareConcurrency || 2) / 3))) : 1);
  const paint = async (w, s, k, i) => {
    const old = await load(k); if (old) { try { return await picture(old); } catch (e) { /* damaged: paint it again */ } }
    const t0 = performance.now(); let blob = null; for (let go = 0; !blob; go++) { const p = await painter(i); try { blob = await p.paint(P.brief(w, s), { turn: turnOf(s), fine: slow || go ? 1 : 1.5, soft: gentle() || P.soft }, w, s); } catch (e) { if (go) throw e; console.warn('postcard, once more:', e); dismiss(i); } } // a graphics card that gave up often manages the second time
    if (performance.now() - t0 > 12000 && painted++) slow = true; /* the first one has the shaders to compile */ if (P.key(w, s) === k) { store(k, blob); keepLast(w, s, k); } return picture(blob);
  };
  const lane = async (i) => {
    while (line.length && i < lanes()) {
      const j = line.pop(); if (!j.need.some((f) => f())) { jobs.delete(j.k); j.ok(null); continue; } // the page it was for has been left
      try { j.ok(P.key(j.w, j.s) !== j.k ? null : remember(j.k, await paint(j.w, j.s, j.k, i))); } catch (e) { console.warn('postcard', e); bad.set(j.k, e.message || String(e)); j.ok(null); } jobs.delete(j.k); await new Promise((r) => setTimeout(r, 30));
    }
    atWork.delete(i); busy = atWork.size > 0; if (!busy) rest();
  };
  const atWork = new Set(), next = () => { for (let i = 0; i < lanes(); i++) if (!atWork.has(i) && line.length) { atWork.add(i); busy = true; lane(i); } };
  // ---------------------------------------------------------------- ready before anybody asks
  const kept = new Set(); let tended = null; // keys that are in the store; the world whose pictures are being looked after
  const all = (w) => w.settlements.filter(P.can).concat(V() ? V().realms(w) : []);
  const order = (w) => { const l = w.settlements.filter(P.can); return (V() ? V().realms(w).slice(0, 30) : []).concat(l.filter((s) => P.planned(w, s)), l.filter((s) => !P.planned(w, s))).slice(0, AHEAD); }, breath = () => new Promise((r) => setTimeout(r));
  // fetch what was painted earlier, for at most ms; what is left comes in afterwards
  P.preload = (w, ms) => {
    tended = w; const job = (async () => {
      const d = await db(), keys = await new Promise((ok, no) => { const q = d.transaction('cards').objectStore('cards').getAllKeys(); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); kept.clear(); for (const k of keys) kept.add(k); if (!kept.size) return; const auto = P.on(w);
      let t = performance.now(); for (const s of all(w)) { const k = P.key(w, s); if (kept.has(k)) keepLast(w, s, k); if (auto && kept.has(k) && !mem.has(k)) { const b = await new Promise((ok) => { const q = d.transaction('cards').objectStore('cards').get(k); q.onsuccess = () => ok(q.result && q.result.blob); q.onerror = () => ok(null); }); if (b) await picture(b).then((im) => remember(k, im), () => {}); } if (performance.now() - t > 12) { await breath(); t = performance.now(); } if (world() !== w) return; }
    })().catch((e) => console.warn('kept pictures', e)); return Promise.race([job, new Promise((r) => setTimeout(r, ms))]);
  };
  let touched = performance.now(), at = 0; for (const e of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchstart']) addEventListener(e, () => { touched = performance.now(); }, { capture: true, passive: true });
  const elsewhere = () => document.hidden || (MA.Explore && MA.Explore.active) || document.querySelector('#globe, #loading, .rm.open, .pc-view, .pc-making, .modal-back');
  P.quiet = true; // false: only paint what is looked at
  // Painting shares the graphics card with the map, so it waits for a real pause: longer where a picture takes long
  const PAUSE = 8000, pause = () => (slow || P.soft ? PAUSE * 2.5 : PAUSE);
  const tend = () => {
    const w = world(); if (!w) return; if (w !== tended) { P.welcome(w); return; } if (!P.quiet || !P.on(w) || showing || busy || line.length || performance.now() - touched < pause() || elsewhere()) return;
    const l = order(w), t = performance.now(); for (let n = 0; n < l.length && performance.now() - t < 8; n++) { const s = l[at++ % l.length], k = P.key(w, s); if (mem.has(k) || kept.has(k) || bad.has(k)) continue; P.painting(w, s, () => world() === w && performance.now() - touched > 1000).then(() => setTimeout(tend, 200)); return; }
  };
  setInterval(tend, 2500);

  // The first time a world with unpainted settlements is opened, all of them are painted while a screen shows how far it is.
  // Whoever does not want to wait goes on to the map, and tend() does the rest. After that only what changes is painted again.
  const SEEN = 'ma:vista:worlds', seenWorlds = () => { try { return JSON.parse(localStorage.getItem(SEEN) || '[]'); } catch (e) { return []; } }; let showing = null;
  const howLong = (ms) => (ms < 50000 ? (ms < 12000 ? 'Almost done' : 'Less than a minute left') : `About ${Math.round(ms / 60000) || 1} ${Math.round(ms / 60000) > 1 ? 'minutes' : 'minute'} left`);
  P.greet = async (w) => {
    if (showing || !P.quiet || !P.on(w) || !w || world() !== w || seenWorlds().includes(w.id) || document.querySelector('.modal-back, #globe')) return; const all = [], l = order(w); let t = performance.now(); for (const s of l) { const k = P.key(w, s); if (!mem.has(k) && !kept.has(k)) all.push(s); if (performance.now() - t > 12) { await breath(); t = performance.now(); } } if (world() !== w) return;
    try { localStorage.setItem(SEEN, JSON.stringify(seenWorlds().concat(w.id).slice(-300))); } catch (e) { /* it is shown again next time */ } if (all.length < 3) return;
    const total = l.length, was = document.activeElement; let done = total - all.length, open = true, fails = 0; const count1 = h('b', {}), left = h('span', {}), bar = h('i', {}), track = h('div', { class: 'pc-bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': total, 'aria-label': 'Painted ' + N.all }, bar), frame = h('div', { class: 'pc-easel' }, h('span', { class: 'pc-wait' }, 'Mixing the paints…')), go = h('button', { type: 'button', class: 'btn primary', onclick: () => shut() }, 'Carry on to the map');
    const el = showing = h('div', { class: 'pc-greet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Painting the ' + N.all }, h('div', { class: 'pc-greet-in' }, h('h2', {}, 'Painting the ' + N.all), h('p', {}, `Every settlement and realm of ${w.name || 'this world'} gets its ${N.a} now. This happens once. Later, only what changes is painted again.`), frame, track, h('div', { class: 'pc-count' }, count1, left), go, h('small', {}, 'The rest are painted whenever you pause for a moment. You can turn this off under Settings.')));
    const key = (e) => { e.stopImmediatePropagation(); if (e.key === 'Escape') { e.preventDefault(); shut(); } else if (e.key === 'Tab') { e.preventDefault(); go.focus(); } }, shut = () => { if (!open) return; open = false; showing = null; batch = false; document.removeEventListener('keydown', key, true); el.classList.add('off'); setTimeout(() => el.remove(), 350); if (was && was.isConnected && was.focus) was.focus(); };
    const tell = (ms) => { count1.textContent = `${done} of ${total}`; left.textContent = ms ? howLong(ms) : ''; bar.style.width = done / total * 100 + '%'; track.setAttribute('aria-valuenow', done); }; tell(0); document.addEventListener('keydown', key, true); document.body.appendChild(el); go.focus(); await P.ready();
    batch = true; const queue = all.slice(), times = []; const work = async (first) => {
      while (queue.length && open && world() === w) { const s = queue.shift(), t0 = performance.now(), img = await P.painting(w, s, () => open && world() === w); if (!open) return; if (!img) { if (P.why(w, s) && ++fails > 2) { shut(); return; } if (!P.why(w, s)) continue; } done++; if (first && !times.length && queue.length) for (let i = 1; i < lanes(); i++) others.push(work(false)); times.push(performance.now() - t0); const usual = times.length > 1 ? times.slice(1).reduce((a, b) => a + b, 0) / (times.length - 1) : times[0] * (P.soft ? 1 : 0.3); tell(queue.length * usual / lanes()); if (img) { const cv = P.card(w, s, img, 900); cv.className = 'pc-img'; frame.replaceChildren(cv); } }
    }, others = []; await work(true); await Promise.all(others); if (open) { await new Promise((ok) => setTimeout(ok, 900)); shut(); }
  };
  // an opened world: first what is kept, then the screen if it is new
  P.welcome = (w) => P.preload(w, 1500).then(() => P.greet(w));

  // the painting of a settlement, or null when there is none to give (P.why says why). need(): is it still wanted?
  // a painting that was made before, by its key; and leave to try one that failed
  P.kept = async (k) => { if (mem.has(k)) return remember(k, mem.get(k)); const b = await load(k); return b ? picture(b).then((im) => remember(k, im), () => null) : null; };
  P.again = (k) => bad.delete(k);
  P.why = (w, s) => bad.get(P.key(w, s)) || '';
  P.painting = (w, s, need) => {
    if (!P.can(s)) return Promise.resolve(null); const k = P.key(w, s); if (mem.has(k)) return Promise.resolve(remember(k, mem.get(k))); if (bad.has(k)) return Promise.resolve(null);
    let j = jobs.get(k); if (!j) { j = { k, w, s, need: [] }; j.done = new Promise((ok) => { j.ok = ok; }); jobs.set(k, j); line.push(j); } j.need.push(need || (() => true)); next(); return j.done;
  };

  // ---------------------------------------------------------------- the card around it
  const SERIF = '"IM Fell English", Georgia, serif', CAPS = 'Cinzel, Georgia, serif', INK = '#3b2a1a';
  const fit = (g, text, font, size, room) => { do { g.font = font.replace('$', size); if (g.measureText(text).width <= room) break; size -= 2; } while (size > 18); };
  const under = (w, s) => { if (s.vista) return V().under(w, s); const d = MA.SETTLEMENTS[s.type], owner = String(s.owner || '').trim(), an = /^[aeiou]/i.test(d.name) ? 'An ' : 'A '; if (MA.Leaders && MA.Leaders.isCapital(s)) return 'Capital of ' + owner.replace(/^The /, 'the '); const kind = d.name.toLowerCase(); return (/s$/.test(kind) ? d.name : an + kind) + (owner ? ' of ' + owner.replace(/^The /, 'the ') : ' in ' + String(w.name || 'the wilds').replace(/^The /, 'the ')); };
  // The seal in the corner: the realm's own emblem in wax, the same on every settlement of the realm. A settlement that belongs to nobody is sealed with its own sign.
  const EMBLEMS = ['griffin-symbol', 'dragon-head', 'stag-head', 'wolf-head', 'bear-head', 'eagle-head', 'boar', 'raven', 'owl', 'unicorn', 'hydra', 'sea-dragon', 'horse-head', 'crown', 'queen-crown', 'crossed-swords', 'sword-in-stone', 'battle-axe', 'white-tower', 'key', 'sun', 'moon', 'pine-tree', 'mountains', 'flowers', 'anchor'];
  P.emblem = (s) => { const all = window.GAME_ICONS || {}, own = String(s.owner || '').trim().toLowerCase().replace(/^the /, ''); if (s.vista && s.vista !== 'realm') return { icon: all[s.icon] || all.compass, wax: V().wax(s) }; if (!own) return { icon: all[s.icon] || all[MA.SETTLEMENTS[s.type].icon], wax: ['#8a6a3a', '#5a3d1e'] }; const n = U.hashStr(own), list = EMBLEMS.filter((k) => all[k]); return { icon: all[list[n % list.length]], wax: [['#a8231f', '#5e0f10'], ['#8e1f34', '#4d0d1c'], ['#24507c', '#102a47'], ['#2f6a3c', '#14381d'], ['#6b3478', '#371540']][Math.floor(n / 97) % 5] }; };
  const seal = (g, x, y, R, s) => {
    const r = U.rng(U.hashStr(s.id) + 3), { icon, wax } = P.emblem(s), a0 = r() * 6, lob = [0, 1, 2, 3].map((i) => [(i + 2) * 1 + (i > 1 ? 1 : 0), r() * 6.28, 0.022 + r() * 0.022]), blob = new Path2D(); for (let i = 0; i <= 120; i++) { const a = i / 120 * Math.PI * 2; let q = 1; for (const [n, p, k] of lob) q += Math.sin(a * n + p) * k; const X = Math.cos(a) * R * q, Y = Math.sin(a) * R * q; if (i) blob.lineTo(X, Y); else blob.moveTo(X, Y); } blob.closePath();
    g.save(); g.translate(x, y); g.save(); g.shadowColor = 'rgba(40,20,5,.55)'; g.shadowBlur = 12; g.shadowOffsetX = 3; g.shadowOffsetY = 6; g.fillStyle = wax[0]; g.fill(blob); g.restore();
    g.save(); g.clip(blob); const body = g.createRadialGradient(-R * 0.4, -R * 0.5, R * 0.1, 0, 0, R * 1.15); body.addColorStop(0, 'rgba(255,225,200,.30)'); body.addColorStop(0.45, 'rgba(255,225,200,0)'); body.addColorStop(1, wax[1]); g.fillStyle = body; g.fillRect(-R * 1.3, -R * 1.3, R * 2.6, R * 2.6); g.lineWidth = R * 0.09; g.strokeStyle = 'rgba(255,220,195,.35)'; g.save(); g.translate(2.5, 3.5); g.stroke(blob); g.restore(); g.strokeStyle = 'rgba(30,0,0,.35)'; g.save(); g.translate(-2.5, -3.5); g.lineWidth = R * 0.05; g.stroke(blob); g.restore(); g.restore();
    // the dent of the stamp: a sunk disc, lit from the upper left like everything else
    const d = R * 0.74, dent = g.createLinearGradient(-d, -d, d, d); dent.addColorStop(0, 'rgba(25,0,0,.42)'); dent.addColorStop(0.55, 'rgba(25,0,0,.12)'); dent.addColorStop(1, 'rgba(255,215,190,.16)'); g.fillStyle = dent; g.beginPath(); g.arc(0, 0, d, 0, 7); g.fill(); const rim = g.createLinearGradient(-d, -d, d, d); rim.addColorStop(0, 'rgba(25,0,0,.6)'); rim.addColorStop(1, 'rgba(255,222,200,.6)'); g.strokeStyle = rim; g.lineWidth = 3.5; g.stroke(); g.lineWidth = 1.6; g.beginPath(); g.arc(0, 0, d * 0.88, 0, 7); g.stroke();
    // the emblem stands up out of the wax
    if (icon) { g.rotate(Math.sin(a0) * 0.16); const k = d * 1.22 / 512, ps = [].concat(icon).map((q) => new Path2D(q)), put = (dx, dy, c) => { g.save(); g.translate(dx - 256 * k, dy - 256 * k); g.scale(k, k); g.fillStyle = c; for (const p of ps) g.fill(p); g.restore(); }; put(2.6, 3.2, 'rgba(25,0,0,.6)'); put(-1.6, -1.9, 'rgba(255,226,205,.75)'); put(0, 0, wax[0]); const sheen = g.createLinearGradient(-d, -d, d, d); sheen.addColorStop(0, 'rgba(255,220,195,.42)'); sheen.addColorStop(1, 'rgba(255,220,195,.10)'); put(0, 0, sheen); }
    g.restore();
  };
  // the finished card, always with today's name and owner
  P.card = (w, s, img, side) => {
    const W = 1600, H = 1190, M = 46, k = (side || W) / W, cv = document.createElement('canvas'); cv.width = Math.round(W * k); cv.height = Math.round(H * k); const g = cv.getContext('2d'); g.scale(k, k); g.imageSmoothingQuality = 'high';
    const paper = g.createLinearGradient(0, 0, W, H); paper.addColorStop(0, '#fbf4e2'); paper.addColorStop(1, '#f0e4c8'); g.fillStyle = paper; g.fillRect(0, 0, W, H); const r = U.rng(U.hashStr(s.id) + 5); for (let i = 0; i < 1500; i++) { g.fillStyle = r() < 0.5 ? 'rgba(120,85,40,.05)' : 'rgba(255,255,255,.2)'; const q = 1 + r() * 2.4; g.fillRect(r() * W, r() * H, q * (1 + r() * 3), q); }
    const pw = W - M * 2, ph = 990, ih = img.naturalWidth ? img.naturalHeight : img.height, iw = img.naturalWidth || img.width, cut = iw * ph / pw; g.drawImage(img, 0, Math.max(0, (ih - cut) * 0.55), iw, Math.min(ih, cut), M, M, pw, ph); g.strokeStyle = 'rgba(70,45,20,.75)'; g.lineWidth = 2; g.strokeRect(M, M, pw, ph); g.strokeStyle = 'rgba(120,85,40,.5)'; g.lineWidth = 1.5; g.strokeRect(M - 11, M - 11, pw + 22, ph + 22);
    const base = M + ph, name = s.name || (s.vista ? s.type || 'Unnamed place' : 'Unnamed settlement'), room = 1230; g.fillStyle = INK; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; fit(g, name, '700 $px ' + CAPS, 66, room); g.fillText(name, M + 6, base + 77); const sub = under(w, s); g.fillStyle = '#6b5136'; fit(g, sub, 'italic $px ' + SERIF, 33, room); g.fillText(sub, M + 8, base + 120);
    seal(g, W - M - 118, base + 32, 92, s); return cv;
  };
  const shown = async (w, s, side) => { const q = pick(w, s), [img] = await Promise.all([q && P.kept(q.k), P.ready()]); return img ? P.card(w, s, img, side) : null; };
  P.ready = () => Promise.all([document.fonts.load('700 40px Cinzel'), document.fonts.load('italic 30px "IM Fell English"')]).catch(() => {});
  P.make = async (w, s, need, side) => { const [img] = await Promise.all([P.painting(w, s, need), P.ready()]); return img ? P.card(w, s, img, side) : null; };
  // made: only a picture that is there already
  P.url = async (w, s, side, made) => { const cv = made ? await shown(w, s, side) : await P.make(w, s, null, side); return cv ? new Promise((ok) => cv.toBlob((b) => ok(b ? URL.createObjectURL(b) : ''), 'image/jpeg', 0.9)) : ''; };

  // ---------------------------------------------------------------- a card on screen: it keeps itself up to date for as long as it is shown
  const live = new Set(), about = (w, s) => [P.key(w, s), P.on(w) ? 'on' : (pick(w, s) || {}).k, under(w, s), s.name, s.owner, s.type, s.icon, s.capital].join('|');
  const swap = (f, cv) => { cv.className = 'pc-img'; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', N.one + ' of ' + (f.s.name || 'the settlement')); f.box.replaceChildren(cv); f.el.classList.remove('busy', 'pc-none'); f.more.replaceChildren(); };
  const button = (text, title, on, main) => h('button', { type: 'button', class: 'btn' + (main ? ' primary' : ''), title, onclick: on }, text);
  // nothing painted yet, and nothing is painted by itself: whoever wants a picture asks for it
  const none = (f) => { f.el.classList.remove('busy'); f.el.classList.add('pc-none'); f.box.replaceChildren(); f.more.replaceChildren(...(MA.app.dmMode ? [V().maker(() => P.create(f.s), 'Paint what this looks like')] : [])); };
  // a painting that fails says so, and can be asked for again
  const sorry = (f, why) => { f.el.classList.remove('busy'); f.box.replaceChildren(h('div', { class: 'pc-wait pc-fail', title: why }, h('span', {}, `The ${N.a} could not be painted.`), h('small', {}, why), h('span', { class: 'btn pc-again', role: 'button', tabindex: '0', onclick: (e) => { e.stopPropagation(); bad.delete(P.key(world(), f.s)); f.box.replaceChildren(); fill(f); } }, 'Try again'))); };
  const fill = async (f) => {
    const w = world(), now = about(w, f.s); f.shown = now;
    if (!P.on(w)) { const q = pick(w, f.s); if (!q) { none(f); return; } const cv = await shown(w, f.s, f.side); if (f.shown !== now) return; if (!cv) { kept.delete(q.k); none(f); return; } swap(f, cv); if (!q.old) keepLast(w, f.s, q.k); else if (MA.app.dmMode) f.more.replaceChildren(h('p', { class: 'hint pc-old' }, P.CHANGED), h('div', { class: 'pc-tools' }, button('Update ' + N.one, 'Paint it again as it is now', () => P.create(f.s), true))); return; }
    f.el.classList.remove('pc-none'); f.more.replaceChildren(); const k = P.key(w, f.s); if (!mem.has(k)) { f.el.classList.add('busy'); if (!f.box.firstChild) f.box.appendChild(h('div', { class: 'pc-wait' }, `Painting the ${N.a}…`)); }
    const cv = await P.make(w, f.s, () => f.el.isConnected || Date.now() - f.born < 600, f.side); if (f.shown !== now) return; if (cv) { swap(f, cv); return; } const why = P.why(w, f.s); if (why) sorry(f, why); else if (f.el.isConnected) f.shown = ''; /* it changed on the way: look() starts again */
  };
  const look = () => { const w = world(); for (const f of live) { if (!f.el.isConnected) { if (Date.now() - f.born > 1500) live.delete(f); continue; } if (!w || (f.s.vista ? !V().alive(w, f.s) : !w.settlements.includes(f.s))) continue; const a = about(w, f.s); if (a === f.shown) { f.seen = ''; continue; } if (a === f.seen) { f.seen = ''; fill(f); } else f.seen = a; } }; // two looks alike: the change has settled
  setInterval(look, 1400);
  const redo = (s) => { for (const f of live) if (f.s === s) fill(f); };
  const turn = (s) => { const a = MA.app; a.ed.checkpoint(); if (a.ed !== a.worldEd) a.worldEd.checkpoint(); const t = (turnOf(s) + 1) % VIEWS; if (s.vista) { const r = MA.War.realm(world(), s.name); s.turn = t; if (t) r.vista = { turn: t }; else delete r.vista; } else if (t) s.postcard = { turn: t }; else delete s.postcard; a.changed(); if (P.on(world())) redo(s); else P.create(s); };
  // painted because somebody asked, behind the screen that js/vistas.js shows for it
  P.create = async (s) => {
    const w = world(), me = V().hold(s); if (!me) return; await new Promise((r) => setTimeout(r, 60)); const k = P.key(w, s); let img = null, why = ''; try { P.again(k); img = await P.painting(w, s, me.on); why = img ? '' : P.why(w, s); } catch (e) { console.error(e); why = e.message || String(e); }
    const on = me.on(); me.end(); if (world() !== w) return; redo(s); if (!on) return; if (img) { if (!document.querySelector('.pc-view')) P.open(s); } else MA.dom.toast(`The ${N.a} could not be painted. ${why}`.trim(), 'error', 6000);
  };
  P.saveCard = (cv, s) => cv.toBlob((b) => MA.storage.download(b, MA.storage.safeName((s.name || s.type || 'place') + ' ' + N.a) + '.jpg'), 'image/jpeg', 0.94);
  const save = async (s) => { const w = world(), cv = P.on(w) ? await P.make(w, s) : await shown(w, s); if (!cv) { MA.dom.toast(`The ${N.a} could not be painted.`, 'error', 4000); return; } cv.toBlob((b) => MA.storage.download(b, MA.storage.safeName((s.name || 'settlement') + ' ' + N.a) + '.jpg'), 'image/jpeg', 0.94); };
  const tools = (s) => h('div', { class: 'pc-tools' }, MA.app.dmMode ? h('button', { type: 'button', class: 'btn', title: 'Paint it from another side', onclick: () => turn(s) }, 'Another view') : null, h('button', { type: 'button', class: 'btn', title: `Save this ${N.a} as a picture`, onclick: () => save(s) }, 'Save picture'));
  P.figure = (s, opt) => {
    opt = opt || {}; const more = h('div', { class: 'pc-more' }), box = h(opt.big ? 'div' : 'button', opt.big ? { class: 'pc-box' } : { type: 'button', class: 'pc-box', title: 'See it large', onclick: () => { if (box.querySelector('.pc-img')) P.open(s); } }), el = h('figure', { class: 'postcard' + (opt.cls ? ' ' + opt.cls : '') }, box, more, tools(s)), tick = opt.big ? null : V().wildTick(s, () => { if (!P.on(world()) && el.querySelector('.pc-img')) P.create(s); }), f = { el, box, more, s, side: opt.side || 760, born: Date.now(), shown: '', seen: '' }; if (tick) el.append(tick); live.add(f); const w = world(), img = mem.get(P.key(w, s)); if (img && document.fonts.check('700 40px Cinzel')) { f.shown = about(w, s); swap(f, P.card(w, s, img, f.side)); } else fill(f); return el;
  };
  P.open = (s) => P.view(s);
  // large, over everything. cv: a finished card, for what does not keep itself up to date
  P.view = (s, cv) => {
    const was = document.activeElement, shut = () => { back.remove(); document.removeEventListener('keydown', key, true); if (was && was.isConnected) was.focus(); }, key = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); shut(); } };
    const x = h('button', { type: 'button', class: 'btn pc-shut', onclick: shut }, 'Close'), back = h('div', { class: 'pc-view', role: 'dialog', 'aria-modal': 'true', 'aria-label': N.one + ' of ' + (s.name || 'the settlement'), onclick: (e) => { if (e.target === back) shut(); } }, cv ? h('figure', { class: 'postcard' }, h('div', { class: 'pc-box' }, cv), h('div', { class: 'pc-tools' }, h('button', { type: 'button', class: 'btn', onclick: () => P.saveCard(cv, s) }, 'Save picture'))) : P.figure(s, { big: true, side: 1600 })); if (cv) cv.className = 'pc-img'; back.querySelector('.pc-tools').appendChild(x); document.addEventListener('keydown', key, true); document.body.appendChild(back); x.focus();
  };

  // ---------------------------------------------------------------- the settings: for the app under Settings, for one world under This World
  const ofWorld = (w) => { const pick = h('select', {}, [['', `As in the app settings (${P.appOn() ? 'on' : 'off'})`], ['on', 'On in this world'], ['off', 'Off in this world']].map(([v, t]) => h('option', { value: v, selected: v === (w.settings.vistas || '') }, t))); pick.addEventListener('change', () => P.setWorld(w, pick.value)); return h('div', { class: 'form pc-set' }, h('label', { class: 'fld', title: `Paint a ${N.a} of every settlement and realm by itself` }, h('span', {}, `Automatic ${N.many}`), pick)); };
  const prefs = () => {
    const Pal = MA.Palette; if (!Pal || !Pal.prefsSection) return; const base = Pal.prefsSection;
    Pal.prefsSection = function () { const box = base.apply(this, arguments); try { const on = h('input', { type: 'checkbox', checked: P.appOn() }); on.addEventListener('change', () => P.setApp(on.checked)); const at = box.querySelector('.hint'); (at || box.lastChild).after(h('label', { class: 'fld chk pc-app' }, on, h('span', {}, `Paint ${N.many} of settlements and realms automatically`)), h('p', { class: 'hint' }, `A ${N.a} is a painted picture of a place. When this is off, press Create ${N.one} on anything you want to see. A world can have its own choice under This World.`)); } catch (e) { console.error(e); } return box; };
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', prefs); else prefs();
  // The booklet mentions it, until it is turned on or waved away. A world that says off itself is left alone.
  P.hint = (done) => {
    const w = world(); if (!w || P.on(w) || w.settings.vistas === 'off' || get(HINT)) return null; const away = () => { put(HINT, '1'); el.remove(); };
    const el = h('aside', { class: 'pc-hint' }, h('div', { class: 'pc-brush', html: MA.icon.svg('quill') }), h('div', {}, h('b', {}, `Would you like pictures in your booklet?`), h('p', {}, `The app can paint a ${N.a} of every settlement and realm. It paints while you pause, which can slow down some computers. You can change this under Settings at any time.`), h('div', { class: 'pc-tools' }, button(`Turn on ${N.many}`, 'Paint them automatically, in every world', () => { away(); P.setApp(true); if (done) done(); }, true), button('Not now', 'Do not suggest it again', away)))); return el;
  };

  // ---------------------------------------------------------------- where it is shown: the side panel of a settlement, on the map and inside it
  const panel0 = UI.propsPanel;
  UI.propsPanel = function (ed) {
    const el = panel0.apply(this, arguments); try {
      const many = ed && ed.multiList && ed.multiList(), o = ed && !many && ed.sel && ed.getSel && ed.getSel(), s = ed && ed.kind === 'world' ? (o && ed.sel.type === 'settlement' ? o : null) : ed && ed.kind === 'town' && !o && !many ? ed.stl : null;
      const form = !s && el && el.querySelector && el.querySelector(':scope > .this-world + .form'), w = world(); if (form && w) form.after(ofWorld(w)); if (el && el.classList && el.classList.contains('ld-panel')) return el; /* a realm or a leader is on the panel, not the selected settlement */
      if (s && el && el.querySelector && P.can(s)) { const at = ed.kind === 'world' ? el.querySelector(':scope > .p-head') : [...el.querySelectorAll(':scope > .form-h')].find((q) => q.textContent === 'This Settlement'); if (at) at.after(P.figure(s)); }
    } catch (e) { console.error(e); } return el;
  };
})(window.MA);
