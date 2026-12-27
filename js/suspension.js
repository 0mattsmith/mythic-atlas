/* D&D Map Builder - suspension bridges for wide water
   Five kinds, kept as the style of an ordinary bridge (a marker on the map, a building on a plan): see js/crossings.js for where they go.
     MA.Suspension.KINDS    name, how much water each can span (cells), colours
     MA.Suspension.draw     the look from above: deck, towers, cables and hangers. The map, close up and town plans all use it
     MA.Suspension.LONG     the same limits for a town plan, in feet
   Everything else a bridge can have (tolls, closing, width, colour, headroom) works as before. They hang high enough for sailing ships.
   Loads after links-ui.js and before crossings.js. */
'use strict';
(function (MA) {
  const U = MA.util, { cumLen, at, slice, resample } = MA.Links.poly, { stroke, offset } = MA.Links.pen; const INK = '#2a1d10';
  const S = MA.Suspension = {}, PLAIN = 6.8; // PLAIN: the widest water an ordinary bridge spans
  const KINDS = S.KINDS = {
    sus_wood: { name: 'Timber and rope suspension', span: 14, deck: '#96724a', line: 'rgba(40,22,8,0.5)', tower: '#7a5531', top: '#9a7044', cable: '#d9bd86', gap: 0.2 },
    sus_stone: { name: 'Stone and chain suspension', span: 20, deck: '#b3aa98', line: 'rgba(60,45,25,0.32)', tower: '#cfc8b6', top: '#e9e4d6', cable: '#53565b', chain: true, gap: 0.34 },
    sus_iron: { name: 'Dwarven iron suspension', span: 28, deck: '#85878c', line: 'rgba(25,27,32,0.45)', tower: '#4d525a', top: '#c79a3e', cable: '#2f3339', gap: 0.5 },
    sus_elven: { name: 'Elven suspension', span: 30, deck: '#e6e0cb', line: 'rgba(90,110,80,0.35)', tower: '#f3efdf', top: '#7fa886', cable: '#6f9d7c', leaf: true, gap: 0.6 },
    sus_arcane: { name: 'Arcane suspension', span: 30, deck: '#6a5a9c', line: 'rgba(220,210,255,0.4)', tower: '#3f3466', top: '#9be8ff', cable: '#b9a2ff', glow: true, gap: 0.45 },
  };
  S.is = (style) => !!KINDS[style];
  S.MAX = Math.max(...Object.values(KINDS).map((k) => k.span));
  S.fits = (style, len) => len <= (KINDS[style] ? KINDS[style].span : PLAIN);
  // the one the app picks by itself: stone for a proper road, timber for a track, and stronger where the water is too wide for those
  S.pick = (rank, len) => { const first = rank >= 5 ? 'sus_stone' : 'sus_wood'; return S.fits(first, len) ? first : S.fits('sus_stone', len) ? 'sus_stone' : S.fits('sus_iron', len) ? 'sus_iron' : 'sus_elven'; };
  // [value, name] of every bridge that can span this much water. now: what stands there, always listed
  S.options = (len, now, names) => [['stone', 'Stone bridge'], ['wood', 'Wooden bridge'], ['rope', 'Rope bridge']].map((q, i) => (names ? [q[0], names[i]] : q)).concat(Object.entries(KINDS).map(([k, d]) => [k, d.name])).filter((q) => S.fits(q[0], len) || q[0] === now);
  // on a plan: at this many feet of water an ordinary bridge gives way to one of these, and the most that is offered
  S.LONG = { from: 170, most: 800 };

  // where the towers stand, as shares of the length
  const towersAt = (L, w) => { const n = U.clamp(Math.round(L / w / 22), 2, 5), out = []; for (let i = 0; i < n; i++) out.push(0.17 + 0.66 * i / (n - 1)); return out; };
  // o: { pts, w: road width, style, tint, px: size of one pixel }. shade draws the shadow the deck throws on the water
  S.draw = (ctx, o, shade) => {
    const K = KINDS[o.style], { w, px } = o, cum = cumLen(o.pts), L = cum[cum.length - 1]; if (!(L > 0)) return; const pts = o.pts, e = Math.max(0.8 * px, w * 0.05), deck = o.tint || K.deck;
    const T = Math.max(2.6 * px, U.clamp(L * 0.05, w * 0.6, w * 1.45)), out = w / 2 + T * 0.5, near = w / 2 + e * 0.5, posts = towersAt(L, w).map((k) => k * L); const alpha = ctx.globalAlpha;
    ctx.save(); ctx.lineJoin = 'round'; if (shade) shade(w / 2 + e, Math.max(w * 0.3, 2 * px));
    if (K.glow) { ctx.globalAlpha = alpha * 0.28; stroke(ctx, pts, K.cable, w * 1.9); ctx.globalAlpha = alpha; }
    // the deck
    stroke(ctx, pts, INK, w + e * 2); stroke(ctx, pts, deck, w); if (w > 4 * px) stroke(ctx, pts, K.line, w * 0.96, [Math.max(0.7 * px, w * 0.05), w * K.gap]);
    for (const s of [-1, 1]) stroke(ctx, offset(pts, s * w * 0.46), K.glow || K.leaf ? K.top : U.shade(deck, -0.28), Math.max(0.6 * px, w * 0.07));
    // the cables: out at the towers, in to the deck between them, down to the bank at both ends
    const stops = [0, ...posts, L], hang = (s) => { let i = 1; while (i < stops.length - 1 && s > stops[i]) i++; const a = stops[i - 1], b = stops[i], t = (s - a) / ((b - a) || 1); if (i === 1) return near + (out - near) * t; if (i === stops.length - 1) return out + (near - out) * t; const v = 2 * t - 1; return near + (out - near) * v * v; };
    const N = 72, line = (side) => { const r = []; for (let i = 0; i <= N; i++) { const s = L * i / N, p = at(pts, cum, s), q = hang(s) * side; r.push([p[0] - Math.sin(p[2]) * q, p[1] + Math.cos(p[2]) * q]); } return r; }; const thick = Math.max(1.1 * px, w * 0.075);
    if (w > 5 * px) { const gap = Math.max(w * 0.42, 5 * px); ctx.beginPath(); for (let s = gap / 2; s < L; s += gap) { const p = at(pts, cum, s), q = hang(s); if (q - near < 1.5 * px) continue; for (const f of [-1, 1]) { const c = -Math.sin(p[2]) * f, d = Math.cos(p[2]) * f; ctx.moveTo(p[0] + c * w * 0.46, p[1] + d * w * 0.46); ctx.lineTo(p[0] + c * q, p[1] + d * q); } } ctx.strokeStyle = K.glow ? K.cable : 'rgba(42,29,16,0.7)'; ctx.lineWidth = Math.max(0.5 * px, w * 0.028); ctx.stroke(); }
    for (const f of [-1, 1]) { const c = line(f); if (K.glow) { ctx.globalAlpha = alpha * 0.4; stroke(ctx, c, K.cable, thick * 3.2); ctx.globalAlpha = alpha; } else stroke(ctx, c, INK, thick + e * 1.3); stroke(ctx, c, K.cable, thick); if (K.chain && thick > 1.6 * px) stroke(ctx, c, '#a9adb3', thick * 0.55, [thick * 1.1, thick * 0.8]); }
    // anchor blocks on the banks, then the towers with the beam over the road
    const put = (s, f) => { const p = at(pts, cum, s); ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(p[2]); f(); ctx.restore(); }; const block = (x, y, a, b, col) => { ctx.fillStyle = col; ctx.strokeStyle = INK; ctx.lineWidth = e; ctx.beginPath(); ctx.rect(x - a / 2, y - b / 2, a, b); ctx.fill(); ctx.stroke(); };
    for (const s of [T * 0.25, L - T * 0.25]) put(s, () => { for (const f of [-1, 1]) block(0, f * near, T * 0.5, T * 0.42, K.tower); });
    for (const s of posts) put(s, () => {
      ctx.fillStyle = 'rgba(16,30,48,0.34)'; for (const f of [-1, 1]) ctx.fillRect(-T * 0.3, f * out - T * 0.3, T * 1.05, T * 0.85); // their shadow
      block(0, 0, T * 0.34, out * 2, K.tower); if (T > 6 * px) { ctx.fillStyle = K.top; ctx.fillRect(-T * 0.06, -out, T * 0.12, out * 2); }
      for (const f of [-1, 1]) { const y = f * out; if (K.leaf) { for (const [r, col] of [[0.52, K.tower], [0.26, K.top]]) { ctx.beginPath(); ctx.moveTo(-T * r * 1.35, y); ctx.quadraticCurveTo(0, y - T * r * 1.3, T * r * 1.35, y); ctx.quadraticCurveTo(0, y + T * r * 1.3, -T * r * 1.35, y); ctx.fillStyle = col; ctx.fill(); if (r > 0.4) { ctx.strokeStyle = INK; ctx.lineWidth = e; ctx.stroke(); } } continue; }
        if (K.glow) { ctx.globalAlpha = alpha * 0.4; ctx.beginPath(); ctx.arc(0, y, T * 0.85, 0, 7); ctx.fillStyle = K.top; ctx.fill(); ctx.globalAlpha = alpha; ctx.beginPath(); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * T * (i % 2 ? 0.5 : 0.7), y + Math.sin(a) * T * 0.5); } ctx.closePath(); ctx.fillStyle = K.tower; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = e; ctx.stroke(); ctx.beginPath(); ctx.arc(0, y, T * 0.24, 0, 7); ctx.fillStyle = K.top; ctx.fill(); continue; }
        block(0, y, T, T * 0.86, K.tower); if (T > 5 * px) block(0, y, T * 0.56, T * 0.46, K.top); }
    });
    ctx.restore();
  };
  // is this spot under the deck of one? Boats are out of sight there
  S.over = (w, x, y) => { for (const m of w.markers) { if (m.type !== 'bridge' || !(KINDS[m.style] || (m.tall != null && +m.tall >= 40))) continue; const R = (m.length || 1) / 2; if (Math.abs(m.x - x) > R || Math.abs(m.y - y) > R || (m.hidden && !MA.app.dmMode)) continue; const P = MA.Crossings.lineOf(w, m); if (MA.Links.poly.nearestOn(P, cumLen(P), x, y).d < (m.width || 0.4) / 2 / 1.25) return true; } return false; };
})(window.MA);
