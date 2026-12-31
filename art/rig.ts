/**
 * Small helpers for building and posing models: a seeded random source, so
 * the same model always comes out the same, and a joint helper that hangs a
 * part from a pivot so it can swing (an arm from the shoulder, a leg from the
 * hip).
 */
import * as THREE from 'three'

/** A seeded random source returning numbers in [0, 1); the same seed gives the same sequence (mulberry32). */
export function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A number from a string, to seed `seeded` with a frame or model name. */
export function hashOf(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

/**
 * A joint at (`x`, `y`, `z`) holding `child`, whose own origin is the pivot.
 * Rotate the returned group to swing the part about the joint.
 */
export function joint(child: THREE.Object3D, x: number, y: number, z: number): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, y, z)
  g.add(child)
  return g
}

/** Places `object` at (`x`, `y`, `z`) and returns it, for building scenes in one expression. */
export function at<T extends THREE.Object3D>(object: T, x: number, y: number, z: number): T {
  object.position.set(x, y, z)
  return object
}

/** Gathers `children` into one group. */
export function group(...children: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group()
  for (const c of children) g.add(c)
  return g
}
