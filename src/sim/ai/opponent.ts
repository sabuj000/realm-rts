/**
 * The computer opponent: once every `decideEvery` ticks each opponent looks at
 * the world and decides on orders. It returns them as ordinary commands, so the
 * same rules check them as the human's orders and the game stays reproducible.
 */
import type { Command } from '../commands.ts'
import type { Rng } from '../rng.ts'
import type { World } from '../world.ts'
import { economyCommands } from './economy.ts'
import { AI } from './settings.ts'

/**
 * The orders every opponent due to decide this tick gives, and the world with
 * the opponents' own plans brought up to date. Opponents decide on different
 * ticks (offset by player number) so their work is spread out.
 */
export function opponentCommands(world: World, rng: Rng): { world: World; commands: Command[] } {
  void rng // drawn from by the military layer
  const commands: Command[] = []
  for (const opponent of world.opponents) {
    if ((world.tick + opponent.player) % AI.decideEvery !== 0 || !world.players[opponent.player]) continue
    commands.push(...economyCommands(world, opponent))
  }
  return { world, commands }
}
