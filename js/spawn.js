/* D&D Map Builder - Spawn: puts any character, species, animal or monster on the world map or in a town.
   The button sits on the bar at the bottom of the map. Click the map first and then Spawn, or pick somebody first and then
   click the map. Loads after known.js and rooms.js, because its panel comes before theirs.

   Saved data
     world map   a marker  { type: 'being', name, icon, x, y, hidden, who: a character like the ones in rooms }
                      or   { type: 'being', name, icon, x, y, hidden, beast: { kind, n, def? } }
     town plan   an object { kind: 'npc', spawned: 1, ... }  or  { kind: 'beast', beast: { kind, n, def? } }
     from: 'L/<leader>' or '<settlement>/<person>' on somebody who exists already. What is shown comes from their own record,
     and the copy that is saved here is only used when that record is gone.
     beast.def is a copy of a kind of animal that the user made in another world.
   Wild animals on the world map join the packs of fauna.js when the world has animals and they can live on that spot. All
   others stay where they are put. */
'use strict';
(function (MA) {
  const U = MA.util, { $, h, toast } = MA.dom, UI = MA.ui, N = MA.NPCS, S = MA.Species, C = MA.Characters, LR = MA.LoreRules, FA = MA.Fauna, L = MA.FAUNA, K = MA.Known, D = MA.draw, WX = MA.WorldExtras, WE = MA.WorldEditor.prototype, TE = MA.TownEditor.prototype;
  const SP = MA.Spawn = { spot: null, armed: null }; const app = () => MA.app, world = () => MA.app.world;
  const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, (...b) => base.apply(this, b), ...a); }; };
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1), has = (n) => !!(window.GAME_ICONS || {})[n], rng = () => U.rng((Math.random() * 1e9) | 0);
  MA.MARKERS.being = { name: 'Character or animal', icon: 'meeple', special: true };

  // ---------------------------------------------------------------- who or what it is
  const isBeing = SP.is = (o) => !!o && (o.type === 'being' || o.kind === 'beast' || (o.kind === 'npc' && !!o.spawned));
  // the user's own animals, also the ones made in another world
  const mineAll = () => { try { return JSON.parse(localStorage.getItem('ma:fauna-mine')) || {}; } catch (e) { return {}; } };
  const kindOf = (o) => FA.kind(world(), o.beast.kind) || o.beast.def || mineAll()[o.beast.kind] || { one: 'animal', many: 'animals', icon: 'paw-print' };
  // somebody who exists already: { rec, t, s, leader }, or null. Asked for on every frame, so it is kept for a moment
  let near = null, nearAt = 0;
  const nodeOf = (o) => { const key = o.from; if (!key) return null; if (!near || performance.now() - nearAt > 1500) { near = MA.Kin.graph(world()).nodes; nearAt = performance.now(); } return near.get(key) || null; };
  // the character as it is drawn and shown
  const whoOf = SP.who = (o) => { const n = nodeOf(o), own = o.type === 'being' ? o.who : o; if (n) return MA.Life.token(n.t, n); if (o.type === 'being' && own) own.name = o.name; return own; };
  const titleOf = (o) => { if (o.beast) return o.name; const q = whoOf(o); return q ? K.label(q) : o.name; };
  const nameFor = (q, n) => cap(n === 1 ? q.one : q.many);

  // ---------------------------------------------------------------- drawing
  const inWorld = (ed) => ed.kind === 'world', radius = (ed, o) => { const z = ed.view.cam.z; return inWorld(ed) ? U.clamp(11 + z * 0.9, 12, 22) * MA.iconK(ed.world, o) / z : Math.max(o.w / 2, 10 / z); };
  // portraits are painted one at a time: look again until this one is there
  const waiting = new Map(); let later = 0;
  const waitFor = (id) => { const n = waiting.get(id) || 0; if (n > 40) return; waiting.set(id, n + 1); if (!later) later = setTimeout(() => { later = 0; app().requestRender(); }, 900); };
  const draw = SP.draw = (ctx, ed, o) => {
    const r = radius(ed, o), z = ed.view.cam.z, x = o.x, y = o.y; ctx.save(); if (o.hidden) ctx.globalAlpha *= 0.55;
    if (!o.beast && (o.who || o.kind === 'npc')) {
      const q = whoOf(o), face = MA.Faces && MA.Faces.of(q); let type = q.type; if (face && !MA.Faces.image(q)) waitFor(o.id);
      if (!face) { const s = S.forNpc(q), sp = s && s.id !== 'human' && S.get(s.id); if (sp && has(sp.icon)) type = sp.icon; } // no portrait for this species: its own sign says more than the job
      const w = (N.isMonster(type) && type !== 'orc-head' ? 2 : 2 / 0.72) * r; N.drawToken(ctx, Object.assign({}, q, { type, x, y, w, h: w, hidden: false, color: q.color || N.color(q.type) }), z, { nameZ: 1e9 }); // known.js draws people smaller
    } else {
      const q = o.beast ? kindOf(o) : { color: '#4a3426' }, icon = o.beast ? FA.iconOf(q) : o.icon || 'meeple'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = '#f6ecd2'; ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 6; ctx.fill(); ctx.shadowColor = 'transparent'; ctx.lineWidth = r * 0.14; ctx.strokeStyle = q.color || '#4a3426'; ctx.stroke(); MA.icon.draw(ctx, icon, x, y, r * 1.45, q.color || '#4a3426');
      if (o.beast && o.beast.n > 1) { const t = o.beast.n.toLocaleString('en-GB'), s = r * 0.62, w = Math.max(s, s * (0.35 + t.length * 0.52)), bx = x + r * 0.72, by = y + r * 0.72; ctx.fillStyle = '#5a2a1c'; ctx.beginPath(); ctx.roundRect(bx - w / 2, by - s / 2, w, s, s / 2); ctx.fill(); D.text(ctx, t, bx, by, { size: s * 0.8, font: 'IM Fell English', color: '#fff6e0' }); }
    }
    ctx.restore();
  };
  wrap(WX, 'drawMarker', function (base, ctx, m, th, z, ed, ...a) { if (m.type !== 'being') return base(ctx, m, th, z, ed, ...a); if (a[0] || !MA.Roam.roams(m)) draw(ctx, ed, m); return true; }); // the ones that roam are drawn by roam.js, except in a picture
  wrap(TE, 'drawObject', function (base, ctx, o, z, opts, ...a) { return !isBeing(o) ? base(ctx, o, z, opts, ...a) : (opts && opts.export) || !MA.Roam.roams(o) ? draw(ctx, this, o) : undefined; });
  const LAYER = 'spawned';
  wrap(TE, 'open', function (base, ...a) { const r = base(...a); if (!this.objectPasses.some((p) => p.includes('beast'))) this.objectPasses.splice(-1, 0, ['npc', 'beast']); return r; });
  wrap(TE, 'layerKeyForObj', function (base, k) { return k === 'npc' || k === 'beast' ? LAYER : base(k); });
  wrap(TE, 'layerList', function (base) { const l = base(); if (this.town && this.town.objects.some(isBeing)) l.splice(l.findIndex((q) => q[0] === 'labels'), 0, [LAYER, 'Spawned characters and animals']); return l; });

  // the name while the pointer is on it, the ring round the chosen one, the spot that was clicked, and what is about to be placed
  const ring = (ctx, x, y, r, z, color, dash) => { ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = 2.5 / z; if (dash) ctx.setLineDash([5 / z, 4 / z]); ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke(); ctx.restore(); };
  const here = (ed) => (inWorld(ed) ? 'world' : ed.town && ed.town.id);
  const overlay = (ctx, ed) => {
    const z = ed.view.cam.z; ed.view.apply(ctx); const at = (s) => { const o = s && ed.getSel(s); return isBeing(o) ? o : null; }, sel = at(ed.sel), hov = at(ed.hover);
    if (sel) ring(ctx, sel.x, sel.y, radius(ed, sel) + 4 / z, z, '#d4a017'); for (const o of new Set([sel, hov])) if (o) D.text(ctx, titleOf(o), o.x, o.y + radius(ed, o) + 11 / z, { size: 15 / z, font: 'MedievalSharp', color: '#2a1d10', halo: 'rgba(250,243,225,.95)', haloW: 0.3 });
    const p = SP.spot; if (p && p.at === here(ed) && !SP.armed) { ring(ctx, p.x, p.y, 11 / z, z, '#fff6e0'); ring(ctx, p.x, p.y, 11 / z, z, '#7a1f1f', true); ctx.fillStyle = '#7a1f1f'; ctx.beginPath(); ctx.arc(p.x, p.y, 2.5 / z, 0, 7); ctx.fill(); }
    if (SP.armed && ed.cursor) { const [x, y] = ed.cursor, r = 16 / z; ctx.save(); ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = '#f6ecd2'; ctx.fill(); MA.icon.draw(ctx, SP.armed.icon, x, y, r * 1.4, SP.armed.color || '#4a3426'); ctx.restore(); ring(ctx, x, y, r, z, '#7a1f1f', true); }
  };
  for (const E of [WE, TE]) wrap(E, 'renderOverlay', function (base, ctx, ...a) { const r = base(ctx, ...a); try { overlay(ctx, this); } catch (e) { console.error(e); } return r; });
  wrap(TE, 'drawSelection', function (base, ...a) { const o = this.sel && this.getSel(); if (!isBeing(o)) return base(...a); const was = this.sel; this.sel = null; try { return base(...a); } finally { this.sel = was; } });
  wrap(TE, 'handles', function (base, o) { const r = base(o); if (isBeing(o)) r.rot = [1e9, 1e9]; return r; }); // nothing to turn
  wrap(TE, 'resizable', function (base, o) { return !isBeing(o) && base(o); });

  // ---------------------------------------------------------------- the pointer
  wrap(WX, 'hit', function (base, m, wx, wy, z) { return m.type === 'being' ? Math.hypot(m.x - wx, m.y - wy) < radius(app().worldEd, m) + 2 / z : base(m, wx, wy, z); });
  wrap(TE, 'hitTest', function (base, wx, wy, mode) { if (this.layerOn(LAYER)) for (let i = this.town.objects.length - 1; i >= 0; i--) { const o = this.town.objects[i]; if (isBeing(o) && !this.isHidden(o) && this.hitOk('obj', o, mode) && Math.hypot(o.x - wx, o.y - wy) < radius(this, o) + 2 / this.view.cam.z) return { type: 'obj', id: o.id }; } return base(wx, wy, mode); });
  const inside = (ed, x, y) => { const b = ed.bounds(); return x >= b.x && y >= b.y && x <= b.x + b.w && y <= b.y + b.h; };
  for (const E of [WE, TE]) {
    wrap(E, 'pointerDown', function (base, e, wx, wy, ...a) {
      if (!SP.armed) return base(e, wx, wy, ...a); this.drag = null; this.placed = true; if (!inside(this, wx, wy)) { toast('Click on the map itself.'); return undefined; }
      const it = SP.armed, more = e.shiftKey; put(it, this, wx, wy); if (!more) disarm(); return undefined;
    });
    wrap(E, 'pointerMove', function (base, e, wx, wy, ...a) { if (!SP.armed) return base(e, wx, wy, ...a); this.cursor = [wx, wy]; this.hover = null; this.app.canvas.style.cursor = 'crosshair'; this.app.requestOverlay(); return undefined; });
    // a click on open ground is where the next one appears
    wrap(E, 'pointerUp', function (base, e, wx, wy, ...a) {
      const click = this.tool === 'select' && !this.moved && !this.placed && !SP.armed; if (this.placed) { this.placed = false; this.app.requestRender(); return undefined; }
      const r = base(e, wx, wy, ...a); setSpot(click && !this.sel && inside(this, wx, wy) ? { at: here(this), x: wx, y: wy } : null); return r;
    });
  }
  const setSpot = (p) => { if (!p && !SP.spot) return; SP.spot = p; show(); app().requestOverlay(); };

  // ---------------------------------------------------------------- making them
  // somebody of a species. sub: a subrace, or '' for any
  const ofSpecies = (id, sub, r) => {
    const sp = S.get(id), subs = (sp && sp.subraces) || []; if (!sub && subs.length) sub = r.pick(subs).id;
    const jobs = Object.keys(N.byIcon).filter((k) => !N.isMonster(k) && k !== 'baby-face' && !LR.faceOf(k) && LR.hasIcon(k)), o = N.make(r.pick(jobs.length ? jobs : ['meeple']), 0, 0, r), fixed = C.fixedForm(o.type, o.role), form = fixed === null ? r.int(0, 1) : fixed, both = id + ':' + sub, people = C.names[both] || both === 'orc:half-orc' ? both : id;
    o.species = id; o.subrace = sub || ''; delete o.skin; o.form = form; o.name = id === 'human' ? C.nameIn(r, sub || C.pickHeritage(r), form) : C.name(r, people, form); C.persona(o, people, r); S.keepInWorld(id); return o;
  };
  const makeWho = (it, r) => {
    if (it.t === 'species') return ofSpecies(it.id, it.sub || '', r); if (it.t !== 'person') return N.make(it.id, 0, 0, r);
    const n = MA.People.person(it.id); if (!n) return null; const o = JSON.parse(JSON.stringify(MA.Life.token(n.t, n))); for (const k of ['person', 'leaderId', 'auto', 'at']) delete o[k]; o.hidden = false; return o;
  };
  const SIZE = 14; // feet across, on a town plan
  // out of the way of a settlement on the world map, whose own sign would cover them
  const clearOf = (ed, x, y) => { if (!inWorld(ed)) return [x, y]; const z = ed.view.cam.z; for (const s of ed.world.settlements) { const need = ed.stlSize(s) / 2 / z + 20 / z, dx = x - s.x, dy = y - s.y, d = Math.hypot(dx, dy); if (d < need) { const a = d > 1e-6 ? Math.atan2(dy, dx) : -0.8; x = s.x + Math.cos(a) * need; y = s.y + Math.sin(a) * need; } } return [U.clamp(x, 0, ed.world.W), U.clamp(y, 0, ed.world.H)]; };
  // puts it on the map that is open. it: an entry of the list, with n: how many (0 = the usual number)
  const put = SP.put = (it, ed, x, y) => {
    if (it.put) { SP.spot = null; it.put(ed, x, y); show(); return; } // something of its own, such as a player character (party.js)
    if (it.t === 'army') { ed.layers.markers = true; SP.spot = null; WX.placeArmy(ed, it.id, x, y, it.n); UI.setTab('props'); show(); return; } // makes its own undo step
    const w = world(), r = rng(), big = inWorld(ed), z = ed.view.cam.z; let sel = null, text = ''; const box = big ? w.markers : ed.town.objects;
    const add = (o) => { if (big) w.markers.push(o); else ed.town.objects.push(o); sel = { type: big ? 'marker' : 'obj', id: o.id }; };
    ed.checkpoint(); [x, y] = clearOf(ed, x, y);
    if (it.t === 'animal') {
      const own = !FA.kind(w, it.id) && mineAll()[it.id], q = FA.kind(w, it.id) || own, [a, b] = q.size || q.herd || [1, 6], n = it.n || Math.max(1, Math.round(a + (b - a) * r() * 0.6)); let pack = null;
      if (big && FA.on(w) && !own && !FA.isFarm(q) && !FA.barred(w, q)) { pack = FA.place(w, it.id, x, y); pack.n = pack.full = n; if (!FA.canStay(w, pack)) { w.fauna.packs = w.fauna.packs.filter((p) => p !== pack); pack = null; } }
      if (pack) { ed.layers.animals = true; sel = { type: 'pack', id: pack.id }; text = `${FA.phrase(w, pack).replace(/^./, (c) => c.toUpperCase())} now ${n === 1 ? 'lives' : 'live'} here.`; }
      else { const beast = Object.assign({ kind: it.id, n }, own ? { def: own } : {}), name = nameFor(q, n), o = { id: U.uid(big ? 'mk' : 'ob'), name, x, y, notes: '', hidden: false, beast }; add(Object.assign(o, big ? { type: 'being', icon: FA.iconOf(q), color: q.color || '#4a3426' } : { kind: 'beast', type: 'beast', w: SIZE, h: SIZE, rot: 0 })); text = `${n === 1 ? name : FA.many(q, n)} spawned.`; }
    } else {
      const old = it.t === 'person' && box.find((o) => o.from === it.id); if (old) { old.x = x; old.y = y; sel = { type: big ? 'marker' : 'obj', id: old.id }; text = `${titleOf(old)} moved here.`; } // one person is never in two places on the same map
      else {
        const n = it.t === 'person' ? 1 : U.clamp(it.n || 1, 1, 20), gap = big ? 34 / z : SIZE + 3;
        for (let i = 0; i < n; i++) {
          const q = makeWho(it, r); if (!q) break; const R = i ? gap * Math.sqrt(i) : 0, X = U.clamp(x + Math.cos(i * 2.4) * R, 0, big ? w.W : ed.town.W), Y = U.clamp(y + Math.sin(i * 2.4) * R, 0, big ? w.H : ed.town.H), from = it.t === 'person' ? { from: it.id } : {};
          if (big) add(Object.assign({ id: U.uid('mk'), type: 'being', name: q.name, icon: N.byIcon[q.type] ? q.type : 'meeple', x: X, y: Y, notes: '', color: q.color || '#2f5f8a', hidden: false, who: q }, from)); else add(Object.assign(q, { id: U.uid('ob'), kind: 'npc', spawned: 1, x: X, y: Y, w: SIZE, h: SIZE, rot: 0 }, from));
        } text = n > 1 ? `${n} spawned.` : 'Spawned.';
      }
    }
    if (big && sel && sel.type === 'marker') ed.layers.markers = true; if (!big && ed.settings.layers) delete ed.settings.layers[LAYER];
    K.forget(); near = null; SP.spot = null; app().changed(); if (sel) { ed.select(sel); UI.setTab('props'); } app().requestRender(); show(); toast(text + ' Ctrl+Z takes it back.');
  };

  // ---------------------------------------------------------------- the list
  const seen = () => app().dmMode;
  const TABS = [
    { key: 'people', name: 'Characters', list: () => [{ t: 'job', id: 'random', label: 'Anybody', icon: 'perspective-dice-six-faces-random', find: 'random' }].concat(N.groups.filter((g) => g.key !== 'monsters').flatMap((g) => Object.entries(g.items).map(([id, label]) => ({ t: 'job', id, label, icon: id, color: g.color, group: g.name, find: (N.roles[id] || []).join(' ') })))) },
    { key: 'species', name: 'Species', list: (q) => S.all().flatMap((s) => { const one = { t: 'species', id: s.id, label: s.name, icon: has(s.icon) ? s.icon : 'meeple', group: s.custom ? 'Your species' : 'Species', subs: (s.subraces || []).length }; return [one].concat(q ? (s.subraces || []).map((b) => ({ t: 'species', id: s.id, sub: b.id, label: b.name, icon: one.icon, group: s.name })) : []); }).sort((a, b) => (b.group === 'Your species') - (a.group === 'Your species')) },
    { key: 'animals', name: 'Animals', list: () => { const w = world(), mine = mineAll(), one = (id, q) => ({ t: 'animal', id, label: cap(q.one), icon: FA.iconOf(q), color: q.color, group: (L.groups[q.group] || { name: 'Your animals' }).name, find: q.many + ' ' + (q.about || '') }), keys = FA.keys(w); return keys.map((k) => one(k, FA.kind(w, k))).concat(Object.keys(mine).filter((k) => !keys.includes(k)).map((k) => one(k, mine[k]))); } },
    { key: 'monsters', name: 'Monsters', list: () => Object.entries((N.groups.find((g) => g.key === 'monsters') || { items: {} }).items).map(([id, label]) => ({ t: 'monster', id, label, icon: id, color: '#8a2a1a', group: 'Monsters and creatures', find: (N.roles[id] || []).join(' ') })) },
    { key: 'armies', name: 'Armies', list: () => Object.entries(WX.PRESETS).map(([id, p]) => ({ t: 'army', id, label: p.label, icon: has(p.icon) ? p.icon : 'crossed-swords', color: p.color, group: 'Armies', find: 'army host troops soldiers ' + p.faction })) },
    { key: 'known', name: 'In this world', list: () => [...MA.Kin.graph(world()).nodes.values()].filter((n) => !n.rec.dead).sort((a, b) => !!b.leader - !!a.leader || String(a.rec.name).localeCompare(String(b.rec.name))).map((n) => ({ t: 'person', id: n.key, label: n.leader ? MA.Leaders.fullName(n.rec) : n.rec.name, sub: [n.leader ? MA.Leaders.role(world(), n.rec) : n.rec.role, n.s && n.s.name].filter(Boolean).join(', '), icon: N.byIcon[n.rec.type] ? n.rec.type : 'meeple', rec: n.rec, group: n.leader ? 'Leaders' : 'Townsfolk', find: '' })) },
  ];
  let win = null, tab = 'people', text = '', parent = null, many = '';
  const MOST = 160, NOTE = { armies: 'Then choose the realm and settlement it fights for. How many means soldiers.', known: 'They keep their home and their job. This shows where they are now.', species: 'A new character of that species, with a name, a job and a secret.', people: 'A new character with a name, a personality and a secret.' };
  const pick = (it) => {
    if (it.subs) { parent = it; text = ''; fill(); return; } const n = parseInt(many, 10); it = Object.assign({}, it, { n: n > 0 ? n : 0 }); const ed = app().ed, p = SP.spot; if (p && p.at === here(ed)) { close(); put(it, ed, p.x, p.y); return; }
    if (ed.tool !== 'select') app().setTool('select'); SP.armed = it; close(); show(); app().requestOverlay();
  };
  const tile = (it) => { const c = it.rec && MA.Faces ? h('i', { html: MA.Faces.pic(it.rec) }) : h('i', { style: { color: it.color || '#5a3b22' }, html: MA.icon.svg(it.icon) }); return h('button', { type: 'button', class: 'sw-it' + (it.rec ? ' wide' : ''), onclick: () => pick(it) }, c, h('span', {}, h('b', {}, it.label), it.sub && it.rec ? h('small', {}, it.sub) : null), it.subs ? h('em', { 'aria-hidden': 'true' }, '▸') : null); };
  const fill = () => {
    if (!win) return; const q = text.trim().toLowerCase(), tabs = TABS.filter((t) => (t.key !== 'known' || seen()) && (t.key !== 'armies' || (inWorld(app().ed) && seen()))), box = win.list; if (!tabs.some((t) => t.key === tab)) tab = 'people';
    win.tabs.replaceChildren(...tabs.map((t) => h('button', { type: 'button', role: 'tab', class: !q && t.key === tab ? 'on' : '', 'aria-selected': String(!q && t.key === tab), onclick: () => { tab = t.key; text = win.find.value = ''; parent = null; fill(); box.scrollTop = 0; } }, t.name)));
    let items; if (parent) { const s = S.get(parent.id), one = { t: 'species', id: s.id, icon: parent.icon, group: s.name }; items = [Object.assign({}, one, { label: 'Any ' + s.name.toLowerCase() })].concat(s.subraces.map((b) => Object.assign({}, one, { sub: b.id, label: b.name }))); }
    else items = q ? tabs.flatMap((t) => t.list(q)).filter((i) => (i.label + ' ' + (i.sub || '') + ' ' + i.group + ' ' + (i.find || '')).toLowerCase().includes(q)).sort((a, b) => b.label.toLowerCase().startsWith(q) - a.label.toLowerCase().startsWith(q)) : tabs.find((t) => t.key === tab).list('');
    const out = []; if (parent) out.push(h('button', { type: 'button', class: 'sw-back', onclick: () => { parent = null; fill(); } }, '◂ All species')); const groups = new Map(); for (const i of items.slice(0, MOST)) { const g = q ? 'Found' : i.group || ''; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(i); }
    for (const [g, ls] of groups) out.push(g ? h('div', { class: 'sw-h' }, g) : null, h('div', { class: 'sw-grid' }, ls.map(tile))); if (!items.length) out.push(h('p', { class: 'hint' }, q ? 'Nothing by that name.' : tab === 'known' ? 'Open a settlement, and its people appear here.' : 'Nothing here yet.')); if (items.length > MOST) out.push(h('p', { class: 'hint' }, `And ${items.length - MOST} more. Search to find them.`)); box.replaceChildren(...out.filter(Boolean));
    win.note.textContent = (SP.spot ? 'Appears at the spot you clicked. ' : 'Pick one, then click the map. ') + ((!q && NOTE[tab]) || '');
  };
  const place = () => { const b = $('#btn-spawn'), st = $('#stage'); if (!win || !b || !st) return; const s = st.getBoundingClientRect(), r = UI.barAnchor(b).getBoundingClientRect(), W = win.el.offsetWidth, up = Math.max(60, s.bottom - r.top + 10); let x = U.clamp(r.left - s.left + r.width / 2 - W / 2, 8, Math.max(8, s.width - W - 8)); if (SP.spot) { const [q] = app().ed.view.w2s(SP.spot.x, SP.spot.y); if (q > x - 20 && q < x + W + 20) { if (q + 28 + W < s.width - 8) x = q + 28; else if (q - 28 - W > 8) x = q - 28 - W; } } /* beside the spot, not on top of it */ const top = Math.max(8, r.bottom - s.top + 10), below = s.height - top > s.height - up; /* the bar has been moved near the top */ win.el.style.left = x + 'px'; win.el.style.top = below ? top + 'px' : ''; win.el.style.bottom = below ? '' : up + 'px'; win.el.style.maxHeight = Math.max(220, Math.min(560, s.height - (below ? top : up) - 12)) + 'px'; };
  const open = SP.open = () => {
    if (win) return; disarm(); const find = h('input', { type: 'search', placeholder: 'Search everyone and everything', 'aria-label': 'Search', autocomplete: 'off' }), num = h('input', { type: 'number', min: 1, max: 100000, placeholder: 'usual', value: many, 'aria-label': 'How many' }); find.addEventListener('input', () => { text = find.value; parent = null; fill(); }); num.addEventListener('input', () => { many = num.value; });
    find.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const b = win.list.querySelector('.sw-it'); if (text && b) b.click(); } }); text = ''; parent = null; many = ''; num.value = '';
    const tabs = h('div', { class: 'sw-tabs', role: 'tablist' }), list = h('div', { class: 'sw-list' }), note = h('p', { class: 'sw-note' }), el = h('div', { id: 'spawnbox', role: 'dialog', 'aria-label': 'Spawn' }, h('div', { class: 'sw-top' }, find, h('label', {}, 'How many', num), h('button', { type: 'button', class: 'sw-x', title: 'Close (Esc)', 'aria-label': 'Close', onclick: () => close() }, '✕')), tabs, list, note);
    win = { el, find, tabs, list, note }; $('#stage').appendChild(el); fill(); place(); show(); find.focus({ preventScroll: true });
  };
  const close = SP.close = () => { if (!win) return; win.el.remove(); win = null; show(); };
  // waits for a click on the map, and then calls it.put(ed, x, y)
  SP.hold = (it) => { close(); if (app().ed.tool !== 'select') app().setTool('select'); SP.armed = it; show(); app().requestOverlay(); };
  const disarm = () => { if (!SP.armed) return; SP.armed = null; app().canvas.style.cursor = ''; show(); app().requestOverlay(); };

  // ---------------------------------------------------------------- the button, and the line that says what to do next
  // somebody with a plus: it has to be clear without its name, when the bar shows icons only
  const ICON = '<svg viewBox="0 0 24 24"><circle cx="9" cy="6.2" r="4.2"/><path d="M1 21c0-5.6 3.2-9 8-9 1.9 0 3.5.5 4.8 1.4A7 7 0 0 0 12.6 21z"/><path d="M17.4 12.5h3v3.4h3.4v3h-3.4v3.4h-3v-3.4H14v-3h3.4z"/></svg>';
  let btn = null, hint = null;
  const show = () => {
    if (!btn) return; btn.classList.toggle('on', !!(win || SP.armed)); btn.classList.toggle('spot', !!SP.spot && !SP.armed); btn.setAttribute('aria-expanded', String(!!win)); btn.title = SP.spot ? 'Spawn a character, species, animal or monster at the spot you clicked' : 'Spawn a character, species, animal or monster';
    hint.hidden = !SP.armed; if (SP.armed) { hint.firstChild.textContent = SP.armed.hint || `Click the map to place: ${SP.armed.label}.${SP.armed.put ? '' : ' Hold Shift to place more than one.'}`; } if (win) { fill(); place(); }
  };
  const start = () => {
    const a = app(); btn = h('button', { id: 'btn-spawn', type: 'button', class: 'wbtn', 'aria-haspopup': 'dialog', onclick: () => (win ? close() : SP.armed ? disarm() : open()), html: ICON + '<span>Spawn</span>' });
    UI.worldBar().append(btn); hint = h('div', { id: 'spawnhint', role: 'status', hidden: true }, h('span'), h('button', { type: 'button', onclick: () => disarm() }, 'Cancel')); $('#stage').appendChild(hint); show(); a.updateTopbar();
    new ResizeObserver(place).observe($('#stage')); UI.worldBar().addEventListener('moved', place);
    // a click beside the list closes it, except on the map: that chooses another spot
    document.addEventListener('pointerdown', (e) => { if (win && !win.el.contains(e.target) && !btn.contains(e.target) && e.target !== a.canvas) close(); }, true);
    document.addEventListener('keydown', (e) => { if (e.key !== 'Escape' || (!win && !SP.armed) || document.querySelector('.modal-back')) return; e.stopPropagation(); e.preventDefault(); if (win && parent) { parent = null; fill(); return; } if (win) close(); else disarm(); }, true);
    wrap(a, 'setTool', function (base, t) { disarm(); if (t !== 'select') setSpot(null); return base(t); }); let mode = a.mode; wrap(a, 'updateTopbar', function (base, ...q) { const r = base(...q); if (mode !== this.mode) { mode = this.mode; SP.spot = null; disarm(); close(); show(); } return r; });
    wrap(UI, 'propsPanel', function (base, ed, ...q) { const o = ed && (inWorld(ed) || ed.kind === 'town') && ed.sel && !(ed.multiList && ed.multiList()) ? ed.getSel() : null; if (!isBeing(o)) return base(ed, ...q); return o.beast ? beastPanel(ed, o) : personPanel(ed, o); });
  };
  document.addEventListener('DOMContentLoaded', start);

  // ---------------------------------------------------------------- the panel
  const head = (pic, title, sub, face) => h('div', { class: 'p-head' }, h('span', { class: 'p-ico' + (face ? ' face-big' : ''), html: pic }), h('div', {}, h('div', { class: 'p-title' }, title), h('div', { class: 'p-sub' }, sub)));
  const HIDE = { k: 'hidden', label: 'Hidden from players (DM view only)', type: 'checkbox' }, redraw = () => app().requestRender();
  const foot = (ed, o, el, word) => { const s = MA.Layers && MA.Layers.section(ed); if (s) el.appendChild(s); el.appendChild(UI.buttons([o.from ? null : { label: 'Duplicate', action: () => MA.Menu.duplicate(ed, ed.sel.type, o) }, { label: word || 'Delete', danger: true, icon: 'trash-can', action: () => ed.deleteSel() }])); return el; };
  const beastPanel = (ed, o) => {
    const q = kindOf(o), n = o.beast.n, el = h('div', { class: 'fa-panel' }); el.appendChild(head(MA.icon.svg(FA.iconOf(q)), o.name, FA.many(q, n))); if (q.about) el.appendChild(h('p', { class: 'ld-line' }, q.about)); if (!seen()) return el;
    const w = world(), opts = Object.entries(L.groups).map(([g, v]) => ({ group: v.name, items: FA.keys(w).filter((k) => FA.kind(w, k).group === g).map((k) => [k, cap(FA.kind(w, k).many)]) })).filter((x) => x.items.length); if (!FA.kind(w, o.beast.kind)) opts.unshift([o.beast.kind, cap(q.many)]);
    const swap = (f) => { const was = nameFor(kindOf(o), o.beast.n); f(); if (o.name === was || !o.name) o.name = nameFor(kindOf(o), o.beast.n); if (o.type === 'being') { o.icon = FA.iconOf(kindOf(o)); o.color = kindOf(o).color || '#4a3426'; } };
    el.appendChild(UI.form(o, [{ k: 'name', label: 'Name' }, { label: 'Kind', type: 'select', opts, get: () => o.beast.kind, set: (_, v) => swap(() => { o.beast.kind = v; delete o.beast.def; }), refresh: true }, { label: 'How many', type: 'number', min: 1, max: 1000000, get: () => o.beast.n, set: (_, v) => swap(() => { o.beast.n = Math.max(1, Math.round(v) || 1); }), refresh: true }, { k: 'notes', label: 'Notes', type: 'textarea', rows: 4, ph: 'Whose it is, what it wants, what it guards…' }, HIDE], redraw));
    el.insertBefore(MA.Roam.section(ed, o), el.querySelector('.form')); return foot(ed, o, el);
  };
  const personPanel = (ed, o) => {
    const q = whoOf(o), n = nodeOf(o); if (!q) { const box = h('div', {}, head(MA.icon.svg(o.icon || 'meeple'), o.name, 'Character')); box.appendChild(UI.form(o, [{ k: 'name', label: 'Name' }, { k: 'notes', label: 'Notes', type: 'textarea', rows: 4 }, HIDE], redraw)); return foot(ed, o, box); } // a copy without its details, from the Map Wizard
    if (!seen()) return h('div', {}, K.card(q)); const face = MA.Faces && MA.Faces.of(q), el = h('div', {}, head(MA.Faces ? MA.Faces.pic(q) : MA.icon.svg(q.type), n && n.leader ? MA.Leaders.fullName(n.rec) : q.name, q.role || 'Character', !!face));
    if (n) { el.appendChild(h('p', { class: 'ld-line' }, n.s ? `From ${n.s.name}. They are the same person there and here.` : 'The same person as in the Characters window.')); el.appendChild(UI.buttons([{ label: 'Open character', icon: 'meeple', primary: true, action: () => MA.People.open(n.key) }])); el.appendChild(K.ticks(q)); el.appendChild(UI.form(o, [{ k: 'notes', label: o.type === 'being' ? 'Why they are here' : 'Stats, motives & secrets', type: 'textarea', rows: 4 }, HIDE], redraw)); return foot(ed, o, el, 'Take off the map'); }
    const mon = N.isMonster(q.type); if (!mon) el.appendChild(K.ticks(q)); else el.appendChild(MA.Roam.section(ed, o));
    el.appendChild(UI.form(q, [{ label: 'Name', get: () => o.name, set: (_, v) => { o.name = q.name = v; K.forget(); } }, { k: 'role', label: mon ? 'Creature type' : 'Role / occupation' }, { label: 'Portrait', type: 'select', opts: N.selectOpts(), get: () => q.type, set: (_, v) => { q.type = v; q.color = N.color(v); if (o.type === 'being') { o.icon = v; o.color = q.color; } }, refresh: true }, { k: 'description', label: 'Description & personality', type: 'textarea', rows: 4 }, { k: 'notes', label: 'Stats, motives & secrets', type: 'textarea', rows: 4 }, { label: HIDE.label, type: 'checkbox', get: () => o.hidden, set: (_, v) => { o.hidden = v; } }, { k: 'color', label: 'Token colour', type: 'color', def: '#2f5f8a' }], redraw));
    const again = () => { ed.checkpoint(); const r = rng(), s = S.forNpc(q), x = mon || !s ? N.make(q.type, 0, 0, r) : ofSpecies(s.id, s.sub, r); for (const k of ['name', 'description', 'notes', 'form'].concat(mon ? ['role'] : [])) if (k in x) q[k] = x[k]; delete q.known; o.name = q.name; K.forget(); app().changed(); UI.refreshPanel(); redraw(); };
    el.appendChild(UI.buttons([{ label: 'Re-roll name & personality', icon: 'perspective-dice-six-faces-random', action: again }])); if (!mon) { S.injectCss(); el.appendChild(S.npcSection(ed, q)); } return foot(ed, o, el);
  };

  // ---------------------------------------------------------------- finding them, and right-click
  const where = (o) => (o.beast ? 'Animal' : (whoOf(o) || {}).role || 'Character'), found = (o, go) => ({ kind: 'Character', label: titleOf(o), sub: where(o), icon: o.beast ? FA.iconOf(kindOf(o)) : N.byIcon[(whoOf(o) || {}).type] ? whoOf(o).type : 'meeple', go });
  wrap(TE, 'search', function (base, q) { const all = this.town.objects, mine = all.filter(isBeing); if (!mine.length) return base(q); let out; this.town.objects = all.filter((o) => !isBeing(o)); try { out = base(q); } finally { this.town.objects = all; } const t = q.toLowerCase(); return mine.filter((o) => !this.isHidden(o) && (o.name + ' ' + where(o)).toLowerCase().includes(t)).map((o) => found(o, () => { app().animateCam(this.view, { x: o.x, y: o.y, z: Math.max(this.view.cam.z, 2.5) }, 600); this.select({ type: 'obj', id: o.id }); })).concat(out); });
  if (MA.Folk && MA.Folk.searchItems) wrap(MA.Folk, 'searchItems', function (base, t, at, go) { return base(t, at, go).concat(t.objects.filter((o) => isBeing(o) && (!o.hidden || seen())).map((o) => { const f = found(o, () => go(o)); f.sub += ' · ' + at; return f; })); });
  if (MA.Menu) {
    wrap(MA.Menu, 'groundItems', function (base, ed, wx, wy) { const items = base(ed, wx, wy); if ((!inWorld(ed) && ed.kind !== 'town') || !inside(ed, wx, wy)) return items; items.splice(1, 0, { label: 'Spawn here…', icon: 'magic-portal', action: () => { if (ed.tool !== 'select') app().setTool('select'); disarm(); setSpot({ at: here(ed), x: wx, y: wy }); open(); } }); return items; });
    wrap(MA.Menu, 'objectItems', function (base, ed, type, o, ...a) { const items = base(ed, type, o, ...a); return isBeing(o) ? items.filter((i) => !/^(Rotate|Create route)/.test(i.label || '') && !(o.from && /^(Duplicate|Rename)/.test(i.label || ''))) : items; });
  }
})(window.MA);
