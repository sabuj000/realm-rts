/**
 * Draws a level's places on the map: flags to hold (a pole and a pennant in
 * the holder's colour, grey when nobody holds it, with a ring showing how
 * close units must stand) and the caravan's destination (a dashed yellow
 * outline). Both cameras see it. It redraws only when a flag changes hands.
 */
import Phaser from 'phaser'
import { flagHolder, type Goal } from '../sim/mission.ts'
import type { World } from '../sim/world.ts'
import { colorOf, PLAYER_COLORS } from './colors.ts'
import { TILE_PX } from './coords.ts'

const NEUTRAL_COLOR = 0x9ca3af
const TARGET_COLOR = 0xfacc15
const POLE_COLOR = 0x1f2937
/** Dash and gap lengths of the destination outline, in pixels. */
const DASH_PX = 8

/** The mission's marks on the map. */
export class MissionLayer {
  readonly graphics: Phaser.GameObjects.Graphics
  /** What was last drawn: the flags' holders, so an unchanged map isn't redrawn. */
  private drawnKey: string | null = null

  private readonly palette: readonly number[]

  /** Adds the layer's graphics to `scene`; `palette` colours a held flag by its holder. */
  constructor(scene: Phaser.Scene, palette: readonly number[] = PLAYER_COLORS) {
    this.palette = palette
    // Over the ground and buildings, under the units.
    this.graphics = scene.add.graphics().setDepth(2.5)
  }

  /** Draws `world`'s mission marks, if it has any and they changed. */
  draw(world: World): void {
    const goal = world.mission?.goal
    if (!goal || (goal.type !== 'hold' && goal.type !== 'escort')) return
    const holders = goal.type === 'hold' ? goal.flags.map((f) => flagHolder(world, f, goal.radius)) : []
    const key = holders.join(',')
    if (key === this.drawnKey) return
    this.drawnKey = key
    const g = this.graphics.clear()
    if (goal.type === 'escort') drawTarget(g, goal.to)
    else drawFlags(g, goal, holders, this.palette)
  }
}

/** A dashed outline around the destination rectangle. */
function drawTarget(g: Phaser.GameObjects.Graphics, [x, y, w, h]: readonly [number, number, number, number]): void {
  const left = x * TILE_PX
  const top = y * TILE_PX
  const right = (x + w) * TILE_PX
  const bottom = (y + h) * TILE_PX
  g.fillStyle(TARGET_COLOR, 0.12).fillRect(left, top, right - left, bottom - top)
  g.lineStyle(3, TARGET_COLOR, 0.9)
  const dashes = (x1: number, y1: number, x2: number, y2: number) => {
    const length = Math.abs(x2 - x1) + Math.abs(y2 - y1)
    for (let d = 0; d < length; d += DASH_PX * 2) {
      const t1 = d / length
      const t2 = Math.min(1, (d + DASH_PX) / length)
      g.lineBetween(x1 + (x2 - x1) * t1, y1 + (y2 - y1) * t1, x1 + (x2 - x1) * t2, y1 + (y2 - y1) * t2)
    }
  }
  dashes(left, top, right, top)
  dashes(right, top, right, bottom)
  dashes(right, bottom, left, bottom)
  dashes(left, bottom, left, top)
}

/** Each flag: its ring, a pole and a pennant in its holder's colour. */
function drawFlags(g: Phaser.GameObjects.Graphics, goal: Extract<Goal, { type: 'hold' }>, holders: readonly (number | null)[], palette: readonly number[]): void {
  goal.flags.forEach(([fx, fy], i) => {
    const holder = holders[i] ?? null
    const color = holder === null ? NEUTRAL_COLOR : colorOf(holder, palette)
    const cx = (fx + 0.5) * TILE_PX
    const cy = (fy + 0.5) * TILE_PX
    g.lineStyle(2, color, 0.5).strokeCircle(cx, cy, goal.radius * TILE_PX)
    const poleTop = cy - TILE_PX * 1.1
    g.lineStyle(2, POLE_COLOR, 1).lineBetween(cx, cy + TILE_PX * 0.3, cx, poleTop)
    g.fillStyle(color, 1).fillTriangle(cx + 1, poleTop, cx + 1, poleTop + TILE_PX * 0.5, cx + TILE_PX * 0.7, poleTop + TILE_PX * 0.25)
  })
}
