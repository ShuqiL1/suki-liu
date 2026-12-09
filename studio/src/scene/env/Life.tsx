import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Points,
  ShaderMaterial,
  Vector3,
} from 'three'
import { DESK } from '../../config'
import { shared } from '../shaders/common'

/** A gull-wing silhouette: body plus two hinged wings. */
function makeBird(material: MeshStandardMaterial | MeshBasicMaterial, span: number) {
  const bird = new Group()
  const wingGeo = new BufferGeometry()
  wingGeo.setAttribute(
    'position',
    new Float32BufferAttribute([0, 0, -0.08, 0, 0, 0.12, 0.5, 0.02, 0.02, 0, 0, 0.12, 0.5, 0.02, 0.02, 0.85, -0.04, -0.06], 3),
  )
  wingGeo.computeVertexNormals()
  // every geometry needs normals: a lit material without them shades to NaN, which bloom spreads across the frame
  const bodyGeo = new BufferGeometry().setAttribute('position', new Float32BufferAttribute([0, 0, -0.25, 0.05, 0, 0.18, -0.05, 0, 0.18, 0, 0.04, 0.05, 0.05, 0, 0.18, -0.05, 0, 0.18], 3))
  bodyGeo.computeVertexNormals()
  const body = new Mesh(bodyGeo, material)
  const left = new Group()
  const right = new Group()
  const lw = new Mesh(wingGeo, material)
  const rw = new Mesh(wingGeo, material)
  rw.scale.x = -1
  left.add(lw)
  right.add(rw)
  bird.add(body, left, right)
  bird.scale.setScalar(span)
  return { bird, left, right }
}

interface Flock {
  root: Group
  birds: Array<{ bird: Group; left: Group; right: Group; offset: Vector3; phase: number }>
}

function makeFlock(material: MeshStandardMaterial | MeshBasicMaterial, span: number, count: number, spread: number): Flock {
  const root = new Group()
  const birds = Array.from({ length: count }, (_, i) => {
    const b = makeBird(material, span)
    const offset = new Vector3((i - count / 2) * spread * 0.6, Math.sin(i * 2.3) * spread * 0.25, Math.abs(i - count / 2) * spread * 0.9)
    root.add(b.bird)
    return { ...b, offset, phase: i * 1.37 }
  })
  return { root, birds }
}

const BIRD_PERIOD = 26

/** True while the birds' shadows are crossing the workspace: the only time the sun's shadow map must re-render. */
export const birdShadow = { active: false }
const ground = new Vector3()
/** ?birdt=<seconds> pins the flock's clock for visual checks (22.7 puts the shadow on the desk). */
const BIRD_T = parseFloat(new URLSearchParams(location.search).get('birdt') ?? '')

/**
 * Birds cross the distant sky every ~26 s. A second, invisible flock lives on
 * layer 1 — only the sun's shadow camera sees it — and is timed so its shadows
 * sweep across the desk, monitor and books as the visible birds pass.
 */
export function Birds() {
  const { visible, shadow } = useMemo(() => {
    const mat = new MeshStandardMaterial({ color: new Color('#2b2a28'), roughness: 0.9, side: DoubleSide })
    const visible = makeFlock(mat, 1.5, 6, 3.2)
    const shadowMat = new MeshBasicMaterial({ color: '#000', side: DoubleSide })
    const shadow = makeFlock(shadowMat, 0.8, 3, 1.1)
    shadow.root.traverse((o) => {
      o.layers.set(1)
      if ((o as Mesh).isMesh) (o as Mesh).castShadow = true
    })
    return { visible, shadow }
  }, [])

  useFrame(({ clock }) => {
    const t = (Number.isFinite(BIRD_T) ? BIRD_T : clock.elapsedTime) + 9
    const cycle = (t % BIRD_PERIOD) / BIRD_PERIOD
    const active = cycle < 0.42
    const k = cycle / 0.42
    visible.root.visible = active
    // the shadow sweep is brief: birds move ~4 m/s at desk scale
    const ks = (k - 0.44) / 0.16
    shadow.root.visible = active && ks > 0 && ks < 1
    // keep re-rendering for a beat after they leave so the last shadow clears
    birdShadow.active = active && ks > -0.05 && ks < 1.1
    if (!active) return
    // visible: left-to-right across the range, slightly descending
    const vx = -120 + k * 240
    visible.root.position.set(vx, 22 - k * 5 + Math.sin(k * 6) * 1.5, -95 + Math.sin(k * 3) * 8)
    visible.root.rotation.set(0, -Math.PI / 2 + 0.15, 0.05)
    // shadow casters: their shadow footprint crosses the desk around k≈0.5
    const L = shared.uSunDir.value
    const h = 5.5
    const sx = -3.2 + Math.min(1, Math.max(0, ks)) * 6.4
    ground.set(sx, DESK.height, 0.5 - ks * 0.9)
    shadow.root.position.copy(ground).addScaledVector(L, h / L.y)
    shadow.root.rotation.set(0, -Math.PI / 2 + 0.3, 0)
    for (const f of [visible, shadow]) {
      for (const b of f.birds) {
        const flap = Math.sin(t * 9 + b.phase) * 0.55 + 0.1
        b.left.rotation.z = flap
        b.right.rotation.z = -flap
        b.bird.position.copy(b.offset)
        b.bird.position.y += Math.sin(t * 2 + b.phase) * 0.3 * (f === visible ? 4 : 0.2)
      }
    }
  })

  return (
    <group>
      <primitive object={visible.root} />
      <primitive object={shadow.root} />
    </group>
  )
}

/** Dust and pollen drifting through the sunlight around the desk. */
export function Pollen({ count }: { count: number }) {
  const points = useMemo(() => {
    const pos = new Float32Array(count * 3)
    const seed = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 4.5
      pos[i * 3 + 1] = 0.2 + Math.random() * 1.9
      pos[i * 3 + 2] = (Math.random() - 0.5) * 4
      seed[i] = Math.random()
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(pos, 3))
    g.setAttribute('aSeed', new Float32BufferAttribute(seed, 1))
    const m = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uTime: shared.uTime, uSunDir: shared.uSunDir, uWindDir: shared.uWindDir, uPixelRatio: { value: Math.min(2, devicePixelRatio) } },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform float uTime;
        uniform vec2 uWindDir;
        uniform float uPixelRatio;
        uniform vec3 uSunDir;
        varying float vGlow;
        void main() {
          vec3 p = position;
          float t = uTime * (0.06 + aSeed * 0.05);
          p.x += sin(t * 3.1 + aSeed * 20.0) * 0.25 + uWindDir.x * mod(uTime * 0.05 + aSeed * 4.0, 4.0) - uWindDir.x * 2.0;
          p.z += cos(t * 2.3 + aSeed * 13.0) * 0.25 + uWindDir.y * mod(uTime * 0.05 + aSeed * 4.0, 4.0) - uWindDir.y * 2.0;
          p.y += sin(t * 4.0 + aSeed * 7.0) * 0.12;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          vec3 viewDir = normalize(p - cameraPosition);
          vGlow = 0.25 + pow(max(dot(viewDir, -uSunDir), 0.0), 3.0) * 1.6;
          gl_PointSize = (1.5 + aSeed * 2.5) * uPixelRatio * (1.4 / -mv.z);
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vGlow;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d);
          gl_FragColor = vec4(vec3(1.0, 0.92, 0.75) * vGlow * a * 0.55, 1.0);
        }
      `,
    })
    const p = new Points(g, m)
    p.frustumCulled = false
    return p
  }, [count])
  return <primitive object={points} />
}
