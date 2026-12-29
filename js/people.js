/* D&D Map Builder - the Characters window: everybody in the world, townsfolk and leaders, with who they are, their family
   tree and their day. Opened with the NPCs button, from the sidebar, or by clicking somebody in the street.
   The records are the ones in folk.js and leaders.js (see kin.js); this file only shows and changes them. */
'use strict';
(function (MA) {
  const U = MA.util, K = MA.Kin, Y = MA.Life, F = MA.Folk, L = MA.Leaders, N = MA.NPCS, C = MA.Characters, LR = MA.LoreRules, S = MA.Species, UI = MA.ui, { h } = MA.dom;
  const P = MA.People = {}; const app = () => MA.app, world = () => MA.app.world, esc = U.esc;
  const icon = (n) => `<span class="pp-face" data-key="${U.esc(n.key)}">${MA.Faces ? MA.Faces.pic(n.rec) : MA.icon.svg(N.byIcon[n.rec.type] ? n.rec.type : 'meeple')}</span>`; // the key leads to the person: MA.People.person(key)
  const visible = (n) => app().dmMode || !(n.leader ? n.rec.hidden : false);
  const places = (t, ok) => t.objects.filter((b) => b.kind === 'building' && ok(b) && (app().dmMode || !b.hidden)).map((b) => [b.id, F.placeName(b)]).sort((a, b) => a[1].localeCompare(b[1]));
  const LIVABLE = (b) => !MA.NO_INTERIOR.includes(b.type), WORKABLE = (b) => !['cottage', 'wooden_house', 'stone_house', 'well', 'ancient_ruins', 'wall_section', 'ford'].includes(b.type), PLACE = (b) => !['wall_section', 'ancient_ruins'].includes(b.type);
  const roleOf = (n) => (n.rec.dead ? 'Dead' : n.leader ? L.role(world(), n.rec) : n.rec.age === 'elder' ? (n.rec.runs ? n.rec.role : 'Retired') : n.rec.role || 'Townsperson');
  const whereabouts = (n) => (n.road ? 'On the road' : n.away ? 'Moved away from ' + n.s.name : n.s ? n.s.name : 'No settlement');

  // ---------------------------------------------------------------- changing somebody
  let G = null, win = null, cur = null, tab = 'who', filter = { s: '', q: '' }, dayShown = null;
  const fresh = () => { G = K.graph(world()); return G; };
  const node = (key) => (G || fresh()).nodes.get(key);
  // every change goes through here: one step to undo in the place that is open, then everything is shown again
  const change = (f, quiet) => { const a = app(); a.ed.checkpoint(); const r = f(); a.changed(); fresh(); UI.refreshPanel(); a.requestRender(); if (win) { if (!quiet) win.page(); win.list(); } return r; };
  const real = (n) => { if (n.leader || !n.t || n.away) return null; const x = F.whereIs(n.t, n.rec); return x && x.o ? x : null; };
  const mine = (n) => { Y.mark(n); };
  const setText = (n, k, v) => { if (n.leader) { n.rec[k === 'desc' ? 'description' : 'notes'] = v; return; } mine(n); const x = real(n); if (x) { x.o[k === 'desc' ? 'description' : 'notes'] = v; delete n.rec.life[k]; } else n.rec.life[k] = v; };
  const setName = (n, v) => { const was = n.rec.name; if (!v || v === was) return; n.rec.name = v; if (n.leader) return; mine(n); const x = real(n); if (x) x.o.name = v; if (n.t && !n.away) for (const b of n.t.objects) if (b.kind === 'building' && b.owner === was) K.rename(b, was, v); };
  const setField = (n, o) => { Object.assign(n.rec, o); if (n.leader) return; mine(n); const x = real(n); if (x) { Object.assign(x.o, o); if (o.type) x.o.color = N.color(o.type); if ('species' in o) delete x.o.skin; } };
  // moves the character themselves to another building, with everything written about them
  const moveTo = (n, id) => { const x = real(n), b = n.t.objects.find((q) => q.id === id), was = x && x.o; if (x) x.fl.objects.splice(x.fl.objects.indexOf(was), 1); n.rec.at = b ? b.id : ''; if (b && b.interior) { const o = F.putIn(b.interior, b.interior.floors[0], n.rec); if (was) Object.assign(o, was, { x: o.x, y: o.y }); else Y.dress(o, n.rec); } else if (was) { mine(n); n.rec.life.desc = was.description; n.rec.life.notes = was.notes; if (was.skin) n.rec.life.skin = was.skin; } };
  const shelter = (t) => t.objects.find((b) => b.kind === 'building' && b.type === 'inn') || t.objects.find((b) => b.kind === 'building' && LIVABLE(b));
  const setHome = (n, id) => { const was = n.rec.home; n.rec.home = id; mine(n); const at = n.t.objects.some((b) => b.id === n.rec.at); if (!at || n.rec.at === was) moveTo(n, id || n.rec.work || (shelter(n.t) || {}).id || ''); };
  const setWork = (n, id) => { mine(n); n.rec.work = id; if (n.rec.runs && n.rec.runs !== id) delete n.rec.runs; };

  // somebody new. o: { name, people, form, family, age, role, type, home, work }
  const create = (t, s, o = {}) => {
    const w = world(), folk = t.folk || (t.folk = { n: 0, who: {}, done: {} }), r = U.rng((Math.random() * 1e9) | 0), was = C.here; C.here = s;
    try {
      const people = o.people || LR.pickPeople(r, s), form = o.form != null && o.form >= 0 ? o.form : r.int(0, 1), age = o.age || 'adult'; let role = o.role, type = o.type; if (!role) [role, type] = age === 'child' ? [r.pick(['Curious child', 'Errand runner']), 'baby-face'] : ['Townsperson', 'meeple'];
      if (!type) type = (Y.roles().find((q) => q[0] === role) || [0, 'meeple'])[1]; const home = o.home || '', p = { name: o.name || F.newName(folk, r, people, form, o.family), type, role, home, work: o.work || '', at: home || o.work || (shelter(t) || {}).id || '', age, life: { mine: 1 } };
      if (o.like && F.peopleOf(o.like) === people && o.like.species) { p.species = o.like.species; p.subrace = o.like.subrace; } else C.setPeople(p, people, r); if (o.name && C.readName(o.name).form < 0) p.life.form = form; p.id = 'p' + (++folk.n); folk.who[p.id] = p;
      const b = t.objects.find((q) => q.id === p.at); if (b && b.interior) Y.dress(F.putIn(b.interior, b.interior.floors[0], p), p); return s.id + '/' + p.id;
    } finally { C.here = was; void w; }
  };
  // a new relative of the same people, in the same home. Returns their key, or what stands in the way
  const relative = (n, kind) => {
    const w = world(); if (n.leader) { const x = L.addFamily(w, n.rec, kind); return x ? 'L/' + x.id : null; }
    const p = n.rec, f = K.formOf(n), mate = kind === 'parent' && (G.parents.get(n.key) || [])[0], sf = mate ? K.formOf(mate) : f, family = String(p.name).split(' ').slice(1).join(' '); return create(n.t, n.s, { people: F.peopleOf(p), like: p, family: family || undefined, home: p.home, age: kind === 'child' ? 'child' : kind === 'parent' ? 'elder' : p.age, form: kind === 'spouse' || mate ? (sf >= 0 ? 1 - sf : undefined) : undefined });
  };
  P.create = create;

  // ---------------------------------------------------------------- small parts
  const field = (label, el, cls) => h('label', { class: 'fld' + (cls ? ' ' + cls : '') }, h('span', {}, label), el);
  const select = (opts, value, on) => { const s = h('select', {}, opts.map(([k, t]) => h('option', { value: k, selected: String(k) === String(value) }, t))); s.addEventListener('change', () => on(s.value)); return s; };
  const text = (value, on, extra) => { const i = h('input', Object.assign({ type: 'text', value: value || '' }, extra)); i.addEventListener('change', () => on(i.value.trim())); return i; };
  const area = (value, on, rows, ph) => { const i = h('textarea', { rows, placeholder: ph || '' }); i.value = value || ''; i.addEventListener('change', () => on(i.value)); return i; };
  const chips = (label, all, now, on) => { const box = h('div', { class: 'pp-chips' }, now.map((q) => h('span', { class: 'pp-chip' }, q, h('button', { type: 'button', title: 'Remove', 'aria-label': 'Remove ' + q, onclick: () => on(now.filter((z) => z !== q)) }, '✕')))), i = h('input', { type: 'text', list: 'pp-l-' + label.replace(/\W/g, ''), placeholder: 'Add…', 'aria-label': 'Add: ' + label }); i.addEventListener('change', () => { const v = i.value.trim(); if (v && !now.includes(v)) on(now.concat(v)); }); box.append(i, h('datalist', { id: 'pp-l-' + label.replace(/\W/g, '') }, all.filter((q) => !now.includes(q)).map((q) => h('option', { value: q })))); return h('div', { class: 'fld pp-wide' }, h('span', {}, label), box); };
  const doing = (n) => { if (n.leader ? !(n.s && n.s.townId) : !n.t || n.away || n.rec.dead) return null; const t = n.t || world().towns[n.s.townId], x = t && Y.town(t, n.s), m = x && x.byKey.get(n.key); return m ? { t, p: Y.where(t, n.s, m, Y.now()), n: m } : null; };

  // ---------------------------------------------------------------- page: who they are
  const whoPage = (n) => {
    const p = n.rec, life = Y.of(n, G), box = h('div', { class: 'pp-form' }), o = n.leader ? p : Y.token(n.t, n), set = (k) => (v) => change(() => Y.set(n, k, v));
    box.append(field('Name', text(p.name, (v) => change(() => setName(n, v)))));
    if (n.leader) box.append(field('Rank', h('div', { class: 'pp-static' }, L.role(world(), p))));
    else {
      const roles = Y.roles(); if (!roles.some((q) => q[0] === p.role)) roles.unshift([p.role, p.type]);
      box.append(field('Job', select(roles.map((q) => [q[0], q[0]]), p.role, (v) => change(() => { const face = (roles.find((q) => q[0] === v) || [])[1]; setField(n, Object.assign({ role: v }, face && !((N.roles[p.type] || []).includes(v)) ? { type: face } : {})); }))));
      box.append(field('Stage of life', select([['child', 'Child'], ['adult', 'Adult'], ['elder', 'Elder']], p.age, (v) => change(() => { mine(n); p.age = v; }))), field('Age in years', text(life.years || '', (v) => change(() => Y.set(n, 'years', /^\d+$/.test(v) ? +v : v)), { placeholder: 'Not set' })));
      box.append(field('Called', select([[-1, 'They'], [1, 'She'], [0, 'He']], K.formOf(n), (v) => change(() => Y.set(n, 'form', +v)))));
    }
    const portraits = h('select', {}, N.selectOpts().map((g) => h('optgroup', { label: g.group }, g.items.map(([k, t]) => h('option', { value: k, selected: k === p.type }, t))))); portraits.addEventListener('change', () => change(() => setField(n, { type: portraits.value }))); box.append(field('Portrait', portraits));
    const now = S.forNpc(p), sp = now && S.get(now.id), kinds = h('select', { html: S.optionsHtml(p.species === 'none' ? 'none' : now ? now.id : 'none', true, 'None / creature') }); kinds.addEventListener('change', () => change(() => { const q = S.get(kinds.value); setField(n, { species: kinds.value, subrace: q && q.subraces && q.subraces.length ? q.subraces[0].id : '' }); S.keepInWorld(kinds.value); })); box.append(field('Species', kinds));
    if (sp && sp.subraces && sp.subraces.length) box.append(field(sp.subLabel || 'Subrace / lineage', select(sp.subraces.map((q) => [q.id, q.name]), now.sub, (v) => change(() => setField(n, { species: now.id, subrace: v })))));
    if (!n.leader && n.t && !n.away && !p.dead) box.append(field('Lives at', select([['', 'No home']].concat(places(n.t, LIVABLE)), p.home, (v) => change(() => setHome(n, v)))), field('Works at', select([['', 'Nowhere in particular']].concat(places(n.t, WORKABLE)), p.work, (v) => change(() => setWork(n, v)))));
    const dm = app().dmMode, tick = (label, on, k) => h('label', { class: 'pp-tick' }, h('input', { type: 'checkbox', checked: !!on, onchange: (e) => { const v = e.target.checked; change(() => Y.set(n, k, v)); } }), label);
    if (dm) { const sides = Object.keys(Y.SIDES).filter((k) => Y.sideExists(k) || k === life.side); box.append(h('div', { class: 'fld' }, h('span', {}, 'Nature'), select(Object.entries(Y.NATURES), life.nature, set('nature')), tick('Hides it and seems pleasant', life.hides, 'hides')), h('div', { class: 'fld' }, h('span', {}, 'Hidden side'), select([['', 'None']].concat(sides.map((k) => [k, Y.SIDES[k].label])), life.side, (v) => change(() => { Y.set(n, 'side', v); n.rec.life.side = v; })), life.side ? tick('Everybody knows', life.known, 'known') : null)); }
    else box.append(field('Nature', h('div', { class: 'pp-static' }, Y.manner(life, false)), 'pp-wide'));
    box.append(chips('Personality', Y.TRAITS, life.traits, set('traits')), chips('Interests', Object.keys(Y.LIKES), life.likes, set('likes')), chips('Dislikes', Y.DISLIKES, life.dislikes, set('dislikes')));
    box.append(field('What they want', text(life.goal, set('goal')), 'pp-wide'), field('Looks and habits', area(o && o.description, (v) => change(() => setText(n, 'desc', v), true), 2), 'pp-wide')); if (app().dmMode) box.append(field('Secrets (DM only)', area(o && o.notes, (v) => change(() => setText(n, 'notes', v), true), 2), 'pp-wide'));
    const acts = []; if (n.leader) acts.push({ label: 'Rank, realm and land…', icon: 'crown', action: async () => { await win.close(); L.open(p.id); } });
    else if (!n.away && !n.road) acts.push({ label: p.dead ? 'Bring back to life' : 'Mark as dead', icon: 'tombstone', action: async () => { if (!p.dead && !(await MA.dom.confirm(`Is ${p.name} dead?`, 'They leave their home and work and stay in the family tree.', 'Mark as dead'))) return; change(() => { mine(n); K.die(world(), n, !p.dead); if (!p.dead) { const kin = K.of(K.graph(world()), n).map((q) => q[0]).find((q) => q.s === n.s && !q.leader && q.rec.home); setHome(n, kin ? kin.rec.home : ''); } }); } }, { label: 'Remove', icon: 'trash-can', action: async () => { if (!(await MA.dom.confirm(`Remove ${p.name}?`, 'They disappear from the settlement and from the family tree.', 'Remove'))) return; cur = null; change(() => { const x = real(n); if (x) x.fl.objects.splice(x.fl.objects.indexOf(x.o), 1); K.handOver(n.t, p); delete n.t.folk.who[p.id]; }); } });
    box.append(h('div', { class: 'pp-wide' }, UI.buttons(acts))); return box;
  };

  // ---------------------------------------------------------------- page: the family tree
  const BW = 136, BH = 54, GX = 18, GY = 48;
  const layout = (n) => {
    const clan = [...K.clan(G, n, 70)].filter(visible), inC = new Set(clan), gen = new Map([[n, 0]]), todo = [n]; while (todo.length) { const q = todo.shift(), g = gen.get(q); for (const [z, d] of [[G.spouse.get(q.key), 0], ...(G.parents.get(q.key) || []).map((z) => [z, -1]), ...(G.kids.get(q.key) || []).map((z) => [z, 1])]) if (z && inC.has(z) && !gen.has(z)) { gen.set(z, g + d); todo.push(z); } }
    const rows = [...new Set(gen.values())].sort((a, b) => a - b).map((g) => clan.filter((q) => gen.get(q) === g)), at = new Map(); const kidsOf = (u) => [...new Set(u.flatMap((q) => G.kids.get(q.key) || []))].filter((q) => inC.has(q)), parentsOf = (u) => u.flatMap((q) => G.parents.get(q.key) || []).filter((q) => inC.has(q));
    const mid = (ls) => ls.reduce((a, q) => a + at.get(q) + BW / 2, 0) / ls.length, width = (u) => u.length * BW + (u.length - 1) * GX;
    const units = rows.map((row) => { const seen = new Set(), out = []; for (const q of row) { if (seen.has(q)) continue; seen.add(q); const m = G.spouse.get(q.key), u = [q]; if (m && inC.has(m) && !seen.has(m) && gen.get(m) === gen.get(q)) { seen.add(m); if (!(G.parents.get(q.key) || []).length && (G.parents.get(m.key) || []).length) u.unshift(m); else u.push(m); } out.push(u); } return out; });
    // brothers and sisters next to each other, in the order of their parents
    const spread = (us, want) => { const ls = us.map((u, i) => [want(u, i), u]).sort((a, b) => a[0] - b[0]); let x = -Infinity; const xs = ls.map(([c, u]) => { const l = Math.max(c - width(u) / 2, x); x = l + width(u) + GX * 1.6; return l; }); let off = 0; ls.forEach(([c, u], i) => { off += c - (xs[i] + width(u) / 2); }); off /= ls.length || 1; ls.forEach(([, u], i) => u.forEach((q, k) => at.set(q, xs[i] + off + k * (BW + GX)))); return ls.map((q) => q[1]); };
    units.forEach((us, g) => { units[g] = spread(us, (u, i) => { const ps = g ? parentsOf(u).filter((q) => at.has(q)) : []; return ps.length ? mid(ps) + i * 0.01 : i * (BW + GX) * 2; }); });
    for (let pass = 0; pass < 6; pass++) { for (let g = units.length - 2; g >= 0; g--) units[g] = spread(units[g], (u) => { const ks = kidsOf(u); return ks.length ? mid(ks) : mid(u); }); for (let g = 1; g < units.length; g++) units[g] = spread(units[g], (u) => { const ps = parentsOf(u); return ps.length ? mid(ps) : mid(u); }); }
    const left = Math.min(...at.values()), pos = new Map(); units.forEach((us, g) => us.forEach((u) => u.forEach((q) => pos.set(q, [at.get(q) - left + 12, g * (BH + GY) + 12])))); return { pos, w: Math.max(...at.values()) - left + BW + 24, h: units.length * (BH + GY) - GY + 24, inC };
  };
  const tree = (n) => {
    const T = layout(n), X = (q) => T.pos.get(q)[0], YY = (q) => T.pos.get(q)[1], d = [], done = new Set();
    for (const q of T.pos.keys()) {
      const m = G.spouse.get(q.key); if (m && T.pos.has(m) && !done.has(m)) { done.add(q); const [a, b] = X(q) < X(m) ? [q, m] : [m, q]; if (YY(a) === YY(b)) d.push(`M${X(a) + BW} ${YY(a) + BH / 2 - 2}H${X(b)}M${X(a) + BW} ${YY(a) + BH / 2 + 2}H${X(b)}`); }
      const ps = (G.parents.get(q.key) || []).filter((z) => T.pos.has(z)); if (!ps.length) continue; const pair = ps.length > 1 && G.spouse.get(ps[0].key) === ps[1] && YY(ps[0]) === YY(ps[1]), y1 = YY(q);
      for (const src of pair ? [ps] : ps.map((z) => [z])) { const cx = src.reduce((a, z) => a + X(z) + BW / 2, 0) / src.length, y0 = pair ? YY(src[0]) + BH / 2 + 2 : YY(src[0]) + BH, my = y1 - GY / 2; d.push(`M${cx} ${y0}V${my}H${X(q) + BW / 2}V${y1}`); }
    }
    const el = h('div', { class: 'pp-tree', tabindex: '0', 'aria-label': 'Family tree of ' + n.rec.name }), inner = h('div', { style: { width: T.w + 'px', height: T.h + 'px' }, html: `<svg width="${T.w}" height="${T.h}" aria-hidden="true"><path d="${d.join('')}"/></svg>` });
    for (const [q, [x, y]] of T.pos) inner.appendChild(h('button', { type: 'button', class: 'pp-node' + (q === n ? ' on' : '') + (q.rec.dead || (q.leader && L.gone(q.rec)) ? ' dead' : ''), style: { left: x + 'px', top: y + 'px' }, title: [q.rec.name, roleOf(q), whereabouts(q)].join(' · '), onclick: () => win.go(q.key), html: icon(q) + `<span><b>${esc(q.rec.name)}</b><small>${esc(roleOf(q))}</small></span>` }));
    el.appendChild(inner); setTimeout(() => { el.scrollLeft = X(n) + BW / 2 - el.clientWidth / 2; el.scrollTop = YY(n) + BH / 2 - el.clientHeight / 2; }, 0); return el;
  };
  const familyPage = (n) => {
    const box = h('div', {}), kin = K.of(G, n).filter(([q]) => visible(q)); box.appendChild(tree(n)); if (kin.length === 0) box.appendChild(h('p', { class: 'hint' }, `${n.rec.name} has no family yet. Add somebody below.`));
    if (n.road || n.away) return box; const near = new Set(kin.map((q) => q[0])), byLabel = new Map(); for (const q of G.nodes.values()) { if (q === n || near.has(q) || !visible(q) || q.road || q.away) continue; let l = `${q.rec.name}, ${roleOf(q)}, ${whereabouts(q)}`; while (byLabel.has(l)) l += ' '; byLabel.set(l, q); }
    const kind = h('select', { 'aria-label': 'Relation' }, [['spouse', 'Spouse'], ['child', 'Child'], ['parent', 'Parent'], ['sibling', 'Brother or sister']].map(([k, t]) => h('option', { value: k, selected: k === (G.spouse.has(n.key) ? 'child' : 'spouse') }, t))), who = h('input', { type: 'text', list: 'pp-everyone', placeholder: 'Someone new, or type a name', 'aria-label': 'Who' });
    const all = [...byLabel.keys()].sort((a, b) => (byLabel.get(b).s === n.s) - (byLabel.get(a).s === n.s) || a.localeCompare(b)), offer = h('datalist', { id: 'pp-everyone' }); const suggest = () => { const q = who.value.trim().toLowerCase(); offer.replaceChildren(...all.filter((l) => l.toLowerCase().includes(q)).slice(0, 60).map((l) => h('option', { value: l }))); }; who.addEventListener('input', suggest); suggest();
    const add = () => {
      const v = who.value.trim(), k = kind.value, there = v && (byLabel.get(who.value) || byLabel.get(v) || [...byLabel.values()].find((q) => q.rec.name.toLowerCase() === v.toLowerCase())); if (v && !there) { MA.dom.toast(`Nobody is called ${v}. Leave it empty to add someone new.`); return; } const ps = G.parents.get(n.key) || [];
      if (k === 'sibling' && !ps.length) { MA.dom.toast('Add a parent first. Brothers and sisters share one.'); return; } if (k === 'parent' && ps.length > 1) { MA.dom.toast(n.rec.name + ' already has two parents.'); return; }
      const no = change(() => { const w = world(), to = k === 'sibling' ? ps[0] : n, how = k === 'sibling' ? 'child' : k; let q = there; if (!q) { const key = relative(to, how); if (!key) return 'That is not possible.'; q = K.graph(w).nodes.get(key); if (to.leader) return ''; } return K.link(w, to, q, how); }); if (no) MA.dom.toast(no);
    };
    box.appendChild(h('div', { class: 'pp-add' }, h('b', {}, 'Add to the family'), kind, who, offer, h('button', { type: 'button', class: 'btn primary', onclick: add }, 'Add')));
    const ties = kin.filter(([, k]) => ['spouse', 'parent', 'child'].includes(k)); if (ties.length) box.appendChild(h('div', { class: 'pp-ties' }, ties.map(([q, k]) => h('span', { class: 'pp-chip' }, `${K.word(q, k)}: ${q.rec.name}`, h('button', { type: 'button', title: 'Not family', 'aria-label': `${q.rec.name} is not family`, onclick: () => change(() => K.cut(n, q)) }, '✕')))));
    return box;
  };

  // ---------------------------------------------------------------- page: their day
  const dayPage = (n) => {
    const box = h('div', {}), d = doing(n); if (!d) { box.appendChild(h('p', { class: 'hint' }, n.rec.dead ? `${n.rec.name} is dead.` : n.leader && n.rec.army ? `${n.rec.name} is with the army.` : `${n.rec.name} has no home in a settlement with a plan, so there is no day to show.`)); return box; }
    const now = Y.now(), today = Math.floor(now / 24), day = dayShown == null ? today : dayShown, hr = now - day * 24, x = Y.town(d.t, n.s), segs = Y.day(d.t, n.s, d.n, day), life = Y.of(n, G); const turn = (by) => { dayShown = Math.max(0, day + by); win.page(); };
    box.appendChild(h('div', { class: 'pp-dayhead' }, h('button', { type: 'button', class: 'btn', 'aria-label': 'The day before', disabled: !day, onclick: () => turn(-1) }, '◂'), h('b', {}, `Day ${day + 1}${day === today ? ', today' : ''}${Y.isRest(day) ? ', a day of rest' : ''}`), h('button', { type: 'button', class: 'btn', 'aria-label': 'The day after', onclick: () => turn(1) }, '▸')));
    const list = h('ul', { class: 'pp-day' }); for (const q of segs) { const state = q.b <= hr ? 'done' : q.a <= hr ? 'now' : 'later', b = x.at.get(q.at); list.appendChild(h('li', { class: state + (q.kind === 'own' ? ' own' : '') }, h('i', { title: { done: 'Done', now: 'Doing it now', later: 'Still to do' }[state] }, { done: '✓', now: '▶', later: '○' }[state]), h('time', {}, Y.clock(q.a)), h('span', {}, h('b', {}, q.what), h('small', {}, [b ? F.placeName(b) : '', q.secret ? 'only the DM sees this' : ''].filter(Boolean).join(' · '))), q.kind === 'own' ? h('button', { type: 'button', title: 'Remove this task', 'aria-label': 'Remove ' + q.what, onclick: () => change(() => Y.set(n, 'tasks', (n.rec.life.tasks || []).filter((z) => z.id !== q.id))) }, '✕') : null)); } box.appendChild(list);
    const what = h('input', { type: 'text', placeholder: 'e.g. Meet the smuggler', 'aria-label': 'Task' }), time = h('input', { type: 'time', value: '14:00', 'aria-label': 'Starts at' }), len = h('select', { 'aria-label': 'How long' }, [[0.5, 'half an hour'], [1, 'one hour'], [2, 'two hours'], [4, 'four hours'], [8, 'eight hours']].map(([k, t]) => h('option', { value: k, selected: k === 1 }, t))), at = h('select', { 'aria-label': 'Where' }, [['', 'At home']].concat(places(d.t, PLACE)).map(([k, t]) => h('option', { value: k }, t)));
    const hush = app().dmMode ? h('input', { type: 'checkbox' }) : null;
    const add = () => { const v = what.value.trim(); if (!v) { what.focus(); return; } const [a, b] = (time.value || '14:00').split(':'); change(() => Y.set(n, 'tasks', ((n.rec.life || {}).tasks || []).concat({ id: U.uid('tk'), h: +a + b / 60, len: +len.value, what: v, at: at.value, secret: hush && hush.checked ? 1 : undefined }))); };
    box.appendChild(h('div', { class: 'pp-add' }, h('b', {}, 'Add a task for every day'), what, time, len, at, hush ? h('label', { class: 'pp-tick' }, hush, 'Secret') : null, h('button', { type: 'button', class: 'btn primary', onclick: add }, 'Add')));
    box.appendChild(h('label', { class: 'pp-tick' }, h('input', { type: 'checkbox', checked: !!life.only, onchange: (e) => { const v = e.target.checked; change(() => Y.set(n, 'only', v ? 1 : '')); } }), 'Only the tasks I add, and no daily routine')); return box;
  };

  // goes to where somebody is at this moment
  P.show = async (n) => {
    const a = app(); if (win) await win.close(); if (a.mode === 'cave' || a.mode === 'battle' || (a.mode !== 'world' && a.townEd.stl !== n.s)) await a.exitToWorld(); if (a.mode === 'world') await a.enterTown(n.s); if (a.mode === 'world') return; const d = doing(fresh().nodes.get(n.key) || n); if (!d) return; const p = d.p;
    if (p.in) { if (a.mode === 'interior' && a.intEd.b.id === p.in.id) return; if (a.mode === 'interior') await a.exitToTown(); await a.enterBuilding(p.in); return; } if (a.mode === 'interior') await a.exitToTown(); if (p.x != null) a.animateCam(a.townEd.view, { x: p.x, y: p.y, z: Math.max(a.townEd.view.cam.z, 2.2) }, 500);
  };

  // ---------------------------------------------------------------- the window
  const newDialog = async (s0) => {
    const w = world(), homes = w.settlements.filter((s) => s.townId && w.towns[s.townId] && (!MA.SettlementFolk || MA.SettlementFolk.habitable(s))); if (!homes.length) { MA.dom.toast('Open a settlement first, so that it has houses to live in.'); return null; }
    let s = homes.includes(s0) ? s0 : homes[0]; const name = h('input', { type: 'text', placeholder: 'Leave empty for a fitting name' }), form = h('select', {}, [['', 'Either'], [1, 'Woman'], [0, 'Man']].map(([k, t]) => h('option', { value: k }, t))), people = h('select', {}, [['', 'Whoever fits']].concat(LR.peoples().filter((p) => LR.hasPeople(p.key)).map((p) => [p.key, p.name])).map(([k, t]) => h('option', { value: k }, t))), age = h('select', {}, [['adult', 'Adult'], ['child', 'Child'], ['elder', 'Elder']].map(([k, t]) => h('option', { value: k }, t))), role = h('select', {}, [['', 'Townsperson']].concat(Y.roles().filter((q) => q[0] !== 'Townsperson').map((q) => [q[0], q[0]])).map(([k, t]) => h('option', { value: k }, t))), home = h('select', {}), work = h('select', {});
    const fill = () => { const t = w.towns[s.townId]; F.settle(t, s); home.replaceChildren(...[['', 'No home']].concat(places(t, LIVABLE)).map(([k, q]) => h('option', { value: k }, q))); work.replaceChildren(...[['', 'Nowhere in particular']].concat(places(t, WORKABLE)).map(([k, q]) => h('option', { value: k }, q))); }; fill();
    const body = h('div', { class: 'pp-form' }, field('Settlement', select(homes.map((q) => [q.id, q.name]), s.id, (v) => { s = homes.find((q) => q.id === v); fill(); })), field('Name', name), field('Species', people), field('Man or woman', form), field('Stage of life', age), field('Job', role), field('Lives at', home), field('Works at', work));
    const ok = await MA.dom.modal({ title: 'New character', body, buttons: [{ label: 'Cancel', value: false }, { label: 'Create', primary: true, value: true }] }); if (!ok) return null; let key = null; change(() => { key = create(w.towns[s.townId], s, { name: name.value.trim(), people: people.value || undefined, form: form.value === '' ? undefined : +form.value, age: age.value, role: role.value || undefined, home: home.value, work: work.value }); }); return key;
  };
  // key: whom to show. which: 'who' | 'family' | 'day'
  P.open = (key, which) => {
    const w = world(); if (!w) return; if (Y.time.running) Y.time.pause(); fresh(); if (which) tab = which; dayShown = null; const a = app(), here = (a.mode === 'town' || a.mode === 'interior') && a.townEd.stl; if (win) { win.go(key); return; } filter = { s: here ? here.id : '', q: '' }; cur = key || null;
    const rows = h('div', { class: 'pp-rows' }), page = h('div', { class: 'pp-page' }), count = h('small', { class: 'pp-count' }), withPlan = w.settlements.filter((s) => s.townId && w.towns[s.townId]).sort((p, q) => p.name.localeCompare(q.name)); let done = null;
    const pick = select([['', 'Everywhere'], ['L', 'Leaders']].concat(withPlan.map((s) => [s.id, s.name])), filter.s, (v) => { filter.s = v; self.list(); }), find = h('input', { type: 'search', placeholder: 'Search by name or job', 'aria-label': 'Search' }); pick.setAttribute('aria-label', 'Settlement'); find.addEventListener('input', () => { filter.q = find.value.trim().toLowerCase(); self.list(); });
    const self = {
      list() {
        const ls = [...G.nodes.values()].filter((n) => visible(n) && (!filter.s || (filter.s === 'L' ? n.leader : n.s && n.s.id === filter.s)) && (!filter.q || `${n.rec.name} ${roleOf(n)} ${n.s ? n.s.name : ''}`.toLowerCase().includes(filter.q))).sort((p, q) => !!q.leader - !!p.leader || String(p.rec.name).localeCompare(String(q.rec.name))); const top = rows.scrollTop;
        rows.replaceChildren(...ls.slice(0, 200).map((n) => h('button', { type: 'button', class: 'pp-row' + (n.key === cur ? ' on' : '') + (n.rec.dead ? ' dead' : ''), onclick: () => self.go(n.key), html: icon(n) + `<span><b>${esc(n.rec.name)}</b><small>${esc([roleOf(n), filter.s === '' || filter.s === 'L' ? whereabouts(n) : ''].filter(Boolean).join(' · '))}</small></span>` }))); rows.scrollTop = top; count.textContent = ls.length > 200 ? `Showing 200 of ${ls.length}. Search to find the others.` : ls.length === 1 ? '1 character' : ls.length ? ls.length + ' characters' : withPlan.length ? 'Nobody found.' : 'Open a settlement, and its people appear here.';
      },
      page() {
        const n = cur && node(cur); page.replaceChildren(); if (!n) { page.appendChild(h('p', { class: 'hint pp-none' }, 'Choose somebody on the left, or create a new character.')); return; } const d = doing(n), p = n.rec;
        page.appendChild(h('div', { class: 'pp-head' }, h('span', { class: 'p-ico', html: icon(n) }), h('div', {}, h('b', {}, n.leader ? L.fullName(p) : p.name), h('small', {}, [roleOf(n), whereabouts(n)].join(' · ')), d && d.p.q ? h('small', { class: 'pp-now' }, `${Y.clock(Y.now())}: ${Y.say(d.p)}${d.p.in || d.p.out ? ', ' + F.placeName(d.p.in || d.p.out) : ''}`) : null), d ? h('button', { type: 'button', class: 'btn', onclick: () => P.show(n) }, 'Go to them') : null, MA.Talk && !MA.Talk.cannot(n) ? h('button', { type: 'button', class: 'btn', title: 'One of the party talks to them', onclick: async () => { await win.close(); MA.Talk.open(n.key); } }, 'Talk to them') : null));
        page.appendChild(h('div', { class: 'pp-tabs', role: 'tablist' }, [['who', 'Character'], ['family', 'Family tree'], ['day', 'Their day']].map(([k, t]) => h('button', { type: 'button', role: 'tab', 'aria-selected': tab === k ? 'true' : 'false', class: tab === k ? 'on' : '', onclick: () => { tab = k; self.page(); } }, t)))); page.appendChild({ who: whoPage, family: familyPage, day: dayPage }[tab](n)); if (tab === 'who' && MA.Known) page.querySelector('.pp-tabs').after(MA.Known.ticks(p));
      },
      go(k) { cur = k; dayShown = null; self.list(); self.page(); const on = rows.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' }); }, close: null,
    };
    const body = h('div', { class: 'pp' }, h('div', { class: 'pp-side' }, pick, find, rows, count, UI.buttons([{ label: 'New character', icon: 'meeple', primary: true, action: async () => { const k = await newDialog(withPlan.find((s) => s.id === filter.s) || here); if (k) { tab = 'who'; self.go(k); } } }, { label: 'Who turns up where…', icon: 'wooden-door', action: async () => { await self.close(); MA.NPCRules.manager(); } }])), page);
    win = self; self.list(); self.page(); const shut = MA.dom.modal({ title: 'Characters', body, wide: true, onOpen: (box, close) => { box.classList.add('pp-modal'); done = close; const on = rows.querySelector('.on'); if (on) on.scrollIntoView({ block: 'center' }); }, buttons: [{ label: 'Close', primary: true, value: true }] }).then(() => { win = null; }); self.close = () => { done(true); return shut; };
  };

  // ---------------------------------------------------------------- in the sidebar
  const keyOf = (ed, o) => (o.leaderId ? 'L/' + o.leaderId : o.person && ed.stl && ed.town && ed.town.folk && ed.town.folk.who[o.person] ? ed.stl.id + '/' + o.person : null);
  const links = (key) => h('div', { class: 'ld-sec pp-sec' }, h('div', { class: 'form-h' }, 'Character'), UI.buttons([{ label: 'Personality', icon: 'meeple', action: () => P.open(key, 'who') }, { label: 'Family tree', icon: 'family-house', action: () => P.open(key, 'family') }, { label: 'Their day', icon: 'sun', action: () => P.open(key, 'day') }]));
  const hereNow = (ed, b) => {
    const x = Y.town(ed.town, ed.stl), hours = Y.now(), ls = []; for (const n of x.people) { if (!visible(n)) continue; const p = Y.where(ed.town, ed.stl, n, hours); if ((p.in || p.out) === b) ls.push([n, p]); }
    return h('div', { class: 'ld-sec pp-sec' }, h('div', { class: 'form-h' }, `Here at ${Y.clock(hours)}`), ls.length ? ls.slice(0, 12).map(([n, p]) => h('button', { type: 'button', class: 'ld-row', onclick: () => P.open(n.key, 'day'), html: icon(n) + `<span><b>${esc(n.rec.name)}</b><small>${esc(p.q.seg.what)}</small></span>` })) : h('p', { class: 'hint' }, 'None of the townsfolk are here at this hour.'), ls.length > 12 ? h('p', { class: 'hint' }, `And ${ls.length - 12} more.`) : null);
  };
  const props0 = UI.propsPanel;
  UI.propsPanel = function (ed) {
    const el = props0.apply(this, arguments); if (!ed || !ed.town || !ed.stl) return el; const o = ed.sel && ed.getSel && ed.getSel();
    try {
      if (ed.kind === 'interior' && o && o.kind === 'npc') { const key = keyOf(ed, o); if (key) { const head = el.querySelector(':scope > .p-head'); if (head) head.after(links(key)); } }
      else if (Y.on() && !el.classList.contains('ld-panel')) { const b = ed.kind === 'town' && o && ed.sel.type === 'obj' && o.kind === 'building' ? o : ed.kind === 'interior' && !o ? ed.b : null; if (b && ed.town.folk) el.insertBefore(hereNow(ed, b), el.querySelector(':scope > .fk-sec') || el.querySelector(':scope > .form')); }
    } catch (e) { console.error(e); } return el;
  };

  P.person = (key) => MA.Kin.graph(world()).nodes.get(key) || null; // { key, rec: the person or leader, leader, t: town, s: settlement }
  // its place in the Codex menu
  if (MA.Codex) MA.Codex.add({ key: 'people', label: 'People', note: 'Characters, families and daily lives', icon: 'meeple', order: 20, was: 'btn-npcs', open: () => P.open() });
})(window.MA);
