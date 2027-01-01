/**
 * The photo studio for the game's sprites: camera, light, shadow ground,
 * materials, and the two render passes every frame gets.
 *
 * The camera is orthographic and looks down at 55° from the south, so roofs
 * and walls both show while the map's square tiles stay square across. World
 * units are tiles: x grows east, z grows south, y up. A model stands with its
 * foot (or footprint centre) at the origin, facing south, toward the camera.
 *
 * Each frame is rendered twice. The base pass is the full lit picture with
 * its shadow. The team pass shows only the parts marked as team-coloured, lit
 * the same way, while every other part still hides what is behind it; the
 * game tints that layer with the player's colour and draws it on top.
 */
import * as THREE from 'three'
import { SUN } from '../src/render/ground/model.ts'
import { skyAlong } from './sky.ts'

/** Screen pixels per tile in the game. */
export const PX_PER_TILE = 32
/** Frames render this many times larger, then shrink, for clean edges. */
export const RENDER_SCALE = 2
/** The camera's angle below the horizontal. */
const PITCH = (55 * Math.PI) / 180
/**
 * The direction toward the sun: the one sun the ground bake and the painter
 * use too (`SUN`), from the west and a little south, 48° up. Shadows fall to the
 * right and slightly back.
 */
export const STUDIO_SUN: { readonly x: number; readonly y: number; readonly z: number } = SUN
/**
 * The light rig is the ground bake's, so the sprites sit in the same light as the land: the sky's
 * image, a warm sun, and filmic tone mapping.
 */
const SKY_LIGHT = 0.25
const SUN_COLOR = 0xffe3b3
const SUN_INTENSITY = 3
const EXPOSURE = 0.6
/** The darkest a cast shadow gets, as alpha. */
export const CAST_SHADOW_ALPHA = 0.26
/**
 * The darkest the soft pool right under a model gets, as alpha, so nothing
 * looks as if it floats. With a cast shadow over it, the pair stays under
 * the game's click alpha (128 of 255), so shadows are never clickable.
 */
export const CONTACT_SHADOW_ALPHA = 0.3

/** A model the studio can photograph. Sizes are in tiles on screen; `anchor` is where the origin lands, as 0–1 of the frame. */
export type Model = {
  /** Builds the model in `pose` at time `t` (0–1 through the pose), facing south; the studio turns it to `dir`. */
  build(pose: string, t: number): THREE.Object3D
  readonly size: { readonly w: number; readonly h: number }
  readonly anchor: { readonly x: number; readonly y: number }
  /** True if the model has team-coloured parts, so it gets a team pass. */
  readonly team: boolean
}

/** Marks `object` (and everything under it) as team-coloured. */
export function teamPart<T extends THREE.Object3D>(object: T): T {
  object.userData.team = true
  return object
}

/** True if `object` or any parent is marked team-coloured. */
function isTeam(object: THREE.Object3D | null): boolean {
  for (let o = object; o; o = o.parent) if (o.userData.team) return true
  return false
}

const materials = new Map<string, THREE.Material>()

/** A shared matte material of `color`; `emissive` makes it glow a little (gold glints). */
export function mat(color: number, emissive = 0): THREE.MeshStandardMaterial {
  const key = `${color}/${emissive}`
  let m = materials.get(key) as THREE.MeshStandardMaterial | undefined
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, emissive, roughness: 0.8, metalness: 0 })
    materials.set(key, m)
  }
  return m
}

/** A shared glossy metal of `color` (helmets, blades, shield bosses, iron fittings): a clear lacquer over worked iron. */
export function metal(color: number): THREE.MeshPhysicalMaterial {
  const key = `metal/${color}`
  let m = materials.get(key) as THREE.MeshPhysicalMaterial | undefined
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({ color, metalness: 0.6, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.15 })
    materials.set(key, m)
  }
  return m
}

/** The light grey team parts show in the base pass; the team layer covers them in the game. */
export const TEAM_GREY = 0xc8c8c8
/** The team pass's material: plain white, so the game's tint gives the player's colour, shaded by the light. */
const TEAM_WHITE = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0 })
/** Writes depth but no colour, so non-team parts still hide team parts behind them in the team pass. */
const HIDER = new THREE.MeshBasicMaterial({ colorWrite: false })

/** A mesh of `geometry` and `material` that casts and receives shadows. */
export function mesh(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material)
  m.castShadow = true
  m.receiveShadow = true
  return m
}

/** The studio: one renderer, scene, light and shadow ground, reused for every frame. */
export class Studio {
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.OrthographicCamera()
  private readonly sun = new THREE.DirectionalLight(SUN_COLOR, SUN_INTENSITY)
  private readonly ground: THREE.Mesh
  private readonly contact: THREE.Mesh

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = EXPOSURE
    // The sky lights everything from every side; the sun adds its warmth and the shadows.
    const skyScene = new THREE.Scene()
    skyScene.add(skyAlong(STUDIO_SUN))
    this.scene.environment = new THREE.PMREMGenerator(this.renderer).fromScene(skyScene).texture
    this.scene.environmentIntensity = SKY_LIGHT
    this.sun.position.set(STUDIO_SUN.x, STUDIO_SUN.y, STUDIO_SUN.z).multiplyScalar(20)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.radius = 3
    this.sun.shadow.bias = -0.0005
    const sc = this.sun.shadow.camera
    sc.left = -4; sc.right = 4; sc.top = 4; sc.bottom = -4; sc.near = 1; sc.far = 50
    this.scene.add(this.sun, this.sun.target)
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: CAST_SHADOW_ALPHA }))
    this.ground.rotation.x = -Math.PI / 2
    this.ground.receiveShadow = true
    this.scene.add(this.ground)
    this.contact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: contactTexture(), transparent: true, opacity: CONTACT_SHADOW_ALPHA, depthWrite: false }))
    this.contact.rotation.x = -Math.PI / 2
    this.contact.position.y = 0.002 // just above the shadow ground, so the two never fight
    this.scene.add(this.contact)
    // The camera sits south of the origin, above it, looking back at it.
    this.camera.position.set(0, Math.sin(PITCH) * 30, Math.cos(PITCH) * 30)
    this.camera.lookAt(0, 0, 0)
    this.camera.near = 0.1
    this.camera.far = 100
  }

  /**
   * Photographs `model` in `pose` at `t`, turned to face `dir` (0 south,
   * clockwise as seen from above), and returns the base and team pictures at
   * 1× size. The team picture is null for models without team parts.
   */
  shoot(model: Model, pose: string, t: number, dir: number): { base: HTMLCanvasElement; team: HTMLCanvasElement | null } {
    const object = model.build(pose, t)
    // Facing west is a quarter turn clockwise seen from above, which is negative about +y.
    object.rotation.y = (-Math.PI / 4) * dir
    this.scene.add(object)
    // The contact pool covers the model's footprint and a little more, whatever way it faces.
    const box = new THREE.Box3().setFromObject(object)
    this.contact.scale.set((box.max.x - box.min.x) * 1.15, (box.max.z - box.min.z) * 1.15, 1)
    this.contact.position.x = (box.min.x + box.max.x) / 2
    this.contact.position.z = (box.min.z + box.max.z) / 2
    const { w, h } = model.size
    const { x: ax, y: ay } = model.anchor
    this.camera.left = -ax * w
    this.camera.right = (1 - ax) * w
    this.camera.top = ay * h
    this.camera.bottom = -(1 - ay) * h
    this.camera.updateProjectionMatrix()
    const pxW = Math.round(w * PX_PER_TILE * RENDER_SCALE)
    const pxH = Math.round(h * PX_PER_TILE * RENDER_SCALE)
    this.renderer.setSize(pxW, pxH, false)
    this.renderer.render(this.scene, this.camera)
    const base = fadeShadowEdges(shrink(this.renderer.domElement, pxW / RENDER_SCALE, pxH / RENDER_SCALE))
    let team: HTMLCanvasElement | null = null
    if (model.team) {
      const swapped: [THREE.Mesh, THREE.Material | THREE.Material[]][] = []
      object.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return
        swapped.push([o, o.material])
        o.material = isTeam(o) ? TEAM_WHITE : HIDER
      })
      this.ground.visible = this.contact.visible = false
      this.renderer.render(this.scene, this.camera)
      team = shrink(this.renderer.domElement, pxW / RENDER_SCALE, pxH / RENDER_SCALE)
      this.ground.visible = this.contact.visible = true
      for (const [m, material] of swapped) m.material = material
    }
    this.scene.remove(object)
    object.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose() })
    return { base, team }
  }
}

/** Pixels over which a shadow running out of its frame thins away. */
const EDGE_FADE_PX = 8

/**
 * Fades shadow-only pixels (alpha under 128: cast shadows and the contact
 * pool, never the solid model) over the last few pixels to each edge of
 * `canvas`, so a long shadow thins out instead of ending in a straight cut
 * where its frame stops. Returns `canvas`.
 */
function fadeShadowEdges(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = canvas.getContext('2d')!
  const { width, height } = canvas
  const img = ctx.getImageData(0, 0, width, height)
  const d = img.data
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const edge = Math.min(x, y, width - 1 - x, height - 1 - y)
      if (edge >= EDGE_FADE_PX) continue
      const i = (y * width + x) * 4 + 3
      if (d[i]! < 128) d[i] = Math.round(d[i]! * ((edge + 0.5) / EDGE_FADE_PX))
    }
  }
  ctx.putImageData(img, 0, 0)
  return canvas
}

/** A soft round falloff for the contact pool: full in the middle, gone at the rim (alpha maps read green). */
function contactTexture(): THREE.Texture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const g = canvas.getContext('2d')!
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  grad.addColorStop(0, '#ffffff')
  grad.addColorStop(0.45, '#b0b0b0')
  grad.addColorStop(1, '#000000')
  g.fillStyle = grad
  g.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(canvas)
}

/** A `w`×`h` copy of `source`, smoothly scaled down. */
function shrink(source: HTMLCanvasElement, w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w)
  canvas.height = Math.round(h)
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas
}
