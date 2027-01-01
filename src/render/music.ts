/**
 * Plays the menu theme (`src/game/theme.ts`) on a loop with Web Audio while
 * the menus and the story are showing, and only when Sound is on. Each note
 * is one oscillator with a soft envelope, all through one master gain, so a
 * fade-out or Sound off affects everything at once.
 *
 * As with the sound effects, browsers only allow sound after a click or
 * key, so the audio context is made on the first `pointerdown` or
 * `keydown`, heard in the capture phase. A browser without Web Audio stays
 * silent.
 */
import { THEME_LOOP_S, musicShouldPlay, themeSchedule, type ThemeNote } from '../game/theme.ts'

/** How each part sounds: its wave, and how long its notes take to swell in and die away, in seconds. */
const VOICES: Readonly<Record<ThemeNote['voice'], { wave: OscillatorType; attack: number; release: number }>> = {
  melody: { wave: 'triangle', attack: 0.03, release: 0.25 },
  bass: { wave: 'sine', attack: 0.08, release: 0.6 },
  pad: { wave: 'triangle', attack: 0.9, release: 1.2 },
}

/** The next loop is laid out this long before the current one ends, in seconds. */
const LOOKAHEAD_S = 1

function audioContextClass(): typeof AudioContext | undefined {
  const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }
  return w.AudioContext ?? w.webkitAudioContext
}

/** The menu theme; make one at startup and `destroy` it before the game starts. */
export class MenuMusic {
  private context: AudioContext | null = null
  private master: GainNode | null = null
  private sound: 'on' | 'off'
  /** Notes laid out and not yet finished; each removes itself when it ends. */
  private readonly playing = new Set<OscillatorNode>()
  private timer = 0
  private readonly unlock = (): void => {
    this.stopListening()
    const Context = audioContextClass()
    if (!Context) return
    try {
      this.context = new Context()
      this.master = this.context.createGain()
      this.master.connect(this.context.destination)
      this.start()
    } catch {
      this.context = null // blocked or unsupported: stay silent
      this.master = null
    }
  }

  /** Waits for the first click or key; `sound` is the player's Sound setting. */
  constructor(sound: 'on' | 'off') {
    this.sound = sound
    window.addEventListener('pointerdown', this.unlock, true)
    window.addEventListener('keydown', this.unlock, true)
  }

  /** Follows a change to the Sound setting: off stops every note at once, on starts the theme from the top. */
  setSound(sound: 'on' | 'off'): void {
    if (sound === this.sound) return
    this.sound = sound
    this.stop()
    this.start()
  }

  /** Fades the theme out over `ms` milliseconds, then stops it; resolves when it is quiet. */
  fadeOut(ms: number): Promise<void> {
    const { context, master } = this
    if (!context || !master || this.playing.size === 0) return Promise.resolve()
    const now = context.currentTime
    master.gain.cancelScheduledValues(now)
    master.gain.setValueAtTime(master.gain.value, now)
    master.gain.linearRampToValueAtTime(0, now + ms / 1000)
    return new Promise((resolve) =>
      setTimeout(() => {
        this.stop()
        resolve()
      }, ms),
    )
  }

  /** Stops the theme, stops listening and closes the audio context. */
  destroy(): void {
    this.stopListening()
    this.stop()
    void this.context?.close().catch(() => {})
    this.context = null
    this.master = null
  }

  /** Starts looping from the top, if Sound is on and the context exists. */
  private start(): void {
    const { context, master } = this
    if (!context || !master || !musicShouldPlay(this.sound, 'menu')) return
    master.gain.cancelScheduledValues(context.currentTime)
    master.gain.setValueAtTime(1, context.currentTime)
    this.loop(context.currentTime + 0.1)
  }

  /** Lays out one loop starting at `at` (context time), and sets a timer to lay out the next just before it ends. */
  private loop(at: number): void {
    const { context, master } = this
    if (!context || !master) return
    for (const note of themeSchedule()) this.playing.add(this.note(context, master, note, at))
    const next = at + THEME_LOOP_S
    this.timer = window.setTimeout(() => this.loop(next), Math.max(0, (next - LOOKAHEAD_S - context.currentTime) * 1000))
  }

  /** One note: an oscillator through its own envelope into the master gain. */
  private note(context: AudioContext, master: GainNode, note: ThemeNote, at: number): OscillatorNode {
    const voice = VOICES[note.voice]
    const oscillator = context.createOscillator()
    const envelope = context.createGain()
    oscillator.type = voice.wave
    oscillator.frequency.value = note.freq
    const start = at + note.startS
    const end = start + note.durS
    envelope.gain.setValueAtTime(0, start)
    envelope.gain.linearRampToValueAtTime(note.gain, start + Math.min(voice.attack, note.durS / 2))
    envelope.gain.setValueAtTime(note.gain, Math.max(start + Math.min(voice.attack, note.durS / 2), end - Math.min(voice.release, note.durS / 2)))
    envelope.gain.linearRampToValueAtTime(0, end)
    oscillator.connect(envelope).connect(master)
    oscillator.addEventListener('ended', () => {
      this.playing.delete(oscillator)
      oscillator.disconnect()
      envelope.disconnect()
    })
    oscillator.start(start)
    oscillator.stop(end)
    return oscillator
  }

  /** Stops every note now and cancels the next loop. */
  private stop(): void {
    clearTimeout(this.timer)
    for (const oscillator of this.playing) {
      try {
        oscillator.stop()
      } catch {
        // Already stopped.
      }
    }
    this.playing.clear()
  }

  private stopListening(): void {
    window.removeEventListener('pointerdown', this.unlock, true)
    window.removeEventListener('keydown', this.unlock, true)
  }
}
