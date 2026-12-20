# Realm RTS: design

Date: 2026-12-20 · Status: draft for approval · Working title only (see Legal, "Name")

## 1. Intent

An original, open-source real-time strategy (RTS) game in the classic "build a town, advance through ages, beat the enemy" genre that the owner grew up playing. It must feel like that genre while copying nothing from any specific game. Legal safety is the first priority; clean, efficient, well-documented code is the second; content (10 levels) is the third.

## 2. Goals, non-goals, anti-goals

**Goals (version 1)**
- Single player against computer opponents, played in a desktop web browser.
- 10 hand-made levels, each playable on Beginner, Medium or Hard.
- Rewards for finishing a level: 1 to 3 stars, unlocks and medals.
- Cheat codes, typed into an in-game console.
- Progress saved automatically in the browser.
- Open source: anyone can read, run, change and contribute.

**Non-goals (version 1)**
- Online or local multiplayer.
- Mobile or touch controls.
- A map editor, mods, or a random-map generator.
- Voice acting or cinematic cut-scenes.

**Anti-goals (a failure even if the game works)**
- Anything a player would recognise as taken from Age of Empires or any other specific game: names, art, sounds, music, icons, UI layout, unit stats, campaign stories or cheat words.
- Any asset in the repository without a recorded source and license.
- Cheat codes that earn real rewards.
- Code that is commented line by line instead of explained where it matters (see section 8).

## 3. Legal checklist (not legal advice)

Generally, game mechanics and genres are not protected by copyright, but art, audio, text, code, characters, distinctive presentation and trademarks are. The project stays safe by following these rules, which are checked before every release:

| Area | Rule |
| --- | --- |
| Name | No "Age of …", "Empires" or similar. Before the first public release, search the US (USPTO) and EU (EUIPO) trademark databases and app stores for the final title. "Realm RTS" is a working title only. |
| Art and audio | Only assets we make, or assets under CC0 or CC-BY (for example Kenney.nl or OpenGameArt.org, checking each file's own license). Never use ripped or "fan" assets, even as placeholders. |
| Credits | `CREDITS.md` lists every asset file: author, source URL and license. CI fails if a file in `assets/` is missing from it. |
| Factions | Three invented civilizations, loosely inspired by real history (history is free to use) but with their own names, look and bonuses. |
| Numbers | Unit costs, hit points and tech trees designed from scratch in our own data files, not copied from any game's tables. |
| UI | Our own layout and style; don't reproduce another game's distinctive screen layout, fonts or icons. |
| Cheats | Our own cheat words. None of the well-known cheat phrases from other games. |
| Licenses | Code under MIT (`LICENSE`); original art and audio under CC-BY 4.0 (`ASSETS-LICENSE`). Contributors agree that their contributions use these licenses (stated in `CONTRIBUTING.md`). |
| AI-written code | Code written with AI help is reviewed and tested like any other code; no third-party code is pasted in without its license. |
| Disclaimer | README states the game is fan-inspired by the RTS genre and not affiliated with any other game or company. |

## 4. The game

### Factions (original, 3)
Each has one economic bonus, one military bonus and one unique unit. Names and themes to be chosen during the content phase. For example, a river-trading people, a mountain clan and a steppe horse people.

### Economy
- Four resources: food, wood, stone, gold.
- Workers gather and carry resources to a drop-off building.
- Population limit raised by houses.

### Ages
Three ages (working names: Settlement, Kingdom, Empire). Advancing costs resources and time and unlocks new buildings, units and upgrades.

### Units (about 8, rock-paper-scissors counters)
Worker, spearman (beats cavalry), swordsman (all-rounder), archer (beats infantry), cavalry (beats archers), siege ram (beats buildings), healer, plus one unique unit per faction. All stats live in data files (`src/data/*.json`), not in code.

### Buildings (about 10)
Town center, house, farm, lumber camp, mine, barracks, archery range, stable, workshop (siege), wall and tower.

### Controls
Mouse to select and give orders, drag a box to select a group, number keys for control groups, right-click to move or attack, a minimap, keyboard shortcuts for building.

### Fog of war
Unexplored areas are black; explored areas out of sight are greyed out.

## 5. Levels, difficulty, rewards, cheats

### 10 levels (a short campaign with its own story)
Each level teaches one idea and has one main goal:

| # | Main goal | Teaches |
| --- | --- | --- |
| 1 | Gather 200 of each resource | Economy basics |
| 2 | Build a barracks and train 10 soldiers | Building and training |
| 3 | Survive 5 raids | Defense and walls |
| 4 | Destroy the bandit camp | Attacking |
| 5 | Advance to the second age | Ages and upgrades |
| 6 | Escort a caravan across the map | Moving groups |
| 7 | Hold three flags for 3 minutes | Map control |
| 8 | Defeat one full AI opponent | Complete game |
| 9 | Defeat two allied AI opponents | Unit counters at scale |
| 10 | Final battle: destroy the rival capital | Everything |

The levels are written as data files (`src/levels/NN.json`) so new levels need no code changes.

### Difficulty
Difficulty changes how the enemy plays, not only its numbers:

| | Beginner | Medium | Hard |
| --- | --- | --- | --- |
| Enemy starting resources | −30% | normal | +30% |
| Enemy gathering rate | 0.8× | 1.0× | 1.2× |
| First enemy attack | after 8 min | after 5 min | after 3 min |
| Enemy uses unit counters | no | sometimes | yes |
| Enemy retreats damaged units | no | no | yes |
| Hints shown | yes | on request | no |

### Rewards
- **Stars per level (1–3):** 1 for winning, +1 for finishing under a target time, +1 for a level-specific bonus (for example, losing no buildings). Higher difficulty shows a medal (bronze, silver, gold) next to the stars.
- **Unlocks:** star totals unlock the second and third factions, cosmetic building styles and banner colours, and a bonus "free play" map after level 10.
- **Victory screen:** stars animate in, stats (time, units trained, resources gathered), and anything newly unlocked.
- **Achievements:** about 15 (for example, "Win level 3 without walls").

### Cheats
- Press Enter, type a code and press Enter again. Codes are our own, for example: `harvest moon` (+1000 food), `timber` (+1000 wood), `bedrock` (+1000 stone), `golden hour` (+1000 gold), `clear skies` (reveal map), `quick hands` (instant build), `victory now` (win level).
- Using any cheat marks the level "cheated" for that playthrough: it can still be won, but gives no stars, unlocks or achievements. A small icon shows cheats are on.

## 6. How it is built (owner's decisions and builder's defaults)

**Decided with the owner:** a standalone, open-source repository (`sabuj000/realm-rts`).

**Builder's calls (proposed; the owner may change them):**
- **Language:** TypeScript (strict mode).
- **Engine:** Phaser 3 (MIT license) for drawing, input, camera, sound and scenes; Vite for building; Vitest for tests.
- **Simulation kept apart from drawing:** all game rules run in a pure, deterministic simulation (`src/sim/`) on a fixed tick (20 ticks per second) with a seeded random number generator. Phaser only draws the current state and sends player commands to the simulation. This makes the rules testable without a browser, makes bugs reproducible from a seed and a command list, and leaves room for multiplayer later.
- **Performance targets:** 60 frames per second with 300 units on a mid-range laptop. Approaches: a spatial grid for "who is near me" lookups, A* pathfinding on a tile grid with cached flow fields for groups, object pooling (no new objects per frame), and sprite atlases.
- **Computer opponent:** a simple layered AI: an economy manager (build order from data), a military manager (attack waves sized by difficulty) and per-unit behaviours (attack nearest threat, retreat when hurt on Hard).
- **Saves:** progress (stars, unlocks, settings) in `localStorage`, with a version number for future migrations. Mid-level saves are out of scope for version 1.
- **Hosting:** a static site on GitHub Pages, deployed by GitHub Actions; no server.
- **Quality gates in CI:** type check, lint, unit tests for the simulation, and the `CREDITS.md` asset check.

## 7. Repository layout

```
realm-rts/
  src/
    sim/        game rules: units, combat, economy, AI (no Phaser imports)
    render/     Phaser scenes and sprites
    ui/         menus, HUD, victory screen, cheat console
    data/       units, buildings, factions, techs (JSON)
    levels/     01.json … 10.json
    save/       progress storage
  assets/       art and audio, every file listed in CREDITS.md
  tests/        simulation tests
  docs/         design and contributor docs
  LICENSE  ASSETS-LICENSE  CREDITS.md  CONTRIBUTING.md  README.md
```

## 8. Code style and comments

The owner asked for optimized, commented code. The approach:
- Every file starts with a short header: what it is for and how it fits in.
- Every exported function and type has a doc comment: what it does, its inputs, its result.
- Any line whose purpose isn't obvious (a formula, a performance trick, a workaround) gets a comment explaining **why**.
- Obvious lines are not commented, because comments that repeat the code go stale and hide the important ones.

## 9. Build order (milestones)

1. **Foundation:** repository, licenses, CI, empty Phaser scene, simulation tick loop, seeded random number generator.
2. **Map and control:** tile map, camera scrolling, selecting and moving units, pathfinding.
3. **Economy:** workers, gathering, drop-off, buildings, population.
4. **Combat:** attack, hit points, counters, death, towers.
5. **Computer opponent and difficulty.**
6. **Ages and upgrades.**
7. **Levels 1–10, goals, victory and defeat.**
8. **Rewards, unlocks, achievements and saves.**
9. **Cheat console.**
10. **Art, sound, polish; legal checklist; first public release.**

Each milestone ends with something playable.

## 10. Risks and limitations

| Risk | Impact | Plan |
| --- | --- | --- |
| Scope: RTS is one of the largest genres | Project stalls | Strict version 1 scope (section 2); a playable build at every milestone |
| Pathfinding for many units | Units get stuck, slow game | Grid A* plus flow fields; tests with 300 units |
| AI feels dumb or unfair | Boring or frustrating | Difficulty tuned by behaviour, playtesting each level on all three settings |
| Art quality | Looks amateur | One consistent simple style using a single CC0 pack, then replace gradually |
| Browser performance varies | Lag on weak machines | Graphics quality setting; caps on unit counts |
| Name conflicts | Forced rename | Trademark search before first public release |
| Saves lost when browser data is cleared | Lost progress | Export/import progress file |

## 11. Left to the builder

Exact stats and costs, faction names and themes, level maps and story text, art style choice among CC0 packs, AI build orders. All within the rules above.

## 12. Open question for the owner

- Main purpose of version 1: personal play, a community open-source project, or a portfolio piece. This affects how much contributor documentation and polish go into milestone 1.
