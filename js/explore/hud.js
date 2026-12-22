/* D&D Map Builder - 3D Explore: interface (hero select, HUD, compass, minimap, world map, menus, info panels, input) */
'use strict';
(function (MA) {
  const X = MA.X; const U = MA.util;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const icon = (n) => (MA.icon && MA.icon.svg ? MA.icon.svg(n) : '');

  class HUD {
    constructor(E, root) {
      this.E = E; this.root = root; const G = E.G; this.discKey = 'ma:explore:disc:' + E.world.id; try { this.disc = new Set(JSON.parse(localStorage.getItem(this.discKey) || '[]')); } catch (e) { this.disc = new Set(); }
      root.insertAdjacentHTML('beforeend', `
        <div class="x-hud">
          <div class="x-compass"><div class="x-compass-strip"></div><div class="x-compass-mark"></div></div>
          <div class="x-clock"></div>
          <div class="x-loc"><div class="x-loc-kind"></div><div class="x-loc-name"></div><div class="x-loc-rule"></div></div>
          <div class="x-prompt hidden"><kbd>E</kbd><span></span><em class="x-prompt-alt hidden"><kbd>R</kbd>Details</em></div>
          <svg class="x-stam" viewBox="0 0 40 40"><circle cx="20" cy="20" r="16" class="bg"/><circle cx="20" cy="20" r="16" class="fg"/></svg>
          <div class="x-mini"><canvas width="220" height="220"></canvas><div class="x-mini-n">N</div></div>
          <div class="x-keys"><b>WASD</b> move · <b>Shift</b> sprint · <b>Space</b> jump / glide · <b>E</b> interact / knock · <b>R</b> details · <b>Click</b> attack · <b>Q</b> roll · <b>M</b> map · <b>V</b> view · <b>Esc</b> menu</div>
          <div class="x-fps hidden"></div>
          <div class="x-under"></div>
          <div class="x-click">Click to look around</div>
        </div>
        <div class="x-toasts"></div>
        <div class="x-panel hidden"></div>
        <div class="x-map hidden"><div class="x-map-inner"><canvas></canvas><div class="x-map-side"></div></div></div>
        <div class="x-menu hidden"></div>`);
      const q = (s) => root.querySelector(s); this.$ = q;
      this.compass = q('.x-compass-strip'); this.clock = q('.x-clock'); this.loc = q('.x-loc'); this.prompt = q('.x-prompt'); this.stam = q('.x-stam'); this.mini = q('.x-mini canvas'); this.mctx = this.mini.getContext('2d'); this.fpsEl = q('.x-fps'); this.toasts = q('.x-toasts'); this.panel = q('.x-panel'); this.mapEl = q('.x-map'); this.menu = q('.x-menu'); this.underEl = q('.x-under'); this.clickEl = q('.x-click');
      this.fpsEl.classList.toggle('hidden', !E.settings.showFps);
      this.buildCompass(); this.mapImage = this.makeMapImage(); this.bindInput();
      this.lastPlace = null; this.lastRegion = null; this.locT = 0; this.near = null;
      this.labels = (E.world.labels || []).map((l) => ({ ...l, x: l.x * G.CELL, z: l.y * G.CELL }));
    }
    // ---------- input ----------
    bindInput() {
      const E = this.E; E.pressed = {};
      E.on(window, 'keydown', (e) => {
        const inField = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA');
        if (e.code === 'Escape') {
          e.preventDefault(); if (inField && e.target.blur) e.target.blur();
          // the same Esc that released the mouse already opened the menu: don't close it again straight away
          if (this.menuOpen && performance.now() - (this.menuOpenedAt || 0) < 400) return;
          if (this.heroOpen) return;
          if (!this.mapEl.classList.contains('hidden')) this.toggleMap(false); else if (!this.panel.classList.contains('hidden')) this.closePanel(); else this.toggleMenu(undefined, true); return;
        }
        if (inField) return;
        if (e.code === 'Tab') e.preventDefault();
        if (this.menuOpen) return;
        if (!E.keys[e.code]) E.pressed[e.code] = true; E.keys[e.code] = true;
        if (e.code === 'KeyM') { this.toggleMap(); } if (e.code === 'KeyE') { if (!this.panel.classList.contains('hidden')) this.closePanel(); else this.interact(); } if (e.code === 'KeyF') E.pressed.attack = true; if (e.code === 'KeyR' && this.near && this.near.kind === 'building' && !E.cave) { if (!this.panel.classList.contains('hidden')) this.closePanel(); else this.showBuilding(this.near); } if (e.code === 'KeyN') { E.tod = (E.tod + 3) % 24; this.toast('The hours pass…'); }
        if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); E.audio && E.audio.resume();
      });
      E.on(window, 'keyup', (e) => { E.keys[e.code] = false; });
      E.on(window, 'blur', () => { E.keys = {}; });
      E.on(E.canvas, 'mousedown', (e) => { E.audio && E.audio.resume(); if (document.pointerLockElement !== E.canvas) { E.canvas.requestPointerLock && E.canvas.requestPointerLock(); this.wantLock = true; return; } if (e.button === 0) E.pressed.attack = true; });
      E.on(document, 'mousemove', (e) => { if (document.pointerLockElement === E.canvas) { E.mouse.dx += e.movementX || 0; E.mouse.dy += e.movementY || 0; } });
      E.on(E.canvas, 'wheel', (e) => { E.mouse.wheel += e.deltaY; e.preventDefault(); }, { passive: false });
      E.on(document, 'pointerlockchange', () => { const locked = document.pointerLockElement === E.canvas; this.clickEl.classList.toggle('hidden', locked); if (!locked && this.wasLocked && !this.menuOpen && performance.now() - (this.menuClosedAt || 0) > 600 && this.mapEl.classList.contains('hidden') && this.panel.classList.contains('hidden') && !E.cave_transition) this.toggleMenu(true); this.wasLocked = locked; });
      E.on(E.canvas, 'contextmenu', (e) => e.preventDefault());
    }
    blocking() { return this.menuOpen || !this.mapEl.classList.contains('hidden'); }
    unlock() { if (document.pointerLockElement) document.exitPointerLock(); }
    // ---------- compass ----------
    buildCompass() { const s = this.compass; const marks = []; for (let d = -360; d <= 720; d += 15) { const n = ((d % 360) + 360) % 360; const lab = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[n]; marks.push(`<span class="${lab ? (lab.length === 1 ? 'c-main' : 'c-mid') : 'c-tick'}" style="left:${(d + 360) * 4}px">${lab || '·'}</span>`); } s.innerHTML = marks.join(''); this.pins = el('div', 'x-compass-pins'); s.parentNode.appendChild(this.pins); }
    // heading: 0 = north (-z), clockwise
    heading() { const y = this.E.player.camYaw; return ((Math.atan2(Math.sin(y), -Math.cos(y)) * 180 / Math.PI) + 360) % 360; }
    updateCompass() {
      const h = this.heading(); this.compass.style.transform = `translateX(${-(h + 360) * 4 + 210}px)`;
      const E = this.E, p = E.player.pos; if (E.cave) { this.pins.innerHTML = ''; return; } const pins = [];
      for (const T0 of E.G.towns) { const d = Math.hypot(T0.cx - p.x, T0.cz - p.z); if (d > 2500 || d < 40) continue; const b = ((Math.atan2(T0.cx - p.x, -(T0.cz - p.z)) * 180 / Math.PI) + 360) % 360; let rel = b - h; while (rel > 180) rel -= 360; while (rel < -180) rel += 360; if (Math.abs(rel) > 52) continue; pins.push(`<span style="left:${210 + rel * 4}px" title="${esc(T0.stl.name)}" class="${this.disc.has(T0.stl.id) ? 'known' : ''}">${icon((MA.SETTLEMENTS[T0.stl.type] || {}).icon || 'castle')}</span>`); }
      if (this.waypoint) { const w = this.waypoint; const b = ((Math.atan2(w.x - p.x, -(w.z - p.z)) * 180 / Math.PI) + 360) % 360; let rel = b - h; while (rel > 180) rel -= 360; while (rel < -180) rel += 360; if (Math.abs(rel) <= 52) pins.push(`<span class="wp" style="left:${210 + rel * 4}px">◆</span>`); if (Math.hypot(w.x - p.x, w.z - p.z) < 25) { this.waypoint = null; this.toast('You reached your waypoint.'); } }
      this.pins.innerHTML = pins.join('');
    }
    // ---------- minimap & world map ----------
    makeMapImage() {
      const E = this.E, G = E.G; const ed = MA.app && MA.app.worldEd; const src = ed && ed.renderer && (ed.renderer.finish().sheet || ed.renderer.base); const W = 1024, H = Math.round(1024 * G.world.H / G.world.W); const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
      if (src && ed.world === E.world) x.drawImage(src, 0, 0, W, H);
      else { const img = x.createImageData(W, H); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = G.sampleIndex(i / W * G.sizeX, j / H * G.sizeZ); const h = G.h[k], o = (j * W + i) * 4; if (h < 0.05 || G.wl[k] > h) { img.data[o] = 60; img.data[o + 1] = 110; img.data[o + 2] = 140; } else { const v = Math.min(255, 140 + h * 0.4); img.data[o] = v; img.data[o + 1] = v * 0.95; img.data[o + 2] = v * 0.7; } img.data[o + 3] = 255; } x.putImageData(img, 0, 0); }
      return c;
    }
    drawMini() {
      const E = this.E, G = E.G, p = E.player.pos, c = this.mctx; const S = 220; c.save(); c.clearRect(0, 0, S, S); c.beginPath(); c.arc(S / 2, S / 2, S / 2 - 2, 0, 6.283); c.clip();
      if (E.cave && E.cave.drawMini) { E.cave.drawMini(c, S, p); c.restore(); c.save(); c.translate(S / 2, S / 2); c.rotate(-E.player.yaw + Math.PI); this.arrow(c); c.restore(); return; }
      if (E.cave) { c.fillStyle = '#100c09'; c.fillRect(0, 0, S, S); const cv = E.cave; const sc = S / 70; c.translate(S / 2, S / 2); c.scale(sc, sc); c.translate(-p.x, -p.z); c.fillStyle = '#5a4a3a'; for (let j = 0; j < cv.N; j++) for (let i = 0; i < cv.N; i++) if (!cv.grid[j * cv.N + i]) c.fillRect(i * cv.S, j * cv.S, cv.S + 0.1, cv.S + 0.1); c.restore(); c.save(); c.translate(S / 2, S / 2); c.rotate(-E.player.yaw + Math.PI); this.arrow(c); c.restore(); return; }
      const span = 900; const img = this.mapImage; const kx = img.width / G.sizeX, kz = img.height / G.sizeZ; const sc = S / span;
      c.fillStyle = '#3c5a63'; c.fillRect(0, 0, S, S); c.translate(S / 2, S / 2); c.scale(sc, sc); c.translate(-p.x, -p.z); c.imageSmoothingEnabled = true; c.drawImage(img, 0, 0, img.width, img.height, 0, 0, G.sizeX, G.sizeZ);
      c.fillStyle = 'rgba(255,240,200,0.9)'; c.strokeStyle = '#2a1d10'; c.lineWidth = 3 / sc; c.font = `${12 / sc}px Cinzel, serif`; c.textAlign = 'center';
      for (const T0 of G.towns) { if (Math.abs(T0.cx - p.x) > span || Math.abs(T0.cz - p.z) > span) continue; c.beginPath(); c.arc(T0.cx, T0.cz, 6 / sc, 0, 6.283); c.fill(); c.stroke(); c.strokeText(T0.stl.name, T0.cx, T0.cz - 10 / sc); c.fillText(T0.stl.name, T0.cx, T0.cz - 10 / sc); }
      for (const cv of G.caves) { if (Math.abs(cv.x - p.x) > span || Math.abs(cv.z - p.z) > span) continue; c.fillStyle = '#2a1d10'; c.beginPath(); c.arc(cv.x, cv.z, 4 / sc, 0, 6.283); c.fill(); }
      if (this.waypoint) { c.fillStyle = '#e8c040'; c.beginPath(); c.arc(this.waypoint.x, this.waypoint.z, 7 / sc, 0, 6.283); c.fill(); }
      c.restore(); c.save(); c.translate(S / 2, S / 2); c.rotate(-E.player.yaw + Math.PI); this.arrow(c); c.restore();
      c.save(); c.translate(S / 2, S / 2); const h = this.heading() * Math.PI / 180; c.rotate(-h); c.strokeStyle = 'rgba(255,240,200,0.5)'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.sin(-0.5) * 60, -Math.cos(0.5) * 60); c.moveTo(0, 0); c.lineTo(Math.sin(0.5) * 60, -Math.cos(0.5) * 60); c.stroke(); c.restore();
    }
    arrow(c) { c.fillStyle = '#f4d36b'; c.strokeStyle = '#2a1d10'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, -10); c.lineTo(7, 8); c.lineTo(0, 4); c.lineTo(-7, 8); c.closePath(); c.fill(); c.stroke(); }
    toggleMap(show) {
      const E = this.E; const on = show === undefined ? this.mapEl.classList.contains('hidden') : show; if (E.cave && on) { this.toast(E.cave.mapMsg || 'No map works down here. Find the way out!'); return; }
      this.mapEl.classList.toggle('hidden', !on); if (on) { this.unlock(); this.drawMap(); } else if (!this.menuOpen) this.relock();
    }
    relock() { const c = this.E.canvas; if (document.pointerLockElement !== c && c.requestPointerLock) { try { const r = c.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* needs a click */ } } }
    drawMap() {
      const E = this.E, G = E.G; const cv = this.mapEl.querySelector('canvas'); const side = this.mapEl.querySelector('.x-map-side'); const img = this.mapImage; const maxW = Math.min(window.innerWidth * 0.68, 1100), maxH = window.innerHeight * 0.82; const s = Math.min(maxW / img.width, maxH / img.height); cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s); const c = cv.getContext('2d'); c.drawImage(img, 0, 0, cv.width, cv.height);
      const k = cv.width / G.sizeX; const p = E.player.pos;
      c.font = '13px Cinzel, serif'; c.textAlign = 'center';
      for (const T0 of G.towns) { const known = this.disc.has(T0.stl.id); c.fillStyle = known ? '#f4d36b' : 'rgba(255,255,255,0.55)'; c.strokeStyle = '#2a1d10'; c.lineWidth = 2; c.beginPath(); c.arc(T0.cx * k, T0.cz * k, known ? 6 : 4, 0, 6.283); c.fill(); c.stroke(); }
      for (const cv2 of G.caves) { c.fillStyle = '#1a120c'; c.beginPath(); c.arc(cv2.x * k, cv2.z * k, 3.5, 0, 6.283); c.fill(); }
      if (this.waypoint) { c.fillStyle = '#e8c040'; c.font = '18px serif'; c.fillText('◆', this.waypoint.x * k, this.waypoint.z * k + 6); }
      c.save(); c.translate(p.x * k, p.z * k); c.rotate(-E.player.yaw + Math.PI); c.scale(1.3, 1.3); this.arrow(c); c.restore();
      const towns = G.towns.slice().sort((a, b) => Math.hypot(a.cx - p.x, a.cz - p.z) - Math.hypot(b.cx - p.x, b.cz - p.z));
      side.innerHTML = `<h3>${esc(E.world.name)}</h3><p class="x-sub">Click a known place to fast travel. Click anywhere else on the map to set a waypoint.</p><div class="x-places">${towns.map((T0) => { const known = this.disc.has(T0.stl.id) || E.dm; const d = Math.hypot(T0.cx - p.x, T0.cz - p.z); return `<button data-id="${T0.stl.id}" ${known ? '' : 'disabled'} class="${this.disc.has(T0.stl.id) ? 'known' : ''}">${icon((MA.SETTLEMENTS[T0.stl.type] || {}).icon || 'castle')}<span>${esc(T0.stl.name)}<small>${esc((MA.SETTLEMENTS[T0.stl.type] || {}).name || '')} · ${(d / 1000).toFixed(1)} km</small></span></button>`; }).join('')}</div><p class="x-sub">${E.dm ? 'DM view: every place can be reached.' : 'Discover places by walking to them.'}</p>${this.waypoint ? `<div class="x-wp"><b>◆ Your marker</b> · ${(Math.hypot(this.waypoint.x - p.x, this.waypoint.z - p.z) / 1000).toFixed(1)} km<div><button class="x-btn gold" data-wp="go">Travel to marker</button><button class="x-btn" data-wp="clear">Clear</button></div></div>` : ''}<button class="x-btn" data-close>Close map (M)</button>`;
      side.querySelectorAll('[data-id]').forEach((b) => b.addEventListener('click', () => { const T0 = G.towns.find((t) => t.stl.id === b.dataset.id); if (T0) this.fastTravel(T0); }));
      side.querySelector('[data-close]').addEventListener('click', () => this.toggleMap(false));
      side.querySelectorAll('[data-wp]').forEach((b) => b.addEventListener('click', () => { if (b.dataset.wp === 'clear') { this.waypoint = null; this.drawMap(); return; } this.travelTo(this.waypoint.x, this.waypoint.z, 'Your marker'); }));
      cv.onclick = (e) => { const r = cv.getBoundingClientRect(); const x = (e.clientX - r.left) / k, z = (e.clientY - r.top) / k; const hit = G.towns.find((T0) => Math.hypot(T0.cx - x, T0.cz - z) < 14 / k); if (hit && (this.disc.has(hit.stl.id) || E.dm)) { this.fastTravel(hit); return; } this.waypoint = { x, z }; this.drawMap(); this.toast('Waypoint set. Follow the ◆ on your compass.'); };
    }
    // fast travel to any point: lands on the nearest dry, walkable ground
    async travelTo(x, z, name) {
      const E = this.E, G = E.G; const dry = (px, pz) => px > 4 && pz > 4 && px < G.sizeX - 4 && pz < G.sizeZ - 4 && G.waterAt(px, pz) < G.heightAt(px, pz) - 0.05 && (!G.canalAt || !G.canalAt(px, pz, 0.5));
      let best = dry(x, z) ? [x, z] : null; for (let r = 6; r <= 600 && !best; r += 6) for (let a = 0; a < 24; a++) { const px = x + Math.cos(a / 24 * 6.283) * r, pz = z + Math.sin(a / 24 * 6.283) * r; if (dry(px, pz)) { best = [px, pz]; break; } }
      if (!best) { this.toast('There is no dry land near that marker.'); return; }
      this.toggleMap(false); await this.fade(true); E.player.teleport(best[0], best[1], E.player.yaw); E.terrain.update(E.camera.position, true); E.veg.update(E.player.pos, true); await new Promise((r) => setTimeout(r, 150)); await this.fade(false); if (name) this.reveal(name, 'Fast travel');
    }
    async fastTravel(T0) { const E = this.E; const sp = E.G.spawnFor(T0.stl) || { x: T0.cx, z: T0.cz, yaw: 0 }; this.toggleMap(false); await this.fade(true); E.player.teleport(sp.x, sp.z, sp.yaw); E.terrain.update(E.camera.position, true); E.veg.update(E.player.pos, true); await new Promise((r) => setTimeout(r, 150)); await this.fade(false); this.reveal(T0.stl.name, (MA.SETTLEMENTS[T0.stl.type] || {}).name || 'Settlement'); }
    fade(on) { let f = this.root.querySelector('.x-fade'); if (!f) { f = el('div', 'x-fade'); this.root.appendChild(f); } return new Promise((r) => { requestAnimationFrame(() => f.classList.toggle('on', on)); setTimeout(r, 420); }); }
    // ---------- notifications ----------
    toast(msg, ms = 3500) { const t = el('div', 'x-toast', esc(msg)); this.toasts.appendChild(t); setTimeout(() => t.classList.add('out'), ms); setTimeout(() => t.remove(), ms + 600); while (this.toasts.children.length > 4) this.toasts.firstChild.remove(); }
    reveal(name, kind) { this.loc.querySelector('.x-loc-name').textContent = name; this.loc.querySelector('.x-loc-kind').textContent = kind || ''; this.loc.classList.remove('show'); void this.loc.offsetWidth; this.loc.classList.add('show'); this.locT = 5; }
    hint(k) { this._hints = this._hints || {}; if (this._hints[k]) return; this._hints[k] = 1; if (k === 'glide') this.toast('Gliding! Press Space again to fold your glider.'); if (k === 'swim') this.toast('Swimming. Hold Ctrl (or C) to dive under, Space to come up.'); if (k === 'dive') this.toast('Diving! Watch your breath on the stamina wheel.'); }
    // ---------- discovery ----------
    checkPlaces() {
      const E = this.E, G = E.G, p = E.player.pos; if (E.cave) return; let inTown = null;
      for (const T0 of G.towns) { const dx = p.x - T0.cx, dz = p.z - T0.cz; const lx = dx * Math.cos(T0.rot) + dz * Math.sin(T0.rot), lz = -dx * Math.sin(T0.rot) + dz * Math.cos(T0.rot); if (Math.hypot(lx / T0.rx, lz / T0.rz) < 1.05) { inTown = T0; break; } }
      if (inTown && inTown !== this.lastPlace) { const first = !this.disc.has(inTown.stl.id); this.disc.add(inTown.stl.id); this.saveDisc(); this.reveal(inTown.stl.name, (first ? 'Discovered · ' : '') + ((MA.SETTLEMENTS[inTown.stl.type] || {}).name || 'Settlement')); if (first) E.audio && E.audio.chime(); }
      this.lastPlace = inTown;
      if (!inTown) { // regions, seas and named features
        let best = null; for (const l of this.labels) { const d = Math.hypot(l.x - p.x, l.z - p.z); const R = (l.style === 'region' ? 26 : l.style === 'water' ? 18 : 7) * G.CELL; if (d < R && (!best || d / R < best.d)) best = { l, d: d / R }; }
        const name = best ? best.l.text : null; if (name && name !== this.lastRegion && this.locT <= 0) { const st = best.l.style; const sw = st === 'water' && !E.player.swimming && G.waterAt(p.x, p.z) < G.heightAt(p.x, p.z); if (!sw) { this.reveal(st === 'region' ? name : name, st === 'region' ? 'Realm' : st === 'water' ? 'Waters' : 'Wilds'); this.lastRegion = name; } } else if (!name) this.lastRegion = null;
      }
      for (const lm of G.landmarks) { if (this.disc.has(lm.marker.id) || (lm.hidden && !E.dm)) continue; if (Math.hypot(lm.x - p.x, lm.z - p.z) < 30) { this.disc.add(lm.marker.id); this.saveDisc(); this.reveal(lm.name, 'Discovered · ' + ((MA.MARKERS[lm.type] || {}).name || 'Landmark')); E.audio && E.audio.chime(); } }
      for (const cv of G.caves) { const id = 'cave:' + Math.round(cv.x) + ',' + Math.round(cv.z); if (this.disc.has(id)) continue; if (Math.hypot(cv.x - p.x, cv.z - p.z) < 35) { this.disc.add(id); this.saveDisc(); this.reveal(cv.name, 'Discovered · Cave'); E.audio && E.audio.chime(); } }
    }
    saveDisc() { try { localStorage.setItem(this.discKey, JSON.stringify([...this.disc])); } catch (e) { /* ignore */ } }
    // ---------- interaction ----------
    nearest() {
      const E = this.E, p = E.player.pos; const list = E.cave ? E.cave.infos : E.towns.infos; let best = null;
      for (const it of list) { const d = Math.hypot(it.x - p.x, it.z - p.z); if (d > it.r + 1.5) continue; if (!E.cave && Math.abs((it.y || p.y) - p.y) > 12) continue; if (!best || d - it.r < best.d) best = { it, d: d - it.r }; }
      return best && best.it;
    }
    promptText(it) { if (!it) return null; switch (it.kind) { case 'building': return X.canEnter && X.canEnter(it.obj) ? X.doorPrompt(this.E, it) : 'Visit ' + (it.obj.name || it.typeName); case 'npc': return 'Talk to ' + it.name; case 'item': return 'Look at ' + it.name; case 'stairs': return (it.dir > 0 ? 'Go up to ' : 'Go down to ') + it.name; case 'furn': return it.type === 'chest' ? 'Search the chest' : it.type === 'bookshelf' ? 'Browse the books' : 'Sleep until morning'; case 'poi': return 'Read: ' + it.name; case 'cave': return 'Enter ' + it.name; case 'chest': return E_open(this.E) ? 'Search the chest' : 'Open the chest'; case 'exit': return it.name || 'Leave the cave'; case 'landmark': return it.lm.type === 'treasure' ? (it.lm.opened ? 'Empty chest' : 'Open the chest') : it.lm.type === 'dungeon' ? 'Examine ' + it.name : it.lm.type === 'portal' ? 'Step through the portal' : 'Examine ' + it.name; } return it.name; }
    interact() {
      const E = this.E; const it = this.near; if (!it || this.menuOpen) return; E.player.shot('Interact');
      if (it.kind === 'building') { if (X.canEnter && X.canEnter(it.obj)) X.knock(E, it); else this.showBuilding(it); }
      else if (it.kind === 'npc') X.talkTo(E, it);
      else if (it.kind === 'item') this.showNote(it.name, 'Item · ' + E.cave.info.name, (it.o.description || 'Nothing remarkable about it.') + (it.o.value ? '\n\nValue: ' + it.o.value : '') + (it.o.notes && E.dm ? '\n\nDM notes: ' + it.o.notes : ''), it.o.hidden);
      else if (it.kind === 'stairs') E.cave.changeFloor(it);
      else if (it.kind === 'furn') X.useFurniture(E, it);
      else if (it.kind === 'poi') this.showNote(it.name, (MA.POIS[it.obj.type] || {}).name || 'Point of interest', it.obj.notes || 'Nothing more is written here.', it.obj.hidden);
      else if (it.kind === 'cave') X.enterCave(E, it.cave);
      else if (it.kind === 'exit') X.exitCave(E);
      else if (it.kind === 'chest') { const loot = E.cave.loot(); if (loot) { E.player.shot('PickUp'); E.audio && E.audio.chime(); E.fx.burst(it.x, it.y + 1, it.z, '#ffd76a', 50, 5); this.showNote('Treasure!', E.cave.info.name, 'You found ' + loot[0] + ' and ' + loot[1] + '.'); } else this.toast('The chest is empty. You already took everything.'); }
      else if (it.kind === 'landmark') {
        const lm = it.lm; if (lm.type === 'treasure') { if (lm.opened) { this.toast('Empty. Someone (you) got here first.'); return; } lm.opened = true; E.player.shot('PickUp'); E.audio && E.audio.chime(); E.fx.burst(lm.x, lm.y + 1, lm.z, '#ffd76a', 60, 6); this.showNote(lm.name, 'Treasure', (lm.notes ? lm.notes + '\n\n' : '') + 'Inside you find a pouch of ' + (20 + Math.floor(Math.random() * 200)) + ' gold pieces.'); return; }
        if (lm.type === 'portal') { const others = E.towns.portals.filter((pt) => Math.hypot(pt.x - lm.x, pt.z - lm.z) > 50); const dest = others.length ? others[Math.floor(Math.random() * others.length)] : null; const T0 = !dest && E.G.towns.length ? E.G.towns[Math.floor(Math.random() * E.G.towns.length)] : null; this.fade(true).then(() => { if (dest) E.player.teleport(dest.x + 6, dest.z + 6); else if (T0) { const sp = E.G.spawnFor(T0.stl); E.player.teleport(sp.x, sp.z, sp.yaw); } E.terrain.update(E.camera.position, true); E.veg.update(E.player.pos, true); setTimeout(() => this.fade(false), 200); this.toast('The world twists around you…'); }); return; }
        this.showNote(lm.name, (MA.MARKERS[lm.type] || {}).name || 'Landmark', lm.notes || 'A place of note in this land.', lm.hidden);
      }
    }
    showBuilding(it) {
      const o = it.obj, E = this.E; const def = MA.BUILDINGS[o.type] || {}; const rows = [['Owner / resident', o.owner], ['Important NPCs', o.npcs], ['Items & services', o.services], ['Quests & rumours', o.quests], ['Notes', o.notes]];
      this.openPanel(`<div class="x-p-kind">${icon(def.icon || 'house')}<span>${esc(def.name || 'Building')} · ${esc(it.T0.stl.name)}</span></div><h2>${esc(o.name || def.name || 'Building')}</h2>${o.description ? `<p class="x-p-desc">${esc(o.description)}</p>` : ''}${rows.filter((r) => r[1]).map((r) => `<div class="x-p-row"><b>${esc(r[0])}</b><span>${esc(r[1])}</span></div>`).join('')}${o.hidden && E.dm ? '<p class="x-p-dm">Hidden from players (DM only)</p>' : ''}${!o.description && !o.owner && !o.npcs ? '<p class="x-p-desc">Nobody has written anything about this place yet. Add details in the Town Editor and they will appear here.</p>' : ''}`);
    }
    showNote(title, kind, text, hidden) { this.openPanel(`<div class="x-p-kind"><span>${esc(kind)}</span></div><h2>${esc(title)}</h2><p class="x-p-desc">${esc(text).replace(/\n/g, '<br>')}</p>${hidden && this.E.dm ? '<p class="x-p-dm">Hidden from players (DM only)</p>' : ''}`); }
    openPanel(html) { this.panel.innerHTML = `<button class="x-p-close" title="Close (Esc)">×</button>${html}<div class="x-p-foot">Press <kbd>E</kbd> or <kbd>Esc</kbd> to close</div>`; this.panel.classList.remove('hidden'); this.panel.querySelector('.x-p-close').onclick = () => this.closePanel(); this.panelAt = this.E.player.pos.clone(); }
    closePanel() { this.panel.classList.add('hidden'); }
    // ---------- menu ----------
    toggleMenu(show, byKey) {
      const E = this.E; const on = show === undefined ? !this.menuOpen : show; this.menuOpen = on; this.menu.classList.toggle('hidden', !on); E.paused = on;
      // closing with Esc: the browser would treat that same key as 'release the mouse' and bounce us back into the menu, so wait for a click instead
      if (!on) { this.menuClosedAt = performance.now(); if (!byKey) this.relock(); return; } this.menuOpenedAt = performance.now(); this.unlock(); E.keys = {};
      const s = E.settings; const hh = Math.floor(E.tod), mm = Math.floor((E.tod % 1) * 60);
      this.menu.innerHTML = `<div class="x-menu-card"><h2>${icon('compass')} Paused</h2><p class="x-sub">${esc(E.world.name)} · ${esc(E.player.hero.name)}${this.heroName ? ' ' + esc(this.heroName) : ''}</p>
        <div class="x-menu-btns"><button class="x-btn gold" data-a="resume">Resume</button><button class="x-btn" data-a="map">World map</button><button class="x-btn" data-a="hero">Change hero</button><button class="x-btn" data-a="exit">Return to Map Builder</button></div>
        <div class="x-build-here"><h3>Build here</h3><p class="x-sub">Found a new settlement where you are standing, then carry on in the editor.</p><div><select data-build>${Object.entries(MA.SETTLEMENTS || {}).map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join('')}</select><button class="x-btn gold" data-a="build">Build here</button></div></div>
        <div class="x-set"><h3>Settings</h3>
          <label>Graphics<select data-s="quality">${Object.entries(X.QUALITY).map(([k, v]) => `<option value="${k}" ${k === s.quality ? 'selected' : ''}>${v.name}</option>`).join('')}</select></label>
          <label>Building style<select data-s="buildPack"><option value="classic" ${s.buildPack !== 'village' ? 'selected' : ''}>Classic (KayKit + handmade)</option><option value="village" ${s.buildPack === 'village' ? 'selected' : ''}>Medieval Village (Quaternius)</option></select></label>
          <label>Cave style<select data-s="caveStyle"><option value="dungeon" ${s.caveStyle !== 'classic' ? 'selected' : ''}>KayKit Dungeon (props, torches, camps)</option><option value="classic" ${s.caveStyle === 'classic' ? 'selected' : ''}>Classic (bare rock)</option></select></label>
          <button class="x-btn x-apply-pack hidden" data-a="reload">Rebuild the world with this style</button>
          <label><input type="checkbox" data-s="autoQuality" ${s.autoQuality ? 'checked' : ''}> Lower graphics automatically if it gets slow</label>
          <label>Time of day <span>${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}</span><input type="range" min="0" max="23.9" step="0.1" value="${E.tod}" data-s="tod"></label>
          <label>Day length <span>${s.dayLength} min</span><input type="range" min="4" max="120" step="2" value="${s.dayLength}" data-s="dayLength"></label>
          <label>Move speed <span>${(s.moveSpeed || 1).toFixed(2).replace(/0$/, '')}×</span><input type="range" min="0.5" max="4" step="0.25" value="${s.moveSpeed || 1}" data-s="moveSpeed"></label>
          <label><input type="checkbox" data-s="noclip" ${E.player && E.player.noclip ? 'checked' : ''}> Fly mode / no-clip (G)</label>
          <label>Mouse sensitivity<input type="range" min="0.3" max="3" step="0.1" value="${s.sens}" data-s="sens"></label>
          <label>Field of view <span>${s.fov}°</span><input type="range" min="45" max="90" step="1" value="${s.fov}" data-s="fov"></label>
          <label>Volume<input type="range" min="0" max="1" step="0.05" value="${s.volume}" data-s="volume"></label>
          <label><input type="checkbox" data-s="invertY" ${s.invertY ? 'checked' : ''}> Invert mouse Y</label>
          <label><input type="checkbox" data-s="showFps" ${s.showFps ? 'checked' : ''}> Show frame rate</label>
        </div>
        <div class="x-controls"><h3>Controls</h3><div><b>W A S D</b> move</div><div><b>Shift</b> sprint (uses stamina)</div><div><b>Ctrl</b> walk</div><div><b>Space</b> jump · in the air: open glider</div><div><b>Mouse</b> look · <b>Wheel</b> zoom</div><div><b>Left click / F</b> attack or cast</div><div><b>Q</b> roll</div><div><b>E</b> knock / enter / talk · <b>R</b> building details</div><div><b>Ctrl</b> / <b>C</b> in water: dive</div><div><b>G</b> fly mode (no-clip) · <b>Space</b>/<b>Ctrl</b> up/down</div><div><b>E</b> talk, read, enter, open</div><div><b>M</b> map & fast travel</div><div><b>V</b> first / third person</div><div><b>N</b> skip 3 hours</div><div><b>1 2 3</b> cheer · sit · wave</div></div></div>`;
      this.menu.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => { const a = b.dataset.a; if (a === 'resume') this.toggleMenu(false); else if (a === 'map') { this.toggleMenu(false); this.toggleMap(true); } else if (a === 'exit') X.close(); else if (a === 'hero') this.heroPicker(true); else if (a === 'reload') X.reload(); else if (a === 'build') X.buildHere(E, this.menu.querySelector('[data-build]').value); }));
      this.menu.querySelectorAll('[data-s]').forEach((inp) => inp.addEventListener('input', () => { const k = inp.dataset.s; const v = inp.type === 'checkbox' ? inp.checked : inp.tagName === 'SELECT' ? inp.value : parseFloat(inp.value);
        if (k === 'tod') { E.tod = v; E.updateSky(0); const lab = inp.parentNode.querySelector('span'); lab.textContent = String(Math.floor(v)).padStart(2, '0') + ':' + String(Math.floor((v % 1) * 60)).padStart(2, '0'); E.renderer.render(E.scene, E.camera); return; }
        if (k === 'buildPack') { s[k] = v; E.saveSettings(); const b = this.menu.querySelector('.x-apply-pack'); if (b) b.classList.toggle('hidden', (v === 'village') === !!E.village); return; }
        if (k === 'noclip') { if (E.player) { E.player.noclip = v; E.player.vel.set(0, 0, 0); } return; }
        s[k] = v; E.saveSettings(); if (lab0(inp) && k === 'moveSpeed') lab0(inp).textContent = v + '×'; if (k === 'quality') E.setQuality(v); if (k === 'fov') { E.camera.fov = v; E.camera.updateProjectionMatrix(); } if (k === 'volume') E.audio && E.audio.setVolume(v); if (k === 'showFps') this.fpsEl.classList.toggle('hidden', !v); const lab = inp.parentNode.querySelector('span'); if (lab && k === 'dayLength') lab.textContent = v + ' min'; if (lab && k === 'fov') lab.textContent = v + '°'; }));
    }
    // ---------- hero picker (also used at the start) ----------
    heroPicker(fromMenu) {
      return new Promise((resolve) => {
        const E = this.E; const wrap = el('div', 'x-select'); const cur = (E.player && E.player.hero && E.player.hero.key) || localStorage.getItem('ma:explore:hero') || 'Knight'; let pick = cur;
        const towns = E.G.towns.slice().sort((a, b) => (b.stl.type === 'city' || b.stl.type === 'fortified' ? 1 : 0) - (a.stl.type === 'city' || a.stl.type === 'fortified' ? 1 : 0));
        const saved = (() => { try { return JSON.parse(localStorage.getItem('ma:explore:pos:' + E.world.id) || 'null'); } catch (e) { return null; } })();
        const icons = { Knight: 'black-knight-helm', Barbarian: 'battle-axe', Mage: 'wizard-face', Rogue: 'crossed-swords', Rogue_Hooded: 'hooded-figure' };
        wrap.innerHTML = `<div class="x-select-card"><div class="x-select-head">${icon('treasure-map')}<div><h1>${esc(E.world.name)}</h1><p>${fromMenu ? 'Choose a new hero.' : 'Choose your hero and where your journey begins.'}</p></div></div>
          <div class="x-heroes">${X.HEROES.map((h) => `<button class="x-hero ${h.key === pick ? 'on' : ''}" data-k="${h.key}" style="--hc:${h.color}"><span class="x-hero-ico">${icon(icons[h.key])}</span><b>${esc(h.name)}</b><small>${esc(h.desc)}</small></button>`).join('')}</div>
          ${MA.Species ? MA.Species.pickerHtml() : ''}
          ${fromMenu ? '' : `<div class="x-select-row"><label>Hero name<input type="text" maxlength="28" placeholder="Name your adventurer" value="${esc(localStorage.getItem('ma:explore:name') || '')}"></label>
          <label>Begin at<select>${saved ? '<option value="__saved">Where I left off</option>' : ''}${towns.map((T0) => `<option value="${T0.stl.id}">${esc(T0.stl.name)} (${esc((MA.SETTLEMENTS[T0.stl.type] || {}).name || '')})</option>`).join('')}${E.G.caves.length ? '<option value="__cave">Outside a mysterious cave</option>' : ''}</select></label>
          <label>Graphics<select data-q>${Object.entries(X.QUALITY).map(([k, v]) => `<option value="${k}" ${k === E.settings.quality ? 'selected' : ''}>${v.name}</option>`).join('')}</select></label></div>`}
          <div class="x-select-go"><button class="x-btn gold big">${fromMenu ? 'Become this hero' : 'Begin the adventure'}</button>${fromMenu ? '<button class="x-btn" data-cancel>Cancel</button>' : '<button class="x-btn" data-back>Back to the map</button>'}</div>
          <p class="x-select-tip">Tip: everything you drew becomes the world. Rivers flow, mountains rise, every town and building is here, and Dungeon / Cave markers become caves you can walk into.</p></div>`;
        this.root.appendChild(wrap); if (MA.Species) MA.Species.wirePicker(wrap);
        wrap.querySelectorAll('.x-hero').forEach((b) => b.addEventListener('click', () => { pick = b.dataset.k; wrap.querySelectorAll('.x-hero').forEach((x) => x.classList.toggle('on', x === b)); }));
        const go = async () => {
          localStorage.setItem('ma:explore:hero', pick); const nameI = wrap.querySelector('input[type=text]'); if (nameI) { this.heroName = nameI.value.trim(); localStorage.setItem('ma:explore:name', this.heroName); }
          const qs = wrap.querySelector('[data-q]'); if (qs && qs.value !== E.settings.quality) { E.settings.quality = qs.value; E.saveSettings(); E.setQuality(qs.value); }
          const sel = wrap.querySelector('select:not([data-q])'); wrap.remove();
          const spChanged = MA.Species ? MA.Species.readPicker(wrap) : false;
          if (spChanged || pick !== (E.player.hero && E.player.hero.key)) await E.player.load(pick);
          if (sel) { const v = sel.value; if (v === '__saved' && saved) E.player.teleport(saved.x, saved.z, saved.yaw); else if (v === '__cave') { const c = E.G.caves[0]; E.player.teleport(c.x + Math.sin(c.yaw) * 12, c.z + Math.cos(c.yaw) * 12, c.yaw + Math.PI); } else { const T0 = E.G.towns.find((t) => t.stl.id === v); if (T0) { const sp = E.G.spawnFor(T0.stl); if (sp) E.player.teleport(sp.x, sp.z, sp.yaw); } } }
          if (fromMenu) this.toggleMenu(false); resolve(true);
        };
        wrap.querySelector('.x-btn.gold').addEventListener('click', go);
        const cancel = wrap.querySelector('[data-cancel]'); if (cancel) cancel.addEventListener('click', () => { wrap.remove(); resolve(false); });
        const back = wrap.querySelector('[data-back]'); if (back) back.addEventListener('click', () => { wrap.remove(); X.close(); resolve(false); });
      });
    }
    // ---------- per frame ----------
    frame(dt) {
      const E = this.E; if (!E.player) return; const p = E.player.pos;
      this.updateCompass(); this.drawMini();
      const hh = Math.floor(E.tod), mm = Math.floor((E.tod % 1) * 60); this.clock.innerHTML = `${icon(E.night > 0.5 ? 'moon' : 'sun')}<span>${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}</span>`;
      // stamina wheel
      const st = E.player.stamina; const show = st < 0.999 || E.player.gliding; this.stam.classList.toggle('show', show); this.stam.classList.toggle('low', st < 0.25 || E.player.exhausted); this.stam.querySelector('.fg').style.strokeDashoffset = String(100.5 * (1 - st));
      // location banner
      if (this.locT > 0) { this.locT -= dt; if (this.locT <= 0) this.loc.classList.remove('show'); }
      this._chk = (this._chk || 0) - dt; if (this._chk <= 0) { this._chk = 0.4; this.checkPlaces(); try { if (!E.cave) localStorage.setItem('ma:explore:pos:' + E.world.id, JSON.stringify({ x: p.x, z: p.z, yaw: E.player.yaw })); } catch (e) { /* ignore */ } }
      // interaction prompt
      this.near = this.nearest(); const txt = this.promptText(this.near); this.prompt.classList.toggle('hidden', !txt || this.blocking()); if (txt) this.prompt.querySelector('span').textContent = txt; this.prompt.querySelector('.x-prompt-alt').classList.toggle('hidden', !(this.near && this.near.kind === 'building' && X.canEnter && X.canEnter(this.near.obj)));
      if (!this.panel.classList.contains('hidden') && this.panelAt && this.panelAt.distanceTo(p) > 8) this.closePanel();
      if (E.settings.showFps) this.fpsEl.textContent = Math.round(E.fps) + ' fps · ' + E.quality.name;
      this.underEl.classList.toggle('on', !!E.underwater && !E.cave);
    }
  }
  const E_open = (E) => E.cave && E.cave.chest && E.cave.chest.opened;
  X.HUD = HUD;
  // "Build here": leave Explore and found a settlement of the chosen type at the hero's spot on the world map
  X.buildHere = function (E, type) {
    const C = E.G.CELL, x = E.player.pos.x / C, y = E.player.pos.z / C; const w = E.world; X.close();
    setTimeout(() => { const app = MA.app; if (!app || !app.worldEd) return;
      const ed = app.worldEd; if (app.mode !== 'world' || !ed.placeSettlement || ed.world !== w) { MA.dom && MA.dom.toast && MA.dom.toast('Open the world map to place a settlement here.'); return; }
      const v = ed.view; v.cam.x = x; v.cam.y = y; v.cam.z = Math.max(v.cam.z, 6); ed.placeSettlement(type, x, y); app.requestRender && app.requestRender(); app.syncZoomBar && app.syncZoomBar(); }, 80);
  };

  // ---------- caves: enter / leave ----------
  function lab0(inp) { return inp.parentNode.querySelector('span'); }
  X.enterCave = async function (E, c) {
    if (E.caveBusy) return; E.caveBusy = true; E.cave_transition = true; await E.hud.fade(true);
    E.returnFrom = { x: c.x + Math.sin(c.yaw) * 6, z: c.z + Math.cos(c.yaw) * 6, yaw: c.yaw };
    if (E.settings.caveStyle !== 'classic' && !E.dungeonKit && X.ASSETS.dungeon && X.DungeonKit) { try { E.dungeonKit = new X.DungeonKit(E.THREE, await X.parseGLB(E.THREE, 'dungeon')); } catch (e) { console.warn('Dungeon pack failed', e); } }
    const cave = new X.Cave(E, c); E.cave = cave; cave.scene.add(E.player.model); cave.scene.add(E.player.glider); cave.scene.add(E.fx.points); cave.scene.add(E.fx.smoke);
    E.player.teleport(cave.spawn.x, cave.spawn.z, cave.spawn.yaw); E.camera.far = 400; E.camera.updateProjectionMatrix();
    await new Promise((r) => setTimeout(r, 120)); await E.hud.fade(false); E.cave_transition = false; E.caveBusy = false;
    E.hud.reveal(c.name || 'Cave', c.auto ? 'Cave' : 'Dungeon'); if (c.notes) setTimeout(() => !E.disposed && E.hud.toast(c.notes, 6000), 1500);
  };
  X.exitCave = async function (E) {
    if (E.caveBusy || !E.cave) return; E.caveBusy = true; E.cave_transition = true; await E.hud.fade(true); const cave = E.cave; E.cave = null;
    E.scene.add(E.player.model); E.scene.add(E.player.glider); E.scene.add(E.fx.points); E.scene.add(E.fx.smoke); cave.dispose();
    const r = E.returnFrom; E.player.teleport(r.x, r.z, r.yaw); E.camera.far = E.quality.far; E.camera.updateProjectionMatrix(); E.terrain.update(E.camera.position, true); E.veg.update(E.player.pos, true);
    await new Promise((res) => setTimeout(res, 120)); await E.hud.fade(false); E.cave_transition = false; E.caveBusy = false; E.hud.toast(cave.exitMsg || 'You blink in the daylight.');
  };
})(window.MA = window.MA || {});
