import { useFrame, useThree } from '@react-three/fiber'
import { countRender } from '../../perf/perf'
import { useEffect } from 'react'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {
  Box3,
  BufferGeometry,
  Float32BufferAttribute,
  InstancedMesh,
  Light,
  Matrix4,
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
import { galleryScreen } from '../../gallery/screen'
import { oceanClock } from '../../gallery/ocean'
import { applyTextureMaps, createMaterials } from './materials'
import { bookLink } from '../../book/deskBook'
import { resumeLink } from '../../resume/link'
import {
  buildBooks,
  buildCables,
  buildChair,
  buildDesktop,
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
  buildPaperStack,
  buildViolin,
  DISPLAY,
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
  /** The desktop's display: its mesh (world transform → camera pose), material and size. */
  screen: { mesh: Mesh; material: MeshStandardMaterial; width: number; height: number }
  /** The desktop as a whole (hover / click target bounds). */
  computer: Object3D
  /** Swap every mesh between its clay (ASCII) and finished material. */
  setClay: (on: boolean) => void
  /** Scene holding real-material clones, used to pre-compile shaders. */
  warmup: Scene
  onTextures: () => void
}

const KEEP_ATTRS = ['position', 'normal', 'uv']

/**
 * Bake every static mesh under `root` into one mesh per material (and shadow
 * flags), in root-local space. Instanced meshes and lights are kept as they are.
 * Takes the workspace from ~250 draw calls per pass to a few dozen.
 */
function mergeStatic(root: Object3D) {
  root.updateMatrixWorld(true)
  const inv = new Matrix4().copy(root.matrixWorld).invert()
  const buckets = new Map<string, { material: Material; cast: boolean; receive: boolean; name: string; geos: BufferGeometry[] }>()
  const keep: Object3D[] = []
  const rel = new Matrix4()
  const keptBranch = (o: Object3D) => {
    for (let p = o.parent; p && p !== root; p = p.parent) if (p.userData.keepSeparate) return true
    return false
  }
  root.traverse((o) => {
    if (o === root) return
    // everything inside a kept object stays with it (the book that opens is one piece)
    if (keptBranch(o)) return
    if ((o as InstancedMesh).isInstancedMesh || (o as Light).isLight || o.userData.keepSeparate || (!(o as Mesh).isMesh && o.children.length === 0 && o.parent !== root && (o as Object3D).type === 'Object3D')) {
      keep.push(o)
      return
    }
    const mesh = o as Mesh
    if (!mesh.isMesh || (mesh.parent && (mesh.parent as InstancedMesh).isInstancedMesh)) return
    const material = mesh.material as Material
    const key = `${material.uuid}|${mesh.castShadow}|${mesh.receiveShadow}`
    let g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
    for (const name of Object.keys(g.attributes)) if (!KEEP_ATTRS.includes(name)) g.deleteAttribute(name)
    if (!g.attributes.uv) g.setAttribute('uv', new Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2))
    if (!g.attributes.normal) g.computeVertexNormals()
    rel.multiplyMatrices(inv, mesh.matrixWorld)
    g = g.applyMatrix4(rel)
    const b = buckets.get(key) ?? { material, cast: mesh.castShadow, receive: mesh.receiveShadow, name: mesh.name, geos: [] }
    if (!b.name && mesh.name) b.name = mesh.name
    b.geos.push(g)
    buckets.set(key, b)
  })
  // keep lights, light targets and instanced meshes, preserving their world transforms
  for (const o of keep) root.attach(o)
  for (const child of [...root.children]) if (!keep.includes(child)) root.remove(child)
  for (const b of buckets.values()) {
    const merged = b.geos.length === 1 ? b.geos[0] : mergeGeometries(b.geos)
    if (!merged) continue
    const mesh = new Mesh(merged, b.material)
    mesh.name = b.name
    mesh.castShadow = b.cast
    mesh.receiveShadow = b.receive
    if ((b.material as MeshStandardMaterial).transparent) mesh.renderOrder = 1
    root.add(mesh)
  }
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
  const computer = buildDesktop(m, galleryScreen.texLo)
  computer.group.position.set(0, TOP + 0.085, -0.235)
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
  const sketch = buildPaperStack(m, assets.textures.resumeThumb ?? null)
  sketch.group.position.set(-0.27, TOP, 0.27)
  sketch.group.rotation.y = 0.35
  resumeLink.desk = sketch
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
    // one draw call per material per object, instead of one per part
    mergeStatic(object)
    return { object, at, duration, started: null, minY: box.min.y - 0.002, maxY: box.max.y + 0.01, clay: makeClay(cut), cut }
  })
  root.updateMatrixWorld(true)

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
    // the book that opens: its printed cloth (fonts are ready now) and paper fibre for its pages
    bookLink.desk?.repaint()
    const fibre = assets.textures.paperNormal
    if (fibre) {
      const t = fibre.clone()
      t.repeat.set(3, 3)
      t.needsUpdate = true
      bookLink.paperNormal = t
    }
    const cat = assets.textures.cat
    root.traverse((o) => {
      const mesh = o as Mesh
      if (mesh.name === 'cat-photo' && cat) {
        const mat = mesh.userData.finalMaterial as MeshPhysicalMaterial
        mat.map = cat
        mat.needsUpdate = true
      }
    })
    // First picture on the display, now that the self-hosted fonts are available.
    galleryScreen.repaintGlyphs()
    galleryScreen.draw('lo', oceanClock.now(), 0)
    // Real-material clones (shared geometry) so compileAsync can build every program up front.
    warmup.clear()
    // Built directly rather than with mesh.clone(): clone() deep-copies userData through
    // JSON, which serialises the stored material and every texture image it references.
    owners.forEach((_, mesh) => {
      const material = mesh.userData.finalMaterial as Material
      const src = mesh as InstancedMesh
      let clone: Mesh
      if (src.isInstancedMesh) {
        const inst = new InstancedMesh(src.geometry, material, src.count)
        inst.instanceMatrix = src.instanceMatrix
        if (src.instanceColor) inst.instanceColor = src.instanceColor
        clone = inst
      } else clone = new Mesh(mesh.geometry, material)
      clone.castShadow = mesh.castShadow
      clone.receiveShadow = mesh.receiveShadow
      clone.frustumCulled = false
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
    screen: { mesh: computer.display, material: computer.screenMaterial, width: DISPLAY.width, height: DISPLAY.height },
    computer: computer.group,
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
    // the lamp's shadow only changes when the lamp or the desk does: re-rendered on demand
    rig.lamp.shadow.autoUpdate = false
    rig.lamp.shadow.needsUpdate = true
  }, [gl, rig])

  // leaves and the loose sketch move in their vertex shaders; only the lamp fade runs here
  useFrame((_, delta) => {
    const target = studio.get().lampOn ? 1 : 0
    const prev = (rig.lamp.userData.level as number | undefined) ?? target
    const level = prev + (target - prev) * (1 - Math.exp(-delta * 7))
    if (level === prev && rig.lamp.userData.level !== undefined) return
    if (Math.abs(level - prev) > 1e-4) rig.lamp.shadow.needsUpdate = true
    rig.lamp.userData.level = level
    rig.lamp.intensity = 5.5 * level
    rig.lampMaterials.inner.emissiveIntensity = 0.9 * level
    rig.lampMaterials.bulb.emissiveIntensity = 10 * level
  })

  return <primitive object={rig.root} />
}
