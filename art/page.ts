/**
 * The render page that `npm run art` drives. For a sheet it photographs every
 * frame the game needs, crops each to its visible pixels, packs them into
 * pages and returns the pages as WebP images with a Phaser multiatlas
 * describing where each frame is and where its anchor point lies.
 */
import { Studio, type Model } from './scene.ts'
import { packFrames } from './pack.ts'
import { groundTile } from './ground.ts'
import { natureModel } from './models/nature.ts'
import { buildingModel } from './models/buildings.ts'
import { unitModel } from './models/units.ts'
import { renderScene as drawScene } from './scenes.ts'
import { bakeGround } from './groundBake.ts'
import { levelByNumber } from '../src/levels/index.ts'
import type { SceneId } from '../src/game/story.ts'
import { baseFrames, BANDIT_KINDS, BUILDING_KINDS, hasTeam, POSE_FRAMES, teamFrame, UNIT_KINDS, type SheetName } from '../src/render/frames.ts'

/** How one frame is made: a model in a pose, or a flat ground painting. */
type Shot = { model: Model; pose: string; t: number; dir: number } | { flat: () => HTMLCanvasElement }

/** Finds how to make each frame of a sheet; sheets without models yet are left out. */
const SHEETS: Partial<Record<SheetName, (name: string) => Shot>> = {
  nature: (name) => {
    const model = natureModel(name)
    return model ? { model, pose: 'idle', t: 0, dir: 0 } : { flat: () => groundTile(name) }
  },
  buildings: (name) => ({ model: buildingModel(name), pose: 'idle', t: 0, dir: 0 }),
  units: (name) => {
    const [kind, pose, dir, i] = name.split('/') as [string, string, string, string]
    return { model: unitModel(kind), pose, t: Number(i) / (POSE_FRAMES[pose] ?? 1), dir: Number(dir) }
  },
}

/** Largest page side; within what every WebGL device can hold as one texture. */
const MAX_PAGE = 4096
/** WebP quality: high enough that shading stays smooth. */
const QUALITY = 0.9

/** One rendered frame, cropped: its picture, its team layer, and where its anchor sits inside it. */
type Rendered = { base: HTMLCanvasElement; team: HTMLCanvasElement | null; anchor: { x: number; y: number }; teamPixels: number }

/** Every base frame rendered in this run, for the contact sheet. */
const rendered = new Map<string, Rendered>()

/** The bounds of the pixels that are not fully transparent in either canvas, or null if both are empty. */
function opaqueBounds(...canvases: HTMLCanvasElement[]): { x: number; y: number; w: number; h: number } | null {
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1
  for (const c of canvases) {
    const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < c.width; x++) {
        if (data[(y * c.width + x) * 4 + 3]! === 0) continue
        if (x < x0) x0 = x
        if (y < y0) y0 = y
        if (x > x1) x1 = x
        if (y > y1) y1 = y
      }
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }
}

/** A copy of `rect` of `source`. */
function crop(source: HTMLCanvasElement, rect: { x: number; y: number; w: number; h: number }): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = rect.w
  c.height = rect.h
  c.getContext('2d')!.drawImage(source, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h)
  return c
}

/** Pixels in `canvas` that are not fully transparent. */
function countOpaque(canvas: HTMLCanvasElement): number {
  const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
  let n = 0
  for (let i = 3; i < data.length; i += 4) if (data[i]! > 0) n++
  return n
}

let studio: Studio | null = null

/** Makes frame `name` with `shot`, cropped to its visible pixels. */
function make(shot: Shot): Rendered {
  if ('flat' in shot) return { base: shot.flat(), team: null, anchor: { x: 0, y: 0 }, teamPixels: 0 }
  studio ??= new Studio()
  const { base, team } = studio.shoot(shot.model, shot.pose, shot.t, shot.dir)
  const ax = shot.model.anchor.x * base.width
  const ay = shot.model.anchor.y * base.height
  // A frame with nothing visible keeps one pixel, so it still has a size and an anchor.
  const box = opaqueBounds(...(team ? [base, team] : [base])) ?? { x: Math.floor(ax), y: Math.floor(ay), w: 1, h: 1 }
  const out = crop(base, box)
  const teamOut = team ? crop(team, box) : null
  return { base: out, team: teamOut, anchor: { x: (ax - box.x) / box.w, y: (ay - box.y) / box.h }, teamPixels: teamOut ? countOpaque(teamOut) : 0 }
}

/** The sheets this page has models for. */
function availableSheets(): SheetName[] {
  return Object.keys(SHEETS) as SheetName[]
}

/** Renders `sheet`: its pages as WebP data URLs and its Phaser multiatlas. */
async function renderSheet(sheet: SheetName): Promise<{ pages: string[]; atlas: unknown }> {
  const shotOf = SHEETS[sheet]
  if (!shotOf) throw new Error(`No models for sheet ${sheet}`)
  const pictures = new Map<string, { canvas: HTMLCanvasElement; anchor: { x: number; y: number }; teamPixels?: number }>()
  for (const name of baseFrames(sheet)) {
    const r = make(shotOf(name))
    rendered.set(name, r)
    pictures.set(name, { canvas: r.base, anchor: r.anchor, ...(hasTeam(sheet, name) ? { teamPixels: r.teamPixels } : {}) })
    if (hasTeam(sheet, name)) {
      // A frame with a team twin always has one, even if empty, so the game never asks for a missing frame.
      const team = r.team ?? crop(r.base, { x: 0, y: 0, w: r.base.width, h: r.base.height })
      if (!r.team) team.getContext('2d')!.clearRect(0, 0, team.width, team.height)
      pictures.set(teamFrame(name), { canvas: team, anchor: r.anchor })
    }
    // Let the page breathe between frames, so a long run doesn't trip the browser's hang detection.
    if (pictures.size % 50 === 0) await new Promise((resolve) => setTimeout(resolve, 0))
  }
  const { pages } = packFrames([...pictures].map(([name, p]) => ({ name, w: p.canvas.width, h: p.canvas.height })), MAX_PAGE)
  const urls: string[] = []
  const textures = pages.map((page, i) => {
    const c = document.createElement('canvas')
    c.width = page.w
    c.height = page.h
    const ctx = c.getContext('2d')!
    const frames = page.frames.map((f) => {
      const p = pictures.get(f.name)!
      ctx.drawImage(p.canvas, f.x, f.y)
      const w = p.canvas.width
      const h = p.canvas.height
      return {
        filename: f.name,
        frame: { x: f.x, y: f.y, w, h },
        rotated: false,
        trimmed: false,
        spriteSourceSize: { x: 0, y: 0, w, h },
        sourceSize: { w, h },
        anchor: { x: round(p.anchor.x), y: round(p.anchor.y) },
        ...(p.teamPixels === undefined ? {} : { teamPixels: p.teamPixels }),
      }
    })
    urls.push(c.toDataURL('image/webp', QUALITY))
    return { image: `${sheet}-${i}.webp`, format: 'RGBA8888', size: { w: page.w, h: page.h }, scale: 1, frames }
  })
  return { pages: urls, atlas: { textures, meta: { app: 'Realm RTS npm run art', version: '1' } } }
}

/** Rounds to 4 places, so the committed atlas stays readable and stable. */
const round = (n: number): number => Math.round(n * 10000) / 10000

/**
 * An unlabelled sheet of every unit (standing, facing the camera), every
 * building (finished, plain walls) and the trees and deposits rendered in
 * this run, in a fixed order, for checking at a glance that each is what it
 * looks like.
 */
function contactSheet(): string {
  const names = [
    ...[...UNIT_KINDS, ...BANDIT_KINDS.map((k) => `${k}-bandit`)].map((k) => `${k}/idle/0/0`),
    ...BUILDING_KINDS.map((k) => `${k}/plain/built`),
    'tree/oak/1', 'tree/pine/1', 'stump', 'berries/full', 'stone/0', 'gold/0',
  ].filter((n) => rendered.has(n))
  const cell = 200
  const columns = 6
  const zoom = 2
  const c = document.createElement('canvas')
  c.width = cell * columns
  c.height = cell * Math.max(1, Math.ceil(names.length / columns))
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#e9e4d6'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.imageSmoothingQuality = 'high'
  names.forEach((name, i) => {
    const r = rendered.get(name)!
    const scale = Math.min(zoom, (cell - 16) / r.base.width, (cell - 16) / r.base.height)
    const w = r.base.width * scale
    const h = r.base.height * scale
    const x = (i % columns) * cell + (cell - w) / 2
    const y = Math.floor(i / columns) * cell + (cell - h) / 2
    ctx.drawImage(r.base, x, y, w, h)
    // Team parts shown in the default blue, as a player would see them.
    if (r.team) {
      const tinted = document.createElement('canvas')
      tinted.width = r.team.width
      tinted.height = r.team.height
      const t = tinted.getContext('2d')!
      t.drawImage(r.team, 0, 0)
      t.globalCompositeOperation = 'multiply'
      t.fillStyle = '#3b82f6'
      t.fillRect(0, 0, tinted.width, tinted.height)
      t.globalCompositeOperation = 'destination-in'
      t.drawImage(r.team, 0, 0)
      ctx.drawImage(tinted, x, y, w, h)
    }
  })
  return c.toDataURL('image/png')
}

/** Renders backdrop scene `id` at `width`×`height` as a WebP data URL at `quality` (0–1), for `npm run scenes`. */
function renderScene(id: SceneId, width: number, height: number, quality: number): string {
  return drawScene(id, width, height).toDataURL('image/webp', quality)
}

/** Bakes level `n`'s ground as a WebP data URL at `quality` (0–1), for `npm run grounds`. */
function renderGround(n: number, quality: number): string {
  const level = levelByNumber(n)
  if (!level) throw new Error(`no level ${n}`)
  return bakeGround(level, quality)
}

declare global {
  interface Window {
    renderScene: typeof renderScene
    renderGround: typeof renderGround
    availableSheets: typeof availableSheets
    renderSheet: typeof renderSheet
    contactSheet: typeof contactSheet
  }
}
window.availableSheets = availableSheets
window.renderSheet = renderSheet
window.contactSheet = contactSheet
window.renderScene = renderScene
window.renderGround = renderGround
