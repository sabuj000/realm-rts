/** The save service: storing, returning and deleting saves, and refusing what it shouldn't take. */
import { describe, expect, it, vi } from 'vitest'
import { MAX_BODY, TTL_SECONDS, handle, type SaveStore } from '../../server/api/saves.ts'

/** An in-memory store that records each write's expiry. */
function memoryStore(): SaveStore & { ttl: Map<string, number> } {
  const data = new Map<string, string>()
  const ttl = new Map<string, number>()
  return {
    ttl,
    async get(k) {
      return data.get(k) ?? null
    },
    async set(k, v, t) {
      data.set(k, v)
      ttl.set(k, t)
    },
    async del(k) {
      data.delete(k)
    },
    async incr(k) {
      const n = Number(data.get(k) ?? 0) + 1
      data.set(k, String(n))
      return n
    },
  }
}

const HASH = 'a'.repeat(64)
const ORIGIN = 'https://sabuj000.github.io'
const save = { format: 1, name: 'Asha', progress: { levels: { 2: { hard: 3 } }, achievements: ['first-win'], banner: 'blue', buildingStyle: 'plain' }, game: null, savedAt: 1, gameSavedAt: null }

const req = (method: string, body?: string, opts: { hash?: string; origin?: string; ip?: string } = {}): Request =>
  new Request(`https://saves.example/api/saves/${opts.hash ?? HASH}`, {
    method,
    body,
    headers: { origin: opts.origin ?? ORIGIN, 'x-forwarded-for': opts.ip ?? '1.2.3.4', 'content-type': 'application/json' },
  })

describe('the save service', () => {
  it('stores, returns and deletes a save under its hash', async () => {
    const store = memoryStore()
    expect((await handle(req('PUT', JSON.stringify(save)), store, 0)).status).toBe(204)
    const got = await handle(req('GET'), store, 0)
    expect(got.status).toBe(200)
    expect(await got.json()).toEqual(save)
    expect(got.headers.get('access-control-allow-origin')).toBe(ORIGIN)
    expect((await handle(req('DELETE'), store, 0)).status).toBe(204)
    expect((await handle(req('GET'), store, 0)).status).toBe(404)
  })

  it('keeps the story-seen flag the game adds, unchanged, with no service update needed', async () => {
    const store = memoryStore()
    const seen = { ...save, progress: { ...save.progress, storySeen: true } }
    expect((await handle(req('PUT', JSON.stringify(seen)), store, 0)).status).toBe(204)
    expect(await (await handle(req('GET'), store, 0)).json()).toEqual(seen)
  })

  it('rejects a malformed hash with 400', async () => {
    expect((await handle(req('GET', undefined, { hash: 'oak-river' }), memoryStore(), 0)).status).toBe(400)
    expect((await handle(req('GET', undefined, { hash: 'A'.repeat(64) }), memoryStore(), 0)).status).toBe(400)
  })

  it('rejects a body over 256 KB with 413', async () => {
    const big = JSON.stringify({ ...save, game: 'x'.repeat(MAX_BODY) })
    expect((await handle(req('PUT', big), memoryStore(), 0)).status).toBe(413)
  })

  it('rejects a save whose outer shape is wrong with 400', async () => {
    const store = memoryStore()
    for (const bad of ['{', JSON.stringify({ ...save, format: 2 }), JSON.stringify({ ...save, name: '' }), JSON.stringify({ ...save, name: 'x'.repeat(21) }),
      JSON.stringify({ ...save, progress: { ...save.progress, levels: [] } }), JSON.stringify({ ...save, progress: { ...save.progress, achievements: Array(101).fill('a') } }),
      JSON.stringify({ ...save, game: 5 }), JSON.stringify({ ...save, savedAt: 'x' })]) {
      expect((await handle(req('PUT', bad), store, 0)).status, bad.slice(0, 40)).toBe(400)
    }
    // The game in progress is opaque: any string is taken.
    expect((await handle(req('PUT', JSON.stringify({ ...save, game: 'H4sIAAAA' })), store, 0)).status).toBe(204)
  })

  it('sets a 12-month expiry on every write', async () => {
    const store = memoryStore()
    await handle(req('PUT', JSON.stringify(save)), store, 0)
    expect(store.ttl.get(`save:${HASH}`)).toBe(TTL_SECONDS)
    expect(TTL_SECONDS).toBe(365 * 24 * 3600)
  })

  it('answers CORS only for the game\'s origins', async () => {
    const ok = await handle(req('OPTIONS'), memoryStore(), 0)
    expect(ok.status).toBe(204)
    expect(ok.headers.get('access-control-allow-origin')).toBe(ORIGIN)
    expect(ok.headers.get('access-control-allow-methods')).toMatch(/GET.*PUT.*DELETE/)
    const local = await handle(req('OPTIONS', undefined, { origin: 'http://localhost:5173' }), memoryStore(), 0)
    expect(local.headers.get('access-control-allow-origin')).toBe('http://localhost:5173')
    const evil = await handle(req('OPTIONS', undefined, { origin: 'https://evil.example' }), memoryStore(), 0)
    expect(evil.headers.get('access-control-allow-origin')).toBeNull()
  })

  it('limits requests per IP and writes per hash with 429', async () => {
    const store = memoryStore()
    for (let i = 0; i < 10; i++) expect((await handle(req('PUT', JSON.stringify(save), { ip: `9.9.9.${i}` }), store, 0)).status).toBe(204)
    expect((await handle(req('PUT', JSON.stringify(save), { ip: '9.9.9.99' }), store, 0)).status).toBe(429)
    // A new minute starts afresh.
    expect((await handle(req('PUT', JSON.stringify(save), { ip: '9.9.9.98' }), store, 60_000)).status).toBe(204)
    const reads = memoryStore()
    for (let i = 0; i < 60; i++) await handle(req('GET', undefined, { ip: '5.5.5.5' }), reads, 0)
    expect((await handle(req('GET', undefined, { ip: '5.5.5.5' }), reads, 0)).status).toBe(429)
    expect((await handle(req('GET', undefined, { ip: '6.6.6.6' }), reads, 0)).status).toBe(404)
  })

  it('never logs a save', async () => {
    const spies = (['log', 'info', 'warn', 'error'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}))
    const store = memoryStore()
    await handle(req('PUT', JSON.stringify(save)), store, 0)
    await handle(req('GET'), store, 0)
    await handle(req('PUT', '{'), store, 0)
    for (const spy of spies) {
      for (const call of spy.mock.calls) expect(JSON.stringify(call)).not.toContain('Asha')
      spy.mockRestore()
    }
  })
})
