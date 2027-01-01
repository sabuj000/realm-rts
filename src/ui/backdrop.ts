/**
 * The painted backdrop behind every screen before a game: one of the scenes
 * rendered by `npm run scenes`, filling the window and drifting slowly, with
 * a dark gradient underneath that shows while the picture loads or if it
 * can't be loaded. `main.ts` makes one at startup and removes it just
 * before the map appears; the menus are laid over it.
 *
 * The drift is a CSS animation (`theme.css`), switched off with Simple
 * graphics or when the browser asks for reduced motion.
 */
import type { SceneId } from '../game/story.ts'
import type { Graphics } from '../save/progress.ts'

// Hashed URLs under the site's base path, found at build time, as the sprite sheets are.
const URLS = import.meta.glob<string>('../../assets/scenes/*.webp', { query: '?url', import: 'default', eager: true })

/** The URL of scene `id`'s picture. */
export function sceneUrl(id: SceneId): string {
  const url = URLS[`../../assets/scenes/${id}.webp`]
  if (!url) throw new Error(`No picture for scene ${id}`)
  return url
}

/** True when the backdrop may drift and the story fade: Detailed graphics, and no request for reduced motion. */
export function shouldAnimate(graphics: Graphics, prefersReducedMotion: boolean): boolean {
  return graphics === 'detailed' && !prefersReducedMotion
}

/** The backdrop on the page. */
export type Backdrop = {
  /** Shows scene `id`; the picture fades in once loaded. */
  show(id: SceneId): void
  /** Darkens the picture under a menu (true), or shows it full strength, as the story does (false). */
  dim(on: boolean): void
  /** Takes the backdrop off the page. */
  remove(): void
}

/** Puts a backdrop showing the launch scene (`rising`) at the back of `parent`. */
export function createBackdrop(parent: HTMLElement, animate: boolean): Backdrop {
  const root = document.createElement('div')
  root.className = animate ? 'backdrop dim' : 'backdrop dim still'
  root.setAttribute('aria-hidden', 'true')
  parent.prepend(root)
  let current: SceneId | null = null

  const show = (id: SceneId): void => {
    if (id === current) return
    current = id
    const img = document.createElement('img')
    img.alt = ''
    img.decoding = 'async'
    // A picture that fails to load is dropped, and the gradient stays.
    img.addEventListener('error', () => img.remove())
    img.addEventListener('load', () => {
      // A picture that finishes after a newer one was asked for is not shown, and clears nothing.
      if (img !== root.lastElementChild) {
        img.remove()
        return
      }
      img.classList.add('loaded')
      // The pictures before it go once this one has faded in.
      for (const old of root.querySelectorAll('img')) if (old !== img) setTimeout(() => old.remove(), 900)
    })
    img.src = sceneUrl(id)
    root.append(img)
  }
  show('rising')
  return {
    show,
    dim: (on) => root.classList.toggle('dim', on),
    remove: () => root.remove(),
  }
}
