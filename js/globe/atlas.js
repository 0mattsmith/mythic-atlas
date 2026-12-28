/* D&D Map Builder - planets. Every map belongs to a planet and is pinned to a spot on its globe.
   This file holds the data (planets and pins), the sphere maths, the whole-atlas project file and the
   entry points in the rest of the app. The 3D view itself (view.js) and three.js are loaded on demand.

   Planets live in localStorage ("ma:atlas"), apart from the maps, so old saves need no conversion: a map
   that no planet knows yet is simply given a free spot on the default planet the first time it is seen.
   atlas  = { version, planets: [planet], off: [map ids the user took off the globe] }
   planet = { id, name, kind, seed, cover, warmth, radius (miles), theme, moons, rings, glow, lore, secrets, pins: [pin] }
   pin    = { map, lat, lon, rot (degrees), k (1 = the map's true scale), lock, ax, ay (map cell that sits on lat/lon; centre if absent),
             fresh (still waiting for the globe to find it a natural spot: 1 new, 2 laid out by an earlier version),
             cut (set on a map charted from the planet's own land: which land and spot it was cut from) } */
'use strict';
(function (MA) {
  const U = MA.util, { h, $ } = MA.dom, RAD = Math.PI / 180;
  const KEY = 'ma:atlas', EARTH_R = 3959;

  const KINDS = {
    living: { name: 'Living world', hint: 'Continents, oceans and every climate', cover: 0.62, glow: '#7db8e8' },
    ocean: { name: 'Ocean world', hint: 'Scattered islands in an endless sea', cover: 0.9, glow: '#6fc4e8' },
    jungle: { name: 'Jungle world', hint: 'Hot, wet and overgrown', cover: 0.5, temp: 0.22, moist: 0.3, glow: '#8ed8a0' },
    desert: { name: 'Desert world', hint: 'Dunes, dry plains and a few small seas', cover: 0.18, temp: 0.3, moist: -0.42, glow: '#e8b878' },
    ice: { name: 'Frozen world', hint: 'Ice fields and cold seas', cover: 0.5, temp: -0.85, glow: '#bfe2f8' },
    volcanic: { name: 'Volcanic world', hint: 'Ash plains and seas of lava', cover: 0.4, temp: 0.3, moist: -0.3, glow: '#ff7a40', land: { grass: '#5b4a44', plains: '#6b554a', forest: '#4a3d3a', ancient: '#3c3231', hills: '#4d3f3b', mountains: '#3a302e', desert: '#7a5a48', tundra: '#574c49', snow: '#8a7f7a' }, sea: ['#f08a2c', '#a5260f', '#ffd27a'] },
    shadow: { name: 'Shadow world', hint: 'A dim, grey echo of the living world', cover: 0.58, glow: '#8a78b8', land: { grass: '#7d7a86', plains: '#8d8a92', forest: '#5f5d70', ancient: '#4b4860', hills: '#76727d', mountains: '#625e6b', desert: '#9a94a0', tundra: '#a09daa', snow: '#c9c6d4' }, sea: ['#5d5a78', '#2f2b48', '#a9a4c8'] },
    blank: { name: 'Uncharted ocean', hint: 'Nothing but sea, apart from the maps you place', cover: 1, glow: '#7db8e8' },
    earth: { name: 'Earth', hint: 'The real world. Real-country maps sit in their true places', cover: 0.7, glow: '#7db8e8' },
  };
  // where the real-country maps sit: [lat, lon of the projection centre, its column and row on the map, miles per cell]
  // (they are drawn in the same equal-area projection the globe uses, so they line up with the real coast)
  const REAL = {
    ireland: [53.4, -8, 180.3, 211.7, 0.697], 'british-isles': [55, -4, 220.7, 302.8, 1.3976], britain: [55, -3, 159.2, 301.2, 1.3754], france: [46.5, 2.5, 261.5, 217.9, 1.5703],
    iberia: [40, -3.5, 221.9, 180.2, 1.5918], italy: [42, 12.5, 233.8, 254.5, 1.4543], germany: [51, 9, 253.8, 246.6, 1.2253], scandinavia: [63, 17, 238.5, 284.3, 2.1568],
    greece: [38.5, 23.5, 228.7, 232.5, 1.0702], europe: [52, 10, 310.5, 245.5, 6.1765], usa: [38, -96, 309, 173.2, 5.8401], australia: [-26, 134, 299.7, 221.1, 4.8684],
    'new-zealand': [-41, 172.5, 203.8, 264.5, 1.7718], japan: [38, 137.5, 286.1, 295.3, 1.8476],
  };

  // ---------- sphere maths (Lambert azimuthal equal-area; unit sphere, y = north pole, lon 0 on +z, east on +x) ----------
  const Geo = {
    vec(lat, lon) { const c = Math.cos(lat * RAD); return [c * Math.sin(lon * RAD), Math.sin(lat * RAD), c * Math.cos(lon * RAD)]; },
    latlon(p) { return [Math.asin(U.clamp(p[1], -1, 1)) / RAD, Math.atan2(p[0], p[2]) / RAD]; },
    dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; },
    // degrees between two points
    dist(la1, lo1, la2, lo2) { return Math.acos(U.clamp(Geo.dot(Geo.vec(la1, lo1), Geo.vec(la2, lo2)), -1, 1)) / RAD; },
    // the projection of one pinned map: toMap(vector) -> [column, row] or null, toVec(column, row) -> vector
    frame(planet, pin, m) {
      const c = Geo.vec(pin.lat, pin.lon), sl = Math.sin(pin.lon * RAD), cl = Math.cos(pin.lon * RAD), sa = Math.sin(pin.lat * RAD), ca = Math.cos(pin.lat * RAD);
      const e0 = [cl, 0, -sl], n0 = [-sa * sl, ca, -sa * cl]; const r = (pin.rot || 0) * RAD, cr = Math.cos(r), sr = Math.sin(r); // rot turns the map clockwise
      const e = [0, 1, 2].map((i) => e0[i] * cr - n0[i] * sr), n = [0, 1, 2].map((i) => n0[i] * cr + e0[i] * sr);
      const ax = pin.ax == null ? m.W / 2 : pin.ax, ay = pin.ay == null ? m.H / 2 : pin.ay; const far = Math.hypot(Math.max(ax, m.W - ax), Math.max(ay, m.H - ay));
      const want = (m.mpc || 5) / (planet.radius || EARTH_R) * (pin.k || 1); const s = Math.min(want, 1.6 / far); // never wrap round the back of the planet
      return { s, capped: s < want, ax, ay, c, reach: 2 * Math.asin(Math.min(1, s * far / 2)) / RAD,
        toMap(p) { const d = Geo.dot(c, p); if (d < -0.75) return null; const k = Math.sqrt(2 / (1 + d)) / s; return [ax + k * Geo.dot(e, p), ay - k * Geo.dot(n, p)]; },
        toVec(x, y) { const X = (x - ax) * s, Y = (ay - y) * s; const q = X * X + Y * Y, ct = 1 - q / 2, f = Math.sqrt(Math.max(0, 1 - q / 4)); return [0, 1, 2].map((i) => ct * c[i] + f * (X * e[i] + Y * n[i])); } };
    },
  };

  // ---------- the atlas ----------
  const newPlanet = (o) => { const kind = KINDS[o && o.kind] ? o.kind : 'living'; return Object.assign({ id: U.uid('planet'), name: 'New Planet', kind, seed: (Math.random() * 1e9) | 0, cover: KINDS[kind].cover, warmth: 0, radius: EARTH_R, theme: 'colour', moons: 1, rings: false, glow: KINDS[kind].glow, lore: '', secrets: '', pins: [], laid: true }, o || {}, { kind }); };
  const num = (v, d, a, b) => { v = +v; return isFinite(v) ? U.clamp(v, a, b) : d; };
  const lonWrap = (v) => Math.round((((v + 180) % 360 + 360) % 360 - 180) * 1e4) / 1e4;
  const cleanPin = (p) => { if (!p || typeof p.map !== 'string') return null; const o = { map: p.map, lat: num(p.lat, 0, -90, 90), lon: lonWrap(num(p.lon, 0, -1e6, 1e6)), rot: lonWrap(num(p.rot, 0, -1e6, 1e6)), k: num(p.k, 1, 0.02, 50) }; if (p.lock) o.lock = true; if (p.fresh === 1 || p.fresh === 2) o.fresh = p.fresh; if (isFinite(p.ax) && isFinite(p.ay) && p.ax != null && p.ay != null) { o.ax = +p.ax; o.ay = +p.ay; } if (typeof p.cut === 'string') o.cut = p.cut.slice(0, 200); return o; };
  const cleanPlanet = (p) => { const hex = (c, d) => (/^#[0-9a-f]{6}$/i.test(c) ? c : d); const q = newPlanet({ kind: p.kind }); q.id = typeof p.id === 'string' ? p.id : q.id; q.laid = !!p.laid; q.name = String(p.name || 'Planet').slice(0, 80); q.seed = num(p.seed, q.seed, 0, 4e9) | 0; q.cover = num(p.cover, q.cover, 0, 1); q.warmth = num(p.warmth, 0, -1, 1); q.radius = num(p.radius, EARTH_R, 100, 100000); q.theme = MA.THEMES[p.theme] ? p.theme : 'colour'; q.moons = Math.round(num(p.moons, 1, 0, 4)); q.rings = !!p.rings; q.glow = hex(p.glow, q.glow); q.lore = String(p.lore || ''); q.secrets = String(p.secrets || ''); q.pins = (Array.isArray(p.pins) ? p.pins : []).map(cleanPin).filter(Boolean); return q; };
  const cleanAtlas = (a) => { const o = { version: 1, planets: (a && Array.isArray(a.planets) ? a.planets : []).filter(Boolean).map(cleanPlanet), off: (a && Array.isArray(a.off) ? a.off : []).filter((x) => typeof x === 'string') };
    const seen = new Set(); for (const p of o.planets) p.pins = p.pins.filter((q) => !seen.has(q.map) && seen.add(q.map)); return o; };

  const Atlas = MA.Atlas = {
    KINDS, REAL, Geo, EARTH_R, newPlanet, cleanPlanet, data: null,
    load() { if (this.data) return this.data; let a = null; const raw = (() => { try { return localStorage.getItem(KEY); } catch (e) { return null; } })();
      try { a = raw ? JSON.parse(raw) : null; } catch (e) { console.warn('planets could not be read', e); try { localStorage.setItem(KEY + ':damaged', raw); } catch (e2) { /* ignore */ } }
      this.data = cleanAtlas(a); if (!this.data.planets.length) this.data.planets.push(newPlanet({ id: 'planet_home', name: 'The Known World', seed: 1374 })); return this.data; },
    save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); return true; } catch (e) { console.error(e); MA.dom.toast('Could not save the planets: ' + e.message, 'error', 6000); return false; } },
    planet(id) { return this.load().planets.find((p) => p.id === id) || null; },
    // { planet, pin } of a map, or null when it is not on any globe
    find(mapId) { for (const p of this.load().planets) { const pin = p.pins.find((q) => q.map === mapId); if (pin) return { planet: p, pin }; } return null; },
    unpin(mapId, off) { const a = this.load(); for (const p of a.planets) p.pins = p.pins.filter((q) => q.map !== mapId); a.off = a.off.filter((x) => x !== mapId); if (off) a.off.push(mapId); },
    pin(planet, mapId, o) { this.unpin(mapId); const pin = cleanPin(Object.assign({ map: mapId, lat: 0, lon: 0, rot: 0, k: 1 }, o)); planet.pins.push(pin); return pin; },
    // a free spot near the maps that are already there. metas: map id -> { W, H, mpc }
    freeSpot(planet, m, metas) {
      const placed = planet.pins.filter((q) => metas[q.map]).map((q) => ({ q, r: Geo.frame(planet, q, metas[q.map]).reach })); const r = Geo.frame(planet, { lat: 0, lon: 0 }, m).reach; if (!placed.length) return { lat: 24, lon: 0 };
      let best = null, bs = Infinity; const N = 1600;
      for (let i = 0; i < N; i++) { const lat = Math.asin(1 - 2 * (i + 0.5) / N) / RAD, lon = lonWrap(i * 137.50776); if (Math.abs(lat) > 58) continue;
        let over = 0, near = 180; for (const o of placed) { const d = Geo.dist(lat, lon, o.q.lat, o.q.lon); over = Math.max(over, (r + o.r) * 0.92 + 2 - d); near = Math.min(near, d); }
        const s = over > 0 ? 1000 + over : near + Math.abs(lat - 24) * 0.35; if (s < bs) { bs = s; best = { lat: Math.round(lat * 10) / 10, lon: Math.round(lon * 10) / 10 }; } }
      return best || { lat: 0, lon: 0 };
    },
    // was this pin put here by the first version's automatic layout, and never touched since?
    autoPinned(q) { if (q.k !== 1 || q.rot || q.lock || q.ax != null || q.cut) return false; if (q.lat === 24 && q.lon === 0) return true; const r1 = (v) => Math.round(v * 10) / 10; for (let i = 0; i < 1600; i++) if (r1(Math.asin(1 - 2 * (i + 0.5) / 1600) / RAD) === q.lat && r1(lonWrap(i * 137.50776)) === q.lon) return true; return false; },
    // give every map that has never been placed a spot: real countries on Earth, everything else on the first planet.
    // Returns how many were placed.
    sync(metas) {
      const a = this.load(); const off = new Set(a.off); let n = 0, old = false; for (const p of a.planets) if (!p.laid) { p.laid = old = true; if (p.kind !== 'earth') for (const q of p.pins) if (this.autoPinned(q)) q.fresh = 2; }
      for (const m of Object.values(metas)) { if (off.has(m.id) || this.find(m.id)) continue; const real = REAL[String(m.preset || '').replace(/^real:/, '')];
        if (real && /^real:/.test(m.preset)) { let e = a.planets.find((p) => p.kind === 'earth'); if (!e) { e = newPlanet({ kind: 'earth', name: 'Earth' }); a.planets.push(e); } this.pin(e, m.id, this.realPin(m, e)); }
        else { const home = a.planets.find((p) => p.kind !== 'earth') || a.planets[0]; this.pin(home, m.id, Object.assign(this.freeSpot(home, m, metas), { fresh: 1 })); } n++; }
      if (n || old) this.save(); return n;
    },
    // the true place of a real-country map, or null
    realPin(m) { const r = /^real:/.test(m.preset || '') && REAL[m.preset.slice(5)]; return r ? { lat: r[0], lon: r[1], ax: r[2], ay: r[3], rot: 0, k: r[4] / (m.mpc || r[4]) } : null; },

    // ---------- the whole atlas in one .dndmap file: every planet with every map ----------
    async exportFile() {
      const S = MA.storage, app = MA.app; if (app.dirty) await app.saveNow(); const list = await S.list(); const parts = [`{"format":"${S.FORMAT}","kind":"atlas","app":"D&D Map Builder","appVersion":${JSON.stringify(window.MA_VERSION || 'dev')},"version":1,"savedAt":${JSON.stringify(new Date().toISOString())},"atlas":${JSON.stringify(this.load())},${MA.Travel && MA.Travel.forFile() ? `"travel":${JSON.stringify(MA.Travel.forFile())},` : ''}"worlds":[`]; let n = 0;
      for (const m of list) { parts.push((n++ ? ',\n' : '\n') + S.serialize(await S.load(m.id))); } parts.push('\n]}');
      S.download(new Blob(parts, { type: 'application/octet-stream' }), 'All_planets_and_maps' + S.EXT); for (const m of list) S.markBackup(m.id); return n;
    },
    isAtlasText(txt) { return /^\s*\{\s*"format"\s*:\s*"[^"]*"\s*,\s*"kind"\s*:\s*"atlas"/.test(txt.slice(0, 200)); },
    // maps already in this browser are never overwritten: the file's version comes in as a copy, unless it is identical
    async importText(txt) {
      const S = MA.storage; const o = JSON.parse(txt); if (!o || !Array.isArray(o.worlds)) throw new Error('This file does not hold any planets.');
      const worlds = o.worlds.map((w) => S.deserialize(w)); const src = cleanAtlas(o.atlas); const a = this.load(); const have = new Map((await S.list()).map((m) => [m.id, m])); const ids = {}; let added = 0, same = 0;
      for (const w of worlds) { const old = w.id; const ex = have.get(old);
        if (ex) { const cur = await S.load(old); const strip = (x) => { const c = JSON.parse(S.serialize(x)).world; delete c.updated; return JSON.stringify(c); }; if (strip(cur) === strip(w)) { ids[old] = old; same++; continue; } w.id = U.uid('world'); w.name += ' (imported)'; }
        ids[old] = w.id; await S.save(w, ''); added++; }
      for (const p of src.planets) { const pins = p.pins.filter((q) => ids[q.map]).map((q) => Object.assign({}, q, { map: ids[q.map] })); let tgt = a.planets.find((x) => x.id === p.id);
        const plain = (x) => JSON.stringify(Object.assign({}, x, { pins: 0 }));
        if (!tgt || (plain(tgt) !== plain(p) && tgt.pins.length)) { const copy = !!tgt; tgt = Object.assign({}, p, { pins: [] }); if (copy) { tgt.id = U.uid('planet'); tgt.name += ' (imported)'; } a.planets.push(tgt); } else if (!tgt.pins.length) Object.assign(tgt, p, { pins: [] });
        for (const q of pins) if (!this.find(q.map)) tgt.pins.push(q); }
      for (const x of src.off) if (ids[x] && !this.find(ids[x]) && !a.off.includes(ids[x])) a.off.push(ids[x]);
      this.save(); if (MA.Travel) MA.Travel.fromFile(o.travel, ids); return { added, same, planets: src.planets.length, first: worlds[0] && worlds[0].id };
    },
  };

  // ---------- the globe screen (loaded on demand) ----------
  const loadScript = (src) => new Promise((res, rej) => { const ex = document.querySelector(`script[data-x="${src}"]`); if (ex && (ex.dataset.ok || (src.includes('three') && window.THREE))) return res(); if (ex) { ex.addEventListener('load', () => res()); ex.addEventListener('error', () => rej(new Error('Could not load ' + src))); return; }
    const s = document.createElement('script'); s.src = src; s.async = false; s.dataset.x = src; s.onload = () => { s.dataset.ok = '1'; res(); }; s.onerror = () => { s.remove(); rej(new Error('Could not load ' + src)); }; document.head.appendChild(s); });
  const Globe = MA.Globe = {
    active: false, loadScript,
    // opt.map: start above this map; opt.planet: show this planet
    async open(opt) {
      const app = MA.app; if (this.active || !app || app.transitioning) return; this.active = true; if (MA.Menu) MA.Menu.close(); app.hoverTip(null);
      const root = this.root = h('div', { id: 'globe' }, h('div', { class: 'gl-busy' }, h('div', { class: 'spinner' }), h('p', {}, 'Setting the globe on its stand…'))); document.body.appendChild(root); requestAnimationFrame(() => root.classList.add('on'));
      try {
        const c = document.createElement('canvas').getContext('webgl2'); if (!c) throw new Error('Your browser or graphics card does not support WebGL 2, which the globe needs. Try the latest Chrome, Edge or Firefox.'); const lose = c.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
        if (app.dirty) await app.saveNow(); if (!window.THREE) await loadScript('js/vendor/three.min.js'); await loadScript('js/globe/surface.js'); await loadScript('js/globe/view.js'); if (!this.active) return;
        this.view = new MA.GlobeView(root); await this.view.start(opt || { map: app.world && app.world.id });
      } catch (e) { console.error(e); if (!this.active) return; if (this.view) { try { this.view.dispose(); } catch (e2) { /* ignore */ } this.view = null; } root.innerHTML = ''; root.appendChild(h('div', { class: 'gl-busy' }, h('p', {}, 'The globe could not be shown: ' + e.message), h('button', { class: 'btn primary', onclick: () => this.close() }, 'Back to the map'))); }
    },
    close() { if (!this.active) return; this.active = false; if (this.view) { try { this.view.dispose(); } catch (e) { console.warn(e); } this.view = null; } const r = this.root; this.root = null; if (r) { r.classList.remove('on'); r.style.pointerEvents = 'none'; setTimeout(() => r.remove(), 280); } const app = MA.app; app.resize(); app.updateTopbar(); app.requestRender(); },
  };

  // ---------- entry points in the rest of the app ----------
  // once the globe has been used in this browser, get the planet ready in a quiet moment so that it opens quickly
  const ahead = () => { let used = false; try { used = !!localStorage.getItem(KEY); } catch (e) { /* no storage */ } if (!used) return; const quiet = window.requestIdleCallback || ((f) => setTimeout(f, 200));
    const step = (f) => new Promise((r) => quiet(() => { if (Globe.active) return r(); Promise.resolve().then(f).catch((e) => console.warn('globe', e)).then(r); }));
    setTimeout(async () => { await step(() => loadScript('js/globe/surface.js')); await step(() => { const app = MA.app, at = app && app.world && Atlas.find(app.world.id); return MA.GlobeSurface.prepare((at && at.planet) || Atlas.load().planets[0]); }); await step(() => window.THREE || loadScript('js/vendor/three.min.js')); await step(() => loadScript('js/globe/view.js')); }, 2500); };
  const install = () => {
    ahead();
    const app = MA.app, UI = MA.ui; const b = $('#btn-globe'); if (b) b.onclick = () => Globe.open();
    // the planet comes first in the breadcrumb
    const crumbs = UI.updateBreadcrumb; UI.updateBreadcrumb = () => { crumbs(); const bc = $('#crumbs'); if (!bc || !app.world) return; const f = Atlas.find(app.world.id); const p = f ? f.planet : null; const label = p ? p.name : 'Globe';
      const c = h('button', { class: 'crumb crumb-planet', title: p ? 'See this map on its planet, ' + p.name : 'Open the globe', onclick: () => Globe.open(), html: MA.icon.svg('world') + '<span>' + U.esc(label) + '</span>' }); const at = bc.querySelector('.crumb'); bc.insertBefore(c, at); bc.insertBefore(h('span', { class: 'sep' }, '›'), at); };
    // "Load" also takes a whole-atlas file
    const imp = app.importProject; app.importProject = async function (file) {
      const f = file || await MA.storage.pickFile(MA.storage.ACCEPT); if (!f) return; let txt = ''; try { txt = await f.text(); } catch (e) { return imp.call(this, f); } if (!Atlas.isAtlasText(txt)) return imp.call(this, f);
      try { if (this.dirty) await this.saveNow(); const r = await Atlas.importText(txt); UI.updateBreadcrumb(); MA.dom.toast(`Loaded ${r.planets} planet${r.planets === 1 ? '' : 's'} and ${r.added} map${r.added === 1 ? '' : 's'}` + (r.same ? ` (${r.same} already here)` : '') + '.', 'info', 4500); if (Globe.active && Globe.view) await Globe.view.reload(); else await Globe.open(); }
      catch (e) { console.error(e); MA.dom.modal({ title: 'Import failed', body: `<p>${U.esc(e.message)}</p>` }); } };
    // while the globe is open, keys belong to it (unless a dialog is on top)
    window.addEventListener('keydown', (e) => { if (!Globe.active || $('.modal-back') || $('.ctx-menu') || $('.pal-back') || (MA.wizard && MA.wizard.el)) return; e.stopPropagation(); if (Globe.view) Globe.view.key(e); else if (e.key === 'Escape') Globe.close(); }, true);
  };
  window.addEventListener('DOMContentLoaded', install);
})(window.MA);
