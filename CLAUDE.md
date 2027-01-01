# Bannerwake: rules for coding agents

Design: `docs/superpowers/specs/2026-12-20-realm-rts-design.md`. Plans: `docs/superpowers/plans/`.

- Original content only. No name, art, audio, text, stats, UI layout or cheat words from Age of Empires or any other game. The title is "Bannerwake" (formerly "Realm RTS"); the repository, web addresses and save keys keep `realm-rts`. The title still needs the owner's trademark search.
- Code is MIT (`LICENSE`); original art and audio are CC-BY 4.0 (`ASSETS-LICENSE`).
- Every file in `assets/` is listed in `CREDITS.md` with author, source URL and license (`CC0-1.0`, `CC-BY-3.0` or `CC-BY-4.0`). `npm run check:credits` enforces it.
- `src/sim/` is pure and deterministic: no `phaser`, `window`, `document`, `Date` or `Math.random` (ESLint enforces it). Use `src/sim/rng.ts`. Tick rate: 20 per second.
- Comments: a header in every file; doc comments on every export; comment non-obvious lines with *why*; never comment obvious lines.
- Exact dependency versions in `package.json`; commit `package-lock.json`.
- Test first. Run `npm run check` before every pull request. Work on a `feat/<summary>` branch; never merge your own pull request.
