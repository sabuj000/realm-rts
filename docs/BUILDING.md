# Building Bannerwake from scratch

This guide explains how Bannerwake (first called Realm RTS) was built, in the order it was built, so that anyone can build it again or build something like it. It ties together the documents that already exist:

- **3 design documents** in [`docs/superpowers/specs/`](superpowers/specs/) say *what* to build and *why*.
- **12 plans** in [`docs/superpowers/plans/`](superpowers/plans/), one for each milestone, say *how*: every file, function, test and command, step by step.
- **13 pull requests** record what happened during each build: decisions that changed the plan, questions for the owner, and items left for later.

This guide adds what those documents don't cover: where to start, the order to work in, the accounts to set up, the working method, and where the finished code differs from the plans.

> **The code is the final word.** Each plan was written before its milestone was built. When building uncovered a better way, the code went that way and the change was recorded, usually in the pull request. Where a plan and the code disagree, follow the code and the pull request.

## Contents

1. [What you end up with](#1-what-you-end-up-with)
2. [What you need](#2-what-you-need)
3. [How the project is organised](#3-how-the-project-is-organised)
4. [The working method](#4-the-working-method)
5. [The 12 milestones, in order](#5-the-12-milestones-in-order)
6. [Deploying](#6-deploying)
7. [Releasing](#7-releasing)
8. [Originality and legal rules](#8-originality-and-legal-rules)
9. [Command reference](#9-command-reference)

## 1. What you end up with

- An original real-time strategy game that runs in the browser. You gather food, wood, stone and gold, grow a town through three ages (Settlement, Kingdom, Empire), train an army and beat computer opponents.
- 10 campaign levels with 8 kinds of goal, on Beginner, Medium or Hard, plus free play on a random map.
- Stars, medals, achievements and unlocks, a cheat console (a cheated game earns nothing), and fog of war.
- Art and sound made in the project's own code. Nothing is borrowed from another game.
- Several players on one device, autosave with Continue, and save codes that bring a player's game to another device.
- The game is published on GitHub Pages at <https://sabuj000.github.io/realm-rts/>. A small save service runs on Vercel with an Upstash Redis store.
- 712 automated tests. Version 1.0.0 is released.

## 2. What you need

### Tools

| Tool | Version | Used for |
| --- | --- | --- |
| [Node.js](https://nodejs.org/) | 22.18 or newer (`.nvmrc` says 22) | Everything. Node runs the `.ts` scripts directly by type stripping. |
| Git and a GitHub account | any | Code, CI and GitHub Pages |
| Playwright's Chromium | the version in `package.json` | `npm run art` and browser checks. Run `npx playwright install chromium` once. |

Every other dependency is pinned to an exact version in `package.json`: TypeScript 6, Phaser 3.90, Vite 8, Vitest 5, ESLint 10, three.js (used only to make the art) and `@upstash/redis` (used only by the save service).

### Accounts

| Account | Plan | Needed for | Needed from |
| --- | --- | --- | --- |
| GitHub | Free | The repository, CI and GitHub Pages | Milestone 1 |
| [Vercel](https://vercel.com/) | Hobby (free, non-commercial) | The save service | Milestone 12 |
| [Upstash](https://upstash.com/) Redis, added through the Vercel Marketplace | Free | Storing saves | Milestone 12 |

Neither free plan can charge you unless you upgrade. Vercel's Hobby plan has no usage charges, and the Upstash Free plan needs no payment method, has auto-upgrade switched off, and allows 500,000 commands a month. If the save service reaches a limit, online saving stops until the next month, and the game keeps saving on each device.

## 3. How the project is organised

```
src/
  sim/       the rules of the game: pure, deterministic, no browser
    ai/      the computer opponent (economy and army)
  data/      numbers as JSON: units, buildings, research, difficulty, AI, cheats, rewards
  levels/    the 10 levels as JSON, plus index.ts to load and check them
  game/      between the rules and the screen: orders, selection, goals, fog, rewards, cheats, autosave
  render/    Phaser drawing: map, sprites, fog, minimap, health bars, sound
  ui/        HTML screens: start menu, level menu, HUD, results, rewards, players, cheat console
  save/      saves: progress, players on a device, save codes, the game in progress, sync with the service
  main.ts    startup: who's playing, which screen, then the game
art/         the 3D models and the page that renders them to sprite sheets
assets/      generated sprite sheets (every file is listed in CREDITS.md)
server/      the save service: a Vercel Function and a local dev server
scripts/     art, credits check, build check and the rules fingerprint
tests/       one folder for each src folder, plus server, art and legal
docs/        designs, plans, the release checklist and this guide
```

### The rules that hold the project together

These rules are in [`CLAUDE.md`](../CLAUDE.md) and [`CONTRIBUTING.md`](../CONTRIBUTING.md), and most are enforced by tools.

- **`src/sim/` is pure and deterministic.** No `phaser`, `window`, `document`, `Date` or `Math.random`; ESLint blocks them. Randomness comes from the seeded generator in `src/sim/rng.ts`. The simulation runs at 20 ticks a second, and `step(world, commands)` returns a new world.
  - *Why:* the same seed, difficulty and player orders always replay the same game. This makes the computer opponent testable, rules out cheating by the AI, and lets a game in progress be saved as plain data.
- **The computer issues the same commands a player does.** It gets no shortcuts.
- **Numbers live in `src/data/*.json`,** so balancing the game means editing data, not code.
- **Tests come first.** Every feature starts with a test that fails. `npm run check` runs the typecheck, lint, tests and credits check, and it must pass before every pull request.
- **Exact dependency versions,** with `package-lock.json` committed (and `server/package-lock.json` for the save service).
- **Comments:** a header in every file, a doc comment on every export, and *why* comments only where a line isn't obvious.
- **The rules fingerprint.** `npm run fingerprint` hashes every file the simulation plays by. A test fails when the rules change without a new rules version, so an old saved game is never resumed under new rules. A level's wording (title, story, hint, victory and defeat text) is left out, since the simulation never reads it: rewording a hint keeps saved games playable.

## 4. The working method

Every milestone went through the same steps. This method, more than any single piece of code, is what kept 12 milestones working together.

1. **Design.** Agree what to build and why. For a large change, write a design document with goals, non-goals, the approaches considered and the one chosen. Realm RTS has three: the [whole game](superpowers/specs/2026-12-20-realm-rts-design.md), [real-looking art](superpowers/specs/2026-12-31-real-art-design.md) and [save codes](superpowers/specs/2026-12-31-cloud-saves-design.md). The first one splits the game into milestones.
2. **Plan.** Turn the milestone into small tasks. Each task names its files, the exact function signatures, the tests with their expected values, and the commands to run. The plan also lists a **Review Focus**: the five ways the feature is most likely to break that its tests don't cover.
3. **Build, tests first.** For each task: write the test, watch it fail, write the code, watch it pass, run `npm run check`, commit. Keep a running log of progress and of every decision that departs from the plan, with the reason and what it would cost if it turned out wrong.
4. **Check in a real browser.** Drive the built game with Playwright at 1280×800 and check what a player would see. Some of the worst bugs were found only this way, such as every launch re-uploading the save because of a hidden write.
5. **Independent review.** A reviewer who didn't write the code reads the whole milestone against the design and plan, and grades each finding Critical, Important or Minor.
6. **One fix pass.** Fix every Critical and Important finding, each with a test that fails first. Minor findings become "Deferred items" in the pull request.
7. **Pull request.** The description lists what changed, how it was tested, the decisions for the owner to confirm and the deferred items. The owner reviews and merges. Nobody merges their own pull request.

Bannerwake was built with Claude (Claude Code). The owner set the goals, chose between the designs and approved every milestone. Claude wrote the designs, plans, code and tests, and a separate Claude session did each independent review. The method works just as well for a person working alone or in a team.

## 5. The 12 milestones, in order

Build them in this order. Each one leaves a game that runs and passes its tests.

| # | Milestone | Plan | Pull request |
| --- | --- | --- | --- |
| 1 | Project foundation | [foundation](superpowers/plans/2026-12-20-foundation.md) | [#1](https://github.com/sabuj000/realm-rts/pull/1) |
| 2 | Map and control | [map-control](superpowers/plans/2026-12-20-map-control.md) | [#2](https://github.com/sabuj000/realm-rts/pull/2) |
| 3 | Economy | [economy](superpowers/plans/2026-12-20-economy.md) | [#3](https://github.com/sabuj000/realm-rts/pull/3) |
| 4 | Combat | [combat](superpowers/plans/2026-12-20-combat.md) | [#4](https://github.com/sabuj000/realm-rts/pull/4) |
| 5 | Computer opponent and difficulty | [opponent](superpowers/plans/2026-12-30-opponent.md) | [#5](https://github.com/sabuj000/realm-rts/pull/5) |
| 6 | Ages and upgrades | [ages](superpowers/plans/2026-12-30-ages.md) | [#6](https://github.com/sabuj000/realm-rts/pull/6) |
| 7 | Campaign: 10 levels | [levels](superpowers/plans/2026-12-30-levels.md) | [#7](https://github.com/sabuj000/realm-rts/pull/7) |
| 8 | Rewards, unlocks, achievements and saves | [rewards](superpowers/plans/2026-12-30-rewards.md) | [#8](https://github.com/sabuj000/realm-rts/pull/8) |
| 9 | Cheat console and fog of war | [cheats](superpowers/plans/2026-12-30-cheats.md) | [#9](https://github.com/sabuj000/realm-rts/pull/9) |
| 10 | Art, sound, polish and release preparation | [release](superpowers/plans/2026-12-30-release.md) | [#10](https://github.com/sabuj000/realm-rts/pull/10), [#11](https://github.com/sabuj000/realm-rts/pull/11) |
| 11 | Real-looking art from 3D models | [real-art](superpowers/plans/2026-12-31-real-art.md) | [#12](https://github.com/sabuj000/realm-rts/pull/12) |
| 12 | Players, autosave and save codes | [cloud-saves](superpowers/plans/2026-12-31-cloud-saves.md) | [#13](https://github.com/sabuj000/realm-rts/pull/13) |

Each section below gives the milestone's goal, what it adds, where it lives, and what changed during the build. Read the plan for the steps and the pull request for the full list of deferred items.

### Milestone 1: Project foundation

**Goal:** an empty game that builds, tests and deploys, with the legal groundwork in place before any content exists.

- TypeScript (strict), Phaser, Vite, Vitest and ESLint, with exact versions.
- `LICENSE` (MIT for code), `ASSETS-LICENSE` (CC BY 4.0 for art and sound), `CREDITS.md`, a "not affiliated" disclaimer in the README, `CONTRIBUTING.md` and `CLAUDE.md`.
- The simulation core: a seeded Mulberry32 generator (`src/sim/rng.ts`), an immutable `World` and its `step` function (`src/sim/world.ts`), and a fixed-step loop at 20 ticks a second, capped at 5 ticks a frame (`src/sim/loop.ts`).
- ESLint rules that keep `src/sim/` pure.
- A first screen: a 64×64 checkered map that scrolls with the arrow keys or WASD, and a tick counter.
- `npm run check:credits`: fails if a file in `assets/` is missing from `CREDITS.md` or uses a license other than CC0-1.0, CC-BY-3.0 or CC-BY-4.0.
- CI (`.github/workflows/ci.yml`) and deployment to GitHub Pages (`deploy.yml`), plus `npm run check:build`, which confirms every asset address starts with `/realm-rts/`.

**Set up once:** in the repository's Settings → Pages, set Source to **GitHub Actions**.

### Milestone 2: Map and control

**Goal:** a map you can move units around on.

- Terrain from the seed (grass, forest, water), with the start area kept clear and every walkable tile reachable (`src/sim/terrain.ts`).
- A* pathfinding in 8 directions, with no corner cutting and fixed tie-breaking so paths are deterministic (`src/sim/pathfinding.ts`).
- 5 starting workers (`src/data/units.json`), and orders as `Command` values passed to `step`.
- Selection by click, by dragging a box, or with control groups, and right-click to send units anywhere (`src/game/selection.ts`).
- A minimap that shows the whole map and moves the camera when clicked.

**Changed during the build:** terrain and pathfinding share one move rule (`canStep`, `reachableFrom`). `Session.previousWorld()` was added for smooth drawing between ticks. Alt+1–9 also saves a group, because Chrome and Edge on Windows reserve Ctrl+number. The minimap is a second camera over the same scene.

### Milestone 3: Economy

**Goal:** workers gather, buildings go up, and the town center trains more workers.

- Resources on the map: berries, stone and gold near the start, more further out. Starting stock: food 200, wood 200, stone 150, gold 100.
- Houses, farms, lumber camps and mines, with a green or red outline while placing and a reason when a spot is refused (`src/sim/buildings.ts`).
- Gathering: workers carry 10 at a time to the nearest reachable drop-off (`src/sim/gathering.ts`, `src/sim/economy.ts`).
- Training: the town center queues up to 5 workers, paid when queued and refunded in full when cancelled.
- The HUD: resources, population and the build panel (`src/ui/hud.ts`).

**Watch out:** with 5 starting workers and the town center's 5 population, the population starts full, so a house must come first. This was kept on purpose. To change it, raise `townCenter.population` in `src/data/buildings.json`.

### Milestone 4: Combat

**Goal:** units fight.

- Spearmen, swordsmen, archers and cavalry, from the barracks, archery range and stable. Each kind has a bonus against another.
- All strikes in a tick are decided first and then land together, so two units can kill each other. Damage per strike is `max(1, attack + bonus − armor)` (`src/sim/combat.ts`).
- Towers, and raids from an enemy camp that grow each time until the camp is destroyed (`src/sim/raids.ts`, `src/data/raids.json`).
- Orders: right-click to attack, A then click to attack-move.

**Changed during the build:** A is attack-move only, not scrolling. A target the player ordered stays the target, even with enemy units nearby.

### Milestone 5: Computer opponent and difficulty

**Goal:** an enemy that plays the game by the same rules.

- The computer starts like the player, with a town center and 5 workers. It trains workers, shares them between resources, follows a build order and adds houses in time (`src/sim/ai/economy.ts`, `src/data/ai.json`).
- Its army trains soldiers, answers your most common soldier class, defends its base and sends growing waves (`src/sim/ai/military.ts`).
- Difficulty sets its starting resources (70/100/130%), gathering rate (0.8×/1×/1.2×), first attack (8/5/3 minutes), how often it counter-attacks, and whether hurt soldiers fall back (`src/data/difficulty.json`).
- A start menu to pick the difficulty (keys 1–3, or `?difficulty=hard` in the address).

**The key decision:** the AI only issues player commands, applied in `step`. Games replay exactly, and the AI can't cheat.

### Milestone 6: Ages and upgrades

**Goal:** a town that grows through Settlement, Kingdom and Empire.

- Age advances and 8 upgrades, researched at buildings and queued like training (`src/sim/research.ts`, `src/sim/upgrades.ts`, `src/data/research.json`).
- New units: the healer (`src/sim/healing.ts`) and the siege ram, plus the workshop.
- The AI researches too. Beginner stops at Kingdom; Medium reaches Kingdom within 10 minutes; Hard reaches Empire with a ram within 20. Tests check this on five maps.

**Changed during the build:**
1. The AI's worker split changed from 45/35/15/5 to 35/30/30/5 (food/wood/gold/stone), and a building that trains a unit kind the army lacks trains first.
2. Locked research is listed but greyed out.
3. Locked buttons stay clickable and show the reason.
4. Two healers on one unit both heal it, up to its full hit points. Healers also heal rams.
5. Research counts down from the tick it is queued, as training does.

### Milestone 7: Campaign, 10 levels

**Goal:** a campaign with goals, a win and a loss.

- A level menu, then difficulty, then a briefing, then the game (`src/ui/levelMenu.ts`). `?level=3&difficulty=hard` opens a level directly; `?seed=` opens free play.
- 10 levels as JSON (`src/levels/01.json` to `10.json`) with 8 kinds of goal: gather, train, survive raids, destroy a building, reach an age, escort a caravan, hold flags, defeat every enemy (`src/sim/mission.ts`, `src/game/objectives.ts`).
- Levels 8–10 add a second computer player, sometimes allied with the first (`src/sim/teams.ts`).
- A goal panel with live progress, hints by difficulty, marks on the map, and a Victory or Defeat screen (`src/ui/result.ts`).

### Milestone 8: Rewards, unlocks, achievements and saves

**Goal:** a reason to replay, and progress that is never lost.

- 1–3 stars per win (the win, a time limit, a bonus goal), and a medal for the difficulty: bronze, silver or gold (`src/game/rewards.ts`).
- Levels unlock in order. 15 achievements. Banner colours, building styles and free play unlock with stars (`src/data/unlocks.json`, `src/data/achievements.json`).
- A rewards screen (press R on the level menu) with export and import of progress.
- Saves in `localStorage` (`src/save/progress.ts`). Every read is checked. A damaged save is backed up, a save from a newer version is never overwritten, and saves from two tabs are combined.
- Difficulty tuning on the bandit levels.

### Milestone 9: Cheat console and fog of war

**Goal:** cheats for fun that don't spoil rewards, and fog that hides what you haven't seen.

- Press Enter in a game, type a code and press Enter. The 7 codes are `full larder`, `timber`, `bedrock`, `golden hour`, `clear skies`, `quick hands` and `victory now` (`src/data/cheats.json`, `src/sim/cheats.ts`).
- Cheats are ordinary simulation orders, so they replay exactly. A cheated game earns nothing and shows a "Cheats on" badge.
- Fog of war: unexplored, explored and visible (`src/game/fog.ts`, `src/render/FogLayer.ts`).

**Changed during the build:** the design's example code "harvest moon" became `full larder`, because *Harvest Moon* is the title of a game series. None of the code words comes from another game. The town center's sight is 12 tiles rather than the planned 4, so level 1 (the tutorial) starts with every resource in sight.

### Milestone 10: Art, sound, polish and release preparation

**Goal:** a game ready to publish.

- Goal text that reads naturally, a level checker that catches mistakes in level files, and layout fixes for narrow windows.
- Scripted playtest bots that play levels 4 and 6 on every difficulty (`tests/sim/playtest.test.ts`).
- The first art, drawn in code, with a Detailed/Simple graphics setting; sound made in code (`src/render/audio.ts`, `src/data/sounds.json`).
- The release checklist (`docs/release-checklist.md`). Pull request #11 dated the 1.0.0 changelog entry.

**Changed during the build:** level 6's data stayed unchanged; the plan's idea that a lone caravan could win came from a test run where soldiers walked beside it. `?debug=1` exposes the scene for browser checks. It's harmless, but it allows cheating without the badge.

**Left to the owner:** the age name "Empire" should be part of the trademark and legal review.

### Milestone 11: Real-looking art from 3D models

**Goal:** art that looks like a real game, made entirely in the project's code.

- Original 3D models built in code with three.js (`art/models/`), rendered to sprite sheets by `npm run art` (`scripts/art.ts`). It opens `art/page.html` in headless Chromium with software rendering, so it works without a graphics card, and writes `assets/sprites/` and `docs/images/contact-sheet.png`. A full run takes a few minutes; commit what it writes.
- 8 units (plus bandit versions) in 8 directions and 6 poses; 11 buildings in 3 wall styles with construction and farm stages; nature and ground tiles. Team colours are tinted at run time.
- Depth-sorted sprites with walk, work, attack and death poses (`src/render/SpriteLayer.ts`, `pose.ts`, `spriteAssets.ts`), and a click selects the frontmost opaque picture (`src/game/selection.ts`).
- Simple graphics stays as the fallback if the sheets can't load.

**Left to check:** the frame rate with 200 units on a real graphics card, and whether every unit is easy to recognise (see the contact sheet).

### Milestone 12: Players, autosave and save codes

**Goal:** players come back, on any device, without accounts.

- "Who's playing?" at startup. Each player has a name and a private save code of four words and four digits, such as `oak-river-falcon-lamp-7342` (`src/save/code.ts`, `src/data/codeWords.json`, `src/save/players.ts`, `src/ui/players.ts`).
- Autosave every 30 seconds, when the page is hidden and when it closes, and **Continue (C)** on the level menu (`src/game/autosave.ts`, `src/save/game.ts`).
- The save service (`server/api/saves.ts`): the browser hashes the code with SHA-256 and sends only the hash. Saves are gzipped, and each upload merges with the online copy first (`src/save/cloud.ts`, `src/save/sync.ts`).
- The player panel on the rewards screen: code, status, rename, remove, delete the online save, export and import.
- A "Saves and privacy" section in the README.

**Decisions made during the build** (the ones most worth knowing):
- The word list leaves out words that could read as rude, violent or culturally loaded, and near-twins such as rain and rainy.
- New and migrated players start as "not yet uploaded", so a code works on another device at once.
- Startup waits up to 2 seconds for the online copy, so a player on a second device sees their stars on the first menu.
- Every write to the device's save starts from what is stored at that moment, so one tab can't erase another tab's win.
- When storage is full, the current player's game in progress is dropped first, and everyone's only if that still doesn't fit.
- A damaged player record is backed up before it is dropped. A stored code keeps working even if one of its words leaves the list.
- The save for a closing page is prepared at each autosave, so it can be sent the moment the page closes.
- "Remove from this device" warns when the latest progress isn't online yet.
- Export leaves the code out, because exported files get shared.

### After 1.0: The launch page and the opening story

**Goal:** the screens before play look like a finished game: a painted launch page, the same backdrop behind every menu, a short opening story, and a theme tune. Inspired by the drama of classic strategy games' openings, with nothing taken from any of them.

- Five wide scenes of the valley (`art/scenes.ts`, new scenery in `art/models/props.ts`), rendered by `npm run scenes` with the same three.js studio as the sprites, and kept as WebP files in `assets/scenes/` (about 40–75 KB each).
- The backdrop behind every menu, with a slow drift that stops for Simple graphics or reduced motion, and a dark gradient if a picture can't load (`src/ui/backdrop.ts`, `src/ui/theme.css`).
- The launch page with large buttons, and the campaign list with each level's banner colour and a strip of its real map (`src/ui/levelMenu.ts`, `src/ui/levelLook.ts`, `levelTerrain` in `src/sim/level.ts`).
- The story: five panels of two lines each (`src/data/story.json`, `src/ui/story.ts`). It plays once per player, and the flag (`storySeen`) is kept with progress, so it travels with the save code.
- The theme: an original 16-bar tune in D minor turning to F major, written as note names in `src/data/theme.json` and played with Web Audio oscillators (`src/game/theme.ts`, `src/render/music.ts`).

**Decisions made during the build** (the ones most worth knowing):
- The story never plays by itself when `?level=` or `?seed=` picks the game, or when the browser can't save (it would replay on every visit).
- The story hears every key first and stops it, so pressing 1 during the story can't start level 1.
- Turning Sound off on the rewards screen stops the theme at once; it fades out when a level starts.
- Splitting `levelTerrain` out of the level setup changed no rule, so the rules fingerprint was refreshed without raising the rules version, and saved games still continue.

### After 1.0: Epic visuals

**Goal:** a match looks as real as the launch page: land with hills, wet shores and shining water; tracks, dust, sparks, fire and smoke; a thin mist with sun beams; one colour grade; and units with glossy metal and soft contact shadows. The game stays 2D and fast; Simple graphics is unchanged.

- One pure ground model (`src/render/ground/model.ts`) turns a map and its seed into height, colour and wetness, with one shared sun (`SUN`, 48° up). Two renderers use it:
  - `npm run grounds` (`art/groundBake.ts`, `scripts/grounds.ts`) renders each campaign level's ground in real 3D: a mesh of the land, the physical sky as light, sun shadows, a roughness map so wet ground shines and dry ground stays matte, and a rippled, clear-coated water sheet. It writes `assets/grounds/level-NN.webp` at 32 px per tile, each under 450 KB.
  - Free play has random maps, and three.js is not shipped in the game, so the same model is painted in plain JavaScript (`src/render/ground/paint.ts`) with the same sun, at 16 px per tile and stretched over the map. A level whose picture fails to load is painted too (`src/render/ground/source.ts`).
- The effects (`src/render/effects/`) follow pure rules in `src/game/effects.ts`: where blows land, which buildings burn (complete ones below half hp, and for 20 s the ruins of those that fall), where the ground is mud, and whether the human side may see it. They use the fog rule the sprites and sounds use, so no effect gives away a hidden move.
- Tracks are printed into one map-sized texture and fade over about a minute, so long matches never grow black roads.
- A frame-rate guard watches the last 120 frames. When the median frame is slower than 40 ms (under 25 frames a second, so a display capped at 30 by a battery saver keeps everything), it turns off bloom, then mist and beams, then grading, then half the particles. It never turns them back on in the same match.
- Reduced motion keeps only the still effects: grading, tracks and a steady fire glow.
- The sprite studio (`art/scene.ts`) now uses physical materials lit by the same sky and sun as the ground, with `metal()` for helmets, blades, shield bosses and iron fittings, and a soft contact pool under every model.

**Decisions made during the build** (the ones most worth knowing):
- The sun moved from 40° to 48°: lower, and the sprites' shadows ran out of their frames. Shadows that still reach a frame's edge fade over its last 8 pixels.
- The cast shadow was lightened so that, where it overlaps the contact pool, the two stay below the alpha at which a pixel can be clicked.
- The tracks fade by the clock, not by adding up frame times: Phaser caps each frame's time, so on a slow machine summed frame times fall behind.
- Motion blur was left out on purpose: it smears units in a game that is mostly panning.
- A 64×64 free-play map must show its ground within 1.5 s of the match starting. Painting it at full size took 1.8–2.6 s in headless Chromium. Three changes brought it to about 0.6 s: painting at half resolution (it looks the same once smoothed), each noise layer remembering its last cell, and setting up the effects after the first frame.

## 6. Deploying

### The game (GitHub Pages)

1. In the repository's Settings → Pages, set Source to **GitHub Actions**.
2. Push to `main`. The Deploy workflow runs `npm run check`, builds, runs `check:build` and publishes `dist/`.
3. The site is at `https://<your-user>.github.io/realm-rts/`. If the repository has a different name, change `base` in `vite.config.ts` to match.

### The save service (Vercel and Upstash)

The service is self-contained in `server/`, with its own `package.json` and lockfile.

1. **Create a Vercel project** linked to the GitHub repository, with Root Directory `server`, no framework preset, and Node.js 22 or newer. The project name sets its address: `realm-rts-saves` gives `https://realm-rts-saves.vercel.app`.
2. **Keep Standard deployment protection.** It protects preview deployments but leaves the production address public, which the game needs.
3. **Add Upstash Redis** from the project's Storage tab (Vercel Marketplace), choose the **Free** plan and connect it to the project for Production and Preview. This sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`, which the service reads. It also accepts `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`. Never commit these values.
4. **Point the game at the service.** `src/data/service.json` holds the address (`{ "url": "https://realm-rts-saves.vercel.app" }`). For local testing, set `VITE_SAVE_SERVICE_URL` instead.
5. **Check the allowed sites.** `ORIGINS` in `server/api/saves.ts` lists the sites that may use the service: the Pages address and the two local Vite ports. Change it if your game lives elsewhere.
6. **Merge to `main`.** Vercel deploys from `main`.
7. **Check it.** Replace `<64 zeros>` with 64 zero characters:

   ```bash
   curl -i -H 'Origin: https://sabuj000.github.io' https://realm-rts-saves.vercel.app/api/saves/<64 zeros>
   ```

   Expect `404` and `access-control-allow-origin: https://sabuj000.github.io`. A Vercel login page means the protection is blocking players.

**Built-in limits:** 60 requests a minute per address, 10 writes a minute per save, 256 KB per save, and saves expire 12 months after their last write. What is stored, and where, is described in the README's "Saves and privacy" section.

**Local testing:** `npm run saves:dev` runs the service on <http://localhost:8787> with saves kept in memory. Start the game against it with `VITE_SAVE_SERVICE_URL=http://localhost:8787 npm run dev`.

## 7. Releasing

Follow [`docs/release-checklist.md`](release-checklist.md): the legal review, the owner's trademark search, green CI and Deploy, the live save service, CORS, and a save-code round trip on the live site. Then the owner tags the release (`vX.Y.Z`) and publishes it on GitHub. Move the changelog's `Unreleased` section under the new version first.

## 8. Originality and legal rules

These came first, before any feature, and they apply to every change:

- **Original content only.** No names, art, sounds, text, stats, UI layouts or cheat words from Age of Empires or any other game. When a word turns out to be another game's title, replace it, as `harvest moon` was.
- **Art and sound made in the project,** in code, so their origin is never in doubt. Any file added to `assets/` needs a `CREDITS.md` row with author, source address and license (CC0-1.0, CC-BY-3.0 or CC-BY-4.0). `npm run check:credits` enforces this. `tests/legal.test.ts` checks that no other game's names or cheat words appear in what players read, and that the license files are in place.
- **Licenses:** code under MIT (`LICENSE`), art and sound under CC BY 4.0 (`ASSETS-LICENSE`).
- **A disclaimer** in the README says the game isn't affiliated with any other game or company.
- **The title is "Bannerwake"**, which replaced the working title "Realm RTS". It still needs the owner's trademark search, so don't call the name cleared before then. The repository, web addresses and save keys keep `realm-rts`, so links and saves keep working.
- **Privacy:** the game has no accounts or tracking. The save service keeps only the chosen name, progress and game in progress, under a hash of the code, and the README says so in plain language.

## 9. Command reference

| Command | What it does |
| --- | --- |
| `npm install` | Install the exact dependency versions |
| `npm run dev` | Run the game locally (usually <http://localhost:5173/realm-rts/>) |
| `npm run check` | Typecheck, lint, tests and credits check: run before every pull request |
| `npm test` | Run the tests only |
| `npm run build` | Build the site into `dist/` |
| `npm run check:build` | Confirm the built site's addresses start with `/realm-rts/` |
| `npm run preview` | Serve the built site |
| `npm run art` | Render the sprite sheets from the 3D models (a few minutes) |
| `npm run scenes` | Render the menu and story backdrops from `art/scenes.ts` (about 10 seconds) |
| `npm run grounds` | Bake each campaign level's real-lit ground into `assets/grounds/` (about a minute; add level numbers to bake only those) |
| `npm run fingerprint` | Update the rules fingerprint after a change to the game's rules |
| `npm run saves:dev` | Run the save service locally, with saves kept in memory |
