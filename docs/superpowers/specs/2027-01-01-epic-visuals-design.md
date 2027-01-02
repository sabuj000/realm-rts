# Epic visuals: design

Status: approved by the owner on 2027-01-01 ("Plan it as shown"), after a
throwaway mock-up of level 1 (local branch `spike/epic-visuals`, never
pushed; picture in the conversation).

## Intent

The owner wants a match to look as epic and real as the launch page's
scenes, not like flat coloured tiles. Their first message listed modern 3D
techniques (displacement, roughness, ambient occlusion, planar reflections,
clearcoat, particles, volumetric fog and light beams, HDRI sky, motion blur,
colour grading) as an example. What matters is the result on screen, in
this game. How it is made was left to us.

Success: the owner looks at a match and sees ground with depth and natural
light, water that shines, units and buildings that sit on the ground, tracks
and dust where armies move, fire and smoke where they fight, and haze and
sunlight over it all. The mock-up picture is the bar.

## Goals

1. **The ground.**
   - Each campaign level's ground is rendered ahead of time in 3D, with:
     - gentle relief lit by a low sun, and soft shade in hollows;
     - lush and dry grass in patches, and worn earth;
     - dark forest floor, and wet, darker ground that catches light near water;
     - a mud bank at the water's edge;
     - water that reflects a real sky.
   - It replaces today's painted tiles under Detailed graphics.
2. **The same look in free play.** A free-play map is random, so its ground
   is painted in the player's browser at the start. It uses the same ground
   model: the same heights, colours, wet band and sun, with simpler lighting.
3. **Live effects on top:**
   - tracks worn into the ground where units walk, fading if not walked again;
   - dust at walking feet, and mud thrown up on wet ground;
   - sparks where blows land, and fire and smoke on badly damaged buildings
     and fresh ruins;
   - sun glints moving on water;
   - thin drifting mist with soft sun beams;
   - colour grading: warmer, richer colour with a soft vignette.
4. **Better art.** The unit and building pictures are re-rendered with:
   - the same sky light as the ground;
   - gloss (clearcoat) on metal: helmets, shield bosses, the ram's head, iron fittings;
   - a soft contact shadow baked under every model, so nothing floats.

## Non-goals

- A real-time 3D engine. The game stays Phaser 2D with pre-rendered pictures.
- Motion blur. It blurs the units the player is trying to click.
- Changes to gameplay, the rules of the game (`src/sim`), saves or the rules
  fingerprint.
- New effects under Simple graphics. Simple stays exactly as it is today.

## Anti-goals (a failure even if it works)

- Effects that tell the player something the fog of war hides. Tracks, dust,
  sparks, fire and smoke appear only where the human side sees now. This is
  the same rule as the sound effects (`src/game/sounds.ts`).
- Units that are harder to see or click. The mist sits under units, not over
  them. Baked contact shadows stay below the alpha that counts as a click
  (128, `SOLID_ALPHA` in `src/render/SpriteLayer.ts`).
- A game that stutters on an ordinary laptop. In the mock-up, the full-screen
  grading and the mist were by far the heaviest parts. The game measures its
  own frame rate and sheds the heavy effects first.
- Motion for players who asked for less. With reduced motion on:
  - no drifting mist, pulsing beams or particles;
  - grading, tracks and the still fire glow stay.

## Constraints

- Project rules (`CLAUDE.md`):
  - original content only;
  - `src/sim` pure;
  - no new runtime dependency;
  - exact versions;
  - test first;
  - a doc comment on every export;
  - every asset in CREDITS.md;
  - `npm run check` before the PR;
  - a `feat/` branch;
  - never merge our own PR.
- three.js is a dev dependency, so it may be used only in the offline art
  pipeline, never in the game bundle. That is why free play is painted in
  plain JavaScript.
- Ground images are WebP, one per level, at 32 px per tile (1280 to 2048 px
  square). Each stays within a 450 KB budget, the way `npm run scenes` keeps
  its backdrops within budget. Only the current level's image is loaded.
- A ground image shows the level's starting terrain. During a game:
  - forest and resources used up turn to grass;
  - destroyed buildings clear their tiles;
  - water never changes.

  Cleared ground keeps its baked floor, with the stumps already drawn on
  top, which reads as logged ground. So the image never needs redrawing.
- One sun for everything: the art studio, the ground bake and the free-play
  painter. Otherwise shadows disagree.

## Approaches considered

| Approach | Trade-off | Verdict |
|---|---|---|
| A. 2D with effects baked in or faked | About half of the requested techniques real, the rest convincing. Cheap to run; keeps Simple graphics. | Base of the chosen approach |
| B. Move the map to real-time three.js | Every technique real. Rewrites all map drawing and clicking, and is heavy on laptops with 200 units. | Rejected |
| **C. A, plus each level's ground rendered in real 3D ahead of time** | Possible because levels are fixed maps seen from straight above. Real lighting, relief, wet shine and sky reflection at no run-time cost. Free play needs a painted fallback. | **Chosen** (shown in the mock-up) |

## The parts of the how already decided

- **The ground model.** A pure module (no DOM, no three.js) turns a terrain
  and seed into height, colour and wetness at any point. It is used by both
  the offline baker and the free-play painter, so both look alike. The
  mock-up's `spike/ground.ts` is the reference for its shapes and colours:
  - land rises from the shore into rolling hills;
  - river beds sink;
  - dry patches, worn earth, a wet band about 2 tiles wide;
  - a mud bank at the edge;
  - colours as in the mock-up.
- **The offline bake.** `npm run grounds` renders each level with the ground
  model:
  - a physical sky as the light source, lighting everything and casting soft
    sun shadows;
  - glossy wet ground near water, matte dry ground;
  - a rippled, reflective water sheet;
  - output to `assets/grounds/level-NN.webp`.
- **The free-play painter.**
  - Hillshade from the ground model's heights, with the same sun.
  - Cavity shading in hollows.
  - A flat sky-tinted water colour with a highlight.
  - Painted once at the start, behind the loading bar.
- **Live effects.** Each effect is its own small class under
  `src/render/effects/`, with one place that builds them for Detailed
  graphics. Decisions about what happens (which events, where, whether the
  player may see it) are pure functions in `src/game/`, tested without a
  browser, like `soundsBetween`.
- **Frame-rate guard.** A pure rule looks at recent frame times and steps
  down, in this order, when the game is too slow:
  1. bloom off;
  2. mist and beams off;
  3. grading off;
  4. fewer particles.

  It never steps back up within a match, to avoid flicker.
- **Art.** The studio (`art/scene.ts`) gets:
  - physical materials;
  - the ground bake's sky as its environment light;
  - a `metal()` material with clearcoat;
  - a soft contact shadow under every model, below click alpha.

  The recognition check from the art milestone must still pass.

## Left to the builder

- Exact colours, particle counts, fade times and frame-rate thresholds,
  tuned against the mock-up picture.
- How tracks fade (periodic erase, or similar).
- Which model parts count as metal.

## Docs

- CHANGELOG line.
- CREDITS rows for the new ground images and the re-rendered sheets.
- A new README screenshot.
- BUILDING.md: an `npm run grounds` row and a short "Epic visuals" section.
