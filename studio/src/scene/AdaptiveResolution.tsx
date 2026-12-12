import { useFrame, useThree } from '@react-three/fiber'
import { useRef } from 'react'
import { studio } from '../state/store'

const forced = Number.isFinite(parseFloat(new URLSearchParams(location.search).get('dpr') ?? ''))

/** Frame-time windows (90th percentile, ms) that trigger a step down or allow a step up. */
const SLOW_P90 = 22 // consistently below ~45 fps
const FAST_P90 = 18 // comfortably above ~55 fps
const WINDOW_S = 2
const STEP = 0.25

/**
 * Pixel ratio driven by measured frame times, with hysteresis so it never flip-flops:
 * every change resizes the canvas and the post-processing buffers, which is itself a
 * hitch. It acts only once the scene is at rest (never during the opening sequence):
 *  - starts at the tier's comfortable ratio, so the intro never pays for a resize;
 *  - climbs one step after three steady windows, up to the device/tier ceiling;
 *  - a slow window right after a climb reverts it and locks;
 *  - otherwise steps down when frames are consistently slow, at most a few times.
 */
export function AdaptiveResolution({ min, max }: { min: number; max: number }) {
  const setDpr = useThree((s) => s.setDpr)
  const gl = useThree((s) => s.gl)
  const st = useRef({ samples: new Float32Array(512), n: 0, since: 0, steady: 0, cooldown: 0, justClimbed: false, locked: forced, changes: 0 })

  useFrame((_, delta) => {
    const s = st.current
    const now = studio.get()
    // only at rest on the homepage: never during the intro or a trip into the screen
    if (s.locked || now.phase !== 'explore' || now.view !== 'scene' || now.book !== 'closed') {
      s.n = 0
      s.since = 0
      return
    }
    s.cooldown = Math.max(0, s.cooldown - delta)
    if (s.cooldown > 0) return
    if (s.n < s.samples.length) s.samples[s.n++] = delta * 1000
    s.since += delta
    if (s.since < WINDOW_S) return
    const p90 = s.samples.subarray(0, s.n).sort()[Math.floor(s.n * 0.9)]
    s.n = 0
    s.since = 0
    const dpr = gl.getPixelRatio()
    const set = (v: number) => {
      setDpr(Math.round(v * 100) / 100)
      s.cooldown = 1.5
      s.steady = 0
      if (++s.changes >= 6) s.locked = true
    }
    if (p90 > SLOW_P90) {
      if (s.justClimbed) {
        set(dpr - STEP)
        s.locked = true
      } else if (dpr > min + 0.01) set(Math.max(min, dpr - STEP))
      s.justClimbed = false
    } else {
      s.justClimbed = false
      if (p90 < FAST_P90 && ++s.steady >= 3 && dpr < max - 0.01) {
        set(Math.min(max, dpr + STEP))
        s.justClimbed = true
      } else if (p90 >= FAST_P90) s.steady = 0
    }
  })
  return null
}
