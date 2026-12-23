/* D&D Map Builder - right-click menus. The browser's own context menu is switched off everywhere in the
   app: the map gets a menu for whatever is under the cursor (or for empty ground), and text boxes get a
   small Cut / Copy / Paste menu. A right-drag on the map still pans. */
'use strict';
(function (MA) {
  const U = MA.util, { h, $ } = MA.dom;
  let box = null;

  const Menu = MA.Menu = {
    init() {
      document.addEventListener('contextmenu', (e) => {
        e.preventDefault(); if (MA.Explore && MA.Explore.active) return;
        const t = e.target; const tag = (t.tagName || '').toLowerCase();
        const textual = (tag === 'input' && /^(text|search|number|url|email|)$/i.test(t.type || '')) || tag === 'textarea' || t.isContentEditable;
        if (textual) { this.openText(e.clientX, e.clientY, t); return; }
        if (t.id === 'map' || t.id === 'overlay') return; // handled on pointer up (so a right-drag can pan)
        this.close();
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
    // ---------- the map ----------
    openCanvas(cx, cy, wx, wy) {
      const app = MA.app, ed = app.ed; if (!ed) return; if (ed.commitDraft && ed.draft) return;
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
      if (app.mode === 'town' && type === 'obj' && o.kind === 'building' && !(MA.NO_INTERIOR || []).includes(o.type)) items.push({ label: 'Open interior', icon: 'wooden-door', action: () => app.enterBuilding(o) });
      items.push('sep');
      items.push({ label: 'Edit details', icon: 'pencil', action: () => { selectIt(); UI.setTab('props'); } });
      if ('name' in o || 'text' in o || type !== 'obj') items.push({ label: 'Rename…', icon: 'quill', disabled: false, action: async () => { const k = 'text' in o && !('name' in o) ? 'text' : 'name'; const n = await MA.dom.prompt('Rename', 'Name', o[k] || ''); if (n == null) return; ed.checkpoint(); o[k] = n; app.changed(); UI.refreshPanel(); } });
      items.push({ label: 'Duplicate', icon: 'files', kbd: ed.kind === 'world' ? '' : 'Ctrl+D', action: () => this.duplicate(ed, type, o) });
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
      items.push({ label: 'Delete', icon: 'trash-can', kbd: 'Del', danger: true, disabled: !!eff, tip: eff ? 'Unlock it first' : '', action: () => { ed.sel = { type, id: o.id }; ed.deleteSel(); } });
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
      if (app.mode === 'town' || app.mode === 'cave') items.push({ label: 'Back to the world map', icon: 'treasure-map', kbd: app.mode === 'cave' ? 'Esc' : '', action: () => app.exitToWorld() });
      if (app.mode === 'interior') items.push({ label: 'Back to the town', icon: 'medieval-village-01', kbd: 'Esc', action: () => app.exitToTown() });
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
