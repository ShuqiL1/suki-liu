import {
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  Shape,
  SphereGeometry,
  SpotLight,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  type Texture,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { DESK } from '../../config'
import { assets } from '../../loading/assets'
import {
  drawCover,
  drawFloppyLabel,
  drawNotebookCover,
  drawReceipt,
  drawResumeCover,
  drawSketch,
  drawSpine,
} from './artwork'
import { at, cableGeometry, cylinder, extrude, group, lathe, mesh, rbox, roundedRectShape, sheetGeometry } from './geometry'
import { fabricMaterial, printedMaterial, type MaterialLibrary } from './materials'
import { extendMaterial } from '../shaders/extend'
import { bookLink, createDeskBook } from '../../book/deskBook'

const TOP = DESK.height

/** Geometry for a strip of paper following a centre line (receipts, ribbons). */
function ribbon(points: Vector3[], width: number, segments = 64): BufferGeometry {
  const curve = new CatmullRomCurve3(points, false, 'catmullrom', 0.5)
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  const side = new Vector3(1, 0, 0)
  for (let i = 0; i <= segments; i++) {
    const t = i / segments
    const p = curve.getPoint(t)
    pos.push(p.x - side.x * (width / 2), p.y, p.z, p.x + side.x * (width / 2), p.y, p.z)
    uv.push(0, 1 - t, 1, 1 - t)
    if (i < segments) {
      const a = i * 2
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
    }
  }
  const g = new BufferGeometry()
  g.setIndex(idx)
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.computeVertexNormals()
  return g
}

// ---------------------------------------------------------------------------
// Desk, legs and riser
// ---------------------------------------------------------------------------

export function buildDesk(m: MaterialLibrary): Group {
  const g = group('desk')
  const top = mesh(rbox(DESK.width, DESK.top, DESK.depth, 0.006, 3), m.walnut, 'desk-top')
  top.position.y = TOP - DESK.top / 2
  g.add(top)

  for (const sx of [-1, 1]) {
    const x = sx * 0.66
    const leg = group('leg')
    leg.add(at(mesh(rbox(0.075, 0.62, 0.055, 0.008), m.powderSteel), 0, 0.36, 0))
    leg.add(at(mesh(rbox(0.07, 0.68, 0.045, 0.007).translate(0, 0, 0), m.powderSteel), 0, 0.36, 0))
    leg.add(at(mesh(rbox(0.065, 0.036, 0.68, 0.012), m.powderSteel), 0, 0.022, 0))
    leg.add(at(mesh(rbox(0.055, 0.028, 0.66, 0.006), m.powderSteel), 0, TOP - DESK.top - 0.014, 0))
    for (const z of [-0.31, 0.31]) leg.add(at(mesh(cylinder(0.016, 0.018, 0.012, 20), m.rubber), 0, 0.006, z))
    leg.position.x = x
    g.add(leg)
  }
  g.add(at(mesh(rbox(1.26, 0.045, 0.028, 0.006), m.powderSteel), 0, TOP - DESK.top - 0.04, -0.12))
  // standing-desk controller with a lime status light
  const ctrl = group('controller', mesh(rbox(0.1, 0.022, 0.05, 0.008), m.charcoalPlastic))
  ctrl.add(at(mesh(rbox(0.012, 0.004, 0.006, 0.0015), m.limeGlow), 0.03, -0.006, 0.026))
  for (const dx of [-0.022, 0.0]) ctrl.add(at(mesh(rbox(0.016, 0.006, 0.01, 0.003), m.ivory), dx, -0.004, 0.024))
  g.add(at(ctrl, 0.56, TOP - DESK.top - 0.012, DESK.depth / 2 - 0.05))
  return g
}

export function buildRiser(m: MaterialLibrary): Group {
  const g = group('riser')
  const w = 1.02
  const d = 0.28
  const h = 0.085
  g.add(at(mesh(rbox(w, 0.022, d, 0.004), m.walnut), 0, h - 0.011, 0))
  for (const x of [-w / 2 + 0.03, w / 2 - 0.03]) g.add(at(mesh(rbox(0.05, h - 0.022, d - 0.02, 0.004), m.walnutEdge), x, (h - 0.022) / 2, 0))
  // drawer unit
  const drawer = group('drawer')
  drawer.add(at(mesh(rbox(0.3, h - 0.026, d - 0.03, 0.004), m.charcoal), 0, 0, 0))
  drawer.add(at(mesh(rbox(0.286, h - 0.04, 0.006, 0.003), m.ivoryDark), 0, 0, (d - 0.03) / 2))
  drawer.add(at(mesh(rbox(0.05, 0.01, 0.012, 0.004), m.orange), 0, 0.004, (d - 0.03) / 2 + 0.006))
  g.add(at(drawer, 0.29, (h - 0.022) / 2, 0))
  return g
}

// ---------------------------------------------------------------------------
// All-in-one desktop — the entrance to the work gallery
// ---------------------------------------------------------------------------

/** Physical size of the display (16:9), metres. The gallery screen texture uses the same aspect. */
export const DISPLAY = { width: 0.5225, height: 0.2939 }

export interface ComputerParts {
  group: Group
  /** Emissive display surface; its map is swapped between the live and the hand-off texture. */
  screenMaterial: MeshStandardMaterial
  /** Display mesh, kept out of static merging so its transform stays addressable. */
  display: Mesh
}

/** Rectangle with only its two top corners rounded (the glass front above the chin). */
function topRoundedRect(w: number, h: number, r: number): Shape {
  const s = new Shape()
  const x = -w / 2
  const y = -h / 2
  s.moveTo(x, y)
  s.lineTo(x + w, y)
  s.lineTo(x + w, y + h - r)
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  s.lineTo(x + r, y + h)
  s.quadraticCurveTo(x, y + h, x, y + h - r)
  s.lineTo(x, y)
  return s
}

/**
 * A slim, white all-in-one: aluminium body 11.5 mm deep, a white glass front with thin
 * bezels around a 16:9 display, a silver chin, and a bent aluminium stand on a flat base.
 * Proportions follow a 24-inch class machine (54.7 cm wide).
 */
export function buildDesktop(m: MaterialLibrary, screenTexture: CanvasTexture): ComputerParts {
  const g = group('computer')
  const W = 0.547
  const H = 0.368
  const T = 0.0115
  const R = 0.016
  const bezelTop = 0.012
  const displayBottom = H - bezelTop - DISPLAY.height
  const chinTop = displayBottom - 0.012
  const tilt = MathUtils.degToRad(5)

  const panel = group('panel')
  // body: aluminium back, sides and chin face
  panel.add(at(mesh(extrude(roundedRectShape(W, H, R), T, 0.0014, 3, 16), m.silver, 'computer-body'), 0, H / 2, -T / 2))
  // white glass front over bezel and display
  const frontH = H - chinTop - 0.0004
  const front = mesh(extrude(topRoundedRect(W - 0.0008, frontH, R - 0.0004), 0.0012, 0.0003, 2, 16), m.bezelWhite, 'computer-front')
  panel.add(at(front, 0, chinTop + frontH / 2, 0.0006))
  // the display itself
  screenTexture.colorSpace = SRGBColorSpace
  screenTexture.anisotropy = 8
  const screenMaterial = new MeshStandardMaterial({
    name: 'display',
    color: new Color('#050505'),
    emissive: new Color('#ffffff'),
    emissiveMap: screenTexture,
    emissiveIntensity: 0.8,
    roughness: 0.22,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -4,
  })
  const display = mesh(new PlaneGeometry(DISPLAY.width, DISPLAY.height), screenMaterial, 'display')
  display.castShadow = false
  display.userData.keepSeparate = true
  panel.add(at(display, 0, displayBottom + DISPLAY.height / 2, 0.0013))

  // stand: flat base, an upright plate leaning forward to a hinge on the panel's back
  const stand = group('stand')
  const sw = 0.13
  const baseD = 0.145
  stand.add(at(mesh(rbox(sw, 0.005, baseD, 0.002, 3), m.silver, 'stand-base'), 0, 0.0025, 0))
  const bottom = new Vector3(0, 0.004, -baseD / 2 + 0.006)
  const hinge = new Vector3(0, 0.218, -0.006)
  const len = bottom.distanceTo(hinge)
  const upright = mesh(rbox(sw, len, 0.005, 0.002, 3), m.silver, 'stand-upright')
  upright.position.copy(bottom).add(hinge).multiplyScalar(0.5)
  upright.rotation.x = Math.atan2(hinge.z - bottom.z, hinge.y - bottom.y)
  stand.add(upright)
  // the bend at the back of the base and the hinge barrel
  stand.add(at(mesh(cylinder(0.004, 0.004, sw, 20).rotateZ(Math.PI / 2), m.silver), 0, 0.004, -baseD / 2 + 0.004))
  stand.add(at(mesh(cylinder(0.0055, 0.0055, sw - 0.004, 20).rotateZ(Math.PI / 2), m.silver), 0, hinge.y, hinge.z))
  g.add(stand)

  // panel sits ahead of the hinge, its bottom 7 cm above the desk, tilted 5° back
  panel.rotation.x = -tilt
  panel.position.set(0, 0.07, 0.024)
  g.add(panel)

  return { group: g, screenMaterial, display }
}

// ---------------------------------------------------------------------------
// Keyboard and mouse
// ---------------------------------------------------------------------------

export function buildKeyboard(m: MaterialLibrary): Group {
  const g = group('keyboard')
  const W = 0.43
  const D = 0.155
  const p = new Shape()
  p.moveTo(-D / 2, 0)
  p.lineTo(D / 2, 0)
  p.lineTo(D / 2, 0.016)
  p.lineTo(-D / 2, 0.03)
  p.lineTo(-D / 2, 0)
  const caseGeo = extrude(p, W, 0.006, 3)
  caseGeo.rotateY(-Math.PI / 2)
  g.add(mesh(caseGeo, m.ivory, 'keyboard-case'))
  // aluminium deck
  const deck = mesh(rbox(W - 0.03, 0.004, D - 0.022, 0.003), m.aluminium)
  const tilt = Math.atan2(0.014, D)
  deck.rotation.x = tilt
  deck.position.set(0, 0.024, 0)
  g.add(deck)

  const pitch = 0.0272
  const rows = [14, 14, 13, 12]
  const keyGeo = rbox(0.0238, 0.011, 0.0238, 0.0032, 2)
  const dark = new InstancedMesh(keyGeo, m.charcoalPlastic, 64)
  const light = new InstancedMesh(keyGeo, m.ivoryDark, 24)
  const mat4 = new Matrix4()
  const q = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), tilt)
  let nd = 0
  let nl = 0
  const keyRoot = new Group()
  keyRoot.position.set(0, 0.03, 0)
  keyRoot.rotation.x = tilt
  rows.forEach((count, row) => {
    const z = -0.048 + row * pitch
    const offset = (row % 2) * 0.008 + (row === 3 ? 0.02 : 0)
    for (let i = 0; i < count; i++) {
      const x = -W / 2 + 0.03 + offset + i * pitch
      if (x > W / 2 - 0.03) continue
      const modifier = i === 0 || i === count - 1
      mat4.compose(new Vector3(x, 0, z), new Quaternion(), new Vector3(1, 1, 1))
      if (modifier) light.setMatrixAt(nl++, mat4)
      else dark.setMatrixAt(nd++, mat4)
    }
  })
  dark.count = nd
  light.count = nl
  for (const im of [dark, light]) {
    im.castShadow = true
    im.receiveShadow = true
    keyRoot.add(im)
  }
  void q
  // space bar, return and accent keys
  keyRoot.add(at(mesh(rbox(0.15, 0.011, 0.0238, 0.0032), m.ivoryDark), -0.01, 0, -0.048 + 4 * pitch))
  keyRoot.add(at(mesh(rbox(0.048, 0.011, 0.0238, 0.0032), m.orange), 0.155, 0, -0.048 + 4 * pitch))
  keyRoot.add(at(mesh(rbox(0.048, 0.011, 0.0238, 0.0032), m.orange), -0.165, 0, -0.048 + 4 * pitch))
  keyRoot.add(at(mesh(rbox(0.0238, 0.011, 0.0238, 0.0032), m.lime), 0.178, 0, -0.048 - pitch))
  for (let i = 0; i < 4; i++) keyRoot.add(at(mesh(rbox(0.0238, 0.009, 0.018, 0.0028), m.charcoalPlastic), -0.178 + i * pitch, 0, -0.048 - pitch))
  g.add(keyRoot)
  return g
}

export function buildMouse(m: MaterialLibrary): Group {
  const g = group('mouse')
  g.add(at(mesh(rbox(0.23, 0.003, 0.19, 0.012), m.felt), 0, 0.0015, 0))
  const shell = rbox(0.06, 0.034, 0.104, 0.016, 6)
  const sp = shell.attributes.position
  for (let i = 0; i < sp.count; i++) {
    const y = sp.getY(i)
    const z = sp.getZ(i) / 0.052
    const x = sp.getX(i) / 0.03
    if (y > -0.01) {
      // a low dome that peaks toward the palm and tapers to the buttons
      const k = (y + 0.01) / 0.027
      const dome = 1 - 0.42 * Math.pow(Math.max(0, -z + 0.25) / 1.25, 2) - 0.25 * x * x
      sp.setY(i, -0.01 + k * 0.027 * Math.max(0.35, dome))
    }
  }
  shell.computeVertexNormals()
  g.add(at(mesh(shell, m.ivory, 'mouse-shell'), 0, 0.02, 0))
  g.add(at(mesh(rbox(0.056, 0.005, 0.1, 0.0025), m.charcoal), 0, 0.0055, 0))
  g.add(at(mesh(rbox(0.0012, 0.003, 0.036, 0.0006), m.charcoal), 0, 0.0335, -0.03))
  g.add(at(mesh(cylinder(0.0055, 0.0055, 0.004, 20).rotateZ(Math.PI / 2), m.orange), 0, 0.0335, -0.024))
  return g
}

// ---------------------------------------------------------------------------
// Desk lamp
// ---------------------------------------------------------------------------

export interface LampParts {
  group: Group
  light: SpotLight
}

export function buildLamp(m: MaterialLibrary): LampParts {
  const g = group('lamp')
  g.add(mesh(lathe([[0, 0], [0.074, 0], [0.078, 0.004], [0.078, 0.016], [0.07, 0.024], [0.012, 0.026], [0, 0.026]], 56), m.charcoal))
  g.add(at(mesh(cylinder(0.026, 0.026, 0.004, 32), m.aluminium), 0, 0.027, 0))
  const post = group('post')
  post.position.set(0, 0.028, 0)
  post.add(at(mesh(cylinder(0.008, 0.008, 0.07, 20), m.aluminium), 0, 0.035, 0))
  post.add(at(mesh(cylinder(0.014, 0.014, 0.03, 24).rotateZ(Math.PI / 2), m.orange), 0, 0.072, 0))
  g.add(post)

  const arm1 = group('arm1')
  arm1.position.set(0, 0.1, 0)
  arm1.rotation.x = 0.32
  arm1.add(at(mesh(cylinder(0.0065, 0.0065, 0.36, 18), m.aluminium), 0.012, 0.18, 0))
  arm1.add(at(mesh(cylinder(0.0065, 0.0065, 0.36, 18), m.aluminium), -0.012, 0.18, 0))
  arm1.add(at(mesh(cylinder(0.002, 0.002, 0.2, 8), m.charcoal), 0, 0.17, -0.012))
  arm1.add(at(mesh(cylinder(0.013, 0.013, 0.034, 24).rotateZ(Math.PI / 2), m.orange), 0, 0.36, 0))
  post.add(arm1)

  const arm2 = group('arm2')
  arm2.position.set(0, 0.36, 0)
  arm2.rotation.x = 1.75
  arm2.add(at(mesh(cylinder(0.0062, 0.0062, 0.3, 18), m.aluminium), 0.011, 0.15, 0))
  arm2.add(at(mesh(cylinder(0.0062, 0.0062, 0.3, 18), m.aluminium), -0.011, 0.15, 0))
  arm2.add(at(mesh(cylinder(0.011, 0.011, 0.03, 24).rotateZ(Math.PI / 2), m.aluminium), 0, 0.3, 0))
  arm1.add(arm2)

  const head = group('head')
  head.position.set(0, 0.3, 0)
  head.rotation.x = -2.36
  const shadeProfile: Array<[number, number]> = [
    [0.016, 0.0],
    [0.022, -0.008],
    [0.027, -0.03],
    [0.04, -0.065],
    [0.06, -0.098],
    [0.062, -0.102],
  ]
  head.add(mesh(lathe(shadeProfile, 56), m.ivory, 'shade'))
  const inner = mesh(lathe(shadeProfile.map(([r, y]) => [r - 0.0015, y - 0.001] as [number, number]), 56), m.lampInner)
  inner.castShadow = false
  head.add(inner)
  head.add(at(mesh(cylinder(0.02, 0.02, 0.02, 24), m.orange), 0, 0.006, 0))
  const bulb = new Mesh(new SphereGeometry(0.018, 24, 16), m.bulb)
  bulb.position.y = -0.058
  head.add(bulb)

  const light = new SpotLight('#ffcf94', 5.5, 3.2, 0.95, 0.75, 2)
  light.position.set(0, -0.06, 0)
  const target = new Object3D()
  target.position.set(0, -1, 0)
  head.add(target)
  light.target = target
  light.castShadow = true
  light.shadow.mapSize.set(512, 512)
  light.shadow.bias = -0.0004
  light.shadow.radius = 6
  light.shadow.camera.near = 0.03
  light.shadow.camera.far = 3
  head.add(light)
  arm2.add(head)

  // power cable falling off the back of the desk
  return { group: g, light }
}

// ---------------------------------------------------------------------------
// Thermal printer — Indie Products
// ---------------------------------------------------------------------------

export function buildPrinter(m: MaterialLibrary): Group {
  const g = group('printer')
  const W = 0.128
  const H = 0.082
  const D = 0.142
  g.add(at(mesh(rbox(W, H, D, 0.02, 5), m.ivory, 'printer-body'), 0, H / 2, 0))
  // hinged roll cover
  g.add(at(mesh(rbox(W - 0.012, 0.012, D * 0.62, 0.006), m.ivoryDark), 0, H + 0.001, -D * 0.16))
  // tear bar and slot
  g.add(at(mesh(rbox(W - 0.02, 0.006, 0.008, 0.002), m.aluminium), 0, H + 0.002, D * 0.2))
  g.add(at(mesh(rbox(W - 0.03, 0.004, 0.004, 0.001), m.charcoal), 0, H + 0.0005, D * 0.17))
  // button + LED on front face
  g.add(at(mesh(cylinder(0.009, 0.009, 0.006, 24).rotateX(Math.PI / 2), m.orange), 0.032, H * 0.45, D / 2 + 0.002))
  g.add(at(mesh(cylinder(0.0025, 0.0025, 0.004, 12).rotateX(Math.PI / 2), m.limeGlow), -0.04, H * 0.45, D / 2 + 0.001))
  g.add(at(mesh(rbox(0.05, 0.004, 0.002, 0.001), m.charcoal), -0.012, H * 0.45, D / 2 + 0.0005))
  for (const x of [-0.045, 0.045]) for (const z of [-0.05, 0.05]) g.add(at(mesh(cylinder(0.006, 0.006, 0.003, 12), m.rubber), x, 0.0015, z))

  // receipt curling out of the slot, over the front and onto the desk
  const pts = [
    new Vector3(0, H - 0.002, D * 0.17),
    new Vector3(0, H + 0.028, D * 0.22),
    new Vector3(0, H + 0.03, D * 0.4),
    new Vector3(0, H - 0.01, D * 0.62),
    new Vector3(0, 0.03, D * 0.8),
    new Vector3(0, 0.004, D * 1.02),
    new Vector3(0, 0.0012, D * 1.3),
  ]
  const receiptMat = printedMaterial(m, drawReceipt(), { roughness: 0.75 })
  receiptMat.side = 2
  const receipt = mesh(ribbon(pts, 0.058, 80), receiptMat, 'receipt')
  g.add(receipt)
  return g
}

// ---------------------------------------------------------------------------
// Floppy disks and a CD — Creative Lab
// ---------------------------------------------------------------------------

function floppy(m: MaterialLibrary, body: MeshPhysicalMaterial | MeshStandardMaterial, title: string, accent: string): Group {
  const g = group('floppy')
  g.add(at(mesh(rbox(0.09, 0.0034, 0.094, 0.0016, 2), body), 0, 0.0017, 0))
  g.add(at(mesh(rbox(0.052, 0.0038, 0.03, 0.0008, 1), m.aluminium), 0.004, 0.0017, -0.032))
  const label = new Mesh(new PlaneGeometry(0.07, 0.05), printedMaterial(m, drawFloppyLabel(title, accent)))
  label.rotation.x = -Math.PI / 2
  label.position.set(0, 0.0036, 0.016)
  label.receiveShadow = true
  g.add(label)
  return g
}

export function buildMedia(m: MaterialLibrary): Group {
  const g = group('media')
  const disks = [
    floppy(m, m.charcoalPlastic, 'Saltmere', '#7fb7c9'),
    floppy(m, m.orange, 'LifeLedger', '#d0632c'),
    floppy(m, m.ivoryDark, 'Receipt Todo', '#b5cf3c'),
  ]
  disks.forEach((d, i) => {
    d.position.set(i * 0.004, i * 0.0036, -i * 0.002)
    d.rotation.y = [0.05, -0.12, 0.18][i]
    g.add(d)
  })
  // jewel case with a disc, slightly fanned out beside the floppies
  const cd = group('cd')
  cd.add(at(mesh(rbox(0.142, 0.0105, 0.125, 0.0015, 1), m.acrylic, 'jewel-case'), 0, 0.00525, 0))
  const insert = new Mesh(new PlaneGeometry(0.12, 0.12), printedMaterial(m, drawCover('3D Worlds', 'INTERACTIVE ENVIRONMENTS', '#e9e3d6', '#2b2925'), { roughness: 0.5 }))
  insert.rotation.x = -Math.PI / 2
  insert.position.set(0.004, 0.0094, 0)
  cd.add(insert)
  const discMesh = mesh(new CylinderGeometry(0.06, 0.06, 0.0012, 64), m.disc, 'disc')
  discMesh.position.set(0.004, 0.0035, 0)
  cd.add(discMesh)
  cd.add(at(mesh(new CylinderGeometry(0.0075, 0.0075, 0.0014, 32), m.acrylicFrost), 0.004, 0.0036, 0))
  cd.position.set(0.095, 0, 0.055)
  cd.rotation.y = -0.32
  g.add(cd)
  return g
}

// ---------------------------------------------------------------------------
// Notebook — About, resume folder — Resume
// ---------------------------------------------------------------------------

export function buildNotebook(m: MaterialLibrary): Group {
  const g = group('notebook')
  const W = 0.148
  const D = 0.21
  const T = 0.017
  const coverMat = printedMaterial(m, drawNotebookCover(), { roughness: 0.7 })
  const back = mesh(rbox(W, 0.0022, D, 0.0011, 2), m.orange)
  g.add(at(back, 0, 0.0011, 0))
  g.add(at(mesh(rbox(W - 0.006, T - 0.004, D - 0.006, 0.0015, 2), m.paper, 'pages'), 0.002, T / 2, 0))
  const front = mesh(rbox(W, 0.0022, D, 0.0011, 2), m.orange)
  g.add(at(front, 0, T - 0.0011, 0))
  const art = new Mesh(new PlaneGeometry(W, D), coverMat)
  art.rotation.x = -Math.PI / 2
  art.position.y = T + 0.0002
  art.receiveShadow = true
  g.add(art)
  // rounded spine
  const spine = mesh(new CylinderGeometry(T / 2, T / 2, D, 24, 1, false, Math.PI, Math.PI).rotateX(Math.PI / 2), m.orange)
  spine.position.set(-W / 2, T / 2, 0)
  g.add(spine)
  // elastic closure band
  g.add(at(mesh(rbox(0.007, T + 0.003, D + 0.002, 0.0012), m.charcoal), W / 2 - 0.025, T / 2, 0))
  // lime ribbon bookmark trailing out
  const rib = ribbon([new Vector3(0, T * 0.6, D / 2 - 0.01), new Vector3(0, 0.004, D / 2 + 0.02), new Vector3(0.01, 0.0008, D / 2 + 0.07)], 0.007, 24)
  g.add(at(mesh(rib, m.lime), -0.03, 0, 0))
  // pencil resting on top
  const pencil = buildPencil(m, '#2d2a26', 0.17)
  pencil.rotation.set(0, 0.6, Math.PI / 2)
  pencil.position.set(0.0, T + 0.0045, 0.02)
  g.add(pencil)
  return g
}

export function buildResume(m: MaterialLibrary): Group {
  const g = group('resume')
  const W = 0.21
  const D = 0.297
  const sheet = mesh(sheetGeometry(W, D, 2, 2), printedMaterial(m, drawResumeCover()), 'resume-sheet')
  sheet.position.y = 0.0009
  g.add(sheet)
  for (let i = 1; i < 4; i++) {
    const s = mesh(sheetGeometry(W, D, 1, 1), m.paper)
    s.position.set(0.002 * i, 0.0009 - i * 0.0002, -0.0015 * i)
    s.rotation.y = 0.01 * i
    g.add(s)
  }
  // frosted acrylic folder over the pages with an orange snap
  const sleeve = mesh(rbox(W + 0.012, 0.0016, D + 0.012, 0.0008, 1), m.acrylicFrost, 'folder')
  sleeve.position.y = 0.0028
  g.add(sleeve)
  g.add(at(mesh(cylinder(0.008, 0.008, 0.004, 24), m.orange), W / 2 - 0.006, 0.004, 0))
  return g
}

// ---------------------------------------------------------------------------
// Books, bookend, mug, plant, photo, pencil cup, sketch
// ---------------------------------------------------------------------------

function book(m: MaterialLibrary, title: string, color: string, fg: string, w: number, h: number, d: number, serif = false): Group {
  const g = group('book')
  const cloth = fabricMaterial(m, color)
  const board = 0.0028
  g.add(at(mesh(rbox(board, h, d, 0.001, 1), cloth), -w / 2 + board / 2, h / 2, 0))
  g.add(at(mesh(rbox(board, h, d, 0.001, 1), cloth), w / 2 - board / 2, h / 2, 0))
  g.add(at(mesh(rbox(w - board * 2 + 0.0004, h - 0.006, d - 0.004, 0.001, 1), m.paper), 0, h / 2, -0.002))
  const spineTex = new CanvasTexture(drawSpine(title, color, fg, 128, 1024, serif))
  spineTex.colorSpace = SRGBColorSpace
  const spineMat = new MeshPhysicalMaterial({ map: spineTex, roughness: 0.82, sheen: 0.5, sheenRoughness: 0.6, sheenColor: new Color(color).lerp(new Color('#fff'), 0.4) })
  g.add(at(mesh(rbox(w, h, 0.003, 0.0012, 1), spineMat), 0, h / 2, d / 2 - 0.0015))
  return g
}

export function buildBooks(m: MaterialLibrary): Group {
  const g = group('books')
  const specs: Array<[string, string, string, number, number, number, boolean]> = [
    ['Field Notes', '#d0632c', '#f4efe4', 0.032, 0.235, 0.165, true],
    ['Systems', '#8c9a86', '#f4efe4', 0.026, 0.22, 0.16, false],
    ['Interaction', '#3a3b37', '#e8e1d2', 0.04, 0.245, 0.17, false],
    ['Alpine Flora', '#b5cf3c', '#2b2925', 0.024, 0.205, 0.15, true],
  ]
  let x = 0
  specs.forEach(([t, c, fg, w, h, d, serif]) => {
    const b = book(m, t, c, fg, w, h, d, serif)
    b.position.set(x + w / 2, 0, (0.17 - d) / 2)
    g.add(b)
    x += w + 0.0015
  })
  // last in the row, leaning: "Beyond the Screen", the one book that opens (see book/)
  const beyond = createDeskBook(m)
  beyond.slot.position.set(x + 0.015 + 0.024, 0, 0)
  beyond.slot.rotation.z = beyond.rest.lean
  g.add(beyond.slot)
  bookLink.desk = beyond
  // aluminium bookend
  const L = new Shape()
  L.moveTo(0, 0)
  L.lineTo(0.09, 0)
  L.lineTo(0.09, 0.003)
  L.lineTo(0.003, 0.003)
  L.lineTo(0.003, 0.15)
  L.lineTo(0, 0.15)
  L.lineTo(0, 0)
  const bookend = mesh(extrude(L, 0.11, 0.001, 1), m.aluminium)
  bookend.position.set(-0.004, 0, 0.085)
  g.add(bookend)
  return g
}

export function buildMug(m: MaterialLibrary): Group {
  const g = group('mug')
  const body: Array<[number, number]> = [
    [0, 0.002],
    [0.03, 0.0],
    [0.034, 0.004],
    [0.036, 0.05],
    [0.037, 0.098],
    [0.0345, 0.1],
    [0.033, 0.096],
    [0.032, 0.02],
    [0, 0.018],
  ]
  g.add(mesh(lathe(body, 64), m.ceramic, 'mug'))
  const lid: Array<[number, number]> = [
    [0, 0.112],
    [0.03, 0.112],
    [0.0375, 0.108],
    [0.0385, 0.096],
    [0.0362, 0.094],
    [0.0362, 0.1],
    [0, 0.1],
  ]
  g.add(mesh(lathe(lid, 64), m.orange, 'lid'))
  g.add(at(mesh(rbox(0.016, 0.004, 0.006, 0.002), m.charcoal), 0, 0.113, 0.02))
  return g
}

export function buildPlant(m: MaterialLibrary): { group: Group; leaves: Group[] } {
  const g = group('plant')
  g.add(mesh(lathe([[0, 0], [0.04, 0], [0.042, 0.004], [0.05, 0.075], [0.052, 0.08], [0.047, 0.08], [0.045, 0.074], [0, 0.074]], 48), m.ceramic))
  g.add(at(mesh(cylinder(0.045, 0.045, 0.004, 32), m.soil), 0, 0.072, 0))
  // leaf: a pointed oval bent along its midrib
  const leafShape = new Shape()
  leafShape.moveTo(0, 0)
  leafShape.bezierCurveTo(0.022, 0.02, 0.026, 0.06, 0, 0.095)
  leafShape.bezierCurveTo(-0.026, 0.06, -0.022, 0.02, 0, 0)
  const leafGeo = extrude(leafShape, 0.0012, 0, 1, 16)
  const lp = leafGeo.attributes.position
  for (let i = 0; i < lp.count; i++) {
    const x = lp.getX(i)
    const y = lp.getY(i)
    lp.setZ(i, lp.getZ(i) + Math.abs(x) * 0.35 - y * y * 1.4)
  }
  leafGeo.computeVertexNormals()
  const leaves: Group[] = []
  const n = 11
  for (let i = 0; i < n; i++) {
    const stem = group('stem')
    const a = (i / n) * Math.PI * 2 + (i % 2) * 0.3
    const tilt = 0.35 + (i % 3) * 0.22
    const len = 0.07 + (i % 4) * 0.02
    stem.position.set(0, 0.074, 0)
    stem.rotation.set(0, a, 0)
    const inner = group('stem-tilt')
    inner.rotation.x = tilt
    const stemMesh = mesh(cylinder(0.0014, 0.0018, len, 6), m.leaf)
    stemMesh.position.y = len / 2
    inner.add(stemMesh)
    const leaf = mesh(leafGeo, m.leaf, 'leaf')
    leaf.position.y = len
    leaf.rotation.x = -0.5 - (i % 3) * 0.2
    leaf.scale.setScalar(0.85 + (i % 4) * 0.12)
    inner.add(leaf)
    stem.add(inner)
    g.add(stem)
    leaves.push(stem)
  }
  return { group: g, leaves }
}

export function buildPhoto(m: MaterialLibrary): Group {
  const g = group('photo')
  const W = 0.105
  const H = 0.135
  const frame = roundedRectShape(W, H, 0.004)
  frame.holes.push(roundedRectShape(W - 0.016, H - 0.016, 0.002))
  const fr = mesh(extrude(frame, 0.008, 0.0012, 2), m.aluminium, 'frame')
  const tex = assets.textures.cat
  const photoMat = new MeshPhysicalMaterial({ name: 'photo', map: tex ?? null, roughness: 0.35, clearcoat: 0.6 })
  const photo = mesh(new PlaneGeometry(W - 0.016, H - 0.016), photoMat, 'cat-photo')
  photo.position.z = 0.0005
  const card = mesh(rbox(W - 0.004, H - 0.004, 0.003, 0.001), m.ivory)
  card.position.z = -0.002
  const easel = group('easel', fr, photo, card)
  easel.position.y = H / 2 * Math.cos(0.22)
  easel.rotation.x = -0.22
  g.add(easel)
  const stand = mesh(rbox(0.02, 0.1, 0.003, 0.001), m.aluminium)
  stand.position.set(0, 0.048, -0.034)
  stand.rotation.x = 0.42
  g.add(stand)
  return g
}

export function buildPencil(m: MaterialLibrary, paint: string, length = 0.16): Group {
  const g = group('pencil')
  const paintMat = new MeshPhysicalMaterial({ color: new Color(paint), roughness: 0.35, clearcoat: 0.6 })
  g.add(at(mesh(new CylinderGeometry(0.0036, 0.0036, length, 6), paintMat), 0, length / 2, 0))
  g.add(at(mesh(new CylinderGeometry(0.0006, 0.0036, 0.017, 12), m.wood), 0, length + 0.0085, 0))
  g.add(at(mesh(new CylinderGeometry(0.0003, 0.0011, 0.0045, 8), m.graphite), 0, length + 0.0155, 0))
  return g
}

export function buildPencilCup(m: MaterialLibrary): Group {
  const g = group('pencil-cup')
  // softly rippled acrylic tumbler
  const profile: Array<[number, number]> = []
  for (let i = 0; i <= 24; i++) {
    const y = (i / 24) * 0.1
    profile.push([0.034 + 0.004 * Math.sin((i / 24) * Math.PI * 4), y])
  }
  profile.unshift([0, 0])
  const cup = mesh(lathe(profile, 48), m.limeAcrylic, 'cup')
  cup.castShadow = true
  g.add(cup)
  const paints = ['#d0632c', '#2b2b2c', '#e8e1d2', '#8c9a86', '#d0632c']
  paints.forEach((p, i) => {
    const pen = buildPencil(m, p, 0.14 + (i % 3) * 0.015)
    const a = (i / paints.length) * Math.PI * 2
    pen.position.set(Math.cos(a) * 0.012, 0.004, Math.sin(a) * 0.012)
    pen.rotation.set(Math.sin(a) * 0.16, 0, -Math.cos(a) * 0.16)
    g.add(pen)
  })
  // a round brush
  const brush = group('brush')
  brush.add(at(mesh(new CylinderGeometry(0.0032, 0.0028, 0.15, 16), m.charcoalPlastic), 0, 0.075, 0))
  brush.add(at(mesh(new CylinderGeometry(0.0034, 0.0032, 0.016, 16), m.aluminium), 0, 0.158, 0))
  brush.add(at(mesh(new CylinderGeometry(0.0008, 0.0033, 0.022, 16), m.rubber), 0, 0.176, 0))
  brush.rotation.set(-0.12, 0, 0.1)
  g.add(brush)
  return g
}

/** US Letter, the resume's own paper size (it is printed from a Letter PDF). */
export const RESUME_W = 0.2159
export const RESUME_D = 0.2794

/**
 * The loose papers left of the keyboard: the resume on top, a design sketch beneath.
 * The resume is the sheet that is picked up (see resume/ResumeStage); its far corner
 * lifts and settles with the gusts, in the vertex shader, normals included.
 */
export function buildPaperStack(m: MaterialLibrary, resumeMap: Texture | null): { group: Group; sheet: Mesh; flutter: { value: number } } {
  const g = group('paper-stack')
  // the sketch underneath, turned a little so its wireframes show past the resume
  const underMat = printedMaterial(m, drawSketch())
  const under = mesh(sheetGeometry(0.21, 0.297, 1, 1, 0.0), underMat, 'sketch-sheet')
  under.position.set(-0.034, 0.0003, -0.028)
  under.rotation.y = 0.16
  g.add(under)

  const geo = sheetGeometry(RESUME_W, RESUME_D, 18, 24, 0.0)
  const mat = printedMaterial(m, blankSheet())
  if (resumeMap) mat.map = resumeMap
  mat.side = 2
  const flutter = { value: 1 }
  extendMaterial(mat, {
    key: 'resume-flutter',
    wind: true,
    uniforms: { uFlutter: flutter },
    vertexHeader: /* glsl */ `
      uniform float uFlutter;
      float sketchLift(vec3 p) {
        float u = p.x / ${RESUME_W.toFixed(4)} + 0.5;
        float v = p.z / ${RESUME_D.toFixed(4)} + 0.5;
        float c = max(0.0, u - 0.45) * max(0.0, 0.55 - v) * 4.5;
        float lift = 0.006 + 0.004 * sin(uTime * 1.4) + uGustAmp * 0.03 * (0.6 + 0.4 * sin(uTime * 7.0));
        return uFlutter * c * c * lift * (1.0 + 0.15 * sin(uTime * 5.0 + p.x * 30.0));
      }
    `,
    vertex: {
      beginnormal_vertex: /* glsl */ `$CHUNK
        {
          float e = 0.004;
          float y0 = sketchLift(position);
          objectNormal = normalize(vec3(-(sketchLift(position + vec3(e, 0.0, 0.0)) - y0) / e, 1.0, -(sketchLift(position + vec3(0.0, 0.0, e)) - y0) / e));
        }`,
      begin_vertex: '$CHUNK\ntransformed.y += sketchLift(position);',
    },
  })
  const sheet = mesh(geo, mat, 'resume-top')
  sheet.position.y = 0.0007
  g.add(sheet)
  // the top sheet is picked up and animated: never merged into the desk's static batches
  // (the sheet beneath it is merged like any other static part)
  sheet.userData.keepSeparate = true
  return { group: g, sheet, flutter }
}

/** Plain paper until the resume's picture is loaded with the scene's textures. */
function blankSheet(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = 4
  const g = c.getContext('2d')!
  g.fillStyle = '#f7f5ef'
  g.fillRect(0, 0, 4, 4)
  return c
}

// ---------------------------------------------------------------------------
// Cables
// ---------------------------------------------------------------------------

export function buildCables(m: MaterialLibrary): Group {
  const g = group('cables')
  const y = TOP
  // computer power: from the port low on the panel's back, across the riser, over the desk edge, into the grass
  g.add(mesh(cableGeometry([
    new Vector3(-0.09, y + 0.157, -0.231),
    new Vector3(-0.088, y + 0.11, -0.262),
    new Vector3(-0.075, y + 0.0885, -0.32),
    new Vector3(-0.035, y + 0.072, -0.386),
    new Vector3(0.03, y + 0.02, -0.4),
    new Vector3(0.1, y + 0.004, -0.392),
    new Vector3(0.12, y - 0.01, -0.405),
    new Vector3(0.13, y - 0.2, -0.43),
    new Vector3(0.18, 0.15, -0.5),
    new Vector3(0.35, 0.01, -0.62),
    new Vector3(0.9, 0.0, -0.9),
  ], 0.0032), m.cableDark))
  // keyboard to computer: gentle loop across the desk, up the riser, to a port on the panel's back
  g.add(mesh(cableGeometry([
    new Vector3(0.0, y + 0.018, 0.02),
    new Vector3(0.02, y + 0.003, -0.03),
    new Vector3(0.09, y + 0.003, -0.07),
    new Vector3(0.14, y + 0.004, -0.085),
    new Vector3(0.17, y + 0.04, -0.093),
    new Vector3(0.18, y + 0.0875, -0.125),
    new Vector3(0.185, y + 0.0875, -0.19),
    new Vector3(0.16, y + 0.11, -0.236),
    new Vector3(0.12, y + 0.17, -0.238),
  ], 0.0022), m.cable))
  // mouse
  g.add(mesh(cableGeometry([
    new Vector3(0.34, y + 0.01, 0.06),
    new Vector3(0.33, y + 0.003, 0.01),
    new Vector3(0.28, y + 0.003, -0.04),
    new Vector3(0.22, y + 0.003, -0.07),
    new Vector3(0.205, y + 0.045, -0.096),
    new Vector3(0.205, y + 0.0868, -0.15),
    new Vector3(0.195, y + 0.0868, -0.205),
    new Vector3(0.15, y + 0.12, -0.239),
    new Vector3(0.138, y + 0.19, -0.238),
  ], 0.0018), m.cable))
  // lamp
  g.add(mesh(cableGeometry([
    new Vector3(0.66, y + 0.012, -0.29),
    new Vector3(0.7, y + 0.004, -0.36),
    new Vector3(0.74, y + 0.0, -0.395),
    new Vector3(0.76, y - 0.05, -0.41),
    new Vector3(0.78, 0.3, -0.45),
    new Vector3(0.82, 0.02, -0.58),
  ], 0.0024), m.cableDark))
  // printer
  g.add(mesh(cableGeometry([
    new Vector3(-0.6, y + 0.03, -0.07),
    new Vector3(-0.62, y + 0.004, -0.14),
    new Vector3(-0.58, y + 0.003, -0.2),
    new Vector3(-0.5, y + 0.003, -0.37),
    new Vector3(-0.49, y - 0.05, -0.405),
    new Vector3(-0.45, 0.2, -0.5),
    new Vector3(-0.3, 0.01, -0.7),
  ], 0.0022), m.cable))
  return g
}

// ---------------------------------------------------------------------------
// Chair and violin
// ---------------------------------------------------------------------------

export function buildChair(m: MaterialLibrary): Group {
  const g = group('chair')
  const r = 0.011
  const side = (sx: number) => {
    const x = sx * 0.21
    const pts = [
      new Vector3(x, 0.012, 0.28),
      new Vector3(x, 0.012, -0.2),
      new Vector3(x, 0.03, -0.26),
      new Vector3(x, 0.12, -0.27),
      new Vector3(x, 0.43, -0.22),
      new Vector3(x, 0.46, -0.18),
      new Vector3(x, 0.46, 0.17),
      new Vector3(x, 0.5, 0.22),
      new Vector3(x, 0.82, 0.26),
    ]
    return mesh(cableGeometry(pts, r, 140, 14), m.chrome)
  }
  g.add(side(-1), side(1))
  g.add(at(mesh(cylinder(r, r, 0.42, 14).rotateZ(Math.PI / 2), m.chrome), 0, 0.012, 0.28))
  g.add(at(mesh(cylinder(r, r, 0.42, 14).rotateZ(Math.PI / 2), m.chrome), 0, 0.46, -0.17))
  // lacquered seat and back panels with a soft curve
  const seat = rbox(0.43, 0.018, 0.4, 0.008, 3)
  const sp = seat.attributes.position
  for (let i = 0; i < sp.count; i++) {
    const z = sp.getZ(i)
    sp.setY(i, sp.getY(i) - 0.02 * Math.cos((z / 0.2) * Math.PI * 0.5))
  }
  seat.computeVertexNormals()
  g.add(at(mesh(seat, m.seat, 'seat'), 0, 0.485, 0.0))
  const back = rbox(0.42, 0.2, 0.014, 0.006, 3)
  const bp = back.attributes.position
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i)
    bp.setZ(i, bp.getZ(i) - 0.035 * (1 - Math.pow(x / 0.21, 2)))
  }
  back.computeVertexNormals()
  g.add(at(mesh(back, m.seat, 'back'), 0, 0.71, 0.24, 0, -0.12))
  return g
}

export function buildViolin(m: MaterialLibrary): Group {
  const g = group('violin')
  // body outline: upper bout, waist (C-bouts), lower bout — 356 mm long
  const s = new Shape()
  const L = 0.356
  const pts: Array<[number, number]> = []
  for (let i = 0; i <= 64; i++) {
    const t = i / 64
    const y = -L / 2 + t * L
    const v = (y + L / 2) / L
    const lower = 0.103 * Math.exp(-Math.pow((v - 0.26) / 0.2, 2))
    const upper = 0.084 * Math.exp(-Math.pow((v - 0.76) / 0.17, 2))
    const waist = 0.058
    let w = Math.max(lower, upper, waist * Math.exp(-Math.pow((v - 0.52) / 0.3, 2)))
    w *= Math.sin(Math.min(1, v * 1.02) * Math.PI) ** 0.32
    pts.push([w, y])
  }
  s.moveTo(0, -L / 2)
  for (const [w, y] of pts) s.lineTo(w, y)
  for (let i = pts.length - 1; i >= 0; i--) s.lineTo(-pts[i][0], pts[i][1])
  const body = extrude(s, 0.038, 0.007, 4, 64)
  const bp = body.attributes.position
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i)
    const z = bp.getZ(i)
    // arching of the top and back plates
    bp.setZ(i, z + Math.sign(z) * 0.006 * Math.max(0, 1 - Math.pow(x / 0.1, 2)))
  }
  body.computeVertexNormals()
  body.rotateX(-Math.PI / 2)
  const bodyMesh = mesh(body, m.varnish, 'violin-body')
  bodyMesh.position.y = 0.025
  g.add(bodyMesh)
  // neck, fingerboard, scroll
  g.add(at(mesh(rbox(0.026, 0.018, 0.13, 0.006), m.varnish), 0, 0.032, -L / 2 - 0.06))
  g.add(at(mesh(rbox(0.03, 0.006, 0.27, 0.002).translate(0, 0, 0), m.ebony), 0, 0.05, -L / 2 + 0.02, 0, 0.05))
  const scroll = mesh(new TorusGeometry(0.012, 0.007, 12, 24, Math.PI * 1.6), m.varnish)
  scroll.rotation.set(0, Math.PI / 2, 0)
  scroll.position.set(0, 0.04, -L / 2 - 0.145)
  g.add(scroll)
  g.add(at(mesh(rbox(0.022, 0.024, 0.05, 0.005), m.varnish), 0, 0.034, -L / 2 - 0.115))
  for (const [x, z] of [[-0.016, -0.1], [0.016, -0.11], [-0.016, -0.125], [0.016, -0.135]]) {
    g.add(at(mesh(cylinder(0.003, 0.004, 0.03, 10).rotateZ(Math.PI / 2), m.ebony), x, 0.036, -L / 2 + z))
  }
  // tailpiece, chinrest, bridge
  g.add(at(mesh(rbox(0.036, 0.006, 0.11, 0.004), m.ebony), 0, 0.056, L / 2 - 0.08))
  g.add(at(mesh(rbox(0.06, 0.012, 0.04, 0.008), m.ebony), -0.03, 0.054, L / 2 - 0.025))
  g.add(at(mesh(rbox(0.042, 0.028, 0.003, 0.001), m.wood), 0, 0.064, 0.02))
  // strings
  for (let i = 0; i < 4; i++) {
    const x = -0.0075 + i * 0.005
    g.add(at(mesh(cylinder(0.00045, 0.00045, 0.33, 4).rotateX(Math.PI / 2), m.aluminium), x, 0.0585, -0.06))
  }
  // f-holes
  for (const sx of [-1, 1]) {
    const f = mesh(rbox(0.004, 0.002, 0.06, 0.0015), m.ebony)
    f.position.set(sx * 0.036, 0.0495, 0.02)
    f.rotation.y = sx * 0.12
    g.add(f)
  }
  // bow alongside
  const bow = group('bow')
  bow.add(at(mesh(cylinder(0.0035, 0.0028, 0.72, 10).rotateX(Math.PI / 2), m.varnish), 0, 0.006, 0))
  bow.add(at(mesh(rbox(0.008, 0.002, 0.64, 0.0008), m.paper), 0, 0.0, 0.0))
  bow.add(at(mesh(rbox(0.01, 0.02, 0.04, 0.003), m.ebony), 0, 0.006, 0.34))
  bow.position.set(0.12, 0.003, -0.02)
  bow.rotation.y = 0.08
  g.add(bow)
  return g
}

/** Collect a flat geometry of an object for ASCII/bounds work (unused meshes are fine). */
export function mergeForBounds(o: Object3D): BufferGeometry | null {
  const geos: BufferGeometry[] = []
  o.updateWorldMatrix(true, true)
  o.traverse((c) => {
    if ((c as Mesh).isMesh) {
      const gm = (c as Mesh).geometry.clone().applyMatrix4((c as Mesh).matrixWorld)
      geos.push(gm.toNonIndexed())
    }
  })
  return geos.length ? mergeGeometries(geos) : null
}
