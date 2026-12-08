import { CanvasTexture, LinearMipmapLinearFilter, SRGBColorSpace, type Texture } from 'three'

/**
 * Procedurally painted conifer silhouettes (four variants in one atlas) for
 * crossed-quad impostors. Thousands of layered, drooping branch strokes read
 * far more like real spruce at 20–120 px than faceted cones do.
 */
export function createConiferAtlas(): Texture {
  const W = 256
  const H = 512
  const variants = 4
  const c = document.createElement('canvas')
  c.width = W * variants
  c.height = H
  const g = c.getContext('2d')!
  g.clearRect(0, 0, c.width, c.height)
  let seed = 11
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    return (seed >>> 0) / 4294967296
  }
  for (let v = 0; v < variants; v++) {
    const ox = v * W + W / 2
    const top = 10 + rand() * 20
    const base = H - 6
    const halfWidth = W * (0.34 + rand() * 0.1)
    const narrow = v === 3 ? 0.62 : 1
    // trunk
    g.fillStyle = '#2b2119'
    g.fillRect(ox - 4, base - 60, 8, 60)
    // branches from bottom to top so upper tiers overlap lower ones
    const levels = 46
    for (let i = levels; i >= 0; i--) {
      const t = i / levels
      const y = top + (base - 30 - top) * t
      const w = halfWidth * narrow * Math.pow(t, 0.92) * (0.82 + 0.3 * rand())
      const strokes = 6 + Math.floor(w / 5)
      for (let k = 0; k < strokes; k++) {
        const side = k % 2 === 0 ? -1 : 1
        const len = w * (0.55 + 0.5 * rand())
        const droop = 10 + 26 * t * rand()
        const shade = 0.55 + 0.45 * rand()
        const lit = side < 0 ? 1.12 : 0.86
        const r = Math.round(28 * shade * lit)
        const gg = Math.round(52 * shade * lit + 6)
        const b = Math.round(34 * shade * lit)
        g.strokeStyle = `rgb(${r},${gg},${b})`
        g.lineWidth = 2 + 3.5 * rand()
        g.beginPath()
        const sx = ox + side * rand() * 6
        g.moveTo(sx, y)
        g.quadraticCurveTo(sx + side * len * 0.5, y + droop * 0.15, sx + side * len, y + droop)
        g.stroke()
        // needle tufts
        g.lineWidth = 1.4
        for (let n = 0; n < 4; n++) {
          const px = sx + side * len * (0.3 + 0.7 * rand())
          const py = y + droop * rand()
          g.beginPath()
          g.moveTo(px, py)
          g.lineTo(px + (rand() - 0.5) * 8, py + 4 + rand() * 6)
          g.stroke()
        }
      }
    }
    // leader
    g.strokeStyle = '#22361f'
    g.lineWidth = 3
    g.beginPath()
    g.moveTo(ox, top - 8)
    g.lineTo(ox, top + 40)
    g.stroke()
  }
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  tex.minFilter = LinearMipmapLinearFilter
  tex.anisotropy = 4
  return tex
}
