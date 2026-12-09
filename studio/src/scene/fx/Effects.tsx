import { useFrame, useThree } from '@react-three/fiber'
import { countRender } from '../../perf/perf'
import { N8AOPostPass } from 'n8ao'
import {
  BloomEffect,
  BrightnessContrastEffect,
  EffectComposer,
  EffectPass,
  HueSaturationEffect,
  NoiseEffect,
  BlendFunction,
  RenderPass,
  SMAAEffect,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing'
import { useEffect, useMemo } from 'react'
import { GradeEffect } from './GradeEffect'
import { HalfFloatType } from 'three'
import type { QualitySettings } from '../../config'
import type { IntroEffect } from './IntroEffect'

export const fx = {
  composer: null as EffectComposer | null,
  introPass: null as EffectPass | null,
  finalPass: null as EffectPass | null,
  ao: null as N8AOPostPass | null,
  /** Drop the intro pass once the opening sequence is over. */
  retireIntro() {
    if (!this.introPass || !this.finalPass) return
    this.introPass.enabled = false
    this.introPass.renderToScreen = false
    this.finalPass.renderToScreen = true
  },
}

export function Effects({ quality, intro }: { quality: QualitySettings; intro: IntroEffect }) {
  countRender('Effects')
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)

  const composer = useMemo(() => {
    const c = new EffectComposer(gl, { frameBufferType: HalfFloatType, multisampling: 0 })
    c.addPass(new RenderPass(scene, camera))
    if (quality.ao) {
      const ao = new N8AOPostPass(scene, camera, size.width, size.height)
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
    const grade = [
      ...(quality.bloom ? [new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1.1, luminanceSmoothing: 0.25, intensity: 0.42, radius: 0.72 })] : []),
      new ToneMappingEffect({ mode: ToneMappingMode.AGX }),
      new GradeEffect(),
      new HueSaturationEffect({ saturation: 0.16 }),
      new BrightnessContrastEffect({ brightness: 0.0, contrast: 0.06 }),
      new VignetteEffect({ offset: 0.32, darkness: 0.42 }),
      new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: false }),
    ]
    const noise = grade[grade.length - 1] as NoiseEffect
    noise.blendMode.opacity.value = 0.035
    c.addPass(new EffectPass(camera, ...grade))
    const finalPass = new EffectPass(camera, new SMAAEffect({ preset: SMAAPreset.HIGH }))
    c.addPass(finalPass)
    const introPass = new EffectPass(camera, intro)
    c.addPass(introPass)
    fx.composer = c
    fx.introPass = introPass
    fx.finalPass = finalPass
    return c
  }, [gl, scene, camera, quality, intro])

  useEffect(() => {
    composer.setSize(size.width, size.height)
  }, [composer, size])

  useEffect(() => () => composer.dispose(), [composer])

  useFrame((_, delta) => {
    composer.render(delta)
  }, 1)

  return null
}
