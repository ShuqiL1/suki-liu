import {
  DataTexture,
  DataUtils,
  EquirectangularReflectionMapping,
  HalfFloatType,
  LinearFilter,
  LinearSRGBColorSpace,
  NoColorSpace,
  RepeatWrapping,
  RGBAFormat,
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
  hdri: null as DataTexture | null,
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

function decodeImage(buffer: ArrayBuffer, mime: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([buffer], { type: mime }))
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => reject(new Error('decode failed'))
    img.src = url
  })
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
      const mime = entry.path.endsWith('.jpg') ? 'image/jpeg' : 'image/webp'
      const img = await decodeImage(buffer, mime)
      const tex = new Texture(img)
      tex.colorSpace = entry.srgb ? SRGBColorSpace : NoColorSpace
      tex.wrapS = tex.wrapT = RepeatWrapping
      tex.anisotropy = 8
      tex.needsUpdate = true
      assets.textures[entry.key] = tex
      return
    }
    case 'hdr': {
      // HDR radiance stored log-encoded in a lossless WebP (0..6 range, ~0.7% mean error):
      // a third of the .hdr's size, and a file type every static host serves.
      const bitmap = await createImageBitmap(new Blob([buffer], { type: 'image/webp' }), {
        colorSpaceConversion: 'none',
        premultiplyAlpha: 'none',
      })
      const c = document.createElement('canvas')
      c.width = bitmap.width
      c.height = bitmap.height
      const g = c.getContext('2d', { willReadFrequently: true })!
      g.drawImage(bitmap, 0, 0)
      const px = g.getImageData(0, 0, c.width, c.height).data
      const K = 16
      const range = Math.log2(1 + 6 * K)
      const lut = new Float32Array(256)
      for (let i = 0; i < 256; i++) lut[i] = (Math.pow(2, (i / 255) * range) - 1) / K
      const half = new Uint16Array(c.width * c.height * 4)
      for (let i = 0, n = c.width * c.height; i < n; i++) {
        half[i * 4] = DataUtils.toHalfFloat(lut[px[i * 4]])
        half[i * 4 + 1] = DataUtils.toHalfFloat(lut[px[i * 4 + 1]])
        half[i * 4 + 2] = DataUtils.toHalfFloat(lut[px[i * 4 + 2]])
        half[i * 4 + 3] = DataUtils.toHalfFloat(1)
      }
      const tex = new DataTexture(half, c.width, c.height, RGBAFormat, HalfFloatType)
      tex.colorSpace = LinearSRGBColorSpace
      tex.mapping = EquirectangularReflectionMapping
      tex.minFilter = tex.magFilter = LinearFilter
      tex.generateMipmaps = false
      tex.flipY = true // rows arrive top-first, like the Radiance file it came from
      tex.needsUpdate = true
      assets.hdri = tex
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

  let raf = 0
  const publish = () => {
    raf = 0
    const sum = done.reduce((a, b) => a + b, 0)
    const pending = labels.find((_, i) => !finished[i]) ?? 'scene/compile'
    studio.set({ progress: Math.min(1, sum / total), currentAsset: pending })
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
  studio.set({ progress: 1, assetsReady: true, currentAsset: 'scene/ready' })
}
