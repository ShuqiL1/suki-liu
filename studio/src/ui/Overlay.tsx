import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { progressView, studio, useStudio } from '../state/store'
import { countRender } from '../perf/perf'
import { requestEnter } from '../gallery/controller'
import { BOOK_HASH, requestOpen } from '../book/controller'
import { RESUME_HASH, requestResume } from '../resume/controller'
import { CONTACT_HASH, requestContact } from '../contact/controller'
import { contactReturn } from '../contact/ContactPanel'
import { homeIsIdle, isAway } from '../state/experience'

/** The hover cue's element; the 3D hotspot moves it directly (no React render per move). */
export const hoverHint = {
  el: null as HTMLDivElement | null,
  move(x: number, y: number, label = 'Open work ↗') {
    if (!this.el) return
    const left = x > innerWidth - 280
    const above = y > innerHeight - 64
    const offsetX = Math.round(x + (left ? -16 : 16))
    const offsetY = Math.round(y + (above ? -16 : 16))
    this.el.style.transform = `translate3d(${offsetX}px, ${offsetY}px, 0) translate(${left ? '-100%' : '0'}, ${above ? '-100%' : '0'})`
    if (this.el.textContent !== label) this.el.textContent = label
  },
}

/** ?zoom (debug): the homepage text is hidden, as it is during a real trip into the screen. */
const DEBUG_AWAY = parseFloat(new URLSearchParams(location.search).get('zoom') ?? '0') > 0

/**
 * The navigation is a set of shortcuts to the objects on the desk: each item calls exactly
 * the function its object's click calls. The hrefs are the experiences' own addresses, so
 * opening an item in a new tab (or sharing it) lands in the same place.
 */
const NAV: Array<{ label: string; href: string; open: (el: HTMLElement) => boolean; dialog?: boolean }> = [
  { label: 'Work', href: '#work', open: () => requestEnter() }, // the computer
  { label: 'Resume', href: RESUME_HASH, open: () => requestResume() }, // the paper stack
  { label: 'Creative Lab', href: BOOK_HASH, open: () => requestOpen() }, // the book
  {
    label: 'Contact',
    href: CONTACT_HASH,
    dialog: true,
    open: (el) => {
      contactReturn.el = el
      return requestContact()
    },
  },
]

function onNav(e: MouseEvent<HTMLAnchorElement>, open: (el: HTMLElement) => boolean) {
  // a new tab or window keeps the browser's own behaviour
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  // one experience at a time: while anything else is open or moving, the item waits its turn
  if (homeIsIdle()) open(e.currentTarget)
}

export function Overlay() {
  countRender('Overlay')
  const phase = useStudio((s) => s.phase)
  const error = useStudio((s) => s.error)
  const skipped = useStudio((s) => s.skipRequested)
  const view = useStudio((s) => s.view)
  const hover = useStudio((s) => s.hoverComputer || s.hoverBook || s.hoverResume)
  const awayNow = useStudio((s) => isAway(s))
  const [quick, setQuick] = useState(false)
  useEffect(() => {
    if (awayNow) setQuick(true)
  }, [awayNow])
  const pct = useRef<HTMLSpanElement>(null)
  const bar = useRef<HTMLSpanElement>(null)
  const rest = useRef<HTMLSpanElement>(null)
  const label = useRef<HTMLSpanElement>(null)
  const asset = useRef<HTMLSpanElement>(null)
  const status = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && studio.get().phase !== 'explore') studio.set({ skipRequested: true })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // loader text: written straight into the DOM, and only when a visible character changes
  useEffect(() => {
    if (phase !== 'loading') return
    const bars = 24
    let shown = -1
    let shownAsset = ''
    let raf = 0
    const tick = () => {
      const p = Math.round(progressView.display * 100)
      if (p !== shown) {
        shown = p
        const filled = Math.round((p / 100) * bars)
        if (pct.current) pct.current.textContent = `${String(p).padStart(3, '0')}%`
        if (bar.current) bar.current.textContent = '▪'.repeat(filled)
        if (rest.current) rest.current.textContent = '·'.repeat(bars - filled)
        if (label.current) label.current.textContent = p < 100 ? 'assembling workspace' : 'workspace ready'
        status.current?.setAttribute('aria-label', `Loading studio, ${p} percent`)
      }
      const a = studio.get().currentAsset
      if (a !== shownAsset && asset.current) {
        shownAsset = a
        asset.current.textContent = a
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [phase])

  const loading = phase === 'loading' && view === 'scene'
  const intro = phase !== 'explore' && view === 'scene'
  const away = awayNow || DEBUG_AWAY
  const navLive = phase === 'explore' && !away

  return (
    // quick from the very first departure: the slow first-visit fade (1.2 s delay + 1.6 s) would
    // still be on screen when the resume arrives
    <div className={`overlay ${away ? 'is-away' : ''} ${quick || away ? 'is-quick' : ''}`}>
      <div ref={status} className={`loader ${loading ? 'is-visible' : ''}`} role="status" aria-live="polite" aria-label="Loading studio">
        <div className="loader-line loader-title">SHUQI LIU — STUDIO</div>
        <div className="loader-line">
          <span ref={label} className="loader-label">assembling workspace</span>
          <span className="loader-bar" aria-hidden="true">
            <span ref={bar} />
            <span ref={rest} className="dim">{'·'.repeat(24)}</span>
          </span>
          <span ref={pct} className="loader-pct">000%</span>
        </div>
        <div className="loader-line dim">
          &gt; {error ? `error: ${error}` : <span ref={asset}>initialising</span>}
        </div>
      </div>

      {intro && !skipped && (
        <button className="skip" type="button" onClick={() => studio.set({ skipRequested: true })}>
          Skip intro <span aria-hidden="true">→</span>
        </button>
      )}

      <header inert={away} className={`identity ${phase === 'explore' || phase === 'approach' ? 'is-visible' : ''}`}>
        <h1 className="name">Shuqi Liu</h1>
        <p className="role">Product Designer &amp; Creative Developer</p>
        <p className="line">Designing digital experiences. Building interactive worlds.</p>
      </header>

      <nav className={`nav ${phase === 'explore' ? 'is-visible' : ''}`} aria-label="Portfolio" inert={!navLive}>
        {NAV.map((n) => (
          <a key={n.label} href={n.href} aria-haspopup={n.dialog ? 'dialog' : undefined} onClick={(e) => onNav(e, n.open)}>
            {n.label}
          </a>
        ))}
      </nav>

      <div ref={(el) => void (hoverHint.el = el)} className={`hover-hint ${hover && !away ? 'is-visible' : ''}`} aria-hidden="true" />

      <div className={`status ${phase === 'explore' ? 'is-visible' : ''}`} aria-hidden="true">
        <span>Late afternoon</span>
        <span>Alpine meadow · 1,640 m</span>
        <span>Wind SW 12 km/h</span>
      </div>
    </div>
  )
}
