/**
 * Names of the frames in the sprite sheets that `npm run art` renders.
 *
 * The art script and the game both build names here, so a frame the game asks
 * for is always one the script made; `requiredFrames` lists every frame a
 * sheet must hold, and a test checks the committed sheets against it.
 */
import unitData from '../data/units.json' with { type: 'json' }
import buildingData from '../data/buildings.json' with { type: 'json' }
import raidData from '../data/raids.json' with { type: 'json' }
import type { BuildingKind } from '../sim/buildings.ts'
import type { BuildingStyle } from '../game/unlocks.ts'

/** The three sprite sheets. */
export type SheetName = 'nature' | 'buildings' | 'units'

/** Facing directions: 0 south, then clockwise as seen from above: south-west, west, north-west, north, north-east, east, south-east. */
export const DIRECTIONS = 8

/** Frames per pose; idle is a single frame. */
export const POSE_FRAMES: Readonly<Record<string, number>> = { idle: 1, walk: 4, attack: 4, die: 4, carry: 4, 'work-wood': 4, 'work-mine': 4, 'work-berries': 4, 'work-farm': 4, 'work-build': 4 }

/** The worker's extra poses: walking with a load and working each kind of resource or building. */
export const WORKER_POSES = ['carry', 'work-wood', 'work-mine', 'work-berries', 'work-farm', 'work-build'] as const

/** Wall styles, in the order the rewards screen unlocks them. */
export const STYLES: readonly BuildingStyle[] = ['plain', 'rounded', 'timber']

/** Every unit kind, from the unit data. */
export const UNIT_KINDS = Object.keys(unitData) as readonly string[]

/** Unit kinds that raids send, which also get a bandit look. */
export const BANDIT_KINDS = Object.keys(raidData.mix) as readonly string[]

/** Every building kind, from the building data. */
export const BUILDING_KINDS = Object.keys(buildingData.buildings) as readonly BuildingKind[]

/** Variants per tree species, deposit size steps and grass variants. */
export const TREE_VARIANTS = 3
export const DEPOSIT_STEPS = 3
export const GRASS_VARIANTS = 4

/** The frame `i` of `kind` in `pose`, facing `dir`. */
export const unitFrame = (kind: string, pose: string, dir: number, i: number): string => `${kind}/${pose}/${dir}/${i}`

/** A building frame: `stage` is built, built-half, built-low, construct or rubble. */
export const buildingFrame = (kind: BuildingKind, style: BuildingStyle, stage: string): string => `${kind}/${style}/${stage}`

/** The team-colour layer that goes with frame `name`. */
export const teamFrame = (name: string): string => `${name}#team`

/** The poses `kind` has: every kind walks, idles and dies; all but the caravan attack; the worker also carries and works. */
export function posesOf(kind: string): string[] {
  const base = kind === 'caravan' ? ['idle', 'walk', 'die'] : ['idle', 'walk', 'attack', 'die']
  return kind === 'worker' ? [...base, ...WORKER_POSES] : base
}

/** The unit kinds the units sheet draws: every unit, and the bandit look of the kinds raids send. */
export function drawnUnitKinds(): string[] {
  return [...UNIT_KINDS, ...BANDIT_KINDS.map((k) => `${k}-bandit`)]
}

/** The base kind of a drawn kind: `spearman-bandit` is a spearman. */
export const baseKind = (drawn: string): string => drawn.replace(/-bandit$/, '')

/** The wall styles `kind` comes in: the raider camp is never the player's, so it has only the plain look. */
export const stylesOf = (kind: BuildingKind): readonly BuildingStyle[] => (kind === 'raiderCamp' ? ['plain'] : STYLES)

/** The stages `kind` has; a farm thins out as its food is used. */
export const stagesOf = (kind: BuildingKind): string[] => (kind === 'farm' ? ['built', 'built-half', 'built-low', 'construct', 'rubble'] : ['built', 'construct', 'rubble'])

/** True if the frame has a team-colour twin: units and standing buildings do; rubble and nature don't. */
export const hasTeam = (sheet: SheetName, name: string): boolean => sheet === 'units' || (sheet === 'buildings' && !name.endsWith('/rubble'))

/** The nature frames: trees, a stump, bushes, deposits and ground tiles. */
function natureFrames(): string[] {
  const n = (count: number, f: (i: number) => string): string[] => Array.from({ length: count }, (_, i) => f(i))
  return [
    ...n(TREE_VARIANTS, (i) => `tree/oak/${i}`),
    ...n(TREE_VARIANTS, (i) => `tree/pine/${i}`),
    'stump',
    'berries/full', 'berries/half', 'berries/bare',
    ...n(DEPOSIT_STEPS, (i) => `stone/${i}`),
    ...n(DEPOSIT_STEPS, (i) => `gold/${i}`),
    ...n(GRASS_VARIANTS, (i) => `grass/${i}`),
    'forest-floor',
    ...n(16, (i) => `water/${i}`),
  ]
}

/** The base frames (without team twins) of `sheet`. */
export function baseFrames(sheet: SheetName): string[] {
  if (sheet === 'nature') return natureFrames()
  if (sheet === 'buildings') return BUILDING_KINDS.flatMap((kind) => stylesOf(kind).flatMap((style) => stagesOf(kind).map((stage) => buildingFrame(kind, style, stage))))
  return drawnUnitKinds().flatMap((kind) =>
    posesOf(baseKind(kind)).flatMap((pose) => Array.from({ length: DIRECTIONS }, (_, dir) => Array.from({ length: POSE_FRAMES[pose] ?? 1 }, (_, i) => unitFrame(kind, pose, dir, i))).flat()))
}

/** Every frame `sheet` must hold: its base frames and, where they have one, their team twins. */
export function requiredFrames(sheet: SheetName): string[] {
  const base = baseFrames(sheet)
  return [...base, ...base.filter((n) => hasTeam(sheet, n)).map(teamFrame)]
}
