/**
 * The rewards screen, opened from the level menu with R: the star total,
 * each level's best stars and medal, the 15 achievements, and the unlocks.
 * Here the player picks a banner colour, building style, graphics and sound, and keeps their
 * progress safe by exporting it to a file and importing it back (browser
 * data can be cleared). Esc goes back to the menu.
 */
import { ACHIEVEMENTS } from '../game/achievements.ts'
import type { Medal } from '../game/rewards.ts'
import { UNLOCKS, unlocked, type Unlock } from '../game/unlocks.ts'
import { LEVELS } from '../levels/index.ts'
import {
  bestMedal, exportProgress, importProgress, saveMerged, saveProgress, starTotal, type Graphics, type Loaded, type Progress, type Settings, type Store,
} from '../save/progress.ts'

/** One line of the screen's unlock list. `needs` says what opens a locked one. */
export type UnlockLine = {
  readonly id: string
  readonly kind: Unlock['kind']
  readonly name: string
  readonly open: boolean
  /** True for the banner and building style in use. */
  readonly chosen: boolean
  readonly needs: string | null
}

/** Everything the rewards screen shows for `progress`. */
export type RewardsView = {
  readonly total: string
  readonly levels: readonly { readonly number: number; readonly title: string; readonly stars: number; readonly medal: Medal | null }[]
  /** Earned ones first, then the rest, each group in list order. */
  readonly achievements: readonly { readonly id: string; readonly name: string; readonly text: string; readonly earned: boolean }[]
  readonly unlocks: readonly UnlockLine[]
}

/** What the rewards screen shows for `progress`. */
export function rewardsView(progress: Progress): RewardsView {
  const open = new Set(unlocked(progress).map((u) => u.id))
  const chosen = new Set([progress.settings.banner, progress.settings.buildingStyle])
  const achievements = ACHIEVEMENTS.map((a) => ({ id: a.id, name: a.name, text: a.text, earned: progress.achievements.includes(a.id) }))
  return {
    total: `${starTotal(progress)} of 30 stars`,
    levels: LEVELS.map((l) => {
      const best = progress.levels[l.number] ?? {}
      return { number: l.number, title: l.title, stars: Math.max(0, ...Object.values(best)), medal: bestMedal(best) }
    }),
    achievements: [...achievements.filter((a) => a.earned), ...achievements.filter((a) => !a.earned)],
    unlocks: UNLOCKS.map((u) => ({
      id: u.id,
      kind: u.kind,
      name: u.name,
      open: open.has(u.id),
      chosen: u.kind !== 'freePlay' && chosen.has(u.id),
      needs: open.has(u.id) ? null : u.stars !== undefined ? `${u.stars} stars` : `Win level ${u.afterLevel}`,
    })),
  }
}

/** `progress` with the banner or building style set to `id`; unchanged unless `id` is an unlocked one of that kind. */
export function chooseSetting(progress: Progress, kind: 'banner' | 'buildingStyle', id: string): Progress {
  if (!unlocked(progress).some((u) => u.kind === kind && u.id === id)) return progress
  const settings: Settings = { ...progress.settings, [kind]: id }
  return { ...progress, settings }
}

/** `progress` with the graphics setting changed; it needs no unlock. */
export function chooseGraphics(progress: Progress, graphics: Graphics): Progress {
  return { ...progress, settings: { ...progress.settings, graphics } }
}

/** `progress` with sound switched on or off; it needs no unlock. */
export function chooseSound(progress: Progress, sound: Settings['sound']): Progress {
  return { ...progress, settings: { ...progress.settings, sound } }
}

/** An element of `tag` holding `text`, with an optional class. */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text: string, className?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  node.textContent = text
  if (className) node.className = className
  return node
}

/** A button that runs `onClick`. */
function button(text: string, onClick: () => void, className = 'level-start'): HTMLButtonElement {
  const b = el('button', text, className)
  b.type = 'button'
  b.addEventListener('click', onClick)
  return b
}

/** Starts a download of `text` as a file called `name`. */
function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  // Some browsers start the download after click() returns; revoking at once can cancel it.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Shows the rewards screen over `parent` and resolves with the progress as
 * it stands when the player leaves (choices and imports change it). Each
 * change is saved to `store`, unless `loaded.canSave` is false.
 */
export function showRewards(parent: HTMLElement, loaded: Loaded, store: Store | null): Promise<Loaded> {
  return new Promise((resolve) => {
    let current = loaded
    const backdrop = el('div', '', 'level-screen')
    const card = el('div', '', 'level-card rewards-card')
    backdrop.append(card)
    parent.append(backdrop)
    const close = (): void => {
      window.removeEventListener('keydown', onKey)
      backdrop.remove()
      resolve(current)
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.code === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)

    /**
     * Keeps `progress`, saving it when allowed, and redraws with `status`
     * under the buttons. A setting is merged with what another tab may have
     * saved; an import replaces everything, as the player confirmed.
     */
    const update = (progress: Progress, status: string, replace = false, focusId = 'back'): void => {
      const written = !current.canSave ? null : replace ? (saveProgress(store, progress) ? progress : null) : saveMerged(store, progress)
      current = { ...current, progress: written ?? progress }
      const saved = written !== null
      render(saved || !current.canSave ? status : `${status} It could not be saved in this browser.`, focusId)
    }

    /** Redraws the card; focus goes to the button whose `data-id` is `focusId`, so keyboard players keep their place. */
    const render = (status = '', focusId = 'back'): void => {
      const view = rewardsView(current.progress)
      card.replaceChildren(el('h1', 'Rewards'), el('p', view.total, 'level-note'))
      if (current.note) card.append(el('p', current.note, 'level-note'))

      const levels = el('div', '', 'rewards-levels')
      for (const l of view.levels) {
        const row = el('div', '', 'rewards-row')
        row.append(el('span', `${l.number}. ${l.title}`), el('span', '★'.repeat(l.stars) + '☆'.repeat(3 - l.stars), 'level-stars'))
        if (l.medal) row.append(el('span', l.medal, `level-medal ${l.medal}`))
        levels.append(row)
      }
      card.append(el('h2', 'Levels'), levels)

      const achievements = el('div', '', 'rewards-achievements')
      for (const a of view.achievements) {
        const row = el('div', '', a.earned ? 'rewards-achievement earned' : 'rewards-achievement')
        row.append(el('b', a.name), el('span', a.text))
        achievements.append(row)
      }
      card.append(el('h2', `Achievements (${view.achievements.filter((a) => a.earned).length} of ${view.achievements.length})`), achievements)

      for (const [kind, heading] of [['banner', 'Banner colour'], ['buildingStyle', 'Building style']] as const) {
        const row = el('div', '', 'level-links')
        for (const u of view.unlocks.filter((line) => line.kind === kind)) {
          const label = u.open ? (u.chosen ? `${u.name} ✓` : u.name) : `${u.name} (${u.needs})`
          const b = button(label, () => update(chooseSetting(current.progress, kind, u.id), `${u.name} chosen.`, false, u.id), 'rewards-choice')
          b.dataset.id = u.id
          b.disabled = !u.open
          const color = UNLOCKS.find((x) => x.id === u.id)?.color
          if (color !== undefined) b.style.borderLeft = `12px solid #${color.toString(16).padStart(6, '0')}`
          row.append(b)
        }
        card.append(el('h2', heading), row)
      }
      const graphics = el('div', '', 'level-links')
      for (const [value, name] of [['detailed', 'Detailed'], ['simple', 'Simple']] as const) {
        const chosen = current.progress.settings.graphics === value
        const b = button(chosen ? `${name} ✓` : name, () => update(chooseGraphics(current.progress, value), `${name} graphics chosen.`, false, `graphics-${value}`), 'rewards-choice')
        b.dataset.id = `graphics-${value}`
        graphics.append(b)
      }
      card.append(el('h2', 'Graphics'), graphics, el('p', 'Simple draws flat colours, for slower computers. It applies to the next game.', 'level-note'))
      const sound = el('div', '', 'level-links')
      for (const [value, name] of [['on', 'On'], ['off', 'Off']] as const) {
        const chosen = current.progress.settings.sound === value
        const b = button(chosen ? `${name} ✓` : name, () => update(chooseSound(current.progress, value), `Sound ${value}.`, false, `sound-${value}`), 'rewards-choice')
        b.dataset.id = `sound-${value}`
        sound.append(b)
      }
      card.append(el('h2', 'Sound'), sound)
      const freePlay = view.unlocks.find((u) => u.kind === 'freePlay')
      if (freePlay) card.append(el('p', freePlay.open ? 'Free play map: open (F on the level menu).' : `Free play map: ${freePlay.needs}.`, 'level-note'))

      const file = document.createElement('input')
      file.type = 'file'
      file.accept = 'application/json,.json'
      file.hidden = true
      file.addEventListener('change', async () => {
        const chosen = file.files?.[0]
        if (!chosen) return
        const result = importProgress(await chosen.text())
        if ('error' in result) render(result.error)
        else if (window.confirm('Replace your current progress?')) update(result, 'Progress imported.', true)
      })
      const actions = el('div', '', 'level-links')
      const back = button('Back (Esc)', close)
      back.dataset.id = 'back'
      actions.append(
        button('Export progress', () => download('realm-rts-progress.json', exportProgress(current.progress))),
        button('Import progress', () => file.click()),
        back,
        file,
      )
      card.append(actions)
      if (status) card.append(el('p', status, 'rewards-status'))
      card.querySelector<HTMLButtonElement>(`button[data-id="${focusId}"]`)?.focus()
    }
    render()
  })
}
