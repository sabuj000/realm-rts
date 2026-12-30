/**
 * Draws the ground, resource tiles and buildings.
 *
 * The ground is redrawn only when the world's terrain changes (a building is
 * placed or a resource runs out), which `step` signals by handing over a new
 * terrain object. It is drawn into a texture, so the detailed graphics' many
 * small shapes cost nothing per frame. Buildings are few, so they are redrawn
 * every frame, with their silhouettes from `art.ts` in the detailed graphics. Both
 * cameras see these graphics, so the minimap shows them too; the letters on
 * buildings are kept off the minimap, where they would be unreadable. A health
 * bar shows over a damaged or selected building.
 */
import Phaser from 'phaser'
import { buildingStats, footprint, isComplete, type BuildingKind } from '../sim/buildings.ts'
import { Tile, type Terrain } from '../sim/terrain.ts'
import type { World } from '../sim/world.ts'
import { TILE_PX } from './coords.ts'
import { drawHealthBar } from './healthBar.ts'
import { colorOf, PLAYER_COLORS } from './colors.ts'
import type { BuildingStyle } from '../game/unlocks.ts'
import type { Graphics } from '../save/progress.ts'
import { buildingArt, tileArt, type Shape } from './art.ts'

/** Two grass tones, alternated in a checkerboard so scrolling is visible. */
const GRASS_COLORS = [0x4f7a3a, 0x58853f] as const
const FOREST_COLOR = 0x2f5a2a
const WATER_COLOR = 0x2e5e8c
const BERRY_COLOR = 0xd94f8a
const STONE_COLOR = 0x9ca3af
const GOLD_COLOR = 0xeab308
/** Corner radius of the rounded building style, in pixels. */
const ROUNDED_PX = 6
/** The dark wood of the timber building style's beams. */
const BEAM_COLOR = 0x3f2a14
const OUTLINE_COLOR = 0x111827
const SELECTED_COLOR = 0xffffff
const PROGRESS_COLOR = 0x22c55e
/** The letter drawn on each kind of building. */
const LETTERS: Readonly<Record<BuildingKind, string>> = {
  townCenter: 'T', house: 'H', farm: 'F', lumberCamp: 'L', mine: 'M', barracks: 'B', archeryRange: 'A', stable: 'S', tower: 'W', workshop: 'K', raiderCamp: 'C',
}
/** Where berry dots sit inside a tile, as fractions of the tile. */
const BERRY_DOTS = [[0.3, 0.3], [0.7, 0.35], [0.45, 0.7]] as const

/** Graphics for the ground and the buildings on it. */
export class BuildingLayer {
  /** The ground and resource tiles, as drawn by the last terrain change; created on the first draw, when the map size is known. */
  private ground: Phaser.GameObjects.RenderTexture | null = null
  /** How many times the ground has been drawn; the debug hook reads it to prove the ground is not drawn every frame. */
  groundDraws = 0
  /** Building squares, outlines and progress bars. */
  readonly buildings: Phaser.GameObjects.Graphics
  /** Building letters; the scene hides this from the minimap camera. */
  readonly labels: Phaser.GameObjects.Container
  private readonly scene: Phaser.Scene
  private readonly letters = new Map<number, Phaser.GameObjects.Text>()
  private drawnTerrain: Terrain | null = null
  private readonly palette: readonly number[]
  private readonly style: BuildingStyle
  private readonly detailed: boolean

  /**
   * Adds the layer's graphics to `scene`; `palette` colours each player,
   * `style` is how the human's buildings look, and `graphics` picks the
   * detailed or the simple, flat look.
   */
  constructor(scene: Phaser.Scene, palette: readonly number[] = PLAYER_COLORS, style: BuildingStyle = 'plain', graphics: Graphics = 'detailed') {
    this.scene = scene
    this.palette = palette
    this.style = style
    this.detailed = graphics === 'detailed'
    this.buildings = scene.add.graphics().setDepth(1)
    this.labels = scene.add.container().setDepth(2)
  }

  /** Redraws for `world`; the ground only if its terrain changed. */
  draw(world: World, selectedBuilding: number | null): void {
    if (world.terrain !== this.drawnTerrain) {
      this.drawGround(world.terrain)
      this.drawnTerrain = world.terrain
    }
    const g = this.buildings.clear()
    const seen = new Set<number>()
    for (const b of world.buildings) {
      seen.add(b.id)
      const r = footprint(b)
      const x = r.x * TILE_PX
      const y = r.y * TILE_PX
      const w = r.w * TILE_PX
      const h = r.h * TILE_PX
      const done = isComplete(b)
      // An unfinished building is see-through, with a bar showing how far along it is.
      const style = b.owner === 0 ? this.style : 'plain' // only the human's own buildings wear the unlocked style
      g.fillStyle(colorOf(b.owner, this.palette), done ? 1 : 0.5).lineStyle(2, b.id === selectedBuilding ? SELECTED_COLOR : OUTLINE_COLOR)
      if (style === 'rounded') g.fillRoundedRect(x + 2, y + 2, w - 4, h - 4, ROUNDED_PX).strokeRoundedRect(x + 2, y + 2, w - 4, h - 4, ROUNDED_PX)
      else g.fillRect(x + 2, y + 2, w - 4, h - 4).strokeRect(x + 2, y + 2, w - 4, h - 4)
      if (style === 'timber') {
        // Two dark beams across the top third, like a timber-framed upper storey.
        g.lineStyle(3, BEAM_COLOR, done ? 1 : 0.5)
        g.lineBetween(x + 4, y + h / 6, x + w - 4, y + h / 6).lineBetween(x + 4, y + h / 3, x + w - 4, y + h / 3)
      }
      if (this.detailed) drawShapes(g, buildingArt(b.kind, r.w).map((s) => scaled(s, TILE_PX)), x, y, colorOf(b.owner, this.palette), done ? 1 : 0.5)
      if (!done) {
        g.fillStyle(OUTLINE_COLOR).fillRect(x + 6, y + h - 12, w - 12, 6)
        g.fillStyle(PROGRESS_COLOR).fillRect(x + 6, y + h - 12, ((w - 12) * b.progress) / buildingStats(b.kind).buildTicks, 6)
      }
      const maxHp = buildingStats(b.kind).hp
      if (b.id === selectedBuilding || b.hp < maxHp) drawHealthBar(g, x + 6, y - 8, w - 12, b.hp / maxHp)
      // The detailed look shows what a building is, so its letter shrinks to a corner, where it still helps.
      const letter = this.letterFor(b.id, b.kind).setAlpha(done ? 1 : 0.6)
      if (this.detailed) letter.setPosition(x + 12, y + 12)
      else letter.setPosition(x + w / 2, y + h / 2)
    }
    // Drop the letters of buildings that are gone (an emptied farm).
    for (const [id, text] of this.letters) {
      if (seen.has(id)) continue
      text.destroy()
      this.letters.delete(id)
    }
  }

  /** The letter text for building `id`, created the first time it is needed. */
  private letterFor(id: number, kind: BuildingKind): Phaser.GameObjects.Text {
    let text = this.letters.get(id)
    if (!text) {
      text = this.scene.add
        .text(0, 0, LETTERS[kind], { fontFamily: 'system-ui, sans-serif', fontSize: this.detailed ? '12px' : '20px', fontStyle: 'bold', color: '#ffffff' })
        .setOrigin(0.5)
      this.labels.add(text)
      this.letters.set(id, text)
    }
    return text
  }

  /** Draws every tile of `terrain` into the ground texture, through a throwaway graphics object. */
  private drawGround(terrain: Terrain): void {
    this.groundDraws++
    const g = this.scene.make.graphics({}, false)
    for (let y = 0; y < terrain.height; y++) {
      for (let x = 0; x < terrain.width; x++) {
        const type = terrain.tiles[y * terrain.width + x] ?? Tile.Grass
        const px = x * TILE_PX
        const py = y * TILE_PX
        g.fillStyle(groundColor(type, x, y)).fillRect(px, py, TILE_PX, TILE_PX)
        if (this.detailed) drawShapes(g, tileArt(type, x, y).map((s) => scaled(s, TILE_PX)), px, py, 0, 1)
        else if (type === Tile.Berries) {
          for (const [fx, fy] of BERRY_DOTS) g.fillStyle(BERRY_COLOR).fillCircle(px + fx * TILE_PX, py + fy * TILE_PX, TILE_PX * 0.14)
        }
      }
    }
    this.ground ??= this.scene.add.renderTexture(0, 0, terrain.width * TILE_PX, terrain.height * TILE_PX).setOrigin(0).setDepth(0)
    this.ground.clear().draw(g)
    g.destroy()
  }
}

/** `shape` with its tile measures multiplied by `factor`. */
function scaled(shape: Shape, factor: number): Shape {
  if (shape.kind === 'rect') return { ...shape, x: shape.x * factor, y: shape.y * factor, w: shape.w * factor, h: shape.h * factor }
  if (shape.kind === 'circle') return { ...shape, x: shape.x * factor, y: shape.y * factor, r: shape.r * factor }
  return { ...shape, points: shape.points.map((p) => p * factor) }
}

/** Fills `shapes` (in pixels from the origin) at (`ox`, `oy`); 'owner' shapes take `owner`'s colour. */
function drawShapes(g: Phaser.GameObjects.Graphics, shapes: readonly Shape[], ox: number, oy: number, owner: number, alpha: number): void {
  for (const s of shapes) {
    g.fillStyle(s.color === 'owner' ? owner : s.color, alpha)
    if (s.kind === 'rect') g.fillRect(ox + s.x, oy + s.y, s.w, s.h)
    else if (s.kind === 'circle') g.fillCircle(ox + s.x, oy + s.y, s.r)
    else {
      const points: { x: number; y: number }[] = []
      for (let i = 0; i < s.points.length; i += 2) points.push({ x: ox + s.points[i]!, y: oy + s.points[i + 1]! })
      g.fillPoints(points, true)
    }
  }
}

/** The base colour of a tile; berry bushes and building sites sit on grass. */
function groundColor(type: number | undefined, x: number, y: number): number {
  switch (type) {
    case Tile.Forest: return FOREST_COLOR
    case Tile.Water: return WATER_COLOR
    case Tile.Stone: return STONE_COLOR
    case Tile.Gold: return GOLD_COLOR
    default: return GRASS_COLORS[(x + y) % 2] ?? GRASS_COLORS[0]
  }
}
