import { createRoot } from 'react-dom/client'
import { App } from './App'
import { detectQuality, prefersReducedMotion } from './config'
import { progressView, studio, SESSION_KEY } from './state/store'
import './styles.css'

studio.set({ quality: detectQuality(), reducedMotion: prefersReducedMotion() })

// Shift+P toggles the performance HUD by reloading with #perf (works where the URL can't be
// edited, e.g. the artifact preview). Turning it on also replays the full opening sequence.
window.addEventListener('keydown', (e) => {
  if (!e.shiftKey || e.code !== 'KeyP' || e.metaKey || e.ctrlKey || e.altKey) return
  const t = e.target as HTMLElement | null
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
  const on = location.hash !== '#perf'
  if (on) {
    try {
      sessionStorage.removeItem(SESSION_KEY)
    } catch {
      /* storage unavailable: the intro may play short */
    }
  }
  history.replaceState(null, '', on ? '#perf' : location.pathname + location.search)
  location.reload()
})

createRoot(document.getElementById('root')!).render(
  <App />,
)

// Lightweight debug handle for automated visual checks.
;(window as unknown as { __studio: () => object }).__studio = () => {
  const s = studio.get()
  const fx = (window as unknown as { __intro?: { get: (k: string) => number } }).__intro
  return { phase: s.phase, p: +s.progress.toFixed(3), d: +progressView.display.toFixed(3), asset: s.currentAsset, err: s.error, q: s.quality, haze: fx ? +fx.get('uHazeRadius').toFixed(2) : null, dis: fx ? +fx.get('uDissolve').toFixed(2) : null }
}
