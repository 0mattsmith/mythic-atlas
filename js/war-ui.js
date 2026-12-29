/* D&D Map Builder - war simulation on the map: the time bar (run, pause, speed), giving orders, marching
   armies, battles and sieges drawn on the world map, the war log and the realms panel. Rules: war-sim.js. */
'use strict';
(function (MA) {
  const U = MA.util, D = MA.draw, W = MA.War, WX = MA.WorldExtras, UI = MA.ui, { h, $ } = MA.dom;
  const app = () => MA.app; const world = () => MA.app && MA.app.world; const ed = () => MA.app.worldEd;
  const wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, base, ...a); }; };
  const n0 = (n) => Math.round(n).toLocaleString();
  const SPEEDS = [[6, 'Slow: 6 hours a second'], [24, 'Normal: a day a second'], [72, 'Fast: 3 days a second'], [168, 'Fastest: a week a second']];
  const pref = (k, d) => { const v = MA.Prefs ? MA.Prefs.get(k) : undefined; return v === undefined ? d : v; };
  const setPref = (k, v) => { if (MA.Prefs) MA.Prefs.set(k, v); };

  const S = MA.WarUI = { running: false, speed: 1, panel: null, tab: 'log', overlay: false };
  const canRun = () => { const a = app(); return !!(a && a.mode === 'world' && a.world && !a.transitioning && !(MA.Explore && MA.Explore.active) && !(MA.wizard && MA.wizard.el)); };
  const seen = (o) => !(o.hidden || o.hid) || app().dmMode;

  // ---------------------------------------------------------------- running time
  // is there anything in this world that needs time to run?
  S.timely = (w) => W.armies(w).length > 0 || !!(MA.Events && MA.Events.lively(w));
  S.play = () => {
    const w = world(); if (S.running || !canRun()) return;
    if (!S.timely(w)) { S.open('realms'); MA.dom.toast('There are no armies yet. Place some from the Armies tools, or let the app set up a war for you.'); return; }
    ed().checkpoint(); W.state(w); S.running = true; S.last = performance.now(); S.saveT = S.last; S.panelT = 0; S.panelNext = 0; app().requestRender(); S.bar(); requestAnimationFrame(frame);
  };
  S.pause = () => { if (!S.running) return; S.running = false; app().changed(); UI.refreshPanel(); S.bar(); S.refresh(); };
  S.toggle = () => (S.running ? S.pause() : S.play());
  // jump ahead without watching: one undo step
  S.skip = (days) => { const w = world(); if (!canRun()) return; if (!S.timely(w)) { S.play(); return; } if (!S.running) ed().checkpoint(); const from = W.state(w).log.length; W.advance(w, days * 24); app().changed(); UI.refreshPanel(); S.bar(); S.refresh(); const fresh = W.state(w).log.slice(from).filter(seen); MA.dom.toast(W.clock(W.state(w).hours) + (fresh.length ? ': ' + fresh[fresh.length - 1].text : '. Nothing of note happened.'), 'info', 4200); };
  const frame = (now) => {
    if (!S.running) return; if (!canRun()) { S.running = false; if (world()) app().changed(); S.bar(); return; }
    const w = world(); const dt = Math.min(0.1, (now - S.last) / 1000); S.last = now;
    if (!$('.modal-back')) { let v = SPEEDS[S.speed][0]; if (pref('warBattles', 'slow') === 'slow' && W.state(w).battles.some((b) => shownBattle(w, b))) v = Math.min(v, 2.5); W.advance(w, v * dt); }
    app().requestOverlay(); if (S.redraw) { S.redraw = false; app().requestRender(); }
    if (now - S.panelT > 500) { S.panelT = now; S.bar(); S.refresh(); livePanel(); if (app().mode === 'world') app()._miniT && app().drawMinimap(now); }
    if (now - S.saveT > 15000) { S.saveT = now; app().changed(); }
    requestAnimationFrame(frame);
  };
  const shownBattle = (w, b) => app().dmMode || !b.sides.some((s) => s.ids.some((id) => { const m = w.markers.find((x) => x.id === id); return m && m.hidden; }));
  // keep the right-hand panel current while time runs, unless the user is typing or dragging in it
  const livePanel = () => { const e = ed(); const o = e && e.getSel(); if (!o || UI.tab !== 'props' || app()._pointerDown) return; if (o.type !== 'army' && e.sel.type !== 'settlement') return; const p = $('#panel'); if (p.contains(document.activeElement) || p.matches(':active')) return; const t = performance.now(); if (t < S.panelNext) return; UI.refreshPanel(); const cost = performance.now() - t; S.panelNext = t + cost + Math.min(4000, cost * 15); /* a long panel on a slow computer is refreshed less often, so that time runs smoothly */ };
  W.listeners.push((type, d) => {
    if (type === 'capture' || type === 'gone') S.redraw = true;
    if (type === 'gone' && app() && ed() && ed().sel && ed().sel.id === d.id) { ed().sel = null; UI.refreshPanel(); }
    if (type === 'battle' && S.running && pref('warBattles', 'slow') === 'pause' && shownBattle(world(), d)) setTimeout(() => { if (S.running) { S.pause(); MA.dom.toast(d.name + ' has begun. Press Run to fight it.', 'info', 4000); } }, 0);
  });

  // ---------------------------------------------------------------- time bar
  const icon = { play: '<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></svg>', pause: '<svg viewBox="0 0 24 24"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>', skip: '<svg viewBox="0 0 24 24"><path d="M5 5l9 7-9 7zM15.5 5H19v14h-3.5z"/></svg>' };
  S.build = () => {
    const st = $('#stage'); if (!st || $('#warbar')) return;
    const b = h('div', { id: 'warbar', role: 'toolbar', 'aria-label': 'War and time' },
      h('button', { id: 'wb-play', type: 'button', onclick: S.toggle }),
      h('div', { id: 'wb-day', title: 'Time in this world' }),
      h('div', { class: 'wb-speeds' }, SPEEDS.map(([, t], i) => h('button', { type: 'button', class: 'wb-speed', title: t, 'aria-label': t, onclick: () => { S.speed = i; S.bar(); } }, '›'.repeat(i + 1)))),
      h('button', { id: 'wb-skip', type: 'button', title: 'Skip ahead one day (Shift+click: a week)', 'aria-label': 'Skip ahead one day', html: icon.skip, onclick: (e) => S.skip(e.shiftKey ? 7 : 1) }),
      h('button', { id: 'wb-reset', class: 'clock-reset', type: 'button', title: 'Set the clock back to Day 1', 'aria-label': 'Set the clock back to Day 1', html: MA.icon.svg('anticlockwise-rotation'), onclick: () => S.reset() }));
    UI.worldBar().append(h('button', { id: 'wb-open', class: 'wbtn', type: 'button', title: 'War log and realms', html: MA.icon.svg('crossed-swords') + '<span>War</span>', onclick: () => (S.panel ? S.close() : S.open(S.tab)) })); // at the bottom, with the season
    // the clock is one button, last on the bar, that opens and closes the time controls
    UI.worldBar().append(h('button', { id: 'btn-clock', class: 'wbtn', type: 'button', html: MA.icon.svg('sands-of-time'), onclick: () => { clockOpen = !clockOpen; localStorage.setItem('ma:clockOpen', clockOpen ? '1' : '0'); S.clockButton(); } }));
    UI.worldBar().addEventListener('moved', placeClock); const seen = new ResizeObserver(placeClock); seen.observe(st); seen.observe(b);
    st.appendChild(b); st.appendChild(h('div', { id: 'warhint', class: 'hidden' })); S.bar();
  };
  let clockOpen = localStorage.getItem('ma:clockOpen') === '1';
  const inTown = () => app().mode === 'town', running = () => S.running || !!(MA.Life && MA.Life.time && MA.Life.time.running);
  // the controls open above the button, or below it when the bar has been moved near the top. A settlement has its own (life-town.js)
  const placeClock = () => {
    const el = $(inTown() ? '#lifebar' : '#warbar'), b = $('#btn-clock'), st = $('#stage'), bar = $('#worldbar'); if (!clockOpen || !el || !b || !el.offsetWidth) return;
    if (UI.barDocked(b)) { const [x, y] = UI.underDock(b, el.offsetWidth); el.style.setProperty('--x', x + 'px'); el.style.setProperty('--t', y + 'px'); el.style.setProperty('--b', 'auto'); return; } if (!b.offsetWidth) return;
    const down = bar.classList.contains('down'), right = bar.offsetLeft + b.offsetLeft + b.offsetWidth + 10; el.style.setProperty('--x', Math.max(8, Math.min(right, st.clientWidth - 8) - el.offsetWidth) + 'px');
    el.style.setProperty('--t', down ? bar.offsetTop + bar.offsetHeight + 8 + 'px' : 'auto'); el.style.setProperty('--b', down ? 'auto' : st.clientHeight - bar.offsetTop + 8 + 'px');
  };
  S.clockButton = () => {
    const b = $('#btn-clock'), w = world(); if (!b || !w) return; const Y = MA.Life, h0 = w.war ? w.war.hours : 0, h1 = inTown() && Y && Y.now ? Y.now(w) : h0, on = running(), now = inTown() && Y && Y.clock ? `${W.dayName(h1, w)}, ${Y.clock(h1)}` : W.clock(h0, w);
    if (b.dataset.now !== now) b.dataset.now = now; b.classList.toggle('run', on); b.classList.toggle('open', clockOpen); b.setAttribute('aria-expanded', String(clockOpen)); b.setAttribute('aria-label', `Time: ${now}${on ? ', running' : ''}`); $('#stage').classList.toggle('clock-open', clockOpen);
    for (const r of document.querySelectorAll('.clock-reset')) r.disabled = h1 === W.from(w) || (!h0 && h1 === h0); placeClock();
  };

  // ---------------------------------------------------------------- back to Day 1
  // A full copy of the world is kept when its time first starts, so the world can be put back as it was then. Setting the clock back
  // keeps that copy; a new one is made then only if there is none.
  const START = 'Before time started', starts = async (w) => (await MA.storage.listSnapshots(w.id)).filter((s) => s.reason === START);
  wrap(W, 'advance', function (base, w, hours) {
    if (w === world() && hours > 0 && W.state(w).hours === W.from(w)) { const first = !w.war.hours, keep = first ? null : MA.storage.serialize(w), old = starts(w); (first ? MA.storage.snapshot(w, START, true).then(async (ok) => { if (ok) for (const s of await old) await MA.storage.deleteSnapshot(s.key); }) : old.then((l) => l.length || MA.storage.snapshot(MA.storage.deserialize(keep), START, true))).catch((e) => console.warn(e)); }
    return base.call(this, w, hours);
  });
  S.reset = async () => {
    const w = world(), T = MA.Life && MA.Life.time; if (!w || app().transitioning) return; S.pause(); if (T) T.pause(); const copy = (await starts(w))[0];
    const pick = await MA.dom.modal({ title: 'Go back to Day 1?',
      body: '<p><b>Only the clock</b> goes back to Day 1, 00:00. Everything that has happened stays: battles, events, deaths, camps that have grown. Whatever is still going on carries on from there. You can undo this.</p>'
        + (copy ? `<p><b>The whole world</b> goes back to how it was when time started (${U.esc(U.fmtTime(copy.t))}). This also takes away anything you have built or changed since then. The world as it is now is kept under Save, Snapshots, in case you want it back.</p>`
          : '<p>The whole world can\'t be put back this time, because no copy was kept when its time started. After you set the clock back, the app keeps one when time starts again.</p>'),
      buttons: [{ label: 'Cancel', value: null }, copy ? { label: 'The whole world', value: 'world', danger: true } : null, { label: 'Only the clock', value: 'clock', primary: true }].filter(Boolean) });
    if (!pick || world() !== w) return;
    if (pick === 'world') { if (app().mode !== 'world') await app().exitToWorld(); await MA.Safety.restore(copy, false); S.bar(); return; }
    ed().checkpoint(); W.setBack(w); if (MA.Life) MA.Life.view = null; app().changed(); UI.refreshPanel(); S.bar(); if (T) T.bar(); S.refresh(true); app().requestRender(); app().requestOverlay(); MA.dom.toast('The clock is back at Day 1, 00:00.');
  };
  S.bar = () => {
    const p = $('#wb-play'); if (!p || !world()) return; const s = world().war; const t = W.clock(s ? s.hours : 0); S.clockButton(); const d = $('#wb-day'); if (d.textContent !== t) d.textContent = t;
    if (p._r !== S.running) { p._r = S.running; p.innerHTML = S.running ? icon.pause : icon.play; p.title = (S.running ? 'Pause time' : 'Run time: armies march and fight') + ' (P)'; p.setAttribute('aria-label', S.running ? 'Pause time' : 'Run time'); p.classList.toggle('on', S.running); }
    document.querySelectorAll('.wb-speed').forEach((b, i) => { b.classList.toggle('on', i === S.speed); b.setAttribute('aria-pressed', i === S.speed ? 'true' : 'false'); }); $('#wb-open').classList.toggle('on', !!S.panel);
  };

  // ---------------------------------------------------------------- war log and realms
  S.open = (tab) => { S.tab = tab; if (!S.panel) { S.panel = h('div', { id: 'warpanel' }); $('#stage').appendChild(S.panel); } S.sig = null; S.refresh(true); S.bar(); };
  S.close = () => { if (S.panel) { S.panel.remove(); S.panel = null; } S.bar(); };
  const go = (x, y) => app().animateCam(ed().view, { x, y, z: Math.max(ed().view.cam.z, 7) }, 500);
  S.refresh = (force) => {
    const P = S.panel, w = world(); if (!P || !w) return; const st = w.war;
    const sig = S.tab === 'log' ? (st ? st.log.length + ':' + (st.log.length ? st.log[st.log.length - 1].text : '') : '') + app().dmMode + w.id : W.armies(w).map((m) => m.faction + W.total(m) + m.color).join() + w.settlements.map((s) => s.owner || '').join() + JSON.stringify(st ? [st.rel, st.realms] : '') + w.id;
    if (!force && sig === S.sig) return; if (!force && S.tab === 'realms' && P.contains(document.activeElement) && document.activeElement.tagName !== 'BUTTON') return; S.sig = sig;
    const body = h('div', { class: 'wp-body' }); const old = P.querySelector('.wp-body'); const top = old ? old.scrollTop : 0; P.innerHTML = '';
    const tab = (k, t) => h('button', { type: 'button', class: 'wp-tab' + (S.tab === k ? ' on' : ''), onclick: () => S.open(k) }, t);
    P.appendChild(h('div', { class: 'wp-head' }, tab('log', 'War log'), tab('realms', 'Realms'), h('button', { type: 'button', class: 'wp-x', title: 'Close', 'aria-label': 'Close', onclick: S.close }, '✕'))); P.appendChild(body);
    (S.tab === 'log' ? logBody : realmsBody)(body, w); body.scrollTop = top;
  };
  const logBody = (body, w) => {
    const L = w.war ? w.war.log.filter(seen).slice(-150).reverse() : [];
    if (!L.length) { body.appendChild(h('p', { class: 'hint' }, 'Marches, battles, sieges and captured towns are written down here once time runs.')); if (!W.armies(w).length) body.appendChild(stageButton(w)); return; }
    let day = null; for (const e of L) { const d = W.dayName(e.h, w); if (d !== day) { day = d; body.appendChild(h('div', { class: 'wp-day' }, d)); }
      body.appendChild(h('div', { class: 'wp-e' + (e.battle ? ' big' : '') }, h('button', { type: 'button', class: 'wp-go', title: e.x != null ? 'Show on the map' : '', onclick: () => { if (e.x != null) go(e.x, e.y); }, html: MA.icon.svg(e.icon) + '<span>' + U.esc(e.text) + '</span>' }),
        e.battle && !e.pinned ? h('button', { type: 'button', class: 'wp-pin', title: 'Mark this battlefield on the map', 'aria-label': 'Mark this battlefield on the map', html: MA.icon.svg('position-marker'), onclick: () => { ed().checkpoint(); e.pinned = 1; w.markers.push({ id: U.uid('mk'), type: 'battle', name: e.battle, x: e.x, y: e.y, notes: 'Day ' + d + '. ' + e.text, color: '#8b1a1a', hidden: false }); app().changed(); S.refresh(true); } }) : null)); }
    body.appendChild(UI.buttons([{ label: 'Copy the log', icon: 'files', action: () => { const t = L.slice().reverse().map((e) => W.clock(e.h) + ': ' + e.text).join('\n'); navigator.clipboard.writeText(t).then(() => MA.dom.toast('War log copied.'), () => MA.dom.toast('The browser did not allow copying.')); } }, { label: 'Clear', action: () => { ed().checkpoint(); w.war.log = []; app().changed(); S.refresh(true); } }]));
  };
  const stageButton = (w) => { const can = w.settlements.length >= 2; const box = h('div', { class: 'wp-stage' }, h('b', {}, 'Set up a war for me'), h('p', { class: 'hint' }, can ? 'Shares your settlements out between realms, musters an army at each capital and lets the realms run themselves. Ctrl+Z undoes it.' : 'Needs at least two settlements on the map.'));
    if (can) { const sel = h('select', { 'aria-label': 'Number of realms' }, [2, 3, 4, 5, 6].filter((n) => n <= w.settlements.length).map((n) => h('option', { value: n, selected: n === Math.min(4, w.settlements.length) }, n + ' realms'))); box.appendChild(h('div', { class: 'wp-row' }, sel, h('button', { type: 'button', class: 'btn primary', onclick: async () => { if (w.settlements.some((s) => s.owner) && !(await MA.dom.confirm('Share the settlements out again?', 'Every settlement gets a new owner. Your armies stay where they are.', 'Share out'))) return; ed().checkpoint(); W.setStage(w, +sel.value); app().changed(); S.open('realms'); MA.dom.toast('The realms are ready. Press Run to see what they do.'); } }, 'Set it up'))); } return box; };
  const realmsBody = (body, w) => {
    const all = Object.values(W.realms(w)); const st = W.state(w); const edit = (f) => { ed().checkpoint(); f(); app().changed(); S.refresh(true); };
    if (!all.length) body.appendChild(h('p', { class: 'hint' }, 'A realm appears here when an army or a settlement is given an allegiance, or when you create one with Realms in the ' + MA.Codex.name + ' menu.'));
    for (const e of all.sort((a, b) => b.towns.length - a.towns.length || b.armies.length - a.armies.length)) {
      const c = h('input', { type: 'color', value: e.r.color, title: 'Realm colour', 'aria-label': 'Realm colour' }); c.addEventListener('change', () => edit(() => { e.r.color = c.value; e.armies.forEach((m) => { m.color = c.value; }); }));
      const ai = h('input', { type: 'checkbox', checked: !!e.r.ai }); ai.addEventListener('change', () => edit(() => { e.r.ai = ai.checked; }));
      const box = h('div', { class: 'wp-realm', style: { borderLeftColor: e.r.color } }, h('div', { class: 'wp-row' }, c, h('b', { class: 'wp-name' }, e.r.name)), h('div', { class: 'wp-sub' }, `${e.towns.length} settlement${e.towns.length === 1 ? '' : 's'} · ${e.armies.length} ${e.armies.length === 1 ? 'army' : 'armies'} · ${n0(e.armies.reduce((a, m) => a + W.total(m), 0))} troops`),
        h('label', { class: 'fld chk', title: 'Its armies pick their own targets, defend its towns and new ones are raised' }, ai, h('span', {}, 'Runs itself')), h('button', { type: 'button', class: 'btn', title: 'Its land and borders, settlements, capital, ruler and lore', onclick: () => MA.Leaders.openRealm(e.r.name) }, 'Customise…'));
      const others = all.filter((o) => o !== e); if (others.length) { const rel = h('div', { class: 'wp-rel' }); for (const o of others) { const s = h('select', { 'aria-label': e.r.name + ' and ' + o.r.name }, [['war', 'At war with'], ['peace', 'At peace with'], ['ally', 'Allied with']].map(([k, t]) => h('option', { value: k, selected: W.relation(w, e.key, o.key) === k }, t))); s.className = W.relation(w, e.key, o.key); s.addEventListener('change', () => edit(() => W.setRelation(w, e.key, o.key, s.value))); const ban = h('input', { type: 'checkbox', checked: W.outlawed(w, e.key, o.key) }); ban.addEventListener('change', () => edit(() => W.setOutlaw(w, e.key, o.key, ban.checked)));
        rel.appendChild(h('div', { class: 'wp-row' }, s, h('span', {}, o.r.name), h('label', { class: 'wp-ban', title: `${e.r.name} banishes ${o.r.name} from its land. It shows dark red on the Threat Map, and its armies are hunted there.` }, ban, 'Banished'))); } box.appendChild(rel); }
      body.appendChild(box);
    }
    body.appendChild(stageButton(w));
    const show = h('input', { type: 'checkbox', checked: !!st.showLand }); show.addEventListener('change', () => { edit(() => MA.Leaders.Land.showAll(w, show.checked)); app().requestRender(); });
    const when = h('select', { 'aria-label': 'When a battle starts' }, [['slow', 'Slow down to watch'], ['pause', 'Pause'], ['on', 'Carry on at full speed']].map(([k, t]) => h('option', { value: k, selected: pref('warBattles', 'slow') === k }, t))); when.addEventListener('change', () => setPref('warBattles', when.value));
    const start = h('button', { type: 'button', class: 'btn', onclick: async () => { if (!(await MA.dom.confirm('Clear the war log?', 'Clears the log and ends running battles and sieges. Armies, owners, garrisons and the clock stay as they are.', 'Clear'))) return; S.pause(); edit(() => { st.log = []; st.battles = []; st.sieges = []; for (const m of W.armies(w)) { if (m.status === 'battle' || m.status === 'besieging') m.status = 'camped'; delete m.safe; delete m.slip; } for (const s of w.settlements) delete s.sacked; W.forget(); }); S.bar(); } }, 'Clear the log and end battles');
    body.appendChild(h('div', { class: 'wp-stage' }, h('label', { class: 'fld chk' }, show, h('span', {}, 'Show every realm\'s land on the map')), h('label', { class: 'fld' }, h('span', {}, 'When a battle starts'), when), start));
  };

  // ---------------------------------------------------------------- giving orders
  const army = () => { const e = ed(); const o = e && e.sel && e.sel.type === 'marker' && e.getSel(); return o && o.type === 'army' ? o : null; };
  const kindFor = (w, m, hit, o) => {
    if (hit && hit.type === 'marker' && o.type === 'army' && o.id !== m.id) return ['ally', 'friend'].includes(W.standing(w, m, o).value) ? { kind: 'march', x: o.x, y: o.y } : { kind: 'attack', target: o.id };
    if (hit && hit.type === 'settlement') { const r = W.relation(w, W.sideOf(m), W.townSide(o)); return r === 'war' ? { kind: 'siege', target: o.id } : r === 'ally' ? { kind: 'garrison', target: o.id } : null; } return null;
  };
  const give = (m, o, queue) => { const w = world(); if (m.lock) MA.dom.toast(m.name + ' is locked in place. Unlock it so it can march.'); ed().checkpoint(); W.order(w, m, o, queue); app().changed(); UI.refreshPanel(); if (!S.running) { const r = W.follow(w, m); if (r && !r.path) MA.dom.toast(m.name + ' cannot reach that place.', 'error'); } };
  S.startOrder = (m, kind) => { S.ordering = { id: m.id, kind }; app().setTool('select'); ed().select({ type: 'marker', id: m.id }); hint(); app().requestOverlay(); };
  S.stopOrder = () => { if (!S.ordering) return; S.ordering = null; S.aim = null; hint(); app().canvas.style.cursor = ''; app().requestOverlay(); };
  const hint = () => { const e = $('#warhint'); if (!e) return; const o = S.ordering; e.classList.toggle('hidden', !o); if (!o) return; const m = world().markers.find((x) => x.id === o.id); e.textContent = o.kind === 'patrol' ? `Click where ${m.name} should patrol to. Esc cancels.` : `Click the map, a town or an army to give ${m.name} its orders. Shift+click adds another stop. Esc cancels.`; };
  const clickOrder = (e, wx, wy, sx, sy) => {
    const E = ed(), w = world(); const m = w.markers.find((x) => x.id === S.ordering.id); if (!m) { S.stopOrder(); return; } if (wx < 0 || wy < 0 || wx > w.W || wy > w.H) return; const q = e.shiftKey; const kind = S.ordering.kind; const done = (o) => { give(m, o, q); if (!q) S.stopOrder(); };
    if (kind === 'patrol') { done({ kind: 'patrol', x: +wx.toFixed(2), y: +wy.toFixed(2) }); return; }
    const hit = E.hitTest(wx, wy); const o = hit && E.getSel(hit); const auto = o && kindFor(w, m, hit, o); if (auto) { done(auto); return; }
    if (hit && hit.type === 'settlement') { WX.menu(sx, sy, o.name.toUpperCase(), [{ label: 'March there and rest', icon: 'camping-tent', action: () => done({ kind: 'garrison', target: o.id }) }, { label: 'Attack and take it', icon: 'siege-tower', action: () => done({ kind: 'siege', target: o.id }) }]); return; }
    done({ kind: 'march', x: +wx.toFixed(2), y: +wy.toFixed(2) });
  };
  const days = (d) => (d == null || !isFinite(d) ? 'no way there' : d < 1 ? Math.max(1, Math.round(d * 24)) + ' hours' : d < 10 ? d.toFixed(1) + ' days' : Math.round(d) + ' days');

  // ---------------------------------------------------------------- hooks into the world editor
  const P = MA.WorldEditor.prototype;
  wrap(P, 'pointerDown', function (base, e, wx, wy, sx, sy) { if (S.ordering && e.button === 0) { this.downAt = [sx, sy]; this.moved = false; clickOrder(e, wx, wy, sx, sy); return; } return base.call(this, e, wx, wy, sx, sy); });
  wrap(P, 'pointerMove', function (base, e, wx, wy, sx, sy) { if (S.danger) { this.cursor = [wx, wy]; dangerKey(); } if (S.ordering) { this.cursor = [wx, wy]; this.app.hoverTip(null); this.app.canvas.style.cursor = 'crosshair'; aimAt(this, wx, wy, e.shiftKey); return; } return base.call(this, e, wx, wy, sx, sy); });
  wrap(P, 'dblClick', function (base, ...a) { if (S.ordering) return; return base.apply(this, a); });
  wrap(P, 'keyDown', function (base, e) {
    if (e.key === 'Escape' && S.ordering) { S.stopOrder(); return true; } if (!e.ctrlKey && !e.metaKey && !e.altKey) { const k = e.key.toLowerCase(); if (k === 'p') { S.toggle(); return true; } if (k === 'o' && army()) { S.startOrder(army()); return true; } }
    return base.call(this, e);
  });
  wrap(P, 'setTool', function (base, t) { if (t !== 'select') S.stopOrder(); return base.call(this, t); });
  // undo covers the war as well
  wrap(P, 'snap', function (base) { const s = base.call(this); s.vec = s.vec.slice(0, -1) + ',"war":' + JSON.stringify(this.world.war || null) + '}'; return s; });
  wrap(P, 'restore', function (base, s) { const run = S.running; S.running = false; const v = JSON.parse(s.vec); if ('war' in v) { if (v.war) this.world.war = v.war; else delete this.world.war; } W.forget(); base.call(this, s); if (run) this.app.requestRender(); S.stopOrder(); S.bar(); S.refresh(true); });
  wrap(P, 'setWorld', function (base, w) { S.running = false; S.ordering = null; W.forget(); const r = base.call(this, w); setTimeout(() => { hint(); S.bar(); S.refresh(true); }, 0); return r; });
  wrap(P, 'resize', function (base, nW, nH) { const w = this.world; const dx = Math.floor((nW - w.W) / 2), dy = Math.floor((nH - w.H) / 2); S.pause(); const r = base.call(this, nW, nH); const mv = (o) => { if (o.x != null) { o.x += dx; o.y += dy; } }; if (w.war) { w.war.log.forEach(mv); w.war.battles.forEach(mv); } for (const m of W.armies(w)) (m.orders || []).forEach(mv); W.forget(); return r; });

  // preview of the march under the cursor; long searches on huge maps are spaced out
  const aimAt = (E, wx, wy, queue) => {
    const w = E.world; const now = performance.now(); if (S.aim && now - S.aim.t < Math.min(400, S.aim.cost * 3)) { S.aim.x = wx; S.aim.y = wy; E.app.requestOverlay(); return; } const m = w.markers.find((x) => x.id === S.ordering.id); if (!m) return; const hit = E.hitTest(wx, wy); const o = hit && (hit.type === 'settlement' || hit.type === 'marker') ? E.getSel(hit) : null; const from = (queue && W.lastStop(w, m)) || m; const to = o ? { x: o.x, y: o.y } : { x: U.clamp(wx, 0, w.W - 0.01), y: U.clamp(wy, 0, w.H - 0.01) }; const r = W.route(w, from, to, m);
    S.aim = { t: now, cost: performance.now() - now, r, x: wx, y: wy, d: r ? W.routeDays(m, r) : null, name: o && o.name }; E.app.requestOverlay();
  };

  // ---------------------------------------------------------------- drawing
  // armies in a battle stand apart on either side of it; armies at a settlement stand side by side above its icon
  const shift = (m, z) => {
    const w = world(); if (!w) return null; const b = m.status === 'battle' && w.war && W.battleOf(w, m);
    if (b) { const i = b.sides[0].ids.includes(m.id) ? 0 : 1; const k = b.sides[i].ids.indexOf(m.id); return [b.x + (i ? 1 : -1) * (30 + k * 26) / z - m.x, b.y + (10 + (k % 2) * 8) / z - m.y]; }
    const s = w.settlements.find((q) => Math.abs(q.x - m.x) < 0.3 && Math.abs(q.y - m.y) < 0.3); if (!s || !ed().layers.settlements) return null;
    const G = W.armies(w).filter((q) => q.status !== 'battle' && Math.abs(q.x - s.x) < 0.3 && Math.abs(q.y - s.y) < 0.3); const k = G.indexOf(m); return k < 0 ? null : [s.x + (k - (G.length - 1) / 2) * 42 * MA.iconK(w) / z - m.x, s.y - (ed().stlSize(s) * 0.55 + 4) / z - m.y];
  };
  S.armyShift = shift;
  wrap(WX, 'hit', function (base, m, wx, wy, z) { const d = m.type === 'army' && shift(m, z); return d ? base.call(this, m, wx - d[0], wy - d[1], z) : base.call(this, m, wx, wy, z); });
  wrap(WX, 'drawMarker', function (base, ctx, m, th, z, E, exporting) {
    if (m.type !== 'army') return base.call(this, ctx, m, th, z, E, exporting);
    if (S.running && !S.overlay && !exporting) return true; // while time runs, armies are drawn over the map every frame instead
    const w = E.world; const d = shift(m, z); ctx.save(); if (d) ctx.translate(d[0], d[1]);
    if (m.status === 'routed') ctx.globalAlpha *= 0.65; if (S.running && m.status === 'marching') ctx.translate(0, -Math.abs(Math.sin(performance.now() / 260 + m.x)) * 2 / z);
    const s = WX.armySize(m, z); if (m.orders && (W.atSea(w, m) || W.aboard(w, m))) { ctx.save(); D.badge(ctx, 'galleon', m.x, m.y + s * 0.35, s * 0.8, '#e6f0f2', '#2f5a6b', '#2f5a6b'); ctx.restore(); }
    base.call(this, ctx, m.status === 'battle' ? Object.create(m, { name: { value: '' } }) : m, th, z, E, exporting); // a battle shows its own name instead
    if (!exporting && w.war && m.morale != null && (z > 2.5 || (E.sel && E.sel.id === m.id))) { const bw = s * 0.95, bh = 3.4 / z, y = m.y + 1.5 / z; ctx.fillStyle = '#2a1d10'; ctx.fillRect(m.x - bw / 2 - 1 / z, y, bw + 2 / z, bh); ctx.fillStyle = m.morale > 55 ? '#5f9a3c' : m.morale > 30 ? '#d49a1f' : '#b5322a'; ctx.fillRect(m.x - bw / 2, y + 0.8 / z, bw * U.clamp(m.morale / 100, 0, 1), bh - 1.6 / z); }
    ctx.restore(); return true;
  });
  // a pennant in the realm's colour on every settlement that belongs to one, and smoke over sacked ones
  wrap(P, 'drawSettlement', function (base, ctx, s, th, z, night, exporting) {
    base.call(this, ctx, s, th, z, night, exporting); const w = this.world; const r = s.owner && w.war && w.war.realms[W.keyOf(s.owner)]; const size = this.stlSize(s) / z;
    if (r) { const x = s.x + size * 0.42, y = s.y - size * 0.3, H = size * 0.62; ctx.save(); ctx.strokeStyle = '#2a1d10'; ctx.lineWidth = Math.max(1 / z, size * 0.045); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - H); ctx.stroke(); ctx.fillStyle = r.color; ctx.beginPath(); ctx.moveTo(x, y - H); ctx.lineTo(x + H * 0.75, y - H * 0.75); ctx.lineTo(x, y - H * 0.48); ctx.closePath(); ctx.fill(); ctx.lineWidth *= 0.7; ctx.stroke(); ctx.restore(); }
    if (s.sacked != null && w.war && w.war.hours - s.sacked < 24 * 20) MA.icon.draw(ctx, 'fire', s.x - size * 0.45, s.y - size * 0.45, size * 0.5, 'rgba(178,58,24,0.9)');
  });
  // the land of realms and leaders that is set to always show (leaders-land.js), hidden while the Threat Map colours the map
  S.territory = (ctx, w, z, exporting) => { if (MA.Leaders && MA.Leaders.Land && !(S.danger && dangerArmy())) MA.Leaders.Land.draw(ctx, w, z, exporting); };
  // ---------------------------------------------------------------- Threat Map: a danger overlay for the selected army
  const SHADES = [[58, 150, 62], [240, 205, 40], [238, 130, 30], [208, 40, 32], [92, 8, 20]];
  let risk = null;
  S.danger = false; S.toggleDanger = () => { S.danger = !S.danger; risk = null; dangerKey(); app().requestRender(); UI.refreshPanel(); };
  // the colours blend into each other: each is pure in the middle of its level
  const shade = (v) => { const [a, b, c] = W.DANGER_AT, at = [a / 2, (a + b) / 2, (b + c) / 2, c + 0.12]; if (v <= at[0]) return SHADES[0]; for (let i = 1; i < 4; i++) if (v < at[i]) { const t = (v - at[i - 1]) / (at[i] - at[i - 1]); return SHADES[i - 1].map((q, n) => q + (SHADES[i][n] - q) * t); } return SHADES[3]; };
  const dangerFor = (w, m) => {
    const now = performance.now(); if (risk && risk.id === m.id && risk.w === w && now - risk.t < Math.max(200, risk.cost * 4)) return risk;
    const key = [app().dmMode, app()._miniVersion, w.W, w.settings.milesPerCell, W.speed(m), Math.round(m.supply == null ? 9 : m.supply), JSON.stringify(w.war ? [w.war.rel, w.war.realms, w.war.pacts] : 0), W.armies(w).map((a) => [a.id, a.x.toFixed(1), a.y.toFixed(1), Math.round(W.strength(a)), a.faction, a.home, a.hidden]).join(), w.settlements.map((s) => [s.id, s.x, s.y, s.owner, W.garrisonOf(s), s.hidden]).join()].join('|');
    if (risk && risk.id === m.id && risk.w === w && risk.key === key) { risk.t = now; return risk; }
    const d = W.danger(w, m, seen); const c = document.createElement('canvas'); c.width = w.W; c.height = w.H; const x = c.getContext('2d'), img = x.createImageData(w.W, w.H); for (let i = 0; i < d.level.length; i++) { const s = d.level[i] === 4 ? SHADES[4] : shade(d.score[i]); img.data[i * 4] = s[0]; img.data[i * 4 + 1] = s[1]; img.data[i * 4 + 2] = s[2]; img.data[i * 4 + 3] = 255; } x.putImageData(img, 0, 0);
    risk = Object.assign(d, { id: m.id, w, key, c, t: now, cost: performance.now() - now }); return risk;
  };
  const drawDanger = (ctx, E, m) => { const w = E.world, d = dangerFor(w, m); ctx.save(); ctx.globalAlpha = 0.5; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(d.c, 0, 0, w.W, w.H); ctx.restore(); };
  // the key: what the colours mean, and what makes the place under the pointer dangerous
  const dangerKey = () => {
    const w = world(), m = S.danger && app().mode === 'world' && dangerArmy(); let el = $('#dangerkey'); if (!m) { if (el) el.remove(); return; }
    if (!el) { el = h('div', { id: 'dangerkey', role: 'status' }, h('div', { class: 'dk-head' }, h('b', {}), h('button', { type: 'button', title: 'Hide the Threat Map', 'aria-label': 'Hide the Threat Map', onclick: S.toggleDanger }, '✕')), h('div', { class: 'dk-list' }, W.DANGER.map((t, i) => h('span', {}, h('i', { style: { background: `rgb(${SHADES[i].join()})` } }), t))), h('div', { class: 'dk-here' })); $('#stage').appendChild(el); }
    const c = ed().cursor, put = (q, t) => { const n = el.querySelector(q); if (n.textContent !== t) n.textContent = t; }; put('b', 'Threat Map: ' + m.name); let t = 'Point at the map to see why a place is dangerous.';
    if (c && risk && risk.w === w && c[0] >= 0 && c[1] >= 0 && c[0] < w.W && c[1] < w.H) { const i = Math.floor(c[1]) * w.W + Math.floor(c[0]); t = W.DANGER[risk.level[i]] + ': ' + risk.reasons[risk.level[i] ? risk.why[i] : 0]; } put('.dk-here', t);
  };
  const dangerArmy = () => (S.ordering && W.armies(world()).find((m) => m.id === S.ordering.id)) || army();
  const routeLine = (ctx, pts, from, z, color, bold) => { ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; const draw = () => { ctx.beginPath(); pts.forEach((p, i) => { if (i < from) return; if (i === from) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); }); ctx.stroke(); }; ctx.strokeStyle = 'rgba(255,248,225,0.75)'; ctx.lineWidth = (bold ? 5 : 3.4) / z; draw(); ctx.setLineDash([7 / z, 6 / z]); ctx.strokeStyle = color; ctx.lineWidth = (bold ? 2.8 : 1.7) / z; draw(); ctx.restore(); };
  // the stretches of a march that go by river boat or ship, drawn over it in blue
  const boatLine = (ctx, r, i0, z, start) => { const { pts, seg } = r; ctx.save(); ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = '#2f6f8f'; ctx.lineWidth = 3 / z; ctx.beginPath(); for (let i = i0; i < seg.length; i++) if (seg[i].sea) { const a = i === i0 && start ? start : pts[i]; ctx.moveTo(a[0], a[1]); ctx.lineTo(pts[i + 1][0], pts[i + 1][1]); } ctx.stroke(); ctx.restore(); };
  const byBoat = (r) => (r && r.sea > 0.05 ? ', ' + days(r.sea) + ' by boat' : '');
  const drawWar = (ctx, E) => {
    const w = E.world, z = E.view.cam.z, th = E.renderer.theme; if (!E.layers.markers) return; const T = performance.now() / 1000; const st = w.war; const text = (t, x, y, size, o) => D.text(ctx, t, x, y, Object.assign({ size: size / z, font: 'IM Fell English', color: '#3a1a10', halo: 'rgba(255,248,230,0.95)', haloW: 0.35 }, o || {}));
    const A = W.armies(w).filter((m) => seen(m) && E.layerShown('marker', m)); const cur = army(); if (S.danger) { const m = dangerArmy(); if (m) drawDanger(ctx, E, m); dangerKey(); }
    if (!S.ordering) for (const m of A) { const sel = cur === m; if (!sel && !S.running) continue; if (!m.orders || !m.orders.length || m.status === 'battle' || m.status === 'besieging') continue; const r = W.follow(w, m); if (!r || !r.path) continue; const pts = [[m.x, m.y]].concat(r.path.pts.slice(r.i + 1)); routeLine(ctx, pts, 0, z, m.color || '#8b1a1a', sel); boatLine(ctx, r.path, r.i, z, pts[0]); const e = pts[pts.length - 1]; ctx.save(); ctx.fillStyle = m.color || '#8b1a1a'; ctx.beginPath(); ctx.arc(e[0], e[1], (sel ? 5 : 3.5) / z, 0, 7); ctx.fill(); ctx.restore(); if (sel) { text(days(W.eta(w, m)), e[0], e[1] + 16 / z, 14); let p = e; for (const o of m.orders.slice(1)) { const t = o.target && (w.settlements.find((s) => s.id === o.target) || w.markers.find((q) => q.id === o.target)); const q = t ? [t.x, t.y] : [o.x, o.y]; if (q[0] == null) continue; routeLine(ctx, [p, q], 0, z, m.color || '#8b1a1a', false); p = q; } } }
    if (S.ordering && S.aim) { const a = S.aim; if (a.r) { routeLine(ctx, a.r.pts, 0, z, '#8b1a1a', true); boatLine(ctx, a.r, 0, z); } text((a.name ? a.name + ': ' : '') + days(a.d) + byBoat(a.r), a.x, a.y - 20 / z, 15); }
    if (st) for (const g of st.sieges) { const s = w.settlements.find((q) => q.id === g.town); if (!s || (s.hidden && !app().dmMode)) continue; const R = E.stlSize(s) / z * 0.85; ctx.save(); ctx.lineWidth = 3 / z; ctx.strokeStyle = 'rgba(60,20,10,0.35)'; ctx.beginPath(); ctx.arc(s.x, s.y, R, 0, 7); ctx.stroke(); ctx.strokeStyle = '#b5322a'; ctx.beginPath(); ctx.arc(s.x, s.y, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.02, g.breach)); ctx.stroke(); ctx.restore(); if (z > 3) text(g.breach >= 1 ? 'Walls breached' : 'Siege: walls ' + Math.round((1 - g.breach) * 100) + '%', s.x, s.y - R - 9 / z, 12.5); }
    if (S.running) { S.overlay = true; try { for (const m of A) { ctx.save(); ctx.globalAlpha *= E.layerAlpha('marker', m); WX.drawMarker(ctx, m, th, z, E, false); ctx.restore(); } } finally { S.overlay = false; } }
    if (st) for (const b of st.battles) { if (!shownBattle(w, b)) continue; const k = (S.running ? 1 + 0.12 * Math.sin(T * 7) : 1) * 26 * MA.iconK(w) / z; const F = [0, 1].map((i) => W.fighters(w, b, i)); const P2 = F.map((f) => f.reduce((a, m) => a + W.strength(m), 0)); const sum = P2[0] + P2[1] || 1; const col = [0, 1].map((i) => (F[i][0] && F[i][0].color) || '#6b4a2a');
      ctx.save(); D.badge(ctx, 'crossed-swords', b.x, b.y - 14 / z, k, '#fff3dc', '#7a1f1f', '#8b1a1a'); const bw = 96 / z, bh = 8 / z, x = b.x - bw / 2, y = b.y + 20 / z; ctx.fillStyle = '#2a1d10'; ctx.fillRect(x - 1.5 / z, y - 1.5 / z, bw + 3 / z, bh + 3 / z); ctx.fillStyle = col[1]; ctx.fillRect(x, y, bw, bh); ctx.fillStyle = col[0]; ctx.fillRect(x, y, bw * P2[0] / sum, bh); ctx.fillStyle = '#f6ecd2'; ctx.fillRect(x + bw * P2[0] / sum - 0.8 / z, y, 1.6 / z, bh); ctx.restore();
      text(b.name, b.x, b.y + 40 / z, 15, { font: 'MedievalSharp' }); text(F.map((f) => n0(f.reduce((a, m) => a + W.total(m), 0))).join('  against  '), b.x, b.y + 56 / z, 13); }
  };
  wrap(P, 'renderOverlay', function (base, ctx) { try { this.view.apply(ctx); drawWar(ctx, this); } catch (e) { console.error(e); } return base.call(this, ctx); });
  // armies on the minimap
  const hookApp = () => { const a = app(); wrap(a, 'drawMinimap', function (base, now) { base.call(this, now); const t = this._miniT, w = this.world; if (this.mode !== 'world' || !t || !w || $('#minimap-wrap').classList.contains('hidden')) return; const x = this.mctx; for (const m of W.armies(w)) { if (!seen(m)) continue; x.fillStyle = m.color || '#8b1a1a'; x.strokeStyle = '#fff3dc'; x.lineWidth = 1; x.beginPath(); x.rect(t.ox + m.x * t.sc - 2.5, t.oy + m.y * t.sc - 2.5, 5, 5); x.fill(); x.stroke(); } });
    wrap(a, 'updateTopbar', function (base) { const r = base.call(this); if (this.mode !== 'world') { S.stopOrder(); } dangerKey(); S.refresh(true); return r; }); };

  // ---------------------------------------------------------------- right-hand panel
  const meter = (label, v, max, txt, bad) => h('div', { class: 'wm' }, h('span', {}, label), h('div', { class: 'wm-b' }, h('i', { style: { width: U.clamp(v / max * 100, 0, 100) + '%', background: bad ? '#b5322a' : '#6f8f3c' } })), h('b', {}, String(txt)));
  // how this army stands with every other army, nearest first; it follows the realms until it is set here
  const relations = (o, w, E, edit) => {
    const box = h('div', { class: 'war-rels' }, h('div', { class: 'form-h' }, 'Relationships')); const all = W.armies(w).filter((m) => m !== o && seen(m)).map((m) => ({ m, st: W.standing(w, o, m), d: W.dist(o, m) })).sort((a, b) => b.st.own - a.st.own || a.d - b.d);
    if (!all.length) { box.appendChild(h('p', { class: 'hint' }, 'There are no other armies on this map yet.')); return box; }
    const own = all.filter((x) => x.st.own); const LIMIT = Math.max(6, own.length), open = S.relsOpen === o.id; const name = (v) => W.STANDINGS[v];
    box.appendChild(h('p', { class: 'hint' }, own.length ? `${own.length} differ${own.length === 1 ? 's' : ''} from the realms' own relations.` : 'All follow their realms. Change one to set these two armies apart.'));
    for (const { m, st } of open ? all : all.slice(0, LIMIT)) {
      const sel = h('select', { class: st.value, 'aria-label': `How ${o.name} stands with ${m.name}` }, [['', 'As realms: ' + name(st.realm)]].concat(Object.entries(W.STANDINGS)).map(([k, t]) => h('option', { value: k, selected: k === (st.own ? st.value : '') }, t))); sel.addEventListener('change', () => edit(() => W.setPact(w, o, m, sel.value)));
      box.appendChild(h('div', { class: 'wr' + (st.own ? ' own' : '') }, h('i', { style: { background: m.color || '#8b1a1a' } }), h('button', { type: 'button', class: 'wr-name', title: 'Show on the map', onclick: () => go(m.x, m.y) }, h('b', {}, m.name), h('span', {}, m.faction || (W.homeOf(w, m) || {}).name || 'No realm')), sel,
        st.own ? h('button', { type: 'button', class: 'wr-back', title: 'Back to the realms: ' + name(st.realm), 'aria-label': `Back to the realms' relation with ${m.name}`, onclick: () => edit(() => W.setPact(w, o, m, '')) }, '↺') : null));
    }
    if (all.length > LIMIT) box.appendChild(h('button', { type: 'button', class: 'btn wr-more', onclick: () => { S.relsOpen = open ? null : o.id; UI.refreshPanel(); } }, open ? 'Show fewer' : `Show all ${all.length} armies`));
    if (own.length > 1) box.appendChild(h('button', { type: 'button', class: 'btn wr-more', onclick: () => edit(() => own.forEach((x) => W.setPact(w, o, x.m, ''))) }, 'Set all back to the realms'));
    return box;
  };
  wrap(WX, 'panel', function (base, wrapEl, o, E, head) {
    base.call(this, wrapEl, o, E, head); if (o.type !== 'army') return wrapEl; const w = E.world; const box = h('div', { class: 'war-orders' }); const edit = (f) => { E.checkpoint(); f(); app().changed(); UI.refreshPanel(); };
    box.append(h('div', { class: 'form-h' }, 'Allegiance'), S.allegianceBox(o), h('div', { class: 'form-h' }, 'Orders')); const O = o.orders || []; const b = w.war && W.battleOf(w, o), g = w.war && W.siegeOf(w, o);
    const now = b ? 'Fighting the ' + b.name : g && o.status === 'besieging' ? 'Besieging ' + ((w.settlements.find((s) => s.id === g.town) || {}).name || 'a town') : null; if (now) box.appendChild(h('p', { class: 'wo-now' }, now));
    if (O.length) { const eta = !b && !(g && o.status === 'besieging') ? W.eta(w, o) : undefined; box.appendChild(h('ol', { class: 'wo-list' }, O.map((q, i) => h('li', {}, h('span', {}, W.orderText(w, q) + (i === 0 && eta !== undefined ? ' · ' + days(eta) : '')), h('button', { type: 'button', title: 'Cancel this order', 'aria-label': 'Cancel this order', onclick: () => edit(() => W.cancel(w, o, i)) }, '✕'))))); }
    else if (!now) box.appendChild(h('p', { class: 'hint' }, 'No orders. Give it somewhere to go, then press Run on the time bar.'));
    box.appendChild(UI.buttons([{ label: 'Give orders', icon: 'direction-sign', primary: true, title: 'Then click the map, a town or an army (O)', action: () => S.startOrder(o) }, { label: 'Patrol', title: 'March back and forth between here and another place', action: () => S.startOrder(o, 'patrol') }, O.length ? { label: 'Halt', action: () => edit(() => W.halt(w, o)) } : null, { label: S.danger ? 'Hide Threat Map' : 'Threat Map', icon: 'skull-crossed-bones', title: 'Colour the map by how dangerous each place is for this army', action: S.toggleDanger }]));
    box.appendChild(UI.form(o, [{ k: 'stance', label: 'When it meets an enemy', type: 'select', get: (x) => x.stance || 'defensive', opts: [['aggressive', 'Hunt it down if the odds are good'], ['defensive', 'Fight if they meet'], ['avoid', 'Try to slip away']] }], () => app().requestRender()));
    const mor = o.morale == null ? 75 : o.morale, sup = o.supply == null ? W.CARRY : o.supply; box.appendChild(meter('Morale', mor, 100, Math.round(mor), mor < 35)); box.appendChild(meter('Food', sup, W.CARRY, Math.round(sup) + ' days', sup < 3)); box.appendChild(h('div', { class: 'wo-stats' }, `Marches ${Math.round(W.speed(o))} miles a day on roads · worth ${n0(W.strength(o))} footmen`)); if (o.record && (o.record.won || o.record.lost)) box.appendChild(h('div', { class: 'wo-stats' }, `${o.record.won} won, ${o.record.lost} lost · ${n0(o.record.killed)} enemies slain, ${n0(o.record.fallen)} fallen`));
    box.appendChild(relations(o, w, E, edit));
    const fates = (o.commanders || []).filter((c) => c.fate); for (const c of fates) box.appendChild(h('div', { class: 'wo-fate' }, h('span', {}, (c.name || 'A commander') + ': ' + c.fate), h('button', { type: 'button', class: 'btn', onclick: () => edit(() => { delete c.fate; }) }, 'Bring back')));
    const full = (o.muster || []).reduce((a, u) => a + u.count, 0); if (full > W.total(o)) box.appendChild(h('div', { class: 'wo-fate' }, h('span', {}, `At ${Math.round(W.total(o) / full * 100)}% of full strength (${n0(full)})`), h('button', { type: 'button', class: 'btn', title: 'Bring it back to full strength at once', onclick: () => edit(() => { o.units = U.deepClone(o.muster); }) }, 'Refill')));
    const first = wrapEl.querySelector('.p-head'); first.after(box); return wrapEl;
  });
  // settlements: who holds it and who defends it
  wrap(UI, 'propsPanel', function (base, E) {
    const el = base.call(this, E); const o = E && E.kind === 'world' && E.sel && E.sel.type === 'settlement' && E.getSel(); if (!o) return el; const w = E.world; const T = W.townStats(o); const names = Object.values(W.realms(w)).map((e) => e.r.name);
    const box = h('div', { class: 'war-town' }, h('div', { class: 'form-h' }, 'Allegiance & defence')); const g = (w.war && w.war.sieges.find((q) => q.town === o.id)); if (g) box.appendChild(h('p', { class: 'wo-now' }, 'Under siege by ' + W.sideName(w, g.key)));
    const own = h('input', { type: 'text', value: o.owner || '', placeholder: 'Independent', list: 'war-realms' }); own.addEventListener('change', () => { E.checkpoint(); const v = own.value.trim(); const L = MA.Leaders, l = L && o.owner && L.rulerOf(w, o.owner); if (v) { if (l && l.seat === o.id) L.nameRealm(w, l, v); o.owner = v; W.realm(w, v); } else delete o.owner; app().changed(); UI.refreshPanel(); S.refresh(true); });
    box.appendChild(h('label', { class: 'fld' }, h('span', {}, 'Belongs to'), own)); box.appendChild(h('datalist', { id: 'war-realms' }, names.map((n) => h('option', { value: n }))));
    if (o.owner) box.appendChild(UI.buttons([{ label: 'Customise this realm…', icon: 'flying-flag', action: () => MA.Leaders.openRealm(o.owner) }]));
    box.appendChild(h('p', { class: 'hint' }, (['No walls: an army can storm it at once.', 'Light walls or a palisade.', 'City walls.', 'Strong walls.', 'Mighty walls: bring siege engines, or starve it out.'][T.walls]) + ' A settlement with no realm stays out of wars until someone attacks it.'));
    box.appendChild(S.garrisonBox(o));
    const heads = el.querySelectorAll('.form'); if (heads.length) heads[0].after(box); else el.appendChild(box); return el;
  });

  // a "Give orders" button over the selected army, as settlements have "Enter Town"
  wrap(P, 'popup', function (base) { const m = !this.drag && army(); if (!m) return base.call(this); if (S.ordering || S.running) return null; const z = this.view.cam.z; const d = shift(m, z) || [0, 0]; const [sx, sy] = this.view.w2s(m.x + d[0], m.y + d[1]); return { x: sx, y: sy - WX.armySize(m, z) * z * 1.6 - 8, title: m.name, sub: n0(W.total(m)) + ' troops', button: 'Give orders ▸', action: () => S.startOrder(m) }; });

  // right-click: orders for the army that was selected, and for the army under the cursor
  if (MA.Menu) {
    let chosen = null;
    wrap(MA.Menu, 'openCanvas', function (base, ...a) { chosen = app().mode === 'world' ? army() : null; if (S.ordering) S.stopOrder(); try { return base.apply(this, a); } finally { chosen = null; } });
    wrap(MA.Menu, 'objectItems', function (base, E, type, o, locked) {
      const items = base.call(this, E, type, o, locked); if (E.kind !== 'world') return items; const w = E.world; const add = []; const m = chosen; const by = m && m.name;
      if (type === 'marker' && o.type === 'army') { if (m && m.id !== o.id) add.push({ label: 'Attack with ' + by, icon: 'crossed-swords', action: () => give(m, { kind: 'attack', target: o.id }) }); add.push({ label: 'Give orders…', icon: 'direction-sign', kbd: 'O', action: () => S.startOrder(o) }); if ((o.orders || []).length) add.push({ label: 'Halt', icon: 'camping-tent', action: () => { E.checkpoint(); W.halt(w, o); app().changed(); UI.refreshPanel(); } }); }
      if (type === 'settlement' && m) { add.push({ label: 'Garrison with ' + by, icon: 'tower-flag', action: () => give(m, { kind: 'garrison', target: o.id }) }); if (W.relation(w, W.sideOf(m), W.townSide(o)) !== 'ally') add.push({ label: 'Attack with ' + by, icon: 'siege-tower', action: () => give(m, { kind: 'siege', target: o.id }) }); }
      if (add.length) items.splice(1, 0, ...add); return items;
    });
    wrap(MA.Menu, 'groundItems', function (base, E, wx, wy) { const items = base.call(this, E, wx, wy); const m = chosen; const w = E.world; if (!m || E.kind !== 'world' || wx < 0 || wy < 0 || wx > w.W || wy > w.H) return items; const o = (kind) => ({ kind, x: +wx.toFixed(2), y: +wy.toFixed(2) }); return [{ title: m.name }, { label: 'March here', icon: 'boot-prints', action: () => give(m, o('march')) }, { label: 'Patrol to here', icon: 'direction-sign', action: () => give(m, o('patrol')) }, 'sep'].concat(items); });
  }

  // ---------------------------------------------------------------- start
  const boot = () => { if (!app()) return; hookApp(); S.build(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(window.MA);
