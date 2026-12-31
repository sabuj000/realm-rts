// Tests for picking units with clicks and boxes, and for control groups.
import { describe, it, expect } from 'vitest'
import { buildingAt, isClick, pickAt, recallGroup, saveGroup, unitAt, unitsInBox, type ControlGroups, type Pickable } from '../../src/game/selection.ts'
import type { Building } from '../../src/sim/buildings.ts'
import type { Unit } from '../../src/sim/units.ts'

const u = (id: number, x: number, y: number, owner = 0): Unit => ({ id, owner, kind: 'worker', x, y, path: [], task: { type: 'idle' }, carrying: null, hp: 25 })
const units = [u(1, 2.5, 2.5), u(2, 2.7, 2.5), u(3, 6.5, 6.5), u(4, 4.5, 4.5, 1)]

describe('unitAt', () => {
  it('finds the topmost own unit under the point and ignores other players', () => {
    expect(unitAt(units, 0, { x: 2.6, y: 2.5 })).toBe(2)
    expect(unitAt(units, 0, { x: 4.5, y: 4.5 })).toBeNull()
  })
  it('returns null on empty ground', () => {
    expect(unitAt(units, 0, { x: 10, y: 10 })).toBeNull()
  })
})

describe('unitsInBox', () => {
  it('gives the same result for every drag direction', () => {
    const corners = [
      { x1: 2, y1: 2, x2: 7, y2: 7 },
      { x1: 7, y1: 7, x2: 2, y2: 2 },
      { x1: 7, y1: 2, x2: 2, y2: 7 },
      { x1: 2, y1: 7, x2: 7, y2: 2 },
    ]
    for (const box of corners) expect(unitsInBox(units, 0, box)).toEqual([1, 2, 3])
  })
  it("excludes other players' units", () => {
    expect(unitsInBox(units, 0, { x1: 4, y1: 4, x2: 5, y2: 5 })).toEqual([])
    expect(unitsInBox(units, 1, { x1: 4, y1: 4, x2: 5, y2: 5 })).toEqual([4])
  })
})

describe('isClick', () => {
  it('treats a 3 px wobble as a click and a 4 px drag as a box', () => {
    expect(isClick({ x: 100, y: 100 }, { x: 103, y: 97 })).toBe(true)
    expect(isClick({ x: 100, y: 100 }, { x: 104, y: 100 })).toBe(false)
    expect(isClick({ x: 100, y: 100 }, { x: 100, y: 96 })).toBe(false)
  })
})

describe('control groups', () => {
  it('round-trips a group', () => {
    const groups = saveGroup(new Map(), 1, [1, 3])
    expect(recallGroup(groups, 1, units)).toEqual([1, 3])
  })
  it('ignores keys outside 1–9', () => {
    const empty: ControlGroups = new Map()
    expect(saveGroup(empty, 0, [1])).toBe(empty)
    expect(saveGroup(empty, 10, [1])).toBe(empty)
  })
  it('drops ids that no longer exist', () => {
    const groups = saveGroup(new Map(), 2, [1, 99])
    expect(recallGroup(groups, 2, units)).toEqual([1])
  })
  it('returns nothing for an unsaved key', () => {
    expect(recallGroup(new Map(), 5, units)).toEqual([])
  })
})

describe('buildingAt', () => {
  const b = (id: number, kind: Building['kind'], x: number, y: number, owner = 0): Building => ({ id, owner, kind, x, y, progress: 0, queue: [], hp: 100 })
  const buildings = [b(6, 'townCenter', 7, 4), b(7, 'house', 10, 10), b(8, 'house', 20, 20, 1)]

  it('buildingAt finds the building under a tile', () => {
    expect(buildingAt(buildings, 0, { x: 9.9, y: 6.1 })).toBe(6)
    expect(buildingAt(buildings, 0, { x: 11.5, y: 10.5 })).toBe(7)
    expect(buildingAt(buildings, 0, { x: 12.1, y: 10.5 })).toBeNull()
  })

  it("buildingAt ignores other players'", () => {
    expect(buildingAt(buildings, 0, { x: 20.5, y: 20.5 })).toBeNull()
    expect(buildingAt(buildings, 1, { x: 20.5, y: 20.5 })).toBe(8)
  })
})

describe('pickAt', () => {
  /** A picture drawn with its box (in tiles) and draw depth; `solid` says which points of it are opaque. */
  const pic = (id: number, box: [number, number, number, number], depth: number, over: Partial<Pickable> = {}): Pickable =>
    ({ id, kind: 'unit', owner: 0, left: box[0], top: box[1], right: box[2], bottom: box[3], depth, solid: () => true, ...over })

  it('selects whatever picture covers the point, such as a soldier by its head above its foot tile', () => {
    expect(pickAt([pic(7, [5, 4.6, 6, 5.6], 5.5)], 0, { x: 5.5, y: 4.9 })).toEqual({ unit: 7 })
  })

  it('selects a tower by its top, far above its footprint', () => {
    expect(pickAt([pic(20, [3, 1, 4, 4], 4, { kind: 'building' })], 0, { x: 3.5, y: 1.4 })).toEqual({ building: 20 })
  })

  it('picks the picture drawn in front, by draw depth, as for a fanned-out stack of workers', () => {
    const stack = [pic(1, [5, 5, 6, 6], 5.9), pic(2, [5, 5, 6, 6], 5.6), pic(3, [5, 5, 6, 6], 5.3)]
    expect(pickAt(stack, 0, { x: 5.5, y: 5.5 })).toEqual({ unit: 1 })
    expect(pickAt([pic(4, [8, 4, 10, 5.4], 5.3), pic(21, [8, 2, 10, 5], 5, { kind: 'building' })], 0, { x: 9, y: 4.9 })).toEqual({ unit: 4 })
  })

  it('looks through transparent parts and shadows to the picture behind', () => {
    const front = pic(1, [5, 5, 6, 6], 5.9, { solid: (p) => p.x < 5.5 })
    expect(pickAt([front, pic(2, [5, 5, 6, 6], 5.5)], 0, { x: 5.8, y: 5.5 })).toEqual({ unit: 2 })
  })

  it('ignores other players and empty ground', () => {
    expect(pickAt([pic(5, [5, 5, 6, 6], 5.5, { owner: 1 })], 0, { x: 5.5, y: 5.5 })).toBeNull()
    expect(pickAt([pic(5, [5, 5, 6, 6], 5.5)], 0, { x: 30, y: 30 })).toBeNull()
  })
})
