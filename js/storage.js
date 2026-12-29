/* D&D Map Builder - saving, loading, autosave storage, PNG/PDF export */
'use strict';
(function (MA) {
  const U = MA.util;
  const S = MA.storage = {};

  const toB64 = (u8) => { let s = ''; const CH = 0x8000; for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH)); return btoa(s); };
  const fromB64 = (b) => { const s = atob(b); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };

  // Project files use the app's own .dndmap extension (JSON inside). The header names the app and the
  // version that wrote it. Files and browser saves from before 1.1 ("mythic-atlas" / .atlas.json) still load.
  S.EXT = '.dndmap'; S.FORMAT = 'dnd-map-builder';
  S.serialize = (w) => JSON.stringify({ format: S.FORMAT, app: 'D&D Map Builder', appVersion: window.MA_VERSION || 'dev', version: 2, savedAt: new Date().toISOString(), world: Object.assign({}, w, { terrain: toB64(w.terrain), elev: toB64(new Uint8Array(w.elev.buffer, w.elev.byteOffset, w.elev.length)) }) });
  S.deserialize = (txt) => {
    let o; try { o = typeof txt === 'string' ? JSON.parse(txt) : txt; } catch (e) { throw new Error('This file is not a D&D Map Builder project (it could not be read).'); }
    if (!o || (o.format !== S.FORMAT && o.format !== 'mythic-atlas') || !o.world) throw new Error('This file is not a D&D Map Builder project.');
    const w = o.world; const t = fromB64(w.terrain), e = fromB64(w.elev); if (t.length !== w.W * w.H || e.length !== w.W * w.H) throw new Error('Project file is damaged (map size mismatch).');
    w.terrain = t; w.elev = new Int8Array(e.buffer); w.settings = Object.assign(MA.World.defaultSettings(), w.settings || {}); w.settings.layers = Object.assign(MA.World.defaultSettings().layers, w.settings.layers || {}); w.settings.grid = Object.assign(MA.World.defaultSettings().grid, w.settings.grid || {});
    w.settlements = w.settlements || []; w.lines = w.lines || []; w.labels = w.labels || []; w.markers = w.markers || []; w.towns = w.towns || {};
    // prune towns no settlement links to
    const used = new Set(w.settlements.map((s) => s.townId).filter(Boolean)); for (const k of Object.keys(w.towns)) if (!used.has(k)) delete w.towns[k];
    return w;
  };

  // ---------- IndexedDB with localStorage fallback ----------
  let dbp = null;
  const openDB = () => { if (dbp) return dbp; dbp = new Promise((res, rej) => { if (!window.indexedDB) return rej(new Error('no idb')); const rq = indexedDB.open('mythic-atlas', 1); rq.onupgradeneeded = () => { const db = rq.result; if (!db.objectStoreNames.contains('worlds')) db.createObjectStore('worlds', { keyPath: 'id' }); if (!db.objectStoreNames.contains('index')) db.createObjectStore('index', { keyPath: 'id' }); }; rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); }); return dbp; };
  const tx = async (store, mode, fn) => { const db = await openDB(); return new Promise((res, rej) => { const t = db.transaction(store, mode); const st = t.objectStore(store); const r = fn(st); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); };
  const LS = { get: (k) => localStorage.getItem('ma:' + k), set: (k, v) => localStorage.setItem('ma:' + k, v), del: (k) => localStorage.removeItem('ma:' + k) };
  S.mode = 'idb';
  S.init = async () => { try { await openDB(); S.mode = 'idb'; } catch (e) { console.warn('IndexedDB unavailable, using localStorage', e); S.mode = 'ls'; } };
  S.list = async () => {
    if (S.mode === 'ls') { return JSON.parse(LS.get('index') || '[]'); }
    const db = await openDB(); return new Promise((res, rej) => { const out = []; const t = db.transaction('index', 'readonly'); const rq = t.objectStore('index').openCursor(); rq.onsuccess = () => { const c = rq.result; if (c) { out.push(c.value); c.continue(); } else res(out.sort((a, b) => b.updated - a.updated)); }; rq.onerror = () => rej(rq.error); });
  };
  S.save = async (w, thumb) => {
    w.updated = Date.now(); const data = S.serialize(w); const meta = { id: w.id, name: w.name, W: w.W, H: w.H, updated: w.updated, created: w.created, thumb: thumb || '', settlements: w.settlements.length, towns: Object.keys(w.towns).length, mpc: w.settings.milesPerCell, preset: w.preset || '' };
    if (S.mode === 'ls') { LS.set('w:' + w.id, data); const idx = JSON.parse(LS.get('index') || '[]').filter((m) => m.id !== w.id); idx.unshift(meta); LS.set('index', JSON.stringify(idx)); return; }
    await tx('worlds', 'readwrite', (st) => st.put({ id: w.id, data })); await tx('index', 'readwrite', (st) => st.put(meta));
  };
  S.load = async (id) => { let data; if (S.mode === 'ls') data = LS.get('w:' + id); else { const db = await openDB(); data = await new Promise((res, rej) => { const rq = db.transaction('worlds', 'readonly').objectStore('worlds').get(id); rq.onsuccess = () => res(rq.result && rq.result.data); rq.onerror = () => rej(rq.error); }); } if (!data) throw new Error('World not found in local storage.'); return S.deserialize(data); };
  S.remove = async (id) => { if (S.mode === 'ls') { LS.del('w:' + id); LS.set('index', JSON.stringify(JSON.parse(LS.get('index') || '[]').filter((m) => m.id !== id))); return; } await tx('worlds', 'readwrite', (st) => st.delete(id)); await tx('index', 'readwrite', (st) => st.delete(id)); };
  S.setLast = (id) => { try { localStorage.setItem('ma:last', id); } catch (e) { /* ignore */ } };
  S.getLast = () => { try { return localStorage.getItem('ma:last'); } catch (e) { return null; } };

  // ---------- files ----------
  S.download = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); };
  S.safeName = (s) => (s || 'map').replace(/[^a-z0-9\-_ ]/gi, '').trim().replace(/\s+/g, '_') || 'map';
  S.pickFile = (accept) => new Promise((res) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = () => res(i.files[0] || null); i.click(); });
  S.exportProject = (w) => { S.download(new Blob([S.serialize(w)], { type: 'application/octet-stream' }), S.safeName(w.name) + S.EXT); S.markBackup(w.id); };
  S.ACCEPT = '.dndmap,.json,.atlas,.atlas.json,application/json';

  // ---------- safer saving: snapshots, linked files, backup reminders ----------
  // Kept in a separate database so the main one never needs an upgrade.
  let sdb = null;
  const openSnapDB = () => { if (sdb) return sdb; sdb = new Promise((res, rej) => { if (!window.indexedDB) return rej(new Error('no idb')); const rq = indexedDB.open('dnd-map-builder-safety', 1); rq.onupgradeneeded = () => { const db = rq.result; const st = db.createObjectStore('snapshots', { keyPath: 'key' }); st.createIndex('world', 'world'); db.createObjectStore('handles', { keyPath: 'world' }); }; rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); }); return sdb; };
  const stx = async (store, mode, fn) => { const db = await openSnapDB(); return new Promise((res, rej) => { const t = db.transaction(store, mode); const r = fn(t.objectStore(store)); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); };
  S.SNAP_KEEP = 30; S.SNAP_EVERY = 60 * 60 * 1000; // js/timeline.js keeps the steps in between
  // What each snapshot is called and how big it is lives in a small database of its own. A snapshot is a full copy of the world, so reading
  // them all just to list them took a slow laptop half a minute, and that happened after every automatic one too (user, 2026-12-29).
  // The snapshots stay the truth: one that is not in the list yet (made by an older version) is read once, on its own, and written down.
  let ldb = null; const openList = () => ldb || (ldb = new Promise((ok, no) => { const r = indexedDB.open('dnd-map-builder-safety-list', 1); r.onupgradeneeded = () => { r.result.createObjectStore('list', { keyPath: 'key' }); }; r.onsuccess = () => ok(r.result); r.onerror = () => { ldb = null; no(r.error); }; }));
  const lists = async (mode, f) => { const db = await openList(); return new Promise((ok, no) => { const t = db.transaction('list', mode), r = f(t.objectStore('list')); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error); }); };
  const lineOf = (v) => ({ key: v.key, world: v.world, name: v.name, t: v.t, reason: v.reason, manual: v.manual, size: v.data.length });
  const listed = async (worldId) => {
    let keys; try { keys = await stx('snapshots', 'readonly', (st) => (worldId ? st.index('world').getAllKeys(IDBKeyRange.only(worldId)) : st.getAllKeys())); } catch (e) { return []; }
    let have = new Map(); try { have = new Map((await lists('readonly', (st) => st.getAll())).map((m) => [m.key, m])); } catch (e) { console.warn(e); }
    const out = []; for (const k of keys) { let m = have.get(k); if (!m) { try { const v = await stx('snapshots', 'readonly', (st) => st.get(k)); if (!v) continue; m = lineOf(v); } catch (e) { console.warn('a snapshot could not be read', k, e); continue; } lists('readwrite', (st) => st.put(m)).catch(() => {}); } out.push(m); }
    if (!worldId && have.size > keys.length) { const now = new Set(keys), gone = [...have.keys()].filter((k) => !now.has(k)); if (gone.length) lists('readwrite', (st) => { for (const k of gone) st.delete(k); }).catch(() => {}); }
    return out.sort((a, b) => b.t - a.t);
  };
  S.listSnapshots = (worldId) => listed(worldId);
  // The two-minute ones (js/recovery.js) come and go on their own. They used to count as the regular one as well, so that one was never made.
  const before = (x) => /^Before (restoring the snapshot|.* was replaced$)/.test(x.reason || '');
  const recent = (why) => /^Recent/.test(why || '');
  // At least SNAP_KEEP automatic ones, and up to 200 of the last 30 days as long as they fit in about 250 MB (each is the whole world). When there are
  // too many, the one with the closest neighbours in time goes, never the oldest or the newest six. So the ones from last week or last month
  // stay, however much is done today. js/timeline.js keeps far more moments in far less room
  const MONTH = 30 * 86400000, ROOM = 250e6; let room = ROOM; if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then((q) => { if (q.quota) room = Math.min(ROOM, q.quota / 8); }).catch(() => {});
  const tooMany = (auto) => { const L = auto.filter((x) => !recent(x.reason)), out = [], size = auto.reduce((n, x) => Math.max(n, x.size || 0), 1), most = Math.max(S.SNAP_KEEP, Math.min(200, Math.floor(room / size))); while (L.length > S.SNAP_KEEP && Date.now() - L[L.length - 1].t > MONTH) out.push(L.pop()); while (auto.length - out.length > most && L.length > 7) { let at = 6; for (let i = 6; i < L.length - 1; i++) if (L[i - 1].t - L[i + 1].t < L[at - 1].t - L[at + 1].t) at = i; out.push(...L.splice(at, 1)); } return out; };
  S.snapshot = async (w, reason, manual) => {
    try { const data = S.serialize(w); const t = Date.now(), v = { key: w.id + ':' + t, world: w.id, name: w.name, t, reason: reason || 'Automatic', manual: !!manual, data }; await stx('snapshots', 'readwrite', (st) => st.put(v)); await lists('readwrite', (st) => st.put(lineOf(v))).catch(() => {});
      if (!recent(reason)) S._lastSnap[w.id] = t;
      const all = await S.listSnapshots(w.id); const auto = all.filter((x) => !x.manual); const drop = tooMany(auto).concat(all.filter((x) => x.manual && before(x)).slice(15), all.filter((x) => x.manual && !before(x)).slice(100)); // the ones made before a restore must not push out the ones somebody saved by hand
      if (drop.length) await stx('snapshots', 'readwrite', (st) => { for (const d of drop) st.delete(d.key); });
      return true; } catch (e) { console.warn('snapshot failed', e); return false; } };
  S._lastSnap = {};
  S.allSnapshots = () => listed();
  // called after every save: keeps a dated copy at most every hour of editing
  S.maybeSnapshot = async (w) => { const last = S._lastSnap[w.id] || 0; if (Date.now() - last < S.SNAP_EVERY) return; if (!last) { const l = await S.listSnapshots(w.id); const n = l.find((x) => !recent(x.reason)); if (n && Date.now() - n.t < S.SNAP_EVERY) { S._lastSnap[w.id] = n.t; return; } } await S.snapshot(w, 'Automatic'); };
  S.loadSnapshot = async (key) => { const db = await openSnapDB(); const v = await new Promise((res, rej) => { const rq = db.transaction('snapshots', 'readonly').objectStore('snapshots').get(key); rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); }); if (!v) throw new Error('Snapshot not found.'); let o; try { o = JSON.parse(v.data); } catch (e) { o = null; } const w = S.deserialize(o || v.data); S.madeBy = (o && o.appVersion) || ''; return w; };
  S.deleteSnapshot = (key) => stx('snapshots', 'readwrite', (st) => st.delete(key));
  S.deleteSnapshots = async (worldId) => { const l = await S.listSnapshots(worldId); if (l.length) await stx('snapshots', 'readwrite', (st) => { for (const d of l) st.delete(d.key); }); };
  // ask the browser not to clear our storage when space runs low
  S.persist = async () => { try { if (navigator.storage && navigator.storage.persist) { if (await navigator.storage.persisted()) return true; return await navigator.storage.persist(); } } catch (e) { /* ignore */ } return false; };

  // linked file on disk (Chrome / Edge File System Access API): every save also writes the .dndmap file
  S.canLinkFile = () => typeof window.showSaveFilePicker === 'function';
  S.getLink = async (worldId) => { try { const db = await openSnapDB(); return await new Promise((res) => { const rq = db.transaction('handles', 'readonly').objectStore('handles').get(worldId); rq.onsuccess = () => res(rq.result || null); rq.onerror = () => res(null); }); } catch (e) { return null; } };
  S.setLink = (worldId, handle) => stx('handles', 'readwrite', (st) => (handle ? st.put({ world: worldId, handle, name: handle.name }) : st.delete(worldId)));
  S.linkFile = async (w) => { const handle = await window.showSaveFilePicker({ suggestedName: S.safeName(w.name) + S.EXT, types: [{ description: 'D&D Map Builder project', accept: { 'application/octet-stream': [S.EXT] } }] }); await S.setLink(w.id, handle); await S.writeLinked(w, handle); return handle; };
  S.linkPermission = async (handle, ask) => { try { const o = { mode: 'readwrite' }; if ((await handle.queryPermission(o)) === 'granted') return true; if (ask) return (await handle.requestPermission(o)) === 'granted'; } catch (e) { /* ignore */ } return false; };
  S.writeLinked = async (w, handle) => { const f = await handle.createWritable(); await f.write(new Blob([S.serialize(w)], { type: 'application/octet-stream' })); await f.close(); S.markBackup(w.id); };
  // backup reminder bookkeeping (per world, in localStorage)
  S.markBackup = (id) => { try { localStorage.setItem('ma:backup:' + id, String(Date.now())); } catch (e) { /* ignore */ } };
  S.lastBackup = (id) => { try { return +localStorage.getItem('ma:backup:' + id) || 0; } catch (e) { return 0; } };

  S.canvasToPNG = (cv, name) => new Promise((res) => cv.toBlob((b) => { S.download(b, name); res(); }, 'image/png'));
  // Minimal single-page PDF with an embedded JPEG
  S.canvasToPDF = async (cv, name, title) => {
    const flat = document.createElement('canvas'); flat.width = cv.width; flat.height = cv.height; const fx = flat.getContext('2d'); fx.fillStyle = '#ffffff'; fx.fillRect(0, 0, flat.width, flat.height); fx.drawImage(cv, 0, 0);
    const blob = await new Promise((r) => flat.toBlob(r, 'image/jpeg', 0.92)); const jpg = new Uint8Array(await blob.arrayBuffer());
    const iw = flat.width, ih = flat.height; const maxPt = 1190; const sc = Math.min(maxPt / iw, maxPt / ih, 1); const pw = Math.round(iw * sc * 100) / 100, ph = Math.round(ih * sc * 100) / 100;
    const enc = new TextEncoder(); const parts = []; let len = 0; const offs = [];
    const push = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
    const esc = (s) => String(s).replace(/[\\()]/g, '\\$&').replace(/[^\x20-\x7e]/g, '?');
    push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    const obj = (n, body) => { offs[n] = len; push(`${n} 0 obj\n`); if (typeof body === 'function') body(); else push(body); push('\nendobj\n'); };
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
    obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
    obj(4, () => { push(`<< /Type /XObject /Subtype /Image /Width ${iw} /Height ${ih} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`); push(jpg); push('\nendstream'); });
    const content = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`; obj(5, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    obj(6, `<< /Title (${esc(title || name)}) /Creator (D&D Map Builder) >>`);
    const xref = len; let x = 'xref\n0 7\n0000000000 65535 f \n'; for (let i = 1; i <= 6; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n'; push(x); push(`trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    const out = new Uint8Array(len); let p = 0; for (const b of parts) { out.set(b, p); p += b.length; }
    S.download(new Blob([out], { type: 'application/pdf' }), name);
  };
})(window.MA);
