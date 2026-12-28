/* D&D Map Builder - the worlds folder: a folder on the computer (Documents\My Games\D&D Map Builder by default) where
   every world is also written as a .dndmap file, where save and load dialogs open, where the app looks for saved worlds,
   and where crash copies are kept. Browser storage stays the main copy, so nothing is lost if the folder can't be reached.
   A web page can't create or open a folder by itself: the person picks it once (Chrome and Edge). Chrome never lets a page
   have the whole Documents folder, so the person picks Documents\My Games (or any folder) and the app makes
   "D&D Map Builder" inside it. Chrome 122+ offers "Allow on every visit", so it is usually a one-time step.
   People who are between two maps (js/travel.js) are in none of those files, so they have one of their own, "People on journeys.json",
   written after every world. It is read first and added to, never just replaced: another computer may have written it.
   Loads after recovery.js and before app.js. */
'use strict';
(function (MA) {
  const U = MA.util, { h, $ } = MA.dom; const S = MA.storage;
  const NAME = 'D&D Map Builder', PARENT = 'My Games', RECOVERY = 'Recovery', PEOPLE = 'People on journeys.json';
  const can = () => typeof window.showDirectoryPicker === 'function';
  const pick0 = { save: window.showSaveFilePicker, open: window.showOpenFilePicker };

  // ---------------------------------------------------------------- remembering the folder (its own small database)
  let dbp = null;
  const db = () => { if (dbp) return dbp; dbp = new Promise((res, rej) => { if (!window.indexedDB) return rej(new Error('no idb')); const rq = indexedDB.open('dnd-map-builder-folder', 1); rq.onupgradeneeded = () => rq.result.createObjectStore('kv'); rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); }); return dbp; };
  const kv = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction('kv', mode); const r = fn(t.objectStore('kv')); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }); };
  const get = (k) => kv('readonly', (st) => st.get(k)); const put = (k, v) => kv('readwrite', (st) => st.put(v, k));

  const F = MA.WorldsFolder = {
    dir: null, ok: false, files: {}, busy: {}, pending: {},
    can,
    async load() { try { const r = await get('folder'); if (r && r.dir) { this.dir = r.dir; this.files = r.files || {}; this.ok = (await this.dir.queryPermission({ mode: 'readwrite' })) === 'granted'; } } catch (e) { console.warn(e); } this.show(); },
    async store() { try { await put('folder', { dir: this.dir, files: this.files }); } catch (e) { console.warn(e); } },
    label() { return this.dir ? (this.dir.name === NAME ? '…\\' + PARENT + '\\' + NAME : this.dir.name) : 'Not chosen'; },

    // ---------------------------------------------------------------- choosing it (needs a click)
    async choose() {
      if (!can()) { this.unsupported(); return false; }
      const go = await MA.dom.modal({ title: 'Choose your worlds folder', body: `<p>Your worlds will also be saved as <b>.dndmap</b> files in a folder on this computer, and save and load windows will open there.</p>
        <ol class="wf-steps"><li>In the window that opens, go into <b>Documents</b>.</li><li>Open <b>${PARENT}</b>, or make it with <b>New folder</b> if it isn't there.</li><li>Click <b>Select Folder</b>. The app makes a <b>${U.esc(NAME)}</b> folder inside it.</li></ol>
        <p class="hint">The browser can't open Documents on its own, and Chrome doesn't let a website have the whole Documents folder, which is why you pick ${PARENT}. You can pick any other folder instead. Chrome will ask to let this page edit the folder: choose <b>Allow</b>, and later <b>Allow on every visit</b> so you don't need to do this again.</p>`,
        buttons: [{ label: 'Cancel', value: null }, { label: 'Choose folder…', value: true, primary: true }] });
      if (!go) return false;
      let dir; try { dir = await window.showDirectoryPicker({ id: 'dnd-worlds', mode: 'readwrite', startIn: this.dir || 'documents' }); } catch (e) { if (e && e.name === 'AbortError') return false; MA.dom.modal({ title: 'Could not use that folder', body: `<p>${U.esc(e.message)}</p><p>Pick a folder inside Documents, such as Documents\\${PARENT}.</p>` }); return false; }
      try {
        if (dir.name === PARENT) dir = await dir.getDirectoryHandle(NAME, { create: true });
        else if (dir.name !== NAME) { const c = await MA.dom.modal({ title: 'Use this folder?', body: `<p>Keep your worlds straight in <b>${U.esc(dir.name)}</b>, or make a <b>${U.esc(NAME)}</b> folder inside it?</p>`, buttons: [{ label: 'Use ' + dir.name, value: 'here' }, { label: 'Make ' + NAME + ' inside', value: 'sub', primary: true }] }); if (!c) return false; if (c === 'sub') dir = await dir.getDirectoryHandle(NAME, { create: true }); }
      } catch (e) { MA.dom.modal({ title: 'Could not make the folder', body: `<p>${U.esc(e.message)}</p>` }); return false; }
      this.dir = dir; this.ok = true; this.files = {}; await this.store(); this.show();
      const n = await this.copyAll(); const found = (await this.scan()).filter((f) => f.state !== 'same').length;
      MA.dom.toast('Worlds folder set: ' + this.label() + '. ' + (n ? n + ' world' + (n === 1 ? '' : 's') + ' copied into it. ' : '') + (found ? found + ' saved world' + (found === 1 ? '' : 's') + ' found there: see Worlds.' : 'Every save now also writes a file there.'), '', 7000);
      if (MA.ui && MA.ui.refreshPanel) MA.ui.refreshPanel(); return true;
    },
    async reconnect() { if (!this.dir) return this.choose(); try { this.ok = (await this.dir.requestPermission({ mode: 'readwrite' })) === 'granted'; } catch (e) { this.ok = false; } this.show(); if (this.ok) { MA.dom.toast('Worlds folder reconnected.'); const a = MA.app; if (a.world) this.write(a.world); this.announce(); } return this.ok; },
    async forget() { this.dir = null; this.ok = false; this.files = {}; await put('folder', null).catch(() => {}); this.show(); MA.dom.toast('The app stopped using the worlds folder. The files in it stay on your computer.'); if (MA.ui && MA.ui.refreshPanel) MA.ui.refreshPanel(); },
    unsupported() { MA.dom.modal({ title: 'Worlds folder', body: '<p>This browser can\'t keep a folder on your computer up to date. Chrome and Edge can.</p><p>Your worlds are still saved safely inside this browser, and <b>Save › Download a backup</b> saves a .dndmap file to your Downloads folder.</p>' }); },
    async ready() { if (!this.dir) return false; if (this.ok) return true; try { this.ok = (await this.dir.queryPermission({ mode: 'readwrite' })) === 'granted'; } catch (e) { this.ok = false; } this.show(); return this.ok; },

    // ---------------------------------------------------------------- writing worlds into it
    fileFor(w) {
      if (this.files[w.id]) return this.files[w.id];
      const base = S.safeName(w.name) || 'World'; const taken = new Set(Object.values(this.files).concat(this.names || [])); let n = base + S.EXT, k = 2; while (taken.has(n)) n = base + ' (' + k++ + ')' + S.EXT;
      this.files[w.id] = n; this.store(); return n;
    },
    // before a world gets its first file: is it there already, and which names are taken by worlds this browser doesn't know?
    async look() { const names = []; try { for await (const [name] of this.dir.entries()) names.push(name); await this.scan(); } catch (e) { console.warn(e); } this.names = names; },
    async write(w, data) {
      if (!(await this.ready())) return false; if (!this.files[w.id]) await this.look(); if (this.busy[w.id]) { this.pending[w.id] = w; return true; }
      this.busy[w.id] = true; try { const fh = await this.dir.getFileHandle(this.fileFor(w), { create: true }); const ws = await fh.createWritable(); await ws.write(data || S.serialize(w)); await ws.close(); this.lastWrite = Date.now(); this.err = null; this.removeRecovery(w); await this.writeTravellers(w.id); }
      catch (e) { console.warn('worlds folder write failed', e); this.err = e; if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) { this.ok = false; this.show(); } return false; }
      finally { this.busy[w.id] = false; const p = this.pending[w.id]; if (p) { delete this.pending[w.id]; this.write(p); } }
      return true;
    },
    async copyAll() { let n = 0; const newer = new Set((await this.scan()).filter((f) => f.state === 'newer').map((f) => f.id)); for (const m of await S.list()) { if (newer.has(m.id)) continue; try { const w = MA.app.world && MA.app.world.id === m.id ? MA.app.world : await S.load(m.id); if (await this.write(w)) n++; } catch (e) { console.warn(e); } } return n; },
    // people between maps: one after the other, so two saves never mix
    async travellers() { let fh; try { fh = await this.dir.getFileHandle(PEOPLE); } catch (e) { if (e && e.name === 'NotFoundError') return null; throw e; } return (await fh.getFile()).text(); },
    writeTravellers(id) { this.busy[PEOPLE] = true; const job = this.line = (this.line || Promise.resolve()).then(() => this.putTravellers(id)).catch((e) => console.warn('travellers not written to the worlds folder', e)); return job.then(() => { if (this.line === job) this.busy[PEOPLE] = false; }); },
    async putTravellers(id) {
      const T = MA.Travel; if (!T || !T.folderMerge || !(await this.ready())) return; const put = async (name, text) => { const fh = await this.dir.getFileHandle(name, { create: true }), ws = await fh.createWritable(); await ws.write(text); await ws.close(); };
      const txt = await this.travellers(); let old = null; if (txt) try { old = JSON.parse(txt); } catch (e) { console.warn(e); await put(PEOPLE.replace('.json', ' - damaged.json'), txt); }
      const o = T.folderMerge(old, id); if (o) { await put(PEOPLE, o.text); T.folderSeen(o.savedAt); }
    },
    async writeRecovery(w, why) { if (!(await this.ready())) return; if (!this.files[w.id]) await this.look(); try { const d = await this.dir.getDirectoryHandle(RECOVERY, { create: true }); const fh = await d.getFileHandle(this.fileFor(w).replace(/\.dndmap$/, '') + ' - unsaved changes' + S.EXT, { create: true }); const ws = await fh.createWritable(); await ws.write(S.serialize(w)); await ws.close(); } catch (e) { console.warn(e); } },
    async removeRecovery(w) { try { if (!this.files[w.id]) return; const d = await this.dir.getDirectoryHandle(RECOVERY); await d.removeEntry(this.files[w.id].replace(/\.dndmap$/, '') + ' - unsaved changes' + S.EXT); } catch (e) { /* none there */ } },

    // ---------------------------------------------------------------- finding worlds in it
    async scan() {
      if (!(await this.ready())) return []; const idx = new Map((await S.list()).map((m) => [m.id, m])); const out = [];
      for await (const [name, hd] of this.dir.entries()) {
        if (hd.kind !== 'file' || !/\.(dndmap|atlas\.json)$/i.test(name)) continue;
        try { const f = await hd.getFile(); const txt = await f.text(); const o = JSON.parse(txt); if (!o || !o.world) continue; const w = o.world; const saved = Date.parse(o.savedAt) || f.lastModified; const m = idx.get(w.id);
          const state = !m ? 'new' : saved > (m.updated || 0) + 2000 ? 'newer' : 'same'; if (m && !this.files[w.id]) { this.files[w.id] = name; this.store(); }
          out.push({ name, file: f, id: w.id, title: w.name || name, saved, state, size: f.size, W: w.W, H: w.H, stl: (w.settlements || []).length }); } catch (e) { /* not a world file */ }
      }
      return out.sort((a, b) => b.saved - a.saved);
    },
    async announce() { const l = (await this.scan()).filter((f) => f.state !== 'same'); if (!l.length) return; MA.dom.toast(l.length + ' world' + (l.length === 1 ? ' in your worlds folder is' : 's in your worlds folder are') + ' not in this browser yet, or newer there. Open Worlds to load ' + (l.length === 1 ? 'it' : 'them') + '.', '', 8000); },
    async folderSection(close) {
      const box = h('div', { class: 'wf-section' }); box.appendChild(h('div', { class: 'form-h' }, 'In your worlds folder (' + this.label() + ')'));
      if (!this.dir) { box.appendChild(h('p', { class: 'hint' }, can() ? 'Choose a folder on your computer to keep every world as a file, too.' : 'This browser can\'t use a folder on your computer. Chrome and Edge can.')); if (can()) box.appendChild(MA.ui.buttons([{ label: 'Choose worlds folder…', icon: 'open-folder', action: () => { close(); this.choose(); } }])); return box; }
      if (!(await this.ready())) { box.appendChild(h('p', { class: 'hint' }, 'The browser needs your OK again to open the folder.')); box.appendChild(MA.ui.buttons([{ label: 'Reconnect the folder', icon: 'open-folder', action: async () => { if (await this.reconnect()) { close(); MA.ui.worldsDialog(); } } }])); return box; }
      const list = await this.scan(); if (!list.length) box.appendChild(h('p', { class: 'hint' }, 'No world files there yet. They appear as you save.'));
      for (const f of list) box.appendChild(h('div', { class: 'snap-row' }, h('div', { class: 'snap-when' }, h('b', {}, f.title), h('small', {}, f.name + ' · ' + U.fmtTime(f.saved))),
        h('div', { class: 'snap-why' }, f.state === 'same' ? 'Same as in this browser' : f.state === 'newer' ? 'Newer than the copy in this browser' : 'Not in this browser yet'),
        h('div', { class: 'snap-btns' }, f.state === 'same' ? h('button', { class: 'btn', onclick: async () => { close(); await MA.app.openWorld(f.id); } }, 'Open') : h('button', { class: 'btn primary', onclick: async () => { close(); await this.openFile(f); } }, f.state === 'newer' ? 'Load newer copy' : 'Load'))));
      return box;
    },
    async openFile(f) {
      try { const w = S.deserialize(await f.file.text()); const app = MA.app; const exists = (await S.list()).some((m) => m.id === w.id);
        if (exists) { try { await S.snapshot(await S.load(w.id), 'Before loading the newer copy from the worlds folder', true); } catch (e) { /* keep going */ } }
        if (app.dirty) await app.saveNow(); const more = await this.takeTravellers(w); app.setWorld(w); await app.saveNow(); MA.dom.toast('Loaded "' + w.name + '" from your worlds folder.' + (exists ? ' The copy that was in this browser is kept as a snapshot.' : '') + (more.length ? ' ' + more.join(', ') + ' came too, because people are travelling between ' + (more.length > 1 ? 'these maps.' : 'the two.') : ''), '', more.length ? 7000 : undefined);
      } catch (e) { MA.dom.modal({ title: 'Could not load it', body: `<p>${U.esc(e.message)}</p>` }); }
    },

    // the people between maps, and the newer copies of the maps they are travelling between. Gives the names of those maps
    async takeTravellers(w) {
      const T = MA.Travel, names = []; if (!T || !T.folderTake) return names; let f = null; try { f = JSON.parse(await this.travellers()); } catch (e) { console.warn(e); } if (!f) return names;
      const links = new Set(T.folderLinks(f, w.id)), idx = new Map((await S.list()).map((m) => [m.id, m])), fresh = [w.id]; await S.save(w, (idx.get(w.id) || {}).thumb);
      if (links.size) for (const q of await this.scan()) if (links.has(q.id) && q.state !== 'same' && !fresh.includes(q.id)) try { const x = S.deserialize(await q.file.text()), m = idx.get(x.id); if (m) await S.snapshot(await S.load(x.id), 'Before loading the newer copy from the worlds folder', true).catch(() => {}); await S.save(x, m && m.thumb); fresh.push(x.id); names.push(x.name); } catch (e) { console.warn(e); }
      await T.folderTake(f, fresh); return names;
    },

    // ---------------------------------------------------------------- status bar and preferences
    show() {
      let el = $('#folder-status'); const st = $('#status'); if (!el && st) { el = h('span', { id: 'folder-status', class: 'hidden' }); st.insertBefore(el, $('#save-status')); el.addEventListener('click', () => (this.ok ? this.prefsDialog() : this.reconnect())); }
      if (!el) return; if (!this.dir) { el.classList.add('hidden'); return; }
      el.classList.remove('hidden'); el.classList.toggle('warn', !this.ok); el.innerHTML = MA.icon.svg(this.ok ? 'open-folder' : 'padlock') + ' ' + U.esc(this.ok ? 'Worlds folder: ' + this.dir.name : 'Click to reconnect your worlds folder');
      el.title = this.ok ? 'Every save also writes a .dndmap file in this folder.' : 'The browser needs your OK again to keep writing to your worlds folder. Your work is still saved in the browser.';
    },
    prefsBox() {
      const box = h('div', { class: 'wf-prefs' }); box.appendChild(h('label', { class: 'fld' }, h('span', {}, 'Worlds folder'), h('div', { class: 'wf-path' }, this.dir ? this.label() + (this.ok ? '' : ' (needs reconnecting)') : (can() ? 'Not chosen. Suggested: Documents\\' + PARENT + '\\' + NAME : 'Not available in this browser'))));
      const btns = []; if (can()) btns.push({ label: this.dir ? 'Change folder…' : 'Choose folder…', icon: 'open-folder', action: () => this.choose() }); if (this.dir && !this.ok) btns.push({ label: 'Reconnect', icon: 'padlock', action: () => this.reconnect() }); if (this.dir) btns.push({ label: 'Stop using it', icon: 'padlock', action: () => this.forget() });
      if (btns.length) box.appendChild(MA.ui.buttons(btns));
      box.appendChild(h('p', { class: 'hint' }, can() ? 'Every world is also saved there as a .dndmap file, save and load windows open there, the Worlds list shows what it holds, and copies of unsaved changes go in its Recovery folder. Your worlds stay saved in this browser too.' : 'Your worlds are saved inside this browser. Chrome and Edge can also keep them in a folder on your computer.'));
      return box;
    },
    prefsDialog() { MA.dom.modal({ title: 'Worlds folder', body: this.prefsBox() }); },
    // a one-time suggestion, a little after the app opens
    suggest() {
      if (!can() || this.dir || (MA.Prefs && MA.Prefs.get('folderAsked'))) return; if (MA.Prefs) MA.Prefs.set('folderAsked', true); if ($('.backup-banner')) return;
      const bar = h('div', { class: 'backup-banner wf-banner' }, h('span', { html: MA.icon.svg('open-folder') }), h('div', { class: 'bb-text' }, h('b', {}, 'Keep your worlds in a folder on your computer?'), h('div', {}, 'Choose Documents\\' + PARENT + ' once and every world is also saved as a file in ' + PARENT + '\\' + NAME + '.')),
        h('button', { class: 'btn primary', onclick: () => { bar.remove(); this.choose(); } }, 'Choose folder…'), h('button', { class: 'btn', onclick: () => bar.remove() }, 'Not now'));
      $('#stage').appendChild(bar);
    },

    // ---------------------------------------------------------------- wiring
    async init() {
      if (this.ready_) return; this.ready_ = true; await this.load();
      // every save also writes the folder copy; crash copies go in its Recovery folder
      const Sf = MA.Safety; if (Sf && Sf.afterSave) { const a0 = Sf.afterSave.bind(Sf); Sf.afterSave = async (w) => { const r = await a0(w); if (this.dir) this.write(w); return r; }; }
      const R = MA.Recovery; if (R && R.journal) { const j0 = R.journal.bind(R); R.journal = async (why) => { const r = await j0(why); if (this.dir && MA.app.world) this.writeRecovery(MA.app.world, why); return r; }; }
      // save and load windows open in the folder
      if (pick0.save) window.showSaveFilePicker = (o = {}) => pick0.save.call(window, this.dir && !o.startIn ? Object.assign({ startIn: this.dir }, o) : o);
      if (pick0.open) window.showOpenFilePicker = (o = {}) => pick0.open.call(window, this.dir && !o.startIn ? Object.assign({ startIn: this.dir }, o) : o);
      const pf = S.pickFile; S.pickFile = async (accept) => { if (pick0.open && this.dir) { try { const [hd] = await window.showOpenFilePicker({ types: [{ description: 'D&D Map Builder world', accept: { 'application/octet-stream': ['.dndmap', '.json'] } }], excludeAcceptAllOption: false }); return hd ? await hd.getFile() : null; } catch (e) { if (e && e.name === 'AbortError') return null; } } return pf(accept); };
      const ex = S.exportProject; S.exportProject = (w) => { if (!pick0.save || !this.dir) return ex(w); (async () => { try { const hd = await window.showSaveFilePicker({ suggestedName: S.safeName(w.name) + ' backup ' + new Date().toISOString().slice(0, 10) + S.EXT, types: [{ description: 'D&D Map Builder world', accept: { 'application/octet-stream': [S.EXT] } }] }); const ws = await hd.createWritable(); await ws.write(S.serialize(w)); await ws.close(); S.markBackup(w.id); MA.dom.toast('Backup saved as ' + hd.name + '.'); } catch (e) { if (e && e.name === 'AbortError') return; console.warn(e); ex(w); } })(); };
      // the Worlds dialog lists what is in the folder
      const UI = MA.ui; const wd = UI.worldsDialog; UI.worldsDialog = async (...args) => { const r = wd.apply(UI, args); setTimeout(async () => { const body = document.querySelector('.modal .worlds'); if (!body) return; const close = () => { const b = document.querySelector('.modal-back'); if (b) b.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); }; body.appendChild(await this.folderSection(close)); }, 30); return r; };
      // Save menu item
      if (Sf && Sf.toggleMenu) { const m0 = Sf.toggleMenu.bind(Sf); Sf.toggleMenu = () => { const r = m0(); const m = $('#save-menu'); if (!m || m.classList.contains('hidden')) return r; const b = h('button', { class: 'mi', html: MA.icon.svg('open-folder') + `<span><b>${this.dir ? 'Worlds folder: ' + U.esc(this.dir.name) : 'Choose a worlds folder…'}</b><small>${this.dir ? (this.ok ? 'Every save also writes a file there' : 'Click to reconnect') : 'Keep every world as a file on this computer'}</small></span>` }); b.onclick = () => { m.classList.add('hidden'); if (!this.dir) this.choose(); else if (!this.ok) this.reconnect(); else this.prefsDialog(); }; m.appendChild(b); return r; }; }
      const st = document.createElement('style'); st.textContent = '#folder-status{cursor:pointer;margin-right:12px;display:inline-flex;align-items:center;gap:4px}#folder-status svg{width:14px;height:14px;fill:currentColor}#folder-status.warn{color:#e0a040;font-weight:bold}#folder-status.hidden{display:none}.wf-path{font-size:13px;padding:4px 0;word-break:break-all}.wf-section{margin-top:16px}.wf-steps{margin:8px 0 8px 20px}.wf-steps li{margin:3px 0}';
      document.head.appendChild(st);
      if (this.dir && this.ok) setTimeout(() => this.announce(), 2500); else setTimeout(() => this.suggest(), 90 * 1000);
    },
  };

  // Settings › App preferences
  function prefs() {
    const Pal = MA.Palette; if (!Pal || !Pal.prefsSection || Pal._wf) return; Pal._wf = true; const base = Pal.prefsSection;
    Pal.prefsSection = function () { const box = base.call(this); try { box.appendChild(F.prefsBox()); } catch (e) { console.error(e); } return box; };
  }
  // start after the app has opened its world (Safety.init runs then)
  const Sf = MA.Safety; if (Sf) { const i0 = Sf.init.bind(Sf); Sf.init = async function () { const r = await i0(); F.init(); return r; }; }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', prefs); else prefs();
})(window.MA);
