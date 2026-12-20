# Realm RTS Milestone 1 (Foundation) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A runnable, open-source project skeleton: a browser page showing an empty tile map driven by a deterministic 20-ticks-per-second simulation, with licenses, an asset-credits check, tests, CI and GitHub Pages deployment.

**Architecture:** Game rules live in `src/sim/` as pure, deterministic TypeScript with no Phaser import. `src/game/session.ts` connects the simulation to real time through a fixed-step loop. Phaser (`src/render/`) only draws and forwards input. Milestones 2–10 each get their own plan built on these interfaces.

**Tech Stack:** TypeScript 6.0.x (strict), Phaser 3.90.0, Vite 8, Vitest 5, ESLint 10 + typescript-eslint 8, Node ≥ 22.18, GitHub Actions, GitHub Pages.

**Spec:** `docs/superpowers/specs/2026-12-20-realm-rts-design.md`

## Global Constraints

- License: code MIT (`LICENSE`); original art and audio CC-BY 4.0 (`ASSETS-LICENSE`).
- Every file in `assets/` is listed in `CREDITS.md` with author, source URL and license; CI fails otherwise. Allowed licenses: `CC0-1.0`, `CC-BY-3.0`, `CC-BY-4.0`.
- No name, art, audio, text, stats, UI layout or cheat words from Age of Empires or any other game. "Realm RTS" is a working title.
- README states: fan-inspired by the RTS genre, not affiliated with any other game or company.
- `src/sim/` must not import `phaser` or touch `window`, `document`, `Date` or `Math.random` (enforced by ESLint).
- Simulation tick rate: 20 ticks per second (50 ms per tick).
- Comments (spec section 8): every file starts with a header comment (purpose, how it fits in); every exported function and type has a doc comment; any non-obvious line gets a comment explaining *why*. Obvious lines get no comment.
- Pin exact dependency versions in `package.json` (no `^`), commit `package-lock.json`.
- Work on branch `feat/foundation`; one commit per task.

## Review Focus

1. **Tab hidden for minutes, then shown again:** the browser reports a huge frame gap. The game must not freeze or run thousands of ticks; it runs at most 5 ticks that frame and drops the rest. (Task 3)
2. **Same seed played twice:** identical world state after the same number of ticks. (Tasks 2, 3)
3. **Odd seeds** (0, negative, fractional, larger than 2³²): the random number generator still returns numbers in [0, 1) and stays deterministic. (Task 2)
4. **Asset in a nested folder, with a space in its name, or under a non-commercial license:** the credits check flags missing or disallowed entries and ignores `.gitkeep`. (Task 4)
5. **Site served from `https://sabuj000.github.io/realm-rts/`:** built asset URLs start with `/realm-rts/`, so the page doesn't load blank. (Task 6)

---

### Task 1: Project scaffold, licenses and docs

**Files:**
- Create: `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `eslint.config.js`, `index.html`, `.gitignore`, `.nvmrc`
- Create: `LICENSE`, `ASSETS-LICENSE`, `CREDITS.md`, `README.md`, `CONTRIBUTING.md`, `CLAUDE.md`, `assets/.gitkeep`
- Test: `tests/smoke.test.ts`

**Interfaces:**
- Produces: npm scripts `dev`, `build`, `preview`, `test`, `typecheck`, `lint`, `check:credits` (script added in Task 4), and `check` (runs typecheck, lint, test, check:credits in order).

- [ ] **Step 1: Write the failing test** `tests/smoke.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { TICK_RATE } from '../src/sim/constants.ts'

describe('project setup', () => {
  it('exposes the simulation tick rate', () => {
    expect(TICK_RATE).toBe(20)
  })
})
```

- [ ] **Step 2: Create `package.json`, install, run the test to verify it fails**

`package.json`: `"name": "realm-rts"`, `"private": true`, `"type": "module"`, `"license": "MIT"`, `"engines": { "node": ">=22.18" }`. Dependencies: `phaser@3.90.0`. Dev dependencies: `typescript@6.0.3`, `vite@8.4.4`, `vitest@5.1.2`, `eslint@10.17.0`, `@eslint/js@10.0.1`, `typescript-eslint@8.76.0`, `@types/node@22`.
Run: `npm install && npx vitest run tests/smoke.test.ts`
Expected: FAIL, cannot find module `../src/sim/constants.ts`.

- [ ] **Step 3: Create `src/sim/constants.ts`** exporting `TICK_RATE = 20` and `TICK_MS = 1000 / TICK_RATE` with doc comments.

- [ ] **Step 4: Add the configuration files**
- `tsconfig.json`: `strict`, `noUncheckedIndexedAccess`, `allowImportingTsExtensions`, `noEmit`, `module`/`moduleResolution` `"bundler"`, `target` `"ES2022"`, `include` `["src", "tests", "scripts", "*.ts"]`.
- `vite.config.ts`: `base: '/realm-rts/'`; Vitest `test.include: ['tests/**/*.test.ts']`, `environment: 'node'`.
- `eslint.config.js`: recommended + typescript-eslint recommended. For `src/sim/**`: `no-restricted-imports` for `phaser`, and `no-restricted-globals` / `no-restricted-properties` for `window`, `document`, `Date`, `Math.random`.
- `index.html`: `<div id="game"></div>` and `<script type="module" src="/src/main.ts">`; title "Realm RTS (prototype)".
- `.gitignore`: `node_modules`, `dist`. `.nvmrc`: `22`.

- [ ] **Step 5: Write the legal and contributor docs**
- `LICENSE`: standard MIT text, copyright "2026 sabuj000 and Realm RTS contributors".
- `ASSETS-LICENSE`: a statement that original art and audio in `assets/` are under CC-BY 4.0, a link to `https://creativecommons.org/licenses/by/4.0/legalcode`, and that third-party assets keep their own license as listed in `CREDITS.md`.
- `CREDITS.md`: intro line, then a table with the header `| File | Author | Source | License |` and no rows yet.
- `README.md`: what the game is, how to run it (`npm install`, `npm run dev`), the disclaimer from Global Constraints, and the license summary.
- `CONTRIBUTING.md`: contributions are accepted under MIT (code) / CC-BY 4.0 (original assets), the asset rules from the spec's legal table, the comment style, and "run `npm run check` before opening a pull request".
- `CLAUDE.md`: the Global Constraints above, as rules for coding agents.

- [ ] **Step 6: Run all checks**

Run: `npm test && npm run typecheck && npm run lint`
Expected: 1 test passes; typecheck and lint report no errors.

- [ ] **Step 7: Commit** all files above with message `Set up project, licenses and contributor docs`.

---

### Task 2: Seeded random number generator

**Files:**
- Create: `src/sim/rng.ts`
- Test: `tests/sim/rng.test.ts`

**Interfaces:**
- Produces:
  - `type Rng = { next(): number; int(min: number, max: number): number; state(): number }`
  - `createRng(seed: number): Rng`: seed normalized to an unsigned 32-bit integer (`seed >>> 0` after `Math.trunc`; non-finite seeds become 0).
  - `restoreRng(state: number): Rng`: continues exactly where `state()` was taken.
  - `next()` returns a float in [0, 1); `int(min, max)` returns an integer in [min, max] inclusive and throws `RangeError` if `max < min`.

- [ ] **Step 1: Write the failing tests** `tests/sim/rng.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createRng, restoreRng } from '../../src/sim/rng.ts'

const take = (seed: number, n: number) => {
  const rng = createRng(seed)
  return Array.from({ length: n }, () => rng.next())
}

describe('rng', () => {
  it('is deterministic for the same seed', () => {
    expect(take(42, 100)).toEqual(take(42, 100))
  })
  it('differs between seeds', () => {
    expect(take(1, 10)).not.toEqual(take(2, 10))
  })
  it.each([0, -1, 3.7, 2 ** 40, Number.NaN])('stays in [0, 1) for seed %s', (seed) => {
    for (const v of take(seed, 1000)) {
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
  })
  it('int covers both bounds and nothing outside', () => {
    const rng = createRng(7)
    const seen = new Set<number>()
    for (let i = 0; i < 2000; i++) seen.add(rng.int(1, 6))
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6])
  })
  it('int throws when max < min', () => {
    expect(() => createRng(1).int(5, 4)).toThrow(RangeError)
  })
  it('restores from state', () => {
    const a = createRng(99)
    a.next(); a.next()
    const b = restoreRng(a.state())
    expect(b.next()).toBe(a.next())
  })
})
```

- [ ] **Step 2: Run to verify failure**
Run: `npx vitest run tests/sim/rng.test.ts`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement `src/sim/rng.ts`** using the Mulberry32 algorithm (32-bit state, `Math.imul`). The header comment explains why the game uses its own generator instead of `Math.random` (reproducible battles and tests).

- [ ] **Step 4: Run to verify pass**
Run: `npx vitest run tests/sim/rng.test.ts`. Expected: all tests pass.

- [ ] **Step 5: Commit** with message `Add seeded random number generator`.

---

### Task 3: World state, simulation step and fixed-step loop

**Files:**
- Create: `src/sim/world.ts`, `src/sim/loop.ts`
- Test: `tests/sim/world.test.ts`, `tests/sim/loop.test.ts`

**Interfaces:**
- Consumes: `createRng`, `restoreRng` (Task 2); `TICK_MS` (Task 1).
- Produces:
  - `type World = { readonly tick: number; readonly seed: number; readonly rngState: number; readonly mapWidth: number; readonly mapHeight: number }`
  - `type WorldConfig = { seed: number; mapWidth: number; mapHeight: number }`
  - `createWorld(config: WorldConfig): World`: tick 0; throws `RangeError` unless map sizes are integers from 16 to 256.
  - `step(world: World): World`: returns a new world one tick later (never mutates its argument). Milestone 1 only advances `tick` and draws one random number per tick to prove the RNG state is carried. Later milestones add `commands` to this signature.
  - `MAX_TICKS_PER_FRAME = 5`
  - `createFixedStepper(onTick: () => void, tickMs?: number): { advance(elapsedMs: number): number; alpha(): number }`. `advance` adds time and runs whole ticks, at most `MAX_TICKS_PER_FRAME`, dropping leftover time past that cap. It ignores negative, `NaN` or infinite input and returns the number of ticks run. Leftover time within 1e-6 ms of a full tick counts as a full tick, because sums of 1000/60 drift in floating point. `alpha()` is the leftover fraction of a tick in [0, 1), for smooth drawing.

- [ ] **Step 1: Write the failing tests**

`tests/sim/world.test.ts`:
```ts
import { describe, it, expect } from 'vitest'
import { createWorld, step } from '../../src/sim/world.ts'

const run = (seed: number, ticks: number) => {
  let w = createWorld({ seed, mapWidth: 64, mapHeight: 64 })
  for (let i = 0; i < ticks; i++) w = step(w)
  return w
}

describe('world', () => {
  it('starts at tick 0', () => {
    expect(createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 }).tick).toBe(0)
  })
  it('advances one tick without mutating the input', () => {
    const w0 = createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 })
    const w1 = step(w0)
    expect(w1.tick).toBe(1)
    expect(w0.tick).toBe(0)
  })
  it('is identical for the same seed after 1000 ticks', () => {
    expect(run(123, 1000)).toEqual(run(123, 1000))
  })
  it('carries random state between ticks', () => {
    expect(run(123, 10).rngState).not.toBe(run(123, 11).rngState)
  })
  it.each([15, 257, 32.5])('rejects map size %s', (size) => {
    expect(() => createWorld({ seed: 1, mapWidth: size, mapHeight: 64 })).toThrow(RangeError)
  })
})
```

`tests/sim/loop.test.ts`:
```ts
import { describe, it, expect } from 'vitest'
import { createFixedStepper, MAX_TICKS_PER_FRAME } from '../../src/sim/loop.ts'

const make = () => {
  let ticks = 0
  const stepper = createFixedStepper(() => { ticks++ }, 50)
  return { stepper, count: () => ticks }
}

describe('fixed stepper', () => {
  it('runs one tick per 50 ms', () => {
    const { stepper, count } = make()
    expect(stepper.advance(50)).toBe(1)
    expect(count()).toBe(1)
  })
  it('accumulates partial frames', () => {
    const { stepper, count } = make()
    stepper.advance(49)
    expect(count()).toBe(0)
    expect(stepper.alpha()).toBeCloseTo(0.98)
    stepper.advance(1)
    expect(count()).toBe(1)
  })
  it('caps catch-up after a long pause and drops the rest', () => {
    const { stepper, count } = make()
    expect(stepper.advance(10 * 60 * 1000)).toBe(MAX_TICKS_PER_FRAME)
    expect(stepper.advance(0)).toBe(0)
    expect(count()).toBe(MAX_TICKS_PER_FRAME)
  })
  it.each([-10, Number.NaN, Number.POSITIVE_INFINITY])('ignores elapsed %s', (bad) => {
    const { stepper, count } = make()
    expect(stepper.advance(bad)).toBe(0)
    expect(count()).toBe(0)
  })
})
```

- [ ] **Step 2: Run to verify failure**
Run: `npx vitest run tests/sim`. Expected: the world and loop tests fail with "module not found"; the RNG tests still pass.

- [ ] **Step 3: Implement `src/sim/world.ts` and `src/sim/loop.ts`** with the signatures above. Comment why ticks are capped (to avoid the "spiral of death" when a tab wakes up).

- [ ] **Step 4: Run to verify pass**
Run: `npm test && npm run lint`. Expected: all tests pass; lint confirms `src/sim` uses no browser APIs.

- [ ] **Step 5: Commit** with message `Add deterministic world step and fixed-step loop`.

---

### Task 4: Asset credits check

**Files:**
- Create: `scripts/credits.ts` (pure logic), `scripts/check-credits.ts` (command-line entry)
- Modify: `package.json` (add `"check:credits": "node scripts/check-credits.ts"`)
- Test: `tests/credits.test.ts`

**Interfaces:**
- Produces:
  - `ALLOWED_LICENSES = ['CC0-1.0', 'CC-BY-3.0', 'CC-BY-4.0'] as const`
  - `findCreditProblems(assetPaths: string[], creditsMarkdown: string): string[]`. `assetPaths` are relative to `assets/`, using `/` separators. It returns one message per problem, sorted, and an empty array means OK. It reports a file with no row, a row with an empty Author or Source, a license not in the allowed list, and a row naming a file that doesn't exist. It ignores `.gitkeep`. It parses only table rows after the `| File | Author | Source | License |` header and strips backticks around file names.
  - `check-credits.ts` lists `assets/` recursively, calls `findCreditProblems`, prints each problem and exits with code 1 if any, or prints `Credits OK (N files)` and exits 0.

- [ ] **Step 1: Write the failing tests** `tests/credits.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { findCreditProblems } from '../scripts/credits.ts'

const table = (...rows: string[]) =>
  ['# Credits', '', '| File | Author | Source | License |', '| --- | --- | --- | --- |', ...rows].join('\n')

describe('findCreditProblems', () => {
  it('passes with no assets', () => {
    expect(findCreditProblems(['.gitkeep'], table())).toEqual([])
  })
  it('passes a nested file with a space in its name', () => {
    const md = table('| `units/foot soldier.png` | Jo | https://kenney.nl | CC0-1.0 |')
    expect(findCreditProblems(['units/foot soldier.png'], md)).toEqual([])
  })
  it('flags an uncredited file', () => {
    expect(findCreditProblems(['tree.png'], table())).toEqual(['tree.png: not listed in CREDITS.md'])
  })
  it('flags a disallowed license', () => {
    const md = table('| tree.png | Jo | https://example.org | CC-BY-NC-4.0 |')
    expect(findCreditProblems(['tree.png'], md)).toEqual(['tree.png: license "CC-BY-NC-4.0" is not allowed'])
  })
  it('flags missing author or source', () => {
    const md = table('| tree.png |  |  | CC0-1.0 |')
    expect(findCreditProblems(['tree.png'], md)).toEqual(['tree.png: author is empty', 'tree.png: source is empty'])
  })
  it('flags a credit for a file that does not exist', () => {
    const md = table('| gone.png | Jo | https://x.org | CC0-1.0 |')
    expect(findCreditProblems([], md)).toEqual(['gone.png: listed in CREDITS.md but not in assets/'])
  })
})
```

- [ ] **Step 2: Run to verify failure**
Run: `npx vitest run tests/credits.test.ts`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement `scripts/credits.ts` and `scripts/check-credits.ts`** (`fs.readdirSync(dir, { recursive: true })`, keep files only, convert `\` to `/`).

- [ ] **Step 4: Run to verify pass**
Run: `npm test && npm run check:credits`. Expected: tests pass; the check prints `Credits OK (0 files)`.

- [ ] **Step 5: Commit** with message `Add asset credits check`.

---

### Task 5: Game session and the first screen

**Files:**
- Create: `src/game/session.ts`, `src/render/MapScene.ts`, `src/main.ts`
- Test: `tests/game/session.test.ts`

**Interfaces:**
- Consumes: `createWorld`, `step`, `World`, `WorldConfig`, `createFixedStepper` (Task 3).
- Produces:
  - `type Session = { world(): World; update(elapsedMs: number): number; alpha(): number }`
  - `createSession(config: WorldConfig): Session`: `update` advances the world through the fixed stepper and returns the ticks run.
  - `MapScene` (Phaser scene, key `'map'`): draws a 64×64 grid of 32-pixel tiles in two alternating grass tones using one `Graphics` object, drawn once, not per frame. The camera scrolls with the arrow keys and WASD at 600 px/s, clamped to the map's edges. A fixed text label top-left reads `Realm RTS prototype · tick N`, where N is `session.world().tick`.
  - `src/main.ts`: creates the Phaser game (`type: Phaser.AUTO`, `parent: 'game'`, `scale.mode: Phaser.Scale.RESIZE`, `backgroundColor: '#1b1b1b'`) with `MapScene`, seed `Date.now()` (allowed here: outside `src/sim`).

- [ ] **Step 1: Write the failing test** `tests/game/session.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createSession } from '../../src/game/session.ts'

describe('session', () => {
  it('turns real time into ticks', () => {
    const s = createSession({ seed: 5, mapWidth: 64, mapHeight: 64 })
    expect(s.update(1000 / 60)).toBe(0)
    expect(s.update(1000)).toBe(5)
    expect(s.world().tick).toBe(5)
  })
  it('runs 20 ticks per second at 60 fps', () => {
    const s = createSession({ seed: 5, mapWidth: 64, mapHeight: 64 })
    for (let i = 0; i < 60; i++) s.update(1000 / 60)
    expect(s.world().tick).toBe(20)
  })
})
```

- [ ] **Step 2: Run to verify failure**
Run: `npx vitest run tests/game`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement `src/game/session.ts`**, then `src/render/MapScene.ts` and `src/main.ts`. In `MapScene.update(_, delta)`, call `session.update(delta)`, then update the label.

- [ ] **Step 4: Run to verify pass**
Run: `npm test && npm run typecheck && npm run lint`. Expected: all pass.

- [ ] **Step 5: Check it in a browser**
Run: `npm run build && npm run preview`, open `http://localhost:4173/realm-rts/`. Expected: a checkered green map fills the window, the tick counter rises by about 20 per second, arrow keys scroll and stop at the map edges, the browser console shows no errors.

- [ ] **Step 6: Commit** with message `Show the map and tick counter driven by the simulation`.

---

### Task 6: Continuous integration and GitHub Pages

**Files:**
- Create: `.github/workflows/ci.yml`, `.github/workflows/deploy.yml`
- Create: `scripts/check-build.ts`
- Modify: `package.json` (add `"check:build": "node scripts/check-build.ts"`)

**Interfaces:**
- Consumes: npm scripts from Tasks 1 and 4.
- Produces: `ci.yml` runs on every pull request and every push to `main`, on Node 22: `npm ci`, `npm run check`, `npm run build`, `npm run check:build`. `deploy.yml` runs on pushes to `main`, builds the site and deploys `dist/` with `actions/upload-pages-artifact` and `actions/deploy-pages` (permissions `pages: write`, `id-token: write`). `check-build.ts` reads `dist/index.html` and exits 1 unless every `src=` and `href=` that points to `assets/` starts with `/realm-rts/`.

- [ ] **Step 1: Write `scripts/check-build.ts`**, then run it before building to verify it fails
Run: `rm -rf dist && npm run check:build`. Expected: exit 1 with `dist/index.html not found, run npm run build first`.

- [ ] **Step 2: Build and verify it passes**
Run: `npm run build && npm run check:build`. Expected: `Build paths OK`.

- [ ] **Step 3: Add both workflow files.** Pin each action to a major version (`actions/checkout@v4`, `actions/setup-node@v4` with `cache: npm`, `actions/upload-pages-artifact@v3`, `actions/deploy-pages@v4`).

- [ ] **Step 4: Run the full local equivalent of CI**
Run: `npm ci && npm run check && npm run build && npm run check:build`. Expected: everything passes.

- [ ] **Step 5: Commit** with message `Add CI and GitHub Pages deployment`. After the branch is pushed, confirm the CI run is green on the pull request. Then tell the owner that one manual step remains: GitHub → realm-rts → Settings → Pages → Source: GitHub Actions.
