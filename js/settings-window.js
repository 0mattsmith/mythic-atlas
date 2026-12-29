/* D&D Map Builder - Settings opens as a window over the map (the cog in the top bar), with its headings listed down the side.
   Nothing is written here twice: the window shows what UI.settingsPanel(ed) returns, cut up at its .form-h headings, so any
   file can still add a heading of its own by wrapping UI.settingsPanel or MA.Palette.prefsSection. Headings from the app's
   preferences and add-ons are listed under "This app", all others under the map, settlement, building or cave that is open.
   Small headings share a page: see PAGES. Loads after every file that adds settings. UI.setTab('map') opens it too. */
(function (MA) {
  'use strict';
  const UI = MA.ui, { h, $ } = MA.dom; let win = null, chosen = null, place = null;
  const HERE = { world: 'This map', town: 'This settlement', interior: 'This building', cave: 'This cave' };
  const nameOf = (a) => (a.mode === 'world' ? a.world.name : a.mode === 'town' ? a.townEd.stl && a.townEd.stl.name : a.mode === 'cave' ? a.caveEd.marker && a.caveEd.marker.name : a.mode === 'battle' ? a.battleEd.site && (a.battleEd.site.name || 'Battle map') : a.intEd.b && (a.intEd.b.name || (MA.BUILDINGS[a.intEd.b.type] || {}).name)) || '';
  const app = () => MA.app;
  // headings that share one page, in this order; a heading not named here has a page of its own
  const PAGES = [
    { title: 'Map appearance', parts: ['Map style', 'Season', 'Names', 'Map size', 'Colours'] },
    { title: 'General', parts: ['General', 'Town map size', 'Interior size'] },
    { title: 'Window & updates', own: true, parts: ['Window', 'Updates'] },
  ];
  const BARE = new Set(['Map style', 'Season', 'Names', 'General']); // their first setting already says what they are

  // cut the panel into sections, one for each heading; boxes that hold headings are opened up
  const sections = (ed) => {
    const out = []; let cur = null; const open = (title, own) => { cur = { title, own, box: h('div', { class: 'sw-sec' }) }; out.push(cur); };
    const walk = (el, own) => { for (const n of [...el.children]) {
      if (n.matches('.p-head')) continue;
      if (n.matches('.form-h')) { const t = n.textContent.trim(); open(t, own || PAGES[2].parts.includes(t)); continue; }
      if (!n.matches('.form') && n.querySelector('.form-h')) { walk(n, own || n.matches('.prefs, .ao-sec')); cur = null; continue; }
      if (!cur) open(own ? 'App preferences' : ed.kind === 'world' ? 'Map style' : 'General', own); cur.box.appendChild(n);
    } };
    const el = UI.settingsPanel(ed); if (MA.Addons && MA.Addons.panel && !el.querySelector('.ao-sec')) el.appendChild(MA.Addons.panel()); walk(el, false);
    const by = new Map(); for (const s of out) { const k = (s.own ? 'app:' : 'map:') + s.title, had = by.get(k); if (had) had.box.append(...s.box.childNodes); else { s.key = k; by.set(k, s); } }
    const all = [...by.values()].filter((s) => s.box.childNodes.length), pages = [], used = new Set();
    for (const s of all) {
      if (used.has(s)) continue; const g = PAGES.find((q) => !!q.own === s.own && q.parts.includes(s.title)); if (!g) { pages.push({ ...s, keys: [s.key] }); continue; }
      const parts = g.parts.map((t) => all.find((q) => q.own === s.own && q.title === t)).filter(Boolean), box = h('div', { class: 'sw-sec' });
      for (const q of parts) { used.add(q); q.box.className = 'sw-part'; q.box.dataset.part = q.title; if (!BARE.has(q.title)) q.box.prepend(h('h4', { class: 'form-h' }, q.title)); box.appendChild(q.box); }
      pages.push({ title: g.title, own: s.own, key: (s.own ? 'app:' : 'map:') + g.title, keys: parts.map((q) => q.key), box });
    }
    const rank = (s) => (!s.own ? 0 : s.title === 'Window & updates' ? 1 : s.title === 'Add-ons' ? 3 : 2); return pages.sort((a, b) => rank(a) - rank(b));
  };

  const fill = (focus) => {
    if (!win) return; const a = app(), list = sections(a.ed), now = list.find((s) => s.key === chosen || s.keys.includes(chosen)) || list[0], top = win.shown === now.key ? win.body.scrollTop : 0; win.shown = now.key;
    const item = (s) => h('button', { type: 'button', class: 'sw-item', 'aria-current': s === now ? 'true' : 'false', onclick: () => { chosen = s.key; fill(true); } }, s.title);
    win.nav.replaceChildren(h('div', { class: 'sw-group' }, HERE[a.mode] || 'This map', h('small', {}, nameOf(a))), ...list.filter((s) => !s.own).map(item), h('div', { class: 'sw-group' }, 'This app'), ...list.filter((s) => s.own).map(item));
    win.body.replaceChildren(h('h3', { class: 'sw-title' }, now.title), now.box); win.body.scrollTop = top;
    const on = win.nav.querySelector('[aria-current="true"]'); if (on) { on.scrollIntoView({ block: 'nearest' }); if (focus) on.focus(); }
  };

  // the title is a handle, so the window can be moved off the part of the map being changed
  const movable = (box, bar) => {
    const put = (x, y) => { const r = box.getBoundingClientRect(); place = [Math.max(80 - r.width, Math.min(innerWidth - 80, x)), Math.max(0, Math.min(innerHeight - 50, y))]; Object.assign(box.style, { position: 'fixed', margin: '0', left: place[0] + 'px', top: place[1] + 'px' }); };
    if (place) put(...place); const again = () => { if (place) put(...place); };
    bar.addEventListener('pointerdown', (e) => { if (e.button || e.target.closest('button')) return; const r = box.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top; bar.setPointerCapture(e.pointerId); const go = (v) => put(v.clientX - dx, v.clientY - dy), end = () => { bar.removeEventListener('pointermove', go); bar.removeEventListener('pointerup', end); bar.removeEventListener('pointercancel', end); }; bar.addEventListener('pointermove', go); bar.addEventListener('pointerup', end); bar.addEventListener('pointercancel', end); e.preventDefault(); });
    window.addEventListener('resize', again); return () => window.removeEventListener('resize', again);
  };

  const S = MA.Settings = {
    get isOpen() { return !!win; },
    // key: 'app:App preferences', 'map:Colours' (the page it is on)... or nothing for the last one used
    open(key) {
      const a = app(); if (!a || !a.ed || a.transitioning) return; if (key) chosen = key; if (win) { fill(true); return; }
      const nav = h('nav', { class: 'sw-nav', 'aria-label': 'Settings' }), body = h('div', { class: 'sw-body' }); let off = null;
      MA.dom.modal({ title: 'Settings', body: h('div', { class: 'sw' }, nav, body), buttons: [{ label: 'Done', value: true, primary: true }], onOpen: (box, close) => {
        win = { nav, body, close }; box.classList.add('sw-modal'); box.parentNode.classList.add('sw-back'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Settings');
        const bar = $('.modal-title', box); bar.title = 'Drag to move this window'; bar.appendChild(h('button', { type: 'button', class: 'sw-x', 'aria-label': 'Close', title: 'Close', onclick: () => close(null) }, '×'));
        fill(); off = movable(box, bar); setTimeout(() => { const on = nav.querySelector('[aria-current="true"]'); if (on) on.focus(); }, 45);
      } }).then(() => { win = null; if (off) off(); });
    },
    close() { if (win) win.close(null); },
    refresh: () => fill(),
  };

  const tab = UI.setTab; UI.setTab = function (t, ...a) { if (t === 'map') { S.open(); return; } return tab.call(this, t, ...a); };
  const again = UI.refreshPanel; UI.refreshPanel = function (...a) { const r = again.apply(this, a); try { fill(); } catch (e) { console.error(e); } return r; };
  if (MA.Tour && MA.Tour.start) { const go = MA.Tour.start; MA.Tour.start = function (...a) { S.close(); return go.apply(this, a); }; }
})(window.MA);
