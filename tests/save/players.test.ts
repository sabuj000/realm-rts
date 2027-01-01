/** Several players on one device: moving 1.x progress over, names, the adapter the old save code uses, and full storage. */
import { describe, expect, it } from 'vitest'
import { BACKUP_V1_KEY, SAVE_KEY, emptyProgress, loadProgress, saveMerged, type Progress, type Store } from '../../src/save/progress.ts'
import { DEVICE_BACKUP_KEY, DEVICE_KEY, GAME_FULL_NOTE, addPlayer, changeDevice, freshDevice, choosePlayer, currentPlayer, loadDevice, playerStore, removePlayer, renamePlayer, saveDevice, setGame, updatePlayer, type Device } from '../../src/save/players.ts'
import { encodeGame, type SavedGame } from '../../src/save/game.ts'
import { GAME_RULES_VERSION } from '../../src/save/rules.ts'
import { createLevelWorld } from '../../src/sim/level.ts'
import { levelByNumber } from '../../src/levels/index.ts'
import { createFog } from '../../src/game/fog.ts'

/** A localStorage stand-in; `limit` makes writes longer than it fail, as a full store does. */
function fakeStore(limit = Infinity): Store & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      if (v.length > limit) throw new DOMException('full', 'QuotaExceededError')
      data.set(k, v)
    },
  }
}

const v1 = (levels: Progress['levels'], graphics: 'simple' | 'detailed' = 'detailed'): string =>
  JSON.stringify({ ...emptyProgress(), levels, settings: { ...emptyProgress().settings, graphics } })

const ok = (d: Device | { error: string }): Device => {
  if ('error' in d) throw new Error(d.error)
  return d
}

/** A device with the named players, the last one current, saved to `store`. */
function withPlayers(store: Store, ...names: string[]): Device {
  let device = loadDevice(store, 0)
  for (const name of names) device = ok(addPlayer(device, name, 1))
  return saveDevice(store, device)
}

const adapter = (store: Store, holder: { device: Device }): Store =>
  playerStore(store, () => holder.device, (d) => (holder.device = d), () => 5)

describe('players on a device', () => {
  it('migrates 1.x progress into Player 1 with a code, and keeps a backup', () => {
    const store = fakeStore()
    const text = v1({ 3: { medium: 2 } })
    store.setItem(SAVE_KEY, text)
    const device = loadDevice(store, 0)
    expect(device.save.players).toHaveLength(1)
    const p = device.save.players[0]!
    expect(p.name).toBe('Player 1')
    expect(p.progress.levels[3]).toEqual({ medium: 2 })
    expect(p.code).toMatch(/^([a-z]{3,6}-){4}\d{4}$/)
    expect(device.save.current).toBe(p.id)
    expect(store.getItem(BACKUP_V1_KEY)).toBe(text)
    expect(store.getItem(SAVE_KEY)).toBe(text)
    expect(store.getItem(DEVICE_KEY)).not.toBeNull()
    // Loading again reads the device save; it doesn't migrate twice.
    expect(loadDevice(store, 0).save.players.map((x) => x.id)).toEqual([p.id])
  })

  it('a fresh device has no players', () => {
    const device = loadDevice(fakeStore(), 0)
    expect(device.save.players).toEqual([])
    expect(device.save.current).toBeNull()
    expect(device.canSave).toBe(true)
  })

  it('names must be present and differ ignoring case', () => {
    const device = ok(addPlayer(loadDevice(fakeStore(), 0), 'Asha', 1))
    expect(addPlayer(device, '   ', 1)).toEqual({ error: 'Pick a name' })
    expect(addPlayer(device, 'asha', 1)).toEqual({ error: 'That name is taken on this device' })
    const long = ok(addPlayer(device, 'A'.repeat(25), 1))
    expect(currentPlayer(long)!.name).toBe('A'.repeat(20))
    const asha = device.save.players[0]!.id
    expect(renamePlayer(long, asha, 'a'.repeat(20), 2)).toEqual({ error: 'That name is taken on this device' })
    expect(currentPlayer(choosePlayer(ok(renamePlayer(long, asha, 'Asha K', 2)), asha))!.name).toBe('Asha K')
  })

  it('removing the current player leaves no one chosen', () => {
    const store = fakeStore()
    const device = withPlayers(store, 'Asha', 'Ravi')
    const gone = removePlayer(device, device.save.current!)
    expect(gone.save.players.map((p) => p.name)).toEqual(['Asha'])
    expect(gone.save.current).toBeNull()
  })

  it('playerStore lets loadProgress and saveMerged work on the current player', () => {
    const store = fakeStore()
    const holder = { device: withPlayers(store, 'Asha', 'Ravi') }
    const loaded = loadProgress(adapter(store, holder))
    expect(loaded.canSave).toBe(true)
    expect(loaded.progress.levels).toEqual({})
    const written = saveMerged(adapter(store, holder), { ...loaded.progress, levels: { 2: { hard: 3 } } })
    expect(written?.levels[2]).toEqual({ hard: 3 })
    const [asha, ravi] = holder.device.save.players
    expect(ravi!.progress.levels[2]).toEqual({ hard: 3 })
    expect(ravi!.dirty).toBe(true)
    expect(asha!.progress.levels).toEqual({})
    // What was written is on the store, not only in memory.
    expect(loadDevice(store, 0).save.players[1]!.progress.levels[2]).toEqual({ hard: 3 })
  })

  it('loading progress writes it back without marking the player as changed', () => {
    const store = fakeStore()
    const holder = { device: withPlayers(store, 'Asha') }
    const id = holder.device.save.current!
    holder.device = saveDevice(store, updatePlayer(holder.device, id, (p) => ({ ...p, dirty: false, sentAt: 3, savedAt: 2 })))
    expect(loadProgress(adapter(store, holder)).canSave).toBe(true)
    expect(currentPlayer(holder.device)).toMatchObject({ dirty: false, savedAt: 2 })
  })

  it('graphics and sound stay with the device', () => {
    const store = fakeStore()
    const holder = { device: withPlayers(store, 'Asha', 'Ravi') }
    const [asha, ravi] = holder.device.save.players.map((p) => p.id)
    holder.device = choosePlayer(holder.device, asha!)
    const p = loadProgress(adapter(store, holder)).progress
    saveMerged(adapter(store, holder), { ...p, settings: { ...p.settings, graphics: 'simple', sound: 'off' } })
    holder.device = choosePlayer(holder.device, ravi!)
    const shown = loadProgress(adapter(store, holder)).progress.settings
    expect(shown.graphics).toBe('simple')
    expect(shown.sound).toBe('off')
    expect(holder.device.save.device).toEqual({ graphics: 'simple', sound: 'off' })
  })

  it('a write merges with what another tab saved', () => {
    const store = fakeStore()
    withPlayers(store, 'Asha')
    const tab1 = { device: loadDevice(store, 0) }
    const tab2 = { device: loadDevice(store, 0) }
    const base = loadProgress(adapter(store, tab1)).progress
    saveMerged(adapter(store, tab1), { ...base, levels: { 2: { medium: 3 } } })
    saveMerged(adapter(store, tab2), { ...base, levels: { 4: { medium: 1 } } })
    const levels = loadDevice(store, 0).save.players[0]!.progress.levels
    expect(levels[2]).toEqual({ medium: 3 })
    expect(levels[4]).toEqual({ medium: 1 })
  })

  it('a game saved in one tab keeps the level another tab won', () => {
    const store = fakeStore()
    withPlayers(store, 'Asha')
    const tab1 = { device: loadDevice(store, 0) }
    const tab2 = { device: loadDevice(store, 0) }
    saveMerged(adapter(store, tab1), { ...emptyProgress(), levels: { 2: { medium: 3 } } })
    const id = tab2.device.save.current!
    saveDevice(store, setGame(freshDevice(store, tab2.device), id, null, 9))
    expect(loadDevice(store, 0).save.players[0]!.progress.levels[2]).toEqual({ medium: 3 })
    // It stays this tab's choice of player even if another tab chose someone else.
    const other = ok(addPlayer(loadDevice(store, 0), 'Ravi', 1))
    saveDevice(store, other)
    expect(freshDevice(store, tab2.device).save.current).toBe(id)
  })

  it('a full store drops the game in progress before the progress', () => {
    const store = fakeStore(10_000)
    let device = withPlayers(store, 'Asha')
    const world = createLevelWorld(levelByNumber(6)!, 'medium')
    const fog = createFog(world)
    const game: SavedGame = { rules: GAME_RULES_VERSION, start: { kind: 'level', level: 6, difficulty: 'medium' }, world, explored: fog.explored, visible: fog.visible, clearSkies: false, camera: { x: 0, y: 0 }, savedAt: 9 }
    expect(encodeGame(game).length).toBeGreaterThan(10_000)
    device = saveDevice(store, setGame(device, device.save.current!, game, 9))
    expect(device.canSave).toBe(true)
    expect(device.note).toBe(GAME_FULL_NOTE)
    expect(currentPlayer(device)!.game).toBeNull()
    expect(loadDevice(store, 0).save.players[0]!.name).toBe('Asha')
  })
})

describe('new players', () => {
  it('a new or moved-over player starts unsent, so their code works elsewhere once the first upload lands', () => {
    expect(currentPlayer(ok(addPlayer(loadDevice(fakeStore(), 0), 'Asha', 1)))!.dirty).toBe(true)
    const store = fakeStore()
    store.setItem(SAVE_KEY, v1({ 1: { medium: 1 } }))
    expect(loadDevice(store, 0).save.players[0]!.dirty).toBe(true)
  })
})

describe('final review fixes: players', () => {
  it('changeDevice applies a change to what the store holds now', () => {
    const store = fakeStore()
    const stale = withPlayers(store, 'Asha')
    const other = { device: loadDevice(store, 0) }
    saveMerged(adapter(store, other), { ...emptyProgress(), levels: { 5: { hard: 3 } } })
    const next = changeDevice(store, stale, (d) => ok(addPlayer(d, 'Ravi', 2)))
    expect(next.save.players.map((p) => p.name)).toEqual(['Asha', 'Ravi'])
    expect(loadDevice(store, 0).save.players[0]!.progress.levels[5]).toEqual({ hard: 3 })
  })

  it('a full store drops only the current player\'s game first', () => {
    const world = createLevelWorld(levelByNumber(6)!, 'medium')
    const fog = createFog(world)
    const game: SavedGame = { rules: GAME_RULES_VERSION, start: { kind: 'level', level: 6, difficulty: 'medium' }, world, explored: fog.explored, visible: fog.visible, clearSkies: false, camera: { x: 0, y: 0 }, savedAt: 9 }
    const one = encodeGame(game).length
    const store = fakeStore(Math.floor(one * 1.6))
    let device = withPlayers(store, 'Asha', 'Ravi')
    const [asha, ravi] = device.save.players.map((p) => p.id)
    device = saveDevice(store, setGame(choosePlayer(device, asha!), asha!, game, 9))
    expect(currentPlayer(device)!.game).not.toBeNull()
    device = saveDevice(store, setGame(choosePlayer(device, ravi!), ravi!, game, 10))
    expect(device.note).toBe(GAME_FULL_NOTE)
    const stored = loadDevice(store, 0).save.players
    expect(stored.find((p) => p.id === asha)!.game).not.toBeNull()
    expect(stored.find((p) => p.id === ravi)!.game).toBeNull()
  })

  it('a player whose code has a word no longer on the list is kept', () => {
    const store = fakeStore()
    const device = withPlayers(store, 'Asha')
    const text = store.getItem(DEVICE_KEY)!.replace(device.save.players[0]!.code, 'zzzold-oak-elm-ash-1234')
    store.setItem(DEVICE_KEY, text)
    expect(loadDevice(store, 0).save.players.map((p) => p.code)).toEqual(['zzzold-oak-elm-ash-1234'])
  })

  it('a damaged player is dropped only after a backup, with a note', () => {
    const store = fakeStore()
    withPlayers(store, 'Asha', 'Ravi')
    const data = JSON.parse(store.getItem(DEVICE_KEY)!)
    data.players[1].savedAt = 'yesterday'
    const text = JSON.stringify(data)
    store.setItem(DEVICE_KEY, text)
    const device = loadDevice(store, 0)
    expect(device.save.players.map((p) => p.name)).toEqual(['Asha'])
    expect(store.getItem(DEVICE_BACKUP_KEY)).toBe(text)
    expect(device.note).toMatch(/couldn't be read/)
  })
})
