/**
 * Scenery for the backdrop scenes (`art/scenes.ts`) that the game's own
 * sprites never need: rolling hills, far mountains, a river with ice, tall
 * standards, broken walls, weeds, smoke and fire. Everything is built in the
 * same low-poly, flat-shaded style as the units and buildings, from a seeded
 * random source so a scene renders the same every time.
 *
 * World units are tiles, as everywhere in `art/`: x east, z south, y up.
 */
import * as THREE from 'three'
import { mat, mesh, teamPart, TEAM_GREY } from '../scene.ts'
import { at, group } from '../rig.ts'

/** Pole wood and weathered stone, a little darker than the buildings' so props sit back. */
const POLE = 0x5b4027
const STONE = 0x8c877c
const STONE_DARK = 0x6b675e

/** A random number source, as `seeded` from `art/rig.ts` returns. */
export type Rand = () => number

/**
 * A wide, smooth mound: half a sphere `r` across and `h` high, gently
 * jittered so it doesn't look machined, standing on the ground at its centre.
 */
export function hill(rand: Rand, r: number, h: number, color: number): THREE.Mesh {
  const geometry = new THREE.SphereGeometry(1, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2)
  const p = geometry.attributes.position!
  for (let i = 0; i < p.count; i++) {
    const k = 1 + (rand() - 0.5) * 0.06
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k)
  }
  geometry.computeVertexNormals()
  const m = mesh(geometry, mat(color))
  m.scale.set(r, h, r)
  return m
}

/** A far mountain: a jagged cone `h` high, `r` wide, with a lighter snowy cap when `snow`. */
export function mountain(rand: Rand, r: number, h: number, color: number, snow = false): THREE.Group {
  const geometry = new THREE.ConeGeometry(r, h, 7, 3)
  const p = geometry.attributes.position!
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > h / 2 - 0.01) continue // keep the peak a point
    p.setX(i, p.getX(i) * (0.85 + rand() * 0.3))
    p.setZ(i, p.getZ(i) * (0.85 + rand() * 0.3))
  }
  geometry.computeVertexNormals()
  const g = group(at(mesh(geometry, mat(color)), 0, h / 2, 0))
  if (snow) g.add(at(mesh(new THREE.ConeGeometry(r * 0.32, h * 0.3, 7), mat(0xe8ecf0)), 0, h * 0.86, 0))
  return g
}

/** A flat river band from (`x0`,`z0`) to (`x1`,`z1`), `w` wide, just above the ground. */
export function river(x0: number, z0: number, x1: number, z1: number, w: number, color: number): THREE.Mesh {
  const length = Math.hypot(x1 - x0, z1 - z0)
  const m = new THREE.Mesh(new THREE.PlaneGeometry(length, w), new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.12 }))
  m.rotation.x = -Math.PI / 2
  m.rotation.z = -Math.atan2(z1 - z0, x1 - x0)
  // High enough above the ground that distant depth precision can't let the grass show through.
  m.position.set((x0 + x1) / 2, 0.08, (z0 + z1) / 2)
  m.receiveShadow = true
  return m
}

/** Broken plates of ice floating in a patch `w` by `d` around the origin. */
export function iceFloes(rand: Rand, count: number, w: number, d: number): THREE.Group {
  const g = group()
  for (let i = 0; i < count; i++) {
    const s = 0.3 + rand() * 0.9
    const slab = mesh(new THREE.CylinderGeometry(s, s * 0.9, 0.06, 5 + Math.floor(rand() * 3)), mat(0xdfeaf2, 0x1a2630))
    slab.rotation.y = rand() * Math.PI
    g.add(at(slab, (rand() - 0.5) * w, 0.11, (rand() - 0.5) * d))
  }
  return g
}

/**
 * A tall standard: a pole `h` high with a long hanging flag. The flag is a
 * team part, coloured by the scene. `torn` cuts the flag short and ragged;
 * `lean` tips the whole standard over (radians), for fallen ones.
 */
export function standard(h: number, torn = false, lean = 0): THREE.Group {
  const pole = mesh(new THREE.CylinderGeometry(0.035, 0.045, h, 6), mat(POLE))
  const top = mesh(new THREE.SphereGeometry(0.07, 6, 4), mat(0xc9a227, 0x3a2a00))
  const flagH = torn ? 0.55 : 1.0
  const shape = new THREE.Shape()
  shape.moveTo(0, 0)
  shape.lineTo(0.62, 0)
  if (torn) {
    shape.lineTo(0.5, -flagH * 0.6)
    shape.lineTo(0.42, -flagH * 0.35)
    shape.lineTo(0.3, -flagH)
    shape.lineTo(0.16, -flagH * 0.5)
  } else {
    shape.lineTo(0.62, -flagH)
    shape.lineTo(0.31, -flagH * 0.78) // a swallow-tail notch
  }
  shape.lineTo(0, -flagH)
  shape.lineTo(0, 0)
  const flag = teamPart(mesh(new THREE.ShapeGeometry(shape), mat(TEAM_GREY)))
  ;(flag.material as THREE.MeshLambertMaterial).side = THREE.DoubleSide
  const g = group(at(pole, 0, h / 2, 0), at(top, 0, h + 0.05, 0), at(flag, 0.04, h - 0.12, 0))
  g.rotation.z = lean
  return g
}

/** A broken stretch of wall `w` long: uneven stone blocks, some fallen beside it. */
export function ruinWall(rand: Rand, w: number, h: number): THREE.Group {
  const g = group()
  const n = Math.max(2, Math.round(w / 0.45))
  for (let i = 0; i < n; i++) {
    const height = h * (0.25 + rand() * 0.75)
    const block = mesh(new THREE.BoxGeometry(w / n - 0.02, height, 0.32), mat(rand() < 0.5 ? STONE : STONE_DARK))
    g.add(at(block, -w / 2 + (i + 0.5) * (w / n), height / 2, 0))
  }
  for (let i = 0; i < n / 2; i++) {
    const s = 0.12 + rand() * 0.18
    const rock = mesh(new THREE.DodecahedronGeometry(s, 0), mat(STONE_DARK))
    rock.rotation.set(rand() * 3, rand() * 3, 0)
    g.add(at(rock, (rand() - 0.5) * w, s * 0.6, 0.35 + rand() * 0.5))
  }
  return g
}

/** A clump of tall weeds and dry grass, about `r` across. */
export function weeds(rand: Rand, r: number, color: number): THREE.Group {
  const g = group()
  for (let i = 0; i < 9; i++) {
    const h = 0.25 + rand() * 0.45
    const blade = mesh(new THREE.ConeGeometry(0.04 + rand() * 0.04, h, 4), mat(color))
    blade.rotation.z = (rand() - 0.5) * 0.5
    g.add(at(blade, (rand() - 0.5) * r, h / 2, (rand() - 0.5) * r))
  }
  return g
}

/** A column of smoke rising `h` high and drifting east: stacked puffs that grow and fade. */
export function smoke(rand: Rand, h: number, color = 0x3a3836): THREE.Group {
  const g = group()
  const puffs = Math.round(h / 0.5)
  for (let i = 0; i < puffs; i++) {
    const f = i / puffs
    const s = 0.35 + f * 1.1 + rand() * 0.2
    const material = new THREE.MeshLambertMaterial({ color, transparent: true, opacity: 0.78 * (1 - f * 0.85), depthWrite: false })
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), material)
    puff.rotation.set(rand() * 3, rand() * 3, 0)
    g.add(at(puff, f * f * h * 0.5 + (rand() - 0.5) * 0.3, i * 0.5 + s * 0.5, (rand() - 0.5) * 0.3))
  }
  return g
}

/** Flames `h` high that glow and light what is around them. */
export function fire(rand: Rand, h: number): THREE.Group {
  const g = group()
  for (let i = 0; i < 5; i++) {
    const fh = h * (0.5 + rand() * 0.5)
    const color = i % 2 ? 0xffa21f : 0xff5a14
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.16 + rand() * 0.14, fh, 5), new THREE.MeshBasicMaterial({ color }))
    g.add(at(flame, (rand() - 0.5) * 0.5, fh / 2, (rand() - 0.5) * 0.5))
  }
  const light = new THREE.PointLight(0xff7a2a, 14, h * 9, 1.6)
  g.add(at(light, 0, h * 0.8, 0.3))
  return g
}

/** A simple campfire ring with low flames, for the dawn camp by the river. */
export function campfire(rand: Rand): THREE.Group {
  const g = group()
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2
    g.add(at(mesh(new THREE.DodecahedronGeometry(0.09, 0), mat(STONE_DARK)), Math.cos(a) * 0.32, 0.06, Math.sin(a) * 0.32))
  }
  const flames = fire(rand, 0.45)
  ;(flames.children.at(-1) as THREE.PointLight).intensity = 4
  g.add(flames)
  return g
}
