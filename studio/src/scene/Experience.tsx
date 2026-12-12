import { useThree } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Color, type Group } from 'three'
import { INK_HEX, PAPER_HEX, QUALITY } from '../config'
import { countRender } from '../perf/perf'
import { studio, useStudio } from '../state/store'
import { createDesk, Desk } from './desk/Desk'
import { Birds, Pollen } from './env/Life'
import { Sky } from './env/Sky'
import { Terrain } from './env/Terrain'
import { Vegetation } from './env/Vegetation'
import { Effects } from './fx/Effects'
import { AsciiCells, AsciiLoader, createGlyphAtlas, IntroEffect } from './fx/IntroEffect'
import { IntroDirector } from './IntroDirector'
import { DesktopHotspot } from './DesktopHotspot'
import { BookStage } from '../book/BookStage'
import { ResumeStage } from '../resume/ResumeStage'
import { frames } from '../state/frames'
import { screenLink } from '../gallery/controller'
import { renderDensity } from '../gallery/screen'
import { Lighting, lighting } from './Lighting'
import { shared } from './shaders/common'
import { createHashTexture } from './shaders/hashTexture'

export function Experience() {
  countRender('Experience')
  const quality = useStudio((s) => s.quality)
  const settings = QUALITY[quality]
  // narrow selectors: this component must not re-render when R3F's size or clock change
  const gl = useThree((s) => s.gl)
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    frames.kick = () => invalidate()
  }, [invalidate])
  // the hand-off picture is drawn at the density the scene renders at
  const dpr = useThree((s) => s.viewport.dpr)
  useEffect(() => {
    renderDensity.dpr = dpr
  }, [dpr])
  const rig = useMemo(() => {
    const r = createDesk()
    screenLink.material = r.screen.material
    return r
  }, [])
  const glyphs = useMemo(() => createGlyphAtlas(), [])
  const cells = useMemo(() => new AsciiCells(), [])
  const loader = useMemo(() => new AsciiLoader(cells, glyphs, PAPER_HEX, INK_HEX), [cells, glyphs])
  const intro = useMemo(() => new IntroEffect(glyphs, cells, new Color(PAPER_HEX), new Color(INK_HEX)), [glyphs, cells])
  useMemo(() => {
    // one lattice texture replaces the per-pixel hash arithmetic in every noise call
    if (!shared.uHashTex.value) shared.uHashTex.value = createHashTexture(gl)
  }, [gl])
  const envRef = useRef<Group>(null)
  const [envReady, setEnvReady] = useState(false)
  const [envMounted, setEnvMounted] = useState(false)

  const onAssetsReady = useCallback(() => setEnvReady(true), [])
  const get = useThree((s) => s.get)
  useEffect(() => {
    // debugging handles (inspection only; nothing reads these in production paths)
    const w = window as unknown as Record<string, unknown>
    w.__three = get()
    w.__intro = intro
    w.__lighting = lighting
  }, [get, intro])
  const envCallback = useCallback((g: Group | null) => {
    envRef.current = g
    if (g) {
      g.visible = studio.get().phase !== 'loading'
      setEnvMounted(true)
    }
  }, [])

  return (
    <>
      <Lighting shadowMapSize={settings.shadowMapSize} />
      <Desk rig={rig} />
      <DesktopHotspot rig={rig} />
      {envReady && (
        <group ref={envCallback}>
          <Sky />
          <Terrain />
          <Vegetation />
          <Birds />
          <Pollen count={settings.pollen} />
        </group>
      )}
      <IntroDirector rig={rig} intro={intro} cells={cells} envRef={envRef} onAssetsReady={onAssetsReady} envMounted={envMounted} />
      {/* after the director: while the book is out, it frames the camera itself */}
      <BookStage rig={rig} envRef={envRef} />
      <ResumeStage rig={rig} envRef={envRef} />
      <Effects quality={settings} intro={intro} cells={cells} loader={loader} />
    </>
  )
}
