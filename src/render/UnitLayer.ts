/**
 * Draws units: a shape per kind in the owner's colour, a white ring when
 * selected, a health bar when hurt or selected, the lines of this tick's
 * ranged strikes, and larger dots that only the minimap shows.
 *
 * Positions are blended between the previous and current tick, because the
 * simulation runs 20 times a second but the screen redraws about 60 times.
 */
import Phaser from 'phaser'
import type { World } from '../sim/world.ts'
import { statsOf, type UnitKind } from '../sim/units.ts'
import { drawHealthBar } from './healthBar.ts'
import { TILE_PX } from './coords.ts'
import { colorOf, PLAYER_COLORS } from './colors.ts'
import { canSee, type Fog } from '../game/fog.ts'

/** The caravan's cart, whatever its owner. */
const CARAVAN_COLOR = 0x92400e
const OUTLINE_COLOR = 0x111827
const SELECTED_COLOR = 0xffffff
/** Minimap dot radius in world pixels; large enough to show up when the minimap shrinks the map about 10 times. */
const MINIMAP_DOT_PX = 28
const SHOT_COLOR = 0xfef3c7
/** How far a shot line reaches from the shooter toward its target, as a fraction of the way; short, like a flying arrow. */
const SHOT_REACH = 0.6

/** How far apart, in unit radii, units sharing one spot are drawn, so a stack shows as several units. */
const STACK_SPREAD = 0.9

/** Graphics that draw the units every frame. */
export class UnitLayer {
  /** Units as seen by the main camera. */
  readonly onMap: Phaser.GameObjects.Graphics
  /** Unit dots seen only by the minimap camera. */
  readonly onMinimap: Phaser.GameObjects.Graphics

  private readonly palette: readonly number[]

  /** Adds the layer's graphics to `scene`; `palette` colours each player. */
  constructor(scene: Phaser.Scene, palette: readonly number[] = PLAYER_COLORS) {
    this.palette = palette
    // Above the ground and buildings (depths 0–2), below the placement ghost.
    this.onMap = scene.add.graphics().setDepth(3)
    this.onMinimap = scene.add.graphics().setDepth(3)
  }

  /**
   * Redraws all units, blending each unit's position from `previous` to
   * `current` by `alpha` (0 to 1). With `fog`, units of other teams are drawn
   * only where the human side sees now, and arrows only with an end in sight.
   */
  draw(previous: World, current: World, alpha: number, selected: ReadonlySet<number>, fog?: Fog): void {
    const before = new Map(previous.units.map((u) => [u.id, u]))
    this.onMap.clear()
    this.onMinimap.clear()
    const team = current.teams[0]
    const shown = fog ? current.units.filter((u) => current.teams[u.owner] === team || canSee(fog, u.x, u.y)) : current.units
    const drawn = shown.map((u) => {
      const old = before.get(u.id) ?? u // a unit created this tick has no earlier position
      return { u, x: (old.x + (u.x - old.x) * alpha) * TILE_PX, y: (old.y + (u.y - old.y) * alpha) * TILE_PX }
    })
    // Units may share a spot in the simulation (workers at one tree); fan them out on screen only.
    const stacks = new Map<string, typeof drawn>()
    for (const d of drawn) {
      const key = `${Math.round(d.x)},${Math.round(d.y)}`
      stacks.set(key, [...(stacks.get(key) ?? []), d])
    }
    for (const stack of stacks.values()) {
      if (stack.length < 2) continue
      stack.forEach((d, i) => {
        const spread = statsOf(d.u.kind).radius * TILE_PX * STACK_SPREAD
        const angle = (2 * Math.PI * i) / stack.length
        d.x += Math.cos(angle) * spread
        d.y += Math.sin(angle) * spread
      })
    }
    for (const { u, x, y } of drawn) {
      const stats = statsOf(u.kind)
      const radius = stats.radius * TILE_PX
      const color = colorOf(u.owner, this.palette)
      const isSelected = selected.has(u.id)

      drawShape(this.onMap, u.kind, x, y, radius, color)
      if (isSelected) this.onMap.lineStyle(2, SELECTED_COLOR).strokeCircle(x, y, radius + 4)
      if (isSelected || u.hp < stats.hp) drawHealthBar(this.onMap, x - radius, y - radius - 9, 2 * radius, u.hp / stats.hp)
      this.onMinimap.fillStyle(color).fillCircle(x, y, MINIMAP_DOT_PX)
    }
    for (const shot of current.shots) {
      if (fog && !canSee(fog, shot.from.x, shot.from.y) && !canSee(fog, shot.to.x, shot.to.y)) continue
      const x1 = shot.from.x * TILE_PX
      const y1 = shot.from.y * TILE_PX
      const x2 = x1 + (shot.to.x * TILE_PX - x1) * SHOT_REACH
      const y2 = y1 + (shot.to.y * TILE_PX - y1) * SHOT_REACH
      this.onMap.lineStyle(2, SHOT_COLOR, 0.9).lineBetween(x1, y1, x2, y2)
    }
  }
}

/**
 * Draws one unit's shape, filled in its owner's colour and outlined: a circle
 * for a worker, a triangle for a spearman, a square for a swordsman, a diamond
 * for an archer, a circle with an inner ring for cavalry, a plus sign for a
 * healer, a wide rounded rectangle for a siege ram, and a brown cart
 * outlined in the owner's colour for a caravan.
 */
function drawShape(g: Phaser.GameObjects.Graphics, kind: UnitKind, x: number, y: number, r: number, color: number): void {
  g.fillStyle(color).lineStyle(2, OUTLINE_COLOR)
  switch (kind) {
    case 'spearman': {
      const points = [new Phaser.Math.Vector2(x, y - r), new Phaser.Math.Vector2(x + r, y + r * 0.8), new Phaser.Math.Vector2(x - r, y + r * 0.8)]
      g.fillPoints(points, true).strokePoints(points, true)
      return
    }
    case 'swordsman': {
      const side = r * 1.6
      g.fillRect(x - side / 2, y - side / 2, side, side).strokeRect(x - side / 2, y - side / 2, side, side)
      return
    }
    case 'archer': {
      const points = [new Phaser.Math.Vector2(x, y - r), new Phaser.Math.Vector2(x + r, y), new Phaser.Math.Vector2(x, y + r), new Phaser.Math.Vector2(x - r, y)]
      g.fillPoints(points, true).strokePoints(points, true)
      return
    }
    case 'cavalry':
      g.fillCircle(x, y, r).strokeCircle(x, y, r).strokeCircle(x, y, r * 0.55)
      return
    case 'healer': {
      // A plus sign: two bars a third of the width thick.
      const t = r * 0.7
      const points = [
        [-t / 2, -r], [t / 2, -r], [t / 2, -t / 2], [r, -t / 2], [r, t / 2], [t / 2, t / 2],
        [t / 2, r], [-t / 2, r], [-t / 2, t / 2], [-r, t / 2], [-r, -t / 2], [-t / 2, -t / 2],
      ].map(([px, py]) => new Phaser.Math.Vector2(x + px!, y + py!))
      g.fillPoints(points, true).strokePoints(points, true)
      return
    }
    case 'siegeRam': {
      const w = r * 2.4
      const h = r * 1.3
      g.fillRoundedRect(x - w / 2, y - h / 2, w, h, h / 3).strokeRoundedRect(x - w / 2, y - h / 2, w, h, h / 3)
      return
    }
    case 'caravan': {
      // A brown cart, outlined in the owner's colour, on two wheels.
      const w = r * 2
      const h = r * 1.25
      g.fillStyle(CARAVAN_COLOR).lineStyle(2, color)
      g.fillRect(x - w / 2, y - h / 2, w, h).strokeRect(x - w / 2, y - h / 2, w, h)
      g.fillStyle(OUTLINE_COLOR).fillCircle(x - w / 3, y + h / 2, r * 0.25).fillCircle(x + w / 3, y + h / 2, r * 0.25)
      return
    }
    default:
      g.fillCircle(x, y, r).strokeCircle(x, y, r)
  }
}
