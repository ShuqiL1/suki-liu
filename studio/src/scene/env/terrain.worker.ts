/// <reference lib="webworker" />
import { ATLAS_SIZE, paintConiferAtlas } from './coniferPaint'
import { buildTerrain, setTerrainSun } from './terrainField'
import { scatterFlowers, scatterGrass, treeInstances, type ChunkedInstances } from './vegetationField'

export interface WorldRequest {
  angular: number
  radial: number
  trees: number
  grass: { near: number; far: number; horizon: number; flowers: number }
  /** direction towards the sun (the lighting look's) */
  sun: [number, number, number]
}

/** Everything heavy about the world, built off the main thread and transferred without copies. */
self.onmessage = async (e: MessageEvent<WorldRequest>) => {
  const { angular, radial, trees, grass, sun } = e.data
  setTerrainSun(sun[0], sun[1], sun[2])
  const report = (f: number) => self.postMessage({ type: 'progress', f })
  const terrain = buildTerrain(angular, radial, trees, (f) => report(f * 0.7))
  const near = scatterGrass({ count: grass.near, rMin: 0, rMax: 7.5, heightRange: [0.32, 0.78], width: [0.007, 0.014], cell: 3.75 }, 1)
  report(0.78)
  const far = scatterGrass({ count: grass.far, rMin: 7.2, rMax: 42, heightRange: [0.42, 0.9], width: [0.016, 0.034], cell: 12 }, 2)
  report(0.86)
  const horizon = scatterGrass({ count: grass.horizon, rMin: 40, rMax: 140, heightRange: [0.55, 1.05], width: [0.06, 0.14], cell: 35 }, 3)
  report(0.92)
  const flowers = scatterFlowers(grass.flowers, 26)
  const forest = treeInstances(terrain.trees)
  report(0.96)

  // paint the conifer atlas here too, flipped for upload, when the browser supports it
  let atlas: ImageBitmap | null = null
  try {
    if (typeof OffscreenCanvas !== 'undefined') {
      const c = new OffscreenCanvas(ATLAS_SIZE.width, ATLAS_SIZE.height)
      const g = c.getContext('2d')
      if (g) {
        paintConiferAtlas(g)
        atlas = await createImageBitmap(c, { imageOrientation: 'flipY', premultiplyAlpha: 'none' })
      }
    }
  } catch {
    atlas = null
  }
  report(1)

  const transfer: Transferable[] = [terrain.positions.buffer, terrain.normals.buffer, terrain.sunVis.buffer, terrain.index.buffer]
  const collect = (c: ChunkedInstances) => {
    transfer.push(c.chunks.buffer)
    for (const a of Object.values(c.attributes)) transfer.push(a.array.buffer)
  }
  for (const c of [near, far, horizon, flowers, forest]) collect(c)
  if (atlas) transfer.push(atlas)
  self.postMessage({ type: 'done', out: { terrain, near, far, horizon, flowers, forest, atlas } }, transfer)
}
