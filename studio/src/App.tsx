import { Canvas } from '@react-three/fiber'
import { useEffect, useMemo, useState } from 'react'
import { PCFShadowMap } from 'three'
import { LEGACY_BASE as LEGACY, PAPER_HEX, renderRatios, RESUME_PDF } from './config'
import { Experience } from './scene/Experience'
import { AdaptiveResolution } from './scene/AdaptiveResolution'
import { useStudio } from './state/store'
import { Overlay } from './ui/Overlay'
import { Gallery } from './gallery/Gallery'
import { BookUI } from './book/BookUI'
import { ResumeViewer } from './resume/ResumeViewer'
import { ContactPanel } from './contact/ContactPanel'
import { PerfHud, PerfProbe } from './perf/PerfProbe'
import { countRender } from './perf/perf'
import { PROJECTS, caseStudyHref } from './gallery/projects'
import { frames } from './state/frames'

function hasWebGL2(): boolean {
  try {
    const c = document.createElement('canvas')
    return !!c.getContext('webgl2')
  } catch {
    return false
  }
}

const FILM = new URLSearchParams(location.search).has('film')

/** Plain, fully accessible route to the portfolio when WebGL is unavailable. */
function Fallback() {
  return (
    <main className="fallback">
      <h1>Shuqi Liu</h1>
      <p>Product Designer &amp; Creative Developer — designing digital experiences, building interactive worlds.</p>
      <p>This browser can't display the 3D studio, so here is everything directly:</p>
      <ul>
        {PROJECTS.map((p) => (
          <li key={p.id}>
            <a href={caseStudyHref(p)}>
              {p.name} — {p.theme}
            </a>
          </li>
        ))}
        <li><a href={RESUME_PDF}>Resume (PDF)</a></li>
        <li><a href={`${LEGACY}index.html#beyond`}>Creative lab</a></li>
        <li><a href={`${LEGACY}index.html#home-contact`}>Contact</a></li>
      </ul>
    </main>
  )
}

export function App() {
  countRender('App')
  const quality = useStudio((s) => s.quality)
  const view = useStudio((s) => s.view)
  const parked = useStudio((s) => s.parked)
  const reading = useStudio((s) => s.book === 'reading' || s.resume === 'reading')
  const contact = useStudio((s) => s.contact)
  // ?film (automated recording only): once at rest, frames are stepped by the recorder
  const filmed = useStudio((s) => FILM && s.phase === 'explore')
  // inside the gallery the 3D scene is hidden and, once parked at the screen, not rendered at all;
  // with the book or the resume open, frames are drawn only when something moves
  const paused = view === 'gallery' && parked
  const forced = parseFloat(new URLSearchParams(location.search).get('dpr') ?? '')
  const manualDpr = Number.isFinite(forced) && forced > 0
  // Keep the Canvas prop stable. The controller handles resizes and measured frame times.
  const [dpr] = useState(() => manualDpr ? forced : renderRatios(quality, innerWidth, innerHeight).start)
  const webgl = useMemo(hasWebGL2, [])
  useEffect(() => {
    if (!webgl || !contact) return
    // Keep the meadow moving at a lower cadence under the stationary glass.
    const tick = () => { if (!document.hidden) frames.kick() }
    tick()
    const timer = window.setInterval(tick, 1000 / 15)
    return () => window.clearInterval(timer)
  }, [contact, webgl])
  if (!webgl) return <Fallback />

  return (
    <>
      <div className={`stage ${view === 'gallery' ? 'is-covered' : ''}`}>
        <Canvas
          frameloop={paused || filmed ? 'never' : reading || contact ? 'demand' : 'always'}
          dpr={dpr}
          flat
          shadows={{ type: PCFShadowMap, enabled: true }}
          gl={{ antialias: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false }}
          camera={{ fov: 26, near: 0.05, far: 40000, position: [6, 5, 6] }}
          onCreated={({ gl }) => {
            gl.setClearColor(PAPER_HEX, 1)
          }}
        >
          <AdaptiveResolution quality={quality} forced={manualDpr} />
          <Experience />
          <PerfProbe />
        </Canvas>
      </div>
      <Overlay />
      <Gallery />
      <BookUI />
      <ResumeViewer />
      <ContactPanel />
      <PerfHud />
    </>
  )
}
