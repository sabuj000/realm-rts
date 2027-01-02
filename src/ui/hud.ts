/**
 * The heads-up display: a DOM overlay over the game canvas with the resource
 * bar, the command panel for the selection, and a message line.
 *
 * Plain DOM rather than Phaser, so buttons get keyboard focus, tooltips and
 * text rendering from the browser. It only reads the world and reports button
 * presses; the scene turns those into commands.
 */
import { ageProblemText, researchProblemText, trainProblem, PROBLEM_TEXT } from '../game/orders.ts'
import { buildingStats, isComplete, population, populationCap, type BuildingKind, type QueueItem } from '../sim/buildings.ts'
import { AGE_NAMES, RESEARCH_IDS, researchStats, type ResearchId } from '../sim/research.ts'
import { canAfford, RESOURCE_KINDS, type Cost } from '../sim/economy.ts'
import { TICK_RATE } from '../sim/constants.ts'
import { nextRaidTick } from '../sim/raids.ts'
import { statsOf, type UnitKind } from '../sim/units.ts'
import type { World } from '../sim/world.ts'
import { DIFFICULTY_TEXT } from './startMenu.ts'
import { BUILDING_NAMES } from '../game/names.ts'
import { goalProgress } from '../game/objectives.ts'

export { BUILDING_NAMES }

/** How long an error message stays on screen. */
const MESSAGE_MS = 3000


/** Buildings workers can place, with their hotkeys (matched against `KeyboardEvent.code`). */
export const BUILD_KEYS: readonly { kind: BuildingKind; key: string; code: string }[] = [
  { kind: 'house', key: 'H', code: 'KeyH' },
  { kind: 'farm', key: 'F', code: 'KeyF' },
  { kind: 'lumberCamp', key: 'L', code: 'KeyL' },
  { kind: 'mine', key: 'M', code: 'KeyM' },
  { kind: 'barracks', key: 'B', code: 'KeyB' },
  { kind: 'archeryRange', key: 'R', code: 'KeyR' },
  { kind: 'stable', key: 'G', code: 'KeyG' },
  { kind: 'tower', key: 'T', code: 'KeyT' },
  { kind: 'workshop', key: 'K', code: 'KeyK' },
]

/** Hotkeys for a selected building's research buttons, in the order `researchOffered` gives. */
export const RESEARCH_KEYS: readonly { key: string; code: string }[] = [
  { key: 'Z', code: 'KeyZ' },
  { key: 'X', code: 'KeyX' },
  { key: 'C', code: 'KeyC' },
]

/** The research a `kind` building offers `player` now: those done there that the player hasn't finished, in data order. */
export function researchOffered(world: World, player: number, kind: BuildingKind): ResearchId[] {
  const done = world.players[player]?.researched ?? []
  return RESEARCH_IDS.filter((id) => researchStats(id).at === kind && !done.includes(id))
}

/** The name of the difficulty the game is played at, shown on every level and in free play. */
export function difficultyText(world: World): string {
  return DIFFICULTY_TEXT[world.difficulty].name
}

/** The player's age for the HUD bar, e.g. "Settlement age". */
export function ageText(world: World, player: number): string {
  return `${AGE_NAMES[world.players[player]?.age ?? 0]} age`
}

/** Messages for every player whose age rose between `before` and `after`: player 0 is "you", the others "your rival". */
export function ageMessages(before: World, after: World): string[] {
  const out: string[] = []
  after.players.forEach((p, i) => {
    const was = before.players[i]?.age ?? 0
    if (p.age > was) out.push(`${i === 0 ? 'You' : 'Your rival'} reached the ${AGE_NAMES[p.age]} age`)
  })
  return out
}

/** Hotkeys for a selected building's train buttons, in the order of its `trains` list. */
export const TRAIN_KEYS: readonly { key: string; code: string }[] = [
  { key: 'Q', code: 'KeyQ' },
  { key: 'E', code: 'KeyE' },
  { key: 'R', code: 'KeyR' },
]

/** Display names of unit types. */
export const UNIT_NAMES: Readonly<Record<UnitKind, string>> = {
  worker: 'Worker',
  spearman: 'Spearman',
  swordsman: 'Swordsman',
  archer: 'Archer',
  cavalry: 'Cavalry',
  healer: 'Healer',
  siegeRam: 'Siege ram',
  caravan: 'Caravan',
}

/** Unit type names for a count of more than one, in lower case. */
const UNIT_PLURALS: Readonly<Record<UnitKind, string>> = {
  worker: 'workers',
  spearman: 'spearmen',
  swordsman: 'swordsmen',
  archer: 'archers',
  cavalry: 'cavalry',
  healer: 'healers',
  siegeRam: 'siege rams',
  caravan: 'caravans',
}

/** What the HUD shows: the world and the interface state around it. */
export type HudView = {
  readonly world: World
  readonly player: number
  readonly selectedUnits: ReadonlySet<number>
  readonly selectedBuilding: number | null
  /** The building being placed, if placement mode is on. */
  readonly placing: BuildingKind | null
  /** True once the player used a cheat code: the HUD shows a "Cheats on" badge. */
  readonly cheated: boolean
}

/** When a level's hint is shown, from the difficulty's settings. */
export type HintMode = 'always' | 'onRequest' | 'never'

/** The goal panel's fixed parts: the goal's headline, its hint, when the hint shows, and whether the panel starts folded. Null in free play. */
export type HudGoal = { readonly headline: string; readonly hint: string; readonly hints: HintMode; readonly folded: boolean } | null

/**
 * Whether the goal panel has a hint button, and whether the hint shows, given
 * whether the player pressed it: a beginner's hint starts shown and a
 * medium player's starts hidden, and the button turns either the other way.
 */
export function hintState(hints: HintMode, toggled: boolean): { button: boolean; shown: boolean } {
  const shown = hints === 'always' ? !toggled : hints === 'onRequest' && toggled
  return { button: hints !== 'never', shown }
}

/** What the HUD's buttons do; the scene supplies these. */
export type HudActions = {
  build(kind: BuildingKind): void
  train(kind: UnitKind): void
  research(id: ResearchId): void
  cancelTrain(index: number): void
  /** The Sound button was pressed. */
  toggleSound(): void
  /** The goal panel was folded (true) or opened (false), to remember for the next match. */
  goalFolded(folded: boolean): void
}

/** A cost as text, e.g. "30 wood" or "300 wood, 200 stone". */
export function costText(cost: Cost): string {
  return RESOURCE_KINDS.filter((k) => (cost[k] ?? 0) > 0).map((k) => `${cost[k]} ${k}`).join(', ')
}

/** The raid line for the HUD bar: time to the next raid as m:ss, or null when no raider camp stands. */
export function raidText(world: World): string | null {
  const next = nextRaidTick(world)
  if (next === null) return null
  const seconds = Math.ceil((next - world.tick) / TICK_RATE)
  return `Next raid ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/** A queue entry's display name, cost and full time in ticks, for a unit or a research alike. */
function queueItemInfo(item: QueueItem): { name: string; cost: Cost; ticks: number } {
  if ('research' in item) {
    const r = researchStats(item.research)
    return { name: r.name, cost: r.cost, ticks: r.researchTicks }
  }
  const s = statsOf(item.kind)
  return { name: UNIT_NAMES[item.kind], cost: s.cost, ticks: s.trainTicks }
}

/** Creates an element with a class and optional text. */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  // Let go of focus after a click, so Space or Enter later doesn't press the button again (and spend again).
  if (node instanceof HTMLButtonElement) node.addEventListener('click', () => node.blur())
  node.className = className
  node.textContent = text
  return node
}

/** The HUD overlay. Create it once; call `update` every frame. */
export class Hud {
  private readonly root: HTMLDivElement
  private readonly stock = new Map<string, HTMLElement>()
  private readonly pop: HTMLElement
  private readonly tick: HTMLElement
  private readonly raid: HTMLElement
  private readonly difficulty: HTMLElement
  private readonly age: HTMLElement
  private readonly cheats: HTMLElement
  private readonly panel: HTMLDivElement
  private readonly message: HTMLDivElement
  /** The goal panel's progress line and hint, in a level; null in free play. */
  private readonly goal: { readonly box: HTMLElement; readonly fold: HTMLButtonElement; readonly progress: HTMLElement; readonly hint: HTMLElement; readonly mode: HintMode } | null
  private hintToggled = false
  private goalFoldedNow = false
  private readonly actions: HudActions
  /** Describes what the panel was built for; it is rebuilt only when this changes. */
  private panelKey = ''
  /** Updates the panel's changing parts (enabled buttons, progress) each frame. */
  private refreshPanel: (view: HudView) => void = () => {}
  /** The Sound on/off button in the bar. */
  private readonly sound: HTMLButtonElement
  private messageTimer: ReturnType<typeof setTimeout> | undefined

  /** Adds the HUD to `parent`, which must be positioned (it is laid over it); `goal` adds the goal panel in a level. */
  constructor(parent: HTMLElement, actions: HudActions, goal: HudGoal = null) {
    this.actions = actions
    this.root = el('div', 'hud')
    // Clicks and right-clicks on the HUD are for the HUD only, never the map or the browser menu.
    this.root.addEventListener('pointerdown', (e) => e.stopPropagation())
    this.root.addEventListener('contextmenu', (e) => e.preventDefault())

    const bar = el('div', 'hud-bar')
    for (const kind of RESOURCE_KINDS) {
      const value = el('b', '')
      const item = el('span', '', `${kind[0]!.toUpperCase()}${kind.slice(1)} `)
      item.append(value)
      bar.append(item)
      this.stock.set(kind, value)
    }
    const popItem = el('span', '', 'Population ')
    this.pop = el('b', '')
    popItem.append(this.pop)
    this.raid = el('span', 'hud-raid')
    this.difficulty = el('span', 'hud-difficulty')
    this.age = el('span', 'hud-age')
    this.tick = el('span', 'hud-tick')
    this.cheats = el('span', 'hud-cheats', 'Cheats on')
    this.cheats.title = 'Cheats are on: this game earns no stars or rewards'
    this.cheats.hidden = true
    this.sound = el('button', 'hud-sound', 'Sound on')
    this.sound.type = 'button'
    this.sound.addEventListener('click', () => this.actions.toggleSound())
    bar.append(popItem, this.raid, this.difficulty, this.age, this.cheats, this.tick, this.sound)

    this.panel = el('div', 'hud-panel')
    this.message = el('div', 'hud-message')
    this.message.setAttribute('role', 'status') // read out by screen readers
    // The bar, the goal and the message stack in one column, so each starts below the one above however many rows it wraps to.
    const top = el('div', 'hud-top')
    top.append(bar)
    this.root.append(top, this.panel)
    this.goal = null
    if (goal) {
      const box = el('div', 'hud-goal')
      const progress = el('div', 'hud-goal-progress')
      const hint = el('div', 'hud-goal-hint', goal.hint)
      // The title row carries the fold button, so a folded panel keeps just the goal and its progress.
      const head = el('div', 'hud-goal-head')
      const fold = el('button', 'hud-fold-button')
      fold.type = 'button'
      fold.addEventListener('click', () => this.toggleGoal())
      head.append(el('div', 'hud-goal-title', goal.headline), fold)
      box.append(head, progress, hint)
      if (hintState(goal.hints, false).button) {
        const button = el('button', 'hud-hint-button', 'Hint (I)')
        button.type = 'button'
        button.addEventListener('click', () => this.toggleHint())
        box.append(button)
      }
      this.goal = { box, fold, progress, hint, mode: goal.hints }
      top.append(box)
      this.showHint()
      this.showFold(goal.folded)
    }
    top.append(this.message)
    parent.append(this.root)
  }

  /** Shows or hides the hint, where the difficulty has hints; opens a folded panel to show it. */
  toggleHint(): void {
    if (!this.goal || !hintState(this.goal.mode, false).button) return
    // On a folded panel the hint is out of sight, so I always brings it back: open the panel with the hint shown.
    if (this.goalFoldedNow) {
      if (!hintState(this.goal.mode, this.hintToggled).shown) this.hintToggled = !this.hintToggled
      this.showHint()
      this.toggleGoal()
      return
    }
    this.hintToggled = !this.hintToggled
    this.showHint()
  }

  /** Folds the goal panel to its goal and progress, or opens it again, and remembers the choice. */
  toggleGoal(): void {
    if (!this.goal) return
    this.showFold(!this.goalFoldedNow)
    this.actions.goalFolded(this.goalFoldedNow)
  }

  /** Shows or hides the hint line by the hint rules. */
  private showHint(): void {
    if (this.goal) this.goal.hint.hidden = !hintState(this.goal.mode, this.hintToggled).shown
  }

  /** Draws the goal panel folded or open. */
  private showFold(folded: boolean): void {
    if (!this.goal) return
    this.goalFoldedNow = folded
    this.goal.box.classList.toggle('folded', folded)
    this.goal.fold.textContent = folded ? '+' : '−'
    const label = folded ? 'Open the goal panel (O)' : 'Fold the goal panel (O)'
    this.goal.fold.title = label
    this.goal.fold.setAttribute('aria-label', label)
    this.goal.fold.setAttribute('aria-expanded', String(!folded))
  }

  /** Redraws the HUD for `view`. Cheap when little has changed. */
  update(view: HudView): void {
    const { world, player } = view
    const stock = world.players[player]?.stock
    for (const kind of RESOURCE_KINDS) setText(this.stock.get(kind)!, String(stock?.[kind] ?? 0))
    setText(this.pop, `${population(world, player)} / ${populationCap(world, player)}`)
    const raid = raidText(world)
    this.raid.hidden = raid === null
    setText(this.raid, raid ?? '')
    setText(this.difficulty, difficultyText(world))
    setText(this.age, ageText(world, player))
    setText(this.tick, `tick ${world.tick}`)
    this.cheats.hidden = !view.cheated
    if (this.goal) setText(this.goal.progress, goalProgress(world))

    const key = this.keyFor(view)
    if (key !== this.panelKey) {
      this.panelKey = key
      this.panel.replaceChildren()
      this.refreshPanel = this.buildPanel(view)
    }
    this.refreshPanel(view)
  }

  /** Shows whether sound is on, on the Sound button. */
  showSound(on: boolean): void {
    this.sound.textContent = on ? 'Sound on' : 'Sound off'
    this.sound.setAttribute('aria-pressed', String(on))
  }

  /** Shows `text` on the message line for a few seconds. */
  showMessage(text: string): void {
    this.message.textContent = text
    clearTimeout(this.messageTimer)
    this.messageTimer = setTimeout(() => (this.message.textContent = ''), MESSAGE_MS)
  }

  /** Removes the HUD from the page. */
  destroy(): void {
    clearTimeout(this.messageTimer)
    this.root.remove()
  }

  /** A short description of what the panel must show, so it is rebuilt only when that changes. */
  private keyFor(view: HudView): string {
    const b = view.world.buildings.find((x) => x.id === view.selectedBuilding)
    // The research count is in the key so a finished research drops its button.
    if (b) return `building ${b.id} ${isComplete(b)} ${b.queue.length} ${view.world.players[view.player]?.researched.length ?? 0}`
    const mine = view.world.units.filter((u) => view.selectedUnits.has(u.id) && u.owner === view.player)
    if (mine.some((u) => u.kind === 'worker')) return 'workers'
    return mine.length > 0 ? 'soldiers' : ''
  }

  /** Fills the panel for the current selection and returns a function that refreshes it. */
  private buildPanel(view: HudView): (view: HudView) => void {
    if (this.panelKey === 'workers') return this.buildWorkerPanel()
    if (this.panelKey === 'soldiers') return this.buildSoldierPanel()
    if (this.panelKey.startsWith('building')) return this.buildBuildingPanel(view)
    return () => {}
  }

  /** The panel for selected soldiers: how many of each kind, and their hit points together. */
  private buildSoldierPanel(): (view: HudView) => void {
    const title = el('p', 'hud-title', 'Soldiers')
    const counts = el('div', '')
    const health = el('div', 'hud-note')
    const hint = el('div', 'hud-note', 'Right-click an enemy to attack. A, then click: attack-move.')
    this.panel.append(title, counts, health, hint)
    return (view) => {
      const mine = view.world.units.filter((u) => view.selectedUnits.has(u.id) && u.owner === view.player)
      const byKind = new Map<UnitKind, number>()
      for (const u of mine) byKind.set(u.kind, (byKind.get(u.kind) ?? 0) + 1)
      setText(counts, [...byKind].map(([kind, n]) => `${n} ${n === 1 ? UNIT_NAMES[kind].toLowerCase() : UNIT_PLURALS[kind]}`).join(', '))
      const hp = mine.reduce((sum, u) => sum + u.hp, 0)
      const max = mine.reduce((sum, u) => sum + statsOf(u.kind).hp, 0)
      setText(health, `Hit points ${hp} / ${max}`)
    }
  }

  /** The build buttons shown while workers are selected. */
  private buildWorkerPanel(): (view: HudView) => void {
    const buttons = el('div', 'hud-buttons')
    const items = BUILD_KEYS.map(({ kind, key }) => {
      const cost = buildingStats(kind).cost
      const button = el('button', '', `${BUILDING_NAMES[kind]} (${key})`)
      button.type = 'button'
      button.append(el('span', 'hud-cost', costText(cost)))
      button.addEventListener('click', () => this.actions.build(kind))
      buttons.append(button)
      return { kind, cost, button }
    })
    this.panel.append(el('p', 'hud-title', 'Build'), buttons)
    return (view) => {
      const stock = view.world.players[view.player]?.stock
      const age = view.world.players[view.player]?.age ?? 0
      for (const { kind, cost, button } of items) {
        const needs = buildingStats(kind).age
        const problem = age < needs ? ageProblemText(needs) : stock !== undefined && canAfford(stock, cost) ? null : PROBLEM_TEXT.cost
        setUnavailable(button, problem !== null)
        button.title = problem ?? `Place a ${BUILDING_NAMES[kind].toLowerCase()}`
        button.classList.toggle('active', view.placing === kind)
      }
    }
  }

  /** The panel for a selected building: its progress, or its training queue. */
  private buildBuildingPanel(view: HudView): (view: HudView) => void {
    const b = view.world.buildings.find((x) => x.id === view.selectedBuilding)!
    const stats = buildingStats(b.kind)
    this.panel.append(el('p', 'hud-title', BUILDING_NAMES[b.kind]))
    if (!isComplete(b)) {
      const line = el('div', '')
      this.panel.append(line)
      return (v) => {
        const now = v.world.buildings.find((x) => x.id === b.id)
        if (now) setText(line, `Under construction: ${Math.floor((100 * now.progress) / stats.buildTicks)}%`)
      }
    }
    const offered = researchOffered(view.world, view.player, b.kind).slice(0, RESEARCH_KEYS.length)
    if (stats.trains.length === 0 && offered.length === 0) return () => {}

    const buttons = el('div', 'hud-buttons')
    const trainButtons = stats.trains.slice(0, TRAIN_KEYS.length).map((kind, i) => {
      const button = el('button', '', `Train ${UNIT_NAMES[kind].toLowerCase()} (${TRAIN_KEYS[i]!.key})`)
      button.type = 'button'
      button.append(el('span', 'hud-cost', costText(statsOf(kind).cost)))
      button.addEventListener('click', () => this.actions.train(kind))
      buttons.append(button)
      return { kind, button }
    })
    const researchButtons = offered.map((id, i) => {
      const r = researchStats(id)
      const button = el('button', '', `${r.name} (${RESEARCH_KEYS[i]!.key})`)
      button.type = 'button'
      button.append(el('span', 'hud-cost', costText(r.cost)))
      button.addEventListener('click', () => this.actions.research(id))
      buttons.append(button)
      return { id, button }
    })
    const queue = el('div', 'hud-queue')
    const bars = b.queue.map((item, i) => {
      const row = el('div', 'hud-queue-item')
      const bar = el('div', 'hud-progress')
      const fill = el('span', '')
      bar.append(fill)
      const cancel = el('button', '', '✕')
      cancel.type = 'button'
      cancel.title = `Cancel and refund ${costText(queueItemInfo(item).cost)}`
      cancel.setAttribute('aria-label', `Cancel ${queueItemInfo(item).name.toLowerCase()} ${i + 1}`)
      cancel.addEventListener('click', () => this.actions.cancelTrain(i))
      row.append(bar, cancel)
      queue.append(row)
      return fill
    })
    const note = el('div', 'hud-note')
    this.panel.append(buttons, queue, note)
    return (v) => {
      const now = v.world.buildings.find((x) => x.id === b.id)
      if (!now) return
      for (const { kind, button } of trainButtons) {
        const problem = trainProblem(v.world, v.player, now.id, kind)
        setUnavailable(button, problem !== null)
        button.title = problem ?? `Train a ${UNIT_NAMES[kind].toLowerCase()}`
      }
      for (const { id, button } of researchButtons) {
        const problem = researchProblemText(v.world, v.player, now.id, id)
        setUnavailable(button, problem !== null)
        button.title = problem ?? researchStats(id).name
      }
      now.queue.forEach((item, i) => {
        const fill = bars[i]
        if (fill) fill.style.width = `${i === 0 ? Math.round(100 * (1 - item.ticksLeft / queueItemInfo(item).ticks)) : 0}%`
      })
      const full = now.queue.length > 0 && population(v.world, v.player) >= populationCap(v.world, v.player)
      setText(note, full ? 'Population is full: build houses to keep training' : '')
    }
  }
}

/**
 * Marks a button as unavailable without disabling it: a disabled button
 * ignores clicks, but a click should still show the reason on the message line.
 */
function setUnavailable(button: HTMLButtonElement, unavailable: boolean): void {
  button.setAttribute('aria-disabled', String(unavailable))
}

/** Sets an element's text only when it differs, to avoid needless layout work every frame. */
function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text
}
