/* D&D Map Builder - one measurement for roads, on the world map and inside settlements: feet.
   A road on the world map keeps line.width (how bold it looks from far away). Its real width is
     line.ft            when somebody has set it in feet, otherwise
     Links.feetOf(line) worked out from its kind: 13 ft for a dirt road, 20 ft for a cobbled one, and so on.
   With real settlements shown (closeup.js) roads ease from the bold look to their real width while zooming in, so they have it by
   the time the buildings are there. Settlements that are drawn small, because others are close, have smaller feet: a road narrows
   to the right size as it reaches one. Without real settlements the map looks as it always did.
   The street that carries a road through a settlement follows the road's width and kind until somebody changes it there. */
'use strict';
(function (MA) {
  const U = MA.util, Links = MA.Links, TR = MA.ThroughRoads, { TYPES, isRoad, styleKey, styleOf } = Links;
  const FT = 32 / 0.3048; // feet to a cell of the map, for a settlement at full size (through-roads.js)
  const FROM = 0.13, FULL = 0.2; // pixels to a foot, as in closeup.js
  const REACH = 3; // cells over which a road takes on the size of a settlement
  const half = (v) => Math.round(v * 2) / 2;

  // a road drawn thinner than usual was thinned by eye, to fit its town: that is how wide it is. One drawn bolder is wider by as much.
  Links.feetOf = (ln) => { if (+ln.ft > 0) return +ln.ft; const d = styleOf(ln), k = (ln.width || 1) / d.width, plain = !ln.style && (ln.width || 1) === 1; return plain || k === 1 ? d.townW : k > 1 ? half(d.townW * k) : half(Math.min(d.townW, Links.widthOf(ln) * FT)); };
  // the look from far away changes by as much as the real width does
  Links.setFeet = (ln, ft) => { const was = Links.feetOf(ln); ln.ft = half(U.clamp(+ft || 1, 1, 80)); ln.width = Math.max(0.05, Math.round((ln.width || 1) * ln.ft / was * 1e4) / 1e4); };
  Links.ease = (z) => (MA.CloseUp && MA.CloseUp.on() ? U.clamp((z / FT - FROM) / (FULL - FROM), 0, 1) : 0);
  Links.nearWidth = (ln) => Links.feetOf(ln) / FT; // in cells

  const setType = Links.setType; Links.setType = (w, ln, type) => { const old = styleOf(ln), ft = isRoad(ln) && +ln.ft; setType(w, ln, type); if (ft && isRoad(ln)) ln.ft = half(ft * styleOf(ln).townW / old.townW); else delete ln.ft; };

  // ---------------------------------------------------------------- the street a road becomes
  const PLAIN = new Set(Object.values(TYPES).filter((t) => t.kind !== 'river').map((t) => t.townW).concat(['road_main', 'road', 'path'].map((k) => MA.TOWN_LINES[k].width)));
  const roadOf = (w, l) => (l.fromWorld && !l.fromWorldRiver && MA.TOWN_LINES[l.kind] && MA.TOWN_LINES[l.kind].group === 'roads' ? w.lines.find((q) => q.id === l.fromWorld && isRoad(q)) : null);
  const follows = (l) => (l.linkLook ? l.linkLook === l.kind + ':' + l.width : PLAIN.has(l.width));
  const picked = (ln, s) => { const L = ln.link, k = L && (L.a === s.id ? L.la : L.b === s.id ? L.lb : null); return k && MA.TOWN_LINES[k] ? k : null; }; // a look chosen for this settlement in the link's own settings
  const follow = Links.followRoad = (ln, l, s) => { const own = picked(ln, s), d = styleOf(ln); l.kind = own || d.town; l.width = own && own !== d.town ? MA.TOWN_LINES[own].width : Links.feetOf(ln); l.linkLook = l.kind + ':' + l.width; };
  Links.matchStreets = (w, s, town) => { for (const l of town.lines || []) { const ln = roadOf(w, l); if (ln && follows(l)) follow(ln, l, s); } };
  Links.roadOf = roadOf; Links.followsRoad = follows;
  const sync = TR.sync; TR.sync = (w, s, town) => { const r = sync(w, s, town); try { if (w && s && town) Links.matchStreets(w, s, town); } catch (e) { console.error(e); } return r; };

  // ---------------------------------------------------------------- roads that reach settlements of another size
  // sizes(world): for each road, a function that gives its width in cells at a place, or nothing when it is the same all along
  let kept = null;
  Links.widthAlong = (w) => {
    const key = w.id + '|' + (MA.app ? MA.app._miniVersion || 0 : 0) + '|' + w.settlements.length + '|' + Links.roadSig(w); if (kept && kept.key === key) return kept.of;
    const S = w.settlements.map((s) => { const t = s.townId && w.towns && w.towns[s.townId], F = TR.frame(w, s, t); return { s, t, F }; }), of = new Map();
    for (const ln of w.lines) {
      if (!isRoad(ln) || ln.points.length < 2) continue; const base = Links.nearWidth(ln), ft = Links.feetOf(ln); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of ln.points) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } const L = [];
      for (const q of S) { const m = REACH + 2; if (q.s.x + q.F.rx + m < x0 || q.s.x - q.F.rx - m > x1 || q.s.y + q.F.ry + m < y0 || q.s.y - q.F.ry - m > y1) continue; const l = q.t && (q.t.lines || []).find((k) => k.fromWorld === ln.id), there = (l && !follows(l) ? l.width : ft) / q.F.k; if (Math.abs(there / base - 1) > 0.03) L.push({ x: q.s.x, y: q.s.y, rx: q.F.rx, ry: q.F.ry, w: there }); }
      if (L.length) of.set(ln.id, (x, y) => { let best = 0, v = base; for (const q of L) { const d = Math.hypot(Math.max(0, Math.abs(x - q.x) - q.rx), Math.max(0, Math.abs(y - q.y) - q.ry)), k = U.clamp(1 - d / REACH, 0, 1), f = k * k * (3 - 2 * k); if (f > best) { best = f; v = base + (q.w - base) * f; } } return v; });
    }
    kept = { key, of }; return of;
  };
})(window.MA);
