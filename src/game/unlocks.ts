/**
 * Unlocks: banner colours, building styles and the free-play map, opened by
 * star totals or by winning a level. The list is `src/data/unlocks.json`;
 * entries with neither `stars` nor `afterLevel` are open from the start.
 */
import data from '../data/unlocks.json' with { type: 'json' }
import { starTotal, type Graphics, type Progress, type Settings } from '../save/progress.ts'

/** Something a player can unlock. A banner has a colour, as a number like 0x3b82f6. */
export type Unlock = {
  readonly id: string
  readonly kind: 'banner' | 'buildingStyle' | 'freePlay'
  readonly name: string
  /** Opens at this many stars. */
  readonly stars?: number
  /** Opens once this level is won on any difficulty. */
  readonly afterLevel?: number
  readonly color?: number
}

/** Every unlock, in the order the rewards screen lists them. */
export const UNLOCKS: readonly Unlock[] = (data as { id: string; kind: Unlock['kind']; name: string; stars?: number; afterLevel?: number; color?: string }[])
  .map(({ color, ...rest }) => (color === undefined ? rest : { ...rest, color: parseInt(color.slice(1), 16) }))

/** The unlocks `progress` has opened, in list order. */
export function unlocked(progress: Progress): Unlock[] {
  const stars = starTotal(progress)
  return UNLOCKS.filter((u) => (u.stars === undefined || stars >= u.stars)
    && (u.afterLevel === undefined || Object.keys(progress.levels[u.afterLevel] ?? {}).length > 0))
}

/** How the human player's buildings are drawn: plain, with rounded corners, or with timber beams. */
export type BuildingStyle = 'plain' | 'rounded' | 'timber'

/** How the human player's side looks: the banner colour and the building style. */
export type Look = { readonly banner: number; readonly buildingStyle: BuildingStyle; readonly graphics: Graphics; readonly sound: Settings['sound'] }

/**
 * The look `progress` chose. A choice that is unknown, or not unlocked (a
 * save edited by hand, or stars lost to an import), falls back to the blue
 * banner and plain walls.
 */
export function lookOf(progress: Progress): Look {
  const { settings } = progress
  const open = unlocked(progress)
  const banner = open.find((u) => u.kind === 'banner' && u.id === settings.banner)?.color ?? 0x3b82f6
  const style = open.find((u) => u.kind === 'buildingStyle' && u.id === settings.buildingStyle)?.id
  return { banner, buildingStyle: (style ?? 'plain') as BuildingStyle, graphics: settings.graphics, sound: settings.sound }
}

/** Unlocks open in `after` but not in `before`. */
export function newUnlocks(before: Progress, after: Progress): Unlock[] {
  const had = new Set(unlocked(before).map((u) => u.id))
  return unlocked(after).filter((u) => !had.has(u.id))
}
