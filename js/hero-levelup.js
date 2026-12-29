/* D&D Map Builder - the window that takes a player character one level up: MA.Party.levelUp(id). Everything has a sensible choice
   already, and nothing happens before the button is pressed. The rules are in hero-levels.js, the change itself is P.act(id,
   'level', ...) in party.js. Nothing is saved here. */
'use strict';
(function (MA) {
  const { h, toast } = MA.dom, P = MA.Party, R = MA.HeroRules, G = MA.HeroGear, D = MA.Dice, sg = R.sign, NICE = { fighter: 'str', rogue: 'dex', cleric: 'wis', wizard: 'int' }, FEATS = ['alert', 'savage', 'skilled'];
  const rolled = {}; // what a hit die showed. Closing the window and opening it again does not give another try
  P.levelUp = (id) => {
    const pc = P.get(id), lv = pc ? (pc.level || 1) + 1 : 99; if (lv > R.MAX) return undefined;
    const c = R.CLASSES[pc.cls], was = P.stats(pc), at = R.at(pc.cls, lv), k = pc.pick, top = (at.slots || []).length, always = R.always(pc.cls, lv), key = `${id}:${lv}:${pc.cls}`, mean = c.die / 2 + 1, d = { up: {}, feat: '' }, picks = {}, lead = {}; // lead: what was chosen for them, shown first
    let how = rolled[key] ? 'roll' : 'mean'; const main = pc.cls === 'fighter' && was.score.dex > was.score.str ? 'dex' : NICE[pc.cls], order = [main, 'con', 'dex', 'wis', 'str', 'int', 'cha'].filter((a, i, l) => l.indexOf(a) === i && was.score[a] < 20);
    if (lv === 4) d.up = was.score[order[0]] > 18 ? { [order[0]]: 1, [order[1]]: 1 } : { [order[0]]: 2 };
    // what there is to choose: { key, n, from, first, title, note }
    const lists = () => {
      const out = [], put = (key2, n, from, first, title, note, kind) => { if (n > 0 && from.length) out.push({ key: key2, n: Math.min(n, from.length), from, first: first.concat(from), title, note, kind }); };
      if (lv === 4 && d.feat === 'skilled') { const no = new Set(was.skills.filter((q) => q.on).map((q) => q.id)); put('skilled', 3, Object.keys(R.SKILLS).filter((x) => !no.has(x)), ['perception', 'persuasion', 'survival'].filter((x) => !no.has(x)), 'Three more skills', '', 'skill'); }
      if (pc.cls === 'wizard' && lv >= 2 && !k.scholar) put('scholar', 1, R.SCHOLAR.filter((x) => was.skills.find((q) => q.id === x).on), ['arcana', 'investigation', 'history'].filter((x) => was.skills.find((q) => q.id === x).on), 'Scholar of', 'The proficiency bonus counts twice.', 'skill');
      if (at.mastery) put('mastery', at.mastery - (k.mastery || []).length, G.weapons.filter((w) => w.mastery && P.trained(pc, w) && G.offered(w.id) && !(k.mastery || []).includes(w.id)).map((w) => w.id), pc.items.map((i) => i.id).filter((x) => (G.get(x) || {}).type === 'weapon' && !(k.mastery || []).includes(x)).concat(['longsword', 'longbow', 'greataxe', 'shortsword', 'halberd']), 'One more weapon mastery', '', 'weapon');
      if (c.cast) {
        const max = R.listOf(R.SPELLS, c.cast.list, top), likes = c.cast.later.filter((x) => R.spell(x).lv <= top).sort((a, b) => R.spell(b).lv - R.spell(a).lv).concat(c.cast.spells), want = (l) => likes.filter((x) => l.includes(x)), can = R.listOf(R.CANTRIPS, c.cast.list).filter((x) => !was.spells.some((q) => q.id === x)), extra = c.order && k.order === 'thaumaturge' ? 1 : 0;
        put('cantrips', at.cantrips + extra - k.cantrips.length, can, c.cast.first.filter((x) => can.includes(x)), 'One more cantrip', 'Small spells that never run out.', 'spell');
        if (c.cast.book) {
          const free = max.filter((x) => !k.book.includes(x)), ev = free.filter((x) => R.spell(x).ev), n = lv === 3 ? 2 : lv === 5 ? 1 : 0; put('evoke', n, ev.filter((x) => lv > 3 || R.spell(x).lv < 3), want(ev), n > 1 ? 'Two evocation spells for the spellbook' : 'An evocation spell for the spellbook', 'Free, as an evoker.', 'spell');
          const rest = free.filter((x) => !(picks.evoke || []).includes(x)); put('book', 2, rest, want(rest), 'Two more spells for the spellbook', '', 'spell');
        }
        const kept = k.spells.filter((x) => !always.includes(x)), pool = (c.cast.book ? [...k.book, ...(picks.evoke || []), ...(picks.book || [])] : max).filter((x) => !kept.includes(x) && !always.includes(x)), n = at.prepared - kept.length, fresh = [...(picks.evoke || []), ...(picks.book || [])].filter((x) => pool.includes(x)).sort((a, b) => R.spell(b).lv - R.spell(a).lv);
        put('spells', n, pool, fresh.concat(want(pool)), n === 1 ? 'One more spell prepared' : `${n} more spells prepared`, 'All of them can be changed after a long rest.', 'spell');
      }
      return out;
    };
    // keeps what still fits, and fills the rest the first time a list appears
    const mend = () => {
      const seen = new Set(); for (let l; (l = lists().find((q) => !seen.has(q.key)));) { seen.add(l.key); const old = picks[l.key], have = old ? old.filter((x) => l.from.includes(x)).slice(0, l.n) : []; if (!old) for (const x of l.first) if (have.length < l.n && !have.includes(x) && l.from.includes(x)) have.push(x); picks[l.key] = have; if (!lead[l.key]) lead[l.key] = have; }
      const L = lists(); for (const q in picks) if (!L.some((l) => l.key === q)) delete picks[q]; return L;
    };
    const made = () => Object.assign({ hp: how === 'roll' ? rolled[key] || 0 : 0, up: lv === 4 && !d.feat ? d.up : null, feat: d.feat, skilled: picks.skilled, scholar: (picks.scholar || [])[0], mastery: picks.mastery, cantrips: picks.cantrips, book: [...(picks.evoke || []), ...(picks.book || [])], spells: picks.spells });
    const after = () => { const q = JSON.parse(JSON.stringify(pc)); P.DO.level(q, made()); return P.stats(q); };
    const missing = () => { if (how === 'roll' && !rolled[key]) return 'Roll the hit die first.'; if (lv === 4 && !d.feat && Object.values(d.up).reduce((a, b) => a + b, 0) !== 2) return 'Choose the abilities that get better.'; const l = lists().find((q) => (picks[q.key] || []).length < q.n); return l ? `${l.title}: ${l.n - (picks[l.key] || []).length} more to choose.` : ''; };

    const root = h('div', { class: 'lu' }), sub = (t, note) => h('div', { class: 'pcw-h' }, h('b', {}, t), note ? h('small', {}, note) : null), chip = (on, title, text, click, more) => h('button', Object.assign({ type: 'button', class: on ? 'on' : '', 'aria-pressed': String(!!on), 'data-f': title, onclick: click }, more), h('b', {}, title), text ? h('small', {}, text) : null);
    const seg = (opts) => h('div', { class: 'hd-switch' }, opts.map(([on, label, go]) => h('button', { type: 'button', 'aria-pressed': String(on), 'data-f': label, onclick: go }, label)));
    let yes = null; const draw = () => {
      const L = mend(), now = after(), box = root.closest('.modal-body') || root, y = box.scrollTop, f = document.activeElement && root.contains(document.activeElement) ? document.activeElement.dataset.f : '', row = (l, a, b) => (String(a) === String(b) ? null : h('div', {}, h('small', {}, l), h('b', {}, `${a} `, h('i', {}, 'to'), ` ${b}`))), con = was.mod.con;
      const slots = (s) => s.slotsBy.join(', '), better = R.ABILITIES.map(([a, l]) => row(l, was.score[a], now.score[a]));
      const pick = (n, cur, other) => { const x = h('select', { 'aria-label': `Which ability gets +${n}`, 'data-f': 'ab' + n + (other || '') }, R.ABILITIES.filter(([a]) => was.score[a] + n <= 20 && a !== other).map(([a, l]) => h('option', { value: a, selected: a === cur }, `${l}, ${was.score[a]}`))); x.addEventListener('change', () => { d.up = n === 2 ? { [x.value]: 2 } : { [other]: 1, [x.value]: 1 }; draw(); }); return x; }, U = Object.keys(d.up);
      root.replaceChildren(...[
        h('div', { class: 'lu-top' }, h('div', { class: 'cs-face', html: P.pic(pc) }), h('div', { class: 'lu-nums' }, [row('Hit points', was.hp, now.hp), row('Proficiency bonus', sg(was.prof), sg(now.prof)), row('Sneak attack', was.sneak, now.sneak), row(top > 1 ? 'Spell slots, by level' : 'Spell slots', slots(was), slots(now)), row('Attacks', was.multi, now.multi), row('Armour class', was.ac, now.ac), ...better].filter(Boolean))),
        sub('Hit points', `A d${c.die}, ${sg(con)} for Constitution.`), h('div', { class: 'pcw-row' }, seg([[how === 'mean', `Take the average, ${mean}`, () => { how = 'mean'; draw(); }], [how === 'roll', 'Roll for it', () => { how = 'roll'; draw(); }]]), how === 'roll' ? (rolled[key] ? h('span', {}, `Rolled ${rolled[key]}.`) : h('button', { type: 'button', class: 'btn primary', 'data-f': 'die', onclick: async () => { const r = await D.roll('1d' + c.die, { label: 'Hit points' }); if (r) rolled[key] = r.total; draw(); } }, `Roll a d${c.die}`)) : null),
        lv === 3 ? sub('Their path: ' + R.PATHS[pc.cls][0], R.PATHS[pc.cls][1]) : null, sub('New at this level'), h('div', { class: 'lu-new' }, R.gains(pc.cls, lv).map(([n, t]) => h('p', {}, h('b', {}, n + '. '), t)), top > was.slotsBy.length ? h('p', {}, h('b', {}, `Level ${top} spells. `), 'Smaller spells can also be cast with a bigger slot, and many get stronger.') : null, c.cast && lv === 5 ? h('p', {}, h('b', {}, 'Stronger cantrips. '), 'Cantrips that hurt roll twice as many dice.') : null, was.prof !== now.prof ? h('p', {}, h('b', {}, 'Proficiency bonus. '), `Goes from ${sg(was.prof)} to ${sg(now.prof)}, for attacks, trained skills and saving throws.`) : null),
        ...(lv === 4 ? [sub('Better abilities, or a feat'), h('div', { class: 'pcw-row' }, seg([[!d.feat && U.length === 1, 'One by 2', () => { d.feat = ''; const a = [U[0], ...order].find((x) => x && was.score[x] <= 18); d.up = a ? { [a]: 2 } : {}; draw(); }], [!d.feat && U.length === 2, 'Two by 1', () => { d.feat = ''; const a = U[0] || order[0]; d.up = { [a]: 1, [order.find((x) => x !== a)]: 1 }; draw(); }], [!!d.feat, 'A feat', () => { d.feat = FEATS.find((x) => !was.feats.includes(x)); draw(); }]]), d.feat ? null : U.length === 2 ? [pick(1, U[0], U[1]), pick(1, U[1], U[0])] : pick(2, U[0])),
          d.feat ? h('div', { class: 'pcw-chips tall' }, FEATS.filter((x) => !was.feats.includes(x)).map((x) => chip(d.feat === x, R.FEATS[x][0], R.FEATS[x][1], () => { d.feat = x; draw(); }))) : null] : []),
        ...L.flatMap((l) => { const have = picks[l.key], full = have.length >= l.n, name = (x) => (l.kind === 'spell' ? R.spell(x).name : l.kind === 'weapon' ? G.get(x).name : R.SKILLS[x][0]), text = (x) => (l.kind === 'spell' ? (R.spell(x).lv ? `Level ${R.spell(x).lv}. ` : '') + R.spell(x).text : l.kind === 'weapon' ? `${G.get(x).mastery}: ${G.MASTERY[G.get(x).mastery]}` : ''), from = l.kind === 'spell' ? l.from.slice().sort((a, b) => (R.spell(b).lv || 0) - (R.spell(a).lv || 0)) : l.from.slice(); from.sort((a, b) => lead[l.key].includes(b) - lead[l.key].includes(a));
          return [sub(l.title, `${have.length} of ${l.n} chosen. ${l.note || ''}`), h('div', { class: 'pcw-chips' + (l.kind === 'skill' ? '' : ' tall few') , 'data-k': l.key }, from.map((x) => { const on = have.includes(x); return chip(on, name(x), text(x), () => { picks[l.key] = on ? have.filter((q) => q !== x) : l.n === 1 ? [x] : have.concat(x); if (l.key === 'evoke' || l.key === 'book') { const gone = picks.spells; if (on && gone) picks.spells = gone.filter((q) => q !== x); } draw(); }, { disabled: !on && full && l.n > 1, 'data-f': l.key + x }); }))]; }),
        missing() ? h('p', { class: 'pcw-miss' }, missing()) : null,
      ].flat(2).filter(Boolean)); box.scrollTop = y; for (const el of root.querySelectorAll('.few')) el.scrollTop = scroll[el.dataset.k] || 0; if (f) { const e = root.querySelector(`[data-f="${CSS.escape(f)}"]`); if (e) e.focus({ preventScroll: true }); } if (yes) { const m = missing(); yes.disabled = !!m; yes.title = m; }
    };
    const scroll = {}; root.addEventListener('scroll', (e) => { const n = e.target.dataset && e.target.dataset.k; if (n) scroll[n] = e.target.scrollTop; }, true); draw();
    return MA.dom.modal({ title: `${pc.name} goes up to level ${lv}`, wide: true, body: root, buttons: [{ label: 'Not now', value: null }, { label: `Go up to level ${lv}`, primary: true, value: 1 }], onOpen: (box) => { box.classList.add('lu-modal'); yes = box.querySelector('.modal-buttons .primary'); draw(); } }).then((v) => {
      const q = P.get(id); if (!v || !q || (q.level || 1) !== lv - 1 || missing()) return; P.act(id, 'level', made()); delete rolled[key]; const more = P.xp(q).can > lv; toast(`${q.name} is now level ${lv}.${more ? ' There is enough experience for another one.' : ''}`, '', 5200);
    });
  };
})(window.MA);
