# Epic Visuals Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Matches look as epic and real as the launch-page scenes:
- real-lit ground with relief, wet shine and reflective water;
- tracks, dust, mud, sparks, fire and smoke;
- mist, sun beams and colour grading;
- richer unit and building art with glossy metal and contact shadows.

**Architecture:** A pure ground model (terrain and seed to height, colour
and wetness) feeds two renderers:
- an offline three.js bake per campaign level (`npm run grounds`);
- a plain-JavaScript painter for random free-play maps.

Live effects are small Phaser classes under `src/render/effects/`. They are
driven by pure rules in `src/game/effects.ts` (what happens, where, and
whether the player may see it). The studio that renders the sprites moves
to physical materials lit by the same sky and sun.

**Tech Stack:** TypeScript 6 on Node 22 type stripping, Phaser 3.90
(runtime), three.js 0.188 and Playwright (offline art only), Vite 8,
Vitest 5.

**Spec:** `docs/superpowers/specs/2027-01-01-epic-visuals-design.md`

**Reference mock-up:** local branch `spike/epic-visuals` (never pushed):
- `spike/ground.ts` is the ground shapes, colours and bake setup;
- `src/render/EpicLayer.ts` is the effects and their tuning.

Read them for values. Do not copy their structure; it is throwaway.

## Global Constraints

- Original content only. Code MIT, assets CC-BY 4.0. Every file in
  `assets/` is listed in `CREDITS.md` (`npm run check:credits`).
- `src/sim/` is untouched: no change to rules, saves or the rules
  fingerprint.
- No new runtime dependency. three.js stays a dev dependency, used only
  under `art/` and `scripts/`, never imported from `src/`.
- Exact dependency versions. No web fonts.
- Test first. A header comment in every file and a doc comment on every
  export.
- Simple graphics renders exactly as today. Nothing in this plan runs when
  `look.graphics === 'simple'`.
- Effects appear only where the human side sees now (`canSee` in
  `src/game/fog.ts`). This is the same rule as `soundsBetween`.
- The mist draws under units (depth below the sprite layer's 1). Baked
  contact shadows stay below alpha 128 (`SOLID_ALPHA`).
- Reduced motion (`prefers-reduced-motion: reduce`) means:
  - no drifting mist, pulsing beams, glints or particles;
  - grading, tracks and a still fire glow stay.
- Ground images: `assets/grounds/level-NN.webp`, 32 px per tile, each at
  most 450 KB. Only the current level's image is loaded.
- One sun: `SUN` in `src/render/ground/model.ts`, with the studio's current
  azimuth and 40° elevation. It is used by the art studio, the ground bake
  and the painter.
- No motion blur.
- `npm run check`, `npm run build` and `npm run check:build` pass before the
  PR. Branch `feat/epic-visuals`.

## Review Focus

1. **Tracks, dust or sparks leaking hidden moves.** An enemy walking or
   fighting in the fog must leave no trail or particle, even in explored
   areas. (Task 5: `trailPoints` and `hitsBetween` tests with a fogged unit.)
2. **Free play painting too slowly on the largest map.** Painting a 64×64
   map must finish in under 1.5 s in the headless browser (software
   rendering), behind the loading bar. (Task 2 size test; Task 8 timed
   browser check.)
3. **A missing or failed ground image.** The level must still play, with
   the painted ground, not a black map. (Task 4 test for `groundSource`;
   Task 8 browser check with the image blocked.)
4. **A slow machine.** The frame-rate guard must step down and never step
   back up within a match. (Task 5 `nextTier` tests.)
5. **Tracks building up over a long match into black roads.** A trail must
   fade back to the ground colour within about 60 s if not walked again.
   (Task 6 browser check: stamp, wait, measure the pixel.)

---

## File Structure

| File | Responsibility |
|---|---|
| `src/render/ground/model.ts` (new) | Pure ground model: `SUN`, `groundField`, `sampleHeight`, `sampleColor`, `sampleWetness` |
| `src/render/ground/paint.ts` (new) | Pure free-play painter: RGBA pixels from the model with hillshade |
| `src/render/ground/source.ts` (new) | Which ground a match uses: level image URL, or painted |
| `art/groundBake.ts` (new) | three.js bake of a level from the model (sky, sun shadows, roughness, water) |
| `art/page.ts` (modify) | Expose `window.renderGround` |
| `scripts/grounds.ts` (new) | `npm run grounds`: render every level within budget |
| `assets/grounds/level-01.webp`…`level-10.webp` (new) | Baked grounds |
| `src/render/SpriteLayer.ts` (modify) | Draw the baked or painted ground under Detailed |
| `src/game/effects.ts` (new) | Pure rules: hits, fires, trail points, mud, frame-rate tier, what is on |
| `src/render/effects/Tracks.ts` (new) | Trail render texture with fading |
| `src/render/effects/Particles.ts` (new) | Dust, mud, sparks, fire and smoke emitters |
| `src/render/effects/Atmosphere.ts` (new) | Mist, sun beams, water glints |
| `src/render/effects/Grading.ts` (new) | Camera colour grading, bloom and vignette |
| `src/render/effects/index.ts` (new) | `Effects`: builds the above for a match and drives them each frame |
| `src/render/MapScene.ts` (modify) | Create `Effects` under Detailed; feed frame times and worlds |
| `art/scene.ts` (modify) | Physical materials, sky light, `metal()`, contact shadow, shared sun |
| `art/models/units.ts`, `art/models/buildings.ts` (modify) | Metal parts use `metal()` |
| `assets/sprites/*` (regenerated) | Re-rendered sheets |

---

### Task 1: The ground model

**Files:**
- Create: `src/render/ground/model.ts`
- Test: `tests/render/ground/model.test.ts`

**Interfaces:**
- Produces:
  - `SUN: { readonly x: number; readonly y: number; readonly z: number }`: a
    unit vector, three.js axes (x east, y up, z south), 40° elevation, with
    the azimuth of today's `art/scene.ts` sun (`-0.8, _, 0.6` horizontally).
  - `type GroundField = { readonly width: number; readonly height: number; readonly shore: Float32Array; readonly water: Float32Array; readonly forest: Float32Array; readonly seed: number }`
    (per-tile fields; `shore` is the distance in tiles to the nearest water).
  - `groundField(terrain: Terrain, seed: number): GroundField`
  - `sampleHeight(f: GroundField, x: number, y: number): number`: x and y in
    tiles, fractional.
  - `sampleWetness(f: GroundField, x: number, y: number): number`: 0 to 1.
  - `sampleColor(f: GroundField, x: number, y: number): readonly [number, number, number]`:
    linear 0 to 1, before lighting.

- [ ] **Step 1: Write the failing tests**

```ts
// Uses levelTerrain(levelByNumber(1)!) and a tiny hand-made Terrain.
it('is deterministic: the same terrain and seed give the same samples')
it('water lies below the water line (height < -0.1) and all land above 0')
it('land right at the shore (0.3 tiles) is wetter than 0.5; land 5 tiles inland is below 0.1')
it('a different seed changes the hills but never raises water or sinks land')
it('forest tiles are darker than open grass on average')
it('SUN is a unit vector with elevation 40° ± 0.5°')
it('samples off the map edge clamp instead of returning NaN')
```

- [ ] **Step 2: Run them**

Run: `npx vitest run tests/render/ground/model.test.ts`

Expected: FAIL, module not found.

- [ ] **Step 3: Implement `model.ts`**

- Port the mock-up's `spike/ground.ts` as pure functions:
  - the value-noise fbm, seeded from `seed`;
  - the two-pass chamfer distance for `shore`;
  - bilinear per-tile fields;
  - the height formula (`inland` smoothstep, hills ×2.2, forest +0.2,
    tussocks, bed −0.75);
  - the colour mix (lush `#557a2c`, dry `#a19a4e`, earth `#6e5538`, forest
    floor `#2f4223`, mud `#3b3326`, wet grass `#34552a`, bank and speckle).
- No three.js: write a small smoothstep, lerp and hex-to-linear of your own.
- Cavity shading is not part of the model. Each renderer computes it from
  heights.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run tests/render/ground/model.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

Message: "Ground model shared by the bake and the painter".

---

### Task 2: The free-play painter

**Files:**
- Create: `src/render/ground/paint.ts`
- Test: `tests/render/ground/paint.test.ts`

**Interfaces:**
- Consumes: Task 1 `groundField`, `sampleHeight`, `sampleColor`,
  `sampleWetness` and `SUN`.
- Produces:
  - `paintGround(f: GroundField, pxPerTile: number): Uint8ClampedArray<ArrayBuffer>`:
    RGBA, `width*pxPerTile` by `height*pxPerTile`, sRGB, alpha 255.
  - `WATER_RGB: readonly [number, number, number]`: the painted water base
    colour.

- [ ] **Step 1: Write the failing tests**

```ts
it('returns width*px × height*px RGBA pixels, all opaque')
it('a slope facing the sun is brighter than the same colour facing away')
it('water pixels are bluer than any land pixel next to them')
it('a 64×64 map at 32 px paints in under 1500 ms in Node') // Review Focus 2
it('is deterministic for the same field')
```

- [ ] **Step 2: Run them**

Run: `npx vitest run tests/render/ground/paint.test.ts`

Expected: FAIL, module not found.

- [ ] **Step 3: Implement `paintGround`**

- Sample the model on a grid of 2 px (a quarter of the pixels).
- Lambert shading: `0.55 + 0.6 * max(0, n·SUN)`, with the normal taken from
  height differences. Add cavity darkening as in the mock-up, at most 0.45.
- Fill each 2×2 block, then convert linear to sRGB.
- Water:
  - `WATER_RGB` (`#1d3f4f` lit);
  - darkened with depth;
  - a soft sky highlight where `n·h` of the ripple noise is high.
- Use typed arrays only, with no allocation per pixel, to meet the time budget.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run tests/render/ground/paint.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

Message: "Paint free-play ground from the ground model".

---

### Task 3: The offline ground bake

**Files:**
- Create: `art/groundBake.ts`, `scripts/grounds.ts`, `tests/art/grounds.test.ts`
- Modify:
  - `art/page.ts`: add `window.renderGround(level: number, quality: number): string`;
  - `package.json`: `"grounds": "node scripts/grounds.ts"`;
  - `CREDITS.md`: one row per file.
- Generated: `assets/grounds/level-01.webp` … `level-10.webp`

**Interfaces:**
- Consumes: Task 1 model and `SUN`; `levelTerrain` and `levelByNumber`.
- Produces: `assets/grounds/level-NN.webp` (NN zero-padded), 32 px per tile.

- [ ] **Step 1: Write the failing test**

```ts
// tests/art/grounds.test.ts
it('every level 1–10 has a WebP ground, at most 450 KB, 4 MB in all')
it('each ground is 32 px per tile: the WebP header width/height equal size × 32')
```

Read the size from the VP8/VP8L/VP8X chunk header.

- [ ] **Step 2: Run it**

Run: `npx vitest run tests/art/grounds.test.ts`

Expected: FAIL, the file is missing.

- [ ] **Step 3: Implement the bake and the script**

- `groundBake.ts` follows `spike/ground.ts`'s `render`, reading heights and
  colours from the model:
  - mesh of 16 cells per tile;
  - vertex colours with cavity shading;
  - roughness canvas: 0.28 wet to 0.95 dry;
  - `Sky` plus PMREM environment at 0.55;
  - sun `#ffe3b3` at intensity 3 along `SUN`, shadow map 4096;
  - clearcoat water sheet with ripples at −0.12;
  - ACES tone mapping at exposure 0.92;
  - an orthographic camera straight down with north at the top.
- `scripts/grounds.ts` mirrors `scripts/scenes.ts`:
  - the same Vite and Chromium setup;
  - the qualities list;
  - `MAX_BYTES = 450 * 1024`;
  - optional level numbers as arguments.

- [ ] **Step 4: Render and test**

Run: `npm run grounds && npx vitest run tests/art/grounds.test.ts && npm run check:credits`

Expected: 10 lines "level-NN: … KB", then the test PASSes and the credits check is OK.

- [ ] **Step 5: Look at levels 1, 6 and 10 (an image read)**

Compare each with the mock-up picture: relief, wet band, mud bank, water.

- [ ] **Step 6: Commit**

Commit the script, the page, the test, `package.json`, CREDITS and the assets.

Message: "Bake each level's ground with real light".

---

### Task 4: The ground in the game

**Files:**
- Create: `src/render/ground/source.ts`, `tests/render/ground/source.test.ts`
- Modify: `src/render/SpriteLayer.ts`, `src/render/MapScene.ts` (preload)

**Interfaces:**
- Consumes: Task 2 `paintGround`, Task 3 files.
- Produces:
  - `type GroundSource = { readonly kind: 'image'; readonly url: string } | { readonly kind: 'paint' }`
  - `groundSource(setup: { kind: 'level'; levelNumber: number } | { kind: 'free' }, loadFailed: boolean): GroundSource`
  - `GROUND_KEY = 'ground'` (texture key).

- [ ] **Step 1: Write the failing tests**

```ts
it('each level 1–10 maps to its hashed level-NN.webp URL')
it('free play paints')
it('a failed image load paints instead') // Review Focus 3
it('an unknown level number paints')
```

- [ ] **Step 2: Run them**

Run: `npx vitest run tests/render/ground/source.test.ts`

Expected: FAIL.

- [ ] **Step 3: Implement**

- `source.ts` finds URLs with `import.meta.glob('../../../assets/grounds/*.webp', { query: '?url', import: 'default', eager: true })`,
  as `src/ui/backdrop.ts` does.
- `MapScene.preload` loads the image under `GROUND_KEY` under Detailed for
  a level. A `loaderror` for that key sets a flag, not a failed sprite load;
  sprites still count as loaded.
- `SpriteLayer.drawGround` keeps today's tile stamping and then draws over it:
  - `GROUND_KEY` when the source is an image and the texture exists;
  - otherwise a canvas texture from `paintGround(groundField(terrain, seed), 32)`,
    made once per match and cached.
- The ground does not depend on later terrain changes (see the spec), so
  redraws reuse it.
- The minimap keeps its flat colours (`minimapTiles`). The minimap camera
  must not see the painted ground if that costs frame rate; keep today's
  minimap look.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run tests/render/ground && npm run typecheck`

Expected: PASS, no errors.

- [ ] **Step 5: Browser check (Playwright, the same flow as the mock-up's shot script)**

Check each of these:
- level 1 shows the baked ground;
- `?seed=42` free play shows painted ground;
- Simple graphics looks exactly like main (a pixel diff of a screenshot is 0);
- blocking `**/grounds/**` still shows painted ground with no page errors.

- [ ] **Step 6: Commit**

Message: "Show the real-lit ground in matches".

---

### Task 5: Effect rules

**Files:**
- Create: `src/game/effects.ts`, `tests/game/effects.test.ts`

**Interfaces:**
- Consumes: `World`, `Fog`, `canSee`; Task 1 `GroundField` and `sampleWetness`.
- Produces:
  - `type Hit = { readonly x: number; readonly y: number }` (world pixels)
  - `hitsBetween(prev: World, next: World, fog: Fog): Hit[]`: each unit or
    building the human can see now whose hp dropped, at its position.
  - `burning(world: World, fog: Fog): { readonly id: number; readonly x: number; readonly y: number; readonly size: number }[]`:
    complete buildings below 50% hp that the human can see.
  - `trailPoints(from: {x:number;y:number}, to: {x:number;y:number}, spacingPx: number): {x:number;y:number}[]`:
    points every `spacingPx` along the segment, excluding `from`, including
    the last full step.
  - `trailVisible(world: World, fog: Fog | undefined, owner: number, x: number, y: number): boolean`:
    the same answer as `spriteVisible`.
  - `isMuddy(f: GroundField, xPx: number, yPx: number): boolean`: wetness above 0.4.
  - `type Tier = 0 | 1 | 2 | 3 | 4`
    (0 = full; 1 = no bloom; 2 = also no mist or beams; 3 = also no grading;
    4 = also half the particles)
  - `nextTier(tier: Tier, frameMs: readonly number[]): Tier`: steps down one
    when the median of the last 120 frames is above 25 ms; never steps up.
  - `type EffectsOn = { readonly grading: boolean; readonly bloom: boolean; readonly mist: boolean; readonly beams: boolean; readonly glints: boolean; readonly particles: number; readonly tracks: boolean; readonly fireGlow: boolean }`
  - `effectsOn(graphics: Graphics, reducedMotion: boolean, tier: Tier): EffectsOn | null`:
    null under Simple.

- [ ] **Step 1: Write the failing tests**

```ts
it('hitsBetween reports a visible unit that lost hp, at its pixel position')
it('hitsBetween ignores a unit in the fog, even on an explored tile') // Review Focus 1
it('hitsBetween ignores a unit that died and was removed')
it('burning lists a visible complete building at 40% hp, not one at 60% or still under construction')
it('trailPoints spaces points 4 px apart and returns none for a move under 4 px')
it('trailVisible is false for an enemy in the fog') // Review Focus 1
it('isMuddy is true beside water and false 5 tiles inland')
it('nextTier steps down one on slow frames and never steps up on fast ones') // Review Focus 4
it('nextTier waits for 120 frames before judging')
it('effectsOn is null under simple')
it('reduced motion turns off mist, beams, glints and particles but keeps grading, tracks and fire glow')
it('each tier turns off exactly what the Tier comment says')
```

- [ ] **Step 2: Run them**

Run: `npx vitest run tests/game/effects.test.ts`

Expected: FAIL.

- [ ] **Step 3: Implement `effects.ts`**

- Pure: no Phaser, no DOM.
- The fog rule matches `soundsBetween` and `spriteVisible`.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run tests/game/effects.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

Message: "Rules for battlefield effects".

---

### Task 6: Live effects

**Files:**
- Create:
  - `src/render/effects/Tracks.ts`
  - `src/render/effects/Particles.ts`
  - `src/render/effects/Atmosphere.ts`
  - `src/render/effects/Grading.ts`
  - `src/render/effects/index.ts`
- Modify: `src/render/MapScene.ts`, `src/render/SpriteLayer.ts`

**Interfaces:**
- Consumes: all of Task 5; Task 1 `GroundField`.
- Produces:
  - `class Effects` with:
    - `constructor(scene: Phaser.Scene, opts: { width: number; height: number; field: GroundField; graphics: Graphics; reducedMotion: boolean; minimap: Phaser.Cameras.Scene2D.Camera })`
    - `unitMoved(id: number, x: number, y: number, visible: boolean, timeMs: number): void`
    - `frame(prev: World, next: World, fog: Fog | undefined, deltaMs: number, timeMs: number): void`
    - `destroy(): void`
  - `createEffects(...)` returns `null` when `effectsOn` is null.

Values come from the mock-up's `EpicLayer.ts`; the depths are:

| Depth | What |
|---|---|
| 0.2 | tracks |
| 0.9 | dust, mist (screen-sized, scroll factor 0, tile position follows the camera scroll) |
| 2.2 | fire and smoke |
| 2.25 | sparks |
| 2.36 | beams |

The minimap camera ignores every effect object.

- [ ] **Step 1: Wire it in**

- `SpriteLayer` gets an optional `onUnitPlaced(id, x, y, visible)` callback,
  called from `place()`. This replaces the spike's `globalThis` hook.
- `MapScene.create` builds `Effects` under Detailed, with `reducedMotion`
  from `matchMedia`.
- `MapScene.update` calls `effects.frame(previousWorld, world, fog, delta, time.now)`.
- `shutdown` destroys it.

- [ ] **Step 2: Build the parts**

- **Tracks:** stamp along `trailPoints(…, 4)` for visible units
  (alpha 0.09, tint `0x2a1c10`). Every 5 s, erase the whole texture at
  alpha 0.08, so an unwalked trail fades within about 60 s.
- **Particles:**
  - dust at moving feet, at most every 120 ms per unit;
  - mud instead of dust where `isMuddy`;
  - sparks at each `hitsBetween` point (10 sparks);
  - fire, embers, smoke and glow per `burning` building, created and
    removed as the list changes;
  - particle count scaled by `EffectsOn.particles`.
- **Atmosphere:**
  - mist at alpha 0.14, drifting;
  - three beams breathing between alpha 0.08 and 0.18;
  - glints: a few small additive sparkles on water tiles in view, fading in
    and out.
- **Grading:**
  - colour matrix: contrast 0.1, saturation 0.15, warm multiply
    `[1.06,…,1.02,…,0.92]`;
  - bloom (0.35, 1.02, 4);
  - vignette (0.92, 0.32).

  Each part is added or removed as the tier changes.
- **Tier:** `frame` keeps the last 120 frame times, calls `nextTier`, and
  applies `effectsOn` when the tier changes.

- [ ] **Step 3: Check types and tests**

Run: `npm run typecheck && npm test`

Expected: PASS.

- [ ] **Step 4: Browser check (Playwright, level 1, with the fog lifted by `clear skies` as in the mock-up)**

Check each of these:
- workers walking leave a trail;
- after 70 s with no walking, the trail pixel is within 6 RGB units of the
  untouched ground (Review Focus 5);
- `?level=3` combat shows sparks and, once a building drops below half hp,
  fire and smoke;
- an enemy in the fog leaves no trail pixels (compare a crop to a run
  without effects);
- with `reducedMotion` emulated, no particle emitters are alive;
- no page errors;
- a screenshot at the mock-up's framing, compared by eye with the mock-up.

- [ ] **Step 5: Commit**

Message: "Live battlefield effects".

---

### Task 7: Richer unit and building art

**Files:**
- Modify:
  - `art/scene.ts`: physical materials, sky environment, contact shadow,
    sun from `SUN`;
  - `art/models/units.ts` and `art/models/buildings.ts`: metal parts use `metal()`.
- Regenerated: `assets/sprites/*` (`npm run art`)
- Test: `tests/art/pack.test.ts` (extend)

**Interfaces:**
- Consumes: Task 1 `SUN`.
- Produces:
  - `metal(color: number): THREE.MeshPhysicalMaterial`: clearcoat 1,
    clearcoat roughness 0.15, metalness 0.6, roughness 0.35.
  - `CONTACT_SHADOW_ALPHA = 0.3`, exported from `art/scene.ts`.

- [ ] **Step 1: Write the failing test**

```ts
it('the baked contact shadow stays below click alpha: CONTACT_SHADOW_ALPHA * 255 < 128')
it('studio sun matches SUN') // compare the exported studio direction to SUN within 1e-6
```

- [ ] **Step 2: Run it**

Run: `npx vitest run tests/art/pack.test.ts`

Expected: FAIL (the exports are missing).

- [ ] **Step 3: Implement**

- `mat()` returns `MeshStandardMaterial` (roughness 0.8, metalness 0).
- Replace the hemisphere light with the PMREM of a `Sky` set as in the
  ground bake (environment intensity 0.8), keeping the sun.
- Add a soft radial contact-shadow disc under each model, at most
  `CONTACT_SHADOW_ALPHA`.
- Metal parts:
  - helmets and nasal helmets;
  - shield rims and bosses;
  - the ram's iron head;
  - sword blades;
  - iron bands on buildings where the models have them.
- If the 40° sun makes any frame overflow its atlas cell, raise the
  elevation for both the studio and `SUN` to 48°. Ledger it as a ruling.

- [ ] **Step 4: Render, test, and look**

Run: `npm run art && npx vitest run tests/art && npm run check:credits`

Expected: sheets are rewritten; PASS.

Then open the contact sheet (`window.contactSheet`, as in the art
milestone). Every unit and building must still be recognisable at game
size, and the metal must read as glossy.

- [ ] **Step 5: Commit**

Message: "Re-render units and buildings with sky light and glossy metal".

---

### Task 8: Docs, final checks

**Files:**
- Modify:
  - `README.md`: new gameplay screenshot `assets/screenshot-play.png`;
  - `CHANGELOG.md`: one line;
  - `CREDITS.md`: rows for new and regenerated files;
  - `docs/BUILDING.md`: an `npm run grounds` row and a short "Epic visuals" section.

- [ ] **Step 1: Write the docs and retake the screenshot**

Retake the screenshot at the mock-up framing. Keep it at most 300 KB,
256 colours as before.

- [ ] **Step 2: Run the full checks**

Run: `npm run check && npm run build && npm run check:build`

Expected: all pass.

- [ ] **Step 3: Timed free-play check (Review Focus 2)**

Load `?seed=7` with the largest free-play size. The time from scene create
to the first frame with ground is under 1.5 s in headless Chromium. No page
errors.

- [ ] **Step 4: Check at 375×667 and 1280×800 on level 1 and level 10**

No page errors. Simple graphics shows no effects (the effects count is 0).

- [ ] **Step 5: Commit**

Message: "Docs and screenshot for epic visuals".
