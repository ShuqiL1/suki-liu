import { useMemo } from 'react'
import { countRender } from '../../perf/perf'
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Sphere,
  Vector3,
} from 'three'
import { createConiferAtlas } from './forestCards'
import type { Task } from '../../loading/assets'
import { extendMaterial } from '../shaders/extend'
import type { TerrainBuild } from './terrainField'

let terrainData: TerrainBuild | null = null

/** Preload task: builds the valley mesh off the main thread. */
export function terrainTask(angular: number, radial: number, trees: number): Task {
  return {
    label: 'world/valley.heightfield',
    weight: 900_000,
    run: (report) =>
      new Promise((resolve, reject) => {
        const worker = new Worker(new URL('./terrain.worker.ts', import.meta.url), { type: 'module' })
        worker.onmessage = (e) => {
          if (e.data.type === 'progress') report(e.data.f)
          else {
            terrainData = e.data.out as TerrainBuild
            worker.terminate()
            resolve()
          }
        }
        worker.onerror = (err) => reject(err)
        worker.postMessage({ angular, radial, trees })
      }),
  }
}

const terrainFragmentHeader = /* glsl */ `
varying float vSunVis;
varying vec3 vTerrN;
vec3 s2l(vec3 c) { return pow(c, vec3(2.2)); }
// footprint-filtered fbm: octaves finer than a pixel fade out instead of aliasing
float fbmF(vec2 p, float fw) {
  float s = 0.0, a = 0.5, w = 0.0;
  for (int i = 0; i < 5; i++) {
    float k = 1.0 - smoothstep(0.25, 0.6, fw);
    s += a * k * vnoise(p);
    w += a * k;
    p = mat2(1.6, 1.2, -1.2, 1.6) * p; fw *= 2.0; a *= 0.5;
  }
  return w > 0.0 ? s / w : 0.5;
}
vec3 terrPerturb(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy) {
  vec3 vSigmaX = dFdx(surf_pos);
  vec3 vSigmaY = dFdy(surf_pos);
  vec3 R1 = cross(vSigmaY, surf_norm);
  vec3 R2 = cross(surf_norm, vSigmaX);
  float fDet = dot(vSigmaX, R1);
  vec3 vGrad = sign(fDet) * (dHdxy.x * R1 + dHdxy.y * R2);
  vec3 n = abs(fDet) * surf_norm - vGrad;
  return dot(n, n) > 1e-20 ? normalize(n) : surf_norm;
}
float terrRough = 0.95;
float terrBump = 0.0;
`

function createTerrainMaterial() {
  const mat = new MeshStandardMaterial({ color: new Color('#ffffff'), roughness: 0.95, metalness: 0 })
  return extendMaterial(mat, {
    key: 'terrain',
    atmosphere: true,
    vertexHeader: 'attribute float aSunVis;\nvarying float vSunVis;\nvarying vec3 vTerrN;\n',
    vertex: {
      fog_vertex: '$CHUNK\nvSunVis = aSunVis;\nvTerrN = normal;',
    },
    fragmentHeader: terrainFragmentHeader,
    fragment: {
      map_fragment: /* glsl */ `
        vec3 wp = vAtmoWorld;
        vec3 TN = normalize(vTerrN);
        float r = length(wp.xz);
        float fw = length(fwidth(wp.xz));
        float n1 = fbmF(wp.xz / 420.0, fw / 420.0);
        float n2 = fbmF(wp.xz / 95.0, fw / 95.0);
        float n3 = fbmF(wp.xz / 9.0, fw / 9.0);
        float alt = wp.y;
        // procedural crags: metres of relief, faded with distance and footprint
        float crag = smoothstep(500.0, 2500.0, r);
        terrBump = crag * (80.0 * fbmF(wp.xz / 260.0, fw / 260.0) + 26.0 * fbmF(wp.xz / 70.0 + 3.1, fw / 70.0) + 7.0 * fbmF(wp.xz / 18.0, fw / 18.0))
                 + (1.0 - crag) * 0.6 * fbmF(wp.xz / 3.0, fw / 3.0);
        // tree crowns: 12-18 m bumps that catch the low sun on forested slopes
        float treeline0 = 850.0 + 400.0 * (n1 - 0.5);
        float forest0 = smoothstep(780.0, 900.0, r) * (1.0 - smoothstep(treeline0 - 90.0, treeline0 + 40.0, alt));
        float crowns = fbmF(wp.xz / 13.0, fw / 13.0);
        terrBump += forest0 * 9.0 * smoothstep(0.35, 0.75, crowns);
        vec3 dpx = dFdx(wp);
        vec3 dpy = dFdy(wp);
        vec3 bR1 = cross(dpy, TN);
        vec3 bR2 = cross(TN, dpx);
        float bDet = dot(dpx, bR1);
        vec3 nbRaw = abs(bDet) * TN - sign(bDet) * (dFdx(terrBump) * bR1 + dFdy(terrBump) * bR2);
        vec3 NB = dot(nbRaw, nbRaw) > 1e-20 ? normalize(nbRaw) : TN;
        float slope = 1.0 - mix(TN.y, NB.y, 0.7);

        // meadow: patchy greens with drier straw-coloured swathes
        vec3 meadow = mix(s2l(vec3(0.30, 0.38, 0.14)), s2l(vec3(0.43, 0.47, 0.2)), n2);
        meadow = mix(meadow, s2l(vec3(0.58, 0.55, 0.3)), smoothstep(0.55, 0.78, n1) * 0.55);
        meadow *= 0.85 + 0.3 * n3;
        // beneath the dense blades near the desk the ground is in deep shade
        meadow = mix(s2l(vec3(0.2, 0.24, 0.09)), meadow, smoothstep(4.0, 14.0, r));

        vec3 alpine = mix(s2l(vec3(0.40, 0.43, 0.24)), s2l(vec3(0.50, 0.47, 0.3)), n2);
        vec3 forest = s2l(vec3(0.085, 0.14, 0.075)) * (0.55 + 0.8 * crowns) * (0.85 + 0.3 * n2);
        vec3 rock = mix(s2l(vec3(0.3, 0.29, 0.29)), s2l(vec3(0.47, 0.44, 0.41)), n2) * (0.65 + 0.5 * n3);
        vec3 snow = s2l(vec3(0.94, 0.96, 0.99));

        float treeline = 850.0 + 400.0 * (n1 - 0.5);
        float forestMask = smoothstep(780.0, 900.0, r) * (1.0 - smoothstep(treeline - 90.0, treeline + 40.0, alt)) * (1.0 - smoothstep(0.5, 0.72, slope));
        float alpineMask = smoothstep(200.0, 700.0, alt);
        float rockMask = max(smoothstep(0.38, 0.6, slope), smoothstep(treeline + 100.0, treeline + 450.0, alt) * 0.75) * smoothstep(90.0, 300.0, alt);
        float snowLine = 1250.0 + 320.0 * (n1 - 0.5);
        float snowMask = smoothstep(snowLine - 220.0, snowLine + 160.0, alt + 320.0 * (n2 - 0.5)) * (1.0 - smoothstep(0.36, 0.56, slope + 0.1 * (n3 - 0.5)));

        vec3 col = meadow;
        col = mix(col, alpine, alpineMask);
        col = mix(col, forest, forestMask);
        col = mix(col, rock, rockMask * (1.0 - forestMask));
        col = mix(col, snow, snowMask);
        diffuseColor.rgb = col;
        terrRough = mix(0.96, 0.85, rockMask);
        terrRough = mix(terrRough, 0.5, snowMask);

      `,
      roughnessmap_fragment: '$CHUNK\nroughnessFactor = terrRough;',
      normal_fragment_maps: '$CHUNK\nnormal = terrPerturb(-vViewPosition, normal, vec2(dFdx(terrBump), dFdy(terrBump)));',
      lights_fragment_end: '$CHUNK\nreflectedLight.directDiffuse *= vSunVis;\nreflectedLight.directSpecular *= vSunVis;',
    },
  })
}

/** Three crossed vertical quads, normals bent outward so the stand lights like a volume. */
function coniferCardGeometry(): BufferGeometry {
  const pos: number[] = []
  const nor: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  const w = 0.32
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI
    const cx = Math.cos(a)
    const cz = Math.sin(a)
    const base = pos.length / 3
    for (const [sx, y, u, v] of [[-1, 0, 0, 0], [1, 0, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]] as const) {
      pos.push(cx * w * sx, y, cz * w * sx)
      const n = new Vector3(cx * sx, 0.45 + y * 0.35, cz * sx).normalize()
      nor.push(n.x, n.y, n.z)
      uv.push(u, v)
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  const g = new BufferGeometry()
  g.setIndex(idx)
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  return g
}

export function Terrain() {
  countRender('Terrain')
  const objects = useMemo(() => {
    const data = terrainData
    if (!data) return null
    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(data.positions, 3))
    geo.setAttribute('normal', new BufferAttribute(data.normals, 3))
    geo.setAttribute('aSunVis', new BufferAttribute(data.sunVis, 1))
    geo.setIndex(new BufferAttribute(data.index, 1))
    geo.boundingSphere = new Sphere(new Vector3(0, 0, 0), 17000)
    const material = createTerrainMaterial()

    const count = data.trees.length / 6
    const atlas = createConiferAtlas()
    const treeMat = extendMaterial(
      new MeshStandardMaterial({ map: atlas, alphaTest: 0.42, side: DoubleSide, roughness: 0.92, color: new Color('#ffffff') }),
      {
        key: 'conifer-cards',
        atmosphere: true,
        vertexHeader: 'attribute float aSunVis;\nattribute float aVariant;\nvarying float vSunVis;\n',
        vertex: {
          uv_vertex: '$CHUNK\nvMapUv.x = (vMapUv.x + aVariant) * 0.25;',
          fog_vertex: '$CHUNK\nvSunVis = aSunVis;',
        },
        fragmentHeader: 'varying float vSunVis;\n',
        fragment: {
          normal_fragment_begin: '$CHUNK\nnormal = normalize(vNormal);\nnonPerturbedNormal = normal;',
          lights_fragment_end: '$CHUNK\nreflectedLight.directDiffuse *= vSunVis;\nreflectedLight.indirectDiffuse *= 0.85;',
        },
      },
    )
    const cardGeo = coniferCardGeometry()
    const vis = new Float32Array(count)
    const variant = new Float32Array(count)
    const trees = new InstancedMesh(cardGeo, treeMat, Math.max(1, count))
    const m = new Matrix4()
    const q = new Quaternion()
    const up = new Vector3(0, 1, 0)
    const tint = new Color()
    for (let i = 0; i < count; i++) {
      const x = data.trees[i * 6]
      const y = data.trees[i * 6 + 1]
      const z = data.trees[i * 6 + 2]
      const sc = data.trees[i * 6 + 3] * 26
      q.setFromAxisAngle(up, data.trees[i * 6 + 4])
      m.compose(new Vector3(x, y, z), q, new Vector3(sc * (0.85 + 0.3 * Math.sin(i * 1.7)), sc, sc))
      trees.setMatrixAt(i, m)
      const v = Math.sin(i * 12.9898) * 43758.5453
      const f = v - Math.floor(v)
      tint.setRGB(0.8 + f * 0.35, 0.84 + f * 0.26, 0.82 + (1 - f) * 0.2)
      trees.setColorAt(i, tint)
      vis[i] = data.trees[i * 6 + 5]
      variant[i] = Math.floor(f * 4) % 4
    }
    cardGeo.setAttribute('aSunVis', new InstancedBufferAttribute(vis, 1))
    cardGeo.setAttribute('aVariant', new InstancedBufferAttribute(variant, 1))
    trees.computeBoundingSphere()
    return { geo, material, trees }
  }, [])

  if (!objects) return null
  return (
    <group>
      <mesh geometry={objects.geo} material={objects.material} receiveShadow frustumCulled={false} />
      <primitive object={objects.trees} />
    </group>
  )
}
