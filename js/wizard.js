/* D&D Map Builder - Map Wizard (draw a coastline, paint terrain, name places, forge the world) */
'use strict';
(function (MA) {
  const U = MA.util, T = MA.T, D = MA.draw, { h, $ } = MA.dom;
  const mk = (w, hh) => { const c = document.createElement('canvas'); c.width = w; c.height = hh; return c; };
  const copyCanvas = (src) => { const c = mk(src.width, src.height); c.getContext('2d').drawImage(src, 0, 0); return c; };

  // ---------------------------------------------------------------- icon picker
  const ICON_GROUPS = [
    ['Settlements & buildings', 'castle elven-castle castle-ruins village huts-village medieval-village-01 barn house family-house wood-cabin hut viking-longhouse igloo pagoda mushroom-house church greek-temple temple-gate shop tavern-sign hanging-sign windmill water-mill well fountain lighthouse stable graveyard ancient-ruins broken-wall'],
    ['Forts & war', 'locked-fortress military-fort stone-tower watchtower guarded-tower white-tower tower-flag tower-fall evil-tower gate drawbridge stone-wall palisade spiked-wall barracks-tent crossed-swords sword-clash crossed-axes battle-axe crossbow bow-arrow spear-hook shield black-knight-helm knight-banner vertical-banner tattered-banner flying-flag star-flag target-dummy archery-target'],
    ['Land & nature', 'mountains mountaintop mountain-road mountain-climbing cliff-crossing hills rock stone-pile falling-rocks smoking-volcano volcano lava forest pine-tree fruit-tree palm-tree evil-tree tree-roots flowers berry-bush mushrooms grass high-grass wheat field swamp desert oasis cactus snowflake-1 ice-cube waterfall cave-entrance mountain-cave island sunrise sun moon night-sky tornado thunder-struck'],
    ['Sea & travel', 'anchor harbor-dock wooden-pier sailboat fishing-boat galleon ship-wheel pirate-flag trident waves wave-crest big-wave sea-dragon kraken-tentacle mermaid siren fishing-net fishing-hook stone-bridge arch-bridge tower-bridge road stone-path wooden-sign compass treasure-map world camping-tent campfire forest-camp'],
    ['Creatures & monsters', 'dragon-head dragon-spiral dragon-breath wyvern hydra griffin-symbol unicorn centaur minotaur cyclops giant troll ogre orc-head goblin-head goblin-camp werewolf vampire-dracula medusa-head skeleton skull-crossed-bones death-skull ghost haunting bat-wing moon-bats spider-web wolf-head bear-head boar deer-head fox-head eagle-head raven owl horse-head sheep cow pig chicken'],
    ['Magic & mystery', 'magic-portal portal magic-gate vortex crystal-ball crystal-cluster crystal-shine spell-book open-book magic-swirl star-swirl moon-orbit sparkles orb-wand fairy-wand wizard-staff wizard-face potion-ball cauldron apothecary rune-stone rune-sword sword-in-stone sword-altar holy-grail holy-symbol ankh pentacle angel-wings sun-priest eye-of-horus all-seeing-eye night-vision obelisk totem tribal-mask maze dungeon-gate dungeon-light secret-door hidden key'],
    ['People', 'throne-king old-king crown crown-coin wizard-face dwarf-face woman-elf-face elf-ear monk-face cowled hooded-figure bandit meeple'],
    ['Treasure & trade', 'open-treasure-chest chest coins coins-pile gold-bar gems ring trophies-shelf gold-mine mine-wagon mining mining-helmet minerals ore anvil hammer-nails wood-pile axe-in-stump cargo-crate wooden-crate barrel beer-stein beer-horn wine-glass grapes bread meat cooking-pot jug harp hunting-horn scroll-unfurled tied-scroll scroll-quill quill torch lantern candle-holder'],
  ];
  MA.ICON_GROUPS = ICON_GROUPS;
  MA.iconPicker = (current, def) => new Promise((resolve) => {
    const all = Object.keys(window.GAME_ICONS || {}); const grouped = new Set(); const groups = ICON_GROUPS.map(([g, list]) => [g, list.split(' ').filter((n) => window.GAME_ICONS[n] && (grouped.add(n), true))]);
    const rest = all.filter((n) => !grouped.has(n)).filter((n) => !/cursor|save|trash|cog|magnifying|hand$|pencil|paint|broom|dice|info|hexes|position-marker|pin|eye-target/.test(n)); if (rest.length) groups.push(['More', rest]);
    const body = h('div', { class: 'ipick' }); const search = h('input', { type: 'search', class: 'ipick-search', placeholder: 'Search icons (e.g. dragon, tower, ship)…' }); const grid = h('div', { class: 'ipick-grid' });
    body.appendChild(search); body.appendChild(grid);
    let closeFn = null;
    const render = () => { const q = search.value.trim().toLowerCase().replace(/\s+/g, '-'); grid.innerHTML = '';
      for (const [g, names] of groups) { const list = q ? names.filter((n) => n.includes(q)) : names; if (!list.length) continue; grid.appendChild(h('div', { class: 'ipick-h' }, g));
        const row = h('div', { class: 'ipick-row' }); for (const n of list) row.appendChild(h('button', { class: 'ipick-ico' + (n === current ? ' active' : ''), title: n.replace(/-/g, ' '), type: 'button', html: MA.icon.svg(n), onclick: () => closeFn && closeFn(n) })); grid.appendChild(row); }
      if (!grid.children.length) grid.appendChild(h('p', { class: 'hint' }, 'No icons match that search.')); };
    render(); search.addEventListener('input', render);
    const buttons = [{ label: 'Cancel', value: null }]; if (def) buttons.unshift({ label: 'Use default icon', value: def });
    MA.dom.modal({ title: 'Choose an Icon', body, wide: true, buttons, onOpen: (box, close) => { closeFn = close; setTimeout(() => search.focus(), 40); } }).then(resolve);
  });

  // ---------------------------------------------------------------- data
  const HINTS = [['mountains', '#7b5a3c'], ['hills', '#b78c52'], ['forest', '#2f6e34'], ['ancient', '#183f25'], ['grass', '#93c05e'], ['plains', '#d8d07e'], ['farmland', '#c9a94e'], ['valley', '#a6d872'], ['desert', '#e6b257'], ['dunes', '#f4d68c'], ['swamp', '#55622d'], ['marsh', '#7e9f60'], ['snow', '#f6f8fb'], ['tundra', '#a3b5ae'], ['volcanic', '#962f1f'], ['lake', '#3d80b6'], ['cliffs', '#69655f'], ['beach', '#f0dfa6']];
  const HINT_RGB = HINTS.map(([k, c]) => [T[k], U.hexToRgb(c)]);
  const terrainDef = (k) => MA.TERRAIN.find((t) => t.key === k) || { name: k, icon: 'grass' };
  const SIZES = [['192x128', 'Small', '192 × 128 cells · a single kingdom'], ['320x220', 'Medium', '320 × 220 cells · a region of realms'], ['480x320', 'Large', '480 × 320 cells · a continent'], ['640x440', 'Huge', '640 × 440 cells · a whole world']];
  const STEPS = [['The Realm', 'scroll-unfurled'], ['Draw the Land', 'quill'], ['Shape & Climate', 'sun'], ['Places & Names', 'castle'], ['Forge the World', 'crown']];
  const RIVERS_ROADS = ['river', 'stream', 'road', 'trail', 'border'];
  const surfaces = (kind) => Object.entries(MA.Links.TYPES).filter(([, t]) => t.kind === kind);

  // ---------------------------------------------------------------- unfinished maps, kept in this browser until they are forged
  const Drafts = { KEEP: 3,
    store(mode, f) { return new Promise((res, rej) => { const q = indexedDB.open('dnd-map-builder-wizard', 1); q.onupgradeneeded = () => q.result.createObjectStore('drafts', { keyPath: 'id' }); q.onerror = () => rej(q.error);
      q.onsuccess = () => { const db = q.result, tx = db.transaction('drafts', mode), r = f(tx.objectStore('drafts')); tx.oncomplete = () => { db.close(); res(r && r.result); }; tx.onerror = tx.onabort = () => { db.close(); rej(tx.error); }; }; }); },
    async list() { try { return (await this.store('readonly', (s) => s.getAll())).sort((a, b) => b.t - a.t); } catch (e) { return []; } },
    async save(d) { await this.store('readwrite', (s) => s.put(d)); for (const o of (await this.list()).slice(this.KEEP)) await this.remove(o.id); },
    async remove(id) { try { await this.store('readwrite', (s) => { s.delete(id); }); } catch (e) { console.warn(e); } } };
  const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  const SHAPES = [['continent', 'One great continent'], ['continents', 'Several continents'], ['pangaea', 'Supercontinent'], ['islands', 'Large islands'], ['archipelago', 'Archipelago']];

  class Wizard {
    get open_() { return !!this.el; }
    get WH() { return this.st.size.split('x').map(Number); }

    open(preset = {}) {
      if (this.el) return;
      const r0 = U.rng((Math.random() * 1e9) | 0);
      this.st = { name: preset.name || 'The Realm of ' + MA.names.place(r0), size: preset.size || '320x220', theme: preset.theme || 'parchment', seed: (Math.random() * 1e9) >>> 0,
        rough: 0.55, climate: 0, autoBiomes: true, autoRelief: true, rivers: 4, extraStl: 0, roads: true, autoNames: true, compass: true, frame: true, realms: 0, owners: true, rulers: false, nameWater: true, noPeoples: [], finSeed: 0 };
      this.draftId = 'd' + Date.now().toString(36) + ((Math.random() * 1e6) | 0); this.fin = null; this.finKey = ''; this.surface = { road: 'cobbled', trail: 'path' }; this.pHist = []; this.pRedo = []; this.pLast = '[]';
      this.step = 0; this.maxStep = 0; this.places = []; this.lines = []; this.sel = null; this.prev = null; this.prevKey = '';
      this.tool = 'land'; this.brush = 28; this.mirror = false; this.guide = null; this.sketchLayer = null; this.guideAlpha = 0.45; this.hist = []; this.redoSt = []; this.placeTool = 'select';
      this.view = new MA.View(); this.makeSketch(); this.buildDom(); this.go(0); this.draftT = setInterval(() => this.saveDraft(), 5000);
    }
    close() { if (!this.el) return; clearInterval(this.draftT); clearTimeout(this._pt); clearTimeout(this._ft); this.fin = null; this.el.remove(); this.el = null; this.ro && this.ro.disconnect(); document.removeEventListener('keydown', this._key, true); cancelAnimationFrame(this._raf); this.prev = null; }
    async cancel() {
      if (!this.hasWork()) return this.close(); const kept = await this.saveDraft();
      if (!kept && !(await MA.dom.confirm('Leave the Map Wizard?', 'This browser could not keep a copy, so your drawing and places will be lost.', 'Leave'))) return; const n = this.st.name; this.close(); if (kept) MA.dom.toast(`“${n}” is kept as it is. Open the Map Wizard again to carry on with it.`, 'info', 4200); }
    // everything needed to carry on later. Returns whether it is safely stored
    async saveDraft() {
      if (!this.el || this.step === 0 && !this.hasWork() || !this.hasWork() || this.drag) return false; const sig = JSON.stringify([this.st, this.places, this.lines, this.step, this.landVer || 0]); if (sig === this._draftSig) return true;
      try { await Drafts.save({ id: this.draftId, t: Date.now(), name: this.st.name, st: JSON.parse(JSON.stringify(this.st)), step: this.step, maxStep: this.maxStep, places: JSON.parse(JSON.stringify(this.places)), lines: JSON.parse(JSON.stringify(this.lines)), land: this.land.toDataURL(), paint: this.paint.toDataURL(), sketchLayer: this.sketchLayer, guideAlpha: this.guideAlpha }); this._draftSig = sig; return true; } catch (e) { console.warn(e); return false; } }
    async resume(d) {
      try { const [land, paint] = await Promise.all([loadImg(d.land), loadImg(d.paint)]); Object.assign(this.st, d.st); this.draftId = d.id; this.places = d.places; this.lines = d.lines; this.makeSketch(); this.land.getContext('2d').drawImage(land, 0, 0); this.paint.getContext('2d').drawImage(paint, 0, 0);
        this.sketchLayer = d.sketchLayer || null; this.guideAlpha = d.guideAlpha || 0.45; this.guide = this.sketchLayer ? await loadImg(this.sketchLayer.src) : null; this.hist = []; this.redoSt = []; this.pHist = []; this.pRedo = []; this.pLast = JSON.stringify(this.places); this.landVer = 1; this.maxStep = d.maxStep; this.changedSketch(); this.go(Math.max(1, d.step));
      } catch (e) { console.error(e); MA.dom.toast('That unfinished map could not be opened.', 'warn'); } }
    hasWork() { return this.places.length || this.lines.length || this.landCoverage() > 0.002; }

    // ---------- sketch canvases ----------
    makeSketch() { const [W, H] = this.WH; this.SKW = 1000; this.SKH = Math.round(1000 * H / W); this.land = mk(this.SKW, this.SKH); this.paint = mk(this.SKW, this.SKH); this.comp = mk(this.SKW, this.SKH); this.tmp = mk(this.SKW, this.SKH); this.tmp2 = mk(this.SKW, this.SKH); this.compDirty = true; }
    resizeSketch() { const [W, H] = this.WH; const nh = Math.round(1000 * H / W); if (nh === this.SKH) return; const ol = this.land, op = this.paint; this.makeSketch(); this.land.getContext('2d').drawImage(ol, 0, 0, this.SKW, this.SKH); this.paint.getContext('2d').drawImage(op, 0, 0, this.SKW, this.SKH); this.hist = []; this.redoSt = []; }
    landCoverage() { const c = mk(100, 70); const x = c.getContext('2d'); x.drawImage(this.land, 0, 0, 100, 70); const d = x.getImageData(0, 0, 100, 70).data; let s = 0; for (let i = 3; i < d.length; i += 4) s += d[i]; return s / (255 * 7000); }
    snapshot() { this.hist.push({ land: copyCanvas(this.land), paint: copyCanvas(this.paint), lines: JSON.stringify(this.lines) }); if (this.hist.length > 25) this.hist.shift(); this.redoSt = []; this.updateUndo(); }
    restore(s) { for (const [dst, src] of [[this.land, s.land], [this.paint, s.paint]]) { const x = dst.getContext('2d'); x.globalCompositeOperation = 'copy'; x.drawImage(src, 0, 0); x.globalCompositeOperation = 'source-over'; } this.lines = JSON.parse(s.lines); this.compDirty = true; this.changedSketch(); }
    undo() { if (!this.hist.length) return; this.redoSt.push({ land: copyCanvas(this.land), paint: copyCanvas(this.paint), lines: JSON.stringify(this.lines) }); this.restore(this.hist.pop()); this.updateUndo(); }
    redo() { if (!this.redoSt.length) return; this.hist.push({ land: copyCanvas(this.land), paint: copyCanvas(this.paint), lines: JSON.stringify(this.lines) }); this.restore(this.redoSt.pop()); this.updateUndo(); }
    updateUndo() { const u = this.el && this.el.querySelector('#wz-undo'), r = this.el && this.el.querySelector('#wz-redo'); if (u) u.disabled = !this.hist.length; if (r) r.disabled = !this.redoSt.length; }
    changedSketch() { this.compDirty = true; this.prevKey = ''; this.landVer = (this.landVer || 0) + 1; this.redraw(); }

    // ---------- undo for places ----------
    // called after anything that may have changed a place; remembers how things were before
    notePlaces() { const now = JSON.stringify(this.places); if (now === this.pLast) return; this.pHist.push(this.pLast); if (this.pHist.length > 80) this.pHist.shift(); this.pRedo = []; this.pLast = now; this.markPlaceUndo(); }
    markPlaceUndo() { const u = this.el && this.el.querySelector('#wz-pundo'), r = this.el && this.el.querySelector('#wz-predo'); if (u) u.disabled = !this.pHist.length; if (r) r.disabled = !this.pRedo.length; }
    stepPlacesBack(from, to) { this.notePlaces(); if (!from.length) return; to.push(this.pLast); this.pLast = from.pop(); this.places = JSON.parse(this.pLast); if (!this.places.some((p) => p.id === this.sel)) this.sel = null; this.placesPanel(); this.redraw(); }

    // ---------- DOM ----------
    buildDom() {
      const el = (this.el = h('div', { id: 'wizard' }));
      el.innerHTML = `
        <div class="wz-head"><div class="brand"><span class="brand-ico">${MA.icon.svg('compass')}</span><div><div class="brand-name">Map Wizard</div><div class="wz-sub">Draw, name and forge a new world</div></div></div>
          <div class="wz-steps"></div><button class="tb wz-close" title="Close the Map Wizard (Esc)">✕ <span>Close</span></button></div>
        <div class="wz-body"><div class="wz-left"></div><div class="wz-stage"><canvas class="wz-canvas"></canvas><div class="wz-center hidden"></div><div class="wz-busy hidden"><div class="wz-spin">${MA.icon.svg('compass')}</div><div class="wz-busy-t">Surveying the land…</div></div><div class="wz-hud"></div></div><div class="wz-right"></div></div>
        <div class="wz-foot"><div class="wz-tip"></div><button class="btn wz-back">◂ Back</button><button class="btn primary wz-next">Next ▸</button></div>`;
      document.body.appendChild(el);
      this.cv = el.querySelector('.wz-canvas'); this.ctx = this.cv.getContext('2d'); this.stage = el.querySelector('.wz-stage');
      el.querySelector('.wz-close').onclick = () => this.cancel(); el.querySelector('.wz-back').onclick = () => this.go(this.step - 1); el.querySelector('.wz-next').onclick = () => this.next();
      this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(this.stage);
      this._key = (e) => this.keyDown(e); document.addEventListener('keydown', this._key, true);
      this.bindCanvas(); const loop = () => { if (this.needs) { this.needs = false; try { this.render(); } catch (err) { console.error(err); } } this._raf = requestAnimationFrame(loop); }; this._raf = requestAnimationFrame(loop);
    }
    resize() { const r = this.stage.getBoundingClientRect(); const dpr = window.devicePixelRatio || 1; if (this.cv.width === Math.max(1, Math.round(r.width * dpr)) && this.cv.height === Math.max(1, Math.round(r.height * dpr)) && this.view.vw === r.width && this.view.vh === r.height) return; this.cv.width = Math.max(1, Math.round(r.width * dpr)); this.cv.height = Math.max(1, Math.round(r.height * dpr)); this.cv.style.width = r.width + 'px'; this.cv.style.height = r.height + 'px'; const v = this.view; const first = v.vw === 800 && v.vh === 600; v.vw = r.width; v.vh = r.height; v.dpr = dpr; if (first || this._fitOnResize) this.fit(true); this.needs = false; try { this.render(); } catch (err) { console.error(err); } }
    redraw() { this.needs = true; }
    content() { return this.step === 1 ? [this.SKW, this.SKH] : this.WH; }
    fit(keepFlag) { if (!keepFlag) { this._fitOnResize = true; requestAnimationFrame(() => requestAnimationFrame(() => { if (this._fitOnResize && this.el) this.fit(true); })); } const [cw, ch] = this.content(); const v = this.view; const z = v.fitZ(cw, ch, 0.94); v.minZ = z * 0.6; v.maxZ = z * 14; v.cam = { x: cw / 2, y: ch / 2, z }; this.redraw(); }
    renderSteps() {
      const box = this.el.querySelector('.wz-steps'); box.innerHTML = '';
      STEPS.forEach(([t, ic], i) => { const b = h('button', { class: 'wz-step' + (i === this.step ? ' current' : '') + (i < this.step ? ' done' : ''), disabled: i > this.maxStep, html: `<span class="wz-num">${i < this.step ? MA.icon.svg('sparkles') : i + 1}</span>${MA.icon.svg(ic)}<span>${t}</span>`, onclick: () => this.go(i) }); box.appendChild(b); if (i < STEPS.length - 1) box.appendChild(h('span', { class: 'wz-sep' }, '❧')); });
    }
    async next() {
      if (this.step === 1 && this.landCoverage() < 0.003) { MA.dom.toast('Draw some land first, or start from a random shape.', 'warn'); return; }
      if (this.step === STEPS.length - 1) return this.create();
      this.go(this.step + 1);
    }
    async go(i) {
      i = U.clamp(i, 0, STEPS.length - 1); if (i > this.maxStep + 1) return; const from = this.step; this.step = i; this.maxStep = Math.max(this.maxStep, i); this.sel = null;
      if (from !== i && (from === 1) !== (i === 1)) this._needFit = true;
      const L = this.el.querySelector('.wz-left'), R = this.el.querySelector('.wz-right'), C = this.el.querySelector('.wz-center'); L.innerHTML = ''; R.innerHTML = ''; C.innerHTML = ''; C.classList.toggle('hidden', i !== 0);
      this.renderSteps(); this.el.querySelector('.wz-back').style.visibility = i === 0 ? 'hidden' : '';
      const nx = this.el.querySelector('.wz-next'); nx.innerHTML = i === STEPS.length - 1 ? MA.icon.svg('crown') + ' Forge my World' : 'Next: ' + STEPS[i + 1][0] + ' ▸';
      this.el.classList.toggle('wz-basics', i === 0);
      [this.stepBasics, this.stepDraw, this.stepShape, this.stepPlaces, this.stepFinish][i].call(this, L, R);
      if (this._needFit || from === i) { this._needFit = false; this.fit(); }
      if (i >= 2) await this.ensurePreview(); if (i === 4 && this.step === 4) { try { await this.ensureFinish(); } catch (e) { console.error(e); MA.dom.toast('Could not finish the map: ' + e.message, 'warn', 5000); } }
      this.redraw();
    }
    tip(t) { this.el.querySelector('.wz-tip').innerHTML = t; }
    hud(t) { this.el.querySelector('.wz-hud').innerHTML = t || ''; }
    sec(title, ...kids) { return h('div', { class: 'wz-sec' }, h('div', { class: 'wz-sec-t' }, title), ...kids); }
    fld(label, inp, out) { return h('label', { class: 'fld' }, h('span', {}, label, out ? ' ' : '', out || ''), inp); }
    range(label, min, max, step, val, fmt, onInput) { const out = h('b', {}, fmt(val)); const inp = h('input', { type: 'range', min, max, step, value: val }); inp.addEventListener('input', () => { out.textContent = fmt(+inp.value); onInput(+inp.value); }); return this.fld(label, inp, out); }
    check(label, val, on) { const inp = h('input', { type: 'checkbox', checked: !!val }); inp.addEventListener('change', () => on(inp.checked)); return h('label', { class: 'fld chk' }, inp, h('span', {}, label)); }
    toolBtn(id, icon, label, active, onclick, swatch) { return h('button', { class: 'tool-btn' + (active ? ' active' : ''), 'data-wt': id, title: label, type: 'button', onclick, html: (swatch ? `<span class="swatch" style="background:${swatch}">${MA.icon.svg(icon)}</span>` : `<span class="ico">${MA.icon.svg(icon)}</span>`) + `<span class="lbl">${U.esc(label)}</span>` }); }
    markTools() { this.el.querySelectorAll('.wz-left [data-wt]').forEach((b) => b.classList.toggle('active', b.getAttribute('data-wt') === (this.step === 1 ? this.tool : this.placeTool))); }

    // ---------------------------------------------------------------- step 1: basics
    stepBasics(L, R) {
      this.tip('Name your realm, choose how big it is and pick a map style. You can change these later in the editor.');
      const card = h('div', { class: 'wz-card' });
      const drafts = h('div', { class: 'wz-drafts' }); card.appendChild(drafts); const el0 = this.el;
      Drafts.list().then((list) => { if (this.el !== el0 || this.step !== 0) return; for (const d of list) { if (d.id === this.draftId) continue; const row = h('div', { class: 'wz-draft' }, h('span', { html: MA.icon.svg('quill') }), h('div', { class: 'grow' }, h('b', {}, d.name || 'Unnamed map'), h('br'), h('span', {}, 'Not finished yet · last changed ' + U.fmtTime(d.t))),
        h('button', { type: 'button', class: 'btn primary', onclick: () => this.resume(d) }, 'Carry on'), h('button', { type: 'button', class: 'btn', onclick: async () => { if (!(await MA.dom.confirm('Delete this unfinished map?', `“${d.name}” cannot be brought back.`, 'Delete'))) return; await Drafts.remove(d.id); row.remove(); } }, 'Delete')); drafts.appendChild(row); } });
      const name = h('input', { type: 'text', value: this.st.name }); name.addEventListener('input', () => (this.st.name = name.value));
      const dice = h('button', { class: 'btn', type: 'button', title: 'Suggest a name', html: MA.icon.svg('dice-twenty-faces-twenty') }); dice.onclick = () => { const r = U.rng((Math.random() * 1e9) | 0); let k = MA.names.kingdom(r); if (!/^The /.test(k)) k = 'The ' + k; name.value = this.st.name = k; };
      card.appendChild(h('div', { class: 'wz-hero' }, h('div', { class: 'wz-hero-ico', html: MA.icon.svg('treasure-map') }), h('div', {}, h('h2', {}, 'Every legend begins with a map'), h('p', {}, 'Sketch your coastline by hand, paint mountains and forests, trace rivers and roads, then name your kingdoms, cities and secret places. D&D Map Builder turns your sketch into a fully illustrated, editable world.'))));
      card.appendChild(h('div', { class: 'wz-row' }, h('label', { class: 'fld grow' }, h('span', {}, 'Name of your world'), name), dice));
      if (MA.SketchImport) card.appendChild(h('button', { type: 'button', class: 'wz-drawing-offer', html: MA.icon.svg('scroll-quill') + '<div><b>Already drawn your map on paper?</b><br><span>Load a photo or scan of it and I\'ll build the world from your drawing: coastline, islands, forests, mountains, rivers, roads and towns. Pick the size and style below first.</span></div>', onclick: async () => { const img = await MA.SketchImport.pickImage(); if (img) MA.SketchImport.open(img, this); } }));
      const known = SIZES.some(([v]) => v === this.st.size); const sizes = h('div', { class: 'wz-choices five' }); const pick = (v, b) => { this.st.size = v; this.resizeSketch(); sizes.querySelectorAll('.wz-choice').forEach((q) => q.classList.toggle('active', q === b)); this.prevKey = ''; };
      const [cw, ch] = this.WH; const wi = h('input', { type: 'number', min: 64, max: 1000, value: cw, 'aria-label': 'Width in cells' }), hi = h('input', { type: 'number', min: 48, max: 1000, value: ch, 'aria-label': 'Height in cells' }); const own = h('div', { class: 'row2' + (known ? ' hidden' : '') }, this.fld('Width (64 to 1000)', wi), this.fld('Height (48 to 1000)', hi));
      for (const [v, t, d] of SIZES) sizes.appendChild(h('button', { type: 'button', class: 'wz-choice' + (this.st.size === v ? ' active' : ''), onclick: (e) => { own.classList.add('hidden'); pick(v, e.currentTarget); } }, h('b', {}, t), h('span', {}, d)));
      const cb = h('button', { type: 'button', class: 'wz-choice' + (known ? '' : ' active') }, h('b', {}, 'Custom'), h('span', {}, 'your own width and height')); const custom = () => { const n = (i, lo, d) => U.clamp(Math.round(+i.value) || d, lo, 1000); wi.value = n(wi, 64, 320); hi.value = n(hi, 48, 220); pick(wi.value + 'x' + hi.value, cb); }; cb.onclick = () => { own.classList.remove('hidden'); custom(); wi.focus(); }; wi.onchange = hi.onchange = custom; sizes.appendChild(cb);
      card.appendChild(h('div', { class: 'fld' }, h('span', {}, 'Map size'), sizes, own));
      card.appendChild(h('div', { class: 'fld' }, h('span', {}, 'Map style'), this.themePicker(() => { this.prevKey = ''; })));
      card.appendChild(h('ol', { class: 'wz-plan' }, ...STEPS.slice(1).map(([t, ic], k) => h('li', { html: MA.icon.svg(ic) + ` <b>${t}</b> · ` + ['draw your coastline, terrain, rivers and roads (or start from a random shape)', 'roughen the coast, set the climate and preview your illustrated map', 'place settlements, kingdoms, seas and landmarks, with custom icons, colours and sizes', 'add settlements, roads, realms and peoples, and see the finished map before you open it'][k] }))));
      this.el.querySelector('.wz-center').appendChild(card);
    }

    // every map style the editor has, each shown in its own colours
    themePicker(on) { const box = h('div', { class: 'wz-choices three' }); for (const [v, t] of Object.entries(MA.THEMES)) { const c = t.terrain; box.appendChild(h('button', { type: 'button', class: 'wz-choice wz-theme' + (this.st.theme === v ? ' active' : ''), onclick: (e) => { this.st.theme = v; box.querySelectorAll('.wz-choice').forEach((b) => b.classList.toggle('active', b === e.currentTarget)); on(); } }, h('span', { class: 'wz-swatch', style: `background:linear-gradient(90deg,${t.deep} 0 18%,${t.shallow} 18% 32%,${c.grass} 32% 50%,${c.forest} 50% 66%,${c.hills} 66% 82%,${c.desert} 82%)` }), h('b', {}, t.name))); } return box; }

    // ---------------------------------------------------------------- step 2: draw
    stepDraw(L) {
      this.tip('<b>Left-drag</b> to draw · <b>wheel</b> to zoom · <b>right-drag</b> to pan · <b>Ctrl+Z</b> undo. Paint land first, then terrain on top. Unpainted land is filled in naturally later.');
      const t = (id, ic, lb, sw) => this.toolBtn(id, ic, lb, this.tool === id, () => { this.tool = id; this.markTools(); this.redraw(); }, sw);
      L.appendChild(this.sec('Land & sea', h('div', { class: 'tool-grid' }, t('land', 'large-paint-brush', 'Land Brush'), t('sea', 'waves', 'Sea Brush'), t('landShape', 'island', 'Land Shape (lasso)'), t('seaShape', 'big-wave', 'Sea Shape (lasso)'), t('stamp', 'palm-tree', 'Island Stamp'), t('lineErase', 'trash-can', 'Erase River / Road'))));
      L.appendChild(this.sec('Rivers & roads', h('div', { class: 'tool-grid' }, t('river', 'waterfall', 'River'), t('stream', 'splashy-stream', 'Stream'), t('road', 'road', 'Road'), t('trail', 'stone-path', 'Trail'), t('border', 'knight-banner', 'Border')),
        ...['road', 'trail'].map((k) => { const s = h('select', {}, ...surfaces(k).map(([v, d]) => h('option', { value: v, selected: v === this.surface[k] }, d.name))); s.onchange = () => { this.surface[k] = s.value; this.tool = k; this.markTools(); }; return this.fld(k === 'road' ? 'Road surface' : 'Trail surface', s); })));
      const tg = h('div', { class: 'tool-grid' }); for (const [k, c] of HINTS) { const d = terrainDef(k); tg.appendChild(t('paint:' + k, d.icon, d.name, c)); } tg.appendChild(t('paintErase', 'magic-broom', 'Erase Terrain'));
      L.appendChild(this.sec('Terrain', tg));
      const R = this.el.querySelector('.wz-right');
      const bs = this.range('Brush size', 3, 90, 1, this.brush, (v) => v + ' px', (v) => { this.brush = v; this.redraw(); });
      R.appendChild(this.sec('Brush', bs, this.check('Mirror left ↔ right (symmetrical lands)', this.mirror, (v) => { this.mirror = v; this.redraw(); }),
        h('div', { class: 'btn-row' }, h('button', { class: 'btn', id: 'wz-undo', html: MA.icon.svg('sands-of-time') + ' Undo', onclick: () => this.undo() }), h('button', { class: 'btn', id: 'wz-redo', html: 'Redo', onclick: () => this.redo() }), h('button', { class: 'btn danger', html: MA.icon.svg('trash-can') + ' Clear', onclick: async () => { if (await MA.dom.confirm('Clear the drawing?', 'This removes all land, terrain, rivers and roads from the canvas.', 'Clear')) { this.snapshot(); this.land.getContext('2d').clearRect(0, 0, this.SKW, this.SKH); this.paint.getContext('2d').clearRect(0, 0, this.SKW, this.SKH); this.lines = []; this.changedSketch(); } } }))));
      const shape = h('select', {}, ...SHAPES.map(([v, l]) => h('option', { value: v }, l))); const withT = h('input', { type: 'checkbox' }); const pct = h('input', { type: 'range', min: 15, max: 70, value: 40 }); const pctV = h('b', {}, '40%'); pct.oninput = () => (pctV.textContent = pct.value + '%');
      R.appendChild(this.sec('Start from a random shape', this.fld('Landmass', shape), this.fld('Land coverage', pct, pctV), h('label', { class: 'fld chk' }, withT, h('span', {}, 'Also paint mountains, forests and other terrain')),
        h('div', { class: 'btn-row' }, h('button', { class: 'btn', html: MA.icon.svg('perspective-dice-six-faces-random') + ' Generate shape', onclick: () => this.randomShape(shape.value, +pct.value / 100, withT.checked) })), h('p', { class: 'hint' }, 'Replaces the land (and terrain, if ticked). Then reshape it with the brushes.')));
      const file = h('input', { type: 'file', accept: 'image/*', class: 'hidden' }); file.onchange = async () => { const f = file.files[0]; file.value = ''; if (!f) return; const img = new Image(); img.onload = async () => {
        const how = MA.SketchImport ? await MA.SketchImport.choose(img) : 'trace'; if (how === 'build') { MA.SketchImport.open(img, this); return; } if (how !== 'trace') return;
        this.guide = img; this.redraw(); MA.dom.toast('Guide image loaded. Trace over it with the Land Brush or Land Shape tool.'); }; img.src = URL.createObjectURL(f); };
      R.appendChild(this.sec('Use a drawing', h('p', { class: 'hint' }, 'Load a scan or photo of a hand-drawn map. Trace it yourself, or let me build the map from it: I find the coastline, terrain, rivers, roads and towns, and you check them before anything is built.'), file,
        h('div', { class: 'btn-row' }, h('button', { class: 'btn', html: MA.icon.svg('scroll-unfurled') + ' Load drawing…', onclick: () => file.click() }), h('button', { class: 'btn', html: 'Remove', onclick: () => { this.guide = null; this.sketchLayer = null; this.redraw(); } })),
        this.range('Guide opacity', 0.05, 1, 0.05, this.guideAlpha, (v) => Math.round(v * 100) + '%', (v) => { this.guideAlpha = v; this.redraw(); })));
      R.appendChild(this.sec('Legend', h('p', { class: 'hint' }, 'Blue is sea, parchment is land. Coloured patches are painted terrain (only shown on land). Blue lines are rivers, brown dashes are roads and trails, red dashes are borders. Draw rivers from the source (mountains) to the mouth (sea): they widen as they flow, and one that stops short finds its own way to the water. Roads get their bridges, and link up with settlements placed at their ends.')));
      this.updateUndo();
    }
    randomShape(type, pct, withTerrain) {
      this.snapshot(); const [gw, gh] = this.WH;
      const w = MA.WorldGen.generate({ name: 'tmp', W: gw, H: gh, seed: (Math.random() * 1e9) >>> 0, landType: type, landPct: pct, rivers: 0, settlements: 0, roads: false, labels: false });
      this.loadWorldShape(w, withTerrain);
      this.changedSketch(); MA.dom.toast('A new landmass rises from the sea. Reshape it as you like.');
    }
    // copy a generated world's coastline (and optionally its terrain) into the sketch canvases
    loadWorldShape(w, withTerrain) {
      const gw = w.W, gh = w.H;
      const c = mk(gw, gh), x = c.getContext('2d'); const img = x.createImageData(gw, gh); for (let i = 0; i < gw * gh; i++) { if (w.elev[i] > 0) { img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = img.data[i * 4 + 3] = 255; } } x.putImageData(img, 0, 0);
      const lx = this.land.getContext('2d'); lx.clearRect(0, 0, this.SKW, this.SKH); lx.imageSmoothingEnabled = true; lx.imageSmoothingQuality = 'high'; lx.drawImage(c, 0, 0, this.SKW, this.SKH);
      // harden the soft upscaled edge
      const d = lx.getImageData(0, 0, this.SKW, this.SKH); for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] > 127 ? 255 : 0; lx.putImageData(d, 0, 0);
      const px = this.paint.getContext('2d'); px.clearRect(0, 0, this.SKW, this.SKH);
      if (withTerrain) { const pc = mk(gw, gh), pcx = pc.getContext('2d'); const pi = pcx.createImageData(gw, gh); const map = new Map(HINT_RGB.map(([id, rgb]) => [id, rgb]));
        for (let i = 0; i < gw * gh; i++) { const t = w.terrain[i]; if (w.elev[i] <= 0 || t === T.grass) continue; const rgb = map.get(t); if (!rgb) continue; pi.data[i * 4] = rgb[0]; pi.data[i * 4 + 1] = rgb[1]; pi.data[i * 4 + 2] = rgb[2]; pi.data[i * 4 + 3] = 255; }
        pcx.putImageData(pi, 0, 0); px.imageSmoothingEnabled = false; px.drawImage(pc, 0, 0, this.SKW, this.SKH); }
    }
    // open the wizard pre-filled from an existing world (used by the prebuilt maps)
    openFromWorld(w) {
      if (this.el) this.close();
      this.open({ name: w.name, size: w.W + 'x' + w.H, theme: (w.settings && w.settings.theme) || 'parchment' });
      const st = this.st; Object.assign(st, { seed: w.seed != null ? w.seed : st.seed, rough: 0.1, autoBiomes: false, autoRelief: false, rivers: 0, roads: false, autoNames: false, nameWater: false, nameLand: false, nameFeat: false, owners: false });
      this.loadWorldShape(w, true);
      const W = w.W, H = w.H;
      this.lines = (w.lines || []).filter((l) => l.points && l.points.length > 1).map((l) => ({ kind: l.kind, name: l.name || '', style: l.style, stream: !!(l.water && l.water.type === 'stream'), width: l.kind === 'river' ? l.width : undefined, pts: l.points.map(([x, y]) => [x / W, y / H]) }));
      this.places = [];
      for (const s of w.settlements || []) { const p = { id: U.uid('wp'), kind: 'settlement', type: s.type, x: s.x, y: s.y, name: s.name, scale: s.scale || 1, notes: s.notes || '', hidden: !!s.hidden }; if (s.nm) p.nm = s.nm; if (s.ink) p.ink = s.ink; if (s.iconAt) p.iconAt = s.iconAt; if (s.nameScale) p.nameScale = s.nameScale; if (s.icon) p.icon = s.icon; if (s.color) p.color = s.color; if (s.labelColor) p.labelColor = s.labelColor; this.places.push(p); }
      for (const m of w.markers || []) { const p = { id: U.uid('wp'), kind: 'marker', type: m.type, x: m.x, y: m.y, name: m.name, scale: m.scale || 1, notes: m.notes || '', hidden: !!m.hidden }; if (m.nm) p.nm = m.nm; if (m.ink) p.ink = m.ink; if (m.icon) p.icon = m.icon; if (m.color) p.color = m.color; this.places.push(p); }
      for (const l of w.labels || []) this.places.push({ id: U.uid('wp'), kind: 'label', style: l.style || 'place', x: l.x, y: l.y, name: l.text, size: l.size, angle: l.angle || 0, curve: l.curve || 0, stack: !!l.stack, color: l.color || '', scale: 1, ...(l.ink ? { ink: l.ink } : {}) });
      this.hist = []; this.redoSt = []; this.pLast = JSON.stringify(this.places); this.changedSketch(); this.maxStep = STEPS.length - 1; this.go(1);
      MA.dom.toast('Loaded “' + w.name + '”. Redraw the land, move places, then forge your own version.');
    }
    // stroke / shapes in sketch pixels
    targetCtx(kind) { return (kind === 'paint' ? this.paint : this.land).getContext('2d'); }
    strokeSeg(a, b) {
      const t = this.tool; const segs = [[a, b]]; if (this.mirror) segs.push([[this.SKW - a[0], a[1]], [this.SKW - b[0], b[1]]]);
      const draw = (x, style, erase) => { x.save(); x.lineCap = x.lineJoin = 'round'; x.lineWidth = this.brush * 2; if (erase) x.globalCompositeOperation = 'destination-out'; x.strokeStyle = style; for (const [p, q] of segs) { x.beginPath(); x.moveTo(p[0], p[1]); x.lineTo(q[0] + 0.01, q[1]); x.stroke(); } x.restore(); };
      if (t === 'land') draw(this.targetCtx('land'), '#fff');
      else if (t === 'sea') { draw(this.targetCtx('land'), '#000', true); draw(this.targetCtx('paint'), '#000', true); }
      else if (t === 'paintErase') draw(this.targetCtx('paint'), '#000', true);
      else if (t.startsWith('paint:')) draw(this.targetCtx('paint'), HINTS.find((x) => x[0] === t.slice(6))[1]);
      this.compDirty = true;
    }
    fillShape(pts, sea) {
      const polys = [pts]; if (this.mirror) polys.push(pts.map((p) => [this.SKW - p[0], p[1]]));
      for (const [cv, use] of [[this.land, true], [this.paint, sea]]) { if (!use) continue; const x = cv.getContext('2d'); x.save(); if (sea) x.globalCompositeOperation = 'destination-out'; x.fillStyle = '#fff'; x.beginPath(); for (const P of polys) { P.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.closePath(); } x.fill(); x.restore(); }
      this.compDirty = true;
    }
    stampIsland(cx, cy) {
      const nz = U.makeNoise((Math.random() * 1e9) | 0); const R = this.brush * 2.2; const blob = (ox, oy, rad) => { const pts = []; for (let k = 0; k < 64; k++) { const a = k / 64 * Math.PI * 2; const rr = rad * (0.72 + 0.42 * nz.fbm(Math.cos(a) * 1.4 + ox * 0.01, Math.sin(a) * 1.4 + oy * 0.01, 4)); pts.push([ox + Math.cos(a) * rr, oy + Math.sin(a) * rr]); } return pts; };
      this.fillShape(blob(cx, cy, R), false); const n = 2 + ((Math.random() * 3) | 0); for (let i = 0; i < n; i++) { const a = Math.random() * 7, d = R * (1.2 + Math.random() * 0.7); this.fillShape(blob(cx + Math.cos(a) * d, cy + Math.sin(a) * d, R * (0.12 + Math.random() * 0.22)), false); }
    }

    // ---------------------------------------------------------------- preview world
    sketchOpts(seedOverride) {
      const [W, H] = this.WH; const st = this.st;
      const mc = mk(W, H), mx = mc.getContext('2d'); mx.imageSmoothingEnabled = true; mx.imageSmoothingQuality = 'high'; mx.drawImage(this.land, 0, 0, W, H); const md = mx.getImageData(0, 0, W, H).data; const mask = new Float32Array(W * H); for (let i = 0; i < W * H; i++) mask[i] = md[i * 4 + 3] / 255;
      const pc = mk(W, H), px = pc.getContext('2d'); px.imageSmoothingEnabled = false; px.drawImage(this.paint, 0, 0, W, H); const pd = px.getImageData(0, 0, W, H).data; const hints = new Uint8Array(W * H).fill(255);
      for (let i = 0; i < W * H; i++) { if (pd[i * 4 + 3] < 110) continue; let best = 255, bd = 1e9; for (const [id, c] of HINT_RGB) { const d = (c[0] - pd[i * 4]) ** 2 + (c[1] - pd[i * 4 + 1]) ** 2 + (c[2] - pd[i * 4 + 2]) ** 2; if (d < bd) { bd = d; best = id; } } hints[i] = best; }
      const lines = this.lines.map((l) => ({ kind: l.kind, style: l.style, stream: l.stream, name: l.name, width: l.width, points: l.pts.map(([u, v]) => [u * W, v * H]) }));
      return { name: st.name, W, H, seed: seedOverride != null ? seedOverride : st.seed, mask, hints, lines, rough: st.rough, climate: st.climate, autoBiomes: st.autoBiomes, autoRelief: st.autoRelief, rivers: st.rivers };
    }
    previewKey() { return JSON.stringify([this.st.size, this.st.seed, this.st.rough, this.st.climate, this.st.autoBiomes, this.st.autoRelief, this.st.rivers, this.st.theme, this._sketchVer || 0]); }
    async ensurePreview(force) {
      if (!force && this.prev && this.prevKey === this.previewKey()) return;
      const busy = this.el.querySelector('.wz-busy'); busy.classList.remove('hidden'); await new Promise((r) => setTimeout(r, 30));
      try { const opt = this.sketchOpts(); const res = MA.WorldGen.fromSketch(opt); Object.assign(res.world.settings, { theme: this.st.theme, compass: false, scaleBar: false }); MA.Forge.lines(res.world); this.prev = { world: res.world, dOcean: res.dOcean, ed: MA.Forge.viewer(res.world, () => this.redraw()), theme: MA.World.theme(res.world) }; this.prevKey = this.previewKey(); this.finKey = '';
        // keep places inside the map
        for (const p of this.places) { p.x = U.clamp(p.x, 0, res.world.W); p.y = U.clamp(p.y, 0, res.world.H); if (p.kind === 'settlement') this.ashore(p); }
        this.pLast = JSON.stringify(this.places);
      } catch (e) { console.error(e); MA.dom.toast('Could not build the preview: ' + e.message, 'warn'); }
      busy.classList.add('hidden'); this.redraw(); if (this.step === 2) this.updateStats();
    }
    // a settlement that ended up in the water goes to the nearest shore; false if there is none within reach
    ashore(p, reach) { if (!this.prev) return true; const q = MA.Forge.shore(this.prev.world, p.x, p.y, reach); if (!q) return false; [p.x, p.y] = q; return true; }
    schedulePreview() { clearTimeout(this._pt); this._pt = setTimeout(() => this.ensurePreview(), 380); }

    // ---------------------------------------------------------------- step 3: shape & climate
    stepShape(L, R) {
      this.tip('Fine-tune how your sketch becomes a map. The preview updates as you change settings. <b>Wheel</b> to zoom, <b>drag</b> to pan.');
      const st = this.st; const upd = () => this.schedulePreview();
      L.appendChild(this.sec('Coastline', this.range('Coast roughness', 0, 1, 0.05, st.rough, (v) => (v < 0.15 ? 'Smooth' : v < 0.45 ? 'Gentle' : v < 0.75 ? 'Rugged' : 'Wild') + ` (${Math.round(v * 100)}%)`, (v) => { st.rough = v; upd(); }), h('p', { class: 'hint' }, 'Rugged coasts add bays, coves, peninsulas and small islands around your drawing.')));
      L.appendChild(this.sec('Climate', this.range('Climate', -0.4, 0.4, 0.05, st.climate, (v) => (v < -0.25 ? 'Frozen' : v < -0.08 ? 'Cold' : v <= 0.08 ? 'Temperate' : v <= 0.25 ? 'Warm' : 'Scorching'), (v) => { st.climate = v; upd(); }),
        this.check('Fill unpainted land with natural terrain (forests, plains, deserts, snow…)', st.autoBiomes, (v) => { st.autoBiomes = v; upd(); }),
        this.check('Natural hills and mountains inland', st.autoRelief, (v) => { st.autoRelief = v; upd(); })));
      L.appendChild(this.sec('Rivers', this.range('Extra rivers', 0, 24, 1, st.rivers, (v) => (v ? String(v) : 'Only mine'), (v) => { st.rivers = v; upd(); }), h('p', { class: 'hint' }, 'Extra rivers run downhill from the highlands to the sea, adding lakes along the way.')));
      L.appendChild(this.sec('Variation', h('div', { class: 'btn-row' }, h('button', { class: 'btn', html: MA.icon.svg('perspective-dice-six-faces-random') + ' Reroll the details', onclick: () => { st.seed = (Math.random() * 1e9) >>> 0; upd(); } })), h('p', { class: 'hint' }, 'Keeps your drawing but changes the small details: coast wiggles, biome patches and extra rivers.')));
      const styles = this.themePicker(upd); styles.className = 'wz-choices two'; R.appendChild(this.sec('Map style', styles));
      R.appendChild(this.sec('Your land', h('div', { class: 'wz-stats', id: 'wz-stats' }, 'Measuring…')));
      R.appendChild(this.sec('Tip', h('p', { class: 'hint' }, 'Want to change the outline? Go back to Draw the Land. Your places are kept.')));
    }
    updateStats() { const box = this.el && this.el.querySelector('#wz-stats'); if (!box || !this.prev) return; const w = this.prev.world; const N = w.W * w.H; const cnt = {}; let land = 0; for (let i = 0; i < N; i++) if (w.elev[i] > 0) { land++; const k = MA.TERRAIN[w.terrain[i]].key; cnt[k] = (cnt[k] || 0) + 1; }
      const top = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 6); box.innerHTML = `<div><b>${Math.round(land / N * 100)}%</b> land · <b>${w.lines.filter((l) => l.kind === 'river').length}</b> rivers</div>` + top.map(([k, c]) => `<div class="wz-stat">${MA.icon.svg(terrainDef(k).icon)} ${terrainDef(k).name} <i>${Math.round(c / land * 100)}%</i></div>`).join(''); }

    // ---------------------------------------------------------------- step 4: places
    stepPlaces(L, R) {
      this.tip('Pick a kind of place on the left, then <b>click the map</b> to add it. <b>Drag</b> to move, drag the <b>gold handle</b> to resize. Select a place to rename it, change its icon and colours.');
      const t = (id, ic, lb) => this.toolBtn(id, ic, lb, this.placeTool === id, () => { this.placeTool = id; this.markTools(); });
      L.appendChild(this.sec('Tools', h('div', { class: 'tool-grid' }, t('select', 'arrow-cursor', 'Select & Move'))));
      L.appendChild(this.sec('Settlements', h('div', { class: 'tool-grid' }, ...Object.entries(MA.SETTLEMENTS).map(([k, d]) => t('settlement:' + k, d.icon, d.name)))));
      L.appendChild(this.sec('Names', h('div', { class: 'tool-grid' }, t('label:region', 'crown', 'Kingdom / Region'), t('label:water', 'wave-crest', 'Sea / Lake'), t('label:place', 'quill', 'Other Name'))));
      L.appendChild(this.sec('Landmarks', h('div', { class: 'tool-grid' }, ...Object.entries(MA.MARKERS).map(([k, d]) => t('marker:' + k, d.icon, d.name)))));
      this.placesPanel(R); if (!R._noted) { R._noted = true; R.addEventListener('change', () => { if (this.step === 3) this.notePlaces(); }); }
    }
    placesPanel(R) {
      this.notePlaces(); R = R || this.el.querySelector('.wz-right'); R.innerHTML = '';
      R.appendChild(h('div', { class: 'btn-row' }, h('button', { class: 'btn', id: 'wz-pundo', title: 'Undo (Ctrl+Z)', html: MA.icon.svg('sands-of-time') + ' Undo', onclick: () => this.stepPlacesBack(this.pHist, this.pRedo) }), h('button', { class: 'btn', id: 'wz-predo', title: 'Redo (Ctrl+Y)', onclick: () => this.stepPlacesBack(this.pRedo, this.pHist) }, 'Redo'))); this.markPlaceUndo(); const p = this.places.find((q) => q.id === this.sel);
      if (p) {
        const kindName = p.kind === 'settlement' ? MA.SETTLEMENTS[p.type].name : p.kind === 'marker' ? MA.MARKERS[p.type].name : { region: 'Kingdom / region name', water: 'Sea or lake name', place: 'Map name' }[p.style];
        const box = h('div', { class: 'wz-sec' }); box.appendChild(h('div', { class: 'ph-head' }, h('span', { class: 'ph-ico', html: MA.icon.svg(this.iconOf(p)) }), h('div', {}, h('div', { class: 'ph-title' }, p.name || 'Unnamed'), h('div', { class: 'ph-sub' }, kindName))));
        const name = h('input', { type: 'text', value: p.name }); name.addEventListener('input', () => { p.name = name.value; box.querySelector('.ph-title').textContent = p.name || 'Unnamed'; this.redraw(); this.renderList(); });
        const dice = h('button', { class: 'btn', type: 'button', title: 'Suggest a name', html: MA.icon.svg('dice-twenty-faces-twenty') }); dice.onclick = () => { p.name = this.autoName(p); this.placesPanel(); this.redraw(); };
        box.appendChild(h('div', { class: 'wz-row' }, h('label', { class: 'fld grow' }, h('span', {}, 'Name'), name), dice));
        if (p.kind === 'settlement') { const sel = h('select', {}, ...Object.entries(MA.SETTLEMENTS).map(([k, d]) => h('option', { value: k, selected: k === p.type }, d.name))); sel.onchange = () => { p.type = sel.value; this.placesPanel(); this.redraw(); }; box.appendChild(this.fld('Type', sel));
          const def = MA.SETTLEMENTS[p.type]; if ((def.coastal || p.type === 'port') && this.prev && !this.nearWater(p)) box.appendChild(h('p', { class: 'hint' }, `A ${def.name.toLowerCase()} needs water beside it. Drag it to a coast or a lake.`));
          const lands = this.places.filter((q) => q.kind === 'label' && q.style === 'region' && q.name); if (lands.length) { if (p.realm && p.realm !== 'none' && !lands.some((q) => q.id === p.realm)) delete p.realm; const rs = h('select', {}, h('option', { value: '' }, 'The nearest kingdom'), ...lands.map((q) => h('option', { value: q.id, selected: q.id === p.realm }, MA.Forge.realmName(q.name))), h('option', { value: 'none', selected: p.realm === 'none' }, 'No one, it is free')); rs.onchange = () => { if (rs.value) p.realm = rs.value; else delete p.realm; this.placesPanel(); }; box.appendChild(this.fld('Belongs to', rs)); if (p.realm !== 'none') box.appendChild(this.check('Capital of its kingdom', p.capital, (v) => { if (v) p.capital = true; else delete p.capital; })); } }
        if (p.kind === 'marker') { const sel = h('select', {}, ...Object.entries(MA.MARKERS).map(([k, d]) => h('option', { value: k, selected: k === p.type }, d.name))); sel.onchange = () => { p.type = sel.value; this.placesPanel(); this.redraw(); }; box.appendChild(this.fld('Type', sel)); }
        if (p.kind === 'label') { const sel = h('select', {}, ...[['region', 'Kingdom / region (large capitals)'], ['water', 'Sea / water (italic)'], ['place', 'Other name']].map(([k, l]) => h('option', { value: k, selected: k === p.style }, l))); sel.onchange = () => { p.style = sel.value; this.placesPanel(); this.redraw(); }; box.appendChild(this.fld('Style', sel)); }
        if (p.kind !== 'label') { const def = this.defIcon(p); const ib = h('button', { class: 'btn icon-pick-btn', type: 'button', html: MA.icon.svg(this.iconOf(p)) + ' <span>Change icon…</span>' }); ib.onclick = () => MA.iconPicker(this.iconOf(p), def).then((n) => { if (n == null) return; p.icon = n === def ? '' : n; this.placesPanel(); this.redraw(); }); box.appendChild(this.fld('Icon', ib)); }
        const sizeRow = p.kind === 'label' ? this.range('Text size', 1, 60, 0.5, p.size, (v) => v.toFixed(1), (v) => { p.size = v; this.redraw(); }) : this.range('Size', 0.4, 4, 0.05, p.scale || 1, (v) => Math.round(v * 100) + '%', (v) => { p.scale = v; this.redraw(); });
        box.appendChild(sizeRow);
        if (p.kind === 'label') box.append(this.range('Angle', -180, 180, 1, Math.round((p.angle || 0) * 180 / Math.PI), (v) => Math.round(v) + '°', (v) => { p.angle = v * Math.PI / 180; this.redraw(); }), this.check('Stack the letters, one under another', p.stack, (v) => { p.stack = v; this.redraw(); }));
        const th = this.prev ? this.prev.theme : MA.THEMES.parchment;
        const col = (label, k, def) => { const inp = h('input', { type: 'color', value: p[k] || def }); inp.addEventListener('input', () => { p[k] = inp.value; this.redraw(); }); return this.fld(label, inp); };
        if (p.kind === 'settlement') box.appendChild(h('div', { class: 'row2' }, col('Icon colour', 'color', '#7a1f1f'), col('Name colour', 'labelColor', th.ink)));
        else if (p.kind === 'marker') box.appendChild(col('Colour', 'color', '#8b1a1a'));
        else box.appendChild(col('Colour', 'color', p.style === 'water' ? th.water : th.label));
        if (p.kind !== 'label') box.appendChild(this.check('Hidden from players (DM only)', p.hidden, (v) => { p.hidden = v; this.redraw(); }));
        const notes = h('textarea', { rows: 3, placeholder: 'Lore, rulers, rumours…' }, p.notes || ''); notes.addEventListener('input', () => (p.notes = notes.value)); if (p.kind !== 'label') box.appendChild(this.fld('Notes', notes));
        box.appendChild(h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: () => { delete p.icon; delete p.color; delete p.labelColor; p.scale = 1; this.placesPanel(); this.redraw(); } }, 'Reset look'), h('button', { class: 'btn danger', html: MA.icon.svg('trash-can') + ' Delete', onclick: () => this.deletePlace(p) })));
        R.appendChild(box);
      } else R.appendChild(this.sec('Places', h('p', { class: 'hint' }, 'Choose a settlement, name or landmark on the left and click the map to place it. Click a place to edit it.'), h('div', { class: 'btn-row' }, h('button', { class: 'btn', html: MA.icon.svg('perspective-dice-six-faces-random') + ' Suggest kingdom & sea names', onclick: () => this.suggestNames() }))));
      const list = h('div', { class: 'wz-list', id: 'wz-list' }); R.appendChild(this.sec(`On your map (${this.places.length})`, list)); this.renderList();
    }
    renderList() { const list = this.el.querySelector('#wz-list'); if (!list) return; list.innerHTML = ''; if (!this.places.length) { list.appendChild(h('p', { class: 'hint' }, 'Nothing placed yet.')); return; }
      for (const p of this.places) list.appendChild(h('button', { class: 'wz-li' + (p.id === this.sel ? ' active' : ''), html: MA.icon.svg(this.iconOf(p)) + ' <span>' + U.esc(p.name || 'Unnamed') + '</span>', onclick: () => { this.sel = p.id; this.placesPanel(); this.centerOn(p); this.redraw(); } })); }
    centerOn(p) { const v = this.view; const [sx, sy] = v.w2s(p.x, p.y); if (sx < 40 || sy < 40 || sx > v.vw - 40 || sy > v.vh - 40) { v.cam.x = p.x; v.cam.y = p.y; } }
    defIcon(p) { return p.kind === 'settlement' ? MA.SETTLEMENTS[p.type].icon : p.kind === 'marker' ? MA.MARKERS[p.type].icon : p.style === 'water' ? 'wave-crest' : p.style === 'region' ? 'crown' : 'quill'; }
    iconOf(p) { return p.icon || this.defIcon(p); }
    nearWater(p) { const w = this.prev.world; for (let a = 0; a < 16; a++) for (const d of [1, 2, 3]) { const t = a / 16 * Math.PI * 2; if (!MA.Forge.isDry(w, p.x + Math.cos(t) * d, p.y + Math.sin(t) * d)) return true; } return false; }
    autoName(p) { const r = U.rng((Math.random() * 1e9) | 0); if (p.kind === 'settlement') return MA.names.place(r); if (p.kind === 'marker') return MA.MARKERS[p.type].name; if (p.style === 'region') return MA.Forge.kingdom(r).toUpperCase(); if (p.style === 'water') return MA.Forge.sea(r); return MA.names.place(r); }
    addPlace(tool, x, y) {
      const [kind, type] = tool.split(':'); const [W] = this.WH; const p = { id: U.uid('wp'), kind, x, y, scale: 1 };
      if (kind === 'label') { p.style = type; p.size = type === 'region' ? Math.round(Math.max(4, W / 55) * 10) / 10 : type === 'water' ? Math.round(Math.max(3, W / 75) * 10) / 10 : Math.round(Math.max(1.8, W / 140) * 10) / 10; p.angle = 0; } else p.type = type;
      if (kind === 'settlement' && !this.ashore(p, 12)) { MA.dom.toast('Settlements need dry land. Pick a spot on or near the shore.', 'warn'); return; }
      p.name = this.autoName(p); this.places.push(p); this.sel = p.id; this.placesPanel(); this.redraw();
    }
    deletePlace(p) { this.places = this.places.filter((q) => q !== p); this.sel = null; this.placesPanel(); this.redraw(); }
    suggestNames() { if (!this.prev) return; const w = this.prev.world; const tmp = { W: w.W, H: w.H, elev: w.elev, settlements: this.places.filter((p) => p.kind === 'settlement'), labels: [] };
      const dO = new Float32Array(w.W * w.H).fill(1e9); const q = []; for (let i = 0; i < w.W * w.H; i++) if (w.elev[i] <= 0) { dO[i] = 0; q.push(i); } for (let k = 0; k < q.length; k++) { const c = q[k], cx = c % w.W, cy = (c / w.W) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= w.W || Y >= w.H) continue; const j = Y * w.W + X; if (dO[j] > dO[c] + 1) { dO[j] = dO[c] + 1; q.push(j); } } }
      const tw = { W: w.W, H: w.H, elev: w.elev, settlements: tmp.settlements, labels: [] }; MA.WorldGen.addLabels(tw, U.rng((Math.random() * 1e9) | 0), dO);
      const nr = U.rng((Math.random() * 1e9) | 0); for (const l of tw.labels) this.places.push({ id: U.uid('wp'), kind: 'label', style: l.style, name: l.style === 'water' ? MA.Forge.sea(nr) : MA.Forge.kingdom(nr).toUpperCase(), x: l.x, y: l.y, size: l.size, angle: l.angle || 0, scale: 1 });
      MA.dom.toast(tw.labels.length ? `Added ${tw.labels.length} names. Drag them where you like.` : 'No open land or sea found for names.'); this.placesPanel(); this.redraw(); }

    // ---------------------------------------------------------------- step 5: finish
    stepFinish(L, R) {
      this.tip('This is your finished world. Change anything on the left and it is drawn again. <b>Wheel</b> to zoom, <b>drag</b> to pan. Everything stays editable afterwards.');
      const st = this.st; if (st.nameLand == null) st.nameLand = st.nameFeat = !this.sketchLayer; const upd = () => this.scheduleFinish(); const set = (k) => (v) => { st[k] = v; upd(); };
      const select = (label, k, opts) => { const s = h('select', {}, ...opts.map(([v, l]) => h('option', { value: v, selected: String(st[k]) === v }, l))); s.onchange = () => { st[k] = +s.value; upd(); }; return this.fld(label, s); };
      L.appendChild(this.sec('Settlements & roads', select('Extra villages, towns and ruins', 'extraStl', [['0', 'Only mine'], ['6', 'A few more (6)'], ['14', 'Some more (14)'], ['28', 'Many more (28)']]), this.check('Roads and trails between settlements', st.roads, set('roads')), h('p', { class: 'hint' }, 'Extra places suit the land around them. Roads follow the land and bridge the rivers. Your own roads are always kept.')));
      const own = this.places.some((p) => p.kind === 'label' && p.style === 'region');
      L.appendChild(this.sec('Realms', ...(own ? [h('p', { class: 'hint' }, 'The kingdoms you named are the realms of this world.')] : [this.check('Name kingdoms and seas for me', st.autoNames, set('autoNames')), select('Kingdoms', 'realms', [['0', 'As many as fit'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['6', '6']])]),
        this.check('Settlements belong to a kingdom, each with a capital', st.owners, set('owners')), this.check('Give every kingdom a ruler', st.rulers, set('rulers'))));
      L.appendChild(this.sec('Names', ...(own ? [this.check('Name the seas', st.autoNames, set('autoNames'))] : []), this.check('Rivers and lakes', st.nameWater, set('nameWater')), this.check('Continents and islands', st.nameLand, set('nameLand')), this.check('Mountains, forests, deserts and marshes', st.nameFeat, set('nameFeat'))));
      const folk = h('div', { class: 'wz-folk' }); for (const p of MA.LoreRules.peoples()) folk.appendChild(this.check(p.name, !st.noPeoples.includes(p.key), (v) => { if (!v && st.noPeoples.length >= MA.LoreRules.peoples().length - 1) { MA.dom.toast('Somebody has to live here.', 'warn'); this.go(4); return; } st.noPeoples = v ? st.noPeoples.filter((k) => k !== p.key) : st.noPeoples.concat(p.key); upd(); }));
      L.appendChild(this.sec('Who lives in this world', folk, h('p', { class: 'hint' }, 'Townsfolk, rulers and extra settlements only come from these. You can fine-tune this later under Lore.')));
      L.appendChild(this.sec('Decoration', this.check('Compass rose', st.compass, set('compass')), this.check('Double-line border', st.frame, set('frame'))));
      R.appendChild(this.sec('Your world', h('div', { class: 'wz-sum', id: 'wz-sum' }, 'Drawing it…'), h('div', { class: 'btn-row' }, h('button', { class: 'btn', html: MA.icon.svg('perspective-dice-six-faces-random') + ' Try another version', title: 'New extra settlements, roads, kingdoms and names. Everything you made stays.', onclick: () => { st.finSeed = (st.finSeed || 0) + 1; upd(); } }), h('button', { class: 'btn', title: 'Go back to the version before', onclick: () => { if (st.finSeed > 0) { st.finSeed--; upd(); } } }, 'Previous')), h('p', { class: 'hint' }, 'Another version changes only what was added for you. Your own places, names and lines stay.')));
      R.appendChild(this.sec('What happens next', h('ul', { class: 'wz-next-list' }, h('li', {}, 'Your world opens in the World Map Editor and is saved automatically.'), h('li', {}, 'Double-click any settlement to generate and design its town.'), h('li', {}, 'Every coast, forest, river and name can still be painted, moved or renamed.'))));
    }
    scheduleFinish() { clearTimeout(this._ft); this._ft = setTimeout(() => { if (this.el && this.step === 4) this.ensureFinish(); }, 250); }
    finishKey() { return this.previewKey() + JSON.stringify([this.places, this.st]); }
    // builds the finished world on a copy of the land, and draws it. What you see here is the very world that is forged
    async ensureFinish(noView) {
      await this.ensurePreview(); if (!this.prev) throw new Error('the land could not be built'); const key = this.finishKey(); if (this.fin && this.finKey === key) return;
      const busy = this.el.querySelector('.wz-busy'); busy.querySelector('.wz-busy-t').textContent = 'Settling the land…'; busy.classList.remove('hidden'); await new Promise((r) => setTimeout(r, 30));
      try { const b = this.prev.world, st = this.st, w = MA.World.create(st.name, b.W, b.H, b.seed); w.terrain = b.terrain.slice(); w.elev = b.elev.slice(); w.lines = JSON.parse(JSON.stringify(b.lines)); Object.assign(w.settings, { theme: st.theme, compass: st.compass, frame: st.frame });
        MA.Forge.finish(w, this.places, st, this.prev.dOcean); this.fin = { world: w, ed: noView ? null : MA.Forge.viewer(w, () => this.redraw()) }; this.finKey = noView ? '' : key; }
      finally { if (this.el) { busy.classList.add('hidden'); busy.querySelector('.wz-busy-t').textContent = 'Surveying the land…'; } }
      this.summary(); this.redraw();
    }
    summary() { const box = this.el && this.el.querySelector('#wz-sum'); if (!box || !this.fin) return; const w = this.fin.world, n = (k) => w.lines.filter((l) => l.kind === k).length; const many = (c, one, more) => `${c} ${c === 1 ? one : more}`; const realms = MA.Leaders.realmNames(w);
      box.replaceChildren(h('div', { class: 'wz-sum-name' }, this.st.name), h('div', {}, `${w.W} × ${w.H} cells · ${MA.THEMES[this.st.theme].name}`), h('div', {}, `${many(w.settlements.length, 'settlement', 'settlements')} · ${many(n('road') + n('trail'), 'road', 'roads')} · ${many(n('river'), 'river', 'rivers')}`), h('div', {}, `${many(w.markers.filter((m) => m.type === 'bridge' || m.type === 'ford').length, 'bridge or ford', 'bridges and fords')} · ${many(w.labels.length, 'name', 'names')} on the map`),
        ...realms.map((q) => { const cap = MA.Leaders.capitalOf(w, q), l = MA.Leaders.rulerOf(w, q); return h('div', { class: 'wz-realm' }, h('b', {}, q), ` · ${many(w.settlements.filter((s) => s.owner === q).length, 'settlement', 'settlements')}${cap ? ', capital ' + cap.name : ''}${l ? ', ruled by ' + MA.Leaders.fullName(l) : ''}`); })); }
    async create() {
      const btn = this.el.querySelector('.wz-next'); btn.disabled = true; const busy = this.el.querySelector('.wz-busy');
      try {
        clearTimeout(this._ft); await this.ensureFinish(true); busy.querySelector('.wz-busy-t').textContent = 'Forging your world…'; busy.classList.remove('hidden'); await new Promise((r) => setTimeout(r, 40));
        const world = this.fin.world; if (this.sketchLayer) world.sketch = Object.assign({}, this.sketchLayer); // the drawing it was built from, as a faint layer
        const id = this.draftId, app = MA.app; if (app.dirty) await app.saveNow(); this.close(); app.setWorld(world); await app.saveNow(); if (!app.dirty) await Drafts.remove(id);
        MA.dom.toast(`"${world.name}" has been forged and saved. Double-click a settlement to design its town.`, 'info', 4200);
      } catch (e) { console.error(e); MA.dom.toast('Something went wrong forging the world: ' + e.message, 'warn', 5000); btn.disabled = false; busy.classList.add('hidden'); }
    }

    // ---------------------------------------------------------------- rendering
    render() {
      const ctx = this.ctx, v = this.view, z = v.cam.z; v.screen(ctx); ctx.fillStyle = '#2a1f17'; ctx.fillRect(0, 0, v.vw, v.vh);
      if (this.step === 0) { this.renderBasicsBg(ctx); return; }
      v.apply(ctx);
      if (this.step === 1) this.renderSketch(ctx, z); else this.renderWorld(ctx, z);
    }
    renderBasicsBg(ctx) { const v = this.view; ctx.save(); ctx.globalAlpha = 0.07; ctx.fillStyle = '#e8c766'; const s = Math.min(v.vw, v.vh) * 0.7; ctx.translate(v.vw / 2 - s / 2, v.vh / 2 - s / 2); ctx.scale(s / 512, s / 512); for (const d of MA.icon.paths('compass')) ctx.fill(d); ctx.restore(); }
    buildComp(quick) {
      const W = this.SKW, H = this.SKH, c = this.comp.getContext('2d'); const tx = this.tmp.getContext('2d'), px = this.tmp2.getContext('2d');
      const g = c.createLinearGradient(0, 0, W * 0.3, H); g.addColorStop(0, '#adcbcd'); g.addColorStop(1, '#8fb2b7'); c.fillStyle = g; c.fillRect(0, 0, W, H);
      tx.globalCompositeOperation = 'copy'; tx.drawImage(this.land, 0, 0); tx.globalCompositeOperation = 'source-in'; tx.fillStyle = '#ecdfba'; tx.fillRect(0, 0, W, H); tx.globalCompositeOperation = 'source-over';
      if (!quick) { c.save(); c.shadowColor = 'rgba(40,80,95,0.55)'; c.shadowBlur = 16; c.drawImage(this.tmp, 0, 0); c.restore(); }
      c.save(); c.shadowColor = 'rgba(43,30,18,0.95)'; c.shadowBlur = 2.5; c.drawImage(this.tmp, 0, 0); c.restore();
      px.globalCompositeOperation = 'copy'; px.drawImage(this.paint, 0, 0); px.globalCompositeOperation = 'destination-in'; px.drawImage(this.land, 0, 0); px.globalCompositeOperation = 'source-over';
      c.globalAlpha = 0.82; c.drawImage(this.tmp2, 0, 0); c.globalAlpha = 1; this.compDirty = false; this._compQuick = !!quick;
    }
    renderSketch(ctx, z) {
      if (this.compDirty || (this._compQuick && !this.drag)) this.buildComp(!!this.drag);
      const W = this.SKW, H = this.SKH;
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 24; ctx.fillStyle = '#9fbfc3'; ctx.fillRect(0, 0, W, H); ctx.restore();
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'medium'; ctx.drawImage(this.comp, 0, 0);
      if (this.guide) { ctx.globalAlpha = this.guideAlpha; const g = this.guide; const s = Math.min(W / g.width, H / g.height); ctx.drawImage(g, (W - g.width * s) / 2, (H - g.height * s) / 2, g.width * s, g.height * s); ctx.globalAlpha = 1; }
      // grid hint
      ctx.strokeStyle = 'rgba(40,30,20,0.08)'; ctx.lineWidth = 1 / z; ctx.beginPath(); for (let x = 0; x <= W; x += 50) { ctx.moveTo(x, 0); ctx.lineTo(x, H); } for (let y = 0; y <= H; y += 50) { ctx.moveTo(0, y); ctx.lineTo(W, y); } ctx.stroke();
      for (const l of this.lines) this.drawSketchLine(ctx, l.stream ? 'stream' : l.kind, l.pts.map(([u, v]) => [u * W, v * H]), z);
      const d = this.drag;
      if (d && d.pts && (d.kind === 'line' || d.kind === 'lasso')) { if (d.kind === 'line') this.drawSketchLine(ctx, d.lineKind, d.pts, z); else { const polys = [d.pts]; if (this.mirror) polys.push(d.pts.map((p) => [W - p[0], p[1]])); ctx.save(); ctx.fillStyle = d.sea ? 'rgba(60,110,140,0.35)' : 'rgba(236,223,186,0.6)'; ctx.strokeStyle = '#8b1a1a'; ctx.lineWidth = 1.5 / z; ctx.setLineDash([6 / z, 4 / z]); for (const P of polys) { ctx.beginPath(); P.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.fill(); ctx.stroke(); } ctx.restore(); } }
      if (this.mirror) { ctx.save(); ctx.strokeStyle = 'rgba(139,26,26,0.5)'; ctx.setLineDash([10 / z, 6 / z]); ctx.lineWidth = 1.5 / z; ctx.beginPath(); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, H); ctx.stroke(); ctx.restore(); }
      ctx.strokeStyle = '#3a2817'; ctx.lineWidth = 2 / z; ctx.strokeRect(0, 0, W, H);
      const c = this.cursor; const brushy = ['land', 'sea', 'paintErase', 'stamp'].includes(this.tool) || this.tool.startsWith('paint:');
      if (c && brushy) { const R = this.tool === 'stamp' ? this.brush * 2.2 : this.brush; const pts = [c]; if (this.mirror) pts.push([W - c[0], c[1]]); for (const p of pts) { ctx.beginPath(); ctx.arc(p[0], p[1], R, 0, 7); ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 2.5 / z; ctx.stroke(); ctx.strokeStyle = 'rgba(40,20,0,0.9)'; ctx.lineWidth = 1 / z; ctx.stroke(); } }
    }
    drawSketchLine(ctx, kind, pts, z) {
      if (pts.length < 2) return; ctx.save(); ctx.lineCap = ctx.lineJoin = 'round'; const path = () => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); };
      if (kind === 'river' || kind === 'stream') { const k = kind === 'stream' ? 0.6 : 1; path(); ctx.strokeStyle = '#2b4a5a'; ctx.lineWidth = 6.5 * k; ctx.stroke(); path(); ctx.strokeStyle = '#5a9ec4'; ctx.lineWidth = 4 * k; ctx.stroke(); }
      else if (kind === 'border') { path(); ctx.strokeStyle = '#8b2a2a'; ctx.lineWidth = 3; ctx.setLineDash([12, 5, 3, 5]); ctx.stroke(); }
      else { path(); ctx.strokeStyle = 'rgba(255,248,230,0.7)'; ctx.lineWidth = 6; ctx.stroke(); path(); ctx.strokeStyle = '#7a4f2a'; ctx.lineWidth = kind === 'trail' ? 2.2 : 3; ctx.setLineDash(kind === 'trail' ? [3, 7] : [12, 6]); ctx.stroke(); }
      ctx.restore();
    }
    renderWorld(ctx, z) {
      const P = this.prev; const [W, H] = this.WH; if (!P) { ctx.fillStyle = '#d8c9a3'; ctx.fillRect(0, 0, W, H); return; }
      const F = this.step === 4 && this.fin && this.fin.ed ? this.fin : null, th = P.theme; const ed = (F || P).ed; ed.view = this.view; ctx.save(); ed.render(ctx); ctx.restore(); this.view.apply(ctx);
      if (this.step === 3 || this.step === 4 && !F) { const order = this.places.slice().sort((a, b) => (a.kind === 'label' ? -1 : 0) - (b.kind === 'label' ? -1 : 0) || a.y - b.y); for (const p of order) this.drawPlace(ctx, p, z, th); }
      if (this.step === 3) { const p = this.places.find((q) => q.id === this.sel); if (p) { const b = this.placeBox(p); ctx.save(); ctx.strokeStyle = '#d4a017'; ctx.lineWidth = 2 / z; ctx.setLineDash([5 / z, 4 / z]); ctx.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); ctx.setLineDash([]); ctx.fillStyle = '#e8c766'; ctx.strokeStyle = '#5a3b22'; ctx.lineWidth = 1.5 / z; ctx.beginPath(); ctx.arc(b.x1, b.y1, 6.5 / z, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore(); }
        const c = this.cursor; if (c && this.placeTool !== 'select' && !this.drag && !this.hitPlace(c[0], c[1])) { ctx.save(); ctx.globalAlpha = 0.55; this.drawPlace(ctx, this.ghost(c), z, th); ctx.restore(); } }
    }
    ghost(c) { const [kind, type] = this.placeTool.split(':'); const [W] = this.WH; const g = { kind, x: c[0], y: c[1], scale: 1, name: kind === 'label' ? (type === 'water' ? 'Sea name' : type === 'region' ? 'KINGDOM' : 'Name') : 'New place' }; if (kind === 'label') { g.style = type; g.size = type === 'region' ? Math.max(4, W / 55) : type === 'water' ? Math.max(3, W / 75) : Math.max(1.8, W / 140); } else g.type = type; return g; }
    stlPx(p, z) { return U.clamp(12 + z * 2.4, 18, 46) * MA.SETTLEMENTS[p.type].r * (p.scale || 1); }
    drawPlace(ctx, p, z, th) {
      ctx.save(); if (p.hidden) ctx.globalAlpha *= 0.6;
      if (p.kind === 'settlement') { const def = MA.SETTLEMENTS[p.type]; const size = this.stlPx(p, z) / z; const ink = p.type === 'ruins' ? '#6b6155' : th.ink;
        D.badge(ctx, p.icon || def.icon, p.x, p.y, size, p.type === 'ruins' ? '#ddd5c4' : '#f6ecd2', p.color || ink, p.color || (['castle', 'fortified', 'city'].includes(p.type) ? '#7a1f1f' : ink));
        const fs = U.clamp(10 + z * 1.2, 11, 20) * (def.r > 1.2 ? 1.15 : 1) * (p.scale || 1) / z; D.text(ctx, p.name, p.x, p.y + size * 0.55 + fs * 0.7, { size: fs, font: 'MedievalSharp', color: p.labelColor || th.ink, halo: th.labelHalo, haloW: 0.3 }); }
      else if (p.kind === 'marker') { const s = 24 * (p.scale || 1) / z; const col = p.color || '#8b1a1a'; D.badge(ctx, p.icon || MA.MARKERS[p.type].icon, p.x, p.y, s, '#f6ecd2', col, col, 'pin'); D.text(ctx, p.name, p.x, p.y + 9 * (p.scale || 1) / z, { size: 12 * (p.scale || 1) / z, font: 'IM Fell English', italic: true, color: th.ink, halo: th.labelHalo }); }
      else { const reg = p.style === 'region', wat = p.style === 'water'; D.text(ctx, p.name, p.x, p.y, { ink: p, size: p.size, font: reg ? 'Cinzel' : wat ? 'IM Fell English' : 'MedievalSharp', weight: reg ? 700 : '', italic: wat, spacing: reg ? 0.25 : 0.05, color: p.color || (wat ? th.water : th.label), halo: reg ? null : th.labelHalo, angle: p.angle || 0, curve: p.curve, stack: p.stack, alpha: reg ? 0.8 : 1 }); }
      ctx.restore();
    }
    textW(font, txt, spacing = 0, size = 1) { const m = this._mctx || (this._mctx = mk(4, 4).getContext('2d')); m.font = font; return m.measureText(txt || ' ').width + spacing * size * (txt || ' ').length; }
    placeBox(p) { const z = this.view.cam.z;
      if (p.kind === 'settlement') { const def = MA.SETTLEMENTS[p.type]; const size = this.stlPx(p, z) / z; const fs = U.clamp(10 + z * 1.2, 11, 20) * (def.r > 1.2 ? 1.15 : 1) * (p.scale || 1) / z; const tw = this.textW(`${fs}px "MedievalSharp"`, p.name) / 2; const hw = Math.max(size / 2, tw); return { x0: p.x - hw, y0: p.y - size / 2, x1: p.x + hw, y1: p.y + size * 0.55 + fs * 1.3 }; }
      if (p.kind === 'marker') { const s = 24 * (p.scale || 1) / z; const fs = 12 * (p.scale || 1) / z; const tw = this.textW(`italic ${fs}px "IM Fell English"`, p.name) / 2; const hw = Math.max(s * 0.55, tw); return { x0: p.x - hw, y0: p.y - s * 1.5, x1: p.x + hw, y1: p.y + 9 * (p.scale || 1) / z + fs * 0.7 }; }
      const reg = p.style === 'region', wat = p.style === 'water'; const tw = this.textW(`${wat ? 'italic ' : ''}${reg ? '700 ' : ''}${p.size}px "${reg ? 'Cinzel' : wat ? 'IM Fell English' : 'MedievalSharp'}"`, p.name, reg ? 0.25 : 0.05, p.size) / 2; return { x0: p.x - tw, y0: p.y - p.size * 0.65, x1: p.x + tw, y1: p.y + p.size * 0.65 }; }
    hitPlace(x, y) { for (let i = this.places.length - 1; i >= 0; i--) { const p = this.places[i]; const b = this.placeBox(p); if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) return p; } return null; }

    // ---------------------------------------------------------------- input
    bindCanvas() {
      const cv = this.cv; const pos = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
      cv.addEventListener('contextmenu', (e) => e.preventDefault());
      cv.addEventListener('wheel', (e) => { e.preventDefault(); if (this.step === 0) return; this._fitOnResize = false; const [sx, sy] = pos(e); this.view.zoomAt(sx, sy, Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0016))); this.redraw(); }, { passive: false });
      cv.addEventListener('pointerdown', (e) => { if (this.step === 0) return; this._fitOnResize = false; cv.setPointerCapture(e.pointerId); const [sx, sy] = pos(e); const [x, y] = this.view.s2w(sx, sy);
        if (e.button === 1 || e.button === 2 || this.spaceDown || (this.step === 2 || this.step === 4) && e.button === 0) { this.drag = { kind: 'pan', sx, sy, cam: { ...this.view.cam } }; cv.style.cursor = 'grabbing'; return; }
        if (e.button !== 0) return; if (this.step === 1) this.sketchDown(x, y); else if (this.step === 3) this.placeDown(x, y, sx, sy); this.redraw(); });
      cv.addEventListener('pointermove', (e) => { const [sx, sy] = pos(e); const [x, y] = this.view.s2w(sx, sy); this.cursor = [x, y]; const d = this.drag;
        if (d && d.kind === 'pan') { const v = this.view; v.cam.x = d.cam.x - (sx - d.sx) / v.cam.z; v.cam.y = d.cam.y - (sy - d.sy) / v.cam.z; this.redraw(); return; }
        if (this.step === 1) this.sketchMove(x, y); else if (this.step === 3) this.placeMove(x, y);
        this.updateHud(x, y); this.redraw(); });
      const up = () => { const d = this.drag; this.drag = null; cv.style.cursor = ''; if (!d) return; if (this.step === 1) this.sketchUp(d); else if (this.step === 3) { if (d.kind === 'move' && d.p.kind === 'settlement' && !this.ashore(d.p, 12)) { [d.p.x, d.p.y] = d.was; MA.dom.toast('Settlements need dry land, so it went back.', 'warn'); } this.notePlaces(); if (d.kind === 'move') this.placesPanel(); } this.redraw(); };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('pointerleave', () => { this.cursor = null; this.hud(''); this.redraw(); });
    }
    updateHud(x, y) { if (this.step === 1) { this.hud(''); return; } if (!this.prev) return; const w = this.prev.world; const cx = Math.floor(x), cy = Math.floor(y); if (cx < 0 || cy < 0 || cx >= w.W || cy >= w.H) { this.hud(''); return; } const i = cy * w.W + cx; const k = w.elev[i] <= 0 ? 'Sea' : MA.TERRAIN[w.terrain[i]].name; this.hud(k); }
    sketchDown(x, y) {
      const t = this.tool; this.snapshot();
      if (t === 'stamp') { this.stampIsland(x, y); this.changedSketch(); return; }
      if (t === 'lineErase') { const W = this.SKW, H = this.SKH; const tol = 10 / this.view.cam.z; let best = -1, bd = tol; this.lines.forEach((l, i) => { const P = l.pts.map(([u, v]) => [u * W, v * H]); for (let k = 0; k < P.length - 1; k++) { const dd = MA.geom.distToSeg(x, y, P[k][0], P[k][1], P[k + 1][0], P[k + 1][1]); if (dd < bd) { bd = dd; best = i; } } });
        if (best >= 0) { this.lines.splice(best, 1); this.changedSketch(); } else this.hist.pop(); return; }
      if (t === 'landShape' || t === 'seaShape') { this.drag = { kind: 'lasso', sea: t === 'seaShape', pts: [[x, y]] }; return; }
      if (RIVERS_ROADS.includes(t)) { this.drag = { kind: 'line', lineKind: t, pts: [[x, y]] }; return; }
      this.drag = { kind: 'brush', last: [x, y] }; this.strokeSeg([x, y], [x, y]); this._sketchVer = (this._sketchVer || 0) + 1;
    }
    sketchMove(x, y) { const d = this.drag; if (!d) return; const z = this.view.cam.z;
      if (d.kind === 'brush') { this.strokeSeg(d.last, [x, y]); d.last = [x, y]; }
      else if (d.kind === 'lasso' || d.kind === 'line') { const lp = d.pts[d.pts.length - 1]; if (Math.hypot(x - lp[0], y - lp[1]) > 3 / z) d.pts.push([x, y]); } }
    sketchUp(d) {
      if (d.kind === 'lasso') { if (d.pts.length > 2) this.fillShape(d.pts, d.sea); else this.hist.pop(); }
      else if (d.kind === 'line') { let pts = MA.geom.simplify(d.pts, 1.2); if (pts.length >= 2 && MA.geom.polylineLength(pts) > 8) { const W = this.SKW, H = this.SKH; const norm = (P) => P.map(([px, py]) => [U.clamp(px / W, 0, 1), U.clamp(py / H, 0, 1)]); const o = d.lineKind === 'stream' ? { kind: 'river', stream: true } : this.surface[d.lineKind] ? { kind: d.lineKind, style: this.surface[d.lineKind] } : { kind: d.lineKind }; this.lines.push({ ...o, pts: norm(pts) }); if (this.mirror) this.lines.push({ ...o, pts: norm(pts.map(([px, py]) => [W - px, py])) }); } else this.hist.pop(); }
      this._sketchVer = (this._sketchVer || 0) + 1; this.changedSketch();
    }
    placeDown(x, y, sx, sy) {
      const z = this.view.cam.z; const sp = this.places.find((q) => q.id === this.sel);
      if (sp) { const b = this.placeBox(sp); if (Math.hypot(x - b.x1, y - b.y1) < 10 / z) { this.drag = { kind: 'resize', p: sp, d0: Math.max(1e-3, Math.hypot(x - sp.x, y - sp.y)), s0: sp.kind === 'label' ? sp.size : (sp.scale || 1) }; return; } }
      const hit = this.hitPlace(x, y);
      if (hit && (this.placeTool === 'select' || hit.id === this.sel)) { if (this.sel !== hit.id) { this.sel = hit.id; this.placesPanel(); } this.drag = { kind: 'move', p: hit, was: [hit.x, hit.y], off: [x - hit.x, y - hit.y] }; return; }
      if (this.placeTool === 'select') { if (this.sel) { this.sel = null; this.placesPanel(); } this.drag = { kind: 'pan', sx, sy, cam: { ...this.view.cam } }; return; }
      const [W, H] = this.WH; if (x < 0 || y < 0 || x > W || y > H) return; this.addPlace(this.placeTool, x, y);
    }
    placeMove(x, y) { const d = this.drag; if (!d) { this.cv.style.cursor = this.hitPlace(x, y) ? 'move' : (this.placeTool !== 'select' ? 'crosshair' : ''); return; }
      const [W, H] = this.WH;
      if (d.kind === 'move') { d.p.x = U.clamp(x - d.off[0], 0, W); d.p.y = U.clamp(y - d.off[1], 0, H); }
      else if (d.kind === 'resize') { const f = Math.hypot(x - d.p.x, y - d.p.y) / d.d0; if (d.p.kind === 'label') d.p.size = U.clamp(Math.round(d.s0 * f * 10) / 10, 1, 60); else d.p.scale = U.clamp(Math.round(d.s0 * f * 100) / 100, 0.4, 4); if (!this._rsT) this._rsT = setTimeout(() => { this._rsT = null; if (this.step === 3) this.placesPanel(); }, 250); } }
    keyDown(e) {
      if (!this.el || $('.modal-back') || (MA.SketchImport && MA.SketchImport.inst)) return; const tag = (e.target.tagName || '').toLowerCase(); const typing = tag === 'input' || tag === 'textarea' || tag === 'select';
      const mod = e.ctrlKey || e.metaKey; let handled = false;
      if (e.key === 'Escape' && !typing) { if (this.step === 3 && this.placeTool !== 'select') { this.placeTool = 'select'; this.markTools(); } else if (this.sel) { this.sel = null; this.placesPanel(); this.redraw(); } else this.cancel(); handled = true; }
      else if (mod && /^[zy]$/i.test(e.key) && !typing && this.step === 3) { e.shiftKey || /y/i.test(e.key) ? this.stepPlacesBack(this.pRedo, this.pHist) : this.stepPlacesBack(this.pHist, this.pRedo); handled = true; }
      else if (mod && (e.key === 'z' || e.key === 'Z') && !typing && this.step === 1) { e.shiftKey ? this.redo() : this.undo(); handled = true; }
      else if (mod && (e.key === 'y' || e.key === 'Y') && !typing && this.step === 1) { this.redo(); handled = true; }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && !typing && this.step === 3 && this.sel) { const p = this.places.find((q) => q.id === this.sel); if (p) this.deletePlace(p); handled = true; }
      else if (!typing && this.step === 1 && (e.key === '[' || e.key === ']')) { this.brush = U.clamp(this.brush + (e.key === '[' ? -3 : 3), 3, 90); const r = this.el.querySelector('.wz-right input[type=range]'); if (r) { r.value = this.brush; r.dispatchEvent(new Event('input')); } this.redraw(); handled = true; }
      else if (e.key === ' ' && !typing) { this.spaceDown = e.type === 'keydown'; handled = true; }
      if (handled) { e.preventDefault(); e.stopPropagation(); }
      else if (!typing) e.stopPropagation(); // keep the editor's shortcuts away while the wizard is open
    }
  }
  MA.wizard = new Wizard();
  document.addEventListener('keyup', (e) => { if (e.key === ' ' && MA.wizard) MA.wizard.spaceDown = false; });
})(window.MA);
