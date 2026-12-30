# Realm RTS

An original, open-source real-time strategy game for the web browser. Gather resources, grow a town through three ages, train an army and defeat computer opponents across 10 levels on Beginner, Medium or Hard.

> **Status:** early prototype (milestone 7 of 10). "Realm RTS" is a working title.

## Play locally

You need [Node.js](https://nodejs.org/) 22.18 or newer.

```bash
npm install
npm run dev
```

Then open the address Vite prints (usually http://localhost:5173/realm-rts/).

## Play

The game opens on the campaign: ten levels, each with a short story and one goal, from gathering your first resources to a final battle. Pick a level, then a difficulty (Beginner shows hints; Medium shows them when you press I; Hard shows none). Level 1 is open from the start, and winning a level opens the next.

- `?level=3&difficulty=hard` opens a level directly, once it is open.
- `?seed=2&difficulty=medium` opens free play on a generated map instead.

### Rewards and saves

Winning a level earns one to three stars: one for the win, one for finishing in time, and one for that level's bonus goal (shown on the briefing). The difficulty you won on earns a medal: bronze for Beginner, silver for Medium, gold for Hard. Stars add up to 30 and unlock banner colours for your side and new building styles; winning level 10 unlocks free play. There are also 15 achievements to earn. Press R on the level menu to see them all and to choose your banner and building style.

Progress is saved automatically in this browser's local storage, on this device only. Clearing your browser data deletes it, so use **Export progress** on the rewards screen to keep a copy in a file, and **Import progress** to bring it back, on this or another browser. If a save can't be read, the game starts fresh and keeps a copy of the old one under `realm-rts.progress.backup`.

## Develop

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the game with live reload |
| `npm test` | Run the tests |
| `npm run check` | Type check, lint, tests and the asset-credits check; run before every pull request |
| `npm run build` | Build the site into `dist/` |

The game rules live in `src/sim/` and never touch the browser, so they are tested without one. See [CONTRIBUTING.md](CONTRIBUTING.md) and the [design](docs/superpowers/specs/2026-12-20-realm-rts-design.md).

## Disclaimer

Realm RTS is a fan-inspired game in the real-time strategy genre. It is not affiliated with, endorsed by or connected to any other game, publisher or company. All names, art, audio, text and game data in this project are original or used under the licenses listed in [CREDITS.md](CREDITS.md).

## License

- Code: [MIT](LICENSE)
- Original art and audio: [CC BY 4.0](ASSETS-LICENSE)
- Third-party assets: as listed in [CREDITS.md](CREDITS.md)
