import { BufferGeometry, Color, Float32BufferAttribute, MeshStandardMaterial, Vector2, type IUniform } from 'three'
import { BOOK, EDITION, HINGE_Z } from '../spec'
import { BOW, GUTTER_GLSL, SHADE_GLSL } from './leafMaterial'

/**
 * The stack of pages under the top sheet on one side of the open book: a block whose top
 * follows the same gutter curve as the pages, with fine paper lines on its edges. Its
 * thickness is a uniform, so turning pages moves volume from one side to the other.
 */

export interface SlabUniforms {
  uThick: IUniform<number>
  uSide: IUniform<number>
  uZb: IUniform<number>
  uOpen: IUniform<number>
  uGutter: IUniform<number>
  uBow: IUniform<number>
  uShadowEdge: IUniform<Vector2>
  uShadowStr: IUniform<number>
  uFill: IUniform<number>
  /** how far the lower sheets reach past the top ones at the fore-edge, per metre of thickness */
  uCreep: IUniform<number>
  uShadowSoft: IUniform<number>
}

/** Positions are (u, v, w): distance from the hinge, height on the page, fraction of thickness. */
/** `mirrored`: the left-hand stack, drawn at -x by the shader, so its triangles wind the other way. */
export function slabGeometry(mirrored: boolean, nu = 40): BufferGeometry {
  const W = BOOK.pageW
  const H = BOOK.pageH
  const pos: number[] = []
  const nrm: number[] = []
  const face: number[] = []
  const idx: number[] = []
  const quad = (a: number[], b: number[], c: number[], d: number[], n: number[], f: number) => {
    const base = pos.length / 3
    for (const p of [a, b, c, d]) {
      pos.push(p[0], p[1], p[2])
      nrm.push(n[0], n[1], n[2])
      face.push(f)
    }
    if (mirrored) idx.push(base, base + 2, base + 1, base, base + 3, base + 2)
    else idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  for (let i = 0; i < nu; i++) {
    const u0 = (W * i) / nu
    const u1 = (W * (i + 1)) / nu
    // top
    quad([u0, -H / 2, 1], [u1, -H / 2, 1], [u1, H / 2, 1], [u0, H / 2, 1], [0, 0, 1], 0)
    // tail (bottom) and head (top) edges
    quad([u0, -H / 2, 0], [u1, -H / 2, 0], [u1, -H / 2, 1], [u0, -H / 2, 1], [0, -1, 0], 1)
    quad([u1, H / 2, 0], [u0, H / 2, 0], [u0, H / 2, 1], [u1, H / 2, 1], [0, 1, 0], 1)
  }
  // fore-edge and the binding face
  quad([W, -H / 2, 0], [W, H / 2, 0], [W, H / 2, 1], [W, -H / 2, 1], [1, 0, 0], 1)
  quad([0, H / 2, 0], [0, -H / 2, 0], [0, -H / 2, 1], [0, H / 2, 1], [-1, 0, 0], 1)
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new Float32BufferAttribute(nrm, 3))
  g.setAttribute('aFace', new Float32BufferAttribute(face, 1))
  g.setIndex(idx)
  // bounds for culling: the full open book
  g.computeBoundingSphere()
  g.boundingSphere!.radius = Math.hypot(W, H) + 0.05
  return g
}

export function createSlabMaterial(side: 1 | -1): MeshStandardMaterial & { userData: { uniforms: SlabUniforms } } {
  const uniforms: SlabUniforms = {
    uThick: { value: BOOK.blockT },
    uSide: { value: side },
    uZb: { value: HINGE_Z },
    uOpen: { value: 1 },
    uGutter: { value: BOOK.gutter },
    uBow: { value: BOW },
    uShadowEdge: { value: new Vector2() },
    uShadowStr: { value: 0 },
    uFill: { value: 0 },
    uCreep: { value: 0.18 },
    uShadowSoft: { value: 0.02 },
  }
  const mat = new MeshStandardMaterial({ name: 'book-stack', color: new Color(EDITION.paper).multiplyScalar(0.95), roughness: 0.92 }) as MeshStandardMaterial & {
    userData: { uniforms: SlabUniforms }
  }
  mat.userData.uniforms = uniforms
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uThick;
        uniform float uSide;
        uniform float uCreep;
        attribute float aFace;
        varying float vFace;
        varying vec3 vBook;
        ${GUTTER_GLSL}
        float topZ(float u) { return max(0.0, restZ(u, uThick) - 0.00025); }`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `vec3 objectNormal = normal;
        if (aFace < 0.5) {
          float e = 0.0015;
          float dz = (topZ(position.x + e) - topZ(position.x)) / e;
          objectNormal = normalize(vec3(-dz, 0.0, 1.0));
        }
        objectNormal.x *= uSide;`,
      )
      .replace(
        '#include <begin_vertex>',
        `// lower sheets reach a little further out at the fore-edge (they bend round the spine
        // on a smaller radius), so the edge of the stack shows as layered sheets
        float creep = 1.0 + uCreep * uOpen * uThick * (1.0 - position.z) / ${BOOK.pageW.toFixed(4)};
        vec3 transformed = vec3(uSide * position.x * creep, position.y, position.z * topZ(position.x));
        vFace = aFace;
        vBook = vec3(transformed.x, position.y / ${BOOK.pageH.toFixed(5)} + 0.5, transformed.z);`,
      )
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uOpen;
        uniform float uFill;
        varying float vFace;
        varying vec3 vBook;
        ${SHADE_GLSL}`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        if (vFace > 0.5) {
          float pz = vBook.z / 0.00055;
          float fw = fwidth(pz);
          float line = 0.5 + 0.5 * sin(pz * 6.2831853);
          float wobble = fract(sin(floor(pz) * 91.7) * 4375.85);
          float k = (0.07 + 0.06 * wobble) * (1.0 - smoothstep(0.35, 0.9, fw));
          diffuseColor.rgb *= (1.0 - k * line) * 0.97;
        }
        diffuseColor.rgb *= 1.0 - castShadow(vBook.x, vBook.y);`,
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n        totalEmissiveRadiance += diffuseColor.rgb * uFill;')
  }
  mat.customProgramCacheKey = () => 'book-stack'
  return mat
}
