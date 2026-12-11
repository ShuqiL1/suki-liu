/**
 * The projects shown in the gallery, in display order. Names, themes, years and alt text
 * come from the portfolio's project cards; covers live in public/assets/covers/ (16:10,
 * 1600×1000 — replace a file to update a cover). `detail` is the id of the project's
 * case-study section on the main site (index.html).
 */
export interface Project {
  id: string
  name: string
  theme: string
  year: string
  cover: string
  /** Cover pixel size (the window crops it to 16:10 without distortion). */
  coverW: number
  coverH: number
  /** Which part of the cover stays in frame, as CSS object-position fractions [x, y]. */
  focus: [number, number]
  alt: string
  detail: string
  /** independent product (designed, built and released by Suki) rather than client or concept work */
  independent?: boolean
}

export const PROJECTS: Project[] = [
  {
    id: 'motorplatform',
    name: 'MotorPlatform',
    theme: 'Photo Capture Flow',
    year: '2025–2026',
    cover: 'assets/covers/motorplatform.webp',
    coverW: 1600,
    coverH: 686,
    focus: [0.5, 0.5],
    alt: 'MotorPlatform vehicle record and media action sheet preview',
    detail: 'project-detail',
  },
  {
    id: 'receipt-app',
    name: 'Receipt App',
    theme: 'Desktop Productivity & Interactive Design',
    year: '',
    // TEMPORARY placeholder cover — replace assets/covers/receipt-app.webp with a product screenshot
    cover: 'assets/covers/receipt-app.webp',
    coverW: 1600,
    coverH: 1000,
    focus: [0.5, 0.5],
    alt: 'Receipt App, a receipt-inspired desktop to-do application (cover placeholder)',
    detail: 'receipt-detail',
    independent: true,
  },
  {
    id: 'lifeledger',
    name: 'LifeLedger',
    theme: 'Interactive Financial Life Simulation',
    year: '',
    // TEMPORARY placeholder cover — replace assets/covers/lifeledger.webp with a game screenshot
    cover: 'assets/covers/lifeledger.webp',
    coverW: 1600,
    coverH: 1000,
    focus: [0.5, 0.5],
    alt: 'LifeLedger, an interactive financial life simulation game (cover placeholder)',
    detail: 'lifeledger-detail',
    independent: true,
  },
  {
    id: 'digiguard',
    name: 'DigiGuard',
    theme: 'Digital Security Product',
    year: '2024',
    cover: 'assets/covers/digiguard.webp',
    coverW: 1600,
    coverH: 1000,
    focus: [0.5, 0.5],
    alt: 'DigiGuard smart home security mobile app preview',
    detail: 'digiguard-detail',
  },
  {
    id: 'edi',
    name: 'EDI',
    theme: 'Inclusive Access and Representation',
    year: '2024',
    cover: 'assets/covers/edi.webp',
    coverW: 1536,
    coverH: 1024,
    focus: [0.5, 0.7],
    alt: 'EDI inclusive access and representation project preview',
    detail: 'edi-detail',
  },
  {
    id: 'resoil',
    name: 'ReSoil',
    theme: 'Daily Sustainability Habit',
    year: '2024',
    cover: 'assets/covers/resoil.webp',
    coverW: 1600,
    coverH: 952,
    focus: [0.5, 0.5],
    alt: 'ReSoil sustainability habit app project preview',
    detail: 'resoil-detail',
  },
]

const LEGACY = import.meta.env.VITE_LEGACY_BASE ?? '../'

/**
 * Case studies open in the same tab when the main site shares this origin (Back returns to
 * the gallery); from another origin (e.g. a hosted preview) they open in a new tab.
 */
export const CASE_TARGET = /^https?:\/\//.test(LEGACY) ? '_blank' : undefined

/** Link to a case study on the main site (a plain #id, which every host passes through). */
export function caseStudyHref(p: Project): string {
  return `${LEGACY}index.html#${p.detail}`
}

/**
 * Called as a case study opens: tells the main site's page that this visit came from the
 * gallery, so its "Back to work" button returns here (to the same scroll position).
 */
export function markCaseStudyVisit(p: Project) {
  try {
    sessionStorage.setItem('studio.caseReturn', p.detail)
  } catch {
    /* without storage, "Back to work" keeps its usual behaviour; browser Back still returns */
  }
}
