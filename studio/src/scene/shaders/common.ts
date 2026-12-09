import { Color, Vector2, type Texture } from 'three'
import { SUN_COLOR, SUN_DIRECTION } from '../../config'

/**
 * Uniform objects shared by reference across every environment material, so a
 * single assignment per frame (time, wind, gusts) updates the whole meadow.
 */
export const shared = {
  uTime: { value: 0 },
  uWindDir: { value: new Vector2(0.86, -0.5).normalize() },
  uWindStrength: { value: 1 },
  uGustFront: { value: -100 },
  uGustAmp: { value: 0 },
  uSunDir: { value: SUN_DIRECTION.clone() },
  uSunColor: { value: SUN_COLOR.clone() },
  uHazeColor: { value: new Color(0.5, 0.63, 0.82) },
  uHazeSunColor: { value: new Color(1.0, 0.82, 0.62) },
  uHazeDensity: { value: 1 / 12500 },
  uHazeFalloff: { value: 1 / 1600 },
  /** lattice of hash12() values — see hashTexture.ts */
  uHashTex: { value: null as Texture | null },
}

export const noiseGLSL = /* glsl */ `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
#ifdef NOISE_ALU
// exact, non-repeating field: used where one specific layout is on show (the sky's clouds)
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
#else
uniform sampler2D uHashTex;
// value noise: the bilinear fetch between lattice texels, steered by the smoothstep weights,
// is mix(mix(a,b,u.x), mix(c,d,u.x), u.y) of four hashed corners on a 256-periodic lattice —
// statistically the same field at a quarter of the cost (wind, terrain grain)
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return textureLod(uHashTex, (i + 0.5 + u) / 256.0, 0.0).r;
}
#endif
float fbm4(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; }
  return s;
}
`

/** Height-attenuated aerial perspective with forward-scattering toward the sun. */
export const atmosphereGLSL = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uHazeColor;
uniform vec3 uHazeSunColor;
uniform float uHazeDensity;
uniform float uHazeFalloff;
vec3 applyAtmosphere(vec3 col, vec3 worldPos) {
  vec3 ro = cameraPosition;
  vec3 rd = worldPos - ro;
  float dist = length(rd);
  rd /= max(dist, 1e-4);
  float b = uHazeFalloff;
  float ry = abs(rd.y) < 1e-4 ? 1e-4 : rd.y;
  float optical = uHazeDensity * exp(-max(ro.y, 0.0) * b) * (1.0 - exp(-dist * ry * b)) / (ry * b);
  float extinction = 1.0 - exp(-optical);
  float s = max(dot(rd, uSunDir), 0.0);
  vec3 fogCol = mix(uHazeColor, uHazeSunColor, pow(s, 5.0) * 0.85);
  return mix(col, fogCol, extinction);
}
`

/** Shared wind field: rolling waves across the meadow plus travelling gust fronts. */
export const windGLSL = /* glsl */ `
uniform float uTime;
uniform vec2 uWindDir;
uniform float uWindStrength;
uniform float uGustFront;
uniform float uGustAmp;
// returns (bend amount, wave crest) for a world-space xz position
vec2 windAt(vec2 p) {
  vec2 q = p * 0.055 - uWindDir * uTime * 0.42;
  float waves = vnoise(q) * 0.65 + vnoise(q * 2.7 + 13.1) * 0.35;
  float crest = smoothstep(0.45, 0.85, waves);
  float along = dot(p, uWindDir);
  float gust = uGustAmp * exp(-pow((along - uGustFront) / 9.0, 2.0)) * (0.6 + 0.4 * vnoise(p * 0.08 + uTime * 0.2));
  float bend = uWindStrength * (0.22 + 0.55 * waves) + gust * 1.1;
  return vec2(bend, crest + gust * 0.8);
}
`
