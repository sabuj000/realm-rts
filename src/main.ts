/**
 * Entry point: starts the Phaser game inside the #game element of index.html.
 */
import Phaser from 'phaser'
import { MapScene } from './render/MapScene.ts'

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#1b1b1b',
  // RESIZE makes the canvas fill the window and follow its size.
  scale: { mode: Phaser.Scale.RESIZE },
  // A new seed each visit; later milestones let levels choose a fixed seed.
  scene: [new MapScene(Date.now())],
})
