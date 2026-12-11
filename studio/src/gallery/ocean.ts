/**
 * The ASCII ocean behind the gallery: a slow swell field drawn as monochrome glyphs.
 *
 * One function draws it for both the full-screen HTML canvas and the 3D monitor's
 * texture. Cells sit on one lattice in viewport coordinates, so the two renderings
 * show the same glyph in the same place at the moment one replaces the other.
 *
 * Every time-dependent term turns a whole number of cycles over LOOP seconds, so the
 * motion repeats seamlessly. Glyphs are pre-rendered sprites (one per glyph and ink
 * level): a frame is a few thousand drawImage calls, no text layout, no DOM.
 */

export const OCEAN = {
  cellW: 10,
  cellH: 14,
  fontPx: 11,
  /** seconds for the motion to repeat exactly */
  loop: 240,
  bg: '#f4f3ef',
  ink: [28, 28, 26] as const,
}

const RAMP = ['.', '·', ':', '-', '~', '=', '+', '*']
const LEVELS = 8

// ---- value noise (fixed seed, 256-periodic) -------------------------------------------
const PERM = new Uint8Array(512)
const VAL = new Float32Array(256)
{
  let seed = 0x2f6b1d
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
  const p = Array.from({ length: 256 }, (_, i) => i)
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[p[i], p[j]] = [p[j], p[i]]
  }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255]
  for (let i = 0; i < 256; i++) VAL[i] = rnd()
}
function vnoise(x: number, y: number): number {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const fx = x - xi
  const fy = y - yi
  const u = fx * fx * (3 - 2 * fx)
  const v = fy * fy * (3 - 2 * fy)
  const X = xi & 255
  const Y = yi & 255
  const a = VAL[PERM[PERM[X] + Y]]
  const b = VAL[PERM[PERM[X + 1] + Y]]
  const c = VAL[PERM[PERM[X] + Y + 1]]
  const d = VAL[PERM[PERM[X + 1] + Y + 1]]
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

const TAU = Math.PI * 2
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

const SW1 = { c: Math.cos(1.33), s: Math.sin(1.33) }
const SW2 = { c: Math.cos(1.78), s: Math.sin(1.78) }
const RIP = { c: Math.cos(1.42), s: Math.sin(1.42) }

/**
 * Ink density (0..1) at viewport point (x, y) CSS px, time t seconds: long, gently tilted
 * swells, warped so they undulate, shaded into soft masses and crossed by slow ripple
 * lines, like light on a calm sea. Speeds are a few px per second.
 */
export function oceanDensity(x: number, y: number, t: number): number {
  const th = (TAU * t) / OCEAN.loop
  const c = Math.cos(th)
  const s = Math.sin(th)
  // slow domain warp, stronger vertically, makes the swells undulate
  const w1 = vnoise(x * 0.0011 + 0.9 * c, y * 0.0011 + 0.9 * s)
  const w2 = vnoise(x * 0.0013 + 7 - 0.9 * s, y * 0.0013 + 3 + 0.9 * c)
  const u = x + (w1 - 0.5) * 380
  const v = y + (w2 - 0.5) * 420
  // two long swells (one cycle per loop each) and soft noise make the masses
  const sw = 0.5 + 0.5 * Math.sin(0.0079 * (u * SW1.c + v * SW1.s) - th)
  const sw2 = 0.5 + 0.5 * Math.sin(0.0051 * (u * SW2.c + v * SW2.s) + th + 2)
  const n = vnoise(u * 0.0021 + 0.7 * c + 21, v * 0.0028 + 0.7 * s + 5)
  const f = 0.5 * sw + 0.32 * sw2 + 0.38 * n
  // ripple lines run through the darker water (five cycles per loop)
  const ripple = 0.5 + 0.5 * Math.sin(0.05 * (u * RIP.c + v * RIP.s) - 5 * th)
  return Math.min(1, smooth(0.38, 1.04, f) * (0.34 + 0.66 * Math.pow(ripple, 1.5)))
}

/** Glyph sprites for one pixel scale: RAMP glyphs × LEVELS ink strengths. */
export class OceanSprites {
  readonly atlas: HTMLCanvasElement
  readonly sw: number
  readonly sh: number
  constructor(readonly scale: number) {
    this.sw = Math.max(1, Math.round(OCEAN.cellW * scale))
    this.sh = Math.max(1, Math.round(OCEAN.cellH * scale))
    this.atlas = document.createElement('canvas')
    this.atlas.width = this.sw * RAMP.length
    this.atlas.height = this.sh * LEVELS
    this.paint()
  }
  /** Repaint once the mono font has loaded (the first paint may use a fallback). */
  paint() {
    const g = this.atlas.getContext('2d')!
    g.clearRect(0, 0, this.atlas.width, this.atlas.height)
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = `400 ${OCEAN.fontPx * this.scale}px "DM Mono", ui-monospace, monospace`
    const [r, gg, b] = OCEAN.ink
    for (let l = 0; l < LEVELS; l++) {
      g.fillStyle = `rgba(${r},${gg},${b},${(0.16 + (0.78 * l) / (LEVELS - 1)).toFixed(3)})`
      for (let i = 0; i < RAMP.length; i++) g.fillText(RAMP[i], (i + 0.5) * this.sw, (l + 0.5) * this.sh)
    }
  }
}

/**
 * The ocean's clock, shared by the HTML canvas and the monitor texture. `hold` freezes it
 * (the hand-off frames must match); `release` resumes from the held moment, never jumping.
 */
export const oceanClock = {
  origin: performance.now() / 1000 - 41,
  held: null as number | null,
  /** reduced motion: the ocean stays still */
  frozen: false,
  freeze() {
    this.hold()
    this.frozen = true
  },
  now(): number {
    return this.held ?? performance.now() / 1000 - this.origin
  },
  hold(): number {
    if (this.held === null) this.held = this.now()
    return this.held
  },
  release() {
    if (this.held === null || this.frozen) return
    this.origin = performance.now() / 1000 - this.held
    this.held = null
  },
}

/**
 * The ocean drawn incrementally: every cell's glyph and ink level is remembered, and a
 * frame repaints only the cells that changed (about 1% per frame at this speed) instead
 * of the whole picture.
 *
 * `configure` sets the viewport-coordinate rectangle to cover and the mapping to canvas
 * pixels — the page's canvas uses the viewport as is; the monitor texture covers the
 * whole 16:9 display around it.
 */
export class OceanLayer {
  private g: CanvasRenderingContext2D
  private sprites: OceanSprites
  private codes = new Uint8Array(0)
  private i0 = 0
  private j0 = 0
  private cols = 0
  private rows = 0
  private map = { ox: 0, oy: 0, s: 1 }
  /** Next draw repaints everything (after a resize or a font swap). */
  full = true

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly scale: number,
  ) {
    this.g = canvas.getContext('2d', { alpha: false })!
    this.sprites = new OceanSprites(scale)
  }

  configure(rect: { x0: number; y0: number; x1: number; y1: number }, map: { ox: number; oy: number }) {
    const { cellW: cw, cellH: ch } = OCEAN
    this.i0 = Math.floor(rect.x0 / cw)
    this.j0 = Math.floor(rect.y0 / ch)
    this.cols = Math.ceil(rect.x1 / cw) - this.i0
    this.rows = Math.ceil(rect.y1 / ch) - this.j0
    this.map = { ox: map.ox, oy: map.oy, s: this.scale }
    this.codes = new Uint8Array(this.cols * this.rows)
    this.full = true
  }

  repaintGlyphs() {
    this.sprites.paint()
    this.full = true
  }

  /** Bring the canvas to time t; returns how many cells were painted. */
  draw(t: number): number {
    const { g, sprites: sp } = this
    const { ox, oy, s } = this.map
    const { cellW: cw, cellH: ch } = OCEAN
    const nR = RAMP.length
    const dw = cw * s
    const dh = ch * s
    const full = this.full
    if (full) {
      g.fillStyle = OCEAN.bg
      g.fillRect(0, 0, this.canvas.width, this.canvas.height)
      this.codes.fill(0)
    }
    let painted = 0
    g.fillStyle = OCEAN.bg
    for (let r = 0; r < this.rows; r++) {
      const y = (this.j0 + r) * ch
      const py = (y + oy) * s
      const row = r * this.cols
      for (let c = 0; c < this.cols; c++) {
        const x = (this.i0 + c) * cw
        const d = oceanDensity(x + cw / 2, y + ch / 2, t)
        let code = 0
        let gi = 0
        let li = 0
        if (d >= 0.05) {
          gi = Math.min(nR - 1, Math.floor(d * nR))
          li = Math.min(LEVELS - 1, Math.floor(d * LEVELS))
          code = 1 + gi * LEVELS + li
        }
        const prev = this.codes[row + c]
        if (code === prev && !full) continue
        this.codes[row + c] = code
        const px = (x + ox) * s
        if (prev !== 0 && !full) g.fillRect(px, py, dw, dh)
        if (code) g.drawImage(sp.atlas, gi * sp.sw, li * sp.sh, sp.sw, sp.sh, px, py, dw, dh)
        painted++
      }
    }
    this.full = false
    return painted
  }
}
