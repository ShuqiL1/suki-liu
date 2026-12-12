import { useMemo } from 'react'
import { countRender } from '../../perf/perf'
import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshStandardMaterial,
} from 'three'
import { extendMaterial } from '../shaders/extend'
import { shared } from '../shaders/common'
import { chunkGeometries, worldData } from './world'

/** A tapered blade, y in 0..1, taper baked into x. */
function bladeGeometry(segments: number): BufferGeometry {
  const pos: number[] = []
  const idx: number[] = []
  for (let i = 0; i < segments; i++) {
    const t = i / segments
    const w = 0.5 * Math.pow(1 - t, 0.75)
    pos.push(-w, t, 0, w, t, 0)
  }
  pos.push(0, 1, 0)
  for (let i = 0; i < segments - 1; i++) {
    const a = i * 2
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
  }
  const last = (segments - 1) * 2
  idx.push(last, last + 1, segments * 2)
  const g = new BufferGeometry()
  g.setIndex(idx)
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new Float32BufferAttribute(new Array(pos.length).fill(0).map((_, i) => (i % 3 === 2 ? 1 : 0)), 3))
  return g
}

/** Stem + six-petal head. aPart: 0 stem, 1 petals, 2 centre. */
function flowerGeometry(): BufferGeometry {
  const pos: number[] = []
  const part: number[] = []
  const idx: number[] = []
  const push = (x: number, y: number, z: number, p: number) => {
    pos.push(x, y, z)
    part.push(p)
    return part.length - 1
  }
  // stem (two crossed thin quads)
  for (const rot of [0, Math.PI / 2]) {
    const c = Math.cos(rot) * 0.006
    const s = Math.sin(rot) * 0.006
    const a = push(-c, 0, -s, 0)
    const b = push(c, 0, s, 0)
    const d = push(-c * 0.6, 1, -s * 0.6, 0)
    const e = push(c * 0.6, 1, s * 0.6, 0)
    idx.push(a, b, d, b, e, d)
  }
  // petals: a flat star in xz, cupped slightly
  const centre = push(0, 1.02, 0, 2)
  const petals = 6
  for (let i = 0; i < petals; i++) {
    const a0 = (i / petals) * Math.PI * 2
    const a1 = a0 + 0.42
    const a2 = a0 - 0.42
    const tip = push(Math.cos(a0) * 0.06, 1.035, Math.sin(a0) * 0.06, 1)
    const l = push(Math.cos(a1) * 0.025, 1.015, Math.sin(a1) * 0.025, 1)
    const r = push(Math.cos(a2) * 0.025, 1.015, Math.sin(a2) * 0.025, 1)
    idx.push(centre, l, tip, centre, tip, r)
  }
  const g = new BufferGeometry()
  g.setIndex(idx)
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('aPart', new Float32BufferAttribute(part, 1))
  g.setAttribute('normal', new Float32BufferAttribute(new Array(pos.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
  return g
}

const bendGLSL = /* glsl */ `
  float bAng = aShape.x;
  float bH = aShape.y;
  float bW = aShape.z;
  float bCurl = aShape.w;
  float cA = cos(bAng);
  float sA = sin(bAng);
  float tB = clamp(position.y, 0.0, 1.0);
  vec3 lp = vec3(position.x * bW, position.y * bH, position.z * bW);
  float droop = bCurl * tB * tB * bH;
  lp.z += droop;
  lp.y -= droop * 0.4 * tB;
  lp = vec3(cA * lp.x + sA * lp.z, lp.y, -sA * lp.x + cA * lp.z);
  vec2 wnd = windAt(aOffset.xz);
  float flutter = sin(uTime * (2.1 + aOffset.w * 1.9) + aOffset.w * 40.0 + aOffset.x * 0.8) * 0.07 * (0.6 + wnd.x);
  float bend = (wnd.x + flutter) * tB * tB;
  vec3 wdir = vec3(uWindDir.x, 0.0, uWindDir.y);
  lp += wdir * bend * bH * 0.85;
  lp.y -= bend * bend * bH * 0.32;
  vec3 transformed = aOffset.xyz + lp;
  vBladeT = tB;
  vCrest = wnd.y * tB;
  vRand = aOffset.w;
`

function createGrassMaterial(): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({ color: new Color('#ffffff'), roughness: 0.58, metalness: 0, side: DoubleSide })
  return extendMaterial(mat, {
    key: 'grass',
    wind: true,
    atmosphere: true,
    translucency: true,
    uniforms: { uGrassSun: shared.uGrassSun },
    vertexHeader: /* glsl */ `
      attribute vec4 aOffset;
      attribute vec4 aShape;
      attribute vec2 aTint;
      varying float vBladeT;
      varying float vCrest;
      varying float vRand;
      varying float vDry;
    `,
    vertex: {
      beginnormal_vertex: /* glsl */ `
        vec3 bn = normalize(vec3(position.x * 2.4, 0.0, 1.0));
        float ca = cos(aShape.x), sa = sin(aShape.x);
        bn = vec3(ca * bn.x + sa * bn.z, 0.0, -sa * bn.x + ca * bn.z);
        // bias toward up so the meadow lights like a canopy rather than a picket fence
        vec3 objectNormal = normalize(mix(bn, vec3(0.0, 1.0, 0.0), 0.55));
        vDry = aTint.x;
      `,
      begin_vertex: bendGLSL,
    },
    fragmentHeader: /* glsl */ `
      uniform float uGrassSun;
      varying float vBladeT;
      varying float vCrest;
      varying float vRand;
      varying float vDry;
    `,
    fragment: {
      normal_fragment_begin: '$CHUNK\nnormal = normalize(vNormal);\nnonPerturbedNormal = normal;',
      color_fragment: /* glsl */ `
        float tt = vBladeT;
        // up close the base sits in the canopy's shade; far away it blends into the sward
        float farK = smoothstep(12.0, 60.0, length(vAtmoWorld - cameraPosition));
        tt = mix(tt, 0.55 + 0.45 * tt, farK);
        vec3 baseC = vec3(0.028, 0.045, 0.012);
        vec3 midC = mix(vec3(0.085, 0.15, 0.03), vec3(0.17, 0.18, 0.055), vDry);
        vec3 tipC = mix(vec3(0.25, 0.32, 0.085), vec3(0.46, 0.4, 0.17), vDry);
        vec3 gc = mix(baseC, midC, smoothstep(0.0, 0.45, tt));
        gc = mix(gc, tipC, smoothstep(0.45, 1.0, tt));
        gc *= 0.82 + 0.36 * vRand;
        gc = mix(gc, gc * 1.3 + vec3(0.02, 0.022, 0.008), clamp(vCrest, 0.0, 1.0) * 0.55);
        diffuseColor.rgb = gc;
      `,
      lights_fragment_end: /* glsl */ `$CHUNK
        float farO = smoothstep(12.0, 60.0, length(vAtmoWorld - cameraPosition));
        float occl = mix(mix(0.22, 1.0, smoothstep(0.0, 0.75, vBladeT)), 1.0, farO * 0.7);
        reflectedLight.indirectDiffuse *= occl;
        reflectedLight.indirectSpecular *= occl;
        reflectedLight.directDiffuse *= mix(0.4, 1.0, smoothstep(0.0, 0.6, vBladeT));
        reflectedLight.directDiffuse += gTrans * diffuseColor.rgb * 1.6 * smoothstep(0.15, 1.0, vBladeT);
        reflectedLight.directDiffuse *= uGrassSun;
      `,
    },
  })
}

function createFlowerMaterial(): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({ color: new Color('#ffffff'), roughness: 0.6, metalness: 0, side: DoubleSide })
  return extendMaterial(mat, {
    key: 'flowers',
    wind: true,
    atmosphere: true,
    translucency: true,
    vertexHeader: /* glsl */ `
      attribute vec4 aOffset;
      attribute vec4 aShape;
      attribute vec3 aColor;
      attribute float aPart;
      varying float vBladeT;
      varying float vCrest;
      varying float vRand;
      varying float vPart;
      varying vec3 vPetal;
    `,
    vertex: {
      beginnormal_vertex: /* glsl */ `
        vec3 objectNormal = aPart > 0.5 ? vec3(0.0, 1.0, 0.0) : normalize(vec3(0.3, 0.6, 1.0));
        vPart = aPart;
        vPetal = aColor;
      `,
      begin_vertex: bendGLSL.replace('lp.y -= droop * 0.4 * tB;', 'lp.y -= droop * 0.4 * tB;\n  if (aPart > 0.5) { lp.xz = position.xz * 0.55 * (0.8 + aOffset.w * 0.5); lp.y = position.y * bH; lp.z += droop; }'),
    },
    fragmentHeader: /* glsl */ `
      varying float vBladeT;
      varying float vCrest;
      varying float vRand;
      varying float vPart;
      varying vec3 vPetal;
    `,
    fragment: {
      normal_fragment_begin: '$CHUNK\nnormal = normalize(vNormal);\nnonPerturbedNormal = normal;',
      color_fragment: /* glsl */ `
        vec3 stem = vec3(0.08, 0.14, 0.03);
        vec3 c = vPart > 1.5 ? vec3(0.75, 0.55, 0.08) : (vPart > 0.5 ? vPetal : stem);
        diffuseColor.rgb = c;
      `,
      lights_fragment_end: '$CHUNK\nreflectedLight.directDiffuse += gTrans * diffuseColor.rgb * 0.8 * step(0.5, vPart);',
    },
  })
}

export function Vegetation() {
  countRender('Vegetation')
  const meshes = useMemo(() => {
    const world = worldData.current
    if (!world) return []
    const grassMat = createGrassMaterial()
    const flowerMat = createFlowerMaterial()
    const out: Mesh[] = []
    // three LOD rings: detailed blades near the desk, simpler and wider ones further out
    const rings: Array<[typeof world.near, number, boolean]> = [
      [world.near, 6, true],
      [world.far, 3, false],
      [world.horizon, 2, false],
    ]
    for (const [data, segments, shadows] of rings) {
      for (const g of chunkGeometries(bladeGeometry(segments), data)) {
        const m = new Mesh(g, grassMat)
        // the sun's shadow frustum only spans the workspace: beyond the near ring, skip the lookups
        m.receiveShadow = shadows
        out.push(m)
      }
    }
    for (const g of chunkGeometries(flowerGeometry(), world.flowers)) {
      const m = new Mesh(g, flowerMat)
      m.receiveShadow = true
      out.push(m)
    }
    for (const m of out) {
      m.castShadow = false
      m.frustumCulled = true
      m.matrixAutoUpdate = false
      m.updateMatrix()
    }
    return out
  }, [])

  return (
    <group>
      {meshes.map((m, i) => (
        <primitive key={i} object={m} />
      ))}
    </group>
  )
}
