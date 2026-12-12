import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { RESUME_PDF } from '../config'
import { useStudio } from '../state/store'
import { focusQuietly } from '../ui/inputModality'
import { readerLink, requestResumeClose, resumeUI, useResumeUI } from './controller'
import { loadResume, readerLayout, type ResumeDoc, type ResumeLine } from './doc'

const ZOOMS = [0.8, 1, 1.25, 1.5, 2]
/** The invisible text layer is set in a serif close to the PDF's, then stretched to each line's width. */
const TEXT_FONT = 'Georgia, "Times New Roman", serif'

let measure: CanvasRenderingContext2D | null = null
function stretch(l: ResumeLine): number {
  measure ??= document.createElement('canvas').getContext('2d')
  if (!measure) return 1
  const size = l.h * 0.86
  measure.font = `${size}px ${TEXT_FONT}`
  const w = measure.measureText(l.t).width
  return w > 0 ? l.w / w : 1
}

function useViewport() {
  const [v, setV] = useState(() => ({ w: window.innerWidth }))
  useEffect(() => {
    const on = () => setV({ w: window.innerWidth })
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return v
}

/**
 * The resume, read. Each page is the PDF's own vector artwork (sharp at any zoom), with the
 * PDF's text laid invisibly over it line by line so it can be selected, copied and found.
 * Pages stack vertically and scroll; the PDF itself is one click away.
 */
export function ResumeViewer() {
  const phase = useStudio((s) => s.resume)
  const visible = useResumeUI((s) => s.visible)
  const veil = useResumeUI((s) => s.veil)
  const zoom = useResumeUI((s) => s.zoom)
  const page = useResumeUI((s) => s.page)
  const [doc, setDoc] = useState<ResumeDoc | null>(null)
  const [failed, setFailed] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const back = useRef<HTMLButtonElement>(null)
  const pagesRef = useRef<Array<HTMLElement | null>>([])
  const vp = useViewport()
  const open = phase !== 'closed'

  useEffect(() => {
    if (!open || doc) return
    let live = true
    loadResume()
      .then((d) => {
        if (!live) return
        setDoc(d)
        resumeUI.set({ pages: d.pages.length })
      })
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [open, doc])

  // the 3D sheet lands on page 1 and takes off from it again
  useEffect(() => {
    readerLink.pageRect = () => pagesRef.current[0]?.getBoundingClientRect() ?? null
    return () => {
      readerLink.pageRect = null
    }
  }, [])

  // a fresh start each time: top of page 1, at the size the sheet arrives at
  useLayoutEffect(() => {
    if (phase === 'opening' && scroller.current) scroller.current.scrollTop = 0
  }, [phase])

  useEffect(() => {
    document.body.classList.toggle('is-resume', open)
    return () => document.body.classList.remove('is-resume')
  }, [open])

  useEffect(() => {
    if (visible) focusQuietly(back.current)
  }, [visible])

  // Escape puts the resume back, also while it is still on its way up
  useEffect(() => {
    if (phase !== 'opening' && phase !== 'reading') return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      requestResumeClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phase])

  // Tab stays inside the reader while it is open
  useEffect(() => {
    if (!visible) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return
      const root = scroller.current?.parentElement
      const items = root ? Array.from(root.querySelectorAll<HTMLElement>('button, a[href], [tabindex="0"]')) : []
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      } else if (!root!.contains(document.activeElement)) {
        e.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [visible])

  // which page is in view
  useEffect(() => {
    const el = scroller.current
    if (!el || !doc) return
    const on = () => {
      const mid = el.clientHeight * 0.45
      let n = 1
      pagesRef.current.forEach((p, i) => {
        if (p && p.getBoundingClientRect().top <= mid) n = i + 1
      })
      if (n !== resumeUI.get().page) resumeUI.set({ page: n })
    }
    el.addEventListener('scroll', on, { passive: true })
    on()
    return () => el.removeEventListener('scroll', on)
  }, [doc])

  const layout = readerLayout(vp.w, zoom)
  const k = layout.pageW / 612

  const setZoom = (next: number) => {
    const el = scroller.current
    if (!el || next === zoom) return
    // keep the same part of the document in the middle of the screen
    const cy = (el.scrollTop + el.clientHeight / 2) / Math.max(1, el.scrollHeight)
    const cx = (el.scrollLeft + el.clientWidth / 2) / Math.max(1, el.scrollWidth)
    resumeUI.set({ zoom: next })
    requestAnimationFrame(() => {
      el.scrollTop = cy * el.scrollHeight - el.clientHeight / 2
      el.scrollLeft = cx * el.scrollWidth - el.clientWidth / 2
    })
  }
  const zi = ZOOMS.indexOf(zoom)
  const pages = doc?.pages ?? []

  if (!open) return null

  return (
    <>
      <div className={`resume-veil ${veil ? 'is-on' : ''}`} aria-hidden="true" />
      <div
        className={`resume-reader ${visible ? 'is-visible' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="Resume — Shuqi Liu"
        aria-hidden={!visible}
        inert={!visible}
      >
        <button ref={back} type="button" className="resume-back" onClick={() => requestResumeClose()}>
          <span aria-hidden="true">←</span> Back
        </button>
        <div className="resume-tools">
          <span className="resume-count" aria-live="polite">
            <span className="sr-only">Page </span>
            {page} / {pages.length || resumeUI.get().pages}
          </span>
          <span className="resume-zoom" role="group" aria-label="Zoom">
            <button type="button" onClick={() => setZoom(ZOOMS[zi - 1])} disabled={zi <= 0} aria-label="Zoom out">
              −
            </button>
            <button type="button" className="resume-zoom-n" onClick={() => setZoom(1)} aria-label={`Zoom ${Math.round(zoom * 100)} percent, reset`}>
              {Math.round(zoom * 100)}%
            </button>
            <button type="button" onClick={() => setZoom(ZOOMS[zi + 1])} disabled={zi >= ZOOMS.length - 1} aria-label="Zoom in">
              +
            </button>
          </span>
          <a className="resume-download" href={RESUME_PDF} download>
            Download PDF
          </a>
        </div>
        <div
          ref={scroller}
          className="resume-scroll"
          tabIndex={0}
          aria-label="Resume pages"
          style={{ '--top': `${layout.top}px`, '--gap': `${layout.gap}px`, '--bottom': `${layout.bottom}px`, '--side': `${layout.side}px` } as CSSProperties}
        >
          <div className="resume-stack" style={{ width: layout.pageW }}>
            {failed && <p className="resume-error">The resume couldn’t be loaded here. <a href={RESUME_PDF}>Open the PDF</a>.</p>}
            {pages.map((p, i) => (
              <article
                key={p.n}
                ref={(el) => void (pagesRef.current[i] = el)}
                className="resume-page"
                style={{ width: layout.pageW, height: Math.round((layout.pageW * p.height) / p.width) }}
                aria-label={`Page ${p.n} of ${pages.length}`}
              >
                <img src={p.svg} alt="" draggable={false} decoding="async" />
                <div className="resume-text" style={{ '--k': k } as CSSProperties}>
                  {p.lines.map((l, j) => (
                    <span
                      key={j}
                      style={{
                        left: l.x * k,
                        top: l.y * k,
                        fontSize: l.h * 0.86 * k,
                        lineHeight: `${l.h * k}px`,
                        transform: `scaleX(${stretch(l).toFixed(4)})`,
                      }}
                    >
                      {l.t}
                    </span>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </div>

      </div>
    </>
  )
}
