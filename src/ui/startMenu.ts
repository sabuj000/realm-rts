/**
 * The start menu: before a game starts the player picks Beginner, Medium or
 * Hard, with a click or with keys 1–3. `?difficulty=` in the page address skips it.
 */
import { DIFFICULTIES, isDifficulty, type Difficulty } from '../sim/difficulty.ts'

/** What the menu and the HUD call each difficulty, with a one-line description. */
export const DIFFICULTY_TEXT: Readonly<Record<Difficulty, { readonly name: string; readonly blurb: string }>> = {
  beginner: { name: 'Beginner', blurb: 'A slow rival: fewer resources, first attack after 8 minutes.' },
  medium: { name: 'Medium', blurb: 'A fair rival: first attack after 5 minutes.' },
  hard: { name: 'Hard', blurb: 'A fast rival that counters your army and saves its wounded. First attack after 3 minutes.' },
}

/** The difficulty named in a page address's query string (`?difficulty=hard`), exactly as written, else null. */
export function difficultyFromUrl(search: string): Difficulty | null {
  const value = new URLSearchParams(search).get('difficulty')
  return isDifficulty(value) ? value : null
}

/**
 * Shows the menu over `parent` and resolves with the difficulty the player
 * picks, by click or by pressing 1, 2 or 3. The menu removes itself then.
 */
export function showStartMenu(parent: HTMLElement): Promise<Difficulty> {
  return new Promise((resolve) => {
    const menu = document.createElement('div')
    menu.className = 'start-menu'
    const card = document.createElement('div')
    card.className = 'start-card'
    const title = document.createElement('h1')
    title.className = 'bw-title bw-title-small'
    title.textContent = 'Bannerwake'
    const note = document.createElement('p')
    note.className = 'start-note'
    note.textContent = 'Pick a difficulty (1, 2 or 3)'
    card.append(title, note)

    const choose = (d: Difficulty): void => {
      window.removeEventListener('keydown', onKey)
      menu.remove()
      resolve(d)
    }
    const onKey = (e: KeyboardEvent): void => {
      const d = DIFFICULTIES[Number(e.key) - 1]
      if (d) choose(d)
    }
    DIFFICULTIES.forEach((d, i) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'start-choice'
      const name = document.createElement('b')
      name.textContent = `${i + 1}. ${DIFFICULTY_TEXT[d].name}`
      const blurb = document.createElement('span')
      blurb.textContent = DIFFICULTY_TEXT[d].blurb
      button.append(name, blurb)
      button.addEventListener('click', () => choose(d))
      card.append(button)
    })
    menu.append(card)
    parent.append(menu)
    window.addEventListener('keydown', onKey)
  })
}
