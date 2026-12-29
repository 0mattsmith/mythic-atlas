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
  const look = (w, before) => {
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
      else if ((k === 'towns' || k === 'caves' || k === 'battles') && v) { for (const id of Object.keys(v)) { const t = v[id]; if (!t) continue; for (const q of Object.keys(t)) { if (q === 'settings') settings(k + SEP + id + SEP + 'settings' + SEP, t[q]); else put(k + SEP + id + SEP + q, t[q]); } } }
      else if (k === 'markers') put(k, v.filter((m) => !m.away)); // travellers passing through are put on the map by js/travel.js
      else put(k, v);
    }
    if (MA.Travel && MA.Travel.data) put(TRAVEL, Object.assign({}, MA.Travel.data(), { done: undefined, seen: undefined }));
    return P;
  };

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
  T.mark = () => { if (busy || !ready()) return; { const L = look(app().world, live), s = step(base, L); if (s.parts.length) { if (isStep()) push(s); else absorb(L); } base = live = L; } clear(); marked = true; buttons(); };
  // a look at a quiet moment: is there anything to undo?
  T.look = () => { timer = 0; const a = app(); if (busy || !ready()) return; if (a._pointerDown) { soon(); return; } if (!told) return; const L = look(a.world, live), s = step(base, L); live = L; pending = false; if (s.parts.length) { if (isStep()) pending = true; else absorb(L); } else told = false; buttons(); };
  const soon = () => { if (!timer) timer = setTimeout(T.look, 700); };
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
  const zip = async (v) => { const raw = typeof v === 'string' ? enc.encode(v) : new Uint8Array(v.buffer, v.byteOffset, v.length).slice(); if (raw.length < 1500 || !window.CompressionStream) return { d: raw }; return { z: 1, d: new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()) }; };
  const unzip = async (r) => { const u = r.z ? new Uint8Array(await new Response(new Blob([r.d]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()) : r.d; const c = r.key.slice(-1); return r.cells ? (c === 'i' ? new Int8Array(u.buffer, u.byteOffset, u.length) : u) : dec.decode(u); };
  let kept = null, writes = 0, writing = null, last = 0; // kept: { w, has: names on disk, sum: the newest moment }
  const buildings = (s) => (s ? s.split('"kind":"building"').length - 1 : 0);
  const keep = async (P, w) => {
    if (!kept || kept.w !== w.id) { const L = await all('moments', w.id), top = L[L.length - 1]; kept = { w: w.id, has: new Set((await all('parts', w.id, true)).map((k) => k.slice(w.id.length + 1))), sum: top ? JSON.stringify(top.parts) : '' }; }
    const parts = {}, fresh = [], count = {}; for (const [k, v] of P) { const n = parts[k] = nameOf(k, v); if (!kept.has.has(n) && !fresh.some((q) => q[0] === n)) fresh.push([n, v]); const q = k.split(SEP); if (q[0] === 'towns' && q[2] === 'objects') count[q[1]] = buildings(v); }
    const sum = JSON.stringify(parts); if (sum === kept.sum) return false; const rows = []; for (const [n, v] of fresh) rows.push(Object.assign({ key: w.id + ':' + n, world: w.id, cells: typeof v !== 'string' }, await zip(v)));
    const t = Date.now(); await tx('readwrite', (m, p) => { for (const r of rows) p.put(r); m.put({ key: w.id + ':' + String(t).padStart(15, '0'), world: w.id, name: w.name, t, parts, count, places: w.settlements.length }); }); for (const [n] of fresh) kept.has.add(n); kept.sum = sum; return true;
  };
  // fewer and fewer of the older ones: all of the last half hour, one a minute for three hours, one every ten minutes for two days, then one a day for a month
  const thin = async (wid, hard) => {
    const L = (await all('moments', wid)).sort((a, b) => b.t - a.t), now = Date.now(), seen = new Set(), stay = [], drop = []; L.forEach((m, i) => { const age = (now - m.t) / 60000, gap = hard ? (age < 10 ? 1 : 30) : age < 30 ? 0 : age < 180 ? 1 : age < 2880 ? 10 : 1440, slot = gap && gap + ':' + Math.floor(m.t / 60000 / gap); if (i && (age > 43200 || (gap && seen.has(slot)))) drop.push(m); else { seen.add(slot); stay.push(m); } });
    const used = new Set(); for (const m of stay) for (const k in m.parts) used.add(wid + ':' + m.parts[k]); const parts = (await all('parts', wid, true)).filter((k) => !used.has(k)); if (drop.length || parts.length) await tx('readwrite', (m, p) => { for (const d of drop) m.delete(d.key); for (const k of parts) p.delete(k); }); kept = null; return drop.length;
  };
  // one at a time
  T.keep = (now) => {
    const a = app(); if (writing) return now ? writing.then(() => T.keep(now)) : writing; if (busy || !ready() || T.off || (MA.Recovery && MA.Recovery.paused)) return Promise.resolve(false); if (!now && (a._pointerDown || !T.fresh || Date.now() - last < EVERY - 500)) return Promise.resolve(false);
    { const L = look(a.world, live); live = L; } T.fresh = false; last = Date.now(); const P = live, w = a.world;
    writing = (async () => { try { const r = await keep(P, w); if (++writes % 40 === 0) await thin(w.id); T.fails = 0; return r; } catch (e) { console.warn('moment not kept', e); kept = null; T.fresh = true; T.fails = (T.fails || 0) + 1; try { if (T.fails === 1) await thin(w.id, true); } catch (e2) { /* try again next time */ } if (T.fails === 3) MA.dom.toast('The copies of every 10 seconds can\'t be stored right now: this browser\'s storage may be full. Undo still works.', 'warn', 8000); return false; } finally { writing = null; } })(); return writing;
  };
  T.moments = async () => (await all('moments', app().world.id)).sort((a, b) => b.t - a.t);
  T.partsOf = async (m, only) => { const P = new Map(), keys = Object.keys(m.parts).filter((k) => !only || k.startsWith(only)), rows = await Promise.all(keys.map((k) => tx('readonly', (_, p) => p.get(m.world + ':' + m.parts[k])))); for (let i = 0; i < keys.length; i++) { if (!rows[i]) throw new Error('A part of this copy is missing.'); P.set(keys[i], await unzip(rows[i])); } return P; };
  // back to a moment, the whole world or one plan. It is an undo step like any other
  T.goTo = async (m, townId) => {
    const only = townId && 'towns' + SEP + townId + SEP, got = await T.partsOf(m, only); if (!got.size) throw new Error('This settlement had no plan yet at that moment.'); if (app().world.id !== m.world) throw new Error('Another world is open now.');
    await T.keep(true); T.mark(); const L = look(app().world, live); let to; if (only) { to = new Map(L); for (const k of L.keys()) if (k.startsWith(only)) to.delete(k); for (const [k, v] of got) to.set(k, v); } else { to = got; if (L.has(TRAVEL)) to.set(TRAVEL, L.get(TRAVEL)); else to.delete(TRAVEL); }
    base = live = L; const s = step(L, to); if (!s.parts.length) { clear(); return false; } push(s); change(to, s); busy = true; try { if (!only && MA.Travel) { const w = app().world, D = MA.Travel.data(); D.trips = D.trips.filter((t) => !(t.pc ? w.party && w.party.pcs.some((p) => p.id === t.pc.id) : w.markers.some((q) => q.id === t.m.id && !q.away))); MA.Travel.settle(); MA.Travel.save(); } } finally { busy = false; }
    base = live = to; const after = look(app().world, live); if (step(base, after).parts.length) absorb(after); clear(); acted = 0; T.fresh = true; buttons(); return true;
  };

  // ---------------------------------------------------------------- the window
  const ago = (t) => { const d = (Date.now() - t) / 1000; return d < 60 ? Math.max(1, Math.round(d)) + ' s ago' : d < 3600 ? Math.round(d / 60) + ' min ago' : d < 86400 ? Math.round(d / 3600) + ' h ago' : Math.round(d / 86400) + ' days ago'; };
  const clock = (t) => { const d = new Date(t), today = d.toDateString() === new Date().toDateString(); return (today ? '' : d.toLocaleDateString() + ' ') + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }); };
  const picture = async (m, s) => { const P = await T.partsOf(m, 'towns' + SEP + s.townId + SEP), t = { settings: Object.assign(MA.Town.defaultSettings(), { showNames: false, showIcons: false }) }; t.settings.grid.type = 'none'; for (const [k, v] of P) { const q = k.split(SEP); if (q[2] !== 'settings') t[q[2]] = JSON.parse(v); }
    const ed = new MA.TownEditor(app()), k = Math.min(620 / t.W, 400 / t.H), cv = h('canvas', { width: Math.round(t.W * k), height: Math.round(t.H * k) }), v = new MA.View(); Object.assign(v, { vw: cv.width, vh: cv.height, dpr: 1, cam: { x: t.W / 2, y: t.H / 2, z: k } }); Object.assign(ed, { world: app().world, stl: s, town: t, view: v, sel: null, draft: null, drawOverlay() {} }); ed.render(cv.getContext('2d'), { export: true }); return cv; };
  T.open = async () => {
    const a = app(), w = a.world; await T.keep(true); let list; try { list = await T.moments(); } catch (e) { MA.dom.modal({ title: 'Go back in time', body: '<p>This browser does not let the app store copies, so there is nothing to go back to. Undo still works.</p>' }); return; }
    const planned = w.settlements.filter((s) => s.townId && w.towns[s.townId]).sort((p, q) => p.name.localeCompare(q.name)); let who = (a.mode === 'town' || a.mode === 'interior') && a.townEd.stl ? a.townEd.stl.id : '', shown = 60, close = () => {}; const rows = h('div', { class: 'snaps tl-rows' });
    const sel = h('select', { 'aria-label': 'What to put back' }, h('option', { value: '' }, 'The whole world'), ...planned.map((s) => h('option', { value: s.id, selected: s.id === who }, 'Only ' + s.name))); sel.addEventListener('change', () => { who = sel.value; shown = 60; draw(); });
    const back = async (m, s) => { try { const did = await T.goTo(m, s && s.townId); close(); MA.dom.toast(did ? `${s ? s.name : 'The world'} is back to how it was at ${clock(m.t)}. Ctrl+Z takes that back.` : 'Nothing is different from that moment.', 'info', 5000); } catch (e) { console.error(e); MA.dom.toast('Could not go back: ' + e.message, 'error', 6000); } };
    const draw = () => {
      rows.innerHTML = ''; const s = who && planned.find((q) => q.id === who), only = s && 'towns' + SEP + s.townId + SEP, sig = (m) => JSON.stringify(Object.keys(m.parts).filter((k) => !only || k.startsWith(only)).sort().map((k) => [k, m.parts[k]])); const use = []; // one row for each time it changed
      if (s) { const sigs = list.map(sig); list.forEach((m, i) => { if (sigs[i] !== '[]' && sigs[i] !== sigs[i + 1]) use.push([m, list[i + 1]]); }); } else list.forEach((m, i) => use.push([m, list[i + 1]]));
      if (!use.length) rows.appendChild(h('p', {}, 'There are no copies yet. The first one is made within 10 seconds of a change.'));
      for (const [m, prev] of use.slice(0, shown)) {
        const diff = prev ? [...new Set(Object.keys(m.parts).concat(Object.keys(prev.parts)))].filter((k) => m.parts[k] !== prev.parts[k]) : [], p = places(diff), what = s ? `${m.count[s.townId] || 0} buildings` : prev ? p.plans.concat(p.map).slice(0, 4).join(', ') || 'Small changes' : 'The oldest copy', pic = h('div', { class: 'tl-pic' });
        rows.appendChild(h('div', { class: 'snap-row' }, h('div', { class: 'snap-when' }, h('b', {}, clock(m.t)), h('small', {}, ago(m.t))), h('div', { class: 'snap-why' }, what), h('div', { class: 'snap-btns' }, s ? h('button', { class: 'btn', 'aria-expanded': 'false', onclick: async (e) => { const b = e.currentTarget; if (pic.firstChild) { pic.innerHTML = ''; b.setAttribute('aria-expanded', 'false'); return; } b.setAttribute('aria-expanded', 'true'); try { pic.replaceChildren(await picture(m, s)); } catch (x) { console.error(x); pic.textContent = 'This copy could not be drawn.'; } } }, 'Look') : null, h('button', { class: 'btn primary', onclick: () => back(m, s) }, 'Go back to this')), pic));
      }
      if (use.length > shown) rows.appendChild(h('button', { class: 'btn', onclick: () => { shown += 100; draw(); } }, `Show more (${use.length - shown} older)`));
    }; draw();
    MA.dom.modal({ title: 'Go back in time', wide: true, body: h('div', {}, h('p', { class: 'hint' }, 'While you work, a copy is kept every 10 seconds. After half an hour one a minute stays, after three hours one every ten minutes, and after two days one a day for a month. Going back can itself be undone.'), h('label', { class: 'fld' }, h('span', {}, 'Put back'), sel), rows), buttons: [{ label: 'Close', value: null }], onOpen: (box, c) => { close = () => c(null); } });
  };

  // ---------------------------------------------------------------- wiring
  document.addEventListener('DOMContentLoaded', () => {
    const a = app(); if (!a) return; a.undo = () => go(true); a.redo = () => go(false);
    wrap(a, 'changed', function (base0, ...q) { const r = base0(...q); if (!busy) { const first = !told; told = true; if (a._pointerDown || performance.now() - acted < 1500) own = true; T.fresh = true; soon(); if (first) buttons(); } return r; });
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
    const st = document.createElement('style'); st.textContent = '.tl-rows .tl-pic{grid-column:1/-1}.tl-rows .tl-pic:empty{display:none}.tl-rows canvas{max-width:100%;border:1px solid #b89a66;border-radius:4px;display:block;margin:auto}'; document.head.appendChild(st);
  });
  // the Save menu, the Recovery centre and the quick search
  const Sf = MA.Safety; if (Sf) wrap(Sf, 'toggleMenu', function (base0) { const r = base0(), m = $('#save-menu'); if (!m || m.classList.contains('hidden')) return r; const b = h('button', { class: 'mi', html: MA.icon.svg('backward-time') + '<span><b>Go back in time…</b><small>A copy from every 10 seconds, of the world or one settlement</small></span>' }); b.onclick = () => { m.classList.add('hidden'); T.open(); }; const first = m.querySelector('.mi'); if (first) first.after(b); else m.appendChild(b); return r; });
})(window.MA);
