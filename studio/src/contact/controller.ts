import { homeIsIdle } from '../state/experience'
import { addRoute, followAddress, leaveAddress, stepBack } from '../state/router'
import { studio } from '../state/store'

/**
 * The contact panel: CONTACT in the navigation and a #contact link open it; its close
 * button, Escape, a click outside it and the browser's Back button close it. The camera
 * never moves, and the meadow stays live behind the glass.
 */
export const CONTACT_HASH = '#contact'

export function requestContact(push = true): boolean {
  if (!homeIsIdle()) return false
  studio.set({ contact: true, hoverComputer: false, hoverBook: false, hoverResume: false })
  if (push && location.hash !== CONTACT_HASH) history.pushState({ studio: 'contact' }, '', CONTACT_HASH)
  return true
}

export function requestContactClose(fromHistory = false) {
  if (!studio.get().contact) return
  studio.set({ contact: false })
  if (!fromHistory) {
    if (history.state?.studio === 'contact') stepBack()
    else leaveAddress(CONTACT_HASH)
  }
  followAddress()
}

export function installContactHistory() {
  addRoute({ hash: CONTACT_HASH, active: (s) => s.contact, open: requestContact, close: requestContactClose })
}
