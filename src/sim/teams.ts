/**
 * Teams: which players fight each other. Players on one team are allies;
 * every other pair is hostile. The human is alone on team 0.
 */
import type { World } from './world.ts'

/** True when players `a` and `b` are enemies: different players on different teams. */
export function hostile(world: World, a: number, b: number): boolean {
  return a !== b && world.teams[a] !== world.teams[b]
}
