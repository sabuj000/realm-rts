/**
 * Goal text: the one-line headline for a level's goal, shown in the level
 * menu, the briefing and the HUD's goal panel, and the progress line under
 * it in the HUD.
 */
import { isComplete } from '../sim/buildings.ts'
import { RESOURCE_KINDS } from '../sim/economy.ts'
import { flagHolder, type Goal } from '../sim/mission.ts'
import { nextRaidTick, raidsSent } from '../sim/raids.ts'
import { AGE_NAMES } from '../sim/research.ts'
import { statsOf } from '../sim/units.ts'
import type { World } from '../sim/world.ts'
import { TICK_RATE } from '../sim/constants.ts'
import { BUILDING_NAMES } from './names.ts'

/** `ticks` as m:ss. */
export function formatTime(ticks: number, tickRate: number = TICK_RATE): string {
  const seconds = Math.floor(ticks / tickRate)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/** The human player, whose goal it is. */
const HUMAN = 0

/** A building's name in the middle of a sentence. */
const named = (kind: keyof typeof BUILDING_NAMES) => BUILDING_NAMES[kind].toLowerCase()

/** `name` with "a" or "an" before it; every building name that starts with a vowel letter also starts with a vowel sound. */
const withArticle = (name: string) => `${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name}`

/** The goal in one line, such as "Gather 200 of each resource". */
export function goalHeadline(goal: Goal): string {
  switch (goal.type) {
    case 'gather':
      return `Gather ${goal.amount} of each resource`
    case 'train':
      return `Build ${withArticle(named(goal.building))} and train ${goal.count} soldiers`
    case 'survive':
      return `Survive ${goal.raids} raids`
    case 'destroy':
      return goal.kind === 'raiderCamp' ? 'Destroy the bandit camp' : `Destroy the enemy ${named(goal.kind)}`
    case 'age':
      return `Advance to the ${AGE_NAMES[goal.age]} age`
    case 'escort':
      return 'Bring the caravan to the marked place'
    case 'hold':
      return `Hold all ${goal.flags.length} flags for ${formatTime(goal.ticks)}`
    case 'defeat':
      if (goal.players.length === 1) return 'Defeat the enemy'
      return goal.players.length === 2 ? 'Defeat both enemies' : `Defeat all ${goal.players.length} enemies`
  }
}

/** `ticks` from now as m:ss, rounded up to a whole second so a countdown never shows 0:00 early. */
const countdown = (ticks: number) => formatTime(Math.ceil(Math.max(0, ticks) / TICK_RATE) * TICK_RATE)

/** How the level's goal stands, in one line for the HUD; '' in free play. */
export function goalProgress(world: World): string {
  const mission = world.mission
  if (!mission) return ''
  const goal = mission.goal
  const me = world.players[HUMAN]!
  switch (goal.type) {
    case 'gather':
      // What workers have brought in since the start, not the stores, which also hold the starting stock and lose what is spent.
      return `Gathered: ${RESOURCE_KINDS.map((k) => {
        const n = me.gathered[k]
        // Non-breaking spaces keep a resource and its count on one line when the panel wraps.
        return `${k[0]!.toUpperCase()}${k.slice(1)}\u00a0${n >= goal.amount ? `${n}\u00a0✓` : `${n}/${goal.amount}`}`
      }).join(' · ')}`
    case 'train': {
      const built = world.buildings.some((b) => b.owner === HUMAN && b.kind === goal.building && isComplete(b))
      const soldiers = Object.entries(me.trained).reduce((n, [kind, count]) => (kind === 'worker' ? n : n + (count ?? 0)), 0)
      return `${BUILDING_NAMES[goal.building]}: ${built ? 'built' : 'not yet'} · Soldiers trained ${Math.min(soldiers, goal.count)}/${goal.count}`
    }
    case 'survive': {
      const next = nextRaidTick(world)
      if (next === null) return 'Camp destroyed · defeat the last raiders'
      const sent = Math.min(raidsSent(world), goal.raids)
      return sent >= goal.raids ? `Raids ${sent}/${goal.raids} · defeat the last raiders` : `Raids ${sent}/${goal.raids} · next in ${countdown(next - world.tick)}`
    }
    case 'destroy':
      return `Still standing: ${world.buildings.filter((b) => b.owner === goal.owner && b.kind === goal.kind).length}`
    case 'age':
      return `Age: ${AGE_NAMES[me.age]}`
    case 'escort': {
      const caravan = world.units.find((u) => u.owner === HUMAN && u.kind === 'caravan')
      return caravan ? `Caravan: ${caravan.hp}/${statsOf('caravan').hp} hp` : 'Caravan: lost'
    }
    case 'hold': {
      if (mission.heldSince !== null) return `All flags held · ${countdown(goal.ticks - (world.tick - mission.heldSince + 1))} to go`
      const held = goal.flags.filter((f) => flagHolder(world, f, goal.radius) === HUMAN).length
      return `Flags held ${held}/${goal.flags.length}`
    }
    case 'defeat':
      return `Enemy buildings left: ${world.buildings.filter((b) => goal.players.includes(b.owner)).length}`
  }
}
