import { CanvasTexture, SRGBColorSpace } from 'three'
import { CAPTION, CHROME, galleryLayout, type GalleryLayout } from './layout'
import { OceanLayer } from './ocean'
import { PROJECTS } from './projects'

/** The monitor's display aspect (16:9); see DISPLAY in the desk objects. */
export const SCREEN_ASPECT = 16 / 9

export const INK = '#1d1d1b'
export const INK_DIM = 'rgba(29,29,27,0.52)'
export const LABEL = 'rgba(28,28,26,0.6)'
export const BAR = '#f7f6f4'
export const DOTS = ['#ff5f57', '#febc2e', '#28c840']
export const PAPER = '#f4f3ef'

/** Width of a classic scrollbar (0 for overlay scrollbars); the gallery reserves it. */
let scrollbar = -1
export function scrollbarWidth(): number {
  if (scrollbar >= 0) return scrollbar
  const probe = document.createElement('div')
  probe.style.cssText = 'position:absolute;top:-999px;width:100px;height:100px;overflow:scroll'
  document.body.appendChild(probe)
  scrollbar = probe.offsetWidth - probe.clientWidth
  probe.remove()
  return scrollbar
}

/**
 * Where the viewport sits inside the monitor once the display fills it (cover fit), CSS px.
 * Offsets are whole pixels so the halftone lands on the same pixel grid as the page.
 */
export function virtualScreen(vw: number, vh: number) {
  const w = Math.max(vw, vh * SCREEN_ASPECT)
  const h = w / SCREEN_ASPECT
  return { w, h, ox: Math.round((w - vw) / 2), oy: Math.round((h - vh) / 2) }
}

/** Pixel density the 3D canvas renders at (registered by the scene). */
export const renderDensity = { dpr: 1 }

let persistTimer = 0
function persistScroll() {
  window.clearTimeout(persistTimer)
  persistTimer = 0
  try {
    sessionStorage.setItem('studio.galleryScroll', String(Math.round(galleryView.scroll)))
  } catch {
    /* private mode */
  }
}
window.addEventListener('pagehide', persistScroll)

/** Shared gallery state that both renderings read (scroll is persisted for the session). */
export const galleryView = {
  scroll: (() => {
    try {
      return Number(sessionStorage.getItem('studio.galleryScroll') ?? 0) || 0
    } catch {
      return 0
    }
  })(),
  setScroll(y: number) {
    this.scroll = y
    // scroll events are frequent: persist at most every 200 ms (and at once on navigation)
    if (persistTimer === 0) persistTimer = window.setTimeout(persistScroll, 200)
  },
  persistNow() {
    persistScroll()
  },
}

function roundRectPath(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath()
  g.roundRect(x, y, w, h, r)
}

/** Labels sit on a small paper backing so the ocean never runs through them. */
export const LABEL_PAD = { x: 6, y: 4 }

/**
 * Text with CSS-like letter spacing (canvas letterSpacing is not available everywhere).
 * With `backing`, a paper-coloured box sits behind it, as the page's label chips.
 */
function spacedText(g: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number, align: 'left' | 'right' | 'center' = 'left', backing = false) {
  const widths = [...text].map((ch) => g.measureText(ch).width)
  const total = widths.reduce((a, b) => a + b, 0) + spacing * text.length
  let cx = align === 'left' ? x : align === 'right' ? x - total : x - total / 2
  if (backing) {
    const fill = g.fillStyle
    g.fillStyle = PAPER
    g.fillRect(cx - LABEL_PAD.x, y - 12 - LABEL_PAD.y, total + LABEL_PAD.x * 2, 24 + LABEL_PAD.y * 2)
    g.fillStyle = fill
  }
  const prev = g.textAlign
  g.textAlign = 'left'
  ;[...text].forEach((ch, i) => {
    g.fillText(ch, cx, y)
    cx += widths[i] + spacing
  })
  g.textAlign = prev
}

/**
 * Draw the gallery's foreground (windows, caption, back button) in viewport coordinates.
 * The caller sets the transform; `px` is device pixels per CSS pixel (canvas shadows
 * are not scaled by the transform).
 */
export function drawGalleryChrome(
  g: CanvasRenderingContext2D,
  layout: GalleryLayout,
  scroll: number,
  covers: Map<string, CanvasImageSource>,
  view: { y0: number; y1: number },
  px: number,
) {
  const { border, barH, radius, dot, dotGap } = CHROME
  g.textBaseline = 'middle'

  // caption row
  g.fillStyle = LABEL
  const titleSize = layout.single ? 16 : 20
  const countSize = layout.single ? 12 : 16
  const capY = layout.captionY + 12 - scroll
  g.font = `500 ${titleSize}px "DM Mono", ui-monospace, monospace`
  spacedText(g, CAPTION.left.toUpperCase(), layout.left, capY, titleSize * 0.14, 'left', true)
  g.font = `500 ${countSize}px "DM Mono", ui-monospace, monospace`
  const countX = layout.stackedCaption ? layout.left : layout.left + layout.contentW
  const countY = capY + (layout.stackedCaption ? 24 : 0)
  spacedText(g, CAPTION.right.toUpperCase(), countX, countY, countSize * 0.14, layout.stackedCaption ? 'left' : 'right', true)

  for (const b of layout.items) {
    const x = b.x
    const y = b.y - scroll
    if (y > view.y1 + 60 || y + b.h < view.y0 - 60) continue
    // two-layer soft shadow, as the page's box-shadow
    g.save()
    roundRectPath(g, x, y, b.w, b.h, radius)
    g.fillStyle = '#ffffff'
    g.shadowColor = 'rgba(20,20,18,0.13)'
    g.shadowBlur = 30 * px
    g.shadowOffsetY = 12 * px
    g.fill()
    g.shadowColor = 'rgba(20,20,18,0.07)'
    g.shadowBlur = 3 * px
    g.shadowOffsetY = 1 * px
    g.fill()
    g.restore()
    // contents, clipped to the rounded window
    g.save()
    roundRectPath(g, x, y, b.w, b.h, radius)
    g.clip()
    g.fillStyle = BAR
    g.fillRect(x, y, b.w, border + barH)
    g.fillStyle = 'rgba(28,28,26,0.08)'
    g.fillRect(x, y + border + barH - 1, b.w, 1)
    const img = covers.get(b.project.id)
    const mx = x + border
    const my = y + border + barH
    const mw = b.w - border * 2
    if (img) {
      // object-fit: cover with the project's object-position, exactly as the page does
      const iw = b.project.coverW
      const ih = b.project.coverH
      const box = mw / b.mediaH
      const [fx, fy] = b.project.focus
      let sx = 0
      let sy = 0
      let sw = iw
      let sh = ih
      if (iw / ih > box) {
        sw = ih * box
        sx = (iw - sw) * fx
      } else {
        sh = iw / box
        sy = (ih - sh) * fy
      }
      const scaleX = ((img as HTMLImageElement).naturalWidth || iw) / iw
      const scaleY = ((img as HTMLImageElement).naturalHeight || ih) / ih
      g.drawImage(img, sx * scaleX, sy * scaleY, sw * scaleX, sh * scaleY, mx, my, mw, b.mediaH)
    }
    else {
      g.fillStyle = '#ebe9e4'
      g.fillRect(mx, my, mw, b.mediaH)
    }
    g.restore()
    // border
    g.strokeStyle = 'rgba(28,28,26,0.13)'
    g.lineWidth = 1
    roundRectPath(g, x + 0.5, y + 0.5, b.w - 1, b.h - 1, radius - 0.5)
    g.stroke()
    // window controls
    const cy = y + border + barH / 2
    DOTS.forEach((c, i) => {
      g.beginPath()
      g.arc(x + border + 18 + dot / 2 + i * (dot + dotGap), cy, dot / 2, 0, Math.PI * 2)
      g.fillStyle = c
      g.fill()
      g.strokeStyle = 'rgba(0,0,0,0.1)'
      g.lineWidth = 0.5
      g.stroke()
    })
    // title: project name, then its theme
    const tx = x + border + 18 + dot * 3 + dotGap * 2 + 16
    const maxX = x + b.w - border - 18
    g.textAlign = 'left'
    g.font = '600 20px "DM Sans", system-ui, sans-serif'
    g.fillStyle = INK
    g.fillText(b.project.name, tx, layout.compact ? cy - 10 : cy)
    const nameW = g.measureText(b.project.name).width
    g.font = '400 16px "DM Sans", system-ui, sans-serif'
    g.fillStyle = INK_DIM
    let theme = b.project.theme
    const themeX = layout.compact ? tx : tx + nameW + 8
    const room = maxX - themeX
    if (g.measureText(theme).width > room) {
      while (theme.length > 1 && g.measureText(theme + '…').width > room) theme = theme.slice(0, -1)
      theme = theme.trimEnd() + '…'
    }
    if (room > 20) g.fillText(theme, themeX, layout.compact ? cy + 12 : cy + 1)
  }

  // closing line
  g.fillStyle = LABEL
  g.font = '400 14px "DM Mono", ui-monospace, monospace'
  spacedText(g, CAPTION.end, layout.width / 2, layout.endY + 12 - scroll, 0.84, 'center', true)
}

/** Fixed back button (drawn without scroll). */
export function drawBackButton(g: CanvasRenderingContext2D, px: number) {
  const { x, y, w, h } = CHROME.back
  g.save()
  roundRectPath(g, x, y, w, h, h / 2)
  g.fillStyle = 'rgba(255,255,255,0.92)'
  g.shadowColor = 'rgba(20,20,18,0.08)'
  g.shadowBlur = 16 * px
  g.shadowOffsetY = 6 * px
  g.fill()
  g.restore()
  g.strokeStyle = 'rgba(28,28,26,0.12)'
  g.lineWidth = 1
  roundRectPath(g, x + 0.5, y + 0.5, w - 1, h - 1, h / 2 - 0.5)
  g.stroke()
  g.fillStyle = INK
  g.textBaseline = 'middle'
  g.font = '500 16px "DM Mono", ui-monospace, monospace'
  spacedText(g, '← BACK', x + w / 2, y + h / 2, 1.92, 'center')
}

function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

/**
 * The monitor's picture: the gallery as this viewport will show it, inside a 16:9 frame.
 * `lo` animates gently on the homepage; `hi` is drawn once per hand-off, and is what the
 * screen shows while the camera flies in or out.
 */
class GalleryScreen {
  readonly lo = makeCanvas(1024, 576)
  readonly hi = makeCanvas(2048, 1152)
  /** incremental ocean layers, one per picture size, re-configured when the viewport changes */
  private oceans = new Map<'lo' | 'hi', { key: string; layer: OceanLayer }>()
  readonly texLo = new CanvasTexture(this.lo)
  readonly texHi = new CanvasTexture(this.hi)
  readonly covers = new Map<string, CanvasImageSource>()
  private chromeCache = new Map<'lo' | 'hi', { key: string; canvas: HTMLCanvasElement }>()
  private coversPromise: Promise<void> | null = null
  /** bumps when covers arrive, so cached foregrounds redraw */
  version = 0

  constructor() {
    for (const t of [this.texLo, this.texHi]) {
      t.colorSpace = SRGBColorSpace
      t.anisotropy = 8
    }
  }

  /** Decode every cover once; the page's <img> elements then hit the same cache. */
  loadCovers(): Promise<void> {
    if (this.coversPromise) return this.coversPromise
    this.coversPromise = Promise.all(
      PROJECTS.map(async (p) => {
        const img = new Image()
        img.decoding = 'async'
        img.src = p.cover
        try {
          await img.decode()
          this.covers.set(p.id, img)
          this.version++
        } catch {
          /* a missing cover leaves its placeholder */
        }
      }),
    ).then(() => undefined)
    return this.coversPromise
  }

  /** Repaint glyph sprites once the mono font is available. */
  repaintGlyphs() {
    this.oceans.forEach((o) => o.layer.repaintGlyphs())
  }

  /**
   * The hand-off picture matches the 3D canvas's pixel density (up to 2048 px wide), so on
   * the last frame of the fly-in each texel lands on one screen pixel and the halftone
   * stays crisp. Resizing drops the old GPU texture and the cached layers.
   */
  private sizeHi(vsw: number) {
    const w = Math.min(2048, Math.max(512, Math.round(vsw * renderDensity.dpr)))
    const h = Math.round(w / SCREEN_ASPECT)
    if (this.hi.width === w && this.hi.height === h) return
    this.hi.width = w
    this.hi.height = h
    this.texHi.dispose()
    this.oceans.delete('hi')
    this.chromeCache.delete('hi')
  }

  /**
   * Draw the monitor picture for the current viewport at ocean time `t` and gallery
   * scroll `scroll`. Returns the texture that now holds it.
   */
  draw(which: 'lo' | 'hi', t: number, scroll: number): CanvasTexture {
    const vw = window.innerWidth
    const vh = window.innerHeight
    const vs = virtualScreen(vw, vh)
    if (which === 'hi') this.sizeHi(vs.w)
    const canvas = which === 'lo' ? this.lo : this.hi
    const g = canvas.getContext('2d')!
    const s = canvas.width / vs.w
    // ocean: its own canvas, brought up to date incrementally
    const okey = `${vw}x${vh}:${canvas.width}`
    let ocean = this.oceans.get(which)
    if (!ocean || ocean.key !== okey) {
      ocean = { key: okey, layer: new OceanLayer(makeCanvas(canvas.width, canvas.height), s) }
      ocean.layer.configure({ x0: -vs.ox, y0: -vs.oy, x1: vw + vs.ox, y1: vh + vs.oy }, { ox: vs.ox, oy: vs.oy })
      this.oceans.set(which, ocean)
    }
    ocean.layer.draw(t)
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.drawImage(ocean.layer.canvas, 0, 0)
    // foreground is cached: it only changes with viewport, scroll and covers
    const key = `${vw}x${vh}:${canvas.width}:${Math.round(scroll)}:${this.version}`
    let cache = this.chromeCache.get(which)
    if (!cache || cache.key !== key) {
      const fg = cache?.canvas ?? makeCanvas(canvas.width, canvas.height)
      const fgc = fg.getContext('2d')!
      fgc.setTransform(1, 0, 0, 1, 0, 0)
      fgc.clearRect(0, 0, fg.width, fg.height)
      fgc.setTransform(s, 0, 0, s, vs.ox * s, vs.oy * s)
      const layout = galleryLayout(vw - scrollbarWidth())
      drawGalleryChrome(fgc, layout, scroll, this.covers, { y0: -vs.oy, y1: vh + vs.oy }, s)
      drawBackButton(fgc, s)
      cache = { key, canvas: fg }
      this.chromeCache.set(which, cache)
    }
    g.drawImage(cache.canvas, 0, 0)
    const tex = which === 'lo' ? this.texLo : this.texHi
    tex.needsUpdate = true
    return tex
  }
}

export const galleryScreen = new GalleryScreen()
