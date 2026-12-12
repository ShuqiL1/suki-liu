/**
 * The single height function for the whole valley: a flat meadow around the desk,
 * forested foothills from ~400 m and layered snow peaks from ~2 km out.
 * Shared by the terrain worker (mesh, normals, sun visibility, tree placement).
 */

/** Direction towards the sun, for the baked shadows of the distant terrain (set by the worker). */
const SUN = (() => {
  const x = -0.8
  const y = 0.36
  const z = 0.33
  const l = Math.hypot(x, y, z)
  return { x: x / l, y: y / l, z: z / l }
})()

export function setTerrainSun(x: number, y: number, z: number) {
  const l = Math.hypot(x, y, z)
  SUN.x = x / l
  SUN.y = y / l
  SUN.z = z / l
  SUN_HLEN = Math.hypot(SUN.x, SUN.z)
  SUN_RISE = SUN.y / SUN_HLEN
}

function hash(ix: number, iz: number, seed: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

/** Value noise in [-1, 1] with analytic derivatives written into `d`. */
function noised(x: number, z: number, seed: number, d: Float64Array): number {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const fx = x - ix
  const fz = z - iz
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10)
  const dux = 30 * fx * fx * (fx * (fx - 2) + 1)
  const duz = 30 * fz * fz * (fz * (fz - 2) + 1)
  const a = hash(ix, iz, seed) * 2 - 1
  const b = hash(ix + 1, iz, seed) * 2 - 1
  const c = hash(ix, iz + 1, seed) * 2 - 1
  const e = hash(ix + 1, iz + 1, seed) * 2 - 1
  const k1 = b - a
  const k2 = c - a
  const k4 = a - b - c + e
  d[0] = dux * (k1 + k4 * uz)
  d[1] = duz * (k2 + k4 * ux)
  return a + k1 * ux + k2 * uz + k4 * ux * uz
}

const tmp = new Float64Array(2)

export function noise(x: number, z: number, seed = 0): number {
  return noised(x, z, seed, tmp)
}

/** IQ-style "eroded" fbm: octaves are damped where the slope is already steep. */
function erodedFbm(x: number, z: number, octaves: number, seed: number): number {
  let sum = 0
  let amp = 1
  let dx = 0
  let dz = 0
  let px = x
  let pz = z
  for (let i = 0; i < octaves; i++) {
    const n = noised(px, pz, seed + i, tmp)
    dx += tmp[0]
    dz += tmp[1]
    sum += (amp * n) / (1 + dx * dx + dz * dz)
    amp *= 0.5
    const nx = 1.6 * px - 1.2 * pz
    const nz = 1.2 * px + 1.6 * pz
    px = nx
    pz = nz
  }
  return sum
}

/** Ridged multifractal for knife-edge alpine crests. */
function ridged(x: number, z: number, octaves: number, seed: number): number {
  let sum = 0
  let amp = 0.5
  let weight = 1
  let px = x
  let pz = z
  for (let i = 0; i < octaves; i++) {
    let n = 1 - Math.abs(noised(px, pz, seed + 31 * i, tmp))
    n *= n
    n *= weight
    weight = Math.min(1, Math.max(0, n * 1.6))
    sum += n * amp
    amp *= 0.5
    const nx = 1.7 * px - 1.0 * pz
    const nz = 1.0 * px + 1.7 * pz
    px = nx
    pz = nz
  }
  return sum
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/**
 * Height in metres above the meadow. `detail` trades octaves for speed
 * (full for the mesh, coarse for shadow marching).
 */
export function terrainHeight(x: number, z: number, detail = 1): number {
  const r = Math.hypot(x, z)
  const oct = detail >= 1 ? 1 : 0

  // Meadow: soft swells, perfectly level under the desk.
  const flat = smoothstep(4, 60, r)
  let h = flat * (1.6 * noise(x / 110, z / 110, 3) + 0.45 * noise(x / 31, z / 31, 4))
  h += smoothstep(120, 1100, r) * 30 * (noise(x / 520, z / 520, 5) * 0.5 + 0.5)

  // Direction weighting: the grandest range rises in front of the desk (-Z).
  const front = r > 1 ? Math.max(0, -z / r) : 0
  const side = r > 1 ? Math.abs(x / r) : 0

  // Layered ranges whose angular height grows with distance, so each layer
  // peeks over the one in front: forested foothills, a mid range, the high peaks.
  const lift = 0.5 + 0.65 * front + 0.12 * side

  const foot = smoothstep(600, 1500, r) * (1 - 0.45 * smoothstep(2600, 6000, r))
  if (foot > 0) {
    const f = erodedFbm(x / 900, z / 900, 4 + oct * 3, 11) * 0.5 + 0.5
    h += foot * (35 + 115 * f) * (0.75 + 0.4 * front)
  }

  const mid = smoothstep(1900, 4200, r)
  if (mid > 0) {
    const m = erodedFbm(x / 1800 + 3.7, z / 1800 - 1.3, 4 + oct * 3, 17) * 0.5 + 0.5
    h += mid * lift * (220 + 520 * m)
  }

  const high = smoothstep(4400, 8200, r)
  if (high > 0) {
    // domain-warped ridges: knife-edge crests, couloirs and hanging buttresses
    const wx = x + 900 * noise(x / 3100, z / 3100, 23)
    const wz = z + 900 * noise(x / 3100 + 5.2, z / 3100, 24)
    const mass = erodedFbm(wx / 4600 + 7.3, wz / 4600 - 2.1, 3 + oct * 2, 21) * 0.5 + 0.5
    const crest = ridged(wx / 2300, wz / 2300, 5 + oct * 3, 41)
    h += high * lift * (330 * mass + 1800 * Math.pow(crest, 1.35) * (0.45 + 0.75 * mass))
  }

  // Far backdrop so no horizon gaps appear between the ranges.
  const far = smoothstep(9000, 15000, r)
  if (far > 0) {
    h += far * (600 + 1300 * ridged(x / 5200 + 3.1, z / 5200, 3 + oct, 71))
  }
  return h
}

let SUN_HLEN = Math.hypot(SUN.x, SUN.z)
let SUN_RISE = SUN.y / SUN_HLEN

/** Soft horizon shadow: march toward the low sun over a coarse version of the field. */
function sunVisibility(x: number, z: number, h: number, r: number): number {
  let vis = 1
  let t = Math.max(20, r * 0.01)
  for (let s = 0; s < 26 && vis > 0.01; s++) {
    const sx = x + (SUN.x / SUN_HLEN) * t
    const sz = z + (SUN.z / SUN_HLEN) * t
    const rayH = h + t * SUN_RISE
    const th = terrainHeight(sx, sz, 0)
    vis = Math.min(vis, Math.max(0, Math.min(1, (14 * (rayH - th)) / t)))
    t *= 1.32
    if (t > 9000) break
  }
  return vis
}

export interface TerrainBuild {
  positions: Float32Array
  normals: Float32Array
  sunVis: Float32Array
  index: Uint32Array
  trees: Float32Array // x, y, z, scale, rotation, sunVis
}

/** Log-polar grid: dense near the desk, sparse at the horizon — matches perspective. */
export function buildTerrain(
  angular: number,
  radial: number,
  treeCount: number,
  report: (f: number) => void,
): TerrainBuild {
  const R0 = 0.6
  const RMAX = 16000
  const ringCount = radial + 1 // ring 0 = centre point
  const vertCount = 1 + radial * angular
  const positions = new Float32Array(vertCount * 3)
  const normals = new Float32Array(vertCount * 3)
  const sunVis = new Float32Array(vertCount)

  positions[0] = 0
  positions[1] = terrainHeight(0, 0)
  positions[2] = 0
  normals[1] = 1
  sunVis[0] = 1

  for (let i = 1; i < ringCount; i++) {
    const r = R0 * Math.pow(RMAX / R0, (i - 1) / (radial - 1))
    const eps = Math.max(0.05, r * 0.0025)
    for (let j = 0; j < angular; j++) {
      const a = (j / angular) * Math.PI * 2
      const x = Math.cos(a) * r
      const z = Math.sin(a) * r
      const h = terrainHeight(x, z)
      const v = 1 + (i - 1) * angular + j
      positions[v * 3] = x
      positions[v * 3 + 1] = h
      positions[v * 3 + 2] = z
      const hx = terrainHeight(x + eps, z) - h
      const hz = terrainHeight(x, z + eps) - h
      const nx = -hx / eps
      const nz = -hz / eps
      const nl = Math.hypot(nx, 1, nz)
      normals[v * 3] = nx / nl
      normals[v * 3 + 1] = 1 / nl
      normals[v * 3 + 2] = nz / nl

      sunVis[v] = r > 250 ? sunVisibility(x, z, h, r) : 1
    }
    if (i % 8 === 0) report((i / ringCount) * 0.85)
  }

  const quads = (radial - 1) * angular
  const index = new Uint32Array(angular * 3 + quads * 6)
  let k = 0
  for (let j = 0; j < angular; j++) {
    const a = 1 + j
    const b = 1 + ((j + 1) % angular)
    index[k++] = 0
    index[k++] = b
    index[k++] = a
  }
  for (let i = 1; i < radial; i++) {
    const row0 = 1 + (i - 1) * angular
    const row1 = 1 + i * angular
    for (let j = 0; j < angular; j++) {
      const j1 = (j + 1) % angular
      const a = row0 + j
      const b = row0 + j1
      const c = row1 + j
      const d = row1 + j1
      index[k++] = a
      index[k++] = b
      index[k++] = c
      index[k++] = b
      index[k++] = d
      index[k++] = c
    }
  }

  // Conifers: forest edge around the meadow and up the foothills, below tree line.
  const trees = new Float32Array(treeCount * 6)
  let placed = 0
  let attempts = 0
  let seed = 12345
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    return (seed >>> 0) / 4294967296
  }
  while (placed < treeCount && attempts < treeCount * 60) {
    attempts++
    // Bias towards the visible front half and the nearer forest edge.
    const r = 760 + Math.pow(rand(), 1.45) * 3900
    let a = rand() * Math.PI * 2
    if (rand() < 0.78) a = -Math.PI / 2 + (rand() - 0.5) * Math.PI * 0.9
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r
    // ragged forest edge and stands separated by glades
    const edgeR = 820 + 260 * noise(Math.cos(a) * 3, Math.sin(a) * 3, 95) + 120 * noise(a * 9, 1.5, 96)
    if (r < edgeR) continue
    const stand = noise(x / 380, z / 380, 93) * 0.7 + noise(x / 110, z / 110, 94) * 0.3
    if (stand < -0.3 + 0.2 * rand()) continue
    const h = terrainHeight(x, z, 0)
    const e = 6
    const sx = (terrainHeight(x + e, z, 0) - h) / e
    const sz = (terrainHeight(x, z + e, 0) - h) / e
    const slope = Math.hypot(sx, sz)
    const treeline = 850 + 200 * noise(x / 900, z / 900, 91)
    if (slope > 0.95 || h > treeline - 40 * rand()) continue
    const hf = terrainHeight(x, z)
    trees[placed * 6] = x
    trees[placed * 6 + 1] = hf - 0.8
    trees[placed * 6 + 2] = z
    // smaller near the tree line, occasional veterans
    const alpine = 1 - 0.45 * smoothstep(treeline - 350, treeline, h)
    trees[placed * 6 + 3] = (0.5 + Math.pow(rand(), 1.6) * 0.8) * alpine
    trees[placed * 6 + 4] = rand() * Math.PI * 2
    trees[placed * 6 + 5] = sunVisibility(x, z, hf + 8, r)
    placed++
  }
  report(1)
  return { positions, normals, sunVis, index, trees: trees.subarray(0, placed * 6) }
}
