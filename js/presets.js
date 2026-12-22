/* D&D Map Builder - prebuilt starter maps (built from fixed seeds, so they are tiny and always identical) */
'use strict';
(function (MA) {
  const U = MA.util, T = MA.T, { h } = MA.dom;

  // Each preset is a generator recipe plus a little hand-written flavour: realm and sea names, a capital and landmarks.
  MA.PRESETS = [
    { id: 'valdren', name: 'The Kingdom of Valdren', tags: ['Continent', 'Temperate', 'Classic'], theme: 'parchment',
      blurb: 'A classic temperate continent of farmland, forests and mountain holds. A safe, familiar start for any campaign.',
      opt: { W: 320, H: 220, seed: 1201, landType: 'continent', landPct: 0.46, climate: 0 }, realms: ['KINGDOM OF VALDREN'], seas: ['The Pale Sea'], capital: 'Valdren Keep', features: { mountains: ['The Greyspire Mountains'], forest: ['Thornwood', 'The Old Wood'], hills: ['The Barrow Downs'] }, 
      marks: [['dragon', 'Wyrmcrag', 'mountains'], ['dungeon', 'The Sunken Crypt', 'hills'], ['treasure', 'Lost Hoard of Orrin'], ['shrine', 'Ring of the Old Gods'], ['monster', 'Goblin Warrens', 'forest']] },
    { id: 'shattered', name: 'The Shattered Isles', tags: ['Archipelago', 'Warm', 'Pirates'], theme: 'colour',
      blurb: 'Dozens of sun-baked islands, reefs and hidden coves. Perfect for sea voyages, pirate havens and island-hopping quests.',
      opt: { W: 320, H: 220, seed: 4417, landType: 'archipelago', landPct: 0.3, climate: 0.18 }, realms: ['FREE ISLES OF KESH'], seas: ['The Sapphire Shallows', 'Gulf of Broken Masts'], capital: 'Port Corsair', features: { forest: ['The Parrot Jungle'], mountains: ['Skull Peak'] }, 
      marks: [['treasure', "Blackfin's Buried Gold"], ['wreck', 'Wreck of the Grey Maiden', 'sea'], ['danger', 'Siren Rocks', 'sea'], ['lighthouse', 'The Last Light', 'coast'], ['dungeon', 'Smugglers\' Caves', 'coast']] },
    { id: 'hrimfell', name: 'Hrimfell, the Frozen North', tags: ['Continents', 'Cold', 'Snow'], theme: 'parchment',
      blurb: 'Glaciers, tundra and pine-dark fjords where hardy clans endure the long night. Giants and frost wyrms roam the peaks.',
      opt: { W: 320, H: 220, seed: 9133, landType: 'continents', landPct: 0.44, climate: -0.32 }, realms: ['THE JARLDOM OF HRIMFELL', 'FROSTMARCH'], seas: ['The Ice Sea'], capital: 'Skaldheim', features: { mountains: ['The Jotun Teeth', 'Wyrmspine'], tundra: ['The White Barrens'], forest: ['Blackpine Forest'] }, 
      marks: [['dragon', 'Lair of the Frost Wyrm', 'mountains'], ['monster', 'Giants\' Stair', 'mountains'], ['shrine', 'The Runestones', 'snow'], ['camp', 'Hunters\' Lodge', 'forest'], ['portal', 'The Aurora Gate']] },
    { id: 'qadir', name: 'The Sands of Qadir', tags: ['Supercontinent', 'Hot', 'Desert'], theme: 'colour',
      blurb: 'A vast sunburnt land of dunes, oases and ruined empires, with a fertile coast where caravans meet the sea.',
      opt: { W: 320, H: 220, seed: 2650, landType: 'pangaea', landPct: 0.56, climate: 0.36 }, desert: 0.5, realms: ['SULTANATE OF QADIR', 'THE BURNING WASTE'], seas: ['The Amber Sea'], capital: 'Qadir al-Zahra', features: { desert: ['The Sea of Glass', 'The Red Waste'], mountains: ['The Sunspire Range'], hills: ['Scorpion Hills'] }, 
      marks: [['dungeon', 'Tomb of the Sun King', 'desert'], ['treasure', 'The Mirage Vault', 'dunes'], ['danger', 'Sandworm Hollows', 'dunes'], ['shrine', 'Oasis of Whispers', 'desert'], ['battle', 'Field of Glass']] },
    { id: 'twincrowns', name: 'The Twin Crowns', tags: ['Two continents', 'Temperate', 'War'], theme: 'parchment',
      blurb: 'Two rival kingdoms glare at each other across a narrow strait. Border forts, old battlefields and spies everywhere.',
      opt: { W: 320, H: 220, seed: 7781, landType: 'continents', landPct: 0.42, climate: 0.05 }, realms: ['KINGDOM OF AURELIA', 'EMPIRE OF VORN'], seas: ['The Strait of Swords'], capital: 'Aurelion', features: { mountains: ['The Iron Wall'], forest: ['Kingswood', 'The Vornish Forest'], hills: ['The Shield Hills'] }, 
      marks: [['battle', 'Field of Crowns'], ['battle', 'The Red Ford'], ['tower', 'Watchtower of Esk', 'coast'], ['camp', 'Rebel Camp', 'forest'], ['quest', 'The Stolen Crown']] },
    { id: 'emberfall', name: 'Emberfall', tags: ['Islands', 'Volcanic', 'Danger'], theme: 'colour',
      blurb: 'Large volcanic islands of black rock, jungle and lava flows. Fire cults, ancient forges and a dragon that never sleeps.',
      opt: { W: 320, H: 220, seed: 3399, landType: 'islands', landPct: 0.36, climate: 0.22 }, volcanic: 3, realms: ['THE ASHEN DOMINION'], seas: ['Sea of Cinders'], capital: 'Forgehaven', features: { mountains: ['The Cinder Peaks'], forest: ['The Steaming Jungle'] }, 
      marks: [['volcano', 'Mount Embrax', 'volcanic'], ['dragon', 'The Molten Throne', 'volcanic'], ['dungeon', 'Forge of the Dwarf-Kings', 'mountains'], ['danger', 'Fire Cult Temple'], ['treasure', 'Heart of the Mountain']] },
    { id: 'verdant', name: 'The Verdant Reach', tags: ['Continent', 'Wild', 'Elves'], theme: 'colour',
      blurb: 'Endless ancient woods, misty marshes and hidden elven halls. Few roads, many secrets, and things that watch from the trees.',
      opt: { W: 320, H: 220, seed: 5524, landType: 'continent', landPct: 0.5, climate: 0.08 }, forest: 0.55, realms: ['THE ELDERWOOD'], seas: ['Mistwater Bay'], capital: 'Sylvaren', features: { forest: ['The Elderwood', 'Moonshadow Forest', 'The Tangle'], swamp: ['The Drowned Fen'], hills: ['The Barrow Hills'] }, 
      marks: [['shrine', 'The Heart Tree', 'ancient'], ['monster', 'Spider Hollow', 'ancient'], ['portal', 'Fey Crossing', 'forest'], ['danger', 'The Drowned Fen', 'swamp'], ['quest', 'The Silent Druid']] },
    { id: 'ardan', name: 'Ardan, the Great Land', tags: ['Large', 'Supercontinent', 'Epic'], theme: 'parchment',
      blurb: 'A huge supercontinent with every climate, from frozen peaks to southern deserts. Room for a whole campaign setting.',
      opt: { W: 480, H: 320, seed: 6060, landType: 'pangaea', landPct: 0.58, climate: 0, settlements: 34 }, realms: ['HIGH KINGDOM OF ARDAN', 'THE NORTHERN MARCHES', 'DUCHY OF SOLMERE'], seas: ['The Western Deep', 'Sea of Lanterns'], capital: 'Ardanhall', features: { mountains: ['The Dragonback Mountains', 'The Frostcrown Range'], desert: ['The Southern Waste'], forest: ['The Kingswood', 'Greywood'], swamp: ['The Black Mire'] }, 
      marks: [['dragon', 'Ashfang\'s Roost', 'mountains'], ['dungeon', 'Halls of the Lich', 'hills'], ['portal', 'The Shattered Gate'], ['treasure', 'Vault of the First King'], ['battle', 'Plain of Kings'], ['shrine', 'Standing Stones of Eld']] },
  ];

  // ---------- build ----------
  // ---------- automatic naming, shared by the prebuilt maps and the New World dialog ----------
  const boxes = (w) => { const { W, H } = w;
    const lblBox = (l) => { const wd = l.text.length * l.size * (l.style === 'region' ? 0.95 : 0.6); return [l.x - wd / 2, l.y - l.size * 0.7, l.x + wd / 2, l.y + l.size * 0.7]; };
    const stlBox = (st) => { const wd = Math.max(5, (st.name || '').length * 1.9 + 2) * (st.scale || 1); return [st.x - wd / 2, st.y - 3.5, st.x + wd / 2, st.y + 7.5]; };
    const hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
    const clearAt = (box) => box[0] > 2 && box[2] < W - 2 && box[1] > 2 && box[3] < H - 2 && !w.labels.some((l) => hit(box, lblBox(l))) && !w.settlements.some((st) => hit(box, stlBox(st)));
    return { lblBox, stlBox, hit, clearAt }; };
  const components = (w, test, minCells) => { const { W, H } = w, N = W * H; const seen = new Uint8Array(N); const out = [];
    for (let i0 = 0; i0 < N; i0++) { if (seen[i0] || !test(i0)) continue; const cells = [i0]; seen[i0] = 1;
      for (let k = 0; k < cells.length; k++) { const c = cells[k], cx = c % W, cy = (c / W) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const j = Y * W + X; if (!seen[j] && test(j)) { seen[j] = 1; cells.push(j); } } }
      if (cells.length >= minCells) out.push(cells); }
    return out.sort((a, b) => b.length - a.length); };
  // place a label as near the middle of a group of cells as it fits
  const placeIn = (w, cells, text, size, style, angle) => { const { W } = w; const { lblBox, clearAt } = boxes(w); let sx = 0, sy = 0; for (const c of cells) { sx += c % W; sy += (c / W) | 0; } sx /= cells.length; sy /= cells.length;
    const cand = cells.map((c) => [c % W, (c / W) | 0]).sort((a, b) => Math.hypot(a[0] - sx, a[1] - sy) - Math.hypot(b[0] - sx, b[1] - sy));
    for (let k = 0; k < cand.length && k < 4000; k += 2) { const [x, y] = cand[k]; const l = { x: x + 0.5, y: y + 0.5, text, size, style }; if (clearAt(lblBox(l))) { w.labels.push({ id: U.uid('lbl'), x: l.x, y: l.y, text, size, style, angle: angle || 0, color: '' }); return true; } }
    return false; };
  MA.Naming = {
    // continents and islands
    landmasses(w, r) { const { W, H } = w, N = W * H; const land = (i) => w.elev[i] > 0 && w.terrain[i] !== T.lake; let total = 0; for (let i = 0; i < N; i++) if (land(i)) total++; if (!total) return;
      const masses = components(w, land, Math.max(30, Math.round(N / 600))).slice(0, 8);
      masses.forEach((cells, k) => { const n = MA.names.place(r); const big = cells.length > total * 0.18; const mid = cells.length > total * 0.05;
        const text = big ? r.pick(['The Continent of ' + n, n, 'The Lands of ' + n]) : mid ? r.pick([n, 'The ' + n + ' Isle', 'Isle of ' + n]) : r.pick(['Isle of ' + n, n + ' Isle', n + ' Island']);
        let minX = W, maxX = 0; for (const c of cells) { const x = c % W; if (x < minX) minX = x; if (x > maxX) maxX = x; }
        const size = Math.round(U.clamp((maxX - minX) * 1.3 / Math.max(8, text.length), W / 120, big ? W / 50 : W / 75) * 10) / 10;
        placeIn(w, cells, text, size, 'place', 0); }); },
    // mountain ranges, forests, deserts, marshes, hills and tundra
    features(w, r, custom) { const { W, H } = w, N = W * H;
      // name the great mountain ranges, forests, deserts, marshes and ice fields
      const GROUPS = [
        ['mountains', [T.mountains, T.snow, T.cliffs, T.volcanic], (n) => r.pick(['The ' + n + ' Mountains', 'The ' + n + ' Peaks', 'The ' + n + ' Range', 'The ' + n + ' Crags'])],
        ['forest', [T.forest, T.ancient], (n) => r.pick([n + ' Wood', 'The ' + n + ' Forest', n + ' Weald', 'The ' + n + ' Woods'])],
        ['desert', [T.desert, T.dunes], (n) => r.pick(['The ' + n + ' Waste', n + ' Sands', 'The ' + n + ' Expanse'])],
        ['swamp', [T.swamp, T.marsh], (n) => r.pick([n + ' Fen', 'The ' + n + ' Mire', n + ' Marshes'])],
        ['hills', [T.hills], (n) => r.pick(['The ' + n + ' Hills', n + ' Downs', n + ' Highlands'])],
        ['tundra', [T.tundra], (n) => r.pick(['The ' + n + ' Barrens', n + ' Tundra', 'The ' + n + ' Steppe'])],
      ];
      const ROOTS = ['Grey', 'Raven', 'Wolf', 'Shadow', 'Storm', 'Iron', 'Silver', 'Thorn', 'Mist', 'Ash', 'Dusk', 'Frost', 'Gold', 'Elder', 'Bone', 'Wyrm', 'Whisper', 'Hollow', 'Black', 'Red', 'Sun', 'Moon', 'Star', 'Crow', 'Bramble', 'Ember', 'Gloom', 'Dragon', 'Giant', 'Witch', 'Serpent', 'Howling', 'Sorrow', 'Copper', 'Amber', 'Thunder', 'Falcon', 'Lantern', 'King\'s', 'Old Man\'s'];
      const rootsLeft = r.shuffle ? r.shuffle(ROOTS.slice()) : ROOTS.slice().sort(() => r() - 0.5); const fname = () => rootsLeft.length && r() < 0.75 ? rootsLeft.pop() : MA.names.place(r);
      const comp = new Int32Array(N).fill(-1); const minCells = Math.max(40, Math.round(N / 500)); const feats = [];
      GROUPS.forEach(([key, ts, namer], gi) => { const set = new Set(ts);
        for (let i0 = 0; i0 < N; i0++) { if (comp[i0] !== -1 || !set.has(w.terrain[i0]) || w.elev[i0] <= 0) continue; const cells = [i0]; comp[i0] = feats.length;
          for (let k = 0; k < cells.length; k++) { const c = cells[k], cx = c % W, cy = (c / W) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const j = Y * W + X; if (comp[j] === -1 && set.has(w.terrain[j]) && w.elev[j] > 0) { comp[j] = feats.length; cells.push(j); } } }
          feats.push({ key, namer, cells, gi }); } });
      custom = custom || {}; const usedNames = {};
      feats.filter((f) => f.cells.length >= minCells).sort((a, b) => b.cells.length - a.cells.length).slice(0, Math.round(N / 9000) + 5).forEach((f) => {
        const list = custom[f.key] || []; usedNames[f.key] = (usedNames[f.key] || 0); const text = list[usedNames[f.key]++] || f.namer(fname());
        let minX = W, maxX = 0; for (const c of f.cells) { const x = c % W; if (x < minX) minX = x; if (x > maxX) maxX = x; }
        const size = Math.round(U.clamp((maxX - minX) * 1.4 / Math.max(10, text.length), W / 105, W / 80) * 10) / 10;
        placeIn(w, f.cells, text, size, 'place', 0); });
    },
  };
  const near = (w, x, y, rad, test) => { for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w.W && Y < w.H && test(Y * w.W + X)) return true; } return false; };
  MA.Presets = {
    build(p) {
      const opt = Object.assign({ name: p.name }, p.opt); const w = MA.WorldGen.generate(opt); const r = U.rng((p.opt.seed * 7 + 13) >>> 0); const { W, H } = w; const N = W * H;
      w.settings.theme = p.theme || 'parchment';
      const land = (i) => w.elev[i] > 0 && w.terrain[i] !== T.lake;
      // flavour passes
      if (p.volcanic) { const peaks = []; for (let i = 0; i < N; i++) if (w.terrain[i] === T.mountains) peaks.push(i); peaks.sort((a, b) => w.elev[b] - w.elev[a]);
        const used = []; for (const c of peaks) { if (used.length >= p.volcanic) break; const cx = c % W, cy = (c / W) | 0; if (used.some((u) => Math.hypot(u[0] - cx, u[1] - cy) < 30)) continue; used.push([cx, cy]); const rad = 4 + r.int(0, 2);
          for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) { const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const i = Y * W + X; if (land(i) && dx * dx + dy * dy <= rad * rad * (0.7 + r() * 0.5)) w.terrain[i] = T.volcanic; } } }
      if (p.forest) { const nz = U.makeNoise(p.opt.seed + 9); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!land(i)) continue; const t = w.terrain[i]; if (t === T.mountains || t === T.snow || t === T.lake || t === T.beach || t === T.cliffs || t === T.farmland) continue; const v = nz.fbm(x / W * 6, y / H * 6, 3); if (v > 0.35 - p.forest) w.terrain[i] = v > 0.5 - p.forest * 0.5 ? T.ancient : (v < 0.4 - p.forest && t !== T.swamp ? T.marsh : T.forest); } }
      if (p.desert) { const nz = U.makeNoise(p.opt.seed + 21); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!land(i)) continue; const t = w.terrain[i]; if (t === T.mountains || t === T.snow || t === T.lake || t === T.beach || t === T.cliffs || t === T.volcanic) continue; const v = nz.fbm(x / W * 5, y / H * 5, 3) + (y / H - 0.5) * 0.25; if (v > 0.32 - p.desert) w.terrain[i] = v > 0.62 - p.desert * 0.5 ? T.dunes : T.desert; else if (t === T.forest || t === T.ancient || t === T.swamp || t === T.marsh) w.terrain[i] = r() < 0.5 ? T.plains : T.grass; } }
      // names
      const regions = w.labels.filter((l) => l.style === 'region'), seas = w.labels.filter((l) => l.style === 'water');
      (p.realms || []).forEach((n, k) => { if (regions[k]) regions[k].text = n; });
      (p.seas || []).forEach((n, k) => { if (seas[k]) seas[k].text = n; });
      if (p.capital) { const cap = w.settlements.find((s) => s.type === 'city' || s.type === 'fortified') || w.settlements[0]; if (cap) { cap.name = p.capital; cap.type = cap.type === 'fortified' ? 'fortified' : 'city'; cap.notes = 'Capital of the realm.'; } }
      // make sure every listed realm and sea has a label
      const far = (x, y, d) => !w.labels.some((l) => Math.hypot(l.x - x, l.y - y) < d) && !w.settlements.some((st) => Math.hypot(st.x - x, st.y - y) < 4);
      const lblBox = (l) => { const wd = l.text.length * l.size * (l.style === 'region' ? 0.95 : 0.6); return [l.x - wd / 2, l.y - l.size * 0.7, l.x + wd / 2, l.y + l.size * 0.7]; };
      const stlBox = (st) => { const wd = Math.max(5, st.name.length * 1.9 + 2) * (st.scale || 1); return [st.x - wd / 2, st.y - 3.5, st.x + wd / 2, st.y + 7.5]; };
      const hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
      const clearAt = (box) => box[0] > 2 && box[2] < W - 2 && box[1] > 2 && box[3] < H - 2 && !w.labels.some((l) => hit(box, lblBox(l))) && !w.settlements.some((st) => hit(box, stlBox(st)));
      const depth = (i, rad, test) => { const x = i % W, y = (i / W) | 0; return !near(w, x, y, rad, (j) => !test(j)); };
      const addLbl = (text, style, test, rad, size) => { for (let t = 0; t < 3000; t++) { const x = r.int(Math.round(W * 0.12), Math.round(W * 0.88)), y = r.int(Math.round(H * 0.1), Math.round(H * 0.9)), i = y * W + x; if (!test(i) || !depth(i, rad, test) || !far(x, y, W / 5)) continue; w.labels.push({ id: U.uid('lbl'), x, y, text, size, style, angle: (r() - 0.5) * 0.18, color: '' }); return true; } return false; };
      (p.realms || []).slice(regions.length).forEach((n) => addLbl(n, 'region', land, 5, Math.round(Math.max(4, W / 55) * 10) / 10));
      (p.seas || []).slice(seas.length).forEach((n) => addLbl(n, 'water', (i) => w.elev[i] <= 0, 7, Math.round(Math.max(3, W / 75) * 10) / 10));
      // nudge realm and sea names off any settlement they cover
      for (const l of w.labels) { const others = () => w.labels.filter((o) => o !== l); const ok = (b) => !w.settlements.some((st) => hit(b, stlBox(st))) && !others().some((o) => hit(b, lblBox(o)));
        if (ok(lblBox(l))) continue; const ox = l.x, oy = l.y; let done = false;
        for (let d = 1; d <= 16 && !done; d++) for (const [dx, dy] of [[0, -d], [0, d], [-d, 0], [d, 0], [-d, -d], [d, -d], [-d, d], [d, d]]) { l.x = ox + dx; l.y = oy + dy; const b = lblBox(l); if (b[0] > 1 && b[2] < W - 1 && b[1] > 1 && b[3] < H - 1 && ok(b)) { done = true; break; } }
        if (!done) { l.x = ox; l.y = oy; } }
      MA.Naming.features(w, r, p.features);
      // a line of lore for every settlement
      const LORE = { village: ['A quiet hamlet of farmers and shepherds.', 'Smoke curls from a dozen thatched roofs.', 'The villagers distrust strangers.'], farming: ['Golden fields feed half the realm.', 'Harvest festivals here are legendary.'], town: ['A busy market town on the crossroads.', 'Known for its ale and its gossip.', 'A guild town with a stern mayor.'],
        city: ['A great walled city of merchants and nobles.', 'Spires, slums and secrets.'], fortified: ['A fortress city that has never fallen.', 'Its walls bristle with ballistae.'], castle: ['Seat of a proud and ancient house.', 'A border keep watching the wilds.'], port: ['Ships from every shore crowd its docks.', 'Smugglers and sailors fill its taverns.'],
        mining: ['Dwarven-cut shafts run deep below.', 'Iron and silver flow from its mines.'], monastery: ['Monks guard a library of forbidden lore.'], ruins: ['Only broken stones remain.'], camp: ['A rough camp that moves with the seasons.'] };
      for (const st of w.settlements) if (!st.notes) st.notes = r.pick(LORE[st.type] || LORE.town);
      // landmarks on a matching spot, away from settlements and each other
      const want = { mountains: (i) => w.terrain[i] === T.mountains, hills: (i) => w.terrain[i] === T.hills, forest: (i) => w.terrain[i] === T.forest || w.terrain[i] === T.ancient, ancient: (i) => w.terrain[i] === T.ancient,
        snow: (i) => w.terrain[i] === T.snow || w.terrain[i] === T.tundra, desert: (i) => w.terrain[i] === T.desert, dunes: (i) => w.terrain[i] === T.dunes || w.terrain[i] === T.desert, swamp: (i) => w.terrain[i] === T.swamp || w.terrain[i] === T.marsh,
        volcanic: (i) => w.terrain[i] === T.volcanic, sea: (i) => w.elev[i] <= 0 && w.elev[i] > -40, coast: null, any: land };
      const placed = [];
      for (const [type, name, where] of p.marks || []) {
        let best = null; for (let t = 0; t < 4000 && !best; t++) { const x = r.int(3, W - 4), y = r.int(3, H - 4), i = y * W + x; const k = where || 'any';
          let ok = k === 'coast' ? land(i) && near(w, x, y, 1, (j) => w.elev[j] <= 0) : k === 'sea' ? want.sea(i) && near(w, x, y, 3, land) : (want[k] || land)(i);
          if (t > 2500 && !ok) ok = land(i); if (!ok) continue;
          if (w.settlements.some((s) => Math.hypot(s.x - x, s.y - y) < 6) || w.labels.some((l) => hit([x - 2, y - 4, x + 2, y + 1], lblBox(l))) || placed.some((m) => Math.hypot(m.x - x, m.y - y) < 10)) continue; best = { x: x + 0.5, y: y + 0.5 }; }
        if (best) { const m = { id: U.uid('mk'), type, name, x: best.x, y: best.y, notes: '', color: type === 'treasure' ? '#a07a10' : type === 'portal' || type === 'shrine' ? '#5a3a8a' : '#8b1a1a', hidden: type === 'treasure' }; w.markers.push(m); placed.push(m); }
      }
      // the capital stands out, and the great cities come with their towns already built
      w.towns = w.towns || {}; const cap = p.capital && w.settlements.find((st) => st.name === p.capital); if (cap) { cap.icon = 'crown'; cap.scale = 1.35; cap.color = '#7a1f1f'; }
      for (const st of w.settlements) { if (st !== cap && st.type !== 'city' && st.type !== 'fortified') continue; try { const town = MA.TownGen.generate(st, U.hashStr(st.id) ^ (w.seed >>> 0), { worldRef: w }); st.townId = town.id; w.towns[town.id] = town; } catch (e) { console.warn(e); } }
      w.name = p.name; w.preset = p.id; return w;
    },
    thumb(p) { return 'assets/presets/' + p.id + '.jpg'; },
    // live thumbnail when no pre-rendered one exists
    liveThumb(p) { const w = this.build(p); const R = new MA.WorldRenderer(w, { maxPx: 640 }); const c = document.createElement('canvas'); c.width = 360; c.height = Math.round(360 * w.H / w.W); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(R.sheet, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.82); },

    // ---------- gallery ----------
    gallery() {
      const body = h('div', { class: 'pg' }); body.appendChild(h('p', { class: 'pg-intro' }, 'Start from a ready-made world. Open it as it is, or customise it in the Map Wizard: reshape the coast, repaint terrain and move or rename every place.'));
      if (MA.RealWorlds) body.appendChild(h('p', { class: 'pg-intro' }, 'Or base your world on a real country: ', h('button', { class: 'btn', html: MA.icon.svg('world') + ' Real-world maps…', onclick: () => { closeFn && closeFn(null); MA.RealWorlds.gallery(); } })));
      const grid = h('div', { class: 'pg-grid' }); body.appendChild(grid); let closeFn = null;
      for (const p of MA.PRESETS) {
        const img = h('img', { class: 'pg-img', alt: p.name }); img.onerror = () => { img.onerror = null; setTimeout(() => { img.src = this.liveThumb(p); }, 30); }; img.src = this.thumb(p);
        grid.appendChild(h('div', { class: 'pg-card' }, h('div', { class: 'pg-thumb' }, img, h('div', { class: 'pg-tags' }, ...p.tags.map((t) => h('span', {}, t)))),
          h('div', { class: 'pg-body' }, h('div', { class: 'pg-name' }, p.name), h('p', { class: 'pg-blurb' }, p.blurb),
            h('div', { class: 'pg-btns' }, h('button', { class: 'btn primary', html: MA.icon.svg('scroll-unfurled') + ' Open', onclick: () => closeFn && closeFn({ p, mode: 'open' }) }), h('button', { class: 'btn', html: MA.icon.svg('quill') + ' Customise', title: 'Open this map in the Map Wizard to reshape and rename it', onclick: () => closeFn && closeFn({ p, mode: 'wizard' }) })))));
      }
      MA.dom.modal({ title: 'Prebuilt Maps', body, wide: true, buttons: [{ label: 'Close', value: null }], onOpen: (box, close) => { closeFn = close; box.classList.add('pg-modal'); } }).then((res) => res && this.use(res.p, res.mode));
    },
    async use(p, mode) {
      const app = MA.app; const ld = h('div', { class: 'pg-busy', html: `<div class="wz-spin">${MA.icon.svg('compass')}</div><div>Unrolling ${U.esc(p.name)}…</div>` }); document.body.appendChild(ld); await new Promise((r) => setTimeout(r, 40));
      try { const w = this.build(p);
        if (mode === 'wizard') { MA.wizard.openFromWorld(w); }
        else { if (app.dirty) await app.saveNow(); app.setWorld(w); await app.saveNow(); MA.dom.toast(`"${p.name}" is ready and saved as your own copy. Double-click a settlement to design its town.`, 'info', 4200); }
      } catch (e) { console.error(e); MA.dom.toast('Could not build that map: ' + e.message, 'warn'); }
      ld.remove();
    },
  };
})(window.MA);
