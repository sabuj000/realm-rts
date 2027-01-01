/**
 * A yes/no box over the page, for choices that lose something: replacing a
 * saved game, deleting an online save. Enter or Y says yes; Escape or N says no.
 */
import { el, screen } from './levelMenu.ts'

/** What a key says in the box, by `KeyboardEvent.code`: true for yes, false for no, null for neither. */
export function confirmAnswer(code: string): boolean | null {
  if (code === 'Enter' || code === 'KeyY') return true
  if (code === 'Escape' || code === 'KeyN') return false
  return null
}

/** Shows `text` with a `yes` and a `no` button over `parent`; resolves with the answer and removes itself. */
export function confirmBox(parent: HTMLElement, text: string, yes: string, no: string): Promise<boolean> {
  return new Promise((resolve) => {
    const answer = (value: boolean | null): void => {
      if (value === null) return
      view.close()
      resolve(value)
    }
    const view = screen(parent, (e) => answer(confirmAnswer(e.code)))
    const buttons = el('div', '', 'level-links')
    for (const [label, value] of [[yes, true], [no, false]] as const) {
      const b = el('button', label, 'level-start')
      b.type = 'button'
      b.addEventListener('click', () => answer(value))
      buttons.append(b)
    }
    view.card.append(el('p', text), buttons)
  })
}
