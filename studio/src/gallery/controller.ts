import type { MeshStandardMaterial } from 'three'
import { studio } from '../state/store'
import { oceanClock } from './ocean'
import { galleryScreen, galleryView } from './screen'

/**
 * Entering and leaving the computer.
 *
 * The camera's progress lives here (`zoom.p`, advanced by the scene's frame loop); the
 * view state lives in the store. The display shows the live, low-resolution picture on
 * the homepage and a full-resolution picture, drawn at the hand-off moment with the
 * ocean clock held, while the camera flies in or out.
 */
export const zoom = {
  /** 0 = seated at the desk, 1 = the display fills the viewport */
  p: 0,
  /** frames rendered since 3D resumed (leaving) */
  frames: 0,
  /** seconds to wait before flying back (the gallery fades first) */
  hold: 0,
  enterS: 1.8,
  exitS: 1.6,
}

/** The display's material, registered by the scene. */
export const screenLink = { material: null as MeshStandardMaterial | null }

const WORK = '#work'
let pendingExit = false

export function canEnter(): boolean {
  const s = studio.get()
  return s.phase === 'explore' && s.view === 'scene' && s.book === 'closed'
}

function showHandoffPicture() {
  const t = oceanClock.hold()
  const tex = galleryScreen.draw('hi', t, galleryView.scroll)
  if (screenLink.material) screenLink.material.emissiveMap = tex
}

/** Fly into the screen. `push` adds the #work history entry (not when following history). */
export function requestEnter(push = true): boolean {
  if (!canEnter()) return false
  showHandoffPicture()
  zoom.p = 0
  studio.set({ view: 'entering', hoverComputer: false })
  if (push && location.hash !== WORK) history.pushState({ studio: 'work' }, '', WORK)
  return true
}

/** Leave the gallery. From UI this goes through history so Back/Forward stay consistent. */
export function requestExit(fromHistory = false) {
  const s = studio.get()
  if (s.view === 'revealing' || (s.view === 'gallery' && !s.parked)) {
    // still arriving, or the scene is still loading behind a restored gallery
    pendingExit = true
    if (!fromHistory && history.state?.studio === 'work') history.back()
    return
  }
  if (s.view !== 'gallery') return
  if (!fromHistory && history.state?.studio === 'work') {
    history.back() // popstate → requestExit(true)
    return
  }
  if (!fromHistory && location.hash === WORK) history.replaceState(history.state, '', location.pathname + location.search)
  beginLeave()
}

function beginLeave() {
  pendingExit = false
  showHandoffPicture()
  zoom.p = 1
  zoom.frames = 0
  studio.set({ view: 'leaving', parked: false })
}

/** The page has fully replaced the 3D frame. */
export function onRevealed() {
  studio.set({ view: 'gallery', parked: true })
  oceanClock.release()
  if (pendingExit) requestExit(true)
}

/** A restored gallery's scene has finished loading and sits behind it, ready to resume. */
export function onParked() {
  studio.set({ parked: true })
  if (pendingExit) requestExit(true)
}

/** The camera is back at the desk. */
export function finishExit() {
  const t = oceanClock.now()
  oceanClock.release()
  const tex = galleryScreen.draw('lo', t, galleryView.scroll)
  if (screenLink.material) screenLink.material.emissiveMap = tex
  zoom.p = 0
  studio.set({ view: 'scene' })
}

/** Browser Back/Forward between the homepage and #work. */
export function installHistory() {
  window.addEventListener('popstate', () => {
    const v = studio.get().view
    if (location.hash === WORK) {
      if (v === 'scene') requestEnter(false)
    } else if (v !== 'scene') requestExit(true)
  })
}
