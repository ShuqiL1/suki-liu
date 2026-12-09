import { useEffect, useRef } from 'react'
import { progressView, studio, useStudio } from '../state/store'
import { countRender } from '../perf/perf'

const LEGACY = import.meta.env.VITE_LEGACY_BASE ?? '../'

const NAV = [
  { label: 'Work', href: `${LEGACY}index.html#projects` },
  { label: 'Resume', href: `${LEGACY}suki_portfolio_assets/suki-resume-2026.pdf` },
  { label: 'Creative Lab', href: `${LEGACY}index.html#beyond` },
  { label: 'About', href: `${LEGACY}index.html#about` },
  { label: 'Contact', href: `${LEGACY}index.html#home-contact` },
]

export function Overlay() {
  countRender('Overlay')
  const phase = useStudio((s) => s.phase)
  const error = useStudio((s) => s.error)
  const skipped = useStudio((s) => s.skipRequested)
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

  const loading = phase === 'loading'
  const intro = phase !== 'explore'

  return (
    <div className="overlay">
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

      <header className={`identity ${phase === 'explore' || phase === 'approach' ? 'is-visible' : ''}`}>
        <h1 className="name">Shuqi Liu</h1>
        <p className="role">Product Designer &amp; Creative Developer</p>
        <p className="line">Designing digital experiences. Building interactive worlds.</p>
      </header>

      <nav className={`nav ${phase === 'explore' ? 'is-visible' : ''}`} aria-label="Portfolio">
        {NAV.map((n) => (
          <a key={n.label} href={n.href}>
            {n.label}
          </a>
        ))}
      </nav>

      <div className={`status ${phase === 'explore' ? 'is-visible' : ''}`} aria-hidden="true">
        <span>Late afternoon</span>
        <span>Alpine meadow · 1,640 m</span>
        <span>Wind SW 12 km/h</span>
      </div>
    </div>
  )
}
