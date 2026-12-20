/**
 * Entry point: starts the Phaser game inside the #game element of index.html.
 */
import Phaser from 'phaser'
import { MapScene } from './render/MapScene.ts'

/**
 * The seed in the page address (`?seed=123`), if any: the same map again, for
 * reporting bugs and testing. Without one, each visit gets a new map; later
 * milestones let levels choose a fixed seed.
 */
function seedFromUrl(): number | null {
  const value = new URLSearchParams(window.location.search).get('seed')
  return value !== null && /^\d+$/.test(value) ? Number(value) : null
}

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#1b1b1b',
  // RESIZE makes the canvas fill the window and follow its size.
  scale: { mode: Phaser.Scale.RESIZE },
  scene: [new MapScene(seedFromUrl() ?? Date.now())],
})
