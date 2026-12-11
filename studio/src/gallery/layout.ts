import { PROJECTS, type Project } from './projects'

/**
 * One layout for both renderings of the gallery: the HTML page and the canvas that
 * the 3D monitor shows. Because both read these numbers, the monitor's image and the
 * page line up exactly at the moment one replaces the other.
 */
export const CHROME = {
  /** title bar height inside the border, CSS px */
  barH: 36,
  border: 1,
  radius: 10,
  dot: 10,
  dotGap: 7,
  /** fixed back button */
  back: { x: 24, y: 24, h: 34, w: 92 },
}

export interface WindowBox {
  project: Project
  x: number
  y: number
  w: number
  h: number
  mediaH: number
}

export interface GalleryLayout {
  width: number
  height: number
  single: boolean
  left: number
  contentW: number
  colW: number
  gap: number
  captionY: number
  endY: number
  items: WindowBox[]
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Two-column masonry (one column under 760 px), right column staggered down. */
export function galleryLayout(width: number, projects: Project[] = PROJECTS): GalleryLayout {
  const single = width < 760
  const margin = single ? 20 : clamp(Math.round(width * 0.07), 40, 120)
  const contentW = Math.min(width - margin * 2, single ? 560 : 1080)
  const left = Math.round((width - contentW) / 2)
  const gap = single ? 24 : Math.round(clamp(width * 0.026, 28, 40))
  const cols = single ? 1 : 2
  const colW = Math.floor((contentW - gap * (cols - 1)) / cols)
  const captionY = single ? 88 : 96
  const top = captionY + 36
  const stagger = single ? 0 : Math.round(clamp(colW * 0.22, 56, 128))
  const colY = cols === 1 ? [top] : [top, top + stagger]
  const items: WindowBox[] = []
  for (const project of projects) {
    // each window goes to the shorter column, so heights interleave naturally
    const c = colY.length === 1 || colY[0] <= colY[1] ? 0 : 1
    const inner = colW - CHROME.border * 2
    const mediaH = Math.round(inner * (project.coverH / project.coverW))
    const h = CHROME.border * 2 + CHROME.barH + mediaH
    items.push({ project, x: left + c * (colW + gap), y: colY[c], w: colW, h, mediaH })
    colY[c] += h + gap
  }
  const bottom = Math.max(...colY) - gap
  const endY = bottom + 64
  return { width, height: endY + 120, single, left, contentW, colW, gap, captionY, endY, items }
}

export const CAPTION = {
  left: 'Selected work',
  right: `${String(PROJECTS.length).padStart(2, '0')} projects · 2024–2026`,
  end: 'More projects coming soon.',
}
