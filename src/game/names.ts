/**
 * Display names shared by the HUD and the goal text.
 */
import type { BuildingKind } from '../sim/buildings.ts'

/** Display names of building types. */
export const BUILDING_NAMES: Readonly<Record<BuildingKind, string>> = {
  townCenter: 'Town center',
  house: 'House',
  workshop: 'Workshop',
  farm: 'Farm',
  lumberCamp: 'Lumber camp',
  mine: 'Mine',
  barracks: 'Barracks',
  archeryRange: 'Archery range',
  stable: 'Stable',
  tower: 'Tower',
  raiderCamp: 'Raider camp',
}
