/**
 * The backdrop scenes behind the menus and the opening story, rendered by
 * `npm run scenes` into `assets/scenes/<id>.webp`.
 *
 * Each scene is a wide, lit view up the valley of Larkvale, built from the
 * same models as the game's sprites (`art/models/`) plus the scenery in
 * `art/models/props.ts`. Unlike the sprite studio's straight-down
 * orthographic camera, these use a low perspective camera, a painted sky,
 * fog for depth and one sun whose colour and height set the mood. Team parts
 * (flags, trims) take the scene's banner colours: Larkvale's blue, or the
 * Ashen Crown's dark red.
 *
 * Scenes are built from a seeded random source, so they render the same
 * every time; change a recipe, run `npm run scenes`, look at the pictures,
 * and commit them.
 */
import * as THREE from 'three'
import { buildingModel } from './models/buildings.ts'
import { unitModel } from './models/units.ts'
import { natureModel } from './models/nature.ts'
import { campfire, fire, hill, iceFloes, mountain, river, ruinWall, smoke, standard, weeds, type Rand } from './models/props.ts'
import { mat } from './scene.ts'
import { group, hashOf, seeded } from './rig.ts'
import type { SceneId } from '../src/game/story.ts'

/** Larkvale's banner colour (the game's default blue) and the Ashen Crown's. */
const LARKVALE = 0x2f6fd6
const ASHEN = 0x6b1f1f

/** What a recipe's `place` gets to work with. */
export type Stage = {
  readonly scene: THREE.Scene
  readonly rand: Rand
  /** Adds `object` at (`x`, `z`), turned `dir` eighths of a turn clockwise from facing south, scaled by `scale`. */
  add(object: THREE.Object3D, x: number, z: number, dir?: number, scale?: number): THREE.Object3D
  /** Adds a building frame (`kind/style/stage`), team parts in `team`. */
  building(name: string, x: number, z: number, team?: number, dir?: number): void
  /** Adds a unit of drawn kind `kind` in `pose` at `t` (0–1), facing `dir`, team parts in `team`. */
  unit(kind: string, x: number, z: number, dir: number, team?: number, pose?: string, t?: number): void
  /** Adds a nature frame (`tree/oak/1`, `berries/full`, `gold/0` …), scaled by `scale`. */
  nature(name: string, x: number, z: number, scale?: number): void
  /** Adds a standard whose flag is `team`, its foot at height `y`; see `standard` in props. */
  standard(x: number, z: number, h: number, team: number, torn?: boolean, lean?: number, y?: number): void
}

/** How one scene looks and what is in it. */
export type SceneRecipe = {
  /** Sky colours at the top and at the horizon. */
  readonly sky: readonly [top: number, bottom: number]
  readonly sun: { readonly color: number; readonly intensity: number; readonly elevationDeg: number; readonly azimuthDeg: number }
  /** Sky and ground colours of the soft fill light, and its strength. */
  readonly fill: { readonly sky: number; readonly ground: number; readonly intensity: number }
  readonly fog: { readonly color: number; readonly near: number; readonly far: number }
  readonly ground: number
  readonly camera: { readonly fov: number; readonly from: readonly [number, number, number]; readonly to: readonly [number, number, number] }
  place(stage: Stage): void
}

/** Where the banner hill stands, and the height of its top, where the standards go. */
const HILL_Z = -34
const HILL_TOP = 5.85

/** The far valley every scene shares: mountains, the hill where the banners stand, side hills and forest edges. */
function valley(stage: Stage, tones: { mountain: number; hill: number; snow: boolean; trees: number }): void {
  const { rand, add } = stage
  for (let i = 0; i < 9; i++) add(mountain(rand, 14 + rand() * 12, 18 + rand() * 16, tones.mountain, tones.snow && i % 2 === 0), -110 + i * 28 + rand() * 8, -150 - rand() * 40)
  add(hill(rand, 16, 6, tones.hill), 0, HILL_Z)
  add(hill(rand, 22, 4, tones.hill), -34, -28)
  add(hill(rand, 22, 5, tones.hill), 36, -30)
  // Forest edges on both sides, thinning toward the middle, and woods on the far hills.
  for (let i = 0; i < tones.trees * 2; i++) {
    const x = (rand() - 0.5) * 120
    const z = -40 - rand() * 50
    if (Math.abs(x) < 12 && z > -46) continue // keep the banner hill bare
    stage.nature(`tree/${rand() < 0.7 ? 'pine' : 'oak'}/${Math.floor(rand() * 3)}`, x, z, 1.6 + rand() * 0.8)
  }
  for (let i = 0; i < tones.trees; i++) {
    const side = i % 2 === 0 ? -1 : 1
    const x = side * (13 + rand() * 20)
    const z = -24 + rand() * 30
    stage.nature(`tree/${rand() < 0.55 ? 'pine' : 'oak'}/${Math.floor(rand() * 3)}`, x, z, 1.1 + rand() * 0.5)
  }
}

/** A dirt path from the river up to the town center. */
function path(stage: Stage, color: number): void {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 9), mat(color))
  m.rotation.x = -Math.PI / 2
  m.position.set(0.3, 0.04, -2.2)
  m.receiveShadow = true
  stage.scene.add(m)
}

/** A town: a town center, houses and farms around it, in `style`; `team` colours its trims. */
function town(stage: Stage, style: string, team: number, grown: boolean): void {
  stage.building(`townCenter/${style}/built`, 0, -8, team)
  const houses: [number, number][] = [[-5.5, -6], [5, -6.5], [-6.5, -10.5], [6.5, -11], [-3, -13], [3.5, -14]]
  for (const [x, z] of grown ? houses : houses.slice(0, 4)) stage.building(`house/${style}/built`, x, z, team)
  stage.building('farm/plain/built', -10, -3, team)
  stage.building('farm/plain/built-half', 10, -3.5, team)
  if (grown) {
    stage.building(`barracks/${style}/built`, -11, -11, team)
    stage.building(`archeryRange/${style}/built`, 11, -11, team)
    stage.building(`tower/${style}/built`, -8, -1, team)
    stage.building(`tower/${style}/built`, 8, -1, team)
    stage.building(`stable/${style}/built`, 0, -18, team)
  } else {
    stage.building(`lumberCamp/${style}/built`, -12, -13, team)
  }
}

/** The recipes, one per scene. */
export const SCENES: Readonly<Record<SceneId, SceneRecipe>> = {
  // Midday: a full valley, banners flying on the hill.
  valley: {
    sky: [0x4f94de, 0xd3e8f4],
    sun: { color: 0xfff1d6, intensity: 2.6, elevationDeg: 52, azimuthDeg: -40 },
    fill: { sky: 0xdfefff, ground: 0x6a6a52, intensity: 1.5 },
    fog: { color: 0xc9dceb, near: 45, far: 230 },
    ground: 0x5f8a3c,
    camera: { fov: 40, from: [1.5, 4.2, 13], to: [0, 2.4, -12] },
    place(stage) {
      valley(stage, { mountain: 0x7f8fa3, hill: 0x6c9544, snow: true, trees: 70 })
      stage.scene.add(river(-60, 2.6, 60, 0.6, 3, 0x3d7fb8))
      path(stage, 0x9b8458)
      town(stage, 'plain', LARKVALE, false)
      for (let i = 0; i < 10; i++) stage.nature('berries/full', -16 + stage.rand() * 6, -4 - stage.rand() * 8, 1)
      for (const x of [-4, 0, 4]) stage.standard(x, HILL_Z + 1, 4.5, LARKVALE, false, 0, HILL_TOP)
      const workers: [number, number, string][] = [[-9, -1, 'work-farm'], [9.5, -1.5, 'work-farm'], [-3, -3, 'carry'], [2.5, -2, 'walk'], [-12, -10, 'work-wood']]
      workers.forEach(([x, z, pose], i) => stage.unit('worker', x, z, i % 8, LARKVALE, pose, 0.25))
      for (let i = 0; i < 6; i++) stage.nature(`berries/full`, 14 + i * 0.9, 1 + (i % 2) * 0.8, 1)
    },
  },
  // Night: the Ashen Crown burns the hill; fire, smoke and soldiers.
  burning: {
    sky: [0x0a0f24, 0xa8401c],
    sun: { color: 0x9aaee0, intensity: 1.6, elevationDeg: 30, azimuthDeg: 150 },
    fill: { sky: 0x5a64a0, ground: 0x5a2a1a, intensity: 1.5 },
    fog: { color: 0x2b130d, near: 30, far: 170 },
    ground: 0x2c3524,
    camera: { fov: 40, from: [1.5, 4.2, 13], to: [0, 2.4, -12] },
    place(stage) {
      valley(stage, { mountain: 0x222637, hill: 0x2b3322, snow: false, trees: 60 })
      stage.scene.add(river(-60, 2.6, 60, 0.6, 3, 0x2a1c22))
      town(stage, 'plain', LARKVALE, false)
      // The banners on the hill are falling; the hill burns.
      stage.standard(-4, HILL_Z + 1, 4.5, LARKVALE, false, 0.7, HILL_TOP - 0.3)
      stage.standard(0, HILL_Z + 1, 4.5, LARKVALE, false, -1.2, HILL_TOP)
      stage.standard(4, HILL_Z + 1, 4.5, LARKVALE, true, 0.2, HILL_TOP - 0.3)
      for (const [x, z, y, h] of [[-3, HILL_Z + 2, HILL_TOP - 0.5, 2.2], [3, HILL_Z + 2, HILL_TOP - 0.5, 2.6], [0, -8, 0, 2.4], [-6, -10.5, 0, 1.6], [6.5, -11, 0, 1.8]] as const) {
        stage.add(fire(stage.rand, h), x, z + 1.4).position.y = y
        stage.add(smoke(stage.rand, 9 + h * 2), x, z).position.y = y
      }
      // The raiders, in the Ashen Crown's red, come up from the river.
      const raiders: [string, number, number][] = [['cavalry-bandit', -7, -1], ['spearman-bandit', -4, 0.5], ['swordsman-bandit', -1, -0.5], ['spearman-bandit', 2, 1], ['cavalry-bandit', 5.5, -1], ['swordsman-bandit', 8, 0.2], ['spearman-bandit', 10.5, 1.2]]
      raiders.forEach(([kind, x, z], i) => stage.unit(kind, x, z, 4, ASHEN, i % 3 === 0 ? 'walk' : 'attack', 0.5))
      stage.standard(-2.5, 1.5, 3.2, ASHEN)
      stage.standard(7, 1.8, 3.2, ASHEN)
    },
  },
  // Overcast: the empty valley, ruins and weeds, no one left.
  silence: {
    sky: [0x76808a, 0xbcc2bb],
    sun: { color: 0xd9ddd6, intensity: 1.0, elevationDeg: 40, azimuthDeg: -20 },
    fill: { sky: 0xc3c9c4, ground: 0x5f6048, intensity: 1.3 },
    fog: { color: 0xa9b0a8, near: 18, far: 130 },
    ground: 0x7d7f55,
    camera: { fov: 40, from: [1.5, 4.2, 13], to: [0, 2.4, -12] },
    place(stage) {
      const { rand } = stage
      valley(stage, { mountain: 0x8a9097, hill: 0x7a7e57, snow: false, trees: 50 })
      stage.scene.add(river(-60, 2.6, 60, 0.6, 3, 0x7e8f96))
      stage.building('townCenter/plain/rubble', 0, -8)
      for (const [x, z] of [[-5.5, -6], [5, -6.5], [-6.5, -10.5], [6.5, -11]] as const) stage.building('house/plain/rubble', x, z)
      stage.add(ruinWall(rand, 4, 1.1), -3, -2, 1)
      stage.add(ruinWall(rand, 3, 0.9), 6, -1, 7)
      stage.standard(1.5, HILL_Z + 1, 4.5, 0x4a4f58, true, 1.35, HILL_TOP)
      for (let i = 0; i < 40; i++) stage.add(weeds(rand, 1.2, rand() < 0.5 ? 0x9a9456 : 0x7c8a4a), (rand() - 0.5) * 34, -16 + rand() * 20)
      for (let i = 0; i < 8; i++) stage.nature('stump/0', (rand() - 0.5) * 26, -4 + rand() * 6, 1)
    },
  },
  // Dawn: the ice breaks; five homesteaders and one torn banner at the river.
  return: {
    sky: [0x364a80, 0xf7b98c],
    sun: { color: 0xffc79a, intensity: 2.2, elevationDeg: 11, azimuthDeg: 70 },
    fill: { sky: 0xb8c2e8, ground: 0x5a4a44, intensity: 1.1 },
    fog: { color: 0xe6b6a0, near: 30, far: 210 },
    ground: 0x5d7d44,
    camera: { fov: 38, from: [0, 3.2, 14], to: [0, 1.2, -6] },
    place(stage) {
      const { rand } = stage
      valley(stage, { mountain: 0x6f6f91, hill: 0x5b7a42, snow: true, trees: 90 })
      stage.scene.add(river(-60, 7, 60, 5, 5, 0x6f93bd))
      stage.add(iceFloes(rand, 26, 40, 3.5), 0, 6)
      stage.add(campfire(rand), 2.2, 1.6)
      const workers: [number, number, number, string][] = [[-2.2, 2.5, 0, 'walk'], [-0.8, 3.1, 0, 'idle'], [0.6, 2.2, 1, 'carry'], [3.6, 2.8, 7, 'idle'], [-3.8, 1.5, 1, 'carry']]
      workers.forEach(([x, z, dir, pose]) => stage.unit('worker', x, z, dir, LARKVALE, pose, 0.35))
      stage.standard(-1.5, 2.2, 2.6, LARKVALE, true)
      for (let i = 0; i < 24; i++) stage.nature(`tree/pine/${i % 3}`, -16 + (i % 12) * 2.7 + rand(), -6 - Math.floor(i / 12) * 2.5 - rand() * 2, 1.2 + rand() * 0.3)
    },
  },
  // Sunset: the rebuilt town and an army under raised banners; the sky left clear for the title.
  rising: {
    sky: [0x27305f, 0xf2974a],
    sun: { color: 0xffb46a, intensity: 2.5, elevationDeg: 13, azimuthDeg: -65 },
    fill: { sky: 0xc9a9c8, ground: 0x5a3f2e, intensity: 1.0 },
    fog: { color: 0xeea06e, near: 40, far: 240 },
    ground: 0x6a8a40,
    camera: { fov: 40, from: [0, 5.2, 21], to: [0, 3.2, -10] },
    place(stage) {
      valley(stage, { mountain: 0x6b5a78, hill: 0x667f3c, snow: true, trees: 70 })
      town(stage, 'rounded', LARKVALE, true)
      for (const x of [-6, -2, 2, 6]) stage.standard(x, HILL_Z + 1, 5, LARKVALE, false, 0, HILL_TOP)
      // The army, in rows facing the valley, with standards above them.
      const rows: [string, number][] = [['cavalry', 0.5], ['spearman', 2.2], ['swordsman', 3.6], ['archer', 5]]
      rows.forEach(([kind, z], row) => {
        const n = kind === 'cavalry' ? 6 : 9
        for (let i = 0; i < n; i++) stage.unit(kind, (i - (n - 1) / 2) * (kind === 'cavalry' ? 2.2 : 1.35), z - row * 0.1, 0, LARKVALE, 'idle', 0)
      })
      for (const x of [-7, -2.5, 2.5, 7]) stage.standard(x, 1.4, 3.4, LARKVALE)
    },
  },
}

/** True if `object` or any parent is marked team-coloured. */
function inTeam(object: THREE.Object3D | null): boolean {
  for (let o = object; o; o = o.parent) if (o.userData.team) return true
  return false
}

/** Gives every team part under `object` the colour `team`. */
function paintTeam(object: THREE.Object3D, team: number): void {
  object.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !inTeam(o)) return
    const old = o.material as THREE.MeshLambertMaterial
    o.material = old.side === THREE.DoubleSide ? new THREE.MeshLambertMaterial({ color: team, side: THREE.DoubleSide }) : mat(team)
  })
}

/** A `w`×`h` sky: `top` fading to `bottom`, brightest just above the horizon. */
function skyTexture(top: number, bottom: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 4
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  const gradient = ctx.createLinearGradient(0, 0, 0, 256)
  const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`
  gradient.addColorStop(0, hex(top))
  gradient.addColorStop(0.7, hex(bottom))
  gradient.addColorStop(1, hex(bottom))
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 4, 256)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/**
 * The ground: a wide plane painted with soft lighter and darker patches
 * around `color`, so meadows and fields read instead of one flat green,
 * fading to the plain colour at its edges, inside a larger plain plane.
 */
function paintedGround(color: number, rand: Rand): THREE.Group {
  const SIZE = 160
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const ctx = canvas.getContext('2d')!
  const base = new THREE.Color(color)
  const css = (c: THREE.Color): string => `#${c.getHexString()}`
  ctx.fillStyle = css(base)
  ctx.fillRect(0, 0, 1024, 1024)
  const c = new THREE.Color()
  for (let i = 0; i < 260; i++) {
    const k = (rand() - 0.5) * 0.22
    c.copy(base).offsetHSL(k * 0.15, k * 0.4, k)
    const x = rand() * 1024
    const y = rand() * 1024
    const r = 12 + rand() * 70
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, css(c))
    g.addColorStop(1, `${css(c)}00`)
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.ellipse(x, y, r, r * (0.5 + rand() * 0.5), rand() * Math.PI, 0, Math.PI * 2)
    ctx.fill()
  }
  // Fine speckle, like grass seen from a distance.
  for (let i = 0; i < 40000; i++) {
    c.copy(base).offsetHSL(0, 0, (rand() - 0.5) * 0.12)
    ctx.fillStyle = css(c)
    ctx.fillRect(rand() * 1024, rand() * 1024, 1.5, 1.5)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  const inner = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE), new THREE.MeshLambertMaterial({ map: texture }))
  inner.position.set(0, 0.01, -SIZE / 2 + 20)
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(800, 800), mat(color))
  for (const m of [inner, outer]) {
    m.rotation.x = -Math.PI / 2
    m.receiveShadow = true
  }
  return group(inner, outer)
}

/** How bright each scene is exposed under the filmic tone mapping. */
const EXPOSURE: Readonly<Record<SceneId, number>> = { valley: 1.05, burning: 1.8, silence: 1.1, return: 1.15, rising: 1.2 }

let renderer: THREE.WebGLRenderer | null = null

/** Renders scene `id` at `width`×`height` and returns the canvas holding the picture. */
export function renderScene(id: SceneId, width: number, height: number): HTMLCanvasElement {
  const recipe = SCENES[id]
  renderer ??= new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  // Filmic tone mapping keeps bright meadows and fire from clipping flat, and gives the pictures a painted depth.
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = EXPOSURE[id]
  renderer.setSize(width, height, false)

  const scene = new THREE.Scene()
  scene.background = skyTexture(recipe.sky[0], recipe.sky[1])
  scene.fog = new THREE.Fog(recipe.fog.color, recipe.fog.near, recipe.fog.far)
  scene.add(new THREE.HemisphereLight(recipe.fill.sky, recipe.fill.ground, recipe.fill.intensity))
  const sun = new THREE.DirectionalLight(recipe.sun.color, recipe.sun.intensity)
  const el = (recipe.sun.elevationDeg * Math.PI) / 180
  const az = (recipe.sun.azimuthDeg * Math.PI) / 180
  sun.position.set(Math.sin(az) * Math.cos(el) * 60, Math.sin(el) * 60, -Math.cos(az) * Math.cos(el) * 60 + 10)
  sun.target.position.set(0, 0, -6)
  sun.castShadow = true
  sun.shadow.mapSize.set(4096, 4096)
  sun.shadow.bias = -0.0004
  sun.shadow.radius = 3
  Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 160 })
  scene.add(sun, sun.target)
  scene.add(paintedGround(recipe.ground, seeded(hashOf(`ground:${id}`))))

  const rand = seeded(hashOf(`scene:${id}`))
  const add = (object: THREE.Object3D, x: number, z: number, dir = 0, scale = 1): THREE.Object3D => {
    object.position.set(x, object.position.y, z)
    object.rotation.y += (-Math.PI / 4) * dir
    object.scale.multiplyScalar(scale)
    object.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true
        o.receiveShadow = true
      }
    })
    scene.add(object)
    return object
  }
  const stage: Stage = {
    scene,
    rand,
    add,
    building(name, x, z, team = LARKVALE, dir = 0) {
      const object = buildingModel(name).build('idle', 0)
      paintTeam(object, team)
      add(object, x, z, dir)
    },
    unit(kind, x, z, dir, team = LARKVALE, pose = 'idle', t = 0) {
      const object = unitModel(kind).build(pose, t)
      paintTeam(object, team)
      add(object, x, z, dir)
    },
    nature(name, x, z, scale = 1) {
      const model = natureModel(name)
      if (model) add(model.build('idle', 0), x, z, 0, scale)
    },
    standard(x, z, h, team, torn = false, lean = 0, y = 0) {
      const object = standard(h, torn, lean)
      object.position.y = y
      paintTeam(object, team)
      add(object, x, z)
    },
  }
  recipe.place(stage)

  const camera = new THREE.PerspectiveCamera(recipe.camera.fov, width / height, 0.3, 600)
  camera.position.set(...recipe.camera.from)
  camera.lookAt(...recipe.camera.to)
  renderer.render(scene, camera)
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh) o.geometry.dispose()
  })
  return renderer.domElement
}
