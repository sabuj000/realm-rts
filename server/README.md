# realm-rts save service

One Vercel Function (`api/saves.ts`) that keeps each player's save under the
SHA-256 of their private save code. The game computes the hash in the
browser, so the service never sees a code, and no account, email or other
personal data is involved.

| Request | Does |
|---|---|
| `GET /api/saves/{hash}` | Returns the save, or 404 |
| `PUT /api/saves/{hash}` | Stores the save (JSON, at most 256 KB), kept 12 months from its last write |
| `DELETE /api/saves/{hash}` | Erases the save at once |

It only answers the game's pages (`https://sabuj000.github.io` and localhost),
allows 60 requests a minute per address and 10 writes a minute per save,
checks the outer shape of each save, and never logs save contents.

## Deploying

A Vercel project with **Root Directory** `server`, framework "Other",
production branch `main`, and a Redis store from the Vercel Marketplace
connected to it. The store sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`
(or `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`), which the
function reads. Production must not sit behind Vercel Authentication.

## Trying it locally

`npm run saves:dev` (from the repository root) serves the same code on
http://localhost:8787 with saves kept in memory. Build or run the game with
`VITE_SAVE_SERVICE_URL=http://localhost:8787` to use it.
