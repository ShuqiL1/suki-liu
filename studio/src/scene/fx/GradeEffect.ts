import { Effect } from 'postprocessing'
import { Uniform, Vector3 } from 'three'
import { LOOK } from '../look'

/**
 * Small film-style grade after tone mapping: warm white balance for the late
 * afternoon, lifted blacks, and a gentle S-curve on luminance.
 */
const fragment = /* glsl */ `
uniform vec3 uBalance;
uniform float uLift;
uniform float uCurve;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = inputColor.rgb * uBalance;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float s = l * l * (3.0 - 2.0 * l);
  c *= mix(1.0, s / max(l, 1e-4), uCurve);
  c = c * (1.0 - uLift) + uLift * vec3(0.98, 0.96, 0.93);
  outputColor = vec4(c, inputColor.a);
}
`

export class GradeEffect extends Effect {
  constructor() {
    super('GradeEffect', fragment, {
      uniforms: new Map<string, Uniform>([
        ['uBalance', new Uniform(new Vector3(...LOOK.grade.balance))],
        ['uLift', new Uniform(LOOK.grade.lift)],
        ['uCurve', new Uniform(LOOK.grade.curve)],
      ]),
    })
  }
}
