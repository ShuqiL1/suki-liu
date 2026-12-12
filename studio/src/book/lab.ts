import { AgXToneMapping, AmbientLight, Color, DirectionalLight, HemisphereLight, PerspectiveCamera, PMREMGenerator, Raycaster, RepeatWrapping, Scene, SRGBColorSpace, TextureLoader, Vector2, WebGLRenderer } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { applyTextureMaps, createMaterials } from '../scene/desk/materials'
import { assets } from '../loading/assets'
import { createDeskBook } from './deskBook'
import { Reader } from './engine/reader'
import { BOOK } from './spec'
import { loadBookFonts, renderPage } from './engine/pages'

/**
 * Development lab for the book (lab/book.html, served by `npm run dev` only): the book on
 * its own, for judging page turns and checking new content. Not part of the site build.
 *
 *   ?spread=3            open at a spread
 *   ?t=0.4&bend=0.5      hold a turn at a pose (with &dir=-1 &twist=-0.3)
 *   ?single              phone single-page layout
 *   ?open=0.5            cover angle (0 closed, 1 open)
 *   ?manual              no animation loop: drive it from tests with lab.step()
 */
const q = new URLSearchParams(location.search)
const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d)

const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: q.has('manual') })
renderer.setPixelRatio(Math.min(2, devicePixelRatio))
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = AgXToneMapping
renderer.outputColorSpace = SRGBColorSpace
document.body.prepend(renderer.domElement)

const scene = new Scene()
scene.background = new Color('#d9d2c5')
const pmrem = new PMREMGenerator(renderer)
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.9
scene.add(new HemisphereLight('#f6f1e8', '#b7ab96', 0.7))
scene.add(new AmbientLight('#ffffff', 0.1))
const key = new DirectionalLight('#fff4e4', 3.0)
key.position.set(-0.3, 0.45, 0.85)
const fill = new DirectionalLight('#f2f0ff', 0.9)
fill.position.set(0.7, 0.05, 0.6)
scene.add(key, fill)

const camera = new PerspectiveCamera(30, innerWidth / innerHeight, 0.01, 20)

const fonts = [
  ['DM Mono', 'dm-mono-latin-500-normal', '500', 'normal'],
  ['DM Sans', 'dm-sans-latin-400-normal', '400', 'normal'],
  ['Instrument Serif', 'instrument-serif-latin-400-normal', '400', 'normal'],
  ['Instrument Serif', 'instrument-serif-latin-400-italic', '400', 'italic'],
]
await Promise.all(
  fonts.map(([family, file, weight, style]) =>
    new FontFace(family, `url(/assets/fonts/${file}.woff2)`, { weight, style }).load().then((f) => document.fonts.add(f)),
  ),
)
const loader = new TextureLoader()
const tex = async (key: string, file: string) => {
  const t = await loader.loadAsync(`/assets/textures/${file}`)
  t.wrapS = t.wrapT = RepeatWrapping
  assets.textures[key] = t
}
await Promise.all([tex('paperNormal', 'paper_normal.webp'), tex('fabricNormal', 'fabric_normal.webp')])

const m = createMaterials()
const desk = createDeskBook(m)
applyTextureMaps(m)
desk.repaint()
const book = desk.book
book.removeFromParent()
book.rotation.set(0, 0, 0)
book.position.set(0, 0, 0)
scene.add(book)

const single = q.has('single') || innerWidth < 640
const reader = new Reader({
  desk,
  paperNormal: assets.textures.paperNormal,
  renderer,
  tier: 'high',
  reducedMotion: false,
  fontBase: '/assets/fonts/',
  typeScale: num('ts', single ? 1.45 : 1),
  onChange: () => (dirty = true),
})
reader.attach(num('spread', 0), single)
reader.setOpen(num('open', 1))
let dirty = true

/** Camera: a little below the page's normal, so the stacks' lower edges show. */
function frame() {
  camera.aspect = innerWidth / innerHeight
  const tilt = (q.has('tilt') ? num('tilt', 16) : 16) * (Math.PI / 180)
  const wide = single ? BOOK.pageW * 1.12 : BOOK.pageW * 2 * 1.15
  const tall = BOOK.pageH * 1.22
  const fovV = (camera.fov * Math.PI) / 180
  const fovH = 2 * Math.atan(Math.tan(fovV / 2) * camera.aspect)
  const dist = Math.max(wide / 2 / Math.tan(fovH / 2), tall / 2 / Math.tan(fovV / 2))
  camera.position.set(0, -Math.sin(tilt) * dist, Math.cos(tilt) * dist + BOOK.blockT / 2)
  camera.lookAt(0, 0, BOOK.blockT / 2)
  camera.updateProjectionMatrix()
}
frame()
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight)
  frame()
  dirty = true
})

if (q.has('t')) reader.debugPose(num('dir', 1) as 1 | -1, num('t', 0.4), num('bend', 0), num('twist', 0))

const ray = new Raycaster()
const ndc = new Vector2()
const pick = (e: PointerEvent) => {
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1)
  ray.setFromCamera(ndc, camera)
  book.updateMatrixWorld()
  return reader.pick(ray.ray)
}
const pagePixels = () => (innerWidth / (single ? 1.12 : 2.3))
const el = renderer.domElement
el.addEventListener('pointerdown', (e) => {
  if (reader.pointerDown(pick(e), e.clientX, e.clientY)) el.setPointerCapture(e.pointerId)
})
el.addEventListener('pointermove', (e) => {
  const p = pick(e)
  reader.pointerMove(p, e.clientX, e.clientY, pagePixels())
  reader.hover(p)
  el.style.cursor = reader.cursorAt(p)
})
el.addEventListener('pointerup', (e) => reader.pointerUp(e.clientX, e.clientY))
el.addEventListener('pointercancel', (e) => reader.pointerUp(e.clientX, e.clientY))
window.addEventListener('keydown', (e: KeyboardEvent) => {
  if (e.key === 'ArrowRight') reader.next()
  if (e.key === 'ArrowLeft') reader.prev()
})

function render() {
  book.position.x = reader.pan
  renderer.render(scene, camera)
}

const lab = {
  reader,
  renderer,
  /** advance n frames of dt seconds, rendering each; returns jpeg data URLs if asked */
  step(n = 1, dt = 1 / 60, capture = false) {
    const frames: string[] = []
    for (let i = 0; i < n; i++) {
      reader.update(dt)
      render()
      if (capture) frames.push(renderer.domElement.toDataURL('image/jpeg', 0.9))
    }
    return frames
  },
  render,
  /** hold a turn pose and render it */
  pose(dir: 1 | -1, t: number, bend: number, twist: number) {
    reader.debugPose(dir, t, bend, twist)
    render()
  },
  info: () => renderer.info.memory,
  /** one printed page as a PNG data URL (content checks) */
  async page(n: number, ts = 1, height = 1200) {
    await loadBookFonts('/assets/fonts/')
    const w = Math.round((height * BOOK.pageW) / BOOK.pageH)
    return (await renderPage(n, w, height, undefined, ts)).toDataURL('image/png')
  },
}
;(window as unknown as { lab: typeof lab }).lab = lab

if (!q.has('manual')) {
  let last = performance.now()
  const loop = (now: number) => {
    const dt = (now - last) / 1000
    last = now
    if (reader.update(dt) || dirty) {
      dirty = false
      render()
    }
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
} else render()
document.documentElement.dataset.ready = '1'
