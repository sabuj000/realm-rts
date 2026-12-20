/**
 * Economy basics: the four resources, stockpiles, costs, and which map tiles
 * hold which resource. All amounts come from `src/data/buildings.json`.
 */
import data from '../data/buildings.json' with { type: 'json' }
import { Tile } from './terrain.ts'

/** The four resources. */
export type ResourceKind = 'food' | 'wood' | 'stone' | 'gold'

/** Every resource kind, in display order. */
export const RESOURCE_KINDS: readonly ResourceKind[] = ['food', 'wood', 'stone', 'gold']

/** How much of each resource a player has. */
export type Stock = Readonly<Record<ResourceKind, number>>

/** A price: only the resources it names are needed. */
export type Cost = Partial<Stock>

/** What each player starts with. */
export const STARTING_STOCK: Stock = data.startingStock

/** How much one tile of each resource holds before it runs out. */
export const TILE_AMOUNT: Readonly<Record<'forest' | 'berries' | 'stone' | 'gold', number>> = data.resources

/** True if `stock` has at least every amount `cost` names. */
export function canAfford(stock: Stock, cost: Cost): boolean {
  return RESOURCE_KINDS.every((kind) => stock[kind] >= (cost[kind] ?? 0))
}

/** Returns `stock` minus `cost`. Throws `RangeError` if it can't be afforded; callers check `canAfford` first. */
export function spend(stock: Stock, cost: Cost): Stock {
  if (!canAfford(stock, cost)) throw new RangeError('spend: not enough resources')
  return {
    food: stock.food - (cost.food ?? 0),
    wood: stock.wood - (cost.wood ?? 0),
    stone: stock.stone - (cost.stone ?? 0),
    gold: stock.gold - (cost.gold ?? 0),
  }
}

/** Returns `stock` plus `cost`, for refunds. */
export function refund(stock: Stock, cost: Cost): Stock {
  return {
    food: stock.food + (cost.food ?? 0),
    wood: stock.wood + (cost.wood ?? 0),
    stone: stock.stone + (cost.stone ?? 0),
    gold: stock.gold + (cost.gold ?? 0),
  }
}

/** Returns `stock` with `n` more of `kind`. */
export function add(stock: Stock, kind: ResourceKind, n: number): Stock {
  return { ...stock, [kind]: stock[kind] + n }
}

/** The resource a map tile can be gathered for, or `null`. Farms are buildings and are handled separately. */
export function resourceOfTile(tile: number): ResourceKind | null {
  switch (tile) {
    case Tile.Forest: return 'wood'
    case Tile.Berries: return 'food'
    case Tile.Stone: return 'stone'
    case Tile.Gold: return 'gold'
    default: return null
  }
}

/** How much a full tile of this type holds, or 0 if it holds nothing. */
export function fullAmount(tile: number): number {
  switch (tile) {
    case Tile.Forest: return TILE_AMOUNT.forest
    case Tile.Berries: return TILE_AMOUNT.berries
    case Tile.Stone: return TILE_AMOUNT.stone
    case Tile.Gold: return TILE_AMOUNT.gold
    default: return 0
  }
}
