/**
 * The campaign screens before a game: the level menu (pick one of ten, with a
 * click or keys 1–9 and 0), and the briefing (story, goal and, on Beginner,
 * a hint). `?level=` in the page address skips the menu, if that level is
 * open. Level 1 is always open; winning a level opens the next. The menu
 * shows each level's best stars and medal from saved progress.
 */
import { formatTime, goalHeadline } from '../game/objectives.ts'
import { LEVELS, levelByNumber } from '../levels/index.ts'
import { settingsOf, type Difficulty } from '../sim/difficulty.ts'
import { LEVEL_COUNT, type Level } from '../sim/level.ts'
import type { Medal } from '../game/rewards.ts'
import { bestMedal, starTotal, type Loaded, type Progress } from '../save/progress.ts'
import type { SavedGame } from '../save/game.ts'
import { TICK_RATE } from '../sim/constants.ts'
import { DIFFICULTY_TEXT } from './startMenu.ts'
import { unlocked } from '../game/unlocks.ts'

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

/**
 * True if level `n` can be played: level 1 always, any other once the level
 * before it is won on some difficulty. `allOpen` opens every level, for a
 * browser that can't save, where a win would be forgotten at the next page.
 */
export function levelOpen(progress: Progress, n: number, allOpen = false): boolean {
  return allOpen || n === 1 || Object.keys(progress.levels[n - 1] ?? {}).length > 0
}

/** The level to start straight away from the page address, or null to show the menu (none given, or not open yet). */
export function startLevel(progress: Progress, fromUrl: number | null, allOpen = false): number | null {
  return fromUrl !== null && levelOpen(progress, fromUrl, allOpen) ? fromUrl : null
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
export function menuEntries(progress: Progress, allOpen = false): MenuEntry[] {
  return LEVELS.map((l) => {
    const best = progress.levels[l.number] ?? {}
    return {
      number: l.number,
      label: `${l.number % 10}. ${l.title}`,
      goal: goalHeadline(l.goal),
      open: levelOpen(progress, l.number, allOpen),
      stars: Math.max(0, ...Object.values(best)),
      medal: bestMedal(best),
    }
  })
}

/** What the level menu leads to: an open level, the rewards screen, free play (once unlocked), or the player list. */
export type MenuChoice = { readonly kind: 'level'; readonly number: number } | { readonly kind: 'rewards' } | { readonly kind: 'freePlay' } | { readonly kind: 'switchPlayer' } | { readonly kind: 'continue' }

/** True once the free-play map is unlocked. */
const freePlayOpen = (progress: Progress) => unlocked(progress).some((u) => u.kind === 'freePlay')

/** True when `?seed=` may open free play: once it is unlocked, or when every level is open because progress can't be saved. */
export function freePlayAllowed(progress: Progress, allOpen: boolean): boolean {
  return allOpen || freePlayOpen(progress)
}

/** What a key does on the level menu, by `KeyboardEvent.code`: digits pick open levels, R the rewards, F free play, P switches player, C continues a saved game (when `canContinue`); null for anything else. */
export function menuAction(code: string, progress: Progress, allOpen = false, canContinue = false): MenuChoice | null {
  const n = levelForKey(code)
  if (n !== null) return levelOpen(progress, n, allOpen) ? { kind: 'level', number: n } : null
  if (code === 'KeyR') return { kind: 'rewards' }
  if (code === 'KeyP') return { kind: 'switchPlayer' }
  if (code === 'KeyC' && canContinue) return { kind: 'continue' }
  if (code === 'KeyF' && freePlayOpen(progress)) return { kind: 'freePlay' }
  return null
}

/** Seconds as mm:ss, always two digits for the minutes: "08:15". */
const clock = (seconds: number): string => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`

/** The Continue entry for a saved game in progress, or null without one: "Continue: Level 6, Medium — 12:40 played". */
export function continueEntry(game: SavedGame | null): { label: string } | null {
  if (!game) return null
  const start = game.start
  const where = start.kind === 'level' ? `Level ${start.level}` : `Free play, seed ${start.seed}`
  return { label: `Continue: ${where}, ${DIFFICULTY_TEXT[start.difficulty].name} — ${clock(Math.floor(game.world.tick / TICK_RATE))} played` }
}

/** Three stars as text, the earned ones filled: "★★☆". */
export const starText = (stars: number) => '★'.repeat(stars) + '☆'.repeat(3 - stars)

/** The briefing's text, with the three ways to earn a star; `hint` is null unless the difficulty always shows hints. */
export type Briefing = { heading: string; teaches: string; story: readonly string[]; goal: string; stars: string; hint: string | null }

/** What the briefing for `level` at `difficulty` says. */
export function briefingText(level: Level, difficulty: Difficulty): Briefing {
  return {
    heading: `Level ${level.number}: ${level.title}`,
    teaches: `Teaches: ${level.teaches}`,
    story: level.story,
    goal: `Goal: ${goalHeadline(level.goal)}`,
    stars: `Stars: win · win within ${formatTime(level.stars.underTicks)} · ${level.stars.bonusText}`,
    hint: settingsOf(difficulty).hints === 'always' ? `Hint: ${level.hint}` : null,
  }
}

/** A full-window screen holding one card; `close` removes it and its key handler. */
export function screen(parent: HTMLElement, onKey: (e: KeyboardEvent) => void): { card: HTMLElement; close: () => void } {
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
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, text: string, className?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  node.textContent = text
  if (className) node.className = className
  return node
}

/**
 * Shows the level menu over `parent` and resolves with what the player
 * picked: an open level, the rewards screen (R), free play (F, once
 * unlocked), Switch player (P) or Continue (C) when `game` is a saved game
 * in progress. The menu removes itself then. `loaded.note`, if any, is shown
 * at the top; when progress can't be saved, every level is open.
 */
export function showLevelMenu(parent: HTMLElement, loaded: Loaded, playerName: string | null = null, game: SavedGame | null = null): Promise<{ kind: 'level'; level: Level } | { kind: 'rewards' } | { kind: 'freePlay' } | { kind: 'switchPlayer' } | { kind: 'continue' }> {
  const progress = loaded.progress
  const allOpen = !loaded.canSave
  return new Promise((resolve) => {
    const choose = (choice: MenuChoice | null): void => {
      if (!choice) return
      if (choice.kind !== 'level') {
        view.close()
        resolve(choice)
        return
      }
      const level = levelByNumber(choice.number)
      if (!level || !levelOpen(progress, choice.number, allOpen)) return
      view.close()
      resolve({ kind: 'level', level })
    }
    const pick = (n: number) => choose({ kind: 'level', number: n })
    const view = screen(parent, (e) => choose(menuAction(e.code, progress, allOpen, game !== null)))
    view.card.append(el('h1', playerName ? `Campaign · ${playerName}` : 'Campaign'), el('p', `Pick a level (1–9, 0 for 10) · ${starTotal(progress)} of 30 stars`, 'level-note'))
    const list = el('div', '', 'level-list')
    if (loaded.note) view.card.append(el('p', loaded.note, 'level-hint'))
    const resume = continueEntry(game)
    if (resume) {
      const button = el('button', `${resume.label} (C)`, 'level-start level-continue')
      button.type = 'button'
      button.addEventListener('click', () => choose({ kind: 'continue' }))
      view.card.append(button)
    }
    for (const entry of menuEntries(progress, allOpen)) {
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
    const extras = el('div', '', 'level-links')
    const rewards = el('button', 'Rewards (R)', 'level-start')
    rewards.type = 'button'
    rewards.addEventListener('click', () => choose({ kind: 'rewards' }))
    extras.append(rewards)
    if (freePlayOpen(progress)) {
      const free = el('button', 'Free play (F)', 'level-start')
      free.type = 'button'
      free.addEventListener('click', () => choose({ kind: 'freePlay' }))
      extras.append(free)
    }
    const switcher = el('button', 'Switch player (P)', 'level-start')
    switcher.type = 'button'
    switcher.addEventListener('click', () => choose({ kind: 'switchPlayer' }))
    extras.append(switcher)
    view.card.append(list, extras)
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
    view.card.append(el('p', text.goal, 'level-goal'), el('p', text.stars, 'level-note'))
    if (text.hint) view.card.append(el('p', text.hint, 'level-hint'))
    const button = el('button', 'Start (Enter)', 'level-start')
    button.type = 'button'
    button.addEventListener('click', start)
    view.card.append(button)
    button.focus()
  })
}
