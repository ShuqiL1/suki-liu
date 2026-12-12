import { BOARD_H, BOARD_W, CLOSED_T, EDITION } from './spec'

/**
 * Printed surfaces of "Beyond the Screen": oatmeal linen with debossed serif type.
 * Pure canvas drawing, shared by the closed book on the desk and the reading book.
 */

const SERIF = '"Instrument Serif", Georgia, serif'
const SANS = '"DM Sans", system-ui, sans-serif'

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')!]
}

/** Small deterministic PRNG, so the weave is the same on every visit. */
export function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

let linenTile: HTMLCanvasElement | null = null

/** A seamless 256 px tile of plain-weave linen: warp and weft threads with slubs. */
export function linen(): HTMLCanvasElement {
  if (linenTile) return linenTile
  const N = 256
  const [cv, g] = canvas(N, N)
  g.fillStyle = EDITION.linen
  g.fillRect(0, 0, N, N)
  const r = rng(7)
  // threads broken into short over/under runs of varying tone: woven, not ruled
  const threads = (horizontal: boolean) => {
    for (let i = 0; i < N; i += 2) {
      let at = Math.floor(r() * 8) - 8
      while (at < N) {
        const len = 2 + Math.floor(r() * 9)
        const dark = r() < 0.5
        g.fillStyle = dark ? `rgba(92,78,58,${0.025 + r() * 0.045})` : `rgba(255,251,242,${0.03 + r() * 0.06})`
        for (const o of [at, at - N, at + N]) {
          if (horizontal) g.fillRect(o, i, len, 1)
          else g.fillRect(i, o, 1, len)
        }
        at += len
      }
      // slubs: short thicker runs, wrapped so the tile stays seamless
      if (r() < 0.25) {
        const s0 = Math.floor(r() * N)
        const len = 5 + Math.floor(r() * 16)
        g.fillStyle = `rgba(110,94,70,${0.025 + r() * 0.035})`
        for (const o of [s0, s0 - N]) {
          if (horizontal) g.fillRect(o, i, len, 1.3)
          else g.fillRect(i, o, 1.3, len)
        }
      }
    }
  }
  threads(true)
  threads(false)
  // fibre speckle
  for (let k = 0; k < 1400; k++) {
    g.fillStyle = r() < 0.5 ? 'rgba(80,66,48,0.10)' : 'rgba(255,255,255,0.12)'
    g.fillRect(Math.floor(r() * N), Math.floor(r() * N), 1, 1)
  }
  linenTile = cv
  return cv
}

function fillLinen(g: CanvasRenderingContext2D, w: number, h: number, scale = 1) {
  const pat = g.createPattern(linen(), 'repeat')!
  g.save()
  g.scale(scale, scale)
  g.fillStyle = pat
  g.fillRect(0, 0, w / scale + 1, h / scale + 1)
  g.restore()
  // the faintest light falloff across the board, as on a real cloth cover
  const shade = g.createLinearGradient(0, 0, w, h)
  shade.addColorStop(0, 'rgba(255,252,245,0.05)')
  shade.addColorStop(1, 'rgba(60,48,32,0.05)')
  g.fillStyle = shade
  g.fillRect(0, 0, w, h)
}

/** Type pressed into cloth: a soft highlight below, the ink, then the weave over the ink. */
function deboss(g: CanvasRenderingContext2D, draw: (dx: number, dy: number) => void, ink = EDITION.ink, depth = 1.6) {
  g.save()
  g.fillStyle = 'rgba(255,251,240,0.45)'
  draw(depth * 0.6, depth * 0.8)
  g.fillStyle = 'rgba(40,30,18,0.16)'
  draw(-depth * 0.4, -depth * 0.5)
  g.fillStyle = ink
  draw(0, 0)
  g.restore()
}

function weaveOverInk(g: CanvasRenderingContext2D, w: number, h: number) {
  g.save()
  g.globalCompositeOperation = 'soft-light'
  g.globalAlpha = 0.55
  g.fillStyle = g.createPattern(linen(), 'repeat')!
  g.fillRect(0, 0, w, h)
  g.restore()
}

export const COVER_TEXT = {
  title: 'Beyond the Screen',
  subtitle: 'A collection of things I make, love and explore.',
  author: 'Shuqi Liu',
}

/** Front cover, 1024 px wide at the board's proportions. */
export function drawFrontCover(width = 1024): HTMLCanvasElement {
  const w = width
  const h = Math.round((width * BOARD_H) / BOARD_W)
  const k = w / 1024
  const [cv, g] = canvas(w, h)
  fillLinen(g, w, h, 1.1 * k)
  const left = 96 * k
  g.textBaseline = 'alphabetic'
  // title: one line, set close and quiet in the upper third
  g.font = `400 ${104 * k}px ${SERIF}`
  deboss(g, (dx, dy) => g.fillText(COVER_TEXT.title, left + dx, 236 * k + dy))
  g.font = `italic 400 ${36 * k}px ${SERIF}`
  deboss(g, (dx, dy) => g.fillText(COVER_TEXT.subtitle, left + 2 * k + dx, 300 * k + dy), EDITION.inkSoft, 1.1)
  // a single hairline, blind-pressed (no ink), above the author
  g.fillStyle = 'rgba(70,56,38,0.22)'
  g.fillRect(left, h - 196 * k, 64 * k, 2 * k)
  g.fillStyle = 'rgba(255,250,240,0.4)'
  g.fillRect(left, h - 194 * k, 64 * k, 1.2 * k)
  g.font = `400 ${40 * k}px ${SERIF}`
  deboss(g, (dx, dy) => g.fillText(COVER_TEXT.author, left + dx, h - 128 * k + dy))
  weaveOverInk(g, w, h)
  return cv
}

/** Back cover: plain cloth with the title small at the foot. */
export function drawBackCover(width = 512): HTMLCanvasElement {
  const w = width
  const h = Math.round((width * BOARD_H) / BOARD_W)
  const k = w / 512
  const [cv, g] = canvas(w, h)
  fillLinen(g, w, h, 0.55 * k)
  g.font = `400 ${15 * k}px ${SANS}`
  g.textAlign = 'center'
  deboss(g, (dx, dy) => g.fillText('BEYOND THE SCREEN  ·  SHUQI LIU', w / 2 + dx, h - 46 * k + dy), EDITION.inkSoft, 0.8)
  weaveOverInk(g, w, h)
  return cv
}

/** Spine, read top to bottom when the book stands upright (canvas: width = thickness). */
export function drawSpine(height = 1536): HTMLCanvasElement {
  const h = height
  const w = Math.round((h * CLOSED_T) / BOARD_H)
  const k = h / 1536
  const [cv, g] = canvas(w, h)
  fillLinen(g, w, h, 0.9 * k)
  // a touch deeper than the boards: the spine catches less light
  g.fillStyle = 'rgba(70,58,40,0.06)'
  g.fillRect(0, 0, w, h)
  g.save()
  g.translate(w / 2, 0)
  g.rotate(Math.PI / 2)
  g.textBaseline = 'middle'
  g.font = `400 ${74 * k}px ${SERIF}`
  deboss(g, (dx, dy) => g.fillText(COVER_TEXT.title, 120 * k + dx, 2 * k + dy))
  g.font = `500 ${24 * k}px ${SANS}`
  g.textAlign = 'right'
  deboss(g, (dx, dy) => g.fillText('SHUQI LIU', h - 110 * k + dx, 2 * k + dy), EDITION.inkSoft, 0.9)
  g.restore()
  weaveOverInk(g, w, h)
  return cv
}
