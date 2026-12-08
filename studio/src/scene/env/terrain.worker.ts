/// <reference lib="webworker" />
import { buildTerrain } from './terrainField'

self.onmessage = (e: MessageEvent<{ angular: number; radial: number; trees: number }>) => {
  const { angular, radial, trees } = e.data
  const out = buildTerrain(angular, radial, trees, (f) => self.postMessage({ type: 'progress', f }))
  self.postMessage({ type: 'done', out }, [
    out.positions.buffer,
    out.normals.buffer,
    out.sunVis.buffer,
    out.index.buffer,
    out.trees.buffer,
  ] as Transferable[])
}
