# D&D Map Builder — Fantasy Map Maker

A fully interactive fantasy map maker for D&D and other tabletop campaigns. Build a whole world, found towns on it, then walk into any town and any building to design it in detail.

## How to run (Windows)

No installation, no internet and no build step needed.

1. Double-click **`Start Map Builder.bat`**, or just double-click **`index.html`**.
2. It opens in your default browser. Chrome or Edge is recommended (Firefox works too).

Your work autosaves inside that browser (IndexedDB). To move a world between computers or browsers, or to keep a backup, use **Export → Project file** and later **Load**.

Optional: if you prefer to serve it over http, run `npx serve .` in this folder and open the address it prints.

## Map Wizard (draw your own world)

Press **Map Wizard** in the top bar (or choose it in **New**). Five steps:

1. **The Realm**: name, map size and style (parchment or colourful).
2. **Draw the Land**: land and sea brushes, lasso shapes, an island stamp, a mirror mode for symmetrical lands, 18 terrain brushes, rivers, roads, trails and borders. You can also start from a random shape, or load a picture to trace. Undo with Ctrl+Z.
3. **Shape & Climate**: coastline roughness, climate, natural biomes and relief, extra rivers, and a live illustrated preview.
4. **Places & Names**: click to add settlements, kingdom and sea names, and landmarks. Drag to move, drag the gold handle to resize, and pick any of 300 icons and your own colours.
5. **Forge the World**: optional extra settlements, roads and names. The world then opens in the editor, fully editable.

## Prebuilt Maps

Press **Prebuilt Maps** in the top bar (or pick it in the New World dialog) to start from one of 8 ready-made worlds: The Kingdom of Valdren, The Shattered Isles, Hrimfell the Frozen North, The Sands of Qadir, The Twin Crowns, Emberfall, The Verdant Reach and Ardan the Great Land.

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

Towns stay linked to their settlement on the world map; everything is saved together in the world.

## Other features

- Random world generation (continent, several continents, supercontinent, islands, archipelago; land coverage, climate, seed) with rivers, lakes, settlements, roads and kingdom/sea names.
- Random town generation matched to the settlement type (villages, farms, towns, cities, walled cities, castles, ports, mines, ruins), with pre-written lore for taverns, smithies, temples and more.
- Undo / redo, mouse-wheel zoom, drag to pan, smooth animated transitions, minimap, square or hex grid, measuring tool (miles + travel days on the world map, feet and 5 ft squares in towns), layers, search, drag-and-drop from the toolbars.
- Parchment or colourful map styles with fully customisable colours, day/night view, and DM view vs player view (hides secret locations).
- Multiple worlds, rename/duplicate/delete, PNG and PDF export of any map, editable project files.

## Keyboard shortcuts

`Ctrl+Z` undo · `Ctrl+Y` redo · `Ctrl+S` save · `V` select · `H` pan · `M` measure · `L` label · `E` erase · `G` grid · `N` day/night · `R` rotate · `Ctrl+D` duplicate · `Del` delete · `[` `]` brush size · `0` fit · `Esc` back up a level. Press `?` in the app for the full list.

## Project layout

- `index.html` — the app
- `css/` — styles (fonts are embedded in `fonts.css`)
- `js/` — `world-*` (world map), `town*` (town editor and generator), `interior.js` (building view), `scene.js` (shared editor for towns/interiors), `storage.js` (saving, PNG/PDF), `ui.js` and `app.js` (interface)

See `CREDITS.md` for icon and font licences.

## Publishing to GitHub Pages

`push.ps1` commits this folder and publishes it with the GitHub CLI (`gh`, signed in with `gh auth login`):

```powershell
.\push.ps1 "What changed"            # commit and push
.\push.ps1 "What changed" --bump     # also bump the version (1.0.0 -> 1.0.1) and tag it
```

`--minor` and `--major` bump those parts instead. On the first run it creates a public `mythic-atlas` repository (`--repo <name>` picks another name) and switches on GitHub Pages. It then prints the site address, which takes a minute or two to update after each push. If PowerShell blocks scripts, run `powershell -ExecutionPolicy Bypass -File .\push.ps1 "message" --bump`.
