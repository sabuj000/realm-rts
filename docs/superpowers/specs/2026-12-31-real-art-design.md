# Real-looking art: design

Status: awaiting the owner's approval. Builds on the main design, `docs/superpowers/specs/2026-12-20-realm-rts-design.md`; where the two differ on how things look, this document wins.

## 1. Intent

The owner plays 1.0 and finds the map unreadable: units are coloured shapes (circle, square, plus sign) and buildings are blocks with a letter, so nothing looks like what it is. They want "a real tree, a real mine, real soldiers and a real town", for **every** character, building and resource.

Success: a new player can look at a screenshot and name each of the 8 characters and 11 buildings without a manual, and the game looks worth playing in the README screenshot.

"Real" here means detailed, lit miniatures at RTS scale (a soldier is about 24 px tall on screen), the look of late-90s pre-rendered RTS sprites. It does not mean photographs.

## 2. Goals, non-goals, anti-goals

Goals
- Every unit kind (worker, spearman, swordsman, archer, cavalry, healer, siege ram, caravan), every building kind (town centre, house, farm, lumber camp, mine, barracks, archery range, stable, tower, workshop, raider camp) and every resource (trees, berry bushes, stone, gold) and the ground (grass, water, shore) gets original, lit, recognisable art.
- Units face the way they move or act, in 8 directions, and animate: idle, walk, work, attack, die.
- Team colour stays clear on every unit and building.
- The look is the new **Detailed** graphics. **Simple** keeps today's flat shapes unchanged, for slow computers.

Non-goals
- No change to the game rules, the simulation, the map grid, levels, balance or saves.
- No isometric (diamond) grid, no camera zoom, no new units or buildings, no factions (factions and walls stay in v1.1 as planned).
- No new sounds.

Anti-goals: it fails even if it "works" when
- characters are still hard to tell apart at normal size (the whole point);
- the first load takes much longer than today (budget: the art adds at most 4 MB and the game is playable within 5 s on a normal connection, with a loading bar meanwhile);
- the frame rate drops on a mid-range laptop with 200 units on screen (keep 60 fps);
- any model resembles a specific character, unit or building from another game (legal checklist, main design §3).

## 3. Constraints

- Original work only. Every model is built in this repository's code from simple shapes (boxes, cylinders, spheres, cones, extrusions) and plain colours; no downloaded models, textures or AI-generated images.
- Generated images go in `assets/`; each sheet gets a `CREDITS.md` row (author "Realm RTS contributors", source "rendered by `npm run art` from `art/models/`", license `CC-BY-4.0`). `npm run check:credits` must pass.
- `src/sim/` stays pure; all of this is in rendering, tooling and data.
- The 3D library (three.js) is a **development dependency only**, exact version, used by the render script. The shipped game does not include it.
- Plain TypeScript run by Node 22, `.ts` imports, header and doc comments as in `CLAUDE.md`.

## 4. Approaches considered

1. **Small 3D models, rendered to sprite sheets (chosen by the owner).** Models built in code, lit and photographed from the game's camera angle in 8 directions and every pose by a script; the game shows the images. Real light, shadow and depth; most work; adds image weight.
2. **Flat drawing in code, with shading.** Today's method done better. No image files, half the work, but it looks like an illustration and faces only left/right.
3. **Pixel art.** Clear at small size, but deliberately retro, not "real", and every pose and direction is hand-placed.

The owner picked option 1 because lighting and facing directions are what make things look real at this size.

## 5. The design

### 5.1 The view
A fixed three-quarter view from the south: the camera looks down at about 55° (so roofs and walls both show), orthographic, sun from the upper left. The game map, tiles and click positions are unchanged; only how things are drawn changes. Each sprite is anchored at its foot (units) or footprint (buildings) and may be taller than its tiles, so a tree or tower overlaps what is behind it. Sprites are drawn in order of their foot's y, so nearer things cover farther ones. A soft shadow on the ground under each sprite is part of the rendered image.

### 5.2 How the art is made
- `art/models/`: one file per model, each exporting a function that builds a three.js scene graph from primitives and named parts, posed by a pose name and a 0–1 time. A shared module holds the materials (palette), the skeleton-free posing helpers (rotate a limb about a joint), the camera and the light.
- `npm run art`: a Node script that serves a page with the models, opens it in the headless Chromium already available (Playwright), renders every frame, packs frames into sheets and writes, per sheet, a PNG and a JSON atlas (frame name → rectangle, anchor point). Re-running it overwrites the sheets; the output is committed.
- Frames are rendered at a larger size and downscaled when packed, for clean edges. Sheets are stored at 1× (the owner's answer, §8): crisp on normal screens, slightly soft on high-DPI screens, with the art at about 3 MB and within the 4 MB budget.
- Sheets may be PNG or WebP with transparency, whichever is smaller for the same look (builder's call; all supported browsers show WebP). Playwright is added as an exact-version development dependency for `npm run art` only; CI does not render art, it only checks the committed sheets.

### 5.3 Team colour
Each model marks its team-coloured parts (tunic, shield face, banner, flag, roof trim). Every frame is rendered twice: the full image with those parts in light grey, and a matching "team layer" holding only those parts, shaded in grey. The game draws the frame and, on top, the team layer tinted with the player's colour (tint multiplies, so the shading survives). One set of images then serves every banner colour, including the unlockable ones.

### 5.4 Units (8 kinds)
| Kind | Look | Work pose |
| --- | --- | --- |
| Worker | tunic, cap, tool in hand | chops (axe) at wood, swings a pick at stone and gold, picks at berries, hammers when building; carries a bundle when loaded |
| Spearman | helmet, long spear, round shield | — |
| Swordsman | helmet with nose guard, sword, large shield | — |
| Archer | hood, bow, quiver | — |
| Cavalry | rider with lance on a horse | — |
| Healer | long robe, staff, satchel | raises the staff while healing |
| Siege ram | roofed wooden frame on four wheels, log ram | the ram swings when attacking |
| Caravan | covered wagon pulled by one horse | — |

Poses: idle (1 frame), walk (4), work (4, worker and healer), attack (4), die (4, then the body fades). All 8 directions are rendered (builder's call, made at review: mirroring 5 would put the sun on the wrong side and swap shield and sword hands as a unit turns). Bandits use the same models with a ragged hooded cloak in their own colour.

Which pose shows is decided in the render layer from the simulation's state, without changing the simulation: moving since the last tick → walk; gathering or building → work, with the tool chosen by resource kind; attacking → attack, timed so the strike lands when the unit's cooldown resets; idle otherwise. Facing comes from the movement direction, or from the target when gathering, building or attacking. A unit that disappears from the world plays its die animation where it last stood (render-only), then fades.

### 5.5 Buildings (11 kinds)
| Kind | Look |
| --- | --- |
| Town centre | large hall of stone and timber, tall roof, team banner on a pole |
| House | small cottage, pitched roof, door, chimney |
| Farm | fenced field with crop rows and a small shed; rows thin out as it is used |
| Lumber camp | open shed with stacked logs and a chopping block |
| Mine (camp) | timber-framed tunnel mouth, cart on rails, ore pile |
| Barracks | long hall with a weapon rack and a training yard |
| Archery range | open shooting lane with straw targets and a covered stand |
| Stable | barn with stalls and a fenced paddock |
| Tower | tall stone tower with a crenellated top and a flag |
| Workshop | big open-sided timber shed with beams and a half-built frame |
| Raider camp | tents, a palisade of sharpened stakes, a smoking fire pit |

Each building has: a finished image, an under-construction image (frame and scaffolding, shown until done) and, for the three wall styles the player can unlock (Plain, Rounded, Timber frame), a style variant of the walls of every player-built building. Buildings face one way only. A building that is destroyed leaves a rubble image for a few seconds.

### 5.6 Resources and ground
- Trees: oak and pine, at least 3 variants each, chosen per tile by the existing position hash; a stump when used up.
- Berry bushes: full, half, bare.
- Stone and gold deposits: a rock pile (grey; gold-veined and glinting for gold) in 3 sizes that step down as the amount left falls.
- Ground: grass tiles in several variants, water with a gentle surface, and shore edges where grass meets water. The ground keeps today's one-time drawing into a cached texture.

### 5.7 In the game
- Detailed graphics: units, buildings and resources are image objects pooled and reused, depth-sorted by foot y; the ground is the cached texture with the new tiles.
- Clicking: a click selects the unit or building whose visible image is under the pointer (topmost first), not only the one on that tile, so clicking a soldier's head or a tower's top works; a drag box selects units whose foot is inside it. Orders still target tiles. (Builder's call, made at review.)
- Selection: an ellipse on the ground under the selected unit or building, drawn under the sprite. Health bars stay above.
- Placement ghost: the building's finished image, half transparent, tinted red where it can't be placed.
- The minimap, fog, HUD, menus and sounds are unchanged. Fog still hides units and buildings the player can't see.
- Loading: a loading bar while the sheets load; if a sheet fails to load, the game falls back to Simple graphics and says so once.
- The README screenshot and the 1.x changelog are updated.

## 6. Proving it
- Tests: every unit kind × pose × direction, every building kind × style × stage and every resource state has a frame in the atlases (a missing frame fails the suite); pose and facing selection from world states; team-layer frames match their base frames in size and anchor.
- A browser check, run by the builder before the pull request, not in CI: the game loads with the new art, draws 200 units without the frame rate dropping below 55 fps in this environment's Chromium, falls back to Simple if a sheet is missing, and the Simple setting still looks like 1.0.
- A recognition check: a fresh AI reviewer that hasn't seen the design is shown a contact sheet of every character and building, without labels, and names each; anything misnamed is reworked, then the contact sheet goes in the pull request for the owner to judge. (Builder's call, made at review.)

## 7. Left to the builder
The exact shapes, proportions and palette of each model; frame sizes within the 4 MB budget; how sheets are split; the number of tree and grass variants; animation timing; the light's exact angle; how the render script serves the page.

## 8. Owner's answers
- Sheet resolution: standard (1×). The owner accepted slightly soft art on high-DPI screens in exchange for a smaller, faster first load.
