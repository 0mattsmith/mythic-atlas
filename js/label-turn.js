// Turning the lettering on a map: any angle, straight down, straight up, or letters stacked one under another.
// Loaded right after carto.js, so everything that writes with MA.draw.text or MA.draw.textPath goes through here.
//   Labels keep their turn where it always was: angle (world) or rot (settlements, interiors, caves), plus curve, plus stack: true.
//   Names that belong to something (a settlement, marker, building, road, river, district…) keep it in o.nm, which is only there once changed:
//   nm.a     angle in radians. Missing: the usual way (level, or along the road or river)
//   nm.stack letters stacked     nm.curve bend, -1..1     nm.side '', 'above', 'left', 'right', 'over' (missing: below; a settlement picks a free side)
//   nm.at    place along a road or river, 0..1            nm.flip the other bank or side of the road
(function (MA) {
  'use strict';
  const U = MA.util, dom = MA.dom, D = MA.draw, UI = MA.ui, h = dom.h; const LT = MA.LabelTurn = {}; const PI = Math.PI, DEG = PI / 180;

  // ---------------------------------------------------------------- measuring
  const pen = document.createElement('canvas').getContext('2d'); // measured at 100 px: small sizes are rounded by the browser
  const fontAt = (q, size) => `${q.italic ? 'italic ' : ''}${q.weight ? q.weight + ' ' : ''}${size}px "${q.font || 'MedievalSharp'}", serif`;
  const wide = (t, q) => { pen.font = fontAt(q, 100); return pen.measureText(t).width * q.size / 100; };
  const steps = (t, q) => { const st = q.size * (1 + (q.spacing || 0) * 0.4); return [...String(t)].map((c) => [c, /\s/.test(c) ? st * 0.5 : st]); };
  // width and height of a name before it is turned. q: size, font, weight, italic, spacing, stack, curve
  LT.box = (t, q) => {
    t = String(t || ''); if (q.stack) { let w = q.size * 0.6, hh = 0; for (const [c, s] of steps(t, q)) { w = Math.max(w, wide(c, q)); hh += s; } return { w, h: Math.max(hh, q.size) }; }
    const w = wide(t, q) + [...t].length * (q.spacing || 0) * q.size, c = Math.abs(q.curve || 0); if (c < 0.01) return { w, h: q.size * 1.2 };
    const th = Math.min(1, c) * 2.2, R = w / th; return { w: Math.max(2 * R * Math.sin(th / 2) + q.size * 0.6, q.size), h: q.size * 1.2 + R * (1 - Math.cos(th / 2)) };
  };
  // how far a turned box reaches from its middle in the direction (nx, ny)
  const reach = (b, a, nx, ny) => { const c = Math.cos(a), s = Math.sin(a); return Math.abs(nx * c + ny * s) * b.w / 2 + Math.abs(ny * c - nx * s) * b.h / 2; };
  const tidy = (a) => { a = a % (2 * PI); return a > PI ? a - 2 * PI : a <= -PI ? a + 2 * PI : a; };

  // ---------------------------------------------------------------- drawing
  const stacked = (ctx, t, x, y, opt) => {
    const { size, color = '#2a1d10', halo = 'rgba(240,226,190,0.9)', haloW = 0.22, alpha = 1 } = opt; const L = steps(t, opt); let at = -L.reduce((n, q) => n + q[1], 0) / 2;
    ctx.save(); ctx.translate(x, y); if (opt.angle) ctx.rotate(opt.angle); ctx.globalAlpha = alpha; ctx.font = fontAt(opt, size); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    const spots = L.map(([c, s]) => { const v = [c, at + s / 2]; at += s; return v; }); if (D.under && D.under(ctx, opt, spots.map(([c, v]) => ({ t: c, x: 0, y: v, a: 0 })))) { /* label-ink.js */ } else if (halo) { ctx.lineJoin = 'round'; ctx.strokeStyle = halo; ctx.lineWidth = size * haloW; for (const [c, v] of spots) ctx.strokeText(c, 0, v); } ctx.fillStyle = color; for (const [c, v] of spots) ctx.fillText(c, 0, v); ctx.restore();
  };
  // opt.turn: the thing this is the name of. It stands level under its owner; once turned it is set clear of it again.
  // opt.free: x, y is already the middle of the name. opt.follow: opt.angle is the way the road runs.
  // opt.at: middle of the owner (default its x, y). opt.up, opt.aside, opt.mid: room above and beside it, and its middle, for flags and pins
  const base = D.text;
  D.text = (ctx, t, x, y, opt) => {
    const o = opt && opt.turn, nm = o && o.nm; if (!opt || !t || (!nm && !opt.stack)) return base(ctx, t, x, y, opt); if (!nm) return stacked(ctx, t, x, y, opt);
    const a = nm.a != null ? nm.a : opt.follow && !nm.stack ? opt.angle || 0 : 0; const q = Object.assign({}, opt, { turn: null, align: 'center', base: 'middle', angle: a, stack: !!nm.stack, curve: nm.stack ? 0 : nm.curve || 0 });
    if (!opt.free) { const [cx, cy] = opt.at || [o.x, o.y], b = LT.box(t, q), below = Math.max(0, y - cy - opt.size / 2), ex = reach(b, a, 1, 0), ey = reach(b, a, 0, 1), mid = opt.mid == null ? cy : opt.mid, aside = opt.aside == null ? below : opt.aside;
      x = cx; y = cy + below + ey; if (nm.side === 'above') y = cy - (opt.up == null ? below : opt.up) - ey; else if (nm.side === 'left') { x = cx - aside - ex; y = mid; } else if (nm.side === 'right') { x = cx + aside + ex; y = mid; } else if (nm.side === 'over') y = mid; }
    return q.stack ? stacked(ctx, t, x, y, q) : base(ctx, t, x, y, q);
  };
  // the point a share of the way along a line, counted from its left end, and the way the line runs there
  LT.on = (pts, at) => {
    const n = pts.length, cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); let t = at == null ? 0.5 : U.clamp(at, 0, 1); if (pts[n - 1][0] < pts[0][0]) t = 1 - t;
    const s = t * cum[n - 1]; let i = 1; while (i < n - 1 && cum[i] < s) i++; const p = pts[i - 1], q = pts[i], k = U.clamp((s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1), 0, 1); let a = Math.atan2(q[1] - p[1], q[0] - p[0]); if (a > PI / 2) a -= PI; else if (a < -PI / 2) a += PI; return { x: p[0] + (q[0] - p[0]) * k, y: p[1] + (q[1] - p[1]) * k, a, t };
  };
  const along = D.textPath;
  D.textPath = (ctx, t, pts, opt) => {
    const nm = opt.turn && opt.turn.nm; if (!nm || !t || !pts || pts.length < 2) return along(ctx, t, pts, opt); if (nm.a == null && !nm.stack) return along(ctx, t, pts, Object.assign({}, opt, { at: nm.at }));
    const p = LT.on(pts, nm.at), a = nm.a || 0, b = LT.box(t, Object.assign({}, opt, { stack: nm.stack, curve: nm.curve })); let nx = Math.sin(p.a), ny = -Math.cos(p.a); if (nm.flip) { nx = -nx; ny = -ny; }
    const d = (opt.half ? opt.half(p.t) + (opt.gap || 0) : opt.offset || 0) - opt.size * 0.2 + reach(b, a, nx, ny); D.text(ctx, t, p.x + nx * d, p.y + ny * d, Object.assign({}, opt, { free: true })); return true;
  };
  // where a settlement's turned name may go: middle and box for each side worth trying, best first
  LT.spots = (s, q, room) => { const nm = s.nm, a = nm.a || 0, b = LT.box(s.name, Object.assign({}, q, nm)), ex = reach(b, a, 1, 0), ey = reach(b, a, 0, 1); const all = { below: [0, room + ey], right: [room + ex, 0], left: [-room - ex, 0], above: [0, -room - ey], over: [0, 0] };
    return (all[nm.side] ? [all[nm.side]] : [all.below, all.right, all.left, all.above]).map(([dx, dy]) => ({ dx, dy, al: 'center', b: { x0: s.x + dx - ex, y0: s.y + dy - ey, x1: s.x + dx + ex, y1: s.y + dy + ey } })); };
  // how wide an area is in the direction its name is read
  LT.span = (pts, nm) => { const a = (nm.a || 0) + (nm.stack ? PI / 2 : 0), c = Math.cos(a), s = Math.sin(a); let lo = 1e9, hi = -1e9; for (const p of pts) { const v = p[0] * c + p[1] * s; lo = Math.min(lo, v); hi = Math.max(hi, v); } return hi - lo; };

  // ---------------------------------------------------------------- what can be turned, and changing it
  const isLabel = (type, o) => type === 'label' || (type === 'obj' && o.kind === 'label'), field = (type) => (type === 'label' ? 'angle' : 'rot');
  const PLAIN = ['Bridge', 'Ford', 'Dock'];
  LT.can = (ed, type, o) => {
    if (!ed || !o) return false; if (isLabel(type, o)) return true;
    if (ed.kind === 'world') return !!o.name && (type === 'settlement' || type === 'line' || type === 'pack' || (type === 'marker' && o.type !== 'being' && !PLAIN.includes(o.name)));
    if (ed.kind === 'town') return !!o.name && (type === 'line' || type === 'poly' || (type === 'obj' && ['building', 'poi'].includes(o.kind)));
    return type === 'obj' && ((!!o.name && ['item', 'poi'].includes(o.kind)) || (ed.kind === 'cave' && o.kind === 'decor' && o.type !== 'battlemap' && (!!o.name || o.type === 'ore')));
  };
  LT.get = (type, o) => (isLabel(type, o) ? { a: tidy(+o[field(type)] || 0), stack: !!o.stack, curve: +o.curve || 0 } : Object.assign({}, o.nm));
  LT.put = (type, o, set) => {
    if (isLabel(type, o)) { if ('a' in set) o[field(type)] = set.a || 0; if ('stack' in set) { if (set.stack) o.stack = true; else delete o.stack; } if ('curve' in set) o.curve = set.curve || 0; return; }
    const nm = Object.assign({}, o.nm, set); if (type !== 'line' && !nm.a) delete nm.a; for (const k in nm) if (nm[k] == null || nm[k] === '' || nm[k] === false || (k === 'curve' && Math.abs(nm[k]) < 0.01)) delete nm[k]; if (Object.keys(nm).length) o.nm = nm; else delete o.nm;
  };
  // [key, name, what it does, settings]
  const WAYS = [['across', 'Across', 'Level, reading left to right', { a: 0, stack: false }], ['down', 'Down', 'Turned to read from top to bottom', { a: PI / 2, stack: false }], ['up', 'Up', 'Turned to read from bottom to top', { a: -PI / 2, stack: false }], ['stack', 'Stacked', 'Upright letters, one under another', { a: 0, stack: true }], ['rise', 'Uphill', 'Climbing to the right', { a: -PI / 4, stack: false }], ['fall', 'Downhill', 'Falling to the right', { a: PI / 4, stack: false }]];
  const FOLLOW = ['follow', 'Follow it', 'Along the line, bending with it', { a: null, stack: false, curve: 0, flip: false }];
  const waysFor = (type) => (type === 'line' ? [FOLLOW].concat(WAYS) : WAYS);
  const wayOf = (type, v) => { if (type === 'line' && v.a == null && !v.stack) return 'follow'; const w = WAYS.find(([, , , s]) => !!v.stack === s.stack && Math.abs(tidy((v.a || 0) - s.a)) < 0.005); return w ? w[0] : ''; };
  const redraw = (ed) => { if (ed.kind === 'world' && ed._lblPos) ed._lblPos = null; MA.app.requestRender(); };
  const apply = (ed, list, set) => { ed.checkpoint(); for (const m of list) LT.put(m.type, m.o, m.type === 'line' || set.a !== null ? set : Object.assign({}, set, { a: 0 })); MA.app.changed(); redraw(ed); UI.refreshPanel(); };
  const face = (k) => { const t = { across: 0, down: 90, up: -90, rise: -45, fall: 45 }[k]; const inner = k === 'stack' ? '<text x="16" y="11">A</text><text x="16" y="20.5">b</text><text x="16" y="30">c</text>' : k === 'follow' ? '<path d="M3 25C10 15 20 31 29 19" fill="none" stroke="currentColor" stroke-width="2"/><text x="16" y="16" transform="rotate(-4 16 12)">Abc</text>' : `<text x="16" y="20" transform="rotate(${t} 16 16)">Abc</text>`; return `<svg viewBox="0 0 32 32" aria-hidden="true">${inner}</svg>`; };

  // the controls, for one thing or for everything selected. list: [{ type, o }]
  LT.panel = (ed, list) => {
    list = list.filter((m) => LT.can(ed, m.type, m.o)); if (!list.length) return null; const { type, o } = list[0], one = list.length === 1, v = LT.get(type, o), way = wayOf(type, v), label = isLabel(type, o), allLines = list.every((m) => m.type === 'line');
    const box = h('div', { class: 'lt-box' }, h('div', { class: 'form-h' }, one ? (label ? 'Text direction' : 'Direction of the name') : `Text direction (${list.length} names)`));
    box.appendChild(h('div', { class: 'lt-ways', role: 'group', 'aria-label': 'Text direction' }, (allLines ? waysFor('line') : WAYS).map(([k, n, tip, set]) => h('button', { type: 'button', class: 'lt-way' + (one && way === k ? ' on' : ''), 'aria-pressed': one && way === k ? 'true' : 'false', 'data-way': k, title: tip, onclick: () => apply(ed, list, set) }, h('span', { html: face(k) }), n))));
    const all = (k, val) => { for (const m of list) LT.put(m.type, m.o, { [k]: val }); }; const mark = () => { const w = wayOf(type, LT.get(type, o)); for (const b of box.querySelectorAll('.lt-way')) { const on = one && b.dataset.way === w; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); } };
    const f = [{ label: 'Angle', type: 'range', min: -180, max: 180, step: 1, get: () => Math.round((LT.get(type, o).a || 0) / DEG), set: (_, d) => { all('a', d * DEG); mark(); }, fmt: (d) => (d ? Math.abs(d) + '° ' + (d > 0 ? 'clockwise' : 'anticlockwise') : way === 'follow' && LT.get(type, o).a == null ? 'along the line' : 'level') }];
    if (!v.stack && way !== 'follow') f.push({ label: 'Curve', type: 'range', min: -1, max: 1, step: 0.02, get: () => LT.get(type, o).curve || 0, set: (_, c) => all('curve', c), fmt: (c) => (Math.abs(c) < 0.02 ? 'straight' : c > 0 ? 'arch ' + Math.round(c * 100) + '%' : 'bowl ' + Math.round(-c * 100) + '%') });
    if (allLines) { f.push({ label: 'Place along it', type: 'range', min: 0, max: 1, step: 0.01, get: () => { const at = LT.get(type, o).at; return at == null ? 0.5 : at; }, set: (_, t) => all('at', Math.abs(t - 0.5) < 0.005 ? null : t), fmt: (t) => (Math.abs(t - 0.5) < 0.005 ? 'middle' : Math.round(t * 100) + '%') }); if (ed.kind === 'world' && way !== 'follow') f.push({ label: 'On the other side', type: 'checkbox', get: () => !!LT.get(type, o).flip, set: (_, b) => all('flip', b) }); }
    if (one && !label && type !== 'line' && type !== 'poly') f.push({ label: 'Where it sits', type: 'select', opts: [['', type === 'settlement' ? 'Wherever there is room' : 'Below']].concat(type === 'settlement' ? [['below', 'Below']] : [], [['above', 'Above'], ['left', 'Left'], ['right', 'Right']], type === 'settlement' ? [] : [['over', 'On top of it']]), get: () => LT.get(type, o).side || '', set: (_, s) => all('side', s) });
    box.appendChild(UI.form(o, f, () => redraw(ed))); return box;
  };
  // right-click menu
  LT.menu = (ed, type, o) => { if (!LT.can(ed, type, o)) return null; const w = wayOf(type, LT.get(type, o)); return { label: 'Text direction', icon: 'quill', sub: waysFor(type).map(([k, n, tip, set]) => ({ label: n, tip, check: w === k, action: () => apply(ed, [{ type, o }], set) })).concat(['sep', { label: 'Any angle…', action: () => { ed.select({ type, id: o.id }); UI.setTab('props'); setTimeout(() => { const b = document.querySelector('#panel .lt-box input[type=range]'); if (b) { b.scrollIntoView({ block: 'center' }); b.focus(); } }, 40); } }]) }; };

  const panel = UI.propsPanel;
  UI.propsPanel = function (ed, ...a) {
    const el = panel.call(this, ed, ...a); try { const o = ed && ed.sel && ed.getSel(), box = o && LT.panel(ed, [{ type: ed.sel.type, o }]); if (!box) return el;
      const forms = el.querySelectorAll(':scope > .form'), rows = [...el.querySelectorAll(':scope > .btn-row')].filter((r) => r.querySelector('.danger')); if (isLabel(ed.sel.type, o) && forms.length) forms[0].after(box); else if (rows.length) rows[0].before(box); else el.appendChild(box); } catch (e) { console.error(e); } return el;
  };
  const css = document.createElement('style'); css.textContent = `.lt-ways{display:grid;grid-template-columns:repeat(auto-fill,minmax(64px,1fr));gap:5px;margin:4px 0 9px}.lt-way{display:flex;flex-direction:column;align-items:center;gap:1px;padding:4px 2px 5px;border:1px solid #a88a50;border-radius:5px;background:#fbf3dc;color:var(--ink);font:12px/1.15 var(--serif);cursor:pointer}.lt-way:hover{background:#fffaf0}.lt-way.on{background:linear-gradient(#a8452f,#7a2a1a);color:#fff3dc;border-color:#6b2215}.lt-way:focus-visible{outline:2px solid var(--gold);outline-offset:1px}.lt-way svg{display:block;width:32px;height:32px;fill:currentColor;font:700 12px var(--serif);text-anchor:middle}`; document.head.appendChild(css);
})(window.MA);
