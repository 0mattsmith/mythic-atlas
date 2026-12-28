/* D&D Map Builder - a day in somebody's life: what they do, hour by hour, and where.

   MA.Life.day(t, s, n, day) = [{ a, b, what, at, kind }]   a, b: hours from midnight, covering the whole day without gaps
                                                            at: building id, '' = nowhere to be seen (out of town)
                                                            kind: 'sleep' | 'home' | 'meal' | 'work' | 'task' | 'free' | 'lesson' | 'own'
   The clock is the world's own, world.war.hours (war-sim.js). A day is worked out from the person and the date, so it is
   the same every time it is looked at, and nothing about it is saved except the tasks the user adds (life.tasks).
   Every seventh day is a day of rest. */
'use strict';
(function (MA) {
  const U = MA.util, Y = MA.Life, K = MA.Kin, F = MA.Folk, R = MA.NPCRules, LR = MA.LoreRules, L = MA.Leaders;
  const buildings = (t) => t.objects.filter((o) => o.kind === 'building');

  // ---------------------------------------------------------------- the town, looked up quickly
  // Made again whenever the plan or its people may have changed (Y.forget)
  let towns = new Map(); Y.version = 0;
  Y.forget = () => { towns = new Map(); Y.version++; };
  Y.town = (t, s) => {
    let x = towns.get(t.id); if (x && x.t === t) return x; Y.settle(t); const w = MA.app.world, list = buildings(t).filter((b) => !b.hidden && b.style !== 'ruined' && b.type !== 'ancient_ruins'), by = {}, at = new Map(buildings(t).map((b) => [b.id, b])); for (const b of list) (by[b.type] = by[b.type] || []).push(b);
    x = { t, s, by, at, days: new Map(), people: [], G: K.graph(w) }; towns.set(t.id, x); const lives = !MA.SettlementFolk || MA.SettlementFolk.habitable(s);
    const gone = MA.Travel ? MA.Travel.awayKeys(w) : null; // on a journey to another map
    for (const n of x.G.nodes.values()) { if (n.s !== s || n.away || n.road || n.rec.dead || (gone && gone.has(n.key))) continue; if (n.leader ? n.rec.home && !L.gone(n.rec) && !n.rec.fate && !n.rec.army && at.has(n.rec.home) : lives && at.has(n.rec.at)) x.people.push(n); }
    x.byKey = new Map(x.people.map((n) => [n.key, n])); x.crowd = guests(x); return x;
  };
  const peopleOf = (n) => (n.leader ? (n.rec.species && n.rec.species !== 'none' ? LR.keyOf(n.rec.species, n.rec.subrace) : 'human') : F.peopleOf(n.rec));
  // Peoples with a feud keep to different taverns, shops and temples: who comes first is welcome, their enemies go elsewhere
  const guests = (x) => { const count = {}; for (const n of x.people) { const k = peopleOf(n); count[k] = (count[k] || 0) + 1; } const order = Object.keys(count).sort((a, b) => count[b] - count[a]), out = new Map(); return (b) => { if (out.has(b.id)) return out.get(b.id); const own = x.people.filter((n) => n.rec.runs === b.id).map(peopleOf), ok = new Set(own); for (const k of order) if (![...ok].some((q) => LR.tie(q, k, x.s) === 'feud')) ok.add(k); out.set(b.id, ok); return ok; }; };
  const homeOf = (n) => n.rec.home || '', workOf = (n) => (n.leader ? n.rec.home : n.rec.work) || '';
  const HOUSES = ['cottage', 'wooden_house', 'stone_house', 'mansion', 'noble_estate'];
  const GROWN = ['tavern', 'barracks', 'fortress', 'guard_tower']; // no place for a child who does not live there
  // may this person walk in there, as far as the NPC manager, the building's own list and the lore go?
  const welcome = (x, n, b) => {
    if (b.id === homeOf(n) || b.id === workOf(n)) return true; const place = R.placeOf(b.type); if (Y.isChild(n) && GROWN.includes(b.type)) return false;
    if (!n.leader && place && place !== 'home' && !R.allowed(place, n.rec.type, n.rec.role, b)) return false; if (R.peopleOut(peopleOf(n), b)) return false; return !place || x.crowd(b).has(peopleOf(n));
  };
  // a building of one of these types that suits them: one of the three nearest to home, a different one from day to day
  const find = (x, n, types, r) => { const from = x.at.get(homeOf(n)) || x.at.get(workOf(n)); for (const type of types) { if (type === 'home') return homeOf(n); const ls = (x.by[type] || []).filter((b) => (HOUSES.includes(type) ? b.id !== homeOf(n) && !R.turnsAway(peopleOf(n), n.rec.type, n.rec.role, b) : welcome(x, n, b))); if (!ls.length) continue; if (from && ls.length > 1) ls.sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y)); return ls[Math.floor(r() * Math.min(3, ls.length))].id; } return null; };

  // ---------------------------------------------------------------- the shape of a day
  // up, first thing at work, midday meal, end of work, bed. NIGHT: hours past midnight count on from 24
  const SHIFT = { usual: [6, 7.5, 12, 17.5, 22], early: [3.5, 4.5, 11, 13.5, 20.5], field: [5, 6, 12, 18, 21.5], late: [8.5, 10, 15, 23.5, 25], guard: [5, 6, 12, 18, 22], night: [15, 18, 0, 30, 31], noble: [8, 9.5, 13, 17, 23], ruler: [6.5, 8, 12.5, 18, 23] };
  const shiftOf = (n, trade, r0) => (n.rec.role === 'Night watchman' ? 'night' : trade === 'guard' ? (!n.rec.runs && r0 < 0.34 ? 'night' : 'guard') : { bake: 'early', bar: 'late', song: 'late', shady: 'late', farm: 'field', noble: 'noble', ruler: 'ruler' }[trade] || 'usual');
  const OPEN = ['bar', 'guard', 'stable', 'heal', 'ruler', 'arms'], REST_WORK = ['priest', 'song']; // these work on a day of rest too
  const isRest = Y.isRest = (day) => day % 7 === 6; // day 0 is the first
  const round = (h) => Math.round(h * 4) / 4;

  const childDay = (x, n, life, r, rest) => {
    const home = homeOf(n), out = [], add = (b, what, at, kind) => out.push([b, what, at, kind]); const school = find(x, n, ['temple', 'magic_academy', 'shrine'], r), work = (x.G.parents.get(n.key) || []).map(workOf).find((id) => id && x.at.has(id) && id !== home && !GROWN.includes(x.at.get(id).type)), play = () => find(x, n, r() < 0.4 ? ['town_square', 'market', 'well', 'home'] : r() < 0.5 ? ['well', 'farm', 'market', 'home'] : r() < 0.6 ? ['farm', 'bridge', 'home'] : ['home'], r) || home;
    add(7 + r() * 0.5, 'Asleep', home, 'sleep'); add(8, 'Breakfast', home, 'meal'); add(9, r.pick(['Feed the hens', 'Fetch water and firewood', 'Look for a missing shoe', 'Help with the washing-up']), home, 'task');
    if (rest) add(12, 'Temple with the family', find(x, n, ['temple', 'shrine', 'home'], r) || home, 'free'); else if (school) add(12, r.pick(['Lessons: letters and sums', 'Lessons: old kings and battles', 'Lessons: songs and scripture']), school, 'lesson'); else add(12, 'Help out', work || home, 'task');
    add(13, 'Midday meal', home, 'meal'); add(15.5, r.pick(['Play tag', 'Play knights and dragons', 'Hide and seek', 'Race hoops down the street', 'Hunt for treasure']), play(), 'free'); if (!rest && work && r() < 0.5) add(17, 'Help a parent at work', work, 'task'); else { const l = r.pick(life.likes); add(17, (Y.LIKES[l] || ['Play outside'])[0], find(x, n, (Y.LIKES[l] || [0, ['home']])[1], r) || home, 'free'); }
    add(18.5, r.pick(['Play until called in', 'Watch the smith at work', 'Make up a story']), r() < 0.5 ? play() : home, 'free'); add(19.5, 'Supper', home, 'meal'); add(20.5, 'A bedtime story', home, 'home'); add(24, 'Asleep', home, 'sleep'); return out;
  };
  const elderDay = (x, n, life, r, rest) => {
    const home = homeOf(n), out = [], add = (b, what, at, kind) => out.push([b, what, at, kind]), kin = (x.G.kids.get(n.key) || []).map(homeOf).find((id) => id && id !== home && x.at.has(id));
    add(5.5 + r(), 'Asleep', home, 'sleep'); add(7.5, 'Breakfast by the fire', home, 'meal'); add(rest ? 11 : 9.5, rest ? 'Temple' : 'Morning prayers', find(x, n, ['temple', 'shrine', 'home'], r) || home, 'free'); if (!rest) add(11, r.pick(['Buy bread and an onion', 'Sit in the sun and watch people', 'Feed the pigeons']), find(x, n, ['market', 'town_square', 'well', 'bakery', 'home'], r) || home, 'task');
    add(12.5, 'Midday meal', home, 'meal'); add(14, 'A nap', home, 'home'); if (kin) add(16, 'Visit the family', kin, 'free'); else add(16, r.pick(['Mend clothes', 'Shell peas on the step', 'Tidy the shed']), home, 'task'); for (const l of life.likes.slice(0, 1)) add(18, (Y.LIKES[l] || ['Rest'])[0], find(x, n, (Y.LIKES[l] || [0, ['home']])[1], r) || home, 'free');
    add(19, 'Supper', home, 'meal'); add(21, 'An evening by the fire', home, 'home'); add(24, 'Asleep', home, 'sleep'); return out;
  };
  const workDay = (x, n, life, r, rest) => {
    const home = homeOf(n), work0 = workOf(n), wb = x.at.get(work0), work = wb ? work0 : home, trade = Y.trade(n, wb && wb.type), T = Y.TRADES[trade], shift = shiftOf(n, trade, U.rng(Y.seed(n))()), S = SHIFT[shift], jit = U.rng(Y.seed(n) + 5)() * 0.5; const out = [], add = (b, what, at, kind) => out.push([b, what, at, kind]);
    const go = (task) => { const at = task[1] ? find(x, n, task[1], r) : work; return at === null ? null : [task[0], at]; }, free = rest && !OPEN.includes(trade) && !REST_WORK.includes(trade);
    const evening = (from, to) => { // what they like doing, then home
      const ls = life.likes.filter((l) => Y.LIKES[l]), l = ls.length ? r.pick(ls) : null, last = Math.max(from, to - 1); if (to - from < 1.5) { add(to, 'An evening by the fire', home, 'home'); return; } add(from + 0.75, r.pick(['Supper', 'Supper with the family', 'A late supper']), home, 'meal');
      const sulk = life.traits.includes('Shy') || life.traits.includes('Tight-fisted'), out2 = l && find(x, n, sulk && Y.LIKES[l][1].includes('home') ? ['home'] : Y.LIKES[l][1], r); add(last, out2 ? Y.LIKES[l][0] : 'Mend and make do', out2 || home, 'free'); add(to, r.pick(['Bank the fire and lock up', 'Talk over the day', 'Set things out for tomorrow']), home, 'home');
    };
    if (free) {
      add(S[0] + jit + 1, 'Asleep', home, 'sleep'); add(9, 'A slow breakfast', home, 'meal'); add(11, 'Temple', find(x, n, ['temple', 'shrine', 'home'], r) || home, 'free'); add(13.5, 'A long meal with the family', home, 'meal'); const l = r.pick(life.likes); add(17, (Y.LIKES[l] || ['Rest'])[0], find(x, n, (Y.LIKES[l] || [0, ['home']])[1], r) || home, 'free'); evening(17, Math.min(24, S[4])); add(24, 'Asleep', home, 'sleep'); return out;
    }
    // a list of jobs for the day: the first and the last are always the same, the others differ
    const jobs = [], pool = T.t.slice(); for (let i = 0; pool.length && jobs.length < 5 && i < 12; i++) { const j = go(pool.splice(Math.floor(r() * pool.length), 1)[0]); if (j && (j[1] === work || jobs.filter((q) => q[1] !== work).length < (n.rec.runs ? 1 : 3))) jobs.push(j); } const first = go(T.o) || [T.o[0], work], last = (trade === 'song' && r() > 0.4 && go(r.pick([['Rehearse a new ballad', ['home']], ['Sing under a lit window', ['town_square', 'market', 'well', 'home']], ['Swap songs with a friend', ['cottage', 'wooden_house', 'home']]]))) || go(T.c) || [T.c[0], work]; // not every singer plays the same tavern every night
    const fill = (from, to, list) => { const step = (to - from) / Math.max(1, list.length); list.forEach((j, i) => add(i === list.length - 1 ? to : round(from + step * (i + 1)), j[0], j[1], 'work')); };
    if (shift === 'night') { // the watch that ends in the morning, sleep, and the watch that starts in the evening
      const rounds = [first].concat(jobs.slice(0, 3)), late = jobs.slice(3).concat([last]); fill(0, 6, late.length > 1 ? late : late.concat([[last[0], work]])); add(7, 'Supper at breakfast time', home, 'meal'); add(14.5 + jit, 'Asleep', home, 'sleep'); add(15.5, 'Breakfast, hours late', home, 'meal'); const l = r.pick(life.likes); add(17.5, (Y.LIKES[l] || ['Rest'])[0], find(x, n, (Y.LIKES[l] || [0, ['home']])[1], r) || home, 'free'); fill(17.5, 24, rounds); return out;
    }
    const up = S[0] + jit, bed = S[4] - jit; if (bed > 24) { add(bed - 24, 'Count the takings and turn in', home, 'home'); } add(up, 'Asleep', home, 'sleep'); add(round(S[1] - 0.25), r.pick(['Breakfast', 'Bread and porridge', 'A quick breakfast']), home, 'meal');
    fill(S[1] - 0.25, S[2], [first].concat(jobs.slice(0, 2))); add(S[2] + 0.75, S[2] > 14 ? 'A late midday meal' : 'Midday meal', wb && !n.leader && r() < 0.5 && Math.hypot(wb.x - (x.at.get(home) || wb).x, wb.y - (x.at.get(home) || wb).y) < 900 ? home : work, 'meal'); fill(S[2] + 0.75, S[3], jobs.slice(2).concat([last])); if (bed < 24) { evening(S[3], round(bed)); add(24, 'Asleep', home, 'sleep'); } else add(24, 'Supper after everyone has gone', home, 'meal'); return out;
  };

  // what the user has written down for them comes first; the rest of the day is fitted around it
  const own = (segs, life, home) => {
    for (const q of life.tasks || []) { if (q.secret && !MA.app.dmMode) continue; const a = U.clamp(+q.h || 0, 0, 23.75), b = Math.min(24, a + U.clamp(+q.len || 1, 0.25, 24)), next = []; for (const s of segs) { if (s.b <= a || s.a >= b) { next.push(s); continue; } if (s.a < a) next.push(Object.assign({}, s, { b: a })); if (s.b > b) next.push(Object.assign({}, s, { a: b })); } next.push({ a, b, what: q.what || 'Busy', at: q.at || home, kind: 'own', id: q.id, secret: q.secret }); segs = next.sort((p, r) => p.a - r.a); }
    // a few minutes left over beside a task are not worth going back for
    const out = []; for (const q of segs) { const was = out[out.length - 1]; if (was && q.kind !== 'own' && q.b - q.a < 0.2) was.b = q.b; else if (was && was.kind !== 'own' && was.b - was.a < 0.2) { q.a = was.a; out[out.length - 1] = q; } else out.push(q); }
    return out;
  };
  Y.day = (t, s, n, day) => {
    const x = Y.town(t, s), dm = MA.app.dmMode, key = n.key + '|' + day + dm; if (x.days.has(key)) return x.days.get(key); if (x.days.size > 20000) x.days.clear(); const life = Y.of(n, x.G), r = U.rng(U.hashStr(Y.seed(n) + ':' + day)), home = homeOf(n) || workOf(n) || n.rec.at || ''; let raw;
    if (life.only) raw = [[life.up || 7, 'Asleep', home, 'sleep'], [21.5, 'At leisure', home, 'home'], [24, 'Asleep', home, 'sleep']]; else raw = (Y.isChild(n) ? childDay : Y.isElder(n) ? elderDay : workDay)(x, n, life, r, isRest(day));
    const off = ((Y.seed(n) >>> 3) % 100) / 100 * 0.7 - 0.35; // some are always early and some are always late, so the streets do not fill all at once
    let at = 0, segs = []; for (const [b, what, place, kind] of raw) { const e = b >= 24 ? 24 : Math.max(0, b + off); if (e - at < 0.05) continue; const q = { a: at, b: e, what, at: x.at.has(place) ? place : home, kind }, was = segs[segs.length - 1]; if (was && was.what === what && was.at === q.at) was.b = e; else segs.push(q); at = e; } if (segs.length) segs[segs.length - 1].b = 24;
    const side = Y.SIDES[life.side]; if (side && !life.only && Y.sideExists(life.side) && (dm || life.known) && r() < 0.3) { const place = find(x, n, side.deed[1], r), a = 1 + r() * 1.5; if (segs[0] && segs[0].kind === 'sleep' && segs[0].b > a + 1.5) segs = own(segs, { tasks: [{ h: a, len: 1.25, what: side.deed[0], at: place || home, secret: !life.known }] }, home); }
    segs = own(segs, life, home).map((q) => (x.at.has(q.at) ? q : Object.assign(q, { at: home }))); x.days.set(key, segs); return segs;
  };
  // what someone is doing at an hour on the world's clock, and what came before it
  Y.at = (t, s, n, hours) => { const day = Math.floor(hours / 24), h = hours - day * 24, segs = Y.day(t, s, n, day); let i = segs.findIndex((q) => h < q.b); if (i < 0) i = segs.length - 1; const prev = i ? segs[i - 1] : day > 0 ? Y.day(t, s, n, day - 1).slice(-1)[0] : null; return { seg: segs[i], prev, h, since: h - segs[i].a, segs, i }; };
  Y.homeOf = homeOf; Y.workOf = workOf;

  // ---------------------------------------------------------------- the time that is shown
  // The world's clock only moves forward. Looking at a later hour does not move it: Y.view is that hour, until time runs or the town is left.
  Y.view = null; const START = 9; // a world whose clock has never run shows nine in the morning, not midnight
  Y.world = (w) => (w.war && w.war.hours) || 0;
  Y.now = (w = MA.app.world) => { const h = Y.world(w); return Math.max(h, Y.view != null ? Y.view : h || START); };
  Y.clock = (h) => { const m = Math.floor((h % 24) * 60 + 1e-6); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
})(window.MA);
