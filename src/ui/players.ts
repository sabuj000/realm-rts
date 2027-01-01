/**
 * The "Who's playing?" page, shown before the level menu: pick a player on
 * this device, make a new one (who is shown their save code once), or bring
 * a player from another device with their code. A device with one player
 * skips it; the level menu's "Switch player" brings it back.
 */
import { normaliseCode } from '../save/code.ts'
import { fromCloud, type Cloud } from '../save/cloud.ts'
import { addExisting, choosePlayer, NAME_MAX, updatePlayer, type Device, type DeviceSave } from '../save/players.ts'
import { starTotal } from '../save/progress.ts'
import { mergePlayers } from '../save/sync.ts'
import { el, screen } from './levelMenu.ts'

/** Where to read about what is saved and where. */
export const PRIVACY_URL = 'https://github.com/sabuj000/realm-rts#saves-and-privacy'
const NO_GAME = 'No game found for that code'
const OFFLINE = 'Can\'t reach the save service. Check your connection, or use Import progress.'

/** What the page starts on: a new player when there are none, straight to the game with one, the list with more. */
export function startScreen(save: DeviceSave): 'pick' | 'new' | 'skip' {
  return save.players.length === 0 ? 'new' : save.players.length === 1 ? 'skip' : 'pick'
}

/** The players to list, most recently played first, with their stars. */
export function playersView(save: DeviceSave): { id: string; name: string; stars: number }[] {
  return [...save.players].sort((a, b) => b.savedAt - a.savedAt).map((p) => ({ id: p.id, name: p.name, stars: starTotal(p.progress) }))
}

/** `name`, or `name 2`, `name 3`… whichever isn't taken on this device (ignoring case). */
function freeName(save: DeviceSave, name: string): string {
  const taken = new Set(save.players.map((p) => p.name.toLowerCase()))
  if (!taken.has(name.toLowerCase())) return name
  for (let n = 2; ; n++) {
    const candidate = `${name.slice(0, NAME_MAX - String(n).length - 1)} ${n}`
    if (!taken.has(candidate.toLowerCase())) return candidate
  }
}

/**
 * The device (read with `device()` once the service has answered, so
 * nothing saved meanwhile is lost) with the player saved online under `typed` added and chosen
 * (merged into them if they are already here); 'bad' when `typed` isn't a
 * code (nothing is sent), 'missing' when no save has that code, 'offline'
 * when the service can't be reached.
 */
export async function joinWithCode(device: () => Device, typed: string, cloud: Cloud, now: number): Promise<Device | 'bad' | 'missing' | 'offline'> {
  const code = normaliseCode(typed)
  if (code === null) return 'bad'
  const online = await cloud.get(code)
  if (typeof online === 'string') return online
  const remote = await fromCloud(online, code, now)
  const current = device()
  const here = current.save.players.find((p) => p.code === code)
  if (here) return choosePlayer(updatePlayer(current, here.id, (p) => mergePlayers(p, remote)), here.id)
  return addExisting(current, { ...remote, name: freeName(current.save, remote.name) })
}

/** What the page can do; each returns what happened so the page can say so. */
export type PlayerActions = {
  add(name: string): Device | { error: string }
  join(code: string): Promise<'ok' | 'bad' | 'missing' | 'offline'>
  choose(id: string): void
}

/** A text button. */
function button(text: string, className: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', text, className)
  b.type = 'button'
  b.addEventListener('click', onClick)
  return b
}

/** Shows the page over `parent`; resolves once a player is chosen (new, brought by code, or picked). */
export function showPlayers(parent: HTMLElement, device: () => Device, actions: PlayerActions): Promise<void> {
  return new Promise((resolve) => {
    const view = screen(parent, () => {})
    // The game's name above the card, as on the launch page.
    view.card.before(el('p', 'Bannerwake', 'bw-title bw-title-small'))
    view.card.classList.add('players-card')
    const done = (): void => {
      view.close()
      resolve()
    }
    const privacy = (): HTMLElement => {
      const a = el('a', 'What is saved, and where', 'players-privacy')
      a.href = PRIVACY_URL
      a.target = '_blank'
      a.rel = 'noopener'
      return a
    }

    /** The list of players here, with New player and I have a code. */
    const showList = (): void => {
      view.card.replaceChildren(el('h1', 'Who\'s playing?'))
      const list = el('div', '', 'level-list')
      for (const p of playersView(device().save)) {
        const b = button('', 'level-choice', () => {
          actions.choose(p.id)
          done()
        })
        b.append(el('b', p.name), el('span', `★ ${p.stars}`))
        list.append(b)
      }
      const links = el('div', '', 'level-links')
      links.append(button('+ New player', 'level-start', showNew), button('I have a code', 'level-start', showJoin))
      view.card.append(list, links, privacy())
    }

    /** A form with one text box, a message line, and buttons. */
    const form = (heading: string, label: string, hint: string | null, submit: string, onSubmit: (value: string, say: (text: string) => void) => void): void => {
      view.card.replaceChildren(el('h1', heading))
      const f = el('form', '', 'players-form')
      const input = el('input', '', 'players-input')
      input.setAttribute('aria-label', label)
      input.placeholder = label
      input.autocomplete = 'off'
      const message = el('p', '', 'players-message')
      const say = (text: string): void => {
        message.textContent = text
      }
      const go = el('button', submit, 'level-start')
      go.type = 'submit'
      f.append(input)
      if (hint) f.append(el('p', hint, 'level-note'))
      f.append(message, go)
      if (device().save.players.length > 0) f.append(button('Back', 'level-start', showList))
      f.addEventListener('submit', (e) => {
        e.preventDefault()
        onSubmit(input.value, say)
      })
      view.card.append(f, privacy())
      input.focus()
    }

    const showNew = (): void =>
      form('New player', 'Your name', 'Use a nickname, not your full name.', 'Start', (name, say) => {
        const result = actions.add(name)
        if ('error' in result) say(result.error)
        else showCode(result)
      })

    /** The new player's code, shown once, large, with Copy. */
    const showCode = (d: Device): void => {
      const me = d.save.players.find((p) => p.id === d.save.current)!
      view.card.replaceChildren(el('h1', `Welcome, ${me.name}`), el('p', 'Your save code:'))
      const code = el('p', me.code, 'players-code')
      const copy = button('Copy', 'level-start', () => {
        void navigator.clipboard?.writeText(me.code).then(() => (copy.textContent = 'Copied'))
      })
      view.card.append(code, el('p', 'Write this down: it brings your game to another device.', 'level-hint'), copy, button('Play', 'level-start', done), privacy())
    }

    const showJoin = (): void =>
      form('I have a code', 'Your save code', null, 'Bring my game', (typed, say) => {
        say('Looking…')
        void actions.join(typed).then((result) => {
          if (result === 'ok') done()
          else say(result === 'offline' ? OFFLINE : NO_GAME)
        })
      })

    if (startScreen(device().save) === 'new') showNew()
    else showList()
  })
}
