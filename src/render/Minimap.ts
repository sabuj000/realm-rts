/**
 * The minimap: a second camera in the bottom-right corner that shows the whole
 * map shrunk to fit, plus a white rectangle marking what the main view shows.
 */
import Phaser from 'phaser'
import { TILE_PX } from './coords.ts'

/** Side of the square minimap, in screen pixels. */
export const MINIMAP_SIZE = 200
/** Gap between the minimap and the window edges, in screen pixels. */
const MARGIN = 12
const BORDER_COLOR = 0xffffff

/** The minimap camera and its overlays. */
export class Minimap {
  readonly camera: Phaser.Cameras.Scene2D.Camera
  /** The main view's outline; drawn in world space and seen only by the minimap camera. */
  readonly viewOutline: Phaser.GameObjects.Graphics
  /** A frame around the minimap; drawn in screen space and seen only by the main camera. */
  readonly frame: Phaser.GameObjects.Graphics
  private readonly mapPx: { width: number; height: number }

  /** Adds the minimap for a map of `mapTiles` tiles to `scene`. */
  constructor(scene: Phaser.Scene, mapTiles: { width: number; height: number }) {
    this.mapPx = { width: mapTiles.width * TILE_PX, height: mapTiles.height * TILE_PX }
    this.camera = scene.cameras.add(0, 0, MINIMAP_SIZE, MINIMAP_SIZE).setBackgroundColor(0x000000)
    // Zoom so the longer side of the map fits; scroll so the map starts at the minimap's top-left corner.
    this.camera.setZoom(MINIMAP_SIZE / Math.max(this.mapPx.width, this.mapPx.height))
    this.camera.setOrigin(0, 0)
    // Above the fog (2.4), so the box showing where you look is never hidden by unexplored black.
    this.viewOutline = scene.add.graphics().setDepth(6)
    // Above the fog (2.4) and units (3), so the frame shows over unexplored black.
    this.frame = scene.add.graphics().setScrollFactor(0).setDepth(6)
    this.layout(scene.scale.width, scene.scale.height)
  }

  /** The minimap's position and size on screen. */
  get bounds(): { x: number; y: number; size: number } {
    return { x: this.camera.x, y: this.camera.y, size: MINIMAP_SIZE }
  }

  /** True if the screen point (x, y) is on the minimap. */
  contains(x: number, y: number): boolean {
    const b = this.bounds
    return x >= b.x && x < b.x + b.size && y >= b.y && y < b.y + b.size
  }

  /** Places the minimap in the bottom-right corner of a `width` × `height` window. */
  layout(width: number, height: number): void {
    this.camera.setPosition(width - MINIMAP_SIZE - MARGIN, height - MINIMAP_SIZE - MARGIN)
    this.frame.clear().lineStyle(2, BORDER_COLOR, 0.8).strokeRect(this.camera.x - 1, this.camera.y - 1, MINIMAP_SIZE + 2, MINIMAP_SIZE + 2)
  }

  /** Redraws the outline of what `main` currently shows. */
  drawView(main: Phaser.Cameras.Scene2D.Camera): void {
    const view = main.worldView
    // Divide by the zoom so the line stays about 2 screen pixels wide on the minimap.
    this.viewOutline.clear().lineStyle(2 / this.camera.zoom, BORDER_COLOR).strokeRect(view.x, view.y, view.width, view.height)
  }
}
