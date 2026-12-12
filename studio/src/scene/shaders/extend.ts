import { ShaderChunk, type IUniform, type Material, type WebGLProgramParametersWithUniforms } from 'three'
import { atmosphereGLSL, noiseGLSL, shared, sunlightGLSL, windGLSL } from './common'

export interface Extension {
  key: string
  uniforms?: Record<string, IUniform>
  vertexHeader?: string
  fragmentHeader?: string
  /** chunk name (without #include) -> replacement; `$CHUNK` expands to the original include. */
  vertex?: Record<string, string>
  fragment?: Record<string, string>
  /** Replace fog with height-attenuated aerial perspective (needs vAtmoWorld). */
  atmosphere?: boolean
  wind?: boolean
  /** Adds back-lit translucency (thin vegetation): accumulates into `gTrans`. */
  translucency?: boolean
}

function apply(src: string, map: Record<string, string> | undefined): string {
  if (!map) return src
  let out = src
  for (const [chunk, replacement] of Object.entries(map)) {
    const include = `#include <${chunk}>`
    if (!out.includes(include)) {
      console.warn(`[extend] chunk ${chunk} not found`)
      continue
    }
    out = out.replace(include, replacement.split('$CHUNK').join(include))
  }
  return out
}

/**
 * Patch a built-in three.js material (keeping its lighting, shadows and IBL)
 * with the studio's shared wind/atmosphere code.
 */
export function extendMaterial<T extends Material>(material: T, ext: Extension): T {
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, ext.uniforms ?? {})
    const sharedUniforms: Record<string, IUniform> = {}
    if (ext.atmosphere) {
      for (const k of ['uSunDir', 'uSunColor', 'uHazeColor', 'uHazeSunColor', 'uHazeDensity', 'uHazeFalloff'] as const) sharedUniforms[k] = shared[k]
      for (const k of ['uCloud', 'uCloudNear', 'uCloudDrift', 'uFocus', 'uSwathe', 'uSwatheShape', 'uFront', 'uShadeTint'] as const) sharedUniforms[k] = shared[k]
    }
    if (ext.wind) {
      for (const k of ['uTime', 'uWindDir', 'uWindStrength', 'uGustFront', 'uGustAmp'] as const) sharedUniforms[k] = shared[k]
    }
    if (ext.wind || ext.atmosphere) sharedUniforms.uHashTex = shared.uHashTex
    Object.assign(shader.uniforms, sharedUniforms)

    let vHead = ''
    let fHead = ''
    if (ext.wind || ext.atmosphere) {
      vHead += noiseGLSL
      fHead += noiseGLSL
    }
    if (ext.wind) vHead += windGLSL
    if (ext.atmosphere) {
      // cloud shadows are low-frequency: evaluated per vertex (grass overdraw makes per-pixel costly)
      vHead += 'varying vec3 vAtmoWorld;\nvarying vec3 vSunVeil;\n' + sunlightGLSL
      fHead += 'varying vec3 vAtmoWorld;\nvarying vec3 vSunVeil;\n' + atmosphereGLSL
    }
    if (ext.translucency) {
      fHead += 'vec3 gTrans = vec3(0.0);\n'
    }
    vHead += ext.vertexHeader ?? ''
    fHead += ext.fragmentHeader ?? ''

    let vs = shader.vertexShader.replace('#include <common>', `#include <common>\n${vHead}`)
    vs = apply(vs, ext.vertex)
    if (ext.atmosphere) {
      vs = vs.replace(
        '#include <fog_vertex>',
        `#include <fog_vertex>
        {
          vec4 aw = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            aw = instanceMatrix * aw;
          #endif
          vAtmoWorld = (modelMatrix * aw).xyz;
          vSunVeil = sunVeil(vAtmoWorld);
        }`,
      )
    }
    shader.vertexShader = vs

    let fs = shader.fragmentShader.replace('#include <common>', `#include <common>\n${fHead}`)
    if (ext.translucency || ext.atmosphere) {
      let begin = ShaderChunk.lights_fragment_begin
      if (ext.atmosphere) {
        // the sun (the only directional light) dims where a cloud shadow falls
        const dir = 'getDirectionalLightInfo( directionalLight, directLight );'
        if (!begin.includes(dir)) console.warn('[extend] directional light chunk not found')
        begin = begin.split(dir).join(`${dir}\n\t\tdirectLight.color *= vSunVeil;`)
      }
      if (ext.translucency) {
        begin = begin.split(
          'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );',
        ).join(
          `gTrans += directLight.color * ( pow( saturate( dot( -geometryViewDir, directLight.direction ) ), 4.0 ) * 0.9 + 0.3 * saturate( dot( -geometryNormal, directLight.direction ) ) );
        RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );`,
        )
      }
      fs = fs.replace('#include <lights_fragment_begin>', begin)
    }
    fs = apply(fs, ext.fragment)
    if (ext.atmosphere) {
      fs = fs.replace('#include <fog_fragment>', 'gl_FragColor.rgb = applyAtmosphere(gl_FragColor.rgb, vAtmoWorld);')
    }
    shader.fragmentShader = fs
  }
  material.customProgramCacheKey = () => ext.key
  return material
}
