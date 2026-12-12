import {
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
} from 'three'
import sizes from 'virtual:asset-sizes'
import { studio } from '../state/store'
import { recordAsset } from '../perf/perf'

type Kind = 'font' | 'texture' | 'data' | 'hdr'

interface Entry {
  key: string
  path: string
  kind: Kind
  label: string
  srgb?: boolean
  family?: string
  weight?: string
  style?: string
}

/** Every byte the first frame of the finished scene depends on. */
const MANIFEST: Entry[] = [
  { key: 'mono400', path: 'assets/fonts/dm-mono-latin-400-normal.woff2', kind: 'font', family: 'DM Mono', weight: '400', label: 'type/dm-mono.regular' },
  { key: 'mono500', path: 'assets/fonts/dm-mono-latin-500-normal.woff2', kind: 'font', family: 'DM Mono', weight: '500', label: 'type/dm-mono.medium' },
  { key: 'sans400', path: 'assets/fonts/dm-sans-latin-400-normal.woff2', kind: 'font', family: 'DM Sans', weight: '400', label: 'type/dm-sans.regular' },
  { key: 'sans500', path: 'assets/fonts/dm-sans-latin-500-normal.woff2', kind: 'font', family: 'DM Sans', weight: '500', label: 'type/dm-sans.medium' },
  { key: 'sans600', path: 'assets/fonts/dm-sans-latin-600-normal.woff2', kind: 'font', family: 'DM Sans', weight: '600', label: 'type/dm-sans.semibold' },
  { key: 'serif', path: 'assets/fonts/instrument-serif-latin-400-normal.woff2', kind: 'font', family: 'Instrument Serif', weight: '400', label: 'type/instrument-serif' },
  { key: 'serifItalic', path: 'assets/fonts/instrument-serif-latin-400-italic.woff2', kind: 'font', family: 'Instrument Serif', weight: '400', style: 'italic', label: 'type/instrument-serif.italic' },
  { key: 'walnutAlbedo', path: 'assets/textures/walnut_albedo.webp', kind: 'texture', srgb: true, label: 'desk/walnut.albedo' },
  { key: 'walnutRough', path: 'assets/textures/walnut_rough.webp', kind: 'texture', label: 'desk/walnut.roughness' },
  { key: 'walnutNormal', path: 'assets/textures/walnut_normal.webp', kind: 'texture', label: 'desk/walnut.normal' },
  { key: 'paperAlbedo', path: 'assets/textures/paper_albedo.webp', kind: 'texture', srgb: true, label: 'paper/fibre.albedo' },
  { key: 'paperNormal', path: 'assets/textures/paper_normal.webp', kind: 'texture', label: 'paper/fibre.normal' },
  { key: 'smudge', path: 'assets/textures/smudge_rough.webp', kind: 'texture', label: 'surface/fingerprints' },
  { key: 'brushedRough', path: 'assets/textures/brushed_rough.webp', kind: 'texture', label: 'metal/brushed.roughness' },
  { key: 'brushedNormal', path: 'assets/textures/brushed_normal.webp', kind: 'texture', label: 'metal/brushed.normal' },
  { key: 'plasticNormal', path: 'assets/textures/plastic_normal.webp', kind: 'texture', label: 'plastic/mould.normal' },
  { key: 'fabricNormal', path: 'assets/textures/fabric_normal.webp', kind: 'texture', label: 'fabric/weave.normal' },
  { key: 'fabricAo', path: 'assets/textures/fabric_ao.webp', kind: 'texture', label: 'fabric/weave.ao' },
  { key: 'cat', path: 'assets/photos/cat.jpg', kind: 'texture', srgb: true, label: 'personal/cat.jpg' },
  { key: 'resumeThumb', path: 'assets/resume/page-1-thumb.webp', kind: 'texture', srgb: true, label: 'paper/resume.page-1' },
  { key: 'hdri', path: 'assets/hdri/meadow_sky_1k_log.webp', kind: 'hdr', label: 'light/meadow.hdri' },
]

export interface Task {
  label: string
  /** Relative cost expressed in bytes so it blends with downloads. */
  weight: number
  run: (report: (fraction: number) => void) => Promise<void>
}

export const assets = {
  textures: {} as Record<string, Texture>,
  hdriBitmap: null as ImageBitmap | null,
}

/**
 * The loading percentage covers downloads, the world worker and GPU preparation
 * (shader compilation, uploads, environment pre-filtering), so 100% really means
 * the reveal can start without a hitch.
 */
const PREP_WEIGHT = 900_000
const load = { done: 0, total: 1, prep: 0 }
function publishProgress(currentAsset?: string) {
  const p = (load.done + load.prep * PREP_WEIGHT) / (load.total + PREP_WEIGHT)
  studio.set(currentAsset ? { progress: Math.min(1, p), currentAsset } : { progress: Math.min(1, p) })
}
export function setPrepProgress(f: number, label: string) {
  load.prep = Math.min(1, Math.max(load.prep, f))
  publishProgress(label)
}

const base = import.meta.env.BASE_URL

async function fetchBytes(url: string, onBytes: (n: number) => void): Promise<ArrayBuffer> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${res.status} ${url}`)
  if (!res.body) {
    const buf = await res.arrayBuffer()
    onBytes(buf.byteLength)
    return buf
  }
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    total += value.byteLength
    onBytes(value.byteLength)
  }
  const out = new Uint8Array(total)
  let offset = 0
  for (const c of chunks) {
    out.set(c, offset)
    offset += c.byteLength
  }
  return out.buffer
}

async function materialise(entry: Entry, buffer: ArrayBuffer): Promise<void> {
  switch (entry.kind) {
    case 'font': {
      const face = new FontFace(entry.family!, buffer, { weight: entry.weight, style: entry.style ?? 'normal' })
      await face.load()
      document.fonts.add(face)
      return
    }
    case 'texture': {
      // createImageBitmap decodes off the main thread and hands WebGL a ready bitmap,
      // so the first upload never stalls on a lazy image decode
      const mime = entry.path.endsWith('.jpg') ? 'image/jpeg' : 'image/webp'
      const bitmap = await createImageBitmap(new Blob([buffer], { type: mime }), { imageOrientation: 'flipY' })
      const tex = new Texture(bitmap)
      tex.flipY = false
      tex.colorSpace = entry.srgb ? SRGBColorSpace : NoColorSpace
      tex.wrapS = tex.wrapT = RepeatWrapping
      tex.anisotropy = 8
      tex.needsUpdate = true
      assets.textures[entry.key] = tex
      return
    }
    case 'hdr': {
      // HDR radiance stored log-encoded in a lossless WebP (0..6 range, ~0.7% mean error).
      // Decoded on the GPU during the loading stage (see environment.ts): no per-pixel JS loop.
      assets.hdriBitmap = await createImageBitmap(new Blob([buffer], { type: 'image/webp' }), {
        colorSpaceConversion: 'none',
        premultiplyAlpha: 'none',
        imageOrientation: 'flipY',
      })
      return
    }
    default:
      return
  }
}

/**
 * Streams every manifest entry and runs the procedural tasks, reporting a single
 * byte-weighted fraction to the store. Displayed progress is eased separately in
 * the intro director but is never allowed to run ahead of this value.
 */
export async function preload(tasks: Task[]): Promise<void> {
  const fileWeights = MANIFEST.map((e) => (sizes as Record<string, number>)[e.path] ?? 200_000)
  const total = fileWeights.reduce((a, b) => a + b, 0) + tasks.reduce((a, t) => a + t.weight, 0)
  const done = new Array(MANIFEST.length + tasks.length).fill(0)
  const finished = new Array(MANIFEST.length + tasks.length).fill(false)
  const labels = [...MANIFEST.map((e) => e.label), ...tasks.map((t) => t.label)]

  load.total = total
  let raf = 0
  const publish = () => {
    raf = 0
    load.done = done.reduce((a, b) => a + b, 0)
    publishProgress(labels.find((_, i) => !finished[i]) ?? 'gpu/prepare')
  }
  const schedule = () => {
    if (!raf) raf = requestAnimationFrame(publish)
  }

  const fileJobs = MANIFEST.map(async (entry, i) => {
    const expected = fileWeights[i]
    const tf = performance.now()
    const buffer = await fetchBytes(base + entry.path, (n) => {
      done[i] = Math.min(expected, done[i] + n)
      schedule()
    })
    const td = performance.now()
    await materialise(entry, buffer)
    recordAsset(entry.key, buffer.byteLength, td - tf, performance.now() - td)
    done[i] = expected
    finished[i] = true
    schedule()
  })

  const taskJobs = tasks.map(async (task, j) => {
    const i = MANIFEST.length + j
    const tt = performance.now()
    await task.run((f) => {
      done[i] = task.weight * Math.min(1, Math.max(0, f))
      schedule()
    })
    done[i] = task.weight
    finished[i] = true
    recordAsset(task.label, 0, performance.now() - tt, 0)
    schedule()
  })

  await Promise.all([...fileJobs, ...taskJobs])
  cancelAnimationFrame(raf)
  publish()
  studio.set({ assetsReady: true })
}
