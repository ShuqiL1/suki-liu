import { InstancedBufferAttribute, InstancedBufferGeometry, Sphere, Vector3, type BufferGeometry } from 'three'
import type { QualitySettings } from '../../config'
import type { Task } from '../../loading/assets'
import type { TerrainBuild } from './terrainField'
import type { WorldRequest } from './terrain.worker'
import { SUN_DIRECTION } from '../../config'
import type { ChunkedInstances } from './vegetationField'

export interface WorldData {
  terrain: TerrainBuild
  near: ChunkedInstances
  far: ChunkedInstances
  horizon: ChunkedInstances
  flowers: ChunkedInstances
  forest: ChunkedInstances
  atlas: ImageBitmap | null
}

export const worldData: { current: WorldData | null } = { current: null }

/** Preload task: the valley, meadow, wildflowers and forest are all built in one worker. */
export function worldTask(q: QualitySettings): Task {
  return {
    label: 'world/valley.heightfield',
    weight: 1_100_000,
    run: (report) =>
      new Promise((resolve, reject) => {
        const worker = new Worker(new URL('./terrain.worker.ts', import.meta.url), { type: 'module' })
        worker.onmessage = (e) => {
          if (e.data.type === 'progress') report(e.data.f)
          else {
            worldData.current = e.data.out as WorldData
            worker.terminate()
            resolve()
          }
        }
        worker.onerror = (err) => reject(err)
        worker.postMessage({
          angular: q.terrainSegments[0],
          radial: q.terrainSegments[1],
          trees: q.trees,
          grass: { near: q.grassNear, far: q.grassFar, horizon: q.grassHorizon, flowers: q.flowers },
          sun: [SUN_DIRECTION.x, SUN_DIRECTION.y, SUN_DIRECTION.z],
        } satisfies WorldRequest)
      }),
  }
}

/** One instanced geometry per spatial chunk, sharing the base mesh's buffers. */
export function chunkGeometries(base: BufferGeometry, data: ChunkedInstances, skip: string[] = []): InstancedBufferGeometry[] {
  const out: InstancedBufferGeometry[] = []
  const c = data.chunks
  for (let k = 0; k < c.length; k += 6) {
    const start = c[k]
    const count = c[k + 1]
    const g = new InstancedBufferGeometry()
    g.index = base.index
    for (const [name, attr] of Object.entries(base.attributes)) g.setAttribute(name, attr)
    for (const [name, a] of Object.entries(data.attributes)) {
      if (skip.includes(name)) continue
      g.setAttribute(name, new InstancedBufferAttribute(a.array.subarray(start * a.size, (start + count) * a.size), a.size))
    }
    g.instanceCount = count
    g.boundingSphere = new Sphere(new Vector3(c[k + 2], c[k + 3], c[k + 4]), c[k + 5])
    out.push(g)
  }
  return out
}
