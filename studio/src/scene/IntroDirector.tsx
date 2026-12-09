import { useFrame, useThree } from '@react-three/fiber'
import { countRender, mark, PROFILE, recordPass } from '../perf/perf'
import gsap from 'gsap'
import { useEffect, useRef } from 'react'
import { DepthTexture, MathUtils, MeshBasicMaterial, PerspectiveCamera, Vector2, Vector3, WebGLRenderTarget, type Group } from 'three'
import { assets, preload } from '../loading/assets'
import { markIntroSeen, studio } from '../state/store'
import type { DeskRig } from './desk/Desk'
import { fx } from './fx/Effects'
import { repaintGlyphAtlas, type IntroEffect } from './fx/IntroEffect'
import type { CanvasTexture } from 'three'
import { lighting } from './Lighting'
import { terrainTask } from './env/Terrain'
import { QUALITY } from '../config'

interface Pose {
  target: Vector3
  az: number
  el: number
  dist: number
  fov: number
}

/** Elevated 45° three-quarter overview used for the whole loading stage. */
function overviewPose(aspect: number): Pose {
  return {
    target: new Vector3(0.14, 0.42, 0.1),
    az: MathUtils.degToRad(45),
    el: MathUtils.degToRad(36),
    dist: 6.4 * Math.max(1, (aspect < 1 ? 0.95 : 1.3) / aspect),
    fov: 26,
  }
}

/** Seated, frontal view: desk in the lower half, the range filling the sky above. */
export function seatedPose(aspect: number): Pose {
  const fov = aspect < 1 ? 52 : 38
  const halfWidth = aspect < 1 ? 0.55 : 1.25
  const hfov = 2 * Math.atan(Math.tan(MathUtils.degToRad(fov / 2)) * aspect)
  // distance from the target point (1.4 m behind the desk front) that fits the desk width
  const fit = halfWidth / Math.tan(hfov / 2) + 1.39
  const dist = Math.max(3.4, fit)
  return {
    target: new Vector3(0, 1.1, -1.0),
    az: 0,
    el: Math.atan2(0.12, 3.4),
    dist,
    fov,
  }
}

const tmp = new Vector3()

function applyPose(camera: PerspectiveCamera, p: Pose, parallax = { x: 0, y: 0 }) {
  const ce = Math.cos(p.el)
  tmp.set(Math.sin(p.az) * ce, Math.sin(p.el), Math.cos(p.az) * ce).multiplyScalar(p.dist).add(p.target)
  camera.position.set(tmp.x + parallax.x, tmp.y + parallax.y, tmp.z)
  camera.lookAt(p.target)
  if (Math.abs(camera.fov - p.fov) > 1e-3) {
    camera.fov = p.fov
    camera.updateProjectionMatrix()
  }
}

function lerpPose(a: Pose, b: Pose, k: number, out: Pose): Pose {
  // distance in log space reads as a steady approach; height settles late
  const kEl = MathUtils.smoothstep(k, 0.12, 1)
  out.target.lerpVectors(a.target, b.target, k)
  out.az = MathUtils.lerp(a.az, b.az, k)
  out.el = MathUtils.lerp(a.el, b.el, kEl)
  out.dist = Math.exp(MathUtils.lerp(Math.log(a.dist), Math.log(b.dist), k))
  out.fov = MathUtils.lerp(a.fov, b.fov, MathUtils.smoothstep(k, 0.2, 1))
  return out
}

const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3)

/** Layer carried by every workspace mesh so it can be rendered alone into the desk depth mask. */
export const DESK_LAYER = 2

/** ?debug=scene jumps straight to the finished scene; ?cam=overview keeps the loading camera. */
const params = new URLSearchParams(location.search)
const DEBUG_SCENE = params.get('debug') === 'scene'
/** ?debug=ascii&p=0.5 freezes the loader at a given progress for inspection. */
const DEBUG_ASCII = params.get('debug') === 'ascii'
const DEBUG_P = parseFloat(params.get('p') ?? '1')
/** ?debug=transition&t=2.5 freezes the opening timeline at t seconds. */
const DEBUG_T = params.get('debug') === 'transition' ? parseFloat(params.get('t') ?? '0') : null
// ?nolag: let GSAP follow wall-clock time even when frames are very slow (automated checks)
if (params.has('nolag')) gsap.ticker.lagSmoothing(0)
const DEBUG_CAM = params.get('cam')

interface Props {
  rig: DeskRig
  intro: IntroEffect
  envRef: React.RefObject<Group | null>
  onAssetsReady: () => void
  envMounted: boolean
}

/**
 * Orchestrates the opening sequence:
 *   loading      ASCII of the real desk render, revealed object by object from true byte progress
 *   materialize  cells resolve to the lit scene while the paper haze clears outward
 *   approach     camera physically flies from the overview to the seated view
 *   explore      rest state with gentle pointer parallax
 */
export function IntroDirector({ rig, intro, envRef, onAssetsReady, envMounted }: Props) {
  countRender('IntroDirector')
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const size = useThree((s) => s.size)

  const state = useRef({
    started: false,
    compiled: false,
    compiling: false,
    sequence: null as gsap.core.Timeline | null,
    flight: 0,
    pose: overviewPose(1),
    current: overviewPose(1),
    parallax: { x: 0, y: 0 },
    pointer: { x: 0, y: 0 },
    revealDoneAt: -1,
    glyphsRepainted: false,
    nextFontCheck: 0,
  })

  const aspect = size.width / Math.max(1, size.height)

  // depth of the workspace alone — lets the intro effect tell desk pixels from meadow pixels
  const mask = useRef<{ rt: WebGLRenderTarget; mat: MeshBasicMaterial; size: Vector2 } | null>(null)
  if (!mask.current) {
    const rt = new WebGLRenderTarget(1, 1, { depthBuffer: true, depthTexture: new DepthTexture(1, 1) })
    mask.current = { rt, mat: new MeshBasicMaterial({ colorWrite: false }), size: new Vector2() }
    ;(intro.uniforms.get('uDeskDepth') as { value: unknown }).value = rt.depthTexture
  }
  useEffect(() => {
    rig.root.traverse((o) => o.layers.enable(DESK_LAYER))
  }, [rig])

  // kick off streaming once
  useEffect(() => {
    const s = state.current
    if (s.started) return
    s.started = true
    const q = QUALITY[studio.get().quality]
    rig.setClay(true)
    lighting.sunLevel = 0.75
    lighting.envLevel = 1
    const short = studio.get().shortIntro || studio.get().reducedMotion
    s.pose = short ? seatedPose(aspect) : overviewPose(aspect)
    preload([terrainTask(q.terrainSegments[0], q.terrainSegments[1], q.trees)])
      .then(() => {
        mark('assets-ready')
        rig.onTextures()
        if (assets.hdri) {
          scene.environment = assets.hdri
          scene.environmentRotation.set(0, -2.1, 0)
        }
        onAssetsReady()
      })
      .catch((err: unknown) => studio.set({ error: String(err) }))
  }, [rig, scene, aspect, onAssetsReady])

  // pre-compile every shader once the environment exists, so the reveal never hitches
  useEffect(() => {
    const s = state.current
    if (!envMounted || s.compiling) return
    s.compiling = true
    const run = async () => {
      mark('compile-start')
      try {
        await gl.compileAsync(scene, camera)
        await gl.compileAsync(rig.warmup, camera, scene)
      } catch {
        /* compile is an optimisation only */
      }
      s.compiled = true
      mark('compile-end')
    }
    // let React commit the environment first
    requestAnimationFrame(() => void run())
  }, [envMounted, gl, scene, camera, rig])

  // pointer parallax target
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      state.current.pointer.x = (e.clientX / window.innerWidth) * 2 - 1
      state.current.pointer.y = (e.clientY / window.innerHeight) * 2 - 1
    }
    window.addEventListener('pointermove', onMove)
    return () => window.removeEventListener('pointermove', onMove)
  }, [])

  // skip intro
  useEffect(() => {
    const unsubscribe = studio.subscribe(() => {
      const st = studio.get()
      const s = state.current
      if (st.skipRequested && s.sequence) s.sequence.progress(1)
    })
    return () => {
      unsubscribe()
    }
  }, [])

  const startSequence = () => {
    mark('reveal-start')
    const s = state.current
    const st = studio.get()
    const short = st.shortIntro || st.reducedMotion || st.skipRequested
    rig.setClay(false)
    rig.items.forEach((it) => {
      it.object.visible = true
    })
    if (envRef.current) envRef.current.visible = true
    studio.set({ phase: 'materialize' })

    const u = {
      colorize: 0,
      dissolve: 0,
      hazeLog: Math.log(0.05),
      haze: 1,
      sun: 0.75,
      env: 1,
      flight: 0,
    }
    const hazeEnd = Math.log(60000)
    const push = () => {
      intro.set('uColorize', u.colorize)
      intro.set('uDissolve', u.dissolve)
      intro.set('uHazeRadius', Math.exp(u.hazeLog))
      intro.set('uHazeAmount', u.haze)
      lighting.sunLevel = u.sun
      lighting.envLevel = u.env
      s.flight = u.flight
    }
    const tl = gsap.timeline({
      defaults: { ease: 'none' },
      onUpdate: push,
      onComplete: () => {
        intro.set('uAscii', 0)
        intro.set('uHazeAmount', 0)
        fx.retireIntro()
        studio.set({ phase: 'explore' })
        markIntroSeen()
      },
    })
    const k = short ? 0.45 : 1
    tl.to(u, { colorize: 1, duration: 0.8 * k, ease: 'sine.inOut' }, 0)
    tl.to(u, { dissolve: 1, duration: 1.9 * k, ease: 'sine.inOut' }, 0.25 * k)
    tl.to(u, { sun: 1, duration: 1.6 * k, ease: 'sine.inOut' }, 0.5 * k)
    tl.to(u, { hazeLog: hazeEnd, duration: 3.4 * k, ease: 'power1.in' }, 1.3 * k)
    tl.to(u, { haze: 0, duration: 0.6 * k }, 4.1 * k)
    if (!short) {
      tl.call(() => studio.set({ phase: 'approach' }), [], 2.0)
      tl.to(u, { flight: 1, duration: 4.2, ease: 'power2.inOut' }, 2.0)
    } else {
      s.flight = 1
      u.flight = 1
      tl.call(() => studio.set({ phase: 'approach' }), [], 0.2)
    }
    s.sequence = tl
    if (DEBUG_T !== null) {
      tl.pause()
      tl.seek(DEBUG_T, false)
      push()
    }
  }

  useFrame((frame, delta) => {
    const s = state.current
    const st = studio.get()
    const now = frame.clock.elapsedTime
    intro.set('uTimeA', now)
    if (!s.glyphsRepainted && now > s.nextFontCheck) {
      s.nextFontCheck = now + 0.2
      if (document.fonts.check('500 62px "DM Mono"')) {
        repaintGlyphAtlas(intro.uniforms.get('uGlyphs')!.value as CanvasTexture)
        s.glyphsRepainted = true
      }
    }
    const dpr = gl.getPixelRatio()
    const cell = intro.uniforms.get('uCell')!.value as { set: (x: number, y: number) => void }
    cell.set(Math.round(7 * dpr), Math.round(12 * dpr))

    if (st.phase === 'loading') {
      // displayed progress eases toward — and never passes — the real byte progress
      const minDuration = st.shortIntro || st.skipRequested || DEBUG_T !== null ? 0.05 : 3.4
      let next = Math.min(st.progress, st.displayProgress + Math.min(delta, 0.1) / minDuration)
      if (DEBUG_ASCII) {
        next = Math.min(st.progress, DEBUG_P)
        if (params.has('raw')) {
          intro.set('uAscii', 0)
          intro.set('uHazeAmount', 0)
        }
      }
      if (next !== st.displayProgress) studio.set({ displayProgress: next })
      intro.set('uProgress', next)

      let allDone = true
      for (const item of rig.items) {
        if (item.started === null && next >= item.at) item.started = now
        const f = item.started === null ? 0 : DEBUG_ASCII || DEBUG_T !== null ? 1 : Math.min(1, (now - item.started) / (st.skipRequested ? 0.2 : item.duration))
        item.object.visible = item.started !== null
        item.cut.value = item.minY + (item.maxY - item.minY) * easeOutCubic(f)
        if (f < 1) allDone = false
      }
      if (allDone && s.revealDoneAt < 0 && next >= 1) s.revealDoneAt = now
      const hold = st.shortIntro || st.skipRequested ? 0.1 : 0.6
      if (DEBUG_SCENE && st.assetsReady && s.compiled) {
        rig.setClay(false)
        rig.items.forEach((it) => (it.object.visible = true))
        if (envRef.current) envRef.current.visible = true
        intro.set('uAscii', 0)
        intro.set('uHazeAmount', 0)
        fx.retireIntro()
        lighting.sunLevel = 1
        s.flight = DEBUG_CAM === 'overview' ? 0 : 1
        studio.set({ phase: 'explore' })
      } else if (!DEBUG_ASCII && st.assetsReady && s.compiled && s.revealDoneAt > 0 && now - s.revealDoneAt > hold) startSequence()
    }

    // camera
    const over = st.shortIntro || st.reducedMotion ? seatedPose(aspect) : overviewPose(aspect)
    const seat = seatedPose(aspect)
    if (DEBUG_CAM === 'close') {
      seat.target.set(-0.05, 0.86, -0.12)
      seat.dist = 1.35
      seat.el = 0.42
      seat.az = 0.32
    }
    if (DEBUG_CAM === 'sky') {
      seat.target.y += 1.6
      seat.el = Math.asin((1.22 - seat.target.y) / seat.dist)
    }
    const pose = lerpPose(over, seat, s.flight, s.current)
    if (st.phase === 'explore' && !st.reducedMotion && !DEBUG_SCENE) {
      const k = 1 - Math.exp(-delta * 2.2)
      s.parallax.x += (s.pointer.x * 0.07 - s.parallax.x) * k
      s.parallax.y += (-s.pointer.y * 0.035 - s.parallax.y) * k
    }
    applyPose(camera, pose, s.parallax)
    camera.updateMatrixWorld()
    intro.syncCamera(camera)

    // workspace-only depth pass while the intro effect is live
    const mk = mask.current!
    if (fx.introPass?.enabled && intro.get('uAscii') > 0) {
      gl.getDrawingBufferSize(mk.size)
      if (mk.rt.width !== mk.size.x || mk.rt.height !== mk.size.y) mk.rt.setSize(mk.size.x, mk.size.y)
      const prevOverride = scene.overrideMaterial
      const prevShadow = gl.shadowMap.autoUpdate
      const prevTarget = gl.getRenderTarget()
      gl.shadowMap.autoUpdate = false
      scene.overrideMaterial = mk.mat
      camera.layers.set(DESK_LAYER)
      gl.setRenderTarget(mk.rt)
      gl.clear(true, true, false)
      const ctx = PROFILE ? gl.getContext() : null
      ctx?.finish()
      const tm = performance.now()
      gl.render(scene, camera)
      if (ctx) {
        ctx.finish()
        recordPass('desk-mask', performance.now() - tm)
      }
      gl.setRenderTarget(prevTarget)
      camera.layers.set(0)
      scene.overrideMaterial = prevOverride
      gl.shadowMap.autoUpdate = prevShadow
    }
  })

  return null
}
