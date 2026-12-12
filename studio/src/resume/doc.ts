/**
 * The resume as the reader shows it, prepared from the PDF by tools/build_resume.py:
 * each page as vector artwork plus the PDF's own text, positioned line by line, so the
 * text stays sharp at any zoom and can be selected, copied and searched.
 * Fetched the first time the pointer rests on the paper stack, or when it is opened.
 */

export interface ResumeLine {
  x: number
  y: number
  w: number
  h: number
  t: string
}

export interface ResumePage {
  n: number
  width: number
  height: number
  svg: string
  lines: ResumeLine[]
  links: Array<{ x: number; y: number; w: number; h: number; href: string }>
}

export interface ResumeDoc {
  pdf: string
  pages: ResumePage[]
}

/** US Letter: the PDF's page size (612 × 792 pt). The reader and the sheet share it. */
export const PAGE_ASPECT = 612 / 792

let doc: Promise<ResumeDoc> | null = null
const images = new Map<string, Promise<HTMLImageElement | null>>()

export function loadResume(): Promise<ResumeDoc> {
  if (!doc) {
    doc = fetch('assets/resume/resume.json')
      .then((r) => (r.ok ? (r.json() as Promise<ResumeDoc>) : Promise.reject(new Error(String(r.status)))))
      .then((d) => {
        d.pages.forEach((p) => void pageImage(p))
        return d
      })
    doc.catch(() => (doc = null)) // try again next time
  }
  return doc
}

/** The page's vector artwork, decoded (shared by the reader and the 3D sheet). */
export function pageImage(p: ResumePage): Promise<HTMLImageElement | null> {
  let img = images.get(p.svg)
  if (!img) {
    const el = new Image()
    el.decoding = 'async'
    el.src = p.svg
    img = el
      .decode()
      .then(() => el)
      .catch(() => null)
    images.set(p.svg, img)
  }
  return img
}

/** Page 1 drawn on paper, for the sheet the visitor picks up. */
export async function pageCanvas(p: ResumePage, width: number): Promise<HTMLCanvasElement | null> {
  const img = await pageImage(p)
  if (!img) return null
  const c = document.createElement('canvas')
  c.width = width
  c.height = Math.round((width * p.height) / p.width)
  const g = c.getContext('2d')!
  g.fillStyle = '#fdf9f1'
  g.fillRect(0, 0, c.width, c.height)
  g.drawImage(img, 0, 0, c.width, c.height)
  return c
}

let gutter = -1
/** Width of a classic scrollbar (0 where scrollbars overlay the content, as on phones and macOS). */
function scrollbarWidth(): number {
  if (gutter >= 0) return gutter
  const d = document.createElement('div')
  d.style.cssText = 'position:absolute;top:-999px;width:100px;height:100px;overflow:scroll'
  document.body.appendChild(d)
  gutter = d.offsetWidth - d.clientWidth
  d.remove()
  return gutter
}

/**
 * Where the reader puts its pages, in CSS pixels. The 3D sheet lands exactly on page 1's
 * rectangle, so the reader and the scene both take their sizes from here. The scroller keeps
 * a gutter on both sides, so the pages stay centred on the screen with or without a scrollbar.
 */
export function readerLayout(vw: number, zoom = 1) {
  const narrow = vw < 700
  const side = narrow ? 12 : 40
  const base = Math.min(vw - 2 * side - 2 * scrollbarWidth(), narrow ? 9999 : 780)
  const pageW = Math.round(base * zoom)
  const pageH = Math.round(pageW / PAGE_ASPECT)
  const top = narrow ? 68 : 84
  const gap = narrow ? 16 : 28
  return { side, pageW, pageH, top, gap, bottom: narrow ? 96 : 110 }
}
