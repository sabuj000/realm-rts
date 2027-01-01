/**
 * The eight units and the bandits, posed for every frame.
 *
 * People share one jointed figure (legs swing from the hips, arms from the
 * shoulders) dressed per kind; riders and the caravan share one horse. A
 * model faces south (+z); the studio turns it for the other directions.
 * Proportions are heroic rather than lifelike: heads, weapons and shields are
 * drawn large so a figure 24 px tall still says what it is.
 *
 * Team-coloured parts: tunics, shield faces, the rider's tabard, the healer's
 * sash, the wagon cover, the ram's hide roof and the bandits' cloaks.
 *
 * Angles: an arm or leg hangs straight down at 0; a negative angle swings it
 * forward. A held item is given the direction it points in the world (0 up,
 * π/2 forward), and is turned against its arm's swing to get there.
 */
import * as THREE from 'three'
import { mat, metal, mesh, teamPart, TEAM_GREY, type Model } from '../scene.ts'
import { at, group, joint } from '../rig.ts'

const SKIN = 0xe0b088
const HAIR = 0x4a3020
const CLOTH = 0x7a6a50
const TROUSERS = 0x4f4436
const BOOT = 0x2e241a
const LEATHER = 0x6b4a2a
const IRON = 0xa9b0b8
const IRON_DARK = 0x6f767e
const WOOD = 0x8a6238
const WOOD_DARK = 0x5b3e22
const ROBE = 0xe8e2d0
const HORSE = 0x7a4f2e
const HORSE_DARK = 0x3a2618
const STRAW = 0xd9bf6a
const SACK = 0xb59a6a
const CLOAK_RAGS = 0x3a3530

const TAU = Math.PI * 2

/** A cylinder of `length` hanging down from its top end, so a joint above it swings it. */
function limb(length: number, rTop: number, rBottom: number, color: number): THREE.Mesh {
  const g = new THREE.CylinderGeometry(rTop, rBottom, length, 7)
  g.translate(0, -length / 2, 0)
  return mesh(g, mat(color))
}

/** An item held in a hand: `item` points up its own +y; `alpha` is the world direction it should point, `armAngle` the arm's swing. */
function held(item: THREE.Object3D, armAngle: number, alpha: number, handY: number): THREE.Group {
  const g = group(item)
  g.position.y = -handY
  g.rotation.x = alpha - armAngle
  return g
}

/** A spear `length` long, pointing up its +y from the hand, held a third of the way along. */
function spear(length: number): THREE.Group {
  const shaft = at(mesh(new THREE.CylinderGeometry(0.016, 0.016, length, 5), mat(WOOD)), 0, length * 0.2, 0)
  const tip = at(mesh(new THREE.ConeGeometry(0.04, 0.16, 5), metal(IRON)), 0, length * 0.7 + 0.08, 0)
  return group(shaft, tip)
}

/** A sword: blade up its +y from the hand, with a crossguard. */
function sword(): THREE.Group {
  return group(
    at(mesh(new THREE.BoxGeometry(0.08, 0.62, 0.02), metal(IRON)), 0, 0.36, 0),
    at(mesh(new THREE.BoxGeometry(0.22, 0.04, 0.04), metal(IRON_DARK)), 0, 0.05, 0),
    at(mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.1, 5), mat(LEATHER)), 0, -0.02, 0),
  )
}

/** A bow: an arc of wood in the plane of its +y, curving away from the archer, with its string. */
function bow(drawn: number): THREE.Group {
  const arc = mesh(new THREE.TorusGeometry(0.34, 0.014, 4, 14, Math.PI * 0.9), mat(WOOD_DARK))
  arc.rotation.set(0, Math.PI / 2, Math.PI / 2 + Math.PI * 0.05)
  const string = at(mesh(new THREE.BoxGeometry(0.006, 0.6, 0.006), mat(0xe8e0c8)), 0, 0, -0.02 - drawn * 0.18)
  return group(at(arc, 0, 0, 0.0), string)
}

/** A woodcutter's axe, a pick, a hoe or a hammer: a handle up +y and a head at its end. */
function tool(kind: 'axe' | 'pick' | 'hoe' | 'hammer'): THREE.Group {
  const handle = at(mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.45, 5), mat(WOOD)), 0, 0.18, 0)
  const head = kind === 'axe'
    ? at(mesh(new THREE.BoxGeometry(0.025, 0.1, 0.12), metal(IRON)), 0, 0.36, 0.05)
    : kind === 'pick'
      ? at(mesh(new THREE.BoxGeometry(0.03, 0.03, 0.3), metal(IRON_DARK)), 0, 0.38, 0)
      : kind === 'hoe'
        ? at(mesh(new THREE.BoxGeometry(0.1, 0.02, 0.08), metal(IRON_DARK)), 0, 0.4, 0.04)
        : at(mesh(new THREE.BoxGeometry(0.05, 0.06, 0.12), metal(IRON_DARK)), 0, 0.38, 0)
  return group(handle, head)
}

/** What a figure wears and carries. */
type Outfit = {
  /** Head covering. */
  head: 'cap' | 'helmet' | 'nasal' | 'hood' | 'none'
  /** The torso is a team-coloured tunic, a long robe, or a ragged team cloak over a dark tunic. */
  body: 'tunic' | 'robe' | 'cloak'
  shield?: 'round' | 'kite'
  quiver?: boolean
  satchel?: boolean
}

/** The angles of a figure's joints for one frame, and what is in its hands. */
type Stance = {
  legL: number
  legR: number
  armL: number
  armR: number
  /** Arms spread sideways, in radians. */
  splay?: number
  /** Forward lean of the whole body (bending to pick berries). */
  lean?: number
  /** Item in the right hand and the world direction it points. */
  right?: { item: THREE.Object3D; alpha: number }
  /** Item in the left hand and the world direction it points. */
  left?: { item: THREE.Object3D; alpha: number }
  /** Carrying a sack on the left shoulder. */
  sack?: boolean
}

/** Upper-arm length, used to place things in the hand. */
const ARM = 0.36
const LEG = 0.46

/** A standing person in `outfit`, posed by `stance`; feet on the ground at the origin. */
function figure(outfit: Outfit, stance: Stance): THREE.Group {
  const hip = LEG + 0.04
  const body = group()
  // Legs and boots.
  for (const [side, angle] of [[-1, stance.legL], [1, stance.legR]] as const) {
    const leg = joint(group(limb(LEG, 0.06, 0.05, TROUSERS), at(mesh(new THREE.BoxGeometry(0.09, 0.07, 0.15), mat(BOOT)), 0, -LEG + 0.02, 0.03)), side * 0.08, hip, 0)
    leg.rotation.x = angle
    body.add(leg)
  }
  // Torso: a tunic, a long robe to the ground, or a ragged cloak.
  if (outfit.body === 'robe') {
    body.add(at(mesh(new THREE.CylinderGeometry(0.15, 0.25, hip + 0.42, 9), mat(ROBE)), 0, (hip + 0.42) / 2, 0))
    const sash = teamPart(mesh(new THREE.BoxGeometry(0.06, 0.5, 0.33), mat(TEAM_GREY)))
    sash.rotation.z = 0.7
    body.add(at(sash, 0, hip + 0.2, 0))
  } else {
    const tunic = mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.46, 9), mat(outfit.body === 'tunic' ? TEAM_GREY : CLOTH))
    body.add(at(outfit.body === 'tunic' ? teamPart(tunic) : tunic, 0, hip + 0.19, 0))
    body.add(at(mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 9), mat(LEATHER)), 0, hip + 0.02, 0))
    if (outfit.body === 'cloak') {
      // A hooded cloak with a ragged hem hangs from the shoulders down the back and sides.
      const cloak = teamPart(mesh(new THREE.CylinderGeometry(0.17, 0.3, 0.8, 9, 1, true, Math.PI * 0.25, Math.PI * 1.5), mat(TEAM_GREY)))
      cloak.material = mat(TEAM_GREY)
      body.add(at(cloak, 0, hip + 0.02, -0.01))
      for (let i = 0; i < 6; i++) {
        const a = Math.PI * 0.4 + (i / 5) * Math.PI * 1.2
        const rag = mesh(new THREE.ConeGeometry(0.05, 0.14, 4), mat(CLOAK_RAGS))
        rag.rotation.x = Math.PI
        body.add(at(rag, Math.sin(a) * 0.28, hip - 0.42, Math.cos(a) * 0.28))
      }
    }
  }
  // Head and what is on it.
  const headY = hip + 0.54
  body.add(at(mesh(new THREE.SphereGeometry(0.13, 10, 8), mat(SKIN)), 0, headY, 0))
  body.add(at(mesh(new THREE.SphereGeometry(0.132, 10, 6, 0, TAU, 0, Math.PI * 0.5), mat(HAIR)), 0, headY + 0.005, -0.02))
  if (outfit.head === 'cap') body.add(at(mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.08, 9), mat(LEATHER)), 0, headY + 0.1, 0))
  if (outfit.head === 'helmet' || outfit.head === 'nasal') {
    body.add(at(mesh(new THREE.SphereGeometry(0.145, 10, 6, 0, TAU, 0, Math.PI * 0.55), metal(IRON)), 0, headY + 0.01, 0))
    if (outfit.head === 'nasal') {
      body.add(at(mesh(new THREE.ConeGeometry(0.15, 0.16, 10), metal(IRON)), 0, headY + 0.17, 0))
      body.add(at(mesh(new THREE.BoxGeometry(0.025, 0.11, 0.02), metal(IRON_DARK)), 0, headY - 0.02, 0.13))
    }
  }
  if (outfit.head === 'hood') {
    const hood = mesh(new THREE.SphereGeometry(0.16, 10, 8, 0, TAU, 0, Math.PI * 0.62), mat(outfit.body === 'cloak' ? TEAM_GREY : 0x55603a))
    body.add(at(outfit.body === 'cloak' ? teamPart(hood) : hood, 0, headY - 0.01, -0.02))
    body.add(at(mesh(new THREE.ConeGeometry(0.08, 0.14, 6), mat(outfit.body === 'cloak' ? CLOAK_RAGS : 0x55603a)), 0, headY + 0.07, -0.13).rotateX(-1))
  }
  if (outfit.quiver) {
    const q = mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.34, 6), mat(LEATHER))
    q.rotation.z = 0.4
    body.add(at(q, 0.06, hip + 0.28, -0.17))
    for (let i = 0; i < 3; i++) body.add(at(mesh(new THREE.BoxGeometry(0.012, 0.08, 0.012), mat(0xefe8d8)), 0.12 + i * 0.02, hip + 0.48, -0.17))
  }
  if (outfit.satchel) body.add(at(mesh(new THREE.BoxGeometry(0.12, 0.12, 0.06), mat(LEATHER)), 0.17, hip + 0.04, 0.05))
  // Arms, with what each hand holds.
  const shoulderY = hip + 0.4
  const arm = (side: -1 | 1, angle: number, item?: { item: THREE.Object3D; alpha: number }): THREE.Group => {
    const sleeve = outfit.body === 'robe' ? ROBE : outfit.body === 'tunic' ? TEAM_GREY : CLOTH
    const upper = limb(ARM, 0.05, 0.045, sleeve)
    const hand = at(mesh(new THREE.SphereGeometry(0.05, 6, 5), mat(SKIN)), 0, -ARM, 0)
    const g = group(outfit.body === 'tunic' ? teamPart(upper) : upper, hand)
    if (item) g.add(held(item.item, angle, item.alpha, ARM))
    if (side === -1 && outfit.shield) g.add(shieldOn(outfit.shield))
    const j = joint(g, side * 0.21, shoulderY, 0)
    j.rotation.x = angle
    j.rotation.z = side * (stance.splay ?? 0.12)
    return j
  }
  body.add(arm(-1, stance.armL, stance.left), arm(1, stance.armR, stance.right))
  if (stance.sack) body.add(at(mesh(new THREE.SphereGeometry(0.15, 8, 6), mat(SACK)), -0.17, shoulderY + 0.08, -0.04))
  body.rotation.x = stance.lean ?? 0
  return body
}

/** A shield worn on the left forearm, facing out: a round shield or a tall kite shield, with a team-coloured face. */
function shieldOn(kind: 'round' | 'kite'): THREE.Object3D {
  if (kind === 'round') {
    const rim = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 14), metal(IRON_DARK))
    const face = teamPart(mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.035, 14), mat(TEAM_GREY)))
    const boss = mesh(new THREE.SphereGeometry(0.05, 8, 5), metal(IRON))
    const g = group(rim, face, at(boss, 0, 0.02, 0))
    g.rotation.z = Math.PI / 2
    return at(g, -0.06, -ARM * 0.7, 0.02)
  }
  const shape = new THREE.Shape()
  shape.moveTo(-0.15, 0.2)
  shape.lineTo(0.15, 0.2)
  shape.lineTo(0.13, -0.05)
  shape.lineTo(0, -0.32)
  shape.lineTo(-0.13, -0.05)
  shape.lineTo(-0.15, 0.2)
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: false })
  g.rotateY(-Math.PI / 2)
  const face = teamPart(mesh(g, mat(TEAM_GREY)))
  return at(face, -0.08, -ARM * 0.7, 0)
}

/** A horse standing at the origin facing south, legs trotting by `t` when `moving`. */
function horse(t: number, moving: boolean): THREE.Group {
  const swing = moving ? Math.sin(t * TAU) * 0.5 : 0
  const h = group()
  const body = mesh(new THREE.SphereGeometry(0.3, 12, 8), mat(HORSE))
  body.scale.set(0.8, 0.85, 1.7)
  h.add(at(body, 0, 0.72, 0))
  const neck = mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.5, 8), mat(HORSE))
  neck.rotation.x = 0.6
  h.add(at(neck, 0, 0.98, 0.42))
  const head = mesh(new THREE.BoxGeometry(0.14, 0.14, 0.34), mat(HORSE))
  head.rotation.x = 0.5
  h.add(at(head, 0, 1.17, 0.62))
  h.add(at(mesh(new THREE.BoxGeometry(0.04, 0.3, 0.2), mat(HORSE_DARK)), 0, 1.08, 0.36)) // mane
  const tail = mesh(new THREE.ConeGeometry(0.06, 0.4, 6), mat(HORSE_DARK))
  tail.rotation.x = -2.6
  h.add(at(tail, 0, 0.68, -0.55))
  // Diagonal pairs move together, as in a trot.
  for (const [x, z, phase] of [[-0.13, 0.32, 1], [0.13, 0.32, -1], [-0.13, -0.32, -1], [0.13, -0.32, 1]] as const) {
    const leg = joint(group(limb(0.55, 0.05, 0.035, HORSE), at(mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.06, 6), mat(HORSE_DARK)), 0, -0.55, 0)), x, 0.58, z)
    leg.rotation.x = swing * phase
    h.add(leg)
  }
  return h
}

/** A wheel of radius `r` turned to the angle `spin`, its axle east–west. */
function wheel(r: number, spin: number): THREE.Group {
  const rim = mesh(new THREE.TorusGeometry(r, 0.025, 5, 14), mat(WOOD_DARK))
  const hub = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.06, 6), metal(IRON_DARK))
  hub.rotation.x = Math.PI / 2
  const spokes = group(...[0, 1, 2].map((i) => {
    const s = mesh(new THREE.BoxGeometry(0.02, r * 2, 0.02), mat(WOOD))
    s.rotation.z = (i * Math.PI) / 3
    return s
  }))
  const g = group(rim, hub, spokes)
  g.rotation.z = spin
  g.rotation.y = Math.PI / 2
  return g
}

/**
 * The die pose: toppling sideways over the frames, lying flat on the last.
 * Sideways, because a figure falling straight back lies along the camera's
 * line of sight and, seen from above, still looks like it is standing.
 */
function fallen(object: THREE.Object3D, t: number): THREE.Object3D {
  const f = Math.min(1, t / 0.75)
  const g = group(object)
  g.rotation.z = f * 1.5
  g.position.y = f * 0.06
  return g
}

/** The phase of a 4-frame pose for frame time `t` (0, 0.25, 0.5, 0.75 → 0, 1, 2, 3). */
const step = (t: number): number => Math.round(t * 4) % 4

/** Arm swing of a weapon blow per attack frame: ready, raised, swinging, struck. */
const SWING = [-0.35, -2.6, -1.4, -0.3] as const
/** Arm reach of a spear thrust per attack frame. */
const THRUST = [-0.6, -0.4, -1.1, -1.5] as const

/** The people: each kind's outfit and how it moves in each pose. */
function person(kind: string, bandit: boolean, pose: string, t: number): THREE.Object3D {
  const walking = pose === 'walk' || pose === 'carry'
  const stride = walking ? Math.sin(t * TAU) * 0.55 : 0
  const legs = { legL: stride, legR: -stride }
  const swingArms = { armL: -stride * 0.7, armR: stride * 0.7 }
  const f = step(t)
  const base = (outfit: Outfit, stance: Stance): THREE.Object3D => {
    const fig = figure(outfit, stance)
    return pose === 'die' ? fallen(fig, t) : fig
  }
  switch (kind) {
    case 'worker': {
      const outfit: Outfit = { head: 'cap', body: 'tunic' }
      const work = (item: THREE.Object3D, arm: number, alpha: number, lean = 0): THREE.Object3D => base(outfit, { legL: 0.15, legR: -0.1, armL: arm * 0.9, armR: arm, right: { item, alpha }, lean })
      const chop = [-2.5, -1.6, -0.6, -1.2][f]!
      switch (pose) {
        case 'work-wood': return work(tool('axe'), chop, chop + Math.PI * 0.75)
        case 'work-mine': return work(tool('pick'), chop, chop + Math.PI * 0.8)
        case 'work-farm': return work(tool('hoe'), [-1.9, -1.4, -0.7, -1.0][f]!, [-1.9, -1.4, -0.7, -1.0][f]! + Math.PI * 0.85, 0.15)
        case 'work-build': return work(tool('hammer'), [-1.8, -1.2, -0.9, -1.4][f]!, [-1.8, -1.2, -0.9, -1.4][f]! + Math.PI * 0.6)
        case 'work-berries': return base(outfit, { legL: 0.3, legR: -0.1, armL: -1.2 - (f % 2) * 0.3, armR: -1.0 - ((f + 1) % 2) * 0.3, lean: 0.45, left: { item: at(mesh(new THREE.CylinderGeometry(0.1, 0.08, 0.12, 8), mat(STRAW)), 0, -0.05, 0), alpha: 0 } })
        case 'carry': return base(outfit, { ...legs, armL: -2.9, armR: stride * 0.7, sack: true })
        case 'attack': return base(outfit, { legL: 0.15, legR: -0.1, armL: -0.4, armR: SWING[f]!, right: { item: tool('hammer'), alpha: SWING[f]! + Math.PI * 0.7 } })
        default: return base(outfit, { ...legs, ...swingArms })
      }
    }
    case 'spearman': {
      const outfit: Outfit = bandit ? { head: 'hood', body: 'cloak' } : { head: 'helmet', body: 'tunic', shield: 'round' }
      if (pose === 'attack') return base(outfit, { legL: 0.3, legR: -0.25, armL: -0.7, armR: THRUST[f]!, right: { item: spear(1.5), alpha: Math.PI / 2 - 0.15 } })
      return base(outfit, { ...legs, armL: -0.5 + swingArms.armL * 0.3, armR: -0.3 + swingArms.armR * 0.3, right: { item: spear(1.5), alpha: 0.12 } })
    }
    case 'swordsman': {
      const outfit: Outfit = { head: 'nasal', body: 'tunic', shield: 'kite' }
      if (pose === 'attack') return base(outfit, { legL: 0.3, legR: -0.25, armL: -0.8, armR: SWING[f]!, right: { item: sword(), alpha: SWING[f]! + Math.PI + 0.3 } })
      return base(outfit, { ...legs, armL: -0.6 + swingArms.armL * 0.3, armR: swingArms.armR - 0.2, right: { item: sword(), alpha: 0.5 } })
    }
    case 'archer': {
      const outfit: Outfit = bandit ? { head: 'hood', body: 'cloak', quiver: true } : { head: 'hood', body: 'tunic', quiver: true }
      if (pose === 'attack') {
        const drawn = [0.2, 0.7, 1, 0][f]!
        return base(outfit, { legL: 0.25, legR: -0.2, armL: -1.5, armR: -1.3 + drawn * 0.5, splay: 0.05, left: { item: bow(drawn), alpha: 0 } })
      }
      return base(outfit, { ...legs, armL: -0.3 + swingArms.armL * 0.4, armR: swingArms.armR, left: { item: bow(0), alpha: 0.2 } })
    }
    case 'healer': {
      const outfit: Outfit = { head: 'none', body: 'robe', satchel: true }
      const staff = (): THREE.Group => group(at(mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.2, 5), mat(WOOD)), 0, 0.25, 0), at(mesh(new THREE.SphereGeometry(0.06, 8, 6), mat(0xfff3b0, 0x6a5a10)), 0, 0.88, 0))
      if (pose === 'attack') {
        const raise = [-0.6, -1.6, -2.3, -2.3][f]!
        return base(outfit, { legL: 0.05, legR: -0.05, armL: raise * 0.6, armR: raise, right: { item: staff(), alpha: 0.2 } })
      }
      return base(outfit, { legL: stride * 0.5, legR: -stride * 0.5, armL: swingArms.armL * 0.5, armR: -0.2, right: { item: staff(), alpha: 0.05 } })
    }
    default:
      throw new Error(`No person model for ${kind}`)
  }
}

/** A rider on a horse: the cavalry, or a bandit rider in a cloak. */
function rider(bandit: boolean, pose: string, t: number): THREE.Object3D {
  const moving = pose === 'walk'
  const f = step(t)
  const bob = moving ? Math.abs(Math.sin(t * TAU)) * 0.04 : 0
  const outfit: Outfit = bandit ? { head: 'hood', body: 'cloak' } : { head: 'helmet', body: 'tunic', shield: 'round' }
  const lanceAlpha = pose === 'attack' ? [Math.PI / 2 - 0.5, Math.PI / 2 - 0.25, Math.PI / 2 - 0.05, Math.PI / 2 - 0.05][f]! : 0.25
  const reach = pose === 'attack' ? THRUST[f]! : -0.5
  const man = figure(outfit, { legL: -1.4, legR: -1.4, armL: -0.7, armR: reach, splay: 0.35, right: { item: spear(1.7), alpha: lanceAlpha } })
  const mount = group(horse(t, moving), at(man, 0, 0.62 + bob, -0.05))
  if (!bandit) mount.add(at(teamPart(mesh(new THREE.BoxGeometry(0.62, 0.22, 0.55), mat(TEAM_GREY))), 0, 0.82, -0.05)) // the horse's team saddlecloth
  return pose === 'die' ? fallenOver(mount, t) : mount
}

/** Vehicles and horses topple sideways and sink when they are destroyed. */
function fallenOver(object: THREE.Object3D, t: number): THREE.Object3D {
  const f = Math.min(1, t / 0.75)
  const g = group(object)
  g.rotation.z = f * 1.2
  g.position.y = -f * 0.1
  return g
}

/** The siege ram: a roofed timber frame on four wheels with a log swung from the roof beam. */
function ram(pose: string, t: number): THREE.Object3D {
  const f = step(t)
  const spin = pose === 'walk' ? t * TAU : 0
  const g = group()
  for (const [x, z] of [[-0.32, 0.4], [0.32, 0.4], [-0.32, -0.4], [0.32, -0.4]] as const) g.add(at(wheel(0.16, spin), x, 0.16, z))
  g.add(at(mesh(new THREE.BoxGeometry(0.58, 0.06, 1.05), mat(WOOD_DARK)), 0, 0.3, 0))
  for (const [x, z] of [[-0.25, 0.45], [0.25, 0.45], [-0.25, -0.45], [0.25, -0.45]] as const) g.add(at(mesh(new THREE.BoxGeometry(0.06, 0.55, 0.06), mat(WOOD)), x, 0.6, z))
  // A hide roof in the team's colour.
  const roof = new THREE.CylinderGeometry(0.36, 0.36, 1.0, 3, 1)
  roof.rotateX(Math.PI / 2)
  roof.rotateZ(Math.PI / 2)
  g.add(at(teamPart(mesh(roof, mat(TEAM_GREY))), 0, 0.98, -0.08))
  const swingOut = pose === 'attack' ? [0, -0.15, 0.1, 0.32][f]! : 0
  // The ram's log sticks well out of the front, capped with a big iron head: the part that says what it is.
  const log = mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.7, 10), mat(WOOD))
  log.rotation.x = Math.PI / 2
  g.add(at(log, 0, 0.55, 0.35 + swingOut))
  g.add(at(mesh(new THREE.CylinderGeometry(0.17, 0.12, 0.24, 10), metal(IRON)).rotateX(Math.PI / 2), 0, 0.55, 1.25 + swingOut))
  g.add(at(mesh(new THREE.ConeGeometry(0.15, 0.18, 10), metal(IRON)).rotateX(Math.PI / 2), 0, 0.55, 1.45 + swingOut))
  return pose === 'die' ? fallenOver(g, t) : g
}

/** The caravan: a covered wagon pulled by one horse. */
function caravan(pose: string, t: number): THREE.Object3D {
  const moving = pose === 'walk'
  const spin = moving ? t * TAU : 0
  const wagon = group()
  for (const [x, z] of [[-0.3, 0.25], [0.3, 0.25], [-0.3, -0.45], [0.3, -0.45]] as const) wagon.add(at(wheel(0.18, spin), x, 0.18, z))
  wagon.add(at(mesh(new THREE.BoxGeometry(0.55, 0.2, 0.95), mat(WOOD)), 0, 0.38, -0.1))
  const cover = new THREE.CylinderGeometry(0.3, 0.3, 0.85, 12, 1, false, -Math.PI / 2, Math.PI)
  cover.rotateX(Math.PI / 2)
  wagon.add(at(teamPart(mesh(cover, mat(TEAM_GREY))), 0, 0.48, -0.12))
  wagon.add(at(mesh(new THREE.BoxGeometry(0.03, 0.03, 0.7), mat(WOOD_DARK)), -0.15, 0.4, 0.62), at(mesh(new THREE.BoxGeometry(0.03, 0.03, 0.7), mat(WOOD_DARK)), 0.15, 0.4, 0.62))
  const g = group(at(wagon, 0, 0, -0.4), at(horse(t, moving), 0, 0, 0.75))
  g.scale.setScalar(0.85)
  return pose === 'die' ? fallenOver(g, t) : g
}

/** The model for drawn unit kind `kind` (a unit kind, or `<kind>-bandit`). */
export function unitModel(kind: string): Model {
  const bandit = kind.endsWith('-bandit')
  const base = kind.replace(/-bandit$/, '')
  const mounted = base === 'cavalry' || base === 'caravan' || base === 'siegeRam'
  const build = (pose: string, t: number): THREE.Object3D => {
    if (base === 'cavalry') return rider(bandit, pose, t)
    if (base === 'siegeRam') return ram(pose, t)
    if (base === 'caravan') return caravan(pose, t)
    return person(base, bandit, pose, t)
  }
  return mounted
    ? { build, size: { w: 3.0, h: 2.8 }, anchor: { x: 0.5, y: 0.6 }, team: true }
    : { build, size: { w: 2.0, h: 2.2 }, anchor: { x: 0.5, y: 0.66 }, team: true }
}
