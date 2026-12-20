/* D&D Map Builder - "build a new town / cave" dialogs: size, start empty or auto-fill, optional features */
'use strict';
(function (MA) {
  const U = MA.util, { h } = MA.dom;

  // small style block for the setup dialogs (kept here so the shared stylesheet stays untouched)
  const css = `.ts-sizes{display:flex;gap:4px;flex-wrap:wrap}.ts-size{flex:1 1 0;min-width:62px;padding:6px 4px;border:1px solid #a88a50;border-radius:4px;background:#fffaf0;cursor:pointer;font-family:var(--serif);font-size:13px;color:var(--ink);line-height:1.15}.ts-size small{display:block;font-size:10.5px;color:#7a6040}.ts-size.on{background:#8a6a24;border-color:#5a3b22;color:#fff8e6}.ts-size.on small{color:#f3e2b8}
.ts-fill{margin:10px 0 4px;padding:8px 10px;border:1px solid #c9a96a;border-radius:5px;background:rgba(255,250,235,.6)}.ts-fill .fld.chk span{font-weight:bold}.ts-fill p{margin:4px 0 0 22px;font-size:12px;color:#6b5338}
.ts-opts-t{margin:10px 0 2px;font-family:var(--title);font-size:12px;letter-spacing:.06em;color:#5b4630}.ts-opts{display:grid;grid-template-columns:1fr 1fr;gap:2px 10px}.ts-opts .fld.chk{margin:2px 0}.ts-note{font-size:12px;color:#6b5338;margin-top:8px}`;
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
    const fillBox = h('input', { type: 'checkbox', checked: st.fill });
    body.appendChild(h('div', { class: 'ts-fill' }, h('label', { class: 'fld chk' }, fillBox, h('span', {}, cfg.fillLabel)), h('p', {}, cfg.fillHint)));
    body.appendChild(h('div', { class: 'ts-opts-t' }, cfg.featuresTitle || 'INCLUDE (OPTIONAL)'));
    const opts = h('div', { class: 'ts-opts' }); body.appendChild(opts); const boxes = {};
    for (const [k, label] of cfg.features) { const b = h('input', { type: 'checkbox' }); boxes[k] = b; opts.appendChild(h('label', { class: 'fld chk' }, b, h('span', {}, label))); }
    const applyDefaults = () => { const d = st.fill ? cfg.defaults(st.type) : {}; for (const k of Object.keys(boxes)) boxes[k].checked = !!d[k]; };
    applyDefaults();
    fillBox.onchange = () => { st.fill = fillBox.checked; applyDefaults(); };
    if (typeSel) typeSel.onchange = () => { st.type = typeSel.value; drawSizes(); applyDefaults(); };
    if (cfg.note) body.appendChild(h('div', { class: 'ts-note' }, cfg.note));
    return MA.dom.modal({ title: cfg.title, body, buttons: [{ label: 'Cancel', value: null }, { label: cfg.okLabel || 'Build', primary: true, value: () => { const o = { type: st.type, size: st.size, fill: st.fill }; for (const [k, b] of Object.entries(boxes)) o[k] = b.checked; return o; } }] });
  }

  const TOWN_FEATURES = [['roads', 'Roads'], ['market', 'Market & stalls'], ['tavern', 'Tavern / inn'], ['temple', 'Temple / shrine'], ['river', 'River'], ['coast', 'Sea & harbour coast'], ['walls', 'Walls / palisade'], ['farms', 'Farms'], ['trees', 'Trees & woodland'], ['districts', 'Named districts']];
  const townDefaults = (t0) => { const type = (MA.SETTLEMENTS[t0] || {}).base || t0; const V = (MA.TownGen.VARIANTS || {})[t0]; return V ? variantDefaults(type, V) : baseDefaults(type); };
  const r0 = Object.assign(() => 0.3, { pick: (a) => a[0] });
  const variantDefaults = (type, V) => { const d = baseDefaults(type); const sp = V.specials ? V.specials(r0) : []; if (V.specials) { d.market = sp.includes('market'); d.temple = sp.includes('temple') || sp.includes('shrine') || V.center === 'temple'; d.tavern = sp.includes('tavern') || sp.includes('inn') || V.center === 'inn'; } if (V.coast) d.coast = true; if ('walls' in V) d.walls = !!(typeof V.walls === 'function' ? V.walls(r0) : V.walls); if ('farms' in V) d.farms = !!V.farms; if (V.noDistricts) d.districts = false; if (V.river) d.river = true; return d; };
  const baseDefaults = (type) => ({ roads: true, trees: true, tavern: type !== 'ruins', market: ['town', 'city', 'fortified', 'port'].includes(type), temple: ['town', 'city', 'fortified', 'port', 'village', 'ruins'].includes(type), coast: type === 'port', walls: ['fortified', 'castle'].includes(type), farms: ['village', 'farming', 'town', 'castle'].includes(type), districts: ['city', 'fortified', 'port'].includes(type), river: false });
  const defaultSize = (t0) => { if (t0 === 'hamlet' || t0 === 'nomad_camp') return 'small'; const type = (MA.SETTLEMENTS[t0] || {}).base || t0; return ['village', 'farming', 'mining', 'ruins'].includes(type) ? 'small' : 'medium'; };

  MA.TownSetup = {
    // returns null (cancelled) or { type, size, fill, roads, market, ... } for MA.TownGen.generate
    open(stl, rebuild) {
      return setupDialog({
        title: (rebuild ? 'Rebuild ' : 'Build ') + stl.name, intro: rebuild ? 'This replaces everything in the town with a new layout. You can undo with Ctrl+Z.' : 'Design this settlement from scratch. It starts as an empty map unless you ask for it to be filled in.',
        types: Object.entries(MA.SETTLEMENTS).map(([k, v]) => [k, v.name]), typeLabel: 'Settlement type', type: stl.type, sizes: MA.TOWN_SIZES, size: defaultSize(stl.type), unit: 'ft',
        baseSize: (t) => (MA.SETTLEMENTS[t] || MA.SETTLEMENTS.village).size,
        fill: !!rebuild, fillLabel: 'Fill it with buildings automatically', fillHint: 'Houses, shops, roads, trees and points of interest, laid out for the settlement type. Leave this unticked to start with an empty map and only the extras you tick below.',
        features: TOWN_FEATURES, defaults: townDefaults, okLabel: rebuild ? 'Rebuild town' : 'Build town',
        note: 'Everything stays editable: add, move or delete any building afterwards.',
      });
    },
    dialog: setupDialog,
  };
})(window.MA);
