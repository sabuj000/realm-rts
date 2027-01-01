/**
 * The realm-rts save service: one Vercel Function that keeps each player's
 * save under the SHA-256 of their private code.
 *
 *   GET    /api/saves/{hash}  the save, or 404
 *   PUT    /api/saves/{hash}  store it (at most 256 KB), kept 12 months from the last write
 *   DELETE /api/saves/{hash}  erase it at once
 *
 * It only answers the game's own pages (CORS), limits requests per address
 * and writes per save, checks the outer shape of a save (the game in
 * progress inside it is opaque), and never logs what a save contains. No
 * account, email or other personal data is involved.
 *
 * This file is self-contained on purpose: Vercel builds it as it is.
 */

/** Where saves and counters are kept; Redis in production, a map in tests. */
export type SaveStore = {
  get(key: string): Promise<string | null>
  set(key: string, value: string, ttlSeconds: number): Promise<void>
  del(key: string): Promise<void>
  /** Adds one to a counter that expires `ttlSeconds` after it starts, and returns the new count. */
  incr(key: string, ttlSeconds: number): Promise<number>
}

/** The largest save accepted, in bytes. */
export const MAX_BODY = 256 * 1024
/** How long a save is kept after its last write: 12 months. */
export const TTL_SECONDS = 365 * 24 * 3600
/** The pages allowed to call the service. */
export const ORIGINS = ['https://sabuj000.github.io', 'http://localhost:5173', 'http://localhost:4173']
/** Requests a minute from one address, and writes a minute to one save. */
export const IP_LIMIT = 60
export const WRITE_LIMIT = 10
const NAME_MAX = 20
const ACHIEVEMENTS_MAX = 100

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** True when `save` has the outer shape the game writes; the game in progress inside is not looked at. */
function validSave(save: unknown): boolean {
  if (!isRecord(save) || save.format !== 1 || typeof save.savedAt !== 'number') return false
  if (typeof save.name !== 'string' || save.name.length < 1 || save.name.length > NAME_MAX) return false
  const p = save.progress
  if (!isRecord(p) || !isRecord(p.levels) || typeof p.banner !== 'string' || typeof p.buildingStyle !== 'string') return false
  if (!Array.isArray(p.achievements) || p.achievements.length > ACHIEVEMENTS_MAX || !p.achievements.every((a) => typeof a === 'string')) return false
  if (save.game !== null && typeof save.game !== 'string') return false
  return save.gameSavedAt === null || typeof save.gameSavedAt === 'number'
}

/** The hash a request names, from its path or (after the rewrite) its query; null when it isn't 64 lowercase hex digits. */
function hashOf(url: URL): string | null {
  const hash = url.searchParams.get('hash') ?? url.pathname.split('/').pop() ?? ''
  return /^[0-9a-f]{64}$/.test(hash) ? hash : null
}

/** Answers one request at `now` (ms since 1970), using `store`. */
export async function handle(request: Request, store: SaveStore, now: number): Promise<Response> {
  const origin = request.headers.get('origin') ?? ''
  const cors: Record<string, string> = ORIGINS.includes(origin)
    ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' }
    : { Vary: 'Origin' }
  const reply = (status: number, body: string | null = null): Response =>
    new Response(body, { status, headers: body === null ? cors : { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
  if (request.method === 'OPTIONS') return reply(204)

  const hash = hashOf(new URL(request.url))
  if (!hash) return reply(400)
  const minute = Math.floor(now / 60_000)
  const ip = (request.headers.get('x-forwarded-for') ?? request.headers.get('x-real-ip') ?? 'unknown').split(',')[0]!.trim()
  if ((await store.incr(`rate:ip:${ip}:${minute}`, 60)) > IP_LIMIT) return reply(429)
  const key = `save:${hash}`

  switch (request.method) {
    case 'GET': {
      const save = await store.get(key)
      return save === null ? reply(404) : reply(200, save)
    }
    case 'PUT': {
      if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) return reply(413)
      const text = await request.text()
      if (new TextEncoder().encode(text).length > MAX_BODY) return reply(413)
      if ((await store.incr(`rate:hash:${hash}:${minute}`, 60)) > WRITE_LIMIT) return reply(429)
      let save: unknown
      try {
        save = JSON.parse(text)
      } catch {
        return reply(400)
      }
      if (!validSave(save)) return reply(400)
      await store.set(key, text, TTL_SECONDS)
      return reply(204)
    }
    case 'DELETE': {
      if ((await store.incr(`rate:hash:${hash}:${minute}`, 60)) > WRITE_LIMIT) return reply(429)
      await store.del(key)
      return reply(204)
    }
    default:
      return reply(405)
  }
}

let redis: Promise<SaveStore> | null = null

/** The production store: Redis from the Vercel Marketplace, reached with the env vars it sets. */
function redisStore(): Promise<SaveStore> {
  redis ??= (async () => {
    const { Redis } = await import('@upstash/redis')
    const env = process.env
    const client = new Redis({
      url: env.KV_REST_API_URL ?? env.UPSTASH_REDIS_REST_URL ?? '',
      token: env.KV_REST_API_TOKEN ?? env.UPSTASH_REDIS_REST_TOKEN ?? '',
      automaticDeserialization: false,
    })
    return {
      get: (k) => client.get<string>(k),
      set: async (k, v, ttl) => {
        await client.set(k, v, { ex: ttl })
      },
      del: async (k) => {
        await client.del(k)
      },
      incr: async (k, ttl) => {
        const n = await client.incr(k)
        if (n === 1) await client.expire(k, ttl)
        return n
      },
    }
  })()
  return redis
}

const serve = async (request: Request): Promise<Response> => handle(request, await redisStore(), Date.now())

/** Vercel's handlers, one per method. */
export const GET = serve
export const PUT = serve
export const DELETE = serve
export const OPTIONS = serve
