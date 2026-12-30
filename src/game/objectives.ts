/**
 * Goal text: the one-line headline for a level's goal, shown in the level
 * menu, the briefing and the HUD's goal panel.
 */
import type { Goal } from '../sim/mission.ts'
import { AGE_NAMES } from '../sim/research.ts'
import { TICK_RATE } from '../sim/constants.ts'
import { BUILDING_NAMES } from './names.ts'

/** `ticks` as m:ss. */
export function formatTime(ticks: number, tickRate: number = TICK_RATE): string {
  const seconds = Math.floor(ticks / tickRate)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/** A building's name in the middle of a sentence. */
const named = (kind: keyof typeof BUILDING_NAMES) => BUILDING_NAMES[kind].toLowerCase()

/** The goal in one line, such as "Gather 200 of each resource". */
export function goalHeadline(goal: Goal): string {
  switch (goal.type) {
    case 'gather':
      return `Gather ${goal.amount} of each resource`
    case 'train':
      return `Build a ${named(goal.building)} and train ${goal.count} soldiers`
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
      return goal.players.length === 1 ? 'Defeat the enemy' : 'Defeat both enemies'
  }
}
