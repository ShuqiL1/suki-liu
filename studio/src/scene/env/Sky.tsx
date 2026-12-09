import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry } from 'three'
import { noiseGLSL, shared } from '../shaders/common'

/**
 * Late-afternoon sky dome: Rayleigh-ish gradient, warm forward scattering around
 * the sun and a layer of soft cumulus that drifts with the wind.
 */
export function Sky() {
  const ref = useRef<Mesh>(null)
  const material = useMemo(
    () =>
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        defines: { NOISE_ALU: '' },
        uniforms: {
          uTime: shared.uTime,
          uSunDir: shared.uSunDir,
          uSunColor: shared.uSunColor,
          uZenith: { value: new Color(0.07, 0.2, 0.56) },
          uHorizon: { value: new Color(0.5, 0.63, 0.8) },
          uHazeColor: shared.uHazeColor,
          uCloudCover: { value: 0.5 },
          uWind: { value: shared.uWindDir.value },
        },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = position;
            vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            gl_Position = p.xyww;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform vec3 uZenith;
          uniform vec3 uHorizon;
          uniform vec3 uHazeColor;
          uniform float uCloudCover;
          uniform vec2 uWind;
          varying vec3 vDir;
          ${noiseGLSL}
          // fair-weather cumulus: billowy cells with crisp tops and soft, flat bases
          float cloudDensity(vec2 p) {
            vec2 q = p + vec2(fbm4(p * 0.35 + 3.1), fbm4(p * 0.35 - 1.7)) * 0.55;
            float cells = fbm4(q * 0.7);
            float billow = 1.0 - abs(fbm4(q * 2.6 + 7.0) * 2.0 - 1.0);
            float n = cells * 0.72 + billow * 0.28;
            return smoothstep(1.0 - uCloudCover, 1.0 - uCloudCover + 0.16, n);
          }
          void main() {
            vec3 rd = normalize(vDir);
            float y = rd.y;
            float s = max(dot(rd, uSunDir), 0.0);
            float t = pow(clamp(y, 0.0, 1.0), 0.42);
            vec3 sky = mix(uHorizon, uZenith, t);
            // warm, dusty glow toward the low sun and a brighter horizon band
            sky += uSunColor * (pow(s, 5.0) * 0.32 + pow(s, 48.0) * 0.6);
            sky = mix(sky, uHazeColor * 1.15, exp(-max(y, 0.0) * 14.0) * 0.55);
            // sun disc
            sky += uSunColor * smoothstep(0.99955, 0.9998, s) * 40.0;

            if (y > 0.015) {
              float dist = 2400.0 / y;
              vec2 p = rd.xz * dist * 0.00016 + uWind * uTime * 0.0035;
              float d = cloudDensity(p);
              float dl = cloudDensity(p + uSunDir.xz * 0.06);
              float lit = clamp(0.62 + (d - dl) * 2.6, 0.2, 1.25);
              vec3 shadowCol = vec3(0.46, 0.5, 0.6);
              vec3 litCol = vec3(1.45, 1.3, 1.12) * (0.9 + 0.5 * pow(s, 6.0));
              vec3 cloud = mix(shadowCol, litCol, lit);
              // silver lining when the cloud edge is between us and the sun
              cloud += uSunColor * pow(s, 12.0) * (1.0 - d) * 1.4;
              float fade = exp(-dist * 0.00003);
              sky = mix(sky, cloud, d * fade * 0.95);
              sky = mix(sky, uHazeColor * 1.1, (1.0 - fade) * 0.25 * d);
            }
            if (y < 0.0) sky = mix(sky, uHazeColor * 0.9, smoothstep(0.0, -0.08, y));
            gl_FragColor = vec4(sky * 1.15, 1.0);
          }
        `,
      }),
    [],
  )
  const geometry = useMemo(() => new SphereGeometry(30000, 48, 24), [])

  useFrame(({ camera }) => {
    ref.current?.position.copy(camera.position)
  })

  // drawn after every opaque object at the far plane, so the cloud shader only runs on visible sky
  return <mesh ref={ref} geometry={geometry} material={material} frustumCulled={false} renderOrder={10000} />
}
