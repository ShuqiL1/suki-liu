import { useFrame, useThree } from '@react-three/fiber'
import { N8AOPostPass } from 'n8ao'
import {
  BlendFunction,
  BloomEffect,
  CopyPass,
  BrightnessContrastEffect,
  EffectComposer,
  EffectPass,
  HueSaturationEffect,
  NoiseEffect,
  RenderPass,
  SMAAEffect,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing'
import { useEffect, useMemo } from 'react'
import { HalfFloatType, Vector2, type PerspectiveCamera } from 'three'
import type { QualitySettings } from '../../config'
import { countRender } from '../../perf/perf'
import { studio } from '../../state/store'
import { GradeEffect } from './GradeEffect'
import { LOOK } from '../look'
import { CellPass, type AsciiCells, type AsciiLoader, type IntroEffect } from './IntroEffect'
import { ScreenComposite } from './ScreenComposite'

export const fx = {
  composer: null as EffectComposer | null,
  cellPass: null as CellPass | null,
  introPass: null as EffectPass | null,
  finalPass: null as EffectPass | null,
  ao: null as N8AOPostPass | null,
  /** Copies the lit scene (before tone mapping) for the book's backdrop; off except for that one frame. */
  capture: null as CopyPass | null,
  /** Shows the monitor's picture unprocessed while the camera enters or leaves the screen. */
  screen: null as ScreenComposite | null,
  /** Set by the director for one loading frame: render the full composer once so every
   *  post-processing shader and render target exists before the reveal (then the ASCII
   *  loader draws over it in the same frame, so nothing is seen). */
  warmComposer: false,
  /** Drop the reveal passes once the opening sequence is over. */
  retireIntro() {
    if (!this.introPass || !this.finalPass || !this.cellPass) return
    this.introPass.enabled = false
    this.cellPass.enabled = false
    this.introPass.renderToScreen = false
    this.finalPass.renderToScreen = true
  },
}

const size = new Vector2()

export function Effects({ quality, intro, cells, loader }: { quality: QualitySettings; intro: IntroEffect; cells: AsciiCells; loader: AsciiLoader }) {
  countRender('Effects')
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const viewport = useThree((s) => s.size)
  // pixel-ratio changes (AdaptiveResolution) leave the CSS size alone but resize the drawing buffer
  const dpr = useThree((s) => s.viewport.dpr)

  const composer = useMemo(() => {
    const c = new EffectComposer(gl, { frameBufferType: HalfFloatType, multisampling: 0 })
    c.addPass(new RenderPass(scene, camera))
    if (quality.ao) {
      const ao = new N8AOPostPass(scene, camera, viewport.width, viewport.height)
      ao.configuration.aoRadius = 0.28
      ao.configuration.distanceFalloff = 0.35
      ao.configuration.intensity = 2.4
      ao.configuration.aoSamples = 12
      ao.configuration.denoiseSamples = 6
      ao.configuration.denoiseRadius = 8
      ao.configuration.halfRes = true
      ao.configuration.gammaCorrection = false
      c.addPass(ao)
      fx.ao = ao
    }
    const capture = new CopyPass()
    capture.enabled = false
    c.addPass(capture)
    fx.capture = capture
    const grade = [
      // bloom is a soft glow on the sun, lamp and LEDs: half resolution is indistinguishable;
      // its threshold follows the sun, so a stronger sun doesn't make sunlit chrome glow
      ...(quality.bloom ? [new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1.1 * Math.max(1, LOOK.sunIntensity / 4.8), luminanceSmoothing: 0.25, intensity: 0.42, radius: 0.72, resolutionScale: 0.5 })] : []),
      new ToneMappingEffect({ mode: ToneMappingMode.AGX }),
      new GradeEffect(),
      new HueSaturationEffect({ saturation: LOOK.grade.saturation }),
      new BrightnessContrastEffect({ brightness: 0.0, contrast: LOOK.grade.contrast }),
      new VignetteEffect({ offset: 0.32, darkness: LOOK.grade.vignette }),
      new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: false }),
    ]
    ;(grade[grade.length - 1] as NoiseEffect).blendMode.opacity.value = 0.035
    // last in the chain, after tone mapping, grading, vignette and grain
    const screen = new ScreenComposite()
    fx.screen = screen
    c.addPass(new EffectPass(camera, ...grade, screen))
    const finalPass = new EffectPass(camera, new SMAAEffect({ preset: SMAAPreset.HIGH }))
    c.addPass(finalPass)
    // the reveal: per-cell analysis at character resolution, then the full-res composite
    const cellPass = new CellPass(cells, camera)
    c.addPass(cellPass)
    const introPass = new EffectPass(camera, intro)
    c.addPass(introPass)
    fx.composer = c
    fx.cellPass = cellPass
    fx.introPass = introPass
    fx.finalPass = finalPass
    return c
  }, [gl, scene, camera, quality, intro, cells])

  useEffect(() => {
    composer.setSize(viewport.width, viewport.height)
  }, [composer, viewport, dpr])

  useEffect(() => () => composer.dispose(), [composer])

  useFrame((_, delta) => {
    gl.getDrawingBufferSize(size)
    cells.setSize(size.x, size.y, gl.getPixelRatio())
    if (studio.get().phase === 'loading') {
      if (fx.warmComposer) {
        fx.warmComposer = false
        composer.render(delta)
      }
      loader.render(gl, scene, camera)
    } else {
      composer.render(delta)
    }
  }, 1)

  return null
}
