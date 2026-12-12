import { studio, type StudioState } from './store'

/**
 * One primary experience at a time.
 *
 *   home        the studio at rest: objects respond to hover and click, nav is live
 *   work        the computer: Selected Work gallery (#work); case studies open on the
 *               main site and come back to #work with their scroll position
 *   resume      the resume taken from the paper stack (#resume)
 *   archive     Beyond the Screen, the book (#beyond-the-screen)
 *   contact     the frosted-glass contact panel (#contact), no camera movement
 *
 * Every way into an experience (clicking its object, its navigation item, a link with
 * its hash, the browser's Forward button) goes through the same request function in
 * that experience's controller, and every request first asks `homeIsIdle()`. Every way
 * out (its Back button, Escape, the browser's Back button) goes through the same
 * close function. So only one experience can start, transitions can't overlap, and the
 * homepage interactions come back exactly when the last one has finished closing.
 */
export type Experience = 'loading' | 'home' | 'work' | 'resume' | 'archive' | 'contact'

export function currentExperience(s: StudioState = studio.get()): Experience {
  if (s.phase !== 'explore' && s.view === 'scene') return 'loading'
  if (s.view !== 'scene') return 'work'
  if (s.book !== 'closed') return 'archive'
  if (s.resume !== 'closed') return 'resume'
  if (s.contact) return 'contact'
  return 'home'
}

/** The homepage is at rest and nothing else is open or moving. */
export function homeIsIdle(s: StudioState = studio.get()): boolean {
  return currentExperience(s) === 'home'
}

/** Something has taken over the screen (the homepage's identity, nav and status hide). */
export function isAway(s: StudioState = studio.get()): boolean {
  return s.view !== 'scene' || s.book !== 'closed' || s.resume !== 'closed'
}
