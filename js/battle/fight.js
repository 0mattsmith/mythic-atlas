/* D&D Map Builder - the rules of a battle on a battle map. MA.Fight = F. The window side of it is in fight-ui.js.
   Turn based, five feet to a square, after the System Reference Document 5.2.1 (2024 rules), a little simpler.

   Saved: battle.fight = { on (0 = people are being put in place), round, at (whose turn: a place in order), order: [ids of tokens],
     ai: { foe, friend } (1 = the app plays that side), log: [[round, text, side]], start: { ... },
     f: { [token id]: { hp, max, temp (not for player characters: theirs live in the party), roll, move, act, bonus, react, once, hits, dead, fx: [...] } } }
     s.keep = { id, use }: a spell that strikes again each turn while its caster holds it. s.trick: what a rogue's next sneak attack does besides.
     fx: { k (kind), by (who did it), end: 'start' | 'end' of `by`'s turn number `n`, save: [ability, dc] tried at the end of each own turn, conc }
   After it: battle.last = { won, round, day, xp, foes, pcs }.
   A token may be there only for the battle: o.guest. A fallen one that stays on the map: o.dead.

   Everything somebody does goes through F.act(battle, id, what, data), so that players on other computers can use the same door later.
   Player characters: numbers from MA.Party.stats, changes only with MA.Party.act. */
'use strict';
(function (MA) {
  const F = MA.Fight = {}, U = MA.util, A = MA.BattleArt, BM = MA.BattleMaps, K = MA.Foes, G = A.GROUND, T = () => MA.BATTLE_THINGS, P = () => MA.Party, D = () => MA.Dice, C = 2.5, SQ = 5;
  const app = () => MA.app, ABIL = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
  const wait = (ms) => new Promise((r) => setTimeout(r, F.quick ? 0 : ms)); F.quick = false; // tests set it
  const hear = new Set(); F.on = (f) => { hear.add(f); return () => hear.delete(f); }; const tell = (what, d) => { for (const f of [...hear]) try { f(what, d); } catch (e) { console.error(e); } };

  // ---------------------------------------------------------------- who is who
  F.token = (b, id) => b.objects.find((o) => o.id === id) || null; F.size = (o) => Math.max(1, Math.round(o.w / 4.3)); F.at = (o) => { const n = F.size(o); return [Math.round(o.x / SQ - n / 2), Math.round(o.y / SQ - n / 2)]; };
  F.pc = (o) => (o.pc && P() ? P().get(o.pc) : null); F.side = (o) => (o.side === 'foe' ? 'foe' : 'friend'); F.st = (b, o) => (b.fight && b.fight.f[o.id]) || null;
  F.name = (o) => { const pc = F.pc(o); if (pc) return pc.name; const dm = app().dmMode, KN = MA.Known; if (dm || !KN || !KN.has || KN.has(o, 'name')) { const n = o.name || o.role || 'Somebody', r = String(o.role || ''); return !r || o.guest || MA.NPCS.isMonster(o.type) || n.toLowerCase().includes(r.toLowerCase()) ? n : `${n.split(' ')[0]} the ${r.toLowerCase()}`; } return 'The ' + String(o.role || K.of(o).name).toLowerCase(); };
  // everything the rules need to know about a fighter, in one shape
  F.sheet = (o) => {
    const pc = F.pc(o); if (pc) {
      const s = P().stats(pc), shield = /shield/.test(s.from), hits = s.attacks.map((a) => { const q = MA.HeroGear.get(a.id), p = (q && q.p) || {}, far = p.range || p.thrown, both = a.two && !shield; return { id: a.id, name: a.name, icon: a.icon, n: a.n, dice: both ? a.two : a.dice, add: a.dmg, kind: a.kind, reach: q && q.ranged ? 0 : p.reach ? 10 : 5, range: far ? far.split('/').map(Number) : null, light: !!p.light, sneak: a.sneak, mastery: a.mastery, low3: a.gwf === 'both' || (a.gwf === 'two' && both), heavy: !!p.heavy }; });
      return { pc, name: pc.name, ac: s.ac, hp: s.hp, speed: s.speed, init: s.init, mods: s.mod, saves: s.saves, multi: s.multi, crit: s.crit, sly: pc.cls === 'rogue' && s.level > 1, no: [], half: [], twice: [], free: [], hits, stats: s, level: s.level };
    }
    const k = K.of(o), own = o.stat || {}; return Object.assign({}, k, { name: k.name, ac: own.ac || k.ac, hp: own.hp || k.hp });
  };
  F.hp = (b, o) => { const pc = F.pc(o), s = F.st(b, o); if (pc) { const q = P().stats(pc); return { hp: q.now, max: q.hp, temp: pc.temp || 0 }; } return s ? { hp: s.hp, max: s.max, temp: s.temp || 0 } : { hp: 0, max: 1, temp: 0 }; };
  const has = F.has = (b, o, k) => { const s = F.st(b, o); return s ? s.fx.find((q) => q.k === k) : null; }; const OUT = ['asleep', 'laughing', 'held', 'paralysed', 'dazed', 'turned'];
  F.up = (b, o) => { const s = F.st(b, o); return !!s && !s.dead && F.hp(b, o).hp > 0; }; F.able = (b, o) => F.up(b, o) && !OUT.some((k) => has(b, o, k));
  F.fighters = (b, side) => (b.fight ? b.fight.order : []).map((id) => F.token(b, id)).filter((o) => o && (!side || F.side(o) === side)); F.foesOf = (b, o) => F.fighters(b).filter((q) => F.side(q) !== F.side(o) && F.up(b, q));
  F.now = (b) => (b.fight && b.fight.on ? F.token(b, b.fight.order[b.fight.at]) : null); F.ac = (b, o) => { let n = F.sheet(o).ac; if (has(b, o, 'magearmour')) n = Math.max(n, 13 + F.sheet(o).mods.dex); if (has(b, o, 'faith')) n += 2; if (has(b, o, 'haste')) n += 2; if (has(b, o, 'shield')) n += 5; return n; };
  F.played = (b, o) => !F.pc(o) && !!b.fight.ai[F.side(o)]; // by the app
  F.speed = (b, o) => { const k = F.sheet(o); let n = Math.max(k.speed, k.fly || 0); if (has(b, o, 'haste')) n *= 2; if (has(b, o, 'slow')) n -= 10; if (b.fight && F.foesOf(b, o).some((q) => has(b, q, 'guardians') && F.gap(o, q) <= 15)) n = Math.floor(n / 10) * 5; if (has(b, o, 'web') || !F.able(b, o)) n = 0; return Math.max(0, n); };

  // ---------------------------------------------------------------- the ground: which cells are free, slow, hide the view or give cover
  const TALL = ['house', 'hut', 'tower', 'windmill', 'tent', 'bigtent', 'shelf', 'forge']; let kept = null;
  const board = F.board = (b) => { // looked at anew when it is older than a blink: this is asked thousands of times while the app thinks
    const t0 = performance.now(); if (kept && kept.b === b && kept.grid === b.grid && t0 - kept.t < 60) return kept;
    const sig = b.id + b.grid.length + b.grid + '|' + b.objects.reduce((t, o) => (o.kind === 'decor' ? t + o.type + ((o.x * 4) | 0) + ',' + ((o.y * 4) | 0) + ',' + ((o.rot || 0) * 9 | 0) + ',' + (o.w | 0) + ';' : t), '') + b.lines.reduce((t, l) => t + l.kind + l.points.join(), ''); if (kept && kept.sig === sig) { kept.t = t0; kept.b = b; kept.grid = b.grid; return kept; }
    const n = b.cols, m = b.rows, g = A.dec(b.grid, n * m), free = new Uint8Array(n * m), slow = new Uint8Array(n * m), wall = new Uint8Array(n * m), cov = new Uint8Array(n * m), hard = new Uint8Array(n * m), deep = new Uint8Array(n * m); for (let i = 0; i < g.length; i++) { const q = G[g[i]]; free[i] = q.bar || q.wall ? 0 : 1; slow[i] = q.slow ? 1 : 0; wall[i] = q.wall ? 1 : 0; hard[i] = q.wall ? 1 : 0; deep[i] = q.key === 'deep' ? 1 : 0; }
    const over = (o, f) => { const r = Math.hypot(o.w, o.h) / 2, i0 = Math.max(0, Math.floor((o.x - r) / C)), i1 = Math.min(n - 1, Math.floor((o.x + r) / C)), j0 = Math.max(0, Math.floor((o.y - r) / C)), j1 = Math.min(m - 1, Math.floor((o.y + r) / C)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (BM.within(o, (i + 0.5) * C, (j + 0.5) * C)) f(j * n + i); };
    for (const o of b.objects) { const t = o.kind === 'decor' && T()[o.type]; if (t && t.deck) over(o, (k) => { free[k] = 1; slow[k] = 0; }); }
    for (const o of b.objects) { const t = o.kind === 'decor' && T()[o.type]; if (!t) continue; const tall = TALL.includes(o.type); if (t.block) over(o, (k) => { free[k] = 0; hard[k] = 1; if (tall) wall[k] = 1; }); if (t.cover) over(o, (k) => { cov[k] = 1; }); }
    for (const l of b.lines) { const bar = l.kind === 'palisade' || l.kind === 'chasm', low = ['fence', 'hedge', 'rail'].includes(l.kind); if (!bar && !low) continue; const pts = l.closed ? l.points.concat([l.points[0]]) : l.points; for (let q = 1; q < pts.length; q++) { const [ax, ay] = pts[q - 1], [bx, by] = pts[q], L = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.6)); for (let s = 0; s <= L; s++) { const i = Math.floor((ax + (bx - ax) * s / L) / C), j = Math.floor((ay + (by - ay) * s / L) / C); if (i < 0 || j < 0 || i >= n || j >= m) continue; const k = j * n + i; if (bar) free[k] = 0; else slow[k] = 1; if (l.kind !== 'chasm') cov[k] = 1; } } }
    return (kept = { sig, b, grid: b.grid, t: performance.now(), n, m, X: n >> 1, Y: m >> 1, free, slow, wall, cov, hard, deep });
  };
  // can somebody be in this square, and get from it to the next?
  // way: 0 on foot, 1 flying, 2 at home in the water
  const pass = (B, k, way) => (way === 1 ? !B.hard[k] : B.free[k] || (way === 2 && B.deep[k] && !B.hard[k]));
  const open = (B, x, y, fly) => { if (x < 0 || y < 0 || x >= B.X || y >= B.Y) return false; let q = 0; for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const k = (y * 2 + j) * B.n + x * 2 + i; q += pass(B, k, fly) ? 1 : 0; } return q >= 2; };
  const step = (B, x, y, dx, dy, fly) => {
    const ok = (i, j) => i >= 0 && j >= 0 && i < B.n && j < B.m && pass(B, j * B.n + i, fly);
    if (dx && dy) { const i = x * 2 + (dx > 0 ? 1 : 0), j = y * 2 + (dy > 0 ? 1 : 0); return ok(i, j) && ok(i + dx, j) && ok(i, j + dy) && ok(i + dx, j + dy); }
    if (dx) { const i = x * 2 + (dx > 0 ? 1 : 0); return (ok(i, y * 2) && ok(i + dx, y * 2)) || (ok(i, y * 2 + 1) && ok(i + dx, y * 2 + 1)); } const j = y * 2 + (dy > 0 ? 1 : 0); return (ok(x * 2, j) && ok(x * 2, j + dy)) || (ok(x * 2 + 1, j) && ok(x * 2 + 1, j + dy));
  };
  const rough = (B, x, y) => { let q = 0; for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) q += B.slow[(y * 2 + j) * B.n + x * 2 + i]; return q >= 2; };
  // every square within `left` feet: Map of 'x,y' -> { x, y, cost, from }. stop: squares where nobody else stands (may end there)
  F.reach = (b, o, left, through) => {
    const B = board(b), n = F.size(o), k = F.sheet(o), fly = k.fly ? 1 : k.swim ? 2 : 0, [x0, y0] = F.at(o), taken = new Map(); for (const q of b.objects) { if (q.kind !== 'npc' || q === o || q.dead || (F.st(b, q) && !F.up(b, q) && !F.pc(q))) continue; const [x, y] = F.at(q), m = F.size(q), foe = F.st(b, q) ? F.side(q) !== F.side(o) && F.able(b, q) : false; for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) taken.set((x + i) + ',' + (y + j), foe ? 2 : 1); }
    const prone = has(b, o, 'prone'), out = new Map(), first = { x: x0, y: y0, cost: 0, from: null, end: true }, bag = [[first]]; out.set(x0 + ',' + y0, first); const swim = k.swim;
    for (let c = 0; c < bag.length && c * 5 <= left; c++) for (const q of bag[c] || []) {
      if (q.cost !== c * 5) continue; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue; const x = q.x + dx, y = q.y + dy; let ok = x >= 0 && y >= 0 && x + n <= B.X && y + n <= B.Y, slow = false, full = 0, tight = n * n >> 2; /* the big ones can squeeze a little */ if (!ok) continue; for (let j = 0; j < n && ok; j++) for (let i = 0; i < n && ok; i++) { if (!(open(B, x + i, y + j, fly) && step(B, q.x + i, q.y + j, dx, dy, fly)) && --tight < 0) { ok = false; break; } if (fly !== 1 && !swim && rough(B, x + i, y + j)) slow = true; const t = taken.get((x + i) + ',' + (y + j)); if (t) full = Math.max(full, t); } if (!ok || (full === 2 && !through)) continue;
        const cost = q.cost + 5 * (1 + (slow ? 1 : 0) + (prone ? 1 : 0)) + (full === 1 && !slow ? 5 : 0) + (full === 2 ? 25 : 0); if (cost > left) continue; const key = x + ',' + y, old = out.get(key); if (old && old.cost <= cost) continue; const e = { x, y, cost, from: q, end: !full }; out.set(key, e); (bag[cost / 5] || (bag[cost / 5] = [])).push(e);
      }
    }
    return out;
  };
  F.path = (e) => { const p = []; for (let q = e; q; q = q.from) p.unshift(q); return p; };
  const gap = (ax, ay, an, bx, by, bn) => 5 * Math.max(bx - (ax + an - 1), ax - (bx + bn - 1), by - (ay + an - 1), ay - (by + bn - 1), 0); F.gap = (o, t, at) => { const [x, y] = at || F.at(o), [u, v] = F.at(t); return gap(x, y, F.size(o), u, v, F.size(t)); };
  // what stands between two fighters: { see, ac (0, 2 or 5) }
  F.view = (b, o, t, at) => {
    const B = board(b), n = F.size(o), m = F.size(t), [x, y] = at || F.at(o), [u, v] = F.at(t), cx = (x + n / 2) * SQ, cy = (y + n / 2) * SQ, inn = (px, py, X, Y, N, more) => px >= X * SQ - more && py >= Y * SQ - more && px <= (X + N) * SQ + more && py <= (Y + N) * SQ + more, e = 0.7;
    const ends = [[(u + m / 2) * SQ, (v + m / 2) * SQ], [u * SQ + e, v * SQ + e], [(u + m) * SQ - e, v * SQ + e], [u * SQ + e, (v + m) * SQ - e], [(u + m) * SQ - e, (v + m) * SQ - e]], from = [[cx, cy], [x * SQ + e, y * SQ + e], [(x + n) * SQ - e, y * SQ + e], [x * SQ + e, (y + n) * SQ - e], [(x + n) * SQ - e, (y + n) * SQ - e]]; let best = 9, soft = 0;
    for (const [fx, fy] of from) { const k0 = Math.floor(fy / C) * B.n + Math.floor(fx / C); if (B.wall[k0]) continue; let shut = 0, low = 0; for (const [ex, ey] of ends) { const L = Math.ceil(Math.hypot(ex - fx, ey - fy) / 1.1); let hit = 0, lo = 0; for (let s = 1; s < L; s++) { const px = fx + (ex - fx) * s / L, py = fy + (ey - fy) * s / L, k = Math.floor(py / C) * B.n + Math.floor(px / C); if (B.wall[k] && !inn(px, py, u, v, m, 0)) { hit = 1; break; } if (B.cov[k] && !inn(px, py, x, y, n, 5) && !inn(px, py, u, v, m, 0)) lo = 1; } shut += hit; low += lo; } if (shut < best || (shut === best && low < soft)) { best = shut; soft = low; } if (!best && !soft) break; }
    if (best >= 5) return { see: false, ac: 0 }; if (best >= 3) return { see: true, ac: 5 }; let ac = best || soft >= 3 ? 2 : 0; if (!ac) for (const q of F.fighters(b)) { if (q === o || q === t || !F.up(b, q)) continue; const tx = (u + m / 2) * SQ - cx, ty = (v + m / 2) * SQ - cy, L = tx * tx + ty * ty, s = L ? ((q.x - cx) * tx + (q.y - cy) * ty) / L : 0; if (s > 0.05 && s < 0.95 && Math.hypot(cx + tx * s - q.x, cy + ty * s - q.y) < q.w * 0.4) { ac = 2; break; } } return { see: true, ac };
  };

  // ---------------------------------------------------------------- small things
  let later = []; const soon = (b, text, side) => later.push([b.fight.round, text, side || '']); // told right after the blow that did it
  const say = F.say = (b, text, side) => { const l = b.fight.log; if (text) l.push([b.fight.round, text, side || '']); l.push(...later); later = []; if (l.length > 160) l.splice(0, l.length - 160); tell('log'); };
  const pop = (o, text, kind) => tell('pop', { x: o.x, y: o.y - o.h / 2, text, kind }); const die = (n) => D().die(n);
  const roll = (text, twice, low3) => { let t = 0; for (const m of String(text).matchAll(/(\d+)d(\d+)|(\d+)/g)) { if (m[1]) for (let i = 0; i < m[1] * (twice ? 2 : 1); i++) { const v = die(+m[2]); t += low3 ? Math.max(3, v) : v; } else t += +m[3]; } return t; }; F.roll = roll;
  const add = (b, o, fx) => { const s = F.st(b, o); if (!s || F.sheet(o).free.includes({ poison: 'poisoned', prone: 'prone', web: 'restrained', fear: 'frightened' }[fx.k])) return false; s.fx = s.fx.filter((q) => q.k !== fx.k); s.fx.push(fx); return true; }; const drop = (b, o, k) => { const s = F.st(b, o); if (s) s.fx = s.fx.filter((q) => q.k !== k); };
  const until = (b, by, when) => ({ by: by.id, end: when, n: (F.st(b, by).turns || 0) + 1 });
  const endConc = (b, o, quiet) => { const s = F.st(b, o); if (!s || !s.conc) return; const w = s.conc; s.conc = ''; delete s.keep; for (const id in b.fight.f) b.fight.f[id].fx = b.fight.f[id].fx.filter((q) => !(q.conc && q.by === o.id)); if (!quiet) say(b, `${F.name(o)} loses hold of ${w}.`, F.side(o)); }; F.endConc = endConc;
  // a d20 for a player goes through the party's dice, so real dice work. The rest is rolled by the app, quietly
  const d20 = async (o, n, label, adv) => { const pc = F.pc(o); if (pc) return D().d20(n, { label, adv, lucky: pc.species === 'halfling' }); const a = die(20), z = adv ? die(20) : a, v = adv > 0 ? Math.max(a, z) : adv < 0 ? Math.min(a, z) : a; return { n: v, total: v + n, crit: v === 20, fumble: v === 1 }; };
  const extra = (b, o) => (has(b, o, 'bless') ? roll('1d4') : 0) - (has(b, o, 'bane') ? roll('1d4') : 0);
  F.save = async (b, o, ab, dc, why) => { const k = F.sheet(o); if (!F.able(b, o) && (ab === 'str' || ab === 'dex')) return false; let r = await d20(o, k.saves[ab], `${F.name(o)}: ${ABIL[ab]} saving throw (${why})`, ab === 'dex' && (has(b, o, 'dodge') || has(b, o, 'haste')) ? 1 : has(b, o, 'web') && ab === 'dex' ? -1 : 0); if (!r) r = { total: die(20) + k.saves[ab] }; return r.total + extra(b, o) >= dc; };

  // ---------------------------------------------------------------- being hurt, healed, falling
  F.harm = async (b, o, n, kind, o2 = {}) => {
    const k = F.sheet(o), s = F.st(b, o), pc = F.pc(o), q = String(kind || '').toLowerCase(); n = Math.max(0, Math.floor(n)); if (k.no.includes(q)) n = 0; else if (k.half.includes(q)) n = Math.floor(n / 2); else if (k.twice.includes(q)) n *= 2; if (!n) { pop(o, k.no.includes(q) ? 'no effect' : '0', 'miss'); return 0; }
    const was = F.hp(b, o); if (!o2.calm) for (const q of ['asleep', 'dazed', 'turned']) drop(b, o, q);
    if (pc) { P().act(pc.id, 'hp', { n: -n, quiet: 1 }); if (was.hp <= 0 && o2.crit) { const d = pc.death || [0, 0]; if (d[1] < 3) P().act(pc.id, 'death', { good: d[0], bad: d[1] + 1, quiet: 1 }); } } else { const t = Math.min(s.temp || 0, n); s.temp = (s.temp || 0) - t; s.hp = Math.max(0, s.hp - (n - t)); }
    pop(o, '-' + n, 'hurt'); const now = F.hp(b, o);
    if (now.hp > 0) { if (s.conc) { const dc = Math.max(10, Math.floor(n / 2)); if (!(await F.save(b, o, 'con', dc, 'to keep ' + s.conc))) endConc(b, o); } return n; }
    if (was.hp > 0) {
      if (k.tough && !o2.crit && q !== 'radiant' && die(20) + k.saves.con >= 5 + n) { s.hp = 1; soon(b, `${F.name(o)} should be dead, and keeps coming.`, F.side(o)); return n; }
      endConc(b, o, true); s.fx = []; if (pc) { if ((pc.death || [])[1] >= 3) { s.dead = 1; soon(b, `${F.name(o)} is killed outright.`, 'bad'); } else soon(b, `${F.name(o)} falls, and is dying.`, 'bad'); add(b, o, { k: 'prone' }); } else { s.dead = 1; o.dead = 1; soon(b, `${F.name(o)} falls.`, F.side(o) === 'foe' ? 'good' : 'bad'); }
    } else if (pc && (pc.death || [])[1] >= 3 && !s.dead) { s.dead = 1; soon(b, `${F.name(o)} has died.`, 'bad'); }
    return n;
  };
  F.heal = (b, o, n) => { const pc = F.pc(o), s = F.st(b, o); if (s.dead || has(b, o, 'noheal')) { say(b, `${F.name(o)} cannot be healed now.`); return; } if (pc) P().act(pc.id, 'hp', { n, quiet: 1 }); else s.hp = Math.min(s.max, s.hp + n); pop(o, '+' + n, 'heal'); };

  // ---------------------------------------------------------------- attacks
  // can this attack reach, and how does it stand? { ok, why, adv, ac, far, notes }
  F.odds = (b, o, h, t, at) => {
    const d = F.gap(o, t, at), melee = !!h.reach && d <= h.reach, r = h.range; if (!melee && (!r || d > r[1])) return { ok: false, why: 'Too far away' }; const v = F.view(b, o, t, at); if (!v.see) return { ok: false, why: 'Cannot see them from here' };
    const up = [], down = [], k = F.sheet(o), on = (x, y) => has(b, x, y); if (!melee) { if (d > r[0]) down.push('a long way off'); if (!h.ghost && F.foesOf(b, o).some((q) => F.able(b, q) && F.gap(o, q, at) <= 5)) down.push('an enemy is too close'); }
    if (on(t, 'dodge') && F.able(b, t)) down.push('they are dodging'); if (on(o, 'prone')) down.push('lying down'); if (on(o, 'poison')) down.push('poisoned'); if (on(o, 'web')) down.push('stuck'); if (on(o, 'blind')) down.push('blinded'); if (on(o, 'sap')) down.push('off balance'); if (on(o, 'hex') && on(o, 'hex').by === t.id) down.push('frightened');
    if (on(t, 'blur')) down.push('their shape wavers'); if (on(t, 'unseen')) down.push('they cannot be seen'); if (on(o, 'unseen')) up.push('nobody sees them'); if (on(t, 'lit')) up.push('outlined in light'); if (on(o, 'aim')) up.push('steady aim');
    if (!F.able(b, t) && !on(t, 'dazed') && !on(t, 'turned')) up.push('they cannot defend themselves'); else { if (on(t, 'web')) up.push('they are stuck'); if (on(t, 'blind')) up.push('they are blinded'); } if (on(t, 'prone')) (d <= 5 ? up : down).push('they are on the ground'); if (on(t, 'guide')) up.push('lit up'); const vx = on(t, 'vex'); if (vx && vx.by === o.id) up.push('an opening'); if (k.pack && F.fighters(b, F.side(o)).some((q) => q !== o && F.able(b, q) && F.gap(q, t) <= 5)) up.push('hunting together'); if (on(o, 'surer')) up.push('surprise');
    const adv = up.length && !down.length ? 1 : down.length && !up.length ? -1 : 0, ac = F.ac(b, t) + v.ac, need = U.clamp(ac - h.n, 2, 20), p = (21 - need) / 20, chance = adv > 0 ? 1 - (1 - p) * (1 - p) : adv < 0 ? p * p : p; return { ok: true, adv, ac, cover: v.ac, melee, far: !melee, chance, up, down, d };
  };
  F.attack = async (b, o, h, t, opt = {}) => {
    const z = F.odds(b, o, h, t); if (!z.ok) { tell('toast', z.why + '.'); return false; } const s = F.st(b, o), k = F.sheet(o), who = F.name(o), whom = F.name(t); if (o.hidden) o.hidden = false;
    tell('strike', { o, t, far: z.far }); const r = await d20(o, h.n, `${who}: ${h.name}`, z.adv); if (!r) return null; const total = r.total + extra(b, o); drop(b, o, 'sap'); drop(b, o, 'surer'); drop(b, o, 'aim'); drop(b, o, 'unseen'); drop(b, t, 'guide'); const vx = has(b, t, 'vex'); if (vx && vx.by === o.id) drop(b, t, 'vex'); const sanct = F.st(b, o); sanct.fx = sanct.fx.filter((q) => q.k !== 'hide');
    const helpless = !F.able(b, t) && !has(b, t, 'dazed') && !has(b, t, 'turned') && z.d <= 5; let ac = z.ac, hit = r.crit || (!r.fumble && total >= ac); const side = F.side(o);
    // the Shield spell of a player character, when it makes the difference
    const tp = F.pc(t), ts = F.st(b, t); if (hit && !r.crit && tp && ts.react && F.able(b, t) && total < ac + 5) { const st = F.sheet(t).stats, q = st.spells.find((x) => x.id === 'shield'), sl = q ? P().slotFor(tp, st, 1) : 0; if (sl && (await tell2('ask', { title: `${whom} is about to be hit`, text: `${who} hits with ${total} against armour class ${ac}. Cast Shield? It adds 5 and uses a spell slot.`, yes: 'Cast Shield', no: 'Take the hit' }))) { P().act(tp.id, 'use', { key: P().slotKey(sl), quiet: 1 }); ts.react = 0; add(b, t, Object.assign({ k: 'shield' }, until(b, t, 'start'))); ac += 5; hit = false; say(b, `${whom} casts Shield.`, F.side(t)); } }
    const im = hit && has(b, t, 'mirror'); if (im) { let took = false; for (let i = 0; i < im.left; i++) if (die(6) >= 3) took = true; if (took) { if (!--im.left) drop(b, t, 'mirror'); pop(t, 'a copy', 'miss'); say(b, `${who} hits a copy of ${whom}, and it vanishes.`, F.side(t)); await wait(280); return true; } }
    if (!hit) { pop(t, 'miss', 'miss'); let more = ''; if (h.graze) { const g = Math.floor(roll(h.dice) / 2); if (g) { const d = await F.harm(b, t, g, h.kind); more = ` It still does ${d}.`; } } if (h.mastery === 'Graze' && z.melee && h.add > 0) { await F.harm(b, t, h.add, h.kind); more = ` The blade still grazes for ${h.add}.`; } say(b, `${who} misses ${whom} with ${low(h.name)} (${total} against ${ac}).${more}`, side); await wait(280); return true; }
    const crit = r.crit || helpless || (!!h.id && r.n >= (k.crit || 20)); let n = 0; const label = `${who}: ${h.name} damage`, parts = []; if (h.dice) { if (F.pc(o)) { const q = await D().roll(h.dice, { label, add: opt.bare && h.add > 0 ? 0 : h.add, times2: crit, kind: h.kind, low3: h.low3 }); n = q ? q.total : roll(h.dice, crit) + h.add; } else n = roll(h.dice, crit && /d/.test(h.dice)) + h.add; } else n = h.add;
    if (h.sneak && s.once !== 1 && (z.adv > 0 || (z.adv === 0 && F.fighters(b, side).some((q) => q !== o && F.able(b, q) && F.gap(q, t) <= 5)))) { const all = (k.stats && k.stats.sneak) || '1d6', trick = k.level > 4 ? s.trick : '', sn = trick ? all.replace(/^\d+/, (v) => v - 1) : all, q = await D().roll(sn, { label: `${who}: sneak attack`, times2: crit }); n += q ? q.total : roll(sn, crit); s.once = 1; parts.push('sneak attack'); if (trick) h = Object.assign({}, h, { trick }); s.trick = ''; }
    if (k.sly && !k.pc && z.adv > 0) n += roll('1d4', crit); n = Math.max(0, n);
    if (tp && n > 1 && tp.cls === 'rogue' && tp.level > 4 && ts.react && F.able(b, t) && F.hp(b, t).hp > 0 && (await tell2('ask', { title: `${whom} is hit`, text: `${who} hits for ${n}. Dodge out of the way? It halves the damage and uses the reaction.`, yes: 'Halve it', no: 'Take the hit' }))) { ts.react = 0; n = Math.floor(n / 2); say(b, `${whom} twists aside and takes half.`, F.side(t)); }
    let done = await F.harm(b, t, n, h.kind, { crit }); if (h.more && F.hp(b, t).hp > 0) done += await F.harm(b, t, roll(h.more[0], crit && /d/.test(h.more[0])), h.more[1], { crit }); else if (h.more) done += roll(h.more[0]);
    say(b, `${who} ${crit ? 'lands a critical hit on' : 'hits'} ${whom} with ${low(h.name)} for ${done}${parts.length ? ' with a ' + parts.join() : ''}.`, side); if (F.up(b, t)) await after(b, o, h, t, z); else if (!F.pc(t)) tell('fall', t); if (crit && k.stats && k.stats.path === 'Champion') slip(b, o); if (h.trick === 'slip') slip(b, o); await wait(320); return true;
  };
  const low = (n) => n.toLowerCase(), tell2 = (what, d) => F.ask ? F.ask(what, d) : Promise.resolve(false);
  // half their speed more, with nobody striking at them, on their own turn
  const slip = (b, o) => { if (F.now(b) !== o) return; F.st(b, o).move += Math.floor(F.speed(b, o) / 10) * 5; add(b, o, { k: 'away', own: 1 }); };
  const after = async (b, o, h, t, z) => {
    if (h.trick === 'trip' && F.size(t) <= 2) { const k = F.sheet(o); if (!(await F.save(b, t, 'dex', 8 + k.mods.dex + k.stats.prof, 'to stay standing')) && add(b, t, { k: 'prone' })) say(b, `${F.name(t)} is tripped.`, F.side(o)); }
    if (h.prone && F.size(t) <= 2 && add(b, t, { k: 'prone' })) say(b, `${F.name(t)} is knocked down.`, F.side(o)); if (h.poison && add(b, t, Object.assign({ k: 'poison' }, until(b, o, 'start')))) say(b, `${F.name(t)} is poisoned.`, F.side(o));
    if (h.mastery === 'Vex') add(b, t, Object.assign({ k: 'vex' }, until(b, o, 'end'))); else if (h.mastery === 'Sap') add(b, t, Object.assign({ k: 'sap' }, until(b, o, 'start'))); else if (h.mastery === 'Slow') add(b, t, Object.assign({ k: 'slow' }, until(b, o, 'start')));
    else if (h.mastery === 'Push' && F.size(t) <= 2) push(b, o, t, 2); else if (h.mastery === 'Topple') { const k = F.sheet(o); if (!(await F.save(b, t, 'con', 8 + k.mods[h.add === k.mods.dex && h.add !== k.mods.str ? 'dex' : 'str'] + k.stats.prof, 'to stay standing')) && add(b, t, { k: 'prone' })) say(b, `${F.name(t)} is knocked down.`, F.side(o)); }
    else if (h.mastery === 'Cleave' && z.melee && F.st(b, o).cleft !== 1) { const q = F.foesOf(b, o).find((x) => x !== t && F.gap(x, t) <= 5 && F.gap(o, x) <= h.reach); if (q) { F.st(b, o).cleft = 1; await F.attack(b, o, Object.assign({}, h, { mastery: '', name: h.name + ' (cleave)' }), q, { bare: 1 }); } }
  };
  // pushed straight away, as far as there is room
  const push = (b, o, t, n) => { const B = board(b), m = F.size(t), dx = Math.sign(Math.round((t.x - o.x) / 4)), dy = Math.sign(Math.round((t.y - o.y) / 4)); for (let i = 0; i < n; i++) { const [x, y] = F.at(t), full = b.objects.some((q) => q.kind === 'npc' && q !== t && !q.dead && gap(x + dx, y + dy, m, ...F.at(q), F.size(q)) === 0); let ok = !full; for (let j = 0; j < m && ok; j++) for (let l = 0; l < m && ok; l++) ok = open(B, x + dx + l, y + dy + j) && step(B, x + l, y + j, dx, dy); if (!ok) return; t.x += dx * SQ; t.y += dy * SQ; } }; F.push = push;

  // ---------------------------------------------------------------- walking
  // leaving somebody's reach lets them strike, unless you disengage
  F.walk = async (b, o, e, tok) => {
    const p = F.path(e), s = F.st(b, o), n = F.size(o); for (let i = 1; i < p.length; i++) {
      if (!has(b, o, 'away')) for (const q of F.foesOf(b, o)) { const qs = F.st(b, q); if (!qs.react || !F.able(b, q) || has(b, q, 'noreact')) continue; const h = F.sheet(q).hits.filter((x) => x.reach).sort((x, y) => F.worth(y) - F.worth(x))[0]; if (!h || F.gap(q, o) > h.reach || gap(...F.at(q), F.size(q), p[i].x, p[i].y, n) <= h.reach || !F.view(b, q, o).see) continue; qs.react = 0; say(b, `${F.name(q)} strikes as ${F.name(o)} moves away.`, F.side(q)); await F.attack(b, q, h, o); if (tok && !tok()) return false; if (!F.able(b, o)) return false; if (F.speed(b, o) <= 0) return false; }
      s.move -= p[i].cost - p[i - 1].cost; const x = (p[i].x + n / 2) * SQ, y = (p[i].y + n / 2) * SQ; if (F.glide && !F.quick) await F.glide(o, x, y); o.x = x; o.y = y; if (tok && !tok()) return false;
    }
    return true;
  };
  F.worth = (h) => K.mean(h.dice) + h.add + (h.more ? K.mean(h.more[0]) : 0);
  F.slots = (pc, s) => s.slotsBy.reduce((t, _, i) => t + P().left(pc, s, i + 1), 0);
  // people, for spells that work on nobody else, and the undead
  const FOLK = /^(commoner|guard|captain|infantry|veteran|knight|gladiator|berserker|scout|bandit|banditcaptain|tough|spy|assassin|pirate|piratecaptain|cultist|fanatic|priest|acolyte|druid|mage|goblin|goblinboss|kobold|hobgoblin|bugbear|gnoll|orc|orcchief)$/, DEAD = /^(vampire|skeleton|zombie|ghoul|wight|mummy|specter|ghost|lich)$/;
  F.folk = (o) => !!F.pc(o) || FOLK.test(K.of(o).key); F.undead = (o) => !F.pc(o) && DEAD.test(K.of(o).key);

  // ---------------------------------------------------------------- spells the app plays out. The rest can be cast too: the DM says what happens
  // to: foe / friend / any, n: how many targets, area: ['ball', radius] or ['cone', length] or ['box', side] or ['line', length], self
  // ray: an attack roll for each target, hop: a step through the air of that many feet, folk: only on people, fx also on `self`
  const SP = F.SPELLS = {
    'sacred-flame': { to: 'foe', open: 1 }, 'acid-splash': { area: ['ball', 5] }, 'chill-touch': { to: 'foe', fx: ['noheal', 'end'] }, 'fire-bolt': { to: 'foe' }, 'poison-spray': { to: 'foe' }, 'ray-of-frost': { to: 'foe', fx: ['slow', 'start'] }, 'shocking-grasp': { to: 'foe', fx: ['noreact', 'start'] }, 'spare-the-dying': { to: 'friend', down: 1 },
    'guiding-bolt': { to: 'foe', fx: ['guide', 'end'] }, 'inflict-wounds': { to: 'foe' }, 'burning-hands': { area: ['cone', 15] }, thunderwave: { area: ['box', 15], push: 1 }, 'colour-spray': { area: ['cone', 15], fx: ['blind', 'end'] }, 'chromatic-orb': { to: 'foe' }, 'ice-knife': { to: 'foe', burst: 5 }, 'ray-of-sickness': { to: 'foe', fx: ['poison', 'end'] }, 'magic-missile': { to: 'foe', n: 3, dart: 1 },
    'cure-wounds': { to: 'friend', down: 1 }, 'healing-word': { to: 'friend', down: 1 }, 'false-life': { self: 1 }, bless: { to: 'friend', n: 3, fx: ['bless'] }, bane: { to: 'foe', n: 3, fx: ['bane'] }, 'shield-of-faith': { to: 'friend', fx: ['faith'] }, 'mage-armour': { to: 'friend', fx: ['magearmour'] }, 'expeditious-retreat': { self: 1, dash: 1 },
    sleep: { area: ['ball', 5], fx: ['asleep'], again: 1 }, 'hideous-laughter': { to: 'foe', fx: ['laughing'], again: 1 }, command: { to: 'foe', fx: ['held', 'turn'] }, grease: { area: ['ball', 5], fx: ['prone'] }, longstrider: { to: 'friend', far: 1 },
    'faerie-fire': { area: ['ball', 10], fx: ['lit'] }, 'acid-arrow': { to: 'foe', later: 1 }, aid: { to: 'friend', n: 3 }, blindness: { to: 'foe', fx: ['blind'], again: 1 }, blur: { self: 1, fx: ['blur'] }, 'hold-person': { to: 'foe', fx: ['paralysed'], again: 1, folk: 1 }, invisibility: { to: 'friend', fx: ['unseen'] }, 'lesser-restoration': { to: 'friend', cure: ['poison', 'blind', 'paralysed'] },
    'mind-spike': { to: 'foe' }, 'mirror-image': { self: 1, fx: ['mirror'], left: 3 }, 'misty-step': { hop: 30, area: ['ball', 2.5] }, 'scorching-ray': { to: 'foe', n: 3, ray: 1 }, shatter: { area: ['ball', 10] }, 'spiritual-weapon': { to: 'foe' }, web: { area: ['ball', 10], fx: ['web'] },
    fear: { area: ['cone', 30], fx: ['hex'], again: 1 }, fireball: { area: ['ball', 20] }, haste: { to: 'friend', fx: ['haste'] }, 'hypnotic-pattern': { area: ['ball', 15], fx: ['dazed'] }, 'lightning-bolt': { area: ['line', 100] }, 'mass-healing-word': { to: 'friend', n: 6, down: 1 }, 'spirit-guardians': { self: 1, fx: ['guardians'] }, 'vampiric-touch': { to: 'foe', drain: 1 },
  };
  F.range = (x) => (x.range === 'Touch' ? 5 : x.range === 'Self' ? 0 : parseInt(x.range, 10) || 0);
  // want: the smallest slot to use, when the player asks for a stronger spell. use: the slot it will take
  F.spells = (b, o, want = 0) => {
    const pc = F.pc(o); if (!pc) return []; const s = F.sheet(o).stats, st = F.st(b, o) || {}, R = MA.HeroRules, used = pc.used || {}, seen = new Set(); return s.spells.filter((q) => !seen.has(q.id) && seen.add(q.id)).map((q) => {
      const x = R.spell(q.id), lv = !!x.lv, again = !!(st.keep && st.conc && st.keep.id === q.id), free = lv && !again && q.free && !used[q.free] && want <= x.lv, slot = lv && !again && !free, use = again ? st.keep.use : slot ? (q.slot || !q.free ? P().slotFor(pc, s, Math.max(x.lv, want)) || P().slotFor(pc, s, x.lv) : 0) : x.lv || 0;
      return { q, x: R.power(x, use, s.level), id: q.id, lv, free, slot, use, again, bonus: x.time === 'Bonus action', long: !/ction/.test(x.time), react: x.time === 'Reaction', know: SP[q.id], can: !slot || use > 0 };
    });
  };
  // who is caught in it. from: the caster, at: [x, y] in feet
  F.caught = (b, o, area, at) => { const [kind, len] = area, cx = o.x, cy = o.y, a = Math.atan2(at[1] - cy, at[0] - cx); return F.fighters(b).filter((t) => { if (F.st(b, t).dead) return false; if (kind === 'ball') return Math.hypot(t.x - at[0], t.y - at[1]) <= len + t.w / 2; if (t === o) return false; const dx = t.x - cx, dy = t.y - cy, along = dx * Math.cos(a) + dy * Math.sin(a), across = Math.abs(-dx * Math.sin(a) + dy * Math.cos(a)), start = o.w / 2; return along > 0 && along <= len + start + t.w / 4 && across <= (kind === 'cone' ? Math.max(2.5, along / 2) : kind === 'line' ? 2.5 : len / 2) + t.w / 4 && F.view(b, o, t).see; }); };
  // a step through the air to where `at` is, or a word on why not
  const hop = (b, o, at, far) => { const B = board(b), n = F.size(o), x = Math.floor(at[0] / SQ - (n - 1) / 2), y = Math.floor(at[1] / SQ - (n - 1) / 2), [u, v] = F.at(o); if (gap(x, y, n, u, v, n) > far) return 'Too far away.'; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (!open(B, x + i, y + j)) return 'There is no room to stand.'; if (b.objects.some((q) => q.kind === 'npc' && q !== o && !q.dead && gap(x, y, n, ...F.at(q), F.size(q)) === 0)) return 'Somebody stands there.'; o.x = (x + n / 2) * SQ; o.y = (y + n / 2) * SQ; return ''; };
  F.cast = async (b, o, c, targets, at) => {
    const pc = F.pc(o), s = F.st(b, o), k = F.sheet(o), m = k.stats.magic(c.q.by), x = c.x, w = c.know, name = x.name, who = F.name(o), side = F.side(o); const pay = () => { drop(b, o, 'unseen'); if (c.slot) P().act(pc.id, 'use', { key: P().slotKey(c.use), quiet: 1 }); else if (c.free) P().act(pc.id, 'use', { key: c.q.free, quiet: 1 }); if (c.bonus) s.bonus = 0; else s.act = 0; };
    if (w && w.hop) { const no = hop(b, o, at, w.hop); if (no) { tell('toast', no); return false; } pay(); say(b, `${who} vanishes, and steps out of the air somewhere else.`, side); return true; }
    if (w && w.folk) { const bad = targets.find((t) => !F.folk(t)); if (bad) { tell('toast', `${name} only works on people, not on ${F.name(bad)}.`); return false; } }
    const weak = !x.lv && k.stats.at.cantrips && pc.cls === 'wizard' && k.level > 2; // half damage all the same
    if (x.conc && !c.again) endConc(b, o, true); const fx = (t, more) => { const e = { k: w.fx[0], by: o.id }; if (w.fx[1] === 'turn') Object.assign(e, { own: 1 }); else if (w.fx[1]) Object.assign(e, until(b, o, w.fx[1])); if (x.conc) e.conc = 1; if (w.again) e.save = [x.save, m.dc]; return add(b, t, Object.assign(e, more)); };
    if (!w) { pay(); say(b, `${who} casts ${name}. ${x.text}`, side); if (x.conc) s.conc = name; return true; }
    if (x.atk) {
      const t = targets[0], r0 = F.range(x), h = { name, n: m.atk, dice: x.dmg[0], add: 0, kind: x.dmg[1] === 'your choice' ? 'Fire' : x.dmg[1], reach: r0 <= 5 ? 5 : 0, range: r0 > 5 ? [r0, r0] : null, graze: weak || x.graze, ghost: x.keep }, z = F.odds(b, o, h, t); if (x.plus) h.add = m.mod; if (!z.ok) { tell('toast', z.why + '.'); return false; }
      if (w.ray) { pay(); for (const q of targets) if (F.up(b, q) && F.odds(b, o, h, q).ok) await F.attack(b, o, h, q); return true; } const hold = () => { if (x.conc) s.conc = name; if (x.keep) s.keep = { id: c.id, use: c.use }; };
      const was = F.hp(b, t).hp, r = await F.attack(b, o, h, t); if (!r) return false; pay(); hold(); if (w.drain) { const n = Math.floor((was - F.hp(b, t).hp) / 2); if (n > 0) { F.heal(b, o, n); say(b, `${who} gets back ${n}.`, side); } } if (w.later && F.hp(b, t).hp < was && F.up(b, t)) add(b, t, { k: 'acid', by: o.id, own: 1, dice: x.then[0] });
      if (F.hp(b, t).hp < was && F.up(b, t) && w.fx) fx(t); if (w.burst) for (const q of F.fighters(b).filter((y) => !F.st(b, y).dead && F.gap(t, y) <= 5)) if (!(await F.save(b, q, x.save || 'dex', m.dc, name))) await F.harm(b, q, roll(x.then[0]), x.then[1]); return true;
    }
    if (w.area || (x.save && !w.self)) {
      const list = w.area ? F.caught(b, o, w.area, at) : targets; pay(); say(b, `${who} casts ${name}.`, side); const n = x.dmg ? ((await D().roll(x.dmg[0], { label: `${who}: ${name}`, kind: x.dmg[1] })) || { total: roll(x.dmg[0]) }).total : 0; if (x.conc) s.conc = name; if (!list.length) say(b, 'Nobody is caught in it.');
      for (const t of list) { const good = await F.save(b, t, x.save, m.dc, name); if (good) { if ((x.half || weak) && n) { const d = await F.harm(b, t, Math.floor(n / 2), x.dmg[1]); say(b, `${F.name(t)} takes half: ${d}.`, side); } else { pop(t, 'saved', 'miss'); say(b, `${F.name(t)} saves against it.`, F.side(t)); } } else { if (n) { const d = await F.harm(b, t, n, x.dmg[1]); say(b, `${F.name(t)} takes ${d}.`, side); } if (F.up(b, t)) { if (w.push) push(b, o, t, 2); if (w.fx && fx(t)) say(b, `${F.name(t)} ${DOES[w.fx[0]] || 'is affected'}.`, side); } } await wait(180); } return true;
    }
    pay(); if (w.self) { if (w.dash) s.move += F.speed(b, o); if (x.temp) { const r = await D().roll(x.flat, { label: name }); if (r) P().act(pc.id, 'temp', { n: r.total, quiet: 1 }); } if (w.fx) fx(o, Object.assign({}, w.left ? { left: w.left } : {}, x.dmg ? { dice: x.dmg[0], kind: x.dmg[1], dc: m.dc } : {})); say(b, `${who} casts ${name}.`, side); if (x.conc) s.conc = name; return true; }
    if (x.aid) { const n = 5 * (c.use - 1); for (const t of targets) { const q = F.pc(t); if (q) P().act(q.id, 'aid', { n, quiet: 1 }); else { const z = F.st(b, t); z.max += n; z.hp += n; } pop(t, '+' + n, 'heal'); } say(b, `${who} casts ${name} on ${targets.map(F.name).join(', ')}: ${n} more hit points.`, side); return true; }
    if (w.cure) { for (const t of targets) for (const q of w.cure) drop(b, t, q); say(b, `${who} casts ${name} on ${targets.map(F.name).join(', ')}.`, side); return true; }
    if (w.dart) { for (const t of targets) if (F.up(b, t)) { const d = await F.harm(b, t, roll('1d4+1'), 'Force'); say(b, `A magic missile hits ${F.name(t)} for ${d}.`, side); await wait(160); } return true; }
    if (x.heal) { const plus = m.mod + (k.stats.mend ? k.stats.mend + c.use : 0), r = await D().roll(x.heal, { label: name, add: plus, kind: 'healing' }), n = r ? r.total : roll(x.heal) + plus; for (const t of targets) F.heal(b, t, n); say(b, `${who} heals ${targets.map(F.name).join(', ')} for ${n} with ${low(name)}.`, side); return true; }
    if (c.id === 'spare-the-dying') { const t = F.pc(targets[0]); if (t) P().act(t.id, 'death', { good: 3, bad: (t.death || [0, 0])[1], quiet: 1 }); say(b, `${F.name(targets[0])} stops dying.`, side); return true; }
    for (const t of targets) if (w.fx) fx(t); if (x.conc) s.conc = name; say(b, `${who} casts ${name} on ${targets.map(F.name).join(', ')}.`, side); return true;
  };
  const DOES = { asleep: 'falls asleep', laughing: 'falls over laughing', held: 'has to obey', blind: 'is blinded', prone: 'falls over', bane: 'is cursed', web: 'is stuck in the web', lit: 'glows', paralysed: 'cannot move', dazed: 'stands and stares', hex: 'is frightened' };
  F.FX = { dodge: 'dodging', away: 'slipping away', prone: 'on the ground', poison: 'poisoned', slow: 'slowed', sap: 'off balance', vex: 'left an opening', guide: 'lit up', web: 'stuck in a web', blind: 'blinded', asleep: 'asleep', laughing: 'laughing', held: 'under a command', bless: 'blessed', bane: 'cursed', faith: 'shielded by faith', shield: 'Shield', magearmour: 'mage armour', noheal: 'cannot heal', noreact: 'cannot react', surer: 'has surprise', aim: 'taking aim', lit: 'outlined in light', blur: 'blurred', mirror: 'among copies', unseen: 'invisible', paralysed: 'paralysed', dazed: 'entranced', hex: 'frightened', turned: 'turned', haste: 'hasted', guardians: 'among spirits', acid: 'burning with acid' };

  // ---------------------------------------------------------------- the one door
  const DO = {
    async move(b, o, s, d) { const e = F.reach(b, o, s.move).get(d.x + ',' + d.y); if (!e || !e.end || !e.from) return false; await F.walk(b, o, e, d.tok); return true; },
    async attack(b, o, s, d) {
      const k = F.sheet(o), t = F.token(b, d.to), h = d.off ? k.hits.find((q) => q.id === d.hit) : k.hits.find((q) => q.id === d.hit) || k.hits[0]; if (!t || !h || !F.up(b, o)) return false; if (!F.st(b, t) || F.st(b, t).dead) return false;
      if (d.off) { const free = s.light && (h.mastery === 'Nick' || s.nick) && s.nicked !== 1; if (!free && !s.bonus) return false; const r = await F.attack(b, o, h, t, { bare: 1 }); if (r) { s.light = ''; if (free) s.nicked = 1; else s.bonus = 0; } return r; }
      if (!s.act && !s.hits) return false; const r = await F.attack(b, o, h, t); if (!r) return r; if (s.act) { s.act = 0; s.hits = (s.hits || 0) + k.multi - 1 + (has(b, o, 'haste') && !s.hasted ? 1 : 0); s.hasted = 1; } else s.hits--; if (h.light && k.pc) { s.light = h.id; s.nick = h.mastery === 'Nick' ? 1 : 0; } return true;
    },
    async cast(b, o, s, d) { const c = F.spells(b, o, d.lv).find((q) => q.id === d.id); if (!c || !c.can || !(c.bonus ? s.bonus : s.act && !s.surged)) return false; return F.cast(b, o, c, (d.to || []).map((id) => F.token(b, id)).filter(Boolean), d.at); },
    dash(b, o, s) { const k = F.sheet(o), sly = k.pc && k.sly && s.bonus; if (!s.act && !sly) return false; if (sly) s.bonus = 0; else s.act = 0; s.move += F.speed(b, o); say(b, `${F.name(o)} runs.`, F.side(o)); return true; }, dodge(b, o, s) { if (!s.act) return false; s.act = 0; add(b, o, Object.assign({ k: 'dodge' }, until(b, o, 'start'))); say(b, `${F.name(o)} dodges.`, F.side(o)); return true; },
    away(b, o, s) { const k = F.sheet(o), sly = k.sly && s.bonus; if (!s.act && !sly) return false; if (sly) s.bonus = 0; else s.act = 0; add(b, o, { k: 'away', own: 1 }); say(b, `${F.name(o)} slips away carefully.`, F.side(o)); return true; },
    stand(b, o, s) { const c = Math.floor(F.speed(b, o) / 2); if (s.move < c || !c) return false; s.move -= c; drop(b, o, 'prone'); return true; },
    async free(b, o, s) { if (!s.act) return false; s.act = 0; const w = has(b, o, 'web'), r = await d20(o, F.sheet(o).mods.str, `${F.name(o)}: breaking free`); if (r && r.total >= (w.dc || 12)) { drop(b, o, 'web'); s.move = F.speed(b, o); say(b, `${F.name(o)} breaks free.`, F.side(o)); } else say(b, `${F.name(o)} is still stuck.`, F.side(o)); return true; },
    async wake(b, o, s, d) { const t = F.token(b, d.to); if (!s.act || !t || F.gap(o, t) > 5) return false; s.act = 0; drop(b, t, 'asleep'); say(b, `${F.name(o)} shakes ${F.name(t)} awake.`, F.side(o)); return true; },
    async wind(b, o, s) { const pc = F.pc(o); if (!pc || !s.bonus || pc.cls !== 'fighter' || ((pc.used || {}).wind || 0) >= F.sheet(o).stats.uses.wind[1]) return false; const r = await D().roll('1d10', { label: 'Second wind', add: F.sheet(o).level }); if (!r) return false; s.bonus = 0; P().act(pc.id, 'use', { key: 'wind', quiet: 1 }); F.heal(b, o, r.total); if (F.sheet(o).level > 4) slip(b, o); say(b, `${F.name(o)} catches a second wind: ${r.total} hit points.`, F.side(o)); return true; },
    async potion(b, o, s) { const pc = F.pc(o), i = pc ? pc.items.findIndex((q) => q.id === 'potion-of-healing' && q.n > 0) : -1; if (i < 0 || !s.bonus) return false; const r = await D().roll('2d4+2', { label: 'Potion of healing', kind: 'healing' }); if (!r) return false; s.bonus = 0; P().act(pc.id, 'count', { i, n: pc.items[i].n - 1, quiet: 1 }); F.heal(b, o, r.total); say(b, `${F.name(o)} drinks a potion and gets back ${r.total}.`, F.side(o)); return true; },
    // what comes with levels: one more action, a careful aim, a trick with the next sneak attack, and calling on a god
    surge(b, o, s) { const pc = F.pc(o), k = F.sheet(o); if (!pc || !k.stats.uses.surge || (pc.used || {}).surge || s.act) return false; P().act(pc.id, 'use', { key: 'surge', quiet: 1 }); s.act = 1; s.surged = 1; say(b, `${F.name(o)} surges into action again!`, F.side(o)); return true; },
    aim(b, o, s) { const k = F.sheet(o); if (!k.pc || !k.sly || k.level < 3 || !s.bonus || s.move < F.speed(b, o)) return false; s.bonus = 0; s.move = 0; add(b, o, { k: 'aim', own: 1 }); say(b, `${F.name(o)} takes careful aim.`, F.side(o)); return true; },
    trick(b, o, s, d) { s.trick = s.trick === d.k ? '' : d.k; return true; },
    async channel(b, o, s, d) {
      const pc = F.pc(o), k = F.sheet(o), side = F.side(o), who = F.name(o); if (!pc || !k.stats.uses.channel || !s.act || s.surged || ((pc.used || {}).channel || 0) >= 2) return false; const m = k.stats.magic('wis'), pay = () => { s.act = 0; drop(b, o, 'unseen'); P().act(pc.id, 'use', { key: 'channel', quiet: 1 }); };
      if (d.how === 'spark') { const t = F.token(b, d.to); if (!t || F.gap(o, t) > 30) return false; const r = await D().roll('1d8', { label: 'Divine spark', add: m.mod }); if (!r) return false; pay(); if (F.side(t) === side) { F.heal(b, t, r.total); say(b, `A divine spark heals ${F.name(t)} for ${r.total}.`, side); } else { const good = await F.save(b, t, 'con', m.dc, 'divine spark'), n = await F.harm(b, t, good ? r.total / 2 : r.total, 'Radiant'); say(b, `A divine spark burns ${F.name(t)} for ${n}.`, side); } return true; }
      if (d.how === 'turn') { const L = F.foesOf(b, o).filter((t) => F.undead(t) && F.gap(o, t) <= 30); if (!L.length) { tell('toast', 'No undead within 30 feet.'); return false; } const sear = k.level > 4 ? await D().roll(`${Math.max(1, m.mod)}d8`, { label: 'Sear undead', kind: 'radiant' }) : null; pay(); say(b, `${who} holds up a holy symbol against the undead.`, side); for (const t of L) { if (await F.save(b, t, 'wis', m.dc, 'turn undead')) { say(b, `${F.name(t)} stands firm.`, F.side(t)); continue; } if (sear) { const n = await F.harm(b, t, sear.total, 'Radiant'); say(b, `Holy light burns ${F.name(t)} for ${n}.`, side); } if (F.up(b, t) && add(b, t, Object.assign({ k: 'turned' }, until(b, o, 'end'), { n: (s.turns || 0) + 10 }))) say(b, `${F.name(t)} cowers.`, side); await wait(160); } return true; }
      if (d.how === 'life') { const need = (t) => { const q = F.hp(b, t); return Math.floor(q.max / 2) - q.hp; }, L = F.fighters(b, side).filter((t) => !F.st(b, t).dead && F.gap(o, t) <= 30 && need(t) > 0).sort((x, y) => need(y) - need(x)); if (k.level < 3) return false; if (!L.length) { tell('toast', 'Nobody near has lost more than half of their hit points.'); return false; } pay(); let left = 5 * k.level; for (const t of L) { const n = Math.min(left, need(t)); if (n > 0) { F.heal(b, t, n); left -= n; say(b, `${F.name(t)} gets back ${n}.`, side); } } return true; }
      return false;
    },
    // by the DM's hand
    hand(b, o, s, d) { if (d.n < 0) return F.harm(b, o, -d.n, '').then(() => { say(b, `${F.name(o)} loses ${-d.n} hit points (DM).`); return true; }); if (s.dead) { s.dead = 0; delete o.dead; const pc = F.pc(o); if (pc) P().act(pc.id, 'death', { good: 0, bad: 0, quiet: 1 }); } F.heal(b, o, d.n); say(b, `${F.name(o)} gets ${d.n} hit points (DM).`); return true; },
  };
  let busy = false; F.busy = () => busy;
  F.act = async (b, id, what, d = {}) => {
    const o = F.token(b, id), s = o && F.st(b, o); if (!s || !DO[what] || busy) return false; if (what !== 'hand' && F.now(b) !== o) return false; const fight = b.fight; app().battleEd.checkpoint(); busy = true; const tok = () => b.fight === fight && app().battleEd.battle === b;
    let r = false; try { r = await DO[what](b, o, s, Object.assign({ tok }, d)); } catch (e) { console.error(e); } finally { busy = false; } if (!tok()) return false; if (later.length) say(b, ''); app().changed(); tell('done'); if (what !== 'hand' || r) await check(b); return r;
  };

  // ---------------------------------------------------------------- the turns
  const begin = async (b, o) => { // a turn starts
    const s = F.st(b, o); s.turns = (s.turns || 0) + 1; for (const id in b.fight.f) b.fight.f[id].fx = b.fight.f[id].fx.filter((q) => !(q.by === o.id && q.end === 'start' && q.n <= s.turns)); Object.assign(s, { act: 1, bonus: 1, react: 1, once: 0, hits: 0, light: '', nick: 0, nicked: 0, cleft: 0, surged: 0, hasted: 0, trick: '' }); s.fx = s.fx.filter((q) => q.k !== 'away'); s.move = F.speed(b, o); const k = F.sheet(o); if (k.regen && F.up(b, o) && s.hp < s.max) { s.hp = Math.min(s.max, s.hp + k.regen); pop(o, '+' + k.regen, 'heal'); } if (k.breath && s.spent && die(6) >= 5) s.spent = 0;
    const pc = F.pc(o); if (pc && F.hp(b, o).hp <= 0 && !s.dead) { s.act = s.bonus = s.move = 0; const q = pc.death || [0, 0]; if (q[0] < 3) { let r = await D().d20(0, { label: `${pc.name}: death saving throw` }); if (!r) r = { n: die(20), total: 0 }; if (r.n === 20) { P().act(pc.id, 'hp', { n: 1, quiet: 1 }); say(b, `${pc.name} opens their eyes again!`, 'good'); Object.assign(s, { act: 1, bonus: 1, move: F.speed(b, o) }); } else { const z = [...q]; if (r.n >= 10) z[0]++; else z[1] += r.n === 1 ? 2 : 1; P().act(pc.id, 'death', { good: z[0], bad: z[1], quiet: 1 }); if (z[1] >= 3) { s.dead = 1; say(b, `${pc.name} has died.`, 'bad'); } else say(b, z[0] >= 3 ? `${pc.name} is stable.` : `${pc.name} is dying: ${z[0]} good, ${z[1]} bad.`, z[0] >= 3 ? 'good' : 'bad'); } } }
    if (!F.able(b, o)) s.act = s.bonus = s.move = 0;
  };
  const finish = async (b, o) => {
    const s = F.st(b, o); if (!s) return; const burn = has(b, o, 'acid'); if (burn && F.up(b, o)) { const n = await F.harm(b, o, roll(burn.dice), 'Acid'); say(b, `Acid eats at ${F.name(o)} for ${n}.`); }
    for (const q of F.up(b, o) ? F.foesOf(b, o) : []) { const g = has(b, q, 'guardians'); if (!g || F.gap(o, q) > 15 || !F.up(b, o)) continue; const v = roll(g.dice), good = await F.save(b, o, 'wis', g.dc, 'spirit guardians'), n = await F.harm(b, o, good ? v / 2 : v, g.kind); say(b, `Spirits around ${F.name(q)} strike ${F.name(o)} for ${n}.`, F.side(q)); }
    for (const q of [...s.fx]) if (q.save && F.up(b, o) && (await F.save(b, o, q.save[0], q.save[1], F.FX[q.k]))) { drop(b, o, q.k); say(b, `${F.name(o)} is no longer ${F.FX[q.k]}.`, F.side(o)); } s.fx = s.fx.filter((q) => !q.own); for (const id in b.fight.f) b.fight.f[id].fx = b.fight.f[id].fx.filter((q) => !(q.by === o.id && q.end === 'end' && q.n <= s.turns)); };
  let running = false; F.running = () => running;
  // ends the turn of whoever is up, and plays on until somebody the user plays is up. here: play the turn that is on now first
  F.next = async (b, here) => {
    if (running || busy || !b.fight || !b.fight.on) return; const fight = b.fight, tok = () => b.fight === fight && fight.on && app().battleEd.battle === b && app().mode === 'battle'; running = true; tell('turn');
    try {
      let first = !here; for (let guard = 0; guard < 400 && tok(); guard++) {
        if (first) { app().battleEd.checkpoint(); const o = F.now(b); busy = true; if (o) await finish(b, o); if (!tok()) return; let i = fight.at; for (let j = 0; j < fight.order.length; j++) { i++; if (i >= fight.order.length) { i = 0; fight.round++; } const q = F.token(b, fight.order[i]); if (q && !F.st(b, q).dead) break; } fight.at = i; const q = F.now(b); if (!q || F.st(b, q).dead) return; tell('turn'); await begin(b, q); busy = false; if (!tok()) return; app().changed(); if (await check(b)) return; }
        first = true; const o = F.now(b); if (!o) return; tell('turn'); if (!F.able(b, o)) { if (F.pc(o) && !F.up(b, o)) await wait(700); else say(b, `${F.name(o)} can do nothing this turn.`, F.side(o)); continue; } if (!F.played(b, o)) return; await wait(350); if (!tok()) return; busy = true; await F.think(b, o, tok); busy = false; if (!tok()) return; if (later.length) say(b, ''); app().changed(); tell('done'); if (await check(b)) return; await wait(200);
      }
    } catch (e) { console.error(e); } finally { busy = false; running = false; tell('turn'); }
  };
  const check = async (b) => { if (!b.fight || !b.fight.on) return true; const foes = F.fighters(b, 'foe').some((o) => F.up(b, o)), us = F.fighters(b, 'friend').some((o) => F.up(b, o)); if (foes && us) return false; b.fight.on = 2; app().changed(); tell('over', { won: us }); return true; };

  // ---------------------------------------------------------------- how the app plays a fighter
  F.think = async (b, o, tok) => {
    const s = F.st(b, o), k = F.sheet(o), side = F.side(o); if (has(b, o, 'web')) { await DO.free(b, o, s); if (!s.move) { const h = pickHit(b, o, k); if (h && s.act) await swing(b, o, k, s, tok, h); return; } } if (has(b, o, 'prone')) DO.stand(b, o, s);
    const foes = F.foesOf(b, o); if (!foes.length) return;
    // breath, when it catches enough of them
    if (k.breath && !s.spent) { let best = null; for (const t of foes) { const c = F.caught(b, o, ['cone', k.breath.len], [t.x, t.y]), n = c.filter((q) => F.side(q) !== side && F.up(b, q)).length - 1.5 * c.filter((q) => F.side(q) === side && F.up(b, q)).length; if (n > 0 && (!best || n > best[0])) best = [n, c]; } if (best) { s.act = 0; s.spent = 1; say(b, `${F.name(o)} breathes: ${low(k.breath.name)}!`, side); const n = roll(k.breath.dice); for (const t of best[1]) { const good = await F.save(b, t, k.breath.save, k.breath.dc, k.breath.name), d = await F.harm(b, t, good ? n / 2 : n, k.breath.kind); say(b, `${F.name(t)} takes ${d}${good ? ', half of it' : ''}.`, side); if (!tok()) return; } } }
    if (k.web && s.act && !s.webbed) { const t = foes.find((q) => F.gap(o, q) <= 60 && F.gap(o, q) > 10 && !has(b, q, 'web') && F.view(b, o, q).see); if (t) { s.act = 0; s.webbed = 1; if (!(await F.save(b, t, 'dex', k.web, 'web')) && add(b, t, { k: 'web', by: o.id, dc: 10 })) say(b, `${F.name(o)} catches ${F.name(t)} in a web.`, side); else say(b, `${F.name(t)} jumps clear of a web.`, F.side(t)); if (!tok()) return; } }
    // the best place to stand and the best target
    const near = F.reach(b, o, s.move), lives = new Map(foes.map((t) => { const q = F.hp(b, t); return [t, [q.hp, q.max]]; })); let best = null; if (s.act) for (const e of near.values()) { if (!e.end) continue; for (const t of foes) for (const h of k.hits) { const d = F.gap(o, t, [e.x, e.y]); if (d > (h.reach || 0) && (!h.range || d > h.range[1])) continue; const top = Math.min(F.worth(h) * k.multi, lives.get(t)[0] * 1.4) * (1.5 - 0.5 * lives.get(t)[0] / lives.get(t)[1]); if (best && top - e.cost * 0.012 + 0.24 <= best.v) continue; const z = F.odds(b, o, h, t, [e.x, e.y]); if (!z.ok) continue; const hp = F.hp(b, t), dmg = Math.min(F.worth(h) * k.multi, hp.hp * 1.4), v = z.chance * dmg * (1 + 0.5 * (1 - hp.hp / hp.max)) - e.cost * 0.012 - (e.cost && !k.sly ? risk(b, o, foes) * 0.35 : 0) + (z.far ? Math.min(d, 40) * 0.006 : 0); if (!best || v > best.v) best = { v, e, t, h }; } }
    if (best) { if (best.e.from) { if (k.sly && risk(b, o, foes) && s.bonus) { s.bonus = 0; add(b, o, { k: 'away', own: 1 }); } if (!(await F.walk(b, o, best.e, tok))) { if (!tok() || !F.able(b, o)) return; } } await swing(b, o, k, s, tok, best); return; }
    // nobody in reach: closer, running if there is nothing better to do
    if (!s.move) return; const all = F.reach(b, o, 2000, true); let goal = null; for (const e of all.values()) { for (const t of foes) { const d = F.gap(o, t, [e.x, e.y]); if (d <= Math.max(5, ...k.hits.map((h) => h.reach || 0)) && (!goal || e.cost < goal.cost)) goal = e; } } if (!goal) { say(b, `${F.name(o)} cannot get to anybody.`, side); return; }
    if (s.act && goal.cost > s.move) { s.act = 0; s.move += F.speed(b, o); } const can = F.reach(b, o, s.move); let to = null; for (const e of F.path(goal)) { const q = can.get(e.x + ',' + e.y); if (q && q.end && q.from) to = q; } if (!to) { let w = Infinity; for (const q of can.values()) if (q.end && q.from) { const d = Math.hypot(q.x - goal.x, q.y - goal.y); if (d < w) { w = d; to = q; } } } if (to) await F.walk(b, o, to, tok);
  };
  const risk = (b, o, foes) => foes.filter((q) => F.st(b, q).react && F.able(b, q) && F.gap(o, q) <= 5).length * 4;
  const pickHit = (b, o, k) => { let best = null; for (const t of F.foesOf(b, o)) for (const h of k.hits) { const z = F.odds(b, o, h, t); if (z.ok && (!best || z.chance * F.worth(h) > best.v)) best = { v: z.chance * F.worth(h), t, h }; } return best; };
  const swing = async (b, o, k, s, tok, best) => { s.act = 0; for (let i = 0; i < k.multi; i++) { if (i && (!F.up(b, best.t) || !F.odds(b, o, best.h, best.t).ok)) best = pickHit(b, o, k); if (!best || !F.able(b, o)) return; await F.attack(b, o, best.h, best.t); if (!tok()) return; await wait(120); } };

  // ---------------------------------------------------------------- setting up and clearing away
  // plan: { pcs: [ids], soldiers: [[kind, how many]], foes: [[kind, how many]], ai: { foe, friend }, surprise: '' | 'us' | 'them' }
  F.setup = (b, plan) => {
    app().battleEd.checkpoint(); for (const o of b.objects) if (o.kind === 'npc' && (F.side(o) === 'foe' || o.side === 'friend') && o.dead) delete o.dead; const g = A.dec(b.grid, b.cols * b.rows), put = (o) => { BM.stand(b, g, o); b.objects.push(o); };
    const mk = (key, side, x, y, i, n) => { const k = K.get(key), o = BM.fighter(k.icon, x, y, k.name); Object.assign(o, { foe: key, side, role: k.name, color: MA.BattleEditor && BM.SIDES[side][1], guest: 1, w: k.size * 4.3, h: k.size * 4.3 }); o.name = n > 1 ? `${k.name} ${i + 1}` : k.name; return o; };
    const enemy = () => b.objects.filter((o) => o.kind === 'npc' && F.side(o) === 'foe' && !o.dead); const old = enemy(), mid = old.length ? [old.reduce((t, o) => t + o.x, 0) / old.length, old.reduce((t, o) => t + o.y, 0) / old.length] : [b.W * 0.62, b.H * 0.4]; for (const [key, n] of plan.foes || []) for (let i = 0; i < n; i++) put(mk(key, 'foe', mid[0] + (i % 4 - 1.5) * SQ * 2, mid[1] + Math.floor(i / 4) * SQ * 2, i, n));
    const way = F.entry(b), us = []; for (const id of plan.pcs || []) { const pc = P().get(id); if (pc) us.push(Object.assign({}, P().face(pc), { id: U.uid('ob'), kind: 'npc', pc: id, x: 0, y: 0, w: 4.3, h: 4.3, rot: 0, hidden: false, side: 'friend', color: '#2f5f8a', guest: 1 })); } for (const [key, n] of plan.soldiers || []) for (let i = 0; i < n; i++) us.push(mk(key, 'friend', 0, 0, i, n)); for (const o of us) { o.x = way[0]; o.y = way[1]; put(o); }
    b.fight = { on: 0, round: 0, at: 0, order: [], ai: Object.assign({ foe: 1, friend: 0 }, plan.ai), log: [], f: {}, surprise: plan.surprise || '' }; delete b.last; app().changed(); tell('set'); return us;
  };
  // where the players come in: near the edge, some way from the enemies, on ground that leads to them
  F.entry = (b) => { const B = board(b), foes = b.objects.filter((o) => o.kind === 'npc' && F.side(o) === 'foe' && !o.dead), seen = new Int32Array(B.X * B.Y).fill(-1); let ring = []; const go = (x, y) => { if (x >= 0 && y >= 0 && x < B.X && y < B.Y && seen[y * B.X + x] < 0 && open(B, x, y)) { seen[y * B.X + x] = 0; ring.push([x, y]); } }; for (const o of foes) go(...F.at(o)); if (!ring.length) for (let y = 0; y < B.Y && !ring.length; y++) for (let x = 0; x < B.X && !ring.length; x++) go(x, y); let best = [b.W / 2, b.H - 8], top = -1e9; for (let d = 0; ring.length; d++) { const nx = []; for (const [x, y] of ring) { const edge = Math.min(x, y, B.X - 1 - x, B.Y - 1 - y); let room = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) room += open(B, x + i, y + j) ? 1 : 0; const v = (foes.length ? Math.min(d, 12) * 2 - (d < 7 ? 20 : 0) : 0) - Math.max(0, d - 16) * 0.5 - edge * 0.9 + room * 0.35; if (v > top) { top = v; best = [(x + 0.5) * SQ, (y + 0.5) * SQ]; } for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (x + dx >= 0 && y + dy >= 0 && x + dx < B.X && y + dy < B.Y && seen[(y + dy) * B.X + x + dx] < 0 && open(B, x + dx, y + dy) && step(B, x, y, dx, dy)) { seen[(y + dy) * B.X + x + dx] = d + 1; nx.push([x + dx, y + dy]); } } ring = nx; } return best; };
  // everybody rolls for the order. Fighters of one kind share a roll
  F.begin = async (b) => {
    if (busy || running || !b.fight || b.fight.on) return false; const list = b.objects.filter((o) => o.kind === 'npc' && !o.dead && (o.side === 'foe' || o.side === 'friend')); if (!list.some((o) => F.side(o) === 'foe') || !list.some((o) => F.side(o) === 'friend')) { tell('toast', 'A battle needs somebody on both sides.'); return false; }
    app().battleEd.checkpoint(); busy = true; const fight = b.fight, same = new Map(); try { for (const o of list) { const k = F.sheet(o), pc = F.pc(o), bad = (fight.surprise === 'them' && F.side(o) === 'foe') || (fight.surprise === 'us' && F.side(o) === 'friend') ? -1 : 0, key = pc ? o.id : F.side(o) + (o.foe || k.key); let r = same.get(key); if (r == null) { if (pc) { let q = await D().d20(k.init, { label: `${pc.name}: initiative`, adv: bad + (k.stats.path === 'Champion' ? 1 : 0), lucky: pc.species === 'halfling' }); if (!q) q = { total: die(20) + k.init }; r = q.total + k.mods.dex / 100 + 0.005; } else { const v = [die(20), die(20)]; r = (bad ? Math.min(...v) : v[0]) + k.init + k.mods.dex / 100; } same.set(key, r); } fight.f[o.id] = { hp: k.hp, max: k.hp, temp: 0, roll: Math.floor(r), sort: r, move: 0, act: 0, bonus: 0, react: 1, fx: [], turns: 0 }; } } finally { busy = false; }
    if (b.fight !== fight) return false; fight.order = list.map((o) => o.id).sort((x, y) => fight.f[y].sort - fight.f[x].sort); fight.on = 1; fight.round = 1; fight.at = 0; say(b, 'The battle begins.'); if (fight.surprise) say(b, fight.surprise === 'them' ? 'The enemy is taken by surprise.' : 'You are taken by surprise.'); busy = true; try { await begin(b, F.now(b)); } finally { busy = false; } app().changed(); tell('turn'); if (F.now(b)) F.next(b, true); return true;
  };
  // tidy: the fallen are taken off the map. won: true, false, or null when it was broken off
  F.end = (b, won, tidy) => {
    const fight = b.fight; if (!fight) return; app().battleEd.checkpoint(); const foes = F.fighters(b, 'foe'), down = foes.filter((o) => !F.up(b, o)), pcs = F.fighters(b, 'friend').filter((o) => F.pc(o)).map((o) => o.pc), xp = down.reduce((t, o) => t + (K.of(o).xp || 0), 0);
    if (won != null) b.last = { won: !!won, round: fight.round, day: dayOf(), xp, foes: down.length, pcs }; b.objects = b.objects.filter((o) => !(o.guest && (F.side(o) === 'friend' || won || won == null)) || (o.dead && !tidy && won != null)); if (tidy) b.objects = b.objects.filter((o) => !o.dead); delete b.fight; app().changed(); tell('ended', { won, last: b.last });
  };
  const dayOf = () => { const w = app().world, W = MA.War, t = w && w.war && w.war.hours; return W && W.dayOf ? W.dayOf(t || 0, w) : 1; };
})(window.MA);
