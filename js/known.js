/* D&D Map Builder - what the players know about each character.
   In Player view nobody has a name until the players find it out: it reads ??? on the plans, in lists, searches, stories and the
   booklet. In DM view everything is shown, and each character has ticks for what the players have found out.
     known: { name, job, look, life }   on the townsperson, the leader or the lone character. A missing tick means not known yet
   MA.Known.of(o)      the record that carries the ticks       MA.Known.has(o, 'name')
   MA.Known.label(o)   the name to show now                    MA.Known.mask(text)   text with every unknown name as ???
   Motives and secrets are never shown in Player view, not even as ???. */
'use strict';
(function (MA) {
  const U = MA.util, N = MA.NPCS, UI = MA.ui, { h, $ } = MA.dom; const app = () => MA.app, world = () => MA.app && MA.app.world, Q = '???';
  const K = MA.Known = {}; const PARTS = [['name', 'Name'], ['job', 'Job'], ['look', 'Species and looks'], ['life', 'Home, work and family']];
  const player = K.player = () => !!app() && !app().dmMode; const bookPlayer = () => { const S = MA.Booklet && MA.Booklet.state; return !!(S && S.el && !S.dm); };
  const of = K.of = (o) => (MA.Faces && MA.Faces.record ? MA.Faces.record(o) : o); K.has = (o, k) => !!(of(o).known || {})[k];
  const full = (o) => { const p = of(o); return o.leaderId || p.rank ? MA.Leaders.fullName(p) : p.name || o.name || ''; };
  K.label = (o) => (player() && !K.has(o, 'name') ? Q : full(o) || Q);

  // ---------- every name in the world, and whether the players know it ----------
  let names = null, sur = null, builtAt = 0, cache = new Map(), most = 1; const forget = K.forget = () => { names = null; cache = new Map(); };
  const build = () => {
    const w = world(); names = new Map(); sur = new Map(); cache = new Map(); most = 1; builtAt = performance.now(); if (!w) return; const places = new Set(w.settlements.map((s) => s.name));
    const put = (name, k, lone) => { name = String(name || '').trim().replace(/\s+/g, ' '); const n = name.split(' ').length; if (!name || places.has(name) || (n < 2 && !lone) || n > 7) return; const was = names.get(name) || {}; names.set(name, { name: !!(was.name || (k && k.name)), job: !!(was.job || (k && k.job)) }); most = Math.max(most, n); if (n > 1) { const s = name.split(' ').pop(); sur.set(s, !!(sur.get(s) || (k && k.name))); } };
    const room = (objs) => { for (const o of objs || []) if (o.kind === 'npc' && !o.person && !o.leaderId && !N.isMonster(o.type)) put(o.name, o.known); };
    for (const l of w.leaders || []) { put(l.name, l.known, l.name && l.name.length > 3); put(MA.Leaders.fullName(l), l.known); }
    for (const id in w.towns) { const t = w.towns[id]; for (const f of [t.folk, t.away && t.away.folk]) if (f) for (const p of Object.values(f.who)) put(p.name, p.known); for (const b of t.objects || []) if (b.kind === 'building') { if (b.owner && !names.has(b.owner)) put(b.owner); for (const f of (b.interior && b.interior.floors) || []) room(f.objects); } }
    for (const id in w.caves || {}) room(w.caves[id].objects); for (const id in w.battles || {}) room(w.battles[id].objects);
    room(w.markers.map((m) => (m.from ? null : m.who)).filter(Boolean)); for (const id in w.towns) room((w.towns[id].objects || []).filter((o) => o.spawned && !o.from)); // spawn.js
    const roads = (x, n) => { if (!x || typeof x !== 'object' || n > 6) return; if (Array.isArray(x.people)) for (const p of x.people) if (p && p.name) put(p.name, p.known); for (const k in x) if (typeof x[k] === 'object') roads(x[k], n + 1); }; roads(w.events, 0); for (const s of w.settlements) roads(s.newcomers, 0);
  };
  const ready = () => { if (!names || performance.now() - builtAt > 4000) build(); };
  const WORD = /[\p{L}\p{M}\p{N}]+(?:['’-](?!s(?![\p{L}]))[\p{L}\p{M}]+)*/gu, HOME = /\b([Tt]he )([\p{L}'’-]+)(?= (?:home|house|farm|cottage|family|household)\b)/gu;
  K.mask = (text) => {
    if (!text || typeof text !== 'string' || !/\p{Lu}/u.test(text)) return text; ready(); const old = cache.get(text); if (old !== undefined) return old; let out = '', at = 0; const W = [...text.matchAll(WORD)].map((m) => [m.index, m.index + m[0].length]);
    for (let i = 0; i < W.length; i++) { for (let n = Math.min(most, W.length - i); n > 0; n--) { const e = W[i + n - 1][1], v = names.get(text.slice(W[i][0], e).replace(/\s+/g, ' ')); if (!v) continue; if (!v.name) { out += text.slice(at, W[i][0]) + Q; at = e; } i += n - 1; break; } }
    out += text.slice(at); out = out.replace(HOME, (all, the, s) => (sur.get(s) === false ? the + Q : all)); if (cache.size > 20000) cache.clear(); cache.set(text, out); return out;
  };
  // in lists: what is said about somebody whose job is not known
  const who = (text) => { ready(); return names.get(String(text || '').trim()); };
  K.find = (list, q) => (player() ? list.filter((r) => { const l = String(r.label || ''), s = String(r.sub || ''); return K.mask(l) === l && (q === undefined || (l + ' ' + K.mask(s)).toLowerCase().includes(String(q).toLowerCase())); }).map((r) => Object.assign({}, r, { sub: r.kind === 'Character' && !(who(r.label) || { job: true }).job ? Q : K.mask(String(r.sub || '')) })) : list);

  // ---------- the page: names that are not known are covered wherever they turn up, and uncovered again for the DM ----------
  const covered = new Map(); const covers = (el) => (el && el.closest && el.closest('.bk') ? bookPlayer() : player());
  const SKIP = /^(SCRIPT|STYLE|TEXTAREA|CANVAS)$/;
  const textNode = (t) => {
    const p = t.parentElement; if (!p || SKIP.test(p.tagName) || !covers(p)) return; const v = t.data, m = K.mask(v); const row = p.tagName === 'B' && p.closest('.ld-row, .pp-row, .pp-node'); if (row) { const i = who(v); if (i && !i.job) { const s = p.parentElement.querySelector('small'); if (s && s.firstChild && s.textContent !== Q && !covered.has(s)) { covered.set(s, { html: s.textContent }); s.textContent = Q; } } }
    if (m === v) return; if (p.tagName === 'OPTION' && !p.hasAttribute('value')) p.setAttribute('value', v); covered.set(t, { was: v, now: m }); t.data = m; if (p.title) { covered.set(p, { title: p.title }); p.title = ''; }
  };
  const field = (e) => { if (!covers(e) || !e.value || !/^(text|search|)$/.test(e.getAttribute('type') || '') || e.classList.contains('k-cover')) return; if (K.mask(e.value) === e.value) return; covered.set(e, { ro: e.readOnly }); e.readOnly = true; e.classList.add('k-cover'); };
  const attrs = (e) => { for (const a of ['title', 'aria-label', 'placeholder']) { const v = e.getAttribute(a); if (!v) continue; const m = K.mask(v); if (m !== v && covers(e)) { const c = covered.get(e) || {}; (c.attrs = c.attrs || {})[a] = v; covered.set(e, c); e.setAttribute(a, m); } } };
  const cover = K.cover = (root) => { if (root.nodeType === 3) return textNode(root); if (root.nodeType !== 1 || SKIP.test(root.tagName) && root.tagName !== 'TEXTAREA') return; const it = document.createTreeWalker(root, 5), list = [root]; while (it.nextNode()) list.push(it.currentNode); for (const n of list) { if (n.nodeType === 3) textNode(n); else { if (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA') field(n); if (n.hasAttribute('title') || n.hasAttribute('aria-label') || n.hasAttribute('placeholder')) attrs(n); } } };
  const uncover = () => { for (const [n, c] of covered) { if (n.nodeType === 3) { if (n.data === c.now) n.data = c.was; continue; } if (c.html !== undefined && n.textContent === Q) n.textContent = c.html; if (c.title) n.title = c.title; if (c.ro !== undefined) { n.readOnly = c.ro; n.classList.remove('k-cover'); } for (const a in c.attrs || {}) n.setAttribute(a, c.attrs[a]); } covered.clear(); };
  new MutationObserver((ls) => { if (!player() && !bookPlayer()) return; for (const m of ls) { if (m.type === 'characterData') textNode(m.target); else if (m.type === 'attributes') attrs(m.target); else for (const n of m.addedNodes) cover(n); } if (covered.size > 4000) for (const n of covered.keys()) if (!n.isConnected) covered.delete(n); }).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['title', 'aria-label', 'placeholder'] });
  // a plain page made for printing
  K.page = (els, dm) => { if (dm) return els; const go = (n) => { if (n.nodeType === 3) n.data = K.mask(n.data); else if (n.childNodes) for (const c of n.childNodes) go(c); }; for (const e of els) go(e); return els; };
  const text0 = MA.draw.text; MA.draw.text = function (ctx, t, ...a) { return text0.call(this, ctx, player() ? K.mask(t) : t, ...a); };

  // ---------- tokens on the plans: smaller, and the name only while the pointer is on them ----------
  const SIZE = 0.72; const token = N.drawToken; N.drawToken = function (ctx, o, z, opts) { const s = N.isMonster(o.type) && o.type !== 'orc-head' ? 1 : SIZE; return token.call(this, ctx, s === 1 ? o : Object.assign({}, o, { w: o.w * s, h: o.h * s }), z, Object.assign({}, opts, { nameZ: 1e9 })); };
  const under = (ed, x, y) => { // [character, what they are doing]
    const objs = ed.kind === 'interior' ? ed.floor.objects : ed.battle ? ed.battle.objects : ed.cave && ed.cave.objects; if (!objs) return null; const c = ed.kind === 'interior' && MA.Life && MA.Life.castOf && MA.Life.castOf(ed); const on = (o) => Math.hypot(o.x - x, o.y - y) < Math.max(o.w * 0.42, 9 / ed.view.cam.z);
    if (c) for (const g of c.guests) if (g.floor === ed.it.cur && on(g.o)) return [g.o, g.at.q.seg.what]; for (let i = objs.length - 1; i >= 0; i--) { const o = objs[i]; if (o.kind !== 'npc' || ed.isHidden(o) || !on(o)) continue; const p = c && c.here.get(o), q = c && c.out.get(o); return [o, p ? p.q.seg.what : q ? 'Out: ' + MA.Life.say(q).replace(/^./, (c) => c.toLowerCase()) : '']; } return null;
  };
  let tip = null, last = ''; const hide = () => { if (tip) tip.hidden = true; last = ''; };
  const point = (e) => {
    const a = app(), ed = a.ed; if (!ed || (a.mode !== 'interior' && a.mode !== 'cave' && a.mode !== 'battle') || a.transitioning || a._pointerDown || e.buttons || !ed.layerOn('npc')) return hide(); const r = a.canvas.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top, [x, y] = ed.view.s2w(sx, sy); let f = null; try { f = under(ed, x, y); } catch (err) { console.warn(err); } if (!f) return hide(); if (!tip) { tip = h('div', { class: 'k-tip', role: 'status' }); $('#hovertip').after(tip); }
    const [o, doing] = f, name = K.label(o), does = player() ? K.mask(doing) : doing, k = name + '|' + does; if (k !== last) { last = k; tip.replaceChildren(h('b', {}, name), does ? h('span', {}, does) : ''); } tip.hidden = false; const p = ed.view.w2s ? ed.view.w2s(o.x, o.y + o.w * 0.4) : [sx, sy + 14]; tip.style.transform = `translate(${Math.round(p[0])}px, ${Math.round(p[1] + 5)}px) translate(-50%, 0)`;
  };

  // ---------- what the players see of somebody ----------
  const place = (t, id) => { const b = t && id && t.objects.find((q) => q.id === id); return b && (!b.hidden || !player()) ? MA.Folk.placeName(b) : ''; };
  const nodeOf = (o) => { const G = MA.Kin.graph(world()), p = of(o); for (const n of G.nodes.values()) if (n.rec === p) return [n, G]; return [null, G]; };
  K.card = (o) => {
    const p = of(o), [n, G] = nodeOf(o), t = n && n.t, S = MA.Species, sp = S.forNpc(o.species || !p.species ? o : Object.assign({}, o, { species: p.species, subrace: p.subrace })); const life = p.life || {}, looks = life.desc != null ? life.desc : o.description || p.description || ''; const has = (k) => K.has(o, k); const val = (k, v) => h('dd', {}, has(k) && v ? v : Q);
    const kin = []; if (n) { const say = (q, l) => kin.push(l + ': ' + (K.has(q.rec, 'name') ? full(q.rec) : Q)); const mate = G.spouse.get(n.key); if (mate) say(mate, 'Married to'); (G.parents.get(n.key) || []).forEach((q) => say(q, 'Parent')); (G.kids.get(n.key) || []).forEach((q) => say(q, 'Child')); }
    const role = n && n.leader ? MA.Leaders.role(world(), p) : p.role || o.role; const name = h('b', {}, has('name') ? full(o) : Q);
    return h('div', { class: 'k-card' }, h('div', { class: 'k-top' }, h('span', { class: 'p-ico', html: MA.Faces ? MA.Faces.pic(o) : MA.icon.svg(o.type) }), h('div', {}, name, h('small', {}, has('job') && role ? role : Q))),
      h('dl', {}, h('dt', {}, 'Species'), val('look', sp ? S.label(sp.id, sp.sub) : ''), h('dt', {}, 'Looks and habits'), val('look', looks), h('dt', {}, 'Lives at'), val('life', K.mask(place(t, p.home))), h('dt', {}, 'Works at'), val('life', K.mask(place(t, p.work))), h('dt', {}, 'Family'), h('dd', {}, has('life') && kin.length ? kin.map((k) => h('div', {}, k)) : Q)));
  };
  K.show = (o) => { if (app()._pointerDown) app()._pointerDown = false; return MA.dom.modal({ title: 'Character', body: K.card(o), buttons: [{ label: 'Close', primary: true, value: true }] }); };
  // the DM's ticks
  K.ticks = (o) => {
    const p = of(o), box = h('div', { class: 'k-ticks' }); const set = (f) => { const ed = app().ed; if (ed && ed.checkpoint) ed.checkpoint(); const k = Object.assign({}, p.known); f(k); for (const q in k) if (!k[q]) delete k[q]; if (Object.keys(k).length) p.known = k; else delete p.known; forget(); app().changed(); draw(); app().requestRender(); };
    const draw = () => { const k = p.known || {}, all = PARTS.every(([q]) => k[q]); box.replaceChildren(h('div', { class: 'form-h' }, 'What the players know'), h('div', { class: 'k-row' }, PARTS.map(([q, l]) => h('label', {}, h('input', { type: 'checkbox', checked: !!k[q], onchange: (e) => { const v = e.target.checked; set((x) => { x[q] = v; }); } }), l))), h('button', { type: 'button', class: 'btn', onclick: () => set((x) => { for (const [q] of PARTS) x[q] = !all; }) }, all ? 'Hide everything again' : 'They know everything'), h('p', { class: 'hint' }, 'Anything not ticked shows as ??? in Player view. Secrets are never shown there.')); }; draw(); return box;
  };

  const css = document.createElement('style'); css.textContent = `.k-tip{position:absolute;left:0;top:0;z-index:6;pointer-events:none;padding:4px 10px 5px;border-radius:6px;background:linear-gradient(#fdf6e3,#f0e2bd);border:1px solid #8a6a3a;box-shadow:0 4px 12px rgba(0,0,0,.45);color:#3b2a1a;text-align:center;white-space:nowrap}.k-tip[hidden]{display:none}.k-tip b{display:block;font:17px/1.15 var(--hand)}.k-tip span{font:italic 13px/1.2 var(--serif)}
.k-top{display:flex;align-items:center;gap:12px;margin-bottom:10px}.k-top .p-ico{width:76px;height:76px;padding:0;flex:none;display:grid;place-items:center}.k-top .p-ico .face-pic{width:72px;height:72px;font-size:44px}.k-top b{display:block;font:24px/1.15 var(--hand)}.k-top small{font:italic 15px var(--serif)}.k-card dl{margin:0}.k-card dt{font:700 12.5px/1.2 var(--title);color:#6b4e33;margin-top:9px}.k-card dd{margin:2px 0 0;font:15.5px/1.35 var(--serif)}
.k-ticks{margin:10px 0}.k-row{display:grid;grid-template-columns:1fr 1fr;gap:4px 10px;margin:4px 0 8px}.k-row label{display:flex;align-items:center;gap:6px;font-size:14px;cursor:pointer}.k-row input{width:16px;height:16px;margin:0;accent-color:#7a1f1f}.k-cover{color:transparent!important;-webkit-text-security:disc;text-shadow:none!important;caret-color:transparent;background-image:none}`; document.head.appendChild(css);

  const boot = () => {
    const a = app(); if (!a) return; a.canvas.addEventListener('pointermove', point); for (const n of ['pointerleave', 'pointerdown', 'wheel']) a.canvas.addEventListener(n, hide, { passive: true });
    // a person's panel: the players' side of it in Player view, the DM's ticks in DM view
    const panel = UI.propsPanel; UI.propsPanel = function (ed, ...r) { const el = panel.call(this, ed, ...r); try { const o = ed && (ed.kind === 'interior' || ed.kind === 'cave' || ed.kind === 'battle') && ed.sel && ed.sel.type === 'obj' && !(ed.multiList && ed.multiList()) ? ed.getSel() : null; if (!o || o.kind !== 'npc' || el.querySelector('.ld-back')) return el; if (player()) { try { return h('div', {}, K.card(o)); } catch (e) { console.warn(e); return h('div', {}, h('p', { class: 'hint' }, Q)); } } const at = el.querySelector('.p-head'); if (at) at.after(K.ticks(o)); for (const i of el.querySelectorAll('input[type=text],textarea')) if (!i.value && !i.placeholder) i.placeholder = Q; } catch (e) { console.warn(e); } return el; };
    const P = MA.People, open = P && P.open; if (open) P.open = function (key, ...r) { if (!player()) return open.call(this, key, ...r); const n = key && P.person(key); if (n) return K.show(MA.Life.token(n.t, n)); MA.dom.toast('The Characters window is for the DM. Switch to DM view to open it.'); };
    const L = MA.Leaders; if (L && L.open) { const lo = L.open; L.open = function (l, ...r) { return player() ? K.show(Object.assign({ leaderId: l.id }, l)) : lo.call(this, l, ...r); }; }
    for (const E of [MA.WorldEditor, MA.SceneEditor, MA.TownEditor, MA.InteriorEditor, MA.CaveEditor]) if (E && Object.prototype.hasOwnProperty.call(E.prototype, 'search')) { const s = E.prototype.search; E.prototype.search = function (q) { return K.find(s.call(this, q), q); }; }
    if (MA.Booklet && MA.Booklet.index) { const ix = MA.Booklet.index; MA.Booklet.index = (dm) => (dm ? ix(dm) : ix(dm).filter((e) => K.mask(e.name) === e.name)); }
    const upd = a.updateTopbar; let was = player(); a.updateTopbar = function (...r) { const v = upd.apply(this, r); if (player() !== was) { was = player(); forget(); hide(); if (was) cover(document.body); else uncover(); UI.refreshPanel(); } return v; };
    const sw = a.setWorld; a.setWorld = function (...r) { forget(); return sw.apply(this, r); };
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(boot, 0)); else boot();
})(window.MA);
