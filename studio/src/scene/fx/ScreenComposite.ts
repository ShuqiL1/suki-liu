import { BlendFunction, Effect } from 'postprocessing'
import { Matrix3, Uniform, Vector3, type Camera, type Object3D, type Texture } from 'three'

const fragment = /* glsl */ `
uniform sampler2D uScreen;
uniform mat3 uH;
uniform float uBlend;

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  outputColor = inputColor;
  if (uBlend <= 0.0) return;
  vec3 p = uH * vec3(uv, 1.0);
  if (p.z <= 0.0) return;
  vec2 t = p.xy / p.z;
  // one-pixel antialiased edge in screen space
  vec2 e = min(t, 1.0 - t) / max(fwidth(t), vec2(1e-6));
  float inside = clamp(min(e.x, e.y) + 0.5, 0.0, 1.0);
  vec3 s = texture2D(uScreen, t).rgb;
  outputColor = vec4(mix(inputColor.rgb, s, uBlend * inside), inputColor.a);
}
`

const corners = [new Vector3(), new Vector3(), new Vector3(), new Vector3()]
const tmp = new Matrix3()

/**
 * Shows the monitor's picture exactly as drawn, inside the display's on-screen outline.
 *
 * As the camera arrives at the screen, the lit, tone-mapped and graded display is
 * blended to the raw texture, so the last frame of the fly-in holds the same pixels the
 * HTML gallery shows when it takes over (and the first frame of the fly-out, the reverse).
 * The display's four projected corners give a homography from output UV to texture UV.
 */
export class ScreenComposite extends Effect {
  constructor() {
    super('ScreenComposite', fragment, {
      blendFunction: BlendFunction.SRC,
      uniforms: new Map<string, Uniform>([
        ['uScreen', new Uniform(null)],
        ['uH', new Uniform(new Matrix3())],
        ['uBlend', new Uniform(0)],
      ]),
    })
  }

  set blend(v: number) {
    this.uniforms.get('uBlend')!.value = v
  }
  get blend(): number {
    return this.uniforms.get('uBlend')!.value as number
  }

  /**
   * Point the composite at a display plane of size w×h (local XY, facing +Z) drawn with
   * `texture`, as seen by `camera` this frame.
   */
  track(camera: Camera, display: Object3D, w: number, h: number, texture: Texture) {
    this.uniforms.get('uScreen')!.value = texture
    // texture (0,0) is the display's bottom-left corner (flipY canvas texture)
    corners[0].set(-w / 2, -h / 2, 0)
    corners[1].set(w / 2, -h / 2, 0)
    corners[2].set(w / 2, h / 2, 0)
    corners[3].set(-w / 2, h / 2, 0)
    const q: number[] = []
    for (const c of corners) {
      c.applyMatrix4(display.matrixWorld).project(camera)
      q.push(c.x * 0.5 + 0.5, c.y * 0.5 + 0.5)
    }
    const [x0, y0, x1, y1, x2, y2, x3, y3] = q
    // unit square → quad (Heckbert), then invert: output UV → texture UV
    const sx = x0 - x1 + x2 - x3
    const sy = y0 - y1 + y2 - y3
    let a: number, b: number, c: number, d: number, e: number, f: number, g: number, hh: number
    if (Math.abs(sx) < 1e-9 && Math.abs(sy) < 1e-9) {
      a = x1 - x0
      b = x3 - x0
      c = x0
      d = y1 - y0
      e = y3 - y0
      f = y0
      g = 0
      hh = 0
    } else {
      const dx1 = x1 - x2
      const dx2 = x3 - x2
      const dy1 = y1 - y2
      const dy2 = y3 - y2
      const den = dx1 * dy2 - dx2 * dy1
      g = (sx * dy2 - dx2 * sy) / den
      hh = (dx1 * sy - sx * dy1) / den
      a = x1 - x0 + g * x1
      b = x3 - x0 + hh * x3
      c = x0
      d = y1 - y0 + g * y1
      e = y3 - y0 + hh * y3
      f = y0
    }
    tmp.set(a, b, c, d, e, f, g, hh, 1)
    this.uniforms.get('uH')!.value.copy(tmp).invert()
  }
}
