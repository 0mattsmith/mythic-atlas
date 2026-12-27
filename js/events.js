/* D&D Map Builder - events that change a world: the rules (no drawing or buttons here, see events-ui.js).
   Every event is a list of consequences and possible follow-up events. The ones that come with the app are in events-list.js;
   the user can change any of them, make their own, and edit one that is about to start or already running.
   Damage wears settlements down hour by hour. The worst turn a settlement into a flooded or destroyed one: its families leave
   together for other places, or found a camp in the wild that grows, over months and years, into a village and then a town.

   Saved with the world:
     world.events  { auto, often: 'rare'|'some'|'often', gentle, seed, n,
                     defs:     { key: event }   made or changed by the user, same shape as in events-list.js (mine: 1 = made)
                     active[]: { id, def, name, icon, look, where, near, at (settlement id), realm, x, y, r (cells), str 1-4, start, end
                                 (hours), dx, dy (drift a day), sudden, fx[], next[] (their own copies), gen, seen: {id:1}, lost[] }
                     due[]:    { id, h, def, str, at, x, y, by, gen, ask }     follow-ups that are on their way
                     gone[]:   { h, W, cells: [[cell, kind]] }     sea life that will come back
                     asks[]:   { id, h, text, fx | due, e, sid }               things that wait for the user's yes
                     parties[]: { id, from, by, to (settlement id, or ''), x, y, pts, at: [days], days, gone, fams[] }     families on the road
                     past[]:    { h, icon, text, x, y } }
     a family      { name, people: [person] }   the same records as in town.folk (folk.js), which they leave and join again
     settlement    harm   { v: 0-100 damage, y: { good: -1..3 change in what the land yields }, shut, n, name, h, by }   heals by itself
                   wreck  { how: 'flooded'|'destroyed', was: { type, habitable, garrison }, by, h }
                   newcomers [{ from, by, h, fams[] }]       waiting for a home until events-town.js builds one
                   camp   { h (founded), step, fams, name, water, from, join: [days on which another family turns up] }   a settlement growing from a campfire
     building      vacant: 1   its people have left; burnt / bare: hour   one house or field ruined until then
   Time is the clock of the war simulation. Random events only happen when the user has switched them on. */
'use strict';
(function (MA) {
  const U = MA.util, G = MA.geom, T = MA.T, W = MA.War, LK = MA.Links, SF = MA.SettlementFolk, F = MA.Folk, LR = MA.LoreRules;
  const EV = MA.Events = {}, clamp = U.clamp, HOUR = 1 / 24, copy = (o) => JSON.parse(JSON.stringify(o));
  const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, base, ...a); }; };
  const count = EV.count = (n, one, many) => (n === 1 ? '1 ' + one : n + ' ' + (many || one + 's'));
  const list = EV.list = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1), low = (t) => t.charAt(0).toLowerCase() + t.slice(1);
  const the = EV.the = (name) => (/^(a|an|the) /i.test(name) ? low(name) : 'the ' + low(name));

  // ---------------------------------------------------------------- the kinds of event
  EV.STRENGTHS = ['Mild', 'Strong', 'Severe', 'Worst'];
  EV.LENGTHS = [[HOUR, 'An hour'], [1, 'A day'], [3, '3 days'], [4, '4 days'], [5, '5 days'], [7, 'A week'], [14, 'Two weeks'], [30, 'A month'], [45, 'Six weeks'], [90, 'Three months'], [180, 'Half a year'], [360, 'A year']];
  EV.ODDS = ['Never', 'Rarely', 'Sometimes', 'Often'];
  EV.def = (w, key) => { const d = w && w.events && w.events.defs && w.events.defs[key]; return d || MA.EVENTS[key] || null; };
  EV.keys = (w) => Object.keys(MA.EVENTS).concat(Object.keys((w.events && w.events.defs) || {}).filter((k) => !MA.EVENTS[k]));
  EV.changed = (w, key) => !!(MA.EVENTS[key] && w.events && w.events.defs && w.events.defs[key]);
  const winter = (w) => !!(MA.Seasons && MA.Seasons.of(w) === 'winter');
  EV.nameOf = (w, key, str) => { const d = EV.def(w, key), n = (d.names && d.names[str - 1]) || d.name; return key === 'storm' && winter(w) ? n.replace(/storm/i, (x) => (x === 'Storm' ? 'Blizzard' : 'blizzard')) : n; };

  // ---------------------------------------------------------------- state
  const NONE = Object.freeze({ active: [], parties: [], past: [], due: [], asks: [], defs: {} });
  EV.read = (w) => (w && w.events) || NONE;
  const of = EV.of = (w) => { const e = w.events || (w.events = { auto: false, often: 'some', gentle: false, seed: (Math.random() * 1e6) | 0, n: 0 }); for (const k of ['active', 'parties', 'past', 'due', 'asks']) if (!e[k]) e[k] = []; if (!e.defs) e.defs = {}; return e; };
  const rand = (w) => { const s = of(w); return U.hash2(++s.n, s.seed, 97); };
  const now = (w) => W.state(w).hours, miles = (w) => Math.max(0.05, +w.settings.milesPerCell || 5);
  const byId = EV.byId = (w, id) => w.settlements.find((s) => s.id === id) || null;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), key = (t) => String(t || '').trim().toLowerCase();
  const isCave = (s) => !!(MA.isCaveSettlement && MA.isCaveSettlement(s));
  const planOf = EV.planOf = (w, s) => (s.townId && w.towns[s.townId]) || null;
  // the war log keeps every line; big moments also go into the chronicle, which picks up some of the log's icons by itself
  const tell = (w, icon, text, at, big) => {
    const hid = at && at.hidden ? { hid: 1 } : {}, e = of(w); e.past.push(Object.assign({ h: Math.floor(now(w)), icon, text }, at ? { x: +at.x.toFixed(2), y: +at.y.toFixed(2) } : {}, hid)); if (e.past.length > 200) e.past.splice(0, e.past.length - 200);
    const C = MA.Chronicle, n = big && C ? C.of(w).entries : null, had = n ? n.length : 0; W.log(w, icon, text, at, hid); if (big && C && !(n && n.length > had)) { const c = C.of(w), Y = 8640; C.add(w, c.start + Math.floor(now(w) / Y), text, Object.assign({ icon, day: Math.floor((now(w) % Y) / 24) + 1 }, at && at.hidden ? { secret: true } : {})); }
  };
  EV.tell = tell; EV.listeners = []; const changed = (w, s, type) => { for (const f of EV.listeners) f(type, s); };
  // is there anything that needs time to run?
  EV.lively = (w) => { const e = EV.read(w); return !!(e.auto || e.active.length || e.parties.length || (e.due || []).length || (e.gone || []).length || w.settlements.some((s) => s.harm || (s.camp && !EV.campDone(s)))); };

  // Undo on the world map does not normally reach into town plans. Before an event changes a plan that an undo step still
  // points to, the plan is replaced by a copy, and the undo step brings the old one back.
  const kept = new WeakSet(), swapped = new Set();
  // the plan of a settlement, ready to be changed. Older undo steps of an open town are dropped: they would bring back people and houses that are gone
  EV.own = (w, s) => { const t = planOf(w, s), ap = MA.app; if (t && ap && ap.mode === 'town' && ap.townEd && ap.townEd.town === t && ap.townEd.history.undoStack.length + ap.townEd.history.redoStack.length) { ap.townEd.history.clear(); ap.updateUndoButtons(); } if (!t || !kept.has(t)) return t; const c = U.deepClone(t); w.towns[t.id] = c; swapped.add(t.id); const a = MA.app; if (a && a.townEd && a.townEd.town === t) a.townEd.town = c; return c; };
  // the plan of a settlement, made now if nobody has opened it yet: people can only leave a place that has them
  const plan = (w, s) => { if (planOf(w, s)) return EV.own(w, s); const t = MA.TownGen.generate(s, U.hashStr(s.id) ^ (w.seed >>> 0), {}); s.townId = t.id; w.towns[t.id] = t; if (F) F.settle(t, s, true); return t; };

  // ---------------------------------------------------------------- who is hit, and how hard
  const near = new WeakMap(); // water close to a settlement, worked out once per place and map version
  EV.water = (w, s) => {
    const ver = (MA.app && MA.app._miniVersion) || 0, k = near.get(s); if (k && k.x === s.x && k.y === s.y && k.ver === ver) return k; const R = 3.4; let sea = 9, river = 9;
    for (let y = Math.max(0, Math.floor(s.y - R)); y <= Math.min(w.H - 1, s.y + R); y++) for (let x = Math.max(0, Math.floor(s.x - R)); x <= Math.min(w.W - 1, s.x + R); x++) { const i = y * w.W + x; if (w.elev[i] <= 0 || w.terrain[i] === T.lake) sea = Math.min(sea, Math.hypot(x + 0.5 - s.x, y + 0.5 - s.y)); }
    for (const l of w.lines) if (l.kind === 'river' && l.points.length > 1) river = Math.min(river, G.distToPolyline(s.x, s.y, MA.Water && MA.Water.riverPath ? MA.Water.riverPath(l) : l.points));
    const v = { x: s.x, y: s.y, ver, sea, river, d: Math.min(sea, river) }; near.set(s, v); return v;
  };
  const STURDY = { castle: 0.6, fortified: 0.65, dwarven: 0.55, city: 0.85, harbour_city: 0.95, monastery: 0.8, wizard_enclave: 0.7, frontier_fort: 0.9, nomad_camp: 1.5, wild_camp: 1.5, hamlet: 1.15, village: 1.05, fishing_village: 1.2, elven: 0.9, port: 1 };
  // can this event happen to this settlement at all?
  EV.fits = (w, d, s) => {
    if (!s || isCave(s) || s.wreck || (SF && !SF.habitable(s) && d.look !== 'storm')) return false; if (d.near === 'water' && EV.water(w, s).d > 3) return false; if (d.near === 'sea' && EV.water(w, s).sea > 3) return false;
    if (d.needs === 'realm' && !key(s.owner)) return false; if (d.needs === 'ruler' && !rulerAt(w, s)) return false; if (d.home && !spots(w, s, d.home).length) return false; if (d.who && !d.whoText && !locals(w, s, d.who).length && !EV.suspects(w, d.who, s).length) return false; return true;
  };
  const inSeason = (w, d) => !(d.onlyIn === 'winter' && !winter(w)) && !(d.notIn === 'winter' && winter(w));
  // 0 = not at all, about 1 in the middle of it
  EV.exposure = (w, e, s) => {
    if (isCave(s) || s.wreck) return 0; let v = 1; if (e.where === 'place') { if (s.id !== e.at) return 0; } else if (e.where === 'realm') { if (!e.realm || key(s.owner) !== e.realm) return 0; } else if (e.where === 'area') { const d = dist(e, s); if (d > e.r) return 0; v = 1 - 0.65 * Math.pow(d / e.r, 2); }
    v *= 0.8 + 0.4 * U.hash2(U.hashStr(s.id) % 9973, U.hashStr(e.id) % 9973, 5); if (e.near) { const q = e.near === 'sea' ? EV.water(w, s).sea : EV.water(w, s).d; if (q > 3) return 0; v *= 1.15 - q * 0.22; } else if (e.look === 'storm' && EV.water(w, s).sea < 2) v *= 1.15; return v;
  };

  // ---------------------------------------------------------------- consequences
  // each: name, icon, say (one line for the user), once (happens at a moment rather than all the time), main (only to the place in the
  // middle), make (its settings when added by hand), grow (which numbers follow the strength, and how), run (w, e, s, fx)
  const GOODS = () => LK.GOODS, pc = (n) => Math.round(n) + '%', WHEN = EV.WHEN = { start: 'when it starts', end: 'when it ends', lost: 'if a settlement is lost' };
  const FX = EV.FX = {
    damage: { name: 'Damage buildings', icon: 'damaged-house', make: { per: 6 }, grow: { per: 'grades' }, say: (x, e) => `Buildings are worn down by ${pc(x.per)} ${e && e.sudden ? 'at once' : 'a day'}` },
    wreck: { name: 'Can end a settlement', icon: 'broken-wall', make: { how: 'auto' }, say: (x) => `At 100% damage a settlement is ${{ auto: 'flooded or destroyed', flooded: 'flooded', destroyed: 'destroyed' }[x.how]} and everyone flees` },
    yield: { name: 'Change resources', icon: 'wheat', make: { goods: { food: -40 } }, say: (x) => { const g = Object.entries(x.goods).filter(([, v]) => v); return g.length ? 'Resources: ' + g.map(([k, v]) => `${low(GOODS()[k][0])} ${v > 0 ? '+' : '−'}${Math.abs(Math.round(v))}%`).join(', ') : 'Resources stay as they are'; } },
    shut: { name: 'Keep travellers away', icon: 'gate', make: {}, say: () => 'No travellers come while it lasts' },
    leave: { name: 'Families leave', icon: 'hiking', once: true, make: { pct: 20, to: 'any' }, say: (x) => `${pc(x.pct)} of the families leave${{ near: ' for settlements nearby', wild: ' for the wild, to start a camp', any: '' }[x.to]}`,
      run: (w, e, s, x) => { if (SF && !SF.habitable(s)) return; const t = plan(w, s), fams = families(t, s), n = Math.min(fams.length, Math.max(x.pct > 0 ? 1 : 0, Math.round(fams.length * x.pct / 100))); const go = mix(w, fams).slice(0, n); if (!go.length) return; const packed = pack(w, s, t, go); tell(w, 'hiking', `${cap(count(packed.length, 'family', 'families'))} ${packed.length > 1 ? 'leave' : 'leaves'} ${s.name} because of ${the(e.name)}.`, s); sendOut(w, s, packed, the(e.name), x.to); EV.fit(w, s); } },
    arrive: { name: 'New families arrive', icon: 'family-house', once: true, make: { n: 2, all: false }, grow: { n: 'some' }, main: (x) => !x.all, say: (x) => `${cap(count(Math.round(x.n), 'family', 'families'))} move${Math.round(x.n) === 1 ? 's' : ''} in${x.all ? ' at every place it touches' : ''}`,
      run: (w, e, s, x) => { if (SF && !SF.habitable(s)) return; const fams = strangers(w, s, Math.max(1, Math.round(x.n))); settleIn(w, s, { from: 'far away', by: e.name, h: now(w), fams }); tell(w, 'family-house', `The ${famNames(fams)} ${fams.length > 1 ? 'families move' : 'family moves'} to ${s.name}.`, s); } },
    found: { name: 'Start a camp in the wild', icon: 'campfire', once: true, main: () => true, make: { n: 2 }, say: (x) => `${cap(count(Math.round(x.n), 'family', 'families'))} set${Math.round(x.n) === 1 ? 's' : ''} out from here to light a campfire in the wild`,
      run: (w, e, s, x) => { const spot = EV.wildSpot(w, s), r = spot && wayTo(w, s, spot); if (r) leave(w, s, strangers(w, s, clamp(Math.round(x.n), 1, 6)), '', null, r); } },
    deaths: { name: 'People die', icon: 'tombstone', once: true, make: { pct: 8, ask: true }, say: (x) => `${pc(x.pct)} of the people die`,
      run: (w, e, s, x) => { if (SF && !SF.habitable(s)) return; const t = plan(w, s); F.settle(t, s); const all = SF.leavers(t, s).filter((q) => q.p).map((q) => q.p), n = Math.round(all.length * x.pct / 100), go = mix(w, all).slice(0, n); if (!go.length) return; takeOut(t, go, (p) => { p.dead = true; p.diedAt = Math.floor(now(w)); p.home = p.work = p.at = ''; }); tell(w, 'death-skull', `${cap(count(go.length, 'person', 'people'))} in ${s.name} ${go.length > 1 ? 'die' : 'dies'} of ${the(e.name)}.`, s, true); changed(w, s, 'plan'); } },
    garrison: { name: 'Change the garrison', icon: 'guards', once: true, make: { pct: -20 }, say: (x) => `The garrison ${x.pct < 0 ? 'shrinks' : 'grows'} by ${pc(Math.abs(x.pct))}`, run: (w, e, s, x) => { const g = W.garrisonOf(s); if (g) s.garrison = Math.max(0, Math.round(g * (1 + x.pct / 100))); } },
    army: { name: 'An army appears', icon: 'crossed-swords', once: true, main: () => true, make: { kind: 'barbarians', size: 150, act: 'attack', name: '' }, grow: { size: 'much' }, say: (x) => `${x.name || cap(armyWord(x.kind)) + ' army'} of about ${Math.round(x.size)} appears nearby${x.act === 'attack' ? ' and attacks' : x.act === 'guard' ? ' and joins the garrison' : ' and makes camp'}`,
      run: (w, e, s, x) => {
        const P = landNear(w, s, x.act === 'guard' ? 1 : 7, x.act === 'guard' ? 2 : 14); if (!P) return; const m = MA.WorldExtras.newArmy(x.kind, P.x, P.y), n = W.total(m) || 1; m.units = m.units.map((u) => Object.assign(u, { count: Math.round(u.count * x.size / n) })).filter((u) => u.count > 0); if (!m.units.length) m.units = [{ type: 'sellswords', count: Math.max(1, Math.round(x.size)) }]; if (x.name) m.name = x.name; m.faction = x.act === 'guard' ? s.owner || '' : ''; m.status = 'camped'; W.ready(m); w.markers.push(m);
        if (x.act === 'attack') { W.setRelation(w, W.sideOf(m), W.townSide(s), 'war'); W.order(w, m, { kind: 'siege', target: s.id }); } else if (x.act === 'guard') W.order(w, m, { kind: 'garrison', target: s.id }); tell(w, 'crossed-swords', `${m.name} (${W.total(m)}) ${x.act === 'attack' ? 'marches on' : x.act === 'guard' ? 'comes to the aid of' : 'makes camp near'} ${s.name}.`, m); changed(w, s, 'map'); } },
    relation: { name: 'War, peace or alliance', icon: 'knight-banner', once: true, main: () => true, make: { to: 'war', who: '', ask: true }, say: (x) => `The realm ${{ war: 'goes to war with', peace: 'makes peace with', ally: 'becomes an ally of' }[x.to]} ${x.who || 'its nearest neighbour'}`,
      run: (w, e, s, x) => { const a = W.keyOf(s.owner); if (!a) return; const all = W.realms(w), b = x.who ? W.keyOf(x.who) : Object.values(all).filter((q) => q.key !== a && q.towns.length && !q.r.evil && W.relation(w, a, q.key) !== x.to).map((q) => [q.key, Math.min(...q.towns.map((t) => dist(t, s)))]).sort((p, q) => p[1] - q[1]).map((q) => q[0])[0]; if (!b || b === a) return; W.realm(w, x.who || all[b].r.name); if (W.relation(w, a, b) === x.to) return; if (x.to === 'war') W.declareWar(w, a, b, s); else { W.setRelation(w, a, b, x.to); tell(w, 'knight-banner', x.to === 'ally' ? `${W.sideName(w, a)} and ${W.sideName(w, b)} are now allies.` : `${W.sideName(w, a)} and ${W.sideName(w, b)} make peace.`, s, true); } } },
    owner: { name: 'Change who rules it', icon: 'flying-flag', once: true, main: () => true, make: { to: 'free', name: '', ask: true }, say: (x) => (x.to === 'free' ? 'It breaks away and stands alone' : x.to === 'new' ? 'It becomes a realm of its own' : `It joins ${x.name || 'another realm'}`),
      run: (w, e, s, x) => { const was = s.owner, to = x.to === 'free' ? '' : x.to === 'new' ? `Free ${s.name}` : x.name; if ((was || '') === (to || '')) return; s.owner = to || ''; if (s.capital && key(s.capital) !== key(s.owner)) delete s.capital; if (to) W.realm(w, to); tell(w, 'flying-flag', to ? `${s.name} ${x.to === 'new' ? 'declares itself a realm: ' + to : 'joins ' + to}.` : `${s.name} breaks away${was ? ' from ' + was : ''}.`, s, true); changed(w, s, 'map'); } },
    leader: { name: 'Something happens to the ruler', icon: 'queen-crown', once: true, main: () => true, make: { what: 'dies', ask: true }, say: (x) => `The ruler ${{ dies: 'dies', missing: 'goes missing', quits: 'gives up the throne' }[x.what]}, and the heir takes over`,
      run: (w, e, s, x) => { const L = MA.Leaders, l = rulerAt(w, s); if (!l) return; const n = L.fullName(l), at = L.settlement(w, l) || s; if (x.what !== 'quits') l.fate = x.what === 'dies' ? 'Died: ' + low(e.name) : 'Missing since ' + the(e.name); tell(w, 'crowned-skull', `${n} ${{ dies: 'dies', missing: 'goes missing', quits: 'gives up the throne' }[x.what]}.`, at, true); if (x.what === 'quits' && !L.get(w, l.heir)) l.fate = 'Abdicated'; L.succeed(w, l); L.sync && L.sync(w); changed(w, s, 'map'); } },
    marker: { name: 'Put something on the map', icon: 'position-marker', once: true, main: () => true, make: { type: 'quest', name: '', far: 3 }, say: (x) => `${x.name || (MA.MARKERS[x.type] || {}).name || 'A marker'} appears on the map`,
      run: (w, e, s, x) => { const P = landNear(w, s, Math.max(0.8, x.far * 0.6), x.far + 1); if (!P || !MA.MARKERS[x.type]) return; w.markers.push({ id: U.uid('mk'), type: x.type, name: fill(w, x.name, e, s) || MA.MARKERS[x.type].name, x: P.x, y: P.y, notes: `${e.name}, ${W.clock(now(w))}.`, color: '#8b1a1a', hidden: false }); changed(w, s, 'map'); } },
    story: { name: 'Write it into the chronicle', icon: 'scroll-unfurled', once: true, main: () => true, make: { text: '' }, say: (x) => (x.text ? '“' + x.text + '”' : 'A line for the chronicle'), run: (w, e, s, x) => { const t = fill(w, x.text, e, s); if (t) tell(w, 'scroll-unfurled', t, s, true); } },
    sealife: { name: 'Sea life dies', icon: 'fishbone', once: true, main: () => true, make: { what: 'fish', pct: 70 }, say: (x) => `${pc(x.pct)} of the ${{ fish: 'fish', birds: 'water birds', all: 'life in the water' }[x.what]} in the water around it disappears, and returns within a year`,
      run: (w, e, s, x) => { const wt = w.water, R = e.r || 6, dead = [], birds = ['duck', 'swan'], keys = MA.Water ? MA.Water.LIFE.map((k) => k.key) : []; if (!wt || !wt.life) return; const hits = (k) => (x.what === 'all' ? true : birds.includes(k) === (x.what === 'birds')), ox = e.x == null ? s.x : e.x, oy = e.y == null ? s.y : e.y; for (let y = Math.max(0, Math.floor(oy - R)); y <= Math.min(w.H - 1, oy + R); y++) for (let q = Math.max(0, Math.floor(ox - R)); q <= Math.min(w.W - 1, ox + R); q++) { const i = y * w.W + q, v = wt.life[i]; if (!v || Math.hypot(q + 0.5 - ox, y + 0.5 - oy) > R || !hits(keys[v - 1]) || rand(w) * 100 >= x.pct) continue; dead.push([i, v]); wt.life[i] = 0; } if (!dead.length) return; const S = of(w); (S.gone = S.gone || []).push({ h: now(w) + 24 * 60, W: w.W, cells: dead }); paint(w); } },
    note: { name: 'Write it in the house\'s notes', icon: 'quill-ink', once: true, main: () => true, small: 1, make: { text: '' }, say: (x) => `Noted at the house: “${x.text}”`, run: (w, e, s, x) => { const t = planOf(w, s) && EV.own(w, s), b = t && t.objects.find((o) => o.id === e.home); if (b) { b.notes = (b.notes ? b.notes + '\n' : '') + `Day ${W.day(w)}: ${fill(w, x.text, e, s)}`; changed(w, s, 'plan'); } } },
    trace: { name: 'A point of interest in town', icon: 'position-marker', once: true, main: () => true, small: 1, make: { type: 'quest', name: '', text: '' }, say: (x) => `“${x.name}” appears in the town plan`, run: (w, e, s, x) => { const t = planOf(w, s) && EV.own(w, s), b = t && t.objects.find((o) => o.id === e.home); if (!t) return; const P = MA.POIS[x.type] || MA.POIS.poi; t.objects.push({ id: U.uid('ob'), kind: 'poi', type: MA.POIS[x.type] ? x.type : 'poi', x: b ? b.x + b.w / 2 + 8 : t.W / 2, y: b ? b.y - 6 : t.H / 2, w: 8, h: 8, rot: 0, name: fill(w, x.name, e, s) || e.name, notes: fill(w, x.text, e, s), hidden: false, color: P.color, evh: Math.floor(now(w)) }); changed(w, s, 'plan'); } },
    house: { name: 'One house is ruined', icon: 'damaged-house', once: true, main: () => true, small: 1, make: { days: 40 }, say: (x) => `The house is a ruin for ${count(Math.round(x.days), 'day')}`, run: (w, e, s, x) => spoil(w, e, s, 'burnt', x.days) },
    field: { name: 'One field is ruined', icon: 'wheat', once: true, main: () => true, small: 1, make: { days: 60 }, say: (x) => `The field lies bare for ${count(Math.round(x.days), 'day')}`, run: (w, e, s, x) => spoil(w, e, s, 'bare', x.days) },
  };
  const paint = (w) => { const a = MA.app; if (MA.Water && MA.Water.touch) MA.Water.touch(w); if (a && a.world === w && a.worldEd && a.worldEd.renderer) a.worldEd.renderer.markDirty(0, 0, w.W, w.H, 0); changed(w, null, 'map'); };
  const spoil = (w, e, s, k, days) => { const t = planOf(w, s) && EV.own(w, s), b = t && t.objects.find((o) => o.id === e.home); if (!b) return; b[k] = Math.floor(now(w) + days * 24); EV.fit(w, s); };
  // the sea fills up again: a third of what is missing every two months
  const refill = (w) => { const S = w.events, h = now(w); if (!S.gone) return; for (const g of S.gone.slice()) { if (g.h > h) continue; g.h = h + 24 * 60; g.left = g.left == null ? 3 : g.left; const n = g.left <= 1 ? g.cells.length : Math.ceil(g.cells.length / g.left); g.left--; for (const [i, v] of g.cells.splice(0, n)) if (g.W === w.W && w.water && w.water.life && !w.water.life[i] && (w.elev[i] <= 0 || w.terrain[i] === T.lake)) w.water.life[i] = v; if (!g.cells.length) S.gone = S.gone.filter((q) => q !== g); paint(w); } if (!S.gone.length) delete S.gone; };

  // ---------------------------------------------------------------- small events: whose house, and who did it
  const BUILDS = { house: (b) => (F.HOMES.includes(b.type) && b.type !== 'windmill') || /mansion|estate/.test(b.type), farm: (b) => b.type === 'farm', tavern: (b) => b.type === 'tavern' || b.type === 'inn' };
  const spots = (w, s, kind) => { const t = planOf(w, s); return t ? t.objects.filter((b) => b.kind === 'building' && BUILDS[kind](b) && b.style !== 'ruined' && (kind === 'tavern' || (b.owner && !b.vacant && !b.burnt && !b.bare))) : []; };
  const landBy = (w, s) => { const out = new Set(); for (let a = 0; a < 16; a++) for (const d of [1, 3, 5]) { const x = Math.floor(s.x + Math.cos(a / 16 * 6.283) * d), y = Math.floor(s.y + Math.sin(a / 16 * 6.283) * d); if (x >= 0 && y >= 0 && x < w.W && y < w.H && w.elev[y * w.W + x] > 0) out.add(MA.TERRAIN[w.terrain[y * w.W + x]].key); } return out; };
  // everyone and everything the lore of this place allows
  EV.suspects = (w, kind, s) => {
    const jobs = (s.folkRules || {}).jobs || []; let land = null; return (MA.CULPRITS[kind] || []).filter((c) => { if (c.job && (!LR.hasKey(c.job) || jobs.includes(c.job) || !LR.fitsPlace(c.job, s))) return false; const icon = c.job && c.job.split('|')[0], ppl = c.people || (icon && LR.faceOf(icon)); if (ppl && !LR.hasPeople(ppl)) return false; if (icon === 'kenku-head' && (!LR.hasPeople('kenku') || LR.barred('kenku', s))) return false; if (c.land) { land = land || landBy(w, s); if (!c.land.split(' ').some((k) => land.has(k))) return false; } return true; });
  };
  const LOCAL = { thief: 1, poacher: 1, swindler: 1, smuggler: 1, spy: 1, cultist: 1 };
  const locals = (w, s, kind) => { const t = planOf(w, s); if (!LOCAL[kind] || !t || !MA.Life || !MA.Life.culprits) return []; try { return (MA.Life.culprits(t, s, kind) || []).filter((q) => q.person && !q.person.dead); } catch (e) { console.error(e); return []; } };
  const cast = (w, e, d, s) => {
    const pick = (a) => a[Math.floor(rand(w) * a.length)]; e.loot = pick(MA.LOOT); if (d.home) { const all = spots(w, s, d.home), b = pick(all); if (b) { e.home = b.id; e.house = b.name || (d.home === 'tavern' ? 'the tavern' : ''); e.victim = b.owner ? sur(b.owner) : ''; const o = pick(all.filter((q) => q !== b && q.owner && sur(q.owner) !== e.victim)); if (o) e.other = sur(o.owner); } }
    if (!d.who) return; if (d.whoText) { e.who = d.whoText; return; } const own = locals(w, s, d.who).filter((q) => !e.home || q.person.home !== e.home);
    if (own.length) { const q = pick(own), n = q.person.name; e.who = n; if (q.known) e.suspect = `Everyone knows it was ${n}.`; else { e.suspect = 'Nobody knows who did it.'; e.secret = `It was ${n}${q.person.role ? ', ' + low(q.person.role) : ''}, and nobody suspects it.`; } return; }
    const c = pick(EV.suspects(w, d.who, s)); if (!c) return; if (c.id) e.whoId = c.id; /* the pack or person it really was */ if (!LOCAL[d.who]) { e.who = c.name; return; } const [icon, role] = c.job.split('|'), C = MA.Characters, was = C.here; C.here = s; try { const r = U.rng((rand(w) * 1e9) | 0), n = MA.NPCS.make(icon, 0, 0, r, role); e.who = n.name; e.suspect = 'Nobody knows who did it.'; e.secret = `It was ${n.name}, ${low(role)}, who was only passing through.`; } catch (x) { console.error(x); } finally { C.here = was; }
  };
  const armyWord = (k) => ({ barbarians: 'a barbarian', orcs: 'an orc', undead: 'an undead', mercs: 'a mercenary', kingdom: 'a royal', elves: 'an elven', dwarves: 'a dwarven' }[k] || 'an');
  const fill = (w, t, e, s) => String(t || '').replace(/\{(\w+)\}/g, (a, k, i) => (k === 'event' ? e.name : k === 'victim' ? e.victim || 'miller\'s' : k === 'house' ? e.house || 'the tavern' : k === 'other' ? e.other || 'neighbouring' : k === 'who' ? (i && /^(A|An|The) /.test(e.who || '') ? low(e.who) : e.who || 'Something') : k === 'suspect' ? e.suspect || '' : k === 'loot' ? e.loot || 'something precious' : k === 'day' ? 'day ' + W.day(w) : k === 'place' ? (s ? s.name : w.name) : k === 'realm' ? (s && s.owner) || 'the realm' : k === 'ruler' ? (s && rulerAt(w, s) && MA.Leaders.fullName(rulerAt(w, s))) || 'the ruler' : a)).trim();
  const rulerAt = (w, s) => { const L = MA.Leaders; return L ? (s.owner && L.rulerOf(w, s.owner)) || L.seatedAt(w, s).find((l) => !L.gone(l)) || null : null; };
  const mix = (w, a) => { const o = a.slice(); for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(rand(w) * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; };
  const landNear = (w, s, a, b) => { for (let i = 0; i < 80; i++) { const g = rand(w) * 6.283, d = a + (b - a) * rand(w), x = s.x + Math.cos(g) * d, y = s.y + Math.sin(g) * d; if (x < 1 || y < 1 || x > w.W - 1 || y > w.H - 1 || w.elev[Math.floor(y) * w.W + Math.floor(x)] <= 0 || w.terrain[Math.floor(y) * w.W + Math.floor(x)] === T.lake) continue; const r = b < 4 || W.route(w, { x, y }, s, null); if (r === true || (r && !r.sea)) return { x: +x.toFixed(2), y: +y.toFixed(2) }; } return null; };

  // an event at one of the four strengths, with real numbers in it: a copy that can be edited
  const GROW = { grades: [0.42, 1, 2.5, 6], some: [0.5, 1, 2, 4], much: [0.4, 1, 3, 9] }, SHARE = [0.55, 1, 1.45, 1.8];
  EV.scaled = (d, str) => {
    const i = str - 1, r1 = (v) => (v < 10 ? Math.round(v * 10) / 10 : Math.round(v)), out = { fx: copy(d.fx || []), next: copy(d.next || []), days: d.sudden ? HOUR : d.days || 1, r: Math.round((d.r || 40) * [0.78, 1, 1.35, 1.8][i]) };
    for (const x of out.fx) { const D = FX[x.do]; if (!D) continue; for (const k in D.grow || {}) x[k] = r1(x[k] * (D.grow[k] === 'grades' && d.grades ? d.grades : GROW[D.grow[k]])[i]); if (x.goods) for (const k in x.goods) x.goods[k] = Math.round(clamp(x.goods[k] * SHARE[i], -100, 300)); if (x.pct) x.pct = Math.round(clamp(x.pct * SHARE[i], -95, 100)); } return out;
  };
  EV.sayFx = (x, e) => { const D = FX[x.do]; return D ? D.say(x, e) + (D.once ? ', ' + WHEN[x.when || 'end'] : '') + (x.ask ? ' (asks you first)' : '') : ''; };
  EV.sayNext = (w, n) => { const d = EV.def(w, n.ev); return d ? `${n.pct}% chance of ${/s$/.test(d.name) && !/ss$/.test(d.name) ? '' : /^[aeiou]/i.test(d.name) ? 'an ' : 'a '}${low(d.name)}${n.where === 'near' ? ' nearby' : n.where === 'hit' ? ' in every place it touched' : ''}, ${n.max < 1 ? 'at once' : n.min === n.max ? count(n.min, 'day') + ' later' : `${n.min} to ${n.max} days later`}` : ''; };

  // ---------------------------------------------------------------- starting and ending events
  // o: { def, str, days, x, y, at (settlement id), fx, next, r, by, gen, random }
  EV.start = (w, o) => {
    const d = EV.def(w, o.def); if (!d) return null; const S = of(w), str = o.str || 2, k = EV.scaled(d, str), mi = miles(w), h = now(w), sudden = !!d.sudden, days = sudden ? HOUR : o.days || k.days, a = rand(w) * 6.283, speed = d.drift ? Math.min(7 * [0.8, 1, 1.35, 1.8][str - 1], 40 / Math.max(1, days)) / mi : 0;
    const s = byId(w, o.at) || nearest(w, o, 1e9), x = o.x != null ? o.x : s ? s.x : w.W / 2, y = o.y != null ? o.y : s ? s.y : w.H / 2;
    const e = { id: U.uid('ev'), def: o.def, name: EV.nameOf(w, o.def, str), icon: d.icon, look: d.look || 'none', where: d.where || 'place', at: s ? s.id : '', x, y, r: d.where === 'area' ? Math.max(2.5, (o.r || k.r) / mi) : 2.2, str, start: h, end: h + Math.max(1, Math.round(days * 24)), dx: +(Math.cos(a) * speed).toFixed(4), dy: +(Math.sin(a) * speed).toFixed(4), fx: o.fx ? copy(o.fx) : k.fx, next: o.next ? copy(o.next) : k.next, gen: o.gen || 0, seen: {} };
    if (d.near) e.near = d.near; if (o.hand) e.hand = 1; if (sudden) e.sudden = 1; if (e.where === 'realm' && s) e.realm = key(s.owner); if (S.gentle) e.gentle = 1; if (s) e.seen[s.id] = 1; if (d.small) { e.small = 1; if (s) cast(w, e, d, s); } S.active.push(e);
    const say = (d.begins || (sudden ? '' : `{event} begins in {place}.`)); if (say && !sudden) tell(w, e.icon, cap(fill(w, say, e, s)), e); moment(w, e, 'start'); changed(w, e, 'start'); return e;
  };
  EV.stop = (w, id) => { const S = of(w), e = S.active.find((q) => q.id === id); if (e) finish(w, e, true); };
  const nearest = (w, p, max) => { let b = null, bd = max; for (const s of w.settlements) { if (isCave(s)) continue; const d = dist(p, s); if (d < bd) { bd = d; b = s; } } return b; };
  const finish = (w, e, called) => {
    const S = of(w), d = EV.def(w, e.def) || {}; S.active = S.active.filter((q) => q !== e); const hit = Object.keys(e.seen).map((id) => byId(w, id)).filter((s) => s && s.harm && !s.wreck && s.harm.by === e.id && s.harm.v >= 8).sort((a, b) => b.harm.v - a.harm.v), hurts = e.fx.some((x) => x.do === 'damage' && x.per >= 3), s = byId(w, e.at);
    for (const q of hit) EV.fit(w, q); const n = the(e.name), harm = hit.length ? ` ${list(hit.slice(0, 3).map((q) => q.name).concat(hit.length > 3 ? [count(hit.length - 3, 'other place')] : []))} ${hit.length > 1 ? 'are' : 'is'} damaged.` : hurts && !(e.lost || []).length ? ' No settlement was badly damaged.' : ''; if (e.small && hit.length) hit.length = 0;
    tell(w, e.icon, (called ? `${cap(n)} dies down.` : d.ends ? cap(fill(w, d.ends, d.ends.startsWith('{') ? e : Object.assign({}, e, { name: n }), s)) : `${cap(n)} is over after ${count(Math.max(1, Math.round((now(w) - e.start) / 24)), 'day')}.`) + harm, hit[0] || e); if (e.secret) { const q = { x: e.x, y: e.y, hidden: true }; tell(w, e.icon, `${e.name} in ${s ? s.name : w.name}: ${low(e.secret)}`, q); } if (!called) moment(w, e, 'end'); changed(w, e, 'end');
  };
  const places = (w, e) => Object.keys(e.seen).map((id) => byId(w, id)).filter((s) => s && !s.wreck);
  // the start, the end or the loss of a settlement: what happens, and what may follow
  const moment = (w, e, when, lost) => {
    const S = of(w), main = lost || byId(w, e.at) || nearest(w, e, 1e9);
    for (const x of e.fx.slice()) { const D = FX[x.do]; if (!D || !D.once || (x.when || 'end') !== when || !main) continue; const at = lost ? [lost] : D.main && D.main(x) ? [main] : when === 'start' ? w.settlements.filter((s) => EV.exposure(w, e, s) > 0) : places(w, e); for (const s of at) doFx(w, e, s, x); }
    if (e.gen > 12) return; for (const n of e.next) {
      if (n.when !== when || !EV.def(w, n.ev) || rand(w) * 100 >= n.pct) continue; const from = n.where === 'hit' ? places(w, e) : [main], d = EV.def(w, n.ev);
      for (let s of from) { if (n.where === 'near' && s) s = w.settlements.filter((q) => q !== main && EV.fits(w, d, q)).sort((a, b) => dist(a, main) - dist(b, main))[Math.floor(rand(w) * 3)] || null; if (!s || (!EV.fits(w, d, s) && !s.wreck)) continue; S.due.push({ id: U.uid('du'), h: Math.floor(now(w) + 24 * (n.min + (Math.max(n.min, n.max) - n.min) * rand(w))), def: n.ev, str: clamp(e.str + (n.str || 0), 1, 4), at: s.id, by: e.name, gen: e.gen + 1, ask: n.ask ? 1 : 0 }); }
    }
  };
  const doFx = (w, e, s, x) => {
    if (x.ask) { const S = of(w); S.asks.push({ id: U.uid('as'), h: Math.floor(now(w)), text: `${e.name}, ${s.name}: ${low(FX[x.do].say(x, e))}.`, fx: copy(x), e: { name: e.name, def: e.def, x: e.x, y: e.y, r: e.r, home: e.home, victim: e.victim, who: e.who, loot: e.loot }, sid: s.id }); if (S.asks.length > 40) S.asks.shift(); changed(w, s, 'ask'); return; }
    try { FX[x.do].run(w, e, s, x); } catch (err) { console.error(err); }
  };
  EV.answer = (w, id, yes) => { const S = of(w), q = S.asks.find((a) => a.id === id); if (!q) return; S.asks = S.asks.filter((a) => a !== q); if (!yes) return; if (q.due) { begin(w, q.due); return; } const s = byId(w, q.sid); if (s && FX[q.fx.do]) try { FX[q.fx.do].run(w, q.e, s, q.fx); } catch (e) { console.error(e); } if (LK) LK.forget(); };
  const begin = (w, q) => { const d = EV.def(w, q.def), s = byId(w, q.at); if (!d || !s || of(w).active.some((e) => e.def === q.def && e.at === q.at) || !EV.fits(w, d, s)) return; EV.start(w, { def: q.def, str: q.str, at: q.at, by: q.by, gen: q.gen }); };
  const arrivals = (w) => { const S = of(w), h = now(w); for (const q of S.due.filter((x) => x.h <= h)) { S.due = S.due.filter((x) => x !== q); if (q.ask) { const s = byId(w, q.at), d = EV.def(w, q.def); if (s && d) { S.asks.push({ id: U.uid('as'), h: Math.floor(h), text: `${EV.nameOf(w, q.def, q.str)} in ${s.name}, following ${the(q.by)}.`, due: q }); changed(w, s, 'ask'); } } else begin(w, q); } };
  const SMALL = { rare: 1 / 30, some: 1 / 8, often: 1 / 2.5 };
  const pickEvent = (w, pool) => { let sum = 0; for (const [, d] of pool) sum += WEIGHT[d.odds]; let q = rand(w) * sum; for (const p of pool) { q -= WEIGHT[p[1].odds]; if (q <= 0) return p; } return null; };
  // how likely it is that this happens here and not somewhere else: 1 = as likely as anywhere. Other files may wrap it, e.g. for hungry wolves nearby
  EV.likely = (w, k, s) => 1;
  const pickPlace = (w, k, at) => { const odds = at.map((s) => Math.max(0, EV.likely(w, k, s))); let q = rand(w) * odds.reduce((a, v) => a + v, 0); for (let i = 0; i < at.length; i++) { q -= odds[i]; if (q < 0) return at[i]; } return at[at.length - 1]; };
  const little = (w) => {
    const S = of(w); if (S.noSmall || rand(w) > (SMALL[S.often] || SMALL.some)) return; const p = pickEvent(w, EV.keys(w).map((k) => [k, EV.def(w, k)]).filter(([, d]) => d.small && d.odds > 0 && inSeason(w, d))); if (!p) return;
    const at = w.settlements.filter((s) => EV.fits(w, p[1], s) && !S.active.some((e) => e.def === p[0] && e.at === s.id)); if (at.length) { const s = pickPlace(w, p[0], at); EV.start(w, { def: p[0], str: 2, at: s.id }); }
  };
  const CHANCE = { rare: 1 / 240, some: 1 / 80, often: 1 / 20 }, WEIGHT = [0, 1, 3, 7];
  const chance = (w) => {
    const S = of(w); if (S.active.filter((e) => !e.small).length > 3 || rand(w) > (CHANCE[S.often] || CHANCE.some)) return; const live = w.settlements.filter((s) => !isCave(s) && !s.wreck), pool = EV.keys(w).map((k) => [k, EV.def(w, k)]).filter(([, d]) => !d.small && d.odds > 0 && inSeason(w, d)), pick = pickEvent(w, pool); if (!pick) return;
    const [k, d] = pick, at = live.filter((s) => EV.fits(w, d, s)); if (!at.length) return; const s = pickPlace(w, k, at), z = rand(w), str = z < 0.52 ? 1 : z < 0.83 ? 2 : z < 0.96 ? 3 : 4, off = d.where === 'area' ? 0.4 * (d.r || 40) / miles(w) * rand(w) : 0, a = rand(w) * 6.283;
    EV.start(w, { def: k, str, days: d.sudden ? 0 : Math.max(HOUR, d.days * (0.5 + 1.8 * Math.pow(rand(w), 1.5))), x: clamp(s.x + Math.cos(a) * off, 0, w.W), y: clamp(s.y + Math.sin(a) * off, 0, w.H), at: s.id });
  };

  // ---------------------------------------------------------------- every hour
  const step10 = (v) => Math.round(v * 10); // the resources follow in steps, so that the travel network is not rebuilt every hour
  const sig = (s) => (s.harm ? Object.entries(s.harm.y || {}).map(([k, v]) => k + step10(v)).join() + (s.harm.shut ? 1 : 0) : '');
  const hour = (w) => {
    if (!w || (!w.events && !w.settlements.some((s) => s.harm || s.camp))) return; const S = of(w), h = now(w); let fresh = false; const watch = (s, f) => { const q = sig(s); f(); if (sig(s) !== q) fresh = true; };
    arrivals(w);
    for (const e of S.active.slice()) {
      e.x = clamp(e.x + e.dx * HOUR, 0, w.W); e.y = clamp(e.y + e.dy * HOUR, 0, w.H); const dmg = e.fx.filter((x) => x.do === 'damage').reduce((a, x) => a + x.per, 0), end = e.fx.find((x) => x.do === 'wreck'), goods = e.fx.filter((x) => x.do === 'yield'), shut = e.fx.some((x) => x.do === 'shut');
      for (const s of w.settlements.slice()) {
        const v = EV.exposure(w, e, s); if (!v) continue; e.seen[s.id] = 1; if (!dmg && !goods.length && !shut) continue; const m = s.harm || (s.harm = { v: 0, y: {}, n: 0 }); if (m.by !== e.id && dmg) m.n++; m.by = e.id; m.name = e.name; m.h = h;
        watch(s, () => { if (shut) m.shut = 1; for (const x of goods) for (const k in x.goods) { const to = clamp(x.goods[k] / 100 * Math.min(1, v), -1, 3), was = m.y[k] || 0; if (!to || (to < 0 ? was <= to : was >= to)) continue; const by = e.sudden ? to : to / 96; m.y[k] = to < 0 ? Math.max(to, was + by) : Math.min(to, was + by); } }); // four days until it is felt in full
        const most = end && !e.gentle ? 1e9 : 90; if (dmg && m.v < most) m.v = Math.min(most, m.v + dmg * (e.sudden ? 1 : HOUR) * v * (STURDY[s.type] || 1)); if (m.v >= 100) { (e.lost = e.lost || []).push(s.id); EV.wreckIt(w, s, e, end.how); moment(w, e, 'lost', s); fresh = true; }
      }
      if (dmg && h % 24 === 0) for (const id in e.seen) { const s = byId(w, id); if (s && s.harm && s.harm.h === h && !s.wreck) EV.fit(w, s); }
      if (h >= e.end) finish(w, e);
    }
    for (const s of w.settlements) { const m = s.harm; if (!m || m.h === h) continue; watch(s, () => { delete m.shut; m.v = Math.max(0, m.v - 1.1 * HOUR); let left = m.v > 0; for (const k in m.y) { const v = m.y[k], d = HOUR / 45; if (Math.abs(v) <= d) delete m.y[k]; else { m.y[k] = v - Math.sign(v) * d; left = true; } } if (!left) { delete s.harm; EV.fit(w, s); changed(w, s, 'healed'); } }); if (s.harm && s.harm.v && h % 96 === 0) EV.fit(w, s); }
    if (h % 24 === 0) { for (const s of w.settlements.slice()) if (s.camp) grow(w, s); if (S.auto) { chance(w); little(w); } refill(w); for (const s of w.settlements) { const t = planOf(w, s); if (t && t.objects.some((b) => (b.burnt && b.burnt <= h) || (b.bare && b.bare <= h))) EV.fit(w, s); } }
    for (const p of S.parties.slice()) travel(w, p);
    if (fresh && LK) LK.forget();
  };
  EV.fit = (w, s) => { const t = planOf(w, s); if (t && EV.Town) { EV.Town.fit(w, s, EV.own(w, s)); changed(w, s, 'plan'); } };
  W.listeners.push((type, w) => { if (type === 'hour') try { hour(w); } catch (e) { console.error(e); } });

  // what the land yields follows the events, and with it what a place can trade
  EV.yieldOf = (s, k) => (s.wreck ? -1 : s.harm && s.harm.y && s.harm.y[k] ? step10(s.harm.y[k]) / 10 : 0);
  if (LK) wrap(LK, 'landOf', function (base, w, s) { const out = base.call(this, w, s); if (s.wreck || s.harm) for (const k in out) out[k] = Math.round(out[k] * Math.max(0, 1 + EV.yieldOf(s, k))); return out; });
  if (SF) wrap(SF, 'travellers', function (base, s) { return base.call(this, s) && !(s && s.harm && s.harm.shut); });

  // ---------------------------------------------------------------- people who go
  const kinGroups = (folk, people) => { // people who belong together: couples, parents and children
    const left = new Set(people), out = []; while (left.size) { const g = [], todo = [left.values().next().value]; left.delete(todo[0]); while (todo.length) { const p = todo.pop(); g.push(p); for (const [q] of F.kinOf(folk, p)) if (left.has(q)) { left.delete(q); todo.push(q); } } out.push(g); } return out;
  };
  const sur = (n) => String(n || '').trim().split(/\s+/).pop();
  const nameFam = (g) => { const c = {}; for (const p of g) { const n = sur(p.name); c[n] = (c[n] || 0) + 1; } return Object.keys(c).sort((a, b) => c[b] - c[a])[0] || 'Nameless'; };
  const families = (t, s) => { F.settle(t, s); return kinGroups(t.folk, SF.leavers(t, s).filter((x) => x.p).map((x) => x.p)); };
  // some people leave their homes and rooms. A house passes to whoever still lives in it, or stands empty
  const takeOut = (t, people, f) => {
    const gone = new Set(people), names = new Set(people.map((p) => p.name)), who = t.folk.who; for (const { p, o, fl } of F.present(t)) if (gone.has(p) && o) fl.objects.splice(fl.objects.indexOf(o), 1); const homes = new Set(people.flatMap((p) => [p.home, p.work])); for (const p of people) f(p);
    const rest = Object.values(who).filter((p) => !gone.has(p) && !p.dead); for (const b of t.objects) { if (b.kind !== 'building' || !homes.has(b.id) || !names.has(b.owner)) continue; const was = b.owner, heir = rest.find((p) => p.home === b.id && p.age !== 'child') || rest.find((p) => p.work === b.id && p.age !== 'child'); if (heir) { for (const k of ['npcs', 'description', 'services', 'quests', 'name']) if (b[k]) b[k] = b[k].split(was).join(heir.name); b.owner = heir.name; } else { b.owner = ''; b.vacant = 1; b.npcs = ''; b.description = 'It stands empty. ' + was + ' is gone.'; } }
  };
  const pack = (w, s, t, groups) => { const people = groups.flat(); if (MA.Kin && MA.Kin.leave) MA.Kin.leave(t, people); const out = groups.map((g) => ({ name: nameFam(g), people: U.deepClone(g) })); takeOut(t, people, (p) => { delete t.folk.who[p.id]; }); return out; };

  // ---------------------------------------------------------------- the end of a settlement
  // everyone who can leave comes out of the plan, as families. The people the user added or changed, and leaders, stay
  const emptyOut = (w, s, t) => {
    if (!SF || !F) return []; F.settle(t, s); const go = SF.leavers(t, s).filter((x) => x.p).map((x) => x.p), fams = kinGroups(t.folk, go).map((g) => ({ name: nameFam(g), people: g })), ids = new Set(go.map((p) => p.id));
    if (MA.Kin && MA.Kin.leave) MA.Kin.leave(t, go); const packed = fams.map((f) => ({ name: f.name, people: U.deepClone(f.people) })); SF.moveOut(t, s); for (const id of ids) delete t.folk.who[id];
    t.away = { folk: { n: t.folk.n, who: {}, done: {} }, owners: {}, rooms: [] }; return packed; // the others are not coming back: whoever rebuilds this place brings new people
  };
  EV.wreckIt = (w, s, e, as) => {
    if (s.wreck || isCave(s)) return; const q = EV.water(w, s), how = as && as !== 'auto' ? as : q.d < 1.9 ? 'flooded' : 'destroyed', camp = s.camp; let t = planOf(w, s) ? EV.own(w, s) : null, fams = []; const lived = !SF || SF.habitable(s);
    if (lived && !(camp && !t)) { t = plan(w, s); fams = emptyOut(w, s, t); }
    for (const c of s.newcomers || []) fams.push(...c.fams); delete s.newcomers; if (camp) delete s.camp;
    s.wreck = { how, was: { type: s.type, habitable: s.habitable, garrison: s.garrison }, by: e.name, h: now(w) }; s.type = how; s.habitable = false; delete s.garrison; delete s.harm; if (camp && s.wreck.was.type === 'wild_camp') s.wreck.was.type = 'hamlet';
    if (t && EV.Town) EV.Town.fit(w, s, t); const n = fams.reduce((a, f) => a + f.people.length, 0), stay = MA.Leaders ? MA.Leaders.seatedAt(w, s).filter((l) => !l.fate && !l.hidden).length : 0;
    tell(w, how === 'flooded' ? 'big-wave' : 'broken-wall', `${s.name} is ${how} by ${the(e.name)}.${fams.length ? ` ${count(fams.length, 'family', 'families')} (${n} people) ${fams.length > 1 ? 'flee' : 'flees'}.` : ''}${stay ? ` Its ${stay > 1 ? 'leaders are' : 'leader is'} still there.` : ''}`, s, true);
    sendOut(w, s, fams, the(e.name)); changed(w, s, 'wreck');
  };

  // ---------------------------------------------------------------- families on the road
  const taken = (w, id) => EV.read(w).parties.filter((p) => p.to === id).reduce((a, p) => a + p.fams.length, 0);
  const welcome = (w, s, from, f) => s !== from && !s.wreck && !isCave(s) && (!SF || (SF.habitable(s) && SF.travellers(s))) && !(s.harm && s.harm.v > 60) && !(from.owner && s.owner && W.relation(w, W.keyOf(from.owner), W.keyOf(s.owner)) === 'war') && !(LR && f.people.some((p) => p.species && p.species !== 'none' && LR.barred(LR.keyOf(p.species, p.subrace), s)));
  const PACE = 1.5; // families take half as long again as soldiers
  const wayTo = (w, a, b) => { const r = W.route(w, { x: a.x, y: a.y }, { x: b.x, y: b.y }, null); if (!r || !r.pts || r.pts.length < 2) return null; const at = [0]; for (const s of r.seg) at.push(at[at.length - 1] + s.days * (s.sea ? 1 : PACE)); while (at.length < r.pts.length) at.push(at[at.length - 1] + 0.01); return { pts: r.pts.map((p) => [+p[0].toFixed(2), +p[1].toFixed(2)]), at: at.slice(0, r.pts.length).map((v) => +v.toFixed(3)), days: Math.max(0.1, at[r.pts.length - 1]) }; };
  // each family picks its own way: most go to places nearby, some would rather start again in the wild
  const sendOut = (w, s, fams, by, to) => { // to: 'near' = nobody goes into the wild, 'wild' = everybody does
    if (!fams.length) return; const here = w.settlements.filter((q) => q !== s && dist(q, s) < 60).sort((a, b) => dist(a, s) - dist(b, s)).slice(0, 7), way = new Map(); const route = (q) => { if (!way.has(q.id)) way.set(q.id, wayTo(w, s, q)); return way.get(q.id); }; const groups = new Map(), wild = [];
    fams.forEach((f, i) => {
      const can = here.filter((q) => welcome(w, q, s, f) && route(q) && route(q).days < 40), stay = !can.length || to === 'wild' || (to === 'near' ? false : rand(w) < 0.2) || (to !== 'near' && (fams.length > 3 && i === fams.length - 1 && !wild.length)); if (stay) { wild.push(f); return; }
      const val = can.map((q) => Math.pow(1 + W.townStats(q).size, 0.7) / Math.pow(1 + route(q).days, 1.2) / (1 + (taken(w, q.id) + (groups.get(q.id) || []).length) * 0.15)), sum = val.reduce((a, v) => a + v, 0); let k = rand(w) * sum, j = 0; while (j < can.length - 1 && (k -= val[j]) > 0) j++; const id = can[j].id; (groups.get(id) || groups.set(id, []).get(id)).push(f);
    });
    for (const [id, g] of groups) leave(w, s, g, by, byId(w, id), route(byId(w, id)));
    for (let i = 0; i < wild.length; i += 4) { const g = wild.slice(i, i + 4), spot = EV.wildSpot(w, s), r = spot && wayTo(w, s, spot); if (r) leave(w, s, g, by, null, r); else { const q = here.find((x) => welcome(w, x, s, g[0]) && route(x)); if (q) leave(w, s, g, by, q, route(q)); else tell(w, 'hiking', `The ${famNames(g)} ${g.length > 1 ? 'families leave' : 'family leaves'} ${s.name} for lands beyond the map.`, s); } }
  };
  const famNames = EV.famNames = (g) => { const n = [...new Set(g.map((f) => f.name))]; return n.length > 3 ? n.slice(0, 2).join(', ') + ` and ${n.length - 2} other` : list(n); };
  const leave = (w, s, fams, by, to, r) => { of(w).parties.push({ id: U.uid('pt'), from: s.name, home: s.id, by, to: to ? to.id : '', x: s.x, y: s.y, pts: r.pts, at: r.at, days: r.days, gone: 0, fams }); };
  const travel = (w, p) => {
    p.gone = Math.min(p.days, p.gone + HOUR); let i = 1; while (i < p.at.length - 1 && p.at[i] < p.gone) i++; const a = p.at[i - 1], k = clamp((p.gone - a) / Math.max(1e-6, p.at[i] - a), 0, 1), A = p.pts[i - 1], B = p.pts[i]; p.x = A[0] + (B[0] - A[0]) * k; p.y = A[1] + (B[1] - A[1]) * k; if (p.gone < p.days) return;
    const S = of(w), out = () => { S.parties = S.parties.filter((q) => q !== p); }; if (!p.to) { out(); found(w, p); return; } const s = byId(w, p.to);
    if (!s || s.wreck || (SF && !SF.habitable(s))) { // nobody can live there any more: they go on
      const here = { x: p.x, y: p.y, id: '', owner: '' }, next = w.settlements.filter((q) => q.id !== p.to && q.id !== p.home && welcome(w, q, here, p.fams[0])).sort((x, y) => dist(x, p) - dist(y, p)).slice(0, 4).map((q) => [q, wayTo(w, p, q)]).find((q) => q[1]); if (next) { Object.assign(p, next[1], { to: next[0].id, gone: 0 }); return; }
      const spot = EV.wildSpot(w, p), r = spot && wayTo(w, p, spot); if (r) Object.assign(p, r, { to: '', gone: 0 }); else out(); return;
    }
    out(); settleIn(w, s, { from: p.from, by: p.by, h: now(w), fams: p.fams });
    tell(w, 'family-house', `The ${famNames(p.fams)} ${p.fams.length > 1 ? 'families' : 'family'} from ${p.from} ${p.fams.length > 1 ? 'reach' : 'reaches'} ${s.name} and ${p.fams.length > 1 ? 'settle' : 'settles'} there.`, s); changed(w, s, 'arrive');
  };

  // ---------------------------------------------------------------- a new home in the wild
  const LAND = { grass: 1, plains: 1, valley: 1.2, farmland: 0.9, forest: 0.9, hills: 0.5, ancient: 0.5, beach: 0.3, marsh: 0.1, tundra: 0.15 };
  // a spot some way off, beside a river if there is one, close to woods, and not on anybody's doorstep
  EV.wildSpot = (w, from) => {
    const rivers = w.lines.filter((l) => l.kind === 'river' && l.points.length > 1).map((l) => (MA.Water && MA.Water.riverPath ? MA.Water.riverPath(l) : l.points)).filter((P) => P.some((p) => Math.hypot(p[0] - from.x, p[1] - from.y) < 26)), others = w.settlements.concat(EV.read(w).parties.filter((p) => !p.to).map((p) => ({ x: p.pts[p.pts.length - 1][0], y: p.pts[p.pts.length - 1][1] }))); let best = null, top = 0;
    const cell = (x, y) => (x < 2 || y < 2 || x >= w.W - 2 || y >= w.H - 2 ? -1 : Math.floor(y) * w.W + Math.floor(x)), key = (i) => MA.TERRAIN[w.terrain[i]].key;
    for (let k = 0; k < 420; k++) {
      const a = rand(w) * 6.283, d = 5 + rand(w) * 17, x = from.x + Math.cos(a) * d, y = from.y + Math.sin(a) * d, i = cell(x, y); if (i < 0 || w.elev[i] <= 0) continue; let v = LAND[key(i)]; if (!v) continue; let n = 99; for (const s of others) n = Math.min(n, Math.hypot(s.x - x, s.y - y)); if (n < 4.5) continue; v *= Math.min(1, n / 9);
      let wood = 0, wet = 0; for (let q = 0; q < 12; q++) { const b = q / 12 * 6.283, j = cell(x + Math.cos(b) * 2.5, y + Math.sin(b) * 2.5); if (j < 0) { wet++; continue; } if (w.elev[j] <= 0 || w.terrain[j] === T.lake) wet++; else if (/forest|ancient/.test(key(j))) wood++; } if (wet > 4) continue; v *= 1 + Math.min(4, wood) * 0.12;
      let rd = 99; for (const P of rivers) rd = Math.min(rd, G.distToPolyline(x, y, P)); if (rd < 0.9) continue; if (rd < 1.8) v *= 3; else if (wet && rd > 3) v *= 1.3; v *= 1 - d / 60; if (v > top) { top = v; best = { x: +x.toFixed(2), y: +y.toFixed(2) }; }
    }
    return best;
  };
  const found = (w, p, join) => {
    const fam = p.fams.slice().sort((a, b) => b.people.length - a.people.length)[0], name = fam.name + (fam.name.endsWith('s') ? "' Camp" : "'s Camp"), q = { x: p.x, y: p.y }, s = { id: U.uid('stl'), name, type: 'wild_camp', x: p.x, y: p.y, townId: null, notes: '', hidden: false, camp: { h: now(w), step: 0, fams: p.fams.length, name, from: p.from }, newcomers: [{ from: p.from, by: p.by, h: now(w), fams: p.fams }] }; if (join) s.camp.join = join;
    const near = EV.water(w, q); s.camp.water = near.river < 2 ? 'river' : near.sea < 2 ? 'shore' : ''; if (MA.Chronicle) s.founded = MA.Chronicle.of(w).start + Math.floor(now(w) / 8640); w.settlements.push(s);
    tell(w, 'campfire', `The ${famNames(p.fams)} ${p.fams.length > 1 ? 'families' : 'family'} from ${p.from} ${p.fams.length > 1 ? 'light' : 'lights'} a campfire ${s.camp.water === 'river' ? 'beside a river' : s.camp.water ? 'by the water' : 'in the wild'} and ${p.fams.length > 1 ? 'decide' : 'decides'} to stay.`, s); changed(w, s, 'found'); return s;
  };
  const settleIn = (w, s, q) => { if (s.camp) s.camp.fams += q.fams.length; (s.newcomers = s.newcomers || []).push(q); EV.fit(w, s); };
  // families nobody has met yet
  // small: a couple with no more than two children. near: peoples who are there already, whose enemies stay away
  const strangers = (w, at, n, small, near) => {
    const r = U.rng((rand(w) * 1e9) | 0), C = MA.Characters, fams = []; for (let i = 0; i < n; i++) {
      const people = LR.pickPeople(r, at, near), folk = { n: 0, who: {}, done: {} }, name = F.newName(folk, r, people, 0), last = sur(name), add = (nm, age, type, role) => { const p = { id: 'p' + (++folk.n), name: nm, type, role, home: '', work: '', at: '', age }; C.setPeople(p, people, r); folk.who[p.id] = p; return p; }; const JOBS = [['farmer', 'Farmer'], ['meeple', 'Townsperson'], ['farmer', 'Shepherd'], ['meeple', 'Townsperson']];
      const a = add(name, 'adult', ...r.pick(JOBS)), b = add(F.newName(folk, r, people, 1, last), 'adult', ...r.pick(JOBS)); a.spouse = b.id; b.spouse = a.id; for (let k = small ? r.int(0, 2) : r.int(1, 3); k > 0; k--) add(F.newName(folk, r, people, r.int(0, 1), last), 'child', 'baby-face', 'Curious child').parents = [a.id, b.id]; fams.push({ name: last, people: Object.values(folk.who) });
    } return fams;
  };
  // the user can also light the first campfire. It starts with one small family, and others join them one at a time
  EV.pioneers = (w, x, y) => found(w, { x, y, from: 'far away', by: '', fams: strangers(w, { x, y, type: 'wild_camp', id: 'new' }, 1, true) }, [21, 38, 66]);
  // the steps from a campfire to a town: [day, what, words for the log]. events-town.js builds them in the plan
  EV.STAGES = [['camp', 'Camp'], ['shelter', 'Shelters'], ['tools', 'Tools and rafts'], ['cabins', 'First cabins'], ['hamlet', 'Hamlet'], ['village', 'Village'], ['town', 'Town']];
  const wet = (s, a, b) => (s.camp && s.camp.water ? a : b), B = (day, what, text, stage) => ({ day, what, text, stage });
  EV.STEPS = [
    B(0, 'fire', 'A campfire', 'camp'), B(1, 'tents', 'A tent for every family'), B(3, 'wood', 'Firewood and the first felled trees'), B(5, 'stores', 'A dry place for the stores', 'shelter'), B(8, 'racks', 'Racks for drying fish and hides'),
    B(12, 'bench', 'A workbench: axes, hammers and nets', 'tools'), B(16, 'raft', (s) => wet(s, 'The first raft', 'A handcart')), B(20, 'jetty', (s) => wet(s, 'A small jetty', 'A lookout post')), B(25, 'raft', (s) => wet(s, 'A second raft', 'A second cart')),
    B(32, 'cabin', 'The first cabin', 'cabins'), B(40, 'patch', 'A vegetable patch'), B(48, 'cabins', 'A cabin for every family'), B(60, 'well', 'A well'), B(75, 'pen', 'A pen for livestock'),
    B(90, 'farm', 'The first field', 'hamlet'), B(100, 'trail', 'A trail to the nearest settlement'), B(115, 'home', 'New settlers'), B(135, 'shrine', 'A shrine'), B(155, 'home', 'More settlers'), B(175, 'home', 'More settlers'), B(200, 'store', 'A general store'), B(225, 'home', 'More settlers'), B(250, 'farm', 'A second field'),
    B(280, 'tavern', 'A tavern', 'village'), B(310, 'home', 'More settlers'), B(340, 'smith', 'A blacksmith'), B(365, 'home', 'More settlers'), B(395, 'home', 'More settlers'), B(425, 'mill', 'A windmill'), B(455, 'home', 'More settlers'), B(490, 'stables', 'Stables'), B(525, 'home', 'More settlers'), B(560, 'home', 'More settlers'), B(600, 'bakery', 'A bakery'), B(640, 'home', 'More settlers'), B(680, 'fence', 'A palisade'),
    B(720, 'market', 'A market', 'town'), B(760, 'house', 'New houses'), B(800, 'temple', 'A temple'), B(840, 'house', 'New houses'), B(880, 'inn', 'An inn'), B(920, 'house', 'New houses'), B(960, 'post', 'A trading post'), B(1000, 'house', 'New houses'), B(1040, 'tower', 'A guard tower'), B(1080, 'house', 'New houses'),
  ];
  { let g = 'camp'; for (const q of EV.STEPS) g = q.stage = q.stage || g; }
  EV.stepText = (s, q) => (typeof q.text === 'function' ? q.text(s) : q.text);
  EV.stageOf = (s) => (s.camp ? EV.STEPS[clamp(s.camp.step, 1, EV.STEPS.length) - 1].stage : ''); EV.stageName = (s) => EV.STAGES.find((q) => q[0] === EV.stageOf(s))[1];
  EV.campDone = (s) => !s.camp || s.camp.step >= EV.STEPS.length; EV.campAge = (w, s) => Math.floor((now(w) - s.camp.h) / 24);
  // everybody who lives there, also those who still wait for a home
  const crowd = (w, s) => { const t = planOf(w, s); return (s.newcomers || []).flatMap((q) => q.fams.flatMap((f) => f.people)).concat(t && t.folk ? Object.values(t.folk.who).filter((p) => !p.dead) : []); };
  const joiners = (w, s, age) => {
    const c = s.camp; while (c.join && c.join.length && c.join[0] <= age) {
      c.join.shift(); const here = [...new Set(crowd(w, s).map((p) => F.peopleOf(p)))], fams = strangers(w, s, 1, true, here); settleIn(w, s, { from: 'far away', by: '', h: now(w), fams }); tell(w, 'family-house', `The ${famNames(fams)} family joins ${s.name}.`, s);
    } if (c.join && !c.join.length) delete c.join;
  };
  const grow = (w, s, any) => {
    const c = s.camp; if (EV.campDone(s) || (SF && !SF.habitable(s))) return; if (!any && s.harm && s.harm.h === now(w)) { c.h += 24; return; } // bad weather: nothing gets built
    if (!any && !crowd(w, s).length && !(MA.Leaders && MA.Leaders.seatedAt(w, s).length)) { c.h += 24; return; } // nobody is left to build anything
    joiners(w, s, EV.campAge(w, s));
    const age = EV.campAge(w, s), was = c.step ? EV.stageOf(s) : ''; let news = 0; while (c.step < EV.STEPS.length && EV.STEPS[c.step].day <= age) { const q = EV.STEPS[c.step++]; news++; if (/^(home|house)$/.test(q.what)) c.fams += q.what === 'house' ? 2 : 1; if (q.what === 'trail') trail(w, s); } if (!news) return;
    const g = EV.stageOf(s); if (g !== was) {
      const type = { hamlet: 'hamlet', village: 'village', town: 'town' }[g], last = EV.STEPS[c.step - 1]; if (type) { s.type = s.type === 'wild_camp' || ['hamlet', 'village'].includes(s.type) ? type : s.type; const old = s.name; if (g === 'hamlet' && s.name === c.name) { s.name = freshName(w); tell(w, 'flying-flag', `${old} has become a hamlet. Its people call it ${s.name}.`, s, true); } else tell(w, 'flying-flag', `${s.name} has grown into a ${g}.`, s, true); if (g !== 'hamlet') road(w, s, g); }
      else if (was) tell(w, 'hammer-nails', `${s.name}: ${EV.stepText(s, last).charAt(0).toLowerCase() + EV.stepText(s, last).slice(1)}.`, s);
    }
    EV.fit(w, s); changed(w, s, 'grow');
  };
  // jump ahead: as if the camp were as old as the given number of days
  EV.growTo = (w, s, day) => { if (!s.camp) return; const n = now(w) - day * 24; if (n < s.camp.h) s.camp.h = n; grow(w, s, true); };
  const freshName = (w) => { const used = new Set(w.settlements.map((s) => s.name)); let n = ''; for (let i = 0; i < 20; i++) { n = MA.names.place(U.rng((rand(w) * 1e9) | 0)); if (!used.has(n)) break; } return n; };
  const trail = (w, s) => { if (!LK || !LK.create) return; const to = w.settlements.filter((q) => q !== s && !q.wreck && !isCave(q)).sort((a, b) => dist(a, s) - dist(b, s)).slice(0, 4).map((q) => [q, W.route(w, s, q, null)]).find(([, r]) => r && !r.sea); if (!to) return; try { const ln = LK.create(w, s, to[0], LK.TYPES.path ? 'path' : 'track'); if (ln) s.camp.road = ln.id; } catch (e) { console.error(e); } };
  const road = (w, s, g) => { const ln = s.camp.road && w.lines.find((l) => l.id === s.camp.road); if (ln && LK.setType && !LK.isManual(ln)) try { LK.setType(w, ln, g === 'town' ? 'gravel' : 'dirt'); } catch (e) { console.error(e); } };

  // ---------------------------------------------------------------- putting things right
  EV.repair = (w, s) => { delete s.harm; EV.fit(w, s); if (LK) LK.forget(); changed(w, s, 'healed'); };
  // the water goes down, the roofs go back on and new people move in
  EV.rebuild = (w, s) => {
    const k = s.wreck; if (!k) return; const t = EV.own(w, s); delete s.wreck; s.type = k.was.type; if (k.was.habitable == null) delete s.habitable; else s.habitable = k.was.habitable; if (k.was.garrison != null) s.garrison = k.was.garrison; if (t && EV.Town) { EV.Town.fit(w, s, t); if (SF && SF.habitable(s)) SF.moveIn(t, s); }
    tell(w, 'hammer-nails', `${s.name} is rebuilt, and people move in again.`, s, true); if (LK) LK.forget(); changed(w, s, 'healed');
  };

  // ---------------------------------------------------------------- undo, and maps that change size
  const P = MA.WorldEditor.prototype;
  wrap(P, 'snap', function (base) { const s = base.call(this), w = this.world; s.vec = s.vec.slice(0, -1) + ',"events":' + JSON.stringify(w.events || null) + '}'; s.towns = Object.assign({}, w.towns); for (const id in w.towns) kept.add(w.towns[id]); return s; });
  wrap(P, 'restore', function (base, s) {
    const w = this.world, v = JSON.parse(s.vec); if ('events' in v) { if (v.events) { w.events = v.events; w.events.seed = (Math.random() * 1e6) | 0; } else delete w.events; } // new luck: an undone storm does not have to come back
    if (s.towns) for (const id of swapped) if (s.towns[id] && w.towns[id]) w.towns[id] = s.towns[id]; if (LK) LK.forget(); return base.call(this, s);
  });
  wrap(P, 'resize', function (base, nW, nH) { const w = this.world, dx = Math.floor((nW - w.W) / 2), dy = Math.floor((nH - w.H) / 2), r = base.call(this, nW, nH), e = w.events; if (e) for (const o of [].concat(e.active || [], e.parties || [], e.past || [])) { if (o.x != null) { o.x += dx; o.y += dy; } if (o.pts) o.pts = o.pts.map((p) => [p[0] + dx, p[1] + dy]); } return r; });
})(window.MA);
