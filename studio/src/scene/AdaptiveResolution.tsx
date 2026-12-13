import { useFrame, useThree } from '@react-three/fiber'
import { useLayoutEffect, useRef } from 'react'
import { renderRatios, type Quality } from '../config'
import { homeIsIdle } from '../state/experience'
import { studio } from '../state/store'

/** Frame-time windows (90th percentile, ms) that trigger a step down or allow a step up. */
const SLOW_P90 = 22 // consistently below ~45 fps
const FAST_P90 = 18 // comfortably above ~55 fps
const WINDOW_S = 1.5
const STEP = 0.15

/**
 * Pixel ratio driven by measured frame times, with hysteresis so it never flip-flops:
 * every change resizes the canvas and the post-processing buffers, which is itself a
 * hitch. It acts only once the scene is at rest (never during the opening sequence):
 *  - starts at the tier's comfortable ratio, so the intro never pays for a resize;
 *  - climbs after four steady windows, up to the device/tier/area ceiling;
 *  - a slow window after a climb reverts it and delays recovery;
 *  - otherwise steps down when frames are consistently slow.
 */
export function AdaptiveResolution({ quality, forced }: { quality: Quality; forced: boolean }) {
  const setDpr = useThree((s) => s.setDpr)
  const gl = useThree((s) => s.gl)
  const { width, height } = useThree((s) => s.size)
  const { min, max } = renderRatios(quality, width, height)
  const st = useRef({ samples: new Float32Array(512), n: 0, since: 0, steady: 0, slow: 0, cooldown: 0, previous: 0 })

  useLayoutEffect(() => {
    function enforceBudget() {
      const limit = renderRatios(quality, width, height).max
      if (!forced && gl.getPixelRatio() > limit) setDpr(limit)
      Object.assign(st.current, { n: 0, since: 0, steady: 0, slow: 0, cooldown: 1.5, previous: 0 })
    }
    enforceBudget()
    window.addEventListener('resize', enforceBudget)
    return () => window.removeEventListener('resize', enforceBudget)
  }, [forced, gl, height, quality, setDpr, width])

  useFrame((_, delta) => {
    const s = st.current
    const now = studio.get()
    // only at rest on the homepage: never during the intro or a trip into the screen
    if (forced || document.hidden || !homeIsIdle(now)) {
      s.n = 0
      s.since = 0
      s.steady = 0
      s.slow = 0
      return
    }
    s.cooldown = Math.max(0, s.cooldown - delta)
    if (s.cooldown > 0) return
    const sample = Math.min(delta, 0.25)
    if (s.n < s.samples.length) s.samples[s.n++] = sample * 1000
    s.since += sample
    if (s.since < WINDOW_S) return
    const p90 = s.samples.subarray(0, s.n).sort()[Math.floor(s.n * 0.9)]
    s.n = 0
    s.since = 0
    const dpr = gl.getPixelRatio()
    const set = (v: number, cooldown = 1.5) => {
      setDpr(v)
      s.cooldown = cooldown
      s.steady = 0
      s.slow = 0
    }
    if (p90 > SLOW_P90) {
      s.steady = 0
      if (s.previous) set(Math.max(min, Math.min(max, s.previous)), 15)
      else if (++s.slow >= 2 && dpr > min + 0.01) set(Math.max(min, Math.min(max, dpr - STEP)))
      s.previous = 0
    } else {
      s.slow = 0
      s.previous = 0
      if (p90 < FAST_P90 && ++s.steady >= 4 && dpr < max - 0.01) {
        set(Math.min(max, dpr + STEP))
        s.previous = dpr
      } else if (p90 >= FAST_P90) s.steady = 0
    }
  })
  return null
}
