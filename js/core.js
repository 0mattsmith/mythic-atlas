/* D&D Map Builder - core utilities */
'use strict';
window.MA = window.MA || {};
(function (MA) {
  // ---------- small helpers ----------
  const U = MA.util = {};
  U.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  U.lerp = (a, b, t) => a + (b - a) * t;
  U.dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
  let uidAt = 0, uidStr = '';
  U.uid = (p = 'id') => { const t = Date.now(); if (t !== uidAt) { uidAt = t; uidStr = t.toString(36); } return p + '_' + uidStr + Math.floor(Math.random() * 2176782336).toString(36).padStart(6, '0'); }; // six random letters or digits
  U.deepClone = (o) => JSON.parse(JSON.stringify(o));
  U.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  U.debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  U.fmtTime = (ts) => { const d = new Date(ts); return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); };
  U.hexToRgb = (h) => { h = (h || '#000').replace('#', ''); if (h.length === 3) h = h.split('').map((c) => c + c).join(''); const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  U.rgbToHex = (r, g, b) => '#' + [r, g, b].map((v) => U.clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
  U.shade = (hex, amt) => { const [r, g, b] = U.hexToRgb(hex); const f = amt < 0 ? 0 : 255; const t = Math.abs(amt); return U.rgbToHex(r + (f - r) * t, g + (f - g) * t, b + (f - b) * t); };
  U.mix = (h1, h2, t) => { const a = U.hexToRgb(h1), b = U.hexToRgb(h2); return U.rgbToHex(U.lerp(a[0], b[0], t), U.lerp(a[1], b[1], t), U.lerp(a[2], b[2], t)); };
  U.rgba = (hex, a) => { const [r, g, b] = U.hexToRgb(hex); return `rgba(${r},${g},${b},${a})`; };

  // ---------- deterministic random ----------
  U.hash2 = (x, y, s = 0) => { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; h = h ^ (h >>> 16); return (h >>> 0) / 4294967296; };
  U.hashStr = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  U.rng = function (seed) { let a = (typeof seed === 'string' ? U.hashStr(seed) : seed >>> 0) || 1; const r = () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; r.range = (a, b) => a + r() * (b - a); r.int = (a, b) => Math.floor(a + r() * (b - a + 1)); r.pick = (arr) => arr[Math.floor(r() * arr.length)]; r.chance = (p) => r() < p; r.weighted = (obj) => { let tot = 0; for (const k in obj) tot += obj[k]; let x = r() * tot; for (const k in obj) { x -= obj[k]; if (x <= 0) return k; } return Object.keys(obj)[0]; }; return r; };

  // ---------- value noise (seeded) ----------
  U.makeNoise = function (seed) {
    const r = U.rng(seed); const P = new Uint8Array(512); const G = new Float32Array(256);
    for (let i = 0; i < 256; i++) { P[i] = i; G[i] = r() * 2 - 1; }
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = P[i]; P[i] = P[j]; P[j] = t; }
    for (let i = 0; i < 256; i++) P[i + 256] = P[i];
    const fade = (t) => t * t * (3 - 2 * t);
    function n2(x, y) { const xi = Math.floor(x), yi = Math.floor(y); const xf = x - xi, yf = y - yi; const X = xi & 255, Y = yi & 255; const a = G[P[P[X] + Y]], b = G[P[P[X + 1] + Y]], c = G[P[P[X] + Y + 1]], d = G[P[P[X + 1] + Y + 1]]; const u = fade(xf), v = fade(yf); return (a + (b - a) * u) + ((c + (d - c) * u) - (a + (b - a) * u)) * v; }
    n2.fbm = (x, y, oct = 5, lac = 2, gain = 0.5) => { let s = 0, amp = 1, f = 1, norm = 0; for (let i = 0; i < oct; i++) { s += n2(x * f, y * f) * amp; norm += amp; amp *= gain; f *= lac; } return s / norm; };
    return n2;
  };

  // ---------- geometry ----------
  const G = MA.geom = {};
  G.distToSeg = (px, py, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay; const l2 = dx * dx + dy * dy; let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; return Math.hypot(px - (ax + t * dx), py - (ay + t * dy)); };
  // is any part of the line closer than r? The same answer as distToPolyline(...) < r, but quick: stretches far away are passed over
  G.nearLine = (px, py, pts, r) => { const n = pts.length; if (n === 1) return Math.hypot(px - pts[0][0], py - pts[0][1]) < r; const x0 = px - r, x1 = px + r, y0 = py - r, y1 = py + r; for (let i = 1; i < n; i++) { const a = pts[i - 1], b = pts[i]; if ((a[0] < x0 && b[0] < x0) || (a[0] > x1 && b[0] > x1) || (a[1] < y0 && b[1] < y0) || (a[1] > y1 && b[1] > y1)) continue; if (G.distToSeg(px, py, a[0], a[1], b[0], b[1]) < r) return true; } return false; };
  // the nearest stretch is found by squares, and only stretches that may be the nearest get the exact (slow) length
  G.distToPolyline = (px, py, pts, closed) => { const n = pts.length; if (n === 1) return Math.hypot(px - pts[0][0], py - pts[0][1]); let m = Infinity, top = Infinity; const to = closed && n > 2 ? n : n - 1;
    for (let i = 0; i < to; i++) { const a = pts[i], b = pts[i + 1 === n ? 0 : i + 1], ax = a[0], ay = a[1], dx = b[0] - ax, dy = b[1] - ay, l2 = dx * dx + dy * dy; let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = px - (ax + t * dx), ey = py - (ay + t * dy); if (ex * ex + ey * ey > top) continue; const d = Math.hypot(ex, ey); if (!(d >= m)) { m = d; top = d * d * (1 + 1e-9); } }
    return m; };
  G.pointInPoly = (x, y, pts) => { let ins = false; const n = pts.length; if (!n) return ins; let q = pts[n - 1], up = q[1] > y; for (let i = 0; i < n; i++) { const p = pts[i], u = p[1] > y; if (u !== up) { const xi = p[0], yi = p[1]; if (x < (q[0] - xi) * (y - yi) / (q[1] - yi) + xi) ins = !ins; up = u; } q = p; } return ins; };
  // The same two questions, asked many times of one shape that stays as it is: its edges are sorted into rows first, so each
  // question looks at a few of them. The answers are exactly those of pointInPoly(x, y, pts) and nearLine(x, y, pts, r).
  const rowsOf = (pts, closed) => { const n = pts.length; let lo = Infinity, hi = -Infinity; for (const p of pts) { if (p[1] < lo) lo = p[1]; if (p[1] > hi) hi = p[1]; } const N = Math.max(1, Math.min(256, n >> 2)), k = hi > lo ? N / (hi - lo) : 0, R = Array.from({ length: N }, () => []), row = (y) => { const i = Math.floor((y - lo) * k); return i < 0 ? 0 : i >= N ? N - 1 : i; };
    for (let i = closed ? 0 : 1; i < n; i++) { const a = pts[i ? i - 1 : n - 1], b = pts[i], r0 = row(Math.min(a[1], b[1])), r1 = row(Math.max(a[1], b[1])); for (let r = r0; r <= r1; r++) R[r].push(a[0], a[1], b[0], b[1]); } return { R: R.map((q) => Float64Array.from(q)), row, lo, hi }; };
  G.insideOf = (pts) => { if (pts.length < 16) return (x, y) => G.pointInPoly(x, y, pts); const { R, row, lo, hi } = rowsOf(pts, true); return (x, y) => { if (y < lo || y >= hi) return false; const q = R[row(y)]; let ins = false; for (let i = 0; i < q.length; i += 4) { const yj = q[i + 1], yi = q[i + 3]; if ((yi > y) !== (yj > y) && x < (q[i] - q[i + 2]) * (y - yi) / (yj - yi) + q[i + 2]) ins = !ins; } return ins; }; };
  G.nearTo = (pts) => { if (pts.length < 16) return (x, y, r) => G.nearLine(x, y, pts, r); const { R, row, lo, hi } = rowsOf(pts, false); return (x, y, r) => { const x0 = x - r, x1 = x + r, y0 = y - r, y1 = y + r; if (y1 < lo || y0 > hi) return false; for (let i = row(y0), e = row(y1); i <= e; i++) { const q = R[i]; for (let j = 0; j < q.length; j += 4) { const ax = q[j], ay = q[j + 1], bx = q[j + 2], by = q[j + 3]; if ((ax < x0 && bx < x0) || (ax > x1 && bx > x1) || (ay < y0 && by < y0) || (ay > y1 && by > y1)) continue; if (G.distToSeg(x, y, ax, ay, bx, by) < r) return true; } } return false; }; };
  const corners = (o, w, h) => { const c = Math.cos(o.rot || 0), s = Math.sin(o.rot || 0), hw = w / 2, hh = h / 2, X = o.x, Y = o.y; return [[X + -hw * c - -hh * s, Y + -hw * s + -hh * c], [X + hw * c - -hh * s, Y + hw * s + -hh * c], [X + hw * c - hh * s, Y + hw * s + hh * c], [X + -hw * c - hh * s, Y + -hw * s + hh * c]]; };
  G.rectCorners = (o) => corners(o, o.w, o.h);
  G.pointInRect = (px, py, o, pad = 0) => { const c = Math.cos(-(o.rot || 0)), s = Math.sin(-(o.rot || 0)); const dx = px - o.x, dy = py - o.y; const lx = dx * c - dy * s, ly = dx * s + dy * c; return Math.abs(lx) <= o.w / 2 + pad && Math.abs(ly) <= o.h / 2 + pad; };
  G.toLocal = (px, py, o) => { const c = Math.cos(-(o.rot || 0)), s = Math.sin(-(o.rot || 0)); const dx = px - o.x, dy = py - o.y; return [dx * c - dy * s, dx * s + dy * c]; };
  G.rectsOverlap = (a, b, pad = 0) => { // SAT on oriented rects
    { const far = (Math.abs(a.w) + Math.abs(a.h) + Math.abs(b.w) + Math.abs(b.h)) / 2 + Math.abs(pad) * 4 + 1; if (Math.abs(a.x - b.x) > far || Math.abs(a.y - b.y) > far) return false; } // nowhere near each other
    const A = corners(a, a.w + pad * 2, a.h + pad * 2), B = corners(b, b.w + pad * 2, b.h + pad * 2);
    for (const poly of [A, B]) for (let i = 0; i < 4; i++) { const p1 = poly[i], p2 = poly[(i + 1) % 4]; const nx = p2[1] - p1[1], ny = p1[0] - p2[0]; let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity; for (let j = 0; j < 4; j++) { const d = A[j][0] * nx + A[j][1] * ny, e = B[j][0] * nx + B[j][1] * ny; if (d < minA) minA = d; if (d > maxA) maxA = d; if (e < minB) minB = e; if (e > maxB) maxB = e; } if (maxA < minB || maxB < minA) return false; }
    return true;
  };
  G.simplify = (pts, tol) => { // Douglas-Peucker
    if (pts.length < 3) return pts.slice();
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1; const st = [[0, pts.length - 1]];
    while (st.length) { const [a, b] = st.pop(); let md = 0, mi = -1; for (let i = a + 1; i < b; i++) { const d = G.distToSeg(pts[i][0], pts[i][1], pts[a][0], pts[a][1], pts[b][0], pts[b][1]); if (d > md) { md = d; mi = i; } } if (md > tol && mi > 0) { keep[mi] = 1; st.push([a, mi], [mi, b]); } }
    return pts.filter((_, i) => keep[i]);
  };
  G.polylineLength = (pts) => { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return L; };
  G.segIntersect = (p1, p2, p3, p4) => { const d = (p2[0] - p1[0]) * (p4[1] - p3[1]) - (p2[1] - p1[1]) * (p4[0] - p3[0]); if (!d) return null; const t = ((p3[0] - p1[0]) * (p4[1] - p3[1]) - (p3[1] - p1[1]) * (p4[0] - p3[0])) / d; const u = ((p3[0] - p1[0]) * (p2[1] - p1[1]) - (p3[1] - p1[1]) * (p2[0] - p1[0])) / d; if (t < 0 || t > 1 || u < 0 || u > 1) return null; return [p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1]), t, u]; };
  // trace a smooth path through points (quadratic midpoints)
  G.smoothPath = (ctx, pts, closed) => {
    const n = pts.length; if (n < 2) return;
    if (n === 2) { ctx.moveTo(pts[0][0], pts[0][1]); ctx.lineTo(pts[1][0], pts[1][1]); if (closed) ctx.closePath(); return; }
    if (closed) { const m0 = [(pts[n - 1][0] + pts[0][0]) / 2, (pts[n - 1][1] + pts[0][1]) / 2]; ctx.moveTo(m0[0], m0[1]); for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); } ctx.closePath(); return; }
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < n - 1; i++) { const p = pts[i], q = pts[i + 1]; ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); }
    ctx.lineTo(pts[n - 1][0], pts[n - 1][1]);
  };

  // ---------- icons ----------
  const ICON_CACHE = {};
  MA.icon = {
    svg(name, cls = '') { const ds = (window.GAME_ICONS || {})[name]; if (!ds) return ''; return `<svg class="gi ${cls}" viewBox="0 0 512 512" aria-hidden="true">${ds.map((d) => `<path d="${d}"/>`).join('')}</svg>`; },
    paths(name) { if (!ICON_CACHE[name]) { const ds = (window.GAME_ICONS || {})[name] || []; ICON_CACHE[name] = ds.map((d) => new Path2D(d)); } return ICON_CACHE[name]; },
    // draw icon centred at x,y with given size (in current ctx units)
    draw(ctx, name, x, y, size, color) { const ps = this.paths(name); if (!ps.length) return; ctx.save(); ctx.translate(x - size / 2, y - size / 2); ctx.scale(size / 512, size / 512); ctx.fillStyle = color || '#000'; for (const p of ps) ctx.fill(p); ctx.restore(); },
  };

  // ---------- names ----------
  const N = MA.names = {};
  const syl1 = ['Ald', 'Bar', 'Cal', 'Dun', 'Eld', 'Fen', 'Gal', 'Har', 'Ith', 'Kar', 'Lor', 'Mor', 'Nor', 'Oak', 'Pel', 'Quel', 'Ral', 'Sil', 'Thal', 'Ul', 'Val', 'Wen', 'Yr', 'Zar', 'Brin', 'Cor', 'Dra', 'Ash', 'Glen', 'Hollow', 'Iron', 'Raven', 'Stone', 'Thorn', 'Wolf', 'Black', 'Grey', 'Red', 'White', 'Elm', 'Frost', 'Gold', 'Mist', 'Storm', 'Sun', 'Briar', 'Kings', 'Mill', 'Wyn', 'Ember'];
  const syl2 = ['a', 'e', 'i', 'o', 'u', 'ae', 'ia', 'or', 'en', 'an', 'ar', 'el', 'is', 'on', ''];
  const syl3 = ['ford', 'haven', 'mere', 'wick', 'ton', 'dale', 'gard', 'holm', 'stead', 'bury', 'field', 'march', 'moor', 'reach', 'spire', 'watch', 'fall', 'keep', 'brook', 'crest', 'gate', 'hold', 'port', 'vale', 'wood', 'ridge', 'barrow', 'thorpe', 'mouth', 'cross', 'helm', 'by', 'mar', 'dor', 'ros', 'ria', 'lin', 'nor'];
  N.place = (r) => { let s = r.pick(syl1); if (r.chance(0.35)) s += r.pick(syl2); s += r.pick(syl3); return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase(); };
  N.kingdom = (r) => r.pick(['Kingdom of ', 'Duchy of ', 'Realm of ', 'The ', 'Empire of ', 'Principality of ', 'Free Lands of ']) + N.place(r) + (r.chance(0.3) ? ' ' + r.pick(['Reach', 'Marches', 'Wilds', 'Dominion']) : '');
  N.sea = (r) => r.pick(['The ', 'Sea of ', 'Gulf of ', 'Bay of ', 'The Sunken ', 'The Whispering ']) + N.place(r) + (r.chance(0.5) ? ' ' + r.pick(['Sea', 'Deep', 'Waters', 'Expanse']) : '');
  const first = ['Aldric', 'Brena', 'Cedric', 'Dara', 'Edwin', 'Fiona', 'Garrick', 'Hilda', 'Ivor', 'Jora', 'Kael', 'Lyra', 'Magnus', 'Nessa', 'Osric', 'Petra', 'Quinn', 'Rowan', 'Sabine', 'Tobias', 'Ulric', 'Vera', 'Wendel', 'Yara', 'Bram', 'Elowen', 'Finn', 'Greta', 'Hamish', 'Isolde', 'Jasper', 'Mirela', 'Orla', 'Silas', 'Thea', 'Torvin', 'Agnes', 'Borin', 'Celia', 'Dunstan'];
  const last = ['Ashdown', 'Blackwood', 'Copperpot', 'Dunmore', 'Emberly', 'Fairwind', 'Greaves', 'Hollowell', 'Ironfoot', 'Kettleburn', 'Longbarrow', 'Mossbrook', 'Oakheart', 'Pennywhistle', 'Quickwater', 'Ravenscar', 'Stonebridge', 'Thistledown', 'Underhill', 'Whitlock', 'Yarrow', 'Brightmantle', 'Coldiron', 'Deepdelve', 'Fletcher', 'Mercer', 'Smith', 'Thatcher', 'Wainwright', 'Miller'];
  N.person = (r) => r.pick(first) + ' ' + r.pick(last);
  const adj = ['Gilded', 'Prancing', 'Rusty', 'Sleeping', 'Drunken', 'Laughing', 'Golden', 'Silver', 'Crooked', 'Merry', 'Wandering', 'Jolly', 'Wicked', 'Howling', 'Salty', 'Red', 'Black', 'Lucky', 'Weary', 'Bold'];
  const noun = ['Boar', 'Griffin', 'Dragon', 'Flagon', 'Stag', 'Lantern', 'Mermaid', 'Goblet', 'Anvil', 'Raven', 'Pony', 'Wyvern', 'Barrel', 'Owl', 'Crown', 'Sword', 'Hound', 'Kraken', 'Unicorn', 'Badger'];
  N.tavern = (r) => 'The ' + r.pick(adj) + ' ' + r.pick(noun);

  // ---------- DOM helpers / modal / toast ----------
  const D = MA.dom = {};
  D.$ = (s, el = document) => el.querySelector(s);
  D.$$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  D.h = (tag, attrs = {}, ...kids) => { const el = document.createElement(tag); for (const k in attrs) { const v = attrs[k]; if (v == null || v === false) continue; if (k === 'class') el.className = v; else if (k === 'html') el.innerHTML = v; else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v); else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v); } for (const c of kids.flat()) { if (c == null || c === false) continue; el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); } return el; };
  D.toast = (msg, kind = 'info', ms = 2600) => { const box = D.$('#toasts'); for (const o of Array.from(box.children)) if (o.textContent === msg) o.remove(); while (box.children.length >= 2) box.firstChild.remove(); const t = D.h('div', { class: 'toast ' + kind }, msg); box.appendChild(t); setTimeout(() => t.classList.add('show'), 10); setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 400); }, ms); };
  // modal: returns promise resolving to button value
  D.modal = ({ title, body, buttons = [{ label: 'OK', value: true, primary: true }], wide = false, onOpen }) => new Promise((resolve) => {
    const back = D.h('div', { class: 'modal-back' });
    const box = D.h('div', { class: 'modal' + (wide ? ' wide' : '') });
    const close = (v) => { back.remove(); document.removeEventListener('keydown', key, true); resolve(v); };
    const key = (e) => { if (e.key === 'Escape' && [...document.querySelectorAll('.modal-back')].pop() === back) { e.stopPropagation(); close(null); } };
    box.appendChild(D.h('div', { class: 'modal-title' }, title || ''));
    const b = D.h('div', { class: 'modal-body' }); if (typeof body === 'string') b.innerHTML = body; else if (body) b.appendChild(body); box.appendChild(b);
    const bar = D.h('div', { class: 'modal-buttons' });
    for (const bt of buttons) bar.appendChild(D.h('button', { class: 'btn' + (bt.primary ? ' primary' : '') + (bt.danger ? ' danger' : ''), onclick: () => close(typeof bt.value === 'function' ? bt.value(box) : bt.value) }, bt.label));
    box.appendChild(bar); back.appendChild(box); document.body.appendChild(back);
    back.addEventListener('mousedown', (e) => { if (e.target === back) close(null); });
    document.addEventListener('keydown', key, true);
    if (onOpen) onOpen(box, close);
    const inp = box.querySelector('input,textarea,select'); if (inp) setTimeout(() => inp.focus(), 30);
  });
  D.confirm = (title, msg, okLabel = 'Delete') => D.modal({ title, body: `<p>${U.esc(msg)}</p>`, buttons: [{ label: 'Cancel', value: false }, { label: okLabel, value: true, danger: true }] });
  D.prompt = (title, label, value = '') => D.modal({ title, body: `<label class="fld"><span>${U.esc(label)}</span><input type="text" class="prompt-input" value="${U.esc(value)}"></label>`, buttons: [{ label: 'Cancel', value: null }, { label: 'OK', primary: true, value: (box) => box.querySelector('.prompt-input').value }], onOpen: (box, close) => { const i = box.querySelector('.prompt-input'); i.addEventListener('keydown', (e) => { if (e.key === 'Enter') close(i.value); }); setTimeout(() => i.select(), 40); } });

  // ---------- undo / redo history (snapshot based) ----------
  class History {
    constructor(getSnap, applySnap, limit = 80) { this.getSnap = getSnap; this.applySnap = applySnap; this.limit = limit; this.undoStack = []; this.redoStack = []; }
    checkpoint() { const s = this.getSnap(); const last = this.undoStack[this.undoStack.length - 1]; if (last && this.same(last, s)) return; this.undoStack.push(s); if (this.undoStack.length > this.limit) this.undoStack.shift(); this.redoStack.length = 0; MA.app && MA.app.updateUndoButtons(); }
    same(a, b) { if (typeof a === 'string') return a === b; return a.vec === b.vec && a.terrain === b.terrain && a.elev === b.elev; }
    undo() { if (!this.undoStack.length) return false; const cur = this.getSnap(); let s = this.undoStack.pop(); while (s && this.same(s, cur) && this.undoStack.length) s = this.undoStack.pop(); if (!s || this.same(s, cur)) return false; this.redoStack.push(cur); this.applySnap(s); return true; }
    redo() { if (!this.redoStack.length) return false; const cur = this.getSnap(); const s = this.redoStack.pop(); this.undoStack.push(cur); this.applySnap(s); return true; }
    clear() { this.undoStack.length = 0; this.redoStack.length = 0; }
  }
  MA.History = History;
})(window.MA);
