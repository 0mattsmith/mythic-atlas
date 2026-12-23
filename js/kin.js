/* D&D Map Builder - one family tree for everybody: townsfolk (folk.js) and leaders (leaders.js), wherever they live.

   The records stay where they are: town.folk.who[id] and world.leaders. Nothing is kept twice.
   person.spouse, person.parents   the id of somebody in the same town, or '#' and a uid for anybody else
   leader.spouse, leader.parents   the id of another leader, or '#' and a uid for one of the townsfolk
   person.uid                      given to a person the first time somebody elsewhere is related to them. It never changes.
                                   A leader's uid is the leader's id
   person.dead, person.diedAt      no longer alive, and when that was (hours on the world's clock). The record stays for the family tree
   Before people are taken out of a town call Kin.leave(town, people), and once they are in the next one Kin.arrive(town, people). */
'use strict';
(function (MA) {
  const U = MA.util, L = MA.Leaders, F = MA.Folk, C = MA.Characters;
  const K = MA.Kin = {};
  const far = (ref) => typeof ref === 'string' && ref[0] === '#';
  const uidOf = (rec, leader) => (leader ? rec.id : rec.uid || (rec.uid = U.uid('pn')));
  const all = (folk) => (folk && folk.who ? Object.values(folk.who) : []);

  // ---------------------------------------------------------------- everybody, and who belongs to whom
  // people on the road, or waiting for a home in a new place: any { people: [...] } inside these
  const travelling = (x, out = [], n = 0) => { if (!x || typeof x !== 'object' || n > 7) return out; if (Array.isArray(x.people) && x.people.some((p) => p && p.name && p.id)) out.push(x.people); else for (const k in x) travelling(x[k], out, n + 1); return out; };
  /* A picture of all families at this moment. Make a new one after every change.
     node = { key, rec, leader, t, s, away, road }      key: '<settlement id>/<person id>', 'L/<leader id>' or '#<uid>' for someone on the road */
  K.graph = (w) => {
    const nodes = new Map(), byUid = new Map(), G = { nodes, spouse: new Map(), parents: new Map(), kids: new Map() };
    const put = (n) => { if (nodes.has(n.key)) return; nodes.set(n.key, n); if (n.leader) byUid.set(n.rec.id, n); else if (n.rec.uid) byUid.set(n.rec.uid, n); };
    for (const s of w.settlements) {
      const t = s.townId && w.towns[s.townId]; if (t) { for (const p of all(t.folk)) put({ key: s.id + '/' + p.id, rec: p, t, s, home: t.folk.who }); if (t.away) for (const p of all(t.away.folk)) put({ key: s.id + '/' + p.id, rec: p, t, s, away: true, home: t.away.folk.who }); }
      for (const ls of travelling(s.newcomers)) { const home = {}; for (const p of ls) home[p.id] = p; for (const p of ls) put({ key: '#' + uidOf(p), rec: p, s, road: true, home }); }
    }
    for (const ls of travelling(w.events)) { const home = {}; for (const p of ls) home[p.id] = p; for (const p of ls) put({ key: '#' + uidOf(p), rec: p, road: true, home }); }
    for (const l of L.list(w)) put({ key: 'L/' + l.id, rec: l, leader: true, s: L.settlement(w, l), t: null });
    const find = (n, ref) => { if (!ref) return null; if (far(ref)) return byUid.get(ref.slice(1)) || null; if (n.leader) return nodes.get('L/' + ref) || null; const q = n.home[ref]; return q ? (n.road ? byUid.get(q.uid) : nodes.get(n.s.id + '/' + ref)) || null : null; };
    for (const n of nodes.values()) {
      const sp = find(n, n.rec.spouse); if (sp && sp !== n) { G.spouse.set(n.key, sp); if (!G.spouse.has(sp.key)) G.spouse.set(sp.key, n); }
      const ps = (n.rec.parents || []).map((r) => find(n, r)).filter((q) => q && q !== n); if (!ps.length) continue; G.parents.set(n.key, ps); for (const q of ps) { if (!G.kids.has(q.key)) G.kids.set(q.key, []); G.kids.get(q.key).push(n); }
    }
    return G;
  };
  const up = (G, n) => G.parents.get(n.key) || [], down = (G, n) => G.kids.get(n.key) || [];
  // [[node, 'spouse' | 'parent' | 'child' | 'sibling' | 'grandparent' | 'grandchild'], ...]
  K.of = (G, n) => {
    const out = new Map(), add = (q, k) => { if (q && q !== n && !out.has(q)) out.set(q, k); }; add(G.spouse.get(n.key), 'spouse'); up(G, n).forEach((q) => add(q, 'parent')); down(G, n).forEach((q) => add(q, 'child'));
    up(G, n).forEach((p) => down(G, p).forEach((q) => add(q, 'sibling'))); up(G, n).forEach((p) => up(G, p).forEach((q) => add(q, 'grandparent'))); down(G, n).forEach((p) => down(G, p).forEach((q) => add(q, 'grandchild'))); return [...out];
  };
  // everybody joined to someone by blood or marriage, nearest first
  K.clan = (G, n, most = 90) => { const seen = new Set([n]), todo = [n]; while (todo.length && seen.size < most) { const q = todo.shift(); for (const z of [G.spouse.get(q.key), ...up(G, q), ...down(G, q)]) if (z && !seen.has(z)) { seen.add(z); todo.push(z); } } return seen; };

  // 0 man, 1 woman, -1 neither or not known
  K.formOf = (n) => { if (n.leader) return n.rec.form < 2 && L.rank(n.rec).titles.length > 1 ? n.rec.form || 0 : -1; const f = (n.rec.life || {}).form; return f != null ? f : C.ofName(n.rec.name).form; };
  const WORDS = { spouse: ['Husband', 'Wife', 'Spouse'], parent: ['Father', 'Mother', 'Parent'], child: ['Son', 'Daughter', 'Child'], sibling: ['Brother', 'Sister', 'Sibling'], grandparent: ['Grandfather', 'Grandmother', 'Grandparent'], grandchild: ['Grandson', 'Granddaughter', 'Grandchild'] };
  K.word = (n, kind) => { const f = K.formOf(n); return WORDS[kind][f < 0 ? 2 : f]; };

  // ---------------------------------------------------------------- making and undoing ties
  // how `a` writes down `b`
  const refOf = (a, b) => ((a.leader && b.leader) || (!a.leader && !b.leader && a.home === b.home) ? b.rec.id : '#' + uidOf(b.rec, b.leader));
  const isRef = (a, b, ref) => !!ref && (ref === '#' + (b.leader ? b.rec.id : b.rec.uid) || (!far(ref) && ref === refOf(a, b)));
  const above = (G, n, q, i = 0) => i < 40 && up(G, n).some((p) => p === q || above(G, p, q, i + 1));
  const unwed = (G, n) => { const q = G.spouse.get(n.key); if (q) { delete q.rec.spouse; delete n.rec.spouse; } };
  // makes b the 'spouse', 'child' or 'parent' of a. Returns what stands in the way, or ''
  K.link = (w, a, b, kind) => {
    const G = K.graph(w); a = G.nodes.get(a.key); b = G.nodes.get(b.key); if (!a || !b || a === b) return 'That is not possible.'; if (kind === 'parent') { [a, b] = [b, a]; kind = 'child'; }
    if (above(G, a, b)) return `${b.rec.name} is already an ancestor of ${a.rec.name}.`; if (kind === 'spouse' && above(G, b, a)) return `${a.rec.name} is already an ancestor of ${b.rec.name}.`;
    if (kind === 'spouse') { unwed(G, a); unwed(G, b); a.rec.spouse = refOf(a, b); b.rec.spouse = refOf(b, a); return ''; }
    if (up(G, b).includes(a)) return ''; if (up(G, b).length > 1) return `${b.rec.name} already has two parents.`; if (a.leader && b.leader) return L.linkFamily(w, a.rec, b.rec, 'child');
    b.rec.parents = (b.rec.parents || []).concat(refOf(b, a)); const m = G.spouse.get(a.key); if (m && up(G, b).length < 1 && m !== b && !above(G, m, b)) b.rec.parents.push(refOf(b, m)); return '';
  };
  K.cut = (a, b) => { for (const [x, y] of [[a, b], [b, a]]) { if (isRef(x, y, x.rec.spouse)) delete x.rec.spouse; if (x.rec.parents) x.rec.parents = x.rec.parents.filter((r) => !isRef(x, y, r)); } };

  // ---------------------------------------------------------------- moving house, and dying
  // ties between those who go and those who stay become '#uid' on both sides; places in the old town are forgotten
  K.leave = (t, people) => {
    const who = (t.folk || {}).who || {}, going = new Set(people), loose = (p) => { for (const k of ['spouse', 'parents']) { const fix = (ref) => { const q = !far(ref) && who[ref]; return q && going.has(q) !== going.has(p) ? '#' + uidOf(q) : ref; }; if (k === 'spouse' ? p.spouse : p.parents) p[k] = k === 'spouse' ? fix(p.spouse) : p.parents.map(fix); } };
    for (const p of new Set([...Object.values(who), ...people])) loose(p);
    for (const p of people) { uidOf(p); const l = p.life || (p.life = {}); if (l.seed == null) l.seed = K.seed(t, p); if (l.tasks) for (const q of l.tasks) delete q.at; }
  };
  // and back to plain ids for relatives who are now in the same town
  K.arrive = (t) => { const ps = all(t.folk), at = new Map(ps.filter((p) => p.uid).map((p) => ['#' + p.uid, p.id])), near = (r) => at.get(r) || r; for (const p of ps) { if (p.spouse) p.spouse = near(p.spouse); if (p.parents) p.parents = p.parents.map(near); } };
  // what a person's own habits are worked out from. It stays the same for life
  K.seed = (t, p) => ((p.life || {}).seed != null ? p.life.seed : U.hashStr((t ? t.id : '') + p.id));
  K.die = (w, n, dead) => {
    const p = n.rec; if (n.leader) return; if (!dead) { delete p.dead; delete p.diedAt; return; } p.dead = true; p.diedAt = Math.floor((w.war && w.war.hours) || 0);
    if (n.t && !n.away) { const x = F.whereIs(n.t, p); if (x && x.o) x.fl.objects.splice(x.fl.objects.indexOf(x.o), 1); K.handOver(n.t, p); } p.home = p.work = p.at = ''; delete p.runs;
  };
  // the buildings someone owned or ran go to the family, or to someone who lives or works there
  K.handOver = (t, p) => {
    const ls = all(t.folk).filter((q) => q !== p && !q.dead && q.age !== 'child'), kin = new Set(F.kinOf(t.folk, p).map(([q]) => q));
    for (const b of t.objects) { if (b.kind !== 'building' || b.owner !== p.name) continue; const near = ls.filter((q) => q.home === b.id || q.work === b.id), next = near.find((q) => kin.has(q)) || near[0]; if (p.runs === b.id && next) { next.runs = b.id; next.work = b.id; } K.rename(b, p.name, next ? next.name : ''); }
  };
  // a new owner's name, also where a building's own texts mention the old one
  K.rename = (b, was, now) => {
    if (b.owner === was) b.owner = now; if (!was) return; const [a, z] = [was.split(' ')[0], was.split(' ').pop()], [c, y] = [now.split(' ')[0], now.split(' ').pop()]; if (!now) { if (b.npcs) b.npcs = b.npcs.split(was + ' and family').join('').split(was).join('someone new'); return; }
    for (const k of ['npcs', 'description', 'services', 'quests', 'name']) if (b[k]) b[k] = b[k].split(was).join(now); if (b.name) { if (b.name.startsWith(a + "'s ")) b.name = c + b.name.slice(a.length); else if (b.name.startsWith(z + ' ')) b.name = y + b.name.slice(z.length); }
  };
})(window.MA);
