import { Color, DoubleSide, MeshStandardMaterial, PlaneGeometry, Vector2, type IUniform, type Texture } from 'three'
import { BOOK, EDITION, HINGE_Z } from '../spec'

/**
 * A sheet of paper that bends as it turns.
 *
 * Each leaf is a flat grid (u from the hinge to the fore-edge, v up the page) deformed in
 * the vertex shader. A turn is a rotation about the binding line plus a bend: along the
 * sheet the angle grows linearly, so every row of the page is a circular arc (paper bends
 * evenly), whose mean angle is pi*t. A twist lets one corner lead, which is what a hand
 * pulling the top or bottom corner does. Positions are closed-form; normals come from two
 * neighbouring evaluations, so the shading follows the curl exactly.
 *
 * The sheet keeps the scene's own lighting (MeshStandardMaterial), shows the front page
 * on its front face and the next page on its back, darkens into the gutter and receives a
 * soft shadow from a turning page above it.
 */

/** Height (m) the pages bow up out of the binding when the book is open. */
export const BOW = 0.0045

export const GUTTER_GLSL = /* glsl */ `
uniform float uZb;
uniform float uOpen;
uniform float uGutter;
// how a page rises out of the binding: quickly, then flat
float profile(float u) {
  float x = clamp(u / uGutter, 0.0, 1.0);
  return 1.0 - pow(1.0 - x, 2.6);
}
uniform float uBow;
// resting height of a page lying on a stack of thickness s: out of the binding, the
// pages bow up a little before they settle, as an open book's pages do
float restZ(float u, float s) {
  float x = u / (0.3 * ${BOOK.pageW.toFixed(4)});
  float bow = uBow * x * exp(1.0 - x) * smoothstep(0.0, 0.004, s);
  return uZb + (s - uZb) * mix(1.0, profile(u), uOpen) + uOpen * bow;
}
`

const LEAF_VERT = /* glsl */ `
uniform float uT;
uniform float uBend;
uniform float uTwist;
uniform float uRestR;
uniform float uRestL;
uniform float uW;
uniform float uH;
varying vec2 vLeaf;      // (book x, normalised v)
varying float vLeafU;
${GUTTER_GLSL}

vec3 leafPos(float u, float v) {
  const float LPI = 3.14159265;
  float vn = v / uH + 0.5;
  float t = clamp(uT + uTwist * (vn - 0.5) * sin(LPI * uT), 0.0, 1.0);
  float phi = LPI * t;
  // a page never bends back into a stack: the bend is limited by the room on either side
  float lim = 2.0 * min(phi, LPI - phi);
  float B = clamp(uBend * sin(LPI * t), -lim, lim);
  float k = B / uW;
  float phi0 = phi - 0.5 * B;
  float x;
  float z;
  if (abs(k) < 1e-3) {
    x = u * cos(phi0) - 0.5 * k * u * u * sin(phi0);
    z = u * sin(phi0) + 0.5 * k * u * u * cos(phi0);
  } else {
    x = (sin(phi0 + k * u) - sin(phi0)) / k;
    z = (cos(phi0) - cos(phi0 + k * u)) / k;
  }
  float st = t * t * (3.0 - 2.0 * t);
  float off = mix(restZ(u, uRestR), restZ(u, uRestL), st) - uZb;
  return vec3(x, v, uZb + z + off);
}
`

export interface LeafUniforms {
  uBow: IUniform<number>
  uT: IUniform<number>
  uBend: IUniform<number>
  uTwist: IUniform<number>
  uRestR: IUniform<number>
  uRestL: IUniform<number>
  uZb: IUniform<number>
  uOpen: IUniform<number>
  uGutter: IUniform<number>
  uW: IUniform<number>
  uH: IUniform<number>
  uBackMap: IUniform<Texture | null>
  /** cast shadow from a turning page: edge x at the foot and head, strength, softness */
  uShadowEdge: IUniform<Vector2>
  uShadowStr: IUniform<number>
  /** soft fill light on the paper while reading (0 = none) */
  uFill: IUniform<number>
  uShadowSoft: IUniform<number>
}

/** Shadow and gutter shading shared by leaves and stacks (fragment). */
export const SHADE_GLSL = /* glsl */ `
uniform vec2 uShadowEdge;
uniform float uShadowStr;
uniform float uShadowSoft;
float castShadow(float x, float vn) {
  if (uShadowStr <= 0.0) return 0.0;
  float e = mix(uShadowEdge.x, uShadowEdge.y, vn);
  // e > 0: the turning page covers the right side out to e; e < 0: the left side
  float side = x >= 0.0 ? 1.0 : -1.0;
  float d = side * (x - e);
  float s;
  if (side * e > 0.0) {
    // under the lifted sheet: deepest in the wedge by the binding; beyond its edge, a
    // penumbra that widens as the sheet rises
    s = d > 0.0 ? 0.62 * exp(-d / uShadowSoft) : mix(1.0, 0.62, clamp(abs(x) / max(abs(e), 1e-4), 0.0, 1.0));
  } else s = 0.45 * exp(-abs(x) / uShadowSoft);
  return uShadowStr * s;
}
float gutterShade(float u) {
  return 1.0 - uOpen * (0.34 * exp(-u / 0.011) + 0.08 * exp(-u / 0.045));
}
`

export function leafGeometry(segments: [number, number]): PlaneGeometry {
  const g = new PlaneGeometry(BOOK.pageW, BOOK.pageH, segments[0], segments[1])
  g.translate(BOOK.pageW / 2, 0, 0) // u = x from the hinge
  return g
}

export function createLeafMaterial(paperNormal: Texture | null): MeshStandardMaterial & { userData: { uniforms: LeafUniforms } } {
  const uniforms: LeafUniforms = {
    uT: { value: 0 },
    uBend: { value: 0 },
    uTwist: { value: 0 },
    uRestR: { value: BOOK.blockT },
    uRestL: { value: 0 },
    uZb: { value: HINGE_Z },
    uOpen: { value: 1 },
    uGutter: { value: BOOK.gutter },
    uBow: { value: BOW },
    uW: { value: BOOK.pageW },
    uH: { value: BOOK.pageH },
    uBackMap: { value: null },
    uShadowEdge: { value: new Vector2(0, 0) },
    uShadowStr: { value: 0 },
    uFill: { value: 0 },
    uShadowSoft: { value: 0.02 },
  }
  const mat = new MeshStandardMaterial({
    name: 'book-leaf',
    color: new Color('#ffffff'),
    roughness: 0.88,
    metalness: 0,
    side: DoubleSide,
  }) as MeshStandardMaterial & { userData: { uniforms: LeafUniforms } }
  if (paperNormal) {
    mat.normalMap = paperNormal
    mat.normalScale = new Vector2(0.22, 0.22)
  }
  mat.userData.uniforms = uniforms
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + LEAF_VERT)
      .replace(
        '#include <beginnormal_vertex>',
        `vec3 lp = leafPos(position.x, position.y);
        vec3 lpu = leafPos(position.x + 0.0015, position.y);
        vec3 lpv = leafPos(position.x, position.y + 0.0015);
        vec3 objectNormal = normalize(cross(lpu - lp, lpv - lp));
        #ifdef USE_TANGENT
          vec3 objectTangent = normalize(lpu - lp);
        #endif`,
      )
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = lp;
        vLeaf = vec2(lp.x, position.y / uH + 0.5);
        vLeafU = position.x;`,
      )
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uBackMap;
        uniform float uOpen;
        uniform float uFill;
        varying vec2 vLeaf;
        varying float vLeafU;
        ${SHADE_GLSL}`,
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          // a slight LOD bias keeps small type crisp when the page is seen smaller than its texture
          vec4 pageTexel = gl_FrontFacing ? texture2D(map, vMapUv, -0.6) : texture2D(uBackMap, vec2(1.0 - vMapUv.x, vMapUv.y), -0.6);
          diffuseColor *= pageTexel;
        #endif
        diffuseColor.rgb *= gutterShade(vLeafU) * (1.0 - castShadow(vLeaf.x, vLeaf.y));`,
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n        totalEmissiveRadiance += diffuseColor.rgb * uFill;')
  }
  mat.customProgramCacheKey = () => 'book-leaf'
  return mat
}

/** Paper colour behind the printed page (used before a page's texture is ready). */
export const PAPER = new Color(EDITION.paper)
