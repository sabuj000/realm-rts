/**
 * The result screen: when a level is won or lost, an overlay over the game
 * says which, shows the time taken, and links to the next level, the same
 * level again, or the level menu. Each link reloads the page, so every game
 * starts clean.
 */
import { formatTime } from '../game/objectives.ts'
import type { Difficulty } from '../sim/difficulty.ts'
import { LEVEL_COUNT, type Level } from '../sim/level.ts'
import type { Mission } from '../sim/mission.ts'

export { formatTime }

/** A button on the result screen: its text and the page address it opens. */
export type ResultLink = { readonly label: string; readonly href: string }

/** The result screen's buttons, the one Enter follows first. */
export function resultLinks(level: number, difficulty: Difficulty, outcome: 'won' | 'lost'): ResultLink[] {
  const at = (n: number) => `?level=${n}&difficulty=${difficulty}`
  const links: ResultLink[] = []
  if (outcome === 'won' && level < LEVEL_COUNT) links.push({ label: 'Next level', href: at(level + 1) })
  links.push({ label: 'Play again', href: at(level) }, { label: 'All levels', href: '?' })
  return links
}

/** The result screen's text for a settled mission. */
export function resultText(level: Level, mission: Mission, tickRate: number): { title: string; message: string; time: string } {
  const won = mission.outcome === 'won'
  return {
    title: won ? 'Victory' : 'Defeat',
    message: won ? level.victory : level.defeat,
    time: `Time: ${formatTime(mission.endTick ?? 0, tickRate)}`,
  }
}

/**
 * Shows the result over `parent`. Enter follows the first link. Keys pressed
 * while it is open stop here, so the game behind it ignores them.
 */
export function showResult(parent: HTMLElement, level: Level, difficulty: Difficulty, mission: Mission, tickRate: number): void {
  if (mission.outcome === 'playing') return
  const text = resultText(level, mission, tickRate)
  const links = resultLinks(level.number, difficulty, mission.outcome)
  const backdrop = document.createElement('div')
  backdrop.className = `level-screen level-result ${mission.outcome}`
  backdrop.setAttribute('role', 'dialog')
  backdrop.setAttribute('aria-label', text.title)
  const card = document.createElement('div')
  card.className = 'level-card'
  const add = (tag: 'h1' | 'p', value: string, className?: string) => {
    const node = document.createElement(tag)
    node.textContent = value
    if (className) node.className = className
    card.append(node)
  }
  add('h1', text.title)
  add('p', `Level ${level.number}: ${level.title}`, 'level-note')
  add('p', text.message)
  add('p', text.time, 'level-goal')
  const row = document.createElement('div')
  row.className = 'level-links'
  for (const link of links) {
    const a = document.createElement('a')
    a.className = 'level-start'
    a.href = link.href
    a.textContent = link.label
    row.append(a)
  }
  card.append(row)
  backdrop.append(card)
  parent.append(backdrop)
  // Capture, so the game's own key handlers never see a key meant for this screen.
  window.addEventListener('keydown', (e) => {
    e.stopPropagation()
    if (e.code === 'Enter' || e.code === 'NumpadEnter') window.location.search = links[0]!.href
  }, { capture: true })
}
