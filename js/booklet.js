/* D&D Map Builder - the World Booklet on screen: read the whole world like a book and edit it where you read.
   Pages come from booklet-content.js. A change is written to the world at once, through the same steps as a change made
   on the map: undo there covers it, it is saved with the rest, and the map is drawn again.
   The booklet keeps its own list of changes for its undo buttons, for as long as it is open. */
'use strict';
(function (MA) {
  const { h } = MA.dom, UI = MA.ui, B = MA.Booklet, M = MA.Mentions, C = MA.Chronicle;
  const app = () => MA.app, world = () => MA.app.world;
  const ico = (n, d) => MA.icon.svg(window.GAME_ICONS[n] ? n : d || 'scroll-unfurled');
  const S = B.state = { el: null, page: 'world', dm: true, done: [], undone: [], filter: '', open: new Set() };
  let pages = [];

  // ---------------------------------------------------------------- pictures of the maps
  // Drawn with editors of their own, so the map that is open keeps its view, tool and selection.
  const pics = new Map(); let townEd = null, caveEd = null;
  B.picture = (what, id, dm, side) => {
    const a = app(), w = world(), was = a.dmMode; let cv = null; a.dmMode = dm;
    try {
      if (what === 'world') cv = a.worldEd.exportCanvas(side);
      else if (what === 'town') { const s = w.settlements.find((q) => q.id === id), t = s && w.towns[s.townId]; if (!t) return null; townEd = townEd || new MA.TownEditor(a); Object.assign(townEd, { world: w, stl: s, town: t, sel: null, draft: null, _ground: null }); if (!t.settings) t.settings = MA.Town.defaultSettings(); cv = townEd.exportCanvas(side); }
      else { const m = w.markers.find((q) => q.id === id), c = m && w.caves[m.caveId]; if (!c) return null; caveEd = caveEd || new MA.CaveEditor(a); caveEd.open(w, m, c); cv = caveEd.exportCanvas(side); }
    } catch (e) { console.error(e); } finally { a.dmMode = was; }
    return cv;
  };
  B.pictureUrl = (what, id, dm, side, made) => what === 'postcard' ? MA.Postcards.url(world(), MA.Vistas.byId(world(), id), side, made) : new Promise((res) => { const cv = B.picture(what, id, dm, side); if (!cv) { res(''); return; } cv.toBlob((b) => res(b ? URL.createObjectURL(b) : ''), 'image/jpeg', 0.88); });
  const dropPics = () => { for (const u of pics.values()) Promise.resolve(u).then((q) => q && URL.revokeObjectURL(q)); pics.clear(); };

  // ---------------------------------------------------------------- changing the world
  // the editors that are open take a step in their own undo first, so an undo on the map stays right
  const checkpoint = () => { const a = app(); a.worldEd.checkpoint(); if (a.mode === 'town' || a.mode === 'interior') a.townEd.checkpoint(); if (a.mode === 'interior') a.intEd.checkpoint(); if (a.mode === 'cave') a.caveEd.checkpoint(); };
  const write = (fn) => { checkpoint(); const no = fn(); if (no) { MA.dom.toast(no, 'error', 4200); return false; } app().changed(); M.settle(); return true; };
  const change = (label, redo, undo) => { if (!write(redo)) return false; S.done.push({ label, redo, undo, page: S.page }); S.undone.length = 0; bar(); return true; };
  const step = (from, to, k) => { const c = from.pop(); if (!c) return; closeEditor(); S.page = c.page; if (write(c[k])) to.push(c); draw(true); };
  B.moved = (from, to) => { if (S.page === from) S.page = to; };
  B.undo = () => step(S.done, S.undone, 'undo'); B.redo = () => step(S.undone, S.done, 'redo');
  const setField = (f, v) => { const was = f.get() || ''; if (v === was) return false; if (f.t === 'name' && !v) { MA.dom.toast('A name cannot be empty.'); return false; } return change(f.label || 'name', () => f.set(v), () => f.set(was)); };

  // ---------------------------------------------------------------- text with links
  const townOf = () => { const p = S.page, w = world(); if (p.startsWith('town:')) { const s = w.settlements.find((q) => q.id === p.slice(5)); return (s && s.townId) || ''; } if (p.startsWith('cave:')) { const m = w.markers.find((q) => q.id === p.slice(5)); return m ? 'cave:' + m.caveId : ''; } return ''; };
  B.townOf = (page) => { const was = S.page; S.page = page; const t = townOf(); S.page = was; return t; };
  const visit = (e) => { const id = B.pageOf(e, pages); if (id) B.show(id, e.id); };
  const linkTo = (e, text) => (e && (S.dm || !e.hidden) && B.pageOf(e, pages) ? h('a', { class: 'bk-link', href: '#', title: e.sub || '', onclick: (ev) => { ev.preventDefault(); ev.stopPropagation(); visit(e); } }, text) : document.createTextNode(text));
  const prose = (text, self) => M.scan(M.index(), text, townOf()).map((s) => (s.e && s.e.id !== self ? linkTo(s.e, s.t) : document.createTextNode(s.t)));

  // ---------------------------------------------------------------- writing in place
  let editor = null, stale = false; // the text that is open; whether the page has to be drawn again after it
  const closeEditor = (keep) => { if (editor) editor(keep !== false); };
  const tidy = () => setTimeout(() => { if (stale && !editor && S.el) { stale = false; draw(true); } }, 160);
  // box: the element that shows the text. show(): fills it again
  const edit = (box, f, show, one) => {
    closeEditor(); const was = f.get() || ''; const inp = h(one ? 'input' : 'textarea', { class: 'bk-input', 'aria-label': f.label || 'Name', placeholder: f.ph || '' }); if (one) inp.type = 'text'; inp.value = was; box.replaceChildren(inp); box.classList.add('editing');
    const grow = () => { if (!one) { inp.style.height = 'auto'; inp.style.height = inp.scrollHeight + 2 + 'px'; } }; inp.addEventListener('input', grow); grow(); inp.focus(); inp.setSelectionRange(was.length, was.length); let over = false;
    const end = (save) => { if (over) return; over = true; editor = null; const v = one ? inp.value.trim() : inp.value.replace(/\s+$/, ''); const hit = save && setField(f, v); box.classList.remove('editing'); show(); if (hit) stale = true; tidy(); };
    editor = end; inp.addEventListener('blur', () => end(true));
    inp.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false); box.focus(); } else if (e.key === 'Enter' && (one || e.ctrlKey || e.metaKey)) { e.preventDefault(); e.stopPropagation(); end(true); box.focus(); } });
  };
  const editable = (box, f, show, one) => { box.tabIndex = 0; box.setAttribute('role', 'button'); box.title = 'Click to edit'; box.dataset.f = (f.id || '') + (f.key || '') + (f.label || ''); box.addEventListener('click', (e) => { if (box.classList.contains('editing') || e.target.closest('a')) return; if (String(getSelection())) return; edit(box, f, show, one); }); box.addEventListener('keydown', (e) => { if (e.target === box && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); edit(box, f, show, one); } }); show(); return box; };

  // ---------------------------------------------------------------- the items of a page
  const nameEl = (f) => { const box = h('span', { class: 'bk-name' }); editable(box, f, () => { const v = f.get(); box.textContent = v || f.fallback || 'Unnamed'; box.classList.toggle('none', !v); }, true); return box; };
  const R = {
    head: (i) => h('h' + (i.level + 1), { class: 'bk-h' + i.level, 'data-a': i.id || '' }, i.level === 1 ? h('span', { class: 'bk-ico', html: ico(i.icon) }) : null, i.text, i.sub ? h('small', {}, i.sub) : null),
    name: (i) => { const e = i.id && M.index().byId.get(i.id); return h('h' + (i.level + 1), { class: 'bk-h' + i.level, 'data-a': i.id || '' }, h('span', { class: 'bk-ico', html: ico(i.icon, 'pin') }), nameEl(i), i.sub ? h('small', {}, i.sub) : null, e && i.level < 4 && e.kind !== 'realm' ? h('button', { type: 'button', class: 'bk-go', title: 'Show it on the map', 'aria-label': 'Show ' + (i.get() || 'it') + ' on the map', onclick: () => { B.close(); M.go(e); }, html: ico('position-marker', 'pin') }) : null); },
    field: (f) => {
      if (f.secret && !S.dm) return null; if (!f.get() && !f.keep) return null; const box = h('div', { class: 'bk-text' });
      editable(box, f, () => { const v = f.get(); box.classList.toggle('none', !v); box.replaceChildren(...(v ? prose(v, f.o && f.o.id) : [f.ph || 'Write something…'])); });
      return h('div', { class: 'bk-field' + (f.secret ? ' secret' : '') + (f.line ? ' line' : '') + (f.get() ? '' : ' empty') }, f.bare ? null : h('span', { class: 'bk-label' }, f.label), box);
    },
    year: (f) => { if (f.quiet && !f.get()) return null; const box = h('span', { class: 'bk-text' }); editable(box, f, () => { const v = f.show(); box.textContent = v || 'Add a year'; box.classList.toggle('none', !v); }, true); return h('div', { class: 'bk-field line' + (f.get() ? '' : ' empty') }, h('span', { class: 'bk-label' }, f.label), box); },
    facts: (i) => (i.rows.length ? h('dl', { class: 'bk-facts' }, i.rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v.map((q) => (q.link ? linkTo(q.link, q.text) : document.createTextNode(q.text))))])) : null),
    note: (i) => h('p', { class: 'bk-note' }, i.text),
    image: (i) => {
      if (i.what === 'postcard') { const s = MA.Vistas.byId(world(), i.id); return s ? MA.Postcards.figure(s, { cls: 'in-book', side: 1280 }) : null; }
      const k = i.what + i.id + S.dm, box = h('figure', { class: 'bk-pic' }, h('div', { class: 'bk-wait' }, 'Drawing the map…'), h('figcaption', {}, i.caption)); const put = (u) => { if (!u) { box.remove(); return; } const im = h('img', { alt: i.caption, src: u }); box.replaceChild(im, box.firstChild); };
      if (!pics.has(k)) pics.set(k, new Promise((r) => setTimeout(() => r(S.el ? B.pictureUrl(i.what, i.id, S.dm, 1500) : ''), 40))); Promise.resolve(pics.get(k)).then((u) => { pics.set(k, u); put(u); }); return box;
    },
    fold: (i) => {
      const open = S.open.has(i.id), body = open ? render(i.items()) : [];
      return h('div', { class: 'bk-fold' + (open ? ' open' : ''), 'data-a': i.id }, h('div', { class: 'bk-row' }, h('button', { type: 'button', class: 'bk-tog', 'aria-expanded': String(open), 'aria-label': (open ? 'Close ' : 'Open ') + i.title, onclick: () => { if (open) S.open.delete(i.id); else S.open.add(i.id); draw(true); } }, open ? '▾' : '▸'), h('b', {}, i.title), i.people.length ? h('span', { class: 'bk-who' }, i.people.flatMap((p, n) => [n ? ', ' : '', h('span', { 'data-a': p.link.id }, p.text), p.sub ? ' (' + p.sub + ')' : ''])) : null), ...body);
    },
    timebar: () => {
      const w = world(), gaps = C.gaps(w), num = (label, get, set, width) => { const i = h('input', { type: 'text', value: get(), style: { width } }); i.addEventListener('change', () => { const was = get(); if (i.value === was) return; const v = i.value; change(label, () => set(v), () => set(was)); draw(true); }); return h('label', {}, label, i); };
      return h('div', { class: 'bk-timebar' }, num('Current year', () => String(C.now(w)), (v) => { const y = C.parse(v); if (y == null) return 'A year is a number.'; C.setNow(w, y); return ''; }, '80px'), num('Written after the year', () => C.read(w).era || '', (v) => { C.of(w).era = v.trim(); }, '110px'),
        h('button', { type: 'button', class: 'btn primary', onclick: () => eventForm(null) }, 'Add an event'), gaps ? h('button', { type: 'button', class: 'btn', title: 'Fills in founding years and the start of reigns where there are none. You can change or undo them.', onclick: suggest }, 'Suggest missing dates') : null);
    },
    event: (i) => { const { e } = i, w = world(); if (e.o.secret && !S.dm) return null; const src = e.kind === 'event' ? null : M.index().byId.get(e.o.id);
      return h('div', { class: 'bk-event' + (e.o.secret ? ' secret' : ''), 'data-a': i.id }, h('span', { class: 'bk-year' }, e.year < 0 ? C.label(w, e.year) : String(e.year) + (e.to != null && e.to !== e.year ? '–' + e.to : '')), h('span', { class: 'bk-ico', html: ico(e.icon) }), h('div', {}, h('div', {}, prose(e.text)), e.detail ? h('div', { class: 'bk-detail' }, prose(e.detail)) : null), h('button', { type: 'button', class: 'bk-go', title: src ? 'Change the date on its page' : 'Edit this event', 'aria-label': src ? 'Go to its page' : 'Edit this event', onclick: () => (src ? visit(src) : eventForm(e.o)), html: ico('pencil') })); },
  };
  // texts under a person in a building are set in, like the name above them
  const render = (items) => { let deep = false; return items.map((i) => { if (i.level) deep = i.level === 4; const el = R[i.t] ? R[i.t](i) : null; if (el && deep) el.classList.add('deep'); return el; }).filter(Boolean); };

  // ---------------------------------------------------------------- the timeline
  const suggest = () => { const w = world(), was = JSON.stringify([w.chronicle || null, w.settlements.map((s) => s.founded), (w.leaders || []).map((l) => l.since)]); let n = 0; const back = () => { const [c, f, r] = JSON.parse(was); if (c) w.chronicle = c; else delete w.chronicle; const put = (o, k, v) => { if (v == null) delete o[k]; else o[k] = v; }; w.settlements.forEach((s, i) => put(s, 'founded', f[i])); (w.leaders || []).forEach((l, i) => put(l, 'since', r[i])); }; change('dates', () => { n = C.suggest(w); }, back); MA.dom.toast(n + (n === 1 ? ' date' : ' dates') + ' filled in. Undo takes them out again.'); draw(true); };
  const eventForm = async (ev) => {
    const w = world(), e = ev || { year: C.now(w), text: '', detail: '' }, f = (label, k, x) => h('label', { class: 'fld' }, h('span', {}, label), h(x && x.rows ? 'textarea' : 'input', Object.assign({ 'data-e': k }, x || { type: 'text' }), x && x.rows ? e[k] || '' : null)); const body = h('div', { class: 'form' }, h('div', { class: 'row2' }, f('Year', 'year'), f('Until (optional)', 'to')), f('What happened', 'text', { rows: 2, placeholder: 'The War of the Two Crowns begins' }), f('More about it (optional)', 'detail', { rows: 4 }), h('label', { class: 'fld chk' }, h('input', { type: 'checkbox', 'data-e': 'secret', checked: !!e.secret }), h('span', {}, 'Secret (left out of the player version)'))); for (const k of ['year', 'to']) body.querySelector(`[data-e=${k}]`).value = e[k] == null ? '' : e[k];
    const got = await MA.dom.modal({ title: ev ? 'Edit event' : 'Add an event', body, buttons: [{ label: 'Cancel', value: null }].concat(ev ? [{ label: 'Remove', danger: true, value: 'remove' }] : [], [{ label: ev ? 'Save' : 'Add', primary: true, value: (box) => { const q = (k) => box.querySelector(`[data-e=${k}]`); return { year: C.parse(q('year').value), to: C.parse(q('to').value), text: q('text').value.trim(), detail: q('detail').value.trim(), secret: q('secret').checked }; } }]) });
    if (!got || !S.el) return; if (got !== 'remove' && (got.year == null || !got.text)) { MA.dom.toast('An event needs a year and a few words on what happened.', 'error', 3600); return; }
    // the list is swapped as a whole, so that undo and redo always meet the list they left
    const old = w.chronicle ? w.chronicle.events.slice() : null; const list = C.of(w).events.slice(), at = ev ? list.findIndex((q) => q.id === ev.id) : -1; if (got === 'remove') list.splice(at, 1); else { if (got.to == null || got.to <= got.year) delete got.to; if (!got.secret) delete got.secret; if (ev) { const n = Object.assign({}, ev, got); if (got.to == null) delete n.to; if (!got.secret) delete n.secret; if (got.year !== ev.year) delete n.day; list[at] = n; } else list.push(Object.assign({ id: MA.util.uid('ev') }, got)); }
    change('event', () => { C.of(w).events = list; }, () => { if (old) C.of(w).events = old; else delete w.chronicle; }); draw(true);
  };

  // ---------------------------------------------------------------- the window
  const GROUPS = ['', 'Realms', 'Settlements', 'Wilds'];
  const contents = () => {
    const box = S.el.querySelector('.bk-toc'), q = S.filter.trim().toLowerCase(), st = box.scrollTop; const row = (p) => h('button', { type: 'button', class: 'bk-t' + (p.id === S.page ? ' on' : ''), 'aria-current': p.id === S.page ? 'page' : null, onclick: () => B.show(p.id), html: ico(p.icon, 'pin') + '<span></span>' }); const named = (b, t, sub) => { const s = b.lastChild; s.textContent = t; if (sub) s.appendChild(h('small', {}, sub)); return b; }; const out = [];
    if (q) { const hits = B.index(S.dm).filter((e) => e.name.toLowerCase().includes(q) && B.pageOf(e, pages)).sort((a, b) => a.name.toLowerCase().indexOf(q) - b.name.toLowerCase().indexOf(q)).slice(0, 80); for (const e of hits) out.push(named(h('button', { type: 'button', class: 'bk-t', onclick: () => visit(e), html: ico(e.icon, 'pin') + '<span></span>' }), e.name, e.sub)); if (!hits.length) out.push(h('p', { class: 'bk-none' }, 'Nothing has that name.')); }
    else { for (const g of GROUPS) { const l = pages.filter((p) => p.group === g); if (!l.length) continue; if (g) out.push(h('div', { class: 'bk-tg' }, g)); for (const p of l) out.push(named(row(p), p.title)); } out.push(h('div', { class: 'bk-tg' }, ''), named(row({ id: 'index', icon: 'scroll-unfurled' }), 'Index')); }
    box.replaceChildren(...out); box.scrollTop = st; const on = box.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
  };
  const indexPage = () => { const out = [h('h2', { class: 'bk-h1' }, h('span', { class: 'bk-ico', html: ico('scroll-unfurled') }), 'Index')]; let last = '', ul = null; for (const e of B.index(S.dm)) { if (!B.pageOf(e, pages)) continue; const c = e.name.replace(/^The /, '').charAt(0).toUpperCase(); if (c !== last) { last = c; ul = h('ul', { class: 'bk-az' }); out.push(h('h3', { class: 'bk-h2' }, c), ul); } ul.appendChild(h('li', {}, linkTo(e, e.name), h('small', {}, e.sub))); } return out; };
  const bar = () => { if (!S.el) return; const q = (s) => S.el.querySelector(s); q('.bk-undo').disabled = !S.done.length; q('.bk-redo').disabled = !S.undone.length; for (const b of S.el.querySelectorAll('.bk-view button')) b.setAttribute('aria-pressed', String((b.dataset.v === 'dm') === S.dm)); q('.bk-title').textContent = world().name; };
  // keep: stay at the same place on the page
  const draw = (keep, anchor) => {
    if (!S.el) return; stale = false; const w = world(), box = S.el.querySelector('.bk-page'), st = box.scrollTop, had = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.f; pages = B.pages(w, S.dm); let i = pages.findIndex((p) => p.id === S.page); if (i < 0 && S.page !== 'index') { S.page = 'world'; i = 0; }
    const sheet = h('article', { class: 'bk-sheet' }), next = pages[i + 1], prev = i > 0 ? pages[i - 1] : S.page === 'index' ? pages[pages.length - 1] : null; if (S.page === 'index') sheet.append(...indexPage()); else sheet.append(...render(pages[i].items())); const hint = S.dm && S.page !== 'index' && MA.Postcards && MA.Postcards.hint(() => draw(true)); if (hint) sheet.prepend(hint);
    const turn = (p, t, cls) => (p ? h('button', { type: 'button', class: cls, onclick: () => B.show(p.id) }, t) : h('span')); sheet.append(h('nav', { class: 'bk-turn' }, turn(prev, '◂ ' + (prev || {}).title, 'prev'), turn(S.page === 'index' ? null : next || { id: 'index', title: 'Index' }, (next ? next.title : 'Index') + ' ▸', 'next'))); box.replaceChildren(sheet); box.scrollTop = keep ? st : 0; contents(); bar();
    if (keep && had) { const f = [...sheet.querySelectorAll('[data-f]')].find((q) => q.dataset.f === had); if (f) f.focus({ preventScroll: true }); }
    if (anchor) { const a = [...sheet.querySelectorAll('[data-a]')].find((q) => q.dataset.a === anchor); if (a && !a.matches('.bk-h1')) { a.scrollIntoView({ block: 'center' }); a.classList.add('flash'); setTimeout(() => a.classList.remove('flash'), 1600); } }
  };
  B.draw = draw; B.closeEditor = closeEditor;
  B.show = (id, anchor) => { closeEditor(); S.page = id; draw(false, anchor); };
  B.open = (at) => {
    if (S.el) return; const a = app(); if (!a || !a.world || a.transitioning) return; if (MA.WarUI && MA.WarUI.running) MA.WarUI.pause(); if (MA.Menu) MA.Menu.close(); if (document.activeElement) document.activeElement.blur(); M.settle();
    Object.assign(S, { page: 'world', dm: a.dmMode, done: [], undone: [], filter: '' }); S.open.clear(); const btn = (cls, title, html, go) => h('button', { type: 'button', class: 'tb ' + cls, title, onclick: go, html });
    const find = h('input', { type: 'search', placeholder: 'Find a place or person…', 'aria-label': 'Find a place or person' }); find.addEventListener('input', () => { S.filter = find.value; contents(); }); find.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const f = S.el.querySelector('.bk-toc .bk-t'); if (f) f.click(); } });
    const view = (v, t, tip) => h('button', { type: 'button', 'data-v': v, title: tip, onclick: () => { closeEditor(); S.dm = v === 'dm'; draw(true); } }, t);
    // the modal-back class tells the map's own keyboard shortcuts to keep quiet
    S.el = h('div', { class: 'bk modal-back', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'World booklet' }, h('header', { class: 'bk-bar' }, h('span', { class: 'bk-ico', html: ico('open-book') }), h('span', { class: 'bk-title' }), h('div', { class: 'bk-view', role: 'group', 'aria-label': 'Version' }, view('dm', 'DM', 'Everything, with secrets'), view('player', 'Player', 'Only what players may know')), h('span', { class: 'tb-spacer' }), btn('icon-only bk-undo', 'Undo (Ctrl+Z)', '↶', B.undo), btn('icon-only bk-redo', 'Redo (Ctrl+Y)', '↷', B.redo), btn('', 'Print the booklet or save it as a PDF', ico('tied-scroll') + '<span>Print or PDF</span>', () => { closeEditor(); B.printDialog(); }), btn('bk-x', 'Back to the map (Esc)', '<span>Close</span>', () => B.close())), h('aside', { class: 'bk-side' }, find, h('nav', { class: 'bk-toc', 'aria-label': 'Contents' })), h('div', { class: 'bk-page', tabindex: '-1' }));
    document.body.appendChild(S.el); document.addEventListener('keydown', keys, true); pages = B.pages(world(), S.dm); const e = at && M.index().byId.get(at); if (e) S.page = B.pageOf(e, pages) || 'world'; draw(false, at); S.el.querySelector('.bk-page').focus();
  };
  B.close = () => { if (!S.el) return; closeEditor(); document.removeEventListener('keydown', keys, true); S.el.remove(); S.el = null; stale = false; dropPics(); const a = app(); UI.refreshPanel(); a.updateTopbar(); a.updateUndoButtons(); a.requestRender(); };
  const keys = (e) => {
    if (!S.el || document.querySelectorAll('.modal-back').length > 1) return; const typing = /^(INPUT|TEXTAREA)$/.test(e.target.tagName || ''), mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (mod && k === 's') { e.preventDefault(); closeEditor(); app().saveNow().then(() => MA.dom.toast('Saved.')); return; } if (mod && k === 'p') { e.preventDefault(); closeEditor(); B.printDialog(); return; } if (typing) { if (e.key === 'Escape' && !editor) S.el.querySelector('.bk-page').focus(); return; }
    if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); B.undo(); } else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); B.redo(); } else if (e.key === 'Escape') { e.preventDefault(); B.close(); }
    else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !mod && !e.altKey) { const b = S.el.querySelector('.bk-turn .' + (e.key === 'ArrowRight' ? 'next' : 'prev')); if (b) b.click(); }
  };

  // ---------------------------------------------------------------- ways in: top bar, Export menu, side panel
  const props0 = UI.propsPanel;
  UI.propsPanel = function (ed) {
    const el = props0.apply(this, arguments); try { const o = ed && ed.sel && ed.getSel && ed.getSel(), lore = o && el.querySelector('.lore-sec'); if (lore && !(ed.multi && ed.multi.length > 1)) { const id = o.person && ed.town ? ed.town.id + ':' + o.person : o.leaderId || o.id; const e = M.index().byId.get(id); if (e) lore.insertBefore(UI.buttons([{ label: 'Read in the booklet', icon: 'open-book', action: () => B.open(id) }]), lore.children[1] || null); } } catch (e) { console.error(e); } return el;
  };
  const boot = () => {
    const at = document.getElementById('btn-open'); if (at) at.after(h('button', { id: 'btn-booklet', class: 'tb', title: 'World booklet: read and edit all the lore of this world, or print it', onclick: () => B.open(), html: ico('spell-book') + '<span>Booklet</span>' }));
    const menu = document.getElementById('export-menu'); if (menu) menu.appendChild(h('button', { type: 'button', onclick: (e) => { e.stopImmediatePropagation(); /* app.js would export the map as well */ menu.classList.add('hidden'); B.open(); B.printDialog(); } }, 'World booklet (PDF)'));
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(window.MA);
