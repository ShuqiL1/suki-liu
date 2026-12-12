import { homeIsIdle } from './experience'
import { studio, type StudioState } from './store'

/**
 * The address bar and the studio's experiences.
 *
 * Each experience registers its hash (#work, #resume, #beyond-the-screen, #contact) with
 * the same open and close functions its object and its navigation item use. Opening pushes
 * a history entry; closing from the interface steps back. So the browser's Back always
 * closes what is open, Forward re-opens it, and a link with the hash opens it on arrival.
 */
export interface Route {
  hash: string
  /** on screen or on its way there (not while it is closing) */
  active: (s: StudioState) => boolean
  open: (push: boolean) => boolean
  close: (fromHistory: boolean) => void
}

const routes: Route[] = []
let backPending = false

export function addRoute(r: Route) {
  routes.push(r)
}

/** history.back(), once: a second Back or Escape before the browser answers is ignored. */
export function stepBack() {
  if (backPending) return
  backPending = true
  history.back()
}

/** Take the hash off the address without adding an entry. */
export function leaveAddress(hash: string) {
  if (location.hash === hash) history.replaceState(history.state, '', location.pathname + location.search)
}

/** Open whatever the address names, if the homepage is at rest. Called after every close. */
export function followAddress() {
  if (!homeIsIdle()) return
  const r = routes.find((x) => x.hash === location.hash)
  if (r && !r.open(false)) leaveAddress(r.hash)
}

export function installRouter() {
  window.addEventListener('popstate', () => {
    backPending = false
    const s = studio.get()
    for (const r of routes) if (r.active(s) && location.hash !== r.hash) r.close(true)
    followAddress()
  })
  // a link straight to an experience opens it once the studio is at rest
  const named = routes.find((x) => x.hash === location.hash)
  if (named && !named.active(studio.get())) {
    const unsubscribe = studio.subscribe(() => {
      if (studio.get().phase !== 'explore') return
      unsubscribe()
      followAddress()
    })
  }
}
