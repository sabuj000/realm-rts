// Tests for resource stockpiles and which tiles hold which resource.
import { describe, it, expect } from 'vitest'
import { add, canAfford, resourceOfTile, spend, type Stock } from '../../src/sim/economy.ts'
import { Tile } from '../../src/sim/terrain.ts'

const stock: Stock = { food: 100, wood: 50, stone: 0, gold: 10 }

describe('economy', () => {
  it('canAfford checks only the resources a cost names', () => {
    expect(canAfford(stock, { wood: 50 })).toBe(true)
    expect(canAfford(stock, { wood: 51 })).toBe(false)
    expect(canAfford(stock, { food: 100, gold: 10 })).toBe(true)
    expect(canAfford(stock, {})).toBe(true)
  })
  it('spend returns a new stock without changing the old one', () => {
    expect(spend(stock, { food: 30, gold: 10 })).toEqual({ food: 70, wood: 50, stone: 0, gold: 0 })
    expect(stock.food).toBe(100)
  })
  it('spend throws when the cost is not affordable', () => {
    expect(() => spend(stock, { stone: 1 })).toThrow(RangeError)
  })
  it('add increases one resource', () => {
    expect(add(stock, 'stone', 7)).toEqual({ food: 100, wood: 50, stone: 7, gold: 10 })
  })
  it('resourceOfTile maps every tile type', () => {
    expect(resourceOfTile(Tile.Grass)).toBeNull()
    expect(resourceOfTile(Tile.Forest)).toBe('wood')
    expect(resourceOfTile(Tile.Water)).toBeNull()
    expect(resourceOfTile(Tile.Berries)).toBe('food')
    expect(resourceOfTile(Tile.Stone)).toBe('stone')
    expect(resourceOfTile(Tile.Gold)).toBe('gold')
    expect(resourceOfTile(Tile.Building)).toBeNull()
  })
})
