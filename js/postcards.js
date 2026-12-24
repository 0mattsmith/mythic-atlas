/* D&D Map Builder - a painted postcard of every settlement: how it looks from the hill outside, made from its own plan
   and the land around it. The painter itself is in js/postcard/ and loads when the first picture is needed.

   Nothing has to be redrawn by hand. Every picture is kept under a key made from all that can be seen in it (key() below).
   When any of that changes the key changes, and a picture on screen paints itself again once the change has settled.
   Kept pictures live in a store of their own in the browser, not in the world file, and can always be painted again.

   settlement.postcard = { turn }   which of its best views was chosen with "Another view" (0 to 7, missing = the best)

   The painting is done by a worker (js/postcard/worker.js), so the app stays smooth meanwhile. If it fails, the card says so.

   Hidden things are never painted, so the same card is right for the DM and for players. */
'use strict';
(function (MA) {
  const { h } = MA.dom, U = MA.util, UI = MA.ui, P = MA.Postcards = {};
  const VERSION = 2; // raise it when the painter changes, so that old pictures are painted again
  const NEAR = 34, KEEP = 160, VIEWS = 8, FILES = ['js/vendor/three.min.js', 'js/postcard/models.js', 'js/postcard/land.js', 'js/postcard/paint.js', 'js/postcard/worker.js'];
  const world = () => MA.app && MA.app.world;

  P.can = (s) => !!s && !!MA.SETTLEMENTS[s.type] && !(MA.isCaveSettlement && MA.isCaveSettlement(s));
  P.planned = (w, s) => !!(s.townId && w.towns[s.townId]);

  // ---------------------------------------------------------------- what a picture depends on
  const turnOf = (s) => (((s.postcard && s.postcard.turn) || 0) % VIEWS + VIEWS) % VIEWS;
  const hash = () => { let a = 0x811c9dc5, b = 0x1b873593; const add = (v) => { v |= 0; a = Math.imul(a ^ v, 0x01000193); b = Math.imul(b ^ (v + (a >>> 13)), 0x5bd1e995); b ^= b >>> 15; }; return { num: (v) => add(Math.round((+v || 0) * 100)), text: (t) => { t = String(t == null ? '' : t); add(t.length + 977); for (let i = 0; i < t.length; i++) add(t.charCodeAt(i)); }, end: () => (a >>> 0).toString(36) + (b >>> 0).toString(36) }; };
  P.key = (w, s) => {
    const H = hash(), t = s.townId && w.towns[s.townId]; for (const v of [VERSION, s.id, s.type, s.owner, s.wreck ? 1 : 0, turnOf(s), MA.Seasons ? MA.Seasons.sig(w) : '', w.W, w.H, w.seed]) H.text(v); H.num(s.x); H.num(s.y); H.num(MA.ThroughRoads.frame(w, s, s.townId && w.towns[s.townId]).k);
    const points = (l) => { for (const p of l) { H.num(p[0]); H.num(p[1]); } };
    if (t) {
      H.text(t.terrain); H.num(t.W); H.num(t.H);
      for (const o of t.objects) { if (o.hidden || o.kind === 'npc' || o.kind === 'label') continue; H.text(o.type); H.text(o.style); H.text(o.color); H.text(o.wallColor); for (const v of [o.x, o.y, o.w, o.h, o.rot, o.r, o.burnt ? 1 : 0, o.vacant ? 1 : 0]) H.num(v); }
      for (const l of t.lines || []) { if (l.hidden) continue; H.text(l.kind); H.text(l.color); H.num(l.width); H.num(l.closed ? 1 : 0); points(l.points); }
      for (const p of t.polys || []) { if (p.hidden) continue; H.text(p.kind); H.text(p.color); points(p.points); for (const q of p.holes || []) points(q); }
    }
    // the land and the roads around it, as far as they matter in the picture
    const x0 = Math.max(0, Math.floor(s.x - NEAR)), x1 = Math.min(w.W - 1, Math.ceil(s.x + NEAR)), y0 = Math.max(0, Math.floor(s.y - NEAR)), y1 = Math.min(w.H - 1, Math.ceil(s.y + NEAR));
    for (let y = y0; y <= y1; y++) for (let x = x0, c = y * w.W + x0; x <= x1; x++, c++) H.num(w.terrain[c] * 7 + w.elev[c]);
    for (const l of w.lines) { if (l.hidden || !/road|path|trail|river|stream/.test(l.kind)) continue; if (l.points.some((p) => Math.abs(p[0] - s.x) < 8 && Math.abs(p[1] - s.y) < 8)) { H.text(l.kind); H.num(l.width); for (const p of l.points) if (Math.abs(p[0] - s.x) < 12 && Math.abs(p[1] - s.y) < 12) { H.num(p[0]); H.num(p[1]); } } }
    return H.end();
  };

  // ---------------------------------------------------------------- pictures that are kept
  const mem = new Map(); let dbp = null; // key -> image, the last used at the end
  const remember = (k, img) => { mem.delete(k); mem.set(k, img); if (mem.size > 24) mem.delete(mem.keys().next().value); return img; };
  const db = () => dbp || (dbp = new Promise((ok, no) => { if (!window.indexedDB) { no(new Error('no store')); return; } const q = indexedDB.open('dnd-map-builder-postcards', 1); q.onupgradeneeded = () => q.result.createObjectStore('cards', { keyPath: 'key' }).createIndex('at', 'at'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); q.onblocked = () => no(new Error('blocked')); }));
  const load = async (k) => { try { const d = await db(); return await new Promise((ok) => { const st = d.transaction('cards', 'readwrite').objectStore('cards'), q = st.get(k); q.onsuccess = () => { const r = q.result; if (r) st.put(Object.assign(r, { at: Date.now() })); ok(r ? r.blob : null); }; q.onerror = () => ok(null); }); } catch (e) { return null; } };
  const store = async (k, blob) => { try { const d = await db(), st = d.transaction('cards', 'readwrite').objectStore('cards'); st.put({ key: k, blob, at: Date.now() }); const n = st.count(); n.onsuccess = () => { let over = n.result - KEEP; if (over > 0) st.index('at').openCursor().onsuccess = (e) => { const c = e.target.result; if (c && over-- > 0) { c.delete(); c.continue(); } }; }; } catch (e) { /* it is painted again next time */ } };
  const picture = (blob) => new Promise((ok, no) => { const u = URL.createObjectURL(blob), im = new Image(); im.onload = () => { URL.revokeObjectURL(u); ok(im); }; im.onerror = () => { URL.revokeObjectURL(u); no(new Error('unreadable picture')); }; im.src = u; });

  // ---------------------------------------------------------------- painting, one picture at a time
  // A settlement that was never designed shows the plan it would get when it is first opened. That plan is not saved.
  const planOf = (w, s) => { if (P.planned(w, s)) return w.towns[s.townId]; const t = MA.TownGen.generate(s, U.hashStr(s.id) ^ (w.seed >>> 0)); try { if (MA.TownCrossings && MA.TownCrossings.once) MA.TownCrossings.once(t); } catch (e) { console.warn(e); } return t; };
  // everything the painter needs to know, as plain data: only what can be seen, without the people, rooms and notes
  const flat = (o, more) => { const c = {}; for (const k in o) { const v = o[k]; if (v == null || typeof v === 'number' || typeof v === 'boolean' || (typeof v === 'string' && v.length < 90)) c[k] = v; } return Object.assign(c, more); };
  P.brief = (w, s) => {
    const t = planOf(w, s), S = MA.Seasons, W = MA.Water, now = S ? S.of(w) : 'summer', F = MA.ThroughRoads.frame(w, s, t), seen = (o) => !o.hidden; let grid = null, iced = false;
    if (now === 'winter') { const d = Math.max(1, Math.max(w.W, w.H) / 150), gw = Math.ceil(w.W / d), gh = Math.ceil(w.H / d), v = new Float32Array(gw * gh); for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) v[y * gw + x] = S.coverAt(w, Math.min(w.W - 1, (x + 0.5) * d), Math.min(w.H - 1, (y + 0.5) * d)); grid = { d, w: gw, h: gh, v }; iced = !!(S.townIced && W.townItems(t, s, w).some((it) => S.townIced(w, s, t, it))); }
    return {
      data: { T: MA.T, TERRAIN: Object.fromEntries(Object.entries(MA.TERRAIN).map(([k, v]) => [k, { key: v.key }])), BUILDINGS: Object.fromEntries(Object.entries(MA.BUILDINGS).map(([k, v]) => [k, flat(v)])) },
      k: F.k, stl: flat(s, { wreck: s.wreck ? 1 : 0 }), seasons: { now, town: S && S.townCover ? S.townCover(w, s, t) : 0, grid, iced },
      town: flat(t, { objects: t.objects.filter((o) => seen(o) && o.kind !== 'npc' && o.kind !== 'label').map((o) => flat(o)), lines: (t.lines || []).filter(seen).map((l) => flat(l, { points: l.points })), polys: (t.polys || []).filter(seen).map((p) => flat(p, { points: p.points, holes: p.kind === 'water' && W.holesOf ? W.holesOf(p) : p.holes || [] })) }),
      world: { W: w.W, H: w.H, terrain: w.terrain, elev: w.elev, settings: { season: now }, lines: w.lines.filter((l) => l.kind === 'river' && seen(l) && l.points && l.points.length > 1).map((l) => ({ id: l.id, kind: 'river', points: l.points, wide: W.riverWidth(l) })) },
    };
  };
  // The painter has a thread of its own. Where a browser does not allow that for a page opened from a folder, it works here, in small steps.
  let hand = null, kit = null, slow = false, busy = false, idle = 0, count = 0; const jobs = new Map(), line = [], bad = new Map();
  const script = (src) => new Promise((ok, no) => { const e = h('script', { src }); e.onload = ok; e.onerror = () => no(new Error('Could not load ' + src)); document.head.appendChild(e); });
  const files = (() => { let all = null; return () => all || (all = (async () => { for (const f of FILES) if (!(f.includes('three') && window.THREE)) await script(f); })().catch((e) => { all = null; throw e; })); })();
  // the text a worker runs: the helpers of js/core.js, three.js and the painter's own files
  const sourceText = () => { const lib = (n, o) => `const ${n} = {}; ` + Object.keys(o).filter((k) => typeof o[k] === 'function').map((k) => `${n}.${k} = ${o[k]};`).join('\n'); return ["'use strict'; self.window = self;", lib('U', U), lib('G', MA.geom), 'self.MA = { util: U, geom: G };', `self.THREE = (${window.THREE_MAKE})();`, ...MA.PostcardParts.map((f) => `(${f})(self.MA);`), `(${MA.PostcardThread})(self.MA);`].join('\n'); };
  const thread = async () => { await files(); if (!window.THREE_MAKE || !window.OffscreenCanvas) return null; return new Promise((ok) => {
    let w; try { const u = URL.createObjectURL(new Blob([sourceText()], { type: 'text/javascript' })); w = new Worker(u); setTimeout(() => URL.revokeObjectURL(u), 20000); } catch (e) { console.warn('postcard worker', e); ok(null); return; }
    const no = () => { clearTimeout(t); w.terminate(); ok(null); }, t = setTimeout(no, 15000); w.onerror = (e) => { if (e.preventDefault) e.preventDefault(); no(); };
    w.onmessage = (e) => { if (!e.data.ready) { no(); return; } clearTimeout(t); const asks = new Map(), fail = (m) => { hand = null; w.terminate(); for (const a of asks.values()) a.no(new Error(m)); asks.clear(); }; w.onerror = (x) => { if (x.preventDefault) x.preventDefault(); fail(x.message || 'The painter stopped'); }; w.onmessage = (m) => { const a = asks.get(m.data.id); if (!a) return; asks.delete(m.data.id); if (m.data.blob) a.ok(m.data.blob); else { const x = new Error(m.data.error); x.stack = m.data.stack; a.no(x); } }; ok({ paint: (brief, opts) => new Promise((yes, not) => { const id = ++count; asks.set(id, { ok: yes, no: not }); w.postMessage({ id, brief, opts }); }), end: () => { w.terminate(); } }); };
  }); };
  const here = async () => { await files(); if (!MA.PostcardKit) for (const f of MA.PostcardParts) f(MA); return { paint: async (brief, opts, w, s) => { const cv = await MA.PostcardKit.paint(w, s, planOf(w, s), opts); return new Promise((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error('The picture could not be kept'))), 'image/jpeg', 0.93)); }, end: () => {} }; };
  const painter = () => { clearTimeout(idle); if (!hand) hand = thread().then((t) => { P.threaded = !!t; return t || (kit = kit || here()); }); return hand; };
  const rest = () => { clearTimeout(idle); idle = setTimeout(() => { if (!busy && hand) { const q = hand; hand = null; q.then((t) => t.end()); } }, 300000); };
  const paint = async (w, s, k) => {
    const old = await load(k); if (old) { try { return await picture(old); } catch (e) { /* damaged: paint it again */ } }
    const t0 = performance.now(); let blob = null; for (let go = 0; !blob; go++) { const p = await painter(); try { blob = await p.paint(P.threaded ? P.brief(w, s) : null, { turn: turnOf(s), fine: slow || go ? 1 : 1.5 }, w, s); } catch (e) { if (go) throw e; console.warn('postcard, once more:', e); if (hand) { const q = hand; hand = null; q.then((t) => t.end()); } } } // a graphics card that gave up often manages the second time
    if (performance.now() - t0 > 12000) slow = true; if (P.key(w, s) === k) store(k, blob); return picture(blob);
  };
  const next = async () => {
    if (busy) return; busy = true;
    while (line.length) {
      const j = line.pop(); if (!j.need.some((f) => f())) { jobs.delete(j.k); j.ok(null); continue; } // the page it was for has been left
      try { j.ok(P.key(j.w, j.s) !== j.k ? null : remember(j.k, await paint(j.w, j.s, j.k))); } catch (e) { console.warn('postcard', e); bad.set(j.k, e.message || String(e)); j.ok(null); } jobs.delete(j.k); await new Promise((r) => setTimeout(r, 30));
    }
    busy = false; rest();
  };
  // the painting of a settlement, or null when there is none to give (P.why says why). need(): is it still wanted?
  P.why = (w, s) => bad.get(P.key(w, s)) || '';
  P.painting = (w, s, need) => {
    if (!P.can(s)) return Promise.resolve(null); const k = P.key(w, s); if (mem.has(k)) return Promise.resolve(remember(k, mem.get(k))); if (bad.has(k)) return Promise.resolve(null);
    let j = jobs.get(k); if (!j) { j = { k, w, s, need: [] }; j.done = new Promise((ok) => { j.ok = ok; }); jobs.set(k, j); line.push(j); } j.need.push(need || (() => true)); next(); return j.done;
  };

  // ---------------------------------------------------------------- the card around it
  const SERIF = '"IM Fell English", Georgia, serif', CAPS = 'Cinzel, Georgia, serif', INK = '#3b2a1a';
  const fit = (g, text, font, size, room) => { do { g.font = font.replace('$', size); if (g.measureText(text).width <= room) break; size -= 2; } while (size > 18); };
  const under = (w, s) => { const d = MA.SETTLEMENTS[s.type], owner = String(s.owner || '').trim(), an = /^[aeiou]/i.test(d.name) ? 'An ' : 'A '; if (MA.Leaders && MA.Leaders.isCapital(s)) return 'Capital of ' + owner.replace(/^The /, 'the '); const kind = d.name.toLowerCase(); return (/s$/.test(kind) ? d.name : an + kind) + (owner ? ' of ' + owner.replace(/^The /, 'the ') : ' in ' + String(w.name || 'the wilds').replace(/^The /, 'the ')); };
  const stamp = (g, x, y, SW, SH, s, w) => {
    const r = U.rng(U.hashStr(s.id)), col = ['#7f2f2a', '#2f4d73', '#44643c', '#6d4470', '#94651f', '#2f6466'][U.hashStr(s.owner || s.id) % 6]; g.save(); g.translate(x + SW / 2, y + SH / 2); g.rotate(0.025 + r() * 0.03); g.translate(-SW / 2, -SH / 2);
    g.shadowColor = 'rgba(50,30,10,.4)'; g.shadowBlur = 7; g.shadowOffsetY = 3; g.fillStyle = '#f4ead2'; g.beginPath(); const nx = 11, ny = 14, bite = SW / nx * 0.27; g.moveTo(0, 0); for (let i = 0; i < nx; i++) { const c = (i + 0.5) * SW / nx; g.lineTo(c - bite, 0); g.arc(c, 0, bite, Math.PI, 0, true); } g.lineTo(SW, 0); for (let i = 0; i < ny; i++) { const c = (i + 0.5) * SH / ny; g.lineTo(SW, c - bite); g.arc(SW, c, bite, -Math.PI / 2, Math.PI / 2, true); } g.lineTo(SW, SH); for (let i = nx - 1; i >= 0; i--) { const c = (i + 0.5) * SW / nx; g.lineTo(c + bite, SH); g.arc(c, SH, bite, 0, Math.PI, true); } g.lineTo(0, SH); for (let i = ny - 1; i >= 0; i--) { const c = (i + 0.5) * SH / ny; g.lineTo(0, c + bite); g.arc(0, c, bite, Math.PI / 2, -Math.PI / 2, true); } g.closePath(); g.fill(); g.shadowColor = 'transparent';
    const m = SW * 0.095; g.fillStyle = col; g.fillRect(m, m, SW - m * 2, SH - m * 2); g.strokeStyle = 'rgba(255,240,210,.75)'; g.lineWidth = 1.5; g.strokeRect(m + 5, m + 5, SW - m * 2 - 10, SH - m * 2 - 10);
    const ic = (window.GAME_ICONS || {})[s.icon] || window.GAME_ICONS[MA.SETTLEMENTS[s.type].icon]; if (ic) { const k = SW * 0.56 / 512; g.save(); g.translate(SW / 2 - 256 * k, SH * 0.45 - 256 * k); g.scale(k, k); g.fillStyle = '#f7ecd2'; for (const d of [].concat(ic)) g.fill(new Path2D(d)); g.restore(); }
    g.fillStyle = '#f7ecd2'; g.textAlign = 'center'; const land = String(s.owner || w.name || '').replace(/^(the )?(kingdom|duchy|realm|empire|principality|barony|county) of /i, '').toUpperCase(); fit(g, land, '700 $px ' + CAPS, 17, SW - m * 2 - 16); g.fillText(land, SW / 2, SH - m - 13); g.restore();
  };
  const postmark = (g, x, y, r, s, w) => {
    const year = MA.Chronicle ? MA.Chronicle.label(w, MA.Chronicle.now(w)) : ''; g.save(); g.translate(x, y); g.rotate(-0.22); g.globalAlpha = 0.62; g.strokeStyle = g.fillStyle = '#2b2430'; g.lineWidth = 2.4; for (const q of [r, r * 0.66]) { g.beginPath(); g.arc(0, 0, q, 0, 7); g.stroke(); }
    const t = (s.name || 'Unnamed').toUpperCase(); let size = r * 0.24; g.font = `700 ${size}px ${CAPS}`; g.textAlign = 'center'; const wide = [...t].reduce((a, c) => a + g.measureText(c).width + 2, 0), arc = Math.min(5.2, wide / (r * 0.75)), k = arc / (wide / (r * 0.75)); if (k < 1) g.font = `700 ${size * k}px ${CAPS}`; let a = -arc / 2; for (const c of t) { const cw = (g.measureText(c).width + 2 * k) / (r * 0.75); g.save(); g.rotate(a + cw / 2); g.fillText(c, 0, -r * 0.745); g.restore(); a += cw; }
    fit(g, year, '700 $px ' + CAPS, Math.round(r * 0.36), r * 1.12); g.textBaseline = 'middle'; g.fillText(year, 0, 0); g.lineWidth = 2.6; for (let i = 0; i < 4; i++) { g.beginPath(); for (let q = 0; q <= 26; q++) { const X = -r - 8 - q * r * 0.075, Y = (i - 1.5) * r * 0.32 + Math.sin(q * 0.62) * r * 0.07; if (q) g.lineTo(X, Y); else g.moveTo(X, Y); } g.stroke(); } g.restore();
  };
  // the finished card, always with today's name and owner
  P.card = (w, s, img, side) => {
    const W = 1600, H = 1190, M = 46, k = (side || W) / W, cv = document.createElement('canvas'); cv.width = Math.round(W * k); cv.height = Math.round(H * k); const g = cv.getContext('2d'); g.scale(k, k); g.imageSmoothingQuality = 'high';
    const paper = g.createLinearGradient(0, 0, W, H); paper.addColorStop(0, '#fbf4e2'); paper.addColorStop(1, '#f0e4c8'); g.fillStyle = paper; g.fillRect(0, 0, W, H); const r = U.rng(U.hashStr(s.id) + 5); for (let i = 0; i < 1500; i++) { g.fillStyle = r() < 0.5 ? 'rgba(120,85,40,.05)' : 'rgba(255,255,255,.2)'; const q = 1 + r() * 2.4; g.fillRect(r() * W, r() * H, q * (1 + r() * 3), q); }
    const pw = W - M * 2, ph = 990, ih = img.naturalWidth ? img.naturalHeight : img.height, iw = img.naturalWidth || img.width, cut = iw * ph / pw; g.drawImage(img, 0, Math.max(0, (ih - cut) * 0.55), iw, Math.min(ih, cut), M, M, pw, ph); g.strokeStyle = 'rgba(70,45,20,.75)'; g.lineWidth = 2; g.strokeRect(M, M, pw, ph); g.strokeStyle = 'rgba(120,85,40,.5)'; g.lineWidth = 1.5; g.strokeRect(M - 11, M - 11, pw + 22, ph + 22);
    const base = M + ph, name = s.name || 'Unnamed settlement', room = 1010; g.fillStyle = INK; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; fit(g, name, '700 $px ' + CAPS, 66, room); g.fillText(name, M + 6, base + 77); const sub = under(w, s); g.fillStyle = '#6b5136'; fit(g, sub, 'italic $px ' + SERIF, 33, room); g.fillText(sub, M + 8, base + 120);
    stamp(g, W - M - 168, base - 72, 148, 188, s, w); postmark(g, W - M - 204, base + 46, 70, s, w); return cv;
  };
  P.ready = () => Promise.all([document.fonts.load('700 40px Cinzel'), document.fonts.load('italic 30px "IM Fell English"')]).catch(() => {});
  P.make = async (w, s, need, side) => { const [img] = await Promise.all([P.painting(w, s, need), P.ready()]); return img ? P.card(w, s, img, side) : null; };
  P.url = async (w, s, side) => { const cv = await P.make(w, s, null, side); return cv ? new Promise((ok) => cv.toBlob((b) => ok(b ? URL.createObjectURL(b) : ''), 'image/jpeg', 0.9)) : ''; };

  // ---------------------------------------------------------------- a card on screen: it keeps itself up to date for as long as it is shown
  const live = new Set(), about = (w, s) => [P.key(w, s), s.name, s.owner, s.type, s.icon, s.capital, MA.Chronicle ? MA.Chronicle.now(w) : ''].join('|');
  const swap = (f, cv) => { cv.className = 'pc-img'; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Postcard of ' + (f.s.name || 'the settlement')); f.box.replaceChildren(cv); f.el.classList.remove('busy'); };
  // a painting that fails says so, and can be asked for again
  const sorry = (f, why) => { f.el.classList.remove('busy'); f.box.replaceChildren(h('div', { class: 'pc-wait pc-fail', title: why }, h('span', {}, 'The postcard could not be painted.'), h('small', {}, why), h('span', { class: 'btn pc-again', role: 'button', tabindex: '0', onclick: (e) => { e.stopPropagation(); bad.delete(P.key(world(), f.s)); f.box.replaceChildren(); fill(f); } }, 'Try again'))); };
  const fill = async (f) => {
    const w = world(), now = about(w, f.s); f.shown = now; const k = P.key(w, f.s); if (!mem.has(k)) { f.el.classList.add('busy'); if (!f.box.firstChild) f.box.appendChild(h('div', { class: 'pc-wait' }, 'Painting the postcard…')); }
    const cv = await P.make(w, f.s, () => f.el.isConnected || Date.now() - f.born < 600, f.side); if (f.shown !== now) return; if (cv) { swap(f, cv); return; } const why = P.why(w, f.s); if (why) sorry(f, why); else if (f.el.isConnected) f.shown = ''; /* it changed on the way: look() starts again */
  };
  const look = () => { const w = world(); for (const f of live) { if (!f.el.isConnected) { if (Date.now() - f.born > 1500) live.delete(f); continue; } if (!w || !w.settlements.includes(f.s)) continue; const a = about(w, f.s); if (a === f.shown) { f.seen = ''; continue; } if (a === f.seen) { f.seen = ''; fill(f); } else f.seen = a; } }; // two looks alike: the change has settled
  setInterval(look, 1400);
  const redo = (s) => { for (const f of live) if (f.s === s) fill(f); };
  const turn = (s) => { const a = MA.app; a.ed.checkpoint(); if (a.ed !== a.worldEd) a.worldEd.checkpoint(); const t = (turnOf(s) + 1) % VIEWS; if (t) s.postcard = { turn: t }; else delete s.postcard; a.changed(); redo(s); };
  const save = async (s) => { const w = world(), cv = await P.make(w, s); if (!cv) { MA.dom.toast('The postcard could not be painted.', 'error', 4000); return; } cv.toBlob((b) => MA.storage.download(b, MA.storage.safeName((s.name || 'settlement') + ' postcard') + '.jpg'), 'image/jpeg', 0.94); };
  const tools = (s) => h('div', { class: 'pc-tools' }, MA.app.dmMode ? h('button', { type: 'button', class: 'btn', title: 'Paint it from another side', onclick: () => turn(s) }, 'Another view') : null, h('button', { type: 'button', class: 'btn', title: 'Save this postcard as a picture', onclick: () => save(s) }, 'Save picture'));
  P.figure = (s, opt) => {
    opt = opt || {}; const box = h(opt.big ? 'div' : 'button', opt.big ? { class: 'pc-box' } : { type: 'button', class: 'pc-box', title: 'See it large', onclick: () => { if (box.querySelector('.pc-img')) P.open(s); } }), el = h('figure', { class: 'postcard' + (opt.cls ? ' ' + opt.cls : '') }, box, tools(s)), f = { el, box, s, side: opt.side || 760, born: Date.now(), shown: '', seen: '' }; live.add(f); const w = world(), img = mem.get(P.key(w, s)); if (img && document.fonts.check('700 40px Cinzel')) { f.shown = about(w, s); swap(f, P.card(w, s, img, f.side)); } else fill(f); return el;
  };
  P.open = (s) => {
    const was = document.activeElement, shut = () => { back.remove(); document.removeEventListener('keydown', key, true); if (was && was.isConnected) was.focus(); }, key = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); shut(); } };
    const x = h('button', { type: 'button', class: 'btn pc-shut', onclick: shut }, 'Close'), back = h('div', { class: 'pc-view', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Postcard of ' + (s.name || 'the settlement'), onclick: (e) => { if (e.target === back) shut(); } }, P.figure(s, { big: true, side: 1600 })); back.querySelector('.pc-tools').appendChild(x); document.addEventListener('keydown', key, true); document.body.appendChild(back); x.focus();
  };

  // ---------------------------------------------------------------- where it is shown: the side panel of a settlement, on the map and inside it
  const panel0 = UI.propsPanel;
  UI.propsPanel = function (ed) {
    const el = panel0.apply(this, arguments); try {
      const many = ed && ed.multiList && ed.multiList(), o = ed && !many && ed.sel && ed.getSel && ed.getSel(), s = ed && ed.kind === 'world' ? (o && ed.sel.type === 'settlement' ? o : null) : ed && ed.kind === 'town' && !o && !many ? ed.stl : null;
      if (s && el && el.querySelector && P.can(s)) { const at = ed.kind === 'world' ? el.querySelector(':scope > .p-head') : [...el.querySelectorAll(':scope > .form-h')].find((q) => q.textContent === 'This Settlement'); if (at) at.after(P.figure(s)); }
    } catch (e) { console.error(e); } return el;
  };
})(window.MA);
