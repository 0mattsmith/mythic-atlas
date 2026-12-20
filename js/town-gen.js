/* D&D Map Builder - random town generation + building lore templates */
'use strict';
(function (MA) {
  const U = MA.util, G = MA.geom, N = MA.names;

  // ---------- lore templates (used for new and generated buildings) ----------
  const LORE = {
    tavern: { d: ['A lively tavern with low smoke-blackened beams, a crackling hearth and the smell of roasting meat.', 'A rowdy alehouse where dice clatter on every table and the floor is sticky with spilled mead.', 'A cosy, dimly lit tavern favoured by travellers and locals who prefer not to be noticed.'], s: 'Ale (4 cp), Wine (2 sp), Hot stew (3 sp), Rumours (a coin or a drink)', n: ['{owner} (barkeep), a cheerful serving girl, a grizzled old soldier telling war stories', '{owner} (proprietor), a bard tuning a lute, a hooded stranger in the corner'], q: ['The barkeep pays 10 gp to anyone who clears the giant rats from the cellar - though the rats might be the least of it.', 'A drunk patron swears he saw lights in the old ruins north of town.'] },
    inn: { d: ['A respectable two-storey inn with clean straw beds and a stable yard.', 'A rambling coaching inn, its common room loud with merchants and caravan guards.'], s: 'Common room (5 sp/night), Private room (2 gp/night), Stabling (5 sp), Meals', n: ['{owner} (innkeeper), a stable boy, a travelling merchant'], q: ['Guests have been going missing from Room 7.', 'A merchant offers coin for guards on tomorrow\'s caravan.'] },
    blacksmith: { d: ['A soot-streaked smithy ringing with hammer blows, its forge glowing day and night.'], s: 'Weapon & armour repair, horseshoes, tools, custom blades (by order)', n: ['{owner} (master smith), an apprentice with burnt forearms'], q: ['The smith needs rare ore from the mines - the miners have stopped coming back.'] },
    market: { d: ['A bustling open market of colourful stalls selling produce, livestock, cloth and curiosities.'], s: 'Food, cloth, livestock, trinkets, spices', n: ['A fishwife, a spice merchant from distant lands, a pickpocket working the crowd'], q: ['A merchant is selling a strange glowing egg for a suspiciously low price.'] },
    general_store: { d: ['A cluttered shop stacked floor to rafters with rope, lanterns, rations and oddments.'], s: 'Adventuring gear, rations, rope, torches, lamp oil', n: ['{owner} (shopkeeper), a nosy cat'], q: ['The shopkeeper buys monster parts and asks no questions.'] },
    stables: { d: ['Long stables smelling of hay and horses, with a fenced paddock behind.'], s: 'Riding horses (75 gp), Ponies (30 gp), Stabling (5 sp/day), Carts', n: ['{owner} (stablemaster), a lanky stable hand'], q: ['A prize stallion was stolen in the night.'] },
    bakery: { d: ['A warm bakery whose ovens fill the street with the smell of fresh bread before dawn.'], s: 'Bread (2 cp), Honey cakes (5 cp), Meat pies (1 sp)', n: ['{owner} (baker), two flour-dusted children'], q: ['Someone is poisoning the town\'s flour supply.'] },
    trading_post: { d: ['A sturdy trading post where furs, timber and foreign goods change hands.'], s: 'Trade goods, furs, exotic imports, currency exchange', n: ['{owner} (factor), a hulking guard'], q: ['A shipment of goods went missing on the road.'] },
    temple: { d: ['A tall stone temple with stained glass windows and a bell tower that rings at dawn and dusk.'], s: 'Healing (10 gp), Blessings, Holy water (25 gp), Sanctuary', n: ['High Priest {owner}, an acolyte, a pilgrim'], q: ['The temple\'s holy relic has been stolen and replaced with a forgery.'] },
    shrine: { d: ['A small wayside shrine heaped with candles, flowers and offerings.'], s: 'Prayer, minor blessings', n: ['A wandering hermit'], q: ['Offerings left here vanish every night.'] },
    wizard_tower: { d: ['A crooked stone tower crackling with strange lights; the door has no handle.'], s: 'Spell scrolls, identification (by appointment), arcane components', n: ['{owner} (wizard), a talking raven familiar'], q: ['The wizard seeks brave souls to retrieve a lost spellbook.'] },
    magic_academy: { d: ['A grand academy of the arcane arts with libraries, laboratories and an observatory.'], s: 'Tuition, research, rare tomes, enchanting', n: ['Archmage {owner}, nervous students, a stern librarian'], q: ['An experiment has escaped into the sewers.'] },
    barracks: { d: ['Long, plain barracks housing the town guard, with racks of spears by the door.'], s: 'Bounties, guard escorts, lock-up', n: ['Captain {owner}, off-duty guards playing cards'], q: ['The captain posts bounties for bandits on the north road.'] },
    guard_tower: { d: ['A stone watchtower with a brazier on top, manned day and night.'], s: 'Lookout, signal fire', n: ['Two bored guards'], q: [''] },
    fortress: { d: ['A formidable keep with thick curtain walls, corner towers and a well-guarded gate.'], s: 'Seat of the local lord, court, dungeon', n: ['Lord {owner}, a castellan, the court wizard'], q: ['The lord needs discreet agents to investigate treachery within the court.'] },
    gate: { d: ['A fortified gatehouse with a heavy portcullis and murder holes above the passage.'], s: 'Tolls (1 cp per foot, 1 sp per wagon)', n: ['Gate sergeant {owner}'], q: [''] },
    training_ground: { d: ['A dusty yard of straw targets and practice dummies where soldiers drill.'], s: 'Weapons training, sparring', n: ['Weapon master {owner}'], q: ['Win the town tourney to earn a favour from the lord.'] },
    mansion: { d: ['An elegant mansion with tall windows, servants\' quarters and a walled garden.'], s: '', n: ['{owner} (wealthy merchant), a butler, servants'], q: ['The owner wants a family heirloom recovered quietly.'] },
    noble_estate: { d: ['A sprawling noble estate with manicured gardens, a great hall and private chapel.'], s: '', n: ['Lady/Lord {owner}, the household steward, guards'], q: ['A masked ball is to be held here - and an assassin is rumoured to attend.'] },
    ancient_ruins: { d: ['Crumbling ruins of a far older civilisation, carved with weathered runes.'], s: '', n: [''], q: ['Strange whispers rise from a sealed stair beneath the rubble.'] },
    windmill: { d: ['A creaking windmill grinding grain for the surrounding farms.'], s: 'Flour, milling', n: ['{owner} (miller)'], q: [''] },
    farm: { d: ['Tilled fields of wheat, barley and turnips.'], s: 'Produce', n: [''], q: ['Something has been killing the livestock at night.'] },
    harbour: { d: ['A busy harbour of wooden piers crowded with fishing boats and merchant cogs.'], s: 'Passage by ship, cargo, fresh fish', n: ['Harbourmaster {owner}, dockhands, a shady smuggler'], q: ['A ship arrived with no crew aboard.'] },
    dock: { d: ['A weathered wooden dock.'], s: '', n: [''], q: [''] },
    jetty: { d: ['A rickety little jetty for rowing boats and fishing skiffs.'], s: 'Boat hire (2 sp/day)', n: [''], q: [''] },
    long_pier: { d: ['A long timber pier where deep-water ships tie up to unload.'], s: 'Berths, cargo cranes', n: ['A dockmaster with a ledger'], q: ['A crate on the pier is ticking.'] },
    mine: { d: ['The dark mouth of a mine, shored with timber and lit by guttering lanterns.'], s: 'Ore, gems', n: ['Foreman {owner}, miners'], q: ['The miners broke into an ancient tunnel - and something came out.'] },
    town_square: { d: ['The heart of the settlement: a paved square with a fountain where proclamations are read.'], s: '', n: ['A town crier'], q: [''] },
    well: { d: ['A stone well with a wooden winch.'], s: '', n: [''], q: [''] },
    bridge: { d: ['A sturdy bridge.'], s: '', n: [''], q: [''] },
    ford: { d: ['A shallow ford where the water runs fast over a bed of flat stones.'], s: '', n: [''], q: ['Something lurks in the reeds beside the ford.'] },
  };
  const homeD = ['A modest home with a vegetable patch out back.', 'A family home, smoke curling from the chimney.', 'A tidy dwelling with flower boxes beneath the windows.', 'A cramped house shared by several generations.'];
  MA.Lore = {
    fill(b, r) {
      r = r || U.rng((Math.random() * 1e9) | 0); const L = LORE[b.type]; const owner = N.person(r); b.owner = b.owner || owner;
      if (!b.name) { if (b.type === 'tavern') b.name = N.tavern(r); else if (b.type === 'inn') b.name = N.tavern(r).replace('The ', 'The ') + ' Inn'; else if (['cottage', 'wooden_house', 'stone_house'].includes(b.type)) b.name = ''; else if (b.type === 'mansion' || b.type === 'noble_estate') b.name = owner.split(' ')[1] + (b.type === 'mansion' ? ' Manor' : ' Estate'); else if (['blacksmith', 'bakery', 'general_store', 'stables'].includes(b.type)) b.name = owner.split(' ')[0] + "'s " + MA.BUILDINGS[b.type].name; else if (['well', 'bridge', 'dock', 'farm', 'guard_tower', 'wall_section'].includes(b.type)) b.name = ''; else b.name = MA.BUILDINGS[b.type].name; }
      if (L) { b.description = b.description || r.pick(L.d); b.services = b.services || L.s; b.npcs = b.npcs || r.pick(L.n).replace('{owner}', owner); b.quests = b.quests || r.pick(L.q); }
      else { b.description = b.description || r.pick(homeD); b.npcs = b.npcs || owner + ' and family'; }
      return b;
    },
  };

  MA.Town = {
    defaultSettings() { return { grid: { type: 'none', size: 10, opacity: 0.25, color: '#3a2817' }, snap: false, showIcons: true, showNames: true, layers: { ground: true, districts: true, roads: true, water: true, walls: true, buildings: true, decor: true, labels: true, pois: true, grid: true } }; },
    newBuilding(type, x, y, r, rot = 0) { const def = MA.BUILDINGS[type]; return { id: U.uid('ob'), kind: 'building', type, x, y, w: def.w, h: def.h, rot, color: '', wallColor: '', style: def.style, name: '', description: '', owner: '', npcs: '', services: '', quests: '', notes: '', hidden: false, interior: null }; },
  };

  // town map sizes: multiplier on the settlement type's base map size (and on how much gets built)
  MA.TOWN_SIZES = { tiny: { name: 'Tiny', k: 0.6 }, small: { name: 'Small', k: 0.8 }, medium: { name: 'Medium', k: 1 }, large: { name: 'Large', k: 1.3 }, huge: { name: 'Huge', k: 1.65 } };

  // ---------- generator ----------
  // opts (all optional): size (key of MA.TOWN_SIZES), fill (false = only the features asked for, default true),
  // and feature switches roads, river, coast, walls, market, tavern, temple, farms, trees, districts:
  // true = always add, false = never, undefined = the settlement type decides (when fill is on).
  MA.TownGen = {
    generate(stl, seed, opts) {
      const sub = stl.type; const def = MA.SETTLEMENTS[sub] || MA.SETTLEMENTS.village; const type = def.base || (MA.SETTLEMENTS[sub] ? sub : 'village'); const V = (MA.TownGen.VARIANTS || {})[sub] || {}; const r = U.rng(seed >>> 0); const nz = U.makeNoise(seed);
      opts = opts || {}; const fill = opts.fill !== false; const want = (k) => (opts[k] == null ? (fill ? null : false) : !!opts[k]);
      const SZ = (MA.TOWN_SIZES[opts.size] || MA.TOWN_SIZES.medium).k;
      const W = Math.round(def.size[0] * SZ / 10) * 10, H = Math.round(def.size[1] * SZ / 10) * 10;
      const town = { id: U.uid('town'), settlementId: stl.id, W, H, seed, objects: [], lines: [], polys: [], settings: MA.Town.defaultSettings() };
      const GK = MA.TownGround ? MA.TownGround.resolve(opts.ground || V.ground, stl) : null; if (GK) town.terrain = GK;
      const groundTrees = { snow: { pine_tree: 6, rock: 2, boulder: 1 }, sand: { bush: 3, rock: 3, boulder: 1, fruit_tree: 0.5 }, gravel: { pine_tree: 2, rock: 4, boulder: 2, bush: 1 }, swamp: { bush: 4, oak_tree: 2, rock: 0.5 }, mud: { bush: 3, oak_tree: 3, pine_tree: 1 } }[GK];
      const cx = W / 2 + (r() - 0.5) * W * 0.08, cy = H / 2 + (r() - 0.5) * H * 0.08;
      const big = ['city', 'fortified'].includes(type), mid = ['town', 'port', 'castle'].includes(type);
      const R = Math.min(W, H) * (V.R || (big ? 0.42 : mid ? 0.36 : 0.3));
      const water = [];
      // --- sea for ports
      let seaDir = null; const wCoast = want('coast');
      if (wCoast === true || (wCoast == null && (type === 'port' || V.coast))) { seaDir = r.int(0, 3); const pts = []; const depth = (seaDir % 2 === 0 ? H : W) * 0.24; const n = 14;
        for (let i = 0; i <= n; i++) { const t = i / n; const off = depth + nz(t * 4, 3) * depth * 0.35; if (seaDir === 0) pts.push([t * W, H - off]); else if (seaDir === 1) pts.push([W - off, t * H]); else if (seaDir === 2) pts.push([t * W, off]); else pts.push([off, t * H]); }
        if (seaDir === 0) pts.push([W + 40, H + 40], [-40, H + 40]); else if (seaDir === 1) pts.push([W + 40, H + 40], [W + 40, -40]); else if (seaDir === 2) pts.push([W + 40, -40], [-40, -40]); else pts.push([-40, H + 40], [-40, -40]);
        town.polys.push({ id: U.uid('pl'), kind: 'water', points: pts, name: V.water === 'lake' ? 'Lake ' + N.place(r) : V.water ? r.pick(V.water) : 'The Harbour', color: '' }); water.push(pts); }
      const inWater = (x, y) => water.some((p) => G.pointInPoly(x, y, p));
      // --- river
      const rivers = [];
      const riverChance = { village: 0.35, farming: 0.45, town: 0.4, city: 0.45, fortified: 0.35, castle: 0.3, port: 0.25, mining: 0.5, ruins: 0.35 }[type] || 0.3;
      const wRiver = want('river'); if (wRiver === true || (wRiver == null && (V.river || r() < riverChance))) { const vert = r() < 0.5; const pts = []; const n = 9; const off = (r() - 0.5) * 0.5; for (let i = 0; i <= n; i++) { const t = i / n; const m = nz(t * 3, 7) * 0.18; if (vert) pts.push([W * (0.5 + off * 0.6 + m), -30 + t * (H + 60)]); else pts.push([-30 + t * (W + 60), H * (0.5 + off * 0.6 + m)]); }
        const kind = ['village', 'farming', 'mining', 'ruins'].includes(type) ? 'stream' : 'river'; const l = { id: U.uid('ln'), kind, points: pts, width: kind === 'river' ? 30 + r() * 12 : 12 + r() * 5, closed: false, name: kind === 'river' ? 'River ' + N.place(r) : '' }; town.lines.push(l); rivers.push(l); }
      const nearRiver = (x, y, pad) => rivers.some((l) => G.distToPolyline(x, y, l.points) < l.width / 2 + pad);
      // --- main roads
      const roads = []; const nMain = want('roads') === false ? 0 : V.nMain || { village: 2, farming: 2, mining: 2, town: 3, city: 4, fortified: 4, castle: 3, port: 3, ruins: 2 }[type] || 2;
      const a0 = r() * Math.PI * 2; const seaAng = seaDir == null ? null : [Math.PI / 2, 0, -Math.PI / 2, Math.PI][seaDir];
      for (let k = 0; k < nMain; k++) { let ang = a0 + k * Math.PI * 2 / nMain + (r() - 0.5) * 0.5; if (k === 0 && seaAng != null) ang = seaAng;
        const pts = [[cx, cy]]; let x = cx, y = cy; const step = 70; let a = ang;
        for (let s = 0; s < 40; s++) { a += (r() - 0.5) * 0.35; x += Math.cos(a) * step; y += Math.sin(a) * step; pts.push([x, y]); if (x < -20 || y < -20 || x > W + 20 || y > H + 20) break; if (k === 0 && seaAng != null && inWater(x, y)) break; }
        const kind = (type === 'ruins' || V.paths) ? 'path' : (big || mid) && k < 2 ? 'road_main' : 'road';
        const l = { id: U.uid('ln'), kind, points: pts, width: MA.TOWN_LINES[kind].width, closed: false, name: '' }; town.lines.push(l); roads.push(l); }
      // --- secondary roads
      const nSec = !roads.length ? 0 : Math.round(SZ * (V.nSec || { town: 4, city: 10, fortified: 9, port: 5, castle: 2, village: 1, farming: 1, mining: 1, ruins: 1 }[type] || 1));
      for (let k = 0; k < nSec; k++) { const base = r.pick(roads); const L = G.polylineLength(base.points); const t = r.range(0.15, big ? 0.7 : 0.55) * Math.min(L, R * 1.4); let acc = 0, p = null, ang = 0;
        for (let i = 1; i < base.points.length; i++) { const a = base.points[i - 1], b = base.points[i]; const sl = Math.hypot(b[0] - a[0], b[1] - a[1]); if (acc + sl >= t) { const f = (t - acc) / sl; p = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; ang = Math.atan2(b[1] - a[1], b[0] - a[0]); break; } acc += sl; }
        if (!p) continue; const dir = ang + (r() < 0.5 ? 1 : -1) * Math.PI / 2 + (r() - 0.5) * 0.4; const len = r.range(110, big ? 300 : 200); const pts = [p]; let x = p[0], y = p[1], a = dir; for (let s = 0; s < Math.ceil(len / 55); s++) { a += (r() - 0.5) * 0.3; x += Math.cos(a) * 55; y += Math.sin(a) * 55; if (inWater(x, y)) break; pts.push([x, y]); }
        if (pts.length < 2) continue; const kind = (type === 'ruins' || V.paths) ? 'path' : big ? 'road' : (type === 'village' || type === 'farming' || type === 'mining') ? 'path' : 'road'; const l = { id: U.uid('ln'), kind, points: pts, width: MA.TOWN_LINES[kind].width, closed: false, name: '' }; town.lines.push(l); roads.push(l); }
      const SB = 40, segB = new Map();
      for (const l of roads) for (let i = 1; i < l.points.length; i++) { const a = l.points[i - 1], b = l.points[i]; const pad = 32; for (let gx = Math.floor((Math.min(a[0], b[0]) - pad) / SB); gx <= Math.floor((Math.max(a[0], b[0]) + pad) / SB); gx++) for (let gy = Math.floor((Math.min(a[1], b[1]) - pad) / SB); gy <= Math.floor((Math.max(a[1], b[1]) + pad) / SB); gy++) { const k = gx * 100003 + gy; if (!segB.has(k)) segB.set(k, []); segB.get(k).push([a[0], a[1], b[0], b[1], l.width / 2]); } }
      const roadDist = (x, y) => { const arr = segB.get(Math.floor(x / SB) * 100003 + Math.floor(y / SB)); if (!arr) return 1e9; let m = 1e9; for (const sg of arr) { const d = G.distToSeg(x, y, sg[0], sg[1], sg[2], sg[3]) - sg[4]; if (d < m) m = d; } return m; };
      // --- walls
      let wall = null;
      let wallKind = type === 'fortified' ? 'castle_wall' : type === 'city' ? (r() < 0.6 ? 'stone_wall' : null) : type === 'castle' ? 'castle_wall' : (type === 'village' || type === 'mining') && r() < 0.35 ? 'palisade' : type === 'ruins' && r() < 0.5 ? 'stone_wall' : null;
      if ('walls' in V) wallKind = typeof V.walls === 'function' ? V.walls(r) : V.walls;
      { const ww = want('walls'); if (ww === false) wallKind = null; else if (ww === true && !wallKind) wallKind = ['village', 'farming', 'mining'].includes(type) ? 'palisade' : 'stone_wall'; }
      if (wallKind) { const n = type === 'castle' ? 6 : 12; const WR = type === 'castle' ? Math.min(W, H) * 0.2 : R * 0.95; const pts = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + r() * 0.2; const rr = WR * (0.88 + r() * 0.22); pts.push([cx + Math.cos(a) * rr * (W > H ? 1.15 : 1), cy + Math.sin(a) * rr]); }
        wall = { id: U.uid('ln'), kind: wallKind, points: pts, width: MA.TOWN_LINES[wallKind].width, closed: true, name: '' }; town.lines.push(wall); }
      // --- placement machinery
      const placed = []; const grid = new Map(); const GS = 60;
      const gkey = (x, y) => (Math.floor(x / GS) + 1000) * 10000 + Math.floor(y / GS) + 1000;
      const addGrid = (b) => { const rr = Math.hypot(b.w, b.h) / 2 + 4; for (let gx = Math.floor((b.x - rr) / GS); gx <= Math.floor((b.x + rr) / GS); gx++) for (let gy = Math.floor((b.y - rr) / GS); gy <= Math.floor((b.y + rr) / GS); gy++) { const k = (gx + 1000) * 10000 + gy + 1000; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(b); } };
      const overlaps = (b, pad) => { const rr = Math.hypot(b.w, b.h) / 2 + pad + 4; const seen = new Set(); for (let gx = Math.floor((b.x - rr) / GS); gx <= Math.floor((b.x + rr) / GS); gx++) for (let gy = Math.floor((b.y - rr) / GS); gy <= Math.floor((b.y + rr) / GS); gy++) { const arr = grid.get((gx + 1000) * 10000 + gy + 1000); if (!arr) continue; for (const o of arr) { if (seen.has(o)) continue; seen.add(o); if (G.rectsOverlap(b, o, pad)) return true; } } return false; };
      const fits = (b, opt = {}) => { const m = 8; const cs = G.rectCorners(b); for (const c of cs) { if (c[0] < m || c[1] < m || c[0] > W - m || c[1] > H - m) return false; if (inWater(c[0], c[1]) && !opt.water) return false; if (!opt.ignoreRoads && roadDist(c[0], c[1]) < 1.5) return false; if (nearRiver(c[0], c[1], 3) && !opt.water) return false; if (wall && !opt.ignoreWall && G.distToPolyline(c[0], c[1], wall.points, true) < wall.width / 2 + 4) return false; } if ((!opt.ignoreRoads && roadDist(b.x, b.y) < 1.5) || (inWater(b.x, b.y) && !opt.water) || (nearRiver(b.x, b.y, 3) && !opt.water)) return false; return !overlaps(b, opt.pad != null ? opt.pad : 3); };
      const insideWall = (x, y) => !wall || G.pointInPoly(x, y, wall.points);
      // slots along roads
      const slots = [];
      for (const l of roads) { const pts = l.points; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; const sl = Math.hypot(b[0] - a[0], b[1] - a[1]); const ang = Math.atan2(b[1] - a[1], b[0] - a[0]); for (let t = 0; t < sl; t += 7) { const x = a[0] + Math.cos(ang) * t, y = a[1] + Math.sin(ang) * t; for (const side of [-1, 1]) slots.push({ x, y, ang, side, half: l.width / 2, d: Math.hypot(x - cx, y - cy) }); } } }
      slots.sort((a, b) => a.d - b.d);
      const tryPlace = (btype, opts = {}) => {
        const bd = MA.BUILDINGS[btype]; const sc = opts.scale || (0.85 + r() * 0.35); const bw = Math.round(bd.w * sc), bh = Math.round(bd.h * sc);
        const maxD = opts.maxD || R * 1.3; const minD = opts.minD || 0; const start = opts.random ? r.int(0, Math.max(0, slots.length - 1)) : 0;
        for (let k = 0; k < slots.length; k++) { const s = slots[(start + k) % slots.length]; if (s.d > maxD || s.d < minD) continue; if (opts.skip && r() < opts.skip) continue; if (opts.inside && !insideWall(s.x, s.y)) continue;
          const sb = (opts.setback != null ? opts.setback : 2 + r() * 3); const nx = -Math.sin(s.ang) * s.side, ny = Math.cos(s.ang) * s.side; const off = s.half + bh / 2 + sb;
          const b = MA.Town.newBuilding(btype, s.x + nx * off, s.y + ny * off, r, s.ang); b.w = bw; b.h = bh;
          if (!fits(b, opts)) continue; placed.push(b); addGrid(b); town.objects.push(b); MA.Lore.fill(b, r); if ((type === 'ruins' || (V.ruined && r() < V.ruined)) && !['ancient_ruins', 'shrine'].includes(btype)) b.style = 'ruined'; return b; }
        return null;
      };
      const placeFree = (btype, x, y, rot, opts = {}) => { const b = MA.Town.newBuilding(btype, x, y, r, rot); if (opts.w) b.w = opts.w; if (opts.h) b.h = opts.h; if (opts.force || fits(b, opts)) { placed.push(b); addGrid(b); town.objects.push(b); MA.Lore.fill(b, r); if ((type === 'ruins' || (V.ruined && r() < V.ruined)) && !['ancient_ruins', 'shrine'].includes(btype)) b.style = 'ruined'; return b; } return null; };
      // --- gates where main roads cross the wall
      if (wall && wall.kind !== 'palisade') { for (const l of roads.slice(0, nMain)) { for (let i = 1; i < l.points.length; i++) { const p1 = l.points[i - 1], p2 = l.points[i]; for (let j = 0; j < wall.points.length; j++) { const q1 = wall.points[j], q2 = wall.points[(j + 1) % wall.points.length]; const X = G.segIntersect(p1, p2, q1, q2); if (X) { const ga = Math.atan2(q2[1] - q1[1], q2[0] - q1[0]); const g = MA.Town.newBuilding('gate', X[0], X[1], r, ga); g.w = Math.max(44, l.width * 2.4); g.h = wall.width * 2.2; if (overlaps(g, 0)) continue; town.objects.push(g); addGrid(g); placed.push(g); MA.Lore.fill(g, r); g.name = N.place(r) + ' Gate'; } } } } }
      // --- bridges where roads cross rivers
      for (const rv of rivers) for (const l of roads) for (let i = 1; i < l.points.length; i++) for (let j = 1; j < rv.points.length; j++) { const X = G.segIntersect(l.points[i - 1], l.points[i], rv.points[j - 1], rv.points[j]); if (X) { const ang = Math.atan2(l.points[i][1] - l.points[i - 1][1], l.points[i][0] - l.points[i - 1][0]); const b = MA.Town.newBuilding('bridge', X[0], X[1], r, ang + Math.PI / 2); b.w = l.width + 6; b.h = rv.width + 18; b.style = big ? 'stone' : 'wood'; if (overlaps(b, 0)) continue; town.objects.push(b); addGrid(b); b.name = ''; b.description = 'A ' + (big ? 'stone' : 'timber') + ' bridge over the ' + (rv.name || 'stream') + '.'; } }
      // --- central features
      const placeCentral = (bt, opts) => { const ang = opts.rot || 0; for (let k = 0; k < 30; k++) { const a2 = k * 2.39996; const d = k ? 25 + k * 9 : 0; const o = placeFree(bt, cx + Math.cos(a2) * d, cy + Math.sin(a2) * d, ang, Object.assign({ pad: 1, ignoreRoads: true }, opts)); if (o) return o; } return placeFree(bt, cx, cy, ang, Object.assign({ force: true }, opts)); };
      const wMarket = want('market'), wTavern = want('tavern'), wTemple = want('temple');
      if (!fill) { /* empty start: only the features asked for */ }
      else if (V.center) { const c0 = placeCentral(V.center, { rot: r() * 0.4 - 0.2 }); if (V.centerName) c0.name = V.centerName(stl, r); }
      else if (['town', 'city', 'fortified', 'port'].includes(type)) { const sz = big ? 110 : 90; const sq = placeCentral('town_square', { w: sz, h: sz, rot: roads[0] ? Math.atan2(roads[0].points[1][1] - cy, roads[0].points[1][0] - cx) : 0 }); sq.name = wMarket === false ? 'Town Square' : (big ? 'Grand ' : '') + 'Market Square'; }
      else if (type === 'castle') { const f = placeCentral('fortress', { rot: r() * 0.4 - 0.2 }); f.name = 'Castle ' + stl.name; f.ignoreRoadsPlaced = true; delete f.ignoreRoadsPlaced; }
      else if (type === 'ruins') placeCentral('ancient_ruins', { w: 70, h: 56, rot: r() * Math.PI });
      else placeCentral('well', {});
      // --- specials
      let specials = {
        village: ['tavern', 'shrine', r() < 0.5 ? 'blacksmith' : 'general_store'],
        farming: ['tavern', 'general_store', 'stables'],
        town: ['tavern', 'inn', 'blacksmith', 'general_store', 'bakery', 'temple', 'stables', 'trading_post', 'guard_tower', 'market'],
        city: ['market', 'tavern', 'tavern', 'inn', 'inn', 'temple', 'temple', 'blacksmith', 'blacksmith', 'bakery', 'bakery', 'general_store', 'trading_post', 'barracks', 'mansion', 'mansion', 'mansion', 'noble_estate', 'magic_academy', 'wizard_tower', 'stables', 'guard_tower', 'guard_tower'],
        fortified: ['fortress', 'market', 'tavern', 'tavern', 'inn', 'temple', 'blacksmith', 'blacksmith', 'bakery', 'general_store', 'barracks', 'barracks', 'training_ground', 'mansion', 'mansion', 'noble_estate', 'wizard_tower', 'stables'],
        castle: ['barracks', 'training_ground', 'stables', 'blacksmith', 'shrine', 'tavern', 'guard_tower', 'guard_tower'],
        port: ['tavern', 'tavern', 'inn', 'trading_post', 'trading_post', 'general_store', 'blacksmith', 'temple', 'market', 'barracks', 'mansion'],
        mining: ['tavern', 'blacksmith', 'general_store', 'barracks'],
        ruins: ['ancient_ruins', 'shrine', 'temple', 'guard_tower'],
      }[type] || [];
      if (V.specials) specials = V.specials(r).slice();
      if (!fill) specials = [];
      if (wMarket === false) specials = specials.filter((x) => x !== 'market'); else if (wMarket === true && !specials.includes('market')) specials.unshift('market');
      if (wTavern === false) specials = specials.filter((x) => x !== 'tavern' && x !== 'inn'); else if (wTavern === true && !specials.includes('tavern')) specials.push('tavern');
      if (wTemple === false) specials = specials.filter((x) => x !== 'temple' && x !== 'shrine'); else if (wTemple === true && !specials.some((x) => x === 'temple' || x === 'shrine')) specials.push(['village', 'farming', 'mining', 'castle'].includes(type) ? 'shrine' : 'temple');
      if (fill && SZ > 1.2) specials = specials.concat(specials.filter((x) => !['market', 'fortress', 'noble_estate', 'magic_academy', 'ancient_ruins'].includes(x)).slice(0, Math.round((SZ - 1) * 6)));
      for (const st of specials) { const big2 = ['fortress', 'noble_estate', 'magic_academy', 'training_ground', 'market', 'temple', 'barracks'].includes(st); const pb = tryPlace(st, { maxD: R * (big2 ? 1.1 : 0.8), setback: big2 ? 4 : undefined, random: big2 && r() < 0.5, inside: !!wall && st !== 'training_ground' }); if (!pb && !fill) placeCentral(st, { rot: roads[0] ? Math.atan2(roads[0].points[1][1] - cy, roads[0].points[1][0] - cx) : 0 }); }
      // --- residential fill
      const maxB = !fill ? 0 : Math.round(SZ * SZ * ({ village: 16, farming: 12, town: 55, city: 150, fortified: 135, castle: 28, port: 65, mining: 18, ruins: 20 }[type] || 20) * (V.maxB || 1));
      const resMix = V.resMix || (big ? { stone_house: 5, wooden_house: 3, cottage: 1, mansion: 0.3 } : type === 'village' || type === 'farming' ? { cottage: 5, wooden_house: 2 } : type === 'mining' ? { cottage: 3, wooden_house: 4 } : { wooden_house: 4, stone_house: 3, cottage: 2 });
      let guard = 0; while (placed.length < maxB && guard++ < maxB * 3) { const t = r.weighted(resMix); const b = tryPlace(t, { maxD: R * 1.2, skip: 0.55, random: true, inside: wall && r() < 0.85 }); if (!b && guard > maxB * 2) break; }
      // --- port: harbour and docks
      if (fill && (type === 'port' || V.docks) && water.length) { const dockList = V.docks || ['harbour', 'dock', 'dock', 'dock']; const shore = water[0]; const sv = [Math.cos(seaAng), Math.sin(seaAng)]; let made = 0;
        for (let i = 2; i < shore.length - 3 && made < dockList.length; i += dockList.length > 4 ? 2 : 3) { const p = shore[i]; const bt = dockList[made]; const off = MA.BUILDINGS[bt].h * 0.42; const h = placeFree(bt, p[0] + sv[0] * off, p[1] + sv[1] * off, seaAng - Math.PI / 2, { water: true, pad: 2 }); if (h) { made++; if (bt === 'harbour') h.name = 'Harbour of ' + stl.name; } }
        for (let i = 0; i < (V.boats || 6); i++) { const p = shore[r.int(1, shore.length - 4)]; const bx = p[0] + sv[0] * (70 + r() * 60) + (r() - 0.5) * 40, by = p[1] + sv[1] * (70 + r() * 60) + (r() - 0.5) * 40; if (inWater(bx, by) && !overlaps({ x: bx, y: by, w: 26, h: 26, rot: 0 }, 2)) town.objects.push({ id: U.uid('ob'), kind: 'decor', type: 'boat', x: bx, y: by, w: 26, h: 9, rot: r() * Math.PI, color: '' }); } }
      // --- farms and windmills on the outskirts
      const wFarms = want('farms');
      if (!fill && wFarms && !roads.length) { for (let i = 0; i < 4; i++) { for (let k = 0; k < 30; k++) { const a = r() * Math.PI * 2, d = R * (0.9 + r() * 0.9); if (placeFree('farm', cx + Math.cos(a) * d, cy + Math.sin(a) * d, a + Math.PI / 2, { ignoreRoads: true, ignoreWall: true })) break; } } }
      if (wFarms === true || (wFarms == null && ('farms' in V ? V.farms : ['village', 'farming', 'town', 'castle'].includes(type)))) { const nF = V.nFarms || (type === 'farming' ? 6 : type === 'village' ? 3 : 2); for (let i = 0; i < nF; i++) tryPlace('farm', { minD: R * 0.7, maxD: R * 2.4, random: true, setback: 6, ignoreWall: true }); const wm = tryPlace('windmill', { minD: R * 0.6, maxD: R * 2, random: true, ignoreWall: true }); if (wm) wm.name = V.mill || (N.place(r) + ' Mill'); }
      if (fill && type === 'mining') { const wantMines = sub === 'mining' ? 3 : 2; let nm = 0; const a00 = r() * Math.PI * 2; for (let i = 0; i < 40 && nm < wantMines; i++) { const a = a00 + nm * Math.PI * 2 / wantMines + (r() - 0.5) * 0.9; const dd = R * (1.1 + r() * 0.5); const x = cx + Math.cos(a) * dd, y = cy + Math.sin(a) * dd; const m = placeFree('mine', U.clamp(x, 40, W - 40), U.clamp(y, 40, H - 40), a + Math.PI / 2, { ignoreRoads: true }); if (m) { nm++; m.name = N.place(r) + ' Mine'; town.lines.push({ id: U.uid('ln'), kind: 'path', points: [[cx, cy], [(cx + m.x) / 2 + (r() - 0.5) * 40, (cy + m.y) / 2 + (r() - 0.5) * 40], [m.x, m.y]], width: 6, closed: false, name: '' }); } } }
      // --- districts for big places
      if (fill && (opts.districts === true || (opts.districts !== false && (big || type === 'port') && !V.noDistricts))) { const names = r() < 0.5 ? ['Market Ward', 'Temple Quarter', 'Noble District', 'Craftsmen\'s Row', 'Old Town'] : ['Merchant Quarter', 'High Town', 'Lantern Ward', 'Tanners\' Row', 'Low Town']; if (type === 'port' || V.coast) names[3] = 'The Docks'; const n = big ? 4 : 3; const off = r() * Math.PI * 2;
        for (let i = 0; i < n; i++) { const a0 = off + i * Math.PI * 2 / n, a1 = off + (i + 1) * Math.PI * 2 / n; const pts = [[cx + Math.cos((a0 + a1) / 2) * R * 0.12, cy + Math.sin((a0 + a1) / 2) * R * 0.12]]; for (let k = 0; k <= 6; k++) { const a = a0 + (a1 - a0) * k / 6; pts.push([cx + Math.cos(a) * R * 1.05, cy + Math.sin(a) * R * 1.05]); } town.polys.push({ id: U.uid('pl'), kind: 'district', points: pts.map((p) => [U.clamp(p[0], 4, W - 4), U.clamp(p[1], 4, H - 4)]), name: names[i], color: MA.DISTRICT_COLORS[(i * 3 + r.int(0, 7)) % MA.DISTRICT_COLORS.length] }); } }
      // --- decorations
      const decorFree = (x, y, rad) => x > 6 && y > 6 && x < W - 6 && y < H - 6 && !inWater(x, y) && !nearRiver(x, y, rad + 2) && roadDist(x, y) > rad + 1 && !overlaps({ x, y, w: rad * 2, h: rad * 2, rot: 0 }, 1) && (!wall || G.distToPolyline(x, y, wall.points, true) > wall.width + rad);
      const nTrees = want('trees') === false ? 0 : Math.round(SZ * SZ * ({ village: 140, farming: 130, town: 110, city: 70, fortified: 70, castle: 120, port: 70, mining: 70, ruins: 160 }[type] || 90) * (V.trees || 1));
      for (let i = 0; i < nTrees * 3 && i < 2000 * SZ * SZ; i++) { const x = r() * W, y = r() * H; const dC = Math.hypot(x - cx, y - cy); if (dC < R * 0.75 && r() < 0.85) continue; const n2 = nz(x / 120, y / 120); if (n2 < -0.05 && r() < 0.8) continue; const tt = V.treeMix ? r.weighted(V.treeMix) : groundTrees && type !== 'mining' ? r.weighted(groundTrees) : type === 'mining' ? r.weighted({ pine_tree: 5, oak_tree: 1, rock: 2, boulder: 1 }) : r.weighted({ oak_tree: 5, pine_tree: 2, bush: 2, fruit_tree: type === 'farming' ? 2 : 0.3, rock: 0.4 }); const dd = MA.DECOR[tt]; const sc = 0.8 + r() * 0.5; const ww = dd.w * sc; if (!decorFree(x, y, ww / 2)) continue; const o = { id: U.uid('ob'), kind: 'decor', type: tt, x, y, w: ww, h: tt === 'rock' || tt === 'boulder' ? dd.h * sc : ww, rot: r() * Math.PI * 2, color: '' }; town.objects.push(o); addGrid(o); if (town.objects.filter((q) => q.kind === 'decor').length > nTrees) break; }
      // props near specific buildings
      for (const b of placed.slice()) { const cs = Math.cos(b.rot), sn = Math.sin(b.rot); const side = (ox, oy) => [b.x + ox * cs - oy * sn, b.y + ox * sn + oy * cs];
        if (['trading_post', 'general_store', 'harbour', 'blacksmith'].includes(b.type) && r() < 0.8) { const [x, y] = side(b.w / 2 + 6, (r() - 0.5) * b.h * 0.5); if (decorFree(x, y, 4)) town.objects.push({ id: U.uid('ob'), kind: 'decor', type: r() < 0.5 ? 'crates' : 'barrels', x, y, w: 7, h: 7, rot: r() * 6, color: '' }); }
        if (b.type === 'farm') for (let k = 0; k < 3; k++) { const [x, y] = side((r() - 0.5) * b.w * 0.8, b.h / 2 + 6); if (decorFree(x, y, 3)) town.objects.push({ id: U.uid('ob'), kind: 'decor', type: 'haybale', x, y, w: 6, h: 6, rot: 0, color: '' }); }
        if (b.type === 'temple') { for (let k = 0; k < 8; k++) { const [x, y] = side(b.w / 2 + 10 + (k % 4) * 6, -b.h * 0.3 + Math.floor(k / 4) * 10); if (decorFree(x, y, 2.5)) town.objects.push({ id: U.uid('ob'), kind: 'decor', type: 'grave', x, y, w: 4, h: 7, rot: b.rot, color: '' }); } }
        if (b.type === 'tavern' || b.type === 'inn') { const [x, y] = side(0, -b.h / 2 - 4); if (decorFree(x, y, 2)) town.objects.push({ id: U.uid('ob'), kind: 'decor', type: 'signpost', x, y, w: 5, h: 5, rot: b.rot, color: '' }); }
      }
      if (big || type === 'town') for (const l of roads.slice(0, 2)) for (let i = 1; i < l.points.length; i++) { const p = l.points[i]; const d = Math.hypot(p[0] - cx, p[1] - cy); if (d > R) break; const a = Math.atan2(p[1] - l.points[i - 1][1], p[0] - l.points[i - 1][0]); const x = p[0] - Math.sin(a) * (l.width / 2 + 2), y = p[1] + Math.cos(a) * (l.width / 2 + 2); if (!overlaps({ x, y, w: 4, h: 4, rot: 0 }, 0)) town.objects.push({ id: U.uid('ob'), kind: 'decor', type: 'lamppost', x, y, w: 4, h: 4, rot: 0, color: '' }); }
      // --- market stalls around the market (or the market square when a market was asked for)
      { const mk = placed.find((b) => b.type === 'market') || (wMarket === true ? placed.find((b) => b.type === 'town_square') : null);
        if (mk) { const n = Math.round(6 + Math.max(mk.w, mk.h) / 14); const cols = ['#b84a3a', '#2f6f9a', '#c9a227', '#5b8a3a', '#8a4a9a', '#d0703a'];
          let made = 0; for (let i = 0; i < n * 3 && made < n; i++) { const a = i / (n * 3) * Math.PI * 2 + r() * 0.2; for (const extra of [8, 16, 26]) { const d = Math.hypot(mk.w, mk.h) / 2 * 0.8 + extra; const x = mk.x + Math.cos(a) * d, y = mk.y + Math.sin(a) * d; const st = { id: U.uid('ob'), kind: 'decor', type: 'market_stall', x, y, w: 12, h: 9, rot: a + Math.PI / 2, color: r.pick(cols) };
            if (x > 8 && y > 8 && x < W - 8 && y < H - 8 && !inWater(x, y) && !nearRiver(x, y, 6) && !overlaps(st, 0) && roadDist(x, y) > -6) { town.objects.push(st); addGrid(st); made++; break; } } } } }
      if (V.canals && roads.length) { // Venetian: every street becomes a canal lined with stone quays, with footbridges and gondolas
        for (const l of roads) { l.kind = 'canal'; l.width = Math.max(12, l.width - 2); l.name = ''; }
        const main = roads[0]; if (main) main.name = 'The Grand Canal';
        for (const l of roads) { const L = G.polylineLength(l.points); const nb = Math.max(1, Math.floor(L / 130)); for (let k = 1; k <= nb; k++) { const tt = k / (nb + 1) * L; let acc = 0; for (let i = 1; i < l.points.length; i++) { const a = l.points[i - 1], b = l.points[i]; const sl = Math.hypot(b[0] - a[0], b[1] - a[1]); if (acc + sl >= tt) { const f = (tt - acc) / sl; const x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f; if (x > 20 && y > 20 && x < W - 20 && y < H - 20 && !inWater(x, y)) { const br = MA.Town.newBuilding('bridge', x, y, r, Math.atan2(b[1] - a[1], b[0] - a[0])); br.w = l.width + 16; br.h = 12; br.style = 'stone'; br.name = ''; br.description = 'A humped stone footbridge over the canal.'; if (!overlaps(br, -4)) { town.objects.push(br); addGrid(br); } } break; } acc += sl; } } }
        let gd = 0; for (let i = 0; i < 400 && gd < 10 * SZ; i++) { const l = r.pick(roads); const p = r.pick(l.points); if (p[0] < 10 || p[1] < 10 || p[0] > W - 10 || p[1] > H - 10) continue; const k = l.points.indexOf(p); const q = l.points[k + 1] || l.points[k - 1]; if (!q) continue; const a = Math.atan2(q[1] - p[1], q[0] - p[0]); const o = { id: U.uid('ob'), kind: 'decor', type: 'boat', x: p[0] + (q[0] - p[0]) * 0.4, y: p[1] + (q[1] - p[1]) * 0.4, w: 13, h: 4, rot: a, color: '#2a2420' }; if (!overlaps(o, -2)) { town.objects.push(o); gd++; } } }
      if (fill && V.extra) V.extra({ town, r, W, H, cx, cy, R, stl, placed, water, seaAng, decorFree, addGrid, inWater });
      // --- points of interest
      const tav = placed.find((b) => b.type === 'tavern'); if (tav) town.objects.push({ id: U.uid('ob'), kind: 'poi', type: 'quest', x: tav.x + tav.w * 0.3, y: tav.y - tav.h * 0.6, w: 8, h: 8, rot: 0, name: 'Notice Board', notes: tav.quests || 'Help wanted!', hidden: false, color: '' });
      if (fill) { let x, y, k = 0; do { x = r() * W; y = r() * H; k++; } while (k < 50 && !decorFree(x, y, 4)); town.objects.push({ id: U.uid('ob'), kind: 'poi', type: type === 'ruins' ? 'secret' : 'hidden', x, y, w: 8, h: 8, rot: 0, name: type === 'ruins' ? 'Sealed Stairway' : r.pick(V.secrets || ['Smugglers\' Cache', 'Thieves\' Guild Entrance', 'Buried Shrine', 'Secret Tunnel']), notes: 'Only the DM can see this. Players must discover it.', hidden: true, color: '' }); }
      // move buildings above decor ordering: buildings first, decor later already; put polys order: water then districts
      town.polys.sort((a, b) => (a.kind === 'water' ? 0 : 1) - (b.kind === 'water' ? 0 : 1));
      return town;
    },
  };

  // ---- settlement variants: tweaks on top of a base generator type (MA.SETTLEMENTS[x].base)
  // keys: coast, water (names or 'lake'), docks (building types along the shore), boats, walls (kind|null|fn(r)), center, centerName(stl,r),
  // specials(r) -> building list, resMix, maxB (multiplier), farms, nFarms, mill, trees (multiplier), treeMix, paths, noDistricts, secrets, extra(ctx)
  const scatter = (c, type, n, o = {}) => { const dd = MA.DECOR[type]; let made = 0; const ox = o.at ? o.at[0] : c.cx, oy = o.at ? o.at[1] : c.cy; const d0 = o.min != null ? o.min : c.R * 0.3, d1 = o.max != null ? o.max : c.R * 1.2;
    for (let i = 0; i < n * 8 && made < n; i++) { const a = c.r() * Math.PI * 2, d = d0 + c.r() * (d1 - d0); const x = ox + Math.cos(a) * d, y = oy + Math.sin(a) * d; const sc = o.scale ? o.scale * (0.85 + c.r() * 0.3) : 1; const w = dd.w * sc, h = dd.h * sc;
      if (!c.decorFree(x, y, Math.max(w, h) / 2)) continue; const ob = { id: U.uid('ob'), kind: 'decor', type, x, y, w, h, rot: o.rot != null ? o.rot : c.r() * Math.PI * 2, color: o.colors ? c.r.pick(o.colors) : '' }; c.town.objects.push(ob); c.addGrid(ob); made++; } return made; };
  const poi = (c, type, name, notes, hidden) => { for (let k = 0; k < 60; k++) { const x = c.r() * c.W, y = c.r() * c.H; if (!c.decorFree(x, y, 4)) continue; c.town.objects.push({ id: U.uid('ob'), kind: 'poi', type, x, y, w: 8, h: 8, rot: 0, name, notes, hidden: !!hidden, color: '' }); return; } };
  const TENTS = ['#b8a27a', '#9a6b4a', '#c9b48a', '#7a5a3a', '#a8483a'];
  MA.TownGen.VARIANTS = {
    mining: { specials: () => ['tavern', 'blacksmith', 'blacksmith', 'general_store', 'barracks', 'stables', 'trading_post', 'shrine'], resMix: { wooden_house: 4, cottage: 3, stone_house: 1 },
      treeMix: { pine_tree: 5, rock: 3, boulder: 2, oak_tree: 1 },
      extra: (c) => { const smiths = c.placed.filter((b) => b.type === 'blacksmith'); if (smiths[0]) { smiths[0].name = 'The Smelter'; smiths[0].description = 'Furnaces roar day and night, turning raw ore into ingots.'; } if (smiths[1]) smiths[1].name = 'Assay Office & Forge';
        const tp = c.placed.find((b) => b.type === 'trading_post'); if (tp) tp.name = 'Ore Exchange';
        for (const m of c.placed.filter((b) => b.type === 'mine')) { scatter(c, 'cart', 3, { at: [m.x, m.y], min: 14, max: 40 }); scatter(c, 'boulder', 5, { at: [m.x, m.y], min: 18, max: 55, scale: 1.1 }); scatter(c, 'rock', 8, { at: [m.x, m.y], min: 14, max: 60 }); scatter(c, 'crates', 3, { at: [m.x, m.y], min: 14, max: 40 }); scatter(c, 'lamppost', 2, { at: [m.x, m.y], min: 10, max: 22 }); }
        for (const s of smiths) { scatter(c, 'stone_pile' in MA.DECOR ? 'stone_pile' : 'boulder', 3, { at: [s.x, s.y], min: 16, max: 34 }); scatter(c, 'barrels', 2, { at: [s.x, s.y], min: 16, max: 30 }); }
        poi(c, 'danger', 'Collapsed Shaft', 'Miners went missing here. Something tunnels below.', false); },
      secrets: ['Tunnel to the Underdark', 'Hidden Gem Vein', 'Duergar Spy Hole'] },
    hamlet: { maxB: 0.45, paths: true, nFarms: 2, specials: (r) => ['shrine', r() < 0.5 ? 'tavern' : 'general_store'] },
    fishing_village: { coast: true, water: ['The Bay', 'Herring Cove', 'Gull Bay', 'Saltwater Inlet', 'Cod Haven'], docks: ['jetty', 'jetty', 'dock', 'jetty', 'jetty'], boats: 12, farms: false,
      specials: (r) => ['tavern', 'shrine', 'general_store', r() < 0.5 ? 'trading_post' : 'bakery'], resMix: { cottage: 6, wooden_house: 3 },
      extra: (c) => { scatter(c, 'barrels', 7); scatter(c, 'crates', 6); scatter(c, 'produce', 6); }, secrets: ['Smugglers\' Sea Cave', 'Drowned Shrine', 'Sahuagin Tunnel'] },
    lake_town: { coast: true, water: 'lake', docks: ['jetty', 'dock', 'long_pier', 'jetty', 'dock', 'jetty'], boats: 10, farms: false, resMix: { wooden_house: 5, cottage: 3, stone_house: 1 },
      specials: (r) => ['market', 'tavern', 'inn', 'general_store', 'trading_post', 'temple', 'bakery', 'blacksmith'], secrets: ['Sunken Shrine', 'Lake Hag\'s Grotto', 'Smugglers\' Cache'] },
    pirate_cove: { coast: true, water: ['Smugglers\' Cove', 'Black Lagoon', 'Skull Bay', 'Cutthroat Cove', 'Rum Runner\'s Bay'], docks: ['dock', 'jetty', 'dock', 'jetty'], boats: 7, farms: false, paths: true,
      walls: (r) => (r() < 0.5 ? 'palisade' : null), specials: (r) => ['tavern', 'tavern', 'trading_post', 'general_store', 'guard_tower', 'shrine', 'blacksmith'], resMix: { cottage: 4, wooden_house: 3 }, maxB: 1.2,
      extra: (c) => { scatter(c, 'barrels', 10); scatter(c, 'crates', 8); scatter(c, 'campfire', 3); scatter(c, 'tent', 3, { colors: TENTS }); poi(c, 'treasure', 'Buried Treasure', 'X marks the spot. Only the DM can see this.', true); },
      secrets: ['Smugglers\' Tunnel', 'Captain\'s Hidden Vault', 'Slaver\'s Hold'] },
    harbour_city: { coast: true, water: ['The Great Harbour', 'King\'s Bay', 'The Sound', 'Merchant\'s Haven'], docks: ['harbour', 'long_pier', 'dock', 'long_pier', 'dock', 'dock'], boats: 14,
      walls: (r) => (r() < 0.7 ? 'stone_wall' : null), specials: () => ['market', 'tavern', 'tavern', 'tavern', 'inn', 'inn', 'temple', 'temple', 'trading_post', 'trading_post', 'trading_post', 'general_store', 'general_store', 'blacksmith', 'bakery', 'bakery', 'barracks', 'guard_tower', 'guard_tower', 'mansion', 'mansion', 'noble_estate', 'wizard_tower'],
      extra: (c) => { scatter(c, 'crates', 10); scatter(c, 'barrels', 10); }, secrets: ['Smugglers\' Cache', 'Thieves\' Guild Entrance', 'Sewer Grate to the Undercity'] },
    market_town: { maxB: 1.05, specials: () => ['market', 'market', 'tavern', 'inn', 'inn', 'general_store', 'general_store', 'trading_post', 'trading_post', 'bakery', 'bakery', 'blacksmith', 'stables', 'stables', 'temple', 'guard_tower'],
      extra: (c) => { scatter(c, 'animal_pen', 3, { min: c.R * 0.6, max: c.R * 1.4 }); scatter(c, 'cart', 6); scatter(c, 'produce', 10); scatter(c, 'crates', 6); }, secrets: ['Moneylender\'s Vault', 'Thieves\' Guild Entrance', 'Black Market'] },
    caravanserai: { center: 'inn', centerName: (stl) => 'Caravanserai of ' + stl.name, maxB: 0.55, farms: false, walls: (r) => (r() < 0.5 ? 'stone_wall' : null),
      specials: () => ['market', 'trading_post', 'trading_post', 'stables', 'stables', 'general_store', 'blacksmith', 'tavern', 'shrine'],
      extra: (c) => { scatter(c, 'animal_pen', 4, { min: c.R * 0.5, max: c.R * 1.3 }); scatter(c, 'tent', 8, { colors: TENTS }); scatter(c, 'cart', 6); scatter(c, 'crates', 6); scatter(c, 'campfire', 2); }, secrets: ['Smugglers\' Cache', 'Hidden Spice Vault', 'Bandit Lookout'] },
    monastery: { center: 'temple', centerName: (stl, r) => r.pick(['Abbey of ', 'Monastery of ', 'Priory of ']) + stl.name, walls: 'stone_wall', farms: true, nFarms: 4, maxB: 0.8, resMix: { stone_house: 3, cottage: 2 },
      specials: () => ['shrine', 'shrine', 'bakery', 'stables', 'general_store', 'inn'],
      extra: (c) => { scatter(c, 'fruit_tree', 14, { min: c.R * 0.3, max: c.R * 0.9 }); scatter(c, 'flowers', 8); scatter(c, 'statue', 3, { min: 30, max: c.R * 0.5 }); scatter(c, 'fountain', 1, { min: 30, max: c.R * 0.5 }); }, secrets: ['Forbidden Library', 'Crypt of the Founders', 'Hidden Reliquary'] },
    wizard_enclave: { center: 'magic_academy', centerName: (stl, r) => r.pick(['Arcanum of ', 'College of ', 'Spire of ']) + stl.name, walls: 'stone_wall', farms: false, maxB: 0.7, resMix: { stone_house: 4, wooden_house: 2, mansion: 0.5 },
      specials: () => ['wizard_tower', 'wizard_tower', 'wizard_tower', 'wizard_tower', 'inn', 'general_store', 'temple', 'shrine', 'mansion'],
      extra: (c) => { scatter(c, 'statue', 5); scatter(c, 'fountain', 2); scatter(c, 'flowers', 8); }, secrets: ['Sealed Portal', 'Forbidden Vault', 'Hidden Laboratory'] },
    frontier_fort: { center: 'fortress', centerName: (stl) => 'Fort ' + stl.name, walls: 'palisade', farms: true, nFarms: 2, maxB: 0.7, resMix: { wooden_house: 3, cottage: 2 },
      specials: () => ['barracks', 'training_ground', 'stables', 'blacksmith', 'tavern', 'general_store', 'guard_tower', 'guard_tower', 'guard_tower', 'shrine'],
      extra: (c) => { scatter(c, 'tent', 8, { colors: TENTS }); scatter(c, 'campfire', 3); scatter(c, 'banner', 4); scatter(c, 'crates', 4); }, secrets: ['Escape Tunnel', 'Deserters\' Camp', 'Orc Scout Hideout'] },
    logging_camp: { paths: true, trees: 2.4, treeMix: { pine_tree: 6, oak_tree: 2, bush: 1 }, farms: true, nFarms: 1, mill: 'Sawmill', maxB: 0.6, resMix: { wooden_house: 4, cottage: 2 },
      specials: () => ['tavern', 'general_store', 'blacksmith', 'stables'], extra: (c) => { scatter(c, 'cart', 4); scatter(c, 'crates', 5); scatter(c, 'campfire', 2); }, secrets: ['Druid Grove', 'Owlbear Den', 'Hidden Poacher\'s Camp'] },
    elven: { center: 'shrine', centerName: () => 'Moonwell', walls: null, paths: true, farms: false, trees: 2.6, treeMix: { oak_tree: 6, fruit_tree: 2, bush: 2, pine_tree: 1 }, maxB: 0.8, resMix: { wooden_house: 3, cottage: 3 },
      specials: () => ['wizard_tower', 'temple', 'inn', 'general_store', 'shrine'], extra: (c) => { scatter(c, 'flowers', 14); scatter(c, 'fountain', 1); scatter(c, 'statue', 3); }, secrets: ['Fey Crossing', 'Moonlit Glade', 'Hidden Archive'] },
    dwarven: { center: 'fortress', centerName: (stl) => 'Great Hall of ' + stl.name, walls: 'castle_wall', farms: false, maxB: 1.4, resMix: { stone_house: 6, cottage: 1 }, treeMix: { pine_tree: 3, rock: 3, boulder: 2 },
      specials: () => ['blacksmith', 'blacksmith', 'blacksmith', 'tavern', 'temple', 'barracks', 'general_store', 'trading_post', 'guard_tower', 'guard_tower'],
      extra: (c) => { scatter(c, 'crates', 6); scatter(c, 'barrels', 6); scatter(c, 'cart', 4); }, secrets: ['Sealed Deep Gate', 'Forgotten Vault', 'Tunnel to the Underdark'] },
    halfling: { paths: true, walls: null, farms: true, nFarms: 5, maxB: 1.3, trees: 1.3, resMix: { cottage: 7, wooden_house: 1 }, treeMix: { fruit_tree: 4, oak_tree: 3, bush: 3 },
      specials: () => ['tavern', 'inn', 'bakery', 'bakery', 'general_store', 'shrine', 'market'], extra: (c) => { scatter(c, 'flowers', 18); scatter(c, 'produce', 6); scatter(c, 'animal_pen', 2, { min: c.R * 0.6, max: c.R * 1.3 }); }, secrets: ['Hidden Burrow', 'Smugglers\' Pantry', 'Old Tunnel'] },
    flooded: { river: true, paths: true, farms: true, nFarms: 3, ruined: 0.25, boats: 0, specials: () => ['tavern', 'shrine', 'general_store', 'windmill'],
      extra: (c) => { const n = 3 + c.r.int(0, 2); for (let i = 0; i < n; i++) { const a = c.r() * Math.PI * 2, d = c.R * (0.15 + c.r() * 0.75); const x0 = c.cx + Math.cos(a) * d, y0 = c.cy + Math.sin(a) * d; const rx = c.R * (0.22 + c.r() * 0.25), ry = rx * (0.55 + c.r() * 0.4), rot = c.r() * Math.PI; const pts = [];
          for (let k = 0; k < 16; k++) { const t = k / 16 * Math.PI * 2; const f = 0.75 + c.r() * 0.4; const px = Math.cos(t) * rx * f, py = Math.sin(t) * ry * f; pts.push([U.clamp(x0 + px * Math.cos(rot) - py * Math.sin(rot), 0, c.W), U.clamp(y0 + px * Math.sin(rot) + py * Math.cos(rot), 0, c.H)]); }
          c.town.polys.push({ id: U.uid('pl'), kind: 'water', points: pts, name: i === 0 ? 'Floodwater' : '', color: '' }); c.water.push(pts); }
        for (const b of c.placed) if (c.inWater(b.x, b.y) && b.kind === 'building' && !['farm', 'bridge', 'ford'].includes(b.type)) { b.style = 'ruined'; b.description = 'Half-sunk in the floodwater. ' + (b.description || ''); }
        let boats = 0; for (let i = 0; i < 200 && boats < 5; i++) { const x = c.r() * c.W, y = c.r() * c.H; if (c.inWater(x, y)) { c.town.objects.push({ id: U.uid('ob'), kind: 'decor', type: 'boat', x, y, w: 18, h: 7, rot: c.r() * Math.PI, color: '' }); boats++; } }
        scatter(c, 'crates', 6); scatter(c, 'barrels', 6); poi(c, 'danger', 'Drowned Dead', 'Something stirs beneath the floodwater.', false); },
      secrets: ['Sunken Cellar', 'Breached Dam', 'Hag\'s Bargain'] },
    abandoned: { ruined: 0.75, paths: true, farms: true, nFarms: 2, trees: 1.8, treeMix: { oak_tree: 4, bush: 4, pine_tree: 1, rock: 1 }, specials: () => ['tavern', 'shrine', 'general_store', 'blacksmith', 'stables'],
      extra: (c) => { scatter(c, 'bush', 20, { min: 0, max: c.R }); scatter(c, 'cart', 2); scatter(c, 'boulder', 4); poi(c, 'quest', 'Why Did They Leave?', 'A last entry in the reeve\'s ledger hints at what drove the villagers away.', false); },
      secrets: ['Plague Pit', 'Bandit Hideout', 'Sealed Cellar'] },
    ghost_town: { ruined: 0.55, specials: () => ['tavern', 'inn', 'temple', 'general_store', 'blacksmith', 'bakery', 'guard_tower', 'stables', 'mansion'], farms: false, trees: 0.8, treeMix: { oak_tree: 2, bush: 3, rock: 2, boulder: 1 },
      extra: (c) => { const t = c.placed.find((b) => b.type === 'temple'); scatter(c, 'grave', 40, t ? { at: [t.x, t.y], min: 40, max: 110, rot: 0 } : { rot: 0 }); scatter(c, 'grave', 15, { rot: 0 }); scatter(c, 'lamppost', 4);
        poi(c, 'danger', 'Restless Spirits', 'The townsfolk never left. They walk the streets after dark.', false); poi(c, 'danger', 'Haunted Manor', 'A banshee wails here at midnight.', false); },
      secrets: ['Necromancer\'s Crypt', 'The Cursed Bell', 'Hidden Journal'] },
    canal_city: { canals: true, nMain: 4, nSec: 12, R: 0.42, ground: 'paved', coast: true, water: ['The Lagoon', 'The Lagoon of Stars', 'Doge\'s Lagoon'], docks: ['long_pier', 'dock', 'dock', 'jetty'], boats: 8, farms: false, walls: null, trees: 0.25, maxB: 1.7, resMix: { stone_house: 6, mansion: 0.6, wooden_house: 1 },
      specials: () => ['market', 'tavern', 'tavern', 'inn', 'temple', 'temple', 'trading_post', 'trading_post', 'mansion', 'mansion', 'noble_estate', 'wizard_tower', 'general_store', 'bakery', 'guard_tower'],
      extra: (c) => { scatter(c, 'lamppost', 10, { min: 0, max: c.R }); scatter(c, 'crates', 6); scatter(c, 'barrels', 6); scatter(c, 'fountain', 1, { min: 0, max: 60 }); }, secrets: ['Masked Society\'s Hall', 'Flooded Undercroft', 'Smugglers\' Water Gate'] },
    nomad_camp: { paths: true, walls: null, farms: false, maxB: 0.25, trees: 0.6, resMix: { cottage: 1 }, specials: () => ['trading_post', 'stables'],
      extra: (c) => { scatter(c, 'tent', 18, { min: 20, max: c.R * 0.9, colors: TENTS, scale: 1.1 }); scatter(c, 'campfire', 5, { min: 10, max: c.R * 0.7 }); scatter(c, 'animal_pen', 4, { min: c.R * 0.6, max: c.R * 1.3 }); scatter(c, 'cart', 3); }, secrets: ['Ancestral Burial Mound', 'Hidden Spring', 'Shaman\'s Spirit Stone'] },
  };
})(window.MA);
