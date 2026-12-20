# Realm RTS Milestone 2 (Map and Control) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The player sees a generated map with forests and lakes and five of their own units. They can select units by clicking, by dragging a box or with control groups, and send them anywhere with a right-click; units walk around obstacles. A minimap shows the whole map and moves the camera when clicked.

**Architecture:** Terrain, units, pathfinding and movement are new rules in the pure simulation (`src/sim/`). Player orders reach the simulation only as `Command` values passed to `step`, which keeps games reproducible and ready for replays and multiplayer. Selection and control groups are player-interface state in `src/game/`, outside the world. Phaser (`src/render/`) draws and turns mouse and keyboard input into selection changes and commands.

**Tech Stack:** Unchanged from milestone 1: TypeScript 6.0.3, Phaser 3.90.0, Vite 8.4.4, Vitest 5.1.2, ESLint 10.

**Spec:** `docs/superpowers/specs/2026-12-20-realm-rts-design.md` (sections 4 "Controls", 6, 9 milestone 2, 10). Built on `docs/superpowers/plans/2026-12-20-foundation.md`.

**Calls made for this milestone (not in the spec; the owner may change them):**
- **Terrain:** three tile types: grass (walkable), forest and water (both blocked). Later milestones make forests a wood resource.
- **Units:** one placeholder unit type, `worker`, drawn as a coloured circle until art is chosen.
- **Pathfinding:** A* per unit on the tile grid, in 8 directions, never cutting corners. The spec's "flow fields for groups" are deferred until large armies arrive (milestone 4); a group spreads out by giving each unit its own target tile around the clicked point.
- **No unit collision:** units may overlap while walking. They stand on separate tiles when they stop. Pushing past each other comes with combat in milestone 4.
- **Controls:**
  - left-click selects one unit; left-drag draws a selection box
  - Shift adds to the selection
  - right-click moves the selected units
  - Ctrl+1–9 saves a group; 1–9 selects it
  - Escape clears the selection
  - the browser's right-click menu is turned off over the game

## Global Constraints

- Everything in the milestone 1 `CLAUDE.md` still holds: original content only; `src/sim/` stays pure (no `phaser`, `window`, `document`, `Date` or `Math.random`); exact dependency versions; the comment style (file header, doc comment on every export, *why* comments on non-obvious lines only); test first; `npm run check` must pass.
- Tick rate stays 20 per second. Positions are in tiles (the centre of tile (3, 4) is (3.5, 4.5)); speeds are in tiles per tick.
- Unit stats live in `src/data/units.json`, not in code.
- No new dependencies.
- Work on branch `feat/map-control`; one commit per task.

## Review Focus

1. **Every walkable tile can be reached from the player's start.** A unit ordered into a sealed-off pocket of grass would stand still with no feedback. Terrain generation fills such pockets in. (Task 1)
2. **Right-click on a forest, a lake or outside the map:** units walk to the nearest reachable tile instead of ignoring the order. (Tasks 2, 3)
3. **Ordering 30 units onto one spot:** each gets its own nearby tile, and none are placed in water or forest. (Task 3)
4. **A new order while units are already walking** replaces their old path at once. An order for unknown unit ids, or for another player's units, is ignored without breaking the game. (Task 3)
5. **A drag smaller than 4 pixels counts as a click, and a box dragged right-to-left or bottom-to-top selects the same units.** (Task 4)

---

### Task 1: Terrain

**Files:**
- Create: `src/sim/terrain.ts`
- Modify: `src/sim/world.ts`
- Test: `tests/sim/terrain.test.ts`, `tests/sim/world.test.ts`

**Interfaces:**
- Consumes: `createRng`, `Rng` (milestone 1).
- Produces:
  - `const Tile = { Grass: 0, Forest: 1, Water: 2 } as const`, `type TileType = (typeof Tile)[keyof typeof Tile]` (no `enum`: the project bans it).
  - `type Terrain = { readonly width: number; readonly height: number; readonly tiles: Uint8Array }` (row-major: index `y * width + x`; never written after creation).
  - `generateTerrain(width: number, height: number, rng: Rng, start: TilePoint): Terrain`
  - `type TilePoint = { readonly x: number; readonly y: number }` (integer tile coordinates).
  - `isWalkable(terrain: Terrain, x: number, y: number): boolean` returns false outside the map.
  - `PLAYER_START: TilePoint = { x: 8, y: 8 }` and `START_CLEAR_RADIUS = 5`.
  - `World` gains `readonly terrain: Terrain`. `createWorld` generates it from the seed's random number generator, before the world stores `rngState`.
- **Generation rules:**
  - Place `round(width * height / 400)` forest clusters and half that many lakes, each a filled disc with a random radius from 2 to 5 at a random centre.
  - Leave grass everywhere within `START_CLEAR_RADIUS` of `PLAYER_START`.
  - Flood-fill from `PLAYER_START` in 8 directions, without cutting corners (the same moves as Task 2), and turn every grass tile it doesn't reach into forest.

- [ ] **Step 1: Write the failing tests** in `tests/sim/terrain.test.ts`:
  - `is identical for the same seed`: two `generateTerrain(64, 64, createRng(7), PLAYER_START)` have equal `tiles`.
  - `differs between seeds`: seeds 1 and 2 give different `tiles`.
  - `keeps the start area clear`: for seeds 1–20, every tile within radius 5 of (8, 8) is `Tile.Grass`.
  - `has some but not too many obstacles`: for seeds 1–20, the blocked share is between 0.05 and 0.45.
  - `can reach every grass tile from the start`: for seeds 1–20, a breadth-first search over `isWalkable` from (8, 8) reaches every `Tile.Grass` tile. Write the search in the test file, so it doesn't rely on the generator's own flood fill.
  - `isWalkable is false outside the map`: (-1, 0), (64, 0), (0, 64) are false.
  - Add to `tests/sim/world.test.ts`: `has 64×64 terrain`, and the existing `is identical for the same seed after 1000 ticks` keeps passing.
- [ ] **Step 2: Run to verify failure.** Run `npx vitest run tests/sim`. Expected: terrain tests fail with "module not found".
- [ ] **Step 3: Implement `src/sim/terrain.ts`** and add `terrain` to `World`.
- [ ] **Step 4: Run to verify pass.** Run `npm run check`. Expected: all pass.
- [ ] **Step 5: Commit** with message `Generate terrain with forests and lakes`.

---

### Task 2: Pathfinding

**Files:**
- Create: `src/sim/pathfinding.ts`
- Test: `tests/sim/pathfinding.test.ts`

**Interfaces:**
- Consumes: `Terrain`, `TilePoint`, `isWalkable` (Task 1).
- Produces:
  - `findPath(terrain: Terrain, from: TilePoint, to: TilePoint): TilePoint[] | null`. It returns the tiles to walk through, excluding `from` and ending at `to`. It returns `[]` when `from` equals `to`, and `null` when `to` is blocked, outside the map or unreachable.
  - `nearestWalkable(terrain: Terrain, near: TilePoint, from: TilePoint): TilePoint | null`. This is the walkable tile reachable from `from` that is closest to `near`, by straight-line distance; ties go to the smaller `y`, then the smaller `x`. It returns `null` if `from` itself is blocked.
- **The A\* algorithm:**
  - 8 directions; straight steps cost 1 and diagonal steps cost √2.
  - A diagonal step is allowed only when both side tiles are walkable, so units never cut corners.
  - The estimate of remaining distance is octile distance.
  - The open list is a binary heap.
  - Ties on f go to the lower h, then to the lower tile index, so paths are the same on every run.

- [ ] **Step 1: Write the failing tests** in `tests/sim/pathfinding.test.ts`. Build small maps with a helper `grid(rows: string[]): Terrain`, where `.` is grass and `#` is forest. Tests:
  - `goes straight on open ground`: on a 5×1 map, (0, 0) to (4, 0) gives `[(1,0),(2,0),(3,0),(4,0)]`.
  - `returns an empty path when already there`.
  - `walks around a wall`: on the 5×3 map `['.#...', '.#.#.', '...#.']`, from (0, 0) to (4, 0), the path avoids `#`, every step moves to a neighbouring tile, and the path ends at (4, 0).
  - `never cuts a corner`: on `['.#', '#.']`, from (0, 0) to (1, 1), the result is `null`.
  - `returns null for a blocked, outside or unreachable goal`.
  - `is deterministic`: the same call twice gives an equal path.
  - `nearestWalkable picks the closest reachable tile`: on `['...', '.##', '.##']`, near (2, 2) from (0, 0), the result is (1, 0) or (0, 1), whichever the tie rule picks, so write the exact expected tile in the test.
  - `is fast enough`: 300 `findPath` calls between random walkable tile pairs on a 64×64 generated map (seed 1) finish in under 1000 ms.
- [ ] **Step 2: Run to verify failure.** Run `npx vitest run tests/sim/pathfinding.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `src/sim/pathfinding.ts`.**
- [ ] **Step 4: Run to verify pass.** Run `npm run check`. Expected: all pass.
- [ ] **Step 5: Commit** with message `Add A* pathfinding`.

---

### Task 3: Units, move commands and movement

**Files:**
- Create: `src/sim/units.ts`, `src/sim/commands.ts`, `src/data/units.json`
- Modify: `src/sim/world.ts`, `src/game/session.ts`
- Test: `tests/sim/units.test.ts`, `tests/sim/world.test.ts`, `tests/game/session.test.ts`

**Interfaces:**
- Consumes: `findPath`, `nearestWalkable` (Task 2); `Terrain`, `PLAYER_START` (Task 1).
- Produces:
  - `src/data/units.json`: `{ "worker": { "speed": 0.125, "radius": 0.35 } }` (2.5 tiles per second).
  - `type Unit = { readonly id: number; readonly owner: number; readonly kind: 'worker'; readonly x: number; readonly y: number; readonly path: readonly TilePoint[] }`.
  - `World` gains `readonly units: readonly Unit[]`, sorted by `id`. `createWorld` places 5 workers owned by player 0 on tiles (6, 8) to (10, 8), at their centres.
  - `type Command = { readonly type: 'move'; readonly player: number; readonly unitIds: readonly number[]; readonly target: { readonly x: number; readonly y: number } }`. The target is in tiles and may be fractional or outside the map.
  - `step(world: World, commands?: readonly Command[]): World`. It applies the commands in order, then moves every unit. It keeps the milestone 1 behaviour of drawing one random number per tick.
  - `formationTiles(terrain: Terrain, center: TilePoint, count: number, from: TilePoint): TilePoint[]`. It returns `count` distinct walkable tiles reachable from `from`: the nearest reachable tile to `center` first, then the ring of tiles around it. Each ring is walked clockwise starting at its top-left, and a ring is finished before the next one starts.
  - **How a move command is applied:**
    - Keep only ids that exist and belong to `command.player`, sorted by id.
    - Snap the target down to a tile and clamp it to the map.
    - Give the units their `formationTiles` in order.
    - Set each unit's `path` to `findPath` from its current tile to its assigned tile, or `[]` if there's no path.
  - **Movement each tick:** move toward the centre of `path[0]` by up to `speed`. On arriving within 1e-9, snap to that centre and drop `path[0]`.
  - `Session` gains `issue(command: Command): void`. Issued commands go to the next tick that runs, then are cleared.

- [ ] **Step 1: Write the failing tests.**
  - `tests/sim/units.test.ts`:
    - `starts with 5 player workers`: their ids are 1–5, and their positions are tile centres on row 8.
    - `moves a worker to the target over time`: a move to (12.5, 8.5) arrives at (12.5, 8.5) within `ceil(distance / 0.125) + 2` ticks and then has an empty path.
    - `never stands inside forest or water`: send every unit to random targets for 2000 ticks on seed 3, and check each tick that `isWalkable` holds for `floor(x), floor(y)`.
    - `a target on water or outside the map sends units to the nearest reachable tile`: (-10, -10) and a known water tile.
    - `30 units ordered to one point get 30 different walkable tiles`. Use `formationTiles` directly with `count` 30.
    - `a new order replaces the current path`.
    - `ignores unknown unit ids and other players' units`: the world after the command equals the world after an empty step.
    - `is identical for the same seed and the same commands after 500 ticks`.
  - `tests/game/session.test.ts`: `issue delivers a command on the next tick only`. After `issue`, an `update(50)` changes the unit's path, and a second command-free tick doesn't apply it again.
- [ ] **Step 2: Run to verify failure.** Run `npx vitest run tests`. Expected: the new tests fail; the milestone 1 tests pass.
- [ ] **Step 3: Implement** `src/sim/units.ts` (`formationTiles`, applying commands, movement), `src/sim/commands.ts` (the `Command` type), and the changes to `world.ts` and `session.ts`. Import `units.json` with `import unitStats from '../data/units.json' with { type: 'json' }`. Add `"resolveJsonModule": true` to `tsconfig.json` so TypeScript checks it.
- [ ] **Step 4: Run to verify pass.** Run `npm run check`. Expected: all pass.
- [ ] **Step 5: Commit** with message `Add units, move commands and movement`.

---

### Task 4: Selection and control groups

**Files:**
- Create: `src/game/selection.ts`
- Test: `tests/game/selection.test.ts`

**Interfaces:**
- Consumes: `Unit` (Task 3); `units.json` radius.
- Produces (pure functions over unit ids; positions in tiles):
  - `type Rect = { x1: number; y1: number; x2: number; y2: number }` (any corner order).
  - `unitAt(units: readonly Unit[], player: number, point: { x: number; y: number }): number | null`. It returns the id of the topmost of the player's units, meaning the one with the highest id, whose circle (from `units.json` radius) contains the point.
  - `unitsInBox(units: readonly Unit[], player: number, box: Rect): number[]`. It returns the ids of the player's units whose centres are inside the box, sorted.
  - `CLICK_DRAG_THRESHOLD_PX = 4`.
  - `isClick(downPx: {x:number;y:number}, upPx: {x:number;y:number}): boolean` is true when both axes moved less than 4 pixels.
  - `type ControlGroups = ReadonlyMap<number, readonly number[]>`.
  - `saveGroup(groups: ControlGroups, key: number, ids: readonly number[]): ControlGroups`. Keys are 1–9; any other key returns `groups` unchanged.
  - `recallGroup(groups: ControlGroups, key: number, units: readonly Unit[]): number[]`. It returns the saved ids that still exist, so dead units drop out later.

- [ ] **Step 1: Write the failing tests** in `tests/game/selection.test.ts`:
  - `unitAt finds a unit under the point and ignores other players`
  - `unitAt returns null on empty ground`
  - `unitsInBox gives the same result for every drag direction`: all four corner orders give an equal result.
  - `unitsInBox excludes other players' units`
  - `isClick treats a 3 px wobble as a click and a 4 px drag as a box`
  - `saveGroup and recallGroup round-trip, ignore key 0 and 10, and drop ids that no longer exist`
- [ ] **Step 2: Run to verify failure.** Run `npx vitest run tests/game/selection.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `src/game/selection.ts`.**
- [ ] **Step 4: Run to verify pass.** Run `npm run check`. Expected: all pass.
- [ ] **Step 5: Commit** with message `Add unit selection and control groups`.

---

### Task 5: Drawing, mouse and keyboard controls, minimap

**Files:**
- Create: `src/render/coords.ts`, `src/render/UnitLayer.ts`, `src/render/Minimap.ts`
- Modify: `src/render/MapScene.ts`, `index.html` (add a header comment, which was a deferred minor from milestone 1)
- Test: `tests/render/coords.test.ts`

**Interfaces:**
- Consumes: `Session.issue`, `World.units`, `World.terrain` (Tasks 1, 3); everything in `selection.ts` (Task 4).
- Produces:
  - `src/render/coords.ts` (pure, no Phaser import):
    - `TILE_PX = 32`
    - `worldPxToTile(px: {x:number;y:number}): {x:number;y:number}` (divides by 32)
    - `minimapToWorldPx(click: {x:number;y:number}, minimap: {x:number;y:number;size:number}, mapTiles: {width:number;height:number}): {x:number;y:number}`, clamped to the map
  - `MapScene` draws terrain from `world.terrain`: grass in the two checker tones from milestone 1, forest `0x2f5a2a`, water `0x2e5e8c`. It draws once.
  - `UnitLayer` draws each unit as a filled circle (player 0: `0x3b82f6`) with a dark outline, and a white ring around selected units. It redraws every frame, placing each unit between its previous and current position using `session.alpha()`, so movement looks smooth.
  - **Input:**
    - Left-button down starts a selection. Release either selects one unit (`isClick` → `unitAt`) or a box (`unitsInBox`). A semi-transparent white rectangle shows while dragging. Shift adds to the current selection.
    - A right-click with a selection calls `session.issue({ type: 'move', player: 0, unitIds, target })`.
    - Ctrl+1–9 calls `saveGroup`, 1–9 calls `recallGroup`, and Escape clears the selection.
    - `this.input.mouse.disableContextMenu()`.
  - `Minimap` is a 200×200 pixel panel in the bottom-right corner. It shows terrain at one pixel per tile, scaled to fit; unit dots; and a white rectangle for the main camera's view. Clicking or dragging on it centres the main camera on that point (`minimapToWorldPx`). Clicks on the minimap never select units or issue orders.
  - The label from milestone 1 also shows `· selected N`.

- [ ] **Step 1: Write the failing tests** in `tests/render/coords.test.ts`:
  - `worldPxToTile maps (48, 80) to (1.5, 2.5)`
  - `minimapToWorldPx maps the minimap's centre to the map's centre and clamps clicks outside it`
- [ ] **Step 2: Run to verify failure.** Run `npx vitest run tests/render`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `coords.ts`, then `UnitLayer.ts`, `Minimap.ts` and the changes to `MapScene.ts`.
- [ ] **Step 4: Run to verify pass.** Run `npm run check && npm run build && npm run check:build`. Expected: all pass.
- [ ] **Step 5: Check it in a browser.** Run `npm run preview` and drive the page at `http://localhost:4173/realm-rts/` with Playwright (deviceScaleFactor 1). Do the following and check the result of each:
  - Drag a box over the five workers. Expected: white rings appear and the label says `selected 5`.
  - Right-click about 15 tiles away, beyond a forest if one is visible. Expected: after 8 seconds the workers stand on separate grass tiles near the target.
  - Press Ctrl+1, then Escape, then 1. Expected: the label says `selected 5` again.
  - Click the minimap's far corner. Expected: the main view jumps there.
  - The browser console shows no errors.
  - Take a screenshot to show the owner.
- [ ] **Step 6: Commit** with message `Draw units, add mouse and keyboard controls and a minimap`.
