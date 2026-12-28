/* D&D Map Builder - first-run guided tour. Shows once on first launch; "Take the tour" in Help, Settings
   and the search palette replays it. */
'use strict';
(function (MA) {
  const { h, $ } = MA.dom;
  const k = (s) => `<kbd>${s}</kbd>`;
  const STEPS = [
    { title: 'Welcome to D&D Map Builder', html: '<p>Build a whole world, found towns on it, then walk into any town and any building to design it in detail. Everything saves as you go.</p><p>This short tour shows where everything is. It takes half a minute.</p>' },
    { sel: '#left', title: 'Your tools', html: '<p>Paint terrain, shape coastlines, draw rivers, roads and borders, and place settlements and markers. Click a tool, then the map. You can also drag settlements and markers straight onto the map.</p><p>' + k('[') + ' ' + k(']') + ' change the brush size.</p>', place: 'right' },
    { sel: '#stage', title: 'The map', html: '<p>Scroll to zoom and drag empty ground to move around (or hold ' + k('Space') + ' and drag).</p><p><b>Double-click a settlement</b> to open its town, and double-click a building in the town to go inside. The <b>Back</b> button takes you up a level again.</p><p><b>Right-click anything</b> for everything you can do with it.</p>', place: 'center' },
    { sel: '#right .ptabs', title: 'Properties and layers', html: '<p><b>Properties</b> shows whatever you selected: names, notes, lore, secrets and appearance.</p><p><b>Layers</b> shows, hides, locks and fades each part of the map, and holds your own layers. The <b>cog</b> in the top bar opens Settings: map colours, grid and app preferences.</p>', place: 'left' },
    { sel: '#btn-save', title: 'Your work is safe', html: '<p>The map saves by itself, and older versions are kept so you can go back. This menu also has backups. Use <b>New</b> to start another map and <b>Worlds</b> to switch between them.</p>', place: 'below' },
    { sel: '#btn-help', title: "That's it!", html: '<p>Press ' + k('Ctrl') + '+' + k('K') + ' to find any place or tool, and ' + k('?') + ' for help. The <b>eye</b> button hides your secrets before you share the screen with players.</p><p>Have fun building your world.</p>', place: 'below' },
  ];

  let el = null;
  const Tour = MA.Tour = {
    // the first screen a new user sees: one question, then straight to work
    async welcome() {
      const body = h('div', { class: 'wel' }, h('p', { class: 'wel-lead' }, 'Build a world, found towns on it, then step inside any building. What would you like to start with?'));
      const WAYS = [
        ['random', 'perspective-dice-six-faces-random', 'Surprise me', 'A random world with towns, roads and rivers. One is already waiting behind this window.'],
        ['preset', 'scroll-unfurled', 'A ready-made map', 'Pick a finished world, or a real country.'],
        ['draw', 'treasure-map', 'Draw my own', 'The Map Wizard takes you from coastline to cities, one step at a time.'],
        MA.SketchImport && ['paper', 'quill', 'I have a drawing', 'Load a photo or scan and I will turn it into a map.'],
      ].filter(Boolean);
      const go = await MA.dom.modal({ title: 'Welcome to D&D Map Builder', body, wide: true, buttons: [{ label: 'Load a saved map…', value: 'load' }, { label: 'Just look around', value: 'random' }],
        onOpen: (box, close) => { const grid = h('div', { class: 'wel-grid' }); for (const [v, icon, name, text] of WAYS) grid.appendChild(h('button', { type: 'button', class: 'wel-card', 'data-v': v, onclick: () => close(v), html: MA.icon.svg(icon) + `<b>${name}</b><span>${text}</span>` })); body.appendChild(grid); } });
      if (go === 'preset') MA.Presets.gallery(); else if (go === 'draw') MA.wizard.open(); else if (go === 'paper') MA.app.fromDrawing(); else if (go === 'load') MA.app.importProject(); else this.start(true);
    },
    start(first) {
      this.stop(); if (MA.Menu) MA.Menu.close(); let i = 0;
      const spot = h('div', { class: 'tour-spot' }); const card = h('div', { class: 'tour-card', role: 'dialog', 'aria-live': 'polite' });
      el = h('div', { class: 'tour' }, spot, card); document.body.appendChild(el);
      const show = () => {
        const st = STEPS[i]; const tgt = st.sel ? $(st.sel) : null; const r = tgt ? tgt.getBoundingClientRect() : null; const pad = 6;
        if (r && st.place !== 'center') Object.assign(spot.style, { display: 'block', left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px' });
        else if (r) Object.assign(spot.style, { display: 'block', left: r.left + 8 + 'px', top: r.top + 8 + 'px', width: r.width - 16 + 'px', height: r.height - 16 + 'px' });
        else Object.assign(spot.style, { display: 'block', left: '50%', top: '50%', width: '0px', height: '0px' });
        card.innerHTML = ''; card.appendChild(h('div', { class: 'tour-step' }, `${i + 1} of ${STEPS.length}`)); card.appendChild(h('div', { class: 'tour-title' }, st.title)); card.appendChild(h('div', { class: 'tour-body', html: st.html }));
        const dots = h('div', { class: 'tour-dots' }); STEPS.forEach((_, j) => dots.appendChild(h('span', { class: j === i ? 'on' : '' }))); card.appendChild(dots);
        const bar = h('div', { class: 'tour-btns' });
        bar.appendChild(h('button', { class: 'btn', onclick: () => this.stop() }, i === STEPS.length - 1 ? 'Close' : 'Skip tour'));
        if (i > 0) bar.appendChild(h('button', { class: 'btn', onclick: () => { i--; show(); } }, 'Back'));
        bar.appendChild(h('button', { class: 'btn primary', onclick: () => { if (i < STEPS.length - 1) { i++; show(); } else this.stop(); } }, i === 0 ? 'Show me around' : i === STEPS.length - 1 ? 'Start building' : 'Next'));
        card.appendChild(bar);
        // place the card next to the highlight
        const cw = Math.min(360, window.innerWidth - 24); card.style.width = cw + 'px'; const ch = card.offsetHeight; const W = window.innerWidth, H = window.innerHeight; let x, y;
        if (!r || st.place === 'center') { x = (W - cw) / 2; y = (H - ch) / 2; }
        else if (st.place === 'right') { x = r.right + 16; y = r.top + Math.min(80, r.height / 4); }
        else if (st.place === 'left') { x = r.left - cw - 16; y = r.top; }
        else { x = r.left + r.width / 2 - cw / 2; y = r.bottom + 14; }
        card.style.left = Math.max(12, Math.min(x, W - cw - 12)) + 'px'; card.style.top = Math.max(12, Math.min(y, H - ch - 12)) + 'px';
        const p = card.querySelector('.btn.primary'); if (p) p.focus({ preventScroll: true });
      };
      this._show = show; this._key = (e) => { if (!el) return; if (e.key === 'Escape') { e.stopPropagation(); this.stop(); } else if (e.key === 'ArrowRight') { e.stopPropagation(); if (i < STEPS.length - 1) { i++; show(); } } else if (e.key === 'ArrowLeft') { e.stopPropagation(); if (i > 0) { i--; show(); } } };
      document.addEventListener('keydown', this._key, true); this._rs = () => show(); window.addEventListener('resize', this._rs);
      show(); void first;
    },
    stop() { if (el) { el.remove(); el = null; } if (this._key) document.removeEventListener('keydown', this._key, true); if (this._rs) window.removeEventListener('resize', this._rs); this._key = null; },
    get active() { return !!el; },
  };
})(window.MA);
