/* D&D Map Builder - empty worlds based on real countries.
   Coastlines, height, lakes and rivers come from Natural Earth (public domain) and open elevation data; the
   heavy data for each map lives in js/real/<id>.js and is only loaded when that map is opened.
   The user chooses how the land is divided (counties, provinces, old kingdoms…) and whether places get their
   real names, made-up fantasy names or no names at all. Settlements are left for the user to place. */
'use strict';
(function (MA) {
  const U = MA.util, T = MA.T, { h } = MA.dom;

  // id, title, card blurb, tags, theme, and the subdivision schemes that js/real/<id>.js provides (first one is the default)
  const LIST = MA.REAL_WORLDS = [
    { id: 'british-isles', name: 'The British Isles', tags: ['Britain', 'Ireland', 'Islands'], blurb: 'Great Britain, Ireland and the islands around them. Divide them into historic counties, early medieval kingdoms or the old nations.' },
    { id: 'britain', name: 'Great Britain', tags: ['England', 'Scotland', 'Wales'], blurb: 'England, Scotland and Wales in detail, with their historic counties or the kingdoms of the early Middle Ages.' },
    { id: 'ireland', name: 'Ireland', tags: ['Island', 'Counties'], blurb: 'The whole island of Ireland with its 32 counties, the four provinces or the five ancient kingdoms.' },
    { id: 'france', name: 'France', tags: ['Europe', 'Regions'], blurb: 'From the Channel to the Pyrenees and the Alps, with its regions or departments.' },
    { id: 'iberia', name: 'Spain & Portugal', tags: ['Europe', 'Peninsula'], blurb: 'The Iberian peninsula: sierras, high plains and long coasts, with Spain\'s regions and Portugal\'s districts.' },
    { id: 'italy', name: 'Italy', tags: ['Europe', 'Peninsula'], blurb: 'The boot of Italy with Sicily and Sardinia, the Alps and the Apennines, and its regions.' },
    { id: 'germany', name: 'Germany & the Low Countries', tags: ['Europe', 'States'], blurb: 'The German lands and their neighbours, from the North Sea to the Alps, with the German states.' },
    { id: 'scandinavia', name: 'Scandinavia', tags: ['Europe', 'North', 'Fjords'], blurb: 'Norway, Sweden, Denmark and Finland: fjords, forests and frozen fells. Perfect for a saga.' },
    { id: 'greece', name: 'Greece & the Aegean', tags: ['Europe', 'Islands', 'Myth'], blurb: 'Mountains, islands and wine-dark seas. Ideal for a mythic campaign.' },
    { id: 'europe', name: 'Europe', tags: ['Continent', 'Countries'], blurb: 'The whole of Europe from Iceland to the Black Sea, divided into its countries.' },
    { id: 'usa', name: 'United States', tags: ['America', 'States'], blurb: 'The 48 contiguous states, from the Rockies and the deserts to the Great Lakes and the Appalachians.' },
    { id: 'australia', name: 'Australia', tags: ['Continent', 'Desert'], blurb: 'A sunburnt continent of red deserts, tropical north and green coasts, with its states and territories.' },
    { id: 'new-zealand', name: 'New Zealand', tags: ['Islands', 'Mountains'], blurb: 'Two islands of alps, volcanoes and fjords, with their regions.' },
    { id: 'japan', name: 'Japan', tags: ['Asia', 'Islands'], blurb: 'The Japanese islands, with volcanoes, forests and the prefectures or the old regions.' },
  ];

  const R = MA.RealWorlds = {
    data: (window.MA_REAL = window.MA_REAL || {}),
    thumb(id) { return 'assets/real/' + id + '.jpg'; },
    // load js/real/<id>.js once (a script tag works from file:// too)
    load(id) {
      if (R.data[id]) return Promise.resolve(R.data[id]);
      return new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = 'js/real/' + id + '.js';
        s.onload = () => R.data[id] ? resolve(R.data[id]) : reject(new Error('map data missing')); s.onerror = () => reject(new Error('could not load js/real/' + id + '.js')); document.head.appendChild(s); });
    },

    // ---------- names ----------
    namer(seed, mode) {
      const used = new Set();
      const make = (key, fn) => { if (mode === 'real') return null; const r = U.rng((U.hashStr(key) ^ seed) >>> 0); for (let k = 0; k < 20; k++) { const n = fn(r); if (!used.has(n)) { used.add(n); return n; } } return fn(r); };
      const root = (r) => MA.names.place(r);
      const ROOTS = ['Grey', 'Raven', 'Wolf', 'Storm', 'Iron', 'Silver', 'Thorn', 'Mist', 'Ash', 'Dusk', 'Frost', 'Gold', 'Elder', 'Wyrm', 'Black', 'Red', 'Sun', 'Moon', 'Crow', 'Ember', 'Dragon', 'Giant', 'Serpent', 'Thunder', 'Falcon', 'King\'s'];
      return {
        unit(kind, real) { return mode === 'none' ? '' : mode === 'real' ? real : make(kind + ':' + real, (r) => {
          const n = root(r);
          if (kind === 'county') return r.pick([n + 'shire', n + 'shire', n, 'The ' + n + ' March', n + 'land', n + ' Vale']);
          if (kind === 'kingdom') return r.pick(['Kingdom of ', 'Realm of ', 'Kingdom of ', 'Lands of ']) + n;
          if (kind === 'nation') return r.pick(['Kingdom of ', 'Empire of ', 'Principality of ', 'Free Realm of ', 'High Kingdom of ', 'Duchy of ']) + n;
          if (kind === 'province') return r.pick(['Duchy of ', 'March of ', 'County of ', 'Province of ', 'Earldom of ']) + n;
          if (kind === 'state') return r.pick(['Duchy of ', 'March of ', 'Barony of ', 'Province of ', 'Free County of ', 'Dominion of ']) + n;
          return n; }); },
        sea(real) { return mode === 'none' ? '' : mode === 'real' ? real : make('sea:' + real, (r) => /ocean/i.test(real) ? r.pick(['The Endless ', 'The Western ', 'The Great ', 'The Sundering ']) + r.pick(['Ocean', 'Deep', 'Expanse']) : /bay|gulf|bight/i.test(real) ? r.pick(['Bay of ', 'Gulf of ', 'Bay of ']) + root(r) : /channel|strait|sound/i.test(real) ? r.pick(['The ' + root(r) + ' Strait', 'The ' + root(r) + ' Narrows', root(r) + ' Sound']) : r.pick(['The ' + root(r) + ' Sea', 'Sea of ' + root(r), 'The Sea of ' + root(r), 'The ' + root(r) + ' Deep'])); },
        feature(kind, real) { return mode === 'none' ? '' : mode === 'real' ? real : make('f:' + real, (r) => { const n = r() < 0.6 ? r.pick(ROOTS) : root(r);
          return kind === 'mountains' ? r.pick(['The ' + n + ' Mountains', 'The ' + n + ' Peaks', 'The ' + n + ' Range']) : kind === 'desert' ? r.pick(['The ' + n + ' Waste', n + ' Sands']) : kind === 'hills' ? r.pick(['The ' + n + ' Hills', n + ' Downs', 'The ' + n + ' Highlands']) : kind === 'swamp' ? r.pick([n + ' Fen', 'The ' + n + ' Mire']) : kind === 'tundra' ? 'The ' + n + ' Barrens' : kind === 'island' ? r.pick(['Isle of ' + root(r), 'The ' + root(r) + ' Isles']) : kind === 'plains' ? r.pick(['The ' + n + ' Plains', n + ' Steppe']) : r.pick(['The ' + n + ' Lands', n + ' Reach']); }); },
        river(real) { return mode === 'none' || !real ? '' : mode === 'real' ? 'River ' + real : make('r:' + real, (r) => 'River ' + root(r)); },
        town(real) { return mode === 'real' ? real : make('t:' + real, (r) => root(r)); },
      };
    },

    // ---------- build a world from the data ----------
    build(meta, D, o) {
      o = Object.assign({ subs: Object.keys(D.subs || {})[0] || 'none', names: 'real', features: true, neighbours: true, towns: false, theme: 'parchment' }, o || {});
      const { W, H } = D; const seed = (U.hashStr(meta.id) >>> 0) || 1;
      const w = MA.World.create(meta.name, W, H, seed);
      // terrain: run-length pairs (count, id); height: one signed byte per cell
      const tb = atob(D.terrain); let p = 0; for (let k = 0; k + 1 < tb.length; k += 2) { const n = tb.charCodeAt(k), v = tb.charCodeAt(k + 1); w.terrain.fill(v, p, p + n); p += n; }
      const eb = atob(D.elev); for (let i = 0; i < eb.length && i < W * H; i++) { const v = eb.charCodeAt(i); w.elev[i] = v > 127 ? v - 256 : v; }
      w.settings.theme = o.theme; w.settings.milesPerCell = D.mpc || 5;
      const nm = R.namer(seed, o.names);
      const pts = (f) => { const out = []; for (let k = 0; k + 1 < f.length; k += 2) out.push([f[k] / 10, f[k + 1] / 10]); return out; };
      const label = (text, x, y, size, style) => { if (text) w.labels.push({ id: U.uid('lbl'), x, y, text, size: Math.round(size * 10) / 10, style, angle: 0, color: '' }); };
      const fit = (text, area, lo, hi, k) => U.clamp(Math.sqrt(area) * (k || 1.5) / Math.max(4, text.length * 0.95), lo, hi);
      // rivers: named once (the longest piece of each river carries its name)
      const longest = {}; for (const rv of D.rivers || []) if (rv.n && (!longest[rv.n] || rv.p.length > longest[rv.n].p.length)) longest[rv.n] = rv;
      for (const rv of D.rivers || []) w.lines.push({ id: U.uid('ln'), kind: 'river', points: pts(rv.p), width: rv.w, name: longest[rv.n] === rv && o.features ? nm.river(rv.n) : '' });
      // national borders and names
      const focus = new Set((D.nat || []).filter((n) => n.f).map((n) => n.c));
      const sub = o.subs !== 'none' && D.subs && D.subs[o.subs];
      if (o.neighbours && !(sub && sub.nat)) for (const b of D.natB || []) w.lines.push({ id: U.uid('ln'), kind: 'border', points: pts(b), width: 1.5, name: '' });
      if (o.neighbours || !sub) for (const n of D.nat || []) { if (sub && n.f) continue; const t = nm.unit('nation', n.n); if (!t) continue; label(t.toUpperCase(), n.x, n.y, n.f ? fit(t, n.a, 2.4, W / 32, 1.4) : fit(t, n.a, 1.8, W / 60, 0.9), 'region'); }
      // subdivisions
      if (sub) {
        const major = sub.kind === 'kingdom' || sub.kind === 'nation' || sub.kind === 'province';
        for (const b of sub.b) w.lines.push({ id: U.uid('ln'), kind: 'border', points: pts(b), width: major ? 1.1 : 0.55, name: '' });
        for (const u of sub.units) { const t = nm.unit(sub.kind, u.n); if (!t) continue; const big = major || sub.kind === 'state';
          label(big ? t.toUpperCase() : t, u.x, u.y, fit(t, u.a, big ? 1.6 : 1.4, big ? W / 40 : W / 70, big ? 1.5 : 1.8), big ? 'region' : 'place'); }
      }
      // seas, mountain ranges, deserts…
      if (o.features) {
        for (const s of (D.seas || []).slice().sort((a, b) => b.a - a.a)) { const t = nm.sea(s.n); if (t) label(t, s.x, s.y, fit(t, s.a, 2, W / 40, 1.2), 'water'); }
        for (const f of (D.feats || [])) { if (f.k === 'island' || f.k === 'land') continue; const t = nm.feature(f.k, f.n.replace(/^(.)(.*)$/, (m, a, b) => a + b.toLowerCase()).replace(/\b\w/g, (c) => c.toUpperCase())); if (t) label(t, f.x, f.y, fit(t, f.a, 1.4, W / 70, 1.3), 'place'); }
      }
      // optional real towns, as normal editable settlements
      if (o.towns) {
        const minD = Math.max(5, W / 60); const placed = [];
        for (const t of D.towns || []) { if (placed.some((p) => Math.hypot(p.x - t.x, p.y - t.y) < minD)) continue; const i = Math.floor(t.y) * W + Math.floor(t.x); if (!(w.elev[i] > 0)) continue;
          let coastal = false; for (let dy = -2; dy <= 2 && !coastal; dy++) for (let dx = -2; dx <= 2; dx++) { const j = (Math.floor(t.y) + dy) * W + Math.floor(t.x) + dx; if (w.elev[j] <= 0) { coastal = true; break; } }
          const type = t.c ? 'city' : t.p > 400000 ? (coastal ? 'port' : 'city') : t.p > 60000 ? (coastal ? 'port' : 'town') : 'village';
          const st = { id: U.uid('stl'), name: nm.town(t.n), type, x: t.x, y: t.y, townId: null, notes: '', hidden: false }; if (t.c) { st.icon = 'crown'; st.scale = 1.25; st.notes = 'Capital.'; }
          w.settlements.push(st); placed.push(t); }
      }
      w.name = meta.name; w.preset = 'real:' + meta.id; w.realOpts = o;
      return w;
    },

    // ---------- gallery and options ----------
    gallery() {
      const body = h('div', { class: 'pg rw' }); body.appendChild(h('p', { class: 'pg-intro' }, 'Start from a real country with its true coastline, mountains, rivers and lakes. You choose how the land is divided and whether places keep their real names, get fantasy names or stay blank. Settlements are left for you to place.'));
      const grid = h('div', { class: 'pg-grid' }); body.appendChild(grid); let closeFn = null;
      for (const m of LIST) {
        const img = h('img', { class: 'pg-img', alt: m.name }); img.onerror = () => { img.onerror = null; img.removeAttribute('src'); }; img.src = R.thumb(m.id);
        grid.appendChild(h('div', { class: 'pg-card' }, h('div', { class: 'pg-thumb' }, img, h('div', { class: 'pg-tags' }, ...m.tags.map((t) => h('span', {}, t)))),
          h('div', { class: 'pg-body' }, h('div', { class: 'pg-name' }, m.name), h('p', { class: 'pg-blurb' }, m.blurb),
            h('div', { class: 'pg-btns' }, h('button', { class: 'btn primary', html: MA.icon.svg('world') + ' Choose…', onclick: () => closeFn && closeFn(m) })))));
      }
      body.appendChild(h('p', { class: 'rw-credit' }, 'Map data: Natural Earth (public domain), elevation from open terrain tiles, historic county borders from the Historic County Borders Project.'));
      MA.dom.modal({ title: 'Real-World Maps', body, wide: true, buttons: [{ label: 'Close', value: null }], onOpen: (box, close) => { closeFn = close; box.classList.add('pg-modal'); } }).then((m) => m && R.options(m));
    },
    async options(meta) {
      let D; const ld = R.busy('Unrolling ' + meta.name + '…'); try { D = await R.load(meta.id); } catch (e) { ld.remove(); MA.dom.toast('Could not load that map: ' + e.message, 'warn'); return; } ld.remove();
      const subs = Object.keys(D.subs || {}); const o = { subs: subs[0] || 'none', names: 'real', features: true, neighbours: true, towns: false, theme: 'parchment', name: meta.name };
      const radio = (group, value, label, hint) => { const inp = h('input', { type: 'radio', name: 'rw-' + group, value, checked: o[group] === value }); inp.addEventListener('change', () => { o[group] = value; }); return h('label', { class: 'rw-opt' }, inp, h('span', {}, h('b', {}, label), hint ? h('small', {}, hint) : null)); };
      const check = (k, label, hint) => { const inp = h('input', { type: 'checkbox', checked: !!o[k] }); inp.addEventListener('change', () => { o[k] = inp.checked; }); return h('label', { class: 'rw-opt' }, inp, h('span', {}, h('b', {}, label), hint ? h('small', {}, hint) : null)); };
      const nameIn = h('input', { type: 'text', value: o.name, class: 'rw-name' }); nameIn.addEventListener('input', () => { o.name = nameIn.value; });
      const count = (k) => D.subs[k].units.length;
      const body = h('div', { class: 'rw-dlg' },
        h('div', { class: 'rw-col' },
          h('div', { class: 'rw-h' }, 'Divide the land into'),
          ...subs.map((k) => radio('subs', k, D.subs[k].label, count(k) + ' areas with borders')), radio('subs', 'none', 'No divisions', 'Just the land, its rivers and its coasts'),
          h('div', { class: 'rw-h' }, 'Names'),
          radio('names', 'real', 'Real names', 'Counties, seas, rivers and mountains keep their real names'), radio('names', 'fantasy', 'Fantasy names', 'Every place gets a made-up medieval fantasy name'), radio('names', 'none', 'No names', 'Borders only, so you can name everything yourself')),
        h('div', { class: 'rw-col' },
          h('div', { class: 'rw-h' }, 'Extras'),
          check('features', 'Label seas, rivers and mountains'), check('neighbours', 'Show national borders and neighbouring countries'),
          check('towns', 'Add the major towns and cities', 'Off by default: place your own settlements. These can be moved, renamed or deleted.'),
          h('div', { class: 'rw-h' }, 'Style'), radio('theme', 'parchment', 'Traditional parchment'), radio('theme', 'colour', 'Colourful fantasy'),
          h('div', { class: 'rw-h' }, 'World name'), nameIn,
          h('p', { class: 'rw-scale' }, `${D.W} × ${D.H} cells, about ${D.mpc} miles per cell.`)));
      const go = await MA.dom.modal({ title: meta.name, body, wide: true, buttons: [{ label: 'Back', value: 'back' }, { label: 'Cancel', value: null }, { label: 'Create world', value: 'go', primary: true }], onOpen: (box) => box.classList.add('rw-modal') });
      if (go === 'back') return R.gallery(); if (go !== 'go') return;
      const app = MA.app; const ld2 = R.busy('Drawing ' + meta.name + '…'); await new Promise((r) => setTimeout(r, 40));
      try { const w = R.build(meta, D, o); w.name = (o.name || meta.name).trim() || meta.name; if (app.dirty) await app.saveNow(); app.setWorld(w); await app.saveNow();
        MA.dom.toast(`"${w.name}" is ready. Use the Settlement tool to place your own towns, then double-click one to design it.`, 'info', 5200);
      } catch (e) { console.error(e); MA.dom.toast('Could not build that map: ' + e.message, 'warn'); }
      ld2.remove();
    },
    busy(text) { const el = h('div', { class: 'pg-busy', html: `<div class="wz-spin">${MA.icon.svg('compass')}</div><div>${U.esc(text)}</div>` }); document.body.appendChild(el); return el; },
  };

  // styles for the options dialog (kept here so no shared stylesheet needs editing)
  const css = `.rw-dlg{display:grid;grid-template-columns:1fr 1fr;gap:6px 26px;font-family:var(--serif);color:#3a2817}
.rw-col{display:flex;flex-direction:column;gap:4px}.rw-h{font-family:var(--hand);font-size:17px;color:#5a1414;margin:8px 0 2px;border-bottom:1px solid #c9ad7a}
.rw-opt{display:flex;gap:8px;align-items:flex-start;padding:4px 6px;border-radius:6px;cursor:pointer}.rw-opt:hover{background:rgba(212,160,23,.14)}
.rw-opt input{margin-top:3px}.rw-opt span{display:flex;flex-direction:column}.rw-opt b{font-weight:600}.rw-opt small{opacity:.75;font-size:12px}
.rw-name{padding:6px 8px;border:1px solid #b0915c;border-radius:6px;background:#fffaf0;font:15px var(--serif)}.rw-scale{font-size:12px;opacity:.7;margin:8px 0 0}
.rw-credit{font:12px var(--serif);opacity:.7;margin:10px 0 0}.modal.rw-modal{width:min(760px,94vw);max-width:none}
@media (max-width:700px){.rw-dlg{grid-template-columns:1fr}}`;
  document.head.appendChild(h('style', { id: 'rw-style' }, css));
})(window.MA);
