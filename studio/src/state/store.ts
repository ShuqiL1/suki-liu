import { useSyncExternalStore } from 'react'
import type { Quality } from '../config'

/**
 * loading      — assets streaming; ASCII render of the real desk, revealed by progress
 * materialize  — ASCII cells resolve into the lit, textured scene; haze clears outward
 * approach     — camera flies from the 45° overview to the seated, frontal view
 * explore      — resting state; identity + navigation visible
 */
export type Phase = 'loading' | 'materialize' | 'approach' | 'explore'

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
}

type Listener = () => void

function createStore<T extends object>(initial: T) {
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
