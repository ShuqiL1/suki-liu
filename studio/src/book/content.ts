/**
 * The contents of "Beyond the Screen".
 *
 * This file is the only one to edit to change the book: text, images, captions, the
 * order of chapters and the layout of each page. The engine (book/engine) turns whatever
 * is here into printed pages; it has no knowledge of any particular page.
 *
 * - The book is a list of spreads. Each spread has a left and a right page.
 * - The first left page is printed on the inside of the front cover and the last right
 *   page on the inside of the back cover; every page in between is a turnable leaf.
 * - Add a spread to add two pages; remove one to remove two. The block keeps its
 *   thickness, so the leaves simply get thinner or thicker.
 * - A chapter can run over several spreads: give the following spreads `continued: true`.
 *   Chapter numbers (01, 02…) are worked out from the order, so reordering never needs
 *   renumbering.
 * - `draft: true` keeps a chapter out of the book until its material exists (in the
 *   development lab, `?drafts` shows it).
 * - Each page names a `template` (see TEMPLATES in book/engine/pages.ts) and passes it
 *   text and images. `{ src: 'assets/book/…', aspect }` is a real picture (aspect =
 *   width / height, so it is laid out at its own proportions); a `placeholder` draws a
 *   clearly labelled stand-in until the picture exists.
 *
 * Phase 2, first pass: every image below comes from the existing portfolio (the
 * "Beyond Design" section of the original site), converted to WebP without metadata.
 * Captions only describe what the pictures show or repeat words already published there.
 */

export type PlaceholderKind =
  | 'landscape'
  | 'travel'
  | 'street'
  | 'render'
  | 'wireframe'
  | 'process'
  | 'ocean'
  | 'experiment'
  | 'cat'
  | 'snow'
  | 'mountain'
  | 'music'
  | 'violin'
  | 'guitar'

export interface ImageRef {
  /** Real image path (relative to the studio, e.g. 'assets/book/lens-swan.webp'). */
  src?: string
  /** Width / height of the real image, so templates keep its proportions. */
  aspect?: number
  /** Drawn stand-in, used when there is no `src` (or if it fails to load). */
  placeholder?: PlaceholderKind
  /** What the placeholder will become, printed on it so it can't be mistaken for a photo. */
  label?: string
  /** Alternative text for screen readers. */
  alt?: string
  /** Crop focus where a picture must be cropped, 0..1 from the left / top (default centre). */
  focus?: [number, number]
}

export interface PageSpec {
  template: TemplateName
  kicker?: string
  title?: string
  text?: string[]
  caption?: string
  images?: ImageRef[]
  /** Short handwritten notes. */
  notes?: string[]
  /** Layout variation within a template (e.g. collage arrangement). */
  variant?: number
  /** heroImage: share of the text block the picture may take (0..1, default 0.92). */
  size?: number
  /** heroImage: where the picture sits across the page. */
  align?: 'left' | 'center' | 'right'
  /** contactSheet: frames per row (default 3). */
  columns?: number
  /** contactSheet: frame to circle in pencil (0-based). */
  highlight?: number
  /** spreadImage: light type over a dark picture. */
  tone?: 'light' | 'dark'
  /** Hide the page number. */
  noFolio?: boolean
}

export type TemplateName =
  | 'introduction'
  | 'contents'
  | 'fullBleed'
  | 'contactSheet'
  | 'chapterHero'
  | 'compare'
  | 'editorial'
  | 'collage'
  | 'annotated'
  | 'heroImage'
  | 'spreadImage'
  | 'quiet'
  | 'closing'

export interface SpreadSource {
  id: string
  /** Chapter title: contents page, chapter menu, counter. */
  title: string
  /** One line for the contents page and screen readers. */
  summary: string
  /** Same chapter as the spread before (no new contents entry or number). */
  continued?: boolean
  /** Not in the book yet (waiting for material). */
  draft?: boolean
  left: PageSpec
  right: PageSpec
}

export const BOOK_CONTENT: { title: string; subtitle: string; author: string; spreads: SpreadSource[] } = {
  title: 'Beyond the Screen',
  subtitle: 'A collection of things I make, love and explore.',
  author: 'Shuqi Liu',
  spreads: [
    {
      id: 'introduction',
      title: 'Introduction',
      summary: 'A short introduction and the contents.',
      left: {
        template: 'introduction',
        kicker: 'Introduction',
        title: 'Beyond the Screen',
        text: [
          'Beyond the interfaces and systems I design, I enjoy exploring different ways of creating, observing and experiencing the world.',
          'This is a small collection of things that inspire me, things I make for curiosity, and moments I want to remember.',
        ],
        images: [{ src: 'assets/book/intro-portrait.webp', aspect: 1, alt: 'Portrait of Shuqi Liu.' }],
      },
      right: { template: 'contents', title: 'Contents' },
    },

    // ---- Through My Lens: one photograph across the spread, then two portrait-format ones
    {
      id: 'through-my-lens',
      title: 'Through My Lens',
      summary: 'Photography and travel.',
      left: {
        template: 'spreadImage',
        tone: 'light',
        kicker: 'Photography',
        title: 'Through My Lens',
        images: [{ src: 'assets/book/lens-swan.webp', aspect: 1.5, alt: 'A swan and a duck swimming through sparkling water.' }],
      },
      right: {
        template: 'spreadImage',
        tone: 'light',
        caption: 'Swan and duck on sparkling water.',
        images: [{ src: 'assets/book/lens-swan.webp', aspect: 1.5, alt: 'A swan and a duck swimming through sparkling water.' }],
      },
    },
    {
      id: 'through-my-lens-2',
      title: 'Through My Lens',
      summary: 'Photography and travel.',
      continued: true,
      left: {
        template: 'heroImage',
        size: 0.92,
        align: 'center',
        images: [
          {
            src: 'assets/book/lens-street.webp',
            aspect: 2 / 3,
            alt: 'A street lined with lamps and overhead wires, a snow-capped mountain at its far end under a blue sky.',
          },
        ],
        caption: 'A street of lamps and wires, with a snow-capped mountain at the far end.',
      },
      right: {
        template: 'heroImage',
        size: 0.72,
        align: 'right',
        images: [{ src: 'assets/book/lens-flower.webp', aspect: 2 / 3, alt: 'A portrait of someone holding a small yellow flower under a blue sky.' }],
        caption: 'A small yellow flower, under a blue sky.',
        notes: ['capturing little moments'],
      },
    },

    // ---- Worlds I Build: the finished scene, then work in progress in Blender
    {
      id: 'worlds-i-build',
      title: 'Worlds I Build',
      summary: '3D modelling and rendering.',
      left: {
        template: 'chapterHero',
        kicker: '3D modelling & rendering',
        title: 'Worlds I Build',
        images: [{ src: 'assets/book/worlds-kitchen.webp', aspect: 1328 / 732, alt: 'A soft 3D kitchen scene with a red panda character sitting at the table.' }],
        caption: 'A soft kitchen scene with a red panda, modelled and rendered in 3D.',
      },
      right: {
        template: 'annotated',
        title: '',
        images: [
          { src: 'assets/book/worlds-car-blender.webp', aspect: 700 / 926, alt: 'Blender on screen: a small orange car on a road lined with round trees.' },
          { src: 'assets/book/worlds-render-viewport.webp', aspect: 654 / 756, alt: 'Blender on screen: the render of a stylised machine beside its viewport.' },
        ],
        notes: ['a small orange car', 'render · viewport'],
        caption: 'Work in progress in Blender.',
      },
    },

    // ---- Digital Daydreams: waiting for Saltmere and other experiments (no material yet)
    {
      id: 'digital-daydreams',
      title: 'Digital Daydreams',
      summary: 'Experimental digital experiences and creative development.',
      draft: true,
      left: {
        template: 'editorial',
        kicker: 'Experiments & creative development',
        title: 'Digital Daydreams',
        text: ['Experimental digital experiences and creative development.', 'Space reserved for Saltmere and other personal interactive experiments.'],
        images: [{ placeholder: 'ocean', label: 'Reserved · Saltmere' }],
        caption: 'Saltmere, to come.',
      },
      right: {
        template: 'collage',
        variant: 0,
        images: [
          { placeholder: 'experiment', label: 'Experiment' },
          { placeholder: 'ocean', label: 'Experiment' },
          { placeholder: 'experiment', label: 'Experiment' },
          { placeholder: 'process', label: 'Sketch' },
        ],
        caption: 'Interactive experiments, to come.',
      },
    },

    // ---- My Little Companion: one photograph, given a whole page
    {
      id: 'my-little-companion',
      title: 'My Little Companion',
      summary: 'Life with my cat.',
      left: { template: 'quiet', kicker: 'Life with my cat', title: 'My Little Companion', text: ['Little things, big joy.'] },
      right: {
        template: 'fullBleed',
        images: [{ src: 'assets/book/companion-cat.webp', aspect: 1206 / 1458, focus: [0.5, 0.5], alt: 'A white cat wearing a knitted collar, standing on a cardboard scratcher.' }],
      },
    },

    // ---- Chasing Snow: stills from a short snowboarding clip
    {
      id: 'chasing-snow',
      title: 'Chasing Snow',
      summary: 'Snowboarding.',
      left: {
        template: 'heroImage',
        size: 0.9,
        align: 'center',
        images: [{ src: 'assets/book/snow-run.webp', aspect: 788 / 1400, alt: 'Snowboarding down a sunny slope, filmed on a selfie stick.' }],
        caption: 'A still from a snowboarding clip.',
      },
      right: {
        template: 'contactSheet',
        kicker: 'Snowboarding',
        title: 'Chasing Snow',
        text: ['Finding my way down a snowy mountain.'],
        columns: 3,
        images: [
          { src: 'assets/book/snow-frame-1.webp', aspect: 506 / 900, alt: 'Frame from the snowboarding clip.' },
          { src: 'assets/book/snow-frame-2.webp', aspect: 506 / 900, alt: 'Frame from the snowboarding clip.' },
          { src: 'assets/book/snow-frame-3.webp', aspect: 506 / 900, alt: 'Frame from the snowboarding clip.' },
        ],
        caption: 'Three stills from one short clip.',
      },
    },

    // ---- Between the Notes: violin and guitar
    {
      id: 'between-the-notes',
      title: 'Between the Notes',
      summary: 'Violin and guitar.',
      left: {
        template: 'chapterHero',
        kicker: 'Violin & guitar',
        title: 'Between the Notes',
        images: [{ src: 'assets/book/notes-violin.webp', aspect: 1284 / 684, alt: 'Holding a violin during practice, against a pale brick wall.' }],
        caption: 'Violin practice.',
        notes: ['finding my rhythm'],
      },
      right: {
        template: 'heroImage',
        size: 0.96,
        align: 'center',
        images: [{ src: 'assets/book/notes-guitar.webp', aspect: 16 / 9, alt: 'Playing an acoustic guitar, a chord on the neck.' }],
        caption: 'Guitar, a still from a short video.',
      },
    },

    {
      id: 'to-be-continued',
      title: 'To Be Continued',
      summary: 'Always curious. Always creating.',
      left: { template: 'quiet', title: 'To be continued' },
      right: { template: 'closing', text: ['Always curious.', 'Always creating.'], noFolio: true },
    },
  ],
}

// ---------------------------------------------------------------- derived

/** A spread as the book uses it: with its chapter number. */
export interface Spread extends SpreadSource {
  /** Chapter number as printed ('01'…). */
  number: string
  /** Index into CHAPTERS. */
  chapter: number
}

export interface Chapter {
  number: string
  title: string
  summary: string
  /** First spread of the chapter. */
  spread: number
}

const showDrafts = import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('drafts')

function resolve() {
  const spreads: Spread[] = []
  const chapters: Chapter[] = []
  for (const s of BOOK_CONTENT.spreads) {
    if (s.draft && !showDrafts) continue
    if (!s.continued || chapters.length === 0) {
      const number = String(chapters.length + 1).padStart(2, '0')
      chapters.push({ number, title: s.title, summary: s.summary, spread: spreads.length })
    }
    const ch = chapters.length - 1
    spreads.push({ ...s, number: chapters[ch].number, chapter: ch })
  }
  return { spreads, chapters }
}

const resolved = resolve()
/** The spreads in reading order (drafts left out). */
export const SPREADS: Spread[] = resolved.spreads
/** The chapters in reading order. */
export const CHAPTERS: Chapter[] = resolved.chapters
