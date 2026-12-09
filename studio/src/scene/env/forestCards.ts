import { CanvasTexture, LinearMipmapLinearFilter, SRGBColorSpace, Texture } from 'three'

import { ATLAS_SIZE, paintConiferAtlas } from './coniferPaint'

/** Main-thread fallback when the worker could not paint (no OffscreenCanvas). */
export function createConiferAtlas(): Texture {
  const c = document.createElement('canvas')
  c.width = ATLAS_SIZE.width
  c.height = ATLAS_SIZE.height
  paintConiferAtlas(c.getContext('2d')!)
  return configureAtlas(new CanvasTexture(c))
}

/** A bitmap painted (and flipped) in the worker: decoded and ready, no main-thread work. */
export function atlasFromBitmap(bitmap: ImageBitmap): Texture {
  const tex = new Texture(bitmap)
  tex.flipY = false
  tex.needsUpdate = true
  return configureAtlas(tex)
}

function configureAtlas(tex: Texture): Texture {
  tex.colorSpace = SRGBColorSpace
  tex.minFilter = LinearMipmapLinearFilter
  tex.anisotropy = 4
  return tex
}
