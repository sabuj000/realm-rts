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
import { newCode, storedCodeHash } from './code.ts'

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

/** The largest upload sent with `keepalive` as the page closes; browsers refuse bigger ones. */
export const KEEPALIVE_MAX = 60_000

/** What an online copy and a player have in common when neither has anything the other lacks. */
const sharedPart = (p: Player): string => {
  const { levels, achievements, settings } = p.progress
  return JSON.stringify([p.name, levels, [...achievements].sort(), settings.banner, settings.buildingStyle, p.game])
}

/** Sync for the players of the device `device()`; `update` is given each changed device to keep and write. */
export function createSync(cloud: Cloud, device: () => Device, update: (d: Device) => void, now: () => number) {
  const lastPush = new Map<string, number>()
  /** Each player's save built ahead of time, ready to send as the page closes. */
  const prepared = new Map<string, { code: string; hash: string; body: string; savedAt: number; sent: boolean }>()
  const find = (id: string): Player | undefined => device().save.players.find((p) => p.id === id)

  /**
   * Brings player `id`'s online copy in and merges it with this device's.
   * When this device has something the online copy lacks, the player is
   * marked unsent, so the online copy is repaired at the next upload.
   */
  const pull = async (id: string): Promise<void> => {
    const me = find(id)
    if (!me) return
    const online = await cloud.get(me.code)
    if (typeof online === 'string') return
    const remote = await fromCloud(online, me.code, now())
    update(updatePlayer(device(), id, (p) => {
      const merged = mergePlayers(p, remote)
      return { ...merged, dirty: p.dirty || sharedPart(merged) !== sharedPart(remote) }
    }))
  }

  /** Sends player `id`'s save if it has changes. */
  const upload = async (id: string, keepalive: boolean): Promise<void> => {
    const me = find(id)
    if (!me || !me.dirty) return
    lastPush.set(id, now())
    const sending = me.savedAt
    if (!(await cloud.put(me.code, await toCloud(me), keepalive))) return
    const at = now()
    // A change made while the save was on its way is still unsent.
    update(updatePlayer(device(), id, (p) => ({ ...p, dirty: p.savedAt !== sending, sentAt: at })))
  }

  return {
    pull,
    /**
     * Sends player `id`'s save if it has changes, unless a 'play' push came
     * too soon after the last. At a level's end or a progress change it first
     * merges the online copy in, so an upload never drops what another device sent.
     */
    async push(id: string, reason: PushReason): Promise<void> {
      if (!find(id)?.dirty) return
      const last = lastPush.get(id)
      if (reason === 'play' && last !== undefined && now() - last < PLAY_PUSH_MS) return
      if (reason === 'end' || reason === 'progress') await pull(id)
      await upload(id, reason === 'leave')
    },
    /** When a player starts playing: brings the online copy in, then sends what this device has that it lacks. */
    async open(id: string): Promise<void> {
      await pull(id)
      await upload(id, false)
    },
    /** Builds player `id`'s save now, so `leave` can send it without waiting. */
    async prepare(id: string): Promise<void> {
      const me = find(id)
      if (!me) return
      const body = JSON.stringify(await toCloud(me))
      prepared.set(id, { code: me.code, hash: await storedCodeHash(me.code), body, savedAt: me.savedAt, sent: false })
    },
    /**
     * Sends player `id`'s prepared save before returning, for a page that is
     * closing: at most one autosave old. Small saves go with `keepalive`, so
     * they arrive even after the page is gone.
     */
    leave(id: string): void {
      const ready = prepared.get(id)
      const me = find(id)
      if (!ready || ready.sent || !me?.dirty || me.code !== ready.code || !cloud.putPrepared) return
      ready.sent = true
      void cloud.putPrepared(ready.hash, ready.body, ready.body.length <= KEEPALIVE_MAX).then((ok) => {
        if (ok) update(updatePlayer(device(), id, (p) => ({ ...p, dirty: p.savedAt !== ready.savedAt, sentAt: now() })))
      })
    },
    /** 'saved' when the service has this player's latest save. */
    status(id: string): SyncStatus {
      const me = find(id)
      return me && !me.dirty && me.sentAt !== null ? 'saved' : 'local'
    },
  }
}

/**
 * Erases player `id`'s online save, then gives them `code` in its place. The
 * old code stops working, except that a device still holding this player
 * under it would upload it again. The new code isn't sent until their
 * progress changes again. `device()` is read after the service answers, so
 * nothing another tab saved meanwhile is lost. 'offline' when the service
 * couldn't be reached; the old code is kept then.
 */
export async function deleteOnline(cloud: Cloud, device: () => Device, id: string, code: string = newCode()): Promise<Device | 'offline'> {
  const me = device().save.players.find((p) => p.id === id)
  if (!me || !(await cloud.remove(me.code))) return 'offline'
  return updatePlayer(device(), id, (p) => ({ ...p, code, dirty: false, sentAt: null }))
}
