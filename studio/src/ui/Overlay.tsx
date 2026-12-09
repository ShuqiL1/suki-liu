import { useEffect } from 'react'
import { studio, useStudio } from '../state/store'
import { countRender } from '../perf/perf'

const LEGACY = import.meta.env.VITE_LEGACY_BASE ?? '../'

const NAV = [
  { label: 'Work', href: `${LEGACY}index.html#projects` },
  { label: 'Resume', href: `${LEGACY}suki_portfolio_assets/suki-resume-2026.pdf` },
  { label: 'Creative Lab', href: `${LEGACY}index.html#beyond` },
  { label: 'About', href: `${LEGACY}index.html#about` },
  { label: 'Contact', href: `${LEGACY}index.html#home-contact` },
]

function pad(n: number) {
  return String(Math.round(n * 100)).padStart(3, '0')
}

export function Overlay() {
  countRender('Overlay')
  const phase = useStudio((s) => s.phase)
  const display = useStudio((s) => s.displayProgress)
  const current = useStudio((s) => s.currentAsset)
  const error = useStudio((s) => s.error)
  const skipped = useStudio((s) => s.skipRequested)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && studio.get().phase !== 'explore') studio.set({ skipRequested: true })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const loading = phase === 'loading'
  const intro = phase !== 'explore'
  const bars = 24
  const filled = Math.round(display * bars)

  return (
    <div className="overlay">
      <div className={`loader ${loading ? 'is-visible' : ''}`} role="status" aria-live="polite" aria-label={`Loading studio, ${Math.round(display * 100)} percent`}>
        <div className="loader-line loader-title">SHUQI LIU — STUDIO</div>
        <div className="loader-line">
          <span className="loader-label">{display < 1 ? 'assembling workspace' : 'workspace ready'}</span>
          <span className="loader-bar" aria-hidden="true">
            {'▪'.repeat(filled)}
            <span className="dim">{'·'.repeat(bars - filled)}</span>
          </span>
          <span className="loader-pct">{pad(display)}%</span>
        </div>
        <div className="loader-line dim">&gt; {error ? `error: ${error}` : current}</div>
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
