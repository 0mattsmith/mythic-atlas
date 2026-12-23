/* D&D Map Builder - 3D Explore: knock on doors and walk into building interiors built from the Building View plan */
'use strict';
(function (MA) {
  const X = MA.X; const U = MA.util;
  const K = 0.3048 * 1.3; // metres per plan foot (a touch roomy so the third-person camera fits)
  const CH = 4.2; // ceiling height (m)
  const NO_INTERIOR = ['farm', 'bridge', 'ford', 'dock', 'jetty', 'long_pier', 'well', 'wall_section', 'town_square', 'training_ground'];
  const ALWAYS_OPEN = ['tavern', 'inn', 'temple', 'shrine'];
  const SHOPS = ['market', 'general_store', 'bakery', 'trading_post', 'blacksmith', 'stables', 'magic_academy', 'mine'];
  const NOBLE = ['mansion', 'noble_estate'];
  const MILITARY = ['barracks', 'guard_tower', 'gate', 'fortress'];
  const cache = new WeakMap(); // generated interiors for buildings that have none yet (never written into the saved world)

  // ---------- who lives here, and will they open the door? ----------
  X.interiorOf = function (o) {
    if (o.interior && o.interior.floors && o.interior.floors.length) return o.interior;
    let it = cache.get(o); if (it) return it;
    try { it = MA.Interior && MA.Interior.create ? MA.Interior.create(Object.assign({}, o, { w: o.w || 20, h: o.h || 16 })) : null; } catch (e) { console.warn(e); it = null; }
    if (!it) it = { W: 20, H: 15, floors: [{ name: 'Ground Floor', objects: [{ kind: 'furniture', type: 'door', x: 10, y: 14.4, w: 4, h: 1.2 }], lines: [], polys: [] }], settings: { floorStyle: 'wood' } };
    cache.set(o, it); return it;
  };
  X.canEnter = (o) => !!o && !NO_INTERIOR.includes(o.type);
  const ruined = (it) => it.obj.style === 'ruined' || it.obj.type === 'ancient_ruins' || (it.T0 && it.T0.ruined);
  const deserted = (it) => !!(it.T0 && it.T0.stl && MA.SettlementFolk && !MA.SettlementFolk.habitable(it.T0.stl)); // nobody lives in this settlement
  const groundIndex = (it) => { const i = it.floors.findIndex((f) => !isBelow(f)); return i < 0 ? 0 : i; };
  const isBelow = (f) => /cellar|basement|crypt|dungeon|vault|undercroft|sewer|catacomb/i.test(f.name || '');
  X.ownerOf = function (o) {
    if (o.owner) return o.owner; const it = X.interiorOf(o); const g = it.floors[groundIndex(it)] || it.floors[0];
    const npc = (g.objects || []).find((n) => n.kind === 'npc' && !n.hidden && n.name); return npc ? npc.name : null;
  };
  // 'open' (walk in), 'free' (ruins, nobody home) or 'knock'
  X.access = function (E, it) {
    const o = it.obj; if (ruined(it) || deserted(it)) return 'free'; const t = o.type, h = E.tod;
    if (ALWAYS_OPEN.includes(t)) return 'open';
    if (SHOPS.includes(t) && h >= 7 && h < 20) return 'open';
    return 'knock';
  };
  X.doorPrompt = function (E, it) {
    const o = it.obj; const nm = o.name || it.typeName || 'the house'; const a = X.access(E, it); const k = (E.knocks || {})[o.id || nm];
    if (a === 'free') return 'Explore ' + nm; if (a === 'open') return 'Enter ' + nm; if (k && k.ok && Math.abs(E.time - k.t) < 600) return 'Enter ' + nm;
    return (SHOPS.includes(o.type) ? 'Knock (closed for the night) at ' : 'Knock at ') + nm;
  };
  const LINES = {
    yes: ['Come in, come in! Mind the step.', 'Ah, a traveller! Do come in.', "Well, don't stand there letting the cold in.", 'Wipe your boots and come in.', 'You look like you could use a hot meal. Come in.', "A visitor! It's been ages. Come in!"],
    yesNight: ['At this hour? ...Fine, come in. Quickly.', 'Shh, the little ones are asleep. Come in.', "You'd better come in before something finds you out there."],
    no: ['Not today, thank you!', "We don't want any!", 'Who are you? Go away!', "I'm busy. Come back later.", '(A curtain twitches, but nobody answers.)', '(You hear someone shuffle to the door, then shuffle away again.)'],
    noNight: ['Do you know what time it is? Go away!', '(Silence. The candle in the window goes out.)', "Begone, or I'll call the watch!", 'Come back in the morning!'],
    nobleYes: ['The steward bows. "The household will receive you."'], nobleNo: ['The steward peers at you. "The household receives no visitors without an appointment."', 'A servant opens a slot in the door. "Tradesmen use the back entrance. Good day."'],
    milYes: ['A guard looks you over. "Make it quick."', '"State your business... fine, in you go."'], milNo: ['"Civilians aren\'t allowed in here. Move along."', '"Orders are orders. No visitors."'],
    shopNo: ['"We\'re closed! Come back after dawn."', '(A muffled voice: "Shop\'s shut!")'], shopYes: ['"Closed, but... I suppose I can make an exception. Come in."'],
  };
  X.knock = async function (E, it) {
    const hud = E.hud, o = it.obj, key = o.id || o.name || it.typeName; E.knocks = E.knocks || {};
    const a = X.access(E, it); const prev = E.knocks[key];
    if (a !== 'knock' || (prev && prev.ok && Math.abs(E.time - prev.t) < 600)) return X.enterBuilding(E, it);
    if (prev && !prev.ok && Math.abs(E.time - prev.t) < 90) { hud.toast('Nobody is going to answer that door again. Not yet, anyway.'); return; }
    if (E.knocking) return; E.knocking = true; E.audio && E.audio.knock && E.audio.knock(); hud.toast('You knock on the door…', 1600);
    await new Promise((r) => setTimeout(r, 1500)); E.knocking = false; if (E.disposed || E.cave) return;
    const t = o.type, night = E.tod < 6 || E.tod >= 22; const who = X.ownerOf(o);
    let p = night ? 0.3 : 0.72, yes = night ? LINES.yesNight : LINES.yes, no = night ? LINES.noNight : LINES.no;
    if (NOBLE.includes(t)) { p = night ? 0.15 : 0.45; yes = LINES.nobleYes; no = LINES.nobleNo; } else if (MILITARY.includes(t)) { p = night ? 0.3 : 0.5; yes = LINES.milYes; no = LINES.milNo; } else if (SHOPS.includes(t)) { p = 0.35; yes = LINES.shopYes; no = LINES.shopNo; }
    if (E.dm) p = Math.max(p, 0.85);
    const ok = Math.random() < p; E.knocks[key] = { ok, t: E.time }; const line = U.rng((Math.random() * 1e9) | 0).pick(ok ? yes : no);
    const plain = !line.startsWith('(') && !line.includes('"'); const txt = plain ? (who ? who + ': "' + line + '"' : '"' + line + '"') : (who && line.startsWith('"') ? who + ': ' + line : line);
    hud.toast(txt, ok ? 2200 : 4200);
    if (ok) { await new Promise((r) => setTimeout(r, 900)); if (!E.disposed && !E.cave) X.enterBuilding(E, it); }
  };

  // ---------- small geometry helpers ----------
  function P(THREE) {
    const parts = [], glow = [];
    const add = (g, col, jit, gl) => { (gl ? glow : parts).push(X.paint(THREE, g.index ? g.toNonIndexed() : g, col, jit == null ? 0.05 : jit)); };
    return {
      parts, glow, add,
      box(w, h, d, x, y, z, col, jit, gl) { const g = new THREE.BoxGeometry(Math.max(0.01, w), Math.max(0.01, h), Math.max(0.01, d)); g.translate(x, y, z); add(g, col, jit, gl); },
      cyl(r0, r1, h, x, y, z, col, seg, gl) { const g = new THREE.CylinderGeometry(r1, r0, h, seg || 10); g.translate(x, y + h / 2, z); add(g, col, 0.04, gl); },
      sph(r, x, y, z, col, gl) { const g = new THREE.SphereGeometry(r, 8, 6); g.translate(x, y, z); add(g, col, 0.04, gl); },
      take() { const a = parts.splice(0), b = glow.splice(0); return { parts: a, glow: b }; },
    };
  }

  // furniture models, built around the origin (front = +z, back = -z), sizes in metres
  function furniture(B, f, w, d, lights) {
    const t = f.type; const def = MA.FURNITURE && MA.FURNITURE[t] || {}; const col = f.color || def.color || '#8b5e34'; const dark = U.shade ? U.shade(col, -0.25) : '#4a3424';
    const legs = (h, inset = 0.08) => { for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.box(0.07, h, 0.07, sx * (w / 2 - inset), h / 2, sz * (d / 2 - inset), dark); };
    switch (t) {
      case 'table': case 'desk': case 'workbench': legs(0.74); B.box(w, 0.07, d, 0, 0.775, 0, col); if (t === 'desk') { B.box(w * 0.22, 0.02, d * 0.35, -w * 0.12, 0.82, 0, '#efe6cf'); B.cyl(0.04, 0.04, 0.12, w * 0.3, 0.81, -d * 0.2, '#2a2a2a'); } if (t === 'workbench') { B.box(0.3, 0.12, 0.2, w * 0.25, 0.87, 0, '#6a6a6a'); B.box(0.5, 0.04, 0.08, -w * 0.2, 0.83, d * 0.1, '#9aa0a6'); } else if (t === 'table') { B.cyl(0.05, 0.06, 0.16, w * 0.15, 0.81, 0, '#c9b28a'); B.cyl(0.12, 0.12, 0.03, -w * 0.2, 0.81, d * 0.1, '#d8d0c0'); } break;
      case 'round_table': { const r = Math.min(w, d) / 2; B.cyl(0.08, 0.1, 0.74, 0, 0, 0, dark); B.cyl(0.3, 0.3, 0.04, 0, 0, 0, dark); B.cyl(r, r, 0.07, 0, 0.74, 0, col, 16); B.cyl(0.05, 0.06, 0.16, r * 0.3, 0.81, 0, '#c9b28a'); break; }
      case 'chair': legs(0.44, 0.06); B.box(w, 0.06, d, 0, 0.47, 0, col); B.box(w, 0.6, 0.06, 0, 0.8, -d / 2 + 0.03, dark); break;
      case 'stool': B.cyl(w * 0.35, w * 0.4, 0.46, 0, 0, 0, col, 8); break;
      case 'bench': legs(0.42, 0.1); B.box(w, 0.07, d, 0, 0.45, 0, col); break;
      case 'bed': case 'double_bed': case 'bunk': {
        const lvl = (y0) => { B.box(w, 0.25, d, 0, y0 + 0.125, 0, '#7a5a3a'); B.box(w - 0.08, 0.16, d - 0.08, 0, y0 + 0.33, 0, '#efe6cf'); B.box(w - 0.04, 0.05, d * 0.66, 0, y0 + 0.42, d * 0.16, col); const pw = t === 'double_bed' ? w / 2 - 0.15 : w - 0.3; for (const px of (t === 'double_bed' ? [-w / 4, w / 4] : [0])) B.box(pw, 0.12, 0.32, px, y0 + 0.47, -d / 2 + 0.3, '#ffffff', 0.02); };
        lvl(0); B.box(w, 0.9, 0.08, 0, 0.45, -d / 2 + 0.04, '#5e3d22'); if (t === 'bunk') { lvl(1.25); for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.box(0.08, 1.9, 0.08, sx * (w / 2 - 0.04), 0.95, sz * (d / 2 - 0.04), '#5e3d22'); } break; }
      case 'chest': B.box(w, 0.45, d, 0, 0.225, 0, col); B.box(w + 0.02, 0.14, d + 0.02, 0, 0.52, 0, dark); B.box(w + 0.03, 0.05, 0.05, 0, 0.3, 0, '#c9a227'); B.box(0.1, 0.12, 0.03, 0, 0.42, d / 2 + 0.01, '#c9a227'); break;
      case 'barrel': { const r = Math.min(w, d) / 2 * 0.9; B.cyl(r * 0.9, r * 0.9, 1.0, 0, 0, 0, col, 12); B.cyl(r * 0.97, r * 0.97, 0.05, 0, 0.2, 0, '#3a3a3a', 12); B.cyl(r * 0.97, r * 0.97, 0.05, 0, 0.75, 0, '#3a3a3a', 12); B.cyl(r * 0.85, r * 0.85, 0.02, 0, 1.0, 0, U.shade ? U.shade(col, 0.15) : col, 12); break; }
      case 'crate': { const h = Math.min(0.9, Math.max(w, d) * 0.8); B.box(w, h, d, 0, h / 2, 0, col, 0.08); B.box(w + 0.02, 0.06, d + 0.02, 0, h - 0.04, 0, dark); B.box(w + 0.02, 0.06, d + 0.02, 0, 0.04, 0, dark); break; }
      case 'bookshelf': case 'shelves': { const h = t === 'bookshelf' ? 2.1 : 1.8; B.box(w, h, d, 0, h / 2, -0.02, col); const rows = t === 'bookshelf' ? 5 : 4; const cols = ['#8e3b2e', '#2e5e8e', '#3b7a3b', '#b8860b', '#5b3d8a', '#6a4a2a']; for (let r = 0; r < rows; r++) { const y = 0.15 + r * (h - 0.25) / rows; B.box(w - 0.08, 0.03, d * 0.9, 0, y, 0.02, dark); let x = -w / 2 + 0.08; let k = r * 3; while (x < w / 2 - 0.12) { if (t === 'bookshelf') { const bw = 0.05 + (k % 3) * 0.02, bh = 0.24 + (k % 4) * 0.04; B.box(bw, bh, d * 0.7, x + bw / 2, y + 0.02 + bh / 2, 0.05, cols[k % cols.length], 0.1); x += bw + 0.008; } else { if (k % 3) B.cyl(0.06, 0.06, 0.18, x + 0.08, y + 0.02, 0.05, k % 2 ? '#b07040' : '#d8d0c0', 8); else B.box(0.2, 0.14, 0.18, x + 0.1, y + 0.09, 0.05, '#a07a48'); x += 0.24; } k++; } } break; }
      case 'wardrobe': B.box(w, 2.0, d, 0, 1.0, 0, col); B.box(0.02, 1.8, 0.02, 0, 1.0, d / 2 + 0.01, dark); B.box(0.04, 0.12, 0.03, -0.08, 1.1, d / 2 + 0.02, '#c9a227'); B.box(0.04, 0.12, 0.03, 0.08, 1.1, d / 2 + 0.02, '#c9a227'); break;
      case 'fireplace': case 'oven': {
        const h = t === 'oven' ? 1.2 : 1.35; B.box(w, h, d, 0, h / 2, 0, '#8a827a', 0.12); B.box(w * 0.55, h * 0.55, 0.1, 0, h * 0.3, d / 2 - 0.02, '#20160f'); B.box(w + 0.12, 0.12, d + 0.12, 0, h + 0.06, 0, '#6f665c');
        if (t === 'fireplace') B.box(w * 0.55, CH - h - 0.12, d * 0.6, 0, h + 0.12 + (CH - h - 0.12) / 2, -d * 0.15, '#7d756b', 0.12); else B.cyl(0.2, 0.2, CH - h, w * 0.3, h, -d * 0.2, '#6f665c');
        B.box(w * 0.4, 0.14, 0.18, 0, 0.12, d / 2 - 0.12, '#ff7a1f', 0, true); B.sph(0.13, -w * 0.08, 0.2, d / 2 - 0.12, '#ffb040', true); B.sph(0.1, w * 0.1, 0.18, d / 2 - 0.14, '#ffd34a', true);
        lights.push({ x: 0, y: 0.5, z: d / 2 + 0.3, color: '#ff9a40', i: 1.1, range: 9, fire: true }); break; }
      case 'forge': B.box(w, 0.9, d, 0, 0.45, 0, '#5a4a44', 0.12); B.box(w * 0.7, 0.06, d * 0.6, 0, 0.92, 0, '#ff5a10', 0, true); B.sph(0.18, 0, 0.95, 0, '#ffb040', true); B.cyl(0.5, 0.25, CH - 1.6, 0, 1.6, -d * 0.1, '#4a3c36'); lights.push({ x: 0, y: 1.3, z: 0, color: '#ff7a2a', i: 1.4, range: 10, fire: true }); break;
      case 'bar': B.box(w, 1.05, d, 0, 0.525, 0, col); B.box(w + 0.1, 0.07, d + 0.12, 0, 1.08, 0, dark); for (let x = -w / 2 + 0.5; x < w / 2 - 0.3; x += 0.9) { B.cyl(0.05, 0.05, 0.14, x, 1.11, 0.05, '#c9b28a', 8); } break;
      case 'anvil': B.box(0.35, 0.5, 0.3, 0, 0.25, 0, '#3a3a3a'); B.box(w * 0.9, 0.18, d * 0.7, 0, 0.6, 0, '#4a4a4a'); B.box(w * 0.3, 0.1, d * 0.4, w * 0.5, 0.62, 0, '#4a4a4a'); break;
      case 'altar': B.box(w, 0.95, d, 0, 0.475, 0, col, 0.08); B.box(w + 0.04, 0.4, d + 0.02, 0, 0.75, 0, '#7a1f1f'); for (const sx of [-0.35, 0.35]) { B.cyl(0.04, 0.04, 0.3, sx * w, 0.95, 0, '#f2ead8', 8); B.sph(0.05, sx * w, 1.3, 0, '#ffd34a', true); } lights.push({ x: 0, y: 1.6, z: 0.3, color: '#ffd08a', i: 0.8, range: 8, fire: true }); break;
      case 'throne': B.box(w, 0.5, d, 0, 0.25, 0, col); B.box(w, 1.9, 0.2, 0, 0.95, -d / 2 + 0.1, col); B.box(w * 0.6, 0.06, d * 0.6, 0, 0.53, 0.05, '#8e1f1f'); B.box(w * 0.5, 1.0, 0.04, 0, 1.1, -d / 2 + 0.22, '#8e1f1f'); for (const sx of [-1, 1]) B.box(0.12, 0.35, d, sx * (w / 2 - 0.06), 0.68, 0, col); break;
      case 'rug': B.box(w, 0.015, d, 0, 0.008, 0, col, 0.02); B.box(w * 0.86, 0.017, d * 0.8, 0, 0.009, 0, '#d8b25a', 0.02); B.box(w * 0.8, 0.019, d * 0.72, 0, 0.01, 0, col, 0.02); break;
      case 'stairs_up': { const n = 12; for (let i = 0; i < n; i++) { const y = (i + 1) * (CH * 0.92) / n; B.box(w, 0.12, d / n + 0.02, 0, y - 0.06, d / 2 - (i + 0.5) * d / n, i % 2 ? col : (U.shade ? U.shade(col, -0.08) : col)); B.box(w, y - 0.12, d / n, 0, (y - 0.12) / 2, d / 2 - (i + 0.5) * d / n, dark); } for (const sx of [-1, 1]) B.box(0.06, 0.9, d, sx * (w / 2), 0.45 + CH * 0.46, 0, dark); break; }
      case 'stairs_down': { B.box(w, 0.02, d, 0, 0.005, 0, '#0c0806', 0); for (let i = 0; i < 4; i++) B.box(w * 0.9, 0.03, d / 6, 0, 0.012, -d / 2 + (i + 0.5) * d / 6, U.shade ? U.shade(col, -0.15 - i * 0.18) : col, 0); for (const sx of [-1, 1]) { B.box(0.06, 0.9, d, sx * (w / 2), 0.45, 0, dark); B.box(0.08, 0.95, 0.08, sx * (w / 2), 0.475, d / 2, dark); B.box(0.08, 0.95, 0.08, sx * (w / 2), 0.475, -d / 2, dark); } B.box(w, 0.06, 0.06, 0, 0.9, -d / 2, dark); break; }
      case 'door': B.box(w * 0.9, 2.2, 0.08, 0, 1.1, 0, col); B.box(0.08, 0.08, 0.04, w * 0.3, 1.05, 0.06, '#c9a227'); break;
      case 'window': break; // windows are cut into the walls
      case 'cauldron': { const r = Math.min(w, d) / 2 * 0.8; B.sph(r, 0, r * 0.95, 0, '#2a2a2a'); B.cyl(r * 0.85, r * 0.85, 0.02, 0, r * 1.5, 0, '#5fd35f', 12, true); for (let i = 0; i < 3; i++) B.box(0.05, 0.4, 0.05, Math.cos(i * 2.1) * r * 0.8, 0.2, Math.sin(i * 2.1) * r * 0.8, '#222'); B.sph(0.15, 0, 0.12, 0, '#ff7a1f', true); lights.push({ x: 0, y: 1.2, z: 0, color: '#7dff8a', i: 0.8, range: 7 }); break; }
      case 'weapon_rack': B.box(w, 0.08, d, 0, 0.3, 0, col); B.box(w, 0.08, d, 0, 1.5, -0.02, col); for (const sx of [-1, 1]) B.box(0.08, 1.7, d, sx * (w / 2 - 0.04), 0.85, 0, col); for (let x = -w / 2 + 0.3; x < w / 2 - 0.2; x += 0.35) { B.box(0.05, 1.3, 0.02, x, 0.95, 0.03, '#b8bec4'); B.box(0.2, 0.04, 0.05, x, 1.35, 0.03, '#6a4a2a'); } break;
      case 'statue': B.box(w * 0.8, 0.6, d * 0.8, 0, 0.3, 0, '#8f8a80'); B.cyl(0.22, 0.28, 1.2, 0, 0.6, 0, col); B.sph(0.2, 0, 2.0, 0, col); B.box(0.8, 0.12, 0.12, 0, 1.6, 0, col); break;
      case 'plant': B.cyl(0.18, 0.24, 0.4, 0, 0, 0, '#8a5a3a', 8); for (let i = 0; i < 6; i++) B.sph(0.18 + (i % 3) * 0.04, Math.cos(i) * 0.16, 0.55 + (i % 3) * 0.14, Math.sin(i * 1.7) * 0.16, col); break;
      case 'candelabra': B.cyl(0.15, 0.2, 0.05, 0, 0, 0, col, 8); B.cyl(0.025, 0.025, 1.4, 0, 0, 0, col, 6); B.box(0.6, 0.03, 0.03, 0, 1.4, 0, col); for (const sx of [-0.3, 0, 0.3]) { B.cyl(0.025, 0.025, 0.16, sx, 1.42, 0, '#f2ead8', 6); B.sph(0.035, sx, 1.62, 0, '#ffd34a', true); } lights.push({ x: 0, y: 1.8, z: 0, color: '#ffc46a', i: 0.8, range: 8, fire: true }); break;
      case 'pillar': B.cyl(Math.min(w, d) / 2, Math.min(w, d) / 2 * 0.9, CH, 0, 0, 0, col, 12); B.box(w * 1.1, 0.2, d * 1.1, 0, 0.1, 0, col); B.box(w * 1.1, 0.2, d * 1.1, 0, CH - 0.1, 0, col); break;
      case 'trapdoor': B.box(w, 0.04, d, 0, 0.02, 0, col, 0.1); for (let i = 0; i < 4; i++) B.box(w, 0.045, 0.02, 0, 0.022, -d / 2 + (i + 0.5) * d / 4, dark); B.box(0.12, 0.05, 0.12, w * 0.3, 0.04, 0, '#3a3a3a'); break;
      case 'bathtub': { const g = new B.THREE.CylinderGeometry(0.5, 0.45, 0.6, 16); g.scale(w, 1, d); g.translate(0, 0.3, 0); B.add(g, col); const wg = new B.THREE.CylinderGeometry(0.44, 0.44, 0.02, 16); wg.scale(w, 1, d); wg.translate(0, 0.52, 0); B.add(wg, '#8fc3d8', 0.02); break; }
      default: B.box(w, 0.8, d, 0, 0.4, 0, col);
    }
  }
  const SOLID = (t) => !['rug', 'trapdoor', 'door', 'window', 'stairs_down'].includes(t);
  const HERO_FOR = (icon) => {
    const s = String(icon || '');
    if (/^(stag-head|fire-silhouette|prayer|prayer-beads|tarot-09-the-hermit|quill-ink|pointy-hat|wizard-staff|pope-crown)$/.test(s)) return 'Mage'; if (/^(swordman|pikeman|cracked-helm|centurion-helmet|spartan-helmet)$/.test(s)) return 'Knight';
    if (/^(horned-helm|brass-knuckles)$/.test(s)) return 'Barbarian'; if (/^(evil-book|cloak-dagger)$/.test(s)) return 'Rogue_Hooded'; if (/^(hiking|pirate-hat)$/.test(s)) return 'Rogue';
    if (/wizard|witch|warlock|monk|nun|priest|doctor|pilgrim|elf-face|jester/.test(s)) return 'Mage';
    if (/knight|visored|king|queen|swordwoman|elf-helmet/.test(s)) return 'Knight';
    if (/barbarian|dwarf|viking|blacksmith|farmer|cook|orc|troll|ogre|giant|minotaur/.test(s)) return 'Barbarian';
    if (/robin/.test(s)) return 'Rogue'; // hunters and rangers show their faces
    if (/hood|cowl|bandit|assassin|executioner/.test(s)) return 'Rogue_Hooded';
    return 'Rogue';
  };
  const GREET = ['Welcome, friend.', 'What brings you here?', "Don't mind the mess.", 'Can I help you with something?', 'Hm? Oh, hello.', 'Make yourself at home. Within reason.', 'Mind the cat.'];
  const BOOKS = ['"A Treatise on Owlbears"', '"The Lay of the Silver Sea"', '"Herbs of the Northern Marches"', '"Common Tongue for Halflings"', '"On the Proper Care of Swords"', '"Prayers to the Morninglord"', '"A Short History of Nearly Every Dragon"', '"Ledger, Vol. IX"'];
  const CHEST = ['some neatly folded clothes', 'a moth-eaten blanket', 'a few copper coins', 'old letters tied with string', 'a wooden toy soldier', 'spare candles and a tinderbox', 'a rusty dagger', 'nothing but dust'];

  // ---------- the room ----------
  class Room {
    constructor(E, it) {
      const THREE = E.THREE; this.E = E; this.THREE = THREE; this.it = it; this.o = it.obj; this.plan = X.interiorOf(it.obj); this.info = { name: it.obj.name || it.typeName || 'Building' };
      this.W = Math.max(10, this.plan.W || 20) * K; this.H = Math.max(10, this.plan.H || 15) * K; this.style = (this.plan.settings && this.plan.settings.floorStyle) || 'wood'; this.free = ruined(it);
      this.isRoom = true; this.exitMsg = 'You step back outside.'; this.mapMsg = "You're indoors. Step outside to use the map.";
      const P0 = this.plan.floors; const gi = groundIndex(this.plan); const below = P0.map((f, i) => i !== gi && isBelow(f)); let up = 0, dn = 0;
      this.levels = P0.map((f, i) => (i === gi ? 0 : below[i] ? -(++dn) : ++up));
      this.scene = new THREE.Scene(); this.scene.background = new THREE.Color('#0b0907');
      this.amb = new THREE.AmbientLight('#ffe8c8', 0.6); this.hemi = new THREE.HemisphereLight('#fff0d8', '#3a2a1a', 0.45); this.scene.add(this.amb, this.hemi);
      this.pl = []; for (let i = 0; i < 5; i++) { const l = new THREE.PointLight('#ffb060', 0, 10, 1.6); this.scene.add(l); this.pl.push(l); }
      this.fill = new THREE.PointLight('#ffe2b8', 4, 9, 1.4); this.scene.add(this.fill);
      this.floors = []; this.npcs = []; this.cur = -1; this.go(gi);
      const door = this.mainDoor(); this.spawn = door ? { x: door.ix, z: door.iz, yaw: door.yaw } : { x: this.W / 2, z: this.H - 1.5, yaw: Math.PI };
    }
    get infos() { return this.floors[this.cur] ? this.floors[this.cur].infos : []; }
    mainDoor() { const f = this.floors[this.cur]; return f && f.doors.find((d) => d.edge) || null; }
    go(i) {
      if (this.floors[this.cur]) this.floors[this.cur].group.visible = false; this.cur = i;
      if (!this.floors[i]) this.floors[i] = this.build(this.plan.floors[i], i); this.floors[i].group.visible = true;
      const lv = this.levels[i]; this.daylight = lv < 0 ? 0 : 1; this.cellar = lv < 0;
    }
    build(F, fi) {
      const THREE = this.THREE, E = this.E, W = this.W, H = this.H; const B = P(THREE); B.THREE = THREE; const group = new THREE.Group(); this.scene.add(group);
      const cols = []; const infos = []; const lights = []; const doors = []; const npcs = [];
      const style = this.levels[fi] < 0 ? 'stone' : this.style; const wallCol = style === 'stone' ? '#8f887c' : style === 'dirt' ? '#7a5a3a' : '#d9cbb0'; const trim = style === 'stone' ? '#6f685e' : '#4a3424';
      // floor
      if (style === 'wood') { const pw = 0.24; for (let z = 0, k = 0; z < H; z += pw, k++) { const c = ['#8a6238', '#7d5832', '#94693c', '#83603a'][k % 4]; B.box(W, 0.05, Math.min(pw - 0.01, H - z), W / 2, -0.025, z + pw / 2, c, 0.03); } }
      else if (style === 'stone') { const ts = 0.9; for (let z = 0; z < H; z += ts) for (let x = 0; x < W; x += ts) { const v = U.hash2(Math.round(x * 10), Math.round(z * 10), 3); B.box(Math.min(ts, W - x) - 0.03, 0.06, Math.min(ts, H - z) - 0.03, x + Math.min(ts, W - x) / 2, -0.03, z + Math.min(ts, H - z) / 2, v < 0.33 ? '#8a847a' : v < 0.66 ? '#7d776d' : '#948d82', 0.02); } B.box(W, 0.04, H, W / 2, -0.07, H / 2, '#3a3630', 0); }
      else { B.box(W, 0.05, H, W / 2, -0.025, H / 2, '#6b5536', 0.15); }
      // ceiling and beams (not in single-storey ruins: open to the sky)
      if (!this.free) { B.box(W, 0.1, H, W / 2, CH + 0.05, H / 2, style === 'stone' ? '#5e584f' : '#5a4430', 0.04); for (let z = 1.2; z < H - 0.5; z += 2.2) B.box(W, 0.22, 0.2, W / 2, CH - 0.11, z, trim); }
      // walls with door gaps and windows
      const objs = MA.Life ? MA.Life.floor(this.o, F, F.objects || [], E.tod, this.plan) : F.objects || []; // who is in at this hour (life-town.js)
      const edgeOf = (o) => { const m = 1.6; if (o.y >= (this.plan.H || 15) - m) return 's'; if (o.y <= m) return 'n'; if (o.x <= m) return 'w'; if (o.x >= (this.plan.W || 20) - m) return 'e'; return null; };
      const gaps = { n: [], s: [], w: [], e: [] };
      for (const o of objs) { if (o.kind !== 'furniture' || (o.type !== 'door' && o.type !== 'window')) continue; const e = edgeOf(o); if (!e) continue; const along = e === 'n' || e === 's' ? o.x * K : o.y * K; const half = Math.max(o.w, o.h) * K / 2; gaps[e].push({ a: along - half, b: along + half, door: o.type === 'door', o }); }
      const T = 0.3; const wallH = this.free ? 2.2 : CH;
      const run = (e) => {
        const len = e === 'n' || e === 's' ? W : H; const gs = gaps[e].sort((p, q) => p.a - q.a); let at = 0; const seg = (a, b, y0, y1) => { if (b - a < 0.02) return; const m = (a + b) / 2, l = b - a, hh = y1 - y0, yc = (y0 + y1) / 2; if (e === 'n') B.box(l, hh, T, m, yc, -T / 2, wallCol, 0.06); else if (e === 's') B.box(l, hh, T, m, yc, H + T / 2, wallCol, 0.06); else if (e === 'w') B.box(T, hh, l, -T / 2, yc, m, wallCol, 0.06); else B.box(T, hh, l, W + T / 2, yc, m, wallCol, 0.06); };
        for (const g of gs) { const a = U.clamp(g.a, 0, len), b = U.clamp(g.b, 0, len); seg(at, a, 0, wallH); if (g.door) { seg(a, b, 2.3, wallH); } else { seg(a, b, 0, 1.0); seg(a, b, 2.1, wallH); this.windowPane(B, e, (a + b) / 2, b - a, T); } at = Math.max(at, b); }
        seg(at, len, 0, wallH);
      };
      for (const e of ['n', 's', 'w', 'e']) run(e);
      // corner posts, skirting and timber framing
      for (const [x, z] of [[0, 0], [W, 0], [0, H], [W, H]]) B.box(0.34, wallH, 0.34, x, wallH / 2, z, trim);
      if (style === 'wood' && !this.free) { for (let x = 2.4; x < W - 1; x += 2.4) { B.box(0.16, CH, 0.06, x, CH / 2, 0.03, trim); B.box(0.16, CH, 0.06, x, CH / 2, H - 0.03, trim); } for (let z = 2.4; z < H - 1; z += 2.4) { B.box(0.06, CH, 0.16, 0.03, CH / 2, z, trim); B.box(0.06, CH, 0.16, W - 0.03, CH / 2, z, trim); } B.box(W, 0.18, 0.06, W / 2, CH - 0.5, 0.03, trim); B.box(W, 0.18, 0.06, W / 2, CH - 0.5, H - 0.03, trim); }
      cols.push({ wall: true, x: W / 2, z: -T / 2, hw: W / 2 + T, hd: T / 2, c: 1, s: 0 }, { wall: true, x: W / 2, z: H + T / 2, hw: W / 2 + T, hd: T / 2, c: 1, s: 0 }, { wall: true, x: -T / 2, z: H / 2, hw: T / 2, hd: H / 2 + T, c: 1, s: 0 }, { wall: true, x: W + T / 2, z: H / 2, hw: T / 2, hd: H / 2 + T, c: 1, s: 0 });
      // interior walls
      for (const l of F.lines || []) { if (!l.points || l.points.length < 2) continue; const wd = Math.max(0.15, (l.width || 0.8) * K); const pts = l.points.slice(); if (l.closed) pts.push(pts[0]); for (let i = 0; i < pts.length - 1; i++) { const ax = pts[i][0] * K, az = pts[i][1] * K, bx = pts[i + 1][0] * K, bz = pts[i + 1][1] * K; const L = Math.hypot(bx - ax, bz - az); if (L < 0.05) continue; const ang = Math.atan2(bz - az, bx - ax); const g = new THREE.BoxGeometry(L + wd, wallH, wd); g.rotateY(-ang); g.translate((ax + bx) / 2, wallH / 2, (az + bz) / 2); B.add(g, wallCol, 0.06); cols.push({ wall: true, x: (ax + bx) / 2, z: (az + bz) / 2, hw: (L + wd) / 2, hd: wd / 2, c: Math.cos(ang), s: Math.sin(ang) }); } }
      // furniture, NPCs and items
      const has = (i) => i >= 0 && i < this.plan.floors.length; const lvl = this.levels[fi]; const toward = (d) => this.levels.indexOf(lvl + d);
      for (const o of objs) {
        const x = o.x * K, z = o.y * K, rot = o.rot || 0;
        if (o.kind === 'furniture') {
          if (o.type === 'window' && edgeOf(o)) continue;
          if (o.type === 'door' && edgeOf(o)) { const e = edgeOf(o); const inward = { s: [0, -1, Math.PI], n: [0, 1, 0], w: [1, 0, Math.PI / 2], e: [-1, 0, -Math.PI / 2] }[e]; const ex = e === 'w' ? 0 : e === 'e' ? W : x, ez = e === 'n' ? 0 : e === 's' ? H : z; doors.push({ edge: e, x: ex, z: ez, ix: ex + inward[0] * 1.6, iz: ez + inward[1] * 1.6, yaw: inward[2] }); this.doorLeaf(B, o, e, ex, ez); if (lvl === 0) infos.push({ kind: 'exit', x: ex + inward[0] * 0.8, z: ez + inward[1] * 0.8, y: 0, r: 1.6, name: 'Leave ' + this.info.name }); continue; }
          const def = MA.FURNITURE && MA.FURNITURE[o.type] || {}; const w = (o.w || def.w || 3) * K, d = (o.h || def.h || 3) * K; const ls = []; const before = B.parts.length, beforeG = B.glow.length; furniture(B, o, w, d, ls);
          const m = new THREE.Matrix4().makeRotationY(-rot).setPosition(x, 0, z); for (let k = before; k < B.parts.length; k++) B.parts[k].applyMatrix4(m); for (let k = beforeG; k < B.glow.length; k++) B.glow[k].applyMatrix4(m);
          for (const l of ls) { const v = new THREE.Vector3(l.x, l.y, l.z).applyMatrix4(m); lights.push(Object.assign({}, l, { x: v.x, y: v.y, z: v.z })); }
          if (SOLID(o.type)) cols.push({ x, z, hw: w / 2 * 0.95, hd: d / 2 * 0.95, c: Math.cos(rot), s: Math.sin(rot) });
          if (o.type === 'stairs_up' && has(toward(1))) infos.push({ kind: 'stairs', to: toward(1), dir: 1, x: x + Math.sin(rot) * d / 2, z: z + Math.cos(rot) * d / 2 + 0, y: 0, r: Math.max(w, d) / 2 + 0.6, name: this.plan.floors[toward(1)].name || 'Upstairs', o });
          else if (o.type === 'stairs_down' && has(toward(-1))) infos.push({ kind: 'stairs', to: toward(-1), dir: -1, x, z, y: 0, r: Math.max(w, d) / 2 + 0.8, name: this.plan.floors[toward(-1)].name || 'Downstairs', o });
          else if (o.type === 'trapdoor' && has(toward(-1))) infos.push({ kind: 'stairs', to: toward(-1), dir: -1, x, z, y: 0, r: Math.max(w, d) / 2 + 0.6, name: this.plan.floors[toward(-1)].name || 'Below', o });
          else if (o.type === 'chest' || o.type === 'bookshelf' || ((o.type === 'bed' || o.type === 'double_bed' || o.type === 'bunk') && !this.free)) infos.push({ kind: 'furn', type: o.type, o, x, z, y: 0, r: Math.max(w, d) / 2 + 0.5, name: o.name || def.name });
        } else if (o.kind === 'npc') {
          if (o.hidden && !E.dm) continue; if (this.free && !o.name) continue; const n = { o, x, z, yaw: rot ? -rot + Math.PI : 0, model: null }; npcs.push(n); cols.push({ npc: true, x, z, hw: 0.35, hd: 0.35, c: 1, s: 0 }); infos.push({ kind: 'npc', npc: n, o, x, z, y: 0, r: 1.3, name: o.name || o.role || 'Someone' }); this.loadNpc(n, group);
        } else if (o.kind === 'item') {
          if (o.hidden && !E.dm) continue; B.box(0.32, 0.22, 0.24, x, 0.11, z, '#7a5a34'); B.sph(0.07, x, 0.32, z, '#ffd76a', true); infos.push({ kind: 'item', o, x, z, y: 0, r: 1.2, name: o.name || 'Something' }); lights.push({ x, y: 0.6, z, color: '#ffd76a', i: 0.25, range: 3 });
        }
      }
      // a hanging lantern in every room, and daylight through the door
      lights.push({ x: W / 2, y: CH - 0.6, z: H / 2, color: '#ffcf8a', i: 0.9, range: Math.max(W, H) * 0.9, lamp: true }); if (!this.free) { B.cyl(0.02, 0.02, 0.5, W / 2, CH - 0.5, H / 2, '#3a3a3a', 6); B.cyl(0.14, 0.1, 0.26, W / 2, CH - 0.82, H / 2, '#ffcf6a', 8, true); }
      const merged = (arr, mat) => { if (!arr.length) return; const m = new THREE.Mesh(THREE.BufferGeometryUtils.mergeGeometries(arr), mat); m.receiveShadow = false; group.add(m); };
      merged(B.parts, new THREE.MeshLambertMaterial({ vertexColors: true })); merged(B.glow, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
      return { group, cols, infos, lights, doors, npcs };
    }
    windowPane(B, e, at, len, T) { const W = this.W, H = this.H; const y = 1.55, h = 1.1; const glass = '#cfe4ff'; const pos = e === 'n' ? [at, y, -T / 2] : e === 's' ? [at, y, H + T / 2] : e === 'w' ? [-T / 2, y, at] : [W + T / 2, y, at]; const ns = e === 'n' || e === 's'; B.box(ns ? len : 0.06, h, ns ? 0.06 : len, pos[0], pos[1], pos[2], glass, 0, true); B.box(ns ? 0.06 : 0.1, h, ns ? 0.1 : 0.06, pos[0], pos[1], pos[2], '#4a3424'); B.box(ns ? len : 0.1, 0.06, ns ? 0.1 : len, pos[0], pos[1], pos[2], '#4a3424'); this.windows = (this.windows || 0) + 1; }
    doorLeaf(B, o, e, x, z) { const ns = e === 'n' || e === 's'; const w = Math.max(o.w, o.h) * K; const off = e === 's' ? 0.04 : e === 'n' ? -0.04 : 0; B.box(ns ? w * 0.92 : 0.08, 2.25, ns ? 0.08 : w * 0.92, x + (e === 'w' ? -0.04 : e === 'e' ? 0.04 : 0), 1.125, z + off, '#5a3b22', 0.08); B.box(ns ? w + 0.2 : 0.36, 0.16, ns ? 0.36 : w + 0.2, x, 2.32, z, '#3e2a18'); }
    async loadNpc(n, group) {
      const THREE = this.THREE, E = this.E; const key = HERO_FOR(n.o.type); X._glb = X._glb || {};
      try {
        if (!X._glb[key]) X._glb[key] = X.parseGLB(THREE, key); const g = await X._glb[key]; if (this.disposed) return;
        const m = THREE.SkeletonUtils.clone(g.scene); m.scale.setScalar(X.HERO_SCALE); m.position.set(n.x, 0, n.z); m.rotation.y = n.yaw;
        m.traverse((q) => { if (q.isMesh) { q.frustumCulled = false; const old = q.material; q.material = new THREE.MeshLambertMaterial({ map: old.map, color: old.color }); } });
        if (MA.Species && MA.Species.dress3D) { try { MA.Species.dress3D(THREE, m, MA.Species.lookFor(n.o)); } catch (e) { console.warn('species', e); } }
        group.add(m); n.model = m; n.mixer = new THREE.AnimationMixer(m); const clip = E.anims.find((c) => c.name === 'Idle'); if (clip) { const a = n.mixer.clipAction(clip); a.play(); a.time = Math.random() * clip.duration; }
      } catch (e) { console.warn('npc', e); }
    }
    groundAt() { return 0; }
    ceilAt() { return this.free ? 30 : CH; }
    collide(p, R) {
      const f = this.floors[this.cur]; if (!f) return;
      for (const b of f.cols) { const dx = p.x - b.x, dz = p.z - b.z; if (Math.abs(dx) > b.hw + b.hd + R + 1 && Math.abs(dz) > b.hw + b.hd + R + 1) continue; const lx = dx * b.c + dz * b.s, lz = -dx * b.s + dz * b.c; const qx = U.clamp(lx, -b.hw, b.hw), qz = U.clamp(lz, -b.hd, b.hd); let ex = lx - qx, ez = lz - qz; let d = Math.hypot(ex, ez);
        if (d >= R) continue; if (d < 1e-5) { const px = b.hw - Math.abs(lx), pz = b.hd - Math.abs(lz); if (px < pz) { ex = Math.sign(lx) || 1; ez = 0; d = 0; const push = px + R; p.x += ex * push * b.c; p.z += ex * push * b.s; } else { const push = pz + R; const sz = Math.sign(lz) || 1; p.x += -sz * push * b.s; p.z += sz * push * b.c; } continue; }
        const push = R - d; const nx = ex / d, nz = ez / d; p.x += (nx * b.c - nz * b.s) * push; p.z += (nx * b.s + nz * b.c) * push; }
      p.x = U.clamp(p.x, R, this.W - R); p.z = U.clamp(p.z, R, this.H - R);
    }
    clampCam(head, dir, dist) {
      dist = Math.min(dist, 4.6); const f = this.floors[this.cur];
      for (let i = 1; i <= 14; i++) { const t = i / 14 * dist; const x = head.x + dir.x * t, y = head.y + dir.y * t, z = head.z + dir.z * t; let hit = x < 0.25 || z < 0.25 || x > this.W - 0.25 || z > this.H - 0.25 || y > this.ceilAt() - 0.25 || y < 0.25;
        if (!hit && f) for (const b of f.cols) { if (!b.wall) continue; const dx = x - b.x, dz = z - b.z; const lx = dx * b.c + dz * b.s, lz = -dx * b.s + dz * b.c; if (Math.abs(lx) < b.hw + 0.15 && Math.abs(lz) < b.hd + 0.15) { hit = true; break; } }
        if (hit) return Math.max(0.5, t - 0.35); }
      return dist;
    }
    update(dt) {
      const E = this.E, p = E.player.pos; const f = this.floors[this.cur]; if (!f) return; const day = this.daylight * U.clamp(1 - E.night, 0, 1);
      this.amb.intensity = (this.cellar ? 0.25 : 0.38) + day * 0.45; this.hemi.intensity = 0.2 + day * 0.4; this.fill.position.set(p.x, p.y + 2.6, p.z);
      const near = f.lights.map((l) => [Math.hypot(l.x - p.x, l.z - p.z), l]).sort((a, b) => a[0] - b[0]);
      this.pl.forEach((L, i) => { const n = near[i]; if (!n) { L.intensity = 0; return; } const l = n[1]; L.position.set(l.x, l.y, l.z); L.color.set(l.color); L.distance = l.range; L.intensity = l.i * 9 * (l.fire ? 0.85 + Math.random() * 0.3 : 1) * (l.lamp ? 1 - day * 0.5 : 1); });
      for (const n of f.npcs) { if (!n.model) continue; n.mixer.update(dt); const dx = p.x - n.x, dz = p.z - n.z; const want = Math.hypot(dx, dz) < 4.5 ? Math.atan2(dx, dz) : n.yaw; let dy = want - n.model.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); n.model.rotation.y += dy * Math.min(1, dt * 4); }
      if (E.fx) for (const l of f.lights) if (l.fire && Math.random() < dt * 8) E.fx.emit(E.fx.p, { x: l.x + (Math.random() - 0.5) * 0.3, y: l.y - 0.2, z: l.z - 0.1, vx: 0, vy: 0.8, vz: 0, life: 0.45, r: 1, g: 0.55, b: 0.15, s: 0.18, grav: -0.2 });
    }
    drawMini(c, S, p) {
      c.fillStyle = '#100c09'; c.fillRect(0, 0, S, S); const sc = S / 26; c.save(); c.translate(S / 2, S / 2); c.scale(sc, sc); c.translate(-p.x, -p.z);
      c.fillStyle = '#6a5238'; c.fillRect(0, 0, this.W, this.H); c.strokeStyle = '#d8c49a'; c.lineWidth = 0.25; c.strokeRect(0, 0, this.W, this.H);
      const f = this.floors[this.cur]; if (f) { c.fillStyle = '#3a2a1a'; for (const b of f.cols) { if (b.npc) continue; c.save(); c.translate(b.x, b.z); c.rotate(Math.atan2(b.s, b.c)); c.fillRect(-b.hw, -b.hd, b.hw * 2, b.hd * 2); c.restore(); } c.fillStyle = '#e8c040'; for (const it of f.infos) if (it.kind === 'npc' || it.kind === 'stairs' || it.kind === 'exit') { c.beginPath(); c.arc(it.x, it.z, 0.35, 0, 6.283); c.fill(); } }
      c.restore();
    }
    async changeFloor(info) {
      const E = this.E; if (this.busy) return; this.busy = true; E.cave_transition = true; await E.hud.fade(true);
      const from = this.levels[this.cur]; this.go(info.to); const f = this.floors[this.cur]; const back = f.infos.find((s) => s.kind === 'stairs' && this.levels[s.to] === from);
      const sp = back ? { x: back.x, z: back.z } : { x: this.W / 2, z: this.H / 2 }; let yaw = E.player.yaw; if (back) { yaw = Math.atan2(this.W / 2 - sp.x, this.H / 2 - sp.z); sp.x += Math.sin(yaw) * (back.r + 0.2); sp.z += Math.cos(yaw) * (back.r + 0.2); }
      E.player.teleport(sp.x, sp.z, yaw); this.collide(E.player.pos, 0.45);
      await new Promise((r) => setTimeout(r, 120)); await E.hud.fade(false); E.cave_transition = false; this.busy = false; E.hud.reveal(this.plan.floors[this.cur].name || 'Floor', this.info.name);
    }
    dispose() { this.disposed = true; this.scene.traverse((o) => { if (o.geometry && !o.isSkinnedMesh) o.geometry.dispose(); if (o.material && o.material.dispose) o.material.dispose(); }); }
  }
  X.Room = Room;

  // ---------- go in / come out ----------
  X.enterBuilding = async function (E, it) {
    if (E.caveBusy || E.cave) return; E.caveBusy = true; E.cave_transition = true; await E.hud.fade(true);
    const ang = it.ang || 0, L = (it.d || 8) / 2 + 2.2; E.returnFrom = { x: it.x - Math.sin(ang) * L, z: it.z + Math.cos(ang) * L, yaw: -ang };
    let room; try { room = new Room(E, it); } catch (e) { console.error(e); E.hud.toast('The door is stuck.'); await E.hud.fade(false); E.cave_transition = false; E.caveBusy = false; return; }
    E.cave = room; room.scene.add(E.player.model); room.scene.add(E.player.glider); room.scene.add(E.fx.points); room.scene.add(E.fx.smoke);
    E.player.teleport(room.spawn.x, room.spawn.z, room.spawn.yaw); E.player.camDistS = Math.min(E.player.camDistS || 4, 4); E.camera.far = 200; E.camera.updateProjectionMatrix();
    await new Promise((r) => setTimeout(r, 120)); await E.hud.fade(false); E.cave_transition = false; E.caveBusy = false;
    E.hud.reveal(room.info.name, room.free ? 'Ruins' : (room.plan.floors[room.cur].name || 'Inside'));
  };
  X.talkTo = function (E, info) {
    const o = info.o; const hud = E.hud; const greet = U.rng(U.hashStr(o.id || o.name || 'x') + Math.floor(E.time / 30)).pick(GREET);
    const rows = [['Says', '"' + greet + '"']]; if (o.description) rows.push(['Looks', o.description]); if (MA.Folk && o.person) rows.push(...MA.Folk.tell(o, hud.E.cave.o)); if (o.notes && E.dm) rows.push(['Secret (DM)', o.notes]);
    hud.showNote(o.name || 'Someone', (o.role || 'Resident') + (MA.Species && MA.Species.labelFor(o) ? ' · ' + MA.Species.labelFor(o) : '') + ' · ' + hud.E.cave.info.name, rows.map((r) => r[0] + ': ' + r[1]).join('\n\n'), o.hidden);
  };
  X.useFurniture = function (E, info) {
    const hud = E.hud; const r = U.rng((Math.random() * 1e9) | 0);
    if (info.type === 'bookshelf') hud.toast('You leaf through ' + r.pick(BOOKS) + ' and put it back.', 3200);
    else if (info.type === 'chest') { if (info.o.notes && E.dm) hud.showNote(info.name, 'Chest', info.o.notes); else hud.toast('Inside: ' + r.pick(CHEST) + '.', 3000); }
    else { const room = E.cave; const inn = room && ['inn', 'tavern'].includes(room.o.type); if (!inn && room && room.o.type && !['cottage', 'wooden_house', 'stone_house'].includes(room.o.type)) { hud.toast("This isn't your bed."); return; } hud.fade(true).then(() => { E.tod = 7.5; setTimeout(() => { hud.fade(false); hud.toast(inn ? 'You rent a bed for the night and wake at dawn, well rested.' : 'Your host lets you sleep by the fire. You wake at dawn, well rested.', 4000); E.player.stamina = E.player.staminaMax || 1; }, 600); }); }
  };
})(window.MA = window.MA || {});
