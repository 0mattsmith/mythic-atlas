/* D&D Map Builder - 3D Explore: entry point. Loads the 3D engine on demand (works offline from file://). */
'use strict';
(function (MA) {
  const FILES = ['js/vendor/three.min.js', 'js/explore/assets.js', 'js/explore/gen.js', 'js/explore/terrain.js', 'js/explore/nature.js', 'js/explore/aquatic.js', 'js/explore/towns.js', 'js/explore/village.js', 'js/explore/engine.js', 'js/explore/player.js', 'js/explore/cave.js', 'js/explore/interior3d.js', 'js/explore/hud.js', 'js/explore/seasons3d.js'];
  const TIPS = ['Hold Shift to sprint. Watch the stamina wheel.', 'Jump off a cliff and press Space again to glide.', 'Press E near a building to read everything you wrote about it.', 'Dungeon / Cave markers on your map become caves you can explore.', 'Press M for the map: fast travel to any place you have discovered.', 'Wizards and Rangers shoot with the left mouse button.', 'Press N to let a few hours pass and watch the sunset.', 'Rivers you draw are carved into the land, with bridges where roads cross.', 'Change graphics quality from the Esc menu if it runs slowly.'];
  let loading = null;
  const loadScript = (src) => new Promise((res, rej) => { if (document.querySelector(`script[data-x="${src}"]`)) return res(); const s = document.createElement('script'); s.src = src; s.async = false; s.dataset.x = src; s.onload = () => res(); s.onerror = () => rej(new Error('Could not load ' + src)); document.head.appendChild(s); });
  const loadCss = () => { if (document.querySelector('link[data-x-css]')) return; const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'css/explore.css'; l.dataset.xCss = '1'; document.head.appendChild(l); };
  const webgl2 = () => { try { const c = document.createElement('canvas').getContext('webgl2'); if (!c) return false; const lose = c.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); return true; } catch (e) { return false; } };

  const Explore = MA.Explore = {
    active: false,
    async open(world, opt) {
      opt = opt || {}; if (this.active || !world) return; this.active = true; loadCss();
      const app = MA.app; if (app && app.dirty) { try { await app.saveNow(); } catch (e) { /* ignore */ } }
      const root = document.createElement('div'); root.id = 'explore'; root.className = 'x-root'; document.body.appendChild(root); this.root = root;
      root.innerHTML = `<div class="x-loading"><div class="x-load-card"><div class="x-load-ico">${MA.icon ? MA.icon.svg('mountain-road') : ''}</div><h1>${MA.util.esc(world.name)}</h1><p class="x-load-sub">Entering the world in 3D</p><div class="x-bar"><div></div></div><p class="x-load-msg">Loading…</p><p class="x-load-tip">${TIPS[Math.floor(Math.random() * TIPS.length)]}</p><button class="x-btn x-load-back">Back to the map</button></div></div>`;
      const bar = root.querySelector('.x-bar div'), msg = root.querySelector('.x-load-msg'); root.querySelector('.x-load-back').onclick = () => this.close();
      const progress = (p, m) => { bar.style.width = Math.round(p * 100) + '%'; if (m) msg.textContent = m + '…'; };
      try {
        if (!webgl2()) throw new Error('Your browser or graphics card does not support WebGL 2, which 3D Explore needs. Try the latest Chrome, Edge or Firefox.');
        await new Promise((r) => setTimeout(r, 30));
        if (!loading) loading = (async () => { let i = 0; for (const f of FILES) { progress(0.01 + 0.04 * (i++ / FILES.length), 'Loading the 3D engine'); await loadScript(f); } })();
        await loading; if (!this.active) return;
        { let st = {}; try { st = JSON.parse(localStorage.getItem('ma:explore:settings') || '{}'); } catch (e) { /* ignore */ } if (st.buildPack === 'village' && !(MA.X.ASSETS && MA.X.ASSETS.village)) { progress(0.05, 'Loading the Medieval Village pack'); try { await loadScript('js/explore/assets-village.js'); } catch (e) { console.warn(e); } } }
        const X = MA.X; const E = this.engine = new X.Engine(root, world, { dm: app ? app.dmMode !== false : true, hero: localStorage.getItem('ma:explore:hero') || 'Knight' });
        await E.init((p, m) => progress(0.05 + p * 0.95, m)); if (!this.active) { E.dispose(); return; }
        E.hud = new X.HUD(E, root);
        if (opt.resume) { E.player.teleport(opt.resume.x, opt.resume.z, opt.resume.yaw); if (opt.resume.tod != null) E.tod = opt.resume.tod; }
        if (opt.at) { const stl = world.settlements.find((s) => s.id === opt.at); const sp = stl && E.G.spawnFor(stl); if (sp) E.player.teleport(sp.x, sp.z, sp.yaw); }
        root.querySelector('.x-loading').remove();
        E.terrain.update(E.camera.position, true); E.veg.update(E.player.pos, true); E.start();
        const ok = opt.resume ? true : await E.hud.heroPicker(false); if (!ok || !this.active) return;
        E.terrain.update(E.camera.position, true); E.veg.update(E.player.pos, true);
        E.hud.relock(); setTimeout(() => { if (!this.active) return; const T0 = E.G.towns.find((t) => Math.hypot(t.cx - E.player.pos.x, t.cz - E.player.pos.z) < Math.max(t.rx, t.rz) * 1.1); E.hud.reveal(T0 ? T0.stl.name : world.name, T0 ? (MA.SETTLEMENTS[T0.stl.type] || {}).name : 'Your journey begins'); }, 400);
      } catch (e) {
        console.error(e); const card = root.querySelector('.x-load-card'); if (card) { msg.textContent = 'Something went wrong: ' + (e && e.message ? e.message : e); msg.classList.add('err'); } else { this.close(); MA.dom && MA.dom.toast && MA.dom.toast('3D Explore failed: ' + e.message, 'error', 6000); }
      }
    },
    close() {
      if (!this.active) return; this.active = false; try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) { /* ignore */ }
      if (this.engine) { try { this.engine.dispose(); } catch (e) { console.warn(e); } this.engine = null; }
      if (this.root) { this.root.remove(); this.root = null; }
      if (MA.app) { MA.app.resize(); MA.app.requestRender && MA.app.requestRender(); }
    },
  };
  MA.X = MA.X || {}; MA.X.close = () => Explore.close();
  // rebuild the world in place (after changing the building pack), keeping the hero where they stand
  MA.X.reload = () => { const E = Explore.engine; if (!E) return; const w = E.world; const r = { x: E.player.pos.x, z: E.player.pos.z, yaw: E.player.yaw, tod: E.tod }; Explore.close(); setTimeout(() => Explore.open(w, { resume: r }), 50); };
})(window.MA = window.MA || {});
