/**
 * Plays the game's sound effects with Web Audio: each recipe from
 * `sounds.json` is a few short notes from one oscillator. Nothing here may
 * break the game, so a browser without Web Audio simply stays silent.
 *
 * Browsers only allow sound after the player clicks or presses a key, so the
 * audio context is made on the first `pointerdown` or `keydown`; before that,
 * `play` does nothing. It listens in the capture phase, because the HUD stops
 * its clicks from reaching the window.
 */
import { MIN_GAP_MS, SOUND_RECIPES, createThrottle, type SoundId } from '../game/sounds.ts'

/** Each note fades in and out over this long, in seconds, so notes don't click. */
const FADE_S = 0.01

/** The browser's audio context class, under its standard or older prefixed name, if it has one. */
function audioContextClass(): typeof AudioContext | undefined {
  const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }
  return w.AudioContext ?? w.webkitAudioContext
}

/** Sound effects for one game; call `destroy` when the game ends. */
export class SoundPlayer {
  private context: AudioContext | null = null
  private enabled: boolean
  private readonly allow = createThrottle(MIN_GAP_MS)
  private readonly unlock = (): void => {
    this.stopListening()
    const Context = audioContextClass()
    if (!Context) return
    try {
      this.context = new Context()
    } catch {
      this.context = null // blocked or unsupported: stay silent
    }
  }

  /** Starts listening for the first click or key; `enabled` is the saved Sound setting. */
  constructor(enabled: boolean) {
    this.enabled = enabled
    window.addEventListener('pointerdown', this.unlock, true)
    window.addEventListener('keydown', this.unlock, true)
  }

  /** Turns sound on or off for the rest of the game. */
  setEnabled(on: boolean): void {
    this.enabled = on
  }

  /** Plays `id`, unless sound is off, not yet allowed, or the same sound just played. */
  play(id: SoundId): void {
    const context = this.context
    if (!this.enabled || !context || !this.allow(id, performance.now())) return
    try {
      const recipe = SOUND_RECIPES[id]
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.type = recipe.wave
      oscillator.connect(gain).connect(context.destination)
      const start = context.currentTime
      const step = recipe.noteMs / 1000
      gain.gain.setValueAtTime(0, start)
      recipe.notes.forEach((hz, i) => {
        const at = start + i * step
        oscillator.frequency.setValueAtTime(hz, at)
        gain.gain.linearRampToValueAtTime(recipe.gain, at + FADE_S)
        gain.gain.linearRampToValueAtTime(0, at + step)
      })
      oscillator.start(start)
      oscillator.stop(start + recipe.notes.length * step)
    } catch {
      // A sound that fails to play is not worth stopping the game for.
    }
  }

  /** Stops listening and closes the audio context. */
  destroy(): void {
    this.stopListening()
    void this.context?.close().catch(() => {})
    this.context = null
  }

  private stopListening(): void {
    window.removeEventListener('pointerdown', this.unlock, true)
    window.removeEventListener('keydown', this.unlock, true)
  }
}
