/* D&D Map Builder - what a journey involves
   Links.travel(w, s): journeys from a settlement that are quicker, or only possible, by changing between road and boat.
   Links.steps(w, s, j): any journey as the places it calls at and the ways between them. The magnifying glass in the travel list opens
   them, and the route is lit up on the map meanwhile. Loads after links-ui.js; the network itself is in links.js and sea-routes.js. */
'use strict';
(function (MA) {
  const Links = MA.Links, UI = MA.ui, { h } = MA.dom, { cumLen } = Links.poly; const app = () => MA.app; const CHANGE = 0.1; // days lost when going from road to boat or back

  // ---------------------------------------------------------------- journeys that change between road and boat
  // Each settlement counts as two places, one reached by road and one by water, so that changing there can cost time
  const search = (w, s, need) => {
    const net = Links.network(w), home = 's:' + s.id, dist = new Map(), prev = new Map(), done = new Set(), heap = new Links.Heap(), bare = (k) => (k.endsWith('|road') || k.endsWith('|boat') ? k.slice(0, -5) : k); for (const m of ['road', 'boat']) { dist.set(home + '|' + m, 0); heap.push(0, home + '|' + m); }
    while (heap.p.length) { const k = heap.pop(); if (done.has(k)) continue; done.add(k); const at = bare(k), town = at.startsWith('s:'), mode = town ? k.slice(-4) : ''; if (town && at !== home) { const t = Links.stlById(w, at.slice(2)); if (!t || t.noThrough) continue; } const gate = town && prev.has(k) && prev.get(k).e.gate;
      for (const e of net.nodes.get(at) || []) { if ((gate && e.gate) || (e.mode === 'boat' && e.fits != null && e.fits < need) || (e.sea && !need) || e.to === home) continue; const wait = town && at !== home && e.mode !== mode ? CHANGE : 0; if (at === home && e.mode !== mode) continue; const to = e.to.startsWith('s:') ? e.to + '|' + e.mode : e.to, v = dist.get(k) + e.days + wait; if (v < (dist.has(to) ? dist.get(to) : Infinity)) { dist.set(to, v); prev.set(to, { from: k, e, wait }); heap.push(v, to); } } }
    const out = new Map(); for (const t of w.settlements) { if (t === s) continue; const [k, days] = ['road', 'boat'].map((m) => ['s:' + t.id + '|' + m, dist.get('s:' + t.id + '|' + m)]).filter((q) => q[1] != null).sort((a, b) => a[1] - b[1])[0] || []; if (!k) continue;
      const path = []; for (let q = k; prev.has(q); q = prev.get(q).from) { const p = prev.get(q); path.unshift({ from: bare(p.from), to: bare(q), e: p.e, wait: p.wait }); } if (!path.some((p) => p.e.mode === 'road') || !path.some((p) => p.e.mode === 'boat')) continue;
      const way = path.map((p) => p.e).filter((e) => e.ln || e.sea), T = way.some((e) => e.sea) ? MA.SeaRoutes.tidy(way) : null, tolls = new Map(way.filter((e) => e.ln && +e.ln.toll).map((e) => [e.ln.id, +e.ln.toll]));
      out.set(t.id, { mode: 'mixed', path, days: days + (T ? T.days : 0), miles: path.reduce((a, p) => a + p.e.miles, 0) + (T ? T.miles : 0), sea: !!T, legs: T ? T.legs : way, via: path.filter((p) => p.from.startsWith('s:') && p.from !== home).map((p) => p.from.slice(2)), fits: Math.min(2, ...way.filter((e) => e.mode === 'boat').map((e) => (e.fits == null ? 2 : e.fits))), toll: [...tolls.values()].reduce((a, b) => a + b, 0) + Links.entryTolls(w, path.filter((p) => p.to.startsWith('s:')).map((p) => p.to.slice(2))) }); }
    return out; };
  // only the ones worth having: nowhere near as quick by road or by boat alone
  Links.travel = (w, s) => { const net = Links.network(w); if (!net.mixed) net.mixed = new Map(); if (net.mixed.has(s.id)) return net.mixed.get(s.id); const out = search(w, s, 0); for (const [id, j] of net.sea ? search(w, s, 1) : []) if (!out.has(id) || j.days < out.get(id).days) out.set(id, j);
    for (const m of ['road', 'boat']) for (const [id, j] of Links.journeys(w, s, m)) if (out.has(id) && j.days <= out.get(id).days * 1.05) out.delete(id); net.mixed.set(s.id, out); return out; };

  // ---------------------------------------------------------------- one journey, step by step
  // [{ to, change, wait, ways: [{ kind: 'road'|'river'|'sea', ln, miles, days, toll, notes }] }], one step for each place reached. change:
  // how people go on from the place before, where that differs from how they came
  Links.steps = (w, s, j) => {
    const steps = [], paid = new Set(); let ways = [], sea = [], quay = 0, change = '', wait = 0, came = ''; const last = () => ways[ways.length - 1];
    const land = () => { if (!sea.length) return; const q = MA.SeaRoutes.join(sea); ways.push({ kind: 'sea', miles: q.miles, days: q.days + quay, notes: [] }); sea = []; quay = 0; };
    for (const p of j.path) { const e = p.e; if (!ways.length && !sea.length && !quay && p.from.startsWith('s:')) { if (came && came !== e.mode) { change = e.mode; wait = p.wait || 0; } came = e.mode; }
      if (e.sea) sea.push(e); else { land(); if (e.ln) { let q = last(); const river = e.ln.kind === 'river'; if (!q || q.ln !== e.ln) ways.push((q = { kind: river ? 'river' : 'road', ln: e.ln, miles: 0, days: 0, notes: [], up: !!e.rev })); q.miles += e.miles; q.days += e.days; if (quay) { q.days += quay; quay = 0; } if (+e.ln.toll && !paid.has(e.ln.id)) { paid.add(e.ln.id); q.toll = +e.ln.toll; }
        const pts = Links.curve(e.ln); if (river) { const L = Links.limits(w, e.ln, e.s0, e.s1); q.fits = q.fits == null ? L.fits : Math.min(q.fits, L.fits); } else for (const c of Links.crossingsOn(w, e.ln, pts, cumLen(pts))) if (c.s >= e.s0 - 0.01 && c.s <= e.s1 + 0.01 && !q.notes.includes(c.m)) q.notes.push(c.m); }
        else if (e.quay) { if (p.from.startsWith('s:')) quay += e.days; else if (last()) last().days += e.days; } }
      if (p.to.startsWith('s:')) { land(); steps.push({ to: Links.stlById(w, p.to.slice(2)), ways, change, wait }); ways = []; quay = 0; change = ''; wait = 0; } }
    return steps; };

  // ---------------------------------------------------------------- the magnifying glass and what it opens
  let open = null; const keyOf = (s, id, j) => s.id + '>' + id + ':' + j.mode;
  const shown = (o) => o && (!o.hidden || app().dmMode), nameOf = (o) => (shown(o) ? o.name : 'A place not yet found'), miles = (m) => (m < 10 ? +m.toFixed(1) : Math.round(m)) + (m.toFixed(1) === '1.0' ? ' mile' : ' miles'); const count = (n, one, many) => (n === 1 ? one : n + ' ' + many);
  const wayText = (q) => { if (q.kind === 'sea') return 'By sea'; const type = Links.styleOf(q.ln).name; return (q.ln.name ? `${q.ln.name} (${type.toLowerCase()})` : type) + (q.kind === 'river' ? (q.up ? ', upstream' : ', downstream') : ''); };
  const wayNotes = (q) => { const out = [], f = q.notes.filter((m) => m.type === 'ford').length, b = q.notes.length - f; if (f) out.push(`wades ${count(f, 'a ford', 'fords')}`); if (b) out.push(`crosses ${count(b, 'a bridge', 'bridges')}`); if (q.toll) out.push(`toll of ${q.toll} gp`); if (q.kind === 'river' && q.fits < 2) out.push(`${Links.fleetText(q.fits)}`); const t = out.join(', '); return t && t[0].toUpperCase() + t.slice(1) + '.'; };
  const fit = (ed, j) => { const P = Links.legPath(j.legs), v = ed.view, xs = P.map((p) => p[0]), ys = P.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), c = app().canvas.getBoundingClientRect(); const z = MA.util.clamp(Math.min(c.width * 0.7 / Math.max(1, x1 - x0), c.height * 0.7 / Math.max(1, y1 - y0)), v.minZ, Math.max(v.minZ, 14)); app().animateCam(v, { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z }, 450); };
  // for a line of the travel list: { button, panel }
  Links.journeyInfo = (ed, s, id, j, inTown) => {
    const w = app().world, key = keyOf(s, id, j), on = !!open && open.key === key, to = Links.stlById(w, id); const steps = Links.steps(w, s, j); if (steps.length < 2 && !j.toll && steps.every((q) => q.ways.length < 2)) return { button: h('span', { class: 'lk-nomore' }) };
    const say = `${on ? 'Hide' : 'Show'} the way to ${to.name}`; const button = h('button', { type: 'button', class: 'lk-more' + (on ? ' on' : ''), title: say, 'aria-label': say, 'aria-expanded': String(on), html: MA.icon.svg('magnifying-glass'), onclick: () => { open = on ? null : { key, s: s.id, w }; UI.refreshPanel(); app().requestOverlay(); const b = document.querySelector('.lk-more.on'); if (b) b.focus({ preventScroll: true }); } }); if (!on) return { button };
    open.j = j; open.stops = steps.map((q) => q.to); const day = Links.dayText, ol = h('ol'); const stop = (o, end) => h('div', { class: 'lk-stop' + (end ? ' end' : '') }, shown(o) && !inTown ? h('button', { type: 'button', title: 'Show it on the map', onclick: () => app().animateCam(ed.view, { x: o.x, y: o.y, z: ed.view.cam.z }, 400) }, o.name) : nameOf(o)); ol.appendChild(h('li', {}, stop(s)));
    for (const q of steps) { if (q.change) ol.lastChild.appendChild(h('div', { class: 'lk-way change' }, h('span', { html: MA.icon.svg(q.change === 'boat' ? 'sailboat' : 'boot-prints') }), h('span', {}, q.change === 'boat' ? 'Change to a boat' : 'Go on by road'), h('b', {}, q.wait ? day(q.wait) : '')));
      const li = h('li'); for (const v of q.ways) { const n = wayNotes(v); ol.lastChild.appendChild(h('div', { class: 'lk-way' }, h('span', { html: MA.icon.svg(v.kind === 'road' ? 'boot-prints' : 'sailboat') }), h('span', {}, wayText(v)), h('b', {}, `${miles(v.miles)}, ${day(v.days)}`), n && h('small', {}, n))); } li.appendChild(stop(q.to, q === steps[steps.length - 1])); if (+q.to.toll) li.appendChild(h('div', { class: 'lk-way' }, h('span', { html: MA.icon.svg('coins') }), h('span', {}, 'Toll to enter'), h('b', {}, `${+q.to.toll} gp`))); ol.appendChild(li); }
    const panel = h('li', { class: 'lk-trip' }, ol, h('p', { class: 'lk-time' }, `${miles(j.miles)} in all, ${day(j.days)}${j.mode === 'boat' ? ' by boat' : j.mode === 'mixed' ? ' on foot and by boat' : ` on foot or ${day(j.days * 0.6)} on horseback`}.${j.toll ? ` Tolls come to ${j.toll} gp.` : ''}`)); if (!inTown) panel.appendChild(UI.buttons([{ label: 'Fit the route on screen', icon: 'magnifying-glass', action: () => fit(ed, j) }])); return { button, panel }; };

  // ---------------------------------------------------------------- the route on the map
  const WE = MA.WorldEditor.prototype, base = WE.renderOverlay;
  WE.renderOverlay = function (ctx) {
    try { const o = open; if (o && o.j && o.w === this.world && this.sel && this.sel.type === 'settlement' && this.sel.id === o.s && !this.drag) { const net = Links.network(this.world); if (o.net !== net) { const s = Links.stlById(this.world, o.s), id = o.key.slice(o.s.length + 1, o.key.lastIndexOf(':')), J = o.j.mode === 'mixed' ? Links.travel(this.world, s) : Links.journeys(this.world, s, o.j.mode); o.net = net; o.j = J.get(id); o.P = o.j ? Links.legPath(o.j.legs) : null; if (!o.j) open = null; }
      if (o.P && o.P.length > 1) { const z = this.view.cam.z; ctx.save(); this.view.apply(ctx); ctx.lineJoin = ctx.lineCap = 'round'; ctx.beginPath(); o.P.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.strokeStyle = 'rgba(255,248,225,0.9)'; ctx.lineWidth = 7 / z; ctx.stroke(); ctx.strokeStyle = '#d4a017'; ctx.lineWidth = 4 / z; ctx.stroke(); for (const t of o.stops) if (shown(t)) { ctx.beginPath(); ctx.arc(t.x, t.y, this.stlSize(t) / z * 0.62, 0, 7); ctx.lineWidth = 3 / z; ctx.stroke(); } ctx.restore(); } } } catch (e) { console.error(e); }
    return base.call(this, ctx); };
})(window.MA);
