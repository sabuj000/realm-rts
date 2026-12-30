/**
 * The computer opponent: once every `decideEvery` ticks each opponent looks at
 * the world and decides on orders. It returns them as ordinary commands, so the
 * same rules check them as the human's orders and the game stays reproducible.
 */
import type { Command } from '../commands.ts'
import type { Rng } from '../rng.ts'
import type { World } from '../world.ts'
import { economyCommands } from './economy.ts'
import { militaryCommands } from './military.ts'
import { AI } from './settings.ts'

/**
 * The orders every opponent due to decide this tick gives, and the world with
 * the opponents' own plans brought up to date. Opponents decide on different
 * ticks (offset by player number) so their work is spread out.
 */
export function opponentCommands(world: World, rng: Rng): { world: World; commands: Command[] } {
  const commands: Command[] = []
  let changed = false
  const opponents = world.opponents.map((opponent) => {
    if ((world.tick + opponent.player) % AI.decideEvery !== 0 || !world.players[opponent.player]) return opponent
    commands.push(...economyCommands(world, opponent))
    const military = militaryCommands(world, opponent, rng)
    commands.push(...military.commands)
    if (military.opponent !== opponent) changed = true
    return military.opponent
  })
  // Keep the same world object when no plan changed, so unchanged ticks allocate nothing.
  return { world: changed ? { ...world, opponents } : world, commands }
}
