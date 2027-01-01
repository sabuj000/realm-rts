/**
 * Talking to the save service. A player's save is sent under the SHA-256 of
 * their code, never the code itself; Graphics and Sound stay on the device;
 * the game in progress travels gzipped. Every request gives up after a few
 * seconds, so the game never waits on the network: callers get 'offline' or
 * false and try again at the next chance.
 */
import service from '../data/service.json' with { type: 'json' }
import { codeHash } from './code.ts'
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
}

/** The service's address: `VITE_SAVE_SERVICE_URL` when set (local testing), else the deployed one. */
export function serviceUrl(): string {
  const fromEnv = (import.meta.env as Record<string, string | undefined> | undefined)?.VITE_SAVE_SERVICE_URL
  return fromEnv ?? service.url
}

/** A client for the service at `baseUrl`; each request gives up after `timeoutMs`. */
export function createCloud(baseUrl: string, fetchFn: typeof fetch = fetch, timeoutMs = 8000): Cloud {
  /** The response, or null when the service couldn't be reached in time. */
  const send = async (code: string, init: RequestInit): Promise<Response | null> => {
    const url = `${baseUrl}/api/saves/${await codeHash(code)}`
    const abort = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    // A fetch that ignores the abort must not hold the caller either, so race a timer too.
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        abort.abort()
        resolve(null)
      }, timeoutMs)
    })
    try {
      return await Promise.race([fetchFn(url, { ...init, signal: abort.signal }), late])
    } catch {
      return null
    } finally {
      clearTimeout(timer)
    }
  }
  return {
    async get(code) {
      const response = await send(code, { method: 'GET' })
      if (!response) return 'offline'
      if (response.status === 404) return 'missing'
      if (!response.ok) return 'offline'
      try {
        const save = (await response.json()) as CloudSave
        return save && save.format === 1 ? save : 'offline'
      } catch {
        return 'offline'
      }
    },
    async put(code, save, keepalive = false) {
      const response = await send(code, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(save), keepalive })
      return response?.ok ?? false
    },
    async remove(code) {
      const response = await send(code, { method: 'DELETE' })
      return response !== null && (response.ok || response.status === 404)
    },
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
  const { levels, achievements, settings } = player.progress
  return {
    format: 1,
    name: player.name,
    progress: { levels, achievements, banner: settings.banner, buildingStyle: settings.buildingStyle },
    game: player.game === null ? null : await gzip(player.game),
    savedAt: player.savedAt,
    gameSavedAt: player.game === null ? null : savedAtOf(player.game),
  }
}

/** The player in an online `save` for `code`, as just received at `now`. Damaged progress counts as none. */
export async function fromCloud(save: CloudSave, code: string, now: number): Promise<Player> {
  const parsed = parseProgress(JSON.stringify({ version: 1, levels: save.progress.levels, achievements: save.progress.achievements, settings: { banner: save.progress.banner, buildingStyle: save.progress.buildingStyle } }))
  const progress = 'error' in parsed ? parseProgress('{"version":1,"levels":{},"achievements":[]}') as Progress : parsed
  let game: string | null = null
  try {
    game = save.game === null ? null : await gunzip(save.game)
  } catch {
    // A damaged game is dropped; the progress still comes.
  }
  return { id: crypto.randomUUID(), name: save.name, code, progress, game, savedAt: save.savedAt, dirty: false, sentAt: now }
}
