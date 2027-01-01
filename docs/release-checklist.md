# Release checklist

What has to be true before a version of Bannerwake is tagged and published. The legal part follows the design's legal checklist (`docs/superpowers/specs/2026-12-20-realm-rts-design.md`, section 3). It is not legal advice.

## Legal

| Area | Rule | Status | Where it is shown |
| --- | --- | --- | --- |
| Name | No "Age of …", "Empires" or similar; trademark search on the final title before the first public release. | **To do (owner):** the trademark search below. | `tests/legal.test.ts` keeps other games' names out of player text. |
| Art and audio | Only our own assets, or CC0 or CC-BY. | Done: all art is made in code: 3D models in `art/models/` rendered to the sprite sheets in `assets/sprites/` by `npm run art` and all sound is made in code (`src/data/sounds.json`, `src/render/audio.ts`). The asset files are those sprite sheets and our own screenshot, each listed in `CREDITS.md`. | `CREDITS.md`, `npm run check:credits` |
| Credits | `CREDITS.md` lists every file in `assets/`; CI fails otherwise. | Done. | `scripts/check-credits.ts`, run by `npm run check` |
| Factions | Three invented civilizations. | Version 1.1; the game has no factions yet. | README, "Roadmap" |
| Numbers | Costs, hit points and tech trees designed from scratch in our own data files. | Done. | `src/data/*.json` |
| UI | Our own layout, style, fonts and icons. | Done: plain HTML and CSS of our own, system fonts, no icon files. | `src/ui/` |
| Cheats | Our own cheat words, none of the well-known phrases from other games. | Done. | `src/data/cheats.json`, `tests/legal.test.ts`, `tests/game/cheats.test.ts` |
| Licenses | Code under MIT (`LICENSE`), art and audio under CC-BY 4.0 (`ASSETS-LICENSE`), stated in `CONTRIBUTING.md`. | Done. | `tests/legal.test.ts` |
| AI-written code | Reviewed and tested like any other code; no third-party code pasted in without its license. | Done: every milestone was reviewed and tested in its pull request. | Pull requests 1–10 |
| Disclaimer | The README says the game is not affiliated with any other game or company. | Done. | README, "Disclaimer"; `tests/legal.test.ts` |

## Trademark search (owner)

Search for the final title, in this order, and note what you find:

1. USPTO trademark search: <https://tmsearch.uspto.gov/>. Search the title as a word mark, in classes 9 (software) and 41 (entertainment).
2. EUIPO eSearch plus: <https://euipo.europa.eu/eSearch/>. Same title and classes.
3. WIPO Global Brand Database: <https://branddb.wipo.int/>, for marks registered elsewhere.
4. Steam, itch.io, the Apple App Store and Google Play: search the title for games with the same or a confusingly similar name.

The title is **Bannerwake**, chosen on 2027-01-01 to replace the working title "Realm RTS". A web search then found no game with that name, which covers only part of step 4; steps 1–3 and the store searches are still to do. If it conflicts with anything, choose a new title and change it in `index.html` (the `<title>`), `src/ui/startMenu.ts` (the start screen), `README.md` (the heading, status line and disclaimer), `package.json` (`name`), the licence files and `CREDITS.md`, then search again. Keep `realm-rts` in the repository name, the web addresses and the save keys, so links and saves keep working.

## Before tagging

1. `npm run check`, `npm run build` and `npm run check:build` all pass on `main`.
2. Play levels 1, 4 and 6 once on Medium in the deployed game.
3. The CI and Deploy workflows are green for the last commit on `main`.
4. The save service is deployed: the Vercel project `realm-rts-saves` shows a Ready production deployment of the last commit on `main`, with its Redis store connected.
5. CORS is right: `curl -i -H 'Origin: https://sabuj000.github.io' https://realm-rts-saves.vercel.app/api/saves/` followed by 64 zeros gives `404` with `access-control-allow-origin: https://sabuj000.github.io`, and the same with `Origin: https://example.com` gives no such header.
6. A code round-trip works on the live site: make a player, win a level, then in a private window use **I have a code** with that player's code; the stars come across. Delete the test player's online save afterwards.

## Tagging

Ask Claude to do this, or do it yourself:

1. In `CHANGELOG.md`, change "(unreleased)" to the release date.
2. Create the tag `v1.0.0` on `main`.
3. Publish a GitHub release for `v1.0.0`, with that version's changelog entry as its notes.
