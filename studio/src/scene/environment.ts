import {
  Camera,
  EquirectangularReflectionMapping,
  HalfFloatType,
  LinearFilter,
  LinearSRGBColorSpace,
  Mesh,
  NearestFilter,
  NoColorSpace,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  Texture,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three'

/**
 * Turn the log-encoded 8-bit sky image into pre-filtered image-based lighting
 * entirely on the GPU: one decode draw into a half-float equirect, then PMREM.
 * Replaces a 512k-pixel JavaScript loop that used to block the loading animation.
 */
export function buildEnvironment(gl: WebGLRenderer, bitmap: ImageBitmap): Texture {
  const src = new Texture(bitmap)
  src.flipY = false
  src.colorSpace = NoColorSpace
  src.minFilter = src.magFilter = NearestFilter
  src.generateMipmaps = false
  src.needsUpdate = true

  const rt = new WebGLRenderTarget(bitmap.width, bitmap.height, {
    type: HalfFloatType,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
    generateMipmaps: false,
  })
  const mat = new ShaderMaterial({
    uniforms: { uSrc: { value: src } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D uSrc;
      varying vec2 vUv;
      // inverse of encode: v = (2^(e * log2(1 + 6K)) - 1) / K with K = 16
      vec3 decode(vec3 e) { return (exp2(e * log2(97.0)) - 1.0) / 16.0; }
      void main() { gl_FragColor = vec4(decode(texture2D(uSrc, vUv).rgb), 1.0); }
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

  rt.texture.mapping = EquirectangularReflectionMapping
  rt.texture.colorSpace = LinearSRGBColorSpace
  const pmrem = new PMREMGenerator(gl)
  const env = pmrem.fromEquirectangular(rt.texture).texture
  pmrem.dispose()
  mat.dispose()
  quad.geometry.dispose()
  src.dispose()
  rt.dispose()
  return env
}
