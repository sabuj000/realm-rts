/**
 * The cheat console: a one-line text box at the bottom centre of the game.
 * Enter submits what was typed and closes it; Esc or clicking away closes it
 * without submitting. While it is open, no key reaches the game. A held
 * Enter repeats; the repeats are ignored, so holding it never toggles the
 * console.
 */

/** The console over `parent`; `onSubmit` gets the typed text when Enter is pressed. */
export class CheatConsole {
  private readonly input: HTMLInputElement
  private readonly onClose: () => void

  /** Adds the (hidden) console to `parent`. `onClose` runs every time it closes, submitted or not. */
  constructor(parent: HTMLElement, onSubmit: (typed: string) => void, onClose: () => void = () => {}) {
    this.onClose = onClose
    this.input = document.createElement('input')
    this.input.className = 'cheat-console'
    this.input.type = 'text'
    this.input.maxLength = 40
    this.input.autocomplete = 'off'
    this.input.spellcheck = false
    this.input.placeholder = 'Type a code, then press Enter'
    this.input.setAttribute('aria-label', 'Cheat code')
    this.input.hidden = true
    // Stop every key here: the game listens on the window, and `timber` alone holds three shortcuts.
    this.input.addEventListener('keydown', (event) => {
      event.stopPropagation()
      if (event.key === 'Enter') {
        event.preventDefault()
        if (event.repeat) return
        const typed = this.input.value
        this.close()
        onSubmit(typed)
      } else if (event.key === 'Escape') {
        event.preventDefault()
        this.close()
      }
    })
    this.input.addEventListener('keyup', (event) => event.stopPropagation())
    this.input.addEventListener('blur', () => this.close())
    parent.append(this.input)
  }

  /** Shows the console, empty, with the cursor in it. */
  open(): void {
    this.input.value = ''
    this.input.hidden = false
    this.input.focus()
  }

  /** Hides the console; does nothing if it is already closed. */
  close(): void {
    if (this.input.hidden) return
    this.input.hidden = true
    this.input.blur()
    this.onClose()
  }

  /** Removes the console from the page, for when the game ends. */
  destroy(): void {
    this.input.remove()
  }

  /** True while the console is showing. */
  isOpen(): boolean {
    return !this.input.hidden
  }
}
