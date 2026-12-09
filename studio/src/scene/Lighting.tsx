import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { DirectionalLight, HemisphereLight, Object3D, Vector3 } from 'three'
import { SUN_COLOR, SUN_DIRECTION } from '../config'
import { shared } from './shaders/common'

/** ?freeze=<seconds> pins wind, gusts and cloud drift for like-for-like screenshots. */
const FREEZE_T = (() => {
  const v = parseFloat(new URLSearchParams(location.search).get('freeze') ?? '')
  return Number.isFinite(v) ? v : null
})()

export const lighting = {
  sun: null as DirectionalLight | null,
  hemi: null as HemisphereLight | null,
  /** 0..1 multiplier driven by the intro (shadows and sun "arrive" with the scene). */
  sunLevel: 1,
  envLevel: 1,
}

/**
 * Late-afternoon sun with a tight shadow frustum around the workspace, plus a
 * soft sky/ground fill. Image-based light comes from the HDRI (set by the director).
 */
export function Lighting({ shadowMapSize }: { shadowMapSize: number }) {
  const scene = useThree((s) => s.scene)
  const { sun, hemi, target } = useMemo(() => {
    const target = new Object3D()
    target.position.set(0.1, 0.5, -0.1)
    const sun = new DirectionalLight(SUN_COLOR, 4.8)
    sun.position.copy(target.position).addScaledVector(SUN_DIRECTION, 22)
    sun.target = target
    sun.castShadow = true
    sun.shadow.mapSize.set(shadowMapSize, shadowMapSize)
    const cam = sun.shadow.camera
    cam.left = -3.1
    cam.right = 3.1
    cam.top = 2.6
    cam.bottom = -2.4
    cam.near = 4
    cam.far = 44
    cam.updateProjectionMatrix()
    // layer 1 carries the invisible bird shadow casters
    cam.layers.enable(1)
    // static scene: the director requests a re-render only when something that casts changes
    sun.shadow.autoUpdate = false
    sun.shadow.needsUpdate = true
    sun.shadow.bias = -0.00025
    sun.shadow.normalBias = 0.012
    sun.shadow.radius = 3.5
    const hemi = new HemisphereLight('#c7d8ee', '#56603a', 0.2)
    return { sun, hemi, target }
  }, [shadowMapSize])

  useEffect(() => {
    lighting.sun = sun
    lighting.hemi = hemi
    scene.add(target)
    return () => {
      scene.remove(target)
    }
  }, [scene, sun, hemi, target])

  useFrame(({ clock }) => {
    const t = FREEZE_T ?? clock.elapsedTime
    // slow, natural changes in illumination as thin cloud passes the sun
    const veil = 0.5 + 0.5 * Math.sin(t * 0.045) * Math.sin(t * 0.017 + 1.3)
    const dim = 1 - 0.16 * Math.pow(Math.max(0, veil - 0.55) / 0.45, 1.5)
    sun.intensity = 4.8 * dim * lighting.sunLevel
    hemi.intensity = 0.2 * (0.7 + 0.3 * lighting.envLevel)
    scene.environmentIntensity = 0.78 * lighting.envLevel
    // occasional gust fronts that roll across the meadow
    const period = 13
    const phase = (t % period) / period
    shared.uGustFront.value = -45 + phase * 90
    shared.uGustAmp.value = 0.75 * Math.pow(Math.sin(Math.PI * Math.min(1, phase * 1.05)), 2) * (0.6 + 0.4 * Math.sin(Math.floor(t / period) * 12.9898))
    shared.uTime.value = t
  })

  return (
    <>
      <primitive object={sun} />
      <primitive object={hemi} />
    </>
  )
}

export const _v = new Vector3()
