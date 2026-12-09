/**
 * Instance data for the meadow and the forest, built in the terrain worker so the
 * main thread (and the ASCII loader running on it) never stalls on 300k+ blades.
 *
 * Every ring is bucketed into spatial chunks with their own bounding spheres, so
 * three.js frustum culling skips the grass and trees that are out of view.
 * Placement uses the same seeds and rules as before, so the meadow looks identical.
 */
import { noise, terrainHeight } from './terrainField'

export interface Ring {
  count: number
  rMin: number
  rMax: number
  heightRange: [number, number]
  width: [number, number]
  /** spatial chunk size in metres */
  cell: number
}

/** chunks: [start, count, cx, cy, cz, radius] per chunk */
export interface ChunkedInstances {
  count: number
  attributes: Record<string, { array: Float32Array; size: number }>
  chunks: Float32Array
}

function lcg(seed: number) {
  let s = seed
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) | 0
    return (s >>> 0) / 4294967296
  }
}

/** Sort instances into grid cells and emit per-chunk ranges + bounding spheres. */
function chunked(
  n: number,
  attrs: Record<string, { array: Float32Array; size: number }>,
  xz: (i: number) => [number, number, number],
  cell: number,
  pad: number,
): ChunkedInstances {
  const keys = new Array<number>(n)
  const order = new Array<number>(n)
  for (let i = 0; i < n; i++) {
    const [x, , z] = xz(i)
    const cx = Math.floor(x / cell) + 4096
    const cz = Math.floor(z / cell) + 4096
    keys[i] = cx * 8192 + cz
    order[i] = i
  }
  order.sort((a, b) => keys[a] - keys[b])
  const out: Record<string, { array: Float32Array; size: number }> = {}
  for (const [k, v] of Object.entries(attrs)) {
    const arr = new Float32Array(n * v.size)
    for (let j = 0; j < n; j++) arr.set(v.array.subarray(order[j] * v.size, order[j] * v.size + v.size), j * v.size)
    out[k] = { array: arr, size: v.size }
  }
  const chunks: number[] = []
  let start = 0
  while (start < n) {
    const key = keys[order[start]]
    let end = start
    let sx = 0
    let sy = 0
    let sz = 0
    while (end < n && keys[order[end]] === key) {
      const [x, y, z] = xz(order[end])
      sx += x
      sy += y
      sz += z
      end++
    }
    const count = end - start
    const cx = sx / count
    const cy = sy / count
    const cz = sz / count
    let r = 0
    for (let j = start; j < end; j++) {
      const [x, y, z] = xz(order[j])
      r = Math.max(r, Math.hypot(x - cx, y - cy, z - cz))
    }
    chunks.push(start, count, cx, cy, cz, r + pad)
    start = end
  }
  return { count: n, attributes: out, chunks: new Float32Array(chunks) }
}

export function scatterGrass(ring: Ring, seed: number): ChunkedInstances {
  const offset = new Float32Array(ring.count * 4)
  const shape = new Float32Array(ring.count * 4)
  const tint = new Float32Array(ring.count * 2)
  const rand = lcg(seed)
  let n = 0
  let guard = 0
  while (n < ring.count && guard < ring.count * 6) {
    guard++
    // uniform in area across the annulus
    const r = Math.sqrt(ring.rMin * ring.rMin + rand() * (ring.rMax * ring.rMax - ring.rMin * ring.rMin))
    const a = rand() * Math.PI * 2
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r
    // clumping + bare patches, so the meadow never reads as a carpet
    const clump = noise(x * 0.35, z * 0.35, 201) * 0.6 + noise(x * 1.7, z * 1.7, 202) * 0.4
    if (clump < -0.55 + rand() * 0.3) continue
    const tall = noise(x * 0.09, z * 0.09, 203) * 0.5 + 0.5
    const dry = Math.min(1, Math.max(0, noise(x * 0.06 + 4, z * 0.06, 204) * 0.8 + 0.25 + (rand() - 0.5) * 0.35))
    const h = ring.heightRange[0] + (ring.heightRange[1] - ring.heightRange[0]) * (0.35 + 0.65 * tall) * (0.55 + 0.6 * rand())
    offset[n * 4] = x
    offset[n * 4 + 1] = terrainHeight(x, z) - 0.02
    offset[n * 4 + 2] = z
    offset[n * 4 + 3] = rand()
    shape[n * 4] = rand() * Math.PI * 2
    shape[n * 4 + 1] = h
    shape[n * 4 + 2] = ring.width[0] + (ring.width[1] - ring.width[0]) * rand()
    shape[n * 4 + 3] = 0.15 + rand() * 0.45
    tint[n * 2] = dry
    tint[n * 2 + 1] = rand()
    n++
  }
  // pad: blade height plus the furthest wind lean
  return chunked(
    n,
    { aOffset: { array: offset, size: 4 }, aShape: { array: shape, size: 4 }, aTint: { array: tint, size: 2 } },
    (i) => [offset[i * 4], offset[i * 4 + 1], offset[i * 4 + 2]],
    ring.cell,
    ring.heightRange[1] * 1.6 + 0.2,
  )
}

const srgbToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))
const hex = (h: string) => [1, 3, 5].map((i) => srgbToLinear(parseInt(h.slice(i, i + 2), 16) / 255))

export function scatterFlowers(count: number, radius: number): ChunkedInstances {
  const palette = ['#f4f1e6', '#f2e9b0', '#c9b8e0', '#f0c24a', '#e7e3f2', '#d98a52'].map(hex)
  const offset = new Float32Array(count * 4)
  const shape = new Float32Array(count * 4)
  const color = new Float32Array(count * 3)
  const rand = lcg(77)
  let n = 0
  let guard = 0
  while (n < count && guard < count * 20) {
    guard++
    const r = 1.2 + Math.pow(rand(), 0.7) * radius
    const a = rand() * Math.PI * 2
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r
    // wildflowers grow in loose drifts
    if (noise(x * 0.12, z * 0.12, 301) < 0.1 - rand() * 0.25) continue
    offset[n * 4] = x
    offset[n * 4 + 1] = terrainHeight(x, z) - 0.01
    offset[n * 4 + 2] = z
    offset[n * 4 + 3] = rand()
    shape[n * 4] = rand() * Math.PI * 2
    shape[n * 4 + 1] = 0.32 + rand() * 0.42
    shape[n * 4 + 2] = 1
    shape[n * 4 + 3] = 0.05 + rand() * 0.2
    const c = palette[Math.floor(rand() * palette.length)]
    color[n * 3] = c[0]
    color[n * 3 + 1] = c[1]
    color[n * 3 + 2] = c[2]
    n++
  }
  return chunked(
    n,
    { aOffset: { array: offset, size: 4 }, aShape: { array: shape, size: 4 }, aColor: { array: color, size: 3 } },
    (i) => [offset[i * 4], offset[i * 4 + 1], offset[i * 4 + 2]],
    6,
    1.2,
  )
}

/**
 * Conifer card instances: column-major instance matrices (Y rotation, scale,
 * translation — what Matrix4.compose produced on the main thread before),
 * per-tree tint, sun visibility and atlas variant, chunked on an 800 m grid.
 */
export function treeInstances(trees: Float32Array): ChunkedInstances {
  const count = trees.length / 6
  const matrix = new Float32Array(count * 16)
  const tint = new Float32Array(count * 3)
  const vis = new Float32Array(count)
  const variant = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    const x = trees[i * 6]
    const y = trees[i * 6 + 1]
    const z = trees[i * 6 + 2]
    const sc = trees[i * 6 + 3] * 26
    const rot = trees[i * 6 + 4]
    const sx = sc * (0.85 + 0.3 * Math.sin(i * 1.7))
    const c = Math.cos(rot)
    const s = Math.sin(rot)
    const m = i * 16
    matrix[m] = sx * c
    matrix[m + 2] = -sx * s
    matrix[m + 5] = sc
    matrix[m + 8] = sc * s
    matrix[m + 10] = sc * c
    matrix[m + 12] = x
    matrix[m + 13] = y
    matrix[m + 14] = z
    matrix[m + 15] = 1
    const v = Math.sin(i * 12.9898) * 43758.5453
    const f = v - Math.floor(v)
    tint[i * 3] = 0.8 + f * 0.35
    tint[i * 3 + 1] = 0.84 + f * 0.26
    tint[i * 3 + 2] = 0.82 + (1 - f) * 0.2
    vis[i] = trees[i * 6 + 5]
    variant[i] = Math.floor(f * 4) % 4
  }
  return chunked(
    count,
    { instanceMatrix: { array: matrix, size: 16 }, instanceColor: { array: tint, size: 3 }, aSunVis: { array: vis, size: 1 }, aVariant: { array: variant, size: 1 } },
    (i) => [trees[i * 6], trees[i * 6 + 1] + 12, trees[i * 6 + 2]],
    800,
    40,
  )
}
