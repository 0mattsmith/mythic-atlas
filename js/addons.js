/* D&D Map Builder - optional add-ons (3D Explore, 3D Workshop).
   An add-on's code is only loaded once it has been downloaded from Settings > Add-ons; until then nothing in
   the app mentions it. Installed add-ons are written into the page right here, in the same place their
   <script> tags used to be, so everything that hooks into them (folk-match.js, water-places.js...) still
   finds them as it loads. Removing an add-on never touches saved worlds: interiors built in the Workshop,
   3D settings and heroes all stay where they are, ready for when it comes back.
   State: localStorage 'ma:addons' = { explore: { at }, workshop: { at } }. */
'use strict';
(function (MA) {
  const KEY = 'ma:addons';
  const DEFS = {
    explore: {
      name: '3D Explore', icon: 'mountain-road', size: 'about 10 MB',
      text: 'Walk around your world in 3D as a D&D hero: towns, caves, rivers, building interiors, day and night.',
      entry: ['js/explore/explore.js'],
      prefetch: ['js/explore/explore.js', 'js/explore/assets.js', 'js/explore/gen.js', 'js/explore/terrain.js', 'js/explore/engine.js', 'js/explore/towns.js', 'js/explore/hud.js', 'js/explore/player.js'],
    },
    workshop: {
      name: '3D Workshop', icon: 'hammer-nails', size: 'about 1 MB',
      text: 'Build and furnish buildings room by room in 3D. What you build shows on the town map and in the Building View.',
      entry: ['js/workshop/materials.js', 'js/workshop/workshop.js'],
      prefetch: ['js/workshop/materials.js', 'js/workshop/workshop.js', 'js/workshop/editor.js', 'js/workshop/models.js', 'js/workshop/furnish.js'],
    },
  };
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } };
  const write = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* storage full or blocked */ } };
  const state = read();

  const A = MA.Addons = {
    DEFS,
    has: (id) => !!state[id] && !!DEFS[id],
    list: () => Object.keys(DEFS).map((id) => Object.assign({ id, installed: A.has(id) }, DEFS[id])),
    async install(id, onProgress) {
      const d = DEFS[id]; if (!d) return;
      // on the live site this fetches the add-on now; offline from the folder the files are already on disk
      if (/^https?:/.test(location.protocol)) { let i = 0; for (const f of d.prefetch) { if (onProgress) onProgress(i++ / d.prefetch.length); const r = await fetch(f, { cache: 'reload' }); if (!r.ok) throw new Error('Could not download ' + f + ' (' + r.status + ')'); await r.blob(); } }
      state[id] = { at: Date.now() }; write(state); await A.restart();
    },
    async remove(id) { delete state[id]; write(state); await A.restart(); },
    async restart() { const app = MA.app; try { if (app && app.dirty && app.saveNow) await app.saveNow(); } catch (e) { /* keep going */ } location.reload(); },
  };

  // load installed add-ons now, in page order (a document.write during parsing runs before the next <script> tag)
  for (const id of Object.keys(DEFS)) if (A.has(id)) { document.body.classList.add('has-' + id); for (const src of DEFS[id].entry) document.write('<script src="' + src + '"><\/script>'); }

  // until 3D Explore is installed there is no top-bar button (the species builder's 3D preview is part of the main app and stays)
  const css = document.createElement('style'); css.textContent = `
body:not(.has-explore) #btn-explore { display: none !important; }
.ao-list { display: flex; flex-direction: column; gap: 8px; margin-top: 4px; }
.ao-card { border: 1px solid rgba(90,60,30,0.35); border-radius: 6px; padding: 8px 10px; background: rgba(255,250,235,0.5); }
.ao-card h4 { margin: 0 0 3px; display: flex; align-items: center; gap: 6px; font-size: 13px; }
.ao-card h4 svg { width: 16px; height: 16px; }
.ao-card h4 .ao-on { margin-left: auto; font-size: 11px; font-weight: normal; color: #3d6b2a; }
.ao-card p { margin: 0 0 6px; font-size: 12px; line-height: 1.35; opacity: 0.85; }
.ao-card .ao-row { display: flex; align-items: center; gap: 8px; font-size: 11px; opacity: 0.9; }
.ao-card .ao-row .btn { margin-left: auto; }`;
  document.head.appendChild(css);

  // Settings > Add-ons: the only place an add-on is mentioned before it is installed
  A.panel = () => {
    const wrap = document.createElement('div'); wrap.className = 'form-sec ao-sec';
    wrap.innerHTML = `<div class="form-h">Add-ons</div><p class="hint">Extra parts of the app you can download when you want them. Removing one keeps everything you made with it saved in your worlds.</p><div class="ao-list"></div>`;
    const list = wrap.querySelector('.ao-list');
    for (const a of A.list()) {
      const c = document.createElement('div'); c.className = 'ao-card';
      c.innerHTML = `<h4>${MA.icon ? MA.icon.svg(a.icon) : ''}<span></span>${a.installed ? '<em class="ao-on">Installed</em>' : ''}</h4><p></p><div class="ao-row"><span class="ao-size"></span><button type="button" class="btn${a.installed ? '' : ' primary'}"></button></div>`;
      c.querySelector('h4 span').textContent = a.name; c.querySelector('p').textContent = a.text; c.querySelector('.ao-size').textContent = a.installed ? '' : a.size;
      const b = c.querySelector('button'); b.textContent = a.installed ? 'Remove' : 'Download';
      b.addEventListener('click', async () => {
        b.disabled = true;
        try { if (a.installed) { b.textContent = 'Removing…'; await A.remove(a.id); } else { b.textContent = 'Downloading…'; await A.install(a.id, (p) => { b.textContent = 'Downloading… ' + Math.round(p * 100) + '%'; }); } }
        catch (e) { console.error(e); b.disabled = false; b.textContent = a.installed ? 'Remove' : 'Download'; if (MA.dom && MA.dom.toast) MA.dom.toast('Could not download ' + a.name + ': ' + e.message + '. Check your connection and try again.', 'error', 8000); }
      });
      list.appendChild(c);
    }
    return wrap;
  };
  let hooked = false; const hook = () => { const UI = MA.ui; if (hooked || !UI || !UI.settingsPanel) return; hooked = true; const base = UI.settingsPanel; UI.settingsPanel = function (ed) { const el = base.apply(this, arguments); try { if (el && ed && ed.kind === 'world' && !el.querySelector('.ao-sec')) el.appendChild(A.panel()); } catch (e) { console.warn(e); } return el; }; };
  hook(); document.addEventListener('DOMContentLoaded', hook);
})(window.MA = window.MA || {});
