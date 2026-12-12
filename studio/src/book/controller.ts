import { createStore, studio, useStudio } from '../state/store'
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
  const s = studio.get()
  return s.phase === 'explore' && s.view === 'scene' && s.book === 'closed'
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

/** Put the book back. From the interface this goes through history, so Back/Forward agree. */
export function requestClose(fromHistory = false) {
  const s = studio.get()
  if (s.book === 'closed' || s.book === 'closing') return
  if (!fromHistory && history.state?.studio === 'book') {
    history.back() // popstate → requestClose(true)
    return
  }
  if (!fromHistory && location.hash === BOOK_HASH) history.replaceState(history.state, '', location.pathname + location.search)
  bookRequest.close = true
}

/** Called by BookStage when the book is back in its row. */
export function finishClose() {
  bookRequest.close = false
  studio.set({ book: 'closed' })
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

/** Browser Back/Forward between the homepage and the open book; opening on load. */
export function installBookHistory() {
  window.addEventListener('popstate', () => {
    const b = studio.get().book
    if (location.hash === BOOK_HASH) {
      if (b === 'closed') requestOpen(false)
    } else if (b === 'opening' || b === 'reading') requestClose(true)
  })
  // a link to #beyond-the-screen opens the book once the studio is at rest
  if (location.hash === BOOK_HASH) {
    const unsubscribe = studio.subscribe(() => {
      const s = studio.get()
      if (s.phase !== 'explore') return
      unsubscribe()
      if (location.hash === BOOK_HASH && !requestOpen(false)) history.replaceState(history.state, '', location.pathname + location.search)
    })
  }
}

export function useBookPhase() {
  return useStudio((s) => s.book)
}
