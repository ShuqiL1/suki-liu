import { useSyncExternalStore } from 'react'
import type { Quality } from '../config'

/**
 * loading      — assets streaming; ASCII render of the real desk, revealed by progress
 * materialize  — ASCII cells resolve into the lit, textured scene; haze clears outward
 * approach     — camera flies from the 45° overview to the seated, frontal view
 * explore      — resting state; identity + navigation visible
 */
export type Phase = 'loading' | 'materialize' | 'approach' | 'explore'

/**
 * Where the visitor is relative to the computer:
 * scene      the 3D homepage
 * entering   camera flying into the screen
 * revealing  camera arrived; the HTML gallery fades in over the identical frame
 * gallery    the HTML gallery alone; 3D rendering paused
 * leaving    3D resumed at the screen; waits two frames, then the gallery fades out
 * exiting    camera flying back to the desk
 */
export type View = 'scene' | 'entering' | 'revealing' | 'gallery' | 'leaving' | 'exiting'

/**
 * The book on the desk ("Beyond the Screen"):
 * closed    in its row on the desk
 * opening   taken out of the row and opened in front of the camera
 * reading   open; the 3D scene behind it is a still picture and renders only on demand
 * closing   closed and put back
 */
export type BookPhase = 'closed' | 'opening' | 'reading' | 'closing'

/** The resume taken from the paper stack: same four phases as the book. */
export type ResumePhase = 'closed' | 'opening' | 'reading' | 'closing'

export interface StudioState {
  quality: Quality
  reducedMotion: boolean
  /** True bytes-loaded fraction across every critical asset (0..1). */
  progress: number
  /** Label of the asset currently streaming, for the system text. */
  currentAsset: string
  assetsReady: boolean
  phase: Phase
  /** Visitor has already seen the intro this session (or pressed Skip). */
  shortIntro: boolean
  skipRequested: boolean
  lampOn: boolean
  error: string | null
  view: View
  /** Opened straight into the gallery (#work); the 3D scene loads behind it. */
  restoring: boolean
  /** Camera is resting inside the screen and rendering can pause. */
  parked: boolean
  /** Pointer is over the computer. */
  hoverComputer: boolean
  book: BookPhase
  /** Pointer is over the book on the desk. */
  hoverBook: boolean
  resume: ResumePhase
  /** Pointer is over the paper stack. */
  hoverResume: boolean
  /** The contact panel is open (no camera movement; the scene stays live behind it). */
  contact: boolean
}

type Listener = () => void

export function createStore<T extends object>(initial: T) {
  let state = initial
  const listeners = new Set<Listener>()
  return {
    get: () => state,
    set: (patch: Partial<T> | ((s: T) => Partial<T>)) => {
      const next = typeof patch === 'function' ? patch(state) : patch
      let changed = false
      for (const k in next) {
        if (!Object.is(state[k as keyof T], next[k as keyof T])) {
          changed = true
          break
        }
      }
      if (!changed) return
      state = { ...state, ...next }
      listeners.forEach((l) => l())
    },
    subscribe: (l: Listener) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
  }
}

export const SESSION_KEY = 'studio.introSeen'

function readIntroSeen(): boolean {
  try {
    return sessionStorage.getItem(SESSION_KEY) === '1'
  } catch {
    return false
  }
}

export function markIntroSeen(): void {
  try {
    sessionStorage.setItem(SESSION_KEY, '1')
  } catch {
    /* private mode — replaying is acceptable */
  }
}

export const studio = createStore<StudioState>({
  quality: 'high',
  reducedMotion: false,
  progress: 0,
  currentAsset: 'initialising',
  assetsReady: false,
  phase: 'loading',
  shortIntro: readIntroSeen() || new URLSearchParams(location.search).has('skipintro'),
  skipRequested: false,
  lampOn: true,
  error: null,
  view: 'scene',
  restoring: false,
  parked: false,
  hoverComputer: false,
  book: 'closed',
  hoverBook: false,
  resume: 'closed',
  hoverResume: false,
  contact: false,
})

/**
 * What the visitor sees of the loading progress: never ahead of `progress`, eased so
 * fast loads still read. Updated every frame by the director, so it lives outside the
 * store — the loader text reads it directly instead of re-rendering React each frame.
 */
export const progressView = { display: 0 }

export function useStudio<S>(selector: (s: StudioState) => S): S {
  return useSyncExternalStore(studio.subscribe, () => selector(studio.get()))
}
