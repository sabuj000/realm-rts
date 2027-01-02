# Bannerwake

![The launch page: the Bannerwake title in gold over a painted valley at dusk, an army in blue under raised banners, and the menu buttons](assets/screenshot.png)

Every soldier, building, tree and rock is a small 3D model built in this repository's code and rendered to sprites (`npm run art`). Units face eight ways and walk, work, fight and fall; the contact sheet in `docs/images/contact-sheet.png` shows them all.

An original, open-source real-time strategy game for the web browser. Gather resources, grow a town through three ages, train an army and defeat computer opponents across 10 levels on Beginner, Medium or Hard.

> **Status:** version 1.0.0 is released; all ten levels are playable. The title "Bannerwake" (formerly the working title "Realm RTS") still needs the owner's trademark search. See the [changelog](CHANGELOG.md) and the [release checklist](docs/release-checklist.md).

## Play locally

You need [Node.js](https://nodejs.org/) 22.18 or newer.

```bash
npm install
npm run dev
```

Then open the address Vite prints (usually http://localhost:5173/realm-rts/).

## Play

The game opens on its launch page. The first time, a short illustrated story sets the scene: the valley of Larkvale lost its banners to the Ashen Crown, and five homesteaders have come back to raise them. Skip it with Esc, or watch it again later with **Watch the story** (S). The game also plays a short theme of its own on the menus, which follows the Sound setting.

**Campaign** opens ten levels, each with a short story and one goal, from gathering your first resources to a final battle. Pick a level, then a difficulty (Beginner shows hints, and I hides them; Medium shows them when you press I; Hard shows none). Press O, or the − button, to fold the goal panel down to the goal and its progress. Level 1 is open from the start, and winning a level opens the next.

- `?level=3&difficulty=hard` opens a level directly, once it is open.
- `?seed=2&difficulty=medium` opens free play on a generated map instead, once free play is unlocked.

![Level 1: real-lit rolling ground, workers at the berry bushes with a worn trail behind them from the town centre, trees and rocks, with the build panel and minimap](assets/screenshot-play.png)

The map starts dark. Unexplored land is black, and land you have explored but can't see right now is greyed out; your units and buildings light up what is around them.

The game has sound effects, made in the browser as it plays. Switch them off with the **Sound** button at the top of the screen, or on the rewards screen; the choice is saved. On a slower computer, choose **Simple** graphics on the rewards screen for flat colours instead of the detailed sprites. If the sprites can't load, the game switches to Simple by itself and says so.

### Rewards and saves

Winning a level earns one to three stars: one for the win, one for finishing in time, and one for that level's bonus goal (shown on the briefing). The difficulty you won on earns a medal: bronze for Beginner, silver for Medium, gold for Hard. Stars add up to 30 and unlock banner colours for your side and new building styles; winning level 10 unlocks free play. There are also 15 achievements to earn. Press R on the level menu to see them all and to choose your banner, building style, graphics and sound.

### Players, autosave and save codes

The game first asks **Who's playing?** Each player on a device picks a name and gets a private **save code** of four words and four digits, such as `oak-river-falcon-lamp-7342`. Write it down: typing it under **I have a code** on another device (a phone, a school computer) brings that player's stars, rewards and game in progress there. Codes ignore capital letters, spaces and hyphens. A device with one player skips the question; **Switch player (P)** on the level menu brings it back.

A level in progress is saved every 30 seconds, when you switch away from the page, and when you close it. **Continue (C)** on the level menu carries it on where you left it. Free play is saved the same way. Starting a different level asks first, because each player keeps one game in progress.

The rewards screen (R) shows your code and whether the save service has your latest save ("Saved") or only this device does ("Saved on this device only", for example when you are offline; it is sent at the next chance). There you can also rename yourself, remove yourself from this device, or delete your online save. **Export progress** saves your progress and game in progress in a file, and **Import progress** brings it back, on this or another browser; older progress files still import. Graphics and Sound are settings of each device, not of the player.

If the saved players can't be read, the game starts fresh and keeps a copy under `realm-rts.device.backup`. Progress from version 1.x becomes "Player 1" with a new code; the old save is copied to `realm-rts.progress.v1` first.

### Saves and privacy

- **What is stored:** the name you choose, your progress (stars, medals, achievements, banner and building style, and whether you have seen the opening story) and your game in progress. No email, password, account or tracking. Use a nickname, not your full name.
- **Where:** in this browser's local storage, and on a small save service of this project's own, hosted on Vercel. The service keeps each save under a fingerprint (SHA-256) of your code, worked out in your browser; it never receives the code itself, and it doesn't log what saves contain. Vercel's own platform logs see your IP address, as for any website.
- **Anyone with your code can open your save,** so share it only with devices you use.
- **Delete my online save** on the rewards screen erases it from the service at once. This device keeps your progress under a new code, which starts working once you play again, and the old code stops working. Another device that still has you as a player keeps the old code and would save you online again under it, so remove yourself from those devices first.
- Saves that haven't been saved again for **12 months** may be deleted from the service (playing saves them again; only opening them doesn't). Saves on your device stay until you clear your browser data.
- The game works without the service: if it can't be reached, everything is saved on the device and sent later.

The service runs on Vercel's free Hobby plan, which is for personal, non-commercial projects like this one. Its code is in [`server/`](server/README.md).

### Cheats

Press Enter, type a code and press Enter again. Codes ignore capital letters and extra spaces.

| Code | Effect |
| --- | --- |
| `full larder` | +1000 food |
| `timber` | +1000 wood |
| `bedrock` | +1000 stone |
| `golden hour` | +1000 gold |
| `clear skies` | lifts the fog for the rest of the game |
| `quick hands` | your buildings under construction finish at once, now and for the rest of the game |
| `victory now` | wins the level |

Using any code marks the game as cheated, and a "Cheats on" badge shows. You can still win, but a cheated game earns no stars, medals, achievements or unlocks, and doesn't open the next level. Play the level again without codes to earn them.

## Develop

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the game with live reload |
| `npm test` | Run the tests |
| `npm run check` | Type check, lint, tests and the asset-credits check; run before every pull request |
| `npm run build` | Build the site into `dist/` |
| `npm run saves:dev` | Run the save service on http://localhost:8787 with saves kept in memory; start the game with `VITE_SAVE_SERVICE_URL=http://localhost:8787 npm run dev` to use it |

The game rules live in `src/sim/` and never touch the browser, so they are tested without one. See [CONTRIBUTING.md](CONTRIBUTING.md) and the [design](docs/superpowers/specs/2026-12-20-realm-rts-design.md). To build the game from scratch, or to see how each milestone was built, read [docs/BUILDING.md](docs/BUILDING.md).

## Roadmap

Version 1.1 is planned to add factions, each with its own look and bonuses, and walls.

## Disclaimer

Bannerwake is a fan-inspired game in the real-time strategy genre. It is not affiliated with, endorsed by or connected to any other game, publisher or company. All names, art, audio, text and game data in this project are original or used under the licenses listed in [CREDITS.md](CREDITS.md).

## License

- Code: [MIT](LICENSE)
- Original art and audio: [CC BY 4.0](ASSETS-LICENSE)
- Third-party assets: as listed in [CREDITS.md](CREDITS.md)
