/* D&D Map Builder - trade, part 7: things nobody knows about until they are found.
   Land that was bought can hold one (the DM plants it, or it is left to chance), and big settlements with empty ground can
   unearth one, as the event 'unearthed'. What is found is real: a cave to enter, a mine whose ore is traded, gold.
   Nothing the user made is moved or removed for it.

   Saved: world.trade.days.finds [{ k: key of T.FINDS, s: settlement id, x, y, r, at: hour it is found, town?: 1 = on its own ground }]
          settlement.plots [{ x, y, r, size, v }]   land it bought: T.survey tells what that is worth now, v is what it was worth then
          settlement.dug = hour at which its own ground last gave something up
          object in a town plan .gate = id of the marker or mine that it leads to */
'use strict';
(function (MA) {
  const T = MA.Trade, U = MA.util, G = MA.geom, EV = MA.Events, L = MA.Links, { h } = MA.dom, { line, select } = MA.EventsUI.parts;
  const app = () => MA.app, hours = (w) => (w.war ? w.war.hours : 0), low = T.low, rand = (w) => { if (T.days(w)) return T.rand(w); const e = EV.of(w); return U.hash2(++e.n, e.seed, 131); }, /* a world without trade has events too */ wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, base, ...a); }; };

  // key: [name, sort, how often by chance, only in hills and mountains?]
  const FINDS = T.FINDS = {
    cave: ['A hidden cave', 'place', 4], tomb: ['A forgotten tomb', 'place', 2], ruins: ['Buried ruins', 'place', 2], stones: ['Standing stones under the turf', 'place', 1], shaft: ['An abandoned mineshaft', 'place', 1.5, 1],
    iron: ['A vein of iron', 'ore', 2], copper: ['A vein of copper', 'ore', 2], silver: ['A vein of silver', 'ore', 1.5, 1], gold: ['A vein of gold', 'ore', 0.7, 1], emerald: ['Emeralds in the rock', 'ore', 0.7, 1],
    hoard: ['A buried hoard', 'gold', 2], lair: ["A monster's lair", 'bad', 1.5],
  };
  // what each place becomes on the map: [marker, name, what the log says]
  const PLACES = {
    cave: ['cave', (s) => s.name + ' Caves', (s, at) => `The ground gave way ${at}, and ${s.name} found a cave under it.`],
    tomb: ['dungeon', () => 'Forgotten Tomb', (s, at) => `${s.name} found a forgotten tomb ${at}. Nobody has dared to open it.`],
    ruins: ['', () => 'Buried Ruins', (s, at) => `Diggers from ${s.name} struck old walls ${at}. There are ruins below.`],
    stones: ['shrine', () => 'Unearthed Stones', (s, at) => `${s.name} uncovered a ring of standing stones ${at}.`],
    shaft: ['mineshaft', () => 'Old Mineshaft', (s, at) => `${s.name} found the way into an abandoned mineshaft ${at}.`],
    lair: ['monster', () => "Monster's Lair", (s, at) => `${s.name} woke something in a lair ${at}.`],
  };
  T.findOptions = (none) => [['', 'Leave it to chance']].concat(none ? [['none', 'Nothing']] : [], Object.keys(FINDS).map((k) => [k, FINDS[k][0]]));

  const rocky = (w, p, r) => { for (let y = Math.max(0, Math.floor(p.y - r)); y <= Math.min(w.H - 1, p.y + r); y++) for (let x = Math.max(0, Math.floor(p.x - r)); x <= Math.min(w.W - 1, p.x + r); x++) if (['hills', 'mountains', 'cliffs'].includes(MA.TERRAIN[w.terrain[y * w.W + x]].key)) return true; return false; };
  const chance = T.anyFind = (w, p, r) => { const rock = rocky(w, p, r), l = Object.keys(FINDS).filter((k) => rock || !FINDS[k][3]); let q = rand(w) * l.reduce((a, k) => a + FINDS[k][2], 0); for (const k of l) { q -= FINDS[k][2]; if (q < 0) return k; } return l[0]; };
  // what bought land turns out to hold: what the DM planted, or luck. More land, more luck
  const LUCK = { small: 0.25, fair: 0.35, large: 0.45, vast: 0.55 };
  T.hidden = (w, lot) => (lot.find === 'none' ? '' : lot.find || (rand(w) < (LUCK[lot.size] || 0.3) ? chance(w, lot, lot.r || 1.3) : ''));

  // ---------------------------------------------------------------- what its land is worth now
  T.landWorth = (w, s) => { const l = (s.plots || []).filter((p) => T.LAND[p.size]); return l.length ? { was: l.reduce((a, p) => a + p.v, 0), now: l.reduce((a, p) => a + T.survey(w, p.x, p.y, p.size).v, 0) } : null; };

  // ---------------------------------------------------------------- empty ground in a settlement
  // spots of a plan with nothing within `gap` feet: no building, road, wall, water or square, nothing the user put there
  const free = (t, x, y, gap) => x > gap && y > gap && x < t.W - gap && y < t.H - gap && !t.objects.some((o) => o.kind !== 'label' && Math.hypot(o.x - x, o.y - y) < gap + (o.kind === 'building' ? Math.hypot(o.w || 8, o.h || 8) / 2 : 5) && (o.kind !== 'decor' || gap < 20)) && !t.polys.some((q) => (q.kind === 'water' || q.kind === 'plaza') && G.pointInPoly(x, y, q.points)) && !t.lines.some((l) => l.points.length > 1 && G.distToPolyline(x, y, l.points, l.closed) < gap + (l.width || 6) / 2);
  const BIG = 640000, seen = new WeakMap(); // square feet from which a settlement counts as large
  // 0 = too small or full, up to 1 = nothing but open land
  EV.openLand = (w, s) => {
    const d = MA.SETTLEMENTS[s.type]; if (!d || MA.isCaveSettlement(s) || s.camp || !T.folk(s)) return 0; const t = EV.planOf(w, s); if (!t) return d.size && d.size[0] * d.size[1] >= BIG ? 0.4 : 0; if (t.W * t.H < BIG) return 0;
    const sig = t.objects.length + ',' + t.lines.length + ',' + t.polys.length, was = seen.get(t); if (was && was.sig === sig) return was.v; let n = 0, all = 0; for (let y = 40; y < t.H - 30; y += 60) for (let x = 40; x < t.W - 30; x += 60) { all++; if (free(t, x, y, 26)) n++; } const v = n / Math.max(1, all); seen.set(t, { sig, v }); return v;
  };
  const inTown = (w, t) => { const all = []; for (let y = 30; y < t.H - 20; y += 22) for (let x = 30; x < t.W - 20; x += 22) if (free(t, x, y, 14)) all.push([x, y]); return all.length ? all[Math.floor(rand(w) * all.length)] : null; };

  // ---------------------------------------------------------------- it is found
  const found = T.found = (w, o) => {
    const d = T.days(w), s = T.byId(w, o.s), F = FINDS[o.k]; if (d && d.finds) d.finds = d.finds.filter((q) => q !== o); if (!s || !F) return null;
    const at = o.town ? 'on its own ground' : 'on its new land', was = !o.town && T.landWorth(w, s), q = T.clearSpot(w, o.x, o.y, o.r || 1.3, o.town ? ((MA.SETTLEMENTS[s.type] || {}).r || 1) * 0.9 : 0), hid = s.hidden || s.hid;
    const text = (ic, t) => { if (d) T.say(w, ic, t, s.id); if (o.town || !d) EV.tell(w, ic, t, s, true); }; let m = null;
    if (F[1] === 'ore') {
      const used = new Set(w.settlements.map((x) => x.name)), name = ['', 'New ', 'Upper ', 'Lower ', 'Far '].map((t) => `${t}${s.name} Mine`).find((n) => !used.has(n)) || `${s.name} Mine ${used.size}`;
      m = Object.assign({ id: U.uid('stl'), name, type: 'mine', x: q.x, y: q.y, townId: null, notes: '', hidden: !!hid, worked: s.id, finds: { kinds: { [o.k]: 2 }, rich: 2, hide: false } }, s.owner ? { owner: s.owner } : {}); w.settlements.push(m); text('ore', `${s.name} struck lucky ${at}: ${low(F[0])}. A new mine opens.`);
    } else if (F[1] === 'gold') { const cp = (200 + Math.floor(rand(w) * 500)) * 100; T.pay(w, s, cp); text('coins', `${s.name} dug up a buried hoard ${at}, worth ${T.text(cp)}.`); }
    else {
      const [type, name, say] = PLACES[o.k], notes = `Found by the people of ${s.name} ${at}.`;
      if (type) { m = { id: U.uid('mk'), type, name: name(s), x: q.x, y: q.y, notes, color: '#8b1a1a', hidden: !!hid }; w.markers.push(m); } else { m = { id: U.uid('stl'), type: 'ruins', name: name(s), x: q.x, y: q.y, townId: null, notes, hidden: !!hid }; w.settlements.push(m); } // ruins can be opened, like any other settlement
      text(o.k === 'lair' ? 'skull-crossed-bones' : type ? MA.MARKERS[type].icon : 'castle-ruins', say(s, at));
      if (o.k === 'lair' && s.parent) s.loyal = Math.max(0, (s.loyal == null ? 70 : s.loyal) - 15);
      if (d && (o.k === 'lair' || o.k === 'tomb')) T.postBounty(w, { title: o.k === 'lair' ? `clear the lair near ${s.name}` : `clear the Forgotten Tomb near ${s.name}`, text: o.k === 'lair' ? 'Something lives there, and livestock goes missing.' : 'What is inside belongs to whoever dares to go in.', pay: o.k === 'lair' ? 30000 : 40000, by: s.id, x: q.x, y: q.y, clear: m.id });
    }
    if (o.town) s.dug = Math.floor(hours(w)); if (m && o.town) { const t = EV.planOf(w, s) && EV.own(w, s), p = t && inTown(w, t); if (p) { t.objects.push({ id: U.uid('ob'), kind: 'poi', type: o.k === 'lair' ? 'danger' : 'secret', x: p[0], y: p[1], w: 8, h: 8, rot: 0, name: m.name, notes: m.notes || `${F[0]}, found here.`, hidden: false, color: '', gate: m.id }); } }
    T.forget(); L.forget(); const now = was && T.landWorth(w, s); if (now && now.now > was.now) text('field', `The land of ${s.name} is worth about ${T.text(now.now)} now. It was ${T.text(was.now)}.`);
    if (o.town) for (const f of EV.listeners) { f('plan', s); f('map', s); } return m;
  };
  // the DM is in charge: a find waits for their word
  T.kinds.find = (w, q, yes) => { const o = (T.days(w).finds || []).find((x) => x.s === q.s && x.k === q.k && !x.town === !q.town); if (!o) return; if (yes) found(w, o); else o.at = hours(w) + 24 * 60; };
  T.daily.push((w, d, at, dm) => {
    if (!d.finds) return; for (const o of d.finds.filter((q) => q.at <= at)) {
      const s = T.byId(w, o.s); if (!s || !FINDS[o.k]) { d.finds = d.finds.filter((q) => q !== o); continue; } if (!dm) { found(w, o); continue; }
      o.at = at + 24 * 7; T.ask(w, Object.assign({ kind: 'find', s: o.s, k: o.k, text: `The people of ${s.name} are about to find something ${o.town ? 'on their own ground' : 'on their new land'}: ${low(FINDS[o.k][0])}.` }, o.town ? { town: 1 } : {}));
    } if (d.finds && !d.finds.length) delete d.finds;
  });

  // ---------------------------------------------------------------- the event
  EV.FX.unearth = { name: 'Something is unearthed', icon: 'mountain-cave', once: true, main: () => true, make: { what: '' }, say: (x) => (FINDS[x.what] ? `${FINDS[x.what][0]} comes to light` : 'Something hidden comes to light: a cave, a tomb, ore, a hoard or worse'),
    run: (w, e, s, x) => {
      const k = FINDS[x.what] ? x.what : chance(w, s, 3), o = { k, s: s.id, x: s.x, y: s.y, r: ((MA.SETTLEMENTS[s.type] || {}).r || 1) + 1.6, at: hours(w), town: 1 }, d = T.days(w);
      if (d && d.mode === 'dm' && e.id && !e.hand) { (d.finds = d.finds || []).push(o); return; } found(w, o); } };
  MA.EventsUI.FIELDS.unearth = (x) => [line('What', select('What', T.findOptions(), x.what || '', (v) => { x.what = v; }))];
  MA.EVENTS.unearthed = { name: 'Something unearthed', icon: 'mountain-cave', group: 'nature', about: 'A cellar wall gives way or a plough strikes stone, and something hidden comes to light. Only in large settlements with empty land, and more often the more of it there is.', where: 'place', needs: 'room', days: 1 / 24, sudden: true, odds: 2, look: 'none',
    ends: 'The ground gives up a secret in {place}.', fx: [{ do: 'unearth', what: '' }, { do: 'trade', when: 'start', goods: { tools: 12 }, days: 14 }], next: [] };
  wrap(EV, 'fits', (base, w, d, s) => base(w, d, s) && (d.needs !== 'room' || EV.openLand(w, s) > 0.08));
  wrap(EV, 'likely', (base, w, k, s) => base(w, k, s) * ((EV.def(w, k) || {}).needs === 'room' ? (0.1 + EV.openLand(w, s) * 3) * (s.dug != null && hours(w) - s.dug < 8640 ? 0.05 : 1) : 1)); // a place that found something lately has little luck for a year

  // a find in a town plan leads to its cave or mine
  wrap(MA.ui, 'propsPanel', function (base, ed, ...a) {
    const el = base.call(this, ed, ...a); try {
      const o = ed && ed.kind === 'town' && ed.getSel && ed.getSel(), w = app().world, m = o && o.gate && w.markers.concat(w.settlements).find((q) => q.id === o.gate); if (!m || !el.querySelector || !(w.settlements.includes(m) || MA.CAVE_MARKERS.includes(m.type))) return el;
      const b = h('div', { class: 'btn-row' }, h('button', { type: 'button', class: 'btn primary', onclick: async () => { await app().exitToWorld(); await (w.settlements.includes(m) ? app().enterTown(m) : app().enterCave(m)); } }, 'Go inside ▸')), form = el.querySelector('.form'); if (form) form.before(b); else el.append(b);
    } catch (e) { console.error(e); } return el;
  });
})(window.MA);
