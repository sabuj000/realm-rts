/**
 * Talking to the save service. A player's save is sent under the SHA-256 of
 * their code, never the code itself; Graphics and Sound stay on the device;
 * the game in progress travels gzipped. Every request gives up after a few
 * seconds, so the game never waits on the network: callers get 'offline' or
 * false and try again at the next chance.
 */
import service from '../data/service.json' with { type: 'json' }
import { storedCodeHash } from './code.ts'
import { fromBase64, savedAtOf, toBase64 } from './game.ts'
import { parseProgress, type Progress } from './progress.ts'
import type { Player } from './players.ts'

/** A player's save as the service keeps it. */
export type CloudSave = {
  readonly format: 1
  readonly name: string
  readonly progress: {
    readonly levels: Progress['levels']
    readonly achievements: readonly string[]
    readonly banner: string
    readonly buildingStyle: string
    /** True once the player has seen the opening story; left out until then. Older saves and the service don't need it. */
    readonly storySeen?: true
  }
  /** The game in progress, gzipped and base64-encoded, or null. */
  readonly game: string | null
  /** When anything of the player's last changed, in ms since 1970. */
  readonly savedAt: number
  /** When the game in progress was saved, or null with no game. */
  readonly gameSavedAt: number | null
}

/** The save service, addressed by a player's code. */
export type Cloud = {
  /** The save for `code`; 'missing' when there is none, 'offline' when the service can't be reached. */
  get(code: string): Promise<CloudSave | 'missing' | 'offline'>
  /** Stores `save` under `code`; false when it didn't arrive. `keepalive` lets it finish while the page closes. */
  put(code: string, save: CloudSave, keepalive?: boolean): Promise<boolean>
  /** Erases the save for `code`; true once it is gone (or was never there). */
  remove(code: string): Promise<boolean>
  /**
   * Sends an already-built save `body` to the save with hash `hash`. The
   * request starts before this returns, so it can be called as the page closes.
   */
  putPrepared?(hash: string, body: string, keepalive: boolean): Promise<boolean>
}

/** The service's address: `VITE_SAVE_SERVICE_URL` when set (local testing), else the deployed one. */
export function serviceUrl(): string {
  const fromEnv = (import.meta.env as Record<string, string | undefined> | undefined)?.VITE_SAVE_SERVICE_URL
  return fromEnv ?? service.url
}

/** A client for the service at `baseUrl`; each request gives up after `timeoutMs`. */
export function createCloud(baseUrl: string, fetchFn: typeof fetch = fetch, timeoutMs = 8000): Cloud {
  /**
   * `read` of the response to `init` at the save with hash `hash`, or null
   * when the service couldn't be reached, or didn't answer in full, in time.
   * The request itself starts before the first await.
   */
  const request = <T>(hash: string, init: RequestInit, read: (r: Response) => Promise<T>): Promise<T | null> => {
    const abort = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    // A fetch (or a body) that ignores the abort must not hold the caller either, so race a timer too.
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        abort.abort()
        resolve(null)
      }, timeoutMs)
    })
    const answer = (async () => read(await fetchFn(`${baseUrl}/api/saves/${hash}`, { ...init, signal: abort.signal })))()
    return Promise.race([answer, late])
      .catch(() => null)
      .finally(() => clearTimeout(timer))
  }
  const put = (hash: string, body: string, keepalive: boolean): Promise<boolean> =>
    request(hash, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body, keepalive }, async (r) => r.ok).then((ok) => ok ?? false)
  return {
    async get(code) {
      const result = await request(await storedCodeHash(code), { method: 'GET' }, async (r): Promise<CloudSave | 'missing' | 'offline'> => {
        if (r.status === 404) return 'missing'
        if (!r.ok) return 'offline'
        const save = (await r.json()) as CloudSave
        return save && save.format === 1 ? save : 'offline'
      })
      return result ?? 'offline'
    },
    async put(code, save, keepalive = false) {
      return put(await storedCodeHash(code), JSON.stringify(save), keepalive)
    },
    async remove(code) {
      const ok = await request(await storedCodeHash(code), { method: 'DELETE' }, async (r) => r.ok || r.status === 404)
      return ok ?? false
    },
    putPrepared: put,
  }
}

/** `text` gzipped, as base64. */
async function gzip(text: string): Promise<string> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))
  return toBase64(new Uint8Array(await new Response(stream).arrayBuffer()))
}

/** The text in gzipped base64 `data`. */
async function gunzip(data: string): Promise<string> {
  const stream = new Blob([fromBase64(data) as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).text()
}

/** `player`'s save as the service keeps it: no id, code, Graphics or Sound. */
export async function toCloud(player: Player): Promise<CloudSave> {
  const { levels, achievements, settings, storySeen } = player.progress
  return {
    format: 1,
    name: player.name,
    progress: { levels, achievements, banner: settings.banner, buildingStyle: settings.buildingStyle, ...(storySeen ? { storySeen } : {}) },
    game: player.game === null ? null : await gzip(player.game),
    savedAt: player.savedAt,
    gameSavedAt: player.game === null ? null : savedAtOf(player.game),
  }
}

/** The player in an online `save` for `code`, as just received at `now`. Damaged progress counts as none. */
export async function fromCloud(save: CloudSave, code: string, now: number): Promise<Player> {
  const parsed = parseProgress(JSON.stringify({ version: 1, levels: save.progress.levels, achievements: save.progress.achievements, settings: { banner: save.progress.banner, buildingStyle: save.progress.buildingStyle }, storySeen: save.progress.storySeen }))
  const progress = 'error' in parsed ? parseProgress('{"version":1,"levels":{},"achievements":[]}') as Progress : parsed
  let game: string | null = null
  try {
    game = save.game === null ? null : await gunzip(save.game)
  } catch {
    // A damaged game is dropped; the progress still comes.
  }
  return { id: crypto.randomUUID(), name: save.name, code, progress, game, savedAt: save.savedAt, dirty: false, sentAt: now }
}
