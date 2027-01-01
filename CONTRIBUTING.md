# Contributing to Bannerwake

Thank you for helping. By contributing, you agree that your code is licensed under the MIT License and your original art and audio under CC BY 4.0 (see `LICENSE` and `ASSETS-LICENSE`).

## Keep it original

Bannerwake is inspired by the real-time strategy genre, not by any single game. Never add anything taken from another game:

- names, titles, characters or campaign stories
- art, icons, fonts, sounds or music, even as placeholders
- unit stats, costs or tech-tree tables
- a recognisable copy of another game's screen layout
- another game's cheat codes

## Assets

- Only add art or audio you made yourself, or that is licensed `CC0-1.0`, `CC-BY-3.0` or `CC-BY-4.0`. Check each file's own license, not only the site's.
- Add a row for every new file in `assets/` to `CREDITS.md`: file path (relative to `assets/`), author, source URL and license.
- `npm run check:credits` fails if a file is missing or its license isn't allowed.

## Code

- TypeScript, strict mode. Game rules go in `src/sim/` and must not use Phaser, browser APIs, `Date` or `Math.random` (lint enforces this). Use the seeded random number generator in `src/sim/rng.ts`.
- Comments: every file starts with a short header saying what it is for. Every exported function and type has a doc comment. Comment any line whose purpose isn't obvious, explaining *why*. Don't comment obvious lines.
- Write the test first for any change to game rules.

## Before opening a pull request

```bash
npm run check
```

All checks must pass.
