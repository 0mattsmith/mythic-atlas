/* D&D Map Builder - what a mine holds: ores, gems and treasures for the whole mine, and for sections of it.
   Saved: marker.finds = { kinds: { copper: 3 }, rich: 2, hide: false } on the mine (settlement, settlement.mine or marker); the number is its
   abundance (see LEVEL; an ore that is not listed is impossible) and `due` means the mine still has to follow a change made on the world map.
   cave.sections = [{ id, n, name, color, kinds, rich }] (kinds null = same as the whole mine) and cave.zones = the section number of every cell.
   What is impossible in the mine is impossible in all of its sections, whatever their own list says.
   A vein is a normal cave feature: { kind: 'decor', type: 'ore', ore: 'copper', color }. `laid` marks what the app put down and nobody has touched since. */
'use strict';
(function (MA) {
  const U = MA.util, D = MA.draw, UI = MA.ui, { h } = MA.dom, CS = 5;
  const KINDS = {
    copper: { name: 'Copper', color: '#b87333', g: 'ore' }, tin: { name: 'Tin', color: '#b4bcc0', g: 'ore' }, iron: { name: 'Iron', color: '#96503a', g: 'ore' }, coal: { name: 'Coal', color: '#2b2b31', g: 'ore' }, lead: { name: 'Lead', color: '#69718a', g: 'ore' }, silver: { name: 'Silver', color: '#d3dbe2', g: 'ore' }, gold: { name: 'Gold', color: '#dcb02c', g: 'ore' }, platinum: { name: 'Platinum', color: '#ebe6d3', g: 'ore' }, mithral: { name: 'Mithral', color: '#8fdcec', g: 'ore' }, adamantine: { name: 'Adamantine', color: '#3f6b58', g: 'ore' },
    ruby: { name: 'Rubies', one: 'Ruby', color: '#c4263c', g: 'gem' }, emerald: { name: 'Emeralds', one: 'Emerald', color: '#1f9d5a', g: 'gem' }, sapphire: { name: 'Sapphires', one: 'Sapphire', color: '#2f66cf', g: 'gem' }, amethyst: { name: 'Amethysts', one: 'Amethyst', color: '#9253c9', g: 'gem' }, diamond: { name: 'Diamonds', one: 'Diamond', color: '#d6f0fb', g: 'gem' },
    crystals: { name: 'Glowing crystals', color: '#7fc8e8', g: 'loot', decor: 'crystals' }, fossils: { name: 'Old bones', color: '#efe8d6', g: 'loot', decor: 'bones' }, chest: { name: 'Treasure chests', color: '#7a4a22', g: 'loot', decor: 'chest' }, hoard: { name: 'A gold hoard', color: '#e8c547', g: 'loot', decor: 'hoard' },
    coins: { name: 'Lost coins', color: '#d4a017', g: 'loot', items: [['coins-pile', 'Dropped Purse', 'A miner\'s purse, split along the seam.'], ['coins-pile', 'Buried Wages', 'A month of wages, wrapped in oilcloth.'], ['coins-pile', 'Old Coins', 'Coins with a face nobody remembers.']] },
    relics: { name: 'Relics', color: '#8a5a9e', g: 'loot', items: [['ring', 'Tarnished Ring', 'A heavy ring, too wide for a human hand.'], ['battle-axe', 'Notched Axe', 'Older than the mine it was found in.'], ['tied-scroll', 'Sealed Letter', 'The wax is unbroken. The name on it has faded.'], ['key', 'Iron Key', 'It fits nothing in this mine.']] },
  };
  const GROUPS = [['ore', 'Ores'], ['gem', 'Gems'], ['loot', 'Treasures']], LEVEL = [[0, 'Impossible'], [1, 'Rare'], [1.5, 'Uncommon'], [2, 'Common'], [3, 'Plentiful']], WEIGHT = { 1: 1, 1.5: 2, 2: 4, 3: 9 };
  const FULL = { 1: 0.3, 1.5: 0.5, 2: 0.75, 3: 1 }, LOOT = { 1: 1, 1.5: 2, 2: 3, 3: 4 }; // how full of veins a place gets by its commonest ore; how many of a treasure
  const RICH = [[1, 'Few'], [2, 'Normal'], [3, 'Many']], AREA = { 1: 60, 2: 32, 3: 17 }; // floor squares for each vein
  const USUAL = { copper: 3, iron: 2, coal: 2, silver: 1, gold: 1 }, TINT = ['#c0562b', '#2f7d8c', '#7b5ea7', '#6d8a2f', '#b8862b', '#a83f62', '#3f64a8', '#4f8f63'];
  const OLD = { '#b87333': 'copper', '#c9a227': 'gold', '#8c99a6': 'silver', '#7d4e9e': 'amethyst', '#a33': 'ruby' }; // the colours veins had before they had names
  const app = () => MA.app, clone = (o) => JSON.parse(JSON.stringify(o)), vein = (k) => KINDS[k] && KINDS[k].g !== 'loot';
  const O = MA.Ores = { KINDS };

  // ---------------------------------------------------------------- reading
  O.isMine = (m) => !!m && MA.caveKind(m) === 'mine';
  O.of = (o) => (o.type !== 'ore' ? null : KINDS[o.ore] ? o.ore : OLD[o.color] || null);
  O.nameOf = (o) => { const q = KINDS[O.of(o)]; return q ? (q.one || q.name) + ' Vein' : 'Ore Vein'; };
  // what the mine holds: the user's choice, or what its veins say, or the usual mix
  O.finds = (m, cave) => {
    if (m.finds) return m.finds; const n = {}; for (const o of (cave && cave.objects) || []) { const k = O.of(o); if (k) n[k] = (n[k] || 0) + 1; }
    const list = Object.entries(n).sort((a, b) => b[1] - a[1]), kinds = {}; list.forEach(([k, c], i) => { kinds[k] = !i ? 3 : c * 2 >= list[0][1] ? 2 : 1; }); return { kinds: list.length ? kinds : clone(USUAL), rich: 2, hide: false };
  };
  const own = (m, cave) => m.finds || (m.finds = clone(O.finds(m, cave)));
  const zonesOf = (c) => MA.Cave.dec(c.zones, c.cols * c.rows), cellOf = (c, o) => U.clamp(Math.floor(o.y / CS), 0, c.rows - 1) * c.cols + U.clamp(Math.floor(o.x / CS), 0, c.cols - 1);
  O.sectionAt = (c, x, y) => { if (!c.sections || !c.sections.length || x < 0 || y < 0 || x >= c.W || y >= c.H) return null; const n = zonesOf(c)[cellOf(c, { x, y })]; return n ? c.sections.find((s) => s.n === n) || null : null; };
  const ranked = (kinds) => Object.keys(kinds).filter((k) => KINDS[k] && kinds[k]).sort((a, b) => kinds[b] - kinds[a]);
  const possible = (kinds, base) => { const out = {}; for (const k in kinds) if (kinds[k] && base[k]) out[k] = kinds[k]; return out; }, allowed = (s, base) => { if (!s || !s.kinds) return base; const own = possible(s.kinds, base); return Object.keys(own).length || !Object.keys(s.kinds).length ? own : base; }; // a section that has lost all of its own ores gets what the mine has
  const say = (kinds) => { const l = ranked(kinds); return l.length ? LEVEL.slice(1).reverse().map(([v, word]) => { const q = l.filter((k) => kinds[k] === v).map((k) => KINDS[k].name.replace(/^A /, '').toLowerCase()); return q.length ? word.toLowerCase() + ' ' + q.join(', ') : ''; }).filter(Boolean).join('; ').replace(/^./, (c) => c.toUpperCase()) : 'Nothing at all'; };

  // ---------------------------------------------------------------- putting them in the rock
  const print = (o) => String(U.hashStr([o.type, o.ore, o.x, o.y, o.w, o.h, o.rot, o.color, o.name, o.description, o.value, o.notes, o.lore, o.secrets, o.hidden, o.layer, o.lock, o.group].join('|')));
  O.print = print;
  const ours = (o) => (o.find ? false : o.laid ? o.laid === print(o) : o.type === 'ore' && !o.ore && !!OLD[o.color] && !o.name && !o.notes && !o.lore && !o.secrets && !o.hidden && !o.layer && !o.lock && !o.group && o.w === 6 && o.h === 4);
  // n veins shared out by weight, so the main one is always the main one
  const share = (kinds, n) => { const l = ranked(kinds).filter(vein); if (!l.length) return []; n = Math.max(Math.round(n * FULL[kinds[l[0]]]), l.length); const sum = l.reduce((s, k) => s + WEIGHT[kinds[k]], 0), part = l.map((k) => { const v = (n - l.length) * WEIGHT[kinds[k]] / sum; return { k, n: 1 + Math.floor(v), r: v % 1 }; }); let left = n - part.reduce((s, p) => s + p.n, 0); for (const p of part.slice().sort((a, b) => b.r - a.r)) if (left-- > 0) p.n++; return part.map((p) => [p.k, p.n]); };
  const kindOf = (o) => O.of(o) || (o.kind === 'item' ? (o.type === 'coins-pile' ? 'coins' : 'relics') : Object.keys(KINDS).find((k) => KINDS[k].decor === o.type));
  // fills one section, or the whole mine; replaces only what the app put there itself. keep: what fits the settings stays where it is, the rest goes and what is missing is added
  O.lay = (cave, m, only, keep) => {
    const { cols, rows } = cave, g = MA.Cave.dec(cave.grid, cols * rows), z = zonesOf(cave), secs = cave.sections || [], base = O.finds(m, cave), r = U.rng((Math.random() * 1e9) | 0);
    const known = new Set(secs.map((s) => s.n)), zone = (i) => (known.has(z[i]) ? z[i] : 0), isFloor = (x, y) => x >= 0 && y >= 0 && x < cols && y < rows && g[y * cols + x] === 1, out = { veins: 0, loot: 0 }, drop = new Set();
    const plans = (only ? [only] : [null, ...secs]).map((s) => {
      const n = s ? s.n : 0, kinds = allowed(s, base.kinds), rich = (s && s.kinds && s.rich) || base.rich || 2, wall = [], open = []; let area = 0;
      for (let y = 1; y < rows - 1; y++) for (let x = 1; x < cols - 1; x++) { const i = y * cols + x; if (zone(i) !== n || !isFloor(x, y)) continue; area++;
        let nx = 0, ny = 0, wide = 0; for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) { const f = isFloor(x + a, y + b); if (f) wide++; else if (Math.abs(a) < 2 && Math.abs(b) < 2) { nx += a; ny += b; } }
        const q = { x: (x + 0.5) * CS, y: (y + 0.5) * CS, a: Math.atan2(ny, nx), key: r() * (wide > 26 ? 1 : 3) }; ((nx || ny) ? wall : open).push(q); }
      wall.sort((a, b) => a.key - b.key); open.sort((a, b) => a.key - b.key);
      const want = !area ? {} : Object.fromEntries(share(kinds, area / AREA[rich]).concat(ranked(kinds).filter((k) => !vein(k)).map((k) => [k, k === 'hoard' ? 1 : Math.max(1, Math.round(LOOT[kinds[k]] * { 1: 0.6, 2: 1, 3: 1.6 }[rich]))])));
      for (const o of cave.objects) if (ours(o) && zone(cellOf(cave, o)) === n) { const k = kindOf(o); if (keep && want[k] > 0) { want[k]--; if (!vein(k) && !!o.hidden !== !!base.hide) { o.hidden = !!base.hide; o.laid = print(o); } } else drop.add(o); }
      return { want, wall, open };
    });
    cave.objects = cave.objects.filter((o) => !drop.has(o));
    const taken = cave.objects.map((o) => [o.x, o.y, o.kind === 'poi' ? 9 : o.type === 'timber' ? 2 : Math.max(o.w || 3, o.h || 3) / 2]), tracks = cave.lines.filter((l) => l.points.length > 1);
    const free = (x, y, rad) => !taken.some((t) => Math.hypot(t[0] - x, t[1] - y) < t[2] + rad) && !tracks.some((l) => MA.geom.distToPolyline(x, y, l.points, l.closed) < (l.width || 3) / 2 + 2);
    for (const { want, wall, open } of plans) {
      const put = (list, rad, make) => { for (const q of list) { if (!free(q.x, q.y, rad)) continue; const o = make(q); o.laid = print(o); cave.objects.push(o); taken.push([o.x, o.y, rad]); return true; } return false; };
      const decor = (type, q, rot) => { const d = MA.CAVE_FEATURES[type]; return { id: U.uid('ob'), kind: 'decor', type, x: q.x, y: q.y, w: d.w, h: d.h, rot, color: '', name: '', notes: '' }; };
      const veins = Object.keys(want).filter(vein).flatMap((k) => Array(want[k]).fill(k)); for (const k of veins.sort(() => r() - 0.5)) if (put(wall.concat(open), 3, (q) => { const o = decor('ore', { x: q.x + Math.cos(q.a) * 0.8, y: q.y + Math.sin(q.a) * 0.8 }, q.a + Math.PI / 2 + (r() - 0.5) * 0.4); o.ore = k; o.color = KINDS[k].color; return o; })) out.veins++;
      for (const k of Object.keys(want).filter((q) => !vein(q))) { const d = KINDS[k]; for (let i = 0; i < want[k]; i++) if (put(open.concat(wall), k === 'hoard' ? 6 : 3, (q) => { let o; if (d.decor) o = decor(d.decor, q, d.decor === 'chest' ? 0 : r() * 6.283); else { const [icon, name, text] = r.pick(d.items); o = { id: U.uid('ob'), kind: 'item', type: icon, x: q.x, y: q.y, w: 3, h: 3, rot: 0, name, description: text, value: '', notes: '', hidden: false, color: '#b8860b' }; } if (base.hide) o.hidden = true; return o; })) out.loot++; }
    }
    if (!only && m.finds) { delete m.finds.due; delete m.finds.was; } const now = wishes(cave, m); cave.laidFor = only ? Object.assign({}, cave.laidFor, { [only.n]: now[only.n] }) : now; return out;
  };
  // a slider moved for the whole mine moves the sections with their own amounts by as many steps; an ore that becomes possible is possible in them too
  const step = (v) => Math.max(0, LEVEL.findIndex((q) => q[0] === (v || 0)));
  const shift = (cave, was, now) => { for (const s of cave.sections || []) if (s.kinds) for (const k in now) { if (!was[k]) s.kinds[k] = s.kinds[k] || now[k]; else if (s.kinds[k] && now[k] !== was[k]) s.kinds[k] = LEVEL[U.clamp(step(s.kinds[k]) + step(now[k]) - step(was[k]), 1, LEVEL.length - 1)][0]; } };
  // makes the mine follow its settings; a section named after an ore that has become impossible is named after what it has now
  O.settle = (cave, m, only) => {
    const base = O.finds(m, cave).kinds, word = (k) => (KINDS[k].one || KINDS[k].name) + ' Workings';
    for (const s of cave.sections || []) { const k = Object.keys(KINDS).find((q) => vein(q) && s.name.includes(word(q))); if (!k || !s.kinds || allowed(s, base)[k]) continue; const top = ranked(allowed(s, base)).find(vein), want = s.name.replace(word(k), top ? word(top) : 'Old Workings').replace(/ \d+$/, ''); let name = want; for (let i = 2; cave.sections.some((q) => q !== s && q.name === name); i++) name = want + ' ' + i; s.name = name; if (top) s.color = KINDS[top].color; }
    return O.lay(cave, m, only, true);
  };
  // veins the user placed or changed, of an ore that is impossible here
  O.strays = (cave, m) => { const base = O.finds(m, cave).kinds, secs = cave.sections || [], z = zonesOf(cave); return cave.objects.filter((o) => { const k = O.of(o), n = k && z[cellOf(cave, o)]; return k && !allowed(n ? secs.find((s) => s.n === n) : null, base)[k]; }); };
  // what each section (0 = the rest of the mine) should hold, to tell when the map is behind the settings
  const wishes = (cave, m) => { const f = O.finds(m, cave), n = {}; for (const v of zonesOf(cave)) n[v] = (n[v] || 0) + 1; const out = {}; for (const s of [null, ...(cave.sections || [])]) { const k = s ? s.n : 0; out[k] = String(U.hashStr(JSON.stringify([allowed(s, f.kinds), (s && s.kinds && s.rich) || f.rich, !!f.hide, n[k] || 0]))); } return out; };

  // ---------------------------------------------------------------- cutting a mine into sections
  O.split = (cave, m, count) => {
    const { cols, rows } = cave, N = cols * rows, g = MA.Cave.dec(cave.grid, N), floor = []; for (let i = 0; i < N; i++) if (g[i]) floor.push(i); if (floor.length < count * 4) return 0;
    const near = (i, all) => { const x = i % cols, out = []; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const j = i + b * cols + a; if ((a || b) && x + a >= 0 && x + a < cols && j >= 0 && j < N && (all || g[j])) out.push(j); } return out; };
    const spread = (seeds) => { const d = new Float32Array(N).fill(1e6), who = new Int16Array(N).fill(-1), q = seeds.slice(); seeds.forEach((s, k) => { d[s] = 0; who[s] = k; }); for (let k = 0; k < q.length; k++) for (const j of near(q[k])) if (who[j] < 0) { who[j] = who[q[k]]; d[j] = d[q[k]] + 1; q.push(j); } return { d, who }; };
    const far = (d) => floor.reduce((b, i) => (d[i] > d[b] ? i : b), floor[0]), e = cave.entrance ? Math.round(cave.entrance[1]) * cols + Math.round(cave.entrance[0]) : floor[0], from = spread([g[e] ? e : floor[0]]).d, seeds = [far(from)];
    while (seeds.length < count) seeds.push(far(spread(seeds).d));
    let who = null; for (let t = 0; t < 5; t++) { who = spread(seeds).who; if (t === 4) break; seeds.forEach((s, k) => { const mine = floor.filter((i) => who[i] === k); let x = 0, y = 0; for (const i of mine) { x += i % cols; y += (i / cols) | 0; } x /= mine.length; y /= mine.length; seeds[k] = mine.reduce((b, i) => (Math.hypot(i % cols - x, ((i / cols) | 0) - y) < Math.hypot(b % cols - x, ((b / cols) | 0) - y) ? i : b), mine[0]); }); }
    // floor cut off from every seed joins the nearest section, and each section reaches a little into the rock around it
    for (const i of floor) if (who[i] < 0) who[i] = seeds.reduce((b, s, k) => { const dist = (q) => Math.hypot(q % cols - i % cols, ((q / cols) | 0) - ((i / cols) | 0)); return dist(s) < dist(seeds[b]) ? k : b; }, 0);
    for (let t = 0; t < 2; t++) { const w = who.slice(); for (let i = 0; i < N; i++) if (who[i] < 0) { const j = near(i, true).find((q) => who[q] >= 0); if (j != null) w[i] = who[j]; } who = w; }
    const kinds = O.finds(m, cave).kinds, veins = ranked(kinds).filter(vein), loot = ranked(kinds).filter((k) => !vein(k)), mains = veins.filter((k) => kinds[k] >= 2).length ? veins.filter((k) => kinds[k] >= 2) : veins.slice(0, 1), minor = veins.filter((k) => !mains.includes(k)), deep = seeds.map((s, k) => k).sort((a, b) => from[seeds[b]] - from[seeds[a]]), names = new Set();
    cave.sections = seeds.map((s, k) => {
      const main = mains[k % mains.length], next = mains[(k + 1) % mains.length], own = {}; if (next && next !== main) own[next] = 1; minor.forEach((q, i) => { if (i % seeds.length === k) own[q] = kinds[q]; }); if (main) own[main] = 3; loot.forEach((q, i) => { if (deep[i % deep.length] === k) own[q] = kinds[q]; });
      const what = main ? (KINDS[main].one || KINDS[main].name) + ' Workings' : 'Workings', dx = s % cols / cols, dy = ((s / cols) | 0) / rows, way = (dy < 0.4 ? 'North' : dy > 0.6 ? 'South' : '') + (dx < 0.35 ? (dy < 0.4 || dy > 0.6 ? ' West' : 'West') : dx > 0.65 ? (dy < 0.4 || dy > 0.6 ? ' East' : 'East') : ''); let name = what; if (names.has(name) && way) name = way + ' ' + what; for (let i = 2; names.has(name); i++) name = what + ' ' + i; names.add(name);
      const again = Math.floor(k / Math.max(1, mains.length)); return { id: U.uid('sec'), n: k + 1, name, color: main ? U.shade(KINDS[main].color, -0.3 * (again % 3)) : TINT[k % TINT.length], kinds: own, rich: null }; // tinted like its ore, darker the second time
    });
    const z = new Uint8Array(N); for (let i = 0; i < N; i++) z[i] = who[i] + 1; cave.zones = MA.Cave.enc(z); return count;
  };

  // ---------------------------------------------------------------- drawing
  O.draw = (ctx, o, line, ink) => {
    const { w, h: hh } = o, q = KINDS[O.of(o)], gem = q && q.g === 'gem', col = o.color || (q ? q.color : '#c9a227'), seed = U.hashStr(o.id) % 997, rnd = (k, s) => U.hash2(k, seed, s); ctx.lineWidth = line; ctx.strokeStyle = ink; ctx.lineJoin = 'round';
    ctx.beginPath(); for (let i = 0; i < 11; i++) { const a = i / 11 * 6.283, k = 0.8 + rnd(i, 1) * 0.24; ctx.lineTo(Math.cos(a) * w / 2 * k, Math.sin(a) * hh / 2 * k); } ctx.closePath(); ctx.fillStyle = '#7d746a'; ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(30,22,14,.35)'; ctx.beginPath(); ctx.moveTo(-w * 0.32, -hh * 0.1); ctx.lineTo(-w * 0.05, hh * 0.22); ctx.lineTo(w * 0.24, -hh * 0.18); ctx.stroke(); ctx.strokeStyle = ink;
    const n = gem ? 5 : 8, s = Math.min(w, hh); for (let k = 0; k < n; k++) {
      const x = ((k + 0.5) / n - 0.5) * w * 0.74, y = (rnd(k, 2) - 0.5) * hh * 0.5, a = s * (gem ? 0.15 : 0.1) * (0.8 + rnd(k, 3) * 0.6); ctx.beginPath();
      if (gem) { ctx.moveTo(x, y - a * 1.3); ctx.lineTo(x + a, y - a * 0.3); ctx.lineTo(x, y + a * 1.3); ctx.lineTo(x - a, y - a * 0.3); } else for (let i = 0; i < 6; i++) { const t = i / 6 * 6.283, b = a * (0.8 + rnd(k * 9 + i, 4) * 0.5); ctx.lineTo(x + Math.cos(t) * b * 1.3, y + Math.sin(t) * b); }
      ctx.closePath(); ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = line * 0.6; ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.beginPath(); ctx.arc(x - a * 0.3, y - a * 0.3, a * 0.28, 0, 7); ctx.fill();
    }
  };
  let shapes = { key: null };
  const shapesOf = (ed) => {
    const c = ed.cave; if (shapes.key === c.zones && shapes.cave === c && shapes.g === ed.geom) return shapes.list; const z = zonesOf(c);
    const list = (c.sections || []).map((s) => { const pts = []; for (let i = 0; i < z.length; i++) if (z[i] === s.n && ed.g[i]) pts.push([i % c.cols, (i / c.cols) | 0]); let at = null; if (pts.length) { const x = pts.reduce((a, p) => a + p[0], 0) / pts.length, y = pts.reduce((a, p) => a + p[1], 0) / pts.length; at = pts.reduce((b, p) => (Math.hypot(p[0] - x, p[1] - y) < Math.hypot(b[0] - x, b[1] - y) ? p : b)); at = [(at[0] + 0.5) * CS, (at[1] + 0.5) * CS]; } return { id: s.id, n: s.n, at, path: MA.Cave.toPath(MA.Cave.contours(z, c.cols, c.rows, (v) => v === s.n, 11)) }; });
    shapes = { key: c.zones, cave: c, g: ed.geom, list }; return list;
  };
  const shown = (ed, opts) => ed.cave.sections && ed.cave.sections.length && app().dmMode && !(opts && opts.export) && ed.layerOn('sections');
  const E = MA.CaveEditor.prototype, wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, base, ...a); }; };
  wrap(E, 'drawBackground', function (base, ctx, z, opts) {
    base.call(this, ctx, z, opts); if (!shown(this, opts) || !this.layerOn('rock')) return; const list = shapesOf(this); ctx.save(); ctx.clip(this.geom.floor, 'evenodd');
    for (const q of list) { const s = this.cave.sections.find((x) => x.id === q.id); if (!s) continue; const on = this.zoneAt === s.id; ctx.globalAlpha = on ? 0.42 : 0.24; ctx.fillStyle = s.color; ctx.fill(q.path, 'evenodd'); ctx.globalAlpha = on ? 1 : 0.7; ctx.strokeStyle = s.color; ctx.lineWidth = Math.max(0.5, 2 / z); ctx.stroke(q.path); } ctx.restore();
  });
  wrap(E, 'drawOverlay', function (base, ctx, z, opts) {
    base.call(this, ctx, z, opts); if (!shown(this, opts)) return; for (const q of shapesOf(this)) { const s = this.cave.sections.find((x) => x.id === q.id); if (s && q.at) D.text(ctx, s.name, q.at[0], q.at[1], { size: U.clamp(15 / z, 2, 14), font: 'MedievalSharp', color: U.shade ? U.shade(s.color, -0.35) : s.color, halo: 'rgba(255,248,230,.92)' }); }
  });
  wrap(E, 'layerList', function (base) { const l = base.call(this); if (O.isMine(this.marker) && app().dmMode) l.splice(1, 0, ['sections', 'Mine sections']); return l; });

  // ---------------------------------------------------------------- tools: place one ore, paint a section
  wrap(E, 'open', function (base, w, m, c) { this.zoneAt = null; if (O.isMine(m) && m.finds && m.finds.due) { if (/1/.test(c.grid || '')) { if (m.finds.was) { shift(c, m.finds.was, m.finds.kinds); delete m.finds.was; } O.settle(c, m); app().changed(); } else delete m.finds.due; } return base.call(this, w, m, c); });
  wrap(E, 'toolSections', function (base) {
    const l = base.call(this), at = l.findIndex((s) => s.title === 'Camp & Mining') + 1, place = Object.entries(KINDS).filter(([k]) => vein(k)).map(([k, q]) => ({ id: 'place:decor:ore-' + k, label: q.one || q.name, icon: q.g === 'gem' ? 'gems' : 'ore', swatch: q.color, draggable: true, hint: `Click to place a vein of ${q.name.toLowerCase()}. Hold Shift while dragging to place many.` }));
    l.splice(at, 0, { title: 'Ores & Gems', items: place }); if (O.isMine(this.marker) && app().dmMode) l.splice(2, 0, { title: 'Mine Sections', items: [{ id: 'zone:paint', label: 'Paint section', icon: 'treasure-map', hint: 'Drag over the tunnels that belong to the open section. [ and ] change the brush size.' }, { id: 'zone:rub', label: 'Rub out', icon: 'trash-can', hint: 'Drag to take tunnels out of any section. Nothing in the mine is deleted.' }] }); return l;
  });
  wrap(E, 'objDefFor', function (base, kind, type) { return base.call(this, kind, /^ore-/.test(type) ? 'ore' : type); });
  wrap(E, 'newObject', function (base, kind, type, x, y) { const k = kind === 'decor' && /^ore-/.test(type) ? type.slice(4) : null, o = base.call(this, kind, k ? 'ore' : type, x, y); if (o && KINDS[k]) { o.ore = k; o.color = KINDS[k].color; } return o; });
  wrap(E, 'isBrush', function (base) { return base.call(this) || this.tool.startsWith('zone:'); });
  const addSection = (ed) => { const c = ed.cave, list = c.sections || (c.sections = []); let n = 1; while (list.some((s) => s.n === n)) n++; let i = list.length + 1; while (list.some((s) => s.name === 'Section ' + i)) i++; const s = { id: U.uid('sec'), n, name: 'Section ' + i, color: TINT[(n - 1) % TINT.length], kinds: null, rich: null }; list.push(s); ed.zoneAt = s.id; return s; };
  const openSection = (ed) => (ed.cave.sections || []).find((s) => s.id === ed.zoneAt);
  wrap(E, 'pointerDown', function (base, e, ...a) { const paint = this.tool === 'zone:paint' && e.button !== 1, fresh = paint && !openSection(this); base.call(this, e, ...a); if (fresh && this.drag && this.drag.kind === 'paint') { addSection(this); this.paintAt(a[0], a[1]); } }); // the first dab makes the section
  wrap(E, 'paintAt', function (base, wx, wy) {
    if (!this.tool.startsWith('zone:')) return base.call(this, wx, wy); const c = this.cave, s = this.tool === 'zone:paint' ? openSection(this) : null; if (this.tool === 'zone:paint' && !s) return; const z = zonesOf(c), v = s ? s.n : 0, r = this.brush, cx = wx / CS - 0.5, cy = wy / CS - 0.5; let ch = false;
    for (let y = Math.max(0, Math.round(cy - r)); y <= Math.min(c.rows - 1, Math.round(cy + r)); y++) for (let x = Math.max(0, Math.round(cx - r)); x <= Math.min(c.cols - 1, Math.round(cx + r)); x++) if ((r === 0 || Math.hypot(x - cx, y - cy) <= r + 0.25) && z[y * c.cols + x] !== v) { z[y * c.cols + x] = v; ch = true; }
    if (ch) { c.zones = MA.Cave.enc(z); app().requestRender(); }
  });
  wrap(E, 'pointerUp', function (base, ...a) { const zone = this.drag && this.drag.kind === 'paint' && this.tool.startsWith('zone:'); base.apply(this, a); if (zone) { if (this.g.some((v) => v === 1)) O.settle(this.cave, this.marker); app().requestRender(); UI.refreshPanel(); } });

  // ---------------------------------------------------------------- the right panel
  const icon = (n) => MA.icon.svg(n), btn = (label, action, o) => h('button', Object.assign({ type: 'button', class: 'btn' + (o && o.primary ? ' primary' : ''), onclick: action }, o && o.disabled ? { disabled: true } : {}), label);
  const select = (label, opts, v, set) => { const s = h('select', { 'aria-label': label }, opts.map(([k, n]) => h('option', { value: k, selected: String(k) === String(v) }, n))); s.addEventListener('change', () => set(s.value)); return s; };
  // one slider for each ore, gem and treasure; `list` leaves out what is impossible in the whole mine
  const picker = (kinds, change, list, where) => {
    const box = h('div', { class: 'or-pick' }); for (const [g, title] of GROUPS) { const rows = Object.entries(KINDS).filter(([k, q]) => q.g === g && (!list || list[k])); if (!rows.length) continue; box.append(h('div', { class: 'or-g' }, title), ...rows.map(([k, q]) => {
      const word = h('output', {}, LEVEL[step(kinds[k])][1]), key = where + k, s = h('input', { type: 'range', min: 0, max: LEVEL.length - 1, step: 1, value: step(kinds[k]), 'aria-label': 'Abundance of ' + q.name.toLowerCase(), 'aria-valuetext': word.textContent, 'data-or': key }), row = h('label', { class: 'or-row' + (kinds[k] ? '' : ' none') }, h('i', { style: { background: q.color } }), h('span', {}, q.name), s, word);
      s.addEventListener('input', () => { const v = LEVEL[+s.value]; word.textContent = v[1]; s.setAttribute('aria-valuetext', v[1]); row.classList.toggle('none', !v[0]); });
      s.addEventListener('change', () => { const v = LEVEL[+s.value][0]; change((l) => { if (v) l[k] = v; else delete l[k]; }, k, v); const el = document.querySelector(`#panel [data-or="${key}"]`); if (el) el.focus({ preventScroll: true }); }); return row; })); }
    return box;
  };
  const line = (label, el) => h('div', { class: 'or-line' }, h('span', {}, label), el), sum = (r) => `${r.veins} vein${r.veins === 1 ? '' : 's'}${r.loot ? ` and ${r.loot} treasure${r.loot === 1 ? '' : 's'}` : ''}`;
  const finds = (ed, m, cave, title) => {
    // in the mine it changes at once; from the world map it changes when the mine is next entered
    const f = O.finds(m, cave), edit = (fn) => { ed.checkpoint(); const q = own(m, cave); fn(q); if (ed.kind === 'cave') { if (cave.grid && ed.g.some((v) => v === 1)) O.settle(cave, m); app().requestRender(); } else q.due = true; app().changed(); UI.refreshPanel(); };
    const slide = (fn) => edit((q) => { const was = clone(q.kinds); fn(q.kinds); if (ed.kind === 'cave') shift(cave, was, q.kinds); else if (!q.was) q.was = was; });
    return h('div', { class: 'or-sec' }, h('div', { class: 'form-h' }, title), h('p', { class: 'hint' }, say(f.kinds) + '.'), picker(f.kinds, slide, null, 'm:'), h('div', { class: 'btn-row' }, btn('Set all to Impossible', () => edit((q) => { q.kinds = {}; }), { disabled: !ranked(f.kinds).length })), line('Veins in the mine', select('How many veins the mine has', RICH, f.rich || 2, (v) => edit((q) => { q.rich = +v; }))), ranked(f.kinds).some((k) => !vein(k)) ? h('label', { class: 'fld chk' }, h('input', { type: 'checkbox', checked: !!f.hide, onchange: (e) => edit((q) => { q.hide = e.target.checked; }) }), h('span', {}, 'Hide the treasures from players')) : null);
  };
  let parts = 4;
  O.panel = (ed) => {
    const m = ed.marker, c = ed.cave; if (!O.isMine(m) || !app().dmMode) return null; const secs = c.sections || [], box = finds(ed, m, c, 'Found in this mine'), dug = ed.g.some((v) => v === 1), base = O.finds(m, c).kinds, stray = dug ? O.strays(c, m) : [], edit = (fn) => { ed.checkpoint(); const r = fn(); ed.sel = null; app().changed(); app().requestRender(); UI.refreshPanel(); return r; };
    const now = wishes(c, m), late = (n) => dug && !!(m.finds || secs.length) && (c.laidFor || {})[n] !== now[n], stale = Object.keys(now).some(late);
    box.append(h('div', { class: 'btn-row' }, btn('Spawn them in the mine', () => MA.dom.toast(sum(edit(() => O.lay(c, m))) + ' spawned.'), { primary: stale, disabled: !dug })), h('p', { class: 'hint' }, !dug ? 'Dig some tunnels first, then spawn them.' : stale ? 'What is in the mine does not match these settings yet. Move a slider or press this button to bring it in line.' : 'The mine follows the sliders straight away. This button puts everything in new places. Anything you placed or changed yourself stays.'));
    if (stray.length && !stale) box.append(h('p', { class: 'hint or-stray' }, `You placed or changed ${stray.length === 1 ? 'a vein' : stray.length + ' veins'} here of an ore that is Impossible: ${[...new Set(stray.map((o) => KINDS[O.of(o)].name.toLowerCase()))].join(', ')}.`), h('div', { class: 'btn-row' }, btn(stray.length === 1 ? 'Remove it' : 'Remove them', () => edit(() => { const gone = new Set(stray); c.objects = c.objects.filter((o) => !gone.has(o)); }))));
    box.appendChild(h('div', { class: 'form-h' }, 'Sections of the mine'));
    if (!secs.length) box.appendChild(h('p', { class: 'hint' }, 'Give each part of the mine its own ores, such as copper in the north and iron in the south.')); else if (secs.some((s) => s.kinds)) box.appendChild(h('p', { class: 'hint' }, 'A section can have its own amounts, and the sliders above turn every section up or down together. What is Impossible in the mine is Impossible everywhere in it.'));
    for (const s of secs) { const on = ed.zoneAt === s.id, row = h('div', { class: 'or-part' + (on ? ' on' : '') }, h('button', { type: 'button', class: 'or-head', 'aria-expanded': String(on), onclick: () => { ed.zoneAt = on ? null : s.id; app().requestRender(); UI.refreshPanel(); } }, h('i', { style: { background: s.color } }), h('span', {}, h('b', {}, s.name), h('small', {}, s.kinds ? say(allowed(s, base)) : 'Same as the whole mine')))); box.appendChild(row); if (!on) continue;
      row.appendChild(h('div', { class: 'or-body' }, UI.form(s, [{ k: 'name', label: 'Name' }, { k: 'color', label: 'Colour on the map', type: 'color' }], () => app().requestRender()),
        h('div', { class: 'btn-row' }, btn(ed.tool === 'zone:paint' ? 'Stop painting' : 'Paint its tunnels', () => { app().setTool(ed.tool === 'zone:paint' ? 'select' : 'zone:paint'); UI.refreshPanel(); }), btn('Rub out', () => { app().setTool('zone:rub'); UI.refreshPanel(); })),
        h('label', { class: 'fld chk' }, h('input', { type: 'checkbox', checked: !s.kinds, onchange: (e) => edit(() => { s.kinds = e.target.checked ? null : clone(base); O.settle(c, m, s); }) }), h('span', {}, 'Same as the whole mine')),
        s.kinds ? (ranked(base).length ? picker(s.kinds, (fn) => edit(() => { s.kinds = clone(allowed(s, base)); fn(s.kinds); O.settle(c, m, s); }), base, s.id + ':') : h('p', { class: 'hint' }, 'Everything is Impossible in this mine. Raise a slider for the whole mine first.')) : null, s.kinds ? line('Veins here', select('How many veins this section has', [['', 'Same as the mine'], ...RICH], s.rich || '', (v) => edit(() => { s.rich = +v || null; O.settle(c, m, s); }))) : null,
        h('div', { class: 'btn-row' }, btn('Spawn in this section', () => { const r = edit(() => O.lay(c, m, s)); MA.dom.toast(r.veins + r.loot ? `${sum(r)} spawned in ${s.name}.` : 'Nothing fits here yet. Paint some tunnels into this section first.'); }, { primary: late(s.n), disabled: !dug }), btn('Remove section', () => edit(() => { const z = zonesOf(c); for (let i = 0; i < z.length; i++) if (z[i] === s.n) z[i] = 0; c.zones = MA.Cave.enc(z); c.sections = secs.filter((q) => q !== s); ed.zoneAt = null; O.settle(c, m); })))));
    }
    box.appendChild(h('div', { class: 'btn-row' }, btn('Add a section', () => { edit(() => addSection(ed)); app().setTool('zone:paint'); UI.refreshPanel(); }), h('span', { class: 'or-split' }, btn('Split it for me', async () => {
      if (secs.length && !(await MA.dom.confirm('Split the mine again?', 'This replaces the sections you have now. You can undo it with Ctrl+Z.'))) return; const r = edit(() => { ed.zoneAt = null; return O.split(c, m, parts) ? O.lay(c, m) : null; }); MA.dom.toast(r ? `Split into ${parts} sections. ${sum(r)} spawned.` : 'There is not enough dug out to split.'); }, { disabled: !dug }), select('How many sections', [2, 3, 4, 5, 6, 7, 8].map((n) => [n, 'into ' + n]), parts, (v) => { parts = +v; })))); return box;
  };
  // the same sliders in the dialog that makes the mine
  O.setup = (m) => {
    const f = clone(m.finds || { kinds: USUAL, rich: 2, hide: false }), sum = h('p', { class: 'hint' }), pick = h('div', { class: 'or-two' }); let split = 0; const show = () => { sum.textContent = say(f.kinds) + '.'; }, draw = () => { pick.replaceChildren(picker(f.kinds, (fn) => { fn(f.kinds); show(); }, null, 'd:')); show(); }; draw();
    return { el: h('div', { class: 'or-sec' }, h('div', { class: 'ts-opts-t' }, 'WHAT CAN BE FOUND HERE'), sum, pick, h('div', { class: 'btn-row' }, btn('Set all to Impossible', () => { f.kinds = {}; draw(); })), line('Veins in the mine', select('How many veins the mine has', RICH, f.rich || 2, (v) => { f.rich = +v; })), line('Sections with their own main ore', select('How many sections', [[0, 'None'], ...[2, 3, 4, 5, 6, 7, 8].map((n) => [n, String(n)])], 0, (v) => { split = +v; }))), read: () => { delete f.due; delete f.was; return { finds: f, parts: split }; } };
  };
  // on the world map: a mine, or the mine of a mining town
  wrap(UI, 'propsPanel', function (base, ed, ...a) {
    const el = base.call(this, ed, ...a); try {
      if (!ed || ed.kind !== 'world' || !app().dmMode || !ed.sel || !['settlement', 'marker'].includes(ed.sel.type) || (ed.multiList && ed.multiList()) || el.classList.contains('ld-panel')) return el; const s = ed.getSel(), m = O.isMine(s) ? s : ed.sel.type === 'settlement' && MA.hasMine(s) ? s.mine || MA.mineOf(s) : null; if (!m) return el;
      const cave = m.caveId && ed.world.caves && ed.world.caves[m.caveId], box = finds(ed, m, cave, m === s ? 'Found in this mine' : 'Found in its mine'); box.appendChild(h('p', { class: 'hint' }, cave ? 'The mine follows these when you next enter it. Its sections can have their own amounts.' : 'The mine is filled with these when you first enter it and have its tunnels generated.'));
      const at = [...el.children].find((q) => q.classList.contains('form')); if (at && at.nextSibling) el.insertBefore(box, at.nextSibling); else el.appendChild(box);
    } catch (e) { console.error(e); } return el;
  });

  // ---------------------------------------------------------------- right-click in a mine
  wrap(MA.Menu, 'groundItems', function (base, ed, wx, wy) {
    const items = base.call(this, ed, wx, wy); if (ed.kind !== 'cave' || !O.isMine(ed.marker) || !app().dmMode) return items; const s = O.sectionAt(ed.cave, wx, wy), all = Object.entries(KINDS).filter(([k]) => vein(k)), extra = [{ label: 'Spawn ore here', icon: 'ore', sub: all.map(([k, q]) => ({ label: q.one || q.name, icon: q.g === 'gem' ? 'gems' : 'ore', action: () => ed.placeAt('decor', 'ore-' + k, wx, wy) })) }];
    if (s) extra.push({ label: 'Ores of ' + s.name, icon: 'treasure-map', action: () => { ed.sel = null; ed.zoneAt = s.id; UI.setTab('props'); app().requestRender(); } }); items.splice(1, 0, ...extra); return items;
  });
})(window.MA);
