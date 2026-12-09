import { createRoot } from 'react-dom/client'
import { App } from './App'
import { detectQuality, prefersReducedMotion } from './config'
import { progressView, studio } from './state/store'
import './styles.css'

studio.set({ quality: detectQuality(), reducedMotion: prefersReducedMotion() })

createRoot(document.getElementById('root')!).render(
  <App />,
)

// Lightweight debug handle for automated visual checks.
;(window as unknown as { __studio: () => object }).__studio = () => {
  const s = studio.get()
  const fx = (window as unknown as { __intro?: { get: (k: string) => number } }).__intro
  return { phase: s.phase, p: +s.progress.toFixed(3), d: +progressView.display.toFixed(3), asset: s.currentAsset, err: s.error, q: s.quality, haze: fx ? +fx.get('uHazeRadius').toFixed(2) : null, dis: fx ? +fx.get('uDissolve').toFixed(2) : null }
}
