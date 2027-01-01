/**
 * The opening story on screen: each panel's scene fills the backdrop at
 * full strength, its two lines fade in near the bottom, and five dots show
 * how far along it is. A panel moves on after `PANEL_MS`, or at once on a
 * click, Enter, Space or →; ← goes back; Esc or Skip ends it.
 *
 * The story is laid over everything else and swallows every key it sees,
 * so nothing reaches a menu underneath.
 */
import { SCENE_IDS, STORY } from '../game/story.ts'
import { sceneUrl, type Backdrop } from './backdrop.ts'
import { el } from './levelMenu.ts'

/** How long each panel stays before moving on by itself, in milliseconds. */
export const PANEL_MS = 8000

/** What moves the story: the player going forward, back or skipping, or a panel's time running out. */
export type StoryInput = 'next' | 'back' | 'skip' | 'timer'

/** The panel to show after `input` on panel `index` of `count`, or 'done' when the story is over. */
export function storyStep(index: number, input: StoryInput, count: number): number | 'done' {
  if (input === 'skip') return 'done'
  if (input === 'back') return Math.max(0, index - 1)
  return index + 1 >= count ? 'done' : index + 1
}

/** What a key does during the story, by `KeyboardEvent.code`; null for keys it ignores (which still don't reach the menus). */
export function storyInput(code: string): StoryInput | null {
  switch (code) {
    case 'Enter':
    case 'NumpadEnter':
    case 'Space':
    case 'ArrowRight':
      return 'next'
    case 'ArrowLeft':
      return 'back'
    case 'Escape':
      return 'skip'
    default:
      return null
  }
}

/**
 * Plays the story over `parent`, showing each panel's scene on `backdrop`,
 * and resolves once it ends or is skipped. Lines fade in only when
 * `animate`. Leaves the backdrop on the last scene shown, undimmed; the
 * caller puts it back.
 */
export function showStory(parent: HTMLElement, backdrop: Backdrop, animate: boolean): Promise<void> {
  // Start every story picture loading now, so each panel is ready when it comes.
  for (const id of SCENE_IDS) new Image().src = sceneUrl(id)
  backdrop.dim(false)
  return new Promise((resolve) => {
    const root = el('div', '', animate ? 'story-screen' : 'story-screen still')
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-label', 'The story so far')
    const text = el('div', '', 'story-text')
    text.setAttribute('aria-live', 'polite')
    const dots = el('div', '', 'story-dots')
    dots.setAttribute('aria-hidden', 'true')
    for (let i = 0; i < STORY.length; i++) dots.append(el('span', ''))
    const skip = el('button', 'Skip (Esc)', 'story-skip')
    skip.type = 'button'
    const hint = el('p', 'Click or press Space to go on', 'story-hint')
    root.append(skip, text, dots, hint)
    parent.append(root)

    let index = 0
    let timer = 0
    const show = (): void => {
      const panel = STORY[index]!
      backdrop.show(panel.scene)
      const lines = panel.lines.map((line) => el('p', line))
      text.replaceChildren(...lines)
      // Restarting the animation on each panel: the lines fade in again.
      text.classList.remove('fade')
      void text.offsetWidth
      text.classList.add('fade')
      dots.querySelectorAll('span').forEach((dot, i) => dot.classList.toggle('on', i <= index))
      clearTimeout(timer)
      timer = window.setTimeout(() => move('timer'), PANEL_MS)
    }
    const move = (input: StoryInput): void => {
      const next = storyStep(index, input, STORY.length)
      if (next === 'done') return end()
      index = next
      show()
    }
    const onKey = (e: KeyboardEvent): void => {
      // Every key stops here, read or not, so none reaches the menus underneath.
      e.preventDefault()
      e.stopImmediatePropagation()
      if (e.repeat) return
      const input = storyInput(e.code)
      if (input) move(input)
    }
    const onClick = (e: MouseEvent): void => {
      if (e.target === skip) move('skip')
      else move('next')
    }
    const end = (): void => {
      clearTimeout(timer)
      window.removeEventListener('keydown', onKey, true)
      root.removeEventListener('click', onClick)
      root.remove()
      resolve()
    }
    // Capture, so the story hears each key before any other listener.
    window.addEventListener('keydown', onKey, true)
    root.addEventListener('click', onClick)
    show()
    skip.focus()
  })
}
