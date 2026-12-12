import type { PlaceholderKind } from '../content'
import { rng } from '../cover'

/**
 * Stand-in pictures for Phase 1: quiet abstract compositions in each chapter's palette,
 * always labelled PLACEHOLDER so they can't be mistaken for real photographs.
 */

type G = CanvasRenderingContext2D

const MONO = '"DM Mono", ui-monospace, monospace'

function grad(g: G, x: number, y: number, w: number, h: number, stops: string[], vertical = true) {
  const gr = vertical ? g.createLinearGradient(x, y, x, y + h) : g.createLinearGradient(x, y, x + w, y)
  stops.forEach((c, i) => gr.addColorStop(i / (stops.length - 1), c))
  g.fillStyle = gr
  g.fillRect(x, y, w, h)
}

function hills(g: G, x: number, y: number, w: number, h: number, base: number, amp: number, color: string, seed: number) {
  const r = rng(seed)
  const f1 = 1 + r() * 2
  const f2 = 3 + r() * 4
  const p1 = r() * 6
  const p2 = r() * 6
  g.beginPath()
  g.moveTo(x, y + h)
  for (let i = 0; i <= 60; i++) {
    const t = i / 60
    const yy = y + h * base - amp * h * (0.6 * Math.sin(t * Math.PI * f1 + p1) + 0.4 * Math.sin(t * Math.PI * f2 + p2))
    g.lineTo(x + t * w, yy)
  }
  g.lineTo(x + w, y + h)
  g.closePath()
  g.fillStyle = color
  g.fill()
}

function blob(g: G, cx: number, cy: number, r: number, color: string) {
  const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r)
  gr.addColorStop(0, color)
  gr.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'))
  g.fillStyle = gr
  g.fillRect(cx - r, cy - r, r * 2, r * 2)
}

let grainTile: HTMLCanvasElement | null = null
function grain(): HTMLCanvasElement {
  if (grainTile) return grainTile
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const img = g.createImageData(128, 128)
  const r = rng(3)
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 110 + r() * 40
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v
    img.data[i + 3] = 255
  }
  g.putImageData(img, 0, 0)
  grainTile = c
  return c
}

function painter(kind: PlaceholderKind, g: G, x: number, y: number, w: number, h: number, seed: number) {
  const r = rng(seed * 97 + 13)
  const m = Math.min(w, h)
  switch (kind) {
    case 'landscape': {
      grad(g, x, y, w, h, ['#c3ccd1', '#dfd8cc', '#ead7bf'])
      blob(g, x + w * (0.25 + r() * 0.5), y + h * 0.42, m * 0.22, 'rgba(255,240,214,0.75)')
      hills(g, x, y, w, h, 0.62, 0.05, '#9aa491', seed + 1)
      hills(g, x, y, w, h, 0.72, 0.045, '#7b8774', seed + 2)
      hills(g, x, y, w, h, 0.84, 0.035, '#5d6857', seed + 3)
      break
    }
    case 'travel': {
      grad(g, x, y, w, h, ['#e2cfb8', '#d1b393'])
      g.fillStyle = 'rgba(150,108,74,0.28)'
      const cols = 3 + Math.floor(r() * 2)
      for (let i = 0; i < cols; i++) {
        for (let j = 0; j < 3; j++) {
          const ww = (w / cols) * 0.42
          g.fillRect(x + (w / cols) * (i + 0.29), y + h * (0.16 + j * 0.24), ww, h * 0.15)
        }
      }
      g.fillStyle = 'rgba(80,58,40,0.18)'
      g.fillRect(x, y + h * 0.86, w, h * 0.14)
      break
    }
    case 'street': {
      grad(g, x, y, w, h, ['#b7bcbf', '#969da2'])
      g.fillStyle = 'rgba(60,66,72,0.35)'
      g.fillRect(x + w * 0.08, y + h * 0.18, w * 0.26, h * 0.82)
      g.fillRect(x + w * 0.62, y + h * 0.3, w * 0.3, h * 0.7)
      g.save()
      g.globalAlpha = 0.22
      g.fillStyle = '#fff6e6'
      g.beginPath()
      g.moveTo(x + w * 0.4, y)
      g.lineTo(x + w * 0.62, y)
      g.lineTo(x + w * 0.9, y + h)
      g.lineTo(x + w * 0.5, y + h)
      g.fill()
      g.restore()
      break
    }
    case 'render': {
      grad(g, x, y, w, h, ['#dedbd5', '#c4bfb7', '#b2ada5'])
      const cx = x + w * 0.5
      const cy = y + h * 0.56
      g.fillStyle = 'rgba(70,60,50,0.18)'
      g.beginPath()
      g.ellipse(cx + m * 0.04, cy + m * 0.25, m * 0.26, m * 0.06, 0, 0, Math.PI * 2)
      g.fill()
      const s = g.createRadialGradient(cx - m * 0.08, cy - m * 0.1, m * 0.02, cx, cy, m * 0.26)
      s.addColorStop(0, '#f4f1ec')
      s.addColorStop(0.7, '#b9b1a6')
      s.addColorStop(1, '#8d857a')
      g.fillStyle = s
      g.beginPath()
      g.arc(cx, cy, m * 0.24, 0, Math.PI * 2)
      g.fill()
      break
    }
    case 'wireframe': {
      g.fillStyle = '#ecebe6'
      g.fillRect(x, y, w, h)
      g.strokeStyle = 'rgba(120,114,104,0.22)'
      g.lineWidth = Math.max(1, m * 0.002)
      const step = m / 12
      for (let i = 0; i <= w / step; i++) {
        g.beginPath()
        g.moveTo(x + i * step, y)
        g.lineTo(x + i * step, y + h)
        g.stroke()
      }
      for (let j = 0; j <= h / step; j++) {
        g.beginPath()
        g.moveTo(x, y + j * step)
        g.lineTo(x + w, y + j * step)
        g.stroke()
      }
      const cx = x + w * 0.5
      const cy = y + h * 0.56
      const rr = m * 0.24
      g.strokeStyle = 'rgba(44,41,37,0.78)'
      g.lineWidth = Math.max(1, m * 0.003)
      for (let i = 0; i < 7; i++) {
        g.beginPath()
        g.ellipse(cx, cy, rr * Math.abs(Math.cos((i / 7) * Math.PI)), rr, 0, 0, Math.PI * 2)
        g.stroke()
        g.beginPath()
        const yy = Math.sin(((i - 3) / 7) * Math.PI) * rr
        g.ellipse(cx, cy + yy, Math.sqrt(Math.max(0, rr * rr - yy * yy)), rr * 0.12, 0, 0, Math.PI * 2)
        g.stroke()
      }
      break
    }
    case 'process': {
      grad(g, x, y, w, h, ['#d3ccc2', '#bdb4a8'])
      g.fillStyle = 'rgba(255,255,255,0.35)'
      g.fillRect(x + w * (0.2 + r() * 0.1), y + h * 0.35, m * 0.28, m * 0.28)
      g.fillStyle = 'rgba(90,80,68,0.25)'
      g.beginPath()
      g.arc(x + w * (0.62 + r() * 0.08), y + h * 0.58, m * 0.16, 0, Math.PI * 2)
      g.fill()
      break
    }
    case 'ocean': {
      grad(g, x, y, w, h, ['#d2dfdd', '#a9c6c7', '#6f9aa0'])
      g.fillStyle = 'rgba(255,255,255,0.35)'
      g.fillRect(x, y + h * 0.48, w, Math.max(1, h * 0.004))
      g.fillStyle = 'rgba(86,116,88,0.55)'
      g.beginPath()
      g.ellipse(x + w * 0.5, y + h * 0.46, m * 0.18, m * 0.05, 0, 0, Math.PI * 2)
      g.fill()
      g.strokeStyle = 'rgba(255,255,255,0.22)'
      g.lineWidth = Math.max(1, m * 0.004)
      for (let i = 0; i < 7; i++) {
        const yy = y + h * (0.58 + i * 0.055)
        g.beginPath()
        g.moveTo(x + w * (0.15 + r() * 0.2), yy)
        g.lineTo(x + w * (0.55 + r() * 0.3), yy)
        g.stroke()
      }
      break
    }
    case 'experiment': {
      g.fillStyle = '#25282c'
      g.fillRect(x, y, w, h)
      const n = 9
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < Math.ceil((n * h) / w); j++) {
          const px = x + ((i + 0.5) * w) / n
          const py = y + ((j + 0.5) * w) / n
          const d = Math.hypot(px - (x + w * 0.5), py - (y + h * 0.5)) / m
          g.fillStyle = `rgba(240,228,206,${0.15 + 0.6 * Math.max(0, 1 - d * 1.6)})`
          g.beginPath()
          g.arc(px, py, m * 0.012 * (1 + Math.sin(d * 9 + seed)), 0, Math.PI * 2)
          g.fill()
        }
      }
      break
    }
    case 'cat': {
      grad(g, x, y, w, h, ['#efe1cd', '#d9b892', '#c49a72'])
      blob(g, x + w * (0.35 + r() * 0.3), y + h * (0.45 + r() * 0.15), m * 0.4, 'rgba(255,246,230,0.55)')
      blob(g, x + w * (0.3 + r() * 0.4), y + h * 0.7, m * 0.35, 'rgba(120,84,52,0.22)')
      break
    }
    case 'snow':
    case 'mountain': {
      grad(g, x, y, w, h, ['#a9bfd6', '#d4e0ea', '#eef3f6'])
      g.fillStyle = '#f7f9fb'
      g.beginPath()
      g.moveTo(x, y + h * 0.72)
      g.lineTo(x + w * 0.18, y + h * 0.48)
      g.lineTo(x + w * 0.3, y + h * 0.56)
      g.lineTo(x + w * 0.52, y + h * 0.3)
      g.lineTo(x + w * 0.7, y + h * 0.5)
      g.lineTo(x + w * 0.82, y + h * 0.42)
      g.lineTo(x + w, y + h * 0.58)
      g.lineTo(x + w, y + h)
      g.lineTo(x, y + h)
      g.fill()
      g.fillStyle = 'rgba(140,165,195,0.35)'
      g.beginPath()
      g.moveTo(x + w * 0.52, y + h * 0.3)
      g.lineTo(x + w * 0.7, y + h * 0.5)
      g.lineTo(x + w * 0.6, y + h * 0.62)
      g.lineTo(x + w * 0.47, y + h * 0.44)
      g.fill()
      g.strokeStyle = 'rgba(120,140,165,0.3)'
      g.lineWidth = Math.max(1, m * 0.003)
      for (let i = 0; i < 4; i++) {
        g.beginPath()
        g.moveTo(x + w * (0.2 + i * 0.12), y + h)
        g.quadraticCurveTo(x + w * (0.35 + i * 0.1), y + h * 0.82, x + w * (0.3 + i * 0.14), y + h * 0.66)
        g.stroke()
      }
      break
    }
    case 'music': {
      grad(g, x, y, w, h, ['#6b4441', '#8d5f48'])
      g.strokeStyle = 'rgba(244,228,206,0.45)'
      g.lineWidth = Math.max(1, m * 0.003)
      for (let i = 0; i < 5; i++) {
        g.beginPath()
        for (let k = 0; k <= 40; k++) {
          const t = k / 40
          const yy = y + h * (0.4 + i * 0.045) + Math.sin(t * 5 + i * 0.2) * h * 0.04
          if (k === 0) g.moveTo(x + w * 0.08, yy)
          else g.lineTo(x + w * (0.08 + 0.84 * t), yy)
        }
        g.stroke()
      }
      break
    }
    case 'violin': {
      grad(g, x, y, w, h, ['#c48b57', '#9a5b34', '#6e3d22'], false)
      g.strokeStyle = 'rgba(40,20,10,0.5)'
      g.lineWidth = Math.max(1.5, m * 0.008)
      for (const s of [-1, 1]) {
        g.beginPath()
        const cx = x + w * (0.5 + s * 0.16)
        g.moveTo(cx, y + h * 0.32)
        g.bezierCurveTo(cx + s * m * 0.08, y + h * 0.42, cx - s * m * 0.08, y + h * 0.56, cx, y + h * 0.66)
        g.stroke()
      }
      break
    }
    case 'guitar': {
      grad(g, x, y, w, h, ['#d6b07e', '#a57a52', '#7b5a3f'])
      g.fillStyle = 'rgba(40,26,16,0.75)'
      g.beginPath()
      g.arc(x + w * 0.5, y + h * 0.5, m * 0.16, 0, Math.PI * 2)
      g.fill()
      g.strokeStyle = 'rgba(236,224,200,0.55)'
      g.lineWidth = Math.max(1, m * 0.003)
      for (let i = 0; i < 6; i++) {
        const xx = x + w * (0.44 + i * 0.024)
        g.beginPath()
        g.moveTo(xx, y)
        g.lineTo(xx, y + h)
        g.stroke()
      }
      break
    }
  }
}

/** Draw a labelled placeholder filling the rectangle (clipped). */
export function drawPlaceholder(g: G, kind: PlaceholderKind, x: number, y: number, w: number, h: number, label: string, seed: number, scale: number, showLabel = true, labelTop = false) {
  g.save()
  g.beginPath()
  g.rect(x, y, w, h)
  g.clip()
  painter(kind, g, x, y, w, h, seed)
  g.globalCompositeOperation = 'overlay'
  g.globalAlpha = 0.16
  g.fillStyle = g.createPattern(grain(), 'repeat')!
  g.fillRect(x, y, w, h)
  g.restore()
  if (!showLabel) return
  const dark = ['experiment', 'music', 'violin', 'guitar'].includes(kind)
  const size = Math.max(9, Math.min(15 * scale, w * 0.06))
  g.save()
  g.font = `500 ${size}px ${MONO}`
  g.textBaseline = 'alphabetic'
  const text = `PLACEHOLDER · ${label.toUpperCase()}`
  const pad = size * 0.8
  g.fillStyle = dark ? 'rgba(246,240,229,0.78)' : 'rgba(44,41,37,0.62)'
  g.beginPath()
  g.rect(x, y, w - pad, h)
  g.clip()
  g.fillText(text, x + pad, labelTop ? y + pad + size : y + h - pad)
  g.restore()
}
