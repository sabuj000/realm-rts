/** The "Who's playing?" page: when it shows, how players are listed, and joining with a code. */
import { describe, expect, it } from 'vitest'
import { joinWithCode, playersView, startScreen } from '../../src/ui/players.ts'
import { addPlayer, currentPlayer, loadDevice, type Device } from '../../src/save/players.ts'
import { toCloud, type Cloud, type CloudSave } from '../../src/save/cloud.ts'
import { CODE_WORDS } from '../../src/save/code.ts'
import { emptyProgress } from '../../src/save/progress.ts'

const ok = (d: Device | { error: string }): Device => {
  if ('error' in d) throw new Error(d.error)
  return d
}
const fresh = (): Device => loadDevice(null, 0)
const code = `${CODE_WORDS[9]}-${CODE_WORDS[99]}-${CODE_WORDS[199]}-${CODE_WORDS[299]}-4321`

/** A service holding saves by code; counts gets. */
function cloudWith(saves: Record<string, CloudSave>, up = true): Cloud & { gets: number } {
  const c = {
    gets: 0,
    async get(k: string) {
      c.gets++
      if (!up) return 'offline' as const
      return saves[k] ?? ('missing' as const)
    },
    put: async () => up,
    remove: async () => up,
  }
  return c
}

describe('who is playing', () => {
  it('start screen: none is new, one is skip, two is pick', () => {
    const one = ok(addPlayer(fresh(), 'Asha', 1))
    expect(startScreen(fresh().save)).toBe('new')
    expect(startScreen(one.save)).toBe('skip')
    expect(startScreen(ok(addPlayer(one, 'Ravi', 2)).save)).toBe('pick')
  })

  it('the players list shows stars and puts the latest first', () => {
    let d = ok(addPlayer(fresh(), 'Asha', 1))
    d = ok(addPlayer(d, 'Ravi', 5))
    const asha = d.save.players[0]!.id
    d = { ...d, save: { ...d.save, players: d.save.players.map((p) => (p.id === asha ? { ...p, savedAt: 9, progress: { ...emptyProgress(), levels: { 1: { medium: 3 }, 2: { hard: 2 } } } } : p)) } }
    expect(playersView(d.save)).toEqual([{ id: asha, name: 'Asha', stars: 5 }, { id: d.save.players[1]!.id, name: 'Ravi', stars: 0 }])
  })

  it('joining with a known code adds the player and makes them current', async () => {
    const online = await toCloud({ id: 'x', name: 'Asha', code, progress: { ...emptyProgress(), levels: { 4: { hard: 3 } } }, game: null, savedAt: 50, dirty: false, sentAt: 1 })
    const joined = await joinWithCode(() => fresh(), ` ${code.toUpperCase()} `, cloudWith({ [code]: online }), 100)
    if (typeof joined === 'string') throw new Error(joined)
    const me = currentPlayer(joined)!
    expect(me).toMatchObject({ name: 'Asha', code, dirty: false })
    expect(me.progress.levels[4]).toEqual({ hard: 3 })
  })

  it('joining with a code already on this device merges into that player', async () => {
    const d = ok(addPlayer(fresh(), 'Asha', 1, code))
    const online = await toCloud({ id: 'x', name: 'Asha', code, progress: { ...emptyProgress(), levels: { 4: { hard: 3 } } }, game: null, savedAt: 50, dirty: false, sentAt: 1 })
    const joined = await joinWithCode(() => d, code, cloudWith({ [code]: online }), 100)
    if (typeof joined === 'string') throw new Error(joined)
    expect(joined.save.players).toHaveLength(1)
    expect(currentPlayer(joined)!.progress.levels[4]).toEqual({ hard: 3 })
  })

  it('a joined player whose name is taken here gets a number', async () => {
    const d = ok(addPlayer(fresh(), 'Asha', 1))
    const online = await toCloud({ id: 'x', name: 'Asha', code, progress: emptyProgress(), game: null, savedAt: 50, dirty: false, sentAt: 1 })
    const joined = await joinWithCode(() => d, code, cloudWith({ [code]: online }), 100)
    if (typeof joined === 'string') throw new Error(joined)
    expect(joined.save.players.map((p) => p.name)).toEqual(['Asha', 'Asha 2'])
  })

  it('joining with a code typed badly never calls the cloud', async () => {
    const cloud = cloudWith({})
    expect(await joinWithCode(() => fresh(), 'oak river', cloud, 0)).toBe('bad')
    expect(cloud.gets).toBe(0)
  })

  it('an unknown code is missing; an unreachable service is offline', async () => {
    expect(await joinWithCode(() => fresh(), code, cloudWith({}), 0)).toBe('missing')
    expect(await joinWithCode(() => fresh(), code, cloudWith({}, false), 0)).toBe('offline')
  })
})

describe('final review fixes: joining', () => {
  it('joining keeps what another tab saved while it waited', async () => {
    const online = await toCloud({ id: 'x', name: 'Asha', code, progress: emptyProgress(), game: null, savedAt: 50, dirty: false, sentAt: 1 })
    let current = ok(addPlayer(fresh(), 'Ravi', 1))
    const cloud = cloudWith({ [code]: online })
    const get = cloud.get.bind(cloud)
    cloud.get = async (k: string) => {
      current = ok(addPlayer(current, 'Mina', 2))
      return get(k)
    }
    const joined = await joinWithCode(() => current, code, cloud, 100)
    if (typeof joined === 'string') throw new Error(joined)
    expect(joined.save.players.map((p) => p.name)).toEqual(['Ravi', 'Mina', 'Asha'])
  })
})
