import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { KawaseBlurPass, KernelSize } from 'postprocessing'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import {
  Box3,
  Color,
  Group,
  HalfFloatType,
  MathUtils,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Quaternion,
  Raycaster,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type Object3D,
  type PerspectiveCamera,
} from 'three'
import { DESK, PAPER_HEX } from '../config'
import { lighting } from '../scene/Lighting'
import { fx } from '../scene/fx/Effects'
import { seatedPose } from '../scene/IntroDirector'
import type { DeskRig } from '../scene/desk/Desk'
import { studio } from '../state/store'
import { hoverHint } from '../ui/Overlay'
import { bookCommands, bookRequest, bookUI, canOpenBook, finishClose, readPosition, requestOpen, savePosition } from './controller'
import { bookLink } from './deskBook'
import { BOARD_H, BOARD_W, BOOK } from './spec'

type Engine = typeof import('./engine')
type Reader = InstanceType<Engine['Reader']>

let enginePromise: Promise<Engine> | null = null
/** The reading engine is fetched the first time it might be needed, not with the site. */
export function loadEngine(): Promise<Engine> {
  if (!enginePromise) enginePromise = import('./engine')
  return enginePromise
}

const TOP = DESK.height
/** Where the open book is held: in front of the row, above the desk. */
const HOLD = new Vector3(-0.5, TOP + 0.3, 0.14)
/** The book leans back from upright; the view looks down onto it a little less steeply. */
const BOOK_TILT = MathUtils.degToRad(40)
const VIEW_DOWN = MathUtils.degToRad(20)
/** Out of the row towards the visitor, spine first, the way a book is taken from a shelf. */
const PULL = 0.2
/** The book's place in its slot (see createDeskBook). */
const ROW_Z = 0.085 - BOOK.hinge - 0.0003

/** Opening timeline (seconds); closing plays it backwards, a little faster. */
const T = {
  cam: [0, 1.75] as const,
  pull: [0.05, 0.8] as const,
  travel: [0.55, 1.75] as const,
  capture: 1.75,
  blur: [1.75, 2.75] as const,
  cover: [1.85, 2.85] as const,
  end: 2.95,
}
const CLOSE_SPEED = T.end / 2.45
/** Even light on the open pages, on top of the scene's own (see Reader.setFill). */
const FILL = 0.35

const easeInOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
const easeInOutSine = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * x)
const span = (t: number, [a, b]: readonly [number, number]) => MathUtils.clamp((t - a) / (b - a), 0, 1)
const damp = (from: number, to: number, lambda: number, dt: number) => from + (to - from) * (1 - Math.exp(-lambda * dt))

/** The captured scene behind the book: sharp at first, defocusing as the book opens. */
function createBackdrop() {
  const material = new ShaderMaterial({
    name: 'book-backdrop',
    uniforms: {
      tSharp: { value: null },
      tSoft: { value: null },
      tSofter: { value: null },
      uBlur: { value: 0 },
      uPaper: { value: new Color(PAPER_HEX) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.9999, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tSharp;
      uniform sampler2D tSoft;
      uniform sampler2D tSofter;
      uniform float uBlur;
      uniform vec3 uPaper;
      varying vec2 vUv;
      void main() {
        vec3 c = texture2D(tSharp, vUv).rgb;
        c = mix(c, texture2D(tSoft, vUv).rgb, smoothstep(0.0, 1.0, uBlur));
        c = mix(c, texture2D(tSofter, vUv).rgb, smoothstep(1.0, 2.0, uBlur));
        // a little quieter and lighter, so the page holds the eye
        float k = 0.1 * clamp(uBlur * 0.5, 0.0, 1.0);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(c, vec3(l), k);
        c = mix(c, uPaper * 0.9, k);
        gl_FragColor = vec4(c, 1.0);
      }`,
    depthTest: false,
    depthWrite: false,
  })
  const mesh = new Mesh(new PlaneGeometry(2, 2), material)
  mesh.name = 'book-backdrop'
  mesh.frustumCulled = false
  mesh.renderOrder = -1000
  mesh.visible = false
  return mesh
}

interface Pose {
  pos: Vector3
  quat: Quaternion
  fov: number
}

const pose = (): Pose => ({ pos: new Vector3(), quat: new Quaternion(), fov: 30 })

/** The seated homepage camera, without pointer parallax (see IntroDirector's applyPose). */
function homePose(aspect: number, out: Pose): Pose {
  const p = seatedPose(aspect)
  const ce = Math.cos(p.el)
  out.pos.set(Math.sin(p.az) * ce, Math.sin(p.el), Math.cos(p.az) * ce).multiplyScalar(p.dist).add(p.target)
  const m = new Matrix4().lookAt(out.pos, p.target, new Vector3(0, 1, 0))
  out.quat.setFromRotationMatrix(m)
  out.fov = p.fov
  return out
}

/** Width (px) a page would have in a two-page spread on this viewport. */
const spreadPagePx = (w: number, h: number) => Math.min(0.87 * w, Math.max(120, h - 200) * ((2 * BOARD_W) / BOARD_H)) / 2

/**
 * Phones (and tablets held upright) read one page at a time: below about 400 px a page in
 * a spread is too small to read, so the page is shown on its own instead of shrinking.
 */
const isSingle = (w: number, h: number) => spreadPagePx(w, h) < 400

/** Type scale for the printed pages: body text stays at least ~14 px on screen. */
function typeScaleFor(w: number, h: number, single: boolean) {
  const page = single ? Math.min(0.92 * w, Math.max(120, h - 160) * (BOARD_W / BOARD_H)) : spreadPagePx(w, h)
  const ts = 520 / page
  return ts > 1.32 ? 1.45 : ts > 1.1 ? 1.2 : 1
}

/** Camera for reading: the spread (or page) fills most of the width, clear of the controls. */
function readPose(w: number, h: number, single: boolean, out: Pose): Pose {
  const aspect = w / h
  const fov = single ? 38 : 30
  const tanV = Math.tan(MathUtils.degToRad(fov / 2))
  const tanH = tanV * aspect
  const wide = single ? BOARD_W * 1.02 : BOARD_W * 2
  const shareW = single ? 0.92 : 0.87
  const reserved = single ? 160 : 200 // px kept for the back button and the page controls
  const px = Math.min(shareW * w, Math.max(120, h - reserved) * (wide / BOARD_H))
  const dist = (wide / (2 * tanH)) * (w / px)
  const dir = new Vector3(0, Math.sin(VIEW_DOWN), Math.cos(VIEW_DOWN))
  out.pos.copy(HOLD).addScaledVector(dir, dist)
  // aim a little below the book, so it sits clear of the controls at the foot of the screen
  const aim = HOLD.clone()
  aim.y -= 0.012 * (dist / 0.55)
  out.quat.setFromRotationMatrix(new Matrix4().lookAt(out.pos, aim, new Vector3(0, 1, 0)))
  out.fov = fov
  return out
}

/** Orientation of the book while it is read: leaning back, its cover towards the camera. */
const READ_QUAT = new Quaternion().setFromRotationMatrix(
  new Matrix4().makeBasis(new Vector3(1, 0, 0), new Vector3(0, Math.cos(BOOK_TILT), -Math.sin(BOOK_TILT)), new Vector3(0, Math.sin(BOOK_TILT), Math.cos(BOOK_TILT))),
)
const X_AXIS = new Vector3(1, 0, 0).applyQuaternion(READ_QUAT)

const HINT = 'Beyond the Screen'

/** CopyPass keeps its target public at runtime; its type declarations only expose the texture. */
const copyTarget = (pass: object) => (pass as { renderTarget: WebGLRenderTarget }).renderTarget

let hoverEngineWarm = false
function setHover(on: boolean) {
  if (studio.get().hoverBook === on) return
  studio.set({ hoverBook: on })
  document.body.style.cursor = on ? 'pointer' : ''
  if (on && !hoverEngineWarm) {
    hoverEngineWarm = true
    void loadEngine()
  }
}

/**
 * "Beyond the Screen": the leaning book at the end of the row. Hovering lifts it a few
 * millimetres; a click takes it out of the row and opens it in front of the camera, where
 * its pages turn under the pointer. The scene behind is captured once and defocused, so
 * while reading only the book is drawn, and only when something moves.
 */
export function BookStage({ rig, envRef }: { rig: DeskRig; envRef: RefObject<Group | null> }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const invalidate = useThree((s) => s.invalidate)
  const size = useThree((s) => s.size)

  const desk = bookLink.desk!
  const hotspot = useMemo(() => {
    rig.root.updateWorldMatrix(true, true)
    const box = new Box3().setFromObject(desk.slot)
    box.expandByScalar(0.008)
    return { center: box.getCenter(new Vector3()), size: box.getSize(new Vector3()) }
  }, [rig, desk])

  const s = useRef({
    mode: 'idle' as 'idle' | 'open' | 'read' | 'close',
    t: 0,
    hover: 0,
    start: pose(),
    read: pose(),
    home: pose(),
    rowPos: new Vector3(),
    rowQuat: new Quaternion(),
    uprightPos: new Vector3(),
    uprightQuat: new Quaternion(),
    reader: null as Reader | null,
    loading: false,
    captured: false,
    recapture: false,
    single: false,
    backdrop: null as Mesh | null,
    blurA: null as KawaseBlurPass | null,
    blurB: null as KawaseBlurPass | null,
    rtA: null as WebGLRenderTarget | null,
    rtB: null as WebGLRenderTarget | null,
    hidden: [] as Object3D[],
    settleWait: 0,
    uiKey: '',
    veilUntil: 0,
    pointer: new Vector2(),
    ray: new Raycaster(),
    dragging: false,
  })

  // ---------------------------------------------------------------- hover and click

  useEffect(() => {
    const unsubscribe = studio.subscribe(() => {
      const st = studio.get()
      if (st.view !== 'scene' || st.book !== 'closed') setHover(false)
    })
    return () => {
      unsubscribe()
      setHover(false)
    }
  }, [])

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    const ok = canOpenBook()
    setHover(ok)
    if (ok) hoverHint.move(e.nativeEvent.clientX, e.nativeEvent.clientY, HINT)
  }
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (!canOpenBook()) return
    setHover(false)
    requestOpen()
  }

  // ---------------------------------------------------------------- reading input

  useEffect(() => {
    const el = gl.domElement
    const st = s.current
    const pick = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      st.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      st.ray.setFromCamera(st.pointer, camera)
      desk.book.updateWorldMatrix(true, false)
      return st.reader?.pick(st.ray.ray) ?? null
    }
    const pagePixels = () => el.clientWidth * (st.single ? 0.92 : 0.87 / 2)
    const reading = () => st.mode === 'read' && st.reader
    const down = (e: PointerEvent) => {
      if (!reading() || (e.pointerType === 'mouse' && e.button !== 0)) return
      if (st.reader!.pointerDown(pick(e), e.clientX, e.clientY)) {
        st.dragging = true
        el.setPointerCapture(e.pointerId)
        e.preventDefault()
      }
      invalidate()
    }
    const move = (e: PointerEvent) => {
      if (!reading()) return
      const p = pick(e)
      st.reader!.pointerMove(p, e.clientX, e.clientY, pagePixels())
      if (e.pointerType === 'mouse') st.reader!.hover(p)
      el.style.cursor = st.reader!.cursorAt(p)
      invalidate()
    }
    const up = (e: PointerEvent) => {
      if (!st.reader || !st.dragging) return
      st.dragging = false
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
      st.reader.pointerUp(e.clientX, e.clientY)
      invalidate()
    }
    const leave = () => {
      if (!reading() || st.dragging) return
      st.reader!.hover(null)
      el.style.cursor = ''
      invalidate()
    }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('pointerleave', leave)
    bookCommands.next = () => {
      st.reader?.next()
      invalidate()
    }
    bookCommands.prev = () => {
      st.reader?.prev()
      invalidate()
    }
    bookCommands.goTo = (n: number) => {
      st.reader?.goTo(n)
      invalidate()
    }
    return () => {
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      el.removeEventListener('pointerleave', leave)
    }
  }, [gl, camera, desk, invalidate])

  // a new viewport while reading: frame the book again and re-take the picture behind it
  useEffect(() => {
    const st = s.current
    if (st.mode === 'idle') return
    const single = isSingle(size.width, size.height)
    if (st.reader && single !== st.single) {
      st.single = single
      st.reader.setSingle(single)
    }
    st.reader?.setTypeScale(typeScaleFor(size.width, size.height, single))
    readPose(size.width, size.height, st.single, st.read)
    if (st.captured) st.recapture = true
    invalidate()
  }, [size, invalidate])

  useEffect(() => () => dispose(), []) // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------- helpers

  const setDeskVisible = (on: boolean) => {
    const st = s.current
    if (!on) {
      st.hidden = [rig.root as Object3D, envRef.current as Object3D | null].filter((o): o is Object3D => !!o && o.visible)
      st.hidden.forEach((o) => (o.visible = false))
    } else {
      st.hidden.forEach((o) => (o.visible = true))
      st.hidden = []
    }
  }

  /** Render the scene once without the book, into the backdrop's sharp and blurred pictures. */
  const capture = () => {
    const st = s.current
    const composer = fx.composer
    const copy = fx.capture
    if (!composer || !copy) return false
    if (!st.backdrop) {
      st.backdrop = createBackdrop()
      scene.add(st.backdrop)
      st.blurA = new KawaseBlurPass({ kernelSize: KernelSize.MEDIUM, resolutionScale: 0.5 })
      st.blurB = new KawaseBlurPass({ kernelSize: KernelSize.HUGE, resolutionScale: 0.25 })
      for (const b of [st.blurA, st.blurB]) b.initialize(gl, false, HalfFloatType)
      const opts = { type: HalfFloatType, depthBuffer: false, stencilBuffer: false }
      st.rtA = new WebGLRenderTarget(1, 1, opts)
      st.rtB = new WebGLRenderTarget(1, 1, opts)
    }
    const target = copyTarget(copy)
    const w = target.width
    const h = target.height
    const book = desk.book
    const was = st.hidden.length > 0
    if (was) setDeskVisible(true)
    st.backdrop.visible = false
    book.visible = false
    copy.enabled = true
    composer.render(0)
    copy.enabled = false
    book.visible = true
    for (const [b, rt, scale] of [
      [st.blurA!, st.rtA!, 0.5],
      [st.blurB!, st.rtB!, 0.25],
    ] as const) {
      b.setSize(w, h)
      rt.setSize(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)))
      b.render(gl, target, rt)
    }
    const u = (st.backdrop.material as ShaderMaterial).uniforms
    u.tSharp.value = target.texture
    u.tSoft.value = st.rtA!.texture
    u.tSofter.value = st.rtB!.texture
    st.backdrop.visible = true
    setDeskVisible(false)
    if (fx.ao) fx.ao.enabled = false
    st.captured = true
    st.recapture = false
    return true
  }

  /** Back to the live scene behind the book. */
  const release = () => {
    const st = s.current
    if (!st.captured) return
    setDeskVisible(true)
    if (st.backdrop) st.backdrop.visible = false
    if (fx.ao) fx.ao.enabled = true
    st.captured = false
  }

  function dispose() {
    const st = s.current
    release()
    if (st.backdrop) {
      scene.remove(st.backdrop)
      st.backdrop.geometry.dispose()
      ;(st.backdrop.material as ShaderMaterial).dispose()
      st.backdrop = null
    }
    st.blurA?.dispose()
    st.blurB?.dispose()
    st.rtA?.dispose()
    st.rtB?.dispose()
    st.blurA = st.blurB = null
    st.rtA = st.rtB = null
    if (fx.capture) copyTarget(fx.capture).dispose()
    if (st.reader) {
      st.reader.detach()
      st.reader = null
    }
  }

  /** Where the book sits in its row (with a given lean and hover lift), and upright above it. */
  const measureRow = (lean: number, lift: number) => {
    const st = s.current
    const probe = new Group()
    probe.position.set(-BOOK.blockT / 2, BOARD_H / 2, ROW_Z)
    probe.rotation.set(0, Math.PI / 2, 0)
    desk.slot.add(probe)
    desk.slot.rotation.z = lean
    desk.slot.position.y = lift
    desk.slot.updateWorldMatrix(true, true)
    probe.getWorldPosition(st.rowPos)
    probe.getWorldQuaternion(st.rowQuat)
    desk.slot.rotation.z = 0
    desk.slot.updateWorldMatrix(true, true)
    probe.getWorldPosition(st.uprightPos)
    probe.getWorldQuaternion(st.uprightQuat)
    st.uprightPos.z += PULL
    st.uprightPos.y += 0.012
    desk.slot.rotation.z = lean
    desk.slot.updateWorldMatrix(true, true)
    desk.slot.remove(probe)
  }

  const startOpen = () => {
    const st = s.current
    bookRequest.open = false
    st.start.pos.copy(camera.position)
    st.start.quat.copy(camera.quaternion)
    st.start.fov = camera.fov
    st.single = isSingle(size.width, size.height)
    readPose(size.width, size.height, st.single, st.read)
    measureRow(desk.slot.rotation.z, desk.slot.position.y)
    // the book leaves the desk's hierarchy (which is hidden while reading)
    scene.attach(desk.book)
    st.mode = 'open'
    st.t = 0
    bookUI.set({ visible: false, veil: studio.get().reducedMotion })
    if (studio.get().reducedMotion) st.veilUntil = performance.now() + 240
    if (!st.reader && !st.loading) {
      st.loading = true
      void loadEngine().then((engine) => {
        st.loading = false
        if (st.mode !== 'open' && st.mode !== 'read') return
        const reader = new engine.Reader({
          desk,
          paperNormal: bookLink.paperNormal,
          renderer: gl,
          tier: studio.get().quality,
          reducedMotion: studio.get().reducedMotion,
          typeScale: typeScaleFor(size.width, size.height, st.single),
          onChange: () => invalidate(),
        })
        reader.attach(readPosition(), st.single)
        st.reader = reader
        // build the page shaders off the main thread where the browser can
        void gl.compileAsync(desk.book, camera, scene).catch(() => undefined)
      })
    }
  }

  const startClose = () => {
    const st = s.current
    bookRequest.close = false
    st.mode = 'close'
    bookUI.set({ visible: false, veil: studio.get().reducedMotion })
    if (studio.get().reducedMotion) st.veilUntil = performance.now() + 240
    st.settleWait = 0.7
    st.reader?.settle()
    homePose(size.width / size.height, st.home)
    // the book goes back to its resting place in the row, whatever the pointer did before
    measureRow(desk.rest.lean, 0)
  }

  /** Put the book back in its row exactly as it was built. */
  const reshelve = () => {
    desk.slot.add(desk.book)
    desk.book.position.set(-BOOK.blockT / 2, BOARD_H / 2, ROW_Z)
    desk.book.rotation.set(0, Math.PI / 2, 0)
    desk.book.updateMatrixWorld(true)
  }

  // ---------------------------------------------------------------- frame

  const tmpPos = new Vector3()
  const tmpQuat = new Quaternion()

  useFrame((_, rawDelta) => {
    const st = s.current
    const now = studio.get()
    const dt = Math.min(rawDelta, 1 / 30)
    const shadows = () => {
      if (lighting.sun) lighting.sun.shadow.needsUpdate = true
      rig.lamp.shadow.needsUpdate = true
    }

    if (bookRequest.open && st.mode === 'idle') startOpen()
    if (bookRequest.close && (st.mode === 'open' || st.mode === 'read')) startClose()

    // hover: the book rises a few millimetres and straightens a little in its row
    if (st.mode === 'idle') {
      const target = now.hoverBook && !now.reducedMotion ? 1 : 0
      if (Math.abs(target - st.hover) > 1e-4) {
        st.hover = damp(st.hover, target, 9, dt)
        if (Math.abs(target - st.hover) < 1e-4) st.hover = target
        desk.slot.position.y = 0.005 * st.hover
        desk.slot.rotation.z = MathUtils.lerp(desk.rest.lean, desk.rest.lean + 0.03, st.hover)
        shadows()
      }
      return
    }

    const reader = st.reader
    const reduced = now.reducedMotion
    if (reduced && performance.now() < st.veilUntil) return

    if (st.mode === 'open') {
      // the cover waits for the engine (already fetched on hover, normally)
      const limit = reader ? T.end : T.cover[0]
      st.t = reduced ? limit : Math.min(limit, st.t + dt)
      if (st.t >= T.end) {
        st.mode = 'read'
        studio.set({ book: 'reading' })
        bookUI.set({ visible: true, veil: false })
      }
    } else if (st.mode === 'close') {
      // finish (or cancel) a turn in progress before the book closes
      if (reader?.busy && st.settleWait > 0) {
        st.settleWait -= dt
      } else {
        st.t = reduced ? 0 : Math.max(0, st.t - dt * CLOSE_SPEED)
      }
    }

    const t = st.t
    // ---- camera
    const kc = easeInOutCubic(span(t, T.cam))
    const from = st.mode === 'close' ? st.home : st.start
    if (st.mode === 'close' && t < T.cam[1]) {
      camera.position.lerpVectors(from.pos, st.read.pos, kc)
      camera.quaternion.slerpQuaternions(from.quat, st.read.quat, kc)
    } else if (st.mode === 'open' && t < T.cam[1]) {
      camera.position.lerpVectors(from.pos, st.read.pos, kc)
      camera.quaternion.slerpQuaternions(from.quat, st.read.quat, kc)
    } else {
      camera.position.copy(st.read.pos)
      camera.quaternion.copy(st.read.quat)
    }
    const fov = MathUtils.lerp(from.fov, st.read.fov, kc)
    if (Math.abs(camera.fov - fov) > 1e-4) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    camera.updateMatrixWorld()

    // ---- the book: out of the row, upright, over to the reading position, open
    const book = desk.book
    const k1 = easeInOutSine(span(t, T.pull))
    const k2 = easeInOutCubic(span(t, T.travel))
    const kOpen = easeInOutSine(span(t, T.cover))
    const pan = reader ? reader.pan : 0
    const offset = MathUtils.lerp(-BOOK.pageW / 2, pan, kOpen)
    const held = tmpPos.copy(HOLD).addScaledVector(X_AXIS, offset)
    book.position.lerpVectors(st.rowPos, st.uprightPos, k1)
    book.position.lerp(held, k2)
    book.position.y += Math.sin(Math.PI * k2) * 0.05
    tmpQuat.slerpQuaternions(st.rowQuat, st.uprightQuat, k1)
    book.quaternion.slerpQuaternions(tmpQuat, READ_QUAT, k2)
    book.updateMatrixWorld(true)
    if (t < T.travel[1] + 0.05) shadows()
    if (reader) {
      reader.setOpen(kOpen)
      reader.setFill(FILL * kOpen)
    }

    // ---- the scene behind: live while the camera moves, then a still, defocused picture
    if (t >= T.capture && (!st.captured || st.recapture)) capture()
    else if (t < T.capture && st.captured) release()
    if (st.backdrop && st.captured) {
      ;(st.backdrop.material as ShaderMaterial).uniforms.uBlur.value = 2 * easeInOutSine(span(t, T.blur))
    }

    // ---- pages
    let moving = st.mode !== 'read'
    if (reader) {
      if (reader.update(rawDelta)) moving = true
      const ui = reader.state
      const key = `${ui.spread}|${ui.page}|${ui.single}|${ui.canNext}|${ui.canPrev}`
      if (key !== st.uiKey) {
        st.uiKey = key
        bookUI.set({ spread: ui.spread, spreads: ui.spreads, page: ui.page, pages: ui.pages, single: ui.single, canNext: ui.canNext, canPrev: ui.canPrev, description: ui.description })
        savePosition(ui.spread)
      }
    }

    if (st.mode === 'close' && t <= 0) {
      dispose()
      reshelve()
      st.mode = 'idle'
      st.hover = 0
      desk.slot.position.y = 0
      desk.slot.rotation.z = desk.rest.lean
      shadows()
      bookUI.set({ veil: false })
      finishClose()
      return
    }
    // while reading, frames are drawn only on demand: keep asking while anything moves
    if (moving || st.dragging) invalidate()
  })

  return (
    <mesh position={hotspot.center} visible={false} onPointerMove={onMove} onPointerOut={() => setHover(false)} onClick={onClick}>
      <boxGeometry args={[hotspot.size.x, hotspot.size.y, hotspot.size.z]} />
      <meshBasicMaterial />
    </mesh>
  )
}
