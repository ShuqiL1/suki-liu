import { createRoot } from 'react-dom/client'
import { App } from './App'
import { detectQuality, prefersReducedMotion } from './config'
import { progressView, studio, SESSION_KEY } from './state/store'
import { installHistory } from './gallery/controller'
import { bookUI, installBookHistory } from './book/controller'
import { installResumeHistory, resumeUI } from './resume/controller'
import { installContactHistory } from './contact/controller'
import { installRouter } from './state/router'
import { LOOK } from './scene/look'
import { shared } from './scene/shaders/common'
import { lighting } from './scene/Lighting'
import { oceanClock } from './gallery/ocean'
import { galleryScreen, galleryView } from './gallery/screen'
import { OceanLayer } from './gallery/ocean'
import { caseStudyHref, PROJECTS } from './gallery/projects'
import './styles.css'

// Existing bookmarks used these case hashes at the old homepage URL.
function redirectLegacyCase() {
  const project = PROJECTS.find(({ detail }) => location.hash === `#${detail}`)
  if (!project) return false
  location.replace(caseStudyHref(project))
  return true
}

const redirecting = redirectLegacyCase()
window.addEventListener('hashchange', redirectLegacyCase)

studio.set({ quality: detectQuality(), reducedMotion: prefersReducedMotion() })
if (studio.get().reducedMotion) oceanClock.freeze()
// returning to #work (e.g. Back from a case study): open straight into the gallery while
// the scene loads behind it
if (location.hash === '#work') studio.set({ view: 'gallery', restoring: true, shortIntro: true })
installHistory()
installBookHistory()
installResumeHistory()
installContactHistory()
installRouter()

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

if (!redirecting) createRoot(document.getElementById('root')!).render(<App />)

// Lightweight debug handles for automated visual checks.
;(window as unknown as { __ocean: typeof oceanClock }).__ocean = oceanClock
;(window as unknown as { __gallery: object }).__gallery = { screen: galleryScreen, view: galleryView, OceanLayer }
;(window as unknown as { __book: () => object }).__book = () => bookUI.get()
;(window as unknown as { __resume: () => object }).__resume = () => resumeUI.get()
;(window as unknown as { __light: object }).__light = { look: LOOK, shared, lighting } // lighting look tuning (debug)
;(window as unknown as { __studio: () => object }).__studio = () => {
  const s = studio.get()
  const fx = (window as unknown as { __intro?: { get: (k: string) => number } }).__intro
  return { phase: s.phase, view: s.view, book: s.book, resume: s.resume, contact: s.contact, hoverBook: s.hoverBook, hoverResume: s.hoverResume, parked: s.parked, p: +s.progress.toFixed(3), d: +progressView.display.toFixed(3), asset: s.currentAsset, err: s.error, q: s.quality, haze: fx ? +fx.get('uHazeRadius').toFixed(2) : null, dis: fx ? +fx.get('uDissolve').toFixed(2) : null }
}
