/**
 * Trees, a stump, berry bushes, and stone and gold deposits.
 *
 * Variety comes from a seed per frame name, so a tree looks the same every
 * time the sheet is rendered. Deposits get smaller in steps as they are used
 * (step 0 is the largest); gold is the stone pile with warm, glinting veins.
 */
import * as THREE from 'three'
import { mat, mesh, type Model } from '../scene.ts'
import { at, group, hashOf, seeded } from '../rig.ts'

const BARK = 0x5b3a1e
const BARK_LIGHT = 0x8a6a42
const LEAF = [0x3f7d32, 0x4b8a36, 0x356b2b, 0x5a9440] as const
const PINE = [0x2e6338, 0x37703f, 0x295a31] as const
const BUSH = 0x3d7a34
const BERRY = 0xe0245e
const ROCK = [0x8b8f94, 0x7a7e83, 0x9a9da1, 0x6e7276] as const
const GOLD_ROCK = [0x8a7a5c, 0x9b8760, 0x7d6f55] as const
const GOLD = 0xf5c542

/** A lumpy ball: an icosphere with its corners nudged by `rand`, so crowns and rocks don't look machine-made. */
function lump(radius: number, detail: number, rand: () => number, roughness: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(radius, detail)
  const p = g.attributes.position!
  // Nudge each distinct corner once; copies of one corner share a key, so faces stay joined.
  const nudge = new Map<string, number>()
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`
    let k = nudge.get(key)
    if (k === undefined) {
      k = 1 + (rand() - 0.5) * roughness
      nudge.set(key, k)
    }
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k)
  }
  g.computeVertexNormals()
  return g
}

/** An oak: a trunk and a crown of several overlapping leafy lumps. */
function oak(variant: number): THREE.Object3D {
  const rand = seeded(hashOf(`oak${variant}`))
  const height = 1.5 + variant * 0.15
  const lean = (rand() - 0.5) * 0.12
  const trunk = at(mesh(new THREE.CylinderGeometry(0.07, 0.12, height * 0.55, 7), mat(BARK)), 0, height * 0.27, 0)
  const crown = group()
  const lumps = 8 + variant
  for (let i = 0; i < lumps; i++) {
    const a = (i / lumps) * Math.PI * 2 + rand()
    const r = 0.26 + rand() * 0.14
    const spread = i === 0 ? 0 : 0.22 + rand() * 0.1
    crown.add(at(mesh(lump(r, 2, rand, 0.22), mat(LEAF[Math.floor(rand() * LEAF.length)]!)), Math.cos(a) * spread, height * 0.75 + (rand() - 0.3) * 0.25, Math.sin(a) * spread))
  }
  const tree = group(trunk, crown)
  tree.rotation.z = lean
  return tree
}

/** A pine: a trunk and three or four stacked cones, narrowing upward. */
function pine(variant: number): THREE.Object3D {
  const rand = seeded(hashOf(`pine${variant}`))
  const height = 1.7 + variant * 0.2
  const tree = group(at(mesh(new THREE.CylinderGeometry(0.05, 0.09, height * 0.4, 6), mat(BARK)), 0, height * 0.2, 0))
  const tiers = 3 + (variant % 2)
  for (let i = 0; i < tiers; i++) {
    const f = i / tiers
    const r = 0.48 * (1 - f * 0.65)
    const cone = mesh(new THREE.ConeGeometry(r, height * 0.42, 9), mat(PINE[i % PINE.length]!))
    cone.rotation.y = rand() * Math.PI
    tree.add(at(cone, 0, height * (0.32 + f * 0.5), 0))
  }
  tree.rotation.z = (rand() - 0.5) * 0.08
  return tree
}

/** What is left of a felled tree: a low trunk with a pale cut top. */
function stump(): THREE.Object3D {
  // Wide and pale-topped, with roots and wood chips, so it reads as a cut tree at 1×.
  const g = group(
    at(mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.24, 10), mat(BARK)), 0, 0.12, 0),
    at(mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.02, 10), mat(0xe2c48e)), 0, 0.25, 0),
    at(mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.021, 10), mat(BARK_LIGHT)), 0, 0.252, 0),
  )
  for (let i = 0; i < 4; i++) {
    const root = mesh(new THREE.ConeGeometry(0.06, 0.24, 5), mat(BARK))
    root.rotation.set(Math.PI / 2, 0, 0)
    root.rotation.y = (i / 4) * Math.PI * 2 + 0.4
    g.add(at(group(at(root, 0, 0, 0.12)), Math.cos(i * 1.57 + 0.4) * 0.22, 0.03, Math.sin(i * 1.57 + 0.4) * 0.22))
  }
  for (let i = 0; i < 6; i++) g.add(at(mesh(new THREE.BoxGeometry(0.06, 0.015, 0.03), mat(0xe2c48e)), Math.cos(i * 2.1) * 0.38, 0.01, Math.sin(i * 2.1) * 0.34))
  return g
}

/** A berry bush with `berries` berries: low leafy lumps dotted with red. */
function bush(berries: number): THREE.Object3D {
  const rand = seeded(hashOf('bush'))
  const b = group()
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2
    b.add(at(mesh(lump(0.2 + rand() * 0.06, 1, rand, 0.2), mat(BUSH)), Math.cos(a) * 0.17, 0.2 + rand() * 0.06, Math.sin(a) * 0.17))
  }
  b.add(at(mesh(lump(0.24, 1, rand, 0.2), mat(BUSH)), 0, 0.3, 0))
  const berryRand = seeded(hashOf('berries'))
  for (let i = 0; i < berries; i++) {
    const a = berryRand() * Math.PI * 2
    const up = 0.15 + berryRand() * 0.3
    // On the outside of the bush, mostly on the side facing the camera so they show.
    const r = 0.3 + berryRand() * 0.05
    b.add(at(mesh(new THREE.SphereGeometry(0.06, 8, 6), mat(BERRY, 0x400018)), Math.cos(a) * r * 0.9, up, Math.abs(Math.sin(a)) * r))
  }
  return b
}

/** A pile of rocks, `scale` sized; gold piles mix warm rocks with glinting nuggets. */
function deposit(kind: 'stone' | 'gold', scale: number): THREE.Object3D {
  const rand = seeded(hashOf(kind))
  const pile = group()
  const colors = kind === 'gold' ? GOLD_ROCK : ROCK
  const rocks = 9
  for (let i = 0; i < rocks; i++) {
    const a = rand() * Math.PI * 2
    const d = i === 0 ? 0 : 0.12 + rand() * 0.28
    const r = (i === 0 ? 0.3 : 0.12 + rand() * 0.12) * scale
    const rock = mesh(lump(r, 0, rand, 0.35), mat(colors[Math.floor(rand() * colors.length)]!))
    rock.rotation.set(rand() * 3, rand() * 3, rand() * 3)
    pile.add(at(rock, Math.cos(a) * d * scale, r * 0.6, Math.sin(a) * d * scale))
  }
  if (kind === 'gold') {
    const shine = seeded(hashOf('nuggets'))
    for (let i = 0; i < 9; i++) {
      const a = shine() * Math.PI * 2
      const d = shine() * 0.3 * scale
      const n = mesh(new THREE.OctahedronGeometry(0.06 * (0.7 + scale * 0.4)), mat(GOLD, 0x6a4a00))
      n.rotation.set(shine() * 3, shine() * 3, 0)
      pile.add(at(n, Math.cos(a) * d, 0.12 * scale + shine() * 0.3 * scale, Math.abs(Math.sin(a)) * d + 0.1 * scale))
    }
  }
  return pile
}

/** A model whose picture never changes with pose or time. */
function still(build: () => THREE.Object3D, size: { w: number; h: number }, anchorY: number): Model {
  return { build, size, anchor: { x: 0.5, y: anchorY }, team: false }
}

/** Deposit sizes for steps 0 (full), 1 and 2 (nearly used up). */
const DEPOSIT_SCALE = [1.25, 0.95, 0.65] as const

/** The model for nature frame `name`, or null for a ground tile. */
export function natureModel(name: string): Model | null {
  const [kind, which] = name.split('/')
  const n = Number(which)
  const tall = { w: 2.6, h: 3.2 }
  switch (kind) {
    case 'tree': return still(() => (which === 'oak' ? oak(Number(name.split('/')[2])) : pine(Number(name.split('/')[2]))), tall, 0.62)
    case 'stump': return still(stump, { w: 1.2, h: 1.2 }, 0.5)
    case 'berries': return still(() => bush(which === 'full' ? 14 : which === 'half' ? 6 : 0), { w: 1.8, h: 1.8 }, 0.5)
    case 'stone':
    case 'gold': return still(() => deposit(kind, DEPOSIT_SCALE[n as 0 | 1 | 2] ?? 1), { w: 2.4, h: 2.2 }, 0.5)
    default: return null
  }
}
