/* D&D Map Builder - characters from older versions: a name, people, portrait and job that belong together.

   Rooms made before lore-rules.js, characters.js and folk.js can hold an elf with a human name, a "Travelling Bard" with
   no name at all, or someone who lives alone with no trade. Nothing is changed until the user says yes, the same way as
   the water in water-places.js: a settlement asks when it is opened, and 3D asks once for all of them.
   town.folkMatch = 'off' (asked, and the answer was no) or 'done'. Undo covers it (folk.js).
   Only characters the app placed and nobody has touched are considered. Owners keep their names, since buildings are
   named after them, so their people and portrait follow the name. Everyone else keeps their looks and gets a new name. */
'use strict';
(function (MA) {
  const U = MA.util, { h } = MA.dom, UI = MA.ui, N = MA.NPCS, LR = MA.LoreRules, C = MA.Characters, R = MA.NPCRules, F = MA.Folk;
  const NAMELESS = ['Travelling Bard', 'Apprentice', 'Butler'], OWN = { 'kenku-head': 'kenku', 'triton-head': 'triton' };

  const peopleOf = (o) => { if (o.species && o.species !== 'none') return LR.keyOf(o.species, o.subrace); const s = MA.Species.forNpc(o); return s ? LR.keyOf(s.id, s.sub) : 'human'; }; // without a species: the one the app shows
  const nameFits = (o, k) => {
    if (NAMELESS.includes(o.name)) return false; const own = OWN[o.type]; if (own) return C.names[own].some((ls) => ls.includes(o.name.split(' ')[0])); if (!C.names[k] && !C.mixed[k]) return true; // a species the user made: any name will do
    const n = C.readName(o.name).people; if (n === k || C.ofName(o.name).people === k) return true; if (k === 'human') return n === 'half-elf' || n === 'orc:half-orc'; return !!C.mixed[k] && C.mixed[k][0].includes(n);
  };
  const adds = (o) => { const k = peopleOf(o), face = LR.faceOf(o.type), want = C.fixedForm(o.type, o.role), is = C.readName(o.name).form; return nameFits(o, k) && (!face || face === k.split(':')[0]) && !(want !== null && is >= 0 && want !== is); };
  const alone = (b, ls) => F.HOMES.includes(b.type) && b.style !== 'ruined' && ls.length === 1 && ls[0].o.role === 'Resident';

  // who does not add up, or lives alone without a trade: [{ o, fl, b, alone }]. first: stop at the first one
  F.outdated = (t, first) => {
    const out = []; for (const b of t.objects) {
      if (b.kind !== 'building' || !b.interior) continue; const ls = F.tokens(b).filter((x) => !x.o.leaderId && !N.isMonster(x.o.type) && x.o.name);
      for (const x of ls) { x.alone = alone(b, ls); if ((x.alone || !adds(x.o)) && R.isUntouched(x.o, b)) { out.push(x); if (first) return out; } }
    }
    return out;
  };

  const FACE = { 'Master smith': 'blacksmith' };
  const plain = (o, people, form) => { const face = LR.faceOf(o.type), want = C.fixedForm(o.type, o.role); if ((face && face !== people.split(':')[0]) || (want !== null && form >= 0 && want !== form)) o.type = FACE[o.role] || 'meeple'; };
  const put = (o, people, r) => { C.setPeople(o, people, r); delete o.skin; o.color = N.color(o.type); R.stamp(o); };
  const mend = (t, s, x) => {
    const { o, b } = x, folk = t.folk, r = U.rng(U.hashStr(o.id + 'm')), was = peopleOf(o), p = folk.who[o.person]; let people;
    if (o.name === b.owner) { const who = C.ofName(o.name); people = who.people; C.keeper(o, r); plain(o, people, who.form); }
    else {
      const face = LR.faceOf(o.type), own = OWN[o.type]; // a species nobody chose was only a guess
      people = face && (!o.species || was.split(':')[0] !== face) ? face : o.species && LR.hasPeople(was) ? was : LR.pickPeople(r, s); const want = C.fixedForm(o.type, o.role), is = NAMELESS.includes(o.name) ? -1 : C.readName(o.name).form;
      if (o.name === 'Travelling Bard' && o.role === 'Entertainer') o.role = 'Bard'; o.name = F.newName(folk, r, own || people, want !== null ? want : is >= 0 ? is : r.int(0, 1));
    }
    put(o, people, r); if (!p) return; Object.assign(p, { name: o.name, type: o.type, role: o.role, species: o.species, subrace: o.subrace });
    // their family is of the same people
    for (const [q] of F.kinOf(folk, p)) {
      if (F.peopleOf(q) !== was || was === people || t.objects.some((c) => c.owner === q.name)) continue; const at = F.whereIs(t, q); if (!at || (at.o && !R.isUntouched(at.o, at.b))) continue;
      const f = C.readName(q.name).form; q.name = F.newName(folk, r, people, f < 0 ? r.int(0, 1) : f, q.name.split(' ').pop()); plain(q, people, f); C.setPeople(q, people, r); if (at.o) { F.dress(at.o, q); R.stamp(at.o); }
    }
  };
  // Puts everyone in a town right. Returns how many characters changed, and how many moved in
  F.match = (t, s) => {
    F.settle(t, s); const ls = F.outdated(t), before = F.present(t).length; let n = 0; for (const x of ls) if (x.alone) { if (F.giveFamily(t, s, x)) n++; else if (!adds(x.o)) { mend(t, s, x); n++; } } else { mend(t, s, x); n++; }
    t.folkMatch = 'done'; return { n, came: Math.max(0, F.present(t).length - before) };
  };

  // ---------------------------------------------------------------- asking first
  const TITLE = 'Match the characters to the lore?';
  const WHAT = 'Some will get a new name, look or job so that they belong together, and people who live alone get a family. Anyone you added or changed stays exactly as they are.';
  const count = (n, one, many) => (n === 1 ? '1 ' + one : n + ' ' + many);
  const report = (r) => `${count(r.n, 'character now matches', 'characters now match')} the lore${r.came ? `, and ${count(r.came, 'relative', 'relatives')} moved in` : ''}.`;
  const matchHere = (ed) => { ed.checkpoint(); const r = F.match(ed.town, ed.stl); MA.app.changed(); UI.refreshPanel(); MA.app.requestRender(); MA.dom.toast(report(r) + ' Ctrl+Z to undo.', 'info', 4000); };
  const waiting = (t) => (t && !t.folkMatch ? F.outdated(t) : []);

  const boot = () => {
    const a = MA.app, wrap = (o, k, f) => { const base = o[k]; o[k] = function (...args) { return f.call(this, base, ...args); }; };
    wrap(a, 'enterTown', async function (base, s) {
      const out = await base.call(this, s); try {
        const ed = this.townEd, t = ed.town; if (this.mode !== 'town' || ed.stl !== s) return out; const n = waiting(t).length; if (!n) return out;
        if (await MA.dom.confirm(TITLE, `${count(n, 'character', 'characters')} in ${s.name} ${n === 1 ? 'was' : 'were'} made before names, species, jobs and families followed the lore. Match them up? ${WHAT}`, 'Match them up')) { if (this.mode === 'town' && ed.town === t) matchHere(ed); } else { t.folkMatch = 'off'; this.changed(); UI.refreshPanel(); }
      } catch (e) { console.error(e); } return out;
    });
    if (MA.Explore && MA.Explore.open) wrap(MA.Explore, 'open', async function (base, w, opt) {
      try {
        const old = (w ? w.settlements : []).map((s) => [s, s.townId && w.towns[s.townId]]).map(([s, t]) => [s, t, waiting(t).length]).filter((q) => q[2]); if (old.length && !this.active) {
          const n = old.reduce((m, q) => m + q[2], 0), yes = await MA.dom.confirm(TITLE, `${count(n, 'character', 'characters')} in ${old.length === 1 ? old[0][0].name : old.length + ' settlements'} ${n === 1 ? 'was' : 'were'} made before names, species, jobs and families followed the lore. Match them up before you walk in? ${WHAT}`, 'Match them up');
          const sum = { n: 0, came: 0 }; for (const [s, t] of old) { if (!yes) { t.folkMatch = 'off'; continue; } const r = F.match(t, s); sum.n += r.n; sum.came += r.came; } a.changed(); if (yes) { UI.refreshPanel(); MA.dom.toast(report(sum)); }
        }
      } catch (e) { console.error(e); } return base.call(this, w, opt);
    });
  };
  // the way back after a "no": a button on the settlement, next to the one for the water
  const props0 = UI.propsPanel;
  UI.propsPanel = function (ed) {
    const el = props0.apply(this, arguments); try {
      if (ed && ed.kind === 'town' && ed.town && !el.classList.contains('ld-panel') && !(ed.getSel && ed.getSel()) && !(ed.multiList && ed.multiList()) && F.outdated(ed.town, true).length) {
        el.appendChild(h('div', { class: 'form-h' }, 'Characters from an older version')); el.appendChild(h('p', { class: 'hint' }, 'Some characters here have a name, species or job that don\'t belong together, or live alone.')); el.appendChild(UI.buttons([{ label: 'Match them to the lore', icon: 'meeple', action: () => matchHere(ed) }]));
      }
    } catch (e) { console.error(e); } return el;
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(window.MA);
