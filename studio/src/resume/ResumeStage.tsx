import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import {
  Box3,
  CanvasTexture,
  Color,
  DoubleSide,
  MathUtils,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  Quaternion,
  SRGBColorSpace,
  Vector3,
  type Group,
  type IUniform,
  type PerspectiveCamera,
  type Texture,
} from 'three'
import { lighting } from '../scene/Lighting'
import { Backdrop } from '../scene/backdrop'
import { RESUME_D, RESUME_W } from '../scene/desk/objects'
import { sheetGeometry } from '../scene/desk/geometry'
import type { DeskRig } from '../scene/desk/Desk'
import { damp, easeInOutCubic, easeInOutSine, homePose, pose, span, type Pose } from '../scene/transitions'
import { homeIsIdle } from '../state/experience'
import { studio } from '../state/store'
import { hoverHint } from '../ui/Overlay'
import { finishResumeClose, readerLink, requestResume, resumeRequest, resumeUI } from './controller'
import { loadResume, pageCanvas, readerLayout } from './doc'
import { resumeLink } from './link'

/** The camera looks down onto the held page a little, as at a desk. */
const VIEW_DOWN = MathUtils.degToRad(30)
const FOV = 30
/** Where the page is held: above the stack, towards the visitor. */
const HOLD_OFFSET = new Vector3(0.03, 0.24, 0.07)

/** Opening timeline (seconds); closing plays it backwards, a little faster. */
const T = {
  cam: [0, 1.55] as const,
  lift: [0.12, 0.7] as const,
  travel: [0.42, 1.75] as const,
  capture: 1.6,
  blur: [1.6, 2.2] as const,
  /** the reader fades in over the sheet */
  reveal: 1.86,
  end: 2.2,
}
const CLOSE_SPEED = T.end / 2.0
/**
 * Even light on the sheet as it comes forward, so on arrival it is as bright as the reader's
 * paper (measured through the AgX tone mapping: 3.2 lands within a few levels of it).
 */
const FILL = 3.2

const X90 = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2)

/** The camera when reading: looking down at the held page from in front of the desk. */
function readPose(hold: Vector3, vh: number, pageW: number, out: Pose): Pose {
  const tan = Math.tan(MathUtils.degToRad(FOV / 2))
  const dist = (RESUME_W * vh) / (pageW * 2 * tan)
  out.pos.set(0, Math.sin(VIEW_DOWN), Math.cos(VIEW_DOWN)).multiplyScalar(dist).add(hold)
  out.quat.setFromRotationMatrix(new Matrix4().lookAt(out.pos, hold, new Vector3(0, 1, 0)))
  out.fov = FOV
  return out
}

/** The sheet facing the camera, exactly over a rectangle of the screen (CSS px). */
function heldPose(cam: Pose, rect: { left: number; top: number; width: number; height: number }, vw: number, vh: number, pos: Vector3, quat: Quaternion) {
  const tan = Math.tan(MathUtils.degToRad(cam.fov / 2))
  const d = (RESUME_W * vh) / (rect.width * 2 * tan)
  const k = (2 * d * tan) / vh // metres per pixel at that depth
  const x = (rect.left + rect.width / 2 - vw / 2) * k
  const y = -(rect.top + rect.height / 2 - vh / 2) * k
  pos.set(x, y, -d).applyQuaternion(cam.quat).add(cam.pos)
  quat.copy(cam.quat).multiply(X90) // the sheet lies in its x–z plane: turn it to face the camera
}

/** Where the reader will put page 1 before it exists (zoom 1, not scrolled). */
function plannedRect(vw: number) {
  const l = readerLayout(vw, 1)
  return { left: (vw - l.pageW) / 2, top: l.top, width: l.pageW, height: l.pageH }
}

function createTravelSheet(map: Texture | null, normalMap: Texture | null) {
  const geo = sheetGeometry(RESUME_W, RESUME_D, 12, 18, 0)
  const bend: IUniform<number> = { value: 0 }
  const mat = new MeshPhysicalMaterial({
    name: 'resume-travel',
    map,
    emissive: new Color('#ffffff'),
    emissiveMap: map,
    emissiveIntensity: 0,
    roughness: 0.9,
    sheen: 0.2,
    sheenRoughness: 0.8,
    side: DoubleSide,
    normalMap,
  })
  if (normalMap) mat.normalScale.set(0.3, 0.3)
  // a sheet held in the air curves a little along its length
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uBend = bend
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uBend;')
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        float bz = position.z / ${(RESUME_D / 2).toFixed(4)};
        objectNormal = normalize(vec3(0.0, 1.0, -uBend * 0.014 * 2.0 * bz / ${(RESUME_D / 2).toFixed(4)}));`,
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += uBend * 0.014 * bz * bz;')
    // the fill brightens the paper only: the ink stays as dark as it is on the reader's page
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#ifdef USE_EMISSIVEMAP
        vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv );
        float paperMask = smoothstep( 0.35, 0.85, dot( emissiveColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) );
        totalEmissiveRadiance *= emissiveColor.rgb * paperMask;
      #endif`,
    )
  }
  mat.customProgramCacheKey = () => 'resume-travel'
  const mesh = new Mesh(geo, mat)
  mesh.name = 'resume-travel'
  mesh.castShadow = true
  mesh.frustumCulled = false
  return { mesh, mat, bend }
}

function setHover(on: boolean) {
  if (studio.get().hoverResume === on) return
  studio.set({ hoverResume: on })
  document.body.style.cursor = on ? 'pointer' : ''
  if (on) void loadResume().catch(() => undefined)
}

/**
 * The resume on the paper stack left of the keyboard. Hovering lifts the top sheet a few
 * millimetres; a click (or RESUME in the navigation) picks it up: the camera comes over,
 * the sheet lifts, turns to face the camera and comes forward until it lies exactly where
 * the reader shows page 1, as the desk defocuses. The reader then fades in over it with
 * sharp, selectable text. Closing plays the same journey back to the stack.
 */
export function ResumeStage({ rig, envRef }: { rig: DeskRig; envRef: RefObject<Group | null> }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const invalidate = useThree((s) => s.invalidate)
  const size = useThree((s) => s.size)
  const desk = resumeLink.desk!

  const hotspot = useMemo(() => {
    rig.root.updateWorldMatrix(true, true)
    const box = new Box3().setFromObject(desk.sheet)
    box.expandByScalar(0.006)
    box.max.y += 0.012 // the sheet lies flat: give the pointer something to find
    return { center: box.getCenter(new Vector3()), size: box.getSize(new Vector3()) }
  }, [rig, desk])

  const s = useRef({
    mode: 'idle' as 'idle' | 'open' | 'read' | 'close',
    t: 0,
    hover: 0,
    start: pose(),
    read: pose(),
    home: pose(),
    hold: new Vector3(),
    rowPos: new Vector3(),
    rowQuat: new Quaternion(),
    liftPos: new Vector3(),
    liftQuat: new Quaternion(),
    heldPos: new Vector3(),
    heldQuat: new Quaternion(),
    swapped: false,
    travel: null as ReturnType<typeof createTravelSheet> | null,
    pageTex: null as CanvasTexture | null,
    backdrop: null as Backdrop | null,
    recapture: false,
    veilUntil: 0,
    revealed: false,
  })

  // ---------------------------------------------------------------- hover and click

  useEffect(() => {
    const unsubscribe = studio.subscribe(() => {
      if (!homeIsIdle()) setHover(false)
    })
    return () => {
      unsubscribe()
      setHover(false)
    }
  }, [])

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    const ok = homeIsIdle()
    setHover(ok)
    if (ok) hoverHint.move(e.nativeEvent.clientX, e.nativeEvent.clientY, 'Open resume ↗')
  }
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (!homeIsIdle()) return
    setHover(false)
    requestResume()
  }

  // a new viewport while reading: frame the page again and re-take the picture behind it
  useEffect(() => {
    const st = s.current
    if (st.mode !== 'read') return
    const rect = readerLink.pageRect?.() ?? plannedRect(size.width)
    readPose(st.hold, size.height, rect.width, st.read)
    heldPose(st.read, rect, size.width, size.height, st.heldPos, st.heldQuat)
    st.recapture = true
    invalidate()
  }, [size, invalidate])

  useEffect(() => () => dispose(), []) // eslint-disable-line react-hooks/exhaustive-deps

  function dispose() {
    const st = s.current
    st.backdrop?.dispose()
    st.backdrop = null
    if (st.travel) {
      st.travel.mesh.removeFromParent()
      st.travel.mesh.geometry.dispose()
      st.travel.mat.dispose()
      st.travel = null
    }
    st.pageTex?.dispose()
    st.pageTex = null
  }

  const shadows = () => {
    if (lighting.sun) lighting.sun.shadow.needsUpdate = true
    rig.lamp.shadow.needsUpdate = true
  }

  const startOpen = () => {
    const st = s.current
    resumeRequest.open = false
    st.start.pos.copy(camera.position)
    st.start.quat.copy(camera.quaternion)
    st.start.fov = camera.fov
    desk.group.updateWorldMatrix(true, true)
    desk.group.getWorldPosition(st.hold).add(HOLD_OFFSET)
    const rect = plannedRect(size.width)
    readPose(st.hold, size.height, rect.width, st.read)
    heldPose(st.read, rect, size.width, size.height, st.heldPos, st.heldQuat)
    st.mode = 'open'
    st.t = 0
    st.swapped = false
    st.revealed = false
    const reduced = studio.get().reducedMotion
    resumeUI.set({ visible: false, veil: reduced, zoom: 1, page: 1 })
    if (reduced) st.veilUntil = performance.now() + 240
    // the sharp page for the sheet, drawn from the same artwork the reader shows
    void loadResume()
      .then((doc) => pageCanvas(doc.pages[0], 1400))
      .then((c) => {
        if (!c || st.mode === 'idle') return
        const tex = new CanvasTexture(c)
        tex.colorSpace = SRGBColorSpace
        tex.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy())
        st.pageTex = tex
        if (st.travel) {
          st.travel.mat.map = tex
          st.travel.mat.emissiveMap = tex
          st.travel.mat.needsUpdate = true
        }
        invalidate()
      })
      .catch(() => undefined)
  }

  /** The stack's top sheet hands over to a free sheet at exactly its place. */
  const swapIn = () => {
    const st = s.current
    desk.sheet.updateWorldMatrix(true, false)
    desk.sheet.getWorldPosition(st.rowPos)
    desk.sheet.getWorldQuaternion(st.rowQuat)
    // lifted by its near edge, the way a sheet is picked up from a desk
    st.liftPos.copy(st.rowPos).add(new Vector3(0, 0.045, 0.02))
    st.liftQuat.copy(st.rowQuat).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.35))
    const base = (desk.sheet.material as MeshPhysicalMaterial).map
    const normal = (desk.sheet.material as MeshPhysicalMaterial).normalMap
    if (!st.travel) {
      st.travel = createTravelSheet(st.pageTex ?? base, normal)
      scene.add(st.travel.mesh)
    }
    st.travel.mesh.position.copy(st.rowPos)
    st.travel.mesh.quaternion.copy(st.rowQuat)
    st.travel.mesh.visible = true
    desk.sheet.visible = false
    st.swapped = true
  }

  const startClose = () => {
    const st = s.current
    resumeRequest.close = false
    // The sheet starts wherever page 1 is (scrolled, zoomed), so the hand-back is exact.
    // If the visitor has scrolled on to page 2, page 1 is above the screen: the sheet then
    // takes the page's usual place and the reader dissolves into it, rather than the sheet
    // dropping in from out of view.
    const r = readerLink.pageRect?.()
    const shown = r ? Math.max(0, Math.min(r.bottom, size.height) - Math.max(r.top, 0)) / Math.max(1, Math.min(r.height, size.height)) : 0
    heldPose(st.read, r && shown >= 0.35 ? r : plannedRect(size.width), size.width, size.height, st.heldPos, st.heldQuat)
    homePose(size.width / size.height, st.home)
    if (st.travel) st.travel.mesh.visible = true
    st.mode = 'close'
    if (st.t > T.end) st.t = T.end
    const reduced = studio.get().reducedMotion
    resumeUI.set({ visible: false, veil: reduced })
    if (reduced) st.veilUntil = performance.now() + 240
  }

  // ---------------------------------------------------------------- frame

  const tmpQuat = new Quaternion()

  useFrame((_, rawDelta) => {
    const st = s.current
    const now = studio.get()
    const dt = Math.min(rawDelta, 0.1)

    if (resumeRequest.open && st.mode === 'idle') startOpen()
    if (resumeRequest.close && (st.mode === 'open' || st.mode === 'read')) startClose()

    // hover: the top sheet rises a few millimetres from the stack and stops fluttering
    if (st.mode === 'idle') {
      const target = now.hoverResume && !now.reducedMotion ? 1 : 0
      if (Math.abs(target - st.hover) > 1e-4) {
        st.hover = damp(st.hover, target, 10, dt)
        if (Math.abs(target - st.hover) < 1e-4) st.hover = target
        desk.sheet.position.y = 0.0007 + 0.0035 * st.hover
        desk.sheet.rotation.x = -0.025 * st.hover
        desk.flutter.value = 1 - st.hover
        shadows()
      }
      return
    }

    const reduced = now.reducedMotion
    if (reduced && performance.now() < st.veilUntil) return

    if (st.mode === 'open') {
      st.t = reduced ? T.end : Math.min(T.end, st.t + dt)
      // the corner settles before the sheet is lifted, so the hand-over doesn't show
      desk.flutter.value = damp(desk.flutter.value, 0, 18, dt)
      if (!st.swapped && (st.t >= T.lift[0] || reduced)) swapIn()
      if (!st.revealed && st.t >= T.reveal) {
        st.revealed = true
        resumeUI.set({ visible: true, veil: false })
      }
      if (st.t >= T.end) {
        st.mode = 'read'
        studio.set({ resume: 'reading' })
        if (st.travel) st.travel.mesh.visible = false // the reader shows the page now
      }
    } else if (st.mode === 'close') {
      st.t = reduced ? 0 : Math.max(0, st.t - dt * CLOSE_SPEED)
    }
    if (!st.swapped) swapIn()

    const t = st.t
    // ---- camera
    const kc = easeInOutCubic(span(t, T.cam))
    const from = st.mode === 'close' ? st.home : st.start
    camera.position.lerpVectors(from.pos, st.read.pos, kc)
    camera.quaternion.slerpQuaternions(from.quat, st.read.quat, kc)
    const fov = MathUtils.lerp(from.fov, st.read.fov, kc)
    if (Math.abs(camera.fov - fov) > 1e-4) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    camera.updateMatrixWorld()

    // ---- the sheet: lifted by its near edge, then brought round to face the camera
    const tr = st.travel
    if (tr) {
      const k1 = easeInOutSine(span(t, T.lift))
      const k2 = easeInOutCubic(span(t, T.travel))
      const m = tr.mesh
      m.position.lerpVectors(st.rowPos, st.liftPos, k1)
      m.position.lerp(st.heldPos, k2)
      m.position.y += Math.sin(Math.PI * k2) * 0.035
      tmpQuat.slerpQuaternions(st.rowQuat, st.liftQuat, k1)
      m.quaternion.slerpQuaternions(tmpQuat, st.heldQuat, k2)
      tr.bend.value = Math.sin(Math.PI * k2) * 0.9 + Math.sin(Math.PI * k1) * 0.4 * (1 - k2)
      tr.mat.emissiveIntensity = FILL * k2 * k2
      m.updateMatrixWorld()
      if (t < T.travel[1] + 0.05) shadows()
    }

    // ---- the scene behind: live while the camera moves, then a still, defocused picture
    if (!st.backdrop) st.backdrop = new Backdrop(gl, scene, () => [rig.root, envRef.current])
    const bd = st.backdrop
    if (t >= T.capture && (!bd.captured || st.recapture)) {
      if (tr && bd.capture(tr.mesh)) st.recapture = false
    } else if (t < T.capture && bd.captured) bd.release()
    if (bd.captured) bd.setBlur(2 * easeInOutSine(span(t, T.blur)))

    if (st.mode === 'close' && t <= 0) {
      dispose()
      desk.sheet.visible = true
      desk.sheet.position.y = 0.0007
      desk.sheet.rotation.x = 0
      desk.flutter.value = 1
      st.hover = 0
      st.mode = 'idle'
      shadows()
      resumeUI.set({ veil: false })
      finishResumeClose()
      return
    }
    if (st.mode !== 'read') invalidate()
  })

  return (
    <mesh position={hotspot.center} visible={false} onPointerMove={onMove} onPointerOut={() => setHover(false)} onClick={onClick}>
      <boxGeometry args={[hotspot.size.x, hotspot.size.y, hotspot.size.z]} />
      <meshBasicMaterial />
    </mesh>
  )
}
