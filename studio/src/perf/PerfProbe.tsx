import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { Vector2, type Material, type Object3D, type Texture, type WebGLRenderer } from 'three'
import { fx } from '../scene/fx/Effects'
import { studio } from '../state/store'
import { countRender, frameStats, mark, perfData, PERF, PROFILE, recentFrames, recordPass } from './perf'

const TEX_KEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'bumpMap', 'clearcoatNormalMap', 'sheenColorMap']

function textureBytes(t: Texture): number {
  const img = t.image as { width?: number; height?: number } | undefined
  if (!img?.width || !img?.height) return 0
  const bpp = t.type === 1016 /* HalfFloat */ ? 8 : t.type === 1015 /* Float */ ? 16 : 4
  return img.width * img.height * bpp * (t.generateMipmaps || t.mipmaps?.length ? 4 / 3 : 1)
}

/** Unique textures reachable from the scene's materials, uniforms and environment. */
function textureMemoryMB(scene: Object3D & { environment?: Texture | null }): number {
  // clones that share an image share one GPU texture in three.js: count each source once
  const seen = new Map<unknown, Texture>()
  const add = (t: unknown) => {
    if (t && (t as Texture).isTexture) seen.set((t as Texture).source ?? t, t as Texture)
  }
  scene.traverse((o) => {
    const mats = (o as { material?: Material | Material[] }).material
    for (const m of Array.isArray(mats) ? mats : mats ? [mats] : []) {
      for (const k of TEX_KEYS) add((m as unknown as Record<string, unknown>)[k])
      const uniforms = (m as unknown as { uniforms?: Record<string, { value: unknown }> }).uniforms
      if (uniforms) for (const u of Object.values(uniforms)) add(u?.value)
      const fm = o.userData.finalMaterial as Material | undefined
      if (fm) for (const k of TEX_KEYS) add((fm as unknown as Record<string, unknown>)[k])
    }
  })
  add(scene.environment)
  let bytes = 0
  seen.forEach((t) => (bytes += textureBytes(t)))
  return Math.round((bytes / 1048576) * 10) / 10
}

function renderTargetMB(gl: WebGLRenderer): number {
  const size = gl.getDrawingBufferSize(new Vector2())
  const px = size.x * size.y
  // composer: two HalfFloat colour buffers + depth; post passes keep a few more at full and half size
  let bytes = px * 8 * 2 + px * 4
  if (fx.ao) bytes += (px / 4) * 16 * 3
  return Math.round((bytes / 1048576) * 10) / 10
}

/** Instrumentation inside the Canvas: per-frame renderer counters, GPU timer queries, pass timing. */
export function PerfProbe() {
  countRender('PerfProbe')
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const timer = useRef<{ ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null; pending: WebGLQuery[]; active: WebGLQuery | null }>({ ext: null, pending: [], active: null })
  const frame = useRef(0)
  const clock = useRef({ start: 0, pre: 0 })

  useEffect(() => {
    if (!PERF) return
    gl.info.autoReset = false
    const ctx = gl.getContext() as WebGL2RenderingContext
    timer.current.ext = ctx.getExtension('EXT_disjoint_timer_query_webgl2')
    if (!PROFILE) return
    // time the shadow maps separately from the main render
    const sm = gl.shadowMap as unknown as { render: (...a: unknown[]) => void }
    const orig = sm.render.bind(sm)
    sm.render = (...a: unknown[]) => {
      ctx.finish()
      const t = performance.now()
      orig(...a)
      ctx.finish()
      recordPass('shadow-maps', performance.now() - t)
    }
  }, [gl])

  // wrap composer passes once they exist
  useEffect(() => {
    if (!PROFILE) return
    const id = setInterval(() => {
      const c = fx.composer as unknown as { passes: Array<{ name: string; render: (...a: unknown[]) => void; __wrapped?: boolean }> } | null
      if (!c) return
      const ctx = gl.getContext()
      c.passes.forEach((p, i) => {
        if (p.__wrapped) return
        const orig = p.render.bind(p)
        const name = `${i}:${p.name}`
        p.render = (...a: unknown[]) => {
          ctx.finish()
          const t = performance.now()
          orig(...a)
          ctx.finish()
          recordPass(name, performance.now() - t)
        }
        p.__wrapped = true
      })
    }, 500)
    return () => clearInterval(id)
  }, [gl])

  useFrame(() => {
    if (!PERF) return
    clock.current.start = performance.now()
    mark('first-frame')
    gl.info.reset()
    const t = timer.current
    const ctx = gl.getContext() as WebGL2RenderingContext
    if (t.ext && !t.active) {
      const q = ctx.createQuery()
      if (q) {
        ctx.beginQuery(t.ext.TIME_ELAPSED_EXT, q)
        t.active = q
      }
    }
  }, -1000)

  // runs after every priority-0 callback, before the composer (priority 1)
  useFrame(() => {
    if (!PERF) return
    clock.current.pre = performance.now()
    perfData.jsMs.push(clock.current.pre - clock.current.start)
    if (perfData.jsMs.length > 2000) perfData.jsMs.splice(0, 1000)
  }, 0.5)

  useFrame(() => {
    if (!PERF) return
    perfData.submitMs.push(performance.now() - clock.current.pre)
    if (perfData.submitMs.length > 2000) perfData.submitMs.splice(0, 1000)
    const t = timer.current
    const ctx = gl.getContext() as WebGL2RenderingContext
    if (t.ext && t.active) {
      ctx.endQuery(t.ext.TIME_ELAPSED_EXT)
      t.pending.push(t.active)
      t.active = null
    }
    if (t.ext && t.pending.length) {
      const q = t.pending[0]
      if (ctx.getQueryParameter(q, ctx.QUERY_RESULT_AVAILABLE)) {
        if (!ctx.getParameter(t.ext.GPU_DISJOINT_EXT)) perfData.gpuMs.push(ctx.getQueryParameter(q, ctx.QUERY_RESULT) / 1e6)
        ctx.deleteQuery(q)
        t.pending.shift()
      }
    }
    const info = gl.info
    perfData.frameInfo = { calls: info.render.calls, triangles: info.render.triangles, points: info.render.points, lines: info.render.lines }
    perfData.dpr = gl.getPixelRatio()
    if (frame.current++ % 30 === 0) {
      perfData.memory = {
        geometries: info.memory.geometries,
        textures: info.memory.textures,
        programs: info.programs?.length ?? 0,
        textureMB: textureMemoryMB(scene),
        renderTargetMB: renderTargetMB(gl),
      }
    }
  }, 1000)

  return null
}

/** ?perf HUD: written straight to the DOM four times a second, never through React. */
export function PerfHud() {
  const ref = useRef<HTMLPreElement>(null)
  useEffect(() => {
    if (!PERF) return
    const id = setInterval(() => {
      const f = recentFrames(120).sort((a, b) => a - b)
      if (!f.length || !ref.current) return
      const mean = f.reduce((a, b) => a + b, 0) / f.length
      const p95 = f[Math.floor(f.length * 0.95)]
      const g = perfData.gpuMs.slice(-60)
      const gpu = g.length ? (g.reduce((a, b) => a + b, 0) / g.length).toFixed(1) + ' ms' : 'n/a'
      const i = perfData.frameInfo
      // frames that missed two vsyncs in the current phase: the number to watch for stutter
      const phase = studio.get().phase
      const ph = frameStats(phase)
      ref.current.textContent =
        `${(1000 / mean).toFixed(0)} fps  ${mean.toFixed(1)} ms  p95 ${p95.toFixed(1)}\n` +
        `gpu ${gpu}  dpr ${perfData.dpr.toFixed(2)}\n` +
        `calls ${i.calls}  tris ${(i.triangles / 1e6).toFixed(2)}M\n` +
        `tex ${perfData.memory.textureMB} MB  prog ${perfData.memory.programs}\n` +
        `${phase}: ${ph ? ph.over33 : 0} frames >33 ms\n` +
        `Shift+P hides`
    }, 250)
    return () => clearInterval(id)
  }, [])
  if (!PERF) return null
  return <pre ref={ref} className="perf-hud" aria-hidden="true" />
}
