/**
 * Entry point: picks what to play, then starts the Phaser game inside the
 * #game element of index.html. With `?seed=` it is free play on a generated
 * map; otherwise a campaign level, chosen from the level menu (or `?level=`,
 * if that level is open in the saved progress),
 * at a difficulty from the difficulty menu (or `?difficulty=`), after its
 * briefing. The menu also leads to the rewards screen and, once unlocked,
 * free play on a new random map.
 *
 * First comes "Who's playing?" (skipped when the device has one player):
 * the chosen player's saved progress is what the rest of the game sees,
 * through `playerStore`, and their online copy is pulled in and merged.
 */
import Phaser from 'phaser'
import { levelByNumber } from './levels/index.ts'
import { MapScene, type GameSetup } from './render/MapScene.ts'
import { freePlayAllowed, levelFromUrl, showBriefing, showLevelMenu, startLevel } from './ui/levelMenu.ts'
import { loadProgress, type Store } from './save/progress.ts'
import { addPlayer, choosePlayer, currentPlayer, loadDevice, playerStore, saveDevice, type Device } from './save/players.ts'
import { createCloud, serviceUrl } from './save/cloud.ts'
import { createSync } from './save/sync.ts'
import { joinWithCode, showPlayers, startScreen } from './ui/players.ts'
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
const localStore = safeLocalStorage()
let device = loadDevice(localStore, Date.now())
/** Keeps `d` as the device and writes it. */
const keep = (d: Device): void => {
  device = saveDevice(localStore, d)
}
const cloud = createCloud(serviceUrl())
const sync = createSync(cloud, () => device, keep, Date.now)
// The rest of the game reads and writes the chosen player's progress through this, as it did the 1.x save.
const store = playerStore(localStore, () => device, (d) => (device = d), Date.now)

/** How long to wait for the online copy before showing the menu; it keeps merging in after that. */
const PULL_WAIT_MS = 2000

/**
 * Makes sure someone is playing: asks "Who's playing?" when `ask` is true or
 * no player is chosen (a device with one player just picks them),
 * then brings in their online copy and sends anything not yet sent.
 */
async function pickPlayer(ask: boolean): Promise<void> {
  const screenNow = startScreen(device.save)
  if (screenNow === 'skip' && !currentPlayer(device)) keep(choosePlayer(device, device.save.players[0]!.id))
  if (ask || !currentPlayer(device)) {
    await showPlayers(gameElement, () => device, {
      add: (name) => {
        const result = addPlayer(device, name, Date.now())
        if (!('error' in result)) keep(result)
        return 'error' in result ? result : device
      },
      join: async (code) => {
        const result = await joinWithCode(device, code, cloud, Date.now())
        if (typeof result === 'string') return result
        keep(result)
        return 'ok'
      },
      choose: (id) => keep(choosePlayer(device, id)),
    })
  }
  const id = device.save.current!
  await Promise.race([sync.pull(id), new Promise((resolve) => setTimeout(resolve, PULL_WAIT_MS))])
  void sync.push(id, 'progress')
}

// A free-play reload keeps whoever chose it; otherwise a shared device asks each time.
await pickPlayer(seed === null && startScreen(device.save) === 'pick')
let loaded = loadProgress(store)
let setup: GameSetup
if (seed !== null && freePlayAllowed(loaded.progress, !loaded.canSave)) {
  // Free play on a generated map, as before the campaign existed, in the player's chosen look.
  setup = { kind: 'free', seed, difficulty: difficultyFromUrl(search) ?? (await showStartMenu(gameElement)), loaded, store, look: lookOf(loaded.progress) }
} else {
  let level = levelByNumber(startLevel(loaded.progress, levelFromUrl(search), !loaded.canSave) ?? 0)
  while (!level) {
    const choice = await showLevelMenu(gameElement, loaded, currentPlayer(device)?.name ?? null)
    if (choice.kind === 'switchPlayer') {
      await pickPlayer(true)
      loaded = loadProgress(store)
      continue
    }
    if (choice.kind === 'rewards') {
      loaded = await showRewards(gameElement, loaded, store)
      void sync.push(device.save.current!, 'progress')
    }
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
