/**
 * The campaign's opening story: five illustrated panels, each a backdrop
 * scene with two short lines, written in `src/data/story.json`. It plays once
 * for each player, the first time they reach the launch page; the flag is
 * kept with their progress (`storySeen`), so it travels with a save code.
 */
import data from '../data/story.json' with { type: 'json' }
import type { Progress } from '../save/progress.ts'

/** The backdrop scenes, rendered by `npm run scenes`; `rising` is also the launch page's picture. */
export const SCENE_IDS = ['valley', 'burning', 'silence', 'return', 'rising'] as const

/** One of the backdrop scenes. */
export type SceneId = (typeof SCENE_IDS)[number]

/** One panel of the story: its scene and two lines of text. */
export type StoryPanel = { readonly scene: SceneId; readonly lines: readonly [string, string] }

/** The story's panels, in order. */
export const STORY = data.panels as unknown as readonly StoryPanel[]

/** The line under the title on the launch page. */
export const TAGLINE: string = data.tagline

/**
 * True when the story should play by itself now: this player hasn't seen it,
 * their progress can be kept (otherwise it would replay on every visit), and
 * the launch page is being shown (not skipped by `?level=` or `?seed=`).
 */
export function shouldPlayStory(progress: Progress, canSave: boolean, menuSkipped: boolean): boolean {
  return canSave && !menuSkipped && progress.storySeen !== true
}
