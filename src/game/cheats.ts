/**
 * Typing cheat codes: which code typed text names, what to tell the player,
 * and when the console may open. What each code does is the simulation's
 * job (`src/sim/cheats.ts`); the words and replies are in `src/data/cheats.json`.
 */
import type { CheatId } from '../sim/cheats.ts'
import type { World } from '../sim/world.ts'
import data from '../data/cheats.json' with { type: 'json' }

/** One cheat code: its id, the words to type, and the reply shown when it works, where `{amount}` stands for what a resource cheat adds. */
export type CheatCode = { readonly id: CheatId; readonly words: string; readonly reply: string }

/** Every code, in the order the README lists them. */
export const CHEATS: readonly CheatCode[] = data.codes as CheatCode[]

/** The code `typed` names, ignoring case and extra spaces, or null if none. */
export function cheatFor(typed: string): CheatId | null {
  const words = typed.trim().toLowerCase().replace(/\s+/g, ' ')
  return CHEATS.find((c) => c.words === words)?.id ?? null
}

/** What to tell the player after typing a code: the code's reply, or why nothing happened. */
export function cheatReply(world: World, id: CheatId | null): string {
  if (id === null) return 'Unknown code.'
  if (id === 'victory-now' && world.mission?.outcome !== 'playing') return "There's no level to win here."
  return CHEATS.find((c) => c.id === id)!.reply.replace('{amount}', String(data.amount))
}

/** True while the game is on: once a level is won or lost, Enter belongs to the result screen. */
export function canOpenConsole(world: World): boolean {
  return !world.mission || world.mission.outcome === 'playing'
}
