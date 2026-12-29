/* D&D Map Builder - right-click menus. The browser's own context menu is switched off everywhere in the
   app: the map gets a menu for whatever is under the cursor (or for empty ground), text boxes get a small
   Cut / Copy / Paste menu, and everything else gets a short menu for that part of the screen, so a right-click
   always opens something. A right-drag on the map still pans. */
'use strict';
(function (MA) {
  const U = MA.util, { h, $ } = MA.dom;
  let box = null;

  const Menu = MA.Menu = {
    init() {
      // The right button's own press, from down to up. The map and the globe open their menus when it is let go; elsewhere the
      // browser's contextmenu event does it, which comes on press or on release depending on the system.
      let press = null; const SLACK = 8;
      const own = (t) => t.id === 'map' || t.id === 'overlay' || (t.tagName === 'CANVAS' && !!t.closest('#globe, .ws-root'));
      document.addEventListener('pointerdown', (e) => { if (e.button === 2) press = { x: e.clientX, y: e.clientY, down: true, dragged: false, own: own(e.target) && !(MA.app && MA.app.transitioning && !e.target.closest('#globe, .ws-root')) }; }, true);
      document.addEventListener('pointermove', (e) => { if (press && press.down && Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLACK) press.dragged = true; }, true);
      const lift = (e) => { const p = press; if (!p || e.button !== 2) return; p.down = false; if (p.wait && !p.dragged && e.type === 'pointerup') p.wait(); setTimeout(() => { if (press === p) press = null; }, 400); };
      document.addEventListener('pointerup', lift, true); document.addEventListener('pointercancel', lift, true);
      document.addEventListener('contextmenu', (e) => {
        e.preventDefault(); if (MA.Explore && MA.Explore.active) return;
        const t = e.target, x = e.clientX, y = e.clientY; if (!t.closest || (box && box.contains(t)) || (press && press.own) || t.closest('.sp-sw')) return; // the menu that just opened, the map's own press, and colour dots that a right-click removes
        const tag = (t.tagName || '').toLowerCase();
        const textual = (tag === 'input' && /^(text|search|number|url|email|)$/i.test(t.type || '')) || tag === 'textarea' || t.isContentEditable;
        const show = () => { if (textual) this.openText(x, y, t); else if (!press && t.id === 'map' && !MA.app.transitioning) { if (e.pointerType !== 'touch') { const r = t.getBoundingClientRect(); this.openMap(x, y, ...MA.app.ed.view.s2w(x - r.left, y - r.top)); } } else this.openPart(x, y, t); };
        if (press && press.down) press.wait = show; else if (!press || !press.dragged) show();
      }, true);
      document.addEventListener('mousedown', (e) => { if (box && !box.contains(e.target)) this.close(); }, true);
      document.addEventListener('keydown', (e) => { if (box && e.key === 'Escape') { e.stopPropagation(); this.close(); } }, true);
      window.addEventListener('blur', () => this.close()); window.addEventListener('resize', () => this.close());
      $('#stage').addEventListener('wheel', () => this.close(), { passive: true });
    },
    close() { clearTimeout(this._subT); if (box) { box.remove(); box = null; } },
    // items: { label, icon, kbd, action, danger, disabled, check, sub: [items] } | 'sep' | { title }
    open(x, y, items) {
      this.close(); box = h('div', { class: 'ctx-menu', role: 'menu' }); this.fill(box, items); document.body.appendChild(box);
      const r = box.getBoundingClientRect(); box.style.left = Math.max(4, Math.min(x, window.innerWidth - r.width - 6)) + 'px'; box.style.top = Math.max(4, Math.min(y, window.innerHeight - r.height - 6)) + 'px';
      const first = box.querySelector('button:not(:disabled)'); if (first) first.focus({ preventScroll: true });
      box.addEventListener('keydown', (e) => { if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return; const at = document.activeElement, lvl = (at && at.closest('.ctx-menu')) || box; const bs = Array.from(lvl.querySelectorAll(':scope > button:not(:disabled), :scope > .cm-wrap > button:not(:disabled)')); const i = bs.indexOf(at); e.preventDefault(); const to = e.key === 'ArrowDown' ? bs[i + 1] || bs[0] : bs[i - 1] || bs[bs.length - 1]; if (to) to.focus(); });
      // One submenu open per level. Changing it waits a moment, so the pointer can cut a corner on its way into an open one.
      box.addEventListener('mouseover', (e) => {
        const row = e.target.closest('.cm-item, .cm-title, .cm-sep'); clearTimeout(this._subT); if (!row) return; const wrapEl = row.parentElement.classList.contains('cm-wrap') ? row.parentElement : null; const lvl = row.closest('.ctx-menu'); const open = lvl.querySelector(':scope > .cm-wrap.open'); if (open === wrapEl) return;
        const go = () => { if (!box || !box.contains(row)) return; if (wrapEl) this.openSub(wrapEl); else this.closeSubs(lvl); }; if (open) this._subT = setTimeout(go, 140); else go();
      });
      box.addEventListener('scroll', (e) => { if (e.target.classList) this.closeSubs(e.target); }, true); // a submenu would be left behind by its scrolling row
    },
    closeSubs(lvl) { lvl.querySelectorAll('.cm-wrap.open').forEach((w) => w.classList.remove('open')); },
    // Submenus sit at fixed screen positions: beside their row, on whichever side has room, and always fully on screen.
    openSub(wrapEl) {
      if (wrapEl.classList.contains('open')) return; const lvl = wrapEl.parentElement, sub = wrapEl.lastChild; this.closeSubs(lvl); wrapEl.classList.add('open'); sub.style.left = sub.style.top = '0px';
      const row = wrapEl.firstChild.getBoundingClientRect(), from = lvl.getBoundingClientRect(), r = sub.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight, m = 4;
// keep opening the same way as the menu it came from, so a third menu does not land on top of the first
      const right = from.right - 3, left = from.left + 3 - r.width, fitsR = right + r.width <= W - m, fitsL = left >= m; const goLeft = lvl.dataset.dir === 'left' ? fitsL || !fitsR : !fitsR && fitsL;
      const x = goLeft ? left : Math.min(right, W - m - r.width); sub.dataset.dir = goLeft ? 'left' : 'right';
      sub.style.left = Math.max(m, x) + 'px'; sub.style.top = Math.max(m, Math.min(row.top - 5, H - m - r.height)) + 'px';
    },
    fill(el, items) {
      for (const it of items) {
        if (!it) continue; if (it === 'sep') { if (el.lastChild && !el.lastChild.classList.contains('cm-sep')) el.appendChild(h('div', { class: 'cm-sep' })); continue; }
        if (it.title) { el.appendChild(h('div', { class: 'cm-title' }, it.title)); continue; }
        const b = h('button', { class: 'cm-item' + (it.danger ? ' danger' : '') + (it.sub ? ' has-sub' : ''), role: 'menuitem', disabled: !!it.disabled, title: it.tip || '', html: `<span class="cm-ico">${it.check ? '✓' : it.icon ? MA.icon.svg(it.icon) : ''}</span><span class="cm-l">${U.esc(it.label)}</span>${it.kbd ? `<kbd>${U.esc(it.kbd)}</kbd>` : ''}${it.sub ? '<span class="cm-arrow">▸</span>' : ''}` });
        if (it.sub) {
          const sub = h('div', { class: 'ctx-menu sub' }); this.fill(sub, it.sub); const wrapEl = h('div', { class: 'cm-wrap' }, b, sub); el.appendChild(wrapEl);
          b.addEventListener('click', (e) => { e.stopPropagation(); this.openSub(wrapEl); });
          b.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') { this.openSub(wrapEl); const f = sub.querySelector('button:not(:disabled)'); if (f) f.focus({ preventScroll: true }); e.stopPropagation(); } });
          sub.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') { this.closeSubs(el); b.focus({ preventScroll: true }); e.stopPropagation(); } });
          continue;
        }
        b.addEventListener('click', (e) => { e.stopPropagation(); this.close(); try { it.action && it.action(); } catch (err) { console.error(err); } });
        el.appendChild(b);
      }
      while (el.lastChild && el.lastChild.classList && el.lastChild.classList.contains('cm-sep')) el.lastChild.remove();
    },
    // ---------- text boxes ----------
    openText(x, y, el) {
      const sel = (el.selectionEnd || 0) > (el.selectionStart || 0) || (el.isContentEditable && String(window.getSelection()));
      const ro = el.readOnly || el.disabled;
      this.open(x, y, [
        { label: 'Undo', icon: 'anticlockwise-rotation', kbd: 'Ctrl+Z', disabled: ro, action: () => { el.focus(); document.execCommand('undo'); } },
        'sep',
        { label: 'Cut', icon: 'scissors', kbd: 'Ctrl+X', disabled: !sel || ro, action: () => { el.focus(); document.execCommand('cut'); } },
        { label: 'Copy', icon: 'files', kbd: 'Ctrl+C', disabled: !sel, action: () => { el.focus(); document.execCommand('copy'); } },
        { label: 'Paste', icon: 'tied-scroll', kbd: 'Ctrl+V', disabled: ro, action: async () => { el.focus(); try { const t = await navigator.clipboard.readText(); document.execCommand('insertText', false, t); } catch (e) { MA.dom.toast('Press Ctrl+V to paste here.'); } } },
        'sep',
        { label: 'Select all', kbd: 'Ctrl+A', action: () => { el.focus(); if (el.select) el.select(); else document.execCommand('selectAll'); } },
      ]);
    },
    // ---------- everything that is not the map ----------
    openPart(x, y, t) {
      const app = MA.app, { $$ } = MA.dom, items = [], picked = window.getSelection(), text = String(picked).trim(); const press = (s) => { const b = typeof s === 'string' ? $(s) : s; if (b) b.click(); };
      if (text && picked.containsNode(t, true)) items.push({ label: 'Copy', icon: 'files', kbd: 'Ctrl+C', action: () => navigator.clipboard.writeText(text).catch(() => MA.dom.toast('Press Ctrl+C to copy.')) }, 'sep');
      // a window over the app: only what belongs to it
      let win = t; while (win.parentElement && win.parentElement !== document.body) win = win.parentElement;
      if (win !== document.body && win !== document.documentElement && !win.contains($('#stage')) && win.id !== 'toasts') {
        const b = t.closest('button'); if (b && !b.disabled) { const name = (b.textContent.trim() || b.title || '').replace(/\s+/g, ' ').slice(0, 40); if (name) items.push({ label: name, action: () => press(b) }, 'sep'); }
        items.push({ label: 'Select all text', action: () => picked.selectAllChildren(win.querySelector('.modal-body') || win) });
        const shut = win.querySelector('.wz-close, .sk-x'); if (!win.matches('.bp-wait')) items.push({ label: 'Close this window', kbd: 'Esc', action: () => { if (shut) press(shut); else if (win.id === 'globe') MA.Globe.close(); else win.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); } });
        this.open(x, y, items); return;
      }
      if (t.closest('#popup') && !app.transitioning && app.ed.getSel()) { this.open(x, y, this.objectItems(app.ed, app.ed.sel.type, app.ed.getSel(), false)); return; } // the card above a selected settlement
      const star = (el) => { const s = el.querySelector('.tool-star'); if (s) items.push({ label: s.classList.contains('on') ? 'Remove from Favourites' : 'Add to Favourites', action: () => press(s) }); };
      if (t.closest('#left')) {
        const tool = t.closest('.tool-btn'), sec = t.closest('.tool-sec-title'), alls = $$('#tools .tool-alls .tool-all'), lock = $('#tools .tool-lock');
        if (tool) { items.push({ title: tool.dataset.label || 'Tool' }, { label: 'Use this tool', action: () => press(tool) }); star(tool); items.push('sep'); }
        if (sec) { items.push({ title: sec.parentElement.dataset.title }, { label: sec.getAttribute('aria-expanded') === 'true' ? 'Close this section' : 'Open this section', action: () => press(sec) }); star(sec); items.push('sep'); }
        items.push({ label: 'Expand all', action: () => press(alls[0]) }, { label: 'Collapse all', action: () => press(alls[1]) });
        if (lock) { const on = lock.classList.contains('on'); items.push({ label: on ? 'Lock the sections' : 'Unlock to move and hide sections', icon: on ? 'padlock' : 'padlock-open', action: () => press(lock) }); } items.push('sep');
      }
      if (t.closest('#right')) {
        const head = t.closest('.form-fold'); if (head) items.push({ title: head.textContent.trim() }, { label: head.classList.contains('shut') ? 'Open this section' : 'Close this section', action: () => press(head) }, 'sep');
        for (const [k, label] of [['props', 'Properties'], ['layers', 'Layers']]) items.push({ label, check: (MA.ui.tab || 'props') === k, action: () => MA.ui.setTab(k) }); items.push({ label: 'Settings…', icon: 'cog', action: () => MA.ui.setTab('map') }, 'sep');
      }
      items.push(...MA.ui.barMenu(t));
      if (t.closest('#minimap-wrap')) items.push({ label: $('#minimap-wrap').classList.contains('hidden') ? 'Show the minimap' : 'Hide the minimap', action: () => press('#btn-minimap') }, 'sep');
      this.open(x, y, items.concat(this.generalItems()));
    },
    // what makes sense anywhere in the app
    generalItems() {
      const app = MA.app, ed = app && app.ed, busy = !ed || app.transitioning; const at = (k) => !busy && ed.history && ed.history[k].length;
      const items = [{ label: 'Undo', icon: 'anticlockwise-rotation', kbd: 'Ctrl+Z', disabled: !at('undoStack'), action: () => app.undo() }, { label: 'Redo', kbd: 'Ctrl+Y', disabled: !at('redoStack'), action: () => app.redo() }, 'sep',
        { label: 'Select tool', icon: 'arrow-cursor', kbd: 'V', disabled: busy, action: () => app.setTool('select') }, { label: 'Fit to screen', kbd: '0', disabled: busy, action: () => ed.fit(true) }, 'sep',
        { label: 'Save now', icon: 'save', kbd: 'Ctrl+S', disabled: !ed, action: () => app.saveNow().then(() => MA.dom.toast('Saved.')) }, { label: 'Quick search…', icon: 'magnifying-glass', kbd: 'Ctrl+K', disabled: busy, action: () => MA.Palette && MA.Palette.open() }];
      if (!busy && (app.mode === 'town' || app.mode === 'cave' || app.mode === 'battle')) items.push({ label: 'Back to the world map', icon: 'treasure-map', action: () => app.exitToWorld() });
      if (!busy && app.mode === 'interior') items.push({ label: 'Back to the town', icon: 'medieval-village-01', action: () => app.exitToTown() });
      return items;
    },
    // ---------- the map ----------
    // a right-click on the map always ends with a menu, whatever the tool, the state or an add-on made of it
    openMap(cx, cy, wx, wy) {
      this.close(); const tries = [() => this.openCanvas(cx, cy, wx, wy), () => this.open(cx, cy, this.groundItems(MA.app.ed, wx, wy)), () => this.open(cx, cy, this.generalItems())];
      for (const f of tries) { try { f(); } catch (e) { console.error(e); this.close(); } if (box || document.querySelector('.modal-back')) return; }
    },
    openCanvas(cx, cy, wx, wy) {
      const app = MA.app, ed = app.ed; if (!ed) return;
      let hit = ed.hitTest(wx, wy); let locked = false;
      if (!hit) { hit = ed.hitTest(wx, wy, 'locked'); locked = !!hit; }
      const o = hit && ed.getSel(hit);
      if (o) { if (!locked && (!ed.sel || ed.sel.id !== o.id)) ed.select(hit); this.open(cx, cy, this.objectItems(ed, hit.type, o, locked)); }
      else this.open(cx, cy, this.groundItems(ed, wx, wy));
    },
    objectItems(ed, type, o, locked) {
      const app = MA.app, UI = MA.ui; const items = []; const L = MA.Layers; const lk = MA.Lock.own(ed, type, o); const eff = ed.lockOf(type, o); const st = ed.layerState();
      const name = o.name || o.text || (type === 'settlement' ? (MA.SETTLEMENTS[o.type] || {}).name : type === 'marker' ? (MA.MARKERS[o.type] || {}).name : null) || (o.kind === 'building' && MA.BUILDINGS[o.type] ? MA.BUILDINGS[o.type].name : (o.kind || type));
      items.push({ title: name + (eff ? (eff === 'sel' ? '  · selection locked' : '  · position locked') : '') });
      const selectIt = () => ed.select({ type, id: o.id });
      // what you can open
      if (ed.kind === 'world' && type === 'settlement') { items.push({ label: MA.isCaveSettlement && MA.isCaveSettlement(o) ? 'Enter cave' : 'Enter town', icon: MA.isCaveSettlement && MA.isCaveSettlement(o) ? 'cave-entrance' : 'medieval-village-01', kbd: 'Enter', action: () => app.enterTown(o) }); if (MA.hasMine && MA.hasMine(o)) items.push({ label: 'Enter the mine', icon: 'mining', action: () => app.enterMine(o) }); if (MA.Explore) items.push({ label: 'Explore in 3D', icon: 'mountain-road', action: () => MA.Explore.open(app.world, { at: o.id }) }); }
      if (ed.kind === 'world' && type === 'marker' && MA.CAVE_MARKERS && MA.CAVE_MARKERS.includes(o.type)) items.push({ label: 'Enter cave', icon: 'cave-entrance', action: () => app.enterCave(o) });
      if (MA.BattleMaps && MA.BattleMaps.is(o) && (ed.kind === 'world' || ed.kind === 'cave')) items.push({ label: 'Open battle map', icon: 'crossed-swords', action: () => app.enterBattle(o) });
      if (app.mode === 'cave' && type === 'obj' && o.type === 'mineshaft') items.push({ label: 'Go into the mineshaft', icon: 'mine-wagon', action: () => MA.Shafts.enter(o) });
      if (app.mode === 'town' && type === 'obj' && o.kind === 'building' && !(MA.NO_INTERIOR || []).includes(o.type)) items.push({ label: 'Open interior', icon: 'wooden-door', action: () => app.enterBuilding(o) });
      items.push('sep');
      items.push({ label: 'Edit details', icon: 'pencil', action: () => { selectIt(); UI.setTab('props'); } });
      if ('name' in o || 'text' in o || type !== 'obj') items.push({ label: 'Rename…', icon: 'quill', disabled: false, action: async () => { const k = 'text' in o && !('name' in o) ? 'text' : 'name'; const n = await MA.dom.prompt('Rename', 'Name', o[k] || ''); if (n == null) return; ed.checkpoint(); o[k] = n; app.changed(); UI.refreshPanel(); } });
      items.push({ label: 'Duplicate', icon: 'files', kbd: ed.kind === 'world' ? '' : 'Ctrl+D', action: () => this.duplicate(ed, type, o) });
      const turn = MA.LabelTurn && MA.LabelTurn.menu(ed, type, o); if (turn) items.push(turn);
      if (type === 'obj' && o.kind !== 'label' && ed.rotateSel) items.push({ label: 'Rotate 90°', kbd: 'R', disabled: !!eff, action: () => { selectIt(); ed.rotateSel(90); } });
      if (ed.arrange && type !== 'settlement') items.push({ label: 'Bring to front', icon: 'stack', disabled: !!eff, action: () => { selectIt(); ed.arrange(1); } }, { label: 'Send to back', disabled: !!eff, action: () => { selectIt(); ed.arrange(-1); } });
      items.push('sep');
      if (type === 'settlement' || type === 'marker' || 'hidden' in o || type === 'obj') items.push({ label: o.hidden ? 'Show to players' : 'Hide from players', icon: o.hidden ? 'eye-target' : 'hidden', action: () => { ed.checkpoint(); o.hidden = !o.hidden; app.changed(); UI.refreshPanel(); } });
      items.push({ label: 'Lock', icon: eff ? 'padlock' : 'padlock-open', sub: [
        { label: 'Unlocked', check: !lk, action: () => MA.Lock.set(ed, type, o, null) },
        { label: 'Lock position', check: lk === 'pos', tip: 'Can be selected and edited, but not moved', action: () => MA.Lock.set(ed, type, o, 'pos') },
        { label: 'Lock selection', check: lk === 'sel', tip: 'Cannot be selected; hover it to unlock or edit', action: () => MA.Lock.set(ed, type, o, 'sel') }] });
      items.push({ label: 'Move to layer', icon: 'stack', sub: [{ label: 'Its usual layer', check: !o.layer, action: () => L.moveTo(ed, o, null) }].concat(st.customLayers.map((c) => ({ label: c.name, check: o.layer === c.id, action: () => L.moveTo(ed, o, c.id) })), ['sep', { label: 'New layer…', icon: 'stack', action: () => L.newLayer(ed, o) }]) });
      items.push('sep');
      items.push({ label: 'Delete', icon: 'trash-can', kbd: 'Del', danger: true, disabled: !!eff && MA.Lock.chosen(ed, type, o), tip: eff ? 'It is locked, so you are asked first' : '', action: () => { ed.sel = { type, id: o.id }; ed.deleteSel(); } });
      return items;
    },
    groundItems(ed, wx, wy) {
      const app = MA.app; const items = []; const inside = (() => { const b = ed.bounds(); return wx >= b.x && wy >= b.y && wx <= b.x + b.w && wy <= b.y + b.h; })();
      if (ed.kind === 'world') {
        const base = Object.entries(MA.SETTLEMENTS).filter(([, v]) => !v.base); const more = Object.entries(MA.SETTLEMENTS).filter(([, v]) => v.base);
        items.push({ title: 'Here' });
        items.push({ label: 'Found a settlement', icon: 'medieval-village-01', disabled: !inside, sub: base.map(([k, v]) => ({ label: v.name, icon: v.icon, action: () => ed.placeSettlement(k, wx, wy) })).concat(['sep', { label: 'More types', sub: more.map(([k, v]) => ({ label: v.name, icon: v.icon, action: () => ed.placeSettlement(k, wx, wy) })) }]) });
        items.push({ label: 'Add a marker', icon: 'position-marker', disabled: !inside, sub: Object.entries(MA.MARKERS).filter(([, v]) => !v.special).map(([k, v]) => ({ label: v.name, icon: v.icon, action: () => ed.placeMarker(k, wx, wy) })) });
        items.push({ label: 'Add a label', icon: 'quill', disabled: !inside, action: () => ed.addLabel(wx, wy) });
      } else {
        items.push({ title: { town: 'Town', interior: 'Building', cave: 'Cave' }[app.mode] || 'Here' });
        if (ed.addLabel) items.push({ label: 'Add a label', icon: 'quill', disabled: !inside, action: () => ed.addLabel(wx, wy) });
      }
      items.push({ label: 'Measure from here', icon: 'pencil-ruler', action: () => { app.setTool('measure'); ed.measurePts = [[wx, wy], [wx, wy]]; app.requestRender(); } });
      items.push('sep');
      items.push({ label: 'Centre the view here', icon: 'compass', action: () => app.animateCam(ed.view, { x: wx, y: wy, z: ed.view.cam.z }, 350) });
      items.push({ label: 'Zoom in here', icon: 'magnifying-glass', kbd: '+', action: () => app.animateCam(ed.view, { x: wx, y: wy, z: ed.view.cam.z * 2 }, 350) });
      items.push({ label: 'Fit to screen', kbd: '0', action: () => ed.fit(true) });
      items.push('sep');
      items.push({ label: 'Undo', icon: 'anticlockwise-rotation', kbd: 'Ctrl+Z', disabled: !ed.history.undoStack.length, action: () => app.undo() });
      items.push({ label: 'Redo', kbd: 'Ctrl+Y', disabled: !ed.history.redoStack.length, action: () => app.redo() });
      items.push('sep');
      items.push({ label: 'Quick search…', icon: 'magnifying-glass', kbd: 'Ctrl+K', action: () => MA.Palette && MA.Palette.open() });
      items.push({ label: 'Layers', icon: 'stack', action: () => MA.ui.setTab('layers') });
      if (app.mode === 'town' || app.mode === 'cave' || app.mode === 'battle') items.push({ label: 'Back to the world map', icon: 'treasure-map', action: () => app.exitToWorld() });
      if (app.mode === 'interior') items.push({ label: 'Back to the town', icon: 'medieval-village-01', action: () => app.exitToTown() });
      return items;
    },
    duplicate(ed, type, o) {
      const app = MA.app; if (ed.duplicateSel) { ed.sel = { type, id: o.id }; ed.duplicateSel(); return; }
      const w = ed.world; ed.checkpoint(); const c = U.deepClone(o); const d = 6 / Math.max(0.5, ed.view.cam.z) * 4; delete c.lock; delete c.unlocked;
      if (type === 'line') { c.id = U.uid('ln'); c.points = c.points.map((p) => [p[0] + d, p[1] + d]); w.lines.push(c); }
      else { c.x = U.clamp(c.x + d, 0, w.W); c.y = U.clamp(c.y + d, 0, w.H);
        if (type === 'settlement') { c.id = U.uid('stl'); c.name = (o.name || 'Settlement') + ' (copy)'; if (o.townId && w.towns[o.townId]) { const t = U.deepClone(w.towns[o.townId]); t.id = U.uid('town'); w.towns[t.id] = t; c.townId = t.id; } else c.townId = null; if (c.caveId && w.caves && w.caves[c.caveId]) { const cv = U.deepClone(w.caves[c.caveId]); cv.id = U.uid('cave'); w.caves[cv.id] = cv; c.caveId = cv.id; } if (c.mine) { c.mine.id = c.id + '_mine'; if (c.mine.caveId && w.caves && w.caves[c.mine.caveId]) { const cv = U.deepClone(w.caves[c.mine.caveId]); cv.id = U.uid('cave'); w.caves[cv.id] = cv; c.mine.caveId = cv.id; } else delete c.mine.caveId; } w.settlements.push(c); }
        else if (type === 'marker') { c.id = U.uid('mk'); if (c.caveId && w.caves && w.caves[c.caveId]) { const cv = U.deepClone(w.caves[c.caveId]); cv.id = U.uid('cave'); w.caves[cv.id] = cv; c.caveId = cv.id; } w.markers.push(c); }
        else if (type === 'label') { c.id = U.uid('lbl'); w.labels.push(c); } }
      app.changed(); ed.markFresh([c.id]); ed.select({ type, id: c.id }); MA.dom.toast('Duplicated.');
    },
  };
})(window.MA);
