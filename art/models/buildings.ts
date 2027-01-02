/**
 * The eleven buildings, each in the player's three wall styles, with a
 * construction stage (frame and scaffolding), a rubble stage, and for the
 * farm two thinner crop stages.
 *
 * A building stands on its footprint: `size` tiles square, from x −size/2 to
 * size/2 and from z −size (north) to 0 (south), so the anchor is the middle of
 * the footprint's south edge. Banners, flags, pennants and tent cloth are the
 * team-coloured parts.
 *
 * Wall styles: plain walls are plaster over a stone base; rounded walls have
 * round corner turrets and arched doors; timber frame shows dark beams and
 * braces over pale plaster.
 */
import * as THREE from 'three'
import { mat, metal, mesh, teamPart, TEAM_GREY, type Model } from '../scene.ts'
import { at, group, hashOf, seeded } from '../rig.ts'
import type { BuildingKind } from '../../src/sim/buildings.ts'
import type { BuildingStyle } from '../../src/game/unlocks.ts'
import buildingData from '../../src/data/buildings.json' with { type: 'json' }

const PLASTER = 0xd8ccae
const PLASTER_PALE = 0xebe2cc
const STONE = 0x8f8b84
const STONE_DARK = 0x6f6b66
const BEAM = 0x3f2a14
const WOOD = 0x8a6238
const WOOD_LIGHT = 0xa8814f
const THATCH = 0xa07a3c
const SLATE = 0x56606b
const TILE_RED = 0x9c4a30
const DOOR = 0x4a2f18
const WINDOW = 0x2b2f38
const SOIL = 0x6b4a2b
const CROP = 0x7f9a3a
const CROP_RIPE = 0xc9a640
const STRAW = 0xd9bf6a
const ROCK = 0x7d7a74
const DARK = 0x15110d
/** Worked iron: the ram's head and the anvil. */
const IRON = 0x6f767e

/** A box `w`×`h`×`d` with its base centred at (`x`, `y`, `z`). */
function box(w: number, h: number, d: number, color: number, x: number, y: number, z: number): THREE.Mesh {
  return at(mesh(new THREE.BoxGeometry(w, h, d), mat(color)), x, y + h / 2, z)
}

/** An upright cylinder of radius `r` and height `h`, its base centred at (`x`, `y`, `z`). */
function post(r: number, h: number, color: number, x: number, y: number, z: number, sides = 8): THREE.Mesh {
  return at(mesh(new THREE.CylinderGeometry(r, r, h, sides), mat(color)), x, y + h / 2, z)
}

/**
 * A gable roof over a `w`×`d` rectangle whose eaves are at height `y`: a
 * triangular prism `rise` high, overhanging a little. The ridge runs north–south
 * when `ns`, so the gable end faces the camera and both slopes show; otherwise
 * east–west. The gable ends are plaster, the slopes `color`.
 */
function gable(w: number, d: number, rise: number, color: number, x: number, y: number, z: number, ns = true): THREE.Mesh {
  const across = (ns ? w : d) / 2 + 0.08
  const along = (ns ? d : w) + 0.16
  const shape = new THREE.Shape()
  shape.moveTo(-across, 0)
  shape.lineTo(across, 0)
  shape.lineTo(0, rise * 0.8)
  shape.lineTo(-across, 0)
  const g = new THREE.ExtrudeGeometry(shape, { depth: along, bevelEnabled: false })
  g.translate(0, 0, -along / 2)
  if (!ns) g.rotateY(Math.PI / 2)
  // ExtrudeGeometry's first material is for its end caps, the second for its sides.
  const m = new THREE.Mesh(g, [mat(PLASTER), mat(color)])
  m.castShadow = true
  m.receiveShadow = true
  return at(m, x, y * WALL_STRETCH, z)
}

/** A four-sided pyramid roof over a square of side `s`, eaves at `y`. */
function pyramid(s: number, rise: number, color: number, x: number, y: number, z: number): THREE.Mesh {
  const m = mesh(new THREE.ConeGeometry(s * 0.75, rise, 4), mat(color))
  m.rotation.y = Math.PI / 4
  return at(m, x, y * WALL_STRETCH + rise / 2, z)
}

/** A team banner: a pole `h` high with a flag at its top. */
function banner(h: number, x: number, y: number, z: number): THREE.Group {
  const flag = teamPart(mesh(new THREE.BoxGeometry(0.34, 0.22, 0.02), mat(TEAM_GREY)))
  return group(post(0.018, h, BEAM, x, y, z, 6), at(flag, x + 0.18, y + h - 0.14, z))
}

/** A row of crenellations (battlements) along the top edge of a `w`-wide wall at height `y`. */
function crenels(w: number, y: number, z: number, x = 0, color = STONE): THREE.Group {
  const g = group()
  const n = Math.max(2, Math.round(w / 0.2))
  for (let i = 0; i < n; i += 2) g.add(box(w / n, 0.1, 0.12, color, x - w / 2 + (i + 0.5) * (w / n), y, z))
  return g
}

/**
 * Walls of a `w`×`d` block `h` high, centred at (`x`, `z`), in `style`: a door
 * in the south wall, windows either side of it.
 */
function walls(style: BuildingStyle, w: number, d: number, wallHeight: number, x: number, z: number): THREE.Group {
  // Seen from 55° up, walls look short; drawing them taller than life keeps doors and windows readable.
  const h = wallHeight * WALL_STRETCH
  const g = group()
  const plaster = style === 'timber' ? PLASTER_PALE : PLASTER
  g.add(box(w, 0.14, d, STONE_DARK, x, 0, z)) // the stone footing every style stands on
  g.add(box(w - 0.02, h - 0.14, d - 0.02, plaster, x, 0.14, z))
  const south = z + d / 2
  // The door: a dark recess, arched in the rounded style.
  const doorW = Math.min(0.28, w * 0.25)
  g.add(box(doorW, 0.42, 0.03, DOOR, x, 0.02, south))
  if (style === 'rounded') g.add(at(mesh(new THREE.CylinderGeometry(doorW / 2, doorW / 2, 0.03, 12, 1, false, 0, Math.PI), mat(DOOR)).rotateX(Math.PI / 2).rotateZ(Math.PI / 2), x, 0.44, south))
  for (const side of [-1, 1]) {
    if (w < 0.9) continue
    g.add(box(0.14, 0.14, 0.03, WINDOW, x + side * w * 0.3, h * 0.48, south))
  }
  if (style === 'plain') {
    g.add(box(w + 0.02, 0.06, d + 0.02, STONE, x, h - 0.06, z)) // a stone band under the eaves
  } else if (style === 'rounded') {
    for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      g.add(post(0.11, h + 0.12, STONE, x + (cx * w) / 2, 0, z + (cz * d) / 2, 12))
      g.add(at(mesh(new THREE.ConeGeometry(0.13, 0.16, 12), mat(SLATE)), x + (cx * w) / 2, h + 0.2, z + (cz * d) / 2))
    }
  } else {
    // Timber frame: corner posts, a beam at mid height and under the eaves, and braces on the south wall.
    for (const cx of [-1, 1]) for (const cz of [-1, 1]) g.add(box(0.06, h, 0.06, BEAM, x + (cx * w) / 2, 0, z + (cz * d) / 2))
    g.add(box(w + 0.04, 0.05, 0.04, BEAM, x, h * 0.55, south + 0.01))
    g.add(box(w + 0.04, 0.05, 0.04, BEAM, x, h - 0.05, south + 0.01))
    for (const side of [-1, 1]) {
      const brace = box(0.04, h * 0.5, 0.03, BEAM, x + side * w * 0.33, h * 0.03, south + 0.02)
      brace.rotation.z = side * 0.6
      g.add(brace)
    }
  }
  return g
}

/** How much taller than given walls are drawn; roofs sit on the stretched walls. */
const WALL_STRETCH = 1.4

/** The roof colour each style favours, so styles also differ from afar. */
const ROOF: Readonly<Record<BuildingStyle, number>> = { plain: THATCH, rounded: SLATE, timber: TILE_RED }

/** A stack of logs lying east–west. */
function logs(n: number, x: number, z: number): THREE.Group {
  const g = group()
  let i = 0
  for (let row = 0; i < n; row++) {
    for (let k = 0; k < 4 - row && i < n; k++, i++) {
      const log = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.6, 8), mat(i % 2 ? WOOD : WOOD_LIGHT))
      log.rotation.z = Math.PI / 2
      g.add(at(log, x, 0.06 + row * 0.1, z + (k - (3 - row) / 2) * 0.12))
    }
  }
  return g
}

/** A fence of posts and two rails around a `w`×`d` rectangle centred at (`x`, `z`), open on the south side's middle. */
function fence(w: number, d: number, x: number, z: number): THREE.Group {
  const g = group()
  const sides: [number, number, number, number][] = [
    [x - w / 2, z - d / 2, x + w / 2, z - d / 2],
    [x - w / 2, z - d / 2, x - w / 2, z + d / 2],
    [x + w / 2, z - d / 2, x + w / 2, z + d / 2],
    [x - w / 2, z + d / 2, x - w * 0.12, z + d / 2],
    [x + w * 0.12, z + d / 2, x + w / 2, z + d / 2],
  ]
  for (const [x0, z0, x1, z1] of sides) {
    const len = Math.hypot(x1 - x0, z1 - z0)
    const n = Math.max(1, Math.round(len / 0.3))
    for (let i = 0; i <= n; i++) g.add(post(0.02, 0.2, WOOD, x0 + ((x1 - x0) * i) / n, 0, z0 + ((z1 - z0) * i) / n, 5))
    for (const y of [0.08, 0.17]) {
      const rail = box(len, 0.025, 0.025, WOOD_LIGHT, (x0 + x1) / 2, y, (z0 + z1) / 2)
      rail.rotation.y = -Math.atan2(z1 - z0, x1 - x0)
      g.add(rail)
    }
  }
  return g
}

/** A field of crop rows over a `w`×`d` patch; `rows` of them stand, the rest are bare soil. */
function field(w: number, d: number, x: number, z: number, rows: number, total: number): THREE.Group {
  const g = group(box(w, 0.02, d, SOIL, x, 0, z))
  for (let i = 0; i < total; i++) {
    const rz = z - d / 2 + ((i + 0.5) * d) / total
    if (i < total - rows) {
      g.add(box(w * 0.92, 0.03, 0.05, 0x5a3c22, x, 0.02, rz))
      continue
    }
    g.add(box(w * 0.92, 0.1, 0.08, i % 3 === 0 ? CROP_RIPE : CROP, x, 0.02, rz))
  }
  return g
}

/** A straw target on legs, facing south. */
function target(x: number, z: number): THREE.Group {
  const face = (r: number, color: number, dz: number): THREE.Mesh => {
    const m = mesh(new THREE.CylinderGeometry(r, r, 0.03, 18), mat(color))
    m.rotation.x = Math.PI / 2
    return at(m, x, 0.32, z + dz)
  }
  return group(post(0.015, 0.3, WOOD, x - 0.1, 0, z - 0.04, 5), post(0.015, 0.3, WOOD, x + 0.1, 0, z - 0.04, 5), face(0.16, STRAW, 0), face(0.11, 0xf2efe6, 0.012), face(0.07, 0xb3261e, 0.024), face(0.03, 0xf2efe6, 0.036))
}

/** A tent: a cone of team-coloured cloth over a short pole. */
function tent(r: number, h: number, x: number, z: number): THREE.Group {
  const cloth = teamPart(mesh(new THREE.ConeGeometry(r, h, 7), mat(TEAM_GREY)))
  return group(at(cloth, x, h / 2, z), post(0.015, h + 0.1, WOOD, x, 0, z, 5), box(0.1, 0.18, 0.02, DARK, x, 0, z + r * 0.8))
}

/** A cart on short rails, heaped with ore. */
function oreCart(x: number, z: number): THREE.Group {
  return group(
    box(0.04, 0.02, 0.7, BEAM, x - 0.08, 0, z), box(0.04, 0.02, 0.7, BEAM, x + 0.08, 0, z),
    box(0.26, 0.12, 0.22, WOOD, x, 0.06, z + 0.1),
    at(mesh(new THREE.DodecahedronGeometry(0.1), mat(ROCK)), x, 0.2, z + 0.1),
  )
}

/** The finished building, without its team banner (added by `finished`). */
function body(kind: BuildingKind, style: BuildingStyle, size: number, stage: string): THREE.Group {
  const roof = ROOF[style]
  const s = size
  const z = -s / 2
  switch (kind) {
    case 'townCenter':
      return group(
        walls(style, 2.3, 1.6, 0.75, 0, z + 0.1),
        gable(2.3, 1.6, 0.6, roof, 0, 0.75, z + 0.1),
        // A square keep rising from the middle of the hall, with a pointed roof.
        walls(style, 0.7, 0.7, 1.45, 0, z - 0.15),
        pyramid(0.7, 0.55, roof, 0, 1.45, z - 0.15),
        teamPart(box(2.4, 0.06, 0.06, TEAM_GREY, 0, 0.73 * WALL_STRETCH, z + 0.92)),
        box(0.9, 0.04, 0.5, STONE, 0, 0, z + 1.15),
      )
    case 'house':
      return group(walls(style, 1.3, 1.0, 0.55, 0, z + 0.05), gable(1.3, 1.0, 0.45, roof, 0, 0.55, z + 0.05), box(0.14, 0.45, 0.14, STONE, 0.4, 0.55 * WALL_STRETCH + 0.15, z - 0.1))
    case 'farm': {
      const rows = stage === 'built' ? 8 : stage === 'built-half' ? 5 : 2
      return group(field(1.85, 1.35, 0, z + 0.2, rows, 8), fence(1.95, 1.45, 0, z + 0.2), walls(style, 0.5, 0.4, 0.35, -0.65, z - 0.7), gable(0.5, 0.4, 0.25, roof, -0.65, 0.35, z - 0.7))
    }
    case 'lumberCamp':
      return group(
        walls(style, 0.9, 0.55, 0.45, -0.5, z - 0.4),
        gable(0.9, 0.55, 0.3, roof, -0.5, 0.45, z - 0.4),
        logs(9, 0.55, z + 0.25),
        post(0.12, 0.18, WOOD, -0.45, 0, z + 0.45, 10),
        box(0.03, 0.03, 0.22, BEAM, -0.45, 0.2, z + 0.45),
      )
    case 'mine': {
      const mound = mesh(new THREE.SphereGeometry(0.85, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(ROCK))
      mound.scale.set(1.1, 0.8, 0.8)
      const rand = seeded(hashOf('mine'))
      const boulders = group()
      for (let i = 0; i < 9; i++) {
        const a = Math.PI + rand() * Math.PI // on the back half, so the tunnel mouth stays clear
        const r = 0.12 + rand() * 0.12
        const b = mesh(new THREE.DodecahedronGeometry(r), mat(rand() > 0.5 ? STONE_DARK : STONE))
        b.rotation.set(rand() * 3, rand() * 3, 0)
        boulders.add(at(b, Math.cos(a) * 0.75, 0.15 + rand() * 0.35, z - 0.25 + Math.sin(a) * 0.55))
      }
      return group(
        at(mound, 0, 0, z - 0.25),
        boulders,
        // The timber-framed tunnel mouth on the mound's south face.
        box(0.5, 0.5, 0.05, DARK, 0, 0, z + 0.38),
        box(0.07, 0.55, 0.08, BEAM, -0.28, 0, z + 0.4), box(0.07, 0.55, 0.08, BEAM, 0.28, 0, z + 0.4), box(0.66, 0.08, 0.1, BEAM, 0, 0.53, z + 0.4),
        walls(style, 0.4, 0.3, 0.3, 0.68, z + 0.55),
        gable(0.4, 0.3, 0.2, roof, 0.68, 0.3, z + 0.55),
        oreCart(0, z + 0.75),
      )
    }
    case 'barracks':
      return group(
        walls(style, 2.4, 1.0, 0.65, 0, z - 0.6),
        gable(2.4, 1.0, 0.5, roof, 0, 0.65, z - 0.6, false),
        fence(2.4, 1.1, 0, z + 0.75),
        // A training dummy and a rack of spears in the yard.
        post(0.03, 0.45, WOOD, -0.5, 0, z + 0.75), box(0.32, 0.04, 0.04, WOOD, -0.5, 0.32, z + 0.75), at(mesh(new THREE.SphereGeometry(0.08, 8, 6), mat(STRAW)), -0.5, 0.5, z + 0.75),
        box(0.5, 0.04, 0.05, WOOD, 0.55, 0.3, z + 0.3), ...[0, 1, 2, 3].map((i) => post(0.01, 0.6, WOOD_LIGHT, 0.38 + i * 0.11, 0, z + 0.3, 4)),
      )
    case 'archeryRange':
      return group(
        box(2.6, 0.01, 0.6, 0x9c8a5a, 0, 0, z + 0.4),
        walls(style, 1.0, 0.6, 0.5, -0.8, z - 0.8),
        gable(1.0, 0.6, 0.35, roof, -0.8, 0.5, z - 0.8),
        ...[-1, 1].map((i) => post(0.03, 0.55, WOOD, 0.6 + i * 0.35, 0, z - 0.75)),
        gable(1.0, 0.55, 0.18, roof, 0.6, 0.55, z - 0.75, false),
        target(-0.9, z + 0.35), target(0, z + 0.35), target(0.9, z + 0.35),
      )
    case 'stable':
      return group(
        walls(style, 1.8, 1.0, 0.7, -0.35, z - 0.65),
        gable(1.8, 1.0, 0.6, roof, -0.35, 0.7, z - 0.65),
        box(0.55, 0.5, 0.03, DOOR, -0.35, 0.02, z - 0.14),
        fence(1.2, 1.0, 0.85, z + 0.85),
        box(0.25, 0.18, 0.18, STRAW, -1.0, 0, z + 0.25), box(0.25, 0.18, 0.18, STRAW, -0.7, 0, z + 0.3),
      )
    case 'tower':
      return group(
        style === 'rounded' ? post(0.36, 1.9, STONE, 0, 0, z, 16) : box(0.68, 1.9, 0.68, STONE, 0, 0, z),
        style === 'timber' ? group(box(0.7, 0.05, 0.05, BEAM, 0, 1.3, z + 0.35), box(0.7, 0.05, 0.05, BEAM, 0, 0.6, z + 0.35)) : group(),
        box(0.8, 0.08, 0.8, STONE_DARK, 0, 1.9, z),
        crenels(0.8, 1.98, z + 0.37), crenels(0.8, 1.98, z - 0.37),
        box(0.12, 0.2, 0.04, WINDOW, 0, 1.25, z + 0.35), box(0.16, 0.3, 0.04, DOOR, 0, 0, z + 0.35),
      )
    case 'workshop':
      return group(
        walls(style, 1.2, 0.9, 0.7, -0.8, z - 0.7),
        gable(1.2, 0.9, 0.45, roof, -0.8, 0.7, z - 0.7),
        // An open-sided shed on posts sheltering a half-built siege ram (a log with an iron head on big wheels).
        ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([dx, dz]) => post(0.04, 0.85, WOOD, 0.75 + dx! * 0.6, 0, z + 0.2 + dz! * 0.5)),
        gable(1.3, 1.1, 0.35, roof, 0.75, 0.85, z + 0.2),
        ...[-1, 1].flatMap((side) => [-1, 1].map((end) => at(mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 14), mat(WOOD)).rotateZ(Math.PI / 2), 0.75 + side * 0.32, 0.2, z + 0.2 + end * 0.3))),
        box(0.56, 0.05, 0.8, WOOD_LIGHT, 0.75, 0.2, z + 0.2),
        at(mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.2, 8), mat(WOOD_LIGHT)).rotateX(Math.PI / 2), 0.75, 0.42, z + 0.35),
        at(mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.18, 8), metal(IRON)).rotateX(Math.PI / 2), 0.75, 0.42, z + 1.0), // the iron head
        // An anvil and a stack of planks by the hall.
        box(0.2, 0.12, 0.1, STONE_DARK, -0.4, 0, z + 0.55), at(mesh(new THREE.BoxGeometry(0.28, 0.05, 0.12), metal(IRON)), -0.4, 0.145, z + 0.55), // the anvil's iron face
        box(0.5, 0.12, 0.25, WOOD_LIGHT, -1.05, 0, z + 0.5),
      )
    case 'raiderCamp': {
      const g = group(tent(0.4, 0.65, -0.65, z - 0.4), tent(0.35, 0.55, 0.6, z - 0.55), tent(0.3, 0.5, 0.1, z - 0.95))
      // A palisade of sharpened stakes around the camp, open to the south.
      const rand = seeded(hashOf('palisade'))
      for (let a = 0; a < 26; a++) {
        const angle = (a / 26) * Math.PI * 2
        if (Math.abs(angle - Math.PI / 2) < 0.35) continue // the gap facing south
        const x = Math.cos(angle) * 1.35
        const sz = z + Math.sin(angle) * 1.35
        const h = 0.4 + rand() * 0.12
        g.add(post(0.04, h, WOOD, x, 0, sz, 5), at(mesh(new THREE.ConeGeometry(0.04, 0.1, 5), mat(WOOD_LIGHT)), x, h + 0.05, sz))
      }
      // The fire pit: a ring of stones, embers and a little smoke.
      for (let i = 0; i < 8; i++) g.add(at(mesh(new THREE.DodecahedronGeometry(0.05), mat(STONE)), Math.cos(i) * 0.16, 0.03, z + 0.35 + Math.sin(i) * 0.16))
      g.add(at(mesh(new THREE.SphereGeometry(0.08, 8, 6), mat(0xff6a1a, 0xa83000)), 0, 0.05, z + 0.35))
      for (let i = 0; i < 3; i++) g.add(at(mesh(new THREE.SphereGeometry(0.07 + i * 0.03, 8, 6), mat(0x8a8a8a)), 0.03 * i, 0.25 + i * 0.18, z + 0.33 - i * 0.04))
      return g
    }
  }
}

/** Where each kind's team banner stands; the raider camp's tents carry its colour instead. */
const BANNER: Partial<Record<BuildingKind, [number, number, number, number]>> = {
  townCenter: [1.9, 0, 0.75, 1.0], house: [0.55, 0, 0.75, 0.25], farm: [0.35, 0.8, 0.3, -0.7], lumberCamp: [0.6, 0, 0.15, -0.55],
  mine: [0.5, 0, 0.35, 0.2], barracks: [1.3, 0, 1.15, -0.15], archeryRange: [1.0, 0, 1.15, -0.3], stable: [1.2, 0, 0.6, -0.4],
  tower: [0.5, 2.0, 0, 0], workshop: [1.0, 0, 1.3, -0.3],
}

/** The finished building with its banner. */
function finished(kind: BuildingKind, style: BuildingStyle, size: number, stage: string): THREE.Group {
  const g = body(kind, style, size, stage)
  const b = BANNER[kind]
  if (b) g.add(banner(b[0], b[2], b[1], -size / 2 + b[3]))
  return g
}

/** A building going up: its floor, a frame of posts and beams, scaffolding poles, a ladder and a team pennant. */
function construction(size: number): THREE.Group {
  const s = size * 0.8
  const z = -size / 2
  const h = Math.min(0.9, 0.35 + size * 0.15)
  const g = group(box(s, 0.05, s, WOOD_LIGHT, 0, 0, z))
  const n = size + 1
  for (let i = 0; i < n; i++) {
    const f = -s / 2 + (i * s) / (n - 1)
    for (const edge of [-1, 1]) {
      g.add(box(0.06, h, 0.06, WOOD, f, 0.05, z + (edge * s) / 2))
      g.add(box(0.06, h, 0.06, WOOD, (edge * s) / 2, 0.05, z + f))
    }
  }
  g.add(box(s, 0.05, 0.06, WOOD, 0, h, z + s / 2), box(s, 0.05, 0.06, WOOD, 0, h, z - s / 2), box(0.06, 0.05, s, WOOD, -s / 2, h, z), box(0.06, 0.05, s, WOOD, s / 2, h, z))
  // Scaffolding outside the south wall: two poles and two planks.
  for (const side of [-1, 1]) g.add(post(0.02, h + 0.25, WOOD_LIGHT, side * s * 0.35, 0, z + s / 2 + 0.15, 5))
  g.add(box(s * 0.75, 0.03, 0.12, WOOD_LIGHT, 0, h * 0.45, z + s / 2 + 0.15), box(s * 0.75, 0.03, 0.12, WOOD_LIGHT, 0, h * 0.9, z + s / 2 + 0.15))
  const ladder = group(box(0.03, h, 0.03, WOOD, -0.07, 0, 0), box(0.03, h, 0.03, WOOD, 0.07, 0, 0), ...[0.2, 0.4, 0.6, 0.8].map((f) => box(0.14, 0.02, 0.02, WOOD, 0, h * f, 0)))
  ladder.rotation.x = -0.25
  g.add(at(ladder, s * 0.45, 0, z + s / 2 + 0.3))
  g.add(banner(h + 0.35, -s / 2, 0, z - s / 2))
  return g
}

/** What is left of a destroyed building: a low heap of stones and broken beams. */
function rubble(size: number): THREE.Group {
  const rand = seeded(hashOf(`rubble${size}`))
  const z = -size / 2
  const g = group()
  for (let i = 0; i < 10 + size * 8; i++) {
    const r = 0.06 + rand() * 0.1
    const stone = mesh(new THREE.DodecahedronGeometry(r), mat(rand() > 0.5 ? STONE : STONE_DARK))
    stone.rotation.set(rand() * 3, rand() * 3, 0)
    g.add(at(stone, (rand() - 0.5) * size * 0.75, r * 0.6, z + (rand() - 0.5) * size * 0.75))
  }
  for (let i = 0; i < 3 + size; i++) {
    const beam = box(0.6 + rand() * 0.4, 0.06, 0.06, BEAM, (rand() - 0.5) * size * 0.6, 0.02 + rand() * 0.12, z + (rand() - 0.5) * size * 0.6)
    beam.rotation.set(0, rand() * 3, (rand() - 0.5) * 0.4)
    g.add(beam)
  }
  return g
}

/** Footprint size of `kind`, in tiles. */
const sizeOf = (kind: BuildingKind): number => (buildingData.buildings as Record<string, { size: number }>)[kind]!.size

/** The model for building frame `kind/style/stage`. */
export function buildingModel(name: string): Model {
  const [kind, style, stage] = name.split('/') as [BuildingKind, BuildingStyle, string]
  const size = sizeOf(kind)
  // Room above for the tallest building of this size, and below for the shadow; cropping trims what is unused.
  const w = size + 1.2
  const h = size * 0.85 + (kind === 'tower' ? 1.7 : 1.3) + 0.6
  return {
    build: () => (stage === 'rubble' ? rubble(size) : stage === 'construct' ? construction(size) : finished(kind, style, size, stage)),
    size: { w, h },
    anchor: { x: 0.5, y: (h - 0.6) / h },
    team: stage !== 'rubble',
  }
}
