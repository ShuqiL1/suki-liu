import { useFrame, useThree } from '@react-three/fiber'
import { countRender } from '../../perf/perf'
import { useEffect, useMemo } from 'react'
import {
  Box3,
  Color,
  Group,
  Material,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  Scene,
  SpotLight,
} from 'three'
import { DESK } from '../../config'
import { assets } from '../../loading/assets'
import { studio } from '../../state/store'
import { shared } from '../shaders/common'
import { drawScreen } from './artwork'
import { applyTextureMaps, createMaterials } from './materials'
import {
  buildBooks,
  buildCables,
  buildChair,
  buildComputer,
  buildDesk,
  buildKeyboard,
  buildLamp,
  buildMedia,
  buildMouse,
  buildMug,
  buildNotebook,
  buildPencilCup,
  buildPhoto,
  buildPlant,
  buildPrinter,
  buildResume,
  buildRiser,
  buildSketch,
  buildViolin,
} from './objects'

const TOP = DESK.height

/** One revealable unit of the workspace during the ASCII loading stage. */
export interface RevealItem {
  object: Object3D
  at: number
  duration: number
  started: number | null
  minY: number
  maxY: number
  clay: MeshStandardMaterial
  cut: { value: number }
}

export interface DeskRig {
  root: Group
  items: RevealItem[]
  lamp: SpotLight
  lampMaterials: { inner: MeshStandardMaterial; bulb: MeshStandardMaterial }
  leaves: Group[]
  sketch: Mesh
  sketchBase: Float32Array
  screen: { canvas: HTMLCanvasElement; texture: { needsUpdate: boolean } }
  /** Swap every mesh between its clay (ASCII) and finished material. */
  setClay: (on: boolean) => void
  /** Scene holding real-material clones, used to pre-compile shaders. */
  warmup: Scene
  onTextures: () => void
}

function makeClay(cut: { value: number }): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({ color: new Color('#f4f1ea'), roughness: 0.78, metalness: 0 })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCut = cut
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vClayY;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 clayW = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          clayW = instanceMatrix * clayW;
        #endif
        vClayY = (modelMatrix * clayW).y;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vClayY;\nuniform float uCut;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vClayY > uCut) discard;')
  }
  mat.customProgramCacheKey = () => 'clay'
  return mat
}

export function createDesk(): DeskRig {
  const m = createMaterials()
  const root = new Group()
  root.name = 'workspace'

  const desk = buildDesk(m)
  const riser = buildRiser(m)
  riser.position.set(0, TOP, -0.24)
  const computer = buildComputer(m)
  computer.group.position.set(0, TOP + 0.085 + 0.011, -0.235)
  const keyboard = buildKeyboard(m)
  keyboard.position.set(-0.03, TOP, 0.105)
  const mouse = buildMouse(m)
  mouse.position.set(0.34, TOP, 0.13)
  mouse.rotation.y = -0.12
  const lamp = buildLamp(m)
  lamp.group.position.set(0.66, TOP, -0.25)
  lamp.group.rotation.y = -0.55
  const books = buildBooks(m)
  books.position.set(-0.785, TOP, -0.36)
  const printer = buildPrinter(m)
  printer.position.set(-0.6, TOP, 0.0)
  printer.rotation.y = 0.28
  const media = buildMedia(m)
  media.position.set(-0.47, TOP, 0.24)
  media.rotation.y = 0.12
  const notebook = buildNotebook(m)
  notebook.position.set(0.55, TOP + 0.0042, 0.17)
  notebook.rotation.y = -0.28
  const resume = buildResume(m)
  resume.position.set(0.6, TOP, 0.06)
  resume.rotation.y = -0.08
  const mug = buildMug(m)
  mug.position.set(-0.3, TOP, -0.02)
  const plant = buildPlant(m)
  plant.group.position.set(-0.36, TOP + 0.085, -0.25)
  const photo = buildPhoto(m)
  photo.position.set(0.34, TOP + 0.085, -0.26)
  photo.rotation.y = -0.32
  const cup = buildPencilCup(m)
  cup.position.set(-0.69, TOP, -0.1)
  const sketch = buildSketch(m)
  sketch.group.position.set(-0.27, TOP, 0.27)
  sketch.group.rotation.y = 0.35
  const cables = buildCables(m)
  const chair = buildChair(m)
  chair.position.set(1.04, 0, 0.16)
  chair.rotation.y = 1.05
  const violin = buildViolin(m)
  violin.position.set(0.0, 0.5, 0.0)
  violin.rotation.set(0, 2.1, 0)
  chair.add(violin)

  root.add(
    desk,
    riser,
    computer.group,
    keyboard,
    mouse,
    lamp.group,
    books,
    printer,
    media,
    resume,
    notebook,
    mug,
    plant.group,
    photo,
    cup,
    sketch.group,
    cables,
    chair,
  )

  // ASCII reveal order, mapped onto the brief's progress bands.
  const order: Array<[Object3D, number, number]> = [
    [desk, 0.0, 1.8],
    [riser, 0.14, 1.0],
    [computer.group, 0.22, 1.3],
    [chair, 0.36, 1.1],
    [keyboard, 0.46, 0.8],
    [mouse, 0.49, 0.6],
    [books, 0.52, 0.9],
    [lamp.group, 0.56, 1.0],
    [printer, 0.6, 0.8],
    [notebook, 0.63, 0.6],
    [resume, 0.645, 0.6],
    [media, 0.66, 0.6],
    [mug, 0.68, 0.6],
    [plant.group, 0.7, 0.8],
    [photo, 0.715, 0.6],
    [cup, 0.73, 0.7],
    [sketch.group, 0.74, 0.5],
    [cables, 0.75, 0.9],
  ]

  root.updateMatrixWorld(true)
  const items: RevealItem[] = order.map(([object, at, duration]) => {
    const box = new Box3().setFromObject(object)
    const cut = { value: -10 }
    return { object, at, duration, started: null, minY: box.min.y - 0.002, maxY: box.max.y + 0.01, clay: makeClay(cut), cut }
  })

  // Remember finished materials; build the warm-up scene for shader pre-compilation.
  const warmup = new Scene()
  const owners = new Map<Mesh, RevealItem>()
  for (const item of items) {
    item.object.traverse((o) => {
      const mesh = o as Mesh
      if (!mesh.isMesh) return
      mesh.userData.finalMaterial = mesh.material
      owners.set(mesh, item)
    })
  }

  const setClay = (on: boolean) => {
    owners.forEach((item, mesh) => {
      mesh.material = on ? item.clay : (mesh.userData.finalMaterial as Material)
    })
  }

  const onTextures = () => {
    applyTextureMaps(m)
    const cat = assets.textures.cat
    root.traverse((o) => {
      const mesh = o as Mesh
      if (mesh.name === 'cat-photo' && cat) {
        const mat = mesh.userData.finalMaterial as MeshPhysicalMaterial
        mat.map = cat
        mat.needsUpdate = true
      }
    })
    // Repaint printed artwork now that the self-hosted fonts are available.
    drawScreen(computer.screenCanvas)
    computer.screenTexture.needsUpdate = true
    // Real-material clones (shared geometry) so compileAsync can build every program up front.
    warmup.clear()
    owners.forEach((_, mesh) => {
      const clone = mesh.clone(false)
      clone.material = mesh.userData.finalMaterial as Material
      mesh.updateWorldMatrix(true, false)
      clone.matrixAutoUpdate = false
      clone.matrix.copy(mesh.matrixWorld)
      warmup.add(clone)
    })
  }

  return {
    root,
    items,
    lamp: lamp.light,
    lampMaterials: { inner: m.lampInner, bulb: m.bulb },
    leaves: plant.leaves,
    sketch: sketch.sheet,
    sketchBase: Float32Array.from(sketch.sheet.geometry.attributes.position.array as Float32Array),
    screen: { canvas: computer.screenCanvas, texture: computer.screenTexture },
    setClay,
    warmup,
    onTextures,
  }
}

/** Mounts the workspace and runs its small ambient animations. */
export function Desk({ rig }: { rig: DeskRig }) {
  countRender('Desk')
  const gl = useThree((s) => s.gl)
  useEffect(() => {
    gl.domElement.style.cursor = ''
  }, [gl])

  const stemBase = useMemo(() => rig.leaves.map((l) => l.rotation.clone()), [rig])

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime
    const gust = shared.uGustAmp.value
    // plant leaves: slow sway plus a shiver when a gust passes
    rig.leaves.forEach((stem, i) => {
      const base = stemBase[i]
      const sway = Math.sin(t * 0.9 + i * 1.7) * 0.02 + Math.sin(t * 2.3 + i) * 0.01 * (1 + gust * 3)
      stem.rotation.x = base.x + sway
      stem.rotation.z = base.z + Math.sin(t * 1.3 + i * 0.6) * 0.015 * (1 + gust * 2)
    })
    // loose sketch: the far corner lifts and settles with the wind
    const pos = rig.sketch.geometry.attributes.position
    const base = rig.sketchBase
    const lift = 0.006 + 0.004 * Math.sin(t * 1.4) + gust * 0.03 * (0.6 + 0.4 * Math.sin(t * 7.0))
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3]
      const z = base[i * 3 + 2]
      const u = (x / 0.21 + 0.5)
      const v = (z / 0.297 + 0.5)
      const corner = Math.max(0, u - 0.45) * Math.max(0, 0.55 - v) * 4.5
      const k = corner * corner
      pos.setY(i, base[i * 3 + 1] + k * lift * (1 + 0.15 * Math.sin(t * 5 + x * 30)))
    }
    pos.needsUpdate = true
    rig.sketch.geometry.computeVertexNormals()

    // lamp
    const on = studio.get().lampOn
    const target = on ? 1 : 0
    const k = 1 - Math.exp(-delta * 7)
    rig.lamp.userData.level = (rig.lamp.userData.level ?? target) + (target - (rig.lamp.userData.level ?? target)) * k
    const level = rig.lamp.userData.level as number
    rig.lamp.intensity = 5.5 * level
    rig.lampMaterials.inner.emissiveIntensity = 0.9 * level
    rig.lampMaterials.bulb.emissiveIntensity = 10 * level
  })

  return <primitive object={rig.root} />
}
