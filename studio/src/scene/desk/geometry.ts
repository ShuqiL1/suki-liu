import {
  BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  Material,
  Mesh,
  Object3D,
  Shape,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

/** Rounded box centred at origin. Radius is clamped to the smallest half-extent. */
export function rbox(w: number, h: number, d: number, r: number, seg = 4): BufferGeometry {
  const rr = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4)
  return new RoundedBoxGeometry(w, h, d, seg, Math.max(rr, 1e-4))
}

/** Rounded rectangle outline for extrusion (x, y in metres). */
export function roundedRectShape(w: number, h: number, r: number): Shape {
  const s = new Shape()
  const x = -w / 2
  const y = -h / 2
  s.moveTo(x + r, y)
  s.lineTo(x + w - r, y)
  s.quadraticCurveTo(x + w, y, x + w, y + r)
  s.lineTo(x + w, y + h - r)
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  s.lineTo(x + r, y + h)
  s.quadraticCurveTo(x, y + h, x, y + h - r)
  s.lineTo(x, y + r)
  s.quadraticCurveTo(x, y, x + r, y)
  return s
}

/**
 * Extrude a 2D profile along +Z (depth) with a soft bevel, then centre it on Z.
 * Use for wedge housings, folders, bookends — anything with a designed silhouette.
 */
export function extrude(shape: Shape, depth: number, bevel = 0.003, segments = 3, curveSegments = 12): BufferGeometry {
  const g = new ExtrudeGeometry(shape, {
    depth: Math.max(1e-4, depth - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: segments,
    bevelOffset: bevel > 0 ? -bevel : 0,
    curveSegments,
  })
  g.translate(0, 0, -depth / 2 + bevel)
  g.computeVertexNormals()
  return g
}

/** Revolve a (radius, y) profile around Y. */
export function lathe(profile: Array<[number, number]>, segments = 48): BufferGeometry {
  return new LatheGeometry(
    profile.map(([r, y]) => new Vector2(Math.max(r, 0), y)),
    segments,
  )
}

export function cylinder(rTop: number, rBottom: number, h: number, seg = 32): BufferGeometry {
  return new CylinderGeometry(rTop, rBottom, h, seg, 1)
}

/** Smooth cable/tube through points. */
export function cableGeometry(points: Vector3[], radius: number, tubular = 96, radial = 10): BufferGeometry {
  const curve = new CatmullRomCurve3(points, false, 'catmullrom', 0.5)
  return new TubeGeometry(curve, tubular, radius, radial, false)
}

/** A thin sheet with a gentle curl, subdivided so it can flutter. */
export function sheetGeometry(w: number, d: number, segX = 16, segZ = 20, curl = 0.0): BufferGeometry {
  const g = new BufferGeometry()
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  for (let j = 0; j <= segZ; j++) {
    for (let i = 0; i <= segX; i++) {
      const u = i / segX
      const v = j / segZ
      const x = (u - 0.5) * w
      const z = (v - 0.5) * d
      const y = curl * Math.pow(Math.max(0, v - 0.75) / 0.25, 2)
      pos.push(x, y, z)
      uv.push(u, 1 - v)
    }
  }
  for (let j = 0; j < segZ; j++) {
    for (let i = 0; i < segX; i++) {
      const a = j * (segX + 1) + i
      const b = a + 1
      const c = a + segX + 1
      const e = c + 1
      idx.push(a, c, b, b, c, e)
    }
  }
  g.setIndex(idx)
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.computeVertexNormals()
  return g
}

/** Mesh factory: casts and receives shadows by default. */
export function mesh(geo: BufferGeometry, mat: Material, name?: string): Mesh {
  const m = new Mesh(geo, mat)
  m.castShadow = true
  m.receiveShadow = true
  if (name) m.name = name
  return m
}

export function at<T extends Object3D>(o: T, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0): T {
  o.position.set(x, y, z)
  o.rotation.set(rx, ry, rz)
  return o
}

export function group(name: string, ...children: Object3D[]): Group {
  const g = new Group()
  g.name = name
  if (children.length) g.add(...children)
  return g
}
