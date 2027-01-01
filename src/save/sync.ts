/**
 * Keeping a player's device copy and online copy in step. Opening a player
 * pulls the online copy and merges it in; changes are pushed at once when a
 * level ends, the page is left, or progress changes, and at most every two
 * minutes during play. A push that fails leaves the player marked as
 * changed, so the next chance sends it.
 */
import { fromCloud, toCloud, type Cloud } from './cloud.ts'
import { savedAtOf } from './game.ts'
import { mergeProgress } from './progress.ts'
import { updatePlayer, type Device, type Player } from './players.ts'
import { newCode } from './code.ts'

/** Whether the service has a player's latest save ('saved') or only this device does ('local'). */
export type SyncStatus = 'saved' | 'local'
/** Why a push was asked for; 'play' pushes are spaced out. */
export type PushReason = 'end' | 'leave' | 'progress' | 'play'
/** The least time between two pushes during play. */
export const PLAY_PUSH_MS = 120_000

/**
 * `local` and `remote` in one: the best stars of both and every achievement;
 * the name, banner and building style of whichever changed last; the game in
 * progress saved last. It stays `local`'s player (id, code, upload state).
 */
export function mergePlayers(local: Player, remote: Player): Player {
  const newer = remote.savedAt > local.savedAt ? remote : local
  const merged = mergeProgress(local.progress, remote.progress)
  const gameTime = (p: Player): number => (p.game === null ? -Infinity : (savedAtOf(p.game) ?? -Infinity))
  return {
    ...local,
    name: newer.name,
    progress: { ...merged, settings: { ...local.progress.settings, banner: newer.progress.settings.banner, buildingStyle: newer.progress.settings.buildingStyle } },
    game: gameTime(remote) > gameTime(local) ? remote.game : local.game,
    savedAt: Math.max(local.savedAt, remote.savedAt),
  }
}

/** Sync for the players of the device `device()`; `update` is given each changed device to keep and write. */
export function createSync(cloud: Cloud, device: () => Device, update: (d: Device) => void, now: () => number) {
  const lastPush = new Map<string, number>()
  const find = (id: string): Player | undefined => device().save.players.find((p) => p.id === id)
  return {
    /** Brings player `id`'s online copy in and merges it with this device's. */
    async pull(id: string): Promise<void> {
      const me = find(id)
      if (!me) return
      const online = await cloud.get(me.code)
      if (typeof online === 'string') return
      const remote = await fromCloud(online, me.code, now())
      update(updatePlayer(device(), id, (p) => mergePlayers(p, remote)))
    },
    /** Sends player `id`'s save if it has changes, unless a 'play' push came too soon after the last. */
    async push(id: string, reason: PushReason): Promise<void> {
      const me = find(id)
      if (!me || !me.dirty) return
      const last = lastPush.get(id)
      if (reason === 'play' && last !== undefined && now() - last < PLAY_PUSH_MS) return
      lastPush.set(id, now())
      const sending = me.savedAt
      if (!(await cloud.put(me.code, await toCloud(me), reason === 'leave'))) return
      const at = now()
      // A change made while the save was on its way is still unsent.
      update(updatePlayer(device(), id, (p) => ({ ...p, dirty: p.savedAt !== sending, sentAt: at })))
    },
    /** 'saved' when the service has this player's latest save. */
    status(id: string): SyncStatus {
      const me = find(id)
      return me && !me.dirty && me.sentAt !== null ? 'saved' : 'local'
    },
  }
}

/**
 * Erases player `id`'s online save, then gives them `code` in its place
 * (their old code stops working everywhere). The new code isn't sent until
 * their progress changes again. 'offline' when the service couldn't be
 * reached; the old code is kept then.
 */
export async function deleteOnline(cloud: Cloud, device: Device, id: string, code: string = newCode()): Promise<Device | 'offline'> {
  const me = device.save.players.find((p) => p.id === id)
  if (!me || !(await cloud.remove(me.code))) return 'offline'
  return updatePlayer(device, id, (p) => ({ ...p, code, dirty: false, sentAt: null }))
}
