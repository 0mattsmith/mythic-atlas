/* D&D Map Builder - undo that covers everything, and a way back to any moment (MA.Timeline).
   One list of steps for the whole world. It replaces the separate undo lists of the map, the settlements, the buildings and the
   caves, which were emptied whenever a settlement was opened and never covered plans that changed because the map did.
   - The world is looked at as parts: each field of the world, and each field of each plan and cave, as text (or cells).
     A step is the difference between two such looks, so a step is small, nothing can be left out of it, and every field another
     file adds to the world, a settlement or a plan is covered without doing anything. Do NOT add to snap/restore for new data.
   - ed.checkpoint() before a change ends the step before it. app.changed() after a change says there is something to look at.
     What the app changes by itself (a plan that follows the map's water, say) goes along with the step it follows from.
   - Going back writes only the parts that differ, then sends the editors their own snap() through restore(), so that every
     file that wraps restore still clears what it remembers.
   - How the map is looked at (style, layers shown, grid) is not a part: see VIEW.
   - Every 10 seconds in which something changed, the parts go to a database of their own ('dnd-map-builder-timeline'); a part
     that is the same as before is stored once. "Go back in time" brings back the whole world or one settlement, as an undo step.
   Loads after every file that wraps an editor or app.setWorld, and before the app starts. */
'use strict';
(function (MA) {
  const U = MA.util, W = MA.Water, { h, $ } = MA.dom, app = () => MA.app, SEP = '\n', TRAVEL = 'x:travel';
  const VIEW = new Set(['layers', 'grid', 'snap', 'theme', 'layerAlpha', 'showNames', 'showIcons']), SKIP = new Set(['updated', 'version', 'terrain', 'elev']);
  const LOOSE = new Set(['W', 'H', 'water', 'markers', 'events', TRAVEL]); // these belong to the files that keep them: travellers on the road, new luck after undo
  const LIMIT = () => (MA.Speed && MA.Speed.light() ? 96 : 192) * 1e6; // bytes of steps kept in memory; an ordinary step takes a few hundred
  const EVERY = 10 * 1000, enc = new TextEncoder(), dec = new TextDecoder();
  const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, (...b) => base.apply(this, b), ...a); }; };
  const safe = (f, what) => { try { return f(); } catch (e) { console.error('timeline: ' + (what || ''), e); return undefined; } };
  const isCells = (v) => ArrayBuffer.isView(v);

  // ---------------------------------------------------------------- looking at the world
  const sameCells = (a, b) => { if (!a || !b || a.length !== b.length || a.constructor !== b.constructor) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
  let rev = 0; // goes up with every change that was reported
  // done in one go (look), or a little at a time while nobody waits for it (lookSoftly). It pauses after every plan
  function* looking(w, before) {
    const P = new Map(), was = before || new Map(), we = app().worldEd; const cells = {}; let moved = false;
    for (const k of ['terrain', 'elev']) { const o = was.get(k); if (sameCells(o, w[k])) cells[k] = o; else { cells[k] = w[k].slice(); moved = true; } }
    // the map first settles which water is which, and which land was painted by hand
    if (we && we.world === w && (moved || (w.water && w.water.stale))) { safe(() => { we.rasterCache = null; we.snap(); }, 'settle'); for (const k of ['terrain', 'elev']) if (!sameCells(cells[k], w[k])) cells[k] = w[k].slice(); }
    P.set('terrain', cells.terrain); P.set('elev', cells.elev);
    const put = (k, v) => { const s = JSON.stringify(v); if (s === undefined) return; const o = was.get(k); P.set(k, o === s ? o : s); };
    const settings = (at, v) => { for (const k in v || {}) { if (VIEW.has(k)) continue; const s = JSON.stringify(v[k]); if (s === undefined || s === '{}' || s === '[]' || s === 'null') continue; put(at + k, v[k]); } };
    for (const k of Object.keys(w)) {
      const v = w[k]; if (SKIP.has(k) || v === undefined || typeof v === 'function') continue;
      if (k === 'settings') settings('settings' + SEP, v);
      else if ((k === 'towns' || k === 'caves' || k === 'battles') && v) { for (const id of Object.keys(v)) { const t = v[id]; if (!t) continue; yield; for (const q of Object.keys(t)) { if (q === 'settings') settings(k + SEP + id + SEP + 'settings' + SEP, t[q]); else put(k + SEP + id + SEP + q, t[q]); } } }
      else if (k === 'markers') put(k, v.filter((m) => !m.away)); // travellers passing through are put on the map by js/travel.js
      else { yield; put(k, v); }
    }
    if (MA.Travel && MA.Travel.data) put(TRAVEL, Object.assign({}, MA.Travel.data(), { done: undefined, seen: undefined }));
    return P;
  }
  const look = (w, before) => { const g = looking(w, before); let q; const t = performance.now(); do q = g.next(); while (!q.done); cost = performance.now() - t; return q.value; };
  const rest = () => new Promise((ok) => (window.requestIdleCallback ? requestIdleCallback(ok, { timeout: 400 }) : setTimeout(ok, 10)));
  // null when the world changed under it: a copy is never half old and half new
  const lookSoftly = async (w, before) => { const g = looking(w, before), at = rev; let t = performance.now(), spent = 0; for (;;) { const q = g.next(); if (q.done) { cost = spent + performance.now() - t; return q.value; } if (performance.now() - t > 7) { spent += performance.now() - t; await rest(); if (rev !== at || app().world !== w || busy) return null; t = performance.now(); } } };
  let cost = 0; // ms one look takes on this computer

  // ---------------------------------------------------------------- steps
  // text: { k, at, a, b } the piece at `at` that was a and is now b (null: the part was not there). cells: { k, runs: [[at, a, b]] }
  let serial = 0; const cut = (s, i, j) => enc.encode(s.slice(i, j));
  const step = (A, B) => {
    const out = []; let size = 0; const add = (o, n) => { out.push(o); size += n + 80; };
    const one = (k) => {
      const a = A.get(k), b = B.get(k); if (a === b) return;
      if (a === undefined || b === undefined || isCells(a) !== isCells(b) || (isCells(a) && a.length !== b.length)) { const c = (v) => (typeof v === 'string' ? enc.encode(v) : v); add({ k, all: 1, a: a === undefined ? null : c(a), b: b === undefined ? null : c(b), ta: typeof a === 'string', tb: typeof b === 'string' }, (a ? a.length : 0) + (b ? b.length : 0)); return; }
      if (isCells(a)) { const runs = []; let n = 0; for (let i = 0; i < a.length; i++) { if (a[i] === b[i]) continue; let e = i + 1, gap = 0; for (let j = e; j < a.length && gap < 12; j++) { if (a[j] !== b[j]) { e = j + 1; gap = 0; } else gap++; } runs.push([i, a.slice(i, e), b.slice(i, e)]); n += (e - i) * 2 + 60; i = e; } if (runs.length) add({ k, runs }, n); return; }
      const m = Math.min(a.length, b.length); let i = 0, q = 0; while (i + 512 <= m && a.slice(i, i + 512) === b.slice(i, i + 512)) i += 512; while (i < m && a.charCodeAt(i) === b.charCodeAt(i)) i++;
      while (q + 512 <= m - i && a.slice(a.length - q - 512, a.length - q) === b.slice(b.length - q - 512, b.length - q)) q += 512; while (q < m - i && a.charCodeAt(a.length - 1 - q) === b.charCodeAt(b.length - 1 - q)) q++;
      const low = (s, p) => { const c = s.charCodeAt(p); return c >= 0xdc00 && c <= 0xdfff; }; if (i && (low(a, i) || low(b, i))) i--; if (q && (low(a, a.length - q) || low(b, b.length - q))) q--; // never cut a letter made of two halves
      add({ k, at: i, a: cut(a, i, a.length - q), b: cut(b, i, b.length - q), la: a.length, lb: b.length, na: a.length - q - i, nb: b.length - q - i }, a.length + b.length - 2 * (q + i));
    };
    for (const k of B.keys()) one(k); for (const k of A.keys()) if (!B.has(k)) one(k);
    return { parts: out, size, t: Date.now(), n: ++serial };
  };
  const text = (v, is) => (v === null ? undefined : is ? dec.decode(v) : v);
  // the parts as they are on the other side of a step
  const across = (P, S, back) => {
    const Q = new Map(P); for (const o of S.parts) {
      if (o.all) { const v = back ? text(o.a, o.ta) : text(o.b, o.tb); if (v === undefined) Q.delete(o.k); else Q.set(o.k, v); continue; }
      const now = P.get(o.k); if (o.runs) { const c = now.slice(); for (const [i, a, b] of o.runs) c.set(back ? a : b, i); Q.set(o.k, c); continue; }
      if (!now || now.length !== (back ? o.lb : o.la)) throw new Error('step does not fit ' + o.k); Q.set(o.k, now.slice(0, o.at) + dec.decode(back ? o.a : o.b) + now.slice(o.at + (back ? o.nb : o.na)));
    } return Q;
  };

  // ---------------------------------------------------------------- writing parts back
  const grow = (b, x0, y0, x1, y1) => (b ? [Math.min(b[0], x0), Math.min(b[1], y0), Math.max(b[2], x1), Math.max(b[3], y1)] : [x0, y0, x1, y1]);
  const cellBox = (p, q, w, b) => { for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) { const x = i % w, y = (i / w) | 0; b = grow(b, x, y, x, y); } return b; };
  const fineBox = (p, q, w, b) => { const a = p ? p.map : new Map(), c = q ? q.map : new Map(), see = (i) => { const x = i % w, y = (i / w) | 0; b = grow(b, x, y, x, y); }; for (const [i, v] of a) { const u = c.get(i); if (!u || u.sea !== v.sea || !sameCells(u.f, v.f) || !sameCells(u.t, v.t)) see(i); } for (const i of c.keys()) if (!a.has(i)) see(i); return b; };
  // one part, put in its place
  const place = (w, k, v) => {
    const q = k.split(SEP), o = v === undefined ? undefined : JSON.parse(v), set = (t, n) => { if (o === undefined) delete t[n]; else t[n] = o; };
    if (q[0] === 'settings') { set(w.settings, q[1]); return; } if (q.length < 2) { set(w, k); return; }
    const L = w[q[0]] || (w[q[0]] = {}); let t = L[q[1]]; if (!t) { if (o === undefined) return; t = L[q[1]] = { settings: (q[0] === 'towns' ? MA.Town : q[0] === 'battles' ? MA.BattleMaps : MA.Cave).defaultSettings() }; }
    if (q[2] === 'settings') set(t.settings || (t.settings = {}), q[3]); else set(t, q[2]);
  };
  const findMarker = (w, id) => w.markers.find((m) => m.id === id) || w.settlements.find((s) => s.id === id) || (w.settlements.find((s) => s.mine && s.mine.id === id) || {}).mine || null;
  const write = (P, keys, free) => {
    const a = app(), w = a.world, we = a.worldEd, te = a.townEd, ie = a.intEd, ce = a.caveEd, be = a.battleEd, R = we.renderer; let box = null, sized = false, all = false;
    const at = { s: te && te.stl && te.stl.id, t: te && te.town && te.town.id, b: ie && ie.b && ie.b.id, m: ce && ce.marker && ce.marker.id, c: ce && ce.cave && ce.cave.id, site: be && be.site && be.site.id, bm: be && be.battle && be.battle.id };
    for (const e of [we, te, ie, ce, be]) if (e) e.drag = null;
    const has = (k) => keys.has(k), oldW = w.W;
    for (const k of ['W', 'H']) if (has(k)) { w[k] = JSON.parse(P.get(k)); sized = true; }
    for (const k of ['terrain', 'elev']) if (has(k)) { const v = P.get(k); if (sized || v.length !== w[k].length) { w[k] = v.slice(); sized = true; } else { box = cellBox(w[k], v, oldW, box); w[k].set(v); } }
    for (const k of keys) {
      if (SKIP.has(k) || k === 'W' || k === 'H' || k === 'water' || k === TRAVEL) continue; if (k.startsWith('settings' + SEP)) all = true; place(w, k, P.get(k));
    }
    for (const k of ['towns', 'caves', 'battles']) for (const id of Object.keys(w[k] || {})) if (!P.has(k + SEP + id + SEP + 'id')) delete w[k][id]; // plans that were not there yet
    if (has('water') || sized) {
      const old = w.water, v = P.get('water'); if (v === undefined) delete w.water; else w.water = JSON.parse(v); if (W) { const now = W.of(w); if (!sized && old && old.mask && isCells(old.mask)) { box = cellBox(old.mask, now.mask, w.W, box); for (const k of ['life', 'plants']) box = cellBox(old[k], now[k], w.W, box); box = fineBox(old._fine, now._fine, w.W, box);
        for (const id of Object.keys(now.bodies)) if (old.bodies[id] && JSON.stringify(old.bodies[id]) !== JSON.stringify(now.bodies[id])) { const q = W.area(w, now.bodies[id].id); if (q.n) box = grow(box, q.x0, q.y0, q.x1, q.y1); } } else all = true; }
    }
    if (has(TRAVEL) && MA.Travel) { const D = MA.Travel.data(), v = JSON.parse(P.get(TRAVEL) || '{}'); for (const k of Object.keys(D)) if (k !== 'done' && k !== 'seen') delete D[k]; Object.assign(D, v); }
    const relink = () => { // the open settlement, building or cave is found again in what was just written
      if (te && at.s) { const s = w.settlements.find((q) => q.id === at.s); te.stl = s || te.stl; if (w.towns[at.t]) te.town = w.towns[at.t]; }
      if (ie && at.b && te.town) { const b = te.town.objects.find((o) => o.id === at.b); ie.stl = te.stl; ie.town = te.town; if (b && b.interior) { ie.b = b; ie.it = b.interior; ie.it.cur = U.clamp(ie.it.cur || 0, 0, ie.it.floors.length - 1); } }
      if (ce && at.m) { const m = findMarker(w, at.m), c = w.caves && w.caves[at.c]; if (m && c) { ce.marker = m; ce.cave = c; ce.g = MA.Cave.dec(c.grid, c.cols * c.rows); ce.geom = null; } }
      if (be && at.site) { const m = MA.BattleMaps.find(w, at.site), b = w.battles && w.battles[at.bm]; if (m && b) { be.site = m; be.battle = b; be.load(); } }
      for (const e of [we, te, ie, ce, be]) if (e && e.sel && !safe(() => e.getSel())) e.sel = null;
    };
    const gone = () => { if (a.mode === 'battle') return !(MA.BattleMaps.find(w, at.site) && w.battles && w.battles[at.bm]) && (be.via === 'cave' && findMarker(w, at.m) && w.caves && w.caves[at.c] ? 'cave' : 'world'); const inTown = !!(w.settlements.some((s) => s.id === at.s) && w.towns[at.t]); if (a.mode === 'cave') return !(findMarker(w, at.m) && w.caves && w.caves[at.c]) && 'world'; if (a.mode === 'town') return !inTown && 'world'; if (a.mode === 'interior') { if (!inTown) return 'world'; const b = w.towns[at.t].objects.find((o) => o.id === at.b); return !(b && b.interior) && 'town'; } return false; };
    const out = gone(); if (out) { a.mode = out; a.ed = out === 'town' ? te : out === 'cave' ? ce : we; a.ed.sel = null; } relink();
    we._hand = null; we.rasterCache = null; we._wc = null;
    if (sized) { safe(() => { we.renderer = new MA.WorldRenderer(w, { live: we.livePaint() }); we.fit(); }, 'size'); } else if (all) safe(() => { R.applyTheme(); R.renderAll(); }, 'redraw'); else if (box) R.markDirty(box[0], box[1], box[2] + 1, box[3] + 1);
    safe(() => we.restore(we.snap()), 'map'); relink();
    if (a.mode === 'town' || a.mode === 'interior') { te._ground = null; safe(() => te.restore(te.snap()), 'plan'); relink(); }
    a.changed();
    // what the editors tidied up while they were told is put back too: undo gives exactly what was there
    const now = look(w, P), own = [...new Set([...P.keys(), ...now.keys()])].filter((k) => P.get(k) !== now.get(k) && !SKIP.has(k) && !LOOSE.has(k)); if (own.length) { for (const k of own) place(w, k, P.get(k)); if (MA.Links) MA.Links.forget(); relink(); }
    safe(() => we.checkpoint(), 'joins'); // js/joints.js has to know how the lines that were just written meet, or it moves them at the next change. No step: busy
    free(); if (out || sized || all || a.mode === 'interior') safe(() => { a.ui.buildToolbar(); a.updateTopbar(); }, 'bars'); safe(() => a.ui.refreshPanel(), 'panel'); a._cache = a._cache && Object.assign(a._cache, { ed: null }); a.requestRender();
  };

  // ---------------------------------------------------------------- the list
  let id = null, base = null, live = null, undo = [], redo = [], bytes = 0, trimmed = false;
  let marked = false, acted = 0, own = false, told = false, pending = false, busy = false, timer = 0;
  const T = MA.Timeline = { get steps() { return undo.length; }, get ahead() { return redo.length; }, get bytes() { return bytes; }, get trimmed() { return trimmed; }, get at() { return undo.length ? undo[undo.length - 1].n : 0; } };
  const clear = () => { marked = own = told = pending = false; };
  const isStep = () => marked || own; // the user's doing, not the app's: a checkpoint came first, or it followed right after a click or a key
  const reset = () => { id = app().world.id; undo = []; redo = []; bytes = 0; trimmed = false; base = live = null; last = 0; clear(); };
  const ready = () => { const w = app() && app().world; if (!w || !w.terrain) return false; if (id !== w.id) reset(); if (!base) { base = live = look(w); clear(); } return true; };
  const push = (s) => { undo.push(s); bytes += s.size; for (const r of redo) bytes -= r.size; redo = []; const top = LIMIT(); while (bytes > top && undo.length > 1) { bytes -= undo.shift().size; trimmed = true; } };
  // the world drifted by itself from `base` to L: the steps on either side now begin and end there
  const absorb = (L) => {
    const fit = (list, back) => { const s = list[list.length - 1]; if (!s) return; let far; try { far = across(base, s, back); } catch (e) { console.error(e); return; } const n = back ? step(far, L) : step(L, far); n.t = s.t; n.n = s.n; bytes += n.size - s.size; list[list.length - 1] = n; };
    fit(undo, true); fit(redo, false); base = live = L;
  };
  // everything up to now belongs to the step before; what follows is a new one
  T.mark = () => { if (busy || !ready()) return; rev++; { const L = look(app().world, live), s = step(base, L); if (s.parts.length) { if (isStep()) push(s); else absorb(L); } base = live = L; } clear(); marked = true; buttons(); };
  // ends a step, without beginning one: what the app does after it (a settlement that is opened, say) goes along with it
  const seal = () => { const L = look(app().world, live), s = step(base, L); if (s.parts.length) push(s); base = live = L; rev++; clear(); T.fresh = true; buttons(); };
  // a look at a quiet moment: is there anything to undo?
  T.look = () => { timer = 0; const a = app(); if (busy || !ready()) return; if (a._pointerDown) { soon(); return; } if (!told) return; if (isStep()) { pending = true; buttons(); return; } // what the user did is looked at when the next thing begins
    const L = look(a.world, live), s = step(base, L); live = L; pending = false; if (s.parts.length) absorb(L); told = false; quiet = performance.now(); buttons(); };
  let quiet = 0; const soon = () => { if (!timer) timer = setTimeout(T.look, isStep() ? 700 : Math.max(700, quiet + cost * 25 - performance.now())); }; // while time runs the world changes all the time: at most a 25th of it goes to looking
  const buttons = () => { const a = app(); if (a && a.updateUndoButtons && a.ed) a.updateUndoButtons(); };
  // the panel is drawn once at the end, not by everybody who is told
  const change = (P, s) => { const UI = MA.ui, held = ['refreshPanel', 'buildToolbar'].map((k) => [k, UI[k]]); busy = true; for (const [k] of held) UI[k] = () => {}; const free = () => { for (const [k, f] of held) UI[k] = f; }; try { write(P, new Set(s.parts.map((o) => o.k)), free); } finally { free(); busy = false; } };
  const move = (back) => {
    if (busy || !ready()) return false; const L = look(app().world, live), d = step(base, L); if (d.parts.length) { if (isStep()) { push(d); base = live = L; } else absorb(L); }
    const from = back ? undo : redo, to = back ? redo : undo; let s; while ((s = from.pop()) && !s.parts.length) bytes -= s.size; if (!s) { clear(); return false; }
    let P; try { P = across(base, s, back); } catch (e) { from.push(s); throw e; }
    change(P, s); to.push(s); base = live = P;
    const after = look(app().world, live); if (step(base, after).parts.length) absorb(after); clear(); acted = 0; T.fresh = true; buttons(); return s;
  };

  // ---------------------------------------------------------------- where a step was, in words
  const WHERE = { settlements: 'settlements', lines: 'roads and rivers', terrain: 'the land', elev: 'the land', water: 'the water', labels: 'names', markers: 'markers and people', war: 'time and armies', events: 'events', trade: 'trade', fauna: 'animals', leaders: 'leaders', party: 'the party' };
  const nameOfPlan = (w, kind, pid) => { if (kind === 'towns') { const s = w.settlements.find((q) => q.townId === pid); return (s && s.name) || 'a settlement'; } if (kind === 'battles') { const s = MA.BattleMaps.named(w, pid); return (s && s.name) || 'a battle map'; } const m = w.markers.concat(w.settlements, w.settlements.map((s) => s.mine).filter(Boolean)).find((q) => q.caveId === pid); return (m && m.name) || 'a cave'; };
  const places = (keys) => { const w = app().world, plans = new Set(), map = new Set(); for (const k of keys) { const q = k.split(SEP); if (q[0] === 'towns' || q[0] === 'caves' || q[0] === 'battles') plans.add(nameOfPlan(w, q[0], q[1])); else if (q[0] === 'settings') map.add('map settings'); else if (WHERE[k]) map.add(WHERE[k]); else if (k !== TRAVEL && k !== 'handLand') map.add('the world'); } return { plans: [...plans], map: [...map] }; };
  const say = (s, word) => { const a = app(), p = places(s.parts.map((o) => o.k)), here = a.mode === 'world' ? null : a.mode === 'cave' ? a.caveEd.marker.name : a.mode === 'battle' ? a.battleEd.site.name : a.townEd.stl && a.townEd.stl.name; if (a.mode === 'world' ? p.map.length : p.plans.includes(here)) return; const where = p.plans.length ? 'in ' + p.plans.slice(0, 2).join(' and ') + (p.plans.length > 2 ? ' and more' : '') : p.map.length ? 'on the world map: ' + p.map.join(', ') : ''; if (where) MA.dom.toast(`${word} a change ${where}.`); };

  // ---------------------------------------------------------------- the editors' own lists now lead here
  const Old = MA.History, VIEWS = (len) => ({ get length() { return len(); }, pop() {}, push() {}, shift() {}, slice() { return []; }, splice() { return []; } });
  const undoView = VIEWS(() => undo.length + (pending || (told && marked) ? 1 : 0)), redoView = VIEWS(() => redo.length);
  MA.History = class History extends Old {
    get live() { const a = app(); return !!(a && a.world && [a.worldEd, a.townEd, a.intEd, a.caveEd, a.battleEd].some((e) => e && e.history === this)); }
    get undoStack() { return this.live ? undoView : this._u; } set undoStack(v) { this._u = v; }
    get redoStack() { return this.live ? redoView : this._r; } set redoStack(v) { this._r = v; }
    checkpoint() { if (this.live) T.mark(); else super.checkpoint(); }
    undo() { return this.live ? !!move(true) : super.undo(); }
    redo() { return this.live ? !!move(false) : super.redo(); }
    clear() { if (!this.live) super.clear(); } // opening a settlement or building no longer forgets what was done
  };
  const LOST = 'Something went wrong while undoing. Your work is safe: Save > Go back in time has a copy from every 10 seconds.';
  const go = (back) => {
    const a = app(); if (!a.world || !a.ed) return; if (a.transitioning) { clearTimeout(T._wait); T._wait = setTimeout(() => go(back), 80); return; }
    let s; try { s = move(back); } catch (e) { console.error(e); MA.dom.toast(LOST, 'error', 7000); return; }
    if (s) { a._miniVersion = (a._miniVersion || 0) + 1; a.requestRender(); say(s, back ? 'Took back' : 'Brought back'); } else MA.dom.toast(back ? 'Nothing left to undo since this world was opened. Older moments are under Save > Go back in time.' : 'Nothing to redo.', 'info', back ? 4500 : 2600); buttons();
  };

  // ---------------------------------------------------------------- moments, on disk
  let db = null; const open = () => db || (db = new Promise((ok, no) => { if (!window.indexedDB) { no(new Error('no idb')); return; } const r = indexedDB.open('dnd-map-builder-timeline', 1); r.onupgradeneeded = () => { r.result.createObjectStore('moments', { keyPath: 'key' }).createIndex('world', 'world'); r.result.createObjectStore('parts', { keyPath: 'key' }).createIndex('world', 'world'); }; r.onsuccess = () => ok(r.result); r.onerror = () => { db = null; no(r.error); }; }));
  const tx = async (mode, f) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction(['moments', 'parts'], mode); let r; t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error || new Error('storage')); r = f(t.objectStore('moments'), t.objectStore('parts')); }); };
  const all = (store, w, keysOnly) => tx('readonly', (m, p) => { const i = (store === 'moments' ? m : p).index('world'); return keysOnly ? i.getAllKeys(w) : i.getAll(w); });
  // a name made of what is in the part: the same content has the same name
  const names = new Map(); const nameOf = (k, v) => { const c = names.get(k); if (c && c.v === v) return c.n; let a = 2166136261, b = 5381; const at = typeof v === 'string' ? (i) => v.charCodeAt(i) : (i) => v[i] & 255; for (let i = 0; i < v.length; i++) { const q = at(i); a = Math.imul(a ^ q, 16777619); b = (Math.imul(b, 33) + q + (b >>> 15)) | 0; } const n = (a >>> 0).toString(36) + (b >>> 0).toString(36) + v.length.toString(36) + (typeof v === 'string' ? '' : v instanceof Int8Array ? 'i' : 'u'); names.set(k, { v, n }); return n; };
  // what a moment is made of is kept as one text: a world with many plans has thousands of parts, and reading them as an object is slow
  const lazy = (m) => { if (!m.j) return m; const j = m.j; delete m.j; let v = null; for (const k of ['parts', 'count']) Object.defineProperty(m, k, { configurable: true, get: () => (v || (v = JSON.parse(j)))[k] }); return m; };
  const zip = async (v) => { const raw = typeof v === 'string' ? enc.encode(v) : new Uint8Array(v.buffer, v.byteOffset, v.length).slice(); if (raw.length < 1500 || !window.CompressionStream) return { d: raw }; return { z: 1, d: new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()) }; };
  const unzip = async (r) => { const u = r.z ? new Uint8Array(await new Response(new Blob([r.d]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()) : r.d; const c = r.key.slice(-1); return r.cells ? (c === 'i' ? new Int8Array(u.buffer, u.byteOffset, u.length) : u) : dec.decode(u); };
  let opened = null, kept = null, writes = 0, writing = null, last = 0; // kept: { w, has: names on disk, sum: the newest moment }
  const buildings = (s) => (s ? s.split('"kind":"building"').length - 1 : 0);
  const counts = new Map(); const countOf = (n, v) => { let c = counts.get(n); if (c === undefined) { if (counts.size > 4000) counts.clear(); counts.set(n, c = buildings(v)); } return c; };
  const newest = (wid) => tx('readonly', (m) => { const box = { result: null }; m.openCursor(IDBKeyRange.bound(wid + ':', wid + ':\uffff'), 'prev').onsuccess = (e) => { box.result = e.target.result && e.target.result.value; }; return box; });
  const keep = async (P, w) => {
    let slice = performance.now(); const breathe = async () => { if (performance.now() - slice > 7) { await rest(); slice = performance.now(); } }; // P is text that nobody changes any more, so this may take its time
    if (!kept || kept.w !== w.id) { const top = await newest(w.id); if (top) lazy(top); kept = { w: w.id, has: new Set((await all('parts', w.id, true)).map((k) => k.slice(w.id.length + 1))), sum: top ? JSON.stringify(top.parts) : '' }; }
    const parts = {}, fresh = new Map(), count = {}, K = kept; for (const [k, v] of P) { const n = parts[k] = nameOf(k, v); if (!K.has.has(n)) fresh.set(n, v); const q = k.split(SEP); if (q[0] === 'towns' && q[2] === 'objects') count[q[1]] = countOf(n, v); await breathe(); }
    const sum = JSON.stringify(parts); if (sum === K.sum) return false; const rows = []; for (const [n, v] of fresh) { rows.push(Object.assign({ key: w.id + ':' + n, world: w.id, cells: typeof v !== 'string' }, await zip(v))); await breathe(); }
    const t = Date.now(), row = { key: w.id + ':' + String(t).padStart(15, '0'), world: w.id, name: w.name, t, j: JSON.stringify({ parts, count }), places: w.settlements.length }; if (opened !== w.id) row.first = 1; opened = w.id; await tx('readwrite', (m, p) => { for (const r of rows) p.put(r); m.put(row); }); for (const n of fresh.keys()) K.has.add(n); K.sum = sum; return true;
  };
  // fewer and fewer of the older ones: all of the last half hour, one a minute for three hours, one every ten minutes for two days, then one an
  // hour for 30 days (user, 2026-12-29). The first one after the world was opened (m.first) always stays that long. hard: the disk is full
  const thin = async (wid, hard) => {
    const L = (await all('moments', wid)).sort((a, b) => b.t - a.t).map(lazy), now = Date.now(), seen = new Set(), stay = [], drop = []; L.forEach((m, i) => { const age = (now - m.t) / 60000, gap = hard ? (age < 10 ? 1 : age < 1440 ? 30 : 1440) : age < 30 ? 0 : age < 180 ? 1 : age < 2880 ? 10 : 60, slot = gap && gap + ':' + Math.floor(m.t / 60000 / gap); if (i && (age > 43200 || (gap && seen.has(slot) && (hard || !m.first)))) drop.push(m); else { seen.add(slot); stay.push(m); } });
    const used = new Set(); let t0 = performance.now(); for (const m of stay) { for (const k in m.parts) used.add(wid + ':' + m.parts[k]); if (performance.now() - t0 > 7) { await rest(); t0 = performance.now(); } } const parts = (await all('parts', wid, true)).filter((k) => !used.has(k)); if (drop.length || parts.length) await tx('readwrite', (m, p) => { for (const d of drop) m.delete(d.key); for (const k of parts) p.delete(k); }); kept = null; return drop.length;
  };
  // one at a time
  const every = () => Math.min(30000, Math.max(EVERY, (cost + spent) * 40)); // a world that takes this computer long gets its copies a little further apart
  let spent = 0;
  T.keep = (now) => {
    const a = app(); if (writing) return now ? writing.then(() => T.keep(now)) : writing; if (busy || !ready() || T.off || (MA.Recovery && MA.Recovery.paused)) return Promise.resolve(false); if (!now && (a._pointerDown || !T.fresh || Date.now() - last < every() - 500)) return Promise.resolve(false);
    const w = a.world, tries = T.tries || 0;
    writing = (async () => {
      let P = null; try {
        // somebody is waiting, or it kept changing (time is running): all at once. Otherwise in slices, so that nothing stutters
        if (now || tries > 2) { P = look(w, live); live = P; } else { P = await lookSoftly(w, live); if (!P) { T.tries = tries + 1; return false; } live = P; }
        T.tries = 0; T.fresh = false; last = Date.now(); const t = performance.now(); const r = await keep(P, w); spent = Math.min(300, performance.now() - t) / 4; if (++writes % 40 === 0) await thin(w.id); T.fails = 0; return r;
      } catch (e) { console.warn('moment not kept', e); kept = null; T.fresh = true; T.fails = (T.fails || 0) + 1; try { if (T.fails === 1) await thin(w.id, true); } catch (e2) { /* try again next time */ } if (T.fails === 3) MA.dom.toast('The copies of every 10 seconds can\'t be stored right now: this browser\'s storage may be full. Undo still works.', 'warn', 8000); return false; } finally { writing = null; }
    })(); return writing;
  };
  T.moments = async () => (await all('moments', app().world.id)).sort((a, b) => b.t - a.t).map(lazy);
  // all of them in one go: asking for each on its own took a slow laptop ten seconds and more
  const got = async (wid, names) => { const out = new Map(); await tx('readonly', (_, p) => { for (const n of new Set(names)) p.get(wid + ':' + n).onsuccess = (e) => out.set(n, e.target.result); }); return names.map((n) => out.get(n)); };
  T.partsOf = async (m, only, want) => { const P = new Map(), keys = Object.keys(m.parts).filter((k) => (!only || k.startsWith(only)) && (!want || want(k))), rows = await got(m.world, keys.map((k) => m.parts[k])); for (let i = 0; i < keys.length; i++) { if (!rows[i]) throw new Error('A part of this copy is missing.'); P.set(keys[i], await unzip(rows[i])); } return P; };
  // back to a moment, the whole world or one plan. It is an undo step like any other
  T.goTo = async (m, townId) => {
    const only = townId && 'towns' + SEP + townId + SEP, got = await T.partsOf(m, only); if (!got.size) throw new Error('This settlement had no plan yet at that moment.'); if (app().world.id !== m.world) throw new Error('Another world is open now.');
    await T.keep(true); still(); T.mark(); const L = look(app().world, live); let to; if (only) { to = new Map(L); for (const k of L.keys()) if (k.startsWith(only)) to.delete(k); for (const [k, v] of got) to.set(k, v); } else { to = got; if (L.has(TRAVEL)) to.set(TRAVEL, L.get(TRAVEL)); else to.delete(TRAVEL); }
    return turnInto(L, to, only); };
  const still = () => safe(() => { const L = MA.Life && MA.Life.time; if (L && L.running) L.pause(); }); // time does not run on through it
  // a full copy of this same world, such as a snapshot. Only what differs is written, so the map is not built again
  T.toWorld = async (w) => {
    if (app().world.id !== w.id) throw new Error('Another world is open now.'); await T.keep(true); still(); T.mark(); const L = look(app().world, live), to = look(w, L); if (L.has(TRAVEL)) to.set(TRAVEL, L.get(TRAVEL)); else to.delete(TRAVEL); return turnInto(L, to, null);
  };
  // makes the world what `to` says, as one undo step
  const turnInto = (L, to, only) => {
    base = live = L; const s = step(L, to); if (!s.parts.length) { clear(); return false; } push(s); change(to, s); busy = true; try { if (!only && MA.Travel) { const w = app().world, D = MA.Travel.data(); D.trips = D.trips.filter((t) => !(t.pc ? w.party && w.party.pcs.some((p) => p.id === t.pc.id) : w.markers.some((q) => q.id === t.m.id && !q.away))); MA.Travel.settle(); MA.Travel.save(); } } finally { busy = false; }
    base = live = to; const after = look(app().world, live); if (step(base, after).parts.length) absorb(after); clear(); acted = 0; T.fresh = true; buttons(); return true;
  };

  // ---------------------------------------------------------------- one settlement as it was, from any copy
  const STAYS = ['id', 'x', 'y', 'fit', 'owner', 'capital', 'toll', 'seaTolls', 'seaLinks', 'harbour', 'hidden', 'known', 'group', 'layer', 'lock', 'unlocked', 'parent', 'under', 'loyal', 'cared', 'chest', 'sent', 'worked']; // stays with the place on the map: STAYS in js/carry.js
  const HEAVY = new Set(['terrain', 'elev', 'water', 'lines', 'labels', 'handLand', 'markers', TRAVEL]);
  const said = (s) => { const o = {}; for (const k in s) if (!STAYS.includes(k)) o[k] = s[k]; return JSON.stringify(o); };
  const built = (t) => (t ? (t.objects || []).filter((o) => o.kind === 'building').length : 0);
  let held = null; // the copy that was looked at last: { key, w }
  // the world of a copy, as far as settlements need it. c = { t, m: a moment } or { t, sn: a full snapshot }
  T.worldOf = async (c) => {
    const key = c.m ? c.m.key : c.sn.key; if (held && held.key === key) return held.w; let w;
    if (c.sn) w = await MA.storage.loadSnapshot(key); else { w = { id: c.m.world, name: c.m.name, settings: {}, settlements: [], towns: {}, caves: {}, battles: {}, markers: [], lines: [] }; const P = await T.partsOf(c.m, null, (k) => !HEAVY.has(k)); let t0 = performance.now(); for (const [k, v] of P) if (typeof v === 'string') { place(w, k, v); if (performance.now() - t0 > 12) { await rest(); t0 = performance.now(); } } }
    held = { key, w }; return w;
  };
  // puts settlement `sid` of a copy back: in the place of the one that is there, or, when it is gone, where it used to be. One undo step
  T.bring = async (c, sid) => {
    const a = app(), C = MA.Carry, w = a.world, we = a.worldEd, old = await T.worldOf(c), o = old.settlements.find((s) => s.id === sid); if (!o) throw new Error('This settlement is not in that copy.'); if (old.id !== w.id || a.world !== w) throw new Error('Another world is open now.');
    const inIt = (a.mode === 'town' || a.mode === 'interior') && a.townEd.stl && a.townEd.stl.id === sid, clip = C.pack({ kind: 'world', world: old, centerOf: (t, q) => [q.x, q.y] }, [{ type: 'settlement', id: o.id, o }]);
    still(); if (a.mode !== 'world') await a.exitToWorld(); await T.keep(true); const s = w.settlements.find((q) => q.id === sid), panel = a.ui.refreshPanel; a.ui.refreshPanel = () => {}; // the panel is drawn once, at the end
    try {
    if (s) { if (!C.replace(we, s, clip)) throw new Error('It could not be replaced.'); }
    else { we.checkpoint(); if (o.townId && w.towns[o.townId] && !w.settlements.some((q) => q.townId === o.townId)) delete w.towns[o.townId]; /* the plan a deleted settlement leaves behind: its ids are free again */ const L = C.put(we, clip, clip.c); a.changed(); if (L[0]) { sid = L[0].id; we.select(L[0]); } if (we.renderer && we.renderer.markDirty) we.renderer.markDirty(o.x - 3, o.y - 3, o.x + 3, o.y + 3); }
    seal(); } finally { a.ui.refreshPanel = panel; }
    a.ui.refreshPanel(); a.requestRender(); const now = w.settlements.find((q) => q.id === sid); if (inIt && now && now.townId) await a.enterTown(now); return now;
  };

  // ---------------------------------------------------------------- the window
  const ago = (t) => { const d = (Date.now() - t) / 1000; return d < 60 ? Math.max(1, Math.round(d)) + ' s ago' : d < 3600 ? Math.round(d / 60) + ' min ago' : d < 86400 ? Math.round(d / 3600) + ' h ago' : Math.round(d / 86400) + ' days ago'; };
  const clock = (t) => { const d = new Date(t), today = d.toDateString() === new Date().toDateString(); return (today ? '' : d.toLocaleDateString() + ' ') + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }); };
  const howMany = (n) => (n === 1 ? '1 building' : n + ' buildings');
  const picture = (w, s) => { const t0 = s.townId && w.towns[s.townId]; if (!t0) return h('p', { class: 'hint' }, 'No town plan to show.'); const t = Object.assign({}, t0, { settings: Object.assign(MA.Town.defaultSettings(), { showNames: false, showIcons: false }) }); t.settings.grid = Object.assign({}, t.settings.grid, { type: 'none' });
    const ed = new MA.TownEditor(app()), k = Math.min(460 / t.W, 320 / t.H), cv = h('canvas', { width: Math.round(t.W * k), height: Math.round(t.H * k) }), v = new MA.View(); Object.assign(v, { vw: cv.width, vh: cv.height, dpr: 1, cam: { x: t.W / 2, y: t.H / 2, z: k } }); Object.assign(ed, { world: app().world, stl: s, town: t, view: v, sel: null, draft: null, drawOverlay() {} }); ed.render(cv.getContext('2d'), { export: true }); return cv; };
  // now and then, next to each other
  const both = async (c, sid) => {
    const old = await T.worldOf(c), w = app().world, was = old.settlements.find((s) => s.id === sid), now = w.settlements.find((s) => s.id === sid); if (!was) return h('p', { class: 'hint' }, 'This settlement is not in that copy.');
    const card = (head, W0, s, cls) => { const box = h('div', { class: 'cy-card ' + cls }, h('small', {}, head), h('b', {}, s ? s.name || 'Unnamed' : 'Not on the map any more'), h('span', {}, s ? (s.townId && W0.towns[s.townId] ? howMany(built(W0.towns[s.townId])) : 'no town plan') : '')); if (s) try { box.appendChild(picture(W0, s)); } catch (e) { console.error(e); box.appendChild(h('p', { class: 'hint' }, 'It could not be drawn.')); } return box; };
    const left = card('Now', w, now, 'old'); await rest(); return h('div', { class: 'cy-two' }, left, h('span', { class: 'cy-arrow', 'aria-hidden': 'true' }, '→'), card('At ' + clock(c.t), old, was, 'new'));
  };
  // sid: only this settlement. first: { sn } or { m } opens straight at what is in that copy
  T.open = async (sid, first) => {
    const a = app(), w = a.world; if (T.isOpen) return; T.isOpen = true; let close = () => {}, over = false, busyNow = false, turn = 0; const rows = h('div', { class: 'snaps tl-rows' }), top = h('div', { class: 'tl-top' }), body = h('div', {}, top, rows);
    const name = () => { const s = w.settlements.find((q) => q.id === sid); return s ? s.name || 'this settlement' : ''; };
    const wait = (text) => rows.replaceChildren(h('p', { class: 'tl-wait', role: 'status' }, text)); wait('Looking for copies…');
    const shown = MA.dom.modal({ title: sid ? `Take ${name()} back in time` : 'Go back in time', wide: true, body, buttons: [{ label: 'Close', value: null }], onOpen: (box, c) => { close = () => c(null); } }).then(() => { over = true; T.isOpen = false; held = null; });
    await new Promise((r) => setTimeout(r, 30)); await T.keep(true); let list = [], snaps = []; try { list = await T.moments(); } catch (e) { console.warn(e); } snaps = await MA.storage.listSnapshots(w.id); if (over) return;
    const oldest = list.length ? list[list.length - 1].t : Infinity; const items = list.map((m) => ({ t: m.t, m })).concat(snaps.filter((q) => q.t < oldest || (q.manual && !/^Before .* was replaced$/.test(q.reason || ''))).map((sn) => ({ t: sn.t, sn }))).sort((p, q) => q.t - p.t);
    // one thing at a time, and it says so: on a slow computer people clicked again, and it all began twice
    const doing = (f) => async (e) => { const b = e.currentTarget; if (busyNow) return; busyNow = true; const was = b.textContent; b.textContent = 'Working…'; body.classList.add('tl-busy'); await new Promise((r) => setTimeout(r, 30)); try { await f(b); } catch (x) { console.error(x); MA.dom.toast('That did not work, and nothing was changed: ' + x.message, 'error', 6000); } finally { busyNow = false; body.classList.remove('tl-busy'); if (b.textContent === 'Working…') b.textContent = was; } };
    const bring = (c, id, nm) => doing(async () => { const there = w.settlements.some((s) => s.id === id); close(); const s = await T.bring(c, id); await a.saveNow(); MA.dom.toast(there ? `${s.name} is back to how it was at ${clock(c.t)}. Ctrl+Z takes that back.` : `${nm} is on the map again. Ctrl+Z takes that back.`, 'info', 5000); });
    const world = (c) => doing(async () => { let did = true; if (c.sn) { await MA.Safety.restore(c.sn, false); close(); return; } did = await T.goTo(c.m); close(); await a.saveNow(); MA.dom.toast(did ? `The world is back to how it was at ${clock(c.t)}. Ctrl+Z takes that back.` : 'Nothing is different from that moment.', 'info', 5000); });
    const row = (when, small, what, pic, ...btns) => h('div', { class: 'snap-row' }, h('div', { class: 'snap-when' }, h('b', {}, when), h('small', {}, small)), h('div', { class: 'snap-why' }, what), h('div', { class: 'snap-btns' }, ...btns), pic);
    const look = (c, id, pic) => { const b = h('button', { class: 'btn', 'aria-expanded': 'false' }, 'Look'); b.onclick = doing(async () => { const on = !pic.firstChild; pic.replaceChildren(...(on ? [await both(c, id)] : [])); b.setAttribute('aria-expanded', String(on)); b.textContent = on ? 'Hide' : 'Look'; }); return b; };
    const why = (sn) => (sn.manual ? sn.reason || 'Saved by hand' : 'Automatic snapshot');

    // every copy of the world
    const all = (n = 60) => {
      turn++; top.replaceChildren(h('p', { class: 'hint' }, 'A copy is kept every 10 seconds while you work, for 30 days. Older ones are further apart: one a minute after half an hour, one every ten minutes after three hours, one an hour after two days, and always the first one each time you open the world. Going back can itself be undone.')); rows.innerHTML = '';
      if (!items.length) rows.appendChild(h('p', {}, 'There are no copies yet. The first one is made within 10 seconds of a change.'));
      items.slice(0, n).forEach((c) => { const i = c.m ? list.indexOf(c.m) : -1, prev = i >= 0 && list[i + 1], diff = prev ? [...new Set(Object.keys(c.m.parts).concat(Object.keys(prev.parts)))].filter((k) => c.m.parts[k] !== prev.parts[k]) : [], p = places(diff);
        rows.appendChild(row(clock(c.t), ago(c.t), c.sn ? why(c.sn) : prev ? p.plans.concat(p.map).slice(0, 4).join(', ') || 'Small changes' : 'The first of these copies', null, h('button', { class: 'btn', title: 'Put back only one settlement from this copy, also one that is gone', onclick: doing(() => inside(c)) }, 'Settlements…'), h('button', { class: 'btn primary', onclick: world(c) }, 'Whole world'))); });
      if (items.length > n) rows.appendChild(h('button', { class: 'btn', onclick: () => all(n + 100) }, `Show more (${items.length - n} older)`));
    };
    // the settlements in one copy that are gone or different now, the ones that lost most first
    const inside = async (c) => {
      turn++; const old = await T.worldOf(c), out = []; let same = 0, t0 = performance.now(); if (over) return;
      for (const s of old.settlements) { const now = w.settlements.find((q) => q.id === s.id), p = old.towns[s.townId], q = now && w.towns[now.townId], n = built(p), m = built(q); const plan = (t) => (t ? JSON.stringify([t.objects, t.lines, t.polys]) : ''); if (now && n === m && said(now) === said(s) && plan(p) === plan(q)) same++; else out.push({ s, now, n, m }); if (performance.now() - t0 > 12) { await rest(); t0 = performance.now(); } }
      out.sort((p, q) => !!p.now - !!q.now || (q.n - q.m) - (p.n - p.m) || String(p.s.name).localeCompare(q.s.name)); const lead = [h('p', { class: 'hint' }, `Settlements as they were at ${clock(c.t)}. Bringing one back changes nothing else on the map.` + (same ? ` ${same} ${same === 1 ? 'is' : 'are'} the same as now and not listed.` : ''))]; if (items.length) lead.unshift(h('button', { class: 'btn', onclick: () => { if (!busyNow) all(); } }, '◂ All copies')); top.replaceChildren(...lead); rows.innerHTML = ''; rows.scrollTop = 0;
      if (!out.length) rows.appendChild(h('p', {}, 'Every settlement in this copy is the same now.'));
      for (const { s, now, n, m } of out) { const pic = h('div', { class: 'tl-pic' }); rows.appendChild(row(s.name || 'Unnamed', (MA.SETTLEMENTS[s.type] || {}).name || '', now ? (n || m ? `${howMany(n)} then, ${m} now` : 'Its name or details were different') : `Gone from the map${n ? ', ' + howMany(n) + ' then' : ''}`, pic, look(c, s.id, pic), h('button', { class: 'btn primary', onclick: bring(c, s.id, s.name) }, now ? 'Take back to this' : 'Bring it back'))); }
    };
    // the versions of one settlement: a row for each time it changed
    const versions = async () => {
      const my = ++turn, s0 = w.settlements.find((q) => q.id === sid); let last = null, n = 0, limit = 40, t0 = performance.now(), i = 0; const recs = new Map(), use = items.filter((c) => c.m || !/^Recent/.test(c.sn.reason || ''));
      top.replaceChildren(h('p', { class: 'hint' }, 'Earlier versions of this settlement. Its place on the map, its roads and everything around it stay as they are now. Ctrl+Z takes it back.')); rows.innerHTML = ''; const end = h('p', { class: 'tl-wait', role: 'status' }, 'Looking for versions…'); rows.appendChild(end);
      const recOf = async (m) => { const k = m.parts.settlements; if (!k) return null; if (!recs.has(k)) { const P = await T.partsOf(m, null, (q) => q === 'settlements'), o = JSON.parse(P.get('settlements')).find((q) => q.id === sid); recs.set(k, o ? { text: said(o), townId: o.townId, cave: o.caveId, mine: o.mine && o.mine.caveId, name: o.name } : null); } return recs.get(k); };
      const sigOf = async (m) => { const r = await recOf(m); if (!r) return null; const at = ['towns' + SEP + r.townId + SEP, r.cave && 'caves' + SEP + r.cave + SEP, r.mine && 'caves' + SEP + r.mine + SEP].filter(Boolean); let q = r.text; for (const k in m.parts) if (at.some((x) => k.startsWith(x)) && !k.includes(SEP + 'settings' + SEP)) q += k + m.parts[k]; return { q, n: r.townId && m.count[r.townId], name: r.name }; };
      const add = (c, what) => { const pic = h('div', { class: 'tl-pic' }); end.before(row(clock(c.t), ago(c.t), what, pic, look(c, sid, pic), h('button', { class: 'btn primary', onclick: bring(c, sid, s0.name) }, 'Take back to this'))); n++; };
      const go = async () => {
        end.replaceChildren('Looking for versions…'); for (; i < use.length && n < limit; i++) {
          const c = use[i]; if (performance.now() - t0 > 12) { await rest(); if (over || my !== turn) return; t0 = performance.now(); } if (c.sn) { add(c, why(c.sn) + ' of the whole world'); continue; }
          let g; try { g = await sigOf(c.m); } catch (e) { console.warn(e); continue; } if (!g) { last = null; continue; }
          if (c.m === list[0] && !T.fails) { last = g.q; continue; } // that is how it is now
          // the row stands for the newest copy of this version
          if (g.q !== last) { last = g.q; add(c, (g.name !== s0.name ? g.name + ', ' : '') + (g.n === undefined || g.n === null || g.n === '' ? 'no town plan yet' : howMany(g.n))); }
        }
        if (over || my !== turn) return; if (i < use.length) end.replaceChildren(h('button', { class: 'btn', onclick: () => { limit += 60; go(); } }, 'Show older versions')); else end.textContent = n ? '' : 'There is no earlier version of it yet. A copy is kept every 10 seconds while you work.';
      }; await go();
    };
    try { if (first) await inside(first); else if (sid) await versions(); else all(); } catch (e) { console.error(e); rows.replaceChildren(h('p', {}, 'The copies could not be read: ' + e.message)); } return shown;
  };

  // ---------------------------------------------------------------- wiring
  document.addEventListener('DOMContentLoaded', () => {
    const a = app(); if (!a) return; a.undo = () => go(true); a.redo = () => go(false);
    wrap(a, 'changed', function (base0, ...q) { const r = base0(...q); rev++; if (!busy) { const first = !told; told = true; if (a._pointerDown || performance.now() - acted < 1500) own = true; T.fresh = true; soon(); if (first) buttons(); } return r; });
    // the same world put back from a snapshot is a step too; another world starts a new list
    wrap(a, 'setWorld', function (base0, w) { const same = id && w && id === w.id && base; if (same) T.mark(); busy = true; let r; try { r = base0(w); } finally { busy = false; } if (same) { marked = told = true; soon(); } else { reset(); T.fresh = true; setTimeout(() => { ready(); buttons(); }, 0); } return r; });
    const act = (e) => { if (e.type === 'keydown' && /^(control|shift|alt|meta|z|y)$/i.test(e.key || '') && (e.ctrlKey || e.metaKey || e.key.length > 1)) return; acted = performance.now(); }; for (const k of ['pointerdown', 'keydown', 'input', 'drop']) window.addEventListener(k, act, true);
    // Ctrl+Z also works while a slider, tick box or list has the focus, or a text box in which nothing was typed
    let began = null; document.addEventListener('focusin', (e) => { began = e.target && 'value' in e.target ? { el: e.target, v: e.target.value } : null; });
    window.addEventListener('keydown', (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return; const k = (e.key || '').toLowerCase(), back = k === 'z' && !e.shiftKey, on = k === 'y' || (k === 'z' && e.shiftKey); if (!back && !on) return; const el = e.target, tag = (el.tagName || '').toLowerCase(); if (!/^(input|select|textarea)$/.test(tag)) return;
      if ($('.modal-back') || (MA.wizard && MA.wizard.el) || (MA.Explore && MA.Explore.active) || !el.closest('#left, #right, #topbar, #stage, #worldbar, #zoombar')) return; const plain = tag === 'select' || (tag === 'input' && /^(range|checkbox|radio|color|button)$/.test(el.type)); if (!plain && !(began && began.el === el && began.v === el.value)) return;
      e.preventDefault(); e.stopImmediatePropagation(); el.blur(); if (back) a.undo(); else a.redo();
    }, true);
    setInterval(() => { T.keep(); }, 2500); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && T.fresh) T.keep(true); });
    const rm = MA.storage.remove; MA.storage.remove = async (wid) => { const r = await rm(wid); try { const [m, p] = [await all('moments', wid, true), await all('parts', wid, true)]; await tx('readwrite', (x, y) => { for (const k of m) x.delete(k); for (const k of p) y.delete(k); }); } catch (e) { console.warn(e); } return r; };
    const st = document.createElement('style'); st.textContent = '.tl-rows .tl-pic{grid-column:1/-1}.tl-rows .tl-pic:empty{display:none}.tl-rows canvas{max-width:100%;border:1px solid #b89a66;border-radius:4px;display:block;margin:6px auto 0}.tl-wait{padding:10px 4px;opacity:.8}.tl-wait:empty{display:none}.tl-top .btn{margin-bottom:6px}.tl-busy{cursor:progress}.tl-busy .btn{opacity:.6}'; document.head.appendChild(st);
  });
  // right-click: a settlement on the map, the ground, and inside a settlement
  if (MA.Menu) {
    wrap(MA.Menu, 'objectItems', function (base0, ed, type, o, ...q) { const items = base0(ed, type, o, ...q); if (ed.kind === 'world' && type === 'settlement') { const i = items.findIndex((x) => x && x.label === 'Rename…'); items.splice(i < 0 ? items.length : i + 1, 0, { label: 'Take back in time…', icon: 'backward-time', tip: 'Puts back an earlier version of this settlement', action: () => T.open(o.id) }); } return items; });
    wrap(MA.Menu, 'groundItems', function (base0, ed, ...q) { const items = base0(ed, ...q); if (ed.kind === 'town' && app().mode === 'town' && ed.stl) items.push('sep', { label: 'Take this settlement back in time…', icon: 'backward-time', action: () => T.open(ed.stl.id) }); else if (ed.kind === 'world') items.push('sep', { label: 'Bring back a lost settlement…', icon: 'backward-time', tip: 'From an earlier copy of this world', action: () => T.open() }); return items; });
  }
  // the Save menu, the Recovery centre and the quick search
  const Sf = MA.Safety; if (Sf) wrap(Sf, 'toggleMenu', function (base0) { const r = base0(), m = $('#save-menu'); if (!m || m.classList.contains('hidden')) return r; const b = h('button', { class: 'mi', html: MA.icon.svg('backward-time') + '<span><b>Go back in time…</b><small>A copy from every 10 seconds, of the world or one settlement</small></span>' }); b.onclick = () => { m.classList.add('hidden'); T.open((app().mode === 'town' || app().mode === 'interior') && app().townEd.stl ? app().townEd.stl.id : undefined); }; const first = m.querySelector('.mi'); if (first) first.after(b); else m.appendChild(b); return r; });
})(window.MA);
