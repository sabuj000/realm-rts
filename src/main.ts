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
import { exportPlayer, importPlayer, loadProgress, markStorySeen, saveMerged, type Store } from './save/progress.ts'
import { addPlayer, changeDevice, choosePlayer, currentPlayer, freshDevice, GAME_FULL_NOTE, loadDevice, playerStore, removePlayer, renamePlayer, saveDevice, setGame, updatePlayer, type Device, type Player } from './save/players.ts'
import { decodeGame, GAME_DROPPED_NOTE, type SavedGame } from './save/game.ts'
import type { SaveReason } from './game/autosave.ts'
import { confirmBox } from './ui/confirm.ts'
import { createCloud, serviceUrl } from './save/cloud.ts'
import { createSync, deleteOnline } from './save/sync.ts'
import { joinWithCode, showPlayers, startScreen } from './ui/players.ts'
import { lookOf } from './game/unlocks.ts'
import { showRewards, type PlayerPanel } from './ui/rewards.ts'
import { difficultyFromUrl, showStartMenu } from './ui/startMenu.ts'
import { createBackdrop, shouldAnimate } from './ui/backdrop.ts'
import { showStory } from './ui/story.ts'
import { MenuMusic } from './render/music.ts'
import { shouldPlayStory } from './game/story.ts'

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
/** True when the menus may move: Detailed graphics on this device, and no request for reduced motion. */
const animate = shouldAnimate(device.save.device.graphics, window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
// The painted scene behind every screen before the game, until the map appears.
const backdrop = createBackdrop(gameElement, animate)
/** Keeps `d` as the device and writes it; `d` must be built from a fresh read (`freshDevice`). */
const keep = (d: Device): void => {
  device = saveDevice(localStore, d)
}
/** Applies `f` to the device as stored now and keeps the result, so no stale copy is written back. */
const change = (f: (d: Device) => Device): void => {
  device = changeDevice(localStore, device, f)
}
const cloud = createCloud(serviceUrl())
// Sync starts each change from the device as stored, so it keeps what another tab saved.
const sync = createSync(cloud, () => freshDevice(localStore, device), keep, Date.now)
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
  if (screenNow === 'skip' && !currentPlayer(device)) change((d) => choosePlayer(d, d.save.players[0]!.id))
  if (ask || !currentPlayer(device)) {
    await showPlayers(gameElement, () => device, {
      add: (name) => {
        const result = addPlayer(freshDevice(localStore, device), name, Date.now())
        if (!('error' in result)) keep(result)
        return 'error' in result ? result : device
      },
      join: async (code) => {
        const result = await joinWithCode(() => freshDevice(localStore, device), code, cloud, Date.now())
        if (typeof result === 'string') return result
        keep(result)
        return 'ok'
      },
      choose: (id) => change((d) => choosePlayer(d, id)),
    })
  }
  const id = device.save.current!
  // Sending waits for the pull, so this device's copy never overwrites a newer online one unmerged.
  const opened = sync.open(id).then(() => sync.prepare(id))
  await Promise.race([opened, new Promise((resolve) => setTimeout(resolve, PULL_WAIT_MS))])
}

// A free-play reload keeps whoever chose it; otherwise a shared device asks each time.
await pickPlayer(seed === null && startScreen(device.save) === 'pick')
let loaded = loadProgress(store)
/** A note about a saved game that couldn't be carried on, shown once on the menu. */
let droppedNote: string | null = null
// The menu theme, from the first click or key until the map appears.
const music = new MenuMusic(loaded.progress.settings.sound)

/** The current player's game in progress, or null; one that can't be carried on is cleared, with a note. */
function savedGame(): SavedGame | null {
  const me = currentPlayer(device)
  if (!me?.game) return null
  const game = decodeGame(me.game)
  if (!('error' in game)) return game
  keep(setGame(freshDevice(localStore, device), me.id, null, Date.now()))
  droppedNote = GAME_DROPPED_NOTE
  return null
}

/** True when nothing is saved, or the player agrees to replace what is (which clears it now). */
async function mayReplace(game: SavedGame | null): Promise<boolean> {
  if (!game) return true
  const what = game.start.kind === 'level' ? `level ${game.start.level}` : 'free play game'
  const replace = await confirmBox(gameElement, `Replace your saved ${what}?`, 'Replace', 'Keep it')
  if (replace) saveGame(null, 'end')
  return replace
}

/**
 * Keeps the game in progress for the current player (or clears it), writes
 * the device at once, and sends it to the save service when it is time.
 * Returns the note to show when storage is full.
 */
function saveGame(game: SavedGame | null, reason: SaveReason): string | null {
  const id = device.save.current
  if (!id) return null
  // A note from an earlier write is dropped, so only this write's problem is reported.
  keep({ ...setGame(freshDevice(localStore, device), id, game, Date.now()), note: null })
  // The page may be closing: send the save built at the last autosave, before returning.
  if (reason === 'leave') sync.leave(id)
  else void sync.push(id, reason).then(() => sync.prepare(id))
  return device.note === GAME_FULL_NOTE ? GAME_FULL_NOTE : null
}

/** The current player's panel on the rewards screen. */
function playerPanel(): PlayerPanel {
  const me = (): Player => currentPlayer(device)!
  const id = me().id
  return {
    get name() {
      return me().name
    },
    get code() {
      return me().code
    },
    status: () => sync.status(id),
    rename: (name) => {
      const result = renamePlayer(freshDevice(localStore, device), id, name, Date.now())
      if ('error' in result) return result.error
      keep(result)
      void sync.push(id, 'progress')
      return null
    },
    remove: async () => {
      keep(removePlayer(freshDevice(localStore, device), id))
      return true
    },
    deleteOnline: async () => {
      const result = await deleteOnline(cloud, () => freshDevice(localStore, device), id)
      if (result === 'offline') return 'offline'
      keep(result)
      return 'ok'
    },
    exportFile: () => exportPlayer(me()),
    importFile: (text) => {
      const file = importPlayer(text)
      if ('error' in file) return file.error
      // An import replaces, as the player confirmed; Graphics and Sound stay with the device.
      keep(updatePlayer(freshDevice(localStore, device), id, (p) => ({ ...p, progress: { ...file.progress, settings: { ...file.progress.settings, ...device.save.device } }, game: file.game, savedAt: Date.now(), dirty: true })))
      void sync.push(id, 'progress')
      return device.canSave ? null : 'It could not be saved in this browser.'
    },
  }
}

/** The setup that carries on `game`, or null when its level no longer exists. */
function resumeSetup(game: SavedGame): GameSetup | null {
  const start = game.start
  const common = { loaded, store, look: lookOf(loaded.progress), save: saveGame, resume: game, difficulty: start.difficulty }
  if (start.kind === 'free') return { ...common, kind: 'free', seed: start.seed }
  const level = levelByNumber(start.level)
  return level ? { ...common, kind: 'level', level } : null
}

/** Plays the opening story, then puts the launch picture back behind the menus. */
async function playStory(): Promise<void> {
  await showStory(gameElement, backdrop, animate)
  backdrop.show('rising')
  backdrop.dim(true)
}

let setup: GameSetup | null = null
if (seed !== null && freePlayAllowed(loaded.progress, !loaded.canSave)) {
  // A reload of the free play being saved carries it on; any other saved game is replaced only if the player agrees.
  const game = savedGame()
  if (game?.start.kind === 'free' && game.start.seed === seed) setup = resumeSetup(game)
  else if (await mayReplace(game)) {
    // Free play on a generated map, as before the campaign existed, in the player's chosen look.
    setup = { kind: 'free', seed, difficulty: difficultyFromUrl(search) ?? (await showStartMenu(gameElement)), loaded, store, look: lookOf(loaded.progress), save: saveGame }
  }
}
if (!setup) {
  let level = levelByNumber(startLevel(loaded.progress, levelFromUrl(search), !loaded.canSave) ?? 0)
  if (level && !(await mayReplace(savedGame()))) level = undefined
  /** The player the story last played for by itself, so a save that fails can't make it repeat. */
  let storyPlayedFor: string | null = null
  while (!level && !setup) {
    // Each new player sees the opening story once before the launch page, a player added with Switch player too.
    // The loop only runs when the address didn't pick the game.
    const me = device.save.current
    if (me && me !== storyPlayedFor && shouldPlayStory(loaded.progress, loaded.canSave, false)) {
      storyPlayedFor = me
      await playStory()
      if (saveMerged(store, markStorySeen(loaded.progress))) {
        loaded = loadProgress(store)
        void sync.push(me, 'progress')
      }
    }
    // Whoever is playing now (after a switch or the rewards screen) decides whether the theme plays.
    music.setSound(loaded.progress.settings.sound)
    const game = savedGame()
    const menuLoaded = droppedNote ? { ...loaded, note: droppedNote } : loaded
    droppedNote = null
    const choice = await showLevelMenu(gameElement, menuLoaded, currentPlayer(device)?.name ?? null, game)
    if (choice.kind === 'switchPlayer') {
      await pickPlayer(true)
      loaded = loadProgress(store)
    } else if (choice.kind === 'rewards') {
      loaded = await showRewards(gameElement, loaded, store, playerPanel(), (progress) => music.setSound(progress.settings.sound))
      if (!currentPlayer(device)) {
        // Removed from this device: someone else plays now.
        await pickPlayer(true)
        loaded = loadProgress(store)
      } else void sync.push(device.save.current!, 'progress')
    } else if (choice.kind === 'story') {
      await playStory()
    } else if (choice.kind === 'continue') {
      setup = game && resumeSetup(game)
    } else if (await mayReplace(game)) {
      if (choice.kind === 'level') level = choice.level
      else {
        // A new random map each time; the seed in the address lets the player share or replay it.
        window.location.search = `?seed=${1 + Math.floor(Math.random() * 999_999)}`
        await new Promise(() => {}) // the page is reloading
      }
    }
  }
  if (!setup && level) {
    const difficulty = difficultyFromUrl(search) ?? (await showStartMenu(gameElement))
    await showBriefing(gameElement, level, difficulty)
    setup = { kind: 'level', level, difficulty, loaded, store, look: lookOf(loaded.progress), save: saveGame }
  }
}

await music.fadeOut(800)
music.destroy()
backdrop.remove()
new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#1b1b1b',
  // RESIZE makes the canvas fill the window and follow its size.
  scale: { mode: Phaser.Scale.RESIZE },
  scene: [new MapScene(setup!)],
})
