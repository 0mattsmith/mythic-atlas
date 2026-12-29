/* D&D Map Builder - the party: the players' own characters, the numbers worked out from their choices, dice, and their tokens.
   MA.Party. The wizard is in hero-wizard.js, the character sheet in hero-sheet.js, the rules in hero-rules.js and hero-gear.js.

   Saved data (nothing at all in a world without player characters)
     world.party = { pcs: [pc, ...] }
     pc = { id, name, player, species, sub, size, cls, bg, level, xp,
            base: { str: 15, ... } the scores before the background, up: { str: 2, dex: 1 } what the background adds,
            pick: { skills, species, skilled, expert, cantrips, spells (prepared), book, mastery, langs: [ids], feat, style, order, game,
                    cleric: { c: [2 cantrips], s: spell }, wizard: { c, s } the last two for the feats that teach magic, scholar: a skill }
            ups: { 2: { hp, up: { dex: 2 }, feat }, 3: ... } what each level after the first brought. hp: what the die showed, missing
                 when the average was taken. up and feat only at level 4. The rest of a level is in pick, or follows from the class
            items: [{ id, n, on }] and for a thing of the DM's own id 'own' with name, note, lb, cp; cp: money in copper,
            hurt: hit points lost, temp, aid: more hit points until a long rest, used: { slot, slot2, slot3, wind, dice, ... } what is spent until a rest, insp, death: [successes, failures],
            who: a character like the ones in rooms (portrait, skin, form, face), looks, story, notes }
     Everything else (hit points, armour class, bonuses) is worked out: P.stats(pc).
     The token is a spawned character (spawn.js) with pc: its id. There is never more than one token of the same character.
     Real dice or the app's dice: 'dice' in ma:prefs ('app' or 'real').

   Whatever happens to a character goes through P.act(id, what, data), so that players on other computers can use the same door
   later. P.act makes the undo step, saves, and tells the open windows. */
'use strict';
(function (MA) {
  const U = MA.util, { h, $, toast } = MA.dom, UI = MA.ui, R = MA.HeroRules, G = MA.HeroGear, S = MA.Species, SP = MA.Spawn, icon = (n) => MA.icon.svg(n);
  const P = MA.Party = {}, app = () => MA.app, world = () => app() && app().world, wrap = (o, k, f) => { const base = o[k]; o[k] = function (...a) { return f.call(this, (...b) => base.apply(this, b), ...a); }; };
  P.all = () => (world() && world().party && world().party.pcs) || []; P.get = (id) => P.all().find((p) => p.id === id) || null;

  // ---------------------------------------------------------------- the numbers
  const uniq = (a) => [...new Set(a.filter(Boolean))];
  P.feats = (pc) => uniq([(R.BACKGROUNDS[pc.bg] || {}).feat, R.speciesOf(pc.species, pc.sub).feat && (pc.pick || {}).feat, ...P.levels(pc).map((q) => q.feat)]);
  // what every level after the first brought, up to the level they have
  P.levels = (pc) => Array.from({ length: Math.max(0, (pc.level || 1) - 1) }, (_, i) => (pc.ups || {})[i + 2] || {});
  // can this class use it well?
  P.trained = (pc, q) => {
    const c = R.CLASSES[pc.cls], boss = c.order && pc.pick.order === 'protector'; if (q.type === 'weapon') return q.level === 'simple' || c.weapons === 'martial' || boss || (c.weapons === 'quick' && !!(q.p.finesse || q.p.light));
    if (q.type === 'shield') return c.armour.includes('shield'); return c.armour.includes(q.kind) || (boss && q.kind === 'heavy');
  };
  P.stats = (pc) => {
    const c = R.CLASSES[pc.cls], sp = R.speciesOf(pc.species, pc.sub), b = R.BACKGROUNDS[pc.bg], k = pc.pick, level = pc.level || 1, prof = R.prof(level), feats = P.feats(pc), at = R.at(pc.cls, level), ups = P.levels(pc), score = {}, mod = {};
    for (const [a] of R.ABILITIES) { score[a] = Math.min(20, (pc.base[a] || 10) + ((pc.up || {})[a] || 0) + ups.reduce((t, q) => t + ((q.up || {})[a] || 0), 0)); mod[a] = R.mod(score[a]); }
    const skilled = new Set([...b.skills, ...(k.skills || []), ...(sp.skill ? k.species || [] : []), ...(feats.includes('skilled') ? k.skilled || [] : [])]), expert = new Set(c.expert ? k.expert || [] : pc.cls === 'wizard' && level > 1 && k.scholar ? [k.scholar] : []);
    const skills = Object.entries(R.SKILLS).map(([id, [name, a]]) => { let n = mod[a] + (skilled.has(id) ? prof * (expert.has(id) ? 2 : 1) : 0); if (c.order && k.order === 'thaumaturge' && /^(arcana|religion)$/.test(id)) n += Math.max(1, mod.wis); return { id, name, a, n, on: skilled.has(id), expert: expert.has(id) && skilled.has(id) }; });
    const saves = {}; for (const [a] of R.ABILITIES) saves[a] = mod[a] + (c.saves.includes(a) ? prof : 0);
    const hp = Math.max(1, c.die + mod.con) + ups.reduce((t, q) => t + Math.max(1, (q.hp || c.die / 2 + 1) + mod.con), 0) + (sp.hp || 0) * level + (pc.aid || 0);
    // armour
    const worn = (pc.items || []).filter((i) => i.on).map((i) => G.get(i.id)).filter(Boolean), arm = !sp.noArmour && worn.find((q) => q.type === 'armour'), shield = worn.some((q) => q.type === 'shield') && c.armour.includes('shield'), warn = [];
    let ac = 10 + mod.dex, from = '10 + Dexterity'; if (sp.armour) { const [n, d] = sp.armour, own = n + (d === 1 ? mod.dex : d ? mod[d] : 0); if (own > ac || sp.noArmour) { ac = own; from = 'Natural armour'; } }
    if (arm) { const a = arm.ac + (arm.dex ? Math.min(arm.dex, mod.dex) : 0); if (a >= ac || !sp.armour) { ac = a; from = arm.name; } if (k.style === 'defence' && c.style) ac++; if (!P.trained(pc, arm)) warn.push(`Not trained in ${arm.name.toLowerCase()}: disadvantage on anything with Strength or Dexterity, and no spells.`); }
    if (shield) { ac += 2; from += ' + shield'; } if (sp.bonusAc) ac += sp.bonusAc; if (worn.some((q) => q.type === 'shield') && !shield) warn.push('Not trained with shields, so it does not help.');
    let speed = sp.speed; if (arm && arm.str > score.str) { speed -= 10; warn.push(`${arm.name} needs Strength ${arm.str}: 10 feet slower.`); } if (arm && arm.noisy) warn.push(`${arm.name} is noisy: disadvantage on Stealth.`);
    // attacks
    const attacks = [], hit = (q, on) => { const p = q.p, far = q.ranged, a = p.finesse ? (mod.dex > mod.str ? 'dex' : 'str') : far ? 'dex' : 'str', good = P.trained(pc, q), n = mod[a] + (good ? prof : 0) + (far && k.style === 'archery' && c.style ? 2 : 0), two = k.style === 'great' && c.style; return { id: q.id, name: q.name, icon: q.icon, n, dice: q.dice, dmg: mod[a], kind: q.kind, two: p.versatile, about: G.about(q.id), mastery: c.mastery && (k.mastery || []).includes(q.id) ? q.mastery : '', gwf: two && !far ? (p.two ? 'both' : p.versatile ? 'two' : '') : '', sneak: pc.cls === 'rogue' && !!(p.finesse || far), good }; };
    for (const id of uniq((pc.items || []).map((i) => i.id))) { const q = G.get(id); if (q && q.type === 'weapon') attacks.push(hit(q)); }
    if (sp.claw) attacks.push({ id: 'claw', name: sp.claw[0], icon: 'paw-print', n: mod[pc.species === 'dhampir' ? 'con' : 'str'] + prof, dice: sp.claw[1], dmg: mod[pc.species === 'dhampir' ? 'con' : 'str'], kind: sp.claw[2], about: `${sp.claw[1]} ${sp.claw[2].toLowerCase()}`, good: true });
    attacks.push({ id: 'fist', name: 'Unarmed strike', icon: 'hand', n: mod.str + prof, dice: '', dmg: Math.max(0, 1 + mod.str), kind: 'Bludgeoning', about: '1 + Strength', good: true });
    // spells: [{ id, by: ability, src, free: the use it spends instead of a slot }]
    const spells = [], put = (ids, by, src, more) => { for (const id of ids || []) if (R.spell(id) && !spells.some((q) => q.id === id && q.src === src)) spells.push(Object.assign({ id, by, src }, more)); }, best = ['int', 'wis', 'cha'].sort((x, y) => mod[y] - mod[x])[0];
    if (c.cast) { put(k.cantrips, c.cast.by, c.name); put(R.always(pc.cls, level), c.cast.by, c.name, { slot: 1, always: 1 }); put(k.spells, c.cast.by, c.name, { slot: 1 }); } put(sp.cantrips, best, P.kin(pc)); const born = Object.entries(sp.later || {}).filter(([l]) => level >= +l).map((q) => q[1]); for (const id of born) put([id], best, P.kin(pc), { slot: c.cast ? 1 : 0, free: 'kin-' + id });
    for (const w of ['cleric', 'wizard']) if (feats.includes('magic-' + w) && k[w]) { put(k[w].c, best, 'Feat'); put([k[w].s], best, 'Feat', { slot: c.cast ? 1 : 0, free: 'magic-' + w }); }
    const magic = (by) => ({ atk: mod[by] + prof, dc: 8 + mod[by] + prof, mod: mod[by] });
    const init = mod.dex + (feats.includes('alert') || sp.init ? prof : 0), uses = Object.assign({}, c.uses); if (at.wind) uses.wind = [uses.wind[0], at.wind]; if (pc.cls === 'fighter' && level > 1) uses.surge = ['Action surge', 1]; if (pc.cls === 'cleric' && level > 1) uses.channel = ['Channel divinity', 2]; uses.dice = [`Hit dice, d${c.die}`, level]; for (const id of born) uses['kin-' + id] = [R.spell(id).name + ' without a slot', 1]; for (const w of ['cleric', 'wizard']) if (feats.includes('magic-' + w) && k[w] && k[w].s) uses['magic-' + w] = [R.spell(k[w].s).name + ' without a slot', 1];
    const lb = (pc.items || []).reduce((t, i) => t + ((G.get(i.id) || i).lb || 0) * i.n, 0) + (pc.cp || 0) / 100 / 50;
    return { level, prof, score, mod, saves, skills, hp, now: Math.max(0, hp - (pc.hurt || 0)), ac, from, speed, init, passive: 10 + skills.find((q) => q.id === 'perception').n, attacks, spells, magic, best, slots: at.slots ? at.slots[0] : 0, slotsBy: at.slots || [], at, path: R.pathOf(pc.cls, level), sneak: at.sneak || '', multi: at.multi || 1, crit: at.crit || 20, mend: pc.cls === 'cleric' && level > 2 ? 2 : 0, uses, feats, sp, cls: c, bg: b, warn, lb, most: score.str * 15 };
  };
  P.kin = (pc) => (pc.species === 'human' ? 'Human' : S.label(pc.species, pc.sub) || 'Adventurer'); // the regions humans come from are not kinds of people
  // spell slots. Those of level 1 are counted in used.slot, the others in used.slot2 and slot3
  P.slotKey = (n) => 'slot' + (n > 1 ? n : ''); P.left = (pc, s, n) => Math.max(0, (s.slotsBy[n - 1] || 0) - ((pc.used || {})[P.slotKey(n)] || 0));
  // the smallest slot left that is good enough: its level, or 0
  P.slotFor = (pc, s, lv) => { for (let n = Math.max(1, lv || 1); n <= s.slotsBy.length; n++) if (P.left(pc, s, n)) return n; return 0; };
  P.line = (pc) => `Level ${pc.level || 1} ${P.kin(pc)} ${R.CLASSES[pc.cls].name.toLowerCase()}`;

  // ---------------------------------------------------------------- what can happen to a character
  const listeners = new Set(); P.on = (f) => { listeners.add(f); return () => listeners.delete(f); }; const tell = (id) => { for (const f of [...listeners]) try { f(id); } catch (e) { console.error(e); } };
  const refresh = () => { if (app().ed && UI.tab === 'props' && isPc(app().ed.sel && app().ed.getSel && app().ed.getSel())) UI.refreshPanel(); app().requestRender(); };
  const step = () => { const w = app().worldEd; if (w) w.checkpoint(); };
  const put = (pc, id, n, more) => { const it = pc.items.find((q) => q.id === id && !q.on && id !== 'own'); if (it) it.n += n; else pc.items.push(Object.assign({ id, n }, more)); };
  const wear = P.wear = (pc, it, on) => { const q = G.get(it.id); if (on) { for (const o of pc.items) { const z = G.get(o.id); if (o.on && z && z.type === q.type) delete o.on; } if (it.n > 1) { it.n--; pc.items.push({ id: it.id, n: 1, on: 1 }); } else it.on = 1; } else { delete it.on; const twin = pc.items.find((o) => o !== it && o.id === it.id && !o.on); if (twin) { twin.n += it.n; pc.items.splice(pc.items.indexOf(it), 1); } } };
  const DO = P.DO = { // talk.js adds to these
    // d.n below 0 hurts, above 0 heals. Temporary hit points go first
    hp(pc, d) { const s = P.stats(pc); let n = Math.round(d.n) || 0; if (n < 0) { const t = Math.min(pc.temp || 0, -n); pc.temp = (pc.temp || 0) - t; n += t; const was = s.now; pc.hurt = Math.min(s.hp, (pc.hurt || 0) - n); if (n < 0 && -n - was >= s.hp) pc.death = [0, 3]; /* a blow that big kills at once */ else if (was <= 0 && n < 0) { pc.death = [(pc.death || [0, 0])[0], Math.min(3, (pc.death || [0, 0])[1] + 1)]; } } else if (n) { pc.hurt = Math.max(0, (pc.hurt || 0) - n); delete pc.death; } if (!pc.temp) delete pc.temp; if (!pc.hurt) delete pc.hurt; },
    temp(pc, d) { pc.temp = Math.max(pc.temp || 0, Math.max(0, Math.round(d.n) || 0)); if (d.set || !pc.temp) pc.temp = Math.max(0, d.n); if (!pc.temp) delete pc.temp; },
    // spends or gives back one use: 'slot', 'slot2', 'slot3' or a key of stats.uses
    use(pc, d) { const s = P.stats(pc), sl = /^slot(\d?)$/.exec(d.key), max = sl ? s.slotsBy[(+sl[1] || 1) - 1] || 0 : (s.uses[d.key] || [0, 0])[1]; pc.used = pc.used || {}; pc.used[d.key] = U.clamp((pc.used[d.key] || 0) + (d.back ? -1 : 1), 0, max); if (!pc.used[d.key]) delete pc.used[d.key]; if (d.key === 'recovery' && !d.back) { let left = Math.ceil(s.level / 2); for (let n = Math.min(left, s.slotsBy.length); n; n--) { const k = P.slotKey(n); while (left >= n && pc.used[k]) { left -= n; if (!--pc.used[k]) delete pc.used[k]; } } } },
    // a hit die after a short rest: d.n is what it healed
    die(pc, d) { DO.use(pc, { key: 'dice' }); DO.hp(pc, { n: d.n }); },
    aid(pc, d) { pc.aid = Math.max(pc.aid || 0, d.n); },
    rest(pc, d) { if (d.long) { delete pc.hurt; delete pc.temp; delete pc.used; delete pc.death; if (pc.aid) { delete pc.aid; } if (pc.species === 'human') pc.insp = 1; } else if (pc.used) { for (const k of ['wind', 'channel']) if (pc.used[k] && !--pc.used[k]) delete pc.used[k]; delete pc.used.surge; } },
    // one level up. d: { hp, up, feat, skilled, scholar, and what is learned besides: cantrips, book, spells, mastery }
    level(pc, d) {
      const lv = (pc.level || 1) + 1, k = pc.pick; if (lv > R.MAX) return; const q = {}; if (d.hp) q.hp = d.hp; if (d.up) q.up = d.up; if (d.feat) q.feat = d.feat; pc.level = lv; if (Object.keys(q).length) (pc.ups = pc.ups || {})[lv] = q;
      for (const x of ['cantrips', 'book', 'spells', 'mastery']) if (d[x] && d[x].length) k[x] = uniq([...(k[x] || []), ...d[x]]); if (d.skilled) k.skilled = d.skilled; if (d.scholar) k.scholar = d.scholar; const no = R.always(pc.cls, lv); if (no.length) k.spells = k.spells.filter((x) => !no.includes(x));
    },
    death(pc, d) { pc.death = [U.clamp(d.good, 0, 3), U.clamp(d.bad, 0, 3)]; if (!d.good && !d.bad) delete pc.death; },
    inspire(pc, d) { if (d.on) pc.insp = 1; else delete pc.insp; },
    wear(pc, d) { const it = pc.items[d.i]; if (it) wear(pc, it, d.on); },
    // a thing of the DM's own may have a weight (lb) and a worth in copper (cp), each
    add(pc, d) { put(pc, d.id, d.n || 1, d.id === 'own' ? Object.assign({ name: d.name, note: d.note || '' }, d.lb ? { lb: d.lb } : {}, d.cp != null ? { cp: d.cp } : {}) : {}); },
    // to another character: d.i which thing, d.n how many, or d.cp money; d.to who
    give(pc, d) {
      const to = P.get(d.to); if (!to || to === pc) return; if (d.cp) { const cp = Math.min(pc.cp || 0, Math.max(0, Math.round(d.cp))); pc.cp = (pc.cp || 0) - cp; to.cp = (to.cp || 0) + cp; return; }
      const it = pc.items[d.i], n = it && Math.min(it.n, Math.max(1, Math.round(d.n || 1))); if (!n) return; it.n -= n; if (!it.n) pc.items.splice(d.i, 1); DO.add(to, Object.assign({}, it, { n }));
    },
    // drinks a potion of healing: d.n is what the dice said
    drink(pc, d) { const i = pc.items.findIndex((q) => q.id === 'potion-of-healing' && q.n > 0); if (i < 0) return; DO.count(pc, { i, n: pc.items[i].n - 1 }); DO.hp(pc, { n: d.n }); },
    count(pc, d) { const it = pc.items[d.i]; if (!it) return; it.n = Math.max(0, d.n); if (!it.n) pc.items.splice(d.i, 1); },
    money(pc, d) { pc.cp = Math.max(0, Math.round((pc.cp || 0) + d.cp)); },
    prepare(pc, d) { pc.pick.spells = d.ids; },
    edit(pc, d) { for (const k of ['name', 'player', 'looks', 'story', 'notes']) if (k in d) pc[k] = d[k]; if (d.name) { pc.who.name = d.name; sync(pc); } },
    // d.n below 0 takes experience away
    xp(pc, d) { pc.xp = Math.max(0, (pc.xp || 0) + (Math.round(d.n) || 0)); },
    change(pc, d) { const keep = { id: pc.id, items: pc.items, cp: pc.cp, xp: pc.xp || 0 }; for (const k in pc) delete pc[k]; Object.assign(pc, JSON.parse(JSON.stringify(d.pc)), keep); sync(pc); },
  };
  P.act = (id, what, data = {}) => { const pc = P.get(id); if (!pc || !DO[what]) return false; if (!data.quiet) step(); DO[what](pc, data); app().changed(); refresh(); tell(id); return true; };

  // ---------------------------------------------------------------- experience
  // what each level asks for in all, from level 1. Going up is up to the player: hero-levelup.js
  const NEED = P.NEED = [0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000, 120000, 140000, 165000, 195000, 225000, 265000, 305000, 355000], num = (n) => Number(n).toLocaleString('en-GB');
  P.xp = (pc) => { const n = pc.xp || 0, lv = pc.level || 1, to = NEED[lv], from = NEED[lv - 1] || 0; let can = lv; while (can < R.MAX && n >= NEED[can]) can++; if (lv >= R.MAX) return { n, to: 0, can, part: 1, text: `${num(n)} experience. Level ${R.MAX} is the highest for now` }; return { n, to: to || 0, can, part: to ? U.clamp((n - from) / (to - from), 0, 1) : 1, text: can > lv ? `${num(n)} experience, enough for level ${can}` : to ? `${num(n)} of ${num(to)} experience for level ${lv + 1}` : `${num(n)} experience` }; };
  // the DM gives some, or takes some away, for one character or several
  P.giveXp = async (ids) => {
    const L = ids.map(P.get).filter(Boolean); if (!L.length) return; const inp = h('input', { type: 'number', min: 1, max: 355000, step: 1, class: 'pc-xpn', 'aria-label': 'How much experience' });
    const v = await MA.dom.modal({ title: 'Experience', body: h('div', {}, h('label', { class: 'pc-xpl' }, h('span', {}, L.length > 1 ? 'For each of them' : 'For ' + L[0].name), inp), L.length > 1 ? h('p', { class: 'hint' }, L.map((p) => p.name).join(', ')) : h('p', { class: 'hint' }, P.xp(L[0]).text + '.')), buttons: [{ label: 'Cancel', value: null }, { label: 'Take away', value: -1 }, { label: 'Give', value: 1, primary: true }], onOpen: (box, close) => inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') close(1); }) });
    const n = Math.round(+inp.value); if (!v || !(n > 0)) return; step(); for (const p of L) P.act(p.id, 'xp', { n: n * v, quiet: 1 });
  };
  // after a battle the experience of the enemies who fell is shared by the characters who fought, in the same undo step as its end
  if (MA.Fight) MA.Fight.on((what, d) => {
    if (what !== 'ended' || !d.last || !(d.last.xp > 0)) return; const L = uniq(d.last.pcs || []).map(P.get).filter(Boolean), n = L.length && Math.floor(d.last.xp / L.length); if (!n) return;
    for (const p of L) P.act(p.id, 'xp', { n, quiet: 1 }); const up = L.filter((p) => P.xp(p).can > (p.level || 1)).map((p) => p.name);
    toast(`${L.map((p) => p.name).join(', ').replace(/, ([^,]*)$/, ' and $1')} ${L.length > 1 ? 'each get' : 'gets'} ${num(n)} experience.${up.length ? ' Enough for the next level: ' + up.join(', ') + '.' : ''}`, '', 5200);
  });
  P.add = (pc) => {
    const w = world(); if (!P.all().length && MA.storage.snapshot) { try { Promise.resolve(MA.storage.snapshot(w, 'Before the first player character', true)).catch(() => {}); } catch (e) { console.warn(e); } } // a copy of the world as it was
    step(); w.party = w.party || { pcs: [] }; w.party.pcs.push(pc); if (S.keepInWorld) S.keepInWorld(pc.species); app().changed(); tell(pc.id); refresh(); return pc;
  };
  P.remove = (id) => { step(); for (const t of P.tokens(id)) t.box.splice(t.box.indexOf(t.o), 1); const w = world(); w.party.pcs = P.all().filter((p) => p.id !== id); if (!w.party.pcs.length) delete w.party; const ed = app().ed; if (ed.sel && !ed.getSel()) ed.select(null); app().changed(); tell(id); UI.refreshPanel(); app().requestRender(); };

  // ---------------------------------------------------------------- the token on the map
  const isPc = P.isPc = (o) => !!(o && o.pc && P.get(o.pc)); const KNOWN = { name: true, job: true, look: true, life: true };
  P.face = (pc) => Object.assign({ known: KNOWN }, pc.who, { id: pc.id, name: pc.name, role: R.CLASSES[pc.cls].name, species: pc.species, subrace: pc.sub || '' });
  P.pic = (pc) => (MA.Faces ? MA.Faces.pic(P.face(pc)) : icon(R.CLASSES[pc.cls].icon));
  // every token of a character: { o, box: the list it is in, stl: the settlement, or none on the world map }
  P.tokens = (id) => { const w = world(), out = []; for (const m of w.markers) if (m.pc && (!id || m.pc === id)) out.push({ o: m, box: w.markers }); for (const s of w.settlements) { const t = s.townId && w.towns[s.townId]; if (t) for (const o of t.objects) if (o.pc && (!id || o.pc === id)) out.push({ o, box: t.objects, stl: s }); } return out; };
  const sync = (pc) => { for (const t of P.tokens(pc.id)) { const f = P.face(pc); t.o.name = pc.name; if (t.stl) Object.assign(t.o, f, { id: t.o.id }); else { t.o.who = f; t.o.icon = pc.who.type; } } };
  P.place = (pc, ed, x, y) => {
    const big = ed.kind === 'world'; if (!big && ed.kind !== 'town') { toast('Go to the world map or a town first.'); return; } ed.checkpoint(); for (const t of P.tokens(pc.id)) t.box.splice(t.box.indexOf(t.o), 1);
    const f = P.face(pc), o = big ? { id: U.uid('mk'), type: 'being', pc: pc.id, name: pc.name, icon: pc.who.type, x, y, notes: '', color: '#2f5f8a', hidden: false, who: f } : Object.assign({}, f, { id: U.uid('ob'), kind: 'npc', spawned: 1, pc: pc.id, x, y, w: 14, h: 14, rot: 0, hidden: false, color: '#2f5f8a' });
    (big ? ed.world.markers : ed.town.objects).push(o); if (big) ed.layers.markers = true; else if (ed.settings.layers) delete ed.settings.layers.spawned; app().changed(); ed.select({ type: big ? 'marker' : 'obj', id: o.id }); UI.setTab('props'); app().requestRender(); tell(pc.id);
  };
  P.arm = (pc) => { const ed = app().ed; if (ed.kind !== 'world' && ed.kind !== 'town') { toast('Go to the world map or a town first.'); return; } SP.hold({ label: pc.name, icon: R.CLASSES[pc.cls].icon, color: '#2f5f8a', put: (e, x, y) => P.place(pc, e, x, y) }); };
  P.find = async (pc) => {
    const t = P.tokens(pc.id)[0], a = app(); if (!t) return P.arm(pc); if (t.stl) { if (a.mode !== 'town' || a.townEd.stl !== t.stl) { await leave(a); await a.enterTown(t.stl); } } else if (a.mode !== 'world') await leave(a);
    const ed = a.ed, now = P.tokens(pc.id)[0]; if (!now) return undefined; a.animateCam(ed.view, { x: now.o.x, y: now.o.y, z: Math.max(ed.view.cam.z, t.stl ? 2.5 : 3) }, 700); ed.select({ type: t.stl ? 'obj' : 'marker', id: now.o.id }); UI.setTab('props'); return undefined;
  };
  const leave = async (a) => { for (let i = 0; i < 4 && a.mode !== 'world'; i++) { if (a.mode === 'interior') await a.exitToTown(); else if (a.mode === 'cave') await a.exitCave(); else await a.exitToWorld(); } };
  // a copy of a token would be the same person twice
  const once = () => { const seen = new Set(); let n = 0; for (const t of P.tokens()) { if (seen.has(t.o.pc)) { t.box.splice(t.box.indexOf(t.o), 1); n++; } seen.add(t.o.pc); } if (n) { const ed = app().ed; if (ed.sel && !ed.getSel()) ed.select(null); toast('A player character can only be in one place.'); app().requestRender(); } };
  if (MA.Menu) { wrap(MA.Menu, 'duplicate', function (base, ...a) { const r = base(...a); once(); return r; }); wrap(MA.Menu, 'objectItems', function (base, ed, type, o, ...a) { const items = base(ed, type, o, ...a); if (!isPc(o)) return items; const pc = P.get(o.pc); return [{ label: 'Character sheet', icon: 'scroll-quill', action: () => P.sheet(pc.id) }].concat(items.filter((i) => !/^(Duplicate|Rename)/.test(i.label || ''))); }); }
  for (const E of [MA.WorldEditor, MA.TownEditor]) for (const k of ['pasteAt', 'duplicateSel', 'duplicateMulti']) if (E.prototype[k]) wrap(E.prototype, k, function (base, ...a) { const r = base(...a); once(); return r; });

  // undo covers the party as well, on the world map
  const WE = MA.WorldEditor.prototype; wrap(WE, 'snap', function (base) { const s = base(); if (this.world.party) s.vec = s.vec.slice(0, -1) + ',"party":' + JSON.stringify(this.world.party) + '}'; return s; });
  wrap(WE, 'restore', function (base, s) { const v = JSON.parse(s.vec); if (v.party) this.world.party = v.party; else delete this.world.party; const r = base(s); tell(''); return r; });

  // ---------------------------------------------------------------- dice
  const D = MA.Dice = { log: [] }; D.real = () => MA.Prefs.get('dice') === 'real'; D.setReal = (on) => { MA.Prefs.set('dice', on ? 'real' : 'app'); tell(''); };
  const die = (n) => { const a = new Uint32Array(1), top = Math.floor(4294967296 / n) * n; do crypto.getRandomValues(a); while (a[0] >= top); return (a[0] % n) + 1; }; D.die = die;
  const parse = (t) => { const out = []; let add = 0; for (const m of String(t).replace(/\s/g, '').matchAll(/([+-]?)(\d+)(?:d(\d+))?/g)) { if (m[3]) out.push([+m[2], +m[3]]); else add += (m[1] === '-' ? -1 : 1) * +m[2]; } return { dice: out, add }; };
  const ask = (title, fields, note) => new Promise((res) => {
    let done = null; const ins = fields.map((f) => h('input', { type: 'number', min: f.min, max: f.max, inputmode: 'numeric', 'aria-label': f.label })), ok = () => { const v = ins.map((i, n) => (i.value === '' || +i.value < fields[n].min || +i.value > fields[n].max || +i.value % 1 ? null : +i.value)), bad = v.indexOf(null); if (bad >= 0) { ins[bad].focus(); ins[bad].classList.add('bad'); return null; } return v; };
    const body = h('div', { class: 'hd-ask' }, note ? h('p', {}, note) : null, h('div', { class: 'hd-ins' }, fields.map((f, i) => h('label', { class: 'fld' }, h('span', {}, `${f.label} (${f.min} to ${f.max})`), ins[i]))));
    MA.dom.modal({ title, body, buttons: [{ label: 'Cancel', value: null }], onOpen: (box, close) => { const go = () => { const v = ok(); if (v) { done = v; close(v); } }; box.querySelector('.modal-buttons').appendChild(h('button', { type: 'button', class: 'btn primary', onclick: go }, 'Use this')); for (const i of ins) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } }); } }).then(() => res(done));
  });
  D.ask = ask;
  // rolls dice such as '2d6+3'. o: { label, times2: a critical hit doubles the dice, low3: 1s and 2s count as 3 }. Answers { total, parts } or null
  D.roll = async (text, o = {}) => {
    const q = parse(text), sets = q.dice.map(([n, s]) => [o.times2 ? n * 2 : n, s]), add = q.add + (o.add || 0), parts = [];
    if (D.real() && sets.length && !o.app) { const v = await ask(o.label || 'Roll', sets.map(([n, s]) => ({ label: `${n}d${s}`, min: n, max: n * s })), `Roll ${sets.map(([n, s]) => n + 'd' + s).join(' and ')} and type what the dice add up to.${add ? ` The app adds ${R.sign(add)} itself.` : ''}${o.low3 ? ' Count each 1 or 2 as a 3.' : ''}`); if (!v) return null; parts.push(...v); }
    else for (const [n, s] of sets) for (let i = 0; i < n; i++) { const v = die(s); parts.push(o.low3 ? Math.max(3, v) : v); }
    const total = Math.max(0, parts.reduce((a, b) => a + b, 0) + add); show({ label: o.label || text, total, how: `${sets.map(([n, s]) => n + 'd' + s).join(' + ') || ''}${parts.length ? ' (' + parts.join(' + ') + ')' : ''}${add && parts.length ? ' ' + R.sign(add) : ''}`.trim(), kind: o.kind || '', more: o.more }); return { total, parts };
  };
  // a d20 with a bonus. o: { label, adv: 1 or -1, lucky, more(result): buttons for the line in the tray }
  D.d20 = async (bonus, o = {}) => {
    let two = o.adv ? 2 : 1, v; if (D.real()) { v = await ask(o.label || 'Roll a d20', Array.from({ length: two }, (_, i) => ({ label: two > 1 ? (i ? 'Second d20' : 'First d20') : 'd20', min: 1, max: 20 })), `${o.adv ? `Roll two d20s: the ${o.adv > 0 ? 'higher' : 'lower'} one counts.` : 'Roll a d20 and type what it shows.'}${bonus ? ` The app adds ${R.sign(bonus)} itself.` : ''}${o.lucky ? ' Roll a 1 again.' : ''}`); if (!v) return null; }
    else v = Array.from({ length: two }, () => { let n = die(20); if (n === 1 && o.lucky) n = die(20); return n; });
    const n = o.adv > 0 ? Math.max(...v) : o.adv < 0 ? Math.min(...v) : v[0], res = { n, total: n + bonus, crit: n === 20, fumble: n === 1 }; show({ label: o.label, total: res.total, how: `${v.length > 1 ? `${v.join(' and ')}, takes ${n}` : 'd20 shows ' + n}${bonus ? ', ' + R.sign(bonus) : ''}`, mark: res.crit ? 'crit' : res.fumble ? 'fumble' : '', more: o.more && o.more(res) }); return res;
  };
  let tray = null, gone = 0; const show = (r) => {
    D.log.unshift(r); D.log.length = Math.min(D.log.length, 30); if (!tray) { tray = h('div', { id: 'dicetray', role: 'status', 'aria-live': 'polite' }); document.body.appendChild(tray); }
    const n = h('b', {}, String(r.total)), row = h('div', { class: 'dt-row ' + (r.mark || '') }, n, h('span', {}, h('strong', {}, r.label || ''), h('small', {}, (r.mark === 'crit' ? 'A natural 20! ' : r.mark === 'fumble' ? 'A natural 1. ' : '') + r.how + (r.kind ? ', ' + r.kind.toLowerCase() : ''))), ...(r.more || []).map((m) => h('button', { type: 'button', class: 'btn', onclick: () => { m.go(); } }, m.label)), h('button', { type: 'button', class: 'dt-x', title: 'Close', 'aria-label': 'Close', onclick: () => { tray.replaceChildren(); } }, '✕'));
    tray.prepend(row); while (tray.children.length > 3) tray.lastChild.remove(); clearTimeout(gone); gone = setTimeout(() => tray.replaceChildren(), 20000);
    if (!D.real() && !matchMedia('(prefers-reduced-motion: reduce)').matches) { let i = 0; const spin = () => { if (++i > 7) { n.textContent = String(r.total); row.classList.add('in'); return; } n.textContent = String(1 + Math.floor(Math.random() * 20)); setTimeout(spin, 45); }; spin(); } else row.classList.add('in');
  };
  D.switch = () => { const box = h('div', { class: 'hd-switch', role: 'group', 'aria-label': 'Dice' }), draw = () => box.replaceChildren(...[[false, 'The app rolls'], [true, 'Real dice']].map(([v, l]) => h('button', { type: 'button', 'aria-pressed': String(D.real() === v), title: v ? 'Roll your own dice and type in what they show' : 'The app rolls the dice for you', onclick: () => { D.setReal(v); draw(); } }, l))); draw(); return box; };

  // ---------------------------------------------------------------- the panel of a token, and the list of the party
  const bar = P.bar = (s, pc) => { const k = s.now / s.hp; return h('div', { class: 'hp-bar' + (k <= 0 ? ' out' : k <= 0.5 ? ' low' : ''), title: 'Hit points' }, h('i', { style: { width: Math.round(k * 100) + '%' } }), h('span', {}, `${s.now} of ${s.hp}${pc.temp ? ` + ${pc.temp}` : ''} hit points`)); };
  const panel = (ed, o) => {
    const pc = P.get(o.pc), s = P.stats(pc), el = h('div', { class: 'pc-panel' }, h('div', { class: 'p-head' }, h('span', { class: 'p-ico face-big', html: P.pic(pc) }), h('div', {}, h('div', { class: 'p-title' }, pc.name), h('div', { class: 'p-sub' }, P.line(pc)))), bar(s, pc), h('p', { class: 'ld-line' }, `Armour class ${s.ac}, speed ${s.speed} feet${pc.player ? `, played by ${pc.player}` : ''}.`));
    el.appendChild(UI.buttons([{ label: 'Character sheet', icon: 'scroll-quill', primary: true, action: () => P.sheet(pc.id) }, { label: 'The party', icon: 'meeple', action: () => P.open() }])); if (app().dmMode) el.appendChild(UI.form(o, [{ k: 'hidden', label: 'Hidden from players (DM view only)', type: 'checkbox' }], () => app().requestRender())); el.appendChild(UI.buttons([{ label: 'Take off the map', danger: true, action: () => { ed.deleteSel(); toast(pc.name + ' is still in the party.'); } }])); return el;
  };
  let win = null; const stopList = () => { if (win) { win.off(); win = null; } };
  P.open = () => {
    if (win) return; const list = h('div', { class: 'pc-list' }), draw = () => {
      const all = P.all(), away = MA.Travel ? MA.Travel.data().trips.map((q) => q.pc).filter(Boolean) : []; list.replaceChildren(...(all.length || away.length ? all.concat(away).map((pc) => { const s = P.stats(pc), t = P.tokens(pc.id)[0]; return h('div', { class: 'pc-row' }, h('button', { type: 'button', class: 'pc-face', title: 'Character sheet', html: P.pic(pc), onclick: () => P.sheet(pc.id) }), h('div', { class: 'pc-mid' }, h('b', {}, pc.name), h('small', {}, P.line(pc) + (pc.player ? `, played by ${pc.player}` : '')), bar(s, pc), h('small', {}, away.includes(pc) || (t && t.o.trip) ? MA.Travel.say(pc.id) : t ? (t.stl ? `In ${t.stl.name}` : 'On the world map') : 'Not on the map yet')), h('div', { class: 'pc-do' }, h('button', { type: 'button', class: 'btn primary', onclick: () => P.sheet(pc.id) }, 'Sheet'), h('button', { type: 'button', class: 'btn', onclick: () => { shut(); P.find(pc); } }, t || away.includes(pc) ? 'Go to' : 'Put on the map'), away.includes(pc) ? null : h('button', { type: 'button', class: 'btn danger', title: `Remove ${pc.name}`, onclick: async () => { if (await MA.dom.confirm('Remove ' + pc.name + '?', `${pc.name} leaves the party, with everything they carry. Ctrl+Z on the world map brings them back.`, 'Remove')) P.remove(pc.id); } }, 'Remove'))); })
        : [h('div', { class: 'pcw-none' }, h('span', { html: icon('dice-twenty-faces-twenty') }), h('p', {}, 'No player characters yet. Make one, and they get a sheet and a place on your map.'))]));
    }; let shut = () => {}; const off = P.on(draw); win = { off }; draw();
    MA.dom.modal({ title: 'The party', wide: true, body: h('div', {}, list, h('div', { class: 'pc-foot' }, h('div', {}, h('span', {}, 'Dice'), D.switch()), MA.Travel ? h('button', { type: 'button', class: 'btn', onclick: () => { shut(); MA.Travel.open(); } }, 'Journeys and journal') : null, MA.Quests ? h('button', { type: 'button', class: 'btn', onclick: () => { shut(); MA.Quests.open(); } }, 'Quests') : null, P.all().length ? h('button', { type: 'button', class: 'btn', title: 'Everybody sleeps: hit points and spells come back', onclick: () => { step(); for (const pc of P.all()) P.act(pc.id, 'rest', { long: 1, quiet: 1 }); toast('The party is rested.'); } }, 'Long rest for everybody') : null, P.all().length && app().dmMode ? h('button', { type: 'button', class: 'btn', title: 'For a quest done, a clever plan, or anything else', onclick: () => P.giveXp(P.all().map((p) => p.id)) }, 'Give experience') : null)), buttons: [{ label: 'Close', value: null }, { label: 'New character', primary: true, value: 'new' }], onOpen: (box, close) => { shut = () => close(null); } }).then((v) => { stopList(); if (v === 'new') P.create(); });
  };
  P.closeList = () => { const b = [...document.querySelectorAll('.pc-list')].pop(); if (b) b.closest('.modal-back').querySelector('.modal-buttons .btn').click(); };

  const boot = () => {
    const a = app(); if (!a) return; wrap(UI, 'propsPanel', function (base, ed, ...q) { const o = ed && (ed.kind === 'world' || ed.kind === 'town') && ed.sel && !(ed.multiList && ed.multiList()) ? ed.getSel() : null; return isPc(o) ? panel(ed, o) : base(ed, ...q); });
    const b = h('button', { id: 'wb-party', type: 'button', class: 'wbtn', title: 'The party: player characters and their sheets', html: icon('dice-twenty-faces-twenty') + '<span>Party</span>', onclick: () => P.open() }), sp = $('#btn-spawn'); if (sp) sp.after(b); else UI.worldBar().append(b); a.updateTopbar();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(boot, 0)); else setTimeout(boot, 0);
  MA.Codex.add({ key: 'party', label: 'Party', note: 'Player characters and their sheets', icon: 'dice-twenty-faces-twenty', order: 5, open: () => P.open() });
  // the dice switch is in Settings too
  const Pal = MA.Palette; if (Pal && Pal.prefsSection) wrap(Pal, 'prefsSection', function (base, ...a) { const box = base(...a); try { const at = box.querySelector('.hint'), row = h('div', { class: 'fld' }, h('span', {}, 'Dice for player characters'), D.switch()); if (at) at.after(row); else box.appendChild(row); } catch (e) { console.error(e); } return box; });
})(window.MA);
