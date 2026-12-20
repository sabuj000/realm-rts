/**
 * The map screen: draws the tile map, scrolls the camera and shows the tick counter.
 *
 * Rendering only: all game state comes from the session, and this scene
 * never changes the world directly.
 */
import Phaser from 'phaser'
import { createSession, type Session } from '../game/session.ts'

/** Size of one map tile on screen, in pixels. */
const TILE_PX = 32
/** Map size in tiles for the milestone 1 prototype. */
const MAP_TILES = 64
/** Camera scroll speed in pixels per second. */
const SCROLL_PX_PER_S = 600
/** Two grass tones, alternated in a checkerboard so scrolling is visible. */
const GRASS_COLORS = [0x4f7a3a, 0x58853f] as const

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

  /** `seed` starts the simulation; the same seed gives the same game. */
  constructor(seed: number) {
    super({ key: 'map' })
    this.seed = seed
  }

  /** Builds the session, draws the map once, and sets up camera, keys and label. */
  create(): void {
    this.session = createSession({ seed: this.seed, mapWidth: MAP_TILES, mapHeight: MAP_TILES })
    const { mapWidth, mapHeight } = this.session.world()

    // One Graphics object drawn once: thousands of tiles cost nothing per frame.
    const tiles = this.add.graphics()
    for (let y = 0; y < mapHeight; y++) {
      for (let x = 0; x < mapWidth; x++) {
        tiles.fillStyle(GRASS_COLORS[(x + y) % 2] ?? GRASS_COLORS[0])
        tiles.fillRect(x * TILE_PX, y * TILE_PX, TILE_PX, TILE_PX)
      }
    }

    // Bounds stop the camera from scrolling past the map's edges.
    this.cameras.main.setBounds(0, 0, mapWidth * TILE_PX, mapHeight * TILE_PX)

    const keyboard = this.input.keyboard
    if (!keyboard) throw new Error('Keyboard input is not available')
    this.keys = {
      arrows: keyboard.createCursorKeys(),
      wasd: keyboard.addKeys('W,A,S,D') as ScrollKeys['wasd'],
    }

    // Scroll factor 0 pins the label to the screen instead of the map.
    this.label = this.add
      .text(12, 12, '', { fontFamily: 'system-ui, sans-serif', fontSize: '16px', color: '#ffffff', backgroundColor: '#00000088', padding: { x: 8, y: 4 } })
      .setScrollFactor(0)
  }

  /** Runs every frame: advances the game, scrolls the camera and refreshes the label. */
  update(_time: number, delta: number): void {
    this.session.update(delta)

    const { arrows, wasd } = this.keys
    const dx = Number(arrows.right.isDown || wasd.D.isDown) - Number(arrows.left.isDown || wasd.A.isDown)
    const dy = Number(arrows.down.isDown || wasd.S.isDown) - Number(arrows.up.isDown || wasd.W.isDown)
    const distance = (SCROLL_PX_PER_S * delta) / 1000
    this.cameras.main.scrollX += dx * distance
    this.cameras.main.scrollY += dy * distance

    this.label.setText(`Realm RTS prototype · tick ${this.session.world().tick}`)
  }
}
