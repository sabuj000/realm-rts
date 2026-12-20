/**
 * The map screen: draws terrain and units, scrolls the camera, shows the
 * minimap, and turns mouse and keyboard input into selections and orders.
 *
 * Rendering and input only: the world changes solely through commands handed
 * to the session.
 */
import Phaser from 'phaser'
import { createSession, type Session } from '../game/session.ts'
import { isClick, recallGroup, saveGroup, unitAt, unitsInBox, type ControlGroups } from '../game/selection.ts'
import { Tile, type Terrain } from '../sim/terrain.ts'
import { minimapToWorldPx, TILE_PX, worldPxToTile } from './coords.ts'
import { Minimap } from './Minimap.ts'
import { UnitLayer } from './UnitLayer.ts'

/** Map size in tiles for the milestone 2 prototype. */
const MAP_TILES = 64
/** Camera scroll speed in pixels per second. */
const SCROLL_PX_PER_S = 600
/** The human player's number. */
const HUMAN = 0
/** Two grass tones, alternated in a checkerboard so scrolling is visible. */
const GRASS_COLORS = [0x4f7a3a, 0x58853f] as const
const FOREST_COLOR = 0x2f5a2a
const WATER_COLOR = 0x2e5e8c
const DRAG_BOX_COLOR = 0xffffff

/** Arrow keys plus WASD, read every frame for camera scrolling. */
type ScrollKeys = {
  arrows: Phaser.Types.Input.Keyboard.CursorKeys
  wasd: Record<'W' | 'A' | 'S' | 'D', Phaser.Input.Keyboard.Key>
}

/** Phaser scene for the playable map. */
export class MapScene extends Phaser.Scene {
  private readonly seed: number
  private session!: Session
  private label!: Phaser.GameObjects.Text
  private keys!: ScrollKeys
  private units!: UnitLayer
  private minimap!: Minimap
  private dragBox!: Phaser.GameObjects.Graphics
  private selected = new Set<number>()
  private groups: ControlGroups = new Map()
  /** Screen point where a left-button selection started, while the button is held. */
  private dragStart: { x: number; y: number } | null = null
  /** True while the left button is held on the minimap. */
  private steeringMinimap = false

  /** `seed` starts the simulation; the same seed gives the same game. */
  constructor(seed: number) {
    super({ key: 'map' })
    this.seed = seed
  }

  /** Builds the session and everything on screen, and wires up input. */
  create(): void {
    this.session = createSession({ seed: this.seed, mapWidth: MAP_TILES, mapHeight: MAP_TILES })
    const terrain = this.session.world().terrain
    drawTerrain(this, terrain) // seen by both the main camera and the minimap
    this.units = new UnitLayer(this)
    this.dragBox = this.add.graphics().setScrollFactor(0)
    this.label = this.add
      .text(12, 12, '', { fontFamily: 'system-ui, sans-serif', fontSize: '16px', color: '#ffffff', backgroundColor: '#00000088', padding: { x: 8, y: 4 } })
      .setScrollFactor(0) // pinned to the screen, not the map

    const main = this.cameras.main
    // Bounds stop the main view at the map's edges.
    main.setBounds(0, 0, terrain.width * TILE_PX, terrain.height * TILE_PX)
    this.minimap = new Minimap(this, terrain)
    // Each camera draws only its own overlays.
    main.ignore([this.units.onMinimap, this.minimap.viewOutline])
    this.minimap.camera.ignore([this.units.onMap, this.dragBox, this.label, this.minimap.frame])
    this.scale.on('resize', (size: Phaser.Structs.Size) => this.minimap.layout(size.width, size.height))

    const keyboard = this.input.keyboard
    if (!keyboard) throw new Error('Keyboard input is not available')
    this.keys = { arrows: keyboard.createCursorKeys(), wasd: keyboard.addKeys('W,A,S,D') as ScrollKeys['wasd'] }
    keyboard.on('keydown', (event: KeyboardEvent) => this.onKey(event))

    this.input.mouse?.disableContextMenu() // right-click gives orders, not the browser menu
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onPointerDown(p))
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.onPointerMove(p))
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => this.onPointerUp(p))
    // Phaser reports a release outside the page as a separate event; without it a drag would never end.
    this.input.on('pointerupoutside', (p: Phaser.Input.Pointer) => this.onPointerUp(p))
  }

  /** Runs every frame: advances the game, scrolls the camera and redraws what moves. */
  update(_time: number, delta: number): void {
    this.session.update(delta)

    const { arrows, wasd } = this.keys
    const dx = Number(arrows.right.isDown || wasd.D.isDown) - Number(arrows.left.isDown || wasd.A.isDown)
    const dy = Number(arrows.down.isDown || wasd.S.isDown) - Number(arrows.up.isDown || wasd.W.isDown)
    const distance = (SCROLL_PX_PER_S * delta) / 1000
    this.cameras.main.scrollX += dx * distance
    this.cameras.main.scrollY += dy * distance

    const world = this.session.world()
    this.units.draw(this.session.previousWorld(), world, this.session.alpha(), this.selected)
    this.minimap.drawView(this.cameras.main)
    this.label.setText(`Realm RTS prototype · tick ${world.tick} · selected ${this.selected.size}`)
  }

  /** Left button: start steering the minimap or a selection. Right button: order the selection to move. */
  private onPointerDown(p: Phaser.Input.Pointer): void {
    if (this.minimap.contains(p.x, p.y)) {
      // Clicks on the minimap only move the view; they never select or give orders.
      if (p.leftButtonDown()) {
        this.steeringMinimap = true
        this.centreOnMinimapPoint(p)
      }
      return
    }
    if (p.rightButtonDown()) {
      if (this.selected.size === 0) return
      const target = worldPxToTile(this.cameras.main.getWorldPoint(p.x, p.y))
      this.session.issue({ type: 'move', player: HUMAN, unitIds: [...this.selected], target })
      return
    }
    if (p.leftButtonDown()) this.dragStart = { x: p.x, y: p.y }
  }

  /** Updates the minimap steering or the selection box while the left button is held. */
  private onPointerMove(p: Phaser.Input.Pointer): void {
    if (this.steeringMinimap) {
      this.centreOnMinimapPoint(p)
      return
    }
    if (!this.dragStart) return
    this.dragBox.clear()
    if (isClick(this.dragStart, p)) return
    const x = Math.min(this.dragStart.x, p.x)
    const y = Math.min(this.dragStart.y, p.y)
    const w = Math.abs(p.x - this.dragStart.x)
    const h = Math.abs(p.y - this.dragStart.y)
    this.dragBox.fillStyle(DRAG_BOX_COLOR, 0.12).fillRect(x, y, w, h).lineStyle(1, DRAG_BOX_COLOR, 0.9).strokeRect(x, y, w, h)
  }

  /** Finishes a click or box selection when the left button is released; Shift adds to the current selection. */
  private onPointerUp(p: Phaser.Input.Pointer): void {
    // Only the left button ends steering or a selection; releasing the right button mid-drag must not.
    if (p.button !== 0) return
    this.steeringMinimap = false
    if (!this.dragStart) return
    const start = this.dragStart
    this.dragStart = null
    this.dragBox.clear()

    const units = this.session.world().units
    const main = this.cameras.main
    let picked: number[]
    if (isClick(start, p)) {
      const id = unitAt(units, HUMAN, worldPxToTile(main.getWorldPoint(p.x, p.y)))
      picked = id === null ? [] : [id]
    } else {
      const a = worldPxToTile(main.getWorldPoint(start.x, start.y))
      const b = worldPxToTile(main.getWorldPoint(p.x, p.y))
      picked = unitsInBox(units, HUMAN, { x1: a.x, y1: a.y, x2: b.x, y2: b.y })
    }
    const shift = (p.event as MouseEvent | undefined)?.shiftKey ?? false
    this.selected = new Set(shift ? [...this.selected, ...picked] : picked)
  }

  /**
   * Ctrl+1–9 or Alt+1–9 saves the selection as a group, 1–9 selects a group,
   * Escape clears the selection. Alt is offered because some browsers on
   * Windows keep Ctrl+number for switching tabs.
   */
  private onKey(event: KeyboardEvent): void {
    if (event.code === 'Escape') {
      this.selected = new Set()
      return
    }
    // event.code ("Digit1") is the physical key, so it works on every keyboard layout and with Alt on macOS.
    const match = /^Digit([1-9])$/.exec(event.code)
    if (!match) return
    const key = Number(match[1])
    if (event.ctrlKey || event.altKey) {
      event.preventDefault()
      this.groups = saveGroup(this.groups, key, [...this.selected])
    } else {
      this.selected = new Set(recallGroup(this.groups, key, this.session.world().units))
    }
  }

  /** Centres the main view on the map point under a pointer on the minimap. */
  private centreOnMinimapPoint(p: Phaser.Input.Pointer): void {
    const terrain = this.session.world().terrain
    const point = minimapToWorldPx({ x: p.x, y: p.y }, this.minimap.bounds, terrain)
    this.cameras.main.centerOn(point.x, point.y)
  }
}

/** Draws the terrain once into a single Graphics object; it never changes during a game. */
function drawTerrain(scene: Phaser.Scene, terrain: Terrain): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics()
  for (let y = 0; y < terrain.height; y++) {
    for (let x = 0; x < terrain.width; x++) {
      const type = terrain.tiles[y * terrain.width + x]
      const color = type === Tile.Forest ? FOREST_COLOR : type === Tile.Water ? WATER_COLOR : (GRASS_COLORS[(x + y) % 2] ?? GRASS_COLORS[0])
      g.fillStyle(color).fillRect(x * TILE_PX, y * TILE_PX, TILE_PX, TILE_PX)
    }
  }
  return g
}
