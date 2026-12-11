import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { countRender } from '../perf/perf'
import { studio, useStudio, type View } from '../state/store'
import { onRevealed, requestExit } from './controller'
import { CAPTION, galleryLayout } from './layout'
import { OceanLayer, oceanClock } from './ocean'
import { CASE_TARGET, caseStudyHref, markCaseStudyVisit } from './projects'
import { galleryView, scrollbarWidth } from './screen'

/** Opacity of the page in each view; it covers the 3D frame only once that frame matches it. */
const OPAQUE: Record<View, boolean> = {
  scene: false,
  entering: false,
  revealing: true,
  gallery: true,
  leaving: true,
  exiting: false,
}

export function Gallery() {
  const view = useStudio((s) => s.view)
  if (view === 'scene') return null
  return <GalleryPage view={view} />
}

function GalleryPage({ view }: { view: View }) {
  countRender('Gallery')
  const reduced = useStudio((s) => s.reducedMotion)
  const parked = useStudio((s) => s.parked)
  const scroller = useRef<HTMLDivElement>(null)
  const ocean = useRef<HTMLCanvasElement>(null)
  const region = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(() => window.innerWidth - scrollbarWidth())
  const [waiting, setWaiting] = useState(false)
  const layout = useMemo(() => galleryLayout(width), [width])
  // a restored gallery appears at once; an entered one fades in over the matching 3D frame
  const [instant] = useState(() => view === 'gallery')

  // same scroll position as the monitor picture showed
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = galleryView.scroll
  }, [])

  useEffect(() => {
    const onResize = () => setWidth(scroller.current?.clientWidth ?? window.innerWidth - scrollbarWidth())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // arrival: the page fades in over the identical frame, then the 3D scene can pause
  useEffect(() => {
    if (view !== 'revealing') return
    const id = window.setTimeout(onRevealed, reduced ? 220 : 340)
    return () => window.clearTimeout(id)
  }, [view, reduced])

  // keyboard: Escape leaves; focus moves into the page once it is there
  useEffect(() => {
    if (view !== 'gallery') return
    // focus moves into the page (no ring for mouse users; Tab reaches the back button)
    region.current?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        leave()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view])

  useEffect(() => {
    if (parked) setWaiting(false)
  }, [parked])

  const leave = () => {
    if (!studio.get().parked) setWaiting(true)
    requestExit()
  }

  // scroll position is remembered for the session (and drawn on the monitor)
  const onScroll = () => {
    const el = scroller.current
    if (el) galleryView.setScroll(el.scrollTop)
  }

  // the first full paint waits until the camera has arrived (never during the flight)
  const viewRef = useRef(view)
  viewRef.current = view
  useOceanCanvas(ocean, reduced, viewRef)

  const opaque = OPAQUE[view]
  return (
    <div
      ref={region}
      tabIndex={-1}
      className={`gallery ${opaque ? 'is-opaque' : ''} ${instant ? 'is-instant' : ''} ${view === 'gallery' ? 'is-live' : ''}`}
      role="region"
      aria-label="Selected work"
      aria-hidden={!opaque}
    >
      <canvas ref={ocean} className="gallery-ocean" aria-hidden="true" />
      <div ref={scroller} className="gallery-scroll" onScroll={onScroll}>
        <div className="gallery-content" style={{ height: layout.height }}>
          <p className="gallery-caption" style={{ top: layout.captionY, left: layout.left, width: layout.contentW }}>
            <span className="label">{CAPTION.left}</span>
            <span className="label">{CAPTION.right}</span>
          </p>
          {layout.items.map((b) => (
            <a
              key={b.project.id}
              className="gwin"
              href={caseStudyHref(b.project)}
              target={CASE_TARGET}
              rel={CASE_TARGET ? 'noopener' : undefined}
              style={{ left: b.x, top: b.y, width: b.w, height: b.h }}
              aria-label={`${b.project.name} — ${b.project.theme}. Open the case study`}
              onClick={() => {
                onScroll()
                galleryView.persistNow()
                markCaseStudyVisit(b.project)
              }}
            >
              <span className="gwin-bar">
                <span className="gwin-dots" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                <span className="gwin-title">
                  <b>{b.project.name}</b>
                  <span>{b.project.theme}</span>
                </span>
              </span>
              <span className="gwin-media" style={{ height: b.mediaH }}>
                <img
                  src={b.project.cover}
                  alt={b.project.alt}
                  width={b.project.coverW}
                  height={b.project.coverH}
                  loading="lazy"
                  decoding="async"
                  style={{ objectPosition: `${b.project.focus[0] * 100}% ${b.project.focus[1] * 100}%` }}
                />
              </span>
            </a>
          ))}
          <p className="gallery-end" style={{ top: layout.endY }}>
            <span className="label">{CAPTION.end}</span>
          </p>
        </div>
      </div>
      <button type="button" className="gallery-back" onClick={leave} aria-label="Back to the studio">
        {waiting ? 'Loading…' : '← Back'}
      </button>
    </div>
  )
}

/**
 * The full-screen halftone ocean: one canvas fixed behind the page, updated at most 8 times
 * a second while the clock moves (not at all while it is held), repainting only the dots
 * that changed. Stops when the page unmounts; the browser pauses it in hidden tabs.
 */
function useOceanCanvas(ref: React.RefObject<HTMLCanvasElement | null>, reduced: boolean, view: React.RefObject<View>) {
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    // 1× or 1.5×: dots land on whole device pixels, so they stay crisp and erase cleanly
    const layer = new OceanLayer(cv, (window.devicePixelRatio || 1) >= 1.5 ? 1.5 : 1)
    const resize = () => {
      const w = window.innerWidth
      const h = window.innerHeight
      cv.width = Math.round(w * layer.scale)
      cv.height = Math.round(h * layer.scale)
      layer.configure({ x0: 0, y0: 0, x1: w, y1: h }, { ox: 0, oy: 0 })
    }
    resize()
    window.addEventListener('resize', resize)
    let raf = 0
    let last = -1e9
    let lastT = NaN
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      if (view.current === 'entering') return
      const t = oceanClock.now()
      const moving = !reduced && t !== lastT
      if (!layer.full && (!moving || now - last < 1000 / 8)) return
      last = now
      lastT = t
      layer.draw(t)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
    }
  }, [ref, reduced])
}
