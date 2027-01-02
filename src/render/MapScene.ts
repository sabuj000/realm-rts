/**
 * The map screen: draws the ground, buildings and units, scrolls the camera,
 * shows the minimap and the HUD, and turns mouse and keyboard input into
 * selections and orders.
 *
 * Rendering and input only: the world changes solely through commands handed
 * to the session.
 */
import Phaser from 'phaser'
import { ageProblemText, placementOrigin, placementProblemText, PROBLEM_TEXT, researchProblemText, rightClickOrder, trainProblem } from '../game/orders.ts'
import { createSession, type Session } from '../game/session.ts'
import type { Difficulty } from '../sim/difficulty.ts'
import { createLevelWorld, type Level } from '../sim/level.ts'
import { TICK_RATE } from '../sim/constants.ts'
import { resultView, showResult } from '../ui/result.ts'
import { levelOpen } from '../ui/levelMenu.ts'
import { CheatConsole } from '../ui/cheatConsole.ts'
import { canOpenConsole, cheatFor, cheatReply } from '../game/cheats.ts'
import { usedCheats } from '../sim/cheats.ts'
import { createFog, updateFog, type Fog } from '../game/fog.ts'
import { FogLayer } from './FogLayer.ts'
import { recordOf } from '../game/rewards.ts'
import { finishGame } from '../save/finish.ts'
import type { Look } from '../game/unlocks.ts'
import { paletteFor } from './colors.ts'
import { saveMerged, type Loaded, type Store } from '../save/progress.ts'
import { chooseSound } from '../ui/rewards.ts'
import { soundsBetween } from '../game/sounds.ts'
import { SoundPlayer } from './audio.ts'
import { buildingAt, isClick, pickAt, recallGroup, saveGroup, unitAt, unitsInBox, type ControlGroups } from '../game/selection.ts'
import { buildingStats, placementProblem, type BuildingKind } from '../sim/buildings.ts'
import { canAfford } from '../sim/economy.ts'
import type { ResearchId } from '../sim/research.ts'
import type { UnitKind } from '../sim/units.ts'
import { createWorld, type World } from '../sim/world.ts'
import { ageMessages, BUILD_KEYS, Hud, RESEARCH_KEYS, researchOffered, TRAIN_KEYS } from '../ui/hud.ts'
import { BuildingLayer } from './BuildingLayer.ts'
import { minimapToWorldPx, TILE_PX, worldPxToTile } from './coords.ts'
import { Minimap } from './Minimap.ts'
import { UnitLayer } from './UnitLayer.ts'
import { SpriteLayer } from './SpriteLayer.ts'
import { buildSprites, loadSprites, SHEETS } from './spriteAssets.ts'
import { GROUND_KEY, groundSource, PAINT_PX_PER_TILE, type GroundSource } from './ground/source.ts'
import { groundField, type GroundField } from './ground/model.ts'
import { createEffects, type Effects } from './effects/index.ts'
import { paintGround } from './ground/paint.ts'
import type { Terrain } from '../sim/terrain.ts'
import { fallbackGraphics } from './pose.ts'
import { buildingFrame } from './frames.ts'
import { MissionLayer } from './MissionLayer.ts'
import { goalHeadline } from '../game/objectives.ts'
import { settingsOf } from '../sim/difficulty.ts'
import { fogFrom, type SavedGame } from '../save/game.ts'
import { GAME_RULES_VERSION } from '../save/rules.ts'
import { loadGoalFolded, saveGoalFolded } from '../save/hudPrefs.ts'
import { createAutosave, type SaveReason } from '../game/autosave.ts'

/** Map size in tiles for the prototype. */
const MAP_TILES = 64

/** The texture key of a level's baked ground picture: one per picture, so a new level never shows the last one's. */
function groundKeyOf(source: { readonly url: string }): string {
  return `${GROUND_KEY}:${source.url}`
}
/** Camera scroll speed in pixels per second. */
const SCROLL_PX_PER_S = 600
/** The human player's number. */
const HUMAN = 0

/**
 * How the game in progress is kept: `save` is given it during play and on
 * leaving, and null when the level ends; it returns a line to show the
 * player (storage full), or null. `resume` is a saved game to carry on.
 */
export type GameSaving = { readonly save?: (game: SavedGame | null, reason: SaveReason) => string | null; readonly resume?: SavedGame }

/** What a game plays: free play on a generated map, or a campaign level; either at a difficulty. */
export type GameSetup = GameSaving & (
  /** `loaded` is the saved progress a result or a settings change is recorded into, and `store` where it is saved (null when the browser has none). */
  | { readonly kind: 'free'; readonly seed: number; readonly difficulty: Difficulty; readonly loaded: Loaded; readonly store: Store | null; readonly look: Look }
  | { readonly kind: 'level'; readonly level: Level; readonly difficulty: Difficulty; readonly loaded: Loaded; readonly store: Store | null; readonly look: Look })
const DRAG_BOX_COLOR = 0xffffff
/** Placement ghost colours: allowed and not allowed. */
const GHOST_OK = 0x22c55e
const GHOST_BAD = 0xef4444
/** Said once when Detailed graphics was chosen but its sprite sheets didn't load. */
export const FALLBACK_MESSAGE = "The detailed art couldn't load, so the game uses Simple graphics."
/** Said once when Detailed graphics was chosen but the browser draws without WebGL, which can't show team colours on sprites. */
export const NO_WEBGL_MESSAGE = "This browser draws without WebGL, so the game uses Simple graphics to show each side's colours."
/** The loading bar, in screen pixels. */
const LOAD_BAR = { width: 300, height: 8, back: 0x1f2937, fill: 0xeab308 } as const

/** Arrow keys plus W, S and D, read every frame for camera scrolling; A is attack-move. */
type ScrollKeys = {
  arrows: Phaser.Types.Input.Keyboard.CursorKeys
  wasd: Record<'W' | 'S' | 'D', Phaser.Input.Keyboard.Key>
}

/** Phaser scene for the playable map. */
export class MapScene extends Phaser.Scene {
  private readonly setup: GameSetup
  /** The level's flags and destination, drawn on the map. */
  private missionMarks!: MissionLayer
  /** True once the result screen is up, so it is shown only once. */
  private resultShown = false
  /** Saves the game in progress when it is time; null when the setup keeps no saves. */
  private autosave: ReturnType<typeof createAutosave> | null = null
  private session!: Session
  private hud!: Hud
  private keys!: ScrollKeys
  /** Simple graphics: the flat ground, buildings and units of 1.0. */
  private ground: BuildingLayer | null = null
  private units: UnitLayer | null = null
  /** Detailed graphics: the sprites. */
  private sprites: SpriteLayer | null = null
  /** True when a sprite file failed to load, so the game falls back to Simple graphics. */
  private loadFailed = false
  /** True when the level's baked ground picture failed to load: the ground is painted instead. */
  private groundFailed = false
  /** The building being placed, as a see-through sprite in Detailed graphics. */
  private ghostImage: Phaser.GameObjects.Image | null = null
  private cheatConsole!: CheatConsole
  private effects!: SoundPlayer
  /** Tracks, particles, mist and grading under Detailed graphics; null otherwise. */
  private battlefield: Effects | null = null
  /** Saved progress as it stands now: a result or a Sound change is recorded into it. */
  private loaded!: Loaded
  /** What the player has explored and sees; updated each frame, drawn only when it changes. */
  private fog!: Fog
  private fogLayer!: FogLayer
  private minimap!: Minimap
  private dragBox!: Phaser.GameObjects.Graphics
  private ghost!: Phaser.GameObjects.Graphics
  /** Selected units; empty while a building is selected. */
  private selected = new Set<number>()
  /** The selected building, if any; never set together with units. */
  private selectedBuilding: number | null = null
  /** The building being placed, while placement mode is on. */
  private placing: BuildingKind | null = null
  /** The world as of the last frame, to notice ages reached in between. */
  private lastWorld: World | null = null
  /** True while attack-move mode waits for a left-click on the map. */
  private attackMoving = false
  private groups: ControlGroups = new Map()
  /** Screen point where a left-button selection started, while the button is held. */
  private dragStart: { x: number; y: number } | null = null
  /** True while the left button is held on the minimap. */
  private steeringMinimap = false

  /** `setup` says what to play: free play from a seed, or a campaign level; the same setup gives the same game. */
  constructor(setup: GameSetup) {
    super({ key: 'map' })
    this.setup = setup
  }

  /** True when the game draws with WebGL, the only renderer that can tint sprites with team colours. */
  private canTint(): boolean {
    return this.game.renderer.type === Phaser.WEBGL
  }

  /** Loads the sprite sheets when Detailed graphics is chosen, with a loading bar meanwhile. */
  preload(): void {
    if (this.setup.look.graphics !== 'detailed' || !this.canTint()) return
    // The ground picture loads every match (each level has its own); sprite sheets only once.
    const ground = this.groundSourceFor(false)
    const groundKey = ground.kind === 'image' ? groundKeyOf(ground) : null
    if (groundKey && !this.textures.exists(groundKey)) this.load.image(groundKey, ground.kind === 'image' ? ground.url : '')
    // A failed ground picture only means painting the ground; anything else falls back to Simple graphics.
    this.load.on('loaderror', (file: { key: string }) => {
      if (file.key === groundKey) this.groundFailed = true
      else this.loadFailed = true
    })
    if (SHEETS.every((sheet) => this.textures.exists(sheet))) return
    const { width, height } = this.scale
    const bar = this.add.graphics()
    const drawBar = (progress: number): void => {
      const x = (width - LOAD_BAR.width) / 2
      const y = (height - LOAD_BAR.height) / 2
      bar.clear().fillStyle(LOAD_BAR.back).fillRect(x, y, LOAD_BAR.width, LOAD_BAR.height)
      bar.fillStyle(LOAD_BAR.fill).fillRect(x, y, LOAD_BAR.width * progress, LOAD_BAR.height)
    }
    drawBar(0)
    this.load.on('progress', drawBar)
    this.load.once('complete', () => bar.destroy())
    loadSprites(this)
  }

  /** Where this match's ground comes from; `failed` means the level's picture did not load. */
  private groundSourceFor(failed: boolean): GroundSource {
    return groundSource(this.setup.kind === 'level' ? { kind: 'level', levelNumber: this.setup.level.number } : { kind: 'free' }, failed)
  }

  /**
   * The texture key of this match's ground: the level's baked picture if it
   * loaded, otherwise a painting of `terrain` (through its ground `field`)
   * made now (free play, or a picture that failed), replacing the last
   * match's painting.
   */
  private groundTexture(terrain: Terrain, field: GroundField): string {
    const source = this.groundSourceFor(this.groundFailed)
    if (source.kind === 'image' && this.textures.exists(groundKeyOf(source))) return groundKeyOf(source)
    const key = `${GROUND_KEY}:paint`
    if (this.textures.exists(key)) this.textures.remove(key)
    // Painted at half a picture's resolution; the sprite layer stretches it over the map (see PAINT_PX_PER_TILE).
    const pixels = paintGround(field, PAINT_PX_PER_TILE)
    const canvas = document.createElement('canvas')
    canvas.width = terrain.width * PAINT_PX_PER_TILE
    canvas.height = terrain.height * PAINT_PX_PER_TILE
    canvas.getContext('2d')!.putImageData(new ImageData(pixels, canvas.width, canvas.height), 0, 0)
    this.textures.addCanvas(key, canvas)
    return key
  }

  /** Builds the session and everything on screen, and wires up input. */
  create(): void {
    const setup = this.setup
    this.session = createSession(setup.resume?.world ?? (setup.kind === 'level'
      ? createLevelWorld(setup.level, setup.difficulty)
      : createWorld({ seed: setup.seed, mapWidth: MAP_TILES, mapHeight: MAP_TILES, difficulty: setup.difficulty })))
    const terrain = this.session.world().terrain
    const palette = paletteFor(setup.look.banner)
    const chosen = setup.look.graphics
    const graphics = fallbackGraphics(chosen, this.loadFailed || (chosen === 'detailed' && this.canTint() && !buildSprites(this)), this.canTint())
    // The land's shape, colour and wetness, shared by the painted ground and the effects (mud, water glints).
    const field = graphics === 'detailed' ? groundField(terrain, setup.kind === 'level' ? setup.level.seed : setup.seed) : null
    if (field) this.sprites = new SpriteLayer(this, palette, setup.look.buildingStyle, this.groundTexture(terrain, field))
    else {
      this.ground = new BuildingLayer(this, palette, setup.look.buildingStyle) // seen by both the main camera and the minimap
      this.units = new UnitLayer(this, palette)
    }
    this.missionMarks = new MissionLayer(this, palette) // seen by both cameras, like the ground
    this.fog = setup.resume ? fogFrom(setup.resume) : createFog(this.session.world())
    this.fogLayer = new FogLayer(this) // seen by both cameras, so the minimap is fogged too
    this.fogLayer.draw(this.fog)
    this.ghost = this.add.graphics().setDepth(4)
    this.dragBox = this.add.graphics().setScrollFactor(0).setDepth(5)

    const main = this.cameras.main
    // Bounds stop the main view at the map's edges.
    main.setBounds(0, 0, terrain.width * TILE_PX, terrain.height * TILE_PX)
    // A level can put the player anywhere; start the view on their first building.
    const home = this.session.world().buildings.find((b) => b.owner === HUMAN)
    if (setup.resume) main.centerOn(setup.resume.camera.x, setup.resume.camera.y)
    else if (setup.kind === 'level' && home) main.centerOn((home.x + 1.5) * TILE_PX, (home.y + 1.5) * TILE_PX)
    this.minimap = new Minimap(this, terrain)
    // Each camera draws only its own overlays.
    main.ignore([this.minimap.viewOutline])
    this.minimap.camera.ignore([this.dragBox, this.ghost, this.minimap.frame])
    if (this.sprites) {
      main.ignore([this.sprites.onMinimap, this.sprites.minimapTiles])
      this.minimap.camera.ignore(this.sprites.layer)
      this.minimap.camera.ignore(this.sprites.overlay)
      this.ghostImage = this.add.image(0, 0, 'buildings', buildingFrame('house', 'plain', 'built')).setDepth(4).setAlpha(0.5).setVisible(false)
      this.minimap.camera.ignore(this.ghostImage)
    }
    if (this.units && this.ground) {
      main.ignore(this.units.onMinimap)
      this.minimap.camera.ignore([this.units.onMap, this.ground.labels])
    }
    this.scale.on('resize', (size: Phaser.Structs.Size) => this.minimap.layout(size.width, size.height))
    // With ?debug=1, browser checks can reach the scene and count ground redraws; nothing is exposed otherwise.
    if (new URLSearchParams(window.location.search).get('debug') === '1') {
      const layer = (): { groundDraws: number } => (this.sprites ?? this.ground)!
      const effects = (): unknown => this.battlefield?.debug ?? null
      Object.assign(window, { __realm: { scene: this, sprites: this.sprites, get groundDraws() { return layer().groundDraws }, get effects() { return effects() } } })
    }

    const parent = this.game.canvas.parentElement
    if (!parent) throw new Error('The game canvas has no parent element')
    this.hud = new Hud(parent, {
      build: (kind) => this.startPlacing(kind),
      train: (kind) => this.train(kind),
      research: (id) => this.research(id),
      cancelTrain: (index) => {
        if (this.selectedBuilding !== null) this.session.issue({ type: 'cancelTrain', player: HUMAN, buildingId: this.selectedBuilding, index })
      },
      toggleSound: () => this.toggleSound(),
      goalFolded: (folded) => saveGoalFolded(this.setup.store, folded),
    }, setup.kind === 'level' ? { headline: goalHeadline(setup.level.goal), hint: setup.level.hint, hints: settingsOf(setup.difficulty).hints, folded: loadGoalFolded(setup.store) } : null)
    // Why progress won't be saved (blocked storage, or a newer version's save), said once at the start.
    if (setup.kind === 'level' && setup.loaded.note) this.hud.showMessage(setup.loaded.note)
    if (graphics !== chosen) this.hud.showMessage(this.canTint() ? FALLBACK_MESSAGE : NO_WEBGL_MESSAGE)
    this.loaded = setup.loaded
    this.effects = new SoundPlayer(setup.look.sound === 'on')
    this.hud.showSound(setup.look.sound === 'on')
    this.startAutosave()
    if (field && this.sprites) {
      // The effects start once the map has been drawn, so the first frame (and the ground in it) comes sooner.
      const sprites = this.sprites
      const startEffects = (): void => {
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        const battlefield = createEffects(this, { width: terrain.width * TILE_PX, height: terrain.height * TILE_PX, field, graphics, reducedMotion, minimap: this.minimap.camera })
        this.battlefield = battlefield
        if (battlefield) sprites.onUnitPlaced = (id, x, y, visible) => battlefield.unitMoved(id, x, y, visible, this.time.now)
      }
      this.game.events.once(Phaser.Core.Events.POST_RENDER, startEffects)
      // A match left before its first frame never starts them.
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.game.events.off(Phaser.Core.Events.POST_RENDER, startEffects))
    }
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.battlefield?.destroy()
      this.battlefield = null
      this.hud.destroy()
      this.effects.destroy()
      this.cheatConsole.destroy()
    })

    const keyboard = this.input.keyboard
    if (!keyboard) throw new Error('Keyboard input is not available')
    this.keys = { arrows: keyboard.createCursorKeys(), wasd: keyboard.addKeys('W,S,D') as ScrollKeys['wasd'] }
    keyboard.on('keydown', (event: KeyboardEvent) => this.onKey(event))
    this.cheatConsole = new CheatConsole(parent, (typed) => this.enterCode(typed), () => {
      keyboard.enabled = true
      keyboard.resetKeys() // a key held when the console opened would otherwise stay down
    })

    this.input.mouse?.disableContextMenu() // right-click gives orders, not the browser menu
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onPointerDown(p))
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.onPointerMove(p))
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => this.onPointerUp(p))
    // Phaser reports a release outside the page as a separate event; without it a drag would never end.
    this.input.on('pointerupoutside', (p: Phaser.Input.Pointer) => this.onPointerUp(p))
  }

  /** Runs every frame: advances the game, scrolls the camera and redraws what moves. */
  update(_time: number, delta: number): void {
    const ticks = this.session.update(delta)

    const { arrows, wasd } = this.keys
    // A is the attack-move key, so it never scrolls: a key that scrolls or arms an army depending on the selection invites misclicks.
    const dx = Number(arrows.right.isDown || wasd.D.isDown) - Number(arrows.left.isDown)
    const dy = Number(arrows.down.isDown || wasd.S.isDown) - Number(arrows.up.isDown || wasd.W.isDown)
    const distance = (SCROLL_PX_PER_S * delta) / 1000
    this.cameras.main.scrollX += dx * distance
    this.cameras.main.scrollY += dy * distance

    const world = this.session.world()
    const previous = this.lastWorld
    this.showResultOnce(world)
    this.autosave?.tick(Date.now())
    if (this.lastWorld) for (const text of ageMessages(this.lastWorld, world)) this.hud.showMessage(text)
    this.lastWorld = world
    // Units and buildings can disappear (a farm runs out); keep only what still exists.
    if (this.selectedBuilding !== null && !world.buildings.some((b) => b.id === this.selectedBuilding)) this.selectedBuilding = null
    if ([...this.selected].some((id) => !world.units.some((u) => u.id === id))) {
      this.selected = new Set(world.units.filter((u) => this.selected.has(u.id)).map((u) => u.id)) // drop the dead
    }
    if (this.attackMoving && this.selected.size === 0) this.setAttackMoving(false)
    this.ground?.draw(world, this.selectedBuilding)
    this.missionMarks.draw(world)
    // Sight only changes when the world does, so frames between ticks skip the fog.
    if (ticks > 0 && updateFog(this.fog, world)) this.fogLayer.draw(this.fog)
    if (previous && previous !== world) for (const id of soundsBetween(previous, world, this.fog)) this.effects.play(id)
    this.units?.draw(this.session.previousWorld(), world, this.session.alpha(), this.selected, this.fog)
    this.sprites?.draw(this.session.previousWorld(), world, this.session.alpha(), this.selected, this.selectedBuilding, this.fog, this.time.now)
    this.battlefield?.frame(previous ?? world, world, this.fog, delta, this.time.now)
    this.drawGhost()
    this.minimap.drawView(this.cameras.main)
    this.hud.update({ world, player: HUMAN, selectedUnits: this.selected, selectedBuilding: this.selectedBuilding, placing: this.placing, cheated: usedCheats(world, HUMAN).length > 0 })
  }

  /** The tile coordinates (fractional) under a screen point. */
  private tileAt(x: number, y: number): { x: number; y: number } {
    return worldPxToTile(this.cameras.main.getWorldPoint(x, y))
  }

  /** The selected units that are the human's workers. */
  private selectedWorkers(): number[] {
    return this.session.world().units.filter((u) => this.selected.has(u.id) && u.owner === HUMAN && u.kind === 'worker').map((u) => u.id)
  }

  /** Turns on placement mode for `kind`, if workers are selected and the player can pay. */
  private startPlacing(kind: BuildingKind): void {
    if (this.selectedWorkers().length === 0) return
    const player = this.session.world().players[HUMAN]
    const needs = buildingStats(kind).age
    if (player && player.age < needs) {
      this.problem(ageProblemText(needs))
      return
    }
    if (!player || !canAfford(player.stock, buildingStats(kind).cost)) {
      this.problem(PROBLEM_TEXT.cost)
      return
    }
    this.placing = kind
  }

  /** Draws the placement ghost under the pointer: green where the building may go, red where not. */
  private drawGhost(): void {
    this.ghost.clear()
    this.ghostImage?.setVisible(false)
    const p = this.input.activePointer
    if (!this.placing || this.minimap.contains(p.x, p.y)) return
    const at = placementOrigin(this.placing, this.tileAt(p.x, p.y))
    const size = buildingStats(this.placing).size * TILE_PX
    const ok = placementProblemText(this.session.world(), HUMAN, this.placing, at.x, at.y, this.fog) === null
    const color = ok ? GHOST_OK : GHOST_BAD
    if (this.ghostImage) {
      // The building itself, see-through; the outline below still marks its exact footprint.
      const style = this.placing === 'raiderCamp' ? 'plain' : this.setup.look.buildingStyle
      this.ghostImage.setFrame(buildingFrame(this.placing, style, 'built')).setPosition(at.x * TILE_PX + size / 2, at.y * TILE_PX + size).setVisible(true)
      if (ok) this.ghostImage.clearTint()
      else this.ghostImage.setTint(GHOST_BAD)
    } else this.ghost.fillStyle(color, 0.35).fillRect(at.x * TILE_PX, at.y * TILE_PX, size, size)
    this.ghost.lineStyle(2, color, 0.9).strokeRect(at.x * TILE_PX, at.y * TILE_PX, size, size)
  }

  /** Places the building being placed at the pointer, or shows why it can't go there. Shift keeps placing. */
  private place(p: Phaser.Input.Pointer): void {
    const kind = this.placing!
    const at = placementOrigin(kind, this.tileAt(p.x, p.y))
    const problem = placementProblemText(this.session.world(), HUMAN, kind, at.x, at.y, this.fog)
    if (problem) {
      this.problem(problem)
      return
    }
    // A unit hidden by the fog can still block the spot; say so without saying whose.
    if (placementProblem(this.session.world(), HUMAN, kind, at.x, at.y) !== null) {
      this.problem("Can't build there right now.")
      return
    }
    this.session.issue({ type: 'build', player: HUMAN, kind, x: at.x, y: at.y, workerIds: this.selectedWorkers() })
    const shift = (p.event as MouseEvent | undefined)?.shiftKey ?? false
    if (!shift) this.placing = null
  }

  /** Queues a `kind` unit at the selected building, or shows why it can't. */
  private train(kind: UnitKind): void {
    if (this.selectedBuilding === null) return
    const problem = trainProblem(this.session.world(), HUMAN, this.selectedBuilding, kind)
    if (problem) this.problem(problem)
    else this.session.issue({ type: 'train', player: HUMAN, buildingId: this.selectedBuilding, kind })
  }

  /** Queues research `id` at the selected building, or shows why it can't. */
  private research(id: ResearchId): void {
    if (this.selectedBuilding === null) return
    const problem = researchProblemText(this.session.world(), HUMAN, this.selectedBuilding, id)
    if (problem) this.problem(problem)
    else this.session.issue({ type: 'research', player: HUMAN, buildingId: this.selectedBuilding, research: id })
  }

  /** Turns attack-move mode on or off, with a crosshair cursor while it is on. */
  private setAttackMoving(on: boolean): void {
    this.attackMoving = on
    this.input.setDefaultCursor(on ? 'crosshair' : '')
  }

  /**
   * Left button: place a building, or start steering the minimap or a
   * selection, or give an attack-move in attack-move mode. Right button:
   * cancel placement or attack-move mode, or order the selected units.
   */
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
      if (this.placing) {
        this.placing = null
        return
      }
      if (this.attackMoving) {
        this.setAttackMoving(false)
        return
      }
      const order = rightClickOrder(this.session.world(), HUMAN, [...this.selected], this.tileAt(p.x, p.y), this.fog)
      if (order) {
        this.session.issue(order)
        this.effects.play('order')
      }
      return
    }
    if (!p.leftButtonDown()) return
    if (this.attackMoving) {
      const target = this.tileAt(p.x, p.y)
      this.session.issue({ type: 'attackMove', player: HUMAN, unitIds: [...this.selected], target })
      this.effects.play('order')
      this.setAttackMoving(false)
      return
    }
    if (this.placing) this.place(p)
    else this.dragStart = { x: p.x, y: p.y }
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

  /**
   * Finishes a click or box selection when the left button is released. A
   * click picks a unit, or else a building; a box picks units only. Shift adds
   * units to the current selection.
   */
  private onPointerUp(p: Phaser.Input.Pointer): void {
    // Only the left button ends steering or a selection; releasing the right button mid-drag must not.
    if (p.button !== 0) return
    this.steeringMinimap = false
    if (!this.dragStart) return
    const start = this.dragStart
    this.dragStart = null
    this.dragBox.clear()

    const world = this.session.world()
    let picked: number[]
    let building: number | null = null
    if (isClick(start, p)) {
      const point = this.tileAt(p.x, p.y)
      if (this.sprites) {
        // Pictures rise above their tiles, so a click picks what is drawn there.
        const hit = pickAt(this.sprites.pickables, HUMAN, point)
        picked = hit && 'unit' in hit ? [hit.unit] : []
        if (hit && 'building' in hit) building = hit.building
      } else {
        const id = unitAt(world.units, HUMAN, point)
        picked = id === null ? [] : [id]
        if (id === null) building = buildingAt(world.buildings, HUMAN, point)
      }
    } else {
      const a = this.tileAt(start.x, start.y)
      const b = this.tileAt(p.x, p.y)
      picked = unitsInBox(world.units, HUMAN, { x1: a.x, y1: a.y, x2: b.x, y2: b.y })
    }
    const shift = (p.event as MouseEvent | undefined)?.shiftKey ?? false
    if (building !== null) {
      this.selected = new Set()
      this.selectedBuilding = building
      this.effects.play('select')
      return
    }
    this.selectedBuilding = null
    this.selected = new Set(shift ? [...this.selected, ...picked] : picked)
    if (picked.length > 0) this.effects.play('select')
  }

  /** Says why an order can't be carried out, with the error sound. */
  private problem(text: string): void {
    this.hud.showMessage(text)
    this.effects.play('error')
  }

  /** Switches sound on or off, for this game and in saved progress. */
  private toggleSound(): void {
    const on = this.loaded.progress.settings.sound !== 'on'
    const progress = chooseSound(this.loaded.progress, on ? 'on' : 'off')
    const written = this.loaded.canSave ? saveMerged(this.setup.store, progress) : null
    this.loaded = { ...this.loaded, progress: written ?? progress }
    this.effects.setEnabled(on)
    this.hud.showSound(on)
  }

  /** Uses the code `typed` in the console, if it is one, and says what happened. */
  private enterCode(typed: string): void {
    if (typed.trim() === '') return
    const world = this.session.world()
    const id = cheatFor(typed)
    if (id) this.session.issue({ type: 'cheat', player: HUMAN, cheat: id })
    this.hud.showMessage(cheatReply(world, id))
    this.effects.play(id ? 'cheat' : 'error')
  }

  /**
   * Keyboard commands:
   * - With workers selected, H, F, L, M, B, R, G, T and K start placing a building.
   * - With a building selected, Q, E and R train its first, second and third unit kind,
   *   and Z, X and C start the research its panel lists first, second and third.
   * - With units selected, A starts attack-move: the next left-click on the map gives it.
   * - Ctrl+1–9 or Alt+1–9 saves the selection as a group, and 1–9 selects a
   *   group. Alt is offered because some browsers on Windows keep Ctrl+number
   *   for switching tabs.
   * - Escape cancels placement or attack-move mode, or else clears the selection.
   * - I opens or closes the level's hint, where the difficulty gives hints on request.
   */
  private onKey(event: KeyboardEvent): void {
    const plainKey = !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey
    if ((event.code === 'Enter' || event.code === 'NumpadEnter') && plainKey) {
      // A held Enter repeats; only the first press opens the console, so holding it can't toggle it.
      if (event.repeat || !canOpenConsole(this.session.world())) return
      // Off while typing: no shortcuts, and arrows and WASD don't scroll. Keys held now are let go, so a held arrow stops scrolling.
      this.input.keyboard!.enabled = false
      this.input.keyboard!.resetKeys()
      this.cheatConsole.open()
      return
    }
    if (event.code === 'Escape') {
      if (this.placing) this.placing = null
      else if (this.attackMoving) this.setAttackMoving(false)
      else {
        this.selected = new Set()
        this.selectedBuilding = null
      }
      return
    }
    const plain = !event.ctrlKey && !event.altKey && !event.metaKey
    if (event.code === 'KeyI' && plain) {
      this.hud.toggleHint()
      return
    }
    if (event.code === 'KeyO' && plain) {
      this.hud.toggleGoal()
      return
    }
    if (plain && this.selectedBuilding !== null) {
      const i = TRAIN_KEYS.findIndex((k) => k.code === event.code)
      const b = this.session.world().buildings.find((x) => x.id === this.selectedBuilding)
      const kind = b ? buildingStats(b.kind).trains[i] : undefined
      if (i >= 0 && kind) {
        this.train(kind)
        return
      }
      const r = RESEARCH_KEYS.findIndex((k) => k.code === event.code)
      const id = b && r >= 0 ? researchOffered(this.session.world(), HUMAN, b.kind)[r] : undefined
      if (id) {
        this.research(id)
        return
      }
    }
    const build = BUILD_KEYS.find((k) => k.code === event.code)
    if (build && plain) {
      this.startPlacing(build.kind)
      return
    }
    if (event.code === 'KeyA' && plain && this.selected.size > 0) {
      this.placing = null
      this.setAttackMoving(true)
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
      this.selectedBuilding = null
    }
  }

  /** Puts up the result screen the first time a level's mission is settled. */
  private showResultOnce(world: World): void {
    const mission = world.mission
    const setup = this.setup
    if (this.resultShown || setup.kind !== 'level' || !mission || mission.outcome === 'playing') return
    this.resultShown = true
    this.cheatConsole.close() // the result screen takes the keyboard; a console left open would sit on top of it
    const record = recordOf(world, setup.level.number, setup.difficulty)
    const done = finishGame(this.loaded, setup.store, setup.level, record)
    this.autosave?.end() // after the result is recorded, so the upload carries it
    // Only a save that should have worked is worth a line; a read-only or blocked save was explained at the start.
    const saveFailed = !done.saved && this.loaded.canSave && done.loaded.progress !== this.loaded.progress
    this.loaded = done.loaded
    const parent = this.game.canvas.parentElement
    const nextOpen = levelOpen(done.loaded.progress, setup.level.number + 1, !done.loaded.canSave)
    if (parent) showResult(parent, setup.level, setup.difficulty, mission, TICK_RATE, resultView(setup.level, record, done.stars, done.news, saveFailed), nextOpen)
  }

  /** The game as it stands, to carry on later. */
  private snapshot(): SavedGame {
    const setup = this.setup
    const centre = this.cameras.main.midPoint
    return {
      rules: GAME_RULES_VERSION,
      start: setup.kind === 'level' ? { kind: 'level', level: setup.level.number, difficulty: setup.difficulty } : { kind: 'free', seed: setup.seed, difficulty: setup.difficulty },
      world: this.session.world(),
      explored: this.fog.explored,
      visible: this.fog.visible,
      clearSkies: this.fog.clear,
      camera: { x: centre.x, y: centre.y },
      savedAt: Date.now(),
    }
  }

  /**
   * Saves the game every 30 s, and at once when the page is hidden or
   * closed (a phone can be put away mid-level), if the setup keeps saves.
   */
  private startAutosave(): void {
    const save = this.setup.save
    if (!save) return
    let told = false
    const autosave = createAutosave((game, reason) => {
      const note = save(game, reason)
      if (note && !told) this.hud.showMessage(note)
      told ||= note !== null
    }, () => this.snapshot(), Date.now)
    this.autosave = autosave
    const onHide = (): void => {
      if (document.visibilityState === 'hidden') autosave.leave()
    }
    const onLeave = (): void => autosave.leave()
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', onLeave)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', onLeave)
    })
  }

  /** Centres the main view on the map point under a pointer on the minimap. */
  private centreOnMinimapPoint(p: Phaser.Input.Pointer): void {
    const terrain = this.session.world().terrain
    const point = minimapToWorldPx({ x: p.x, y: p.y }, this.minimap.bounds, terrain)
    this.cameras.main.centerOn(point.x, point.y)
  }
}
