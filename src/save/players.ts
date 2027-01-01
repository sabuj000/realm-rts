/**
 * Players on this device: each has a name, a private save code, their
 * progress and at most one game in progress. All of it is kept in one
 * version 2 save under `DEVICE_KEY`; Graphics and Sound belong to the device,
 * not the player, so a phone set to Simple graphics doesn't change a laptop.
 *
 * `playerStore` shows the chosen player's progress to the rest of the game as
 * if it were the 1.x save, so the code that loads, records and merges
 * progress works unchanged. A 1.x save becomes "Player 1" the first time
 * this version runs.
 *
 * Edits (`addPlayer`, `setGame` and so on) are pure; `saveDevice` writes.
 */
import { newCode } from './code.ts'
import { encodeGame, type SavedGame } from './game.ts'
import { BACKUP_V1_KEY, SAVE_KEY, emptyProgress, mergeProgress, parseProgress, type Graphics, type Progress, type Store } from './progress.ts'

/** Where the players on this device are kept. */
export const DEVICE_KEY = 'realm-rts.device'
/** Where an unreadable device save is copied before it is replaced. */
export const DEVICE_BACKUP_KEY = 'realm-rts.device.backup'
const DEVICE_VERSION = 2
/** The longest name a player may have. */
export const NAME_MAX = 20

/** One player on this device. */
export type Player = {
  readonly id: string
  readonly name: string
  /** The private code that brings this player to another device. */
  readonly code: string
  /** Stars, achievements and chosen looks; the Graphics and Sound in it are ignored (see `DeviceSave.device`). */
  readonly progress: Progress
  /** The game in progress, as `encodeGame` text, or null. */
  readonly game: string | null
  /** When anything of this player's last changed, in ms since 1970. */
  readonly savedAt: number
  /** True when there are changes the save service hasn't had yet. */
  readonly dirty: boolean
  /** When the save service last accepted this player's save, or null. */
  readonly sentAt: number | null
}

/** Everything kept on this device. */
export type DeviceSave = {
  readonly version: 2
  /** The id of the player playing now, or null before one is chosen. */
  readonly current: string | null
  readonly players: readonly Player[]
  /** Settings of this device, whoever plays. */
  readonly device: { readonly graphics: Graphics; readonly sound: 'on' | 'off' }
}

/** The device save as loaded or last written, whether it can be written, and a note to show the player once. */
export type Device = { readonly save: DeviceSave; readonly canSave: boolean; readonly note: string | null }

/** Shown when a game in progress didn't fit in the browser's storage. */
export const GAME_FULL_NOTE = 'Your game in progress couldn\'t be saved on this device (storage is full).'
const BLOCKED_NOTE = 'Progress can\'t be saved in this browser, so every level is open.'
const NEWER_NOTE = 'These players were saved by a newer version of the game, so they won\'t be changed.'
const UNREADABLE_NOTE = 'The players saved on this device couldn\'t be read. A copy was kept.'

const emptySave = (): DeviceSave => ({ version: DEVICE_VERSION, current: null, players: [], device: { graphics: 'detailed', sound: 'on' } })
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** A player read from stored data, or null when it is damaged. */
function readPlayer(v: unknown): Player | null {
  // A stored code is kept as it is, even if a word has since left the word list: it still names the player's online save.
  if (!isRecord(v) || typeof v.id !== 'string' || typeof v.name !== 'string' || typeof v.code !== 'string' || v.code.trim() === '') return null
  const progress = parseProgress(JSON.stringify(v.progress))
  if ('error' in progress || (v.game !== null && typeof v.game !== 'string') || typeof v.savedAt !== 'number') return null
  return {
    id: v.id, name: v.name.slice(0, NAME_MAX), code: v.code, progress, game: v.game as string | null, savedAt: v.savedAt,
    dirty: v.dirty === true, sentAt: typeof v.sentAt === 'number' ? v.sentAt : null,
  }
}

/** The device save in `text`; 'newer' for a later version's, null when damaged. `dropped` counts players that couldn't be read. */
function readSave(text: string): (DeviceSave & { dropped?: number }) | 'newer' | null {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return null
  }
  if (!isRecord(data) || typeof data.version !== 'number') return null
  if (data.version > DEVICE_VERSION) return 'newer'
  if (data.version !== DEVICE_VERSION || !Array.isArray(data.players)) return null
  const players = data.players.map(readPlayer).filter((p): p is Player => p !== null)
  const dropped = data.players.length - players.length
  const settings = isRecord(data.device) ? data.device : {}
  const current = players.some((p) => p.id === data.current) ? (data.current as string) : null
  return { version: DEVICE_VERSION, current, players, device: { graphics: settings.graphics === 'simple' ? 'simple' : 'detailed', sound: settings.sound === 'off' ? 'off' : 'on' }, ...(dropped > 0 ? { dropped } : {}) }
}

/** A new player; their progress starts empty unless given. They start unsent, so the first upload makes their code work on other devices. */
function makePlayer(name: string, now: number, code: string, progress: Progress = emptyProgress()): Player {
  return { id: crypto.randomUUID(), name, code, progress, game: null, savedAt: now, dirty: true, sentAt: null }
}

/**
 * The players saved on this device. The first time, a 1.x save becomes
 * "Player 1" (its text copied to `BACKUP_V1_KEY`, the original left alone).
 * Storage that can't be read or written gives an unsaveable device with a
 * note; a later version's save is left untouched.
 */
export function loadDevice(store: Store | null, now: number): Device {
  let text: string | null
  let old: string | null
  try {
    if (!store) throw new Error('no storage')
    text = store.getItem(DEVICE_KEY)
    old = text === null ? store.getItem(SAVE_KEY) : null
  } catch {
    return { save: emptySave(), canSave: false, note: BLOCKED_NOTE }
  }
  let save = text === null ? null : readSave(text)
  if (save === 'newer') return { save: emptySave(), canSave: false, note: NEWER_NOTE }
  let note: string | null = null
  try {
    // A damaged save, or one with a damaged player, is copied before it is replaced.
    if (text !== null && (save === null || save.dropped)) {
      store.setItem(DEVICE_BACKUP_KEY, text)
      note = UNREADABLE_NOTE
    }
    if (save === null) {
      save = emptySave()
      const progress = old === null ? null : parseProgress(old)
      if (progress && !('error' in progress)) {
        store.setItem(BACKUP_V1_KEY, old!)
        const player = makePlayer('Player 1', now, newCode(), progress)
        save = { ...save, current: player.id, players: [player], device: { graphics: progress.settings.graphics, sound: progress.settings.sound } }
      }
    }
    if (save.dropped) delete save.dropped
    // Writing it back now finds out at once whether this browser can save.
    store.setItem(DEVICE_KEY, JSON.stringify(save))
  } catch {
    return { save: save ?? emptySave(), canSave: false, note: BLOCKED_NOTE }
  }
  return { save, canSave: true, note }
}

/**
 * Writes `device` to `store` and returns it as written. When the save is too
 * big for the store, it is written again without the current player's game
 * in progress, then without anyone's, and the player is told; when even that fails, the device is marked unsaveable.
 */
export function saveDevice(store: Store | null, device: Device): Device {
  if (!store || !device.canSave) return device
  try {
    store.setItem(DEVICE_KEY, JSON.stringify(device.save))
    return device
  } catch {
    // Probably full: games in progress are big and progress is small, so keep the progress.
  }
  // First drop only the game of the player playing now (the one that just grew), then everyone's.
  const current = device.save.current
  const withoutMine: DeviceSave = { ...device.save, players: device.save.players.map((p) => (p.id === current ? { ...p, game: null } : p)) }
  const lighter: DeviceSave = { ...device.save, players: device.save.players.map((p) => ({ ...p, game: null })) }
  for (const save of [withoutMine, lighter]) {
    try {
      store.setItem(DEVICE_KEY, JSON.stringify(save))
      return { save, canSave: true, note: GAME_FULL_NOTE }
    } catch {
      // Still too big: try the lighter one.
    }
  }
  return { ...device, canSave: false, note: BLOCKED_NOTE }
}

/** The player playing now, or null. */
export function currentPlayer(device: Device): Player | null {
  return device.save.players.find((p) => p.id === device.save.current) ?? null
}

/** `device` with player `id` changed by `change`. */
export function updatePlayer(device: Device, id: string, change: (p: Player) => Player): Device {
  return { ...device, save: { ...device.save, players: device.save.players.map((p) => (p.id === id ? change(p) : p)) } }
}

/** `name` tidied (spaces trimmed and joined, at most `NAME_MAX` characters), or why it can't be used beside the other players. */
function checkName(device: Device, name: string, exceptId: string | null): string | { error: string } {
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, NAME_MAX)
  if (clean === '') return { error: 'Pick a name' }
  if (device.save.players.some((p) => p.id !== exceptId && p.name.toLowerCase() === clean.toLowerCase())) return { error: 'That name is taken on this device' }
  return clean
}

/** `device` with a new player named `name`, chosen to play; or why the name can't be used. */
export function addPlayer(device: Device, name: string, now: number, code: string = newCode()): Device | { error: string } {
  const clean = checkName(device, name, null)
  if (typeof clean !== 'string') return clean
  return addExisting(device, makePlayer(clean, now, code))
}

/** `device` with `player` added (a player brought by their code), chosen to play. */
export function addExisting(device: Device, player: Player): Device {
  return { ...device, save: { ...device.save, current: player.id, players: [...device.save.players.filter((p) => p.id !== player.id), player] } }
}

/** `device` with player `id` renamed; or why the name can't be used. */
export function renamePlayer(device: Device, id: string, name: string, now: number): Device | { error: string } {
  const clean = checkName(device, name, id)
  if (typeof clean !== 'string') return clean
  return updatePlayer(device, id, (p) => ({ ...p, name: clean, savedAt: now, dirty: true }))
}

/** `device` without player `id`; if they were playing, no one is chosen. Their online save is untouched. */
export function removePlayer(device: Device, id: string): Device {
  const save = device.save
  return { ...device, save: { ...save, current: save.current === id ? null : save.current, players: save.players.filter((p) => p.id !== id) } }
}

/** `device` with player `id` chosen to play. */
export function choosePlayer(device: Device, id: string): Device {
  return device.save.players.some((p) => p.id === id) ? { ...device, save: { ...device.save, current: id } } : device
}

/** `device` with player `id`'s game in progress set to `game`, or cleared when null. */
export function setGame(device: Device, id: string, game: SavedGame | null, now: number): Device {
  return updatePlayer(device, id, (p) => ({ ...p, game: game ? encodeGame(game) : null, savedAt: now, dirty: true }))
}

/**
 * The device as `store` holds it now (another tab may have written since
 * `mine` was read), with `mine`'s choice of player; `mine` itself when the
 * store can't be read. Start every change from this, so it keeps what
 * other tabs saved.
 */
export function freshDevice(store: Store | null, mine: Device): Device {
  try {
    const text = store?.getItem(DEVICE_KEY)
    const saved = text ? readSave(text) : null
    return saved && saved !== 'newer' ? { ...mine, save: { ...saved, current: mine.save.current } } : mine
  } catch {
    return mine
  }
}

/**
 * Applies `change` to the device as `store` holds it now (with `mine`'s
 * choice of player) and writes the result. Every change goes through this,
 * so no tab writes back a stale copy over another tab's win.
 */
export function changeDevice(store: Store | null, mine: Device, change: (d: Device) => Device): Device {
  return saveDevice(store, change(freshDevice(store, mine)))
}

/**
 * The chosen player's progress as a 1.x-style store, for the code that loads,
 * records and merges progress. Reading `SAVE_KEY` gives the player's progress
 * with this device's Graphics and Sound. Writing it merges with what the
 * store holds now (so another tab's win isn't lost), keeps Graphics and Sound
 * on the device, marks the player as changed if anything but those changed, writes, and passes the new
 * device to `update`. A write that can't be kept throws, as a full
 * localStorage would. Other keys go straight to `store`.
 */
export function playerStore(store: Store | null, device: () => Device, update: (d: Device) => void, now: () => number): Store {
  const fresh = (): Device => freshDevice(store, device())
  const withDevice = (progress: Progress, d: Device): Progress => ({ ...progress, settings: { ...progress.settings, ...d.save.device } })
  return {
    getItem(key) {
      if (key !== SAVE_KEY) return store?.getItem(key) ?? null
      const d = fresh()
      const player = currentPlayer(d)
      return player ? JSON.stringify(withDevice(player.progress, d)) : null
    },
    setItem(key, value) {
      if (key !== SAVE_KEY) {
        store?.setItem(key, value)
        return
      }
      const mine = device()
      const progress = parseProgress(value)
      const me = currentPlayer(mine)
      if ('error' in progress || !me || !mine.canSave) throw new Error('progress can\'t be saved')
      let base = fresh()
      // Removed in another tab meanwhile: keep playing as this tab's copy.
      if (!currentPlayer(base)) base = addExisting(base, me)
      // Only a real change marks the player for upload: loading progress writes it back just to test the store.
      const without = (p: Progress): string => JSON.stringify({ ...p, settings: { ...p.settings, graphics: null, sound: null } })
      const merged = updatePlayer(base, me.id, (p) => {
        const next = mergeProgress(p.progress, progress)
        return without(next) === without(p.progress) ? p : { ...p, progress: next, savedAt: now(), dirty: true }
      })
      const next = saveDevice(store, { ...merged, save: { ...merged.save, device: { graphics: progress.settings.graphics, sound: progress.settings.sound } } })
      if (!next.canSave) throw new Error('progress can\'t be saved')
      update(next)
    },
    removeItem(key) {
      if (key !== SAVE_KEY) store?.removeItem?.(key)
    },
  }
}
