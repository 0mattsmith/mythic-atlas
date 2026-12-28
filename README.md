# D&D Map Builder — Fantasy Map Maker

A fully interactive fantasy map maker for D&D and other tabletop campaigns. Build a whole world, found towns on it, then walk into any town and any building to design it in detail.

## How to run (Windows)

No installation, no internet and no build step needed.

1. Double-click **`Start Map Builder.bat`**, or just double-click **`index.html`**.
2. It opens in your default browser. Chrome or Edge is recommended (Firefox works too).

Your work autosaves inside that browser (IndexedDB). To move a world between computers or browsers, or to keep a backup, use **Save → Download a backup** (a `.dndmap` file) and later **Load**, or **Save → Save to a file on this computer** to keep a file updated automatically.

Optional: if you prefer to serve it over http, run `npx serve .` in this folder and open the address it prints.

## Map Wizard (draw your own world)

Press **New > Map Wizard**. Five steps:

1. **The Realm**: name, map size (or your own width and height) and any of the six map styles. Unfinished maps are kept in the browser, and are offered here so you can carry on.
2. **Draw the Land**: land and sea brushes, lasso shapes, an island stamp, a mirror mode for symmetrical lands, 18 terrain brushes, rivers, streams, roads and trails with a choice of surface, and borders. You can also start from a random shape, or load a picture to trace. Undo with Ctrl+Z.
3. **Shape & Climate**: coastline roughness, climate, natural biomes and relief, extra rivers, and a live illustrated preview.
4. **Places & Names**: click to add settlements, kingdom and sea names, and landmarks. Drag to move, drag the gold handle to resize, pick any of 300 icons and your own colours, and choose which kingdom a settlement belongs to. Undo with Ctrl+Z.
5. **Forge the World**: optional extra settlements, linked roads with bridges, realms with capitals and rulers, names, and which peoples exist. The finished map is shown as you choose, and what you see is what opens in the editor, fully editable.

## Prebuilt Maps

Press **New > Prebuilt Maps** to start from one of 8 ready-made worlds: The Kingdom of Valdren, The Shattered Isles, Hrimfell the Frozen North, The Sands of Qadir, The Twin Crowns, Emberfall, The Verdant Reach and Ardan the Great Land.

Each one is fully named: realms, seas, mountain ranges, forests, deserts and marshes, every settlement with a line of lore, a crowned capital, themed landmarks (dragon lairs, tombs, wrecks, portals…) and the main cities' towns already built.

- **Open** loads it as your own saved copy, ready to edit.
- **Customise** opens it in the Map Wizard so you can reshape the coast, repaint terrain and move, rename or restyle every place before forging it.

The maps are generated from fixed seeds in `js/presets.js`, so they are identical every time. Gallery thumbnails live in `assets/presets/`.

## The three levels

| Level | How to get there | What you can do |
|---|---|---|
| **World Map Editor** | Opens first | Paint 18 terrain types, draw and reshape coastlines (land/sea brushes, raise/lower, smooth, roughen, islands, archipelagos, bays, peninsulas, beaches, cliffs), rivers, roads, trails, kingdom borders, labels, location markers and settlements. |
| **Town Editor** | Double-click a settlement (or select it → **Enter Town**) | Place, move, rotate, resize and delete 32 building types; draw roads, rivers, walls, palisades, fences and hedges; districts, lakes, plazas and woodland; trees and decorations; points of interest and hidden locations. Click any building to record its name, type, description, owner, NPCs, services, quests & secrets and notes. |
| **Building View** | Double-click a building (or select it → **Open Interior**) | Multiple floors, interior walls, 34 furniture pieces, NPC tokens with descriptions and secret notes, and important objects / treasure. |
| **Explore inside** | Open a building, cave, dungeon or mine, then **Explore inside** | See the place in 3D. *Walk around* with a character seen from above, or *Click through* moody eye-level scenes. Settings > App preferences > *Exploring interiors* picks one style or both. Part of the main app, no add-on needed |

Towns stay linked to their settlement on the world map; everything is saved together in the world.

## The globe

Press **Globe** in the top bar (or the planet's name at the start of the breadcrumb) to see your maps on their planet.

- **Spin and zoom**: drag to spin, scroll to zoom. **Spin** keeps it turning, **Even light / Day & night** adds a sun with a time-of-day slider, and settlements light up on the night side.
- **Your maps are placed for you** the first time you open the globe, at their true size (from each map's miles per cell). Click a map to select it, then drag it, turn it or resize it, or lock it in place. Double-click to open it. The planet's own coast bends to meet the edges of your maps.
- **Chart a new map**: right-click unexplored land or sea. The new map is cut from the planet's coast, hills and climate at that spot, and is a normal editable map.
- **Several planets**: living, ocean, jungle, desert, frozen, volcanic, shadow, an uncharted ocean, or the real Earth, each with its own continents, climate, size, moons, rings, lore and secrets. Real-country maps go to their true places on Earth.
- **Save all** downloads every planet with every map in one `.dndmap` file; **Load** opens it again and never overwrites maps you already have. **Picture** downloads a PNG. Hidden places never show on the globe.
- Existing worlds and project files work as before; nothing in them changes.

## Explore in 3D

3D Explore and the 3D Workshop are optional add-ons. Install each one from **Settings > Add-ons** (the cog in the top bar) and the app reloads with it; **Remove** takes it away again. Removing an add-on never deletes anything you made with it: it all stays saved in your worlds for when you install it again.

Press **Explore 3D** in the top bar (or **Explore in 3D** on any settlement) to walk around your world as a D&D hero. Everything on the map is turned into a 3D landscape: terrain types and heights become hills, valleys, mountains with snow caps, deserts, swamps, forests and volcanoes; rivers are carved into valleys with waterfalls; lakes, seas, roads, trails and bridges are placed where you drew them; every settlement is built from its town plan (huts, cottages, taverns, temples, towers, castles, walls and gates, harbours and farms); dungeon markers become caves you can enter, with treasure inside.

- Pick a hero (Fighter, Barbarian, Wizard, Rogue or Ranger), give them a name and choose where to begin, including "where I left off".
- Controls: `WASD` move · `Shift` sprint · `Space` jump (in the air: glider) · `E` interact, knock on doors and walk inside (owners may turn you away; residents, stairs and floors come from the Building View plan) · `R` building details · left click / `F` attack or cast · `Q` roll · `Ctrl`/`C` in water: dive · `G` fly mode (no-clip) · `M` world map and fast travel · `V` first/third person · `N` skip 3 hours · `1` `2` `3` emotes · `Esc` menu.
- Rivers flow fast down slopes and lie calm on the flat, with waterfalls where they run down mountains or over cliffs. Dive under to find fish, water weed, reeds and lily pads.
- Building style in the pause menu: Classic, or **Medieval Village** (Quaternius modular houses with tiled roofs, timber frames, stone walls and chimneys). Move speed is in the menu too.
- Day and night cycle, discovery of places, compass, minimap, building info panels with your notes, sound effects.
- Graphics presets Low / Medium / High / Ultra in the pause menu; it lowers itself automatically if things get slow. Needs a browser with WebGL 2 (any recent Chrome, Edge or Firefox).

## Other features

- Random world generation (continent, several continents, supercontinent, islands, archipelago; land coverage, climate, seed) with rivers, lakes, settlements, roads and kingdom/sea names.
- Random town generation matched to the settlement type (villages, farms, towns, cities, walled cities, castles, ports, mines, ruins), with pre-written lore for taverns, smithies, temples and more.
- Undo / redo, mouse-wheel zoom, drag to pan, smooth animated transitions, minimap, square or hex grid, measuring tool (miles + travel days on the world map, feet and 5 ft squares in towns), layers, search, drag-and-drop from the toolbars.
- Parchment or colourful map styles with fully customisable colours, day/night view, and DM view vs player view (hides secret locations).
- Multiple worlds, rename/duplicate/delete, PNG and PDF export of any map, editable project files.

## Building towns, caves, armies and crossings

- **New towns start empty.** The first time you enter a settlement you choose its type and size (Tiny to Huge). Tick **Fill it with buildings automatically** for a generated layout, or leave it unticked and pick only the extras you want: roads, market & stalls, tavern, temple, river, sea coast, walls, farms, trees, districts. **Rebuild / generate town…** in the town panel opens the same choices.
- **Reroll only a part:** pick **Reroll** under **Tools**, on the world map or in a town. Drag round the part you don't like, or click a mountain range, forest, lake, coast or street, tick what may change, and press **Reroll this area** (or Enter). **Roll again** gives another version, **Put it back** returns to where you began, and Ctrl+Z works too. Switch to **Keep** to mark the parts you love in green, then press **Reroll everything else**. Anything you made, moved, renamed, painted or locked stays. Maps made before this tool can't tell your work from the app's, so all their places and roads stay unless you tick **Replace those too**.
- **Draw the outline of a town:** tick **Draw the outline and main streets myself** when you build a town, or use **Draw the Settlement** in the town toolbar at any time. Drag around the edge, draw the main streets, then press **Fill with buildings**: side streets, shops, homes and gardens go in around your streets, with a wall, farms or named districts if you tick them. Filling again gives a new layout and keeps everything you placed or changed yourself.
- **Markets:** a Market section in the town toolbar with market squares, stalls (pick the awning colour), produce, carts and livestock pens.
- **Characters:** 56 portraits in six groups (townsfolk, peoples, nobility & faith, soldiers & adventurers, shady folk, monsters). Every new character gets a random name, role, personality and secret; **Re-roll** gives a new one.
- **Cave view:** Cave, Dungeon / Cave and Dragon Lair markers can be entered like towns (double-click, or **Enter Cave**). Start from solid rock and dig with the brushes, or generate caverns with optional lakes, lava, chasms, crystals, creatures, a bandit camp and treasure. The walls are drawn as weathered rock with bays, ledges, cracks and fallen stones, and Explore inside follows the same walls. Press N for torchlight.
- **Armies:** muster a Kingdom Host, Elven Warband, Dwarven Legion, Orc Horde, Undead Legion, Mercenaries, Barbarians or a custom army. Set the name, allegiance, banner, status, troops (40 D&D troop types) and commanders.
- **War simulation:** the bar at the top right of the world map runs time. Select an army, press **Give orders** (O) and click the map, a town or another army; Shift+click adds more stops. Press **Run** (P) and armies march along roads and over terrain, cross rivers slowly without a bridge, sail from harbours, eat supplies, fight enemies they meet, besiege towns, rout, rally and refill in their own towns. **War** opens the log and the realms: who is at war with whom, and which realms run themselves. **Customise** under **Realms** gives a realm a territory you can resize, restyle, hide or remove; it can fit itself around the realm's settlements as they change hands. *Set up a war for me* shares the settlements between realms and musters their armies. The rules are in `js/war-sim.js`, the interface in `js/war-ui.js`.
- **River travel:** armies take to boats on any river deep enough for them, faster downstream than up. They board quickly at a riverside settlement or dock and slowly elsewhere. Armies over 4,000 strong or with siege engines need deeper water, and fords stop them. The route preview shows boat stretches in blue.
- **Garrisons and allegiance:** founding a settlement opens a small card where you set its garrison, or untick it for none; change or remove it later under **Garrison** in the settlement's panel. Dropping in an army opens a card for the realm it fights for and the settlement it belongs to, both optional. The **Spawn** button has an Armies tab too.
- **Relationships:** armies follow their realms, but under **Relationships** in an army's panel you can set how it stands with any other army: allied, friendly, neutral, hostile or at war. Marches, battles and the Threat Map follow it, and the arrow beside it goes back to the realms' relation.
- **Threat Map:** select an army and press **Threat Map** to colour the map for it: green is safe, then yellow, orange and red, and dark red is land it is banished from. The whole realm of an enemy army is dangerous: red around the army and the settlement it belongs to, fading to dark orange further away. Point at a place to see why. Realms banish each other under **War**, **Realms**; a banished army is hunted while it stands on that realm's land.
- **Lore:** the **Lore** button sets the rules of each world: which peoples, jobs, creatures and ranks exist, how common each people is in every kind of settlement, and who has a feud with whom. Everyone the app makes follows it, with names, faces, jobs and personalities that belong together.
- **World booklet:** the **Booklet** button opens the whole world as a book: realms, settlements, people, wilds, waters and a timeline. Click any name or text to change it, and the world changes with it. **Print or PDF** makes a DM copy with secrets or a player copy without them, on A4, Letter, A5 or as a folded booklet, with contents and an index.
- **Names in lore are links:** mention a town, person or realm in any note and its name becomes a link. Rename it and every mention follows. A name that could mean two things is left alone.
- **Settings:** the cog in the top bar opens Settings in its own window, with the settings of the open map, settlement, building or cave listed first and those of the app below. Drag it by its title to see the map behind it while you change colours.
- **Real settlements when zoomed in:** tick it under Settings, App preferences (off by default). Zoom in close on the world map and a settlement shows its own buildings, streets and walls from above, with its badge and name just over it. You can also zoom in further than usual. A click there selects the settlement and a double-click opens it. The sea, lakes and rivers are the map's own, so they always line up. Exports and prints stay as they were.
- **Icon size:** select anything with an icon on the world map and drag Icon size in its sidebar, or change all icons at once with Size of all icons in the sidebar of the world. The icon of a coastal or harbour settlement stands on the shoreline. Move the icon (in the sidebar of a settlement, or right-click it) lets you drag only the icon, anywhere inside the boundary of the settlement; Put it back returns it to its usual place.
- **Vistas:** any settlement can have a vista, a painting with the wax seal of its realm, made from its own buildings, walls, water, roads and the land around it. It is on the settlement's side panel and on its page in the booklet, on screen and in print, and **Update Vista** paints it again when the settlement has changed. Under Settings, App preferences, you can have the vistas of all settlements and realms painted automatically. This is off at first, and each world can have its own choice under This World. **Another view** shows it from another side and **Save picture** keeps it as a file. Hidden places are never painted.
- **Vistas of everything else:** every realm has one as well, seen from high above its capital. Select anything on the map or in a town (a bay, a river, a cave, a mine, a dungeon, an army, an animal, a building) and press **Create Vista** in the side panel. With nothing selected the button paints the whole map. When the place changes later, **Update Vista** paints it again.
- **Timeline:** founding dates, reigns, wars and your own events in one history inside the booklet. **Suggest missing dates** fills the gaps, and events can be secret.
- **Handbook characters:** druids, sorcerers, clerics, scribes, sailors, veterans, gladiators, archmages, crime lords, cult leaders and more (25 in all), each with their own portrait and personality. Soldiers staff the barracks, acolytes the temple and apprentice mages the wizard tower. Cult leaders, crime lords, spymasters and other hidden folk never turn up in public by themselves, and sailors keep to the coast.
- **Codex:** the **Codex** menu in the top bar holds everything that manages a world's people and lore: the booklet, People, Species, Lore, Realms and Leaders. Its names are all at the top of `js/codex.js`, and other files add entries with `MA.Codex.add`.
- **Characters:** **People** in the Codex menu opens everybody in the world. Change who they are (job, home, personality, interests, nature, and a hidden side that only the DM view shows), build their family tree, across settlements and with rulers too, and see or change what they do through the day.
- **Daily life:** in a settlement or a building, the time bar runs time or shows another hour. People walk to work, eat, meet friends and sleep, on the plan, in the rooms and in 3D rooms. **Daily life** on the bar turns it off.
- **Who's here now:** select a settlement in DM view and press the amber question mark above it. It lists everybody there at that hour: residents and what they are doing, visitors, characters you placed, soldiers and animals. Click someone to open their page or go to them. Tick people and press **Remove** to take them out of the settlement, alone or with their family. Ctrl+Z brings them back.
- **NPC manager:** **Codex > People > Who turns up where** decides who may turn up in taverns, shops, temples and homes, by character or by role. Torturers, assassins, cultists and monsters stay out unless you invite them. You can always place anyone by hand. **Select all** and **Deselect all** tick or clear the whole list.
- **Who lives here:** every settlement has its own switches in its panel. **People live here** makes it habitable or empty (ruins, abandoned villages and ghost towns start empty), **Travellers can be found here** decides whether strangers turn up, and **People can pass through** sends journeys and travellers round it. Its own **NPC manager** picks which species and characters are allowed in that one settlement, and how common each species is. Anyone already there is only replaced or moved when you say so.
- **One home or building:** select a building and open its own **NPC manager** to choose who may live there or turn up, out of the species and characters its settlement allows. A tick means allowed. You are asked before anyone living there is replaced.
- **Families and workplaces:** homes hold whole families, and people have a home, a trade and relatives. Select a building to see who lives and works there, or a character to see their home, work and family, and click any of them to go there. You can change where someone lives or works and add or remove relatives. Characters you have changed are never replaced. Settlements from an older version ask first, when you open them, whether to match their characters to the lore.
- **Events:** the **Events** button at the bottom of the map (also in the Codex menu) makes things happen: storms, floods, droughts, fires, earthquakes, plagues, bird flu, sick fish, raids, dragons, festivals, royal weddings, and small ones such as a burglary in one house or a wolf in one field. Start one yourself, or tick **Let events happen by themselves**. Every kind has a list of consequences and follow-up events you can change, and you can make your own kinds. Who is to blame comes from the world's own people and lore, and a secret culprit is named only to the DM.
- **Animals:** **Codex > Animals** holds 117 kinds of wild animals, river and swamp creatures and sea life and 38 breeds of farm animals, from brown bears, dire wolves, alligators, hippos and great white sharks to highland cattle and sheepdogs. Say how common each one is, change where it lives, or make your own. New worlds fill themselves by terrain and lore; older worlds stay as they are until you press **Bring animals to this world**. While time runs, packs roam, hunt, go hungry and come for the livestock. Bird flu and cattle plague kill real herds, and a place that loses its herds has less food. Every farm shows its animals in the town plan. Right-click the map for **Add animals here**.
- **Farms:** 28 kinds of farm, from grain, orchards and vineyards to cattle, pigs, sheep, goats, horses, camels, poultry, bees and fish ponds, and fantasy ones such as hippogriffs, spider silk and giant mushrooms. Found a whole community of one kind with **Farming Communities** on the world map: it starts with one farm. **Open Fields** and **Open Pasture** start with none, so you choose every farm yourself. Or place single farms in a town from **Farms**. **Any other animal…** makes a farm for whatever you like, from alligators and bears to griffons and animals of your own. Each has its own icon, fields, text and what it gives in a year. The panel of a settlement lists its farms one by one with a total, and **Add a farm** adds more, up to what a settlement of its size has room for. While time runs, herds grow until the farm is full. Breeding males, kept in a pen of their own, set the pace. **Which animals it may keep** lists what is allowed on a farm and what is kept out, for one farm or for every farm of its kind.
- **Trade:** every settlement has a **Market** in its panel: its treasury, what it sells and needs, and what each thing costs there in D&D coins. It follows from its farms, herds, mines, land, season, events and how far goods have to travel. **Codex > Trade** has the price list (standard D&D prices), all goods of every settlement, and a converter for the five coins. The DM can change any price or treasury, and ↺ hands it back to the market. Players see prices but not treasuries.
- **Caravans:** the **Trade** button on the bottom bar starts trade in a world. Caravans then follow the real roads, rivers and sea routes as the days pass, and settlements earn from them. Two modes, to switch at any time: **Runs by itself**, or **DM in charge**, where new routes, prices, tolls and robberies wait for a yes. Click a caravan to hold it, turn it back or have it robbed. Beasts, storms and closed roads stop caravans, and beasts lead to a **bounty** that the nearest settlement pays.
- **How busy trade is:** trade is **Quiet** unless you choose **Normal** or **Busy** in the DM tab: a few caravans, little news, and no auctions or land sales by themselves.
- **The DM's hand in trade:** the **DM** tab of the Trade panel lets the DM send a caravan, cause a shortage or plenty, give or take gold, and forbid trade between towns or realms. A list of everything trade does lets the DM tick **I decide**, **Ask me** or **Automatic** for each part. A caravan's load, price, guards and arrival can be changed on its card.
- **Wars, events and trade:** enemies stop trading, sieges close a town, hostile armies stop or seize caravans, and war makes iron, food and horses dearer. Every event changes prices or treasuries, for better or worse, and the DM can edit how. A lost caravan leaves a town short, and it offers a bounty for help. **What moves its prices** in a settlement's Market lists it all.
- **Spending the treasury:** a settlement can buy a better armoury, more guards, guard training, archers, a night watch, a road patrol, better ploughs, new farms and more farm land. Settlements also do it by themselves, or ask first when the DM is in charge.
- **Breeding animals and auctions:** bulls, rams, boars, stallions and more, each with its own strengths and flaws. Towns bid against each other at auctions, and the DM can bid for one or pick the winner. They can also hire an animal for a season, hire out their own, or sell it. One on its way home can be stolen.
- **Land and sub-towns:** the app asks once, before the first sale in a world, whether towns may buy land by themselves; **Trade > Auctions** has a tick for it. The ruler of a realm sells land now and then, and the towns of the realm bid for it in **Trade > Auctions**. The DM can sell any spot with a right-click on the map, and may let other realms bid. Its price follows from its size and what is on it: a coast, harbour, river, forest, fertile soil, stone or a road raise it, a mine most of all (by how rich it is), and a dungeon can go either way until its monsters are cleared; bogs, barren ground, beasts, a volcano or war lower it. A town pays more for what it lacks. **Why it costs this** shows the DM all of it, and land can hide something nobody knows about, such as a cave, ore or a tomb. The DM can choose it or leave it to chance; it is not in the price, comes to light months later and raises what the land is worth. Large settlements with empty land can unearth something too (the event **Something unearthed**), more often the more empty land they have. Land beside the winner gives it room for more farms and new houses. Land further away becomes a **sub-town** with its own name and a steward, sharing its parent's treasury and leader. Select either one to see both ringed and joined by a line. Its gold and goods go by road in a weekly convoy, which can be robbed or cut off by war. A forgotten sub-town can break away, an enemy can take it, and a town short of gold sells one. The rules are in `js/trade-land.js` and `js/trade-finds.js`.
- **Spawn:** the **Spawn** button on the bar at the bottom puts anybody on the world map or in a town: characters by job, every species and subrace (yours too), animals, monsters, and people who already live in your world. Click the map and then Spawn, or pick somebody first and then click the map. Hold Shift to place more than one, or say how many. Right-click the map for **Spawn here**. Select an animal or a monster and choose **Where it can roam**: draw round an area, a forest for example, or start from a circle or a box, and it wanders inside as time passes.
- **Ruin and new beginnings:** a long storm cuts what a settlement brings in, and the worst leave it flooded or destroyed, on the map, in its plan and in 3D. Families flee together, each to its own refuge. Some light a campfire in the wild, and with time running that camp grows step by step into a town. Place one yourself with **Wild Camp**. Everything can be undone, and the app asks before anyone dies.
- **Realm manager:** **Realms** in the Codex menu lists every realm and creates new ones, with no ruler, settlement or army needed. Give a realm its name, colour, capital, settlements, ruler and court, land and borders, armies, relations and lore. The code is in `js/realms.js`.
- **Realistic faces:** every built-in species, from humans and dragonborn to tabaxi and owlin, has a painted portrait of their own in rooms, caves, panels, lists and the Characters window, and the species builder shows them as realistic figures. A character's face follows from their species, heritage, age and job, and it stays the same. People are dressed for their work, from cooks' caps and smiths' aprons to guards' helmets. Children, creatures and species you drew yourself keep their icons for now. Faces are painted on this computer the first time they are seen (js/faces.js, js/figures/).
- **What the players know:** portraits on the plans show a name only while you point at them, and a click opens the rest. In Player view, a name and every other detail reads ??? until the DM ticks it under *What the players know* (in a character's panel, the Characters window or a leader's page). Unknown names are also covered in lists, searches and the player booklet. Secrets are never shown in Player view (`js/known.js`).
- **Royalty and leaders:** give a settlement a king or queen, jarl, warchief, lich lord, mayor or a whole court, and give an army its general. Pick a rank in the left toolbar and click a settlement, army or building, or use **Rulers & leaders** in a settlement's panel. Each leader has a title, species, personality, realm, capital, family, heir, home and fate, lives in a real building in the town (with a crown in 3D), and **Leaders** in the top bar lists them all by realm. Leaders rule no land until you press **Give them land to rule**. A ruler and their realm share one boundary; other leaders have their own. It shows while they are selected (click their crown), or always if you tick that. Drag its nodes, Shift+drag to resize evenly, or use the sliders, pick the border, fill and colour, and add or remove settlements. The rules are in `js/leaders.js`, the interface in `js/leaders-ui.js`, the land in `js/leaders-land.js`.
- **Bridges, fords & docks:** with the Select tool, click where a road or trail crosses a river (dashed red circle) to add a bridge or ford, on the world map and in towns. Docks come as jetty, pier or large harbour, with ships moored. All resize and turn in the panel.

### Settlement types
Besides village, town, city, castle, port, mining and ruins, you can pick a hamlet, fishing village, lake town, pirate cove, harbour city, market town, caravanserai, monastery, wizard enclave, frontier fort, logging camp, elven glade, dwarven hold, halfling shire, nomad camp, flooded village, abandoned village or ghost town. Coastal types start with a shoreline, jetties and boats when auto-fill is on.

## Working faster and safer

- **Right-click anything** on the map for its menu: open it, rename, duplicate, hide it from players, lock it, move it to a layer or delete it. Right-click empty ground to found a settlement, add a marker or label, or measure from there. Right-drag still pans. Text boxes get a Cut / Copy / Paste menu; the browser's own menu is switched off.
- **Quick search (`Ctrl+K`)** finds every place, building, owner, character, object, street and district in the whole world (inside every town and building) plus the tools of the current editor, and jumps straight there. **Quick commands** (typed actions such as "export png" or "snapshots", or type `>` to list them) can be switched on under **Settings → App preferences**; they are off by default.
- **Locking**: any object can be *position locked* (it can be selected and edited, but not moved, rotated, resized or deleted) or *selection locked* (it cannot be selected; hovering it shows a dashed outline with an unlock button and a pencil to edit it without unlocking). Lock from the right-click menu, the object's properties, or the Layers tab.
- **Layers tab**: every layer group can be shown or hidden (Alt+click shows only that one), locked and faded, and expanded to list everything on it. Make your own layers (for example "Session 4 events"), move things onto them, and hide or lock them together. Interiors have layers too.
- **Lore & secrets** on every object: lore is what players may learn; secrets only appear in DM view.
- **Safer saving** (the **Save ▾** menu): snapshots are kept automatically every 10 minutes while you work and before big changes, and can be restored or opened as a copy; **Save to a file on this computer** (Chrome / Edge) keeps a `.dndmap` file updated on every save; **Download a backup**; and **Recover a deleted world** (deleted worlds are kept as snapshots). The app also asks the browser not to clear its storage, and reminds you to keep a backup.
- **`.dndmap` project files**: the app's own file type (JSON inside). Older `.atlas.json` files still load. Drop a project file onto the map to open it.
- **First-run tour**: shows where everything is; replay it from Help or Settings.

## Cartography

- **Sharp at any zoom**: zoom in past the resolution of the world map and the part you are looking at is re-drawn at that zoom (coasts gain fine detail, mountains, forests and ripples stay crisp). Tiles appear a moment after you stop zooming.
- **Turn any name**: select a label, settlement, marker, building, district, road or river and pick **Across**, **Down**, **Up**, **Stacked**, **Uphill** or **Downhill**, or set any **Angle**. Road and river names can also **Follow** the line and slide along it. Right-click works too (**Text direction**), and with several things selected it turns them all.
- **Outline and shadow of names**: every name picks a quiet outline from the map behind it, and kingdom, region and sea names a soft glow too. Select a name to choose your own **Outline colour**, **Thickness**, **Shadow colour**, **Softness** and **Distance**, or **None**; **Use for all** copies it to every name of that kind. Settings > **Names adapt to the map behind them** turns the automatic part off for a world.
- **Curved labels**: use **Curve** to arch or bow a name along a smooth arc.
- **Names follow their line**: river and road names are written along the river or road. Settlement names move beside, above or below their icon to stay out of each other's way; when it is crowded, the smallest places drop their names until you zoom in.
- **Rivers** are drawn as smooth, tapered ribbons with a gentle meander.
- **Map furniture** (Settings → Map furniture): border style (double, single, ornate with corners, chart bars), scale bar, title cartouche with a subtitle, and a legend that lists what is on your map. Each can be placed in any corner and is included in PNG and PDF exports.
- **Map styles**: Traditional Parchment, Colourful Fantasy, Ink & Wash, Monochrome Sketch, Sea Chart (with rhumb lines) and Old Vellum. Switch with the style button in the top bar or under Settings.
- **Zoom**: click the magnifying glass at the bottom left of the map to roll the zoom slider out, and again to roll it up. Its dotted handle moves it, like the bottom bar's.
- **Clock**: the red hourglass at the end of the bottom bar opens the time controls: play, speed, skip a day, and back to Day 1. It glows and turns while time runs.
- **Bottom bars**: drag the dotted handle on the left of a bar to move it anywhere on the map. Drag one beside the other until both glow, and let go to join them. The arrow at the end of a bar folds it down to icons. Right-click a bar to join, split or fold it, to put it back, or to **Dock to top bar**, which turns it into a drop-down menu there. **Return to map** brings it back.
- **World settings**: click the name of your world at the top left of the map (the one with the cog) to open the world's own sidebar.
- **Seasons**: the season button at the bottom of the map names the season, and hovering over it (or clicking it) offers the other three. Your terrain is never changed. Winter brings snow (none in deserts), frozen rivers and lakes and slow roads; spring brings mud and flooded fords. Travel times, boats and armies follow the season. Settings has the amount of snow, and switches for ice and floods. Town plans and Explore 3D follow the season too: snowy roofs, bare or coloured trees, and in 3D you can walk on the ice.

## Editing

- **Select several things**: Shift+click to add or remove, Shift+drag on empty ground for a box, `Ctrl+A` for everything. Drag any of them to move them together; `Del` deletes them; right-click for group, lock, hide and delete.
- **Groups**: `Ctrl+G` groups the selection, `Ctrl+Shift+G` ungroups. Clicking any member picks up the whole group; Alt+click picks just one.
- **Copy and paste**: `Ctrl+C`, `Ctrl+X`, `Ctrl+V` (pastes at the cursor, or right-click → Paste here) and `Ctrl+D`, for one object or a whole selection. Settlements bring their towns with them.
- **Move gizmo**: a selected object shows a red arrow (moves only left-right), a green arrow (only up-down) and a blue square (free). It shows the distance as you drag.
- **Handles always work**: the rotate, resize and point handles of the selected object work whatever tool is active, with their own cursors.
- **Finer control**: rotating is in 1° steps (hold Shift for 15°), hold Alt while dragging to ignore grid snapping, and Alt+arrow keys nudge by a quarter step.
- **Points on lines and shapes**: right-click a point to delete it or split the line there; right-click a selected line to add a point.
- **Fill bucket**: with a terrain brush, press `F` (or use the Brush / Fill bucket buttons) and click a region to fill every touching cell of that terrain. Right-click → "Fill this area" works too.
- **Cursors** are drawn in the app's own ink-and-gold style.

## Keyboard shortcuts

`Ctrl+Z` undo · `Ctrl+Y` redo · `Ctrl+S` save · `Ctrl+K` quick search · `V` select · `H` pan · `M` measure · `L` label · `E` erase · `G` grid · `N` day/night · `R` rotate · `Ctrl+D` duplicate · `Del` delete · `[` `]` brush size · `0` fit · `Esc` back to the Select tool. Press `?` in the app for the full list.

## Project layout

- `index.html` — the app
- `css/` — styles (fonts are embedded in `fonts.css`)
- `js/` — `world-*` (world map), `town*` (town editor and generator), `interior.js` (building view), `room-plans.js` (room layouts for new interiors), `ores.js` (what a mine holds, and its sections), `cave-look.js` (how the rock and floor of caves look), `cave-layouts.js` (ready-made mines, caves and dungeons), `cave-finds.js` (what else is found in them), `mineshafts.js` (abandoned mineshafts a cave leads to), `rooms.js` + `rooms/` (exploring interiors, loaded when first used), `scene.js` (shared editor for towns/interiors), `storage.js` (saving, PNG/PDF), `ui.js` and `app.js` (interface), `explore/` (3D explore mode), `vendor/three.min.js` (Three.js)
- `assets/3d/` — source 3D models; `tools/build-explore-assets.js` packs them into `js/explore/assets.js`

See `CREDITS.md` for icon, font and 3D model licences.

## Publishing to GitHub Pages

`push.ps1` commits this folder and publishes it with the GitHub CLI (`gh`, signed in with `gh auth login`):

```powershell
.\push.ps1 "What changed"            # commit and push
.\push.ps1 "What changed" --bump     # also bump the version (1.0.0 -> 1.0.1) and tag it
```

`--minor` and `--major` bump those parts instead. On the first run it creates a public `mythic-atlas` repository (`--repo <name>` picks another name) and switches on GitHub Pages. It then prints the site address, which takes a minute or two to update after each push. If PowerShell blocks scripts, run `powershell -ExecutionPolicy Bypass -File .\push.ps1 "message" --bump`.
