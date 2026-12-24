/* D&D Map Builder - who guards a settlement, and who an army fights for: the garrison box and the allegiance box in the
   sidebar, and the small card with the same choices that opens beside a settlement or an army that was just placed.
   The rules are in war-sim.js. Loads after realms.js.

   Saved data
     settlement  noGarrison: 1 (it has none), garrisonFull (soldiers at full strength), garrison (soldiers now),
                 garrisonTroops: a key of War.GUARDS, or a list of { type, count } chosen by hand
     army        faction (realm), home (settlement id), homeOwner (that settlement's realm when it was last looked at) */
'use strict';
(function (MA) {
  const W = MA.War, S = MA.WarUI, WX = MA.WorldExtras, U = MA.util, UI = MA.ui, { h, $ } = MA.dom;
  const app = () => MA.app, world = () => MA.app.world, key = W.keyOf, n0 = (n) => Math.round(n).toLocaleString();
  const isCave = (s) => !!(MA.isCaveSettlement && MA.isCaveSettlement(s)); const seen = (o) => !o.hidden || app().dmMode;
  const edit = (f) => { app().worldEd.checkpoint(); f(); app().changed(); UI.refreshPanel(); app().requestRender(); S.refresh(true); drawCard(); };
  const btn = (text, on, title, cls) => h('button', { type: 'button', class: 'btn' + (cls ? ' ' + cls : ''), title: title || '', onclick: on }, text);
  const field = (label, el) => h('label', { class: 'fld' }, h('span', {}, label), el);
  const choose = (opts, value, on) => { const s = h('select', {}, opts.map((o) => (o.items ? h('optgroup', { label: o.group }, o.items.map(([k, t]) => h('option', { value: k, selected: k === value }, t))) : h('option', { value: o[0], selected: o[0] === value }, o[1])))); s.addEventListener('change', () => on(s.value)); return s; };
  const amount = (value, on, label, min) => { const i = h('input', { type: 'number', min: min || 0, max: 1000000, value, 'aria-label': label }); i.addEventListener('change', () => on(U.clamp(Math.round(+i.value) || 0, min || 0, 1000000))); return i; };

  // ---------------------------------------------------------------- the garrison of a settlement
  const garrison = (s, inCard) => {
    const w = world(), box = h('div', { class: 'gar' }), full = W.garrisonFull(s), now = W.garrisonOf(s), own = Array.isArray(s.garrisonTroops);
    const start = () => W.setGarrison(s, W.usualGarrison(s) || 50);
    if (s.noGarrison || (!full && !now)) { box.append(h('p', { class: 'hint' }, 'Nobody guards this settlement. An enemy army can walk in unless an army defends it.'), h('div', { class: 'btn-row' }, btn('Add a garrison', () => edit(start)))); return box; }
    box.appendChild(field('Soldiers', amount(full, (v) => edit(() => (v ? W.setGarrison(s, v) : W.removeGarrison(s))), 'Soldiers in the garrison')));
    box.appendChild(field('Troops', choose([['', 'To suit its realm']].concat(Object.entries(W.GUARDS).map(([k, g]) => [k, g[0]]), [['own', 'Choose them myself']]), own ? 'own' : s.garrisonTroops || '', (v) => edit(() => { if (v === 'own') s.garrisonTroops = W.garrisonUnits(w, s, full); else if (v) s.garrisonTroops = v; else delete s.garrisonTroops; }))));
    if (own) {
      const list = s.garrisonTroops, change = (f) => edit(() => { f(); W.setGarrison(s, list.reduce((a, u) => a + u.count, 0), true); });
      list.forEach((u, i) => box.appendChild(h('div', { class: 'gar-u' }, choose(WX.UNIT_GROUPS.map(([g, ks]) => ({ group: g, items: ks.map((k) => [k, WX.UNITS[k][0]]) })), u.type, (v) => change(() => { u.type = v; })), amount(u.count, (v) => change(() => { u.count = v; }), 'How many', 1), list.length > 1 ? h('button', { type: 'button', class: 'btn', title: 'Remove', 'aria-label': 'Remove these troops', onclick: () => change(() => { list.splice(i, 1); }) }, '✕') : null)));
      box.appendChild(h('div', { class: 'btn-row' }, btn('+ Add troops', () => change(() => { list.push({ type: 'footmen', count: 20 }); }))));
    }
    if (now < full) box.appendChild(h('div', { class: 'wo-fate' }, h('span', {}, `${n0(now)} of ${n0(full)} left. More join every day.`), btn('Refill', () => edit(() => { s.garrison = full; }), 'Bring it back to full strength at once')));
    const usual = W.usualGarrison(s); box.appendChild(h('div', { class: 'btn-row' }, usual && (usual !== full || s.garrisonTroops) ? btn(`Back to the usual ${n0(usual)}`, () => edit(() => { for (const k of ['garrison', 'garrisonFull', 'garrisonTroops']) delete s[k]; })) : null, inCard ? null : btn('Remove garrison', () => edit(() => W.removeGarrison(s)), 'Leave this settlement without soldiers')));
    return box;
  };
  // the armies that belong to a settlement
  const homeArmies = (s) => {
    const w = world(), all = W.armies(w).filter(seen), mine = all.filter((m) => m.home === s.id), rest = all.filter((m) => m.home !== s.id); if (!all.length) return null; const box = h('div', { class: 'gar' });
    for (const m of mine) box.appendChild(h('div', { class: 'ld-town' }, h('button', { type: 'button', class: 'wr-name', title: 'Select this army', onclick: () => app().worldEd.select({ type: 'marker', id: m.id }) }, h('b', {}, m.name), h('span', {}, n0(W.total(m)) + ' troops')), h('button', { type: 'button', class: 'ld-cut', title: `${m.name} no longer belongs to ${s.name}`, 'aria-label': `${m.name} no longer belongs to ${s.name}`, onclick: () => edit(() => W.setHome(w, m, null)) }, '✕')));
    if (rest.length) box.appendChild(field(mine.length ? 'Add another army' : 'Give it an army', choose([['', 'Choose…']].concat(rest.map((m) => [m.id, m.name + (m.faction ? ` (${m.faction})` : '')])), '', (v) => { const m = rest.find((x) => x.id === v); if (m) edit(() => W.setHome(w, m, s)); }))); return box;
  };
  S.garrisonBox = (s) => { const box = h('div', { class: 'gar-sec' }); if (!isCave(s)) box.append(h('div', { class: 'form-h' }, 'Garrison'), garrison(s)); const mine = homeArmies(s); if (mine) box.append(h('div', { class: 'form-h' }, 'Its armies'), mine); return box; };

  // ---------------------------------------------------------------- who an army fights for
  const realmNames = (w) => { const m = new Map(); for (const n of MA.Leaders.realmNames(w).concat(Object.values(W.realms(w)).map((e) => e.r.name))) if (!m.has(key(n))) m.set(key(n), n); return [...m.values()].sort((a, b) => a.localeCompare(b)); };
  const newRealm = async (m) => { const v = ((await MA.dom.prompt('New realm', 'What is it called?', '')) || '').trim(); if (!v) { UI.refreshPanel(); drawCard(); return; } edit(() => { const w = world(); if (!MA.Realms.taken(w, v)) MA.Realms.create(w, v); W.setRealm(w, m, v); }); };
  S.allegianceBox = (m) => {
    const w = world(), names = realmNames(w), mine = key(m.faction), usual = (WX.PRESETS[m.preset] || {}).faction || '', box = h('div', { class: 'gar' });
    const opts = [['', 'No realm']].concat(names.map((n) => [key(n), n])); if (usual && !names.some((n) => key(n) === key(usual))) opts.push([key(usual), usual + ' (new)']); opts.push(['+', 'New realm…']);
    box.appendChild(field('Fights for', choose(opts, mine, (v) => { if (v === '+') { newRealm(m); return; } edit(() => W.setRealm(w, m, v ? names.find((n) => key(n) === v) || usual : '')); })));
    const towns = w.settlements.filter((s) => seen(s) && !isCave(s)).sort((a, b) => a.name.localeCompare(b.name)), near = towns.filter((s) => mine && key(s.owner) === mine), rest = towns.filter((s) => !near.includes(s)), of = (s) => [s.id, s.name + (s.owner && key(s.owner) !== mine ? ` (${s.owner})` : '')], home = W.homeOf(w, m);
    if (towns.length) box.appendChild(field('Belongs to', choose([['', 'No settlement']].concat(near.length ? [{ group: m.faction, items: near.map(of) }, { group: 'Other settlements', items: rest.map(of) }] : rest.map(of)).filter((o) => !o.items || o.items.length), home ? home.id : '', (v) => edit(() => W.setHome(w, m, towns.find((s) => s.id === v) || null)))));
    if (home) { const there = W.dist(m, home) < 1.2; box.appendChild(h('p', { class: 'hint' }, `It rests, refills and falls back to ${home.name}${home.owner ? '' : ', and defends it'}.`)); if (!there) box.appendChild(h('div', { class: 'btn-row' }, btn(`Send it home to ${home.name}`, () => edit(() => W.order(w, m, { kind: 'garrison', target: home.id }))))); }
    return box;
  };

  // ---------------------------------------------------------------- the card beside something that was just placed
  let card = null; // { type, id, el }
  const thing = () => { const w = card && world(); return w ? (card.type === 'army' ? w.markers : w.settlements).find((o) => o.id === card.id) : null; };
  const closeCard = S.closeCard = () => { if (card) card.el.remove(); card = null; };
  const placeCard = () => {
    if (!card) return; const o = thing(), ed = app().worldEd, sel = ed.sel; if (!o || app().mode !== 'world' || !sel || sel.id !== o.id || S.running) { closeCard(); return; }
    const st = $('#stage'), [x, y] = ed.view.w2s(o.x, o.y), cw = card.el.offsetWidth, ch = card.el.offsetHeight, gap = 70, left = x + gap + cw < st.clientWidth - 8 ? x + gap : x - gap - cw; // beside it, clear of the button above it
    card.el.style.left = U.clamp(left, 8, Math.max(8, st.clientWidth - cw - 8)) + 'px'; card.el.style.top = U.clamp(y - ch / 2, 60, Math.max(60, st.clientHeight - ch - 70)) + 'px';
  };
  function drawCard() {
    if (!card) return; const o = thing(); if (!o) { closeCard(); return; } const army = card.type === 'army', none = !!o.noGarrison || !W.garrisonFull(o); let body;
    if (army) body = [S.allegianceBox(o)];
    else {
      const tick = h('input', { type: 'checkbox', checked: !none }); tick.addEventListener('change', () => { S.noGarrison = !tick.checked; edit(() => (tick.checked ? W.setGarrison(o, W.usualGarrison(o) || 50) : W.removeGarrison(o))); });
      body = [h('label', { class: 'fld chk' }, tick, h('span', {}, 'Give it a garrison')), none ? null : garrison(o, true)];
    }
    card.el.replaceChildren(h('div', { class: 'gc-head' }, h('b', {}, o.name), h('button', { type: 'button', title: 'Close (Esc)', 'aria-label': 'Close', onclick: closeCard }, '✕')), ...body.filter(Boolean), h('div', { class: 'btn-row' }, btn('Done', closeCard, '', 'primary'))); placeCard();
  }
  const openCard = (type, o) => { closeCard(); if (!app().dmMode) return; card = { type, id: o.id, el: h('div', { id: 'newcard', role: 'dialog', 'aria-label': type === 'army' ? 'Who this army fights for' : 'Garrison' }) }; $('#stage').appendChild(card.el); drawCard(); };

  const P = MA.WorldEditor.prototype; const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, (...b) => base.apply(this, b), ...a); }; };
  wrap(P, 'placeSettlement', function (base, ...a) {
    const had = new Set(this.world.settlements), r = base(...a), s = this.world.settlements.find((q) => !had.has(q)); if (!s || isCave(s) || !W.usualGarrison(s)) return r;
    if (S.noGarrison) { W.removeGarrison(s); app().changed(); UI.refreshPanel(); } openCard('settlement', s); return r; // the last choice is kept for the next one
  });
  wrap(WX, 'placeArmy', function (base, ...a) { const m = base(...a); if (m) openCard('army', m); return m; });
  wrap(P, 'renderOverlay', function (base, ...a) { const r = base(...a); placeCard(); return r; });
  document.addEventListener('keydown', (e) => { if (e.key !== 'Escape' || !card || $('.modal-back')) return; e.stopPropagation(); e.preventDefault(); closeCard(); }, true);
  document.addEventListener('DOMContentLoaded', () => {
    wrap(app(), 'changed', function (base, ...a) { if (this.world) W.followHomes(this.world); return base(...a); }); // a settlement's armies go with it to another realm
    wrap(app(), 'updateTopbar', function (base, ...a) { const r = base(...a); placeCard(); return r; });
    for (const k of ['undo', 'redo']) wrap(app(), k, function (base, ...a) { const r = base(...a); drawCard(); return r; });
  });
})(window.MA);
