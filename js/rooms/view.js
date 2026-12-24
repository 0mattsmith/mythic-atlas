/* D&D Map Builder - interiors you explore: the full-screen view around walk.js and scenes.js
   (style switch, floors, captions, sound, and the way back to the plan). */
'use strict';
(function (MA) {
  const RM = MA.RM = MA.RM || {}, THREE = window.THREE, Prefs = MA.Prefs;
  const HINT = { walk: 'Click or tap the floor to walk, or use WASD. Click a person or object to see more. Scroll to zoom.', scenes: 'Move the pointer around. Click doors, passages, people and objects. Turn with the arrows at the edges.' };
  const LABEL = { walk: 'Walk around', scenes: 'Click through' };
  const el = document.createElement('div'); el.className = 'rm'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Explore inside');
  el.innerHTML = `<canvas class="rm-view" tabindex="-1"></canvas><div class="rm-veil rm-vig"></div><div class="rm-veil rm-grain"></div>
<div class="rm-where"><b></b><i></i></div><p class="rm-hint"></p><div class="rm-ways"></div><div class="rm-tag" hidden></div>
<button type="button" class="rm-turn rm-left" aria-label="Turn left"><svg viewBox="0 0 34 60"><path d="M26 6 8 30l18 24"/></svg></button><button type="button" class="rm-turn rm-right" aria-label="Turn right"><svg viewBox="0 0 34 60"><path d="m8 6 18 24L8 54"/></svg></button><button type="button" class="rm-back">Step back</button>
<div class="rm-say" role="status"><h2></h2><span class="rm-sub"></span><p></p><div class="rm-acts"><button type="button" class="rm-leave">Leave</button><button type="button" class="rm-more">Close</button></div></div><div class="rm-veil rm-fade"></div>
<nav class="rm-bar"><div class="rm-set"><button type="button" class="rm-close">Back to the plan</button></div><div class="rm-set rm-modes"><button type="button" data-mode="walk">Walk around</button><button type="button" data-mode="scenes">Click through</button></div><div class="rm-set rm-floors"><label><span>Floor</span><select></select></label></div><div class="rm-set"><button type="button" class="rm-pixel" aria-pressed="false">Pixel look</button><button type="button" class="rm-mute" aria-pressed="true">Sound</button></div></nav>
<div class="rm-load"><p>Lighting the lamps</p><div><i></i></div></div>`;
  const $ = (s) => el.querySelector(s), cv = $('.rm-view');
  { const c = document.createElement('canvas'); c.width = c.height = 180; const x = c.getContext('2d'), d = x.createImageData(180, 180); for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = Math.random() * 255; d.data[i + 3] = 255; } x.putImageData(d, 0, 0); $('.rm-grain').style.backgroundImage = `url(${c.toDataURL()})`; }

  // ---------- sound: all made in the browser, starts on the first click ----------
  const sound = {
    on: true,
    start() {
      if (this.c) { if (this.c.state === 'suspended' && V.on) this.c.resume(); return; } if (!this.on) return;
      try { const c = this.c = new (window.AudioContext || window.webkitAudioContext)(), out = this.out = c.createGain(); out.gain.value = 0.5; out.connect(c.destination); const b = this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { l = (l + (Math.random() * 2 - 1) * 0.03) / 1.02; d[i] = l * 3; } const s = c.createBufferSource(); s.buffer = b; s.loop = true; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 240; const g = c.createGain(); g.gain.value = 0.35; s.connect(f).connect(g).connect(out); s.start(); } catch (e) { this.c = null; }
    },
    rest() { if (this.c && this.c.state === 'running') this.c.suspend(); },
    hit(freq, len, vol, type = 'bandpass', q = 1) { const c = this.c; if (!c || !this.on) return; const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime; s.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + len); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 2, len + 0.05); },
    tone(a, b, len, vol, type = 'sine') { const c = this.c; if (!c || !this.on) return; const o = c.createOscillator(), g = c.createGain(), t = c.currentTime; o.type = type; o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + len); o.connect(g).connect(this.out); o.start(t); o.stop(t + len); },
    step() { this.hit(180 + Math.random() * 90, 0.12, 1.1); }, steps() { for (let i = 0; i < 3; i++) setTimeout(() => this.step(), i * 300); }, creak() { this.tone(170, 95 + Math.random() * 40, 0.5, 0.025, 'sawtooth'); this.hit(420, 0.4, 0.5, 'bandpass', 6); }, turn() { this.hit(120, 0.25, 0.5); },
    idle() { if (!this.c || !V.place) return; if (V.place.ambient === 'hearth') { if (Math.random() < 0.7) this.hit(1500 + Math.random() * 2000, 0.03, 1.4); } else if (Math.random() < 0.13) this.tone(1500 + Math.random() * 700, 700, 0.1, 0.05); else if (Math.random() < 0.012) for (let i = 0; i < 3; i++) setTimeout(() => this.hit(700, 0.09, 1.2, 'bandpass', 8), i * 480); },
  };

  let R = null, walk, scenes, raf = 0, last = 0, slow = 0, cap = 1.5, before = null;
  const V = RM.View = {
    on: false, hero: 'Knight', sound, busy: false, page: 0, t: 0, pixel: false, place: null, view: null, mode: null,
    // ---------- captions ----------
    talking: () => $('.rm-say').classList.contains('on'),
    hush() { $('.rm-say').classList.remove('on'); this.cur = null; },
    lines(a) { return a.kind === 'exit' && a.go ? [a.go.say] : a.kind === 'exit' ? [].concat(this.place.out) : a.say; },
    act(a) { if (this.cur === a) { if (!this.more(a)) this.hush(); return; } this.cur = a; this.page = 0; this.write(a); },
    more(a) { if (this.cur !== a || this.page >= this.lines(a).length - 1) return false; this.page++; this.write(a); return true; },
    write(a) { const l = this.lines(a), s = $('.rm-say'); s.querySelector('h2').textContent = a.kind === 'exit' ? a.name || 'The way out' : a.name; s.querySelector('.rm-sub').textContent = a.role || ''; s.querySelector('p').textContent = l[this.page]; $('.rm-more').textContent = this.page < l.length - 1 ? 'More' : a.kind === 'exit' ? 'Stay' : 'Close'; $('.rm-leave').hidden = a.kind !== 'exit' && !a.go; $('.rm-leave').textContent = a.go ? a.go.label : 'Leave'; s.classList.add('on'); },
    arrive(r) { const e = $('.rm-where'); e.classList.remove('on'); void e.offsetWidth; e.querySelector('b').textContent = r.name; e.querySelector('i').textContent = r.say || ''; e.classList.add('on'); },
    tag(v, a, near) { const e = $('.rm-tag'); if (!v) { e.hidden = true; return; } e.hidden = false; const w = cv.clientWidth, h = cv.clientHeight; e.style.transform = `translate(${Math.max(90, Math.min(w - 90, (v.x + 1) / 2 * w))}px,${Math.max(100, Math.min(h - 40, (1 - v.y) / 2 * h))}px) translate(-50%,-100%)`; const s = (a.kind === 'person' ? 'Talk to ' : '') + a.name; if (e.dataset.s !== s + near) { e.dataset.s = s + near; e.textContent = s; if (near && matchMedia('(hover:hover)').matches) { const k = document.createElement('kbd'); k.textContent = 'E'; e.prepend(k); } } },
    canTurn(y) { el.classList.toggle('turns', y && this.mode === 'scenes'); }, closer(y) { el.classList.toggle('near', y); },
    // ---------- moving between scenes ----------
    fade(fn, snd, wait = 0.25) { if (this.busy) return; this.busy = true; this.tag(null); if (snd) sound[snd](); const f = $('.rm-fade'), run = this.run; f.style.transitionDuration = wait + 's'; f.classList.add('on'); setTimeout(() => { if (!this.on || run !== this.run) return; this.closer(false); try { fn(); this.floors(); this.frame(0.02); } catch (e) { console.error(e); } setTimeout(() => { f.style.transitionDuration = '.5s'; f.classList.remove('on'); this.busy = false; }, 60); }, wait * 1000 + 30); },
    set(mode, floor, at) {
      if (this.view) this.view.leave(); this.mode = mode; this.hush(); this.closer(false); el.classList.toggle('scenes', mode === 'scenes'); el.classList.toggle('walk', mode === 'walk'); el.classList.toggle('turns', false);
      this.view = mode === 'walk' ? walk : scenes; this.size(); if (mode === 'walk') walk.enter(floor, at); else scenes.enter(floor, null, at);
      for (const b of el.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', b.dataset.mode === mode); $('.rm-hint').textContent = HINT[mode]; this.floors(); this.frame(0.02);
    },
    floors() { const s = $('.rm-floors select'); if (this.view) s.value = this.view.floor; },
    size() { if (!R) return; const w = innerWidth, h = innerHeight, px = this.mode === 'walk' && this.pixel ? 1 / 3 : Math.min(devicePixelRatio || 1, cap); R.setPixelRatio(px); R.setSize(w, h, false); cv.classList.toggle('px', px < 0.5); if (this.view) this.view.size(w, h); },
    // a small marker over every way out, so none can be missed or hidden behind somebody. Real buttons: they work from the keyboard too
    marks() {
      const box = $('.rm-ways'), list = this.mode === 'scenes' && this.view && this.view.S ? this.view.ways() : [], w = cv.clientWidth, h = cv.clientHeight;
      while (box.children.length > list.length) box.lastChild.remove(); while (box.children.length < list.length) { const b = document.createElement('button'); b.type = 'button'; b.addEventListener('click', () => { sound.start(); if (live() && b.act) scenes.take(b.act); }); b.addEventListener('pointerenter', () => { if (live()) scenes.over = b.act; }); box.appendChild(b); }
      list.forEach((q, i) => { const b = box.children[i]; if (b.act !== q.a) { b.act = q.a; b.setAttribute('aria-label', q.name); } b.style.transform = `translate(${Math.max(30, Math.min(w - 30, (q.x + 1) / 2 * w)) | 0}px,${Math.max(120, Math.min(h - 40, (1 - q.y) / 2 * h)) | 0}px)`; });
    },
    frame(dt) { this.t += dt; if (!this.view || !this.view.S) return; this.view.tick(this.t, dt); this.marks(); R.render(this.view.S.scene, this.view.cam); },
    // ---------- opening and closing ----------
    async open(place, floor) {
      this.on = true; this.run = (this.run || 0) + 1; const run = this.run; before = document.activeElement; if (!el.isConnected) document.body.appendChild(el); el.classList.add('open'); el.classList.toggle('cave', place.type === 'cave'); const ld = $('.rm-load'); ld.hidden = false; $('.rm-load p').textContent = 'Lighting the lamps'; $('.rm-load i').style.width = '3%'; $('.rm-close').focus({ preventScroll: true });
      const style = MA.Rooms.style(); $('.rm-modes').hidden = style !== 'both'; const sel = $('.rm-floors select'); sel.replaceChildren(...place.floors.map((f, i) => Object.assign(document.createElement('option'), { value: i, textContent: f.name })).sort((a, b) => (place.order ? place.order.indexOf(+b.value) - place.order.indexOf(+a.value) : 0))); $('.rm-floors').hidden = place.floors.length < 2;
      try {
        if (!R) { R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' }); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.15; }
        await RM.Build.load((p) => { $('.rm-load i').style.width = p * 100 + '%'; }); if (!this.on || run !== this.run) return; if (!walk) { walk = this.walk = new RM.Walk(this); scenes = this.scenes = new RM.Scenes(this); }
        // let "Lighting the lamps" be drawn before the room is built, which takes a moment
        await new Promise((ok) => setTimeout(ok, 30)); if (!this.on || run !== this.run) return; this.place = place; this.busy = false; $('.rm-fade').classList.remove('on'); this.set(MA.Rooms.first(), floor || 0);
      } catch (e) { this.close(); throw /webgl/i.test(e.message) ? new Error('this browser cannot draw 3D scenes. Turning on hardware acceleration in its settings usually fixes that.') : e; }
      ld.hidden = true; if (window.__manual) return; last = performance.now(); slow = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
    },
    close() {
      if (!this.on) return; this.on = false; cancelAnimationFrame(raf); const a = MA.app, v = this.view, fl = v && v.S ? v.floor : null; if (v) v.leave(); this.view = null; this.hush(); this.tag(null); if (walk) walk.keys = {}; sound.rest(); el.classList.remove('open', 'near', 'turns');
      if (fl != null && this.place && this.place.type === 'rooms' && a.mode === 'interior' && a.intEd.it.cur !== fl) a.intEd.setFloor(fl); this.place = null; a.requestRender(); if (before && before.isConnected && before.focus) before.focus({ preventScroll: true });
    },
  };

  // a machine that struggles gets fewer pixels, then no shadows
  function loop(now) {
    if (!V.on) return; raf = requestAnimationFrame(loop); const raw = (now - last) / 1000; last = now; if (document.hidden) return; if (raw > 0.042) slow++; else slow = Math.max(0, slow - 0.5);
    if (slow > 60) { slow = -200; if (cap > 1) { cap = 1; V.size(); } else if (R.shadowMap.enabled) { R.shadowMap.enabled = false; V.view.S.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); } else { cap = Math.max(0.6, cap - 0.2); V.size(); } }
    V.frame(Math.min(0.05, raw)); if (Math.random() < 0.09) sound.idle();
  }

  // ---------- controls ----------
  const at = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2]; }, live = () => V.on && V.view && V.view.S && !V.busy;
  cv.addEventListener('pointermove', (e) => { if (live()) cv.style.cursor = V.view.hover(...at(e)); });
  cv.addEventListener('pointerdown', (e) => { sound.start(); if (!live() || e.button > 0) return; const p = at(e); V.view.hover(...p); V.view.click(...p); if (e.pointerType !== 'mouse' && V.view) V.view.over = null; });
  cv.addEventListener('wheel', (e) => { e.preventDefault(); if (live()) V.view.wheel(e.deltaY); }, { passive: false }); el.addEventListener('contextmenu', (e) => e.preventDefault());
  // while this is open the keyboard belongs to it, not to the map underneath
  addEventListener('keydown', (e) => {
    if (!V.on) return; e.stopPropagation(); const k = e.key.toLowerCase();
    if (k === 'tab') { const f = [...el.querySelectorAll('button, select')].filter((b) => b.offsetParent && getComputedStyle(b).visibility !== 'hidden'), i = f.indexOf(document.activeElement); e.preventDefault(); if (f.length) f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus(); return; }
    if (e.target.closest && e.target.closest('select')) return; if (e.target.closest && e.target.closest('button') && /^(enter| )$/.test(k)) return; if (e.ctrlKey || e.metaKey || e.altKey) { if (/^[skzy]$/.test(k)) e.preventDefault(); return; }
    if (/^arrow| /.test(k)) e.preventDefault(); if (k === 'escape') { if (e.repeat) return; if (V.talking() || (V.mode === 'scenes' && scenes && scenes.close)) { V.hush(); if (V.mode === 'scenes') scenes.back(); } else V.close(); return; } if (e.repeat || !live()) return; sound.start(); V.view.key(k, true);
  }, true);
  addEventListener('keyup', (e) => { if (!V.on) return; e.stopPropagation(); if (walk) walk.key(e.key.toLowerCase(), false); }, true); addEventListener('blur', () => { if (walk) walk.keys = {}; }); addEventListener('resize', () => { if (V.on) { V.size(); V.frame(0.001); } });
  for (const b of el.querySelectorAll('[data-mode]')) b.addEventListener('click', () => { if (!live() || b.dataset.mode === V.mode) return; const w = V.view.where(); Prefs.set('interiorLast', b.dataset.mode); V.fade(() => V.set(b.dataset.mode, w.floor, w)); });
  $('.rm-floors select').addEventListener('change', (e) => { const f = +e.target.value; e.target.blur(); if (live() && f !== V.view.floor) V.fade(() => { V.hush(); V.view.enter(f); }, 'steps'); else V.floors(); });
  $('.rm-close').addEventListener('click', () => V.close()); $('.rm-left').addEventListener('click', () => scenes.turn(-1)); $('.rm-right').addEventListener('click', () => scenes.turn(1)); $('.rm-back').addEventListener('click', () => scenes.back());
  $('.rm-leave').addEventListener('click', (e) => { e.stopPropagation(); const go = V.cur && V.cur.go; V.close(); if (go) go.run(); }); $('.rm-say').addEventListener('click', () => { const a = V.cur; if (a && !V.more(a)) { V.hush(); if (V.mode === 'scenes') scenes.back(); } });
  $('.rm-pixel').addEventListener('click', (e) => { V.pixel = !V.pixel; e.currentTarget.setAttribute('aria-pressed', V.pixel); V.size(); });
  $('.rm-mute').addEventListener('click', (e) => { sound.on = !sound.on; e.currentTarget.setAttribute('aria-pressed', sound.on); if (sound.c) sound.out.gain.value = sound.on ? 0.5 : 0; else sound.start(); });
})(window.MA = window.MA || {});
