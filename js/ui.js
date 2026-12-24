/* D&D Map Builder - toolbars, panels, dialogs */
'use strict';
(function (MA) {
  const U = MA.util, { h, $, $$ } = MA.dom;
  const UI = MA.ui = {};
  const collapsed = JSON.parse(localStorage.getItem('ma:collapsed') || '{}');
  const toolOrder = JSON.parse(localStorage.getItem('ma:toolOrder') || '{}'); // section titles in the user's own order, per editor
  const toolPrefs = JSON.parse(localStorage.getItem('ma:toolPrefs') || '{}'); // per editor: { favSecs, hidden: [section titles], favTools: [tool ids] }
  UI.tab = 'props';

  // ---------- the bars over the map ----------
  // The grip on a bar's side drags it anywhere on the map (class free). The place is kept as a share of the free room, so the bar
  // stays on screen at every window size. place() puts the bar where it belongs; o.width and o.left say how wide it is and where it
  // starts when that differs from what is drawn. A bar sends a 'moved' event whenever its place changes.
  const EDGE = 4, MINIMAP = 244; // the room the small map takes at the bottom right
  const movable = (bar, KEY, place, o = {}) => {
    const stage = $('#stage'), m = { at: null }, width = o.width || (() => bar.offsetWidth), left = o.left || (() => bar.offsetLeft);
    try { const q = JSON.parse(localStorage.getItem(KEY)); if (q && q.every(Number.isFinite)) m.at = q; } catch (e) { /* its usual place */ }
    const free = () => [Math.max(1, stage.clientWidth - width() - EDGE * 2), Math.max(1, stage.clientHeight - bar.offsetHeight - EDGE * 2)];
    const keep = (q) => { m.at = q; if (q) localStorage.setItem(KEY, JSON.stringify(q)); else localStorage.removeItem(KEY); place(); };
    const moveTo = (x, y) => { const [w, t] = free(); m.at = [U.clamp((x - EDGE) / w, 0, 1), U.clamp((y - EDGE) / t, 0, 1)]; place(); };
    m.spot = () => { const [w, t] = free(); return [Math.round(EDGE + m.at[0] * w), Math.round(EDGE + m.at[1] * t)]; };
    const grip = h('button', { type: 'button', class: 'wb-grip', title: 'Drag to move this bar. Double-click to put it back.', 'aria-label': 'Move this bar with the arrow keys. Home puts it back.' }); bar.prepend(grip);
    let drag = null;
    grip.addEventListener('pointerdown', (e) => { if (e.button) return; drag = { x: e.clientX, y: e.clientY, l: left(), t: bar.offsetTop, on: false }; grip.setPointerCapture(e.pointerId); });
    grip.addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (!drag.on && Math.hypot(dx, dy) < 4) return; drag.on = true; bar.classList.add('dragging'); moveTo(drag.l + dx, drag.t + dy); });
    const drop = () => { if (drag && drag.on) keep(m.at); drag = null; bar.classList.remove('dragging'); }; grip.addEventListener('pointerup', drop); grip.addEventListener('pointercancel', drop);
    grip.addEventListener('dblclick', () => keep(null));
    grip.addEventListener('keydown', (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], n = e.shiftKey ? 64 : 16; if (d) { moveTo(left() + d[0] * n, bar.offsetTop + d[1] * n); keep(m.at); } else if (e.key === 'Home') keep(null); else return; e.preventDefault(); e.stopPropagation(); });
    bar.putBack = () => keep(null); return m;
  };

  // The zoom bar: a magnifying glass that rolls the slider out and back up. The glass stays where it is: near the right edge of the
  // map the slider rolls out to the left instead (class left).
  const zoomBar = () => {
    const bar = $('#zoombar'), stage = $('#stage'); if (!bar || !stage) return; const KEY = 'ma:zoomOpen'; let open = localStorage.getItem(KEY) === '1', x = 12;
    const inner = h('div', { class: 'zb-in' }), roll = h('div', { class: 'zb-roll', id: 'zb-roll' }, inner); inner.append(...bar.childNodes); bar.removeAttribute('title');
    const glass = h('button', { id: 'zb-glass', type: 'button', 'aria-controls': 'zb-roll', html: MA.icon.svg('magnifying-glass'), onclick: () => { open = !open; localStorage.setItem(KEY, open ? '1' : '0'); place(); } }); bar.append(glass, roll);
    const base = () => bar.offsetWidth - roll.offsetWidth;
    const place = () => {
      const text = open ? 'Hide the zoom slider' : 'Show the zoom slider'; glass.title = text; glass.setAttribute('aria-label', text); glass.setAttribute('aria-expanded', String(open)); bar.classList.toggle('open', open);
      if (!bar.offsetWidth) return; const range = $('#zb-range'); range.style.width = ''; const over = m.at ? 0 : 12 + base() + inner.offsetWidth + MINIMAP - stage.clientWidth; if (over > 0) range.style.width = Math.max(50, range.offsetWidth - over) + 'px'; const full = inner.offsetWidth; roll.style.width = (open ? full : 0) + 'px'; bar.classList.toggle('free', !!m.at);
      if (m.at) { const room = stage.clientWidth - EDGE, [l, t] = m.spot(), w = base(), toLeft = l + w + full > room && l - full >= EDGE; x = l; bar.classList.toggle('left', toLeft); bar.style.left = (toLeft ? l + w - bar.offsetWidth : Math.max(EDGE, Math.min(l, room - bar.offsetWidth))) + 'px'; bar.style.top = t + 'px'; }
      else { bar.classList.remove('left'); bar.style.left = bar.style.top = ''; x = bar.offsetLeft; }
      bar.dispatchEvent(new Event('moved'));
    };
    const m = movable(bar, 'ma:zoomBarAt', () => place(), { width: base, left: () => x });
    const seen = new ResizeObserver(place); seen.observe(stage); seen.observe(bar); seen.observe(inner); place();
  };
  zoomBar();

  // The world bar: one place for what acts on the living world: the season, War, Events and so on. Files add their own buttons (class
  // wbtn, with an icon and a span) to it. It sits beside the zoom bar and clear of the small map while there is room, otherwise just
  // above the zoom bar, and drops its words (class short) only when even that is too narrow. Class down means there is little room
  // above it, so menus open below.
  UI.worldBar = () => {
    let bar = $('#worldbar'); if (bar) return bar; const stage = $('#stage'), zoom = $('#zoombar'); if (!stage || !zoom) return null;
    bar = h('div', { id: 'worldbar', role: 'toolbar', 'aria-label': 'World' }); zoom.after(bar); const HOME = 12;
    const m = movable(bar, 'ma:worldBarAt', () => place());
    const place = () => {
      if (!bar.offsetWidth) return; const room = stage.clientWidth, left = zoom.classList.contains('free') ? HOME : zoom.offsetLeft + zoom.offsetWidth + 10; bar.classList.remove('short', 'above', 'down'); bar.classList.toggle('free', !!m.at); bar.style.top = '';
      if (m.at) { if (bar.offsetWidth > room - EDGE * 2) bar.classList.add('short'); const [x, y] = m.spot(); bar.style.left = x + 'px'; bar.style.top = y + 'px'; bar.classList.toggle('down', y < 150); bar.dispatchEvent(new Event('moved')); return; }
      const above = left > HOME && bar.offsetWidth > room - left - MINIMAP; bar.classList.toggle('above', above); if (bar.offsetWidth > room - (above ? HOME : left) - MINIMAP) bar.classList.add('short'); bar.style.left = (above ? HOME : left) + 'px'; bar.dispatchEvent(new Event('moved'));
    };
    const seen = new ResizeObserver(place); seen.observe(stage); seen.observe(bar); zoom.addEventListener('moved', place); new MutationObserver(place).observe(bar, { childList: true, subtree: true, characterData: true }); return bar;
  };

  // ---------- left toolbar ----------
  // the user's order first; a section that is new since then stays after the one it normally follows
  // two sections can share a title (a town has two called Military), so each gets a key of its own
  const keyed = (secs) => { const n = {}; return secs.map((q) => { n[q.title] = (n[q.title] || 0) + 1; return Object.assign({}, q, { key: q.title + (n[q.title] > 1 ? ' #' + n[q.title] : '') }); }); };
  const inOrder = (secs, mode) => {
    const mine = toolOrder[mode]; if (!mine) return secs; const out = [...new Set(mine)].map((t) => secs.find((q) => q.key === t)).filter(Boolean);
    secs.forEach((q, i) => { if (!out.includes(q)) out.splice(i ? out.indexOf(secs[i - 1]) + 1 : 0, 0, q); }); return out;
  };
  const foldSec = (s, on) => { s.classList.toggle('collapsed', on); s.firstChild.setAttribute('aria-expanded', String(!on)); };
  let dragSec = null; // the section being dragged to a new place
  let unlocked = false; // the padlock: sections can only be moved, hidden or brought back while it is open
  const prefsOf = (mode) => Object.assign({ favSecs: [], hidden: [], favTools: [] }, toolPrefs[mode]);
  const savePrefs = (mode, p) => { toolPrefs[mode] = p; localStorage.setItem('ma:toolPrefs', JSON.stringify(toolPrefs)); };
  const flip = (list, v) => (list.includes(v) ? list.filter((q) => q !== v) : list.concat(v));
  const starOf = (on, what, act) => h('span', { class: 'tool-star' + (on ? ' on' : ''), role: 'button', 'aria-pressed': String(on), 'aria-label': (on ? 'Remove from Favourites: ' : 'Add to Favourites: ') + what, title: on ? 'Remove from Favourites' : 'Add to Favourites', draggable: 'false', onclick: (e) => { e.preventDefault(); e.stopPropagation(); act(); } }, on ? '★' : '☆');
  // Stars on the tools, and the starred ones repeated in Favourites. Runs once every add-on has put its own tools in. A tool in
  // Favourites passes its clicks on to the real one, so it behaves the same even when its section is hidden.
  const starTools = () => {
    const mode = MA.app.mode, root = $('#tools'), grid = root && root.querySelector('.tool-favs-grid'); if (!grid) return; const p = prefsOf(mode); grid.innerHTML = '';
    const toggle = (id) => { savePrefs(mode, Object.assign(prefsOf(mode), { favTools: flip(prefsOf(mode).favTools, id) })); starTools(); };
    const real = new Map($$('.tool-btn[data-tool]', root).map((b) => [b.dataset.tool, b]));
    for (const [id, b] of real) { const old = b.querySelector('.tool-star'); if (old) old.remove(); b.appendChild(starOf(p.favTools.includes(id), b.dataset.label || id, () => toggle(id))); }
    for (const id of p.favTools) {
      const b = real.get(id); if (!b) continue; const c = b.cloneNode(true); c.removeAttribute('data-tool'); c.dataset.fav = id; c.style.display = ''; c.lastChild.replaceWith(starOf(true, b.dataset.label || id, () => toggle(id)));
      c.addEventListener('click', () => b.click()); c.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', 'ma:' + id); e.dataTransfer.effectAllowed = 'copy'; }); grid.appendChild(c);
    }
    grid.parentElement.classList.toggle('hidden', !grid.children.length && !grid.parentElement.querySelector('.tool-sec')); const f = root.querySelector('.tool-filter'); if (f.value) f.dispatchEvent(new Event('input'));
  };
  const markFavs = () => $$('#tools .tool-btn[data-fav]').forEach((c) => { const b = $$('#tools .tool-btn[data-tool]').find((q) => q.dataset.tool === c.dataset.fav); c.classList.toggle('active', !!b && b.classList.contains('active')); });
  UI.buildToolbar = () => {
    const app = MA.app, ed = app.ed; const root = $('#tools'), mode = app.mode, prefs = prefsOf(mode), scroller = $('#left'), top = scroller.scrollTop; root.innerHTML = '';
    const secs = () => $$('.tool-sec', root), isShut = (s) => (collapsed[app.mode + s.dataset.key] != null ? collapsed[app.mode + s.dataset.key] : s.dataset.shut === '1');
    const saveFolds = () => localStorage.setItem('ma:collapsed', JSON.stringify(collapsed));
    const search = () => { const q = filter.value.trim().toLowerCase(); $$('.tool-btn', root).forEach((b) => { b.style.display = !q || b.dataset.label.toLowerCase().includes(q) ? '' : 'none'; }); secs().forEach((s) => { foldSec(s, !q && isShut(s)); s.style.display = !q || $$('.tool-btn', s).some((b) => b.style.display !== 'none') ? '' : 'none'; }); favs.style.display = !q || $$('.tool-btn', favs).some((b) => b.style.display !== 'none') ? '' : 'none'; };
    const filter = h('input', { type: 'search', class: 'tool-filter', placeholder: 'Find a tool…', oninput: search });
    const foldAll = (on) => { secs().forEach((s) => { collapsed[app.mode + s.dataset.key] = on; }); saveFolds(); filter.value = ''; search(); };
    const usual = keyed(ed.toolSections()).map((q) => q.key), titles = (el) => $$('.tool-sec', el).map((q) => q.dataset.key);
    const favs = h('div', { class: 'tool-favs hidden' }, h('div', { class: 'tool-favs-t' }, '★ Favourites'), h('div', { class: 'tool-grid tool-favs-grid' })), main = h('div', { class: 'tool-main' }), hid = h('div', { class: 'tool-hid' + (unlocked ? '' : ' hidden') });
    // where every section sits now becomes the saved layout
    const saveLayout = () => {
      const m = titles(main); if (m.join('|') === usual.filter((t) => m.includes(t)).join('|')) delete toolOrder[mode]; else toolOrder[mode] = m; localStorage.setItem('ma:toolOrder', JSON.stringify(toolOrder));
      savePrefs(mode, Object.assign(prefsOf(mode), { favSecs: titles(favs), hidden: titles(hid) })); UI.buildToolbar();
    };
    const zone = (el) => { el.addEventListener('dragover', (e) => { if (!dragSec) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }); el.addEventListener('drop', (e) => { if (!dragSec) return; e.preventDefault(); el.appendChild(dragSec); saveLayout(); }); };
    [favs, main, hid].forEach(zone);
    const lock = h('button', { type: 'button', class: 'tool-all tool-lock' + (unlocked ? ' on' : ''), 'aria-pressed': String(unlocked), title: unlocked ? 'Lock the sections in place' : 'Unlock to move and hide sections', 'aria-label': unlocked ? 'Lock the sections in place' : 'Unlock to move and hide sections', html: MA.icon.svg(unlocked ? 'padlock-open' : 'padlock'), onclick: () => { unlocked = !unlocked; UI.buildToolbar(); $('#tools .tool-lock').focus({ preventScroll: true }); } });
    const reset = h('button', { type: 'button', class: 'tool-all tool-reset' + (unlocked && (toolOrder[mode] || prefs.hidden.length) ? '' : ' hidden'), title: 'Put the sections back in their usual order and show the hidden ones', 'aria-label': 'Put the sections back in their usual order and show the hidden ones', onclick: () => { delete toolOrder[mode]; localStorage.setItem('ma:toolOrder', JSON.stringify(toolOrder)); savePrefs(mode, Object.assign(prefsOf(mode), { hidden: [] })); UI.buildToolbar(); } }, '↺');
    root.appendChild(filter);
    root.appendChild(h('div', { class: 'tool-alls' }, h('button', { type: 'button', class: 'tool-all', title: 'Open every section', onclick: () => foldAll(false) }, 'Expand all'), h('button', { type: 'button', class: 'tool-all', title: 'Close every section', onclick: () => foldAll(true) }, 'Collapse all'), lock, reset));
    root.append(favs, main, h('div', { class: 'tool-hid-t' + (unlocked ? '' : ' hidden') }, 'Hidden'), hid);
    const all = inOrder(keyed(ed.toolSections()), mode), pick = (list) => list.map((t) => all.find((q) => q.key === t)).filter(Boolean); const favList = pick(prefs.favSecs), hidList = pick(prefs.hidden).filter((q) => !favList.includes(q));
    if (!hidList.length) hid.appendChild(h('div', { class: 'tool-hid-hint' }, 'Drag a section here to hide it.'));
    for (const sec of favList.concat(all.filter((q) => !favList.includes(q) && !hidList.includes(q)), hidList)) {
      const key = app.mode + sec.key; const isCol = collapsed[key] != null ? collapsed[key] : (sec.title !== 'Tools' && !/Water|Terrain|Coast|Settlement|Residential|Commercial|Characters|Furniture/.test(sec.title));
      const body = h('div', { class: 'tool-grid' });
      const fold = () => { const on = !s.classList.contains('collapsed'); foldSec(s, on); collapsed[key] = on; saveFolds(); };
      const title = h('div', { class: 'tool-sec-title', role: 'button', tabindex: '0', draggable: String(unlocked), 'aria-expanded': String(!isCol), title: unlocked ? 'Drag to move this section (or Alt + ↑ / ↓). Click to open or close.' : 'Click to open or close', onclick: fold,
        onkeydown: (e) => { const up = e.key === 'ArrowUp'; if (e.key === 'Enter' || e.key === ' ') fold(); else if (unlocked && e.altKey && (up || e.key === 'ArrowDown')) { const o = up ? s.previousElementSibling : s.nextElementSibling; if (o && o.classList.contains('tool-sec')) { if (up) o.before(s); else o.after(s); saveLayout(); const t = $$('#tools .tool-sec').find((q) => q.dataset.key === sec.key); if (t) t.firstChild.focus(); } } else return; e.preventDefault(); e.stopPropagation(); },
        ondragstart: (e) => { if (!unlocked) { e.preventDefault(); return; } dragSec = s; e.dataTransfer.setData('text/x-ma-section', sec.title); e.dataTransfer.effectAllowed = 'move'; s.classList.add('dragging'); },
        ondragend: () => { dragSec = null; s.classList.remove('dragging'); secs().forEach((q) => q.classList.remove('drop-before', 'drop-after')); } }, h('span', { class: 'chev' }, '▸'), h('span', { class: 'tool-sec-name' }, sec.title),
        starOf(favList.includes(sec), sec.title, () => { const p = prefsOf(mode); savePrefs(mode, Object.assign(p, { favSecs: flip(p.favSecs, sec.key), hidden: p.hidden.filter((q) => q !== sec.key) })); UI.buildToolbar(); }));
      const half = (e) => { const r = s.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; };
      const s = h('div', { class: 'tool-sec' + (isCol ? ' collapsed' : ''), 'data-title': sec.title, 'data-key': sec.key, 'data-shut': isCol ? '1' : '0',
        ondragover: (e) => { if (!dragSec) return; e.preventDefault(); e.stopPropagation(); if (dragSec === s) return; e.dataTransfer.dropEffect = 'move'; const b = half(e); s.classList.toggle('drop-before', b); s.classList.toggle('drop-after', !b); },
        ondragleave: (e) => { if (!s.contains(e.relatedTarget)) s.classList.remove('drop-before', 'drop-after'); },
        ondrop: (e) => { if (!dragSec) return; e.preventDefault(); e.stopPropagation(); if (dragSec === s) return; if (half(e)) s.before(dragSec); else s.after(dragSec); saveLayout(); } }, title, body);
      for (const it of sec.items) {
        const b = h('button', { class: 'tool-btn' + (ed.tool === it.id ? ' active' : ''), 'data-tool': it.id, 'data-label': it.label, title: it.label + ' — ' + (it.hint || ''), draggable: it.draggable ? 'true' : null,
          onclick: () => { app.setTool(it.id); },
          ondragstart: (e) => { e.dataTransfer.setData('text/plain', 'ma:' + it.id); e.dataTransfer.effectAllowed = 'copy'; } });
        if (it.swatch) b.appendChild(h('span', { class: 'swatch', style: { background: it.swatch } }, it.icon ? h('span', { html: MA.icon.svg(it.icon) }) : ''));
        else b.appendChild(h('span', { class: 'ico', html: MA.icon.svg(it.icon) }));
        b.appendChild(h('span', { class: 'lbl' }, it.label)); body.appendChild(b);
      }
      if (sec.extra) for (const x of sec.extra) body.appendChild(h('button', { class: 'tool-wide', onclick: x.action, html: MA.icon.svg(x.icon) + ' ' + U.esc(x.label) }));
      (favList.includes(sec) ? favs : hidList.includes(sec) ? hid : main).appendChild(s);
    }
    scroller.scrollTop = top; queueMicrotask(starTools);
  };
  UI.markTool = () => { $$('.tool-btn').forEach((b) => b.classList.toggle('active', b.dataset.tool === MA.app.ed.tool)); queueMicrotask(markFavs); };

  // ---------- form helper ----------
  // fields: [{k,label,type,opts,min,max,step,ph,rows,full}]
  UI.form = (obj, fields, onChange) => {
    const app = MA.app; const wrap = h('div', { class: 'form' }); let cpDone = false;
    const cp = () => { if (!cpDone) { app.ed.checkpoint(); cpDone = true; } };
    for (const f of fields) {
      if (f.type === 'heading') { wrap.appendChild(h('div', { class: 'form-h' }, f.label)); continue; }
      if (f.type === 'icon') { const cur = (f.get ? f.get(obj) : obj[f.k]) || f.def; const btn = h('button', { class: 'btn icon-pick-btn', type: 'button', html: MA.icon.svg(cur) + ' <span>Change icon…</span>' });
        btn.onclick = () => MA.iconPicker(cur, f.def).then((name) => { if (name === null) return; app.ed.checkpoint(); const v = name === f.def ? '' : name; if (f.set) f.set(obj, v); else obj[f.k] = v; onChange && onChange(f.k, v); app.changed(); UI.refreshPanel(); });
        wrap.appendChild(h('div', { class: 'fld' }, h('span', {}, f.label), btn)); continue; }
      if (f.type === 'html') { wrap.appendChild(h('div', { class: 'form-note', html: f.html })); continue; }
      const get = () => (f.get ? f.get(obj) : obj[f.k]); const set = (v) => { if (f.set) f.set(obj, v); else obj[f.k] = v; onChange && onChange(f.k, v); app.changed(); };
      let inp;
      const v = get();
      if (f.type === 'textarea') inp = h('textarea', { rows: f.rows || 3, placeholder: f.ph || '', 'data-k': f.k }, v == null ? '' : String(v));
      else if (f.type === 'select') { inp = h('select', { 'data-k': f.k }); for (const o of f.opts) { if (o.group) { const og = h('optgroup', { label: o.group }); for (const q of o.items) og.appendChild(h('option', { value: q[0], selected: String(v) === String(q[0]) }, q[1])); inp.appendChild(og); } else inp.appendChild(h('option', { value: o[0], selected: String(v) === String(o[0]) }, o[1])); } }
      else if (f.type === 'checkbox') inp = h('input', { type: 'checkbox', checked: !!v, 'data-k': f.k });
      else if (f.type === 'color') inp = h('input', { type: 'color', value: v || f.def || '#888888', 'data-k': f.k });
      else if (f.type === 'range') inp = h('input', { type: 'range', min: f.min, max: f.max, step: f.step || 1, value: v, 'data-k': f.k });
      else if (f.type === 'number') inp = h('input', { type: 'number', min: f.min, max: f.max, step: f.step || 1, value: Math.round(v * 100) / 100, 'data-k': f.k });
      else inp = h('input', { type: 'text', value: v == null ? '' : v, placeholder: f.ph || '', 'data-k': f.k });
      const out = f.type === 'range' ? h('span', { class: 'rng-val' }, f.fmt ? f.fmt(v) : String(v)) : null;
      const conv = (x) => f.type === 'range' || f.type === 'number' ? +x : f.type === 'checkbox' ? inp.checked : x;
      if (f.type === 'checkbox' || f.type === 'select') inp.addEventListener('change', () => { if (f.noHistory !== true) cp(); cpDone = false; set(conv(inp.value)); if (f.refresh) UI.refreshPanel(); });
      else { inp.addEventListener('focus', () => { cpDone = false; }); inp.addEventListener('input', () => { if (!f.noHistory) cp(); const x = conv(inp.value); if (out) out.textContent = f.fmt ? f.fmt(x) : String(x); set(x); }); inp.addEventListener('change', () => { cpDone = false; if (f.refresh) UI.refreshPanel(); }); }
      if (f.type === 'checkbox') wrap.appendChild(h('label', { class: 'fld chk' }, inp, h('span', {}, f.label)));
      else wrap.appendChild(h('label', { class: 'fld' + (f.full ? ' full' : '') }, h('span', {}, f.label, out ? ' ' : '', out || ''), inp));
    }
    return wrap;
  };
  UI.buttons = (list) => h('div', { class: 'btn-row' }, list.filter(Boolean).map((b) => h('button', { class: 'btn' + (b.primary ? ' primary' : '') + (b.danger ? ' danger' : ''), onclick: b.action, title: b.title || '', html: (b.icon ? MA.icon.svg(b.icon) + ' ' : '') + U.esc(b.label) })));
  UI.focusField = (k) => { UI.setTab('props'); setTimeout(() => { const el = $(`#panel [data-k="${k}"]`); if (el) { let q = el.closest('.head-shut'); while (q && !q.matches('.form-fold')) q = q.previousElementSibling; if (q) q.click(); el.focus(); if (el.select) el.select(); } }, 30); };

  // ---------- right panel ----------
  UI.setTab = (t) => { UI.tab = t; $$('.ptab').forEach((b) => b.classList.toggle('active', b.dataset.tab === t)); UI.refreshPanel(); };
  UI.refreshPanel = () => {
    const app = MA.app; if (!app || !app.ed) return; const p = $('#panel'); const st = p.scrollTop; p.innerHTML = ''; const ed = app.ed;
    if (UI.tab === 'layers') p.appendChild(UI.layersPanel(ed)); else if (UI.tab === 'map') p.appendChild(UI.settingsPanel(ed)); else p.appendChild(UI.propsPanel(ed));
    p.scrollTop = st; UI.updateBreadcrumb();
  };
  const head = (icon, title, sub) => h('div', { class: 'p-head' }, h('span', { class: 'p-ico', html: MA.icon.svg(icon || 'scroll-unfurled') }), h('div', {}, h('div', { class: 'p-title' }, title || ''), sub ? h('div', { class: 'p-sub' }, sub) : ''));
  const toolInfo = (ed) => { const t = ed.toolSections().flatMap((s) => s.items).find((i) => i.id === ed.tool); return t ? h('div', { class: 'tool-info' }, head(t.icon || 'arrow-cursor', t.label, 'Active tool'), h('p', { class: 'hint' }, t.hint || '')) : h('div'); };

  UI.propsPanel = (ed) => {
    const app = MA.app; const wrap = h('div'); if (ed.propsPanel) return ed.propsPanel(wrap, head, toolInfo);
    if (ed.kind === 'world') {
      const o = ed.getSel(); const w = ed.world; const refreshR = () => app.requestRender();
      if (o && ed.sel.type === 'settlement') {
        wrap.appendChild(head(MA.SETTLEMENTS[o.type].icon, o.name, MA.SETTLEMENTS[o.type].name));
        wrap.appendChild(UI.buttons([{ label: MA.isCaveSettlement && MA.isCaveSettlement(o) ? (o.caveId && w.caves && w.caves[o.caveId] ? 'Enter Cave ▸' : 'Explore Cave ▸') : 'Enter Town ▸', primary: true, icon: MA.isCaveSettlement && MA.isCaveSettlement(o) ? 'cave-entrance' : 'medieval-village-01', action: () => app.enterTown(o) }, ...(MA.hasMine && MA.hasMine(o) ? [{ label: o.mine && o.mine.caveId && w.caves && w.caves[o.mine.caveId] ? 'Enter the mine ▸' : 'Explore the mine ▸', icon: 'mining', action: () => app.enterMine(o) }] : []), MA.Explore ? { label: 'Explore in 3D', icon: 'mountain-road', action: () => MA.Explore.open(app.world, { at: o.id }) } : null].filter(Boolean)));
        wrap.appendChild(UI.form(o, [
          { k: 'name', label: 'Settlement name' },
          { k: 'type', label: 'Settlement type', type: 'select', opts: Object.entries(MA.SETTLEMENTS).map(([k, v]) => [k, v.name]), refresh: true },
          { k: 'notes', label: 'Notes & lore', type: 'textarea', rows: 5, ph: 'History, rulers, population, rumours…' },
          { k: 'hidden', label: 'Hidden from players (DM view only)', type: 'checkbox' },
          { type: 'heading', label: 'Appearance' },
          { k: 'icon', label: 'Map icon', type: 'icon', def: MA.SETTLEMENTS[o.type].icon },
          { k: 'scale', label: 'Icon & name size', type: 'range', min: 0.5, max: 3, step: 0.05, get: (x) => x.scale || 1, fmt: (v) => Math.round(v * 100) + '%' },
          { k: 'color', label: 'Icon colour', type: 'color', def: '#7a1f1f' },
          { k: 'labelColor', label: 'Name colour', type: 'color', def: '#3a2817' },
        ], refreshR));
        wrap.appendChild(UI.buttons([{ label: 'Reset appearance', action: () => { ed.checkpoint(); delete o.icon; delete o.scale; delete o.color; delete o.labelColor; app.changed(); UI.refreshPanel(); } }]));
        wrap.appendChild(h('div', { class: 'form-note' }, `Location: ${o.x.toFixed(1)}, ${o.y.toFixed(1)} · ${o.townId && w.towns[o.townId] ? w.towns[o.townId].objects.filter((b) => b.kind === 'building').length + ' buildings designed' : 'Town not yet designed (choose its size and contents when you enter)'}`));
        wrap.appendChild(UI.buttons([{ label: 'Delete', danger: true, icon: 'trash-can', action: () => ed.deleteSel() }]));
      } else if (o && ed.sel.type === 'marker' && MA.WorldExtras && MA.WorldExtras.isSpecial(o)) { MA.WorldExtras.panel(wrap, o, ed, head);
      } else if (o && ed.sel.type === 'marker') {
        wrap.appendChild(head(MA.MARKERS[o.type].icon, o.name, 'Location marker'));
        if (MA.CAVE_MARKERS && MA.CAVE_MARKERS.includes(o.type)) wrap.appendChild(UI.buttons([{ label: (o.caveId && w.caves && w.caves[o.caveId] ? 'Enter Cave ▸' : 'Explore Cave ▸'), primary: true, icon: 'cave-entrance', action: () => app.enterCave(o) }]));
        wrap.appendChild(UI.form(o, [{ k: 'name', label: 'Name' }, { k: 'type', label: 'Marker type', type: 'select', opts: Object.entries(MA.MARKERS).map(([k, v]) => [k, v.name]), refresh: true }, { k: 'icon', label: 'Map icon', type: 'icon', def: MA.MARKERS[o.type].icon }, { k: 'scale', label: 'Size', type: 'range', min: 0.5, max: 3, step: 0.05, get: (x) => x.scale || 1, fmt: (v) => Math.round(v * 100) + '%' }, { k: 'color', label: 'Colour', type: 'color' }, { k: 'notes', label: 'Notes', type: 'textarea', rows: 5 }, { k: 'hidden', label: 'Hidden from players (DM view only)', type: 'checkbox' }], refreshR));
        wrap.appendChild(UI.buttons([{ label: 'Delete', danger: true, icon: 'trash-can', action: () => ed.deleteSel() }]));
      } else if (o && ed.sel.type === 'label') {
        wrap.appendChild(head('quill', o.text, 'Map label'));
        wrap.appendChild(UI.form(o, [{ k: 'text', label: 'Text' }, { k: 'style', label: 'Style', type: 'select', opts: [['region', 'Kingdom / region (large capitals)'], ['water', 'Sea / water (italic)'], ['place', 'Place name']] }, { k: 'size', label: 'Size', type: 'range', min: 0.5, max: 30, step: 0.1 }, { k: 'color', label: 'Colour (blank = theme)', type: 'color', def: '#3a2817' }], refreshR));
        wrap.appendChild(UI.buttons([{ label: 'Reset colour', action: () => { ed.checkpoint(); o.color = ''; app.changed(); UI.refreshPanel(); } }, { label: 'Delete', danger: true, icon: 'trash-can', action: () => ed.deleteSel() }]));
      } else if (o && ed.sel.type === 'line') {
        const def = MA.WORLD_LINES[o.kind]; wrap.appendChild(head(def.icon, o.name || def.name, def.name));
        wrap.appendChild(UI.form(o, [{ k: 'kind', label: 'Type', type: 'select', opts: Object.entries(MA.WORLD_LINES).map(([k, v]) => [k, v.name]), refresh: true }, { k: 'name', label: 'Name', ph: o.kind === 'river' ? 'e.g. River Ashwater' : '' }, { k: 'width', label: 'Width', type: 'range', min: 0.2, max: 5, step: 0.05 }, { k: 'color', label: 'Colour (blank = theme)', type: 'color', def: o.kind === 'border' ? '#8b2a2a' : '#6f8f95' }], refreshR));
        wrap.appendChild(h('p', { class: 'hint' }, 'Drag the white points to reshape. Drag the line to move it.' + (o.kind === 'river' ? ' Rivers widen toward their final point (the mouth).' : '')));
        wrap.appendChild(UI.buttons([o.kind === 'river' ? { label: 'Reverse flow', action: () => { ed.checkpoint(); o.points = o.points.slice().reverse(); app.changed(); } } : null, { label: 'Reset colour', action: () => { ed.checkpoint(); o.color = ''; app.changed(); } }, { label: 'Delete', danger: true, icon: 'trash-can', action: () => ed.deleteSel() }]));
      } else {
        wrap.appendChild(toolInfo(ed));
        if (ed.isBrush()) { const flds = [{ label: 'Brush size', type: 'range', min: 0, max: 100, step: 0.5, fmt: (v) => { const R = MA.Water.MIN_BRUSH * Math.pow(40 / MA.Water.MIN_BRUSH, v / 100); return (R < 1 ? (R * 2).toFixed(2) : R < 10 ? (R * 2).toFixed(1) : Math.round(R * 2)) + ' squares wide'; }, get: () => Math.log(ed.brush / MA.Water.MIN_BRUSH) / Math.log(40 / MA.Water.MIN_BRUSH) * 100, set: (_, v) => { ed.brush = MA.Water.MIN_BRUSH * Math.pow(40 / MA.Water.MIN_BRUSH, v / 100); }, noHistory: true }];
          if (ed.fineBrush && ed.fineBrush() && MA.Water) flds.push({ label: 'Edge', type: 'range', min: 0, max: 1, step: 0.05, fmt: (v) => (v < 0.05 ? 'smooth' : v < 0.3 ? 'slightly rough' : v < 0.6 ? 'uneven' : v < 0.85 ? 'rough' : 'very rough'), get: () => MA.Water.tool.edge, set: (_, v) => { MA.Water.tool.edge = v; }, noHistory: true });
          if (/raise|lower|smooth|roughen/.test(ed.tool)) flds.push({ label: 'Strength', type: 'range', min: 1, max: 10, get: () => ed.strength, set: (_, v) => { ed.strength = v; }, noHistory: true });
          if (ed.tool.startsWith('terrain:')) flds.push({ label: 'Terrain brushes may create new land over water', type: 'checkbox', get: () => ed.createLand, set: (_, v) => { ed.createLand = v; }, noHistory: true });
          wrap.appendChild(UI.form({}, flds, () => app.requestRender())); wrap.appendChild(h('p', { class: 'hint' }, 'Tip: [ and ] change brush size. The smallest sizes paint inside a single map square, so zoom in for fine detail. Hold Space or use the middle mouse button to pan while painting.')); }
        if (ed.tool === 'label') wrap.appendChild(UI.form({}, [{ label: 'Label style', type: 'select', opts: [['region', 'Kingdom / region'], ['water', 'Sea / water'], ['place', 'Place name']], get: () => ed.labelStyle, set: (_, v) => { ed.labelStyle = v; }, noHistory: true }]));
        wrap.appendChild(h('div', { class: 'form-h' }, 'This World'));
        wrap.appendChild(UI.form(w, [{ k: 'name', label: 'World name', noHistory: true }], () => UI.updateBreadcrumb()));
        wrap.appendChild(h('div', { class: 'stats' }, h('div', {}, h('b', {}, w.W + ' × ' + w.H), ' cells'), h('div', {}, h('b', {}, String(w.settlements.length)), ' settlements'), h('div', {}, h('b', {}, String(Object.keys(w.towns).length)), ' towns designed'), h('div', {}, h('b', {}, String(w.lines.filter((l) => l.kind === 'river').length)), ' rivers')));
        wrap.appendChild(UI.buttons([{ label: 'Random world…', icon: 'perspective-dice-six-faces-random', action: () => app.newWorldDialog(true) }]));
        wrap.appendChild(h('p', { class: 'hint' }, 'Place a settlement from the left toolbar, then double-click it (or select it and press "Enter Town") to design the town.'));
      }
      return wrap;
    }
    if (ed.kind === 'town') {
      const o = ed.getSel(); const t = ed.town; const rr = () => app.requestRender();
      if (o && ed.sel.type === 'obj' && o.kind === 'building') {
        const def = MA.BUILDINGS[o.type]; wrap.appendChild(head(def.icon, o.name || def.name, def.name + (o.hidden ? ' · hidden' : '')));
        if (!(MA.NO_INTERIOR || []).includes(o.type)) wrap.appendChild(UI.buttons([{ label: 'Open Interior ▸', primary: true, icon: 'wooden-door', action: () => app.enterBuilding(o) }]));
        wrap.appendChild(UI.form(o, [
          { type: 'heading', label: 'Information' },
          { k: 'name', label: 'Building name' },
          { k: 'type', label: 'Building type', type: 'select', opts: MA.BUILDING_CATS.map((c) => ({ group: c.name, items: Object.entries(MA.BUILDINGS).filter(([, b]) => b.cat === c.key).map(([k, b]) => [k, b.name]) })), refresh: true },
          { k: 'description', label: 'Description', type: 'textarea', rows: 3 },
          { k: 'owner', label: 'Owner or resident' },
          { k: 'npcs', label: 'Important NPCs', type: 'textarea', rows: 3 },
          { k: 'services', label: 'Items or services available', type: 'textarea', rows: 3 },
          { k: 'quests', label: 'Quests & secrets', type: 'textarea', rows: 3 },
          { k: 'notes', label: 'Additional notes', type: 'textarea', rows: 3 },
          { k: 'hidden', label: 'Hidden location (visible in DM view only)', type: 'checkbox', refresh: true },
          { type: 'heading', label: 'Appearance' },
          { k: 'color', label: 'Roof colour', type: 'color', def: def.roof },
          { k: 'wallColor', label: 'Stone / wall colour', type: 'color', def: '#a39d90' },
          { k: 'style', label: 'Style', type: 'select', opts: Object.entries(MA.ROOF_STYLES).map(([k, v]) => [k, v]) },
          { k: 'w', label: 'Width (ft)', type: 'number', min: 2, max: 600 }, { k: 'h', label: 'Depth (ft)', type: 'number', min: 2, max: 600 },
          { k: 'rot', label: 'Rotation', type: 'range', min: -3.1416, max: 3.1416, step: 0.0436, fmt: (v) => Math.round(v * 57.3) + '°' },
        ], rr));
        wrap.appendChild(UI.buttons([{ label: 'Reset colours', action: () => { ed.checkpoint(); o.color = ''; o.wallColor = ''; app.changed(); UI.refreshPanel(); } }, { label: 'Duplicate', icon: 'stone-block', action: () => ed.duplicateSel() }]));
        wrap.appendChild(UI.buttons([{ label: 'To front', action: () => ed.arrange(1) }, { label: 'To back', action: () => ed.arrange(-1) }, { label: 'Delete', danger: true, icon: 'trash-can', action: () => ed.deleteSel() }]));
        return wrap;
      }
      if (o && ed.sel.type === 'obj') {
        if (o.kind === 'decor') { const d = MA.DECOR[o.type]; wrap.appendChild(head(d.icon, d.name, 'Decoration')); wrap.appendChild(UI.form(o, [{ k: 'type', label: 'Type', type: 'select', opts: Object.entries(MA.DECOR).map(([k, v]) => [k, v.name]) }, { k: 'color', label: 'Colour', type: 'color', def: '#6f9a45' }, { k: 'w', label: 'Width (ft)', type: 'number', min: 1, max: 300 }, { k: 'h', label: 'Depth (ft)', type: 'number', min: 1, max: 300 }, { k: 'rot', label: 'Rotation', type: 'range', min: -3.1416, max: 3.1416, step: 0.0436, fmt: (v) => Math.round(v * 57.3) + '°' }], rr)); }
        else if (o.kind === 'poi') { const d = MA.POIS[o.type]; wrap.appendChild(head(d.icon, o.name, d.name)); wrap.appendChild(UI.form(o, [{ k: 'name', label: 'Name' }, { k: 'type', label: 'Type', type: 'select', opts: Object.entries(MA.POIS).map(([k, v]) => [k, v.name]), refresh: true }, { k: 'notes', label: 'Notes / secrets', type: 'textarea', rows: 6 }, { k: 'hidden', label: 'Hidden location (visible in DM view only)', type: 'checkbox' }, { k: 'color', label: 'Colour', type: 'color', def: d.color }], rr)); }
        else if (o.kind === 'label') { wrap.appendChild(head('quill', o.text, 'Label')); wrap.appendChild(UI.form(o, [{ k: 'text', label: 'Text' }, { k: 'size', label: 'Size (ft)', type: 'range', min: 2, max: 120, step: 1 }, { k: 'color', label: 'Colour', type: 'color', def: '#2a1d10' }], rr)); }
        wrap.appendChild(UI.buttons([{ label: 'Duplicate', action: () => ed.duplicateSel() }, { label: 'Delete', danger: true, icon: 'trash-can', action: () => ed.deleteSel() }])); return wrap;
      }
      if (o && ed.sel.type === 'line') { const def = MA.TOWN_LINES[o.kind] || {}; wrap.appendChild(head(def.icon, o.name || def.name, def.name)); wrap.appendChild(UI.form(o, [{ k: 'kind', label: 'Type', type: 'select', opts: Object.entries(MA.TOWN_LINES).map(([k, v]) => [k, v.name]), refresh: true }, { k: 'name', label: 'Name (street / river name)' }, { k: 'width', label: 'Width (ft)', type: 'range', min: 1, max: 80, step: 0.5 }, { k: 'closed', label: 'Closed loop (ring around an area)', type: 'checkbox' }, o.kind === 'castle_wall' ? { k: 'towers', label: 'Towers at corners', type: 'checkbox', get: (x) => x.towers !== false } : null, { k: 'color', label: 'Colour', type: 'color', def: '#c8a978' }].filter(Boolean), rr)); wrap.appendChild(h('p', { class: 'hint' }, 'Drag white points to reshape. Double-click the selected line to insert a point.')); wrap.appendChild(UI.buttons([{ label: 'Reset colour', action: () => { ed.checkpoint(); o.color = ''; app.changed(); } }, { label: 'Duplicate', action: () => ed.duplicateSel() }, { label: 'Delete', danger: true, icon: 'trash-can', action: () => ed.deleteSel() }])); return wrap; }
      if (o && ed.sel.type === 'poly') { wrap.appendChild(head(o.kind === 'water' ? 'waves' : 'vertical-banner', o.name || 'Area', o.kind)); wrap.appendChild(UI.form(o, [{ k: 'kind', label: 'Area type', type: 'select', opts: [['district', 'District'], ['water', 'Lake / sea'], ['plaza', 'Paved plaza'], ['woods', 'Woodland']] }, { k: 'name', label: 'Name' }, { k: 'color', label: 'Colour', type: 'color' }, { k: 'notes', label: 'Notes', type: 'textarea', rows: 4 }], rr)); wrap.appendChild(UI.buttons([{ label: 'To back', action: () => ed.arrange(-1) }, { label: 'Delete', danger: true, icon: 'trash-can', action: () => ed.deleteSel() }])); return wrap; }
      wrap.appendChild(toolInfo(ed));
      wrap.appendChild(h('div', { class: 'form-h' }, 'This Settlement'));
      wrap.appendChild(UI.form(ed.stl, [{ k: 'name', label: 'Settlement name', noHistory: true }, { k: 'type', label: 'Settlement type', type: 'select', opts: Object.entries(MA.SETTLEMENTS).map(([k, v]) => [k, v.name]), noHistory: true }, { k: 'notes', label: 'Notes & lore', type: 'textarea', rows: 4, noHistory: true }], () => { UI.updateBreadcrumb(); rr(); }));
      if (MA.TownGround) wrap.appendChild(UI.form(t, [{ k: 'terrain', label: 'Ground texture', type: 'select', opts: MA.TownGround.LIST }], () => { if (!t.terrain || t.terrain === 'world') t.terrain = MA.TownGround.fromWorld(app.world, ed.stl); ed._ground = null; rr(); UI.refreshPanel(); }));
      wrap.appendChild(h('div', { class: 'stats' }, h('div', {}, h('b', {}, t.W + ' × ' + t.H), ' ft'), h('div', {}, h('b', {}, String(t.objects.filter((b) => b.kind === 'building').length)), ' buildings'), h('div', {}, h('b', {}, String(t.lines.filter((l) => /road|path/.test(l.kind)).length)), ' roads')));
      wrap.appendChild(UI.buttons([{ label: 'Rebuild / generate town…', icon: 'perspective-dice-six-faces-random', action: () => ed.regenerate() }]));
      wrap.appendChild(UI.buttons([{ label: '◂ Back to world map', icon: 'treasure-map', action: () => app.exitToWorld() }]));
      return wrap;
    }
    // interior
    const o = ed.getSel(); const it = ed.it; const rr = () => app.requestRender();
    if (o && ed.sel.type === 'obj') {
      if (o.kind === 'npc') { wrap.appendChild(head(o.type, o.name, o.role || 'Character')); wrap.appendChild(UI.form(o, [{ k: 'name', label: 'Name' }, { k: 'role', label: 'Role / occupation' }, { k: 'type', label: 'Portrait', type: 'select', opts: MA.NPCS ? MA.NPCS.selectOpts() : Object.entries(MA.NPC_ICONS).map(([k, v]) => [k, v]), refresh: true }, { k: 'description', label: 'Description & personality', type: 'textarea', rows: 4 }, { k: 'notes', label: 'Stats, motives & secrets', type: 'textarea', rows: 4 }, { k: 'hidden', label: 'Hidden (DM view only)', type: 'checkbox' }, { k: 'color', label: 'Token colour', type: 'color', def: '#2f5f8a' }], rr)); if (MA.NPCS) wrap.appendChild(UI.buttons([{ label: 'Re-roll name & personality', icon: 'perspective-dice-six-faces-random', action: () => MA.NPCS.reroll(ed, o) }])); }
      else if (o.kind === 'item') { wrap.appendChild(head(o.type, o.name, 'Important object')); wrap.appendChild(UI.form(o, [{ k: 'name', label: 'Name' }, { k: 'type', label: 'Icon', type: 'select', opts: Object.entries(MA.ITEM_ICONS).map(([k, v]) => [k, v]), refresh: true }, { k: 'description', label: 'Description', type: 'textarea', rows: 4 }, { k: 'value', label: 'Value' }, { k: 'notes', label: 'Notes / secrets', type: 'textarea', rows: 3 }, { k: 'hidden', label: 'Hidden (DM view only)', type: 'checkbox' }], rr)); }
      else if (o.kind === 'furniture') { const d = MA.FURNITURE[o.type]; wrap.appendChild(head('table', o.name || d.name, 'Furniture')); wrap.appendChild(UI.form(o, [{ k: 'type', label: 'Type', type: 'select', opts: Object.entries(MA.FURNITURE).map(([k, v]) => [k, v.name]) }, { k: 'name', label: 'Name / label' }, { k: 'color', label: 'Colour', type: 'color', def: d.color }, { k: 'notes', label: 'Notes', type: 'textarea', rows: 3 }, { k: 'w', label: 'Width (ft)', type: 'number', min: 0.5, max: 100, step: 0.5 }, { k: 'h', label: 'Depth (ft)', type: 'number', min: 0.5, max: 100, step: 0.5 }, { k: 'rot', label: 'Rotation', type: 'range', min: -3.1416, max: 3.1416, step: 0.0436, fmt: (v) => Math.round(v * 57.3) + '°' }], rr)); }
      else if (o.kind === 'label') { wrap.appendChild(head('quill', o.text, 'Label')); wrap.appendChild(UI.form(o, [{ k: 'text', label: 'Text' }, { k: 'size', label: 'Size (ft)', type: 'range', min: 0.5, max: 10, step: 0.1 }, { k: 'color', label: 'Colour', type: 'color', def: '#fff6e0' }], rr)); }
      wrap.appendChild(UI.buttons([{ label: 'Duplicate', action: () => ed.duplicateSel() }, { label: 'Delete', danger: true, icon: 'trash-can', action: () => ed.deleteSel() }])); return wrap;
    }
    if (o && ed.sel.type === 'line') { wrap.appendChild(head('stone-wall', 'Interior wall', '')); wrap.appendChild(UI.form(o, [{ k: 'width', label: 'Thickness (ft)', type: 'range', min: 0.3, max: 4, step: 0.1 }, { k: 'closed', label: 'Closed loop', type: 'checkbox' }], rr)); wrap.appendChild(UI.buttons([{ label: 'Delete', danger: true, icon: 'trash-can', action: () => ed.deleteSel() }])); return wrap; }
    wrap.appendChild(head(MA.BUILDINGS[ed.b.type].icon, ed.b.name || MA.BUILDINGS[ed.b.type].name, 'Building interior'));
    wrap.appendChild(h('div', { class: 'form-h' }, 'Floors'));
    const fl = h('div', { class: 'floors' }); it.floors.forEach((f, i) => fl.appendChild(h('button', { class: 'floor-btn' + (i === it.cur ? ' active' : ''), onclick: () => ed.setFloor(i) }, f.name))); wrap.appendChild(fl);
    wrap.appendChild(UI.buttons([{ label: '+ Add floor', action: async () => { const n = await MA.dom.prompt('Add floor', 'Floor name', it.floors.length === 1 ? 'Upper Floor' : 'Floor ' + (it.floors.length + 1)); if (!n) return; ed.checkpoint(); it.floors.push({ id: U.uid('fl'), name: n, objects: [], lines: [], polys: [] }); ed.setFloor(it.floors.length - 1); } }, { label: 'Rename', action: async () => { const n = await MA.dom.prompt('Rename floor', 'Floor name', ed.floor.name); if (!n) return; ed.checkpoint(); ed.floor.name = n; app.changed(); UI.refreshPanel(); } }, it.floors.length > 1 ? { label: 'Delete floor', danger: true, action: async () => { if (!(await MA.dom.confirm('Delete floor?', `Delete "${ed.floor.name}" and everything on it?`))) return; ed.checkpoint(); it.floors.splice(it.cur, 1); ed.setFloor(Math.max(0, it.cur - 1)); } } : null]));
    wrap.appendChild(UI.form(it.settings, [{ k: 'floorStyle', label: 'Floor style', type: 'select', opts: [['wood', 'Wooden planks'], ['stone', 'Flagstones'], ['tile', 'Chequered tiles'], ['dirt', 'Packed earth']] }], rr));
    wrap.appendChild(h('div', { class: 'form-h' }, 'Building information'));
    wrap.appendChild(UI.form(ed.b, [{ k: 'name', label: 'Building name' }, { k: 'owner', label: 'Owner or resident' }, { k: 'description', label: 'Description', type: 'textarea', rows: 3 }, { k: 'npcs', label: 'Important NPCs', type: 'textarea', rows: 3 }, { k: 'services', label: 'Items or services available', type: 'textarea', rows: 2 }, { k: 'quests', label: 'Quests & secrets', type: 'textarea', rows: 3 }, { k: 'notes', label: 'Additional notes', type: 'textarea', rows: 2 }], () => UI.updateBreadcrumb()));
    wrap.appendChild(toolInfo(ed));
    wrap.appendChild(UI.buttons([{ label: '◂ Back to town', icon: 'medieval-village-01', action: () => app.exitToTown() }]));
    return wrap;
  };

  UI.layersPanel = (ed) => {
    const app = MA.app; const wrap = h('div'); wrap.appendChild(head('layers' in MA.icon ? 'hexes' : 'hexes', 'Layers', 'Show or hide map layers'));
    const list = ed.layerList(); if (!list.length) { wrap.appendChild(h('p', { class: 'hint' }, 'Interiors have a single layer. Use floors to organise multi-level buildings.')); return wrap; }
    const L = ed.layers; for (const [k, label] of list) wrap.appendChild(h('label', { class: 'fld chk layer' }, h('input', { type: 'checkbox', checked: L[k] !== false, onchange: (e) => { L[k] = e.target.checked; app.changed(); } }), h('span', {}, label)));
    wrap.appendChild(h('p', { class: 'hint' }, 'Hidden layers are also left out of PNG / PDF exports.')); return wrap;
  };

  UI.settingsPanel = (ed) => {
    const app = MA.app; const wrap = h('div'); if (ed.settingsPanel) return ed.settingsPanel(wrap, head); const rr = () => app.requestRender();
    if (ed.kind === 'world') {
      const w = ed.world, s = w.settings; wrap.appendChild(head('cog', 'Map Settings', w.name));
      wrap.appendChild(UI.form(s, [{ k: 'theme', label: 'Map style', type: 'select', opts: Object.entries(MA.THEMES).map(([k, v]) => [k, v.name]), noHistory: true }], () => { ed.renderer.applyTheme(); ed.renderer.renderAll(); UI.buildToolbar(); rr(); }));
      wrap.appendChild(h('div', { class: 'form-h' }, 'Colours'));
      const th = MA.World.theme(w); const cols = [['shallow', 'Shallow water'], ['deep', 'Deep ocean'], ['ink', 'Ink & coastlines'], ['river', 'Rivers'], ['road', 'Roads'], ['border', 'Borders']].map(([k, l]) => ({ label: l, type: 'color', get: () => th[k], set: (_, v) => { s.colors[k] = v; }, noHistory: true }));
      const tcols = MA.TERRAIN.map((t) => ({ label: t.name, type: 'color', get: () => th.terrain[t.key], set: (_, v) => { s.colors[t.key] = v; }, noHistory: true }));
      const reRender = U.debounce(() => { ed.renderer.applyTheme(); ed.renderer.renderAll(); UI.buildToolbar(); rr(); }, 250);
      const f1 = UI.form({}, cols.concat(tcols), reRender); f1.classList.add('two-col'); wrap.appendChild(f1);
      wrap.appendChild(UI.buttons([{ label: 'Reset colours', action: () => { s.colors = {}; ed.renderer.applyTheme(); ed.renderer.renderAll(); app.changed(); UI.buildToolbar(); UI.refreshPanel(); } }]));
      wrap.appendChild(h('div', { class: 'form-h' }, 'Grid & scale'));
      wrap.appendChild(UI.form(s.grid, [{ k: 'type', label: 'Grid', type: 'select', opts: [['none', 'None'], ['square', 'Square'], ['hex', 'Hexagonal']], noHistory: true }, { k: 'size', label: 'Grid size (cells)', type: 'range', min: 1, max: 60, step: 0.5, noHistory: true }, { k: 'opacity', label: 'Grid opacity', type: 'range', min: 0.05, max: 1, step: 0.05, noHistory: true }, { k: 'color', label: 'Grid colour', type: 'color', noHistory: true }], () => { app.updateTopbar(); rr(); }));
      wrap.appendChild(UI.form(s, [{ k: 'milesPerCell', label: 'Miles per map cell', type: 'number', min: 0.1, max: 500, step: 0.1, noHistory: true }, { k: 'compass', label: 'Show compass rose', type: 'checkbox', noHistory: true }, { k: 'frame', label: 'Show decorative border', type: 'checkbox', noHistory: true }], rr));
      wrap.appendChild(h('div', { class: 'form-h' }, 'Map size'));
      const size = { W: w.W, H: w.H };
      wrap.appendChild(UI.form(size, [{ k: 'W', label: 'Width (cells)', type: 'number', min: 64, max: 1000, noHistory: true }, { k: 'H', label: 'Height (cells)', type: 'number', min: 48, max: 1000, noHistory: true }]));
      wrap.appendChild(UI.buttons([{ label: 'Resize map', action: async () => { const nW = U.clamp(Math.round(size.W), 64, 1000), nH = U.clamp(Math.round(size.H), 48, 1000); if (nW === w.W && nH === w.H) return; if (!(await MA.dom.confirm('Resize map?', `Resize to ${nW} × ${nH}? Land is kept centred; shrinking crops the edges. Undo history will be cleared.`, 'Resize'))) return; ed.resize(nW, nH); UI.refreshPanel(); } }]));
      return wrap;
    }
    const st = ed.settings; wrap.appendChild(head('cog', ed.kind === 'town' ? 'Town Settings' : 'Interior Settings', ''));
    wrap.appendChild(UI.form(st.grid, [{ k: 'type', label: 'Grid', type: 'select', opts: [['none', 'None'], ['square', 'Square'], ['hex', 'Hexagonal']], noHistory: true }, { k: 'size', label: 'Grid size (ft)', type: 'range', min: 1, max: 100, step: 1, noHistory: true }, { k: 'opacity', label: 'Grid opacity', type: 'range', min: 0.05, max: 1, step: 0.05, noHistory: true }, { k: 'color', label: 'Grid colour', type: 'color', noHistory: true }], () => { app.updateTopbar(); rr(); }));
    wrap.appendChild(UI.form(st, [{ k: 'snap', label: 'Snap to grid', type: 'checkbox', noHistory: true }].concat(ed.kind === 'town' ? [{ k: 'showIcons', label: 'Show building icons', type: 'checkbox', noHistory: true }, { k: 'showNames', label: 'Show building names', type: 'checkbox', noHistory: true }] : []), rr));
    if (ed.kind === 'town') { wrap.appendChild(UI.form(ed.town, [{ k: 'ground', label: 'Ground colour', type: 'color', def: ed.pal.ground, noHistory: true }], rr)); wrap.appendChild(UI.buttons([{ label: 'Reset ground colour', action: () => { delete ed.town.ground; app.changed(); UI.refreshPanel(); } }]));
      const size = { W: ed.town.W, H: ed.town.H }; wrap.appendChild(h('div', { class: 'form-h' }, 'Town map size')); wrap.appendChild(UI.form(size, [{ k: 'W', label: 'Width (ft)', type: 'number', min: 200, max: 5000, noHistory: true }, { k: 'H', label: 'Height (ft)', type: 'number', min: 200, max: 5000, noHistory: true }])); wrap.appendChild(UI.buttons([{ label: 'Apply size', action: () => { ed.checkpoint(); ed.town.W = U.clamp(Math.round(size.W), 200, 5000); ed.town.H = U.clamp(Math.round(size.H), 200, 5000); ed.fit(true); app.changed(); UI.refreshPanel(); } }])); }
    else { const size = { W: ed.it.W, H: ed.it.H }; wrap.appendChild(h('div', { class: 'form-h' }, 'Interior size')); wrap.appendChild(UI.form(size, [{ k: 'W', label: 'Width (ft)', type: 'number', min: 10, max: 400, step: 5, noHistory: true }, { k: 'H', label: 'Depth (ft)', type: 'number', min: 10, max: 400, step: 5, noHistory: true }])); wrap.appendChild(UI.buttons([{ label: 'Apply size', action: () => { ed.checkpoint(); ed.it.W = U.clamp(Math.round(size.W), 10, 400); ed.it.H = U.clamp(Math.round(size.H), 10, 400); ed.fit(true); app.changed(); UI.refreshPanel(); } }])); }
    return wrap;
  };

  // ---------- breadcrumb ----------
  UI.updateBreadcrumb = () => {
    const app = MA.app; const bc = $('#crumbs'); if (!bc || !app.world) return; bc.innerHTML = '';
    const crumb = (icon, label, onclick, cur) => h('button', { class: 'crumb' + (cur ? ' current' : ''), onclick, title: cur && app.mode === 'world' ? 'Click to rename this world' : label, html: MA.icon.svg(icon) + '<span>' + U.esc(label) + '</span>' });
    if (app.mode !== 'world') bc.appendChild(h('button', { class: 'crumb-back', title: 'Go up a level', onclick: () => (app.mode === 'interior' ? app.exitToTown() : app.exitToWorld()) }, '◂ Back'));
    bc.appendChild(crumb('treasure-map', app.world.name, app.mode === 'world' ? () => UI.renameWorld() : () => app.exitToWorld(), app.mode === 'world'));
    if (app.mode === 'cave') { const m = app.caveEd.marker; bc.appendChild(h('span', { class: 'sep' }, '›')); bc.appendChild(crumb((MA.MARKERS[m.type] || {}).icon || 'cave-entrance', m.name || 'Cave', null, true)); }
    else if (app.mode !== 'world' && app.townEd.stl) { bc.appendChild(h('span', { class: 'sep' }, '›')); bc.appendChild(crumb(MA.SETTLEMENTS[app.townEd.stl.type].icon, app.townEd.stl.name, app.mode === 'interior' ? () => app.exitToTown() : null, app.mode === 'town')); }
    if (app.mode === 'interior') { const b = app.intEd.b; bc.appendChild(h('span', { class: 'sep' }, '›')); bc.appendChild(crumb(MA.BUILDINGS[b.type].icon, (b.name || MA.BUILDINGS[b.type].name) + ' — ' + app.intEd.floor.name, null, true)); }
    document.title = (app.mode === 'world' ? app.world.name : app.mode === 'cave' ? (app.caveEd.marker.name || 'Cave') : app.mode === 'town' ? app.townEd.stl.name : (app.intEd.b.name || 'Interior')) + ' · D&D Map Builder';
  };
  UI.renameWorld = async () => { const n = await MA.dom.prompt('Rename world', 'World name', MA.app.world.name); if (n && n.trim()) { MA.app.world.name = n.trim(); MA.app.changed(); UI.refreshPanel(); } };

  // ---------- dialogs ----------
  UI.worldsDialog = async () => {
    const app = MA.app; const list = await MA.storage.list(); const body = h('div', { class: 'worlds' });
    if (!list.length) body.appendChild(h('p', {}, 'No saved worlds yet.'));
    for (const m of list) {
      const card = h('div', { class: 'world-card' + (app.world && m.id === app.world.id ? ' current' : '') },
        m.thumb ? h('img', { src: m.thumb, alt: '' }) : h('div', { class: 'noimg', html: MA.icon.svg('treasure-map') }),
        h('div', { class: 'wc-info' }, h('div', { class: 'wc-name' }, m.name), h('div', { class: 'wc-sub' }, `${m.W}×${m.H} · ${m.settlements || 0} settlements · ${m.towns || 0} towns`), h('div', { class: 'wc-sub' }, 'Saved ' + U.fmtTime(m.updated))),
        h('div', { class: 'wc-btns' },
          h('button', { class: 'btn primary', onclick: async () => { close(); await app.openWorld(m.id); } }, 'Open'),
          h('button', { class: 'btn', onclick: async () => { const n = await MA.dom.prompt('Rename world', 'World name', m.name); if (!n) return; const w = await MA.storage.load(m.id); w.name = n; await MA.storage.save(w, m.thumb); if (app.world.id === m.id) { app.world.name = n; UI.refreshPanel(); } close(); UI.worldsDialog(); } }, 'Rename'),
          h('button', { class: 'btn', onclick: async () => { const w = await MA.storage.load(m.id); w.id = U.uid('world'); w.name = m.name + ' (copy)'; w.created = Date.now(); await MA.storage.save(w, m.thumb); close(); UI.worldsDialog(); } }, 'Duplicate'),
          h('button', { class: 'btn', onclick: async () => { const w = await MA.storage.load(m.id); MA.storage.exportProject(w); } }, 'Export'),
          h('button', { class: 'btn danger', onclick: async () => { if (!(await MA.dom.confirm('Delete world?', `Delete "${m.name}" and all its towns from this browser? A snapshot is kept, so you can bring it back from Save → Recover a deleted world.`))) return; try { await MA.storage.snapshot(await MA.storage.load(m.id), 'Before it was deleted', true); } catch (e) { console.warn(e); } await MA.storage.remove(m.id); if (app.world.id === m.id) { close(); const rest = (await MA.storage.list()); if (rest.length) await app.openWorld(rest[0].id); else await app.createWorld({ random: true }); } else { close(); UI.worldsDialog(); } } }, 'Delete')));
      body.appendChild(card);
    }
    let close = () => {};
    MA.dom.modal({ title: 'Your Worlds', body, wide: true, buttons: [{ label: 'Recover deleted…', value: 'deleted' }, { label: 'Load project file…', value: 'import' }, { label: 'New world…', value: 'new' }, { label: 'Close', value: null, primary: true }], onOpen: (box, c) => { close = () => c(null); } }).then((v) => { if (v === 'new') app.newWorldDialog(); if (v === 'import') app.importProject(); if (v === 'deleted' && MA.Safety) MA.Safety.deletedDialog(); });
  };

  // ---------- headings in the right sidebar open and close ----------
  // Panels are built in many files, so this works on the finished panel: a heading owns what follows it, up to the next heading.
  const shutHeads = new Set(JSON.parse(localStorage.getItem('ma:panelShut') || '[]'));
  const headKey = (el) => el.textContent.replace(/[\d.,]+/g, '#').trim();
  const headEnds = (el) => el.matches('.form-h, .tool-info, .p-head') || !!el.querySelector(':scope > .form-h:first-child');
  const headKeeps = (el) => !!el.closest('.btn-row') && !!el.querySelector('.btn.danger') || /^◂/.test(el.textContent); // Delete and Back stay in reach
  const foldPanel = () => {
    const panel = $('#panel'); $$('.head-shut', panel).forEach((el) => el.classList.remove('head-shut'));
    for (const t of $$('.form-h', panel)) {
      const shut = shutHeads.has(headKey(t)); t.classList.add('form-fold'); t.classList.toggle('shut', shut); t.tabIndex = 0; t.setAttribute('role', 'button'); t.setAttribute('aria-expanded', String(!shut));
      if (shut) for (let el = t.nextElementSibling; el && !headEnds(el); el = el.nextElementSibling) if (!headKeeps(el)) el.classList.add('head-shut');
    }
  };
  const flipHead = (e) => {
    const t = e.target.closest('.form-fold'); if (!t || e.target.closest('button, input, select, a')) return;
    const k = headKey(t); if (!shutHeads.delete(k)) shutHeads.add(k); localStorage.setItem('ma:panelShut', JSON.stringify([...shutHeads])); foldPanel(); e.preventDefault();
  };
  const watchPanel = () => {
    const panel = $('#panel'); if (!panel) return; new MutationObserver(foldPanel).observe(panel, { childList: true, subtree: true }); foldPanel();
    panel.addEventListener('click', flipHead); panel.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.form-fold')) { flipHead(e); e.stopPropagation(); } });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchPanel); else watchPanel();
})(window.MA);
