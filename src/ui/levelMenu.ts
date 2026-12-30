/**
 * The campaign screens before a game: the level menu (pick one of ten, with a
 * click or keys 1–9 and 0), and the briefing (story, goal and, on Beginner,
 * a hint). `?level=` in the page address skips the menu, if that level is
 * open. Level 1 is always open; winning a level opens the next. The menu
 * shows each level's best stars and medal from saved progress.
 */
import { goalHeadline } from '../game/objectives.ts'
import { LEVELS, levelByNumber } from '../levels/index.ts'
import { settingsOf, type Difficulty } from '../sim/difficulty.ts'
import { LEVEL_COUNT, type Level } from '../sim/level.ts'
import type { Medal } from '../game/rewards.ts'
import { bestMedal, starTotal, type Progress } from '../save/progress.ts'

/** The level number in a page address's query string (`?level=3`): a whole number 1–10, else null. */
export function levelFromUrl(search: string): number | null {
  const value = new URLSearchParams(search).get('level')
  if (value === null || !/^\d+$/.test(value)) return null
  const n = Number(value)
  return n >= 1 && n <= LEVEL_COUNT ? n : null
}

/** The level a key picks, by `KeyboardEvent.code` so any layout works: Digit1–Digit9, and Digit0 for level 10. */
export function levelForKey(code: string): number | null {
  const match = /^Digit(\d)$/.exec(code)
  if (!match) return null
  const digit = Number(match[1])
  return digit === 0 ? LEVEL_COUNT : digit
}

/** True if level `n` can be played: level 1 always, any other once the level before it is won on some difficulty. */
export function levelOpen(progress: Progress, n: number): boolean {
  return n === 1 || Object.keys(progress.levels[n - 1] ?? {}).length > 0
}

/** The level to start straight away from the page address, or null to show the menu (none given, or not open yet). */
export function startLevel(progress: Progress, fromUrl: number | null): number | null {
  return fromUrl !== null && levelOpen(progress, fromUrl) ? fromUrl : null
}

/** One line in the level menu: whether it can be picked, and its best stars (on any difficulty) and medal. */
export type MenuEntry = {
  readonly number: number
  readonly label: string
  readonly goal: string
  readonly open: boolean
  readonly stars: number
  readonly medal: Medal | null
}

/** The menu's lines, level 1 first; the label starts with the key that picks it. */
export function menuEntries(progress: Progress): MenuEntry[] {
  return LEVELS.map((l) => {
    const best = progress.levels[l.number] ?? {}
    return {
      number: l.number,
      label: `${l.number % 10}. ${l.title}`,
      goal: goalHeadline(l.goal),
      open: levelOpen(progress, l.number),
      stars: Math.max(0, ...Object.values(best)),
      medal: bestMedal(best),
    }
  })
}

/** Three stars as text, the earned ones filled: "★★☆". */
export const starText = (stars: number) => '★'.repeat(stars) + '☆'.repeat(3 - stars)

/** The briefing's text; `hint` is null unless the difficulty always shows hints. */
export type Briefing = { heading: string; teaches: string; story: readonly string[]; goal: string; hint: string | null }

/** What the briefing for `level` at `difficulty` says. */
export function briefingText(level: Level, difficulty: Difficulty): Briefing {
  return {
    heading: `Level ${level.number}: ${level.title}`,
    teaches: `Teaches: ${level.teaches}`,
    story: level.story,
    goal: `Goal: ${goalHeadline(level.goal)}`,
    hint: settingsOf(difficulty).hints === 'always' ? `Hint: ${level.hint}` : null,
  }
}

/** A full-window screen holding one card; `close` removes it and its key handler. */
function screen(parent: HTMLElement, onKey: (e: KeyboardEvent) => void): { card: HTMLElement; close: () => void } {
  const backdrop = document.createElement('div')
  backdrop.className = 'level-screen'
  const card = document.createElement('div')
  card.className = 'level-card'
  backdrop.append(card)
  parent.append(backdrop)
  window.addEventListener('keydown', onKey)
  return {
    card,
    close: () => {
      window.removeEventListener('keydown', onKey)
      backdrop.remove()
    },
  }
}

/** An element of `tag` holding `text`, with an optional class. */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text: string, className?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  node.textContent = text
  if (className) node.className = className
  return node
}

/** Shows the level menu over `parent` and resolves with the level picked; the menu removes itself then. Locked levels can't be picked. */
export function showLevelMenu(parent: HTMLElement, progress: Progress): Promise<Level> {
  return new Promise((resolve) => {
    const pick = (n: number): void => {
      const level = levelByNumber(n)
      if (!level || !levelOpen(progress, n)) return
      view.close()
      resolve(level)
    }
    const view = screen(parent, (e) => {
      const n = levelForKey(e.code)
      if (n !== null) pick(n)
    })
    view.card.append(el('h1', 'Campaign'), el('p', `Pick a level (1–9, 0 for 10) · ${starTotal(progress)} of 30 stars`, 'level-note'))
    const list = el('div', '', 'level-list')
    for (const entry of menuEntries(progress)) {
      const button = el('button', '', 'level-choice')
      button.type = 'button'
      button.disabled = !entry.open
      const medal = entry.medal ? el('span', entry.medal, `level-medal ${entry.medal}`) : null
      const status = entry.open ? el('span', starText(entry.stars), 'level-stars') : el('span', 'Locked', 'level-locked')
      button.append(el('b', entry.label), el('span', entry.goal), status)
      if (medal) button.append(medal)
      button.addEventListener('click', () => pick(entry.number))
      list.append(button)
    }
    view.card.append(list)
  })
}

/** Shows the briefing for `level` over `parent`; resolves when the player presses Enter or clicks Start. */
export function showBriefing(parent: HTMLElement, level: Level, difficulty: Difficulty): Promise<void> {
  return new Promise((resolve) => {
    const start = (): void => {
      view.close()
      resolve()
    }
    const view = screen(parent, (e) => {
      if (e.code === 'Enter' || e.code === 'NumpadEnter') start()
    })
    const text = briefingText(level, difficulty)
    view.card.append(el('h1', text.heading), el('p', text.teaches, 'level-note'))
    for (const paragraph of text.story) view.card.append(el('p', paragraph))
    view.card.append(el('p', text.goal, 'level-goal'))
    if (text.hint) view.card.append(el('p', text.hint, 'level-hint'))
    const button = el('button', 'Start (Enter)', 'level-start')
    button.type = 'button'
    button.addEventListener('click', start)
    view.card.append(button)
    button.focus()
  })
}
