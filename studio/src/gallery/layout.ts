import { PROJECTS, type Project } from './projects'

/**
 * One layout for both renderings of the gallery: the HTML page and the canvas that
 * the 3D monitor shows. Because both read these numbers, the monitor's image and the
 * page line up exactly at the moment one replaces the other.
 */
export const CHROME = {
  /** title bar height inside the border, CSS px */
  barH: 52,
  border: 1,
  radius: 10,
  dot: 12,
  dotGap: 7,
  /** fixed back button */
  back: { x: 24, y: 24, h: 48, w: 128 },
}

/** Every cover is shown at this aspect ratio, so every window has the same size. */
export const COVER_ASPECT = 16 / 10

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
  compact: boolean
  stackedCaption: boolean
  left: number
  contentW: number
  colW: number
  gap: number
  captionY: number
  endY: number
  items: WindowBox[]
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * Two columns (one under 760 px) of identical windows, the right column starting lower.
 * Windows share one width and one height: covers are framed at 16:10, never sized by
 * their own proportions.
 */
export function galleryLayout(width: number, projects: Project[] = PROJECTS): GalleryLayout {
  const single = width < 760
  const margin = Math.min(20, Math.round(width * 0.05))
  // Use a little more of smaller desktop windows before settling into the wide-screen margins.
  const desktopShare = clamp(0.88 - (width - 1440) / 9600, 0.83, 0.88)
  const contentW = single ? Math.min(width - margin * 2, 660) : Math.min(Math.round(width * desktopShare), 1680)
  const left = Math.round((width - contentW) / 2)
  const gap = single ? 24 : Math.round(clamp(width * 0.028, 24, 40))
  const cols = single ? 1 : 2
  const colW = Math.floor((contentW - gap * (cols - 1)) / cols)
  const captionY = single ? 88 : 96
  const stackedCaption = single && width < 420
  const top = captionY + (stackedCaption ? 64 : 40)
  const stagger = single ? 0 : Math.round(clamp(colW * 0.16, 56, 120))
  const colY = cols === 1 ? [top] : [top, top + stagger]
  const items: WindowBox[] = []
  const inner = colW - CHROME.border * 2
  const mediaH = Math.round(inner / COVER_ASPECT)
  const h = CHROME.border * 2 + CHROME.barH + mediaH
  for (const project of projects) {
    // next window goes to the shorter column: with equal heights, left and right alternate
    const c = colY.length === 1 || colY[0] <= colY[1] ? 0 : 1
    items.push({ project, x: left + c * (colW + gap), y: colY[c], w: colW, h, mediaH })
    colY[c] += h + gap
  }
  const bottom = Math.max(...colY) - gap
  const endY = bottom + 64
  return { width, height: endY + 120, single, compact: colW < 620, stackedCaption, left, contentW, colW, gap, captionY, endY, items }
}

export const CAPTION = {
  left: 'Selected work',
  right: `${String(PROJECTS.length).padStart(2, '0')} projects · 2024–2026`,
  end: 'More projects coming soon.',
}
