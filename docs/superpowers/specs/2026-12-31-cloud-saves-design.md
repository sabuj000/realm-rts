# Milestone 12: players, autosave and save codes — design

## Why

Players come back on **different devices** (for example a laptop at home and
a phone or school computer). Today:

- Progress (stars, achievements, settings) is saved automatically, but only
  in one browser (`src/save/progress.ts`, localStorage key
  `realm-rts.progress`).
- A level in progress is lost when the tab closes.
- Everyone on one browser shares one save.
- Moving to another device means Export progress, then Import progress, by file.

The owner wants a player to pick a name, come back on any device and carry
on where they left off, with the game saving by itself. The owner's first
rule for the project still applies: avoid legal and privacy trouble first.

## Goals

1. A "Who's playing?" start page with several players per device.
2. Autosave of the level in progress, with "Continue" in the level menu.
3. A **save code** per player that brings that player's saves to any device.
4. No personal data beyond the name the player chooses. No email, password
   or sign-in.
5. The game stays fully playable offline and when the save service is down.

## Non-goals

- Accounts, email, passwords, social sign-in.
- Leaderboards, sharing, seeing other players.
- Multiplayer or live sync of one level between two devices playing at once.
- More than one level-in-progress slot per player.

## Anti-goals: failure even if it works

- Collecting or exposing anything that identifies a real person beyond a
  freely chosen name.
- A secret key shipped inside the game, so that anyone could read or wipe
  other players' saves.
- A service that can run up a bill, or a game that breaks when the service
  is slow, down or blocked.
- Losing a player's existing 1.0 progress on upgrade.

## Constraints

- The game stays a static site on GitHub Pages (`/realm-rts/`).
- The save service runs on the owner's **existing Vercel account** (team
  "sabuj000's projects", Hobby plan). Hobby is for non-commercial use only,
  which fits a free open-source game. Ads or payments would need a paid plan;
  this goes in the README.
- No new account with any other provider.
- The project rules in CLAUDE.md apply:
  - `src/sim` stays pure;
  - dependency versions are pinned exactly;
  - tests come first;
  - MIT for code;
  - original content only, which includes the code word list.
- The existing Export and Import buttons stay. They are the fallback that
  needs no service.

## Approaches considered

- **A. Online accounts** (email or Google sign-in on a hosted backend). The
  smoothest for players. It stores personal data, needs a privacy policy and
  care if children play, and adds a service to look after. Rejected: it
  conflicts with "legal first".
- **B. Save code on a small service.** A player gets a private code and
  enters it on another device. No personal data. Needs a small store.
  **Chosen**, on Vercel, because the owner already has that account; GitHub
  alone can't store saves without a public secret key.
- **C. No server: QR code or text block to copy between devices.** Free,
  with nothing to run, but manual every time, and a level in progress may be
  too big for a QR code. Not the main path. Export and Import already cover
  the "no service" case.

## What the player sees

### Start page: "Who's playing?"

It is shown before the level menu.

```
        Who's playing?
  [ Asha        ★ 18 ]   [ Ravi   ★ 4 ]
  [ + New player ]   [ I have a code ]
```

- **Opening the page:**
  - a device with one player skips straight to the level menu, with a small
    "Switch player" link there;
  - a device with no players opens on "New player".
- **New player:**
  - type a name of 1 to 20 characters; names on one device must differ,
    ignoring case;
  - the game creates a save code and shows it once, large, with a "Copy"
    button and "Write this down: it brings your game to another device."
- **I have a code:**
  - type the code; spaces, hyphens and letter case don't matter;
  - the player's saves are fetched and the player is added to this device;
  - a wrong code says "No game found for that code";
  - when offline it says "Can't reach the save service. Check your
    connection, or use Import progress."
- **Per player:**
  - the rewards screen shows "Your save code: … (Copy)";
  - "Delete my online save" is there too (owner's decision). It confirms
    first ("This erases your game from the save service. Your code will stop
    working on other devices."), erases the save from the service, and keeps
    the device copy with a new code that isn't uploaded until the player
    plays again;
  - "Rename" and "Remove from this device" are there too. Removing asks
    first, and says the save stays online and the code still works.
- **Upgrade from 1.0 or 1.1:** existing progress becomes a player named
  "Player 1" with a new code. Nothing is lost.

### Autosave and Continue

- During a level the game saves to the device every 30 s, on leaving the
  tab (`visibilitychange` / `pagehide`), and when the level ends.
- The level menu shows "Continue: Level 6, Medium — 12:40 played" when a
  level is in progress. Starting another level asks "Replace your saved
  level 6?" first.
- Winning or losing clears the level in progress and records the result as
  today.
- *(Designer's call.)* Free play (`?seed=`) autosaves too. Continue reads
  "Continue: Free play, seed 2, Medium — 08:15 played" and reopens it.
- A resumed level is the same game:
  - units, buildings, resources, fog, enemy plans, the mission clock and
    cheats in use;
  - the camera position;
  - control groups if they are cheap to keep (builder's call).
- Achievements and stars from a resumed level count the same as for an
  unbroken one.

### Sending to the save service

- **Uploads happen:**
  - when a level ends;
  - on leaving the tab;
  - when progress or settings change;
  - at most every 2 minutes during play.
- **Sync status:** a small indicator ("Saved" / "Saved on this device only")
  sits on the rewards screen. It is never a blocking dialog.
- **When an upload fails:**
  - the device copy is kept and marked "not sent";
  - the next upload chance retries;
  - the game never waits on the network.
- **Opening a player** fetches their online copy in the background and
  combines it with the device copy:
  - stars, achievements and unlocks use the existing `mergeProgress` (best
    of both);
  - banner, building style and the name take the newer copy;
  - *(Designer's call.)* Graphics and Sound stay per device and never
    travel, so a phone set to Simple graphics or a school computer with
    sound off doesn't change the laptop;
  - the level in progress takes the newer one, by its last-saved time.
- **Two devices playing at once:** whichever saves last wins for the level
  in progress. The other device's level stays on that device until it is
  replaced. This is acceptable; live sync is a non-goal.

## The save code

- **Shape:** four words from an original list of 1,024 short, plain
  English words (nature and everyday objects, nothing rude, no lookalikes),
  plus a 4-digit number, e.g. `oak-river-falcon-lamp-7342`. That is about
  53 bits, so guessing a code is not a practical attack against a
  rate-limited service.
- **Generation:** from `crypto.getRandomValues`.
- **Storage:**
  - the device keeps the code;
  - the service stores saves under a SHA-256 hash of the normalised code,
    never the code itself;
  - the hash is worked out in the browser (`crypto.subtle`), so the code
    never reaches the server.

## The save service

- **Where:** a new folder `server/` in this repo, deployed as its own Vercel
  project (root directory `server/`) from `main`. It stays separate from the
  Pages build and CI.
- **API:**
  - `GET /api/saves/{hash}` returns the save or 404;
  - `PUT /api/saves/{hash}` stores it;
  - `DELETE /api/saves/{hash}` erases it at once (owner's decision);
  - the body is the player's save as JSON, at most 256 KB. The builder
    measures a real late-game level-in-progress, and if it is bigger, it is
    compressed in the browser (`CompressionStream`) and the cap adjusted.
- **CORS:** only `https://sabuj000.github.io` and localhost dev origins.
- **Storage:** Vercel Blob (private) or a Vercel Marketplace Redis store,
  chosen in planning against the Hobby free-tier operation limits and the
  upload pattern above. Either is created from the existing Vercel account,
  with no separate sign-up.
- **Abuse and cost:**
  - **Size and shape:** a size cap. The server checks only the outer save
    (players, names, progress, times) and treats a level in progress as an
    opaque, size-capped value. *(Designer's call: an older or newer cached
    copy of the game can still upload.)*
  - **Rate limit:** per IP and per hash, if the chosen store allows it
    cheaply.
  - **No bills:** confirm in planning that the Hobby plan stops at its
    limits rather than billing. If anything could bill, the plan must cap it.
- **Retention:** saves untouched for 12 months may be deleted. The privacy
  note says so.
- **No logs of save contents.** IPs appear only in Vercel's own platform
  logs.

## Privacy note and docs

- A short "Saves and privacy" section in the README, linked from the start
  page. It says:
  - what is stored (the chosen name, game progress, the level in progress);
  - where (on the device, and on a Vercel-hosted service under a hashed
    code);
  - that there are no accounts or tracking;
  - that "Delete my online save" erases it at once;
  - the 12-month retention;
  - "anyone with your code can open your save".
- Start page hint under the name box: "Use a nickname, not your full name."
- The release checklist gains: the service is deployed, CORS is right, and
  a code round-trip works on the live site.

## Save format

- Saves move to `SAVE_VERSION` 2, which holds:
  - a list of players on the device, each with:
    - id;
    - name;
    - code;
    - progress, as in version 1;
    - an optional level in progress;
    - last-saved and last-sent times;
  - the current player.
- **Version 1 migration:** a version 1 save becomes one player, "Player 1".
  The version 1 text is copied to the backup key first, as the code already
  does for unreadable saves.
- **Level in progress:**
  - the World, plus fog explored and visible, the camera, and the level and
    difficulty;
  - `Uint8Array` fields and the `taken` Map get a written encoding;
  - the codec lives in `src/save/`, never in `src/sim`.
- **Reading a damaged level in progress:** it is dropped with a message, and
  the player's progress is still loaded.
- **Version check:** a level in progress saved by another game version is
  dropped with a message rather than loaded wrong. Progress itself always
  carries over.
  - *(Designer's call.)* "Version" is a separate `GAME_RULES_VERSION`,
    raised only when the simulation's rules or the level-in-progress layout
    change, not on every release. A test fails when sim data or the World
    shape changes without raising it.
- **Export and Import:** these now work per player, and include the level in
  progress.

## Left to the builder

- Exact layout and styling of the start page, within the existing UI look.
- The word list's content, within the rules above.
- Blob versus Redis, with the reasons recorded.
- Whether control groups survive a resume.
- How the codec encodes byte arrays (base64, run-length, or similar).
- How tests fake the network and storage.
- How the service is tested: in-process with a memory store, plus a live
  smoke check after deploy.

## Owner actions

- Approve creating the Vercel project and store on "sabuj000's projects".
  Claude will ask before each.
- Merging and releasing, as before.
