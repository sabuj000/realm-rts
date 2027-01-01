# Launch page, backdrops and opening story: design

Approved by the owner on 2027-01-01 ("Sure go ahead"), after choosing illustrated story panels (option A) over a moving fly-over or text over one picture.

## Why

The screens before a game are dark cards on flat grey. Someone opening the link should take Bannerwake seriously within seconds. It should feel as finished and dramatic as the strategy games it's inspired by, in a look of its own.

## Goals

- A launch page: a full-screen painted scene that drifts slowly, the Bannerwake title in carved gold, and large buttons.
- An opening story for the campaign, told in five illustrated panels with two short lines each. It plays once for each new player, can be skipped, and can be watched again.
- The same backdrop behind every screen before play: Who's playing, the level menu, difficulty, briefing, rewards. The result overlay keeps its dimmed view of the map.
- Each level in the menu and its briefing gets a banner colour and a small painted strip of its own map.
- A short original theme tune, made in code, on the menus and the story only.

## Non-goals

- No changes to how the game itself looks or plays once a level starts.
- No video files, voice acting or new fonts.
- No new levels, and no changes to the ten level stories.

## Anti-goals (a failure even if it works)

- **Anything that copies Age of Empires or another game:** its menu layout, painting style, fonts, music, logo or text. Match the sense of drama only. Every picture is rendered from this project's own 3D models and every note is written here, so both stay original and CC-BY-4.0 / MIT.
- **A slow first screen:** the launch page must appear as fast as today's menu. Pictures load after it and fade in.
- **Being forced to sit through the story:** it's always skippable, in one click or key.
- **Sound before the player asks for it, or when Sound is set to off.**

## Approaches considered

| Option | Trade-off | Chosen |
| --- | --- | --- |
| A. Illustrated story panels: still scenes with a slow pan and text | Most cinematic for the effort; light to load | **Yes** |
| B. A moving fly-over made from the game's models | Most impressive, but far more work and heavy to load | No |
| C. Story text fading in over one background | Quick, but close to today's plain screens | No |

**Source of the art.** The pictures are rendered from the game's existing low-poly models (town center, houses, villagers, soldiers, towers, trees, banners), using the same three.js art tool as the sprites. This was chosen over:
- AI-generated or downloaded paintings, whose licences and originality can't be shown;
- hand-drawn art, which nobody on the project can supply.

It also keeps the pictures in the game's own style.

## What the player sees

**1. Launch page** (today's level menu, restyled; it already holds every choice):

```
 ┌──────────────────────────────────────────────────────────────┐
 │  [ wide sunset scene of a river town, banners on the hill;  ] │
 │  [ the picture pans slowly                                   ] │
 │                                                               │
 │                      B A N N E R W A K E                      │
 │                 Raise the banners. Take back the valley.      │
 │                                                               │
 │   ▶ Continue: Level 6, Medium — 12:40 played   (C)            │
 │   ⚑ Campaign: ten levels, with stars and medals               │
 │   ◆ Free play (F)   ★ Rewards (R)   ☺ Switch player (P)       │
 │   ❖ Watch the story (S)                                       │
 │                                          Playing as: Asha     │
 └──────────────────────────────────────────────────────────────┘
```

- **Campaign** opens the level list on the same backdrop. Each level shows:
  - its number and title;
  - its goal;
  - stars and medal;
  - a banner-coloured edge;
  - a small painted strip of its map.
  Locked levels are dimmed.
- All existing keys keep working (1–9 and 0, C, F, R, P), and **S** plays the story.

**2. Opening story:** five full-screen panels. Each panel pans slowly while two lines of text fade in at the bottom.
- **Moving on:** the next panel comes after 8 seconds, or on a click, Enter, Space or →. ← goes back, and Esc or the Skip button ends the story.
- **Progress:** a row of five dots shows where you are.
- **When it plays:** automatically the first time each player reaches the launch page, then never again unless they choose "Watch the story".
- **Where that's remembered:** with the player's progress, so it travels with their save code.

Story text (original, and leading into level 1):

1. Long ago, the valley of Larkvale kept its banners on the hill above the river. While they flew, the fields were full and the roads were safe.
2. Then the Ashen Crown rode in from the east. Its raiders burned the hill, and the banners fell one by one into the smoke.
3. The valley went quiet. Fields turned to weeds, and the last families hid deep in the forest, and waited.
4. Now the ice is breaking on the river. Five homesteaders have come down from the trees with seed, axes and one torn banner.
5. Build a town. Raise an army. Take back the valley. The banners are waking.

Each panel's scene:
1. A sunny town with banners flying on the hill.
2. Night, with fire-lit towers and soldiers.
3. A grey, empty valley with ruins and weeds.
4. Dawn at the river, with five villagers and one banner.
5. Sunset over a rebuilt town and an army under raised banners. This is also the launch page picture.

**3. Other screens:** Who's playing, difficulty, briefing and rewards sit on the launch picture, dimmed.
- **Cards:** dark, slightly see-through cards with a thin gold edge and gold headings, in place of today's flat grey.
- **Briefing:** shows the level's banner colour and map strip above its story.

**4. Music:** a short original theme, about 30–40 seconds on a loop, played with the browser's built-in sound synthesis like today's sound effects.
- **When it plays:** on the launch page, menus and story. It fades out when a level starts.
- **When it's silent:** until the player's first click or key press (browsers require that), and whenever the Sound setting is off.

## Constraints

- Project rules: original content only, MIT for code, CC-BY-4.0 for assets, `src/sim` stays pure, exact dependency versions, tests first, `npm run check` before the PR.
- **Rendering:** pictures are made by a script beside `npm run art` and committed as WebP files in `assets/scenes/`, listed in `CREDITS.md` as the game's own CC-BY-4.0 work.
- **Size and loading:** about 1920×1080, at most about 300 KB each, about 1.5 MB in all. The launch picture loads first; the story pictures load when the story starts.
- **Reduced motion:** with "Simple" graphics, or when the browser asks for reduced motion, pictures don't pan and text appears without fading.
- **Fallbacks:** screens still work, on a dark gradient, if a picture fails to load.
- **Accessibility:** buttons stay real buttons with visible focus, text keeps readable contrast over the pictures, and the story text can be read by screen readers.
- **Old saves:** saved progress without the new "story seen" flag counts as "not seen", so existing saves still load.

## Calls made while writing (builder's check)

- Players who already have progress also see the story once, the first time they reach the launch page after this update. It's new to them too, and it's skippable.
- Links that skip the menu (`?level=`, `?seed=`) never play the story. It waits for the next visit to the launch page.
- With several players on one device, the story plays for each of them once, because the flag belongs to the player.

## Left to the builder

- How the scenes are composed (camera, lighting, fog, the new parts such as ruins, smoke or a tall standard), within the models' low-poly style.
- The exact tune, within "short, original, in a minor-to-major heroic mood".
- How the map strip is drawn from the level's generated terrain, and its size.
- The exact CSS for the title, cards and gold edge; no web fonts.
