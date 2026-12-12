import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three'
import { seatedPose } from './IntroDirector'

/** Shared pieces of the camera transitions (the book, the resume). */

export const easeInOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
export const easeInOutSine = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * x)
/** 0..1 progress of t through [a, b]. */
export const span = (t: number, [a, b]: readonly [number, number]) => MathUtils.clamp((t - a) / (b - a), 0, 1)
export const damp = (from: number, to: number, lambda: number, dt: number) => from + (to - from) * (1 - Math.exp(-lambda * dt))

export interface Pose {
  pos: Vector3
  quat: Quaternion
  fov: number
}

export const pose = (): Pose => ({ pos: new Vector3(), quat: new Quaternion(), fov: 30 })

/** The seated homepage camera, without pointer parallax (see IntroDirector's applyPose). */
export function homePose(aspect: number, out: Pose): Pose {
  const p = seatedPose(aspect)
  const ce = Math.cos(p.el)
  out.pos.set(Math.sin(p.az) * ce, Math.sin(p.el), Math.cos(p.az) * ce).multiplyScalar(p.dist).add(p.target)
  const m = new Matrix4().lookAt(out.pos, p.target, new Vector3(0, 1, 0))
  out.quat.setFromRotationMatrix(m)
  out.fov = p.fov
  return out
}
