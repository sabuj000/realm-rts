/**
 * The physical sky shared by the ground bake and the sprite studio. Seen
 * through a PMREM it lights everything from the whole sky, blue from above
 * and warm toward the sun, so the land and the sprites on it are lit alike.
 */
import { Sky } from 'three/examples/jsm/objects/Sky.js'

/** A physical sky whose sun sits along `dir`, for image-based light. */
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
