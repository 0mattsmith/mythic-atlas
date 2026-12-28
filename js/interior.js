/* D&D Map Builder - Building View (interior editor) */
'use strict';
(function (MA) {
  const U = MA.util, D = MA.draw, INK = '#2a1f16';
  const lw = (z, px = 1) => Math.max(0.06, px / z);

  // ---------- auto-furnishing ----------
  const F = (type, x, y, rot = 0, extra = {}) => { const d = MA.FURNITURE[type]; return Object.assign({ id: U.uid('ob'), kind: 'furniture', type, x, y, w: d.w, h: d.h, rot, color: '', name: '', notes: '' }, extra); };
  const NPC = (name, role, icon, x, y, desc = '') => ({ id: U.uid('ob'), kind: 'npc', type: icon, x, y, w: 3.4, h: 3.4, rot: 0, name, role, description: desc, notes: '', hidden: false, color: '#2f5f8a' });
  const ITEM = (name, icon, x, y, desc = '', hidden = false) => ({ id: U.uid('ob'), kind: 'item', type: icon, x, y, w: 3, h: 3, rot: 0, name, description: desc, value: '', notes: '', hidden, color: '#b8860b' });
  // enough beds for everyone who sleeps in a home: a double bed for a couple, then beds and bunks along the wall
  const moveIn = (folk, o, W) => {
    let left = folk.sleep, x = 3; for (let i = o.length - 1; i >= 0; i--) if (o[i].type === 'bed') o.splice(i, 1); const chest = o.find((f) => f.type === 'chest');
    const room = Math.max(1, Math.floor((W - 11) / 4.2)); if (left > 1) { o.push(F('double_bed', 4, 4.5)); left -= 2; x = 9.4; if (chest) chest.x = 4; }
    for (let i = 1; left > 0 && x < W - 7; i++, x += 4.2) { const two = left > room - i && left > 1; o.push(F(two ? 'bunk' : 'bed', x, 4.5)); left -= two ? 2 : 1; }
  };
  MA.Interior = {
    // opts.legacy ('species' | 'plain'): the characters as they were picked before npc-rules.js, with or without species.
    // Only used to recognise characters in older worlds that the app placed and nobody has changed.
    create(b, opts = {}) {
      const old = opts.legacy, make = old === 'plain' ? MA.NPCS.makePlain : old ? MA.NPCS.makeOld : MA.NPCS.make, stl = old ? null : MA.LoreRules.settlementOf(b), Rules = MA.NPCRules, roads = old || !MA.SettlementFolk || MA.SettlementFolk.travellers(stl), extra = [], come = (npc) => { extra.push(npc); o.push(npc); };
      const W = Math.max(20, Math.round(Math.max(b.w, 14) / 5) * 5), H = Math.max(15, Math.round(Math.max(b.h, 12) / 5) * 5);
      const it = { W, H, cur: 0, floors: [], settings: { grid: { type: 'square', size: 5, opacity: 0.22, color: '#2a1f16' }, snap: false, floorStyle: ['stone_house', 'temple', 'fortress', 'barracks', 'guard_tower', 'wizard_tower', 'magic_academy', 'mansion', 'noble_estate', 'gate', 'lighthouse'].includes(b.type) ? 'stone' : b.type === 'blacksmith' || b.type === 'stables' || b.type === 'mine' ? 'dirt' : 'wood', layers: {} } };
      const r = U.rng(U.hashStr(b.id)); const g = { id: U.uid('fl'), name: 'Ground Floor', objects: [], lines: [], polys: [] }; it.floors.push(g); const o = g.objects; const cx = W / 2, cy = H / 2;
      o.push(F('door', cx, H - 0.6));
      let owner = b.owner || MA.names.person(r); if (!old && !b.owner) owner = MA.Characters.owner(owner, b); const t = b.type; const keeper = MA.Characters.ofName(owner).people, room = [keeper];
      const folk = old ? null : MA.Folk.forRoom(b, owner, stl), out = folk ? folk.out.slice() : []; // the townsfolk who are here: see folk.js
      if (folk) for (const p of folk.here) if (p.species) room.push(MA.LoreRules.keyOf(p.species, p.subrace)); // so that nobody walks in on a feud
      if (t === 'tavern' || t === 'inn') {
        o.push(F('bar', cx, 3.5), F('barrel', 3, 2), F('barrel', 5.6, 2), F('fireplace', W - 3.5, cy, -Math.PI / 2), F('stairs_up', 3, H - 7));
        for (let i = 0; i < Math.max(2, Math.floor((W - 10) / 9)); i++) for (let j = 0; j < Math.max(1, Math.floor((H - 12) / 8)); j++) { const tx = 8 + i * 9, ty = 9 + j * 8; if (tx > W - 6 || ty > H - 5) continue; o.push(F(r() < 0.5 ? 'round_table' : 'table', tx, ty), F('chair', tx - 3.2, ty), F('chair', tx + 3.2, ty)); }
        o.push(NPC(owner, t === 'inn' ? 'Innkeeper' : 'Barkeep', 'meeple', cx + 2, 1.8));
        if (old) come(NPC('Travelling Bard', 'Entertainer', 'woman-elf-face', W - 6, H - 5));
        else if (roads && Rules.allowed('tavern', 'jester-hat', 'Bard', b)) { const p = MA.LoreRules.pickPeople(r, stl, room, b); if (p) { room.push(p); come(make('jester-hat', W - 6, H - 5, r, 'Bard', p)); } }
        if (old) come(NPC('Hooded Stranger', 'Mysterious patron', 'hooded-figure', W - 4, 4, 'Watches the door. Knows more than they say.'));
        o.push(ITEM('Cellar Key', 'key', cx - 4, 3.5, 'Kept behind the bar.'));
        const up = { id: U.uid('fl'), name: 'Upper Floor (Rooms)', objects: [F('stairs_down', 3, H - 7)], lines: [], polys: [] }; const rooms = Math.max(2, Math.floor(W / 10));
        for (let i = 0; i < rooms; i++) { const rx = i * W / rooms; up.lines.push({ id: U.uid('ln'), kind: 'iwall', points: [[rx, 0], [rx, H * 0.55]], width: 0.8, closed: false, name: '' }); up.objects.push(F('bed', rx + 2.6, 4.5), F('chest', rx + W / rooms - 2.5, 2)); }
        up.lines.push({ id: U.uid('ln'), kind: 'iwall', points: [[0, H * 0.55], [W - 6, H * 0.55]], width: 0.8, closed: false, name: '' }); it.floors.push(up);
        it.floors.push({ id: U.uid('fl'), name: 'Cellar', objects: [F('stairs_up', 3, H - 7), F('barrel', 6, 3), F('barrel', 9, 3), F('barrel', 12, 3), F('crate', W - 4, 4), F('crate', W - 4, 8), F('trapdoor', W - 5, H - 5), ITEM('Strange Scratches', 'skeleton', W - 5, H - 9, 'Something has been gnawing at the trapdoor from below.', true)], lines: [], polys: [] });
      } else if (t === 'blacksmith') { o.push(F('forge', 5, 4.5), F('anvil', 10, 6), F('weapon_rack', W - 4, 2), F('workbench', W - 5, cy + 2, Math.PI / 2), F('barrel', 3, H - 4), F('chest', cx, 2)); o.push(NPC(owner, 'Master smith', 'dwarf-face', 10, 9), NPC('Apprentice', 'Apprentice smith', 'meeple', 4, 9)); o.push(ITEM('Masterwork Longsword', 'battle-axe', W - 4, 4, 'Commissioned by the captain of the guard.')); }
      else if (t === 'temple' || t === 'shrine') { o.push(F('altar', cx, 4), F('statue', cx, 1.8), F('candelabra', cx - 5, 4), F('candelabra', cx + 5, 4)); for (let y = 10; y < H - 5; y += 4) { o.push(F('bench', cx - 5, y), F('bench', cx + 5, y)); } for (let y = 8; y < H - 4; y += 10) o.push(F('pillar', 3, y), F('pillar', W - 3, y)); o.push(NPC(owner, 'High Priest', 'monk-face', cx, 6.5), ITEM('Holy Relic', 'crystal-ball', cx, 3, 'A sacred relic in a gilded reliquary.')); }
      else if (t === 'wizard_tower' || t === 'magic_academy') { o.push(F('bookshelf', cx, 1.2), F('desk', cx - 4, 6), F('chair', cx - 4, 8.2), F('cauldron', W - 5, H - 6), F('bookshelf', 2, cy, Math.PI / 2), F('rug', cx, cy + 2), F('stairs_up', W - 3, 6)); o.push(NPC(owner, 'Wizard', 'wizard-face', cx + 3, cy), ITEM('Spellbook', 'spell-book', cx - 4, 5.5, 'Bound in strange leather. Warded.'), ITEM('Crystal Ball', 'crystal-ball', W - 5, 4, 'Swirling with mist.')); }
      else if (t === 'barracks' || t === 'guard_tower' || t === 'fortress' || t === 'gate') { for (let x = 3; x < W - 3; x += 5) o.push(F('bunk', x, 4.5)); o.push(F('table', cx, H - 7), F('bench', cx, H - 9), F('weapon_rack', W - 3.5, cy, Math.PI / 2), F('chest', 3, H - 4)); o.push(NPC(owner, 'Captain of the Guard', 'black-knight-helm', cx + 4, H - 6)); }
      else if (['general_store', 'trading_post', 'bakery', 'market'].includes(t)) { o.push(F('bar', cx, 5), F('shelves', cx, 1.2), F('crate', 3, H - 4), F('crate', 6.5, H - 4), F('barrel', W - 3, H - 4), F('shelves', 1.2, cy, Math.PI / 2)); if (t === 'bakery') o.push(F('oven', W - 4, 3)); o.push(NPC(owner, 'Shopkeeper', 'meeple', cx, 3), ITEM('Goods for sale', 'knapsack', 3, 3, b.services || '')); }
      else if (t === 'stables') { for (let x = 4; x < W - 2; x += 8) { o.push(F('crate', x, 3)); } o.push(NPC(owner, 'Stablemaster', 'meeple', cx, cy)); }
      else if (t === 'mansion' || t === 'noble_estate') { o.push(F('rug', cx, cy), F('table', cx, cy), F('chair', cx - 4, cy), F('chair', cx + 4, cy), F('fireplace', cx, 1.5), F('bookshelf', 1.2, cy, Math.PI / 2), F('statue', W - 3, 3), F('plant', W - 3, H - 4), F('stairs_up', 3, H - 7)); o.push(NPC(owner, 'Owner', 'old-king', cx, cy - 4), NPC('Butler', 'Servant', 'meeple', cx + 6, H - 4)); it.floors.push({ id: U.uid('fl'), name: 'Upper Floor', objects: [F('double_bed', cx, 5), F('wardrobe', 3, 2), F('chest', cx, 9), F('desk', W - 4, 4), F('stairs_down', 3, H - 7), ITEM('Locked Strongbox', 'open-treasure-chest', cx + 5, 9, 'Contains family deeds and 300 gp.', true)], lines: [], polys: [] }); }
      else if (t === 'lighthouse') { o.push(F('barrel', 3, 3), F('barrel', 6, 3), F('stairs_up', W - 4, H - 7)); o.push(NPC(owner, 'Lighthouse keeper', 'meeple', cx, cy)); o.push(ITEM('Keeper\'s Logbook', 'open-book', cx + 4, 3.5, 'Every ship sighted, every storm, every night the lamp burned. One page has been torn out.')); }
      else if (t === 'mine') { o.push(F('crate', 3, 3), F('barrel', 6, 3), F('workbench', cx, 3)); o.push(NPC(owner, 'Mine foreman', 'dwarf-face', cx, cy)); o.push(ITEM('Ore Vein', 'minerals', W - 4, H - 4, 'Rich silver ore.')); }
      else { // homes and anything else
        o.push(F('bed', 3, 4.5), F('table', cx + 2, cy), F('chair', cx - 1.5, cy), F('chair', cx + 5.5, cy), F('fireplace', W - 3.5, 2.5), F('chest', 3, 9.5)); if (W > 24) o.push(F('bed', 7, 4.5));
        if (folk && folk.family.length) { moveIn(folk, o, W); const at = [[cx, cy + 2.6], [cx - 6, cy + 4.6], [cx + 6, cy + 4.6], [W - 4, cy], [cx - 5, cy], [3.5, H - 6], [cx + 2, cy - 4]]; folk.family.forEach((p, i) => come(MA.Folk.token(p, ...at[i % at.length]))); }
        const boss = folk && !folk.sleep && folk.here.find((p) => p.runs === b.id); if (boss) come(MA.Folk.token(boss, cx, cy + 4)); // a harbour, say: run by someone who lives elsewhere
        const who = boss || (folk && folk.sleep) ? null : old ? { icon: MA.NPCS.pickIcon(r) } : Rules.pick(r, 'home', b, { people: keeper, stl }); if (who) { const res = make(who.icon, cx, cy + 4, r, who.role, who.people); res.name = owner; res.role = 'Resident'; come(res); }
      }
      // a few visitors who fit the place (npc-rules.js), with their own looks, personalities and secrets
      const visit = (place, was, x, y) => { const guest = out.shift(); if (guest) { come(MA.Folk.token(guest, x, y)); return; } if (!roads) return; const who = old ? { icon: MA.NPCS.pickIcon(r, was) } : Rules.pick(r, place, b, { taken: o.map((q) => q.role), present: room, stl }); if (who) { if (who.people) room.push(who.people); come(make(who.icon, x, y, r, who.role, who.people)); } };
      if (t === 'tavern' || t === 'inn') { const n = 2 + r.int(0, 2); for (let i = 0; i < n; i++) { const tb = o.filter((f) => f.type === 'table' || f.type === 'round_table')[i]; if (!tb) break; visit('tavern', ['folk', 'peoples', 'arms', 'shady'], tb.x, tb.y + 2.6); } }
      else if (['general_store', 'trading_post', 'market', 'temple'].includes(t) && (r() < 0.7 || out.length)) visit(t === 'temple' ? 'temple' : 'shop', t === 'temple' ? ['folk', 'nobles'] : ['folk', 'peoples'], cx + 3, H - 5);
      if (folk) for (const p of folk.crew) extra.push(MA.Folk.putIn(it, g, p)); // soldiers, acolytes, apprentices
      while (out.length) extra.push(MA.Folk.putIn(it, g, out.shift()));
      for (const f of it.floors) for (const ob of f.objects) { ob.x = U.clamp(ob.x, ob.w / 2 + 0.6, W - ob.w / 2 - 0.6); ob.y = U.clamp(ob.y, ob.h / 2 + 0.6, H - ob.h / 2 - 0.6); }
      // the people who run the place: a people and a portrait to match their name. Helpers get a name of their own
      if (!old) { for (const f of it.floors) for (const n of f.objects) if (n.kind === 'npc' && !extra.includes(n)) { if (n.name === 'Apprentice' || n.name === 'Butler') n.name = MA.Characters.name(r, MA.LoreRules.pickPeople(r, stl, room), r() < 0.5 ? 0 : 1); MA.Characters.keeper(n, r); const p = folk.staff(n.role); extra.push(p ? MA.Folk.dress(n, p) : n); } if (['mansion', 'noble_estate'].includes(t)) folk.family.forEach((p, i) => { const up = it.floors[1], fl = i < 2 || !up ? g : up, q = MA.Folk.putIn(it, fl, p); extra.push(q); }); extra.forEach(Rules.stamp); }
      return it;
    },
  };

  function drawFurniture(ctx, o, z) {
    const w = o.w, h = o.h; const c = o.color || (MA.FURNITURE[o.type] || {}).color || '#8b5e34'; ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(o.rot || 0); ctx.lineWidth = lw(z); ctx.strokeStyle = INK; ctx.fillStyle = c;
    const R = (x, y, ww, hh, col) => { ctx.fillStyle = col || c; ctx.fillRect(x, y, ww, hh); ctx.strokeRect(x, y, ww, hh); };
    switch (o.type) {
      case 'table': case 'desk': case 'workbench': R(-w / 2, -h / 2, w, h); ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); for (let x = -w / 2 + 0.7; x < w / 2; x += 0.7) { ctx.moveTo(x, -h / 2); ctx.lineTo(x, h / 2); } ctx.stroke(); if (o.type === 'desk') { ctx.fillStyle = '#efe6cf'; ctx.fillRect(-w * 0.2, -h * 0.25, w * 0.25, h * 0.4); } break;
      case 'round_table': case 'cauldron': ctx.beginPath(); ctx.arc(0, 0, Math.min(w, h) / 2, 0, 7); ctx.fill(); ctx.stroke(); if (o.type === 'cauldron') { ctx.fillStyle = '#5fd35f'; ctx.beginPath(); ctx.arc(0, 0, Math.min(w, h) * 0.35, 0, 7); ctx.fill(); } break;
      case 'chair': case 'stool': if (o.type === 'stool') { ctx.beginPath(); ctx.arc(0, 0, w / 2, 0, 7); ctx.fill(); ctx.stroke(); } else { R(-w / 2, -h / 2, w, h); R(-w / 2, -h / 2, w, h * 0.25, U.shade(c, -0.2)); } break;
      case 'bench': case 'bookshelf': case 'shelves': case 'weapon_rack': R(-w / 2, -h / 2, w, h); if (o.type !== 'bench') { const cols = ['#8e3b2e', '#2e5e8e', '#3b7a3b', '#b8860b', '#5b3d8a']; const n = Math.floor(w / 0.5); for (let i = 0; i < n; i++) { ctx.fillStyle = o.type === 'weapon_rack' ? '#9aa0a6' : cols[i % cols.length]; ctx.fillRect(-w / 2 + 0.15 + i * 0.5, -h * 0.3, 0.35, h * 0.6); } } break;
      case 'bed': case 'double_bed': case 'bunk': R(-w / 2, -h / 2, w, h, '#7a5a3a'); R(-w / 2 + 0.3, -h / 2 + 0.3, w - 0.6, h - 0.6, '#efe6cf'); R(-w / 2 + 0.3, -h / 2 + h * 0.3, w - 0.6, h * 0.66, c); ctx.fillStyle = '#ffffff'; if (o.type === 'double_bed') { ctx.fillRect(-w / 2 + 0.6, -h / 2 + 0.6, w / 2 - 0.9, 1.3); ctx.fillRect(0.3, -h / 2 + 0.6, w / 2 - 0.9, 1.3); } else ctx.fillRect(-w / 2 + 0.6, -h / 2 + 0.6, w - 1.2, 1.3); if (o.type === 'bunk') { ctx.setLineDash([0.4, 0.4]); ctx.strokeRect(-w / 2 + 0.15, -h / 2 + 0.15, w - 0.3, h - 0.3); ctx.setLineDash([]); } break;
      case 'chest': R(-w / 2, -h / 2, w, h); ctx.fillStyle = '#c9a227'; ctx.fillRect(-w / 2, -0.15, w, 0.3); ctx.fillRect(-0.3, -0.4, 0.6, 0.8); break;
      case 'barrel': ctx.beginPath(); ctx.arc(0, 0, w / 2, 0, 7); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, w * 0.33, 0, 7); ctx.stroke(); break;
      case 'crate': case 'trapdoor': R(-w / 2, -h / 2, w, h); ctx.beginPath(); ctx.moveTo(-w / 2, -h / 2); ctx.lineTo(w / 2, h / 2); if (o.type === 'crate') { ctx.moveTo(w / 2, -h / 2); ctx.lineTo(-w / 2, h / 2); } ctx.stroke(); break;
      case 'wardrobe': R(-w / 2, -h / 2, w, h); ctx.beginPath(); ctx.moveTo(0, -h / 2); ctx.lineTo(0, h / 2); ctx.stroke(); break;
      case 'fireplace': case 'oven': case 'forge': R(-w / 2, -h / 2, w, h, '#8a827a'); R(-w * 0.3, -h * 0.1, w * 0.6, h * 0.5, '#3a2a20'); ctx.fillStyle = '#ff7a1f'; ctx.beginPath(); ctx.arc(0, h * 0.15, Math.min(w, h) * 0.18, 0, 7); ctx.fill(); ctx.fillStyle = '#ffd34a'; ctx.beginPath(); ctx.arc(0, h * 0.18, Math.min(w, h) * 0.08, 0, 7); ctx.fill(); break;
      case 'bar': R(-w / 2, -h / 2, w, h); ctx.fillStyle = U.shade(c, 0.2); ctx.fillRect(-w / 2, -h / 2, w, h * 0.3); for (let x = -w / 2 + 1.5; x < w / 2 - 1; x += 3) { ctx.fillStyle = '#d8c48a'; ctx.beginPath(); ctx.arc(x, h * 0.1, 0.35, 0, 7); ctx.fill(); } break;
      case 'anvil': ctx.beginPath(); ctx.moveTo(-w / 2, -h * 0.3); ctx.lineTo(w / 2, -h / 2); ctx.lineTo(w / 2, h / 2); ctx.lineTo(-w / 2, h * 0.3); ctx.closePath(); ctx.fill(); ctx.stroke(); break;
      case 'altar': R(-w / 2, -h / 2, w, h); ctx.fillStyle = '#7a1f1f'; ctx.fillRect(-w / 2, -h * 0.1, w, h * 0.2); ctx.fillStyle = '#f5d76e'; ctx.beginPath(); ctx.arc(0, 0, 0.5, 0, 7); ctx.fill(); break;
      case 'throne': R(-w / 2, -h / 2, w, h); R(-w / 2, -h / 2, w, h * 0.3, U.shade(c, -0.25)); ctx.fillStyle = '#8e1f1f'; ctx.fillRect(-w * 0.3, -h * 0.1, w * 0.6, h * 0.5); break;
      case 'rug': ctx.fillStyle = c; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeStyle = '#d8b25a'; ctx.lineWidth = Math.max(lw(z), 0.25); ctx.strokeRect(-w / 2 + 0.5, -h / 2 + 0.5, w - 1, h - 1); ctx.strokeRect(-w / 2 + 1.1, -h / 2 + 1.1, w - 2.2, h - 2.2); break;
      case 'stairs_up': case 'stairs_down': R(-w / 2, -h / 2, w, h); ctx.beginPath(); for (let y = -h / 2 + 1; y < h / 2; y += 1) { ctx.moveTo(-w / 2, y); ctx.lineTo(w / 2, y); } ctx.stroke(); ctx.fillStyle = INK; ctx.beginPath(); if (o.type === 'stairs_up') { ctx.moveTo(0, -h * 0.4); ctx.lineTo(w * 0.25, -h * 0.25); ctx.lineTo(-w * 0.25, -h * 0.25); } else { ctx.moveTo(0, h * 0.4); ctx.lineTo(w * 0.25, h * 0.25); ctx.lineTo(-w * 0.25, h * 0.25); } ctx.fill(); break;
      case 'door': R(-w / 2, -h / 2, w, h); ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.setLineDash([0.3, 0.3]); ctx.beginPath(); ctx.arc(-w / 2, -h / 2, w, 0, -Math.PI / 2, true); ctx.stroke(); ctx.setLineDash([]); break;
      case 'window': R(-w / 2, -h / 2, w, h); ctx.beginPath(); ctx.moveTo(0, -h / 2); ctx.lineTo(0, h / 2); ctx.stroke(); break;
      case 'statue': case 'pillar': case 'plant': case 'candelabra': ctx.beginPath(); ctx.arc(0, 0, Math.min(w, h) / 2, 0, 7); ctx.fillStyle = o.type === 'plant' ? '#8a5a3a' : c; ctx.fill(); ctx.stroke(); if (o.type === 'plant') { ctx.fillStyle = c; for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; ctx.beginPath(); ctx.arc(Math.cos(a) * w * 0.22, Math.sin(a) * w * 0.22, w * 0.22, 0, 7); ctx.fill(); } } if (o.type === 'candelabra') { ctx.fillStyle = '#ffd34a'; ctx.beginPath(); ctx.arc(0, 0, w * 0.18, 0, 7); ctx.fill(); } if (o.type === 'statue') { ctx.fillStyle = U.shade(c, -0.2); ctx.beginPath(); ctx.arc(0, 0, w * 0.25, 0, 7); ctx.fill(); } break;
      case 'bathtub': ctx.beginPath(); ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#8fc3d8'; ctx.beginPath(); ctx.ellipse(0, 0, w / 2 - 0.4, h / 2 - 0.4, 0, 0, 7); ctx.fill(); break;
      default: R(-w / 2, -h / 2, w, h);
    }
    ctx.restore();
  }

  class InteriorEditor extends MA.SceneEditor {
    constructor(app) { super(app); this.kind = 'interior'; this.view.maxZ = 120; this.objectPasses = [['furniture'], ['item', 'npc'], ['label']]; this.ownFrame = true; }
    open(world, stl, town, b) { this.world = world; this.stl = stl; this.town = town; this.b = b; if (!b.interior) b.interior = MA.Interior.create(b); this.it = b.interior; this.it.cur = U.clamp(this.it.cur || 0, 0, this.it.floors.length - 1); this.sel = null; this.draft = null; this.history.clear(); }
    get floor() { return this.it.floors[this.it.cur]; }
    get scene() { const f = this.floor; return { W: this.it.W, H: this.it.H, objects: f.objects, lines: f.lines, polys: f.polys }; }
    get settings() { return this.it.settings; }
    snap() { return JSON.stringify(this.it); }
    restore(s) { const v = JSON.parse(s); Object.assign(this.it, v); if (this.sel && !this.getSel()) this.sel = null; this.app.changed(); this.app.ui.refreshPanel(); this.app.ui.buildToolbar(); }
    lineDef(kind) { return MA.INTERIOR_LINES[kind] || { width: 1 }; }
    layerList() { return [['lines', 'Walls'], ['furniture', 'Furniture'], ['npc', 'Characters'], ['item', 'Important objects'], ['label', 'Labels'], ['grid', 'Grid']]; }
    layerOn(k) { const L = this.it.settings.layers; return !L || L[k] !== false; }
    objDefFor(kind, type) { if (kind === 'furniture') return MA.FURNITURE[type]; if (kind === 'npc') return { w: 3.4, h: 3.4 }; return { w: 3, h: 3 }; }
    defaultLabelSize() { return 2; }
    newObject(kind, type, x, y) {
      if (kind === 'furniture') return F(type, x, y);
      if (kind === 'npc') return MA.NPCS.make(type, x, y);
      if (kind === 'item') return ITEM(MA.ITEM_ICONS[type] || 'Item', type, x, y);
      return null;
    }
    resizable(o) { return o.kind === 'furniture'; }
    toolSections() {
      return [
        { title: 'Tools', items: [
          { id: 'select', label: 'Select', icon: 'arrow-cursor', hint: 'Select, move, rotate (R) and resize furniture and characters.' },
          { id: 'pan', label: 'Pan', icon: 'hand', hint: 'Drag to move the view.' },
          { id: 'measure', label: 'Measure', icon: 'pencil-ruler', hint: 'Measure in feet (1 square = 5 ft).' },
          { id: 'label', label: 'Label', icon: 'quill', hint: 'Add a text label (room names etc.).' },
          { id: 'eraser', label: 'Erase', icon: 'trash-can', hint: 'Click anything to delete it.' },
          { id: 'line:iwall', label: 'Interior Wall', icon: 'stone-wall', hint: 'Click points to draw walls between rooms; double-click to finish.' },
        ] },
        ...MA.NPCS.toolSections(),
        { title: 'Important Objects', items: Object.entries(MA.ITEM_ICONS).map(([k, n]) => ({ id: 'place:item:' + k, label: n, icon: k, draggable: true, hint: 'Place an important object, treasure or clue.' })) },
        { title: 'Furniture', items: Object.entries(MA.FURNITURE).map(([k, f]) => ({ id: 'place:furniture:' + k, label: f.name, swatch: f.color, draggable: true, hint: 'Click to place ' + f.name.toLowerCase() + '.' })) },
      ];
    }
    dropItem(id, wx, wy) { if (id.startsWith('place:')) { const [, k, t] = id.split(':'); this.placeAt(k, t, wx, wy); } }
    unitText(L) { return `${L.toFixed(1)} ft · ${(L / 5).toFixed(1)} squares`; }
    drawBackground(ctx, z) {
      const { W, H } = this.it; const st = this.it.settings.floorStyle;
      ctx.fillStyle = '#1e1813'; ctx.fillRect(-50, -50, W + 100, H + 100);
      if (st === 'stone') { ctx.fillStyle = '#9d968a'; ctx.fillRect(0, 0, W, H); ctx.strokeStyle = 'rgba(40,30,20,0.35)'; ctx.lineWidth = lw(z, 0.8); ctx.beginPath(); for (let y = 0; y < H; y += 2.5) { ctx.moveTo(0, y); ctx.lineTo(W, y); for (let x = ((y / 2.5) % 2) * 1.5; x < W; x += 3) { ctx.moveTo(x, y); ctx.lineTo(x, y + 2.5); } } ctx.stroke(); }
      else if (st === 'dirt') { ctx.fillStyle = '#9c8463'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = 'rgba(60,40,20,0.15)'; for (let i = 0; i < W * H / 4; i++) { ctx.beginPath(); ctx.arc(U.hash2(i, 1, 3) * W, U.hash2(i, 2, 3) * H, 0.15 + U.hash2(i, 3, 3) * 0.3, 0, 7); ctx.fill(); } }
      else if (st === 'tile') { for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) { ctx.fillStyle = ((x + y) / 2) % 2 ? '#d8d0c0' : '#5a4a3a'; ctx.fillRect(x, y, 2, 2); } }
      else { ctx.fillStyle = '#a8794a'; ctx.fillRect(0, 0, W, H); ctx.strokeStyle = 'rgba(60,35,15,0.4)'; ctx.lineWidth = lw(z, 0.7); ctx.beginPath(); for (let y = 0; y < H; y += 1) { ctx.moveTo(0, y); ctx.lineTo(W, y); const off = U.hash2(y, 1, 5) * 6; for (let x = off; x < W; x += 6) { ctx.moveTo(x, y); ctx.lineTo(x, y + 1); } } ctx.stroke(); }
    }
    drawPoly() {}
    drawLineFeature(ctx, l, z) { MA.townDraw.line(ctx, l, z, { pal: MA.townDraw.palette('parchment') }); }
    drawObject(ctx, o, z) {
      if (o.kind === 'furniture') drawFurniture(ctx, o, z);
      else if (o.kind === 'npc' && MA.NPCS) MA.NPCS.drawToken(ctx, o, z);
      else if (o.kind === 'npc') { const r = o.w / 2; ctx.save(); if (o.hidden) ctx.globalAlpha *= 0.55; ctx.beginPath(); ctx.arc(o.x, o.y, r, 0, 7); ctx.fillStyle = '#f6ecd2'; ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 6; ctx.fill(); ctx.shadowColor = 'transparent'; ctx.lineWidth = r * 0.16; ctx.strokeStyle = o.color || '#2f5f8a'; ctx.stroke(); MA.icon.draw(ctx, o.type, o.x, o.y, r * 1.45, '#2a1f16'); if (z > 6) D.text(ctx, o.name, o.x, o.y + r + 0.9, { turn: o, size: Math.max(0.9, 11 / z), font: 'MedievalSharp', color: '#fff6e0', halo: 'rgba(20,14,8,0.85)', haloW: 0.3 }); ctx.restore(); }
      else if (o.kind === 'item') { const r = o.w / 2; ctx.save(); if (o.hidden) ctx.globalAlpha *= 0.55; ctx.translate(o.x, o.y); ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(r, 0); ctx.lineTo(0, r); ctx.lineTo(-r, 0); ctx.closePath(); ctx.fillStyle = '#fff3c4'; ctx.shadowColor = 'rgba(255,200,60,0.9)'; ctx.shadowBlur = 10; ctx.fill(); ctx.shadowColor = 'transparent'; ctx.lineWidth = r * 0.12; ctx.strokeStyle = o.color || '#b8860b'; ctx.stroke(); MA.icon.draw(ctx, o.type, 0, 0, r * 1.2, '#5a3a0a'); ctx.restore(); if (z > 8) D.text(ctx, o.name, o.x, o.y + r + 0.9, { turn: o, size: Math.max(0.8, 10 / z), font: 'IM Fell English', italic: true, color: '#fff6e0', halo: 'rgba(20,14,8,0.85)', haloW: 0.3 }); }
      else if (o.kind === 'label') D.text(ctx, o.text, o.x, o.y, { ink: o, size: o.size, font: 'MedievalSharp', color: o.color || '#fff6e0', halo: 'rgba(20,14,8,0.75)', angle: o.rot || 0, curve: o.curve, stack: o.stack });
    }
    // the outer walls cover the furniture, but never the characters, objects or text: those are drawn after them,
    // and free of the clip at the edge of the plan, so a name beside a wall can always be read
    beforePass(ctx, pass, z) {
      if (!pass.includes('npc')) return; const { W, H } = this.it;
      ctx.strokeStyle = '#2e2620'; ctx.lineWidth = 1.2; ctx.strokeRect(0.6, 0.6, W - 1.2, H - 1.2); ctx.strokeStyle = '#5a4d40'; ctx.lineWidth = 0.4; ctx.strokeRect(1.4, 1.4, W - 2.8, H - 2.8);
      ctx.strokeStyle = '#3a2817'; ctx.lineWidth = 2 / z; ctx.strokeRect(0, 0, W, H); ctx.restore(); ctx.save();
    }
    drawOverlay(ctx, z) {
      const { W, H } = this.it; ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
      if (this.app.night) { ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = '#3a3f66'; ctx.fillRect(0, 0, W, H); ctx.restore(); ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (const o of this.floor.objects) if (['fireplace', 'oven', 'forge', 'candelabra'].includes(o.type)) { const R = o.type === 'candelabra' ? 7 : 12; const g = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, R); g.addColorStop(0, 'rgba(255,170,70,0.55)'); g.addColorStop(1, 'rgba(255,120,40,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(o.x, o.y, R, 0, 7); ctx.fill(); } ctx.restore(); }
    }
    drawMinimap(ctx, mw, mh) { const { W, H } = this.it; const sc = Math.min(mw / W, mh / H); const ox = (mw - W * sc) / 2, oy = (mh - H * sc) / 2; ctx.save(); ctx.translate(ox, oy); ctx.scale(sc, sc); ctx.fillStyle = '#a8794a'; ctx.fillRect(0, 0, W, H); for (const o of this.floor.objects) { ctx.fillStyle = o.kind === 'npc' ? '#2f5f8a' : o.kind === 'item' ? '#e0b030' : (MA.FURNITURE[o.type] || {}).color || '#555'; ctx.fillRect(o.x - o.w / 2, o.y - o.h / 2, o.w, o.h); } ctx.restore(); return { sc, ox, oy }; }
    statusText(wx, wy) { const h = this.hover ? this.getSel(this.hover) : null; return `${wx.toFixed(1)} ft, ${wy.toFixed(1)} ft · ${this.floor.name}` + (h ? ' · ' + (h.name || (MA.FURNITURE[h.type] || {}).name || '') : ''); }
    search(q) { q = q.toLowerCase(); const out = []; this.it.floors.forEach((f, fi) => { for (const o of f.objects) { if (o.kind === 'furniture' && !o.name) continue; if (this.isHidden(o)) continue; const hay = [o.name, o.role, o.description, o.notes, o.text].join(' ').toLowerCase(); if (hay.includes(q)) out.push({ label: o.name || o.text || 'Object', sub: f.name, icon: o.kind === 'npc' || o.kind === 'item' ? o.type : 'quill', go: () => { this.setFloor(fi); this.app.animateCam(this.view, { x: o.x, y: o.y, z: Math.max(this.view.cam.z, 20) }, 500); this.select({ type: 'obj', id: o.id }); } }); } }); return out; }
    setFloor(i) { this.commitDraft(); this.it.cur = U.clamp(i, 0, this.it.floors.length - 1); this.sel = null; this.app.ui.refreshPanel(); this.app.ui.updateBreadcrumb(); this.app.requestRender(); this.app.changed(); }
    exportCanvas(maxSide = 3000) { const { W, H } = this.it; const sc = Math.min(maxSide / Math.max(W, H), 60); const cw = Math.round(W * sc), ch = Math.round(H * sc); const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch; const ctx = cv.getContext('2d'); const v = new MA.View(); v.vw = cw; v.vh = ch; v.dpr = 1; v.cam = { x: W / 2, y: H / 2, z: sc }; const saved = this.view, ss = this.sel, sh = this.hover; this.view = v; this.sel = null; this.hover = null; try { this.render(ctx, { export: true, includeHidden: this.app.dmMode }); } finally { this.view = saved; this.sel = ss; this.hover = sh; } return cv; }
  }
  MA.InteriorEditor = InteriorEditor;
})(window.MA);
