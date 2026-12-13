import { useFrame, useThree } from '@react-three/fiber'
import gsap from 'gsap'
import { useEffect, useMemo, useRef } from 'react'
import {
  DepthTexture,
  MathUtils,
  MeshBasicMaterial,
  PerspectiveCamera,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type CanvasTexture,
  type Group,
  type Mesh,
  type Object3D,
  type Texture,
} from 'three'
import { QUALITY } from '../config'
import { assets, preload, setPrepProgress } from '../loading/assets'
import { countRender, mark, PROFILE, recordPass, snapshot } from '../perf/perf'
import { markIntroSeen, progressView, studio } from '../state/store'
import { homeIsIdle } from '../state/experience'
import type { DeskRig } from './desk/Desk'
import { birdShadow } from './env/Life'
import { worldTask } from './env/world'
import { buildEnvironment } from './environment'
import { fx } from './fx/Effects'
import { repaintGlyphAtlas, type AsciiCells, type IntroEffect } from './fx/IntroEffect'
import { lighting } from './Lighting'
import { finishExit, onParked, zoom } from '../gallery/controller'
import { oceanClock } from '../gallery/ocean'
import { galleryScreen, galleryView } from '../gallery/screen'

interface Pose {
  target: Vector3
  az: number
  el: number
  dist: number
  fov: number
}

const params = new URLSearchParams(location.search)
/** Graded-image brightness that matches the clay loader's glyph density at the handoff. */
const HANDOFF_EXPOSURE = 2.8
/** ?debug=scene jumps straight to the finished scene; ?cam=overview|close|sky picks a debug camera. */
const DEBUG_SCENE = params.get('debug') === 'scene'
const DEBUG_CAM = params.get('cam')
/** ?debug=ascii&p=0.5 freezes the loader at a given progress for inspection. */
const DEBUG_ASCII = params.get('debug') === 'ascii'
const DEBUG_P = parseFloat(params.get('p') ?? '1')
/** ?debug=transition&t=2.5 freezes the opening timeline at t seconds. */
const DEBUG_T = params.get('debug') === 'transition' ? parseFloat(params.get('t') ?? '0') : null
/** ?zoom=0.6 freezes the camera part-way into the screen (debug=scene). */
const DEBUG_ZOOM = params.has('zoom') ? parseFloat(params.get('zoom') ?? '0') : null
/** ?nolag: follow wall-clock time even when frames are very slow (automated checks in software GL). */
const NOLAG = params.has('nolag')

/** Layer carried by every workspace mesh so it can be rendered alone into the desk depth mask. */
export const DESK_LAYER = 2
/** Scratch layer used to upload one batch of geometry at a time during loading. */
const WARM_LAYER = 31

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
  const p: Pose = { target: new Vector3(0, 1.1, -1.0), az: 0, el: Math.atan2(0.12, 3.4), dist, fov }
  if (DEBUG_CAM === 'close') {
    p.target.set(-0.05, 0.86, -0.12)
    p.dist = 1.35
    p.el = 0.42
    p.az = 0.32
  } else if (DEBUG_CAM === 'sky') {
    p.target.y += 1.6
    p.el = Math.asin((1.22 - p.target.y) / p.dist)
  }
  return p
}

const tmp = new Vector3()

/** Camera on an orbit around the pose target, with the parallax as small orbit offsets. */
function applyPose(camera: PerspectiveCamera, p: Pose, dAz: number, dEl: number) {
  const az = p.az + dAz
  const el = p.el + dEl
  const ce = Math.cos(el)
  tmp.set(Math.sin(az) * ce, Math.sin(el), Math.cos(az) * ce).multiplyScalar(p.dist).add(p.target)
  camera.position.copy(tmp)
  camera.lookAt(p.target)
  if (Math.abs(camera.fov - p.fov) > 1e-4) {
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

/**
 * Camera square-on to the display, at the distance where the display just covers the
 * viewport (cover fit), keeping the seated field of view.
 */
function screenPose(display: Object3D, w: number, h: number, seat: Pose, aspect: number): Pose {
  display.updateWorldMatrix(true, false)
  const c = new Vector3().setFromMatrixPosition(display.matrixWorld)
  const n = new Vector3(0, 0, 1).transformDirection(display.matrixWorld)
  const tanV = Math.tan(MathUtils.degToRad(seat.fov / 2))
  const tanH = tanV * aspect
  const dist = Math.min(w / 2 / tanH, h / 2 / tanV)
  return { target: c, az: Math.atan2(n.x, n.z), el: Math.asin(n.y), dist, fov: seat.fov }
}

/** Into the screen: aim and angle settle first, then a steady dolly until the display fills the view. */
function lerpZoom(a: Pose, b: Pose, k: number, out: Pose): Pose {
  const kAim = MathUtils.smoothstep(k, 0, 0.7)
  const kAngle = MathUtils.smoothstep(k, 0, 0.8)
  out.target.lerpVectors(a.target, b.target, kAim)
  out.az = MathUtils.lerp(a.az, b.az, kAngle)
  out.el = MathUtils.lerp(a.el, b.el, kAngle)
  out.dist = Math.exp(MathUtils.lerp(Math.log(a.dist), Math.log(b.dist), k))
  out.fov = MathUtils.lerp(a.fov, b.fov, k)
  return out
}

const easeInOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)

const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3)

/** Frame-rate independent exponential approach: the same feel at 30, 60 or 144 Hz. */
const damp = (from: number, to: number, lambda: number, dt: number) => from + (to - from) * (1 - Math.exp(-lambda * dt))

type PrepStep = { label: string; run: () => void | Promise<void> | boolean }

interface Props {
  rig: DeskRig
  intro: IntroEffect
  cells: AsciiCells
  envRef: React.RefObject<Group | null>
  onAssetsReady: () => void
  envMounted: boolean
}

/**
 * Orchestrates the opening sequence:
 *   loading      ASCII of the real desk render, revealed object by object from true progress,
 *                while the scene is prepared on the GPU a little at a time
 *   materialize  cells resolve to the lit scene while the paper haze clears outward
 *   approach     camera physically flies from the overview to the seated view
 *   explore      rest state with damped pointer parallax
 * The GSAP timeline is advanced from this frame loop, so animation and rendering never drift.
 */
export function IntroDirector({ rig, intro, cells, envRef, onAssetsReady, envMounted }: Props) {
  countRender('IntroDirector')
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const size = useThree((s) => s.size)
  const aspect = size.width / Math.max(1, size.height)

  // poses are rebuilt only when the viewport's shape changes — never per frame
  const poses = useMemo(() => {
    const seat = seatedPose(aspect)
    return { over: overviewPose(aspect), seat, screen: screenPose(rig.screen.mesh, rig.screen.width, rig.screen.height, seat, aspect) }
  }, [aspect, rig])

  const state = useRef({
    started: false,
    prepared: false,
    prep: [] as PrepStep[],
    prepIndex: 0,
    prepBusy: false,
    sequence: null as gsap.core.Timeline | null,
    flight: 0,
    current: overviewPose(1),
    zoomPose: overviewPose(1),
    hover: 0,
    screenTimer: 0,
    galleryPrep: 0,
    parkFrames: 0,
    pointer: { x: 0, y: 0 },
    // two cascaded filters: the camera eases into motion instead of snapping to the cursor
    lag: { x: 0, y: 0 },
    smooth: { x: 0, y: 0 },
    parallaxWeight: 0,
    revealDoneAt: -1,
    shadowsBaked: false,
    revealing: false,
    glyphsRepainted: false,
    nextFontCheck: 0,
  })

  // depth of the workspace alone — lets the intro effect tell desk pixels from meadow pixels
  const mask = useMemo(() => {
    const rt = new WebGLRenderTarget(1, 1, { depthBuffer: true, depthTexture: new DepthTexture(1, 1) })
    return { rt, mat: new MeshBasicMaterial({ colorWrite: false }), size: new Vector2(), tiny: new WebGLRenderTarget(1, 1) }
  }, [])
  useEffect(() => {
    intro.setDeskDepth(mask.rt.depthTexture)
  }, [intro, mask])

  useEffect(() => {
    rig.root.traverse((o) => o.layers.enable(DESK_LAYER))
    // lights must see the warm-up layer so warm-up renders reuse the real programs
    scene.traverse((o) => {
      if ((o as { isLight?: boolean }).isLight) o.layers.enable(WARM_LAYER)
    })
  }, [rig, scene])

  // kick off streaming once
  useEffect(() => {
    const s = state.current
    if (s.started) return
    s.started = true
    const q = QUALITY[studio.get().quality]
    rig.setClay(true)
    lighting.sunLevel = 0.75
    lighting.envLevel = 1
    if (lighting.sun) lighting.sun.shadow.autoUpdate = false
    preload([worldTask(q)])
      .then(() => {
        mark('assets-ready')
        onAssetsReady()
      })
      .catch((err: unknown) => studio.set({ error: String(err) }))
  }, [rig, onAssetsReady])

  /**
   * GPU preparation, one step per frame while the ASCII loader plays: textures,
   * image-based light, shader programs, vertex buffers and the post stack all exist
   * before the reveal, so its first frames do no first-time work.
   */
  useEffect(() => {
    const s = state.current
    if (!envMounted || s.prep.length) return
    const textures = new Set<Texture>()
    const collect = (root: Object3D) =>
      root.traverse((o) => {
        const mats = [(o as Mesh).material, o.userData.finalMaterial].flat().filter(Boolean) as Array<Record<string, unknown>>
        for (const m of mats) for (const v of Object.values(m)) if (v && (v as Texture).isTexture) textures.add(v as Texture)
      })
    const steps: PrepStep[] = []
    steps.push({ label: 'desk/materials', run: () => rig.onTextures() })
    steps.push({
      label: 'light/meadow.hdri',
      run: () => {
        if (assets.hdriBitmap) {
          scene.environment = buildEnvironment(gl, assets.hdriBitmap)
          scene.environmentRotation.set(0, -2.1, 0)
        }
      },
    })
    steps.push({
      label: 'gpu/textures',
      run: () => {
        collect(scene)
        // a few textures per frame, largest first, keeps each upload slice short
        const list = [...textures].sort((a, b) => ((b.image as ImageBitmap)?.width ?? 0) - ((a.image as ImageBitmap)?.width ?? 0))
        for (const t of list) steps.splice(s.prepIndex + 1, 0, { label: 'gpu/textures', run: () => gl.initTexture(t) })
      },
    })
    steps.push({
      label: 'gpu/shaders',
      run: async () => {
        mark('compile-start')
        try {
          await gl.compileAsync(scene, camera)
          await gl.compileAsync(rig.warmup, camera, scene)
        } catch {
          /* compile is an optimisation only */
        }
        mark('compile-end')
      },
    })
    // upload vertex buffers batch by batch: render each into a 1×1 target on a scratch layer
    const env = envRef.current
    const batches: Object3D[][] = []
    if (env) for (const child of env.children) batches.push(child.children.length ? [...child.children] : [child])
    for (const batch of batches) {
      for (let i = 0; i < batch.length; i += 24) {
        const slice = batch.slice(i, i + 24)
        steps.push({ label: 'gpu/geometry', run: () => warmRender(slice) })
      }
    }
    steps.push({
      label: 'gpu/workspace',
      run: () =>
        withAllItems(() => {
          rig.setClay(false)
          warmRender([rig.root])
          rig.setClay(true)
        }),
    })
    steps.push({ label: 'gpu/mask', run: () => withAllItems(renderDeskMask) })
    steps.push({ label: 'gpu/post', run: () => void (fx.warmComposer = true) })
    s.prep = steps
    s.prepIndex = 0
  }, [envMounted])

  const warmRender = (objects: Object3D[]) => {
    const env = envRef.current
    const culled: Object3D[] = []
    for (const o of objects)
      o.traverse((c) => {
        c.layers.enable(WARM_LAYER)
        if (c.frustumCulled) {
          c.frustumCulled = false
          culled.push(c)
        }
      })
    const wasVisible = env?.visible ?? false
    if (env) env.visible = true
    const prevTarget = gl.getRenderTarget()
    camera.layers.set(WARM_LAYER)
    gl.setRenderTarget(mask.tiny)
    gl.render(scene, camera)
    gl.setRenderTarget(prevTarget)
    camera.layers.set(0)
    if (env) env.visible = wasVisible
    for (const o of objects) o.traverse((c) => c.layers.disable(WARM_LAYER))
    for (const c of culled) c.frustumCulled = true
  }

  /** Depth of the workspace alone, so the reveal can tell desk pixels from meadow pixels. */
  const renderDeskMask = () => {
    gl.getDrawingBufferSize(mask.size)
    if (mask.rt.width !== mask.size.x || mask.rt.height !== mask.size.y) mask.rt.setSize(mask.size.x, mask.size.y)
    if (fx.cellPass) fx.cellPass.deskDepth = mask.rt.depthTexture
    const prevOverride = scene.overrideMaterial
    const prevShadow = gl.shadowMap.autoUpdate
    const prevTarget = gl.getRenderTarget()
    gl.shadowMap.autoUpdate = false
    scene.overrideMaterial = mask.mat
    camera.layers.set(DESK_LAYER)
    gl.setRenderTarget(mask.rt)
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

  /** Run `fn` with every workspace object visible (warm-up renders skip hidden objects). */
  const withAllItems = (fn: () => void) => {
    const was = rig.items.map((it) => it.object.visible)
    rig.items.forEach((it) => (it.object.visible = true))
    fn()
    rig.items.forEach((it, i) => (it.object.visible = was[i]))
  }

  /**
   * Render the final shadow maps (whole workspace, meadow included) without drawing
   * anything to the screen. Done during the still 100% hold so the reveal's first
   * frame does not pay for it.
   */
  const bakeShadows = () =>
    withAllItems(() => {
      const env = envRef.current
      const was = env?.visible ?? false
      if (env) env.visible = true
      rig.setClay(false)
      if (lighting.sun) lighting.sun.shadow.needsUpdate = true
      rig.lamp.shadow.needsUpdate = true
      const prevTarget = gl.getRenderTarget()
      camera.layers.set(WARM_LAYER) // nothing is on this layer but lights: only the shadow maps render
      gl.setRenderTarget(mask.tiny)
      gl.render(scene, camera)
      gl.setRenderTarget(prevTarget)
      camera.layers.set(0)
      rig.setClay(true)
      if (env) env.visible = was
    })

  // pointer → parallax target only; the camera is moved in the frame loop
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      state.current.pointer.x = (e.clientX / window.innerWidth) * 2 - 1
      state.current.pointer.y = (e.clientY / window.innerHeight) * 2 - 1
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => window.removeEventListener('pointermove', onMove)
  }, [])

  // skip intro: jump the timeline to its end (the reveal itself starts as soon as loading allows)
  useEffect(() => {
    const unsubscribe = studio.subscribe(() => {
      const st = studio.get()
      const s = state.current
      if (st.skipRequested && s.sequence) s.sequence.time(s.sequence.duration())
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
    // shadow maps were baked during the hold (bakeShadows); nothing to re-render here
    studio.set({ phase: 'materialize' })

    const u = { match: 1, colorize: 0, dissolve: 0, hazeLog: Math.log(0.05), haze: 1, sun: 0.75, env: 1, flight: 0 }
    const hazeEnd = Math.log(60000)
    const push = () => {
      cells.exposure = MathUtils.lerp(1, HANDOFF_EXPOSURE, u.match)
      intro.set('uColorize', u.colorize)
      intro.set('uDissolve', u.dissolve)
      intro.set('uHazeRadius', Math.exp(u.hazeLog))
      intro.set('uHazeAmount', u.haze)
      lighting.sunLevel = u.sun
      lighting.envLevel = u.env
      s.flight = u.flight
    }
    // paused: advanced by the frame loop below with the same delta the renderer uses
    const tl = gsap.timeline({
      paused: true,
      defaults: { ease: 'none' },
      onUpdate: push,
      onComplete: () => {
        intro.set('uAscii', 0)
        intro.set('uHazeAmount', 0)
        fx.retireIntro()
        studio.set({ phase: 'explore' })
        markIntroSeen()
        mark('explore')
        snapshot('programs@explore', gl.info.programs?.length ?? 0)
      },
    })
    const k = short ? 0.45 : 1
    tl.to(u, { match: 0, duration: 1.1 * k, ease: 'sine.inOut' }, 0)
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
    push()
    if (DEBUG_T !== null) tl.time(DEBUG_T)
    else if (st.skipRequested) tl.time(tl.duration())
  }

  useFrame((frame, rawDelta) => {
    const s = state.current
    const st = studio.get()
    const now = frame.clock.elapsedTime
    // Cap the intro and pointer damping separately from the camera's travel clock.
    const dt = NOLAG ? rawDelta : Math.min(rawDelta, 1 / 30)
    const travelDt = NOLAG ? rawDelta : Math.min(rawDelta, 0.1)
    cells.material.uniforms.uTime.value = now

    if (!s.glyphsRepainted && now > s.nextFontCheck) {
      s.nextFontCheck = now + 0.25
      if (document.fonts.check('500 62px "DM Mono"')) {
        repaintGlyphAtlas(intro.uniforms.get('uGlyphs')!.value as CanvasTexture)
        s.glyphsRepainted = true
      }
    }

    // GPU preparation: one step per frame (async steps hold the queue until they settle)
    if (st.phase === 'loading' && !s.prepared && s.prep.length && !s.prepBusy) {
      const step = s.prep[s.prepIndex]
      if (step) {
        const t0 = performance.now()
        const r = step.run()
        recordPass(`prep ${step.label}`, performance.now() - t0)
        s.prepIndex++
        setPrepProgress(s.prepIndex / s.prep.length, step.label)
        if (r instanceof Promise) {
          s.prepBusy = true
          r.finally(() => (s.prepBusy = false))
        }
      } else {
        s.prepared = true
        setPrepProgress(1, 'scene/ready')
        mark('prepared')
        snapshot('programs@prepared', gl.info.programs?.length ?? 0)
      }
    }

    if (st.phase === 'loading') {
      // displayed progress eases toward — and never passes — the real progress
      const minDuration = st.shortIntro || st.skipRequested || DEBUG_T !== null ? 0.05 : 3.4
      let next = Math.min(st.progress, progressView.display + (NOLAG ? rawDelta : Math.min(rawDelta, 0.1)) / minDuration)
      if (DEBUG_ASCII) next = Math.min(st.progress, DEBUG_P)
      progressView.display = next
      cells.material.uniforms.uProgress.value = next

      let allDone = true
      let changed = false
      for (const item of rig.items) {
        if (item.started === null && next >= item.at) {
          item.started = now
          changed = true
        }
        const f = item.started === null ? 0 : DEBUG_ASCII || DEBUG_T !== null ? 1 : Math.min(1, (now - item.started) / (st.skipRequested ? 0.2 : item.duration))
        item.object.visible = item.started !== null
        item.cut.value = item.minY + (item.maxY - item.minY) * easeOutCubic(f)
        if (f < 1) allDone = false
      }
      // shadow maps only re-render when an object appears
      if (changed) {
        if (lighting.sun) lighting.sun.shadow.needsUpdate = true
        rig.lamp.shadow.needsUpdate = true
      }
      if (allDone && s.revealDoneAt < 0 && next >= 1) s.revealDoneAt = now
      if (s.revealDoneAt > 0 && s.prepared && !s.shadowsBaked && !DEBUG_SCENE) {
        bakeShadows()
        s.shadowsBaked = true
      }
      const hold = st.shortIntro || st.skipRequested ? 0.1 : 0.6
      if ((DEBUG_SCENE || st.restoring) && s.prepared) {
        rig.setClay(false)
        rig.items.forEach((it) => (it.object.visible = true))
        if (envRef.current) envRef.current.visible = true
        intro.set('uAscii', 0)
        intro.set('uHazeAmount', 0)
        fx.retireIntro()
        lighting.sunLevel = 1
        if (lighting.sun) lighting.sun.shadow.needsUpdate = true
        s.flight = DEBUG_CAM === 'overview' ? 0 : 1
        if (st.restoring) {
          // opened at #work: the scene settles inside the screen, behind the gallery
          zoom.p = 1
          markIntroSeen()
        }
        studio.set({ phase: 'explore' })
      } else if (!DEBUG_ASCII && s.prepared && s.shadowsBaked && s.revealDoneAt > 0 && now - s.revealDoneAt > hold) startSequence()
    } else if (s.sequence && DEBUG_T === null && s.sequence.time() < s.sequence.duration()) {
      s.sequence.time(s.sequence.time() + dt)
    }

    // the sun's shadow map is static except while the birds' shadows cross the desk
    if (lighting.sun && birdShadow.active) lighting.sun.shadow.needsUpdate = true

    // ---- the computer: entering and leaving the screen ------------------------------------
    // reduced motion: no camera flight; the page simply crossfades with the homepage
    const v = st.view
    const still = st.reducedMotion
    if (v === 'entering') {
      zoom.p = still ? 0 : Math.min(1, zoom.p + travelDt / zoom.enterS)
      if (still || zoom.p >= 1) studio.set({ view: 'revealing' })
    } else if (v === 'leaving') {
      zoom.p = still ? 0 : 1
      // two rendered frames under the page, then it may fade out over them
      if (++zoom.frames >= 2) {
        zoom.hold = still ? 0.22 : 0.3
        studio.set({ view: 'exiting' })
      }
    } else if (v === 'exiting') {
      if (zoom.hold > 0) zoom.hold -= rawDelta
      else {
        zoom.p = still ? 0 : Math.max(0, zoom.p - travelDt / zoom.exitS)
        if (zoom.p <= 0) finishExit()
      }
    } else if (v === 'revealing' || v === 'gallery') zoom.p = still ? 0 : 1
    if (v === 'gallery' && !st.parked && st.phase === 'explore' && ++s.parkFrames > 3) onParked()
    if (DEBUG_ZOOM !== null && st.phase === 'explore' && v === 'scene') {
      if (s.galleryPrep !== 2) {
        s.galleryPrep = 2
        galleryScreen.loadCovers().then(() => {
          rig.screen.material.emissiveMap = galleryScreen.draw('hi', oceanClock.hold(), galleryView.scroll)
        })
      }
      zoom.p = DEBUG_ZOOM
    }

    // the display: a live picture on the homepage (5 fps is plenty for a slow ocean)
    if (v === 'scene' && st.phase !== 'loading' && st.book === 'closed' && st.resume === 'closed' && !st.contact && DEBUG_ZOOM === null) {
      s.screenTimer -= rawDelta
      if (s.screenTimer <= 0) {
        s.screenTimer = 0.2
        galleryScreen.draw('lo', oceanClock.now(), galleryView.scroll)
      }
      s.hover = damp(s.hover, st.hoverComputer ? 1 : 0, 10, dt)
      rig.screen.material.emissiveIntensity = 0.8 + 0.07 * s.hover
    }
    // once at rest: decode the covers and upload the hand-off picture before anyone clicks
    if (st.phase === 'explore' && s.galleryPrep === 0) {
      s.galleryPrep = 1
      galleryScreen.loadCovers().then(() => {
        const idle = (fn: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 800 }) : setTimeout(fn, 50))
        idle(() => {
          galleryScreen.draw('hi', oceanClock.now(), galleryView.scroll)
          idle(() => gl.initTexture(galleryScreen.texHi))
        })
      })
    }

    // camera: cached poses, flight from the timeline, the zoom, parallax from the pointer
    const over = st.shortIntro || st.reducedMotion ? poses.seat : poses.over
    let pose = lerpPose(over, poses.seat, s.flight, s.current)
    const kz = easeInOutCubic(zoom.p)
    if (zoom.p > 0) pose = lerpZoom(pose, poses.screen, kz, s.zoomPose)
    const exploring = homeIsIdle(st) && !st.reducedMotion && !DEBUG_SCENE
    // the contact panel opens over the scene as it is: the camera holds exactly where it was
    if (!st.contact) {
      // parallax eases out as the camera starts moving in, and back in once it has returned
      s.parallaxWeight = exploring ? Math.min(1, s.parallaxWeight + dt / 1.4) : Math.max(0, s.parallaxWeight - dt / 0.3)
      s.lag.x = damp(s.lag.x, s.pointer.x, 9, dt)
      s.lag.y = damp(s.lag.y, s.pointer.y, 9, dt)
      s.smooth.x = damp(s.smooth.x, s.lag.x, 7, dt)
      s.smooth.y = damp(s.smooth.y, s.lag.y, 7, dt)
    }
    const w = MathUtils.smootherstep(s.parallaxWeight, 0, 1)
    applyPose(camera, pose, s.smooth.x * 0.05 * w, -s.smooth.y * 0.022 * w)
    camera.updateMatrixWorld()
    intro.syncCamera(camera)

    // near the screen, show its picture exactly as the page will (see ScreenComposite)
    if (fx.screen) {
      const blend = zoom.p > 0 ? MathUtils.smoothstep(kz, 0.6, 0.93) : 0
      fx.screen.blend = blend
      const map = rig.screen.material.emissiveMap
      if (blend > 0 && map) fx.screen.track(camera, rig.screen.mesh, rig.screen.width, rig.screen.height, map)
    }

    // workspace-only depth pass while the reveal is on screen
    if (st.phase !== 'loading' && fx.introPass?.enabled && intro.get('uAscii') > 0) renderDeskMask()
  })

  return null
}
