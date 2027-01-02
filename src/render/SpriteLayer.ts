/**
 * Detailed graphics: draws the ground, resources, buildings and units with
 * the sprite sheets from `npm run art`.
 *
 * - The ground is stamped into one texture, again only when the terrain
 *   changes. Resources (trees, bushes, deposits, stumps) are images rebuilt
 *   only then too; a deposit or bush changes frame when `world.taken` does.
 * - Buildings and units are pooled images, two per thing: the picture and its
 *   team layer, tinted with the owner's colour.
 * - Everything that stands on the map lives in one depth-sorted layer, ordered
 *   by where it touches the ground, so nearer things cover farther ones.
 * - A unit that dies plays its fall where it stood, then fades; a destroyed
 *   building leaves rubble for a while.
 * - The minimap camera skips the sprites and sees coloured dots and squares
 *   instead, as in Simple graphics.
 */
import Phaser from 'phaser'
import { hasExplored, shotShown, type Fog } from '../game/fog.ts'
import type { BuildingStyle } from '../game/unlocks.ts'
import { buildingStats, footprint, isComplete, type Building, type BuildingKind } from '../sim/buildings.ts'
import { Tile, type Terrain } from '../sim/terrain.ts'
import { statsOf, type Unit } from '../sim/units.ts'
import type { World } from '../sim/world.ts'
import { colorOf } from './colors.ts'
import { TILE_PX } from './coords.ts'
import { groundScaleOf } from './ground/source.ts'
import { BANDIT_KINDS, buildingFrame, GRASS_VARIANTS, teamFrame, unitFrame } from './frames.ts'
import { drawHealthBar } from './healthBar.ts'
import { buildingStage, facingOf, footprintVisible, isBandit, poseFrame, resourceFrame, spriteVisible, stumpsAfter, unitPose } from './pose.ts'
import type { Pickable } from '../game/selection.ts'

/** How long a dying unit takes to fall, then to fade. */
const DIE_MS = 600
const FADE_MS = 1000
/** How long a destroyed building's rubble stays. */
const RUBBLE_MS = 3000
/** How far apart, in unit radii, units sharing one spot are drawn, as in Simple graphics. */
const STACK_SPREAD = 0.9
/** Depths outside the sorted layer: the ground below it, bars and arrows above it but under the fog (2.4). */
const GROUND_DEPTH = 0
const LAYER_DEPTH = 1
const OVERLAY_DEPTH = 2.3
/** Above every sprite's own depth, which is a y in pixels. */
const TEAM_OFFSET = 0.00005
const SELECTED_COLOR = 0xffffff
const PROGRESS_COLOR = 0x22c55e
const BAR_BACK = 0x111827
const SHOT_COLOR = 0xfef3c7
const SHOT_REACH = 0.6
/** Minimap marks, in world pixels, large enough to see when the minimap shrinks the map about 10 times. */
const MINIMAP_DOT_PX = 28
/** Minimap colours for the resources the ground texture shows only as grass. */
const MINIMAP_TILE: Readonly<Record<number, number>> = { [Tile.Berries]: 0xd94f8a, [Tile.Stone]: 0x9ca3af, [Tile.Gold]: 0xeab308 }

/** A unit's two images and what it last looked like. */
type UnitSprite = { base: Phaser.GameObjects.Image; team: Phaser.GameObjects.Image; facing: number; readonly owner: number }
/** A unit still falling or fading after it died. */
type Dying = UnitSprite & { readonly kind: string; readonly since: number }
/** A building's two images. */
type BuildingSprite = { base: Phaser.GameObjects.Image; team: Phaser.GameObjects.Image; kind: BuildingKind; style: BuildingStyle; owner: number; rect: { x: number; y: number; w: number; h: number } }
/** Below this alpha a pixel is shadow or empty, so a click there passes through to what is behind. */
const SOLID_ALPHA = 128

/** A resource image and the tile it stands on. */
type ResourceSprite = { readonly image: Phaser.GameObjects.Image; readonly tile: number; readonly index: number; readonly x: number; readonly y: number }

/** The sprites of the map in Detailed graphics. */
export class SpriteLayer {
  /** Times the resource sprites were rebuilt; the debug hook reads it to prove it happens only when the terrain changes. */
  resourceRebuilds = 0
  /** Times the ground was drawn, as for the Simple ground. */
  groundDraws = 0
  /**
   * Told where each unit is drawn every frame (its feet, in world pixels), or that it is hidden
   * (`visible` false): the battlefield effects press tracks from it. Null when nothing listens.
   */
  onUnitPlaced: ((id: number, x: number, y: number, visible: boolean) => void) | null = null
  /** The units and buildings drawn this frame, for clicks to pick from. */
  pickables: Pickable[] = []
  /** Everything that stands on the map, sorted by depth; the minimap camera ignores it. */
  readonly layer: Phaser.GameObjects.Layer
  /** Health bars, progress bars and arrows; the minimap camera ignores it. */
  readonly overlay: Phaser.GameObjects.Graphics
  /** Dots and squares that only the minimap shows; the main camera ignores it. */
  readonly onMinimap: Phaser.GameObjects.Graphics
  /** Resource colours for the minimap, redrawn with the ground; the main camera ignores it. */
  readonly minimapTiles: Phaser.GameObjects.Graphics

  private readonly scene: Phaser.Scene
  private readonly palette: readonly number[]
  private readonly style: BuildingStyle
  private readonly selection: Phaser.GameObjects.Graphics
  private ground: Phaser.GameObjects.RenderTexture | null = null
  private terrain: Terrain | null = null
  private taken: World['taken'] | null = null
  private stumps: ReadonlySet<number> = new Set()
  private resources: ResourceSprite[] = []
  private readonly units = new Map<number, UnitSprite>()
  private dying: Dying[] = []
  private readonly buildings = new Map<number, BuildingSprite>()
  private rubble: { readonly image: Phaser.GameObjects.Image; readonly since: number; readonly rect: { x: number; y: number; w: number; h: number }; readonly owner: number }[] = []
  private readonly unitFrames: Phaser.Textures.Texture
  /** The whole map's ground texture, or null to stamp painted tiles. */
  private readonly groundKey: string | null

  /**
   * Adds the layer to `scene`; `palette` colours each player and `style` is how the human's buildings look.
   * `groundKey` names a ready texture of the whole map's ground (see `ground/source.ts`); without one the
   * ground is stamped from the painted tiles, as in 1.0.
   */
  constructor(scene: Phaser.Scene, palette: readonly number[], style: BuildingStyle, groundKey: string | null = null) {
    this.groundKey = groundKey
    this.scene = scene
    this.palette = palette
    this.style = style
    this.layer = scene.add.layer().setDepth(LAYER_DEPTH)
    // Under every sprite in the layer, so a ring lies on the ground beneath its unit.
    this.selection = scene.add.graphics().setDepth(-1)
    this.layer.add(this.selection)
    this.overlay = scene.add.graphics().setDepth(OVERLAY_DEPTH)
    this.onMinimap = scene.add.graphics().setDepth(OVERLAY_DEPTH)
    this.minimapTiles = scene.add.graphics().setDepth(GROUND_DEPTH + 0.5)
    this.unitFrames = scene.textures.get('units')
  }

  /**
   * Draws `current`, with units blended from `previous` by `alpha` (0 to 1).
   * With `fog`, other teams show only where the human side sees now, and
   * resources only on explored tiles. `timeMs` drives walk cycles and deaths.
   */
  draw(previous: World, current: World, alpha: number, selected: ReadonlySet<number>, selectedBuilding: number | null, fog: Fog | undefined, timeMs: number): void {
    if (current.terrain !== this.terrain) this.rebuildTerrain(current)
    if (current.taken !== this.taken) this.updateStages(current)
    for (const r of this.resources) r.image.setVisible(!fog || hasExplored(fog, r.x + 0.5, r.y + 0.5))
    this.selection.clear()
    this.overlay.clear()
    this.onMinimap.clear()
    this.pickables = []
    this.drawBuildings(current, selectedBuilding, fog, timeMs)
    this.drawUnits(previous, current, alpha, selected, fog, timeMs)
    for (const shot of current.shots) {
      if (fog && !shotShown(fog, shot)) continue
      const x1 = shot.from.x * TILE_PX
      const y1 = shot.from.y * TILE_PX
      this.overlay.lineStyle(2, SHOT_COLOR, 0.9).lineBetween(x1, y1, x1 + (shot.to.x * TILE_PX - x1) * SHOT_REACH, y1 + (shot.to.y * TILE_PX - y1) * SHOT_REACH)
    }
  }

  /** Removes every image this layer made. */
  destroy(): void {
    this.layer.destroy()
    this.overlay.destroy()
    this.onMinimap.destroy()
    this.minimapTiles.destroy()
    this.ground?.destroy()
  }

  /** Redraws the ground and rebuilds the resource sprites for a new terrain. */
  private rebuildTerrain(world: World): void {
    const terrain = world.terrain
    if (this.terrain) this.stumps = stumpsAfter(this.terrain, terrain, this.stumps)
    this.terrain = terrain
    this.drawGround(terrain)
    this.resourceRebuilds++
    for (const r of this.resources) r.image.destroy()
    this.resources = []
    for (let i = 0; i < terrain.tiles.length; i++) {
      const tile = terrain.tiles[i]!
      const x = i % terrain.width
      const y = Math.floor(i / terrain.width)
      const frame = this.stumps.has(i) ? 'stump' : resourceFrame(tile, i, world, x, y)
      if (!frame) continue
      // Resources are modelled standing on the tile's centre.
      const image = this.scene.add.image((x + 0.5) * TILE_PX, (y + 0.5) * TILE_PX, 'nature', frame).setDepth((y + 0.5) * TILE_PX)
      this.layer.add(image)
      this.resources.push({ image, tile, index: i, x, y })
    }
    this.taken = world.taken
  }

  /** Moves bushes and deposits to the frame for how much of them is left. */
  private updateStages(world: World): void {
    this.taken = world.taken
    for (const r of this.resources) {
      if (r.tile === Tile.Forest || this.stumps.has(r.index)) continue
      const frame = resourceFrame(r.tile, r.index, world, r.x, r.y)
      if (frame && r.image.frame.name !== frame) r.image.setFrame(frame)
    }
  }

  /**
   * Draws the ground into one texture, and the minimap's resource colours. With a ground texture it is
   * drawn whole: it shows the starting land, and cleared forest keeps its floor under the stumps.
   */
  private drawGround(terrain: Terrain): void {
    this.groundDraws++
    this.ground ??= this.scene.add.renderTexture(0, 0, terrain.width * TILE_PX, terrain.height * TILE_PX).setOrigin(0).setDepth(GROUND_DEPTH)
    const land = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < terrain.width && y < terrain.height && terrain.tiles[y * terrain.width + x] !== Tile.Water
    const rt = this.ground.clear()
    const g = this.minimapTiles.clear()
    rt.beginDraw()
    for (let y = 0; y < terrain.height; y++) {
      for (let x = 0; x < terrain.width; x++) {
        const tile = terrain.tiles[y * terrain.width + x]!
        let frame: string
        if (tile === Tile.Water) frame = `water/${Number(land(x, y - 1)) | (Number(land(x + 1, y)) << 1) | (Number(land(x, y + 1)) << 2) | (Number(land(x - 1, y)) << 3)}`
        else if (tile === Tile.Forest) frame = 'forest-floor'
        else frame = `grass/${(x * 7 + y * 13 + ((x * y) % 5)) % GRASS_VARIANTS}`
        if (!this.groundKey) rt.batchDrawFrame('nature', frame, x * TILE_PX, y * TILE_PX)
        const mark = MINIMAP_TILE[tile]
        if (mark !== undefined) g.fillStyle(mark).fillRect(x * TILE_PX, y * TILE_PX, TILE_PX, TILE_PX)
      }
    }
    rt.endDraw()
    if (this.groundKey) {
      // Stretched over the whole map: a baked picture is already map-sized, a painting is half (PAINT_PX_PER_TILE).
      const picture = this.scene.make.image({ key: this.groundKey, add: false }).setOrigin(0)
      picture.setScale(groundScaleOf(picture.width, terrain.width))
      rt.draw(picture, 0, 0)
      picture.destroy()
    }
  }

  /** Places each building's images, its bars and selection, rubble where one fell, and its minimap square. */
  private drawBuildings(world: World, selectedBuilding: number | null, fog: Fog | undefined, timeMs: number): void {
    const seen = new Set<number>()
    for (const b of world.buildings) {
      seen.add(b.id)
      const r = footprint(b)
      const cx = (r.x + r.w / 2) * TILE_PX
      const foot = (r.y + r.h) * TILE_PX
      // Seen as soon as any of its tiles is: a scout at one edge sees the whole building.
      const shown = footprintVisible(world, fog, b.owner, r)
      const sprite = this.buildingSprite(b)
      sprite.rect = r
      const frame = buildingFrame(b.kind, sprite.style, buildingStage(b))
      if (sprite.base.frame.name !== frame) {
        sprite.base.setFrame(frame)
        sprite.team.setFrame(teamFrame(frame))
      }
      for (const image of [sprite.base, sprite.team]) image.setPosition(cx, foot).setVisible(shown)
      sprite.base.setDepth(foot + (b.id % 997) * 1e-4)
      sprite.team.setDepth(sprite.base.depth + TEAM_OFFSET)
      if (!shown) continue
      this.pickables.push(this.pickable('building', b.id, b.owner, sprite.base))
      const w = r.w * TILE_PX
      const color = colorOf(b.owner, this.palette)
      this.onMinimap.fillStyle(color, isComplete(b) ? 1 : 0.5).fillRect(r.x * TILE_PX + 2, r.y * TILE_PX + 2, w - 4, r.h * TILE_PX - 4)
      if (b.id === selectedBuilding) this.selection.lineStyle(2, SELECTED_COLOR, 0.9).strokeEllipse(cx, foot - (r.h * TILE_PX) / 2, w * 1.1, r.h * TILE_PX * 0.9)
      if (!isComplete(b)) {
        this.overlay.fillStyle(BAR_BACK).fillRect(cx - w / 2 + 6, foot - 12, w - 12, 6)
        this.overlay.fillStyle(PROGRESS_COLOR).fillRect(cx - w / 2 + 6, foot - 12, ((w - 12) * b.progress) / buildingStats(b.kind).buildTicks, 6)
      }
      const maxHp = buildingStats(b.kind).hp
      const top = foot - sprite.base.displayHeight * sprite.base.originY
      if (b.id === selectedBuilding || b.hp < maxHp) drawHealthBar(this.overlay, cx - w / 2 + 6, Math.max(top, foot - r.h * TILE_PX * 1.6) - 8, w - 12, b.hp / maxHp)
    }
    for (const [id, sprite] of this.buildings) {
      if (seen.has(id)) continue
      this.buildings.delete(id)
      // A farm that ran out is ploughed over, not destroyed; anything else leaves rubble.
      const b = { x: sprite.base.x, y: sprite.base.y }
      if (!(sprite.kind === 'farm' && sprite.base.frame.name.endsWith('built-low'))) {
        const image = this.scene.add.image(b.x, b.y, 'buildings', buildingFrame(sprite.kind, sprite.style, 'rubble')).setDepth(sprite.base.depth)
        this.layer.add(image)
        this.rubble.push({ image, since: timeMs, rect: sprite.rect, owner: sprite.owner })
      }
      sprite.base.destroy()
      sprite.team.destroy()
    }
    this.rubble = this.rubble.filter((r) => {
      if (timeMs - r.since < RUBBLE_MS) {
        r.image.setVisible(footprintVisible(world, fog, r.owner, r.rect))
        return true
      }
      r.image.destroy()
      return false
    })
  }

  /** The pooled images of building `b`, made the first time it is drawn. */
  private buildingSprite(b: Building): BuildingSprite {
    let sprite = this.buildings.get(b.id)
    if (!sprite) {
      // Only the human's own buildings wear the unlocked style.
      const style: BuildingStyle = b.owner === 0 ? this.style : 'plain'
      const frame = buildingFrame(b.kind, b.kind === 'raiderCamp' ? 'plain' : style, buildingStage(b))
      const base = this.scene.add.image(0, 0, 'buildings', frame)
      const team = this.scene.add.image(0, 0, 'buildings', teamFrame(frame)).setTint(colorOf(b.owner, this.palette))
      this.layer.add([base, team])
      sprite = { base, team, kind: b.kind, style: b.kind === 'raiderCamp' ? 'plain' : style, owner: b.owner, rect: footprint(b) }
      this.buildings.set(b.id, sprite)
    }
    return sprite
  }

  /** Places each unit's images in its pose, its ring and health bar, and its minimap dot; plays the deaths. */
  private drawUnits(previous: World, current: World, alpha: number, selected: ReadonlySet<number>, fog: Fog | undefined, timeMs: number): void {
    const before = new Map(previous.units.map((u) => [u.id, u]))
    const shown = current.units.filter((u) => spriteVisible(current, fog, u.owner, u.x, u.y))
    const drawn = shown.map((u) => {
      const old = before.get(u.id) ?? u // a unit created this tick has no earlier position
      return { u, x: (old.x + (u.x - old.x) * alpha) * TILE_PX, y: (old.y + (u.y - old.y) * alpha) * TILE_PX }
    })
    // Units may share a spot in the simulation (workers at one tree); fan them out on screen only.
    const stacks = new Map<string, typeof drawn>()
    for (const d of drawn) {
      const key = `${Math.round(d.x)},${Math.round(d.y)}`
      const stack = stacks.get(key)
      if (stack) stack.push(d)
      else stacks.set(key, [d])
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
    const alive = new Set(current.units.map((u) => u.id))
    for (const [id, sprite] of this.units) {
      if (alive.has(id)) continue
      this.units.delete(id)
      const last = before.get(id)
      if (last && sprite.base.visible) this.dying.push({ ...sprite, kind: this.drawnKind(previous, last), since: timeMs })
      else {
        sprite.base.destroy()
        sprite.team.destroy()
      }
    }
    const visible = new Set<number>()
    for (const { u, x, y } of drawn) {
      visible.add(u.id)
      const sprite = this.unitSprite(u, current)
      const { pose: wanted, facing } = unitPose(before.get(u.id), u, current)
      if (facing !== null) sprite.facing = facing
      const kind = this.drawnKind(current, u)
      const pose = this.unitFrames.has(unitFrame(kind, wanted, 0, 0)) ? wanted : 'idle'
      const frame = unitFrame(kind, pose, sprite.facing, poseFrame(pose, u, timeMs))
      this.place(sprite, frame, x, y, u.id)
      this.pickables.push(this.pickable('unit', u.id, u.owner, sprite.base))
      const stats = statsOf(u.kind)
      const radius = stats.radius * TILE_PX
      const isSelected = selected.has(u.id)
      if (isSelected) this.selection.lineStyle(2, SELECTED_COLOR, 0.9).strokeEllipse(x, y, radius * 2.6, radius * 1.5)
      const top = y - sprite.base.displayHeight * sprite.base.originY
      if (isSelected || u.hp < stats.hp) drawHealthBar(this.overlay, x - radius, top - 6, 2 * radius, u.hp / stats.hp)
      this.onMinimap.fillStyle(colorOf(u.owner, this.palette)).fillCircle(x, y, MINIMAP_DOT_PX)
    }
    for (const [id, sprite] of this.units) {
      if (visible.has(id)) continue
      sprite.base.setVisible(false)
      sprite.team.setVisible(false)
      this.onUnitPlaced?.(id, 0, 0, false)
    }
    this.dying = this.dying.filter((d) => {
      const age = timeMs - d.since
      const fade = Math.max(0, (age - DIE_MS) / FADE_MS)
      if (fade >= 1) {
        d.base.destroy()
        d.team.destroy()
        return false
      }
      const frame = unitFrame(d.kind, 'die', d.facing, Math.min(3, Math.floor((age / DIE_MS) * 4)))
      if (d.base.frame.name !== frame) {
        d.base.setFrame(frame)
        d.team.setFrame(teamFrame(frame))
      }
      const seen = spriteVisible(current, fog, d.owner, d.base.x / TILE_PX, d.base.y / TILE_PX)
      d.base.setAlpha(1 - fade).setVisible(seen)
      d.team.setAlpha(1 - fade).setVisible(seen)
      return true
    })
  }

  /** `image` as a click target: its box in tiles, its draw depth, and opaque where its pixels are. */
  private pickable(kind: 'unit' | 'building', id: number, owner: number, image: Phaser.GameObjects.Image): Pickable {
    const left = image.x - image.displayWidth * image.originX
    const top = image.y - image.displayHeight * image.originY
    const textures = this.scene.textures
    const key = image.texture.key
    const frame = image.frame.name
    return {
      kind, id, owner, depth: image.depth,
      left: left / TILE_PX, top: top / TILE_PX, right: (left + image.displayWidth) / TILE_PX, bottom: (top + image.displayHeight) / TILE_PX,
      solid: (p) => (textures.getPixelAlpha(Math.floor(p.x * TILE_PX - left), Math.floor(p.y * TILE_PX - top), key, frame) ?? 0) >= SOLID_ALPHA,
    }
  }

  /** The unit kind as drawn: raiders wear the bandit look where there is one. */
  private drawnKind(world: World, u: Unit): string {
    return isBandit(world, u.owner) && BANDIT_KINDS.includes(u.kind) ? `${u.kind}-bandit` : u.kind
  }

  /** The pooled images of unit `u`, made the first time it is drawn. */
  private unitSprite(u: Unit, world: World): UnitSprite {
    let sprite = this.units.get(u.id)
    if (!sprite) {
      const frame = unitFrame(this.drawnKind(world, u), 'idle', 0, 0)
      const base = this.scene.add.image(0, 0, 'units', frame)
      const team = this.scene.add.image(0, 0, 'units', teamFrame(frame)).setTint(colorOf(u.owner, this.palette))
      this.layer.add([base, team])
      // A new unit faces the camera until it first moves or works.
      sprite = { base, team, facing: facingOf(0, 1, 0), owner: u.owner }
      this.units.set(u.id, sprite)
    }
    return sprite
  }

  /** Shows `frame` and its team twin at (`x`, `y`), sorted by that foot position. */
  private place(sprite: UnitSprite, frame: string, x: number, y: number, id: number): void {
    if (sprite.base.frame.name !== frame) {
      sprite.base.setFrame(frame)
      sprite.team.setFrame(teamFrame(frame))
    }
    sprite.base.setPosition(x, y).setVisible(true).setDepth(y + (id % 997) * 1e-4)
    sprite.team.setPosition(x, y).setVisible(true).setDepth(sprite.base.depth + TEAM_OFFSET)
    this.onUnitPlaced?.(id, x, y, true)
  }
}
