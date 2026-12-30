/**
 * Cheats: what each code does to the world. Typing a code is the game
 * layer's job (`src/game/cheats.ts`); here a cheat is an ordinary order, so
 * it is deterministic and replays exactly. Each player's state records the
 * codes they used, which is how a cheated game is known to earn nothing.
 */
import type { CheatCommand } from './commands.ts'
import type { Stock } from './economy.ts'
import type { World } from './world.ts'
import data from '../data/cheats.json' with { type: 'json' }

/** Every cheat, by the id an order names it with. */
export const CHEAT_IDS = ['full-larder', 'timber', 'bedrock', 'golden-hour', 'clear-skies', 'quick-hands', 'victory-now'] as const

/** One of `CHEAT_IDS`. */
export type CheatId = (typeof CHEAT_IDS)[number]

/** What a resource cheat adds, from `cheats.json`, where the replies quote it too. */
export const CHEAT_AMOUNT: number = data.amount

/** The resource each resource cheat adds to. */
const RESOURCE_OF: Readonly<Partial<Record<CheatId, keyof Stock>>> = { 'full-larder': 'food', timber: 'wood', bedrock: 'stone', 'golden-hour': 'gold' }

/** The codes `player` has used, each once, in the order first used. */
export function usedCheats(world: World, player: number): readonly CheatId[] {
  return world.players[player]?.cheats ?? []
}

/** `world` with `id` added to `player`'s used codes. */
function recorded(world: World, player: number, id: CheatId): World {
  if (usedCheats(world, player).includes(id)) return world
  return { ...world, players: world.players.map((p, i) => (i === player ? { ...p, cheats: [...p.cheats, id] } : p)) }
}

/**
 * Applies a cheat order. An unknown id, an unknown player, or a cheat that
 * would do nothing (`victory-now` with no level being played) returns
 * `world` unchanged and isn't recorded.
 */
export function applyCheat(world: World, command: CheatCommand): World {
  const { player, cheat } = command
  const state = world.players[player]
  // Checked against the list, not with `in`: a hand-written order could name 'toString'.
  if (!state || !(CHEAT_IDS as readonly string[]).includes(cheat)) return world
  const resource = Object.hasOwn(RESOURCE_OF, cheat) ? RESOURCE_OF[cheat] : undefined
  if (resource) {
    const stock = { ...state.stock, [resource]: state.stock[resource] + CHEAT_AMOUNT }
    return recorded({ ...world, players: world.players.map((p, i) => (i === player ? { ...p, stock } : p)) }, player, cheat)
  }
  if (cheat === 'victory-now') {
    const mission = world.mission
    if (!mission || mission.outcome !== 'playing') return world
    // `step` is about to advance the tick; a normal win records the tick it returns, so this does too.
    return recorded({ ...world, mission: { ...mission, outcome: 'won', endTick: world.tick + 1 } }, player, cheat)
  }
  // clear-skies and quick-hands only switch on: the view and construction read them.
  return recorded(world, player, cheat)
}
