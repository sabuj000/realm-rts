// Scripted playtests: simple bots play levels 4 and 6 through `step` on every difficulty.
// They prove the intended strategies win within the time star, and that level 6's shortcut fails.
import { describe, it, expect } from 'vitest'
import { levelByNumber } from '../../src/levels/index.ts'
import { createLevelWorld } from '../../src/sim/level.ts'
import { DIFFICULTIES, type Difficulty } from '../../src/sim/difficulty.ts'
import type { Command } from '../../src/sim/commands.ts'
import { step, type World } from '../../src/sim/world.ts'

/** A long test: each game runs up to 30,000 ticks. */
const LONG = 60_000
const HUMAN = 0

/** Plays `level` at `difficulty`, asking `bot` for orders every `every` ticks, until the mission ends or `maxTicks` pass. */
function play(level: number, difficulty: Difficulty, bot: (w: World) => Command[], every = 100, maxTicks = 30000): World {
  let world = createLevelWorld(levelByNumber(level)!, difficulty)
  for (let t = 0; t < maxTicks && world.mission!.outcome === 'playing'; t++) world = step(world, t % every === 0 ? bot(world) : [])
  return world
}

/** The human's fighting units: everything but workers and the caravan. */
const soldiers = (w: World) => w.units.filter((u) => u.owner === HUMAN && u.kind !== 'worker' && u.kind !== 'caravan').map((u) => u.id)

/** Every soldier attack-moves to the raider camp's centre. */
const attackAtOnce = (w: World): Command[] => {
  const camp = w.buildings.find((b) => b.kind === 'raiderCamp')
  return camp ? [{ type: 'attackMove', player: HUMAN, unitIds: soldiers(w), target: { x: camp.x + 1.5, y: camp.y + 1.5 } }] : []
}

/** Keeps the barracks and archery range training; from tick `at` the army also attacks the camp. */
const trainThenAttack = (at: number) => (w: World): Command[] => {
  const orders: Command[] = w.buildings
    .filter((b) => b.owner === HUMAN && (b.kind === 'barracks' || b.kind === 'archeryRange'))
    .map((b) => ({ type: 'train', player: HUMAN, buildingId: b.id, kind: b.kind === 'barracks' ? 'spearman' : 'archer' }))
  return w.tick >= at ? [...orders, ...attackAtOnce(w)] : orders
}

/** The centre of level 6's goal rectangle. */
const goalCentre = (w: World) => {
  const goal = w.mission!.goal
  if (goal.type !== 'escort') throw new Error('not an escort level')
  const [x, y, width, height] = goal.to
  return { x: x + width / 2, y: y + height / 2 }
}

/** Sends the caravan alone to the goal. */
const rushCaravan = (w: World): Command[] => {
  const caravan = w.units.find((u) => u.kind === 'caravan')
  return caravan ? [{ type: 'move', player: HUMAN, unitIds: [caravan.id], target: goalCentre(w) }] : []
}

/** Soldiers attack the bandit nearest the first soldier; once no bandit is left, the caravan goes to the goal. */
const clearRoadThenEscort = (w: World): Command[] => {
  const army = soldiers(w)
  const lead = w.units.find((u) => u.id === army[0])
  const bandits = w.units.filter((u) => u.owner !== HUMAN && w.teams[u.owner] !== w.teams[HUMAN])
  if (lead && bandits.length > 0) {
    const nearest = bandits.reduce((a, b) => (Math.hypot(b.x - lead.x, b.y - lead.y) < Math.hypot(a.x - lead.x, a.y - lead.y) ? b : a))
    return [{ type: 'attackMove', player: HUMAN, unitIds: army, target: { x: nearest.x, y: nearest.y } }]
  }
  return rushCaravan(w)
}

const underTicks = (n: number) => levelByNumber(n)!.stars.underTicks

describe('playtests', () => {
  it('level 4: attacking at once wins on Beginner and Medium', () => {
    for (const d of ['beginner', 'medium'] as const) expect(play(4, d, attackAtOnce).mission!.outcome, d).toBe('won')
  }, LONG)

  it('level 4: training first and attacking at 5:00 wins on Hard within its time star', () => {
    const end = play(4, 'hard', trainThenAttack(6000))
    expect(end.mission!.outcome).toBe('won')
    expect(end.mission!.endTick).toBeLessThanOrEqual(underTicks(4))
  }, LONG)

  it('level 6: a caravan sent alone is lost on every difficulty', () => {
    for (const d of DIFFICULTIES) expect(play(6, d, rushCaravan).mission!.outcome, d).toBe('lost')
  }, LONG)

  it('level 6: clearing the road first wins on every difficulty within the time star', () => {
    for (const d of DIFFICULTIES) {
      const end = play(6, d, clearRoadThenEscort)
      expect(end.mission!.outcome, d).toBe('won')
      expect(end.mission!.endTick, d).toBeLessThanOrEqual(underTicks(6))
    }
  }, LONG)
})
