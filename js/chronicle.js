/* D&D Map Builder - the history of a world: founding dates, rulers, wars and anything the user adds, in one list by year.

   world.chronicle = { start, era, events: [{ id, year, to, day, text, detail, secret, icon, war }] }
     start   the year in which the war calendar's day 1 falls. The current year is start plus the time that has run
     war     written by the war simulation. It is a normal event after that and can be changed or removed
   settlement.founded = year            leader.since, leader.until = years in power
   Those two stay with the settlement and the leader, so the history always shows what they say now.
   Nothing is saved until something is added: C.read() shows an empty history without making one. */
'use strict';
(function (MA) {
  const U = MA.util, C = MA.Chronicle = {};
  const YEAR = 360 * 24, START = 1000; // the calendar has 12 months of 30 days
  const isYear = C.isYear = (v) => v !== '' && v != null && Number.isFinite(+v);
  C.parse = (t) => { const m = String(t == null ? '' : t).replace(/[,\s]/g, '').match(/-?\d+/); return m ? U.clamp(parseInt(m[0], 10), -999999, 999999) : null; };

  // the parts of the war log that belong in a history; marches and camps do not
  const KEEP = new Set(['trophies-shelf', 'flying-flag', 'fire', 'crowned-skull', 'death-skull', 'queen-crown']);
  const worthy = (e) => KEEP.has(e.icon) || /^War breaks out/.test(e.text);
  const fromLog = (e, start) => ({ id: U.uid('ev'), year: start + Math.floor(e.h / YEAR), day: Math.floor((e.h % YEAR) / 24) + 1, text: e.text, icon: e.icon, war: 1, secret: !!e.hid });
  const make = (w) => ({ start: START, era: '', events: ((w.war && w.war.log) || []).filter(worthy).map((e) => fromLog(e, START)) });
  C.read = (w) => w.chronicle || make(w);
  C.of = (w) => w.chronicle || (w.chronicle = make(w));
  const elapsed = (w) => Math.floor(((w.war && w.war.hours) || 0) / YEAR);
  C.now = (w) => C.read(w).start + elapsed(w);
  // the current year changes; events keep the dates they have
  C.setNow = (w, year) => { C.of(w).start = year - elapsed(w); };
  C.label = (w, year) => { const era = C.read(w).era; return (year < 0 ? '−' + Math.abs(year) : year) + (era ? ' ' + era : ''); };
  if (MA.War) MA.War.listeners.push((type, e) => { const w = MA.app && MA.app.world; if (type !== 'log' || !w || !worthy(e)) return; if (!w.chronicle) { C.of(w); return; } const ev = w.chronicle.events; ev.push(fromLog(e, w.chronicle.start)); const war = ev.filter((q) => q.war); if (war.length > 1500) ev.splice(ev.indexOf(war[0]), 1); });

  C.add = (w, year, text, extra) => { const e = Object.assign({ id: U.uid('ev'), year, text: text || '' }, extra || {}); C.of(w).events.push(e); return e; };
  C.remove = (w, id) => { const c = C.of(w); c.events = c.events.filter((e) => e.id !== id); };

  // the whole history, oldest first: { key, year, to, day, text, detail, icon, kind: 'event' | 'founding' | 'reign', o }
  C.all = (w, dm) => {
    const out = []; const L = MA.Leaders;
    for (const e of C.read(w).events) if (dm || !e.secret) out.push({ key: e.id, year: e.year, to: e.to, day: e.day, text: e.text, detail: e.detail, icon: e.icon || (e.war ? 'crossed-swords' : 'scroll-unfurled'), kind: 'event', o: e });
    for (const s of w.settlements) if (isYear(s.founded) && (dm || !s.hidden)) out.push({ key: 'f:' + s.id, year: +s.founded, text: `${s.name || 'A settlement'} is founded.`, icon: s.icon || (MA.SETTLEMENTS[s.type] || {}).icon, kind: 'founding', o: s });
    if (L) for (const l of L.list(w)) if (isYear(l.since) && (dm || !l.hidden)) out.push({ key: 'r:' + l.id, year: +l.since, to: isYear(l.until) ? +l.until : undefined, text: `${l.name} becomes ${L.role(w, l)}.`, detail: isYear(l.until) && l.fate ? l.fate + '.' : '', icon: l.type, kind: 'reign', o: l });
    // a succession shows as the new reign, so the same news from the war log is left out
    const told = new Set(out.filter((e) => e.kind === 'reign').map((e) => e.year + '|' + L.fullName(e.o)));
    return out.filter((e) => !(e.o.war && e.icon === 'queen-crown' && [...told].some((k) => k.startsWith(e.year + '|') && e.text.startsWith(k.slice(k.indexOf('|') + 1))))).map((e, i) => [e, i]).sort((a, b) => a[0].year - b[0].year || (a[0].day || 0) - (b[0].day || 0) || a[1] - b[1]).map((q) => q[0]);
  };

  // founding dates and reigns for everything that has none. The same world always gets the same suggestion
  const AGE = { city: [300, 900], fortified: [250, 800], castle: [120, 500], port: [150, 600], town: [90, 450], mining: [25, 180], farming: [40, 260], village: [40, 320], ruins: [400, 1400] };
  C.gaps = (w) => w.settlements.filter((s) => !isYear(s.founded)).length + (MA.Leaders ? MA.Leaders.list(w).filter((l) => MA.Leaders.rank(l).rules && !isYear(l.since)).length : 0);
  C.suggest = (w) => {
    const now = C.now(w); let n = 0; C.of(w);
    for (const s of w.settlements) { if (isYear(s.founded)) continue; const d = MA.SETTLEMENTS[s.type] || {}, a = AGE[s.type] || AGE[d.base] || AGE.village, r = U.rng(U.hashStr(s.id + 'age')); const old = MA.Leaders && MA.Leaders.isCapital(s) ? 1.25 : 1; s.founded = now - Math.round((a[0] + r() * (a[1] - a[0])) * old); n++; }
    if (MA.Leaders) for (const l of MA.Leaders.list(w)) { if (!MA.Leaders.rank(l).rules || isYear(l.since)) continue; const s = MA.Leaders.settlement(w, l), r = U.rng(U.hashStr(l.id + 'reign')); l.since = Math.max(now - 1 - Math.floor(r() * 32), s && isYear(s.founded) ? +s.founded : -Infinity); if (isYear(l.until) && l.until < l.since) l.since = l.until; n++; }
    return n;
  };

  // someone takes over: the old reign ends and the new one starts this year
  if (MA.Leaders) { const succeed = MA.Leaders.succeed; MA.Leaders.succeed = function (w, l) { const x = succeed.apply(this, arguments); if (x) { x.since = C.now(w); delete x.until; if (isYear(l.since)) l.until = C.now(w); } return x; }; }

  // undo on the world map covers the history and the booklet's own texts
  const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...args) { return f.call(this, base, ...args); }; };
  const P = MA.WorldEditor.prototype, OWN = ['chronicle', 'booklet'];
  wrap(P, 'snap', function (base) { const s = base.call(this); s.vec = s.vec.slice(0, -1) + ',"book":' + JSON.stringify(OWN.map((k) => this.world[k] || null)) + '}'; return s; });
  wrap(P, 'restore', function (base, s) { const v = JSON.parse(s.vec); if (v.book) OWN.forEach((k, i) => { if (v.book[i]) this.world[k] = v.book[i]; else delete this.world[k]; }); return base.call(this, s); });
})(window.MA);
