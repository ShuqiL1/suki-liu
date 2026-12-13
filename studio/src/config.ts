import { LOOK_SUN_COLOR, LOOK_SUN_DIRECTION } from './scene/look'

export type Quality = 'low' | 'medium' | 'high'

export interface QualitySettings {
  /** [starting pixel ratio, ceiling the adaptive controller may climb to] */
  dpr: [number, number]
  grassNear: number
  grassFar: number
  grassHorizon: number
  flowers: number
  trees: number
  terrainSegments: [number, number]
  shadowMapSize: number
  ao: boolean
  bloom: boolean
  multisampling: number
  pollen: number
}

export const QUALITY: Record<Quality, QualitySettings> = {
  low: {
    dpr: [0.85, 1],
    grassNear: 16000,
    grassFar: 26000,
    grassHorizon: 22000,
    flowers: 500,
    trees: 9000,
    terrainSegments: [512, 160],
    shadowMapSize: 1024,
    ao: false,
    bloom: false,
    multisampling: 0,
    pollen: 60,
  },
  medium: {
    dpr: [1, 1.25],
    grassNear: 45000,
    grassFar: 70000,
    grassHorizon: 60000,
    flowers: 2800,
    trees: 18000,
    terrainSegments: [768, 200],
    shadowMapSize: 2048,
    ao: true,
    bloom: true,
    multisampling: 0,
    pollen: 140,
  },
  high: {
    dpr: [1.25, 1.5],
    grassNear: 90000,
    grassFar: 130000,
    grassHorizon: 110000,
    flowers: 5200,
    trees: 32000,
    terrainSegments: [1024, 256],
    shadowMapSize: 2048,
    ao: true,
    bloom: true,
    multisampling: 4,
    pollen: 220,
  },
}

export function detectQuality(): Quality {
  const param = new URLSearchParams(location.search).get('quality')
  if (param === 'low' || param === 'medium' || param === 'high') return param
  const coarse = matchMedia('(pointer: coarse)').matches
  const small = Math.min(screen.width, screen.height) < 700
  if (coarse || small) return 'low'
  const gpu = gpuName()
  if (/mali|adreno|powervr|swiftshader|llvmpipe|software/i.test(gpu)) return 'low'
  // integrated laptop graphics: keep the meadow lighter
  if (/intel|uhd|iris|hd graphics/i.test(gpu)) return 'medium'
  const cores = navigator.hardwareConcurrency ?? 4
  const nativePixels = innerWidth * innerHeight * (window.devicePixelRatio || 1) ** 2
  return cores <= 4 || nativePixels > 5_000_000 ? 'medium' : 'high'
}

// The composer uses several buffers per rendered pixel. Budget the complete viewport
// as well as the ratio so a large Retina window cannot multiply every buffer's cost.
export function renderRatios(quality: Quality, width: number, height: number) {
  const [start, ceiling] = QUALITY[quality].dpr
  const max = Math.min(window.devicePixelRatio || 1, ceiling, Math.sqrt(2_400_000 / Math.max(1, width * height)))
  return { min: Math.min(max, quality === 'low' ? 0.65 : 0.75), start: Math.min(max, start), max }
}

function gpuName(): string {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    if (!gl) return ''
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER))
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return name
  } catch {
    return ''
  }
}

export function prefersReducedMotion(): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Late-afternoon sun from the scene's left; set by the lighting look (scene/look.ts). */
export const SUN_DIRECTION = LOOK_SUN_DIRECTION
export const SUN_COLOR = LOOK_SUN_COLOR

/** Paper / ink of the ASCII loader. sRGB hex — converted to linear where needed. */
export const PAPER_HEX = '#f1ede4'
export const INK_HEX = '#2d2a26'

/** Desk dimensions in metres. Front edge faces +Z (the visitor). */
export const DESK = {
  width: 1.6,
  depth: 0.78,
  height: 0.74,
  top: 0.035,
}

/** Where the original site lives relative to the studio (case studies, the resume PDF). */
export const LEGACY_BASE: string = import.meta.env.VITE_LEGACY_BASE ?? '../'

/** The resume PDF in the original site's assets: the single source the reader is built from. */
export const RESUME_PDF = `${LEGACY_BASE}suki_portfolio_assets/suki-resume-2026.pdf`
