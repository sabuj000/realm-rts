# Players, Autosave and Save Codes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Several players per device, autosave of the game in progress with Continue, and a private save code that brings a player's saves to any device through a small service on the owner's Vercel account.

**Architecture:**
- **Device save:** a version 2 file under a new localStorage key holds every player on the device. A `playerStore` adapter shows the current player's progress to the existing code (`loadProgress`, `finishGame`, `showRewards`) as if it were the version 1 save, so that code barely changes.
- **Game in progress:** a codec in `src/save/` turns World + fog + camera into text and back.
- **Cloud:** a client and a sync module (injected `fetch` and clock) talk to one self-contained Vercel Function, `server/api/saves.ts`, backed by Redis from the Vercel Marketplace.

**Tech Stack:**
- TypeScript 6, Phaser 3.90, Vite 8, Vitest 5;
- Web Crypto and CompressionStream;
- Vercel Functions (Node, web handlers), `@upstash/redis` 1.41.1.

**Spec:** `docs/superpowers/specs/2026-12-31-cloud-saves-design.md`

## Global Constraints

- **Hosting:**
  - the game stays a static site on GitHub Pages under `/realm-rts/`;
  - the service runs on the existing Vercel team "sabuj000's projects" (Hobby, non-commercial);
  - no new account with any other provider.
- **Data:** no email, password, sign-in or personal data beyond the chosen name.
  - Name: 1–20 characters, unique on a device ignoring case.
  - Hint under the name box: "Use a nickname, not your full name."
- **Save code:**
  - four words from an original list of 1,024, plus 4 digits, e.g. `oak-river-falcon-lamp-7342`;
  - made with `crypto.getRandomValues`;
  - normalisation ignores spaces, hyphens and letter case.
- **Hashing:** the service sees only the SHA-256 of the normalised code, worked out in the browser.
- **API:**
  - `GET`, `PUT` and `DELETE /api/saves/{hash}`;
  - body limit 256 KB;
  - CORS only for `https://sabuj000.github.io` and localhost;
  - the server checks only the outer save and treats the game in progress as opaque;
  - saves expire 12 months after their last write.
- **Timing:**
  - device autosave every 30 s, on `visibilitychange` (hidden) and on `pagehide`, and at the level's end;
  - upload at level end, on leaving, on a progress or settings change, and at most every 120 s during play.
- **Merging:**
  - stars, achievements and unlocks use `mergeProgress`;
  - banner, building style and name take the newer copy;
  - the game in progress takes the newer one by its `savedAt`.
- **Per device:** Graphics and Sound never travel.
- **Free play** autosaves too.
- **Game rules version:** a game in progress saved under another `GAME_RULES_VERSION` is dropped with a message, and progress always carries over.
- **Upgrade:** 1.x progress becomes "Player 1" with a new code. The version 1 text is copied to a backup key first.
- **Exact UI text:**
  - "Who's playing?"
  - "Write this down: it brings your game to another device."
  - "No game found for that code"
  - "Can't reach the save service. Check your connection, or use Import progress."
  - "Replace your saved level {n}?"
  - "Delete my online save" with "This erases your game from the save service. Your code will stop working on other devices."
  - "Saved" / "Saved on this device only"
- **Delete:** the device copy is kept with a new code, which is not uploaded until the player's progress changes again.
- **CLAUDE.md:**
  - `src/sim` stays pure (the codec lives in `src/save/`);
  - exact dependency versions;
  - tests first;
  - original content only (the word list too);
  - `npm run check` before a PR;
  - never merge your own PR.
- **Asking first:** anything created on the owner's Vercel account is asked for first, each time.

## Review Focus

1. **Closing the tab or phone mid-level.**
   - Expected: the `pagehide` save writes to localStorage synchronously, and the upload uses `fetch(..., { keepalive: true })`. Reopening offers Continue.
   - Test: Task 7, "saves synchronously on pagehide".
2. **Two tabs of the same player on one device.**
   - Expected: a write merges with what the device holds now, so a level won in one tab isn't erased by the other.
   - Test: Task 3, "a write merges with what another tab saved".
3. **localStorage full** (several players, each with a big game in progress).
   - Expected: the write fails quietly, play goes on, and the player is told once. Progress (small) is kept over the game in progress (large).
   - Test: Task 3, "a full store drops the game in progress before the progress".
4. **A code typed loosely** (capitals, spaces, en dashes, a missing hyphen, a wrong word).
   - Expected: it normalises, or says "No game found for that code". It never crashes and never makes a request for a malformed code.
   - Test: Task 1, "normalises loose typing" and "rejects a code with an unknown word".
5. **Service down, slow or blocked.**
   - Expected: every request gives up after 8 s, the game never waits on it, the save stays marked unsent, and the next upload chance retries.
   - Test: Task 4, "a request that never answers times out and leaves the save unsent".

---

### Task 1: Save codes

**Files:**
- Create: `src/data/codeWords.json` (1,024 lowercase words of 3–6 letters: nature, animals, everyday objects. Written for this project; no rude words, no near-duplicates like `lead`/`led`, no plurals.)
- Create: `src/save/code.ts`
- Test: `tests/save/code.test.ts`

**Interfaces:**
- Produces:
  - `newCode(random: (n: number) => number = cryptoRandom): string`, which returns e.g. `oak-river-falcon-lamp-7342`;
  - `normaliseCode(text: string): string | null`, which returns the canonical `w-w-w-w-dddd` form, or null;
  - `codeHash(code: string): Promise<string>`, the hex SHA-256 of the normalised code;
  - `CODE_WORDS: readonly string[]`.

- [ ] **Step 1: Write the failing tests**
  - "has 1,024 distinct 3–6 letter lowercase words": length 1024, a Set of size 1024, every word matches `/^[a-z]{3,6}$/`.
  - "makes four words and four digits": with `random = (n) => 0`, the result is `${w0}-${w0}-${w0}-${w0}-0000`; a real call matches `/^([a-z]{3,6}-){4}\d{4}$/`.
  - "normalises loose typing": `normaliseCode('  Oak River–FALCON lamp 7342 ')` equals `normaliseCode('oak-river-falcon-lamp-7342')`, which equals `'oak-river-falcon-lamp-7342'` when those words are on the list. Use words taken from `CODE_WORDS` in the test.
  - "rejects a code with an unknown word or wrong digits": `normaliseCode('zzzz-…-7342')` is null; 3 words is null; `123` digits is null.
  - "hashes the normalised code": `codeHash(a)` equals `codeHash(loose a)`; the result matches `/^[0-9a-f]{64}$/`.

- [ ] **Step 2: Run** `npx vitest run tests/save/code.test.ts`. Expected: FAIL, the module is missing.

- [ ] **Step 3: Implement**
  - Split the input on any run of non-letters and non-digits.
  - Expect 4 words from the list, then one 4-digit group.
  - `cryptoRandom(n)` draws from `crypto.getRandomValues` with rejection sampling.
  - Hash with `crypto.subtle.digest('SHA-256', …)`.

- [ ] **Step 4: Run** the same command. Expected: PASS.

- [ ] **Step 5: Credits.** `src/data/` isn't under `assets/`, so it needs no CREDITS row. Run `npm run check`. Expected: exit 0.

- [ ] **Step 6: Commit** "Make private save codes from an original word list".

### Task 2: The game in progress as text

**Files:**
- Create: `src/save/game.ts`
- Create: `src/save/rules.ts`
- Create: `src/save/rulesFingerprint.json`
- Create: `scripts/rules-fingerprint.ts`, plus `"fingerprint": "node scripts/rules-fingerprint.ts"` in package.json
- Test: `tests/save/game.test.ts`, `tests/save/rules.test.ts`

**Interfaces:**
- Consumes: `World` (`src/sim/world.ts`), `Fog` and `createFog` (`src/game/fog.ts`), `createLevelWorld`, `step`.
- Produces:
  - `GAME_RULES_VERSION: number` (starts at 1), in `rules.ts`;
  - in `game.ts`:
    - `type GameStart = { kind: 'level'; level: number; difficulty: Difficulty } | { kind: 'free'; seed: number; difficulty: Difficulty }`;
    - `type SavedGame = { rules: number; start: GameStart; world: World; explored: Uint8Array; visible: Uint8Array; clearSkies: boolean; camera: { x: number; y: number }; savedAt: number }`;
    - `encodeGame(game: SavedGame): string`;
    - `decodeGame(text: string): SavedGame | { error: string }`;
    - `GAME_DROPPED_NOTE = 'Your saved game was made by an older version of the game and couldn\'t be continued. Your stars and rewards are kept.'`;
    - `fogFrom(game: SavedGame): Fog`.

- [ ] **Step 1: Write the failing tests** (`game.test.ts`)
  - "round-trips a level in play":
    - build level 6 Medium and step it 600 ticks with no commands;
    - encode, then decode;
    - `toEqual` the original World, with `taken` as a Map and `terrain.tiles` as a Uint8Array.
  - "a continued game plays on exactly as the unbroken one": step both the original and the decoded World 300 more ticks; `toEqual`.
  - "round-trips free play": `createWorld({ seed: 2, … })` after 100 ticks.
  - "rejects damaged text": `decodeGame('{')` and `decodeGame('{"rules":1}')` give `{ error }`.
  - "drops a game from other rules": a game encoded with `rules: GAME_RULES_VERSION + 1` decodes to `{ error: GAME_DROPPED_NOTE }`.

- [ ] **Step 2: Write the failing test** (`rules.test.ts`)
  - "the rules fingerprint matches, or GAME_RULES_VERSION was raised":
    - compute the fingerprint with the function exported from `scripts/rules-fingerprint.ts`;
    - expect `{ version: GAME_RULES_VERSION, fingerprint }` toEqual the JSON file;
    - failure message: "Game rules changed: raise GAME_RULES_VERSION in src/save/rules.ts and run npm run fingerprint".

- [ ] **Step 3: Run** `npx vitest run tests/save/game.test.ts tests/save/rules.test.ts`. Expected: FAIL, the modules are missing.

- [ ] **Step 4: Implement the codec**
  - `JSON.stringify` with a replacer: `Uint8Array` becomes `{ $u8: base64 }`, `Map` becomes `{ $map: [...entries] }`. A reviver turns them back.
  - Validate the outer fields: `rules`, `start`, `world.tick`, the terrain size matching the map size, and the fog arrays' length.
  - `fogFrom` builds `createFog(world)` and copies `explored`, `visible` and `clear` in.

- [ ] **Step 5: Implement the fingerprint**
  - SHA-256 over these files in sorted path order: `src/sim/**/*.ts`, `src/levels/**/*.ts`, and the JSON files under `src/data/` that `src/sim` imports.
  - Strip comments and whitespace first, so comment edits don't drop players' games.
  - `npm run fingerprint` rewrites `rulesFingerprint.json`.

- [ ] **Step 6: Run** the tests. Expected: PASS. Then run `npm run check`. Expected: exit 0.

- [ ] **Step 7: Commit** "Save a game in progress as text and notice rule changes".

### Task 3: Players on a device (save format version 2)

**Files:**
- Create: `src/save/players.ts`
- Modify: `src/save/progress.ts`: add `BACKUP_V1_KEY = 'realm-rts.progress.v1'` only
- Test: `tests/save/players.test.ts`

**Interfaces:**
- Consumes: `Progress`, `Store`, `SAVE_KEY`, `parseProgress`, `mergeProgress`, `emptyProgress` (progress.ts); `newCode` (Task 1); `SavedGame`, `encodeGame`, `decodeGame` (Task 2).
- Produces, in `players.ts`:
  - `DEVICE_KEY = 'realm-rts.device'`.
  - `type Player = { id: string; name: string; code: string; progress: Progress; game: string | null; savedAt: number; dirty: boolean; sentAt: number | null }`.
    - `game` is encoded text.
    - `dirty` means "has changes not yet uploaded".
    - `progress.settings.graphics` and `.sound` are ignored here; the device values are authoritative.
  - `type DeviceSave = { version: 2; current: string | null; players: Player[]; device: { graphics: Graphics; sound: 'on' | 'off' } }`.
  - `type Device = { readonly save: DeviceSave; readonly canSave: boolean; readonly note: string | null }`.
  - `loadDevice(store: Store | null, now: number): Device`: reads `DEVICE_KEY`. If it is absent, it migrates the version 1 save at `SAVE_KEY` into "Player 1", copying the text to `BACKUP_V1_KEY` and leaving `SAVE_KEY` untouched. With no saves at all, it gives no players.
  - `addPlayer(device: Device, name: string, now: number, code = newCode()): Device | { error: string }`.
    - Errors: `'Pick a name'` and `'That name is taken on this device'`. Names are trimmed and limited to 20 characters.
  - `renamePlayer(device, id, name, now)`, `removePlayer(device, id)`, `choosePlayer(device, id)`.
  - `setGame(device, id, game: SavedGame | null, now)`, which encodes the game or clears it.
  - `writeDevice(store: Store | null, device: Device): boolean`.
  - `playerStore(store: Store | null, device: () => Device, update: (d: Device) => void, now: () => number): Store`.
    - `getItem(SAVE_KEY)` returns the current player's progress as version 1 JSON, with the device's graphics and sound.
    - `setItem(SAVE_KEY, text)` parses it, merges with the current device save as read from `store` now (`mergeProgress`), stores graphics and sound in `device`, sets `savedAt` and `dirty = true`, writes the device save, then calls `update`.
    - Other keys pass through to `store`.

- [ ] **Step 1: Write the failing tests**
  - "migrates 1.x progress into Player 1 with a code, and keeps a backup":
    - seed a fake store with a version 1 save holding level 3 at 2 stars;
    - after loading, the one player is named "Player 1", their progress has level 3 at 2 stars, and their code matches the code regex;
    - `BACKUP_V1_KEY` holds the original text;
    - `SAVE_KEY` is unchanged.
  - "a fresh device has no players".
  - "names must be present and differ ignoring case": `''` gives `Pick a name`; `'asha'` after `'Asha'` gives `That name is taken on this device`; a 25-character name is cut to 20.
  - "playerStore lets loadProgress and saveMerged work on the current player":
    - `loadProgress(playerStore(...))` returns the current player's progress;
    - `saveMerged` through it changes only that player and marks them dirty.
  - "graphics and sound stay with the device": Player A chooses Simple; switching to Player B shows Simple too; B's progress on its own has no graphics or sound to upload.
  - "a write merges with what another tab saved" (Review Focus 2):
    - two `Device` snapshots from the same store;
    - tab 1 records level 2 at 3 stars and tab 2 records level 4 at 1 star;
    - the store ends with both.
  - "a full store drops the game in progress before the progress" (Review Focus 3):
    - a fake store throws QuotaExceeded while the text is over N characters;
    - `setGame` with a large game returns `canSave` still true, with the progress written and the game left out;
    - a note says "Your game in progress couldn't be saved on this device (storage is full)."

- [ ] **Step 2: Run** `npx vitest run tests/save/players.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement** `players.ts` to the interfaces above. Player ids come from `crypto.randomUUID()`.

- [ ] **Step 4: Run** the tests. Expected: PASS. Then `npm run check`. Expected: exit 0, and every existing save test still passes.

- [ ] **Step 5: Commit** "Keep several players on one device".

### Task 4: Talking to the save service

**Files:**
- Create: `src/data/service.json`, containing `{ "url": "https://realm-rts-saves.vercel.app" }` (corrected in Task 9)
- Create: `src/save/cloud.ts`
- Create: `src/save/sync.ts`
- Test: `tests/save/cloud.test.ts`, `tests/save/sync.test.ts`

**Interfaces:**
- Consumes: `Player`, `Device` and the functions from Task 3; `codeHash` (Task 1); `mergeProgress`.
- Produces:
  - in `cloud.ts`:
    - `type CloudSave = { format: 1; name: string; progress: { levels: Progress['levels']; achievements: readonly string[]; banner: string; buildingStyle: string }; game: string | null; savedAt: number; gameSavedAt: number | null }`, where `game` is the base64 of the gzipped game text;
    - `type Cloud = { get(code: string): Promise<CloudSave | 'missing' | 'offline'>; put(code: string, save: CloudSave, keepalive?: boolean): Promise<boolean>; remove(code: string): Promise<boolean> }`;
    - `createCloud(baseUrl: string, fetchFn: typeof fetch = fetch, timeoutMs = 8000): Cloud`, which uses the URL from `import.meta.env.VITE_SAVE_SERVICE_URL`, falling back to `service.json`;
    - `toCloud(player: Player): Promise<CloudSave>` and `fromCloud(save: CloudSave, local: Player | null, now: number): Promise<Player>`.
  - in `sync.ts`:
    - `type SyncStatus = 'saved' | 'local'`;
    - `createSync(cloud: Cloud, device: () => Device, update: (d: Device) => void, now: () => number): { pull(id: string): Promise<void>; push(id: string, reason: 'end' | 'leave' | 'progress' | 'play'): Promise<void>; status(id: string): SyncStatus }`;
    - `mergePlayers(local: Player, remote: Player): Player`, pure.

- [ ] **Step 1: Write the failing tests** (`cloud.test.ts`, with a fake `fetch`)
  - "puts and gets under the code's hash, never the code": the request URL ends `/api/saves/<64 hex>`, and neither the body nor the URL contains the code's words.
  - "404 is missing; a network error is offline".
  - "a request that never answers times out and leaves the save unsent" (Review Focus 5): the fake `fetch` never resolves; with `timeoutMs: 50`, `get` resolves `'offline'` and `put` resolves false.
  - "the game in progress travels gzipped and comes back the same".
  - "graphics and sound never leave the device": `toCloud` output has no `graphics` or `sound` key.

- [ ] **Step 2: Write the failing tests** (`sync.test.ts`, with a fake cloud and clock)
  - "merges stars as the best of both, and takes the newer name, banner and game".
  - "keeps a newer local game over an older online one, and the reverse".
  - "uploads at once on end, leave and progress; during play at most every 120 s": at t = 0, 60 s and 130 s, `push(play)` gives puts at 0 and 130 only.
  - "an upload that fails keeps the player dirty, and the next chance retries".
  - "leave uploads with keepalive".
  - "status is local while dirty, saved after a good put".
  - "a player who isn't dirty isn't uploaded on open".

- [ ] **Step 3: Run** `npx vitest run tests/save/cloud.test.ts tests/save/sync.test.ts`. Expected: FAIL.

- [ ] **Step 4: Implement**
  - `CompressionStream('gzip')` with base64 for the game.
  - An `AbortController` timeout on every request.
  - `pull` gets the online copy, then `mergePlayers` with the local one, then writes the device save.

- [ ] **Step 5: Run** the tests. Expected: PASS. Then `npm run check`. Expected: exit 0.

- [ ] **Step 6: Commit** "Send saves to the save service and merge them back".

### Task 5: The save service

**Files:**
- Create: `server/api/saves.ts`. This is one self-contained file with no relative imports, so Vercel's function build needs nothing special.
- Create: `server/vercel.json`, which rewrites `/api/saves/:hash` to `/api/saves?hash=:hash`.
- Create: `server/package.json`: `"type": "module"`, with `@upstash/redis` at exactly `1.41.1`.
- Create: `server/dev.ts`: a local Node `http` server on port 8787 using `handle` with a memory store, for browser checks.
- Create: `server/README.md`: what the service does, its env vars, and how to deploy it.
- Modify: root `package.json`: devDependency `@upstash/redis` `1.41.1` for types; script `"saves:dev": "node server/dev.ts"`.
- Modify: `tsconfig.json`: add `"server"` to `include`.
- Test: `tests/server/saves.test.ts`

**Interfaces:**
- Produces, in `server/api/saves.ts`:
  - `type SaveStore = { get(key: string): Promise<string | null>; set(key: string, value: string, ttlSeconds: number): Promise<void>; del(key: string): Promise<void>; incr(key: string, ttlSeconds: number): Promise<number> }`;
  - `handle(request: Request, store: SaveStore, now: number): Promise<Response>`;
  - `GET`, `PUT`, `DELETE` and `OPTIONS`, which are named web handlers that call `handle` with a Redis-backed store. The store is created on first use with a dynamic `import('@upstash/redis')`, reading `KV_REST_API_URL`/`KV_REST_API_TOKEN` or else `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN`;
  - constants:
    - `MAX_BODY = 256 * 1024`;
    - `TTL_SECONDS = 365 * 24 * 3600`;
    - `ORIGINS = ['https://sabuj000.github.io', 'http://localhost:5173', 'http://localhost:4173']`;
    - rate limits: 60 requests a minute per IP, 10 writes a minute per hash.

- [ ] **Step 1: Write the failing tests** (memory `SaveStore`)
  - "stores, returns and deletes a save under its hash": a PUT gives 204, then GET gives 200 with the same body, then DELETE gives 204, then GET gives 404.
  - "rejects a malformed hash with 400": anything that isn't 64 hex characters.
  - "rejects a body over 256 KB with 413".
  - "rejects a save whose outer shape is wrong with 400":
    - shape: `format` must be 1, `name` 1–20 characters, `progress.levels` an object, `achievements` an array of at most 100 strings;
    - `game` must be a string or null (opaque);
    - a body that isn't JSON is also 400.
  - "sets a 12-month expiry on every write": the memory store records the TTL as `TTL_SECONDS`.
  - "answers CORS only for the game's origins": OPTIONS from `https://sabuj000.github.io` gets `Access-Control-Allow-Origin` with that origin, and methods GET, PUT and DELETE; from `https://evil.example` it gets no allow header.
  - "limits requests per IP and writes per hash with 429":
    - after 10 PUTs to one hash in the same minute, the 11th gets 429;
    - after 60 requests from one `x-forwarded-for`, the next gets 429.
  - "never logs a save": spy on `console`; nothing contains the body.

- [ ] **Step 2: Run** `npx vitest run tests/server/saves.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement** `handle` and the handlers. Keys are `save:<hash>` and `rate:ip:<ip>:<minute>` / `rate:hash:<hash>:<minute>`, each with a 60 s TTL.

- [ ] **Step 4: Run** the tests. Expected: PASS. Then `npm i` (lockfile) and `npm run check`. Expected: exit 0.

- [ ] **Step 5: Try the dev server.** Run `npm run saves:dev`, then `curl -X PUT` and `GET` against `localhost:8787/api/saves/<hash>` with a valid body. Expected: 204, then 200. Stop it.

- [ ] **Step 6: Commit** "Add the save service".

### Task 6: "Who's playing?" and starting up

**Files:**
- Create: `src/ui/players.ts`
- Create: `src/ui/players.css`
- Create: `src/ui/confirm.ts`
- Modify: `src/main.ts`
- Test: `tests/ui/players.test.ts`

**Interfaces:**
- Consumes: Tasks 3 and 4.
- Produces:
  - `playersView(save: DeviceSave): { id: string; name: string; stars: number }[]`, sorted by most recent `savedAt`.
  - `startScreen(save: DeviceSave): 'pick' | 'new' | 'skip'`: no players gives `'new'`; one player gives `'skip'`; more gives `'pick'`.
  - `showPlayers(parent, device: () => Device, actions: { add(name): Device | { error }; join(code): Promise<'ok' | 'missing' | 'offline' | 'bad'>; choose(id): void }): Promise<void>`.
    - It resolves once a player is chosen.
    - A new player sees their code once, large, with Copy and the sentence "Write this down: it brings your game to another device."
    - "I have a code" says "No game found for that code" for `missing` or `bad`, and "Can't reach the save service. Check your connection, or use Import progress." for `offline`.
  - `confirmBox(parent, text, yes: string, no: string): Promise<boolean>`.
  - In `main.ts`:
    - `loadDevice`;
    - `startScreen` decides whether to show `showPlayers` or skip;
    - `sync.pull(current)` runs in the background;
    - `loaded = loadProgress(playerStore(...))`;
    - the rest of the flow is as today;
    - the level menu gets a "Switch player" link that reopens `showPlayers`.

- [ ] **Step 1: Write the failing tests**
  - "start screen: none is new, one is skip, two is pick".
  - "the players list shows stars and puts the latest first".
  - "joining with a known code adds the player and makes them current" (fake cloud).
  - "joining with a code typed badly never calls the cloud" (Review Focus 4 at the UI edge).

- [ ] **Step 2: Run** `npx vitest run tests/ui/players.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement** the screens in the look of `startMenu.ts` and `levels.css`. The name box shows the hint "Use a nickname, not your full name."

- [ ] **Step 4: Run** the tests. Expected: PASS. Then `npm run check`. Expected: exit 0.

- [ ] **Step 5: Commit** "Ask who's playing, and let a code bring a player to this device".

### Task 7: Autosave and Continue

**Files:**
- Modify: `src/render/MapScene.ts`
- Modify: `src/ui/levelMenu.ts`
- Modify: `src/main.ts`
- Create: `src/game/autosave.ts`
- Test: `tests/game/autosave.test.ts`, `tests/ui/levelMenu.test.ts`

**Interfaces:**
- Consumes: `SavedGame`, `encodeGame`, `decodeGame`, `fogFrom`, `GAME_DROPPED_NOTE` (Task 2); `setGame` (Task 3); `sync.push` (Task 4); `confirmBox` (Task 6).
- Produces:
  - `GameSetup` gains `resume?: SavedGame`.
  - In `autosave.ts`: `createAutosave(save: (game: SavedGame | null, reason: 'play' | 'leave' | 'end') => void, snapshot: () => SavedGame, now: () => number): { tick(nowMs: number): void; leave(): void; end(): void }`. It saves on `tick` once 30 s have passed since the last save, at once on `leave` (synchronously), and clears on `end`.
  - In `levelMenu.ts`:
    - `continueEntry(game: SavedGame | null): { label: string } | null`;
    - label: `Continue: Level 6, Medium — 12:40 played`, or `Continue: Free play, seed 2, Medium — 08:15 played`;
    - time played is `world.tick / TICK_RATE` as mm:ss;
    - `MenuChoice` gains `{ kind: 'continue' }`.
  - In `MapScene`:
    - with `setup.resume`, the session starts from `resume.world`, the fog from `fogFrom`, and the camera centres on `resume.camera`;
    - otherwise it starts as today;
    - `visibilitychange` (hidden) and `pagehide` listeners call `leave()`;
    - `update` calls `tick`;
    - `showResultOnce` calls `end()`;
    - control groups don't survive a resume (planner's call: cheap to rebuild, and they're keyed to ids that persist anyway).
  - In `main.ts`:
    - choosing Continue builds the setup from the saved game's `start` without reloading the page;
    - choosing a different level or free play while a game is saved first asks `confirmBox(…, 'Replace your saved level {n}?', 'Replace', 'Keep it')`;
    - a saved game that fails to decode is cleared, and `GAME_DROPPED_NOTE` is shown once.

- [ ] **Step 1: Write the failing tests** (`autosave.test.ts`, with a fake clock)
  - "saves every 30 s of play, not more": ticks at 0, 10, 29 and 31 s give one save, at 31 s.
  - "saves synchronously on pagehide" (Review Focus 1): `leave()` has called `save` with `'leave'` before it returns.
  - "the end of a level clears the saved game".

- [ ] **Step 2: Write the failing tests** (in `levelMenu.test.ts`)
  - "Continue reads level, difficulty and time played".
  - "free play shows its seed".
  - "no saved game, no Continue".

- [ ] **Step 3: Run** `npx vitest run tests/game/autosave.test.ts tests/ui/levelMenu.test.ts`. Expected: FAIL.

- [ ] **Step 4: Implement**, then wire up `MapScene` and `main.ts`. The `leave` push uses `keepalive`.

- [ ] **Step 5: Run** the tests. Expected: PASS. Then `npm run check`. Expected: exit 0.

- [ ] **Step 6: Commit** "Autosave the game in progress and offer Continue".

### Task 8: The player panel on the rewards screen

**Files:**
- Modify: `src/ui/rewards.ts`
- Modify: `src/save/progress.ts`: `exportPlayer` and `importPlayer`
- Test: `tests/ui/rewards.test.ts`, `tests/save/progress.test.ts`

**Interfaces:**
- Consumes: Tasks 3, 4 and 6.
- Produces:
  - `showRewards(parent, loaded, store, panel?: PlayerPanel)`, with `type PlayerPanel = { name: string; code: string; status(): SyncStatus; rename(name: string): string | null; remove(): Promise<boolean>; deleteOnline(): Promise<'ok' | 'offline'>; exportFile(): string; importFile(text: string): string | null }`, where a returned string is an error to show.
  - `exportPlayer(player: Player): string`, giving `{ kind: 'realm-rts-player', name, progress, game }`.
  - `importPlayer(text): { progress: Progress; game: string | null } | { error }`, which accepts both this shape and a 1.x progress file.
  - Panel content:
    - "Your save code: … (Copy)";
    - "Saved" or "Saved on this device only";
    - Rename;
    - "Remove from this device", confirmed with "Your game stays online and your code still works.";
    - "Delete my online save", confirmed with the exact text from Global Constraints. On `ok` the player gets `newCode()` and `dirty = false`, and the new code is shown. `offline` shows the "Can't reach…" text.
  - Export and Import use `exportPlayer` and `importPlayer`.

- [ ] **Step 1: Write the failing tests**
  - "export includes the game in progress, and import brings it back".
  - "import still reads a 1.x progress file".
  - "deleting online gives the player a new code that isn't uploaded until they play" (fake cloud: `remove` is called with the old code, no `put` follows, and the code changes).
  - "a rejected delete keeps the old code".

- [ ] **Step 2: Run** `npx vitest run tests/ui/rewards.test.ts tests/save/progress.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run** the tests. Expected: PASS. Then `npm run check`. Expected: exit 0.

- [ ] **Step 5: Commit** "Show the save code, and let players rename, remove or delete their online save".

### Task 9: Set up the service on Vercel (asks the owner first)

Not a code task until Step 5. Each creation on the owner's account is asked for first, in its own message, naming what will be created.

- [ ] **Step 1: Read the guidance.** Load the `vercel:marketplace` skill and follow it for the Redis store.
  - Confirm on Vercel's current docs or dashboard:
    - the Hobby plan and the Redis free plan stop at their limits rather than bill;
    - the free plan's monthly commands cover the upload pattern: at most one `PUT` every 120 s per active player, plus 2 rate-limit `INCR`s per request.
  - Ledger the numbers. If anything could bill, stop and ask the owner.
- [ ] **Step 2: Create the project (ask first).** Create the Vercel project `realm-rts-saves` in team "sabuj000's projects":
  - linked to `sabuj000/realm-rts`;
  - root directory `server`;
  - framework "Other";
  - production branch `main`.
  - Record its production URL.
- [ ] **Step 3: Create the store (ask first).** Provision the Redis store from the Marketplace and connect it to the project, so the env vars that `server/api/saves.ts` reads are set.
- [ ] **Step 4: Check Deployment Protection.** Production must answer the public without Vercel Authentication. Preview protection may stay.
- [ ] **Step 5: Point the game at the service.** Write the production URL into `src/data/service.json` and commit "Point the game at the save service".
- [ ] **Step 6: Verify after merge.** This is checked when the PR merges, not before: GET of a random hash gives 404 with CORS for `https://sabuj000.github.io`.

### Task 10: Docs and browser checks

**Files:**
- Modify: `README.md`:
  - a "Saves and privacy" section with everything the spec lists;
  - the Hobby non-commercial note;
  - how to run `npm run saves:dev` for local testing.
- Modify: `CHANGELOG.md` `## Unreleased`: "Several players on one device, autosave with Continue, and save codes that bring a player's game to another device."
- Modify: `docs/release-checklist.md`: the service is deployed, CORS is right, and a code round-trip works on the live site.
- The start page links to the README section.

**Browser checks:** Playwright at 1280×800, against `npm run build` + preview, with `VITE_SAVE_SERVICE_URL=http://localhost:8787` and `npm run saves:dev`. Record each result in the ledger.

1. A fresh browser opens on "New player". After creating "Asha", the code shows, then the level menu opens.
2. A 1.x save, seeded in localStorage, comes through as "Player 1" with its stars. The start page is skipped.
3. Play level 1 for 40 s, then close the page. Reopen: the menu shows Continue, and continuing gives the same tick within 30 s, the same units, and the explored fog.
4. In a second browser context with an empty localStorage, "I have a code" with Asha's code brings the stars and the Continue entry.
5. With `saves:dev` stopped, the game plays and autosaves, the rewards screen shows "Saved on this device only", and there are no page errors. After restarting the service, the next level end shows "Saved".
6. "Delete my online save": GET on the old hash gives 404, and the new code is shown.
7. Rerun the milestone 11 checks in `m11t8.cjs` (adjusted for the start page). They still pass.

Expected: all pass. Fix any failure test-first in the task that owns the code. Then commit "Document saves and privacy".
