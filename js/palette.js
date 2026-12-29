/* D&D Map Builder - quick search palette (Ctrl+K). Finds places, buildings, characters and objects across
   the whole world (every town and building, not just the open map) and the tools of the current editor.
   Quick commands (typed actions such as "export png") are an app preference, off by default. */
'use strict';
(function (MA) {
  const U = MA.util, { h, $ } = MA.dom;

  // ---------- app preferences (per browser) ----------
  const Prefs = MA.Prefs = {
    defaults: { quickCommands: false, gizmo: true },
    all() { try { return Object.assign({}, this.defaults, JSON.parse(localStorage.getItem('ma:prefs') || '{}')); } catch (e) { return Object.assign({}, this.defaults); } },
    get(k) { return this.all()[k]; },
    set(k, v) { const a = this.all(); a[k] = v; try { localStorage.setItem('ma:prefs', JSON.stringify(a)); } catch (e) { /* ignore */ } },
  };

  // ---------- fuzzy match: higher is better, -1 = no match ----------
  const score = (q, text) => {
    const t = String(text || '').toLowerCase(); if (!q) return 0; const i = t.indexOf(q);
    if (i === 0) return 100 - Math.min(40, t.length - q.length) * 0.5; if (i > 0) return (t[i - 1] === ' ' ? 80 : 60) - i * 0.2;
    let j = 0, gaps = 0, last = -1; for (let k = 0; k < t.length && j < q.length; k++) if (t[k] === q[j]) { if (last >= 0) gaps += k - last - 1; last = k; j++; }
    return j === q.length ? Math.max(1, 40 - gaps) : -1;
  };

  // ---------- moving between levels ----------
  const app = () => MA.app;
  const toWorld = async () => { const a = app(); if (a.mode === 'interior') await a.exitToTown(); if (a.mode === 'town' || a.mode === 'cave' || a.mode === 'battle') await a.exitToWorld(); };
  const toTown = async (stl) => { const a = app(); if ((a.mode === 'town' || a.mode === 'interior') && a.townEd.stl && a.townEd.stl.id === stl.id) { if (a.mode === 'interior') await a.exitToTown(); return; } await toWorld(); await a.enterTown(stl); };
  const flyScene = (ed, o) => { const a = app(); a.animateCam(ed.view, { x: o.x != null ? o.x : o.points[0][0], y: o.y != null ? o.y : o.points[0][1], z: Math.max(ed.view.cam.z, ed.view.fitZ(ed.scene.W, ed.scene.H, 0.94) * 3) }, 500); };

  // ---------- what can be found ----------
  const index = () => {
    const a = app(), w = a.world, out = []; if (!w) return out;
    const stlName = (s) => s.name || (MA.SETTLEMENTS[s.type] || {}).name || 'Settlement';
    for (const s of w.settlements) { if (s.hidden && !a.dmMode) continue; const d = MA.SETTLEMENTS[s.type] || {}; out.push({ kind: 'Place', label: stlName(s), sub: d.name, icon: s.icon || d.icon, go: async () => { await toWorld(); a.worldEd.flyTo(s, 'settlement'); } }); }
    for (const m of w.markers) { if (m.hidden && !a.dmMode) continue; const d = MA.MARKERS[m.type] || {}; out.push({ kind: 'Place', label: m.name || d.name, sub: d.name, icon: m.icon || d.icon, go: async () => { await toWorld(); a.worldEd.flyTo(m, 'marker'); } }); }
    if (MA.Leaders) out.push(...MA.Leaders.searchItems());
    for (const l of w.labels) out.push({ kind: 'Label', label: l.text, sub: 'Map label', icon: 'quill', go: async () => { await toWorld(); a.worldEd.flyTo(l, 'label'); } });
    for (const ln of w.lines) if (ln.name) { const d = MA.WORLD_LINES[ln.kind] || {}; out.push({ kind: 'Place', label: ln.name, sub: d.name, icon: d.icon, go: async () => { await toWorld(); const p = ln.points[Math.floor(ln.points.length / 2)]; a.animateCam(a.worldEd.view, { x: p[0], y: p[1], z: Math.max(a.worldEd.view.cam.z, 8) }, 600); a.worldEd.select({ type: 'line', id: ln.id }); } }); }
    for (const s of w.settlements) {
      const t = s.townId && w.towns[s.townId]; if (!t || (s.hidden && !a.dmMode)) continue; const where = stlName(s);
      const openTown = async (o) => { await toTown(s); const te = a.townEd; te.select({ type: 'obj', id: o.id }); flyScene(te, o); };
      for (const o of t.objects || []) {
        if (o.hidden && !a.dmMode) continue;
        if (o.kind === 'building') { const d = MA.BUILDINGS[o.type] || {}; out.push({ kind: 'Building', label: o.name || d.name || 'Building', sub: (o.name ? d.name + ' · ' : '') + where, icon: d.icon, go: () => openTown(o) });
          if (o.owner) out.push({ kind: 'Character', label: o.owner, sub: 'Owner of ' + (o.name || d.name) + ' · ' + where, icon: 'person', go: () => openTown(o) });
          const it = o.interior; if (it && it.floors) it.floors.forEach((f, fi) => { for (const q of f.objects || []) { if ((q.kind !== 'npc' && q.kind !== 'item') || !q.name || (q.hidden && !a.dmMode)) continue; out.push({ kind: q.kind === 'npc' ? 'Character' : 'Object', label: q.name, sub: (q.role ? q.role + ' · ' : '') + (o.name || d.name) + (it.floors.length > 1 ? ', ' + f.name : '') + ' · ' + where, icon: q.kind === 'npc' ? (GAME_ICONS[q.type] ? q.type : 'person') : (GAME_ICONS[q.type] ? q.type : 'gems'), go: async () => { await toTown(s); await a.enterBuilding(o); a.intEd.setFloor(fi); a.intEd.select({ type: 'obj', id: q.id }); flyScene(a.intEd, q); } }); } });
        } else if (o.kind === 'poi' && o.name) { const d = (MA.POIS || {})[o.type] || {}; out.push({ kind: 'Place', label: o.name, sub: (d.name || 'Point of interest') + ' · ' + where, icon: d.icon, go: () => openTown(o) }); }
      }
      if (MA.Folk) out.push(...MA.Folk.searchItems(t, where, openTown));
      for (const ln of t.lines || []) if (ln.name) out.push({ kind: 'Street', label: ln.name, sub: where, icon: 'stone-path', go: async () => { await toTown(s); a.townEd.select({ type: 'line', id: ln.id }); flyScene(a.townEd, ln); } });
      for (const p of t.polys || []) if (p.name) out.push({ kind: 'District', label: p.name, sub: where, icon: 'vertical-banner', go: async () => { await toTown(s); a.townEd.select({ type: 'poly', id: p.id }); flyScene(a.townEd, p); } });
    }
    return MA.Known ? MA.Known.find(out) : out;
  };
  const tools = () => { const a = app(), ed = a.ed; if (!ed || !ed.toolSections) return []; const out = []; for (const sec of ed.toolSections()) for (const it of sec.items || []) out.push({ kind: 'Tool', label: it.label, sub: sec.title, icon: it.icon, go: () => a.setTool(it.id) }); return out; };
  const commands = () => {
    const a = app(), S = MA.Safety; const c = (label, icon, go, kbd, keys) => ({ kind: 'Command', label, icon, go, kbd, keys });
    const list = [
      c('Save now', 'save', () => a.saveNow().then(() => MA.dom.toast('Saved.')), 'Ctrl+S'), c('Save to a file on this computer', 'save-arrow', () => S && S.linkFile()), c('Download a backup (.dndmap)', 'backup', () => a.exportAs('project')),
      c('Snapshots & restore', 'backward-time', () => S && S.snapshotsDialog(), '', 'history versions'), c('Recover a deleted world', 'open-folder', () => S && S.deletedDialog()),
      c('Export PNG image', 'treasure-map', () => a.exportAs('png')), c('Export PDF document', 'treasure-map', () => a.exportAs('pdf')), c('Load a project file', 'tied-scroll', () => a.importProject(), '', 'open import'),
      c('New world', 'scroll-quill', () => a.newWorldDialog()), c('Random world', 'perspective-dice-six-faces-random', () => a.newWorldDialog(true)), c('Map Wizard', 'treasure-map', () => MA.wizard.open()), c('Prebuilt maps', 'scroll-unfurled', () => MA.Presets.gallery()), MA.RealWorlds ? c('Real-world maps (countries and counties)', 'world', () => MA.RealWorlds.gallery(), '', 'uk britain ireland europe usa australia country counties') : null, c('Your worlds', 'open-book', () => MA.ui.worldsDialog(), '', 'open manage'),
      c('Rename world', 'quill', () => MA.ui.renameWorld()), c('Undo', 'anticlockwise-rotation', () => a.undo(), 'Ctrl+Z'), c('Redo', '', () => a.redo(), 'Ctrl+Y'),
      c('Toggle grid', 'hexes', () => a.cycleGrid(), 'G'), c('Move arrows on / off', 'arrow-cursor', () => MA.Gizmo && MA.Gizmo.toggle(), 'T'), c('Day / night', 'moon', () => a.toggleNight(), 'N'), c('DM view / Player view', 'eye-target', () => $('#btn-dm').click()), c('Parchment / colourful style', 'paint-bucket', () => $('#btn-theme').click(), '', 'theme'), ...(MA.Seasons ? MA.Seasons.commands(c) : []),
      c('Fit to screen', 'compass', () => a.ed.fit(true), '0'), c('Zoom in', 'magnifying-glass', () => a.zoomBy(1.3), '+'), c('Zoom out', '', () => a.zoomBy(1 / 1.3), '-'), c('Show / hide minimap', '', () => $('#btn-minimap').click()),
      c('Layers', 'stack', () => MA.ui.setTab('layers')), c('Settings', 'cog', () => MA.ui.setTab('map')), c('Help & shortcuts', 'info', () => a.help(), '?'), c('Take the tour', 'direction-sign', () => MA.Tour && MA.Tour.start()),
      MA.Booklet ? c('World booklet: read, edit and print all the lore', 'spell-book', () => MA.Booklet.open(), '', 'book pdf timeline history print') : null,
      ...(MA.Codex ? MA.Codex.entries().filter((e) => e.key !== 'booklet').map((e) => c(`${e.label} (${MA.Codex.name})`, e.icon, e.open, '', 'manager npc ' + (e.note || ''))) : []),
      MA.Globe ? c('Globe: planets and their maps', 'world', () => MA.Globe.open(), '', 'planet earth spin sphere') : null,
      MA.Explore ? c('Explore in 3D', 'mountain-road', () => $('#btn-explore').click()) : null,
      MA.WarUI && a.mode === 'world' ? c('Run / pause time (armies march and fight)', 'crossed-swords', () => MA.WarUI.toggle(), 'P', 'war simulation play') : null, MA.WarUI && a.mode === 'world' ? c('War log and realms', 'scroll-unfurled', () => MA.WarUI.open('log'), '', 'battle history relations') : null,
      a.mode === 'interior' ? c('Back to the town', 'medieval-village-01', () => a.exitToTown(), '') : null, a.mode !== 'world' ? c('Back to the world map', 'treasure-map', () => toWorld(), '') : null,
    ];
    return list.filter(Boolean);
  };

  let el = null;
  const Palette = MA.Palette = {
    init() {
      const old = $('#search'); if (old) { const si = old.cloneNode(true); old.replaceWith(si); si.readOnly = true; si.addEventListener('focus', () => { si.blur(); this.open(); }); si.addEventListener('mousedown', (e) => { e.preventDefault(); this.open(); }); }
      const ui = MA.ui; const base = ui.settingsPanel; ui.settingsPanel = (ed) => { const wrap = base(ed); try { wrap.appendChild(this.prefsSection()); } catch (e) { console.error(e); } return wrap; };
    },
    prefsSection() {
      const box = h('div', { class: 'prefs' }); box.appendChild(h('div', { class: 'form-h' }, 'App preferences'));
      const cb = h('input', { type: 'checkbox', checked: !!Prefs.get('quickCommands') }); cb.addEventListener('change', () => { Prefs.set('quickCommands', cb.checked); MA.dom.toast(cb.checked ? 'Quick commands are on. Press Ctrl+K and type an action, or type > to list them.' : 'Quick commands are off.'); });
      box.appendChild(h('label', { class: 'fld chk' }, cb, h('span', {}, 'Quick commands in the search palette (Ctrl+K)')));
      box.appendChild(h('p', { class: 'hint' }, 'When on, the palette also runs actions such as "export png", "toggle grid" or "snapshots". Saved for this browser.'));
      box.appendChild(MA.ui.buttons([{ label: 'Take the tour again', icon: 'direction-sign', action: () => MA.Tour && MA.Tour.start() }]));
      return box;
    },
    open(initial) {
      if (el) { el.querySelector('input').focus(); return; } if (MA.Menu) MA.Menu.close();
      const cmdsOn = !!Prefs.get('quickCommands'); let items = [], sel = 0; const all = { places: index(), tools: tools(), cmds: cmdsOn ? commands() : [] };
      const inp = h('input', { type: 'text', class: 'pal-input', placeholder: cmdsOn ? 'Search places, buildings, characters, tools… (type > for commands)' : 'Search places, buildings, characters and tools…', spellcheck: false, autocomplete: 'off' });
      const res = h('div', { class: 'pal-results', role: 'listbox' }); const foot = h('div', { class: 'pal-foot' });
      const box = h('div', { class: 'pal-box' }, h('div', { class: 'pal-top', html: MA.icon.svg('magnifying-glass') }, inp), res, foot);
      el = h('div', { class: 'pal-back' }, box); document.body.appendChild(el);
      const close = () => { if (el) { el.remove(); el = null; } };
      const run = (it) => { close(); Promise.resolve().then(() => it.go()).catch((e) => console.error(e)); };
      const render = () => {
        const raw = inp.value.trim(); const cmdMode = cmdsOn && raw.startsWith('>'); const q = (cmdMode ? raw.slice(1) : raw).trim().toLowerCase();
        let pool = cmdMode ? all.cmds : all.places.concat(all.tools, all.cmds);
        if (!q) { items = cmdMode ? all.cmds.slice() : []; }
        else items = pool.map((it) => { let s = Math.max(score(q, it.label), score(q, it.keys) - 5, score(q, it.sub) - 30); if (s >= 0 && it.kind === 'Tool') s -= 3; if (s >= 0 && it.kind === 'Command') s -= 1; return [s, it]; }).filter(([s]) => s >= 0).sort((a, b) => b[0] - a[0]).slice(0, 60).map(([, it]) => it);
        res.innerHTML = ''; sel = Math.min(sel, Math.max(0, items.length - 1));
        if (!q && !cmdMode) { res.appendChild(h('div', { class: 'pal-empty' }, h('b', {}, 'Find anything in "' + app().world.name + '"'), h('div', {}, `${all.places.length} places, buildings and characters, and ${all.tools.length} tools on this map.` + (cmdsOn ? ' Type > to list quick commands.' : ' Quick commands can be switched on in Settings.')))); }
        else if (!items.length) res.appendChild(h('div', { class: 'pal-empty' }, 'Nothing matches "' + q + '"'));
        items.forEach((it, i) => { const b = h('button', { class: 'pal-item' + (i === sel ? ' sel' : ''), role: 'option', html: `<span class="pal-ico">${it.icon ? MA.icon.svg(it.icon) : ''}</span><span class="pal-text"><b>${U.esc(it.label)}</b>${it.sub ? `<small>${U.esc(it.sub)}</small>` : ''}</span><span class="pal-kind">${U.esc(it.kind)}</span>${it.kbd ? `<kbd>${U.esc(it.kbd)}</kbd>` : ''}` }); b.addEventListener('mousemove', () => { if (sel !== i) { sel = i; mark(); } }); b.addEventListener('click', () => run(it)); res.appendChild(b); });
        foot.textContent = '↑ ↓ to choose · Enter to go · Esc to close';
      };
      const mark = () => { Array.from(res.querySelectorAll('.pal-item')).forEach((b, i) => b.classList.toggle('sel', i === sel)); const cur = res.querySelectorAll('.pal-item')[sel]; if (cur) cur.scrollIntoView({ block: 'nearest' }); };
      inp.addEventListener('input', () => { sel = 0; render(); });
      inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); close(); } else if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); mark(); } else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); mark(); } else if (e.key === 'Enter') { e.preventDefault(); if (items[sel]) run(items[sel]); } });
      el.addEventListener('mousedown', (e) => { if (e.target === el) close(); });
      if (initial) inp.value = initial; render(); setTimeout(() => inp.focus(), 10);
    },
  };
})(window.MA);
