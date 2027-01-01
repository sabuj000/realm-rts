/**
 * The screens before a game: the launch page (the title, the tagline and
 * large buttons: Continue, Campaign, Free play, Rewards, Switch player and
 * Watch the story), the campaign list it opens (pick one of ten levels, with
 * a click or keys 1–9 and 0, each card in its level's banner colour with a
 * strip of its map), and the briefing (story, goal and, on Beginner, a hint).
 * `?level=` in the page address skips the menus, if that level is open.
 * Level 1 is always open; winning a level opens the next. The list shows
 * each level's best stars and medal from saved progress.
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
import { TAGLINE } from '../game/story.ts'
import { bannerOf, drawMapStrip } from './levelLook.ts'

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

/** What the menus lead to: an open level, the rewards screen, free play (once unlocked), the player list, the saved game, or the opening story. */
export type MenuChoice =
  | { readonly kind: 'level'; readonly number: number }
  | { readonly kind: 'rewards' }
  | { readonly kind: 'freePlay' }
  | { readonly kind: 'switchPlayer' }
  | { readonly kind: 'continue' }
  | { readonly kind: 'story' }

/** True once the free-play map is unlocked. */
const freePlayOpen = (progress: Progress) => unlocked(progress).some((u) => u.kind === 'freePlay')

/** True when `?seed=` may open free play: once it is unlocked, or when every level is open because progress can't be saved. */
export function freePlayAllowed(progress: Progress, allOpen: boolean): boolean {
  return allOpen || freePlayOpen(progress)
}

/**
 * True for a key being held down (the browser's auto-repeat). The menus
 * ignore those, and stop them pressing the focused button, so a key held
 * past the end of the story can't carry on through the launch page and the
 * campaign list into a level.
 */
export function heldKey(e: { readonly repeat: boolean }): boolean {
  return e.repeat
}

/** What a key does on the menus, by `KeyboardEvent.code`: digits pick open levels, R the rewards, F free play, P switches player, S plays the story, C continues a saved game (when `canContinue`); null for anything else. */
export function menuAction(code: string, progress: Progress, allOpen = false, canContinue = false): MenuChoice | null {
  const n = levelForKey(code)
  if (n !== null) return levelOpen(progress, n, allOpen) ? { kind: 'level', number: n } : null
  if (code === 'KeyR') return { kind: 'rewards' }
  if (code === 'KeyP') return { kind: 'switchPlayer' }
  if (code === 'KeyS') return { kind: 'story' }
  if (code === 'KeyC' && canContinue) return { kind: 'continue' }
  if (code === 'KeyF' && freePlayOpen(progress)) return { kind: 'freePlay' }
  return null
}

/** One of the launch page's large buttons: what it leads to, its words, the key that does the same (empty for none), and whether it can be pressed. */
export type LaunchButton = {
  readonly id: 'continue' | 'campaign' | 'freePlay' | 'rewards' | 'switchPlayer' | 'story'
  readonly label: string
  readonly key: string
  readonly enabled: boolean
}

/**
 * The launch page's buttons, top to bottom: Continue (only with a saved
 * `game`, and then first), Campaign, Free play (pressable once allowed),
 * Rewards, Switch player (only when someone is playing) and Watch the story.
 */
export function launchButtons(progress: Progress, allOpen: boolean, game: SavedGame | null, hasPlayer: boolean): LaunchButton[] {
  const buttons: LaunchButton[] = []
  if (game) buttons.push({ id: 'continue', label: 'Continue', key: 'C', enabled: true })
  buttons.push(
    { id: 'campaign', label: 'Campaign', key: '', enabled: true },
    { id: 'freePlay', label: 'Free play', key: 'F', enabled: freePlayAllowed(progress, allOpen) },
    { id: 'rewards', label: 'Rewards', key: 'R', enabled: true },
  )
  if (hasPlayer) buttons.push({ id: 'switchPlayer', label: 'Switch player', key: 'P', enabled: true })
  buttons.push({ id: 'story', label: 'Watch the story', key: 'S', enabled: true })
  return buttons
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

/** What `showLevelMenu` resolves with: the choices, with a picked level as the level itself. */
export type MenuResult = Exclude<MenuChoice, { kind: 'level' }> | { readonly kind: 'level'; readonly level: Level }

/**
 * Shows the launch page over `parent` and resolves with what the player
 * picked: an open level, the rewards screen (R), free play (F, once
 * allowed), Switch player (P), the story (S) or Continue (C) when `game` is
 * a saved game in progress. Campaign switches the same screen to the level
 * list, and Esc or Back returns; digit keys pick open levels from either.
 * The menu removes itself once something is picked. `loaded.note`, if any,
 * is shown on both views; when progress can't be saved, every level is open.
 */
export function showLevelMenu(parent: HTMLElement, loaded: Loaded, playerName: string | null = null, game: SavedGame | null = null): Promise<MenuResult> {
  const progress = loaded.progress
  const allOpen = !loaded.canSave
  return new Promise((resolve) => {
    let view: 'launch' | 'campaign' = 'launch'
    const choose = (choice: MenuChoice | null): void => {
      if (!choice) return
      if (choice.kind === 'level') {
        const level = levelByNumber(choice.number)
        if (!level || !levelOpen(progress, choice.number, allOpen)) return
        close()
        resolve({ kind: 'level', level })
        return
      }
      if (choice.kind === 'freePlay' && !freePlayAllowed(progress, allOpen)) return
      close()
      resolve(choice)
    }
    const onKey = (e: KeyboardEvent): void => {
      if (heldKey(e)) {
        e.preventDefault()
        return
      }
      if (e.code === 'Escape' && view === 'campaign') showLaunch()
      else choose(menuAction(e.code, progress, allOpen, game !== null))
    }
    window.addEventListener('keydown', onKey)
    const root = el('div', '', 'level-screen launch-screen')
    parent.append(root)
    const close = (): void => {
      window.removeEventListener('keydown', onKey)
      root.remove()
    }
    const note = (): HTMLElement | null => (loaded.note ? el('p', loaded.note, 'level-hint launch-note') : null)

    function showLaunch(): void {
      view = 'launch'
      root.replaceChildren()
      const head = el('header', '', 'launch-head')
      head.append(el('h1', 'Bannerwake', 'bw-title'), el('p', TAGLINE, 'bw-tagline'))
      const buttons = el('nav', '', 'launch-buttons')
      buttons.setAttribute('aria-label', 'Main menu')
      const resume = continueEntry(game)
      for (const b of launchButtons(progress, allOpen, game, playerName !== null)) {
        const button = el('button', '', b.id === 'continue' ? 'bw-button primary' : 'bw-button')
        button.type = 'button'
        button.disabled = !b.enabled
        const label = el('span', b.label)
        // Continue says what it carries on, under its name.
        if (b.id === 'continue' && resume) label.append(el('small', resume.label.replace(/^Continue: /, ''), 'launch-detail'))
        button.append(label)
        if (b.key) button.append(el('kbd', b.key))
        button.addEventListener('click', () => (b.id === 'campaign' ? showCampaign() : choose({ kind: b.id })))
        buttons.append(button)
      }
      const foot = el('footer', '', 'launch-foot')
      if (playerName) foot.append(el('span', `Playing as: ${playerName}`))
      foot.append(el('span', `${starTotal(progress)} of 30 stars`))
      const n = note()
      root.append(head, ...(n ? [n] : []), buttons, foot)
      ;(buttons.querySelector('button:not(:disabled)') as HTMLButtonElement | null)?.focus()
    }

    function showCampaign(): void {
      view = 'campaign'
      root.replaceChildren()
      const card = el('div', '', 'level-card campaign-card')
      const top = el('div', '', 'campaign-top')
      const back = el('button', '← Back', 'level-start campaign-back')
      back.type = 'button'
      back.addEventListener('click', showLaunch)
      top.append(el('h1', playerName ? `Campaign · ${playerName}` : 'Campaign'), back)
      card.append(top, el('p', `Pick a level (1–9, 0 for 10) · ${starTotal(progress)} of 30 stars · Esc to go back`, 'level-note'))
      const n = note()
      if (n) card.append(n)
      const list = el('div', '', 'level-list campaign-list')
      for (const entry of menuEntries(progress, allOpen)) {
        const level = levelByNumber(entry.number)!
        const button = el('button', '', 'level-choice campaign-level')
        button.type = 'button'
        button.disabled = !entry.open
        button.style.setProperty('--banner', bannerOf(level))
        const strip = document.createElement('canvas')
        strip.className = 'campaign-strip'
        strip.setAttribute('aria-hidden', 'true')
        drawMapStrip(strip, level)
        const text = el('span', '', 'campaign-text')
        const medal = entry.medal ? el('span', entry.medal, `level-medal ${entry.medal}`) : null
        const status = entry.open ? el('span', starText(entry.stars), 'level-stars') : el('span', 'Locked', 'level-locked')
        text.append(el('b', entry.label), el('span', entry.goal), status)
        if (medal) text.append(medal)
        button.append(strip, text)
        button.addEventListener('click', () => choose({ kind: 'level', number: entry.number }))
        list.append(button)
      }
      card.append(list)
      root.append(card)
      ;(list.querySelector('button:not(:disabled)') as HTMLButtonElement | null)?.focus()
    }

    showLaunch()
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
    // The level's banner colour across the top, and a strip of its map beside the heading.
    view.card.classList.add('briefing-card')
    view.card.style.setProperty('--banner', bannerOf(level))
    const strip = document.createElement('canvas')
    strip.className = 'campaign-strip'
    strip.setAttribute('aria-hidden', 'true')
    drawMapStrip(strip, level)
    const head = el('div', '', 'briefing-head')
    const titles = el('div', '')
    titles.append(el('h1', text.heading), el('p', text.teaches, 'level-note'))
    head.append(titles, strip)
    view.card.append(head)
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
