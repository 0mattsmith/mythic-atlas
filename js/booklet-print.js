/* D&D Map Builder - the World Booklet on paper. The pages are set here rather than by the browser, because only then can
   the contents and the index give page numbers. Text is measured in a hidden column, cut to fill the columns of each page,
   and handed to the browser's print window, which also saves it as a PDF with real text and working links. */
'use strict';
(function (MA) {
  const { h } = MA.dom, B = MA.Booklet, M = MA.Mentions, C = MA.Chronicle;
  // sizes in CSS pixels (96 to the inch)
  const PAPER = {
    a4: { name: 'A4', w: 794, h: 1123, cols: 2, css: '210mm 297mm' }, letter: { name: 'US Letter', w: 816, h: 1056, cols: 2, css: '8.5in 11in' }, a5: { name: 'A5', w: 559, h: 794, cols: 1, css: '148mm 210mm' },
    fold: { name: 'Folded booklet on A4 sheets', w: 559, h: 794, cols: 1, css: '297mm 210mm', sheet: [1123, 794] }, foldus: { name: 'Folded booklet on Letter sheets', w: 528, h: 816, cols: 1, css: '11in 8.5in', sheet: [1056, 816] },
  };
  const PAD = { x: 0.075, top: 46, foot: 44 }, GAP = 22;
  const last = { v: 'dm', paper: 'a4', look: 'parchment', maps: true, cards: '', homes: true, rooms: true, index: true };

  // ---------------------------------------------------------------- blocks: the smallest pieces that are never cut, apart from running text
  const refs = (text, o, dm, town) => M.scan(M.index(), text, town).map((s) => (s.e && s.e.id !== o && (dm || !s.e.hidden) ? h('a', { href: '#bp-' + s.e.id }, s.t) : document.createTextNode(s.t)));
  const facts = (v, dm) => v.map((q) => (q.link && (dm || !q.link.hidden) ? h('a', { href: '#bp-' + q.link.id }, q.text) : document.createTextNode(q.text)));
  const mark = (el, id) => { if (id) { el.id = 'bp-' + id; el.dataset.a = id; } return el; };
  const blocks = (items, dm, town) => { const out = pieces(items, dm, town); return MA.Known ? MA.Known.page(out, dm) : out; };
  const pieces = (items, dm, town) => items.flatMap((i) => {
    if (i.secret && !dm) return [];
    if (i.t === 'head' || i.t === 'name') { const t = i.t === 'head' ? i.text : i.get() || i.fallback || 'Unnamed'; return [mark(h('div', { class: 'bp-h bp-h' + i.level }, h('b', {}, t), i.sub ? h('i', {}, i.sub) : null), i.id)]; }
    if (i.t === 'field') { const v = String(i.get() || '').trim(); if (!v) return []; return v.split(/\n+/).map((q, n) => h('p', { class: 'bp-p' + (i.secret ? ' secret' : '') + (n ? '' : ' first') }, i.bare || n ? null : h('b', {}, i.label + '. '), refs(q, i.o && i.o.id, dm, town))); }
    if (i.t === 'year') { const v = i.show(); return v ? [h('p', { class: 'bp-p first' }, h('b', {}, i.label + ' '), v)] : []; }
    if (i.t === 'facts') return i.rows.map(([k, v]) => h('p', { class: 'bp-p first' }, h('b', {}, k + '. '), facts(v, dm)));
    if (i.t === 'note') return [h('p', { class: 'bp-p first' }, i.text)];
    if (i.t === 'fold') return [mark(h('p', { class: 'bp-p home first' }, h('b', {}, i.title), i.people.length ? ': ' : '', i.people.flatMap((p, n) => [n ? ', ' : '', mark(h('span', {}, p.text), p.link.id), p.sub ? ' (' + p.sub + ')' : ''])), i.id)];
    if (i.t === 'event') { const e = i.e; return [h('p', { class: 'bp-p bp-ev first' + (e.o.secret ? ' secret' : '') }, h('b', {}, (e.year < 0 ? C.label(MA.app.world, e.year) : e.year) + (e.to != null && e.to !== e.year ? '–' + e.to : '')), h('span', {}, refs(e.text, '', dm, ''), e.detail ? [' ', h('i', {}, refs(e.detail, '', dm, ''))] : null))]; }
    if (i.t === 'image') return [h('figure', { class: 'bp-pic', 'data-pic': i.what + '|' + i.id }, h('img', { alt: i.caption }))];
    return [];
  });
  const depth = (b) => { const m = /\bbp-h(\d)/.exec(b.className); return m ? +m[1] : 9; };
  // each chapter starts on a new page: { title, blocks }
  const chapters = (w, opt) => {
    const dm = opt.v === 'dm', o = { maps: opt.maps, cards: opt.cards, homes: opt.homes, rooms: opt.rooms }, pages = B.pages(w, dm, o), out = []; const loose = { Realms: [], Settlements: [] };
    const add = (title, bl) => out.push({ title, blocks: bl }); let rest = null;
    for (const p of pages) {
      const town = B.townOf(p.id); if (p.id === 'timeline' && !C.all(w, dm).length) continue;
      if (p.id.startsWith('realm:')) { if (!loose.Realms.length) { add('Realms', loose.Realms); loose.Realms.push(h('div', { class: 'bp-h bp-h1' }, h('b', {}, 'Realms'))); } loose.Realms.push(...blocks(p.items({ level: 2 }), dm, town)); continue; }
      if (p.group === 'Settlements' && !p.plan) { if (!rest) { rest = [h('div', { class: 'bp-h bp-h1' }, h('b', {}, pages.some((q) => q.plan && q.group === 'Settlements') ? 'Other settlements' : 'Settlements'))]; } rest.push(...blocks(p.items({ level: 3 }), dm, town)); continue; }
      if (rest && p.group !== 'Settlements') { add('', rest); rest = null; } add(p.title, blocks(p.items(), dm, town));
    }
    if (rest) add('', rest); for (const c of out) c.title = c.title || c.blocks[0].textContent; return out;
  };

  // ---------------------------------------------------------------- setting the pages
  class Setter {
    constructor(paper, look, foot) {
      Object.assign(this, { P: paper, look, foot, pages: [] }); const px = Math.round(paper.w * PAD.x); this.inW = paper.w - px * 2; this.px = px; this.inH = paper.h - PAD.top - PAD.foot; this.colW = paper.cols === 1 ? this.inW : (this.inW - GAP) / 2;
      this.tray = h('div', { class: 'bp bp-tray' }); this.probe = h('div', { class: 'bp bp-tray' }); this.probe.style.width = this.colW + 'px'; document.body.append(this.tray, this.probe);
    }
    end() { this.tray.remove(); this.probe.remove(); }
    page(cls) { const p = h('section', { class: 'bp-page ' + this.look + (cls ? ' ' + cls : '') }); p.style.width = this.P.w + 'px'; p.style.height = this.P.h + 'px'; const body = h('div', { class: 'bp-body' }); Object.assign(body.style, { left: this.px + 'px', top: PAD.top + 'px', width: this.inW + 'px', height: this.inH + 'px' }); p.appendChild(body); p.body = body; this.pages.push(p); return p; }
    measure(list, width) { this.tray.style.width = width + 'px'; this.tray.replaceChildren(...list); return list.map((b) => b.getBoundingClientRect().height); }
    // cuts running text so that the first part is at most `room` high. null when too little would fit
    cut(p, room) {
      this.probe.replaceChildren(p); const line = parseFloat(getComputedStyle(p).lineHeight), top = p.getBoundingClientRect().top; const pad = parseFloat(getComputedStyle(p).paddingTop); room = Math.floor((room - pad) / line) * line + pad + 0.5; if (room < line * 2 + pad || p.getBoundingClientRect().height - room < line * 0.9) return null;
      const texts = []; const walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); let n, len = 0; while ((n = walk.nextNode())) { texts.push([n, len]); len += n.length; } const at = (i) => { let t = texts[0]; for (const q of texts) if (q[1] <= i) t = q; else break; return [t[0], Math.min(i - t[1], t[0].length)]; };
      const r = document.createRange(); let lo = 0, hi = len; while (lo < hi) { const mid = (lo + hi + 1) >> 1; r.setStart(p, 0); r.setEnd(...at(mid)); const b = r.getBoundingClientRect().bottom - top; if (b <= room) lo = mid; else hi = mid - 1; }
      const all = p.textContent; while (lo > 0 && !/\s/.test(all[lo - 1])) lo--; if (lo < 20 || lo >= len) return null; r.setStart(...at(lo)); r.setEnd(p, p.childNodes.length); const rest = p.cloneNode(false); rest.removeAttribute('id'); delete rest.dataset.a; rest.classList.remove('first'); rest.appendChild(r.extractContents()); return rest;
    }
    // sets one chapter, starting on a new page
    async flow(list, tick, cols) {
      const colW = this.colW, N = cols || this.P.cols; this.colW = (this.inW - GAP * (N - 1)) / N; this.probe.style.width = this.colW + 'px'; try { return await this.fill(list, tick, N); } finally { this.colW = colW; this.probe.style.width = colW + 'px'; }
    }
    async fill(list, tick, N) {
      let y0 = 0, page = this.page(), top = null; const start = this.pages.length; const wide = []; while (list.length && (list[0].matches('.bp-h1') || list[0].matches('.bp-pic'))) wide.push(list.shift());
      if (wide.length) { top = h('div', { class: 'bp-top' }, wide); this.measure([top], this.inW); y0 = top.getBoundingClientRect().height; page.body.appendChild(top); }
      const col = () => { const n = page.cols = (page.cols || 0) + 1; if (n > N) { page = this.page(); page.cols = 1; y0 = 0; } const c = h('div', { class: 'bp-col bp' }); Object.assign(c.style, { left: (page.cols - 1) * (this.colW + GAP) + 'px', top: y0 + 'px', width: this.colW + 'px', height: this.inH - y0 + 'px' }); page.body.appendChild(c); return c; };
      const H = this.measure(list, this.colW); let c = col(), room = this.inH - y0; const next = () => { c = col(); room = this.inH - y0; }; const queue = list.map((b, i) => [b, H[i]]);
      for (let i = 0; i < queue.length; i++) {
        let [b, hh] = queue[i]; if (b.matches('.bp-h')) { let need = hh, j = i + 1, d = depth(b); /* a heading stays with what is under it, not with the next one of its own rank */ while (j < queue.length && depth(queue[j][0]) > d && depth(queue[j][0]) < 9) { d = depth(queue[j][0]); need += queue[j++][1]; } if (j < queue.length && depth(queue[j][0]) === 9) need += Math.min(queue[j][1], 52); if (need > room && c.childNodes.length) next(); if (!c.childNodes.length) b.classList.add('top'); }
        while (hh > room) { const rest = b.matches('.bp-p') && !b.matches('.bp-ev') ? this.cut(b, room) : null; if (!rest) { if (c.childNodes.length) { next(); continue; } break; } c.appendChild(b); this.probe.replaceChildren(rest); hh = rest.getBoundingClientRect().height; b = rest; next(); }
        c.appendChild(b); room -= hh; if (i % 400 === 399) await tick(this.pages.length);
      }
      return start;
    }
  }

  // ---------------------------------------------------------------- the whole booklet
  B.compose = async (opt, tick) => {
    const w = MA.app.world, dm = opt.v === 'dm', P = PAPER[opt.paper], pause = () => new Promise((r) => setTimeout(r, 0)); const say = async (t) => { if (tick) tick(t); await pause(); }; await document.fonts.ready; const urls = [];
    const S = new Setter(P, opt.look); try {
      const pic = async (what, id) => { const u = await B.pictureUrl(what, id, dm, what === 'world' ? 2400 : 1600, opt.cards === 'made'); if (u) urls.push(u); return u; }; const load = async (img, u) => { img.src = u; try { await img.decode(); } catch (e) { /* shown anyway */ } };
      await say('Drawing the maps…'); const ch = chapters(w, opt); const front = S.page('bp-cover'), worldMap = await pic('world', 'world');
      if (worldMap) { const img = h('img', { alt: 'Map of ' + w.name }); await load(img, worldMap); front.body.append(img); } front.body.prepend(h('div', { class: 'bp-title' }, w.name), h('div', { class: 'bp-sub' }, w.settings.subtitle || 'A booklet of the world and its lore')); front.body.append(h('div', { class: 'bp-ver' }, dm ? 'Dungeon Master\'s copy. Contains secrets.' : 'For players'));
      for (const c of ch) for (const f of c.blocks) if (f.matches('.bp-pic')) { const [what, id] = f.dataset.pic.split('|'); if (what === 'world') { if (worldMap) await load(f.firstChild, worldMap); continue; } await say((what === 'postcard' ? `Painting the ${MA.Postcards.NAME.all}… ` : 'Drawing the maps… ') + f.firstChild.alt.replace(/^\w+ of /, '')); const u = await pic(what, id); if (u) await load(f.firstChild, u); else f.remove(); }
      for (const c of ch) { c.blocks = c.blocks.filter((b) => !b.matches('.bp-pic') || b.firstChild.src); const top = c.blocks.slice(0, 3).filter((b) => b.matches('.bp-pic')).length; /* a postcard and a plan share the first page */ for (const im of c.blocks.filter((b) => b.matches('.bp-pic'))) im.firstChild.style.maxHeight = Math.round(S.inH * (top > 1 ? 0.43 : 0.52)) + 'px'; }
      // the contents come first but need the page numbers, so their length is worked out with empty numbers and filled in at the end
      const line = (t, id) => h('p', { class: 'bp-c' }, h('a', { href: '#bp-' + id }, t), h('i', {}), h('span', {}, '000')); const rows = ch.map((c, i) => line(c.title, 'ch' + i)); const az = opt.index ? line('Index', 'index') : null; if (az) rows.push(az);
      await S.flow([h('div', { class: 'bp-h bp-h1' }, h('b', {}, 'Contents')), ...rows], pause);
      for (let i = 0; i < ch.length; i++) { await say(`Setting page ${S.pages.length + 1}…`); const at = await S.flow(ch[i].blocks, (n) => say(`Setting page ${n}…`)); anchor(S.pages[at - 1], 'ch' + i); rows[i].lastChild.textContent = at; }
      const where = new Map(); S.pages.forEach((p, i) => { for (const a of p.querySelectorAll('[data-a]')) if (!where.has(a.dataset.a)) where.set(a.dataset.a, i + 1); });
      if (opt.index) { await say('Writing the index…'); const out = [h('div', { class: 'bp-h bp-h1' }, h('b', {}, 'Index'))]; let l = ''; for (const e of B.index(dm)) { const n = where.get(e.id); if (!n) continue; const t = e.name.replace(/^The /, ''), c = t.charAt(0).toUpperCase(); if (c !== l) { l = c; out.push(h('div', { class: 'bp-h bp-h4' }, h('b', {}, c))); } out.push(h('p', { class: 'bp-c' }, h('a', { href: '#bp-' + e.id }, e.name === t ? t : t + ', The'), h('i', {}), h('span', {}, String(n)))); } const at = await S.flow(out, pause, P.cols + 1); anchor(S.pages[at - 1], 'index'); az.lastChild.textContent = at; }
      // links to things that are not in this version are plain text
      const ids = new Set(); for (const p of S.pages) for (const a of p.querySelectorAll('[id]')) { if (ids.has(a.id)) a.removeAttribute('id'); else ids.add(a.id); } for (const p of S.pages) { if (p.id) ids.add(p.id); } for (const p of S.pages) for (const a of p.querySelectorAll('a[href]')) if (!ids.has(a.getAttribute('href').slice(1))) a.replaceWith(...a.childNodes);
      S.pages.forEach((p, i) => { if (i) p.appendChild(h('footer', {}, h('span', {}, w.name), h('span', {}, String(i + 1)))); });
      return { pages: S.pages, paper: P, urls };
    } finally { S.end(); }
  };
  const anchor = (p, id) => p.prepend(h('a', { id: 'bp-' + id, class: 'bp-at' }));
  // two pages to a side, in the order that reads right once the sheets are folded together
  const sheets = (pages, P, look) => { const blank = () => { const p = h('section', { class: 'bp-page ' + look }); p.style.width = P.w + 'px'; p.style.height = P.h + 'px'; return p; }; const l = pages.slice(), out = []; while (l.length % 4) l.push(blank()); const n = l.length; for (let i = 0; i < n / 2; i++) { const a = l[n - 1 - i], b = l[i], s = h('div', { class: 'bp-sheet' }, i % 2 ? [b, a] : [a, b]); s.style.width = P.sheet[0] + 'px'; s.style.height = P.sheet[1] + 'px'; out.push(s); } return out; };

  B.print = async (opt, tick) => {
    const w = MA.app.world, { pages, paper, urls } = await B.compose(opt, tick); const box = h('div', { class: 'bp-out' }, paper.sheet ? sheets(pages, paper, opt.look) : pages), css = h('style', {}, `@page { size: ${paper.css}; margin: 0; }`); document.head.appendChild(css); document.body.appendChild(box); document.body.classList.add('bp-printing'); const title = document.title; document.title = w.name + (opt.v === 'dm' ? ' (DM booklet)' : ' (player booklet)');
    const done = () => { window.removeEventListener('afterprint', done); document.title = title; document.body.classList.remove('bp-printing'); box.remove(); css.remove(); urls.forEach((u) => URL.revokeObjectURL(u)); }; B.printed = done; window.addEventListener('afterprint', done); await new Promise((r) => setTimeout(r, 60)); window.print(); return pages.length;
  };

  B.printDialog = async () => {
    last.v = B.state.dm ? 'dm' : 'player'; if (MA.Postcards && !last.chose) last.cards = !MA.Postcards.on(MA.app.world) ? 'made' : MA.app.world.settlements.length > 40 ? 'plan' : 'all'; /* painting hundreds takes a while */ const pick = (label, k, opts) => h('label', { class: 'fld' }, h('span', {}, label), h('select', { 'data-p': k }, opts.map(([v, t]) => h('option', { value: v, selected: last[k] === v }, t)))), tick = (label, k) => h('label', { class: 'fld chk' }, h('input', { type: 'checkbox', 'data-p': k, checked: last[k] }), h('span', {}, label));
    const body = h('div', { class: 'form bk-print' }, pick('Version', 'v', [['dm', 'DM: everything, with secrets'], ['player', 'Player: no secrets, nothing hidden']]), h('div', { class: 'row2' }, pick('Paper', 'paper', Object.entries(PAPER).map(([k, p]) => [k, p.name])), pick('Look', 'look', [['parchment', 'Parchment'], ['white', 'White, saves ink']])), MA.Postcards ? pick(MA.Postcards.NAME.many, 'cards', [['made', 'Only the ones already painted'], ['all', 'Of every settlement'], ['plan', 'Only of settlements you have designed'], ['none', 'None']]) : null, tick('Town and cave maps', 'maps'), tick('Ordinary homes and families', 'homes'), tick('People and objects inside buildings', 'rooms'), tick('Index with page numbers', 'index'), h('p', { class: 'hint' }, 'The print window opens next. To make a PDF, choose "Save as PDF" as the printer there. For a folded booklet, print on both sides and flip on the short edge.'));
    const got = await MA.dom.modal({ title: 'Print the world booklet', body, buttons: [{ label: 'Cancel', value: null }, { label: 'Print or save as PDF', primary: true, value: (box) => { const o = {}; for (const q of box.querySelectorAll('[data-p]')) o[q.dataset.p] = q.type === 'checkbox' ? q.checked : q.value; return o; } }] }); if (!got) return; last.chose = last.chose || got.cards !== last.cards; Object.assign(last, got);
    const wait = h('div', { class: 'modal-back bp-wait' }, h('div', { class: 'modal' }, h('div', { class: 'modal-title' }, 'Preparing the booklet'), h('div', { class: 'modal-body' }, h('p', { role: 'status' }, 'Gathering the lore…')))); document.body.appendChild(wait);
    try { await B.print(Object.assign({}, last), (t) => { wait.querySelector('p').textContent = t; }); } catch (e) { console.error(e); MA.dom.toast('The booklet could not be made: ' + e.message, 'error', 6000); } finally { wait.remove(); }
  };
})(window.MA);
