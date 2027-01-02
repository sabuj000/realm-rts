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
import type { Achievement } from '../game/achievements.ts'
import { MEDALS, meets, type GameRecord } from '../game/rewards.ts'
import type { Unlock } from '../game/unlocks.ts'

export { formatTime }

/** A button on the result screen: its text and the page address it opens. */
export type ResultLink = { readonly label: string; readonly href: string }

/** The result screen's buttons, the one Enter follows first; "Next level" only after a win, and only when that level is open. */
export function resultLinks(level: number, difficulty: Difficulty, outcome: 'won' | 'lost', nextOpen = true): ResultLink[] {
  const at = (n: number) => `?level=${n}&difficulty=${difficulty}`
  const links: ResultLink[] = []
  if (outcome === 'won' && nextOpen && level < LEVEL_COUNT) links.push({ label: 'Next level', href: at(level + 1) })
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

/** What is new after a game: achievements earned and unlocks opened. */
export type News = { readonly achievements: readonly Achievement[]; readonly unlocks: readonly Unlock[] }

/** One line per star of `level`: earned or missed, and for a missed one, how far off the record was. */
function starLines(level: Level, record: GameRecord): string[] {
  const { underTicks, bonus, bonusText } = level.stars
  const fast = record.ticks < underTicks
  const bonusMet = meets(record, bonus)
  // The only bonus with a figure worth showing is a resource total; the others say what happened in the stats above.
  const bonusNote = !bonusMet && bonus.gatheredAtLeast !== undefined ? ` (gathered ${record.gathered.toLocaleString('en-US')})` : ''
  return [
    'Earned: Win',
    fast ? `Earned: Win within ${formatTime(underTicks)}` : `Missed: Win within ${formatTime(underTicks)} (took ${formatTime(record.ticks)})`,
    `${bonusMet ? 'Earned' : 'Missed'}: ${bonusText}${bonusNote}`,
  ]
}

/** The result screen's rewards part for a game of `level`: the stars to draw, and lines for the stats, stars (each earned or missed), medal, anything new, and a failed save. */
export function resultView(level: Level, record: GameRecord, stars: 0 | 1 | 2 | 3, news: News, saveFailed = false): { stars: 0 | 1 | 2 | 3; lines: string[] } {
  const lines = [`Units trained: ${record.unitsTrained.toLocaleString('en-US')}`, `Resources gathered: ${record.gathered.toLocaleString('en-US')}`]
  if (record.cheated) return { stars: 0, lines: [...lines, 'Cheats were used, so this game earns no stars or rewards.'] }
  if (record.won) {
    const medal = MEDALS[record.difficulty]
    lines.push(`${stars} of 3 stars`, ...starLines(level, record), `${medal[0]!.toUpperCase()}${medal.slice(1)} medal`)
  }
  for (const a of news.achievements) lines.push(`Achievement: ${a.name}`)
  for (const u of news.unlocks) lines.push(`Unlocked: ${u.name}`)
  if (saveFailed) lines.push('These stars could not be saved in this browser.')
  return { stars, lines }
}

/**
 * Shows the result over `parent`. Enter follows the first link. Keys pressed
 * while it is open stop here, so the game behind it ignores them.
 * `nextOpen` false leaves out "Next level" (a cheated win opens nothing).
 */
export function showResult(parent: HTMLElement, level: Level, difficulty: Difficulty, mission: Mission, tickRate: number, rewards: { stars: 0 | 1 | 2 | 3; lines: readonly string[] } | null = null, nextOpen = true): void {
  if (mission.outcome === 'playing') return
  const text = resultText(level, mission, tickRate)
  const links = resultLinks(level.number, difficulty, mission.outcome, nextOpen)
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
  // A win always earns a star; none means a cheated win, which shows no star row.
  if (rewards && mission.outcome === 'won' && rewards.stars > 0) {
    // Each star animates in after the one before it (see levels.css); unearned ones stay dim.
    const row = document.createElement('div')
    row.className = 'result-stars'
    row.setAttribute('aria-label', `${rewards.stars} of 3 stars`)
    for (let i = 0; i < 3; i++) {
      const star = document.createElement('span')
      star.className = i < rewards.stars ? 'result-star earned' : 'result-star'
      star.style.animationDelay = `${i * 250}ms`
      star.textContent = '★'
      row.append(star)
    }
    card.append(row)
  }
  for (const line of rewards?.lines ?? []) add('p', line, line.startsWith('Achievement') || line.startsWith('Unlocked') || line.startsWith('These stars') || line.startsWith('Cheats were') ? 'result-news' : 'result-line')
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
