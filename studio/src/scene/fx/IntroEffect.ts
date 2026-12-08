import { BlendFunction, Effect, EffectAttribute } from 'postprocessing'
import { CanvasTexture, Color, LinearFilter, LinearMipmapLinearFilter, Matrix4, Uniform, Vector2, Vector3, type Camera, type Texture } from 'three'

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

const fragment = /* glsl */ `
uniform sampler2D uGlyphs;
uniform sampler2D uDeskDepth;
uniform vec2 uCell;
uniform float uProgress;
uniform float uAscii;
uniform float uDissolve;
uniform float uColorize;
uniform float uHazeRadius;
uniform float uHazeAmount;
uniform vec3 uPaper;
uniform vec3 uInk;
uniform float uTimeA;
uniform float uDebug;
uniform mat4 uProjInv;
uniform mat4 uCamWorld;
uniform vec3 uFocus;

const float GLYPHS = 14.0;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float luma(vec3 c) { return pow(clamp(dot(c, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0), 1.0 / 2.2); }

// The workspace is rendered into its own depth target; a pixel belongs to the
// desk when that depth matches the scene depth (so grass in front still occludes).
bool deskAt(vec2 uv, float d) {
  float dd = texture2D(uDeskDepth, uv).r;
  if (dd >= 0.99999 || d >= 0.99999) return false;
  float a = -getViewZ(dd);
  float b = -getViewZ(d);
  return abs(a - b) < max(0.006, b * 0.004);
}

// Paper haze over the environment, clearing radially outward from the desk.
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
  if (uDebug > 0.5) { outputColor = vec4(desk ? 1.0 : 0.0, envHaze(uv, depth), 0.0, 1.0); return; }
  if (uAscii <= 0.0) { outputColor = vec4(scene, inputColor.a); return; }

  vec2 px = uv * resolution;
  vec2 cell = floor(px / uCell);
  vec2 inCell = fract(px / uCell);
  vec2 cUv = (cell + 0.5) * uCell / resolution;
  vec2 stp = uCell / resolution;

  float dC = readDepth(cUv);
  bool deskC = deskAt(cUv, dC);

  // per-cell dissolve timing: resolves outward from the middle of the frame
  vec2 centred = (cUv - 0.5) * vec2(resolution.x / resolution.y, 1.0);
  float n = hash(cell) * 0.55 + length(centred) * 0.9;
  float t = clamp((uDissolve * 1.5 - n) / 0.22, 0.0, 1.0);

  if (!deskC) {
    // an empty character cell: desk pixels that fall in it stay paper until the cell resolves
    vec3 o = desk ? mix(uPaper, scene, smoothstep(0.45, 1.0, t)) : scene;
    outputColor = vec4(mix(scene, o, uAscii), 1.0);
    return;
  }

  // average a 2x2 sample of the cell for luminance and colour
  vec3 col = vec3(0.0);
  col += texture2D(inputBuffer, cUv + stp * vec2(-0.25, -0.25)).rgb;
  col += texture2D(inputBuffer, cUv + stp * vec2(0.25, -0.25)).rgb;
  col += texture2D(inputBuffer, cUv + stp * vec2(-0.25, 0.25)).rgb;
  col += texture2D(inputBuffer, cUv + stp * vec2(0.25, 0.25)).rgb;
  col *= 0.25;

  // silhouette and crease detection from neighbouring cells
  vec2 uL = cUv - vec2(stp.x, 0.0);
  vec2 uR = cUv + vec2(stp.x, 0.0);
  vec2 uD = cUv - vec2(0.0, stp.y);
  vec2 uU = cUv + vec2(0.0, stp.y);
  float zL = readDepth(uL);
  float zR = readDepth(uR);
  float zD = readDepth(uD);
  float zU = readDepth(uU);
  bool kL = deskAt(uL, zL);
  bool kR = deskAt(uR, zR);
  bool kD = deskAt(uD, zD);
  bool kU = deskAt(uU, zU);
  float vC = -getViewZ(dC);
  float vL = kL ? -getViewZ(zL) : vC * 1.5;
  float vR = kR ? -getViewZ(zR) : vC * 1.5;
  float vD = kD ? -getViewZ(zD) : vC * 1.5;
  float vU = kU ? -getViewZ(zU) : vC * 1.5;
  vec2 g = vec2(vR - vL, vU - vD) / max(vC, 0.2);
  float lumL = luma(texture2D(inputBuffer, uL).rgb);
  float lumR = luma(texture2D(inputBuffer, uR).rgb);
  float lumD = luma(texture2D(inputBuffer, uD).rgb);
  float lumU = luma(texture2D(inputBuffer, uU).rgb);
  vec2 gl = vec2(lumR - lumL, lumU - lumD);
  float silhouette = (!kL || !kR || !kU || !kD) ? 1.0 : 0.0;
  float crease = smoothstep(0.06, 0.16, length(g)) + smoothstep(0.3, 0.5, length(gl)) * 0.6;
  float edge = clamp(max(silhouette, crease), 0.0, 1.0);
  vec2 dir = length(g) > 0.02 ? g : gl;
  float ang = atan(dir.y, dir.x) + 1.5707963; // the stroke runs perpendicular to the gradient
  float o = mod(floor((ang / 3.14159265) * 4.0 + 0.5), 4.0);
  float strokeIdx = 10.0 + o;

  // density from shading: darker cells take denser glyphs
  float L = luma(col);
  float density = smoothstep(0.93, 0.28, L);
  float fillOn = smoothstep(0.18, 0.5, uProgress);
  float richness = smoothstep(0.72, 1.0, uProgress);
  float maxIdx = floor(mix(3.0, 9.0, richness) * fillOn + 0.5);
  float idx = min(floor(density * mix(5.0, 9.99, richness) + 0.35), maxIdx);
  float fillMask = step(0.5, idx);

  float strokeOn = smoothstep(0.0, 0.06, uProgress);
  float useStroke = step(0.5, edge) * strokeOn * step(idx, floor(mix(6.0, 4.0, richness) + 0.5));
  float gIdx = useStroke > 0.5 ? strokeIdx : idx;
  float present = max(useStroke, fillMask);

  // gentle shimmer on freshly revealed cells keeps the loader alive
  float flick = step(0.985, hash(cell + floor(uTimeA * 9.0))) * (1.0 - richness);
  gIdx = flick > 0.5 && present > 0.5 ? mod(gIdx + 1.0, 10.0) : gIdx;

  vec2 guv = vec2((gIdx + clamp(inCell.x, 0.04, 0.96)) / GLYPHS, clamp(inCell.y, 0.02, 0.98));
  float glyph = texture2D(uGlyphs, guv).r;
  float inkAlpha = mix(0.38, 1.0, smoothstep(0.0, 0.35, uProgress)) * present;
  vec3 ink = mix(uInk, clamp(col * 0.92, 0.0, 1.0), uColorize);
  vec3 ascii = mix(uPaper, ink, glyph * inkAlpha);

  // dissolve: glyph → colour block → full image
  vec3 mid = mix(ascii, col, smoothstep(0.0, 0.5, t));
  vec3 result = mix(mid, scene, smoothstep(0.45, 1.0, t));
  outputColor = vec4(mix(scene, result, uAscii), 1.0);
}
`

export class IntroEffect extends Effect {
  constructor(glyphs: Texture, paper: Color, ink: Color) {
    super('IntroEffect', fragment, {
      blendFunction: BlendFunction.NORMAL,
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, Uniform>([
        ['uGlyphs', new Uniform(glyphs)],
        ['uDeskDepth', new Uniform(null)],
        ['uCell', new Uniform(new Vector2(8, 14))],
        ['uProgress', new Uniform(0)],
        ['uAscii', new Uniform(1)],
        ['uDissolve', new Uniform(0)],
        ['uColorize', new Uniform(0)],
        ['uHazeRadius', new Uniform(0.5)],
        ['uHazeAmount', new Uniform(1)],
        ['uPaper', new Uniform(paper)],
        ['uInk', new Uniform(ink)],
        ['uTimeA', new Uniform(0)],
        ['uProjInv', new Uniform(new Matrix4())],
        ['uCamWorld', new Uniform(new Matrix4())],
        ['uFocus', new Uniform(new Vector3(0.05, 0.6, 0.05))],
        ['uDebug', new Uniform(parseFloat(new URLSearchParams(location.search).get('depthviz') ?? '0'))],
      ]),
    })
  }

  set(name: string, value: number) {
    ;(this.uniforms.get(name) as Uniform<number>).value = value
  }

  /** Keep the world-space reconstruction in step with the camera. */
  syncCamera(camera: Camera) {
    ;(this.uniforms.get('uProjInv') as Uniform<Matrix4>).value.copy(camera.projectionMatrixInverse)
    ;(this.uniforms.get('uCamWorld') as Uniform<Matrix4>).value.copy(camera.matrixWorld)
  }

  get(name: string): number {
    return (this.uniforms.get(name) as Uniform<number>).value
  }
}
