/* D&D Map Builder - world map extras: armies, bridges & fords at road/river crossings, and docks.
   They are stored as world markers (type army / bridge / ford / dock) so moving, undo, layers, search and saving all work as before. */
'use strict';
(function (MA) {
  const U = MA.util, G = MA.geom, D = MA.draw, { h } = MA.dom;

  Object.assign(MA.MARKERS, {
    army: { name: 'Army', icon: 'crossed-swords', special: true }, bridge: { name: 'Bridge', icon: 'stone-bridge', special: true },
    ford: { name: 'Ford', icon: 'boot-prints', special: true }, dock: { name: 'Dock', icon: 'wooden-pier', special: true },
  });
  const ic = (n, f) => ((window.GAME_ICONS || {})[n] ? n : f);

  // ---------- armies ----------
  // troop types with D&D flavour. icon falls back if an icon is missing.
  const UNITS = {
    militia: ['Militia Levy', 'farmer'], footmen: ['Human Footmen', 'checked-shield'], pikemen: ['Pikemen', 'pikeman'], longbow: ['Longbowmen', 'bowman'], crossbow: ['Crossbowmen', 'crossbow'], knights: ['Knights', 'mounted-knight'], lightcav: ['Light Cavalry', 'cavalry'], paladins: ['Paladins', 'visored-helm'], clerics: ['Battle Clerics', 'sun-priest'], mages: ['War Mages', 'wizard-face'],
    elf_archers: ['Elven Archers', 'archer'], bladesingers: ['Elven Bladesingers', 'woman-elf-face'], elf_scouts: ['Elven Scouts', 'elf-helmet'], dwarf_shield: ['Dwarven Shieldwall', 'dwarf-face'], ironbreakers: ['Dwarven Ironbreakers', 'dwarf-king'], gnome_eng: ['Gnome Engineers', 'cog'], halfling: ['Halfling Slingers', 'meeple'],
    barbarians: ['Barbarian Raiders', 'barbarian'], berserkers: ['Northlander Berserkers', 'viking-head'], sellswords: ['Sellswords', 'swordwoman'], griffons: ['Griffon Riders', 'griffin-symbol'], elephants: ['War Elephants', 'elephant'], chariots: ['Chariots', 'chariot'],
    orcs: ['Orc Warriors', 'orc-head'], goblins: ['Goblin Skirmishers', 'goblin-head'], hobgoblins: ['Hobgoblin Legionaries', 'barbute'], ogres: ['Ogres', 'ogre'], trolls: ['Trolls', 'troll'], giants: ['Giants', 'giant'], wolves: ['Dire Wolves', 'wolf-head'], wyverns: ['Wyverns', 'wyvern'], dragon: ['Dragon', 'dragon-head'],
    skeletons: ['Skeleton Legion', 'skeleton'], zombies: ['Zombie Horde', 'mummy-head'], wraiths: ['Wraiths', 'ghost'], necromancers: ['Necromancers', 'warlock-hood'], cultists: ['Cultists', 'cowled'],
    catapults: ['Catapults', 'catapult'], trebuchets: ['Trebuchets', 'trebuchet'], siege_towers: ['Siege Towers', 'siege-tower'],
  };
  const UNIT_GROUPS = [['Human realms', ['militia', 'footmen', 'pikemen', 'longbow', 'crossbow', 'knights', 'lightcav', 'paladins', 'clerics', 'mages']], ['Elves, dwarves & small folk', ['elf_archers', 'bladesingers', 'elf_scouts', 'dwarf_shield', 'ironbreakers', 'gnome_eng', 'halfling']], ['Raiders & mercenaries', ['barbarians', 'berserkers', 'sellswords', 'griffons', 'elephants', 'chariots']], ['Monstrous', ['orcs', 'goblins', 'hobgoblins', 'ogres', 'trolls', 'giants', 'wolves', 'wyverns', 'dragon']], ['Undead & cults', ['skeletons', 'zombies', 'wraiths', 'necromancers', 'cultists']], ['Siege engines', ['catapults', 'trebuchets', 'siege_towers']]];
  const PRESETS = {
    kingdom: { name: 'Kingdom Host', label: 'Kingdom Host', icon: 'knight-banner', color: '#2f5f9a', faction: 'The Crown', units: [['footmen', 600], ['longbow', 250], ['knights', 80], ['clerics', 20]], cmd: [['black-knight-helm', 'Lord-Commander'], ['visored-helm', 'Knight-Captain'], ['sun-priest', 'Battle Priest']] },
    elves: { name: 'Elven Warband', label: 'Elven Warband', icon: 'archer', color: '#3f7a4a', faction: 'The Sylvan Court', units: [['elf_archers', 300], ['bladesingers', 60], ['elf_scouts', 80], ['mages', 12]], cmd: [['woman-elf-face', 'Elven General'], ['elf-helmet', 'Warden of the Wood']] },
    dwarves: { name: 'Dwarven Legion', label: 'Dwarven Legion', icon: 'dwarf-king', color: '#8a5a2a', faction: 'The Mountain Halls', units: [['dwarf_shield', 450], ['ironbreakers', 90], ['crossbow', 150], ['gnome_eng', 25], ['catapults', 4]], cmd: [['dwarf-king', 'Thane'], ['dwarf-face', 'Runepriest']] },
    orcs: { name: 'Orc Horde', label: 'Orc Horde', icon: 'orc-head', color: '#6a7a2a', faction: 'The Bloodtusk Clans', units: [['orcs', 700], ['goblins', 500], ['hobgoblins', 120], ['ogres', 12], ['wolves', 60]], cmd: [['orc-head', 'Warchief'], ['goblin-head', 'Goblin Boss'], ['tribal-mask', 'Shaman']] },
    undead: { name: 'Undead Legion', label: 'Undead Legion', icon: 'skeleton', color: '#4a3a5a', faction: 'The Lich Lord', units: [['skeletons', 900], ['zombies', 500], ['wraiths', 25], ['necromancers', 4]], cmd: [['crowned-skull', 'Lich'], ['warlock-hood', 'Necromancer'], ['vampire-dracula', 'Vampire Knight']] },
    mercs: { name: 'Mercenary Company', label: 'Mercenaries', icon: 'swordwoman', color: '#8a2a2a', faction: 'Sell-swords for hire', units: [['sellswords', 220], ['crossbow', 80], ['lightcav', 40]], cmd: [['swordwoman', 'Captain'], ['bandit', 'Quartermaster']] },
    barbarians: { name: 'Barbarian Raiders', label: 'Barbarians', icon: 'barbarian', color: '#7a3a1a', faction: 'The Northern Clans', units: [['barbarians', 350], ['berserkers', 100], ['wolves', 30]], cmd: [['viking-head', 'Jarl'], ['barbarian', 'Champion']] },
    custom: { name: 'New Army', label: 'Custom Army', icon: 'rally-the-troops', color: '#8b1a1a', faction: '', units: [], cmd: [] },
  };
  const ORC = ['Grukk', 'Mozgob', 'Ushnar', 'Krag', 'Thrakka', 'Gorbag', 'Durz', 'Yazgash', 'Snaga', 'Bolg'];
  const DREAD = ['Vexilor', 'Morthis', 'Sablewyn', 'Kazrath', 'Ulthane', 'Nerezza'];
  const STATUS = [['marching', 'On the march'], ['camped', 'Encamped'], ['besieging', 'Besieging'], ['garrison', 'In garrison'], ['battle', 'In battle'], ['routed', 'Routed / scattered']];
  const sizeName = (n) => n < 50 ? 'Patrol' : n < 250 ? 'Company' : n < 1000 ? 'Battalion' : n < 5000 ? 'Legion' : 'Grand Host';
  const total = (m) => (m.units || []).reduce((a, u) => a + (+u.count || 0), 0);
  const commander = (icon, role, preset, r) => { const mon = MA.NPCS && MA.NPCS.isMonster(icon); const name = /orc|goblin|tribal/.test(icon) ? r.pick(ORC) + ' ' + r.pick(['the Cruel', 'Skullsplitter', 'Ironjaw', 'the Red']) : mon || preset === 'undead' ? r.pick(DREAD) + ' ' + r.pick(['the Undying', 'the Pale', 'of the Black Tower']) : MA.names.person(r); return { name, role, icon: ic(icon, 'meeple'), notes: '' }; };

  function newArmy(preset, wx, wy) {
    const P = PRESETS[preset] || PRESETS.custom; const r = U.rng((Math.random() * 1e9) | 0);
    const name = preset === 'custom' ? 'New Army' : r.pick(['The ', 'The ', '']) + r.pick({ kingdom: ['Royal Host', 'King\'s Vanguard', 'Silver Lances', 'Order of the Dawn'], elves: ['Moonblade Host', 'Wardens of the Wood', 'Starleaf Warband'], dwarves: ['Ironhold Legion', 'Anvil Guard', 'Deepdelve Shieldwall'], orcs: ['Bloodtusk Horde', 'Skullcrusher Warband', 'Black Fang Horde'], undead: ['Legion of the Grave', 'Pale Host', 'Bone Tide'], mercs: ['Gilded Blades', 'Red Company', 'Wolfshead Free Company'], barbarians: ['Frostborn Raiders', 'Clan of the Bear', 'Storm Reavers'] }[preset] || ['Host']);
    return { id: U.uid('mk'), type: 'army', name, x: wx, y: wy, notes: '', color: P.color, hidden: false, icon: ic(P.icon, 'crossed-swords'), faction: P.faction, status: 'marching', preset,
      units: P.units.map(([t, c]) => ({ type: t, count: c })), commanders: P.cmd.map(([i, role]) => commander(i, role, preset, r)) };
  }

  // ---------- crossings ----------
  // Uses the river exactly as it is drawn (bends and width), so a bridge lands on the water you see.
  const riverPts = (ln) => (MA.Water ? MA.Water.riverPath(ln) : D.smoothPts(ln.points));
  const riverW = (ln, t) => (MA.Water ? MA.Water.riverWidth(ln) * MA.Water.riverShare(ln, t) : MA.WORLD_LINES.river.width * (ln.width || 1) * (0.25 + 0.75 * t));
  const isRoad = (l) => l.kind === 'road' || l.kind === 'trail';
  const boxed = (ln, pts) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; } return { ln, pts, x0, y0, x1, y1 }; };
  // a number that changes whenever a road or river does, so the crossings are only worked out again when they need to be
  const lineSig = (w) => { let n = w.lines.length; for (const l of w.lines) { const river = l.kind === 'river'; if (!river && !isRoad(l)) continue; n = (n * 1.0007 + l.points.length + (l.width || 1) * 3 + (river ? 0.5 + (l.taper == null ? 0.25 : +l.taper) + (l.meander === false ? 2 : 0) + (l.link ? 5 : 0) + (l.channelOf ? 9 : 0) : 0)) % 1e9; for (const p of l.points) n = (n * 1.0000117 + p[0] * 3.1 + p[1] * 7.7) % 1e9; } return n; };
  let xCache = null;
  function allCrossings(w) {
    const sig = lineSig(w); if (xCache && xCache.w === w && xCache.lines === w.lines && xCache.sig === sig) return xCache.out;
    const out = []; const usable = w.lines.filter((l) => l.points && l.points.length > 1); const rivers = usable.filter((l) => l.kind === 'river').map((l) => boxed(l, riverPts(l))), roads = usable.filter(isRoad).map((l) => boxed(l, D.smoothPts(l.points)));
    for (const R of rivers) for (const A of roads) {
      if (A.x0 > R.x1 || A.x1 < R.x0 || A.y0 > R.y1 || A.y1 < R.y0) continue; const dp = A.pts, rp = R.pts;
      for (let i = 1; i < dp.length; i++) {
        const a = dp[i - 1], b = dp[i]; const ax0 = Math.min(a[0], b[0]), ax1 = Math.max(a[0], b[0]), ay0 = Math.min(a[1], b[1]), ay1 = Math.max(a[1], b[1]); if (ax0 > R.x1 || ax1 < R.x0 || ay0 > R.y1 || ay1 < R.y0) continue;
        for (let j = 1; j < rp.length; j++) { const c = rp[j - 1], d = rp[j]; if ((c[0] < ax0 && d[0] < ax0) || (c[0] > ax1 && d[0] > ax1) || (c[1] < ay0 && d[1] < ay0) || (c[1] > ay1 && d[1] > ay1)) continue; const X = G.segIntersect(a, b, c, d); if (X) out.push({ x: X[0], y: X[1], angle: Math.atan2(b[1] - a[1], b[0] - a[0]), t: j / (rp.length - 1), road: A.ln, river: R.ln }); }
      }
    }
    xCache = { w, lines: w.lines, sig, out }; return out;
  }
  function crossings(w) { // road/trail x river intersections not yet covered by a bridge or ford
    const done = w.markers.filter((m) => m.type === 'bridge' || m.type === 'ford');
    return allCrossings(w).map((c) => Object.assign({ riverW: riverW(c.river, c.t) }, c)).filter((c) => !done.some((m) => Math.hypot(m.x - c.x, m.y - c.y) < Math.max(0.6, c.riverW * 1.2)));
  }

  // small floating menu at a screen point
  function menu(sx, sy, title, items) {
    document.querySelectorAll('.wx-menu').forEach((e) => e.remove()); const st = document.getElementById('stage') || document.body; const r = st.getBoundingClientRect();
    const box = h('div', { class: 'wx-menu', style: { position: 'absolute', left: Math.min(sx, r.width - 200) + 'px', top: Math.min(sy + 8, r.height - 140) + 'px', zIndex: 40, background: 'linear-gradient(#f8eed4,#ead8ae)', border: '2px solid #5a3b22', borderRadius: '6px', boxShadow: '0 8px 24px rgba(0,0,0,.5)', padding: '6px', minWidth: '180px', fontFamily: 'var(--serif)' } });
    box.appendChild(h('div', { style: { fontFamily: 'var(--title)', fontSize: '12px', letterSpacing: '.05em', color: '#5b4630', padding: '2px 6px 6px' } }, title));
    for (const it of items) box.appendChild(h('button', { class: 'btn', style: { display: 'flex', width: '100%', margin: '2px 0', alignItems: 'center', gap: '6px' }, html: MA.icon.svg(it.icon) + ' ' + U.esc(it.label), onclick: () => { box.remove(); it.action(); } }));
    box.appendChild(h('button', { class: 'btn', style: { width: '100%', margin: '2px 0' }, onclick: () => box.remove() }, 'Cancel'));
    st.appendChild(box); const off = (e) => { if (!box.contains(e.target)) { box.remove(); document.removeEventListener('mousedown', off, true); } }; setTimeout(() => document.addEventListener('mousedown', off, true), 0);
  }

  // nearest water direction from a land point (for docks)
  function waterAngle(w, x, y) { let best = null; for (let r = 1; r <= 8 && !best; r++) for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; const xi = Math.round(x + Math.cos(a) * r), yi = Math.round(y + Math.sin(a) * r); if (xi < 0 || yi < 0 || xi >= w.W || yi >= w.H) continue; if (w.elev[yi * w.W + xi] <= 0) { best = a; break; } } return best == null ? 0 : best; }

  const WX = MA.WorldExtras = {
    UNITS, UNIT_GROUPS, PRESETS, allCrossings, riverW, isSpecial: (m) => !!(m && (MA.MARKERS[m.type] || {}).special), total, sizeName,
    toolSections(ed) {
      return [
        { title: 'Armies', items: Object.entries(PRESETS).map(([k, p]) => ({ id: 'army:' + k, label: p.label, icon: ic(p.icon, 'crossed-swords'), draggable: true, hint: 'Click the map to muster ' + (k === 'custom' ? 'an empty army you build yourself' : 'a ' + p.label.toLowerCase()) + '. Then set its name, banner, troops and commanders on the right.' })) },
        { title: 'Bridges, Fords & Docks', items: [
          { id: 'marker:bridge', label: 'Bridge', icon: 'stone-bridge', draggable: true, hint: 'Click to place a bridge. Tip: with the Select tool, click where a road or trail crosses a river to add a bridge or ford lined up for you.' },
          { id: 'marker:ford', label: 'Ford', icon: 'boot-prints', draggable: true, hint: 'Click to place a shallow ford. Tip: with the Select tool, click a road/river crossing.' },
          { id: 'marker:dock', label: 'Dock', icon: 'wooden-pier', draggable: true, hint: 'Click on the shore to place a dock. It points out to the nearest water; change its size, length and style on the right.' },
        ] },
      ];
    },
    // defaults for a freshly placed special marker
    init(m, ed) {
      const w = ed.world;
      if (m.type === 'bridge' || m.type === 'ford') { const c = crossings(w).concat([]).sort((a, b) => Math.hypot(a.x - m.x, a.y - m.y) - Math.hypot(b.x - m.x, b.y - m.y))[0]; const near = c && Math.hypot(c.x - m.x, c.y - m.y) < 3;
        if (near) { m.x = c.x; m.y = c.y; } m.angle = near ? c.angle : 0; m.length = near ? +(Math.max(1.2, c.riverW * 3)).toFixed(2) : 1.4; m.width = m.type === 'ford' ? +(Math.max(0.6, (near ? c.riverW : 0.5) * 1.4)).toFixed(2) : 0.42; m.style = m.type === 'ford' ? 'stones' : 'stone'; m.name = m.type === 'ford' ? 'Ford' : 'Bridge'; m.notes = ''; }
      if (m.type === 'dock') { m.angle = waterAngle(w, m.x, m.y); m.size = 'pier'; m.length = 2; m.width = 0.35; m.style = 'wood'; m.ships = 1; m.name = 'Dock'; m.notes = ''; }
      return m;
    },
    // troops: how many soldiers, or nothing for the usual number
    placeArmy(ed, preset, wx, wy, troops) {
      const w = ed.world, W = MA.War; if (wx < 0 || wy < 0 || wx > w.W || wy > w.H) return null; ed.checkpoint(); const m = newArmy(preset, wx, wy), n = total(m); if (troops && n) m.units.forEach((u) => { u.count = Math.max(1, Math.round(u.count * troops / n)); });
      // hordes and the undead always fight for their own; others have no realm until they are given one, unless theirs is on this map
      if (!W.looksEvil(m) && !W.realms(w)[W.keyOf(m.faction)]) m.faction = '';
      w.markers.push(m); const s = !W.looksEvil(m) && w.settlements.find((q) => Math.hypot(q.x - wx, q.y - wy) < 1.2 && !(MA.isCaveSettlement && MA.isCaveSettlement(q))); if (s) { W.setHome(w, m, s); m.x = s.x; m.y = s.y; m.status = 'garrison'; } // dropped on a settlement: it belongs there
      ed.app.changed(); ed.select({ type: 'marker', id: m.id }); return m;
    },
    addCrossing(ed, c, type) { ed.checkpoint(); const m = { id: U.uid('mk'), type, name: type === 'ford' ? 'Ford' : 'Bridge', x: c.x, y: c.y, notes: '', color: '#8b1a1a', hidden: false }; WX.init(m, ed); ed.world.markers.push(m); ed.app.changed(); ed.select({ type: 'marker', id: m.id }); MA.dom.toast((type === 'ford' ? 'Ford' : 'Bridge') + ' added. Adjust its size and style on the right.'); },
    // select tool clicked: offer a bridge or ford when the click is on an open road/river crossing
    crossingClick(ed, wx, wy, sx, sy) {
      if (!ed.layers.roads || !ed.layers.rivers) return false; const z = ed.view.cam.z; const c = crossings(ed.world).find((q) => Math.hypot(q.x - wx, q.y - wy) < Math.max(10 / z, q.riverW * 0.9)); if (!c) return false;
      menu(sx, sy, ((c.road.name || (c.road.kind === 'trail' ? 'Trail' : 'Road')) + ' crosses ' + (c.river.name || 'a river')).toUpperCase(), [{ label: 'Add a bridge', icon: 'stone-bridge', action: () => WX.addCrossing(ed, c, 'bridge') }, { label: 'Add a ford', icon: 'boot-prints', action: () => WX.addCrossing(ed, c, 'ford') }]);
      return true;
    },
    overlay(ctx, ed, z) { // hint rings on open crossings while the Select tool is active
      if (ed.tool !== 'select' || z < 4 || !ed.layers.roads || !ed.layers.rivers) return; const cs = crossings(ed.world); if (!cs.length) return; ctx.save(); ctx.setLineDash([3 / z, 3 / z]); ctx.lineWidth = 1.5 / z; ctx.strokeStyle = 'rgba(139,26,26,0.85)';
      for (const c of cs) { ctx.beginPath(); ctx.arc(c.x, c.y, Math.max(7 / z, c.riverW * 0.8), 0, 7); ctx.stroke(); } ctx.restore();
    },
    hit(m, wx, wy, z) {
      if (m.type === 'army') { const s = WX.armySize(m, z); return Math.abs(wx - m.x) < s * 0.6 && wy < m.y + 3 / z && wy > m.y - s * 1.6; }
      const [lx, ly] = G.toLocal(wx, wy, { x: m.x, y: m.y, rot: m.angle || 0 }); const L = Math.max(m.length || 1, 14 / z), W = Math.max(m.width || 0.3, 8 / z);
      if (m.type === 'dock') return lx > -W && lx < L + W && Math.abs(ly) < Math.max(W, (m.size === 'harbour' ? L * 0.5 : W)); return Math.abs(lx) < L / 2 + 2 / z && Math.abs(ly) < W / 2 + 3 / z;
    },
    armySize(m, z) { return (26 + Math.min(16, Math.log10(Math.max(10, total(m))) * 4)) * MA.iconK(null, m) / z; },
    drawMarker(ctx, m, th, z, ed, exporting) {
      if (!WX.isSpecial(m)) return false; const sel = ed.sel && ed.sel.id === m.id && !exporting; ctx.save(); if (m.hidden) ctx.globalAlpha = 0.55;
      if (m.type === 'army') {
        const s = WX.armySize(m, z); const col = m.color || '#8b1a1a'; const x = m.x, y = m.y; const fw = s * 0.95, fh = s * 0.75, top = y - s * 1.5;
        ctx.strokeStyle = '#2a1d10'; ctx.lineWidth = Math.max(1 / z, s * 0.06); ctx.beginPath(); ctx.moveTo(x - fw / 2, y); ctx.lineTo(x - fw / 2, top - s * 0.1); ctx.stroke();
        ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x - fw / 2, top); ctx.lineTo(x + fw / 2, top); ctx.lineTo(x + fw / 2, top + fh); ctx.lineTo(x, top + fh * 0.82); ctx.lineTo(x - fw / 2, top + fh); ctx.closePath(); ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 4; ctx.fill(); ctx.shadowBlur = 0; ctx.lineWidth = Math.max(0.8 / z, s * 0.04); ctx.stroke();
        MA.icon.draw(ctx, m.icon || 'crossed-swords', x, top + fh * 0.45, fh * 0.62, '#f8efd8');
        const n = total(m); const lbl = n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(n); ctx.font = `700 ${s * 0.36}px Cinzel, serif`; const tw = ctx.measureText(lbl).width + s * 0.2; ctx.fillStyle = '#f6ecd2'; ctx.fillRect(x - tw / 2, y - s * 0.42, tw, s * 0.44); ctx.strokeRect(x - tw / 2, y - s * 0.42, tw, s * 0.44); ctx.fillStyle = '#2a1d10'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(lbl, x, y - s * 0.2);
        if (sel) { ctx.strokeStyle = '#d4a017'; ctx.lineWidth = 2.5 / z; ctx.strokeRect(x - fw / 2 - 4 / z, top - 4 / z, fw + 8 / z, s * 1.5 + 6 / z); }
        if (z > 4 || sel) D.text(ctx, m.name, x, y + 9 / z, { turn: m, up: s * 1.65, aside: s * 0.6, mid: y - s * 0.8, size: 12 / z, font: 'MedievalSharp', color: th.ink, halo: th.labelHalo });
        ctx.restore(); return true;
      }
      const L = Math.max(m.length || 1, 14 / z), W = Math.max(m.width || 0.3, 5 / z); ctx.translate(m.x, m.y); ctx.rotate(m.angle || 0); const lw = Math.max(0.6 / z, W * 0.08);
      if (m.type === 'bridge') {
        const stone = m.style === 'stone', rope = m.style === 'rope'; ctx.fillStyle = m.color && m.color !== '#8b1a1a' ? m.color : stone ? '#b3aa98' : rope ? '#b08a5a' : '#8c6a46'; ctx.strokeStyle = '#2a1d10'; ctx.lineWidth = lw;
        if (stone) { ctx.fillRect(-L / 2, -W / 2, L, W); ctx.strokeRect(-L / 2, -W / 2, L, W); ctx.beginPath(); for (let k = 1; k < 4; k++) { const xx = -L / 2 + L * k / 4; ctx.moveTo(xx, -W / 2); ctx.lineTo(xx, -W / 2 - W * 0.25); ctx.moveTo(xx, W / 2); ctx.lineTo(xx, W / 2 + W * 0.25); } ctx.stroke(); }
        else { ctx.fillRect(-L / 2, -W / 2, L, W); ctx.strokeStyle = 'rgba(40,25,10,0.6)'; ctx.lineWidth = lw * 0.7; ctx.beginPath(); const step = Math.max(W * 0.35, 2 / z); for (let xx = -L / 2; xx < L / 2; xx += step) { ctx.moveTo(xx, -W / 2); ctx.lineTo(xx, W / 2); } ctx.stroke(); ctx.strokeStyle = '#2a1d10'; ctx.lineWidth = lw; if (rope) { ctx.beginPath(); ctx.moveTo(-L / 2, -W / 2); ctx.quadraticCurveTo(0, -W * 0.25, L / 2, -W / 2); ctx.moveTo(-L / 2, W / 2); ctx.quadraticCurveTo(0, W * 0.25, L / 2, W / 2); ctx.stroke(); } else ctx.strokeRect(-L / 2, -W / 2, L, W); }
      } else if (m.type === 'ford') {
        ctx.fillStyle = 'rgba(232,220,180,0.75)'; ctx.beginPath(); ctx.ellipse(0, 0, L / 2, W / 2, 0, 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(42,29,16,0.6)'; ctx.lineWidth = lw * 0.7; ctx.setLineDash([2 / z, 2 / z]); ctx.stroke(); ctx.setLineDash([]);
        if (m.style !== 'shallows') { ctx.fillStyle = '#8f877a'; ctx.strokeStyle = '#2a1d10'; const n = Math.max(3, Math.round(L / Math.max(W * 0.45, 3 / z))); for (let k = 0; k < n; k++) { const xx = -L / 2 + L * (k + 0.5) / n; ctx.beginPath(); ctx.ellipse(xx, ((k % 2) - 0.5) * W * 0.25, Math.min(W * 0.18, L / n * 0.35), Math.min(W * 0.14, L / n * 0.3), 0.3, 0, 7); ctx.fill(); ctx.lineWidth = lw * 0.6; ctx.stroke(); } }
      } else if (m.type === 'dock') {
        const wood = m.style === 'stone' ? '#a39d90' : '#8a6a48'; ctx.fillStyle = m.color && m.color !== '#8b1a1a' ? m.color : wood; ctx.strokeStyle = '#2a1d10'; ctx.lineWidth = lw;
        const rect = (x, y, w2, h2) => { ctx.fillRect(x, y, w2, h2); ctx.strokeRect(x, y, w2, h2); };
        if (m.size === 'jetty') rect(0, -W / 2, L * 0.6, W);
        else if (m.size === 'harbour') { rect(L * 0.15, -L * 0.45, W, L * 0.9); for (let k = 0; k < 3; k++) rect(L * 0.15, -L * 0.4 + k * L * 0.4 - W / 2, L * 0.85, W); rect(0, -W / 2, L * 0.15 + W, W); }
        else { rect(0, -W / 2, L, W); rect(L - W * 1.2, -W * 1.6, W * 1.2, W * 3.2); }
        const ships = Math.min(+m.ships || 0, 6); for (let k = 0; k < ships; k++) { const sx = L * (0.35 + 0.5 * ((k % 3) / 2)), sy = (k % 2 ? 1 : -1) * (m.size === 'harbour' ? L * 0.2 + (k >> 1) * 0.1 : W * 1.6); const bl = Math.max(W * 2, 4 / z), bw = bl * 0.36; ctx.fillStyle = '#6b4a2a'; ctx.beginPath(); ctx.ellipse(sx, sy, bl / 2, bw / 2, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#efe6cf'; ctx.beginPath(); ctx.moveTo(sx, sy - bw * 0.9); ctx.lineTo(sx + bl * 0.25, sy); ctx.lineTo(sx, sy + bw * 0.1); ctx.closePath(); ctx.fill(); }
      }
      ctx.restore();
      if (sel) { ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(m.angle || 0); ctx.strokeStyle = '#d4a017'; ctx.lineWidth = 2 / z; ctx.setLineDash([5 / z, 3 / z]); if (m.type === 'dock') ctx.strokeRect(-W, -Math.max(W * 2, m.size === 'harbour' ? L * 0.5 : W * 2), L + 2 * W, Math.max(W * 4, m.size === 'harbour' ? L : W * 4)); else ctx.strokeRect(-L / 2 - 3 / z, -W / 2 - 3 / z, L + 6 / z, W + 6 / z); ctx.restore(); }
      if ((z > 6 || sel) && m.name && !['Bridge', 'Ford', 'Dock'].includes(m.name)) D.text(ctx, m.name, m.x, m.y + Math.max(W, 4 / z) + 8 / z, { turn: m, size: 11 / z, font: 'IM Fell English', italic: true, color: th.ink, halo: th.labelHalo });
      return true;
    },
    // ---------- right panel ----------
    panel(wrap, o, ed, head) {
      const UI = MA.ui, app = ed.app, rr = () => app.requestRender(); const ref = () => UI.refreshPanel(); const edit = (fn) => { ed.checkpoint(); fn(); app.changed(); };
      if (o.type === 'army') {
        const n = total(o); wrap.appendChild(head(o.icon || 'crossed-swords', o.name, sizeName(n) + ' · ' + n.toLocaleString() + ' troops'));
        wrap.appendChild(UI.form(o, [{ k: 'name', label: 'Army name' }, { k: 'status', label: 'Status', type: 'select', opts: STATUS }, { k: 'color', label: 'Banner colour', type: 'color', def: '#8b1a1a' }, { k: 'icon', label: 'Banner emblem', type: 'icon', def: 'crossed-swords' }], rr));
        // troops
        wrap.appendChild(h('div', { class: 'form-h' }, 'Troops')); const troops = (fn) => edit(() => { fn(); delete o.muster; }); // troops set by hand become the army's full strength
        const unitOpts = (cur) => { const s = h('select', {}); for (const [g, ks] of UNIT_GROUPS) { const og = h('optgroup', { label: g }); for (const k of ks) og.appendChild(h('option', { value: k, selected: k === cur }, UNITS[k][0])); s.appendChild(og); } return s; };
        const list = h('div', { class: 'wx-list' }); (o.units || []).forEach((u, i) => {
          const sel = unitOpts(u.type); sel.onchange = () => troops(() => { u.type = sel.value; ref(); }); const num = h('input', { type: 'number', min: 1, max: 1000000, value: u.count, style: { width: '74px' } }); num.onchange = () => troops(() => { u.count = Math.max(0, Math.round(+num.value || 0)); ref(); });
          const del = h('button', { class: 'btn', title: 'Remove', onclick: () => troops(() => { o.units.splice(i, 1); ref(); }) }, '✕');
          list.appendChild(h('div', { style: { display: 'flex', gap: '4px', alignItems: 'center', margin: '3px 0' } }, h('span', { style: { width: '22px', flex: 'none' }, html: MA.icon.svg(ic(UNITS[u.type] ? UNITS[u.type][1] : 'meeple', 'meeple')) }), sel, num, del)); });
        if (!(o.units || []).length) list.appendChild(h('p', { class: 'hint' }, 'No troops yet. Add some below.')); wrap.appendChild(list);
        wrap.appendChild(UI.buttons([{ label: '+ Add troops', action: () => troops(() => { (o.units = o.units || []).push({ type: 'footmen', count: 100 }); ref(); }) }, { label: '×2', title: 'Double every unit', action: () => troops(() => { o.units.forEach((u) => (u.count *= 2)); ref(); }) }, { label: '½', title: 'Halve every unit', action: () => troops(() => { o.units.forEach((u) => (u.count = Math.max(1, Math.round(u.count / 2)))); ref(); }) }]));
        // commanders
        wrap.appendChild(h('div', { class: 'form-h' }, 'Commanders & notable NPCs'));
        const cl = h('div'); (o.commanders || []).forEach((c, i) => {
          const nm = h('input', { type: 'text', value: c.name, placeholder: 'Name' }); nm.onchange = () => edit(() => { c.name = nm.value; });
          const role = h('input', { type: 'text', value: c.role, placeholder: 'Role (e.g. General)' }); role.onchange = () => edit(() => { c.role = role.value; });
          const por = h('select', {}); for (const g of (MA.NPCS ? MA.NPCS.selectOpts() : [{ group: 'Portraits', items: Object.entries(MA.NPC_ICONS) }])) { const og = h('optgroup', { label: g.group }); for (const [k, v] of g.items) og.appendChild(h('option', { value: k, selected: k === c.icon }, v)); por.appendChild(og); } por.onchange = () => edit(() => { c.icon = por.value; ref(); });
          const notes = h('textarea', { rows: 2, placeholder: 'Personality, tactics, secrets…' }, c.notes || ''); notes.onchange = () => edit(() => { c.notes = notes.value; });
          cl.appendChild(h('div', { class: 'fld', style: { border: '1px solid #d0b884', borderRadius: '4px', padding: '6px', margin: '4px 0', background: 'rgba(255,255,255,.35)' } },
            h('div', { style: { display: 'flex', gap: '4px', alignItems: 'center' } }, h('span', { style: { width: '24px', flex: 'none' }, html: MA.icon.svg(c.icon || 'meeple') }), nm, h('button', { class: 'btn', title: 'Remove', onclick: () => edit(() => { o.commanders.splice(i, 1); ref(); }) }, '✕')), role, por, notes)); });
        wrap.appendChild(cl);
        wrap.appendChild(UI.buttons([{ label: '+ Add commander', action: () => edit(() => { const r = U.rng((Math.random() * 1e9) | 0); const P = PRESETS[o.preset] || PRESETS.kingdom; const pick = P.cmd.length ? r.pick(P.cmd) : ['black-knight-helm', 'Officer']; (o.commanders = o.commanders || []).push(commander(pick[0], pick[1], o.preset, r)); ref(); }) }]));
        wrap.appendChild(UI.form(o, [{ k: 'notes', label: 'Orders, supplies & notes', type: 'textarea', rows: 4, ph: 'Objectives, morale, supply lines, rumours…' }, { k: 'hidden', label: 'Hidden from players (DM view only)', type: 'checkbox' }], rr));
        wrap.appendChild(UI.buttons([{ label: 'Delete army', danger: true, icon: 'trash-can', action: () => ed.deleteSel() }]));
        return wrap;
      }
      const isDock = o.type === 'dock', at = !isDock && MA.Crossings && o.on ? MA.Crossings.all(ed.world).find((c) => MA.Crossings.markerOn(ed.world, c) === o) : null, span = at ? at.len : 0; /* the water it has to cross */ const def = MA.MARKERS[o.type]; wrap.appendChild(head(def.icon, o.name || def.name, def.name));
      const f = [{ k: 'name', label: 'Name', ph: isDock ? 'e.g. Saltgate Wharf' : 'e.g. Old Kingsbridge' }];
      if (!isDock) f.push({ k: 'type', label: 'Type', type: 'select', opts: span > 3 && o.type === 'bridge' ? [['bridge', 'Bridge']] : [['bridge', 'Bridge'], ['ford', 'Ford']], refresh: true, set: (x, v) => { x.type = v; x.style = v === 'ford' ? 'stones' : 'stone'; } });
      if (o.type === 'bridge') f.push({ k: 'style', label: 'Style', type: 'select', opts: MA.Suspension.options(span, o.style || 'stone', ['Stone arch', 'Wooden', 'Rope bridge']), refresh: true });
      if (o.type === 'ford') f.push({ k: 'style', label: 'Style', type: 'select', opts: [['stones', 'Stepping stones'], ['shallows', 'Shallows only']] });
      if (isDock) f.push({ k: 'size', label: 'Size', type: 'select', opts: [['jetty', 'Small jetty'], ['pier', 'Pier'], ['harbour', 'Large harbour']] }, { k: 'style', label: 'Built from', type: 'select', opts: [['wood', 'Timber'], ['stone', 'Stone']] }, { k: 'ships', label: 'Ships moored', type: 'range', min: 0, max: 6, step: 1 });
      f.push({ k: 'length', label: isDock ? 'Length' : 'Span (length)', type: 'range', min: 0.3, max: isDock ? 8 : Math.max(8, Math.ceil(span * 1.3), o.type === 'bridge' && MA.Suspension.is(o.style) ? 34 : 0), step: 0.05, fmt: (v) => Math.round(v * 100) + '%' }, { k: 'width', label: 'Width', type: 'range', min: 0.1, max: 3, step: 0.02, fmt: (v) => Math.round(v * 100) + '%' }, { k: 'angle', label: 'Direction', type: 'range', min: -3.1416, max: 3.1416, step: 0.0436, fmt: (v) => Math.round(v * 57.3) + '°' }, { k: 'notes', label: 'Notes', type: 'textarea', rows: 3, ph: isDock ? 'Harbourmaster, tolls, ships for hire…' : 'Tolls, guards, trolls underneath…' }, { k: 'hidden', label: 'Hidden from players (DM view only)', type: 'checkbox' });
      wrap.appendChild(UI.form(o, f, rr));
      wrap.appendChild(h('p', { class: 'hint' }, 'Drag it on the map to move it. Span, width and direction resize and turn it.'));
      wrap.appendChild(UI.buttons([isDock ? { label: 'Point out to sea', action: () => edit(() => { o.angle = waterAngle(ed.world, o.x, o.y); ref(); }) } : { label: 'Line up with the road', action: () => edit(() => { const c = crossings({ lines: ed.world.lines, markers: ed.world.markers.filter((m) => m !== o) }).sort((a, b) => Math.hypot(a.x - o.x, a.y - o.y) - Math.hypot(b.x - o.x, b.y - o.y))[0]; if (c && Math.hypot(c.x - o.x, c.y - o.y) < 4) { o.x = c.x; o.y = c.y; o.angle = c.angle; } else MA.dom.toast('No road/river crossing nearby.'); ref(); }) }, { label: 'Delete', danger: true, icon: 'trash-can', action: () => ed.deleteSel() }]));
      return wrap;
    },
    crossings, menu, newArmy,
  };
})(window.MA);
