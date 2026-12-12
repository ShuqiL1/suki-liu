import { KawaseBlurPass, KernelSize } from 'postprocessing'
import { Color, HalfFloatType, Mesh, PlaneGeometry, ShaderMaterial, WebGLRenderTarget, type Object3D, type Scene, type WebGLRenderer } from 'three'
import { PAPER_HEX } from '../config'
import { fx } from './fx/Effects'

/** CopyPass keeps its target public at runtime; its type declarations only expose the texture. */
const copyTarget = (pass: object) => (pass as { renderTarget: WebGLRenderTarget }).renderTarget

/**
 * The scene behind something held up to the camera (the book, the resume).
 *
 * When the camera has arrived, the lit scene is rendered once without the held object
 * (copied from the composer before tone mapping, so it looks exactly like the live
 * frame), blurred twice, and shown on a full-screen quad behind everything. The desk and
 * the landscape are then hidden and ambient occlusion is switched off, so while reading
 * only the held object is drawn, and only when it moves. `release` brings the live scene
 * back (before the camera leaves); `dispose` frees every target and pass.
 */
export class Backdrop {
  captured = false
  private mesh: Mesh | null = null
  private blurA: KawaseBlurPass | null = null
  private blurB: KawaseBlurPass | null = null
  private rtA: WebGLRenderTarget | null = null
  private rtB: WebGLRenderTarget | null = null
  private hidden: Object3D[] = []

  constructor(
    private gl: WebGLRenderer,
    private scene: Scene,
    /** what to hide while the backdrop stands in for it (desk, landscape) */
    private hideables: () => Array<Object3D | null | undefined>,
  ) {}

  private setSceneVisible(on: boolean) {
    if (!on) {
      this.hidden = this.hideables().filter((o): o is Object3D => !!o && o.visible)
      this.hidden.forEach((o) => (o.visible = false))
    } else {
      this.hidden.forEach((o) => (o.visible = true))
      this.hidden = []
    }
  }

  /** Render the scene once without `subject` into the backdrop's sharp and blurred pictures. */
  capture(subject: Object3D): boolean {
    const composer = fx.composer
    const copy = fx.capture
    if (!composer || !copy) return false
    if (!this.mesh) {
      this.mesh = createQuad()
      this.scene.add(this.mesh)
      this.blurA = new KawaseBlurPass({ kernelSize: KernelSize.MEDIUM, resolutionScale: 0.5 })
      this.blurB = new KawaseBlurPass({ kernelSize: KernelSize.HUGE, resolutionScale: 0.25 })
      for (const b of [this.blurA, this.blurB]) b.initialize(this.gl, false, HalfFloatType)
      const opts = { type: HalfFloatType, depthBuffer: false, stencilBuffer: false }
      this.rtA = new WebGLRenderTarget(1, 1, opts)
      this.rtB = new WebGLRenderTarget(1, 1, opts)
    }
    const target = copyTarget(copy)
    const w = target.width
    const h = target.height
    if (this.hidden.length > 0) this.setSceneVisible(true)
    this.mesh.visible = false
    const was = subject.visible
    subject.visible = false
    copy.enabled = true
    composer.render(0)
    copy.enabled = false
    subject.visible = was
    for (const [b, rt, scale] of [
      [this.blurA!, this.rtA!, 0.5],
      [this.blurB!, this.rtB!, 0.25],
    ] as const) {
      b.setSize(w, h)
      rt.setSize(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)))
      b.render(this.gl, target, rt)
    }
    const u = (this.mesh.material as ShaderMaterial).uniforms
    u.tSharp.value = target.texture
    u.tSoft.value = this.rtA!.texture
    u.tSofter.value = this.rtB!.texture
    this.mesh.visible = true
    this.setSceneVisible(false)
    if (fx.ao) fx.ao.enabled = false
    this.captured = true
    return true
  }

  /** 0 = sharp, 1 = soft, 2 = softest. */
  setBlur(v: number) {
    if (this.mesh) (this.mesh.material as ShaderMaterial).uniforms.uBlur.value = v
  }

  /** Back to the live scene. */
  release() {
    if (!this.captured) return
    this.setSceneVisible(true)
    if (this.mesh) this.mesh.visible = false
    if (fx.ao) fx.ao.enabled = true
    this.captured = false
  }

  dispose() {
    this.release()
    if (this.mesh) {
      this.scene.remove(this.mesh)
      this.mesh.geometry.dispose()
      ;(this.mesh.material as ShaderMaterial).dispose()
      this.mesh = null
    }
    this.blurA?.dispose()
    this.blurB?.dispose()
    this.rtA?.dispose()
    this.rtB?.dispose()
    this.blurA = this.blurB = null
    this.rtA = this.rtB = null
    if (fx.capture) copyTarget(fx.capture).dispose()
  }
}

/** Full-screen quad: sharp at first, defocusing as the held object comes forward. */
function createQuad() {
  const material = new ShaderMaterial({
    name: 'held-backdrop',
    uniforms: {
      tSharp: { value: null },
      tSoft: { value: null },
      tSofter: { value: null },
      uBlur: { value: 0 },
      uPaper: { value: new Color(PAPER_HEX) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.9999, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tSharp;
      uniform sampler2D tSoft;
      uniform sampler2D tSofter;
      uniform float uBlur;
      uniform vec3 uPaper;
      varying vec2 vUv;
      void main() {
        vec3 c = texture2D(tSharp, vUv).rgb;
        c = mix(c, texture2D(tSoft, vUv).rgb, smoothstep(0.0, 1.0, uBlur));
        c = mix(c, texture2D(tSofter, vUv).rgb, smoothstep(1.0, 2.0, uBlur));
        // a little quieter and lighter, so the held object keeps the eye
        float k = 0.1 * clamp(uBlur * 0.5, 0.0, 1.0);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(c, vec3(l), k);
        c = mix(c, uPaper * 0.9, k);
        gl_FragColor = vec4(c, 1.0);
      }`,
    depthTest: false,
    depthWrite: false,
  })
  const mesh = new Mesh(new PlaneGeometry(2, 2), material)
  mesh.name = 'held-backdrop'
  mesh.frustumCulled = false
  mesh.renderOrder = -1000
  mesh.visible = false
  return mesh
}
