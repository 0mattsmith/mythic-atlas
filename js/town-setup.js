/* D&D Map Builder - "build a new town / cave" dialogs: size, start empty or auto-fill, optional features */
'use strict';
(function (MA) {
  const U = MA.util, { h } = MA.dom;

  // small style block for the setup dialogs (kept here so the shared stylesheet stays untouched)
  const css = `.ts-sizes{display:flex;gap:4px;flex-wrap:wrap}.ts-size{flex:1 1 0;min-width:62px;padding:6px 4px;border:1px solid #a88a50;border-radius:4px;background:#fffaf0;cursor:pointer;font-family:var(--serif);font-size:13px;color:var(--ink);line-height:1.15}.ts-size small{display:block;font-size:10.5px;color:#7a6040}.ts-size.on{background:#8a6a24;border-color:#5a3b22;color:#fff8e6}.ts-size.on small{color:#f3e2b8}
.ts-fill{margin:10px 0 4px;padding:8px 10px;border:1px solid #c9a96a;border-radius:5px;background:rgba(255,250,235,.6)}.ts-fill .fld.chk span{font-weight:bold}.ts-fill p{margin:4px 0 0 22px;font-size:12px;color:#6b5338}
.ts-opts-t{margin:10px 0 2px;font-family:var(--title);font-size:12px;letter-spacing:.06em;color:#5b4630}.ts-opts{display:grid;grid-template-columns:1fr 1fr;gap:2px 10px}.ts-opts .fld.chk{margin:2px 0}.ts-g{grid-column:1/-1;margin:6px 0 1px;font:14px var(--hand);color:#7a3a22}.wide .ts-opts{grid-template-columns:repeat(auto-fill,minmax(200px,1fr))}.ts-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;margin:2px 0 8px}.ts-card{display:block;padding:5px 6px 7px;border:1px solid #a88a50;border-radius:5px;background:#fffaf0;text-align:left;color:var(--ink);cursor:pointer}.ts-card:hover{background:#fff}.ts-card.on{border-color:#7a2a1a;box-shadow:inset 0 0 0 2px #7a2a1a}.ts-card b{display:block;margin-top:4px;font:16px/1.15 var(--hand)}.ts-card small{display:block;font:13px/1.25 var(--serif);color:#5b4630}.ts-pic{position:relative;display:block}.ts-pic img{display:block;width:100%;border-radius:3px}.ts-pic i{position:absolute;inset:0;display:grid;place-items:center}.ts-pic svg{width:44px;height:44px;fill:#f8eed4}
.ts-note{font-size:12px;color:#6b5338;margin-top:8px}`;
  if (!document.getElementById('ts-style')) document.head.appendChild(h('style', { id: 'ts-style' }, css));

  // dialog shared by towns and caves. cfg: { title, intro, types?, type, sizes, size, baseSize(type)->[w,h], unit, fillLabel, fillHint, features:[[key,label]], defaults(type)->{key:bool}, fill, okLabel, note }
  function setupDialog(cfg) {
    const st = { type: cfg.type, size: cfg.size || 'medium', fill: !!cfg.fill, f: {} };
    const body = h('div', { class: 'form' }); if (cfg.intro) body.appendChild(h('p', {}, cfg.intro));
    let typeSel = null; if (cfg.types) { typeSel = h('select', {}, cfg.types.map(([k, n]) => h('option', { value: k, selected: k === st.type }, n))); body.appendChild(h('label', { class: 'fld' }, h('span', {}, cfg.typeLabel || 'Type'), typeSel)); }
    body.appendChild(h('div', { class: 'fld' }, h('span', {}, 'Size')));
    const sizes = h('div', { class: 'ts-sizes' }); body.appendChild(sizes);
    const drawSizes = () => { sizes.innerHTML = ''; for (const [k, s] of Object.entries(cfg.sizes)) { const [bw, bh] = cfg.baseSize(st.type); const w = Math.round(bw * s.k / 10) * 10, hh = Math.round(bh * s.k / 10) * 10; sizes.appendChild(h('button', { type: 'button', class: 'ts-size' + (k === st.size ? ' on' : ''), onclick: () => { st.size = k; drawSizes(); } }, s.name, h('small', {}, `${w} × ${hh} ${cfg.unit}`))); } };
    drawSizes();
    let groundSel = null; if (cfg.grounds) { groundSel = h('select', {}, cfg.grounds.map(([k, n]) => h('option', { value: k, selected: k === (cfg.ground || 'world') }, n))); body.appendChild(h('label', { class: 'fld' }, h('span', {}, cfg.groundLabel || 'Ground'), groundSel)); }
    const fillBox = h('input', { type: 'checkbox', checked: st.fill });
    // cfg.starts: cards to choose from instead of the tick box, [{ key, name, note, pic, icon }]; 'rock' starts empty
    if (cfg.starts) { st.start = cfg.start; const cards = cfg.starts.map((s) => h('button', { type: 'button', class: 'ts-card' + (s.key === st.start ? ' on' : ''), 'aria-pressed': String(s.key === st.start), title: s.note, onclick: (e) => { st.start = s.key; for (const c of cards) { const on = c === e.currentTarget; c.classList.toggle('on', on); c.setAttribute('aria-pressed', String(on)); } const fill = s.key !== 'rock'; if (fill !== st.fill) { st.fill = fill; applyDefaults(); } } }, h('span', { class: 'ts-pic' }, h('img', { src: s.pic, alt: '' }), s.icon ? h('i', { html: MA.icon.svg(s.icon) }) : null), h('b', {}, s.name), h('small', {}, s.note))); body.append(h('div', { class: 'fld' }, h('span', {}, 'Layout')), h('div', { class: 'ts-cards' }, cards)); }
    else body.appendChild(h('div', { class: 'ts-fill' }, h('label', { class: 'fld chk' }, fillBox, h('span', {}, cfg.fillLabel)), h('p', {}, cfg.fillHint)));
    const drawBox = cfg.drawLabel ? h('input', { type: 'checkbox' }) : null; if (drawBox) body.appendChild(h('div', { class: 'ts-fill' }, h('label', { class: 'fld chk' }, drawBox, h('span', {}, cfg.drawLabel)), h('p', {}, cfg.drawHint)));
    body.appendChild(h('div', { class: 'ts-opts-t' }, cfg.featuresTitle || 'INCLUDE (OPTIONAL)'));
    const opts = h('div', { class: 'ts-opts' }); body.appendChild(opts); const boxes = {};
    let grp = ''; for (const [k, label, g] of cfg.features) { if (cfg.groups && g !== grp) opts.appendChild(h('div', { class: 'ts-g' }, grp = g)); const b = h('input', { type: 'checkbox' }); boxes[k] = b; opts.appendChild(h('label', { class: 'fld chk' }, b, h('span', {}, label))); }
    const applyDefaults = () => { const d = st.fill ? cfg.defaults(st.type) : (cfg.emptyDefaults ? cfg.emptyDefaults(st.type) : {}); for (const k of Object.keys(boxes)) boxes[k].checked = !!d[k]; };
    applyDefaults();
    fillBox.onchange = () => { st.fill = fillBox.checked; if (drawBox && st.fill) drawBox.checked = false; applyDefaults(); }; if (drawBox) drawBox.onchange = () => { if (drawBox.checked && st.fill) { st.fill = fillBox.checked = false; applyDefaults(); } };
    if (typeSel) typeSel.onchange = () => { st.type = typeSel.value; drawSizes(); applyDefaults(); };
    const extra = cfg.extra ? cfg.extra(st) : null; if (extra) body.appendChild(extra.el); // more settings from another file
    if (cfg.note) body.appendChild(h('div', { class: 'ts-note' }, cfg.note));
    return MA.dom.modal({ title: cfg.title, body, wide: !!cfg.starts, buttons: [{ label: 'Cancel', value: null }, { label: cfg.okLabel || 'Build', primary: true, value: () => { const o = { type: st.type, size: st.size, fill: st.fill }; if (cfg.starts) o.layout = st.start; if (drawBox && drawBox.checked) o.outline = true; if (groundSel) o.ground = groundSel.value; for (const [k, b] of Object.entries(boxes)) o[k] = b.checked; if (extra) Object.assign(o, extra.read()); return o; } }] });
  }

  const TOWN_FEATURES = [['roads', 'Roads'], ['market', 'Market & stalls'], ['tavern', 'Tavern / inn'], ['temple', 'Temple / shrine'], ['river', 'River'], ['coast', 'Sea & harbour coast'], ['walls', 'Walls / palisade'], ['farms', 'Farms'], ['trees', 'Trees & woodland'], ['districts', 'Named districts']];
  const townDefaults = (t0) => { const type = (MA.SETTLEMENTS[t0] || {}).base || t0; const V = (MA.TownGen.VARIANTS || {})[t0]; return V ? variantDefaults(type, V) : baseDefaults(type); };
  const r0 = Object.assign(() => 0.3, { pick: (a) => a[0] });
  const variantDefaults = (type, V) => { const d = baseDefaults(type); const sp = V.specials ? V.specials(r0) : []; if (V.specials) { d.market = sp.includes('market'); d.temple = sp.includes('temple') || sp.includes('shrine') || V.center === 'temple'; d.tavern = sp.includes('tavern') || sp.includes('inn') || V.center === 'inn'; } if (V.coast) d.coast = true; if ('walls' in V) d.walls = !!(typeof V.walls === 'function' ? V.walls(r0) : V.walls); if ('farms' in V) d.farms = !!V.farms; if (V.noDistricts) d.districts = false; if (V.river) d.river = true; return d; };
  const baseDefaults = (type) => ({ roads: true, trees: true, tavern: type !== 'ruins', market: ['town', 'city', 'fortified', 'port'].includes(type), temple: ['town', 'city', 'fortified', 'port', 'village', 'ruins'].includes(type), coast: type === 'port', walls: ['fortified', 'castle'].includes(type), farms: ['village', 'farming', 'town', 'castle'].includes(type), districts: ['city', 'fortified', 'port'].includes(type), river: false });
  const defaultSize = (t0) => { if (t0 === 'hamlet' || t0 === 'nomad_camp') return 'small'; const type = (MA.SETTLEMENTS[t0] || {}).base || t0; return ['village', 'farming', 'mining', 'ruins'].includes(type) ? 'small' : 'medium'; };

  // ---- town ground textures (town.terrain)
  const GROUND = {
    grass: { name: 'Grassy', c: '#9fb86a', p: '#e4d5ab' }, meadow: { name: 'Natural meadow', c: '#8fb05c', p: '#dcd4a2' }, snow: { name: 'Snowy', c: '#e9eef2', p: '#eee9dc' },
    mud: { name: 'Muddy', c: '#8a7050', p: '#cdb48a' }, gravel: { name: 'Gravelly / rocky', c: '#aaa596', p: '#d9cfb6' }, sand: { name: 'Sandy', c: '#e0cc96', p: '#ecdcaa' },
    swamp: { name: 'Boggy / swamp', c: '#76864e', p: '#c9c391' }, paved: { name: 'Paved stone', c: '#c3baa9', p: '#dcd2bb' },
  };
  const FROM_WORLD = { grass: 'grass', plains: 'grass', valley: 'meadow', farmland: 'grass', forest: 'meadow', ancient: 'meadow', hills: 'meadow', mountains: 'gravel', cliffs: 'gravel', volcanic: 'gravel', desert: 'sand', dunes: 'sand', beach: 'sand', swamp: 'swamp', marsh: 'swamp', snow: 'snow', tundra: 'snow', lake: 'grass' };
  MA.TownGround = {
    LIST: [['world', 'Match the world map'], ...Object.entries(GROUND).map(([k, v]) => [k, v.name])],
    fromWorld(w, stl) { try { if (!w || !w.terrain || !stl) return 'grass'; const x = U.clamp(Math.floor(stl.x), 0, w.W - 1), y = U.clamp(Math.floor(stl.y), 0, w.H - 1); const t = MA.TERRAIN[w.terrain[y * w.W + x]]; return FROM_WORLD[t && t.key] || 'grass'; } catch (e) { return 'grass'; } },
    fromKey(k) { return FROM_WORLD[k] || 'grass'; },
    resolve(k, stl) { return !k || k === 'world' ? this.fromWorld(MA.app && MA.app.world, stl) : (GROUND[k] ? k : 'grass'); },
    color(k, paper) { const g = GROUND[k]; return g ? (paper ? g.p : g.c) : null; },
    // texture details baked into the town's ground bitmap
    detail(g, W, H, k, paper) { const r = U.rng(9137 + W * 7 + H); const A = paper ? 0.55 : 1; const blot = (n, rmin, rmax, col) => { g.fillStyle = col; for (let i = 0; i < n; i++) { const x = r() * W, y = r() * H, rr = rmin + r() * (rmax - rmin); g.beginPath(); g.ellipse(x, y, rr, rr * (0.5 + r() * 0.5), r() * Math.PI, 0, Math.PI * 2); g.fill(); } };
      const dots = (n, s0, s1, col) => { g.fillStyle = col; for (let i = 0; i < n; i++) { const s = s0 + r() * (s1 - s0); g.fillRect(r() * W, r() * H, s, s); } }; const area = W * H / 10000;
      g.save(); g.globalAlpha = A;
      if (k === 'grass') { blot(area * 3, 8, 30, 'rgba(60,90,30,0.07)'); dots(area * 60, 0.8, 1.8, 'rgba(50,80,25,0.18)'); }
      else if (k === 'meadow') { blot(area * 4, 10, 40, 'rgba(50,90,30,0.09)'); dots(area * 50, 0.8, 1.8, 'rgba(40,80,25,0.2)'); for (const c of ['rgba(240,220,90,0.6)', 'rgba(230,240,250,0.6)', 'rgba(200,120,200,0.5)']) dots(area * 10, 0.8, 1.4, c); }
      else if (k === 'snow') { blot(area * 4, 10, 45, 'rgba(255,255,255,0.45)'); blot(area * 3, 6, 25, 'rgba(150,170,195,0.12)'); g.strokeStyle = 'rgba(140,160,185,0.18)'; g.lineWidth = 0.8; for (let i = 0; i < area * 6; i++) { const x = r() * W, y = r() * H, l = 10 + r() * 30; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - 3 - r() * 4, x + l, y); g.stroke(); } }
      else if (k === 'mud') { blot(area * 5, 6, 30, 'rgba(60,40,20,0.16)'); blot(area * 1.2, 3, 10, paper ? 'rgba(120,140,140,0.35)' : 'rgba(90,110,115,0.45)'); dots(area * 40, 0.8, 2, 'rgba(50,35,20,0.2)'); }
      else if (k === 'gravel') { dots(area * 260, 0.6, 2.2, 'rgba(70,65,55,0.25)'); dots(area * 120, 0.6, 1.8, 'rgba(255,255,250,0.3)'); blot(area * 2, 8, 30, 'rgba(90,85,70,0.08)'); }
      else if (k === 'sand') { g.strokeStyle = 'rgba(150,115,60,0.18)'; g.lineWidth = 0.9; for (let i = 0; i < area * 10; i++) { const x = r() * W, y = r() * H, l = 15 + r() * 35; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + l * 0.3, y - 3, x + l * 0.7, y + 3, x + l, y); g.stroke(); } dots(area * 40, 0.6, 1.4, 'rgba(140,105,50,0.2)'); }
      else if (k === 'swamp') { blot(area * 3, 8, 28, paper ? 'rgba(120,140,120,0.3)' : 'rgba(70,95,80,0.4)'); blot(area * 4, 6, 25, 'rgba(40,60,25,0.14)'); dots(area * 40, 1, 2.5, 'rgba(60,85,35,0.3)'); }
      else if (k === 'paved') { g.strokeStyle = 'rgba(80,70,55,0.22)'; g.lineWidth = 0.6; const s = 9; for (let y = 0; y < H; y += s) { const off = ((y / s) % 2) * s / 2; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); g.beginPath(); for (let x = off; x < W; x += s * 1.4) { g.moveTo(x, y); g.lineTo(x, y + s); } g.stroke(); } blot(area * 2, 10, 30, 'rgba(90,80,60,0.06)'); }
      g.restore(); },
  };

  MA.TownSetup = {
    // returns null (cancelled) or { type, size, fill, roads, market, ... } for MA.TownGen.generate
    open(stl, rebuild) {
      const d0 = MA.SETTLEMENTS[stl.type] || MA.SETTLEMENTS.village; let WCX = null; try { WCX = MA.TownGen && MA.TownGen.worldContext ? MA.TownGen.worldContext(stl, d0.size[0], d0.size[1], {}) : null; } catch (e) { WCX = null; }
      return setupDialog({
        title: (rebuild ? 'Rebuild ' : 'Build ') + stl.name, intro: rebuild ? 'This replaces everything in the town with a new layout. You can undo with Ctrl+Z.' : 'Design this settlement from scratch. It starts as an empty map unless you ask for it to be filled in.',
        types: Object.entries(MA.SETTLEMENTS).map(([k, v]) => [k, v.name]), typeLabel: 'Settlement type', type: stl.type, sizes: MA.TOWN_SIZES, size: defaultSize(stl.type), unit: 'ft',
        baseSize: (t) => (MA.SETTLEMENTS[t] || MA.SETTLEMENTS.village).size,
        fill: !!rebuild, fillLabel: 'Fill it with buildings automatically', fillHint: 'Houses, shops, roads, trees and points of interest, laid out for the settlement type. Leave this unticked to start with an empty map and only the extras you tick below.',
        drawLabel: MA.TownOutline ? 'Draw the outline and main streets myself' : '', drawHint: 'The map opens empty. Draw the edge of the town and its main streets, and the app fills in the buildings around them.',
        grounds: MA.TownGround.LIST, groundLabel: 'Ground texture', ground: (() => { const w = MA.app && MA.app.world; const t = rebuild && w && stl.townId && w.towns[stl.townId]; return (t && t.terrain) || (stl.type === 'canal_city' ? 'paved' : 'world'); })(),
        features: WCX ? [['world', 'Follow the world map (sea, rivers, roads, land)']].concat(TOWN_FEATURES) : TOWN_FEATURES,
        defaults: (t) => { const d = townDefaults(t); if (WCX) { d.world = true; d.coast = WCX.hasWater; d.river = WCX.rivers.length > 0; } return d; },
        emptyDefaults: () => (WCX ? { world: true, coast: WCX.hasWater, river: WCX.rivers.length > 0 } : {}), okLabel: rebuild ? 'Rebuild town' : 'Build town', extra: MA.TownCrossings ? () => MA.TownCrossings.setupFields(stl, rebuild) : null,
        note: (WCX && WCX.describe() ? WCX.describe() + ' ' : '') + 'Everything stays editable: add, move or delete any building afterwards.',
      });
    },
    dialog: setupDialog, defaults: townDefaults,
  };
})(window.MA);
