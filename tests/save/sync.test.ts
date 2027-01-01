/** Keeping a player's device copy and online copy in step. */
import { describe, expect, it } from 'vitest'
import { createSync, deleteOnline, mergePlayers } from '../../src/save/sync.ts'
import { toCloud, type Cloud, type CloudSave } from '../../src/save/cloud.ts'
import { CODE_WORDS } from '../../src/save/code.ts'
import { emptyProgress } from '../../src/save/progress.ts'
import { updatePlayer, type Device, type Player } from '../../src/save/players.ts'

const code = `${CODE_WORDS[5]}-${CODE_WORDS[6]}-${CODE_WORDS[7]}-${CODE_WORDS[8]}-1234`
const base: Player = { id: 'p', name: 'Asha', code, progress: emptyProgress(), game: null, savedAt: 100, dirty: false, sentAt: null }
const game = (savedAt: number): string => JSON.stringify({ rules: 1, savedAt })

/** A fake service holding one save, counting puts; `up` false makes it unreachable. */
function fakeCloud(stored: CloudSave | null = null): Cloud & { puts: { save: CloudSave; keepalive: boolean | undefined }[]; up: boolean; stored: CloudSave | null } {
  const c = {
    puts: [] as { save: CloudSave; keepalive: boolean | undefined }[], up: true, stored,
    async get() {
      if (!c.up) return 'offline' as const
      return c.stored ?? ('missing' as const)
    },
    async put(_code: string, save: CloudSave, keepalive?: boolean) {
      if (!c.up) return false
      c.puts.push({ save, keepalive })
      c.stored = save
      return true
    },
    async remove() {
      return c.up
    },
  }
  return c
}

function harness(player: Player, cloud: Cloud) {
  const clock = { t: 0 }
  const holder: { device: Device } = { device: { save: { version: 2, current: player.id, players: [player], device: { graphics: 'detailed', sound: 'on' } }, canSave: true, note: null } }
  const sync = createSync(cloud, () => holder.device, (d) => (holder.device = d), () => clock.t)
  const me = () => holder.device.save.players[0]!
  const touch = () => (holder.device = updatePlayer(holder.device, player.id, (p) => ({ ...p, dirty: true, savedAt: clock.t })))
  return { clock, holder, sync, me, touch }
}

describe('sync', () => {
  it('merges stars as the best of both, and takes the newer name, banner and game', () => {
    const local: Player = { ...base, savedAt: 100, progress: { ...emptyProgress(), levels: { 1: { medium: 3 } } }, game: game(90) }
    const remote: Player = { ...base, name: 'Asha K', savedAt: 200, progress: { ...emptyProgress(), levels: { 1: { hard: 1 }, 2: { medium: 2 } }, settings: { ...emptyProgress().settings, banner: 'green' } }, game: game(150) }
    const m = mergePlayers(local, remote)
    expect(m.progress.levels).toEqual({ 1: { medium: 3, hard: 1 }, 2: { medium: 2 } })
    expect(m.name).toBe('Asha K')
    expect(m.progress.settings.banner).toBe('green')
    expect(m.game).toBe(game(150))
    expect(m.id).toBe(local.id)
  })

  it('keeps a newer local game over an older online one, and the reverse', () => {
    expect(mergePlayers({ ...base, game: game(300) }, { ...base, game: game(200) }).game).toBe(game(300))
    expect(mergePlayers({ ...base, game: game(100) }, { ...base, game: game(200) }).game).toBe(game(200))
    expect(mergePlayers({ ...base, game: game(100) }, { ...base, game: null }).game).toBe(game(100))
  })

  it('pull brings the online copy in and merges it', async () => {
    const remote = await toCloud({ ...base, name: 'Online', savedAt: 500, progress: { ...emptyProgress(), levels: { 3: { hard: 2 } } } })
    const h = harness(base, fakeCloud(remote))
    await h.sync.pull(base.id)
    expect(h.me().name).toBe('Online')
    expect(h.me().progress.levels[3]).toEqual({ hard: 2 })
  })

  it('uploads at once on end, leave and progress; during play at most every 120 s', async () => {
    const cloud = fakeCloud()
    const h = harness(base, cloud)
    for (const t of [0, 60_000, 130_000]) {
      h.clock.t = t
      h.touch()
      await h.sync.push(base.id, 'play')
    }
    expect(cloud.puts).toHaveLength(2)
    h.clock.t = 131_000
    h.touch()
    await h.sync.push(base.id, 'progress')
    h.touch()
    await h.sync.push(base.id, 'end')
    expect(cloud.puts).toHaveLength(4)
  })

  it('an upload that fails keeps the player dirty, and the next chance retries', async () => {
    const cloud = fakeCloud()
    const h = harness({ ...base, dirty: true }, cloud)
    cloud.up = false
    await h.sync.push(base.id, 'end')
    expect(h.me().dirty).toBe(true)
    expect(h.sync.status(base.id)).toBe('local')
    cloud.up = true
    await h.sync.push(base.id, 'progress')
    expect(h.me().dirty).toBe(false)
    expect(h.me().sentAt).toBe(0)
    expect(h.sync.status(base.id)).toBe('saved')
  })

  it('leave uploads with keepalive', async () => {
    const cloud = fakeCloud()
    const h = harness({ ...base, dirty: true }, cloud)
    await h.sync.push(base.id, 'leave')
    expect(cloud.puts[0]!.keepalive).toBe(true)
  })

  it('a player who isn\'t dirty isn\'t uploaded', async () => {
    const cloud = fakeCloud()
    const h = harness(base, cloud)
    await h.sync.push(base.id, 'end')
    expect(cloud.puts).toHaveLength(0)
    expect(h.sync.status(base.id)).toBe('local')
  })

  it('a change made while uploading stays dirty', async () => {
    const cloud = fakeCloud()
    const h = harness({ ...base, dirty: true }, cloud)
    const put = cloud.put.bind(cloud)
    cloud.put = async (c, s, k) => {
      h.clock.t = 5
      h.touch()
      return put(c, s, k)
    }
    await h.sync.push(base.id, 'end')
    expect(h.me().dirty).toBe(true)
  })
})

describe('deleting the online save', () => {
  const next = `${CODE_WORDS[10]}-${CODE_WORDS[11]}-${CODE_WORDS[12]}-${CODE_WORDS[13]}-0001`

  it('deleting online gives the player a new code that isn\'t uploaded until they play', async () => {
    const cloud = fakeCloud()
    const removed: string[] = []
    cloud.remove = async (c) => {
      removed.push(c)
      return true
    }
    const h = harness({ ...base, dirty: true, sentAt: 5 }, cloud)
    const result = await deleteOnline(cloud, () => h.holder.device, base.id, next)
    if (typeof result === 'string') throw new Error(result)
    h.holder.device = result
    expect(removed).toEqual([code])
    expect(h.me()).toMatchObject({ code: next, dirty: false, sentAt: null })
    await h.sync.push(base.id, 'end')
    expect(cloud.puts).toHaveLength(0)
    expect(h.sync.status(base.id)).toBe('local')
  })

  it('a rejected delete keeps the old code', async () => {
    const cloud = fakeCloud()
    cloud.up = false
    const h = harness(base, cloud)
    expect(await deleteOnline(cloud, () => h.holder.device, base.id, next)).toBe('offline')
    expect(h.me().code).toBe(code)
  })
})

describe('final review fixes: sync', () => {
  it('pull marks the player unsent when this device has what the online copy lacks', async () => {
    const remote = await toCloud({ ...base, savedAt: 50, progress: { ...emptyProgress(), levels: { 5: { hard: 3 } } } })
    const h = harness({ ...base, progress: { ...emptyProgress(), levels: { 2: { medium: 1 } } } }, fakeCloud(remote))
    await h.sync.pull(base.id)
    expect(h.me().progress.levels).toEqual({ 2: { medium: 1 }, 5: { hard: 3 } })
    expect(h.me().dirty).toBe(true)
  })

  it('pull of an online copy that already has everything leaves the player sent', async () => {
    const remote = await toCloud({ ...base, savedAt: 50, progress: { ...emptyProgress(), levels: { 5: { hard: 3 } } } })
    const h = harness({ ...base, sentAt: 1 }, fakeCloud(remote))
    await h.sync.pull(base.id)
    expect(h.me().dirty).toBe(false)
  })

  it('an end upload merges the online copy first, so it never drops another device\'s stars', async () => {
    const cloud = fakeCloud(await toCloud({ ...base, savedAt: 500, progress: { ...emptyProgress(), levels: { 5: { hard: 3 } } } }))
    const h = harness({ ...base, dirty: true, progress: { ...emptyProgress(), levels: { 2: { medium: 1 } } } }, cloud)
    await h.sync.push(base.id, 'end')
    expect(cloud.puts.at(-1)!.save.progress.levels).toEqual({ 2: { medium: 1 }, 5: { hard: 3 } })
  })

  it('open pushes only after the pull has merged', async () => {
    const cloud = fakeCloud(await toCloud({ ...base, savedAt: 500, progress: { ...emptyProgress(), levels: { 5: { hard: 3 } } } }))
    const h = harness({ ...base, dirty: true }, cloud)
    await h.sync.open(base.id)
    expect(cloud.puts).toHaveLength(1)
    expect(cloud.puts[0]!.save.progress.levels).toEqual({ 5: { hard: 3 } })
  })

  it('leave sends the prepared save before returning, with keepalive when it is small', async () => {
    const sent: { hash: string; body: string; keepalive: boolean }[] = []
    const cloud = { ...fakeCloud(), putPrepared: (hash: string, body: string, keepalive: boolean) => { sent.push({ hash, body, keepalive }); return Promise.resolve(true) } }
    const h = harness({ ...base, dirty: true }, cloud)
    await h.sync.prepare(base.id)
    h.sync.leave(base.id)
    expect(sent).toHaveLength(1)
    expect(sent[0]!.keepalive).toBe(true)
    expect(JSON.parse(sent[0]!.body).name).toBe('Asha')
  })

  it('a prepared save over 60 KB leaves without keepalive', async () => {
    const sent: boolean[] = []
    const cloud = { ...fakeCloud(), putPrepared: (_h: string, _b: string, keepalive: boolean) => { sent.push(keepalive); return Promise.resolve(true) } }
    const big = Array.from({ length: 40_000 }, (_, i) => (i * 2654435761) % 4294967296).join(',')
    const h = harness({ ...base, dirty: true, game: JSON.stringify({ savedAt: 1, noise: big }) }, cloud)
    await h.sync.prepare(base.id)
    h.sync.leave(base.id)
    expect(sent).toEqual([false])
  })

  it('deleting online keeps what another tab saved while it waited', async () => {
    const cloud = fakeCloud()
    const h = harness(base, cloud)
    cloud.remove = async () => {
      h.holder.device = updatePlayer(h.holder.device, base.id, (p) => ({ ...p, progress: { ...emptyProgress(), levels: { 7: { hard: 1 } } } }))
      return true
    }
    const result = await deleteOnline(cloud, () => h.holder.device, base.id, `${CODE_WORDS[10]}-${CODE_WORDS[11]}-${CODE_WORDS[12]}-${CODE_WORDS[13]}-0001`)
    if (typeof result === 'string') throw new Error(result)
    expect(result.save.players[0]!.progress.levels[7]).toEqual({ hard: 1 })
  })
})
