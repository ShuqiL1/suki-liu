import { Color, Vector2, Vector3, Vector4, type Texture } from 'three'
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
  /**
   * Cloud shadows (see sunlightGLSL and scene/look.ts). uCloud: 1/size, lit threshold,
   * softness, sun left in shade. uCloudNear: same for the meadow around the desk.
   * uFocus: the sunlit clearing (x, z, rx, rz). uFront: foreground shadow (z0, z1, strength).
   */
  uCloud: { value: new Vector4(1, 0, 0.1, 1) },
  uCloudNear: { value: new Vector4(1, 0, 0.1, 1) },
  uCloudDrift: { value: new Vector2() },
  uFocus: { value: new Vector4(0, 0, 3, 2) },
  /**
   * The swathe of sun reaching back from the desk into the meadow. Seen from the visitor's seat,
   * grass "around" the desk is mostly 8-40 m behind it, so the swathe widens with distance:
   * x at its start, z where it starts, half-width there, widening per metre; skew (rad); length (m).
   */
  uSwathe: { value: new Vector4(0, 1, 1.6, 0.24) },
  uSwatheShape: { value: new Vector2(0, 40) },
  uFront: { value: new Vector3(1, 2, 0) },
  uShadeTint: { value: new Color(1, 1, 1) },
  /** how strongly grass blades answer direct sun (1 = as before) */
  uGrassSun: { value: 1 },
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

/**
 * Sunlight through gaps in the clouds: one world-space mask shared by the terrain, the grass,
 * the flowers and the trees, so a shadow falls on everything in it alike. Large, slow patches
 * across the valley; medium ones on the meadow around the desk; the desk itself stands in a
 * soft-edged, irregular clearing that is always in sun; a cloud edge shades the near foreground.
 * Returns the factor for the sun's light (1 in sun, a little cooler and dimmer in shadow).
 */
export const sunlightGLSL = /* glsl */ `
uniform vec4 uCloud;
uniform vec4 uCloudNear;
uniform vec2 uCloudDrift;
uniform vec4 uFocus;
uniform vec4 uSwathe;
uniform vec2 uSwatheShape;
uniform vec3 uFront;
uniform vec3 uShadeTint;
float cloudField(vec2 q) {
  return vnoise(q) * 0.58 + vnoise(q * 2.07 + vec2(17.3, 4.1)) * 0.29 + vnoise(q * 4.31 + vec2(5.1, 11.7)) * 0.13;
}
float sunPatch(vec3 wp) {
  vec2 p = wp.xz;
  // clouds are drawn out a little along the wind
  vec2 q = (p + uCloudDrift) * vec2(1.0, 1.35);
  float far = smoothstep(uCloud.y - uCloud.z, uCloud.y + uCloud.z, cloudField(q * uCloud.x));
  float nearN = cloudField(q * uCloudNear.x + vec2(41.0, 23.0));
  float near = smoothstep(uCloudNear.y - uCloudNear.z, uCloudNear.y + uCloudNear.z, nearN);
  float r = length(p - uFocus.xy);
  float lit = mix(near, far, smoothstep(14.0, 60.0, r));
  // a cloud edge across the near foreground
  float edge = p.y + (vnoise(p * 0.55 + vec2(1.3, 7.7)) - 0.5) * 1.1;
  lit *= 1.0 - uFront.z * smoothstep(uFront.x, uFront.y, edge);
  // the clearing the desk stands in, and the swathe of sun reaching back from it into the
  // meadow: irregular and soft-edged, never round
  float wob = (vnoise(p * 0.42 + vec2(3.7, 1.9)) - 0.5) * 0.62 + (vnoise(p * 1.25 + vec2(9.1, 2.3)) - 0.5) * 0.22;
  vec2 d = (p - uFocus.xy) / uFocus.zw;
  float clearing = 1.0 - smoothstep(0.5, 1.05, length(d) + wob);
  float along = uSwathe.y - p.y;
  float halfW = uSwathe.z + uSwathe.w * max(along, 0.0);
  float across = (p.x - uSwathe.x - along * tan(uSwatheShape.x)) / halfW;
  float big = vnoise(p * 0.07 + vec2(8.3, 4.4)) - 0.5;
  float side = abs(across) + big * 1.15 + wob * 0.3;
  float depth = along / uSwatheShape.y + big * 0.55;
  float swathe = (1.0 - smoothstep(0.55, 1.1, side)) * smoothstep(-0.05, 0.08, along / uSwatheShape.y) * (1.0 - smoothstep(0.7, 1.1, depth));
  return max(lit, max(clearing, swathe));
}
vec3 sunVeil(vec3 wp) {
  if (uCloud.w >= 0.999) return vec3(1.0);
  return mix(uShadeTint * uCloud.w, vec3(1.0), sunPatch(wp));
}
`
