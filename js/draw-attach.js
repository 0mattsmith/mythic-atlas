/* D&D Map Builder - lines that attach to things as they are drawn
   With River Line in hand, the settlement or water under the pointer lights up. A click there starts the river on it, and a second one,
   on something else, ends the river there. A settlement is linked just as the sidebar would do it (js/links.js); on water the end is set
   inside it, or on the middle of the river it joins, so js/water-places.js sees the two as joined. The course stays as drawn.
   Roads and trails do the same with settlements and other roads, and are drawn in the surface chosen in the panel on the right, so they
   are the same kind of road as the ones made by linking. Alt turns attaching off while drawing.
   A road or river that is already there attaches the same way when one of its ends is dragged onto a settlement, and hovering over one
   lights up what it is connected to.
   Also keeps the left toolbar honest about which of the water tools is in use. Loads after the other water files. */
'use strict';
(function (MA) {
  const Links = MA.Links, W = MA.Water, UI = MA.ui, D = MA.DrawAttach = {}; const WE = MA.WorldEditor.prototype; const { nearestOn, cumLen } = Links.poly;
  const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, (...x) => base.apply(this, x), ...a); }; };

  // ---------------------------------------------------------------- the left toolbar: River Line is Draw Water with its line option on
  const isLine = (t) => t === 'river' || t === 'stream' || t === 'canal', S = W.tool; const byLine = () => isLine(S.type) && S.how !== 'brush';
  wrap(UI, 'markTool', function (base) { base(); const ed = MA.app && MA.app.ed; if (!ed || ed.tool !== 'water:draw') return; const id = byLine() ? 'water:line' : 'water:draw'; document.querySelectorAll('#tools .tool-btn').forEach((b) => b.classList.toggle('active', b.dataset.tool === id)); });
  wrap(UI, 'refreshPanel', function (base, ...a) { const r = base(...a); if (MA.app && MA.app.ed) UI.markTool(); return r; }); // the type list and the panel on the right change it too
  wrap(UI, 'buildToolbar', function (base, ...a) { const r = base(...a); const b = document.querySelector('#tools .tool-btn[data-tool="water:draw"]'); if (b) b.addEventListener('click', () => { S.how = 'brush'; if (S.type === 'canal') S.type = 'river'; }, true); UI.markTool(); return r; });

  // the surface that Road and Trail draw in: each remembers its own
  const road = D.road = { road: 'cobbled', trail: 'path' }; const surfaces = Object.entries(Links.TYPES).filter(([, t]) => t.kind !== 'river');
  const roadPanel = (ed, el) => { const k = ed && ed.kind === 'world' && /^line:(road|trail)$/.test(ed.tool) && ed.tool.slice(5), i = k && el.querySelector(':scope > .tool-info'); if (!i) return; i.querySelector('.hint').textContent = 'Click to add points, then double-click or press Enter, or press and drag to draw freehand. Start or end anywhere. On a settlement or another road, it attaches there. Hold Alt to draw past without attaching.';
    const { h } = MA.dom, s = h('select', { 'aria-label': 'Surface' }, surfaces.map(([v, t]) => h('option', { value: v, selected: v === road[k] }, t.name))); s.onchange = () => { road[k] = s.value; }; i.after(h('label', { class: 'fld' }, h('span', {}, 'Surface'), s)); };
  wrap(UI, 'propsPanel', function (base, ed, ...a) { const el = base(ed, ...a); try { roadPanel(ed, el); } catch (e) { console.error(e); } return el; });
  // the panel on the right names it too
  wrap(UI, 'propsPanel', function (base, ed, ...a) { const el = base(ed, ...a); try { const i = ed && ed.tool === 'water:draw' && byLine() && el.querySelector(':scope > .tool-info'), t = i && ed.toolSections().flatMap((q) => q.items).find((q) => q.id === 'water:line'); if (t) { i.querySelector('.p-title').textContent = t.label; i.querySelector('.p-ico').innerHTML = MA.icon.svg(t.icon); i.querySelector('.hint').textContent = ed.kind === 'world' ? 'Draw a river or stream from its source to its mouth. Start or end it on a settlement, a lake or another river to attach it there. Hold Alt to draw past without attaching.' : t.hint; } } catch (e) { console.error(e); } return el; });

  // ---------------------------------------------------------------- what is under the pointer
  const lineKind = (ed) => (ed.tool === 'water:draw' && byLine() ? 'river' : /^line:(river|road|trail)$/.test(ed.tool) ? ed.tool.slice(5) : '');
  const waterName = (b) => b.name || 'this ' + W.TYPES[b.type].name.toLowerCase();
  // { key, name, x, y } and one of s (a settlement), body (a sea, lake or pond) and ln (a river); x, y is where a line would attach
  D.at = (ed, x, y, kind) => {
    const w = ed.world, z = ed.view.cam.z; if (ed.layers.settlements) { let best = null, bd = Infinity; for (const s of w.settlements) { if (s.hidden && !MA.app.dmMode) continue; const d = Math.hypot(x - s.x, y - s.y); if (d < ed.stlSize(s) / z / 2 + 5 / z && d < bd) { bd = d; best = s; } } if (best) return { key: 's' + best.id, name: best.name, x: best.x, y: best.y, s: best }; }
    if (kind !== 'river') { let best = null; for (const l of w.lines) { if (!Links.isRoad(l) || l.points.length < 2 || !ed.lineVisible(l)) continue; const P = Links.curve(l), cum = cumLen(P), n = nearestOn(P, cum, x, y); if (n.d < Math.max(6 / z, Links.widthOf(l) / 2 + 2 / z) && (!best || n.d < best.d)) { const q = Links.poly.at(P, cum, n.s); best = { d: n.d, key: 'l' + l.id, name: l.name || 'this road', x: q[0], y: q[1], ln: l }; } } return best; }
    const body = W.bodyAt(w, x, y); if (body) return { key: 'b' + body.id, name: waterName(body), x, y, body };
    const r = ed.layers.rivers !== false && W.riverAt(w, x, y, 5 / z); if (!r || !ed.lineVisible(r.line)) return null; const P = W.riverPath(r.line), cum = cumLen(P), n = nearestOn(P, cum, x, y); const [px, py] = Links.poly.at(P, cum, n.s); return { key: 'l' + r.line.id, name: r.line.name || 'this river', x: px, y: py, ln: r.line }; };

  // ---------------------------------------------------------------- drawing
  const busy = (ed, wx, wy) => !!(ed.handleDrag && ed.handleDrag(wx, wy)) && !ed.lineDraft; // a handle of the selected thing comes first
  wrap(WE, 'pointerDown', function (base, e, wx, wy, sx, sy) {
    const q = this._attached; this._attached = null; if (q && !e.button && performance.now() - q.t < 450 && Math.hypot(sx - q.x, sy - q.y) < 9) { this._attached = q; return undefined; } // the second half of a double-click that already ended the line
    const kind = !e.button && lineKind(this); if (!kind || e.altKey || busy(this, wx, wy)) return base(e, wx, wy, sx, sy);
    const t = D.at(this, wx, wy, kind), had = this.lineDraft; if (!t) return base(e, wx, wy, sx, sy); if (had && had.from && had.from.key === t.key) return base(e, wx, wy, sx, sy);
    const r = base(e, t.x, t.y, sx, sy), d = this.lineDraft; if (!d) return r; if (!had) { d.from = t; return r; }
    d.to = t; d.points[d.points.length - 1] = [t.x, t.y]; this._attached = { t: performance.now(), x: sx, y: sy }; this.finishLine(); return r;
  });
  wrap(WE, 'dblClick', function (base, ...a) { if (this._attached && performance.now() - this._attached.t < 900) return undefined; return base(...a); });
  wrap(WE, 'pointerMove', function (base, e, ...a) { const r = base(e, ...a); const kind = lineKind(this), was = this._attachTo; let t = null; this._noAttach = !!(e && e.altKey); if (kind && !this._noAttach && (!this.drag || this.lineDraft)) { const [wx, wy] = this.cursor || a; if (!busy(this, wx, wy)) t = D.at(this, wx, wy, kind); if (t && this.lineDraft && this.lineDraft.from && this.lineDraft.from.key === t.key) t = null; } this._attachTo = t; if (t || was) this.app.requestOverlay(); return r; });
  wrap(WE, 'finishLine', function (base) {
    const d = this.lineDraft, w = this.world; if (!d) return base(); const kind = d.kind; if (d.free && !d.to && !this._noAttach && /^(river|road|trail)$/.test(kind)) { const p = d.points[d.points.length - 1], t = D.at(this, p[0], p[1], kind); if (t && !(d.from && d.from.key === t.key)) { d.to = t; d.points.push([t.x, t.y]); } }
    const n = w.lines.length, r = base(), ln = w.lines[n]; this._attachTo = null; if (!ln) return r;
    if (road[kind]) { const t = Links.TYPES[road[kind]]; ln.kind = t.kind; ln.style = road[kind]; ln.width = t.width; if (!d.from && !d.to) { this.app.changed(); UI.refreshPanel(); this.app.requestRender(); } } if (!d.from && !d.to) return r;
    let from = d.from, to = d.to; const p0 = d.points[0], q0 = ln.points[0], q1 = ln.points[ln.points.length - 1], off = (q) => Math.hypot(q[0] - p0[0], q[1] - p0[1]); if (off(q1) < off(q0)) [from, to] = [to, from]; // a river drawn uphill has been turned round (js/water-places.js), so that it runs down
    try { for (const [e, t] of [['a', from], ['b', to]]) if (t && t.s && Links.attach(w, ln, e, t.s)) { const town = Links.townOf(w, t.s); if (town) Links.syncTown(w, t.s, town); } } catch (err) { console.error(err); }
    this.app.changed(); this.select({ type: 'line', id: ln.id }); this.app.requestRender(); const said = [from && `starts at ${from.name}`, to && (to.ln ? `joins ${to.name}` : `ends at ${to.name}`)].filter(Boolean).join(' and '); MA.dom.toast(`${kind === 'river' ? 'The ' + (S.type === 'stream' ? 'stream' : 'river') : 'The road'} ${said}.`); return r;
  });
  wrap(WE, 'setTool', function (base, t) { this._attachTo = null; return base(t); });

  // ---------------------------------------------------------------- dragging an end of a line that is already on the map
  const endDrag = (ed) => { const d = ed.drag, ln = d && d.kind === 'vertex' && d.cp && !d.rp && d.obj; return ln && ed.world.lines.includes(ln) && ln.kind !== 'border' && !ln.closed && !ln.channelOf && (d.vi === 0 || d.vi === ln.points.length - 1) ? d : null; };
  const endName = (ln, vi) => { const p = ln.points[vi ? ln.points.length - 1 : 0]; return ln.link ? ['a', 'b'].find((k) => Links.endPoint(ln, k) === p) || (vi ? 'b' : 'a') : vi ? 'b' : 'a'; };
  const setEnd = (ln, vi, x, y) => { const P = ln.points.slice(); P[vi] = [x, y]; ln.points = P; };
  wrap(WE, 'pointerMove', function (base, e, ...a) {
    const r = base(e, ...a), d = endDrag(this); if (!d) return r; const [wx, wy] = this.cursor || a, ln = d.obj; let t = e && e.altKey ? null : D.at(this, wx, wy, ln.kind === 'river' ? 'river' : 'road'); if (t && t.ln) t = null; /* joining another line is worked out in links-ui.js and water-places.js */
    if (t && t.s && ln.link && ln.link[endName(ln, d.vi) === 'a' ? 'b' : 'a'] === t.s.id) t = null; d.onto = t; if (t && t.s) { setEnd(ln, d.vi, t.x, t.y); this.app.requestRender(); } this._attachTo = t; this.app.requestOverlay(); return r;
  });
  wrap(WE, 'pointerUp', function (base, ...a) {
    const d = endDrag(this), t = d && d.onto, s = t && t.s, ln = d && d.obj, w = this.world; if (d) this._attachTo = null; if (s) setEnd(ln, d.vi, s.x, s.y); const r = base(...a); if (!s) return r;
    try { const e = endName(ln, d.vi), L = ln.link; if (L && L[e] === s.id) return r; if (L && L[e]) Links.detach(w, ln, e); if (!Links.attach(w, ln, e, s)) return r; const town = Links.townOf(w, s); if (town) { for (const k of ['removedWorldRoads', 'removedWorldRivers']) town[k] = (town[k] || []).filter((q) => q !== ln.id); Links.syncTown(w, s, town); }
      this.app.changed(); this.select({ type: 'line', id: ln.id }); this.app.requestRender(); MA.dom.toast(`Linked to ${s.name}.`); } catch (err) { console.error(err); } return r;
  });

  // ---------------------------------------------------------------- what a road or river is connected to
  // { towns, lines }: the settlements it is linked to or runs through, and the roads or rivers it meets
  D.connected = (w, ln) => {
    const L = ln.link, P = Links.curve(ln), cum = cumLen(P), lines = new Set(); const towns = w.settlements.filter((s) => (L && (L.a === s.id || L.b === s.id)) || nearestOn(P, cum, s.x, s.y).d < 1);
    for (const j of Links.joints.find(w)) if (j.ln === ln) lines.add(j.to); else if (j.to === ln) lines.add(j.ln); if (Links.isRoad(ln)) for (const c of Links.crossings(w)) { if (c.a !== ln && c.b !== ln) continue; const k = Links.getCross(c.a, c.b); if (!k || k.mode === 'join') lines.add(c.a === ln ? c.b : c.a); } return { towns, lines: [...lines] }; };
  let conn = null; const connOf = (ed, ln) => { const v = MA.app._miniVersion; if (!conn || conn.ln !== ln || conn.pts !== ln.points || conn.v !== v) conn = Object.assign({ ln, pts: ln.points, v }, D.connected(ed.world, ln)); return conn; };
  const trace = (ctx, ln, z, color, extra) => { const P = Links.curve(ln); ctx.beginPath(); P.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.strokeStyle = color; ctx.lineWidth = Math.max(4 / z, ln.kind === 'river' ? W.riverWidth(ln) : Links.widthOf(ln)) + extra / z; ctx.stroke(); };
  wrap(WE, 'renderOverlay', function (base, ctx) {
    base(ctx); const hv = this.hover; if (!hv || hv.type !== 'line' || this.tool !== 'select' || this.drag) return; const ln = this.getSel(hv); if (!ln || ln.kind === 'border' || !ln.points || ln.points.length < 2) return; const z = this.view.cam.z;
    try { const c = connOf(this, ln); ctx.save(); this.view.apply(ctx); ctx.lineJoin = ctx.lineCap = 'round'; for (const o of c.lines) if (this.lineVisible(o)) trace(ctx, o, z, 'rgba(206,92,24,0.65)', 3); trace(ctx, ln, z, 'rgba(212,160,23,0.6)', 3);
      if (this.layers.settlements) for (const s of c.towns) if (!s.hidden || MA.app.dmMode) { ctx.beginPath(); ctx.arc(s.x, s.y, this.stlSize(s) / z * 0.68, 0, 7); ctx.strokeStyle = 'rgba(212,160,23,0.95)'; ctx.lineWidth = 3 / z; ctx.stroke(); } ctx.restore(); } catch (e) { console.error(e); }
  });

  // ---------------------------------------------------------------- what lights up
  let edge = null; const outline = (w, b) => { const key = b.id + '|' + W.of(w).ver; if (!edge || edge.w !== w || edge.key !== key) edge = { w, key, path: W.outline(w, b) }; return edge.path; };
  const light = (ctx, ed, t, z) => {
    ctx.strokeStyle = 'rgba(212,160,23,0.95)'; ctx.lineJoin = ctx.lineCap = 'round'; ctx.lineWidth = 3 / z; if (t.s) { ctx.beginPath(); ctx.arc(t.s.x, t.s.y, ed.stlSize(t.s) / z * 0.68, 0, 7); ctx.stroke(); return; }
    if (t.body && t.body.type !== 'sea') { const p = outline(ed.world, t.body); if (p) { ctx.fillStyle = 'rgba(212,160,23,0.14)'; ctx.fill(p, 'evenodd'); ctx.stroke(p); } } else if (t.ln) { const P = Links.curve(t.ln); ctx.save(); ctx.globalAlpha = 0.45; ctx.lineWidth = Math.max(7 / z, (t.ln.kind === 'river' ? W.riverWidth(t.ln) : Links.widthOf(t.ln)) + 3 / z); ctx.beginPath(); P.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke(); ctx.restore(); }
    ctx.beginPath(); ctx.arc(t.x, t.y, 5 / z, 0, 7); ctx.fillStyle = '#d4a017'; ctx.fill(); ctx.lineWidth = 1.5 / z; ctx.strokeStyle = '#fff8e1'; ctx.stroke(); };
  wrap(WE, 'renderOverlay', function (base, ctx) {
    base(ctx); const d = this.lineDraft, pull = !!endDrag(this), t = (lineKind(this) || pull) && this._attachTo, f = d && d.from; if (!t && !f) return; const z = this.view.cam.z;
    try { ctx.save(); this.view.apply(ctx); if (f) light(ctx, this, f, z); if (t) { light(ctx, this, t, z); const c = this.cursor || [t.x, t.y], text = (pull ? (t.s ? 'Link to ' : 'End at ') : d ? (t.ln ? 'Join ' : 'End at ') : 'Start at ') + t.name; ctx.font = `${14 / z}px "IM Fell English", serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; const x = c[0] + 16 / z, y = c[1] - 18 / z, tw = ctx.measureText(text).width; ctx.fillStyle = 'rgba(43,29,14,0.88)'; ctx.fillRect(x - 7 / z, y - 11 / z, tw + 14 / z, 22 / z); ctx.fillStyle = '#fff8e1'; ctx.fillText(text, x, y); } ctx.restore(); } catch (e) { console.error(e); }
  });
})(window.MA);
