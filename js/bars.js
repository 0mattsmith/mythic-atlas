/* D&D Map Builder - the two bars over the map: the zoom bar and the world bar (season, War, Events, Spawn, the clock)
   Each bar has a grip that drags it anywhere on the map and an arrow at its end that folds it: the world bar down to icons, the zoom
   bar down to its magnifying glass. Dragged side by side, both glow and become one bar when let go. The right-click menu joins,
   splits and folds them too, and docks them: a docked bar is a drop-down menu in the gap of the top bar.
   While joined, #zoombar sits inside #worldbar, so everything that looks for either by its id still finds it. Docking moves the bar
   into the top bar in the same way. arrange() puts both where S says they belong; place() then gives a bar its spot on the map.
   Kept per browser: localStorage ma:bars = { joined: '' | 'left' | 'right' (the zoom bar's side), mini: {zoom, world},
   dock: {zoom, world} }, ma:zoomBarAt and ma:worldBarAt = [x, y] as shares of the free room, ma:zoomOpen. */
'use strict';
(function (MA) {
  const U = MA.util, { h, $, $$ } = MA.dom, UI = MA.ui, stage = $('#stage'), zoomEl = $('#zoombar'); if (!stage || !zoomEl) { UI.worldBar = () => null; return; }
  const EDGE = 4, HOME = 12, MINIMAP = 244, GAP = 10; // MINIMAP: the room the small map takes at the bottom right
  const NEAR = 24; // how close two bars have to be, in pixels, to be joined when let go
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const kept = read('ma:bars', {}), S = { joined: /^(left|right)$/.test(kept.joined) ? kept.joined : '', mini: Object.assign({}, kept.mini), dock: Object.assign({}, kept.dock) };
  const save = () => localStorage.setItem('ma:bars', JSON.stringify(S));
  const arrow = '<svg viewBox="0 0 10 16"><path d="M7.5 2.5L2.5 8l5 5.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  // ---------------------------------------------------------------- one bar
  const bars = {}, docked = (b) => !!S.dock[S.joined ? 'world' : b.key], inside = (b) => !!S.joined && b === bars.zoom, isMini = (b) => !!S.mini[S.joined ? 'world' : b.key];
  const other = (b) => (b === bars.zoom ? bars.world : bars.zoom);
  const make = (key, el, KEY, o) => {
    const b = bars[key] = Object.assign({ key, el, at: null, width: () => el.offsetWidth, left: () => el.offsetLeft }, o); const q = read(KEY, null); if (Array.isArray(q) && q.length === 2 && q.every(Number.isFinite)) b.at = q;
    const free = () => [Math.max(1, stage.clientWidth - b.width() - EDGE * 2), Math.max(1, stage.clientHeight - el.offsetHeight - EDGE * 2)];
    b.spot = () => { const [w, t] = free(); return [Math.round(EDGE + b.at[0] * w), Math.round(EDGE + b.at[1] * t)]; };
    b.moveTo = (x, y) => { const [w, t] = free(); b.at = [U.clamp((x - EDGE) / w, 0, 1), U.clamp((y - EDGE) / t, 0, 1)]; b.place(); };
    b.keep = (at) => { b.at = at; if (at) localStorage.setItem(KEY, JSON.stringify(at)); else localStorage.removeItem(KEY); bars.zoom.place(); if (bars.world) bars.world.place(); };
    const grip = h('button', { type: 'button', class: 'wb-grip', title: 'Drag to move this bar. Drag it beside the other bar to join them. Double-click to put it back.', 'aria-label': 'Move this bar with the arrow keys. Home puts it back.' });
    b.fold = h('button', { type: 'button', class: 'wb-fold', html: arrow, onclick: () => fold(b) }); el.prepend(grip); el.append(b.fold);
    let drag = null;
    grip.addEventListener('pointerdown', (e) => { if (e.button) return; drag = { x: e.clientX, y: e.clientY, l: b.left(), t: el.offsetTop, on: false, gap: apart(b), far: false, side: '' }; grip.setPointerCapture(e.pointerId); });
    grip.addEventListener('pointermove', (e) => {
      if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y, d = Math.hypot(dx, dy); if (!drag.on && d < 4) return;
      drag.on = true; drag.far = drag.far || d > 40; el.classList.add('dragging'); b.moveTo(drag.l + dx, drag.t + dy);
      // they rest side by side, so a small nudge does not join them: only coming closer, or coming back from further away
      const g = apart(b); drag.side = g !== null && g <= NEAR && (drag.far || g < drag.gap - 4) ? sideOf() : ''; glow(b, drag.side);
    });
    const drop = (e) => { const d = drag; drag = null; el.classList.remove('dragging'); glow(null); if (!d || !d.on) return; if (d.side && e.type === 'pointerup') join(other(b), d.side); else b.keep(b.at); };
    grip.addEventListener('pointerup', drop); grip.addEventListener('pointercancel', drop); grip.addEventListener('dblclick', () => b.keep(null));
    grip.addEventListener('keydown', (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], n = e.shiftKey ? 64 : 16; if (d) { b.moveTo(b.left() + d[0] * n, el.offsetTop + d[1] * n); b.keep(b.at); } else if (e.key === 'Home') b.keep(null); else return; e.preventDefault(); e.stopPropagation(); });
    return b;
  };
  // how far apart the bars are from side to side; null when they are not in line, or not both on the map
  const canJoin = () => !!bars.world && !S.joined && !S.dock.zoom === !S.dock.world && (S.dock.zoom || !!(zoomEl.offsetWidth && bars.world.el.offsetWidth));
  const apart = () => { if (!canJoin() || S.dock.zoom) return null; const a = zoomEl.getBoundingClientRect(), c = bars.world.el.getBoundingClientRect(); return Math.abs(a.top - c.top) > 28 ? null : Math.max(a.left - c.right, c.left - a.right); };
  const mid = (el) => { const r = el.getBoundingClientRect(); return r.left + r.width / 2; }, sideOf = () => (mid(zoomEl) < mid(bars.world.el) ? 'left' : 'right');
  const hint = h('div', { id: 'barhint', role: 'status', hidden: true }, 'Let go to join the bars'); stage.append(hint);
  const glow = (b, side) => {
    for (const q of Object.values(bars)) { q.el.classList.toggle('join', !!side); q.el.classList.toggle('join-to', !!b && !side && q !== b && canJoin()); } hint.hidden = !side; if (!side) return;
    const s = stage.getBoundingClientRect(), a = zoomEl.getBoundingClientRect(), c = bars.world.el.getBoundingClientRect(), top = Math.min(a.top, c.top) - s.top, x = (Math.min(a.left, c.left) + Math.max(a.right, c.right)) / 2 - s.left;
    hint.style.left = U.clamp(x - hint.offsetWidth / 2, EDGE, Math.max(EDGE, s.width - hint.offsetWidth - EDGE)) + 'px'; hint.style.top = (top > 50 ? top - hint.offsetHeight - 12 : Math.max(a.bottom, c.bottom) - s.top + 12) + 'px';
  };

  // ---------------------------------------------------------------- joining, splitting, folding, docking
  // still: the bar that stays where it is while the other one joins it
  const join = (still, side) => {
    const free = !!still.at, x = still.left(), y = still.el.offsetTop, w = still.width(), first = (still === bars.zoom) === (side === 'left'); shutDrops();
    S.joined = side; save(); arrange(); const b = bars.world; if (free && !docked(b)) b.moveTo(first ? x : x + w - b.width(), y); b.keep(free ? b.at : null);
  };
  const split = () => {
    const b = bars.world, z = bars.zoom, free = !!b.at && !docked(b), x = b.left(), y = b.el.offsetTop, [l, r] = S.joined === 'left' ? [z, b] : [b, z]; shutDrops(); S.dock.zoom = docked(b); S.joined = ''; z.at = null; save(); arrange();
    if (free) { z.at = b.at; z.place(); const room = stage.clientWidth - EDGE, both = l.width() + GAP + r.width(), at = Math.max(EDGE, Math.min(x, room - both)), fits = at + both <= room; l.moveTo(at, y); r.moveTo(fits ? at + l.width() + GAP : at, fits ? y : y > 70 ? y - 52 : y + 52); }
    z.keep(z.at); b.keep(b.at);
  };
  const fold = (b) => { const k = S.joined ? 'world' : b.key; S.mini[k] = !S.mini[k]; if (S.mini[k] && (b === bars.zoom || S.joined)) openZoom(false); save(); arrange(); };
  const dock = (b, on) => { shutDrops(); S.dock[S.joined ? 'world' : b.key] = on; save(); arrange(); };

  // the place in the top bar, in the middle of its gap, with a drop-down for each docked bar
  const spacer = $('#topbar .tb-spacer'), room = h('div', { class: 'tb-spacer', hidden: true }), holder = h('div', { id: 'tb-dock', hidden: true }); if (spacer) spacer.after(holder, room);
  const shutDrops = (focus) => { for (const b of Object.values(bars)) if (b.slot && b.slot.classList.contains('open')) { b.slot.classList.remove('open'); b.face.setAttribute('aria-expanded', 'false'); if (focus) b.face.focus(); } };
  const slot = (b) => {
    if (b.slot) return b.slot; b.pic = h('i'); b.word = h('span'); b.note = h('em');
    b.face = h('button', { type: 'button', class: 'tb', 'aria-haspopup': 'true', 'aria-expanded': 'false', onclick: () => { const open = !b.slot.classList.contains('open'); shutDrops(); if (!open) return; $$('#topbar .dropdown > .menu').forEach((m) => m.classList.add('hidden')); b.slot.classList.add('open'); b.face.setAttribute('aria-expanded', 'true'); } }, b.pic, b.word, b.note);
    b.drop = h('div', { class: 'bar-drop' }); b.slot = h('div', { class: 'dropdown bar-dock', 'data-bar': b.key }, b.face, b.drop); holder.append(b.slot); return b.slot;
  };
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest || !e.target.closest('.bar-dock, .ctx-menu')) shutDrops(); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('.bar-dock.open') && !$('.ctx-menu')) { e.stopPropagation(); e.preventDefault(); shutDrops(true); } });
  holder.addEventListener('click', (e) => { if (e.target.closest('.bar-drop > * > .wbtn, .season-list .wbtn')) shutDrops(); }); // chosen; the zoom slider stays open

  const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; }, setHtml = (el, t) => { if (el._html !== t) el._html = el.innerHTML = t; };
  // what the buttons in the top bar show: the season, events that wait for an answer and whether time runs, or how far the map is zoomed in
  const faces = () => {
    const { world: w, zoom: z } = bars; if (z.slot) { setHtml(z.pic, MA.icon.svg('magnifying-glass')); setText(z.word, $('#zb-val').textContent + ' ▾'); z.face.title = 'Zoom and move arrows. Right-click to return the bar to the map.'; }
    if (!w || !w.slot) return; const s = $('#btn-season i'), n = $('#wb-events i'), c = $('#btn-clock'); setHtml(w.pic, (s && s.innerHTML) || MA.icon.svg('treasure-map')); setText(w.word, 'Map tools ▾'); setText(w.note, (n && n.textContent) || '');
    w.face.classList.toggle('run', !!c && c.classList.contains('run')); w.face.title = `Season, War, Events, Spawn and time${S.joined ? ', and zoom' : ''}. Right-click to return the bar to the map.`;
  };
  const arrange = () => {
    for (const b of Object.values(bars)) {
      const inn = inside(b), top = docked(b) && !inn, home = inn ? bars.world.el : top ? (slot(b), b.drop) : stage; if (b.slot) b.slot.hidden = !top;
      if (inn) { const at = S.joined === 'left' ? bars.world.el.querySelector('.wb-grip').nextSibling : bars.world.fold; if (at !== zoomEl && zoomEl.nextSibling !== at) home.insertBefore(zoomEl, at); } else if (b.el.parentElement !== home) home.insertBefore(b.el, home === stage ? $('#minimap-wrap') : null);
      b.el.classList.toggle('docked', top); b.el.classList.toggle('mini', isMini(b) && !docked(b)); const mini = isMini(b), t = b.key === 'zoom' ? (mini ? 'Unfold this bar' : 'Fold this bar to the magnifying glass') : mini ? 'Show the names' : 'Show icons only'; b.fold.title = t; b.fold.setAttribute('aria-label', t); b.fold.setAttribute('aria-expanded', String(!mini));
    }
    if (bars.world) { bars.world.el.classList.toggle('joined', !!S.joined); bars.world.el.classList.toggle('zoom-right', S.joined === 'right'); if (bars.world.slot) bars.world.slot.classList.toggle('with-zoom', !!S.joined); }
    const any = Object.values(bars).some((b) => docked(b) && !inside(b)); holder.hidden = room.hidden = !any; bars.zoom.place(); if (bars.world) bars.world.place(); faces(); squeeze();
  };
  // only the icon is left in the top bar when the words would push its buttons onto a second row
  const squeeze = () => { if (holder.hidden) return; holder.classList.remove('tight'); const l = $('#topbar').children, a = l[0].getBoundingClientRect(), z = l[l.length - 1].getBoundingClientRect(); holder.classList.toggle('tight', z.top > a.bottom - 4); };

  // ---------------------------------------------------------------- the zoom bar
  // A magnifying glass that rolls the slider out and back up. The glass stays where it is: near the right edge of the map the slider
  // rolls out to the left instead (class left).
  let zoomOpen = localStorage.getItem('ma:zoomOpen') === '1', glassX = HOME;
  const openZoom = (on) => { zoomOpen = on; localStorage.setItem('ma:zoomOpen', on ? '1' : '0'); bars.zoom.place(); };
  const inner = h('div', { class: 'zb-in' }), roll = h('div', { class: 'zb-roll', id: 'zb-roll' }, inner); inner.append(...zoomEl.childNodes); zoomEl.removeAttribute('title');
  const glass = h('button', { id: 'zb-glass', type: 'button', 'aria-controls': 'zb-roll', html: MA.icon.svg('magnifying-glass'), onclick: () => openZoom(!zoomOpen) }); zoomEl.append(glass, roll);
  const back = (key) => h('button', { type: 'button', class: 'wb-return', html: MA.icon.svg('anticlockwise-rotation') + '<span>Return to map</span>', onclick: () => dock(bars[key], false) });
  const zoom = make('zoom', zoomEl, 'ma:zoomBarAt', { width: () => zoomEl.offsetWidth - roll.offsetWidth, left: () => glassX }); zoomEl.append(back('zoom'));
  zoom.place = () => {
    const el = zoomEl, range = $('#zb-range'), text = zoomOpen ? 'Hide the zoom slider' : 'Show the zoom slider'; if (glass.title !== text) glass.title = text; glass.setAttribute('aria-label', text); glass.setAttribute('aria-expanded', String(zoomOpen)); el.classList.toggle('open', zoomOpen);
    if (docked(zoom)) { el.classList.remove('left', 'free'); el.style.left = el.style.top = range.style.width = roll.style.width = ''; return; }
    if (inside(zoom)) { el.classList.remove('left', 'free'); el.style.left = el.style.top = ''; if (bars.world) bars.world.place(); return; }
    if (!el.offsetWidth) return; range.style.width = ''; const base = zoom.width(), over = zoom.at ? 0 : HOME + base + inner.offsetWidth + MINIMAP - stage.clientWidth; if (over > 0) range.style.width = Math.max(50, range.offsetWidth - over) + 'px'; const full = inner.offsetWidth; roll.style.width = (zoomOpen ? full : 0) + 'px'; el.classList.toggle('free', !!zoom.at);
    if (zoom.at) { const end = stage.clientWidth - EDGE, [l, t] = zoom.spot(), toLeft = l + base + full > end && l - full >= EDGE; glassX = l; el.classList.toggle('left', toLeft); el.style.left = (toLeft ? l + base - el.offsetWidth : Math.max(EDGE, Math.min(l, end - el.offsetWidth))) + 'px'; el.style.top = t + 'px'; }
    else { el.classList.remove('left'); el.style.left = el.style.top = ''; glassX = el.offsetLeft; }
    el.dispatchEvent(new Event('moved'));
  };

  // ---------------------------------------------------------------- the world bar
  // One place for what acts on the living world. Files add their own buttons (class wbtn, with an icon and a span) with
  // UI.worldBar().append(). It sits beside the zoom bar and clear of the small map while there is room, otherwise just above the zoom
  // bar, and drops its words (class short) only when even that is too narrow. Class down means there is little room above it, so menus
  // open below. It sends a 'moved' event when its place changes; what hangs from one of its buttons should follow, with UI.barAnchor.
  UI.worldBar = () => {
    if (bars.world) return bars.world.el; const el = h('div', { id: 'worldbar', role: 'toolbar', 'aria-label': 'World' }); zoomEl.after(el);
    // the slider counts at the width it is on its way to, not where its animation has got to
    const rest = () => el.offsetWidth - (S.joined ? roll.offsetWidth : 0), full = () => rest() + (S.joined && zoomOpen ? inner.offsetWidth : 0), b = make('world', el, 'ma:worldBarAt', { width: rest }); el.append(back('world'));
    b.place = () => {
      if (docked(b)) { el.classList.remove('short', 'above', 'free', 'down'); el.style.left = el.style.top = ''; if (S.joined) roll.style.width = $('#zb-range').style.width = ''; el.dispatchEvent(new Event('moved')); return; }
      if (!el.offsetWidth || zoomEl.classList.contains('dragging')) return; const W = stage.clientWidth, range = $('#zb-range'); el.classList.remove('short', 'above', 'down'); el.classList.toggle('free', !!b.at); el.style.top = ''; if (S.joined) range.style.width = '';
      const left = S.joined || docked(zoom) || zoomEl.classList.contains('free') ? HOME : zoomEl.offsetLeft + zoomEl.offsetWidth + GAP, above = !b.at && left > HOME && full() > W - left - MINIMAP, most = b.at ? W - EDGE * 2 : W - (above ? HOME : left) - MINIMAP;
      el.classList.toggle('above', above); if (full() > most) el.classList.add('short'); if (S.joined) { const over = full() - most; if (zoomOpen && over > 0) range.style.width = Math.max(50, range.offsetWidth - over) + 'px'; roll.style.width = (zoomOpen ? inner.offsetWidth : 0) + 'px'; }
      if (b.at) { const [x, y] = b.spot(); el.style.left = Math.max(EDGE, Math.min(x, W - EDGE - full())) + 'px'; el.style.top = y + 'px'; el.classList.toggle('down', y < 150); } else el.style.left = (above ? HOME : left) + 'px';
      el.dispatchEvent(new Event('moved'));
    };
    const seen = new ResizeObserver(b.place); seen.observe(stage); seen.observe(el); zoomEl.addEventListener('moved', b.place); new MutationObserver(b.place).observe(el, { childList: true, subtree: true, characterData: true });
    new MutationObserver(faces).observe(el, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class'] }); return el;
  };
  const seen = new ResizeObserver(() => zoom.place()); seen.observe(stage); seen.observe(zoomEl); seen.observe(inner); zoom.place();
  new MutationObserver(faces).observe($('#zb-val'), { childList: true, characterData: true, subtree: true }); const fit = new ResizeObserver(squeeze); for (const el of $('#topbar').children) if (el !== holder && el !== room && el !== spacer) fit.observe(el); fit.observe($('#topbar')); if (document.fonts) document.fonts.ready.then(squeeze);

  // What a pop-up of one of the buttons should hang from: the button, or the drop-down in the top bar when its bar is docked
  UI.barAnchor = (el) => { const b = el && (el.closest('#worldbar') ? bars.world : el.closest('#zoombar') ? zoom : null); return b && docked(b) && b.face ? b.face : el; };
  // where on the map something of this width goes below a docked bar: [left, top], under the names at the top left if they are in the way
  UI.underDock = (el, width) => { const s = stage.getBoundingClientRect(), a = UI.barAnchor(el).getBoundingClientRect(), c = $('#crumbs').getBoundingClientRect(), x = Math.max(8, Math.min((a.left + a.right) / 2 - s.left - width / 2, s.width - width - 8)); return [x, c.width && x < c.right - s.left + 8 && x + width > c.left - s.left ? c.bottom - s.top + 8 : 8]; };
  UI.barDocked = (el) => UI.barAnchor(el) !== el;

  // ---------------------------------------------------------------- right-click
  UI.barMenu = (t) => {
    const el = t.closest('#worldbar, #zoombar, .bar-dock'); if (!el) return []; const b = !S.joined && (el === zoomEl || el.dataset.bar === 'zoom') ? zoom : bars.world, top = docked(b), mini = isMini(b); if (!b) return [];
    return [{ title: S.joined ? 'Map tools and zoom' : b === zoom ? 'Zoom bar' : 'Map tools' },
      top ? { label: 'Return to map', icon: 'treasure-map', action: () => dock(b, false) } : { label: 'Dock to top bar', icon: 'pin', action: () => dock(b, true) },
      S.joined ? { label: 'Split into two bars', action: split } : canJoin() ? { label: 'Join the two bars', action: () => join(other(b), top ? 'left' : sideOf()) } : null,
      top ? null : { label: b === zoom ? 'Fold to the magnifying glass' : 'Show icons only', check: mini, action: () => fold(b) },
      !top && b.at ? { label: 'Put this bar back', icon: 'anticlockwise-rotation', action: () => b.keep(null) } : null, 'sep'].filter(Boolean);
  };

  // ---------------------------------------------------------------- names of the buttons while only their icons show
  const tip = h('div', { id: 'bartip', role: 'tooltip', hidden: true }, h('b'), h('span')); stage.append(tip); let tipOf = null;
  const hush = () => { if (!tipOf) return; if (!tipOf.title && tipOf._tip) tipOf.title = tipOf._tip; tipOf = null; tip.hidden = true; };
  const tell = (e) => {
    const t = e.target.closest ? e.target.closest('#worldbar button, #zoombar button') : null, el = t && t.closest('#worldbar') ? bars.world.el : zoomEl; if (t === tipOf) return; hush();
    if (!t || !el.matches('.mini, .short') || el.classList.contains('dragging') || t.closest('.wb-grip, #btn-clock, #seasonpick') || (e.type === 'focusin' && !t.matches(':focus-visible'))) return; // the clock and the season say it themselves
    const word = t.querySelector('span'), name = word ? word.textContent : '', about = t.title || t._tip || ''; if (!name && !about) return; tipOf = t; t._tip = about; t.removeAttribute('title'); tip.firstChild.textContent = name; tip.lastChild.textContent = about; tip.hidden = false;
    const s = stage.getBoundingClientRect(), r = t.getBoundingClientRect(), up = r.top - s.top > tip.offsetHeight + 16; tip.style.left = U.clamp(r.left + r.width / 2 - s.left - tip.offsetWidth / 2, EDGE, Math.max(EDGE, s.width - tip.offsetWidth - EDGE)) + 'px'; tip.style.top = (up ? r.top - s.top - tip.offsetHeight - 14 : r.bottom - s.top + 14) + 'px';
  };
  stage.addEventListener('pointerover', tell); stage.addEventListener('focusin', tell); stage.addEventListener('pointerleave', hush); stage.addEventListener('focusout', hush); stage.addEventListener('pointerdown', hush, true);

  // once every file has put its own buttons in
  const start = () => setTimeout(() => { UI.worldBar(); arrange(); }, 0);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(window.MA);
