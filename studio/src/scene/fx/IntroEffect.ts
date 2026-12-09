import { BlendFunction, Effect, EffectAttribute, Pass } from 'postprocessing'
import {
  CanvasTexture,
  Color,
  DepthTexture,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  PlaneGeometry,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  Uniform,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type Camera,
  type PerspectiveCamera,
  type Texture,
  type WebGLRenderer,
} from 'three'

/** Monospace ramp from the brief, light to dense, plus four stroke glyphs for outlines. */
export const RAMP = ' .:-=+*#%@'
export const STROKES = ['-', '/', '|', '\\']

function paintGlyphs(c: HTMLCanvasElement) {
  const glyphs = [...RAMP, ...STROKES]
  const cw = 48
  const ch = 80
  c.width = cw * glyphs.length
  c.height = ch
  const g = c.getContext('2d')!
  g.fillStyle = '#000'
  g.fillRect(0, 0, c.width, c.height)
  g.fillStyle = '#fff'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = '500 62px "DM Mono", ui-monospace, Menlo, Consolas, monospace'
  glyphs.forEach((ch_, i) => g.fillText(ch_, i * cw + cw / 2, ch / 2 + 2))
}

export function createGlyphAtlas(): CanvasTexture {
  const c = document.createElement('canvas')
  paintGlyphs(c)
  const tex = new CanvasTexture(c)
  tex.minFilter = LinearMipmapLinearFilter
  tex.magFilter = LinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = 4
  return tex
}

/** Repaint once DM Mono has streamed in (the first frames use the system monospace). */
export function repaintGlyphAtlas(tex: CanvasTexture) {
  paintGlyphs(tex.image as HTMLCanvasElement)
  tex.needsUpdate = true
}

const quadVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`

/**
 * Per-character-cell analysis, run once per cell instead of once per pixel.
 * Output per cell: rgb = the cell's average colour, a = glyph index + ink alpha
 * (fractional part), or -1 where the cell does not cover the workspace.
 */
const cellFragment = /* glsl */ `
uniform sampler2D uScene;
uniform sampler2D uDepth;
uniform sampler2D uDeskDepth;
uniform float uUseMask;
uniform float uTonemap;
uniform float uExposure;
uniform vec2 uCellPx;
uniform vec2 uResolution;
uniform float uNear;
uniform float uFar;
uniform float uProgress;
uniform float uTime;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float viewDist(float d) { return (uNear * uFar) / (uFar - (uFar - uNear) * d); }
bool deskAt(vec2 uv) {
  float d = texture2D(uDepth, uv).r;
  if (d >= 0.99999) return false;
  if (uUseMask < 0.5) return true;
  float dd = texture2D(uDeskDepth, uv).r;
  if (dd >= 0.99999) return false;
  float a = viewDist(dd);
  float b = viewDist(d);
  return abs(a - b) < max(0.006, b * 0.004);
}
vec3 sceneAt(vec2 uv) {
  vec3 c = texture2D(uScene, uv).rgb;
  // the low-res loading render is linear HDR: give it a filmic-ish shoulder like the graded view
  // the graded reveal starts at the clay loader's brightness so glyph density carries over without a pop
  return uTonemap > 0.5 ? c / (1.0 + c) * 1.22 : min(c * uExposure, vec3(1.0));
}
float luma(vec3 c) { return pow(clamp(dot(c, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0), 1.0 / 2.2); }

void main() {
  vec2 cell = floor(gl_FragCoord.xy);
  vec2 cUv = (cell + 0.5) * uCellPx / uResolution;
  vec2 stp = uCellPx / uResolution;
  if (!deskAt(cUv)) { gl_FragColor = vec4(0.0, 0.0, 0.0, -1.0); return; }

  vec3 col = (sceneAt(cUv + stp * vec2(-0.25, -0.25)) + sceneAt(cUv + stp * vec2(0.25, -0.25))
            + sceneAt(cUv + stp * vec2(-0.25, 0.25)) + sceneAt(cUv + stp * vec2(0.25, 0.25))) * 0.25;

  // silhouettes and creases from neighbouring cells
  vec2 uL = cUv - vec2(stp.x, 0.0);
  vec2 uR = cUv + vec2(stp.x, 0.0);
  vec2 uD = cUv - vec2(0.0, stp.y);
  vec2 uU = cUv + vec2(0.0, stp.y);
  bool kL = deskAt(uL);
  bool kR = deskAt(uR);
  bool kD = deskAt(uD);
  bool kU = deskAt(uU);
  float vC = viewDist(texture2D(uDepth, cUv).r);
  float vL = kL ? viewDist(texture2D(uDepth, uL).r) : vC * 1.5;
  float vR = kR ? viewDist(texture2D(uDepth, uR).r) : vC * 1.5;
  float vD = kD ? viewDist(texture2D(uDepth, uD).r) : vC * 1.5;
  float vU = kU ? viewDist(texture2D(uDepth, uU).r) : vC * 1.5;
  vec2 g = vec2(vR - vL, vU - vD) / max(vC, 0.2);
  vec2 gl = vec2(luma(sceneAt(uR)) - luma(sceneAt(uL)), luma(sceneAt(uU)) - luma(sceneAt(uD)));
  float silhouette = (!kL || !kR || !kU || !kD) ? 1.0 : 0.0;
  float crease = smoothstep(0.06, 0.16, length(g)) + smoothstep(0.3, 0.5, length(gl)) * 0.6;
  float edge = clamp(max(silhouette, crease), 0.0, 1.0);
  vec2 dir = length(g) > 0.02 ? g : gl;
  float ang = atan(dir.y, dir.x) + 1.5707963;
  float o = mod(floor((ang / 3.14159265) * 4.0 + 0.5), 4.0);

  // density from shading: darker cells take denser glyphs; the ramp opens up with progress
  float density = smoothstep(0.93, 0.28, luma(col));
  float fillOn = smoothstep(0.18, 0.5, uProgress);
  float richness = smoothstep(0.72, 1.0, uProgress);
  float maxIdx = floor(mix(3.0, 9.0, richness) * fillOn + 0.5);
  float idx = min(floor(density * mix(5.0, 9.99, richness) + 0.35), maxIdx);
  float strokeOn = smoothstep(0.0, 0.06, uProgress);
  float useStroke = step(0.5, edge) * strokeOn * step(idx, floor(mix(6.0, 4.0, richness) + 0.5));
  float gIdx = useStroke > 0.5 ? 10.0 + o : idx;
  float present = max(useStroke, step(0.5, idx));
  // gentle shimmer on freshly revealed cells keeps the loader alive
  float flick = step(0.985, hash(cell + floor(uTime * 9.0))) * (1.0 - richness);
  gIdx = flick > 0.5 && present > 0.5 ? mod(gIdx + 1.0, 10.0) : gIdx;
  float inkAlpha = mix(0.38, 1.0, smoothstep(0.0, 0.35, uProgress)) * present;
  gl_FragColor = vec4(col, gIdx + clamp(inkAlpha, 0.0, 1.0) * 0.98);
}
`

/** Glyph sampling with derivatives that are continuous across cell borders (no mip seams). */
const glyphGLSL = /* glsl */ `
float glyphAt(sampler2D atlas, float gIdx, vec2 inCell, vec2 cellPx) {
  vec2 guv = vec2((gIdx + clamp(inCell.x, 0.04, 0.96)) / 14.0, clamp(inCell.y, 0.02, 0.98));
  return textureGrad(atlas, guv, vec2(1.0 / (cellPx.x * 14.0), 0.0), vec2(0.0, 1.0 / cellPx.y)).r;
}
`

/** Shared state of the ASCII stage: cell grid size, uniforms, the per-cell render target. */
export class AsciiCells {
  readonly target = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    format: RGBAFormat,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
    depthBuffer: false,
    generateMipmaps: false,
  })
  readonly cellPx = new Vector2(7, 12)
  readonly resolution = new Vector2(1, 1)
  /** Brightness applied to the graded image during the reveal (eased to 1 by the director). */
  exposure = 1
  readonly material = new ShaderMaterial({
    vertexShader: quadVertex,
    fragmentShader: cellFragment,
    uniforms: {
      uScene: { value: null },
      uDepth: { value: null },
      uDeskDepth: { value: null },
      uUseMask: { value: 0 },
      uTonemap: { value: 1 },
      uExposure: { value: 1 },
      uCellPx: { value: this.cellPx },
      uResolution: { value: this.resolution },
      uNear: { value: 0.05 },
      uFar: { value: 40000 },
      uProgress: { value: 0 },
      uTime: { value: 0 },
    },
    depthTest: false,
    depthWrite: false,
  })
  private readonly scene = new Scene()
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)

  constructor() {
    const quad = new Mesh(new PlaneGeometry(2, 2), this.material)
    quad.frustumCulled = false
    this.scene.add(quad)
  }

  /** Grid for a drawing buffer of `w`×`h` device pixels with cells of 7×12 CSS px. */
  setSize(w: number, h: number, dpr: number) {
    this.cellPx.set(Math.round(7 * dpr), Math.round(12 * dpr))
    this.resolution.set(w, h)
    const cols = Math.ceil(w / this.cellPx.x)
    const rows = Math.ceil(h / this.cellPx.y)
    if (this.target.width !== cols || this.target.height !== rows) this.target.setSize(cols, rows)
  }

  render(gl: WebGLRenderer, scene: Texture, depth: Texture, deskDepth: Texture | null, linearInput: boolean, camera: PerspectiveCamera) {
    const u = this.material.uniforms
    u.uScene.value = scene
    u.uDepth.value = depth
    u.uDeskDepth.value = deskDepth
    u.uUseMask.value = deskDepth ? 1 : 0
    u.uTonemap.value = linearInput ? 1 : 0
    u.uExposure.value = this.exposure
    u.uNear.value = camera.near
    u.uFar.value = camera.far
    const prev = gl.getRenderTarget()
    gl.setRenderTarget(this.target)
    gl.render(this.scene, this.camera)
    gl.setRenderTarget(prev)
  }
}

/**
 * The whole loading stage in three cheap draws: the clay desk at roughly two
 * pixels per character cell, the per-cell pass, and a glyph composite to the
 * canvas. No composer, AO, bloom or SMAA runs until the scene is revealed.
 */
export class AsciiLoader {
  readonly lowRes = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: true, depthTexture: new DepthTexture(1, 1) })
  private readonly composite: ShaderMaterial
  private readonly scene = new Scene()
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)

  constructor(
    private readonly cells: AsciiCells,
    glyphs: Texture,
    paperHex: string,
    inkHex: string,
  ) {
    // paper and ink go straight to the canvas as sRGB, matching the page background exactly
    const srgb = (hex: string) => new Color().setStyle(hex, 'srgb-linear')
    this.composite = new ShaderMaterial({
      vertexShader: quadVertex,
      fragmentShader: /* glsl */ `
        uniform sampler2D uCellTex;
        uniform sampler2D uGlyphs;
        uniform vec2 uCellPx;
        uniform vec3 uPaper;
        uniform vec3 uInk;
        ${glyphGLSL}
        void main() {
          vec2 cell = floor(gl_FragCoord.xy / uCellPx);
          vec2 inCell = fract(gl_FragCoord.xy / uCellPx);
          vec4 c = texelFetch(uCellTex, ivec2(cell), 0);
          if (c.a < 0.0) { gl_FragColor = vec4(uPaper, 1.0); return; }
          float a = fract(c.a) / 0.98;
          float glyph = glyphAt(uGlyphs, floor(c.a), inCell, uCellPx);
          gl_FragColor = vec4(mix(uPaper, uInk, glyph * a), 1.0);
        }
      `,
      uniforms: {
        uCellTex: { value: cells.target.texture },
        uGlyphs: { value: glyphs },
        uCellPx: { value: cells.cellPx },
        uPaper: { value: srgb(paperHex) },
        uInk: { value: srgb(inkHex) },
      },
      depthTest: false,
      depthWrite: false,
    })
    this.composite.toneMapped = false
    const quad = new Mesh(new PlaneGeometry(2, 2), this.composite)
    quad.frustumCulled = false
    this.scene.add(quad)
  }

  render(gl: WebGLRenderer, scene: Scene, camera: PerspectiveCamera) {
    const cols = this.cells.target.width
    const rows = this.cells.target.height
    if (this.lowRes.width !== cols * 2 || this.lowRes.height !== rows * 2) this.lowRes.setSize(cols * 2, rows * 2)
    const prev = gl.getRenderTarget()
    gl.setRenderTarget(this.lowRes)
    gl.clear(true, true, false)
    gl.render(scene, camera)
    this.cells.render(gl, this.lowRes.texture, this.lowRes.depthTexture!, null, true, camera)
    gl.setRenderTarget(null)
    gl.render(this.scene, this.camera)
    gl.setRenderTarget(prev)
  }
}

/** Composer pass: runs the per-cell analysis on the graded image during the reveal. */
export class CellPass extends Pass {
  deskDepth: Texture | null = null

  constructor(
    private readonly cells: AsciiCells,
    private readonly cam: PerspectiveCamera,
  ) {
    super('CellPass')
    this.needsSwap = false
    this.needsDepthTexture = true
  }

  render(renderer: WebGLRenderer, inputBuffer: WebGLRenderTarget) {
    const depth = this.depthTexture
    if (!depth) return
    this.cells.render(renderer, inputBuffer.texture, depth, this.deskDepth, false, this.cam)
  }

  private depthTexture: Texture | null = null
  setDepthTexture(depthTexture: Texture) {
    this.depthTexture = depthTexture
  }
}

const introFragment = /* glsl */ `
uniform sampler2D uGlyphs;
uniform sampler2D uDeskDepth;
uniform sampler2D uCellTex;
uniform vec2 uCellPx;
uniform float uAscii;
uniform float uDissolve;
uniform float uColorize;
uniform float uHazeRadius;
uniform float uHazeAmount;
uniform vec3 uPaper;
uniform vec3 uInk;
uniform mat4 uProjInv;
uniform mat4 uCamWorld;
uniform vec3 uFocus;
${glyphGLSL}

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

// a pixel belongs to the desk when the desk-only depth matches the scene depth
bool deskAt(vec2 uv, float d) {
  float dd = texture2D(uDeskDepth, uv).r;
  if (dd >= 0.99999 || d >= 0.99999) return false;
  float a = -getViewZ(dd);
  float b = -getViewZ(d);
  return abs(a - b) < max(0.006, b * 0.004);
}

// paper haze over the environment, clearing radially outward from the desk
float envHaze(vec2 uv, float d) {
  if (d >= 0.99999) return uHazeAmount;
  vec4 v = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec3 w = (uCamWorld * vec4(v.xyz / v.w, 1.0)).xyz;
  float r = length(w.xz - uFocus.xz);
  return smoothstep(uHazeRadius * 0.6, uHazeRadius, r) * uHazeAmount;
}

void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  bool desk = deskAt(uv, depth);
  vec3 scene = desk ? inputColor.rgb : mix(inputColor.rgb, uPaper, envHaze(uv, depth));
  if (uAscii <= 0.0) { outputColor = vec4(scene, inputColor.a); return; }

  vec2 px = uv * resolution;
  vec2 cell = floor(px / uCellPx);
  vec2 inCell = fract(px / uCellPx);
  vec4 c = texelFetch(uCellTex, ivec2(cell), 0);

  // per-cell dissolve timing: resolves outward from the middle of the frame
  vec2 cUv = (cell + 0.5) * uCellPx / resolution;
  vec2 centred = (cUv - 0.5) * vec2(resolution.x / resolution.y, 1.0);
  float n = hash(cell) * 0.55 + length(centred) * 0.9;
  float t = clamp((uDissolve * 1.5 - n) / 0.22, 0.0, 1.0);

  if (c.a < 0.0) {
    // an empty character cell: desk pixels in it stay paper until the cell resolves
    vec3 o = desk ? mix(uPaper, scene, smoothstep(0.45, 1.0, t)) : scene;
    outputColor = vec4(mix(scene, o, uAscii), 1.0);
    return;
  }
  float glyph = glyphAt(uGlyphs, floor(c.a), inCell, uCellPx);
  vec3 ink = mix(uInk, clamp(c.rgb * 0.92, 0.0, 1.0), uColorize);
  vec3 ascii = mix(uPaper, ink, glyph * fract(c.a) / 0.98);
  // glyph → colour block → full image
  vec3 mid = mix(ascii, c.rgb, smoothstep(0.0, 0.5, t));
  vec3 result = mix(mid, scene, smoothstep(0.45, 1.0, t));
  outputColor = vec4(mix(scene, result, uAscii), 1.0);
}
`

/** Full-resolution part of the reveal: desk mask, paper haze, glyphs from the cell texture. */
export class IntroEffect extends Effect {
  constructor(glyphs: Texture, cells: AsciiCells, paper: Color, ink: Color) {
    super('IntroEffect', introFragment, {
      blendFunction: BlendFunction.NORMAL,
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, Uniform>([
        ['uGlyphs', new Uniform(glyphs)],
        ['uDeskDepth', new Uniform(null)],
        ['uCellTex', new Uniform(cells.target.texture)],
        ['uCellPx', new Uniform(cells.cellPx)],
        ['uAscii', new Uniform(1)],
        ['uDissolve', new Uniform(0)],
        ['uColorize', new Uniform(0)],
        ['uHazeRadius', new Uniform(0.05)],
        ['uHazeAmount', new Uniform(1)],
        ['uPaper', new Uniform(paper)],
        ['uInk', new Uniform(ink)],
        ['uProjInv', new Uniform(new Matrix4())],
        ['uCamWorld', new Uniform(new Matrix4())],
        ['uFocus', new Uniform(new Vector3(0.05, 0.6, 0.05))],
      ]),
    })
  }

  set(name: string, value: number) {
    ;(this.uniforms.get(name) as Uniform<number>).value = value
  }

  get(name: string): number {
    return (this.uniforms.get(name) as Uniform<number>).value
  }

  /** Keep the world-space reconstruction in step with the camera. */
  syncCamera(camera: Camera) {
    ;(this.uniforms.get('uProjInv') as Uniform<Matrix4>).value.copy(camera.projectionMatrixInverse)
    ;(this.uniforms.get('uCamWorld') as Uniform<Matrix4>).value.copy(camera.matrixWorld)
  }

  setDeskDepth(t: Texture | null) {
    ;(this.uniforms.get('uDeskDepth') as Uniform<Texture | null>).value = t
  }
}
