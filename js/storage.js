/* D&D Map Builder - saving, loading, autosave storage, PNG/PDF export */
'use strict';
(function (MA) {
  const U = MA.util;
  const S = MA.storage = {};

  const toB64 = (u8) => { let s = ''; const CH = 0x8000; for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH)); return btoa(s); };
  const fromB64 = (b) => { const s = atob(b); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };

  S.serialize = (w) => JSON.stringify({ format: 'mythic-atlas', version: 1, world: Object.assign({}, w, { terrain: toB64(w.terrain), elev: toB64(new Uint8Array(w.elev.buffer, w.elev.byteOffset, w.elev.length)) }) });
  S.deserialize = (txt) => {
    const o = typeof txt === 'string' ? JSON.parse(txt) : txt; if (!o || o.format !== 'mythic-atlas' || !o.world) throw new Error('This file is not a D&D Map Builder project.');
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
    w.updated = Date.now(); const data = S.serialize(w); const meta = { id: w.id, name: w.name, W: w.W, H: w.H, updated: w.updated, created: w.created, thumb: thumb || '', settlements: w.settlements.length, towns: Object.keys(w.towns).length };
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
  S.exportProject = (w) => S.download(new Blob([S.serialize(w)], { type: 'application/json' }), S.safeName(w.name) + '.atlas.json');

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
