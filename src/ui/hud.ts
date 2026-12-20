/**
 * The heads-up display: a DOM overlay over the game canvas with the resource
 * bar, the command panel for the selection, and a message line.
 *
 * Plain DOM rather than Phaser, so buttons get keyboard focus, tooltips and
 * text rendering from the browser. It only reads the world and reports button
 * presses; the scene turns those into commands.
 */
import { trainProblem, PROBLEM_TEXT } from '../game/orders.ts'
import { buildingStats, isComplete, population, populationCap, type BuildingKind } from '../sim/buildings.ts'
import { canAfford, RESOURCE_KINDS, type Cost } from '../sim/economy.ts'
import { statsOf } from '../sim/units.ts'
import type { World } from '../sim/world.ts'

/** How long an error message stays on screen. */
const MESSAGE_MS = 3000

/** Display names of building types. */
export const BUILDING_NAMES: Readonly<Record<BuildingKind, string>> = {
  townCenter: 'Town center',
  house: 'House',
  farm: 'Farm',
  lumberCamp: 'Lumber camp',
  mine: 'Mine',
  barracks: 'Barracks',
  archeryRange: 'Archery range',
  stable: 'Stable',
  tower: 'Tower',
  raiderCamp: 'Raider camp',
}

/** Buildings workers can place, with their hotkeys (matched against `KeyboardEvent.code`). */
export const BUILD_KEYS: readonly { kind: BuildingKind; key: string; code: string }[] = [
  { kind: 'house', key: 'H', code: 'KeyH' },
  { kind: 'farm', key: 'F', code: 'KeyF' },
  { kind: 'lumberCamp', key: 'L', code: 'KeyL' },
  { kind: 'mine', key: 'M', code: 'KeyM' },
]

/** What the HUD shows: the world and the interface state around it. */
export type HudView = {
  readonly world: World
  readonly player: number
  readonly selectedUnits: ReadonlySet<number>
  readonly selectedBuilding: number | null
  /** The building being placed, if placement mode is on. */
  readonly placing: BuildingKind | null
}

/** What the HUD's buttons do; the scene supplies these. */
export type HudActions = {
  build(kind: BuildingKind): void
  train(): void
  cancelTrain(index: number): void
}

/** A cost as text, e.g. "30 wood" or "300 wood, 200 stone". */
export function costText(cost: Cost): string {
  return RESOURCE_KINDS.filter((k) => (cost[k] ?? 0) > 0).map((k) => `${cost[k]} ${k}`).join(', ')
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
  private readonly panel: HTMLDivElement
  private readonly message: HTMLDivElement
  private readonly actions: HudActions
  /** Describes what the panel was built for; it is rebuilt only when this changes. */
  private panelKey = ''
  /** Updates the panel's changing parts (enabled buttons, progress) each frame. */
  private refreshPanel: (view: HudView) => void = () => {}
  private messageTimer: ReturnType<typeof setTimeout> | undefined

  /** Adds the HUD to `parent`, which must be positioned (it is laid over it). */
  constructor(parent: HTMLElement, actions: HudActions) {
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
    this.tick = el('span', 'hud-tick')
    bar.append(popItem, this.tick)

    this.panel = el('div', 'hud-panel')
    this.message = el('div', 'hud-message')
    this.message.setAttribute('role', 'status') // read out by screen readers
    this.root.append(bar, this.panel, this.message)
    parent.append(this.root)
  }

  /** Redraws the HUD for `view`. Cheap when little has changed. */
  update(view: HudView): void {
    const { world, player } = view
    const stock = world.players[player]?.stock
    for (const kind of RESOURCE_KINDS) setText(this.stock.get(kind)!, String(stock?.[kind] ?? 0))
    setText(this.pop, `${population(world, player)} / ${populationCap(world, player)}`)
    setText(this.tick, `tick ${world.tick}`)

    const key = this.keyFor(view)
    if (key !== this.panelKey) {
      this.panelKey = key
      this.panel.replaceChildren()
      this.refreshPanel = this.buildPanel(view)
    }
    this.refreshPanel(view)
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
    if (b) return `building ${b.id} ${isComplete(b)} ${b.queue.length}`
    const workers = view.world.units.some((u) => view.selectedUnits.has(u.id) && u.owner === view.player && u.kind === 'worker')
    return workers ? 'workers' : ''
  }

  /** Fills the panel for the current selection and returns a function that refreshes it. */
  private buildPanel(view: HudView): (view: HudView) => void {
    if (this.panelKey === 'workers') return this.buildWorkerPanel()
    if (this.panelKey.startsWith('building')) return this.buildBuildingPanel(view)
    return () => {}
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
      for (const { kind, cost, button } of items) {
        const affordable = stock !== undefined && canAfford(stock, cost)
        setUnavailable(button, !affordable)
        button.title = affordable ? `Place a ${BUILDING_NAMES[kind].toLowerCase()}` : PROBLEM_TEXT.cost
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
    if (!stats.trains.includes('worker')) return () => {}

    const worker = statsOf('worker')
    const train = el('button', '', 'Train worker (Q)')
    train.type = 'button'
    train.append(el('span', 'hud-cost', costText(worker.cost)))
    train.addEventListener('click', () => this.actions.train())
    const queue = el('div', 'hud-queue')
    const bars = b.queue.map((item, i) => {
      const row = el('div', 'hud-queue-item')
      const bar = el('div', 'hud-progress')
      const fill = el('span', '')
      bar.append(fill)
      const cancel = el('button', '', '✕')
      cancel.type = 'button'
      cancel.title = `Cancel and refund ${costText(statsOf(item.kind).cost)}`
      cancel.setAttribute('aria-label', `Cancel worker ${i + 1}`)
      cancel.addEventListener('click', () => this.actions.cancelTrain(i))
      row.append(bar, cancel)
      queue.append(row)
      return fill
    })
    const note = el('div', 'hud-note')
    this.panel.append(train, queue, note)
    return (v) => {
      const now = v.world.buildings.find((x) => x.id === b.id)
      if (!now) return
      const problem = trainProblem(v.world, v.player, now.id)
      setUnavailable(train, problem !== null)
      train.title = problem ?? 'Train a worker'
      now.queue.forEach((item, i) => {
        const fill = bars[i]
        if (fill) fill.style.width = `${i === 0 ? Math.round(100 * (1 - item.ticksLeft / worker.trainTicks)) : 0}%`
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
