/* D&D Map Builder - what people say when a player character talks to them. The window is in talk-ui.js.
   MA.Talk. No internet and no AI service: every answer is put together here from who somebody is (kin.js, life.js, life-day.js),
   and from what goes on around them (events.js, war-sim.js, trade.js, links.js). All text here is our own.

   Saved data (nothing until somebody has talked)
     pc.met = { key: { a: how they feel about this character, -4..4, n: the name as it was last told, d: the hour they first met,
                       said: { topic: day }, tried: { way: hour }, open: day they were pressed on } }
     pc.learned = [{ k: key, w: topic, x: what was learned, h: hour }]     one line for each topic and person
     world.party.noHints = 1   the DM has switched hints of secrets off
     known: { name, job, life, look } on the person themselves (known.js) is ticked when they tell it
   key: as in kin.js ('settlement/person', 'L/leader'), or 'o/' + id for somebody who stands alone in a cave, a room or on the map.

   Everything goes through P.act(pc, 'talk', { k, say, roll }): what is asked and what the dice showed. The answer follows from that and
   is the same on every computer, so T.reply can be asked for first and P.act does the rest.
   Secrets: an answer never gives away a hidden side, a hidden nature or the DM's notes. A good roll earns a hint of what it is about,
   never the words the DM wrote. */
'use strict';
(function (MA) {
  const U = MA.util, P = MA.Party, Y = MA.Life, K = MA.Kin, KN = MA.Known, L = MA.Leaders, N = MA.NPCS, F = MA.Folk, W = MA.War, EV = MA.Events, SP = MA.Spawn;
  const T = MA.Talk = {}, app = () => MA.app, world = () => app() && app().world, miles = (w) => Math.max(0.05, +w.settings.milesPerCell || 5), safe = (f, no) => { try { return f(); } catch (e) { console.warn(e); return no; } };
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1), low = (t) => t.charAt(0).toLowerCase() + t.slice(1), an = (t) => (/^[aeiou]/i.test(t) ? 'an ' : 'a ') + t;
  const placeOf = (b) => { const x = F.placeName(b); return b.name && !/^the /i.test(x) && x !== F.placeName({ type: b.type }) ? x : /^the /i.test(x) ? low(x) : 'the ' + x.toLowerCase(); }; // 'the shrine', or the name on the sign
  const list = (a) => (a.length < 2 ? a[0] || '' : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]), NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'], num = (n) => NUM[n] || String(n);

  // ---------------------------------------------------------------- whom one can talk to
  const lone = (o, rec) => ({ key: 'o/' + o.id, rec, lone: true, leader: false, t: null, s: ['town', 'interior'].includes(app().mode) && app().townEd ? app().townEd.stl : null });
  const everyLone = (id) => {
    const w = world(), has = (os) => (os || []).find((o) => o.id === id && (o.kind === 'npc' || o.type === 'being')); const a = app(), first = [a.intEd && a.mode === 'interior' && a.intEd.floor && a.intEd.floor.objects, a.caveEd && a.mode === 'cave' && a.caveEd.cave && a.caveEd.cave.objects, w.markers]; for (const os of first) { const o = has(os); if (o) return o; }
    for (const k in w.caves || {}) { const o = has(w.caves[k].objects); if (o) return o; } for (const k in w.towns) for (const b of w.towns[k].objects || []) { if (b.id === id && b.kind === 'npc') return b; for (const f of (b.interior && b.interior.floors) || []) { const o = has(f.objects); if (o) return o; } } return null;
  };
  // from a token, a leader, a record or a key to the person: { key, rec, leader, t, s }, or null when there is nobody to talk to
  T.find = (q) => {
    const w = world(); if (!w || !q) return null; const G = K.graph(w); if (typeof q === 'string') { if (!q.startsWith('o/')) return G.nodes.get(q) || null; const o = everyLone(q.slice(2)); return o ? T.find(o) : null; }
    if (q.pc || q.beast || q.kind === 'beast' || q.trip && q.away) return null; if (q.from && G.nodes.has(q.from)) return G.nodes.get(q.from); if (q.leaderId) return G.nodes.get('L/' + q.leaderId) || null; if (q.type === 'being' && !q.who) return null;
    const o = SP.is(q) ? SP.who(q) : q, rec = KN.of(o); for (const n of G.nodes.values()) if (n.rec === rec) return n; if (q.kind !== 'npc' && q.type !== 'being') return null; if (N.isMonster(rec.type) && rec.type !== 'orc-head') return null; return lone(q, rec);
  };
  T.name = (n) => (n.leader ? L.fullName(n.rec) : n.rec.name || 'Somebody'); T.role = (n) => (n.leader ? safe(() => L.role(world(), n.rec), '') : n.rec.role || '');
  T.token = (n) => (n.lone ? n.rec : safe(() => Y.token(n.t || (n.s && world().towns[n.s.townId]) || null, n), n.rec) || n.rec);
  T.hours = () => Y.now(world()); const dayOf = (h) => Math.floor(h / 24);
  // where they are and what they do at this hour: { what, kind, secret, at: the building } or null
  T.now = (n) => (n.lone || !Y.on() || !n.s || !n.s.townId || n.away || n.road ? null : safe(() => { const t = n.t || world().towns[n.s.townId], x = t && Y.town(t, n.s), m = x && x.byKey.get(n.key); if (!m) return null; const p = Y.where(t, n.s, m, T.hours()), seg = p.q ? p.q.seg : Y.at(t, n.s, m, T.hours()).seg; return { what: seg.what, kind: seg.kind, secret: !!seg.secret, until: seg.b, at: p.in || p.out || null }; }, null));
  // why somebody cannot talk just now, or nothing
  T.cannot = (n) => { if (!n) return 'There is nobody here to talk to.'; if (n.rec.dead || (n.leader && L.gone(n.rec))) return n.rec.dead || /^died|dead|kill|slain/i.test(n.rec.fate || '') ? 'They are dead.' : 'They are gone.'; if (n.away || n.road) return 'They are away on a journey.'; return ''; };

  // ---------------------------------------------------------------- how they feel about the character
  const NATURE = { kind: 1, decent: 0, selfish: 0, mean: -1, cruel: -1 }, WARM = ['Cheerful', 'Talkative', 'Generous', 'Kind', 'Easy-going'], COLD = ['Short-tempered', 'Shy', 'Timid', 'Proud', 'Gloomy'];
  const lifeOf = (n) => safe(() => Y.of(n, K.graph(world())), null) || { traits: [], likes: [], dislikes: [], goal: '', nature: 'decent' };
  const met = (pc, k) => (pc.met || {})[k] || {};
  T.tie = (pc, n) => safe(() => { const S = MA.Species, a = S.forNpc(n.rec), LR = MA.LoreRules; return a ? LR.tie(LR.keyOf(a.id, a.sub), LR.keyOf(pc.species, pc.sub), n.s) : 'even'; }, 'even');
  T.mood = (pc, n) => { const l = lifeOf(n), t = T.tie(pc, n), hid = l.hides ? 1 : NATURE[l.nature] || 0; let a = hid + (l.traits.some((q) => WARM.includes(q)) ? 1 : 0) - (l.traits.some((q) => COLD.includes(q)) ? 1 : 0) + (t === 'friend' ? 1 : t === 'feud' ? -1 : 0); a = U.clamp(a, -1, 1) + (met(pc, n.key).a || 0); return U.clamp(a, -4, 4); };
  T.MOODS = [['hostile', 'Hostile'], ['cool', 'Wary'], ['even', 'Indifferent'], ['warm', 'Warming to you'], ['friend', 'Friendly']]; T.moodOf = (a) => T.MOODS[a <= -2 ? 0 : a < 0 ? 1 : a === 0 ? 2 : a === 1 ? 3 : 4];
  const pressed = (pc, n) => met(pc, n.key).open === dayOf(T.hours());

  // ---------------------------------------------------------------- words
  // what they say about their work, by trade (life.js)
  const WORK = {
    smith: ['I work the forge. Nails, hinges, ploughshares, and now and then a blade.', 'If it is iron and it is broken, it ends up on my anvil.'], shop: ['I buy, I sell, and I try to keep the first smaller than the second.', 'I keep a shop. Flour, rope, lamp oil, whatever people run out of.'], bake: ['I bake. My day starts when yours ends.', 'Bread, mostly. Pies when there is a feast.'],
    bar: ['I pour the drinks and stop the fights, in that order.', 'I keep the barrels full and the beds dry.'], guard: ['I keep the peace here. Most days that means shouting at carters.', 'I stand watch, so that other people can sleep.'], farm: ['I work the land. It never says thank you.', 'I farm. If the rain is kind, we eat well.'], mill: ['I run the mill. Everybody brings me their grain sooner or later.'],
    priest: ['I serve the temple. People bring me what they cannot carry alone.', 'I tend the shrine, and the people who come to it.'], mage: ['I study. Most of it is reading, and very little of it is fire.', 'I practise the art. Please do not touch the shelves.'], help: ['I fetch, carry and clean. Nobody sees me, and I see everything.', 'I keep a household running that would fall apart in a day.'],
    sea: ['I work on the water. It is a living, when it is not trying to kill you.', 'Boats, nets and rope. My hands will never be soft again.'], road: ['I know the roads and what waits beside them.', 'I live by the road. A week here, a week there.'], note: ['I write things down for people who cannot, or will not.', 'Ink and paper. You would be surprised what people sign.'],
    heal: ['I mend people. It is slower than breaking them.', 'Fevers, cuts and babies. I am seldom bored.'], song: ['I sing for my supper. Some nights it is a small supper.', 'I play, I sing, and I remember every tale I hear.'], labour: ['Whatever needs lifting, digging or nailing down.', 'I build and I mend. Half the roofs here are mine.'],
    keeper: ['I keep the light. Every night, whatever the weather.', 'Oil, wicks and glass. And a great many stairs.'],
    mine: ['I go down in the dark and come up with stone. Some days with something better.'], stable: ['I look after the horses. They are better company than their owners.'], noble: ['I have a house to run and a name to keep. Both cost more every year.', 'My family has lived here a long time. We are expected to do something about everything.'], ruler: ['I rule. It is mostly listening, and then being blamed.', 'I carry the crown. It is heavier than it looks.'],
    arms: ['I lead soldiers. I would rather bring them home than be sung about.'], guild: ['I keep the town in order: weights, measures, drains and tempers.', 'I sit in meetings, so that the streets do not have to.'], shady: ['This and that. Whatever comes up.', 'I take work where I find it.'], odd: ['This and that. Whatever comes up.', 'I take work where I find it.', 'A bit of everything. There is always something that needs doing.'],
  };
  // a closing remark that fits somebody's temper. Not every time
  const TAIL = {
    Patient: ['Take your time. I am in no hurry.'], 'Short-tempered': ['Is that all?', 'Now, some of us have work to do.'], 'Tight-fisted': ['And advice is free, for once.'], Curious: ['And you? What brings you this way?', 'What is it like where you come from?'], Cautious: ['But you did not hear it from me.'], Boastful: ['You will not find better for a hundred miles.', 'Ask anybody. They all know me.'], Modest: ['But there are others who could tell you more.'], Stubborn: ['And nobody will tell me otherwise.'], 'Easy-going': ['But it will all come right.'], 'Honest to a fault': ['I say it as it is.'], Sly: ['But what is that worth to you, I wonder?'],
    Cheerful: ['Fine day for it, too!', 'Ha! Listen to me go on.'], Gloomy: ['Not that it will last.', 'It will only get worse, you will see.'], Loyal: ['I stand by my own. Always have.'], Restless: ['Sometimes I want to pack a bag and just go.'], Shy: ['Sorry. I do not talk to many people.'], Talkative: ['And that reminds me of my neighbour, but that is a long story.', 'Stop me if I talk too much. Everybody does.'], 'Hard-working': ['Anyway, the work will not do itself.'], Lazy: ['But that can wait until tomorrow.'], Superstitious: ['Touch wood.', 'I saw two crows this morning. That is never good.'],
    'Level-headed': ['No use in worrying over it.'], Practical: ['That is all there is to it.'], 'Grudge-bearing': ['And I have not forgotten who was no help.'], Brave: ['I do not scare easily.'], Timid: ['Please, not so loud.'], 'Absent-minded': ['Now, what was I doing?', 'Where did I put my gloves?'], Proud: ['I trust that answers your question.'], Kind: ['Have you eaten today?', 'Mind how you go out there.'], Jealous: ['Some people have all the luck, of course.'], Witty: ['I would charge you for that, if it were worth anything.'], Pious: ['The gods willing.'], Sceptical: ['So they say. I will believe it when I see it.'], Generous: ['If you need anything, just ask.'], Romantic: ['There is a song in that somewhere.'],
  };
  const LIKE = { 'Card games': 'a few hands of cards', Dice: 'a game of dice', Singing: 'singing with the evening crowd', Dancing: 'dancing until I am out of breath', Storytelling: 'a good old story', Gossip: 'hearing what everybody is up to', Fishing: 'fishing', Gardening: 'my garden', Cooking: 'trying out a new recipe', 'Wood carving': 'carving by the fire', Needlework: 'needlework', Reading: 'reading', Stargazing: 'watching the stars', Prayer: 'a quiet prayer', Horses: 'being around horses', Swordplay: 'a bout with wooden swords', Archery: 'the bow', Bargaining: 'a good bargain', 'Long walks': 'long walks', 'Stray cats': 'feeding the stray cats', Herbs: 'gathering herbs', 'Board games': 'a long game of draughts', Music: 'the fiddle', Birds: 'watching the birds' };
  // the DM's own words are never repeated: a hint only says what kind of thing it is. From the first that fits
  const ABOUT = [[/love|marr|wife|husband|affair|lover|escape a marriage/i, 'an affair of the heart'], [/gold|coin|money|debt|owe|pay|sell|purse|skim|bribe|taking|haul|treasure/i, 'money'], [/kill|murder|blood|dead|death|poison|die[ds]?\b|slain/i, 'somebody who died'], [/brother|sister|father|mother|child|son\b|daughter|family|heir|cousin/i, 'family'], [/war|army|battle|soldier|sword|order|deserter/i, 'an old war'], [/magic|spell|curse|ritual|rite\b|god|demon|devil|relic|temple|prayer|voice/i, 'something not quite of this world'], [/name|disguise|really|false|forged|pretend|lie\b|truth|second life|other life/i, 'who they really are'], [/door|key|map|pass|buried|beneath|hid|cave|tower/i, 'a place that nobody is meant to find']];
  const SIGN = {
    thief: ['Their eyes went to your purse before they went to your face.', 'There is a set of very thin keys on their belt.'], smuggler: ['They stop talking when somebody mentions the customs or the night watch.', 'There is lamp soot on their sleeve, and it is not from any lamp in this place.'], swindler: ['Every coin they touch gets turned over twice.', 'The story changed a little the second time they told it.'],
    spy: ['They ask more than they answer, and they remember all of it.', 'They always stand where they can see the door.'], poacher: ['There is a bit of snare wire caught in the hem of their coat.', 'They know the woods better than their trade needs.'], cultist: ['There is a mark on their wrist, and they pull the sleeve over it.', 'They finished a prayer you know with words you do not.'],
  };

  // ---------------------------------------------------------------- everything an answer needs to know
  const scene = (pc, n) => {
    const w = world(), G = K.graph(w), h = T.hours(), life = lifeOf(n), s = n.s || null, a = T.mood(pc, n), t = n.t || (s && s.townId && w.towns[s.townId]) || null, b = (id) => { const o = t && id && t.objects.find((q) => q.id === id); return o && !o.hidden ? o : null; }, f = n.lone ? -1 : safe(() => K.formOf(n), -1);
    const work = b(n.rec.work), home = b(n.rec.home), side = life.side && safe(() => Y.sideExists(life.side), false) ? life.side : '', child = Y.isChild(n); return { w, G, h, day: dayOf(h), life, s, a, t, work, home, side, child, elder: Y.isElder(n), f, They: ['He', 'She'][f] || 'They', they: ['he', 'she'][f] || 'they', their: ['his', 'her'][f] || 'their', them: ['him', 'her'][f] || 'them', is: f < 0 ? 'are' : 'is', has: f < 0 ? 'have' : 'has', trade: safe(() => Y.trade(n, work && work.type), 'odd') || 'odd', open: a >= 1 || pressed(pc, n), m: met(pc, n.key), now: T.now(n), tie: T.tie(pc, n) };
  };
  const rng = (n, say, day) => U.rng(U.hashStr(`${n.key}|${say}|${day}`));
  const tail = (q, r) => { if (r() > 0.42) return ''; const ls = q.life.traits.filter((t) => TAIL[t]); return ls.length ? ' ' + r.pick(TAIL[r.pick(ls)]) : ''; };
  const spare = (x) => KN.mask(x) === x; // says no name that the players have not heard yet
  // a wish in the third person, as it is written on their page, in the first person
  const mine = (g) => { const q = String(g || '').trim(), v = [[/^wants\b/i, 'I want'], [/^hopes\b/i, 'I hope'], [/^is\b/i, 'I am'], [/^means\b/i, 'I mean'], [/^dreams\b/i, 'I dream'], [/^would like\b/i, 'I would like'], [/^needs\b/i, 'I need'], [/^plans\b/i, 'I plan'], [/^intends\b/i, 'I intend'], [/^longs\b/i, 'I long'], [/^wishes\b/i, 'I wish'], [/^tries\b/i, 'I try']].find(([re]) => re.test(q)); if (!v) return ''; return q.replace(v[0], v[1]).replace(/\bthemsel(f|ves)\b/g, 'myself').replace(/\btheir\b/g, 'my').replace(/\bthem\b/g, 'me').replace(/\bthey\b/g, 'I'); };
  const way = (a, b) => { const d = Math.atan2(b.y - a.y, b.x - a.x) * 4 / Math.PI; return ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'][((Math.round(d) % 8) + 8) % 8]; };
  const days = (d) => (d < 0.4 ? 'a few hours' : d < 0.8 ? 'half a day' : d < 1.4 ? 'a day' : `${num(Math.round(d))} days`);

  // jobs that nobody admits to
  const SHADY = /rogue|pickpocket|highwayman|thief|thug|smuggler|pirate|charlatan|quack|fence\b|spy|informant|poacher|cult|assassin|crime|stranger|debt collector/i;

  // ---------------------------------------------------------------- the answers
  /* each gets (pc, n, q: the scene, r: random numbers that are the same all day) and gives
     { t: what they say, note: what is seen or felt, not said, learn: what to write down, tick: [[key, 'name'], ...], a: change of heart, open } */
  const A = {
    hello(pc, n, q, r) {
      const hr = q.h % 24, hail = hr < 5 ? 'You are up late' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good day' : 'Good evening', again = q.m.d != null, a = q.a; let t;
      if (q.now && q.now.kind === 'sleep') return { t: a < 0 ? 'Who is there? Go away! Do you know what hour it is?' : 'Hm? What? Is something on fire?', note: `You woke ${q.them}.`, a: -1 };
      if (q.child) t = again ? r.pick(['You came back!', 'Hello again! Did you find any treasure?']) : r.pick(['Hello! Are you a real adventurer?', 'Hello. I am not meant to talk to strangers.', 'Is that a real sword?']);
      else if (again) t = a >= 2 ? r.pick([`${hail}, ${pc.name}! I was hoping to see you.`, `${pc.name}! Come, sit down a moment.`]) : a < 0 ? r.pick(['You again.', 'I thought we were done.']) : r.pick([`${hail}. ${pc.name}, was it?`, 'Back again? What can I do for you?']);
      else if (n.leader) t = a < 0 ? 'You stand before me without being sent for. Be brief.' : r.pick([`${hail}. You may speak.`, 'A new face in my hall. What brings you before me?']);
      else if (q.tie === 'feud' && a < 1) t = r.pick([`${cap(an(P.kin(pc).toLowerCase()))}, here? Say what you want.`, 'Your kind are not often welcome here. What is it?']);
      else if (q.tie === 'friend') t = `${hail}! It is always good to see ${an(P.kin(pc).toLowerCase())} here.`;
      else if (a < 0) t = r.pick(['What do you want?', 'If you are selling something, no.', 'Yes? I am busy.']); else if (a > 0) t = r.pick([`${hail}, traveller! What can I do for you?`, `${hail}! You look as if you have come a long way.`, 'Well met! Come closer, I do not bite.']); else t = r.pick([`${hail}.`, `${hail}. Can I help you?`, 'Yes? What is it?']);
      return { t };
    },
    name(pc, n, q, r) {
      const nm = T.name(n), shy = !n.leader && !q.open && (q.a < 0 || q.life.traits.some((t) => ['Sly', 'Cautious'].includes(t)) && q.a < 1); if (shy) return { t: r.pick(['My name is my own business.', 'Names are for friends. Are we friends?', 'You first. And then we will see.']), note: `${q.They} might tell you if ${q.they} liked you better.` };
      const t = q.child ? `I am ${nm}!${q.life.years ? ` I am ${num(q.life.years)}.` : ''}` : n.leader ? r.pick([`You are speaking to ${nm}.`, `I am ${nm}. I had thought that was known.`]) : r.pick([`${nm}. And you are ${pc.name}? Well met.`, `The name is ${nm}.`, `Call me ${nm.split(' ')[0]}. ${nm}, if you are writing it down.`]); return { t: t + tail(q, r), learn: `Is called ${nm}.`, tick: [[n.key, 'name'], ...(n.leader ? [[n.key, 'job']] : [])] };
    },
    job(pc, n, q, r) {
      if (q.child) return { t: r.pick(['I help at home. When they can find me.', 'I am too small for proper work. That is what I tell them.']), learn: 'Is still a child, and helps at home.', tick: [[n.key, 'job']] }; const role = T.role(n), vague = q.trade === 'shady' || SHADY.test(role), plain = !role || /^(townsperson|owner|commoner)$/i.test(role) || / of the house$/i.test(role);
      if (vague) return { t: r.pick(WORK.odd) + tail(q, r), learn: 'Does a bit of everything for a living.' }; if (q.a < -1 && !q.open) return { t: 'I mind my own work. Try it some time.' };
      const at = q.work ? placeOf(q.work) : ''; return { t: `${plain || n.leader ? '' : `${cap(role)}, that is me. `}${r.pick(WORK[q.trade] || WORK.odd)}${at && spare(at) && !n.leader ? ` You will find me at ${at}.` : ''}${tail(q, r)}`, learn: `${plain ? 'Works' : cap(role) + ','}${plain ? '' : ' works'} ${at && spare(at) ? `at ${at}` : q.s ? `in ${q.s.name}` : 'here'}.`, tick: [[n.key, 'job']] };
    },
    doing(pc, n, q, r) {
      const d = q.now; if (!d) return { t: r.pick(['Right now? Talking to you.', 'Nothing that cannot wait a moment.']) + tail(q, r) }; if (d.secret) return { t: r.pick(['Nothing much. Getting some air.', 'I could not sleep, that is all.']) }; if (d.kind === 'sleep') return { t: 'I was asleep. I would like to be asleep again.' };
      const what = low(d.what), next = d.until < 24 ? ` until about ${Y.clock(d.until)}` : ''; return { t: `${r.pick(['On my list for now:', 'Let me see. Next on the list:'])} ${what}.${next ? ` That keeps me busy${next}.` : ''}${tail(q, r)}` };
    },
    family(pc, n, q, r) {
      const at = q.home ? placeOf(q.home) : '', lives = at && spare(at) ? `I live at ${at}.` : q.home ? 'I have a home here, not far.' : ''; if (!q.open && q.a < 0) return { t: r.pick(['Leave my family out of this.', 'Why do you want to know?']), note: `${q.They} will not talk about home to somebody ${q.they} ${q.f < 0 ? 'do' : 'does'} not like.` };
      const kin = n.lone ? [] : safe(() => K.of(q.G, n), []).filter(([m]) => !(m.leader && m.rec.hidden)), of = (k) => kin.filter((m) => m[1] === k).map((m) => m[0]), gone = (m) => m.rec.dead || (m.leader && L.gone(m.rec)), tick = [], notes = [], say = [], nm = (m) => { tick.push([m.key, 'name']); return T.name(m); };
      for (const m of of('spouse').slice(0, 1)) { const wd = low(K.word(m, 'spouse')), x = nm(m); say.push(gone(m) ? `I lost my ${wd}, ${x}.` : `My ${wd} is ${x}.`); notes.push(`${gone(m) ? 'Was married' : 'Married'} to ${x}`); }
      const kids = of('child').filter((m) => !gone(m)); if (kids.length) { const x = kids.slice(0, 4).map(nm); say.push(kids.length === 1 ? `${of('spouse').length ? 'We' : 'I'} have one child, ${x[0]}.` : `${of('spouse').length ? 'We' : 'I'} have ${num(kids.length)} children${kids.length > 4 ? '. The eldest are' : ':'} ${list(x)}.`); notes.push(`${kids.length === 1 ? 'one child' : num(kids.length) + ' children'}, ${list(x)}`); }
      const up = of('parent'); if (up.length && (q.child || !kids.length)) { const live = up.filter((m) => !gone(m)); if (live.length) { const x = live.map(nm); say.push(`${live.length > 1 ? 'My parents are' : 'My ' + low(K.word(live[0], 'parent')) + ' is'} ${list(x)}.`); notes.push(`child of ${list(x)}`); } else say.push('My parents are both gone now.'); }
      const sib = of('sibling').filter((m) => !gone(m)); if (sib.length && say.length < 2) { const x = sib.slice(0, 3).map(nm); say.push(`And there is ${list(x)}. We grew up under one roof.`); notes.push(`grew up with ${list(x)}`); }
      if (!say.length) say.push(r.pick(['Family? No. Just me.', 'There is nobody left but me.', 'Not here. I got used to the quiet.'])); if (at && spare(at)) notes.unshift(`Lives at ${at}`); return { t: [lives, ...say].filter(Boolean).join(' ') + tail(q, r), learn: notes.length ? cap(notes.join('; ')) + '.' : 'Has no family here.', tick: [[n.key, 'life'], ...tick] };
    },
    likes(pc, n, q, r) {
      const a = q.life.likes.map((k) => LIKE[k] || low(k)), b = q.life.dislikes.map(low); if (!a.length) return { t: 'I hardly get a free evening.' }; return { t: `${r.pick(['Give me', 'When the work is done? For me it is', 'I am happiest with'])} ${list(a.slice(0, 2))}.${b.length ? ` What I cannot stand is ${b[0]}.` : ''}${tail(q, r)}`, learn: `Likes ${list(q.life.likes.map(low))}.${b.length ? ` Cannot stand ${list(b)}.` : ''}` };
    },
    goal(pc, n, q, r) {
      if (!q.open) return { t: r.pick(['What I want? A quiet day, and no questions.', 'We hardly know each other.', 'That is a big question from a stranger.']), note: `${q.They} might say more if ${q.they} trusted you.` }; const g = q.life.goal, t = mine(g); if (!g) return { t: 'I have what I need, I think.' };
      return { t: t ? `${r.pick(['Honestly?', 'You will laugh.', 'Since you ask:', 'I do not tell this to everybody.'])} ${t}` : `${r.pick(['Honestly?', 'Since you ask:'])} Well.`, note: t ? '' : `${q.They} ${q.f < 0 ? 'tell' : 'tells'} you: ${g}`, learn: g };
    },
    how(pc, n, q, r) {
      const s = q.s, hm = s && s.harm; if (s && s.wreck) return { t: `Look around you. ${s.name} is a ruin, and I am still here. That is all I can say.` }; if (hm && hm.v > 0.15 && hm.name) return { t: `Not well. ${cap(EV.the(hm.name))} hit us hard, and we are still picking up the pieces.`, learn: `${s.name} still suffers from ${EV.the(hm.name)}.` };
      const g = q.life.traits.includes('Gloomy'), c = q.life.traits.includes('Cheerful'); return { t: (g ? r.pick(['I am still breathing. Let us leave it there.', 'My back hurts, and it will rain.']) : c ? r.pick(['Could not be better!', 'The sun came up, and so did I. What more does one want?']) : q.elder ? r.pick(['Everything aches, but at my age that means it still works.', 'I have seen better years, and much worse ones.']) : r.pick(['Well enough. We get by.', 'No complaints. Well, a few, but nobody listens.', 'Busy, but I would rather be busy than hungry.'])) + tail(q, r) };
    },
    news(pc, n, q, r) {
      const { w, s } = q, x = [], far = (e) => (s && e.x != null ? Math.hypot(e.x - s.x, e.y - s.y) * miles(w) : 0), put = (t, l, top) => { if (t && spare(t)) x.push([t, l || t, top]); };
      if (s) for (const e of (EV.read(w).active || [])) if (!e.hid && !e.hidden && safe(() => EV.exposure(w, e, s), 0)) put(`Have you not seen? ${cap(EV.the(e.name))} has us all worried.`, `${cap(EV.the(e.name))} troubles ${s.name}.`, 1);
      const sg = s && (safe(() => W.state(w).sieges, []) || []).find((e) => e.town === s.id); if (sg) put('We are under siege! How did you even get in?', `${s.name} is under siege.`, 1);
      const tale = (ls) => (ls || []).filter((e) => !e.hid && !e.hidden && q.h - e.h < 24 * 45 && e.h <= q.h && far(e) < 160).slice(-8).reverse(); for (const e of [...tale(EV.read(w).past), ...tale(safe(() => W.state(w).log, []))].sort((a, b) => b.h - a.h).slice(0, 6)) { const d = q.day - dayOf(e.h), t = e.text.replace(/\s+$/, ''); put(`${r.pick(['They say:', 'A pedlar told me this:', 'It is all anybody talks about.'])} ${t} That was ${d < 1 ? 'today' : d < 2 ? 'yesterday' : num(d) + ' days ago'}.`, t); }
      const say = x.filter((e) => e[2])[0] || (x.length ? r.pick(x.slice(0, 3)) : null); if (!say) return { t: r.pick(['News? Here? The most exciting thing this week was a loose goat.', 'All quiet. I like it that way.', 'Nothing that would interest a traveller, I think.']) + tail(q, r) }; return { t: say[0], learn: say[1], w: 'news:' + U.hashStr(say[1]) };
    },
    town(pc, n, q, r) {
      const { w, s } = q; if (!s) return { t: 'Out here? There is only the road and the weather.' }; const folk = safe(() => MA.Trade.folk(s), 0), kind = ((MA.SETTLEMENTS[s.type] || {}).name || 'place').toLowerCase(), tick = [], say = [], notes = [`${s.name} is ${an(kind)}`]; say.push(`${s.name}? ${folk ? `There are about ${(folk >= 100 ? Math.round(folk / 50) * 50 : folk).toLocaleString('en-GB')} of us.` : 'It is home.'}`);
      const l = safe(() => L.seatedAt(w, s).find((z) => L.visible(z) && !z.hidden && !L.gone(z)), null); if (l && l !== n.rec) { say.push(`${L.fullName(l)} has the say here.`); notes.push(`${L.fullName(l)} has the say there`); tick.push(['L/' + l.id, 'name'], ['L/' + l.id, 'job']); } else if (l) say.push('And I am the one who answers for it.'); if (s.owner) { say.push(`We belong to ${s.owner}.`); notes.push(`it belongs to ${s.owner}`); }
      const m = safe(() => MA.Trade.market(w, s), null), g = m && m.sells.slice(0, 2).map((k) => low(MA.Trade.GOODS[k].name)); if (g && g.length) { say.push(`We are known for our ${list(g)}.`); notes.push(`known for its ${list(g)}`); } return { t: say.join(' ') + tail(q, r), learn: notes.join('; ') + '.', w: 'town:' + s.id, tick };
    },
    near(pc, n, q, r) {
      const { w, s } = q; if (!s) return { t: 'Follow the road. It goes somewhere, they all do.' }; const mi = miles(w), by = new Map(); for (const [id, j] of safe(() => [...MA.Links.travel(w, s)], [])) by.set(id, j.days);
      const all = w.settlements.filter((o) => o !== s && !o.hidden).map((o) => ({ o, d: by.has(o.id) ? by.get(o.id) : Math.hypot(o.x - s.x, o.y - s.y) * mi / 24 * 1.4, road: by.has(o.id) })).sort((a, b) => a.d - b.d).slice(0, 3), odd = w.markers.filter((m) => !m.hidden && m.name && !['army', 'being'].includes(m.type) && Math.hypot(m.x - s.x, m.y - s.y) * mi < 60 && spare(m.name)).sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y)).slice(0, 4), say = all.map((e) => `${e.o.name} is ${days(e.d)} to the ${way(s, e.o)}`);
      if (!say.length && !odd.length) return { t: `There is nothing near ${s.name} that I know of.` }; const m = odd.length ? r.pick(odd) : null; return { t: `${say.length ? list(say) + '.' : ''}${m ? ` And ${/^the /i.test(m.name) ? low(m.name) : m.name} lies to the ${way(s, m)}. ${r.pick(['I have never dared to go.', 'People tell stories about it.', 'You could look, if you have the time.'])}` : ''}${tail(q, r)}`.trim(), learn: `${say.length ? `From ${s.name}: ${list(say)}.` : ''}${m ? ` ${cap(m.name)} lies to the ${way(s, m)} of ${s.name}.` : ''}`.trim(), w: 'near:' + s.id + (m ? m.id : '') };
    },
    who(pc, n, q, r) {
      const { s, t } = q; if (!s || !t || !t.folk) return { t: 'You are talking to the only one around.' }; const want = ['bar', 'smith', 'priest', 'heal', 'mage', 'guard', 'guild', 'shop'], ls = []; for (const m of q.G.nodes.values()) { if (m === n || m.leader || m.t !== t || m.away || m.road || m.rec.dead || Y.isChild(m)) continue; const b = t.objects.find((o) => o.id === m.rec.work); if (!b || b.hidden || /^(townsperson|servant)$/i.test(m.rec.role || '') || SHADY.test(m.rec.role || '')) continue; const k = Y.trade(m, b.type); if (want.includes(k)) ls.push([m, b, k]); }
      const fresh = ls.filter(([m]) => !(m.rec.known || {}).name), m = (fresh.length ? fresh : ls).length ? r.pick(fresh.length ? fresh : ls) : null; if (!m) return { t: r.pick(['There is nobody I would send you to.', 'You have met the best of us already.']) };
      const nm = T.name(m[0]), role = m[0].rec.role, pl = placeOf(m[1]), WHY = { bar: 'hears everything that is said here', smith: 'can mend whatever you break', priest: 'will listen to anybody', heal: 'has patched up half the town', mage: 'knows things the rest of us would rather not', guard: 'knows who comes and goes', guild: 'knows whom to ask for anything', shop: 'sells whatever you are missing' };
      return { t: `Go and see ${nm}, the ${role.toLowerCase()} at ${pl}. ${nm.split(' ')[0]} ${WHY[m[2]]}.`, learn: `${nm} is the ${role.toLowerCase()} at ${pl}, and ${WHY[m[2]]}.`, w: 'who:' + m[0].key, tick: [[m[0].key, 'name'], [m[0].key, 'job']] };
    },
    wares(pc, n, q, r) {
      const { w, s } = q, TR = MA.Trade, m = s && safe(() => TR.market(w, s), null); if (!m || !(m.sells.length || m.needs.length)) return { t: 'Prices? The same as everywhere, and always too much.' }; const g = (k) => `${low(TR.GOODS[k].name)} for ${TR.text(m.goods[k].price)}${/^each$/.test(TR.GOODS[k].unit) ? '' : ' a ' + TR.GOODS[k].unit.replace(/^1 /, '')}`.replace(/ a (\d|sq)/, (z, d) => (d === 'sq' ? ' a square' : ' for ' + d)).replace(/ for ([^,]*?) for (\d)/, ' at $1 for $2'); const a = m.sells.slice(0, 3).map(g), b = m.needs.slice(0, 3).map((k) => low(TR.GOODS[k].name));
      return { t: `${a.length ? `We have ${list(a)}.` : ''}${b.length ? ` ${a.length ? 'But bring' : 'Bring'} us ${list(b)}, and you will sell it before you have tied up your horse.` : ''}`.trim() + tail(q, r), learn: `In ${s.name}: ${[a.length ? list(a) : '', b.length ? `${list(b)} ${b.length > 1 ? 'are' : 'is'} wanted there` : ''].filter(Boolean).join('; ')}.`, w: 'wares:' + s.id };
    },
    // with a roll
    charm(pc, n, q, r, ok) { return ok ? { t: r.pick(['Ha! You have a way with words.', 'You know, you are not what I expected.', 'It is good to talk to somebody who listens.']), note: `${q.They} ${q.f < 0 ? 'warm' : 'warms'} to you.`, a: 1 } : { t: r.pick(['Hm. If you say so.', 'You are trying very hard, are you not?', 'I have heard that one before.']), note: 'That fell flat.' }; },
    bluff(pc, n, q, r, ok) { return ok ? { t: r.pick(['Oh! Why did you not say so at once? Ask away.', 'I see. Then of course I will help.']), note: `${q.They} ${q.f < 0 ? 'believe' : 'believes'} every word, for today.`, open: 1 } : { t: r.pick(['That is not true, and we both know it.', 'Do I look as if I was born yesterday?']), note: `${q.They} saw through it.`, a: -1 }; },
    press(pc, n, q, r, ok) { return ok ? { t: r.pick(['All right, all right! What do you want to know?', 'No need for that. Ask, and then go.']), note: `${q.They} will answer you today, but will not forget it.`, open: 1, a: -1 } : { t: r.pick(['Is that meant to scare me?', 'Try that again and I will call the watch.']), note: `${q.They} ${q.f < 0 ? 'stand' : 'stands'} firm.`, a: -1 }; },
    read(pc, n, q, r, ok) {
      if (!ok) return { note: 'You cannot tell what is going on behind that face.' }; const l = q.life, no = world().party && world().party.noHints, feel = { kind: 'There is real warmth there.', decent: `${q.They} ${q.f < 0 ? 'mean' : 'means'} what ${q.they} ${q.f < 0 ? 'say' : 'says'}, as far as you can tell.`, selfish: `${q.They} ${q.f < 0 ? 'are' : 'is'} working out what you could be worth.`, mean: `There is an edge under every word.`, cruel: 'Something in those eyes makes you want to step back.' };
      const t = l.hides ? (no ? `${q.They} ${q.f < 0 ? 'seem' : 'seems'} pleasant.` : 'The smile is a good one, but it stops short of the eyes.') : feel[l.nature] || feel.decent; return { note: `${t}${l.traits.length ? ` You would call ${q.them} ${list(l.traits.slice(0, 2).map(low))}.` : ''}`, learn: `${t}${l.traits.length ? ` Seems ${list(l.traits.slice(0, 2).map(low))}.` : ''}`, w: 'read' };
    },
    secret(pc, n, q, r, ok) {
      const no = r.pick(['Hiding something? Me? No.', 'Everybody has something they keep to themselves.', 'What a strange thing to ask.']); if (world().party && world().party.noHints) return { t: no, note: 'You learn nothing new.' }; if (!ok) return { t: no, note: 'If there is more to it, you did not find out.' };
      const h = T.hint(n, r); if (!h) return { t: no, note: `You believe ${q.them}. There is nothing more to it.`, learn: 'Seems to have nothing to hide.' }; return { t: r.pick(['I... no. It is nothing. Forget it.', 'Why do you ask? Who sent you?', 'Not here. Not so loud.']), note: h.x, learn: h.x, dm: h.dm };
    },
  };
  // a hint of what somebody hides: { x: for the players, dm: what it is about, for the DM alone }, or null
  T.hint = (n, r) => { const l = lifeOf(n), o = T.token(n) || {}, notes = String((l.notes != null ? l.notes : '') || n.rec.notes || o.notes || '').trim(), side = l.side && safe(() => Y.sideExists(l.side), false) ? l.side : '', ls = []; if (side && !l.known) ls.push({ x: r.pick(SIGN[side] || ['There is more to them than they show.']), dm: `Secretly a ${Y.SIDES[side].label.toLowerCase()}` }); if (notes) { const k = ABOUT.find(([re]) => re.test(notes)); ls.push({ x: k ? `It weighs on them, whatever it is. You think it has to do with ${k[1]}.` : 'They are keeping something back, and it weighs on them.', dm: notes }); } return ls.length ? r.pick(ls) : null; };

  // ---------------------------------------------------------------- what one can say
  // [topic, what the character says, skill, about the roll]
  T.SAY = [['name', 'May I ask your name?'], ['job', 'What do you do here?'], ['how', 'How are things with you?'], ['doing', 'What are you up to?'], ['family', 'Do you have family here?'], ['likes', 'What do you do with a free evening?'], ['goal', 'What do you hope for?'], ['news', 'What is the news?'], ['town', 'Tell me about this place.'], ['near', 'What is there to see near here?'], ['who', 'Who else should I meet?'], ['wares', 'What do things cost here?']];
  T.TRY = [['charm', 'Win them over', 'persuasion', 'They like you better if it works.'], ['bluff', 'Tell them a story', 'deception', 'They answer anything today. If it fails, they trust you less.'], ['press', 'Put pressure on them', 'intimidation', 'They answer anything today, but they like you less either way.'], ['read', 'Read their face', 'insight', 'What sort of person is this?'], ['secret', 'Ask what they are hiding', 'persuasion', 'A good roll may earn a hint.']];
  T.DC = (pc, n, say) => { if (say === 'read') return lifeOf(n).hides ? 15 : 12; if (say === 'secret') return pressed(pc, n) ? 13 : 15; return n.leader ? 17 : 15; };
  // friendly people are easier to talk round, hostile ones harder (the Influence action)
  T.adv = (pc, n, say) => { if (say === 'read') return 0; const a = T.mood(pc, n); return a >= 2 ? 1 : a <= -2 ? -1 : 0; };
  // hours until the same thing can be tried again on the same person
  T.wait = (pc, n, say) => { const h = (met(pc, n.key).tried || {})[say]; return h == null || T.hours() < h ? 0 : Math.max(0, Math.ceil(24 - (T.hours() - h))); };
  T.choices = (pc, n) => { const q = scene(pc, n), shop = ['shop', 'smith', 'bake', 'bar', 'mill', 'farm', 'sea', 'guild'].includes(q.trade); return T.SAY.filter(([k]) => (k === 'wares' ? shop && !!q.s && !q.child : k === 'who' ? !!(q.t && q.t.folk) : k === 'town' || k === 'near' ? !!q.s : true)).map(([k, x]) => ({ k, x, said: (q.m.said || {})[k] != null })); };
  T.tries = (pc, n) => T.TRY.filter(([k]) => (k !== 'secret' || !(world().party && world().party.noHints)) && !(Y.isChild(n) && /^(press|bluff|secret)$/.test(k))).map(([k, x, skill, about]) => { const s = P.stats(pc).skills.find((q) => q.id === skill); return { k, x, skill: s.name, n: s.n, about }; });

  T.reply = (pc, n, say, roll) => { const q = scene(pc, n), r = rng(n, say, q.day), dc = T.DC(pc, n, say), ok = roll ? roll.crit || (!roll.fumble && roll.total >= dc) : false, out = A[say](pc, n, q, r, ok); if (roll) { out.ok = ok; out.dc = dc; } if (out.t && !roll && !['hello', 'news'].includes(say) && (q.m.said || {})[say] === q.day) out.t = r.pick(['As I said:', 'You asked me that already.', 'Again?']) + ' ' + out.t; return out; };

  // ---------------------------------------------------------------- what it changes (the only place that writes)
  const tick = ([key, part]) => { const n = T.find(key); if (!n || (n.rec.known || {})[part]) return false; n.rec.known = Object.assign({}, n.rec.known, { [part]: true }); return true; };
  const learn = (pc, k, w, x) => { const ls = (pc.learned || []).filter((e) => !(e.k === k && e.w === w)); ls.push({ k, w, x, h: Math.floor(T.hours()) }); pc.learned = ls.slice(-400); };
  P.DO.talk = (pc, d) => {
    const n = T.find(d.k); if (!n || !(d.say === 'dm' || A[d.say])) return; const h = T.hours(), day = dayOf(h), all = pc.met || (pc.met = {}), m = all[n.key] || (all[n.key] = { a: 0, d: Math.floor(h) }), first = Object.keys(all).length; if (first > 300) { const old = Object.keys(all)[0]; if (old !== n.key) delete all[old]; }
    if (d.say === 'dm') { learn(pc, n.key, 'dm:' + U.hashStr(d.x), d.x); return; } if (d.roll && T.wait(pc, n, d.say)) return; const fresh = m.said == null && d.say === 'hello'; if (fresh) delete all[n.key]; const o = T.reply(pc, n, d.say, d.roll); if (fresh) all[n.key] = m;
    if (o.a) m.a = U.clamp((m.a || 0) + o.a, -4, 4); if (o.open) m.open = day; (m.said = m.said || {})[d.say] = day; if (d.roll) (m.tried = m.tried || {})[d.say] = Math.floor(h); if (o.learn) learn(pc, n.key, o.w || d.say, o.learn); if ((o.tick || []).map(tick).some(Boolean)) KN.forget(); if ((n.rec.known || {}).name) m.n = T.name(n);
  };
  P.DO.unlearn = (pc, d) => { pc.learned = (pc.learned || []).filter((e) => !(e.k === d.k && e.w === d.w && e.h === d.h)); if (!pc.learned.length) delete pc.learned; };
  T.hints = () => !(world().party && world().party.noHints); T.setHints = (on) => { const p = world().party; if (!p) return; if (on) delete p.noHints; else p.noHints = 1; app().changed(); };

  // ---------------------------------------------------------------- who is near enough: { pc, here, where }
  T.party = (n) => { const w = world(), a = app(), town = a.mode === 'town' || a.mode === 'interior' ? a.townEd.stl : null, s = n.s || town; return P.all().map((pc) => { const t = P.tokens(pc.id)[0]; let here = false, where = 'not on the map yet'; if (t) { where = t.stl ? 'in ' + t.stl.name : 'on the road'; if (t.o.trip) where = 'on a journey'; if (s) here = t.stl ? t.stl.id === s.id : Math.hypot(t.o.x - s.x, t.o.y - s.y) < 1.5; else if (n.lone) { const m = w.markers.find((q) => 'o/' + q.id === n.key); here = m ? !t.stl && Math.hypot(t.o.x - m.x, t.o.y - m.y) * miles(w) < 10 : true; } } return { pc, here, where }; }).sort((x, y) => y.here - x.here); };
})(window.MA);
