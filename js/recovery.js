/* D&D Map Builder - autosave interval and world recovery.
   Builds on safety.js (Save menu, snapshots, linked file, deleted worlds) and closes the remaining gaps:
   - autosave timing you choose (after every change, every 30 s … 10 min, or off)
   - saves whenever the tab is hidden or closed, and before switching worlds
   - a crash copy of unsaved changes, kept apart from the main save, offered back after a crash
   - frequent rolling snapshots for the last half hour on top of the hourly ones
   - retries when a save fails, with an emergency copy and a download button
   - a damaged world that will not open is offered back from its newest snapshot or crash copy
   - the same world open in two tabs no longer overwrites itself: one tab edits, the other waits
   - a Recovery centre that shows all of this in one place
   Loads after safety.js and before app.js. */
'use strict';
(function (MA) {
  const U = MA.util, { h, $ } = MA.dom; const S = MA.storage;
  const Prefs = () => MA.Prefs;
  const OPTIONS = [[0, 'After every change (recommended)'], [30, 'Every 30 seconds'], [60, 'Every minute'], [120, 'Every 2 minutes'], [300, 'Every 5 minutes'], [600, 'Every 10 minutes'], [-1, 'Off: only when I save (Ctrl+S) or close']];
  const JOURNAL_EVERY = 15 * 1000; // crash copy of unsaved changes, when saving is not immediate
  const RECENT_EVERY = 2 * 60 * 1000, RECENT_KEEP = 10; // rolling snapshots for the last half hour
  const RETRY = [5, 15, 60, 180];
  const ago = (t) => { const d = (Date.now() - t) / 1000; if (d < 60) return 'just now'; if (d < 3600) return Math.round(d / 60) + ' min ago'; if (d < 86400) return Math.round(d / 3600) + ' h ago'; return Math.round(d / 86400) + ' days ago'; };
  const mmss = (s) => (s >= 60 ? Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') : s + 's');
  const kb = (n) => (n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1000)) + ' KB');

  // ---------------------------------------------------------------- crash copies (their own database, so a full or broken main store does not take them down)
  let jdb = null;
  const openJ = () => { if (jdb) return jdb; jdb = new Promise((res, rej) => { if (!window.indexedDB) return rej(new Error('no idb')); const rq = indexedDB.open('dnd-map-builder-recovery', 1); rq.onupgradeneeded = () => { rq.result.createObjectStore('journal', { keyPath: 'world' }); }; rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); }); return jdb; };
  const jtx = async (mode, fn) => { const db = await openJ(); return new Promise((res, rej) => { const t = db.transaction('journal', mode); const r = fn(t.objectStore('journal')); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); };
  const J = {
    put: (w, why) => jtx('readwrite', (st) => st.put({ world: w.id, name: w.name, t: Date.now(), based: w.updated || 0, why: why || 'Unsaved changes', data: S.serialize(w) })),
    get: (id) => jtx('readonly', (st) => st.get(id)),
    del: (id) => jtx('readwrite', (st) => st.delete(id)),
    all: async () => { const db = await openJ(); return new Promise((res, rej) => { const out = []; const rq = db.transaction('journal', 'readonly').objectStore('journal').openCursor(); rq.onsuccess = () => { const c = rq.result; if (c) { const v = c.value; out.push({ world: v.world, name: v.name, t: v.t, based: v.based, why: v.why, size: v.data.length }); c.continue(); } else res(out.sort((a, b) => b.t - a.t)); }; rq.onerror = () => rej(rq.error); }); },
  };

  const R = MA.Recovery = {
    J, OPTIONS, tab: U.uid ? U.uid('tab') : 'tab' + Math.random().toString(36).slice(2), paused: false, timer: 0, due: 0, lastSave: Date.now(), lastJournal: 0, fails: 0, failedOpen: null,
    every() { const v = Prefs() ? Prefs().get('autosaveEvery') : undefined; return typeof v === 'number' ? v : 0; },
    setEvery(v) { if (Prefs()) Prefs().set('autosaveEvery', v); this.clear(); const a = MA.app; if (a && a.dirty) this.schedule(); this.status(); MA.dom.toast('Autosave: ' + OPTIONS.find((o) => o[0] === v)[1].replace(' (recommended)', '').toLowerCase() + '.'); },
    label() { const o = OPTIONS.find((x) => x[0] === this.every()); return o ? o[1].replace(' (recommended)', '') : 'After every change'; },

    // ---------------------------------------------------------------- when to save
    schedule() {
      const a = MA.app; if (!a || !a.world) return; const ev = this.every();
      if (this.paused) { this.status(); return; }
      if (ev === 0) { this.quick.call(a); return; }
      if (ev > 0 && !this.timer) { this.due = Math.max(Date.now() + 1500, this.lastSave + ev * 1000); this.timer = setTimeout(() => { this.timer = 0; this.due = 0; if (a._pointerDown) { this.schedule(); return; } (window.requestIdleCallback || ((f) => setTimeout(f, 1)))(() => a.saveNow(), { timeout: 2000 }); }, this.due - Date.now()); }
      this.journalSoon(); this.status();
    },
    clear() { if (this.timer) clearTimeout(this.timer); this.timer = 0; this.due = 0; },
    // a crash copy every 15 s while there are unsaved changes and saving is not immediate
    journalSoon() {
      if (this.jt) return; const wait = Math.max(1000, this.lastJournal + JOURNAL_EVERY - Date.now());
      this.jt = setTimeout(() => { this.jt = 0; const a = MA.app; if (!a.dirty || !a.world || a._pointerDown) { if (a.dirty) this.journalSoon(); return; } (window.requestIdleCallback || ((f) => setTimeout(f, 1)))(() => this.journal('Unsaved changes'), { timeout: 3000 }); }, wait);
    },
    async journal(why) { const a = MA.app; if (!a.world) return false; try { await J.put(a.world, why); this.lastJournal = Date.now(); return true; } catch (e) { console.warn('crash copy failed', e); return false; } },
    status() {
      const a = MA.app; if (!a || !$('#save-status')) return; const el = $('#save-status');
      if (this.paused) { el.textContent = 'Not saving: this world is open in another tab'; el.classList.add('warn'); return; }
      if (this.fails && a.dirty) { el.textContent = 'Save failed, trying again… (your changes are kept)'; el.classList.add('warn'); return; }
      el.classList.remove('warn');
      if (!a.dirty) return; const ev = this.every();
      if (ev === -1) el.textContent = 'Unsaved changes · Ctrl+S to save';
      else if (ev > 0 && this.due) el.textContent = 'Unsaved changes · autosave in ' + mmss(Math.max(0, Math.ceil((this.due - Date.now()) / 1000)));
    },

    // ---------------------------------------------------------------- after each save
    async saved(w) {
      this.lastSave = Date.now(); this.fails = 0; this.clear(); if (this.jt) { clearTimeout(this.jt); this.jt = 0; } const bar = $('.save-fail-banner'); if (bar) bar.remove();
      J.del(w.id).catch(() => {});
      // rolling snapshots: one every 2 minutes, the newest 10 kept, on top of the hourly ones
      const k = 'recent:' + w.id; const last = this[k] || 0; if (Date.now() - last >= RECENT_EVERY) { this[k] = Date.now(); this.recentSnap(w); }
      this.post({ type: 'saved', world: w.id, updated: w.updated });
      if (Date.now() - (this.lastEstimate || 0) > 10 * 60 * 1000) this.checkSpace();
    },
    async recentSnap(w) {
      try { if (!(await S.snapshot(w, 'Recent (every 2 minutes)'))) return; const l = (await S.listSnapshots(w.id)).filter((s) => !s.manual && /^Recent/.test(s.reason || '')); const drop = l.slice(RECENT_KEEP); for (const d of drop) await S.deleteSnapshot(d.key); } catch (e) { console.warn(e); }
    },
    async failed(err) {
      this.fails++; const a = MA.app; await this.journal('Saved here because the normal save failed');
      const wait = RETRY[Math.min(RETRY.length - 1, this.fails - 1)]; this.clear(); this.timer = setTimeout(() => { this.timer = 0; a.saveNow(); }, wait * 1000); this.status();
      if (this.fails === 2 && !$('.save-fail-banner')) {
        const bar = h('div', { class: 'backup-banner save-fail-banner' }, h('span', { html: MA.icon.svg('backup') }), h('div', { class: 'bb-text' }, h('b', {}, 'Saving is not working right now'), h('div', {}, 'The browser refused the save (' + ((err && err.message) || 'unknown error') + '). A crash copy of your changes is kept and saving keeps retrying. To be safe, download a backup now.')),
          h('button', { class: 'btn primary', onclick: () => { try { S.exportProject(a.world); bar.remove(); } catch (e) { MA.dom.toast('Download failed: ' + e.message, 'error'); } } }, 'Download backup'),
          h('button', { class: 'btn', onclick: () => { bar.remove(); this.centre(); } }, 'Recovery centre'));
        $('#stage').appendChild(bar);
      }
    },
    async checkSpace() {
      this.lastEstimate = Date.now(); try { if (!navigator.storage || !navigator.storage.estimate) return; const e = await navigator.storage.estimate(); this.space = e; if (e.quota && e.usage / e.quota > 0.9 && !this.spaceWarned) { this.spaceWarned = true; MA.dom.toast('Browser storage is almost full (' + kb(e.usage) + ' of ' + kb(e.quota) + '). Download backups and delete old snapshots or worlds you no longer need.', 'warn', 9000); } } catch (e) { /* ignore */ }
    },

    // ---------------------------------------------------------------- one world, one editing tab
    chan: null,
    post(m) { try { if (this.chan) this.chan.postMessage(Object.assign({ tab: this.tab }, m)); } catch (e) { /* ignore */ } },
    claim() { const a = MA.app; if (!a.world) return; this.post({ type: 'claim', world: a.world.id }); },
    async onMsg(m) {
      const a = MA.app; if (!m || m.tab === this.tab || !a.world || m.world !== a.world.id) return;
      if (m.type === 'claim') { // another tab opened this world: hand it over
        if (!this.paused && a.dirty) { await this.saveRaw(); }
        this.pause(true); this.post({ type: 'released', world: a.world.id, updated: a.world.updated });
      } else if ((m.type === 'released' || m.type === 'saved') && !this.paused && !a.dirty && m.updated > (a.world.updated || 0)) { // the other tab saved changes this tab has not seen yet
        try { const cam = a.worldEd && a.worldEd.view ? Object.assign({}, a.worldEd.view.cam) : null; const w = await S.load(a.world.id); if (a.mode !== 'world') return; a.setWorld(w); if (cam && a.worldEd) { Object.assign(a.worldEd.view.cam, cam); a.requestRender(); } MA.dom.toast('Picked up the latest changes saved in your other tab.'); } catch (e) { console.warn(e); }
      } else if (m.type === 'saved' && this.paused) { this.otherUpdated = m.updated; }
    },
    pause(on) {
      this.paused = on; this.clear(); const old = $('.tab-banner'); if (old) old.remove(); this.status();
      if (!on) return; const a = MA.app;
      const bar = h('div', { class: 'backup-banner tab-banner' }, h('span', { html: MA.icon.svg('padlock') }), h('div', { class: 'bb-text' }, h('b', {}, 'This world is open in another tab'), h('div', {}, 'To stop the two tabs overwriting each other, only one of them saves. Changes made here are not saved while this message shows.')),
        h('button', { class: 'btn primary', onclick: async () => { try { const w = await S.load(a.world.id); a.setWorld(w); } catch (e) { console.warn(e); } this.pause(false); this.claim(); MA.dom.toast('Editing here now. The other tab has stopped saving.'); } }, 'Edit in this tab'));
      $('#stage').appendChild(bar);
    },

    // ---------------------------------------------------------------- after a crash, or a world that will not open
    async startup() {
      const a = MA.app; let shown = false;
      if (this.failedOpen) { shown = true; await this.damaged(this.failedOpen.id, this.failedOpen.err); }
      const crashed = (() => { try { return localStorage.getItem('ma:open') === '1'; } catch (e) { return false; } })();
      try { localStorage.setItem('ma:open', '1'); } catch (e) { /* ignore */ }
      let list = []; try { list = await J.all(); } catch (e) { return; }
      const idx = await S.list().catch(() => []); const upd = new Map(idx.map((m) => [m.id, m.updated || 0]));
      // crash copies newer than what was saved: offer them back
      const fresh = list.filter((j) => j.t > (upd.get(j.world) || 0) + 500);
      for (const j of list) if (!fresh.includes(j) && upd.has(j.world)) J.del(j.world).catch(() => {}); // already saved since
      if (!fresh.length || shown) return;
      const j = fresh.find((x) => a.world && x.world === a.world.id) || fresh[0];
      const body = h('div', {}, h('p', {}, (crashed ? 'The app did not close properly last time, and ' : '') + `"${j.name}" has changes from ${U.fmtTime(j.t)} that were never saved.`),
        h('p', { class: 'hint' }, 'Restore them to carry on where you left off. If you keep the saved version instead, the unsaved changes are kept as a snapshot in case you want them later.'));
      const pick = await MA.dom.modal({ title: 'Recover unsaved changes?', body, buttons: [{ label: 'Keep the saved version', value: 'keep' }, { label: 'Restore unsaved changes', value: 'restore', primary: true }] });
      if (pick === 'restore') await this.restoreJournal(j.world);
      else if (pick === 'keep') await this.journalToSnapshot(j.world);
    },
    async restoreJournal(id) {
      const a = MA.app; try { const v = await J.get(id); if (!v) throw new Error('The crash copy is gone.'); const w = S.deserialize(v.data);
        try { const cur = await S.load(id); await S.snapshot(cur, 'Before restoring unsaved changes', true); } catch (e) { /* not saved yet, or the saved copy is the damaged one */ }
        a.setWorld(w); await a.saveNow(); MA.dom.toast('Restored the unsaved changes to "' + w.name + '".');
      } catch (e) { console.error(e); MA.dom.modal({ title: 'Could not restore', body: `<p>${U.esc(e.message)}</p>` }); }
    },
    async journalToSnapshot(id) { try { const v = await J.get(id); if (v) { const w = S.deserialize(v.data); await S.snapshot(w, 'Unsaved changes from ' + U.fmtTime(v.t) + ' (crash copy)', true); await J.del(id); MA.dom.toast('Kept the saved version. The unsaved changes are in Save › Snapshots.'); } } catch (e) { console.warn(e); } },
    async damaged(id, err) {
      const snaps = await S.listSnapshots(id).catch(() => []); const j = await J.get(id).catch(() => null); const meta = (await S.list().catch(() => [])).find((m) => m.id === id); const name = (meta && meta.name) || (snaps[0] && snaps[0].name) || 'A world';
      const opts = []; if (j) opts.push({ label: 'Restore the crash copy (' + ago(j.t) + ')', value: 'journal', primary: !snaps.length || j.t > snaps[0].t }); if (snaps.length) opts.push({ label: 'Restore the newest snapshot (' + ago(snaps[0].t) + ')', value: 'snap', primary: !j || snaps[0].t >= j.t });
      opts.unshift({ label: 'Not now', value: null });
      const pick = await MA.dom.modal({ title: `"${name}" could not be opened`, body: `<p>The saved copy of this world looks damaged (${U.esc((err && err.message) || 'unknown error')}). Nothing has been deleted.</p>` + (opts.length > 1 ? '<p>You can bring it back from a copy kept by the app:</p>' : '<p>There is no snapshot or crash copy of it in this browser. If you have a downloaded backup (.dndmap), import it.</p>'), buttons: opts });
      if (pick === 'journal') await this.restoreJournal(id);
      else if (pick === 'snap') { try { const w = await S.loadSnapshot(snaps[0].key); MA.app.setWorld(w); await MA.app.saveNow(); MA.dom.toast('Restored "' + w.name + '" from the snapshot of ' + U.fmtTime(snaps[0].t) + '.'); } catch (e) { MA.dom.modal({ title: 'Could not restore', body: `<p>${U.esc(e.message)}</p>` }); } }
    },

    // ---------------------------------------------------------------- the Recovery centre
    async centre() {
      const a = MA.app; if (a.dirty && !this.paused) await a.saveNow(); const body = h('div', { class: 'snaps rec-centre' }); let close = () => {};
      const sel = h('select', {}, ...OPTIONS.map(([v, l]) => h('option', { value: String(v), selected: v === this.every() }, l))); sel.addEventListener('change', () => this.setEvery(+sel.value));
      body.appendChild(h('div', { class: 'form-h' }, 'Autosave')); body.appendChild(h('label', { class: 'fld' }, h('span', {}, 'Save this world'), sel));
      body.appendChild(h('p', { class: 'hint' }, 'Whatever you choose, the app also saves when you close it or switch to another tab or world. With a longer interval, a crash copy of your unsaved changes is kept every 15 seconds, so a browser crash loses very little.'));
      body.appendChild(h('div', { class: 'form-h' }, 'This browser\'s storage'));
      await this.checkSpace(); const sp = this.space; let persisted = false; try { persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : false; } catch (e) { /* ignore */ }
      body.appendChild(h('p', {}, (persisted ? '✓ Protected: the browser will not clear your worlds to free up space.' : '⚠ Not protected yet: the browser could clear your worlds if the disk gets very full. Linking a file (Save › Save to a file) or downloading backups keeps a copy outside the browser.') + (sp && sp.quota ? ` Using ${kb(sp.usage)} of ${kb(sp.quota)}.` : '')));
      if (!persisted) body.appendChild(h('button', { class: 'btn', onclick: async () => { const ok = await S.persist(); MA.dom.toast(ok ? 'Storage is now protected.' : 'The browser did not allow it. Bookmarking the app or installing it usually helps.'); } }, 'Ask the browser to protect it'));
      body.appendChild(h('div', { class: 'form-h' }, 'Crash copies'));
      let js = []; try { js = await J.all(); } catch (e) { /* ignore */ }
      if (!js.length) body.appendChild(h('p', { class: 'hint' }, 'None. Everything you changed has been saved.'));
      for (const j of js) body.appendChild(h('div', { class: 'snap-row' }, h('div', { class: 'snap-when' }, h('b', {}, j.name || 'A world'), h('small', {}, U.fmtTime(j.t) + ' · ' + kb(j.size))), h('div', { class: 'snap-why' }, j.why || ''),
        h('div', { class: 'snap-btns' }, h('button', { class: 'btn primary', onclick: async () => { close(); await this.restoreJournal(j.world); } }, 'Restore'), h('button', { class: 'btn', title: 'Keep it as a snapshot and remove the crash copy', onclick: async () => { await this.journalToSnapshot(j.world); close(); this.centre(); } }, 'Keep as snapshot'))));
      body.appendChild(h('div', { class: 'form-h' }, 'Going back and getting worlds back'));
      const snaps = await S.listSnapshots(a.world.id).catch(() => []);
      body.appendChild(h('p', {}, `"${a.world.name}" has ${snaps.length} snapshot${snaps.length === 1 ? '' : 's'}` + (snaps[0] ? ', the newest from ' + ago(snaps[0].t) : '') + '. Recent ones are kept every 2 minutes for the last 20 minutes, and older ones every hour. Smaller steps, for 30 days, are under Save › Go back in time.'));
      body.appendChild(MA.ui.buttons([
        { label: 'Snapshots of this world…', icon: 'backward-time', action: () => { close(); MA.Safety.snapshotsDialog(); } },
        { label: 'Recover a deleted world…', icon: 'open-folder', action: () => { close(); MA.Safety.deletedDialog(); } },
        { label: 'Download backups of every world', icon: 'backup', action: () => this.backupAll() },
      ]));
      MA.dom.modal({ title: 'Recovery centre', body, wide: true, onOpen: (box, c) => { close = () => c(null); } });
    },
    async backupAll() {
      const a = MA.app; const list = await S.list(); let n = 0;
      for (const m of list) { try { const w = a.world && a.world.id === m.id ? a.world : await S.load(m.id); S.exportProject(w); n++; await new Promise((r) => setTimeout(r, 350)); } catch (e) { console.warn('backup of', m.name, 'failed', e); } }
      MA.dom.toast('Downloaded ' + n + ' backup file' + (n === 1 ? '' : 's') + ' (.dndmap). Keep them somewhere safe, such as a cloud folder.', '', 6000);
    },
    // a save that ignores the other-tab pause (used when handing the world over)
    async saveRaw() { const p = this.paused; this.paused = false; try { await MA.app.saveNow(); } finally { this.paused = p; } },

    // ---------------------------------------------------------------- wiring
    early() { // before the app opens its first world, so a damaged world is caught at startup too
      const a = MA.app; if (!a || this.wrapped) return; this.wrapped = true;
      const open0 = a.openWorld.bind(a); a.openWorld = async (id) => { try { return await open0(id); } catch (e) { if (this.booted) this.damaged(id, e); else this.failedOpen = this.failedOpen || { id, err: e }; throw e; } };
    },
    init() {
      const a = MA.app; if (!a || this.ready) return; this.ready = true; this.early(); S.SNAP_KEEP = Math.max(S.SNAP_KEEP, 40);
      this.quick = a.autosave; a.autosave = () => this.schedule();
      const save0 = a.saveNow.bind(a);
      a.saveNow = async () => {
        if (!a.world) return; if (this.paused) { this.status(); return; }
        this.clear(); const w = a.world; let err = null; const o = S.save; S.save = async (...args) => { try { return await o(...args); } catch (e) { err = e; throw e; } };
        try { await save0(); } finally { S.save = o; }
        if (err) this.failed(err); else if (w === a.world) this.saved(w);
      };
      const set0 = a.setWorld.bind(a); a.setWorld = (w) => { const r = set0(w); this.lastSave = Date.now(); this.fails = 0; if (this.paused) this.pause(false); setTimeout(() => this.claim(), 0); return r; };
      // save whenever the app is hidden or closed
      const flush = () => { if (a.dirty && a.world && !this.paused) { a.saveNow(); if (this.every() !== 0) this.journal('Unsaved changes when the app was closed'); } };
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
      window.addEventListener('pagehide', () => { flush(); try { if (!a.dirty) localStorage.setItem('ma:open', '0'); } catch (e) { /* ignore */ } });
      // the status bar countdown
      setInterval(() => { if (a.dirty && (this.due || this.every() === -1 || this.paused || this.fails)) this.status(); }, 1000);
      try { this.chan = new BroadcastChannel('dnd-map-builder'); this.chan.onmessage = (e) => this.onMsg(e.data); } catch (e) { /* older browser */ }
      this.claim();
      const st = document.createElement('style'); st.textContent = '#save-status.warn{color:#e0a040;font-style:normal;font-weight:bold}.rec-centre .form-h{margin-top:14px}.rec-centre select{min-width:280px}.tab-banner{border-color:#c9a227}';
      document.head.appendChild(st);
      this.booted = true; setTimeout(() => this.startup(), 400); this.checkSpace();
    },
  };

  // hook into Safety: init after the app has opened its world, extra items in the Save menu, and the preference
  const Sf = MA.Safety; if (Sf) {
    const init0 = Sf.init.bind(Sf); Sf.init = async function () { const r = await init0(); R.init(); return r; };
    const menu0 = Sf.toggleMenu.bind(Sf); Sf.toggleMenu = function () {
      const r = menu0(); const m = $('#save-menu'); if (!m || m.classList.contains('hidden')) return r;
      const item = (icon, label, sub, fn, at) => { const b = h('button', { class: 'mi', html: MA.icon.svg(icon) + `<span><b>${U.esc(label)}</b>${sub ? `<small>${U.esc(sub)}</small>` : ''}</span>` }); b.onclick = () => { m.classList.add('hidden'); fn(); }; if (at) m.insertBefore(b, at); else m.appendChild(b); return b; };
      const first = m.querySelector('.mi'); if (first) { const sm = first.querySelector('small'); if (sm) sm.textContent = 'Ctrl+S · autosave: ' + R.label().toLowerCase(); }
      item('checked-shield', 'Recovery centre…', 'Autosave timing, crash copies, storage and backups', () => R.centre());
      return r;
    };
  }
  // App preferences (Settings tab)
  function prefs() {
    const Pal = MA.Palette; if (!Pal || !Pal.prefsSection || Pal._rec) return; Pal._rec = true; const base = Pal.prefsSection;
    Pal.prefsSection = function () { const box = base.call(this); try { const sel = h('select', {}, ...OPTIONS.map(([v, l]) => h('option', { value: String(v), selected: v === R.every() }, l))); sel.addEventListener('change', () => R.setEvery(+sel.value)); const lab = h('label', { class: 'fld' }, h('span', {}, 'Autosave'), sel); const hint = box.querySelector('.hint'); if (hint && hint.nextSibling) box.insertBefore(lab, hint.nextSibling); else box.appendChild(lab); } catch (e) { console.error(e); } return box; };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { R.early(); prefs(); }); else { R.early(); prefs(); }
})(window.MA);
