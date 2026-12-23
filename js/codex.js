/* D&D Map Builder - the Codex: one menu in the top bar for everything that manages the people and lore of a world.
   To rename the menu or an entry, change NAME or ENTRIES below: nothing else holds these names.
   Another file adds its own entry with
     MA.Codex.add({ key: 'events', label: 'Events', note: 'Storms, plagues and wonders', icon: 'lightning-storm', order: 70, open: () => ... });
   It may be called at any time after this file has loaded. A second add with the same key replaces the first. */
'use strict';
(function (MA) {
  const { h, $, $$ } = MA.dom;
  const NAME = 'Codex', TIP = 'Codex: the people, realms and lore of your world';
  // was: the entry's old button in the top bar, which is taken out
  const ENTRIES = [
    { key: 'booklet', label: 'Booklet', note: 'Read, edit and print all the lore', icon: 'open-book', order: 10, was: 'btn-booklet', open: () => MA.Booklet.open() },
    { key: 'people', label: 'People', note: 'Which NPCs may turn up where', icon: 'meeple', order: 20, was: 'btn-npcs', open: () => MA.NPCRules.manager() },
    { key: 'species', label: 'Species', note: 'The peoples of your world, and your own', icon: 'woman-elf-face', order: 30, was: 'btn-species', open: () => MA.Species.libraryDialog() },
    { key: 'lore', label: 'Lore', note: 'Where they live and who gets along', icon: 'scroll-unfurled', order: 40, was: 'btn-lore', open: () => MA.LoreRules.dialog() },
    { key: 'realms', label: 'Realms', note: 'Kingdoms, their land and relations', icon: 'flying-flag', order: 50, was: 'btn-realms', open: () => MA.Realms.open() },
    { key: 'leaders', label: 'Leaders', note: 'Royalty, generals and courts', icon: 'queen-crown', order: 60, was: 'btn-leaders', open: () => MA.Leaders.book() },
  ];
  let menu = null, button = null;

  const close = () => { if (!menu || menu.classList.contains('hidden')) return false; menu.classList.add('hidden'); button.setAttribute('aria-expanded', 'false'); return true; };
  const show = () => {
    $$('#topbar .dropdown .menu').forEach((m) => m.classList.add('hidden')); menu.innerHTML = '';
    for (const e of ENTRIES.slice().sort((a, b) => a.order - b.order)) menu.appendChild(h('button', { type: 'button', class: 'mi', role: 'menuitem', 'data-key': e.key, onclick: () => { close(); e.open(); }, html: MA.icon.svg(e.icon) + `<span><b>${MA.util.esc(e.label)}</b><small>${MA.util.esc(e.note || '')}</small></span>` }));
    menu.classList.remove('hidden'); button.setAttribute('aria-expanded', 'true');
  };

  MA.Codex = {
    name: NAME,
    add(e) { const i = ENTRIES.findIndex((q) => q.key === e.key), entry = Object.assign({ order: 100, icon: 'spell-book' }, e); if (i < 0) ENTRIES.push(entry); else ENTRIES[i] = entry; if (menu && !menu.classList.contains('hidden')) show(); },
    entries: () => ENTRIES.slice(),
    open(key) { const e = ENTRIES.find((q) => q.key === key); if (e) e.open(); },
  };

  const boot = () => {
    const at = $('#btn-open'); if (!at) return; for (const e of ENTRIES) { const old = e.was && $('#' + e.was); if (old) old.remove(); }
    button = h('button', { id: 'btn-codex', class: 'tb', type: 'button', title: TIP, 'aria-haspopup': 'menu', 'aria-expanded': 'false', html: MA.icon.svg('spell-book') + `<span>${MA.util.esc(NAME)} ▾</span>` }); menu = h('div', { id: 'codex-menu', class: 'menu hidden', role: 'menu', 'aria-label': NAME });
    at.after(h('div', { class: 'dropdown' }, button, menu));
    button.addEventListener('click', () => { if (!close()) show(); });
    document.addEventListener('click', (e) => { if (!menu.parentElement.contains(e.target)) close(); }, true);
    document.addEventListener('keydown', (e) => {
      if (menu.classList.contains('hidden')) return; if (e.key === 'Escape') { close(); button.focus(); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const all = $$('.mi', menu), i = all.indexOf(document.activeElement), n = all.length; all[e.key === 'ArrowDown' ? (i + 1) % n : (Math.max(i, 0) - 1 + n) % n].focus(); } else return;
      e.preventDefault(); e.stopPropagation();
    }, true);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(boot)); else boot(); // after every other file has put its button in
})(window.MA);
