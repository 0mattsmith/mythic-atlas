/* D&D Map Builder - carrying things from one world to another (user, 2026-12-29)
   Copy in one world, paste in another: in this window, in another browser, or in the desktop app. What is copied goes onto the computer's own
   clipboard as text, or into a file (.dndcopy), so it does not matter where the other world is open. js/editing.js calls this for
   Ctrl+C and Ctrl+V.
     MA.Carry.pack(ed, list)         a clip: everything the listed things [{ type, id, o }] need elsewhere
     MA.Carry.put(ed, clip, at)      adds what is in a clip at a place on the map. Returns [{ type, id }]
     MA.Carry.replace(ed, s, clip)   puts the settlement of a clip in the place of settlement s
     MA.Carry.write(clip) / read(text)   a clip as text, and back
   A clip = { format, v, app, kind: 'world' | 'scene', from: { world, name, plan }, c: [middle], items: [{ type, o, town? }],
              more: { caves, battles, herds, species, animals, leaders, trade: { at, gp, flow }, shops } }
   Ids: a clip keeps the ids it had, so whatever this world still says about a building or a person is right again when an older copy comes back.
   An id that is in use here gets a new one, everywhere in the clip at once (it is replaced in the text).
   New data that belongs to a settlement but is kept elsewhere in the world has to be added to pack, put and replace. */
'use strict';
(function (MA) {
  const U = MA.util, UI = MA.ui, S = MA.storage, { h, toast, modal } = MA.dom, app = () => MA.app, copy = (o) => JSON.parse(JSON.stringify(o));
  const C = MA.Carry = {}, FORMAT = 'dnd-map-builder-copy', EXT = '.dndcopy', key = (t) => String(t || '').trim().toLowerCase(), count = (n, one, many) => (n === 1 ? '1 ' + one : n.toLocaleString('en-GB') + ' ' + (many || one + 's'));
  const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, (...b) => base.apply(this, b), ...a); }; };
  const isWorld = (ed) => ed.kind === 'world', KINDS = { world: ['settlement', 'marker', 'label', 'line'], scene: ['obj', 'line', 'poly'] }, LISTS = { settlement: 'settlements', marker: 'markers', label: 'labels', line: 'lines' };

  // ---------------------------------------------------------------- ids
  const ID = /[A-Za-z]+_[a-z0-9]{9,}/g, DEF = /"(?:id|uid)":"([A-Za-z]+_[a-z0-9]{9,})"/g;
  const defs = (text) => { const out = new Set(); for (const m of text.matchAll(DEF)) out.add(m[1]); return out; };
  const BIG = new Set(['terrain', 'elev', 'water', 'handLand', 'keepLand']); // cells, not things
  // every id in use in a world. It walks the things themselves: writing a big world out as text to look through it takes several times as long
  const inWorld = (w) => {
    const out = new Set([w.id]), walk = (x) => {
      if (Array.isArray(x)) { if (typeof x[0] === 'number') return; for (const v of x) if (v !== null && typeof v === 'object') walk(v); return; } if (ArrayBuffer.isView(x)) return;
      if (typeof x.id === 'string') out.add(x.id); if (typeof x.uid === 'string') out.add(x.uid); for (const k in x) { const v = x[k]; if (v !== null && typeof v === 'object') walk(v); }
    }; for (const k in w) if (!BIG.has(k) && w[k] !== null && typeof w[k] === 'object') walk(w[k]); return out;
  };
  // the clip with new ids for whatever is already in use here. want: { old id: the id it has to get }
  const fitted = (w, clip, want = {}) => {
    const have = inWorld(w), map = new Map(Object.entries(want)); let text = JSON.stringify({ items: clip.items, more: clip.more || {} });
    for (const id of defs(text)) if (!map.has(id) && have.has(id)) map.set(id, U.uid(id.slice(0, id.indexOf('_'))));
    for (const it of clip.items) if (it.o.group && !map.has(it.o.group)) map.set(it.o.group, U.uid('grp'));
    if (map.size) text = text.replace(ID, (m) => map.get(m) || m); const own = defs(text);
    return Object.assign(JSON.parse(text), { knows: (id) => have.has(id) || own.has(id) });
  };

  // ---------------------------------------------------------------- copying
  // every cave and battle map that something leads to, also the ones inside those
  const under = (w, x, out = { caves: {}, battles: {} }) => {
    if (!x || typeof x !== 'object') return out; for (const k in x) { const v = x[k]; if (typeof v === 'string') { const at = k === 'caveId' ? 'caves' : k === 'battleId' ? 'battles' : ''; if (at && w[at] && w[at][v] && !out[at][v]) { out[at][v] = w[at][v]; under(w, w[at][v], out); } } else if (v && typeof v === 'object') under(w, v, out); } return out;
  };
  C.pack = (ed, list) => {
    const w = ed.world || app().world, more = { herds: {}, species: {}, animals: {}, leaders: [], trade: { at: {}, gp: {}, flow: {} }, shops: {} }; let cx = 0, cy = 0;
    const items = list.map((m) => { const it = { type: m.type, o: m.o }; const p = ed.centerOf(m.type, m.o); cx += p[0]; cy += p[1]; if (isWorld(ed) && m.type === 'settlement') {
      const id = m.o.id; if (m.o.townId && w.towns[m.o.townId]) it.town = w.towns[m.o.townId]; const f = w.fauna; if (f && f.herds && f.herds[id]) more.herds[id] = f.herds[id];
      for (const k in more.trade) if (w.trade && w.trade[k] && w.trade[k][id] != null) more.trade[k][id] = w.trade[k][id]; if (MA.Leaders) more.leaders.push(...MA.Leaders.seatedAt(w, m.o)); } return it; });
    Object.assign(more, under(w, items)); const text = JSON.stringify({ items, more }); // kinds of people and animals that somebody made for that world
    const said = (k) => text.includes(JSON.stringify(k)); const SP = MA.Species; if (SP && SP.all) for (const s of SP.all()) if (s.custom && said(s.id)) { const d = Object.assign({}, s); delete d.custom; more.species[s.id] = d; }
    const D = (w.fauna && w.fauna.defs) || {}; for (const k in D) if (said(k)) more.animals[k] = D[k]; for (const it of items) for (const b of (it.town && it.town.objects) || (it.o.kind === 'building' ? [it.o] : [])) if (w.shops && w.shops[b.id]) more.shops[b.id] = w.shops[b.id];
    const n = Math.max(1, items.length); return copy({ format: FORMAT, v: 1, app: window.MA_VERSION || 'dev', kind: isWorld(ed) ? 'world' : 'scene', from: { world: w.id, name: w.name, plan: (ed.scene && ed.scene.id) || '' }, c: [cx / n, cy / n], items, more });
  };
  C.settlements = (clip) => (clip && clip.kind === 'world' ? clip.items.filter((i) => i.type === 'settlement') : []);
  const nameOf = (clip) => { const s = C.settlements(clip); return clip.items.length === 1 ? clip.items[0].o.name || clip.items[0].o.text || 'one thing' : s.length ? s.slice(0, 3).map((q) => q.o.name).join(', ') + (clip.items.length > Math.min(3, s.length) ? ' and more' : '') : count(clip.items.length, 'thing'); };

  // ---------------------------------------------------------------- as text, and back
  C.write = (clip) => `D&D Map Builder: ${nameOf(clip).replace(/\s+/g, ' ')}, copied from ${String(clip.from.name || 'a world').replace(/\s+/g, ' ')}. Paste this into a map with Ctrl+V.\n${JSON.stringify(clip)}`;
  // null when the text has nothing to do with this app. Something of ours that is damaged is an error
  C.read = (text) => {
    text = String(text || ''); const i = text.indexOf('{"format":"' + FORMAT + '"'); if (i < 0 || i > 2000) return null; let c; try { c = JSON.parse(text.slice(i)); } catch (e) { throw new Error('What was copied is not complete. Copy it again.'); }
    if (c.v > 1) throw new Error('This was copied from a newer version of the app. Update this one first.'); const num = Number.isFinite, ok = KINDS[c.kind];
    if (!ok || !Array.isArray(c.items) || !c.items.length || !Array.isArray(c.c) || !c.c.every(num) || !c.items.every((q) => q && ok.includes(q.type) && q.o && typeof q.o.id === 'string' && (q.type === 'settlement' ? !!MA.SETTLEMENTS[q.o.type] : true) && (Array.isArray(q.o.points) ? q.o.points.length > 1 && q.o.points.every((p) => Array.isArray(p) && num(p[0]) && num(p[1])) : num(q.o.x) && num(q.o.y)))) throw new Error('What was copied is damaged, or needs a newer version of the app.');
    c.more = c.more || {}; c.from = c.from || {}; return c;
  };

  // ---------------------------------------------------------------- pasting
  const has = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  const addTo = (w, k, from) => { for (const id in from || {}) { w[k] = w[k] || {}; if (!has(w[k], id)) w[k][id] = from[id]; } };
  // own kinds of people and animals, caves, battle maps, and what the shops remember
  const bringMore = (w, B) => {
    const m = B.more; addTo(w, 'caves', m.caves); addTo(w, 'battles', m.battles); addTo(w, 'shops', m.shops); for (const id in m.species || {}) if (!MA.Species.get(id)) addTo(w, 'species', { [id]: m.species[id] });
    if (w.fauna) for (const k in m.animals || {}) if (!MA.Fauna.kind(w, k)) { w.fauna.defs = w.fauna.defs || {}; w.fauna.defs[k] = m.animals[k]; }
  };
  const bringHerds = (w, from, id) => { if (!w.fauna || !from) return false; w.fauna.herds = w.fauna.herds || {}; const list = from.filter((e) => MA.Fauna.kind(w, e.kind)); w.fauna.herds[id] = list; if (list.length) w.fauna.set = Object.assign(w.fauna.set || {}, { [id]: 1 }); return true; };
  // a plan from elsewhere: streets of roads that this world does not have are ordinary streets, and players' characters stay where they are
  const bringTown = (w, s, t, knows) => {
    t.settlementId = s.id; s.townId = t.id; w.towns[t.id] = t; t.objects = (t.objects || []).filter((o) => !o.pc); t.lines = t.lines || []; t.polys = t.polys || [];
    for (const l of t.lines) if (l.fromWorld && !knows(l.fromWorld)) { delete l.fromWorld; delete l.linkOf; delete l.linkSig; delete l.linkH; } if (t.removedWorldRoads) t.removedWorldRoads = t.removedWorldRoads.filter(knows);
  };
  // the people who rule there come along when this world does not have them. l.army: armies stay in their own world
  const bringLeaders = (w, s, list, realmWas) => {
    const L = MA.Leaders, came = []; if (!L) return came; for (const l of list) { if (L.get(w, l.id) || l.seat !== s.id) continue; l.army = ''; if (l.land) delete l.land; if (key(l.realm) === key(realmWas)) l.realm = s.owner || ''; came.push(l); } if (!came.length) return came;
    const ids = new Set(came.map((l) => l.id)), known = (id) => !!id && (id[0] === '#' || ids.has(id) || !!L.get(w, id)); for (const l of came) { if (l.heir && !known(l.heir)) l.heir = ''; if (l.spouse && !known(l.spouse)) l.spouse = ''; if (l.parents) l.parents = l.parents.filter(known); } w.leaders = (w.leaders || []).concat(came); return came;
  };
  // the figure of a leader in a plan that was brought: it goes back to the room it had, or it goes away when that leader lives somewhere else. Never a second one
  const figures = (w, s) => {
    const L = MA.Leaders, t = s.townId && w.towns[s.townId]; for (const b of (t && t.objects) || []) for (const f of (b.interior && b.interior.floors) || []) f.objects = f.objects.filter((o) => {
      if (!o.leaderId) return true; const l = L.get(w, o.leaderId); if (!l || l.seat !== s.id) return false; if (l.home === b.id) return true; if (l.home && L.building(w, l)) return false; l.home = b.id; return true; });
  };
  const settle = (w, list) => { const L = MA.Leaders; if (L) { for (const s of list) figures(w, s); if (w.leaders && w.leaders.length) L.relink(w); } if (MA.Links && MA.Links.forget) MA.Links.forget(); if (MA.Trade && MA.Trade.forget) MA.Trade.forget(); if (MA.Fauna && MA.Fauna.forget) MA.Fauna.forget(); };
  // ties to things that are not in this world are let go
  const loosen = (w, type, o, knows) => {
    if (type === 'line') { const L = o.link; if (L && [L.a, L.b].some((id) => id && !knows(id))) { delete o.link; delete o.cross; } if (o.channelOf && !knows(o.channelOf)) delete o.channelOf; if (o.cross) for (const id in o.cross) if (!knows(id)) delete o.cross[id]; if (o.join) for (const e of ['a', 'b']) if (o.join[e] && !knows(o.join[e].to)) delete o.join[e]; }
    else if (type === 'marker') { if ([o.on, o.linkOf].some((id) => id && !knows(id))) { delete o.on; delete o.linkOf; } if (o.worked && !knows(o.worked)) delete o.worked; if (o.pc) delete o.pc; if (typeof o.from === 'string' && !knows(o.from.split('/')[0])) delete o.from; }
    else if (type === 'settlement') { if (o.parent && !knows(o.parent)) for (const k of ['parent', 'under', 'loyal', 'cared', 'chest', 'sent']) delete o[k]; if (o.worked && !knows(o.worked)) delete o.worked; if (o.seaLinks) { o.seaLinks = o.seaLinks.filter(knows); if (!o.seaLinks.length) delete o.seaLinks; } if (o.seaTolls) for (const id in o.seaTolls) if (!knows(id)) delete o.seaTolls[id]; }
  };
  const letGo = (list) => { for (const o of list || []) { delete o.person; delete o.leaderId; delete o.pc; if (o.interior) for (const f of o.interior.floors || []) letGo(f.objects); } };

  C.put = (ed, clip, at) => {
    const w = ed.world || app().world, other = clip.from.world !== w.id, dx = at[0] - clip.c[0], dy = at[1] - clip.c[1], out = [], towns = [];
    const B = fitted(w, clip), { knows, more } = B, tr = more.trade || {}; bringMore(w, B);
    for (const { type, o, town } of B.items) {
      delete o.lock; delete o.unlocked; if (o.layer && ed.customOf && !ed.customOf(o)) delete o.layer; if (o.points) o.points = o.points.map((p) => [p[0] + dx, p[1] + dy].concat(p.slice(2))); else { o.x += dx; o.y += dy; }
      if (isWorld(ed)) {
        if (o.x !== undefined) { o.x = U.clamp(o.x, 0, w.W); o.y = U.clamp(o.y, 0, w.H); } if (other) loosen(w, type, o, knows); w[LISTS[type]].push(o);
        if (type === 'settlement') {
          if (o.capital && w.settlements.some((q) => q !== o && key(q.capital) === key(o.capital))) delete o.capital; if (o.caveId && !(w.caves && w.caves[o.caveId])) delete o.caveId; if (o.mine) { o.mine.id = o.id + '_mine'; if (o.mine.caveId && !(w.caves && w.caves[o.mine.caveId])) delete o.mine.caveId; }
          if (town) bringTown(w, o, town, knows); else o.townId = null; bringHerds(w, (more.herds || {})[o.id], o.id); for (const k of ['at', 'gp', 'flow']) if (tr[k] && tr[k][o.id] != null) { w.trade = w.trade || {}; w.trade[k] = w.trade[k] || {}; w.trade[k][o.id] = tr[k][o.id]; }
          if (other) bringLeaders(w, o, more.leaders || [], o.owner); towns.push(o);
        }
      } else {
        const s = ed.scene; if (other || clip.from.plan !== ((s && s.id) || '')) { if (o.pc) continue; letGo([o]); for (const k of ['fromWorld', 'fromWorldRiver', 'worldRiver', 'worldBody', 'linkOf', 'linkSig', 'linkBridge', 'fromCross', 'waterWas', 'whole']) delete o[k]; }
        const k = type === 'obj' ? 'objects' : type === 'line' ? 'lines' : 'polys'; (s[k] || (s[k] = [])).push(o);
      }
      out.push({ type, id: o.id });
    }
    if (isWorld(ed)) settle(w, towns); return out;
  };

  // what belongs to the place on this map and to this world's story, not to the settlement that is put there
  const STAYS = ['id', 'x', 'y', 'fit', 'owner', 'capital', 'toll', 'seaTolls', 'seaLinks', 'harbour', 'hidden', 'known', 'group', 'layer', 'lock', 'unlocked', 'parent', 'under', 'loyal', 'cared', 'chest', 'sent', 'worked'];
  C.replace = (ed, s, clip) => {
    const it = C.settlements(clip)[0], w = ed.world; if (!it || !w.settlements.includes(s)) return false; if (S.snapshot) { try { Promise.resolve(S.snapshot(w, `Before ${s.name || 'a settlement'} was replaced`, true)).catch(() => {}); } catch (e) { console.warn(e); } }
    ed.checkpoint(); const was = Object.assign({}, s), t0 = s.townId && w.towns[s.townId], party = t0 ? t0.objects.filter((o) => o.pc) : [], herds = w.fauna && w.fauna.herds && w.fauna.herds[s.id], at = w.settlements.indexOf(s);
    // take the old one out first, so that its ids are free for the copy
    w.settlements.splice(at, 1); if (t0) delete w.towns[s.townId]; if (herds) delete w.fauna.herds[s.id];
    const old = under(w, [was, t0]); if (Object.keys(old.caves).length + Object.keys(old.battles).length) { const rest = JSON.stringify([w.settlements, w.markers, w.towns, Object.entries(w.caves || {}).filter(([id]) => !old.caves[id])]); for (const k of ['caves', 'battles']) for (const id in old[k]) if (!rest.includes(id)) delete w[k][id]; }
    const want = { [it.o.id]: s.id }; if (it.town && s.townId) want[it.town.id] = s.townId; const B = fitted(w, Object.assign({}, clip, { items: [it] }), want), n = B.items[0].o, town = B.items[0].town, knows = (id) => id === s.id || B.knows(id), realm = n.owner;
    bringMore(w, B); for (const k of Object.keys(s)) delete s[k]; Object.assign(s, n); for (const k of STAYS) if (was[k] === undefined) delete s[k]; else s[k] = was[k]; w.settlements.splice(at, 0, s);
    if (s.mine) s.mine.id = s.id + '_mine'; if (s.caveId && !(w.caves && w.caves[s.caveId])) delete s.caveId; s.townId = null;
    if (town) { bringTown(w, s, town, knows); for (const o of party) { o.x = U.clamp(o.x, 10, town.W - 10); o.y = U.clamp(o.y, 10, town.H - 10); town.objects.push(o); } }
    else for (const o of party) w.markers.push({ id: U.uid('mk'), type: 'being', pc: o.pc, name: o.name, icon: o.type, x: U.clamp(s.x + 1, 0, w.W), y: s.y, notes: '', color: '#2f5f8a', hidden: false, who: MA.Party && MA.Party.get(o.pc) ? MA.Party.face(MA.Party.get(o.pc)) : {} });
    if (!bringHerds(w, (B.more.herds || {})[s.id], s.id) && herds) w.fauna.herds[s.id] = herds;
    if (clip.from.world !== w.id && MA.Leaders && !MA.Leaders.seatedAt(w, s).length) bringLeaders(w, s, B.more.leaders || [], realm);
    settle(w, [s]); app().changed(); ed.select({ type: 'settlement', id: s.id }); app().requestRender(); return true; // select draws the panel
  };

  // ---------------------------------------------------------------- questions
  const inIt = (s, t) => { const n = t ? (t.objects || []).filter((o) => o.kind === 'building').length : 0, p = t && t.folk && t.folk.who ? Object.values(t.folk.who).filter((q) => !q.dead).length : 0; return { kind: (MA.SETTLEMENTS[s.type] || {}).name || s.type, n, p, text: t ? [count(n, 'building'), p ? count(p, 'named person', 'named people') : ''].filter(Boolean).join(', ') : 'no town plan yet' }; };
  C.askReplace = async (ed, s, clip, beside) => {
    const it = C.settlements(clip)[0], w = ed.world; if (!it) { toast('There is no settlement in what was copied.', 'warn'); return false; } if (C.settlements(clip).length > 1) { toast('Several settlements were copied. Copy only the one that should go here.', 'warn', 4200); return false; }
    const a = inIt(s, s.townId && w.towns[s.townId]), b = inIt(it.o, it.town), card = (head, name, q, cls) => h('div', { class: 'cy-card ' + cls }, h('small', {}, head), h('b', {}, name || 'Unnamed'), h('span', {}, q.kind), h('span', {}, q.text));
    const body = h('div', { class: 'cy-ask' }, h('div', { class: 'cy-two' }, card('Here now', s.name, a, 'old'), h('span', { class: 'cy-arrow', 'aria-hidden': 'true' }, '→'), card('From ' + (clip.from.world === w.id ? 'this world' : clip.from.name || 'another world'), it.o.name, b, 'new')),
      h('p', {}, 'The buildings, rooms, people, animals, name and notes that are here now are replaced by the copy.'), h('p', { class: 'hint' }, `Its place on the map, its roads and rivers, the realm it belongs to, that realm's leaders and your players' characters stay as they are. Ctrl+Z takes it back.`),
      !it.town && a.n ? h('p', { class: 'cy-warn' }, `${it.o.name} was never opened in the other world, so there is no town plan to bring. The plan that is here now would be lost.`) : null);
    const v = await modal({ title: `Replace ${s.name || 'this settlement'}?`, body, buttons: [{ label: 'Cancel', value: null }].concat(beside ? [{ label: 'Put it next to it', value: 'beside' }] : [], [{ label: 'Replace it', value: 'over', primary: true }]) });
    if (v === 'beside') return ed.pasteAt(beside); if (v !== 'over') return false; await new Promise((r) => setTimeout(r, 30)); /* the window closes first, so that a slow computer does not seem stuck */ if (!w.settlements.includes(s) || app().world !== w || app().ed !== ed) return false; const old = s.name; if (!C.replace(ed, s, clip)) return false; toast(`${old === s.name ? s.name + ' has been replaced' : old + ' is now ' + s.name}. Ctrl+Z takes it back.`, 'info', 4500); return true;
  };
  // a paste at a place on the map: over a settlement it asks what is meant
  C.drop = (ed, clip, at) => {
    if (!clip) { toast('Nothing copied yet (Ctrl+C).'); return; } if (C.settlements(clip).length && !isWorld(ed)) { toast('That is a whole settlement. Go back to the world map to paste it.', 'warn', 4200); return; }
    C.clip = clip; if (isWorld(ed) && clip.kind === 'world' && clip.items.length === 1 && clip.items[0].type === 'settlement') { const hit = ed.hitTest(at[0], at[1]) || ed.hitTest(at[0], at[1], 'locked'); if (hit && hit.type === 'settlement') { const s = ed.getSel(hit), z = ed.view.cam.z; C.askReplace(ed, s, clip, [s.x + Math.max(3, 60 / z), s.y]); return; } }
    ed.pasteAt(at);
  };

  // ---------------------------------------------------------------- the computer's clipboard
  // Copying happens inside the click or key press, which browsers allow without asking. Reading without Ctrl+V needs their permission
  let mine = ''; // what this window put there last
  C.toClipboard = (text) => { let ok = false; const put = (e) => { e.clipboardData.setData('text/plain', text); e.preventDefault(); e.stopImmediatePropagation(); ok = true; }; document.addEventListener('copy', put, true); try { document.execCommand('copy'); } catch (e) { /* the other way */ } document.removeEventListener('copy', put, true); if (ok) return Promise.resolve(true); return navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(text).then(() => true, () => false) : Promise.resolve(false); };
  C.copy = (ed, list) => {
    const clip = C.clip = C.pack(ed, list), text = C.write(clip); mine = text; const s = C.settlements(clip), one = clip.items.length === 1;
    const what = one && s.length ? `${s[0].o.name} with everything in it` : one ? nameOf(clip) : count(clip.items.length, 'thing'); C.toClipboard(text).then((ok) => { if (ok) toast(`Copied ${what}. Ctrl+V pastes it here, or in another world or browser.`, 'info', 4200); else toast(`Copied ${what}, but only for this window: the browser did not allow the clipboard. To take it further, use Save as a file.`, 'warn', 6500); }); return clip;
  };
  // the text of a paste. What this window copied itself is still at hand; other text (a name, a link) does not get in the way of it
  const taken = (text) => { if (text && text === mine) return C.clip; const c = C.read(text); return c || C.clip; };
  let wait = null, late = 0;
  C.key = (ed, at) => { if (wait) clearTimeout(wait.t); wait = { ed, at, t: setTimeout(() => { wait = null; late = Date.now(); C.drop(ed, C.clip, at); }, 700) }; };
  document.addEventListener('paste', (e) => {
    const t = e.target, tag = ((t && t.tagName) || '').toLowerCase(); if (C.asking) { e.preventDefault(); C.asking(e.clipboardData.getData('text/plain')); return; }
    if (tag === 'input' || tag === 'textarea' || (t && t.isContentEditable) || !wait) { if (wait) { clearTimeout(wait.t); wait = null; } if (late && Date.now() - late < 4000) e.preventDefault(); return; }
    e.preventDefault(); const q = wait; clearTimeout(q.t); wait = null; if (q.ed !== app().ed) return; let c; try { c = taken(e.clipboardData.getData('text/plain')); } catch (err) { toast(err.message, 'error', 5000); return; } C.drop(q.ed, c, q.at);
  });
  // for menus and buttons. Where the browser does not let the app look, the person presses Ctrl+V or chooses a file
  C.fetch = async () => {
    let text = null; try { text = await navigator.clipboard.readText(); } catch (e) { /* not allowed */ } if (text != null) { const c = taken(text); if (c) return c; }
    return new Promise((done) => {
      let shut = null; const say = h('p', { class: 'cy-warn', role: 'status' }), end = (c) => { C.asking = null; if (shut) shut(null); done(c); };
      C.asking = (t) => { try { const c = C.read(t); if (c) end(c); else say.textContent = 'That is not something copied from a map. Copy a settlement in the other world first (Ctrl+C).'; } catch (e) { say.textContent = e.message; } };
      modal({ title: 'Paste from another world', body: h('div', { class: 'cy-ask' }, h('p', {}, h('b', {}, 'Press Ctrl+V now'), text == null ? ' to paste what you copied.' : '. Nothing from a map is on the clipboard yet: copy a settlement in the other world first.'), say), buttons: [{ label: 'Cancel', value: null }, { label: 'Choose a file…', value: 'file' }], onOpen: (box, close) => { shut = close; } })
        .then(async (v) => { if (!C.asking) return; C.asking = null; done(v === 'file' ? await C.fromFile() : null); });
    });
  };
  C.save = (ed, list) => { const clip = C.pack(ed, list); S.download(new Blob([C.write(clip)], { type: 'application/octet-stream' }), S.safeName(nameOf(clip)) + EXT); toast('Saved as a file. In the other world, right-click the map and choose Paste from a file.', 'info', 5000); };
  C.fromFile = async () => { const f = await S.pickFile(EXT + ',.txt,.json'); if (!f) return null; try { const c = C.read(await f.text()); if (c) return c; toast('That file is not a copied settlement. For a whole world, use Load, open it, and copy the settlement there.', 'warn', 6000); } catch (e) { toast(e.message, 'error', 5000); } return null; };
  const then = (get, ed, f) => async () => { let c; try { c = await get(); } catch (e) { toast(e.message, 'error', 5000); return; } if (c && app().ed === ed) f(c); };

  // ---------------------------------------------------------------- menus and panels
  const listed = (ed) => { const ml = ed.multiList && ed.multiList(); if (ml) return ml; const o = ed.sel && ed.getSel(); return o ? [{ type: ed.sel.type, id: o.id, o }] : []; }, can = (ed, type) => !!ed.copySel && KINDS[isWorld(ed) ? 'world' : 'scene'].includes(type);
  const over = (ed, s) => (c) => C.askReplace(ed, s, c);
  if (MA.Menu) {
    wrap(MA.Menu, 'objectItems', function (base, ed, type, o, ...a) {
      const items = base(ed, type, o, ...a); try { if (!can(ed, type) || o.pc) return items; const i = items.findIndex((q) => q && q.label === 'Duplicate'), one = [{ type, id: o.id, o }], big = isWorld(ed) && type === 'settlement';
        const add = [{ label: big ? 'Copy, with everything in it' : 'Copy', icon: 'files', kbd: 'Ctrl+C', action: () => C.copy(ed, one) }]; if (big) add.push({ label: 'Paste over this settlement…', icon: 'tied-scroll', tip: 'Replaces it with a settlement you copied, from this world or another', action: then(C.fetch, ed, over(ed, o)) }, { label: 'Save as a file…', icon: 'save', action: () => C.save(ed, one) }); items.splice(i < 0 ? items.length : i + 1, 0, ...add); } catch (e) { console.error(e); } return items;
    });
    wrap(MA.Menu, 'groundItems', function (base, ed, wx, wy) {
      const items = base(ed, wx, wy); try { if (!ed.copySel) return items; const ml = ed.multiList && ed.multiList(), at = [wx, wy], i = items.findIndex((q) => q && q.label === 'Select all'), add = [{ label: 'Paste here', icon: 'tied-scroll', kbd: 'Ctrl+V', action: then(C.fetch, ed, (c) => C.drop(ed, c, at)) }, { label: 'Paste from a file…', action: then(C.fromFile, ed, (c) => C.drop(ed, c, at)) }, 'sep'];
        items.splice(i < 0 ? items.length : i, 0, ...add); if (ml) items.unshift({ title: ml.length + ' things selected' }, { label: 'Group them', icon: 'stack', kbd: 'Ctrl+G', action: () => ed.groupSel() }, ml.some((m) => m.o.group) ? { label: 'Ungroup them', kbd: 'Ctrl+Shift+G', action: () => ed.ungroupSel() } : null, { label: 'Copy them', icon: 'files', kbd: 'Ctrl+C', action: () => ed.copySel() }, 'sep'); } catch (e) { console.error(e); } return items.filter(Boolean);
    });
  }
  document.addEventListener('DOMContentLoaded', () => wrap(UI, 'propsPanel', function (base, ed, ...a) {
    const el = base(ed, ...a); try {
      if (!el || !el.querySelector || !ed || !isWorld(ed) || !ed.sel) return el; const ml = ed.multiList(), o = ed.getSel(), one = !ml && ed.sel.type === 'settlement' && o; if (!ml && !one) return el;
      const box = h('div', { class: 'cy-sec' }, h('div', { class: 'form-h' }, 'Copy and paste'), h('p', { class: 'hint' }, one ? 'Take this settlement, with everything in it, to another world or browser. Or put one you copied elsewhere in its place, such as an older copy from before it was damaged.' : 'Take all of these to another world or browser.'),
        UI.buttons([{ label: 'Copy', icon: 'files', action: () => C.copy(ed, listed(ed)) }, one ? { label: 'Paste over it…', icon: 'tied-scroll', action: () => then(C.fetch, ed, over(ed, o))() } : null, { label: 'Save as a file', icon: 'save', action: () => C.save(ed, listed(ed)) }, one ? { label: 'Replace from a file…', action: () => then(C.fromFile, ed, over(ed, o))() } : null].filter(Boolean)));
      const note = one && [...el.querySelectorAll('.form-note')].find((q) => /^Location:/.test(q.textContent)); if (note) note.before(box); else el.appendChild(box);
    } catch (e) { console.error(e); } return el;
  }));
})(window.MA);
