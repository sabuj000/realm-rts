/**
 * Entry point: picks what to play, then starts the Phaser game inside the
 * #game element of index.html. With `?seed=` it is free play on a generated
 * map; otherwise a campaign level, chosen from the level menu (or `?level=`,
 * if that level is open in the saved progress),
 * at a difficulty from the difficulty menu (or `?difficulty=`), after its
 * briefing. The menu also leads to the rewards screen and, once unlocked,
 * free play on a new random map.
 */
import Phaser from 'phaser'
import { levelByNumber } from './levels/index.ts'
import { MapScene, type GameSetup } from './render/MapScene.ts'
import { freePlayAllowed, levelFromUrl, showBriefing, showLevelMenu, startLevel } from './ui/levelMenu.ts'
import { loadProgress, type Store } from './save/progress.ts'
import { lookOf } from './game/unlocks.ts'
import { showRewards } from './ui/rewards.ts'
import { difficultyFromUrl, showStartMenu } from './ui/startMenu.ts'

/**
 * The seed in the page address (`?seed=123`), if any: the same map again, for
 * reporting bugs and testing. Without one, the campaign starts instead.
 */
function seedFromUrl(): number | null {
  const value = new URLSearchParams(window.location.search).get('seed')
  return value !== null && /^\d+$/.test(value) ? Number(value) : null
}

/** The browser's localStorage, or null where even reaching it throws (some privacy settings block it outright). */
function safeLocalStorage(): Store | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

const gameElement = document.getElementById('game')!
const search = window.location.search
const seed = seedFromUrl()
const store = safeLocalStorage()
let loaded = loadProgress(store)
let setup: GameSetup
if (seed !== null && freePlayAllowed(loaded.progress, !loaded.canSave)) {
  // Free play on a generated map, as before the campaign existed, in the player's chosen look.
  setup = { kind: 'free', seed, difficulty: difficultyFromUrl(search) ?? (await showStartMenu(gameElement)), loaded, store, look: lookOf(loaded.progress) }
} else {
  let level = levelByNumber(startLevel(loaded.progress, levelFromUrl(search), !loaded.canSave) ?? 0)
  while (!level) {
    const choice = await showLevelMenu(gameElement, loaded)
    if (choice.kind === 'rewards') loaded = await showRewards(gameElement, loaded, store)
    // A new random map each time; the seed in the address lets the player share or replay it.
    else if (choice.kind === 'freePlay') window.location.search = `?seed=${1 + Math.floor(Math.random() * 999_999)}`
    else level = choice.level
    if (choice.kind === 'freePlay') await new Promise(() => {}) // the page is reloading
  }
  const difficulty = difficultyFromUrl(search) ?? (await showStartMenu(gameElement))
  await showBriefing(gameElement, level, difficulty)
  setup = { kind: 'level', level, difficulty, loaded, store, look: lookOf(loaded.progress) }
}

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#1b1b1b',
  // RESIZE makes the canvas fill the window and follow its size.
  scale: { mode: Phaser.Scale.RESIZE },
  scene: [new MapScene(setup)],
})
