import {
  Camera,
  HalfFloatType,
  LinearFilter,
  Mesh,
  PlaneGeometry,
  RepeatWrapping,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  WebGLRenderTarget,
  type Texture,
  type WebGLRenderer,
} from 'three'

/**
 * A 256×256 lattice of the exact hash12() values the noise functions used to
 * compute per call. With it, value noise costs one filtered texture fetch
 * instead of four hashes — the same noise field, a fraction of the ALU, in
 * vertex shaders (grass wind) and fragment shaders (terrain, sky) alike.
 */
export function createHashTexture(gl: WebGLRenderer): Texture {
  const rt = new WebGLRenderTarget(256, 256, {
    type: HalfFloatType,
    format: RGBAFormat,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    generateMipmaps: false,
    depthBuffer: false,
  })
  rt.texture.wrapS = rt.texture.wrapT = RepeatWrapping
  const mat = new ShaderMaterial({
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }
      void main() {
        vec2 i = floor(gl_FragCoord.xy);
        gl_FragColor = vec4(hash12(i), hash12(i + 97.0), 0.0, 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false,
  })
  const quad = new Mesh(new PlaneGeometry(2, 2), mat)
  quad.frustumCulled = false
  const scene = new Scene()
  scene.add(quad)
  const prev = gl.getRenderTarget()
  gl.setRenderTarget(rt)
  gl.render(scene, new Camera())
  gl.setRenderTarget(prev)
  mat.dispose()
  quad.geometry.dispose()
  return rt.texture
}
