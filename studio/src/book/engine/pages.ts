import { BOOK_CONTENT, CHAPTERS, SPREADS, type ImageRef, type PageSpec, type Spread, type TemplateName } from '../content'
import { rng } from '../cover'
import { BOOK, EDITION } from '../spec'
import { drawPlaceholder } from './placeholders'

/**
 * Page templates: each draws one printed page into a canvas, from a PageSpec in
 * content.ts. Coordinates are in page units — the page is 1000 units wide — scaled to the
 * texture, so every template works at any resolution.
 */

const SERIF = '"Instrument Serif", Georgia, serif'
const SANS = '"DM Sans", system-ui, sans-serif'
const MONO = '"DM Mono", ui-monospace, monospace'
const HAND = '"Caveat", "Instrument Serif", cursive'

export const PAGE_UNITS_W = 1000
export const PAGE_UNITS_H = Math.round((1000 * BOOK.pageH) / BOOK.pageW)

export interface PageContext {
  g: CanvasRenderingContext2D
  /** canvas pixels per page unit */
  s: number
  /** 1-based page number; odd pages are on the left */
  page: number
  side: 'left' | 'right'
  spec: PageSpec
  spread: Spread
  spreadIndex: number
  /** Type scale: 1 on desktop; larger where a page is shown small (phones), so text stays readable. */
  ts: number
}

const M = { inner: 92, outer: 96, top: 108, bottom: 124 }
const H = PAGE_UNITS_H
const W = PAGE_UNITS_W

/** Content box (page units) respecting the inner margin by the spine. */
function box(c: PageContext) {
  const left = c.side === 'right' ? M.inner : M.outer
  const right = W - (c.side === 'right' ? M.outer : M.inner)
  return { x: left, y: M.top, w: right - left, h: H - M.top - M.bottom, r: right, b: H - M.bottom }
}

// ------------------------------------------------------------------ text

/** Text grows with the type scale; display sizes grow less, so headings keep their place. */
function px(c: PageContext, size: number) {
  return size >= 40 ? size * (1 + (c.ts - 1) * 0.45) : size * c.ts
}

function font(c: PageContext, family: string, size: number, weight = 400, style = '') {
  c.g.font = `${style} ${weight} ${px(c, size) * c.s}px ${family}`.trim()
}

/** Measure width for running text: a comfortable line at desktop size, the full box when enlarged. */
const measure = (c: PageContext, preferred: number, full: number) => (c.ts > 1.05 ? full : Math.min(preferred, full))

function wrap(c: PageContext, text: string, maxW: number): string[] {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    const test = line ? `${line} ${w}` : w
    if (c.g.measureText(test).width / c.s > maxW && line) {
      lines.push(line)
      line = w
    } else line = test
  }
  if (line) lines.push(line)
  return lines
}

/** Paragraphs; returns the y after the last line. */
function paragraphs(c: PageContext, paras: string[], x: number, y: number, maxW: number, size: number, lh: number, family = SERIF, color: string = EDITION.ink, gap = 0.6) {
  font(c, family, size)
  c.g.fillStyle = color
  c.g.textAlign = 'left'
  let yy = y
  paras.forEach((p, i) => {
    for (const line of wrap(c, p, maxW)) {
      c.g.fillText(line, x * c.s, yy * c.s)
      yy += px(c, size) * lh
    }
    if (i < paras.length - 1) yy += px(c, size) * lh * gap
  })
  return yy
}

function text(c: PageContext, t: string, x: number, y: number, size: number, family: string, color: string = EDITION.ink, align: CanvasTextAlign = 'left', weight = 400, spacing = 0, style = '') {
  font(c, family, size, weight, style)
  c.g.fillStyle = color
  c.g.textAlign = align
  const ctx = c.g as CanvasRenderingContext2D & { letterSpacing?: string }
  if (spacing && 'letterSpacing' in ctx) ctx.letterSpacing = `${spacing * c.s}px`
  c.g.fillText(t, x * c.s, y * c.s)
  if (spacing && 'letterSpacing' in ctx) ctx.letterSpacing = '0px'
}

function kicker(c: PageContext, t: string, x: number, y: number, align: CanvasTextAlign = 'left', color: string = EDITION.inkSoft) {
  text(c, t.toUpperCase(), x, y, 16, MONO, color, align, 500, 2.4)
}

function chapterMark(c: PageContext, x: number, y: number, color: string = EDITION.inkSoft, align: CanvasTextAlign = 'left') {
  text(c, c.spread.number, x, y, 16, MONO, color, align, 500, 1.5)
}

function folio(c: PageContext, color: string = EDITION.inkSoft) {
  if (c.spec.noFolio) return
  const x = c.side === 'right' ? W - M.outer : M.outer
  text(c, String(c.page).padStart(2, '0'), x, H - 58, 15, MONO, color, c.side === 'right' ? 'right' : 'left', 500, 1.2)
}

/** A caption; returns the baseline below its last line. */
function caption(c: PageContext, t: string, x: number, y: number, maxW = 420, color: string = EDITION.inkSoft) {
  return paragraphs(c, [t], x, y, maxW, 19, 1.45, SANS, color)
}

/** A hand-drawn line or loop in pencil. */
function pencil(c: PageContext, pts: Array<[number, number]>, color = 'rgba(70,64,58,0.7)', width = 2.2) {
  const g = c.g
  g.save()
  g.strokeStyle = color
  g.lineWidth = width * c.s
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.beginPath()
  pts.forEach(([x, y], i) => (i ? g.lineTo(x * c.s, y * c.s) : g.moveTo(x * c.s, y * c.s)))
  g.stroke()
  g.restore()
}

function hand(c: PageContext, t: string, x: number, y: number, size = 34, color = 'rgba(62,57,52,0.86)', rot = 0, align: CanvasTextAlign = 'left') {
  const g = c.g
  g.save()
  g.translate(x * c.s, y * c.s)
  g.rotate(rot)
  font(c, HAND, size)
  g.fillStyle = color
  g.textAlign = align
  g.fillText(t, 0, 0)
  g.restore()
}

// ------------------------------------------------------------------ images

/**
 * Real images are fetched and decoded only while their page is being printed, then
 * released: the printed page lives on the GPU, and the browser's HTTP cache keeps the
 * compressed file, so nothing large stays in memory between pages.
 */
async function loadImage(src: string): Promise<ImageBitmap | null> {
  try {
    const r = await fetch(src, { credentials: 'same-origin' })
    if (!r.ok) return null
    return await createImageBitmap(await r.blob())
  } catch {
    return null
  }
}

let seedCounter = 0

/** The largest w × h with the given aspect (w / h) that fits in maxW × maxH. */
function fit(aspect: number, maxW: number, maxH: number) {
  let w = maxW
  let h = w / aspect
  if (h > maxH) {
    h = maxH
    w = h * aspect
  }
  return { w, h }
}

/** Real pictures keep their proportions; placeholders take the shape the layout suggests. */
const aspectOf = (ref: ImageRef | undefined, fallback: number) => ref?.aspect ?? fallback
const isReal = (spec: PageSpec) => (spec.images ?? []).some((im) => !!im.src)

/** Draw an image (cover-fit) or its placeholder in a rectangle of page units. */
async function image(c: PageContext, ref: ImageRef | undefined, x: number, y: number, w: number, h: number, opts: { label?: boolean; labelTop?: boolean; frame?: 'print' | 'none'; rot?: number; seed?: number } = {}) {
  const g = c.g
  const s = c.s
  g.save()
  if (opts.rot) {
    g.translate((x + w / 2) * s, (y + h / 2) * s)
    g.rotate(opts.rot)
    g.translate(-(x + w / 2) * s, -(y + h / 2) * s)
  }
  if (opts.frame === 'print') {
    // a small print: white border and a soft contact shadow on the page
    const b = Math.min(w, h) * 0.06
    g.save()
    g.shadowColor = 'rgba(40,30,20,0.22)'
    g.shadowBlur = 14 * s
    g.shadowOffsetY = 4 * s
    g.fillStyle = '#fbf8f2'
    g.fillRect((x - b) * s, (y - b) * s, (w + 2 * b) * s, (h + 2 * b) * s)
    g.restore()
  }
  const bmp = ref?.src ? await loadImage(ref.src) : null
  if (bmp) {
    const [fx, fy] = ref?.focus ?? [0.5, 0.5]
    const scale = Math.max((w * s) / bmp.width, (h * s) / bmp.height)
    const sw = (w * s) / scale
    const sh = (h * s) / scale
    const sx = Math.min(bmp.width - sw, Math.max(0, fx * bmp.width - sw / 2))
    const sy = Math.min(bmp.height - sh, Math.max(0, fy * bmp.height - sh / 2))
    g.drawImage(bmp, sx, sy, sw, sh, x * s, y * s, w * s, h * s)
    bmp.close()
  } else {
    drawPlaceholder(g, ref?.placeholder ?? 'process', x * s, y * s, w * s, h * s, ref?.label ?? 'Image', opts.seed ?? ++seedCounter, s * c.ts, opts.label !== false, opts.labelTop)
  }
  g.restore()
}

// ------------------------------------------------------------------ templates

type Template = (c: PageContext) => Promise<void> | void

const TEMPLATES: Record<TemplateName, Template> = {
  async introduction(c) {
    const b = box(c)
    kicker(c, c.spec.kicker ?? 'Introduction', b.x, b.y + 22)
    const portrait = c.spec.images?.[0]
    if (portrait) {
      // a small print in the top corner, like a photograph tucked into the front of a book
      const { w, h } = fit(aspectOf(portrait, 1), 196, 196)
      await image(c, portrait, b.r - w - 14, b.y - 4, w, h, { frame: 'print', rot: 0.035, label: false, seed: 5 })
    }
    text(c, c.spec.title ?? BOOK_CONTENT.title, b.x, b.y + 290, 70, SERIF)
    const y = paragraphs(c, c.spec.text ?? [], b.x, b.y + 380, measure(c, 560, b.w), 30, 1.36)
    pencil(c, [[b.x, y + 42], [b.x + 56, y + 40]], 'rgba(70,64,58,0.55)', 2)
    hand(c, 'turn the page →', b.r, b.b - 18, 30, 'rgba(62,57,52,0.72)', -0.03, 'right')
    folio(c)
  },

  contents(c) {
    const b = box(c)
    text(c, c.spec.title ?? 'Contents', b.x, b.y + 130, 58, SERIF)
    let y = b.y + 260
    CHAPTERS.forEach((sp, i) => {
      if (i === 0) return
      text(c, sp.number, b.x, y, 16, MONO, EDITION.inkSoft, 'left', 500, 1.5)
      text(c, sp.title, b.x + 70, y + 4, 31, SERIF)
      font(c, SERIF, 31)
      const tw = c.g.measureText(sp.title).width / c.s
      const page = String(sp.spread * 2 + 1).padStart(2, '0')
      // dotted leader to the page number
      c.g.fillStyle = 'rgba(44,41,37,0.28)'
      for (let x = b.x + 70 + tw + 18; x < b.r - 52; x += 9) c.g.fillRect(x * c.s, (y - 2) * c.s, 1.6 * c.s, 1.6 * c.s)
      text(c, page, b.r, y, 16, MONO, EDITION.inkSoft, 'right', 500, 1)
      text(c, sp.summary, b.x + 70, y + 18 + 20 * c.ts, 19, SANS, EDITION.inkSoft)
      y += 60 + 44 * c.ts
    })
    folio(c)
  },

  async fullBleed(c) {
    await image(c, c.spec.images?.[0], 0, 0, W, H, { seed: c.page * 7 })
    chapterMark(c, c.side === 'left' ? M.outer : W - M.outer, M.top - 40, 'rgba(255,255,255,0.85)', c.side === 'left' ? 'left' : 'right')
  },

  async contactSheet(c) {
    const b = box(c)
    const imgs = c.spec.images ?? []
    const real = isReal(c.spec)
    kicker(c, c.spec.kicker ?? '', b.x, b.y + 22)
    text(c, c.spec.title ?? c.spread.title, b.x, b.y + 110, 56, SERIF)
    let top = b.y + 176
    if (c.spec.text?.length) top = paragraphs(c, c.spec.text, b.x, b.y + 168, measure(c, 600, b.w), 26, 1.4) + 40
    const n = Math.max(1, imgs.length)
    const cols = Math.min(n, c.spec.columns ?? 3)
    const rows = Math.ceil(n / cols)
    const gap = 26
    const rowGap = 50
    const cw = (b.w - gap * (cols - 1)) / cols
    // frames at the pictures' own proportions, sized so every row and its numbers
    // clear the caption at the foot of the page
    const aspect = aspectOf(imgs[0], 3 / 2)
    const ch = Math.min(cw / aspect, (b.b - 80 - top) / rows - rowGap)
    const fw = Math.min(cw, ch * aspect)
    for (let i = 0; i < n; i++) {
      const col = i % cols
      const row = Math.floor(i / cols)
      const x = b.x + col * (cw + gap) + (cw - fw) / 2
      const y = top + row * (ch + rowGap)
      await image(c, imgs[i], x, y, fw, ch, { label: false, seed: c.page * 31 + i })
      text(c, String(i + 1).padStart(2, '0'), x, y + ch + 26, 14, MONO, EDITION.inkSoft, 'left', 500, 1)
      if (i === c.spec.highlight) {
        // grease-pencil loop around one frame
        const pts: Array<[number, number]> = []
        for (let k = 0; k <= 40; k++) {
          const a = (k / 40) * Math.PI * 2.08 - 0.4
          pts.push([x + fw / 2 + Math.cos(a) * (fw / 2 + 16) * (1 + 0.03 * Math.sin(a * 3)), y + ch / 2 + Math.sin(a) * (ch / 2 + 18)])
        }
        pencil(c, pts, 'rgba(176,74,52,0.72)', 3)
        hand(c, c.spec.notes?.[0] ?? 'this one?', x + fw * 0.26, y + ch + 46, 30, 'rgba(176,74,52,0.85)', -0.05)
      }
    }
    caption(c, (real ? '' : 'Placeholder frames. ') + (c.spec.caption ?? ''), b.x, b.b - 6, b.w)
    folio(c)
  },

  async chapterHero(c) {
    const b = box(c)
    text(c, c.spread.number, b.x, b.y + 74, 86, SERIF, 'rgba(44,41,37,0.18)')
    kicker(c, c.spec.kicker ?? '', b.x, b.y + 140)
    text(c, c.spec.title ?? c.spread.title, b.x, b.y + 222, 62, SERIF)
    const top = b.y + 300
    const ref = c.spec.images?.[0]
    const avail = b.b - top - 70
    if (ref?.aspect) {
      const { w, h } = fit(ref.aspect, b.w, avail)
      await image(c, ref, b.x, top, w, h, { seed: c.page * 11 })
      let y = top + h + 40
      if (c.spec.caption) y = caption(c, c.spec.caption, b.x, y, w)
      y += 30
      if (c.spec.text?.length) y = paragraphs(c, c.spec.text, b.x, y + 30, measure(c, 560, b.w), 26, 1.4)
      if (c.spec.notes?.[0]) hand(c, c.spec.notes[0], b.x + w - 10, Math.min(b.b - 40, y + 60), 34, undefined, -0.03, 'right')
    } else {
      await image(c, ref, b.x, top, b.w, avail, { seed: c.page * 11 })
      if (c.spec.caption) caption(c, c.spec.caption, b.x, b.b - 18, b.w)
    }
    folio(c)
  },

  async compare(c) {
    const b = box(c)
    const imgs = c.spec.images ?? []
    const gap = 30
    const w = (b.w - gap) / 2
    const h = w * 1.22
    for (let i = 0; i < 2; i++) {
      const x = b.x + i * (w + gap)
      await image(c, imgs[i], x, b.y + 10, w, h, { seed: 50 + i })
      kicker(c, imgs[i]?.label ?? (i ? 'Wireframe' : 'Render'), x, b.y + h + 48)
    }
    hand(c, 'same scene', b.x + w + gap / 2, b.y + h + 104, 30, 'rgba(62,57,52,0.8)', -0.02, 'center')
    pencil(c, [[b.x + w * 0.6, b.y + h + 96], [b.x + w - 6, b.y + h + 84]], 'rgba(70,64,58,0.5)', 2)
    pencil(c, [[b.x + w + gap * 1.5 + w * 0.4, b.y + h + 96], [b.x + w + gap + 8, b.y + h + 84]], 'rgba(70,64,58,0.5)', 2)
    const top = b.y + h + 150
    const sw = (b.w - gap * 2) / 3
    const sh = Math.min(sw * 0.75, b.b - top - 80)
    for (let i = 0; i < 3; i++) {
      await image(c, imgs[2 + i], b.x + i * (sw + gap), top, sw, sh, { label: false, seed: 60 + i })
      text(c, imgs[2 + i]?.label ?? `Process ${i + 1}`, b.x + i * (sw + gap), top + sh + 28, 14, MONO, EDITION.inkSoft, 'left', 500, 1)
    }
    if (c.spec.caption) caption(c, c.spec.caption, b.x, b.b - 4, b.w)
    folio(c)
  },

  async editorial(c) {
    const b = box(c)
    if ((c.spec.variant ?? 0) === 0) {
      const h = b.h * 0.47
      await image(c, c.spec.images?.[0], b.x, b.y, b.w, h, { seed: c.page * 13 })
      if (c.spec.caption) caption(c, c.spec.caption, b.x, b.y + h + 32, b.w)
      kicker(c, c.spec.kicker ?? '', b.x, b.y + h + 120)
      text(c, c.spec.title ?? c.spread.title, b.x, b.y + h + 196, 58, SERIF)
      paragraphs(c, c.spec.text ?? [], b.x, b.y + h + 262, measure(c, 560, b.w), 27, 1.4)
    } else {
      kicker(c, c.spec.kicker ?? '', b.x, b.y + 22)
      text(c, c.spec.title ?? c.spread.title, b.x, b.y + 112, 58, SERIF)
      const y = paragraphs(c, c.spec.text ?? [], b.x, b.y + 180, measure(c, 520, b.w), 27, 1.4)
      const w = b.w * 0.72
      const h = Math.min(w * 1.25, b.b - y - 110)
      const x = c.side === 'left' ? b.x : b.r - w
      await image(c, c.spec.images?.[0], x, b.b - h - 60, w, h, { seed: c.page * 17 })
      if (c.spec.caption) caption(c, c.spec.caption, x, b.b - 18, w)
    }
    folio(c)
  },

  async collage(c) {
    const b = box(c)
    const imgs = c.spec.images ?? []
    if ((c.spec.variant ?? 0) === 0) {
      await image(c, imgs[0], b.x, b.y + 20, b.w * 0.58, b.h * 0.5, { seed: 70, rot: -0.012, labelTop: true })
      await image(c, imgs[1], b.x + b.w * 0.64, b.y + 60, b.w * 0.36, b.w * 0.36, { seed: 71, rot: 0.02, frame: 'print', label: false })
      await image(c, imgs[2], b.x + b.w * 0.3, b.y + b.h * 0.56, b.w * 0.7, b.h * 0.3, { seed: 72, rot: 0.008 })
      await image(c, imgs[3], b.x + b.w * 0.02, b.y + b.h * 0.6, b.w * 0.22, b.w * 0.28, { seed: 73, rot: -0.03, frame: 'print', label: false })
      hand(c, 'more to come', b.x + b.w * 0.64, b.y + b.w * 0.36 + 120, 30, 'rgba(62,57,52,0.78)', 0.03)
    } else {
      await image(c, imgs[0], b.x + b.w * 0.18, b.y + 10, b.w * 0.82, b.h * 0.46, { seed: 80, labelTop: true })
      await image(c, imgs[1], b.x, b.y + b.h * 0.42, b.w * 0.44, b.w * 0.5, { seed: 81, rot: -0.02, frame: 'print', label: false })
      await image(c, imgs[2], b.x + b.w * 0.52, b.y + b.h * 0.56, b.w * 0.48, b.h * 0.3, { seed: 82 })
      hand(c, imgs[1]?.label?.toLowerCase() ?? '', b.x + 4, b.y + b.h * 0.42 + b.w * 0.5 + 70, 28, 'rgba(62,57,52,0.78)', -0.02)
    }
    if (c.spec.caption) caption(c, c.spec.caption, b.x, b.b - 4, b.w)
    folio(c)
  },

  async annotated(c) {
    const b = box(c)
    const titled = c.spec.title !== ''
    if (titled) {
      kicker(c, c.spec.kicker ?? '', b.x, b.y + 22)
      text(c, c.spec.title ?? c.spread.title, b.x, b.y + 112, 56, SERIF)
    }
    const imgs = c.spec.images ?? []
    const notes = c.spec.notes ?? []
    const dy = titled ? 0 : -150
    // slots: [x, y, max w, max h, rotation]; each print keeps its own proportions inside
    const spots: Array<[number, number, number, number, number]> =
      imgs.length === 2
        ? [
            [b.x + 6, b.y + 200 + dy, 450, 540, -0.03],
            [b.x + b.w - 430, b.y + 600 + dy, 430, 470, 0.025],
          ]
        : [
            [b.x + 20, b.y + 200, 300, 380, -0.035],
            [b.x + b.w - 330, b.y + 330, 310, 230, 0.03],
            [b.x + 70, b.y + 680, 280, 280, 0.02],
          ]
    const rects: Array<{ x: number; y: number; w: number; h: number }> = []
    for (let i = 0; i < spots.length; i++) {
      const [sx, sy, sw, sh, rot] = spots[i]
      const { w, h } = fit(aspectOf(imgs[i], sw / sh), sw, sh)
      const x = i % 2 === 0 ? sx : sx + sw - w
      rects.push({ x, y: sy, w, h })
      await image(c, imgs[i], x, sy, w, h, { seed: 90 + i, rot, frame: 'print', label: false })
    }
    // handwritten notes with short pencil arrows towards their prints
    if (imgs.length === 2) {
      const [r0, r1] = rects
      if (notes[0]) {
        hand(c, notes[0], r0.x + r0.w + 40, r0.y + r0.h * 0.3, 34, undefined, -0.04)
        pencil(c, [[r0.x + r0.w + 36, r0.y + r0.h * 0.3 + 10], [r0.x + r0.w + 18, r0.y + r0.h * 0.3 + 34], [r0.x + r0.w + 4, r0.y + r0.h * 0.3 + 46]])
      }
      if (notes[1]) {
        hand(c, notes[1], r1.x - 34, r1.y + r1.h * 0.62, 34, undefined, 0.02, 'right')
        pencil(c, [[r1.x - 30, r1.y + r1.h * 0.62 - 26], [r1.x - 14, r1.y + r1.h * 0.62 - 44], [r1.x - 2, r1.y + r1.h * 0.62 - 50]])
      }
    } else {
      hand(c, notes[0] ?? '', b.x + 350, b.y + 260, 34, undefined, -0.04)
      pencil(c, [[b.x + 346, b.y + 268], [b.x + 330, b.y + 300], [b.x + 318, b.y + 318]])
      hand(c, notes[1] ?? '', b.x + b.w - 330, b.y + 640, 34, undefined, 0.02)
      pencil(c, [[b.x + b.w - 250, b.y + 600], [b.x + b.w - 230, b.y + 578]])
      hand(c, notes[2] ?? '', b.x + 400, b.y + 860, 34, undefined, -0.02)
      pencil(c, [[b.x + 394, b.y + 850], [b.x + 360, b.y + 840]])
    }
    const note = isReal(c.spec) ? c.spec.caption : 'Placeholder photographs; notes to be handwritten later.'
    if (note) caption(c, note, b.x, b.b - 4, b.w)
    folio(c)
  },

  async heroImage(c) {
    const b = box(c)
    const ref = c.spec.images?.[0]
    if (!ref?.aspect) {
      const w = b.w * 0.84
      const h = Math.min(w * 1.25, b.h - 110)
      const x = c.side === 'right' ? b.r - w : b.x
      await image(c, ref, x, b.y + 40, w, h, { seed: c.page * 19 })
      if (c.spec.caption) caption(c, c.spec.caption, x, b.y + h + 82, w)
      folio(c)
      return
    }
    // the picture at its own proportions, as large as `size` allows, a little above the
    // optical centre; caption (and any handwritten note) beneath it
    const below = (70 + (c.spec.notes?.length ? 80 : 0)) * c.ts
    const k = c.spec.size ?? 0.92
    const { w, h } = fit(ref.aspect, b.w * k, (b.h - below) * Math.min(1, k + 0.06))
    const align = c.spec.align ?? 'center'
    const x = align === 'left' ? b.x : align === 'right' ? b.r - w : b.x + (b.w - w) / 2
    const y = b.y + Math.max(0, (b.h - below - h) * 0.42)
    await image(c, ref, x, y, w, h, { seed: c.page * 19 })
    let end = y + h
    if (c.spec.caption) end = caption(c, c.spec.caption, x, y + h + 40, w)
    if (c.spec.notes?.[0]) hand(c, c.spec.notes[0], x + w, end + 46 * c.ts, 34, undefined, -0.03, 'right')
    folio(c)
  },

  async spreadImage(c) {
    // one picture across both pages: each page draws its half of a double-width image
    const ref = c.spec.images?.[0]
    const g = c.g
    g.save()
    g.beginPath()
    g.rect(0, 0, W * c.s, H * c.s)
    g.clip()
    const x = c.side === 'left' ? 0 : -W
    await image(c, ref, x, 0, W * 2, H, { seed: c.spreadIndex * 101, label: c.side === 'left' })
    g.restore()
    const light = c.spec.tone === 'light'
    const ink = light ? 'rgba(255,253,248,0.96)' : EDITION.ink
    const soft = light ? 'rgba(255,253,248,0.82)' : 'rgba(44,41,37,0.75)'
    const b = box(c)
    if (light) {
      g.save()
      g.shadowColor = 'rgba(0,0,0,0.35)'
      g.shadowBlur = 18 * c.s
    }
    if (c.spec.title) {
      kicker(c, c.spec.kicker ?? '', b.x, b.b - 98, 'left', soft)
      text(c, c.spec.title, b.x, b.b - 24, 62, SERIF, ink)
    }
    if (c.spec.caption) caption(c, c.spec.caption, c.side === 'right' ? b.r - 420 : b.x, b.b - 6, 420, soft)
    if (light) g.restore()
  },

  quiet(c) {
    const lines = c.spec.text ?? []
    const y0 = H * 0.5 - lines.length * 26
    chapterMark(c, W / 2, y0 - (c.spec.kicker ? 128 : 80), EDITION.inkSoft, 'center')
    if (c.spec.kicker) kicker(c, c.spec.kicker, W / 2, y0 - 80, 'center')
    text(c, c.spec.title ?? 'To be continued', W / 2, y0, 44, SERIF, EDITION.ink, 'center', 400, 0, 'italic')
    lines.forEach((l, i) => text(c, l, W / 2, y0 + 78 + i * 46, 26, SERIF, EDITION.inkSoft, 'center'))
    folio(c)
  },

  closing(c) {
    const lines = c.spec.text ?? []
    lines.forEach((l, i) => text(c, l, W / 2, H * 0.47 + i * 46, 34, SERIF, EDITION.ink, 'center'))
    text(c, `${BOOK_CONTENT.title.toUpperCase()}  ·  ${BOOK_CONTENT.author.toUpperCase()}`, W / 2, H - 70, 14, MONO, 'rgba(109,102,92,0.75)', 'center', 500, 2)
  },
}

export const TEMPLATE_NAMES = Object.keys(TEMPLATES) as TemplateName[]

// ------------------------------------------------------------------ paper

let paperTile: HTMLCanvasElement | null = null
function paperGrain(): HTMLCanvasElement {
  if (paperTile) return paperTile
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  const img = g.createImageData(256, 256)
  const r = rng(11)
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 128 + (r() - 0.5) * 22
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v
    img.data[i + 3] = 255
  }
  g.putImageData(img, 0, 0)
  // a few long fibres
  for (let k = 0; k < 60; k++) {
    g.strokeStyle = r() < 0.5 ? 'rgba(90,80,60,0.25)' : 'rgba(255,255,255,0.3)'
    g.lineWidth = 0.6
    const x = r() * 256
    const y = r() * 256
    const a = r() * Math.PI
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + Math.cos(a) * 10, y + Math.sin(a) * 10)
    g.stroke()
  }
  paperTile = c
  return c
}

function paper(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = EDITION.paper
  g.fillRect(0, 0, w, h)
  g.save()
  g.globalCompositeOperation = 'overlay'
  g.globalAlpha = 0.18
  g.fillStyle = g.createPattern(paperGrain(), 'repeat')!
  g.fillRect(0, 0, w, h)
  g.restore()
}

// ------------------------------------------------------------------ public

/** Where a page lives in the content: spread index and side. Page 1 is the first left page. */
export function pageInfo(page: number) {
  const spreadIndex = Math.floor((page - 1) / 2)
  const side: 'left' | 'right' = page % 2 === 1 ? 'left' : 'right'
  const spread = SPREADS[spreadIndex]
  return { spreadIndex, side, spread, spec: spread ? (side === 'left' ? spread.left : spread.right) : null }
}

export const PAGE_COUNT = SPREADS.length * 2

/** Render one page into a canvas of the given pixel size. */
export async function renderPage(page: number, width: number, height: number, target?: HTMLCanvasElement, ts = 1): Promise<HTMLCanvasElement> {
  const cv = target ?? document.createElement('canvas')
  cv.width = width
  cv.height = height
  const g = cv.getContext('2d')!
  paper(g, width, height)
  const info = pageInfo(page)
  if (!info.spec || !info.spread) return cv
  const c: PageContext = { g, s: width / PAGE_UNITS_W, page, side: info.side, spec: info.spec, spread: info.spread, spreadIndex: info.spreadIndex, ts }
  g.textBaseline = 'alphabetic'
  await TEMPLATES[info.spec.template](c)
  return cv
}

/** Plain-text version of a spread, for screen readers. */
export function describeSpread(i: number): string {
  const sp = SPREADS[i]
  if (!sp) return ''
  const parts: string[] = [`${sp.number} ${sp.title}.`]
  const seen = new Set<string>() // a picture across both pages is described once
  for (const p of [sp.left, sp.right]) {
    if (p.title && p.title !== sp.title) parts.push(p.title + '.')
    if (p.text) parts.push(p.text.join(' '))
    if (p.template === 'contents') parts.push('Contents: ' + CHAPTERS.slice(1).map((s) => `${s.number} ${s.title}`).join(', ') + '.')
    if (p.caption) parts.push(p.caption)
    const imgs = p.images ?? []
    for (const im of imgs) {
      if (!im.src || !im.alt || seen.has(im.src)) continue
      seen.add(im.src)
      parts.push(im.alt.endsWith('.') ? im.alt : im.alt + '.')
    }
    const n = imgs.filter((im) => !im.src).length
    if (n) parts.push(`${n} placeholder image${n > 1 ? 's' : ''}.`)
  }
  return parts.join(' ')
}

let caveat: Promise<void> | null = null
/** The handwriting face is only needed by the book: loaded with it, not with the site. */
export function loadBookFonts(base = 'assets/fonts/'): Promise<void> {
  if (!caveat) {
    const face = new FontFace('Caveat', `url(${base}caveat-latin-400-normal.woff2)`, { weight: '400' })
    caveat = face
      .load()
      .then((f) => {
        document.fonts.add(f)
      })
      .catch(() => undefined)
  }
  return caveat
}
