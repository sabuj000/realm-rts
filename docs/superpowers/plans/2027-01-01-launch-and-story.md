# Launch Page, Backdrops and Opening Story Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the flat grey screens before play with a painted launch page, the same backdrop behind every menu, a five-panel opening story, per-level banner colours and map strips, and a short menu theme.

**Architecture:**
- **Rendering.** A new `npm run scenes` script renders wide backdrops with the same three.js studio and models as the sprites, and commits them as WebP files in `assets/scenes/`.
- **Pure logic.** Decisions live in small, tested modules: when the story plays, how story input moves the panels, the map-strip pixels, the theme's note schedule.
- **Browser code.** One backdrop element, made at startup under `#game`, sits behind every menu until the Phaser game starts. The story and the music are thin DOM and Web Audio layers on top.

**Tech Stack:** TypeScript 6 (Node 22 type stripping: `.ts` imports, `import type`, no enums), Vite 8, Vitest 5 (node environment), three.js via the existing art pipeline, Playwright for the render script and browser checks, Web Audio.

**Spec:** `docs/superpowers/specs/2027-01-01-launch-and-story-design.md`

## Global Constraints

- **Original content only:** no name, art, audio, text, layout or music from Age of Empires or any other game. Match the drama, not the look. `tests/legal.test.ts` must still pass.
- **Licences:** new pictures go in `assets/scenes/` and are listed in `CREDITS.md` as "Bannerwake contributors", CC-BY-4.0. Code is MIT.
- **`src/sim` stays pure:** no DOM, no `Math.random`, no clocks.
- **Dependencies:** exact versions only. No new runtime dependency, no web fonts.
- **Tests first** for every behaviour. `npm run check` (typecheck, lint, test, credits), then `npm run build` and `npm run check:build`, before the PR.
- **Pictures:** about 1920×1080 WebP, each at most 300 KB, about 1.5 MB in all. The launch picture (`rising`) loads first; story pictures load when the story starts.
- **Reduced motion:** no panning or fading when graphics are "simple" or `prefers-reduced-motion: reduce` is set.
- **Fallback:** a dark gradient if a picture fails to load; every screen still works.
- **Story:** skippable in one click or key; plays once per player; the flag travels with the save code. Old saves without the flag read as "not seen".
- **Music:** silent until the first click or key, and whenever Sound is off. Plays on menus and the story only, and fades out when a level starts.
- **Story text**, exactly as in the spec:
  1. Long ago, the valley of Larkvale kept its banners on the hill above the river. While they flew, the fields were full and the roads were safe.
  2. Then the Ashen Crown rode in from the east. Its raiders burned the hill, and the banners fell one by one into the smoke.
  3. The valley went quiet. Fields turned to weeds, and the last families hid deep in the forest, and waited.
  4. Now the ice is breaking on the river. Five homesteaders have come down from the trees with seed, axes and one torn banner.
  5. Build a town. Raise an army. Take back the valley. The banners are waking.
- **Tagline:** "Raise the banners. Take back the valley."

## Review Focus

1. **A browser that can't save.** `loaded.canSave` is false, so the flag can't be kept. The story must not replay on every visit: it doesn't play automatically at all there. Pinned in Task 1 (`shouldPlayStory` returns false when `canSave` is false).
2. **Keys during the story.** Pressing 1 or Enter during the story must not start level 1 or reach the menu. The story runs before the menu is shown and stops its own keys. Pinned in Task 6 (browser check: press `Digit1` during the story, and the launch page then shows with no level started).
3. **A picture that fails to load.** Offline, or a 404: the menus must stay usable on the gradient. Pinned in Task 3 (browser check with the scene route aborted).
4. **Sound turned off on the rewards screen.** The theme must stop at once and stay off back on the launch page. Pinned in Task 7 (`musicShouldPlay` test, plus a browser check).
5. **A phone-sized window (375×667).** The title, launch buttons and story text must fit without overlapping or cutting words. Pinned in Task 8 (screenshot check).

---

### Task 1: Story text, the "story seen" flag and when the story plays

**Files:**
- Create: `src/data/story.json`, `src/game/story.ts`
- Modify: `src/save/progress.ts`
- Test: `tests/game/story.test.ts`, `tests/save/progress.test.ts`

**Interfaces:**
- Produces:
  - `type SceneId = 'valley' | 'burning' | 'silence' | 'return' | 'rising'`
  - `const SCENE_IDS: readonly SceneId[]`, in that order
  - `type StoryPanel = { readonly scene: SceneId; readonly lines: readonly [string, string] }`
  - `const STORY: readonly StoryPanel[]`: 5 panels, scenes in `SCENE_IDS` order. Each spec paragraph is split at its first sentence end, giving two lines.
  - `const TAGLINE = 'Raise the banners. Take back the valley.'`
  - `shouldPlayStory(progress: Progress, canSave: boolean, menuSkipped: boolean): boolean`
  - In `progress.ts`: `Progress` gains `readonly storySeen?: true`, and `markStorySeen(progress: Progress): Progress`. `parseProgress` keeps `storySeen` only when it is exactly `true`. `mergeProgress` keeps it if either side has it.

- [ ] **Step 1: Write the failing tests**

```ts
// tests/game/story.test.ts
it('has five panels, one per scene, with the spec text', () => {
  expect(STORY.map((p) => p.scene)).toEqual(['valley', 'burning', 'silence', 'return', 'rising'])
  expect(STORY[0]!.lines[0]).toBe('Long ago, the valley of Larkvale kept its banners on the hill above the river.')
  expect(STORY[4]!.lines.join(' ')).toBe('Build a town. Raise an army. Take back the valley. The banners are waking.')
  for (const p of STORY) for (const l of p.lines) expect(l.length).toBeLessThanOrEqual(110)
})
it('plays once, only on the launch page, only where progress is kept', () => {
  const fresh = emptyProgress()
  expect(shouldPlayStory(fresh, true, false)).toBe(true)
  expect(shouldPlayStory(markStorySeen(fresh), true, false)).toBe(false)
  expect(shouldPlayStory(fresh, false, false)).toBe(false) // can't save: never automatically
  expect(shouldPlayStory(fresh, true, true)).toBe(false)   // ?level= or ?seed= skipped the menu
})
// tests/save/progress.test.ts
it('keeps storySeen only when true, and an old save reads as not seen', () => {
  const p = parseProgress(JSON.stringify({ ...emptyProgress(), storySeen: true }))
  expect('error' in p ? null : p.storySeen).toBe(true)
  const old = parseProgress(JSON.stringify(emptyProgress()))
  expect('error' in old ? 'x' : old.storySeen).toBeUndefined()
  const odd = parseProgress(JSON.stringify({ ...emptyProgress(), storySeen: 'yes' }))
  expect('error' in odd ? 'x' : odd.storySeen).toBeUndefined()
})
it('merging keeps storySeen from either side', () => {
  expect(mergeProgress(markStorySeen(emptyProgress()), emptyProgress()).storySeen).toBe(true)
  expect(mergeProgress(emptyProgress(), markStorySeen(emptyProgress())).storySeen).toBe(true)
})
```

- [ ] **Step 2: Run the tests and check they fail**

Run `npx vitest run tests/game/story.test.ts tests/save/progress.test.ts`. Expected: FAIL (missing module and exports).

- [ ] **Step 3: Implement**

- `story.json` holds the five panels. `story.ts` imports it and types it.
- `storySeen` is written only when true, so saves without it look exactly as they do today and the rules fingerprint is untouched.
- Check `src/save/players.ts` (the `without` dirty check) and `sync.ts` still treat a change in `storySeen` as a change to send.

- [ ] **Step 4: Run the tests, and `npm test`.** Expected: PASS, including `tests/legal.test.ts` over the new text.

- [ ] **Step 5: Commit:** "Add the opening story's text and remember who has seen it"

### Task 2: Render the five scenes

**Files:**
- Create: `art/scenes.ts` (scene composition), `art/models/props.ts` (ruins, smoke column, tall standard banner, campfire glow), `scripts/scenes.ts`
- Modify: `art/page.ts` (expose `window.renderScene`), `art/scene.ts` (only if a shared helper must be exported), `package.json` (script `"scenes": "node scripts/scenes.ts"`), `CREDITS.md`
- Output: `assets/scenes/{valley,burning,silence,return,rising}.webp`
- Test: `tests/art/scenes.test.ts`

**Interfaces:**
- Consumes: `SCENE_IDS` from Task 1; `buildingModel`, `unitModel`, `natureModel` and `mat`, `teamPart` from `art/`.
- Produces:
  - `SCENES: Readonly<Record<SceneId, SceneRecipe>>` in `art/scenes.ts`, where `SceneRecipe = { sky: [top: number, bottom: number]; sun: { color: number; elevationDeg: number; azimuthDeg: number }; fog: { color: number; near: number; far: number }; place(scene: THREE.Scene): void }`
  - `window.renderScene(id: SceneId, width: number, height: number): Promise<string>`: a WebP data URL, quality 0.8.

- [ ] **Step 1: Write the failing test**

```ts
// tests/art/scenes.test.ts: reads the committed files, so it fails until they are rendered
import { statSync, readFileSync } from 'node:fs'
it('every scene is rendered, WebP, at most 300 KB, 1.5 MB in all', () => {
  let total = 0
  for (const id of SCENE_IDS) {
    const path = `assets/scenes/${id}.webp`
    const bytes = readFileSync(path)
    expect(bytes.subarray(8, 12).toString('ascii')).toBe('WEBP')
    const size = statSync(path).size
    expect(size).toBeLessThanOrEqual(300 * 1024)
    total += size
  }
  expect(total).toBeLessThanOrEqual(1.5 * 1024 * 1024)
})
```

- [ ] **Step 2: Run the test.** Expected: FAIL (ENOENT).

- [ ] **Step 3: Implement the scenes and the script**

- **Camera:** perspective, about 35° field of view, low over the river looking up the valley, 1920×1080. Rendered at 1× (the studio's 2× supersampling isn't needed at this size).
- **Reuse the game's models** (town center, houses, farms, towers, barracks, soldiers, villagers, trees, gold and stone). New props stay in the same low-poly, flat-shaded style.
- **Each scene's mood:**
  - valley: midday sun; banners on a hill; full farms.
  - burning: night; orange point lights on towers; smoke columns; soldiers.
  - silence: overcast grey-green; ruins; weeds; no people.
  - return: dawn pink-gold; river with ice slabs; five villagers and one torn banner.
  - rising: sunset; a rebuilt town; an army under raised banners; room at the top centre for the title.
- **The script:** `scripts/scenes.ts` mirrors `scripts/art.ts` (Vite on `art/`, Playwright with swiftshader) and writes one file per id. Lower the WebP quality for any scene over 300 KB.
- **Credits:** add one `CREDITS.md` row per file, following the sprites' rows ("rendered by `npm run scenes` from `art/`").
- **Look at every picture** before committing. None may resemble another game's art.

- [ ] **Step 4: Run** `npm run scenes`, then `npx vitest run tests/art/scenes.test.ts` and `npm run check:credits`. Expected: PASS, and "Credits OK".

- [ ] **Step 5: Commit** the art code, the script, the five pictures and the credits: "Render the backdrop scenes from the game's own models"

### Task 3: The backdrop and the shared menu look

**Files:**
- Create: `src/ui/backdrop.ts`, `src/ui/theme.css`
- Modify: `src/main.ts` (one backdrop from startup until the Phaser game starts), `src/ui/startMenu.css`, `src/ui/levels.css`, `src/ui/players.css` (menu backgrounds become transparent over the backdrop; cards get the shared look)
- Test: `tests/ui/backdrop.test.ts`

**Interfaces:**
- Consumes: `SceneId`.
- Produces:
  - `sceneUrl(id: SceneId): string`, via `import.meta.glob('../../assets/scenes/*.webp', { query: '?url', import: 'default', eager: true })`
  - `shouldAnimate(graphics: Graphics, prefersReducedMotion: boolean): boolean`
  - `type Backdrop = { show(id: SceneId): void; dim(on: boolean): void; remove(): void }`
  - `createBackdrop(parent: HTMLElement, animate: boolean): Backdrop`: starts on `rising`. On an image `error` it keeps the CSS gradient.
- **CSS classes** (`theme.css`, imported by `main.ts`):
  - `.backdrop`, `.backdrop img`, `.backdrop.dim`, `.backdrop.still`
  - `.bw-card`: see-through dark card with a 1px gold edge (`#c9a227` at 60%) and a soft shadow
  - `.bw-title`: carved-gold title from a serif system stack `Georgia, 'Times New Roman', serif`, gold gradient text, dark shadow
  - `.bw-button`: large button, visible `:focus-visible` ring
  - Panning: `@keyframes bw-pan`, 40 s alternate, scale 1.08; off under `.still`

- [ ] **Step 1: Write the failing tests**

```ts
it('animates only with detailed graphics and no reduced-motion request', () => {
  expect(shouldAnimate('detailed', false)).toBe(true)
  expect(shouldAnimate('simple', false)).toBe(false)
  expect(shouldAnimate('detailed', true)).toBe(false)
})
it('has a picture for every scene', () => {
  for (const id of SCENE_IDS) expect(sceneUrl(id)).toMatch(/\.webp/)
})
```

- [ ] **Step 2: Run them.** Expected: FAIL (missing module).

- [ ] **Step 3: Implement**

- `main.ts` creates the backdrop right after `gameElement` is found, with `animate` from the device's graphics setting and `matchMedia('(prefers-reduced-motion: reduce)')`. It calls `backdrop.remove()` just before `new Phaser.Game`.
- The difficulty menu, level menu, briefing, rewards and players screens drop their `#1b1b1b` backgrounds and use `.bw-card`.
- The result overlay keeps its dim map view.

- [ ] **Step 4: Run** `npx vitest run tests/ui/backdrop.test.ts` and `npm run check`, then the browser check:
  - `npm run build && npx vite preview`, then take a Playwright screenshot of the players screen and level menu.
  - Run again with `page.route('**/scenes/**', r => r.abort())`, and check the gradient shows and a level can still be started.
  - Expected: no page errors.

- [ ] **Step 5: Commit:** "Put a painted backdrop behind every menu"

### Task 4: Banner colours and map strips

**Files:**
- Create: `src/ui/levelLook.ts`
- Modify: `src/sim/level.ts` (export `levelTerrain`, which `createLevelWorld` then uses)
- Test: `tests/ui/levelLook.test.ts`, existing `tests/sim/level*.test.ts` unchanged

**Interfaces:**
- Produces:
  - `levelTerrain(level: Level): Terrain` in `src/sim/level.ts`: exactly the terrain `createLevelWorld` generates today, before buildings.
  - `LEVEL_BANNERS: readonly string[]`: 10 distinct CSS hex colours, level 1 first.
  - `STRIP_COLORS: Readonly<Record<TileType, readonly [number, number, number]>>`
  - `mapStripPixels(level: Level, width: number, height: number): Uint8ClampedArray`: RGBA, nearest-tile sampling, rows top first. Player start tiles are marked with the level's banner colour in a 2×2 dot.
  - `drawMapStrip(canvas: HTMLCanvasElement, level: Level): void`: draws a 160×48 strip.

- [ ] **Step 1: Write the failing tests**

```ts
it('levelTerrain is the terrain createLevelWorld builds on', () => {
  const level = levelByNumber(3)!
  const world = createLevelWorld(level, 'medium')
  const t = levelTerrain(level)
  // Building tiles aside, the ground is the same.
  for (let i = 0; i < t.tiles.length; i++) if (world.terrain.tiles[i] !== Tile.Building) expect(world.terrain.tiles[i]).toBe(t.tiles[i])
})
it('ten distinct banner colours', () => {
  expect(LEVEL_BANNERS).toHaveLength(10)
  expect(new Set(LEVEL_BANNERS).size).toBe(10)
})
it('map strip is the requested size, deterministic, and water is blue', () => {
  const level = levelByNumber(1)!
  const a = mapStripPixels(level, 160, 48)
  expect(a.length).toBe(160 * 48 * 4)
  expect(mapStripPixels(level, 160, 48)).toEqual(a)
  const colours = new Set<string>()
  for (let i = 0; i < a.length; i += 4) colours.add(`${a[i]},${a[i + 1]},${a[i + 2]}`)
  expect(colours.has(STRIP_COLORS[Tile.Grass].join(','))).toBe(true)
})
```

(Check how `World` exposes terrain, and adjust `world.terrain` to the real field name.)

- [ ] **Step 2: Run them.** Expected: FAIL.

- [ ] **Step 3: Implement.** The refactor in `level.ts` only moves the existing `generateTerrain` call into `levelTerrain`. The strip colours are muted, like a painted map.

- [ ] **Step 4: Run** the new tests and `npm test`. Expected: PASS; all earlier level tests and the rules fingerprint unchanged.

- [ ] **Step 5: Commit:** "Give each level a banner colour and a painted map strip"

### Task 5: The launch page

**Files:**
- Modify: `src/ui/levelMenu.ts`, `src/ui/levels.css`, `src/main.ts`
- Test: `tests/ui/levelMenu.test.ts`

**Interfaces:**
- Consumes: `TAGLINE`, `LEVEL_BANNERS`, `drawMapStrip`, `.bw-*` classes.
- Produces:
  - `MenuChoice` gains `{ readonly kind: 'story' }`. `showLevelMenu`'s resolved union gains it too.
  - `menuAction(code, progress, allOpen, canContinue)`: `KeyS` returns `{ kind: 'story' }`. All existing keys are unchanged.
  - `type LaunchButton = { readonly id: 'continue' | 'campaign' | 'freePlay' | 'rewards' | 'switchPlayer' | 'story'; readonly label: string; readonly key: string; readonly enabled: boolean }`
  - `launchButtons(progress: Progress, allOpen: boolean, game: SavedGame | null, hasPlayer: boolean): LaunchButton[]`:
    - Continue only when `game` is given, and listed first.
    - Campaign: always.
    - Free play: enabled only when `freePlayAllowed`.
    - Rewards: always.
    - Switch player: only when `hasPlayer`.
    - Watch the story: always.
- **Layout:**
  - The launch view shows the `.bw-title` "Bannerwake", the tagline and the buttons, with "Playing as: <name>" bottom right.
  - Campaign switches the same screen to the level list: cards with the banner-colour left edge, map strip, title, goal, stars and medal; locked ones dimmed. Esc or a "Back" button returns to the launch view.
  - Digit keys pick open levels from either view, as today.

- [ ] **Step 1: Write the failing tests**

```ts
it('S plays the story', () => expect(menuAction('KeyS', emptyProgress())).toEqual({ kind: 'story' }))
it('launch buttons: Continue only with a saved game, first', () => {
  expect(launchButtons(emptyProgress(), false, null, true).map((b) => b.id)).toEqual(['campaign', 'freePlay', 'rewards', 'switchPlayer', 'story'])
  expect(launchButtons(emptyProgress(), false, someGame, true)[0]!.id).toBe('continue')
  expect(launchButtons(emptyProgress(), false, null, true).find((b) => b.id === 'freePlay')!.enabled).toBe(false)
  expect(launchButtons(emptyProgress(), true, null, false).map((b) => b.id)).not.toContain('switchPlayer')
})
```

(`someGame` is built as in the existing `continueEntry` tests.)

- [ ] **Step 2: Run them.** Expected: FAIL.

- [ ] **Step 3: Implement.** Keep the existing `menuEntries` and `continueEntry`. The level list is built from them. `main.ts` handles `{ kind: 'story' }` as in Task 6.

- [ ] **Step 4: Run** the tests and `npm run check`, then take a browser screenshot of both views. Expected: PASS; the buttons and cards render over the backdrop.

- [ ] **Step 5: Commit:** "Turn the level menu into a launch page with a campaign list"

### Task 6: The story player

**Files:**
- Create: `src/ui/story.ts`, `src/ui/story.css`
- Modify: `src/main.ts`
- Test: `tests/ui/story.test.ts`

**Interfaces:**
- Consumes: `STORY`, `shouldPlayStory`, `markStorySeen`, `Backdrop`, `sceneUrl`, `saveMerged`.
- Produces:
  - `const PANEL_MS = 8000`
  - `type StoryInput = 'next' | 'back' | 'skip' | 'timer'`
  - `storyStep(index: number, input: StoryInput, count: number): number | 'done'`:
    - next and timer add one, giving `'done'` after the last panel;
    - back takes one away, never below 0;
    - skip gives `'done'`.
  - `storyInput(code: string): StoryInput | null`:
    - `Enter`, `Space`, `ArrowRight` give `'next'`;
    - `ArrowLeft` gives `'back'`;
    - `Escape` gives `'skip'`;
    - anything else gives null.
  - `showStory(parent: HTMLElement, backdrop: Backdrop, animate: boolean): Promise<void>`:
    - Full-screen layer: the panel's scene on the backdrop (undimmed), the two lines fading in at the bottom, five dots, a Skip button.
    - A click moves on.
    - Its key listener calls `preventDefault` and `stopPropagation` on every key it reads, and on Digit keys.
    - Story pictures are preloaded when it opens.
    - Text sits in an `aria-live="polite"` region.
    - Cleans up its listeners and timer.

- [ ] **Step 1: Write the failing tests**

```ts
it('steps through five panels and ends', () => {
  expect(storyStep(0, 'next', 5)).toBe(1)
  expect(storyStep(4, 'timer', 5)).toBe('done')
  expect(storyStep(0, 'back', 5)).toBe(0)
  expect(storyStep(2, 'skip', 5)).toBe('done')
})
it('reads keys', () => {
  expect(storyInput('Space')).toBe('next'); expect(storyInput('Escape')).toBe('skip')
  expect(storyInput('ArrowLeft')).toBe('back'); expect(storyInput('Digit1')).toBeNull()
})
```

- [ ] **Step 2: Run them.** Expected: FAIL.

- [ ] **Step 3: Implement, and wire it in `main.ts`**

- **Before the first `showLevelMenu`:** if `shouldPlayStory(loaded.progress, loaded.canSave, setupFromUrl)`, where `setupFromUrl` is true when `?level=` or `?seed=` decided the game:
  1. `await showStory(...)`
  2. save `markStorySeen` with `saveMerged(store, …)`
  3. reload `loaded`
  4. `void sync.push(id, 'progress')`
- **On `{ kind: 'story' }`:** play it again, with no saving needed.
- **Afterwards:** return the backdrop to `rising`, dimmed.

- [ ] **Step 4: Run** the tests and `npm run check`, then the browser check:
  - With a fresh player, the story shows panel 1.
  - Pressing `Digit1` does nothing.
  - Space moves to panel 2.
  - Esc shows the launch page with no level started.
  - After a reload, the story doesn't play; S plays it again.
  - Expected: all true, with no page errors.

- [ ] **Step 5: Commit:** "Play the opening story once for each new player"

### Task 7: The menu theme

**Files:**
- Create: `src/data/theme.json` (the tune, as note lists), `src/game/theme.ts`, `src/render/music.ts`
- Modify: `src/main.ts`, `src/ui/rewards.ts` (tell the music when Sound changes)
- Test: `tests/game/theme.test.ts`

**Interfaces:**
- Produces:
  - `type ThemeNote = { readonly voice: 'melody' | 'bass' | 'pad'; readonly freq: number; readonly startS: number; readonly durS: number; readonly gain: number }`
  - `themeSchedule(): readonly ThemeNote[]`: built from `theme.json`, written as beats at a set tempo.
  - `THEME_LOOP_S: number`: the loop length.
  - `musicShouldPlay(sound: 'on' | 'off', screen: 'menu' | 'game'): boolean`
  - In `music.ts`: `class MenuMusic { constructor(sound: 'on' | 'off'); setSound(sound: 'on' | 'off'): void; fadeOut(ms: number): Promise<void>; destroy(): void }`
    - Unlocks on the first `pointerdown` or `keydown` (capture phase, as `SoundPlayer` does).
    - Loops the schedule with oscillators through one gain node.
    - Silent where Web Audio is missing.

- [ ] **Step 1: Write the failing tests**

```ts
it('loops in 30–40 seconds, every note inside the loop and in a sane range', () => {
  expect(THEME_LOOP_S).toBeGreaterThanOrEqual(30); expect(THEME_LOOP_S).toBeLessThanOrEqual(40)
  for (const n of themeSchedule()) {
    expect(n.startS + n.durS).toBeLessThanOrEqual(THEME_LOOP_S + 1e-9)
    expect(n.freq).toBeGreaterThan(40); expect(n.freq).toBeLessThan(2000)
    expect(n.gain).toBeGreaterThan(0); expect(n.gain).toBeLessThanOrEqual(0.2)
  }
})
it('plays only on menus with sound on', () => {
  expect(musicShouldPlay('on', 'menu')).toBe(true)
  expect(musicShouldPlay('off', 'menu')).toBe(false)
  expect(musicShouldPlay('on', 'game')).toBe(false)
})
```

- [ ] **Step 2: Run them.** Expected: FAIL.

- [ ] **Step 3: Implement**

- **The tune:** an original 16-bar tune in D minor turning to F major, about 96 BPM, with a melody, a slow bass and a soft pad. Write it fresh. Don't base it on any known tune.
- **Wiring in `main.ts`:**
  - create `MenuMusic` with the device's sound setting at startup;
  - call `setSound` after the rewards screen returns;
  - call `await music.fadeOut(800)` and then `destroy()` before `new Phaser.Game`.

- [ ] **Step 4: Run** the tests and `npm run check`, then the browser check:
  - After a click, an `AudioContext` is running.
  - With Sound off on the rewards screen, no oscillators run afterwards.
  - Expected: both true.

- [ ] **Step 5: Commit:** "Add an original menu theme"

### Task 8: Restyle the remaining screens, docs and final checks

**Files:**
- Modify:
  - `src/ui/players.ts`, `src/ui/startMenu.ts`, `src/ui/levelMenu.ts` (briefing), `src/ui/rewards.ts`: `.bw-card` and `.bw-title` classes; the briefing shows a banner-colour bar and `drawMapStrip`
  - `README.md` (new screenshot `assets/screenshot.png`, a line about the story), `CHANGELOG.md` (Unreleased), `docs/BUILDING.md` (a short "After 1.0" section on this change)

**Interfaces:**
- Consumes everything above. Nothing new.

- [ ] **Step 1: Restyle**

- Restyle the four screens and the briefing.
- The difficulty menu's title stays "Bannerwake", now in `.bw-title`.

- [ ] **Step 2: Docs and screenshot**

- Take a new `assets/screenshot.png` of the launch page at 1280×800. Its `CREDITS.md` row stays.
- Add the CHANGELOG line: "A painted launch page and menus, an opening story, and a menu theme."
- Update `BUILDING.md`, and the README's "Saves and privacy" note that the story flag is kept with progress.

- [ ] **Step 3: Full checks**

- Run `npm run check`, `npm run build` and `npm run check:build`.
- Take Playwright screenshots at 1280×800 and 375×667 of: players, launch page, campaign list, a story panel, difficulty, briefing, rewards.
- Also take one with graphics set to simple (no panning: `getAnimations().length === 0` on the backdrop image).
- Expected: everything passes; at 375×667 nothing overlaps or is cut off; no page errors.

- [ ] **Step 4: Commit:** "Restyle the remaining screens and document the new start"
