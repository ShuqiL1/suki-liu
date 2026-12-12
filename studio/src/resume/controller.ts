import { useSyncExternalStore } from 'react'
import { homeIsIdle } from '../state/experience'
import { frames } from '../state/frames'
import { addRoute, followAddress, leaveAddress, stepBack } from '../state/router'
import { createStore, studio } from '../state/store'

/**
 * Picking the resume up from the paper stack and putting it back.
 *
 * Clicking the stack and the RESUME navigation item both call `requestResume`; Back,
 * Escape and the browser's Back button all end in `requestResumeClose`. The 3D side
 * (ResumeStage) runs the transitions; the reader (ResumeViewer) shows the document.
 */

export const RESUME_HASH = '#resume'

/** Pending request for the 3D side. */
export const resumeRequest = { open: false, close: false }

export interface ResumeUIState {
  /** the reader is on screen (it fades in over the sheet when the camera arrives) */
  visible: boolean
  /** reduced motion: a plain paper veil covers the change instead of the flight */
  veil: boolean
  zoom: number
  page: number
  pages: number
}

export const resumeUI = createStore<ResumeUIState>({ visible: false, veil: false, zoom: 1, page: 1, pages: 2 })

export function useResumeUI<S>(selector: (s: ResumeUIState) => S): S {
  return useSyncExternalStore(resumeUI.subscribe, () => selector(resumeUI.get()))
}

/** Where page 1 of the reader is on screen right now (registered by the reader). */
export const readerLink = { pageRect: null as null | (() => DOMRect | null) }

export function requestResume(push = true): boolean {
  if (!homeIsIdle()) return false
  resumeRequest.open = true
  resumeRequest.close = false
  studio.set({ resume: 'opening', hoverResume: false, hoverComputer: false, hoverBook: false })
  if (push && location.hash !== RESUME_HASH) history.pushState({ studio: 'resume' }, '', RESUME_HASH)
  return true
}

/**
 * Put the resume back. From the interface this also steps history back, so Back/Forward agree.
 * The state changes at once, so a second Back or Escape during the journey is ignored.
 */
export function requestResumeClose(fromHistory = false) {
  const s = studio.get()
  if (s.resume === 'closed' || s.resume === 'closing') return
  resumeRequest.close = true
  studio.set({ resume: 'closing' })
  frames.kick() // the canvas renders on demand only while reading
  if (fromHistory) return
  if (history.state?.studio === 'resume') stepBack()
  else leaveAddress(RESUME_HASH)
}

export function finishResumeClose() {
  resumeRequest.close = false
  studio.set({ resume: 'closed' })
  followAddress() // Forward pressed on the way back, or another experience asked for
}

/** Browser Back/Forward between the homepage and the resume (see state/router). */
export function installResumeHistory() {
  addRoute({ hash: RESUME_HASH, active: (s) => s.resume === 'opening' || s.resume === 'reading', open: requestResume, close: requestResumeClose })
}
