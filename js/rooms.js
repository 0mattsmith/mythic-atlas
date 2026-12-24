/* D&D Map Builder - exploring interiors: the way in.
   Adds "Explore inside" to the Building View and the Cave View, and the setting for how interiors are explored
   (walking, clicking through, or both). Everything heavy, js/rooms/*.js and the 3D models, is only loaded the
   first time somebody goes inside. Exploring never changes the world, except that climbing out of an abandoned mineshaft puts it on the map.
   Part of the main app: it does not need the 3D Explore or 3D Workshop add-ons.
   Preferences (MA.Prefs): interiorStyle 'both' | 'walk' | 'scenes'; interiorLast, the style used last. */
'use strict';
(function (MA) {
  const { h } = MA.dom, Prefs = MA.Prefs;
  Object.assign(Prefs.defaults, { interiorStyle: 'both', interiorLast: 'walk' });
  const STYLES = [['both', 'Both, with a switch between them'], ['walk', 'Walk around'], ['scenes', 'Click through scenes']];

  const PARTS = ['look', 'furn', 'text', 'read', 'build', 'walk', 'scenes', 'view'];
  const script = (src) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('Could not load ' + src)); }; document.head.appendChild(s); });
  let loading = null;
  const load = () => loading || (loading = (async () => {
    if (!document.getElementById('rm-css')) document.head.appendChild(h('link', { id: 'rm-css', rel: 'stylesheet', href: 'css/rooms.css' }));
    if (!window.THREE) await script('js/vendor/three.min.js');
    if (!(MA.X && MA.X.ASSETS && MA.X.ASSETS.dungeon)) await script('js/explore/assets.js');
    for (const p of PARTS) await script('js/rooms/' + p + '.js');
  })().catch((e) => { loading = null; throw e; }));

  const R = MA.Rooms = {
    STYLES, load,
    style() { const s = Prefs.get('interiorStyle'); return STYLES.some((q) => q[0] === s) ? s : 'both'; },
    // the style to start in: the only one allowed, or the one used last
    first() { const s = R.style(); return s !== 'both' ? s : Prefs.get('interiorLast') === 'scenes' ? 'scenes' : 'walk'; },
    canOpen: () => !!MA.app && (MA.app.mode === 'interior' || MA.app.mode === 'cave'),
    async open() {
      const a = MA.app; if (!R.canOpen() || a.transitioning || R.busy || (MA.RM && MA.RM.View && MA.RM.View.on)) return;
      R.busy = true; btn.disabled = true; btn.classList.add('wait');
      try {
        await load(); if (!R.canOpen()) return; const o = { dm: a.dmMode, night: a.night }, ce = a.caveEd; if (a.mode === 'cave') { o.go = MA.Shafts.ways(ce); const up = MA.Shafts.linked(ce.marker) && !ce.via && ce.cave.objects.find((q) => q.way); o.begin = ce.begin || (up && up.id); } let place, floor = 0;
        if (a.mode === 'interior') { place = MA.RM.building(a.intEd.b, a.intEd.it, o); floor = a.intEd.it.cur || 0; } else place = MA.RM.cave(a.caveEd.cave, a.caveEd.marker, o);
        if (!place) { MA.dom.toast('There is nothing to walk on yet. Dig out some floor first.'); return; }
        await MA.RM.View.open(place, floor);
      } catch (e) { console.error(e); MA.dom.toast('This interior could not be opened: ' + e.message, 'error', 8000); }
      finally { R.busy = false; btn.disabled = false; btn.classList.remove('wait'); }
    },
  };

  // ---------- the button on the plan ----------
  const btn = h('button', { id: 'btn-inside', type: 'button', class: 'btn primary hidden', title: 'See this place from the inside and look around' });
  btn.innerHTML = MA.icon.svg('wooden-door') + '<span>Explore inside</span>'; btn.addEventListener('click', () => R.open());
  const place = () => { const st = document.getElementById('stage'); if (st && !btn.isConnected) st.appendChild(btn); btn.classList.toggle('hidden', !R.canOpen()); };
  const css = document.createElement('style'); css.textContent = `
#btn-inside { position: absolute; right: 14px; top: 60px; z-index: 3; display: flex; align-items: center; gap: 7px; padding: 8px 14px; font-size: 15px; box-shadow: 0 3px 10px rgba(0,0,0,.45); }
#btn-inside.hidden { display: none; }
#btn-inside svg { width: 20px; height: 20px; }
#btn-inside.wait { opacity: .7; cursor: progress; }`;
  document.head.appendChild(css);

  // ---------- the setting ----------
  const base = MA.Palette.prefsSection;
  MA.Palette.prefsSection = function () {
    const box = base.call(this);
    try {
      const sel = h('select', {}, ...STYLES.map(([v, l]) => h('option', { value: v, selected: v === R.style() }, l))); sel.addEventListener('change', () => Prefs.set('interiorStyle', sel.value));
      const lab = h('label', { class: 'fld' }, h('span', {}, 'Exploring interiors'), sel), hint = box.querySelector('.hint'); if (hint) hint.after(lab); else box.appendChild(lab);
      lab.after(h('p', { class: 'hint' }, 'How buildings, caves, dungeons and mines are explored: walk a character around seen from above, or click from scene to scene at eye level.'));
    } catch (e) { console.error(e); }
    return box;
  };

  const app = MA.app, top = app.updateTopbar; app.updateTopbar = function () { const r = top.apply(this, arguments); place(); return r; };
})(window.MA = window.MA || {});
