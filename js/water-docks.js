/* D&D Map Builder - docks that reach the water.
   W.moor(town, boats): a dock, jetty, pier or harbour whose far end is not in the water moves to the nearest free piece of
   the shore and turns to face it. boats: rowing boats lying on dry land are put afloat as well.
   Used on plans when they are first made, so the map (closeup.js) and the settlement show the same, and on the picture of an
   older plan whose water did not follow the map. A saved plan is never changed here. */
'use strict';
(function (MA) {
  const W = MA.Water, G = MA.geom; if (!W || !MA.TownGen) return;
  const DOCK = /^(dock|harbour|jetty|long_pier)$/;
  W.moor = (t, boats) => {
    const wet = (x, y) => !!W.townWaterAt(t, x, y), size = (o) => Math.hypot(o.w, o.h) / 2, inside = (x, y, m) => x > m && y > m && x < t.W - m && y < t.H - m; let n = 0;
    // the far end, in three places: at least two of them in the water, and a little further out as well
    const afloat = (o, x, y, c, s) => { let k = 0; for (const q of [-0.35, 0, 0.35]) if (wet(x + c * o.h * 0.5 - s * o.w * q, y + s * o.h * 0.5 + c * o.w * q)) k++; return k > 1 && (wet(x + c * (o.h * 0.5 + 25), y + s * (o.h * 0.5 + 25)) || !inside(x + c * (o.h * 0.5 + 25), y + s * (o.h * 0.5 + 25), 0)); };
    const docks = t.objects.filter((o) => o.kind === 'building' && DOCK.test(o.type)), rest = t.objects.filter((o) => o.kind === 'building' && !DOCK.test(o.type)), set = docks.filter((o) => { const a = (o.rot || 0) + Math.PI / 2; return o.lock || afloat(o, o.x, o.y, Math.cos(a), Math.sin(a)) || afloat(o, o.x, o.y, -Math.cos(a), -Math.sin(a)); });
    for (const o of docks) {
      if (set.includes(o)) continue; let best = null, bd = 1e9;
      for (let y = 24; y < t.H - 20; y += 12) for (let x = 24; x < t.W - 20; x += 12) { const d = Math.hypot(x - o.x, y - o.y); if (d >= bd || d > 700 || wet(x, y)) continue; // a dry place whose water is close by
        for (let a = 0; a < 16; a++) { const c = Math.cos(a * Math.PI / 8), s = Math.sin(a * Math.PI / 8); if (!wet(x + c * 14, y + s * 14)) continue; const k = o.h / 2 - 6, X = x + c * k, Y = y + s * k; if (!afloat(o, X, Y, c, s) || set.some((q) => Math.hypot(q.x - X, q.y - Y) < (size(q) + size(o)) * 0.75) || rest.some((q) => Math.hypot(q.x - X, q.y - Y) < (Math.min(q.w, q.h) + Math.min(o.w, o.h)) * 0.55 + 4)) continue; bd = d; best = [X, Y, c, s]; break; } }
      if (best) { o.x = Math.round(best[0] * 10) / 10; o.y = Math.round(best[1] * 10) / 10; o.rot = Math.atan2(best[3], best[2]) - Math.PI / 2; set.push(o); n++; }
      else if (boats) t.objects.splice(t.objects.indexOf(o), 1); // only from a picture
    }
    if (boats) for (const o of t.objects.filter((q) => q.type === 'boat')) { if (wet(o.x, o.y)) continue; let ok = false; for (let r = 10; r < 700 && !ok; r += 14) for (let a = 0; a < 24; a++) { const x = o.x + Math.cos(a * 0.262) * r, y = o.y + Math.sin(a * 0.262) * r; if (!inside(x, y, 8) || !G.rectCorners({ x, y, w: 44, h: 44, rot: 0 }).every((p) => wet(p[0], p[1]))) continue; o.x = x; o.y = y; ok = true; break; } if (!ok) t.objects.splice(t.objects.indexOf(o), 1); }
    return n;
  };
  const gen = MA.TownGen.generate;
  MA.TownGen.generate = function (...a) { const t = gen.apply(this, a); try { W.moor(t); } catch (e) { console.error(e); } return t; };
})(window.MA);
