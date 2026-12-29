/* D&D Map Builder - faces: every character's own portrait, painted from the 3D figures in js/figures/.
   MA.Faces.of(o)          what the face is made from, or null when this character keeps the icon (creatures, children, peoples without a new look yet)
   MA.Faces.pic(o, icon)   HTML for a small round portrait. Shows the icon until the face is ready, then swaps itself
   MA.Faces.image(o)       the finished picture for a canvas, or null (it is then queued and the map redraws when it is ready)
   MA.Faces.preview(...)   the species builder's 3D preview
   A face follows from who the character is (species, skin, form, job, age) and one number, so it is always the same. For townsfolk the number is
   kept as person.face; for everyone else it comes from their id. On a leader or a lone character, face (a number) picks another one. Finished pictures are kept in IndexedDB 'ma-faces'. */
'use strict';
(function (MA) {
  const U = MA.util, N = MA.NPCS, S = MA.Species; const VER = 'f4', SIZE = 256;
  // peoples who have their new look. Everyone else keeps the icon
  const READY = new Set(['human', 'elf', 'half-elf', 'dwarf', 'halfling', 'gnome', 'orc', 'tiefling', 'aasimar', 'goliath', 'dragonborn', 'kobold', 'lizardfolk', 'yuan-ti', 'tortle', 'locathah', 'grung', 'tabaxi', 'leonin', 'bugbear', 'harengon', 'minotaur', 'hadozee', 'giff', 'loxodon', 'aarakocra', 'kenku', 'owlin', 'shifter', 'firbolg', 'hobgoblin', 'goblin', 'verdan', 'githyanki', 'githzerai', 'satyr', 'centaur', 'changeling', 'fairy', 'genasi', 'triton', 'kalashtar', 'simic-hybrid', 'vedalken', 'kender', 'dhampir', 'hexblood', 'reborn', 'warforged', 'autognome', 'plasmoid', 'thri-kreen']); const FILES = ['data', 'core', 'skin', 'cloth', 'parts', 'beasts', 'build', 'stage', 'folk', 'peoples', 'wear'];
  const Faces = MA.Faces = { READY };
  // a look the figures can show: a person's face and nothing they have no shapes for yet
  // the figures know the usual snout, wings, shell and ears of each people, and plain round or pointed ears; anything else keeps the old model
  const sort = (v) => (!v || v === 'none' || v === 'round' || v === 'pointed' ? '' : v); const canShow = Faces.canShow = (L, d) => { if (!L || L.fromDrawing) return false; const own = d && S.builtin[root(d)], B = (own && own.look) || {}; return [B, ...((own && own.subraces) || []).map((q) => Object.assign({}, B, q.look))].some((b) => ['snout', 'wings', 'ears'].every((k) => sort(L[k]) === sort(b[k])) && !L.shell === !b.shell); };

  // a built-in people is ready or not; a made-up one goes by the people it started from, or by its look alone
  const root = (d) => { for (let i = 0; i < 6 && !S.builtin[d.id] && d.basedOn; i++) { const b = S.get(d.basedOn); if (!b) break; d = b; } return d.id; };
  const isReady = (d) => { const id = root(d); return S.builtin[id] ? READY.has(id) : true; };

  // ---------- who is it ----------
  const world = () => (MA.app && MA.app.world) || null; const isRecord = (o) => !o.kind && /^p\d+$/.test(o.id || '');
  // the townsperson or leader a token stands for. Ids of townsfolk count from p1 in every town, so the name has to match as well
  const record = (o) => {
    const w = world(); if (o.leaderId) return (w && MA.Leaders && MA.Leaders.get(w, o.leaderId)) || o; if (!o.person || !w) return o; const a = MA.app, here = a.townEd && a.townEd.town, find = (t) => { const p = t && t.folk && t.folk.who && t.folk.who[o.person]; return p && p.name === o.name ? p : null; };
    let p = find(here); if (!p) for (const k in w.towns) if ((p = find(w.towns[k]))) break; return p || o;
  };
  Faces.record = record;
  // the number a face grows from. A townsperson keeps theirs, so that a new name or a move to another town does not change their face
  const seedOf = (o, p) => { if (isRecord(p)) { if (p.face == null) p.face = U.hashStr(p.name + p.id) >>> 0; return p.face >>> 0; } return U.hashStr(String(o.person ? o.name + o.person : p.leaderId || p.id || p.name || 'x') + '#' + (p.face || 0)) >>> 0; };
  // a resident is the same person in their room, in the lists and in 3D
  const base = S.lookFor; S.lookFor = function (o) { if (!o || !(o.person || o.leaderId || isRecord(o))) return base.call(this, o); return base.call(this, Object.assign({}, o, { id: 'f' + seedOf(o, record(o)) })); };
  const formOf = (o) => { if (o.form === 0 || o.form === 1) return o.form; const C = MA.Characters; if (!C) return -1; const f = C.fixedForm(o.type, o.role); if (f !== null) return f; const n = C.readName(o.name); if (n.form >= 0) return n.form; const a = String(o.name || '').trim().split(/\s+/)[0]; for (const L of [C.names, C.heritageNames]) for (const k in L) { if (L[k][0].includes(a)) return 0; if (L[k][1].includes(a)) return 1; } return -1; };
  const memo = new Map();
  Faces.of = (o) => {
    if (!o) return null; const p = record(o), life = p.life || {}, type = o.type; if ((N.isMonster(type) && type !== 'orc-head') || type === 'baby-face' || p.age === 'child' || /\b(child|urchin|errand runner)\b/i.test(o.role || '')) return null;
    const own = isRecord(p) || p !== o, who = { type, name: p.name, role: p.role || o.role, species: o.species || p.species, subrace: o.species ? o.subrace : p.subrace, skin: life.skin || o.skin || p.skin, id: o.id, person: o.person || (isRecord(o) ? o.id : ''), leaderId: o.leaderId, form: life.form === 0 || life.form === 1 ? life.form : p.form };
    const elder = own && p.age ? p.age === 'elder' : /ancient|silver-haired|bent with age|grey-haired/i.test(o.description || ''), seed = seedOf(o, p); const sig = [seed, who.name, p.rank, type, who.role, who.species, who.subrace, who.skin, who.form, elder].join('|'); if (memo.has(sig)) return memo.get(sig);
    let q = null; const s = S.forNpc(who), sp = s && S.get(s.id); if (sp && isReady(sp)) { const L = base.call(S, Object.assign({}, who, { id: own || o.person ? 'f' + seed : o.id })); if (canShow(L, sp)) { const f = formOf(who); const look = {}; for (const k of ['skin', 'hair', 'hairStyle', 'ears', 'horns', 'hornColor', 'tusks', 'beard', 'eyes', 'height', 'build', 'tail', 'wings', 'snoutColor', 'wingColor', 'shellColor']) look[k] = L[k]; q = { people: s.id, sub: s.sub || '', look, woman: f < 0 ? !!((seed >>> 7) & 1) : f === 1, elder, seed, job: type, role: who.role || '', crown: !!(o.leaderId || p.rank) && ((MA.Leaders.RANKS || {})[p.rank] || {}).mark === 'crown' }; q.key = VER + U.hashStr(JSON.stringify(q)).toString(36) + seed.toString(36); } }
    if (memo.size > 5000) memo.clear(); memo.set(sig, q); return q;
  };

  // ---------- pictures: memory, then this browser's store, then painted one at a time ----------
  const pics = new Map(), asked = new Map(); let dbP = null, busy = false, broken = false;
  const db = () => dbP || (dbP = new Promise((res) => { try { const r = indexedDB.open('ma-faces', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => res(r.result); r.onerror = r.onblocked = () => res(null); } catch (e) { res(null); } }));
  const get = async (k) => { const d = await db(); if (!d) return null; return new Promise((res) => { try { const r = d.transaction('f').objectStore('f').get(k); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); } catch (e) { res(null); } }); };
  const put = async (k, v) => { const d = await db(); if (!d) return; try { const st = d.transaction('f', 'readwrite').objectStore('f'); const n = st.count(); n.onsuccess = () => { if (n.result > 4000) st.clear(); st.put(v, k); }; } catch (e) { /* full or private: painted again next time */ } };
  const load = (src) => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.async = false; s.onload = () => res(); s.onerror = () => rej(new Error('Could not load ' + src)); document.head.appendChild(s); });
  let engine = null; const need = Faces.need = () => engine || (engine = (async () => { if (!window.THREE) await load('js/vendor/three.min.js'); for (const f of FILES) await load(`js/figures/${f}.js`); await MA.Figures.load(window.THREE); window.FIGURES_DATA = null; return MA.Figures; })());
  const drop = Faces.drop = (st, fig) => { st.scene.remove(fig.group); fig.group.traverse((q) => { if (!q.isMesh) return; q.geometry.dispose(); for (const n of ['map', 'bumpMap', 'emissiveMap']) if (q.material[n]) q.material[n].dispose(); q.material.dispose(); }); };
  // the soft light of the studio looks pale at the size of a portrait: deeper shadows and stronger colours
  const CURVE = Uint8ClampedArray.from({ length: 256 }, (_, i) => { const v = Math.pow(i / 255, 1.05); return 255 * (v + 0.4 * (v * v * (3 - 2 * v) - v)); });
  const rich = (from) => { const c = document.createElement('canvas'); c.width = c.height = SIZE; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(from, 0, 0, SIZE, SIZE); const I = x.getImageData(0, 0, SIZE, SIZE), d = I.data; for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; const l = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11, hi = Math.max(d[i], d[i + 1], d[i + 2]), k = 1 + 0.34 * (1 - (hi ? (hi - Math.min(d[i], d[i + 1], d[i + 2])) / hi : 0)); // colours that are strong already stay as they are
      for (let j = 0; j < 3; j++) d[i + j] = CURVE[Math.min(255, Math.max(0, Math.round(l + (d[i + j] - l) * k)))]; } x.putImageData(I, 0, 0); return c; };
  const breath = () => new Promise((res) => setTimeout(res, 0)); // a face is made in steps, so that the map can move in between
  let studio = null, rest = 0, before = null; const paint = async (q) => {
    const F = await need(); if (!studio) { studio = new F.Stage(document.createElement('canvas')); studio.size(SIZE, SIZE, 2); studio.r.domElement.addEventListener('webglcontextlost', () => { studio = null; before = null; }); }
    const st = studio, steps = F.buildSteps(F.person(Object.assign({ portrait: true }, q))); let made = steps.next(); while (!made.done) { await breath(); made = steps.next(); } if (st !== studio) return paint(q); const fig = made.value; F.pose(fig); st.scene.add(fig.group); fig.group.updateMatrixWorld(true); F.frame(st, fig); if (st.r.compileAsync) { await st.r.compileAsync(st.scene, st.cam).catch(() => {}); if (st !== studio) return paint(q); } st.draw(); const shot = rich(st.canvas); await breath();
    const c = document.createElement('canvas'); c.width = c.height = SIZE; const x = c.getContext('2d'), g = x.createRadialGradient(SIZE * 0.5, SIZE * 0.4, 10, SIZE * 0.5, SIZE * 0.5, SIZE * 0.72), [r, gg, b] = F.util.hex(N.color(q.job)); const m = (k, a) => `rgb(${[r * k + a, gg * k + a * 0.88, b * k + a * 0.7].map((v) => Math.min(255, Math.round(v))).join()})`; g.addColorStop(0, m(0.55, 46)); g.addColorStop(1, m(0.26, 8)); x.fillStyle = g; x.fillRect(0, 0, SIZE, SIZE); x.drawImage(shot, 0, 0);
    st.scene.remove(fig.group); if (before) drop(st, before); before = fig; // kept until the next face is drawn, so the graphics card keeps its shaders
    clearTimeout(rest); rest = setTimeout(() => { if (studio && !busy) { before = null; studio.r.dispose(); studio.r.forceContextLoss(); studio = null; } }, 60000); return new Promise((res) => c.toBlob(res, 'image/webp', 0.9));
  };
  const keep = (k, img) => { pics.set(k, img); if (pics.size > 700) { const [k0, i0] = pics.entries().next().value; pics.delete(k0); URL.revokeObjectURL(i0.src); } };
  const show = async (k, blob) => { const img = new Image(); img.src = URL.createObjectURL(blob); await img.decode(); keep(k, img); for (const e of document.querySelectorAll(`[data-face="${k}"]`)) { e.innerHTML = ''; e.appendChild(picture(img)); e.classList.add('on'); } if (MA.app && MA.app.ed && MA.app.ed.kind !== 'world') MA.app.requestRender(); };
  const picture = (img) => { const i = new Image(); i.src = img.src; i.alt = ''; i.draggable = false; return i; };
  let moved = 0; for (const n of ['wheel', 'keydown', 'pointerdown']) window.addEventListener(n, () => { moved = performance.now(); }, { capture: true, passive: true }); // never in the way of someone zooming or typing
  const idle = () => new Promise((res) => { const go = () => ((MA.app && MA.app._pointerDown) || performance.now() - moved < 350 ? setTimeout(go, 120) : (window.requestIdleCallback || ((f) => setTimeout(f, 30)))(res, { timeout: 400 })); go(); });
  // the next face to paint: maps first, then whatever is on screen in a list. Rows further down wait until they are scrolled to
  const next = () => {
    for (const [k, a] of asked) if (a.map) return k; const seen = document.querySelectorAll('.face-pic[data-face]:not(.on)');
    for (const e of seen) { const k = e.dataset.face; if (!asked.has(k)) continue; const r = e.getBoundingClientRect(); if (!r.width || r.bottom < 0 || r.top > innerHeight) continue; let box = e.parentElement, out = false; for (let i = 0; box && i < 5 && !out; i++, box = box.parentElement) if (box.scrollHeight > box.clientHeight + 4) { const b = box.getBoundingClientRect(); out = b.height > 0 && getComputedStyle(box).overflowY !== 'visible' && (r.bottom < b.top || r.top > b.bottom); } if (!out) return k; } return null;
  };
  const run = async () => { if (busy) return; busy = true; let k; while ((k = next())) { const { q } = asked.get(k); try { let b = await get(k); if (!b && !broken) { await idle(); b = await paint(q); if (b) put(k, b); } if (b) await show(k, b); else pics.set(k, null); } catch (e) { console.warn('faces: using icons.', e); if (!(MA.Figures && MA.Figures.D) || !studio) broken = true; pics.set(k, null); } asked.delete(k); } busy = false; };
  let due = 0; const soon = () => { if (asked.size && !due) due = setTimeout(() => { due = 0; run(); }, 60); }; for (const n of ['scroll', 'pointerup', 'keyup', 'resize']) window.addEventListener(n, soon, { capture: true, passive: true });
  const ask = (q, map) => { if (pics.has(q.key)) return; const a = asked.get(q.key); if (a) a.map = a.map || map; else { if (asked.size > 3000) asked.clear(); asked.set(q.key, { q, map }); } soon(); };
  Faces.image = (o) => { let q = null; try { q = Faces.of(o); } catch (e) { console.warn(e); } if (!q) return null; const i = pics.get(q.key); if (i) { pics.delete(q.key); pics.set(q.key, i); return i; } ask(q, true); return null; };
  Faces.pic = (o, icon) => { const svg = MA.icon.svg(icon || (N.byIcon[o.type] ? o.type : 'meeple')); let q = null; try { q = Faces.of(o); } catch (e) { console.warn(e); } if (!q) return `<span class="face-pic">${svg}</span>`; const i = pics.get(q.key); if (i) return `<span class="face-pic on" data-face="${q.key}"><img alt="" draggable="false" src="${i.src}"></span>`; ask(q); return `<span class="face-pic" data-face="${q.key}">${svg}</span>`; };

  // ---------- the round tokens in rooms and caves ----------
  const token = N.drawToken; N.drawToken = function (ctx, o, z, opts = {}) {
    const img = Faces.image(o); if (!img) return token.apply(this, arguments); const r = o.w / 2; ctx.save(); if (o.hidden) ctx.globalAlpha = 0.55; ctx.beginPath(); ctx.arc(o.x, o.y, r, 0, 7); ctx.fillStyle = '#3a2f24'; ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 6; ctx.fill(); ctx.shadowColor = 'transparent';
    ctx.save(); ctx.clip(); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, o.x - r, o.y - r, r * 2, r * 2); ctx.restore(); ctx.lineWidth = r * 0.14; ctx.strokeStyle = o.color || N.color(o.type); ctx.stroke(); ctx.beginPath(); ctx.arc(o.x, o.y, r * 0.92, 0, 7); ctx.lineWidth = r * 0.03; ctx.strokeStyle = 'rgba(255,240,205,0.75)'; ctx.stroke();
    if (z > (opts.nameZ || 6)) MA.draw.text(ctx, o.name, o.x, o.y + r + 0.9, { size: Math.max(0.9, 11 / z), font: 'MedievalSharp', color: '#fff6e0', halo: 'rgba(20,14,8,0.85)', haloW: 0.3 }); ctx.restore();
  };
  // the picture at the top of a character's panel, in rooms and caves
  const panel = MA.ui.propsPanel; MA.ui.propsPanel = (ed, ...a) => { const el = panel(ed, ...a); try { const o = ed && ed.kind !== 'world' && ed.sel && ed.sel.type === 'obj' && ed.getSel && ed.getSel(); const at = o && o.kind === 'npc' && Faces.of(o) && el.querySelector('.p-head .p-ico'); if (at) { at.innerHTML = Faces.pic(o); at.classList.add('face-big'); } } catch (e) { console.warn(e); } return el; };

  // ---------- the species builder: the new figure when the look allows it, the old model for everything else ----------
  Faces.preview = (Old, canvas, info) => {
    const mine = document.createElement('canvas'); mine.className = canvas.className; mine.style.display = 'none'; mine.style.filter = 'contrast(1.12) saturate(1.12)'; canvas.after(mine); let old = null, st = null, fig = null, tok = 0, alive = true, raf = 0, yaw = 0.35, spun = false, drag = null, seed = 7, woman = false, last = null;
    const bar = MA.dom.h('div', { class: 'sp-b-who', style: { display: 'none' } }, MA.dom.h('button', { type: 'button', class: 'sp-chip', onclick: () => { seed++; api.show(last); } }, 'Another face'), MA.dom.h('button', { type: 'button', class: 'sp-chip', onclick: (e) => { woman = !woman; e.currentTarget.textContent = woman ? 'Show a man' : 'Show a woman'; api.show(last); } }, 'Show a woman')); info.after(bar);
    const size = () => { const w = mine.clientWidth || 300, h = mine.clientHeight || 380; if (size.w !== w || size.h !== h) { size.w = w; size.h = h; st.size(w, h, Math.min(2, window.devicePixelRatio || 1)); } }; let t0 = 0;
    const loop = (ms) => { if (!alive) return; raf = requestAnimationFrame(loop); if (!fig || mine.style.display === 'none') return; const t = ms / 1000; if (!spun) yaw += Math.min(0.05, t - t0) * 0.3; t0 = t; const b = fig.bones; b.spine_03.rotation.x = Math.sin(t * 1.5) * 0.008; b.neck_01.rotation.y = Math.sin(t * 0.4) * 0.06; const bl = Math.max(0, 1 - Math.abs((t % 4.3) - 0.1) / 0.1); for (const q of fig.blink) q.morphTargetInfluences[0] = bl; size(); const H = fig.spec.height, k = Math.max(H, 0.9); st.look(H * 0.5, k * 1.2, yaw, 0.03); st.draw(); };
    mine.addEventListener('pointerdown', (e) => { drag = e.clientX; mine.setPointerCapture(e.pointerId); }); mine.addEventListener('pointermove', (e) => { if (drag === null) return; yaw -= (e.clientX - drag) * 0.012; drag = e.clientX; spun = true; }); for (const n of ['pointerup', 'pointercancel']) mine.addEventListener(n, () => { drag = null; });
    const api = {
      async show(look, def) { last = look; api.def = def || api.def; const me = ++tok; const d = api.def || {}; const usual = root(d) || '';
        if (isReady(d) && canShow(look, d) && !broken) try { info.textContent = fig ? info.textContent : 'Loading the 3D preview…'; const F = await need(); if (!alive || me !== tok) return; if (!st) { st = new F.Stage(mine); raf = requestAnimationFrame(loop); } const wear = { Knight: 'knight', Barbarian: 'wild', Mage: 'mage', Rogue: 'shade', Rogue_Hooded: 'ranger' }[look.model] || 'plain'; const sub = ((d.subraces || []).find((q) => q.look && q.look.skin === look.skin) || {}).id || ''; const spec = F.person({ people: usual, sub, look, woman, elder: false, seed: U.hashStr('pv' + seed), wear }); spec.height = Math.min(2.6, Math.max(0.6, 1.75 * (look.height || 1))); const f = F.build(spec); F.pose(f); if (fig) drop(st, fig); fig = f; st.scene.add(f.group); canvas.style.display = 'none'; mine.style.display = ''; bar.style.display = ''; info.textContent = 'Drag to turn'; return; } catch (e) { console.warn(e); }
        if (!alive || me !== tok) return; mine.style.display = 'none'; bar.style.display = 'none'; canvas.style.display = ''; if (!old) old = new Old(canvas, info); return old.show(look); },
      dispose() { alive = false; cancelAnimationFrame(raf); if (st) { if (fig) drop(st, fig); st.r.dispose(); st.r.forceContextLoss(); } if (old) old.dispose(); },
    }; return api;
  };
  const css = document.createElement('style'); css.textContent = `.face-pic{display:inline-grid;place-items:center;width:1.9em;height:1.9em;border-radius:50%;overflow:hidden;flex:none;vertical-align:middle}.face-pic.on{box-shadow:0 0 0 1.5px #b08a3c}.face-pic img{width:100%;height:100%;display:block}.ld-row .face-pic{width:38px;height:38px}.p-ico.face-big{width:64px;height:64px;padding:0;border-radius:50%;background:none;border:0}.p-ico.face-big .face-pic{width:60px;height:60px;font-size:40px}.pp-face .face-pic{width:32px;height:32px}.pp-head .p-ico .face-pic{width:60px;height:60px}.pp-head .p-ico:has(.face-pic.on){width:64px;height:64px;padding:0;border:0;background:none;border-radius:50%}.nr-who .face-pic{width:30px;height:30px}.sp-b-who{position:absolute;right:8px;top:8px;display:flex;gap:6px}`; document.head.appendChild(css);
})(window.MA);
