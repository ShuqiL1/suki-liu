/**
 * The ocean behind the gallery: a slow swell field drawn as a halftone — dots on a
 * diagonal grid whose size follows the field, like a printed photograph of water.
 *
 * One renderer draws it for both the full-screen page canvas and the 3D monitor's
 * texture. Dots and field samples sit on lattices fixed in viewport coordinates, so the
 * two renderings put the same dot, at the same size, in the same place at the hand-off.
 *
 * Every time-dependent term turns a whole number of cycles over LOOP seconds, so the
 * motion repeats seamlessly. Dots are pre-rendered sprites, and a frame repaints only the
 * dots whose size changed — a small fraction, since the field moves a few px per second.
 */

export const OCEAN = {
  /** horizontal dot pitch, CSS px; rows sit half a pitch apart, offset by half a pitch */
  pitch: 8,
  /** field sampling grid, CSS px (dots interpolate between samples) */
  sample: 16,
  /** dot size steps; radius grows as level^0.75 so the smallest dots fade out softly */
  levels: 16,
  /** largest dot radius as a fraction of the nearest-neighbour distance */
  maxRadius: 0.42,
  /** procedural seconds for the motion to repeat exactly */
  loop: 240,
  speed: 2.52,
  bg: '#f4f3ef',
  ink: '#b0b0ac',
}

const NEIGHBOUR = OCEAN.pitch / Math.SQRT2
const RMAX = NEIGHBOUR * OCEAN.maxRadius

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

const SW1 = { c: Math.cos(0.95), s: Math.sin(0.95) }
const SW2 = { c: Math.cos(2.05), s: Math.sin(2.05) }
const RIP = { c: Math.cos(1.1), s: Math.sin(1.1) }

/**
 * Ink density (0..1) at viewport point (x, y) CSS px, time t seconds: long diagonal swells,
 * warped so they flow, shaded into soft masses with wide calm areas, and a gentle ripple
 * banding through the darker water. Speeds are around 3 px per second.
 */
export function oceanDensity(x: number, y: number, t: number): number {
  const th = (TAU * t * OCEAN.speed) / OCEAN.loop
  return sampleDensity(x, y, th, Math.cos(th), Math.sin(th))
}

function sampleDensity(x: number, y: number, th: number, c: number, s: number): number {
  const w1 = vnoise(x * 0.0011 + 0.9 * c, y * 0.0011 + 0.9 * s)
  const w2 = vnoise(x * 0.0013 + 7 - 0.9 * s, y * 0.0013 + 3 + 0.9 * c)
  const u = x + (w1 - 0.5) * 380
  const v = y + (w2 - 0.5) * 420
  const sw = 0.5 + 0.5 * Math.sin(0.0079 * (u * SW1.c + v * SW1.s) - th)
  const sw2 = 0.5 + 0.5 * Math.sin(0.0051 * (u * SW2.c + v * SW2.s) + th + 2)
  const n = vnoise(u * 0.0021 + 0.7 * c + 21, v * 0.0028 + 0.7 * s + 5)
  const f = 0.5 * sw + 0.32 * sw2 + 0.38 * n
  const ripple = 0.5 + 0.5 * Math.sin(0.034 * (u * RIP.c + v * RIP.s) - 4 * th)
  return Math.min(1, smooth(0.42, 1.05, f) * (0.82 + 0.18 * ripple))
}

/**
 * Dot sprites for one pixel scale, one per size level. Each is the dot on its own cell of
 * the diagonal grid — a paper-coloured diamond — so a single draw repaints a dot completely
 * (level 0 is the bare diamond) without touching its neighbours, whose cells only meet it
 * along the diamond's edges.
 */
class DotSprites {
  readonly atlas: HTMLCanvasElement
  /** sprite cell size, device px */
  readonly size: number
  constructor(readonly scale: number) {
    this.size = Math.ceil(OCEAN.pitch * scale)
    this.atlas = document.createElement('canvas')
    this.atlas.width = this.size * OCEAN.levels
    this.atlas.height = this.size
    const g = this.atlas.getContext('2d')!
    const half = this.size / 2
    const reach = (OCEAN.pitch / 2) * scale
    for (let k = 0; k < OCEAN.levels; k++) {
      const cx = k * this.size + half
      g.fillStyle = OCEAN.bg
      g.beginPath()
      g.moveTo(cx, half - reach)
      g.lineTo(cx + reach, half)
      g.lineTo(cx, half + reach)
      g.lineTo(cx - reach, half)
      g.closePath()
      g.fill()
      if (k === 0) continue
      g.fillStyle = OCEAN.ink
      g.beginPath()
      g.arc(cx, half, RMAX * Math.pow(k / (OCEAN.levels - 1), 0.75) * scale, 0, TAU)
      g.fill()
    }
  }
}

/**
 * The halftone, drawn incrementally: every dot's size level is remembered and a frame
 * repaints only the dots that changed.
 *
 * `configure` sets the viewport-coordinate rectangle to cover and where viewport (0, 0)
 * falls on the canvas — the page's canvas uses the viewport as is; the monitor texture
 * covers the whole 16:9 display around it.
 */
export class OceanLayer {
  private g: CanvasRenderingContext2D
  private sprites: DotSprites
  private codes = new Uint8Array(0)
  private cols = 0
  private rows = 0
  private i0 = 0
  private j0 = 0
  // field samples
  private field = new Float32Array(0)
  private fc = 0
  private fr = 0
  private fi0 = 0
  private fj0 = 0
  private map = { ox: 0, oy: 0 }
  /** Next draw repaints everything (after a resize). */
  full = true

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly scale: number,
  ) {
    this.g = canvas.getContext('2d', { alpha: false })!
    this.sprites = new DotSprites(scale)
  }

  configure(rect: { x0: number; y0: number; x1: number; y1: number }, map: { ox: number; oy: number }) {
    const { pitch: p, sample: S } = OCEAN
    this.i0 = Math.floor(rect.x0 / p) - 1
    this.j0 = Math.floor(rect.y0 / (p / 2)) - 1
    this.cols = Math.ceil(rect.x1 / p) + 2 - this.i0
    this.rows = Math.ceil(rect.y1 / (p / 2)) + 2 - this.j0
    this.fi0 = Math.floor(rect.x0 / S) - 2
    this.fj0 = Math.floor(rect.y0 / S) - 2
    this.fc = Math.ceil(rect.x1 / S) + 3 - this.fi0
    this.fr = Math.ceil(rect.y1 / S) + 3 - this.fj0
    this.field = new Float32Array(this.fc * this.fr)
    this.map = { ox: map.ox, oy: map.oy }
    this.codes = new Uint8Array(this.cols * this.rows)
    this.full = true
  }

  /** Kept for the font-swap hook; dots need no font. */
  repaintGlyphs() {}

  /** Bring the canvas to time t; returns how many dots were painted. */
  draw(t: number): number {
    const { g, sprites: sp, scale: s } = this
    const { pitch: p, sample: S, levels: L } = OCEAN
    const phase = (TAU * t * OCEAN.speed) / OCEAN.loop
    const cos = Math.cos(phase)
    const sin = Math.sin(phase)
    // 1. field samples on the coarse grid
    for (let r = 0; r < this.fr; r++) {
      const y = (this.fj0 + r) * S
      for (let c = 0; c < this.fc; c++) {
        this.field[r * this.fc + c] = sampleDensity((this.fi0 + c) * S, y, phase, cos, sin)
      }
    }
    const full = this.full
    if (full) {
      g.fillStyle = OCEAN.bg
      g.fillRect(0, 0, this.canvas.width, this.canvas.height)
      this.codes.fill(0)
    }
    const size = sp.size
    const half = size / 2
    const { ox, oy } = this.map
    let painted = 0
    // 2. dots: interpolate the field, compare with the size already on the canvas
    for (let r = 0; r < this.rows; r++) {
      const j = this.j0 + r
      const y = j * (p / 2)
      const shift = (((j % 2) + 2) % 2) * (p / 2)
      const fy = y / S - this.fj0
      const ry = Math.floor(fy)
      const ty = fy - ry
      const rowA = ry * this.fc
      const rowB = rowA + this.fc
      for (let c = 0; c < this.cols; c++) {
        const x = (this.i0 + c) * p + shift
        const fx = x / S - this.fi0
        const cx = Math.floor(fx)
        const tx = fx - cx
        const a = this.field[rowA + cx]
        const b = this.field[rowA + cx + 1]
        const d = a + (b - a) * tx + (this.field[rowB + cx] - a + (a - b - this.field[rowB + cx] + this.field[rowB + cx + 1]) * tx) * ty
        const code = Math.max(0, Math.min(L - 1, Math.round(d * (L - 1))))
        const k = r * this.cols + c
        const prev = this.codes[k]
        if (code === prev && !full) continue
        this.codes[k] = code
        const px = (x + ox) * s - half
        const py = (y + oy) * s - half
        // one draw: the sprite's paper diamond clears the old dot, then shows the new one
        if (code || !full) g.drawImage(sp.atlas, code * size, 0, size, size, px, py, size, size)
        painted++
      }
    }
    this.full = false
    return painted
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
