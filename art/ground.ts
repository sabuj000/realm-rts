/**
 * Ground tiles, painted flat on a 2D canvas: grass in a few variants, a darker
 * forest floor, and water whose sides fade into a sandy shore wherever grass
 * borders it. The game stamps these into one ground texture, so they are
 * seen from straight above, like the map grid itself.
 */
import { seeded, hashOf } from './rig.ts'

/** Tile size in pixels; ground tiles are drawn at the game's size, not shrunk. */
const SIZE = 32

/** Which sides of a water tile border grass, as the bits of its frame number. */
const NORTH = 1
const EAST = 2
const SOUTH = 4
const WEST = 8

/** Fills `ctx` with `base` and scatters small specks of `specks` colours, seeded by `name`. */
function speckle(ctx: CanvasRenderingContext2D, name: string, base: string, specks: readonly string[], count: number): void {
  const rand = seeded(hashOf(name))
  ctx.fillStyle = base
  ctx.fillRect(0, 0, SIZE, SIZE)
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = specks[Math.floor(rand() * specks.length)]!
    const x = Math.floor(rand() * SIZE)
    const y = Math.floor(rand() * SIZE)
    // Short upright strokes read as grass blades from above at an angle.
    ctx.fillRect(x, y, 1, 1 + Math.floor(rand() * 2))
  }
}

/** Paints the ground frame `name` (`grass/<i>`, `forest-floor` or `water/<mask>`) and returns it. */
export function groundTile(name: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = SIZE
  canvas.height = SIZE
  const ctx = canvas.getContext('2d')!
  if (name.startsWith('grass/')) {
    speckle(ctx, name, '#557f3c', ['#4a7334', '#61903f', '#6d9a45', '#456a2f', '#7aa34f'], 150)
  } else if (name === 'forest-floor') {
    speckle(ctx, name, '#3d5a2c', ['#33502a', '#4a6a33', '#5b4a2a', '#6b5530', '#2e4524'], 170)
  } else {
    const mask = Number(name.split('/')[1])
    paintWater(ctx, name, mask)
  }
  return canvas
}

/** Water with soft ripples, and sand plus a line of foam along each side in `mask`. */
function paintWater(ctx: CanvasRenderingContext2D, name: string, mask: number): void {
  // Ripples are seeded by the plain water tile, so every water tile has the same pattern and the lake looks seamless.
  speckle(ctx, 'water', '#2f6390', ['#2a5a84', '#3a73a2', '#356b98'], 60)
  const rand = seeded(hashOf(name))
  ctx.fillStyle = 'rgba(190, 220, 240, 0.35)'
  for (let i = 0; i < 4; i++) ctx.fillRect(Math.floor(rand() * 24), Math.floor(rand() * 30), 5 + Math.floor(rand() * 4), 1)
  const shore = (x: number, y: number, w: number, h: number, gx0: number, gy0: number, gx1: number, gy1: number): void => {
    const g = ctx.createLinearGradient(gx0, gy0, gx1, gy1)
    g.addColorStop(0, '#c9b47a')
    g.addColorStop(0.45, '#b9a66d')
    g.addColorStop(0.6, 'rgba(230, 240, 245, 0.8)')
    g.addColorStop(1, 'rgba(47, 99, 144, 0)')
    ctx.fillStyle = g
    ctx.fillRect(x, y, w, h)
  }
  const depth = 9
  if (mask & NORTH) shore(0, 0, SIZE, depth, 0, 0, 0, depth)
  if (mask & SOUTH) shore(0, SIZE - depth, SIZE, depth, 0, SIZE, 0, SIZE - depth)
  if (mask & WEST) shore(0, 0, depth, SIZE, 0, 0, depth, 0)
  if (mask & EAST) shore(SIZE - depth, 0, depth, SIZE, SIZE, 0, SIZE - depth, 0)
}
