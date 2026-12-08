/// <reference types="vite/client" />

declare module 'virtual:asset-sizes' {
  const sizes: Record<string, number>
  export default sizes
}

declare module 'n8ao' {
  import type { Camera, Color, Scene } from 'three'
  import type { Pass } from 'postprocessing'
  export class N8AOPostPass extends Pass {
    constructor(scene: Scene, camera: Camera, width?: number, height?: number)
    configuration: {
      aoRadius: number
      distanceFalloff: number
      intensity: number
      aoSamples: number
      denoiseSamples: number
      denoiseRadius: number
      halfRes: boolean
      gammaCorrection: boolean
      color: Color
      screenSpaceRadius: boolean
    }
    setQualityMode(mode: 'Performance' | 'Low' | 'Medium' | 'High' | 'Ultra'): void
  }
}
