import { Color, Vector3 } from 'three'

/**
 * The homepage's lighting, as one set of numbers: sun, sky fill, cloud shadows across the
 * meadow, haze and the final grade. `original` is the lighting as it was before the
 * refinement; A, B and C are retained as documented references. Variation B is the
 * approved production look. `?light=a|b|c|original` remains available for diagnostics,
 * and VITE_LOOK can override the build default when a comparison build is needed.
 */
export type LookId = 'original' | 'a' | 'b' | 'c'

export interface Look {
  id: LookId
  label: string
  /** degrees above the horizon */
  sunElevation: number
  /** degrees: where the sun is, seen from above; 0 = behind the visitor (+z), -90 = scene left (-x) */
  sunAzimuth: number
  sunColor: [number, number, number]
  sunIntensity: number
  /** image-based sky light (HDRI) and the hemisphere fill under it */
  env: number
  hemi: number
  /**
   * Cloud shadows. lit = fraction of the ground in sun (0..1, before the clearing),
   * shade = sunlight left inside a cloud shadow, soft = edge width, size = typical patch (m).
   * 'near*' shapes the meadow around the desk; focus is the sunlit clearing the desk stands in.
   */
  clouds: null | {
    size: number
    lit: number
    soft: number
    shade: number
    nearSize: number
    nearLit: number
    focus: [x: number, z: number, rx: number, rz: number]
    /**
     * the swathe of sun reaching back from the desk into the meadow: x and z where it starts,
     * half-width there (m), widening per metre, skew (degrees, + = towards scene right), length (m)
     */
    swathe: [x: number, z: number, half: number, spread: number, skew: number, length: number]
    /** shadow across the near foreground: [from z, to z, strength] */
    front: [number, number, number]
    /** colour of what is left of the sun in shadow: slightly cooler */
    shadeTint: [number, number, number]
    /** m/s: the pattern's drift (0 = still) */
    drift: number
  }
  haze: { density: number; color: [number, number, number]; sun: [number, number, number] }
  grade: {
    balance: [number, number, number]
    lift: number
    curve: number
    saturation: number
    contrast: number
    vignette: number
  }
  /** shadow-map filter radius: smaller = crisper directional shadows */
  shadowRadius: number
  /** how strongly grass blades answer direct sun (1 = as before) */
  grassSun: number
}

const ORIGINAL: Look = {
  id: 'original',
  label: 'Original',
  sunElevation: 22.6,
  sunAzimuth: -67.6,
  sunColor: [1.0, 0.8, 0.58],
  sunIntensity: 4.8,
  env: 0.78,
  hemi: 0.2,
  clouds: null,
  haze: { density: 1 / 12500, color: [0.5, 0.63, 0.82], sun: [1.0, 0.82, 0.62] },
  grade: { balance: [1.035, 1.0, 0.94], lift: 0.018, curve: 0.22, saturation: 0.16, contrast: 0.06, vignette: 0.42 },
  shadowRadius: 3.5,
  grassSun: 1,
}

export const LOOKS: Record<LookId, Look> = {
  original: ORIGINAL,
  /** A — Natural afternoon: soft sun, moderate contrast, realistic cloud patches. */
  a: {
    id: 'a',
    label: 'A · Natural afternoon',
    sunElevation: 30,
    sunAzimuth: -74,
    sunColor: [1.0, 0.86, 0.69],
    sunIntensity: 7.0,
    env: 0.42,
    hemi: 0.1,
    clouds: {
      size: 260,
      lit: 0.45,
      soft: 0.12,
      shade: 0.22,
      nearSize: 11,
      nearLit: 0.5,
      focus: [0.1, 0.0, 2.1, 1.25],
      swathe: [-0.3, 0.9, 2.2, 0.26, -6, 55],
      front: [1.0, 2.0, 0.55],
      shadeTint: [0.93, 0.98, 1.04],
      drift: 0.12,
    },
    haze: { density: 1 / 13000, color: [0.47, 0.59, 0.76], sun: [1.0, 0.84, 0.66] },
    grade: { balance: [1.025, 1.0, 0.955], lift: 0.01, curve: 0.26, saturation: 0.14, contrast: 0.05, vignette: 0.3 },
    shadowRadius: 3.0,
    grassSun: 1.3,
  },
  /** B — Editorial sunlight: the desk in a pool of sun, deeper shadow around it (closest to the reference). */
  b: {
    id: 'b',
    label: 'B · Editorial sunlight',
    sunElevation: 32,
    sunAzimuth: -80,
    sunColor: [1.0, 0.85, 0.66],
    sunIntensity: 8.0,
    env: 0.33,
    hemi: 0.08,
    clouds: {
      size: 240,
      lit: 0.28,
      soft: 0.1,
      shade: 0.12,
      nearSize: 12,
      nearLit: 0.4,
      focus: [0.15, 0.05, 1.9, 1.1],
      swathe: [-0.2, 0.9, 1.9, 0.19, -7, 44],
      front: [0.85, 1.75, 0.88],
      shadeTint: [0.9, 0.97, 1.05],
      drift: 0.12,
    },
    haze: { density: 1 / 14500, color: [0.41, 0.52, 0.69], sun: [0.98, 0.83, 0.66] },
    grade: { balance: [1.025, 1.0, 0.955], lift: 0.006, curve: 0.3, saturation: 0.12, contrast: 0.04, vignette: 0.26 },
    shadowRadius: 2.6,
    grassSun: 1.5,
  },
  /** C — Cinematic late afternoon: lower, warmer sun, longer shadows, richer haze. */
  c: {
    id: 'c',
    label: 'C · Cinematic late afternoon',
    sunElevation: 19,
    sunAzimuth: -82,
    sunColor: [1.0, 0.77, 0.53],
    sunIntensity: 7.6,
    env: 0.36,
    hemi: 0.08,
    clouds: {
      size: 260,
      lit: 0.36,
      soft: 0.11,
      shade: 0.15,
      nearSize: 11,
      nearLit: 0.42,
      focus: [0.15, 0.0, 2.0, 1.2],
      swathe: [-0.4, 0.9, 1.9, 0.22, -12, 48],
      front: [0.95, 1.9, 0.78],
      shadeTint: [0.91, 0.97, 1.05],
      drift: 0.12,
    },
    haze: { density: 1 / 10000, color: [0.47, 0.55, 0.7], sun: [1.0, 0.78, 0.55] },
    grade: { balance: [1.045, 1.0, 0.925], lift: 0.008, curve: 0.28, saturation: 0.13, contrast: 0.05, vignette: 0.28 },
    shadowRadius: 2.8,
    grassSun: 1.45,
  },
}

function pick(): LookId {
  const q = (typeof location !== 'undefined' ? new URLSearchParams(location.search).get('light') : null)?.toLowerCase()
  if (q && q in LOOKS) return q as LookId
  const env = (import.meta.env.VITE_LOOK as string | undefined)?.toLowerCase()
  if (env && env in LOOKS) return env as LookId
  return 'b'
}

export const LOOK: Look = LOOKS[pick()]

export function sunDirection(l: Look): Vector3 {
  if (l.id === 'original') return new Vector3(-0.8, 0.36, 0.33).normalize() // exactly as before
  const e = (l.sunElevation * Math.PI) / 180
  const a = (l.sunAzimuth * Math.PI) / 180
  return new Vector3(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)).normalize()
}

export const LOOK_SUN_DIRECTION = sunDirection(LOOK)
export const LOOK_SUN_COLOR = new Color(...LOOK.sunColor)
