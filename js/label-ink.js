// The outline and the shadow of the lettering on a map. Loaded right after label-turn.js.
//   Every name and label has them by itself, chosen from the colours of the map behind it: faint on calm, pale ground, stronger over
//   forest, mountains or deep water. The lettering keeps its own colour. What the user picks for a name always wins, and is kept in
//   o.ink, which is only there once changed:
//   ink.o   'own' or 'none' for the outline (missing: automatic)    ink.oc colour   ink.ow thickness, share of the letter size   ink.oa strength
//   ink.s   'own' or 'none' for the shadow (missing: automatic)     ink.sc colour   ink.sb softness   ink.sa strength   ink.sd distance
//   world.settings.labelInk === false: automatic is off for the world, and names look as they did before
//   MA.draw.text, the curved and river lettering in carto.js and the stacked letters call D.under before they fill the letters
(function (MA) {
  'use strict';
  const U = MA.util, D = MA.draw, UI = MA.ui, h = MA.dom.h; const LI = MA.LabelInk = {};
  const OWN = { oc: '#fff6df', ow: 0.14, oa: 0.8, sc: '#1c120a', sb: 0.22, sa: 0.6, sd: 0.06 };

  // ---------------------------------------------------------------- colours
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }, LIN = Array.from({ length: 256 }, (_, i) => lin(i));
  const lum = (c) => 0.2126 * LIN[c[0] | 0] + 0.7152 * LIN[c[1] | 0] + 0.0722 * LIN[c[2] | 0], ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const blend = (a, b, t) => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)), css = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${Math.round(a * 1000) / 1000})`;
  const rgb = (s) => { if (s[0] === '#') return U.hexToRgb(s); const m = String(s).match(/[\d.]+/g); return m && m.length > 2 ? m.slice(0, 3).map(Number) : [42, 29, 16]; };

  // ---------------------------------------------------------------- what is behind the lettering
  // A small copy of the painted map, one dot for each cell or so, read again only after the map was repainted
  const comp = MA.WorldRenderer && MA.WorldRenderer.prototype; if (comp) { const base = comp.composite; comp.composite = function (...a) { this.inkV = (this.inkV || 0) + 1; return base.apply(this, a); }; }
  const small = (R) => {
    if (!R.mips) return null; const had = R.inkMap, now = performance.now(); if (had && had.v === R.inkV) return had;
    if (had && now - had.t < 350) { if (!R.inkWait) R.inkWait = setTimeout(() => { R.inkWait = 0; if (MA.app && MA.app.ed && MA.app.ed.renderer === R) MA.app.requestRender(); }, 360); return had; }
    const k = Math.min(1, 512 / Math.max(R.W, R.H)), W = Math.max(1, Math.round(R.W * k)), H = Math.max(1, Math.round(R.H * k)), c = had ? had.c : document.createElement('canvas'); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const x = had && had.x || c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(R.mips[1].c, 0, 0, W, H); return (R.inkMap = { v: R.inkV, t: now, c, x, W, H, k, d: x.getImageData(0, 0, W, H).data });
  };
  // the map being drawn right now: { at(x, y) -> colour, night }. Nothing in settlements and rooms, where names follow only their own colour
  let scene = null, owner = null, frame = null;
  const sceneOf = (ed) => {
    if (ed.world.settings.labelInk === false) return { off: true }; const L = ed.layers, th = ed.renderer.theme, m = L.terrain !== false && small(ed.renderer), flat = rgb(th.paper || '#efe0b9');
    return { night: ed.app.night, at: m ? (x, y) => { const i = (U.clamp(y * m.k | 0, 0, m.H - 1) * m.W + U.clamp(x * m.k | 0, 0, m.W - 1)) * 4; return [m.d[i], m.d[i + 1], m.d[i + 2]]; } : () => flat };
  };
  const during = (o, k) => { const base = o[k]; o[k] = function (...a) { const was = scene; try { scene = sceneOf(this); } catch (e) { scene = null; console.error(e); } const t = LI.time(k === 'render' && !(a[1] && a[1].export) && MA.app && this === MA.app.worldEd ? 14 : 1e9); try { return base.apply(this, a); } finally { scene = was; LI.time(t); } }; };
  for (const k of ['render', 'renderOverlay']) during(MA.WorldEditor.prototype, k);

  // remember whose name is being written, and the way the map lies on the canvas
  for (const k of ['text', 'textPath']) { const base = D[k]; D[k] = function (ctx, t, a, b, c) { const opt = k === 'text' ? c : b, o = opt && (opt.ink || opt.turn); if (!o || !t) return base(ctx, t, a, b, c); const w0 = owner, f0 = frame; if (o !== owner) frame = ctx.getTransform(); owner = o; try { return base(ctx, t, a, b, c); } finally { owner = w0; frame = f0; } }; }

  // How the lettering stands out at one spot. [colour, need]: need 0 (reads well by itself) to 1
  const spot = (bg, x, y, ux, uy, r, text, seen, pale) => {
    const px = -uy, py = ux; let s = [0, 0, 0], n = 0, a = 0, b = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const c = bg.at(x + (ux * i + px * j) * r, y + (uy * i + py * j) * r), v = Math.cbrt(lum(c)); s = [s[0] + c[0], s[1] + c[1], s[2] + c[2]]; a += v; b += v * v; n++; }
    s = s.map((v) => v / n); const rough = Math.sqrt(Math.max(0, b / n - (a / n) ** 2)); if (bg.night && owner && !owner.text) s = [s[0] * 0.24, s[1] * 0.29, s[2] * 0.48];
    const need = Math.max(U.clamp((9 - ratio(seen, lum(s))) / 5, 0, 1), U.clamp((rough - 0.02) / 0.07, 0, 1) * 0.9); return [blend(s, pale ? [255, 247, 224] : [18, 12, 8], 0.84), need];
  };

  // ---------------------------------------------------------------- shadows: painted once, kept, and laid under the letters
  let left = 1e9, again = 0; const sizes = new Map(), later = () => { if (!again) again = setTimeout(() => { again = 0; const a = MA.app; if (a && a.mode === 'world') a.requestRender(); }, 120); }; LI.time = (ms) => { const was = left; left = ms; return was; };
  const kept = new Map(); if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => kept.clear());
  // runs in shares of the letter size, so one picture serves every zoom. paint: colour at x (a gradient) or one colour
  const picture = (font, size, runs, box, blur, fat, stops, px, space, align) => {
    const w = box[2] - box[0], hh = box[3] - box[1]; let k = 8; while (k < px && k * 1.5 * Math.max(w, hh) < 1400) k *= 1.5; k = Math.min(k, MA.Speed.light() ? 27 : 96); // dots for one letter height
    const key = [font, space, align, Math.round(k), blur, fat, stops.join(), runs.map((r) => [r.t, r.x.toFixed(2), r.y.toFixed(2), r.a.toFixed(2)].join()).join('|')].join('~'); let p = kept.get(key); if (p) { kept.delete(key); kept.set(key, p); return p; }
    // Many names at a new size at once would stop everything for a moment. So each picture of the screen has a little time for new shadows;
    // after that a softer one from another size serves until the next picture
    const any = key.replace('~' + Math.round(k) + '~', '~'), t0 = performance.now(); if (left <= 0) { const o = sizes.get(any); later(); if (o && kept.has(o)) return kept.get(o); k = Math.min(k, 12); return paintIt(k); }
    p = paintIt(k); left -= performance.now() - t0; sizes.set(any, key); kept.set(key, p); if (kept.size > 160) kept.delete(kept.keys().next().value); if (sizes.size > 600) sizes.clear(); return p;
    function paintIt(k) {
    const mk = () => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w * k)); c.height = Math.max(1, Math.ceil(hh * k)); return c; }; const A = mk(), a = A.getContext('2d'), B = mk(), b = B.getContext('2d');
    a.scale(k, k); a.translate(-box[0], -box[1]); a.scale(1 / size, 1 / size); a.font = font; a.textAlign = align; a.textBaseline = 'middle'; if ('letterSpacing' in a) a.letterSpacing = space * size + 'px'; a.lineJoin = 'round'; a.lineWidth = fat * size;
    for (const r of runs) { a.save(); a.translate(r.x * size, r.y * size); a.rotate(r.a); a.fillText(r.t, 0, 0); if (fat) a.strokeText(r.t, 0, 0); a.restore(); }
    if (blur > 0) b.filter = `blur(${(blur * k).toFixed(2)}px)`; b.drawImage(A, 0, 0); b.filter = 'none'; b.globalCompositeOperation = 'source-in';
    if (stops.length > 1) { const g = b.createLinearGradient(0, 0, B.width, 0); stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c)); b.fillStyle = g; } else b.fillStyle = stops[0]; b.fillRect(0, 0, B.width, B.height);
    A.width = A.height = 0; return { c: B }; }
  };

  // ---------------------------------------------------------------- drawing what lies under the letters
  // runs: [{ t, x, y, a }] in the lettering's own frame, its font already set. Returns false when this lettering is not ours to change
  D.under = (ctx, opt, runs) => {
    const o = owner; if (!o) return false; const ink = o.ink || {}, own = ink.o || ink.s, bg = scene && !scene.off ? scene : null; if (!own && !bg) return false;
    const { size, halo = 'rgba(240,226,190,0.9)', haloW = 0.22 } = opt, big = !!o.text && (o.style === 'region' || o.style === 'water'), text = rgb(opt.color || '#2a1d10'), pale = lum(text) < 0.18, one = runs.length === 1, align = one ? opt.align || 'center' : 'center';
    // how far the lettering reaches, and the way it lies on the map
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const r of runs) { const w = one ? ctx.measureText(r.t).width : size * 0.9, l = one && align === 'left' ? 0 : one && align === 'right' ? w : w / 2; x0 = Math.min(x0, r.x - l); x1 = Math.max(x1, r.x - l + w); y0 = Math.min(y0, r.y - size * 0.62); y1 = Math.max(y1, r.y + size * 0.62); }
    const now = ctx.getTransform(), m = frame.inverse().multiply(now), dots = Math.hypot(now.a, now.b), at = (x, y) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f];
    let look = null; if (bg && (!ink.o || !ink.s)) {
      const seen = lum(text), n = one ? U.clamp(Math.round((x1 - x0) / size), 2, 12) : runs.length, raw = []; for (let i = 0; i < n; i++) { const [x, y] = one ? at(x0 + (x1 - x0) * (i + 0.5) / n, runs[0].y) : at(runs[i].x, runs[i].y); raw.push(spot(bg, x, y, m.a, m.b, size * 0.42, text, seen, pale)); }
      // neighbours share, so that the change from sea to land is gradual
      look = raw.map((_, i) => { const p = raw[Math.max(0, i - 1)], q = raw[i], r = raw[Math.min(n - 1, i + 1)]; return [blend(blend(p[0], r[0], 0.5), q[0], 0.5), (p[1] + 2 * q[1] + r[1]) / 4]; });
    }
    const avg = look ? look.reduce((s, q) => s + q[1], 0) / look.length : 0;

    // the shadow first
    let sh = null; if (ink.s === 'own') { const v = (k) => (ink[k] == null ? OWN[k] : ink[k]); sh = { blur: v('sb') * 0.5, fat: 0.06 + v('sb') * 0.3, d: v('sd'), stops: [ink.sc || OWN.sc], a: v('sa') }; }
    else if (!ink.s && big && look) sh = { blur: 0.16, fat: 0.3, d: 0, a: 1, stops: look.map(([c, q]) => css(c, 0.08 + Math.round(q * 12) / 12 * 0.75)) };
    if (sh && sh.a > 0) {
      const pad = sh.blur * 3 + sh.fat, box = [x0 / size - pad, y0 / size - pad, x1 / size + pad, y1 / size + pad], p = picture(ctx.font, size, runs.map((r) => ({ t: r.t, x: r.x / size - box[0], y: r.y / size - box[1], a: r.a || 0 })), [0, 0, box[2] - box[0], box[3] - box[1]], sh.blur, sh.fat, sh.stops, size * dots, one ? opt.spacing || 0 : 0, align);
      const t = Math.atan2(m.b, m.a) - Math.PI / 4, d = sh.d * size * Math.SQRT2; ctx.save(); ctx.globalAlpha *= sh.a; ctx.imageSmoothingEnabled = true; ctx.drawImage(p.c, box[0] * size + Math.cos(t) * d, box[1] * size - Math.sin(t) * d, (box[2] - box[0]) * size, (box[3] - box[1]) * size); ctx.restore();
    }

    // then the outline
    ctx.save(); ctx.lineJoin = 'round'; let on = true;
    const trace = (paint) => { for (let i = 0; i < runs.length; i++) { const r = runs[i]; if (paint) ctx.strokeStyle = paint(i); if (r.x || r.y || r.a) { ctx.save(); ctx.translate(r.x, r.y); ctx.rotate(r.a || 0); ctx.strokeText(r.t, 0, 0); ctx.restore(); } else ctx.strokeText(r.t, 0, 0); } };
    if (ink.o === 'none') on = false;
    else if (ink.o === 'own') { ctx.strokeStyle = U.rgba(ink.oc || OWN.oc, ink.oa == null ? OWN.oa : ink.oa); ctx.lineWidth = size * (ink.ow == null ? OWN.ow : ink.ow) * 2; }
    else if (look) {
      const w0 = o.style === 'region' && o.text ? 0.12 : big ? 0.18 : haloW, c = look.map(([q, n]) => css(q, big ? 0.2 + 0.55 * n : 0.6 + 0.35 * n)); ctx.lineWidth = size * w0 * (0.85 + 0.25 * avg);
      if (one) { const g = ctx.createLinearGradient(x0, 0, x1, 0); c.forEach((q, i) => g.addColorStop((i + 0.5) / c.length, q)); ctx.strokeStyle = g; } else { trace((i) => c[i]); on = false; }
    } else if (halo) { ctx.strokeStyle = halo; ctx.lineWidth = size * haloW; } else on = false;
    if (on) trace(); ctx.restore();
    if (look && !ink.o && opt.alpha < 1) ctx.globalAlpha = Math.min(1, ctx.globalAlpha * (1 + 0.32 * avg)); // see-through lettering fills in a little where it is hard to read
    return true;
  };

  // ---------------------------------------------------------------- the controls
  const redraw = () => MA.app.requestRender(), can = (ed, m) => MA.LabelTurn.can(ed, m.type, m.o) && !(m.type === 'obj' && ed.kind === 'cave' && m.o.type === 'ore' && !m.o.name);
  // always a new object: undo keeps the old one
  const put = (list, set) => { for (const { o } of list) { const v = Object.assign({}, o.ink, set); for (const k in v) if (v[k] == null || v[k] === '') delete v[k]; if (!v.o) for (const k of ['oc', 'ow', 'oa']) delete v[k]; if (!v.s) for (const k of ['sc', 'sb', 'sa', 'sd']) delete v[k]; if (Object.keys(v).length) o.ink = v; else delete o.ink; } };
  const KINDS = { region: 'kingdom and region', water: 'sea and water', place: 'place' };
  LI.panel = (ed, list) => {
    list = list.filter((m) => can(ed, m)); if (!list.length) return null; const o = list[0].o, v = o.ink || {}, get = (k) => { const q = (o.ink || {})[k]; return q == null ? OWN[k] : q; }, pct = (x) => Math.round(x * 100) + '%';
    const off = ed.kind === 'world' && ed.world.settings.labelInk === false, auto = off ? 'As the map style has it' : ed.kind === 'world' ? 'Automatic, to suit the map behind it' : 'Automatic';
    const f = (k, label, more) => Object.assign({ label, get: () => get(k), set: (_, x) => put(list, { [k]: x }) }, more), slide = (k, label, max, fmt) => f(k, label, { type: 'range', min: 0, max, step: 0.01, fmt });
    const pick = (k, label) => ({ label, type: 'select', opts: [['', auto], ['own', 'My own colour'], ['none', 'None']], get: () => (o.ink || {})[k] || '', set: (_, x) => put(list, { [k]: x }), refresh: true });
    const box = h('div', { class: 'li-box' }, h('div', { class: 'form-h' }, 'Outline and shadow' + (list.length > 1 ? ` (${list.length} names)` : '')));
    box.appendChild(UI.form({}, [pick('o', 'Outline')].concat(v.o === 'own' ? [f('oc', 'Outline colour', { type: 'color' }), slide('ow', 'Thickness', 0.3, (x) => pct(x / 0.3)), slide('oa', 'Outline strength', 1, pct)] : [], [pick('s', 'Shadow')], v.s === 'own' ? [f('sc', 'Shadow colour', { type: 'color' }), slide('sb', 'Softness', 0.6, (x) => pct(x / 0.6)), slide('sa', 'Shadow strength', 1, pct), slide('sd', 'Distance', 0.3, (x) => (x ? pct(x / 0.3) : 'straight behind'))] : []), redraw));
    // the same look for every label of this kind
    const kind = ed.kind === 'world' && list.length === 1 && list[0].type === 'label' && KINDS[o.style], same = kind ? ed.world.labels.filter((l) => l !== o && l.style === o.style) : [];
    const step = (g) => () => { ed.checkpoint(); g(); MA.app.changed(); redraw(); UI.refreshPanel(); };
    box.appendChild(UI.buttons([same.length ? { label: `Use for all ${kind} names`, title: 'Gives every name of this kind the same outline and shadow', action: step(() => { for (const l of same) if (o.ink) l.ink = Object.assign({}, o.ink); else delete l.ink; }) } : null, list.some((m) => m.o.ink) ? { label: 'Back to automatic', action: step(() => { for (const m of list) delete m.o.ink; }) } : null])); return box;
  };
  const props = UI.propsPanel; UI.propsPanel = function (ed, ...a) {
    const el = props.call(this, ed, ...a); try { if (!el || (ed.multiList && ed.multiList())) return el; const o = ed && ed.sel && ed.getSel(), box = o && LI.panel(ed, [{ type: ed.sel.type, o }]); if (box) { const t = el.querySelector('.lt-box'); if (t) t.after(box); else el.appendChild(box); } } catch (e) { console.error(e); } return el;
  };
  const map = UI.settingsPanel; UI.settingsPanel = function (ed, ...a) {
    const el = map.call(this, ed, ...a); try { if (ed && ed.kind === 'world') { const at = [...el.querySelectorAll('.form-h')].find((q) => /Grid/.test(q.textContent)), box = h('div', {}, h('div', { class: 'form-h' }, 'Names'), UI.form(ed.world.settings, [{ label: 'Names adapt to the map behind them', type: 'checkbox', get: (s) => s.labelInk !== false, set: (s, on) => { if (on) delete s.labelInk; else s.labelInk = false; }, noHistory: true }], redraw)); if (at) at.before(box); else el.appendChild(box); } } catch (e) { console.error(e); } return el;
  };
})(window.MA);
