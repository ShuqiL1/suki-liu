import { createStore, studio, useStudio } from '../state/store'
import { homeIsIdle } from '../state/experience'
import { frames } from '../state/frames'
import { addRoute, followAddress, leaveAddress, stepBack } from '../state/router'
import { useSyncExternalStore } from 'react'

/**
 * Taking the book off the desk and putting it back.
 *
 * The phase lives in the studio store (`book`); this module holds the requests, the
 * history entry (#beyond-the-screen, so the browser's Back button closes the book) and
 * the reading position, which is kept for the session. The 3D side (BookStage) watches
 * `bookRequest` and runs the transitions; the page controls (BookUI) read `bookUI`.
 */

export const BOOK_HASH = '#beyond-the-screen'
const POSITION_KEY = 'studio.book.spread'

/** What the interface shows while the book is open (written by BookStage). */
export interface BookUIState {
  spread: number
  spreads: number
  page: number
  pages: number
  single: boolean
  canNext: boolean
  canPrev: boolean
  description: string
  /** the controls are on screen */
  visible: boolean
  /** reduced motion: a plain paper veil covers the change instead of the camera flight */
  veil: boolean
}

export const bookUI = createStore<BookUIState>({
  spread: 0,
  spreads: 8,
  page: 1,
  pages: 16,
  single: false,
  canNext: true,
  canPrev: false,
  description: '',
  visible: false,
  veil: false,
})

export function useBookUI<S>(selector: (s: BookUIState) => S): S {
  return useSyncExternalStore(bookUI.subscribe, () => selector(bookUI.get()))
}

/** Commands from the interface to the open book (set by BookStage while it is open). */
export const bookCommands = {
  next: () => {},
  prev: () => {},
  goTo: (_spread: number) => {},
}

/** Pending request for the 3D side: open, close, or nothing. */
export const bookRequest = { open: false, close: false }

export function canOpenBook(): boolean {
  return homeIsIdle()
}

/** Take the book off the desk. `push` adds the history entry (not when following history). */
export function requestOpen(push = true): boolean {
  if (!canOpenBook()) return false
  bookRequest.open = true
  bookRequest.close = false
  studio.set({ book: 'opening', hoverBook: false, hoverComputer: false })
  if (push && location.hash !== BOOK_HASH) history.pushState({ studio: 'book' }, '', BOOK_HASH)
  return true
}

/**
 * Put the book back. From the interface this also steps history back, so Back/Forward agree.
 * The state changes at once, so a second Back or Escape pressed during the journey is ignored
 * (it would otherwise step history back twice and leave the page).
 */
export function requestClose(fromHistory = false) {
  const s = studio.get()
  if (s.book === 'closed' || s.book === 'closing') return
  bookRequest.close = true
  studio.set({ book: 'closing' })
  frames.kick() // the canvas may be rendering on demand only
  if (fromHistory) return
  if (history.state?.studio === 'book') stepBack()
  else leaveAddress(BOOK_HASH)
}

/** Called by BookStage when the book is back in its row. */
export function finishClose() {
  bookRequest.close = false
  studio.set({ book: 'closed' })
  followAddress() // Forward pressed on the way back, or another experience asked for
}

export function readPosition(): number {
  try {
    const n = parseInt(sessionStorage.getItem(POSITION_KEY) ?? '0', 10)
    return Number.isFinite(n) ? n : 0
  } catch {
    return 0
  }
}

export function savePosition(spread: number) {
  try {
    sessionStorage.setItem(POSITION_KEY, String(spread))
  } catch {
    /* private mode: the book opens at the start next time */
  }
}

/** Browser Back/Forward between the homepage and the open book (see state/router). */
export function installBookHistory() {
  addRoute({ hash: BOOK_HASH, active: (s) => s.book === 'opening' || s.book === 'reading', open: requestOpen, close: requestClose })
}

export function useBookPhase() {
  return useStudio((s) => s.book)
}
