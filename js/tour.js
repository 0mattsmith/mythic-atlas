/* D&D Map Builder - first-run guided tour. Shows once on first launch; "Take the tour" in Help, Settings
   and the search palette replays it. */
'use strict';
(function (MA) {
  const { h, $ } = MA.dom;
  const k = (s) => `<kbd>${s}</kbd>`;
  const STEPS = [
    { title: 'Welcome to D&D Map Builder', html: '<p>Build a whole world, found towns on it, then walk into any town and any building to design it in detail. Everything saves as you go.</p><p>This short tour shows where everything is. It takes about a minute.</p>' },
    { sel: '#topbar .tb-group', title: 'Start a world', html: '<p><b>New</b> makes a random or blank world. The <b>Map Wizard</b> lets you draw your own step by step, and <b>Prebuilt Maps</b> has finished worlds to start from. <b>Worlds</b> lists everything you have made.</p>', place: 'below' },
    { sel: '#left', title: 'Your tools', html: '<p>Paint terrain, shape coastlines, draw rivers, roads and borders, and place settlements and markers. Click a tool, then the map. You can also drag settlements and markers straight onto the map.</p><p>' + k('[') + ' ' + k(']') + ' change the brush size.</p>', place: 'right' },
    { sel: '#stage', title: 'The map', html: '<p>Scroll to zoom and drag empty ground to move around (or hold ' + k('Space') + ' and drag).</p><p><b>Double-click a settlement</b> to open its town, and double-click a building in the town to go inside. ' + k('Esc') + ' takes you back up a level.</p>', place: 'center' },
    { sel: '#stage', title: 'Right-click anything', html: '<p>Right-click a settlement, building, road or label for everything you can do with it: open it, rename, duplicate, hide it from players, lock it, move it to a layer or delete it.</p><p>Right-click empty ground to found a settlement or add a marker right there.</p>', place: 'center' },
    { sel: '#right .ptabs', title: 'Properties, layers and settings', html: '<p><b>Properties</b> shows whatever you selected: names, notes, lore, secrets and appearance.</p><p><b>Layers</b> shows, hides, locks and fades each part of the map, and holds your own layers. <b>Settings</b> has map colours, grid and app preferences.</p>', place: 'left' },
    { sel: '.searchbox', title: 'Find anything', html: '<p>Press ' + k('Ctrl') + '+' + k('K') + ' to search every place, building, character and tool in the whole world, then jump straight there, even inside another town.</p>', place: 'below' },
    { sel: '#btn-save', title: 'Your work is safe', html: '<p>The map saves automatically, and a snapshot is kept every few minutes so you can go back. From this menu you can also keep a <b>.dndmap</b> file on your computer up to date, download a backup, or recover a deleted world.</p>', place: 'below' },
    { sel: '#btn-export', title: 'Share your maps', html: '<p>Export the map you are looking at as a PNG image or a PDF, or the whole world as a project file.</p>', place: 'below' },
    { sel: '#btn-dm', title: 'DM view and Player view', html: '<p>Hidden places and secrets only show in DM view. Switch to Player view before you share your screen or export a map for your players.</p>', place: 'below' },
    { sel: '#btn-help', title: "That's it!", html: '<p>Press ' + k('?') + ' any time for help and shortcuts. You can replay this tour from Help or Settings.</p><p>Have fun building your world.</p>', place: 'below' },
  ];

  let el = null;
  const Tour = MA.Tour = {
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
