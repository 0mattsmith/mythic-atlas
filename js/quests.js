/* D&D Map Builder - quests: what somebody asks for, the steps it takes, the reward, and what it changes in the world.
   MA.Quests. The window is in quests-ui.js. All text here is our own.

   Saved data (nothing in a world without quests; undo covers it like every field of the world, see timeline.js)
     world.quests = { list: [quest], no: { key of a suggestion: hour it was turned down }, auto: 1 = suggestions are open to the players at once }
     quest = { id, title, text, icon, src: key of the suggestion it came from, state: 'draft' | 'offer' | 'on' | 'done' | 'failed',
               by: { s: settlement id, k: key of a person (kin.js), n: name }     who asks, and where it can be heard of
               steps: [step], days: how long it may take once accepted (0 = as long as they like), until: the hour that runs out,
               pay: copper for everybody together, xp: for each, item: { id, name, note, lb, cp, n } the prize,
               give: { ... } a thing they are handed at the start, fx: [{ do, id }] what changes when it is done (Q.FX),
               who: [ids of player characters], npc: { id: marker, n: name, k } when the DM sends somebody else,
               notes: only the DM reads these, h: when it was accepted, end: when it ended }
     step  = { k: kind (Q.KINDS), done?: hour, hand?: 1 the DM took the tick away, so it is not ticked by itself again,
               at: { id: settlement or marker, x, y, n: name }, who: key of a person, n: their name or what to do,
               item: { id, name }, many, foes: [[kind of foes.js, how many]], pack: id in world.fauna, battle: id in world.battles }
     pc.fame = { settlement id: how well they are remembered there, -2 to 3 }
   Steps go in order. Q.check looks whether the step they are at has been done: when somebody arrives, talks, takes something or wins a
   battle, and as the hours pass. When the last one is done the reward is paid and the changes happen.

   What a player does goes through P.act(pc, 'quest', { q, do: 'take' | 'leave' | 'hand' }), like everything else a character does.
   Suggestions (Q.ideas) are worked out from the world and never saved. A secret of the DM is never put into one. */
'use strict';
(function (MA) {
  const U = MA.util, P = MA.Party, W = MA.War, EV = MA.Events, TR = MA.Trade, FA = MA.Fauna, T = MA.Talk, TV = MA.Travel, K = MA.Kin, G = MA.HeroGear, BM = MA.BattleMaps, F = MA.Fight, { toast } = MA.dom;
  const Q = MA.Quests = {}, app = () => MA.app, world = () => app() && app().world, wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, (...b) => base.apply(this, b), ...a); }; };
  const hours = Q.hours = (w = world()) => (w && w.war && w.war.hours) || 0, stl = (w, id) => w.settlements.find((s) => s.id === id) || null, cap = (t) => t.charAt(0).toUpperCase() + t.slice(1), low = (t) => t.charAt(0).toLowerCase() + t.slice(1), miles = (w) => Math.max(0.05, +w.settings.milesPerCell || 5);
  const listeners = new Set(); Q.on = (f) => { listeners.add(f); return () => listeners.delete(f); }; const tell = () => { for (const f of [...listeners]) try { f(); } catch (e) { console.error(e); } };
  const NONE = { list: [], no: {} }; Q.data = (w = world()) => (w && w.quests) || NONE; const own = (w) => { const q = w.quests || (w.quests = {}); if (!q.list) q.list = []; if (!q.no) q.no = {}; return q; };
  Q.all = (state) => Q.data().list.filter((q) => !state || q.state === state); Q.get = (id) => Q.data().list.find((q) => q.id === id) || null;
  const names = (l) => (l.length < 2 ? l[0] || '' : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1]);

  // ---------------------------------------------------------------- steps
  Q.KINDS = { go: 'Go to a place', talk: 'Talk to somebody', have: 'Get hold of something', bring: 'Bring something', beat: 'Defeat somebody', do: 'Something else' };
  const thing = Q.thing = (s) => G.label({ id: s.item.id, name: s.item.name, n: s.many || 1 });
  // the same in the middle of a sentence: a lamp, 4 blankets, 5 flasks of oil, the silver bell
  const LOOSE = { oil: ['a flask of oil', 'flasks of oil'], ink: ['a bottle of ink', 'bottles of ink'], rations: ['food for a day', 'days of rations'], paper: ['a sheet of paper', 'sheets of paper'], parchment: ['a sheet of parchment', 'sheets of parchment'] };
  const some = Q.some = (s) => { const n = s.many || 1, l = LOOSE[s.item.id], t = low(thing(s)); if (l) return n > 1 ? `${n} ${l[1]}` : l[0]; if (n > 1) return `${n} ${t.replace(/ ×\d+$/, '')}`; return /^(the|a|an) /.test(t) ? t : (s.item.id === 'own' ? 'the ' : /^[aeiou]/.test(t) ? 'an ' : 'a ') + t; };
  // one line for a step. dm: names that the players do not know yet may be shown
  Q.say = (s, dm = app().dmMode) => {
    const at = s.at ? s.at.n || 'the place on the map' : '', who = () => { const n = s.who && T.find(s.who); return n && !dm ? MA.Known.label(T.token(n)).replace(/^\?+$/, 'somebody') : s.n || (n && T.name(n)) || 'somebody'; }, home = () => { const n = s.who && T.find(s.who); return n && n.s ? ' in ' + n.s.name : at ? ' in ' + at : ''; };
    if (s.k === 'go') return `Go to ${at}`; if (s.k === 'talk') return `Talk to ${who()}${home()}`; if (s.k === 'have') return `Get ${some(s)}`; if (s.k === 'bring') return `Bring ${some(s).replace(' for ' + s.n, '')} to ${s.who ? who() + home() : at}`;
    if (s.k === 'beat') return `Defeat ${s.n || foes(s) || 'them'}${at ? ' near ' + at : ''}`; return s.n || 'Do what was asked';
  };
  const foes = (s) => names((s.foes || []).map(([k, n]) => { const f = MA.Foes.get(k); return f ? `${n} × ${f.name}` : ''; }).filter(Boolean)); Q.foes = foes;
  Q.step = (q) => q.steps.find((s) => !s.done) || null;
  // where a step has to be done: { x, y, id, n } or null
  Q.spot = (s) => { const w = world(); if (!s) return null; if (s.who) { const n = T.find(s.who); if (n && n.s) return { id: n.s.id, x: n.s.x, y: n.s.y, n: n.s.name, s: n.s }; } if (!s.at) return null; if (s.at.id) { const p = stl(w, s.at.id), m = p || w.markers.find((o) => o.id === s.at.id); if (m) return { id: m.id, x: m.x, y: m.y, n: m.name || s.at.n, s: p }; } if (s.pack) { const p = ((w.fauna || {}).packs || []).find((o) => o.id === s.pack); if (p) return { x: p.x, y: p.y, n: s.at.n }; } return s.at.x != null ? { x: s.at.x, y: s.at.y, n: s.at.n } : null; };
  // a step that can't be done any more, because the place or the person is gone
  Q.lost = (s) => { if (s.done) return ''; const w = world(); if (s.who) { const n = T.find(s.who); if (!n) return `${s.n || 'The person'} is not here any more.`; const no = T.cannot(n); return /dead|gone/.test(no) ? no : ''; } if (s.at && s.at.id && !stl(w, s.at.id) && !w.markers.some((o) => o.id === s.at.id)) return `${s.at.n || 'The place'} is not on the map any more.`; return ''; };
  const NEAR = 1.2, reached = (t, p) => (t.stl ? t.stl.id === p.id || Math.hypot(t.stl.x - p.x, t.stl.y - p.y) < 0.3 : !t.o.trip && !t.o.away && Math.hypot(t.o.x - p.x, t.o.y - p.y) < NEAR);
  const isHere = Q.isHere = (pc, p) => !!p && P.tokens(pc.id).some((t) => reached(t, p)), party = Q.party = (q) => (q.who || []).map(P.get).filter(Boolean);
  const carried = Q.carried = (pc, s) => pc.items.reduce((n, it) => n + ((s.item.id === 'own' ? (it.name || '').trim().toLowerCase() === (s.item.name || '').trim().toLowerCase() && !!it.name : it.id === s.item.id) ? it.n : 0), 0);
  const met = (q, s) => {
    const L = party(q); if (s.k === 'go') { const p = Q.spot(s); return L.some((pc) => isHere(pc, p)); } if (s.k === 'have') return L.reduce((n, pc) => n + carried(pc, s), 0) >= (s.many || 1);
    if (s.k === 'beat') { if (s.pack && FA.on(world()) && !world().fauna.packs.some((p) => p.id === s.pack)) return true; const b = s.battle && (world().battles || {})[s.battle]; return !!(b && b.last && b.last.won && (b.last.pcs || []).some((id) => (q.who || []).includes(id))); } return false;
  };
  let busy = false; Q.check = () => {
    const w = world(); if (busy || !w || !w.quests || !w.quests.list.some((q) => q.state === 'on')) return false; busy = true; let any = false;
    try { for (const q of w.quests.list.slice()) { if (q.state !== 'on') continue; if (q.npc) { if (npcCheck(w, q)) any = true; } else for (let s = Q.step(q), n = 0; s && !s.hand && n < 30 && met(q, s); s = Q.step(q), n++) { any = true; tick(q, s); } if (q.state === 'on' && q.until && hours(w) >= q.until) { any = true; end(w, q, false, 'It took too long.'); } } } finally { busy = false; }
    if (any) { app().changed(); tell(); app().requestRender(); } return any;
  };
  const tick = (q, s) => { s.done = Math.max(1, Math.floor(hours())); delete s.hand; if (Q.step(q)) toast(`${q.title}: ${low(Q.say(s))}, done.`, 'info', 4200); else end(world(), q, true); };

  // ---------------------------------------------------------------- what changes when it is done
  Q.FX = {
    bounty: { name: 'The bounty is paid', run: (w, id) => { const d = TR.days(w), b = d && d.bounties.find((x) => x.id === id); if (!b) return false; delete b.quest; TR.payBounty(w, id, true); return true; } },
    pack: { name: 'The beasts are gone', run: (w, id) => { if (!w.fauna || !w.fauna.packs) return; w.fauna.packs = w.fauna.packs.filter((p) => p.id !== id || p.lock); FA.forget(); } },
    event: { name: 'The trouble ends', run: (w, id) => EV.stop(w, id) },
    soon: { name: 'The trouble ends', run: (w, id) => { const e = EV.read(w).active.find((x) => x.id === id); if (e) e.end = hours(w); } }, // it ends in its own words, within the hour
    repair: { name: 'The damage is repaired', at: 1, run: (w, id) => { const s = stl(w, id); if (s && s.harm && !s.wreck) EV.repair(w, s); } },
    show: { name: 'A hidden place is shown to the players', at: 1, run: (w, id) => { const o = stl(w, id) || w.markers.find((m) => m.id === id); if (o) o.hidden = false; } },
    away: { name: 'A marker is taken off the map', at: 1, run: (w, id) => { const o = w.markers.find((m) => m.id === id); if (o && !o.pc) w.markers = w.markers.filter((m) => m !== o); } },
  };
  Q.sayFx = (w, f) => { const D = Q.FX[f.do], o = D && D.at && (stl(w, f.id) || w.markers.find((m) => m.id === f.id)); return D ? D.name + (o ? ': ' + (o.name || 'unnamed') : '') : ''; };
  // a settlement remembers who helped, and who let it down
  const fame = (pc, id, n) => { if (!id) return; const f = pc.fame || (pc.fame = {}); f[id] = U.clamp((f[id] || 0) + n, -2, 3); if (!f[id]) delete f[id]; if (!Object.keys(f).length) delete pc.fame; };
  const end = (w, q, won, why) => {
    const L = party(q), s = q.by && stl(w, q.by.s), icon = won ? 'checked-shield' : 'tattered-banner'; q.state = won ? 'done' : 'failed'; q.end = Math.floor(hours(w)); if (why) q.why = why; const doers = q.npc ? [q.npc.n] : L.map((p) => p.name), gets = [];
    if (won) {
      let left = 0; for (const f of q.fx || []) try { if (Q.FX[f.do] && Q.FX[f.do].run(w, f.id) && f.do === 'bounty') left = 1; } catch (e) { console.error(e); } if (!left && q.pay && s && TR.days(w)) TR.pay(w, s, -q.pay); // a settlement with a treasury pays out of it
      if (L.length) { const each = Math.floor((q.pay || 0) / L.length); L.forEach((pc, i) => { const cp = each + (i ? 0 : (q.pay || 0) - each * L.length); if (cp) P.DO.money(pc, { cp }); if (q.xp) P.DO.xp(pc, { n: q.xp }); }); if (q.item) { P.DO.add(L[0], q.item); gets.push(`${L[0].name} gets ${low(G.label(Object.assign({ n: 1 }, q.item)))}`); } if (q.pay) gets.unshift(TR.text(q.pay)); if (q.xp) gets.push(`${q.xp} experience${L.length > 1 ? ' each' : ''}`); }
    } else { const b = TR.days(w) && TR.days(w).bounties.find((x) => x.quest === q.id); if (b) { delete b.quest; b.until = hours(w) + 96; } }
    if (s) for (const pc of L) fame(pc, s.id, won ? 1 : -1); W.log(w, icon, won ? `${doers.length ? names(doers) : 'Somebody'} finished a quest: ${low(q.title)}.` : `A quest failed: ${low(q.title)}. ${why || ''}`.trim(), s || undefined, s && s.hidden ? { hid: 1 } : {}); if (MA.Links) MA.Links.forget();
    toast(won ? `Quest finished: ${q.title}.${gets.length ? ' ' + cap(names(gets)) + '.' : ''}` : `Quest failed: ${q.title}. ${why || ''}`.trim(), won ? 'info' : 'warn', 6500);
  };

  // ---------------------------------------------------------------- what the DM and the players do with them
  const step = () => { const e = app().worldEd; if (e) e.checkpoint(); const o = app().ed; if (o && o !== e && o.checkpoint) o.checkpoint(); };
  const edit = Q.edit = (f) => { step(); const r = f(own(world())); app().changed(); Q.check(); tell(); app().requestRender(); return r; };
  const saved = (q) => { const o = own(world()); if (!o.list.includes(q)) { q.id = q.id || U.uid('qu'); o.list.push(q); } return q; };
  Q.post = (q) => edit(() => { saved(q).state = 'offer'; }); Q.keep = (q) => edit(() => { saved(q); if (!q.state) q.state = 'draft'; }); Q.dismiss = (q) => edit((o) => { if (q.id) o.list = o.list.filter((x) => x !== q && x.id !== q.id); else o.no[q.src] = Math.floor(hours()); });
  Q.setAuto = (on) => edit((o) => { if (on) o.auto = 1; else delete o.auto; });
  const accept = (w, q, who, npc) => { saved(q); q.state = 'on'; q.h = Math.floor(hours(w)); delete q.end; delete q.why; delete q.npc; q.who = who; if (npc) q.npc = npc; if (q.days) q.until = q.h + q.days * 24; else delete q.until; const f = (q.fx || []).find((x) => x.do === 'bounty'), b = f && TR.days(w) && TR.days(w).bounties.find((x) => x.id === f.id); if (b) b.quest = q.id; /* hunters leave it alone */ };
  const lose = (pc, s, n) => { for (const it of pc.items.slice()) { if (n < 1) break; if (!carried({ items: [it] }, s) || it.on) continue; const k = Math.min(it.n, n); it.n -= k; n -= k; if (!it.n) pc.items.splice(pc.items.indexOf(it), 1); } return n; };
  Q.canHand = (q, s = Q.step(q)) => { if (!s || s.k !== 'bring') return 'There is nothing to hand over.'; const p = Q.spot(s), L = party(q), here = L.filter((pc) => isHere(pc, p)); if (!p) return 'The place is gone.'; if (!here.length) return `Nobody is in ${p.n} yet.`; const n = here.reduce((t, pc) => t + pc.items.reduce((a, it) => a + (it.on ? 0 : carried({ items: [it] }, s)), 0), 0); return n < (s.many || 1) ? `They have ${n} of ${s.many || 1}.` : ''; };
  P.DO.quest = (pc, d) => {
    const w = world(); let q = Q.get(d.q) || d.q; if (typeof q !== 'object') return; const s = Q.step(q);
    if (d.do === 'take') { if (q.state === 'on') { if (!q.who.includes(pc.id)) q.who.push(pc.id); return; } accept(w, q, [pc.id]); if (q.give) P.DO.add(pc, q.give); }
    if (d.do === 'leave' && q.state === 'on') { q.who = q.who.filter((id) => id !== pc.id); if (q.give) lose(pc, { item: q.give }, q.give.n || 1); if (!q.who.length) { q.state = 'offer'; delete q.until; delete q.h; for (const x of q.steps) { delete x.done; delete x.hand; } const b = TR.days(w) && TR.days(w).bounties.find((x) => x.quest === q.id); if (b) delete b.quest; } }
    if (d.do === 'hand' && !Q.canHand(q, s)) { let n = s.many || 1; const p = Q.spot(s); for (const o of [pc].concat(party(q).filter((x) => x !== pc))) if (n > 0 && isHere(o, p)) n = lose(o, s, n); tick(q, s); }
  };
  // accepting: the first who takes it on makes the undo step, the others join in
  Q.take = (q, ids) => { if (!ids.length) return false; if (!q.id) q.id = U.uid('qu'); step(); ids.forEach((id) => P.act(id, 'quest', { q, do: 'take', quiet: 1 })); Q.check(); tell(); app().requestRender(); toast(`${names(ids.map((id) => P.get(id).name))} ${ids.length > 1 ? 'take' : 'takes'} it on.`); return true; };
  Q.leave = (q, id) => { step(); P.act(id, 'quest', { q: q.id, do: 'leave', quiet: 1 }); tell(); };
  Q.hand = (q, pc) => { const s = Q.step(q), no = Q.canHand(q, s); if (no) { toast(no); return false; } step(); const who = pc || party(q).find((o) => isHere(o, Q.spot(s))); P.act(who.id, 'quest', { q: q.id, do: 'hand', quiet: 1 }); Q.check(); tell(); return true; };
  // the DM ticks a step, or takes a tick away
  Q.tickBy = (q, i) => edit(() => { const s = q.steps[i]; if (s.done) { for (const x of q.steps.slice(i)) if (x.done) { delete x.done; x.hand = 1; } } else for (const x of q.steps.slice(0, i + 1)) if (q.state === 'on' && !x.done) tick(q, x); });
  Q.finish = (q, won) => edit((o) => { if (won) for (const s of q.steps) if (!s.done) s.done = Math.max(1, Math.floor(hours())); end(world(), q, won, won ? '' : 'The DM called it off.'); });
  Q.again = (q) => edit(() => { q.state = 'offer'; q.who = []; delete q.npc; delete q.end; delete q.why; delete q.until; for (const s of q.steps) { delete s.done; delete s.hand; delete s.battle; } }); Q.longer = (q, d) => edit(() => { q.until = Math.max(hours(), q.until || 0) + d * 24; });

  // ---------------------------------------------------------------- the DM sends somebody else
  const tokenOf = (w, n) => w.markers.find((m) => m.id === n.id) || w.markers.find((m) => n.k && m.from === n.k && !m.away) || null;
  Q.send = async (q, who) => { step(); accept(world(), q, [], { id: who.o ? who.o.id : '', k: who.node ? who.node.key : '', n: who.name }); q.npc.home = { id: who.at.id, x: who.at.x, y: who.at.y, n: who.at.name }; app().changed(); await onward(q, who); tell(); };
  // sets them on the way to where the next step is. They ride if they can
  const onward = async (q, who) => {
    const w = world(), s = Q.step(q), p = s && Q.spot(s), m = tokenOf(w, q.npc); if (!p) { q.npc.there = 1; return; } const from = who || (m && TV.who(m, w.markers)) || TV.residents().find((r) => r.key === q.npc.k); if (!from) return; const near = Math.hypot(from.at.x - p.x, from.at.y - p.y) < NEAR; if (near) { if (s.k === 'go') Q.check(); else q.npc.there = 1; app().changed(); return; }
    const g = TV.gaitOf([from]), r = await TV.plan(from.at, { map: w.id, x: p.x, y: p.y, id: p.id, name: p.n || 'a place on the map' }, { horse: g.ride, go: g.go }); if (world() !== w || q.state !== 'on') return; if (r.why) { q.npc.stuck = r.why; app().changed(); tell(); return; } delete q.npc.stuck; delete q.npc.there; await TV.begin([from], r, false); const t = w.markers.find((x) => x.trip && ((q.npc.k && x.from === q.npc.k) || x.id === q.npc.id)); if (t) { q.npc.id = t.id; app().changed(); }
  };
  Q.onward = (q) => onward(q).then(tell);
  // somebody who comes back to where they live has no token any more
  const npcCheck = (w, q) => { const s = Q.step(q), p = s && Q.spot(s), n = q.npc, z = !tokenOf(w, n) && n.k && K.graph(w).nodes.get(n.k), m = tokenOf(w, n) || (z && z.s && !z.away && !z.road ? z.s : null); if (!s || n.there || !m || m.trip || m.away || !p || Math.hypot(m.x - p.x, m.y - p.y) > NEAR) return false; if (s.k === 'go') { tick(q, s); if (q.state === 'on') setTimeout(() => { if (Q.get(q.id) === q && q.state === 'on') Q.onward(q); }, 0); return true; } n.there = 1; toast(`${n.n} is there: ${low(Q.say(s))}. See Quests for how it goes.`, 'info', 5000); return true; };
  // how it went: true, false, or 'dice'. A fight is harder than an errand
  Q.odds = (s) => (s.k === 'beat' ? 55 : s.k === 'do' ? 75 : 90);
  Q.outcome = (q, how) => { const s = Q.step(q); if (!s) return; const roll = how === 'dice' ? Math.ceil((MA.Dice.die(10) - 1) * 10 + MA.Dice.die(10)) : 0, ok = how === 'dice' ? roll <= Q.odds(s) : how; if (roll) toast(`The dice show ${roll}. ${Q.odds(s)} or less was needed.`, 'info', 4500); edit(() => { delete q.npc.there; if (ok) tick(q, s); else end(world(), q, false, `${q.npc.n} did not manage it.`); }); if (ok && q.state === 'on') Q.onward(q); };

  // ---------------------------------------------------------------- a battle for a step
  Q.canFight = (q, s = Q.step(q)) => !!(s && s.k === 'beat' && !q.npc && Q.spot(s) && (s.battle || (s.foes || []).length));
  Q.fight = async (q) => {
    const w = world(), a = app(), s = Q.step(q); if (!Q.canFight(q, s)) return; let site = s.battle && BM.named(w, s.battle);
    if (!site) { const p = Q.spot(s), o = BM.around(w, p.x, p.y), d = BM.list.filter((x) => !x.under).sort((x, y) => BM.suits(y, o) - BM.suits(x, o))[0]; edit(() => { const b = BM.create(d.key, o, { foes: false, dress: 1 }); (w.battles || (w.battles = {}))[b.id] = b; site = { id: U.uid('mk'), type: 'battlemap', name: q.title, x: p.x + (p.s || p.id ? 0.8 : 0), y: p.y + (p.s || p.id ? 0.5 : 0), battleId: b.id, scale: 1.35, notes: '', color: '#8b1a1a', hidden: false }; w.markers.push(site); s.battle = b.id; }); }
    if (a.mode === 'battle' && a.battleEd.battle.id === s.battle) return; if (a.mode !== 'world') await a.exitToWorld(); if (a.mode !== 'world' || !(await a.enterBattle(site))) return; const b = a.battleEd.battle, there = b.objects.some((o) => o.kind === 'npc' && !o.dead && F.side(o) === 'foe'); if (!b.fight) F.setup(b, { pcs: party(q).filter((pc) => P.stats(pc).now > 0).map((pc) => pc.id), foes: there ? [] : s.foes || [], soldiers: [], ai: { foe: 1, friend: 0 } }); MA.ui.refreshPanel();
  };

  // ---------------------------------------------------------------- suggestions, from what goes on in the world
  // animals of fauna-list.js that have numbers for a battle in foes.js
  const FOE = { 'bear-brown': 'bear', 'bear-polar': 'bear', 'bear-cave': 'bear', 'bear-owl': 'bear', 'wolf-grey': 'wolf', 'wolf-winter': 'winterwolf', 'wolf-dire': 'direwolf', worg: 'direwolf', 'spider-giant': 'spider' }, GOLD = [0, 20, 30, 60];
  const party0 = () => { const L = P.all(); return L.length ? Math.max(...L.map((p) => p.level || 1)) : 1; }, xpFor = (k) => Math.round(k * party0() / 5) * 5; Q.xpFor = xpFor;
  const apart = (w, a, b) => Math.hypot(a.x - b.x, a.y - b.y) * miles(w), daysFor = (w, a, b, n = 2) => Math.max(5, Math.ceil(apart(w, a, b) * 1.4 / 24 * n) + 5), at = (o) => ({ id: o.id, x: o.x, y: o.y, n: o.name || 'a place on the map' }), folk = (s) => TR.folk(s) > 0;
  const back = (s, by) => (by && by.k ? { k: 'talk', who: by.k, n: by.n, at: at(s) } : { k: 'go', at: at(s) });
  const packIdea = (w, p, s, more) => { const kind = FA.kind(w, p.kind), n = Math.max(1, Math.round(p.n)), f = FOE[p.kind], many = n === 1 ? kind.one : kind.many; return Object.assign({ src: 'pack:' + p.id, icon: 'paw-print', title: `${cap(many)} near ${s.name}`, text: `${n === 1 ? `${/^[aeiou]/i.test(kind.one) ? 'An' : 'A'} ${kind.one} has` : `${n} ${kind.many} have`} been seen close to ${s.name}. People are afraid for their animals, and for themselves.`, by: { s: s.id, n: s.name }, steps: [{ k: 'beat', n: `the ${many}`, at: { x: p.x, y: p.y, n: s.name }, pack: p.id, foes: f ? [[f, Math.min(n, 12)]] : [] }, back(s)], days: 21, pay: U.clamp(n * GOLD[Math.min(3, kind.danger || 0)], 50, 1500) * 100, xp: xpFor(40), fx: [{ do: 'pack', id: p.id }] }, more); };
  const NEED = { // events in which strangers can help. e: the event, s: where
    lost: (w, e, s) => ({ title: `A child is missing from ${s.name}`, text: 'A child did not come home. The whole place is out looking, and nobody has found a trace.', steps: [{ k: 'do', n: `Search the land round ${s.name} until the child is found`, at: at(s) }, back(s)], days: 3, pay: 2000, xp: xpFor(50), fx: [{ do: 'soon', id: e.id }] }),
    haunting: (w, e, s) => ({ title: `The haunted house in ${s.name}`, text: 'Doors slam at night and candles go out. Nobody dares to sleep there any more.', steps: [{ k: 'beat', n: 'whatever haunts the house', at: at(s), foes: [['specter', 1]] }, back(s)], days: 7, pay: 7500, xp: xpFor(50), fx: [{ do: 'event', id: e.id }] }),
    plague: (w, e, s) => ({ title: `Medicine for ${s.name}`, text: `${cap(EV.the(e.name))} has the place in its grip, and the healers have run out of everything.`, steps: [{ k: 'bring', item: { id: 'healers-kit' }, many: 4, at: at(s) }], days: Math.max(4, Math.ceil((e.end - hours(w)) / 24)), pay: 10000, xp: xpFor(75), fx: [{ do: 'event', id: e.id }] }),
    famine: (w, e, s) => ({ title: `Food for ${s.name}`, text: 'The stores are empty. Anybody who brings food is welcome.', steps: [{ k: 'bring', item: { id: 'rations' }, many: 40, at: at(s) }], days: Math.max(4, Math.ceil((e.end - hours(w)) / 24)), pay: 6000, xp: xpFor(60), fx: [{ do: 'event', id: e.id }] }),
    unrest: (w, e, s) => ({ title: `Calm the people of ${s.name}`, text: 'Work has stopped, and windows are being broken. Somebody from outside may be heard where the council is not.', steps: [{ k: 'go', at: at(s) }, { k: 'do', n: 'Find out what the people want, and bring both sides to the table', at: at(s) }], days: Math.max(3, Math.ceil((e.end - hours(w)) / 24)), pay: 7500, xp: xpFor(75), fx: [{ do: 'event', id: e.id }] }),
    feud: (w, e, s) => ({ title: `Two families of ${s.name}`, text: 'Two families do not speak to each other any more, and the neighbours have had enough of it.', steps: [{ k: 'do', n: 'Get the two families to make peace', at: at(s) }], days: 14, pay: 1500, xp: xpFor(40), fx: [{ do: 'event', id: e.id }] }),
  };
  const WANT = [['rope', 2, 'The old rope will not last another season.'], ['lamp', 1, 'My eyes are not what they were, and the evenings are long.'], ['oil', 5, 'We sit in the dark, and nobody here sells any.'], ['healers-kit', 1, 'Somebody in the family gets hurt every week.'], ['blanket', 4, 'The nights are cold here, and there are too many of us for the blankets we have.'], ['candle', 10, 'There is a wake to keep, and not one candle left in the house.'], ['torch', 6, 'Something keeps scratching at the back door, and I want light when I go and look.'], ['bedroll', 1, 'A cousin is coming to stay, and the floor is hard.'], ['ink', 1, 'I have a great deal to write down, and not much time.']].filter(([id]) => G.get(id));
  // what one of the people asks for. It stays the same for a fortnight
  const errand = (w, s, G0, age) => {
    const r = U.rng(Math.floor(U.hash2(age, U.hashStr(s.id) % 9973, 77) * 4e9)), L = [...G0.nodes.values()].filter((n) => n.s === s && !n.leader && !n.away && !n.road && !n.rec.dead && n.rec.age !== 'child' && n.rec.name); r(); if (!L.length || r() > 0.7) return null; const n = r.pick(L), by = { s: s.id, k: n.key, n: n.rec.name }, src = `errand:${s.id}:${age}`, near = w.settlements.filter((o) => o !== s && !o.hidden && folk(o) && apart(w, s, o) < 150).sort((a, b) => apart(w, s, a) - apart(w, s, b)).slice(0, 6), roll = r();
    if (roll < 0.45 && near.length) { const to = near.filter((o) => [...G0.nodes.values()].some((x) => x.s === o && !x.leader)), o = to.length ? r.pick(to) : null, M = o && [...G0.nodes.values()].filter((x) => x.s === o && !x.leader && !x.away && !x.road && !x.rec.dead && x.rec.age !== 'child' && x.rec.name); if (M && M.length) { const m = r.pick(M), letter = { id: 'own', name: `Letter for ${m.rec.name}`, note: `Sealed. From ${n.rec.name} in ${s.name}.`, lb: 0, n: 1 }, d = Math.round(apart(w, s, o) * 1.4 / 24); return { src, icon: 'scroll-unfurled', title: `A letter for ${o.name}`, text: `“This has to reach ${m.rec.name} in ${o.name}, and I can't leave my work. Put it in their own hands, please.”`, by, give: letter, steps: [{ k: 'bring', item: { id: 'own', name: letter.name }, many: 1, who: m.key, n: m.rec.name, at: at(o) }], days: daysFor(w, s, o, 1), pay: (500 + d * 200), xp: xpFor(25) }; } }
    const marks = w.markers.filter((m) => !m.hidden && m.name && ['tower', 'shrine', 'wreck', 'cave', 'lighthouse', 'portal', 'battle', 'camp', 'waterfall'].includes(m.type) && apart(w, s, m) < 80); if (roll < 0.65 && marks.length) { const m = r.pick(marks), d = Math.round(apart(w, s, m) * 2.8 / 24); return { src, icon: 'treasure-map', title: `What is left at ${m.name}`, text: `“My grandmother told stories about ${m.name}. I would like to know what is really there. Go and look, and tell me.”`, by, steps: [{ k: 'go', at: at(m) }, back(s, by)], days: daysFor(w, s, m), pay: 1000 + d * 200, xp: xpFor(30) }; }
    const [id, many, why] = r.pick(WANT), cost = G.price(id) / G.many(id) * many; return { src, icon: 'knapsack', title: `${n.rec.name.split(' ')[0]} needs ${some({ item: { id }, many })}`, text: `“${why}”`, by, steps: [{ k: 'bring', item: { id }, many, who: n.key, n: n.rec.name, at: at(s) }], days: 14, pay: Math.max(200, Math.round((cost * 1.3 + 200) / 10) * 10), xp: xpFor(20) };
  };
  // o.s: only this settlement. The same thing is never suggested when it is already a quest, or was turned down
  Q.ideas = (o = {}) => {
    const w = world(); if (!w) return []; const out = [], D = Q.data(w), used = new Set(D.list.map((q) => q.src).filter(Boolean)), d = TR.days(w), ok = (q) => { if (q && !used.has(q.src) && D.no[q.src] == null && !out.some((x) => x.src === q.src)) { used.add(q.src); out.push(q); } }, sees = (s) => s && (!o.s || s === o.s);
    for (const b of d ? d.bounties : []) { const s = stl(w, b.by); if (!sees(s) || b.quest || used.has('bounty:' + b.id)) continue; const p = b.pack && ((w.fauna || {}).packs || []).find((x) => x.id === b.pack), fx = [{ do: 'bounty', id: b.id }], more = { src: 'bounty:' + b.id, title: cap(b.title), text: b.text || `${s.name} pays whoever gets it done.`, icon: 'crossed-swords', pay: b.pay, fx }; if (p) { used.add('pack:' + p.id); ok(packIdea(w, p, s, more)); continue; } const m = b.clear && (w.markers.find((x) => x.id === b.clear) || stl(w, b.clear)); ok(Object.assign({ by: { s: s.id, n: s.name }, days: 30, xp: xpFor(60), steps: (m ? [{ k: 'go', at: at(m) }, { k: 'do', n: cap(b.title), at: at(m) }] : [{ k: 'do', n: cap(b.title) }]).concat(back(s)) }, more)); }
    for (const e of EV.read(w).active) { const s = stl(w, e.at); if (NEED[e.def] && sees(s) && folk(s)) ok(Object.assign({ src: 'event:' + e.id, icon: e.icon, by: { s: s.id, n: s.name } }, NEED[e.def](w, e, s))); }
    for (const s of w.settlements) if (sees(s) && s.harm && !s.wreck && s.harm.v >= 20 && folk(s)) ok({ src: `harm:${s.id}:${Math.floor(s.harm.h || 0)}`, icon: 'hammer-nails', title: `Rebuild ${s.name}`, text: `${s.name} is badly damaged, and there are not enough tools for all the hands.`, by: { s: s.id, n: s.name }, steps: [{ k: 'bring', item: { id: 'rope' }, many: 6, at: at(s) }, { k: 'do', n: 'Help with the rebuilding for a few days', at: at(s) }], days: 21, pay: 4000, xp: xpFor(50), fx: [{ do: 'repair', id: s.id }] });
    if (FA.on(w)) { let n = 0; for (const p of w.fauna.packs.slice().sort((a, b) => !!FOE[b.kind] - !!FOE[a.kind])) { if (n > 5) break; const kind = FA.kind(w, p.kind); if (!kind || (kind.danger || 0) < 2 || p.hidden || p.lock || /^(giants|grazers)$/.test(kind.group) || (kind.water && !kind.land)) continue; let s = null, bd = Math.max(1, 14 / miles(w)); for (const x of w.settlements) if (!x.hidden && folk(x)) { const q = Math.hypot(x.x - p.x, x.y - p.y); if (q < bd) { bd = q; s = x; } } if (sees(s)) { const c = out.length; ok(packIdea(w, p, s)); if (out.length > c) n++; } } }
    const G0 = K.graph(w), live = new Set(); for (const n of G0.nodes.values()) if (n.s && !n.leader) live.add(n.s); for (const s of live) if (sees(s) && !s.hidden) ok(errand(w, s, G0, Math.floor((hours(w) / 24 + U.hashStr(s.id) % 14) / 14))); return out;
  };
  // what the players can hear of in a settlement: quests on offer, and the suggestions when the DM lets them through. The DM sees both anyway
  Q.board = (s) => Q.all('offer').filter((q) => q.by && q.by.s === s.id).concat(Q.data().auto ? Q.ideas({ s }) : []);
  // quests that have to do with one person: { offer: [...], bring: [quests waiting for something from this party] }
  Q.about = (n) => ({ offer: n && n.s ? Q.board(n.s).filter((q) => q.by.k === n.key) : [], bring: Q.all('on').filter((q) => { const s = Q.step(q); return s && s.k === 'bring' && s.who === n.key && !q.npc; }) });

  // ---------------------------------------------------------------- when to look
  P.on(() => { if (!busy) Q.check(); }); TV.on(() => Q.check()); F.on((what) => { if (what === 'ended') Q.check(); });
  W.listeners.push((type) => { if (type === 'hour') try { Q.check(); } catch (e) { console.error(e); } });
  // somebody has been spoken to
  wrap(P.DO, 'talk', (base, pc, d) => { base(pc, d); for (const q of Q.all('on')) { const s = Q.step(q); if (s && s.k === 'talk' && !s.hand && s.who === d.k && !q.npc && q.who.includes(pc.id)) { busy = true; try { tick(q, s); } finally { busy = false; } } } });
  // people like the ones who helped their town, and say so
  wrap(T, 'mood', (base, pc, n) => U.clamp(base(pc, n) + U.clamp((n.s && (pc.fame || {})[n.s.id]) || 0, -1, 1), -4, 4));
  wrap(T, 'reply', (base, pc, n, say, roll) => { const r = base(pc, n, say, roll), f = n.s && (pc.fame || {})[n.s.id]; if (say === 'hello' && r.t && f) r.t += f > 0 ? ` We have not forgotten what you did for ${n.s.name}.` : ` People in ${n.s.name} say you let them down.`; return r; });
})(window.MA);
