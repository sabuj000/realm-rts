/** Talking to the save service: what is sent, where, and what happens when it is missing, down or silent. */
import { describe, expect, it } from 'vitest'
import { createCloud, fromCloud, toCloud, type CloudSave } from '../../src/save/cloud.ts'
import { CODE_WORDS, codeHash } from '../../src/save/code.ts'
import { emptyProgress } from '../../src/save/progress.ts'
import type { Player } from '../../src/save/players.ts'

const code = `${CODE_WORDS[1]}-${CODE_WORDS[2]}-${CODE_WORDS[3]}-${CODE_WORDS[4]}-0042`
const player: Player = {
  id: 'p1', name: 'Asha', code, progress: { ...emptyProgress(), levels: { 2: { hard: 3 } }, settings: { banner: 'blue', buildingStyle: 'plain', graphics: 'simple', sound: 'off' } },
  game: '{"rules":1,"savedAt":77,"world":{"tick":5}}', savedAt: 100, dirty: true, sentAt: null,
}

type Call = { url: string; init: RequestInit | undefined }
/** A fetch that records calls and answers with `answer`. */
function fakeFetch(answer: (call: Call) => Response | Promise<Response>): { fetch: typeof fetch; calls: Call[] } {
  const calls: Call[] = []
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    const call = { url: String(url), init }
    calls.push(call)
    return answer(call)
  }) as typeof fetch
  return { fetch: f, calls }
}

describe('the save service client', () => {
  it('puts and gets under the code\'s hash, never the code', async () => {
    let stored: string | null = null
    const net = fakeFetch((c) => {
      if (c.init?.method === 'PUT') {
        stored = String(c.init.body)
        return new Response(null, { status: 204 })
      }
      return new Response(stored, { status: 200 })
    })
    const cloud = createCloud('https://saves.example', net.fetch)
    const save = await toCloud(player)
    expect(await cloud.put(code, save)).toBe(true)
    expect(await cloud.get(code)).toEqual(save)
    const hash = await codeHash(code)
    for (const c of net.calls) {
      expect(c.url).toBe(`https://saves.example/api/saves/${hash}`)
      for (const word of code.split('-')) expect(`${c.url} ${String(c.init?.body ?? '')}`).not.toContain(`${word}-`)
    }
  })

  it('404 is missing; a network error is offline', async () => {
    expect(await createCloud('https://s', fakeFetch(() => new Response(null, { status: 404 })).fetch).get(code)).toBe('missing')
    expect(await createCloud('https://s', fakeFetch(() => Promise.reject(new TypeError('network'))).fetch).get(code)).toBe('offline')
    expect(await createCloud('https://s', fakeFetch(() => new Response('oops', { status: 500 })).fetch).put(code, await toCloud(player))).toBe(false)
  })

  it('a request that never answers times out and leaves the save unsent', async () => {
    const silent = fakeFetch(() => new Promise<Response>(() => {}))
    const cloud = createCloud('https://s', silent.fetch, 50)
    expect(await cloud.get(code)).toBe('offline')
    expect(await cloud.put(code, await toCloud(player))).toBe(false)
  })

  it('the game in progress travels gzipped and comes back the same', async () => {
    const save = await toCloud(player)
    expect(save.game).not.toBe(player.game)
    expect(save.gameSavedAt).toBe(77)
    const back = await fromCloud(save, code, 500)
    expect(back.game).toBe(player.game)
    expect(back.progress.levels).toEqual(player.progress.levels)
    expect(back).toMatchObject({ name: 'Asha', code, savedAt: 100, dirty: false, sentAt: 500 })
  })

  it('graphics and sound never leave the device', async () => {
    const save: CloudSave = await toCloud(player)
    expect(JSON.stringify(save)).not.toMatch(/graphics|sound/)
  })

  it('leave uploads with keepalive', async () => {
    const net = fakeFetch(() => new Response(null, { status: 204 }))
    await createCloud('https://s', net.fetch).put(code, await toCloud(player), true)
    expect(net.calls[0]!.init?.keepalive).toBe(true)
  })
})

describe('final review fixes: cloud', () => {
  it('a response whose body never arrives times out', async () => {
    const stalled = fakeFetch(() => ({ ok: true, status: 200, json: () => new Promise(() => {}) }) as unknown as Response)
    expect(await createCloud('https://s', stalled.fetch, 50).get(code)).toBe('offline')
  })

  it('a stored code is sent by its hash even if one of its words left the list', async () => {
    const net = fakeFetch(() => new Response(null, { status: 404 }))
    const old = 'zzzold-oak-elm-ash-1234'
    expect(await createCloud('https://s', net.fetch).get(old)).toBe('missing')
    expect(net.calls[0]!.url).toMatch(/\/api\/saves\/[0-9a-f]{64}$/)
  })

  it('carries the story-seen flag online and back, and its absence too', async () => {
    const seen: Player = { ...player, progress: { ...player.progress, storySeen: true } }
    const there = await toCloud(seen)
    expect(there.progress.storySeen).toBe(true)
    expect((await fromCloud(there, code, 5)).progress.storySeen).toBe(true)
    const unseen = await toCloud(player)
    expect('storySeen' in unseen.progress).toBe(false)
    expect((await fromCloud(unseen, code, 5)).progress.storySeen).toBeUndefined()
  })
})
