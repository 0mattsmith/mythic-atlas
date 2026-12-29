/* D&D Map Builder - safer saving: the Save menu, snapshots, a linked file on disk, backup reminders,
   and recovering deleted worlds. Storage primitives live in storage.js. */
'use strict';
(function (MA) {
  const U = MA.util, { h, $ } = MA.dom; const S = MA.storage;

  const ago = (t) => { const d = (Date.now() - t) / 1000; if (d < 60) return 'just now'; if (d < 3600) return Math.round(d / 60) + ' min ago'; if (d < 86400) return Math.round(d / 3600) + ' h ago'; return Math.round(d / 86400) + ' days ago'; };
  const kb = (n) => (n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1000)) + ' KB');

  const Safety = MA.Safety = {
    linkedName: '', link: null, linkOk: false, sessionStart: Date.now(), reminded: {},
    async init() {
      S.persist();
      const app = MA.app; const orig = app.setWorld.bind(app);
      app.setWorld = (w) => { const r = orig(w); this.refreshLink(); return r; };
      if (!$('#link-status')) { const st = h('span', { id: 'link-status', class: 'hidden' }); $('#status').insertBefore(st, $('#save-status')); st.addEventListener('click', () => this.reconnect()); }
      await this.refreshLink();
      // a first snapshot of the world as it was when the app opened
      if (app.world) S.maybeSnapshot(app.world);
    },
    async refreshLink() {
      const w = MA.app.world; this.link = null; this.linkOk = false; this.linkedName = '';
      if (w && S.canLinkFile()) { const l = await S.getLink(w.id); if (l && l.handle) { this.link = l.handle; this.linkOk = await S.linkPermission(l.handle, false); this.linkedName = this.linkOk ? l.handle.name : ''; } }
      this.showLink();
    },
    showLink() {
      const el = $('#link-status'); if (!el) return;
      if (!this.link) { el.classList.add('hidden'); return; }
      el.classList.remove('hidden'); el.classList.toggle('warn', !this.linkOk);
      el.innerHTML = MA.icon.svg(this.linkOk ? 'save-arrow' : 'padlock') + ' ' + U.esc(this.linkOk ? 'Also saving to ' + this.link.name : 'Click to reconnect ' + this.link.name);
      el.title = this.linkOk ? 'Every save also writes this file on your computer.' : 'The browser needs your permission again to keep writing this file. Click to allow it.';
    },
    async reconnect() { if (!this.link || this.linkOk) return; this.linkOk = await S.linkPermission(this.link, true); this.linkedName = this.linkOk ? this.link.name : ''; this.showLink(); if (this.linkOk) { await MA.app.saveNow(); MA.dom.toast('Reconnected. Saves are written to ' + this.link.name + ' again.'); } },
    async afterSave(w) {
      S.maybeSnapshot(w);
      if (this.link && this.linkOk) { try { await S.writeLinked(w, this.link); } catch (e) { console.warn(e); this.linkOk = false; this.showLink(); MA.dom.toast('Could not write ' + this.link.name + '. Click the file name in the status bar to reconnect it.', 'error', 6000); } }
      else this.maybeRemind(w);
    },
    // a gentle, once-per-session reminder when a world has never been backed up (or not for a week)
    maybeRemind(w) {
      if (this.reminded[w.id] || Date.now() - this.sessionStart < 12 * 60 * 1000) return; if (Date.now() - S.lastBackup(w.id) < 7 * 86400 * 1000) return;
      this.reminded[w.id] = true; if ($('.backup-banner')) return;
      const bar = h('div', { class: 'backup-banner' }, h('span', { html: MA.icon.svg('backup') }), h('div', { class: 'bb-text' }, h('b', {}, 'Keep a copy of "' + w.name + '" safe'), h('div', {}, 'Your work is saved inside this browser. Clearing browser data would erase it, so keep a copy on your computer too.')),
        S.canLinkFile() ? h('button', { class: 'btn primary', onclick: () => { bar.remove(); this.linkFile(); } }, 'Save to a file') : null,
        h('button', { class: 'btn', onclick: () => { bar.remove(); MA.app.exportAs('project'); } }, 'Download backup'),
        h('button', { class: 'btn', onclick: () => bar.remove() }, 'Later'));
      $('#stage').appendChild(bar);
    },
    async linkFile() {
      const w = MA.app.world; if (!S.canLinkFile()) { MA.dom.modal({ title: 'Save to a file', body: '<p>This browser cannot keep a file updated automatically. Chrome and Edge can.</p><p>You can still download a backup any time from <b>Save → Download a backup</b>.</p>' }); return; }
      try { await MA.app.saveNow(); const hd = await S.linkFile(w); this.link = hd; this.linkOk = true; this.linkedName = hd.name; this.showLink(); MA.dom.toast('Linked. Every save now also writes ' + hd.name + '.'); }
      catch (e) { if (e && e.name === 'AbortError') return; console.error(e); MA.dom.toast('Could not save the file: ' + e.message, 'error', 5000); }
    },
    async unlinkFile() { const w = MA.app.world; await S.setLink(w.id, null); this.link = null; this.linkOk = false; this.linkedName = ''; this.showLink(); MA.dom.toast('Stopped writing to the file. It stays on your computer.'); },
    toggleMenu() {
      const m = $('#save-menu'); const open = m.classList.contains('hidden'); $('#export-menu').classList.add('hidden'); const nm = $('#new-menu'); if (nm) nm.classList.add('hidden'); if (!open) { m.classList.add('hidden'); return; }
      m.innerHTML = ''; const app = MA.app; const item = (icon, label, sub, fn) => { const b = h('button', { class: 'mi', html: MA.icon.svg(icon) + `<span><b>${U.esc(label)}</b>${sub ? `<small>${U.esc(sub)}</small>` : ''}</span>` }); b.onclick = () => { m.classList.add('hidden'); fn(); }; m.appendChild(b); };
      item('save', 'Save now', 'Ctrl+S · also saves automatically', () => app.saveNow().then(() => MA.dom.toast(this.linkedName ? 'Saved (and written to ' + this.linkedName + ').' : 'Saved to this browser.')));
      if (this.link) item('save-arrow', this.linkOk ? 'Linked to ' + this.link.name : 'Reconnect ' + this.link.name, this.linkOk ? 'Click to stop writing to this file' : 'The browser needs your permission again', () => (this.linkOk ? this.unlinkFile() : this.reconnect()));
      else item('save-arrow', 'Save to a file on this computer…', S.canLinkFile() ? 'Pick a .dndmap file; every save keeps it up to date' : 'Needs Chrome or Edge', () => this.linkFile());
      item('backup', 'Download a backup (.dndmap)', S.lastBackup(app.world.id) ? 'Last backup ' + ago(S.lastBackup(app.world.id)) : 'Never backed up', () => app.exportAs('project'));
      item('backward-time', 'Snapshots & restore…', 'Go back to an earlier version of this world', () => this.snapshotsDialog());
      item('open-folder', 'Recover a deleted world…', 'Worlds you deleted are kept as snapshots', () => this.deletedDialog());
      m.classList.remove('hidden');
    },
    async snapshotsDialog() {
      const app = MA.app; const w = app.world; await app.saveNow(); const body = h('div', { class: 'snaps' }); let close = () => {};
      const go = async (e, sn, copy) => { if (body.classList.contains('busy')) return; body.classList.add('busy'); for (const b of body.querySelectorAll('button')) b.disabled = true; e.currentTarget.textContent = 'Working…'; await new Promise((r) => setTimeout(r, 40)); await this.restore(sn, copy); close(); }; // one at a time: clicking again used to start another
      const render = async () => {
        body.innerHTML = ''; const list = await S.listSnapshots(w.id);
        body.appendChild(h('p', { class: 'hint' }, 'A snapshot is a full copy of this world. One is kept automatically every hour while you work, and before big changes such as restoring or replacing. When there are many, the ones closest together go first, so older ones stay for at least 30 days if there is room. Smaller steps are under Save → Go back in time. Snapshots live in this browser; for a copy on your computer use Save → Download a backup.'));
        if (!list.length) body.appendChild(h('p', {}, 'No snapshots yet.'));
        for (const sn of list) body.appendChild(h('div', { class: 'snap-row' + (sn.manual ? ' manual' : '') },
          h('div', { class: 'snap-when' }, h('b', {}, U.fmtTime(sn.t)), h('small', {}, ago(sn.t) + ' · ' + kb(sn.size))),
          h('div', { class: 'snap-why' }, sn.reason || 'Automatic'),
          h('div', { class: 'snap-btns' },
            h('button', { class: 'btn primary', title: 'Replace the current world with this snapshot (the current state is kept as a snapshot first)', onclick: (e) => go(e, sn, false) }, 'Restore'),
            MA.Timeline && MA.Timeline.bring ? h('button', { class: 'btn', title: 'Put back only one settlement from this snapshot, also one that is gone from the map', onclick: () => { if (body.classList.contains('busy')) return; close(); MA.Timeline.open(null, { t: sn.t, sn }); } }, 'Settlements…') : null,
            h('button', { class: 'btn', title: 'Open this snapshot as a separate world', onclick: (e) => go(e, sn, true) }, 'Open as copy'),
            h('button', { class: 'btn danger', title: 'Delete this snapshot', onclick: async () => { await S.deleteSnapshot(sn.key); render(); } }, '✕'))));
      };
      await render();
      MA.dom.modal({ title: 'Snapshots of "' + w.name + '"', body, wide: true, onOpen: (box, c) => { close = () => c(null); }, buttons: [{ label: 'Take a snapshot now', value: async () => { const n = await MA.dom.prompt('Take a snapshot', 'Name (optional)', 'Before the dragon attack'); if (n === null) return; await S.snapshot(w, n || 'Saved by hand', true); MA.dom.toast('Snapshot taken.'); this.snapshotsDialog(); } }, { label: 'Close', value: null, primary: true }] });
    },
    async restore(sn, asCopy) {
      const app = MA.app; try {
        const w = await S.loadSnapshot(sn.key);
        if (asCopy) { w.id = U.uid('world'); w.name = (sn.name || w.name) + ' (' + new Date(sn.t).toLocaleDateString() + ')'; w.created = Date.now(); }
        else if (app.world && app.world.id === w.id) { const own = S.madeBy === (window.MA_VERSION || 'dev'); await app.saveNow(); await S.snapshot(app.world, 'Before restoring the snapshot from ' + U.fmtTime(sn.t), true);
          // the same world: only what is different is written, which is far less work. A copy made by another version is opened in full, so that it is brought up to date
          if (own && MA.Timeline && MA.Timeline.toWorld) { await MA.Timeline.toWorld(w); await app.saveNow(); MA.dom.toast('Restored the snapshot from ' + U.fmtTime(sn.t) + '. Ctrl+Z takes that back.'); return; } }
        if (app.mode !== 'world') { app.mode = 'world'; }
        app.setWorld(w); await app.saveNow(); MA.dom.toast(asCopy ? 'Opened the snapshot as "' + w.name + '".' : 'Restored the snapshot from ' + U.fmtTime(sn.t) + '.');
      } catch (e) { console.error(e); MA.dom.modal({ title: 'Could not restore', body: `<p>${U.esc(e.message)}</p>` }); }
    },
    async deletedDialog() {
      const live = new Set((await S.list()).map((m) => m.id)); const all = (await S.allSnapshots()).filter((s) => !live.has(s.world)); const byWorld = new Map(); for (const s of all) if (!byWorld.has(s.world)) byWorld.set(s.world, s);
      const body = h('div', { class: 'snaps' }); let close = () => {};
      if (!byWorld.size) body.appendChild(h('p', {}, 'There are no deleted worlds to recover.'));
      else body.appendChild(h('p', { class: 'hint' }, 'These worlds were deleted from this browser, but their latest snapshot is still here.'));
      for (const sn of byWorld.values()) body.appendChild(h('div', { class: 'snap-row' }, h('div', { class: 'snap-when' }, h('b', {}, sn.name || 'Unnamed world'), h('small', {}, 'Snapshot from ' + U.fmtTime(sn.t) + ' · ' + kb(sn.size))), h('div', { class: 'snap-why' }, sn.reason || ''),
        h('div', { class: 'snap-btns' }, h('button', { class: 'btn primary', onclick: async () => { const w = await S.loadSnapshot(sn.key); MA.app.setWorld(w); await MA.app.saveNow(); close(); MA.dom.toast('Recovered "' + w.name + '".'); } }, 'Recover'), h('button', { class: 'btn danger', title: 'Delete its snapshots for good', onclick: async () => { if (!(await MA.dom.confirm('Delete for good?', `Delete every snapshot of "${sn.name}"? It cannot be recovered after this.`))) return; await S.deleteSnapshots(sn.world); close(); this.deletedDialog(); } }, 'Delete for good'))));
      MA.dom.modal({ title: 'Recover a deleted world', body, wide: true, onOpen: (box, c) => { close = () => c(null); } });
    },
  };
})(window.MA);
