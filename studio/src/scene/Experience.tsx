import { useThree } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Color, type Group } from 'three'
import { INK_HEX, PAPER_HEX, QUALITY } from '../config'
import { studio, useStudio } from '../state/store'
import { createDesk, Desk } from './desk/Desk'
import { Birds, Pollen } from './env/Life'
import { Sky } from './env/Sky'
import { Terrain } from './env/Terrain'
import { Vegetation } from './env/Vegetation'
import { Effects } from './fx/Effects'
import { createGlyphAtlas, IntroEffect } from './fx/IntroEffect'
import { IntroDirector } from './IntroDirector'
import { Lighting, lighting } from './Lighting'
import { countRender } from '../perf/perf'

export function Experience() {
  countRender('Experience')
  const quality = useStudio((s) => s.quality)
  const settings = QUALITY[quality]
  const rig = useMemo(() => createDesk(), [])
  const intro = useMemo(() => new IntroEffect(createGlyphAtlas(), new Color(PAPER_HEX), new Color(INK_HEX)), [])
  const envRef = useRef<Group>(null)
  const [envReady, setEnvReady] = useState(false)
  const [envMounted, setEnvMounted] = useState(false)

  const onAssetsReady = useCallback(() => setEnvReady(true), [])
  const three = useThree()
  useEffect(() => {
    ;(window as unknown as { __three: unknown; __intro: unknown }).__three = three
    ;(window as unknown as { __intro: unknown }).__intro = intro
    ;(window as unknown as { __lighting: unknown }).__lighting = lighting
  }, [three, intro])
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
      {envReady && (
        <group ref={envCallback}>
          <Sky />
          <Terrain />
          <Vegetation near={settings.grassNear} far={settings.grassFar} horizon={settings.grassHorizon} flowers={settings.flowers} />
          <Birds />
          <Pollen count={settings.pollen} />
        </group>
      )}
      <IntroDirector rig={rig} intro={intro} envRef={envRef} onAssetsReady={onAssetsReady} envMounted={envMounted} />
      <Effects quality={settings} intro={intro} />
    </>
  )
}
