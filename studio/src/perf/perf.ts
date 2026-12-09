/**
 * Lightweight performance instrumentation.
 *
 *   ?perf     on-screen HUD (FPS, frame-time p50/p95, draw calls, triangles, DPR, GPU ms when the
 *             browser exposes timer queries) plus window.__perf.report() for automated runs
 *   ?profile  additionally times every render pass with gl.finish() — accurate per-pass cost, but
 *             it serialises CPU and GPU, so never read FPS from a profile run
 *   #perf     same as ?perf; set by Shift+P, which works where the URL can't be edited
 *             (e.g. inside the Claude artifact preview)
 *
 * With neither flag the hooks below are near-free counter increments.
 */
import { studio } from '../state/store'

const params = new URLSearchParams(location.search)
export const PERF = params.has('perf') || params.has('profile') || location.hash === '#perf'
export const PROFILE = params.has('profile')

interface LongTask {
  start: number
  duration: number
  phase: string
}

const MAX_FRAMES = 20000
const frameMs = new Float32Array(MAX_FRAMES)
const framePhase: string[] = new Array(MAX_FRAMES)
const frameAt = new Float64Array(MAX_FRAMES)
let frameCount = 0

export const perfData = {
  t0: performance.now(),
  marks: {} as Record<string, number>,
  longTasks: [] as LongTask[],
  /** Named values captured at a moment (e.g. compiled program count when preparation ends). */
  snapshots: {} as Record<string, number>,
  renders: {} as Record<string, number>,
  passes: {} as Record<string, { total: number; n: number; max: number }>,
  assets: [] as Array<{ key: string; bytes: number; fetchMs: number; decodeMs: number }>,
  frameInfo: { calls: 0, triangles: 0, points: 0, lines: 0 },
  memory: { geometries: 0, textures: 0, programs: 0, textureMB: 0, renderTargetMB: 0 },
  gpuMs: [] as number[],
  /** main-thread time spent in useFrame callbacks before the composer, and in the composer's GL submission */
  jsMs: [] as number[],
  /** JS heap samples (Chrome only): drops reveal garbage collections caused by per-frame allocation */
  heap: [] as Array<{ t: number; mb: number }>,
  submitMs: [] as number[],
  dpr: 1,
}

export function mark(name: string) {
  if (!(name in perfData.marks)) perfData.marks[name] = performance.now() - perfData.t0
}

export function countRender(name: string) {
  perfData.renders[name] = (perfData.renders[name] ?? 0) + 1
}

export function recordAsset(key: string, bytes: number, fetchMs: number, decodeMs: number) {
  perfData.assets.push({ key, bytes, fetchMs: Math.round(fetchMs), decodeMs: Math.round(decodeMs * 10) / 10 })
}

export function recordPass(name: string, ms: number) {
  const p = (perfData.passes[name] ??= { total: 0, n: 0, max: 0 })
  p.total += ms
  p.n++
  p.max = Math.max(p.max, ms)
}

let currentPhase = 'boot'
studio.subscribe(() => {
  const ph = studio.get().phase
  if (ph !== currentPhase) {
    currentPhase = ph
    mark(`phase:${ph}`)
  }
})

if (PERF) {
  // independent rAF clock: measures what the visitor sees, whatever R3F does
  let last = performance.now()
  const loop = (t: number) => {
    const dt = t - last
    last = t
    if (frameCount < MAX_FRAMES) {
      frameMs[frameCount] = dt
      framePhase[frameCount] = currentPhase
      frameAt[frameCount] = t - perfData.t0
      frameCount++
    }
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
  const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory
  if (mem) setInterval(() => perfData.heap.push({ t: performance.now() - perfData.t0, mb: mem.usedJSHeapSize / 1048576 }), 100)
  try {
    const po = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) perfData.longTasks.push({ start: e.startTime - perfData.t0, duration: e.duration, phase: currentPhase })
    })
    po.observe({ type: 'longtask', buffered: true })
  } catch {
    /* long task API unavailable */
  }
}

function stats(values: number[]) {
  if (!values.length) return null
  const s = [...values].sort((a, b) => a - b)
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))]
  const mean = s.reduce((a, b) => a + b, 0) / s.length
  return {
    frames: s.length,
    fps: Math.round((1000 / mean) * 10) / 10,
    meanMs: Math.round(mean * 10) / 10,
    p50: Math.round(q(0.5) * 10) / 10,
    p95: Math.round(q(0.95) * 10) / 10,
    p99: Math.round(q(0.99) * 10) / 10,
    maxMs: Math.round(s[s.length - 1] * 10) / 10,
    over33: s.filter((v) => v > 33.4).length,
    over50: s.filter((v) => v > 50).length,
    // frame-to-frame variation: the visible "stutter" even at a steady average
    jitterMs: Math.round(Math.sqrt(s.reduce((a, b) => a + (b - mean) ** 2, 0) / s.length) * 10) / 10,
  }
}

/** Allocation churn in a window: MB allocated per second (sum of heap rises) and GC count (heap drops). */
export function heapChurn(from: number, to: number) {
  const h = perfData.heap.filter((x) => x.t >= from && x.t <= to)
  let rise = 0
  let gcs = 0
  for (let i = 1; i < h.length; i++) {
    const d = h[i].mb - h[i - 1].mb
    if (d > 0) rise += d
    else if (d < -0.5) gcs++
  }
  const secs = h.length > 1 ? (h[h.length - 1].t - h[0].t) / 1000 : 1
  return { allocMBperSec: Math.round((rise / secs) * 100) / 100, gcs, seconds: Math.round(secs) }
}

/** Frame stats for a phase, or for a time window (ms since load). */
export function frameStats(phase?: string, from = 0, to = Infinity) {
  const vals: number[] = []
  for (let i = 1; i < frameCount; i++) {
    if (phase && framePhase[i] !== phase) continue
    if (frameAt[i] < from || frameAt[i] > to) continue
    vals.push(frameMs[i])
  }
  return stats(vals)
}

export function recentFrames(n: number): number[] {
  const out: number[] = []
  for (let i = Math.max(1, frameCount - n); i < frameCount; i++) out.push(frameMs[i])
  return out
}

export function snapshot(name: string, value: number) {
  if (PERF) perfData.snapshots[name] = value
}

export function report() {
  const phases = ['loading', 'materialize', 'approach', 'explore']
  const lt = (ph: string) => {
    const l = perfData.longTasks.filter((t) => t.phase === ph)
    return { count: l.length, totalMs: Math.round(l.reduce((a, b) => a + b.duration, 0)), maxMs: Math.round(Math.max(0, ...l.map((t) => t.duration))) }
  }
  const passes: Record<string, { meanMs: number; maxMs: number; n: number }> = {}
  for (const [k, v] of Object.entries(perfData.passes)) passes[k] = { meanMs: Math.round((v.total / v.n) * 100) / 100, maxMs: Math.round(v.max * 100) / 100, n: v.n }
  return {
    marks: Object.fromEntries(Object.entries(perfData.marks).map(([k, v]) => [k, Math.round(v)])),
    frames: Object.fromEntries(phases.map((p) => [p, frameStats(p)])),
    longTasks: Object.fromEntries(phases.map((p) => [p, lt(p)])),
    worstLongTasks: [...perfData.longTasks]
      .sort((a, b) => b.duration - a.duration)
      .slice(0, 6)
      .map((t) => ({ at: Math.round(t.start), ms: Math.round(t.duration), phase: t.phase })),
    snapshots: perfData.snapshots,
    renders: perfData.renders,
    frameInfo: perfData.frameInfo,
    memory: perfData.memory,
    passes,
    assets: perfData.assets,
    gpuMs: perfData.gpuMs.length ? stats(perfData.gpuMs.slice(-240)) : null,
    jsMs: stats(perfData.jsMs.slice(-300)),
    submitMs: stats(perfData.submitMs.slice(-300)),
    dpr: perfData.dpr,
  }
}

;(window as unknown as { __perf: unknown }).__perf = { report, frameStats, heapChurn, perfData }
