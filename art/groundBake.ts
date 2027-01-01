/**
 * Bakes a campaign level's ground with real light, for `npm run grounds`.
 *
 * The land is a mesh whose heights and colours come from the ground model
 * (`src/render/ground/model.ts`), so free-play painting matches it. A
 * physical sky lights everything (image-based light) and its sun, along the
 * shared `SUN`, casts soft shadows. Wet ground near water is glossy and dry
 * ground matte (a roughness map from the model's wetness); hollows are
 * darkened. Water is a rippled, clearcoated sheet that reflects the sky. The
 * camera looks straight down at one game pixel per pixel, north at the top.
 */
import * as THREE from 'three'
import { Sky } from 'three/examples/jsm/objects/Sky.js'
import { groundField, RELIEF, sampleColor, sampleHeight, sampleWetness, SUN } from '../src/render/ground/model.ts'
import { levelTerrain, type Level } from '../src/sim/level.ts'

/** Game pixels per tile. */
const PX = 32
/** Mesh cells per tile: two game pixels each, fine enough for the sun to rake across tussocks. */
const SEG = 16
/** The water sheet's height; the model puts every land point above 0 and every water bed below -0.1. */
const WATER_LEVEL = -0.06 * RELIEF

/** Renders `level`'s ground as a WebP data URL at `quality` (0–1). */
export function bakeGround(level: Level, quality: number): string {
  const terrain = levelTerrain(level)
  const f = groundField(terrain, level.seed)
  const W = terrain.width, H = terrain.height

  const geo = new THREE.PlaneGeometry(W, H, W * SEG, H * SEG)
  geo.rotateX(-Math.PI / 2)
  geo.translate(W / 2, 0, H / 2)
  const pos = geo.attributes.position!
  const heights = new Float32Array(pos.count)
  for (let i = 0; i < pos.count; i++) {
    heights[i] = sampleHeight(f, pos.getX(i), pos.getZ(i))
    // Steepened by RELIEF, as the painter shades it; the camera looks straight down, so only the light sees it.
    pos.setY(i, heights[i]! * RELIEF)
  }
  geo.computeVertexNormals()

  // Vertex colours from the model, darkened in hollows (a baked cavity term the sky light alone misses).
  const row = W * SEG + 1
  const colors = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    const c = sampleColor(f, pos.getX(i), pos.getZ(i))
    const ix = i % row, iz = Math.floor(i / row)
    let around = 0, k = 0
    for (const [dx, dz] of [[-3, 0], [3, 0], [0, -3], [0, 3], [-6, 0], [6, 0], [0, -6], [0, 6]] as const) {
      const jx = ix + dx, jz = iz + dz
      if (jx < 0 || jz < 0 || jx >= row || jz > H * SEG) continue
      around += heights[jz * row + jx]!
      k++
    }
    const cavity = Math.min(0.45, Math.max(0, (around / k - heights[i]!) * 3.5))
    colors.set([c[0] * (1 - cavity), c[1] * (1 - cavity), c[2] * (1 - cavity)], i * 3)
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))

  // Roughness: 0.42 on wet ground by the water, 0.95 on dry ground (three.js reads the green channel).
  const rough = document.createElement('canvas')
  rough.width = W * 4
  rough.height = H * 4
  const rc = rough.getContext('2d')!
  const img = rc.createImageData(rough.width, rough.height)
  for (let y = 0; y < rough.height; y++) {
    for (let x = 0; x < rough.width; x++) {
      const wet = sampleWetness(f, (x + 0.5) / 4, (y + 0.5) / 4)
      img.data[(y * rough.width + x) * 4 + 1] = Math.round(255 * (0.95 + (0.42 - 0.95) * wet))
      img.data[(y * rough.width + x) * 4 + 3] = 255
    }
  }
  rc.putImageData(img, 0, 0)
  const roughTex = new THREE.CanvasTexture(rough)
  const landMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, roughnessMap: roughTex, metalness: 0 })
  const ground = new THREE.Mesh(geo, landMat)
  ground.receiveShadow = true
  ground.castShadow = true

  const scene = new THREE.Scene()
  scene.add(ground)

  // Water: a rippled sheet reflecting the sky; the bed below shows through darker where it is deep.
  const sheetGeo = new THREE.PlaneGeometry(W, H, W * 4, H * 4).rotateX(-Math.PI / 2).translate(W / 2, WATER_LEVEL, H / 2)
  const sp = sheetGeo.attributes.position!
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i), z = sp.getZ(i)
    sp.setY(i, WATER_LEVEL + Math.sin(x * 2.1 + Math.sin(z * 1.3) * 1.5) * Math.sin(z * 2.7 - x * 0.8) * 0.006)
  }
  sheetGeo.computeVertexNormals()
  const waterMat = new THREE.MeshPhysicalMaterial({ color: 0x1d3f4f, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.82, clearcoat: 1, clearcoatRoughness: 0.05 })
  const sheet = new THREE.Mesh(sheetGeo, waterMat)
  sheet.receiveShadow = true
  scene.add(sheet)

  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.setSize(W * PX, H * PX)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.6
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap

  // The sky is the light source: its image lights everything, and its sun casts the shadows.
  const sky = skyAlong(SUN)
  const skyScene = new THREE.Scene()
  skyScene.add(sky)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const env = pmrem.fromScene(skyScene).texture
  scene.environment = env
  scene.environmentIntensity = 0.25

  const centre = new THREE.Vector3(W / 2, 0, H / 2)
  const sun = new THREE.DirectionalLight(0xffe3b3, 3)
  sun.position.set(SUN.x, SUN.y, SUN.z).multiplyScalar(80).add(centre)
  sun.target.position.copy(centre)
  sun.castShadow = true
  sun.shadow.mapSize.set(4096, 4096)
  const sc = sun.shadow.camera
  sc.left = -W; sc.right = W; sc.top = H; sc.bottom = -H; sc.near = 1; sc.far = 200
  sun.shadow.bias = -0.0004
  sun.shadow.radius = 4
  scene.add(sun, sun.target)

  // Straight down; camera x is world x and camera up is world -z, so north is at the top.
  const cam = new THREE.OrthographicCamera(0, W, 0, -H, 0.1, 100)
  cam.position.set(0, 50, 0)
  cam.up.set(0, 0, -1)
  cam.lookAt(0, 0, 0)
  cam.updateProjectionMatrix()
  renderer.render(scene, cam)
  const url = renderer.domElement.toDataURL('image/webp', quality)

  for (const d of [geo, sheetGeo, landMat, waterMat, roughTex, env, pmrem]) d.dispose()
  renderer.dispose()
  renderer.forceContextLoss()
  return url
}

/** A physical sky whose sun sits along `dir`, for image-based light; shared with the sprite studio. */
export function skyAlong(dir: { readonly x: number; readonly y: number; readonly z: number }): Sky {
  const sky = new Sky()
  sky.scale.setScalar(1000)
  const u = sky.material.uniforms
  u['turbidity']!.value = 4
  u['rayleigh']!.value = 1.6
  u['mieCoefficient']!.value = 0.005
  u['mieDirectionalG']!.value = 0.8
  u['sunPosition']!.value.set(dir.x, dir.y, dir.z)
  return sky
}
